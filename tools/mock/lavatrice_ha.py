"""Prova di «🧺 elettrodomestico finito» con il Home Assistant vero (il pacchetto Python), senza plancia (0.8.31.3, #42).

Prende le automazioni scritte da tools/mock/lavatrice.mjs (/tmp/nduja-lavatrice-aut.json): quella di oggi e quella di prima.
Il «per N minuti» del trigger diventa 1 secondo, per non aspettare: la condizione del riavvio non dipende dalla durata.
Controlla che dopo un riavvio (sensore «unknown» → 0 W), dopo il ricaricamento dell'integrazione (sensore tolto e rimesso a 0 W)
e dopo «unavailable» → 0 W non parta niente, e che un ciclo vero (1500 W → 2 W) mandi la notifica. Con la forma di prima il riavvio
la mandava (il problema della #42).
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): node tools/mock/lavatrice.mjs && /tmp/hav/bin/python tools/mock/lavatrice_ha.py
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile

from homeassistant import loader
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

DATI = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/nduja-lavatrice-aut.json"))
EL = DATI["el"]
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


def veloce(aut):
    aut = json.loads(json.dumps(aut))
    for tr in aut["triggers"]:
        tr["for"] = {"seconds": 1}
    return aut


async def prova(aut, nome):
    cfg = tempfile.mkdtemp()
    hass = HomeAssistant(cfg)
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    notifiche = []

    async def notifica(call):
        notifiche.append(dict(call.data))

    hass.services.async_register("notify", "mobile_app_telefono_demo", notifica)
    # come dopo un riavvio: quando parte l'automazione il sensore non ha ancora un valore
    hass.states.async_set(EL, "unknown", {"unit_of_measurement": "W", "device_class": "power"})
    ok(await async_setup_component(hass, "automation", {"automation": [veloce(aut)]}), f"{nome}: Home Assistant accetta l'automazione")
    await hass.async_block_till_done()

    async def passa(stato, attesa=1.6):
        if stato is None:
            hass.states.async_remove(EL)
        else:
            hass.states.async_set(EL, stato, {"unit_of_measurement": "W", "device_class": "power"})
        await hass.async_block_till_done()
        await asyncio.sleep(attesa)
        await hass.async_block_till_done()

    esiti = {}
    await passa("0")
    esiti["riavvio"] = len(notifiche)
    await passa(None, .2)
    await passa("0")
    esiti["ricarica"] = len(notifiche)
    await passa("unavailable", .2)
    await passa("0")
    esiti["unavailable"] = len(notifiche)
    await passa("1500", .3)
    await passa("2")
    esiti["ciclo"] = len(notifiche)
    await hass.async_stop()
    shutil.rmtree(cfg, ignore_errors=True)
    return esiti


async def main():
    e = await prova(DATI["nuova"], "oggi")
    ok(e["riavvio"] == 0, "oggi: dopo il riavvio (unknown → 0 W) niente notifica")
    ok(e["ricarica"] == 0, "oggi: dopo il ricaricamento dell'integrazione (sensore tolto e rimesso a 0 W) niente notifica")
    ok(e["unavailable"] == 0, "oggi: unavailable → 0 W niente notifica")
    ok(e["ciclo"] == 1, "oggi: ciclo vero (1500 W → 2 W) una notifica")
    v = await prova(DATI["vecchia"], "prima")
    ok(v["riavvio"] >= 1, "prima: il riavvio mandava «ha finito» (il problema della #42)")
    print("\nfallite:", falliti)


asyncio.run(main())
sys.exit(1 if falliti else 0)
