"""Prova della 🕸️ mappa di Zigbee2MQTT (0.8.29, #44) con il Home Assistant vero (il pacchetto Python): zigbeemappa.py.

MQTT finto (async_subscribe / async_publish sostituiti qui): una richiesta «networkmap» arriva sull'argomento giusto con {"type": "raw"},
la risposta di Zigbee2MQTT si compatta (nodi e collegamenti), resta in memoria e si legge senza «aggiorna»; solo gli amministratori aggiornano;
due richieste insieme mandano una sola domanda; senza risposta scade; senza MQTT dice mqtt: false; una risposta chiesta da altri aggiorna la mappa.
Serve il pacchetto homeassistant:
  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/zigbeemappa_ha.py
"""
import asyncio
import json
import shutil
import sys
import tempfile
import types
from pathlib import Path

from homeassistant.core import HomeAssistant

RADICE = Path(__file__).resolve().parents[2]
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


RISPOSTA = {"data": {"type": "raw", "routes": False, "value": {
    "nodes": [{"ieeeAddr": "0x00124b0000c0ffee", "friendlyName": "Coordinator", "type": "Coordinator", "networkAddress": 0, "failed": []},
              {"ieeeAddr": "0x00158d0000000001", "friendlyName": "Presa prova", "type": "Router", "networkAddress": 1234, "lastSeen": 1765400000000},
              {"ieeeAddr": "0x00158d0000000002", "friendlyName": "Sensore prova", "type": "EndDevice", "networkAddress": 4321, "failed": ["lqi"]}],
    "links": [{"source": {"ieeeAddr": "0x00158d0000000001", "networkAddress": 1234}, "target": {"ieeeAddr": "0x00124b0000c0ffee", "networkAddress": 0},
               "linkquality": 180, "lqi": 180, "depth": 1, "relationship": 1, "routes": []},
              {"sourceIeeeAddr": "0x00158d0000000002", "targetIeeeAddr": "0x00158d0000000001", "lqi": 92, "depth": 2, "relationship": 1}]}}, "status": "ok"}


class Utente:
    def __init__(self, admin):
        self.is_admin = admin


class Conn:
    def __init__(self, admin=True):
        self.user = Utente(admin)
        self.risultati = {}

    def send_result(self, mid, r):
        self.risultati[mid] = ("ok", r)

    def send_error(self, mid, code, msg):
        self.risultati[mid] = ("err", code)

    def async_handle_exception(self, msg, err):
        self.risultati[msg["id"]] = ("exc", repr(err))


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    await hass.async_start()
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import zigbeemappa as Z

    # MQTT finto
    pubblicati, ascolti = [], {}
    mqtt = types.ModuleType("homeassistant.components.mqtt")

    async def async_subscribe(h, topic, cb):
        ascolti[topic] = cb
        return lambda: ascolti.pop(topic, None)

    async def async_publish(h, topic, payload):
        pubblicati.append((topic, payload))
    mqtt.async_subscribe, mqtt.async_publish = async_subscribe, async_publish
    import homeassistant.components as comps
    sys.modules["homeassistant.components.mqtt"] = mqtt
    comps.mqtt = mqtt

    n = [0]

    async def chiama(conn, **kw):
        n[0] += 1
        msg = {"id": n[0], "type": "nduja_dashboard/zigbee_mappa", "base": "zigbee2mqtt", "aggiorna": False, **kw}
        Z.ws_zigbee_mappa(hass, conn, msg)
        return n[0]

    async def aspetta(conn, mid, sec=3):
        for _ in range(int(sec * 50)):
            if mid in conn.risultati:
                return conn.risultati[mid]
            await asyncio.sleep(0.02)
        return None

    # senza MQTT
    c = Conn()
    r = await aspetta(c, await chiama(c))
    ok(r and r[0] == "ok" and r[1]["mqtt"] is False, f"senza MQTT: mqtt false ({r})")

    hass.config.components.add("mqtt")
    r = await aspetta(c, await chiama(c))
    ok(r and r[1]["mqtt"] is True and r[1]["mappa"] is None, "con MQTT: nessuna mappa all'inizio")
    ok("zigbee2mqtt/bridge/response/networkmap" in ascolti, "ascolta la risposta sull'argomento giusto")

    # utente normale non può aggiornare
    u = Conn(admin=False)
    r = await aspetta(u, await chiama(u, aggiorna=True))
    ok(r and r[0] == "err" and r[1] == "unauthorized", "utente normale: aggiorna rifiutato")
    ok(not pubblicati, "…e niente richiesta a Zigbee2MQTT")

    # amministratore: due richieste insieme, una sola domanda
    a = Conn()
    m1 = await chiama(a, aggiorna=True)
    m2 = await chiama(a, aggiorna=True)
    await asyncio.sleep(0.1)
    ok(len(pubblicati) == 1 and pubblicati[0][0] == "zigbee2mqtt/bridge/request/networkmap" and json.loads(pubblicati[0][1]) == {"type": "raw", "routes": False},
       f"una sola richiesta raw sull'argomento giusto ({pubblicati})")
    msg = types.SimpleNamespace(payload=json.dumps(RISPOSTA), topic="zigbee2mqtt/bridge/response/networkmap")
    ascolti["zigbee2mqtt/bridge/response/networkmap"](msg)
    r1, r2 = await aspetta(a, m1), await aspetta(a, m2)
    M = r1 and r1[1]["mappa"]
    ok(M and len(M["nodi"]) == 3 and len(M["link"]) == 2, "risposta compattata: 3 nodi, 2 collegamenti")
    ok(M and M["link"][0] == {"s": "0x00158d0000000001", "t": "0x00124b0000c0ffee", "lqi": 180, "rel": 1, "depth": 1}, f"collegamento (forma con source/target): {M and M['link'][0]}")
    ok(M and M["link"][1]["s"] == "0x00158d0000000002" and M["link"][1]["lqi"] == 92, "collegamento (forma con sourceIeeeAddr)")
    ok(M and M["nodi"][2]["ko"] is True and M["nodi"][1]["tipo"] == "Router", "nodi: tipo e «failed»")
    ok(r2 and r2[1]["mappa"] == M, "la seconda richiesta riceve la stessa mappa")

    # lettura senza aggiornare
    r = await aspetta(u, await chiama(u))
    ok(r and r[1]["mappa"] == M, "utente normale legge l'ultima mappa")

    # risposta di errore: la mappa resta
    a2 = Conn()
    m3 = await chiama(a2, aggiorna=True)
    await asyncio.sleep(0.05)
    ascolti["zigbee2mqtt/bridge/response/networkmap"](types.SimpleNamespace(payload=json.dumps({"data": {}, "status": "error", "error": "timeout"})))
    r = await aspetta(a2, m3)
    ok(r and r[1]["errore"] == "timeout" and r[1]["mappa"] == M, "errore di Zigbee2MQTT: lo dice e tiene la mappa di prima")

    # payload rotto: ignorato
    ascolti["zigbee2mqtt/bridge/response/networkmap"](types.SimpleNamespace(payload="non json"))
    r = await aspetta(u, await chiama(u))
    ok(r and r[1]["mappa"] == M, "risposta rotta ignorata")

    # scadenza
    Z.ATTESA = 0.3
    a3 = Conn()
    r = await aspetta(a3, await chiama(a3, aggiorna=True))
    ok(r and r[1].get("scaduto") is True, "nessuna risposta: scaduto")
    ok(not Z._dati(hass)["attese"].get("zigbee2mqtt"), "nessuna attesa rimasta appesa")

    # base diversa
    a4 = Conn()
    r = await aspetta(a4, await chiama(a4, base="z2m_casa"))
    ok("z2m_casa/bridge/response/networkmap" in ascolti and r[1]["mappa"] is None, "base MQTT scelta a mano")

    # risposta chiesta da altri
    ascolti["z2m_casa/bridge/response/networkmap"](types.SimpleNamespace(payload=json.dumps(RISPOSTA)))
    r = await aspetta(a4, await chiama(a4, base="z2m_casa"))
    ok(r and r[1]["mappa"] and len(r[1]["mappa"]["nodi"]) == 3, "una risposta chiesta da altri aggiorna la mappa")

    # pulizia
    Z.async_unload_zigbeemappa(hass)
    ok(not ascolti, "rimozione: niente più ascolti")

    await hass.async_stop()
    print(f"\n{'✗ ' + str(falliti) + ' controlli falliti' if falliti else '✓ tutto a posto'}")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
