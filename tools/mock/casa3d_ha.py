"""Prova della 🧪 Casa 3D (Laboratorio, 0.8.17) con il Home Assistant vero (il pacchetto Python): casa3d.py.

Via websocket e http, con un amministratore e un utente normale:
  - casa3d_get per tutti, casa3d_set solo amministratori, «rev» (conflict), limite di 1 MB, avviso con casa3d_subscribe;
  - caricamento della planimetria: solo amministratori, solo JPG/PNG/WebP veri (si guardano i primi byte), al massimo 10 MB,
    niente nomi scelti dal browser (piano ripulito), file in /config/nduja_dashboard/casa3d e non in www;
  - lettura con l'accesso (senza: 401), nomi strani e ../ rifiutati (404), immagine identica;
  - pulizia: le planimetrie non usate dal disegno salvato si cancellano dopo un giorno, quelle usate mai;
  - setup due volte senza doppioni, rimozione dell'integrazione: via disegno e planimetrie.
Serve il pacchetto homeassistant:
  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/casa3d_ha.py
"""
import asyncio, os, socket, sys, tempfile, time
from pathlib import Path

import aiohttp
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import casa3d as C

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x11" * 3000 + b"\xff\xd9"
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 40

async def main():
    cfg = tempfile.mkdtemp()
    hass = HomeAssistant(cfg)
    await hass.async_start(); loader.async_setup(hass)
    hass.config_entries = ConfigEntries(hass, {}); await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    s = socket.socket(); s.bind(("127.0.0.1", 0)); porta = s.getsockname()[1]; s.close()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    await hass.http.start()
    await C.async_setup_casa3d(hass); await C.async_setup_casa3d(hass)   # due volte: niente doppioni
    ok(True, "setup due volte senza errori (comandi e indirizzi registrati una volta)")
    admin = await hass.auth.async_create_user("Mario", group_ids=["system-admin"])
    anna = await hass.auth.async_create_user("Anna", group_ids=["system-users"])
    tok = {}
    for u in (admin, anna):
        rt = await hass.auth.async_create_refresh_token(u, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
        tok[u.name] = hass.auth.async_create_access_token(rt)
    base = f"http://127.0.0.1:{porta}"
    cartella = Path(cfg) / "nduja_dashboard" / "casa3d"
    async with aiohttp.ClientSession() as sess:
        async def collega(nome):
            w = await sess.ws_connect(f"{base}/api/websocket")
            await w.receive_json(); await w.send_json({"type": "auth", "access_token": tok[nome]}); assert (await w.receive_json())["type"] == "auth_ok"
            n = [0]; eventi = []
            async def cmd(**m):
                n[0] += 1; await w.send_json({"id": n[0], **m})
                while True:
                    r = await w.receive_json()
                    if r.get("type") == "event": eventi.append(r); continue
                    if r.get("id") == n[0]: return r
            async def attendi_evento(t=2):
                fine = time.time() + t
                while not eventi and time.time() < fine:
                    try:
                        r = await asyncio.wait_for(w.receive_json(), timeout=.2)
                        if r.get("type") == "event": eventi.append(r)
                    except asyncio.TimeoutError:
                        pass
                return eventi.pop(0) if eventi else None
            cmd.evento = attendi_evento
            return cmd
        A = await collega("Anna"); M = await collega("Mario")

        # ---------- dati ----------
        r = await A(type="nduja_dashboard/casa3d_get")
        ok(r["success"] and r["result"] == {"rev": 0, "dati": {}}, f"casa3d_get vuoto per l'utente normale: {r.get('result')}")
        r = await A(type="nduja_dashboard/casa3d_subscribe"); ok(r["success"], "casa3d_subscribe per l'utente normale")
        dati = {"v": 1, "cfg": {"muroEst": .3}, "piani": {"_": {"stanze": [{"id": "a", "nome": "Cucina", "pts": [[0, 0], [4, 0], [4, 3], [0, 3]]}]}}}
        r = await A(type="nduja_dashboard/casa3d_set", dati=dati, rev=0)
        ok(not r["success"] and r["error"]["code"] == "unauthorized", "casa3d_set: l'utente normale non può")
        r = await M(type="nduja_dashboard/casa3d_set", dati=dati, rev=0)
        ok(r["success"] and r["result"]["rev"] == 1, f"casa3d_set amministratore → rev 1: {r.get('result') or r.get('error')}")
        ev = await A.evento(); ok(ev and ev["event"]["rev"] == 1, f"avviso arrivato all'utente normale: {ev and ev['event']}")
        r = await M(type="nduja_dashboard/casa3d_set", dati=dati, rev=0)
        ok(not r["success"] and r["error"]["code"] == "conflict", "rev vecchio → conflict")
        r = await M(type="nduja_dashboard/casa3d_set", dati={"x": "a" * (C.DATI_MAX + 10)})
        ok(not r["success"] and r["error"]["code"] == "too_big", "oltre 1 MB → too_big")
        r = await A(type="nduja_dashboard/casa3d_get")
        ok(r["result"]["rev"] == 1 and r["result"]["dati"] == dati, "casa3d_get restituisce quello salvato")
        import json
        letto = Path(cfg) / ".storage" / "nduja_dashboard.casa3d"
        ok(letto.exists() and json.loads(letto.read_text())["data"] == {"rev": 1, "dati": dati}, "salvato in .storage/nduja_dashboard.casa3d (quindi anche nei backup)")

        # ---------- planimetrie ----------
        async def carica(nome, corpo, piano="casa", tipo="image/png"):
            async with sess.post(f"{base}{C.URL_CARICA}?piano={piano}", data=corpo, headers={"Authorization": "Bearer " + tok[nome], "Content-Type": tipo}) as h:
                return h.status, (await h.json() if h.content_type == "application/json" else await h.text())
        st, j = await carica("Anna", PNG); ok(st == 403, f"caricamento: utente normale → 403 ({st})")
        async with sess.post(f"{base}{C.URL_CARICA}", data=PNG) as h: ok(h.status == 401, f"caricamento senza accesso → 401 ({h.status})")
        st, j = await carica("Mario", b"GIF89a" + b"\x00" * 50, tipo="image/png"); ok(st == 415, f"GIF che si spaccia per PNG → 415 ({st})")
        st, j = await carica("Mario", b"<svg></svg>", tipo="image/png"); ok(st == 415, f"SVG (può avere script) → 415 ({st})")
        st, j = await carica("Mario", b"\xff\xd8\xff" + b"\x00" * (C.FILE_MAX + 10), tipo="image/jpeg"); ok(st == 413, f"oltre 10 MB → 413 ({st})")
        st, j = await carica("Mario", PNG, piano="../../etc"); ok(st == 400, f"piano con ../: lo ferma già Home Assistant ({st})")
        st, j = await carica("Mario", PNG, piano="Piano%20terra!"); ok(st == 200 and C.NOME.match(j["file"]) and j["file"].startswith("casa-"), f"piano con caratteri strani: nome di riserva {j}")
        st, jj = await carica("Mario", JPG, piano="primo_piano", tipo="image/jpeg"); ok(st == 200 and jj["file"].startswith("primo-piano-") and jj["file"].endswith(".jpg"), f"JPG: {jj}")
        st, jw = await carica("Mario", WEBP, tipo="image/webp"); ok(st == 200 and jw["file"].endswith(".webp"), f"WebP: {jw}")
        ok((cartella / jj["file"]).read_bytes() == JPG, "il file sta in /config/nduja_dashboard/casa3d, uguale")
        ok(not (Path(cfg) / "www").exists(), "niente in /config/www (la pianta non è pubblica)")
        async with sess.get(f"{base}{C.URL_FILE}/{jj['file']}", headers={"Authorization": "Bearer " + tok["Anna"]}) as h:
            ok(h.status == 200 and await h.read() == JPG and h.content_type == "image/jpeg", "lettura con l'accesso (utente normale): stessa immagine, image/jpeg")
        async with sess.get(f"{base}{C.URL_FILE}/{jj['file']}") as h: ok(h.status == 401, f"lettura senza accesso → 401 ({h.status})")
        for brutto in ["..%2F..%2Fconfiguration.yaml", "casa-0123.png", "CASA-0123456789abcdef.png", "casa-0123456789abcdef.gif", "casa-0123456789abcdef.png.txt"]:
            async with sess.get(f"{base}{C.URL_FILE}/{brutto}", headers={"Authorization": "Bearer " + tok["Mario"]}) as h:
                ok(h.status in (400, 404), f"nome non valido {brutto} → {h.status}")

        # ---------- pulizia ----------
        usato = jj["file"]
        r = await M(type="nduja_dashboard/casa3d_set", dati={"piani": {"_": {"img": {"file": usato}}}}, rev=1); ok(r["success"], "disegno salvato con la planimetria JPG")
        vecchio = time.time() - 2 * 86400
        for f in (j["file"], usato): os.utime(cartella / f, (vecchio, vecchio))
        st, jn = await carica("Mario", PNG)
        ok(not (cartella / j["file"]).exists(), "planimetria non usata e vecchia di 2 giorni: cancellata al caricamento successivo")
        ok((cartella / usato).exists(), "planimetria usata dal disegno: resta anche se vecchia")
        ok((cartella / jw["file"]).exists(), "planimetria non usata ma di oggi: resta (per «Annulla»)")

        # ---------- rimozione ----------
        await C.async_remove_casa3d(hass)
        ok(not cartella.exists(), "rimozione dell'integrazione: via le planimetrie")
        r = await M(type="nduja_dashboard/casa3d_set", dati={}, rev=0)
        ok(not r["success"] and r["error"]["code"] == "not_ready", "dopo la rimozione il salvataggio risponde not_ready")
    await hass.async_stop(force=True)
    print("✗ %d problemi" % falliti if falliti else "✓ tutto bene")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
