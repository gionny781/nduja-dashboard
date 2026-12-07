"""🎬 Film e TV da Jellyfin (0.8.16).

La plancia parla con Jellyfin attraverso Home Assistant, usando la connessione dell'integrazione ufficiale Jellyfin già
configurata (indirizzo, utente e chiave stanno nella sua voce): niente indirizzi, chiavi, sensori o script da creare.
  nduja_dashboard/jf_info      c'è Jellyfin? quanti film e serie, i generi, la TV in diretta, l'indirizzo per aprirlo nel browser
  nduja_dashboard/jf_items     film e serie a pagine (filtro tipo/genere/ricerca, ordine), «Continua a guardare», «Aggiunti di recente»
  nduja_dashboard/jf_item      un titolo con trama, sfondo e tutto il resto (la scheda)
  nduja_dashboard/jf_episodi   stagioni ed episodi di una serie, con il prossimo da vedere
  nduja_dashboard/jf_tv        canali della TV in diretta con logo e programma in onda
Le immagini (locandine, sfondi, loghi dei canali) passano da /api/nduja_dashboard/jf_img/…: Home Assistant le chiede a Jellyfin
e le restituisce. Gli indirizzi sono firmati da Home Assistant (come fa per i media) per l'utente che li ha chiesti, quindi:
la chiave di Jellyfin non arriva mai al browser, funzionano anche da fuori casa in https e restano uguali per qualche giorno
(il «tag» dell'immagine è nell'indirizzo), così il browser le tiene in cache.
Più installazioni di Jellyfin: si usa quella scelta in ✏️ (LAYOUT.jfVoce), altrimenti la prima.
Se l'integrazione Jellyfin cambia i suoi nomi interni (coordinator, client), i comandi rispondono «jf_struttura» con un messaggio
chiaro invece di un errore. Jellyfin spento → «jf_spento», chiave scaduta → «jf_accesso».
"""
from __future__ import annotations

import asyncio
import re
import time
from datetime import timedelta
from typing import Any
from urllib.parse import quote

import aiohttp
import voluptuous as vol
from aiohttp import web
from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import DOMAIN

JF = "jellyfin"
IMG_URL = f"/api/{DOMAIN}/jf_img"
ID = re.compile(r"^[0-9a-fA-F]{32}\Z")              # gli id di Jellyfin: 32 cifre esadecimali
ID_VOL = vol.All(str, vol.Match(ID.pattern))
VOCE = vol.All(str, vol.Length(min=1, max=64))
TIPI_IMG = ("Primary", "Backdrop", "Thumb", "Logo")
TAG = re.compile(r"^[0-9a-zA-Z]{1,64}\Z")
FIRMA_GIORNI = 7                                   # gli indirizzi firmati valgono una settimana…
FIRMA_RINNOVA = 2 * 86400                          # …e li rifaccio quando mancano meno di due giorni
FIRMA_MAX = 6000                                   # indirizzi firmati tenuti in memoria (poi ricomincio)
IMG_MAX = 8 * 1024 * 1024
TIMEOUT = aiohttp.ClientTimeout(total=20, connect=8)
CAMPI = "Genres,ProductionYear,CommunityRating,RunTimeTicks,UserData,ImageTags,BackdropImageTags,OfficialRating,ChildCount,RecursiveItemCount,ParentBackdropImageTags,SeriesPrimaryImageTag"
ORDINI = {"nome": ("SortName", "Ascending"), "recenti": ("DateCreated,SortName", "Descending"),
          "voto": ("CommunityRating,SortName", "Descending"), "anno": ("ProductionYear,PremiereDate,SortName", "Descending")}


class JfErrore(Exception):
    """Errore da mostrare all'utente: codice e messaggio (in italiano e in inglese)."""

    def __init__(self, code: str, it: str, en: str = "") -> None:
        super().__init__(it)
        self.code, self.it, self.en = code, it, en or it


# ---------------- la connessione dell'integrazione Jellyfin ----------------
def voci(hass: HomeAssistant) -> list:
    """Le voci dell'integrazione Jellyfin caricate (in ordine)."""
    return [e for e in hass.config_entries.async_entries(JF) if e.state is ConfigEntryState.LOADED]


def scegli_voce(hass: HomeAssistant, voce: str | None = None):
    L = voci(hass)
    if not L:
        raise JfErrore("jf_manca", "L'integrazione Jellyfin non è collegata in Home Assistant",
                       "The Jellyfin integration isn't set up in Home Assistant")
    lay = (hass.data.get(DOMAIN, {}).get("layout") or {})
    for v in (voce, lay.get("jfVoce")):
        if v:
            for e in L:
                if e.entry_id == v:
                    return e
    return L[0]


class Jf:
    """Indirizzo, chiave e utente presi dalla voce dell'integrazione Jellyfin (mai mandati al browser)."""

    def __init__(self, entry) -> None:
        coord = getattr(entry, "runtime_data", None)
        client = getattr(coord, "api_client", None)
        cfg = getattr(getattr(client, "config", None), "data", None)
        if not isinstance(cfg, dict):
            raise JfErrore("jf_struttura", "L'integrazione Jellyfin di questa versione di Home Assistant è fatta in modo diverso: "
                           "'Nduja non riesce a usarla. Aggiorna 'Nduja o segnalalo.",
                           "The Jellyfin integration in this Home Assistant version works differently: 'Nduja can't use it. "
                           "Update 'Nduja or report it.")
        self.voce = entry.entry_id
        self.titolo = entry.title
        self.url = str(cfg.get("auth.server") or (entry.data or {}).get("url") or "").rstrip("/")
        self.web = str((entry.data or {}).get("url") or self.url).rstrip("/")
        self.token = cfg.get("auth.token")
        self.utente = getattr(coord, "user_id", None) or cfg.get("auth.user_id")
        self.server = getattr(coord, "server_id", None) or cfg.get("auth.server-id") or ""
        self.nome = getattr(coord, "server_name", None) or entry.title
        if not (self.url and self.token and self.utente):
            raise JfErrore("jf_struttura", "L'integrazione Jellyfin non ha ancora indirizzo, chiave o utente: ricaricala in Home Assistant",
                           "The Jellyfin integration has no address, key or user yet: reload it in Home Assistant")


def _via_nuova(jf: Jf, percorso: str, params: dict) -> tuple[str, dict] | None:
    """Le vie «/Users/<utente>/…» sono deprecate da Jellyfin 10.9 (oggi funzionano ancora, le usa anche Home Assistant):
    se un giorno rispondono 404 provo quelle nuove, con l'utente tra i parametri."""
    pre = f"/Users/{jf.utente}"
    if not percorso.startswith(pre + "/"):
        return None
    resto = percorso[len(pre):]
    nuovo = {"/Views": "/UserViews", "/Items/Resume": "/UserItems/Resume"}.get(resto, resto)
    return nuovo, {**params, "userId": jf.utente}


async def chiama(hass: HomeAssistant, jf: Jf, percorso: str, params: dict | None = None) -> Any:
    """GET verso Jellyfin con la chiave dell'integrazione (nell'intestazione, mai nell'indirizzo)."""
    try:
        return await _chiama(hass, jf, percorso, params or {})
    except JfErrore as err:
        alt = _via_nuova(jf, percorso, params or {}) if err.code == "jf_nontrovato" else None
        if alt is None:
            raise
        return await _chiama(hass, jf, *alt)


async def _chiama(hass: HomeAssistant, jf: Jf, percorso: str, params: dict) -> Any:
    sess = async_get_clientsession(hass)
    q = {k: v for k, v in (params or {}).items() if v is not None and v != ""}
    try:
        async with sess.get(jf.url + percorso, params=q, timeout=TIMEOUT,
                            headers={"Authorization": f'MediaBrowser Token="{jf.token}"', "Accept": "application/json"}) as r:
            if r.status in (401, 403):
                raise JfErrore("jf_accesso", "Jellyfin non accetta più l'accesso di Home Assistant: in Impostazioni → Dispositivi e servizi → "
                               "Jellyfin riconfigura l'integrazione", "Jellyfin no longer accepts Home Assistant's login: reconfigure the "
                               "Jellyfin integration in Settings → Devices & services")
            if r.status == 404:
                raise JfErrore("jf_nontrovato", "Jellyfin non trova questo titolo", "Jellyfin can't find this title")
            if r.status >= 400:
                raise JfErrore("jf_errore", f"Jellyfin risponde con un errore ({r.status})", f"Jellyfin answers with an error ({r.status})")
            return await r.json(content_type=None)
    except (aiohttp.ClientError, asyncio.TimeoutError) as err:
        raise JfErrore("jf_spento", "Jellyfin non risponde: è acceso e raggiungibile da Home Assistant?",
                       "Jellyfin doesn't answer: is it on and reachable from Home Assistant?") from err


# ---------------- immagini: indirizzi firmati per l'utente ----------------
def _firma(hass: HomeAssistant, conn, path: str) -> str:
    """Indirizzo firmato da Home Assistant per chi ha chiesto, uguale finché non sta per scadere (cache del browser)."""
    from homeassistant.components.http.auth import async_sign_path
    tok = getattr(conn, "refresh_token_id", None)
    cache = hass.data.setdefault(DOMAIN, {}).setdefault("jf_firme", {})
    ora, k = time.time(), (tok, path)
    c = cache.get(k)
    if c and c[1] - ora > FIRMA_RINNOVA:
        return c[0]
    if len(cache) > FIRMA_MAX:
        cache.clear()
    url = async_sign_path(hass, path, timedelta(days=FIRMA_GIORNI), refresh_token_id=tok)
    cache[k] = (url, ora + FIRMA_GIORNI * 86400)
    return url


class Immagini:
    """Costruisce gli indirizzi delle immagini di una risposta."""

    def __init__(self, hass: HomeAssistant, conn, jf: Jf) -> None:
        self.hass, self.conn, self.jf = hass, conn, jf

    def __call__(self, item_id: Any, tipo: str, tag: Any, larg: int) -> str | None:
        if not item_id or not tag or not ID.match(str(item_id)) or not TAG.match(str(tag)):
            return None
        p = f"{IMG_URL}/{quote(self.jf.voce, safe='')}/{item_id}/{tipo}?tag={tag}&w={larg}"
        return _firma(self.hass, self.conn, p)


def _min(ticks: Any) -> int | None:
    try:
        return round(int(ticks) / 6e8) or None
    except (TypeError, ValueError):
        return None


def titolo(it: dict, img: Immagini, dettagli: bool = False) -> dict:
    """Un film, una serie o un episodio in forma corta (solo quello che serve alla plancia)."""
    tags, ud = it.get("ImageTags") or {}, it.get("UserData") or {}
    bd = it.get("BackdropImageTags") or []
    tipo = it.get("Type")
    serie_id = it.get("SeriesId")
    out: dict[str, Any] = {
        "id": it.get("Id"), "tipo": {"Movie": "film", "Series": "serie", "Episode": "episodio"}.get(tipo, str(tipo or "").lower()),
        "nome": it.get("Name") or "", "anno": it.get("ProductionYear"), "generi": (it.get("Genres") or [])[:4],
        "voto": it.get("CommunityRating"), "min": _min(it.get("RunTimeTicks")), "eta": it.get("OfficialRating"),
        "vista": round(ud.get("PlayedPercentage") or 0, 1) or None, "visto": bool(ud.get("Played")),
        "posizione": _min(ud.get("PlaybackPositionTicks")), "nonvisti": ud.get("UnplayedItemCount"),
        "img": img(it.get("Id"), "Primary", tags.get("Primary"), 360),
    }
    if tipo == "Episode":
        out.update({"serie": it.get("SeriesName"), "serie_id": serie_id, "stagione": it.get("ParentIndexNumber"), "n": it.get("IndexNumber"),
                    "img": img(serie_id, "Primary", it.get("SeriesPrimaryImageTag"), 360) or out["img"]})
    # immagine larga (16:9) per «Continua a guardare» e per le righe degli episodi
    out["largo"] = (img(it.get("Id"), "Thumb", tags.get("Thumb"), 560) or img(it.get("Id"), "Backdrop", bd[0] if bd else None, 560)
                    or (img(it.get("Id"), "Primary", tags.get("Primary"), 560) if tipo == "Episode" else None)
                    or img(it.get("ParentBackdropItemId"), "Backdrop", (it.get("ParentBackdropImageTags") or [None])[0], 560))
    if dettagli:
        out.update({"trama": it.get("Overview") or "", "sfondo": img(it.get("Id"), "Backdrop", bd[0] if bd else None, 1280)
                    or img(it.get("ParentBackdropItemId"), "Backdrop", (it.get("ParentBackdropImageTags") or [None])[0], 1280),
                    "logo": img(it.get("Id"), "Logo", tags.get("Logo"), 500), "generi": it.get("Genres") or [],
                    "stagioni": it.get("ChildCount"), "studio": ((it.get("Studios") or [{}])[0] or {}).get("Name"),
                    "frase": (it.get("Taglines") or [None])[0]})
    return {k: v for k, v in out.items() if v not in (None, "", [])}


# ---------------- comandi ----------------
def _errore(connection, msg, err: JfErrore) -> None:
    connection.send_error(msg["id"], err.code, f"{err.it} · {err.en}")


def _apri(hass: HomeAssistant, msg) -> Jf:
    return Jf(scegli_voce(hass, msg.get("voce")))


async def _conta(hass, jf: Jf, tipi: str) -> int:
    r = await chiama(hass, jf, f"/Users/{jf.utente}/Items", {"IncludeItemTypes": tipi, "Recursive": "true", "Limit": 0})
    return int((r or {}).get("TotalRecordCount") or 0)


async def info(hass: HomeAssistant, msg: dict) -> dict:
    jf = _apri(hass, msg)
    viste = await chiama(hass, jf, f"/Users/{jf.utente}/Views")
    librerie = [{"id": v.get("Id"), "nome": v.get("Name"), "tipo": v.get("CollectionType") or "mixed"} for v in (viste or {}).get("Items") or []]
    film, serie = await asyncio.gather(_conta(hass, jf, "Movie"), _conta(hass, jf, "Series"))
    canali = 0
    try:
        r = await chiama(hass, jf, "/LiveTv/Channels", {"UserId": jf.utente, "Limit": 0})
        canali = int((r or {}).get("TotalRecordCount") or 0)
    except JfErrore as err:
        if err.code in ("jf_spento", "jf_accesso"):
            raise
    generi: list[str] = []
    if film or serie:
        g = await chiama(hass, jf, "/Genres", {"UserId": jf.utente, "IncludeItemTypes": "Movie,Series", "Recursive": "true", "SortBy": "SortName"})
        generi = [x.get("Name") for x in (g or {}).get("Items") or [] if x.get("Name")][:60]
    return {"voce": jf.voce, "voci": [{"id": e.entry_id, "nome": e.title} for e in voci(hass)], "nome": jf.nome,
            "server": jf.server, "web": jf.web, "film": film, "serie": serie, "tv": canali > 0, "canali": canali,
            "musica": any(x["tipo"] == "music" for x in librerie), "generi": generi}


async def items(hass: HomeAssistant, conn, msg: dict) -> dict:
    jf = _apri(hass, msg)
    img, sez = Immagini(hass, conn, jf), msg.get("sezione", "catalogo")
    if sez == "riprendi":
        r = await chiama(hass, jf, f"/Users/{jf.utente}/Items/Resume", {"MediaTypes": "Video", "Limit": msg.get("limite", 12), "Fields": CAMPI,
                                                                         "EnableImageTypes": "Primary,Backdrop,Thumb"})
        return {"items": [titolo(i, img) for i in (r or {}).get("Items") or []]}
    if sez == "recenti":
        r = await chiama(hass, jf, f"/Users/{jf.utente}/Items/Latest", {"IncludeItemTypes": "Movie,Series", "Limit": msg.get("limite", 16), "Fields": CAMPI,
                                                                         "GroupItems": "true"})
        return {"items": [titolo(i, img) for i in (r if isinstance(r, list) else []) if i.get("Type") in ("Movie", "Series")]}
    tipi = {"film": "Movie", "serie": "Series"}.get(msg.get("tipo"), "Movie,Series")
    ordine, verso = ORDINI.get(msg.get("ordine"), ORDINI["nome"])
    r = await chiama(hass, jf, f"/Users/{jf.utente}/Items", {
        "IncludeItemTypes": tipi, "Recursive": "true", "Fields": CAMPI, "SortBy": ordine, "SortOrder": verso,
        "StartIndex": msg.get("inizio", 0), "Limit": msg.get("limite", 60), "SearchTerm": (msg.get("cerca") or "").strip() or None,
        "Genres": msg.get("genere") or None, "EnableImageTypes": "Primary,Backdrop,Thumb", "EnableTotalRecordCount": "true"})
    return {"totale": int((r or {}).get("TotalRecordCount") or 0), "inizio": msg.get("inizio", 0),
            "items": [titolo(i, img) for i in (r or {}).get("Items") or []]}


async def item(hass: HomeAssistant, conn, msg: dict) -> dict:
    jf = _apri(hass, msg)
    r = await chiama(hass, jf, f"/Users/{jf.utente}/Items/{msg['item']}")
    if not isinstance(r, dict) or not r.get("Id"):
        raise JfErrore("jf_nontrovato", "Jellyfin non trova questo titolo", "Jellyfin can't find this title")
    return titolo(r, Immagini(hass, conn, jf), True)


async def episodi(hass: HomeAssistant, conn, msg: dict) -> dict:
    jf, sid = _apri(hass, msg), msg["item"]
    img = Immagini(hass, conn, jf)
    eps, nxt = await asyncio.gather(
        chiama(hass, jf, f"/Shows/{sid}/Episodes", {"UserId": jf.utente, "Fields": "Overview,UserData,RunTimeTicks,ImageTags,SeriesPrimaryImageTag",
                                                   "Limit": 2000, "EnableImageTypes": "Primary,Thumb"}),
        chiama(hass, jf, "/Shows/NextUp", {"UserId": jf.utente, "SeriesId": sid, "Limit": 1, "EnableResumable": "true"}))
    stagioni: dict[Any, dict] = {}
    tutti = []
    for e in (eps or {}).get("Items") or []:
        n = e.get("ParentIndexNumber")
        s = stagioni.setdefault(n, {"n": n, "nome": e.get("SeasonName") or "", "episodi": []})
        ep = {k: v for k, v in {
            "id": e.get("Id"), "n": e.get("IndexNumber"), "nome": e.get("Name") or "", "min": _min(e.get("RunTimeTicks")),
            "vista": round((e.get("UserData") or {}).get("PlayedPercentage") or 0, 1) or None, "visto": bool((e.get("UserData") or {}).get("Played")),
            "trama": (e.get("Overview") or "")[:400], "img": img(e.get("Id"), "Primary", (e.get("ImageTags") or {}).get("Primary"), 400)}.items() if v not in (None, "")}
        s["episodi"].append(ep)
        tutti.append(ep)
    prossimo = next((x.get("Id") for x in (nxt or {}).get("Items") or []), None)
    if not prossimo and tutti:
        prossimo = next((e["id"] for e in tutti if not e.get("visto")), tutti[0]["id"])
    ordinate = sorted(stagioni.values(), key=lambda s: (s["n"] is None, s["n"] if s["n"] is not None else 0))
    return {"stagioni": ordinate, "prossimo": prossimo, "totale": len(tutti)}


async def canali_tv(hass: HomeAssistant, conn, msg: dict) -> dict:
    jf = _apri(hass, msg)
    img = Immagini(hass, conn, jf)
    r = await chiama(hass, jf, "/LiveTv/Channels", {"UserId": jf.utente, "AddCurrentProgram": "true", "EnableImageTypes": "Primary",
                                                    "Fields": "ChannelInfo", "StartIndex": msg.get("inizio", 0), "Limit": msg.get("limite", 300),
                                                    "SortBy": "SortName", "EnableUserData": "false"})
    out = []
    for c in (r or {}).get("Items") or []:
        p = c.get("CurrentProgram") or {}
        out.append({k: v for k, v in {
            "id": c.get("Id"), "nome": c.get("Name") or "", "numero": c.get("ChannelNumber") or c.get("Number"),
            "logo": img(c.get("Id"), "Primary", (c.get("ImageTags") or {}).get("Primary"), 160),
            "prog": {k2: v2 for k2, v2 in {"nome": p.get("Name"), "ep": p.get("EpisodeTitle"), "inizio": p.get("StartDate"),
                                           "fine": p.get("EndDate")}.items() if v2} or None}.items() if v not in (None, "")})
    return {"totale": int((r or {}).get("TotalRecordCount") or len(out)), "canali": out}


def _comando(tipo: str, schema: dict, fn, con_conn: bool = True):
    @websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/{tipo}", vol.Optional("voce"): VOCE, **schema})
    @websocket_api.async_response
    async def gestore(hass: HomeAssistant, connection, msg) -> None:
        try:
            r = await (fn(hass, connection, msg) if con_conn else fn(hass, msg))
        except JfErrore as err:
            _errore(connection, msg, err)
            return
        except (KeyError, TypeError, ValueError, AttributeError) as err:   # risposta di Jellyfin fatta in modo inatteso
            connection.send_error(msg["id"], "jf_errore", f"Risposta di Jellyfin inattesa · Unexpected Jellyfin answer ({type(err).__name__})")
            return
        connection.send_result(msg["id"], r)
    gestore.__name__ = f"ws_{tipo}"
    return gestore


LIM = vol.All(int, vol.Range(min=0, max=100))
ws_jf_info = _comando("jf_info", {}, info, con_conn=False)
ws_jf_items = _comando("jf_items", {
    vol.Optional("sezione", default="catalogo"): vol.In(["catalogo", "riprendi", "recenti"]),
    vol.Optional("tipo", default="tutti"): vol.In(["tutti", "film", "serie"]),
    vol.Optional("genere"): vol.All(str, vol.Length(max=80)), vol.Optional("cerca"): vol.All(str, vol.Length(max=80)),
    vol.Optional("ordine", default="nome"): vol.In(list(ORDINI)),
    vol.Optional("inizio", default=0): vol.All(int, vol.Range(min=0, max=1_000_000)), vol.Optional("limite", default=60): LIM}, items)
ws_jf_item = _comando("jf_item", {vol.Required("item"): ID_VOL}, item)
ws_jf_episodi = _comando("jf_episodi", {vol.Required("item"): ID_VOL}, episodi)
ws_jf_tv = _comando("jf_tv", {vol.Optional("inizio", default=0): vol.All(int, vol.Range(min=0, max=100_000)),
                              vol.Optional("limite", default=300): vol.All(int, vol.Range(min=1, max=500))}, canali_tv)


class JfImgView(HomeAssistantView):
    """Le immagini di Jellyfin (locandine, sfondi, loghi), prese da Home Assistant: serve l'accesso a Home Assistant
    (l'indirizzo firmato che la plancia riceve dai comandi). Solo immagini, solo id di Jellyfin, misure limitate."""

    url = IMG_URL + "/{voce}/{item}/{tipo}"
    name = f"api:{DOMAIN}:jf_img"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, voce: str, item: str, tipo: str) -> web.StreamResponse:
        if not ID.match(item) or tipo not in TIPI_IMG:
            return web.Response(status=404)
        tag = request.query.get("tag", "")
        try:
            w = max(40, min(1600, int(request.query.get("w", "400"))))
        except ValueError:
            w = 400
        if tag and not TAG.match(tag):
            return web.Response(status=400)
        try:
            jf = Jf(scegli_voce(self.hass, voce))
            if jf.voce != voce:
                return web.Response(status=404)
        except JfErrore:
            return web.Response(status=404)
        sess = async_get_clientsession(self.hass)
        try:
            async with sess.get(f"{jf.url}/Items/{item}/Images/{tipo}", timeout=TIMEOUT,
                                params={"maxWidth": w, "quality": 85, **({"tag": tag} if tag else {})},
                                headers={"Authorization": f'MediaBrowser Token="{jf.token}"'}) as r:
                ct = (r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                if r.status != 200 or not ct.startswith("image/") or ct == "image/svg+xml":
                    return web.Response(status=404 if r.status in (200, 404) else 502)
                corpo = await r.content.read(IMG_MAX + 1)
                if len(corpo) > IMG_MAX:
                    return web.Response(status=502)
        except (aiohttp.ClientError, asyncio.TimeoutError):
            return web.Response(status=502)
        # con il tag l'immagine non cambia mai: il browser la tiene una settimana (l'indirizzo firmato cambia prima)
        return web.Response(body=corpo, content_type=ct, headers={
            "Cache-Control": f"private, max-age={FIRMA_GIORNI * 86400 if tag else 3600}, immutable" if tag else "private, max-age=3600",
            "X-Content-Type-Options": "nosniff"})


def async_setup_jellyfin(hass: HomeAssistant) -> None:
    """Registra comandi e immagini una volta sola (anche se l'integrazione si ricarica)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("jellyfin_comandi"):
        return
    data["jellyfin_comandi"] = True
    for c in (ws_jf_info, ws_jf_items, ws_jf_item, ws_jf_episodi, ws_jf_tv):
        websocket_api.async_register_command(hass, c)
    hass.http.register_view(JfImgView(hass))
