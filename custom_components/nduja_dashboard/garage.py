"""🅿 Garage controllato con la telecamera (0.8.23): la parte che lavora in Home Assistant, anche a plancia chiusa.

Servizio «nduja_dashboard.controlla_garage» (porta = entity_id della porta del garage):
  1. legge le scelte della plancia (LAYOUT.garage[porta]: telecamera, domanda, IA) e il sensore aperto/chiuso degli Accessi
     (LAYOUT.accessi.voci[porta].sensore);
  2. prende l'immagine di adesso della telecamera e la salva nei media («nduja/garage/<porta>.jpg», sempre la stessa: tiene solo l'ultima);
  3. la manda all'IA (ai_task.generate_data con l'immagine allegata) con la domanda scelta;
  4. capisce dalla risposta se la porta è «aperta» o «chiusa» (altrimenti «incerta») e la confronta con il sensore;
  5. salva l'esito nei dati della casa (sezione «garage»: tutte le plance lo vedono subito) e lo restituisce.
L'automazione «'Nduja · garage · …» creata dalla plancia chiama il servizio agli orari scelti e dopo ogni apertura o chiusura,
e se la risposta dice «avvisa» manda la notifica ai telefoni scelti. La plancia lo chiama con «Ricontrolla adesso».

Sezione «garage» = { porta: { quando, esito, sensore, accordo, risposta, foto, mime, ia, camera, errore, avvisato } }
  esito: "aperta" | "chiusa" | "incerta"; sensore: "aperta" | "chiusa" | "muove" | "non_so";
  accordo: true | false | null (null = non si può dire: risposta incerta, porta in movimento o stato non noto);
  avvisato: true dopo un disaccordo già segnalato (la notifica parte una volta sola, finché non tornano d'accordo).
Limiti: un controllo ogni 20 s per porta; risposta dell'IA al massimo 90 s.
"""
from __future__ import annotations

import asyncio
import copy
import re
import time
import unicodedata
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .telecamere import ESTENSIONI, cartella_media

SEZ = "garage"
SERVIZIO = "controlla_garage"
SOTTO = ("nduja", "garage")
PAUSA_S = 20
TEMPO_IA_S = 90
MAX_RISPOSTA = 300
ALLEGATI = 2   # AITaskEntityFeature.SUPPORT_ATTACHMENTS
PORTA = vol.All(str, vol.Match(r"^(cover|lock|switch|button|input_button|script)\.[a-z0-9_]+\Z"))

Leggi = Callable[[HomeAssistant, str], dict[str, Any]]
Scrivi = Callable[[HomeAssistant, str, dict[str, Any]], Awaitable[int]]

DOMANDA = {
    "it": "La porta del garage è aperta o chiusa? Rispondi solo aperta o chiusa.",
    "en": "Is the garage door open or closed? Answer only open or closed.",
}
# parole che dicono «aperta» o «chiusa» (italiano e inglese); la negazione davanti («non è aperta») rovescia
APERTA = r"apert[ao]|spalancat[ao]|socchius[ao]|open(ed)?|ajar"
CHIUSA = r"chius[ao]|abbassat[ao]|closed|shut"
NEGA = r"(non|not|isn'?t|is\s+not|n'?t)\s+(e\s+|è\s+|is\s+|sembra\s+|looks?\s+|appears?\s+)?"


def _normale(testo: str) -> str:
    t = unicodedata.normalize("NFKC", str(testo or "")).lower()
    return re.sub(r"[*_`#>\"“”«»]", " ", t)


def capisci(risposta: str) -> str:
    """Dalla risposta dell'IA: "aperta", "chiusa" oppure "incerta". «Non è aperta» vale «chiusa» (e viceversa)."""
    t = _normale(risposta)
    ap, ch = set(), set()
    for m in re.finditer(rf"\b({APERTA}|{CHIUSA})\b", t):
        parola, prima = m.group(1), t[max(0, m.start() - 24):m.start()]
        negata = bool(re.search(rf"\b{NEGA}$", prima))
        aperta = bool(re.fullmatch(APERTA, parola))
        (ch if aperta == negata else ap).add(m.start())
    if ap and not ch:
        return "aperta"
    if ch and not ap:
        return "chiusa"
    return "incerta"   # nessuna delle due, o tutte e due («aperta o chiusa?»): meglio non dire niente che sbagliare


def stato_sensore(hass: HomeAssistant, porta: str, sensore: str | None) -> str:
    """Cosa dice la porta (o il suo sensore aperto/chiuso): "aperta", "chiusa", "muove" o "non_so"."""
    st = hass.states.get(porta)
    s = st.state if st else None
    if porta.startswith("cover.") and s in ("opening", "closing"):
        return "muove"
    if sensore:
        ss = hass.states.get(sensore)
        if ss and ss.state in ("on", "off"):
            return "aperta" if ss.state == "on" else "chiusa"
    if porta.startswith("cover."):
        return {"open": "aperta", "closed": "chiusa"}.get(s, "non_so")
    if porta.startswith("lock."):
        return {"locked": "chiusa", "unlocked": "aperta", "open": "aperta", "opening": "muove", "locking": "muove", "unlocking": "muove"}.get(s, "non_so")
    if porta.startswith("switch."):
        return {"on": "aperta", "off": "chiusa"}.get(s, "non_so")
    return "non_so"


def _scelte(hass: HomeAssistant, porta: str) -> tuple[dict[str, Any], str | None]:
    lay = hass.data.get(DOMAIN, {}).get("layout") or {}
    g = (lay.get("garage") or {}).get(porta) or {}
    voce = ((lay.get("accessi") or {}).get("voci") or {}).get(porta) or {}
    sensore = voce.get("sensore") if isinstance(voce, dict) else None
    return (g if isinstance(g, dict) else {}), (sensore if isinstance(sensore, str) and sensore.startswith("binary_sensor.") else None)


def _ia(hass: HomeAssistant, scelta: Any) -> str | None:
    """L'IA da usare: quella scelta (se accetta immagini), poi quella di «Cosa vede?», poi la prima ai_task con allegati."""
    lay = hass.data.get(DOMAIN, {}).get("layout") or {}
    ok = []
    for st in hass.states.async_all("ai_task"):
        try:
            if int(st.attributes.get("supported_features") or 0) & ALLEGATI:
                ok.append(st.entity_id)
        except (TypeError, ValueError):
            continue
    for c in (scelta, (lay.get("telecamere") or {}).get("ia"), (lay.get("riassunto") or {}).get("ia")):
        if isinstance(c, str) and c in ok:
            return c
    return ok[0] if ok else None


def _scrivi_foto(cartella: Path, nome: str, contenuto: bytes) -> None:
    """Nell'executor: scrive la foto (sostituisce quella di prima) passando da un file provvisorio."""
    cartella.mkdir(parents=True, exist_ok=True)
    p = cartella / nome
    if p.resolve(strict=False).parent != cartella.resolve(strict=False):
        raise HomeAssistantError("percorso non valido")
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_bytes(contenuto)
    tmp.replace(p)


async def _foto(hass: HomeAssistant, camera: str, porta: str) -> tuple[dict[str, str], str, str]:
    """Immagine di adesso salvata nei media: (allegato per l'IA, media_content_id da mostrare o "", tipo).
    Senza cartella dei media l'IA guarda direttamente la telecamera e la plancia mostra l'anteprima della telecamera."""
    diretta = {"media_content_id": f"media-source://camera/{camera}", "media_content_type": "image/jpeg"}
    m = cartella_media(hass)
    if m is None:
        return diretta, "", "image/jpeg"
    chiave, media = m
    try:
        from homeassistant.components.camera import async_get_image
        immagine = await async_get_image(hass, camera, timeout=15)
    except HomeAssistantError as err:
        raise HomeAssistantError(f"la telecamera {camera} non dà l'immagine: {err}") from err
    tipo = (immagine.content_type or "image/jpeg").split(";")[0].strip().lower()
    ext = ESTENSIONI.get(tipo)
    if not ext or not immagine.content:
        return diretta, "", "image/jpeg"
    nome = f"{porta.split('.', 1)[1][:120]}.{ext}"
    try:
        await hass.async_add_executor_job(_scrivi_foto, media.joinpath(*SOTTO), nome, immagine.content)
    except (OSError, HomeAssistantError):
        return diretta, "", "image/jpeg"
    mid = f"media-source://media_source/{chiave}/" + "/".join([*SOTTO, nome])
    return {"media_content_id": mid, "media_content_type": tipo}, mid, tipo


def _testo(r: Any) -> str:
    d = (r or {}).get("data") if isinstance(r, dict) else None
    return d if isinstance(d, str) else "" if d is None else str(d)


@callback
def async_setup_garage(hass: HomeAssistant, leggi: Leggi, scrivi: Scrivi) -> None:
    """Registra il servizio (una volta sola)."""
    if hass.services.has_service(DOMAIN, SERVIZIO):
        return

    async def controlla(call: ServiceCall) -> ServiceResponse:
        porta = call.data["porta"]
        if "casa" not in hass.data.get(DOMAIN, {}):
            raise HomeAssistantError("'Nduja Dashboard non è pronta")
        if hass.states.get(porta) is None:
            raise ServiceValidationError(f"{porta} non esiste")
        g, sensore = _scelte(hass, porta)
        camera = g.get("cam")
        if not isinstance(camera, str) or not camera.startswith("camera.") or hass.states.get(camera) is None:
            raise ServiceValidationError("scegli la telecamera del garage nella plancia (Sicurezza → ✏️ della porta)")
        ultime = hass.data[DOMAIN].setdefault("garage_ultimo", {})
        adesso = time.monotonic()
        prima = copy.deepcopy(leggi(hass, SEZ)["dati"]).get(porta) or {}
        if adesso - ultime.get(porta, -1e9) < PAUSA_S:
            # troppo presto: rispondo con l'ultimo esito (l'automazione non deve riavvisare)
            return {**{k: prima.get(k) for k in ("esito", "sensore", "accordo", "risposta", "quando", "errore")}, "avvisa": False, "presto": True}
        ultime[porta] = adesso
        lingua = "it" if str(hass.config.language or "").lower().startswith("it") else "en"
        domanda = str(g.get("domanda") or "").strip()[:500] or DOMANDA[lingua]
        ia = _ia(hass, g.get("ia"))
        ora = dt_util.utcnow().replace(microsecond=0).isoformat()
        voce: dict[str, Any] = {"quando": ora, "camera": camera, "ia": ia or ""}
        errore = ""
        risposta = ""
        foto, mime = "", "image/jpeg"
        if not ia:
            errore = "nessuna IA che accetta immagini (ai_task)"
        else:
            try:
                allegato, foto, mime = await _foto(hass, camera, porta)
                r = await asyncio.wait_for(hass.services.async_call(
                    "ai_task", "generate_data",
                    {"task_name": "'Nduja · garage", "instructions": domanda, "entity_id": ia, "attachments": [allegato]},
                    blocking=True, return_response=True), TEMPO_IA_S)
                risposta = re.sub(r"\s+", " ", _testo(r)).strip()[:MAX_RISPOSTA]
                if not risposta:
                    errore = "l'IA non ha risposto"
            except TimeoutError:
                errore = "l'IA non ha risposto in tempo"
            except (HomeAssistantError, vol.Invalid) as err:
                errore = (str(err) or err.__class__.__name__)[:200]
        sens = stato_sensore(hass, porta, sensore)
        esito = capisci(risposta) if risposta else "incerta"
        accordo = None if errore or esito == "incerta" or sens not in ("aperta", "chiusa") else esito == sens
        # notifica una volta sola per disaccordo: di nuovo solo dopo che sono tornati d'accordo
        avvisa = accordo is False and not prima.get("avvisato")
        if errore:
            # l'IA non ha risposto (o manca): tengo l'ultimo controllo buono così com'è e segno solo l'errore, con la sua ora
            voce = {**{k: v for k, v in prima.items() if k not in ("errore", "errore_quando")}, "errore": errore, "errore_quando": ora,
                    "camera": camera, "ia": ia or ""}
            avvisa = False
        else:
            voce.update({"esito": esito, "sensore": sens, "accordo": accordo, "risposta": risposta, "foto": foto, "mime": mime,
                         "avvisato": accordo is False and (avvisa or bool(prima.get("avvisato")))})
        dati = copy.deepcopy(leggi(hass, SEZ)["dati"])
        # solo le porte che esistono ancora (una porta tolta da Home Assistant non resta per sempre)
        dati = {k: v for k, v in dati.items() if hass.states.get(k) is not None}
        dati[porta] = voce
        await scrivi(hass, SEZ, dati)
        return {"esito": voce.get("esito") or "incerta", "sensore": sens, "accordo": None if errore else accordo, "risposta": risposta,
                "quando": ora, "errore": errore, "avvisa": avvisa, "camera": camera}

    hass.services.async_register(
        DOMAIN, SERVIZIO, controlla,
        schema=vol.Schema({vol.Required("porta"): PORTA}),
        supports_response=SupportsResponse.OPTIONAL,
    )


@callback
def async_remove_garage(hass: HomeAssistant) -> None:
    """Integrazione rimossa: tolgo il servizio."""
    if hass.services.has_service(DOMAIN, SERVIZIO):
        hass.services.async_remove(DOMAIN, SERVIZIO)
