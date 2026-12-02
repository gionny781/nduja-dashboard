"""Prova della 0.8.5 con il Home Assistant vero (il pacchetto Python), senza plancia: i comandi websocket che la plancia manda.

- stanze doppie (#7): config/device_registry/list e config/entity_registry/list (area_id), config/device_registry/update e
  config/entity_registry/update con area_id (unisci e annulla), config/area_registry/delete (elimina), come in stanze.js;
- «Apri 'Nduja all'avvio» (#8): lovelace/dashboards/list, lovelace/dashboards/create (con mode «storage», come avvio.js),
  lovelace/config/save con la dashboard «pagina web» e lovelace/dashboards/delete; l'indirizzo /api/nduja_dashboard/apri
  (NdujaApriView di __init__.py) che porta alla plancia installata.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/stanze_ha.py
"""
import asyncio
import logging
import shutil
import socket
import sys
import tempfile
from pathlib import Path

import aiohttp
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.core import HomeAssistant
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.config_entries import ConfigEntries, ConfigEntry
from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


def porta_libera():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    sys.path.insert(0, cfg)
    hass = HomeAssistant(cfg)
    await hass.async_start()
    loader.async_setup(hass)
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    porta = porta_libera()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    for c in ("websocket_api", "config", "lovelace"):
        assert await async_setup_component(hass, c, {}), c
    await hass.http.start()   # Home Assistant è già partito: il server web lo accendo io

    # l'indirizzo che non cambia con le versioni (__init__.py)
    from custom_components.nduja_dashboard import NdujaApriView
    from custom_components.nduja_dashboard.const import STATIC_URL
    hass.http.register_view(NdujaApriView("0.8.5-abc123"))

    user = await hass.auth.async_create_user("Prova", group_ids=["system-admin"])
    rt = await hass.auth.async_create_refresh_token(user, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
    token = hass.auth.async_create_access_token(rt)

    # registro: due aree, «soggiorno 2» con un dispositivo, un'entità del dispositivo e un'entità con l'area scelta a mano
    areg, dreg, ereg = ar.async_get(hass), dr.async_get(hass), er.async_get(hass)
    sog = areg.async_create("Soggiorno"); sog2 = areg.async_create("soggiorno 2")
    entry_id = "prova_entry"
    ce = ConfigEntry(data={}, domain="demo", title="demo", version=1, minor_version=1, source="user", unique_id=None, options={}, discovery_keys={}, subentries_data=None, entry_id=entry_id)
    hass.config_entries._entries[entry_id] = ce   # una voce finta: basta al registro dei dispositivi
    dev = dreg.async_get_or_create(config_entry_id=entry_id, identifiers={("demo", "lampada")}, name="Lampada lettura")
    dreg.async_update_device(dev.id, area_id=sog2.id)
    e1 = ereg.async_get_or_create("light", "demo", "lampada", device_id=dev.id, config_entry=ce)
    e2 = ereg.async_get_or_create("sensor", "demo", "termometro", config_entry=ce)
    ereg.async_update_entity(e2.entity_id, area_id=sog2.id)

    async with aiohttp.ClientSession() as s:
        async with s.get(f"http://127.0.0.1:{porta}/api/nduja_dashboard/apri", allow_redirects=False) as r:
            ok(r.status == 302 and r.headers.get("Location") == f"{STATIC_URL}/0.8.5-abc123/index.html", f"/api/nduja_dashboard/apri → {r.status} {r.headers.get('Location')}")
        ws = await s.ws_connect(f"http://127.0.0.1:{porta}/api/websocket")
        await ws.receive_json(); await ws.send_json({"type": "auth", "access_token": token}); ok((await ws.receive_json())["type"] == "auth_ok", "accesso al websocket")
        n = 0

        async def cmd(**m):
            nonlocal n
            n += 1; await ws.send_json({"id": n, **m})
            while True:
                r = await ws.receive_json()
                if r.get("id") == n:
                    return r

        # ---- stanze doppie ----
        d = await cmd(type="config/device_registry/list"); e = await cmd(type="config/entity_registry/list")
        disp = [x["id"] for x in d["result"] if x["area_id"] == sog2.id]; ent = [x["entity_id"] for x in e["result"] if x["area_id"] == sog2.id]
        ok(disp == [dev.id] and ent == [e2.entity_id], f"contenuto di «soggiorno 2»: {len(disp)} dispositivo e {len(ent)} entità con l'area scelta a mano")
        r1 = await cmd(type="config/device_registry/update", device_id=dev.id, area_id=sog.id)
        r2 = await cmd(type="config/entity_registry/update", entity_id=e2.entity_id, area_id=sog.id)
        ok(r1["success"] and r2["success"], "unisci: dispositivo ed entità spostati")
        ok(dreg.async_get(dev.id).area_id == sog.id and ereg.async_get(e2.entity_id).area_id == sog.id, "nel registro ora sono in Soggiorno")
        ok(ereg.async_get(e1.entity_id).area_id is None, "l'entità del dispositivo segue il dispositivo (niente area sua)")
        # annulla e rifai
        await cmd(type="config/device_registry/update", device_id=dev.id, area_id=sog2.id); await cmd(type="config/entity_registry/update", entity_id=e2.entity_id, area_id=sog2.id)
        ok(dreg.async_get(dev.id).area_id == sog2.id and ereg.async_get(e2.entity_id).area_id == sog2.id, "annulla: tutto com'era")
        await cmd(type="config/device_registry/update", device_id=dev.id, area_id=sog.id); await cmd(type="config/entity_registry/update", entity_id=e2.entity_id, area_id=sog.id)
        r = await cmd(type="config/area_registry/delete", area_id=sog2.id)
        ok(r["success"] and areg.async_get_area(sog2.id) is None, "elimina: «soggiorno 2» non c'è più")
        ok(dreg.async_get(dev.id).area_id == sog.id, "il dispositivo resta in Soggiorno")
        r = await cmd(type="config/area_registry/delete", area_id="non_esiste")
        ok(not r["success"], f"area che non c'è: errore chiaro ({r.get('error', {}).get('message')})")

        # ---- Apri 'Nduja all'avvio ----
        r = await cmd(type="lovelace/dashboards/list"); ok(r["success"] and r["result"] == [], "dashboard: elenco vuoto")
        r = await cmd(type="lovelace/dashboards/create", url_path="nduja-avvio", title="'Nduja", icon="mdi:chili-hot", show_in_sidebar=False, require_admin=False, mode="storage")
        ok(r["success"], f"dashboard «'Nduja» creata {r.get('error', '')}")
        did = r.get("result", {}).get("id")
        conf = {"title": "'Nduja", "views": [{"title": "'Nduja", "path": "nduja", "icon": "mdi:chili-hot", "type": "panel", "cards": [{"type": "iframe", "url": "/api/nduja_dashboard/apri", "aspect_ratio": "100%"}]}]}
        r = await cmd(type="lovelace/config/save", url_path="nduja-avvio", config=conf); ok(r["success"], "configurazione salvata (pagina web a tutto schermo)")
        r = await cmd(type="lovelace/config", url_path="nduja-avvio"); ok(r["success"] and r["result"]["views"][0]["cards"][0]["url"] == "/api/nduja_dashboard/apri", "la dashboard apre /api/nduja_dashboard/apri")
        r = await cmd(type="lovelace/dashboards/list"); ok([x["url_path"] for x in r["result"]] == ["nduja-avvio"], "la dashboard è nell'elenco")
        r = await cmd(type="lovelace/dashboards/delete", dashboard_id=did); ok(r["success"], "«Togli»: dashboard eliminata")
        r = await cmd(type="lovelace/dashboards/list"); ok(r["result"] == [], "elenco di nuovo vuoto")
        await ws.close()
    await hass.async_stop()
    print(f"\n{'tutto bene' if not falliti else str(falliti) + ' prove fallite'}")
    sys.exit(1 if falliti else 0)


asyncio.run(main())
