"""Prova del riassunto della casa (0.7.67) con il Home Assistant vero (il pacchetto Python), senza plancia.

Carica il servizio nduja_dashboard.salva_riassunto (riassunto.py) e il sensore sensor.nduja_riassunto (sensor.py), poi
l'automazione «'Nduja · riassunto» scritta dalla plancia in tools/mock/riassunto.mjs (/tmp/nduja-riassunto-aut.json):
la convalida come fa Home Assistant, la fa partire con un'IA finta (ai_task.generate_data e weather.get_forecasts registrati qui)
e controlla il testo salvato, il sensore, il limite dei 30 minuti e l'errore quando l'IA non risponde.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/riassunto_ha.py [automazione.json] [-v = mostra i dati mandati all'IA]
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
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import EntityPlatform
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
ARG = [a for a in sys.argv[1:] if a != "-v"]
AUT = json.load(open(ARG[0] if ARG else "/tmp/nduja-riassunto-aut.json"))
logging.basicConfig(level=logging.WARNING)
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
    await hass.async_start()   # avvio vuoto
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard.const import DOMAIN
    from custom_components.nduja_dashboard.riassunto import async_setup_riassunto
    from custom_components.nduja_dashboard.sensor import RiassuntoSensor

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto()}
    async_setup_riassunto(hass, _casa_leggi, _casa_scrivi)

    class Voce:
        entry_id = "prova"

    piattaforma = EntityPlatform(hass=hass, logger=logging.getLogger("prova"), domain="sensor", platform_name=DOMAIN, platform=None, scan_interval=timedelta(seconds=30), entity_namespace=None)
    await piattaforma.async_add_entities([RiassuntoSensor(Voce())])
    await hass.async_block_till_done()
    ok(hass.states.get("sensor.nduja_riassunto") is not None, "sensor.nduja_riassunto c'è (stato: %s)" % hass.states.get("sensor.nduja_riassunto").state)

    # 1) il servizio da solo
    await hass.services.async_call(DOMAIN, "salva_riassunto", {"testo": "☀️ Sole. 🏠 Aria buona."}, blocking=True)
    await hass.async_block_till_done()
    d = hass.data[DOMAIN]["casa"]["riassunto"]["dati"]
    s = hass.states.get("sensor.nduja_riassunto")
    ok(d["testo"] == "☀️ Sole. 🏠 Aria buona." and d["fonte"] == "auto" and "quando" in d, "salva_riassunto scrive la sezione «riassunto»")
    ok(s.attributes.get("testo") == d["testo"] and s.state not in ("unknown", None), "il sensore segue: stato = ora (%s), attributo testo" % s.state)
    await hass.services.async_call(DOMAIN, "salva_riassunto", {"errore": "chiave scaduta"}, blocking=True)
    await hass.async_block_till_done()
    d = hass.data[DOMAIN]["casa"]["riassunto"]["dati"]
    ok(d["testo"] == "☀️ Sole. 🏠 Aria buona." and d["errore"]["msg"] == "chiave scaduta", "senza testo: segna l'errore e tiene l'ultimo testo buono")
    ok(hass.states.get("sensor.nduja_riassunto").attributes.get("errore") == "chiave scaduta", "…anche nel sensore")
    await hass.services.async_call(DOMAIN, "salva_riassunto", {"testo": "x" * 5000}, blocking=True)
    ok(len(hass.data[DOMAIN]["casa"]["riassunto"]["dati"]["testo"]) == 4000, "testi troppo lunghi tagliati a 4000 caratteri")

    # 2) l'automazione della plancia, con l'IA finta
    chiamate = {"ia": 0, "meteo": 0}
    modo = {"errore": False}

    async def meteo(call):
        chiamate["meteo"] += 1
        return {e: {"forecast": [{"datetime": dt_util.now().replace(hour=12, minute=0, second=0, microsecond=0).isoformat(), "condition": "rainy", "temperature": 20, "templow": 12, "precipitation_probability": 80}]} for e in call.data["entity_id"]}

    async def ia(call):
        chiamate["ia"] += 1
        chiamate["ultima"] = dict(call.data)
        if modo["errore"]:
            raise HomeAssistantError("Error generating content: 400 API key expired")
        return {"conversation_id": "c1", "data": "☀️ Oggi pioggia: prendi l'ombrello. 🏠 Arieggia il corridoio."}

    hass.services.async_register("weather", "get_forecasts", meteo, supports_response=SupportsResponse.ONLY)
    hass.services.async_register("ai_task", "generate_data", ia, supports_response=SupportsResponse.ONLY)

    async def statistiche(call):   # recorder.get_statistics (0.8.34): qui senza statistiche
        chiamate["stat"] = chiamate.get("stat", 0) + 1
        return {"statistics": {}}

    hass.services.async_register("recorder", "get_statistics", statistiche, supports_response=SupportsResponse.ONLY)

    async def eventi(call):        # calendar.get_events (impegni, ricorrenze, raccolta): nessun evento
        return {e: {"events": []} for e in call.data.get("entity_id", [])}

    hass.services.async_register("calendar", "get_events", eventi, supports_response=SupportsResponse.ONLY)
    for e, st, a in [("weather.forecast_casa", "rainy", {"temperature": 19, "temperature_unit": "°C"}), ("binary_sensor.finestra_soggiorno", "on", {"friendly_name": "Finestra soggiorno"}),
                     ("sensor.aria_corridoio_co2", "1650", {"unit_of_measurement": "ppm"}), ("person.anna", "home", {"friendly_name": "Anna"})]:
        hass.states.async_set(e, st, a)
    ok(await async_setup_component(hass, "automation", {"automation": [AUT]}), "Home Assistant accetta l'automazione «%s»" % AUT["alias"])
    await hass.async_block_till_done()
    eid = next((x for x in hass.states.async_entity_ids("automation")), None)
    ok(eid is not None and hass.states.get(eid).state == "on", "automazione caricata e accesa (%s)" % eid)
    await hass.services.async_call("automation", "trigger", {"entity_id": eid, "skip_condition": False}, blocking=True)
    await hass.async_block_till_done()
    await asyncio.sleep(0.2)
    d = hass.data[DOMAIN]["casa"]["riassunto"]["dati"]
    ok(chiamate["ia"] == 1 and chiamate["meteo"] >= 1, "partita: previsioni (giornaliere e orarie) e IA chiamate una volta")
    istr = chiamate.get("ultima", {}).get("instructions", "")
    if "-v" in sys.argv:
        print(istr)
    ok("Oggi: Pioggia, minima 12" in istr and "Finestra soggiorno" in istr and "{{" not in istr and "{%" not in istr, "dati per l'IA disegnati dai modelli (previsioni, aperture)")
    ok(d.get("testo", "").startswith("☀️ Oggi pioggia") and "errore" not in d, "il testo dell'IA è salvato per tutti")
    ok(hass.states.get("sensor.nduja_riassunto").attributes.get("testo", "").startswith("☀️ Oggi pioggia"), "…e il sensore lo mostra")
    fi = hass.states.get("sensor.nduja_riassunto").attributes.get("firme") or {}
    ok(isinstance(fi, dict) and fi.get("meteo"), "0.8.34: le firme degli argomenti salvate con il testo (%s)" % ", ".join(fi))
    ok("- Momento del giorno: " in istr and "(uguale a prima)\n" not in istr, "0.8.34: momento del giorno; la prima volta niente «(uguale a prima)»")
    await hass.services.async_call("automation", "trigger", {"entity_id": eid, "skip_condition": True}, blocking=True)
    await hass.async_block_till_done()
    await asyncio.sleep(0.2)
    istr2 = chiamate.get("ultima", {}).get("instructions", "")
    ok("- Riassunto precedente (" in istr2 and "(uguale a prima)" in istr2, "0.8.34: la seconda volta il riassunto precedente e «(uguale a prima)»")
    if "-v" in sys.argv:
        print(istr2)
    chiamate["ia"] = 1
    await hass.services.async_call("automation", "trigger", {"entity_id": eid, "skip_condition": False}, blocking=True)
    await hass.async_block_till_done()
    ok(chiamate["ia"] == 1, "ripartita subito: la condizione dei 30 minuti la ferma (niente seconda richiesta)")
    modo["errore"] = True
    await hass.services.async_call("automation", "trigger", {"entity_id": eid, "skip_condition": True}, blocking=True)
    await hass.async_block_till_done()
    await asyncio.sleep(0.2)
    d = hass.data[DOMAIN]["casa"]["riassunto"]["dati"]
    ok(chiamate["ia"] == 2 and d.get("testo", "").startswith("☀️ Oggi pioggia") and d.get("errore", {}).get("msg"), "IA che sbaglia: errore salvato («%s»), resta il testo di prima" % d.get("errore", {}).get("msg"))
    await hass.async_stop()
    print("\nfallite:", falliti)
    shutil.rmtree(cfg, ignore_errors=True)


asyncio.run(main())
sys.exit(1 if falliti else 0)
