"""⏱️ Attività in corso (Live Activity) dell'app «Nduja Casa» 0.13.0 (0.8.35.1): la parte che decide, in Home Assistant.

Cosa fa: ogni 20 secondi guarda la casa e decide quali attività ci sono adesso:
- 🧺 lavatrice, asciugatrice, lavastoviglie in funzione (le stesse della pagina Elettrodomestici: quelle scelte in ✏️ o trovate
  dai nomi), con il tempo rimanente o la fine prevista e l'avanzamento in % se il produttore li dà;
- 🔌 auto in carica (dall'integrazione dell'auto) oppure, se nessuna auto dice di caricare, la wallbox che carica;
- 🚪 garage o cancello aperto da più dei minuti degli avvisi (Home → Avvisi → ⚙️ «Rimasta aperta dopo», 10 se non scegli);
- 🖨️ stampa 3D in corso (Bambu Lab).
Per ogni telefono con l'app 0.13.0 (e quel tipo acceso, nell'app e nella plancia) le avvia col token push-to-start, le aggiorna
col token di ogni attività (al massimo una volta al minuto e solo se cambia qualcosa) e le chiude alla fine, passando dal ponte
delle notifiche (PONTE_NOTIFICHE, `"tipo": "attivita"`). Formato: docs/sviluppo/0.8.35.1.md, uguale nell'app e nel ponte.

Senza telefoni con l'app 0.13.0 il giro non fa niente: per gli altri non cambia nulla.

Dati per telefono (nello store dei telefoni, app_notifiche.py): telefono["attivita"] = { id attività: { token, chiusa, avviata,
inviato (l'ultimo stato mandato), quando (secondi), tipo } }. I token non escono mai da Home Assistant.
Scelte: data["app"]["attivita"]["tipi_off"] (tipi spenti per tutta la casa, amministratori) e telefono["attivita_no"] (attività
spente per quel telefono: il suo utente o un amministratore).
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import time
from datetime import timedelta
from typing import Any

import aiohttp
import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.http import KEY_HASS_USER, HomeAssistantView
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util

from . import app_notifiche as an
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

TIPI = an.TIPI_ATTIVITA
GIRO_S = 20                # ogni quanto guardo la casa
RITMO_S = 60               # al massimo un aggiornamento al minuto per attività (Apple limita gli aggiornamenti)
RINFRESCA_S = 45 * 60      # senza cambiamenti, un aggiornamento ogni tre quarti d'ora per spostare «non aggiornata»
FINITA_S = 10 * 60         # quanto resta «Finita ✓» sulla schermata di blocco
CHIUSO_S = 2 * 60          # garage chiuso: resta poco
ERRORE_S = 30 * 60
TEMPO_S = 15
TOKEN = an.TOKEN
ID_ATT = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
NON_OK = ("unknown", "unavailable", "", "none", "None")

# ---------- riconoscimento (stesse regole della plancia: elettrodomestici.js, auto.js, wallbox.js, sicurezza.js, stampante3d.js) ----------
LAVA = (("lavatrice", re.compile(r"lavatric|washer|washing|lavabianch", re.I)),
        ("asciugatrice", re.compile(r"asciugatric|dryer|tumble", re.I)),
        ("lavastoviglie", re.compile(r"lavastovigl|dishwasher", re.I)))
SCARTA = re.compile(r"internet|wrinkle|bubble|child|lock|led|light|luce|rssi|uptime|voltage|current|temperature|delta|saved|returned|powerenergy|signal|firmware|update", re.I)
STATO_RE = re.compile(r"machine_state|operation_state|operating_state|stato|status|run_state", re.I)
FINE_RE = re.compile(r"remaining|residuo|time_left", re.I)
FINE_TS = re.compile(r"complet|fine|end|finish", re.I)
ATTIVO = re.compile(r"run|running|on\b|wash|dry|rins|spin|cook|heat|bake|active|in.?corso|lavaggio|asciug|cottura|funzion", re.I)
FERMO = re.compile(r"stop|off|idle|ready|none|pausa|pause|finish|end|complet|standby|ferm", re.I)
AVANZ = re.compile(r"progress|avanzament|percent|completion|completament|stato.?ciclo", re.I)
AVANZ_NO = re.compile(r"batter|humid|umid|detersiv|deterg|ammorb|softener|filter|filtro|signal|segnale|sale|salt", re.I)
PROGRAMMA = re.compile(r"program", re.I)

AUTO_PIATT = re.compile(r"^(tesla_fleet|teslemetry|tessie|tesla_custom|tesla|bmw_connected_drive|volkswagen_we_connect_id|volkswagencarnet|myskoda|skodaconnect|seatconnect|cupra_we_connect|audiconnect|kia_uvo|hyundai_kia_connect|renault|polestar|polestar_api|mbapi2020|mercedes_me|fordpass|ford|nissan_leaf|leaf|smartcar|volvo|volvooncall|toyota|mazda|subaru|porscheconnect|porsche|jlrincontrol|stellantis_vehicles|psa_car_controller|byd|saic_ismart|mg_saic|zeekr|ovms|weconnect|bmw|mini)$")
WB_PIATT = re.compile(r"^(wallbox|easee|zaptec|go_echarger|goecharger|goecharger_api2|goe|go_e|ocpp|openwb|openwb2mqtt|evcc|evcc_intg|myenergi|ohme|pod_point|podpoint|tesla_wall_connector|keba|alfen|alfen_wallbox|peblar|nrgkick|v2c|v2c_trydan|wattpilot|fronius_wattpilot|easywallbox|juicebox|enelx|hypervolt|smappee_ev|abb_terra_ac|charge_amps|chargeamps|evlink|witty|garo|prisma|prisma_solar)$")
BATT_RE = re.compile(r"battery_level|state_of_charge|\bsoc\b|_soc$|batteria|charge_level|battery_percent", re.I)
BATT_NO = re.compile(r"12v|aux|key|chiave|phone|tpms", re.I)
RIC_STATO = re.compile(r"charging_state|charge_state|charging_status|charger_state|stato_ricarica|charging$", re.I)
RIC_FINE = re.compile(r"time_to_full|minutes_to_full|time_to_charge|time_remaining|charging_end|charge_complete|fine_ricarica|remaining_charging", re.I)
RIC_POT = re.compile(r"charg|ricaric", re.I)
WB_STATO = re.compile(r"charg(er|ing|e)?_?(state|status)|car_?(state|value|status)|plug_?status|status_?description|charge_?point_?status|connector_?status|vehicle_?status|ev_?status|stato_?(ricarica|wallbox|colonnin|auto)|operating_?mode|op_?mode|status|stato|state", re.I)
WB_STATO_NO = re.compile(r"lock|wifi|rssi|signal|firmware|update|cloud|network|\bip\b|error_?code|reason|motivo|phase|fase|schedul|version|serial|model|cable_?type|rfid|card|user|utente|last|ultim|time|price|prezzo|tariff", re.I)
WB_POT_NO = re.compile(r"grid|rete|\bpv\b|solar|solare|fotovolt|batter|home|house|casa|max|massim|limit|setpoint|surplus|available|disponibil|offered|dynamic|allowed|consentit|minimum|minim|phase_?[123]|fase_?[123]", re.I)
WB_CARICA_NO = re.compile(r"enabled|allowed|smart|schedul|lock|online|error|problem|cable|plug", re.I)

PORTA_MIN_DEF = 10


def _classifica_wb(v: Any) -> str:
    """Stato di una colonnina in parole della plancia (come classifica() di wallbox.js): libera, collegata, pausa, carica, finita, errore, ?"""
    s = re.sub(r"\s+", " ", re.sub(r"[_\-:.,;()/]+", " ", str(v or "").lower())).strip()
    if not s or s in ("unknown", "unavailable") or re.fullmatch(r"-?\d+(\.\d+)?", s):
        return "?"
    if re.fullmatch(r"[a-f]", s):
        return {"a": "libera", "b": "collegata", "c": "carica", "d": "carica", "e": "errore", "f": "errore"}[s]
    if re.search(r"error|fault|guast|errore|alarm|allarm|failure|problem|mid failed", s):
        return "errore"
    if re.search(r"not charging|non in carica|no charging", s):
        return "collegata"
    if re.search(r"disconnect|not connected|unplug|no car|no vehicle|no ev\b|nessun|scollegat|non collegat|^(idle|ready|available|free|standby|libera|libero|disponibile|vacant|off)$", s):
        return "libera"
    if re.search(r"^charging|in carica|in ricarica|\bcharging$|^charge$|^laden|diverting|boosting|charging (normal|solar|boost|reduced)", s):
        return "carica"
    if re.search(r"complet|finish|fully|charged|\bended?\b|done|terminat|finit|carica completa|\bfull\b", s):
        return "finita"
    if re.search(r"paus|suspend|stopped|halt|ferma|interrott|blocked", s):
        return "pausa"
    return "collegata" if re.search(r"connect|plug|wait|attesa|ready|awaiting|prepar|pending|collegat|occupied|schedul|queue|reserved|prenotat|authori[sz]", s) else "?"


# ---------- piccoli aiuti ----------
def _it(hass: HomeAssistant) -> bool:
    return str(hass.config.language or "it").lower().startswith("it")


def _st(hass: HomeAssistant, eid: str | None):
    if not eid:
        return None
    s = hass.states.get(eid)
    return s if s is not None and s.state not in NON_OK else None


def _num(hass: HomeAssistant, eid: str | None) -> float | None:
    s = _st(hass, eid)
    if s is None:
        return None
    try:
        return float(s.state)
    except (TypeError, ValueError):
        return None


def _watt(hass: HomeAssistant, eid: str | None) -> float | None:
    v = _num(hass, eid)
    if v is None:
        return None
    u = str(hass.states.get(eid).attributes.get("unit_of_measurement") or "W").lower()
    return v * 1000 if u == "kw" else v * 1e6 if u == "mw" else v


def _testo(hass: HomeAssistant, eid: str) -> str:
    s = hass.states.get(eid)
    return f"{eid} {s.attributes.get('friendly_name', '') if s else ''}"


def _dc(hass: HomeAssistant, eid: str) -> str | None:
    s = hass.states.get(eid)
    return s.attributes.get("device_class") if s else None


def _unita(hass: HomeAssistant, eid: str) -> str:
    s = hass.states.get(eid)
    return str(s.attributes.get("unit_of_measurement") or "") if s else ""


def _fine_da(hass: HomeAssistant, eid: str | None, ora: float) -> float | None:
    """Fine prevista in secondi Unix da un sensore: data (timestamp) oppure tempo rimanente (minuti, ore o secondi). Arrotondata al minuto."""
    s = _st(hass, eid)
    if s is None:
        return None
    v = s.state
    if s.attributes.get("device_class") == "timestamp" or re.match(r"^\d{4}-\d\d-\d\dT", v):
        d = dt_util.parse_datetime(v)
        f = d.timestamp() if d else None
    else:
        try:
            n = float(v)
        except ValueError:
            m = re.fullmatch(r"(\d+):(\d\d)(?::(\d\d))?", v)   # «1:25» o «1:25:00»
            n = (int(m[1]) * 60 + int(m[2])) if m else None
            u = "min"
        else:
            u = str(s.attributes.get("unit_of_measurement") or "min").lower()
        if n is None or n <= 0:
            return None
        f = ora + n * (3600 if u.startswith("h") else 1 if u.startswith("s") else 86400 if u == "d" else 60)
    if f is None or f <= ora:
        return None
    return float(round(f / 60) * 60)


def _id_att(tipo: str, chiave: str) -> str:
    """id fisso dell'attività: tipo + impronta della chiave (niente nomi di entità verso Apple)"""
    return f"{tipo}-{hashlib.sha1(chiave.encode()).hexdigest()[:10]}"


def _kw(hass: HomeAssistant, w: float) -> str:
    s = f"{w / 1000:.1f}"
    return (s.replace(".", ",") if _it(hass) else s) + " kW"


def _pulito(d: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in d.items() if v is not None and v != ""}


# ---------- le fonti: cosa c'è adesso in casa ----------
class Fonti:
    """Trova gli elettrodomestici, le auto, le wallbox, gli accessi e le stampanti (una volta ogni 5 minuti o quando cambiano le
    scelte della plancia) e ne legge lo stato a ogni giro."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.quando = 0.0
        self.layout_id = None
        self.c: dict[str, list] = {}
        self.isteresi: dict[str, dict[str, float]] = {}
        self.quiete: dict[str, float] = {}   # 🧺 fine dell'ultima attività di ogni elettrodomestico (per i giri antipiega, 0.8.44)

    # --- registro ---
    def _cerca(self) -> None:
        hass = self.hass
        lay = hass.data.get(DOMAIN, {}).get("layout") or {}
        ereg, dreg = er.async_get(hass), dr.async_get(hass)
        nascoste, diagnosi = set(), set()
        per_disp: dict[str, list[str]] = {}
        piatt: dict[str, str] = {}
        disp_di: dict[str, str] = {}
        for e in ereg.entities.values():
            if e.disabled_by or hass.states.get(e.entity_id) is None:
                continue
            piatt[e.entity_id] = e.platform
            if e.hidden_by:
                nascoste.add(e.entity_id)
            if e.entity_category:
                diagnosi.add(e.entity_id)
            if e.device_id:
                per_disp.setdefault(e.device_id, []).append(e.entity_id)
                disp_di[e.entity_id] = e.device_id
        visibili = [x for x in hass.states.async_entity_ids() if x not in nascoste and x not in diagnosi]
        fratelli = lambda ids: list(dict.fromkeys(x for i in ids if i and disp_di.get(i) for x in per_disp.get(disp_di[i], [])))

        # 🧺 elettrodomestici: quelli scelti in ✏️ (LAYOUT.appliances) o trovati dai nomi
        lav = []
        scelti = lay.get("appliances") if isinstance(lay.get("appliances"), list) else None
        if scelti is not None:
            for a in scelti:
                if not isinstance(a, dict):
                    continue
                cosa = f"{a.get('id', '')} {a.get('nome', '')} {a.get('disegno', '')}"
                if any(r.search(cosa) for _, r in LAVA) and (a.get("power") or a.get("status")):
                    lav.append({"chiave": str(a.get("id") or a.get("power") or a.get("status")), "nome": str(a.get("nome") or ""),
                                "power": a.get("power"), "status": a.get("status"), "end": a.get("end"),
                                "soglia": _pos(a.get("threshold"), 10), "fine_min": _pos(a.get("fineMin"), 3),
                                "ciclo": _min0(a.get("cicloMin"), 10), "quiete": _min0(a.get("quiete"), 60)})
        else:
            for k, r in LAVA:
                E = [x for x in visibili if re.match(r"(sensor|switch|binary_sensor)\.", x) and r.search(_testo(hass, x))]
                if not E:
                    continue
                pw = [x for x in E if x.startswith("sensor.") and _dc(hass, x) == "power" and not SCARTA.search(x)]
                ordst = lambda x: (0 if re.search(r"machine.?state|operation.?state|operating.?state|stato.?macchina", _testo(hass, x), re.I) else 1) + \
                    (5 if re.search(r"diagnos|avvio|connession|connection|alarm|allarm|codice|error|cloud|reminder|promemoria", _testo(hass, x), re.I) else 0)
                st = sorted([x for x in E if x.startswith("sensor.") and STATO_RE.search(x)], key=ordst)
                fi = [x for x in E if x.startswith("sensor.") and ((_dc(hass, x) == "timestamp" and FINE_TS.search(x)) or FINE_RE.search(x))]
                if not pw and not st:
                    continue
                best = next((x for x in pw if (_watt(hass, x) or 0) > 0), None) or next((x for x in pw if _st(hass, x)), None) or (pw[0] if pw else None)
                lav.append({"chiave": k, "nome": "", "power": best, "status": st[0] if st else None, "end": fi[0] if fi else None, "soglia": 10, "fine_min": 3,
                            "ciclo": 10, "quiete": 60})
        for a in lav:
            vicini = fratelli([a["power"], a["status"], a["end"]])
            a["avanz"] = next((x for x in vicini if x.startswith("sensor.") and _unita(hass, x) == "%" and AVANZ.search(_testo(hass, x)) and not AVANZ_NO.search(_testo(hass, x))), None)
            a["prog"] = next((x for x in vicini if re.match(r"(sensor|select)\.", x) and PROGRAMMA.search(x) and not re.search(r"remote|remoto|start|avvio|time|tempo|fine|end", x)), None)
        self.c["lavatrice"] = lav

        # 🔌 auto (dall'integrazione dell'auto) e wallbox (dall'integrazione della colonnina)
        auto, wb = [], []
        nascoste_auto = set((lay.get("cars") or {}).get("_hide") or []) if isinstance(lay.get("cars"), dict) else set()
        wbc = lay.get("wallbox") if isinstance(lay.get("wallbox"), dict) else {}
        for d, E in per_disp.items():
            pl = {piatt.get(x) for x in E}
            dev = dreg.async_get(d)
            nome = (dev.name_by_user or dev.name or "") if dev else ""
            E = [x for x in E if x not in nascoste]
            sens = [x for x in E if x.startswith("sensor.")]
            if any(p and AUTO_PIATT.match(p) for p in pl) and d not in nascoste_auto:
                pct = lambda x: _unita(hass, x) == "%"
                batt = next((x for x in sens if pct(x) and (_dc(hass, x) == "battery" or BATT_RE.search(_testo(hass, x))) and not BATT_NO.search(_testo(hass, x))), None)
                ric = next((x for x in E if (x.startswith("sensor.") and RIC_STATO.search(_testo(hass, x))) or (x.startswith("binary_sensor.") and _dc(hass, x) == "battery_charging")), None)
                pot = next((x for x in sens if (_dc(hass, x) == "power" or re.fullmatch(r"k?w", _unita(hass, x), re.I)) and RIC_POT.search(_testo(hass, x))), None)
                fine = next((x for x in sens if RIC_FINE.search(_testo(hass, x))), None)
                if ric or pot:
                    auto.append({"chiave": d, "nome": nome, "batt": batt, "ric": ric, "pot": pot, "fine": fine})
            elif any(p and WB_PIATT.match(p) for p in pl) and d not in (wbc.get("_hide") or []):
                scelte = (wbc.get(d) or {}).get("sensori") or {}
                def sc(ruolo, trovato):
                    v = scelte.get(ruolo)
                    return None if v == "none" else v if v and hass.states.get(v) else trovato
                cand = [x for x in sens if not _unita(hass, x) and _dc(hass, x) != "timestamp" and WB_STATO.search(_testo(hass, x)) and not WB_STATO_NO.search(_testo(hass, x))]
                stato = max(cand, key=lambda x: (2 if _classifica_wb(hass.states.get(x).state) != "?" else 0) + (1 if _dc(hass, x) == "enum" else 0), default=None)
                pot = next((x for x in sens if (_dc(hass, x) == "power" or re.fullmatch(r"[mk]?w", _unita(hass, x), re.I)) and not WB_POT_NO.search(_testo(hass, x))), None)
                car = next((x for x in E if x.startswith("binary_sensor.") and (_dc(hass, x) == "battery_charging" or re.search(r"charging|in_?carica|ricaric|is_?charging", _testo(hass, x), re.I)) and not WB_CARICA_NO.search(_testo(hass, x))), None)
                wb.append({"chiave": d, "nome": str((wbc.get(d) or {}).get("nome") or nome), "stato": sc("stato", stato), "pot": sc("potenza", pot),
                           "carica": sc("carica", car), "min_w": _pos((wbc.get(d) or {}).get("minW"), 100, 5000)})
        self.c["auto"], self.c["wallbox"] = auto, wb

        # 🚪 garage e cancelli (come gli accessi della pagina Sicurezza; anche per le notifiche ricche, ricche.py)
        self.c["garage"] = cerca_varchi(hass, lay, nascoste)

        # 🖨️ stampanti Bambu Lab (dal dispositivo che ha lo stato di stampa)
        bl = []
        for d, E in per_disp.items():
            L = [x for x in E if piatt.get(x) == "bambu_lab"]
            if not L:
                continue
            ch = {x: f"{(ereg.async_get(x).translation_key or '')} {x.split('.', 1)[1]}".lower() for x in L}
            uno = lambda r: next((x for x in L if x.startswith("sensor.") and re.search(r, ch[x])), None)
            st = uno(r"print_status")
            if st:
                dev = dreg.async_get(d)
                bl.append({"chiave": d, "nome": (dev.name_by_user or dev.name or "") if dev else "", "stato": st, "prog": uno(r"print_progress"),
                           "resta": uno(r"remaining_time"), "fine": uno(r"end_time"), "lavoro": uno(r"subtask_name|task_name")})
        self.c["stampa"] = bl

    def _aggiorna(self) -> None:
        lay = self.hass.data.get(DOMAIN, {}).get("layout")
        if time.monotonic() - self.quando > 300 or id(lay) != self.layout_id:
            self._cerca()
            self.quando, self.layout_id = time.monotonic(), id(lay)

    def _passa(self, chiave: str, acceso: bool, accendi_s: float, spegni_s: float, ora: float) -> tuple[bool, float]:
        """Isteresi: acceso solo dopo accendi_s secondi di fila, spento dopo spegni_s. → (attiva, da quando)"""
        r = self.isteresi.setdefault(chiave, {"su": 0.0, "giu": 0.0, "on": 0.0, "da": 0.0})
        if acceso:
            r["giu"] = 0.0
            r["su"] = r["su"] or ora
            if not r["on"] and ora - r["su"] >= accendi_s:
                r["on"], r["da"] = 1.0, r["su"]
        else:
            r["su"] = 0.0
            if r["on"]:
                r["giu"] = r["giu"] or ora
                if ora - r["giu"] >= spegni_s:
                    r["on"], r["giu"] = 0.0, 0.0
        return bool(r["on"]), r["da"]

    # --- stato di adesso ---
    def adesso(self) -> dict[str, dict[str, Any]]:
        """{ id attività: { tipo, attributi, stato, esito? } } per le attività in corso adesso"""
        self._aggiorna()
        hass, ora, it, out = self.hass, time.time(), _it(self.hass), {}
        T = lambda a, b: a if it else b

        for a in self.c.get("lavatrice", []):
            s = _st(hass, a["status"])
            w = _watt(hass, a["power"])
            picco = w is not None and w > a["soglia"]
            dal_stato = bool(s and ATTIVO.search(s.state) and not FERMO.search(s.state))
            # 🧺 0.8.44 (#58): dopo la fine, nei minuti di «Quiete dopo la fine», un consumo deve durare almeno «Ciclo più breve» per essere
            # un ciclo nuovo (come la pagina Elettrodomestici): così i giri antipiega dell'asciugatrice ferma non riaprono l'attività
            # sulla schermata di blocco (con il suo avviso). Ogni giro breve fa ripartire la quiete.
            k = "lav:" + a["chiave"]
            fine0 = self.quiete.get(k, 0.0)
            in_quiete = bool(fine0) and a["quiete"] > 0 and ora - fine0 < a["quiete"] * 60
            accendi = 0 if dal_stato else max(60, a["ciclo"] * 60) if in_quiete else 60
            prima = bool(self.isteresi.get(k, {}).get("on"))
            su0 = self.isteresi.get(k, {}).get("su", 0.0)
            on, da = self._passa(k, dal_stato or picco, accendi, max(60, a["fine_min"] * 60), ora)
            if prima and not on:
                self.quiete[k] = ora   # appena finita
            elif in_quiete and not on and su0 and not (dal_stato or picco):
                self.quiete[k] = ora   # un giro breve nella quiete: la quiete riparte da qui
            if not on:
                continue
            tipo = next((k for k, r in LAVA if r.search(f"{a['chiave']} {a['nome']} {a['power'] or ''} {a['status'] or ''}")), "lavatrice")
            nome = a["nome"] or {"lavatrice": T("Lavatrice", "Washing machine"), "asciugatrice": T("Asciugatrice", "Dryer"),
                                 "lavastoviglie": T("Lavastoviglie", "Dishwasher")}[tipo]
            pr = _st(hass, a["prog"])
            pct = _num(hass, a["avanz"])
            fine = _fine_da(hass, a["end"], ora)
            pausa = bool(s and re.search(r"paus", s.state, re.I))
            out[_id_att("lavatrice", "lav:" + a["chiave"])] = {"tipo": "lavatrice", "nome": nome, "attributi": {"pagina": "elettrodomestici"}, "stato": _pulito({
                "titolo": nome[:60], "testo": (pr.state.replace("_", " ")[:120] if pr and not FERMO.search(pr.state) else T("In funzione", "Running")),
                "valore": f"{round(pct)}%" if pct is not None and not fine else None,
                "avanzamento": round(pct / 100, 2) if pct is not None and 0 <= pct <= 100 else None,
                "inizio": round(da), "fine": fine, "stato": "pausa" if pausa else None,
                "icona": {"asciugatrice": "dryer.fill", "lavastoviglie": "dishwasher.fill"}.get(tipo)})}

        cariche = 0
        for a in self.c.get("auto", []):
            r = hass.states.get(a["ric"]) if a["ric"] else None
            if r is not None and r.state not in NON_OK:
                acceso = r.state == "on" if a["ric"].startswith("binary_sensor.") else bool(re.fullmatch(r"charging|in_carica|started", r.state, re.I))
            else:
                acceso = (_watt(hass, a["pot"]) or 0) > 0
            on, da = self._passa("auto:" + a["chiave"], acceso, 60, 120, ora)
            if not on:
                continue
            cariche += 1
            b = _num(hass, a["batt"])
            w = _watt(hass, a["pot"])
            nome = a["nome"] or T("Auto", "Car")
            out[_id_att("auto", "auto:" + a["chiave"])] = {"tipo": "auto", "nome": nome, "attributi": {"pagina": "auto"}, "stato": _pulito({
                "titolo": (T("In carica", "Charging") + f" · {nome}")[:60], "testo": _kw(hass, w) if w and w > 0 else T("In carica", "Charging"),
                "valore": f"{round(b)}%" if b is not None else None, "avanzamento": round(b / 100, 2) if b is not None and 0 <= b <= 100 else None,
                "inizio": round(da), "fine": _fine_da(hass, a["fine"], ora)})}
        for a in self.c.get("wallbox", []):
            k = _classifica_wb(hass.states.get(a["stato"]).state) if _st(hass, a["stato"]) else "?"
            w = _watt(hass, a["pot"])
            c = hass.states.get(a["carica"]) if a["carica"] else None
            acceso = k == "carica" or (c is not None and c.state == "on") or (k == "?" and c is None and (w or 0) > a["min_w"])
            on, da = self._passa("wb:" + a["chiave"], acceso and not cariche, 60, 120, ora)
            if not on:
                continue
            nome = a["nome"] or "Wallbox"
            out[_id_att("auto", "wb:" + a["chiave"])] = {"tipo": "auto", "nome": nome, "attributi": {"pagina": "auto"}, "stato": _pulito({
                "titolo": T("Auto in carica", "Car charging")[:60], "testo": f"{nome} · {_kw(hass, w)}"[:120] if w and w > 0 else nome[:120],
                "valore": _kw(hass, w) if w and w > 0 else None, "inizio": round(da)})}

        porta_min = _porta_min(hass)
        for a in self.c.get("garage", []):
            src, aperto = stato_varco(hass, a)
            if src is None:
                continue
            dal = src.last_changed.timestamp()
            if not aperto or ora - dal < porta_min * 60:
                continue
            nome = a["nome"] or (src.name if src is not None else "") or "Garage"
            out[_id_att("garage", "gar:" + a["chiave"])] = {"tipo": "garage", "nome": nome,
                "attributi": _pulito({"pagina": "sicurezza", "entita": a["cover"]}), "stato": _pulito({
                    "titolo": nome[:60], "testo": T("Aperto", "Open"),
                    "inizio": round(dal), "stato": "aperto", "icona": "door.garage.open" if a["forma"] == "garage" else "door.left.hand.open",
                    "colore": "arancione"})}

        for a in self.c.get("stampa", []):
            s = _st(hass, a["stato"])
            v = s.state if s else ""
            in_corso = v in ("running", "prepare", "slicing", "init", "pause")
            on, da = self._passa("bl:" + a["chiave"], in_corso, 0, 0, ora)
            if not on:
                continue
            pct = _num(hass, a["prog"])
            fine = _fine_da(hass, a["fine"], ora) or _fine_da(hass, a["resta"], ora)
            lav = _st(hass, a["lavoro"])
            nome = a["nome"] or T("Stampa 3D", "3D print")
            out[_id_att("stampa", "bl:" + a["chiave"])] = {"tipo": "stampa", "nome": nome, "attributi": {"pagina": "stampante3d"}, "stato": _pulito({
                "titolo": nome[:60], "testo": lav.state[:120] if lav else (T("Si prepara", "Preparing") if v in ("prepare", "slicing", "init") else T("Stampa in corso", "Printing")),
                "valore": f"{round(pct)}%" if pct is not None else None, "avanzamento": round(pct / 100, 2) if pct is not None and 0 <= pct <= 100 else None,
                "inizio": round(da), "fine": fine, "stato": "pausa" if v == "pause" else None})}
        return out

    def esito_stampa(self, att_id: str) -> str | None:
        """per la fine di una stampa: «errore» se è fallita"""
        for a in self.c.get("stampa", []):
            if _id_att("stampa", "bl:" + a["chiave"]) == att_id:
                s = _st(self.hass, a["stato"])
                return "errore" if s and s.state == "failed" else None
        return None


def cerca_varchi(hass: HomeAssistant, lay: dict[str, Any] | None = None, nascoste: set[str] | None = None) -> list[dict[str, Any]]:
    """garage e cancelli (come gli accessi della pagina Sicurezza: cover gate/garage/door, più quelli aggiunti a mano, e i sensori
    garage_door senza cover): [{ chiave, nome, cover, sensore, forma }]"""
    lay = lay if lay is not None else hass.data.get(DOMAIN, {}).get("layout") or {}
    if nascoste is None:
        nascoste = {e.entity_id for e in er.async_get(hass).entities.values() if e.hidden_by or e.disabled_by}
    acc = lay.get("accessi") if isinstance(lay.get("accessi"), dict) else {}
    voci, tolti = acc.get("voci") or {}, set(acc.get("tolti") or [])
    cover = [x for x in hass.states.async_entity_ids("cover") if _dc(hass, x) in ("gate", "garage", "door")]
    cover += [x for x, v in voci.items() if isinstance(v, dict) and v.get("extra") and x.startswith("cover.")]
    gar, sensori_usati = [], set()
    for x in dict.fromkeys(cover):
        if x in tolti or x in nascoste or hass.states.get(x) is None:
            continue
        v = voci.get(x) if isinstance(voci.get(x), dict) else {}
        forma = v.get("icona") if v.get("icona") in ("cancello", "cancelletto", "garage", "portone", "porta") else _forma(hass, x)
        if forma not in ("garage", "cancello", "cancelletto"):
            continue
        sn = v.get("sensore") if isinstance(v.get("sensore"), str) else None
        if sn:
            sensori_usati.add(sn)
        gar.append({"chiave": x, "nome": str(v.get("nome") or ""), "cover": x, "sensore": sn, "forma": forma})
    for x in hass.states.async_entity_ids("binary_sensor"):
        if _dc(hass, x) == "garage_door" and x not in sensori_usati and x not in nascoste:
            gar.append({"chiave": x, "nome": "", "cover": None, "sensore": x, "forma": "garage"})
    return gar


def stato_varco(hass: HomeAssistant, a: dict[str, Any]) -> tuple[Any, bool]:
    """(stato che conta, aperto?) di un varco di cerca_varchi: il cover che si muove, poi il sensore, poi il cover; (None, False) se non si sa"""
    sn = _st(hass, a["sensore"]) if a["sensore"] else None
    cv = hass.states.get(a["cover"]) if a["cover"] else None
    if cv is not None and cv.state in ("opening", "closing"):
        return cv, cv.state == "opening"
    if sn is not None:
        return sn, sn.state == "on"
    if cv is not None and cv.state in ("open", "closed"):
        return cv, cv.state == "open"
    return None, False


def _min0(v: Any, predef: float) -> float:
    """minuti scelti nella plancia, anche 0 (= spento); fino a un giorno"""
    try:
        n = float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return predef
    return min(1440.0, n) if n >= 0 else predef


def _pos(v: Any, predef: float, massimo: float = 1e9) -> float:
    try:
        n = float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return predef
    return n if 0 < n < massimo else predef


def _forma(hass: HomeAssistant, eid: str) -> str:
    s, dc = _testo(hass, eid).lower(), _dc(hass, eid)
    if dc == "garage" or re.search(r"garage|basculant|autorimess|\bbox\b", s):
        return "garage"
    if re.search(r"cancellett|pedonal|wicket|pedestrian", s):
        return "cancelletto"
    if dc == "gate" or re.search(r"cancell|carrab|carrai|\bgate\b|driveway", s):
        return "cancello"
    return "porta"


def _porta_min(hass: HomeAssistant) -> int:
    """i minuti di «Rimasta aperta dopo» degli avvisi (LAYOUT.avvisi.portaMin, 1–1440, 10 se non scelti)"""
    a = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("avvisi") or {}
    try:
        return min(1440, max(1, round(float(a.get("portaMin")))))
    except (TypeError, ValueError):
        return PORTA_MIN_DEF


# ---------- chi riceve cosa ----------
def _scelte(hass: HomeAssistant) -> dict[str, Any]:
    d = hass.data.get(DOMAIN, {}).get("app") or {}
    return d.setdefault("attivita", {"tipi_off": []})


def _vuole(hass: HomeAssistant, tel: dict[str, Any], tipo: str) -> bool:
    tipi = tel.get("attivita_tipi")
    return isinstance(tipi, list) and not tel.get("attivita_no") and tipo in tipi and tipo not in _scelte(hass)["tipi_off"]


def _uguale(a: dict[str, Any] | None, b: dict[str, Any]) -> bool:
    """stesso stato? La fine prevista che si sposta di meno di 2 minuti non conta (i sensori del tempo rimanente ballano)"""
    if not a:
        return False
    if set(a) != set(b):
        return False
    for k, v in b.items():
        if k == "fine":
            if abs(float(a[k]) - float(v)) >= 120:
                return False
        elif a[k] != v:
            return False
    return True


def _scade(stato: dict[str, Any], ora: float) -> int:
    """stale-date: 20 minuti dopo la fine prevista, altrimenti tra un'ora (lo sposto con un aggiornamento ogni tre quarti d'ora)"""
    return int(max(ora, float(stato["fine"])) + 20 * 60) if stato.get("fine") else int(ora + 3600)


def _finale(att: dict[str, Any], esito: str | None, it: bool) -> dict[str, Any]:
    """lo stato con cui si chiude un'attività"""
    s = dict(att["stato"])
    T = lambda a, b: a if it else b
    if att["tipo"] == "garage":
        return _pulito({"titolo": s.get("titolo"), "testo": T("Chiuso", "Closed"), "valore": T("Chiuso", "Closed"),
                        "icona": "door.garage.closed" if s.get("icona") == "door.garage.open" else "door.left.hand.closed", "colore": "verde"})
    if esito == "errore":
        s.update({"stato": "errore", "testo": T("Si è fermata per un errore", "Stopped with an error")})
        s.pop("fine", None)
        return s
    s.update({"stato": "finita", "avanzamento": 1})
    s.pop("fine", None)
    s.pop("valore", None)
    return s


# ---------- il giro ----------
class Attivita:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.fonti = Fonti(hass)
        self.adesso: dict[str, dict[str, Any]] = {}
        self.lock = asyncio.Lock()
        self.finite: dict[str, tuple[dict[str, Any], str | None]] = {}

    def telefoni_attivi(self) -> list[str]:
        return [pid for pid, t in an.telefoni(self.hass).items() if isinstance(t.get("attivita_tipi"), list)]

    async def giro(self, *_: Any) -> None:
        if self.lock.locked():
            return
        async with self.lock:
            ids = self.telefoni_attivi()
            if not ids:   # nessun telefono con l'app 0.13.0: non guardo nemmeno la casa
                self.adesso = {}
                return
            try:
                prima, self.adesso = self.adesso, self.fonti.adesso()
            except Exception:   # noqa: BLE001  un'entità strana non deve fermare il giro
                _LOGGER.exception("'Nduja: attività in corso, non riesco a leggere la casa")
                return
            for k, v in prima.items():   # l'ultima immagine di quelle appena finite, per chiuderle
                if k not in self.adesso:
                    self.finite[k] = (v, self.fonti.esito_stampa(k) if v["tipo"] == "stampa" else None)
            invii = []
            for pid in ids:
                invii += self._per_telefono(pid)
            if invii:
                await asyncio.gather(*invii)
            self.finite = {k: v for k, v in self.finite.items() if any(k in (an.telefoni(self.hass).get(p, {}).get("attivita") or {}) for p in ids)}

    def _per_telefono(self, pid: str) -> list:
        hass, ora = self.hass, time.time()
        tel = an.telefoni(hass)[pid]
        rec = tel.setdefault("attivita", {})
        out = []
        # 0.8.44 (#58): una chiusura che non è arrivata (ponte o rete giù) si riprova ogni minuto, fino a 10 volte: altrimenti
        # l'attività restava sulla schermata di blocco con «non aggiornata»
        da_chiudere = tel.get("attivita_chiudi") if isinstance(tel.get("attivita_chiudi"), dict) else {}
        for aid, c in list(da_chiudere.items()):
            if ora < float(c.get("dopo") or 0):
                continue
            da_chiudere.pop(aid)
            if c.get("token") and int(c.get("prove") or 0) < 10:
                out.append(self._manda(pid, aid, "end", c["token"], {"tipo": c.get("tipo") or "generico", "attributi": {}},
                                       c.get("stato") or {"titolo": "'Nduja"}, chiudi=max(int(c.get("chiudi") or 0), int(ora + 60)), prove=int(c.get("prove") or 0)))
        if not da_chiudere:
            tel.pop("attivita_chiudi", None)
        for aid, att in self.adesso.items():
            r = rec.get(aid)
            if not _vuole(hass, tel, att["tipo"]):
                if r and r.get("token") and not r.get("chiusa"):   # spenta adesso (nella plancia o nell'app): la chiudo subito
                    out.append(self._manda(pid, aid, "end", r["token"], att, att["stato"], chiudi=int(ora)))
                    r["chiusa"] = True
                continue
            if r is not None and r.get("riprova") and not r.get("token"):
                if ora < r["riprova"]:
                    continue
                rec.pop(aid)   # avvio non riuscito qualche minuto fa: riprovo
                r = None
            if r is None:
                if tel.get("attivita_start"):
                    rec[aid] = {"tipo": att["tipo"], "avviata": int(ora), "quando": ora, "inviato": att["stato"], "token": None}
                    out.append(self._manda(pid, aid, "start", tel["attivita_start"], att, att["stato"]))
                continue
            if r.get("chiusa") or not r.get("token"):
                continue   # tolta dall'utente, o non ho ancora il suo token (arriva dall'app)
            cambiata = not _uguale(r.get("inviato"), att["stato"])
            if (cambiata and ora - float(r.get("quando") or 0) >= RITMO_S) or ora - float(r.get("quando") or 0) >= RINFRESCA_S:
                r["inviato"], r["quando"] = att["stato"], ora
                out.append(self._manda(pid, aid, "update", r["token"], att, att["stato"]))
        for aid in [k for k in rec if k not in self.adesso]:   # finite (o sparite)
            r = rec.pop(aid)
            if r.get("token") and not r.get("chiusa") and aid in self.finite:
                att, esito = self.finite[aid]
                st = _finale(att, esito, _it(hass))
                via = CHIUSO_S if att["tipo"] == "garage" else ERRORE_S if esito == "errore" else FINITA_S
                out.append(self._manda(pid, aid, "end", r["token"], att, st, chiudi=int(ora + via)))
            elif r.get("token") and not r.get("chiusa"):   # finita mentre Home Assistant ripartiva: chiudo con l'ultimo stato mandato
                att = {"tipo": r.get("tipo") or "generico", "attributi": {}, "stato": r.get("inviato") or {"titolo": "'Nduja"}}
                out.append(self._manda(pid, aid, "end", r["token"], att, _finale(att, None, _it(hass)), chiudi=int(ora + CHIUSO_S)))
        if out:
            an.salva(hass)
        return out

    async def _manda(self, pid: str, aid: str, evento: str, token: str, att: dict[str, Any], stato: dict[str, Any], chiudi: int | None = None,
                     prove: int = 0) -> str:
        hass, ora = self.hass, time.time()
        corpo: dict[str, Any] = {"tipo": "attivita", "token": token, "evento": evento, "stato": stato}
        if evento == "start":
            corpo["attributi"] = {"tipo": att["tipo"], "id": aid, **att.get("attributi", {})}
            corpo["avviso"] = {"titolo": stato["titolo"], "testo": stato.get("testo") or "", "suono": False}
        if evento != "end":
            corpo["scade"] = _scade(stato, ora)
        else:
            corpo["chiudi_alle"] = chiudi or int(ora + FINITA_S)
        stato_http, motivo = await _ponte(hass, corpo)
        tel = an.telefoni(hass).get(pid)
        if tel is None:
            return "tolto"
        if stato_http == 410:
            if evento == "start":   # il token di avvio non vale più: aspetto quello nuovo dall'app
                tel["attivita_start"] = None
                (tel.get("attivita") or {}).pop(aid, None)
            elif aid in (tel.get("attivita") or {}):
                tel["attivita"][aid].update({"token": None, "chiusa": True})
            an.salva(hass)
            return "tolto"
        if stato_http != 200:
            _LOGGER.warning("'Nduja: attività «%s» (%s) al telefono «%s» non consegnata: %s", att.get("tipo"), evento, tel.get("nome"), motivo or stato_http)
            if evento == "start" and aid in (tel.get("attivita") or {}):   # riprovo tra 5 minuti, non a ogni giro
                tel["attivita"][aid]["riprova"] = ora + 300
            elif evento == "end":   # la chiusura la riprovo tra un minuto (giro dopo giro, fino a 10 volte)
                tel.setdefault("attivita_chiudi", {})[aid] = {"token": token, "stato": stato, "tipo": att.get("tipo"), "chiudi": corpo.get("chiudi_alle"),
                                                              "prove": prove + 1, "dopo": ora + 60}
                an.salva(hass)
            return "errore"
        return "ok"

    # --- dall'app ---
    @callback
    def token_attivita(self, uid: str, b: dict[str, Any]) -> bool:
        """POST app_attivita: il token di un'attività (o la sua chiusura). False se non so di quale telefono è."""
        tels = an.telefoni(self.hass)
        tok = str(b.get("telefono") or "").lower()
        pid = next((k for k, v in tels.items() if v["token"] == tok), None)
        if pid is None:   # senza «telefono»: va bene solo se l'utente ha un telefono solo con l'app 0.13.0
            suoi = [k for k, v in tels.items() if v.get("utente") == uid and isinstance(v.get("attivita_tipi"), list)]
            pid = suoi[0] if len(suoi) == 1 else None
        if pid is None:
            return False
        rec = tels[pid].setdefault("attivita", {})
        aid = str(b["id"])
        r = rec.setdefault(aid, {"tipo": b.get("tipo") if b.get("tipo") in TIPI else "generico", "avviata": int(time.time()), "quando": 0, "inviato": None, "token": None})
        if b.get("chiusa"):
            r.update({"token": None, "chiusa": True})
        else:
            t = str(b.get("token") or "").lower()
            if TOKEN.match(t):
                r["token"] = t
                r.pop("chiusa", None)
                if r.get("inviato") is None and aid in self.adesso:   # avviata dall'app (iOS 17.0–17.1): la aggiorno subito
                    r["quando"] = 0
        an.salva(self.hass)
        return True

    def da_avviare(self, uid: str) -> list[dict[str, Any]]:
        """GET app_attivita (iOS 17.0–17.1): le attività di adesso per i telefoni di quell'utente senza avvio da remoto"""
        tels = [v for v in an.telefoni(self.hass).values() if v.get("utente") == uid and isinstance(v.get("attivita_tipi"), list)]
        out = []
        for aid, att in self.adesso.items():
            if any(_vuole(self.hass, t, att["tipo"]) and not ((t.get("attivita") or {}).get(aid) or {}).get("chiusa") for t in tels):
                out.append({"attributi": {"tipo": att["tipo"], "id": aid, **att.get("attributi", {})}, "stato": att["stato"]})
        return out


async def _ponte(hass: HomeAssistant, corpo: dict[str, Any]) -> tuple[int, str | None]:
    try:
        async with async_get_clientsession(hass).post(an.PONTE_NOTIFICHE, json=corpo, timeout=aiohttp.ClientTimeout(total=TEMPO_S)) as r:
            stato, testo = r.status, await r.text()
    except (aiohttp.ClientError, asyncio.TimeoutError) as err:
        return 0, str(err) or type(err).__name__
    try:
        motivo = (json.loads(testo) or {}).get("errore")
    except (ValueError, AttributeError):
        motivo = f"il ponte non risponde bene (HTTP {stato})"
    return stato, motivo


def _att(hass: HomeAssistant) -> Attivita | None:
    return hass.data.get(DOMAIN, {}).get("attivita")


def riassunto(hass: HomeAssistant) -> dict[str, Any]:
    """per ⚙️ Impostazioni → Notifiche sull'iPhone: tipi spenti e attività di adesso (solo tipo e titolo)"""
    a = _att(hass)
    return {"tipi_off": list(_scelte(hass)["tipi_off"]),
            "in_corso": [{"tipo": v["tipo"], "titolo": v["stato"].get("titolo"), "testo": v["stato"].get("testo")} for v in (a.adesso.values() if a else [])],
            "porta_min": _porta_min(hass)}


# ---------- indirizzi e comandi ----------
class NdujaAppAttivitaView(HomeAssistantView):
    """L'app consegna il token di ogni attività (POST) e, su iOS 17.0–17.1, chiede quelle da avviare (GET)."""

    url = f"/api/{DOMAIN}/app_attivita"
    name = f"api:{DOMAIN}:app_attivita"
    requires_auth = True

    async def get(self, request):
        hass: HomeAssistant = request.app["hass"]
        user, a = request.get(KEY_HASS_USER), _att(hass)
        if a is None or user is None:
            return self.json({"attivita": []})
        return self.json({"attivita": a.da_avviare(user.id)})

    async def post(self, request):
        hass: HomeAssistant = request.app["hass"]
        user, a = request.get(KEY_HASS_USER), _att(hass)
        if a is None or user is None or an.telefoni(hass) is None:
            return self.json({"ok": False, "errore": "non pronto"}, status_code=503)
        try:
            b = await request.json()
        except ValueError:
            return self.json({"ok": False, "errore": "JSON non valido"}, status_code=400)
        if not isinstance(b, dict) or not ID_ATT.match(str(b.get("id") or "")):
            return self.json({"ok": False, "errore": "id non valido"}, status_code=400)
        if b.get("token") is not None and not TOKEN.match(str(b.get("token")).lower()):
            return self.json({"ok": False, "errore": "token non valido"}, status_code=400)
        if not a.token_attivita(user.id, b):
            return self.json({"ok": False, "errore": "telefono sconosciuto: riapri l'app"}, status_code=404)
        return self.json({"ok": True})


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_attivita_scelte",
                                  vol.Optional("tipi_off"): [vol.In(TIPI)],
                                  vol.Optional("telefono"): an.ID, vol.Optional("on"): bool})
@callback
def ws_app_attivita_scelte(hass: HomeAssistant, connection, msg) -> None:
    """⏱️ Attività in corso: i tipi per tutta la casa (amministratori) e acceso/spento per un telefono (il suo utente o un amministratore)."""
    if hass.data.get(DOMAIN, {}).get("app") is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    if "tipi_off" in msg:
        if not connection.user.is_admin:
            connection.send_error(msg["id"], "unauthorized", "solo gli amministratori")
            return
        _scelte(hass)["tipi_off"] = [x for x in TIPI if x in msg["tipi_off"]]
    if "telefono" in msg:
        tel = an.telefoni(hass).get(msg["telefono"])
        if tel is None or not (connection.user.is_admin or tel.get("utente") == connection.user.id):
            connection.send_error(msg["id"], "not_found", "telefono non trovato")
            return
        if msg.get("on", True):
            tel.pop("attivita_no", None)
        else:
            tel["attivita_no"] = True
    an.salva(hass)
    connection.send_result(msg["id"], riassunto(hass))


async def async_setup_attivita(hass: HomeAssistant) -> None:
    """Una volta sola: indirizzo per l'app, comando della plancia e giro ogni 20 secondi."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("attivita") is not None:
        return
    data["attivita"] = a = Attivita(hass)
    hass.http.register_view(NdujaAppAttivitaView())
    websocket_api.async_register_command(hass, ws_app_attivita_scelte)
    data["attivita_timer"] = async_track_time_interval(hass, a.giro, timedelta(seconds=GIRO_S), name="nduja attività in corso")
