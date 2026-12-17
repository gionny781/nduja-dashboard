"""Prova del 📬 badge della posta (0.8.38, #36) con il Home Assistant vero (il pacchetto Python), senza plancia. Dati inventati.

1. posta.py: il sensore della cassetta off → on = arrivata con l'ora; unknown/unavailable → on = niente; secondo «on» = stessa ora, volte 2;
   servizio nduja_dashboard.posta (ritirata, arrivata) col nome dell'utente; sensore del ritiro prima e dopo i minuti scelti; azzeramento
   dopo X ore (anche dopo un riavvio, quando l'ora è già passata) e a mezzanotte; riavvio con la posta arrivata; interruttore che hai già.
2. sensor.py: sensor.nduja_posta c'è solo col sensore della cassetta scelto, con stato e attributi giusti.
3. L'automazione scritta dalla plancia in tools/mock/posta.mjs (/tmp/nduja-posta-aut.json): Home Assistant la accetta, all'arrivo manda la
   notifica col tasto e l'annuncio, il tasto «Ritirata» chiama il servizio e al ritiro la notifica sparisce dagli altri telefoni.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo, dopo node tools/mock/posta.mjs): /tmp/hav/bin/python tools/mock/posta_ha.py
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock

from homeassistant import loader
from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers.entity_component import EntityComponent
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
AUT = json.load(open("/tmp/nduja-posta-aut.json"))
logging.basicConfig(level=logging.WARNING)
falliti = 0
CASSETTA, SPORTELLO, INT = "binary_sensor.cassetta_posta_occupancy", "binary_sensor.sportello_cassetta", "input_boolean.prova_posta_arrivata"


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    hass.config.language = "it"
    await hass.config.async_set_time_zone("Europe/Rome")
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import EVENT_LAYOUT, _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard.const import DOMAIN
    from custom_components.nduja_dashboard import posta as P
    from custom_components.nduja_dashboard import sensor as SENSORI

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto(), "layout": {}}
    utente = types.SimpleNamespace(id="u-anna", name="Anna", is_admin=False)
    hass.auth = types.SimpleNamespace(async_get_user=AsyncMock(return_value=utente))   # nella prova non c'è l'autenticazione vera
    interr = []

    async def boolean(call):
        interr.append(call.service)
        hass.states.async_set(INT, "on" if call.service == "turn_on" else "off")

    hass.services.async_register("input_boolean", "turn_on", boolean)
    hass.services.async_register("input_boolean", "turn_off", boolean)
    hass.states.async_set(INT, "off")

    async def passo(s=0.2):
        await hass.async_block_till_done()
        await asyncio.sleep(s)
        await hass.async_block_till_done()

    def scelte(**x):
        hass.data[DOMAIN]["layout"] = {"posta": x} if x else {}
        hass.bus.async_fire(EVENT_LAYOUT, {})

    dati = lambda: hass.data[DOMAIN]["casa"].get("posta", {}).get("dati", {})   # noqa: E731

    # 0) sensor.py: senza sensore della cassetta niente sensor.nduja_posta
    comp = EntityComponent(logging.getLogger("prova"), "sensor", hass)
    aggiunti = []

    def aggiungi(ents, *_a):
        aggiunti.extend(ents)
        hass.async_create_task(comp.async_add_entities(list(ents)))

    entry = types.SimpleNamespace(entry_id="prova", async_on_unload=lambda f: None)
    P.async_setup_posta(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)
    await SENSORI.async_setup_entry(hass, entry, aggiungi)
    await passo()
    ok(hass.states.get("sensor.nduja_posta") is None and not any(isinstance(e, SENSORI.PostaSensor) for e in aggiunti), "senza sensore della cassetta: nessun sensor.nduja_posta")
    hass.states.async_set(CASSETTA, "off")
    hass.states.async_set(CASSETTA, "on")
    await passo()
    ok(not dati(), "senza scelte: il sensore della cassetta non fa niente")

    # 1) arrivo
    hass.states.async_set(CASSETTA, "off")
    scelte(sensore=CASSETTA, interruttore=INT)
    await passo()
    ok(hass.states.get("sensor.nduja_posta") is not None and hass.states.get("sensor.nduja_posta").state == "vuota", "sensore scelto: sensor.nduja_posta c'è, «vuota»")
    prima = dt_util.utcnow()
    hass.states.async_set(CASSETTA, "on")
    await passo()
    d = dati()
    ok(d.get("stato") == "arrivata" and dt_util.parse_datetime(d["arrivata"]) >= prima and d["volte"] == 1 and d["da"] == "sensore", "off → on: arrivata alle %s" % d.get("arrivata"))
    st = hass.states.get("sensor.nduja_posta")
    ok(st.state == "arrivata" and st.attributes["arrivata_alle"] == d["arrivata"] and st.attributes["volte"] == 1, "sensor.nduja_posta: arrivata, con l'ora")
    ok(interr == ["turn_on"] and hass.states.get(INT).state == "on", "interruttore che hai già: acceso all'arrivo")
    ora1 = d["arrivata"]
    hass.states.async_set(CASSETTA, "off")
    await passo()
    hass.states.async_set(CASSETTA, "on")
    await passo()
    ok(dati()["arrivata"] == ora1 and dati()["volte"] == 2 and len(dati()["storia"]) == 1, "secondo «on»: stessa ora, volte 2")
    ok(hass.states.get("sensor.nduja_posta").attributes["volte"] == 2, "sensor.nduja_posta: volte 2")

    # 2) ritirata dal servizio (plancia: il nome dell'utente)
    r = await hass.services.async_call(DOMAIN, "posta", {"azione": "ritirata"}, blocking=True, return_response=True, context=Context(user_id="u-anna"))
    d = dati()
    ok(r["stato"] == "vuota" and d["stato"] == "vuota" and d["da"] == "Anna" and d["storia"][0]["r"] == d["ritirata"] and d["storia"][0]["d"] == "Anna", "servizio «ritirata» dalla plancia: vuota, ritirata da Anna")
    ok(hass.states.get("sensor.nduja_posta").state == "vuota" and hass.states.get(INT).state == "off", "sensor.nduja_posta «vuota» e interruttore spento")
    r = await hass.services.async_call(DOMAIN, "posta", {"azione": "ritirata"}, blocking=True, return_response=True)
    ok(r["stato"] == "vuota" and dati()["da"] == "Anna", "«ritirata» con la posta già ritirata: non cambia niente")

    # 3) unknown / unavailable → on: niente
    for da in ("unknown", "unavailable"):
        hass.states.async_set(CASSETTA, da)
        await passo()
        hass.states.async_set(CASSETTA, "on")
        await passo()
        ok(dati()["stato"] == "vuota", "%s → on: niente (come al riavvio)" % da)
    hass.states.async_set(CASSETTA, "off")
    await passo()

    # 4) ritiro automatico con lo sportello: prima dei minuti no, dopo sì
    hass.states.async_set(SPORTELLO, "off")
    scelte(sensore=CASSETTA, ritiro=SPORTELLO, dopo=2)
    await passo()
    hass.states.async_set(CASSETTA, "on")
    await passo()
    hass.states.async_set(SPORTELLO, "on")
    await passo()
    ok(dati()["stato"] == "arrivata", "sportello aperto subito dopo l'arrivo (prima di 2 minuti): ancora arrivata")
    hass.states.async_set(SPORTELLO, "off")
    d = dict(dati())
    d["arrivata"] = (dt_util.utcnow() - timedelta(minutes=3)).isoformat()
    await _casa_scrivi(hass, "posta", d)
    hass.states.async_set(SPORTELLO, "on")
    await passo()
    ok(dati()["stato"] == "vuota" and dati()["da"] == "auto", "sportello aperto 3 minuti dopo: ritirata da sola")
    hass.states.async_set(CASSETTA, "off")
    hass.states.async_set(SPORTELLO, "off")
    await passo()

    # 5) azzeramento: a mezzanotte (calcolo) e dopo X ore (anche dopo un riavvio, con l'ora già passata)
    arr = datetime(2026, 12, 17, 10, 42, tzinfo=dt_util.get_default_time_zone())
    m = P.scadenza({"azzera": "mezzanotte"}, dt_util.as_utc(arr))
    ok(dt_util.as_local(m).strftime("%Y-%m-%d %H:%M") == "2026-12-18 00:00", "a mezzanotte: %s" % dt_util.as_local(m))
    ok(P.scadenza({"azzera": "ore", "ore": 6}, dt_util.as_utc(arr)) == dt_util.as_utc(arr) + timedelta(hours=6) and P.scadenza({"azzera": "mai"}, arr) is None, "dopo 6 ore / mai")
    vecchia = (dt_util.utcnow() - timedelta(hours=3)).isoformat()
    await _casa_scrivi(hass, "posta", {**dati(), "stato": "arrivata", "arrivata": vecchia, "volte": 1, "storia": [{"a": vecchia, "v": 1}, *dati().get("storia", [])]})
    scelte(sensore=CASSETTA, azzera="ore", ore=2)   # come al riavvio: rifà il timer con l'ora già passata
    await passo()
    ok(dati()["stato"] == "arrivata", "dopo 2 ore ma appena ripartito: aspetta qualche secondo")
    await passo(6)
    ok(dati()["stato"] == "vuota" and dati()["da"] == "auto", "azzerata da sola dopo 2 ore")

    # 6) riavvio con la posta arrivata (niente azzeramento): resta arrivata, e il sensore che torna da unavailable non conta
    await hass.services.async_call(DOMAIN, "posta", {"azione": "arrivata", "da": "prova"}, blocking=True)
    ora2 = dati()["arrivata"]
    scelte(sensore=CASSETTA)
    P.async_remove_posta(hass)
    hass.states.async_set(CASSETTA, "unavailable")
    P.async_setup_posta(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)
    await passo()
    hass.states.async_set(CASSETTA, "on")
    await passo()
    ok(dati()["stato"] == "arrivata" and dati()["arrivata"] == ora2 and dati()["volte"] == 1, "riavvio con la posta arrivata: resta arrivata, stessa ora, volte 1")
    ok(len(dati()["storia"]) <= P.MAX_STORIA, "storia al massimo %d voci" % P.MAX_STORIA)

    # 7) l'automazione della plancia
    notifiche, annunci = [], []

    async def notifica(call):
        notifiche.append({"servizio": call.service, **dict(call.data)})

    async def alexa(call):
        annunci.append(dict(call.data))

    for k in ("mobile_app_iphone_di_anna", "mobile_app_iphone_di_mario", "mobile_app_telefono_demo"):
        hass.services.async_register("notify", k, notifica)
    hass.services.async_register("notify", "alexa_media", alexa)
    hass.states.async_set("zone.home", "1")
    hass.states.async_set("media_player.echo_cucina", "idle")
    await hass.services.async_call(DOMAIN, "posta", {"azione": "ritirata"}, blocking=True)
    hass.states.async_set(CASSETTA, "off")
    ok(await async_setup_component(hass, "automation", {"automation": [AUT]}), "Home Assistant accetta l'automazione «'Nduja · posta»")
    await passo()
    ids = {hass.states.get(e).attributes.get("id"): e for e in hass.states.async_entity_ids("automation")}
    ok(ids.get("nduja_posta") and hass.states.get(ids["nduja_posta"]).state == "on", "automazione caricata e accesa")
    hass.states.async_set(CASSETTA, "on")
    await passo(0.5)
    tel = [x for x in notifiche if x.get("title", "").startswith("📬")]
    loc = dt_util.as_local(dt_util.parse_datetime(dati()["arrivata"])).strftime("%H:%M")
    ok(len(tel) == 3 and tel[0]["message"] == "Nella cassetta dalle " + loc and tel[0]["data"]["actions"][0]["action"] == "NDUJA_POSTA_RITIRATA" and tel[0]["data"]["tag"] == "nduja_posta",
       "arrivo: notifica a 3 telefoni «%s» col tasto «Ritirata»" % (tel[0]["message"] if tel else "—"))
    giorno = 7 <= dt_util.now().hour < 22
    ok((len(annunci) == 1 and annunci[0]["message"] == "È arrivata la posta") if giorno else not annunci, "annuncio sulle casse " + ("di giorno: «È arrivata la posta»" if giorno else "di notte: niente"))
    notifiche.clear()
    hass.states.async_set(CASSETTA, "off")
    await passo()
    hass.states.async_set(CASSETTA, "on")
    await passo(0.5)
    ok(not notifiche, "secondo scatto prima del ritiro: nessuna seconda notifica")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "NDUJA_POSTA_RITIRATA"})
    await passo(0.5)
    ok(dati()["stato"] == "vuota" and dati()["da"] == "telefono", "tasto «Ritirata» della notifica: ritirata dal telefono")
    pulite = [x for x in notifiche if x.get("message") == "clear_notification"]
    ok(len(pulite) == 3 and pulite[0]["data"]["tag"] == "nduja_posta", "al ritiro la notifica sparisce dagli altri telefoni (clear_notification, tag nduja_posta)")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "ALTRO_TASTO"})
    await passo()
    ok(True, "tasti di altre notifiche: ignorati senza errori")

    # 8) sensore tolto: niente più ascolto, sensor.nduja_posta non disponibile
    scelte()
    await passo()
    hass.states.async_set(CASSETTA, "off")
    hass.states.async_set(CASSETTA, "on")
    await passo()
    ok(dati()["stato"] == "vuota" and hass.states.get("sensor.nduja_posta").state == "unavailable", "sensore della cassetta tolto: non ascolta più, sensor.nduja_posta non disponibile")
    P.async_remove_posta(hass)
    ok(not hass.services.has_service(DOMAIN, "posta"), "integrazione tolta: servizio rimosso")
    await hass.async_stop()
    print("\nfallite:", falliti)
    shutil.rmtree(cfg, ignore_errors=True)


asyncio.run(main())
sys.exit(1 if falliti else 0)
