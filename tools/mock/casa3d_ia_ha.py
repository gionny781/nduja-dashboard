"""Prova della 🧪 Casa 3D · parte 4 (0.8.20) con il Home Assistant vero (il pacchetto Python): casa3d.py e copie.py.

  - casa3d_ia: solo amministratori; ai_task.generate_data riceve l'immagine come allegato della cartella dei media
    (media-source://media_source/local/nduja/casa3d_ia/…); il file esiste durante la domanda e sparisce subito dopo,
    anche quando l'IA dà errore; immagini non valide, entità sbagliate, niente cartella dei media → errori chiari;
  - copie di sicurezza: il disegno della Casa 3D entra nella copia solo se c'è; ripristinandola torna (e le plance aperte lo sanno);
    una copia senza disegno lo lascia com'è; un file importato con «casa3d» non valido è rifiutato;
  - le planimetrie usate da una copia non si cancellano anche se il disegno non le usa più.
Serve il pacchetto homeassistant:  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/casa3d_ia_ha.py
"""
import asyncio, base64, os, socket, sys, tempfile, time
from pathlib import Path

import aiohttp
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant, SupportsResponse
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import casa3d as C
from custom_components.nduja_dashboard import copie as CP
from custom_components.nduja_dashboard.const import DOMAIN

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

JPG = b"\xff\xd8\xff\xe0" + b"\x11" * 3000 + b"\xff\xd9"
RISPOSTA = '{"stanze":[{"nome":"Cucina","punti":[[0,0],[500,0],[500,500],[0,500]]}],"porte":[],"finestre":[],"quota":null}'

async def main():
    cfg = tempfile.mkdtemp()
    media = Path(cfg) / "media"; media.mkdir()
    hass = HomeAssistant(cfg)
    hass.config.media_dirs = {"local": str(media)}
    await hass.async_start(); loader.async_setup(hass)
    hass.config_entries = ConfigEntries(hass, {}); await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    s = socket.socket(); s.bind(("127.0.0.1", 0)); porta = s.getsockname()[1]; s.close()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    await hass.http.start()
    await C.async_setup_casa3d(hass)
    # l'IA finta: un servizio ai_task.generate_data che guarda l'allegato
    viste = []
    async def genera(call):
        att = call.data["attachments"][0]
        mid = att["media_content_id"]; rel = mid.split("media-source://media_source/local/", 1)[1]
        p = media / rel
        viste.append({"id": mid, "tipo": att["media_content_type"], "esiste": p.is_file(), "byte": p.read_bytes() if p.is_file() else b"", "istr": call.data["instructions"], "path": p})
        if viste[-1]["istr"].startswith("ERRORE"):
            raise HomeAssistantError("Error generating content: 429 RESOURCE_EXHAUSTED")
        return {"conversation_id": "x", "data": RISPOSTA}
    hass.services.async_register("ai_task", "generate_data", genera, supports_response=SupportsResponse.ONLY)
    hass.states.async_set("ai_task.finto", "unknown", {"supported_features": 3})
    admin = await hass.auth.async_create_user("Mario", group_ids=["system-admin"])
    anna = await hass.auth.async_create_user("Anna", group_ids=["system-users"])
    tok = {}
    for u in (admin, anna):
        rt = await hass.auth.async_create_refresh_token(u, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
        tok[u.name] = hass.auth.async_create_access_token(rt)
    base = f"http://127.0.0.1:{porta}"
    async with aiohttp.ClientSession() as sess:
        async def collega(nome):
            w = await sess.ws_connect(f"{base}/api/websocket", max_msg_size=0)
            await w.receive_json(); await w.send_json({"type": "auth", "access_token": tok[nome]}); assert (await w.receive_json())["type"] == "auth_ok"
            n = [0]
            async def cmd(**m):
                n[0] += 1; await w.send_json({"id": n[0], **m})
                while True:
                    r = await w.receive_json()
                    if r.get("id") == n[0] and r.get("type") == "result": return r
            return cmd
        A = await collega("Anna"); M = await collega("Mario")
        b64 = base64.b64encode(JPG).decode()
        istr = "Leggi la planimetria e rispondi con il JSON delle stanze."

        # ---------- ✨ casa3d_ia ----------
        r = await A(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.finto", istruzioni=istr, immagine=b64)
        ok(not r["success"] and r["error"]["code"] == "unauthorized", "casa3d_ia: l'utente normale non può")
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.finto", istruzioni=istr, immagine=b64)
        ok(r["success"] and r["result"]["data"] == RISPOSTA, f"casa3d_ia: la risposta dell'IA torna alla plancia ({str(r.get('result') or r.get('error'))[:80]})")
        v = viste[-1]
        ok(v["esiste"] and v["byte"] == JPG and v["tipo"] == "image/jpeg", "l'IA ha ricevuto proprio l'immagine, come allegato JPEG")
        ok(v["id"].startswith("media-source://media_source/local/nduja/casa3d_ia/pianta-"), f"allegato dalla cartella dei media: {v['id']}")
        ok(not v["path"].exists(), "finita la domanda, l'immagine non c'è più nei media")
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.finto", istruzioni="ERRORE " + istr, immagine=b64)
        ok(not r["success"] and r["error"]["code"] == "ia" and "429" in r["error"]["message"], f"errore dell'IA passato alla plancia: {r.get('error')}")
        ok(not viste[-1]["path"].exists(), "anche con l'errore l'immagine è stata tolta")
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.finto", istruzioni=istr, immagine=base64.b64encode(b"GIF89a" + b"\0" * 40).decode())
        ok(not r["success"] and r["error"]["code"] == "invalid_format", "una GIF (o altro che non è JPG/PNG) → invalid_format")
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.finto", istruzioni=istr, immagine="non è base64 !!")
        ok(not r["success"] and r["error"]["code"] == "invalid_format", "base64 rotto → invalid_format")
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="light.cucina", istruzioni=istr, immagine=b64)
        ok(not r["success"] and r["error"]["code"] == "invalid_format", "entità che non è ai_task → rifiutata")
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.non_ce", istruzioni=istr, immagine=b64)
        ok(not r["success"] and r["error"]["code"] == "not_found", "ai_task che non esiste → not_found")
        hass.config.media_dirs = {}
        r = await M(type="nduja_dashboard/casa3d_ia", entity_id="ai_task.finto", istruzioni=istr, immagine=b64)
        ok(not r["success"] and r["error"]["code"] == "no_media", "senza cartella dei media → no_media (la plancia lo spiega)")
        hass.config.media_dirs = {"local": str(media)}
        ok(not any((media / "nduja" / "casa3d_ia").iterdir()), "nella cartella dei media non resta niente")

        # ---------- 🛟 copie di sicurezza ----------
        data = hass.data[DOMAIN]
        data["layout"] = {"configured": True}; data["store"] = Store(hass, 1, f"{DOMAIN}.prova_layout")
        data["casa"] = {}; data["casa_store"] = Store(hass, 1, f"{DOMAIN}.prova_casa")
        copie = CP.Copie(hass, f"{DOMAIN}_ev_l", f"{DOMAIN}_ev_c", lambda n: None, 512 * 1024, 40)
        await copie.async_carica(); data["copie"] = copie
        c0 = await copie.async_crea("guidata")
        x0 = await copie.async_contenuto(copie.trova(c0["id"]))
        ok("casa3d" not in x0, "senza disegno la copia è uguale a prima (niente «casa3d»)")
        # un disegno con planimetria
        cartella = Path(cfg) / "nduja_dashboard" / "casa3d"; cartella.mkdir(parents=True, exist_ok=True)
        vecchia = "casa-0123456789abcdef.jpg"; (cartella / vecchia).write_bytes(JPG)
        os.utime(cartella / vecchia, (time.time() - 3 * 86400, time.time() - 3 * 86400))
        dis = {"v": 1, "cfg": {"alt": 2.7}, "piani": {"terra": {"img": {"file": vecchia}, "stanze": [{"id": "a", "nome": "Cucina", "pts": [[0, 0], [4, 0], [4, 3], [0, 3]]}],
               "scale": [{"id": "s", "tipo": "elle", "x": 1, "y": 1, "a": 0}]}, "primo": {"stanze": [{"id": "b", "nome": "Camera", "pts": [[0, 0], [4, 0], [4, 3], [0, 3]]}]}}}
        r = await M(type="nduja_dashboard/casa3d_set", dati=dis); rev = r["result"]["rev"]
        c1 = await copie.async_crea("guidata")
        x1 = await copie.async_contenuto(copie.trova(c1["id"]))
        ok(x1.get("casa3d") == dis, "con il disegno, la copia lo contiene tutto (piani, scale, planimetria)")
        # il disegno cambia: niente più planimetria → il file resta perché la copia lo usa
        dis2 = {"v": 1, "cfg": {"alt": 2.7}, "piani": {"terra": {"stanze": []}}}
        await M(type="nduja_dashboard/casa3d_set", dati=dis2)
        async with sess.post(f"{base}{C.URL_CARICA}?piano=terra", data=JPG, headers={"Authorization": "Bearer " + tok["Mario"], "Content-Type": "image/jpeg"}) as h: await h.json()
        ok((cartella / vecchia).exists(), "la planimetria vecchia non usata dal disegno resta: la usa una copia di sicurezza")
        # ripristino
        sub = await M(type="nduja_dashboard/casa3d_subscribe")
        cambiate = await copie.async_applica(copie.valida(x1), admin.id)
        ok("casa3d" in cambiate and C.disegno(hass) == dis, f"ripristinando la copia torna il disegno ({cambiate})")
        ok(hass.data[DOMAIN]["casa3d"]["rev"] > rev, "rev del disegno avanti: le plance aperte lo rileggono")
        cambiate = await copie.async_applica(copie.valida(x0), admin.id)
        ok("casa3d" not in cambiate and C.disegno(hass) == dis, "una copia senza disegno (di prima della 0.8.20) lo lascia com'è")
        for brutto in [{"layout": {}, "casa3d": "x"}, {"layout": {}, "casa3d": {"piani": []}}, {"layout": {}, "casa3d": {"piani": {}, "x": "a" * (C.DATI_MAX + 5)}}]:
            try:
                copie.valida(brutto); ok(False, f"importazione con casa3d non valido accettata: {str(brutto)[:40]}")
            except Exception:
                ok(True, f"importazione con casa3d non valido rifiutata: {str(brutto)[:40]}…")
        ok(copie.valida({"layout": {}, "casa3d": dis})["casa3d"] == dis, "importazione con un disegno valido accettata")
        # il ws di ripristino passa «casa3d» alla plancia
        CP.async_setup_copie  # (registrato dall'integrazione vera; qui basta la classe)
    await hass.http.stop(); await hass.async_stop(force=True)
    print("✓ tutto bene" if not falliti else f"✗ {falliti} controlli falliti")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
