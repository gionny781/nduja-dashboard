"""Prova del backend di «🎬 Film e TV» (0.8.16, 0.8.16.1) con il Home Assistant vero (il pacchetto Python): jellyfin.py.

Un finto server Jellyfin (aiohttp, dati inventati) e la connessione VERA dell'integrazione Jellyfin di Home Assistant:
client di jellyfin_apiclient_python creato con create_client di Home Assistant, coordinator JellyfinDataUpdateCoordinator vero,
in entry.runtime_data come fa l'integrazione. Così se Home Assistant cambia nomi (api_client, user_id, config.data…) la prova se ne accorge.

Controlla, via websocket con un utente normale:
  - senza Jellyfin: jf_info dice server null (non è un errore);
  - jf_info: librerie, TV in diretta, nessuna chiave nella risposta;
  - jf_items: conteggi, generi, pagine, filtro tipo, ricerca, «continua a guardare» (anche quando Jellyfin ha l'indirizzo nuovo), «aggiunti di recente»;
  - immagini: indirizzi firmati da Home Assistant che restituiscono l'immagine con cache lunga; senza firma 401; la firma si riusa (stesso indirizzo);
  - jf_item, jf_episodi (stagioni e prossimo da vedere), jf_tv (canali con programma in onda);
  - 0.8.16.1: un Jellyfin dove le vie vecchie «/Users/<utente>/…» e i nomi sconosciuti in Fields danno errore 500 (come quello di Giovanni):
    tutti i comandi funzionano con le vie nuove; senza elenco delle librerie jf_info conta film, serie e canali da solo;
  - 0.8.16.2: Jellyfin 12, dove l'integrazione Jellyfin ricava come utente l'id delle preferenze (che Jellyfin non trova: 500):
    'Nduja usa l'id del login e lo conferma con /Users/Me;
  - errori chiari: token scaduto (401) → jf_token, Jellyfin spento → jf_spento, integrazione cambiata → jf_cambiato, id non valido rifiutato.
Serve il pacchetto homeassistant e jellyfin-apiclient-python:
  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant jellyfin-apiclient-python==1.11.0
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/jellyfin_ha.py
"""
import asyncio, json, socket, sys, tempfile
from pathlib import Path
from types import SimpleNamespace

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
from custom_components.nduja_dashboard import jellyfin as J

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

def porta_libera():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

UID, TOKEN = "a3ce57aa" * 4, "finto-token-segreto"   # id esadecimale come quelli veri di Jellyfin
hx = lambda n: f"{n:032x}"
FILM = [{"Id": hx(i + 1), "Name": f"Film di prova {i + 1}", "Type": "Movie", "ProductionYear": 2000 + i, "Genres": ["Avventura" if i % 2 else "Commedia"],
         "CommunityRating": 6 + i / 10, "RunTimeTicks": (90 + i) * 600_000_000, "ImageTags": {"Primary": f"tag{i}"}, "BackdropImageTags": [f"bd{i}"],
         "UserData": {"Played": i == 0, "PlayedPercentage": 40.0 if i == 1 else None}} for i in range(14)]
SERIE = [{"Id": hx(100 + i), "Name": f"Serie di prova {i + 1}", "Type": "Series", "ProductionYear": 2019 + i, "Genres": ["Giallo"], "ImageTags": {"Primary": f"ts{i}"},
          "UserData": {"UnplayedItemCount": 3}} for i in range(3)]
EPISODI = [{"Id": hx(200 + s * 10 + e), "Name": f"Episodio {e}", "Type": "Episode", "SeriesId": hx(100), "SeriesName": "Serie di prova 1", "ParentIndexNumber": s,
            "IndexNumber": e, "SeasonName": f"Stagione {s}", "ImageTags": {"Primary": f"te{s}{e}"}, "UserData": {"Played": s == 1 and e < 3}, "Overview": "Trama inventata."}
           for s in (1, 2) for e in (1, 2, 3)]
CANALI = [{"Id": hx(300 + i), "Name": f"Canale {i + 1}", "ChannelNumber": str(i + 1), "ImageTags": {"Primary": f"lg{i}"},
           "CurrentProgram": {"Name": f"Programma {i + 1}", "StartDate": "2026-12-07T19:00:00Z", "EndDate": "2026-12-07T20:30:00Z"}} for i in range(6)]
GRANDE = b"\xff\xd8\xff\xe0" + bytes(range(256)) * 2400 + b"\xff\xd9"   # una «locandina» da ~600 KB
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000") + b"\x1f\x15\xc4\x89" + b"\x00" * 30

SBAGLIATO = "3ce5b65de116d73165d1efc4a30ec35c"   # l'«Id» di DisplayPreferences/usersettings, non dell'utente (Jellyfin 12, 0.8.16.2)
# i nomi validi per «Fields» (ItemFields di Jellyfin 10.10/10.11)
ITEM_FIELDS = set("""AirTime CanDelete CanDownload ChannelInfo Chapters Trickplay ChildCount CumulativeRunTimeTicks CustomRating DateCreated DateLastMediaAdded
DisplayPreferencesId Etag ExternalUrls Genres ItemCounts MediaSourceCount MediaSources OriginalTitle Overview ParentId Path People PlayAccess ProductionLocations
ProviderIds PrimaryImageAspectRatio RecursiveItemCount Settings SeriesStudio SortName SpecialEpisodeNumbers Studios Taglines Tags RemoteTrailers MediaStreams
SeasonUserData DateLastRefreshed DateLastSaved RefreshState ChannelImage EnableMediaSourceDisplay Width Height ExtraIds LocalTrailerCount IsHD SpecialFeatureCount""".split())


class Finto:
    """Il finto Jellyfin: modo «» normale, «token» risponde 401."""
    modo = ""
    visti: list = []

    def __init__(self):
        a = web.Application(middlewares=[self.controllo])
        r = a.router
        r.add_get(f"/Users/{UID}/Views", lambda q: web.json_response({"Items": [{"Id": hx(900), "Name": "Film", "CollectionType": "movies"}, {"Id": hx(901), "Name": "Serie TV", "CollectionType": "tvshows"},
                                                                                {"Id": hx(902), "Name": "Musica", "CollectionType": "music"}, {"Id": hx(903), "Name": "Diretta TV", "CollectionType": "livetv"}]}))
        r.add_get("/LiveTv/Channels", lambda q: web.json_response({"Items": [] if q.query.get("Limit") == "0" else CANALI, "TotalRecordCount": len(CANALI)}))
        r.add_get(f"/Users/{UID}/Items/Resume", lambda q: web.Response(status=404))   # Jellyfin nuovo: solo /UserItems/Resume
        r.add_get("/UserItems/Resume", lambda q: web.json_response({"Items": [FILM[1], EPISODI[2]]}))
        r.add_get(f"/Users/{UID}/Items/Latest", lambda q: web.json_response(list(reversed(FILM[-5:])) + [SERIE[2]]))
        r.add_get(f"/Users/{UID}/Items", self.items)
        r.add_get(f"/Users/{UID}/Items/{{id}}", self.item)
        r.add_get("/Genres", lambda q: web.json_response({"Items": [{"Name": "Avventura"}, {"Name": "Commedia"}, {"Name": "Giallo"}]}))
        r.add_get("/Shows/{id}/Episodes", lambda q: web.json_response({"Items": EPISODI if q.match_info["id"] == hx(100) else []}))
        r.add_get("/Shows/NextUp", lambda q: web.json_response({"Items": [EPISODI[2]]}))
        r.add_get("/Items/{id}/Images/{tipo}", self.immagine)
        r.add_get("/Users/Me", lambda q: web.json_response({"Id": UID, "Name": "gio"}))
        # 0.8.16.1: le vie nuove (dalla 10.9), con l'utente tra i parametri; solo nel modo «arzente» (negli altri sono 404, come un Jellyfin vecchio)
        nuova = lambda f: (lambda q: f(q) if self.modo == "arzente" and q.query.get("userId") == UID else web.Response(status=404))
        r.add_get("/UserViews", nuova(lambda q: web.json_response({"Items": [{"Id": hx(900), "Name": "Film", "CollectionType": "movies"}, {"Id": hx(901), "Name": "Serie TV", "CollectionType": "tvshows"},
                                                                         {"Id": hx(903), "Name": "Diretta TV", "CollectionType": "livetv"}]})))
        r.add_get("/Items/Latest", nuova(lambda q: web.json_response(list(reversed(FILM[-5:])) + [SERIE[2]])))
        r.add_get("/Items", nuova(self.items))
        r.add_get("/Items/{id}", nuova(self.item))
        self.app = a

    @web.middleware
    async def controllo(self, req, handler):
        self.visti.append(req.path_qs)
        if self.modo == "token" or 'Token="' + TOKEN + '"' not in req.headers.get("Authorization", ""):
            return web.Response(status=401)
        # 0.8.16.2: un id utente che non c'è (quello delle preferenze, come lo ricava l'integrazione Jellyfin con Jellyfin 12) → 500 come Jellyfin 12
        if SBAGLIATO in req.path or SBAGLIATO in req.query_string:
            return web.Response(status=500, text="Error processing request.")
        if self.modo == "arzente":
            # come il Jellyfin di Giovanni (0.8.16.1): le vie vecchie «/Users/<utente>/…» e i nomi sconosciuti in Fields fanno errore 500
            campi = [c for c in req.query.get("Fields", req.query.get("fields", "")).split(",") if c]
            if req.path.startswith(f"/Users/{UID}/") or any(c not in ITEM_FIELDS for c in campi):
                return web.Response(status=500, text="Error processing request.")
        return await handler(req)

    async def immagine(self, q):
        """La locandina: per l'id hx(1) una grande (600 KB) mandata a pezzi con pause, come un server vero in rete (0.8.16.3)."""
        self.img_visti = getattr(self, "img_visti", []) + [(q.match_info["id"], q.query.get("tag", ""))]
        if q.query.get("tag") == "vecchio":   # 0.8.48: tag che il server non riconosce → 404 (con Jellyfin niente secondo tentativo)
            return web.Response(status=404)
        if q.match_info["id"] != hx(1):
            return web.Response(body=PNG, content_type="image/png")
        r = web.StreamResponse(headers={"Content-Type": "image/jpeg", "Content-Length": str(len(GRANDE))})
        await r.prepare(q)
        for i in range(0, len(GRANDE), 50_000):
            await r.write(GRANDE[i:i + 50_000]); await asyncio.sleep(0.01)
        await r.write_eof()
        return r

    async def items(self, q):
        t = q.query.get("IncludeItemTypes", "")
        L = (FILM if "Movie" in t else []) + (SERIE if "Series" in t else [])
        if q.query.get("SearchTerm"):
            L = [x for x in L if q.query["SearchTerm"].lower() in x["Name"].lower()]
        if q.query.get("Genres"):
            L = [x for x in L if q.query["Genres"] in x.get("Genres", [])]
        a, n = int(q.query.get("StartIndex", 0)), int(q.query.get("Limit", 100))
        return web.json_response({"Items": L[a:a + n], "TotalRecordCount": len(L)})

    async def item(self, q):
        x = next((i for i in FILM + SERIE + EPISODI if i["Id"] == q.match_info["id"]), None)
        return web.json_response({**x, "Overview": "Una trama inventata per la prova.", "People": [{"Name": "Attore Finto", "Type": "Actor"}]}) if x else web.Response(status=404)


async def main():
    cfg = tempfile.mkdtemp()
    hass = HomeAssistant(cfg)
    await hass.async_start(); loader.async_setup(hass)
    from homeassistant.helpers import entity_registry as er, device_registry as dr, area_registry as ar, floor_registry as fr, label_registry as lr, category_registry as cr
    for m in (lr, fr, ar, dr, er, cr):
        await m.async_load(hass)
    hass.config_entries = ConfigEntries(hass, {}); await hass.config_entries.async_initialize()
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    porta, pjf = porta_libera(), porta_libera()
    assert await async_setup_component(hass, "http", {"http": {"server_host": "127.0.0.1", "server_port": porta}})
    assert await async_setup_component(hass, "websocket_api", {})
    await hass.http.start()
    J.async_setup_jellyfin(hass); J.async_setup_jellyfin(hass)   # due volte: niente doppioni

    # finto Jellyfin
    F = Finto(); run = web.AppRunner(F.app); await run.setup(); sito = web.TCPSite(run, "127.0.0.1", pjf); await sito.start()

    # la connessione VERA dell'integrazione Jellyfin di Home Assistant
    from homeassistant.components.jellyfin.client_wrapper import create_client
    from homeassistant.components.jellyfin.coordinator import JellyfinDataUpdateCoordinator
    entry = ConfigEntry(data={"url": f"http://127.0.0.1:{pjf}", "username": "u", "password": "p", "client_device_id": "dev-ha"}, discovery_keys={}, domain="jellyfin",
                        minor_version=1, options={}, source="user", subentries_data=None, title="Jellyfin di prova", unique_id="srv", version=1)
    client = create_client(device_id="dev-ha", device_name="Casa")
    client.config.data.update({"auth.server": f"http://127.0.0.1:{pjf}", "auth.token": TOKEN, "auth.user_id": UID, "auth.ssl": False})
    entry.runtime_data = JellyfinDataUpdateCoordinator(hass, entry, client, {"Id": "srv-id", "Name": "Server finto", "Version": "10.10"}, UID)
    entry._async_set_state(hass, ConfigEntryState.LOADED, None) if hasattr(entry, "_async_set_state") else setattr(entry, "state", ConfigEntryState.LOADED)
    vere_voci = J.voci
    ok(vere_voci(hass) == [], "voci(): nessuna voce Jellyfin nel Home Assistant di prova → elenco vuoto")

    anna = await hass.auth.async_create_user("Anna", group_ids=["system-users"])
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

        r = await cmd(type="nduja_dashboard/jf_info")
        ok(r["success"] and r["result"]["server"] is None, "senza Jellyfin: jf_info → server null, niente errore")

        J.voci = lambda h: [entry]
        r = await cmd(type="nduja_dashboard/jf_info"); I = r.get("result") or {}
        ok(r["success"] and I["film"] and I["serie"] and I["musica"] and I["tv"] == 6, f"jf_info: librerie e 6 canali ({r.get('error')})")
        ok(I.get("server", {}).get("web") == f"http://127.0.0.1:{pjf}" and I["server"]["id"] == "srv-id", "jf_info: indirizzo web e id del server")
        ok(TOKEN not in json.dumps(r), "jf_info: la chiave di Jellyfin non arriva al browser")

        r = await cmd(type="nduja_dashboard/jf_items", conteggi=True, quanti=8); X = r.get("result") or {}
        ok(r["success"] and X["conteggi"] == {"film": 14, "serie": 3} and X["generi"] == ["Avventura", "Commedia", "Giallo"], f"jf_items: conteggi e generi ({r.get('error')})")
        ok(len(X["items"]) == 8 and X["totale"] == 17, "jf_items: prima pagina di 8 su 17")
        f0 = X["items"][0]
        ok(f0["tipo"] == "film" and f0["min"] == 90 and f0["voto"] == 6.0 and f0["visto"] is True, "jf_items: durata, voto e «visto»")
        ok(TOKEN not in json.dumps(r), "jf_items: niente chiave nelle risposte")
        r2 = await cmd(type="nduja_dashboard/jf_items", inizio=8, quanti=8)
        ok(r2["success"] and r2["result"]["items"][0]["nome"] == "Film di prova 9", "jf_items: seconda pagina")
        r3 = await cmd(type="nduja_dashboard/jf_items", tipo="serie")
        ok(r3["success"] and [x["tipo"] for x in r3["result"]["items"]] == ["serie"] * 3, "jf_items: solo serie")
        r3 = await cmd(type="nduja_dashboard/jf_items", cerca="di prova 1", genere="Commedia")
        ok(r3["success"] and r3["result"]["totale"] == 3, "jf_items: ricerca e genere arrivano a Jellyfin")
        r3 = await cmd(type="nduja_dashboard/jf_items", lista="continua")
        ok(r3["success"] and [x["tipo"] for x in r3["result"]["items"]] == ["film", "episodio"] and r3["result"]["items"][1]["serie"]["id"] == hx(100),
           "«continua a guardare»: con l'indirizzo nuovo di Jellyfin (/UserItems/Resume) e l'episodio con la sua serie")
        r3 = await cmd(type="nduja_dashboard/jf_items", lista="recenti")
        ok(r3["success"] and len(r3["result"]["items"]) == 6, "«aggiunti di recente»")

        # immagini firmate
        u = f0["locandina"]
        ok(u.startswith("/api/nduja_dashboard/jf_img/" + hx(1) + "/Primary?") and "authSig=" in u and "tag=tag0" in u, "locandina: indirizzo firmato con il tag")
        async with sess.get(B + u) as h:
            corpo = await h.read()
            ok(h.status == 200 and corpo == GRANDE and "max-age=2592000" in h.headers.get("Cache-Control", ""),
               f"immagine firmata: arriva INTERA ({len(corpo)} di {len(GRANDE)} byte) con cache lunga ({h.status})")
        ok(f"v={J.IMG_VERSIONE}" in u and J.IMG_VERSIONE >= 3, "indirizzo delle immagini con la versione nuova (i browser non riusano le copie a metà)")
        async with sess.get(B + u.split("&authSig=")[0]) as h:
            ok(h.status == 401, "senza firma: 401")
        async with sess.get(B + u.replace("tag=tag0", "tag=altro")) as h:
            ok(h.status == 401, "firma di un'altra immagine: 401")
        # 0.8.48 (#64): con Jellyfin tutto come prima: senza tag niente indirizzo, e un 404 col tag resta 404 (nessun secondo tentativo)
        ok(J.Immagini(None, None)(hx(2), "Primary", None, 480) is None and J.Immagini(None, None)(hx(2), "Primary", "", 480) is None,
           "Jellyfin: senza tag nessun indirizzo d'immagine (come prima)")
        F.img_visti = []
        r5 = await cmd(type="nduja_dashboard/jf_items", quanti=1)
        async with sess.get(B + r5["result"]["items"][0]["locandina"]) as h:
            ok(h.status == 200 and F.img_visti == [(hx(1), "tag0")], "Jellyfin: una sola richiesta col tag")
        r4 = await cmd(type="nduja_dashboard/jf_items", quanti=1)
        ok(r4["result"]["items"][0]["locandina"] == u, "la firma si riusa: stesso indirizzo, la cache del browser funziona")
        ok(not any("ImageTags" in v for v in F.visti), "0.8.46: a Jellyfin mai ImageTags in «Fields» (su alcuni server risponde 500)")
        ok(not any(TOKEN in v for v in F.visti) and all("api_key" not in v for v in F.visti), "a Jellyfin la chiave va nell'intestazione, mai nell'indirizzo")

        r = await cmd(type="nduja_dashboard/jf_item", item=hx(3))
        ok(r["success"] and r["result"]["trama"].startswith("Una trama") and r["result"]["attori"] == ["Attore Finto"], "jf_item: trama e attori")
        r = await cmd(type="nduja_dashboard/jf_item", item="../../etc")
        ok(not r["success"] and r["error"]["code"] == "invalid_format", "jf_item: id non valido rifiutato")
        r = await cmd(type="nduja_dashboard/jf_item", item=hx(999))
        ok(not r["success"] and r["error"]["code"] == "jf_non_trovato", "jf_item: titolo che non c'è → jf_non_trovato")

        r = await cmd(type="nduja_dashboard/jf_episodi", serie=hx(100)); E = r.get("result") or {}
        ok(r["success"] and [s["num"] for s in E["stagioni"]] == [1, 2] and len(E["stagioni"][0]["episodi"]) == 3, "jf_episodi: due stagioni da tre episodi")
        ok(E.get("prossimo") == hx(213), "jf_episodi: il prossimo da vedere (da Jellyfin)")

        r = await cmd(type="nduja_dashboard/jf_tv"); C = (r.get("result") or {}).get("canali") or []
        ok(r["success"] and len(C) == 6 and C[0]["programma"]["nome"] == "Programma 1" and C[0]["logo"] and "authSig=" in C[0]["logo"], "jf_tv: canali con logo firmato e programma in onda")

        # 0.8.16.1: un Jellyfin come quello di Giovanni (vie vecchie e Fields sconosciuti → 500): tutto deve funzionare con le vie nuove
        F.modo = "arzente"
        r = await cmd(type="nduja_dashboard/jf_info"); I = r.get("result") or {}
        ok(r["success"] and I.get("film") and I.get("serie") and I.get("tv") == 6, f"Jellyfin con le vie vecchie in errore: jf_info funziona ({r.get('error')})")
        r = await cmd(type="nduja_dashboard/jf_items", conteggi=True, quanti=8)
        ok(r["success"] and r["result"]["conteggi"] == {"film": 14, "serie": 3} and len(r["result"]["items"]) == 8, f"…jf_items con conteggi ({r.get('error')})")
        r = await cmd(type="nduja_dashboard/jf_items", lista="continua"); ok(r["success"] and len(r["result"]["items"]) == 2, f"…continua a guardare ({r.get('error')})")
        r = await cmd(type="nduja_dashboard/jf_items", lista="recenti"); ok(r["success"] and len(r["result"]["items"]) == 6, f"…aggiunti di recente ({r.get('error')})")
        r = await cmd(type="nduja_dashboard/jf_item", item=hx(3)); ok(r["success"] and r["result"]["trama"].startswith("Una trama"), f"…la scheda ({r.get('error')})")
        r = await cmd(type="nduja_dashboard/jf_episodi", serie=hx(100)); ok(r["success"] and len(r["result"]["stagioni"]) == 2, f"…gli episodi ({r.get('error')})")
        r = await cmd(type="nduja_dashboard/jf_tv"); ok(r["success"] and len(r["result"]["canali"]) == 6, f"…i canali ({r.get('error')})")
        F.modo = ""
        # e se anche l'elenco delle librerie non arriva, jf_info conta film, serie e canali da solo
        F.modo = "arzente"
        vecchia = J.chiedi
        async def chiedi_rotta(h, srv, percorso, params=None):
            if percorso.endswith("/Views"): raise J.JfErrore("errore", "Jellyfin risponde 500")
            return await vecchia(h, srv, percorso, params)
        J.chiedi = chiedi_rotta
        r = await cmd(type="nduja_dashboard/jf_info"); I = r.get("result") or {}
        ok(r["success"] and I.get("film") and I.get("serie") and I.get("tv") == 6, f"librerie non disponibili: jf_info conta da solo ({r.get('error')})")
        J.chiedi = vecchia; F.modo = ""

        # 0.8.16.2: il caso di Giovanni (Jellyfin 12): il coordinator ha come utente l'id delle preferenze. Con l'id del login funziona;
        # e se anche quello fosse sbagliato, /Users/Me dice quello vero.
        for nome, uid_login in (("id del login giusto", UID), ("anche l'id del login sbagliato: /Users/Me", SBAGLIATO)):
            c2 = create_client(device_id="dev-ha", device_name="Casa")
            c2.config.data.update({"auth.server": f"http://127.0.0.1:{pjf}", "auth.token": TOKEN, "auth.user_id": uid_login, "auth.ssl": False})
            e2 = ConfigEntry(data={"url": f"http://127.0.0.1:{pjf}", "username": "u", "password": "p", "client_device_id": "dev-ha"}, discovery_keys={}, domain="jellyfin",
                             minor_version=1, options={}, source="user", subentries_data=None, title="Jellyfin 12", unique_id=nome, version=1)
            e2.runtime_data = JellyfinDataUpdateCoordinator(hass, e2, c2, {"Id": "srv-id", "Name": "Server 12", "Version": "12.2.0"}, SBAGLIATO)
            J.voci = lambda h, e2=e2: [e2]
            hass.data[J.DOMAIN].pop("jf_utenti", None)
            r = await cmd(type="nduja_dashboard/jf_info"); I = r.get("result") or {}
            ok(r["success"] and I.get("film") and I.get("serie") and I.get("tv") == 6, f"Jellyfin 12, coordinator con l'id delle preferenze, {nome}: jf_info ({r.get('error')})")
            r = await cmd(type="nduja_dashboard/jf_items", conteggi=True, quanti=8)
            ok(r["success"] and r["result"]["conteggi"] == {"film": 14, "serie": 3}, f"…jf_items ({r.get('error')})")
            r = await cmd(type="nduja_dashboard/jf_items", lista="continua"); ok(r["success"], f"…continua a guardare ({r.get('error')})")
            r = await cmd(type="nduja_dashboard/jf_item", item=hx(3)); ok(r["success"], f"…la scheda ({r.get('error')})")
        J.voci = lambda h: [entry]

        F.modo = "token"
        r = await cmd(type="nduja_dashboard/jf_items")
        ok(not r["success"] and r["error"]["code"] == "jf_token", "token scaduto → jf_token")
        F.modo = ""
        await run.cleanup()
        r = await cmd(type="nduja_dashboard/jf_info")
        ok(not r["success"] and r["error"]["code"] == "jf_spento", "Jellyfin spento → jf_spento")
        async with sess.get(B + u) as h:
            ok(h.status == 504, "immagine con Jellyfin spento: 504, niente eccezioni")
        rotta = SimpleNamespace(entry_id="x", title="Jellyfin", runtime_data=SimpleNamespace(coordinatore=1))
        J.voci = lambda h: [rotta]
        r = await cmd(type="nduja_dashboard/jf_info")
        ok(not r["success"] and r["error"]["code"] == "jf_cambiato", "integrazione Jellyfin cambiata → jf_cambiato (messaggio chiaro)")
    J.voci = vere_voci
    await hass.http.stop() if hasattr(hass.http, "stop") else None
    await hass.async_stop(force=True)
    print("✗ %d problemi" % falliti if falliti else "✓ tutto bene")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
