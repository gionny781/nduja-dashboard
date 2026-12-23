"""⏰ Promemoria qualche ora prima (0.8.45, #47): agenda, faccende e scadenze, anche a plancia chiusa.

Scelte della casa (amministratori, LAYOUT["promemoria"]):
    { "agenda": minuti, "cal": { "calendar.x": minuti | 0 }, "faccende": minuti, "scadenze": minuti, "ora": "HH:MM" }
- minuti = quanto prima (15 … 7 giorni); senza valore quella parte è spenta. 0 per un calendario = mai per quel calendario.
- per una faccenda «prima» nella faccenda stessa (dati della casa, sezione «faccende») vince sulla scelta generale; 0 = mai.
- le cose senza ora (eventi di tutto il giorno, faccende, scadenze senza ora) valgono all'ora «ora» del loro giorno (09:00 se non
  si sceglie): «2 ore prima» = alle 07:00, «1 giorno prima» = alle 09:00 del giorno prima. Le scadenze senza ora hanno già i loro
  promemoria a giorni (pagina Scadenze → 🔔): qui contano solo quelle con l'ora.
Dove: sugli stessi telefoni degli avvisi (Home → Avvisi → 📱, LAYOUT["notifiche"]: servizi notify e telefoni dell'app «Nduja Casa»).
Senza telefoni scelti non parte niente.

Ogni minuto guardo cosa è da ricordare; un promemoria parte una volta sola (le chiavi mandate stanno in
.storage/nduja_dashboard.promemoria_inviati) e solo entro TOLLERANZA dall'ora giusta, così dopo un riavvio lungo non arrivano
promemoria vecchi. Gli eventi dei calendari li chiedo a Home Assistant (calendar.get_events) al massimo ogni OGNI_CAL.
"""
from __future__ import annotations

import hashlib
import logging
import time
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

TOLLERANZA = timedelta(minutes=30)
OGNI_CAL = 10 * 60          # secondi tra due letture dei calendari
TENGO_S = 21 * 24 * 3600    # dimentico le chiavi più vecchie di tre settimane
MAX_PRIMA = 7 * 24 * 60     # minuti
STORE = f"{DOMAIN}.promemoria_inviati"

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]


def minuti(v: Any) -> int | None:
    """Minuti prima: None = spento (o non scelto), 0 = mai."""
    if v is None or v == "" or isinstance(v, bool):
        return None
    try:
        n = int(v)
    except (TypeError, ValueError):
        return None
    return max(0, min(MAX_PRIMA, n))


def ora_giorno(conf: dict[str, Any]) -> tuple[int, int]:
    try:
        h, m = str(conf.get("ora") or "09:00").split(":")
        return max(0, min(23, int(h))), max(0, min(59, int(m)))
    except (TypeError, ValueError):
        return 9, 0


def a_ora(g: date, hm: tuple[int, int]) -> datetime:
    return dt_util.start_of_local_day(g) + timedelta(hours=hm[0], minutes=hm[1])


def _data(s: Any) -> date | None:
    try:
        return date.fromisoformat(str(s)[:10])
    except (TypeError, ValueError):
        return None


def _quando(s: Any) -> datetime | None:
    d = dt_util.parse_datetime(str(s or "")) if "T" in str(s or "") or " " in str(s or "").strip() else None
    if d is None:
        return None
    return dt_util.as_utc(d if d.tzinfo else d.replace(tzinfo=dt_util.get_default_time_zone()))


def _it(hass: HomeAssistant) -> bool:
    return str(hass.config.language or "it").lower().startswith("it")


def giorno_testo(hass: HomeAssistant, d: datetime | date, adesso: datetime) -> str:
    """«Oggi», «Domani» o «lunedì 28/12»."""
    it = _it(hass)
    g = d if isinstance(d, date) and not isinstance(d, datetime) else dt_util.as_local(d).date()
    diff = (g - dt_util.as_local(adesso).date()).days
    if diff == 0:
        return "Oggi" if it else "Today"
    if diff == 1:
        return "Domani" if it else "Tomorrow"
    nomi = (["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"] if it
            else ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])
    return f"{nomi[g.weekday()]} {g.day:02d}/{g.month:02d}"


def ora_testo(d: datetime) -> str:
    return dt_util.as_local(d).strftime("%H:%M")


# ---------------- cosa ricordare ----------------
def da_agenda(hass: HomeAssistant, conf: dict[str, Any], eventi: dict[str, list[dict[str, Any]]], adesso: datetime) -> list[dict[str, Any]]:
    """[{chiave, quando, titolo, testo, pagina}] dagli eventi dei calendari (evento = come lo dà calendar.get_events)."""
    gen, per = minuti(conf.get("agenda")), conf.get("cal") if isinstance(conf.get("cal"), dict) else {}
    hm, it, out = ora_giorno(conf), _it(hass), []
    for cal, E in eventi.items():
        p = minuti(per.get(cal)) if cal in per else gen
        if not p:
            continue
        for ev in E:
            start = ev.get("start")
            tutto = len(str(start or "")) <= 10
            if tutto:
                g = _data(start)
                if g is None:
                    continue
                rif = a_ora(g, hm)
                testo = f"{giorno_testo(hass, g, adesso)}, " + ("tutto il giorno" if it else "all day")
            else:
                rif = _quando(start)
                if rif is None:
                    continue
                testo = f"{giorno_testo(hass, rif, adesso)} " + ("alle " if it else "at ") + ora_testo(rif)
            if ev.get("location"):
                testo += " · 📍 " + str(ev["location"])[:80]
            nome = str(ev.get("summary") or ("(senza titolo)" if it else "(untitled)"))[:120]
            out.append({"chiave": f"cal|{cal}|{ev.get('uid') or nome}|{start}|{p}", "quando": rif - timedelta(minutes=p),
                        "titolo": "📅 " + nome, "testo": testo, "pagina": "calendario"})
    return out


def da_faccende(hass: HomeAssistant, conf: dict[str, Any], lavori: list[dict[str, Any]], adesso: datetime) -> list[dict[str, Any]]:
    """Le faccende da rifare (ultima volta + ogni quanti giorni, come la pagina Faccende); quelle mai fatte no."""
    gen, hm, it, out = minuti(conf.get("faccende")), ora_giorno(conf), _it(hass), []
    for l in lavori:
        if not isinstance(l, dict) or not l.get("id") or not l.get("ultima"):
            continue
        p = minuti(l["prima"]) if "prima" in l and l["prima"] is not None else gen
        if not p:
            continue
        ultima = _quando(l["ultima"])
        if ultima is None:
            continue
        try:
            ogni = max(1, min(365, round(float(l.get("ogni") or 7))))
        except (TypeError, ValueError):
            ogni = 7
        g = dt_util.as_local(ultima).date() + timedelta(days=ogni)
        rif = a_ora(g, hm)
        testo = (f"Da fare: {giorno_testo(hass, g, adesso).lower()}" if it else f"Due: {giorno_testo(hass, g, adesso).lower()}")
        chi = l.get("tocca") if l.get("modo") != "fisso" else None
        C = [x for x in (l.get("chi") or []) if isinstance(x, str)]
        chi = chi if chi in C else C[0] if C else None
        if chi and hass.states.get(chi) is not None:
            n = hass.states.get(chi).attributes.get("friendly_name") or chi
            testo += (" · tocca a " if it else " · ") + str(n) + ("" if it else "'s turn")
        out.append({"chiave": f"fac|{l['id']}|{g.isoformat()}|{p}", "quando": rif - timedelta(minutes=p),
                    "titolo": (l.get("icona") or "🧹") + " " + str(l.get("nome") or "")[:80], "testo": testo, "pagina": "faccende"})
    return out


def da_scadenze(hass: HomeAssistant, conf: dict[str, Any], voci: list[dict[str, Any]], adesso: datetime) -> list[dict[str, Any]]:
    """Le scadenze con l'ora (due_datetime); quelle con il solo giorno hanno già i promemoria a giorni della pagina Scadenze."""
    p, it, out = minuti(conf.get("scadenze")), _it(hass), []
    if not p:
        return out
    for x in voci:
        if not isinstance(x, dict) or x.get("status") == "completed":
            continue
        rif = _quando(x.get("due"))
        if rif is None:
            continue
        testo = f"{giorno_testo(hass, rif, adesso)} " + ("alle " if it else "at ") + ora_testo(rif)
        out.append({"chiave": f"sca|{x.get('uid')}|{x.get('due')}|{p}", "quando": rif - timedelta(minutes=p),
                    "titolo": "⏰ " + str(x.get("summary") or "")[:120], "testo": testo, "pagina": "scadenze"})
    return out


def da_mandare(voci: list[dict[str, Any]], inviati: dict[str, float], adesso: datetime) -> list[dict[str, Any]]:
    """Quelli arrivati all'ora giusta (da non più di TOLLERANZA) e non ancora mandati."""
    return [v for v in voci if v["chiave"] not in inviati and v["quando"] <= adesso < v["quando"] + TOLLERANZA]


# ---------------- il giro di ogni minuto ----------------
class Promemoria:
    def __init__(self, hass: HomeAssistant, leggi: Leggi) -> None:
        self.hass, self.leggi = hass, leggi
        self.store: Store = Store(hass, 1, STORE)
        self.inviati: dict[str, float] = {}
        self.cal: dict[str, list[dict[str, Any]]] = {}
        self.cal_quando = 0.0
        self.cal_chiave = ""
        self.annulla: Callable[[], None] | None = None
        self.lavora = False

    def conf(self) -> dict[str, Any]:
        c = (self.hass.data.get(DOMAIN, {}).get("layout") or {}).get("promemoria")
        return c if isinstance(c, dict) else {}

    def telefoni(self) -> dict[str, Any]:
        n = (self.hass.data.get(DOMAIN, {}).get("layout") or {}).get("notifiche")
        return n if isinstance(n, dict) else {}

    async def calendari(self, conf: dict[str, Any], adesso: datetime) -> dict[str, list[dict[str, Any]]]:
        per = conf.get("cal") if isinstance(conf.get("cal"), dict) else {}
        gen = minuti(conf.get("agenda"))
        ids = sorted(s.entity_id for s in self.hass.states.async_all("calendar")
                     if (minuti(per.get(s.entity_id)) if s.entity_id in per else gen))
        if not ids:
            return {}
        massimo = max([minuti(per.get(i)) or 0 for i in ids if i in per] + [gen or 0])
        chiave = ",".join(ids) + f"|{massimo}"
        if chiave == self.cal_chiave and time.time() - self.cal_quando < OGNI_CAL:
            return self.cal
        da = dt_util.start_of_local_day(dt_util.as_local(adesso).date())
        a = adesso + timedelta(minutes=massimo) + timedelta(days=2)
        try:
            r = await self.hass.services.async_call("calendar", "get_events", {"start_date_time": da.isoformat(), "end_date_time": a.isoformat()},
                                                    target={"entity_id": ids}, blocking=True, return_response=True)
        except Exception as err:  # noqa: BLE001 — un calendario che non risponde non deve fermare gli altri promemoria
            _LOGGER.debug("Promemoria: calendari non letti: %s", err)
            return self.cal
        self.cal = {i: list((r or {}).get(i, {}).get("events") or []) for i in ids}
        self.cal_quando, self.cal_chiave = time.time(), chiave
        return self.cal

    async def scadenze(self) -> list[dict[str, Any]]:
        lista = ((self.hass.data.get(DOMAIN, {}).get("layout") or {}).get("scadenze") or {}).get("lista")
        if not isinstance(lista, str) or self.hass.states.get(lista) is None:
            return []
        try:
            r = await self.hass.services.async_call("todo", "get_items", {"status": "needs_action"}, target={"entity_id": lista},
                                                    blocking=True, return_response=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Promemoria: scadenze non lette: %s", err)
            return []
        return list((r or {}).get(lista, {}).get("items") or [])

    async def voci(self, adesso: datetime) -> list[dict[str, Any]]:
        conf, V = self.conf(), []
        per = conf.get("cal") if isinstance(conf.get("cal"), dict) else {}
        if minuti(conf.get("agenda")) or any(minuti(v) for v in per.values()):
            V += da_agenda(self.hass, conf, await self.calendari(conf, adesso), adesso)
        d = (self.leggi(self.hass, "faccende") or {}).get("dati")
        lavori = d.get("lavori") if isinstance(d, dict) and isinstance(d.get("lavori"), list) else []
        V += da_faccende(self.hass, conf, lavori, adesso)
        if minuti(conf.get("scadenze")):
            V += da_scadenze(self.hass, conf, await self.scadenze(), adesso)
        return V

    async def manda(self, v: dict[str, Any]) -> None:
        T = self.telefoni()
        for s in T.get("servizi") or []:
            if isinstance(s, str) and self.hass.services.has_service("notify", s):
                try:
                    await self.hass.services.async_call("notify", s, {"title": v["titolo"], "message": v["testo"],
                                                                      "data": {"tag": "nduja_prom_" + hashlib.sha1(v["chiave"].encode()).hexdigest()[:12], "group": "nduja_promemoria"}}, blocking=True)
                except Exception as err:  # noqa: BLE001
                    _LOGGER.warning("Promemoria non mandato con notify.%s: %s", s, err)
        app = [x for x in T.get("app") or [] if isinstance(x, str)]
        if app and self.hass.services.has_service(DOMAIN, "notifica_app"):
            try:
                await self.hass.services.async_call(DOMAIN, "notifica_app", {"titolo": v["titolo"], "testo": v["testo"], "telefoni": app,
                                                                             "pagina": v["pagina"]}, blocking=True, return_response=True)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Promemoria non mandato all'app: %s", err)

    async def giro(self, adesso: datetime | None = None) -> list[dict[str, Any]]:
        """Un giro: manda quelli arrivati all'ora giusta. Restituisce quelli mandati (per le prove)."""
        if self.lavora:
            return []
        self.lavora = True
        try:
            adesso = adesso or dt_util.utcnow()
            conf, T = self.conf(), self.telefoni()
            if not conf or not (T.get("servizi") or T.get("app")):
                return []
            M = da_mandare(await self.voci(adesso), self.inviati, adesso)
            for v in M:
                self.inviati[v["chiave"]] = adesso.timestamp()
                await self.manda(v)
            if M:
                limite = adesso.timestamp() - TENGO_S
                self.inviati = {k: q for k, q in self.inviati.items() if q >= limite}
                await self.store.async_save({"inviati": self.inviati})
            return M
        finally:
            self.lavora = False

    async def avvia(self) -> None:
        d = await self.store.async_load() or {}
        self.inviati = {k: float(q) for k, q in (d.get("inviati") or {}).items() if isinstance(q, (int, float))}

        async def tic(_ora: datetime) -> None:
            try:
                await self.giro()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Promemoria: giro non riuscito")
        self.annulla = async_track_time_interval(self.hass, tic, timedelta(minutes=1))


async def async_setup_promemoria(hass: HomeAssistant, leggi: Leggi) -> None:
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("promemoria"):
        return
    p = data["promemoria"] = Promemoria(hass, leggi)
    await p.avvia()


@callback
def async_remove_promemoria(hass: HomeAssistant) -> None:
    p = hass.data.get(DOMAIN, {}).pop("promemoria", None)
    if p and p.annulla:
        p.annulla()
