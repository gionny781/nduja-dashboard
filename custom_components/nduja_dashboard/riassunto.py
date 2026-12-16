"""Riassunto della casa (scheda ✨ della plancia, 0.7.67): la parte che lavora anche a plancia chiusa.

- Servizio «nduja_dashboard.salva_riassunto»: salva il testo preparato dall'IA nei dati della casa (sezione «riassunto»),
  così tutte le plance aperte lo vedono subito e nessun tablet deve richiamare l'IA. Lo usa l'automazione
  «'Nduja · riassunto» creata dalla plancia per gli orari scelti (mattina e sera). Con «errore» segna che l'IA non ha
  risposto e tiene l'ultimo testo buono.

La sezione «riassunto» contiene: {"testo", "quando", "fonte": "auto"|"plancia", "errore": {"msg", "quando"}, "chiesto", "firme"}.
0.8.34: con il testo arrivano le «firme» degli argomenti (testo "v1¦meteo=…¦casa=…" o un dizionario): servono al riassunto
successivo per non ripetere quello che è uguale a prima.
Il sensore sensor.nduja_riassunto (sensor.py) la mostra come entità di Home Assistant.
"""
from __future__ import annotations

import copy
from collections.abc import Awaitable, Callable
from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.util import dt as dt_util

from .const import DOMAIN

SEZ = "riassunto"
SERVIZIO = "salva_riassunto"
MAX_TESTO = 4000      # caratteri: un riassunto è di poche frasi, il resto si taglia
MAX_ERRORE = 300
MAX_FIRME = 24        # argomenti
MAX_FIRMA = 200       # caratteri per firma

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


def _pulito(testo: Any, massimo: int) -> str:
    return str(testo or "").strip()[:massimo]


def _firme(v: Any) -> dict[str, str]:
    """Le firme degli argomenti: dal testo "v1¦k=firma¦…" dell'automazione o da un dizionario."""
    coppie: list[tuple[Any, Any]] = []
    if isinstance(v, dict):
        coppie = list(v.items())
    elif isinstance(v, str):
        coppie = [p.partition("=")[::2] for p in v.split("¦")[1:] if "=" in p]
    out: dict[str, str] = {}
    for k, f in coppie[:MAX_FIRME]:
        k, f = str(k).strip()[:20], str(f or "").strip()[:MAX_FIRMA]
        if k and f:
            out[k] = f
    return out


@callback
def async_setup_riassunto(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
    """Registra il servizio (una volta sola)."""
    if hass.services.has_service(DOMAIN, SERVIZIO):
        return

    async def salva(call: ServiceCall) -> None:
        if "casa" not in hass.data.get(DOMAIN, {}):
            return
        testo = _pulito(call.data.get("testo"), MAX_TESTO)
        errore = _pulito(call.data.get("errore"), MAX_ERRORE)
        dati = copy.deepcopy(leggi(hass, SEZ)["dati"])
        ora = dt_util.utcnow().replace(microsecond=0).isoformat()
        if testo:
            dati.update({"testo": testo, "quando": ora, "fonte": "auto", "firme": _firme(call.data.get("firme"))})
            dati.pop("errore", None)
        else:
            # l'IA non ha risposto: tengo l'ultimo testo buono e segno perché
            dati["errore"] = {"msg": errore or "vuoto", "quando": ora}
        await scrivi(hass, SEZ, dati)

    hass.services.async_register(
        DOMAIN, SERVIZIO, salva,
        schema=vol.Schema({vol.Optional("testo", default=""): cv.string, vol.Optional("errore", default=""): cv.string,
                           vol.Optional("firme"): vol.Any(dict, cv.string, None)}),
    )


@callback
def async_remove_riassunto(hass: HomeAssistant) -> None:
    """Integrazione rimossa: tolgo il servizio."""
    if hass.services.has_service(DOMAIN, SERVIZIO):
        hass.services.async_remove(DOMAIN, SERVIZIO)
