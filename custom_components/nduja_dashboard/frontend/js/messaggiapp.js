/* 'Nduja Dashboard — 📨 «Solo sull'app» (0.8.50): come cambia un'automazione che manda messaggi, e come si controlla che sia tornata uguale.
   Modulo senza dipendenze (lo usa appnotifiche.js e lo prova tools/mock/ponte/test_messaggi_app.py col Home Assistant vero).
   converti(cfg, nome): una COPIA della configurazione (quella di /api/config/automation/config/<id>) in cui ogni azione di messaggio
   (Telegram, notify…, gli stessi di DOMINI in messaggi.py) diventa nduja_dashboard.notifica_app con lo stesso testo e lo stesso titolo.
   Il resto resta com'è, nello stesso ordine. Se anche una sola azione di messaggio non si può cambiare con certezza (testo dentro un
   modello, nome dell'azione con un modello, risposta usata dopo) non si cambia niente: torna { problemi }.
   Dalla 0.8.52 si rifiuta anche quando spostandola si perderebbe qualcosa (pulsanti, foto, menu del bot, comandi al telefono, link): le stesse
   regole di esamina() in messaggi.py, che le dice prima alla pagina («fermo»). Gli annunci vocali (Alexa…) restano al loro posto.
   uguali(a, b): stessa configurazione (l'ordine delle chiavi non conta). */

export const AZIONE_APP = "nduja_dashboard.notifica_app";
/* come messaggi.py: dominio → servizi che mandano un messaggio (null = tutti, tranne SALTA) */
const DOMINI = { notify: null, telegram_bot: ["send_message"], whatsapp: ["send_message"] };
const SALTA = { notify: ["persistent_notification"] };
/* dentro un'azione queste chiavi non contengono altre azioni: non ci entro */
const NON_AZIONI = new Set(["data", "data_template", "target", "variables", "if", "conditions", "condition", "while", "until",
  "wait_template", "value_template", "event_data", "wait_for_trigger", "triggers", "trigger", "metadata", "response_variable"]);
/* chiavi dell'azione di messaggio che non passano alla nuova (il resto, alias, enabled, continue_on_error…, resta) */
const VIA = new Set(["action", "service", "data", "data_template", "target", "entity_id", "metadata"]);

export function eMessaggio(a) {
  if (typeof a !== "string" || a.split(".").length !== 2 || a.includes("{")) return false;
  const [d, s] = a.split(".");
  if (!(d in DOMINI) || (SALTA[d] || []).includes(s) || s.startsWith("nduja")) return false;
  return DOMINI[d] === null || DOMINI[d].includes(s);
}
/** il messaggio va già all'app (entità notify.nduja_…)? */
function versoNduja(x) {
  if (!x || typeof x !== "object") return false;
  const e = x.entity_id, L = typeof e === "string" ? [e] : Array.isArray(e) ? e : [];
  return L.some(v => typeof v === "string" && v.startsWith("notify.nduja_")) || versoNduja(x.target) || versoNduja(x.data);
}
/* le stesse regole di messaggi.py (0.8.52) */
const VOCE = /^(alexa|tts|google_assistant)|_(announce|speak)$/;
const BOT = /telegram_(callback|command|text|attachment)\b|telegram_bot\.(answer_|edit_|delete_|leave_|set_message)|\bevent\.\w*(telegram|update_event)/;
const FOTO_SERVIZI = /^telegram_bot\.send_(photo|video|animation|document|sticker|voice|video_note|media_group|location|poll|chat_action)$/;
const PULSANTI = ["inline_keyboard", "keyboard", "reply_markup", "actions"], LINK = ["url", "clickAction", "uri"];
const FILE = ["photo", "image", "video", "document", "attachment", "attachments", "file", "audio", "images", "animation"];
const COMANDI = /^(command_\w+|clear_notification|clear_badge|delete_alert|request_location_updates?|update_complications|update_widgets|remove_channel|TTS)$/;
const pieno = v => Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.keys(v).length > 0 : !!v;
/** un annuncio (Alexa, altoparlanti), non un messaggio al telefono? */
export function eVoce(az, a = {}) {
  const [d, s] = String(az).split(".");
  if (d !== "notify") return false;
  const ent = [a, a.target, a.data].flatMap(x => x && typeof x === "object" ? [].concat(x.entity_id ?? []) : []).filter(x => typeof x === "string" && x.startsWith("notify.")).map(x => x.slice(7));
  return VOCE.test(s || "") || (ent.length > 0 && ent.every(x => VOCE.test(x)));
}
const modello = v => typeof v === "string" && /\{[{%]/.test(v);

/** una sola azione: { nuova } | { problema } | null (non è un messaggio) */
function cambiaAzione(a, nome) {
  const az = a.action ?? a.service;
  if (typeof az === "string" && modello(az)) return { problema: "nome" };   // «action: "{{ … }}"»: non so cosa chiama
  if (typeof az === "string" && FOTO_SERVIZI.test(az)) return { problema: "foto" };
  if (!eMessaggio(az) || versoNduja(a)) return null;
  if (eVoce(az, a)) return { resta: true };
  if ("response_variable" in a) return { problema: "risposta" };
  const dati = a.data ?? a.data_template;
  if (dati == null || typeof dati !== "object" || Array.isArray(dati)) return { problema: "dati" };
  if (typeof dati.data === "string" && dati.data) return { problema: "dati" };   // un modello: può contenere pulsanti o foto
  const D = dati.data && typeof dati.data === "object" && !Array.isArray(dati.data) ? [dati, dati.data] : [dati];
  for (const [chiavi, p] of [[PULSANTI, "bottoni"], [FILE, "foto"], [LINK, "link"]]) if (D.some(x => chiavi.some(k => pieno(x[k])))) return { problema: p };
  const testo = dati.message;
  if (testo == null || testo === "" || typeof testo === "object") return { problema: "testo" };
  if (typeof testo === "string" && COMANDI.test(testo.trim())) return { problema: "comando" };
  const titolo = dati.title != null && dati.title !== "" && typeof dati.title !== "object" ? dati.title
    : typeof nome === "string" && nome && !modello(nome) ? nome.slice(0, 120) : null;
  const data = { testo: typeof testo === "string" ? testo : String(testo), ...(titolo != null ? { titolo: typeof titolo === "string" ? titolo : String(titolo) } : {}), tipo: "messaggi" };
  const out = {};
  let messi = false;
  for (const k of Object.keys(a)) {
    if (!VIA.has(k)) { out[k] = a[k]; continue; }
    if (!messi && (k === "action" || k === "service")) { out.action = AZIONE_APP; out.data = data; messi = true; }
  }
  return { nuova: out };
}

function giro(x, nome, st) {
  if (Array.isArray(x)) {
    /* lo stesso messaggio a due telefoni diventa uno solo: l'app lo manda già a tutti quelli scelti */
    const visti = new Set();
    return x.map(v => giro(v, nome, st)).filter(v => {
      if (v?.action !== AZIONE_APP || v.data?.tipo !== "messaggi") return true;
      const k = JSON.stringify([v.data, v.if, v.enabled]);
      return visti.has(k) ? false : visti.add(k);
    });
  }
  if (!x || typeof x !== "object") return x;
  const r = cambiaAzione(x, nome);
  if (r?.resta) return x;
  if (r?.problema) { st.problemi.push(r.problema); return x; }
  if (r?.nuova) { st.n++; st.prima.push(x.action ?? x.service); return r.nuova; }
  const out = {};
  for (const [k, v] of Object.entries(x)) out[k] = NON_AZIONI.has(k) ? v : giro(v, nome, st);
  return out;
}

/** { cfg, n, azioni } con n azioni cambiate, oppure { problemi: [...] } */
export function converti(cfg, nome) {
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return { problemi: ["config"] };
  const copia = JSON.parse(JSON.stringify(cfg)), st = { n: 0, problemi: [], prima: [] };
  const k = "actions" in copia ? "actions" : "action" in copia ? "action" : null;
  if (!k) return { problemi: ["config"] };
  if (BOT.test(JSON.stringify(copia))) return { problemi: ["bot"] };
  copia[k] = giro(copia[k], nome ?? copia.alias, st);
  if (st.problemi.length) return { problemi: [...new Set(st.problemi)] };
  return { cfg: copia, n: st.n, azioni: [...new Set(st.prima)].sort() };
}

const ordina = x => Array.isArray(x) ? x.map(ordina) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordina(x[k])])) : x;
/** stessa configurazione? (l'ordine delle chiavi non conta, quello delle azioni sì) */
export const uguali = (a, b) => JSON.stringify(ordina(a)) === JSON.stringify(ordina(b));
