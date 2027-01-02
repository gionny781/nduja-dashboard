"""Prove della 0.8.50: 📱 automazioni «solo sull'app» con un Home Assistant di prova vero (automations.yaml, l'interfaccia
/api/config/automation/config/<id> che usa anche la plancia), il ponte finto e js/messaggiapp.js eseguito con node.

    pip install pytest-homeassistant-custom-component home-assistant-frontend
    python3 -m pytest tools/mock/ponte/test_messaggi_app.py -q -p no:cacheprovider -o asyncio_mode=auto      (dalla radice del repo)

Controllo (come la plancia: copia salvata prima di scrivere, confronto prima di rimettere):
- andata e ritorno App ↔ Telegram: automations.yaml torna identico byte per byte e l'automazione manda di nuovo a Telegram;
- in «App» il messaggio arriva all'app (testo ripulito, titolo, a chi scelto nella pagina) e Telegram non parte;
- più azioni di messaggio nella stessa automazione (dentro if/then, choose, in fila): cambiate tutte, rimesse tutte;
- automazione scritta a mano in configuration.yaml: non modificabile (niente id nel file, l'interfaccia risponde 404);
- automazione cambiata a mano dopo il passaggio: il confronto lo vede e non si sovrascrive niente;
- testo in un modello e risposta usata dopo: non si cambia niente.
"""
from __future__ import annotations

import json
import shutil
import subprocess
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

RADICE = Path(__file__).resolve().parents[3]
_REPO = str(RADICE / "custom_components")
if _REPO not in list(custom_components.__path__):
    custom_components.__path__.append(_REPO)

DOMAIN = "nduja_dashboard"
MODULO = RADICE / "custom_components/nduja_dashboard/frontend/js/messaggiapp.js"
TEL1 = "ab" * 32
TEL2 = "cd" * 32
NODE = shutil.which("node")

AUTOMAZIONI = [
    {"id": "t1", "alias": "Cancello aperto finto", "description": "",
     "triggers": [{"trigger": "event", "event_type": "prova_cancello"}], "conditions": [],
     "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.finta"}},
                 {"action": "telegram_bot.send_message", "metadata": {},
                  "data": {"title": "*Cancello*", "message": "Il cancello è <b>aperto</b> da {{ 5 * 2 }} minuti", "target": [123]}}],
     "mode": "single"},
    {"id": "t2", "alias": "Tre messaggi finti", "description": "",
     "triggers": [{"trigger": "event", "event_type": "prova_tre"}], "conditions": [],
     "actions": [{"if": [{"condition": "template", "value_template": "{{ true }}"}],
                  "then": [{"action": "notify.qualcosa", "data": {"message": "Primo"}, "alias": "dentro if"}]},
                 {"choose": [{"conditions": [], "sequence": [{"action": "telegram_bot.send_message", "data": {"message": "Secondo"}}]}]},
                 {"action": "notify.altro", "target": {"entity_id": "notify.finto"}, "data": {"message": "Terzo", "title": "T3"},
                  "continue_on_error": True}],
     "mode": "queued"},
    {"id": "t3", "alias": "Testo in un modello", "triggers": [{"trigger": "event", "event_type": "prova_modello"}],
     "actions": [{"action": "notify.qualcosa", "data": "{{ {'message': 'x'} }}"}]},
    {"id": "t4", "alias": "Con risposta", "triggers": [{"trigger": "event", "event_type": "prova_risposta"}],
     "actions": [{"action": "telegram_bot.send_message", "data": {"message": "x"}, "response_variable": "r"}]},
]
A_MANO = {"alias": "Scritta a mano", "triggers": [{"trigger": "event", "event_type": "prova_mano"}],
          "actions": [{"action": "telegram_bot.send_message", "data": {"message": "A mano"}}]}


def js(funzione: str, *arg):
    """Esegue una funzione di messaggiapp.js con node e restituisce il risultato."""
    codice = f"import('{MODULO.as_uri()}').then(m => process.stdout.write(JSON.stringify(m.{funzione}(...JSON.parse(process.argv[1])))))"
    r = subprocess.run([NODE, "--input-type=module", "-e", codice, json.dumps(arg)], capture_output=True, text=True, check=True, timeout=30)
    return json.loads(r.stdout)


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
async def casa(hass: HomeAssistant, ponte, tmp_path, hass_client):
    chiamate = []

    async def finto(call):
        chiamate.append((call.domain, call.service, dict(call.data)))

    for d, s in (("telegram_bot", "send_message"), ("notify", "qualcosa"), ("notify", "altro"), ("light", "turn_on")):
        hass.services.async_register(d, s, finto)
    hass.config.config_dir = str(tmp_path)
    from homeassistant.util.yaml import dump
    (tmp_path / "configuration.yaml").write_text("automation: !include automations.yaml\nautomation manual:\n" +
                                                 "\n".join("  " + r for r in dump([A_MANO]).splitlines()) + "\n")
    (tmp_path / "automations.yaml").write_text("[]\n")
    assert await async_setup_component(hass, "http", {})
    from homeassistant import config as conf_util
    assert await async_setup_component(hass, "automation", await conf_util.async_hass_config_yaml(hass))
    assert await async_setup_component(hass, "config", {})
    entry = MockConfigEntry(domain=DOMAIN, data={}, title="'Nduja")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    c = await hass_client()
    for a in AUTOMAZIONI:   # scritte con l'interfaccia di Home Assistant, come quelle fatte a mano dall'utente
        r = await c.post(f"/api/config/automation/config/{a['id']}", json={k: v for k, v in a.items() if k != "id"})
        assert r.status == 200, await r.text()
        await hass.async_block_till_done()
    return chiamate


async def _tel(hass_client, token, nome):
    c = await hass_client()
    r = await c.post(f"/api/{DOMAIN}/app_token", json={"token": token, "nome": nome, "modello": "iPhone", "app": "it.esempio.prova",
                                                     "versione": "0.13.0", "ambiente": "production"})
    return (await r.json())["id"]


async def _scatta(hass, evento):
    hass.bus.async_fire(evento)
    for _ in range(4):
        await hass.async_block_till_done()


async def _ws(ws, n, ok=True, **m):
    await ws.send_json({"id": n, **m})
    r = await ws.receive_json()
    assert r["success"] is ok, r
    return r["result"] if ok else r["error"]


async def _get(c, cid):
    r = await c.get(f"/api/config/automation/config/{cid}")
    return r.status, (await r.json() if r.status == 200 else None)


async def _post(c, hass, cid, cfg):
    r = await c.post(f"/api/config/automation/config/{cid}", json=cfg)
    assert r.status == 200, await r.text()
    await hass.async_block_till_done()


async def _in_app(hass, c, ws, n, chiave, cid):
    """Come fa la plancia (appnotifiche.js, versoApp): leggi, converti, salva la copia, scrivi, rileggi."""
    st, prima = await _get(c, cid)
    assert st == 200
    conv = js("converti", prima, hass.states.get(chiave).name)
    assert "cfg" in conv, conv
    await _ws(ws, n, type=f"{DOMAIN}/app_messaggi_copia", chiave=chiave, azione="salva", config_id=cid, prima=prima, dopo=conv["cfg"], azioni=conv["azioni"])
    await _post(c, hass, cid, conv["cfg"])
    _, letta = await _get(c, cid)
    assert js("uguali", letta, conv["cfg"])
    return prima, conv


async def _indietro(hass, c, ws, n, chiave, cid):
    """Come la plancia: rilegge, confronta con «dopo», rimette «prima», ricontrolla, toglie la copia. False = cambiata a mano."""
    copia = await _ws(ws, n, type=f"{DOMAIN}/app_messaggi_copia", chiave=chiave, azione="leggi")
    _, ora = await _get(c, cid)
    if not js("uguali", ora, copia["dopo"]):
        await _ws(ws, n + 1, type=f"{DOMAIN}/app_messaggi_copia", chiave=chiave, azione="cambiata")
        return False
    await _post(c, hass, cid, copia["prima"])
    _, letta = await _get(c, cid)
    assert js("uguali", letta, copia["prima"])
    await _ws(ws, n + 2, type=f"{DOMAIN}/app_messaggi_copia", chiave=chiave, azione="togli")
    return True


@pytest.mark.skipif(NODE is None, reason="serve node")
async def test_andata_e_ritorno(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, tmp_path):
    await _tel(hass_client, TEL1, "iPhone di Prova")
    p2 = await _tel(hass_client, TEL2, "iPad di Prova")
    c, ws = await hass_client(), await hass_ws_client(hass)
    file_prima = (tmp_path / "automations.yaml").read_bytes()
    r = await _ws(ws, 1, type=f"{DOMAIN}/app_messaggi")
    V = {v["chiave"]: v for v in r["voci"]}
    assert V["automation.cancello_aperto_finto"]["modificabile"] and V["automation.cancello_aperto_finto"]["modo"] == "telegram"
    assert V["automation.scritta_a_mano"]["modificabile"] is False   # in configuration.yaml: il tasto «App» è grigio
    assert V["automation.cancello_aperto_finto"]["fermo"] == "" and V["automation.scritta_a_mano"]["fermo"] == "yaml"
    assert V["automation.con_risposta"]["fermo"] == "risposta" and V["automation.cancello_aperto_finto"]["persi"] == ""
    assert (await _get(c, "scritta_a_mano"))[0] == 404 and r["solo_app"] == 0

    # di base: Telegram, niente all'app
    await _scatta(hass, "prova_cancello")
    assert [x[1] for x in casa if x[0] == "telegram_bot"] == ["send_message"] and ponte == []

    # 📱 App: l'automazione cambia, Telegram non parte più, l'app riceve (solo all'iPad scelto nella pagina)
    await _ws(ws, 2, type=f"{DOMAIN}/app_messaggi_scelte", chiave="automation.cancello_aperto_finto", telefoni=[p2])
    prima, conv = await _in_app(hass, c, ws, 3, "automation.cancello_aperto_finto", "t1")
    assert conv["n"] == 1 and conv["azioni"] == ["telegram_bot.send_message"]
    nuova = conv["cfg"]["actions"][1]
    assert nuova == {"action": "nduja_dashboard.notifica_app",
                     "data": {"testo": "Il cancello è <b>aperto</b> da {{ 5 * 2 }} minuti", "titolo": "*Cancello*", "tipo": "messaggi"}}
    assert conv["cfg"]["actions"][0] == prima["actions"][0]
    casa.clear()
    await _scatta(hass, "prova_cancello")
    assert [x for x in casa if x[0] == "telegram_bot"] == []
    assert len(ponte) == 1 and ponte[0]["token"] == TEL2
    assert ponte[0]["titolo"] == "Cancello" and ponte[0]["testo"] == "Il cancello è aperto da 10 minuti", ponte[0]
    r = await _ws(ws, 6, type=f"{DOMAIN}/app_messaggi")
    v = {v["chiave"]: v for v in r["voci"]}["automation.cancello_aperto_finto"]
    assert v["modo"] == "app" and v["azioni"] == ["telegram_bot.send_message"] and r["solo_app"] == 1

    # una seconda copia sopra la prima è rifiutata
    e = await _ws(ws, 7, ok=False, type=f"{DOMAIN}/app_messaggi_copia", chiave="automation.cancello_aperto_finto", azione="salva", config_id="t1", prima={}, dopo={})
    assert e["code"] == "esiste"

    # ✈️ di nuovo Telegram: automations.yaml identico byte per byte, Telegram riparte
    assert await _indietro(hass, c, ws, 8, "automation.cancello_aperto_finto", "t1")
    assert (tmp_path / "automations.yaml").read_bytes() == file_prima
    ponte.clear(); casa.clear()
    await _scatta(hass, "prova_cancello")
    assert [x[1] for x in casa if x[0] == "telegram_bot"] == ["send_message"] and ponte == []
    assert (await _ws(ws, 11, type=f"{DOMAIN}/app_messaggi"))["solo_app"] == 0


@pytest.mark.skipif(NODE is None, reason="serve node")
async def test_a_chi_di_base(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, tmp_path):
    """0.8.55.1: «A chi, di base» vale per le copie e per le automazioni spostate, anche se la voce è accesa senza destinatari."""
    await _tel(hass_client, TEL1, "iPhone di Prova")
    p2 = await _tel(hass_client, TEL2, "iPad di Prova")
    c, ws, k = await hass_client(), await hass_ws_client(hass), "automation.cancello_aperto_finto"
    await _ws(ws, 1, type=f"{DOMAIN}/app_messaggi_scelte", chiave=k, on=True)
    await _scatta(hass, "prova_cancello")
    assert {x["token"] for x in ponte} == {TEL1, TEL2}   # base vuota = tutti
    await _ws(ws, 2, type=f"{DOMAIN}/app_messaggi_scelte", chiave="tutti", telefoni=[p2])
    await _in_app(hass, c, ws, 3, k, "t1")
    ponte.clear()
    await _scatta(hass, "prova_cancello")
    assert [x["token"] for x in ponte] == [TEL2]
    # la copia (regola_di), senza e con una scelta sua
    from custom_components.nduja_dashboard.messaggi import regola_di
    M = {"tutti": {"on": True, "persone": [], "telefoni": [p2]}, "voci": {"a": {"on": True, "persone": [], "telefoni": []}, "b": {"on": True, "persone": ["person.x"], "telefoni": []}, "altri": {"on": True}}}
    assert regola_di(M, "a")["telefoni"] == [p2] and regola_di(M, "altri")["telefoni"] == [p2] and regola_di(M, "z")["telefoni"] == [p2]
    assert regola_di(M, "b")["persone"] == ["person.x"] and not regola_di(M, "b")["telefoni"]


async def test_piu_azioni(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, tmp_path):
    await _tel(hass_client, TEL1, "iPhone di Prova")
    c, ws = await hass_client(), await hass_ws_client(hass)
    file_prima = (tmp_path / "automations.yaml").read_bytes()
    _, conv = await _in_app(hass, c, ws, 1, "automation.tre_messaggi_finti", "t2")
    assert conv["n"] == 3
    a = conv["cfg"]["actions"]
    assert a[0]["then"][0] == {"action": "nduja_dashboard.notifica_app", "data": {"testo": "Primo", "titolo": "Tre messaggi finti", "tipo": "messaggi"}, "alias": "dentro if"}
    assert a[1]["choose"][0]["sequence"][0]["action"] == "nduja_dashboard.notifica_app"
    assert a[2] == {"action": "nduja_dashboard.notifica_app", "data": {"testo": "Terzo", "titolo": "T3", "tipo": "messaggi"}, "continue_on_error": True}
    casa.clear()
    await _scatta(hass, "prova_tre")
    assert [x for x in casa if x[0] in ("notify", "telegram_bot")] == []
    assert [x["testo"] for x in ponte] == ["Primo", "Secondo", "Terzo"]
    assert await _indietro(hass, c, ws, 4, "automation.tre_messaggi_finti", "t2")
    assert (tmp_path / "automations.yaml").read_bytes() == file_prima
    casa.clear()
    await _scatta(hass, "prova_tre")
    assert [x[1] for x in casa if x[0] in ("notify", "telegram_bot")] == ["qualcosa", "send_message", "altro"]


@pytest.mark.skipif(NODE is None, reason="serve node")
async def test_cambiata_a_mano_e_non_convertibili(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, tmp_path):
    c, ws = await hass_client(), await hass_ws_client(hass)
    _, conv = await _in_app(hass, c, ws, 1, "automation.cancello_aperto_finto", "t1")
    a_mano = {**conv["cfg"], "alias": "Cancello aperto (cambiata)"}
    a_mano.pop("id", None)
    await _post(c, hass, "t1", a_mano)
    file_mano = (tmp_path / "automations.yaml").read_bytes()
    assert not await _indietro(hass, c, ws, 4, "automation.cancello_aperto_finto", "t1")
    assert (tmp_path / "automations.yaml").read_bytes() == file_mano          # non ha scritto niente
    r = await _ws(ws, 8, type=f"{DOMAIN}/app_messaggi")
    v = {v["chiave"]: v for v in r["voci"]}["automation.cancello_aperto_finto"]
    assert v["modo"] == "app" and v["copia"]["cambiata"] is True
    # testo in un modello, risposta usata dopo: niente
    for cid in ("t3", "t4"):
        _, cfg = await _get(c, cid)
        assert "problemi" in js("converti", cfg, "x")
    assert js("converti", A_MANO, "x")["n"] == 1   # la conversione da sola andrebbe: è il file che non lo permette


def _m(dati=None, **k):
    return {"action": "telegram_bot.send_message", "data": {"message": "ciao", **(dati or {})}, **k}


ALEXA = {"action": "notify.alexa_media_ovunque", "data": {"message": "ciao", "data": {"type": "announce"}}}
CASI = [   # (azioni, trigger, perché resta dov'è: uguale in Python e nella plancia; "" = si sposta)
    ([_m()], [], ""),
    ([_m({"parse_mode": "markdown", "title": "T"}), ALEXA], [], ""),
    ([ALEXA], [], "voce"),
    ([{"action": "notify.send_message", "target": {"entity_id": "notify.echo_cucina_announce"}, "data": {"message": "x"}}], [], "voce"),
    ([_m({"inline_keyboard": ["Sì:/si"]})], [], "bottoni"),
    ([_m()], [{"trigger": "event", "event_type": "telegram_command"}], "bot"),
    ([_m(), {"wait_for_trigger": [{"trigger": "event", "event_type": "telegram_callback"}]}], [], "bot"),
    ([_m(), {"action": "telegram_bot.answer_callback_query", "data": {"message": "x"}}], [], "bot"),
    ([{"action": "telegram_bot.send_video", "data": {"file": "/x.mp4"}}, _m()], [], "foto"),
    ([{"choose": [{"conditions": [], "sequence": [{"action": "telegram_bot.send_photo", "data": {"file": "/x"}}]}], "default": [_m()]}], [], "foto"),
    ([{"action": "notify.mobile_app_x", "data": {"message": "m", "data": {"image": "/api/camera_proxy/camera.x"}}}], [], "foto"),
    ([{"action": "notify.mobile_app_x", "data": {"message": "m", "data": {"actions": [{"action": "OK", "title": "OK"}]}}}], [], "bottoni"),
    ([{"action": "notify.mobile_app_x", "data": {"message": "m", "data": {"url": "/lovelace/0"}}}], [], "link"),
    ([{"action": "notify.mobile_app_x", "data": {"message": "m", "data": {"tag": "a"}}}], [], ""),
    ([{"action": "notify.mobile_app_x", "data": {"message": "clear_notification", "data": {"tag": "a"}}}], [], "comando"),
    ([{"action": "notify.mobile_app_x", "data": {"message": "m", "data": "{{ dati }}"}}], [], "dati"),
    ([{"action": "notify.mobile_app_x", "data": "{{ x }}"}], [], "dati"),
    ([{"action": "{{ 'notify.' ~ chi }}", "data": {"message": "m"}}], [], "nome"),
    ([_m(response_variable="r")], [], "risposta"),
]


def test_quali_restano():
    """0.8.52: messaggi.py (l'elenco) e messaggiapp.js (chi scrive) dicono la stessa cosa."""
    if NODE is None:
        pytest.skip("serve node")
    from custom_components.nduja_dashboard.messaggi import esamina
    for azioni, trig, atteso in CASI:
        cfg = {"alias": "x", "triggers": trig, "actions": azioni}
        assert esamina(cfg)["fermo"] == atteso, cfg
        r = js("converti", cfg, "x")
        if atteso == "voce":
            assert r["n"] == 0
        elif atteso:
            assert r["problemi"][0] == atteso, cfg
        else:
            assert r["n"] == 1 and (ALEXA not in azioni or ALEXA in r["cfg"]["actions"]), cfg
    # lo stesso messaggio a due telefoni diventa uno solo; messaggi diversi restano due
    due = {"alias": "x", "actions": [{"action": f"notify.mobile_app_{k}", "data": {"message": "m"}} for k in "ab"]}
    assert len(js("converti", due, "x")["cfg"]["actions"]) == 1
    due["actions"][1]["data"]["message"] = "altro"
    assert len(js("converti", due, "x")["cfg"]["actions"]) == 2


def test_converti_puro():
    if NODE is None:
        pytest.skip("serve node")
    gia_app = {"alias": "x", "actions": [{"action": "notify.send_message", "target": {"entity_id": "notify.nduja_abc"}, "data": {"message": "m"}}]}
    assert js("converti", gia_app, "x")["n"] == 0
    vecchio = {"alias": "Vecchio", "action": [{"service": "notify.mobile_app_x", "data_template": {"message": "ciao"}}]}
    assert js("converti", vecchio, "Vecchio")["cfg"]["action"] == [{"action": "nduja_dashboard.notifica_app", "data": {"testo": "ciao", "titolo": "Vecchio", "tipo": "messaggi"}}]
    assert js("converti", {"alias": "x", "actions": [{"action": "{{ 'notify.' ~ chi }}", "data": {"message": "m"}}]}, "x")["problemi"] == ["nome"]
    assert js("converti", {"alias": "x", "actions": [{"action": "notify.persistent_notification", "data": {"message": "m"}}]}, "x")["n"] == 0
    assert js("uguali", {"a": 1, "b": [1, {"c": 2, "d": 3}]}, {"b": [1, {"d": 3, "c": 2}], "a": 1})
    assert not js("uguali", {"a": [1, 2]}, {"a": [2, 1]})
