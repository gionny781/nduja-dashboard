"""Prova di 📢 Annunci (0.8.23) con il Home Assistant vero (il pacchetto Python), senza plancia.

Carica le automazioni scritte dalla plancia in tools/mock/annunci.mjs («'Nduja · volume giorno e notte» in /tmp/nduja-annunci-volume.json
e un messaggio a orario in /tmp/nduja-annunci-msg.json), le convalida come fa Home Assistant e le fa partire con servizi finti
(notify.alexa_media, tts.speak, media_player.volume_set): il messaggio dice uno dei testi, a Echo e Nest; il volume cambia agli orari.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/annunci_ha.py
"""
import asyncio
import json
import logging
import sys
import tempfile

from homeassistant import loader
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

VOL = json.load(open("/tmp/nduja-annunci-volume.json"))
MSG = json.load(open("/tmp/nduja-annunci-msg.json"))
logging.basicConfig(level=logging.WARNING)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    hass = HomeAssistant(tempfile.mkdtemp())
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    chiamate = []

    def finto(dom, srv):
        async def f(call):
            chiamate.append((dom + "." + srv, dict(call.data)))
        hass.services.async_register(dom, srv, f)

    for d, s in [("notify", "alexa_media"), ("tts", "speak"), ("media_player", "volume_set")]:
        finto(d, s)
    for e in ["media_player.echo_cucina", "media_player.nest_studio", "media_player.sonos_soggiorno", "media_player.sonos_corridoio", "media_player.echo_show_soggiorno",
              "media_player.echo_show_8_cucina", "media_player.echo_studio_soggiorno", "media_player.casa_tutta", "tts.google_translate_it_it"]:
        hass.states.async_set(e, "idle")
    hass.states.async_set("zone.home", "1")
    ok(await async_setup_component(hass, "automation", {"automation": [VOL, MSG]}), "Home Assistant accetta «%s» e «%s»" % (VOL["alias"], MSG["alias"]))
    await hass.async_block_till_done()
    ids = hass.states.async_entity_ids("automation")
    ok(len(ids) == 2 and all(hass.states.get(x).state == "on" for x in ids), "due automazioni caricate e accese: " + ", ".join(ids))
    msg = next(x for x in ids if hass.states.get(x).attributes.get("id") == MSG["id"])

    # messaggio a orario (senza condizioni: le prova Home Assistant all'ora giusta)
    for _ in range(4):
        await hass.services.async_call("automation", "trigger", {"entity_id": msg, "skip_condition": True}, blocking=True)
        await hass.async_block_till_done()
    al = [c for n, c in chiamate if n == "notify.alexa_media"]
    tt = [c for n, c in chiamate if n == "tts.speak"]
    testi = MSG["actions"][0]["variables"]["testi"]
    ok(len(al) == 4 and len(tt) == 4, "quattro volte: Echo (notify.alexa_media) e Nest (tts.speak)")
    ok(all(c["message"] in testi for c in al + tt), "dice sempre uno dei testi scritti (mai il modello «{{ … }}»)")
    ok(all(a["message"] == b["message"] for a, b in zip(al, tt)), "Echo e Nest dicono la stessa frase")
    ok(tt[0]["media_player_entity_id"] == ["media_player.nest_studio"] and tt[0]["entity_id"] == ["tts.google_translate_it_it"], "tts.speak con il motore e il Nest")

    # condizioni: con nessuno in casa e di sabato non parte
    chiamate.clear()
    hass.states.async_set("zone.home", "0")
    await hass.services.async_call("automation", "trigger", {"entity_id": msg, "skip_condition": False}, blocking=True)
    await hass.async_block_till_done()
    ok(not chiamate, "nessuno in casa: non parte")

    # volume: le azioni con il trigger «giorno» e con il trigger «notte» (come le fa partire Home Assistant agli orari)
    from homeassistant.helpers.script import Script, async_validate_actions_config
    azioni = await async_validate_actions_config(hass, VOL["actions"])
    for i, (tid, nome) in enumerate([("giorno", "di giorno"), ("notte", "di notte")]):
        chiamate.clear()
        await Script(hass, azioni, "prova volume", "automation").async_run({"trigger": {"id": tid, "platform": "time"}}, context=None)
        await hass.async_block_till_done()
        vs = [c for n, c in chiamate if n == "media_player.volume_set"]
        seq = VOL["actions"][0]["choose"][i]["sequence"]
        ok(len(vs) == len(seq) and sorted(c["volume_level"] for c in vs) == sorted(x["data"]["volume_level"] for x in seq) and len(vs) > 0,
           "trigger «%s» (%s): volume %s su %d gruppi" % (tid, VOL["triggers"][i]["at"], nome, len(vs)))
    await hass.async_stop()
    print("\nfallite:", falliti)


asyncio.run(main())
sys.exit(1 if falliti else 0)
