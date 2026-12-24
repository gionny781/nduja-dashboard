"""🔔 Un avviso sola volta per evento (0.8.44, #51 #58): il servizio «nduja_dashboard.avviso_nuovo».

L'automazione «'Nduja · avvisi sul telefono» (frontend/js/avvisi.js) lo chiama prima di mandare un avviso di pericolo, di pioggia o
di «elettrodomestico finito» e prosegue solo se la risposta dice «nuovo». Così:
- 🚨 un sensore di pericolo (allagamento, fumo, gas…) che si accende e si spegne di continuo, o che torna dopo essere stato
  «non disponibile», avvisa una volta sola: un nuovo avviso parte solo se nel frattempo è rimasto tranquillo per almeno i minuti
  scelti in Home → Avvisi → ⚙️ («ripeti»), o se dall'ultimo avviso è passato un giorno;
- 🌧️ la pioggia con finestre aperte vale lo stesso per il meteo che passa da pioggia a nuvoloso e torna a pioggia;
- 🧺 un elettrodomestico «ha finito» solo se ha davvero fatto un ciclo: con le stesse regole della pagina Elettrodomestici
  («Ciclo più breve» e «Quiete dopo la fine»), così i giri antipiega dell'asciugatrice ferma non mandano un altro «ha finito».
Le regole guardano la cronologia di Home Assistant (recorder). Se non c'è, o qualcosa va storto, la risposta è «nuovo»: meglio un avviso
in più che un allagamento senza avviso. Gli ultimi avvisi mandati stanno in .storage/nduja_dashboard.avvisi_inviati (solo chiavi e orari).
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta, timezone
from functools import partial
from typing import Any

import voluptuous as vol
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.storage import Store

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

SERVIZIO = "avviso_nuovo"
GIORNO_S = 24 * 3600
TENGO_S = 7 * 24 * 3600          # dimentico gli avvisi più vecchi di una settimana
PIOGGIA = ("rainy", "pouring", "lightning-rainy", "hail", "snowy-rainy")
NON_OK = ("unknown", "unavailable", "")


def _ts(s: Any) -> float:
    return s.last_changed.timestamp()


def tranquillo(stati: list[Any], normale, dal: float, ora: float, minimo_s: float) -> bool:
    """Dopo «dal» il sensore è rimasto normale (spento, niente pioggia) per almeno minimo_s secondi di fila?
    Gli intervalli «non disponibile» non contano né da una parte né dall'altra: interrompono il tratto."""
    for i, s in enumerate(stati):
        fine = _ts(stati[i + 1]) if i + 1 < len(stati) else ora
        if fine <= dal or not normale(s.state):
            continue
        if fine - max(_ts(s), dal) >= minimo_s:
            return True
    return False


def attivita(stati: list[Any], ora: float, sopra: float, sotto: float, min_s: float) -> list[tuple[float, float, float]]:
    """Le attività di un sensore di potenza, come la pagina Elettrodomestici: inizia sopra «sopra», finisce quando resta sotto
    «sotto» per min_s secondi. → [(inizio, fine, secondi sopra la soglia)] delle attività finite."""
    out, on, low, att = [], 0.0, 0.0, 0.0
    for i, s in enumerate(stati):
        t0 = _ts(s)
        t1 = _ts(stati[i + 1]) if i + 1 < len(stati) else ora
        try:
            w = float(s.state)
        except (TypeError, ValueError):
            w = None
        if w is not None and w > sopra:
            if not on:
                on, att = t0, 0.0
            low = 0.0
            att += max(0.0, t1 - t0)
        elif on and (w is None or w < sotto):
            low = low or t0
        if on and low and t1 - low >= min_s - 5:
            out.append((on, low, att))
            on, low, att = 0.0, 0.0, 0.0
    return out


async def _cronologia(hass: HomeAssistant, eid: str, dal: float) -> list[Any] | None:
    try:
        from homeassistant.components.recorder import get_instance, history
        inizio = datetime.fromtimestamp(dal, tz=timezone.utc)
        r = await get_instance(hass).async_add_executor_job(
            partial(history.state_changes_during_period, hass, inizio, None, eid, include_start_time_state=True))
    except Exception:   # noqa: BLE001  senza recorder (o con un errore) decide il «nuovo»
        _LOGGER.debug("'Nduja: cronologia di %s non disponibile", eid, exc_info=True)
        return None
    L = list((r or {}).get(eid) or [])
    return L if len(L) >= 2 else None


class Avvisi:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store: Store = Store(hass, 1, f"{DOMAIN}.avvisi_inviati")
        self.ultimi: dict[str, float] = {}

    async def carica(self) -> None:
        d = await self.store.async_load()
        ora = time.time()
        if isinstance(d, dict):
            self.ultimi = {str(k): float(v) for k, v in d.items() if isinstance(v, (int, float)) and ora - v < TENGO_S}

    def _segna(self, chiave: str, ora: float) -> None:
        self.ultimi[chiave] = ora
        self.ultimi = {k: v for k, v in self.ultimi.items() if ora - v < TENGO_S}
        self.store.async_delay_save(lambda: dict(self.ultimi), 10)

    async def nuovo(self, tipo: str, eid: str, d: dict[str, Any]) -> tuple[bool, str]:
        ora, chiave = time.time(), f"{tipo}:{eid}"
        ultimo = self.ultimi.get(chiave)
        if tipo in ("pericolo", "pioggia"):
            ripeti = float(d.get("ripeti", 30)) * 60
            if ripeti <= 0 or ultimo is None or ora - ultimo >= GIORNO_S:
                ok, perche = True, "primo"
            else:
                stati = await _cronologia(self.hass, eid, ultimo)
                if stati is None:
                    ok, perche = True, "senza cronologia"
                else:
                    normale = (lambda s: s == "off") if tipo == "pericolo" else (lambda s: s not in PIOGGIA and s not in NON_OK)
                    ok = tranquillo(stati, normale, ultimo, ora, ripeti)
                    perche = "tornato tranquillo" if ok else "già avvisato"
        elif tipo in ("elettro", "elettro_voce"):   # elettro_voce (0.8.46): l'annuncio sulle casse, con le sue chiavi
            s = (d.get("soglie") or {}).get(eid) or []
            try:
                sopra, sotto, mn, ciclo, quiete = (float(x) for x in s)
            except (TypeError, ValueError):
                sopra, sotto, mn, ciclo, quiete = 15.0, 5.0, 3.0, 10.0, 60.0
            stati = await _cronologia(self.hass, eid, ora - GIORNO_S)
            A = attivita(stati, ora, sopra, sotto, mn * 60) if stati else []
            if not A:
                ok, perche = True, "senza cronologia"
            else:
                ini, fine, att = A[-1]
                prima = A[-2][1] if len(A) > 1 else None
                if ultimo is not None and ultimo >= ini:
                    ok, perche = False, "già avvisato"
                elif ciclo <= 0:
                    ok, perche = True, "ciclo"
                elif prima is not None and quiete > 0 and ini - prima < quiete * 60:
                    ok = att >= ciclo * 60
                    perche = "ciclo" if ok else "antipiega"
                else:
                    ok = fine - ini >= ciclo * 60
                    perche = "ciclo" if ok else "troppo breve"
        else:
            return True, "altro"
        if ok:
            self._segna(chiave, ora)
        return ok, perche


async def async_setup_avvisi(hass: HomeAssistant) -> None:
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("avvisi") is not None:
        return
    data["avvisi"] = a = Avvisi(hass)
    await a.carica()

    async def servizio(call: ServiceCall) -> ServiceResponse:
        tipo, eid = str(call.data.get("tipo") or ""), str(call.data.get("entita") or "")
        try:
            ok, perche = await a.nuovo(tipo, eid, dict(call.data))
        except Exception:   # noqa: BLE001  nel dubbio l'avviso parte
            _LOGGER.exception("'Nduja: non riesco a decidere se l'avviso «%s» di %s è nuovo", tipo, eid)
            ok, perche = True, "errore"
        return {"nuovo": ok, "motivo": perche}

    hass.services.async_register(DOMAIN, SERVIZIO, servizio, schema=vol.Schema({
        vol.Required("tipo"): cv.string,
        vol.Optional("entita", default=""): cv.string,
        vol.Optional("ripeti", default=30): vol.All(vol.Coerce(float), vol.Range(min=0, max=1440)),
        vol.Optional("soglie", default={}): dict,
    }, extra=vol.ALLOW_EXTRA), supports_response=SupportsResponse.OPTIONAL)


async def async_remove_avvisi(hass: HomeAssistant) -> None:
    """Integrazione rimossa: dimentico gli avvisi mandati."""
    await Store(hass, 1, f"{DOMAIN}.avvisi_inviati").async_remove()
    hass.data.get(DOMAIN, {}).pop("avvisi", None)
    hass.services.async_remove(DOMAIN, SERVIZIO)
