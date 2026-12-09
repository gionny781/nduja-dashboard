"""🍳 Cucina con Mealie (0.8.21): le parti che servono a Home Assistant.

Menu, ricette e ingredienti la plancia li chiede con i servizi dell'integrazione ufficiale Mealie (mealie.get_recipes, get_recipe,
get_mealplan, set_mealplan…). Qui ci sono solo due cose che i servizi non danno:

  nduja_dashboard/mealie_info   le voci di Mealie in Home Assistant (anche per chi non è amministratore: config_entries/get lo è)
  nduja_dashboard/mealie_foto   gli indirizzi firmati delle foto di un elenco di ricette

Foto: la vista /api/nduja_dashboard/mealie_img/<entry_id>/<recipe_id>/<misura> le chiede a Mealie con l'indirizzo e il token della voce
dell'integrazione Mealie (quelli che l'utente ha già scritto) e le restituisce. Il token non arriva mai al browser, le foto passano da
Home Assistant (funzionano anche da fuori casa in https, niente contenuto misto né indirizzi della rete di casa) e restano in cache:
nell'indirizzo c'è la chiave «image» della ricetta, che Mealie cambia quando cambia la foto.
Se Mealie non risponde o la ricetta non ha foto: 404, e la plancia disegna l'icona del piatto.
"""
from __future__ import annotations

import asyncio
import re
from urllib.parse import quote, urlencode

import aiohttp
import voluptuous as vol
from aiohttp import web
from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import DOMAIN
from .jellyfin import _firma

MEALIE = "mealie"
IMG_URL = f"/api/{DOMAIN}/mealie_img"
ENTRY = re.compile(r"^[0-9A-Za-z_-]{6,64}\Z")
RICETTA = re.compile(r"^[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}\Z")
CHIAVE = re.compile(r"^[0-9A-Za-z_-]{1,40}\Z")
# Mealie salva tre misure di ogni foto: «min» per le griglie, «orig» per la scheda della ricetta
MISURE = {"min": "min-original.webp", "orig": "original.webp"}
TIMEOUT = 15
IMG_MAX = 8 * 1024 * 1024
IMG_VERSIONE = 1
FOTO_MAX = 200


def _voci(hass: HomeAssistant) -> list:
    return list(hass.config_entries.async_entries(MEALIE))


def _voce(hass: HomeAssistant, entry_id: str):
    for e in _voci(hass):
        if e.entry_id == entry_id:
            return e
    return None


def _indirizzo(entry) -> str | None:
    """L'indirizzo di Mealie scritto nell'integrazione; quello trovato dall'app di Home Assistant può arrivare senza «http://»."""
    host = str(entry.data.get("host") or "").strip().rstrip("/")
    if host and not re.match(r"^[a-z][a-z0-9+.-]*://", host, re.I):
        host = "http://" + host
    return host if re.match(r"^https?://[^/\s]", host, re.I) else None


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/mealie_info"})
@websocket_api.async_response
async def ws_mealie_info(hass: HomeAssistant, connection, msg) -> None:
    """Le voci di Mealie: id, nome e se è caricata. Niente indirizzi né token."""
    connection.send_result(msg["id"], {"voci": [
        {"entry_id": e.entry_id, "titolo": e.title, "caricata": e.state is ConfigEntryState.LOADED} for e in _voci(hass)]})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/mealie_foto",
    vol.Required("entry_id"): vol.All(str, vol.Match(ENTRY.pattern)),
    vol.Required("ricette"): vol.All([vol.All([str], vol.Length(min=1, max=2))], vol.Length(max=FOTO_MAX)),
    vol.Optional("misura", default="min"): vol.In(list(MISURE)),
})
@websocket_api.async_response
async def ws_mealie_foto(hass: HomeAssistant, connection, msg) -> None:
    """Indirizzi firmati per le foto: ricette = [[recipe_id, chiave image], …] → {recipe_id: indirizzo}.
    Le ricette senza «image» non hanno foto: niente indirizzo (la plancia disegna l'icona)."""
    e = _voce(hass, msg["entry_id"])
    if e is None:
        connection.send_error(msg["id"], "not_found", "Mealie non c'è")
        return
    out: dict[str, str] = {}
    for x in msg["ricette"]:
        rid, chiave = x[0], (x[1] if len(x) > 1 else "")
        if not RICETTA.match(rid) or not chiave or not CHIAVE.match(chiave):
            continue
        q = urlencode({"k": chiave, "v": IMG_VERSIONE})
        out[rid] = _firma(hass, connection, f"{IMG_URL}/{e.entry_id}/{rid}/{msg['misura']}?{q}")
    connection.send_result(msg["id"], {"foto": out})


class MealieFotoView(HomeAssistantView):
    """La foto di una ricetta di Mealie attraverso Home Assistant, con l'accesso di Home Assistant (indirizzo firmato)."""

    url = IMG_URL + "/{entry_id}/{recipe_id}/{misura}"
    name = f"api:{DOMAIN}:mealie_img"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, entry_id: str, recipe_id: str, misura: str) -> web.StreamResponse:
        if not ENTRY.match(entry_id) or not RICETTA.match(recipe_id) or misura not in MISURE:
            return web.Response(status=404)
        chiave = request.query.get("k", "")
        if chiave and not CHIAVE.match(chiave):
            return web.Response(status=400)
        e = _voce(self.hass, entry_id)
        base = _indirizzo(e) if e is not None else None
        if not base:
            return web.Response(status=404)
        url = f"{base}/api/media/recipes/{quote(recipe_id)}/images/{MISURE[misura]}"
        if chiave:
            url += "?" + urlencode({"rnd": chiave})
        token = str(e.data.get("api_token") or "")
        intestazioni = {"Authorization": f"Bearer {token}"} if token else {}
        sess = async_get_clientsession(self.hass, verify_ssl=bool(e.data.get("verify_ssl", True)))
        try:
            async with sess.get(url, headers=intestazioni, timeout=aiohttp.ClientTimeout(total=TIMEOUT)) as r:
                if r.status != 200:
                    return web.Response(status=404 if r.status in (400, 401, 403, 404) else 502)
                tipo = (r.headers.get("Content-Type") or "image/webp").split(";")[0].strip()
                if not tipo.startswith("image/"):
                    return web.Response(status=502)
                parti, tot = [], 0
                async for pezzo in r.content.iter_chunked(64 * 1024):
                    tot += len(pezzo)
                    if tot > IMG_MAX:
                        return web.Response(status=502)
                    parti.append(pezzo)
                corpo = b"".join(parti)
                attesi = r.headers.get("Content-Length")
                if not corpo or (attesi and attesi.isdigit() and int(attesi) != len(corpo)):
                    return web.Response(status=502)   # arrivata a metà: niente cache di una foto rotta
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError):
            return web.Response(status=504)
        # con la chiave la foto non cambia mai (Mealie la cambia con la foto): cache lunga; senza, un'ora
        return web.Response(body=corpo, content_type=tipo,
                            headers={"Cache-Control": "private, max-age=2592000, immutable" if chiave else "private, max-age=3600"})


def async_setup_mealie(hass: HomeAssistant) -> None:
    """Registra comandi e vista una volta sola (anche se l'integrazione si ricarica)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("mealie_comandi"):
        return
    data["mealie_comandi"] = True
    hass.http.register_view(MealieFotoView(hass))
    for c in (ws_mealie_info, ws_mealie_foto):
        websocket_api.async_register_command(hass, c)
