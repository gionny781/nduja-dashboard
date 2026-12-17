"""Prove delle ⏱️ attività in corso (Live Activity, 0.8.35.1) con un Home Assistant di prova e il ponte finto.

    pip install pytest-homeassistant-custom-component home-assistant-frontend
    python3 -m pytest tools/mock/ponte -q -p no:cacheprovider -o asyncio_mode=auto      (dalla radice del repo)

Lavatrice finta che parte e finisce, auto in carica, garage aperto, stampa 3D: controllo start/update/end mandati al ponte finto
(formato della scheda 0.8.35.1), non più di un aggiornamento al minuto, e che senza l'app 0.13.0 non parta niente.
L'orologio del modulo è finto (il giro si chiama a mano): niente attese vere. Solo dati inventati, nessun invio vero.
"""
from __future__ import annotations

import sys
import time as _time
from pathlib import Path
from unittest.mock import patch

import pytest
from aiohttp.test_utils import TestServer
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

sys.path.insert(0, str(Path(__file__).parent))
import ponte_finto  # noqa: E402
import custom_components  # noqa: E402

_REPO = str(Path(__file__).resolve().parents[3] / "custom_components")
if _REPO not in list(custom_components.__path__):
    custom_components.__path__.append(_REPO)

DOMAIN = "nduja_dashboard"
TEL = "a1" * 32          # token del telefono (notifiche)
AVVIO = "b2" * 40        # push-to-start
ATT1 = "c3" * 40         # token di un'attività
ATT2 = "d4" * 40
TEL2 = "e5" * 32
TUTTI = ["lavatrice", "auto", "garage", "stampa", "generico"]


class Orologio:
    """al posto del modulo time dentro attivita.py"""
    def __init__(self):
        self.t = _time.time()
        self.m = 1000.0

    def time(self):
        return self.t

    def monotonic(self):
        return self.m

    def avanti(self, s):
        self.t += s
        self.m += s


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


@pytest.fixture
async def ponte(socket_enabled):
    ponte_finto.RICEVUTE.clear()
    ponte_finto.ESITI.clear()
    srv = TestServer(ponte_finto.app(), host="127.0.0.1")
    await srv.start_server()
    import importlib
    importlib.import_module(f"custom_components.{DOMAIN}.app_notifiche")
    with patch(f"custom_components.{DOMAIN}.app_notifiche.PONTE_NOTIFICHE", str(srv.make_url("/invia"))):
        yield ponte_finto.RICEVUTE
    await srv.close()


@pytest.fixture
async def casa(hass: HomeAssistant, ponte):
    hass.config.language = "it"
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain=DOMAIN, data={}, title="'Nduja")
    entry.add_to_hass(hass)
    import importlib
    importlib.import_module(f"custom_components.{DOMAIN}.attivita")
    with patch(f"custom_components.{DOMAIN}.attivita.async_track_time_interval"):   # il giro lo chiamo io
        assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


@pytest.fixture
def orologio():
    o = Orologio()
    with patch(f"custom_components.{DOMAIN}.attivita.time", o):
        yield o


def att(hass):
    return hass.data[DOMAIN]["attivita"]


async def giro(hass, orologio, s=0):
    orologio.avanti(s)
    await att(hass).giro()


async def registra(client, token=TEL, avvio=AVVIO, tipi=TUTTI, nome="iPhone Finto", nuova=True):
    corpo = {"token": token, "nome": nome, "modello": "iPhone", "app": "it.esempio.prova", "versione": "0.13.0", "ambiente": "production"}
    if nuova:
        corpo.update({"attivita_start": avvio, "attivita_tipi": tipi})
    r = await client.post(f"/api/{DOMAIN}/app_token", json=corpo)
    assert r.status == 200
    return (await r.json())["id"]


def lavatrice(hass, w=2100, resta=45):
    hass.states.async_set("sensor.lavatrice_finta_potenza", str(w), {"device_class": "power", "unit_of_measurement": "W", "friendly_name": "Lavatrice finta potenza"})
    hass.states.async_set("sensor.lavatrice_finta_remaining_time", str(resta), {"unit_of_measurement": "min", "friendly_name": "Lavatrice finta remaining time"})


def attivita_mandate(ponte, evento=None):
    return [b for b in ponte if b.get("tipo") == "attivita" and (evento is None or b["evento"] == evento)]


async def test_senza_app_0130_niente(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, orologio):
    c = await hass_client()
    await registra(c, nuova=False)   # app 0.12: senza i campi delle attività
    lavatrice(hass)
    for _ in range(10):
        await giro(hass, orologio, 60)
    assert attivita_mandate(ponte) == []
    assert att(hass).adesso == {}   # non guarda nemmeno la casa
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_telefoni"})
    m = await ws.receive_json()
    assert m["result"]["telefoni"][0]["attivita"] is None


async def test_lavatrice_parte_aggiorna_finisce(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, orologio):
    c = await hass_client()
    pid = await registra(c)
    lavatrice(hass)
    await giro(hass, orologio)
    assert attivita_mandate(ponte) == []   # un minuto sopra la soglia prima di partire (niente picchi)
    await giro(hass, orologio, 60)
    [s] = attivita_mandate(ponte)
    assert s["evento"] == "start" and s["token"] == AVVIO
    assert s["attributi"]["tipo"] == "lavatrice" and s["attributi"]["pagina"] == "elettrodomestici" and s["attributi"]["id"].startswith("lavatrice-")
    assert "lavatrice_finta" not in s["attributi"]["id"]   # niente nomi di entità verso Apple
    assert s["stato"]["titolo"] == "Lavatrice" and isinstance(s["stato"]["inizio"], int)
    assert abs(s["stato"]["fine"] - (orologio.t + 45 * 60)) <= 60 and isinstance(s["stato"]["fine"], (int, float))
    assert s["avviso"]["suono"] is False and s["scade"] > orologio.t and "chiudi_alle" not in s
    aid = s["attributi"]["id"]

    # senza il token dell'attività niente aggiornamenti
    lavatrice(hass, resta=40)
    await giro(hass, orologio, 120)
    assert len(attivita_mandate(ponte)) == 1

    # l'app manda il token dell'attività
    r = await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": aid, "tipo": "lavatrice", "token": ATT1, "telefono": TEL})
    assert r.status == 200
    # il tempo rimanente scende ogni 20 secondi per 10 minuti: al massimo un aggiornamento al minuto
    resta = 40.0
    for _ in range(30):
        resta -= 1 / 3
        lavatrice(hass, resta=round(resta, 2))
        await giro(hass, orologio, 20)
    up = attivita_mandate(ponte, "update")
    assert 1 <= len(up) <= 10
    assert all(u["token"] == ATT1 and "attributi" not in u and "avviso" not in u for u in up)
    quando = [i for i, b in enumerate(ponte) if b.get("evento") == "update"]
    assert len(quando) == len(up)

    # finisce: sotto la soglia per 3 minuti → end con «finita», che resta 10 minuti
    lavatrice(hass, w=1, resta=0)
    await giro(hass, orologio, 20)
    await giro(hass, orologio, 60)
    assert attivita_mandate(ponte, "end") == []
    await giro(hass, orologio, 120)
    [e] = attivita_mandate(ponte, "end")
    assert e["token"] == ATT1 and e["stato"]["stato"] == "finita" and e["stato"]["avanzamento"] == 1 and "fine" not in e["stato"]
    assert abs(e["chiudi_alle"] - (orologio.t + 600)) <= 1
    assert hass.data[DOMAIN]["app"]["telefoni"][pid]["attivita"] == {}
    assert set(ponte_finto.ESITI) == {200}   # il ponte non ha mai rifiutato niente

    # niente token nella plancia
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_telefoni"})
    m = await ws.receive_json()
    assert AVVIO not in str(m) and ATT1 not in str(m) and TEL not in str(m)
    assert m["result"]["telefoni"][0]["attivita"] == {"on": True, "remoto": True, "tipi": TUTTI, "in_corso": 0}


async def test_chiusa_dall_utente(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    await registra(c)
    lavatrice(hass)
    await giro(hass, orologio, 60)
    await giro(hass, orologio, 60)
    aid = attivita_mandate(ponte, "start")[0]["attributi"]["id"]
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": aid, "tipo": "lavatrice", "token": ATT1, "telefono": TEL})
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": aid, "tipo": "lavatrice", "token": None, "telefono": TEL, "chiusa": True})
    n = len(ponte)
    for r in (30, 20, 10):
        lavatrice(hass, resta=r)
        await giro(hass, orologio, 70)
    assert len(ponte) == n   # tolta: non la riavvio e non la aggiorno
    lavatrice(hass, w=0, resta=0)
    await giro(hass, orologio, 200)
    await giro(hass, orologio, 60)
    assert len(ponte) == n   # e alla fine non c'è niente da chiudere
    lavatrice(hass, w=1800, resta=60)   # nuovo lavaggio: riparte
    await giro(hass, orologio, 0)
    await giro(hass, orologio, 60)
    assert attivita_mandate(ponte)[-1]["evento"] == "start"


async def test_garage_aperto(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    await registra(c)
    hass.states.async_set("cover.garage_finto", "open", {"device_class": "garage", "friendly_name": "Garage finto"})
    await giro(hass, orologio, 60)
    assert attivita_mandate(ponte) == []   # aperto da poco
    await giro(hass, orologio, 10 * 60)   # soglia degli avvisi: 10 minuti
    [s] = attivita_mandate(ponte)
    assert s["attributi"]["tipo"] == "garage" and s["attributi"]["entita"] == "cover.garage_finto" and s["attributi"]["pagina"] == "sicurezza"
    assert s["stato"]["stato"] == "aperto" and s["stato"]["titolo"] == "Garage finto"
    assert s["stato"]["inizio"] == round(hass.states.get("cover.garage_finto").last_changed.timestamp())
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": s["attributi"]["id"], "tipo": "garage", "token": ATT2, "telefono": TEL})
    for _ in range(5):
        await giro(hass, orologio, 20)
    assert attivita_mandate(ponte, "update") == []   # non cambia niente: niente aggiornamenti
    hass.states.async_set("cover.garage_finto", "closed", {"device_class": "garage", "friendly_name": "Garage finto"})
    await giro(hass, orologio, 20)
    [e] = attivita_mandate(ponte, "end")
    assert e["token"] == ATT2 and e["stato"]["valore"] == "Chiuso" and e["stato"]["icona"] == "door.garage.closed"
    assert abs(e["chiudi_alle"] - (orologio.t + 120)) <= 1


async def test_soglia_porta_dalla_plancia(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    await registra(c)
    hass.data[DOMAIN]["layout"] = {"avvisi": {"portaMin": 30}}
    hass.states.async_set("cover.cancello_finto", "open", {"device_class": "gate", "friendly_name": "Cancello finto"})
    await giro(hass, orologio, 15 * 60)
    assert attivita_mandate(ponte) == []
    await giro(hass, orologio, 16 * 60)
    assert attivita_mandate(ponte, "start")[0]["stato"]["icona"] == "door.left.hand.open"


async def test_auto_in_carica(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    await registra(c)
    ce = MockConfigEntry(domain="renault", data={}, title="Auto")
    ce.add_to_hass(hass)
    dev = dr.async_get(hass).async_get_or_create(config_entry_id=ce.entry_id, identifiers={("renault", "finta")}, name="Utilitaria Finta")
    reg = er.async_get(hass)
    for dom, uid, oid, stato, at in (
        ("binary_sensor", "c1", "utilitaria_finta_charging", "on", {"device_class": "battery_charging"}),
        ("sensor", "c2", "utilitaria_finta_battery_level", "64", {"device_class": "battery", "unit_of_measurement": "%"}),
        ("sensor", "c3", "utilitaria_finta_charging_power", "7.4", {"device_class": "power", "unit_of_measurement": "kW"}),
        ("sensor", "c4", "utilitaria_finta_time_to_full", "90", {"unit_of_measurement": "min"}),
    ):
        reg.async_get_or_create(dom, "renault", uid, device_id=dev.id, suggested_object_id=oid, config_entry=ce)
        hass.states.async_set(f"{dom}.{oid}", stato, at)
    await giro(hass, orologio, 0)
    await giro(hass, orologio, 60)
    [s] = attivita_mandate(ponte)
    assert s["attributi"]["tipo"] == "auto" and s["attributi"]["pagina"] == "auto"
    assert s["stato"]["valore"] == "64%" and s["stato"]["testo"] == "7,4 kW" and s["stato"]["avanzamento"] == 0.64
    assert s["stato"]["titolo"] == "In carica · Utilitaria Finta" and abs(s["stato"]["fine"] - (orologio.t + 5400)) <= 60


async def test_stampa_bambu(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    await registra(c)
    ce = MockConfigEntry(domain="bambu_lab", data={}, title="Stampante")
    ce.add_to_hass(hass)
    dev = dr.async_get(hass).async_get_or_create(config_entry_id=ce.entry_id, identifiers={("bambu_lab", "finta")}, name="Stampante Finta")
    reg = er.async_get(hass)
    for uid, oid, stato, at in (("p1", "stampante_finta_print_status", "running", {}), ("p2", "stampante_finta_print_progress", "42", {"unit_of_measurement": "%"}),
                                ("p3", "stampante_finta_remaining_time", "50", {"unit_of_measurement": "min"}), ("p4", "stampante_finta_task_name", "Supporto finto", {})):
        reg.async_get_or_create("sensor", "bambu_lab", uid, device_id=dev.id, suggested_object_id=oid, config_entry=ce)
        hass.states.async_set(f"sensor.{oid}", stato, at)
    await giro(hass, orologio, 0)
    [s] = attivita_mandate(ponte)
    assert s["attributi"]["tipo"] == "stampa" and s["attributi"]["pagina"] == "stampante3d"
    assert s["stato"]["testo"] == "Supporto finto" and s["stato"]["valore"] == "42%"
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": s["attributi"]["id"], "tipo": "stampa", "token": ATT1, "telefono": TEL})
    hass.states.async_set("sensor.stampante_finta_print_status", "failed")
    await giro(hass, orologio, 30)
    [e] = attivita_mandate(ponte, "end")
    assert e["stato"]["stato"] == "errore" and abs(e["chiudi_alle"] - (orologio.t + 1800)) <= 1


async def test_scelte_plancia_e_app(hass: HomeAssistant, casa, hass_client, hass_ws_client, ponte, orologio):
    c = await hass_client()
    pid = await registra(c, tipi=["auto", "stampa"])   # nell'app: lavatrice e garage spenti
    lavatrice(hass)
    hass.states.async_set("cover.garage_finto", "open", {"device_class": "garage"})
    await giro(hass, orologio, 0)
    await giro(hass, orologio, 15 * 60)
    assert attivita_mandate(ponte) == []
    pid = await registra(c)   # riaccesi nell'app
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": f"{DOMAIN}/app_attivita_scelte", "tipi_off": ["garage"]})
    m = await ws.receive_json()
    assert m["success"] and m["result"]["tipi_off"] == ["garage"]
    await giro(hass, orologio, 20)
    assert [b["attributi"]["tipo"] for b in attivita_mandate(ponte)] == ["lavatrice"]   # garage spento nella plancia
    aid = attivita_mandate(ponte)[0]["attributi"]["id"]
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": aid, "tipo": "lavatrice", "token": ATT1, "telefono": TEL})
    # spente per questo telefono: quella in corso si chiude subito
    await ws.send_json({"id": 2, "type": f"{DOMAIN}/app_attivita_scelte", "telefono": pid, "on": False})
    assert (await ws.receive_json())["success"]
    await giro(hass, orologio, 20)
    [e] = attivita_mandate(ponte, "end")
    assert e["token"] == ATT1 and e["chiudi_alle"] <= orologio.t + 1
    n = len(ponte)
    await giro(hass, orologio, 120)
    assert len(ponte) == n

    # un utente normale non sceglie i tipi della casa e non tocca i telefoni degli altri
    utente = await hass.auth.async_create_user("Utente finto", group_ids=["system-users"])
    tok = hass.auth.async_create_access_token(await hass.auth.async_create_refresh_token(utente, "https://example.com/app"))
    ws2 = await hass_ws_client(hass, tok)
    await ws2.send_json({"id": 1, "type": f"{DOMAIN}/app_attivita_scelte", "tipi_off": []})
    assert not (await ws2.receive_json())["success"]
    await ws2.send_json({"id": 2, "type": f"{DOMAIN}/app_attivita_scelte", "telefono": pid, "on": True})
    assert not (await ws2.receive_json())["success"]


async def test_token_scaduti_410(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    pid = await registra(c, avvio="dead" + "0" * 76)
    lavatrice(hass)
    await giro(hass, orologio, 0)
    await giro(hass, orologio, 60)
    tel = hass.data[DOMAIN]["app"]["telefoni"][pid]
    assert tel["attivita_start"] is None and tel["attivita"] == {}   # aspetto il token nuovo dall'app
    assert pid in hass.data[DOMAIN]["app"]["telefoni"]   # il telefono resta (le notifiche vanno ancora)
    await giro(hass, orologio, 60)
    assert len(attivita_mandate(ponte)) == 1
    await registra(c)   # l'app rimanda il token di avvio
    await giro(hass, orologio, 20)
    aid = attivita_mandate(ponte)[-1]["attributi"]["id"]
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": aid, "tipo": "lavatrice", "token": "dead" + "1" * 76, "telefono": TEL})
    lavatrice(hass, resta=20)
    await giro(hass, orologio, 70)
    assert attivita_mandate(ponte)[-1]["evento"] == "update"
    assert tel["attivita"][aid]["chiusa"] is True and tel["attivita"][aid]["token"] is None
    n = len(ponte)
    lavatrice(hass, resta=10)
    await giro(hass, orologio, 70)
    assert len(ponte) == n


async def test_ios_17_1_avvio_dall_app(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    """iOS 17.0–17.1: niente push-to-start; l'app chiede le attività, le avvia e manda il token; 'Nduja aggiorna e chiude."""
    c = await hass_client()
    await registra(c, avvio=None)
    lavatrice(hass)
    await giro(hass, orologio, 0)
    await giro(hass, orologio, 60)
    assert attivita_mandate(ponte) == []
    r = await c.get(f"/api/{DOMAIN}/app_attivita")
    [a] = (await r.json())["attivita"]
    assert a["attributi"]["tipo"] == "lavatrice" and a["stato"]["titolo"] == "Lavatrice"
    await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": a["attributi"]["id"], "tipo": "lavatrice", "token": ATT1, "telefono": TEL})
    await giro(hass, orologio, 20)
    [u] = attivita_mandate(ponte)
    assert u["evento"] == "update" and u["token"] == ATT1


async def test_vista_attivita(hass: HomeAssistant, casa, hass_client, hass_client_no_auth, ponte):
    nc = await hass_client_no_auth()
    assert (await nc.post(f"/api/{DOMAIN}/app_attivita", json={"id": "x", "token": ATT1})).status == 401
    c = await hass_client()
    assert (await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": "x y", "token": ATT1})).status == 400
    assert (await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": "x", "token": "zz"})).status == 400
    assert (await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": "x", "token": ATT1, "telefono": TEL2})).status == 404   # nessun telefono
    await registra(c)
    assert (await c.post(f"/api/{DOMAIN}/app_attivita", json={"id": "x", "tipo": "auto", "token": ATT1})).status == 200   # un solo telefono: è lui


async def test_due_telefoni(hass: HomeAssistant, casa, hass_client, ponte, orologio):
    c = await hass_client()
    await registra(c)
    await registra(c, token=TEL2, avvio="f6" * 40, nome="iPad Finto")
    hass.states.async_set("cover.garage_finto", "open", {"device_class": "garage"})
    await giro(hass, orologio, 11 * 60)
    assert sorted(b["token"] for b in attivita_mandate(ponte, "start")) == sorted([AVVIO, "f6" * 40])
