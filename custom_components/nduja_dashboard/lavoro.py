"""👔 Ore di lavoro e presenze (0.8.27, #41): la parte che lavora anche a plancia chiusa.

Le scelte di ogni persona stanno nelle scelte della plancia, LAYOUT["lavoro"][person_id]:
    {"on": True, "zone": ["zone.lavoro", …], "tracker": "device_tracker.…" | None, "minIn": 5, "minOut": 5, …}
(turno, giorni, ore previste e assenze le usa solo la plancia per i conti). Le può cambiare la persona stessa o un amministratore,
con il comando nduja_dashboard/lavoro_imposta (non serve essere amministratori come per save_layout).

Il registro sta nei dati della casa, sezione «lavoro» (così finisce nelle copie di sicurezza):
    {"p": {person_id: {"ev": [{"id", "q": secondi UTC, "e": "in" | "out", "m": 1 se messa a mano, "n": nota}],
                       "ass": {"AAAA-MM-GG": {"k": "ferie" | "malattia" | …, "n": nota}}}}}
Privacy: il registro di una persona lo leggono e lo cambiano solo lei (l'utente collegato alla persona) e gli amministratori.
Per questo la sezione «lavoro» non passa da casa_get / casa_save (__init__.py la toglie) ma dai comandi qui sotto.

Come conta: ascolta lo stato della persona (o del tracker scelto). Quando entra in una zona di lavoro aspetta «minIn» minuti:
se è ancora dentro registra l'entrata all'ora in cui è entrata davvero; un passaggio veloce non conta. Lo stesso per l'uscita
con «minOut». All'avvio di Home Assistant rimette a posto: se è dentro e l'ultima voce è un'uscita (o non c'è), registra
l'entrata dall'ora del cambio di stato, e viceversa.

🚑 Chi lavora in giro (0.8.45, #48: ambulanza, autisti, tecnici): con «giro» acceso, un'uscita dalla zona durante il turno (da un'ora
prima dell'inizio alla fine) non conta subito: si aspetta la fine del turno. Se a fine turno è ancora fuori, l'uscita si registra
all'ora di fine turno; se rientra in zona, l'attesa si annulla e conta l'uscita vera dopo; se arriva a casa prima della fine, l'uscita
vale dall'ora in cui ha lasciato il lavoro. Il turno è quello delle scelte (orario fisso o a turni, giorni abituali, calendario):
fuori turno, o in un giorno senza turno, le uscite contano come sempre.
"""
from __future__ import annotations

import json
import logging
import secrets
from collections.abc import Awaitable, Callable
from datetime import date, datetime, timedelta
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, State, callback
from homeassistant.helpers.event import async_track_point_in_utc_time, async_track_state_change_event
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

SEZ = "lavoro"
GIORNI_TENUTI = 400          # il registro tiene poco più di un anno (la sezione ha un limite di peso)
NOMI_ZONA = ("lavoro", "work", "ufficio", "office")
PERSONA = vol.All(str, vol.Match(r"^person\.[a-z0-9_]+$"))
GIORNO = vol.All(str, vol.Match(r"^\d{4}-\d{2}-\d{2}$"))
NOTA = vol.All(str, vol.Length(max=200))
TIPO = vol.All(str, vol.Length(min=1, max=30))

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


# ---------------- scelte e zone ----------------
def scelte(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    """Le persone con il lavoro acceso: {person_id: scelte}."""
    L = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("lavoro") or {}
    return {pid: c for pid, c in L.items() if isinstance(c, dict) and c.get("on") and str(pid).startswith("person.")}


def zone_di(hass: HomeAssistant, c: dict[str, Any]) -> list[str]:
    """Le zone di lavoro scelte; se non ce ne sono, quelle che si chiamano «Lavoro», «Work», «Ufficio» o «Office»."""
    Z = [z for z in (c.get("zone") or []) if isinstance(z, str) and z.startswith("zone.")]
    if Z:
        return Z
    return [s.entity_id for s in hass.states.async_all("zone")
            if any(n in str(s.attributes.get("friendly_name") or s.entity_id).lower() for n in NOMI_ZONA)]


def _norma(s: Any) -> str:
    return "".join(ch for ch in str(s or "").lower() if ch.isalnum())


def dentro(hass: HomeAssistant, stato: str, zone: list[str]) -> bool | None:
    """Lo stato (il nome della zona, come lo scrive Home Assistant) è una zona di lavoro? None se lo stato non si sa."""
    if stato in ("unknown", "unavailable", ""):
        return None
    n = _norma(stato)
    for z in zone:
        zs = hass.states.get(z)
        nomi = {_norma(z.split(".", 1)[1])}
        if zs is not None:
            nomi.add(_norma(zs.attributes.get("friendly_name")))
        if n in nomi:
            return True
    return False


def minuti(c: dict[str, Any], k: str) -> int:
    try:
        return max(0, min(240, int(c.get(k, 5))))
    except (TypeError, ValueError):
        return 5


def _hm(s: Any) -> int | None:
    try:
        h, m = str(s or "").split(":")
        return int(h) * 60 + int(m)
    except (TypeError, ValueError):
        return None


def turno_del(c: dict[str, Any], g: date) -> dict[str, Any] | None:
    """Il turno di quel giorno, con le stesse regole della plancia (lavoro.js, turnoDel)."""
    abit = g.weekday() in (c.get("giorni") if isinstance(c.get("giorni"), list) else [0, 1, 2, 3, 4])
    if c.get("turno") != "turni":
        return (c.get("fisso") if isinstance(c.get("fisso"), dict) else {"da": "08:00", "a": "17:00"}) if abit else None
    T = [x for x in (c.get("turni") or []) if isinstance(x, dict)]
    v = (c.get("cal") or {}).get(g.isoformat()) if isinstance(c.get("cal"), dict) else None
    if v == "r":
        return None
    if v:
        return next((x for x in T if x.get("id") == v), None)
    return T[0] if abit and T else None


def finestra(c: dict[str, Any], g: date) -> tuple[datetime, datetime] | None:
    """Inizio e fine del turno del giorno g (la fine può essere il giorno dopo, per la notte)."""
    tu = turno_del(c, g)
    da, a = (_hm(tu.get("da")), _hm(tu.get("a"))) if tu else (None, None)
    if da is None or a is None:
        return None
    inizio = dt_util.start_of_local_day(g) + timedelta(minutes=da)
    return inizio, inizio + timedelta(minutes=((a - da + 1440) % 1440) or 1440)


def fine_turno(c: dict[str, Any], quando: datetime) -> datetime | None:
    """Per chi lavora in giro: se «quando» cade in un turno (da un'ora prima dell'inizio alla fine), la fine di quel turno."""
    if not c.get("giro"):
        return None
    g = dt_util.as_local(quando).date()
    for x in (g - timedelta(days=1), g):
        w = finestra(c, x)
        if w and w[0] - timedelta(hours=1) <= quando < w[1]:
            return w[1]
    return None


def entita(c: dict[str, Any], pid: str) -> str:
    tr = c.get("tracker")
    return tr if isinstance(tr, str) and tr.startswith("device_tracker.") else pid


# ---------------- registro ----------------
def registro(leggi: Leggi, hass: HomeAssistant) -> dict[str, Any]:
    d = leggi(hass, SEZ)["dati"]
    return d if isinstance(d, dict) else {}


def eventi(d: dict[str, Any], pid: str) -> list[dict[str, Any]]:
    return ((d.get("p") or {}).get(pid) or {}).get("ev") or []


def ultimo(d: dict[str, Any], pid: str) -> dict[str, Any] | None:
    E = eventi(d, pid)
    return max(E, key=lambda e: e.get("q", 0)) if E else None


def pulisci(p: dict[str, Any], adesso: datetime) -> None:
    """Toglie le voci più vecchie di GIORNI_TENUTI e mette in ordine le entrate e le uscite."""
    limite = (adesso - timedelta(days=GIORNI_TENUTI)).timestamp()
    p["ev"] = sorted((e for e in p.get("ev") or [] if e.get("q", 0) >= limite), key=lambda e: e.get("q", 0))
    gl = (adesso - timedelta(days=GIORNI_TENUTI)).date().isoformat()
    p["ass"] = {k: v for k, v in (p.get("ass") or {}).items() if k >= gl}


def nuovo_id() -> str:
    return secrets.token_hex(4)


async def aggiungi(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi, pid: str, tipo: str, quando: datetime,
                   mano: bool = False, nota: str = "") -> dict[str, Any]:
    d = registro(leggi, hass)
    d = {**d, "p": dict(d.get("p") or {})}
    p = dict(d["p"].get(pid) or {})
    ev = {"id": nuovo_id(), "q": int(quando.timestamp()), "e": tipo}
    if mano:
        ev["m"] = 1
    if nota:
        ev["n"] = nota
    p["ev"] = [*(p.get("ev") or []), ev]
    pulisci(p, dt_util.utcnow())
    d["p"][pid] = p
    await scrivi(hass, SEZ, d)
    return ev


# ---------------- ascolto delle persone ----------------
class Presenze:
    """Ascolta gli stati delle persone con il lavoro acceso e registra entrate e uscite (con l'attesa dei minuti scelti)."""

    def __init__(self, hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
        self.hass, self.leggi, self.scrivi = hass, leggi, scrivi
        self.attese: dict[str, tuple[str, Callable[[], None]]] = {}   # pid -> ("in"|"out", annulla)
        self.ascolto: Callable[[], None] | None = None
        self.mappa: dict[str, str] = {}   # entità ascoltata -> pid
        self.giro: dict[str, tuple[datetime, datetime]] = {}   # pid -> (uscita vera, fine del turno) per chi lavora in giro

    @callback
    def rifai(self, riavvio: bool = False) -> None:
        """Rifà gli ascolti (scelte cambiate) e controlla subito ogni persona."""
        if self.ascolto:
            self.ascolto()
            self.ascolto = None
        S = scelte(self.hass)
        for pid in [p for p in self.attese if p not in S]:
            self.attese.pop(pid)[1]()
            self.giro.pop(pid, None)
        self.mappa = {entita(c, pid): pid for pid, c in S.items()}
        if self.mappa:
            self.ascolto = async_track_state_change_event(self.hass, list(self.mappa), self._cambio)
        for ent, pid in self.mappa.items():
            st = self.hass.states.get(ent)
            if st is not None:
                self.controlla(pid, st)

    @callback
    def _cambio(self, ev: Event) -> None:
        pid = self.mappa.get(ev.data.get("entity_id"))
        st = ev.data.get("new_state")
        if pid and st is not None:
            self.controlla(pid, st)

    @callback
    def controlla(self, pid: str, st: State, adesso: datetime | None = None) -> str | None:
        """Decide cosa fare con lo stato attuale: niente, aspettare o registrare. Restituisce "in"/"out" se ha messo un'attesa."""
        c = scelte(self.hass).get(pid)
        if not c:
            return None
        d = dentro(self.hass, st.state, zone_di(self.hass, c))
        if d is None:
            return None   # stato sconosciuto: aspetto il prossimo
        u = ultimo(registro(self.leggi, self.hass), pid)
        serve = "in" if d and (u is None or u.get("e") != "in") else "out" if not d and u is not None and u.get("e") == "in" else None
        att = self.attese.get(pid)
        if att and att[0] != serve:
            self.attese.pop(pid)[1]()   # è tornato indietro prima del tempo: il passaggio non conta
            self.giro.pop(pid, None)
            att = None
        if att and serve == "out" and pid in self.giro and st.state == "home":
            # in giro, ma è arrivato a casa prima della fine del turno: l'uscita vale da quando ha lasciato il lavoro
            self.attese.pop(pid)[1]()
            self.hass.async_create_task(self._registra(pid, "out", self.giro.pop(pid)[0], st.entity_id))
            return None
        if serve is None or att:
            return None
        adesso = adesso or dt_util.utcnow()
        da = st.last_changed
        if u is not None and da.timestamp() <= u.get("q", 0):
            da = dt_util.utc_from_timestamp(u.get("q", 0) + 60)   # mai prima dell'ultima voce
        quando = da + timedelta(minutes=minuti(c, "minIn" if serve == "in" else "minOut"))
        fine = fine_turno(c, da) if serve == "out" and st.state != "home" else None
        reg_da = da
        if fine is not None:
            quando, reg_da = max(quando, fine), max(da, fine)   # 🚑 in giro: si aspetta la fine del turno
        if quando <= adesso:
            self.hass.async_create_task(self._registra(pid, serve, reg_da, st.entity_id))
            return None
        if fine is not None:
            self.giro[pid] = (da, fine)
        self.attese[pid] = (serve, async_track_point_in_utc_time(self.hass, self._scade(pid, serve, reg_da), quando))
        return serve

    def _scade(self, pid: str, tipo: str, da: datetime):
        async def scatta(_ora: datetime) -> None:
            self.attese.pop(pid, None)
            self.giro.pop(pid, None)
            c = scelte(self.hass).get(pid)
            st = self.hass.states.get(entita(c, pid)) if c else None
            if st is None:
                return
            d = dentro(self.hass, st.state, zone_di(self.hass, c))
            if d is None or d != (tipo == "in"):
                self.controlla(pid, st)
                return
            await self._registra(pid, tipo, da, st.entity_id)
        return scatta

    async def _registra(self, pid: str, tipo: str, da: datetime, ent: str) -> None:
        u = ultimo(registro(self.leggi, self.hass), pid)
        if (u is not None and u.get("e") == tipo) or (u is None and tipo == "out"):
            return
        await aggiungi(self.hass, self.leggi, self.scrivi, pid, tipo, da)
        _LOGGER.debug("Lavoro: %s %s alle %s (%s)", pid, tipo, da, ent)

    @callback
    def ferma(self) -> None:
        if self.ascolto:
            self.ascolto()
            self.ascolto = None
        for _t, annulla in self.attese.values():
            annulla()
        self.attese.clear()
        self.giro.clear()


# ---------------- permessi ----------------
def puo(hass: HomeAssistant, user, pid: str) -> bool:
    """La persona stessa (l'utente collegato) o un amministratore."""
    if user is None:
        return False
    if user.is_admin:
        return True
    st = hass.states.get(pid)
    return st is not None and st.attributes.get("user_id") == user.id


def _vista(hass: HomeAssistant, user, d: dict[str, Any]) -> dict[str, Any]:
    return {pid: p for pid, p in (d.get("p") or {}).items() if puo(hass, user, pid)}


def _giorni(dal: str, al: str) -> list[str]:
    a, b = date.fromisoformat(dal), date.fromisoformat(al)
    if b < a:
        a, b = b, a
    if (b - a).days > 366:
        raise vol.Invalid("troppi giorni")
    return [(a + timedelta(days=i)).isoformat() for i in range((b - a).days + 1)]


def cambia(p: dict[str, Any], msg: dict[str, Any], adesso: datetime) -> None:
    """Applica una correzione a mano al registro di una persona (p viene cambiato)."""
    op = msg["op"]
    ev = list(p.get("ev") or [])
    ass = dict(p.get("ass") or {})
    if op == "aggiungi":
        if msg.get("q") is None or msg.get("e") not in ("in", "out"):
            raise vol.Invalid("manca q o e")
        x = {"id": nuovo_id(), "q": int(msg["q"]), "e": msg["e"], "m": 1}
        if msg.get("n"):
            x["n"] = msg["n"]
        ev.append(x)
    elif op == "sposta":
        trovato = False
        for i, x in enumerate(ev):
            if x.get("id") == msg.get("ev"):
                y = {**x, "m": 1}
                if msg.get("q") is not None:
                    y["q"] = int(msg["q"])
                if msg.get("e") in ("in", "out"):
                    y["e"] = msg["e"]
                if "n" in msg:
                    if msg["n"]:
                        y["n"] = msg["n"]
                    else:
                        y.pop("n", None)
                ev[i] = y
                trovato = True
        if not trovato:
            raise vol.Invalid("voce non trovata")
    elif op == "togli":
        prima = len(ev)
        ev = [x for x in ev if x.get("id") != msg.get("ev")]
        if len(ev) == prima:
            raise vol.Invalid("voce non trovata")
    elif op == "assenza":
        G = _giorni(msg["dal"], msg.get("al") or msg["dal"])
        for g in G:
            if msg.get("k"):
                ass[g] = {"k": msg["k"], **({"n": msg["n"]} if msg.get("n") else {})}
            else:
                ass.pop(g, None)
    else:
        raise vol.Invalid("op")
    if any(x.get("q", 0) > adesso.timestamp() + 60 for x in ev):
        raise vol.Invalid("futuro")
    p["ev"], p["ass"] = ev, ass
    pulisci(p, adesso)


# ---------------- comandi della plancia ----------------
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/lavoro_get"})
@callback
def ws_lavoro_get(hass: HomeAssistant, connection, msg) -> None:
    """Il registro delle persone che l'utente può vedere (la sua, o tutte per un amministratore), con le attese in corso."""
    lv = hass.data.get(DOMAIN, {}).get("lavoro")
    if lv is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja Dashboard non è configurata")
        return
    d = lv.leggi(hass, SEZ)
    P = _vista(hass, connection.user, d["dati"] if isinstance(d["dati"], dict) else {})
    attese = {pid: a[0] for pid, a in lv.presenze.attese.items() if puo(hass, connection.user, pid)}
    giro = {pid: int(g[1].timestamp()) for pid, g in lv.presenze.giro.items() if puo(hass, connection.user, pid)}
    connection.send_result(msg["id"], {"rev": d["rev"], "persone": P, "attese": attese, "giro": giro})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/lavoro_cambia",
    vol.Required("persona"): PERSONA,
    vol.Required("op"): vol.In(["aggiungi", "sposta", "togli", "assenza"]),
    vol.Optional("ev"): vol.All(str, vol.Length(max=16)),
    vol.Optional("q"): vol.All(int, vol.Range(min=0)),
    vol.Optional("e"): vol.In(["in", "out"]),
    vol.Optional("n"): NOTA,
    vol.Optional("dal"): GIORNO,
    vol.Optional("al"): GIORNO,
    vol.Optional("k"): vol.Any(None, TIPO),
})
@websocket_api.async_response
async def ws_lavoro_cambia(hass: HomeAssistant, connection, msg) -> None:
    """Correzioni a mano (aggiungi, sposta o togli un'entrata/uscita) e assenze (anche dal… al…): la persona o un amministratore."""
    lv = hass.data.get(DOMAIN, {}).get("lavoro")
    if lv is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja Dashboard non è configurata")
        return
    pid = msg["persona"]
    if not puo(hass, connection.user, pid):
        connection.send_error(msg["id"], "unauthorized", "solo la persona o un amministratore")
        return
    if msg["op"] == "assenza" and not msg.get("dal"):
        connection.send_error(msg["id"], "invalid_format", "manca dal")
        return
    d = registro(lv.leggi, hass)
    d = {**d, "p": dict(d.get("p") or {})}
    p = dict(d["p"].get(pid) or {})
    try:
        cambia(p, msg, dt_util.utcnow())
    except (vol.Invalid, ValueError) as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    d["p"][pid] = p
    rev = await lv.scrivi(hass, SEZ, d)
    # una correzione può cambiare l'ultima voce: ricontrollo la persona (per esempio un'uscita messa a mano mentre è ancora dentro)
    c = scelte(hass).get(pid)
    st = hass.states.get(entita(c, pid)) if c else None
    if st is not None:
        a = lv.presenze.attese.pop(pid, None)
        if a:
            a[1]()
        lv.presenze.giro.pop(pid, None)
        lv.presenze.controlla(pid, st)
    connection.send_result(msg["id"], {"rev": rev, "persona": p})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/lavoro_imposta",
    vol.Required("persona"): PERSONA,
    vol.Required("scelte"): vol.Any(None, dict),
})
@websocket_api.async_response
async def ws_lavoro_imposta(hass: HomeAssistant, connection, msg) -> None:
    """Salva le scelte del lavoro di una persona in LAYOUT["lavoro"]: la persona stessa o un amministratore."""
    data = hass.data.get(DOMAIN, {})
    lv = data.get("lavoro")
    if lv is None or "store" not in data:
        connection.send_error(msg["id"], "not_ready", "'Nduja Dashboard non è configurata")
        return
    pid = msg["persona"]
    if not puo(hass, connection.user, pid):
        connection.send_error(msg["id"], "unauthorized", "solo la persona o un amministratore")
        return
    if msg["scelte"] is not None and len(json.dumps(msg["scelte"])) > 32 * 1024:
        connection.send_error(msg["id"], "too_big", "scelte troppo grandi")
        return
    layout = dict(data.get("layout") or {})
    L = dict(layout.get("lavoro") or {})
    if msg["scelte"] is None:
        L.pop(pid, None)
    else:
        L[pid] = msg["scelte"]
    layout["lavoro"] = L
    data["layout"] = layout
    await data["store"].async_save(layout)
    hass.bus.async_fire(lv.evento_layout, {})
    lv.presenze.rifai()
    connection.send_result(msg["id"], {"lavoro": L})


class Lavoro:
    def __init__(self, hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi, evento_layout: str) -> None:
        self.leggi, self.scrivi, self.evento_layout = leggi, scrivi, evento_layout
        self.presenze = Presenze(hass, leggi, scrivi)
        self.annulla: list[Callable[[], None]] = []


@callback
def async_setup_lavoro(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi, evento_layout: str) -> None:
    """Comandi e ascolto delle persone; si rifà quando cambiano le scelte (una volta sola)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("lavoro"):
        return
    lv = data["lavoro"] = Lavoro(hass, leggi, scrivi, evento_layout)
    if not data.get("lavoro_comandi"):
        data["lavoro_comandi"] = True
        websocket_api.async_register_command(hass, ws_lavoro_get)
        websocket_api.async_register_command(hass, ws_lavoro_cambia)
        websocket_api.async_register_command(hass, ws_lavoro_imposta)

    @callback
    def scelte_cambiate(_ev: Event) -> None:
        lv.presenze.rifai()

    lv.annulla.append(hass.bus.async_listen(evento_layout, scelte_cambiate))
    if hass.is_running:
        lv.presenze.rifai(True)
    else:
        from homeassistant.const import EVENT_HOMEASSISTANT_STARTED

        @callback
        def avviato(_ev: Event) -> None:
            lv.presenze.rifai(True)
        lv.annulla.append(hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, avviato))


@callback
def async_remove_lavoro(hass: HomeAssistant) -> None:
    lv = hass.data.get(DOMAIN, {}).pop("lavoro", None)
    if lv is None:
        return
    lv.presenze.ferma()
    for a in lv.annulla:
        try:
            a()
        except ValueError:
            pass   # l'ascolto «una volta sola» è già scattato
