"""Prova dei modelli (Jinja) dell'automazione «'Nduja · riassunto» (0.7.67), senza Home Assistant.

Legge l'automazione scritta da tools/mock/riassunto.mjs (/tmp/nduja-riassunto-aut.json) e ne disegna i modelli con un
ambiente simile a quello di Home Assistant (sandbox immutabile, states, state_attr, expand, now, as_timestamp,
timestamp_custom, is_number, timedelta, namespace): condizione dei 30 minuti, dati per l'IA, testo da salvare ed errore.
Gli stati sono inventati: qui conta che i modelli non abbiano errori e diano un testo sensato.
Uso: python3 tools/mock/riassunto_jinja.py [file.json]
"""
import json
import sys
from datetime import datetime, timedelta, timezone

from jinja2 import StrictUndefined, Undefined
from jinja2.sandbox import ImmutableSandboxedEnvironment

cfg = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/nduja-riassunto-aut.json"))
ADESSO = datetime.now(timezone.utc).astimezone()


class Stato:
    def __init__(self, eid, state, attrs=None):
        self.entity_id, self.state, self.attributes = eid, state, attrs or {}
        self.name = self.attributes.get("friendly_name", eid.split(".")[1].replace("_", " "))


def stato(eid):
    d = eid.split(".")[0]
    if d == "weather":
        return Stato(eid, "rainy", {"temperature": 19, "temperature_unit": "°C"})
    if d == "binary_sensor":
        return Stato(eid, "on" if "finestra" in eid or "meteoalarm" in eid else "off",
                     {"headline": "Allerta arancione per vento"} if "meteoalarm" in eid else {})
    if d == "person":
        return Stato(eid, "home" if "anna" in eid else "not_home")
    if d == "climate":
        return Stato(eid, "heat", {"current_temperature": 16.5})
    if "batt" in eid:
        return Stato(eid, "9")
    if "co2" in eid:
        return Stato(eid, "1650")
    if "prossim" in eid or "next" in eid:
        return Stato(eid, (ADESSO + timedelta(hours=5)).isoformat())
    return Stato(eid, "21.5")


def states(eid):
    return stato(eid).state


def state_attr(eid, a):
    return stato(eid).attributes.get(a)


def expand(*ids):
    out = []
    for x in ids:
        out += [stato(i) for i in (x if isinstance(x, list) else [x])]
    return out


def as_timestamp(v, default=None):
    try:
        if isinstance(v, datetime):
            return v.timestamp()
        return datetime.fromisoformat(str(v)).timestamp()
    except (ValueError, TypeError):
        if default is None:
            raise
        return default


def is_number(v):
    try:
        float(v)
        return True
    except (ValueError, TypeError):
        return False


env = ImmutableSandboxedEnvironment(undefined=Undefined)
env.globals.update(states=states, state_attr=state_attr, expand=expand, now=lambda: ADESSO, as_timestamp=as_timestamp, timedelta=timedelta)
env.filters["timestamp_custom"] = lambda ts, fmt: datetime.fromtimestamp(float(ts)).strftime(fmt)
env.filters["is_number"] = is_number
env.tests["is_number"] = is_number
_float = env.filters["float"]
env.filters["float"] = lambda v, default=0.0: _float(v, default)
errori = 0


def disegna(nome, tpl, **v):
    global errori
    try:
        r = env.from_string(tpl).render(**v)
        print(f"✓ {nome}: {r[:2000]!s}")
        return r
    except Exception as e:  # noqa: BLE001
        errori += 1
        print(f"✗ {nome}: {type(e).__name__}: {e}")
        return None


class This:
    def __init__(self, ultima):
        self.attributes = {"last_triggered": ultima}


cond = cfg["conditions"][0]["value_template"]
assert disegna("30 minuti: mai partita", cond, this=This(None)).strip() == "True"
assert disegna("30 minuti: partita 10 minuti fa", cond, this=This(ADESSO - timedelta(minutes=10))).strip() == "False"
assert disegna("30 minuti: partita 2 ore fa", cond, this=This(ADESSO - timedelta(hours=2))).strip() == "True"
assert disegna("30 minuti: data come testo", cond, this=This((ADESSO - timedelta(hours=2)).isoformat())).strip() == "True"

prev = {"weather.forecast_casa": {"forecast": [
    {"datetime": ADESSO.isoformat(), "condition": "rainy", "temperature": 20.4, "templow": 12.1, "precipitation_probability": 80},
    {"datetime": (ADESSO + timedelta(days=1)).isoformat(), "condition": "sunny", "temperature": 21, "templow": 12, "precipitation_probability": 0}]}}
imp = {"calendar.famiglia": {"events": [{"start": (ADESSO + timedelta(hours=3)).replace(microsecond=0).isoformat(), "end": "", "summary": "Dentista"},
                                         {"start": ADESSO.date().isoformat(), "end": "", "summary": "Compleanno di Anna"}]}}
ia = next(a for a in cfg["actions"] if a.get("action", "").startswith(("ai_task", "conversation")))
campo = "instructions" if ia["action"].startswith("ai_task") else "text"
testo = disegna("dati per l'IA (con le previsioni)", ia["data"][campo], previsioni=prev, impegni=imp)
disegna("dati per l'IA (previsioni non riuscite)", ia["data"][campo])
assert testo and "{{" not in testo and "{%" not in testo
assert len(testo) < 4000, len(testo)

se = next(a for a in cfg["actions"] if "if" in a)
ok_r = {"data": "☀️ Oggi pioggia. 🏠 Arieggia il corridoio."} if campo == "instructions" else \
    {"response": {"response_type": "action_done", "speech": {"plain": {"speech": "☀️ Oggi pioggia."}}}}
assert disegna("risposta buona: condizione", se["if"][0]["value_template"], risposta=ok_r).strip() == "True"
disegna("risposta buona: testo salvato", se["then"][0]["data"]["testo"], risposta=ok_r)
assert disegna("IA non riuscita: condizione", se["if"][0]["value_template"]).strip() == "False"
vuota = {"data": ""} if campo == "instructions" else {"response": {"response_type": "error", "speech": {"plain": {"speech": "Errore della chiave"}}}}
assert disegna("risposta vuota o errore: condizione", se["if"][0]["value_template"], risposta=vuota).strip() == "False"
disegna("errore salvato (senza risposta)", se["else"][0]["data"]["errore"])
disegna("errore salvato (risposta d'errore)", se["else"][0]["data"]["errore"], risposta=vuota)
print("\nerrori:", errori)
sys.exit(1 if errori else 0)
