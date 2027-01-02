"""📨 Messaggi delle automazioni anche sull'app «Nduja Casa» (0.8.40): la parte che sta in Home Assistant.

Chi ha automazioni (o script) che mandano messaggi con Telegram, l'app ufficiale o qualsiasi `notify` può riceverli anche
sull'app «Nduja Casa», scegliendo per automazione, senza toccarle.

Come: ascolto l'evento `call_service` dei domini che mandano messaggi (DOMINI qui sotto: un punto solo, facile da allargare).
Da chi arriva: un'automazione che parte manda l'evento `automation_triggered` con un suo contesto, e tutte le sue azioni
(anche dopo un ritardo) chiamano i servizi con quello stesso contesto; lo stesso per `script_started`. Quindi tengo per un po'
{ id del contesto: automazione o script }: per un'automazione che chiama uno script vale l'automazione (la prima che parte).
Se il contesto non porta a niente (Node-RED, AppDaemon, Strumenti per sviluppatori, altre integrazioni) è «Altri messaggi».

Scelte (amministratori, pagina 🔔 Notifiche → «Messaggi delle tue automazioni»), nello store dei telefoni:
data["app"]["messaggi"] = {
  "tutti": { on, persone, telefoni },                       # interruttore generale «Tutti i messaggi delle automazioni»
  "voci":  { automation.x | script.y | "altri": { on?, persone, telefoni } },   # on assente = segue «tutti» («altri» no)
  "visti": { automation.x | script.y | "altri": { nome, azione, quando } },    # quelle viste dal vivo
  "copie": { automation.x: { id, prima, dopo, azioni, quando, cambiata } } }     # «📱 Solo sull'app» (0.8.50), qui sotto
Di base tutto spento: senza scelte non parte niente. Persone e telefoni vuoti in una voce = quelli di «tutti» («A chi, di base»);
vuoti in «tutti» = tutti i telefoni con l'app.

📱 Solo sull'app (0.8.50, pagina «📨 Messaggi delle automazioni»): tre scelte per automazione. «Tutti e due» = la copia qui sopra
(on vero), «Telegram» = niente copia (on falso), «App» = l'automazione cambiata: le azioni di messaggio diventano
nduja_dashboard.notifica_app con lo stesso testo e titolo (tipo «messaggi»). La cambia la plancia con l'interfaccia di Home Assistant
(/api/config/automation/config/<id>, js/messaggiapp.js), quindi solo le automazioni in automations.yaml con un id. Prima di scrivere
salva qui la copia: «prima» (l'automazione com'era) e «dopo» (come l'ha scritta). Tornando indietro la plancia rilegge l'automazione:
se non è più uguale a «dopo» (cambiata a mano) non scrive niente e la segna «cambiata»; se è uguale rimette «prima» identica.

🛑 Quali restano dove sono (0.8.52, «fermo» nell'elenco): spostarle farebbe perdere qualcosa, quindi la pagina non lo propone e
js/messaggiapp.js si rifiuta (stesse regole, stessi nomi: le prova test_messaggi_app.py). «bot» = risponde ai comandi di Telegram o
lavora sulla chat, «bottoni» = messaggi con pulsanti, «foto» = manda anche foto, video o file, «voce» = solo annunci (Alexa…),
«comando» = comandi per il telefono, «link» = toccandola si apre una pagina, «dati»/«testo»/«nome»/«risposta» = non si può cambiare con certezza,
«script» e «yaml» = Home Assistant non le fa cambiare dall'interfaccia. Gli annunci vocali di un'automazione mista restano al loro posto.
«persi» = spostata con la 0.8.50 (che cambiava anche questi) e qualcosa si è perso: la pagina propone di rimetterla.

Non rimando: le automazioni create da 'Nduja (id «nduja_…»: hanno già la loro scelta in Home → Avvisi → 📱), i messaggi verso
le entità notify.nduja_… (sono già l'app) e lo stesso messaggio della stessa automazione entro 30 secondi (anti-raffica).
Testo: `message` (senza la formattazione Markdown/HTML di Telegram, al massimo 600 caratteri); titolo: `title` o il nome
dell'automazione. Niente foto né allegati per ora.
"""
from __future__ import annotations

import hashlib
import html
import logging
import re
import time
from typing import Any

import json

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_CALL_SERVICE
from homeassistant.core import Event, HomeAssistant, callback

from . import app_notifiche as an
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

# dominio → servizi che mandano un messaggio (None = tutti, tranne quelli di SALTA)
DOMINI: dict[str, tuple[str, ...] | None] = {
    "notify": None,                     # notify.mobile_app_…, notify.telegram, notify.send_message (entità notify), pushover, signal…
    "telegram_bot": ("send_message",),  # Telegram con l'integrazione telegram_bot
    "whatsapp": ("send_message",),      # integrazioni WhatsApp che usano questo nome
}
SALTA = {"notify": ("persistent_notification",)}   # le notifiche dentro Home Assistant non sono messaggi al telefono
ALTRI = "altri"
TUTTI = "tutti"
MAX_TESTO = 600
RAFFICA_S = 30
CONTESTI_MAX = 400
CONTESTO_S = 12 * 3600     # un'automazione con ritardi lunghi resta riconosciuta per mezza giornata
VISTI_MAX = 200
CHIAVE = re.compile(r"^(automation|script)\.[a-z0-9_]+$")
AUTOMAZIONE = re.compile(r"^automation\.[a-z0-9_]+$")
COPIE_MAX = 300
COPIA_MAX_BYTE = 200_000   # una configurazione d'automazione molto lunga; oltre non salvo (e quindi non cambio niente)
FILE_AUTOMAZIONI = "automations.yaml"   # quello che usa l'interfaccia di Home Assistant (config/automation)


def _cfg(hass: HomeAssistant) -> dict[str, Any] | None:
    d = an._dati(hass)
    return d.get("messaggi") if d else None


def carica(dati: dict[str, Any] | None) -> dict[str, Any]:
    """Dallo store (app_notifiche.py): solo campi validi."""
    d = dati if isinstance(dati, dict) else {}

    def regola(r: Any) -> dict[str, Any]:
        r = r if isinstance(r, dict) else {}
        out = {"persone": [str(x) for x in r.get("persone") or [] if isinstance(x, str)][:30],
               "telefoni": [str(x) for x in r.get("telefoni") or [] if isinstance(x, str)][:30]}
        if isinstance(r.get("on"), bool):
            out["on"] = r["on"]
        return out

    tutti = regola(d.get("tutti"))
    tutti["on"] = bool(tutti.get("on"))
    voci = {k: regola(v) for k, v in (d.get("voci") or {}).items() if k == ALTRI or CHIAVE.match(str(k))}
    visti = {k: v for k, v in (d.get("visti") or {}).items() if (k == ALTRI or CHIAVE.match(str(k))) and isinstance(v, dict)}
    copie = {k: v for k, v in (d.get("copie") or {}).items()
             if AUTOMAZIONE.match(str(k)) and isinstance(v, dict) and isinstance(v.get("prima"), dict) and isinstance(v.get("dopo"), dict)
             and isinstance(v.get("id"), str)}
    return {"tutti": tutti, "voci": voci, "visti": visti, "copie": copie}


def e_messaggio(dominio: str, servizio: str) -> bool:
    if dominio not in DOMINI or servizio in SALTA.get(dominio, ()):
        return False
    ok = DOMINI[dominio]
    return (ok is None or servizio in ok) and not servizio.startswith("nduja")


def _verso_nduja(dati: Any) -> bool:
    """Il messaggio va già all'app (entità notify.nduja_…)?"""
    if not isinstance(dati, dict):
        return False
    ent = dati.get("entity_id")
    for x in [ent] if isinstance(ent, str) else ent if isinstance(ent, list) else []:
        if isinstance(x, str) and x.startswith("notify.nduja_"):
            return True
    return isinstance(dati.get("target"), dict) and _verso_nduja(dati["target"])


# ---------- testo: via la formattazione di Telegram ----------
_TAG = re.compile(r"<[^>]{1,200}>")
_LINK = re.compile(r"\[([^\]\n]{1,300})\]\((?:[^)\s]{1,500})\)")
_COPPIE = re.compile(r"(?<![\w\\])(\*\*|__|\|\||[*_~`])(?=\S)(.+?)(?<=\S)\1(?![\w])", re.S)
_CODICE = re.compile(r"```[a-zA-Z0-9_+-]*\n?(.*?)```", re.S)
_ESCAPE = re.compile(r"\\([_*\[\]()~`>#+\-=|{}.!\\])")


def pulisci(v: Any, n: int = MAX_TESTO) -> str:
    """Testo semplice da un messaggio di Telegram (Markdown, MarkdownV2 o HTML) o di qualsiasi notify."""
    if v is None:
        return ""
    s = str(v)
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = _TAG.sub("", s)
    s = html.unescape(s)
    s = _CODICE.sub(r"\1", s)
    s = _LINK.sub(r"\1", s)
    for _ in range(3):   # coppie annidate: *_grassetto corsivo_*
        nuovo = _COPPIE.sub(r"\2", s)
        if nuovo == s:
            break
        s = nuovo
    s = _ESCAPE.sub(r"\1", s)
    s = re.sub(r"[ \t]+\n", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    if len(s) > n:
        s = s[: n - 1].rstrip() + "…"
    return s


# ---------- da chi arriva ----------
class Messaggi:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.contesti: dict[str, tuple[str, str, float]] = {}   # id del contesto → (entità, nome, quando)
        self.raffica: dict[tuple[str, str], float] = {}

    @callback
    def avvio(self, ev: Event) -> None:
        """automation_triggered / script_started: ricordo chi ha questo contesto (la prima vince)."""
        eid = ev.data.get("entity_id")
        if not isinstance(eid, str) or ev.context.id in self.contesti:
            return
        ora = time.monotonic()
        self.contesti[ev.context.id] = (eid, str(ev.data.get("name") or eid), ora)
        if len(self.contesti) > CONTESTI_MAX:
            for k in [k for k, v in self.contesti.items() if ora - v[2] > CONTESTO_S] or list(self.contesti)[: len(self.contesti) - CONTESTI_MAX]:
                self.contesti.pop(k, None)

    def chi(self, ev: Event) -> tuple[str, str] | None:
        x = self.contesti.get(ev.context.id)
        if x is None and ev.context.parent_id:
            x = self.contesti.get(ev.context.parent_id)
        if x is None or time.monotonic() - x[2] > CONTESTO_S:
            return None
        return x[0], x[1]

    @callback
    def servizio(self, ev: Event) -> None:
        dom, srv = str(ev.data.get("domain") or ""), str(ev.data.get("service") or "")
        if not e_messaggio(dom, srv):
            return
        M, tel = _cfg(self.hass), an.telefoni(self.hass)
        if M is None or not tel:   # senza telefoni con l'app non faccio niente (nemmeno ricordare)
            return
        sd = ev.data.get("service_data") or {}
        if _verso_nduja(sd) or (dom == "notify" and srv.startswith("nduja")):
            return
        c = self.chi(ev)
        if c and _di_nduja(self.hass, c[0]):
            return
        chiave, nome = c if c else (ALTRI, "")
        self._visto(M, chiave, nome, f"{dom}.{srv}")
        regola = regola_di(M, chiave)
        if not regola.get("on"):
            return
        testo = pulisci(sd.get("message"))
        if not testo:
            return
        titolo = pulisci(sd.get("title"), 120) or nome or "Home Assistant"
        impronta = hashlib.sha1(f"{titolo}\n{testo}".encode()).hexdigest()
        ora = time.monotonic()
        if ora - self.raffica.get((chiave, impronta), -1e9) < RAFFICA_S:
            return
        self.raffica = {k: v for k, v in self.raffica.items() if ora - v < RAFFICA_S}
        self.raffica[(chiave, impronta)] = ora
        ids = an.destinatari(self.hass, regola.get("persone") or [], regola.get("telefoni") or [])
        if ids:
            self.hass.async_create_task(an.invia_a(self.hass, ids, titolo, testo, "home", False, tipo="messaggi"), "nduja messaggio all'app")

    def _visto(self, M: dict[str, Any], chiave: str, nome: str, azione: str) -> None:
        V = M["visti"]
        prima = V.get(chiave) or {}
        azioni = list(dict.fromkeys([*(prima.get("azioni") or []), azione]))[-5:]
        V[chiave] = {"nome": nome or prima.get("nome") or "", "azioni": azioni, "quando": time.time()}
        if len(V) > VISTI_MAX:
            for k in sorted(V, key=lambda k: V[k].get("quando") or 0)[: len(V) - VISTI_MAX]:
                V.pop(k, None)
        an.salva(self.hass)


def regola_di(M: dict[str, Any], chiave: str) -> dict[str, Any]:
    """La regola che vale per una voce: la sua se ha scelto acceso/spento, altrimenti quella generale («Altri»: solo la sua).
    Senza persone né telefoni suoi, i destinatari sono quelli di base (0.8.55.1)."""
    v = M["voci"].get(chiave) or {}
    if "on" in v:
        if v.get("persone") or v.get("telefoni"):
            return v
        return {**v, "persone": M["tutti"].get("persone") or [], "telefoni": M["tutti"].get("telefoni") or []}
    if chiave == ALTRI:
        return {"on": False}
    return M["tutti"]


def _di_nduja(hass: HomeAssistant, eid: str) -> bool:
    """Automazione creata da 'Nduja (id «nduja_…»)?"""
    st = hass.states.get(eid)
    return bool(st and str(st.attributes.get("id") or "").startswith("nduja"))


# ---------- quali automazioni e script mandano messaggi (dai loro config) ----------
def _azioni(cfg: Any, out: set[str], prof: int = 0) -> None:
    if prof > 40:
        return
    if isinstance(cfg, dict):
        for k in ("action", "service"):
            a = cfg.get(k)
            if isinstance(a, str) and a.count(".") == 1 and "{" not in a:
                dom, srv = a.split(".")
                if e_messaggio(dom, srv) and not _verso_nduja(cfg.get("target")) and not _verso_nduja(cfg.get("data")) and not _verso_nduja(cfg):
                    out.add(a)
        for v in cfg.values():
            if isinstance(v, (dict, list)):
                _azioni(v, out, prof + 1)
    elif isinstance(cfg, list):
        for v in cfg:
            _azioni(v, out, prof + 1)


@callback
def trova(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Automazioni e script che hanno azioni di messaggio: [{ chiave, nome, tipo, azioni }]."""
    out = []
    for dom in ("automation", "script"):
        comp = hass.data.get(dom)
        for st in hass.states.async_all(dom):
            if dom == "automation" and str(st.attributes.get("id") or "").startswith("nduja"):
                continue
            try:
                ent = comp.get_entity(st.entity_id) if comp is not None else None
            except Exception:   # noqa: BLE001 — versioni diverse di Home Assistant
                ent = None
            cfg = getattr(ent, "raw_config", None)
            trovate: set[str] = set()
            _azioni(cfg, trovate)
            if trovate:
                out.append({"chiave": st.entity_id, "nome": st.name, "tipo": dom, "azioni": sorted(trovate), "fermo": esamina(cfg)["fermo"]})
    return out


# ---------- 🛑 quali restano dove sono (0.8.52): stesse regole di js/messaggiapp.js ----------
VOCE = re.compile(r"^(alexa|tts|google_assistant)|_(announce|speak)$")
BOT = re.compile(r"telegram_(callback|command|text|attachment)\b|telegram_bot\.(answer_|edit_|delete_|leave_|set_message)|\bevent\.\w*(telegram|update_event)")
FOTO_SERVIZI = re.compile(r"^telegram_bot\.send_(photo|video|animation|document|sticker|voice|video_note|media_group|location|poll|chat_action)$")
PULSANTI = ("inline_keyboard", "keyboard", "reply_markup", "actions")
FILE = ("photo", "image", "video", "document", "attachment", "attachments", "file", "audio", "images", "animation")
LINK = ("url", "clickAction", "uri")
COMANDI = re.compile(r"^(command_\w+|clear_notification|clear_badge|delete_alert|request_location_updates?|update_complications|update_widgets|remove_channel|TTS)$")
NON_AZIONI = {"data", "data_template", "target", "variables", "if", "conditions", "condition", "while", "until", "wait_template",
              "value_template", "event_data", "wait_for_trigger", "triggers", "trigger", "metadata", "response_variable"}


def _modello(v: Any) -> bool:
    return isinstance(v, str) and re.search(r"\{[{%]", v) is not None


def _entita(a: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for x in (a, a.get("target"), a.get("data")):
        e = x.get("entity_id") if isinstance(x, dict) else None
        out += [e] if isinstance(e, str) else [y for y in e if isinstance(y, str)] if isinstance(e, list) else []
    return out


def e_voce(az: str, a: dict[str, Any]) -> bool:
    """Un annuncio (Alexa, altoparlanti), non un messaggio al telefono?"""
    dom, srv = az.split(".")
    if dom != "notify":
        return False
    ent = [x.split(".", 1)[-1] for x in _entita(a) if x.startswith("notify.")]
    return bool(VOCE.search(srv)) or bool(ent and all(VOCE.search(x) for x in ent))


def _guarda(x: Any, st: dict[str, Any], prof: int = 0) -> None:
    if prof > 40:
        return
    if isinstance(x, list):
        for v in x:
            _guarda(v, st, prof + 1)
        return
    if not isinstance(x, dict):
        return
    az = x.get("action", x.get("service"))
    if isinstance(az, str):
        if _modello(az):
            st["perche"].append("nome")
            return
        if FOTO_SERVIZI.match(az):
            st["perche"].append("foto")
            return
        if az.count(".") == 1 and e_messaggio(*az.split(".")) and not _verso_nduja(x) and not _verso_nduja(x.get("data")):
            if e_voce(az, x):
                st["voce"] += 1
                return
            st["n"] += 1
            p = _perche_azione(x)
            if p:
                st["perche"].append(p)
            return
    for k, v in x.items():
        if k not in NON_AZIONI:
            _guarda(v, st, prof + 1)


def _perche_azione(a: dict[str, Any]) -> str:
    if "response_variable" in a:
        return "risposta"
    d = a.get("data", a.get("data_template"))
    if not isinstance(d, dict):
        return "dati"
    dentro = d.get("data")
    if isinstance(dentro, str) and dentro:   # «data» in un modello: può contenere pulsanti o foto
        return "dati"
    tutti = [d, dentro] if isinstance(dentro, dict) else [d]
    for chiavi, p in ((PULSANTI, "bottoni"), (FILE, "foto"), (LINK, "link")):
        if any(x.get(k) for x in tutti for k in chiavi):
            return p
    testo = d.get("message")
    if testo is None or testo == "" or isinstance(testo, (dict, list)):
        return "testo"
    return "comando" if isinstance(testo, str) and COMANDI.match(testo.strip()) else ""


def esamina(cfg: Any) -> dict[str, Any]:
    """{ n: messaggi al telefono, voce: annunci, fermo: perché non si sposta ("" = si può) } di una configurazione."""
    st: dict[str, Any] = {"n": 0, "voce": 0, "perche": []}
    if isinstance(cfg, dict):
        _guarda(cfg.get("actions", cfg.get("action", cfg.get("sequence"))), st)
    if BOT.search(json.dumps(cfg, default=str, ensure_ascii=False)):
        st["perche"].insert(0, "bot")
    fermo = next(iter(st["perche"]), "") or ("voce" if st["voce"] and not st["n"] else "")
    return {"n": st["n"], "voce": st["voce"], "fermo": fermo}


# ---------- 📱 solo sull'app (0.8.50) ----------
def _ids_file(path: str) -> set[str]:
    """Gli id delle automazioni in automations.yaml (quelle che l'interfaccia di Home Assistant sa cambiare). Errori = nessuna."""
    try:
        from homeassistant.util.yaml import load_yaml
        dati = load_yaml(path)
    except Exception:   # noqa: BLE001 — file mancante, rotto o con tag strani: niente «App»
        return set()
    return {str(a["id"]) for a in dati if isinstance(a, dict) and a.get("id") is not None} if isinstance(dati, list) else set()


async def modificabili(hass: HomeAssistant) -> set[str]:
    return await hass.async_add_executor_job(_ids_file, hass.config.path(FILE_AUTOMAZIONI))


def _modo(M: dict[str, Any], k: str) -> str:
    if k in M["copie"]:
        return "app"
    return "entrambi" if regola_di(M, k).get("on") else "telegram"


def destinatari_messaggio(hass: HomeAssistant, contesto: Any) -> tuple[list[str], list[str]]:
    """Per nduja_dashboard.notifica_app con tipo «messaggi» senza destinatari (le automazioni «solo sull'app»): a chi sceglie la
    pagina per quell'automazione, o per «Tutti». Così cambiando «a chi» nella plancia non serve riscrivere l'automazione."""
    M, m = _cfg(hass), hass.data.get(DOMAIN, {}).get("messaggi")
    if M is None or m is None:
        return [], []
    c = m.chi(type("C", (), {"context": contesto})())
    v = (M["voci"].get(c[0]) or {}) if c else {}
    r = v if v.get("persone") or v.get("telefoni") else M["tutti"]
    return list(r.get("persone") or []), list(r.get("telefoni") or [])


# ---------- plancia ----------
def _elenco(hass: HomeAssistant, M: dict[str, Any], ids: set[str] | None = None) -> dict[str, Any]:
    voci = {v["chiave"]: v for v in trova(hass)}
    for k, c in M["copie"].items():   # «solo sull'app»: non mandano più messaggi di Telegram, ma restano nell'elenco
        st = hass.states.get(k)
        x = voci.setdefault(k, {"chiave": k, "nome": st.name if st else str(c["prima"].get("alias") or k), "tipo": "automation", "azioni": []})
        x["azioni"] = sorted(set(x["azioni"]) | set(c.get("azioni") or []))
    for k, v in M["visti"].items():
        if k == ALTRI:
            continue
        st = hass.states.get(k)
        if st is None or _di_nduja(hass, k):
            continue
        x = voci.setdefault(k, {"chiave": k, "nome": st.name, "tipo": k.split(".")[0], "azioni": []})
        x["azioni"] = sorted(set(x["azioni"]) | set(v.get("azioni") or []))
    out = []
    for k, x in voci.items():
        r, vista = M["voci"].get(k) or {}, M["visti"].get(k) or {}
        st, c = hass.states.get(k), M["copie"].get(k)
        cid = str(st.attributes.get("id")) if st is not None and st.attributes.get("id") is not None else None
        modificabile = x["tipo"] == "automation" and bool(cid and ids is not None and cid in ids)
        prima = esamina(c["prima"]) if c else None
        fermo = prima["fermo"] if prima else "script" if x["tipo"] == "script" else x.get("fermo") or ("" if modificabile else "yaml")
        persi = (prima["fermo"] or ("voce" if prima["voce"] and not esamina(c["dopo"])["voce"] else "")) if prima else ""
        out.append({**x, "on": bool(regola_di(M, k).get("on")), "scelta": r.get("on"), "persone": r.get("persone") or [],
                    "telefoni": r.get("telefoni") or [], "visto": vista.get("quando"), "modo": _modo(M, k),
                    "id": c["id"] if c else cid, "modificabile": modificabile, "fermo": fermo, "persi": persi,
                    "copia": {"quando": c.get("quando"), "cambiata": bool(c.get("cambiata"))} if c else None})
    out.sort(key=lambda x: (x["tipo"] != "automation", str(x["nome"]).lower()))
    r, vista = M["voci"].get(ALTRI) or {}, M["visti"].get(ALTRI) or {}
    altri = {"chiave": ALTRI, "on": bool(r.get("on")), "persone": r.get("persone") or [], "telefoni": r.get("telefoni") or [],
             "azioni": vista.get("azioni") or [], "visto": vista.get("quando")}
    return {"tutti": M["tutti"], "voci": out, "altri": altri, "domini": sorted(DOMINI),
            "solo_app": sum(1 for v in out if v["modo"] == "app")}


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/app_messaggi"})
@websocket_api.async_response
async def ws_app_messaggi(hass: HomeAssistant, connection, msg) -> None:
    """L'elenco per la pagina 📨: automazioni e script che mandano messaggi, con le scelte e quali si possono cambiare."""
    M = _cfg(hass)
    if M is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    connection.send_result(msg["id"], _elenco(hass, M, await modificabili(hass)))


async def _salva_subito(hass: HomeAssistant) -> None:
    """La copia deve essere sul disco prima che la plancia cambi l'automazione (non dopo due secondi)."""
    store, d = hass.data.get(DOMAIN, {}).get("app_store"), an._dati(hass)
    if store is not None and d is not None:
        await store.async_save(d)


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/app_messaggi_copia",
    vol.Required("chiave"): vol.Match(AUTOMAZIONE),
    vol.Required("azione"): vol.In(("leggi", "salva", "togli", "cambiata")),
    vol.Optional("config_id"): vol.All(str, vol.Length(min=1, max=200)),   # l'id dell'automazione («id» è già del messaggio)
    vol.Optional("prima"): dict,
    vol.Optional("dopo"): dict,
    vol.Optional("azioni"): vol.All([vol.All(str, vol.Length(max=120))], vol.Length(max=20)),
})
@websocket_api.async_response
async def ws_app_messaggi_copia(hass: HomeAssistant, connection, msg) -> None:
    """📱 La copia di un'automazione «solo sull'app»: leggi, salva (prima di cambiarla; mai sopra una che c'è già),
    togli (dopo averla rimessa com'era) o segna «cambiata a mano»."""
    M = _cfg(hass)
    if M is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    k, cosa, C = msg["chiave"], msg["azione"], M["copie"]
    if cosa == "leggi":
        connection.send_result(msg["id"], C.get(k))
        return
    if cosa == "salva":
        if k in C:
            connection.send_error(msg["id"], "esiste", "C'è già una copia di questa automazione")
            return
        if not all(c in msg for c in ("config_id", "prima", "dopo")):
            connection.send_error(msg["id"], "invalid_format", "Mancano config_id, prima o dopo")
            return
        if len(C) >= COPIE_MAX or len(json.dumps([msg["prima"], msg["dopo"]], default=str)) > COPIA_MAX_BYTE:
            connection.send_error(msg["id"], "troppo", "Troppo grande per salvarne la copia")
            return
        C[k] = {"id": msg["config_id"], "prima": msg["prima"], "dopo": msg["dopo"], "azioni": msg.get("azioni") or [],
                "quando": time.time(), "cambiata": False}
    elif cosa == "togli":
        C.pop(k, None)
    elif k in C:
        C[k]["cambiata"] = True
    await _salva_subito(hass)
    connection.send_result(msg["id"], _elenco(hass, M, await modificabili(hass)))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/app_messaggi_scelte",
    vol.Optional("tutte"): bool,
    vol.Required("chiave"): vol.Any(TUTTI, ALTRI, vol.Match(CHIAVE)),
    vol.Optional("on"): vol.Any(None, bool),
    vol.Optional("persone"): vol.All([vol.All(str, vol.Match(r"^person\.[a-z0-9_]+$"))], vol.Length(max=30)),
    vol.Optional("telefoni"): vol.All([vol.All(str, vol.Match(r"^[0-9a-f]{12}$"))], vol.Length(max=30)),
})
@websocket_api.async_response
async def ws_app_messaggi_scelte(hass: HomeAssistant, connection, msg) -> None:
    """Accende o spegne una voce (on: None = torna a seguire «Tutti»), o sceglie a chi mandare.
    Con «tutti» e tutte: vero (i tasti «tutte su Telegram» / «tutte e due» della 0.8.50) le voci tornano a seguire «Tutti»."""
    M = _cfg(hass)
    if M is None:
        connection.send_error(msg["id"], "not_ready", "'Nduja non è pronta")
        return
    k = msg["chiave"]
    if k == TUTTI and msg.get("tutte"):
        for c in list(M["voci"]):
            if c != ALTRI:
                M["voci"][c].pop("on", None)
                if not M["voci"][c].get("persone") and not M["voci"][c].get("telefoni"):
                    M["voci"].pop(c)
    r = M["tutti"] if k == TUTTI else dict(M["voci"].get(k) or {})
    if "on" in msg:
        if k == TUTTI:
            r["on"] = bool(msg["on"])
        elif msg["on"] is None:
            r.pop("on", None)
        else:
            r["on"] = msg["on"]
    for c in ("persone", "telefoni"):
        if c in msg:
            r[c] = list(dict.fromkeys(msg[c]))
    if k != TUTTI:
        if "on" in r or r.get("persone") or r.get("telefoni"):
            M["voci"][k] = {"persone": r.get("persone") or [], "telefoni": r.get("telefoni") or [], **({"on": r["on"]} if "on" in r else {})}
        else:
            M["voci"].pop(k, None)
    an.salva(hass)
    connection.send_result(msg["id"], _elenco(hass, M, await modificabili(hass)))


async def async_setup_messaggi(hass: HomeAssistant) -> None:
    """Una volta sola: ascolto chi parte e i servizi che mandano messaggi; comandi della plancia."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("messaggi") is not None:
        return
    data["messaggi"] = m = Messaggi(hass)
    hass.bus.async_listen("automation_triggered", m.avvio)
    hass.bus.async_listen("script_started", m.avvio)
    hass.bus.async_listen(EVENT_CALL_SERVICE, m.servizio)
    for cmd in (ws_app_messaggi, ws_app_messaggi_scelte, ws_app_messaggi_copia):
        websocket_api.async_register_command(hass, cmd)
