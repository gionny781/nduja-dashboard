"""🚨 Movimento con l'allarme «fuori casa» (0.8.31, #1 e #25): foto, descrizione dell'IA, «Tieni» o «Butta».

Servizio «nduja_dashboard.foto_movimento» (sensore = il sensore di movimento che è scattato, camera = la telecamera della stessa stanza o
quella scelta nella plancia, facoltativa):
  1. una foto ogni LAYOUT.movimento.pausa minuti per sensore (2 se non si sceglie, 0 = ogni volta): se è troppo presto risponde «presto»
     e l'automazione non manda niente, così il telefono non si riempie;
  2. con la telecamera prende l'immagine di adesso e la salva nei media, in «nduja/movimento/» (foto non ancora scelte);
  3. con un'IA di Home Assistant che accetta immagini (ai_task, la stessa del garage e di «✨ Cosa vede?») chiede di descriverla;
  4. segna la foto nei dati della casa (sezione «movimento»: la Home la mostra finché non la guardate) e risponde con quello che serve
     alla notifica: immagine, descrizione, id per i tasti «Tieni» e «Butta».
Senza IA: foto senza descrizione. Senza telecamera: solo la riga (e la notifica di testo).

Servizio «nduja_dashboard.scelta_movimento» (id, azione): «tieni» sposta la foto tra quelle tenute («nduja/telecamere/», con quelle di
«Cosa vede?»), «butta» la cancella del tutto, «vista» la segna come guardata (senza id: tutte). Lo usano i tasti della notifica
(l'automazione «'Nduja · movimento» ascolta mobile_app_notification_action) e la plancia.

Sezione «movimento» = { "foto": [ { id, file, dove: "nuove" | "tenute" | "", media, mime, sensore, camera, quando, descrizione, errore, vista } ] }
dalla più nuova; al massimo MAX_VOCI: le foto non scelte che escono dall'elenco si cancellano (quelle tenute restano nei media).
Si tocca solo «nduja/movimento/» e, per «tieni», «nduja/telecamere/»: nomi di file controllati come in telecamere.py.
"""
from __future__ import annotations

import asyncio
import copy
import re
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .garage import _ia, _testo
from .telecamere import ESTENSIONI, NOME_FILE, SOTTO as SOTTO_TENUTE, _scrivi, cartella_media, dentro

SEZ = "movimento"
SERVIZIO = "foto_movimento"
SCELTA = "scelta_movimento"
SOTTO = ("nduja", "movimento")
MAX_VOCI = 30
PAUSA_MIN = 2            # predefinito di LAYOUT.movimento.pausa (minuti)
TEMPO_IA_S = 60
MAX_DESCRIZIONE = 400
SENSORE = vol.All(str, vol.Match(r"^(binary_sensor|event)\.[a-z0-9_]+\Z"))
CAMERA = vol.Any("", None, vol.All(str, vol.Match(r"^camera\.[a-z0-9_]+\Z")))
ID_TESTO = re.compile(r"^t\d{10,14}\Z")   # voce senza foto (niente telecamera)
ID = vol.All(str, vol.Any(vol.Match(NOME_FILE.pattern), vol.Match(ID_TESTO.pattern)))

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]

DOMANDA = {
    "it": "Sei la telecamera di sicurezza di una casa vuota: è scattato un sensore di movimento. Guarda l'immagine allegata e descrivi in italiano, "
          "in una o due frasi brevi e semplici, cosa si vede: persone, animali, veicoli, porte o finestre aperte, qualsiasi cosa insolita. "
          "Se non c'è nessuno, dillo. Non inventare: se l'immagine è buia o poco chiara, dillo. Non dire chi sono le persone. Niente elenchi né markdown.",
    "en": "You are the security camera of an empty home: a motion sensor has triggered. Look at the attached image and describe in English, "
          "in one or two short, simple sentences, what can be seen: people, animals, vehicles, open doors or windows, anything unusual. "
          "If there is nobody, say so. Don't make things up: if the image is dark or unclear, say so. Don't say who the people are. No lists or markdown.",
}


def scelte(hass: HomeAssistant) -> dict[str, Any]:
    c = (hass.data.get(DOMAIN, {}).get("layout") or {}).get("movimento") or {}
    return c if isinstance(c, dict) else {}


def pausa_s(c: dict[str, Any]) -> int:
    """Secondi tra due foto dello stesso sensore (0…60 minuti)."""
    v = c.get("pausa", PAUSA_MIN)
    try:
        return max(0, min(60, int(v))) * 60
    except (TypeError, ValueError):
        return PAUSA_MIN * 60


def _sposta(movimento: Path, tenute: Path, nome: str) -> None:
    """Nell'executor: «tieni», da nduja/movimento a nduja/telecamere (stesso nome: i nomi sono unici in tutte e due)."""
    p, dest = dentro(movimento, nome), dentro(tenute, nome)
    if p is None or dest is None:
        raise HomeAssistantError("nome non valido")
    if not p.is_file() or p.is_symlink():
        if dest.is_file():
            return   # già tenuta
        raise FileNotFoundError(nome)
    tenute.mkdir(parents=True, exist_ok=True)
    p.replace(dest)


def _cancella(cartelle: tuple[Path, ...], nome: str) -> bool:
    """Nell'executor: cancella la foto dalla prima cartella in cui c'è."""
    for base in cartelle:
        p = dentro(base, nome)
        if p is not None and p.is_file() and not p.is_symlink():
            p.unlink()
            return True
    return False


def _media_id(chiave: str, parti: tuple[str, ...], nome: str) -> str:
    return f"media-source://media_source/{chiave}/" + "/".join([*parti, nome])


def _per_notifica(chiave: str, nome: str) -> str:
    """Indirizzo che l'app Companion sa aprire (con l'accesso dell'utente): solo per la cartella «local»."""
    return "/media/local/" + "/".join([*SOTTO, nome]) if chiave == "local" else ""


@callback
def async_setup_movimento(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
    """Registra i due servizi (una volta sola)."""
    if hass.services.has_service(DOMAIN, SERVIZIO):
        return
    blocco = asyncio.Lock()

    async def salva(fn: Callable[[list[dict[str, Any]]], list[dict[str, Any]]]) -> list[dict[str, Any]]:
        """Cambia l'elenco delle foto e restituisce le voci uscite (per cancellare i file non scelti)."""
        async with blocco:
            dati = copy.deepcopy(leggi(hass, SEZ)["dati"])
            prima = [v for v in (dati.get("foto") or []) if isinstance(v, dict) and v.get("id")]
            dopo = fn(copy.deepcopy(prima))
            fuori = dopo[MAX_VOCI:]
            dopo = dopo[:MAX_VOCI]
            await scrivi(hass, SEZ, {**dati, "foto": dopo})
            return fuori

    async def foto(call: ServiceCall) -> ServiceResponse:
        if "casa" not in hass.data.get(DOMAIN, {}):
            raise HomeAssistantError("'Nduja Dashboard non è pronta")
        sensore = call.data["sensore"]
        camera = call.data.get("camera") or None
        if camera and hass.states.get(camera) is None:
            camera = None   # telecamera tolta da Home Assistant: resta la notifica di testo
        c = scelte(hass)
        ultime = hass.data[DOMAIN].setdefault("mov_ultimo", {})
        adesso = time.monotonic()
        if adesso - ultime.get(sensore, -1e9) < pausa_s(c):
            return {"presto": True, "id": "", "immagine": "", "descrizione": "", "errore": ""}
        ultime[sensore] = adesso
        quando = dt_util.now()
        lingua = "it" if str(hass.config.language or "").lower().startswith("it") else "en"
        voce: dict[str, Any] = {"id": f"t{int(time.time() * 1000)}", "file": "", "dove": "", "media": "", "mime": "", "sensore": sensore,
                                "camera": camera or "", "quando": quando.replace(microsecond=0).isoformat(), "descrizione": "", "errore": "", "vista": False}
        immagine = ""
        allegato = None
        if camera:
            m = cartella_media(hass)
            try:
                from homeassistant.components.camera import async_get_image
                img = await async_get_image(hass, camera, timeout=15)
                tipo = (img.content_type or "image/jpeg").split(";")[0].strip().lower()
                ext = ESTENSIONI.get(tipo)
                if m is not None and ext and img.content:
                    chiave, media = m
                    base, tenute = media.joinpath(*SOTTO), media.joinpath(*SOTTO_TENUTE)
                    nome = await hass.async_add_executor_job(_scrivi, base, tenute, camera.split(".", 1)[1][:120], quando, ext, img.content, 0)
                    mid = _media_id(chiave, SOTTO, nome)
                    voce.update({"id": nome, "file": nome, "dove": "nuove", "media": mid, "mime": tipo})
                    immagine = _per_notifica(chiave, nome) or f"/api/camera_proxy/{camera}"
                    allegato = {"media_content_id": mid, "media_content_type": tipo}
                else:
                    # niente cartella dei media: la notifica mostra l'immagine di adesso della telecamera e l'IA guarda quella
                    immagine = f"/api/camera_proxy/{camera}"
                    allegato = {"media_content_id": f"media-source://camera/{camera}", "media_content_type": "image/jpeg"}
            except (HomeAssistantError, OSError) as err:
                voce["errore"] = (f"la telecamera {camera} non dà l'immagine: {err}")[:200]
        ia = _ia(hass, c.get("ia"))
        if allegato and ia and c.get("noIA") is not True:
            try:
                r = await asyncio.wait_for(hass.services.async_call(
                    "ai_task", "generate_data",
                    {"task_name": "'Nduja · movimento", "instructions": DOMANDA[lingua], "entity_id": ia, "attachments": [allegato]},
                    blocking=True, return_response=True), TEMPO_IA_S)
                voce["descrizione"] = re.sub(r"\s+", " ", re.sub(r"[*_`#]+", "", _testo(r))).strip()[:MAX_DESCRIZIONE]   # niente **grassetto** nella notifica
            except TimeoutError:
                voce["errore"] = "l'IA non ha risposto in tempo"
            except (HomeAssistantError, vol.Invalid) as err:
                voce["errore"] = (str(err) or err.__class__.__name__)[:200]
        fuori = await salva(lambda L: [voce, *L])
        await _pulisci(fuori)
        return {"presto": False, "id": voce["id"], "foto": bool(voce["file"]), "immagine": immagine, "descrizione": voce["descrizione"],
                "errore": voce["errore"], "camera": voce["camera"], "sensore": sensore, "quando": voce["quando"]}

    async def _pulisci(fuori: list[dict[str, Any]]) -> None:
        """Le foto non scelte uscite dall'elenco si cancellano (quelle tenute restano)."""
        m = cartella_media(hass)
        if m is None:
            return
        base = m[1].joinpath(*SOTTO)
        for v in fuori:
            if v.get("dove") == "nuove" and v.get("file"):
                try:
                    await hass.async_add_executor_job(_cancella, (base,), v["file"])
                except OSError:
                    pass

    async def scelta(call: ServiceCall) -> ServiceResponse:
        if "casa" not in hass.data.get(DOMAIN, {}):
            raise HomeAssistantError("'Nduja Dashboard non è pronta")
        azione, vid = call.data["azione"], call.data.get("id")
        admin = True
        if call.context.user_id:   # dalla plancia: chi non è amministratore non butta le foto già tenute
            user = await hass.auth.async_get_user(call.context.user_id)
            admin = bool(user and user.is_admin)
        if azione == "vista" and not vid:
            await salva(lambda L: [{**v, "vista": True} for v in L])
            return {"ok": True}
        if not vid:
            raise ServiceValidationError("manca l'id della foto")
        voce = next((v for v in (leggi(hass, SEZ)["dati"].get("foto") or []) if isinstance(v, dict) and v.get("id") == vid), None)
        if voce is None:
            raise ServiceValidationError(f"foto {vid} non trovata (forse già buttata)")
        m = cartella_media(hass)
        nome = voce.get("file") or ""
        if azione == "tieni":
            if not nome:
                raise ServiceValidationError("questa voce non ha una foto")
            if m is None:
                raise HomeAssistantError("Home Assistant non ha una cartella dei media")
            chiave, media = m
            try:
                await hass.async_add_executor_job(_sposta, media.joinpath(*SOTTO), media.joinpath(*SOTTO_TENUTE), nome)
            except FileNotFoundError as err:
                raise ServiceValidationError(f"foto {nome} non trovata") from err
            mid = _media_id(chiave, SOTTO_TENUTE, nome)
            await salva(lambda L: [{**v, "dove": "tenute", "media": mid, "vista": True} if v.get("id") == vid else v for v in L])
            return {"ok": True, "media": mid}
        if azione == "butta":
            if voce.get("dove") == "tenute" and not admin:
                raise Unauthorized()
            if nome and m is not None:
                media = m[1]
                await hass.async_add_executor_job(_cancella, (media.joinpath(*SOTTO), media.joinpath(*SOTTO_TENUTE)), nome)
            await salva(lambda L: [v for v in L if v.get("id") != vid])
            return {"ok": True}
        await salva(lambda L: [{**v, "vista": True} if v.get("id") == vid else v for v in L])
        return {"ok": True}

    hass.services.async_register(
        DOMAIN, SERVIZIO, foto,
        schema=vol.Schema({vol.Required("sensore"): SENSORE, vol.Optional("camera"): CAMERA}),
        supports_response=SupportsResponse.OPTIONAL,
    )
    hass.services.async_register(
        DOMAIN, SCELTA, scelta,
        schema=vol.Schema({vol.Optional("id"): vol.Any(None, "", ID), vol.Required("azione"): vol.In(["tieni", "butta", "vista"])}),
        supports_response=SupportsResponse.OPTIONAL,
    )


@callback
def async_remove_movimento(hass: HomeAssistant) -> None:
    """Integrazione rimossa: tolgo i servizi."""
    for s in (SERVIZIO, SCELTA):
        if hass.services.has_service(DOMAIN, s):
            hass.services.async_remove(DOMAIN, s)
