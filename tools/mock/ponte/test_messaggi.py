"""Prove dei 📨 messaggi delle automazioni anche sull'app (0.8.40) con un Home Assistant di prova e il ponte finto.

    pip install pytest-homeassistant-custom-component home-assistant-frontend
    python3 -m pytest tools/mock/ponte -q -p no:cacheprovider -o asyncio_mode=auto      (dalla radice del repo)

Automazioni finte che chiamano telegram_bot.send_message e notify.qualcosa (servizi finti registrati qui: nessun invio vero),
uno script chiamato da un'automazione, l'automazione «nduja_avvisi» di 'Nduja e un messaggio senza automazione.
Controllo: elenco, tutto spento di base, interruttore per automazione e generale, a chi, anti-raffica, testo pulito.
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from aiohttp.test_utils import TestServer
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

sys.path.insert(0, str(Path(__file__).parent))
import ponte_finto  # noqa: E402
import custom_components  # noqa: E402

_REPO = str(Path(__file__).resolve().parents[3] / "custom_components")
if _REPO not in list(custom_components.__path__):
    custom_components.__path__.append(_REPO)

DOMAIN = "nduja_dashboard"
TEL1 = "ab" * 32
TEL2 = "cd" * 32


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


@pytest.fixture
async def ponte(socket_enabled):
    ponte_finto.RICEVUTE.clear()
    srv = TestServer(ponte_finto.app(), host="127.0.0.1")
    await srv.start_server()
    import importlib
    importlib.import_module(f"custom_components.{DOMAIN}.app_notifiche")
    with patch(f"custom_components.{DOMAIN}.app_notifiche.PONTE_NOTIFICHE", str(srv.make_url("/invia"))):
        yield ponte_finto.RICEVUTE
    await srv.close()


@pytest.fixture
async def casa(hass: HomeAssistant, ponte):
    chiamate = []

    async def finto(call):
        chiamate.append((call.domain, call.service, dict(call.data)))

    hass.services.async_register("telegram_bot", "send_message", finto)
    hass.services.async_register("notify", "qualcosa", finto)
    hass.services.async_register("notify", "persistent_notification", finto)
    hass.services.async_register("light", "turn_on", finto)
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "script", {"script": {
        "buongiorno": {"alias": "Buongiorno finto", "sequence": [{"action": "notify.qualcosa", "data": {"message": "Buongiorno da script"}}]}}})
    assert await async_setup_component(hass, "automation", {"automation": [
        {"id": "a1", "alias": "Cancello finto", "triggers": [{"trigger": "event", "event_type": "prova_cancello"}],
         "actions": [{"action": "light.turn_on"},
                     {"action": "telegram_bot.send_message", "data": {"title": "*Cancello*", "message": "Il cancello è <b>aperto</b> da _10_ minuti [vedi](http://esempio.invalid)"}}]},
        {"id": "a2", "alias": "Lavatrice finta", "triggers": [{"trigger": "event", "event_type": "prova_lavatrice"}],
         "actions": [{"if": [{"condition": "template", "value_template": "{{ true }}"}],
                      "then": [{"action": "notify.qualcosa", "data": {"message": "La lavatrice ha finito"}}]}]},
        {"id": "a3", "alias": "Chiama lo script", "triggers": [{"trigger": "event", "event_type": "prova_script"}],
         "actions": [{"action": "script.buongiorno"}]},
        {"id": "nduja_avvisi", "alias": "'Nduja avvisi finti", "triggers": [{"trigger": "event", "event_type": "prova_nduja"}],
         "actions": [{"action": "notify.qualcosa", "data": {"message": "avviso di 'Nduja"}}]},
        {"id": "a4", "alias": "Solo luci", "triggers": [{"trigger": "event", "event_type": "prova_luci"}],
         "actions": [{"action": "light.turn_on"}, {"action": "notify.persistent_notification", "data": {"message": "x"}}]},
    ]})
    entry = MockConfigEntry(domain=DOMAIN, data={}, title="'Nduja")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return chiamate


async def _tel(hass_client, token, nome):
    c = await hass_client()
    r = await c.post(f"/api/{DOMAIN}/app_token", json={"token": token, "nome": nome, "modello": "iPhone", "app": "it.esempio.prova",
                                                     "versione": "0.13.0", "ambiente": "production"})
    return (await r.json())["id"]


async def _scatta(hass, evento):
    hass.bus.async_fire(evento)
    await hass.async_block_till_done()
    await hass.async_block_till_done()


async def _ws(ws, n, **m):
    await ws.send_json({"id": n, **m})
    r = await ws.receive_json()
    assert r["success"], r
    return r["result"]


def test_pulisci():
    from custom_components.nduja_dashboard.messaggi import pulisci
    assert pulisci("Il cancello è <b>aperto</b> da _10_ minuti [vedi](http://x.invalid)") == "Il cancello è aperto da 10 minuti vedi"
    assert pulisci("*Grassetto* e sensor_temp_x e 3 * 4") == "Grassetto e sensor_temp_x e 3 * 4"
    assert pulisci("Prezzo 10\\.5 \\- ok") == "Prezzo 10.5 - ok"
    assert pulisci("a &amp; b<br>c") == "a & b\nc"
    assert len(pulisci("x" * 900)) == 600


async def test_elenco_e_spento_di_base(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte):
    await _tel(hass_client, TEL1, "iPhone di Prova")
    ws = await hass_ws_client(hass)
    r = await _ws(ws, 1, type=f"{DOMAIN}/app_messaggi")
    voci = {v["chiave"]: v for v in r["voci"]}
    assert set(voci) == {"automation.cancello_finto", "automation.lavatrice_finta", "script.buongiorno"}   # niente 'Nduja, niente «solo luci»
    assert voci["automation.cancello_finto"]["azioni"] == ["telegram_bot.send_message"]
    assert voci["automation.lavatrice_finta"]["azioni"] == ["notify.qualcosa"]
    assert not r["tutti"]["on"] and not any(v["on"] for v in r["voci"])
    # di base niente parte, ma le chiamate vere partono sempre
    await _scatta(hass, "prova_cancello")
    await _scatta(hass, "prova_lavatrice")
    assert ponte == []
    assert [c[1] for c in casa if c[0] != "light"] == ["send_message", "qualcosa"]


async def test_per_automazione(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte):
    p1 = await _tel(hass_client, TEL1, "iPhone di Prova")
    p2 = await _tel(hass_client, TEL2, "iPad di Prova")
    ws = await hass_ws_client(hass)
    r = await _ws(ws, 1, type=f"{DOMAIN}/app_messaggi_scelte", chiave="automation.cancello_finto", on=True)
    assert {v["chiave"]: v["on"] for v in r["voci"]}["automation.cancello_finto"] is True
    await _scatta(hass, "prova_cancello")
    await _scatta(hass, "prova_lavatrice")   # questa è spenta
    assert len(ponte) == 2 and {x["token"] for x in ponte} == {TEL1, TEL2}
    assert ponte[0]["titolo"] == "Cancello" and ponte[0]["testo"] == "Il cancello è aperto da 10 minuti vedi" and ponte[0]["pagina"] == "home"
    # anti-raffica: lo stesso messaggio entro 30 s non riparte
    await _scatta(hass, "prova_cancello")
    assert len(ponte) == 2
    # a un telefono solo
    await _ws(ws, 2, type=f"{DOMAIN}/app_messaggi_scelte", chiave="automation.lavatrice_finta", on=True, telefoni=[p2])
    await _scatta(hass, "prova_lavatrice")
    assert len(ponte) == 3 and ponte[-1]["token"] == TEL2 and ponte[-1]["titolo"] == "Lavatrice finta" and ponte[-1]["testo"] == "La lavatrice ha finito"
    assert p1 != p2


async def test_generale_script_nduja_e_altri(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte):
    await _tel(hass_client, TEL1, "iPhone di Prova")
    ws = await hass_ws_client(hass)
    await _ws(ws, 1, type=f"{DOMAIN}/app_messaggi_scelte", chiave="tutti", on=True)
    await _ws(ws, 2, type=f"{DOMAIN}/app_messaggi_scelte", chiave="automation.lavatrice_finta", on=False)   # eccezione
    await _scatta(hass, "prova_lavatrice")
    assert ponte == []
    await _scatta(hass, "prova_script")   # lo script chiamato da un'automazione conta per l'automazione
    assert len(ponte) == 1 and ponte[0]["titolo"] == "Chiama lo script" and ponte[0]["testo"] == "Buongiorno da script"
    await _scatta(hass, "prova_nduja")   # l'automazione di 'Nduja non si rimanda
    await _scatta(hass, "prova_luci")    # persistent_notification non è un messaggio
    assert len(ponte) == 1
    # senza automazione (Strumenti per sviluppatori, Node-RED…): «Altri messaggi», spento anche con «tutti»
    await hass.services.async_call("notify", "qualcosa", {"message": "da fuori"}, blocking=True)
    await hass.async_block_till_done()
    assert len(ponte) == 1
    r = await _ws(ws, 3, type=f"{DOMAIN}/app_messaggi")
    assert r["altri"]["azioni"] == ["notify.qualcosa"] and r["altri"]["on"] is False
    await _ws(ws, 4, type=f"{DOMAIN}/app_messaggi_scelte", chiave="altri", on=True)
    await hass.services.async_call("notify", "qualcosa", {"message": "da fuori", "title": "Node"}, blocking=True)
    await hass.async_block_till_done()
    assert ponte[-1]["titolo"] == "Node" and ponte[-1]["testo"] == "da fuori"
    # verso le entità notify.nduja_… no (sono già l'app)
    n = len(ponte)
    await hass.services.async_call("notify", "send_message", {"entity_id": "notify.nduja_iphone_di_prova", "message": "diretto"}, blocking=True)
    await hass.async_block_till_done()
    assert len(ponte) == n + 1 and ponte[-1]["testo"] == "diretto"   # uno solo: quello dell'entità, non rimandato
    # torna a seguire «tutti»
    r = await _ws(ws, 5, type=f"{DOMAIN}/app_messaggi_scelte", chiave="automation.lavatrice_finta", on=None)
    assert {v["chiave"]: v for v in r["voci"]}["automation.lavatrice_finta"]["scelta"] is None


async def test_senza_telefoni_niente(hass: HomeAssistant, casa, hass_ws_client, ponte):
    ws = await hass_ws_client(hass)
    await _ws(ws, 1, type=f"{DOMAIN}/app_messaggi_scelte", chiave="tutti", on=True)
    await _scatta(hass, "prova_cancello")
    assert ponte == [] and hass.data[DOMAIN]["app"]["messaggi"]["visti"] == {}


async def test_solo_amministratori(hass: HomeAssistant, casa, hass_ws_client):
    utente = await hass.auth.async_create_user("Prova normale", group_ids=["system-users"])
    token = hass.auth.async_create_access_token(await hass.auth.async_create_refresh_token(utente, "https://example.com/app"))
    ws = await hass_ws_client(hass, token)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_messaggi"})
    assert not (await ws.receive_json())["success"]
    await ws.send_json({"id": 2, "type": f"{DOMAIN}/app_messaggi_scelte", "chiave": "tutti", "on": True})
    assert not (await ws.receive_json())["success"]
