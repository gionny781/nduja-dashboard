"""Foto delle telecamere per «✨ Cosa vede?» (0.8.11, #17 e #1).

La plancia chiede una foto della telecamera (nduja_dashboard/cam_foto): la prendo da Home Assistant con camera.async_get_image
e la salvo nella cartella dei media di Home Assistant, in «nduja/telecamere/». All'IA la plancia manda proprio quel file
(media-source://media_source/<cartella>/nduja/telecamere/…), così l'immagine che l'IA guarda, la miniatura sotto la risposta e la foto
tenuta sono la stessa.

  nduja/telecamere/<telecamera>_<AAAAMMGG-HHMMSS>.jpg               foto tenute («💾 Tieni», oppure «tieni sempre»)
  nduja/telecamere/da_decidere/<telecamera>_<AAAAMMGG-HHMMSS>.jpg   foto su cui non si è ancora scelto

«💾 Tieni» sposta la foto da «da_decidere» a «telecamere», «🗑️ Butta» la cancella (nduja_dashboard/cam_foto_scelta).
Le foto rimaste in «da_decidere» si cancellano da sole dopo LAYOUT.telecamere.pulisciOre ore (24, 0 = mai), alla foto successiva:
così chi non sceglie non riempie la cartella, e chi le vuole tenere lo dice con un tocco.
«Tieni sempre» (LAYOUT.telecamere.dopo) e le ore le legge Home Assistant dalle scelte della plancia, non dalla richiesta.
Permessi: serve poter vedere la telecamera; buttare una foto già tenuta solo agli amministratori; una foto ogni 5 s per telecamera.
Si tocca solo questa cartella: i nomi dei file sono controllati (niente percorsi, niente «..») e il percorso finale deve stare dentro.
Se la cartella dei media non c'è o il salvataggio non riesce, la plancia torna a mandare all'IA media-source://camera/… come prima.
"""
from __future__ import annotations

import base64
import re
import time
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.util import dt as dt_util

from .const import DOMAIN

SOTTO = ("nduja", "telecamere")       # dentro la cartella dei media
DA_DECIDERE = "da_decidere"
CARTELLE = ("telecamere", DA_DECIDERE)
ESTENSIONI = {"image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp"}
NOME_FILE = re.compile(r"^[a-z0-9_]{1,120}_\d{8}-\d{6}(_\d{1,3})?\.(jpg|png|webp)\Z")   # \Z: niente «a capo» in fondo
ENTITA = vol.All(str, vol.Match(r"^camera\.[a-z0-9_]+\Z"))
ANTEPRIMA_MAX = 360 * 1024            # miniatura in base64 solo se è piccola (altrimenti la plancia usa media_source/resolve_media)
ANTEPRIMA_LARGA = 480
PAUSA_S = 5                           # una foto ogni 5 s al massimo per telecamera
PULISCI_ORE = 24                      # predefinito di LAYOUT.telecamere.pulisciOre


def scelte(hass: HomeAssistant) -> tuple[bool, int]:
    """Le scelte della plancia (layout, solo amministratori): «tieni sempre» e dopo quante ore togliere le foto non scelte."""
    c = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("telecamere") or {}
    c = c if isinstance(c, dict) else {}
    ore = c.get("pulisciOre", PULISCI_ORE)
    try:
        ore = max(0, min(24 * 365, int(ore)))
    except (TypeError, ValueError):
        ore = PULISCI_ORE
    return c.get("dopo") == "tieni", ore


def cartella_media(hass: HomeAssistant) -> tuple[str, Path] | None:
    """La cartella dei media di Home Assistant e la sua chiave per media-source («local» di solito)."""
    dirs = dict(getattr(hass.config, "media_dirs", None) or {})
    if not dirs:
        return None
    chiave = "local" if "local" in dirs else next(iter(dirs))
    return chiave, Path(dirs[chiave])


def nome_valido(nome: Any) -> bool:
    """Solo nomi fatti dalla plancia: niente barre, niente «..», niente file nascosti."""
    return isinstance(nome, str) and bool(NOME_FILE.match(nome))


def dentro(base: Path, nome: str) -> Path | None:
    """Percorso del file se sta davvero dentro «base» (anche con collegamenti simbolici), altrimenti None."""
    if not nome_valido(nome):
        return None
    p = (base / nome)
    try:
        if p.resolve(strict=False).parent != base.resolve(strict=False):
            return None
    except OSError:
        return None
    return p


def _scrivi(base: Path, provv: Path, oggetto: str, quando, ext: str, contenuto: bytes, pulisci_ore: int) -> str:
    """Nell'executor: crea la cartella, scrive il file (senza sovrascrivere) e pulisce le foto vecchie non scelte."""
    base.mkdir(parents=True, exist_ok=True)
    radice = f"{oggetto}_{quando.strftime('%Y%m%d-%H%M%S')}"
    nome = f"{radice}.{ext}"
    n = 1
    altra = provv.parent if base == provv else provv   # nomi unici in tutte e due le cartelle: «tieni» non trova mai un doppione
    while ((base / nome).exists() or (altra / nome).exists()) and n < 999:
        n += 1
        nome = f"{radice}_{n}.{ext}"
    p = dentro(base, nome)
    if p is None:
        raise HomeAssistantError("nome non valido")
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_bytes(contenuto)
    tmp.replace(p)
    if pulisci_ore > 0:
        _pulisci(provv, pulisci_ore)
    return nome


def _pulisci(cartella: Path, ore: int) -> int:
    """Cancella le foto non scelte più vecchie di «ore» (solo file con nomi della plancia, solo in quella cartella)."""
    if not cartella.is_dir():
        return 0
    limite, tolte = time.time() - ore * 3600, 0
    for f in cartella.iterdir():
        if f.is_file() and not f.is_symlink() and nome_valido(f.name):
            try:
                if f.stat().st_mtime < limite:
                    f.unlink()
                    tolte += 1
            except OSError:
                pass
    return tolte


def _dove(radice: Path, nome: str) -> str | None:
    """Nell'executor: in quale cartella sta la foto («da_decidere», «telecamere») oppure None."""
    for cartella, base in ((DA_DECIDERE, radice / DA_DECIDERE), ("telecamere", radice)):
        p = dentro(base, nome)
        if p is not None and p.is_file() and not p.is_symlink():
            return cartella
    return None


def telecamera_del_file(nome: str) -> str | None:
    """La telecamera da cui viene la foto: il nome è <oggetto>_<AAAAMMGG-HHMMSS>[_n].<ext>."""
    m = re.match(r"^([a-z0-9_]+)_\d{8}-\d{6}(_\d{1,3})?\.[a-z]+\Z", nome or "")
    return f"camera.{m.group(1)}" if m else None


def _scegli(radice: Path, nome: str, azione: str) -> str:
    """Nell'executor: «tieni» sposta da da_decidere a telecamere; «butta» cancella (da una delle due). Dice dove è finita."""
    tenute, provv = radice, radice / DA_DECIDERE
    if azione == "tieni":
        p = dentro(provv, nome)
        if p is not None and p.is_file():
            dest = dentro(tenute, nome)
            if dest is None:
                raise HomeAssistantError("nome non valido")
            tenute.mkdir(parents=True, exist_ok=True)
            p.replace(dest)
            return "telecamere"
        p = dentro(tenute, nome)
        if p is not None and p.is_file():
            return "telecamere"
        raise FileNotFoundError(nome)
    for base in (provv, tenute):
        p = dentro(base, nome)
        if p is not None and p.is_file() and not p.is_symlink():
            p.unlink()
            return "butta"
    raise FileNotFoundError(nome)


def _anteprima(immagine) -> str | None:
    """Miniatura piccola in base64 per la plancia (la stessa foto, rimpicciolita se Home Assistant sa farlo)."""
    contenuto, tipo = immagine.content, (immagine.content_type or "image/jpeg").split(";")[0].strip().lower()
    if tipo in ("image/jpeg", "image/jpg"):
        try:
            from homeassistant.components.camera.img_util import scale_jpeg_camera_image
            contenuto = scale_jpeg_camera_image(immagine, ANTEPRIMA_LARGA, ANTEPRIMA_LARGA * 3 // 4) or contenuto
        except Exception:   # noqa: BLE001 — senza TurboJPEG resta l'originale
            pass
    if len(contenuto) > ANTEPRIMA_MAX:
        return None
    return f"data:{tipo};base64,{base64.b64encode(contenuto).decode()}"


def _media_id(chiave: str, cartella: str, nome: str) -> str:
    parti = [*SOTTO] + ([DA_DECIDERE] if cartella == DA_DECIDERE else []) + [nome]
    return f"media-source://media_source/{chiave}/" + "/".join(parti)


def _puo_vedere(connection, eid: str) -> bool:
    user = connection.user
    if user is None:
        return False
    if user.is_admin:
        return True
    try:
        from homeassistant.auth.permissions.const import POLICY_READ
        return bool(user.permissions.check_entity(eid, POLICY_READ))
    except Exception:   # noqa: BLE001
        return False


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/cam_foto",
    vol.Required("entity_id"): ENTITA,
    # «tieni» e «pulisci_ore» li mandava la plancia 0.8.11 delle prime prove: accettati ma ignorati, le scelte le leggo dal layout
    vol.Optional("tieni"): bool,
    vol.Optional("pulisci_ore"): int,
})
@websocket_api.async_response
async def ws_cam_foto(hass: HomeAssistant, connection, msg) -> None:
    """Prende l'immagine di adesso della telecamera e la salva nei media: restituisce nome, indirizzo media-source e miniatura."""
    eid = msg["entity_id"]
    if hass.states.get(eid) is None:
        connection.send_error(msg["id"], "not_found", eid)
        return
    if not _puo_vedere(connection, eid):
        connection.send_error(msg["id"], "unauthorized", eid)
        return
    m = cartella_media(hass)
    if m is None:
        connection.send_error(msg["id"], "no_media", "Home Assistant non ha una cartella dei media")
        return
    chiave, media = m
    # al massimo una foto ogni PAUSA_S secondi per telecamera (la plancia ne chiede una ogni 15 s al più)
    ultime = hass.data.setdefault(DOMAIN, {}).setdefault("cam_foto_ultima", {})
    adesso = time.monotonic()
    if adesso - ultime.get(eid, -1e9) < PAUSA_S:
        connection.send_error(msg["id"], "too_soon", f"una foto ogni {PAUSA_S} s")
        return
    ultime[eid] = adesso
    tieni, pulisci_ore = scelte(hass)
    try:
        from homeassistant.components.camera import async_get_image
        immagine = await async_get_image(hass, eid, timeout=15)
    except (HomeAssistantError, Unauthorized) as err:
        connection.send_error(msg["id"], "no_image", str(err) or "immagine non disponibile")
        return
    tipo = (immagine.content_type or "image/jpeg").split(";")[0].strip().lower()
    ext = ESTENSIONI.get(tipo)
    if not ext or not immagine.content:
        connection.send_error(msg["id"], "no_image", f"tipo {tipo}")
        return
    cartella = "telecamere" if tieni else DA_DECIDERE
    provv = media.joinpath(*SOTTO, DA_DECIDERE)
    base = media.joinpath(*SOTTO) if tieni else provv
    quando = dt_util.now()
    oggetto = eid.split(".", 1)[1][:120]
    try:
        nome = await hass.async_add_executor_job(_scrivi, base, provv, oggetto, quando, ext, immagine.content, pulisci_ore)
        anteprima = await hass.async_add_executor_job(_anteprima, immagine)
    except (OSError, HomeAssistantError) as err:
        connection.send_error(msg["id"], "save_failed", str(err))
        return
    connection.send_result(msg["id"], {
        "file": nome, "cartella": cartella, "media_content_id": _media_id(chiave, cartella, nome), "mime": tipo,
        "ora": quando.isoformat(), "anteprima": anteprima, "percorso": "/".join([*SOTTO] + ([DA_DECIDERE] if cartella == DA_DECIDERE else [])),
    })


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/cam_foto_scelta",
    vol.Required("file"): vol.All(str, vol.Match(NOME_FILE.pattern)),
    vol.Required("azione"): vol.In(["tieni", "butta"]),
})
@websocket_api.async_response
async def ws_cam_foto_scelta(hass: HomeAssistant, connection, msg) -> None:
    """«💾 Tieni» o «🗑️ Butta» per una foto di «Cosa vede?» (solo dentro nduja/telecamere)."""
    m = cartella_media(hass)
    if m is None:
        connection.send_error(msg["id"], "no_media", "Home Assistant non ha una cartella dei media")
        return
    chiave, media = m
    radice = media.joinpath(*SOTTO)
    ora_sta = await hass.async_add_executor_job(_dove, radice, msg["file"])
    if ora_sta is None:
        connection.send_error(msg["id"], "not_found", msg["file"])
        return
    # permessi: serve poter vedere la telecamera da cui viene la foto (se non esiste più: solo amministratori);
    # buttare una foto già tenuta (in telecamere/) solo amministratori
    eid, admin = telecamera_del_file(msg["file"]), bool(connection.user and connection.user.is_admin)
    if not admin and (not eid or hass.states.get(eid) is None or not _puo_vedere(connection, eid)):
        connection.send_error(msg["id"], "unauthorized", msg["file"])
        return
    if msg["azione"] == "butta" and ora_sta == "telecamere" and not admin:
        connection.send_error(msg["id"], "unauthorized", "solo un amministratore butta le foto tenute")
        return
    try:
        dove = await hass.async_add_executor_job(_scegli, radice, msg["file"], msg["azione"])
    except FileNotFoundError:
        connection.send_error(msg["id"], "not_found", msg["file"])
        return
    except (OSError, HomeAssistantError) as err:
        connection.send_error(msg["id"], "failed", str(err))
        return
    connection.send_result(msg["id"], {
        "file": msg["file"], "azione": msg["azione"],
        "media_content_id": _media_id(chiave, "telecamere", msg["file"]) if dove == "telecamere" else None,
    })


def async_setup_telecamere(hass: HomeAssistant) -> None:
    """Registra i comandi una volta sola (anche se l'integrazione si ricarica)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("telecamere_comandi"):
        return
    data["telecamere_comandi"] = True
    websocket_api.async_register_command(hass, ws_cam_foto)
    websocket_api.async_register_command(hass, ws_cam_foto_scelta)
