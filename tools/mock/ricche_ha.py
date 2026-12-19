"""Prova delle 🔔 notifiche ricche (0.8.41, app 0.15.0) con il Home Assistant vero (il pacchetto Python), senza plancia e senza invii veri.

Un finto ponte delle notifiche gira qui in locale (al posto di PONTE_NOTIFICHE) e tiene quello che riceve. Due telefoni inventati:
uno con l'app 0.15.0 e uno con la 0.14.1. Controlla:
- citofono finto che suona → al ponte: foto, telecamera, categoria «citofono», «Apri cancello», «Apri cancelletto» (con conferma), «Ignora»;
  il telefono con l'app vecchia non riceve niente di nuovo; due squilli di fila = una notifica; «solo amministratori» toglie i comandi agli altri;
- garage aperto da più dei minuti degli avvisi → «Chiudi» (cover.close_cover) e foto della telecamera del garage, una volta per apertura;
- servizio notifica_app con immagine e azioni → solo al telefono 0.15.0; azioni sbagliate rifiutate; «origine» del garage già seguito
  → niente doppione al telefono 0.15.0, l'avviso semplice resta all'altro; l'automazione con il modello di «origine» della plancia;
- prima di salvare le scelte (e con la persona spenta) non parte niente.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/ricche_ha.py
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

from aiohttp import web
from homeassistant import loader
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.WARNING)
falliti = 0
T_NUOVO = "a" * 64      # token inventati
T_VECCHIO = "b" * 64


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    # --- finto ponte ---
    ricevute = []

    async def invia(req):
        ricevute.append(await req.json())
        return web.json_response({"ok": True})

    app = web.Application()
    app.router.add_post("/invia", invia)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 8799).start()

    cfg = tempfile.mkdtemp()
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
    from homeassistant import auth
    hass.auth = await auth.auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import app_notifiche as an
    from custom_components.nduja_dashboard import ricche
    from custom_components.nduja_dashboard.const import DOMAIN

    an.PONTE_NOTIFICHE = "http://127.0.0.1:8799/invia"
    import aiohttp
    sessione = aiohttp.ClientSession()
    an.async_get_clientsession = lambda _h: sessione   # quella di Home Assistant vuole la rete configurata
    hass.http = MagicMock()   # l'indirizzo per l'app non serve qui
    hass.data[DOMAIN] = {"layout": {"avvisi": {"portaMin": 10}, "garage": {"cover.garage_finto": {"cam": "camera.garage_finto"}},
                                    "citofono": {"_opz": {"apri": "tutti"}}}}
    await an.async_setup_app(hass)
    await ricche.async_setup_ricche(hass)

    admin = await hass.auth.async_create_user("Prova admin", group_ids=["system-admin"])
    altro = await hass.auth.async_create_user("Prova utente", group_ids=["system-users"])
    p_nuovo = an.registra(hass, admin.id, T_NUOVO, {"nome": "iPhone finto", "app": "Nduja Casa", "versione": "0.15.0"})
    p_vecchio = an.registra(hass, altro.id, T_VECCHIO, {"nome": "iPhone vecchio", "app": "Nduja Casa", "versione": "0.14.1"})
    ok(an.ricco(an.telefoni(hass)[p_nuovo]) and not an.ricco(an.telefoni(hass)[p_vecchio]), "0.15.0 è «ricco», 0.14.1 no")
    ok(an.versione({"versione": "0.15.0 (1015)"}) == (0, 15, 0) and an.versione({"versione": ""}) == (), "versione letta anche con il numero di build")

    for e, s, a in [("camera.citofono_finto", "idle", {"friendly_name": "Citofono finto"}),
                    ("camera.garage_finto", "idle", {"friendly_name": "Garage finto"}),
                    ("binary_sensor.citofono_finto_squillo", "off", {}),
                    ("event.campanello_finto_ding", "2026-12-01T10:00:00+00:00", {"event_type": "ring"}),
                    ("button.citofono_finto_apri_cancello", "unknown", {}),
                    ("lock.citofono_finto_cancelletto", "locked", {"supported_features": 1}),
                    ("cover.garage_finto", "closed", {"device_class": "garage", "friendly_name": "Garage finto"})]:
        hass.states.async_set(e, s, a)
    await hass.async_block_till_done()

    voci = {"dev_citofono": {"nome": "Citofono finto", "camera": "camera.citofono_finto",
                             "suoni": ["binary_sensor.citofono_finto_squillo", "event.campanello_finto_ding"],
                             "azioni": [{"titolo": "Apri cancello", "servizio": "button.press", "entity_id": "button.citofono_finto_apri_cancello"},
                                        {"titolo": "Apri cancelletto", "servizio": "lock.open", "entity_id": "lock.citofono_finto_cancelletto", "conferma": True},
                                        {"titolo": "Allarme", "servizio": "alarm_control_panel.alarm_disarm", "entity_id": "alarm_control_panel.casa"}]}}

    # 0) prima di salvare: niente
    hass.states.async_set("binary_sensor.citofono_finto_squillo", "on")
    await hass.async_block_till_done()
    hass.states.async_set("binary_sensor.citofono_finto_squillo", "off")
    await hass.async_block_till_done()
    ok(not ricevute, "scelte mai salvate: lo squillo non manda niente")

    # salvo come fa la plancia (comando app_ricche_scelte)
    an._dati(hass)["ricche"] = ricche.carica({"salvato": True, "telefoni": [], "citofono": {"on": True, "foto": True, "pulsanti": True, "voci": voci},
                                               "varco": {"on": True, "foto": True, "pulsanti": True}, "persona": {"on": False}})
    ok(len(an._dati(hass)["ricche"]["citofono"]["voci"]["dev_citofono"]["azioni"]) == 2, "il comando dell'allarme sparisce dalle scelte")
    hass.data[DOMAIN]["ricche"].riparti()

    # 1) citofono
    hass.states.async_set("binary_sensor.citofono_finto_squillo", "on")
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == 1 and ricevute[0]["token"] == T_NUOVO, "squillo: una notifica, solo al telefono con l'app 0.15.0")
    n = ricevute[-1] if ricevute else {}
    print("   ", json.dumps({k: v for k, v in n.items() if k != "token"}, ensure_ascii=False))
    ok(n.get("categoria") == "citofono" and n.get("immagine") == "camera.citofono_finto" and n.get("telecamera") == "camera.citofono_finto",
       "categoria citofono, foto e telecamera in diretta")
    ok([a["id"] for a in n.get("azioni", [])] == ["apri_cancello", "apri_cancelletto", "ignora"], "pulsanti: apri_cancello, apri_cancelletto, ignora")
    az = {a["id"]: a for a in n.get("azioni", [])}
    ok(az.get("apri_cancello", {}).get("servizio") == "button.press" and az.get("apri_cancelletto", {}).get("conferma") is True and "servizio" not in az.get("ignora", {"servizio": 1}),
       "servizi giusti, conferma sul cancelletto, «Ignora» senza comando")
    ok(n.get("pagina") == "citofono" and n.get("titolo") == "🔔 Citofono finto", "tocco sulla pagina Citofono")
    ok(len(json.dumps(n).encode()) < 4096, f"payload sotto i 4096 byte ({len(json.dumps(n).encode())})")
    hass.states.async_set("event.campanello_finto_ding", "2026-12-01T10:00:05+00:00", {"event_type": "ring"})
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == 1, "secondo squillo entro 30 s: niente doppione")
    hass.data[DOMAIN]["ricche"].ultimo.clear()
    hass.states.async_set("event.campanello_finto_ding", "2026-12-01T10:05:00+00:00", {"event_type": "ring"})
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == 2, "squillo dall'event.* (nuova ora): notifica")
    # solo amministratori: un telefono 0.15.0 di un utente normale riceve foto e «Ignora», senza comandi
    p_altro = an.registra(hass, altro.id, "c" * 64, {"nome": "iPhone di prova 2", "app": "Nduja Casa", "versione": "0.15.1"})
    hass.data[DOMAIN]["layout"]["citofono"]["_opz"]["apri"] = "admin"
    hass.data[DOMAIN]["ricche"].ultimo.clear()
    prima = len(ricevute)
    await hass.data[DOMAIN]["ricche"].citofono("dev_citofono")
    nuove = {x["token"]: x for x in ricevute[prima:]}
    ok([a["id"] for a in nuove.get("c" * 64, {}).get("azioni", [])] == ["ignora"] and len(nuove.get(T_NUOVO, {}).get("azioni", [])) == 3,
       "«solo amministratori»: comandi solo al telefono dell'amministratore")
    hass.data[DOMAIN]["layout"]["citofono"]["_opz"]["apri"] = "tutti"
    an.togli(hass, p_altro)
    # prova dalla plancia: pulsanti senza comando
    prima = len(ricevute)
    await hass.data[DOMAIN]["ricche"].citofono("dev_citofono", prova_per=admin.id)
    ok(len(ricevute) == prima + 1 and all("servizio" not in a for a in ricevute[-1]["azioni"]), "prova: stessi pulsanti, nessun comando")

    # 2) garage aperto da più di 10 minuti
    r = hass.data[DOMAIN]["ricche"]
    hass.states.async_set("cover.garage_finto", "open", {"device_class": "garage", "friendly_name": "Garage finto"})
    await hass.async_block_till_done()
    prima = len(ricevute)
    await r.giro()
    ok(len(ricevute) == prima, "garage aperto da poco: niente")
    with patch.object(ricche.time, "time", return_value=time.time() + 11 * 60):
        await r.giro()
        await r.giro()
    nuove = ricevute[prima:]
    ok(len(nuove) == 1 and nuove[0]["token"] == T_NUOVO, "dopo 11 minuti: una notifica (una sola per apertura), solo al telefono 0.15.0")
    n = nuove[0] if nuove else {}
    print("   ", json.dumps({k: v for k, v in n.items() if k != "token"}, ensure_ascii=False))
    ok(n.get("categoria") == "varco_aperto" and n.get("azioni", [{}])[0] == {"id": "chiudi", "titolo": "Chiudi", "servizio": "cover.close_cover", "entity_id": "cover.garage_finto"},
       "«Chiudi» con cover.close_cover")
    ok(n.get("immagine") == "camera.garage_finto" and n.get("testo") == "Aperto da 11 minuti", "foto della telecamera del garage e minuti")
    hass.states.async_set("cover.garage_finto", "closed", {"device_class": "garage"})
    await hass.async_block_till_done()
    await r.giro()
    ok(not r.avvisati, "garage chiuso: la prossima apertura avviserà di nuovo")

    # 3) servizio notifica_app
    prima = len(ricevute)
    await hass.services.async_call(DOMAIN, "notifica_app", {"titolo": "Prova", "testo": "con foto", "immagine": "/local/foto.jpg", "categoria": "generica",
                                                            "azioni": [{"id": "luce", "titolo": "Accendi", "servizio": "light.turn_on", "entity_id": "light.portico"}]}, blocking=True)
    nuove = {x["token"]: x for x in ricevute[prima:]}
    ok(nuove.get(T_NUOVO, {}).get("immagine") == "/local/foto.jpg" and nuove[T_NUOVO].get("azioni", [{}])[0].get("servizio") == "light.turn_on", "servizio: foto e pulsante al telefono 0.15.0")
    ok(T_VECCHIO in nuove and not {"immagine", "azioni", "categoria", "telecamera"} & set(nuove[T_VECCHIO]), "servizio: al telefono 0.14.1 la notifica di sempre")
    for male, perche in [([{"id": "x", "titolo": "Disarma", "servizio": "alarm_control_panel.alarm_disarm", "entity_id": "alarm_control_panel.casa"}], "allarme"),
                         ([{"id": "x", "titolo": "Apri", "servizio": "cover.open_cover", "entity_id": "lock.porta"}], "dominio diverso"),
                         ([{"id": "Apri!", "titolo": "Apri"}], "id sbagliato"),
                         ([{"id": "a", "titolo": "A"}] * 2, "id doppio"),
                         ([{"id": f"a{i}", "titolo": "A"} for i in range(5)], "5 pulsanti")]:
        try:
            await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "x", "azioni": male}, blocking=True)
            ok(False, f"azioni sbagliate ({perche}) rifiutate")
        except (HomeAssistantError, Exception) as err:   # noqa: BLE001  vol.Invalid arriva come errore di convalida
            ok("azioni" in str(err) or "Invalid" in type(err).__name__, f"azioni sbagliate ({perche}) rifiutate")
    # «origine»: il garage già seguito con foto e «Chiudi» non arriva due volte al telefono 0.15.0
    prima = len(ricevute)
    await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "🚪 Garage finto aperta da 10 minuti", "origine": "cover.garage_finto"}, blocking=True)
    ok([x["token"] for x in ricevute[prima:]] == [T_VECCHIO], "origine del garage seguito: avviso semplice solo al telefono 0.14.1")
    prima = len(ricevute)
    await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "🚪 Porta finestra aperta", "origine": "binary_sensor.finestra_cucina"}, blocking=True)
    ok(len(ricevute) == prima + 2, "origine di un'altra porta: arriva a tutti e due")

    # 4) l'automazione della plancia con il modello di «origine» (come avvisi.js) passa la convalida e funziona
    hass.states.async_set("binary_sensor.contatto_garage", "off", {"device_class": "garage_door"})
    await async_setup_component(hass, "automation", {"automation": [{"id": "nduja_avvisi", "alias": "prova", "triggers": [
        {"trigger": "state", "entity_id": ["cover.garage_finto"], "to": "open", "id": "porta"}],
        "actions": [{"action": "nduja_dashboard.notifica_app", "data": {"titolo": "🌶️ 'Nduja", "testo": "{{ trigger.to_state.name }} aperta",
                                                                       "telefoni": [p_nuovo, p_vecchio], "critico": "{{ trigger.id in ['pericolo', 'allarme'] }}",
                                                                       "pagina": "{{ {'pericolo': 'sicurezza'}.get(trigger.id, 'home') }}",
                                                                       "origine": "{{ trigger.entity_id if trigger.id == 'porta' else '' }}"}}]}]})
    await hass.async_block_till_done()
    prima = len(ricevute)
    hass.states.async_set("cover.garage_finto", "open", {"device_class": "garage", "friendly_name": "Garage finto"})
    await hass.async_block_till_done()
    await asyncio.sleep(0.5)
    ok([x["token"] for x in ricevute[prima:]] == [T_VECCHIO], "automazione degli avvisi con «origine»: niente doppione al telefono 0.15.0")

    # 5) persona spenta di base
    hass.states.async_set("binary_sensor.giardino_persona", "off")
    an._dati(hass)["ricche"]["persona"]["voci"] = [{"sensore": "binary_sensor.giardino_persona", "camera": "camera.garage_finto", "nome": "Giardino"}]
    r.riparti()
    prima = len(ricevute)
    hass.states.async_set("binary_sensor.giardino_persona", "on")
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == prima, "persona spenta: niente")
    an._dati(hass)["ricche"]["persona"]["on"] = True
    r.riparti()
    hass.states.async_set("binary_sensor.giardino_persona", "off")
    hass.states.async_set("binary_sensor.giardino_persona", "on")
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == prima + 1 and ricevute[-1].get("categoria") == "persona" and ricevute[-1].get("immagine") == "camera.garage_finto", "persona accesa: foto e categoria persona")
    hass.states.async_set("binary_sensor.giardino_persona", "off")
    hass.states.async_set("binary_sensor.giardino_persona", "on")
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == prima + 1, "persona di nuovo entro la pausa: niente")

    # 6) senza telefoni 0.15.0 non parte niente di nuovo
    an.togli(hass, p_nuovo)
    hass.data[DOMAIN]["ricche"].ultimo.clear()
    prima = len(ricevute)
    hass.states.async_set("binary_sensor.citofono_finto_squillo", "off")
    hass.states.async_set("binary_sensor.citofono_finto_squillo", "on")
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    ok(len(ricevute) == prima, "solo telefoni con l'app vecchia: lo squillo non manda niente")

    await hass.async_stop()
    await sessione.close()
    await runner.cleanup()
    shutil.rmtree(cfg, ignore_errors=True)
    print("TUTTO OK" if not falliti else f"{falliti} PROVE FALLITE")
    sys.exit(1 if falliti else 0)


asyncio.run(main())
