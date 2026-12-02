"""Prova del codice per aprire gli accessi (0.8.6, #13) con il Home Assistant vero (il pacchetto Python): i comandi websocket
di codice.py come li manda la plancia (codice.js), con un amministratore e un utente normale.

- codice_stato non dice mai il codice né l'hash; codice_imposta (solo amministratori) salva solo hash e sale;
- codice_verifica: giusto, sbagliato, attesa crescente dal terzo errore (per utente: l'altro utente non aspetta), avviso ed evento;
- l'attesa resta dopo un «riavvio» (Store riletto); codice_config e il cambio di codice chiedono il codice di adesso;
- il servizio nduja_dashboard.azzera_codice: solo amministratori.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/codice_ha.py
"""
import asyncio
import json
import logging
import shutil
import socket
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

import aiohttp
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.core import HomeAssistant
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.config_entries import ConfigEntries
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
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    porta = porta_libera()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    await hass.http.start()

    from custom_components.nduja_dashboard import codice as C
    await C.async_setup_codice(hass)

    admin = await hass.auth.async_create_user("Mario", group_ids=["system-admin"])
    anna = await hass.auth.async_create_user("Anna", group_ids=["system-users"])
    tok = {}
    for u in (admin, anna):
        rt = await hass.auth.async_create_refresh_token(u, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
        tok[u.name] = hass.auth.async_create_access_token(rt)
    eventi = []
    hass.bus.async_listen(C.EVENTO_ERRATO, lambda e: eventi.append(e.data))

    async with aiohttp.ClientSession() as s:
        async def collega(nome):
            ws = await s.ws_connect(f"http://127.0.0.1:{porta}/api/websocket")
            await ws.receive_json(); await ws.send_json({"type": "auth", "access_token": tok[nome]}); assert (await ws.receive_json())["type"] == "auth_ok"
            n = [0]

            async def cmd(**m):
                n[0] += 1; await ws.send_json({"id": n[0], **m})
                while True:
                    r = await ws.receive_json()
                    if r.get("id") == n[0]:
                        return r
            return ws, cmd
        wm, M = await collega("Mario")
        wa, A = await collega("Anna")

        r = await M(type="nduja_dashboard/codice_stato")
        ok(r["success"] and r["result"]["impostato"] is False and r["result"]["cfg"]["on"] is False, "senza codice: stato vuoto")
        r = await A(type="nduja_dashboard/codice_verifica", codice="1234"); ok(r["result"]["ok"], "senza codice la verifica passa (tutto come prima)")
        r = await A(type="nduja_dashboard/codice_imposta", codice="1234"); ok(not r["success"], "un utente normale non può impostare il codice")
        r = await M(type="nduja_dashboard/codice_imposta", codice="12a4"); ok(not r["success"], "codice non numerico rifiutato")
        r = await M(type="nduja_dashboard/codice_imposta", codice="123"); ok(not r["success"], "codice di 3 cifre rifiutato")
        t0 = time.perf_counter()
        r = await M(type="nduja_dashboard/codice_imposta", codice="2468", cfg={"on": True, "solo": ["cover.cancello"], "sec": 45})
        ok(r["success"] and r["result"]["impostato"] and r["result"]["cfg"]["solo"] == ["cover.cancello"], f"codice impostato ({(time.perf_counter() - t0) * 1000:.0f} ms)")
        await hass.async_block_till_done()
        st = hass.data[C.DOMAIN]["codice"]
        ok("2468" not in json.dumps(st) and len(st["segreto"]["hash"]) == 64 and st["segreto"]["iter"] == C.ITERAZIONI, "nello Store solo hash e sale, mai il codice")
        r = await A(type="nduja_dashboard/codice_stato")
        ok("segreto" not in json.dumps(r) and "hash" not in json.dumps(r) and "sale" not in json.dumps(r) and r["result"]["cfg"]["sec"] == 45, "codice_stato non manda hash né sale")

        r = await A(type="nduja_dashboard/codice_verifica", codice="2468"); ok(r["result"]["ok"], "Anna: codice giusto")
        for i in range(2):
            r = await A(type="nduja_dashboard/codice_verifica", codice="0000")
        ok(not r["result"]["ok"] and r["result"]["attesa"] == 0 and r["result"]["errori"] == 2, "due errori: niente attesa")
        r = await A(type="nduja_dashboard/codice_verifica", codice="1111")
        ok(r["result"]["attesa"] == 30 and r["result"]["errori"] == 3, f"terzo errore: attesa di 30 s ({r['result']})")
        await hass.async_block_till_done()
        ok(eventi and eventi[-1]["tentativi"] == 3 and eventi[-1]["utente"] == "Anna", "evento nduja_dashboard_codice_errato")
        r = await A(type="nduja_dashboard/codice_verifica", codice="2468")
        ok(not r["result"]["ok"] and r["result"]["attesa"] > 0, "durante l'attesa anche il codice giusto aspetta")
        r = await M(type="nduja_dashboard/codice_verifica", codice="2468"); ok(r["result"]["ok"], "Mario non aspetta (attesa per utente)")
        r = await A(type="nduja_dashboard/codice_stato"); ok(r["result"]["attesa"] > 0 and r["result"]["avviso"]["n"] == 3 and r["result"]["avviso"]["chi"] == "Anna", "stato: attesa e avviso (chi e quante volte)")
        # l'attesa raddoppia
        adesso = time.time()
        with patch("custom_components.nduja_dashboard.codice.time.time", return_value=adesso + 31):
            r = await A(type="nduja_dashboard/codice_verifica", codice="9999")
        ok(r["result"]["attesa"] == 60, f"quarto errore: 60 s ({r['result']})")
        ok([C.attesa_dopo(n) for n in range(1, 11)] == [0, 0, 30, 60, 120, 240, 480, 900, 900, 900], "attese: 0, 0, 30 s, 1, 2, 4, 8, poi 15 minuti al massimo")
        # «riavvio»: lo Store riletto tiene l'attesa
        await hass.data[C.DOMAIN]["codice_store"].async_save(st)
        C.async_remove_codice(hass); await C.async_setup_codice(hass)
        r = await A(type="nduja_dashboard/codice_stato"); ok(r["result"]["attesa"] > 30, "dopo il riavvio l'attesa resta")
        # scelte e cambio: serve il codice di adesso
        r = await M(type="nduja_dashboard/codice_config", codice="0000", cfg={"on": False}); ok(not r["success"] and r["error"]["code"] == "codice_sbagliato", "spegnere col codice sbagliato: no")
        r = await M(type="nduja_dashboard/codice_config", codice="2468", cfg={"on": False}); ok(r["success"] and r["result"]["cfg"]["on"] is False and r["result"]["cfg"]["solo"] == ["cover.cancello"], "spegnere col codice giusto: sì, il resto resta")
        r = await A(type="nduja_dashboard/codice_config", codice="2468", cfg={"on": True}); ok(not r["success"], "un utente normale non cambia le scelte")
        r = await M(type="nduja_dashboard/codice_imposta", codice="13579"); ok(not r["success"], "cambiare il codice senza quello vecchio: no")
        r = await M(type="nduja_dashboard/codice_imposta", codice="13579", vecchio="2468"); ok(r["success"] and r["result"]["cfg"]["on"] is False, "codice cambiato col vecchio (le scelte restano: spento resta spento)")
        r = await M(type="nduja_dashboard/codice_verifica", codice="2468"); ok(not r["result"]["ok"], "il vecchio non vale più")
        r = await M(type="nduja_dashboard/codice_verifica", codice="13579"); ok(r["result"]["ok"], "il nuovo sì")
        r = await M(type="nduja_dashboard/codice_avviso_letto"); r = await M(type="nduja_dashboard/codice_stato"); ok("avviso" not in r["result"], "«Ho visto»: avviso tolto")
        # tante richieste insieme (un attacco «a raffica»): passano solo i due errori liberi, poi tutte aspettano
        wb, _ = await collega("Anna")
        for i in range(10):
            await wb.send_json({"id": 1000 + i, "type": "nduja_dashboard/codice_verifica", "codice": f"{1000 + i}"})
        R = []
        while len(R) < 10:
            m = await wb.receive_json()
            if m.get("id", 0) >= 1000:
                R.append(m["result"])
        ok(sum(1 for x in R if not x["ok"] and x.get("attesa", 0) == 0) == 2 and max(x.get("errori", 0) for x in R) == 3, f"10 richieste insieme: 2 libere, poi attesa ({[x.get('attesa') for x in R]})")
        await wb.close()
        # azzera: solo amministratori (dal servizio)
        from homeassistant.core import Context
        from homeassistant.exceptions import Unauthorized
        try:
            await hass.services.async_call(C.DOMAIN, C.SERVIZIO_AZZERA, {}, blocking=True, context=Context(user_id=anna.id)); ok(False, "azzera da utente normale: dovrebbe essere rifiutato")
        except Unauthorized:
            ok(True, "azzera_codice: un utente normale non può")
        await hass.services.async_call(C.DOMAIN, C.SERVIZIO_AZZERA, {}, blocking=True, context=Context(user_id=admin.id))
        r = await A(type="nduja_dashboard/codice_stato"); ok(r["result"]["impostato"] is False and r["result"]["attesa"] == 0, "azzera_codice (amministratore): niente codice, niente attese")
        r = await M(type="nduja_dashboard/codice_imposta", codice=None); ok(r["success"] and not r["result"]["impostato"], "togliere quando non c'è: va bene")
        await wm.close(); await wa.close()
    await hass.async_stop()
    print(f"\n{'tutto bene' if not falliti else str(falliti) + ' prove fallite'}")
    sys.exit(1 if falliti else 0)


asyncio.run(main())
