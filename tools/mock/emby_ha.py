"""Prova del backend di «🎬 Film e TV» con Emby (0.8.42) e il Home Assistant vero (il pacchetto Python): jellyfin.py.

Un finto server Emby (aiohttp, dati inventati) che risponde come dice la documentazione pubblica di Emby:
  - chiave API nell'intestazione X-Emby-Token (senza: 401); nessuna via «UserItems»/«UserViews»/«Users/Me» (quelle sono di Jellyfin);
  - id dei titoli NUMERICI; in «Fields» solo i nomi dell'elenco di Emby (ChildCount o ChannelInfo → 500, per accorgersene);
  - /System/Info/Public senza chiave, /Users/Query con la chiave, /Sessions, POST /Sessions/{id}/Playing e /Playing/{comando}.
Controlla, via websocket:
  - senza Jellyfin né Emby: jf_info → server null; jf_emby e jf_emby_salva solo per gli amministratori;
  - jf_emby_salva: indirizzo sbagliato → jf_spento, chiave sbagliata → jf_token, un Jellyfin all'indirizzo → jf_jellyfin; poi salva,
    sceglie il primo amministratore e la chiave non torna mai indietro (né in jf_emby né in jf_info);
  - con Emby: jf_info (tipo emby, librerie, TV), jf_items (conteggi, pagine, continua, recenti), immagini firmate, jf_item, jf_episodi, jf_tv;
  - jf_sessioni (solo quelle che ricevono video, con quello che guardano), jf_play, jf_comando;
  - con Jellyfin e Emby insieme: si usa Jellyfin come prima; con jfServer = "emby" si usa Emby;
  - proposta dalla configurazione YAML di Home Assistant (media_player: platform: emby) e jf_emby_togli.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant jellyfin-apiclient-python==1.11.0
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/emby_ha.py
"""
import asyncio, json, socket, sys, tempfile
from pathlib import Path
from types import SimpleNamespace

import aiohttp
from aiohttp import web
from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import jellyfin as J

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

def porta_libera():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

CHIAVE = "0123456789abcdef0123456789abcdef"   # chiave API inventata
UID = "5d1c0ffee5d1c0ffee5d1c0ffee5d1c0"
FILM = [{"Id": str(100 + i), "Name": f"Film finto {i + 1}", "Type": "Movie", "ProductionYear": 2001 + i, "Genres": ["Commedia" if i % 2 else "Avventura"],
         "CommunityRating": 7 + i / 10, "RunTimeTicks": (100 + i) * 600_000_000, "ImageTags": {"Primary": f"e{i}"}, "BackdropImageTags": [f"b{i}"],
         "UserData": {"Played": i == 0, "PlayedPercentage": 25.0 if i == 1 else None}} for i in range(9)]
SERIE = [{"Id": "200", "Name": "Serie finta", "Type": "Series", "ProductionYear": 2024, "Genres": ["Giallo"], "ImageTags": {"Primary": "s0"}, "UserData": {"UnplayedItemCount": 2}}]
EPISODI = [{"Id": str(300 + s * 10 + e), "Name": f"Puntata {e}", "Type": "Episode", "SeriesId": "200", "SeriesName": "Serie finta", "ParentIndexNumber": s,
            "IndexNumber": e, "SeasonName": f"Stagione {s}", "ImageTags": {"Primary": f"p{s}{e}"}, "UserData": {"Played": s == 1}, "Overview": "Trama inventata."}
           for s in (1, 2) for e in (1, 2)]
# 0.8.48 (#64): come certi Emby veri, un film senza il tag della locandina (non ancora indicizzata) e uno con un tag che Emby non accetta più
FILM[8]["ImageTags"] = {}
FILM[7]["ImageTags"] = {"Primary": "vecchio"}
CANALI = [{"Id": str(400 + i), "Name": f"Canale finto {i + 1}", "ChannelNumber": str(i + 1), "ImageTags": {"Primary": f"c{i}"},
           "CurrentProgram": {"Name": f"Programma finto {i + 1}", "StartDate": "2026-12-20T19:00:00Z", "EndDate": "2026-12-20T20:00:00Z"}} for i in range(4)]
SESSIONI = [
    {"Id": "a1b2c3", "DeviceName": "TV salotto", "Client": "Emby for Android TV", "DeviceId": "d1", "SupportsRemoteControl": True, "PlayableMediaTypes": ["Audio", "Video"],
     "NowPlayingItem": {**EPISODI[2], "RunTimeTicks": 2_700_000_000 * 10, "MediaType": "Video"}, "PlayState": {"PositionTicks": 6_000_000_000, "IsPaused": False}},
    {"Id": "d4e5f6", "DeviceName": "Telefono finto", "Client": "Emby for Android", "DeviceId": "d2", "SupportsRemoteControl": True, "PlayableMediaTypes": ["Audio", "Video"]},
    {"Id": "999aaa", "DeviceName": "Cassa finta", "Client": "DLNA", "DeviceId": "d3", "SupportsRemoteControl": True, "PlayableMediaTypes": ["Audio"]},
    {"Id": "777bbb", "DeviceName": "Programma di servizio", "Client": "Script", "DeviceId": "d4", "SupportsRemoteControl": False, "PlayableMediaTypes": []},
]
# i nomi di «Fields» che la documentazione di Emby elenca per /Items (niente ChildCount né ChannelInfo)
CAMPI_EMBY = set("Budget Chapters DateCreated Genres HomePageUrl ImageTags IndexOptions MediaStreams Overview ParentId Path People ProviderIds PrimaryImageAspectRatio Revenue SortName Studios Taglines".split())
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000") + b"\x1f\x15\xc4\x89" + b"\x00" * 30


def senza_tag(x):
    if isinstance(x, list):
        return [senza_tag(v) for v in x]
    if isinstance(x, dict):
        return {k: senza_tag(v) for k, v in x.items() if k != "ImageTags"}
    return x


class FintoEmby:
    def __init__(self, prodotto="Emby Server"):
        self.visti, self.post, self.prodotto, self.img_visti = [], [], prodotto, []
        a = web.Application(middlewares=[self.controllo]); r = a.router
        r.add_get("/System/Info/Public", lambda q: web.json_response({"ServerName": "Emby finto", "Version": "4.9.0.0", "Id": "f00dcafe" * 4, "ProductName": self.prodotto, "LocalAddress": "http://127.0.0.1"}))
        r.add_get("/Users/Query", lambda q: web.json_response({"Items": [
            {"Id": "11111111111111111111111111111111", "Name": "Ospite", "Policy": {"IsAdministrator": False}},
            {"Id": "22222222222222222222222222222222", "Name": "Spento", "Policy": {"IsAdministrator": True, "IsDisabled": True}},
            {"Id": UID, "Name": "Capo", "Policy": {"IsAdministrator": True}}], "TotalRecordCount": 3}))
        r.add_get(f"/Users/{UID}/Views", lambda q: web.json_response({"Items": [{"Id": "1", "Name": "Film", "CollectionType": "movies"}, {"Id": "2", "Name": "Serie", "CollectionType": "tvshows"},
                                                                                {"Id": "3", "Name": "TV", "CollectionType": "livetv"}]}))
        r.add_get("/LiveTv/Channels", self.canali)
        r.add_get(f"/Users/{UID}/Items/Resume", lambda q: web.json_response({"Items": [FILM[1], EPISODI[2]], "TotalRecordCount": 2}))
        r.add_get(f"/Users/{UID}/Items/Latest", lambda q: web.json_response(list(reversed(FILM[-4:])) + SERIE))
        r.add_get(f"/Users/{UID}/Items", self.items)
        r.add_get(f"/Users/{UID}/Items/{{id}}", self.item)
        r.add_get("/Genres", lambda q: web.json_response({"Items": [{"Name": "Avventura"}, {"Name": "Commedia"}, {"Name": "Giallo"}]}))
        r.add_get("/Shows/{id}/Episodes", lambda q: web.json_response({"Items": EPISODI if q.match_info["id"] == "200" else []}))
        r.add_get("/Shows/NextUp", lambda q: web.json_response({"Items": [EPISODI[2]]}))
        r.add_get("/Items/{id}/Images/{tipo}", self.immagine)
        r.add_get("/Sessions", lambda q: web.json_response(SESSIONI if q.query.get("ControllableByUserId") == UID else []))
        r.add_post("/Sessions/{id}/Playing", self.gioca)
        r.add_post("/Sessions/{id}/Playing/{cmd}", self.gioca)
        self.app = a

    async def immagine(self, q):
        """0.8.48: le richieste d'immagine si annotano; col tag «vecchio» Emby risponde 404 (come con ValidateImageTags), senza tag dà l'immagine"""
        self.img_visti.append((q.match_info["id"], q.query.get("tag", "")))
        if q.query.get("tag") == "vecchio":
            return web.Response(status=404)
        return web.Response(body=PNG, content_type="image/png")

    @web.middleware
    async def controllo(self, req, handler):
        self.visti.append(req.path_qs)
        if req.path == "/System/Info/Public":
            return await handler(req)
        if req.headers.get("X-Emby-Token") != CHIAVE:
            return web.Response(status=401, text="Access token is invalid or expired.")
        campi = [c for c in req.query.get("Fields", "").split(",") if c]
        if any(c not in CAMPI_EMBY for c in campi):
            return web.Response(status=500, text="Requested value '%s' was not found." % next(c for c in campi if c not in CAMPI_EMBY))
        r = await handler(req)
        # come Emby (0.8.46): nelle richieste dei titoli (Items, episodi) i tag delle immagini arrivano solo se «Fields» contiene ImageTags
        if "ImageTags" not in campi and ("/Items" in req.path or req.path.startswith("/Shows/")) and r.content_type == "application/json" and r.body:
            r = web.json_response(senza_tag(json.loads(r.body)), status=r.status)
        return r

    async def canali(self, q):
        if q.query.get("Limit") == "0":
            return web.json_response({"Items": [], "TotalRecordCount": len(CANALI)})
        L = CANALI if q.query.get("AddCurrentProgram") == "true" else [{k: v for k, v in c.items() if k != "CurrentProgram"} for c in CANALI]
        return web.json_response({"Items": L, "TotalRecordCount": len(L)})

    async def items(self, q):
        t = q.query.get("IncludeItemTypes", "")
        L = (FILM if "Movie" in t else []) + (SERIE if "Series" in t else [])
        if q.query.get("SearchTerm"):
            L = [x for x in L if q.query["SearchTerm"].lower() in x["Name"].lower()]
        a, n = int(q.query.get("StartIndex", 0)), int(q.query.get("Limit", 100))
        return web.json_response({"Items": L[a:a + n], "TotalRecordCount": len(L)})

    async def item(self, q):
        x = next((i for i in FILM + SERIE + EPISODI if i["Id"] == q.match_info["id"]), None)
        return web.json_response({**x, "Overview": "Trama finta di Emby.", "Taglines": ["Una frase finta"], "People": [{"Name": "Attrice Finta", "Type": "Actor"}]}) if x else web.Response(status=404)

    async def gioca(self, q):
        if q.match_info["id"] not in [s["Id"] for s in SESSIONI]:
            return web.Response(status=404)
        self.post.append((q.match_info["id"], q.match_info.get("cmd"), dict(q.query)))
        return web.Response(status=204)


async def main():
    cfg = tempfile.mkdtemp()
    hass = HomeAssistant(cfg)
    await hass.async_start(); loader.async_setup(hass)
    from homeassistant.helpers import entity_registry as er, device_registry as dr, area_registry as ar, floor_registry as fr, label_registry as lr, category_registry as cr
    for m in (lr, fr, ar, dr, er, cr):
        await m.async_load(hass)
    hass.config_entries = ConfigEntries(hass, {}); await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    porta, pe, pj = porta_libera(), porta_libera(), porta_libera()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    await hass.http.start()
    J.async_setup_jellyfin(hass); J.async_setup_jellyfin(hass)
    await asyncio.sleep(0.2)

    E = FintoEmby(); run = web.AppRunner(E.app); await run.setup(); await web.TCPSite(run, "127.0.0.1", pe).start()
    JF = FintoEmby("Jellyfin Server"); run2 = web.AppRunner(JF.app); await run2.setup(); await web.TCPSite(run2, "127.0.0.1", pj).start()
    EI = f"http://127.0.0.1:{pe}"

    async def utente(nome, admin):
        u = await hass.auth.async_create_user(nome, group_ids=["system-admin" if admin else "system-users"])
        rt = await hass.auth.async_create_refresh_token(u, client_name="prova", token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN)
        return hass.auth.async_create_access_token(rt)
    B = f"http://127.0.0.1:{porta}"
    async with aiohttp.ClientSession() as sess:
        async def collega(tok):
            w = await sess.ws_connect(f"{B}/api/websocket")
            await w.receive_json(); await w.send_json({"type": "auth", "access_token": tok}); assert (await w.receive_json())["type"] == "auth_ok"
            n = [0]
            async def cmd(**m):
                n[0] += 1; await w.send_json({"id": n[0], **m})
                while True:
                    r = await w.receive_json()
                    if r.get("id") == n[0]: return r
            return cmd
        capo = await collega(await utente("Capo", True))   # il primo utente creato è il proprietario: sempre amministratore
        anna = await collega(await utente("Anna", False))

        r = await anna(type="nduja_dashboard/jf_info")
        ok(r["success"] and r["result"]["server"] is None, "senza Jellyfin né Emby: jf_info → server null")
        r = await anna(type="nduja_dashboard/jf_emby_salva", indirizzo=EI, chiave=CHIAVE)
        ok(not r["success"] and r["error"]["code"] == "unauthorized", "jf_emby_salva: solo amministratori")
        r = await anna(type="nduja_dashboard/jf_emby")
        ok(not r["success"] and r["error"]["code"] == "unauthorized", "jf_emby: solo amministratori")

        r = await capo(type="nduja_dashboard/jf_emby")
        ok(r["success"] and not r["result"]["chiave"] and r["result"]["proposta"] is None, "jf_emby: niente collegato, nessuna proposta")
        r = await capo(type="nduja_dashboard/jf_emby_salva", indirizzo=f"http://127.0.0.1:{porta_libera()}", chiave=CHIAVE)
        ok(not r["success"] and r["error"]["code"] == "jf_spento", "indirizzo dove non c'è niente → jf_spento")
        r = await capo(type="nduja_dashboard/jf_emby_salva", indirizzo=EI, chiave="chiavesbagliata123")
        ok(not r["success"] and r["error"]["code"] == "jf_token", "chiave sbagliata → jf_token")
        r = await capo(type="nduja_dashboard/jf_emby_salva", indirizzo=f"127.0.0.1:{pj}", chiave=CHIAVE)
        ok(not r["success"] and r["error"]["code"] == "jf_jellyfin", "all'indirizzo c'è un Jellyfin → jf_jellyfin (va collegato con la sua integrazione)")
        r = await capo(type="nduja_dashboard/jf_emby_salva", indirizzo="ftp://x", chiave=CHIAVE)
        ok(not r["success"] and r["error"]["code"] == "jf_indirizzo", "indirizzo non valido → jf_indirizzo")
        r = await capo(type="nduja_dashboard/jf_emby_salva", indirizzo=f"127.0.0.1:{pe}/web", chiave=CHIAVE)
        R = r.get("result") or {}
        ok(r["success"] and R["indirizzo"] == EI and R["utente"] == UID and R["nome"] == "Emby finto", f"salvato: indirizzo sistemato (http://, senza /web), primo amministratore attivo ({r.get('error')})")
        ok(CHIAVE not in json.dumps(r) and R["chiave"] is True, "la chiave non torna al browser")
        st = json.loads((Path(cfg) / ".storage" / "nduja_dashboard.emby").read_text()) if (Path(cfg) / ".storage" / "nduja_dashboard.emby").exists() else None
        ok(st and st["data"]["chiave"] == CHIAVE, "chiave nello Store di Home Assistant (.storage)")
        r = await capo(type="nduja_dashboard/jf_emby_salva", utente="11111111111111111111111111111111")
        ok(r["success"] and r["result"]["utente"] == "11111111111111111111111111111111", "cambio utente senza riscrivere la chiave")
        r = await capo(type="nduja_dashboard/jf_emby_salva", utente=UID); ok(r["success"], "…e di nuovo l'amministratore")

        r = await anna(type="nduja_dashboard/jf_info"); I = r.get("result") or {}
        ok(r["success"] and I["server"]["tipo"] == "emby" and I["film"] and I["serie"] and I["tv"] == 4, f"jf_info con Emby: tipo, librerie, 4 canali ({r.get('error')})")
        ok(I["servers"] == [{"entry_id": "emby", "nome": "Emby finto", "tipo": "emby"}] and CHIAVE not in json.dumps(r), "jf_info: Emby tra i server, senza chiave")
        r = await anna(type="nduja_dashboard/jf_items", conteggi=True, quanti=5); X = r.get("result") or {}
        ok(r["success"] and X["conteggi"] == {"film": 9, "serie": 1} and len(X["items"]) == 5 and X["totale"] == 10, f"jf_items: conteggi e pagina, Fields accettati da Emby ({r.get('error')})")
        f0 = X["items"][0]
        ok(all("ImageTags" in v for v in E.visti if "Fields=" in v and "/Items" in v), "0.8.46: a Emby le richieste dei titoli chiedono ImageTags")
        ok(f0["id"] == "100" and f0["min"] == 100 and f0["visto"] and f0["locandina"].startswith("/api/nduja_dashboard/jf_img/100/Primary?"), "id numerici di Emby: titolo e locandina")
        async with sess.get(B + f0["locandina"]) as h:
            ok(h.status == 200 and await h.read() == PNG, "immagine di Emby attraverso Home Assistant")
        # 0.8.48 (#64): locandina anche senza tag, e senza tag se col tag Emby dice 404
        r = await anna(type="nduja_dashboard/jf_items", quanti=20); T = {x["id"]: x for x in (r.get("result") or {}).get("items", [])}
        u8 = (T.get("108") or {}).get("locandina") or ""
        ok(u8.startswith("/api/nduja_dashboard/jf_img/108/Primary?") and "tag=" not in u8 and f"v={J.IMG_VERSIONE}" in u8 and J.IMG_VERSIONE >= 4,
           "0.8.48: film senza tag → locandina lo stesso (senza tag, versione nuova)")
        E.img_visti.clear()
        async with sess.get(B + u8) as h:
            ok(h.status == 200 and await h.read() == PNG and "max-age=3600" in h.headers.get("Cache-Control", "") and E.img_visti == [("108", "")],
               "0.8.48: …e l'immagine arriva, con la cache corta")
        u7 = (T.get("107") or {}).get("locandina") or ""
        E.img_visti.clear()
        async with sess.get(B + u7) as h:
            ok(h.status == 200 and await h.read() == PNG and E.img_visti == [("107", "vecchio"), ("107", "")] and "immutable" not in h.headers.get("Cache-Control", ""),
               "0.8.48: col tag Emby dice 404 → secondo tentativo senza tag, immagine arrivata (cache corta)")
        E.img_visti.clear()
        async with sess.get(B + f0["locandina"]) as h:
            ok(h.status == 200 and E.img_visti == [("100", "e0")] and "immutable" in h.headers.get("Cache-Control", ""), "0.8.48: col tag giusto una sola richiesta, cache lunga come prima")
        r = await anna(type="nduja_dashboard/jf_items", lista="continua")
        ok(r["success"] and [x["tipo"] for x in r["result"]["items"]] == ["film", "episodio"], f"continua a guardare (via di Emby /Users/…/Items/Resume) ({r.get('error')})")
        r = await anna(type="nduja_dashboard/jf_items", lista="recenti"); ok(r["success"] and len(r["result"]["items"]) == 5, "aggiunti di recente")
        r = await anna(type="nduja_dashboard/jf_item", item="200")
        ok(r["success"] and r["result"]["trama"] == "Trama finta di Emby." and r["result"]["frase"] == "Una frase finta", f"jf_item: scheda ({r.get('error')})")
        r = await anna(type="nduja_dashboard/jf_episodi", serie="200")
        ok(r["success"] and len(r["result"]["stagioni"]) == 2 and r["result"]["prossimo"] == "321", f"jf_episodi: stagioni e prossimo ({r.get('error')})")
        r = await anna(type="nduja_dashboard/jf_tv"); C = (r.get("result") or {}).get("canali") or []
        ok(r["success"] and len(C) == 4 and C[0]["programma"]["nome"] == "Programma finto 1", f"jf_tv: canali con programma in onda, senza ChannelInfo ({r.get('error')})")
        ok(not any("UserItems" in v or "UserViews" in v or "Users/Me" in v for v in E.visti), "a Emby mai le vie solo di Jellyfin (UserItems, UserViews, Users/Me)")
        ok(all("api_key" not in v and CHIAVE not in v for v in E.visti), "la chiave va nell'intestazione, mai nell'indirizzo")

        r = await anna(type="nduja_dashboard/jf_sessioni"); SS = (r.get("result") or {}).get("sessioni") or []
        ok(r["success"] and [s["nome"] for s in SS] == ["TV salotto", "Telefono finto"], f"jf_sessioni: solo chi riceve video e accetta comandi ({r.get('error')})")
        g = SS[0]["gioca"] if SS else {}
        ok([v["nome"] for v in r["result"]["noti"]] == ["TV salotto", "Telefono finto"], "jf_sessioni: ricorda i dispositivi visti (per abbinare la TV anche ad app chiusa)")
        ok(g and g["serie"] == "Serie finta" and g["stagione"] == 2 and g["pos"] == 600 and g["durata"] == 2700 and not g["pausa"] and g["immagine"], "jf_sessioni: cosa sta guardando la TV (serie, posizione, durata, immagine)")
        r = await anna(type="nduja_dashboard/jf_play", sessione="d4e5f6", item="104")
        ok(r["success"] and E.post[-1][0] == "d4e5f6" and E.post[-1][2].get("ItemIds") == "104" and E.post[-1][2].get("PlayCommand") == "PlayNow", "jf_play: PlayNow alla sessione")
        r = await anna(type="nduja_dashboard/jf_comando", sessione="a1b2c3", comando="PlayPause")
        ok(r["success"] and E.post[-1][:2] == ("a1b2c3", "PlayPause"), "jf_comando: pausa/riprendi")
        r = await anna(type="nduja_dashboard/jf_comando", sessione="a1b2c3", comando="Riavvia")
        ok(not r["success"], "jf_comando: comandi fuori elenco rifiutati")
        r = await anna(type="nduja_dashboard/jf_play", sessione="../x", item="104"); ok(not r["success"], "jf_play: sessione non valida rifiutata")

        # Jellyfin e Emby insieme: Jellyfin come prima, Emby se scelto
        finta_voce = SimpleNamespace(entry_id="jf1", title="Jellyfin di prova")
        vere = J.voci; J.voci = lambda h: [finta_voce]
        class SrvJ:
            tipo, entry_id, nome, titolo, server_id, indirizzo, token, utente = "jellyfin", "jf1", "Jellyfin di prova", "Jellyfin di prova", "x", "http://jf", "t", "u"
        vecchio = J.Server; J.Server = lambda v: SrvJ()
        ok(J.server(hass).tipo == "jellyfin", "Jellyfin e Emby insieme: senza scelta resta Jellyfin (chi usa Jellyfin non vede differenze)")
        hass.data[J.DOMAIN]["layout"] = {"jfServer": "emby"}
        ok(J.server(hass).tipo == "emby", "…con jfServer = emby si usa Emby")
        r = await anna(type="nduja_dashboard/jf_info")
        ok(r["success"] and [s["tipo"] for s in r["result"]["servers"]] == ["jellyfin", "emby"], "jf_info: tutti e due tra i server")
        hass.data[J.DOMAIN]["layout"] = {}
        J.voci, J.Server = vere, vecchio

        # proposta dalla configurazione YAML di Home Assistant
        (Path(cfg) / "configuration.yaml").write_text(f"media_player:\n  - platform: emby\n    host: 127.0.0.1\n    port: {pe}\n    api_key: !secret emby\n")
        (Path(cfg) / "secrets.yaml").write_text(f"emby: {CHIAVE}\n")
        await capo(type="nduja_dashboard/jf_emby_togli")
        r = await anna(type="nduja_dashboard/jf_info"); ok(r["success"] and r["result"]["server"] is None, "jf_emby_togli: Emby scollegato")
        r = await capo(type="nduja_dashboard/jf_emby")
        ok(r["success"] and r["result"]["proposta"] == {"indirizzo": EI} and CHIAVE not in json.dumps(r), f"proposta dalla configurazione di Home Assistant: l'indirizzo sì, la chiave no ({r.get('error') or r.get('result')})")
        r = await capo(type="nduja_dashboard/jf_emby_salva", daHa=True)
        ok(r["success"] and r["result"]["indirizzo"] == EI and r["result"]["chiave"], f"collegato con un tocco da quella configurazione ({r.get('error')})")
        r = await anna(type="nduja_dashboard/jf_items", quanti=2); ok(r["success"] and len(r["result"]["items"]) == 2, "…e funziona")

        await run.cleanup()
        r = await anna(type="nduja_dashboard/jf_info"); ok(not r["success"] and r["error"]["code"] == "jf_spento", "Emby spento → jf_spento")
        await run2.cleanup()
    await hass.async_stop(force=True)
    print("✗ %d problemi" % falliti if falliti else "✓ tutto bene")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
