"""Prova del programma settimanale di 'Nduja (cronotermostato, 0.8.10, #1) con il Home Assistant vero (il pacchetto Python), senza plancia.

Carica l'automazione «'Nduja · programma · …» scritta dalla plancia in tools/mock/crono.mjs (/tmp/nduja-crono-cfg.json) con un termostato
finto (climate.set_temperature registrato a mano) e controlla la temperatura che imposta: fasce del lunedì e della domenica, Notte dopo le
22:30, «se non c'è nessuno, Eco» (anche con il cambio di zone.home come trigger), «fino alle…», vacanza, termostato spento, temperatura già
giusta, i modelli dei trigger delle eccezioni (prima falsi, poi veri) e l'ora di Home Assistant diversa da UTC (Europe/Rome).
Serve il pacchetto homeassistant e freezegun: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant freezegun
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/crono_ha.py [cfg.json]
"""
import asyncio
import copy
import json
import logging
import sys
import tempfile
from datetime import datetime, timedelta

from freezegun import freeze_time
from homeassistant import loader
from homeassistant.core import HomeAssistant
from homeassistant.helpers.template import Template
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

ARG = [a for a in sys.argv[1:] if not a.startswith("-")]
CFG = json.load(open(ARG[0] if ARG else "/tmp/nduja-crono-cfg.json"))
T = CFG["actions"][0]["variables"]["termostato"]
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    hass = HomeAssistant(tempfile.mkdtemp())
    await hass.config.async_set_time_zone("Europe/Rome")
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    await async_setup_component(hass, "homeassistant", {})
    ROMA = dt_util.get_time_zone("Europe/Rome")
    chiamate = []

    async def imposta(call):
        chiamate.append(call.data["temperature"])
        s = hass.states.get(T)
        hass.states.async_set(T, s.state, {**s.attributes, "temperature": call.data["temperature"]})

    hass.services.async_register("climate", "set_temperature", imposta)
    hass.states.async_set(T, "heat", {"friendly_name": "Termostato corridoio", "temperature": 20, "current_temperature": 19.5})
    hass.states.async_set("zone.home", "2")

    cfg = copy.deepcopy(CFG)
    V = cfg["actions"][0]["variables"]
    V["fino"] = None   # le eccezioni le metto io qui sotto, a orari scelti
    ok(await async_setup_component(hass, "automation", {"automation": [cfg]}), "Home Assistant accetta l'automazione «%s»" % cfg["alias"])
    await hass.async_block_till_done()
    ent = next((e for e in hass.states.async_entity_ids("automation") if hass.states.get(e).attributes.get("id") == cfg["id"]), None)
    ok(ent is not None and hass.states.get(ent).state == "on", "automazione caricata e accesa: %s" % ent)
    if not ent:
        return

    async def prova(quando, attesa, msg, temp=20, stato="heat", casa="2"):
        """quando: ora di Roma (AAAA-MM-GG HH:MM); attesa: temperatura voluta o None (niente comando)"""
        hass.states.async_set("zone.home", casa)   # (anche questo fa partire l'automazione, all'ora vera: poi rimetto il termostato com'era)
        await hass.async_block_till_done()
        hass.states.async_set(T, stato, {"friendly_name": "Termostato corridoio", "temperature": temp, "current_temperature": 19.5})
        await hass.async_block_till_done()
        chiamate.clear()
        ora = datetime.strptime(quando, "%Y-%m-%d %H:%M").replace(tzinfo=ROMA)
        with freeze_time(ora.astimezone(dt_util.UTC)):
            await hass.services.async_call("automation", "trigger", {"entity_id": ent}, blocking=True)
            await hass.async_block_till_done()
        ok(chiamate == ([] if attesa is None else [attesa]), "%s → %s" % (msg, chiamate or "niente"))

    # il programma salvato dalla plancia: lunedì n 0–6:30, c 6:30–8, e 8–17:30, c 17:30–18, e 18–20, c 20–22:30, n; weekend n 0–8, c 8–23, n
    await prova("2026-12-07 05:00", 17, "lunedì 5:00 Notte")
    await prova("2026-12-07 07:00", 21.5, "lunedì 7:00 Comfort")
    await prova("2026-12-07 12:00", 18, "lunedì 12:00 Eco")
    await prova("2026-12-07 17:45", 21.5, "lunedì 17:45 Comfort")
    await prova("2026-12-07 18:40", 18, "lunedì 18:40 Eco (la fascia dipinta)")
    await prova("2026-12-07 20:00", 21.5, "lunedì 20:00 in punto Comfort")
    await prova("2026-12-07 23:30", 17, "lunedì 23:30 Notte")
    await prova("2026-12-13 10:00", 21.5, "domenica 10:00 Comfort (weekend)")
    await prova("2026-12-13 07:30", 17, "domenica 7:30 ancora Notte")
    await prova("2026-12-07 07:00", None, "temperatura già giusta: niente comando", temp=21.5)
    await prova("2026-12-07 07:00", None, "termostato spento: non lo accende", stato="off")
    await prova("2026-12-07 07:00", None, "termostato non raggiungibile: niente", stato="unavailable")
    await prova("2026-12-07 07:00", 18, "nessuno in casa: Eco al posto di Comfort", casa="0")
    await prova("2026-12-07 23:30", 17, "nessuno in casa di notte: resta Notte (non sale a Eco)", casa="0")

    # «se non c'è nessuno»: il trigger su zone.home
    with freeze_time(datetime(2026, 12, 7, 7, 0, tzinfo=ROMA).astimezone(dt_util.UTC)):
        hass.states.async_set(T, "heat", {"friendly_name": "Termostato corridoio", "temperature": 21.5})
        hass.states.async_set("zone.home", "1")
        await hass.async_block_till_done()
        chiamate.clear()
        hass.states.async_set("zone.home", "0")
        await hass.async_block_till_done()
        ok(chiamate == [18], "escono tutti alle 7:00 → l'automazione parte da sola e mette Eco: %s" % chiamate)
        chiamate.clear()
        hass.states.async_set("zone.home", "1")
        await hass.async_block_till_done()
        ok(chiamate == [21.5], "torna qualcuno → Comfort: %s" % chiamate)
        chiamate.clear()
        hass.states.async_set(T, "off", {"friendly_name": "Termostato corridoio", "temperature": 18})
        await hass.async_block_till_done()
        hass.states.async_set(T, "heat", {"friendly_name": "Termostato corridoio", "temperature": 18})
        await hass.async_block_till_done()
        ok(chiamate == [21.5], "il termostato si riaccende → torna al programma: %s" % chiamate)

    # eccezioni: le scrivo come la plancia (ISO in UTC) e calcolo la temperatura con lo stesso modello dell'automazione
    def iso(s):
        return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=ROMA).astimezone(dt_util.UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")

    V["fino"] = {"a": iso("2026-12-07 21:15"), "t": 22}
    V["vac"] = {"da": iso("2026-12-20 08:00"), "a": iso("2026-12-27 18:00"), "t": 14.5}
    tpl = cfg["actions"][1]["variables"]["obiettivo"]

    def calcola(quando, casa="2"):
        hass.states.async_set("zone.home", casa)
        with freeze_time(datetime.strptime(quando, "%Y-%m-%d %H:%M").replace(tzinfo=ROMA).astimezone(dt_util.UTC)):
            return Template(tpl, hass).async_render(variables=V)

    ok(calcola("2026-12-07 18:40") == 22, "«fino alle 21:15» a 22°: alle 18:40 → 22")
    ok(calcola("2026-12-07 21:14") == 22, "alle 21:14 ancora 22")
    ok(calcola("2026-12-07 21:15") == 21.5, "alle 21:15 finisce → Comfort 21,5")
    ok(calcola("2026-12-20 07:59") == 17, "vacanza: domenica 20 alle 7:59 non è ancora iniziata (Notte)")
    ok(calcola("2026-12-20 08:00") == 14.5, "vacanza iniziata alle 8:00 → 14,5")
    ok(calcola("2026-12-23 19:00", casa="0") == 14.5, "in vacanza conta solo la vacanza (anche senza nessuno in casa)")
    ok(calcola("2026-12-27 17:59") == 14.5, "domenica 27 alle 17:59 ancora vacanza")
    ok(calcola("2026-12-27 18:00") == 21.5, "rientro alle 18:00 → programma (Comfort)")
    ok(isinstance(calcola("2026-12-07 07:00"), (int, float)), "la temperatura esce come numero")

    # i modelli dei trigger delle eccezioni: falsi prima, veri dopo (scattano una volta, al passaggio)
    for tr in [x for x in CFG["triggers"] if x["trigger"] == "template"]:
        vt = tr["value_template"]
        quando = dt_util.parse_datetime(vt.split("'")[1])
        with freeze_time(quando - timedelta(minutes=1)):
            prima = Template(vt, hass).async_render()
        with freeze_time(quando):
            dopo = Template(vt, hass).async_render()
        ok(prima is False and dopo is True, "trigger «%s»: falso un minuto prima, vero all'ora giusta" % vt)

    await hass.async_stop()


asyncio.run(main())
print("\n%d prove fallite" % falliti if falliti else "\nTutto bene")
sys.exit(1 if falliti else 0)
