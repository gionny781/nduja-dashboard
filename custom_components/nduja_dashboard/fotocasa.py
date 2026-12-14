"""Foto della casa per il meteo della Home (0.8.32, #2).

L'amministratore carica una foto della casa o della zona: la plancia la ripassa in un <canvas> (dritta, senza EXIF né posizione,
al massimo 1600 px) e la manda qui. Sopra la foto la plancia disegna il meteo dal vivo.

  POST /api/nduja_dashboard/fotocasa            solo amministratori, solo JPG/PNG/WebP veri (si guardano i primi byte), al massimo 6 MB
  GET  /api/nduja_dashboard/fotocasa/file/<nome> per chi è collegato a Home Assistant

I file stanno in <config>/nduja_dashboard/fotocasa (fuori da /local, quindi non pubblici). Si tengono le ultime 3 foto caricate:
la scelta della plancia punta all'ultima, le due prima servono se si torna indietro da una copia di sicurezza appena fatta.
"""
from __future__ import annotations

import re
import secrets
from pathlib import Path

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN

FILE_MAX = 6 * 1024 * 1024
TIENI = 3
NOME = re.compile(r"^foto-[0-9a-f]{16}\.(jpg|png|webp)$")
TIPI = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


def _cartella(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(DOMAIN, "fotocasa"))


def _tipo(inizio: bytes) -> str | None:
    if inizio[:3] == b"\xff\xd8\xff":
        return "jpg"
    if inizio[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if inizio[:4] == b"RIFF" and inizio[8:12] == b"WEBP":
        return "webp"
    return None


def _scrivi(cartella: Path, nome: str, corpo: bytes) -> None:
    """Nell'executor: scrive la foto e tiene solo le ultime TIENI."""
    cartella.mkdir(parents=True, exist_ok=True)
    (cartella / nome).write_bytes(corpo)
    foto = sorted((f for f in cartella.iterdir() if f.is_file() and NOME.match(f.name)), key=lambda f: f.stat().st_mtime, reverse=True)
    for f in foto[TIENI:]:
        try:
            f.unlink()
        except OSError:
            pass


def _leggi(percorso: Path) -> bytes | None:
    try:
        return percorso.read_bytes() if percorso.is_file() else None
    except OSError:
        return None


class FotoCaricaView(HomeAssistantView):
    """Carica la foto della casa (solo amministratori). Corpo: i byte dell'immagine."""

    url = f"/api/{DOMAIN}/fotocasa"
    name = f"api:{DOMAIN}:fotocasa_carica"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def post(self, request: web.Request) -> web.Response:
        utente = request.get("hass_user")
        if utente is None or not utente.is_admin:
            return self.json_message("solo gli amministratori", status_code=403)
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
        nome = f"foto-{secrets.token_hex(8)}.{ext}"
        await self.hass.async_add_executor_job(_scrivi, _cartella(self.hass), nome, corpo)
        return self.json({"file": nome, "byte": len(corpo)})


class FotoFileView(HomeAssistantView):
    """La foto della casa, per chi è collegato a Home Assistant."""

    url = f"/api/{DOMAIN}/fotocasa/file/{{nome}}"
    name = f"api:{DOMAIN}:fotocasa_file"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, nome: str) -> web.Response:
        if not NOME.match(nome):
            return web.Response(status=404)
        corpo = await self.hass.async_add_executor_job(_leggi, _cartella(self.hass) / nome)
        if corpo is None:
            return web.Response(status=404)
        return web.Response(body=corpo, content_type=TIPI[nome.rsplit(".", 1)[1]],
                            headers={"Cache-Control": "private, max-age=31536000, immutable"})


def async_setup_fotocasa(hass: HomeAssistant) -> None:
    """Registra i due indirizzi (una volta sola per avvio di Home Assistant)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("fotocasa_viste"):
        return
    data["fotocasa_viste"] = True
    hass.http.register_view(FotoCaricaView(hass))
    hass.http.register_view(FotoFileView(hass))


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


async def async_remove_fotocasa(hass: HomeAssistant) -> None:
    """Integrazione rimossa: cancello le foto."""
    await hass.async_add_executor_job(_cancella_tutto, _cartella(hass))
