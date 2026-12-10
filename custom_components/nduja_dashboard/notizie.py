"""📰 Notizie del saluto (0.8.26): le ultime notizie dell'integrazione ufficiale Feedreader, tenute lato Home Assistant.

Feedreader non ha un sensore con l'elenco dei titoli: manda un evento «feedreader» per ogni notizia nuova (con «feed_url»).
Qui li ascolto e tengo gli ultimi MAX_PER_FONTE titoli per fonte, salvati su disco: così la plancia li ha subito,
anche alla prima apertura e dopo un riavvio. Le notizie dei sensori di Feedparser (HACS) la plancia le legge da sola
dall'attributo «entries»: qui non servono.

Comando websocket «nduja_dashboard/notizie» (qualsiasi utente): {"fonti": [{"id", "nome", "voci": [{titolo, link, quando, riassunto}]}]}.
"""
from __future__ import annotations

import calendar
from collections.abc import Mapping
from email.utils import parsedate_to_datetime
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

EVENTO = "feedreader"
MAX_PER_FONTE = 30
MAX_FONTI = 20
MAX_TITOLO = 300
MAX_RIASSUNTO = 1500
MAX_LINK = 1000
SALVA_DOPO = 30   # secondi: più notizie che arrivano insieme si salvano una volta sola
CHIAVE = "notizie"


def _testo(x: Any, massimo: int) -> str:
    return str(x or "").strip()[:massimo]


def _quando(voce: Mapping[str, Any]) -> str | None:
    """La data della notizia in ISO (UTC), se c'è e si capisce."""
    for k in ("published_parsed", "updated_parsed"):
        p = voce.get(k)
        try:
            if p:
                return dt_util.utc_from_timestamp(calendar.timegm(tuple(p)[:9])).isoformat()
        except (TypeError, ValueError, OverflowError):
            pass
    for k in ("published", "updated"):
        s = voce.get(k)
        if not s:
            continue
        d = dt_util.parse_datetime(str(s))
        if d is None:
            try:
                d = parsedate_to_datetime(str(s))
            except (TypeError, ValueError, IndexError):
                d = None
        if d is not None:
            if d.tzinfo is None:
                d = d.replace(tzinfo=dt_util.UTC)
            return dt_util.as_utc(d).isoformat()
    return None


def voce_da_evento(dati: Mapping[str, Any]) -> dict[str, Any] | None:
    """Dall'evento di Feedreader alla voce che tengo: titolo, link, data, riassunto (con l'HTML, lo pulisce la plancia)."""
    titolo = _testo(dati.get("title"), MAX_TITOLO)
    if not titolo:
        return None
    riassunto = dati.get("summary") or dati.get("description") or ""
    if not riassunto and isinstance(dati.get("content"), list) and dati["content"]:
        c = dati["content"][0]
        riassunto = c.get("value", "") if isinstance(c, Mapping) else ""
    return {
        "titolo": titolo,
        "link": _testo(dati.get("link"), MAX_LINK),
        "quando": _quando(dati),
        "riassunto": _testo(riassunto, MAX_RIASSUNTO),
        "id": _testo(dati.get("id") or dati.get("link") or titolo, MAX_LINK),
    }


def aggiungi(fonti: dict[str, list[dict[str, Any]]], url: str, voce: dict[str, Any]) -> bool:
    """Mette la voce in cima alla sua fonte (senza doppioni), tenendone al massimo MAX_PER_FONTE. Vero se è cambiato qualcosa."""
    if url not in fonti and len(fonti) >= MAX_FONTI:
        return False
    L = [v for v in fonti.get(url, []) if v.get("id") != voce["id"]]
    L.insert(0, voce)
    fonti[url] = L[:MAX_PER_FONTE]
    return True


def _nomi(hass: HomeAssistant) -> dict[str, str]:
    """Il nome di ogni fonte: il titolo della voce di Feedreader in Impostazioni → Dispositivi e servizi."""
    out: dict[str, str] = {}
    for e in hass.config_entries.async_entries("feedreader"):
        url = (e.data or {}).get("url") or (e.options or {}).get("url")
        if url:
            out[str(url)] = e.title or str(url)
    return out


def elenco(hass: HomeAssistant) -> list[dict[str, Any]]:
    data = hass.data.get(DOMAIN, {}).get(CHIAVE) or {}
    fonti = data.get("fonti", {})
    nomi = _nomi(hass)
    return [{"id": url, "nome": nomi.get(url) or url, "voci": [{k: v for k, v in x.items() if k != "id"} for x in voci]}
            for url, voci in fonti.items() if voci]


async def async_setup_notizie(hass: HomeAssistant) -> None:
    """Carica le notizie salvate, ascolta Feedreader e registra il comando (una volta sola)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get(CHIAVE):
        return
    store = Store(hass, 1, f"{DOMAIN}.notizie")
    salvate = await store.async_load() or {}
    stato: dict[str, Any] = {"store": store, "fonti": salvate.get("fonti", {}) if isinstance(salvate, dict) else {}}
    data[CHIAVE] = stato

    @callback
    def arrivata(ev: Event) -> None:
        url = str(ev.data.get("feed_url") or "")
        voce = voce_da_evento(ev.data)
        if not url or voce is None:
            return
        if aggiungi(stato["fonti"], url, voce):
            store.async_delay_save(lambda: {"fonti": stato["fonti"]}, SALVA_DOPO)

    stato["annulla"] = hass.bus.async_listen(EVENTO, arrivata)
    websocket_api.async_register_command(hass, ws_notizie)


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/notizie"})
@callback
def ws_notizie(hass: HomeAssistant, connection, msg) -> None:
    """Le notizie di Feedreader tenute qui, fonte per fonte (la più nuova prima)."""
    connection.send_result(msg["id"], {"fonti": elenco(hass)})


async def async_remove_notizie(hass: HomeAssistant) -> None:
    """Integrazione rimossa: smetto di ascoltare e cancello le notizie salvate."""
    stato = hass.data.get(DOMAIN, {}).pop(CHIAVE, None)
    if stato:
        if stato.get("annulla"):
            stato["annulla"]()
        await stato["store"].async_remove()
    else:
        await Store(hass, 1, f"{DOMAIN}.notizie").async_remove()
