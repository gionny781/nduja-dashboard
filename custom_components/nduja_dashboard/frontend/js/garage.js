/* 🅿 Garage controllato con la telecamera (0.8.23).
   Per le porte del garage degli Accessi (pagina Sicurezza: forma «garage», da sola dalla device_class o scelta in ✏️) con una telecamera
   che le inquadra e un'IA ai_task che accetta immagini (la stessa di «✨ Cosa vede?», camextra.js).
   - In ✏️ della porta → «📷 Controllo con la telecamera» (solo amministratori, vale per tutta la casa): telecamera, domanda all'IA,
     ogni quanto controllare, quanti minuti dopo un'apertura o una chiusura, telefoni a cui scrivere se non sono d'accordo.
     LAYOUT.garage = { <porta>: { on, cam, domanda, ogni (minuti: 15…720, 0 = solo dopo i movimenti), dopo (false = no), dopoMin, tel: [notify],
                                  firma, lingua } }
   - La plancia crea e tiene allineata l'automazione «'Nduja · garage · <nome>» (id nduja_garage_<porta>): agli orari e dopo i movimenti chiama
     nduja_dashboard.controlla_garage (garage.py), che prende l'immagine, chiede all'IA, confronta con il sensore e salva l'esito nei dati della casa
     (sezione «garage»); se la risposta dice «avvisa» (primo disaccordo) scrive ai telefoni scelti, con l'immagine della telecamera.
     Spenta la funzione, o tolta la porta o la telecamera, l'automazione si toglie da sola.
   - Nella scheda Accessi (Sicurezza e Home) una riga sotto la porta: «📷 Telecamera e sensore d'accordo: chiusa» o «⚠️ La telecamera la vede
     aperta ma il sensore dice chiusa»; toccandola si apre l'esito con l'ora, l'immagine guardata e «↻ Ricontrolla adesso».
   - Se non sono d'accordo: avviso nella striscia degli Avvisi della Home (VISTE.garageAvvisi, avvisi.js). */
import { S, ACT, CHG, LAYOUT, VISTE, UI, IT, t, esc, nm, nmHA, ok, attr, idsDi, areaOf, AREAS, svcResp, ws, api, cached, uncache, toast,
  openSheet, closeSheet, render, isAdmin, etichettaNduja, ESEMPIO, ago } from "./core.js";
import { cambia, scegli } from "./edit.js";
import { casa } from "./casa.js";
import { iaVista, nomeIA, fotoSalvata, quandoFoto } from "./camextra.js";
import { accessi, formaAccesso, nomeAccesso, statoAccesso } from "./pages/sicurezza.js";
import { funzione, rigaFunzione, IA_IMMAGINI } from "./integrazioni.js";

/* come averlo (0.8.25): servono una telecamera che inquadra la porta del garage e un'IA di Home Assistant che accetta immagini */
const haGarage = () => { try { return accessi().some(a => formaAccesso(a) === "garage"); } catch { return false; } };
funzione("garageIA", { pagina: "sicurezza", paginaNome: () => t("Sicurezza · 🅿 garage", "Security · 🅿 garage"), icona: "🅿", ord: 50.2, integ: IA_IMMAGINI,
  titolo: () => t("Garage controllato con la telecamera", "Garage checked with the camera"),
  cosa: () => t("La tua IA guarda la telecamera del garage e controlla che il sensore della porta dica il vero; se non sono d'accordo ti avvisa.", "Your AI looks at the garage camera and checks the door sensor tells the truth; if they disagree it warns you."),
  testo: () => t("🅿 Controllo del garage con la telecamera: serve una telecamera che inquadra la porta e un'IA che accetta immagini.", "🅿 Garage check with the camera: it needs a camera framing the door and an AI that accepts images."),
  passi: () => [t("Poi in Sicurezza → ✏️ della porta del garage → «📷 Controllo con la telecamera»: scegli la telecamera che inquadra la porta. Serve un'IA con il suo «AI Task» (Home Assistant 2025.8 o dopo) che accetta immagini: la stessa di «✨ Cosa vede?».", "Then in Security → the garage door's ✏️ → «📷 Camera check»: pick the camera framing the door. It needs an AI with its «AI Task» (Home Assistant 2025.8 or later) that accepts images: the same one as «✨ What does it see?».")],
  manca: () => haGarage() && !iaVista() });

const SEZ = "garage", SVC = "controlla_garage";
const DOMANDA = () => t("La porta del garage è aperta o chiusa? Rispondi solo aperta o chiusa.", "Is the garage door open or closed? Answer only open or closed.");
const OGNI = () => [[15, t("Ogni 15 minuti", "Every 15 minutes")], [30, t("Ogni 30 minuti", "Every 30 minutes")], [60, t("Ogni ora", "Every hour")], [120, t("Ogni 2 ore", "Every 2 hours")],
  [180, t("Ogni 3 ore", "Every 3 hours")], [360, t("Ogni 6 ore", "Every 6 hours")], [720, t("Ogni 12 ore", "Every 12 hours")], [0, t("Mai: solo dopo aperture e chiusure", "Never: only after opening and closing")]];
const G = () => LAYOUT.garage || {};
const cfg = p => G()[p] || {};
const ogniDi = c => OGNI().some(([v]) => v === c.ogni) ? c.ogni : 60;
const dopoMin = c => { const v = Math.round(+c.dopoMin); return v >= 1 && v <= 30 ? v : 1; };
const dopoOn = c => c.dopo !== false;
const domandaDi = c => String(c.domanda || "").trim() || DOMANDA();

/* ================= chi c'è ================= */
/** le porte del garage degli Accessi */
export const porte = () => accessi().filter(a => formaAccesso(a) === "garage");
const portaDi = p => porte().find(a => a.id === p) || null;
const telecamere = () => idsDi("camera").filter(id => S[id]);
/** la telecamera proposta: nella stanza della porta o col nome «garage» (il flusso principale, non quello «sub») */
export function camAuto(p) {
  const L = telecamere().filter(id => !/map|mappa|radar|_sub\b|sub_?stream|_sd\b|snapshot|istantan/i.test(id));
  const g = id => /garage|box|autorimess|basculant/i.test(id + " " + nmHA(id));
  return L.find(id => g(id) && areaOf(id) === areaOf(p)) || L.find(g) || L.find(id => areaOf(p) && areaOf(id) === areaOf(p)) || null;
}
const camDi = p => { const c = cfg(p).cam; return c && S[c] ? c : null; };
/** il controllo è acceso per questa porta (con telecamera e IA)? */
export const attivo = p => cfg(p).on === true && !!camDi(p) && !!portaDi(p);
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" })) || null;
const haServizio = sv => !!sv?.nduja_dashboard?.[SVC];
const telefoni = () => Object.keys(servizi()?.notify || {}).filter(k => !["send_message", "persistent_notification", "notify"].includes(k) && !k.startsWith("alexa_media")).sort();
const nomeTel = k => k.replace(/^mobile_app_/, "📱 ").replace(/_/g, " ");

/* ================= l'esito (dati della casa, sezione «garage») ================= */
const esito = p => { const c = casa(SEZ); return c?.stato === "ok" ? c.dati?.[p] || null : null; };
const parola = k => ({ aperta: t("aperta", "open"), chiusa: t("chiusa", "closed"), muove: t("in movimento", "moving"), non_so: t("non lo so", "unknown"), incerta: t("non è sicura", "not sure") }[k] || k);
/** l'esito è di prima dell'ultimo movimento della porta? (l'automazione ricontrolla dopo i minuti scelti) */
function superato(p, e) {
  const a = portaDi(p); if (!a || !e?.quando) return false;
  const st = statoAccesso(a), src = S[st.src];
  return !!src && new Date(src.last_changed).getTime() > new Date(e.quando).getTime() + 5000;
}
/** [classe, testo lungo, testo corto] */
function frase(p, e) {
  if (LAVORA[p]) return ["run", "⏳ " + t("La telecamera sta guardando…", "The camera is looking…"), "⏳ " + t("guardo…", "looking…")];
  if (!e || (!e.esito && e.errore)) return e?.errore ? ["bad", "⚠️ " + t("Controllo non riuscito", "Check failed"), "⚠️ " + t("controllo non riuscito", "check failed")]
    : ["na", "📷 " + t("Non ancora controllata", "Not checked yet"), "📷 " + t("da controllare", "not checked yet")];
  if (e.accordo === true) return ["ok", "📷 " + t("Telecamera e sensore d'accordo: ", "Camera and sensor agree: ") + parola(e.esito), "📷 " + t("d'accordo: ", "agree: ") + parola(e.esito)];
  if (e.accordo === false) return ["bad", "⚠️ " + t(`La telecamera la vede ${parola(e.esito)} ma il sensore dice ${parola(e.sensore)}`, `The camera sees it ${parola(e.esito)} but the sensor says ${parola(e.sensore)}`),
    "⚠️ " + t(`la telecamera la vede ${parola(e.esito)}`, `camera sees it ${parola(e.esito)}`)];
  if (e.esito === "incerta") return ["na", "📷 " + t("La telecamera non è sicura", "The camera isn't sure"), "📷 " + t("la telecamera non è sicura", "camera not sure")];
  if (e.sensore === "muove") return ["na", "📷 " + t(`Controllata mentre si muoveva: la vede ${parola(e.esito)}`, `Checked while moving: it sees it ${parola(e.esito)}`), "📷 " + parola(e.esito)];
  return ["na", "📷 " + t("La telecamera la vede ", "The camera sees it ") + parola(e.esito), "📷 " + parola(e.esito)];
}
const quando = e => e?.quando ? quandoFoto(new Date(e.quando).getTime()) : "";

/** la riga sotto la porta, nella scheda Accessi (corta: nella Home) */
export function rigaGarage(a, corta = false) {
  if (!attivo(a.id)) return "";
  const e = esito(a.id), [k, lungo, breve] = frase(a.id, e), vecchio = e && superato(a.id, e) && !LAVORA[a.id];
  return `<button class="gr1 k-${k} ${vecchio ? "old" : ""} ${corta ? "sm" : ""}" data-act="grApri" data-id="${esc(a.id)}" title="${esc(lungo)}"><span class="tx">${esc(corta ? breve : lungo)}${e?.quando && !LAVORA[a.id] ? ` <small>· ${esc(quando(e))}</small>` : ""}</span><span class="st" aria-hidden="true">›</span></button>`;
}

/* ================= ricontrolla adesso ================= */
const LAVORA = {};
async function ricontrolla(p) {
  if (LAVORA[p]) return;
  if (!haServizio(servizi() || await ws({ type: "get_services" }).catch(() => null))) return toast(t("Riavvia Home Assistant: l'aggiornamento ha aggiunto il servizio che controlla il garage.", "Restart Home Assistant: the update added the service that checks the garage."), true);
  LAVORA[p] = true; render();
  try {
    const r = await svcResp("nduja_dashboard", SVC, { porta: p });
    if (r?.presto) toast("⏳ " + t("Controllata un momento fa: riprova tra qualche secondo", "Checked a moment ago: try again in a few seconds"));
    else if (r?.errore) toast("⚠️ " + r.errore, true);
  } catch (e) { toast(t("Controllo non riuscito: ", "Check failed: ") + (e?.message || e?.code || ""), true); }
  LAVORA[p] = false; render();
}

/* ================= l'immagine guardata ================= */
const FOTO = {};   // porta -> { chiave, src }
async function blob(u) { try { const r = await fetch(u, { cache: "no-store" }); return r.ok ? URL.createObjectURL(await r.blob()) : null; } catch { return null; } }
function foto(p, e) {
  const chiave = (e?.foto || "") + "|" + (e?.quando || "");
  if (!e?.foto) return null;
  const f = FOTO[p];
  if (f?.chiave === chiave) return f.src;
  if (f?.src?.startsWith?.("blob:")) URL.revokeObjectURL(f.src);
  FOTO[p] = { chiave, src: null };
  ws({ type: "media_source/resolve_media", media_content_id: e.foto }).then(r => r?.url ? blob(r.url) : null)
    .then(u => { if (FOTO[p]?.chiave === chiave) { FOTO[p].src = u || "x"; render(); } else if (u) URL.revokeObjectURL(u); }).catch(() => { if (FOTO[p]?.chiave === chiave) { FOTO[p].src = "x"; render(); } });
  return null;
}

/* ================= l'esito aperto ================= */
let APERTA = null;
function foglioEsito() {
  const p = APERTA, a = portaDi(p); if (!a) return `<div class="sh-head"><h3>🅿</h3><button class="x" data-act="sheetClose">×</button></div>`;
  const e = esito(p), [k, lungo] = frase(p, e), src = foto(p, e), cam = camDi(p), vecchio = e && superato(p, e);
  const img = src && src !== "x" ? `<img src="${esc(src)}" alt="${esc(t("Immagine guardata dall'IA", "Image the AI looked at"))}">`
    : e?.foto && !src ? `<span class="gr1fx" aria-hidden="true">⏳</span>` : cam && attr(cam, "entity_picture") ? `<img src="${esc(attr(cam, "entity_picture"))}" alt="${esc(nm(cam))}">` : `<span class="gr1fx" aria-hidden="true">📷</span>`;
  const sotto = src && src !== "x" ? t("Immagine guardata dall'IA", "Image the AI looked at") : cam ? t("Anteprima di adesso della telecamera", "Current preview from the camera") : "";
  return `<div class="sh-head"><div><h3>🅿 ${esc(nomeAccesso(a))}</h3><div class="small muted">${cam ? "📷 " + esc(nm(cam)) : ""}${e?.ia ? " · ✨ " + esc(nomeIA(e.ia)) : ""}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="gr1e k-${k}"><b>${esc(lungo)}</b>${e?.quando ? `<span>${t("Controllata ", "Checked ")}${esc(quando(e))} · ${esc(ago(e.quando))}${vecchio ? " · " + t("la porta si è mossa dopo", "the door moved since") : ""}</span>` : ""}</div>
    ${e?.errore ? `<div class="gr1err">⚠️ ${esc(e.errore)}${e.errore_quando ? ` <small>(${esc(quandoFoto(new Date(e.errore_quando).getTime()))})</small>` : ""}</div>` : ""}
    <figure class="gr1f">${img}${sotto ? `<figcaption>${esc(sotto)}</figcaption>` : ""}</figure>
    ${e?.esito ? `<div class="gr1d"><div><span>✨ ${t("L'IA ha risposto", "The AI answered")}</span><b>${e.risposta ? "«" + esc(e.risposta) + "»" : "—"}</b></div>
      <div><span>📡 ${t("Il sensore diceva", "The sensor said")}</span><b>${esc(parola(e.sensore))}</b></div></div>` : ""}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="grOra" data-id="${esc(p)}" ${LAVORA[p] ? "disabled" : ""}>${LAVORA[p] ? "⏳ " + t("Guardo…", "Looking…") : "↻ " + t("Ricontrolla adesso", "Check again now")}</button>
      ${isAdmin() ? `<button class="btn" data-act="grCfg" data-id="${esc(p)}">⚙️ ${t("Impostazioni", "Settings")}</button>` : ""}</div>
    <p class="small muted" style="margin-top:12px">${t("Ogni controllo manda un'immagine della telecamera alla tua IA (può costare, se è a pagamento). Può sbagliare: per le cose importanti guarda tu.", "Each check sends a camera image to your AI (it may cost, if it's a paid plan). It can be wrong: for important things, check yourself.")}</p>`;
}

/* ================= impostazioni (✏️ della porta, solo amministratori) ================= */
let CFG = null;   // { p, indietro }
const ck = (on, act, k, n) => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}"><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
function foglioCfg() {
  const p = CFG.p, a = portaDi(p); if (!a) return `<div class="sh-head"><h3>🅿</h3><button class="x" data-act="sheetClose">×</button></div>`;
  const c = cfg(p), on = c.on === true, cam = camDi(p), ia = iaVista(), sv = servizi(), tel = telefoni(), auto = camAuto(p);
  const sw = (acceso, act, testo, sotto) => `<div class="li gr1sw"><div class="tx"><b>${testo}</b>${sotto ? `<span>${sotto}</span>` : ""}</div><button class="sw ${acceso ? "on" : ""}" data-act="${act}" aria-pressed="${acceso}" aria-label="${esc(testo)}"><i></i></button></div>`;
  const nienteCam = !idsDi("camera").length ? `<div class="gr1err">📷 ${t("Serve una telecamera che inquadra la porta del garage: aggiungi in Home Assistant l'integrazione della tua telecamera, poi torna qui.", "You need a camera framing the garage door: add your camera's integration in Home Assistant, then come back here.")}</div>` : "";
  const avviso = !ia ? (rigaFunzione("garageIA") || `<div class="gr1err">⚠️ ${t("Serve un'IA in Home Assistant che accetta immagini (ai_task: Google Gemini, OpenAI, Anthropic, Ollama con un modello che vede…). È la stessa di «✨ Cosa vede?» delle telecamere.", "You need an AI in Home Assistant that accepts images (ai_task: Google Gemini, OpenAI, Anthropic, Ollama with a vision model…). It's the same one as the cameras' «✨ What does it see?».")}</div>`)
    : sv && !haServizio(sv) ? `<div class="gr1err">⚠️ ${t("Riavvia Home Assistant: l'aggiornamento ha aggiunto il servizio che controlla il garage. Dopo il riavvio la plancia crea l'automazione da sola.", "Restart Home Assistant: the update added the service that checks the garage. After the restart the dashboard creates the automation by itself.")}</div>` : "";
  return `<div class="sh-head"><div><h3>📷 ${t("Controllo con la telecamera", "Camera check")}</h3><div class="small muted">${esc(nomeAccesso(a))} · ${t("vale per tutta la casa", "applies to the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${CFG.indietro ? `<button class="btn sm" data-act="grIndietro" style="margin-bottom:10px">‹ ${t("Torna alla porta", "Back to the door")}</button>` : ""}
    <p class="small muted" style="margin:0 0 10px">${t("La tua IA guarda l'immagine della telecamera e dice se la porta è aperta o chiusa; la plancia lo confronta con il sensore e ti avvisa se non sono d'accordo (sensore guasto, porta rimasta a metà…).", "Your AI looks at the camera image and says whether the door is open or closed; the dashboard compares it with the sensor and warns you if they disagree (broken sensor, door stuck halfway…).")}</p>
    ${nienteCam}${avviso}
    ${sw(on, "grOn", t("Controlla con la telecamera", "Check with the camera"), on ? t("Acceso: la plancia ha creato l'automazione «'Nduja · garage» in Home Assistant.", "On: the dashboard created the «'Nduja · garage» automation in Home Assistant.") : t("Spento: nessun controllo e nessuna automazione.", "Off: no checks and no automation."))}
    <div class="fl1">📷 ${t("Telecamera", "Camera")}</div>
    <button class="li" data-act="grCam" style="width:100%;text-align:left"><span class="ic">📷</span><div class="tx"><b>${cam ? esc(nm(cam)) : t("Scegli la telecamera", "Pick the camera")}</b><span>${cam ? esc(cam) + (c.cam ? "" : " · ✨ " + t("proposta", "suggested")) : auto ? t("Proposta: ", "Suggested: ") + esc(nm(auto)) : t("Quella che inquadra la porta del garage", "The one that frames the garage door")}</span></div><span class="st">›</span></button>
    ${cam && fotoSalvata(cam) ? `<p class="small muted gr1n">⚠️ ${t("Questa telecamera dà l'ultima foto che ha salvato (Arlo, Blink, Ring…): il controllo guarda quella, che può essere vecchia.", "This camera gives the last photo it saved (Arlo, Blink, Ring…): the check looks at that one, which may be old.")}</p>` : ""}
    <div class="fl1">✨ ${t("Cosa chiedere all'IA", "What to ask the AI")}</div>
    <textarea class="gr1q" rows="2" maxlength="300" data-chg="grDomanda" aria-label="${esc(t("Domanda all'IA", "Question for the AI"))}" placeholder="${esc(DOMANDA())}">${esc(c.domanda || "")}</textarea>
    <p class="small muted gr1n">${t("Vuoto: la domanda di partenza. La risposta deve dire «aperta» o «chiusa»; se non è chiara, la plancia non dà torto a nessuno.", "Empty: the default question. The answer must say «open» or «closed»; if it isn't clear, the dashboard doesn't blame anyone.")} ${ia ? t("IA usata: ", "AI used: ") + "<b>" + esc(nomeIA(ia)) + "</b> " + t("(si cambia in ✏️ di una telecamera, «Cosa vede?»).", "(change it in a camera's ✏️, «What does it see?»).") : ""}</p>
    <div class="fl1">⏰ ${t("Quando controllare", "When to check")}</div>
    <label class="fld1"><span>${t("Ogni quanto", "How often")}</span><select data-chg="grOgni">${OGNI().map(([v, n]) => `<option value="${v}" ${ogniDi(c) === v ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
    ${sw(dopoOn(c), "grDopo", t("Anche dopo ogni apertura e chiusura", "Also after each opening and closing"), t(`${dopoMin(c)} ${dopoMin(c) === 1 ? "minuto" : "minuti"} dopo che la porta (o il suo sensore) si è fermata.`, `${dopoMin(c)} ${dopoMin(c) === 1 ? "minute" : "minutes"} after the door (or its sensor) stopped.`))}
    ${dopoOn(c) ? `<label class="fld1"><span>${t("Minuti dopo il movimento", "Minutes after the movement")}</span><input type="number" inputmode="numeric" min="1" max="30" value="${dopoMin(c)}" data-chg="grDopoMin"></label>` : ""}
    <div class="fl1">📱 ${t("Se non sono d'accordo, scrivi a", "If they disagree, message")}</div>
    <div class="cks1">${tel.map(k => ck((c.tel || []).includes(k), "grTel", k, esc(nomeTel(k)))).join("") || `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>
    <p class="small muted gr1n">${t("Una notifica sola, con l'immagine della telecamera; la prossima solo dopo che sono tornati d'accordo. Nessun telefono scelto: solo l'avviso nella Home.", "One notification, with the camera image; the next one only after they agree again. No phone chosen: only the alert on Home.")}</p>
    ${on && cam ? `<div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="grOra" data-id="${esc(p)}" ${LAVORA[p] ? "disabled" : ""}>${LAVORA[p] ? "⏳ " + t("Guardo…", "Looking…") : "↻ " + t("Prova adesso", "Try it now")}</button>
      ${esito(p) ? `<button class="btn" data-act="grApri" data-id="${esc(p)}">📷 ${t("Ultimo controllo", "Last check")}</button>` : ""}</div>` : ""}
    <p class="small muted gr1n">${t("L'automazione la scrive la plancia: le modifiche fatte a mano in Home Assistant si perdono. Ogni controllo è una richiesta alla tua IA (può costare, se è a pagamento).", "The dashboard writes the automation: changes made by hand in Home Assistant are lost. Each check is a request to your AI (it may cost, if it's a paid plan).")}</p>`;
}
const salvaG = (p, fn, msg) => cambia(l => { const g = l.garage = JSON.parse(JSON.stringify(l.garage || {})); const c = g[p] = g[p] || {}; fn(c); if (!Object.keys(c).length) delete g[p]; if (!Object.keys(g).length) delete l.garage; }, msg);
const scelta = (p, fn, msg) => salvaG(p, fn, msg).then(() => allinea(true));
/** apre le impostazioni del controllo; indietro: per tornare a ✏️ della porta */
export function apriCfg(p, indietro = null) { CFG = { p, indietro }; uncache("services"); openSheet(foglioCfg); }
/** la voce in ✏️ della porta (sicurezza.js) */
export function voceConfig(a) {
  if (!isAdmin() || formaAccesso(a) !== "garage") return "";
  const c = cfg(a.id), cam = camDi(a.id), on = c.on === true;
  return `<div class="fl1">📷 ${t("Controllo con la telecamera", "Camera check")}</div>
    <button class="li" data-act="acGarage" style="width:100%;text-align:left"><span class="ic">${on ? "✅" : "📷"}</span><div class="tx"><b>${on && cam ? t("Acceso", "On") + " · " + esc(nm(cam)) : t("Spento", "Off")}</b>
      <span>${on ? esc(OGNI().find(([v]) => v === ogniDi(c))[1]) + (dopoOn(c) ? " · " + t("e dopo ogni movimento", "and after each movement") : "") : t("L'IA guarda la telecamera e controlla che il sensore dica il vero.", "The AI looks at the camera and checks the sensor tells the truth.")}</span></div><span class="st">›</span></button>`;
}

/* ================= l'automazione ================= */
const slug = p => p.split(".")[1];
const AUT = p => "nduja_garage_" + slug(p);
const autId = p => idsDi("automation").find(e => attr(e, "id") === AUT(p)) || null;
/** minuto fisso dell'ora (da 2 a 57, dal nome): le automazioni di case diverse non partono tutte allo scoccare dell'ora */
const minuto = p => { let h = 7; for (const ch of p) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return 2 + h % 56; };
const vuole = (p, sv) => attivo(p) && !!iaVista() && haServizio(sv);
function automazione(p) {
  const c = cfg(p), a = portaDi(p), nome = nomeAccesso(a), cam = camDi(p), sens = a.sensore && S[a.sensore] ? a.sensore : null, ogni = ogniDi(c);
  const T = [];
  if (ogni) T.push(ogni < 60 ? { trigger: "time_pattern", minutes: "/" + ogni, id: "orario" } : ogni === 60 ? { trigger: "time_pattern", minutes: minuto(p), id: "orario" }
    : { trigger: "time_pattern", hours: "/" + ogni / 60, minutes: minuto(p), id: "orario" });
  if (dopoOn(c)) T.push({ trigger: "state", entity_id: [p, ...(sens ? [sens] : [])], not_from: ["unavailable", "unknown"], not_to: ["unavailable", "unknown"], for: { minutes: dopoMin(c) }, id: "movimento" });
  const tel = (c.tel || []).filter(k => !servizi()?.notify || servizi().notify[k]);
  const P = IT ? "{{ esito.esito }}" : "{{ {'aperta': 'open', 'chiusa': 'closed'}.get(esito.esito, esito.esito) }}";
  const Q = IT ? "{{ esito.sensore }}" : "{{ {'aperta': 'open', 'chiusa': 'closed'}.get(esito.sensore, esito.sensore) }}";
  const msg = t(`⚠️ La telecamera vede la porta ${P}, ma il sensore dice ${Q}.`, `⚠️ The camera sees the door ${P}, but the sensor says ${Q}.`);
  return { id: AUT(p), alias: "'Nduja · garage · " + nome,
    description: t(`Creata da 'Nduja Dashboard (Sicurezza → ✏️ della porta → 📷 Controllo con la telecamera): chiede alla tua IA se ${nome} è aperta o chiusa guardando ${nm(cam)} e la confronta con il sensore. Si cambia dalla plancia.`,
      `Created by 'Nduja Dashboard (Security → the door's ✏️ → 📷 Camera check): asks your AI whether ${nome} is open or closed by looking at ${nm(cam)} and compares it with the sensor. Change it from the dashboard.`),
    triggers: T, conditions: [],
    actions: [{ action: "nduja_dashboard." + SVC, data: { porta: p }, response_variable: "esito", continue_on_error: true },
      ...(tel.length ? [{ if: [{ condition: "template", value_template: "{{ esito is defined and esito.avvisa | default(false) }}" }],
        then: tel.map(k => ({ action: "notify." + k, data: { title: "🅿 " + nome, message: msg, ...(k.startsWith("mobile_app_") ? { data: { image: "/api/camera_proxy/" + cam, tag: AUT(p) } } : {}) }, continue_on_error: true })) }] : [])],
    mode: "single", max_exceeded: "silent" };
}
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.alias, cfg.description, cfg.triggers, cfg.actions])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie le automazioni del garage quando cambiano le scelte, la porta o la telecamera (solo amministratori) */
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;
  if (!isAdmin() || scrivendo || ESEMPIO && !forza) return;
  if (!forza && Date.now() - provato < 60e3) return;
  provato = Date.now();
  scrivendo = true;
  try { await allinea0(forza); } finally { scrivendo = false; if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  const sv = (forza ? null : servizi()) || await ws({ type: "get_services" }).catch(() => null);
  if (!sv) return;
  const cambi = {};
  for (const p of Object.keys(G())) {
    const c = cfg(p), esiste = !!autId(p) || !!c.firma;
    if (!vuole(p, sv)) {
      /* senza il servizio (Home Assistant non ancora riavviato) non tocco niente: resta com'era */
      if (!esiste || (attivo(p) && !haServizio(sv))) continue;
      await api("DELETE", "/api/config/automation/config/" + AUT(p)).catch(() => {});
      cambi[p] = { firma: null };
      continue;
    }
    if (!forza && c.lingua && c.lingua !== (IT ? "it" : "en")) continue;   // l'ha scritta un amministratore in un'altra lingua
    const conf = automazione(p), f = firma(conf);
    if (f === c.firma && autId(p)) continue;
    try {
      await api("POST", "/api/config/automation/config/" + AUT(p), conf);
      if (!autId(p)) etichettaNduja(() => autId(p));
      cambi[p] = { firma: f, lingua: IT ? "it" : "en" };
    } catch (e) { console.warn("nduja garage automazione", e); if (forza) toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
  }
  if (Object.keys(cambi).length) await cambia(l => { const g = l.garage = JSON.parse(JSON.stringify(l.garage || {}));
    for (const [p, x] of Object.entries(cambi)) { if (!g[p]) continue; if (x.firma) { g[p].firma = x.firma; g[p].lingua = x.lingua; } else { delete g[p].firma; delete g[p].lingua; } } });
}

/* ================= azioni ================= */
Object.assign(ACT, {
  grApri: el => { APERTA = el.dataset.id; uncache("services"); openSheet(foglioEsito); },
  grOra: el => ricontrolla(el.dataset.id),
  grCfg: el => apriCfg(el.dataset.id, null),
  grIndietro: () => { const f = CFG?.indietro; if (f) f(); else closeSheet(); },
  grOn: () => { const p = CFG.p, c = cfg(p), on = c.on !== true;
    if (on && !iaVista()) return toast(t("Serve un'IA che accetta immagini (ai_task)", "You need an AI that accepts images (ai_task)"), true);
    const cam = camDi(p) || camAuto(p);
    if (on && !cam) { toast(t("Scegli prima la telecamera", "Pick the camera first"), true); return ACT.grCam(); }
    scelta(p, x => { if (on) { x.on = true; if (!x.cam) x.cam = cam; } else x.on = false; }, on ? "📷 " + t("Controllo acceso", "Check on") : "📷 " + t("Controllo spento", "Check off")); },
  grCam: () => { const p = CFG.p, ind = CFG.indietro;
    scegli({ titolo: "📷 " + t("Telecamera del garage", "Garage camera"), sotto: t("Quella che inquadra la porta: l'IA guarda la sua immagine.", "The one that frames the door: the AI looks at its image."),
      filtro: id => id.startsWith("camera."), area: areaOf(p), attuale: cfg(p).cam || null, auto: camAuto(p) || false,
      onPick: id => scelta(p, x => { if (id && id.startsWith("camera.")) x.cam = id; else { const a = camAuto(p); if (a) x.cam = a; else delete x.cam; } }, "📷 " + nm(id || camAuto(p) || "camera.?"))
        .then(() => apriCfg(p, ind)) }); },
  grDopo: () => { const p = CFG.p; scelta(p, x => { if (x.dopo === false) delete x.dopo; else x.dopo = false; }); },
  grTel: el => { const p = CFG.p, k = el.dataset.k; scelta(p, x => { const L = new Set(x.tel || []); L.has(k) ? L.delete(k) : L.add(k); x.tel = [...L].sort(); if (!x.tel.length) delete x.tel; }); },
});
CHG.grOgni = el => { const p = CFG.p, v = +el.value; scelta(p, x => { if (v === 60) delete x.ogni; else x.ogni = v; }, "⏰ " + (OGNI().find(([k]) => k === v)?.[1] || "")); };
CHG.grDopoMin = el => { const p = CFG.p, v = Math.min(30, Math.max(1, Math.round(+el.value) || 1)); el.value = v; scelta(p, x => { if (v === 1) delete x.dopoMin; else x.dopoMin = v; }); };
CHG.grDomanda = el => { const p = CFG.p, v = String(el.value || "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (v === (cfg(p).domanda || "")) return;
  scelta(p, x => { if (v && v !== DOMANDA()) x.domanda = v; else delete x.domanda; }, "✨ " + t("Domanda salvata", "Question saved")); };

/* ================= avvisi della Home (avvisi.js) ================= */
VISTE.garageAvvisi = () => porte().filter(a => attivo(a.id)).flatMap(a => {
  const e = esito(a.id); if (e?.accordo !== false || superato(a.id, e)) return [];
  return [{ k: "gar:" + a.id + e.quando, ic: "🅿", b: esc(nomeAccesso(a)) + ": " + esc(t(`la telecamera la vede ${parola(e.esito)}, il sensore dice ${parola(e.sensore)}`, `the camera sees it ${parola(e.esito)}, the sensor says ${parola(e.sensore)}`)),
    s: t("controllata ", "checked ") + quando(e), act: "grApri", aid: a.id, cls: "alert" }];
});
