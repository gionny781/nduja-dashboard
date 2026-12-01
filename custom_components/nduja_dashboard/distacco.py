"""Distacco automatico dei carichi (pagina ⚡ Energia della plancia, 0.8.3): la parte che lavora anche a plancia chiusa.

L'automazione «'Nduja · distacco carichi», creata e aggiornata dalla plancia, stacca le prese scelte una alla volta quando
la casa supera la soglia e le riattacca in ordine inverso quando c'è di nuovo margine. Le automazioni non hanno memoria:
quali prese ha staccato lei, quanto consumavano e il registro delle ultime volte stanno qui, nei dati della casa
(sezione «distacco»), e il sensore sensor.nduja_distacco_carichi (sensor.py) li mostra all'automazione e alla plancia.

- Servizio «nduja_dashboard.distacco» con «azione»:
  - stacca: la presa sta per essere staccata (potenza della casa prima, consumo della presa se ha un misuratore). Se la presa non ha
    un misuratore, dopo «dopo» secondi rileggo i sensori di potenza della casa («sensori», con il loro «segno»): il suo consumo è
    quanto è scesa la casa. Lo faccio qui e non nell'automazione, così vale anche se l'automazione riparte nel frattempo;
  - riattacca: la presa sta per essere riaccesa dall'automazione (la tolgo prima, così la riaccensione non conta come «a mano»);
  - margine: c'è margine ma l'utente vuole riaccendere lui (l'avviso parte una volta sola);
  - dimentica: la plancia smette di seguire le prese staccate (distacco spento), senza riaccenderle.
- Se una presa staccata viene riaccesa da qualcun altro (a mano, dalla plancia, da un'altra automazione), non è più
  «staccata dal distacco»: la tolgo e lo segno nel registro.

dati = {"staccati": [{"id", "w", "p", "quando", "ciclo"?, "avvisato"?}], "registro": [{"q", "a", "id", "p"?, "w"?, "ciclo"?}]}
(il registro tiene le ultime 20 volte, la più recente per prima).
"""
from __future__ import annotations

import copy
from collections.abc import Awaitable, Callable
from typing import Any

import voluptuous as vol

from homeassistant.core import Event, HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_call_later, async_track_state_change_event
from homeassistant.util import dt as dt_util

from .const import DOMAIN

SEZ = "distacco"
SERVIZIO = "distacco"
MAX_REGISTRO = 20
MAX_STACCATI = 50
AZIONI = ("stacca", "riattacca", "margine", "dimentica")

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


def _num(v: Any) -> float | None:
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return n if n == n and abs(n) < 1e7 else None   # niente NaN né valori assurdi


def _ora() -> str:
    return dt_util.utcnow().replace(microsecond=0).isoformat()


def _pulisci(dati: Any) -> dict[str, Any]:
    d = dati if isinstance(dati, dict) else {}
    st = [x for x in d.get("staccati", []) if isinstance(x, dict) and isinstance(x.get("id"), str)]
    reg = [x for x in d.get("registro", []) if isinstance(x, dict)]
    return {**d, "staccati": st[-MAX_STACCATI:], "registro": reg[:MAX_REGISTRO]}


def _watt(hass: HomeAssistant, ids: list[str], segno: float) -> float | None:
    """Somma dei sensori di potenza in W (anche kW e MW); None se uno non risponde."""
    tot = 0.0
    for eid in ids:
        st = hass.states.get(eid)
        v = _num(st.state) if st else None
        if v is None:
            return None
        u = str(st.attributes.get("unit_of_measurement") or "W").lower()
        tot += v * (1000 if u == "kw" else 1e6 if u == "mw" else 1)
    return tot * segno


def _annota(dati: dict[str, Any], voce: dict[str, Any], q: str | None = None) -> None:
    dati["registro"] = [{"q": q or _ora(), **{k: v for k, v in voce.items() if v is not None}}, *dati["registro"]][:MAX_REGISTRO]


@callback
def async_setup_distacco(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi, evento_casa: str) -> None:
    """Registra il servizio e segue le prese staccate (una volta sola)."""
    data = hass.data[DOMAIN]

    if not hass.services.has_service(DOMAIN, SERVIZIO):

        async def servizio(call: ServiceCall) -> None:
            if "casa" not in hass.data.get(DOMAIN, {}):
                return
            azione, eid = call.data["azione"], call.data.get("entity_id") or ""
            dati = _pulisci(copy.deepcopy(leggi(hass, SEZ)["dati"]))
            st = dati["staccati"]
            pos = next((i for i, x in enumerate(st) if x["id"] == eid), None)
            p, w = _num(call.data.get("potenza")), _num(call.data.get("carico"))
            if azione == "stacca":
                if not eid:
                    return
                voce = {"id": eid, "p": round(p) if p is not None else None, "w": round(w) if w is not None and w > 0 else None, "quando": _ora()}
                if call.data.get("ciclo"):
                    voce["ciclo"] = True
                if pos is not None:
                    st.pop(pos)
                st.append({k: v for k, v in voce.items() if v is not None})
                _annota(dati, {"a": "stacca", "id": eid, "p": voce.get("p"), "w": voce.get("w"), "ciclo": True if call.data.get("ciclo") else None}, voce["quando"])
                sensori = call.data.get("sensori") or []
                if voce.get("w") is None and p is not None and sensori:
                    segno = -1.0 if call.data.get("segno", 1) < 0 else 1.0
                    quando = voce["quando"]

                    async def misura(_ora: Any) -> None:
                        dopo = _watt(hass, sensori, segno)
                        if dopo is None or p - dopo <= 0:
                            return
                        d = _pulisci(copy.deepcopy(leggi(hass, SEZ)["dati"]))
                        x = next((x for x in d["staccati"] if x["id"] == eid and x.get("quando") == quando), None)
                        if x is None or x.get("w") is not None:
                            return   # nel frattempo riaccesa, o già misurata
                        x["w"] = round(p - dopo)
                        r = next((r for r in d["registro"] if r.get("id") == eid and r.get("a") == "stacca" and r.get("q") == quando), None)
                        if r is not None:
                            r["w"] = x["w"]
                        await scrivi(hass, SEZ, d)

                    async_call_later(hass, max(3, min(600, call.data.get("dopo", 20))), misura)
            elif azione == "riattacca":
                if pos is None:
                    return
                x = st.pop(pos)
                _annota(dati, {"a": "riattacca", "id": eid, "p": round(p) if p is not None else None, "w": x.get("w")})
            elif azione == "margine":
                if pos is None or st[pos].get("avvisato"):
                    return
                st[pos]["avvisato"] = _ora()
            elif azione == "dimentica":
                if not st:
                    return
                dati["staccati"] = [] if not eid else [x for x in st if x["id"] != eid]
            await scrivi(hass, SEZ, dati)

        hass.services.async_register(
            DOMAIN, SERVIZIO, servizio,
            schema=vol.Schema({
                vol.Required("azione"): vol.In(AZIONI),
                vol.Optional("entity_id"): vol.Any(None, "", cv.entity_id),
                vol.Optional("potenza"): vol.Any(None, vol.Coerce(float)),
                vol.Optional("carico"): vol.Any(None, vol.Coerce(float)),
                vol.Optional("ciclo"): cv.boolean,
                vol.Optional("sensori"): vol.All(cv.ensure_list, [cv.entity_id]),
                vol.Optional("segno", default=1): vol.Coerce(float),
                vol.Optional("dopo", default=20): vol.Coerce(float),
            }),
        )

    if data.get("distacco_segui"):
        return
    stato: dict[str, Any] = {"ids": (), "annulla": None}

    async def riaccesa(eid: str) -> None:
        """Una presa staccata è stata riaccesa da qualcun altro: non è più compito del distacco."""
        dati = _pulisci(copy.deepcopy(leggi(hass, SEZ)["dati"]))
        x = next((x for x in dati["staccati"] if x["id"] == eid), None)
        if x is None:
            return
        dati["staccati"] = [y for y in dati["staccati"] if y["id"] != eid]
        _annota(dati, {"a": "mano", "id": eid, "w": x.get("w")})
        await scrivi(hass, SEZ, dati)

    @callback
    def cambiata(event: Event) -> None:
        nuovo, vecchio = event.data.get("new_state"), event.data.get("old_state")
        if nuovo is None or vecchio is None or nuovo.state != "on" or vecchio.state != "off":
            return   # solo una riaccensione vera (non il ritorno dopo «non disponibile» o un riavvio)
        hass.async_create_task(riaccesa(event.data["entity_id"]))

    @callback
    def aggiorna(event: Event | None = None) -> None:
        if event is not None and event.data.get("sezione") != SEZ:
            return
        ids = tuple(sorted({x["id"] for x in _pulisci(leggi(hass, SEZ)["dati"])["staccati"]}))
        if ids == stato["ids"]:
            return
        if stato["annulla"]:
            stato["annulla"]()
            stato["annulla"] = None
        stato["ids"] = ids
        if ids:
            stato["annulla"] = async_track_state_change_event(hass, list(ids), cambiata)

    togli = hass.bus.async_listen(evento_casa, aggiorna)
    aggiorna()

    @callback
    def ferma() -> None:
        togli()
        if stato["annulla"]:
            stato["annulla"]()
            stato["annulla"] = None

    data["distacco_segui"] = ferma


@callback
def async_remove_distacco(hass: HomeAssistant) -> None:
    """Integrazione rimossa: smetto di seguire le prese e tolgo il servizio."""
    ferma = hass.data.get(DOMAIN, {}).pop("distacco_segui", None)
    if ferma:
        ferma()
    if hass.services.has_service(DOMAIN, SERVIZIO):
        hass.services.async_remove(DOMAIN, SERVIZIO)
