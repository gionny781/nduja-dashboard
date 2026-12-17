/* 📬 Posta nella cassetta (0.8.38, #36, idea di Fabrizio): un badge in cima, accanto all'allarme.
   - Il sensore nella cassetta (movimento, vibrazione, apertura…) passa da «off» a «on»: posta.py (anche a plancia chiusa) segna «arrivata»
     nei dati della casa (sezione «posta») e il badge diventa giallo con l'ora: «📬 10:42», «📬 ieri 10:42». Toccandolo: «L'hai ritirata?» → «✓ Sì»
     chiama nduja_dashboard.posta (azione: ritirata) e il badge torna 📭 su tutti i dispositivi. Funziona per tutti gli utenti.
   - Senza posta: 📭 verde, oppure niente (scelta). Senza sensore scelto: niente badge, niente avvisi, niente automazione, niente di niente.
   - Facoltativi: ritirata da sola con un secondo sensore, azzeramento da solo, notifica sul telefono col tasto «✓ Ritirata», annuncio sulle casse
     (solo di giorno), l'interruttore che hai già (input_boolean), l'avviso nella Home e la riga nel riassunto della casa.
   Scelte (solo amministratori, Home → ✏️ Modifica → 🏷️ Badge → 📬 Posta): LAYOUT.posta = { sensore, vuota: "verde" | "nascosto", ritiro, dopo,
     azzera: "mai" | "ore" | "mezzanotte", ore, interruttore, notifica, tel: [notify], annuncio: { on, a: [media_player], testo, casa }, riassunto, firma, lingua }.
   L'automazione «'Nduja · posta» (id nduja_posta) la scrive la plancia quando c'è la notifica o l'annuncio, e la toglie quando si spengono. */
import { S, ACT, CHG, LAYOUT, STRIP_PRIMA, VISTE, AGGIUNGI, IT, LOC, t, esc, nm, ok, attr, idsDi, deviceClass, isAdmin, openSheet, closeSheet,
  toast, svcResp, ws, api, cached, uncache, etichettaNduja, ESEMPIO, hhmm } from "./core.js";
import { cambia, scegli } from "./edit.js";
import { casa } from "./casa.js";
import { azioniParla, tutteCasse, nomeCassa, isAlexa, orariGiorno } from "./annunci.js";

const SEZ = "posta", ENT = "sensor.nduja_posta", AID = "nduja_posta", TASTO = "NDUJA_POSTA_RITIRATA";
const C = () => LAYOUT.posta || {};
const attiva = () => !!C().sensore;
/** i dati della sezione «posta» (null finché non arrivano) */
const dati = () => { const c = casa(SEZ); return c?.stato === "ok" ? c.dati || {} : null; };
const arrivata = d => d?.stato === "arrivata" && !!d.arrivata;

/* ---------- testi ---------- */
/** «10:42» oggi, «ieri 10:42», «sab 10:42» in settimana, «12/12 10:42» più indietro */
export function quando(iso) {
  const d = new Date(iso); if (isNaN(d)) return "";
  const g = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), giorni = Math.round((g(new Date()) - g(d)) / 864e5), h = hhmm(d);
  if (giorni <= 0) return h;
  if (giorni === 1) return t("ieri ", "yesterday ") + h;
  if (giorni < 7) return d.toLocaleDateString(LOC, { weekday: "short" }).replace(".", "") + " " + h;
  return d.toLocaleDateString(LOC, { day: "numeric", month: "numeric" }) + " " + h;
}
/** chi l'ha ritirata, in parole */
const chi = da => !da ? "" : da === "sensore" ? t("dal sensore", "by the sensor") : da === "auto" ? t("da sola", "automatically") : da === "telefono" ? t("dal telefono", "from the phone") : t("da ", "by ") + da;
const volte = v => +v > 1 ? t(`${v} volte`, `${v} times`) : "";

/* ---------- 🏷️ il badge ---------- */
function pillPosta() {
  if (!attiva()) return "";
  allinea();
  const d = dati(); if (!d) return "";
  const s = C().sensore;
  if (arrivata(d)) {
    const q = quando(d.arrivata), tx = t("Posta arrivata alle ", "Mail arrived at ") + q + (S[s] ? " · " + nm(s) : "") + (+d.volte > 1 ? " · " + volte(d.volte) : "");
    return `<button class="pillv bd1 at pr1 po1p" data-act="bdPosta" title="${esc(tx)}" aria-label="${esc(tx)}">📬 ${esc(q)}${+d.volte > 1 ? `<small class="bd1n">${+d.volte}</small>` : ""}</button>`;
  }
  if (C().vuota === "nascosto") return "";
  const tx = ok(s) ? t("Niente posta", "No mail") + (d.ritirata ? " · " + t("ultima ritirata ", "last collected ") + quando(d.ritirata) : "") : t("Sensore della posta non raggiungibile", "Mailbox sensor unavailable");
  return `<button class="pillv bd1 ${ok(s) ? "ok" : "na"} po1p" data-act="bdPosta" title="${esc(tx)}" aria-label="${esc(tx)}">📭</button>`;
}
STRIP_PRIMA.push(pillPosta);

/* ---------- foglio «l'hai ritirata?» (tutti gli utenti) ---------- */
function storiaHtml(d, quante) {
  const L = (Array.isArray(d.storia) ? d.storia : []).filter(x => x && x.a && !(arrivata(d) && x.a === d.arrivata)).slice(0, quante);   // senza l'arrivo di adesso, già detto sopra
  if (!L.length) return "";
  return `<ul class="po1s">${L.map(x => `<li><b>📬 ${esc(quando(x.a))}</b><span>${x.r ? "→ " + t("ritirata ", "collected ") + esc(quando(x.r)) + (x.d ? " " + esc(chi(x.d)) : "") : t("ancora nella cassetta", "still in the mailbox")}${+x.v > 1 ? " · " + esc(volte(x.v)) : ""}</span></li>`).join("")}</ul>`;
}
function foglio() {
  const d = dati() || {}, arr = arrivata(d), s = C().sensore;
  const testa = `<div class="sh-head"><div><h3>📬 ${t("Posta", "Mail")}</h3><div class="small muted">${esc(S[s] ? nm(s) : s || "")}</div></div><button class="x" data-act="sheetClose">×</button></div>`;
  const cfg = isAdmin() ? `<button class="btn sm ghost" data-act="poCfg" style="margin-top:12px">⚙️ ${t("Impostazioni", "Settings")}</button>` : "";
  if (arr) return `${testa}
    <div class="po1q"><span class="po1i" aria-hidden="true">📬</span><div><b>${t("La posta è arrivata alle ", "The mail arrived at ")}${esc(quando(d.arrivata))}.</b><span>${t("L'hai ritirata?", "Have you collected it?")}${+d.volte > 1 ? " · " + t(`il sensore è scattato ${d.volte} volte`, `the sensor went off ${d.volte} times`) : ""}</span></div></div>
    <div class="po1b"><button class="btn pri" data-act="poRitirata">✓ ${t("Sì, ritirata", "Yes, collected")}</button><button class="btn" data-act="sheetClose">${t("Non ancora", "Not yet")}</button></div>
    ${storiaHtml(d, 5).replace('<ul class="po1s">', `<div class="fl1">${t("Ultime volte", "Recent times")}</div><ul class="po1s">`)}${cfg}`;
  return `${testa}
    <div class="po1q"><span class="po1i" aria-hidden="true">📭</span><div><b>${t("Niente posta nella cassetta", "No mail in the mailbox")}</b><span>${ok(s) ? t("Il badge diventa giallo quando arriva.", "The badge turns yellow when it arrives.") : t("Il sensore della cassetta non è raggiungibile.", "The mailbox sensor is unavailable.")}</span></div></div>
    ${storiaHtml(d, 1).replace('<ul class="po1s">', `<div class="fl1">${t("L'ultima volta", "Last time")}</div><ul class="po1s">`)}
    <div class="po1b" style="margin-top:12px"><button class="btn ghost" data-act="poArrivata">📬 ${t("Segna come arrivata", "Mark as arrived")}</button></div>${cfg}`;
}
async function segna(azione) {
  try {
    await svcResp("nduja_dashboard", "posta", { azione });
    closeSheet();
    toast(azione === "ritirata" ? "📭 " + t("Posta ritirata", "Mail collected") : "📬 " + t("Posta segnata come arrivata", "Mail marked as arrived"));
  } catch (e) {
    const m = e?.message || e?.code || "";
    toast(t("Non riuscito: ", "Failed: ") + (/not.?found|unknown|non trovat/i.test(m) ? t("riavvia Home Assistant per finire l'aggiornamento", "restart Home Assistant to finish the update") : m), true);
  }
}

/* ---------- 🔔 negli Avvisi della Home (avvisi.js) e nel riassunto ---------- */
VISTE.postaAvvisi = () => {
  if (!attiva()) return [];
  const d = dati(); if (!arrivata(d)) return [];
  return [{ k: "posta:" + d.arrivata, ic: "📬", b: t("È arrivata la posta", "The mail is here"), s: t("alle ", "at ") + esc(quando(d.arrivata)) + (+d.volte > 1 ? " · " + esc(volte(d.volte)) : ""), act: "bdPosta" }];
};
/** per il riassunto (riassunto.js): la riga c'è solo col sensore scelto e se non l'hai spenta */
VISTE.postaRiassunto = () => attiva() && C().riassunto !== false;
VISTE.postaEnt = ENT;

/* ---------- 📱 🔊 automazione «'Nduja · posta» ---------- */
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" })) || null;
const telefoni = () => Object.keys(servizi()?.notify || {}).filter(k => k.startsWith("mobile_app_")).sort();
const nomeTel = k => "📱 " + k.replace(/^mobile_app_/, "").replace(/_/g, " ");
const destinatari = c => Array.isArray(c.tel) ? c.tel.filter(k => !servizi() || telefoni().includes(k)) : telefoni();
const pulito = s => String(s || "").replace(/[{}%#]/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
const TESTO = () => t("È arrivata la posta", "The mail is here");
const ann = () => ({ a: [], casa: true, ...(C().annuncio || {}) });
const haServizio = sv => !!sv?.nduja_dashboard?.posta;
function autPosta(sv) {
  const c = C(); if (!c.sensore || !haServizio(sv)) return null;
  const T = c.notifica ? destinatari(c) : [], A = ann(), casse = A.on ? (A.a || []).filter(id => S[id]) : [];
  const parla = casse.length ? azioniParla(casse, pulito(A.testo) || TESTO(), A.tipo) : [];
  if (!T.length && !parla.length) return null;
  const ora = `{{ as_timestamp(state_attr('${ENT}', 'arrivata_alle'), 0) | timestamp_custom('%H:%M') }}`;
  const [daG, daN] = orariGiorno();
  const manda = (dati, extra = {}) => ({ repeat: { for_each: T, sequence: [{ action: "notify.{{ repeat.item }}", data: { ...dati, data: { tag: AID, group: AID, ...extra } }, continue_on_error: true }] } });
  const arrivo = [
    ...(T.length ? [manda({ title: "📬 " + TESTO(), message: t("Nella cassetta dalle ", "In the mailbox since ") + ora }, { actions: [{ action: TASTO, title: "✓ " + t("Ritirata", "Collected") }] })] : []),
    ...(parla.length ? [{ if: [{ condition: "time", after: daG + ":00", before: daN + ":00" }, ...(A.casa !== false ? [{ condition: "numeric_state", entity_id: "zone.home", above: 0 }] : [])], then: parla }] : [])];
  return { id: AID, alias: "'Nduja · " + t("posta", "mail"),
    description: t("Creata da 'Nduja Dashboard (Home → ✏️ → 🏷️ Badge → 📬 Posta): quando arriva la posta lo dice sul telefono" + (parla.length ? " e sulle casse (solo di giorno)" : "") + ", col tasto «Ritirata». Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Home → ✏️ → 🏷️ Badges → 📬 Mail): when the mail arrives it tells the phones" + (parla.length ? " and the speakers (daytime only)" : "") + ", with a «Collected» button. Change it from the dashboard."),
    triggers: [{ trigger: "state", entity_id: ENT, from: "vuota", to: "arrivata", id: "arrivo" },
      ...(T.length ? [{ trigger: "state", entity_id: ENT, from: "arrivata", to: "vuota", id: "ritiro" },
        { trigger: "event", event_type: "mobile_app_notification_action", event_data: { action: TASTO }, id: "tasto" }] : [])],
    conditions: [],
    actions: [{ choose: [
      { conditions: [{ condition: "trigger", id: "arrivo" }], sequence: arrivo },
      ...(T.length ? [{ conditions: [{ condition: "trigger", id: "tasto" }], sequence: [{ action: "nduja_dashboard.posta", data: { azione: "ritirata", da: "telefono" } }] },
        { conditions: [{ condition: "trigger", id: "ritiro" }], sequence: [manda({ message: "clear_notification" })] }] : [])] }],
    mode: "queued", max: 5 };
}
const autId = () => idsDi("automation").find(e => attr(e, "id") === AID) || null;
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.alias, cfg.description, cfg.triggers, cfg.conditions, cfg.actions])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie l'automazione (solo amministratori; al massimo una volta al minuto se non forza) */
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;
  if (!isAdmin() || scrivendo || ESEMPIO && !forza) return;
  if (!forza && (!attiva() || Date.now() - provato < 60e3)) return;
  provato = Date.now(); scrivendo = true;
  try { await allinea0(forza); } catch (e) { console.warn("nduja posta", e); } finally { scrivendo = false; if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  const c = C(), esiste = !!autId() || !!c.firma;
  if (!c.sensore && !esiste) return;   // chi non usa la posta: niente
  const sv = (forza ? null : servizi()) || await ws({ type: "get_services" }).catch(() => null);
  if (!sv) return;
  const cfg = autPosta(sv);
  if (!cfg) {
    if (!esiste || (c.sensore && !haServizio(sv))) return;   // Home Assistant non ancora riavviato: resta com'era
    await api("DELETE", "/api/config/automation/config/" + AID).catch(() => {});
    if (c.firma) await cambia(l => { if (l.posta) { l.posta = { ...l.posta }; delete l.posta.firma; delete l.posta.lingua; } });
    return;
  }
  if (!forza && c.lingua && c.lingua !== (IT ? "it" : "en")) return;   // l'ha scritta un amministratore in un'altra lingua
  const f = firma(cfg);
  if (f === c.firma && autId()) return;
  try {
    await api("POST", "/api/config/automation/config/" + AID, cfg);
    if (!autId()) etichettaNduja(autId);
    await cambia(l => { l.posta = { ...(l.posta || {}), firma: f, lingua: IT ? "it" : "en" }; });
  } catch (e) { console.warn("nduja automazione posta", e); if (forza) toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
}

/* ---------- ⚙️ scelte (amministratori) ---------- */
const CLASSI = ["motion", "occupancy", "presence", "opening", "door", "vibration", "moving", "window", "garage_door"];
const NOME_POSTA = /(^|[^a-z])(posta|cassetta|mailbox|letterbox|postbox|briefkasten|buca[ _]?(delle[ _]?)?lettere)([^a-z]|$)/i;   // parole intere: non «postazione», non i sensori di Mail and Packages
const adatto = id => id.startsWith("binary_sensor.") && (CLASSI.includes(deviceClass(id)) || NOME_POSTA.test(id + " " + nm(id)));
const conNomePosta = () => idsDi("binary_sensor").filter(id => S[id] && NOME_POSTA.test(id + " " + nm(id)));
/** cambia LAYOUT.posta e riscrive l'automazione */
const scelta = (fn, msg) => cambia(l => { const c = l.posta = JSON.parse(JSON.stringify(l.posta || {})); fn(c); for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k]; if (!Object.keys(c).length) delete l.posta; }, msg).then(() => allinea(true));
const sw = (acceso, act, testo, sotto) => `<div class="li gr1sw"><div class="tx"><b>${testo}</b>${sotto ? `<span>${sotto}</span>` : ""}</div><button class="sw ${acceso ? "on" : ""}" data-act="${act}" aria-pressed="${acceso}" aria-label="${esc(testo)}"><i></i></button></div>`;
const ck = (on, act, k, n) => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}"><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
const aiuto = s => `<p class="small muted gr1n">${s}</p>`;
const entBtn = (id, act, vuoto) => `<button class="btn sm" data-act="${act}">${id ? esc(S[id] ? nm(id) : id) : vuoto}</button>`;
const inAvvisi = () => !(LAYOUT.avvisi?.off || []).includes("posta");
function foglioCfg() {
  const c = C(), sv = servizi(), A = ann(), T = telefoni(), D = destinatari(c), casse = tutteCasse(), [daG, daN] = orariGiorno();
  const az = c.azzera === "ore" ? "ore:" + (+c.ore || 6) : c.azzera === "mezzanotte" ? "mezzanotte" : "mai";
  const opzAz = [["mai", t("Mai (finché non tocchi «Ritirata»)", "Never (until you tap «Collected»)")], ...[2, 4, 6, 12, 24].map(h => ["ore:" + h, t(`Dopo ${h} ore`, `After ${h} hours`)]), ["mezzanotte", t("A mezzanotte", "At midnight")]];
  if (!opzAz.some(([v]) => v === az)) opzAz.push([az, t(`Dopo ${c.ore} ore`, `After ${c.ore} hours`)]);
  const riavvia = c.sensore && sv && !haServizio(sv) ? `<div class="gr1err">⚠️ ${t("Riavvia Home Assistant per finire l'aggiornamento: serve il servizio della posta. Il badge funziona dopo il riavvio.", "Restart Home Assistant to finish the update: the mail service is needed. The badge works after the restart.")}</div>` : "";
  return `<div class="sh-head"><div><h3>📬 ${t("Posta nella cassetta", "Mail in the mailbox")}</h3><div class="small muted">${t("Vale per tutta la casa", "Applies to the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <button class="btn sm" data-act="bdCfg" style="margin-bottom:10px">‹ ${t("Badge", "Badges")}</button>
    <p class="small muted" style="margin:0 0 10px">${t("Un sensore nella cassetta della posta (movimento, vibrazione o apertura): quando scatta, in alto compare «📬» giallo con l'ora. Chiunque in casa lo tocca e dice che l'ha ritirata.", "A sensor in the mailbox (motion, vibration or opening): when it goes off, a yellow «📬» with the time shows at the top. Anyone at home taps it and says they collected it.")}</p>
    ${riavvia}
    <div class="fl1">📬 ${t("Sensore della cassetta", "Mailbox sensor")}</div>
    <div class="po1e">${entBtn(c.sensore, "poSens", "🔎 " + t("Scegli il sensore", "Pick the sensor"))}<button class="btn sm ghost" data-act="poSensTutti">${t("Tra tutti i sensori", "Among all sensors")}</button></div>
    ${aiuto(c.sensore ? t("Conta quando passa da «spento» ad «acceso»: non al riavvio di Home Assistant. Se scatta di nuovo prima del ritiro l'ora resta quella del primo arrivo.", "It counts when it goes from «off» to «on»: not when Home Assistant restarts. If it goes off again before collection, the time stays that of the first arrival.") : t("Senza sensore il badge non c'è.", "Without a sensor there's no badge."))}
    ${c.sensore ? `
    <div class="fl1">📭 ${t("Quando non c'è posta", "When there's no mail")}</div>
    <div class="seg">${[["verde", "📭 " + t("Badge verde", "Green badge")], ["nascosto", "🙈 " + t("Nascosto", "Hidden")]].map(([k, n]) => `<button class="${(c.vuota || "verde") === k ? "act" : ""}" data-act="poVuota" data-v="${k}">${n}</button>`).join("")}</div>
    <div class="fl1">⏱ ${t("Si azzera da sola", "Resets by itself")}</div>
    <label class="fld1"><span>${t("Torna 📭 anche senza toccarlo", "Goes back to 📭 even without a tap")}</span><select data-chg="poAzzera">${opzAz.map(([v, n]) => `<option value="${v}" ${v === az ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
    <div class="fl1">🚪 ${t("Ritirata da sola (facoltativo)", "Collected by itself (optional)")}</div>
    <div class="po1e">${entBtn(c.ritiro, "poRitiro", t("Nessun sensore", "No sensor"))}${c.ritiro ? `<label class="fld1" style="flex:1;min-width:180px;margin:0"><span>${t("solo dopo (minuti dall'arrivo)", "only after (minutes from arrival)")}</span><input type="number" inputmode="numeric" min="0" max="240" value="${+c.dopo >= 0 && c.dopo !== undefined ? +c.dopo : 2}" data-chg="poDopo"></label>` : ""}</div>
    ${aiuto(t("Un secondo sensore: lo sportello dietro la cassetta, il cancelletto o la porta di casa. Quando si apre, la posta vale come ritirata. Con la porta di casa basta che qualcuno esca: va bene se la cassetta è sulla strada di casa.", "A second sensor: the mailbox's back door, the gate or the front door. When it opens, the mail counts as collected. With the front door it's enough for someone to go out: fine if the mailbox is on the way home."))}
    <div class="fl1">📱 ${t("Notifica sul telefono", "Phone notification")}</div>
    ${sw(!!c.notifica, "poNotOn", t("Manda una notifica quando arriva", "Send a notification when it arrives"), c.notifica ? t("Col tasto «✓ Ritirata»: quando la ritirate sparisce dagli altri telefoni.", "With a «✓ Collected» button: once collected it disappears from the other phones.") : t("Spenta.", "Off."))}
    ${c.notifica ? `<div class="cks1">${T.map(k => ck(D.includes(k), "poTel", k, esc(nomeTel(k)))).join("") || `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>` : ""}
    <div class="fl1">🔊 ${t("Annuncio sulle casse", "Announcement on the speakers")}</div>
    ${sw(!!A.on, "poAnnOn", t("Dillo sulle casse", "Say it on the speakers"), A.on ? t(`Solo di giorno: dalle ${daG} alle ${daN} (gli orari del volume giorno e notte, Alexa → 📢 Annunci).`, `Daytime only: from ${daG} to ${daN} (the day and night volume times, Alexa → 📢 Announcements).`) : t("Spento.", "Off."))}
    ${A.on ? `<label class="fld1" style="margin-top:8px"><span>${t("Cosa dice", "What it says")}</span><input type="text" maxlength="160" value="${esc(A.testo || TESTO())}" data-chg="poAnnTesto"></label>
      <div class="cks1">${casse.map(id => ck((A.a || []).includes(id), "poAnnCassa", id, (isAlexa(id) ? "🔵 " : "🔊 ") + esc(nomeCassa(id)))).join("") || `<p class="small muted">${t("Nessuna cassa: servono gli Echo (Alexa Media Player) o un altoparlante con la sintesi vocale (Alexa → 📢 Annunci).", "No speakers: you need Echo devices (Alexa Media Player) or a speaker with text-to-speech (Alexa → 📢 Announcements).")}</p>`}</div>
      ${sw(A.casa !== false, "poAnnCasa", "🏠 " + t("Solo se c'è qualcuno in casa", "Only if someone is home"), "")}` : ""}
    <div class="fl1">🔔 ${t("Nella plancia", "In the dashboard")}</div>
    ${sw(inAvvisi(), "poAvvisi", t("Negli Avvisi della Home", "In the Home alerts"), t("«📬 È arrivata la posta» finché non la ritirate.", "«📬 The mail is here» until you collect it."))}
    ${sw(c.riassunto !== false, "poRiass", t("Nel riassunto della casa", "In the home summary"), t("L'IA lo dice nel riassunto (✨), anche in quello automatico.", "The AI mentions it in the summary (✨), the automatic one too."))}
    <div class="fl1">🔘 ${t("Un interruttore che hai già (facoltativo)", "A switch you already have (optional)")}</div>
    <div class="po1e">${entBtn(c.interruttore, "poInt", t("Nessuno", "None"))}</div>
    ${aiuto(t("Se hai già un aiutante «interruttore» (input_boolean) per la posta: 'Nduja lo accende quando arriva e lo spegne quando la ritirate. Solo in questo verso: cambiarlo a mano non cambia il badge.", "If you already have a toggle helper (input_boolean) for the mail: 'Nduja turns it on when it arrives and off when collected. One way only: changing it by hand doesn't change the badge."))}
    ${aiuto(t("Notifica e annuncio li fa l'automazione «'Nduja · posta», che la plancia scrive e aggiorna da sola: le modifiche fatte a mano si perdono. Se avevi già un'automazione tua per la posta, spegni le sue notifiche, sennò arrivano doppie.", "Notification and announcement come from the «'Nduja · mail» automation, which the dashboard writes and updates by itself: changes made by hand are lost. If you already had your own mail automation, turn its notifications off, or they'll arrive twice."))}` : ""}`;
}
const apriCfg = () => { uncache("services"); openSheet(foglioCfg); };
function scegliSensore(tutti) {
  const x = C().sensore;
  scegli({ titolo: "📬 " + t("Sensore della cassetta", "Mailbox sensor"),
    sotto: tutti ? t("Tutti i sensori sì/no di Home Assistant.", "All of Home Assistant's on/off sensors.") : t("Sensori di movimento, presenza, vibrazione o apertura, e quelli che si chiamano «posta». «Nessuno» toglie il badge.", "Motion, presence, vibration or opening sensors, and those named «mail». «None» removes the badge."),
    filtro: tutti ? id => id.startsWith("binary_sensor.") : adatto, attuale: x || null, auto: false, nessuno: true,
    onPick: id => scelta(c => { if (id && id.startsWith("binary_sensor.")) c.sensore = id; else { delete c.sensore; delete c.ritiro; } },
      id && id.startsWith("binary_sensor.") ? "📬 " + nm(id) : "📬 " + t("Badge della posta tolto", "Mail badge removed")).then(apriCfg) });
}

/* ---------- ✨ Cosa puoi aggiungere: solo se c'è già un sensore che si chiama «posta» ---------- */
AGGIUNGI.posta = { title: () => t("Badge della posta", "Mail badge"), icon: "📬", tipo: () => t("Badge in alto", "Top badge"), ord: 60.5,
  richiede: {
    cosa: t("Un badge in cima: giallo con l'ora quando arriva la posta, lo tocchi e dici che l'hai ritirata. Se vuoi anche la notifica sul telefono e l'annuncio sulle casse.", "A badge at the top: yellow with the time when the mail arrives, tap it and say you collected it. If you like, a phone notification and an announcement on the speakers too."),
    serve: t("Un sensore Zigbee di movimento, vibrazione o apertura nella cassetta della posta.", "A Zigbee motion, vibration or opening sensor in the mailbox."),
    passi: [t("Metti il sensore nella cassetta e aggiungilo a Home Assistant.", "Put the sensor in the mailbox and add it to Home Assistant."), t("Poi Home → ✏️ Modifica → 🏷️ Badge → 📬 Posta, oppure «Scegli il sensore» qui sotto.", "Then Home → ✏️ Edit → 🏷️ Badges → 📬 Mail, or «Pick the sensor» below.")],
    scegli: ["poCfg", t("Scegli il sensore", "Pick the sensor")],
    anteprima: [["📬", t("Posta arrivata", "Mail arrived"), t("Cassetta della posta", "Mailbox"), "10:42"]],
    quando: t("Appena scegli il sensore, il badge compare in alto.", "As soon as you pick the sensor, the badge shows at the top."),
    manca: () => isAdmin() && !attiva() && conNomePosta().length > 0 } };

/* ---------- 🏷️ riga nel foglio dei badge (badge.js) ---------- */
VISTE.postaBadge = () => { const c = C(), d = dati();
  return `<button class="li" data-act="poCfg" style="width:100%;text-align:left;margin-top:8px"><span class="ic">${c.sensore ? "✅" : "📬"}</span><div class="tx"><b>${t("Posta nella cassetta", "Mail in the mailbox")}</b><span>${c.sensore
    ? esc(S[c.sensore] ? nm(c.sensore) : c.sensore) + (arrivata(d) ? " · 📬 " + esc(quando(d.arrivata)) : " · 📭")
    : t("Scegli il sensore della cassetta: il badge diventa giallo quando arriva la posta.", "Pick the mailbox sensor: the badge turns yellow when the mail arrives.")}</span></div><span class="st">›</span></button>`; };

/* ---------- azioni ---------- */
const lista = (L, k) => { const s = new Set(L); s.has(k) ? s.delete(k) : s.add(k); return [...s].sort(); };
Object.assign(ACT, {
  bdPosta: () => openSheet(foglio),
  poRitirata: () => segna("ritirata"),
  poArrivata: () => segna("arrivata"),
  poCfg: () => isAdmin() && apriCfg(),
  poSens: () => scegliSensore(false),
  poSensTutti: () => scegliSensore(true),
  poVuota: el => scelta(c => { c.vuota = el.dataset.v === "nascosto" ? "nascosto" : undefined; }, el.dataset.v === "nascosto" ? "🙈 " + t("Senza posta: nascosto", "No mail: hidden") : "📭 " + t("Senza posta: verde", "No mail: green")),
  poRitiro: () => { const x = C().ritiro;
    scegli({ titolo: "🚪 " + t("Ritirata da sola", "Collected by itself"), sotto: t("Quando questo sensore si apre (o scatta), la posta vale come ritirata. «Nessuno» = solo a mano.", "When this sensor opens (or goes off), the mail counts as collected. «None» = by hand only."),
      filtro: id => id.startsWith("binary_sensor.") && id !== C().sensore, attuale: x || "none", auto: false, nessuno: true,
      onPick: id => scelta(c => { c.ritiro = id && id.startsWith("binary_sensor.") ? id : undefined; }).then(apriCfg) }); },
  poInt: () => { const x = C().interruttore;
    scegli({ titolo: "🔘 " + t("Interruttore della posta", "Mail switch"), sotto: t("Un aiutante «interruttore» (input_boolean) che 'Nduja accende all'arrivo e spegne al ritiro.", "A toggle helper (input_boolean) that 'Nduja turns on at arrival and off at collection."),
      filtro: id => id.startsWith("input_boolean."), attuale: x || "none", auto: false, nessuno: true,
      onPick: id => scelta(c => { c.interruttore = id && id.startsWith("input_boolean.") ? id : undefined; }).then(apriCfg) }); },
  poNotOn: () => { const on = !C().notifica; scelta(c => { c.notifica = on || undefined; }, on ? "📱 " + t("Notifica accesa", "Notification on") : "📱 " + t("Notifica spenta", "Notification off")); },
  poTel: el => scelta(c => { c.tel = lista(destinatari(c), el.dataset.k); }),
  poAnnOn: () => { const on = !ann().on; scelta(c => { const a = { ...ann(), on: on || undefined }; if (on && !(a.a || []).length) a.a = tutteCasse().slice(0, 1); c.annuncio = a; },
    on ? "🔊 " + t("Annuncio acceso", "Announcement on") : "🔇 " + t("Annuncio spento", "Announcement off")); },
  poAnnCassa: el => scelta(c => { const a = { ...ann() }; a.a = lista(a.a || [], el.dataset.k); c.annuncio = a; }, "🔊 " + nomeCassa(el.dataset.k)),
  poAnnCasa: () => scelta(c => { const a = { ...ann() }; a.casa = a.casa === false ? undefined : false; c.annuncio = a; }),
  poAvvisi: () => { const on = !inAvvisi(); cambia(l => { const a = l.avvisi = { ...(l.avvisi || {}) }, off = new Set(a.off || []); on ? off.delete("posta") : off.add("posta"); a.off = [...off]; },
    on ? "🔔 " + t("Posta negli Avvisi", "Mail in the alerts") : "🔕 " + t("Posta tolta dagli Avvisi", "Mail removed from the alerts")); },
  poRiass: () => { const on = C().riassunto === false; scelta(c => { c.riassunto = on ? undefined : false; }, on ? "✨ " + t("Posta nel riassunto", "Mail in the summary") : "✨ " + t("Posta tolta dal riassunto", "Mail removed from the summary")); },
});
Object.assign(CHG, {
  poAzzera: el => { const v = el.value; scelta(c => { if (v.startsWith("ore:")) { c.azzera = "ore"; c.ore = +v.slice(4) === 6 ? undefined : +v.slice(4); } else { c.azzera = v === "mezzanotte" ? v : undefined; c.ore = undefined; } }, "⏱ " + el.selectedOptions[0]?.textContent); },
  poDopo: el => { const v = Math.min(240, Math.max(0, Math.round(+el.value) || 0)); el.value = v; scelta(c => { c.dopo = v === 2 ? undefined : v; }, "⏱ " + v + " min"); },
  poAnnTesto: el => { const v = pulito(el.value); scelta(c => { const a = { ...ann() }; a.testo = v && v !== TESTO() ? v : undefined; c.annuncio = a; }, "🔊 «" + (v || TESTO()) + "»"); },
});
