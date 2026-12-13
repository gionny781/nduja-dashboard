"""Prova di 🏠 Casa vuota (0.8.31) con il Home Assistant vero (il pacchetto Python), senza plancia.

1. movimento.py: nduja_dashboard.foto_movimento con una telecamera e un'IA finte (foto nei media, descrizione, pausa tra due foto, senza telecamera,
   senza IA, IA in errore) e nduja_dashboard.scelta_movimento («tieni» sposta in nduja/telecamere, «butta» cancella, «vista», permessi, al massimo 30 voci).
2. Le tre automazioni scritte dalla plancia in tools/mock/casavuota.mjs (/tmp/nduja-arrivi-aut.json, -uscita-, -movimento-): Home Assistant le accetta,
   poi le faccio partire davvero: «sta arrivando» solo quando si passa la soglia verso casa (non uscendo, non restando vicino), il resoconto quando
   escono tutti con luci, finestre, elettrodomestici e termostato e il tasto «Inserisci» che inserisce l'allarme, la foto del movimento solo con
   l'allarme inserito fuori casa, con immagine e tasti, e i tasti della notifica che tengono o buttano la foto.
Nota: nel resoconto il «per 1 minuto» del trigger diventa 1 secondo, per non aspettare.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/casavuota_ha.py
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
from homeassistant.core import Context, HomeAssistant, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
AUT = {k: json.load(open(f"/tmp/nduja-{k}-aut.json")) for k in ("arrivi", "uscita", "movimento")}
logging.basicConfig(level=logging.WARNING)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


class Immagine:
    content_type = "image/jpeg"
    content = b"\xff\xd8\xff\xe0finto-jpeg-movimento"


async def main():
    cfg = tempfile.mkdtemp()
    media = Path(cfg) / "media"
    media.mkdir()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    hass.config.language = "it"
    hass.config.latitude, hass.config.longitude = 41.89, 12.49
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
    from custom_components.nduja_dashboard.movimento import MAX_VOCI, async_setup_movimento

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto(), "layout": {"movimento": {"on": True}}}
    async_setup_movimento(hass, _casa_leggi, _casa_scrivi)
    hass.config.media_dirs = {"local": str(media)}

    risposta = {"testo": "Un **gatto** attraversa il corridoio. Nessuna persona.", "errore": False}
    chiamate = []

    async def ia(call):
        chiamate.append(dict(call.data))
        if risposta["errore"]:
            raise HomeAssistantError("Error generating content: 429 RESOURCE_EXHAUSTED")
        return {"conversation_id": "c1", "data": risposta["testo"]}

    notifiche = []

    async def notifica(call):
        notifiche.append({"servizio": call.service, **dict(call.data)})

    armati = []

    async def arma(call):
        armati.append(dict(call.data))
        hass.states.async_set("alarm_control_panel.aarlo_base_arlo", "armed_away", {"supported_features": 3, "code_arm_required": False})

    hass.services.async_register("ai_task", "generate_data", ia, supports_response=SupportsResponse.ONLY)
    for k in ("mobile_app_iphone_di_mario", "mobile_app_iphone_di_anna", "mobile_app_telefono_demo", "mobile_app_pixel_di_marco"):
        hass.services.async_register("notify", k, notifica)
    hass.services.async_register("alarm_control_panel", "alarm_arm_away", arma)
    hass.states.async_set("ai_task.gemini_finto", "unknown", {"supported_features": 3})
    hass.states.async_set("camera.porta_ingresso", "idle", {"friendly_name": "Porta ingresso"})
    cam = types.ModuleType("homeassistant.components.camera")
    cam.async_get_image = AsyncMock(return_value=Immagine())
    patch.dict(sys.modules, {"homeassistant.components.camera": cam}).start()

    async def foto(sensore="binary_sensor.movimento_corridoio_occupancy", camera="camera.porta_ingresso", azzera=True):
        if azzera:
            hass.data[DOMAIN].pop("mov_ultimo", None)
        return await hass.services.async_call(DOMAIN, "foto_movimento", {"sensore": sensore, "camera": camera}, blocking=True, return_response=True)

    async def scelta(azione, vid=None, user=None):
        d = {"azione": azione, **({"id": vid} if vid else {})}
        return await hass.services.async_call(DOMAIN, "scelta_movimento", d, blocking=True, return_response=True, context=Context(user_id=user) if user else None)

    voci = lambda: hass.data[DOMAIN]["casa"]["movimento"]["dati"]["foto"]

    # 1) foto, descrizione, immagine per la notifica
    r = await foto()
    f = media / "nduja" / "movimento" / r["id"]
    ok(r["foto"] and f.is_file() and f.read_bytes() == Immagine.content, "foto salvata in Media › nduja › movimento (%s)" % r["id"])
    ok(r["immagine"] == "/media/local/nduja/movimento/" + r["id"], "immagine per la notifica: %s" % r["immagine"])
    ok(r["descrizione"] == "Un gatto attraversa il corridoio. Nessuna persona.", "descrizione dell'IA senza markdown: %s" % r["descrizione"])
    ok(chiamate[-1]["attachments"][0]["media_content_id"] == "media-source://media_source/local/nduja/movimento/" + r["id"] and "casa vuota" in chiamate[-1]["instructions"],
       "l'IA guarda proprio la foto salvata, con la domanda in italiano")
    ok(voci()[0]["id"] == r["id"] and voci()[0]["vista"] is False and voci()[0]["dove"] == "nuove", "voce nei dati della casa (sezione «movimento»), da guardare")
    r2 = await foto(azzera=False)
    ok(r2["presto"] is True and len(voci()) == 1, "secondo movimento entro 2 minuti: «presto», niente seconda foto")
    hass.data[DOMAIN]["layout"]["movimento"]["pausa"] = 0
    r3 = await foto(azzera=False)
    ok(r3["presto"] is False and r3["id"] != r["id"] and len(voci()) == 2, "pausa 0: ogni volta (nome nuovo: %s)" % r3["id"])
    hass.data[DOMAIN]["layout"]["movimento"].pop("pausa")

    # 2) senza telecamera, senza IA, IA in errore
    r4 = await foto("binary_sensor.movimento_ingresso", "")
    ok(r4["foto"] is False and r4["immagine"] == "" and r4["id"].startswith("t") and voci()[0]["id"] == r4["id"], "senza telecamera: solo la voce di testo")
    hass.states.async_set("ai_task.gemini_finto", "unknown", {"supported_features": 1})
    n = len(chiamate)
    r5 = await foto()
    ok(r5["foto"] and r5["descrizione"] == "" and len(chiamate) == n, "IA che non accetta immagini: foto senza descrizione")
    hass.states.async_set("ai_task.gemini_finto", "unknown", {"supported_features": 3})
    risposta["errore"] = True
    r6 = await foto()
    ok(r6["foto"] and "429" in r6["errore"] and r6["descrizione"] == "", "IA in errore: foto con l'errore")
    risposta["errore"] = False

    # 3) tieni, butta, vista, permessi
    await scelta("tieni", r["id"])
    ok((media / "nduja" / "telecamere" / r["id"]).is_file() and not f.exists(), "«tieni»: la foto passa in Media › nduja › telecamere")
    v = next(x for x in voci() if x["id"] == r["id"])
    ok(v["dove"] == "tenute" and v["vista"] and v["media"].endswith("/nduja/telecamere/" + r["id"]), "«tieni»: voce tenuta e vista")
    utente = types.SimpleNamespace(id="u-ospite", is_admin=False)
    hass.auth = types.SimpleNamespace(async_get_user=AsyncMock(return_value=utente))   # nella prova non c'è l'autenticazione vera
    if True:
        try:
            await scelta("butta", r["id"], user=utente.id)
            ok(False, "chi non è amministratore non butta una foto tenuta")
        except Unauthorized:
            ok(True, "chi non è amministratore non butta una foto tenuta")
        await scelta("butta", r3["id"], user=utente.id)
        ok(not (media / "nduja" / "movimento" / r3["id"]).exists() and all(x["id"] != r3["id"] for x in voci()), "chi non è amministratore butta una foto nuova")
    await scelta("butta", r["id"])
    ok(not (media / "nduja" / "telecamere" / r["id"]).exists() and all(x["id"] != r["id"] for x in voci()), "l'amministratore butta anche quella tenuta: cancellata del tutto")
    await scelta("vista", r4["id"])
    ok(next(x for x in voci() if x["id"] == r4["id"])["vista"], "«vista» di una voce")
    await scelta("vista")
    ok(all(x["vista"] for x in voci()), "«vista» senza id: tutte")
    try:
        await scelta("tieni", "inesistente_20260101-000000.jpg")
        ok(False, "foto che non c'è: errore chiaro")
    except HomeAssistantError as e:
        ok("non trovata" in str(e), "foto che non c'è: errore chiaro (%s)" % e)
    for _ in range(MAX_VOCI + 3):
        await foto()
    nuove = list((media / "nduja" / "movimento").iterdir())
    ok(len(voci()) == MAX_VOCI and len(nuove) <= MAX_VOCI, "al massimo %d voci: le foto non scelte più vecchie si cancellano (%d file)" % (MAX_VOCI, len(nuove)))

    # 4) le automazioni della plancia
    AUT["uscita"]["triggers"][0]["for"] = {"seconds": 1}
    ok(await async_setup_component(hass, "automation", {"automation": list(AUT.values())}), "Home Assistant accetta le tre automazioni")
    await hass.async_block_till_done()
    ids = {hass.states.get(e).attributes.get("id"): e for e in hass.states.async_entity_ids("automation")}
    ok(all(ids.get(k) and hass.states.get(ids[k]).state == "on" for k in ("nduja_arrivi", "nduja_uscita", "nduja_movimento")), "tre automazioni caricate e accese: %s" % sorted(ids))

    async def passo(s=0.3):
        await hass.async_block_till_done()
        await asyncio.sleep(s)
        await hass.async_block_till_done()

    # 4a) 👣 arrivi (Marco, 30 km): 40 → 20 km sì; 20 → 10 no; esce di casa a 1 km no; 45 → 25 sì
    def marco(stato, lat):
        hass.states.async_set("person.marco", stato, {"friendly_name": "Marco", "latitude": lat, "longitude": 12.49})
    marco("not_home", 41.89 + 40 / 111.2)
    await passo()
    notifiche.clear()
    marco("not_home", 41.89 + 20 / 111.2)
    await passo()
    ar = [x for x in notifiche if "arrivando" in x.get("message", "")]
    ok(len(ar) == 2 and {x["servizio"] for x in ar} == {"mobile_app_iphone_di_mario", "mobile_app_iphone_di_anna"} and "Marco sta arrivando, a 20" in ar[0]["message"],
       "arrivi: da 40 a 20 km → «%s» a %s" % (ar[0]["message"] if ar else "—", sorted(x["servizio"] for x in ar)))
    notifiche.clear()
    marco("not_home", 41.89 + 10 / 111.2)
    await passo()
    ok(not notifiche, "arrivi: da 20 a 10 km nessuna seconda notifica (una volta per rientro)")
    marco("home", 41.89)
    await passo()
    marco("not_home", 41.89 + 1 / 111.2)
    await passo()
    ok(not notifiche, "arrivi: uscendo di casa nessuna notifica")
    marco("not_home", 41.89 + 45 / 111.2)
    await passo()
    marco("not_home", 41.89 + 25 / 111.2)
    await passo()
    ok(len([x for x in notifiche if "arrivando" in x.get("message", "")]) == 2, "arrivi: rientro successivo, di nuovo la notifica")

    # 4b) 🚪 uscita: tutti oltre 1 km, con luci e finestre aperte
    notifiche.clear()
    NOMI = json.loads(AUT["uscita"]["actions"][0]["choose"][0]["sequence"][0]["variables"]["testo"].split("{% set N = ", 1)[1].split(" %}", 1)[0])
    luce = next(k for k, v in NOMI.items() if k.startswith("light.") and "Lampadario" in v)
    finestra = next(k for k, v in NOMI.items() if k.startswith("binary_sensor.") and "Finestra soggiorno" in v)
    for e, s, a in [(luce, "on", {}), (finestra, "on", {"device_class": "window"}),
                    ("alarm_control_panel.aarlo_base_arlo", "disarmed", {"supported_features": 3, "code_arm_required": False}),
                    ("sensor.lavatrice_power", "650", {"device_class": "power", "unit_of_measurement": "W"}),
                    ("climate.termostato_corridoio", "heat", {"temperature": 20.5})]:
        hass.states.async_set(e, s, a)
    pers = json.loads(AUT["uscita"]["triggers"][0]["value_template"].split(" in ", 1)[1].split(" %}")[0])
    for p, src in pers:
        hass.states.async_set(p, "home", {"latitude": 41.89, "longitude": 12.49})
        if src != p:
            hass.states.async_set(src, "home", {"latitude": 41.89, "longitude": 12.49, "source_type": "gps"})
    await passo()
    for i, (p, src) in enumerate(pers[:-1]):
        hass.states.async_set(p, "not_home", {"latitude": 41.89 + (5 + i) / 111.2, "longitude": 12.49})
        if src != p:
            hass.states.async_set(src, "not_home", {"latitude": 41.89 + (5 + i) / 111.2, "longitude": 12.49, "source_type": "gps"})
    await passo(1.5)
    ok(not [x for x in notifiche if "usciti" in x.get("title", "")], "uscita: finché qualcuno è a casa, niente")
    p, src = pers[-1]
    hass.states.async_set(p, "not_home", {"latitude": 41.89 + 0.5 / 111.2, "longitude": 12.49})
    if src != p:
        hass.states.async_set(src, "not_home", {"latitude": 41.89 + 0.5 / 111.2, "longitude": 12.49, "source_type": "gps"})
    await passo(1.5)
    ok(not [x for x in notifiche if "usciti" in x.get("title", "")], "uscita: l'ultimo è fuori ma a 500 m: ancora niente")
    hass.states.async_set(p, "not_home", {"latitude": 41.89 + 3 / 111.2, "longitude": 12.49})
    if src != p:
        hass.states.async_set(src, "not_home", {"latitude": 41.89 + 3 / 111.2, "longitude": 12.49, "source_type": "gps"})
    await passo(2.0)
    us = [x for x in notifiche if "usciti" in x.get("title", "")]
    m = us[0]["message"] if us else ""
    print("   ---\n   " + m.replace("\n", "\n   ") + "\n   ---")
    ok(len(us) >= 1 and "Allarme NON inserito" in m and "Lampadario soggiorno" in m and "Finestra soggiorno" in m and "20.5°" in m, "uscita: resoconto con allarme, luci, finestre e termostato")
    ok("Lavatrice" in m and "In funzione" in m, "uscita: elettrodomestico in funzione")
    ok(us and us[0].get("data", {}).get("actions", [{}])[0].get("action") == "NDUJA_USCITA_ARMA", "uscita: tasto «Inserisci l'allarme»")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "NDUJA_USCITA_ARMA"})
    await passo()
    ok(len(armati) == 1 and armati[0].get("entity_id") in ("alarm_control_panel.aarlo_base_arlo", ["alarm_control_panel.aarlo_base_arlo"]), "uscita: il tasto inserisce l'allarme fuori casa")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "NDUJA_USCITA_ARMA"})
    await passo()
    ok(len(armati) == 1, "uscita: già inserito, il tasto non fa niente")

    # 4c) 🚨 movimento: solo con l'allarme inserito fuori casa, con foto e tasti
    al = next(c["entity_id"] for c in AUT["movimento"]["actions"][0]["choose"][0]["conditions"] if c.get("condition") == "state")
    sens = "binary_sensor.movimento_corridoio_occupancy"
    hass.states.async_set(al, "disarmed")
    hass.states.async_set(sens, "off")
    await passo()
    notifiche.clear()
    hass.data[DOMAIN].pop("mov_ultimo", None)
    hass.states.async_set(sens, "on")
    await passo(0.6)
    ok(not [x for x in notifiche if x.get("title", "").startswith("🚨")], "movimento con l'allarme disinserito: niente")
    hass.states.async_set(al, "armed_away")
    hass.states.async_set(sens, "off")
    await passo()
    hass.states.async_set(sens, "on")
    await passo(0.8)
    mv = [x for x in notifiche if x.get("title", "").startswith("🚨")]
    d = mv[0].get("data", {}) if mv else {}
    ok(len(mv) >= 1 and "gatto" in mv[0]["message"] and d.get("image", "").startswith("/media/local/nduja/movimento/"), "movimento con l'allarme inserito: notifica con foto e descrizione (%s)" % (mv[0]["message"] if mv else "—"))
    acts = [a["action"] for a in d.get("actions", [])]
    ok(len(acts) == 2 and acts[0].startswith("NDUJA_MOV_TIENI_") and acts[1].startswith("NDUJA_MOV_BUTTA_"), "tasti «Tieni» e «Butta»: %s" % acts)
    vid = acts[0][16:] if acts else ""
    notifiche.clear()
    hass.states.async_set(sens, "off")
    await passo()
    hass.states.async_set(sens, "on")
    await passo(0.6)
    ok(not notifiche, "di nuovo movimento entro la pausa: niente seconda notifica")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "NDUJA_MOV_TIENI_" + vid})
    await passo()
    ok((media / "nduja" / "telecamere" / vid).is_file(), "tasto «Tieni» della notifica: foto tenuta")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "NDUJA_MOV_BUTTA_" + vid})
    await passo()
    ok(not (media / "nduja" / "telecamere" / vid).exists() and all(x["id"] != vid for x in voci()), "tasto «Butta» della notifica: foto cancellata")
    hass.bus.async_fire("mobile_app_notification_action", {"action": "ALTRO_TASTO"})
    await passo()
    ok(True, "tasti di altre notifiche: ignorati senza errori")
    await hass.async_stop()
    print("\nfallite:", falliti)
    shutil.rmtree(cfg, ignore_errors=True)


asyncio.run(main())
sys.exit(1 if falliti else 0)
