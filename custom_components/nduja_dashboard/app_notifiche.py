"""🔔 Notifiche dell'app «Nduja Casa» ad app chiusa (0.8.33.1): la parte che sta in Home Assistant.

Giro: l'app chiede ad Apple il suo token delle notifiche e lo consegna qui (POST /api/nduja_dashboard/app_token, con l'accesso
di Home Assistant di chi la usa). Per mandare una notifica Home Assistant passa titolo, testo e token al ponte delle notifiche
di 'Nduja (PONTE_NOTIFICHE), che la firma con la chiave Apple e la consegna. La chiave Apple sta solo nel ponte, mai nelle case.

Store «nduja_dashboard.app_telefoni»:
{ "telefoni": { id: { token, nome, modello, app, versione, ambiente, utente, creato, visto, ultimo: {quando, esito} } },
  "silenzio": { on, da: "HH:MM", a: "HH:MM" }, "attivita": {…}, "messaggi": {…} (messaggi.py, 0.8.40), "ricche": {…} (ricche.py, 0.8.41) }
- stesso token = stesso telefono (si aggiorna). Se iOS cambia il token, lo stesso utente con lo stesso nome di telefono e la
  stessa app aggiorna il telefono che c'era già, così niente doppioni e le entità restano le stesse;
- risposta 410 dal ponte = l'app è stata tolta dal telefono: il telefono si dimentica da solo (con la sua entità notify);
- ore di silenzio (scelte da un amministratore): le notifiche arrivano lo stesso, ma senza suono; quelle «critiche» (allarme,
  fumo, gas, acqua) suonano sempre.

Chi vede cosa: ognuno vede, prova e toglie i suoi telefoni; un amministratore tutti. Il token non esce mai da Home Assistant
(né verso la plancia né negli attributi delle entità).

Servizio «nduja_dashboard.notifica_app»: titolo, testo, pagina (quella che si apre toccando la notifica), critico, e i destinatari:
persone (person.*), telefoni (id del telefono o entità notify.nduja_…); senza destinatari a tutti i telefoni.
Ogni telefono ha anche la sua entità notify (notify.py), da usare in qualsiasi automazione con notify.send_message.

🔔 Notifiche ricche (0.8.41, app 0.15.0): il servizio accetta anche immagine (camera.*, percorso di Home Assistant o https://…),
telecamera (camera.* per la diretta tenendo premuta la notifica), categoria e azioni (fino a 4 pulsanti). Formato: docs/sviluppo/0.8.41.md,
uguale nell'app e nel ponte. Arrivano solo ai telefoni con l'app 0.15.0 o successiva: agli altri parte la notifica di prima (titolo e testo).
«origine» (l'entità che ha fatto partire l'avviso, dall'automazione «'Nduja · avvisi») serve a non mandare due volte lo stesso
garage aperto a chi lo riceve già con foto e pulsanti (ricche.py).

🚨 Livelli (0.8.43, app 0.21.0): ogni notifica ha un livello, «critico» (suona sempre, anche in silenzioso), «urgente» (passa la
Concentrazione), «normale» o «passivo» (arriva senza suono e senza accendere lo schermo). Il servizio accetta «livello» (vince lui)
e «tipo» (il tipo di avviso: il livello è quello scelto da un amministratore nella pagina 🔔 Notifiche, altrimenti quello
predefinito di LIVELLI_DEF). Nelle ore di silenzio le «normali» diventano «passive». Il campo «livello» va al ponte solo per i
telefoni con l'app 0.21.0 o successiva: agli altri parte esattamente la notifica di prima.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from datetime import time as dtime
from typing import Any

import aiohttp
import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.http import KEY_HASS_USER, HomeAssistantView
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN, PONTE_NOTIFICHE

_LOGGER = logging.getLogger(__name__)

STORE_APP = f"{DOMAIN}.app_telefoni"
SEGNALE = f"{DOMAIN}_app_telefoni"   # dispatcher: ("nuovo" | "cambiato" | "tolto", id)
SERVIZIO = "notifica_app"
MAX_TELEFONI = 30
TEMPO_S = 15
TOKEN = re.compile(r"^[0-9a-f]{64,200}$")
ORA = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
ID = vol.All(str, vol.Match(r"^[0-9a-f]{12}$"))
PAGINA = vol.All(str, vol.Match(r"^[a-z0-9_]{1,40}$"))
SILENZIO_DEF = {"on": False, "da": "23:00", "a": "07:00"}
# ⏱️ attività in corso (attivita.py, 0.8.35.1): i tipi che l'app «Nduja Casa» 0.13.0 conosce
TIPI_ATTIVITA = ("lavatrice", "auto", "garage", "stampa", "generico")
# 🔔 notifiche ricche (0.8.41): servono l'app 0.15.0 e questi campi, con le stesse regole del ponte
VERSIONE_RICCA = (0, 15, 0)
CATEGORIE = ("citofono", "varco_aperto", "persona", "generica")
DOMINI_AZIONI = ("cover", "lock", "switch", "light", "button", "input_button", "scene", "script", "input_boolean", "fan", "siren", "automation")
ID_AZIONE = re.compile(r"^[a-z0-9_]{1,32}$")
SERVIZIO_AZIONE = re.compile(r"^([a-z_]+)\.[a-z0-9_]+$")
IMMAGINE = re.compile(r"^(camera\.[a-z0-9_]+|/\S*|https://\S+)$")
TELECAMERA = re.compile(r"^camera\.[a-z0-9_]+$")
MAX_AZIONI = 4
# 🚨 livelli (0.8.43): servono l'app 0.21.0 e il ponte che li traduce in interruption-level
VERSIONE_LIVELLI = (0, 21, 0)
LIVELLI = ("passivo", "normale", "urgente", "critico")
TIPO = re.compile(r"^[a-z_]{1,32}$")
# il livello di base per ogni tipo di avviso; i tipi sconosciuti sono «normali» (o «critici» se chi chiama dice critico)
LIVELLI_DEF = {"pericolo": "critico", "allarme": "critico", "citofono": "urgente", "varco": "urgente", "porta": "urgente",
               "pioggia": "urgente", "persona": "normale", "elettro": "normale", "stampa": "normale", "batteria": "normale",
               "messaggi": "normale", "ricambio": "normale", "aggiornamento": "passivo"}
# tipi dell'automazione «'Nduja · avvisi» che valgono come un altro
TIPI_UGUALI = {"batteria_attr": "batteria", "batteria_bassa": "batteria"}


def versione(tel: dict[str, Any]) -> tuple[int, ...]:
    """la versione dell'app di quel telefono come numeri («0.15.0 (1015)» → (0, 15, 0)); () se non si sa"""
    m = re.match(r"^\s*v?(\d+)\.(\d+)(?:\.(\d+))?", str(tel.get("versione") or ""))
    return tuple(int(x or 0) for x in m.groups()) if m else ()


def ricco(tel: dict[str, Any]) -> bool:
    """il telefono ha l'app 0.15.0 o successiva (foto, pulsanti, telecamera in diretta)?"""
    return versione(tel) >= VERSIONE_RICCA


def con_livelli(tel: dict[str, Any]) -> bool:
    """il telefono ha l'app 0.21.0 o successiva (avvisi critici, urgenti, passivi)?"""
    return versione(tel) >= VERSIONE_LIVELLI


def scelte_livelli(v: Any) -> dict[str, str]:
    """le scelte salvate, solo quelle valide: { tipo: livello }"""
    if not isinstance(v, dict):
        return {}
    return {k: x for k, x in v.items() if isinstance(k, str) and k in LIVELLI_DEF and x in LIVELLI}


def livello_di(hass: HomeAssistant, tipo: str | None, livello: str | None = None, critico: bool = False) -> str:
    """il livello di una notifica: quello chiesto, altrimenti quello scelto per il tipo, altrimenti quello di base"""
    if livello in LIVELLI:
        return livello
    tipo = TIPI_UGUALI.get(tipo or "", tipo or "")
    scelto = ((_dati(hass) or {}).get("livelli") or {}).get(tipo)
    if scelto in LIVELLI:
        return scelto
    if tipo in LIVELLI_DEF:
        return LIVELLI_DEF[tipo]
    return "critico" if critico else "normale"


def azione_valida(a: Any) -> dict[str, Any] | None:
    """un pulsante con le regole del ponte, o None: id e titolo obbligatori; con il servizio serve l'entità dello stesso dominio"""
    if not isinstance(a, dict) or not ID_AZIONE.match(str(a.get("id") or "")):
        return None
    titolo = _testo(a.get("titolo"), 40)
    if not titolo:
        return None
    out: dict[str, Any] = {"id": a["id"], "titolo": titolo}
    servizio = str(a.get("servizio") or "")
    if servizio:
        m, ent = SERVIZIO_AZIONE.match(servizio), str(a.get("entity_id") or "")
        if not m or m.group(1) not in DOMINI_AZIONI or not ent.startswith(m.group(1) + ".") or not re.match(r"^[a-z_]+\.[a-z0-9_]+$", ent):
            return None
        out.update({"servizio": servizio, "entity_id": ent})
        if a.get("conferma") is True:
            out["conferma"] = True
    return out


def campi_ricchi(d: dict[str, Any]) -> dict[str, Any]:
    """i campi ricchi validi di una notifica (immagine, telecamera, categoria, azioni); quelli sbagliati spariscono, come nel ponte"""
    out: dict[str, Any] = {}
    im = str(d.get("immagine") or "").strip()
    if im and len(im) <= 300 and IMMAGINE.match(im):
        out["immagine"] = im
    tc = str(d.get("telecamera") or "").strip()
    if tc and len(tc) <= 120 and TELECAMERA.match(tc):
        out["telecamera"] = tc
    if d.get("categoria") in CATEGORIE:
        out["categoria"] = d["categoria"]
    az, visti = [], set()
    for a in d.get("azioni") or []:
        v = azione_valida(a)
        if v and v["id"] not in visti and len(az) < MAX_AZIONI:
            visti.add(v["id"])
            az.append(v)
    if az:
        out["azioni"] = az
    return out


def _azioni_schema(v: Any) -> list[dict[str, Any]]:
    if not isinstance(v, list) or len(v) > MAX_AZIONI:
        raise vol.Invalid(f"azioni: una lista di {MAX_AZIONI} pulsanti al massimo")
    out = []
    for i, a in enumerate(v):
        x = azione_valida(a)
        if x is None:
            raise vol.Invalid(f"azioni[{i}]: servono id ([a-z0-9_]), titolo e, con il servizio, un'entità dello stesso dominio "
                              f"({', '.join(DOMINI_AZIONI)})")
        out.append(x)
    if len({a["id"] for a in out}) != len(out):
        raise vol.Invalid("azioni: gli id devono essere diversi")
    return out


def _dati(hass: HomeAssistant) -> dict[str, Any] | None:
    return hass.data.get(DOMAIN, {}).get("app")


def telefoni(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    d = _dati(hass)
    return d["telefoni"] if d else {}


def salva(hass: HomeAssistant) -> None:
    _salva(hass)


def _salva(hass: HomeAssistant) -> None:
    store = hass.data.get(DOMAIN, {}).get("app_store")
    if store is not None:
        store.async_delay_save(lambda: _dati(hass) or {}, 2)


def _testo(v: Any, n: int) -> str:
    return str(v or "").strip()[:n]


async def async_setup_app(hass: HomeAssistant) -> None:
    """Carica i telefoni e registra indirizzo, servizio e comandi (una volta sola)."""
    data = hass.data.setdefault(DOMAIN, {})
    if "app_store" not in data:
        data["app_store"] = Store(hass, 1, STORE_APP)
        dati = await data["app_store"].async_load() or {}
        tel = {k: v for k, v in (dati.get("telefoni") or {}).items()
               if isinstance(v, dict) and TOKEN.match(str(v.get("token") or ""))}
        sil = {**SILENZIO_DEF, **(dati.get("silenzio") or {})}
        att = dati.get("attivita") if isinstance(dati.get("attivita"), dict) else {}
        att = {"tipi_off": [x for x in att.get("tipi_off") or [] if x in TIPI_ATTIVITA]}
        from .messaggi import carica   # 📨 messaggi delle automazioni anche sull'app (messaggi.py, 0.8.40)
        from .ricche import carica as carica_ricche   # 🔔 foto e pulsanti: le scelte (ricche.py, 0.8.41)
        data["app"] = {"telefoni": tel, "silenzio": sil, "attivita": att, "messaggi": carica(dati.get("messaggi")),
                       "ricche": carica_ricche(dati.get("ricche")), "livelli": scelte_livelli(dati.get("livelli"))}
    if not data.get("app_comandi"):
        data["app_comandi"] = True
        hass.http.register_view(NdujaAppTokenView())
        for cmd in (ws_app_telefoni, ws_app_prova, ws_app_togli, ws_app_silenzio, ws_app_livelli):
            websocket_api.async_register_command(hass, cmd)

    if not hass.services.has_service(DOMAIN, SERVIZIO):
        async def notifica(call: ServiceCall) -> ServiceResponse:
            persone, telefoni = call.data.get("persone") or [], call.data.get("telefoni") or []
            titolo, testo = call.data.get("titolo") or "", call.data["testo"]
            if call.data.get("tipo") == "messaggi":   # 📨 automazioni «solo sull'app» (messaggi.py, 0.8.50): testo di Telegram ripulito
                from .messaggi import destinatari_messaggio, pulisci
                titolo, testo = pulisci(titolo, 120), pulisci(testo) or testo.strip()[:600]
                if not persone and not telefoni:
                    persone, telefoni = destinatari_messaggio(hass, call.context)
            ids = destinatari(hass, persone, telefoni)
            if call.data.get("origine"):   # 🔔 chi riceve già questo varco con foto e pulsanti non lo riceve due volte (ricche.py)
                from .ricche import hanno_gia
                gia = hanno_gia(hass, call.data["origine"])
                ids = [i for i in ids if i not in gia]
            esiti = await invia_a(hass, ids, titolo[:120] or "'Nduja", testo[:600],
                                  call.data.get("pagina") or "home", bool(call.data.get("critico")), campi_ricchi(call.data),
                                  tipo=call.data.get("tipo") or None, livello=call.data.get("livello") or None)
            return {"inviate": sum(1 for e in esiti.values() if e == "ok"), "esiti": esiti}

        hass.services.async_register(DOMAIN, SERVIZIO, notifica, schema=vol.Schema({
            vol.Optional("titolo"): cv.string,                          # oltre 120 caratteri si taglia (0.8.50; prima si rifiutava)
            vol.Required("testo"): vol.All(cv.string, vol.Length(min=1)),   # oltre 600 caratteri si taglia (0.8.50)
            vol.Optional("pagina"): vol.Any(None, "", PAGINA),
            vol.Optional("critico"): cv.boolean,
            vol.Optional("persone"): vol.All(cv.ensure_list, [cv.entity_id]),
            vol.Optional("telefoni"): vol.All(cv.ensure_list, [cv.string]),
            # 🔔 notifiche ricche (0.8.41, app 0.15.0)
            vol.Optional("immagine"): vol.Any(None, "", vol.All(cv.string, vol.Length(max=300), vol.Match(IMMAGINE))),
            vol.Optional("telecamera"): vol.Any(None, "", vol.All(cv.string, vol.Length(max=120), vol.Match(TELECAMERA))),
            vol.Optional("categoria"): vol.Any(None, "", vol.In(CATEGORIE)),
            vol.Optional("azioni"): vol.Any(None, _azioni_schema),
            vol.Optional("origine"): vol.Any(None, "", cv.entity_id),
            # 🚨 livelli (0.8.43, app 0.21.0)
            vol.Optional("livello"): vol.Any(None, "", vol.In(LIVELLI)),
            vol.Optional("tipo"): vol.Any(None, "", vol.All(cv.string, vol.Match(TIPO))),
        }), supports_response=SupportsResponse.OPTIONAL)


async def async_remove_app(hass: HomeAssistant) -> None:
    """Integrazione rimossa: dimentico i telefoni."""
    await Store(hass, 1, STORE_APP).async_remove()
    data = hass.data.get(DOMAIN, {})
    data.pop("app_store", None)
    data.pop("app", None)
    hass.services.async_remove(DOMAIN, SERVIZIO)


# ---------------- registrazione dall'app ----------------
class NdujaAppTokenView(HomeAssistantView):
    """L'app «Nduja Casa» consegna il suo token delle notifiche. Serve l'accesso di Home Assistant (qualsiasi utente)."""

    url = f"/api/{DOMAIN}/app_token"
    name = f"api:{DOMAIN}:app_token"
    requires_auth = True

    async def post(self, request):
        hass: HomeAssistant = request.app["hass"]
        user = request.get(KEY_HASS_USER)
        if _dati(hass) is None or user is None:
            return self.json({"ok": False, "errore": "non pronto"}, status_code=503)
        try:
            b = await request.json()
        except ValueError:
            return self.json({"ok": False, "errore": "JSON non valido"}, status_code=400)
        if not isinstance(b, dict):
            return self.json({"ok": False, "errore": "JSON non valido"}, status_code=400)
        token = str(b.get("token") or "").lower()
        if not TOKEN.match(token):
            return self.json({"ok": False, "errore": "token non valido"}, status_code=400)
        pid = registra(hass, user.id, token, b)
        return self.json({"ok": True, "id": pid})


@callback
def registra(hass: HomeAssistant, uid: str, token: str, b: dict[str, Any]) -> str:
    """Salva (o aggiorna) il telefono e restituisce il suo id."""
    tel, ora = telefoni(hass), dt_util.utcnow().isoformat()
    nome = _testo(b.get("nome"), 60) or "iPhone"
    app = _testo(b.get("app"), 80)
    pid = next((k for k, v in tel.items() if v["token"] == token), None)
    if pid is None:   # token nuovo: forse è lo stesso telefono con un token cambiato da iOS
        pid = next((k for k, v in tel.items() if v.get("utente") == uid and v.get("nome") == nome and v.get("app") == app), None)
    nuovo = pid is None
    if nuovo:
        if len(tel) >= MAX_TELEFONI:   # pieno: tolgo quello visto meno di recente
            togli(hass, min(tel, key=lambda k: tel[k].get("visto") or ""))
        pid = uuid.uuid4().hex[:12]
        tel[pid] = {"creato": ora}
    prima = dict(tel[pid])
    tel[pid].update({
        "token": token, "nome": nome, "modello": _testo(b.get("modello"), 40), "app": app,
        "versione": _testo(b.get("versione"), 20),
        "ambiente": "sandbox" if b.get("ambiente") == "sandbox" else "production",
        "utente": uid, "visto": ora,
    })
    # ⏱️ attività in corso (app 0.13.0): token push-to-start e tipi accesi nell'app. Se i campi mancano l'app è più vecchia:
    # niente attività per questo telefono (e nessun cambiamento per chi non ha la 0.13.0)
    if "attivita_tipi" in b or "attivita_start" in b:
        avvio = str(b.get("attivita_start") or "").lower()
        tipi = b.get("attivita_tipi")
        tel[pid]["attivita_start"] = avvio if TOKEN.match(avvio) else None
        tel[pid]["attivita_tipi"] = [x for x in dict.fromkeys(tipi) if x in TIPI_ATTIVITA] if isinstance(tipi, list) else []
    else:
        for k in ("attivita_start", "attivita_tipi", "attivita"):
            tel[pid].pop(k, None)
    _salva(hass)
    if nuovo:
        async_dispatcher_send(hass, SEGNALE, "nuovo", pid)
    elif any(prima.get(k) != tel[pid][k] for k in ("nome", "modello", "versione", "utente")):
        async_dispatcher_send(hass, SEGNALE, "cambiato", pid)
    return pid


@callback
def togli(hass: HomeAssistant, pid: str) -> bool:
    if telefoni(hass).pop(pid, None) is None:
        return False
    _salva(hass)
    async_dispatcher_send(hass, SEGNALE, "tolto", pid)
    return True


# ---------------- invio ----------------
def _in_silenzio(hass: HomeAssistant) -> bool:
    s = (_dati(hass) or {}).get("silenzio") or {}
    if not s.get("on") or not ORA.match(str(s.get("da"))) or not ORA.match(str(s.get("a"))):
        return False
    da, a = dtime.fromisoformat(s["da"]), dtime.fromisoformat(s["a"])
    ora = dt_util.now().time()
    return da <= ora < a if da <= a else (ora >= da or ora < a)   # «23:00–07:00» passa la mezzanotte


@callback
def destinatari(hass: HomeAssistant, persone: list[str], scelti: list[str]) -> list[str]:
    """Gli id dei telefoni: delle persone scelte (dal loro utente) e quelli scelti (id o notify.nduja_…). Nessuno = tutti."""
    tel = telefoni(hass)
    if not persone and not scelti:
        return list(tel)
    out: list[str] = []
    utenti = {st.attributes.get("user_id") for p in persone if (st := hass.states.get(p)) is not None} - {None}
    out += [k for k, v in tel.items() if v.get("utente") in utenti]
    per_entita = {v: k for k, v in entita(hass).items()} if any(s.startswith("notify.") for s in scelti) else {}
    for s in scelti:
        if s in tel:
            out.append(s)
        elif s in per_entita:
            out.append(per_entita[s])
    return [k for k in dict.fromkeys(out) if k in tel]


async def invia_a(hass: HomeAssistant, ids: list[str], titolo: str, testo: str, pagina: str = "home",
                  critico: bool = False, ricchi: dict[str, Any] | None = None, *, tipo: str | None = None,
                  livello: str | None = None) -> dict[str, str]:
    """Manda a più telefoni insieme: { id: "ok" | "tolto" | "errore: …" }."""
    if not ids:
        return {}
    esiti = await asyncio.gather(*(invia(hass, pid, titolo, testo, pagina, critico, ricchi, tipo=tipo, livello=livello) for pid in ids))
    return dict(zip(ids, esiti))


def corpo_livello(hass: HomeAssistant, critico: bool, tipo: str | None, livello: str | None) -> dict[str, Any]:
    """🚨 per i telefoni con l'app 0.21.0: livello, suono e critico che vanno al ponte. Nelle ore di silenzio le «normali» diventano
    «passive» e suonano solo le «critiche»; le «passive» non suonano mai."""
    liv, sil = livello_di(hass, tipo, livello, critico), _in_silenzio(hass)
    if sil and liv == "normale":
        liv = "passivo"
    return {"livello": liv, "critico": liv == "critico", "suono": liv == "critico" or (liv != "passivo" and not sil)}


async def invia(hass: HomeAssistant, pid: str, titolo: str, testo: str, pagina: str = "home", critico: bool = False,
                ricchi: dict[str, Any] | None = None, *, tipo: str | None = None, livello: str | None = None) -> str:
    """Manda una notifica a un telefono passando dal ponte. "ok", "tolto" (app tolta dal telefono) o "errore: …".
    ricchi: immagine, telecamera, categoria, azioni (0.8.41): solo ai telefoni con l'app 0.15.0, agli altri la notifica di sempre.
    tipo, livello (0.8.43): solo ai telefoni con l'app 0.21.0; agli altri il corpo resta quello di prima (suono e critico)."""
    tel = telefoni(hass).get(pid)
    if tel is None:
        return "errore: telefono sconosciuto"
    corpo = {"token": tel["token"], "titolo": _testo(titolo, 120) or "'Nduja", "testo": _testo(testo, 600),
             "pagina": pagina or "home", "suono": critico or not _in_silenzio(hass), "gruppo": "avvisi", "critico": bool(critico)}
    if con_livelli(tel):
        corpo.update(corpo_livello(hass, critico, tipo, livello))
    if ricchi and ricco(tel):
        corpo.update(campi_ricchi(ricchi))
    try:
        async with async_get_clientsession(hass).post(PONTE_NOTIFICHE, json=corpo,
                                                     timeout=aiohttp.ClientTimeout(total=TEMPO_S)) as r:
            stato = r.status
            testo = await r.text()
            try:
                risposta = json.loads(testo)
            except ValueError:   # pagina d'errore di Netlify (il ponte si è bloccato), non la sua risposta
                risposta = {"errore": f"il ponte non risponde bene (HTTP {stato})"}
    except (aiohttp.ClientError, asyncio.TimeoutError) as err:
        stato, risposta = 0, {"errore": str(err) or type(err).__name__}
    if stato == 410:
        _LOGGER.info("'Nduja: l'app non c'è più sul telefono «%s», lo dimentico", tel.get("nome"))
        togli(hass, pid)
        return "tolto"
    if stato == 200:
        esito = "ok"
    else:
        motivo = risposta.get("errore") if isinstance(risposta, dict) else None
        esito = "errore: " + (_testo(motivo, 80) or (str(stato) if stato else "rete"))
        _LOGGER.warning("'Nduja: notifica al telefono «%s» non consegnata (%s)", tel.get("nome"), esito[8:])
    if pid in telefoni(hass):
        tel["ultimo"] = {"quando": dt_util.utcnow().isoformat(), "esito": esito}
        _salva(hass)
        async_dispatcher_send(hass, SEGNALE, "cambiato", pid)
    return esito


# ---------------- plancia: ⚙️ Impostazioni ----------------
def _puo(connection, tel: dict[str, Any]) -> bool:
    return connection.user.is_admin or tel.get("utente") == connection.user.id


def _pronto(hass: HomeAssistant, connection, msg) -> bool:
    if _dati(hass) is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return False
    return True


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_telefoni"})
@websocket_api.async_response
async def ws_app_telefoni(hass: HomeAssistant, connection, msg) -> None:
    """I telefoni con l'app: un amministratore li vede tutti, gli altri solo i propri. Mai il token."""
    if not _pronto(hass, connection, msg):
        return
    nomi = {u.id: u.name for u in await hass.auth.async_get_users()}
    ent = entita(hass)
    out = []
    for pid, v in telefoni(hass).items():
        if not _puo(connection, v):
            continue
        out.append({"id": pid, "nome": v.get("nome"), "modello": v.get("modello"), "versione": v.get("versione"),
                    "ambiente": v.get("ambiente"), "utente": nomi.get(v.get("utente"), ""), "mio": v.get("utente") == connection.user.id,
                    "creato": v.get("creato"), "visto": v.get("visto"), "ultimo": v.get("ultimo"), "entita": ent.get(pid),
                    "ricco": ricco(v),   # 🔔 app 0.15.0: foto e pulsanti (0.8.41)
                    "livelli": con_livelli(v),   # 🚨 app 0.21.0: critici, urgenti, passivi (0.8.43)
                    # ⏱️ attività in corso: None = app più vecchia della 0.13.0 (mai i token)
                    "attivita": None if not isinstance(v.get("attivita_tipi"), list) else {
                        "on": not v.get("attivita_no"), "remoto": bool(v.get("attivita_start")), "tipi": v["attivita_tipi"],
                        "in_corso": sum(1 for r in (v.get("attivita") or {}).values() if not r.get("chiusa"))}})
    out.sort(key=lambda x: (not x["mio"], str(x["nome"]).lower()))
    from .attivita import riassunto   # qui per non legare i due moduli all'avvio
    connection.send_result(msg["id"], {"telefoni": out, "silenzio": (_dati(hass) or {}).get("silenzio"), "attivita": riassunto(hass),
                                       "ricche": True,   # 🔔 0.8.41: il servizio conosce «origine» e i campi ricchi
                                       # 🚨 0.8.43: il servizio conosce «tipo» e «livello»; scelte di un amministratore e predefiniti
                                       "livelli": {"scelte": (_dati(hass) or {}).get("livelli") or {}, "predefiniti": LIVELLI_DEF}})


@callback
def entita(hass: HomeAssistant) -> dict[str, str]:
    """{ id del telefono: entità notify } dal registro delle entità."""
    out = {}
    for e in er.async_get(hass).entities.values():
        if e.platform == DOMAIN and e.domain == "notify" and "_app_" in (e.unique_id or ""):
            out[e.unique_id.rsplit("_app_", 1)[1]] = e.entity_id
    return out


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_prova", vol.Required("telefono"): ID,
                                  vol.Optional("titolo"): vol.All(str, vol.Length(max=120)),
                                  vol.Optional("testo"): vol.All(str, vol.Length(max=600)),
                                  vol.Optional("livello"): vol.In(LIVELLI)})
@websocket_api.async_response
async def ws_app_prova(hass: HomeAssistant, connection, msg) -> None:
    """«Manda una prova» a un telefono (il proprio, o qualsiasi per un amministratore)."""
    if not _pronto(hass, connection, msg):
        return
    tel = telefoni(hass).get(msg["telefono"])
    if tel is None or not _puo(connection, tel):
        connection.send_error(msg["id"], "not_found", "telefono non trovato")
        return
    it = str(hass.config.language or "it").lower().startswith("it")
    esito = await invia(hass, msg["telefono"], msg.get("titolo") or "🌶️ 'Nduja",
                        msg.get("testo") or ("Prova riuscita: le notifiche arrivano anche ad app chiusa." if it
                                             else "Test worked: notifications arrive even with the app closed."), "impostazioni",
                        livello=msg.get("livello") or "normale")
    connection.send_result(msg["id"], {"esito": esito})


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_togli", vol.Required("telefono"): ID})
@callback
def ws_app_togli(hass: HomeAssistant, connection, msg) -> None:
    """Togli un telefono (il proprio, o qualsiasi per un amministratore). Se l'app si riapre, si registra di nuovo."""
    if not _pronto(hass, connection, msg):
        return
    tel = telefoni(hass).get(msg["telefono"])
    if tel is None or not _puo(connection, tel):
        connection.send_error(msg["id"], "not_found", "telefono non trovato")
        return
    togli(hass, msg["telefono"])
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_silenzio", vol.Required("on"): bool,
                                  vol.Required("da"): vol.All(str, vol.Match(ORA)), vol.Required("a"): vol.All(str, vol.Match(ORA))})
@callback
def ws_app_silenzio(hass: HomeAssistant, connection, msg) -> None:
    """Ore di silenzio per tutta la casa (amministratori): le notifiche arrivano senza suono, tranne quelle critiche."""
    if not _pronto(hass, connection, msg):
        return
    _dati(hass)["silenzio"] = {"on": msg["on"], "da": msg["da"], "a": msg["a"]}
    _salva(hass)
    connection.send_result(msg["id"], {"silenzio": _dati(hass)["silenzio"]})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_livelli",
                                  vol.Required("scelte"): {vol.In(list(LIVELLI_DEF)): vol.In(LIVELLI)}})
@callback
def ws_app_livelli(hass: HomeAssistant, connection, msg) -> None:
    """🚨 Livelli per tipo di avviso, per tutta la casa (amministratori). Si salvano solo quelli diversi dal predefinito."""
    if not _pronto(hass, connection, msg):
        return
    _dati(hass)["livelli"] = {k: v for k, v in msg["scelte"].items() if LIVELLI_DEF.get(k) != v}
    _salva(hass)
    connection.send_result(msg["id"], {"scelte": _dati(hass)["livelli"], "predefiniti": LIVELLI_DEF})
