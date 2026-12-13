"""⏰ Radio sveglia (0.8.26): la parte che lavora anche a plancia chiusa.

Le sveglie stanno nei dati della casa (sezione «radio», le cambia qualsiasi utente dalla pagina Musica):
    {"sveglie": [{"id", "on": bool, "giorni": [0..6] (0 = lunedì), "ora": "07:00", "fine": "08:00" | "",
                  "stazione": {"nome", "uuid", "url", "tunein"}, "casse": [media_player…], "volume": 0..1 | null}]}
Per ogni sveglia accesa c'è un timer (come per le pause delle automazioni): all'ora giusta, nell'ora locale di Home Assistant
(quindi anche col cambio tra ora legale e solare), imposta il volume e fa partire la stazione sulle casse scelte;
all'ora di fine (se c'è) le ferma. Quando qualcuno cambia le sveglie i timer si rifanno da soli.

Come suona: sugli Echo (Alexa Media Player) con TuneIn e il nome della stazione; sulle altre casse con il flusso di
Radio Browser («media-source://radio_browser/<uuid>») oppure con l'indirizzo del flusso.
"""
from __future__ import annotations

import logging
import os
import re
import time as _orologio
from collections.abc import Awaitable, Callable
from datetime import date, datetime, time, timedelta
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

SEZ = "radio"
CHIAVE = "radio_timer"        # {id: annulla} i timer delle partenze
CHIAVE_FINE = "radio_fine"    # {id: annulla} i timer degli spegnimenti (restano anche se cambiano le altre sveglie)
ORA = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


def _ora(s: Any) -> time | None:
    m = ORA.match(str(s or "").strip())
    return time(int(m.group(1)), int(m.group(2))) if m else None


def _locale(giorno: date, t: time) -> datetime:
    """Giorno e ora nel fuso di Home Assistant (zoneinfo sistema da solo l'ora legale e quella solare)."""
    return datetime.combine(giorno, t, tzinfo=dt_util.get_default_time_zone())


def giorni_validi(sv: dict[str, Any]) -> set[int]:
    return {int(g) for g in (sv.get("giorni") or []) if str(g).isdigit() and 0 <= int(g) <= 6}


def prossima(sv: dict[str, Any], adesso: datetime) -> datetime | None:
    """Il prossimo momento (UTC) in cui la sveglia deve suonare, dopo «adesso»; None se è spenta o incompleta."""
    t = _ora(sv.get("ora"))
    G = giorni_validi(sv)
    if not sv.get("on") or t is None or not G or not sv.get("casse") or not (sv.get("stazione") or {}).get("nome"):
        return None
    oggi = dt_util.as_local(adesso).date()
    for d in range(0, 8):
        g = oggi + timedelta(days=d)
        if g.weekday() not in G:
            continue
        quando = dt_util.as_utc(_locale(g, t))
        if quando > adesso:
            return quando
    return None


def fine_dopo(sv: dict[str, Any], inizio: datetime) -> datetime | None:
    """Quando spegnere la sveglia partita a «inizio» (UTC): l'ora di fine lo stesso giorno, o il giorno dopo se è prima dell'inizio."""
    f = _ora(sv.get("fine"))
    if f is None:
        return None
    giorno = dt_util.as_local(inizio).date()
    quando = dt_util.as_utc(_locale(giorno, f))
    if quando <= inizio:
        quando = dt_util.as_utc(_locale(giorno + timedelta(days=1), f))
    return quando


def ultima_partenza(sv: dict[str, Any], adesso: datetime) -> datetime | None:
    """L'ultima partenza prevista nelle 24 ore prima di «adesso» (per rimettere lo spegnimento dopo un riavvio)."""
    t = _ora(sv.get("ora"))
    G = giorni_validi(sv)
    if t is None or not G:
        return None
    oggi = dt_util.as_local(adesso).date()
    for d in (0, 1):
        g = oggi - timedelta(days=d)
        if g.weekday() in G:
            q = dt_util.as_utc(_locale(g, t))
            if adesso - timedelta(hours=24) < q <= adesso:
                return q
    return None


def comando(hass: HomeAssistant, entity_id: str, st: dict[str, Any]) -> dict[str, Any] | None:
    """Cosa mandare a una cassa con media_player.play_media per far partire la stazione."""
    reg = er.async_get(hass).async_get(entity_id)
    if reg is not None and reg.platform == "alexa_media":
        nome = str(st.get("tunein") or st.get("nome") or "").strip()
        return {"media_content_id": nome, "media_content_type": "TUNEIN"} if nome else None
    if st.get("uuid"):
        return {"media_content_id": f"media-source://radio_browser/{st['uuid']}", "media_content_type": "music"}
    if st.get("url"):
        return {"media_content_id": str(st["url"]), "media_content_type": "music"}
    return None


async def suona(hass: HomeAssistant, sv: dict[str, Any]) -> list[str]:
    """Fa partire la sveglia: volume, poi la stazione su ogni cassa. Restituisce le casse a cui l'ha mandata."""
    st = sv.get("stazione") or {}
    fatte: list[str] = []
    for eid in sv.get("casse") or []:
        if not str(eid).startswith("media_player.") or hass.states.get(eid) is None:
            continue
        dati = comando(hass, eid, st)
        if dati is None:
            continue
        try:
            vol = sv.get("volume")
            if vol is not None:
                await hass.services.async_call("media_player", "volume_set",
                                               {"entity_id": eid, "volume_level": max(0.0, min(1.0, float(vol)))}, blocking=True)
            await hass.services.async_call("media_player", "play_media", {"entity_id": eid, **dati}, blocking=True)
            fatte.append(eid)
        except Exception as err:  # noqa: BLE001 — una cassa che non risponde non deve fermare le altre
            _LOGGER.warning("Radio sveglia «%s»: %s non è partita (%s)", st.get("nome"), eid, err)
    return fatte


async def ferma(hass: HomeAssistant, sv: dict[str, Any]) -> None:
    for eid in sv.get("casse") or []:
        if hass.states.get(eid) is None:
            continue
        try:
            await hass.services.async_call("media_player", "media_stop", {"entity_id": eid}, blocking=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Radio sveglia: %s non si è fermata (%s)", eid, err)


def _annulla_tutti(hass: HomeAssistant) -> None:
    for k in (CHIAVE, CHIAVE_FINE):
        for annulla in hass.data.get(DOMAIN, {}).pop(k, {}).values():
            annulla()


@callback
def programma(hass: HomeAssistant, sveglie: list[dict[str, Any]], adesso: datetime | None = None, riavvio: bool = False) -> dict[str, datetime]:
    """Rifà i timer delle partenze. Gli spegnimenti già in corso restano, tranne quelli di sveglie tolte o spente.
    riavvio: Home Assistant è appena ripartito, rimetto lo spegnimento di una sveglia che stava suonando.
    Restituisce {id: prossima partenza} (comodo per le prove)."""
    data = hass.data.setdefault(DOMAIN, {})
    for annulla in data.pop(CHIAVE, {}).values():
        annulla()
    timers: dict[str, Callable[[], None]] = data.setdefault(CHIAVE, {})
    fini: dict[str, Callable[[], None]] = data.setdefault(CHIAVE_FINE, {})
    adesso = adesso or dt_util.utcnow()
    accese = {str(sv["id"]) for sv in sveglie if isinstance(sv, dict) and sv.get("id") and sv.get("on")}
    for sid in [k for k in fini if k not in accese]:
        fini.pop(sid)()
    out: dict[str, datetime] = {}
    for sv in sveglie:
        if not isinstance(sv, dict) or not sv.get("id"):
            continue
        sid = str(sv["id"])
        q = prossima(sv, adesso)
        if q is not None:
            out[sid] = q
            timers[sid] = async_track_point_in_utc_time(hass, _parti(hass, sv, q), q)
        if riavvio and sv.get("on") and sid not in fini:
            u = ultima_partenza(sv, adesso)
            f = fine_dopo(sv, u) if u else None
            if f and f > adesso:
                fini[sid] = async_track_point_in_utc_time(hass, _spegni(hass, sv), f)
    return out


def _parti(hass: HomeAssistant, sv: dict[str, Any], quando: datetime):
    async def scatta(_now: datetime) -> None:
        data = hass.data.setdefault(DOMAIN, {})
        timers = data.setdefault(CHIAVE, {})
        fini = data.setdefault(CHIAVE_FINE, {})
        timers.pop(str(sv["id"]), None)
        await suona(hass, sv)
        f = fine_dopo(sv, quando)
        if f:
            vecchio = fini.pop(str(sv["id"]), None)
            if vecchio:
                vecchio()
            fini[str(sv["id"])] = async_track_point_in_utc_time(hass, _spegni(hass, sv), f)
        # la prossima volta
        q = prossima(sv, quando + timedelta(seconds=1))
        if q is not None:
            timers[str(sv["id"])] = async_track_point_in_utc_time(hass, _parti(hass, sv, q), q)
    return scatta


def _spegni(hass: HomeAssistant, sv: dict[str, Any]):
    async def scatta(_now: datetime) -> None:
        hass.data.get(DOMAIN, {}).get(CHIAVE_FINE, {}).pop(str(sv["id"]), None)
        await ferma(hass, sv)
    return scatta


# ---------------- loghi dei package per le web radio (0.8.26.2) ----------------
# Il sensore del package dà il logo solo della stazione che suona. Tutti i loghi stanno però scritti nel file del package, nella forma
#   {% if is_state("input_select.stazioni_radio_alexa", "NOME") %} /local/…/logo.jpg
# Li leggo da lì (solo lettura, solo i file .yaml della configurazione che parlano di «stazioni_radio_»).
LOGO = re.compile(r"is_state\(\s*[\"']input_select\.stazioni_radio_(\w+)[\"']\s*,\s*[\"']([^\"']+)[\"']\s*\)\s*%\}\s*((?:/local/|https?://)[^\s{%]+)")
SALTA = {".storage", "custom_components", "deps", "tts", "backups", "node_modules", ".git", "www", "themes", "blueprints", "image", "media"}
IMMAGINE = re.compile(r"\.(?:jpe?g|png|gif|webp|svg|avif)(?:\?.*)?$", re.I)
MAX_FILE = 1_000_000
CACHE_LOGHI = 600   # secondi


def loghi_dai_file(cartella: str, profondita: int = 4) -> dict[str, dict[str, str]]:
    """{"alexa": {"NOME": "/local/…"}, "gh": {…}} dai file .yaml della configurazione (gira nell'executor)."""
    out: dict[str, dict[str, str]] = {}
    base = os.path.abspath(cartella)
    for radice, cartelle, file in os.walk(base):
        livello = radice[len(base):].count(os.sep)
        cartelle[:] = [c for c in cartelle if c not in SALTA and not c.startswith(".") and livello < profondita]
        for f in file:
            if not f.endswith((".yaml", ".yml")):
                continue
            percorso = os.path.join(radice, f)
            try:
                if os.path.getsize(percorso) > MAX_FILE:
                    continue
                with open(percorso, encoding="utf-8", errors="ignore") as h:
                    testo = h.read()
            except OSError:
                continue
            if "stazioni_radio_" not in testo:
                continue
            for k, nome, url in LOGO.findall(testo):
                # 0.8.30.3: nello stesso file ci sono anche gli indirizzi dei flussi («select: … http://…/KissKiss.mp3», package Google):
                # tengo solo le immagini, altrimenti il logo era il flusso audio e il riquadro restava bianco
                if not IMMAGINE.search(url):
                    continue
                out.setdefault(k, {}).setdefault(nome.strip(), url.strip())
    return out


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/radio_loghi"})
@websocket_api.async_response
async def ws_radio_loghi(hass: HomeAssistant, connection, msg) -> None:
    """I loghi di tutte le stazioni dei package (qualsiasi utente: sono solo indirizzi di immagini)."""
    data = hass.data.setdefault(DOMAIN, {})
    c = data.get("radio_loghi")
    if not c or _orologio.monotonic() - c[0] > CACHE_LOGHI:
        loghi = await hass.async_add_executor_job(loghi_dai_file, hass.config.config_dir)
        c = data["radio_loghi"] = (_orologio.monotonic(), loghi)
    connection.send_result(msg["id"], {"loghi": c[1]})


@callback
def async_setup_radio(hass: HomeAssistant, leggi: Leggi, evento_casa: str) -> None:
    """Mette i timer delle sveglie salvate e li rifà quando cambia la sezione «radio» (una volta sola)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("radio_ascolto"):
        return

    @callback
    def rifai(ev: Event | None = None) -> None:
        if ev is not None and ev.data.get("sezione") != SEZ:
            return
        sveglie = leggi(hass, SEZ)["dati"].get("sveglie") or []
        programma(hass, sveglie if isinstance(sveglie, list) else [], riavvio=ev is None)

    data["radio_ascolto"] = hass.bus.async_listen(evento_casa, rifai)
    websocket_api.async_register_command(hass, ws_radio_loghi)
    rifai()


@callback
def async_remove_radio(hass: HomeAssistant) -> None:
    data = hass.data.get(DOMAIN, {})
    _annulla_tutti(hass)
    data.pop("radio_loghi", None)
    annulla = data.pop("radio_ascolto", None)
    if annulla:
        annulla()
