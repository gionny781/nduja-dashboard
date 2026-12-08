"""🧪 Casa 3D (Laboratorio, dalla 0.8.17): il disegno della casa e la planimetria caricata.

È una funzione in prova, nascosta: la plancia la mostra solo a chi accende il Laboratorio (LAYOUT.lab.casa3d).
Qui ci sono solo i dati, che non stanno dentro le scelte della plancia perché possono diventare grandi.

Store «nduja_dashboard.casa3d» (in .storage, quindi anche nei backup di Home Assistant): {"rev": 3, "dati": {...}}.
  - casa3d_get: qualsiasi utente (la casa disegnata, un giorno, la vedranno tutti); casa3d_set: solo amministratori.
    Con «rev» il salvataggio riesce solo se nessuno l'ha cambiata nel frattempo («conflict» altrimenti).
  - casa3d_subscribe: avvisa le plance aperte quando il disegno cambia (anche chi non è amministratore).

Planimetrie: file in /config/nduja_dashboard/casa3d/ (anche loro nei backup), NON in /config/www: la pianta di casa non deve
essere raggiungibile da internet senza accesso. Si caricano e si leggono solo attraverso Home Assistant, con l'accesso:
  POST /api/nduja_dashboard/casa3d/planimetria      solo amministratori, solo JPG/PNG/WebP veri (si guardano i primi byte), al massimo 10 MB
  GET  /api/nduja_dashboard/casa3d/file/<nome>      qualsiasi utente collegato
La plancia ricodifica l'immagine prima di mandarla (raddrizzata secondo l'EXIF, senza i dati della foto come la posizione GPS).
Le planimetrie non più usate dal disegno salvato si cancellano da sole dopo un giorno (così «Annulla» fa in tempo a rimetterle).
Dalla 0.8.20 restano anche quelle usate da una copia di sicurezza (copie.py: il disegno ora è nelle copie e ripristinandolo torna
la sua planimetria).

✨ Bozza con l'IA (0.8.20): casa3d_ia (solo amministratori) manda la planimetria all'IA di Home Assistant (ai_task.generate_data con
l'immagine allegata) e restituisce la risposta. ai_task accetta solo allegati che stanno nella cartella dei media: l'immagine resta lì
il tempo della domanda (media/nduja/casa3d_ia/) e poi si cancella, anche se l'IA sbaglia o non risponde.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import re
import secrets
import time
from pathlib import Path
from typing import Any

import voluptuous as vol
from aiohttp import web
from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORE_CASA3D = f"{DOMAIN}.casa3d"
EVENT_CASA3D = f"{DOMAIN}_casa3d_updated"
DATI_MAX = 1024 * 1024            # il disegno: stanze, muri, porte… (1 MB bastano per molte case)
FILE_MAX = 10 * 1024 * 1024       # una planimetria
TIENI_ORFANI = 24 * 3600          # planimetrie non più usate: si tengono un giorno (per «Annulla»)
URL_CARICA = f"/api/{DOMAIN}/casa3d/planimetria"
URL_FILE = f"/api/{DOMAIN}/casa3d/file"
NOME = re.compile(r"^[a-z0-9_-]{1,40}-[0-9a-f]{16}\.(jpg|png|webp)$")
PIANO = re.compile(r"^[a-z0-9_]{1,40}$")
TIPI = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}
IA_MAX = 6 * 1024 * 1024          # l'immagine per l'IA (la plancia la rimpicciolisce prima: di solito 200-600 kB)
IA_TEMPO = 120                    # secondi al massimo per la risposta dell'IA
IA_SOTTO = ("nduja", "casa3d_ia")  # dove sta l'immagine, nei media, durante la domanda


def _cartella(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(DOMAIN, "casa3d"))


def _tipo(inizio: bytes) -> str | None:
    """Il tipo vero dai primi byte (non dal nome né da quello che dice il browser)."""
    if inizio[:3] == b"\xff\xd8\xff":
        return "jpg"
    if inizio[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if inizio[:4] == b"RIFF" and inizio[8:12] == b"WEBP":
        return "webp"
    return None


def usati(dati: Any) -> set[str]:
    """I file delle planimetrie usati da un disegno."""
    out = set()
    if not isinstance(dati, dict):
        return out
    for p in (dati.get("piani") or {}).values():
        f = ((p or {}).get("img") or {}).get("file") if isinstance(p, dict) else None
        if isinstance(f, str):
            out.add(f)
    return out


_usati = usati


async def _usati_tutti(hass: HomeAssistant) -> set[str]:
    """Le planimetrie del disegno salvato e quelle delle copie di sicurezza (che possono rimetterle)."""
    out = usati(_dati(hass)["dati"])
    copie = hass.data.get(DOMAIN, {}).get("copie")
    if copie is not None:
        try:
            out |= await copie.async_file_casa3d()
        except Exception:  # noqa: BLE001 - nel dubbio non cancello niente di più, ma il caricamento deve andare avanti
            _LOGGER.exception("'Nduja: planimetrie delle copie non lette")
    return out


def _scrivi(cartella: Path, nome: str, corpo: bytes, usati: set[str]) -> None:
    """Nell'executor: scrive la planimetria e cancella quelle vecchie che il disegno non usa più."""
    cartella.mkdir(parents=True, exist_ok=True)
    (cartella / nome).write_bytes(corpo)
    adesso = time.time()
    for f in cartella.iterdir():
        if f.is_file() and f.name != nome and f.name not in usati and NOME.match(f.name):
            try:
                if adesso - f.stat().st_mtime > TIENI_ORFANI:
                    f.unlink()
            except OSError:
                pass


def _leggi(percorso: Path) -> bytes | None:
    try:
        return percorso.read_bytes() if percorso.is_file() else None
    except OSError:
        return None


def _cancella_tutto(cartella: Path) -> None:
    if not cartella.is_dir():
        return
    for f in cartella.iterdir():
        if f.is_file() and NOME.match(f.name):
            try:
                f.unlink()
            except OSError:
                pass
    try:
        cartella.rmdir()
    except OSError:
        pass


class CaricaView(HomeAssistantView):
    """Carica una planimetria (solo amministratori). Corpo: i byte dell'immagine; ?piano=<id> per il nome del file."""

    url = URL_CARICA
    name = f"api:{DOMAIN}:casa3d_carica"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def post(self, request: web.Request) -> web.Response:
        utente = request.get("hass_user")
        if utente is None or not utente.is_admin:
            return self.json_message("solo gli amministratori", status_code=403)
        piano = request.query.get("piano", "casa")
        if not PIANO.match(piano):
            piano = "casa"
        if request.content_length is not None and request.content_length > FILE_MAX:
            return self.json_message("troppo grande", status_code=413)
        parti, tot = [], 0
        async for pezzo in request.content.iter_chunked(64 * 1024):
            tot += len(pezzo)
            if tot > FILE_MAX:
                return self.json_message("troppo grande", status_code=413)
            parti.append(pezzo)
        corpo = b"".join(parti)
        ext = _tipo(corpo[:16])
        if not ext:
            return self.json_message("solo immagini JPG, PNG o WebP", status_code=415)
        nome = f"{piano.replace('_', '-')}-{secrets.token_hex(8)}.{ext}"
        await self.hass.async_add_executor_job(_scrivi, _cartella(self.hass), nome, corpo, await _usati_tutti(self.hass))
        return self.json({"file": nome, "byte": len(corpo)})


class FileView(HomeAssistantView):
    """Una planimetria caricata, per chi è collegato a Home Assistant."""

    url = URL_FILE + "/{nome}"
    name = f"api:{DOMAIN}:casa3d_file"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, nome: str) -> web.Response:
        if not NOME.match(nome):
            return web.Response(status=404)
        corpo = await self.hass.async_add_executor_job(_leggi, _cartella(self.hass) / nome)
        if corpo is None:
            return web.Response(status=404)
        # il nome cambia a ogni caricamento: il file non cambia mai, il browser può tenerlo
        return web.Response(body=corpo, content_type=TIPI[nome.rsplit(".", 1)[1]],
                            headers={"Cache-Control": "private, max-age=31536000, immutable"})


def _dati(hass: HomeAssistant) -> dict[str, Any]:
    d = hass.data.get(DOMAIN, {}).get("casa3d") or {}
    return {"rev": d.get("rev", 0), "dati": d.get("dati", {})}


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/casa3d_get"})
@callback
def ws_casa3d_get(hass: HomeAssistant, connection, msg) -> None:
    """Il disegno della casa, per qualsiasi utente."""
    connection.send_result(msg["id"], _dati(hass))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/casa3d_set",
    vol.Required("dati"): dict,
    vol.Optional("rev"): vol.All(int, vol.Range(min=0)),
})
@websocket_api.async_response
async def ws_casa3d_set(hass: HomeAssistant, connection, msg) -> None:
    """Salva tutto il disegno (solo amministratori). Con «rev» solo se nessuno l'ha cambiato nel frattempo."""
    data = hass.data.get(DOMAIN, {})
    store = data.get("casa3d_store")
    if store is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja Dashboard non è configurata")
        return
    prima = _dati(hass)
    if "rev" in msg and msg["rev"] != prima["rev"]:
        connection.send_error(msg["id"], "conflict", f"rev {prima['rev']}")
        return
    try:
        peso = len(json.dumps(msg["dati"], ensure_ascii=False, separators=(",", ":")).encode())
    except (TypeError, ValueError):
        connection.send_error(msg["id"], "invalid_format", "dati non validi")
        return
    if peso > DATI_MAX:
        connection.send_error(msg["id"], "too_big", f"{peso} > {DATI_MAX} byte")
        return
    rev = prima["rev"] + 1
    data["casa3d"] = {"rev": rev, "dati": msg["dati"]}   # in memoria subito: il controllo di rev resta valido
    await store.async_save(data["casa3d"])
    hass.bus.async_fire(EVENT_CASA3D, {"rev": rev, "user_id": connection.user.id})
    connection.send_result(msg["id"], {"rev": rev})


async def async_rimetti(hass: HomeAssistant, dati: dict[str, Any], user_id: str | None) -> bool:
    """Rimette il disegno di una copia di sicurezza (copie.py). False se era già uguale."""
    data = hass.data.get(DOMAIN, {})
    store = data.get("casa3d_store")
    if store is None:
        return False
    prima = _dati(hass)
    if prima["dati"] == dati:
        return False
    rev = prima["rev"] + 1
    data["casa3d"] = {"rev": rev, "dati": dati}
    await store.async_save(data["casa3d"])
    hass.bus.async_fire(EVENT_CASA3D, {"rev": rev, "user_id": user_id})
    return True


def disegno(hass: HomeAssistant) -> dict[str, Any]:
    """Il disegno salvato (per le copie di sicurezza)."""
    return _dati(hass)["dati"]


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/casa3d_subscribe"})
@callback
def ws_casa3d_subscribe(hass: HomeAssistant, connection, msg) -> None:
    """Avvisa quando il disegno cambia (Home Assistant non lascia ascoltare eventi qualsiasi a chi non è amministratore)."""

    @callback
    def inoltra(event) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], dict(event.data)))

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(EVENT_CASA3D, inoltra)
    connection.send_result(msg["id"])


def _scrivi_ia(cartella: Path, nome: str, corpo: bytes) -> Path:
    cartella.mkdir(parents=True, exist_ok=True)
    adesso = time.time()
    for f in cartella.iterdir():   # avanzi di domande interrotte (Home Assistant riavviato a metà)
        try:
            if f.is_file() and adesso - f.stat().st_mtime > 3600:
                f.unlink()
        except OSError:
            pass
    p = cartella / nome
    p.write_bytes(corpo)
    return p


def _togli(p: Path) -> None:
    try:
        p.unlink()
    except OSError:
        pass


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/casa3d_ia",
    vol.Required("entity_id"): vol.All(str, vol.Match(r"^ai_task\.[a-z0-9_]+$")),
    vol.Required("istruzioni"): vol.All(str, vol.Length(min=10, max=12000)),
    vol.Required("immagine"): vol.All(str, vol.Length(max=IA_MAX * 4 // 3 + 8)),
})
@websocket_api.async_response
async def ws_casa3d_ia(hass: HomeAssistant, connection, msg) -> None:
    """La planimetria all'IA (ai_task con l'immagine allegata): restituisce {"data": la risposta}."""
    from .telecamere import cartella_media

    eid = msg["entity_id"]
    if hass.states.get(eid) is None:
        connection.send_error(msg["id"], "not_found", eid)
        return
    try:
        corpo = base64.b64decode(msg["immagine"], validate=True)
    except (binascii.Error, ValueError):
        connection.send_error(msg["id"], "invalid_format", "immagine non valida")
        return
    ext = _tipo(corpo[:16])
    if ext not in ("jpg", "png") or len(corpo) > IA_MAX:
        connection.send_error(msg["id"], "invalid_format", "serve un'immagine JPG o PNG (al massimo 6 MB)")
        return
    m = cartella_media(hass)
    if m is None:
        connection.send_error(msg["id"], "no_media", "Home Assistant non ha una cartella dei media")
        return
    chiave, media = m
    nome = f"pianta-{secrets.token_hex(8)}.{ext}"
    try:
        percorso = await hass.async_add_executor_job(_scrivi_ia, media.joinpath(*IA_SOTTO), nome, corpo)
    except OSError as err:
        connection.send_error(msg["id"], "save_failed", str(err))
        return
    errore = None
    try:
        r = await asyncio.wait_for(hass.services.async_call("ai_task", "generate_data", {
            "task_name": "'Nduja · Casa 3D", "instructions": msg["istruzioni"], "entity_id": eid,
            "attachments": [{"media_content_id": f"media-source://media_source/{chiave}/" + "/".join([*IA_SOTTO, nome]), "media_content_type": TIPI[ext]}],
        }, blocking=True, return_response=True), IA_TEMPO)
    except asyncio.TimeoutError:
        errore = ("timeout", f"l'IA non ha risposto in {IA_TEMPO} s")
    except (HomeAssistantError, vol.Invalid) as err:
        errore = ("ia", str(err) or type(err).__name__)
    finally:
        await hass.async_add_executor_job(_togli, percorso)   # prima di rispondere: l'immagine non resta nei media
    if errore:
        connection.send_error(msg["id"], *errore)
        return
    connection.send_result(msg["id"], {"data": (r or {}).get("data")})


async def async_setup_casa3d(hass: HomeAssistant) -> None:
    """Carica il disegno e registra comandi e indirizzi una volta sola (anche se l'integrazione si ricarica)."""
    data = hass.data.setdefault(DOMAIN, {})
    if "casa3d_store" not in data:
        data["casa3d_store"] = Store(hass, 1, STORE_CASA3D)
        data["casa3d"] = await data["casa3d_store"].async_load() or {}
    if data.get("casa3d_comandi"):
        return
    data["casa3d_comandi"] = True
    hass.http.register_view(CaricaView(hass))
    hass.http.register_view(FileView(hass))
    for c in (ws_casa3d_get, ws_casa3d_set, ws_casa3d_subscribe, ws_casa3d_ia):
        websocket_api.async_register_command(hass, c)


async def async_remove_casa3d(hass: HomeAssistant) -> None:
    """Integrazione rimossa: via il disegno e le planimetrie (come le altre scelte della plancia)."""
    data = hass.data.get(DOMAIN, {})
    await Store(hass, 1, STORE_CASA3D).async_remove()
    data.pop("casa3d_store", None)
    data.pop("casa3d", None)
    await hass.async_add_executor_job(_cancella_tutto, _cartella(hass))
