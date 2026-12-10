"""Prova delle 👔 ore di lavoro (lavoro.py) con il Home Assistant vero (il pacchetto Python), senza plancia.

Due persone finte (Mario, utente u1; Anna, utente u2) e una zona «Lavoro». Si accende il lavoro nelle scelte come fa la plancia,
poi si cambiano gli stati delle persone con orari finti: un passaggio veloce (meno dei minuti scelti) non conta, un'entrata vera
si registra all'ora in cui è entrata, l'uscita lo stesso; al riavvio si rimette a posto da sola. Poi i comandi della plancia:
chi vede cosa (privacy), correzioni a mano, assenze dal… al…, scelte salvate dalla persona stessa, casa_get/casa_save senza la sezione.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/lavoro_ha.py
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace

from homeassistant import loader
from homeassistant.core import HomeAssistant, State
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


class Conn:
    def __init__(self, uid, admin):
        self.user = SimpleNamespace(id=uid, is_admin=admin)
        self.r, self.err = None, None

    def send_result(self, mid, r=None):
        self.r = r

    def send_error(self, mid, code, txt):
        self.err = code


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    await hass.config.async_set_time_zone("Europe/Rome")
    await hass.async_start()
    loader.async_setup(hass)
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import EVENT_LAYOUT, _casa_leggi, _casa_scrivi, ws_casa_get, ws_casa_save
    from custom_components.nduja_dashboard import lavoro as LV
    from custom_components.nduja_dashboard.const import DOMAIN

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto(), "store": StoreFinto(), "layout": {}}
    hass.states.async_set("zone.lavoro", "0", {"friendly_name": "Lavoro", "latitude": 1, "longitude": 1, "radius": 100})
    hass.states.async_set("zone.palestra", "0", {"friendly_name": "Palestra"})
    hass.states.async_set("person.mario", "home", {"friendly_name": "Mario", "user_id": "u1"})
    hass.states.async_set("person.anna", "home", {"friendly_name": "Anna", "user_id": "u2"})
    LV.async_setup_lavoro(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)
    lv = hass.data[DOMAIN]["lavoro"]
    P = lv.presenze
    reg = lambda pid: LV.eventi(LV.registro(_casa_leggi, hass), pid)   # noqa: E731

    ok(LV.zone_di(hass, {}) == ["zone.lavoro"], "zona di partenza: quella che si chiama «Lavoro»")
    ok(LV.dentro(hass, "Lavoro", ["zone.lavoro"]) is True and LV.dentro(hass, "home", ["zone.lavoro"]) is False
       and LV.dentro(hass, "unavailable", ["zone.lavoro"]) is None, "lo stato della persona dice se è in una zona di lavoro")

    # ---------- Anna accende il lavoro (lei stessa, non amministratrice) ----------
    anna = Conn("u2", False)
    LV.ws_lavoro_imposta(hass, anna, {"id": 1, "persona": "person.anna", "scelte": {"on": True, "zone": ["zone.lavoro"], "minIn": 5, "minOut": 5}})
    await hass.async_block_till_done()
    ok(anna.err is None and hass.data[DOMAIN]["layout"]["lavoro"]["person.anna"]["on"], "la persona stessa salva le sue scelte (senza essere amministratrice)")
    no = Conn("u2", False)
    LV.ws_lavoro_imposta(hass, no, {"id": 2, "persona": "person.mario", "scelte": {"on": True}})
    await hass.async_block_till_done()
    ok(no.err == "unauthorized", "…ma non quelle di un altro")
    ok("person.anna" in P.mappa.values(), "l'integrazione ascolta Anna")

    # ---------- passaggio veloce: non conta ----------
    adesso = dt_util.utcnow()
    hass.states.async_set("person.anna", "Lavoro")
    await hass.async_block_till_done()
    ok(P.attese.get("person.anna", ("",))[0] == "in", "entrata in zona: aspetta i minuti scelti")
    hass.states.async_set("person.anna", "not_home")
    await hass.async_block_till_done()
    ok("person.anna" not in P.attese and reg("person.anna") == [], "esce prima dei 5 minuti: niente entrata")

    # ---------- entrata vera: registrata all'ora in cui è entrata ----------
    hass.states.async_set("person.anna", "Lavoro")
    await hass.async_block_till_done()
    entrata = hass.states.get("person.anna").last_changed
    ok(P.attese.get("person.anna", ("",))[0] == "in", "di nuovo dentro: attesa")
    # il timer scade: chiamo la funzione del timer
    await P._scade("person.anna", "in", entrata)(adesso + timedelta(minutes=6))
    E = reg("person.anna")
    ok(len(E) == 1 and E[0]["e"] == "in" and abs(E[0]["q"] - entrata.timestamp()) < 2, "entrata registrata all'ora vera, non dopo 5 minuti")

    # ---------- uscita: stesso giro ----------
    hass.states.async_set("person.anna", "Palestra")
    await hass.async_block_till_done()
    ok(P.attese.get("person.anna", ("",))[0] == "out", "va in palestra: attesa dell'uscita")
    uscita = hass.states.get("person.anna").last_changed
    await P._scade("person.anna", "out", uscita)(adesso + timedelta(minutes=12))
    E = reg("person.anna")
    ok(len(E) == 2 and E[1]["e"] == "out", "uscita registrata")

    # ---------- riavvio: è dentro da 20 minuti ma il registro dice fuori (uscita di un'ora fa) ----------
    hass.data[DOMAIN]["lavoro"].presenze.ferma()
    d = LV.registro(_casa_leggi, hass)
    d["p"]["person.anna"]["ev"][0]["q"] -= 7200
    d["p"]["person.anna"]["ev"][1]["q"] -= 3600
    await _casa_scrivi(hass, "lavoro", d)
    st = State("person.anna", "Lavoro", {"user_id": "u2"}, last_changed=dt_util.utcnow() - timedelta(minutes=20))
    hass.states.async_set("person.anna", "Lavoro", {"friendly_name": "Anna", "user_id": "u2"})
    await hass.async_block_till_done()
    P.attese.pop("person.anna", (None, lambda: None))[1]()
    P.controlla("person.anna", st)
    await hass.async_block_till_done()
    E = reg("person.anna")
    ok(len(E) == 3 and E[2]["e"] == "in" and abs(E[2]["q"] - st.last_changed.timestamp()) < 2, "dopo un riavvio registra l'entrata dall'ora del cambio")

    # ---------- privacy ----------
    await LV.aggiungi(hass, _casa_leggi, _casa_scrivi, "person.mario", "in", dt_util.utcnow() - timedelta(hours=3))
    c = Conn("u2", False)
    LV.ws_lavoro_get(hass, c, {"id": 3})
    ok(set(c.r["persone"]) == {"person.anna"}, "Anna vede solo le sue ore")
    a = Conn("u1", True)
    LV.ws_lavoro_get(hass, a, {"id": 4})
    ok(set(a.r["persone"]) == {"person.anna", "person.mario"}, "un amministratore le vede tutte")
    c = Conn("u2", False)
    ws_casa_get(hass, c, {"id": 5, "sezione": "lavoro"})
    ok(c.r["dati"] == {}, "casa_get non dà la sezione «lavoro» a chi non è amministratore")
    c = Conn("u2", False)
    ws_casa_get(hass, c, {"id": 6})
    ok("lavoro" not in c.r["sezioni"], "…neanche chiedendo tutte le sezioni")
    c = Conn("u1", True)
    ws_casa_save(hass, c, {"id": 7, "sezione": "lavoro", "dati": {}})
    await hass.async_block_till_done()
    ok(c.err == "unauthorized", "casa_save non può riscrivere il registro")

    # ---------- correzioni a mano ----------
    ieri = dt_util.start_of_local_day() - timedelta(days=1)
    q_in, q_out = int((ieri + timedelta(hours=8)).timestamp()), int((ieri + timedelta(hours=17)).timestamp())
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 8, "persona": "person.anna", "op": "aggiungi", "q": q_in, "e": "in", "n": "GPS spento"})
    await hass.async_block_till_done()
    c2 = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c2, {"id": 9, "persona": "person.anna", "op": "aggiungi", "q": q_out, "e": "out"})
    await hass.async_block_till_done()
    E = reg("person.anna")
    ok(c.err is None and c2.err is None and E[0]["q"] == q_in and E[0].get("n") == "GPS spento" and E[0].get("m") == 1, "aggiunta a mano con la nota, messa in ordine")
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 10, "persona": "person.anna", "op": "sposta", "ev": E[1]["id"], "q": q_out + 1800})
    await hass.async_block_till_done()
    ok(reg("person.anna")[1]["q"] == q_out + 1800, "spostata di mezz'ora")
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 11, "persona": "person.anna", "op": "togli", "ev": E[1]["id"]})
    await hass.async_block_till_done()
    ok(len(reg("person.anna")) == len(E) - 1, "tolta")
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 12, "persona": "person.anna", "op": "aggiungi", "q": int(dt_util.utcnow().timestamp()) + 7200, "e": "in"})
    await hass.async_block_till_done()
    ok(c.err == "invalid_format", "niente voci nel futuro")
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 13, "persona": "person.mario", "op": "togli", "ev": "x"})
    await hass.async_block_till_done()
    ok(c.err == "unauthorized", "Anna non corregge le ore di Mario")

    # ---------- assenze ----------
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 14, "persona": "person.anna", "op": "assenza", "dal": "2026-12-21", "al": "2026-12-24", "k": "ferie"})
    await hass.async_block_till_done()
    A = LV.registro(_casa_leggi, hass)["p"]["person.anna"]["ass"]
    ok(sorted(A) == ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"] and A["2026-12-22"]["k"] == "ferie", "ferie in anticipo, dal… al…")
    c = Conn("u2", False)
    LV.ws_lavoro_cambia(hass, c, {"id": 15, "persona": "person.anna", "op": "assenza", "dal": "2026-12-24", "k": None})
    await hass.async_block_till_done()
    ok("2026-12-24" not in LV.registro(_casa_leggi, hass)["p"]["person.anna"]["ass"], "un giorno tolto dalle ferie")

    # ---------- spento: non ascolta più ----------
    c = Conn("u2", False)
    LV.ws_lavoro_imposta(hass, c, {"id": 16, "persona": "person.anna", "scelte": None})
    await hass.async_block_till_done()
    ok("person.anna" not in P.mappa.values() and "person.anna" not in P.attese, "lavoro spento: niente più ascolto né attese")

    LV.async_remove_lavoro(hass)
    await hass.async_stop()
    print("\nFALLITI:", falliti)
    sys.exit(1 if falliti else 0)


asyncio.run(main())
