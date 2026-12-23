"""Prova dei ⏰ promemoria qualche ora prima (promemoria.py, 0.8.45, #47) e del 🚑 lavoro in giro (lavoro.py, #48)
con il Home Assistant vero (il pacchetto Python), senza plancia. Dati tutti inventati.

Promemoria: un calendario finto (un evento con l'ora e uno di tutto il giorno), due faccende (una con la sua scelta), una lista
delle scadenze finta; si manda solo all'ora giusta, una volta sola, mai fuori tempo, e solo ai telefoni scelti negli avvisi.
Lavoro in giro: Anna esce col mezzo durante il turno → l'uscita aspetta la fine del turno; rientra → si annulla; arriva a casa
prima della fine → l'uscita vale da quando è uscita dal lavoro; fuori turno conta come sempre.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/promemoria_ha.py
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile
from datetime import timedelta
from pathlib import Path

from homeassistant import loader
from homeassistant.core import HomeAssistant, SupportsResponse
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    await hass.config.async_set_time_zone("Europe/Rome")
    hass.config.language = "it"
    await hass.async_start()
    loader.async_setup(hass)
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import EVENT_LAYOUT, _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard import lavoro as LV
    from custom_components.nduja_dashboard import promemoria as PR
    from custom_components.nduja_dashboard.const import DOMAIN

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto(), "store": StoreFinto(), "layout": {}}
    L = hass.data[DOMAIN]["layout"]

    # ---------- servizi finti: calendario, lista, notify, app ----------
    oggi = dt_util.as_local(dt_util.utcnow()).date()
    domani = oggi + timedelta(days=1)
    alle = lambda g, h, m=0: PR.a_ora(g, (h, m))   # noqa: E731
    dentista = alle(domani, 15, 30)
    hass.states.async_set("calendar.famiglia", "off", {"friendly_name": "Famiglia"})
    hass.states.async_set("calendar.lavoro", "off", {"friendly_name": "Lavoro"})
    hass.states.async_set("todo.scadenze", "2", {"friendly_name": "Scadenze"})
    hass.states.async_set("person.marco", "home", {"friendly_name": "Marco"})
    chiamate_cal = []

    async def get_events(call):
        chiamate_cal.append(call)
        return {"calendar.famiglia": {"events": [
            {"summary": "Dentista", "start": dt_util.as_local(dentista).isoformat(), "end": dt_util.as_local(dentista + timedelta(hours=1)).isoformat(), "location": "Via Finta 1"},
            {"summary": "Compleanno della nonna", "start": domani.isoformat(), "end": (domani + timedelta(days=1)).isoformat()}]},
            "calendar.lavoro": {"events": [{"summary": "Riunione", "start": dt_util.as_local(dentista).isoformat(), "end": dt_util.as_local(dentista).isoformat()}]}}

    async def get_items(call):
        return {"todo.scadenze": {"items": [
            {"uid": "s1", "summary": "Bollo auto", "status": "needs_action", "due": dt_util.as_local(alle(domani, 18)).isoformat()},
            {"uid": "s2", "summary": "Assicurazione", "status": "needs_action", "due": domani.isoformat()}]}}
    mandati, app = [], []

    async def notifica(call):
        mandati.append(dict(call.data))

    async def notifica_app(call):
        app.append(dict(call.data))
        return {"inviate": 1}
    hass.services.async_register("calendar", "get_events", get_events, supports_response=SupportsResponse.ONLY)
    hass.services.async_register("todo", "get_items", get_items, supports_response=SupportsResponse.ONLY)
    hass.services.async_register("notify", "mobile_app_telefono_demo", notifica)
    hass.services.async_register(DOMAIN, "notifica_app", notifica_app, supports_response=SupportsResponse.OPTIONAL)

    # faccende: «Bagno» fatta 6 giorni fa ogni 7 (domani), «Piante» con la sua scelta «mai», «Vetri» mai fatta
    await _casa_scrivi(hass, "faccende", {"lavori": [
        {"id": "f1", "nome": "Pulire il bagno", "icona": "🚽", "ogni": 7, "chi": ["person.marco"], "modo": "turno", "tocca": "person.marco",
         "ultima": (dt_util.utcnow() - timedelta(days=6)).isoformat().replace("+00:00", "Z")},
        {"id": "f2", "nome": "Innaffiare", "ogni": 3, "ultima": (dt_util.utcnow() - timedelta(days=2)).isoformat(), "prima": 0},
        {"id": "f3", "nome": "Vetri", "ogni": 30, "ultima": None}]})
    await PR.async_setup_promemoria(hass, _casa_leggi)
    P = hass.data[DOMAIN]["promemoria"]

    # ---------- spento: niente ----------
    r = await P.giro(dentista - timedelta(hours=2))
    ok(r == [] and not chiamate_cal, "senza scelte non parte niente e non legge nemmeno i calendari")

    # ---------- acceso ma senza telefoni: niente ----------
    L["promemoria"] = {"agenda": 120, "cal": {"calendar.lavoro": 0}, "faccende": 60, "scadenze": 180, "ora": "09:00"}
    r = await P.giro(dentista - timedelta(hours=2))
    ok(r == [], "senza telefoni scelti negli avvisi non parte niente")

    L["scadenze"] = {"lista": "todo.scadenze"}
    L["notifiche"] = {"servizi": ["mobile_app_telefono_demo"], "app": ["tel1"]}
    V = await P.voci(dentista - timedelta(hours=2))
    chiavi = [v["chiave"] for v in V]
    ok(any(k.startswith("cal|calendar.famiglia|Dentista") for k in chiavi) and not any("calendar.lavoro" in k for k in chiavi),
       "agenda: il calendario «Lavoro» spento per voce non conta")
    ok(any(k.startswith("fac|f1|") for k in chiavi) and not any(k.startswith(("fac|f2", "fac|f3")) for k in chiavi),
       "faccende: quella con «mai» e quella mai fatta non contano")
    ok(any(k.startswith("sca|s1|") for k in chiavi) and not any(k.startswith("sca|s2|") for k in chiavi),
       "scadenze: solo quella con l'ora (quella col giorno ha i suoi promemoria a giorni)")

    # ---------- un minuto prima: niente ----------
    r = await P.giro(dentista - timedelta(hours=2, minutes=1))
    ok(not any("Dentista" in v["titolo"] for v in r), "un minuto prima dell'ora giusta: niente")
    # ---------- all'ora giusta: una volta sola ----------
    r = await P.giro(dentista - timedelta(hours=2) + timedelta(minutes=1))
    den = [v for v in r if "Dentista" in v["titolo"]]
    ok(len(den) == 1 and "15:30" in den[0]["testo"] and "Oggi" in den[0]["testo"] and "Via Finta" in den[0]["testo"], "2 ore prima: «Oggi alle 15:30 · 📍 …» — " + (den[0]["testo"] if den else "niente"))
    ok(any(m.get("title") == "📅 Dentista" for m in mandati) and any(a.get("titolo") == "📅 Dentista" and a.get("telefoni") == ["tel1"] and a.get("pagina") == "calendario" for a in app),
       "arriva sul telefono con notify e sull'app «Nduja Casa», con la pagina giusta")
    r = await P.giro(dentista - timedelta(hours=2) + timedelta(minutes=2))
    ok(not any("Dentista" in v["titolo"] for v in r), "il minuto dopo non riparte")
    ok("cal|" in json.dumps(P.store._data or {}) or P.inviati, "le chiavi mandate restano salvate")

    # ---------- fuori tempo (Home Assistant spento per ore): niente ----------
    P.inviati.clear()
    r = await P.giro(dentista - timedelta(minutes=30))
    ok(not any("Dentista" in v["titolo"] for v in r), "oltre mezz'ora dopo l'ora giusta non arriva più")

    # ---------- tutto il giorno e faccenda: alle 09:00 meno l'anticipo ----------
    P.inviati.clear()
    L["promemoria"]["agenda"] = 24 * 60
    r = await P.giro(alle(oggi, 9, 5))
    nonna = [v for v in r if "nonna" in v["titolo"]]
    ok(len(nonna) == 1 and "tutto il giorno" in nonna[0]["testo"], "evento di tutto il giorno, 1 giorno prima: alle 09:00 di oggi")
    P.inviati.clear()
    r = await P.giro(alle(domani, 8, 1))
    bagno = [v for v in r if "bagno" in v["titolo"]]
    ok(len(bagno) == 1 and "tocca a Marco" in bagno[0]["testo"] and "oggi" in bagno[0]["testo"], "faccenda 1 ora prima delle 09:00: «Da fare: oggi · tocca a Marco» — " + (bagno[0]["testo"] if bagno else "niente"))
    P.inviati.clear()
    r = await P.giro(alle(domani, 15, 1))
    ok(any("Bollo" in v["titolo"] and "18:00" in v["testo"] for v in r), "scadenza con l'ora, 3 ore prima")

    PR.async_remove_promemoria(hass)

    # ================= 🚑 lavoro in giro =================
    hass.states.async_set("zone.lavoro", "0", {"friendly_name": "Lavoro"})
    hass.states.async_set("person.anna", "Lavoro", {"friendly_name": "Anna", "user_id": "u2"})
    oggi_wd = dt_util.as_local(dt_util.utcnow()).date().weekday()
    turno = {"on": True, "zone": ["zone.lavoro"], "minIn": 0, "minOut": 5, "giro": True, "turno": "fisso",
             "fisso": {"da": "00:00", "a": "23:59", "pausa": 0}, "giorni": [oggi_wd]}
    L["lavoro"] = {"person.anna": turno}
    LV.async_setup_lavoro(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)
    await hass.async_block_till_done()
    Pz = hass.data[DOMAIN]["lavoro"].presenze
    reg = lambda: LV.eventi(LV.registro(_casa_leggi, hass), "person.anna")   # noqa: E731
    ok(len(reg()) == 1 and reg()[0]["e"] == "in", "Anna è al lavoro: entrata registrata")
    fine = LV.finestra(turno, dt_util.as_local(dt_util.utcnow()).date())[1]
    ok(LV.fine_turno(turno, dt_util.utcnow()) == fine and LV.fine_turno({**turno, "giro": False}, dt_util.utcnow()) is None,
       "fine del turno trovata solo con «giro» acceso")

    hass.states.async_set("person.anna", "not_home")
    await hass.async_block_till_done()
    ok(Pz.attese.get("person.anna", ("",))[0] == "out" and Pz.giro.get("person.anna", (0, 0))[1] == fine, "esce col mezzo: l'uscita aspetta la fine del turno")
    hass.states.async_set("person.anna", "Lavoro")
    await hass.async_block_till_done()
    ok("person.anna" not in Pz.attese and "person.anna" not in Pz.giro and len(reg()) == 1, "rientra in sede: l'attesa si annulla, niente uscita")
    hass.states.async_set("person.anna", "not_home")
    await hass.async_block_till_done()
    uscita = hass.states.get("person.anna").last_changed
    hass.states.async_set("person.anna", "home")
    await hass.async_block_till_done()
    E = reg()
    ok(len(E) == 2 and E[1]["e"] == "out" and abs(E[1]["q"] - uscita.timestamp()) < 2 and "person.anna" not in Pz.giro,
       "arriva a casa prima della fine: l'uscita vale da quando ha lasciato il lavoro")

    # a fine turno ancora fuori: uscita all'ora di fine turno
    hass.states.async_set("person.anna", "Lavoro")
    await hass.async_block_till_done()
    hass.states.async_set("person.anna", "Ospedale")
    await hass.async_block_till_done()
    ok(Pz.attese.get("person.anna", ("",))[0] == "out", "in giro in un'altra zona: attesa")
    Pz.attese.pop("person.anna")[1]()
    Pz.giro.pop("person.anna", None)
    await Pz._scade("person.anna", "out", fine)(fine)
    E = reg()
    ok(E[-1]["e"] == "out" and abs(E[-1]["q"] - fine.timestamp()) < 2, "a fine turno ancora fuori: uscita all'ora di fine turno")

    # senza «giro»: come sempre
    L["lavoro"]["person.anna"] = {**turno, "giro": False}
    await _casa_scrivi(hass, "lavoro", {"p": {}})
    Pz.rifai()
    hass.states.async_set("person.anna", "Lavoro")
    await hass.async_block_till_done()
    hass.states.async_set("person.anna", "not_home")
    await hass.async_block_till_done()
    ok("person.anna" in Pz.attese and "person.anna" not in Pz.giro, "senza «giro» l'uscita aspetta solo i minuti di sempre")
    # giorno senza turno: come sempre
    L["lavoro"]["person.anna"] = {**turno, "giorni": [(oggi_wd + 1) % 7]}
    ok(LV.fine_turno(L["lavoro"]["person.anna"], dt_util.utcnow()) is None, "giorno senza turno: le uscite contano come sempre")
    # turno di notte: 22:00 → 06:00, uscita alle 02:00 = fine alle 06:00
    notte = {**turno, "turno": "turni", "turni": [{"id": "n", "nome": "Notte", "da": "22:00", "a": "06:00", "pausa": 0}], "giorni": [0, 1, 2, 3, 4, 5, 6]}
    q = alle(oggi, 2)
    ok(LV.fine_turno(notte, q) == alle(oggi, 6), "turno di notte: un'uscita alle 2 aspetta le 6")
    LV.async_remove_lavoro(hass)

    await hass.async_stop()
    print("\nFALLITI:", falliti)
    sys.exit(1 if falliti else 0)


asyncio.run(main())
