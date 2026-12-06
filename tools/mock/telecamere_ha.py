"""Prova delle foto di «✨ Cosa vede?» (0.8.11, #17 e #1) con il Home Assistant vero (il pacchetto Python): telecamere.py.

1. le funzioni dei comandi: salvataggio in Media › nduja › telecamere(/da_decidere), nomi senza sovrascrivere, permessi, errori
   (immagine che manca, niente cartella dei media), nomi validi e invalidi (../, file nascosti, «a capo», maiuscole, altre estensioni),
   collegamento simbolico verso fuori, permessi della scelta (vedere la telecamera; buttare le foto tenute solo amministratori),
   scelte lette dal layout (non dal browser), tieni/butta, pulizia delle foto non scelte dopo N ore (le tenute e i file d'altri mai), chiave diversa da «local»;
2. via websocket, con http, websocket_api, media_source e una telecamera di prova: utente normale, media_source/resolve_media trova il file,
   l'indirizzo firmato dà la stessa immagine, ai_task lo aprirebbe dal suo path, tieni/butta, schema che rifiuta ../ e le entità non camera.*, una foto ogni 5 s per telecamera.
Serve il pacchetto homeassistant (con numpy e av per il componente camera):
  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant numpy av
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/telecamere_ha.py
"""
import asyncio, os, shutil, socket, sys, tempfile, time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import aiohttp
import voluptuous as vol
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.components.camera import Camera, Image
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import telecamere as T

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

class Conn:
    def __init__(self, admin=True, legge=True):
        self.user = SimpleNamespace(is_admin=admin, permissions=SimpleNamespace(check_entity=lambda e, p: legge))
        self.out = []
    def send_result(self, i, r=None): self.out.append(("ok", r))
    def send_error(self, i, code, msg): self.out.append(("err", code))

async def chiama(hass, fn, msg, conn=None):
    conn = conn or Conn()
    await fn.__wrapped__(hass, conn, {"id": 1, **msg}) if hasattr(fn, "__wrapped__") else None
    return conn.out[-1]

async def prova_funzioni():
    cfg = tempfile.mkdtemp(); media = Path(cfg) / "media"; media.mkdir()
    hass = HomeAssistant(cfg)
    hass.config.media_dirs = {"local": str(media)}
    hass.states.async_set("camera.arlo_cancello", "idle")
    T.PAUSA_S = 0   # il limite di frequenza lo provo a parte, in fondo
    def lay(tieni=False, ore=None):   # le scelte stanno nel layout della plancia (lato Home Assistant)
        hass.data.setdefault(T.DOMAIN, {})["layout"] = {"telecamere": {**({"dopo": "tieni"} if tieni else {}), **({} if ore is None else {"pulisciOre": ore})}}
    jpeg = bytes.fromhex("ffd8ffe000104a46494600") + b"x" * 2000 + bytes.fromhex("ffd9")
    async def finta(h, eid, timeout=10, width=None, height=None): return Image("image/jpeg", jpeg)
    f_foto = T.ws_cam_foto.__wrapped__ if hasattr(T.ws_cam_foto, "__wrapped__") else None
    ok(f_foto is not None, "il comando si può chiamare (funzione asincrona sotto async_response)")
    with patch("homeassistant.components.camera.async_get_image", finta):
        lay()
        c = Conn(); await f_foto(hass, c, {"id": 1, "entity_id": "camera.arlo_cancello", "tieni": True, "pulisci_ore": 0})
        r = c.out[-1]; ok(r[0] == "ok", f"cam_foto risponde {r[0]}")
        ok(r[1]["cartella"] == "da_decidere", "«tieni» mandato dal browser ignorato: decide il layout (chiedi)")
        d = r[1]; ok(T.nome_valido(d["file"]) and d["cartella"] == "da_decidere", "nome " + d["file"])
        ok(d["media_content_id"] == f"media-source://media_source/local/nduja/telecamere/da_decidere/{d['file']}", d["media_content_id"])
        ok((media / "nduja/telecamere/da_decidere" / d["file"]).read_bytes() == jpeg, "file scritto con l'immagine")
        ok(d["anteprima"].startswith("data:image/jpeg;base64,"), "miniatura in base64")
        # due foto nello stesso secondo: nomi diversi
        lay(tieni=True)
        c2 = Conn(); await f_foto(hass, c2, {"id": 2, "entity_id": "camera.arlo_cancello"})
        c3 = Conn(); await f_foto(hass, c3, {"id": 3, "entity_id": "camera.arlo_cancello"})
        ok(c2.out[-1][1]["cartella"] == "telecamere" and c2.out[-1][1]["file"] != c3.out[-1][1]["file"] or c2.out[-1][1]["file"][:-4] != c3.out[-1][1]["file"][:-4], "tieni sempre: in telecamere/, nomi senza sovrascrivere " + c3.out[-1][1]["file"])
        # utente senza permesso, entità che non c'è
        c = Conn(admin=False, legge=False); await f_foto(hass, c, {"id": 4, "entity_id": "camera.arlo_cancello"}); ok(c.out[-1] == ("err", "unauthorized"), "utente senza permesso: unauthorized")
        c = Conn(); await f_foto(hass, c, {"id": 5, "entity_id": "camera.nessuna"}); ok(c.out[-1] == ("err", "not_found"), "telecamera che non c'è: not_found")
    async def rotta(*a, **k): raise HomeAssistantError("Unable to get image")
    with patch("homeassistant.components.camera.async_get_image", rotta):
        c = Conn(); await f_foto(hass, c, {"id": 6, "entity_id": "camera.arlo_cancello"}); ok(c.out[-1] == ("err", "no_image"), "immagine non disponibile: no_image")
    hass.config.media_dirs = {}
    c = Conn(); await f_foto(hass, c, {"id": 7, "entity_id": "camera.arlo_cancello"}); ok(c.out[-1] == ("err", "no_media"), "senza cartella dei media: no_media")
    hass.config.media_dirs = {"local": str(media)}
    # schema: nomi e azioni
    sch = vol.Schema(T.ws_cam_foto_scelta._ws_schema.schema if hasattr(T.ws_cam_foto_scelta, "_ws_schema") else {}, extra=vol.ALLOW_EXTRA)
    for nome, buono in [(d["file"], True), ("../../secrets.yaml", False), ("arlo_20261206-101010.jpg/../../x.jpg", False), (".arlo_20261206-101010.jpg", False), ("arlo_20261206-101010.jpg\x00", False), ("ARLO_20261206-101010.jpg", False), ("arlo_20261206-101010.txt", False), ("/etc/passwd", False), ("arlo_20261206-101010.jpg\n", False)]:
        ok(T.nome_valido(nome) == buono, f"nome {nome!r} {'valido' if buono else 'rifiutato'}")
        try:
            T.ws_cam_foto_scelta._ws_schema({"id": 1, "type": "nduja_dashboard/cam_foto_scelta", "file": nome, "azione": "butta"}); valido = True
        except vol.Invalid:
            valido = False
        ok(valido == buono, f"schema websocket per {nome!r}: {'passa' if valido else 'rifiutato'}")
    # percorso con collegamento simbolico fuori dalla cartella
    tel = media / "nduja/telecamere"; fuori = Path(cfg) / "segreto.jpg"; fuori.write_bytes(b"no")
    (tel / "arlo_20200101-000000.jpg").symlink_to(fuori)
    f_sc = T.ws_cam_foto_scelta.__wrapped__
    c = Conn(); await f_sc(hass, c, {"id": 8, "file": "arlo_20200101-000000.jpg", "azione": "butta"})
    ok(fuori.exists(), f"collegamento simbolico verso fuori: il file vero resta ({c.out[-1]})")
    lay()
    # permessi della scelta: serve poter vedere la telecamera della foto; buttare una foto tenuta solo gli amministratori
    c = Conn(admin=False, legge=False); await f_sc(hass, c, {"id": 90, "file": d["file"], "azione": "butta"})
    ok(c.out[-1] == ("err", "unauthorized") and (tel / "da_decidere" / d["file"]).exists(), "utente che non vede la telecamera: non può buttare")
    c = Conn(admin=False, legge=True); await f_sc(hass, c, {"id": 91, "file": c2.out[-1][1]["file"], "azione": "butta"})
    ok(c.out[-1] == ("err", "unauthorized") and (tel / c2.out[-1][1]["file"]).exists(), f"utente normale: non butta una foto già tenuta {c.out[-1]}")
    orfana = tel / "vecchia_cam_20261201-101010.jpg"; orfana.write_bytes(b"o")
    c = Conn(admin=False, legge=True); await f_sc(hass, c, {"id": 92, "file": orfana.name, "azione": "tieni"})
    ok(c.out[-1] == ("err", "unauthorized"), "telecamera che non esiste più: solo amministratori")
    ok(T.telecamera_del_file("arlo_cancello_20261206-101010_2.jpg") == "camera.arlo_cancello", "telecamera ricavata dal nome")
    # tieni: da da_decidere a telecamere
    c = Conn(); await f_sc(hass, c, {"id": 9, "file": d["file"], "azione": "tieni"})
    ok(c.out[-1][0] == "ok" and (tel / d["file"]).exists() and not (tel / "da_decidere" / d["file"]).exists(), "tieni: spostata in telecamere/")
    c = Conn(); await f_sc(hass, c, {"id": 10, "file": d["file"], "azione": "butta"})
    ok(c.out[-1][0] == "ok" and not (tel / d["file"]).exists(), "butta: cancellata")
    c = Conn(); await f_sc(hass, c, {"id": 11, "file": d["file"], "azione": "butta"})
    ok(c.out[-1] == ("err", "not_found"), "butta due volte: not_found")
    # pulizia: le foto non scelte più vecchie di N ore se ne vanno, le tenute no, i file con altri nomi no
    prov = tel / "da_decidere"
    vecchia = prov / "arlo_cancello_20261201-101010.jpg"; vecchia.write_bytes(b"v"); os.utime(vecchia, (time.time() - 30 * 3600,) * 2)
    giovane = prov / "arlo_cancello_20261206-101010.jpg"; giovane.write_bytes(b"g"); os.utime(giovane, (time.time() - 2 * 3600,) * 2)
    altro = prov / "mia_foto.jpg"; altro.write_bytes(b"a"); os.utime(altro, (time.time() - 99 * 3600,) * 2)
    tenuta = tel / "arlo_cancello_20261101-101010.jpg"; tenuta.write_bytes(b"t"); os.utime(tenuta, (time.time() - 999 * 3600,) * 2)
    with patch("homeassistant.components.camera.async_get_image", finta):
        lay(ore=0)
        c = Conn(); await f_foto(hass, c, {"id": 12, "entity_id": "camera.arlo_cancello"})
        ok(vecchia.exists(), "pulisci_ore 0: niente pulizia")
        lay(ore=24)
        c = Conn(); await f_foto(hass, c, {"id": 13, "entity_id": "camera.arlo_cancello"})
    ok(not vecchia.exists() and giovane.exists() and altro.exists() and tenuta.exists(), "pulizia dopo 24 ore: tolta solo la foto vecchia non scelta (non quella giovane, né file d'altri, né le tenute)")
    # chiave della cartella dei media diversa da «local»
    hass.config.media_dirs = {"media": str(media)}
    with patch("homeassistant.components.camera.async_get_image", finta):
        lay(tieni=True)
        c = Conn(); await f_foto(hass, c, {"id": 14, "entity_id": "camera.arlo_cancello"})
    ok(c.out[-1][1]["media_content_id"].startswith("media-source://media_source/media/nduja/telecamere/"), "cartella con un'altra chiave: " + c.out[-1][1]["media_content_id"])
    await hass.async_stop(force=True)
    shutil.rmtree(cfg, ignore_errors=True)


class Prova(Camera):
    _attr_name = "Arlo prova"
    _attr_unique_id = "arlo_prova"
    def __init__(self): super().__init__(); self.n = 0
    async def async_camera_image(self, width=None, height=None):
        self.n += 1
        return bytes.fromhex("ffd8ffe000104a46494600") + bytes([self.n]) * 3000 + bytes.fromhex("ffd9")

async def prova_websocket():
    T.PAUSA_S = 5
    cfg = tempfile.mkdtemp(); media = Path(cfg) / "media"; media.mkdir()
    hass = HomeAssistant(cfg); hass.config.media_dirs = {"local": str(media)}
    await hass.async_start(); loader.async_setup(hass)
    from homeassistant.helpers import entity_registry as er, device_registry as dr, area_registry as ar, floor_registry as fr, label_registry as lr, category_registry as cr
    for m in (lr, fr, ar, dr, er, cr):
        await m.async_load(hass)
    hass.config_entries = ConfigEntries(hass, {}); await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    s = socket.socket(); s.bind(("127.0.0.1", 0)); porta = s.getsockname()[1]; s.close()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    assert await async_setup_component(hass, "media_source", {})
    assert await async_setup_component(hass, "camera", {})
    from homeassistant.components.camera.const import DATA_COMPONENT
    await hass.data[DATA_COMPONENT].async_add_entities([Prova()])
    await hass.http.start()
    from custom_components.nduja_dashboard.telecamere import async_setup_telecamere
    async_setup_telecamere(hass); async_setup_telecamere(hass)   # due volte: niente doppioni
    eid = next(x for x in hass.states.async_entity_ids("camera"))
    admin = await hass.auth.async_create_user("Mario", group_ids=["system-admin"])
    anna = await hass.auth.async_create_user("Anna", group_ids=["system-users"])
    tok = {}
    for u in (admin, anna):
        rt = await hass.auth.async_create_refresh_token(u, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
        tok[u.name] = hass.auth.async_create_access_token(rt)
    async with aiohttp.ClientSession() as sess:
        async def collega(nome):
            w = await sess.ws_connect(f"http://127.0.0.1:{porta}/api/websocket")
            await w.receive_json(); await w.send_json({"type": "auth", "access_token": tok[nome]}); assert (await w.receive_json())["type"] == "auth_ok"
            n = [0]
            async def cmd(**m):
                n[0] += 1; await w.send_json({"id": n[0], **m})
                while True:
                    r = await w.receive_json()
                    if r.get("id") == n[0]: return r
            return cmd
        A = await collega("Anna"); M = await collega("Mario")
        r = await A(type="nduja_dashboard/cam_foto", entity_id=eid)
        ok(r["success"], f"{eid}: cam_foto riuscito (utente normale)")
        f = r["result"]; print("   ", {k: (v[:40] + "…" if isinstance(v, str) and len(v) > 40 else v) for k, v in f.items()})
        p = media / "nduja/telecamere/da_decidere" / f["file"]
        ok(p.exists() and p.read_bytes()[11:12] == bytes([1]), "il file salvato è l'immagine data dalla telecamera")
        r = await A(type="media_source/resolve_media", media_content_id=f["media_content_id"])
        ok(r["success"] and f["file"] in r["result"]["url"] and r["result"]["mime_type"] == "image/jpeg", f"media_source lo trova: {r.get('result', r.get('error'))}")
        async with sess.get(f"http://127.0.0.1:{porta}{r['result']['url']}") as h:
            ok(h.status == 200 and (await h.read()) == p.read_bytes(), "l'indirizzo firmato restituisce la stessa immagine (miniatura dal browser)")
        # l'IA (ai_task) apre l'allegato così: media_source.async_resolve_media → path
        from homeassistant.components import media_source
        rm = await media_source.async_resolve_media(hass, f["media_content_id"], None)
        ok(rm.path and Path(rm.path).read_bytes() == p.read_bytes(), "ai_task trova il file con il suo path (stesso file)")
        r = await A(type="nduja_dashboard/cam_foto_scelta", file=f["file"], azione="tieni")
        ok(r["success"] and (media / "nduja/telecamere" / f["file"]).exists(), "tieni → telecamere/")
        r = await A(type="nduja_dashboard/cam_foto_scelta", file="../../configuration.yaml", azione="butta")
        ok(not r["success"] and r["error"]["code"] == "invalid_format", "nome con ../ rifiutato dallo schema")
        r = await A(type="nduja_dashboard/cam_foto_scelta", file=f["file"], azione="butta")
        ok(not r["success"] and r["error"]["code"] == "unauthorized" and (media / "nduja/telecamere" / f["file"]).exists(), "utente normale: la foto tenuta non la butta")
        r = await M(type="nduja_dashboard/cam_foto_scelta", file=f["file"], azione="butta")
        ok(r["success"] and not (media / "nduja/telecamere" / f["file"]).exists(), "amministratore: butta → cancellata")
        r = await A(type="nduja_dashboard/cam_foto", entity_id=eid)
        ok(not r["success"] and r["error"]["code"] == "too_soon", "subito un'altra foto della stessa telecamera: too_soon (una ogni 5 s)")
        r = await A(type="nduja_dashboard/cam_foto", entity_id="light.cucina")
        ok(not r["success"] and r["error"]["code"] == "invalid_format", "solo camera.*")
    await hass.http.stop() if hasattr(hass.http, "stop") else None
    await hass.async_stop(force=True)


async def main():
    print("— funzioni"); await prova_funzioni()
    print("— websocket"); await prova_websocket()
    print("✗ %d problemi" % falliti if falliti else "✓ tutto bene")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
