"""Prova del backend della «🍳 Cucina» (0.8.21) con il Home Assistant vero (il pacchetto Python): mealie.py.

Un finto Mealie (aiohttp, foto inventate) e una voce di configurazione dell'integrazione Mealie con i campi veri (host, api_token, verify_ssl,
come li scrive il config flow di Home Assistant: la prova lo controlla leggendo il suo schema).

Controlla, via websocket con un utente normale (non amministratore):
  - mealie_info: le voci di Mealie con «caricata», senza indirizzi né token;
  - mealie_foto: indirizzi firmati solo per le ricette con la chiave «image», id non validi scartati, voce sconosciuta → errore;
  - la foto: con la firma arriva (cache lunga con la chiave), Mealie riceve il token e il percorso giusto (min-original / original, ?rnd=chiave),
    senza firma 401; ricetta senza foto in Mealie → 404 (la plancia disegna l'icona); Mealie spento → 504; indirizzo senza «http://» (app di HA);
  - comandi e vista registrati una volta sola.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/mealie_ha.py
"""
import asyncio, json, socket, sys, tempfile
from pathlib import Path

import aiohttp
from aiohttp import web
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.config_entries import ConfigEntries, ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import mealie as M

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

def porta_libera():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

TOKEN = "finto-token-di-mealie"
R1, R2 = "8ed38339-e92f-4678-95fe-d7df6e0c7e03", "8d8074fc-769b-4ceb-9a69-906d042274c5"
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + bytes(range(200)) * 30


class Finto:
    visti: list = []

    def __init__(self):
        a = web.Application()
        a.router.add_get("/api/media/recipes/{id}/images/{nome}", self.foto)
        self.app = a

    async def foto(self, q):
        self.visti.append((q.path_qs, q.headers.get("Authorization", "")))
        if q.match_info["id"] != R1:
            return web.Response(status=404, text='{"detail":"Not found"}', content_type="application/json")
        return web.Response(body=WEBP, content_type="image/webp")


async def main():
    cfg = tempfile.mkdtemp()
    hass = HomeAssistant(cfg)
    await hass.async_start(); loader.async_setup(hass)
    from homeassistant.helpers import entity_registry as er, device_registry as dr, area_registry as ar, floor_registry as fr, label_registry as lr, category_registry as cr
    for m in (lr, fr, ar, dr, er, cr):
        await m.async_load(hass)
    hass.config_entries = ConfigEntries(hass, {}); await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    porta, pm = porta_libera(), porta_libera()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    await hass.http.start()
    M.async_setup_mealie(hass); M.async_setup_mealie(hass)   # due volte: niente doppioni
    ok(sum(1 for r in hass.http.app.router.resources() if "mealie_img" in (r.canonical or "")) == 1, "vista delle foto registrata una volta sola")

    # i nomi dei campi della voce: quelli del config flow vero di Mealie
    from homeassistant.components.mealie import config_flow as CF
    chiavi = {str(k) for k in CF.USER_SCHEMA.schema}
    ok({"host", "api_token", "verify_ssl"} <= chiavi, f"il config flow di Mealie salva host, api_token e verify_ssl ({sorted(chiavi)})")

    F = Finto(); run = web.AppRunner(F.app); await run.setup(); await web.TCPSite(run, "127.0.0.1", pm).start()
    def voce(eid, host, stato=ConfigEntryState.LOADED):
        e = ConfigEntry(data={"host": host, "api_token": TOKEN, "verify_ssl": True}, discovery_keys={}, domain="mealie", minor_version=1, options={},
                        source="user", subentries_data=None, title="Mealie " + eid, unique_id=eid, version=1, entry_id=eid)
        e._async_set_state(hass, stato, None) if hasattr(e, "_async_set_state") else setattr(e, "state", stato)
        return e
    V = [voce("01MEALIECASA", f"http://127.0.0.1:{pm}/"), voce("01MEALIEADDON", f"127.0.0.1:{pm}"), voce("01MEALIESPENTO", f"http://127.0.0.1:{porta_libera()}", ConfigEntryState.SETUP_RETRY)]
    M._voci = lambda h: V

    await hass.auth.async_create_user("Mario", group_ids=["system-admin"])   # il primo utente è il proprietario (amministratore)
    anna = await hass.auth.async_create_user("Anna", group_ids=["system-users"])
    ok(not anna.is_admin, "utente di prova non amministratore")
    rt = await hass.auth.async_create_refresh_token(anna, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
    tok = hass.auth.async_create_access_token(rt)
    B = f"http://127.0.0.1:{porta}"
    async with aiohttp.ClientSession() as sess:
        w = await sess.ws_connect(f"{B}/api/websocket")
        await w.receive_json(); await w.send_json({"type": "auth", "access_token": tok}); assert (await w.receive_json())["type"] == "auth_ok"
        n = [0]
        async def cmd(**m):
            n[0] += 1; await w.send_json({"id": n[0], **m})
            while True:
                r = await w.receive_json()
                if r.get("id") == n[0]: return r

        r = await cmd(type="nduja_dashboard/mealie_info")
        ok(r["success"] and [(v["entry_id"], v["caricata"]) for v in r["result"]["voci"]] == [("01MEALIECASA", True), ("01MEALIEADDON", True), ("01MEALIESPENTO", False)], f"mealie_info: voci e «caricata» ({r.get('error')})")
        ok(TOKEN not in json.dumps(r) and "127.0.0.1" not in json.dumps(r), "mealie_info: niente token né indirizzi")

        r = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIECASA", ricette=[[R1, "vZ6h"], [R2], ["non-un-id", "x"], [R2, "mt93"]])
        Fo = r.get("result", {}).get("foto", {})
        ok(r["success"] and set(Fo) == {R1, R2}, f"mealie_foto: indirizzi solo per le ricette con la chiave e l'id giusto ({r.get('error')})")
        ok(all("authSig=" in u and u.startswith("/api/nduja_dashboard/mealie_img/01MEALIECASA/") for u in Fo.values()), "mealie_foto: indirizzi firmati da Home Assistant")
        r2 = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIECASA", ricette=[[R1, "vZ6h"]])
        ok(r2["result"]["foto"][R1] == Fo[R1], "la firma si riusa: stesso indirizzo (cache del browser)")
        r3 = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01SCONOSCIUTO", ricette=[[R1, "vZ6h"]])
        ok(not r3["success"] and r3["error"]["code"] == "not_found", "voce di Mealie sconosciuta → not_found")

        async with sess.get(B + Fo[R1]) as x:
            corpo = await x.read()
            ok(x.status == 200 and corpo == WEBP and x.headers["Content-Type"] == "image/webp", f"la foto arriva da Mealie attraverso Home Assistant ({x.status})")
            ok("immutable" in x.headers.get("Cache-Control", ""), "con la chiave «image»: cache lunga")
        p, a = F.visti[-1]
        ok(p == f"/api/media/recipes/{R1}/images/min-original.webp?rnd=vZ6h" and a == f"Bearer {TOKEN}", f"a Mealie: percorso, misura piccola e token ({p})")
        async with sess.get(B + Fo[R1].split("?")[0] + "?k=vZ6h&v=1") as x:
            ok(x.status == 401, f"senza firma: 401 ({x.status})")
        async with sess.get(B + Fo[R2]) as x:
            ok(x.status == 404, f"ricetta senza foto in Mealie: 404, la plancia disegna l'icona ({x.status})")
        r = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIECASA", misura="orig", ricette=[[R1, "vZ6h"]])
        async with sess.get(B + r["result"]["foto"][R1]) as x:
            ok(x.status == 200 and F.visti[-1][0].endswith("/images/original.webp?rnd=vZ6h"), "misura grande: original.webp")
        r = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIEADDON", ricette=[[R1, "vZ6h"]])
        async with sess.get(B + r["result"]["foto"][R1]) as x:
            ok(x.status == 200, f"indirizzo senza «http://» (Mealie trovato dall'app di Home Assistant): funziona ({x.status})")
        r = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIESPENTO", ricette=[[R1, "vZ6h"]])
        async with sess.get(B + r["result"]["foto"][R1]) as x:
            ok(x.status in (502, 504), f"Mealie spento: {x.status}, niente eccezioni")
        r = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIECASA", ricette=[[R1, "../../etc"]])
        ok(r["success"] and r["result"]["foto"] == {}, "chiave con caratteri strani: scartata")
        r = await cmd(type="nduja_dashboard/mealie_foto", entry_id="01MEALIECASA", ricette=[[R1, "k"]] * 201)
        ok(not r["success"], "più di 200 ricette in una richiesta: rifiutata")
        await w.close()
    await run.cleanup()
    await hass.http.stop() if hasattr(hass.http, "stop") else None
    await hass.async_stop(force=True)
    print(f"\n{'tutte le prove riuscite' if not falliti else str(falliti) + ' prove fallite'}")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
