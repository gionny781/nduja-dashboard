"""Prove delle notifiche dell'app «Nduja Casa» (0.8.33.1) con un Home Assistant di prova e il ponte finto.

    pip install pytest-homeassistant-custom-component
    python3 -m pytest tools/mock/ponte -q -p no:cacheprovider      (dalla radice del repo)

Solo dati inventati: token finti, telefoni finti.
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from aiohttp.test_utils import TestServer
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

sys.path.insert(0, str(Path(__file__).parent))
import ponte_finto  # noqa: E402
import custom_components  # noqa: E402  (quello di prova di pytest-homeassistant: ci aggiungo la cartella del repo)

_REPO = str(Path(__file__).resolve().parents[3] / "custom_components")
if _REPO not in list(custom_components.__path__):
    custom_components.__path__.append(_REPO)

DOMAIN = "nduja_dashboard"
OK1 = "ab" * 32
OK2 = "cd" * 32
OK3 = "ef" * 32
MORTO = "dead" + "0" * 60
CATTIVO = "bad" + "1" * 61


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


@pytest.fixture
async def ponte(socket_enabled):
    ponte_finto.RICEVUTE.clear()
    srv = TestServer(ponte_finto.app(), host="127.0.0.1")
    await srv.start_server()
    url = str(srv.make_url("/invia"))
    import importlib
    importlib.import_module(f"custom_components.{DOMAIN}.app_notifiche")
    with patch(f"custom_components.{DOMAIN}.app_notifiche.PONTE_NOTIFICHE", url):
        yield ponte_finto.RICEVUTE
    await srv.close()


@pytest.fixture
async def casa(hass: HomeAssistant, ponte):
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain=DOMAIN, data={}, title="'Nduja")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def _registra(client, token, nome="iPhone di Prova", app="it.esempio.prova"):
    r = await client.post(f"/api/{DOMAIN}/app_token", json={"token": token, "nome": nome, "modello": "iPhone", "app": app,
                                                          "versione": "0.11.0", "ambiente": "production"})
    return r.status, await r.json()


async def test_senza_app_niente(hass: HomeAssistant, casa):
    """Senza app: nessuna entità notify, il servizio non manda niente e non dà errore."""
    assert hass.states.async_entity_ids("notify") == []
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "ciao"}, blocking=True, return_response=True)
    assert r == {"inviate": 0, "esiti": {}}


async def test_vista_chiede_accesso(hass: HomeAssistant, casa, hass_client_no_auth):
    c = await hass_client_no_auth()
    r = await c.post(f"/api/{DOMAIN}/app_token", json={"token": OK1})
    assert r.status == 401
    assert DOMAIN not in str(hass.data[DOMAIN]["app"]["telefoni"])   # niente salvato


async def test_registra_e_manda(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte):
    c = await hass_client()
    st, b = await _registra(c, "nonvalido")
    assert st == 400
    st, b = await _registra(c, OK1)
    assert st == 200 and b["ok"]
    pid = b["id"]
    # stesso token: stesso telefono
    assert (await _registra(c, OK1))[1]["id"] == pid
    # token cambiato da iOS, stesso utente, nome e app: stesso telefono, token nuovo
    assert (await _registra(c, OK2))[1]["id"] == pid
    assert hass.data[DOMAIN]["app"]["telefoni"][pid]["token"] == OK2
    await hass.async_block_till_done()
    assert hass.states.get("notify.nduja_iphone_di_prova") is not None

    # un secondo telefono
    st, b2 = await _registra(c, OK3, nome="iPad di Prova")
    await hass.async_block_till_done()
    assert b2["id"] != pid and hass.states.get("notify.nduja_ipad_di_prova") is not None

    # servizio a un telefono solo (per entità), con pagina e critico
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"titolo": "Prova", "testo": "🧺 La lavatrice ha finito", "pagina": "elettrodomestici",
                                                                "critico": True, "telefoni": ["notify.nduja_iphone_di_prova"]}, blocking=True, return_response=True)
    assert r["inviate"] == 1 and r["esiti"] == {pid: "ok"}
    assert ponte[-1] == {"token": OK2, "titolo": "Prova", "testo": "🧺 La lavatrice ha finito", "pagina": "elettrodomestici",
                         "suono": True, "gruppo": "avvisi", "critico": True}
    # a tutti
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "ciao"}, blocking=True, return_response=True)
    assert r["inviate"] == 2
    # entità notify con notify.send_message
    await hass.services.async_call("notify", "send_message", {"entity_id": "notify.nduja_ipad_di_prova", "title": "T", "message": "M"}, blocking=True)
    assert ponte[-1]["token"] == OK3 and ponte[-1]["titolo"] == "T" and ponte[-1]["testo"] == "M" and ponte[-1]["pagina"] == "home"

    # plancia: elenco senza token, prova, ore di silenzio
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_telefoni"})
    m = await ws.receive_json()
    assert m["success"] and len(m["result"]["telefoni"]) == 2
    assert OK2 not in str(m) and OK3 not in str(m)
    assert {x["entita"] for x in m["result"]["telefoni"]} == {"notify.nduja_iphone_di_prova", "notify.nduja_ipad_di_prova"}
    await ws.send_json({"id": 2, "type": f"{DOMAIN}/app_prova"})
    m = await ws.receive_json()
    assert not m["success"]   # manca l'id del telefono
    await ws.send_json({"id": 3, "type": f"{DOMAIN}/app_silenzio", "on": True, "da": "00:00", "a": "23:59"})
    assert (await ws.receive_json())["success"]
    await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "zitto", "telefoni": [pid]}, blocking=True)
    assert ponte[-1]["suono"] is False
    await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "fumo!", "critico": True, "telefoni": [pid]}, blocking=True)
    assert ponte[-1]["suono"] is True

    # togli dalla plancia: sparisce anche l'entità
    await ws.send_json({"id": 4, "type": f"{DOMAIN}/app_togli", "telefono": b2["id"]})
    assert (await ws.receive_json())["success"]
    await hass.async_block_till_done()
    assert hass.states.get("notify.nduja_ipad_di_prova") is None
    assert er.async_get(hass).async_get("notify.nduja_ipad_di_prova") is None


async def test_prova_dalla_plancia(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte):
    c = await hass_client()
    pid = (await _registra(c, OK1))[1]["id"]
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_prova", "telefono": pid})
    m = await ws.receive_json()
    assert m["success"] and m["result"]["esito"] == "ok"
    assert ponte[-1]["pagina"] == "impostazioni" and ponte[-1]["token"] == OK1


async def test_app_tolta_410(hass: HomeAssistant, casa, hass_client, ponte):
    c = await hass_client()
    pid = (await _registra(c, MORTO, nome="Vecchio iPhone"))[1]["id"]
    await hass.async_block_till_done()
    assert hass.states.get("notify.nduja_vecchio_iphone") is not None
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "ci sei?"}, blocking=True, return_response=True)
    assert r["esiti"] == {pid: "tolto"}
    await hass.async_block_till_done()
    assert pid not in hass.data[DOMAIN]["app"]["telefoni"]
    assert hass.states.get("notify.nduja_vecchio_iphone") is None


async def test_errore_del_ponte(hass: HomeAssistant, casa, hass_client, ponte):
    c = await hass_client()
    pid = (await _registra(c, CATTIVO))[1]["id"]
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "x"}, blocking=True, return_response=True)
    assert r["esiti"] == {pid: "errore: BadDeviceToken"} and r["inviate"] == 0
    assert hass.data[DOMAIN]["app"]["telefoni"][pid]["ultimo"]["esito"] == "errore: BadDeviceToken"   # resta, con l'errore


async def test_utente_normale_vede_solo_i_suoi(hass: HomeAssistant, casa, hass_client, hass_ws_client, hass_admin_user, ponte):
    c = await hass_client()
    pid = (await _registra(c, OK1))[1]["id"]   # del primo utente (amministratore)
    utente = await hass.auth.async_create_user("Prova normale", group_ids=["system-users"])
    refresh = await hass.auth.async_create_refresh_token(utente, "https://example.com/app")
    token = hass.auth.async_create_access_token(refresh)
    # registra il suo telefono
    c2 = await hass_client(token)
    st, b = await _registra(c2, OK3, nome="Telefono normale")
    assert st == 200
    ws = await hass_ws_client(hass, token)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_telefoni"})
    m = await ws.receive_json()
    assert [x["id"] for x in m["result"]["telefoni"]] == [b["id"]]
    await ws.send_json({"id": 2, "type": f"{DOMAIN}/app_togli", "telefono": pid})
    assert not (await ws.receive_json())["success"]   # non può togliere quello di un altro
    await ws.send_json({"id": 3, "type": f"{DOMAIN}/app_silenzio", "on": True, "da": "22:00", "a": "07:00"})
    assert not (await ws.receive_json())["success"]   # solo amministratori
    # il servizio per persona: una persona collegata al suo utente
    assert await async_setup_component(hass, "person", {"person": [{"id": "p1", "name": "Persona Finta", "user_id": utente.id}]})
    await hass.async_block_till_done()
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "solo a te", "persone": ["person.persona_finta"]}, blocking=True, return_response=True)
    assert r["esiti"] == {b["id"]: "ok"}


async def test_riavvio_ricarica(hass: HomeAssistant, casa, hass_client):
    c = await hass_client()
    pid = (await _registra(c, OK1))[1]["id"]
    assert await hass.config_entries.async_reload(casa.entry_id)
    await hass.async_block_till_done()
    assert hass.states.get("notify.nduja_iphone_di_prova") is not None
    assert pid in hass.data[DOMAIN]["app"]["telefoni"]


async def test_automazione_avvisi(hass: HomeAssistant, casa, hass_client, ponte):
    """L'azione che la plancia mette nell'automazione «'Nduja · avvisi» (avvisi.js): pagina e critico da template."""
    c = await hass_client()
    pid = (await _registra(c, OK1))[1]["id"]
    assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"fumo_finto": {"name": "Fumo finto"}}})
    assert await async_setup_component(hass, "automation", {"automation": [{
        "id": "nduja_avvisi", "alias": "prova",
        "triggers": [{"trigger": "state", "entity_id": "input_boolean.fumo_finto", "to": "on", "id": "pericolo"}],
        "actions": [{"action": f"{DOMAIN}.notifica_app", "data": {
            "titolo": "🌶️ 'Nduja", "testo": "{% set n = trigger.to_state.name %}🚨 {{ n }}: rilevato!", "telefoni": [pid],
            "critico": "{{ trigger.id in ['pericolo', 'allarme'] }}",
            "pagina": "{{ {\"pericolo\":\"sicurezza\",\"elettro\":\"elettrodomestici\"}.get(trigger.id, 'home') }}"}}]}]})
    await hass.async_block_till_done()
    await hass.services.async_call("input_boolean", "turn_on", {"entity_id": "input_boolean.fumo_finto"}, blocking=True)
    await hass.async_block_till_done()
    assert ponte[-1]["testo"] == "🚨 Fumo finto: rilevato!" and ponte[-1]["pagina"] == "sicurezza" and ponte[-1]["critico"] is True


async def test_ponte_bloccato_o_senza_chiave(hass: HomeAssistant, casa, hass_client, ponte):
    """0.8.33.2: pagina d'errore di Netlify (non JSON) e ponte che dice il motivo."""
    c = await hass_client()
    p1 = (await _registra(c, "ba5e" + "2" * 60, nome="Telefono A"))[1]["id"]
    p2 = (await _registra(c, "fa11" + "3" * 60, nome="Telefono B"))[1]["id"]
    r = await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "x"}, blocking=True, return_response=True)
    assert r["esiti"][p1] == "errore: il ponte non risponde bene (HTTP 502)"
    assert r["esiti"][p2].startswith("errore: chiave Apple non valida")
    assert p1 in hass.data[DOMAIN]["app"]["telefoni"] and p2 in hass.data[DOMAIN]["app"]["telefoni"]   # non si dimenticano
