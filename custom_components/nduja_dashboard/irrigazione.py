"""Programmi dell'irrigazione (pagina 💧 Irrigazione della plancia, 0.8.4, #5): la parte che lavora anche a plancia chiusa.

Lo script «'Nduja · irrigazione · programmi» e le automazioni «'Nduja · irrigazione · <programma>» e «'Nduja · irrigazione · pioggia»,
creati e tenuti aggiornati dalla plancia, usano il servizio «nduja_dashboard.irrigazione» con «azione»:
- evento: segna nel registro cosa è successo («tipo»: parte, zona, zona_fine, zona_saltata, fine, saltato, fermato, errore),
  con programma, zona, minuti e motivo. Il programma e la zona in corso li mostra il sensore sensor.nduja_irrigazione;
- sospendi: sospende i programmi fino a «fino» (pioggia oltre i millimetri scelti, «Sospendi fino al…» della plancia), con il motivo;
- riprendi: toglie la sospensione.

La sospensione è la stessa «pausa» della pagina (sezione «irrigazione» dei dati della casa, dati.pausa = {fino, da, motivo?, fatti}):
il «Sì, salta» della plancia sospende anche i programmi, e «Riprendi» li fa ripartire.

dati += {"registro": [{"q", "a", "p"?, "z"?, "m"?, "min"?}] (gli ultimi 60, il più recente per primo),
         "corso": {"p", "da", "z"?, "zda"?, "min"?} | assente}
"""
from __future__ import annotations

import copy
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.util import dt as dt_util

from .const import DOMAIN

SEZ = "irrigazione"
SERVIZIO = "irrigazione"
MAX_REGISTRO = 60
AZIONI = ("evento", "sospendi", "riprendi")
TIPI = ("parte", "zona", "zona_fine", "zona_saltata", "fine", "saltato", "fermato", "errore")

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


def _ora() -> str:
    return dt_util.utcnow().replace(microsecond=0).isoformat()


def _quando(v: Any) -> datetime | None:
    """Una data e ora (stringa ISO, anche senza fuso: è l'ora di casa) in UTC; None se non si legge."""
    if not isinstance(v, str) or not v:
        return None
    d = dt_util.parse_datetime(v)
    if d is None:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt_util.get_default_time_zone())
    return dt_util.as_utc(d)


def _testo(v: Any, n: int = 200) -> str | None:
    s = str(v).strip() if v is not None else ""
    return s[:n] or None


def pausa_attiva(dati: dict[str, Any]) -> dict[str, Any] | None:
    """La sospensione di adesso, se c'è e non è finita."""
    p = dati.get("pausa")
    if not isinstance(p, dict):
        return None
    f = _quando(p.get("fino"))
    return p if f is not None and f > dt_util.utcnow() else None


def leggi_dati(hass: HomeAssistant) -> dict[str, Any]:
    s = hass.data.get(DOMAIN, {}).get("casa", {}).get(SEZ) or {}
    d = s.get("dati")
    return d if isinstance(d, dict) else {}


def _annota(dati: dict[str, Any], voce: dict[str, Any]) -> None:
    reg = [x for x in dati.get("registro", []) if isinstance(x, dict)]
    dati["registro"] = [{"q": _ora(), **{k: v for k, v in voce.items() if v is not None}}, *reg][:MAX_REGISTRO]


@callback
def async_setup_irrigazione(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
    """Registra il servizio (una volta sola). Dopo un riavvio di Home Assistant nessun programma è più in corso."""
    data = hass.data[DOMAIN]
    if not data.get("irrigazione_avviata"):
        data["irrigazione_avviata"] = True
        d = leggi(hass, SEZ)["dati"]
        if isinstance(d, dict) and d.get("corso"):
            dati = copy.deepcopy(d)
            c = dati.pop("corso")
            _annota(dati, {"a": "fermato", "p": c.get("p") if isinstance(c, dict) else None, "m": "riavvio"})
            hass.async_create_task(scrivi(hass, SEZ, dati))

    if hass.services.has_service(DOMAIN, SERVIZIO):
        return

    async def servizio(call: ServiceCall) -> None:
        if "casa" not in hass.data.get(DOMAIN, {}):
            return
        azione = call.data["azione"]
        dati = copy.deepcopy(leggi(hass, SEZ)["dati"])
        if not isinstance(dati, dict):
            dati = {}
        p, z, m = _testo(call.data.get("programma"), 60), _testo(call.data.get("zona"), 255), _testo(call.data.get("motivo"))
        try:
            mi = float(call.data.get("minuti"))
        except (TypeError, ValueError):
            mi = None
        mi = round(mi, 1) if mi is not None and 0 <= mi < 10000 else None
        if azione == "evento":
            tipo = call.data.get("tipo") or "errore"
            corso = dati.get("corso") if isinstance(dati.get("corso"), dict) else None
            if tipo == "parte":
                dati["corso"] = {"p": p, "da": _ora()}
            elif tipo == "zona":
                dati["corso"] = {**(corso or {"p": p, "da": _ora()}), "z": z, "zda": _ora(), "min": mi}
            elif tipo in ("zona_fine", "zona_saltata") and corso:
                dati["corso"] = {k: v for k, v in corso.items() if k not in ("z", "zda", "min")}
            elif tipo in ("fine", "saltato", "fermato"):
                dati.pop("corso", None)
            _annota(dati, {"a": tipo, "p": p, "z": z, "m": m, "min": mi})
        elif azione == "sospendi":
            fino = _quando(call.data.get("fino"))
            if fino is None or fino <= dt_util.utcnow():
                return
            prima = pausa_attiva(dati) or {}
            pf = _quando(prima.get("fino"))
            dati["pausa"] = {**prima, "fino": dt_util.as_utc(max(fino, pf) if pf else fino).isoformat(), "da": prima.get("da") or _ora(),
                             "fatti": prima.get("fatti") or [], "motivo": m or prima.get("motivo")}
            dati["pausa"] = {k: v for k, v in dati["pausa"].items() if v is not None}
            _annota(dati, {"a": "sospeso", "m": m, "f": dati["pausa"]["fino"]})
        elif azione == "riprendi":
            if not dati.get("pausa"):
                return
            dati.pop("pausa", None)
            _annota(dati, {"a": "ripreso", "m": m})
        await scrivi(hass, SEZ, dati)

    hass.services.async_register(
        DOMAIN, SERVIZIO, servizio,
        schema=vol.Schema({
            vol.Required("azione"): vol.In(AZIONI),
            vol.Optional("tipo"): vol.Any(None, vol.In(TIPI)),
            vol.Optional("programma"): vol.Any(None, cv.string),
            vol.Optional("zona"): vol.Any(None, cv.string),
            vol.Optional("motivo"): vol.Any(None, cv.string),
            vol.Optional("minuti"): vol.Any(None, vol.Coerce(float), str),
            vol.Optional("fino"): vol.Any(None, cv.string),
        }),
    )


@callback
def async_remove_irrigazione(hass: HomeAssistant) -> None:
    """Integrazione rimossa: tolgo il servizio."""
    hass.data.get(DOMAIN, {}).pop("irrigazione_avviata", None)
    if hass.services.has_service(DOMAIN, SERVIZIO):
        hass.services.async_remove(DOMAIN, SERVIZIO)
