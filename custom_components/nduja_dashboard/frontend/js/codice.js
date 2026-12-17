/* 'Nduja Dashboard — codice per aprire gli accessi (0.8.6, #13): cancello, cancelletto, garage, portone, serrature.
   - Il codice (4-8 cifre) e le scelte stanno in Home Assistant (codice.py): il codice solo come hash con sale, verificato lì;
     la plancia non lo vede mai. Le scelte { on, solo: [accessi] | null (tutti), chiudi, sec } arrivano con codice_stato.
   - Ogni comando che può aprire un accesso passa da qui (GUARDIA di core.js → svc): Sicurezza, Home, Colpo d'occhio,
     schede oggetto, finestre delle stanze, «tieni aperto». L'assistente vocale della plancia chiede il codice prima di
     mandare la frase a Home Assistant (codicePerFrase, assistente.js).
   - Dopo il codice giusto l'accesso resta sbloccato per «sec» secondi su questo dispositivo (in memoria: ricaricando si richiede).
     Con 0 si chiede sempre, ma il codice vale per il gesto in corso (GRAZIA): «Apri e tieni aperto» non lo chiede due volte.
   - Tentativi sbagliati: l'attesa la decide Home Assistant (per utente, non si aggira ricaricando); dal terzo errore di fila
     compare un avviso negli Avvisi della Home, che un amministratore toglie da ⚙️ della Sicurezza.
   Non sostituisce la sicurezza di Home Assistant: chi entra in Home Assistant o usa altre app può aprire senza codice. */
import { S, ACT, CHG, UI, FISSI, VISTE, GUARDIA, t, esc, attr, ws, conn, ready, toast, openSheet, closeSheet, render, isAdmin, ago, nm } from "./core.js";

const GRAZIA = 3000;                    // ms: un solo codice per gesto, anche con «chiedi sempre»
const SEC_DEF = 30;
export const SEC_SCELTE = [0, 10, 30, 60, 120, 300, 900];

/* ================= stato da Home Assistant ================= */
const ST = { v: null, carica: null, t: 0 };
/** { impostato, cfg: { on, solo, chiudi, sec }, attesa, avviso? }; null finché non arriva. Senza il comando (Home Assistant non riavviato): niente codice */
function leggi(forza) {
  if (ST.carica) return ST.carica;
  if (ST.v && !forza && Date.now() - ST.t < 60000) return Promise.resolve(ST.v);
  ST.carica = ws({ type: "nduja_dashboard/codice_stato" })
    .then(r => { ST.v = r || { impostato: false, cfg: {} }; })
    .catch(e => { ST.v = { impostato: false, cfg: {}, manca: e?.code === "unknown_command" }; })
    .finally(() => { ST.t = Date.now(); ST.carica = null; render(); })
    .then(() => ST.v);
  return ST.carica;
}
ready.then(() => {
  leggi(true).then(v => { if (v?.impostato) caricaSic().then(() => render()); });   // per il 🔐 sui pulsanti degli accessi
  conn?.subscribeEvents?.(() => leggi(true), "nduja_dashboard_codice_updated").catch(() => {});   // solo gli amministratori li ricevono: gli altri rileggono ogni minuto
  setInterval(() => { if (!document.hidden) leggi(true); }, 60000);
  window.addEventListener("focus", () => leggi(true));
}).catch(() => {});
const cfg = () => ST.v?.cfg || {};
export const codiceImpostato = () => !!ST.v?.impostato;
/** il codice è chiesto? (c'è ed è acceso) */
export const codiceAttivo = () => !!(ST.v?.impostato && ST.v.cfg?.on);
export const codiceChiudi = () => codiceAttivo() && !!cfg().chiudi;
export const secSblocco = () => { const v = cfg().sec; return v != null && v >= 0 ? +v : SEC_DEF; };

/* ================= sblocco su questo dispositivo ================= */
let FINO = 0;
const sbloccato = () => Date.now() < FINO;
function sblocca() { FINO = Date.now() + Math.max(secSblocco() * 1000, GRAZIA); }

/* ================= quali comandi aprono ================= */
let SIC = null;   // pages/sicurezza.js (accessi, stato, comando): caricato alla prima richiesta
const caricaSic = () => SIC ? Promise.resolve(SIC) : import("./pages/sicurezza.js").then(m => (SIC = m));
/** gli accessi che chiedono il codice */
export function protetti(sic = SIC) {
  if (!sic) return [];
  const solo = cfg().solo;
  return sic.accessi().filter(a => !Array.isArray(solo) || solo.includes(a.id));
}
/** cosa fa un comando su un accesso: "apri", "chiudi" o null (ferma, spegne l'impulso…) */
function verso(a, dom, service, data) {
  const k = SIC.statoDi(a).k, aperto = k === "open" || k === "opening", rele = dom === "switch" || dom === "input_boolean";
  switch (service) {
    case "unlock": case "open": case "open_cover": return "apri";
    case "lock": case "close_cover": return "chiudi";
    case "stop_cover": return null;
    case "set_cover_position": { const p = attr(a.id, "current_position"); return data?.position != null && p != null && +data.position < +p ? "chiudi" : "apri"; }
    case "turn_off": return rele && SIC.cmdDi(a) === "toggle" ? "chiudi" : null;   // lo spegnimento dell'impulso non apre niente
    case "turn_on": return rele && SIC.cmdDi(a) === "toggle" ? "apri" : aperto ? "chiudi" : "apri";
    case "toggle": case "press": return aperto ? "chiudi" : "apri";
  }
  return "apri";   // un servizio che non conosco su un accesso: meglio chiedere
}
const idsDi = (data, target) => [].concat(target?.entity_id || [], data?.entity_id || []).filter(x => typeof x === "string");
/** il primo accesso protetto che questo comando apre (o chiude, se il codice vale anche per chiudere): { a, cosa } oppure null */
function cheApre(dom, service, data, target) {
  const P = protetti(); if (!P.length) return null;
  for (const id of idsDi(data, target)) {
    let a = P.find(x => x.id === id), cosa = null;
    if (a) cosa = verso(a, dom, service, data);
    else if ((a = P.find(x => SIC.tieniDi(x) === id))) cosa = service === "turn_on" || service === "press" || (service === "toggle" && S[id]?.state !== "on") ? "apri" : null;   // «tieni aperto»
    if (a && (cosa === "apri" || (cosa === "chiudi" && cfg().chiudi))) return { a, cosa };
  }
  return null;
}
/* la guardia di core.js: null = il comando parte subito; altrimenti una promessa vero/falso */
GUARDIA.f = (dom, service, data, target) => {
  if (ST.v && !codiceAttivo()) return null;
  if (ST.v && SIC) { const c = cheApre(dom, service, data, target); return !c || sbloccato() ? null : chiedi(c); }
  return (async () => {
    await leggi(); if (!codiceAttivo()) return true;
    await caricaSic();
    const c = cheApre(dom, service, data, target);
    return !c || sbloccato() ? true : chiedi(c);
  })();
};
/* due comandi dello stesso gesto (apri + tieni aperto): un solo tastierino, la stessa risposta */
let IN_CORSO = null;
function chiedi({ a, cosa }) {
  if (IN_CORSO) return IN_CORSO;
  const n = SIC?.nomeDi ? SIC.nomeDi(a) : nm(a.id);
  IN_CORSO = tastierino({ titolo: "🔐 " + n, sotto: cosa === "chiudi" ? t("Inserisci il codice per chiudere", "Enter the code to close") : t("Inserisci il codice per aprire", "Enter the code to open"), verifica: true })
    .then(c => { if (c) sblocca(); return !!c; })
    .finally(() => { IN_CORSO = null; });
  return IN_CORSO;
}

/* ================= tastierino ================= */
/* K = { titolo, sotto, verifica, codice, res, prima, msg, err, fino, busy } — verifica: il codice lo controlla Home Assistant;
   altrimenti raccoglie solo le cifre (codice nuovo). Restituisce il codice giusto (o scritto) oppure null. */
let K = null, tick = null;
export function tastierino(o) {
  if (K) fine(K, null, true);
  return new Promise(res => { K = { codice: "", ...o, res, prima: UI.sheet, msg: "", err: false, fino: Date.now() + (ST.v?.attesa || 0) * 1000 }; openSheet(foglio); conta(); });
}
function fine(k, v, senzaChiudere) {
  if (K === k) K = null;
  clearInterval(tick); tick = null;
  if (!senzaChiudere) { closeSheet(); if (k.prima) openSheet(k.prima); }
  k.res(v);
}
const attesa = () => K ? Math.max(0, Math.ceil((K.fino - Date.now()) / 1000)) : 0;
/* durante l'attesa il tastierino conta i secondi */
function conta() { clearInterval(tick); tick = null; if (attesa() > 0) tick = setInterval(() => { if (!K || attesa() <= 0) { clearInterval(tick); tick = null; } render(); }, 1000); }
const mmss = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
function foglio() {
  if (!K) return "";
  const a = attesa(), fermo = a > 0 || K.busy;
  const dot = K.codice.length ? "●".repeat(K.codice.length) : `<span class="cd1ph">${t("4-8 cifre", "4-8 digits")}</span>`;
  const riga = a > 0 ? `<div class="cd1m bad">⏳ ${t("Troppi tentativi: riprova tra", "Too many attempts: try again in")} <b>${mmss(a)}</b></div>`
    : K.msg ? `<div class="cd1m ${K.err ? "bad" : ""}">${K.msg}</div>` : `<div class="cd1m">&nbsp;</div>`;
  return `<div class="sh-head"><div><h3>${esc(K.titolo)}</h3><div class="small muted">${esc(K.sotto || "")}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="kpd1 cd1"><div class="kpv1 ${K.err ? "cd1err" : ""}" role="status" aria-live="polite">${dot}</div>
    ${[1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "✓"].map(k => `<button data-act="kcKey" data-v="${k}" class="${k === "✓" ? "ok" : ""}" ${fermo || (k === "✓" && K.codice.length < 4) ? "disabled" : ""} aria-label="${k === "⌫" ? t("Cancella", "Delete") : k === "✓" ? t("Conferma", "Confirm") : k}">${K.busy && k === "✓" ? "…" : k}</button>`).join("")}</div>
    ${riga}`;
}
async function conferma() {
  const k = K; if (!k || k.busy || k.codice.length < 4 || attesa() > 0) return;
  if (!k.verifica) return fine(k, k.codice);
  k.busy = true; k.msg = ""; render();
  let r;
  try { r = await ws({ type: "nduja_dashboard/codice_verifica", codice: k.codice }); }
  catch (e) { r = { errore: e?.message || e?.code || "?" }; }
  if (K !== k) return;
  k.busy = false;
  if (r.ok) return fine(k, k.codice);
  k.codice = "";
  if (r.errore) { k.err = true; k.msg = esc(t("Non riesco a controllare il codice: ", "Can't check the code: ") + r.errore); }
  else {
    k.err = true; k.fino = Date.now() + (r.attesa || 0) * 1000;
    k.msg = r.attesa ? "" : "✕ " + t("Codice sbagliato", "Wrong code");
    leggi(true); conta();
    try { navigator.vibrate?.([60, 40, 60]); } catch {}
  }
  render();
}
function tasto(v) {
  if (!K || K.busy || attesa() > 0) return;
  if (v === "⌫") K.codice = K.codice.slice(0, -1);
  else if (v === "✓") return conferma();
  else if (/^\d$/.test(String(v)) && K.codice.length < 8) K.codice += v;
  K.err = false; K.msg = ""; render();
}
ACT.kcKey = el => tasto(el.dataset.v);
/* anche con la tastiera del computer */
document.addEventListener("keydown", e => {
  if (!K || UI.sheet !== foglio || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) tasto(e.key); else if (e.key === "Backspace") tasto("⌫"); else if (e.key === "Enter") tasto("✓"); else return;
  e.preventDefault();
});
/* tastierino chiuso con × o toccando fuori: il comando non parte e torna il foglio di prima (la scheda del cancello, l'assistente…) */
FISSI.push(() => { if (K && UI.sheet !== foglio) { const k = K; fine(k, null, true); if (k.prima && !UI.sheet) openSheet(k.prima); } });

/* ================= assistente vocale della plancia ================= */
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const APRI = /\b(apri|aprire|aprimi|apra|sblocca|sbloccare|sbloccami|alza|fammi entrare|open|unlock|unlatch|let me in|raise)\b/;
const CHIUDI = /\b(chiudi|chiudere|blocca|abbassa|close|lock|shut|lower)\b/;
const PAROLE = /\b(cancell\w*|garage|box|basculant\w*|portone|porta|porte|serratur\w*|ingresso|gate|gates|door|doors|lock|locks|entrance|wicket|tutto|tutti|everything)\b/;
/** la frase chiede di aprire (o chiudere) un accesso protetto? Allora prima il codice. Restituisce true = si può mandare. */
/** la frase tocca un accesso protetto dal codice? (null = no; altrimenti { P, x, apre }) */
async function fraseProtetta(testo) {
  await leggi(); if (!codiceAttivo()) return null;
  await caricaSic(); const P = protetti(); if (!P.length) return null;
  const x = " " + norm(testo) + " ", apre = APRI.test(x), chiude = cfg().chiudi && CHIUDI.test(x);
  if (!apre && !chiude) return null;
  const nomi = P.flatMap(a => [SIC.nomeDi(a), nm(a.id)]).map(norm).filter(n => n.length > 2);
  if (!PAROLE.test(x) && !nomi.some(n => x.includes(" " + n + " "))) return null;
  return { P, x, apre };
}
/** per la conferma dell'assistente (0.8.35): se questa frase la protegge già il codice, niente doppia domanda */
export async function codiceVuole(testo) { try { return !!(await fraseProtetta(testo)); } catch { return false; } }
export async function codicePerFrase(testo) {
  const f = await fraseProtetta(testo); if (!f) return true;
  const { P, x, apre } = f;
  if (sbloccato()) return true;
  const a = P.find(a => x.includes(" " + norm(SIC.nomeDi(a)) + " ")) || P[0];
  return chiedi({ a: P.length === 1 || x.includes(" " + norm(SIC.nomeDi(a)) + " ") ? a : { ...a, nome: t("Accessi", "Access") }, cosa: apre ? "apri" : "chiudi" });
}

/* ================= avviso dei tentativi sbagliati (Avvisi della Home) ================= */
VISTE.codiceAvvisi = () => {
  const v = ST.v?.avviso; if (!v || !codiceImpostato()) return [];
  return [{ k: "cod:" + v.quando, ic: "🔐", b: t(`${v.n} codici sbagliati per aprire gli accessi`, `${v.n} wrong codes to open the access points`), s: esc(v.chi || "") + " · " + ago(v.quando), go: "sicurezza", cls: "alert" }];
};

/* ================= ⚙️ della Sicurezza (amministratori) ================= */
/* ED = bozza delle scelte dopo aver scritto il codice di adesso (resta solo in memoria finché il foglio è aperto) */
let ED = null;
/** il foglio ⚙️ della scheda Accessi: solo il codice */
function foglioCodice() {
  return `<div class="sh-head"><div><h3>⚙️ ${t("Accessi", "Access")}</h3><div class="small muted">${t("Valgono per tutta la casa.", "They apply to the whole home.")}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>` + codiceCfg();
}
/** riga del foglio ⚙️ generale della Sicurezza che porta al codice */
export function codiceRiga() {
  if (!isAdmin()) return "";
  const v = ST.v, s = !v ? "…" : v.manca ? t("riavvia Home Assistant", "restart Home Assistant") : !v.impostato ? t("Spento · facoltativo", "Off · optional") : v.cfg?.on ? "✅ " + t("Attivo", "On") : "⏸️ " + t("Spento", "Off");
  return `<div class="fl1">🔐 ${t("Codice per aprire gli accessi", "Code to open access points")}</div><button class="li" data-act="kcCfg" style="width:100%;text-align:left"><span class="ic">🔐</span><div class="tx"><b>${t("Chiedi un codice per aprire", "Ask for a code to open")}</b><span>${esc(s)}</span></div><span class="st">›</span></button>`;
}
export function codiceCfg() {
  if (!isAdmin()) return "";
  const v = ST.v;
  const nota = `<p class="small cd1nota">⚠️ ${t("Non sostituisce la sicurezza di Home Assistant: chi entra in Home Assistant o usa altre app può aprire senza codice.", "It doesn't replace Home Assistant's security: anyone who gets into Home Assistant or uses other apps can open without the code.")}</p>`;
  const testa = `<div class="fl1">🔐 ${t("Codice per aprire gli accessi", "Code to open access points")}</div>`;
  if (!v) return testa + `<div class="small muted">${t("Un attimo…", "Just a moment…")}</div>`;
  if (v.manca) return testa + `<p class="small muted">${t("Per usare il codice riavvia Home Assistant dopo l'aggiornamento.", "To use the code, restart Home Assistant after the update.")}</p>`;
  const intro = `<p class="small muted" style="margin:0 0 8px;line-height:1.45">${t("Facoltativo: prima di aprire cancello, garage, portone o serratura la plancia chiede un codice di 4-8 cifre, col tastierino. Evita anche le aperture per sbaglio. Il codice resta in Home Assistant, protetto (non in chiaro).", "Optional: before opening the gate, garage, front door or a lock the dashboard asks for a 4-8 digit code, with a keypad. It also prevents accidental openings. The code stays in Home Assistant, protected (never in plain text).")}</p>`;
  if (!v.impostato) return testa + intro + `<button class="btn pri" data-act="kcNuovo">🔐 ${t("Chiedi un codice per aprire", "Ask for a code to open")}</button>` + nota;
  const S_ = SIC, L = S_ ? S_.accessi() : [];
  if (!S_) caricaSic().then(render);
  const c = ED ? ED.cfg : cfg(), solo = Array.isArray(c.solo) ? c.solo : null, sec = c.sec != null ? +c.sec : SEC_DEF;
  const nomeSec = s => s === 0 ? t("Chiedi sempre", "Always ask") : s < 60 ? s + " s" : (s / 60) + " min";
  const sw = (on, act, testo, sotto) => `<div class="li"><div class="tx"><b>${testo}</b>${sotto ? `<span>${sotto}</span>` : ""}</div><button class="sw ${on ? "on" : ""}" data-act="${act}" role="switch" aria-checked="${on}" aria-label="${esc(testo)}" ${ED ? "" : "disabled"}><i></i></button></div>`;
  const av = v.avviso ? `<div class="li alert"><span class="ic">🔐</span><div class="tx"><b>${t(`${v.avviso.n} codici sbagliati di fila`, `${v.avviso.n} wrong codes in a row`)}</b><span>${esc(v.avviso.chi || "")} · ${esc(ago(v.avviso.quando))}</span></div><button class="btn sm" data-act="kcVisto">${t("Ho visto", "Seen")}</button></div>` : "";
  const riass = `${c.on ? "✅ " + t("Attivo", "On") : "⏸️ " + t("Spento", "Off")} · ${solo ? t(`${solo.filter(id => L.some(a => a.id === id)).length} accessi su ${L.length}`, `${solo.filter(id => L.some(a => a.id === id)).length} of ${L.length} access points`) : t("tutti gli accessi", "all access points")}${c.chiudi ? " · " + t("anche per chiudere", "also to close") : ""} · ${t("sbloccato per", "unlocked for")} ${nomeSec(sec)}`;
  const modifica = ED ? `
    ${sw(c.on, "kcOn", t("Chiedi un codice per aprire", "Ask for a code to open"), "")}
    <div class="fl1">${t("Per quali accessi", "For which access points")}</div>
    <div class="seg" style="flex-wrap:wrap"><button class="${!solo ? "act" : ""}" data-act="kcSolo" data-v="tutti">${t("Tutti", "All")}</button><button class="${solo ? "act" : ""}" data-act="kcSolo" data-v="alcuni">${t("Solo alcuni", "Only some")}</button></div>
    ${solo ? `<div class="stack" style="margin-top:8px">${L.map(a => `<label class="li"><input type="checkbox" data-chg="kcAcc" data-id="${esc(a.id)}" ${solo.includes(a.id) ? "checked" : ""}><span class="aci1 cd1ic">${S_.disegnoAccesso(S_.formaDi(a), "closed")}</span><div class="tx"><b>${esc(S_.nomeDi(a))}</b><span>${esc(a.id)}</span></div></label>`).join("") || `<div class="small muted">${t("Nessun accesso.", "No access points.")}</div>`}</div>` : ""}
    ${sw(!!c.chiudi, "kcChiudi", t("Anche per chiudere", "Also to close"), t("Di solito si chiede solo per aprire.", "Usually it's asked only to open."))}
    <label class="fld1"><span>${t("Dopo il codice giusto resta sbloccato per", "After the right code it stays unlocked for")}</span><select data-chg="kcSec">${[...new Set([...SEC_SCELTE, sec])].sort((x, y) => x - y).map(s => `<option value="${s}" ${s === sec ? "selected" : ""}>${nomeSec(s)}${s === SEC_DEF ? " · " + t("predefinito", "default") : ""}</option>`).join("")}</select></label>
    <p class="small muted" style="margin:6px 0 0">${t("Su quel dispositivo soltanto: intanto si aprono gli altri accessi senza richiederlo. «Chiedi sempre» lo chiede a ogni apertura.", "On that device only: meanwhile other access points open without asking again. «Always ask» asks at every opening.")}</p>
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn pri" data-act="kcSalva">💾 ${t("Salva", "Save")}</button><button class="btn" data-act="kcAnnulla">${t("Annulla", "Cancel")}</button></div>`
    : `<div class="li"><span class="ic">🔐</span><div class="tx"><b>${t("Codice impostato", "Code set")}</b><span>${esc(riass)}</span></div></div>
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-act="kcModifica">✏️ ${t("Cambia le scelte", "Change settings")}</button><button class="btn" data-act="kcCambia">🔁 ${t("Cambia codice", "Change code")}</button><button class="btn bad" data-act="kcTogli">✕ ${t("Togli il codice", "Remove the code")}</button></div>
    <p class="small muted" style="margin:8px 0 0">${t("Per cambiare serve il codice di adesso. Dimenticato? In Home Assistant: Strumenti per sviluppatori → Azioni → «Azzera il codice per aprire gli accessi» (solo amministratori).", "Changes need the current code. Forgot it? In Home Assistant: Developer tools → Actions → «Azzera il codice per aprire gli accessi» (admins only).")}</p>`;
  return testa + intro + av + modifica + nota;
}
const errMsg = e => e?.code === "codice_sbagliato" ? t("Codice sbagliato", "Wrong code") : (e?.message || e?.code || "?");
async function nuovoCodice(titolo) {
  const a = await tastierino({ titolo, sotto: t("Scegli un codice di 4-8 cifre", "Choose a 4-8 digit code") }); if (!a) return null;
  const b = await tastierino({ titolo, sotto: t("Scrivilo ancora una volta", "Type it once more") }); if (!b) return null;
  if (a !== b) { toast(t("I due codici non sono uguali: riprova", "The two codes don't match: try again"), true); return null; }
  return a;
}
Object.assign(ACT, {
  kcNuovo: async () => {
    const c = await nuovoCodice("🔐 " + t("Nuovo codice", "New code")); if (!c) return;
    try { ST.v = await ws({ type: "nduja_dashboard/codice_imposta", codice: c, cfg: { on: true } }); toast("🔐 " + t("Codice attivo: lo chiedo prima di aprire", "Code on: I'll ask for it before opening")); }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + errMsg(e), true); }
    render();
  },
  kcModifica: async () => {
    const c = await tastierino({ titolo: "🔐 " + t("Codice di adesso", "Current code"), sotto: t("Per cambiare le scelte", "To change the settings"), verifica: true }); if (!c) return;
    ED = { codice: c, cfg: JSON.parse(JSON.stringify(cfg())), foglio: UI.sheet }; render();
  },
  kcAnnulla: () => { ED = null; render(); },
  kcOn: () => { if (ED) { ED.cfg.on = !ED.cfg.on; render(); } },
  kcChiudi: () => { if (ED) { ED.cfg.chiudi = !ED.cfg.chiudi; render(); } },
  kcSolo: el => { if (!ED) return; ED.cfg.solo = el.dataset.v === "tutti" ? null : (Array.isArray(ED.cfg.solo) ? ED.cfg.solo : (SIC?.accessi() || []).map(a => a.id)); render(); },
  kcSalva: async () => {
    if (!ED) return; const e = ED;
    try { ST.v = await ws({ type: "nduja_dashboard/codice_config", codice: e.codice, cfg: e.cfg }); ED = null; toast("💾 " + t("Scelte del codice salvate", "Code settings saved")); }
    catch (x) { toast(t("Non salvato: ", "Not saved: ") + errMsg(x), true); }
    render();
  },
  kcCambia: async () => {
    const v = await tastierino({ titolo: "🔁 " + t("Cambia codice", "Change code"), sotto: t("Prima il codice di adesso", "First the current code"), verifica: true }); if (!v) return;
    const c = await nuovoCodice("🔁 " + t("Cambia codice", "Change code")); if (!c) return;
    try { ST.v = await ws({ type: "nduja_dashboard/codice_imposta", codice: c, vecchio: v }); toast("🔐 " + t("Codice cambiato", "Code changed")); }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + errMsg(e), true); }
    render();
  },
  kcTogli: async () => {
    const v = await tastierino({ titolo: "✕ " + t("Togli il codice", "Remove the code"), sotto: t("Scrivi il codice di adesso: poi gli accessi si aprono senza", "Type the current code: then access points open without it"), verifica: true }); if (!v) return;
    try { ST.v = await ws({ type: "nduja_dashboard/codice_imposta", codice: null, vecchio: v }); ED = null; toast("✕ " + t("Codice tolto", "Code removed")); }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + errMsg(e), true); }
    render();
  },
  kcCfg: () => { leggi(true); openSheet(foglioCodice); },
  kcVisto: async () => { try { await ws({ type: "nduja_dashboard/codice_avviso_letto" }); await leggi(true); } catch (e) { toast(errMsg(e), true); } },
});
CHG.kcAcc = el => { if (!ED || !Array.isArray(ED.cfg.solo)) return; const id = el.dataset.id; ED.cfg.solo = el.checked ? [...new Set([...ED.cfg.solo, id])] : ED.cfg.solo.filter(x => x !== id); render(); };
CHG.kcSec = el => { if (ED) { ED.cfg.sec = +el.value; render(); } };
/* chiudendo il foglio delle scelte la bozza (col codice) si dimentica */
FISSI.push(() => { if (ED && !K && UI.sheet !== ED.foglio) ED = null; });
export { leggi as codiceStato };
