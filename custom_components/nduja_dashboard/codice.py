"""Codice per aprire gli accessi di 'Nduja Dashboard (0.8.6, #13): cancello, garage, portone, serrature.

Il codice (4-8 cifre) NON è salvato in chiaro: solo il suo hash PBKDF2-HMAC-SHA256 con un sale casuale, nello Store
«nduja_dashboard.codice». Lo verifica solo questo file; ai browser non arrivano mai né il codice né l'hash.

Anche le scelte stanno qui e non nelle scelte della plancia (layout): così non si spengono salvando il layout o ripristinando
una copia di sicurezza, e cambiarle chiede il codice. Scelte («cfg», le legge ogni plancia con codice_stato):
  on (bool) · solo (elenco di accessi, oppure null = tutti) · chiudi (anche per chiudere) · sec (secondi di sblocco, 0 = chiedi sempre)

Tentativi sbagliati: per ogni utente di Home Assistant, salvati nello Store (ricaricare la pagina o riavviare non azzera niente).
I primi LIBERI errori non costano niente; dal successivo l'attesa raddoppia: 30 s, 1 min, 2 min… fino a 15 minuti.
Un codice giusto azzera il conto di quell'utente. Dal terzo errore di fila la plancia mostra un avviso (Avvisi della Home)
e parte l'evento «nduja_dashboard_codice_errato» per chi vuole un'automazione; l'avviso lo toglie un amministratore.

Cambiare il codice o le scelte, o toglierlo: solo amministratori, e serve il codice di adesso (un tablet a muro collegato con
un utente amministratore non deve bastare). Chi l'ha dimenticato lo azzera col servizio nduja_dashboard.azzera_codice
(Strumenti per sviluppatori → Azioni), che Home Assistant permette solo agli amministratori.
Non sostituisce la sicurezza di Home Assistant: chi entra in Home Assistant o usa altre app può aprire senza codice.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import re
import secrets
import time
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

STORE_CODICE = f"{DOMAIN}.codice"
EVENTO = f"{DOMAIN}_codice_updated"          # stato cambiato (codice, scelte, errori): le plance degli amministratori rileggono
EVENTO_ERRATO = f"{DOMAIN}_codice_errato"    # tre errori di fila (o più): per le automazioni di chi vuole
SERVIZIO_AZZERA = "azzera_codice"

# PBKDF2-HMAC-SHA256. Un codice di 4-8 cifre lo protegge soprattutto l'attesa dopo gli errori (qui, nel server);
# 210 000 giri rendono inutile anche l'hash rubato da un backup senza rallentare troppo la verifica su un Raspberry Pi (~0,3 s).
ITERAZIONI = 210_000
LIBERI = 3                                    # errori senza attesa
ATTESA_BASE = 30                              # secondi della prima attesa, poi raddoppia
ATTESA_MAX = 15 * 60
AVVISO_DA = 3                                 # errori di fila che fanno l'avviso
SEC_DEF = 30                                  # secondi di sblocco se non scegli
CODICE = re.compile(r"^\d{4,8}$")
CFG_DEF: dict[str, Any] = {"on": False, "solo": None, "chiudi": False, "sec": SEC_DEF}
CFG_SCHEMA = vol.Schema({
    vol.Optional("on"): bool,
    vol.Optional("solo"): vol.Any(None, vol.All([vol.All(str, vol.Match(r"^[a-z_]+\.[a-z0-9_]+$"))], vol.Length(max=200))),
    vol.Optional("chiudi"): bool,
    vol.Optional("sec"): vol.All(vol.Coerce(int), vol.Range(min=0, max=3600)),
})


def hash_codice(codice: str, sale: bytes, iterazioni: int = ITERAZIONI) -> str:
    return hashlib.pbkdf2_hmac("sha256", codice.encode(), sale, iterazioni).hex()


def nuovo_segreto(codice: str) -> dict[str, Any]:
    sale = secrets.token_bytes(16)
    return {"sale": sale.hex(), "iter": ITERAZIONI, "hash": hash_codice(codice, sale)}


def codice_giusto(segreto: dict[str, Any] | None, codice: str) -> bool:
    if not segreto or not CODICE.match(codice or ""):
        return False
    h = hash_codice(codice, bytes.fromhex(segreto["sale"]), int(segreto.get("iter") or ITERAZIONI))
    return hmac.compare_digest(h, segreto["hash"])


def attesa_dopo(errori: int) -> int:
    """Secondi da aspettare dopo «errori» sbagliati di fila: 0 per i primi LIBERI, poi 30, 60, 120… fino a 15 minuti."""
    if errori < LIBERI:
        return 0
    return min(ATTESA_MAX, ATTESA_BASE * 2 ** (errori - LIBERI))


def attesa_di(tentativi: dict[str, Any], uid: str, adesso: float) -> int:
    t = tentativi.get(uid) or {}
    return max(0, int(round((t.get("fino") or 0) - adesso)))


def segna_errore(tentativi: dict[str, Any], uid: str, adesso: float) -> dict[str, Any]:
    t = dict(tentativi.get(uid) or {})
    t["n"] = int(t.get("n") or 0) + 1
    t["fino"] = adesso + attesa_dopo(t["n"])
    t["ultimo"] = adesso
    tentativi[uid] = t
    return t


def cfg_pulita(cfg: dict[str, Any] | None) -> dict[str, Any]:
    c = {**CFG_DEF, **(cfg or {})}
    return {k: c[k] for k in CFG_DEF}


def _dati(hass: HomeAssistant) -> dict[str, Any]:
    return hass.data.setdefault(DOMAIN, {})


def _stato(hass: HomeAssistant) -> dict[str, Any]:
    return _dati(hass)["codice"]


async def _salva(hass: HomeAssistant) -> None:
    await _dati(hass)["codice_store"].async_save(_stato(hass))


async def async_setup_codice(hass: HomeAssistant) -> None:
    data = _dati(hass)
    if "codice_store" not in data:
        data["codice_store"] = Store(hass, 1, STORE_CODICE)
        s = await data["codice_store"].async_load() or {}
        data["codice"] = {"segreto": s.get("segreto"), "cfg": cfg_pulita(s.get("cfg")), "tentativi": s.get("tentativi") or {}, "avviso": s.get("avviso")}
    if not data.get("codice_comandi"):
        data["codice_comandi"] = True
        for cmd in (ws_codice_stato, ws_codice_verifica, ws_codice_imposta, ws_codice_config, ws_codice_avviso_letto):
            websocket_api.async_register_command(hass, cmd)

    async def azzera(call: ServiceCall) -> None:
        st = _stato(hass)
        st.update({"segreto": None, "cfg": cfg_pulita(None), "tentativi": {}, "avviso": None})
        await _salva(hass)
        hass.bus.async_fire(EVENTO, {})

    if not hass.services.has_service(DOMAIN, SERVIZIO_AZZERA):
        async_register_admin_service(hass, DOMAIN, SERVIZIO_AZZERA, azzera, schema=vol.Schema({}))


def async_remove_codice(hass: HomeAssistant) -> None:
    data = _dati(hass)
    data.pop("codice_store", None)
    data.pop("codice", None)
    if hass.services.has_service(DOMAIN, SERVIZIO_AZZERA):
        hass.services.async_remove(DOMAIN, SERVIZIO_AZZERA)


async def async_cancella_codice(hass: HomeAssistant) -> None:
    await Store(hass, 1, STORE_CODICE).async_remove()


def _uid(connection) -> str:
    return getattr(connection.user, "id", None) or "?"


def risposta_stato(st: dict[str, Any], uid: str, adesso: float) -> dict[str, Any]:
    """Quello che può sapere ogni plancia: niente codice, niente hash, niente sale."""
    imp = bool(st.get("segreto"))
    r: dict[str, Any] = {"impostato": imp, "cfg": cfg_pulita(st.get("cfg")) if imp else cfg_pulita(None),
                         "attesa": attesa_di(st["tentativi"], uid, adesso)}
    if imp and st.get("avviso"):
        r["avviso"] = st["avviso"]   # {n, quando, chi}
    return r


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/codice_stato"})
@callback
def ws_codice_stato(hass: HomeAssistant, connection, msg) -> None:
    """C'è un codice? Quali accessi lo chiedono? Quanto deve aspettare questo utente? C'è un avviso?"""
    connection.send_result(msg["id"], risposta_stato(_stato(hass), _uid(connection), time.time()))


async def _verifica(hass: HomeAssistant, connection, codice: str) -> dict[str, Any]:
    """Controlla il codice con le attese: {ok, attesa, errori}. Senza codice impostato: ok (non c'è niente da chiedere)."""
    st, uid = _stato(hass), _uid(connection)
    if not st.get("segreto"):
        return {"ok": True}
    # una verifica alla volta: tante richieste insieme non devono passare prima che l'errore della prima sia contato
    lock = _dati(hass).setdefault("codice_lock", asyncio.Lock())
    async with lock:
        return await _verifica_ora(hass, connection, st, uid, codice)


async def _verifica_ora(hass: HomeAssistant, connection, st: dict[str, Any], uid: str, codice: str) -> dict[str, Any]:
    adesso = time.time()
    a = attesa_di(st["tentativi"], uid, adesso)
    if a > 0:
        return {"ok": False, "attesa": a}
    if await hass.async_add_executor_job(codice_giusto, st["segreto"], codice):
        if uid in st["tentativi"]:
            st["tentativi"].pop(uid, None)
            await _salva(hass)
        return {"ok": True}
    t = segna_errore(st["tentativi"], uid, adesso)
    nome = getattr(connection.user, "name", None) or "?"
    if t["n"] >= AVVISO_DA:
        st["avviso"] = {"n": t["n"], "quando": dt_util.utc_from_timestamp(adesso).isoformat(), "chi": nome}
        hass.bus.async_fire(EVENTO_ERRATO, {"tentativi": t["n"], "utente": nome})
    await _salva(hass)
    hass.bus.async_fire(EVENTO, {})
    return {"ok": False, "attesa": attesa_di(st["tentativi"], uid, adesso), "errori": t["n"]}


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/codice_verifica", vol.Required("codice"): str})
@websocket_api.async_response
async def ws_codice_verifica(hass: HomeAssistant, connection, msg) -> None:
    """La plancia chiede se il codice è giusto prima di aprire un accesso."""
    connection.send_result(msg["id"], await _verifica(hass, connection, msg["codice"]))


def _rifiuta(connection, msg, r: dict[str, Any]) -> None:
    connection.send_error(msg["id"], "codice_sbagliato", f"attesa={r.get('attesa', 0)}")


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/codice_imposta",
    vol.Required("codice"): vol.Any(None, vol.All(str, vol.Match(CODICE))),
    vol.Optional("vecchio"): str,
    vol.Optional("cfg"): CFG_SCHEMA,
})
@websocket_api.async_response
async def ws_codice_imposta(hass: HomeAssistant, connection, msg) -> None:
    """Mette o cambia (codice) o toglie (codice: null) il codice. Se ce n'è già uno serve quello di adesso (vecchio)."""
    st = _stato(hass)
    cera = bool(st.get("segreto"))
    if cera:
        r = await _verifica(hass, connection, msg.get("vecchio") or "")
        if not r["ok"]:
            return _rifiuta(connection, msg, r)
    nuovo = msg["codice"]
    if nuovo:
        st["segreto"] = await hass.async_add_executor_job(nuovo_segreto, nuovo)
        # il primo codice accende la richiesta; cambiarlo lascia le scelte com'erano
        st["cfg"] = cfg_pulita({**st.get("cfg", {}), **({} if cera else {"on": True}), **msg.get("cfg", {})})
    else:
        st.update({"segreto": None, "cfg": cfg_pulita(None), "avviso": None})
    st["tentativi"] = {}
    await _salva(hass)
    hass.bus.async_fire(EVENTO, {})
    connection.send_result(msg["id"], risposta_stato(st, _uid(connection), time.time()))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/codice_config",
    vol.Required("codice"): str,
    vol.Required("cfg"): CFG_SCHEMA,
})
@websocket_api.async_response
async def ws_codice_config(hass: HomeAssistant, connection, msg) -> None:
    """Cambia le scelte (quali accessi, anche per chiudere, secondi, acceso/spento): serve il codice di adesso."""
    st = _stato(hass)
    if not st.get("segreto"):
        connection.send_error(msg["id"], "nessun_codice", "no code")
        return
    r = await _verifica(hass, connection, msg["codice"])
    if not r["ok"]:
        return _rifiuta(connection, msg, r)
    st["cfg"] = cfg_pulita({**st.get("cfg", {}), **msg["cfg"]})
    await _salva(hass)
    hass.bus.async_fire(EVENTO, {})
    connection.send_result(msg["id"], risposta_stato(st, _uid(connection), time.time()))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/codice_avviso_letto"})
@websocket_api.async_response
async def ws_codice_avviso_letto(hass: HomeAssistant, connection, msg) -> None:
    """Un amministratore ha visto l'avviso dei tentativi sbagliati: lo tolgo per tutti."""
    _stato(hass)["avviso"] = None
    await _salva(hass)
    hass.bus.async_fire(EVENTO, {})
    connection.send_result(msg["id"], {"ok": True})
