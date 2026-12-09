"""Prova di 🅿 Garage controllato con la telecamera (0.8.23) con il Home Assistant vero (il pacchetto Python), senza plancia.

Carica il servizio nduja_dashboard.controlla_garage (garage.py) con un'IA finta (ai_task.generate_data registrato qui) e una telecamera finta,
controlla esito, sensore, accordo, foto nei media, limite dei 20 secondi ed errori; poi l'automazione «'Nduja · garage · …» scritta dalla plancia
in tools/mock/garage.mjs (/tmp/nduja-garage-aut.json): la convalida come fa Home Assistant, la fa partire e controlla che la notifica parta
una volta sola per disaccordo, con l'immagine della telecamera.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/garage_ha.py [automazione.json]
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile
import types
from pathlib import Path
from unittest.mock import AsyncMock, patch

from homeassistant import loader
from homeassistant.core import HomeAssistant, SupportsResponse
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
AUT = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/nduja-garage-aut.json"))
logging.basicConfig(level=logging.WARNING)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


class Immagine:
    content_type = "image/jpeg"
    content = b"\xff\xd8\xff\xe0finto-jpeg"


async def main():
    cfg = tempfile.mkdtemp()
    media = Path(cfg) / "media"
    media.mkdir()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    hass.config.language = "it"
    await hass.async_start()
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
    from custom_components.nduja_dashboard.garage import async_setup_garage, capisci

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto(),
                         "layout": {"garage": {"cover.garage": {"on": True, "cam": "camera.garage"}}, "accessi": {"voci": {}}}}
    async_setup_garage(hass, _casa_leggi, _casa_scrivi)

    # 0) le risposte dell'IA
    for frase, atteso in [("Chiusa.", "chiusa"), ("La porta è **aperta**", "aperta"), ("Non è aperta", "chiusa"), ("The door is closed", "chiusa"), ("aperta o chiusa?", "incerta"), ("non vedo bene", "incerta"), ("opening", "incerta")]:
        ok(capisci(frase) == atteso, f"«{frase}» → {atteso}")

    risposta = {"testo": "Chiusa", "errore": False}
    chiamate = []

    async def ia(call):
        chiamate.append(dict(call.data))
        if risposta["errore"]:
            raise HomeAssistantError("Error generating content: 429 RESOURCE_EXHAUSTED")
        return {"conversation_id": "c1", "data": risposta["testo"]}

    notifiche = []

    async def notifica(call):
        notifiche.append(dict(call.data))

    hass.services.async_register("ai_task", "generate_data", ia, supports_response=SupportsResponse.ONLY)
    hass.services.async_register("notify", "mobile_app_telefono_demo", notifica)
    hass.states.async_set("ai_task.gemini_finto", "unknown", {"supported_features": 3})
    hass.states.async_set("camera.garage", "idle", {"friendly_name": "Garage"})
    hass.states.async_set("cover.garage", "open", {"device_class": "garage", "friendly_name": "Porta garage"})

    async def controlla():
        hass.data[DOMAIN].pop("garage_ultimo", None)   # niente attesa dei 20 secondi tra una prova e l'altra
        return await hass.services.async_call(DOMAIN, "controlla_garage", {"porta": "cover.garage"}, blocking=True, return_response=True)

    # 1) senza cartella dei media: l'IA guarda la telecamera direttamente
    hass.config.media_dirs = {}
    r = await controlla()
    ok(r["esito"] == "chiusa" and r["sensore"] == "aperta" and r["accordo"] is False and r["avvisa"] is True, "telecamera chiusa, sensore aperta: non d'accordo, avvisa (%s)" % r)
    ok(chiamate[-1]["attachments"][0]["media_content_id"] == "media-source://camera/camera.garage" and chiamate[-1]["entity_id"] == "ai_task.gemini_finto", "senza media: allegato media-source://camera/…")
    ok("aperta o chiusa" in chiamate[-1]["instructions"], "domanda di partenza in italiano")
    d = hass.data[DOMAIN]["casa"]["garage"]["dati"]["cover.garage"]
    ok(d["esito"] == "chiusa" and d["accordo"] is False and d["avvisato"] is True and d["foto"] == "", "esito salvato nella sezione «garage»")
    r = await controlla()
    ok(r["accordo"] is False and r["avvisa"] is False, "secondo disaccordo di fila: non riavvisa")

    # 2) con la cartella dei media: la foto si salva e l'IA guarda proprio quella
    hass.config.media_dirs = {"local": str(media)}
    hass.data[DOMAIN]["layout"]["garage"]["cover.garage"]["domanda"] = "La basculante è aperta o chiusa?"
    risposta["testo"] = "Aperta"
    # la telecamera finta: un modulo «camera» con solo async_get_image (quello vero vuole numpy e lo stream)
    cam = types.ModuleType("homeassistant.components.camera")
    cam.async_get_image = AsyncMock(return_value=Immagine())
    patch.dict(sys.modules, {"homeassistant.components.camera": cam}).start()   # fino alla fine della prova
    r = await controlla()
    f = media / "nduja" / "garage" / "garage.jpg"
    ok(f.is_file() and f.read_bytes() == Immagine.content, "foto salvata in Media › nduja › garage › garage.jpg")
    ok(chiamate[-1]["attachments"][0]["media_content_id"] == "media-source://media_source/local/nduja/garage/garage.jpg", "l'IA guarda la foto salvata")
    ok(chiamate[-1]["instructions"] == "La basculante è aperta o chiusa?", "domanda scelta nella plancia")
    ok(r["accordo"] is True and r["avvisa"] is False and hass.data[DOMAIN]["casa"]["garage"]["dati"]["cover.garage"]["avvisato"] is False, "d'accordo: aperta (e il prossimo disaccordo avviserà di nuovo)")

    # 3) sensore aperto/chiuso degli Accessi e porta in movimento
    hass.data[DOMAIN]["layout"]["accessi"]["voci"]["cover.garage"] = {"sensore": "binary_sensor.garage_contatto"}
    hass.states.async_set("binary_sensor.garage_contatto", "off")
    r = await controlla()
    ok(r["sensore"] == "chiusa" and r["accordo"] is False, "vale il sensore scelto negli Accessi (chiusa)")
    hass.states.async_set("cover.garage", "closing", {"device_class": "garage"})
    r = await controlla()
    ok(r["sensore"] == "muove" and r["accordo"] is None, "porta in movimento: non si dà torto a nessuno")
    hass.states.async_set("cover.garage", "closed", {"device_class": "garage"})
    hass.data[DOMAIN]["layout"]["accessi"]["voci"] = {}

    # 4) errore dell'IA: resta l'ultimo controllo buono
    prima = dict(hass.data[DOMAIN]["casa"]["garage"]["dati"]["cover.garage"])
    risposta["errore"] = True
    r = await controlla()
    d = hass.data[DOMAIN]["casa"]["garage"]["dati"]["cover.garage"]
    ok("429" in r["errore"] and r["accordo"] is None and r["avvisa"] is False, "errore dell'IA nella risposta")
    ok("429" in d["errore"] and d["esito"] == prima["esito"] and d["quando"] == prima["quando"], "errore salvato, resta l'ultimo esito buono")
    risposta["errore"] = False

    # 5) limiti
    await controlla()
    r2 = await hass.services.async_call(DOMAIN, "controlla_garage", {"porta": "cover.garage"}, blocking=True, return_response=True)
    ok(r2.get("presto") is True and r2["avvisa"] is False and "errore" not in hass.data[DOMAIN]["casa"]["garage"]["dati"]["cover.garage"], "due controlli di fila: il secondo risponde con l'ultimo esito")
    hass.data[DOMAIN]["layout"]["garage"]["cover.garage"].pop("cam")
    try:
        await controlla()
        ok(False, "senza telecamera: errore chiaro")
    except HomeAssistantError as e:
        ok("telecamera" in str(e), "senza telecamera: errore chiaro (%s)" % e)
    hass.data[DOMAIN]["layout"]["garage"]["cover.garage"]["cam"] = "camera.garage"
    hass.states.async_set("ai_task.gemini_finto", "unknown", {"supported_features": 1})
    r = await controlla()
    ok("immagini" in r["errore"], "IA che non accetta immagini: lo dice (%s)" % r["errore"])
    hass.states.async_set("ai_task.gemini_finto", "unknown", {"supported_features": 3})

    # 6) l'automazione della plancia
    hass.states.async_set("cover.garage", "open", {"device_class": "garage", "friendly_name": "Porta garage"})
    risposta["testo"] = "Chiusa"
    ok(await async_setup_component(hass, "automation", {"automation": [AUT]}), "Home Assistant accetta l'automazione «%s»" % AUT["alias"])
    await hass.async_block_till_done()
    eid = next((x for x in hass.states.async_entity_ids("automation")), None)
    ok(eid is not None and hass.states.get(eid).state == "on", "automazione caricata e accesa (%s)" % eid)
    hass.data[DOMAIN]["casa"]["garage"]["dati"]["cover.garage"]["avvisato"] = False
    for i in range(2):
        hass.data[DOMAIN].pop("garage_ultimo", None)
        await hass.services.async_call("automation", "trigger", {"entity_id": eid}, blocking=True)
        await hass.async_block_till_done()
        await asyncio.sleep(0.2)
    ok(len(notifiche) == 1, "due controlli in disaccordo: una notifica sola (%d)" % len(notifiche))
    n = notifiche[0] if notifiche else {}
    ok("chiusa" in n.get("message", "") and "aperta" in n.get("message", "") and n.get("data", {}).get("image") == "/api/camera_proxy/camera.garage", "notifica: %s · immagine %s" % (n.get("message"), n.get("data", {}).get("image")))
    risposta["testo"] = "Aperta"
    hass.data[DOMAIN].pop("garage_ultimo", None)
    await hass.services.async_call("automation", "trigger", {"entity_id": eid}, blocking=True)
    await hass.async_block_till_done()
    risposta["testo"] = "Chiusa"
    hass.data[DOMAIN].pop("garage_ultimo", None)
    await hass.services.async_call("automation", "trigger", {"entity_id": eid}, blocking=True)
    await hass.async_block_till_done()
    await asyncio.sleep(0.2)
    ok(len(notifiche) == 2, "tornati d'accordo e poi di nuovo no: seconda notifica")
    await hass.async_stop()
    print("\nfallite:", falliti)
    shutil.rmtree(cfg, ignore_errors=True)


asyncio.run(main())
sys.exit(1 if falliti else 0)
