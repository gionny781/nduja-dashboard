"""'Nduja Dashboard: una plancia a pagina intera per Home Assistant, nella barra laterale."""
from __future__ import annotations

import hashlib
import json
from datetime import timedelta
from pathlib import Path
from typing import Any

import voluptuous as vol
from aiohttp import web
from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .app_notifiche import async_remove_app, async_setup_app
from .attivita import async_setup_attivita
from .avvisi import async_remove_avvisi, async_setup_avvisi
from .messaggi import async_setup_messaggi
from .ricche import async_setup_ricche
from .assistente import async_remove_assistente, async_setup_assistente
from .casa3d import async_remove_casa3d, async_setup_casa3d
from .chat import async_remove_chat, async_setup_chat
from .fotocasa import async_remove_fotocasa, async_setup_fotocasa
from .codice import async_cancella_codice, async_remove_codice, async_setup_codice
from .const import (CONF_ADMIN, CONF_ICON, CONF_TITLE, DEFAULT_ICON, DEFAULT_TITLE,
                    DOMAIN, PANEL_URL, STATIC_URL, VERSION)
from .copie import ESCLUSE, async_remove_copie, async_setup_copie, segna_chi
from .energia import async_remove_energia, async_setup_energia
from .distacco import async_remove_distacco, async_setup_distacco
from .garage import async_remove_garage, async_setup_garage
from .movimento import async_remove_movimento, async_setup_movimento
from .irrigazione import async_remove_irrigazione, async_setup_irrigazione
from .notizie import async_remove_notizie, async_setup_notizie
from .piante import async_remove_piante, async_setup_piante
from .posta import async_remove_posta, async_setup_posta
from .radio import async_remove_radio, async_setup_radio
from .ricambio import async_remove_ricambio, async_setup_ricambio
from .riassunto import async_remove_riassunto, async_setup_riassunto
from .jellyfin import async_remove_jellyfin, async_setup_jellyfin
from .lavoro import SEZ as SEZ_LAVORO, async_remove_lavoro, async_setup_lavoro
from .promemoria import async_remove_promemoria, async_setup_promemoria
from .mealie import async_setup_mealie
from .zigbeemappa import async_setup_zigbeemappa, async_unload_zigbeemappa
from .telecamere import async_setup_telecamere

FRONTEND_DIR = Path(__file__).parent / "frontend"
PLATFORMS = ["sensor", "notify"]   # sensor.nduja_riassunto (0.7.67), sensor.nduja_distacco_carichi (0.8.3), sensor.nduja_irrigazione (0.8.4), sensor.nduja_posta (0.8.38): sensor.py
# notify.nduja_<telefono> (0.8.33.1): un'entità per ogni telefono con l'app «Nduja Casa» (notify.py); senza app nessuna


def _build_id() -> str:
    """Impronta dei file della plancia: cambia appena cambia un file, così i browser riscaricano tutto
    anche se il numero di versione è lo stesso (per esempio installando «main» da HACS)."""
    h = hashlib.sha1()
    for f in sorted(FRONTEND_DIR.rglob("*")):
        if f.is_file():
            h.update(f.relative_to(FRONTEND_DIR).as_posix().encode())
            h.update(f.read_bytes())
    return h.hexdigest()[:8]


class NdujaAppView(HomeAssistantView):
    """Per l'app 'Nduja (iPhone/iPad): dice dove si trova la plancia e la versione installata.
    Non contiene dati della casa, quindi non serve l'accesso."""

    url = f"/api/{DOMAIN}/app"
    name = f"api:{DOMAIN}:app"
    requires_auth = False

    def __init__(self, build: str) -> None:
        self._build = build

    async def get(self, request):
        return self.json({"version": VERSION, "url": f"{STATIC_URL}/{self._build}/index.html"})


class NdujaApriView(HomeAssistantView):
    """«Apri 'Nduja all'avvio» (0.8.5, #8): un indirizzo che non cambia con le versioni e porta alla plancia installata.
    Lo usa la dashboard «pagina web» che la plancia crea in Home Assistant (Impostazioni → Dashboard), così si può scegliere
    come pagina iniziale. Come i file della plancia, non contiene dati della casa: l'accesso lo chiede poi la plancia."""

    url = f"/api/{DOMAIN}/apri"
    name = f"api:{DOMAIN}:apri"
    requires_auth = False

    def __init__(self, build: str) -> None:
        self._build = build

    async def get(self, request):
        # mai in cache: dopo un aggiornamento la plancia sta in un percorso nuovo, e un tablet (Fully Kiosk) che si
        # ricordasse il vecchio rinvio resterebbe su una pagina che non esiste più (0.8.8.3)
        raise web.HTTPFound(f"{STATIC_URL}/{self._build}/index.html",
                            headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", "Pragma": "no-cache"})


STORE_VERSION = 1
EVENT_LAYOUT = f"{DOMAIN}_layout_updated"

# Dati della casa (Faccende, Bacheca…): uguali su tutti i dispositivi e modificabili da QUALSIASI utente.
# Sono separati dalle scelte della plancia (layout, solo amministratori). Una sezione per pagina:
# { "faccende": {"rev": 3, "dati": {...}}, "bacheca": {...} }. «rev» cresce a ogni salvataggio, così due
# persone che salvano insieme non si cancellano a vicenda: chi arriva secondo riceve «conflict» e riprova.
STORE_CASA = f"{DOMAIN}.casa"
EVENT_CASA = f"{DOMAIN}_casa_updated"
CASA_MAX_BYTES = 256 * 1024     # per sezione
CASA_MAX_SEZIONI = 26   # 16 fino alla 0.8.25: con la radio sveglia (sezione «radio») c'era il rischio di arrivare al limite
SEZIONE = vol.All(str, vol.Match(r"^[a-z][a-z0-9_]{0,31}$"))


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Pubblica i file della plancia, carica le scelte del wizard e aggiunge la voce nella barra laterale."""
    data = hass.data.setdefault(DOMAIN, {})
    # prima le scelte salvate, poi la plancia e i comandi: un tablet che si collega mentre Home Assistant riparte
    # non deve ricevere scelte vuote e finire sul benvenuto (0.8.8.1)
    if "store" not in data:
        data["store"] = Store(hass, STORE_VERSION, f"{DOMAIN}.layout")
        data["layout"] = await data["store"].async_load() or {}
    if "casa_store" not in data:
        data["casa_store"] = Store(hass, STORE_VERSION, STORE_CASA)
        data["casa"] = await data["casa_store"].async_load() or {}
    if not data.get("static"):
        # versione + impronta dei file nell'indirizzo: i file nuovi si scaricano appena cambiano
        data["build"] = f"{VERSION}-{await hass.async_add_executor_job(_build_id)}"
        await hass.http.async_register_static_paths(
            [StaticPathConfig(f"{STATIC_URL}/{data['build']}", str(FRONTEND_DIR), True)]
        )
        hass.http.register_view(NdujaAppView(data["build"]))
        hass.http.register_view(NdujaApriView(data["build"]))
        websocket_api.async_register_command(hass, ws_config)
        websocket_api.async_register_command(hass, ws_save_layout)
        websocket_api.async_register_command(hass, ws_casa_get)
        websocket_api.async_register_command(hass, ws_casa_save)
        websocket_api.async_register_command(hass, ws_casa_subscribe)
        websocket_api.async_register_command(hass, ws_pausa)
        data["static"] = True
    # copie di sicurezza delle scelte (copie.py): anche quella «prima dell'aggiornamento», con i dati appena caricati
    await async_setup_copie(hass, EVENT_LAYOUT, EVENT_CASA, SEZIONE, CASA_MAX_BYTES, CASA_MAX_SEZIONI)
    await async_setup_chat(hass)   # chat di famiglia (chat.py)
    await async_setup_codice(hass)   # codice per aprire gli accessi (codice.py, 0.8.6)
    async_setup_piante(hass, _casa_leggi, _casa_scrivi, EVENT_CASA, SEZIONE)   # piante: promemoria e irrigazione (piante.py)
    async_setup_riassunto(hass, _casa_leggi, _casa_scrivi)   # riassunto della casa: il testo dell'automazione (riassunto.py)
    async_setup_distacco(hass, _casa_leggi, _casa_scrivi, EVENT_CASA)   # distacco dei carichi: prese staccate e registro (distacco.py)
    async_setup_irrigazione(hass, _casa_leggi, _casa_scrivi)   # programmi dell'irrigazione: registro e sospensione (irrigazione.py)
    async_setup_garage(hass, _casa_leggi, _casa_scrivi)   # 🅿 garage controllato con la telecamera: foto, IA ed esito (garage.py, 0.8.23)
    async_setup_movimento(hass, _casa_leggi, _casa_scrivi)   # 🚨 movimento con l'allarme fuori casa: foto, IA, tieni o butta (movimento.py, 0.8.31)
    async_setup_telecamere(hass)   # foto di «✨ Cosa vede?»: salvate nei media, tieni o butta (telecamere.py, 0.8.11)
    async_setup_mealie(hass)   # 🍳 Cucina: voci di Mealie e foto delle ricette firmate (mealie.py, 0.8.21)
    await async_setup_zigbeemappa(hass)   # 🕸️ mappa della rete Zigbee2MQTT via MQTT (zigbeemappa.py, 0.8.29)
    async_setup_jellyfin(hass)   # 🎬 Film e TV da Jellyfin (o Emby, 0.8.42): catalogo, episodi, TV in diretta, immagini firmate (jellyfin.py, 0.8.16)
    await async_setup_energia(hass)   # ⚡ Energia: mesi passati, resoconto del mese, bolletta letta dall'IA (energia.py, 0.8.25)
    async_setup_fotocasa(hass)   # 🌦️ foto della casa col meteo della Home (fotocasa.py, 0.8.32)
    await async_setup_casa3d(hass)   # 🧪 Laboratorio: disegno della casa e planimetrie (casa3d.py, 0.8.17)
    async_setup_radio(hass, _casa_leggi, EVENT_CASA)   # ⏰ radio sveglia: suona anche a plancia chiusa (radio.py, 0.8.26)
    await async_setup_notizie(hass)   # 📰 notizie di Feedreader per il saluto della Home (notizie.py, 0.8.26)
    await async_setup_assistente(hass)   # 🗣️ assistente: regole della casa, memoria e comandi a tempo (assistente.py, 0.8.35)
    await async_setup_app(hass)   # 🔔 notifiche dell'app «Nduja Casa» ad app chiusa: telefoni, servizio, ponte (app_notifiche.py, 0.8.33.1)
    await async_setup_messaggi(hass)   # 📨 messaggi delle automazioni (Telegram, notify…) anche sull'app, scelti per automazione (messaggi.py, 0.8.40)
    await async_setup_avvisi(hass)   # 🔔 un avviso sul telefono una volta sola per evento: servizio avviso_nuovo (avvisi.py, 0.8.44)
    await async_setup_attivita(hass)   # ⏱️ attività in corso sull'iPhone (Live Activity, app 0.13.0): lavatrice, auto, garage, stampa (attivita.py, 0.8.35.1)
    await async_setup_ricche(hass)   # 🔔 foto e pulsanti nelle notifiche dell'app 0.15.0: citofono, garage aperto, persona (ricche.py, 0.8.41)
    async_setup_lavoro(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)   # 👔 ore di lavoro: entrate e uscite anche a plancia chiusa (lavoro.py, 0.8.27)
    await async_setup_promemoria(hass, _casa_leggi)   # ⏰ promemoria qualche ora prima: agenda, faccende, scadenze (promemoria.py, 0.8.45)
    async_setup_posta(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)   # 📬 posta nella cassetta: arrivata e ritirata anche a plancia chiusa (posta.py, 0.8.38)
    async_setup_ricambio(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)   # 🪟 ricambio d'aria guidato: proposta, conto e avviso per chiudere (ricambio.py, 0.8.55)
    if not data.get("pause_avviate"):
        data["pause_avviate"] = True
        _pause_riprendi(hass)
    data["entry"] = entry
    _register_panel(hass, entry)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_reload))
    return True


@callback
def _register_panel(hass: HomeAssistant, entry: ConfigEntry) -> None:
    opt = {**entry.data, **entry.options}
    frontend.async_register_built_in_panel(
        hass,
        component_name="iframe",
        sidebar_title=opt.get(CONF_TITLE, DEFAULT_TITLE),
        sidebar_icon=opt.get(CONF_ICON, DEFAULT_ICON),
        frontend_url_path=PANEL_URL,
        config={"url": f"{STATIC_URL}/{hass.data[DOMAIN]['build']}/index.html"},
        require_admin=opt.get(CONF_ADMIN, False),
        update=True,
    )


async def _reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    frontend.async_remove_panel(hass, PANEL_URL)
    hass.data.get(DOMAIN, {}).pop("entry", None)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Integrazione rimossa: cancello anche le scelte del wizard e i dati della casa."""
    await Store(hass, STORE_VERSION, f"{DOMAIN}.layout").async_remove()
    data = hass.data.get(DOMAIN, {})
    await Store(hass, STORE_VERSION, STORE_CASA).async_remove()
    data.pop("store", None)
    data.pop("layout", None)
    for annulla in data.pop("pause_timers", {}).values():
        annulla()
    data.pop("pause_avviate", None)
    data.pop("casa_store", None)
    data.pop("casa", None)   # i file statici restano registrati fino al riavvio
    async_remove_piante(hass)
    async_remove_riassunto(hass)
    async_remove_distacco(hass)
    async_remove_irrigazione(hass)
    async_remove_garage(hass)
    async_remove_movimento(hass)
    await async_remove_chat(hass)
    async_remove_codice(hass)
    async_unload_zigbeemappa(hass)
    await async_cancella_codice(hass)
    await async_remove_copie(hass)
    await async_remove_casa3d(hass)
    await async_remove_jellyfin(hass)
    await async_remove_fotocasa(hass)
    await async_remove_energia(hass)
    async_remove_radio(hass)
    await async_remove_notizie(hass)
    async_remove_lavoro(hass)
    async_remove_promemoria(hass)
    async_remove_posta(hass)
    async_remove_ricambio(hass)
    await async_remove_app(hass)
    await async_remove_avvisi(hass)
    await async_remove_assistente(hass)


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/config"})
@callback
def ws_config(hass: HomeAssistant, connection, msg) -> None:
    """La plancia chiede le impostazioni e le scelte fatte nel wizard."""
    data = hass.data.get(DOMAIN, {})
    entry = data.get("entry")
    opt = {**entry.data, **entry.options} if entry else {}
    connection.send_result(msg["id"], {"version": VERSION, "options": opt, "layout": data.get("layout", {})})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/save_layout", vol.Required("layout"): dict})
@websocket_api.async_response
async def ws_save_layout(hass: HomeAssistant, connection, msg) -> None:
    """Il wizard salva le scelte (solo amministratori): valgono per tutti i dispositivi."""
    data = hass.data.setdefault(DOMAIN, {})
    layout: dict[str, Any] = msg["layout"]
    data["layout"] = layout
    if "store" in data:
        await data["store"].async_save(layout)
    segna_chi(hass, connection)
    hass.bus.async_fire(EVENT_LAYOUT, {})
    connection.send_result(msg["id"], {"ok": True})


def _sezione(casa: dict[str, Any], nome: str) -> dict[str, Any]:
    s = casa.get(nome) or {}
    return {"rev": s.get("rev", 0), "dati": s.get("dati", {})}


def _casa_leggi(hass: HomeAssistant, nome: str) -> dict[str, Any]:
    """Una sezione dei dati della casa (vuota se non c'è)."""
    return _sezione(hass.data.get(DOMAIN, {}).get("casa", {}), nome)


async def _casa_scrivi(hass: HomeAssistant, nome: str, dati: dict[str, Any]) -> int:
    """Salva una sezione dalla parte di Home Assistant (piante.py) e avvisa le plance aperte."""
    data = hass.data[DOMAIN]
    casa = data["casa"]
    rev = _sezione(casa, nome)["rev"] + 1
    casa[nome] = {"rev": rev, "dati": dati}
    await data["casa_store"].async_save(casa)
    hass.bus.async_fire(EVENT_CASA, {"sezione": nome, "rev": rev})
    return rev


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/casa_get", vol.Optional("sezione"): SEZIONE})
@callback
def ws_casa_get(hass: HomeAssistant, connection, msg) -> None:
    """Dati della casa per qualsiasi utente: una sezione sola oppure tutte."""
    casa = hass.data.get(DOMAIN, {}).get("casa", {})
    # le ore di lavoro (0.8.27) sono private: si leggono solo con nduja_dashboard/lavoro_get (la persona o un amministratore)
    privata = not connection.user.is_admin
    if "sezione" in msg:
        if privata and msg["sezione"] == SEZ_LAVORO:
            connection.send_result(msg["id"], {"sezione": SEZ_LAVORO, "rev": 0, "dati": {}})
            return
        connection.send_result(msg["id"], {"sezione": msg["sezione"], **_sezione(casa, msg["sezione"])})
    else:
        connection.send_result(msg["id"], {"sezioni": {k: _sezione(casa, k) for k in casa if not (privata and k == SEZ_LAVORO)}})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/casa_save",
    vol.Required("sezione"): SEZIONE,
    vol.Required("dati"): dict,
    vol.Optional("rev"): vol.All(int, vol.Range(min=0)),
})
@websocket_api.async_response
async def ws_casa_save(hass: HomeAssistant, connection, msg) -> None:
    """Qualsiasi utente salva una sezione intera. Con «rev» il salvataggio riesce solo se nessuno
    l'ha cambiata nel frattempo; altrimenti «conflict» e la plancia rilegge e riprova."""
    data = hass.data.get(DOMAIN, {})
    store, casa = data.get("casa_store"), data.get("casa")
    if store is None or casa is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja Dashboard non è configurata")
        return
    nome, prima = msg["sezione"], _sezione(casa, msg["sezione"])
    if nome == SEZ_LAVORO:   # le ore di lavoro si cambiano solo con nduja_dashboard/lavoro_cambia (lavoro.py)
        connection.send_error(msg["id"], "unauthorized", "usa lavoro_cambia")
        return
    if "rev" in msg and msg["rev"] != prima["rev"]:
        connection.send_error(msg["id"], "conflict", f"rev {prima['rev']}")
        return
    if nome not in casa and len(casa) >= CASA_MAX_SEZIONI:
        connection.send_error(msg["id"], "too_many", f"max {CASA_MAX_SEZIONI}")
        return
    try:
        peso = len(json.dumps(msg["dati"], ensure_ascii=False, separators=(",", ":")).encode())
    except (TypeError, ValueError):
        connection.send_error(msg["id"], "invalid_format", "dati non validi")
        return
    if peso > CASA_MAX_BYTES:
        connection.send_error(msg["id"], "too_big", f"{peso} > {CASA_MAX_BYTES} byte")
        return
    rev = prima["rev"] + 1
    casa[nome] = {"rev": rev, "dati": msg["dati"]}   # cambio in memoria subito: il controllo di rev resta valido
    await store.async_save(casa)
    if nome not in ESCLUSE:   # lo stato del momento non conta come cambiamento delle scelte
        segna_chi(hass, connection)
    hass.bus.async_fire(EVENT_CASA, {"sezione": nome, "rev": rev, "user_id": connection.user.id})
    connection.send_result(msg["id"], {"sezione": nome, "rev": rev})


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/casa_subscribe"})
@callback
def ws_casa_subscribe(hass: HomeAssistant, connection, msg) -> None:
    """Avvisa la plancia quando qualcuno cambia i dati della casa. Serve un comando apposta perché
    Home Assistant non lascia ascoltare gli eventi qualsiasi agli utenti che non sono amministratori."""

    @callback
    def inoltra(event) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], dict(event.data)))

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(EVENT_CASA, inoltra)
    connection.send_result(msg["id"])


# ---------------- Automazioni in pausa ----------------
# «Spegni per un'ora / fino a domattina»: l'automazione si spegne e Home Assistant la riaccende da solo
# all'ora giusta, anche se nessuno ha la plancia aperta e anche dopo un riavvio.
# Le pause stanno nei dati della casa (sezione «pause»: {entity_id: fino_iso}), così tutti i dispositivi le vedono.
PAUSE = "pause"


async def _pause_salva(hass: HomeAssistant, dati: dict[str, str]) -> None:
    data = hass.data[DOMAIN]
    casa = data["casa"]
    rev = _sezione(casa, PAUSE)["rev"] + 1
    casa[PAUSE] = {"rev": rev, "dati": dati}
    await data["casa_store"].async_save(casa)
    hass.bus.async_fire(EVENT_CASA, {"sezione": PAUSE, "rev": rev})


async def _pause_fine(hass: HomeAssistant, entity_id: str, riaccendi: bool = True, context: Context | None = None) -> None:
    """Toglie la pausa (e il timer) e, se richiesto, riaccende l'automazione."""
    data = hass.data.get(DOMAIN, {})
    annulla = data.get("pause_timers", {}).pop(entity_id, None)
    if annulla:
        annulla()
    dati = dict(_sezione(data.get("casa", {}), PAUSE)["dati"])
    if entity_id in dati:
        dati.pop(entity_id)
        await _pause_salva(hass, dati)
    if riaccendi:
        await hass.services.async_call("automation", "turn_on", {"entity_id": entity_id}, blocking=True, context=context)


@callback
def _pause_programma(hass: HomeAssistant, entity_id: str, fino) -> None:
    timers = hass.data[DOMAIN].setdefault("pause_timers", {})
    vecchio = timers.pop(entity_id, None)
    if vecchio:
        vecchio()

    async def riaccendi(_ora) -> None:
        timers.pop(entity_id, None)
        try:
            await _pause_fine(hass, entity_id)
        except HomeAssistantError:
            pass

    timers[entity_id] = async_track_point_in_utc_time(hass, riaccendi, fino)


@callback
def _pause_riprendi(hass: HomeAssistant) -> None:
    """All'avvio rimetto i timer; le pause già scadute le chiudo tra un minuto (quando le automazioni sono caricate)."""
    ora = dt_util.utcnow()
    for eid, iso in _sezione(hass.data[DOMAIN].get("casa", {}), PAUSE)["dati"].items():
        fino = dt_util.parse_datetime(str(iso)) or ora
        _pause_programma(hass, eid, max(fino, ora + timedelta(minutes=1)))


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/pausa",
    vol.Required("entity_id"): vol.All(str, vol.Match(r"^automation\.[a-z0-9_]+$")),
    vol.Required("minuti"): vol.All(int, vol.Range(min=0, max=60 * 24 * 31)),
})
@websocket_api.async_response
async def ws_pausa(hass: HomeAssistant, connection, msg) -> None:
    """Qualsiasi utente mette in pausa un'automazione per «minuti» (0 = togli la pausa e riaccendi)."""
    data = hass.data.get(DOMAIN, {})
    if "casa" not in data:
        connection.send_error(msg["id"], "not_ready", "'Nduja Dashboard non è configurata")
        return
    eid, ctx = msg["entity_id"], Context(user_id=connection.user.id)
    if hass.states.get(eid) is None:
        connection.send_error(msg["id"], "not_found", eid)
        return
    try:
        if msg["minuti"] == 0:
            await _pause_fine(hass, eid, True, ctx)
            connection.send_result(msg["id"], {"fino": None})
            return
        fino = dt_util.utcnow() + timedelta(minutes=msg["minuti"])
        await hass.services.async_call("automation", "turn_off", {"entity_id": eid}, blocking=True, context=ctx)
        dati = dict(_sezione(data["casa"], PAUSE)["dati"])
        dati[eid] = fino.isoformat()
        await _pause_salva(hass, dati)
        _pause_programma(hass, eid, fino)
        connection.send_result(msg["id"], {"fino": fino.isoformat()})
    except Unauthorized:
        connection.send_error(msg["id"], "unauthorized", "non puoi comandare questa automazione")
    except HomeAssistantError as err:
        connection.send_error(msg["id"], "failed", str(err))
