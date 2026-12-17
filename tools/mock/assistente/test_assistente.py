"""Prove della parte Home Assistant dell'assistente (0.8.35, assistente.py) con un Home Assistant di prova.

    pip install pytest-homeassistant-custom-component
    python3 -m pytest tools/mock/assistente -q -p no:cacheprovider      (dalla radice del repo)

L'agente di conversazione è finto (si guarda cosa riceve: frase, utente, istruzioni in più); solo dati inventati.
"""
from __future__ import annotations

import inspect
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

import custom_components  # noqa: E402  (quello di prova di pytest-homeassistant: ci aggiungo la cartella del repo)

_REPO = str(Path(__file__).resolve().parents[3] / "custom_components")
if _REPO not in list(custom_components.__path__):
    custom_components.__path__.append(_REPO)

DOMAIN = "nduja_dashboard"
IA = "conversation.ia_finta"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


class Risultato:
    def __init__(self, testo):
        self.testo = testo

    def as_dict(self):
        return {"response": {"response_type": "action_done", "speech": {"plain": {"speech": self.testo}}, "data": {"targets": [], "success": [], "failed": []}},
                "conversation_id": "c1", "continue_conversation": False}


@pytest.fixture
def agente():
    chiamate = []

    async def finto(hass, text, conversation_id, context, language=None, agent_id=None, device_id=None, satellite_id=None, extra_system_prompt=None):
        chiamate.append({"text": text, "agent_id": agent_id, "extra": extra_system_prompt, "user_id": context.user_id, "conv": conversation_id})
        return Risultato("Fatto: " + text)

    with patch("homeassistant.components.conversation.async_converse", finto):
        yield chiamate


async def _avvia(hass, dati=None, hass_storage=None):
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "persistent_notification", {})
    if dati is not None:
        hass_storage[f"{DOMAIN}.assistente"] = {"version": 1, "minor_version": 1, "key": f"{DOMAIN}.assistente", "data": dati}
    entry = MockConfigEntry(domain=DOMAIN, data={}, title="'Nduja")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def _ws(ws, n, **msg):
    await ws.send_json({"id": n, **msg})
    return await ws.receive_json()


def _notifiche(hass):
    from homeassistant.components import persistent_notification as pn
    return {k: v["message"] for k, v in pn._async_get_or_create_notifications(hass).items()} if hasattr(pn, "_async_get_or_create_notifications") \
        else {k: v["message"] for k, v in hass.data[pn.DOMAIN].items()}


async def test_home_assistant_accetta_le_istruzioni():
    """La funzione vera di Home Assistant ha il campo extra_system_prompt (il websocket conversation/process no)."""
    from homeassistant.components import conversation
    assert "extra_system_prompt" in inspect.signature(conversation.async_converse).parameters


async def test_regole_ricordi_e_domande(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token, agente):
    await _avvia(hass)
    ws = await hass_ws_client(hass)
    m = await _ws(ws, 1, type=f"{DOMAIN}/assistente_regole", regole="Di notte luci al 30 %\n\n  Buonanotte = tutto spento  ")
    assert m["success"] and m["result"]["regole"] == "Di notte luci al 30 %\nBuonanotte = tutto spento"
    m = await _ws(ws, 2, type=f"{DOMAIN}/assistente_ricordo", azione="aggiungi", testo="il gatto si chiama Micio")
    rid = m["result"]["ricordi"][0]["id"]
    assert m["result"]["ricordi"][0]["data"] == dt_util.now().date().isoformat()
    # con un'IA: regole e ricordi come istruzioni in più, la frase resta pulita
    m = await _ws(ws, 3, type=f"{DOMAIN}/assistente_chiedi", text="spegni la cucina", agent_id=IA, language="it")
    assert m["success"] and m["result"]["nduja_regole"] == "istruzioni" and m["result"]["response"]["speech"]["plain"]["speech"] == "Fatto: spegni la cucina"
    c = agente[-1]
    assert c["text"] == "spegni la cucina" and "Di notte luci al 30 %" in c["extra"] and "il gatto si chiama Micio" in c["extra"] and c["user_id"]
    # agente di Home Assistant: niente istruzioni
    m = await _ws(ws, 4, type=f"{DOMAIN}/assistente_chiedi", text="accendi", agent_id="conversation.home_assistant")
    assert m["result"]["nduja_regole"] == "" and agente[-1]["extra"] is None
    # chi non è amministratore: dice «ricordati» e «dimentica», ma non cambia regole né ricordi
    ws2 = await hass_ws_client(hass, hass_read_only_access_token)
    assert not (await _ws(ws2, 1, type=f"{DOMAIN}/assistente_regole", regole="x"))["success"]
    assert not (await _ws(ws2, 2, type=f"{DOMAIN}/assistente_ricordo", azione="cambia", ricordo=rid, testo="x"))["success"]
    assert (await _ws(ws2, 3, type=f"{DOMAIN}/assistente_ricordo", azione="aggiungi", testo="la chiave è nel vaso"))["success"]
    m = await _ws(ws, 5, type=f"{DOMAIN}/assistente_ricordo", azione="cambia", ricordo=rid, testo="il gatto si chiama Fufi")
    assert m["result"]["ricordi"][0]["testo"] == "il gatto si chiama Fufi"
    m = await _ws(ws2, 4, type=f"{DOMAIN}/assistente_ricordo", azione="togli", ricordo=rid)
    assert m["success"] and [r["testo"] for r in m["result"]["ricordi"]] == ["la chiave è nel vaso"]
    # massimo 50
    for i in range(49):
        await _ws(ws, 10 + i, type=f"{DOMAIN}/assistente_ricordo", azione="aggiungi", testo=f"ricordo {i}")
    assert (await _ws(ws, 99, type=f"{DOMAIN}/assistente_ricordo", azione="aggiungi", testo="troppi"))["error"]["code"] == "too_many"


async def test_comandi_a_tempo(hass: HomeAssistant, hass_ws_client, agente):
    await _avvia(hass)
    ws = await hass_ws_client(hass)
    await _ws(ws, 1, type=f"{DOMAIN}/assistente_regole", regole="Una regola")
    adesso = dt_util.utcnow()
    assert (await _ws(ws, 2, type=f"{DOMAIN}/assistente_comando", azione="aggiungi", frase="spegni", quando=(adesso - timedelta(minutes=1)).isoformat()))["error"]["code"] == "invalid_time"
    assert (await _ws(ws, 3, type=f"{DOMAIN}/assistente_comando", azione="aggiungi", frase="spegni", quando=(adesso + timedelta(days=8)).isoformat()))["error"]["code"] == "invalid_time"
    m = await _ws(ws, 4, type=f"{DOMAIN}/assistente_comando", azione="aggiungi", frase="Spegni la luce della cucina", quando=(adesso + timedelta(minutes=10)).isoformat(),
                  agent_id=IA, language="it", pipeline="IA")
    assert m["success"] and len(m["result"]["comandi"]) == 1 and "user_id" not in m["result"]["comandi"][0]
    m = await _ws(ws, 5, type=f"{DOMAIN}/assistente_comando", azione="aggiungi", frase="Chiudi le tapparelle", quando=(adesso + timedelta(minutes=20)).isoformat())
    togli = m["result"]["nuovo"]
    assert (await _ws(ws, 6, type=f"{DOMAIN}/assistente_comando", azione="togli", comando=togli))["success"]
    async_fire_time_changed(hass, adesso + timedelta(minutes=10, seconds=1))
    await hass.async_block_till_done()
    assert [c["text"] for c in agente] == ["Spegni la luce della cucina"] and "Una regola" in agente[0]["extra"] and agente[0]["user_id"]
    assert hass.data[DOMAIN]["assistente"]["comandi"] == []
    assert any("Spegni la luce della cucina" in v for v in _notifiche(hass).values())
    async_fire_time_changed(hass, adesso + timedelta(minutes=21))
    await hass.async_block_till_done()
    assert len(agente) == 1   # quello annullato non parte


async def test_dopo_un_riavvio(hass: HomeAssistant, hass_storage, agente):
    adesso = dt_util.utcnow()
    await _avvia(hass, {"regole": "", "ricordi": [], "comandi": [
        {"id": "aaaaaa1", "frase": "Accendi il portico", "quando": (adesso - timedelta(minutes=5)).isoformat(), "user_id": None},
        {"id": "bbbbbb2", "frase": "Apri le tapparelle", "quando": (adesso - timedelta(hours=2)).isoformat(), "user_id": None},
        {"id": "cccccc3", "frase": "Spegni la TV", "quando": (adesso + timedelta(hours=1)).isoformat(), "user_id": None}]}, hass_storage)
    async_fire_time_changed(hass, adesso + timedelta(seconds=30))
    await hass.async_block_till_done()
    assert [c["text"] for c in agente] == ["Accendi il portico"]   # in ritardo di poco: parte; di due ore: saltato
    assert any("Apri le tapparelle" in v and ("spento" in v or "was off" in v) for v in _notifiche(hass).values())
    assert [c["id"] for c in hass.data[DOMAIN]["assistente"]["comandi"]] == ["cccccc3"]
    async_fire_time_changed(hass, adesso + timedelta(hours=1, seconds=1))
    await hass.async_block_till_done()
    assert [c["text"] for c in agente] == ["Accendi il portico", "Spegni la TV"]
