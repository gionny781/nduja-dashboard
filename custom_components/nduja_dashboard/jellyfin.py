"""🎬 Film e TV da Jellyfin (0.8.16) o da Emby (0.8.42).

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

Emby (0.8.42): Emby ha la stessa API di Jellyfin (Jellyfin è nato da Emby), con poche differenze tenute qui dentro, tutte legate a srv.tipo:
  - Home Assistant non ha un'integrazione Emby con una connessione da riusare (quella ufficiale è solo YAML e non dà la chiave),
    quindi indirizzo e chiave API li scrive l'amministratore nella plancia; stanno nello Store «nduja_dashboard.emby» (.storage, mai al browser).
    Se nella configurazione YAML di Home Assistant c'è già «media_player: platform: emby», la plancia propone quelli.
  - una chiave API di Emby non è legata a un utente: l'utente (per «visto», «continua a guardare»…) lo sceglie l'amministratore, se no il primo amministratore;
  - niente vie nuove «UserItems»/«UserViews» (sono solo di Jellyfin 10.9+) né /Users/Me; in «Fields» niente ChildCount e ChannelInfo;
  - gli id dei titoli di Emby sono numeri, non esadecimali;
  - «Guarda su»: l'integrazione Emby di Home Assistant non sa far partire un titolo, quindi la plancia comanda le sessioni di Emby direttamente
    (POST /Sessions/{id}/Playing?ItemIds=…&PlayCommand=PlayNow, /Sessions/{id}/Playing/{Pause|Unpause|PlayPause|Stop}).
  Comandi in più: jf_sessioni (le sessioni comandabili, con quello che stanno guardando), jf_play, jf_comando;
  solo amministratori: jf_emby (com'è collegato, senza la chiave), jf_emby_salva (prova e salva), jf_emby_togli.
  LAYOUT.jfServer = "emby" sceglie Emby quando c'è anche Jellyfin; con solo Emby si usa Emby.
Gli errori arrivano alla plancia con un codice chiaro: manca (nessun Jellyfin), spento (non risponde), token (accesso scaduto),
cambiato (l'integrazione Jellyfin di Home Assistant è cambiata e non so più leggerla), errore (altro).
"""
from __future__ import annotations

import asyncio
import re
import time
from datetime import timedelta
from types import SimpleNamespace
from typing import Any
from urllib.parse import quote, urlencode

import aiohttp
import voluptuous as vol
from aiohttp import web
from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.storage import Store

from .const import DOMAIN

JF_DOMAIN = "jellyfin"
IMG_URL = f"/api/{DOMAIN}/jf_img"
# id esadecimali (Jellyfin) oppure numeri (Emby, 0.8.42)
ID = re.compile(r"^[0-9a-fA-F]{32}\Z|^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\Z|^[0-9]{1,20}\Z")
SESSIONE = re.compile(r"^[0-9A-Za-z_.:-]{1,80}\Z")
EMBY = "emby"
STORE_EMBY = f"{DOMAIN}.emby"
COMANDI = ("PlayPause", "Pause", "Unpause", "Stop")
VISTI_MAX = 30
TAG = re.compile(r"^[0-9a-zA-Z_-]{1,64}\Z")
TIPI_IMG = ("Primary", "Backdrop", "Thumb", "Logo")
TIMEOUT = 15
IMG_MAX = 12 * 1024 * 1024
IMG_VERSIONE = 4      # 0.8.46: le copertine di Emby ora hanno il tag; 0.8.48: anche senza tag (Emby): i browser le riscaricano
FIRMA_ORE = 24          # quanto vale un indirizzo firmato
FIRMA_RIUSO_ORE = 8     # finché gli restano almeno 8 ore lo riuso (stesso indirizzo → cache del browser)
FIRME_MAX = 6000
PAGINA_MAX = 120
# «Fields» accetta solo i nomi dell'elenco ItemFields di Jellyfin (0.8.16.1): anno, voto, durata, dati dell'utente e immagini arrivano
# sempre da soli. Nomi che non esistono (ProductionYear, UserData, ImageTags…) su alcuni server fanno rispondere 500 a tutta la richiesta.
CAMPI = "Genres,DateCreated,ChildCount"
CAMPI_SCHEDA = CAMPI + ",Overview,Taglines,People,Studios"
# Emby (0.8.42): ChildCount non è tra i suoi «Fields» (documentazione di /Items); il resto sì.
# 0.8.46: Emby, a differenza di Jellyfin, manda i tag delle immagini solo se li chiedi (ImageTags): senza, le locandine restavano vuote.
# Solo per Emby: a Jellyfin ImageTags in «Fields» su alcuni server fa rispondere 500 (vedi sopra).
CAMPI_EMBY = "Genres,DateCreated,ImageTags"
CAMPI_SCHEDA_EMBY = CAMPI_EMBY + ",Overview,Taglines,People,Studios"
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
        self.tipo = "jellyfin"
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


class ServerEmby:
    """Lo stesso per Emby (0.8.42): indirizzo, chiave API e utente scritti nella plancia (Store «nduja_dashboard.emby»)."""

    tipo = EMBY
    entry_id = EMBY

    def __init__(self, conf: dict) -> None:
        self.indirizzo = str(conf.get("indirizzo") or "").rstrip("/")
        self.token = conf.get("chiave")
        self.utente = conf.get("utente")
        if not self.indirizzo or not self.token or not self.utente:
            raise JfErrore("manca", "Emby non è collegato")
        self.nome = self.titolo = conf.get("nome") or "Emby"
        self.server_id = conf.get("server_id")

    def headers(self, json_: bool = True) -> dict[str, str]:
        # con una chiave API basta X-Emby-Token (documentazione di Emby, «API Key Authentication»)
        h = {"X-Emby-Token": str(self.token)}
        if json_:
            h["Accept"] = "application/json"
        return h


def conf_emby(hass: HomeAssistant) -> dict | None:
    """Il collegamento a Emby salvato (già caricato dallo Store), o None."""
    c = hass.data.get(DOMAIN, {}).get("emby_conf")
    return c if isinstance(c, dict) and c.get("indirizzo") and c.get("chiave") and c.get("utente") else None


async def carica_emby(hass: HomeAssistant) -> None:
    data = hass.data.setdefault(DOMAIN, {})
    if "emby_conf" in data:
        return
    try:
        c = await Store(hass, 1, STORE_EMBY).async_load()
    except Exception:   # noqa: BLE001
        c = None
    data.setdefault("emby_conf", c if isinstance(c, dict) else None)


def server(hass: HomeAssistant):
    """Il server in uso: Emby se è scelto in ✏️ (jfServer = "emby") o se non c'è nessun Jellyfin; altrimenti Jellyfin come prima."""
    emby = conf_emby(hass)
    if emby and (not voci(hass) or (hass.data.get(DOMAIN, {}).get("layout") or {}).get("jfServer") == EMBY):
        return ServerEmby(emby)
    srv = Server(voce_scelta(hass))
    noto = hass.data.get(DOMAIN, {}).get("jf_utenti", {}).get((srv.entry_id, srv.token))
    if noto:
        srv.utente = noto
    return srv


async def utente_vero(hass: HomeAssistant, srv: Server) -> None:
    """L'id dell'utente come lo dice Jellyfin (/Users/Me, con la chiave della connessione), una volta per connessione (0.8.16.2).
    Se Jellyfin non lo sa dire (versioni vecchie), resta quello della connessione. Emby: l'utente è quello scelto nella plancia."""
    if srv.tipo == EMBY:
        return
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


def _prodotto(srv) -> str:
    return "Emby" if getattr(srv, "tipo", "") == EMBY else "Jellyfin"


def _errore_http(stato: int, testo: str = "", prodotto: str = "Jellyfin") -> JfErrore:
    if stato == 401:
        return JfErrore("token", f"{prodotto} non accetta più l'accesso di Home Assistant (token scaduto o revocato)")
    if stato == 403:
        return JfErrore("permesso", f"l'utente di {prodotto} collegato a Home Assistant non può vedere questo")
    if stato == 404:
        return JfErrore("non_trovato", testo[:200] or "non trovato")
    return JfErrore("errore", f"{prodotto} risponde {stato} {testo[:200]}".strip())


def _via_nuova(srv: Server, percorso: str, params: dict | None) -> tuple[str, dict] | None:
    """Le vie «Users/<utente>/…» sono deprecate da Jellyfin 10.9 e su alcuni server rispondono 500 (0.8.16.1): la stessa richiesta
    con le vie nuove, l'utente tra i parametri. None se il percorso non è una di quelle."""
    pre = f"Users/{srv.utente}/"
    if srv.tipo == EMBY or not percorso.startswith(pre):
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
                raise _errore_http(r.status, await r.text(), _prodotto(srv))
            if r.status == 204:
                return None
            return await r.json(content_type=None)
    except JfErrore:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as err:
        raise JfErrore("spento", f"{_prodotto(srv)} non risponde ({srv.indirizzo}): {type(err).__name__}") from err
    except ValueError as err:
        raise JfErrore("errore", f"risposta di {_prodotto(srv)} non valida") from err


async def manda(hass: HomeAssistant, srv, percorso: str, params: dict | None = None) -> None:
    """POST senza corpo (comandi alle sessioni di Emby). Gli errori diventano JfErrore."""
    url = f"{srv.indirizzo}/{percorso.lstrip('/')}"
    if params:
        url += "?" + urlencode({k: v for k, v in params.items() if v is not None and v != ""})
    try:
        async with async_get_clientsession(hass).post(url, headers=srv.headers(), timeout=aiohttp.ClientTimeout(total=TIMEOUT)) as r:
            if r.status >= 400:
                raise _errore_http(r.status, await r.text(), _prodotto(srv))
    except JfErrore:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as err:
        raise JfErrore("spento", f"{_prodotto(srv)} non risponde ({srv.indirizzo}): {type(err).__name__}") from err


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
    """Costruisce gli indirizzi delle immagini di una risposta (firmati per chi chiede).
    senza_tag (Emby, 0.8.48, #64): Emby a volte non manda il tag dell'immagine anche se gliel'ho chiesto (immagine non ancora indicizzata,
    tag scaduto): l'indirizzo si fa lo stesso, senza tag, ed Emby dà l'immagine se c'è. Jellyfin resta com'era: senza tag, niente immagine."""

    def __init__(self, hass: HomeAssistant, connection, senza_tag: bool = False) -> None:
        self.hass, self.conn, self.senza_tag = hass, connection, senza_tag

    def __call__(self, item_id: Any, tipo: str, tag: Any, h: int) -> str | None:
        if not item_id or not ID.match(str(item_id)) or tipo not in TIPI_IMG:
            return None
        buono = bool(tag) and bool(TAG.match(str(tag)))
        if not buono and not self.senza_tag:
            return None
        # «v»: cambia quando cambia il modo di servire le immagini, così i browser non riusano copie rotte in cache (0.8.16.3: v=2)
        q: dict[str, Any] = {"tag": str(tag)} if buono else {}
        q.update({"h": h, "v": IMG_VERSIONE})
        return _firma(self.hass, self.conn, f"{IMG_URL}/{item_id}/{tipo}?{urlencode(q)}")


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
        await carica_emby(hass)
        try:
            srv = server(hass)
        except JfErrore:
            return web.Response(status=404)
        async def prendi(con_tag: str) -> tuple[int, bytes, str]:
            """(stato, immagine, tipo): stato 200 solo con un'immagine intera"""
            q: dict[str, Any] = {"maxHeight": h, "quality": 85}
            if con_tag:
                q["tag"] = con_tag
            url = f"{srv.indirizzo}/Items/{quote(item_id)}/Images/{tipo}?{urlencode(q)}"
            async with async_get_clientsession(hass).get(url, headers=srv.headers(False), timeout=aiohttp.ClientTimeout(total=TIMEOUT)) as r:
                if r.status != 200:
                    return (404 if r.status in (400, 404) else 502), b"", ""
                mime = (r.headers.get("Content-Type") or "image/jpeg").split(";")[0].strip()
                if not mime.startswith("image/"):
                    return 502, b"", ""
                # tutta l'immagine (0.8.16.3): content.read(n) dà solo i byte arrivati finora, e le locandine vere restavano a metà
                parti, tot = [], 0
                async for pezzo in r.content.iter_chunked(64 * 1024):
                    tot += len(pezzo)
                    if tot > IMG_MAX:
                        return 502, b"", ""
                    parti.append(pezzo)
                dati = b"".join(parti)
                attesi = r.headers.get("Content-Length")
                if not dati or (attesi and attesi.isdigit() and int(attesi) != len(dati)):
                    return 502, b"", ""   # arrivata a metà: niente cache di un'immagine rotta
                return 200, dati, mime

        usato = tag
        try:
            stato, corpo, tipo_mime = await prendi(tag)
            # Emby (0.8.48, #64): col tag può rispondere 404 (tag scaduto, «ValidateImageTags»): riprovo senza
            if stato == 404 and tag and srv.tipo == EMBY:
                usato = ""
                stato, corpo, tipo_mime = await prendi("")
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError):
            return web.Response(status=504)
        if stato != 200:
            return web.Response(status=stato)
        # col tag l'immagine non cambia mai: cache lunga; senza tag (o presa senza), un'ora
        return web.Response(body=corpo, content_type=tipo_mime,
                            headers={"Cache-Control": "private, max-age=2592000, immutable" if usato else "private, max-age=3600"})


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
        # senza l'immagine dell'episodio, la locandina della serie (con Emby anche senza tag: Immagini.senza_tag)
        if (not out["locandina"] or not tags.get("Primary")) and it.get("SeriesId"):
            out["locandina"] = img(it.get("SeriesId"), "Primary", it.get("SeriesPrimaryImageTag"), 480) or out["locandina"]
    if scheda:
        out.update({"trama": it.get("Overview") or "", "frase": (it.get("Taglines") or [None])[0],
                    "sfondoGrande": img(iid, "Backdrop", bd[0], 1280) if bd else None,
                    "fine": it.get("EndDate"), "stato": it.get("Status"),
                    "attori": [p.get("Name") for p in (it.get("People") or []) if p.get("Type") == "Actor"][:6],
                    "regia": [p.get("Name") for p in (it.get("People") or []) if p.get("Type") == "Director"][:3]})
    return out


def campi(srv, scheda: bool = False) -> str:
    if srv.tipo == EMBY:
        return CAMPI_SCHEDA_EMBY if scheda else CAMPI_EMBY
    return CAMPI_SCHEDA if scheda else CAMPI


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
    return {"server": {"entry_id": srv.entry_id, "nome": srv.nome, "id": srv.server_id, "web": srv.indirizzo, "tipo": srv.tipo},
            "librerie": lib, "film": film, "serie": serie,
            "musica": any(x["tipo"] == "music" for x in lib), "tv": tv}


async def catalogo(hass: HomeAssistant, srv: Server, img: Immagini, msg: dict) -> dict:
    lista, tipo = msg.get("lista", "catalogo"), msg.get("tipo", "tutti")
    tipi = {"film": "Movie", "serie": "Series"}.get(tipo, "Movie,Series")
    quanti = max(1, min(PAGINA_MAX, int(msg.get("quanti", 60))))
    if lista == "continua":
        r = await chiedi(hass, srv, f"Users/{srv.utente}/Items/Resume", {"MediaTypes": "Video", "Limit": 16, "Fields": campi(srv), "EnableTotalRecordCount": "false"})
        return {"items": [titolo(i, img) for i in (r or {}).get("Items") or []]}
    if lista == "recenti":
        p = {"IncludeItemTypes": "Movie,Series", "Limit": 18, "Fields": campi(srv), "GroupItems": "true"}
        r = await chiedi(hass, srv, f"Users/{srv.utente}/Items/Latest", p)
        L = r if isinstance(r, list) else (r or {}).get("Items") or []
        return {"items": [titolo(i, img) for i in L if i.get("Type") in ("Movie", "Series")]}
    ordine, verso = ORDINI.get(msg.get("ordine", "nome"), ORDINI["nome"])
    p = {"IncludeItemTypes": tipi, "Recursive": "true", "StartIndex": max(0, int(msg.get("inizio", 0))), "Limit": quanti,
         "SortBy": ordine, "SortOrder": verso, "Fields": campi(srv), "EnableImageTypes": "Primary,Backdrop", "ImageTypeLimit": 1,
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
    r = await chiedi(hass, srv, f"Shows/{serie_id}/Episodes", {"UserId": srv.utente, "Fields": campi(srv) + ",Overview", "EnableImageTypes": "Primary", "ImageTypeLimit": 1}) or {}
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
    p = {"UserId": srv.utente, "AddCurrentProgram": "true", "EnableImageTypes": "Primary", "ImageTypeLimit": 1, "Limit": 2000}
    if srv.tipo != EMBY:
        p["Fields"] = "ChannelInfo"   # Emby non ha questo nome tra i «Fields»; il programma in onda arriva con AddCurrentProgram (anche Emby)
    r = await chiedi(hass, srv, "LiveTv/Channels", p) or {}
    out = []
    for c in r.get("Items") or []:
        p = c.get("CurrentProgram") or {}
        out.append({"id": c.get("Id"), "nome": c.get("Name") or "", "numero": c.get("ChannelNumber") or c.get("Number") or "",
                    "logo": img(c.get("Id"), "Primary", (c.get("ImageTags") or {}).get("Primary"), 160),
                    "programma": {"nome": p.get("Name") or "", "titolo": p.get("EpisodeTitle") or "", "inizio": p.get("StartDate"), "fine": p.get("EndDate")} if p else None})
    return {"canali": out}


# ---------------------------------------------------------------- sessioni (Emby, 0.8.42)
def _sessione(x: dict, img: Immagini) -> dict | None:
    """Una sessione di Emby che può ricevere un video, con quello che sta guardando (se guarda qualcosa)."""
    sid = x.get("Id")
    if not isinstance(sid, str) or not SESSIONE.match(sid) or x.get("SupportsRemoteControl") is False:
        return None
    if "Video" not in (x.get("PlayableMediaTypes") or ["Video"]):
        return None
    np, ps = x.get("NowPlayingItem") or None, x.get("PlayState") or {}
    gioca = None
    if isinstance(np, dict) and np.get("Id"):
        tags = np.get("ImageTags") or {}
        pic = img(np.get("Id"), "Primary", tags.get("Primary"), 360) if tags.get("Primary") else None
        if not pic and np.get("SeriesId"):
            pic = img(np.get("SeriesId"), "Primary", np.get("SeriesPrimaryImageTag"), 360)
        dur, pos = _min(np.get("RunTimeTicks")), ps.get("PositionTicks")
        gioca = {"id": np.get("Id"), "nome": np.get("Name") or "", "serie": np.get("SeriesName") or "", "tipo": np.get("Type") or "",
                 "stagione": np.get("ParentIndexNumber"), "episodio": np.get("IndexNumber"),
                 "musica": np.get("MediaType") == "Audio" or np.get("Type") == "Audio",
                 "durata": round(int(np.get("RunTimeTicks") or 0) / 10_000_000) or (dur * 60 if dur else 0),
                 "pos": round(int(pos or 0) / 10_000_000), "pausa": bool(ps.get("IsPaused")), "immagine": pic}
    return {"id": sid, "nome": x.get("DeviceName") or x.get("Client") or "", "client": x.get("Client") or "", "ultimo": x.get("LastActivityDate"),
            "gioca": gioca}


async def sessioni(hass: HomeAssistant, srv, img: Immagini) -> dict:
    try:
        r = await chiedi(hass, srv, "Sessions", {"ControllableByUserId": srv.utente})
    except JfErrore as e:
        if e.codice not in ("non_trovato", "errore"):
            raise
        r = await chiedi(hass, srv, "Sessions")
    out = [s for s in (_sessione(x, img) for x in (r if isinstance(r, list) else []) if isinstance(x, dict)) if s]
    return {"sessioni": out, "noti": await _ricorda(hass, srv, out), "t": time.time()}


async def _ricorda(hass: HomeAssistant, srv, L: list) -> list:
    """I dispositivi di Emby visti almeno una volta (nome e app), salvati col collegamento: così una TV si abbina anche quando l'app è chiusa."""
    conf = hass.data.get(DOMAIN, {}).get("emby_conf")
    if srv.tipo != EMBY or not isinstance(conf, dict):
        return []
    visti = [v for v in conf.get("visti") or [] if isinstance(v, dict) and v.get("nome")]
    nomi = {v["nome"] for v in visti}
    nuovi = [{"nome": s["nome"], "client": s["client"]} for s in L if s["nome"] and s["nome"] not in nomi]
    if nuovi:
        visti = (visti + list({n["nome"]: n for n in nuovi}.values()))[-VISTI_MAX:]
        conf["visti"] = visti
        await Store(hass, 1, STORE_EMBY).async_save(conf)
    return visti


# ---------------------------------------------------------------- collegamento a Emby (solo amministratori)
def _indirizzo(v: Any) -> str | None:
    host = str(v or "").strip().rstrip("/")
    if host and not re.match(r"^[a-z][a-z0-9+.-]*://", host, re.I):
        host = "http://" + host
    if host.lower().endswith("/web"):   # chi incolla l'indirizzo della pagina web di Emby
        host = host[:-4]
    return host if re.match(r"^https?://[^/\s]+(/[^\s]*)?\Z", host, re.I) else None


async def proposta_ha(hass: HomeAssistant) -> dict | None:
    """Emby già scritto nella configurazione YAML di Home Assistant (media_player: platform: emby): indirizzo e chiave da lì.
    La chiave resta qui, alla plancia arriva solo l'indirizzo."""
    try:
        from homeassistant import config as conf_util
        conf = await conf_util.async_hass_config_yaml(hass)
    except Exception:   # noqa: BLE001
        return None
    voci_mp = conf.get("media_player") if isinstance(conf, dict) else None
    for v in voci_mp if isinstance(voci_mp, list) else [voci_mp] if isinstance(voci_mp, dict) else []:
        if not isinstance(v, dict) or v.get("platform") != EMBY or not v.get("api_key"):
            continue
        ssl = bool(v.get("ssl"))
        porta = v.get("port") or (8920 if ssl else 8096)
        host = str(v.get("host") or "localhost").strip()
        ind = _indirizzo(f"{'https' if ssl else 'http'}://{host}:{porta}")
        if ind:
            return {"indirizzo": ind, "chiave": str(v.get("api_key"))}
    return None


async def prova_emby(hass: HomeAssistant, indirizzo: str, chiave: str) -> dict:
    """Controlla indirizzo e chiave: /System/Info/Public (senza chiave: c'è un server? è Emby?), poi gli utenti con la chiave."""
    sess = async_get_clientsession(hass)
    try:
        async with sess.get(f"{indirizzo}/System/Info/Public", timeout=aiohttp.ClientTimeout(total=TIMEOUT)) as r:
            if r.status >= 400:
                raise JfErrore("spento", f"all'indirizzo {indirizzo} non risponde un server Emby ({r.status})")
            pub = await r.json(content_type=None)
    except JfErrore:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError) as err:
        raise JfErrore("spento", f"Emby non risponde ({indirizzo}): {type(err).__name__}") from err
    if not isinstance(pub, dict) or not pub.get("Id"):
        raise JfErrore("spento", f"all'indirizzo {indirizzo} non c'è un server Emby")
    if "jellyfin" in str(pub.get("ProductName") or "").lower():
        raise JfErrore("jellyfin", "questo è un server Jellyfin: collegalo con l'integrazione Jellyfin di Home Assistant")
    finto = SimpleNamespace(indirizzo=indirizzo.rstrip("/"), token=chiave, tipo=EMBY, utente=None,
                            headers=lambda json_=True: {"X-Emby-Token": chiave, **({"Accept": "application/json"} if json_ else {})})
    try:
        r = await _chiedi(hass, finto, "Users/Query")
        L = (r or {}).get("Items") if isinstance(r, dict) else r
    except JfErrore as e:
        if e.codice != "non_trovato":
            raise
        L = await _chiedi(hass, finto, "Users")   # Emby più vecchio
    utenti = []
    for u in L if isinstance(L, list) else []:
        pol = (u.get("Policy") if isinstance(u, dict) else None) or {}
        if isinstance(u, dict) and u.get("Id") and not pol.get("IsDisabled"):
            utenti.append({"id": str(u["Id"]), "nome": u.get("Name") or "", "admin": bool(pol.get("IsAdministrator"))})
    if not utenti:
        raise JfErrore("permesso", "con questa chiave Emby non mostra nessun utente")
    return {"nome": pub.get("ServerName") or "Emby", "versione": pub.get("Version") or "", "server_id": pub.get("Id"), "utenti": utenti}


# ---------------------------------------------------------------- comandi websocket
async def _esegui(hass: HomeAssistant, connection, msg: dict, fn) -> None:
    try:
        await carica_emby(hass)
        srv = server(hass)
        await utente_vero(hass, srv)
        connection.send_result(msg["id"], await fn(srv, Immagini(hass, connection, senza_tag=srv.tipo == EMBY)))
    except JfErrore as e:
        connection.send_error(msg["id"], f"jf_{e.codice}", e.dettaglio)
    except (KeyError, TypeError, AttributeError) as err:
        # una risposta di Jellyfin con una forma che non conosco: messaggio chiaro, niente eccezioni nei log a ogni richiesta
        connection.send_error(msg["id"], "jf_errore", f"risposta del server inattesa ({type(err).__name__})")


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_info"})
@websocket_api.async_response
async def ws_jf_info(hass: HomeAssistant, connection, msg) -> None:
    """C'è Jellyfin o Emby? Server collegati, quello in uso, librerie, TV in diretta. Senza nessuno dei due: {server: null} (non è un errore)."""
    await carica_emby(hass)
    L, emby = voci(hass), conf_emby(hass)
    if not L and not emby:
        connection.send_result(msg["id"], {"server": None, "servers": []})
        return
    servers = [{"entry_id": e.entry_id, "nome": e.title, "tipo": "jellyfin"} for e in L]
    if emby:
        servers.append({"entry_id": EMBY, "nome": emby.get("nome") or "Emby", "tipo": EMBY})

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
        it = await chiedi(hass, srv, f"Users/{srv.utente}/Items/{msg['item']}", {"Fields": campi(srv, True)})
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


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_sessioni"})
@websocket_api.async_response
async def ws_jf_sessioni(hass: HomeAssistant, connection, msg) -> None:
    """Le sessioni che possono ricevere un video, con quello che stanno guardando (Emby: «Guarda su» e «In riproduzione»)."""
    await _esegui(hass, connection, msg, lambda srv, img: sessioni(hass, srv, img))


SESV = vol.All(str, vol.Match(SESSIONE.pattern))


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_play", vol.Required("sessione"): SESV, vol.Required("item"): IDV})
@websocket_api.async_response
async def ws_jf_play(hass: HomeAssistant, connection, msg) -> None:
    async def fn(srv, _img) -> dict:
        await manda(hass, srv, f"Sessions/{quote(msg['sessione'])}/Playing",
                    {"ItemIds": msg["item"], "PlayCommand": "PlayNow", "ControllingUserId": srv.utente})
        return {"ok": True}
    await _esegui(hass, connection, msg, fn)


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_comando", vol.Required("sessione"): SESV, vol.Required("comando"): vol.In(COMANDI)})
@websocket_api.async_response
async def ws_jf_comando(hass: HomeAssistant, connection, msg) -> None:
    async def fn(srv, _img) -> dict:
        await manda(hass, srv, f"Sessions/{quote(msg['sessione'])}/Playing/{msg['comando']}")
        return {"ok": True}
    await _esegui(hass, connection, msg, fn)


def _vista_emby(hass: HomeAssistant, prop: dict | None) -> dict:
    c = hass.data.get(DOMAIN, {}).get("emby_conf") or {}
    return {"indirizzo": c.get("indirizzo") or "", "chiave": bool(c.get("chiave")), "utente": c.get("utente") or "", "nome": c.get("nome") or "",
            "utenti": c.get("utenti") or [], "versione": c.get("versione") or "",
            "proposta": {"indirizzo": prop["indirizzo"]} if prop else None}


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_emby"})
@websocket_api.async_response
async def ws_jf_emby(hass: HomeAssistant, connection, msg) -> None:
    """Com'è collegato Emby (mai la chiave) e, se c'è, la proposta dalla configurazione YAML di Home Assistant."""
    await carica_emby(hass)
    connection.send_result(msg["id"], _vista_emby(hass, await proposta_ha(hass)))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/jf_emby_salva",
    vol.Optional("indirizzo"): vol.All(str, vol.Length(max=300)),
    vol.Optional("chiave"): vol.All(str, vol.Length(max=200)),
    vol.Optional("daHa"): bool,
    vol.Optional("utente"): vol.All(str, vol.Length(max=80)),
})
@websocket_api.async_response
async def ws_jf_emby_salva(hass: HomeAssistant, connection, msg) -> None:
    """Prova indirizzo e chiave e li salva. Chiave vuota = quella già salvata; daHa = quelle della configurazione YAML di Home Assistant."""
    await carica_emby(hass)
    prima = hass.data[DOMAIN].get("emby_conf") or {}
    prop = await proposta_ha(hass) if msg.get("daHa") else None
    if msg.get("daHa") and not prop:
        connection.send_error(msg["id"], "jf_manca", "nella configurazione di Home Assistant non c'è Emby")
        return
    indirizzo = _indirizzo(prop["indirizzo"] if prop else msg.get("indirizzo") or prima.get("indirizzo"))
    chiave = (prop["chiave"] if prop else (msg.get("chiave") or "").strip() or prima.get("chiave") or "")
    if not indirizzo:
        connection.send_error(msg["id"], "jf_indirizzo", "indirizzo non valido (es. http://192.168.1.20:8096)")
        return
    if not re.match(r"^[0-9A-Za-z_-]{8,128}\Z", chiave):
        connection.send_error(msg["id"], "jf_chiave", "chiave API mancante o non valida")
        return
    try:
        p = await prova_emby(hass, indirizzo, chiave)
    except JfErrore as e:
        connection.send_error(msg["id"], f"jf_{e.codice}", e.dettaglio)
        return
    ids = [u["id"] for u in p["utenti"]]
    utente = msg.get("utente") if msg.get("utente") in ids else prima.get("utente") if prima.get("utente") in ids else \
        next((u["id"] for u in p["utenti"] if u["admin"]), ids[0])
    conf = {"indirizzo": indirizzo, "chiave": chiave, "utente": utente, "nome": p["nome"], "server_id": p["server_id"],
            "versione": p["versione"], "utenti": p["utenti"], "visti": prima.get("visti") or [] if prima.get("server_id") == p["server_id"] else []}
    await Store(hass, 1, STORE_EMBY).async_save(conf)
    hass.data[DOMAIN]["emby_conf"] = conf
    connection.send_result(msg["id"], _vista_emby(hass, None))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/jf_emby_togli"})
@websocket_api.async_response
async def ws_jf_emby_togli(hass: HomeAssistant, connection, msg) -> None:
    await Store(hass, 1, STORE_EMBY).async_remove()
    hass.data.setdefault(DOMAIN, {})["emby_conf"] = None
    connection.send_result(msg["id"], {"ok": True})


def async_setup_jellyfin(hass: HomeAssistant) -> None:
    """Registra comandi e vista una volta sola (anche se l'integrazione si ricarica)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("jf_comandi"):
        return
    data["jf_comandi"] = True
    hass.http.register_view(JfImmagineView(hass))
    for c in (ws_jf_info, ws_jf_items, ws_jf_item, ws_jf_episodi, ws_jf_tv, ws_jf_sessioni, ws_jf_play, ws_jf_comando,
              ws_jf_emby, ws_jf_emby_salva, ws_jf_emby_togli):
        websocket_api.async_register_command(hass, c)
    hass.async_create_task(carica_emby(hass))


async def async_remove_jellyfin(hass: HomeAssistant) -> None:
    """Integrazione rimossa: via anche il collegamento a Emby (indirizzo e chiave)."""
    await Store(hass, 1, STORE_EMBY).async_remove()
    hass.data.get(DOMAIN, {}).pop("emby_conf", None)
