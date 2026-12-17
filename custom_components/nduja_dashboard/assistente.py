"""🗣️ Assistente della plancia (0.8.35): regole della casa, memoria e comandi a tempo.

Store «nduja_dashboard.assistente» (in .storage, quindi anche nei backup di Home Assistant):
    {"regole": "testo, una regola per riga",
     "ricordi": [{"id", "testo", "data": "AAAA-MM-GG", "chi"}],                     al massimo 50
     "comandi": [{"id", "frase", "quando" (ISO UTC), "agent_id", "language", "pipeline", "chi", "user_id"}]}   al massimo 20

Regole e ricordi valgono per tutta la casa: le regole le cambia solo un amministratore (⚙️ → Assistente); un ricordo lo aggiunge
chiunque dicendo «ricordati che…» all'assistente, e chiunque lo toglie con «dimentica…» (la plancia chiede prima conferma);
correggerli o cancellarli da ⚙️ è da amministratori.

Come arrivano all'IA: il comando websocket conversation/process e il servizio conversation.process di Home Assistant non hanno
un campo per le istruzioni in più; la funzione conversation.async_converse sì («extra_system_prompt», da Home Assistant 2025.1):
è la stessa che usa conversation/process, quindi la risposta è identica, con in più regole e ricordi tra le istruzioni dell'agente.
Per questo la plancia, quando la pipeline usa un agente con un'IA, chiede con nduja_dashboard/assistente_chiedi invece che con
conversation/process. Con l'agente di Home Assistant (senza IA) regole e ricordi non servono e non si mandano.
Su un Home Assistant più vecchio, senza quel campo, regole e ricordi vanno in testa alla frase, solo all'inizio di una conversazione.

Comandi a tempo («tra 10 minuti spegni la luce»): la plancia toglie la parte del tempo e manda qui frase e ora. Ogni comando ha un
timer di Home Assistant (come le pause delle automazioni e la radio sveglia), quindi parte anche a plancia chiusa; l'elenco sta nello
Store e all'avvio i timer si rifanno. Un comando che doveva partire mentre Home Assistant era spento parte all'avvio se è in ritardo
di non più di RITARDO_MAX; altrimenti si salta (accendere qualcosa ore dopo sarebbe peggio) e lo dice una notifica.
All'ora giusta la frase va all'agente scelto (con regole e ricordi se è un'IA), con l'utente che l'ha chiesta (stessi permessi),
e la risposta finisce in una notifica persistente breve.
"""
from __future__ import annotations

import logging
import re
import secrets
from datetime import timedelta
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later, async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORE_ASSISTENTE = f"{DOMAIN}.assistente"
EVENTO = f"{DOMAIN}_assistente_updated"
CHIAVE = "assistente"
REGOLE_MAX = 2000
RICORDO_MAX = 300
RICORDI_MAX = 50
COMANDI_MAX = 20
FRASE_MAX = 300
ANTICIPO_MAX = timedelta(days=7)          # un comando a tempo si programma al massimo una settimana prima
RITARDO_MAX = timedelta(minutes=15)       # dopo un riavvio: in ritardo fino a 15 minuti parte, oltre si salta
AGENTI_SENZA_IA = {"", "homeassistant", "conversation.home_assistant"}
ID = re.compile(r"^[a-z0-9]{6,24}$")
AGENTE = vol.All(str, vol.Length(max=120))


def _dati(hass: HomeAssistant) -> dict[str, Any]:
    d = hass.data[DOMAIN].setdefault(CHIAVE, {})
    d.setdefault("regole", "")
    d.setdefault("ricordi", [])
    d.setdefault("comandi", [])
    return d


async def _salva(hass: HomeAssistant) -> None:
    await hass.data[DOMAIN]["assistente_store"].async_save(_dati(hass))
    hass.bus.async_fire(EVENTO, {})


def _it(hass: HomeAssistant) -> bool:
    return str(hass.config.language or "it").lower().startswith("it")


def con_ia(agent_id: str | None) -> bool:
    """L'agente ha un'IA? (quello di Home Assistant capisce solo i comandi: regole e ricordi non gli servono)"""
    return (agent_id or "") not in AGENTI_SENZA_IA


def istruzioni(hass: HomeAssistant) -> str:
    """Regole e ricordi come istruzioni in più per l'IA ("" se non ce ne sono)."""
    d, it = _dati(hass), _it(hass)
    regole = [r.strip() for r in str(d.get("regole") or "").splitlines() if r.strip()]
    ricordi = [r for r in d.get("ricordi") or [] if str(r.get("testo") or "").strip()]
    parti = []
    if regole:
        parti.append(("Regole della casa, da rispettare sempre quando comandi i dispositivi o rispondi:" if it
                      else "House rules, always follow them when you control devices or answer:")
                     + "".join(f"\n- {r}" for r in regole))
    if ricordi:
        parti.append(("Cose da ricordare, dette da chi vive in casa (con la data):" if it
                      else "Things to remember, told by the people who live here (with the date):")
                     + "".join(f"\n- {r.get('data', '')}: {r['testo']}" for r in ricordi))
    return "\n\n".join(parti)


async def chiedi(hass: HomeAssistant, testo: str, conversation_id: str | None, context: Context,
                 language: str | None, agent_id: str | None) -> tuple[dict[str, Any], str]:
    """Una domanda all'assistente, con regole e ricordi se l'agente è un'IA. Restituisce (risultato, modo):
    modo = "istruzioni" (extra_system_prompt), "testo" (in testa alla frase, Home Assistant vecchio) o "" (niente da mandare)."""
    from homeassistant.components import conversation   # pylint: disable=import-outside-toplevel

    extra = istruzioni(hass) if con_ia(agent_id) else ""
    base = {"text": testo, "conversation_id": conversation_id, "context": context, "language": language, "agent_id": agent_id or None}
    if not extra:
        return (await conversation.async_converse(hass, **base)).as_dict(), ""
    try:
        r = await conversation.async_converse(hass, **base, extra_system_prompt=extra)
        return r.as_dict(), "istruzioni"
    except TypeError:   # Home Assistant prima del 2025.1: niente extra_system_prompt
        if conversation_id:
            return (await conversation.async_converse(hass, **base)).as_dict(), ""
        base["text"] = f"[{extra}]\n\n{testo}"
        return (await conversation.async_converse(hass, **base)).as_dict(), "testo"


# ---------------- comandi a tempo ----------------
def _timers(hass: HomeAssistant) -> dict[str, Any]:
    return hass.data[DOMAIN].setdefault("assistente_timer", {})


async def _notifica(hass: HomeAssistant, cid: str, messaggio: str) -> None:
    try:
        await hass.services.async_call("persistent_notification", "create", {
            "notification_id": f"{DOMAIN}_comando_{cid}", "title": "'Nduja · ⏱️ " + ("comando a tempo" if _it(hass) else "scheduled command"),
            "message": messaggio[:600]}, blocking=False)
    except Exception:  # noqa: BLE001 - la notifica è un di più: il comando è già partito
        _LOGGER.debug("'Nduja: notifica del comando a tempo non mandata", exc_info=True)


async def _esegui(hass: HomeAssistant, cid: str, saltato: bool = False) -> None:
    d = _dati(hass)
    c = next((x for x in d["comandi"] if x.get("id") == cid), None)
    _timers(hass).pop(cid, None)
    if c is None:
        return
    d["comandi"] = [x for x in d["comandi"] if x.get("id") != cid]
    await _salva(hass)
    it, frase = _it(hass), str(c.get("frase") or "")
    if saltato:
        q = dt_util.as_local(dt_util.parse_datetime(c.get("quando") or "") or dt_util.utcnow()).strftime("%H:%M")
        await _notifica(hass, cid, (f"Non ho eseguito «{frase}» delle {q}: Home Assistant era spento a quell'ora."
                                    if it else f"I didn't run «{frase}» due at {q}: Home Assistant was off at that time."))
        return
    try:
        r, _ = await chiedi(hass, frase, None, Context(user_id=c.get("user_id")), c.get("language") or None, c.get("agent_id") or None)
        resp = r.get("response") or {}
        detto = ((resp.get("speech") or {}).get("plain") or {}).get("speech") or ("Fatto." if it else "Done.")
        errore = resp.get("response_type") == "error"
        await _notifica(hass, cid, f"{'⚠️' if errore else '✅'} «{frase}» → {detto}")
    except Exception as err:  # noqa: BLE001 - qualsiasi errore dell'agente diventa una notifica, non un'eccezione nel loop
        _LOGGER.warning("'Nduja: comando a tempo «%s» non riuscito: %s", frase, err)
        await _notifica(hass, cid, f"⚠️ «{frase}»: {err}")


@callback
def _programma(hass: HomeAssistant, c: dict[str, Any]) -> None:
    cid = c["id"]
    vecchio = _timers(hass).pop(cid, None)
    if vecchio:
        vecchio()
    quando = dt_util.parse_datetime(str(c.get("quando") or ""))
    if quando is None:
        return

    async def parti(_ora) -> None:
        await _esegui(hass, cid)

    _timers(hass)[cid] = async_track_point_in_utc_time(hass, parti, quando)


@callback
def _riprendi(hass: HomeAssistant) -> None:
    """All'avvio: i timer dei comandi futuri; quelli scaduti mentre Home Assistant era spento partono (poco ritardo) o si saltano."""
    adesso = dt_util.utcnow()
    scaduti: list[tuple[str, bool]] = []
    for c in list(_dati(hass)["comandi"]):
        quando = dt_util.parse_datetime(str(c.get("quando") or ""))
        if quando is None:
            continue
        if quando > adesso:
            _programma(hass, c)
        else:
            scaduti.append((c["id"], adesso - quando > RITARDO_MAX))
    if not scaduti:
        return

    async def dopo(*_a) -> None:
        for cid, saltato in scaduti:
            await _esegui(hass, cid, saltato)

    # quando Home Assistant ha finito di partire (le entità e gli agenti ci sono), con un margine
    @callback
    def avviato(_e=None) -> None:
        async_call_later(hass, 20, dopo)

    if hass.state is CoreState.running:
        avviato()
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, avviato)


# ---------------- comandi websocket ----------------
def _chi(connection) -> str:
    return getattr(connection.user, "name", None) or "?"


def _vista(hass: HomeAssistant) -> dict[str, Any]:
    d = _dati(hass)
    return {"regole": d["regole"], "ricordi": d["ricordi"],
            "comandi": [{k: c.get(k) for k in ("id", "frase", "quando", "pipeline", "chi")} for c in d["comandi"]]}


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/assistente_get"})
@callback
def ws_get(hass: HomeAssistant, connection, msg) -> None:
    connection.send_result(msg["id"], _vista(hass))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/assistente_regole",
                                  vol.Required("regole"): vol.All(str, vol.Length(max=REGOLE_MAX))})
@websocket_api.async_response
async def ws_regole(hass: HomeAssistant, connection, msg) -> None:
    righe = [r.strip() for r in msg["regole"].replace("\r", "").split("\n")]
    _dati(hass)["regole"] = "\n".join(r for r in righe if r)
    await _salva(hass)
    connection.send_result(msg["id"], _vista(hass))


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/assistente_ricordo",
    vol.Required("azione"): vol.In(["aggiungi", "togli", "cambia"]),
    vol.Optional("ricordo"): vol.All(str, vol.Match(ID)),   # non «id»: è già il numero del messaggio websocket
    vol.Optional("testo"): vol.All(str, vol.Length(min=1, max=RICORDO_MAX)),
})
@websocket_api.async_response
async def ws_ricordo(hass: HomeAssistant, connection, msg) -> None:
    """Aggiungi e togli: chiunque (dalla chat, «ricordati…» / «dimentica…»). Cambia: solo amministratori (⚙️)."""
    d, az = _dati(hass), msg["azione"]
    testo = " ".join(str(msg.get("testo") or "").split())
    if az == "aggiungi":
        if not testo:
            connection.send_error(msg["id"], "invalid_format", "testo")
            return
        if len(d["ricordi"]) >= RICORDI_MAX:
            connection.send_error(msg["id"], "too_many", f"max {RICORDI_MAX}")
            return
        d["ricordi"].append({"id": secrets.token_hex(5), "testo": testo,
                             "data": dt_util.now().date().isoformat(), "chi": _chi(connection)})
    else:
        r = next((x for x in d["ricordi"] if x.get("id") == msg.get("ricordo")), None)
        if r is None:
            connection.send_error(msg["id"], "not_found", str(msg.get("ricordo")))
            return
        if az == "cambia":
            if not connection.user.is_admin:
                connection.send_error(msg["id"], "unauthorized", "solo amministratori")
                return
            if not testo:
                connection.send_error(msg["id"], "invalid_format", "testo")
                return
            r["testo"] = testo
        else:
            d["ricordi"] = [x for x in d["ricordi"] if x is not r]
    await _salva(hass)
    connection.send_result(msg["id"], _vista(hass))


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/assistente_chiedi",
    vol.Required("text"): vol.All(str, vol.Length(min=1, max=4000)),
    vol.Optional("conversation_id"): vol.Any(str, None),
    vol.Optional("language"): vol.Any(str, None),
    vol.Optional("agent_id"): vol.Any(AGENTE, None),
})
@websocket_api.async_response
async def ws_chiedi(hass: HomeAssistant, connection, msg) -> None:
    """Come conversation/process, con regole e ricordi per gli agenti con un'IA (stesso utente, stessi permessi)."""
    try:
        r, modo = await chiedi(hass, msg["text"], msg.get("conversation_id"), connection.context(msg),
                               msg.get("language"), msg.get("agent_id"))
    except Exception as err:  # noqa: BLE001 - l'errore dell'agente va alla plancia, che lo mostra nella chat
        connection.send_error(msg["id"], "failed", str(err))
        return
    connection.send_result(msg["id"], {**r, "nduja_regole": modo})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/assistente_comando",
    vol.Required("azione"): vol.In(["aggiungi", "togli"]),
    vol.Optional("comando"): vol.All(str, vol.Match(ID)),
    vol.Optional("frase"): vol.All(str, vol.Length(min=1, max=FRASE_MAX)),
    vol.Optional("quando"): str,
    vol.Optional("agent_id"): vol.Any(AGENTE, None),
    vol.Optional("language"): vol.Any(vol.All(str, vol.Length(max=20)), None),
    vol.Optional("pipeline"): vol.Any(vol.All(str, vol.Length(max=80)), None),
})
@websocket_api.async_response
async def ws_comando(hass: HomeAssistant, connection, msg) -> None:
    """Programma o annulla un comando a tempo (qualsiasi utente: è come dirlo all'assistente)."""
    d = _dati(hass)
    if msg["azione"] == "togli":
        cid = msg.get("comando")
        if not any(c.get("id") == cid for c in d["comandi"]):
            connection.send_error(msg["id"], "not_found", str(cid))
            return
        annulla = _timers(hass).pop(cid, None)
        if annulla:
            annulla()
        d["comandi"] = [c for c in d["comandi"] if c.get("id") != cid]
        await _salva(hass)
        connection.send_result(msg["id"], _vista(hass))
        return
    frase = " ".join(str(msg.get("frase") or "").split())
    quando = dt_util.parse_datetime(str(msg.get("quando") or ""))
    adesso = dt_util.utcnow()
    if not frase or quando is None or quando.tzinfo is None:
        connection.send_error(msg["id"], "invalid_format", "frase e quando (ISO con fuso)")
        return
    quando = dt_util.as_utc(quando)
    if quando <= adesso or quando - adesso > ANTICIPO_MAX:
        connection.send_error(msg["id"], "invalid_time", "tra adesso e 7 giorni")
        return
    if len(d["comandi"]) >= COMANDI_MAX:
        connection.send_error(msg["id"], "too_many", f"max {COMANDI_MAX}")
        return
    c = {"id": secrets.token_hex(5), "frase": frase, "quando": quando.isoformat(), "agent_id": msg.get("agent_id") or None,
         "language": msg.get("language") or None, "pipeline": msg.get("pipeline") or "", "chi": _chi(connection),
         "user_id": connection.user.id}
    d["comandi"] = sorted([*d["comandi"], c], key=lambda x: str(x.get("quando")))
    await _salva(hass)
    _programma(hass, c)
    connection.send_result(msg["id"], {**_vista(hass), "nuovo": c["id"]})


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/assistente_subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection, msg) -> None:
    """Avvisa le plance aperte quando cambiano regole, ricordi o comandi (anche chi non è amministratore)."""

    @callback
    def inoltra(_event) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {}))

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(EVENTO, inoltra)
    connection.send_result(msg["id"])


async def async_setup_assistente(hass: HomeAssistant) -> None:
    data = hass.data.setdefault(DOMAIN, {})
    if "assistente_store" not in data:
        data["assistente_store"] = Store(hass, 1, STORE_ASSISTENTE)
        data[CHIAVE] = await data["assistente_store"].async_load() or {}
    if not data.get("assistente_ws"):
        for cmd in (ws_get, ws_regole, ws_ricordo, ws_chiedi, ws_comando, ws_subscribe):
            websocket_api.async_register_command(hass, cmd)
        data["assistente_ws"] = True
    if not data.get("assistente_avviato"):
        data["assistente_avviato"] = True
        _riprendi(hass)


async def async_remove_assistente(hass: HomeAssistant) -> None:
    data = hass.data.get(DOMAIN, {})
    for annulla in data.pop("assistente_timer", {}).values():
        annulla()
    data.pop("assistente_avviato", None)
    data.pop(CHIAVE, None)
    data.pop("assistente_store", None)
    await Store(hass, 1, STORE_ASSISTENTE).async_remove()
