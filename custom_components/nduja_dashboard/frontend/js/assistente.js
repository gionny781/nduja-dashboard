/* 'Nduja Dashboard — Assistente vocale: si parla o si scrive alla casa con Assist di Home Assistant.
   - Scrivere: conversation/process, con l'agente e la lingua della pipeline scelta e con conversation_id
     per tenere il filo del discorso (Home Assistant lo dimentica dopo qualche minuto di silenzio).
   - Parlare: assist_pipeline/run dal microfono del browser. L'audio va a Home Assistant come messaggi binari
     sulla websocket già aperta: primo byte = il numero che Home Assistant dà in «run-start», poi PCM a 16 bit,
     16 kHz, mono (microfono.js); un messaggio con il solo numero vuol dire «ho finito».
     Home Assistant capisce da solo quando hai smesso di parlare; si può anche toccare ■.
   - La risposta compare scritta e, se la pipeline ha una voce e l'utente lo vuole, si sente.
   0.8.35: 📜 regole della casa e 🧠 ricordi salvati in Home Assistant (assistente.py) e mandati all'IA come istruzioni in più
   (assistente_chiedi → conversation.async_converse con extra_system_prompt); 🔒 conferma prima di aprire, sbloccare, disinserire;
   🎛️ chip dei dispositivi toccati con ↶ Annulla per 60 s; ✨ «Com'è la casa?» (riassunto.js); ⏱️ comandi a tempo che parte Home Assistant.
   Anche le frasi dette passano dalla plancia: Home Assistant trascrive (stt), poi la frase segue la stessa strada di quelle scritte.
   Niente servizi esterni aggiunti dalla plancia: si parla solo con Home Assistant (che usa le pipeline
   configurate lì, anche con Gemini o OpenAI). Tutte le scelte sono di questo dispositivo:
   ⚙️ Impostazioni → Assistente vocale. */
import { S, ACT, CHG, UI, STRIP, FISSI, PAGES, AREAS, t, LOC, esc, sGet, sSet, ws, conn, toast, openSheet, render, sicuro,
  areasSorted, roomTemp, luci, allEnts, nmHA, nm, hhmm, svc, moreInfo, domain, isAdmin, attr, isOn } from "./core.js";
import { codicePerFrase, codiceVuole } from "./codice.js";
import { apri as apriLuce, dimmerabile } from "./luce.js";

/* ================= scelte (di questo dispositivo) ================= */
const BTN = ["tutti", "alto", "no"];
const asPipe = () => sGet("asPipe") || "";                                  // "" = la predefinita di Home Assistant
const asLang = () => sGet("asLang") || "";                                  // "" = automatica (quella della pipeline)
const asBtn = () => BTN.includes(sGet("asBtn")) ? sGet("asBtn") : "tutti";  // tutti | alto | no
const asVoce = () => sGet("asVoce") !== "0";                                // risposta letta ad alta voce
const asConf = () => sGet("asConf") !== "0";                               // 🔒 conferma prima di aprire e sbloccare (0.8.35)
const asFrasi = () => String(sGet("asFrasi") || "").split("\n").map(s => s.trim()).filter(Boolean).slice(0, 12);
const MAX_STORIA = 30;                 // messaggi tenuti sul dispositivo
const FILO = 5 * 60000;                // dopo 5 minuti di silenzio si ricomincia un discorso nuovo
const MAX_ASCOLTO = 30000;             // il microfono si chiude da solo dopo 30 secondi

/* ================= pipeline di Home Assistant ================= */
const PL = { v: null, t: 0, carica: false };
/** { pipelines: [...], preferred_pipeline } oppure { errore } (Assist non attivo); null mentre arriva */
function pipeline(forza) {
  if (!PL.carica && (forza || !PL.v || Date.now() - PL.t > 10 * 60000)) {
    PL.carica = true;
    ws({ type: "assist_pipeline/pipeline/list" })
      .then(r => { PL.v = { pipelines: r?.pipelines || [], preferred_pipeline: r?.preferred_pipeline || null }; })
      .catch(e => { PL.v = { pipelines: [], errore: e?.code || e?.message || "?" }; })
      .finally(() => { PL.t = Date.now(); PL.carica = false; render(); });
  }
  return PL.v;
}
const base = l => String(l || "").toLowerCase().split(/[-_]/)[0];
const lingueUguali = (a, b) => !!a && !!b && base(a) === base(b);
/** la pipeline da usare: quella scelta; se no la predefinita, oppure (con una lingua scelta) la prima di quella lingua */
function pipeScelta(auto) {
  const P = pipeline(), L = P?.pipelines || [];
  if (!L.length) return null;
  const sc = !auto && L.find(p => p.id === asPipe()); if (sc) return sc;
  const pref = L.find(p => p.id === P.preferred_pipeline) || L[0], lg = asLang();
  if (lg && !lingueUguali(pref.language, lg)) return L.find(p => lingueUguali(p.language, lg)) || pref;
  return pref;
}
/** la lingua della conversazione */
function lingua(p = pipeScelta()) {
  if (asLang()) return asLang();
  const c = p?.conversation_language;
  return c && c !== "*" ? c : p?.language || LOC.slice(0, 2);
}
const nomeLingua = l => { try { const n = new Intl.DisplayNames([LOC], { type: "language" }).of(l); return n ? n[0].toUpperCase() + n.slice(1) : l; } catch { return l; } };
/** nome dell'agente di conversazione (Home Assistant, Gemini, OpenAI…) */
function nomeAgente(p) {
  const e = p?.conversation_engine || "";
  if (!e || e === "homeassistant" || e === "conversation.home_assistant") return "Home Assistant";
  return S[e] ? nmHA(e) : "";   // agente senza entità: non invento un nome
}

/* ================= cronologia breve (solo su questo dispositivo) ================= */
function leggiStoria() { try { const L = JSON.parse(sGet("asStoria") || "[]"); return Array.isArray(L) ? L.filter(m => m && (m.sep || m.testo)).slice(-MAX_STORIA) : []; } catch { return []; } }
const V = { stato: "", msg: leggiStoria(), conv: null, convT: 0, nota: "", scrive: "", attesa: "" };
// stato: "" | "avvio" (accendo il microfono) | "ascolto" | "penso" | "attendo" (risposta scritta, arriva la voce) | "parla"
function salvaStoria() { V.msg = V.msg.slice(-MAX_STORIA); while (V.msg[0]?.sep) V.msg.shift(); sSet("asStoria", JSON.stringify(V.msg)); }
/* ts è anche l'identità del messaggio (✅ Sì / ↶ Annulla): mai due uguali, anche se arrivano nello stesso millisecondo */
function aggiungi(da, testo, x = {}) { if (!String(testo || "").trim()) return; const ts = Math.max(Date.now(), (V.msg[V.msg.length - 1]?.ts || 0) + 1); V.msg.push({ da, testo: String(testo).trim(), ts, ...x }); salvaStoria(); }
/** il discorso di adesso (null = nuovo) */
const filo = () => V.conv && Date.now() - V.convT < FILO ? V.conv : null;
function tieniFilo(id) { if (id) { V.conv = id; V.convT = Date.now(); } }
const testoRisposta = r => r?.speech?.plain?.speech || r?.speech?.ssml?.speech || "";

/* ================= regole, memoria e comandi a tempo: in Home Assistant (assistente.py, 0.8.35) ================= */
/* AS.v = { regole, ricordi: [{id, testo, data, chi}], comandi: [{id, frase, quando, pipeline, chi}] }; AS.manca = Home Assistant da riavviare */
const AS = { v: null, manca: false, carica: false, sub: false, t: 0 };
function casaAs(forza) {
  if (!AS.carica && conn && (forza || (!AS.v && !AS.manca) || (AS.manca && Date.now() - AS.t > 60000))) {
    AS.carica = true;
    ws({ type: "nduja_dashboard/assistente_get" })
      .then(r => { AS.v = r; AS.manca = false; abbonati(); })
      .catch(() => { AS.manca = true; })
      .finally(() => { AS.carica = false; AS.t = Date.now(); render(); });
  }
  return AS.v;
}
function abbonati() {
  if (AS.sub) return; AS.sub = true;
  conn.subscribeMessage(() => casaAs(true), { type: "nduja_dashboard/assistente_subscribe" }, { resubscribe: true }).catch(() => { AS.sub = false; });
}
async function asCmd(cmd, dati) { const r = await ws({ type: "nduja_dashboard/assistente_" + cmd, ...dati }); if (r?.ricordi) AS.v = r; render(); return r; }
const RICORDI_MAX = 50, COMANDI_MAX = 20, REGOLE_MAX = 2000;
/** l'agente della pipeline ha un'IA? (quello di Home Assistant capisce solo i comandi: regole e ricordi non gli servono) */
const agenteIA = p => { const e = p?.conversation_engine || ""; return !!e && e !== "homeassistant" && e !== "conversation.home_assistant"; };
const serveRegole = p => agenteIA(p) && !!AS.v && (!!String(AS.v.regole || "").trim() || (AS.v.ricordi || []).length > 0);

/* ================= capire la frase prima di mandarla ================= */
const nrm = s => String(s || "").toLowerCase().replace(/’/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9':.]+/g, " ").trim();
/* 🧠 memoria: «ricordati che…», «ricorda…», «dimentica…» (anche in inglese) */
const RICORDA = /^(?:ehi[,\s]+|hey[,\s]+)?(?:ricordati|ricorda|ricordatelo|tieni a mente|remember)\b\s*(?:che\b|that\b)?\s*[:,]?\s*(.{3,})$/i;
const DIMENTICA = /^(?:ehi[,\s]+|hey[,\s]+)?(?:dimentica|dimenticati|scordati|forget)\b\s*(?:quello che\b|che\b|di\b|that\b|about\b)?\s*[:,]?\s*(.{2,})$/i;
const VUOTE = new Set("il lo la i gli le un uno una di del della dei delle che e a al alla in con per su da the a an of that is to and my our".split(" "));
const parole = s => nrm(s).replace(/[':.]/g, " ").split(" ").filter(w => w.length > 2 && !VUOTE.has(w));
/** il ricordo più simile a quello che si vuole dimenticare (null se nessuno ha parole in comune) */
function piùSimile(q) {
  const P = parole(q), L = AS.v?.ricordi || []; if (!P.length || !L.length) return null;
  let best = null, pt = 0;
  L.forEach((r, i) => {
    const W = parole(r.testo); let n = 0;
    for (const w of P) if (W.some(x => x === w || (w.length > 4 && x.startsWith(w.slice(0, -1))) || (x.length > 4 && w.startsWith(x.slice(0, -1))))) n++;
    const v = n / P.length + i * 1e-4;   // a parità, il più recente
    if (n && v > pt) { pt = v; best = r; }
  });
  return best;
}

/* 🔒 frasi delicate: aprire, sbloccare, disinserire (parole + nomi di serrature, cancelli, garage, porte e allarmi) */
const SEMPRE = /\b(sblocc\w*|disinser\w*|unlock\w*|unlatch\w*|disarm\w*)\b/;
const APRE = /\b(apri|aprire|aprimi|apra|aprite|open|let me in|fammi entrare)\b/;
const SPEGNE = /\b(disattiva|disattivare|spegni|togli|turn off|switch off|deactivate)\b/;
const COSE = /\b(cancell\w*|portone|porton\w*|garage|box|basculant\w*|serratur\w*|porta|porte|ingresso|gate|gates|door|doors|lock|locks|entrance)\b/;
const ALLARME = /\b(allarm\w*|antifurto|alarm\w*)\b/;
const accessiDelicati = () => [...allEnts("lock"), ...allEnts("cover", id => ["gate", "garage", "door"].includes(attr(id, "device_class")))];
function delicata(f) {
  const x = " " + nrm(f).replace(/'/g, " ") + " ";
  if (SEMPRE.test(x)) return true;
  const apre = APRE.test(x), spegne = SPEGNE.test(x);
  if (!apre && !spegne) return false;
  const nomina = L => L.map(id => nrm(nm(id)).replace(/'/g, " ")).filter(n => n.length > 2).some(n => x.includes(" " + n + " "));
  if (apre && (COSE.test(x) || nomina(accessiDelicati()))) return true;
  return spegne && (ALLARME.test(x) || nomina(allEnts("alarm_control_panel")));
}

/* ⏱️ comandi a tempo: «tra 10 minuti…», «fra mezz'ora…», «alle 23…», «stasera alle 9…», «domani alle 7…» (anche in inglese) */
const NUM = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, quindici: 15, venti: 20, trenta: 30, quaranta: 40,
  quarantacinque: 45, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
const N_RE = "\\d+|un|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|quindici|venti|trenta|quaranta|quarantacinque|an|a|one|two|three|four|five|ten|fifteen|twenty|thirty";
const REL = new RegExp(`(?:^|[\\s,])(?:tra|fra|entro|in)\\s+(?:(mezz'?\\s?ora|un quarto d'?\\s?ora|half an hour|a quarter of an hour)|(${N_RE})\\s*'?\\s*(minut[oi]|min|or[ae]|second[oi]|minutes?|mins?|hours?|hrs?|seconds?)(?:\\s+e\\s+(mezz[ao]|un quarto|(\\d+)\\s*minut[oi])|\\s+and\\s+a\\s+half)?)(?=$|[\\s,.!?])`, "i");
const ABS = /(?:^|[\s,])(?:(stasera|stanotte|domani(?: mattina| sera)?|oggi|tonight|tomorrow(?: morning| evening)?)\s+)?(?:alle|all'|verso le|at)\s*(\d{1,2})(?:[:.](\d{2}))?(?!\s*(?:%|°|gradi|percento|per cento|percent|degrees))(?:\s*(am|pm|di sera|di notte|del pomeriggio|di mattina|in the evening|in the morning))?(?:\s+(stasera|stanotte|domani|tonight|tomorrow))?(?=$|[\s,.!?])/i;
const MEZZA = /(?:^|[\s,])(?:(stasera|stanotte|domani|tonight|tomorrow)\s+)?(?:a|at)\s+(mezzanotte|mezzogiorno|midnight|noon)(?=$|[\s,.!?])/i;
const VERBI = /\b(accendi|spegni|apri|chiudi|alza|abbassa|imposta|metti|avvia|ferma|attiva|disattiva|porta|regola|fai partire|suona|riproduci|aumenta|diminuisci|blocca|sblocca|inserisci|disinserisci|manda|annuncia|ricordami|aggiungi|pausa|riprendi|turn|switch|open|close|set|start|stop|play|pause|lock|unlock|arm|disarm|raise|lower|dim|send|announce|add|activate|run)\b/;
/** { quando: Date, resto } se la frase chiede di fare qualcosa più tardi; null altrimenti */
export function tempoDi(testo, adesso = new Date()) {
  const s0 = String(testo || "").replace(/’/g, "'").trim();
  let m = s0.match(REL), quando = null;
  if (m) {
    let ms;
    if (m[1]) ms = /quart/i.test(m[1]) ? 15 * 60e3 : 30 * 60e3;
    else {
      const n = /^\d+$/.test(m[2]) ? +m[2] : NUM[m[2].toLowerCase()], u = m[3].toLowerCase();
      const unita = /^(or|hour|hr)/.test(u) ? 3600e3 : /^sec/.test(u) ? 1e3 : 60e3;
      ms = n * unita;
      if (/mezz|and a half/i.test(m[0])) ms += unita / 2;
      else if (/un quarto/i.test(m[4] || "")) ms += unita / 4;
      else if (m[5]) ms += +m[5] * 60e3;
    }
    quando = new Date(adesso.getTime() + ms);
  } else if ((m = s0.match(MEZZA)) || (m = s0.match(ABS))) {
    let h, mm = 0, giorno = "", pm = false, am = false;
    if (/mezzanotte|midnight/i.test(m[2]) && m.length < 7) { h = 0; giorno = (m[1] || "").toLowerCase(); }
    else if (/mezzogiorno|noon/i.test(m[2]) && m.length < 7) { h = 12; giorno = (m[1] || "").toLowerCase(); am = true; }
    else {
      h = +m[2]; mm = m[3] ? +m[3] : 0; giorno = ((m[1] || "") + " " + (m[5] || "")).toLowerCase();
      const suf = (m[4] || "").toLowerCase();
      pm = /pm|sera|pomeriggio|evening/.test(suf) || /stasera|tonight|domani sera|tomorrow evening/.test(giorno) || (/notte/.test(suf) && h >= 9);
      am = /am|mattina|morning/.test(suf) || /mattina|morning/.test(giorno);
    }
    if (h > 23 || mm > 59) return null;
    if (pm && h < 12) h += 12;
    if (/mezzanotte|midnight/i.test(m[2] || "") && h === 0 && !/domani|tomorrow/.test(giorno)) giorno += " domani";
    const d = new Date(adesso); d.setSeconds(0, 0); d.setHours(h, mm);
    if (/domani|tomorrow/.test(giorno)) d.setDate(d.getDate() + 1);
    else if (d <= adesso) {
      if (!am && !pm && h < 12 && new Date(d.getTime() + 12 * 3600e3) > adesso) d.setHours(h + 12);   // «alle 11» detto il pomeriggio: le 23
      else d.setDate(d.getDate() + 1);
    }
    quando = d;
  }
  if (!quando) return null;
  const resto = s0.replace(m[0], " ").replace(/\s+/g, " ").replace(/^[\s,.;:]+|[\s,;:]+$/g, "").trim();
  const diff = quando - adesso;
  if (resto.length < 3 || /\?\s*$/.test(resto) || !VERBI.test(" " + nrm(resto) + " ") || diff < 5000 || diff > 7 * 864e5) return null;
  return { quando, resto: resto[0].toUpperCase() + resto.slice(1) };
}
/** «alle 23:00», «domani alle 7:00», «lun alle 8:00» */
function quandoTx(ms) {
  const d = new Date(ms), oggi = new Date(), dom = new Date(Date.now() + 864e5);
  const g = d.toDateString() === oggi.toDateString() ? "" : d.toDateString() === dom.toDateString() ? t("domani ", "tomorrow ") : d.toLocaleDateString(LOC, { weekday: "short", day: "numeric" }) + " ";
  return g + t("alle ", "at ") + hhmm(d);
}

/* ================= 🎛️ dispositivi toccati dalla risposta ================= */
const CONTROLLA = /^(light|switch|cover|fan|climate|media_player|input_boolean|lock|humidifier|valve|vacuum|siren|alarm_control_panel)$/;
const ANNULLA_MS = 60000;
const statoBreve = s => s ? { s: s.state, b: s.attributes?.brightness ?? null, p: s.attributes?.current_position ?? null, tt: s.attributes?.temperature ?? null } : null;
/** gli id toccati: quelli che Home Assistant dice (success/targets) oppure, con gli agenti con IA che non lo dicono, quelli cambiati intanto */
function toccati(resp, prima) {
  if (!resp || resp.response_type === "error") return [];
  const d = resp.data || {};
  let ids = [...(d.success || []), ...(d.targets || [])].filter(x => x?.type === "entity" && x.id && S[x.id]).map(x => x.id);
  if (!ids.length) ids = Object.keys(S).filter(id => CONTROLLA.test(domain(id)) && prima[id] && prima[id] !== S[id]
    && JSON.stringify(statoBreve(prima[id])) !== JSON.stringify(statoBreve(S[id])));
  return [...new Set(ids)].slice(0, 8);
}
function conComandi(resp, prima) {
  const ids = toccati(resp, prima); if (!ids.length) return {};
  const pr = {}; ids.forEach(id => { const x = statoBreve(prima[id]); if (x) pr[id] = x; });
  return { ids, prima: pr, fino: Date.now() + ANNULLA_MS };
}
/** l'agente con IA a volte risponde prima che arrivi lo stato nuovo: ricontrollo poco dopo e aggiungo i chip */
function ricontrolla(m, resp, prima) {
  if (!m || m.ids?.length) return;
  setTimeout(() => { const x = conComandi(resp, prima); if (x.ids) { Object.assign(m, x); salvaStoria(); render(); } }, 1200);
}
const portaApre = id => domain(id) === "cover" && ["gate", "garage", "door"].includes(attr(id, "device_class"));
/** si può rimettere com'era? Non serrature, allarmi, cancelli, garage e porte (annullare potrebbe aprirli) */
const annullabile = id => !!S[id] && /^(light|switch|cover|fan|climate|media_player|input_boolean|humidifier|valve)$/.test(domain(id)) && !portaApre(id);
async function ripristina(id, p) {
  const d = domain(id), e = { entity_id: id };
  if (d === "light") return p.s === "on" ? svc("light", "turn_on", p.b != null ? { brightness: p.b } : {}, e) : svc("light", "turn_off", {}, e);
  if (d === "cover") return p.p != null ? svc("cover", "set_cover_position", { position: p.p }, e) : svc("cover", /^(closed|closing)$/.test(p.s) ? "close_cover" : "open_cover", {}, e);
  if (d === "valve") return svc("valve", /^(closed|closing)$/.test(p.s) ? "close_valve" : "open_valve", {}, e);
  if (d === "climate") { await svc("climate", "set_hvac_mode", { hvac_mode: p.s }, e); if (p.tt != null && p.s !== "off") await svc("climate", "set_temperature", { temperature: p.tt }, e); return; }
  if (d === "media_player") return svc(d, p.s === "off" || p.s === "standby" ? "turn_off" : "turn_on", {}, e);
  return svc(d, p.s === "on" ? "turn_on" : "turn_off", {}, e);
}

/* ================= scrivere ================= */
const occupato = () => ["avvio", "ascolto", "penso", "attendo"].includes(V.stato);
const fermo = () => { if (V.stato === "penso") V.stato = ""; render(); };
/** una risposta della plancia (non di Home Assistant): scritta e, se serve, detta */
function rispondi(testo, x = {}, o = {}) {
  aggiungi("casa", testo, { ...x, ...(o.voce ? { voce: 1 } : {}) });
  const m = V.msg[V.msg.length - 1];
  if (o.voce) parlaTesto(o.parla || testo, !!o.continua); else fermo();
  return m;
}
/** frase scritta, toccata o detta: o = { gia (già nella cronologia), voce (rispondi a voce), mic (detta al microfono), confermato (🔒 già confermata) } */
async function scrivi(testo, o = {}) {
  testo = String(testo || "").trim();
  if (!testo) return;
  if (occupato() && !o.gia) { toast(t("Un attimo: sto ancora rispondendo", "Just a moment: still answering")); return; }
  if (!o.gia) zitto();
  V.nota = ""; if (!o.gia) aggiungi("io", testo); V.stato = "penso"; render();
  casaAs();
  /* 🧠 ricordati / dimentica: restano nella plancia, non vanno all'assistente */
  let m = testo.match(RICORDA);
  if (m) return ricorda(m[1], o);
  if ((m = testo.match(DIMENTICA))) return dimentica(m[1], o);
  const tm = tempoDi(testo), frase = tm ? tm.resto : testo;
  /* 🔒 aprire, sbloccare, disinserire: prima la conferma (se il codice non la chiede già) */
  if (!o.confermato && asConf() && delicata(frase) && !(await codiceVuole(frase))) {
    const q = frase[0].toLowerCase() + frase.slice(1).replace(/[.!]+$/, "");
    return rispondi(t(`Confermi: ${q}?`, `Confirm: ${q}?`), { chiedi: { k: "apri", frase: testo, mic: !!o.mic } }, o);
  }
  if (!(await codiceOk(frase))) return;
  if (tm) return programma(tm, o);
  return invia(frase, o);
}
async function ricorda(testo, o) {
  testo = testo.trim().replace(/[.!]+$/, "");
  if (AS.manca || !AS.v && !(await attesaAs())) return rispondi(t("🧠 Per ricordare le cose serve riavviare Home Assistant dopo l'aggiornamento di 'Nduja.", "🧠 To remember things, restart Home Assistant after updating 'Nduja."), { err: 1 }, o);
  if ((AS.v.ricordi || []).length >= RICORDI_MAX) return rispondi(t(`🧠 Ho già ${RICORDI_MAX} ricordi: togline qualcuno («dimentica…» o ⚙️ → Assistente).`, `🧠 I already have ${RICORDI_MAX} memories: remove some («forget…» or ⚙️ → Assistant).`), { err: 1 }, o);
  try { await asCmd("ricordo", { azione: "aggiungi", testo: testo.slice(0, 300) }); }
  catch (e) { return rispondi(t("🧠 Non sono riuscito a salvarlo: ", "🧠 I couldn't save it: ") + (e?.message || e?.code || "?"), { err: 1 }, o); }
  const ia = agenteIA(pipeScelta());
  rispondi(t(`🧠 Me lo ricordo: «${testo}».`, `🧠 I'll remember: «${testo}».`) + (ia ? "" : t(" Lo uso con un assistente con IA (Claude, Gemini, OpenAI, Ollama…): questa pipeline usa Home Assistant, che capisce solo i comandi.", " I use it with an AI assistant (Claude, Gemini, OpenAI, Ollama…): this pipeline uses Home Assistant, which only understands commands.")), { ric: 1 }, o);
}
async function dimentica(q, o) {
  if (AS.manca || !AS.v && !(await attesaAs())) return rispondi(t("🧠 Per la memoria serve riavviare Home Assistant dopo l'aggiornamento di 'Nduja.", "🧠 Memory needs a Home Assistant restart after updating 'Nduja."), { err: 1 }, o);
  const r = piùSimile(q);
  if (!r) return rispondi(t("🧠 Non trovo niente di simile tra i ricordi.", "🧠 I can't find anything like that in my memories."), {}, o);
  rispondi(t(`🧠 Tolgo questo ricordo? «${r.testo}»`, `🧠 Remove this memory? «${r.testo}»`), { chiedi: { k: "dim", id: r.id } }, o);
}
/** aspetta i dati dell'assistente (al massimo 3 secondi) */
async function attesaAs() { casaAs(); for (let i = 0; i < 15 && !AS.v && !AS.manca; i++) await new Promise(r => setTimeout(r, 200)); return !!AS.v; }
async function programma(tm, o) {
  if (AS.manca || !AS.v && !(await attesaAs())) return rispondi(t("⏱️ Per i comandi a tempo serve riavviare Home Assistant dopo l'aggiornamento di 'Nduja.", "⏱️ Scheduled commands need a Home Assistant restart after updating 'Nduja."), { err: 1 }, o);
  if ((AS.v.comandi || []).length >= COMANDI_MAX) return rispondi(t(`⏱️ Ci sono già ${COMANDI_MAX} comandi in programma: annullane qualcuno.`, `⏱️ There are already ${COMANDI_MAX} scheduled commands: cancel some.`), { err: 1 }, o);
  const p = pipeScelta();
  try {
    await asCmd("comando", { azione: "aggiungi", frase: tm.resto, quando: tm.quando.toISOString(), agent_id: p?.conversation_engine || null, language: lingua(p), pipeline: p?.name || "" });
  } catch (e) { return rispondi(t("⏱️ Non sono riuscito a programmarlo: ", "⏱️ I couldn't schedule it: ") + (e?.message || e?.code || "?"), { err: 1 }, o); }
  rispondi(t(`⏱️ Va bene: ${quandoTx(tm.quando)} «${tm.resto}». Lo fa Home Assistant anche a plancia chiusa.`, `⏱️ OK: ${quandoTx(tm.quando)} «${tm.resto}». Home Assistant does it even with the dashboard closed.`), { tmp: 1 }, o);
}
/** la frase a Home Assistant: con regole e ricordi (assistente_chiedi) se l'agente è un'IA, altrimenti conversation/process come prima */
async function invia(frase, o) {
  const p = pipeScelta(), prima = { ...S };
  if (o.mic && p && !serveRegole(p)) return corsaIntento(frase, p, prima, !!o.voce);   // detta, senza regole: la pipeline (con le sue preferenze, es. comandi locali) fa intento e voce in una corsa
  let regole = serveRegole(p), r;
  const msg = { text: frase, conversation_id: filo(), language: lingua(p) };
  if (p?.conversation_engine) msg.agent_id = p.conversation_engine;
  try {
    try { r = await ws(regole ? { type: "nduja_dashboard/assistente_chiedi", ...msg } : { type: "conversation/process", ...msg }); }
    catch (e) { if (!regole || e?.code !== "unknown_command") throw e; AS.manca = true; regole = false; r = await ws({ type: "conversation/process", ...msg }); }
    window.ndujaAssistUltimo = { tipo: regole ? "assistente_chiedi" : "conversation/process", msg };   // per le prove (tools/mock)
    tieniFilo(r?.conversation_id);
    const resp = r?.response, err = resp?.response_type === "error";
    const m = rispondi(testoRisposta(resp) || t("Fatto.", "Done."), { ...(err ? { err: 1 } : {}), ...conComandi(resp, prima) }, { voce: o.voce, continua: !!r?.continue_conversation });
    if (!err) ricontrolla(m, resp, prima);
  } catch (e) {
    rispondi(t("L'assistente non risponde: ", "The assistant isn't answering: ") + (e?.message || e?.code || "?"), { err: 1 }, o);
  }
}

/* codice per aprire gli accessi (codice.js, 0.8.6): se la frase apre un cancello, una porta o un garage protetti,
   prima il tastierino e solo dopo la frase va a Home Assistant (che altrimenti aprirebbe da solo) */
async function codiceOk(testo) {
  let ok = true; try { ok = await codicePerFrase(testo); } catch (e) { console.error(e); }
  if (!ok) { aggiungi("casa", t("🔐 Per aprire serve il codice: non ho fatto niente.", "🔐 Opening needs the code: I didn't do anything."), { err: 1 }); V.stato = ""; render(); }
  return ok;
}

/* ================= ✨ «Com'è la casa?» ================= */
async function casaOra(nuova) {
  if (occupato()) return toast(t("Un attimo: sto ancora rispondendo", "Just a moment: still answering"));
  zitto(); V.nota = "";
  aggiungi("io", nuova ? "✨ " + t("Fammi il riassunto nuovo", "Make a new summary") : "✨ " + t("Com'è la casa?", "How's the home?"));
  V.stato = "penso"; render();
  const o = { voce: asVoce() };
  let M; try { M = await import("./riassunto.js"); } catch { return rispondi(t("Il riassunto non si carica: riprova.", "The summary won't load: try again."), { err: 1 }); }
  let r = M.riassuntoChat();
  for (let i = 0; i < 15 && r.stato === "caricando"; i++) { await new Promise(x => setTimeout(x, 200)); r = M.riassuntoChat(); }
  if ((nuova || r.stato === "vuoto") && r.puoAgg && !r.lavora) { await M.aggiornaRiassunto(); r = M.riassuntoChat(); }
  if (r.stato === "ok") return rispondi(r.testo, { rz: 1, q: r.quando || null }, { ...o, parla: r.voce });
  if (r.stato === "spento") return rispondi(t("✨ Il riassunto della casa non è acceso: lo trovi nella Home (serve un'IA in Home Assistant, come Claude, Gemini, OpenAI o Ollama, oppure un testo scritto da una tua automazione).", "✨ The home summary isn't on: you'll find it on Home (it needs an AI in Home Assistant, like Claude, Gemini, OpenAI or Ollama, or a text written by one of your automations)."), {}, o);
  rispondi(t("✨ Non c'è ancora un riassunto: riprova tra poco.", "✨ There's no summary yet: try again shortly."), {}, o);
}

/* ================= parlare ================= */
const stretto = () => matchMedia("(max-width:860px)").matches;
/** si può usare il microfono qui? (serve HTTPS: i browser lo danno solo alle pagine sicure) */
/** nell'app «Nduja Casa» il microfono lo apre l'app (funziona anche su http:// in casa): manda qui pezzi PCM 16 kHz mono */
const micApp = () => !!(window.NDUJA_APP?.microfono && window.webkit?.messageHandlers?.nduja);
const micPossibile = () => micApp() || !!(window.isSecureContext && navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));
/** registratore dell'app: l'app chiama window.ndujaMicPCM(base64 di Int16 little-endian) e window.ndujaMicErrore(motivo) */
function registratoreApp(pezzo, errore) {
  window.ndujaMicPCM = b64 => {
    try { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); pezzo(new Int16Array(u.buffer, 0, u.length >> 1)); } catch {}
  };
  window.ndujaMicErrore = motivo => errore(motivo);
  window.webkit.messageHandlers.nduja.postMessage("mic:avvia");
  return () => { window.ndujaMicPCM = window.ndujaMicErrore = null; try { window.webkit.messageHandlers.nduja.postMessage("mic:ferma"); } catch {} };
}
function perchéNoMic() {
  if (!window.isSecureContext) return t("Per parlare serve l'indirizzo sicuro di Home Assistant (https://, per esempio con Home Assistant Cloud o un certificato): su http:// il browser non dà il microfono. Intanto puoi scrivere.",
    "Speaking needs Home Assistant's secure address (https://, e.g. with Home Assistant Cloud or a certificate): on http:// the browser won't give access to the microphone. You can type meanwhile.");
  return t("Questo browser non permette di usare il microfono qui. Puoi scrivere.", "This browser doesn't allow the microphone here. You can type.");
}
/* una corsa (run) di Assist: registratore, numero del gestore audio, audio in attesa, abbonamento */
let R = null;
const AC = () => window.AudioContext || window.webkitAudioContext;

/** il registratore: microfono → 16 kHz mono 16 bit, a pezzi da 80 ms */
async function registratore(ctx, stream, pezzo) {
  const src = ctx.createMediaStreamSource(stream);
  let nodo;
  if (ctx.audioWorklet && window.AudioWorkletNode) {
    await ctx.audioWorklet.addModule(new URL("./microfono.js", import.meta.url));
    nodo = new AudioWorkletNode(ctx, "nduja-microfono");
    nodo.port.onmessage = e => pezzo(e.data);
  } else {
    /* browser vecchi: stessa cosa nel processore classico */
    nodo = ctx.createScriptProcessor(4096, 1, 1);
    const passo = ctx.sampleRate / 16000, buf = new Int16Array(1280); let pos = 0, somma = 0, quanti = 0, n = 0;
    nodo.onaudioprocess = e => {
      const ch = e.inputBuffer.getChannelData(0);
      for (let i = 0; i < ch.length; i++) {
        somma += ch[i]; quanti++; pos += 1; if (pos < passo) continue; pos -= passo;
        const v = Math.max(-1, Math.min(1, somma / quanti)); somma = 0; quanti = 0;
        buf[n++] = v < 0 ? v * 32768 : v * 32767; if (n === buf.length) { pezzo(buf.slice(0)); n = 0; }
      }
    };
  }
  /* il nodo va collegato a qualcosa perché giri: un guadagno a zero, così non si sente niente */
  const muto = ctx.createGain(); muto.gain.value = 0;
  src.connect(nodo); nodo.connect(muto); muto.connect(ctx.destination);
  return () => { try { src.disconnect(); nodo.disconnect(); muto.disconnect(); } catch {} };
}
/** manda un pezzo di audio a Home Assistant (vuoto = fine) */
function manda(pcm) {
  const s = conn?.socket || conn?.w;
  if (!s || s.readyState !== 1 || R?.id == null) return;
  const b = new Uint8Array(1 + pcm.byteLength); b[0] = R.id;
  b.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 1);
  s.send(b);
}
function livello(pcm) {
  let q = 0; for (let i = 0; i < pcm.length; i += 4) q += pcm[i] * pcm[i];
  const rms = Math.sqrt(q / Math.ceil(pcm.length / 4)) / 32768, l = Math.min(1, Math.pow(rms * 7, .75));
  R.lv = Math.max(l, (R.lv || 0) * .72);
  document.getElementById("vc1w")?.style.setProperty("--l", R.lv.toFixed(3));
}

async function ascolta() {
  if (V.stato === "ascolto" || V.stato === "avvio") return finisci();    // secondo tocco: ho finito di parlare
  if (V.stato === "penso" || V.stato === "attendo") return;
  zitto();
  V.nota = "";
  if (!micPossibile()) { V.nota = perchéNoMic(); render(); return; }
  const P = pipeline(), p = pipeScelta();
  if (P?.errore) { V.nota = t("In questo Home Assistant Assist non è attivo, quindi non si può parlare. Puoi scrivere all'assistente predefinito.", "Assist isn't active in this Home Assistant, so you can't talk. You can type to the default assistant."); render(); return; }
  if (!p) { V.nota = t("Sto ancora leggendo le pipeline di Home Assistant: riprova tra un attimo.", "Still loading Home Assistant's pipelines: try again in a moment."); render(); return; }
  if (!p.stt_engine) { V.nota = t(`La pipeline «${esc(p.name)}» non ha il riconoscimento vocale: aggiungilo in Home Assistant (Impostazioni → Assistenti vocali) o scegline un'altra in ⚙️ Impostazioni. Intanto puoi scrivere.`, `The «${esc(p.name)}» pipeline has no speech-to-text: add it in Home Assistant (Settings → Voice assistants) or pick another one in ⚙️ Settings. You can type meanwhile.`); render(); return; }
  /* nel tocco: audio sbloccato (iPhone) e contesto creato subito */
  sblocca();
  const app = micApp();
  let ctx = null; if (!app) { try { ctx = new (AC())(); } catch { V.nota = perchéNoMic(); render(); return; } }
  /* Home Assistant per ora trascrive soltanto: la frase passa poi dalla plancia come quella scritta (dopoStt), così valgono anche
     codice per aprire, conferma, memoria, comandi a tempo e regole della casa (0.8.35; prima della 0.8.35 solo col codice) */
  const run = R = { id: null, buf: [], fine: false, ctx, stop: null, unsub: null, lv: 0, voce: asVoce() && !!p.tts_engine, pipe: p, soloStt: true };
  V.stato = "avvio"; render();
  if (app) {
    run.stop = registratoreApp(pcm => {
      if (R !== run || run.fine) return;
      livello(pcm);
      if (run.id == null) run.buf.push(pcm); else manda(pcm);
    }, motivo => {
      if (R !== run) return;
      chiudi(run); V.stato = "";
      V.nota = motivo === "negato" ? t("Il microfono non è permesso: consentilo in Impostazioni → Nduja Casa → Microfono. Intanto puoi scrivere.", "Microphone not allowed: enable it in Settings → Nduja Casa → Microphone. You can type meanwhile.")
        : t("Il microfono non si apre: puoi scrivere.", "The microphone won't open: you can type.");
      render();
    });
  }
  let stream;
  if (!app) try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
  catch (e) {
    chiudi(run);
    V.stato = "";
    V.nota = ["NotAllowedError", "SecurityError"].includes(e?.name) ? t("Il microfono non è permesso: consentilo nelle impostazioni del browser (o dell'app) per questo sito e riprova. Intanto puoi scrivere.", "The microphone isn't allowed: allow it for this site in the browser (or app) settings and try again. You can type meanwhile.")
      : e?.name === "NotFoundError" ? t("Non trovo nessun microfono su questo dispositivo. Puoi scrivere.", "No microphone found on this device. You can type.")
      : t("Il microfono non si apre (", "The microphone won't open (") + esc(e?.name || e?.message || "?") + t("). Puoi scrivere.", "). You can type.");
    render(); return;
  }
  if (R !== run || run.fine) { stream?.getTracks().forEach(x => x.stop()); return; }   // annullato nel frattempo
  run.stream = stream || null;
  try {
    if (!app) {
      if (ctx.state === "suspended") await ctx.resume().catch(() => {});
      /* senza un tocco (riapertura automatica) alcuni browser tengono l'audio fermo: allora aspetto il tocco */
      if (ctx.state === "suspended") { chiudi(run); V.stato = ""; V.nota = t("Tocca 🎙️ per rispondere.", "Tap 🎙️ to answer."); render(); return; }
      run.stop = await registratore(ctx, stream, pcm => {
        if (R !== run || run.fine) return;
        livello(pcm);
        if (run.id == null) run.buf.push(pcm); else manda(pcm);
      });
    }
    run.unsub = await conn.subscribeMessage(ev => evento(run, ev), {
      type: "assist_pipeline/run", start_stage: "stt", end_stage: run.soloStt ? "stt" : run.voce ? "tts" : "intent",
      input: { sample_rate: 16000 }, pipeline: p.id, conversation_id: filo(),
    }, { resubscribe: false });
    if (R !== run) { try { run.unsub?.()?.catch?.(() => {}); } catch {} return; }
  } catch (e) {
    chiudi(run); V.stato = "";
    V.nota = t("Non riesco a parlare con Assist: ", "Can't reach Assist: ") + esc(e?.message || e?.code || "?") + t(". Puoi scrivere.", ". You can type.");
    render(); return;
  }
  if (V.stato === "avvio") V.stato = "ascolto";
  run.timer = setTimeout(() => { if (R === run) finisci(); }, MAX_ASCOLTO);
  render();
}
/** dopo la sola trascrizione: la frase passa dalla plancia come quella scritta, e la risposta torna a voce */
function dopoStt(prima, testo) {
  if (!testo.trim()) { V.stato = ""; render(); return; }
  scrivi(testo, { gia: true, voce: prima.voce, mic: true });
}
/** a voce, senza regole: una seconda corsa della pipeline che parte dall'intento e finisce con la voce, come se fosse stata detta in una volta sola */
async function corsaIntento(testo, p, prima, voce) {
  const run = R = { id: null, buf: [], fine: true, ctx: null, stop: null, unsub: null, lv: 0, voce: voce && !!p?.tts_engine, pipe: p, prima };
  V.stato = "penso"; render();
  try {
    run.unsub = await conn.subscribeMessage(ev => evento(run, ev), {
      type: "assist_pipeline/run", start_stage: "intent", end_stage: run.voce ? "tts" : "intent",
      input: { text: testo }, pipeline: p?.id, conversation_id: filo(),
    }, { resubscribe: false });
  } catch (e) {
    chiudi(run); V.stato = "";
    aggiungi("casa", t("L'assistente non risponde: ", "The assistant isn't answering: ") + (e?.message || e?.code || "?"), { err: 1 });
    render();
  }
}
/** legge ad alta voce una risposta già scritta: con la voce della pipeline (solo la fase tts), altrimenti con quella del browser */
async function parlaTesto(testo, continua) {
  const p = pipeScelta();
  if (!p?.tts_engine) {
    V.stato = "";
    try { const u = new SpeechSynthesisUtterance(testo); u.lang = lingua(p); speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
    render(); return;
  }
  sblocca();
  const run = R = { id: null, buf: [], fine: true, ctx: null, stop: null, unsub: null, lv: 0, voce: true, pipe: p, continua };
  V.stato = "attendo"; render();
  try {
    run.unsub = await conn.subscribeMessage(ev => evento(run, ev), { type: "assist_pipeline/run", start_stage: "tts", end_stage: "tts", input: { text: testo }, pipeline: p.id }, { resubscribe: false });
  } catch { chiudi(run); V.stato = ""; render(); }
}
/** smetto di ascoltare: chiudo il microfono e dico a Home Assistant che ho finito */
function finisci() {
  const run = R; if (!run || run.fine) return;
  if (V.stato === "avvio" && !run.unsub) { chiudi(run); V.stato = ""; render(); return; }   // non ero ancora partito: annullo
  run.fine = true; clearTimeout(run.timer);
  spegniMic(run);
  if (run.id != null) manda(new Int16Array(0));
  if (V.stato === "ascolto" || V.stato === "avvio") V.stato = "penso";
  render();
}
function spegniMic(run) {
  try { run.stop?.(); } catch {}
  run.stream?.getTracks().forEach(x => x.stop());
  if (run.ctx && run.ctx.state !== "closed") run.ctx.close().catch(() => {});
  run.stop = null; run.stream = null; run.ctx = null;
}
/** chiude tutto della corsa (microfono e abbonamento) */
function chiudi(run) {
  if (!run) return;
  run.fine = true; clearTimeout(run.timer);
  spegniMic(run);
  try { run.unsub?.()?.catch?.(() => {}); } catch {}
  run.unsub = null;
  if (R === run) R = null;
}
const ERRORI = () => ({
  "stt-no-text-recognized": t("Non ho sentito niente: riprova un po' più vicino, oppure scrivi.", "I didn't catch anything: try again a little closer, or type."),
  "stt-stream-failed": t("Il riconoscimento vocale si è interrotto: riprova.", "Speech recognition stopped: try again."),
  "stt-provider-missing": t("Il riconoscimento vocale della pipeline non c'è più: controllalo in Home Assistant (Impostazioni → Assistenti vocali).", "The pipeline's speech-to-text is missing: check it in Home Assistant (Settings → Voice assistants)."),
  "stt-provider-unsupported-metadata": t("Il riconoscimento vocale non accetta questa lingua o questo audio: controlla la pipeline in Home Assistant.", "Speech-to-text doesn't accept this language or audio: check the pipeline in Home Assistant."),
  "pipeline-not-found": t("La pipeline scelta non c'è più: scegline un'altra in ⚙️ Impostazioni.", "The chosen pipeline is gone: pick another one in ⚙️ Settings."),
  "intent-failed": t("L'assistente non è riuscito a rispondere: ", "The assistant couldn't answer: "),
  "tts-failed": t("Non riesco a leggere la risposta ad alta voce.", "I can't read the answer aloud."),
});
function evento(run, e) {
  if (R !== run && e?.type !== "tts-end" && e?.type !== "run-end") return;
  const d = e?.data || {};
  switch (e?.type) {
    case "run-start":
      run.id = d.runner_data?.stt_binary_handler_id ?? null;
      if (run.id != null) { run.buf.forEach(manda); run.buf = []; if (run.fine) manda(new Int16Array(0)); }
      break;
    case "stt-vad-end": finisci(); break;                       // Home Assistant ha capito che hai finito di parlare
    case "stt-end":
      finisci();
      if (d.stt_output?.text) aggiungi("io", d.stt_output.text, { voce: 1 });
      V.stato = "penso";
      if (run.soloStt) { chiudi(run); dopoStt(run, d.stt_output?.text || ""); }
      break;
    case "intent-progress":                                      // risposta che arriva a pezzi (assistenti con IA)
      if (d.chat_log_delta?.content) V.scrive += d.chat_log_delta.content;
      break;
    case "intent-end": {
      const o = d.intent_output || {};
      tieniFilo(o.conversation_id);
      V.scrive = "";
      const err = o.response?.response_type === "error";
      aggiungi("casa", testoRisposta(o.response) || t("Fatto.", "Done."), err ? { err: 1, voce: 1 } : { voce: 1, ...(run.prima ? conComandi(o.response, run.prima) : {}) });
      if (run.prima && !err) ricontrolla(V.msg[V.msg.length - 1], o.response, run.prima);
      run.continua = !!o.continue_conversation;
      if (run.voce) V.stato = "attendo";
      else { chiudi(run); V.stato = ""; if (run.continua && UI.sheet === foglio) setTimeout(() => { if (!V.stato && UI.sheet === foglio) ascolta(); }, 400); }
      break;
    }
    case "tts-end": {
      const u = d.tts_output?.url;
      if (u && run.voce) parla(u, run.continua); else if (V.stato === "penso" || V.stato === "attendo") V.stato = "";
      break;
    }
    case "run-end": {
      const mia = R === run || !R; chiudi(run);
      if (mia && !run.soloStt && V.stato !== "parla") V.stato = "";
      break;
    }
    case "error": {
      const E = ERRORI(), c = d.code;
      chiudi(run); V.scrive = "";
      if (c === "tts-failed") { V.nota = E[c]; if (V.stato !== "parla") V.stato = ""; break; }
      V.stato = "";
      /* problemi dell'ascolto: un avviso sotto, non un messaggio nella cronologia */
      if (/^stt-|^pipeline-/.test(c || "")) { V.nota = E[c] || esc(d.message || "?"); break; }
      aggiungi("casa", c === "intent-failed" ? E[c] + (d.message || "") : E[c] || (d.message || t("Qualcosa non è andato: riprova.", "Something went wrong: try again.")), { err: 1, voce: 1 });
      break;
    }
  }
  render();
}

/* ================= la voce della risposta ================= */
let AU = null;
/* mezzo secondo di silenzio: suonato nel tocco, sblocca l'audio sui telefoni che lo vogliono (iPhone) */
const SILENZIO = (() => {
  const n = 800, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), s = (o, x) => [...x].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
  let bin = ""; b.forEach(x => bin += String.fromCharCode(x)); return "data:audio/wav;base64," + btoa(bin);
})();
function sblocca() { try { AU = AU || new Audio(); AU.onended = AU.onerror = null; AU.src = SILENZIO; AU.play()?.catch(() => {}); } catch {} }
function parla(url, continua) {
  AU = AU || new Audio();
  V.stato = "parla"; render();
  const fine = () => {
    if (AU) AU.onended = AU.onerror = null;
    if (V.stato !== "parla") return;
    V.stato = ""; render();
    /* l'assistente fa una domanda: riapro il microfono (solo se il foglio è ancora aperto) */
    if (continua && UI.sheet === foglio) ascolta();
  };
  AU.onended = fine; AU.onerror = fine;
  AU.src = url;
  AU.play()?.catch(fine);
}
/** smette di leggere la risposta */
function zitto() { if (V.stato === "parla") { try { AU?.pause(); } catch {} if (AU) AU.onended = AU.onerror = null; V.stato = ""; } }

/* ================= frasi suggerite ================= */
function stanzaEsempio() {
  const A = areasSorted().filter(a => roomTemp(a) != null);
  return A.find(a => /camer|letto|bed/i.test(AREAS[a].name)) || A[0] || null;
}
/** frasi da toccare: le tue (⚙️), altrimenti gli esempi nella lingua della conversazione; più le ultime dette */
function frasi() {
  const it = base(lingua()) === "it", mie = asFrasi(), a = stanzaEsempio(), r = a ? AREAS[a].name : null;
  let es = mie.length ? mie : [
    luci().length ? (it ? "Spegni tutte le luci" : "Turn off all the lights") : null,
    r ? (it ? `Che temperatura c'è in ${r.toLowerCase()}?` : `What's the temperature in the ${r.toLowerCase()}?`) : null,
    allEnts("todo").length ? (it ? "Aggiungi latte alla spesa" : "Add milk to my shopping list") : null,
  ].filter(Boolean);
  if (!es.length) es = [it ? "Che ore sono?" : "What time is it?"];
  const visti = new Set(es.map(x => x.toLowerCase())), recenti = [];
  for (let i = V.msg.length - 1; i >= 0; i--) {
    const m = V.msg[i];
    if (m.da !== "io" || V.msg[i + 1]?.err || visti.has(m.testo.toLowerCase()) || m.testo.length > 60) continue;   // non ripropongo frasi non capite
    if (/^✨/.test(m.testo) || RICORDA.test(m.testo) || DIMENTICA.test(m.testo) || V.msg[i + 1]?.tmp) continue;   // né ✨, né ricordi e comandi a tempo (0.8.35)
    visti.add(m.testo.toLowerCase()); recenti.push(m.testo); if (recenti.length === 3) break;
  }
  return [...es.map(x => [x, ""]), ...recenti.map(x => [x, "rec"])];
}

/* ================= disegno ================= */
const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.6" y="2.6" width="6.8" height="11.6" rx="3.4" fill="currentColor"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.8v3.2M8.8 21.2h6.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
const STOP = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2.6" fill="currentColor"/></svg>`;
const INVIA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12 19.5 5l-4.2 15-3.6-6.3z" fill="currentColor"/><path d="m11.7 13.7 7.8-8.7" stroke="rgba(0,0,0,.25)" stroke-width="1.2"/></svg>`;
/** disegno della plancia per il foglio vuoto: la casetta che «ascolta», con le onde della voce */
const DISEGNO = `<svg class="vc1d" viewBox="0 0 120 84" aria-hidden="true">
  <defs><linearGradient id="vc1g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a45"/><stop offset="1" stop-color="#ff2d55"/></linearGradient></defs>
  <g fill="none" stroke-linecap="round"><path class="o3" d="M18 22a46 46 0 0 0 0 40M102 22a46 46 0 0 1 0 40" stroke-width="2.4"/><path class="o2" d="M28 29a32 32 0 0 0 0 26M92 29a32 32 0 0 1 0 26" stroke-width="2.6"/><path class="o1" d="M38 35a18 18 0 0 0 0 14M82 35a18 18 0 0 1 0 14" stroke-width="2.8"/></g>
  <path d="M60 14 41 30v28a4 4 0 0 0 4 4h30a4 4 0 0 0 4-4V30z" fill="url(#vc1g1)"/>
  <path d="M60 14 41 30v28a4 4 0 0 0 4 4h30a4 4 0 0 0 4-4V30z" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.2"/>
  <rect x="56.4" y="31" width="7.2" height="13.5" rx="3.6" fill="#fff"/><path d="M52.6 41.5a7.4 7.4 0 0 0 14.8 0M60 49v4.2M56.6 53.4h6.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
</svg>`;
/** testo della risposta: niente HTML, solo grassetto (**così**) e a capo, come lo scrivono gli assistenti con IA */
const formatta = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
const quando = ts => {
  const d = new Date(ts), oggi = new Date(), ieri = new Date(Date.now() - 864e5);
  return d.toDateString() === oggi.toDateString() ? hhmm(d) : d.toDateString() === ieri.toDateString() ? t("ieri ", "yesterday ") + hhmm(d)
    : d.toLocaleDateString(LOC, { weekday: "short", day: "numeric", month: "short" }) + " " + hhmm(d);
};
function messaggi() {
  if (!V.msg.length && !V.scrive) return `<div class="vc1e">${DISEGNO}<b>${t("Ciao! Cosa faccio?", "Hi! What shall I do?")}</b>
    <span>${t("Parla o scrivi alla casa: accendo e spengo, ti dico come va, aggiungo cose alle liste. Rispondo con Assist di Home Assistant.", "Talk or type to your home: I switch things on and off, tell you how things are, add items to lists. Answers come from Home Assistant's Assist.")}</span></div>`;
  let prima = 0;
  const righe = V.msg.map(m => {
    if (m.sep) { prima = 0; return `<div class="vc1sep"><span>${t("Nuova conversazione", "New conversation")}</span></div>`; }
    const stacco = prima && m.ts - prima > FILO ? `<div class="vc1sep"><span>${esc(quando(m.ts))}</span></div>` : !prima ? `<div class="vc1sep"><span>${esc(quando(m.ts))}</span></div>` : "";
    prima = m.ts;
    return `${stacco}<div class="vc1b ${m.da === "io" ? "io" : "casa"} ${m.err ? "err" : ""} ${m.rz ? "rz" : ""}">${formatta(m.testo)}${domanda(m)}${m.rz ? piedeRz(m) : ""}<small>${m.voce && m.da === "io" ? "🎙️ " : ""}${hhmm(m.ts)}</small></div>${chip(m)}`;
  }).join("");
  return righe + (V.scrive ? `<div class="vc1b casa vivo">${formatta(V.scrive)}<i class="vc1cur"></i></div>` : "");
}
/** 🔒 / 🧠 domanda con ✅ Sì / ✖️ No (una volta risposto restano scritte) */
function domanda(m) {
  const c = m.chiedi; if (!c) return "";
  if (c.fatto) return `<div class="vc1q">${c.fatto === "si" ? "✅ " + t("Sì", "Yes") : "✖️ No"}</div>`;
  return `<div class="vc1q"><button class="btn sm pri" data-act="vcSi" data-ts="${m.ts}">✅ ${t("Sì", "Yes")}</button><button class="btn sm" data-act="vcNo" data-ts="${m.ts}">✖️ No</button></div>`;
}
function piedeRz(m) {
  return `<div class="vc1rz">${m.q ? `<span>🕒 ${esc(hhmm(m.q))}</span>` : ""}<button class="btn sm" data-act="vcCasaNuova" ${occupato() ? "disabled" : ""}>↻ ${t("Fallo nuovo", "Make a new one")}</button></div>`;
}
/* chip dei dispositivi toccati: tocco = acceso/spento, tocco lungo = scheda, cursore per luci e tapparelle, ↶ Annulla per 60 secondi */
const ICONE = { light: "💡", switch: "🔌", cover: "🪟", fan: "🌀", climate: "🌡️", media_player: "🔊", lock: "🔒", input_boolean: "🔘", humidifier: "💧", valve: "🚰", vacuum: "🧹", siren: "🚨", alarm_control_panel: "🛡️" };
function statoChip(id) {
  const x = S[id], d = domain(id), s = x?.state;
  if (!x || s === "unavailable" || s === "unknown") return t("non disponibile", "unavailable");
  if (d === "light") return s === "on" ? (attr(id, "brightness") != null ? Math.round(attr(id, "brightness") / 2.55) + " %" : t("accesa", "on")) : t("spenta", "off");
  if (d === "cover") { const p = attr(id, "current_position"); return s === "closed" ? t("chiusa", "closed") : s === "opening" ? t("si apre", "opening") : s === "closing" ? t("si chiude", "closing") : p != null ? t(`aperta ${p} %`, `open ${p} %`) : t("aperta", "open"); }
  if (d === "climate") return s === "off" ? t("spento", "off") : (attr(id, "temperature") != null ? attr(id, "temperature") + "°" : s);
  if (d === "lock") return s === "locked" ? t("chiusa", "locked") : s === "unlocked" ? t("aperta", "unlocked") : s;
  if (d === "media_player") return s === "off" || s === "standby" ? t("spento", "off") : s === "playing" ? t("suona", "playing") : t("acceso", "on");
  return s === "on" ? t("acceso", "on") : s === "off" ? t("spento", "off") : s;
}
const chipAcceso = id => isOn(id) || (domain(id) === "climate" && S[id]?.state !== "off") || (domain(id) === "cover" && S[id]?.state !== "closed") || (domain(id) === "media_player" && !["off", "standby"].includes(S[id]?.state));
function chip(m) {
  const L = (m.ids || []).filter(id => S[id]); if (!L.length) return "";
  const und = !m.annullato && m.fino > Date.now() && Object.keys(m.prima || {}).some(annullabile);
  return `<div class="vc1k">${L.map(id => {
    const d = domain(id), on = chipAcceso(id);
    const liv = d === "light" && dimmerabile(id) && S[id].state === "on" ? Math.round((attr(id, "brightness") || 0) / 2.55)
      : d === "cover" && attr(id, "current_position") != null && !portaApre(id) ? +attr(id, "current_position") : null;
    return `<div class="vc1ch ${on ? "on" : ""}"><button class="vc1cb" data-act="vcChip" data-id="${esc(id)}" data-vchold="${esc(id)}" title="${esc(t("Tocca: acceso/spento · tieni premuto: scheda", "Tap: on/off · press and hold: details"))}"><span class="i" aria-hidden="true">${ICONE[d] || "•"}</span><span class="n">${esc(nm(id))}</span><small>${esc(statoChip(id))}</small></button>${liv != null ? `<input type="range" min="${d === "light" ? 1 : 0}" max="100" value="${liv}" data-chg="vcLiv" data-id="${esc(id)}" aria-label="${esc(nm(id))}">` : ""}</div>`;
  }).join("")}${und ? `<button class="vc1u" data-act="vcAnnulla" data-ts="${m.ts}">↶ ${t("Annulla", "Undo")}</button>` : ""}</div>`;
}
/** ⏱️ In programma: i comandi a tempo, con ✖️ per annullarli */
function programmati() {
  const L = AS.v?.comandi || []; if (!L.length) return "";
  return `<div class="vc1pr"><b>⏱️ ${t("In programma", "Scheduled")}</b>${L.map(c => `<div class="vc1pi"><span class="q">${esc(quandoTx(Date.parse(c.quando)))}</span><span class="f">${esc(c.frase)}${c.chi ? ` <i>· ${esc(c.chi)}</i>` : ""}</span><button class="x" data-act="vcTogliCmd" data-id="${esc(c.id)}" aria-label="${t("Annulla il comando", "Cancel the command")}">✖️</button></div>`).join("")}</div>`;
}
function statoRiga() {
  const s = V.stato;
  if (s === "avvio") return `<div class="vc1st"><span class="vc1pt"><i></i><i></i><i></i></span><span>${t("Accendo il microfono…", "Turning on the microphone…")}</span></div>`;
  if (s === "ascolto") return `<div class="vc1st on"><div class="vc1w" id="vc1w" data-keep>${"<i></i>".repeat(7)}</div><span><b>${t("Ti ascolto…", "Listening…")}</b><small>${t("Quando smetti di parlare capisco da solo; oppure tocca ■.", "When you stop talking I notice by myself; or tap ■.")}</small></span></div>`;
  if (s === "penso") return V.scrive ? "" : `<div class="vc1st"><span class="vc1pt"><i></i><i></i><i></i></span><span>${t("Ci penso…", "Thinking…")}</span></div>`;
  if (s === "parla") return `<div class="vc1st"><span class="vc1sp"><i></i><i></i><i></i></span><span>${t("Ti rispondo…", "Answering…")}</span><button class="btn sm" data-act="vcZitto">■ ${t("Basta", "Stop")}</button></div>`;
  return "";
}
function foglio() {
  const P = pipeline(), p = pipeScelta(), puo = micPossibile() && !P?.errore && (!p || !!p.stt_engine);
  const sotto = P?.errore ? t("Assist non è attivo: scrivo all'assistente predefinito", "Assist isn't active: typing to the default assistant")
    : p ? `${esc(p.name)} · ${esc(nomeLingua(lingua(p)))}${nomeAgente(p) && p.name !== nomeAgente(p) ? " · " + esc(nomeAgente(p)) : ""}` : t("Assist di Home Assistant", "Home Assistant Assist");
  const ascolto = V.stato === "ascolto" || V.stato === "avvio";
  return `<div class="sh-head vc1h"><div><h3>🎙️ ${t("Assistente", "Assistant")}</h3><div class="small muted">${sotto}</div></div>
      ${V.msg.length ? `<button class="btn sm" data-act="vcNuova" title="${t("Ricomincia il discorso", "Start a new conversation")}">＋ ${t("Nuova", "New")}</button>` : ""}<button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="vc1m" id="vc1m" aria-live="polite">${messaggi()}</div>
    ${statoRiga()}
    ${V.nota ? `<div class="note1 vc1n">${V.nota}</div>` : ""}
    ${programmati()}
    <div class="vc1c"><button class="vc1ca" data-act="vcCasa" ${occupato() ? "disabled" : ""}>✨ ${t("Com'è la casa?", "How's the home?")}</button>${frasi().map(([f, k]) => `<button class="${k ? "rec" : ""}" data-act="vcFrase" data-v="${esc(f)}" ${occupato() ? "disabled" : ""}>${k ? "↺ " : ""}${esc(f)}</button>`).join("")}</div>
    <div class="vc1in"><input id="vc1q" type="text" enterkeyhint="send" autocomplete="off" placeholder="${t("Scrivi alla casa…", "Type to your home…")}" value="${esc(V.attesa)}" aria-label="${t("Messaggio per l'assistente", "Message for the assistant")}">
      <button class="vc1s" data-act="vcInvia" aria-label="${t("Invia", "Send")}">${INVIA}</button>
      <button class="vc1mic ${ascolto ? "on" : ""} ${puo ? "" : "no"}" data-act="vcMic" aria-pressed="${ascolto}" aria-label="${ascolto ? t("Ho finito di parlare", "I'm done talking") : t("Parla", "Talk")}">${ascolto ? STOP : MIC}</button></div>`;
}

/* ================= pulsanti: in alto e flottante (telefono) ================= */
const fabVisibile = () => asBtn() === "tutti" && stretto() && !!UI.page && !UI.ss && UI.page !== "chat" && !PAGES[UI.page]?.bare;
STRIP.push(() => asBtn() === "no" || fabVisibile() ? "" : `<button class="pillv vc1p ${V.stato ? "on" : ""}" data-act="vcApri" title="${t("Assistente vocale", "Voice assistant")}" aria-label="${t("Assistente vocale", "Voice assistant")}">🎙️</button>`);
let ultimi = "";
function fissi() {
  let el = document.getElementById("vc1fab");
  const si = fabVisibile();
  document.body.classList.toggle("vc1on", si);
  if (!si) el?.remove();
  else {
    if (!el) { el = document.createElement("button"); el.id = "vc1fab"; el.className = "vc1f"; el.dataset.act = "vcApri"; el.setAttribute("aria-label", t("Assistente vocale", "Voice assistant")); document.body.appendChild(el); el.innerHTML = MIC; }
    el.classList.toggle("on", !!V.stato);
  }
  /* foglio aperto: scorro in fondo quando arriva qualcosa di nuovo; chiuso: smetto di ascoltare */
  if (UI.sheet === foglio) {
    const sc = V.msg.filter(m => m.fino > Date.now() && !m.annullato).map(m => m.fino).sort((a, b) => a - b)[0];
    clearTimeout(fissi.tAnn); if (sc) fissi.tAnn = setTimeout(() => render(), sc - Date.now() + 50);
    const k = V.msg.length + ":" + V.scrive.length + ":" + V.stato, box = document.getElementById("vc1m");
    if (box && k !== ultimi) box.scrollTop = box.scrollHeight;
    ultimi = k;
  } else {
    ultimi = "";
    if (R) { chiudi(R); if (V.stato !== "parla") V.stato = ""; render(); }
  }
}
FISSI.push(fissi);
try { matchMedia("(max-width:860px)").addEventListener("change", () => render()); } catch {}

/* ================= azioni ================= */
Object.assign(ACT, {
  vcApri: () => {
    pipeline(Date.now() - PL.t > 60000);   // pipeline nuove in Home Assistant: le rileggo
    casaAs();
    V.nota = ""; openSheet(foglio);
    if (matchMedia("(pointer:fine)").matches) setTimeout(() => document.getElementById("vc1q")?.focus(), 450);   // sul telefono niente tastiera da sola
  },
  vcMic: () => ascolta(),
  vcInvia: () => { const el = document.getElementById("vc1q"), v = el?.value || ""; if (!v.trim()) return el?.focus(); if (occupato()) return scrivi(v); el.value = ""; V.attesa = ""; scrivi(v); },
  vcFrase: el => scrivi(el.dataset.v),
  vcZitto: () => { zitto(); render(); },
  vcNuova: () => { if (R) chiudi(R); zitto(); V.conv = null; V.scrive = ""; V.stato = ""; V.nota = ""; if (V.msg.length && !V.msg[V.msg.length - 1].sep) { V.msg.push({ sep: 1, ts: Date.now() }); salvaStoria(); } render(); },
});
const msgDi = el => V.msg.find(m => String(m.ts) === el.dataset.ts);
Object.assign(ACT, {
  vcSi: async el => {
    const m = msgDi(el), c = m?.chiedi; if (!c || c.fatto) return;
    if (occupato()) return toast(t("Un attimo: sto ancora rispondendo", "Just a moment: still answering"));
    c.fatto = "si"; salvaStoria(); render();
    const voce = !!m.voce;
    if (c.k === "apri") return scrivi(c.frase, { gia: true, confermato: true, voce, mic: !!c.mic });
    if (c.k === "dim") {
      try { await asCmd("ricordo", { azione: "togli", ricordo: c.id }); rispondi(t("🧠 Fatto: non me lo ricordo più.", "🧠 Done: I've forgotten it."), {}, { voce }); }
      catch (e) { rispondi(t("🧠 Non sono riuscito a toglierlo: ", "🧠 I couldn't remove it: ") + (e?.message || e?.code || "?"), { err: 1 }, { voce }); }
    }
  },
  vcNo: el => {
    const m = msgDi(el), c = m?.chiedi; if (!c || c.fatto) return;
    c.fatto = "no"; salvaStoria();
    aggiungi("casa", c.k === "apri" ? t("Va bene, non faccio niente.", "OK, I won't do anything.") : t("Va bene, lo tengo.", "OK, I'll keep it."));
    render();
  },
  vcChip: el => {
    if (Date.now() - mangia < 900) return;
    const id = el.dataset.id, d = domain(id); if (!S[id]) return;
    if (d === "lock" || d === "alarm_control_panel" || portaApre(id) || !/^(light|switch|cover|fan|input_boolean|media_player|humidifier|siren|climate|valve)$/.test(d)) return tieni(id);
    if (d === "climate") return svc("climate", S[id].state === "off" ? "turn_on" : "turn_off", {}, { entity_id: id }).catch(() => {});
    if (d === "valve") return svc("valve", S[id].state === "closed" ? "open_valve" : "close_valve", {}, { entity_id: id }).catch(() => {});
    ACT.toggle(el);
  },
  vcAnnulla: async el => {
    const m = msgDi(el); if (!m || m.annullato || !(m.fino > Date.now())) return render();
    m.annullato = 1; salvaStoria(); render();
    const L = Object.entries(m.prima || {}).filter(([id]) => annullabile(id));
    const esiti = await Promise.allSettled(L.map(([id, p]) => ripristina(id, p)));
    toast(esiti.some(x => x.status === "rejected") ? "↶ " + t("Rimesso in parte com'era", "Partly put back") : "↶ " + t("Rimesso com'era", "Put back as it was"));
  },
  vcCasa: () => casaOra(false),
  vcCasaNuova: () => casaOra(true),
  vcTogliCmd: async el => {
    try { await asCmd("comando", { azione: "togli", comando: el.dataset.id }); toast("⏱️ " + t("Comando annullato", "Command cancelled")); }
    catch (e) { toast(t("Non annullato: ", "Not cancelled: ") + (e?.message || e?.code || "?"), true); casaAs(true); }
  },
});
CHG.vcLiv = el => {
  const id = el.dataset.id, v = +el.value;
  if (domain(id) === "light") svc("light", "turn_on", { brightness_pct: v }, { entity_id: id }).catch(() => {});
  else svc("cover", "set_cover_position", { position: v }, { entity_id: id }).catch(() => {});
};
/* tocco lungo su un chip: la scheda della luce di 'Nduja, per gli altri la finestra dei dettagli */
const tieni = id => domain(id) === "light" ? apriLuce(id) : moreInfo(id);
let mangia = 0, premi = null;
document.addEventListener("pointerdown", e => {
  const el = e.target.closest?.("[data-vchold]"); if (!el || e.button > 0) return;
  clearTimeout(premi); const x = e.clientX, y = e.clientY, id = el.dataset.vchold;
  premi = setTimeout(() => { premi = null; mangia = Date.now(); try { navigator.vibrate?.(12); } catch {} tieni(id); }, 550);
  el._vcxy = [x, y];
});
document.addEventListener("pointermove", e => { if (!premi) return; const el = e.target.closest?.("[data-vchold]"), p = el?._vcxy; if (!p || Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 12) { clearTimeout(premi); premi = null; } }, { passive: true });
for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { clearTimeout(premi); premi = null; }, true);
document.addEventListener("contextmenu", e => { if (e.target.closest?.("[data-vchold]")) e.preventDefault(); });
document.addEventListener("input", e => { if (e.target.id === "vc1q") V.attesa = e.target.value; });
document.addEventListener("keydown", e => { if (e.target.id === "vc1q" && e.key === "Enter" && !e.isComposing) { e.preventDefault(); ACT.vcInvia(); } });

/* ================= ⚙️ Impostazioni → Assistente vocale ================= */
const PERM = { v: null };
function permesso() {
  if (PERM.v == null && navigator.permissions?.query) {
    PERM.v = "?";
    navigator.permissions.query({ name: "microphone" }).then(s => { PERM.v = s.state; s.onchange = () => { PERM.v = s.state; render(); }; render(); }).catch(() => { PERM.v = "x"; });
  }
  return PERM.v;
}
function statoMic() {
  if (!micPossibile()) return ["no", perchéNoMic()];
  const p = permesso();
  if (p === "denied") return ["no", t("Il browser ha negato il microfono a questo sito: consentilo nelle sue impostazioni.", "The browser denied the microphone to this site: allow it in its settings.")];
  if (p === "granted") return ["ok", t("Pronto: il permesso è già dato.", "Ready: permission already granted.")];
  return ["ok", t("Disponibile: al primo 🎙️ il browser chiede il permesso.", "Available: on the first 🎙️ the browser asks for permission.")];
}
/** scheda delle impostazioni (per ogni dispositivo, la vedono tutti) */
export function assistenteCard() {
  const P = pipeline(), L = P?.pipelines || [], p = pipeScelta(), sel = asPipe() && L.some(x => x.id === asPipe()) ? asPipe() : "";
  const pref = L.find(x => x.id === P?.preferred_pipeline) || L[0];
  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}">${n}</button>`).join("")}</div>`;
  const dett = x => [nomeLingua(x.language), nomeAgente(x) !== x.name ? nomeAgente(x) : "", x.stt_engine ? "🎤 " + t("voce", "voice") : "⌨️ " + t("solo testo", "text only"), x.tts_engine ? "🔊" : ""].filter(Boolean).join(" · ");
  const voce = (id, ic, n, s) => `<button class="li ${sel === id ? "sel1" : ""}" data-act="vcPipe" data-v="${esc(id)}"><span class="ic">${ic}</span><div class="tx"><b>${esc(n)}</b><span>${esc(s)}</span></div></button>`;
  const lingue = [...new Set([LOC.slice(0, 2), ...L.map(x => base(x.language)).filter(Boolean), ...(asLang() ? [asLang()] : [])])];
  const [mk, mt] = statoMic(), nMsg = V.msg.filter(m => !m.sep).length;
  const pipeBox = P == null ? `<div class="small muted">${t("Leggo le pipeline di Home Assistant…", "Loading Home Assistant's pipelines…")}</div>`
    : P.errore ? `<div class="note1" style="margin:0">${t("Assist non è attivo in Home Assistant: si può solo scrivere all'assistente predefinito.", "Assist isn't active in Home Assistant: you can only type to the default assistant.")}</div>`
    : `<div class="vc1pl">${voce("", "✨", t("Predefinita", "Preferred"), pref ? t("di Home Assistant: ", "Home Assistant's: ") + pref.name + (asLang() && pipeScelta(true)?.id !== pref.id ? t(` (in ${nomeLingua(asLang())}: ${pipeScelta(true).name})`, ` (in ${nomeLingua(asLang())}: ${pipeScelta(true).name})`) : "") : "—")}
        ${L.map(x => voce(x.id, x.stt_engine ? "🎙️" : "⌨️", x.name, dett(x))).join("")}</div>`;
  return `<section class="card vc1set"><div class="ch"><h2>🎙️ ${t("Assistente vocale", "Voice assistant")}</h2><button class="btn sm" data-act="vcApri">▶ ${t("Prova", "Try")}</button></div>
    <p class="small muted" style="margin:-6px 0 14px;position:relative">${t("Parli o scrivi alla casa con Assist di Home Assistant. Queste prime scelte valgono solo per questo dispositivo; regole e ricordi, in fondo, per tutta la casa.", "Talk or type to your home with Home Assistant's Assist. These first choices apply to this device only; rules and memories, at the bottom, to the whole home.")}</p>
    <div class="dev1g">
      <div class="vc1pw"><b>${t("Pipeline", "Pipeline")}</b>${pipeBox}
        <small class="muted">${t("Chi capisce e chi risponde (anche Gemini o OpenAI). Le pipeline si creano in Home Assistant → Impostazioni → Assistenti vocali.", "Who understands and who answers (Gemini or OpenAI too). Pipelines are created in Home Assistant → Settings → Voice assistants.")}</small></div>
      <div><b>${t("Lingua", "Language")}</b>
        <select class="wz-sel vc1sel" data-chg="vcLang" aria-label="${t("Lingua", "Language")}"><option value="">${t("Automatica", "Automatic")}${p ? " · " + esc(nomeLingua(base(p.conversation_language && p.conversation_language !== "*" ? p.conversation_language : p.language))) : ""}</option>
          ${lingue.map(l => `<option value="${esc(l)}" ${asLang() === l ? "selected" : ""}>${esc(nomeLingua(l))}</option>`).join("")}</select>
        <small class="muted">${t("La lingua in cui parli e scrivi e quella delle frasi suggerite. Con la pipeline predefinita, sceglie quella di questa lingua.", "The language you talk and type in, and the suggested phrases' one. With the preferred pipeline, it picks the one for this language.")}</small></div>
      <div><b>${t("Pulsante 🎙️", "🎙️ button")}</b>${seg("vcBtn", asBtn(), [["tutti", t("In alto e flottante", "Top and floating")], ["alto", t("Solo in alto", "Top only")], ["no", t("Nascosto", "Hidden")]])}
        <small class="muted">${t("Flottante: il pulsante tondo in basso sul telefono. Nascosto: l'assistente si apre da qui con ▶ Prova.", "Floating: the round button at the bottom on phones. Hidden: open the assistant from here with ▶ Try.")}</small></div>
      <div><b>${t("Risposta vocale", "Spoken reply")}</b>${seg("vcVoce", asVoce() ? "1" : "0", [["1", "🔊 " + t("Sì", "Yes")], ["0", "🔇 No"]])}
        <small class="muted">${t("Quando parli, la risposta si sente anche ad alta voce (se la pipeline ha una voce).", "When you talk, the answer is also read aloud (if the pipeline has a voice).")}</small></div>
      <div><b>${t("Frasi rapide", "Quick phrases")}</b>
        <textarea class="vc1fr" data-chg="vcFrasi" rows="3" placeholder="${esc(t("Spegni tutte le luci\nChe temperatura c'è in camera?", "Turn off all the lights\nWhat's the temperature in the bedroom?"))}" aria-label="${t("Frasi rapide", "Quick phrases")}">${esc(asFrasi().join("\n"))}</textarea>
        <small class="muted">${t("Una per riga: compaiono da toccare nell'assistente. Vuoto: gli esempi della plancia.", "One per line: shown as chips in the assistant. Empty: the dashboard's examples.")}</small></div>
      <div><b>${t("Microfono e cronologia", "Microphone and history")}</b>
        <div class="li vc1mk ${mk}"><span class="ic">${mk === "ok" ? "🎤" : "🔒"}</span><div class="tx"><span>${mt}</span></div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><span class="small muted">${nMsg ? t(`${nMsg} messaggi su questo dispositivo`, `${nMsg} messages on this device`) : t("Nessun messaggio salvato", "No saved messages")}</span>
          ${nMsg ? `<button class="btn sm bad" data-act="vcCancella">🗑 ${t("Cancella", "Clear")}</button>` : ""}</div>
        <small class="muted">${t(`Restano solo qui, gli ultimi ${MAX_STORIA}.`, `Kept only here, the last ${MAX_STORIA}.`)}</small></div>
      <div><b>${t("Chiedi conferma per aprire e sbloccare", "Ask to confirm opening and unlocking")}</b>${seg("vcConf", asConf() ? "1" : "0", [["1", "🔒 " + t("Sì", "Yes")], ["0", "No"]])}
        <small class="muted">${t("Prima di aprire un cancello, un portone o il garage, sbloccare una serratura o disinserire l'allarme, l'assistente chiede «Confermi?». Se c'è il codice per aprire, chiede solo quello.", "Before opening a gate, door or garage, unlocking a lock or disarming the alarm, the assistant asks «Confirm?». If the opening code is on, it asks only for that.")}</small></div>
    </div>${casaCard()}</section>`;
}
/** ⚙️ → Assistente, per tutta la casa: 📜 regole (le cambia un amministratore) e 🧠 ricordi (li corregge e li cancella un amministratore) */
function casaCard() {
  const v = casaAs(), adm = isAdmin();
  const testa = `<div class="fl1 vc1fl">🏠 ${t("Per tutta la casa", "For the whole home")}</div>`;
  if (AS.manca) return testa + `<div class="note1" style="margin:0">${t("Regole della casa, memoria e comandi a tempo stanno in Home Assistant: dopo l'aggiornamento di 'Nduja riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia).", "House rules, memory and scheduled commands live in Home Assistant: after updating 'Nduja restart Home Assistant (Settings → System → ⏻ Restart).")}</div>`;
  if (!v) return testa + `<div class="small muted">${t("Leggo regole e ricordi da Home Assistant…", "Loading rules and memories from Home Assistant…")}</div>`;
  const R = v.ricordi || [], dataTx = d => { try { return new Date(d + "T12:00").toLocaleDateString(LOC, { day: "numeric", month: "short" }); } catch { return d; } };
  const ia = (pipeline()?.pipelines || []).some(agenteIA);
  return testa + `<div class="dev1g">
    <div class="vc1pw"><b>📜 ${t("Regole della casa", "House rules")}</b>
      ${adm ? `<textarea class="vc1fr vc1rg" data-chg="vcRegole" rows="4" maxlength="${REGOLE_MAX}" placeholder="${esc(t("Una per riga, per esempio:\nDi notte non accendere le luci oltre il 30 %\nQuando dico buonanotte spegni tutte le luci e chiudi le tapparelle", "One per line, for example:\nAt night don't turn the lights above 30 %\nWhen I say good night turn off all the lights and close the shutters"))}" aria-label="${t("Regole della casa", "House rules")}">${esc(v.regole || "")}</textarea>`
        : v.regole ? `<div class="vc1rgv">${formatta(v.regole)}</div>` : `<div class="small muted">${t("Nessuna regola.", "No rules.")}</div>`}
      <small class="muted">${t(`Valgono per tutti i dispositivi e arrivano all'assistente con ogni domanda, se la pipeline usa un'IA (Claude, Gemini, OpenAI, Ollama…). Con l'assistente di Home Assistant senza IA non servono. Fino a ${REGOLE_MAX} caratteri.`, `They apply to every device and reach the assistant with every question, if the pipeline uses an AI (Claude, Gemini, OpenAI, Ollama…). Home Assistant's assistant without AI doesn't need them. Up to ${REGOLE_MAX} characters.`)}${ia ? "" : " " + t("⚠️ Nessuna pipeline usa un'IA in questo momento.", "⚠️ No pipeline uses an AI right now.")}</small></div>
    <div class="vc1pw"><b>🧠 ${t("Ricordi", "Memories")} <span class="muted small">${R.length}/${RICORDI_MAX}</span></b>
      ${R.length ? `<div class="vc1rl">${R.map(r => `<div class="vc1ri">${adm ? `<input class="vc1rin" value="${esc(r.testo)}" maxlength="300" data-chg="vcRic" data-id="${esc(r.id)}" aria-label="${t("Ricordo", "Memory")}">` : `<span class="vc1rt">${esc(r.testo)}</span>`}
          <small class="muted">${esc(dataTx(r.data))}${r.chi ? " · " + esc(r.chi) : ""}</small>${adm ? `<button class="btn sm bad" data-act="vcRicTogli" data-id="${esc(r.id)}" aria-label="${t("Cancella", "Delete")}">🗑</button>` : ""}</div>`).join("")}</div>`
        : `<div class="small muted">${t("Ancora niente.", "Nothing yet.")}</div>`}
      <small class="muted">${t("Chiunque in chat: «ricordati che il gatto si chiama Micio» lo salva con la data, «dimentica il gatto» lo toglie (dopo un ✅). Qui un amministratore li corregge o li cancella.", "Anyone in the chat: «remember that the cat is called Micio» saves it with the date, «forget the cat» removes it (after a ✅). Here an admin can fix or delete them.")}</small></div>
  </div>`;
}
Object.assign(ACT, {
  vcPipe: el => { sSet("asPipe", el.dataset.v); V.conv = null; render(); toast("🎙️ " + (pipeScelta()?.name || "")); },
  vcBtn: el => { sSet("asBtn", el.dataset.v); render(true); },
  vcVoce: el => { sSet("asVoce", el.dataset.v); if (el.dataset.v === "0") zitto(); render(); },
  vcCancella: el => { if (!sicuro(el, t("Tocca ancora per cancellare", "Tap again to clear"))) return;
    V.msg = []; V.conv = null; salvaStoria(); toast("🗑 " + t("Cronologia cancellata", "History cleared")); render(true); },
});
Object.assign(ACT, {
  vcConf: el => { sSet("asConf", el.dataset.v); render(); },
  vcRicTogli: async el => { if (!sicuro(el, t("Tocca ancora", "Tap again"))) return;
    try { await asCmd("ricordo", { azione: "togli", ricordo: el.dataset.id }); toast("🧠 " + t("Ricordo cancellato", "Memory deleted")); } catch (e) { toast(t("Non cancellato: ", "Not deleted: ") + (e?.message || e?.code || "?"), true); } },
});
CHG.vcRegole = el => {
  const v = el.value.split("\n").map(x => x.trim()).filter(Boolean).join("\n").slice(0, REGOLE_MAX);
  if (v === (AS.v?.regole || "")) return;
  asCmd("regole", { regole: v }).then(() => toast("📜 " + t("Regole salvate", "Rules saved"))).catch(e => toast(t("Regole non salvate: ", "Rules not saved: ") + (e?.message || e?.code || "?"), true));
};
CHG.vcRic = el => {
  const v = el.value.replace(/\s+/g, " ").trim().slice(0, 300), r = (AS.v?.ricordi || []).find(x => x.id === el.dataset.id);
  if (!r || v === r.testo) return;
  if (!v) { el.value = r.testo; return toast(t("Per cancellarlo usa 🗑", "Use 🗑 to delete it"), true); }
  asCmd("ricordo", { azione: "cambia", ricordo: r.id, testo: v }).then(() => toast("🧠 " + t("Ricordo corretto", "Memory updated"))).catch(e => toast(t("Non salvato: ", "Not saved: ") + (e?.message || e?.code || "?"), true));
};
CHG.vcLang = el => { sSet("asLang", el.value); V.conv = null; render(); };
CHG.vcFrasi = el => { sSet("asFrasi", el.value.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 12).join("\n")); render(); toast("💾 " + t("Frasi salvate", "Phrases saved")); };
