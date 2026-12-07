"""🎬 Film e TV da Jellyfin (0.8.16).

La plancia parla con Jellyfin attraverso Home Assistant, usando la connessione dell'integrazione ufficiale Jellyfin già configurata
(Impostazioni → Dispositivi e servizi): indirizzo, utente e token li ha lei. Niente indirizzi, chiavi, sensori o script da creare.

Comandi websocket (utenti autenticati):
  nduja_dashboard/jf_info      c'è Jellyfin? server, librerie (film, serie, musica), TV in diretta
  nduja_dashboard/jf_items     film e serie a pagine (filtri tipo, genere, ricerca); con «lista» = continua | recenti le due righe in cima
  nduja_dashboard/jf_item      un titolo con la trama (scheda)
  nduja_dashboard/jf_episodi   stagioni ed episodi di una serie, con il prossimo da vedere
  nduja_dashboard/jf_tv        canali della TV in diretta con il programma in onda

Immagini (locandine, sfondi, loghi dei canali): la vista /api/nduja_dashboard/jf_img/<id>/<tipo> le chiede a Jellyfin e le restituisce.
I comandi danno indirizzi già firmati da Home Assistant (come fa per i media), così la chiave di Jellyfin non arriva mai al browser,
le immagini passano da Home Assistant (anche da fuori casa in https, niente contenuto misto) e il browser le tiene in cache a lungo
(il «tag» dell'immagine è nell'indirizzo: cambia quando cambia l'immagine). Le firme si riusano per qualche ora, così gli indirizzi
restano uguali e la cache del browser funziona davvero.

Più server Jellyfin: si usa quello scelto in ✏️ (LAYOUT.jfServer = entry_id), altrimenti il primo collegato.
Gli errori arrivano alla plancia con un codice chiaro: manca (nessun Jellyfin), spento (non risponde), token (accesso scaduto),
cambiato (l'integrazione Jellyfin di Home Assistant è cambiata e non so più leggerla), errore (altro).
"""
from __future__ import annotations

import asyncio
import re
import time
from datetime import timedelta
from typing import Any
from urllib.parse import quote, urlencode

import aiohttp
import voluptuous as vol
from aiohttp import web
from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import DOMAIN

JF_DOMAIN = "jellyfin"
IMG_URL = f"/api/{DOMAIN}/jf_img"
ID = re.compile(r"^[0-9a-fA-F]{32}\Z|^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\Z")
TAG = re.compile(r"^[0-9a-zA-Z_-]{1,64}\Z")
TIPI_IMG = ("Primary", "Backdrop", "Thumb", "Logo")
TIMEOUT = 15
IMG_MAX = 12 * 1024 * 1024
IMG_VERSIONE = 2
FIRMA_ORE = 24          # quanto vale un indirizzo firmato
FIRMA_RIUSO_ORE = 8     # finché gli restano almeno 8 ore lo riuso (stesso indirizzo → cache del browser)
FIRME_MAX = 6000
PAGINA_MAX = 120
# «Fields» accetta solo i nomi dell'elenco ItemFields di Jellyfin (0.8.16.1): anno, voto, durata, dati dell'utente e immagini arrivano
# sempre da soli. Nomi che non esistono (ProductionYear, UserData, ImageTags…) su alcuni server fanno rispondere 500 a tutta la richiesta.
CAMPI = "Genres,DateCreated,ChildCount"
CAMPI_SCHEDA = CAMPI + ",Overview,Taglines,People,Studios"
ORDINI = {"nome": ("SortName", "Ascending"), "recenti": ("DateCreated", "Descending"),
          "voto": ("CommunityRating,SortName", "Descending"), "anno": ("ProductionYear,PremiereDate,SortName", "Descending")}


class JfErrore(Exception):
    """Errore da mostrare alla plancia: codice (manca, spento, token, permesso, cambiato, non_trovato, errore) e dettaglio."""

    def __init__(self, codice: str, dettaglio: str = "") -> None:
        super().__init__(dettaglio or codice)
        self.codice = codice
        self.dettaglio = dettaglio or codice


# ---------------------------------------------------------------- connessione dell'integrazione Jellyfin
def voci(hass: HomeAssistant) -> list:
    """Le voci dell'integrazione Jellyfin caricate (le altre non hanno ancora la connessione)."""
    try:
        from homeassistant.config_entries import ConfigEntryState
        return [e for e in hass.config_entries.async_entries(JF_DOMAIN) if e.state is ConfigEntryState.LOADED]
    except Exception:   # noqa: BLE001
        return []


def voce_scelta(hass: HomeAssistant):
    """Quella scelta in ✏️ (LAYOUT.jfServer), altrimenti la prima."""
    L = voci(hass)
    if not L:
        raise JfErrore("manca", "nessuna integrazione Jellyfin collegata")
    scelta = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("jfServer")
    return next((e for e in L if e.entry_id == scelta), L[0])


class Server:
    """Quello che serve per parlare con Jellyfin, preso dalla connessione dell'integrazione."""

    def __init__(self, voce) -> None:
        coord = getattr(voce, "runtime_data", None)
        client = getattr(coord, "api_client", None)
        dati = getattr(getattr(client, "config", None), "data", None)
        if not isinstance(dati, dict):
            raise JfErrore("cambiato", "l'integrazione Jellyfin non espone più la connessione (runtime_data.api_client.config.data)")
        self.indirizzo = str(dati.get("auth.server") or "").rstrip("/")
        self.token = dati.get("auth.token")
        # l'utente: quello del login (auth.user_id). Il coordinator dell'integrazione Jellyfin lo ricava da DisplayPreferences/usersettings
        # e con Jellyfin 12 quell'«Id» è delle preferenze, non dell'utente: Jellyfin risponde «utente non trovato» (0.8.16.2).
        # Lo confermo comunque con /Users/Me alla prima richiesta (utente_vero).
        self.utente = dati.get("auth.user_id") or getattr(coord, "user_id", None)
        if not self.indirizzo or not self.token or not self.utente:
            raise JfErrore("cambiato", "indirizzo, token o utente di Jellyfin non trovati nell'integrazione")
        self.entry_id = voce.entry_id
        self.titolo = voce.title
        self.nome = getattr(coord, "server_name", None) or voce.title
        self.server_id = getattr(coord, "server_id", None) or dati.get("auth.server-id")
        # stesso dispositivo e stessa app dell'integrazione: Jellyfin non crea sessioni nuove (niente lettori fantasma)
        self.intestazione = "MediaBrowser " + ", ".join(f'{k}="{v}"' for k, v in (
            ("Client", dati.get("app.name") or "Home Assistant"),
            ("Device", str(dati.get("app.device_name") or "Home Assistant").replace('"', "")),
            ("DeviceId", getattr(coord, "client_device_id", None) or dati.get("app.device_id") or voce.entry_id),
            ("Version", dati.get("app.version") or "0"),
            ("Token", self.token)))

    def headers(self, json_: bool = True) -> dict[str, str]:
        h = {"Authorization": self.intestazione, "X-Emby-Token": str(self.token)}
        if json_:
            h["Accept"] = "application/json"
        return h


def server(hass: HomeAssistant) -> Server:
    srv = Server(voce_scelta(hass))
    noto = hass.data.get(DOMAIN, {}).get("jf_utenti", {}).get((srv.entry_id, srv.token))
    if noto:
        srv.utente = noto
    return srv


async def utente_vero(hass: HomeAssistant, srv: Server) -> None:
    """L'id dell'utente come lo dice Jellyfin (/Users/Me, con la chiave della connessione), una volta per connessione (0.8.16.2).
    Se Jellyfin non lo sa dire (versioni vecchie), resta quello della connessione."""
    cache = hass.data.setdefault(DOMAIN, {}).setdefault("jf_utenti", {})
    k = (srv.entry_id, srv.token)
    if k in cache:
        srv.utente = cache[k]
        return
    try:
        me = await _chiedi(hass, srv, "Users/Me")
    except JfErrore as e:
        if e.codice in ("spento", "token"):
            raise
        return
    uid = (me or {}).get("Id") if isinstance(me, dict) else None
    if isinstance(uid, str) and ID.match(uid.replace("-", "")):
        srv.utente = uid.replace("-", "")
        cache[k] = srv.utente


def _errore_http(stato: int, testo: str = "") -> JfErrore:
    if stato == 401:
        return JfErrore("token", "Jellyfin non accetta più l'accesso di Home Assistant (token scaduto o revocato)")
    if stato == 403:
        return JfErrore("permesso", "l'utente di Jellyfin collegato a Home Assistant non può vedere questo")
    if stato == 404:
        return JfErrore("non_trovato", testo[:200] or "non trovato")
    return JfErrore("errore", f"Jellyfin risponde {stato} {testo[:200]}".strip())


def _via_nuova(srv: Server, percorso: str, params: dict | None) -> tuple[str, dict] | None:
    """Le vie «Users/<utente>/…» sono deprecate da Jellyfin 10.9 e su alcuni server rispondono 500 (0.8.16.1): la stessa richiesta
    con le vie nuove, l'utente tra i parametri. None se il percorso non è una di quelle."""
    pre = f"Users/{srv.utente}/"
    if not percorso.startswith(pre):
        return None
    resto = percorso[len(pre):]
    nuovo = {"Views": "UserViews", "Items/Resume": "UserItems/Resume"}.get(resto, resto)
    return nuovo, {**(params or {}), "userId": srv.utente}


async def chiedi(hass: HomeAssistant, srv: Server, percorso: str, params: dict | None = None) -> Any:
    """GET a Jellyfin (JSON). Prima la via nuova, poi (Jellyfin più vecchio della 10.9) quella vecchia. Gli errori diventano JfErrore."""
    nuova = _via_nuova(srv, percorso, params)
    if nuova is None:
        return await _chiedi(hass, srv, percorso, params)
    try:
        return await _chiedi(hass, srv, *nuova)
    except JfErrore as primo:
        if primo.codice in ("spento", "token"):
            raise
        try:
            return await _chiedi(hass, srv, percorso, params)
        except JfErrore as secondo:
            raise secondo if primo.codice == "non_trovato" else primo from None


async def _chiedi(hass: HomeAssistant, srv: Server, percorso: str, params: dict | None = None) -> Any:
    url = f"{srv.indirizzo}/{percorso.lstrip('/')}"
    if params:
        url += "?" + urlencode({k: v for k, v in params.items() if v is not None and v != ""})
    sess = async_get_clientsession(hass)
    try:
        async with sess.get(url, headers=srv.headers(), timeout=aiohttp.ClientTimeout(total=TIMEOUT)) as r:
            if r.status >= 400:
                raise _errore_http(r.status, await r.text())
            if r.status == 204:
                return None
            return await r.json(content_type=None)
    except JfErrore:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as err:
        raise JfErrore("spento", f"Jellyfin non risponde ({srv.indirizzo}): {type(err).__name__}") from err
    except ValueError as err:
        raise JfErrore("errore", "risposta di Jellyfin non valida") from err


async def chiedi_alt(hass: HomeAssistant, srv: Server, prove: list[tuple[str, dict]]) -> Any:
    """Prova più percorsi (Jellyfin ha spostato alcuni indirizzi tra le versioni): il primo che non è 404."""
    ultimo = None
    for percorso, params in prove:
        try:
            return await chiedi(hass, srv, percorso, params)
        except JfErrore as e:
            if e.codice != "non_trovato":
                raise
            ultimo = e
    raise ultimo or JfErrore("non_trovato")


# ---------------------------------------------------------------- immagini firmate
def _firma(hass: HomeAssistant, connection, percorso: str) -> str:
    """Indirizzo firmato da Home Assistant per l'utente della connessione, riusato finché vale ancora per qualche ora."""
    from homeassistant.components.http.auth import async_sign_path
    rt = getattr(connection, "refresh_token_id", None)
    cache = hass.data.setdefault(DOMAIN, {}).setdefault("jf_firme", {})
    k, ora = (rt, percorso), time.time()
    c = cache.get(k)
    if c and c[1] - ora > FIRMA_RIUSO_ORE * 3600:
        return c[0]
    if len(cache) > FIRME_MAX:
        for kk in [kk for kk, v in cache.items() if v[1] - ora < FIRMA_RIUSO_ORE * 3600] or list(cache)[: FIRME_MAX // 2]:
            cache.pop(kk, None)
    firmato = async_sign_path(hass, percorso, timedelta(hours=FIRMA_ORE), refresh_token_id=rt)
    cache[k] = (firmato, ora + FIRMA_ORE * 3600)
    return firmato


class Immagini:
    """Costruisce gli indirizzi delle immagini di una risposta (firmati per chi chiede)."""

    def __init__(self, hass: HomeAssistant, connection) -> None:
        self.hass, self.conn = hass, connection

    def __call__(self, item_id: Any, tipo: str, tag: Any, h: int) -> str | None:
        if not item_id or not tag or not ID.match(str(item_id)) or not TAG.match(str(tag)) or tipo not in TIPI_IMG:
            return None
        # «v»: cambia quando cambia il modo di servire le immagini, così i browser non riusano copie rotte in cache (0.8.16.3: v=2)
        return _firma(self.hass, self.conn, f"{IMG_URL}/{item_id}/{tipo}?{urlencode({'tag': tag, 'h': h, 'v': IMG_VERSIONE})}")


class JfImmagineView(HomeAssistantView):
    """Un'immagine di Jellyfin (locandina, sfondo, logo del canale) attraverso Home Assistant, con l'accesso di Home Assistant."""

    url = IMG_URL + "/{item_id}/{tipo}"
    name = f"api:{DOMAIN}:jf_img"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, item_id: str, tipo: str) -> web.StreamResponse:
        hass = self.hass
        if not ID.match(item_id) or tipo not in TIPI_IMG:
            return web.Response(status=404)
        tag = request.query.get("tag", "")
        if tag and not TAG.match(tag):
            return web.Response(status=400)
        try:
            h = max(40, min(1600, int(request.query.get("h", "480"))))
        except ValueError:
            h = 480
        try:
            srv = server(hass)
        except JfErrore:
            return web.Response(status=404)
        q = {"maxHeight": h, "quality": 85}
        if tag:
            q["tag"] = tag
        url = f"{srv.indirizzo}/Items/{quote(item_id)}/Images/{tipo}?{urlencode(q)}"
        try:
            async with async_get_clientsession(hass).get(url, headers=srv.headers(False), timeout=aiohttp.ClientTimeout(total=TIMEOUT)) as r:
                if r.status != 200:
                    return web.Response(status=404 if r.status in (400, 404) else 502)
                tipo_mime = (r.headers.get("Content-Type") or "image/jpeg").split(";")[0].strip()
                if not tipo_mime.startswith("image/"):
                    return web.Response(status=502)
                # tutta l'immagine (0.8.16.3): content.read(n) dà solo i byte arrivati finora, e le locandine vere restavano a metà
                parti, tot = [], 0
                async for pezzo in r.content.iter_chunked(64 * 1024):
                    tot += len(pezzo)
                    if tot > IMG_MAX:
                        return web.Response(status=502)
                    parti.append(pezzo)
                corpo = b"".join(parti)
                attesi = r.headers.get("Content-Length")
                if not corpo or (attesi and attesi.isdigit() and int(attesi) != len(corpo)):
                    return web.Response(status=502)   # arrivata a metà: niente cache di un'immagine rotta
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError):
            return web.Response(status=504)
        # col tag l'immagine non cambia mai: cache lunga; senza tag, un'ora
        return web.Response(body=corpo, content_type=tipo_mime,
                            headers={"Cache-Control": "private, max-age=2592000, immutable" if tag else "private, max-age=3600"})


# ---------------------------------------------------------------- dati per la plancia
def _min(ticks: Any) -> int | None:
    try:
        return round(int(ticks) / 600_000_000) or None
    except (TypeError, ValueError):
        return None


def _num(v: Any) -> float | None:
    try:
        return round(float(v), 1)
    except (TypeError, ValueError):
        return None


def titolo(it: dict, img: Immagini, scheda: bool = False) -> dict:
    """Un film, una serie o un episodio nella forma della plancia (solo quello che serve)."""
    tipo = {"Movie": "film", "Series": "serie", "Episode": "episodio", "Season": "stagione"}.get(it.get("Type"), "altro")
    ud = it.get("UserData") or {}
    tags = it.get("ImageTags") or {}
    bd = it.get("BackdropImageTags") or []
    pbd = it.get("ParentBackdropImageTags") or []
    iid = it.get("Id")
    out: dict[str, Any] = {
        "id": iid, "tipo": tipo, "nome": it.get("Name") or "", "anno": it.get("ProductionYear"),
        "generi": (it.get("Genres") or [])[:6], "voto": _num(it.get("CommunityRating")), "eta": it.get("OfficialRating"),
        "min": _min(it.get("RunTimeTicks")), "visto": bool(ud.get("Played")), "pct": _num(ud.get("PlayedPercentage")),
        "nonVisti": ud.get("UnplayedItemCount"), "preferito": bool(ud.get("IsFavorite")),
        "locandina": img(iid, "Primary", tags.get("Primary"), 480),
        "sfondo": img(iid, "Backdrop", bd[0], 720) if bd else img(it.get("ParentBackdropItemId"), "Backdrop", pbd[0], 720) if pbd else None,
        "aggiunto": it.get("DateCreated"),
    }
    if tipo == "episodio":
        out.update({"serie": {"id": it.get("SeriesId"), "nome": it.get("SeriesName") or ""}, "stagione": it.get("ParentIndexNumber"),
                    "episodio": it.get("IndexNumber"), "anteprima": img(iid, "Primary", tags.get("Primary"), 360)})
        if not out["locandina"] and it.get("SeriesPrimaryImageTag"):
            out["locandina"] = img(it.get("SeriesId"), "Primary", it.get("SeriesPrimaryImageTag"), 480)
    if scheda:
        out.update({"trama": it.get("Overview") or "", "frase": (it.get("Taglines") or [None])[0],
                    "sfondoGrande": img(iid, "Backdrop", bd[0], 1280) if bd else None,
                    "fine": it.get("EndDate"), "stato": it.get("Status"),
                    "attori": [p.get("Name") for p in (it.get("People") or []) if p.get("Type") == "Actor"][:6],
                    "regia": [p.get("Name") for p in (it.get("People") or []) if p.get("Type") == "Director"][:3]})
    return out


async def info(hass: HomeAssistant, srv: Server) -> dict:
    # l'elenco delle librerie serve solo a fare prima: se Jellyfin non lo dà (0.8.16.1), conto film, serie e canali direttamente
    try:
        viste = await chiedi(hass, srv, f"Users/{srv.utente}/Views")
        lib, senza = [{"id": v.get("Id"), "nome": v.get("Name") or "", "tipo": v.get("CollectionType") or ""} for v in (viste or {}).get("Items") or []], False
    except JfErrore as e:
        if e.codice in ("spento", "token"):
            raise
        lib, senza = [], True
    tv = 0
    if senza or any(x["tipo"] == "livetv" for x in lib):
        try:
            r = await chiedi(hass, srv, "LiveTv/Channels", {"UserId": srv.utente, "Limit": 0})
            tv = int((r or {}).get("TotalRecordCount") or 0)
        except JfErrore as e:
            if e.codice in ("spento", "token"):
                raise
    # film e serie anche nelle librerie «miste» (senza tipo): li conto
    film, serie = any(x["tipo"] == "movies" for x in lib), any(x["tipo"] == "tvshows" for x in lib)
    if senza or (not (film and serie) and any(x["tipo"] in ("", "mixed", "homevideos", "boxsets") for x in lib)):
        async def conta(t: str) -> int:
            x = await chiedi(hass, srv, f"Users/{srv.utente}/Items", {"IncludeItemTypes": t, "Recursive": "true", "Limit": 0}) or {}
            return int(x.get("TotalRecordCount") or 0)
        film = film or await conta("Movie") > 0
        serie = serie or await conta("Series") > 0
    return {"server": {"entry_id": srv.entry_id, "nome": srv.nome, "id": srv.server_id, "web": srv.indirizzo},
            "librerie": lib, "film": film, "serie": serie,
            "musica": any(x["tipo"] == "music" for x in lib), "tv": tv}


async def catalogo(hass: HomeAssistant, srv: Server, img: Immagini, msg: dict) -> dict:
    lista, tipo = msg.get("lista", "catalogo"), msg.get("tipo", "tutti")
    tipi = {"film": "Movie", "serie": "Series"}.get(tipo, "Movie,Series")
    quanti = max(1, min(PAGINA_MAX, int(msg.get("quanti", 60))))
    if lista == "continua":
        r = await chiedi(hass, srv, f"Users/{srv.utente}/Items/Resume", {"MediaTypes": "Video", "Limit": 16, "Fields": CAMPI, "EnableTotalRecordCount": "false"})
        return {"items": [titolo(i, img) for i in (r or {}).get("Items") or []]}
    if lista == "recenti":
        p = {"IncludeItemTypes": "Movie,Series", "Limit": 18, "Fields": CAMPI, "GroupItems": "true"}
        r = await chiedi(hass, srv, f"Users/{srv.utente}/Items/Latest", p)
        L = r if isinstance(r, list) else (r or {}).get("Items") or []
        return {"items": [titolo(i, img) for i in L if i.get("Type") in ("Movie", "Series")]}
    ordine, verso = ORDINI.get(msg.get("ordine", "nome"), ORDINI["nome"])
    p = {"IncludeItemTypes": tipi, "Recursive": "true", "StartIndex": max(0, int(msg.get("inizio", 0))), "Limit": quanti,
         "SortBy": ordine, "SortOrder": verso, "Fields": CAMPI, "EnableImageTypes": "Primary,Backdrop", "ImageTypeLimit": 1,
         "SearchTerm": (msg.get("cerca") or "").strip()[:80], "Genres": (msg.get("genere") or "").strip()[:80]}
    if msg.get("daVedere"):
        p["IsPlayed"] = "false"
    r = await chiedi(hass, srv, f"Users/{srv.utente}/Items", p) or {}
    out = {"items": [titolo(i, img) for i in r.get("Items") or []], "totale": r.get("TotalRecordCount", 0), "inizio": p["StartIndex"]}
    if msg.get("conteggi"):
        async def conta(t: str) -> int:
            x = await chiedi(hass, srv, f"Users/{srv.utente}/Items", {"IncludeItemTypes": t, "Recursive": "true", "Limit": 0}) or {}
            return int(x.get("TotalRecordCount") or 0)
        nf, ns = await asyncio.gather(conta("Movie"), conta("Series"))
        try:
            g = await chiedi(hass, srv, "Genres", {"UserId": srv.utente, "IncludeItemTypes": "Movie,Series", "Recursive": "true", "SortBy": "SortName"}) or {}
            generi = [x.get("Name") for x in g.get("Items") or [] if x.get("Name")][:80]
        except JfErrore as e:
            if e.codice in ("spento", "token"):
                raise
            generi = []
        out.update({"conteggi": {"film": nf, "serie": ns}, "generi": generi})
    return out


async def episodi(hass: HomeAssistant, srv: Server, img: Immagini, serie_id: str) -> dict:
    r = await chiedi(hass, srv, f"Shows/{serie_id}/Episodes", {"UserId": srv.utente, "Fields": CAMPI + ",Overview", "EnableImageTypes": "Primary", "ImageTypeLimit": 1}) or {}
    stagioni: dict[Any, dict] = {}
    for e in r.get("Items") or []:
        n = e.get("ParentIndexNumber")
        s = stagioni.setdefault(n, {"num": n, "nome": e.get("SeasonName") or "", "episodi": []})
        x = titolo(e, img)
        x["trama"] = (e.get("Overview") or "")[:400]
        s["episodi"].append(x)
    prossimo = None
    try:
        nu = await chiedi(hass, srv, "Shows/NextUp", {"SeriesId": serie_id, "UserId": srv.utente, "Limit": 1, "EnableTotalRecordCount": "false"}) or {}
        prossimo = ((nu.get("Items") or [{}])[0]).get("Id")
    except JfErrore as e:
        if e.codice in ("spento", "token"):
            raise
    tutti = [x for s in stagioni.values() for x in s["episodi"]]
    if not prossimo or not any(x["id"] == prossimo for x in tutti):
        # niente «prossimo» da Jellyfin: il primo non visto, altrimenti il primo
        prossimo = next((x["id"] for x in tutti if not x["visto"]), tutti[0]["id"] if tutti else None)
    ordine = sorted(stagioni.values(), key=lambda s: (s["num"] is None, s["num"] if s["num"] is not None else 0))
    return {"stagioni": ordine, "prossimo": prossimo}


async def canali(hass: HomeAssistant, srv: Server, img: Immagini) -> dict:
    r = await chiedi(hass, srv, "LiveTv/Channels", {"UserId": srv.utente, "AddCurrentProgram": "true", "EnableImageTypes": "Primary",
                                                    "ImageTypeLimit": 1, "Limit": 2000, "Fields": "ChannelInfo"}) or {}
    out = []
    for c in r.get("Items") or []:
        p = c.get("CurrentProgram") or {}
        out.append({"id": c.get("Id"), "nome": c.get("Name") or "", "numero": c.get("ChannelNumber") or c.get("Number") or "",
                    "logo": img(c.get("Id"), "Primary", (c.get("ImageTags") or {}).get("Primary"), 160),
                    "programma": {"nome": p.get("Name") or "", "titolo": p.get("EpisodeTitle") or "", "inizio": p.get("StartDate"), "fine": p.get("EndDate")} if p else None})
    return {"canali": out}


# ---------------------------------------------------------------- comandi websocket
async def _esegui(hass: HomeAssistant, connection, msg: dict, fn) -> None:
    try:
        srv = server(hass)
        await utente_vero(hass, srv)
        connection.send_result(msg["id"], await fn(srv, Immagini(hass, connection)))
    except JfErrore as e:
        connection.send_error(msg["id"], f"jf_{e.codice}", e.dettaglio)
    except (KeyError, TypeError, AttributeError) as err:
        # una risposta di Jellyfin con una forma che non conosco: messaggio chiaro, niente eccezioni nei log a ogni richiesta
        connection.send_error(msg["id"], "jf_errore", f"risposta di Jellyfin inattesa ({type(err).__name__})")


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_info"})
@websocket_api.async_response
async def ws_jf_info(hass: HomeAssistant, connection, msg) -> None:
    """C'è Jellyfin? Server collegati, quello in uso, librerie, TV in diretta. Senza Jellyfin: {server: null} (non è un errore)."""
    L = voci(hass)
    if not L:
        connection.send_result(msg["id"], {"server": None, "servers": []})
        return
    servers = [{"entry_id": e.entry_id, "nome": e.title} for e in L]

    async def fn(srv: Server, _img) -> dict:
        return {**await info(hass, srv), "servers": servers}
    await _esegui(hass, connection, msg, fn)


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/jf_items",
    vol.Optional("lista", default="catalogo"): vol.In(["catalogo", "continua", "recenti"]),
    vol.Optional("tipo", default="tutti"): vol.In(["tutti", "film", "serie"]),
    vol.Optional("ordine", default="nome"): vol.In(list(ORDINI)),
    vol.Optional("genere"): vol.All(str, vol.Length(max=80)),
    vol.Optional("cerca"): vol.All(str, vol.Length(max=80)),
    vol.Optional("daVedere"): bool,
    vol.Optional("inizio", default=0): vol.All(int, vol.Range(min=0, max=1_000_000)),
    vol.Optional("quanti", default=60): vol.All(int, vol.Range(min=1, max=PAGINA_MAX)),
    vol.Optional("conteggi"): bool,
})
@websocket_api.async_response
async def ws_jf_items(hass: HomeAssistant, connection, msg) -> None:
    await _esegui(hass, connection, msg, lambda srv, img: catalogo(hass, srv, img, msg))


IDV = vol.All(str, vol.Match(ID.pattern))


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_item", vol.Required("item"): IDV})
@websocket_api.async_response
async def ws_jf_item(hass: HomeAssistant, connection, msg) -> None:
    async def fn(srv: Server, img: Immagini) -> dict:
        it = await chiedi(hass, srv, f"Users/{srv.utente}/Items/{msg['item']}", {"Fields": CAMPI_SCHEDA})
        return titolo(it or {}, img, True)
    await _esegui(hass, connection, msg, fn)


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_episodi", vol.Required("serie"): IDV})
@websocket_api.async_response
async def ws_jf_episodi(hass: HomeAssistant, connection, msg) -> None:
    await _esegui(hass, connection, msg, lambda srv, img: episodi(hass, srv, img, msg["serie"]))


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_tv"})
@websocket_api.async_response
async def ws_jf_tv(hass: HomeAssistant, connection, msg) -> None:
    await _esegui(hass, connection, msg, lambda srv, img: canali(hass, srv, img))


def async_setup_jellyfin(hass: HomeAssistant) -> None:
    """Registra comandi e vista una volta sola (anche se l'integrazione si ricarica)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("jf_comandi"):
        return
    data["jf_comandi"] = True
    hass.http.register_view(JfImmagineView(hass))
    for c in (ws_jf_info, ws_jf_items, ws_jf_item, ws_jf_episodi, ws_jf_tv):
        websocket_api.async_register_command(hass, c)
