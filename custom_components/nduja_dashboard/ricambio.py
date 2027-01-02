"""🪟 Ricambio d'aria guidato (0.8.55): la parte che lavora in Home Assistant, anche a plancia chiusa.

Giro (ogni minuto, e subito quando una finestra si apre o si chiude):
1. Proposta: la stanza messa peggio (umidità, rischio muffa, CO₂, PM2.5) con i minuti stimati. Per l'umidità solo se fuori l'aria è più
   asciutta: conta l'umidità ASSOLUTA (g di vapore per m³), non la percentuale. Niente proposte se piove, se non c'è nessuno in casa,
   fuori dall'orario scelto, oltre il massimo del giorno, o se il sensore non manda un valore da troppo tempo.
2. Apertura: il sensore della finestra fa partire il conto e salvo i valori di partenza.
3. Chiusura: un avviso quando l'aria è cambiata abbastanza, la stanza si è raffreddata troppo, comincia a piovere o al tempo massimo;
   un promemoria se resta aperta.
4. Risultato: ricontrollo 15 e 30 minuti dopo la chiusura.

Stanze senza finestra (corridoi): ricambio passante, due finestre di stanze diverse dello stesso piano con le porte interne aperte. Senza una
scelta in ⚙️ la coppia sono le finestre delle due stanze più umide del piano. Un avviso di chiusura solo per tutte e due.

Scelte (amministratori, pagina Aria → 🪟 → ⚙️), LAYOUT["ricambio"]; senza «on» non succede niente:
    { on, persone: [person.*], canale: "app" | "telegram" | "entrambi", tg: { person.*: "ent:notify.x" | "svc:x" },
      da, a: "HH:MM", giorno: proposte al giorno, max: minuti massimi, calo: °C che la stanza può perdere, pausa: ore tra due proposte per la
      stessa stanza, prom: minuti del promemoria (0 = mai), eta: minuti oltre cui un valore è vecchio, sempre: segue anche le finestre aperte
      senza proposta (false = no), mite: …ma non se fuori ci sono più di tanti °C, clima: avviso col clima acceso (false = no),
      esito: "poco" | "sempre" | "mai", no: [stanze escluse], coppie: { stanza: [finestra, finestra] },
      mappa: { stanze: { area: { n, p (piano), fin: [finestre], t: [entità, attributo|null], h: [idem], co2, pm, mf, mf10, cl: [climate] } },
               fuori: { t, h, pm, meteo, pioggia: [binary_sensor] } } }   ← la scrive la plancia (js/ricambio.js) da quello che vede
Le soglie (umidità, CO₂, PM2.5, muffa, parete) sono quelle della pagina Aria, LAYOUT["aria"].

Stato nei dati della casa, sezione «ricambio» (non va nelle copie di sicurezza): { giorno, n, proposta, corso: […], esiti: { stanza: {…} },
ultimi: { stanza: secondi } }. Lo si riprende dopo un riavvio. Gli orari sono secondi (epoch), le temperature °C.

A chi e dove: le persone scelte; «app» = i loro telefoni con «Nduja Casa» (app_notifiche.py), altrimenti quelli con l'app di Home Assistant.
Se tra i telefoni di una persona ce ne sono di scelti in Home → Avvisi → 📱 (LAYOUT["notifiche"]) uso solo quelli. «telegram» = la chat
scelta per ogni persona (entità notify del bot, o il vecchio servizio notify).
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import re
import time
import uuid
from collections.abc import Awaitable, Callable
from datetime import timedelta
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.util import dt as dt_util
from homeassistant.util import slugify

from . import app_notifiche as an
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

SEZ = "ricambio"
NON_OK = ("unknown", "unavailable", "", None)
PIOGGIA = ("rainy", "pouring", "lightning-rainy", "hail", "snowy-rainy")
CO2_FUORI = 420.0
MARGINE_AH = 1.0         # g/m³: fuori deve essere più asciutto almeno di così, altrimenti aprire non serve
MIN_MINUTI = 5           # prima di così non decido che l'aria è cambiata
TIENE_S = 5 * 60         # un valore alto deve durare almeno così prima di una proposta
FRESCO_S = 10 * 60       # a finestra aperta: un valore più vecchio non basta per decidere
PROPOSTA_S = 60 * 60     # una proposta non seguita scade
BREVE_S = 2 * 60         # aperta meno di così: non è un ricambio
CLIMA_S = 60
LUNGA_S = 12 * 3600      # finestra aperta da mezza giornata: smetto di seguirla
ATTESA_S = 60 * 60       # il controllo dei 30 minuti aspetta un valore nuovo al massimo fino a un'ora
ESITO_S = 36 * 3600      # dopo così l'ultimo risultato non si mostra più
PASSANTE = 2.5           # con due finestre e la corrente l'aria cambia circa due volte e mezzo più in fretta

DEF = {"giorno": 3, "max": 20, "calo": 3.0, "pausa": 3.0, "prom": 10, "eta": 120, "mite": 20.0}
LIM = {"giorno": (1, 12), "max": (5, 120), "calo": (0.5, 10), "pausa": (0.5, 24), "prom": (0, 120), "eta": (15, 1440), "mite": (5, 40)}
ORA = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]


# ---------------- fisica ----------------
def saturo(t: float) -> float:
    """pressione del vapore saturo (hPa), formula di Magnus (la stessa della pagina Aria)"""
    return 6.112 * math.exp(17.62 * t / (243.12 + t))


def assoluta(t: float | None, u: float | None) -> float | None:
    """umidità assoluta in g/m³"""
    if t is None or u is None or not 0 < u <= 100 or not -60 < t < 80:
        return None
    return 216.7 * (u / 100 * saturo(t)) / (273.15 + t)


def muffa(t: float | None, u: float | None, fuori: float | None, parete: float) -> float | None:
    """rischio muffa 0–100 come calcolaMuffa di js/pages/aria.js: l'umidità vicino alla parete più fredda"""
    if t is None or not u or u <= 0:
        return None
    f = t - 15 if fuori is None else fuori
    tp = t if f >= t else f + parete * (t - f)
    return max(0.0, min(100.0, round(100 * (u / 100 * saturo(t)) / saturo(tp))))


def ricambi_ora(t: float | None, fuori: float | None, passante: bool) -> float:
    """quante volte l'ora cambia l'aria con la finestra spalancata: di più quando fuori fa freddo. Valori prudenti: mezza aria
    cambiata in circa 5 minuti con 20 °C di differenza, 8 con 10 °C, un quarto d'ora con 3 °C"""
    d = abs(t - fuori) if t is not None and fuori is not None else 8.0
    return (2.0 + 0.35 * min(d, 20.0)) * (PASSANTE if passante else 1.0)


def stima(quota: float, t: float | None, fuori: float | None, passante: bool, massimo: float) -> int:
    """minuti per cambiare quella quota d'aria (0–1): l'aria di dentro cala in modo esponenziale verso quella di fuori"""
    q = max(0.3, min(0.85, quota))
    m = -math.log(1 - q) / ricambi_ora(t, fuori, passante) * 60
    return int(max(MIN_MINUTI, min(massimo, math.ceil(m))))


def _num(v: Any) -> float | None:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _i(v: float | None) -> int | None:
    return None if v is None else int(round(v))


# ---------------- scelte ----------------
def scelte(hass: HomeAssistant) -> dict[str, Any]:
    """LAYOUT["ricambio"] con i valori di partenza; {} se è spento"""
    c = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("ricambio")
    if not isinstance(c, dict) or c.get("on") is not True:
        return {}
    out: dict[str, Any] = {}
    for k, d in DEF.items():
        v = _num(c.get(k))
        out[k] = d if v is None else max(LIM[k][0], min(LIM[k][1], v))
    out["da"] = c["da"] if ORA.match(str(c.get("da"))) else "08:00"
    out["a"] = c["a"] if ORA.match(str(c.get("a"))) else "21:00"
    out["persone"] = [p for p in c.get("persone") or [] if isinstance(p, str) and p.startswith("person.")]
    out["canale"] = c.get("canale") if c.get("canale") in ("telegram", "entrambi") else "app"
    out["tg"] = {k: v for k, v in (c.get("tg") or {}).items() if isinstance(v, str)} if isinstance(c.get("tg"), dict) else {}
    out["sempre"], out["clima"] = c.get("sempre") is not False, c.get("clima") is not False
    out["esito"] = c.get("esito") if c.get("esito") in ("sempre", "mai") else "poco"
    no = {x for x in c.get("no") or [] if isinstance(x, str)}
    m = c.get("mappa") if isinstance(c.get("mappa"), dict) else {}
    st = m.get("stanze") if isinstance(m.get("stanze"), dict) else {}
    out["stanze"] = {a: s for a, s in st.items() if isinstance(s, dict) and a not in no}
    out["fuori"] = m.get("fuori") if isinstance(m.get("fuori"), dict) else {}
    out["coppie"] = c.get("coppie") if isinstance(c.get("coppie"), dict) else {}
    return out


def soglie(hass: HomeAssistant) -> dict[str, Any]:
    """Le soglie della pagina Aria (stessi valori di partenza di js/pages/aria.js)"""
    a = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("aria")
    a = a if isinstance(a, dict) else {}
    sg = a.get("soglie") if isinstance(a.get("soglie"), dict) else {}

    def s(k: str, d: list[float]) -> list[float]:
        v = sg.get(k)
        return v if isinstance(v, list) and len(v) == len(d) and all(isinstance(x, (int, float)) for x in v) else d
    solo_scarsa = a.get("consigliDa") == 3
    h, c, p = s("hum", [40, 60, 35, 65, 30, 70]), s("co2", [800, 1000, 1400]), s("pm25", [10, 15, 37.5])
    mf = a.get("muffa") if isinstance(a.get("muffa"), dict) else {}
    ms = mf.get("s") if isinstance(mf.get("s"), list) and len(mf["s"]) == 2 and all(isinstance(x, (int, float)) for x in mf["s"]) else [60, 70]
    f = _num(mf.get("f"))
    return {"hum": h[5] if solo_scarsa else h[3], "hum_ok": h[1], "co2": c[2] if solo_scarsa else c[1], "co2_ok": c[0],
            "pm": p[2] if solo_scarsa else p[1], "pm_max": p[2], "muffa": None if mf.get("off") is True else ms[1],
            "parete": f if f is not None and 0.4 <= f <= 0.95 else 0.75}


def _it(hass: HomeAssistant) -> bool:
    return str(hass.config.language or "it").lower().startswith("it")


class Ricambio:
    def __init__(self, hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
        self.hass, self.leggi, self.scrivi = hass, leggi, scrivi
        self.blocco = asyncio.Lock()
        self.d: dict[str, Any] = {}
        self.avvio: float | None = None          # da quando i valori dei sensori sono veri (non ripristinati da Home Assistant)
        self.noti: dict[str, str] = {}           # finestra → ultimo stato certo («on» / «off»)
        self.male: dict[str, float] = {}         # stanza → da quando è messa male
        self.ascolto: Callable[[], None] | None = None
        self.seguiti: tuple[str, ...] = ()
        self.tic: Callable[[], None] | None = None
        self.annulla: list[Callable[[], None]] = []
        self.ora: Callable[[], float] = time.time   # le prove lo cambiano
        self.mandati: list[dict[str, str]] = []      # gli ultimi avvisi (per le prove e la diagnosi)

    # ---------- lettura ----------
    def t(self, it: str, en: str) -> str:
        return it if _it(self.hass) else en

    def valore(self, src: Any) -> tuple[float | None, float, str]:
        """(valore, quando è arrivato, unità) di [entità, attributo|null]"""
        if isinstance(src, str):
            src = [src, None]
        if not isinstance(src, list) or not src or not isinstance(src[0], str):
            return None, 0.0, ""
        st = self.hass.states.get(src[0])
        if st is None or st.state in NON_OK:
            return None, 0.0, ""
        at = src[1] if len(src) > 1 and isinstance(src[1], str) else None
        v = _num(st.attributes.get(at) if at else st.state)
        u = st.attributes.get("temperature_unit") if at else st.attributes.get("unit_of_measurement")
        quando = getattr(st, "last_reported", None) or st.last_updated   # anche lo stesso valore rimandato è un valore nuovo
        return v, quando.timestamp(), str(u or "")

    def gradi(self, src: Any) -> tuple[float | None, float]:
        v, q, u = self.valore(src)
        if v is None:
            return None, 0.0
        if "F" in u or (not u and "F" in str(self.hass.config.units.temperature_unit)):
            v = (v - 32) * 5 / 9
        return v, q

    def stanza(self, c: dict[str, Any], a: str) -> dict[str, Any]:
        """i valori di una stanza adesso: { t, h, ah, co2, pm, q: { misura: quando } }"""
        s, out, q = c["stanze"].get(a) or {}, {}, {}
        out["t"], q["t"] = self.gradi(s.get("t"))
        for k in ("h", "co2", "pm"):
            out[k], q[k], _u = self.valore(s.get(k))
        if out["h"] is not None and not 0 < out["h"] <= 100:
            out["h"] = None
        # senza temperatura conto 20 °C: il confronto con fuori resta prudente grazie al margine
        out["ah"] = assoluta(out["t"] if out["t"] is not None else 20.0, out["h"])
        out["q"] = q
        return out

    def fuori(self, c: dict[str, Any]) -> dict[str, Any]:
        """l'aria di fuori: i sensori scelti se mandano valori, altrimenti il meteo"""
        f, ora = c["fuori"], self.ora()
        t, qt = self.gradi(f.get("t"))
        h, qh, _u = self.valore(f.get("h"))
        vecchio = max(c["eta"] * 60, 3 * 3600)
        fonte = "sensori"
        if t is None or h is None or ora - min(qt, qh) > vecchio:
            m = f.get("meteo")
            tm, _q = self.gradi([m, "temperature"]) if isinstance(m, str) else (None, 0)
            hm, _q, _u = self.valore([m, "humidity"]) if isinstance(m, str) else (None, 0, "")
            if tm is not None and hm is not None:   # tutti e due dalla stessa fonte: mischiarli darebbe un vapore sbagliato
                t, h, fonte = tm, hm, "meteo"
            else:
                t, h, fonte = (t if t is not None and ora - qt <= vecchio else tm), None, ""
        pm, qp, _u = self.valore(f.get("pm"))
        return {"t": t, "h": h, "ah": assoluta(t, h), "pm": pm if ora - qp <= 6 * 3600 else None, "fonte": fonte}

    def piove(self, c: dict[str, Any]) -> bool:
        f = c["fuori"]
        for s in f.get("pioggia") or []:
            st = self.hass.states.get(s) if isinstance(s, str) else None
            if st is not None and st.state == "on":
                return True
        st = self.hass.states.get(f["meteo"]) if isinstance(f.get("meteo"), str) else None
        return st is not None and st.state in PIOGGIA

    def qualcuno(self) -> bool:
        P = self.hass.states.async_all("person")
        return not P or any(p.state == "home" for p in P)

    def aperta(self, w: str) -> bool:
        return self.noti.get(w) == "on"

    def nome_fin(self, w: str) -> str:
        st = self.hass.states.get(w)
        return str((st.attributes.get("friendly_name") if st else None) or w)

    def nome(self, c: dict[str, Any], a: str) -> str:
        return str((c["stanze"].get(a) or {}).get("n") or a)

    def finestre(self, c: dict[str, Any], a: str) -> list[str]:
        """quelle scelte, anche se adesso non rispondono: a metà di un riavvio una finestra che manca non è una finestra chiusa"""
        return [w for w in (c["stanze"].get(a) or {}).get("fin") or [] if isinstance(w, str)]

    def risponde(self, w: str) -> bool:
        st = self.hass.states.get(w)
        return st is not None and st.state in ("on", "off")

    def dove(self, c: dict[str, Any]) -> dict[str, str]:
        """finestra → stanza"""
        return {w: a for a in c["stanze"] for w in self.finestre(c, a)}

    def climi(self, c: dict[str, Any], a: str, raffresca: bool = False) -> list[str]:
        """i climatizzatori e termostati della stanza che stanno lavorando (raffresca: solo quelli che asciugano già l'aria)"""
        out = []
        for e in (c["stanze"].get(a) or {}).get("cl") or []:
            st = self.hass.states.get(e) if isinstance(e, str) else None
            if st is None or st.state in NON_OK or st.state == "off":
                continue
            az = st.attributes.get("hvac_action")
            if az in ("off", "idle"):
                continue
            if raffresca and (az or st.state) not in ("cooling", "drying", "cool", "dry"):
                continue
            out.append(e)
        return out

    # ---------- coppie per le stanze senza finestra ----------
    def coppia(self, c: dict[str, Any], a: str) -> list[str]:
        """le due finestre del ricambio passante: quelle scelte, altrimenti quelle delle due stanze più umide del piano ([] se non si può)"""
        dove = self.dove(c)
        sc = c["coppie"].get(a)
        if isinstance(sc, list) and len(sc) == 2 and all(w in dove for w in sc) and dove[sc[0]] != dove[sc[1]]:
            return list(sc)
        piano = (c["stanze"].get(a) or {}).get("p")
        L = [(self.stanza(c, x)["h"] or -1, x) for x in c["stanze"] if x != a and c["stanze"][x].get("p") == piano and any(self.risponde(w) for w in self.finestre(c, x))]
        L.sort(key=lambda y: (-y[0], self.nome(c, y[1])))
        return [next(w for w in self.finestre(c, x) if self.risponde(w)) for _h, x in L[:2]] if len(L) > 1 else []

    def da_misurare(self, c: dict[str, Any], a: str, fin: list[str]) -> list[str]:
        """dove guardo se l'aria è cambiata: la stanza stessa se ha un sensore, altrimenti le stanze delle finestre"""
        m = self.stanza(c, a)
        if any(m[k] is not None for k in ("h", "co2")):
            return [a]
        dove = self.dove(c)
        return [dove[w] for w in fin if w in dove]

    # ---------- com'è messa una stanza ----------
    def motivi(self, c: dict[str, Any], sg: dict[str, Any], a: str, F: dict[str, Any], ora: float) -> tuple[list[dict[str, Any]], str]:
        """([{ k, v, punti, quota }] dal peggiore, perché no)"""
        m, out = self.stanza(c, a), []
        if all(m[k] is None for k in ("h", "co2", "pm")):
            return [], "senza"

        def buono(k: str) -> bool:
            q = m["q"][k]
            return m[k] is not None and ora - q <= c["eta"] * 60 and q >= (self.avvio or 0)
        fermo = [k for k in ("h", "co2", "pm") if m[k] is not None and not buono(k)]
        perche = "fermo" if len(fermo) == sum(m[k] is not None for k in ("h", "co2", "pm")) else "bene"
        if buono("h"):
            v = None
            s = c["stanze"][a]
            if sg["muffa"] is not None:
                if s.get("mf"):
                    v, _q, _u = self.valore(s["mf"])
                    v = v * 10 if v is not None and s.get("mf10") else v
                else:
                    v = muffa(m["t"], m["h"], F["t"], sg["parete"])
            umida, ammuffa = m["h"] > sg["hum"], v is not None and v >= sg["muffa"]
            if umida or ammuffa:
                if F["ah"] is None:
                    perche = "fuori_ignoto"
                elif m["ah"] - F["ah"] < MARGINE_AH:
                    perche = "fuori"
                else:
                    meta = assoluta(m["t"] if m["t"] is not None else 20.0, max(40.0, sg["hum_ok"] - 5))
                    quota = (m["ah"] - meta) / (m["ah"] - F["ah"])
                    pm = 1 + (v - sg["muffa"]) / 12 if ammuffa else 0.0
                    if umida:   # con tutte e due parlo prima dell'umidità: è il numero che si vede sul sensore
                        out.append({"k": "h", "v": round(m["h"]), "punti": max(pm, 1 + (m["h"] - sg["hum"]) / 10), "quota": quota})
                    if ammuffa:   # quanto deve scendere l'umidità perché vicino alla parete torni sotto la soglia
                        meta = assoluta(m["t"] if m["t"] is not None else 20.0, max(30.0, m["h"] * (sg["muffa"] - 5) / v))
                        out.append({"k": "mf", "v": round(v), "punti": pm, "quota": (m["ah"] - meta) / (m["ah"] - F["ah"])})
        if buono("co2") and m["co2"] > sg["co2"]:
            out.append({"k": "co2", "v": round(m["co2"]), "punti": 1 + (m["co2"] - sg["co2"]) / 600,
                        "quota": (m["co2"] - sg["co2_ok"]) / max(1.0, m["co2"] - CO2_FUORI)})
        if buono("pm") and m["pm"] > sg["pm"] and F["pm"] is not None and F["pm"] < m["pm"] * 0.7:
            out.append({"k": "pm", "v": round(m["pm"]), "punti": 1 + (m["pm"] - sg["pm"]) / 25, "quota": 0.6})
        out.sort(key=lambda x: -x["punti"])
        return out, "" if out else perche

    def valuta(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], ora: float) -> list[dict[str, Any]]:
        """ogni stanza: { a, n, perche ("" = da arieggiare), punti, motivi, fin, tipo, min }"""
        out = []
        ultimi = self.d.get("ultimi") or {}
        occupate = {x for s in self.d.get("corso") or [] for x in s["stanze"]}
        for a in c["stanze"]:
            fin = self.finestre(c, a)
            tipo = "stanza" if fin else "passante"
            if not fin:
                fin = self.coppia(c, a)
            r = {"a": a, "n": self.nome(c, a), "tipo": tipo, "fin": fin, "punti": 0.0, "motivi": [], "min": None, "perche": ""}
            out.append(r)
            if not fin:
                r["perche"] = "coppia"
                continue
            zone = self.da_misurare(c, a, fin) if tipo == "passante" else [a]
            M, no = [], "senza"
            for z in zone:
                x, n = self.motivi(c, sg, z, F, ora)
                if x and (not M or x[0]["punti"] > M[0]["punti"]):
                    M = x
                elif not x and no in ("senza", "bene"):
                    no = n
            if not M:
                r["perche"] = no
                continue
            dove = self.dove(c)
            tutte = [a] + ([dove[w] for w in fin if w in dove] if tipo == "passante" else [])
            t = next((v for z in tutte if (v := self.stanza(c, z)["t"]) is not None), None)
            r.update({"motivi": M, "punti": round(M[0]["punti"] + (0.01 if tipo == "passante" else 0), 3),
                      "min": stima(max(x["quota"] for x in M), t, F["t"], tipo == "passante", c["max"])})
            if not (all if tipo == "passante" else any)(self.risponde(w) for w in fin):
                r["perche"] = "finestra"
            elif any(self.aperta(w) for z in tutte for w in self.finestre(c, z)):
                r["perche"] = "aperta"
            elif occupate & set(tutte):
                r["perche"] = "aperta"
            elif ora - float(ultimi.get(a) or 0) < c["pausa"] * 3600:
                r["perche"] = "pausa"
            elif any(self.climi(c, z, raffresca=True) for z in tutte):
                r["perche"] = "clima"
        return out

    def blocco_generale(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], ora: float) -> str:
        """perché adesso non propongo niente in tutta la casa ("" = posso)"""
        if not c["stanze"]:
            return "stanze"
        if self.d.get("corso"):
            return "corso"
        if self.d.get("proposta"):
            return "proposta"
        loc = dt_util.as_local(dt_util.utc_from_timestamp(ora)).strftime("%H:%M")
        if not (c["da"] <= loc < c["a"] if c["da"] <= c["a"] else (loc >= c["da"] or loc < c["a"])):
            return "orario"
        if self.piove(c):
            return "piove"
        if F["pm"] is not None and F["pm"] > sg["pm_max"]:
            return "polveri"
        if not self.qualcuno():
            return "casa"
        if int(self.d.get("n") or 0) >= c["giorno"]:
            return "massimo"
        return ""

    # ---------- il giro ----------
    async def giro(self, forza: bool = False) -> None:
        """forza: «Controlla adesso» dalla plancia, senza aspettare che il valore alto duri 5 minuti"""
        async with self.blocco:
            c = scelte(self.hass)
            if not c or self.avvio is None:
                return
            prima, avvisi = json.dumps(self.d, sort_keys=True), []
            ora = self.ora()
            giorno = dt_util.as_local(dt_util.utc_from_timestamp(ora)).date().isoformat()
            if self.d.get("giorno") != giorno:
                self.d.update({"giorno": giorno, "n": 0})
            sg, F = soglie(self.hass), self.fuori(c)
            self._finestre(c, sg, F, ora)
            self._in_corso(c, sg, F, ora, avvisi)
            self._esiti(c, ora, avvisi)
            self._proponi(c, sg, F, ora, forza, avvisi)
            if json.dumps(self.d, sort_keys=True) != prima:
                await self.scrivi(self.hass, SEZ, json.loads(json.dumps(self.d)))
        for x in unisci(avvisi, self):
            self.hass.async_create_task(self.manda(c, x))

    def _finestre(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], ora: float) -> None:
        """chi si è aperto e chi si è chiuso dall'ultimo giro. «Non disponibile» non cambia niente: vale l'ultimo stato certo"""
        dove, corso = self.dove(c), self.d.setdefault("corso", [])
        for w, a in dove.items():
            st = self.hass.states.get(w)
            if st is None or st.state not in ("on", "off"):
                continue
            prima, self.noti[w] = self.noti.get(w), st.state
            q = min(ora, max(st.last_changed.timestamp(), self.avvio or 0))
            if st.state == "on" and prima == "off":
                self._apre(c, sg, F, w, a, q)
            elif st.state == "off":
                for s in corso:
                    if w in s["aperte"]:
                        s["aperte"].remove(w)
                        s["chiusa"] = q
        # una finestra tolta da Home Assistant o dalle scelte non può tenere aperto un ricambio per sempre
        for s in list(corso):
            s["aperte"] = [w for w in s["aperte"] if w in dove]
            if not s["aperte"]:
                corso.remove(s)
                self._finito(c, s, float(s.get("chiusa") or ora))
            elif ora - s["apertura"] > LUNGA_S:
                corso.remove(s)

    def _foto(self, c: dict[str, Any], zone: list[str]) -> dict[str, dict[str, float | None]]:
        out = {}
        for z in zone:
            m = self.stanza(c, z)
            out[z] = {k: None if m[k] is None else round(m[k], 2) for k in ("t", "h", "ah", "co2", "pm")}
        return out

    def _nuovo(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], tipo: str, a: str, fin: list[str], w: str, q: float,
               proposta: dict[str, Any] | None) -> dict[str, Any]:
        dove = self.dove(c)
        stanze = list(dict.fromkeys([a] + [dove[x] for x in fin if x in dove]))
        mis = self.da_misurare(c, a, fin) if tipo == "passante" else [a]
        M = (proposta or {}).get("motivi") or []
        if not M:
            for z in mis:
                x, _no = self.motivi(c, sg, z, F, self.ora())
                M = x if x and (not M or x[0]["punti"] > M[0]["punti"]) else M
        s = {"id": (proposta or {}).get("id") or uuid.uuid4().hex[:8], "tipo": tipo, "stanza": a, "stanze": stanze, "mis": mis, "fin": list(fin),
             "aperte": [w], "apertura": q, "inizio": q, "doppia": None, "prop": proposta is not None, "motivi": M, "prima": self._foto(c, stanze),
             "fuori": {k: None if F[k] is None else round(F[k], 2) for k in ("t", "h", "ah", "pm")}, "chiudi": None, "prom": False, "clima": False,
             "piove": self.piove(c)}
        self._minuti(c, s)
        return s

    def _minuti(self, c: dict[str, Any], s: dict[str, Any]) -> None:
        t = next((p["t"] for p in s["prima"].values() if p.get("t") is not None), None)
        quota = max((float(x.get("quota") or 0.5) for x in s["motivi"]), default=0.5)
        s["quota"] = round(max(0.3, min(0.85, quota)), 3)
        s["min"] = stima(s["quota"], t, s["fuori"]["t"], bool(s["doppia"]), c["max"])

    def _apre(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], w: str, a: str, q: float) -> None:
        corso, P = self.d["corso"], self.d.get("proposta")
        for e, x in (self.d.get("esiti") or {}).items():   # riaperta prima dei 30 minuti: il controllo non direbbe più niente
            if not x.get("giudizio") and (e == a or a in x["stanze"]):
                x["giudizio"] = "riaperta"
        for s in corso:
            if w in s["fin"] or a in s["stanze"]:
                if w not in s["aperte"]:
                    s["aperte"].append(w)
                if w not in s["fin"]:
                    s["fin"].append(w)
                self._doppia(c, s, q)
                return
        if P and w in P["fin"]:
            self.d["proposta"] = None
            corso.append(self._nuovo(c, sg, F, P["tipo"], P["stanza"], P["fin"], w, q, P))
            return
        for x in c["stanze"]:   # la seconda finestra della coppia di un corridoio, aperta senza proposta
            if self.finestre(c, x):
                continue
            cp = self.coppia(c, x)
            altra = next((y for y in cp if y != w), None) if w in cp else None
            s = next((s for s in corso if altra and altra in s["aperte"] and s["tipo"] == "stanza" and not s["chiudi"]), None)
            if s:
                n = self._nuovo(c, sg, F, "passante", x, [altra, w], w, s["apertura"], None)
                n["prima"].update(s["prima"])   # i valori della prima stanza sono quelli di quando l'hai aperta
                n.update({"id": s["id"], "prop": s["prop"], "aperte": [*s["aperte"], w], "fin": list(dict.fromkeys([*s["fin"], w])), "clima": s["clima"]})
                n["motivi"] = n["motivi"] or s["motivi"]
                corso[corso.index(s)] = n
                self._doppia(c, n, q)
                return
        if c["sempre"] and (F["t"] is None or F["t"] <= c["mite"]):
            corso.append(self._nuovo(c, sg, F, "stanza", a, self.finestre(c, a), w, q, None))

    def _doppia(self, c: dict[str, Any], s: dict[str, Any], q: float) -> None:
        """passante: il conto parte quando sono aperte finestre di due stanze diverse"""
        dove = self.dove(c)
        if s["tipo"] == "passante" and not s["doppia"] and len({dove.get(w) for w in s["aperte"]}) > 1:
            s["doppia"] = s["inizio"] = q
            self._minuti(c, s)

    def cambiata(self, c: dict[str, Any], s: dict[str, Any], ora: float) -> bool | None:
        """l'aria è cambiata abbastanza? None = nessun valore nuovo da guardare"""
        K = [x["k"] for x in s["motivi"]] or ["h", "co2"]
        visti, ok = 0, True
        for k in dict.fromkeys("h" if x == "mf" else x for x in K):
            quote = []
            for z in s["mis"]:
                p, m = s["prima"].get(z) or {}, self.stanza(c, z)
                if m.get(k) is None or not fresco(m["q"][k], s["inizio"], self.avvio, ora):
                    continue
                if k == "h":
                    if p.get("ah") is None or s["fuori"]["ah"] is None or p["ah"] - s["fuori"]["ah"] < MARGINE_AH:
                        continue
                    quote.append((p["ah"] - m["ah"]) / (p["ah"] - s["fuori"]["ah"]))
                elif k == "co2" and p.get("co2") and p["co2"] > CO2_FUORI + 150:
                    quote.append((p["co2"] - m["co2"]) / (p["co2"] - CO2_FUORI))
                elif k == "pm" and p.get("pm"):
                    quote.append((p["pm"] - m["pm"]) / p["pm"])
            if quote:
                visti += 1
                ok = ok and sum(quote) / len(quote) >= s["quota"] * 0.9
        return ok if visti else None

    def _in_corso(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], ora: float, avvisi: list[dict[str, Any]]) -> None:
        for s in self.d.get("corso") or []:
            if c["clima"] and not s["clima"] and ora - s["apertura"] >= CLIMA_S:
                L = [e for z in s["stanze"] if any(self.aperta(w) for w in self.finestre(c, z)) for e in self.climi(c, z)]
                if L:
                    s["clima"] = True
                    avvisi.append({"k": "clima", "s": s, "clima": L[0]})
            if s["chiudi"]:
                if c["prom"] and not s["prom"] and ora - s["chiudi"]["q"] >= c["prom"] * 60:
                    s["prom"] = True
                    avvisi.append({"k": "prom", "s": s, "min": int((ora - s["apertura"]) // 60)})
                continue
            passati = (ora - s["inizio"]) / 60
            perche = None
            if self.piove(c):
                perche = None if s["piove"] else "piove"   # pioveva già quando l'hai aperta: lo sapevi
            else:
                s["piove"] = False
            if not perche and passati >= MIN_MINUTI:
                for z in s["stanze"]:
                    p, m = (s["prima"].get(z) or {}).get("t"), self.stanza(c, z)
                    if p is not None and m["t"] is not None and fresco(m["q"]["t"], s["inizio"], self.avvio, ora) and p - m["t"] >= c["calo"]:
                        perche = "freddo"
                        break
                if not perche:
                    r = self.cambiata(c, s, ora)
                    if r:
                        perche = "cambiata"
                    elif r is None and passati >= s["min"]:
                        perche = "stima"   # il sensore non ha ancora mandato un valore nuovo: vale il tempo stimato
                    elif passati >= c["max"]:
                        perche = "massimo"
            if perche:
                s["chiudi"] = {"q": ora, "perche": perche}
                avvisi.append({"k": "chiudi", "s": s, "perche": perche, "min": max(1, int((ora - s["apertura"]) // 60)), "ora": self._foto(c, s["stanze"])})

    def _finito(self, c: dict[str, Any], s: dict[str, Any], q: float) -> None:
        if q - s["apertura"] < BREVE_S:
            return
        ult = self.d.setdefault("ultimi", {})
        for z in s["stanze"]:
            ult[z] = q
        es = self.d.setdefault("esiti", {})
        for e in [e for e, x in es.items() if e in s["stanze"] or x["stanza"] in s["stanze"]]:
            es.pop(e)
        es[s["stanza"]] = {k: s[k] for k in ("tipo", "stanza", "stanze", "mis", "fin", "motivi", "prima", "fuori", "apertura", "doppia")} | {
            "fine": q, "c15": None, "c30": None, "giudizio": None}

    def _esiti(self, c: dict[str, Any], ora: float, avvisi: list[dict[str, Any]]) -> None:
        es = self.d.setdefault("esiti", {})
        for e in [e for e, x in es.items() if ora - x["fine"] > ESITO_S]:
            es.pop(e)
        for x in es.values():
            if x["giudizio"]:
                continue
            passati = ora - x["fine"]
            nuovi = self._nuovi(c, x, x["fine"])
            if x["c15"] is None and 15 * 60 <= passati < 30 * 60:
                x["c15"] = {"q": ora, "v": self._foto(c, x["stanze"]), "nuovo": bool(nuovi)}
            if passati >= 30 * 60 and (nuovi or passati >= ATTESA_S):
                x["c30"] = {"q": ora, "v": self._foto(c, x["stanze"]), "nuovo": bool(nuovi)}
                x["giudizio"] = self.giudica(x) if nuovi else "fermo"
                if c["esito"] == "sempre" or (c["esito"] == "poco" and x["giudizio"] == "poco"):
                    avvisi.append({"k": "esito", "s": x})

    def _nuovi(self, c: dict[str, Any], x: dict[str, Any], dal: float) -> list[str]:
        """le misure che hanno mandato un valore dopo «dal»"""
        K = {"h" if y["k"] == "mf" else y["k"] for y in x["motivi"]} or {"h", "co2"}
        dal = max(dal, self.avvio or 0)
        return [k for k in K for z in x["mis"] if (m := self.stanza(c, z))[k] is not None and m["q"][k] > dal]

    @staticmethod
    def giudica(x: dict[str, Any]) -> str:
        """«meglio» o «poco»: almeno un quarto di quello che si poteva guadagnare (30 minuti dopo i muri hanno già ridato un po' di umidità)"""
        K = {"h" if y["k"] == "mf" else y["k"] for y in x["motivi"]} or {"h", "co2"}
        for z in x["mis"]:
            p, d = x["prima"].get(z) or {}, x["c30"]["v"].get(z) or {}
            fa = x["fuori"].get("ah")
            if "h" in K and None not in (p.get("ah"), d.get("ah"), fa) and p["ah"] - fa >= MARGINE_AH and (p["ah"] - d["ah"]) / (p["ah"] - fa) >= 0.25:
                return "meglio"
            if "co2" in K and p.get("co2") and d.get("co2") and p["co2"] > CO2_FUORI + 150 and (p["co2"] - d["co2"]) / (p["co2"] - CO2_FUORI) >= 0.25:
                return "meglio"
            if "pm" in K and p.get("pm") and d.get("pm") is not None and (p["pm"] - d["pm"]) / p["pm"] >= 0.25:
                return "meglio"
        return "poco"

    def _proponi(self, c: dict[str, Any], sg: dict[str, Any], F: dict[str, Any], ora: float, forza: bool, avvisi: list[dict[str, Any]]) -> None:
        P = self.d.get("proposta")
        if P and (ora > P["fino"] or self.piove(c) or P["stanza"] not in c["stanze"]):
            self.d["proposta"] = None
        V = self.valuta(c, sg, F, ora)
        male = {r["a"] for r in V if r["motivi"]}
        self.male = {a: self.male.get(a, ora) for a in male}
        if self.blocco_generale(c, sg, F, ora):
            return
        L = [r for r in V if r["motivi"] and not r["perche"] and (forza or ora - self.male[r["a"]] >= TIENE_S)]
        if not L:
            return
        r = max(L, key=lambda x: x["punti"])
        dove = self.dove(c)
        self.d["proposta"] = P = {"id": uuid.uuid4().hex[:8], "tipo": r["tipo"], "stanza": r["a"], "fin": r["fin"] if r["tipo"] == "passante" else r["fin"][:],
                                  "stanze": list(dict.fromkeys([r["a"]] + [dove[w] for w in r["fin"]])), "motivi": r["motivi"], "min": r["min"],
                                  "q": ora, "fino": ora + PROPOSTA_S}
        self.d["n"] = int(self.d.get("n") or 0) + 1
        self.d.setdefault("ultimi", {})[r["a"]] = ora
        avvisi.append({"k": "proposta", "s": P})

    # ---------- testi ----------
    def _motivo(self, x: dict[str, Any]) -> str:
        return {"h": self.t(f"Umidità {x['v']}%", f"Humidity {x['v']}%"), "mf": self.t(f"Rischio muffa {x['v']}% vicino alla parete", f"Mould risk {x['v']}% near the wall"),
                "co2": f"CO₂ {x['v']} ppm", "pm": self.t(f"Polveri PM2.5 {x['v']} µg/m³", f"PM2.5 dust {x['v']} µg/m³")}[x["k"]]

    def minuti(self, n: int) -> str:
        return self.t("1 minuto" if n == 1 else f"{n} minuti", "1 minute" if n == 1 else f"{n} minutes")

    def _confronto(self, x: dict[str, Any], dopo: dict[str, Any]) -> str:
        """«Umidità da 71% a 58%, CO₂ da 1500 a 820 ppm» (solo quello che si è misurato)"""
        K = list(dict.fromkeys("h" if y["k"] == "mf" else y["k"] for y in x["motivi"])) or ["h", "co2"]
        out = []
        for k in K:
            z = next((z for z in x["mis"] if (x["prima"].get(z) or {}).get(k) is not None and (dopo.get(z) or {}).get(k) is not None), None)
            if z is None:
                continue
            p, d = _i(x["prima"][z][k]), _i(dopo[z][k])
            n, u = {"h": (self.t("umidità", "humidity"), "%"), "co2": ("CO₂", " ppm"), "pm": ("PM2.5", " µg/m³")}[k]
            out.append(self.t(f"{n} da {p} a {d}{u}", f"{n} from {p} to {d}{u}"))
        s = ", ".join(out)
        return s[:1].upper() + s[1:]

    def testo(self, c: dict[str, Any], x: dict[str, Any]) -> dict[str, str]:
        s, t = x["s"], self.t
        R = self.nome(c, s["stanza"])
        passante = s["tipo"] == "passante"
        if x["k"] == "proposta":
            m = self._motivo(s["motivi"][0])
            asciutto = s["motivi"][0]["k"] in ("h", "mf")
            f = [self.nome_fin(w) for w in s["fin"]]
            perche = m + (t(", fuori l'aria è più asciutta", ", the air outside is drier") if asciutto else "") + ". "
            if passante:
                cosa = t(f"{R} non ha finestre: apri «{f[0]}» e «{f[1]}» per circa {self.minuti(s['min'])}, con le porte interne aperte.",
                         f"{R} has no windows: open «{f[0]}» and «{f[1]}» for about {self.minuti(s['min'])}, with the inside doors open.")
            else:
                nomi = " / ".join(f"«{y}»" for y in f[:3])
                cosa = t(f"Apri {nomi} per circa {self.minuti(s['min'])}.", f"Open {nomi} for about {self.minuti(s['min'])}.")
            return {"titolo": "🪟 " + t("Cambia l'aria: ", "Air the room: ") + R, "testo": perche + cosa + " " + t("Ti avviso io quando chiudere.", "I'll tell you when to close.")}
        if x["k"] == "clima":
            st = self.hass.states.get(x["clima"])
            n = (st.attributes.get("friendly_name") if st else None) or x["clima"]
            f = self.nome_fin(s["aperte"][0])
            return {"titolo": "🌡️ " + t("Clima acceso con la finestra aperta", "Climate on with the window open"),
                    "testo": t(f"«{n}» sta lavorando e «{f}» è aperta: spegnilo finché cambi l'aria.", f"«{n}» is running and «{f}» is open: turn it off while you air the room.")}
        if x["k"] in ("chiudi", "prom"):
            due = len(s["aperte"]) > 1
            f = t(" e ", " and ").join(f"«{self.nome_fin(w)}»" for w in s["aperte"][:4])
            if x["k"] == "prom":
                return {"titolo": "🪟 " + (t("Finestre ancora aperte", "Windows still open") if due else t("Finestra ancora aperta", "Window still open")) + ": " + R,
                        "testo": t(f"{f}: {'aperte' if due else 'aperta'} da {self.minuti(x['min'])}. Puoi chiudere.", f"{f}: open for {self.minuti(x['min'])}. You can close.")}
            conf = self._confronto(s, x["ora"])
            perche = {"cambiata": t("L'aria è cambiata.", "The air has changed.") + (f" {conf}." if conf else ""),
                      "stima": t("È passato il tempo stimato.", "The estimated time is up."),
                      "massimo": t("È il tempo massimo che hai scelto.", "It's the maximum time you chose.") + (f" {conf}." if conf else ""),
                      "freddo": t("La stanza si sta raffreddando troppo.", "The room is getting too cold."),
                      "piove": t("Ha cominciato a piovere.", "It has started to rain.")}[x["perche"]]
            return {"titolo": "🪟 " + (t("Chiudi le finestre", "Close the windows") if due else t("Chiudi la finestra", "Close the window")) + ": " + R,
                    "testo": t(f"{f}: {'aperte' if due else 'aperta'} da {self.minuti(x['min'])}. ", f"{f}: open for {self.minuti(x['min'])}. ") + perche}
        conf = self._confronto(s, s["c30"]["v"])
        if s["giudizio"] == "meglio":
            return {"titolo": "✅ " + t("Aria cambiata: ", "Air changed: ") + R, "testo": (conf + ". " if conf else "") + t("Ricambio riuscito.", "Airing worked.")}
        if s["giudizio"] == "fermo":
            return {"titolo": "🪟 " + t("Ricambio finito: ", "Airing done: ") + R, "testo": t("Il sensore non ha mandato valori nuovi: non so dirti com'è andata.", "The sensor sent no new readings: I can't tell how it went.")}
        return {"titolo": "🪟 " + t("È cambiato poco: ", "Little change: ") + R, "testo": (conf + ". " if conf else "") + (
            t("Controlla che le porte interne fossero aperte.", "Check that the inside doors were open.") if passante
            else t("La prossima volta spalanca la finestra o tienila aperta un po' di più.", "Next time open the window wide or keep it open a bit longer."))}

    # ---------- a chi e dove ----------
    def telefoni_ha(self, pid: str) -> list[str]:
        """i servizi notify dei telefoni con l'app di Home Assistant di quella persona (dai suoi dispositivi di posizione)"""
        st = self.hass.states.get(pid)
        reg, out = er.async_get(self.hass), []
        for tr in (st.attributes.get("device_trackers") if st else None) or []:
            nomi, e = [], reg.async_get(tr)
            if e is not None and e.platform == "mobile_app" and e.config_entry_id:
                ce = self.hass.config_entries.async_get_entry(e.config_entry_id)
                if ce is not None:
                    nomi.append(str(ce.data.get("device_name") or ce.title or ""))
            x = self.hass.states.get(tr)
            nomi += [tr.split(".", 1)[1], str(x.attributes.get("friendly_name") or "") if x else ""]
            s = next((y for y in ("mobile_app_" + slugify(n) for n in nomi if n) if self.hass.services.has_service("notify", y)), None)
            if s and s not in out:
                out.append(s)
        return out

    def persona(self, pid: str) -> dict[str, list[str]]:
        """i telefoni di una persona: { app: [id «Nduja Casa»], ha: [servizi notify] }; valgono prima quelli scelti per gli avvisi della Home"""
        N = (self.hass.data.get(DOMAIN, {}).get("layout") or {}).get("notifiche")
        N = N if isinstance(N, dict) else {}
        st = self.hass.states.get(pid)
        app = an.destinatari(self.hass, [pid], []) if st is not None else []
        ha = self.telefoni_ha(pid)
        sa, sh = [i for i in app if i in (N.get("app") or [])], [s for s in ha if s in (N.get("servizi") or [])]
        if sa or sh:
            app, ha = sa, sh
        elif app:
            ha = []   # due app sullo stesso telefono: un avviso solo
        return {"app": app, "ha": ha}

    def telegram(self) -> list[dict[str, Any]]:
        """dove può arrivare un messaggio Telegram: le chat del bot (entità notify) e i vecchi servizi notify; «sicuro» se si riconosce"""
        reg, out = er.async_get(self.hass), []
        for st in self.hass.states.async_all("notify"):
            e = reg.async_get(st.entity_id)
            if (e is not None and e.platform == "telegram_bot") or "telegram" in st.entity_id:
                out.append({"id": "ent:" + st.entity_id, "nome": st.attributes.get("friendly_name") or st.entity_id, "sicuro": True})
        for n in sorted((self.hass.services.async_services().get("notify") or {})):
            if n in ("send_message", "persistent_notification", "notify") or n.startswith(("mobile_app_", "alexa_media", "nduja")):
                continue
            out.append({"id": "svc:" + n, "nome": n.replace("_", " "), "sicuro": "telegram" in n})
        out.sort(key=lambda x: not x["sicuro"])
        return out

    def destinazioni(self, c: dict[str, Any]) -> dict[str, Any]:
        app, ha, tg, vuoti = [], [], [], []
        for p in c["persone"]:
            n = 0
            if c["canale"] != "telegram":
                x = self.persona(p)
                app += x["app"]
                ha += x["ha"]
                n += len(x["app"]) + len(x["ha"])
            if c["canale"] != "app" and c["tg"].get(p):
                tg.append(c["tg"][p])
                n += 1
            if not n:
                vuoti.append(p)
        u = lambda L: list(dict.fromkeys(L))   # noqa: E731
        return {"app": u(app), "ha": u(ha), "tg": u(tg), "vuoti": vuoti}

    async def manda(self, c: dict[str, Any], v: dict[str, str]) -> dict[str, Any]:
        D, ok, err = self.destinazioni(c), 0, []
        self.mandati = [*self.mandati, v][-20:]

        async def chiama(dom: str, srv: str, dati: dict[str, Any], **kw: Any) -> Any:
            nonlocal ok
            try:
                r = await self.hass.services.async_call(dom, srv, dati, blocking=True, **kw)
            except Exception as e:   # noqa: BLE001  un canale che non va non deve fermare gli altri
                _LOGGER.warning("Ricambio d'aria: avviso non mandato con %s.%s: %s", dom, srv, e)
                err.append(f"{srv}: {str(e) or type(e).__name__}"[:160])
                return None
            if isinstance(r, dict) and "inviate" in r:
                ok += int(r["inviate"])
                err.extend(str(x)[:160] for x in (r.get("esiti") or {}).values() if x != "ok")
            else:
                ok += 1
            return r
        if D["app"]:
            await chiama(DOMAIN, "notifica_app", {"titolo": v["titolo"], "testo": v["testo"], "telefoni": D["app"], "pagina": "aria", "tipo": "ricambio"}, return_response=True)
        for s in D["ha"]:
            if self.hass.services.has_service("notify", s):
                await chiama("notify", s, {"title": v["titolo"], "message": v["testo"], "data": {"tag": "nduja_ricambio", "group": "nduja_ricambio"}})
        # Telegram legge *, _, ` e [ come formattazione: un nome di finestra con «_» farebbe rifiutare il messaggio
        pulito = {k: re.sub(r"[*_`\[\]]", " ", x) for k, x in v.items()}
        for d in D["tg"]:
            if d.startswith("ent:notify.") and self.hass.states.get(d[4:]) is not None:
                await chiama("notify", "send_message", {"entity_id": d[4:], "title": pulito["titolo"], "message": pulito["testo"]})
            elif d.startswith("svc:") and self.hass.services.has_service("notify", d[4:]):
                await chiama("notify", d[4:], {"title": pulito["titolo"], "message": pulito["testo"]})
            else:
                err.append(self.t("la chat Telegram scelta non c'è più", "the chosen Telegram chat is gone"))
        return {"mandati": ok, "errori": err, "vuoti": D["vuoti"]}

    # ---------- per la plancia ----------
    def stato(self, admin: bool) -> dict[str, Any]:
        """com'è messa ogni stanza e perché adesso non propongo; con admin anche dove arriverebbero gli avvisi"""
        c, out = scelte(self.hass), {"on": False, "stanze": [], "perche": ""}
        if c:
            sg, F, ora = soglie(self.hass), self.fuori(c), self.ora()
            out.update({"on": True, "perche": self.blocco_generale(c, sg, F, ora), "fuori": {k: F[k] if k == "fonte" or F[k] is None else round(F[k], 1) for k in ("t", "h", "ah", "fonte")},
                        "stanze": [{k: r[k] for k in ("a", "n", "tipo", "fin", "min", "perche")} | {"motivi": [{"k": x["k"], "v": x["v"]} for x in r["motivi"]]}
                                   for r in self.valuta(c, sg, F, ora)], "n": int(self.d.get("n") or 0), "max": int(c["giorno"])})
        if admin:
            tel = an.telefoni(self.hass)
            out["persone"] = {s.entity_id: {"app": [str(tel[i].get("nome") or "iPhone") for i in p["app"] if i in tel], "ha": p["ha"]}
                              for s in self.hass.states.async_all("person") for p in [self.persona(s.entity_id)]}
            out["telegram"] = self.telegram()
        return out

    # ---------- avvio ----------
    @callback
    def rifai(self) -> None:
        """scelte cambiate: rifà l'ascolto delle finestre. Quelle nuove partono dallo stato di adesso (non contano come «appena aperte»)"""
        c = scelte(self.hass)
        fin = tuple(sorted(self.dove(c))) if c else ()
        if fin != self.seguiti or (fin and self.ascolto is None):
            if self.ascolto:
                self.ascolto()
                self.ascolto = None
            self.seguiti = fin
            self.noti = {w: s for w, s in self.noti.items() if w in fin}
            for w in fin:
                st = self.hass.states.get(w)
                if w not in self.noti and st is not None and st.state in ("on", "off"):
                    self.noti[w] = st.state
            if fin:
                self.ascolto = async_track_state_change_event(self.hass, fin, self._evento)
        if not c and (self.d.get("corso") or self.d.get("proposta")):   # spento a metà: niente resta «in corso»
            self.d.update({"corso": [], "proposta": None})
            self.hass.async_create_task(self.scrivi(self.hass, SEZ, json.loads(json.dumps(self.d))))

    @callback
    def _evento(self, ev: Event) -> None:
        a = ev.data.get("new_state")
        if a is not None and a.state in ("on", "off") and self.noti.get(a.entity_id) != a.state:
            self.hass.async_create_task(self._giro_sicuro())

    async def _giro_sicuro(self, *_: Any) -> None:
        try:
            await self.giro()
        except Exception:   # noqa: BLE001
            _LOGGER.exception("Ricambio d'aria: giro non riuscito")

    @callback
    def avvia(self) -> None:
        """Home Assistant è partito: riprendo da dove ero rimasto"""
        self.avvio = self.ora()
        self.d = sano(self.leggi(self.hass, SEZ).get("dati"))
        for s in self.d["corso"]:   # aperte prima del riavvio: se nel frattempo si sono chiuse lo vedo al primo giro
            for w in s["aperte"]:
                self.noti[w] = "on"
        self.rifai()
        if self.tic is None:
            self.tic = async_track_time_interval(self.hass, self._giro_sicuro, timedelta(minutes=1))

    @callback
    def ferma(self) -> None:
        for f in (self.ascolto, self.tic):
            if f:
                f()
        self.ascolto = self.tic = None
        for a in self.annulla:
            try:
                a()
            except ValueError:
                pass   # l'ascolto «una volta sola» è già scattato


def fresco(q: float, dal: float, avvio: float | None, ora: float) -> bool:
    """un valore arrivato dopo l'apertura (e dopo il riavvio), e non da troppo"""
    return q >= dal + 30 and q >= (avvio or 0) and ora - q <= FRESCO_S


def unisci(avvisi: list[dict[str, Any]], r: Ricambio) -> list[dict[str, str]]:
    """i testi da mandare; più finestre da chiudere nello stesso momento = un avviso solo"""
    c = scelte(r.hass)
    if not c:
        return []
    out = [r.testo(c, x) for x in avvisi if x["k"] not in ("chiudi", "prom")]
    for k in ("chiudi", "prom"):
        L = [x for x in avvisi if x["k"] == k]
        T = [r.testo(c, x) for x in L]
        if len(T) > 1:
            nomi = ", ".join(r.nome(c, x["s"]["stanza"]) for x in L)
            T = [{"titolo": "🪟 " + (r.t("Chiudi le finestre: ", "Close the windows: ") if k == "chiudi" else r.t("Finestre ancora aperte: ", "Windows still open: ")) + nomi,
                  "testo": "\n".join(x["testo"] for x in T)}]
        out += T
    return out


def sano(d: Any) -> dict[str, Any]:
    """lo stato salvato, solo se ha la forma giusta (la sezione la può scrivere chiunque abbia accesso alla plancia)"""
    d = d if isinstance(d, dict) else {}
    num = lambda *v: all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v)   # noqa: E731

    def motivi(v: Any) -> bool:
        return isinstance(v, list) and all(isinstance(m, dict) and m.get("k") in ("h", "mf", "co2", "pm") and num(m.get("v")) for m in v)

    def comune(s: Any) -> bool:
        return (isinstance(s, dict) and s.get("tipo") in ("stanza", "passante") and isinstance(s.get("stanza"), str) and motivi(s.get("motivi"))
                and all(isinstance(s.get(k), list) and all(isinstance(x, str) for x in s[k]) for k in ("stanze", "fin")))

    def misure(s: dict[str, Any]) -> bool:
        return (isinstance(s.get("mis"), list) and isinstance(s.get("prima"), dict)
                and all(isinstance(x, dict) and all(v is None or num(v) for v in x.values()) for x in s["prima"].values())
                and isinstance(s.get("fuori"), dict) and {"t", "ah"} <= set(s["fuori"]) and num(s.get("apertura")))
    corso = [s for s in d.get("corso") or [] if comune(s) and misure(s) and isinstance(s.get("aperte"), list) and num(s.get("inizio"), s.get("min"), s.get("quota"))
             and {"chiudi", "prom", "clima", "piove", "doppia", "prop", "id"} <= set(s) and (s["chiudi"] is None or (isinstance(s["chiudi"], dict) and num(s["chiudi"].get("q"))))] \
        if isinstance(d.get("corso"), list) else []
    P = d.get("proposta")
    P = P if comune(P) and P["motivi"] and num(P.get("fino"), P.get("min"), P.get("q")) else None
    es = {a: x for a, x in d["esiti"].items() if comune(x) and misure(x) and num(x.get("fine")) and {"c15", "c30", "giudizio"} <= set(x)} if isinstance(d.get("esiti"), dict) else {}
    ult = {a: q for a, q in d["ultimi"].items() if num(q)} if isinstance(d.get("ultimi"), dict) else {}
    return {"giorno": str(d.get("giorno") or ""), "n": int(d["n"]) if num(d.get("n")) else 0, "proposta": P, "corso": corso, "esiti": es, "ultimi": ult}


# ---------------- comandi della plancia ----------------
def _r(hass: HomeAssistant) -> Ricambio | None:
    return hass.data.get(DOMAIN, {}).get("ricambio")


def _pronto(hass: HomeAssistant, connection, msg) -> Ricambio | None:
    r = _r(hass)
    if r is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
    return r


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/ricambio_stato"})
@callback
def ws_ricambio_stato(hass: HomeAssistant, connection, msg) -> None:
    """Le stanze e il perché; gli amministratori anche persone e chat di Telegram."""
    r = _pronto(hass, connection, msg)
    if r:
        connection.send_result(msg["id"], r.stato(connection.user.is_admin))


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/ricambio_azione", vol.Required("azione"): vol.In(["controlla", "ignora", "lascia"]),
                                  vol.Optional("id"): vol.All(str, vol.Length(max=16))})
@websocket_api.async_response
async def ws_ricambio_azione(hass: HomeAssistant, connection, msg) -> None:
    """Chiunque usi la plancia: controlla adesso, ignora la proposta, smetti di seguire una finestra aperta."""
    r = _pronto(hass, connection, msg)
    if not r:
        return
    if msg["azione"] == "controlla":
        await r.giro(forza=True)
    else:
        async with r.blocco:
            if msg["azione"] == "ignora" and (r.d.get("proposta") or {}).get("id") == msg.get("id"):
                r.d["proposta"] = None
            elif msg["azione"] == "lascia":
                r.d["corso"] = [s for s in r.d.get("corso") or [] if s["id"] != msg.get("id")]
            await r.scrivi(hass, SEZ, json.loads(json.dumps(r.d)))
    connection.send_result(msg["id"], r.stato(connection.user.is_admin))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/ricambio_prova"})
@websocket_api.async_response
async def ws_ricambio_prova(hass: HomeAssistant, connection, msg) -> None:
    """«Manda una prova» alle persone e sui canali scelti."""
    r = _pronto(hass, connection, msg)
    if not r:
        return
    c = scelte(hass)
    if not c:
        connection.send_error(msg["id"], "off", "ricambio d'aria spento")
        return
    connection.send_result(msg["id"], await r.manda(c, {"titolo": "🪟 " + r.t("Ricambio d'aria: prova", "Airing: test"),
                                                        "testo": r.t("Gli avvisi per aprire e chiudere le finestre arrivano qui.", "Alerts to open and close the windows arrive here.")}))


@callback
def async_setup_ricambio(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi, evento_layout: str) -> None:
    """Comandi e motore (una volta sola). Spento di base: senza «on» nelle scelte il giro non fa niente."""
    data = hass.data.setdefault(DOMAIN, {})
    if not data.get("ricambio_comandi"):
        data["ricambio_comandi"] = True
        for cmd in (ws_ricambio_stato, ws_ricambio_azione, ws_ricambio_prova):
            websocket_api.async_register_command(hass, cmd)
    if data.get("ricambio"):
        return
    r = data["ricambio"] = Ricambio(hass, leggi, scrivi)

    @callback
    def cambiate(_ev: Event) -> None:
        if r.avvio is not None:
            r.rifai()

    r.annulla.append(hass.bus.async_listen(evento_layout, cambiate))
    if hass.is_running:
        r.avvia()
    else:
        from homeassistant.const import EVENT_HOMEASSISTANT_STARTED

        @callback
        def avviato(_ev: Event) -> None:
            r.avvia()
        r.annulla.append(hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, avviato))


@callback
def async_remove_ricambio(hass: HomeAssistant) -> None:
    r = hass.data.get(DOMAIN, {}).pop("ricambio", None)
    if r is not None:
        r.ferma()

