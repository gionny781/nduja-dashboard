"""🔔 Notifiche ricche sull'app «Nduja Casa» 0.15.0 (0.8.41): foto della telecamera e pulsanti, la parte che decide in Home Assistant.

Tre tipi, scelti da un amministratore in ⚙️ Impostazioni → 🔔 Notifiche sull'iPhone → «Foto e pulsanti»:
- 🔔 citofono che suona: foto (e diretta tenendo premuta la notifica) della telecamera scelta, pulsanti «Apri cancello»,
  «Apri cancelletto»… (i comandi di apertura della pagina Citofono) e «Ignora». La plancia riconosce citofoni, squilli e comandi
  (pages/citofono.js) e li salva qui; Home Assistant ascolta gli squilli anche a plancia chiusa.
  Chi può aprire (pagina Citofono → ⚙️): con «solo amministratori» o «solo i dispositivi scelti» i pulsanti di apertura arrivano
  solo sui telefoni degli amministratori; gli altri ricevono foto e «Ignora».
- 🚗 garage o cancello aperto da più dei minuti degli avvisi (Home → Avvisi → ⚙️ «Rimasta aperta dopo»): pulsante «Chiudi»
  (cover.close_cover) e foto della telecamera del garage (pagina Sicurezza → ✏️ della porta) se c'è. Una volta per apertura.
  Chi lo riceve così non riceve anche l'avviso semplice «🚪 … aperta da N minuti» (campo «origine» del servizio, app_notifiche.py).
- 👤 persona davanti a una telecamera (sensori «persona» dei dispositivi con telecamera): spento di base, con una pausa fra due notifiche.
Il formato verso il ponte è in docs/sviluppo/0.8.41.md (uguale nell'app e nel ponte). Arrivano solo ai telefoni con l'app 0.15.0
o successiva: senza, non parte niente di nuovo e non cambia niente.

Scelte nello store dei telefoni: data["app"]["ricche"] = {
  "salvato": bool (finché un amministratore non salva, è tutto spento), "telefoni": [id] (vuoto = tutti quelli con l'app 0.15.0),
  "citofono": { on, foto, pulsanti, voci: { device_id: { nome, camera, suoni: [entity_id], azioni: [{ titolo, servizio, entity_id, conferma }] } } },
  "varco":    { on, foto, pulsanti, camere: { chiave del varco: camera.* | "none" } },
  "persona":  { on, foto, pulsanti, pausa_min, voci: [{ sensore, camera, nome }] } }
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
import unicodedata
from datetime import timedelta
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval

from . import app_notifiche as an
from .attivita import _it, _porta_min, cerca_varchi, stato_varco
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

GIRO_S = 20               # ogni quanto guardo garage e cancelli
CERCA_S = 300             # e ogni quanto li ricerco (o quando cambiano le scelte della plancia)
CITOFONO_PAUSA_S = 30     # due squilli a meno di 30 secondi = una notifica sola
PAUSA_DEF, PAUSA_MAX = 5, 120
MAX_APRI = 3              # pulsanti di apertura (più «Ignora» = 4, il massimo dell'app)
NON_OK = ("unknown", "unavailable", "")
CAMERA = re.compile(r"^camera\.[a-z0-9_]+$")
ENT = re.compile(r"^[a-z_]+\.[a-z0-9_]+$")
PERSONA = re.compile(r"person|persona|human|umano|people|face|volto|visitor|visitator", re.I)
PERSONA_NO = re.compile(r"vehicle|veicol|car\b|animal|pet\b|package|pacco|motion|moviment", re.I)


def _cfg(hass: HomeAssistant) -> dict[str, Any] | None:
    d = an._dati(hass)
    return d.get("ricche") if d else None


def _bool(v: Any, predef: bool) -> bool:
    return v if isinstance(v, bool) else predef


def carica(dati: Any) -> dict[str, Any]:
    """Dallo store (o dalla plancia): solo campi validi. Senza scelte salvate tutto spento."""
    d = dati if isinstance(dati, dict) else {}
    c = d.get("citofono") if isinstance(d.get("citofono"), dict) else {}
    v = d.get("varco") if isinstance(d.get("varco"), dict) else {}
    p = d.get("persona") if isinstance(d.get("persona"), dict) else {}
    voci_c = {}
    for k, x in (c.get("voci") or {}).items() if isinstance(c.get("voci"), dict) else []:
        if not isinstance(x, dict) or not re.match(r"^[0-9a-zA-Z_]{1,64}$", str(k)):
            continue
        cam = x.get("camera") if CAMERA.match(str(x.get("camera") or "")) else None
        suoni = [s for s in x.get("suoni") or [] if isinstance(s, str) and re.match(r"^(binary_sensor|event)\.[a-z0-9_]+$", s)][:10]
        azioni = []
        for a in x.get("azioni") or []:
            if not isinstance(a, dict):
                continue
            prova = an.azione_valida({**a, "id": "x"})
            if prova and prova.get("servizio"):
                azioni.append({k2: prova[k2] for k2 in ("titolo", "servizio", "entity_id", "conferma") if k2 in prova})
        voci_c[str(k)] = {"nome": str(x.get("nome") or "")[:60], "camera": cam, "suoni": suoni, "azioni": azioni[:MAX_APRI]}
    camere_v = {str(k): x for k, x in (v.get("camere") or {}).items()
                if ENT.match(str(k)) and (x == "none" or CAMERA.match(str(x)))} if isinstance(v.get("camere"), dict) else {}
    voci_p = []
    for x in p.get("voci") or []:
        if isinstance(x, dict) and re.match(r"^binary_sensor\.[a-z0-9_]+$", str(x.get("sensore") or "")):
            voci_p.append({"sensore": x["sensore"], "camera": x.get("camera") if CAMERA.match(str(x.get("camera") or "")) else None,
                           "nome": str(x.get("nome") or "")[:60]})
    try:
        pausa = min(PAUSA_MAX, max(1, round(float(p.get("pausa_min")))))
    except (TypeError, ValueError):
        pausa = PAUSA_DEF
    return {
        "salvato": bool(d.get("salvato")),
        "telefoni": [x for x in d.get("telefoni") or [] if isinstance(x, str) and re.match(r"^[0-9a-f]{12}$", x)][:30],
        "citofono": {"on": _bool(c.get("on"), False), "foto": _bool(c.get("foto"), True), "pulsanti": _bool(c.get("pulsanti"), True), "voci": voci_c},
        "varco": {"on": _bool(v.get("on"), False), "foto": _bool(v.get("foto"), True), "pulsanti": _bool(v.get("pulsanti"), True), "camere": camere_v},
        "persona": {"on": _bool(p.get("on"), False), "foto": _bool(p.get("foto"), True), "pulsanti": _bool(p.get("pulsanti"), True),
                    "pausa_min": pausa, "voci": voci_p[:20]},
    }


def destinatari(hass: HomeAssistant) -> list[str]:
    """i telefoni che ricevono le notifiche ricche: app 0.15.0 o successiva, e tra quelli scelti (nessuna scelta = tutti)"""
    c = _cfg(hass) or {}
    scelti = set(c.get("telefoni") or [])
    return [pid for pid, t in an.telefoni(hass).items() if an.ricco(t) and (not scelti or pid in scelti)]


def _attivo(hass: HomeAssistant, tipo: str) -> bool:
    c = _cfg(hass) or {}
    return bool(c.get("salvato") and (c.get(tipo) or {}).get("on"))


def _slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")[:32] or "apri"


def _foto(hass: HomeAssistant, camera: str | None) -> dict[str, Any]:
    if not camera or not CAMERA.match(camera) or hass.states.get(camera) is None:
        return {}
    return {"immagine": camera, "telecamera": camera}


class Ricche:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.togli: list = []
        self.ultimo: dict[str, float] = {}           # anti-raffica: chiave → secondi
        self.avvisati: dict[str, float] = {}         # varco → «aperto dal» già segnalato (una volta per apertura)
        self.varchi: list[dict[str, Any]] = []
        self.cercati, self.layout_id = 0.0, None
        self.admin: dict[str, bool] = {}

    # --- ascolto ---
    @callback
    def riparti(self) -> None:
        """scelte cambiate: riascolto gli squilli e i sensori di persona"""
        for f in self.togli:
            f()
        self.togli = []
        c = _cfg(self.hass) or {}
        if _attivo(self.hass, "citofono"):
            suoni = [s for v in c["citofono"]["voci"].values() for s in v["suoni"]]
            if suoni:
                self.togli.append(async_track_state_change_event(self.hass, list(dict.fromkeys(suoni)), self._squillo))
        if _attivo(self.hass, "persona"):
            sens = [v["sensore"] for v in c["persona"]["voci"]]
            if sens:
                self.togli.append(async_track_state_change_event(self.hass, sens, self._persona))
        self.cercati = 0.0

    def ferma(self) -> None:
        for f in self.togli:
            f()
        self.togli = []

    # --- 🔔 citofono ---
    @callback
    def _squillo(self, ev: Event) -> None:
        vecchio, nuovo = ev.data.get("old_state"), ev.data.get("new_state")
        if nuovo is None or vecchio is None or nuovo.state in NON_OK or vecchio.state in ("unavailable",):
            return
        eid = ev.data["entity_id"]
        if eid.startswith("binary_sensor."):
            if not (nuovo.state == "on" and vecchio.state == "off"):
                return
        elif nuovo.state == vecchio.state:   # event.*: lo stato è l'ora dell'ultimo evento
            return
        c = _cfg(self.hass) or {}
        for dev, v in c.get("citofono", {}).get("voci", {}).items():
            if eid in v["suoni"]:
                self.hass.async_create_task(self.citofono(dev), "nduja citofono sull'app")
                return

    async def citofono(self, dev: str, prova_per: str | None = None) -> dict[str, str]:
        """manda la notifica del citofono. prova_per (id utente): solo ai suoi telefoni, con i pulsanti senza comando"""
        hass, c = self.hass, _cfg(self.hass) or {}
        cc = c.get("citofono") or {}
        v = (cc.get("voci") or {}).get(dev)
        if v is None:
            return {}
        ora = time.monotonic()
        if prova_per is None:
            if ora - self.ultimo.get("cit:" + dev, -1e9) < CITOFONO_PAUSA_S:
                return {}
            self.ultimo["cit:" + dev] = ora
        it = _it(hass)
        nome = v["nome"] or ("Citofono" if it else "Intercom")
        ricchi = _foto(hass, v["camera"]) if cc.get("foto") else {}
        apri: list[dict[str, Any]] = []
        if cc.get("pulsanti"):
            ricchi["categoria"] = "citofono"
            visti: set[str] = {"ignora"}
            for a in v["azioni"]:
                if hass.states.get(a["entity_id"]) is None or len(apri) >= MAX_APRI:
                    continue
                t = a["titolo"].lower()
                base = "apri_cancelletto" if "cancellett" in t else "apri_cancello" if re.search(r"cancello|\bgate\b", t) else "apri_" + _slug(a["titolo"])
                aid, n = base[:32], 2
                while aid in visti:
                    aid, n = f"{base[:29]}_{n}", n + 1
                visti.add(aid)
                apri.append({**a, "id": aid})
        opz = ((hass.data.get(DOMAIN, {}).get("layout") or {}).get("citofono") or {}).get("_opz") or {}
        solo_admin = opz.get("apri") in ("admin", "disp")
        ids = destinatari(hass)
        if prova_per is not None:
            ids = [p for p in ids if an.telefoni(hass)[p].get("utente") == prova_per]
        testo = "Stanno suonando al citofono" if it else "Someone is ringing the intercom"
        esiti = {}

        async def uno(pid: str) -> None:
            r = dict(ricchi)
            if cc.get("pulsanti"):
                ok_apri = apri if not solo_admin or await self._e_admin(an.telefoni(hass)[pid].get("utente")) else []
                if prova_per is not None:   # prova: stessi pulsanti, ma aprono solo l'app
                    ok_apri = [{"id": a["id"], "titolo": a["titolo"]} for a in ok_apri]
                r["azioni"] = ok_apri + [{"id": "ignora", "titolo": "Ignora" if it else "Ignore"}]
            esiti[pid] = await an.invia(hass, pid, "🔔 " + nome, testo, "citofono", False, r, tipo="citofono")

        await asyncio.gather(*(uno(p) for p in ids))
        return esiti

    async def _e_admin(self, uid: str | None) -> bool:
        if not uid:
            return False
        if uid not in self.admin:
            u = await self.hass.auth.async_get_user(uid)
            self.admin[uid] = bool(u and u.is_admin)
        return self.admin[uid]

    # --- 👤 persona ---
    @callback
    def _persona(self, ev: Event) -> None:
        vecchio, nuovo = ev.data.get("old_state"), ev.data.get("new_state")
        if nuovo is None or vecchio is None or nuovo.state != "on" or vecchio.state != "off":
            return
        eid = ev.data["entity_id"]
        c = _cfg(self.hass) or {}
        p = c.get("persona") or {}
        v = next((x for x in p.get("voci") or [] if x["sensore"] == eid), None)
        ora = time.monotonic()
        if v is None or ora - self.ultimo.get("per:" + eid, -1e9) < p.get("pausa_min", PAUSA_DEF) * 60:
            return
        self.ultimo["per:" + eid] = ora
        self.hass.async_create_task(self.persona(v), "nduja persona sull'app")

    async def persona(self, v: dict[str, Any], prova_per: str | None = None) -> dict[str, str]:
        hass, p, it = self.hass, (_cfg(self.hass) or {}).get("persona") or {}, _it(self.hass)
        st = hass.states.get(v["camera"] or "") or hass.states.get(v["sensore"])
        nome = v["nome"] or (st.name if st is not None else "") or ("Telecamera" if it else "Camera")
        ricchi = _foto(hass, v["camera"]) if p.get("foto") else {}
        if p.get("pulsanti"):
            ricchi.update({"categoria": "persona", "azioni": [{"id": "apri_app", "titolo": "Apri l'app" if it else "Open the app"},
                                                              {"id": "ignora", "titolo": "Ignora" if it else "Ignore"}]})
        ids = [x for x in destinatari(hass) if prova_per is None or an.telefoni(hass)[x].get("utente") == prova_per]
        return await an.invia_a(hass, ids, "👤 " + nome, "C'è una persona davanti alla telecamera" if it else "There's a person in front of the camera",
                                "telecamere", False, ricchi, tipo="persona")

    # --- 🚗 garage e cancelli ---
    def _cerca(self) -> None:
        lay = self.hass.data.get(DOMAIN, {}).get("layout")
        if time.monotonic() - self.cercati > CERCA_S or id(lay) != self.layout_id:
            self.varchi = cerca_varchi(self.hass)
            self.cercati, self.layout_id = time.monotonic(), id(lay)

    def camera_varco(self, a: dict[str, Any]) -> str | None:
        """la telecamera del varco: quella scelta qui, altrimenti quella del garage (Sicurezza → ✏️ della porta)"""
        c = (_cfg(self.hass) or {}).get("varco") or {}
        s = (c.get("camere") or {}).get(a["chiave"])
        if s == "none":
            return None
        if s:
            return s
        lay = self.hass.data.get(DOMAIN, {}).get("layout") or {}
        g = (lay.get("garage") or {}).get(a["cover"] or "") or {}
        cam = g.get("cam") if isinstance(g, dict) else None
        return cam if isinstance(cam, str) and CAMERA.match(cam) else None

    async def giro(self, *_: Any) -> None:
        if not _attivo(self.hass, "varco") or not destinatari(self.hass):
            self.avvisati = {}
            return
        try:
            self._cerca()
        except Exception:   # noqa: BLE001  un'entità strana non deve fermare il giro
            _LOGGER.exception("'Nduja: notifiche ricche, non riesco a leggere garage e cancelli")
            return
        ora, minuti = time.time(), _porta_min(self.hass)
        aperti = set()
        for a in self.varchi:
            src, aperto = stato_varco(self.hass, a)
            if src is None or not aperto:
                continue
            aperti.add(a["chiave"])
            dal = src.last_changed.timestamp()
            if ora - dal < minuti * 60 or self.avvisati.get(a["chiave"]) == dal:
                continue
            self.avvisati[a["chiave"]] = dal
            await self.varco(a, round((ora - dal) / 60))
        self.avvisati = {k: v for k, v in self.avvisati.items() if k in aperti}

    async def varco(self, a: dict[str, Any], minuti: int, prova_per: str | None = None) -> dict[str, str]:
        hass, it = self.hass, _it(self.hass)
        c = (_cfg(hass) or {}).get("varco") or {}
        st = hass.states.get(a["cover"] or a["sensore"] or "")
        nome = a["nome"] or (st.name if st is not None else "") or "Garage"
        ic = "🚗" if a["forma"] == "garage" else "🚧" if a["forma"] == "cancello" else "🚪"
        ricchi = _foto(hass, self.camera_varco(a)) if c.get("foto") else {}
        if c.get("pulsanti"):
            chiudi = {"id": "chiudi", "titolo": "Chiudi" if it else "Close"}
            if a["cover"] and prova_per is None:
                chiudi.update({"servizio": "cover.close_cover", "entity_id": a["cover"]})
            elif not a["cover"]:
                chiudi = {"id": "apri_app", "titolo": "Apri l'app" if it else "Open the app"}
            ricchi.update({"categoria": "varco_aperto", "azioni": [chiudi, {"id": "ignora", "titolo": "Ignora" if it else "Ignore"}]})
        ids = [x for x in destinatari(hass) if prova_per is None or an.telefoni(hass)[x].get("utente") == prova_per]
        testo = (f"Aperto da {minuti} minuti" if minuti != 1 else "Aperto da 1 minuto") if it else (f"Open for {minuti} minutes" if minuti != 1 else "Open for 1 minute")
        return await an.invia_a(hass, ids, f"{ic} {nome}", testo, "sicurezza", False, ricchi, tipo="varco")

    def chiavi_varco(self, origine: str) -> bool:
        """l'entità «origine» di un avviso è un varco che seguo qui?"""
        if not self.varchi:
            self._cerca()
        return any(origine in (a["chiave"], a["cover"], a["sensore"]) for a in self.varchi)


def _r(hass: HomeAssistant) -> Ricche | None:
    return hass.data.get(DOMAIN, {}).get("ricche")


def hanno_gia(hass: HomeAssistant, origine: str) -> set[str]:
    """i telefoni che ricevono già questo garage o cancello aperto con foto e pulsanti (per non mandarlo due volte)"""
    r = _r(hass)
    if r is None or not _attivo(hass, "varco") or not r.chiavi_varco(origine):
        return set()
    return set(destinatari(hass))


# ---------------- plancia: ⚙️ Impostazioni → 🔔 Notifiche sull'iPhone → Foto e pulsanti ----------------
def _candidati_persona(hass: HomeAssistant) -> list[dict[str, Any]]:
    """sensori «persona» dei dispositivi con telecamera (Reolink, UniFi Protect, Frigate, EZVIZ, Tapo…)"""
    ereg, dreg = er.async_get(hass), dr.async_get(hass)
    per_disp: dict[str, list[str]] = {}
    for e in ereg.entities.values():
        if e.device_id and not e.disabled_by and hass.states.get(e.entity_id) is not None:
            per_disp.setdefault(e.device_id, []).append(e.entity_id)
    out = []
    for d, E in per_disp.items():
        cam = sorted(x for x in E if x.startswith("camera."))
        if not cam:
            continue
        dev = dreg.async_get(d)
        for x in E:
            if not x.startswith("binary_sensor."):
                continue
            e = ereg.async_get(x)
            testo = f"{x} {(e.translation_key or '') if e else ''} {hass.states.get(x).name}"
            if e and e.entity_category:
                continue
            if PERSONA.search(testo) and not PERSONA_NO.search(testo):
                out.append({"sensore": x, "camera": cam[0], "nome": (dev.name_by_user or dev.name or "") if dev else ""})
    return sorted(out, key=lambda v: (v["nome"].lower(), v["sensore"]))


def stato(hass: HomeAssistant) -> dict[str, Any]:
    r = _r(hass)
    if r is not None:
        r._cerca()
    tel = an.telefoni(hass)
    return {"scelte": _cfg(hass), "porta_min": _porta_min(hass),
            "telefoni": [{"id": k, "nome": v.get("nome"), "versione": v.get("versione")} for k, v in tel.items() if an.ricco(v)],
            "varchi": [{**a, "camera": r.camera_varco(a), "nome": a["nome"] or (hass.states.get(a["cover"] or a["sensore"]).name
                        if hass.states.get(a["cover"] or a["sensore"]) else a["chiave"])} for a in (r.varchi if r else [])],
            "persone": _candidati_persona(hass)}


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_ricche"})
@callback
def ws_app_ricche(hass: HomeAssistant, connection, msg) -> None:
    if _cfg(hass) is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    connection.send_result(msg["id"], stato(hass))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_ricche_scelte", vol.Required("scelte"): dict})
@callback
def ws_app_ricche_scelte(hass: HomeAssistant, connection, msg) -> None:
    d = an._dati(hass)
    if d is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    d["ricche"] = carica({**msg["scelte"], "salvato": True})
    an.salva(hass)
    r = _r(hass)
    if r is not None:
        r.riparti()
    connection.send_result(msg["id"], stato(hass))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_ricche_prova", vol.Required("tipo"): vol.In(("citofono", "varco", "persona")),
                                  vol.Optional("chiave"): str})
@websocket_api.async_response
async def ws_app_ricche_prova(hass: HomeAssistant, connection, msg) -> None:
    """Prova sui telefoni (app 0.15.0) di chi la chiede, con le scelte salvate: i pulsanti aprono solo l'app, non mandano comandi."""
    r, c = _r(hass), _cfg(hass)
    if r is None or c is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    uid, k = connection.user.id, msg.get("chiave")
    if msg["tipo"] == "citofono":
        voci = c["citofono"]["voci"]
        dev = k if k in voci else next(iter(voci), None)
        esiti = await r.citofono(dev, prova_per=uid) if dev else {}
    elif msg["tipo"] == "varco":
        r._cerca()
        a = next((x for x in r.varchi if x["chiave"] == k), r.varchi[0] if r.varchi else None)
        esiti = await r.varco(a, _porta_min(hass), prova_per=uid) if a else {}
    else:
        voci = c["persona"]["voci"] or _candidati_persona(hass)
        v = next((x for x in voci if x["sensore"] == k), voci[0] if voci else None)
        esiti = await r.persona(v, prova_per=uid) if v else {}
    connection.send_result(msg["id"], {"esiti": esiti})


async def async_setup_ricche(hass: HomeAssistant) -> None:
    """Una volta sola: comandi della plancia, ascolto degli squilli e giro dei varchi ogni 20 secondi."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("ricche") is not None:
        return
    data["ricche"] = r = Ricche(hass)
    for cmd in (ws_app_ricche, ws_app_ricche_scelte, ws_app_ricche_prova):
        websocket_api.async_register_command(hass, cmd)
    r.riparti()
    data["ricche_timer"] = async_track_time_interval(hass, r.giro, timedelta(seconds=GIRO_S), name="nduja notifiche ricche")
