"""⚡ Energia (0.8.25): la bolletta come quella vera, i mesi passati, il resoconto del mese e la bolletta letta dall'IA.

L'idea del resoconto viene da Energy Report (github.com/issu-lab/energy-report, MIT): qui c'è solo l'idea, il codice è nostro.

Le scelte stanno in LAYOUT.energy (⚙️ Contatore e bolletta della pagina Energia, solo amministratori):
  prezzo, prezzoModo ("fisso" | "sensore" | "fasce"), prezzoSensore, prezzoF {f1, f2, f3}  €/kWh dell'energia
  rete       €/kWh  rete e oneri (trasporto, oneri di sistema): si somma all'energia
  quota      €/mese quota fissa;  quotaPot  €/kW al mese × impegnata (kW, 3 se non scelta)
  accise     €/kWh; esente (bool) e esenteKwh (kWh al mese esenti, 150 se non scelto)
  iva        %      su energia, rete, quote e accise (vuoto = 0)
  altre      €/mese altre voci fuori IVA (canone TV, servizi)
  giornoBolletta 1-28, fasce {on, schema, ore, festivi}
  fonti      i sensori che usa la pagina Energia, scritti dalla plancia: {cnt: [contatori che crescono sempre],
             rst: [sensori che si azzerano], per: "giorno"|"mese"|"anno", pv: [], exp: [], parziale, fasce, prezzoHA, prezzoHAent, vende}
  resoconto  {a: ["svc:<servizio notify>" | "ent:notify.<entità>"], on: bool}
  bollette   {"AAAA-MM": {kwh, euro, stimata, mesi}} (scritte dalla plancia)

Comandi (websocket):
  nduja_dashboard/energia_mesi           qualsiasi utente: gli ultimi periodi chiusi con kWh, fasce, costo voce per voce
  nduja_dashboard/resoconto_destinatari  amministratori: i servizi e le entità notify (con quelli SMTP segnati) e se c'è Energy Report
  nduja_dashboard/resoconto_manda        amministratori: manda adesso il resoconto dell'ultimo periodo chiuso
  nduja_dashboard/bolletta_ia            amministratori: un PDF o una foto della bolletta all'IA (ai_task con «structure»):
                                          tornano SOLO prezzi, quote, potenza, giorno di inizio, kWh e totale. Il file sta nei media
                                          il tempo della domanda (media/nduja/bolletta_ia/) e si cancella subito, anche se l'IA sbaglia.
Il resoconto parte da solo alle 8:00 del giorno della bolletta (e, se Home Assistant era spento, alla prima occasione entro 3 giorni).
Gli invii fatti stanno nello store «nduja_dashboard.resoconto».
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import logging
import math
import re
import secrets
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_call_later, async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORE_RESOCONTO = f"{DOMAIN}.resoconto"
ORA_INVIO = 8
GIORNI_RECUPERO = 3
MAX_PERIODI = 13
IA_MAX = 10 * 1024 * 1024
IA_TEMPO = 150
IA_SOTTO = ("nduja", "bolletta_ia")
TIPI = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "pdf": "application/pdf"}
STAT_ID = vol.All(str, vol.Match(r"^[a-z0-9_]+[.:][a-z0-9_]+\Z"))
LISTA = vol.All([STAT_ID], vol.Length(max=24))

# ---------------------------------------------------------------- calcoli (senza Home Assistant)

ORE_IT = {"f": "333333321111111111122223", "s": "333333322222222222222223", "d": "333333333333333333333333"}
_PASQUA: dict[int, date] = {}


def pasqua(y: int) -> date:
    a, b, c = y % 19, y // 100, y % 100
    d, e, f = b // 4, b % 4, (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    return date(y, (h + l - 7 * m + 114) // 31, (h + l - 7 * m + 114) % 31 + 1)


def festivo(d: date) -> bool:
    """Festività nazionali italiane del calendario ARERA (come festivo() di energia.js)."""
    if (d.month * 100 + d.day) in (101, 106, 425, 501, 602, 815, 1101, 1208, 1225, 1226):
        return True
    p = _PASQUA.get(d.year) or _PASQUA.setdefault(d.year, pasqua(d.year))
    return d == p + timedelta(days=1)


def _cfg_fasce(cfg: dict) -> dict:
    f = cfg.get("fasce")
    return f if isinstance(f, dict) else {}


def fasce_on(cfg: dict, fonti: dict | None = None) -> bool:
    f = _cfg_fasce(cfg)
    if f.get("on") is not None:
        return bool(f.get("on"))
    return bool((fonti or {}).get("fasce"))


def _ore(cfg: dict) -> dict[str, str]:
    f = _cfg_fasce(cfg)
    o = f.get("ore") if f.get("schema") == "mio" and isinstance(f.get("ore"), dict) else ORE_IT
    ok = lambda v: isinstance(v, str) and re.fullmatch(r"[123]{24}", v) is not None
    return {k: o[k] if ok(o.get(k)) else ORE_IT[k] for k in ("f", "s", "d")}


def fascia(t: datetime, cfg: dict, ore: dict[str, str] | None = None) -> int:
    """Fascia (1, 2, 3) dell'ora che comincia in t (ora locale)."""
    o = ore or _ore(cfg)
    fest = festivo(t.date()) if (_cfg_fasce(cfg).get("schema") != "mio" or _cfg_fasce(cfg).get("festivi") is not False) else False
    riga = o["d"] if t.weekday() == 6 or fest else o["s"] if t.weekday() == 5 else o["f"]
    return int(riga[t.hour])


def num(v: Any, lo: float = 0, hi: float = 1e9) -> float | None:
    """Un numero scelto in ⚙️ (vuoto, sbagliato o fuori dai limiti = None)."""
    if v is None or v == "" or isinstance(v, bool):
        return None
    try:
        x = float(str(v).replace(",", "."))
    except ValueError:
        return None
    return x if math.isfinite(x) and lo <= x <= hi else None


def impegnata(cfg: dict) -> float:
    v = num(cfg.get("impegnata"))
    return v if v and 0 < v < 1000 else 3.0


def prezzi_f(cfg: dict) -> dict[int, float | None]:
    p = cfg.get("prezzoF") if isinstance(cfg.get("prezzoF"), dict) else {}
    return {i: num(p.get(f"f{i}")) for i in (1, 2, 3)}


def prezzo_modo(cfg: dict, fonti: dict | None, sensore_ok: bool) -> str:
    """Come prezzoModo() di energia.js: «fasce», «sensore» o «fisso»."""
    pf = prezzi_f(cfg)
    con_fasce = fasce_on(cfg, fonti) and all(pf[i] is not None for i in (1, 2, 3))
    m = cfg.get("prezzoModo")
    if m == "fasce" and con_fasce:
        return "fasce"
    if m == "sensore" and sensore_ok:
        return "sensore"
    if m == "fisso":
        return "fisso"
    return "fasce" if con_fasce else "fisso"


def prezzo_fisso(cfg: dict, fonti: dict | None) -> float | None:
    """€/kWh fisso: quello scelto in ⚙️, altrimenti quello della configurazione Energia (fonti.prezzoHA)."""
    v = num(cfg.get("prezzo"))
    return v if v is not None else num((fonti or {}).get("prezzoHA"))


def voci(cfg: dict) -> dict[str, float]:
    """Le voci della bolletta oltre all'energia (0 se non scelte)."""
    return {
        "rete": num(cfg.get("rete"), 0, 10) or 0.0,
        "quota": num(cfg.get("quota"), 0, 10000) or 0.0,
        "quotaPot": num(cfg.get("quotaPot"), 0, 1000) or 0.0,
        "accise": num(cfg.get("accise"), 0, 10) or 0.0,
        "esente": (num(cfg.get("esenteKwh"), 0, 10000) if num(cfg.get("esenteKwh"), 0, 10000) is not None else 150.0) if cfg.get("esente") else 0.0,
        "iva": num(cfg.get("iva"), 0, 100) or 0.0,
        "altre": num(cfg.get("altre"), 0, 10000) or 0.0,
    }


def costo(cfg: dict, kwh: float, prezzo: float | None, mesi: float = 1.0, F: dict[int, float] | None = None,
          pf: dict[int, float | None] | None = None) -> dict[str, float] | None:
    """La bolletta di un periodo voce per voce (stessa formula di costoBolletta() in energia.js).
    prezzo = €/kWh unico; con le fasce (F = kWh per fascia, pf = €/kWh per fascia) l'energia è per fascia,
    riportata ai kWh totali se le ore non tornano. mesi = quanti mesi di quote fisse. None se manca il prezzo dell'energia."""
    kwh = max(0.0, kwh or 0.0)
    if F and pf and all(pf.get(i) is not None for i in (1, 2, 3)):
        tf = sum(max(0.0, F.get(i, 0.0)) for i in (1, 2, 3))
        if tf > 0:
            energia = sum(max(0.0, F.get(i, 0.0)) * pf[i] for i in (1, 2, 3)) * (kwh / tf)
        else:
            energia = kwh * (pf[1] + pf[2] + pf[3]) / 3
    elif prezzo is not None:
        energia = kwh * prezzo
    else:
        return None
    V = voci(cfg)
    rete = kwh * V["rete"]
    q_fissa = V["quota"] * mesi
    q_pot = V["quotaPot"] * impegnata(cfg) * mesi if V["quotaPot"] else 0.0
    accise = max(0.0, kwh - V["esente"] * mesi) * V["accise"]
    imponibile = energia + rete + q_fissa + q_pot + accise
    iva = imponibile * V["iva"] / 100
    altre = V["altre"] * mesi
    tot = imponibile + iva + altre
    return {"energia": energia, "rete": rete, "quota": q_fissa, "quotaPot": q_pot, "accise": accise, "iva": iva, "altre": altre,
            "totale": tot, "kwh": kwh, "medio": tot / kwh if kwh > 0 else None}


def prezzo_variabile(cfg: dict, prezzo: float | None) -> float | None:
    """€/kWh di un kWh in più (o in meno): energia, rete e accise, con l'IVA. Per il risparmio del fotovoltaico."""
    if prezzo is None:
        return None
    V = voci(cfg)
    return (prezzo + V["rete"] + V["accise"]) * (1 + V["iva"] / 100)


def giorno_bolletta(cfg: dict) -> int:
    v = num(cfg.get("giornoBolletta"), 1, 28)
    return int(round(v)) if v else 1


def _inizio(y: int, m: int, g: int, tz) -> datetime:
    while m < 1:
        y, m = y - 1, m + 12
    while m > 12:
        y, m = y + 1, m - 12
    return datetime(y, m, g, tzinfo=tz)


def periodi_chiusi(ora: datetime, g: int, n: int) -> list[tuple[datetime, datetime]]:
    """Gli ultimi n periodi di fatturazione già chiusi, dal più recente: [(inizio, fine)] in ora locale (fine esclusa)."""
    tz = ora.tzinfo
    a = _inizio(ora.year, ora.month, g, tz)
    if a > ora:
        a = _inizio(ora.year, ora.month - 1, g, tz)
    out = []
    for i in range(1, n + 1):
        out.append((_inizio(a.year, a.month - i, g, tz), _inizio(a.year, a.month - i + 1, g, tz)))
    return out


def _inizio_per(per: str | None, t: datetime) -> datetime:
    d = t.replace(hour=0, minute=0, second=0, microsecond=0)
    if per != "giorno":
        d = d.replace(day=1)
    if per == "anno":
        d = d.replace(month=1)
    return d


def incrementi(righe: list[tuple[float, float | None]], per: str | None, tz) -> dict[float, float]:
    """Dai valori a fine ora di un sensore che si azzera ai kWh di ogni ora (come incrementi() di energia.js):
    la differenza con l'ora prima; se è sceso è ripartito da 0 e il valore stesso è il consumo."""
    out: dict[float, float] = {}
    prima = None
    x_prima = None
    for x, s in sorted(righe):
        if s is None or (isinstance(s, float) and math.isnan(s)):
            prima = None
            continue
        vicino = x_prima is not None and abs(x_prima + 3600 - x) < 1
        if vicino:
            v = s - prima if s >= prima - 1e-6 else s
        else:
            t = datetime.fromtimestamp(x, tz)
            v = s if _inizio_per(per, t) == t else None
        if v is not None:
            out[x] = out.get(x, 0.0) + max(0.0, v)
        prima, x_prima = s, x
    return out


def ore_da_righe(rows: dict[str, list[dict]], fonti: dict, cfg: dict, tz) -> dict[float, float]:
    """kWh di ogni ora (inizio dell'ora in secondi) dalla somma dei contatori e dei sensori che si azzerano.
    Un salto impossibile (più di 3 volte la potenza impegnata in un'ora, almeno 10 kWh) è un errore del sensore e non conta."""
    cap = max(10.0, impegnata(cfg) * 3)
    ore: dict[float, float] = {}
    for sid in fonti.get("cnt") or []:
        for r in rows.get(sid) or []:
            v = r.get("change")
            if v is None:
                continue
            v = max(0.0, float(v))
            if v > cap:
                continue
            x = float(r["start"])
            ore[x] = ore.get(x, 0.0) + v
    for sid in fonti.get("rst") or []:
        L = [(float(r["start"]), r.get("state") if r.get("state") is not None else r.get("max")) for r in rows.get(sid) or []]
        for x, v in incrementi(L, fonti.get("per") or "giorno", tz).items():
            ore[x] = ore.get(x, 0.0) + v
    return ore


def somma_ore(ore: dict[float, float], a: datetime, b: datetime, cfg: dict | None = None) -> tuple[float, dict[int, float] | None, int]:
    """kWh tra a e b (fine esclusa), kWh per fascia (se cfg) e quante ore hanno un dato."""
    x0, x1 = a.timestamp(), b.timestamp()
    tot, n = 0.0, 0
    F = {1: 0.0, 2: 0.0, 3: 0.0} if cfg is not None else None
    o = _ore(cfg) if cfg is not None else None
    tz = a.tzinfo
    for x, v in ore.items():
        if x0 <= x < x1:
            tot += v
            n += 1
            if F is not None:
                F[fascia(datetime.fromtimestamp(x, tz), cfg, o)] += v
    return tot, F, n


def chiave_mese(a: datetime) -> str:
    return f"{a.year:04d}-{a.month:02d}"


# ---------------------------------------------------------------- testi

MESI = {"it": ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
        "en": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]}
SIMBOLI = {"EUR": "€", "USD": "$", "GBP": "£", "CHF": "CHF", "JPY": "¥"}


def fmt_num(v: float, dec: int, lingua: str) -> str:
    s = f"{v:,.{dec}f}"
    return s.replace(",", " ").replace(".", ",").replace(" ", ".") if lingua == "it" else s


def fmt_euro(v: float | None, lingua: str, valuta: str = "EUR") -> str:
    if v is None:
        return "—"
    s = SIMBOLI.get(valuta, valuta)
    return f"{fmt_num(v, 2, lingua)} {s}" if lingua == "it" else f"{s}{fmt_num(v, 2, lingua)}"


def fmt_kwh(v: float | None, lingua: str) -> str:
    return "—" if v is None else f"{fmt_num(v, 0 if v >= 100 else 1, lingua)} kWh"


def nome_periodo(a: datetime, b: datetime, lingua: str) -> str:
    """«novembre 2026» se il periodo è un mese intero, altrimenti «15 ottobre – 14 novembre 2026»."""
    M = MESI[lingua]
    if a.day == 1:
        return f"{M[a.month - 1]} {a.year}"
    f = b - timedelta(days=1)
    return f"{a.day} {M[a.month - 1]} – {f.day} {M[f.month - 1]} {f.year}"


def pct(v: float, p: float | None) -> str | None:
    if p is None or p < 0.5:
        return None
    r = round((v - p) / p * 100)
    return f"+{r}%" if r > 0 else f"−{abs(r)}%" if r < 0 else "±0%"


def testo_resoconto(R: dict, lingua: str, valuta: str) -> tuple[str, str, str]:
    """(titolo, testo semplice, html) del resoconto di un periodo. R = riepilogo() del periodo."""
    it = lingua == "it"
    E = lambda v: fmt_euro(v, lingua, valuta)
    K = lambda v: fmt_kwh(v, lingua)
    EK = lambda v: (f"{fmt_num(v, 3, lingua)} {SIMBOLI.get(valuta, valuta)}/kWh" if it else f"{SIMBOLI.get(valuta, valuta)}{fmt_num(v, 3, lingua)}/kWh")
    tit = ("⚡ Energia di " if it else "⚡ Energy for ") + R["nome"] if R["mese_intero"] else ("⚡ Energia: " if it else "⚡ Energy: ") + R["nome"]
    righe: list[str] = []
    tab: list[tuple[str, str]] = []
    c = R.get("costo")
    if c:
        righe.append((f"Consumo {K(R['kwh'])} · {E(c['totale'])}" if it else f"Used {K(R['kwh'])} · {E(c['totale'])}")
                     + (f" ({EK(c['medio'])})" if c.get("medio") else ""))
        tab += [("Consumo" if it else "Used", K(R["kwh"])), ("Costo stimato" if it else "Estimated cost", E(c["totale"]))]
        if c.get("medio"):
            tab.append(("Prezzo medio" if it else "Average price", EK(c["medio"])))
    else:
        righe.append((f"Consumo {K(R['kwh'])}" if it else f"Used {K(R['kwh'])}"))
        tab.append(("Consumo" if it else "Used", K(R["kwh"])))
    for k, nome in (("prima", "rispetto a " if it else "vs "), ("anno", "rispetto a " if it else "vs ")):
        P = R.get(k)
        if P and P.get("kwh") is not None:
            d = pct(R["kwh"], P["kwh"])
            if d:
                extra = f" · {E(P['costo']['totale'])}" if P.get("costo") else ""
                righe.append(f"{d} {nome}{P['nome']} ({K(P['kwh'])}{extra})")
                tab.append(((("Rispetto a " if it else "Vs ") + P["nome"]), f"{d} ({K(P['kwh'])}{extra})"))
    F = R.get("F")
    if F and R["kwh"] > 0:
        parti = [f"F{i} {fmt_num(F[i], 0, lingua)} kWh ({round(F[i] / R['kwh'] * 100)}%)" for i in (1, 2, 3)]
        righe.append(("Fasce: " if it else "Bands: ") + " · ".join(parti))
        tab.append(("Fasce" if it else "Bands", " · ".join(parti)))
    S = R.get("sole")
    if S:
        p = [("☀️ Prodotta " if it else "☀️ Produced ") + K(S["pv"])]
        if S.get("auto") is not None:
            p.append(("autoconsumata " if it else "self-used ") + K(S["auto"]))
        if S.get("exp") is not None:
            p.append(("immessa " if it else "exported ") + K(S["exp"]))
        if S.get("risparmio") is not None:
            p.append(("risparmio " if it else "saved ") + E(S["risparmio"]))
        if S.get("ricavo"):
            p.append(("ricavo immissione " if it else "export earnings ") + E(S["ricavo"]))
        righe.append(" · ".join(p))
        tab.append(("Fotovoltaico" if it else "Solar", " · ".join(p)[3:]))
    if R.get("parziale"):
        righe.append("🧺 Solo gli elettrodomestici misurati, non tutta la casa." if it else "🧺 Only the metered appliances, not the whole house.")
    if R.get("copertura", 1) < 0.95:
        righe.append("⚠️ Mancano dei dati in questo periodo: i numeri sono più bassi del vero." if it else "⚠️ Some data is missing in this period: the figures are lower than real.")
    testo = "\n".join(righe)
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    html = (f'<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#222">'
            f'<h2 style="font-size:18px;margin:0 0 10px">{esc(tit)}</h2><table style="border-collapse:collapse">'
            + "".join(f'<tr><td style="padding:4px 14px 4px 0;color:#666">{esc(a)}</td><td style="padding:4px 0"><b>{esc(b)}</b></td></tr>' for a, b in tab)
            + "</table>"
            + "".join(f'<p style="margin:8px 0 0;color:#666">{esc(r)}</p>' for r in righe if r.startswith(("🧺", "⚠️")))
            + f'<p style="margin:14px 0 0;color:#999;font-size:12px">{"Stima di" if it else "Estimate by"} \'Nduja Dashboard</p></div>')
    return tit, testo, html


# ---------------------------------------------------------------- Home Assistant: statistiche

def _lingua(hass: HomeAssistant) -> str:
    return "it" if str(hass.config.language or "").lower().startswith("it") else "en"


def _layout_energy(hass: HomeAssistant) -> dict:
    e = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("energy")
    return e if isinstance(e, dict) else {}


async def _righe(hass: HomeAssistant, ids: set[str], start: datetime, end: datetime, tipi: set[str]) -> dict[str, list[dict]]:
    if not ids:
        return {}
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.statistics import statistics_during_period
    return await get_instance(hass).async_add_executor_job(
        statistics_during_period, hass, dt_util.as_utc(start), dt_util.as_utc(end), ids, "hour", {"energy": "kWh"}, tipi)


async def _media(hass: HomeAssistant, sid: str, a: datetime, b: datetime) -> float | None:
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.statistics import statistic_during_period
    try:
        r = await get_instance(hass).async_add_executor_job(statistic_during_period, hass, dt_util.as_utc(a), dt_util.as_utc(b), sid, {"mean"}, None)
    except Exception:  # noqa: BLE001 - un sensore senza statistiche non deve fermare il resto
        return None
    return num((r or {}).get("mean"))


async def periodi(hass: HomeAssistant, fonti: dict, n: int, ora: datetime | None = None, cfg: dict | None = None) -> list[dict]:
    """Gli ultimi n periodi chiusi, dal più recente: kWh, fasce, sole, prezzo e costo voce per voce."""
    cfg = cfg if cfg is not None else _layout_energy(hass)
    tz = dt_util.get_default_time_zone()
    ora = dt_util.as_local(ora or dt_util.now()).astimezone(tz)
    P = periodi_chiusi(ora, giorno_bolletta(cfg), n)
    if not P:
        return []
    a0, b0 = P[-1][0] - timedelta(hours=1), P[0][1]
    cnt = set(fonti.get("cnt") or []) | set(fonti.get("pv") or []) | set(fonti.get("exp") or [])
    rows = await _righe(hass, cnt, a0, b0, {"change"})
    rows.update(await _righe(hass, set(fonti.get("rst") or []), a0, b0, {"state", "max"}))
    ore = ore_da_righe(rows, fonti, cfg, tz)
    ore_pv = ore_da_righe(rows, {"cnt": fonti.get("pv") or []}, {"impegnata": 999}, tz)
    ore_exp = ore_da_righe(rows, {"cnt": fonti.get("exp") or []}, {"impegnata": 999}, tz)
    fon = fasce_on(cfg, fonti)
    sens = cfg.get("prezzoSensore") if isinstance(cfg.get("prezzoSensore"), str) else None
    modo = prezzo_modo(cfg, fonti, bool(sens and hass.states.get(sens)))
    pf = prezzi_f(cfg)
    lingua = _lingua(hass)
    out = []
    for a, b in P:
        kwh, F, n_ore = somma_ore(ore, a, b, cfg if fon else None)
        ore_tot = round((b.timestamp() - a.timestamp()) / 3600)   # con le date locali la differenza non vede il cambio dell'ora
        if modo == "sensore" and sens:
            prezzo = await _media(hass, sens, a, b)
            if prezzo is None:
                st = hass.states.get(sens)
                prezzo = num(st.state) if st else None
        elif modo == "fasce":
            prezzo = None
        else:
            prezzo = prezzo_fisso(cfg, fonti)
        c = costo(cfg, kwh, prezzo, 1.0, F if modo == "fasce" else None, pf if modo == "fasce" else None)
        if modo == "fasce" and F:
            tf = sum(F.values())
            prezzo = sum(F[i] * pf[i] for i in (1, 2, 3)) / tf if tf > 0 else (pf[1] + pf[2] + pf[3]) / 3
        v: dict[str, Any] = {"inizio": a.date().isoformat(), "fine": b.date().isoformat(), "chiave": chiave_mese(a), "nome": nome_periodo(a, b, lingua),
                             "mese_intero": a.day == 1, "kwh": round(kwh, 3), "ore": n_ore, "copertura": round(n_ore / ore_tot, 3) if ore_tot else 0,
                             "F": {i: round(F[i], 3) for i in (1, 2, 3)} if F else None, "prezzo": prezzo, "modo": modo,
                             "costo": {k: (round(x, 4) if isinstance(x, float) else x) for k, x in c.items()} if c else None,
                             "parziale": bool(fonti.get("parziale"))}
        if fonti.get("pv"):
            pv, _, npv = somma_ore(ore_pv, a, b)
            ex, _, _ = somma_ore(ore_exp, a, b) if fonti.get("exp") else (None, None, 0)
            if npv:
                pvar = prezzo_variabile(cfg, prezzo)
                auto = max(0.0, pv - (ex or 0.0)) if ex is not None else None
                vende = num(cfg.get("prezzoVendita")) if num(cfg.get("prezzoVendita")) is not None else num(fonti.get("vende"))
                v["sole"] = {"pv": round(pv, 3), "exp": round(ex, 3) if ex is not None else None, "auto": round(auto, 3) if auto is not None else None,
                             "risparmio": round(auto * pvar, 2) if auto is not None and pvar is not None else None,
                             "ricavo": round(ex * vende, 2) if ex and vende is not None else None}
        out.append(v)
    return out


async def riepilogo(hass: HomeAssistant, fonti: dict, ora: datetime | None = None) -> dict | None:
    """Il periodo appena chiuso con il confronto col periodo prima e con lo stesso dell'anno scorso."""
    L = await periodi(hass, fonti, MAX_PERIODI, ora)
    if not L or not L[0]["ore"]:
        return None
    R = dict(L[0])
    ok = lambda p: p if p and p["copertura"] >= 0.9 else None
    R["prima"] = ok(L[1] if len(L) > 1 else None)
    R["anno"] = ok(L[12] if len(L) > 12 else None)
    return R


# ---------------------------------------------------------------- resoconto

def _smtp(hass: HomeAssistant) -> set[str]:
    """I servizi notify dell'integrazione SMTP (le mail)."""
    try:
        from homeassistant.components.notify.legacy import NOTIFY_SERVICES
    except ImportError:
        return set()
    out = set()
    for s in (hass.data.get(NOTIFY_SERVICES) or {}).get("smtp", []):
        n = getattr(s, "_service_name", None)
        if n:
            out.add(n)
        for t in (getattr(s, "registered_targets", None) or {}):
            out.add(t)
    return out


def energy_report(hass: HomeAssistant) -> bool:
    return bool(hass.config_entries.async_entries("energy_report"))


def destinatari(hass: HomeAssistant) -> list[dict]:
    smtp = _smtp(hass)
    out = []
    for nome in sorted((hass.services.async_services().get("notify") or {}).keys()):
        if nome in ("send_message", "persistent_notification"):
            continue
        out.append({"id": f"svc:{nome}", "nome": nome, "smtp": nome in smtp, "tipo": "servizio"})
    out.append({"id": "svc:persistent_notification", "nome": "persistent_notification", "smtp": False, "tipo": "ha"})
    for st in hass.states.async_all("notify"):
        out.append({"id": f"ent:{st.entity_id}", "nome": st.attributes.get("friendly_name") or st.entity_id, "smtp": False, "tipo": "entita"})
    return out


def resoconto_on(cfg: dict, hass: HomeAssistant) -> bool:
    R = cfg.get("resoconto") if isinstance(cfg.get("resoconto"), dict) else {}
    a = [x for x in R.get("a") or [] if isinstance(x, str)]
    if not a:
        return False
    if R.get("on") is not None:
        return bool(R.get("on"))
    return not energy_report(hass)


async def manda(hass: HomeAssistant, a: list[str], ora: datetime | None = None, fonti: dict | None = None) -> dict:
    """Prepara il resoconto dell'ultimo periodo chiuso e lo manda ai destinatari scelti."""
    cfg = _layout_energy(hass)
    fonti = fonti if fonti is not None else (cfg.get("fonti") if isinstance(cfg.get("fonti"), dict) else {})
    if not (fonti.get("cnt") or fonti.get("rst")):
        raise HomeAssistantError("nessun contatore: apri la pagina Energia della plancia")
    R = await riepilogo(hass, fonti, ora)
    if R is None:
        raise HomeAssistantError("nessun dato nelle statistiche per il periodo chiuso")
    lingua = _lingua(hass)
    tit, testo, html = testo_resoconto(R, lingua, str(hass.config.currency or "EUR"))
    smtp = _smtp(hass)
    inviati, errori = [], []
    for d in a:
        try:
            if d.startswith("svc:"):
                nome = d[4:]
                if not hass.services.has_service("notify", nome):
                    raise HomeAssistantError("non c'è più")
                dati: dict[str, Any] = {"title": tit, "message": testo}
                if nome in smtp:
                    dati["data"] = {"html": html}
                await hass.services.async_call("notify", nome, dati, blocking=True)
            elif d.startswith("ent:notify."):
                if hass.states.get(d[4:]) is None:
                    raise HomeAssistantError("non c'è più")
                await hass.services.async_call("notify", "send_message", {"entity_id": d[4:], "title": tit, "message": testo}, blocking=True)
            else:
                continue
            inviati.append(d)
        except (HomeAssistantError, vol.Invalid) as err:
            errori.append({"a": d, "errore": (str(err) or type(err).__name__)[:200]})
    return {"titolo": tit, "testo": testo, "periodo": R["inizio"], "inviati": inviati, "errori": errori}


async def controlla(hass: HomeAssistant, ora: datetime | None = None) -> dict | None:
    """Alle 8:00 (e all'avvio): se un periodo si è chiuso e il resoconto non è partito, lo manda. Restituisce l'esito (per le prove)."""
    data = hass.data.get(DOMAIN, {})
    cfg = _layout_energy(hass)
    if not resoconto_on(cfg, hass):
        return None
    tz = dt_util.get_default_time_zone()
    ora = dt_util.as_local(ora or dt_util.now()).astimezone(tz)
    a, b = periodi_chiusi(ora, giorno_bolletta(cfg), 1)[0]
    if not (b + timedelta(hours=ORA_INVIO) <= ora < b + timedelta(days=GIORNI_RECUPERO)):
        return None
    store: Store = data["resoconto_store"]
    stato = data.setdefault("resoconto", {"inviati": []})
    if a.date().isoformat() in stato["inviati"]:
        return None
    if data.get("resoconto_lavora"):
        return None
    data["resoconto_lavora"] = True
    try:
        r = await manda(hass, list((cfg.get("resoconto") or {}).get("a") or []), ora)
    except HomeAssistantError as err:
        _LOGGER.warning("'Nduja: resoconto dell'energia non mandato: %s", err)
        return {"errore": str(err)}
    finally:
        data["resoconto_lavora"] = False
    if r["inviati"]:
        stato["inviati"] = (stato["inviati"] + [a.date().isoformat()])[-24:]
        await store.async_save(stato)
    for e in r["errori"]:
        _LOGGER.warning("'Nduja: resoconto dell'energia non arrivato a %s: %s", e["a"], e["errore"])
    return r


# ---------------------------------------------------------------- bolletta letta dall'IA

CAMPI = {
    # chiave: (descrizione per l'IA, minimo, massimo)
    "prezzo_energia": ("Prezzo unitario della materia energia in euro per kWh, tariffa monoraria (senza perdite e dispacciamento). Vuoto se la bolletta ha solo prezzi per fascia.", 0, 2),
    "prezzo_f1": ("Prezzo dell'energia in fascia F1 in euro per kWh, se la bolletta ha prezzi per fascia.", 0, 2),
    "prezzo_f2": ("Prezzo dell'energia in fascia F2 (o F23) in euro per kWh, se la bolletta ha prezzi per fascia.", 0, 2),
    "prezzo_f3": ("Prezzo dell'energia in fascia F3 (o F23) in euro per kWh, se la bolletta ha prezzi per fascia.", 0, 2),
    "perdite_pct": ("Perdite di rete in percentuale applicate all'energia (di solito circa 10), se indicate a parte.", 0, 30),
    "dispacciamento": ("Dispacciamento in euro per kWh, se indicato a parte.", 0, 1),
    "rete_oneri": ("Somma delle quote variabili in euro per kWh per trasporto e gestione del contatore e per gli oneri di sistema (quota energia).", 0, 1),
    "quota_fissa_mese": ("Somma delle quote fisse in euro AL MESE (commercializzazione, trasporto quota fissa, oneri quota fissa). Se la bolletta copre più mesi, dividi per il numero di mesi.", 0, 500),
    "quota_potenza_kw_mese": ("Quota potenza in euro per kW AL MESE.", 0, 50),
    "potenza_impegnata_kw": ("Potenza impegnata del contratto in kW.", 0, 100),
    "accise": ("Accise (imposta erariale) in euro per kWh.", 0, 1),
    "iva_pct": ("Aliquota IVA in percentuale (per esempio 10 o 22).", 0, 30),
    "altre_mese": ("Altre voci fisse in euro al mese fuori dall'energia, come il canone TV, se ci sono.", 0, 100),
    "giorno_inizio": ("Giorno del mese in cui inizia il periodo fatturato (1-31).", 1, 31),
    "mesi_periodo": ("Quanti mesi copre la bolletta (1, 2…).", 1, 12),
    "kwh_fatturati": ("kWh totali fatturati nel periodo.", 0, 100000),
    "totale_euro": ("Totale da pagare della bolletta in euro.", 0, 100000),
}
ISTRUZIONI = (
    "Leggi la bolletta della luce allegata (PDF o foto). Estrai SOLO i prezzi, le quote, le imposte, la potenza impegnata, il periodo, "
    "i kWh fatturati e il totale, nei campi richiesti. Usa il punto come separatore decimale. Se un valore non c'è, lascia il campo vuoto: "
    "non inventare e non calcolare stime. Non riportare MAI nomi, codice fiscale, indirizzi, POD, codici cliente o altri dati personali. "
    "Nel campo inizio_periodo scrivi la data di inizio del periodo fatturato nel formato AAAA-MM-GG. "
    "Nel campo consumi_stimati metti true se i consumi del periodo sono stimati dal fornitore e non letti dal contatore."
)


def struttura() -> dict:
    s = {k: {"description": d, "selector": {"number": {"mode": "box", "step": "any"}}} for k, (d, _, _) in CAMPI.items()}
    s["inizio_periodo"] = {"description": "Data di inizio del periodo fatturato, AAAA-MM-GG.", "selector": {"text": {}}}
    s["consumi_stimati"] = {"description": "true se i consumi sono stimati dal fornitore.", "selector": {"boolean": {}}}
    return s


def pulisci(r: Any) -> dict[str, Any]:
    """Dalla risposta dell'IA tengo solo i campi previsti, con numeri nei limiti: niente altro esce da qui."""
    if not isinstance(r, dict):
        return {}
    out: dict[str, Any] = {}
    for k, (_, lo, hi) in CAMPI.items():
        v = num(r.get(k), lo, hi)
        if v is not None:
            out[k] = v
    d = r.get("inizio_periodo")
    if isinstance(d, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.strip()):
        try:
            out["inizio_periodo"] = date.fromisoformat(d.strip()).isoformat()
        except ValueError:
            pass
    if isinstance(r.get("consumi_stimati"), bool):
        out["consumi_stimati"] = r["consumi_stimati"]
    return out


def _tipo(inizio: bytes) -> str | None:
    if inizio[:3] == b"\xff\xd8\xff":
        return "jpg"
    if inizio[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if inizio[:4] == b"RIFF" and inizio[8:12] == b"WEBP":
        return "webp"
    if inizio[:5] == b"%PDF-":
        return "pdf"
    return None


def _scrivi_ia(cartella: Path, nome: str, corpo: bytes) -> Path:
    cartella.mkdir(parents=True, exist_ok=True)
    adesso = time.time()
    for f in cartella.iterdir():   # avanzi di domande interrotte (Home Assistant riavviato a metà): via dopo un'ora
        try:
            if f.is_file() and adesso - f.stat().st_mtime > 3600:
                f.unlink()
        except OSError:
            pass
    p = cartella / nome
    p.write_bytes(corpo)
    return p


def _togli(p: Path) -> None:
    try:
        p.unlink()
    except OSError:
        pass


# ---------------------------------------------------------------- comandi

FONTI = vol.Schema({
    vol.Optional("cnt", default=[]): LISTA, vol.Optional("rst", default=[]): LISTA,
    vol.Optional("per"): vol.Any(None, vol.In(["giorno", "mese", "anno"])),
    vol.Optional("pv", default=[]): LISTA, vol.Optional("exp", default=[]): LISTA,
    vol.Optional("parziale"): bool, vol.Optional("fasce"): bool,
    vol.Optional("prezzoHA"): vol.Any(None, vol.Coerce(float)), vol.Optional("prezzoHAent"): vol.Any(None, str),
    vol.Optional("vende"): vol.Any(None, vol.Coerce(float)),
}, extra=vol.REMOVE_EXTRA)


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/energia_mesi",
    vol.Required("fonti"): FONTI,
    vol.Optional("n", default=12): vol.All(int, vol.Range(min=1, max=MAX_PERIODI)),
})
@websocket_api.async_response
async def ws_energia_mesi(hass: HomeAssistant, connection, msg) -> None:
    try:
        L = await periodi(hass, msg["fonti"], msg["n"])
    except Exception as err:  # noqa: BLE001 - il recorder può mancare o essere occupato
        _LOGGER.debug("'Nduja: mesi passati non letti", exc_info=True)
        connection.send_error(msg["id"], "failed", str(err) or type(err).__name__)
        return
    connection.send_result(msg["id"], {"periodi": L})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/resoconto_destinatari"})
@callback
def ws_resoconto_destinatari(hass: HomeAssistant, connection, msg) -> None:
    st = hass.data.get(DOMAIN, {}).get("resoconto") or {}
    connection.send_result(msg["id"], {"destinatari": destinatari(hass), "energy_report": energy_report(hass),
                                       "smtp": "smtp" in hass.config.components or bool(_smtp(hass)), "inviati": list(st.get("inviati") or [])[-3:]})


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/resoconto_manda",
    vol.Required("a"): vol.All([vol.All(str, vol.Match(r"^(svc:[a-z0-9_]+|ent:notify\.[a-z0-9_]+)\Z"))], vol.Length(min=1, max=20)),
    vol.Optional("fonti"): FONTI,
})
@websocket_api.async_response
async def ws_resoconto_manda(hass: HomeAssistant, connection, msg) -> None:
    try:
        r = await manda(hass, msg["a"], None, msg.get("fonti"))
    except HomeAssistantError as err:
        connection.send_error(msg["id"], "failed", str(err))
        return
    connection.send_result(msg["id"], r)


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/bolletta_ia",
    vol.Required("entity_id"): vol.All(str, vol.Match(r"^ai_task\.[a-z0-9_]+\Z")),
    vol.Required("file"): vol.All(str, vol.Length(max=IA_MAX * 4 // 3 + 8)),
})
@websocket_api.async_response
async def ws_bolletta_ia(hass: HomeAssistant, connection, msg) -> None:
    """La bolletta all'IA: restituisce {"valori": solo i campi previsti, "tipo": "pdf" | "immagine"}."""
    from .telecamere import cartella_media

    eid = msg["entity_id"]
    if hass.states.get(eid) is None:
        connection.send_error(msg["id"], "not_found", eid)
        return
    try:
        corpo = base64.b64decode(msg["file"], validate=True)
    except (binascii.Error, ValueError):
        connection.send_error(msg["id"], "invalid_format", "file non valido")
        return
    ext = _tipo(corpo[:16])
    if not ext or len(corpo) > IA_MAX:
        connection.send_error(msg["id"], "invalid_format", "serve un PDF o una foto JPG, PNG o WebP (al massimo 10 MB)")
        return
    m = cartella_media(hass)
    if m is None:
        connection.send_error(msg["id"], "no_media", "Home Assistant non ha una cartella dei media")
        return
    chiave, media = m
    nome = f"bolletta-{secrets.token_hex(8)}.{ext}"
    try:
        percorso = await hass.async_add_executor_job(_scrivi_ia, media.joinpath(*IA_SOTTO), nome, corpo)
    except OSError as err:
        connection.send_error(msg["id"], "save_failed", str(err))
        return
    errore = None
    r: Any = None
    try:
        r = await asyncio.wait_for(hass.services.async_call("ai_task", "generate_data", {
            "task_name": "'Nduja · bolletta", "instructions": ISTRUZIONI, "entity_id": eid, "structure": struttura(),
            "attachments": [{"media_content_id": f"media-source://media_source/{chiave}/" + "/".join([*IA_SOTTO, nome]), "media_content_type": TIPI[ext]}],
        }, blocking=True, return_response=True), IA_TEMPO)
    except TimeoutError:
        errore = ("timeout", f"l'IA non ha risposto in {IA_TEMPO} s")
    except (HomeAssistantError, vol.Invalid) as err:
        errore = ("ia", str(err) or type(err).__name__)
    finally:
        await hass.async_add_executor_job(_togli, percorso)   # prima di rispondere: la bolletta non resta nei media
    if errore:
        connection.send_error(msg["id"], *errore)
        return
    connection.send_result(msg["id"], {"valori": pulisci((r or {}).get("data")), "tipo": "pdf" if ext == "pdf" else "immagine"})


async def async_setup_energia(hass: HomeAssistant) -> None:
    """Comandi, store degli invii e il controllo delle 8:00 (una volta sola)."""
    data = hass.data.setdefault(DOMAIN, {})
    if "resoconto_store" not in data:
        data["resoconto_store"] = Store(hass, 1, STORE_RESOCONTO)
        st = await data["resoconto_store"].async_load() or {}
        data["resoconto"] = {"inviati": [x for x in st.get("inviati") or [] if isinstance(x, str)]}
    if not data.get("energia_comandi"):
        data["energia_comandi"] = True
        for c in (ws_energia_mesi, ws_resoconto_destinatari, ws_resoconto_manda, ws_bolletta_ia):
            websocket_api.async_register_command(hass, c)
    if data.get("resoconto_timer"):
        return

    async def alle_otto(_ora) -> None:
        try:
            await controlla(hass)
        except Exception:  # noqa: BLE001
            _LOGGER.exception("'Nduja: controllo del resoconto dell'energia")

    data["resoconto_timer"] = async_track_time_change(hass, alle_otto, hour=ORA_INVIO, minute=0, second=5)
    data["resoconto_avvio"] = async_call_later(hass, 180, alle_otto)


async def async_remove_energia(hass: HomeAssistant) -> None:
    data = hass.data.get(DOMAIN, {})
    for k in ("resoconto_timer", "resoconto_avvio"):
        f = data.pop(k, None)
        if f:
            f()
    data.pop("resoconto", None)
    data.pop("resoconto_store", None)
    await Store(hass, 1, STORE_RESOCONTO).async_remove()
