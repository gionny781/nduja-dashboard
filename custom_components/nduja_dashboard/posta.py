"""📬 Posta nella cassetta (0.8.38, #36): la parte che lavora anche a plancia chiusa.

Scelte della casa (solo amministratori, Home → ✏️ Modifica → 🏷️ Badge → 📬 Posta), LAYOUT["posta"]:
    {"sensore": "binary_sensor.…",          # il sensore nella cassetta (movimento, vibrazione, apertura…): senza, niente di niente
     "ritiro": "binary_sensor.…" | None,     # facoltativo: lo sportello dietro, la porta di casa… → «ritirata» da sola
     "dopo": 2,                               # …ma solo se passano almeno tanti minuti dall'arrivo
     "azzera": "mai" | "ore" | "mezzanotte", "ore": 6,
     "interruttore": "input_boolean.…" | None}   # facoltativo: 'Nduja lo accende all'arrivo e lo spegne al ritiro
(notifica, annuncio, colore del badge, avvisi e riassunto li usa solo la plancia).

Stato nei dati della casa, sezione «posta» (non va nelle copie di sicurezza: è lo stato del momento):
    {"stato": "vuota" | "arrivata", "arrivata": iso, "volte": n, "ritirata": iso, "da": "Anna" | "sensore" | "auto" | "telefono",
     "storia": [{"a": iso, "r": iso, "d": chi, "v": volte}, …]}   # dalla più nuova, al massimo MAX_STORIA

Arrivo: il sensore della cassetta passa a «on» venendo da «off» (mai da unknown/unavailable: al riavvio non conta).
Se la posta è già «arrivata» l'ora resta quella e cresce solo «volte».
Servizio «nduja_dashboard.posta» (azione: arrivata | ritirata): lo usano la plancia, il tasto della notifica e chi vuole nelle sue automazioni.
"""
from __future__ import annotations

import asyncio
import logging
import re
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from typing import Any

import voluptuous as vol

from homeassistant.core import Context, Event, HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_track_point_in_utc_time, async_track_state_change_event
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

SEZ = "posta"
SERVIZIO = "posta"
MAX_STORIA = 20
DOPO_MIN = 2          # predefinito di «dopo» (minuti tra l'arrivo e il ritiro automatico)
ORE = 6               # predefinito di «ore» per «si azzera da sola dopo X ore»
BINARIO = r"^binary_sensor\.[a-z0-9_]+\Z"
INTERRUTTORE = r"^input_boolean\.[a-z0-9_]+\Z"

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


def _valida(x: Any, regola: str) -> str | None:
    return x if isinstance(x, str) and re.match(regola, x) else None


def scelte(hass: HomeAssistant) -> dict[str, Any]:
    """Le scelte della posta, con i valori predefiniti; {} se non c'è il sensore della cassetta."""
    c = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("posta") or {}
    if not isinstance(c, dict) or not _valida(c.get("sensore"), BINARIO):
        return {}
    def num(k: str, d: int, lo: int, hi: int) -> int:
        try:
            return max(lo, min(hi, int(c.get(k, d))))
        except (TypeError, ValueError):
            return d
    rit = _valida(c.get("ritiro"), BINARIO)
    return {
        "sensore": c["sensore"],
        "ritiro": rit if rit != c["sensore"] else None,
        "dopo": num("dopo", DOPO_MIN, 0, 240),
        "azzera": c.get("azzera") if c.get("azzera") in ("ore", "mezzanotte") else "mai",
        "ore": num("ore", ORE, 1, 72),
        "interruttore": _valida(c.get("interruttore"), INTERRUTTORE),
    }


def _ora(iso: Any) -> datetime | None:
    d = dt_util.parse_datetime(iso) if isinstance(iso, str) else None
    if d is not None and d.tzinfo is None:
        d = d.replace(tzinfo=dt_util.get_default_time_zone())
    return dt_util.as_utc(d) if d is not None else None


def scadenza(c: dict[str, Any], arrivata: datetime) -> datetime | None:
    """Quando si azzera da sola (None = mai)."""
    if c.get("azzera") == "ore":
        return arrivata + timedelta(hours=c.get("ore", ORE))
    if c.get("azzera") == "mezzanotte":
        loc = dt_util.as_local(arrivata)
        return dt_util.as_utc(dt_util.start_of_local_day(loc + timedelta(days=1)))
    return None


class Posta:
    """Ascolta il sensore della cassetta (e quello del ritiro) e tiene lo stato della posta."""

    def __init__(self, hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
        self.hass, self.leggi, self.scrivi = hass, leggi, scrivi
        self.ascolto: Callable[[], None] | None = None
        self.timer: Callable[[], None] | None = None
        self.blocco = asyncio.Lock()
        self.c: dict[str, Any] = {}
        self.ctx: Context | None = None   # il contesto dei comandi all'interruttore (per riconoscerli)

    def dati(self) -> dict[str, Any]:
        d = self.leggi(self.hass, SEZ).get("dati")
        return dict(d) if isinstance(d, dict) else {}

    @callback
    def rifai(self) -> None:
        """Rifà gli ascolti (scelte cambiate o avvio) e il timer dell'azzeramento."""
        if self.ascolto:
            self.ascolto()
            self.ascolto = None
        self.c = scelte(self.hass)
        ents = [e for e in (self.c.get("sensore"), self.c.get("ritiro")) if e]
        if ents:
            self.ascolto = async_track_state_change_event(self.hass, ents, self._cambio)
        self.programma()

    @callback
    def programma(self) -> None:
        """Rimette il timer dell'azzeramento da sola (all'avvio, quando cambiano le scelte o arriva la posta)."""
        if self.timer:
            self.timer()
            self.timer = None
        d = self.dati()
        if not self.c or d.get("stato") != "arrivata":
            return
        arr = _ora(d.get("arrivata"))
        fine = scadenza(self.c, arr) if arr else None
        if fine is None:
            return
        fine = max(fine, dt_util.utcnow() + timedelta(seconds=5))   # già passata (Home Assistant era spento): fra poco
        iso = d.get("arrivata")

        async def scade(_ora_: datetime) -> None:
            self.timer = None
            if self.dati().get("stato") == "arrivata" and self.dati().get("arrivata") == iso:
                await self.ritirata("auto")
        self.timer = async_track_point_in_utc_time(self.hass, scade, fine)

    @callback
    def _cambio(self, ev: Event) -> None:
        ent, da, a = ev.data.get("entity_id"), ev.data.get("old_state"), ev.data.get("new_state")
        if da is None or a is None or da.state != "off" or a.state != "on":
            return   # solo da «off» a «on»: niente arrivi finti al riavvio (unknown/unavailable → on)
        if ent == self.c.get("sensore"):
            self.hass.async_create_task(self.arrivata("sensore"))
        elif ent == self.c.get("ritiro"):
            d = self.dati()
            arr = _ora(d.get("arrivata"))
            if d.get("stato") == "arrivata" and arr and dt_util.utcnow() - arr >= timedelta(minutes=self.c.get("dopo", DOPO_MIN)):
                self.hass.async_create_task(self.ritirata("auto"))

    async def arrivata(self, da: str) -> dict[str, Any]:
        async with self.blocco:
            d, ora = self.dati(), dt_util.utcnow().isoformat()
            storia = [x for x in (d.get("storia") or []) if isinstance(x, dict)]
            if d.get("stato") == "arrivata":
                d["volte"] = int(d.get("volte") or 1) + 1
                if storia:
                    storia[0] = {**storia[0], "v": d["volte"]}
            else:
                d.update({"stato": "arrivata", "arrivata": ora, "volte": 1, "ritirata": None, "da": da})
                storia.insert(0, {"a": ora, "v": 1})
            d["storia"] = storia[:MAX_STORIA]
            await self.scrivi(self.hass, SEZ, d)
        self.programma()
        await self._interruttore(True)
        return d

    async def ritirata(self, da: str) -> dict[str, Any]:
        async with self.blocco:
            d = self.dati()
            if d.get("stato") != "arrivata":
                return d   # già vuota: niente da fare
            ora = dt_util.utcnow().isoformat()
            storia = [x for x in (d.get("storia") or []) if isinstance(x, dict)]
            if storia and not storia[0].get("r"):
                storia[0] = {**storia[0], "r": ora, "d": da}
            d.update({"stato": "vuota", "ritirata": ora, "da": da, "storia": storia[:MAX_STORIA]})
            await self.scrivi(self.hass, SEZ, d)
        self.programma()
        await self._interruttore(False)
        return d

    async def _interruttore(self, acceso: bool) -> None:
        """L'interruttore che hai già (facoltativo): solo da 'Nduja verso di lui, mai il contrario (niente giri infiniti)."""
        x = self.c.get("interruttore")
        st = self.hass.states.get(x) if x else None
        if st is None or st.state == ("on" if acceso else "off"):
            return
        self.ctx = Context()
        try:
            await self.hass.services.async_call("input_boolean", "turn_on" if acceso else "turn_off", {"entity_id": x}, blocking=True, context=self.ctx)
        except HomeAssistantError as err:
            _LOGGER.warning("Posta: non riesco a cambiare %s: %s", x, err)

    @callback
    def ferma(self) -> None:
        if self.ascolto:
            self.ascolto()
            self.ascolto = None
        if self.timer:
            self.timer()
            self.timer = None


@callback
def async_setup_posta(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi, evento_layout: str) -> None:
    """Servizio e ascolto del sensore della cassetta; si rifà quando cambiano le scelte (una volta sola)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("posta"):
        return
    p = data["posta"] = Posta(hass, leggi, scrivi)
    annulla: list[Callable[[], None]] = []
    data["posta_annulla"] = annulla

    async def servizio(call: ServiceCall) -> ServiceResponse:
        if "casa" not in hass.data.get(DOMAIN, {}):
            raise HomeAssistantError("'Nduja Dashboard non è pronta")
        chi = str(call.data.get("da") or "").strip()[:40]
        if call.context.user_id:   # dalla plancia: il nome di chi l'ha toccato
            user = await hass.auth.async_get_user(call.context.user_id)
            if user and user.name:
                chi = user.name[:40]
        if call.data["azione"] == "arrivata":
            d = await p.arrivata(chi)
        else:
            d = await p.ritirata(chi)
        return {"stato": d.get("stato", "vuota"), "arrivata": d.get("arrivata"), "ritirata": d.get("ritirata"), "volte": d.get("volte", 0)}

    if not hass.services.has_service(DOMAIN, SERVIZIO):
        hass.services.async_register(
            DOMAIN, SERVIZIO, servizio,
            schema=vol.Schema({vol.Required("azione"): vol.In(["arrivata", "ritirata"]), vol.Optional("da"): vol.All(str, vol.Length(max=40))}),
            supports_response=SupportsResponse.OPTIONAL,
        )

    @callback
    def scelte_cambiate(_ev: Event) -> None:
        p.rifai()

    annulla.append(hass.bus.async_listen(evento_layout, scelte_cambiate))
    if hass.is_running:
        p.rifai()
    else:
        from homeassistant.const import EVENT_HOMEASSISTANT_STARTED

        @callback
        def avviato(_ev: Event) -> None:
            p.rifai()
        annulla.append(hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, avviato))


@callback
def async_remove_posta(hass: HomeAssistant) -> None:
    data = hass.data.get(DOMAIN, {})
    p = data.pop("posta", None)
    if p is not None:
        p.ferma()
    for a in data.pop("posta_annulla", []):
        try:
            a()
        except ValueError:
            pass   # l'ascolto «una volta sola» è già scattato
    if hass.services.has_service(DOMAIN, SERVIZIO):
        hass.services.async_remove(DOMAIN, SERVIZIO)
