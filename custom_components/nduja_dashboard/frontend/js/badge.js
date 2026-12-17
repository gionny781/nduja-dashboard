/* 🛡️ Badge in alto dell'allarme e delle telecamere (0.8.8, issue #1)
   Due pillole in testa a quelle in alto (STRIP_PRIMA di core.js), solo se ci sono le entità:
   1. Allarme: lo stato delle centrali (alarm_control_panel) che non sono delle telecamere. Con più centrali una pillola sola,
      con lo stato «peggiore» (scattato, in attesa, in inserimento, inserito, disinserito) e quante sono. Tocco → Sicurezza.
   2. Telecamere: la modalità delle telecamere. Arlo con l'integrazione più usata (twrecked/hass-aarlo) la dà come
      alarm_control_panel della base o della «location»: armed_home = in casa, armed_away = fuori casa (o «armed»),
      armed_night = notte, disarmed = disattivate; una modalità personalizzata che non riconosce resta col suo nome nello stato.
      Lo stesso fanno Blink, Eufy Security e Ring. In più quante registrano (camera in «recording») e quante sono in privacy
      (switch «privacy» sullo stesso dispositivo della telecamera, acceso). Tocco → Telecamere.
   Scelte della casa (solo amministratori, Home → ✏️ Modifica → 🏷️ Badge): LAYOUT.badge = { allarme: bool, telecamere: bool };
   senza scelta: allarme sì se c'è una centrale, telecamere sì se c'è una modalità. */
import { S, REG, ACT, LAYOUT, UI, STRIP_PRIMA, VISTE, t, esc, nm, ok, ents, idsDispositivo, isAdmin, visible, go, moreInfo, openSheet } from "./core.js";
import { cambia } from "./edit.js";

const B = () => LAYOUT.badge || {};

/* ---------- quali centrali sono delle telecamere ---------- */
/* integrazioni di telecamere che danno la modalità come alarm_control_panel */
const PIATT_CAM = /^(aarlo|arlo|pyaarlo|blink|eufy_security|eufy|ring|ezviz|ezviz_cloud|wyzeapi|tapo_control|reolink|unifiprotect|frigate|hikvision|dahua)$/;
const NOME_CAM = /(^|[^a-z])(a?arlo|blink|eufy|telecamer|camera|cam)([^a-z]|$)/i;
/** è la modalità di un sistema di telecamere? per integrazione, perché sul suo dispositivo c'è una telecamera, o per nome */
export function modoTelecamere(id) {
  if (PIATT_CAM.test(REG[id]?.platform || "")) return true;
  const dev = REG[id]?.device;
  if (dev && idsDispositivo(dev).some(x => x.startsWith("camera."))) return true;
  return !REG[id]?.platform && NOME_CAM.test(id.split(".")[1] + " " + nm(id));
}
const centrali = () => ents("alarm_control_panel");
export const allarmi = () => centrali().filter(id => !modoTelecamere(id));
export const modiCam = () => centrali().filter(modoTelecamere);

/* ---------- stati ---------- */
/* gravità: più alto = più importante da vedere */
const PESO = { triggered: 9, pending: 8, arming: 7, disarming: 6, armed_away: 5, armed_vacation: 5, armed_night: 4, armed_custom_bypass: 4, armed_home: 3, disarmed: 2 };
const peso = id => !ok(id) ? 0 : PESO[S[id].state] ?? 3;   // una modalità personalizzata (Arlo) vale come «inserito»
/** classe del colore: ko rosso, at arancione, on inserito, off disinserito */
const CLS = { triggered: "ko", pending: "at", arming: "at", disarming: "at" };
const classe = s => CLS[s] || (/^armed_/.test(s) ? "on" : s === "disarmed" ? "off" : "on");
/** icona e testo di uno stato dell'allarme */
function statoAllarme(id) {
  if (!ok(id)) return ["🛡️", t("Non raggiungibile", "Unavailable")];
  const s = S[id].state;
  return ({ triggered: ["🚨", t("Scattato!", "Triggered!")], pending: ["⏳", t("Sta per scattare", "About to trigger")], arming: ["⏳", t("In inserimento", "Arming")],
    disarming: ["⏳", t("In disinserimento", "Disarming")], armed_home: ["🛡️", t("Inserito in casa", "Armed home")], armed_away: ["🛡️", t("Inserito fuori casa", "Armed away")],
    armed_night: ["🛡️", t("Inserito notte", "Armed night")], armed_vacation: ["🛡️", t("Inserito vacanza", "Armed vacation")], armed_custom_bypass: ["🛡️", t("Inserito personalizzato", "Armed custom")],
    disarmed: ["🔓", t("Disinserito", "Disarmed")] })[s] || ["🛡️", testoGrezzo(s)];
}
/** icona e testo di una modalità delle telecamere */
function statoCam(id) {
  if (!ok(id)) return ["📷", t("non raggiungibili", "unavailable")];
  const s = S[id].state;
  return ({ triggered: ["🚨", t("Allarme!", "Alarm!")], pending: ["⏳", t("Sta per scattare", "About to trigger")], arming: ["⏳", t("In attivazione", "Arming")],
    disarming: ["⏳", t("In disattivazione", "Disarming")], armed_home: ["🏠", t("In casa", "Home")], armed_away: ["🚶", t("Fuori casa", "Away")],
    armed_night: ["🌙", t("Notte", "Night")], armed_vacation: ["🧳", t("Vacanza", "Vacation")], armed_custom_bypass: ["🎛️", t("Personalizzata", "Custom")],
    disarmed: ["💤", t("Disattivate", "Off")] })[s] || ["🎛️", testoGrezzo(s)];
}
/* una modalità che l'integrazione lascia col suo nome (Arlo: «Casa», «mode3»…) */
const testoGrezzo = s => { const x = String(s || "").replace(/_/g, " ").trim(); return x ? x.charAt(0).toUpperCase() + x.slice(1) : "—"; };
/** la centrale «peggiore» di un elenco e quante sono nel suo stesso stato */
function peggiore(L) {
  const o = [...L].sort((a, b) => peso(b) - peso(a)), top = o[0], st = ok(top) ? S[top].state : "unavailable";
  return { id: top, n: L.length, uguali: L.filter(x => (ok(x) ? S[x].state : "unavailable") === st).length };
}
/** quante: «2» se tutte nello stesso stato, «1/2» se no */
const quante = p => p.n < 2 ? "" : `<small class="bd1n">${p.uguali === p.n ? p.n : p.uguali + "/" + p.n}</small>`;
/** dettaglio per il suggerimento: «Alarmo: Disinserito · Base Arlo: Fuori casa» */
const dettaglio = (L, f) => L.map(id => nm(id) + ": " + f(id)[1]).join(" · ");

/* ---------- telecamere che registrano o sono in privacy ---------- */
const PRIVACY = /privacy|riservat/i;
function camAttivita() {
  const C = ents("camera"), reg = C.filter(id => S[id].state === "recording").length;
  const viste = new Set(), priv = [];
  for (const c of C) {
    const dev = REG[c]?.device; if (!dev || viste.has(dev)) continue; viste.add(dev);
    if (idsDispositivo(dev).some(x => x.startsWith("switch.") && PRIVACY.test(x + " " + nm(x)) && S[x]?.state === "on")) priv.push(c);
  }
  return { reg, priv: priv.length };
}

/* ---------- scelte ---------- */
export const badgeOn = k => { const v = B()[k]; return v != null ? !!v : k === "allarme" ? allarmi().length > 0 : modiCam().length > 0; };
/** apre la pagina se c'è nel menu, altrimenti i dettagli di Home Assistant */
function apri(pagina, id) { if (visible().includes(pagina)) go(pagina); else if (id) moreInfo(id); }

/* ---------- le pillole ---------- */
function pillAllarme() {
  const L = allarmi(); if (!L.length || !badgeOn("allarme")) return "";
  const p = peggiore(L), [ic, tx] = statoAllarme(p.id), s = ok(p.id) ? S[p.id].state : "";
  const cls = ok(p.id) ? classe(s) : "na";
  return `<button class="pillv bd1 ${cls} ${s === "triggered" || s === "pending" ? "pr1" : ""}" data-act="bdAllarme" data-id="${esc(p.id)}" title="${esc(t("Allarme", "Alarm") + " · " + dettaglio(L, statoAllarme))}" aria-label="${esc(t("Allarme: ", "Alarm: ") + dettaglio(L, statoAllarme))}">${ic} ${esc(tx)}${quante(p)}</button>`;
}
function pillCam() {
  if (!badgeOn("telecamere")) return "";
  const L = modiCam(), A = camAttivita();
  if (!L.length && !A.reg && !A.priv) return "";
  const extra = [A.reg ? `<small class="bd1x" title="${esc(t("Telecamere che registrano", "Cameras recording"))}">⏺️ ${A.reg}</small>` : "",
    A.priv ? `<small class="bd1x" title="${esc(t("Telecamere in privacy", "Cameras in privacy mode"))}">🙈 ${A.priv}</small>` : ""].join("");
  const aria = [L.length ? dettaglio(L, statoCam) : "", A.reg ? (A.reg === 1 ? t("1 registra", "1 recording") : t(`${A.reg} registrano`, `${A.reg} recording`)) : "", A.priv ? A.priv + t(" in privacy", " in privacy") : ""].filter(Boolean).join(" · ");
  if (!L.length) return `<button class="pillv bd1 bd1c" data-act="bdCam" title="${esc(t("Telecamere", "Cameras") + " · " + aria)}" aria-label="${esc(t("Telecamere: ", "Cameras: ") + aria)}">📷${extra}</button>`;
  const p = peggiore(L), [ic, tx] = statoCam(p.id), s = ok(p.id) ? S[p.id].state : "";
  const cls = !ok(p.id) ? "na" : s === "disarmed" ? "off" : classe(s);
  return `<button class="pillv bd1 bd1c ${cls} ${s === "triggered" ? "pr1" : ""}" data-act="bdCam" data-id="${esc(p.id)}" title="${esc(t("Telecamere", "Cameras") + " · " + aria)}" aria-label="${esc(t("Telecamere: ", "Cameras: ") + aria)}">📷 <span class="bd1i" aria-hidden="true">${ic}</span>${esc(tx)}${quante(p)}${extra}</button>`;
}
STRIP_PRIMA.push(pillAllarme, pillCam);
/* in ✏️ Modifica della Home l'amministratore sceglie i badge */
STRIP_PRIMA.unshift(() => UI.edit && UI.page === "home" && isAdmin() ? `<button class="pillv bd1cfg" data-act="bdCfg">🏷️ ${t("Badge", "Badges")}</button>` : "");

/* ---------- ⚙️ quali badge (amministratori) ---------- */
function foglio() {
  const A = allarmi(), M = modiCam();
  const ck = (k, n, sub, dis) => `<button class="ck1 ${badgeOn(k) ? "on" : ""}" data-act="bdOn" data-k="${k}" aria-pressed="${badgeOn(k)}" ${dis ? "disabled" : ""}><span class="bx"></span><span class="tx"><b>${n}</b><small>${sub}</small></span></button>`;
  const elenco = (L, f) => L.length ? `<div class="stack bd1l">${L.map(id => { const [ic, tx] = f(id); return `<div class="li"><span class="ic">${ic}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc(tx)} · ${esc(id)}</span></div></div>`; }).join("")}</div>` : "";
  return `<div class="sh-head"><div><h3>🏷️ ${t("Badge in alto", "Top badges")}</h3><div class="small muted">${t("Le pillole accanto al meteo e alle persone. Valgono per tutta la casa.", "The pills next to the weather and people. They apply to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="cks1">${ck("allarme", "🛡️ " + t("Allarme", "Alarm"), A.length ? (A.length === 1 ? t("1 centrale", "1 panel") : t(`${A.length} centrali`, `${A.length} panels`)) : t("nessuna centrale", "no panel"), !A.length)}
      ${ck("telecamere", "📷 " + t("Telecamere", "Cameras"), M.length ? (M.length === 1 ? t("1 modalità", "1 mode") : t(`${M.length} modalità`, `${M.length} modes`)) : t("nessuna modalità", "no mode"), !M.length && !ents("camera").length)}</div>
    ${VISTE.postaBadge?.() || ""}
    <p class="small muted" style="margin:8px 0 0;line-height:1.45">${t("🛡️ Lo stato della centrale; con più centrali il più importante (scattato, in inserimento, inserito, disinserito) e quante sono. Tocca per aprire Sicurezza.", "🛡️ The panel's state; with several panels the most important one (triggered, arming, armed, disarmed) and how many. Tap to open Security.")}<br>
      ${t("📷 La modalità delle telecamere (in casa, fuori casa, disattivate…), quante registrano (⏺️) e quante sono in privacy (🙈). Tocca per aprire Telecamere. Senza modalità, se lo accendi, compare solo quando una telecamera registra o è in privacy.", "📷 The camera mode (home, away, off…), how many are recording (⏺️) and how many are in privacy (🙈). Tap to open Cameras. Without a mode, if you turn it on, it shows only when a camera is recording or in privacy.")}<br>
      ${t("📬 La posta nella cassetta: giallo con l'ora quando arriva, tocca per dire che l'hai ritirata. Serve un sensore nella cassetta.", "📬 Mail in the mailbox: yellow with the time when it arrives, tap to say you collected it. It needs a sensor in the mailbox.")}</p>
    ${A.length ? `<div class="fl1">🛡️ ${t("Centrali d'allarme", "Alarm panels")}</div>${elenco(A, statoAllarme)}` : ""}
    ${M.length ? `<div class="fl1">📷 ${t("Modalità delle telecamere", "Camera modes")}</div>${elenco(M, statoCam)}` : ""}
    <p class="small muted" style="margin:10px 0 0;line-height:1.45">${t("Le modalità delle telecamere (Arlo, Blink, Eufy, Ring) le riconosco da sola dall'integrazione: non compaiono nel badge dell'allarme. La potenza cambia colore con le soglie: le scegli in Energia → ⚙️ Contatore e bolletta.", "Camera modes (Arlo, Blink, Eufy, Ring) are recognised from their integration: they don't show in the alarm badge. The power pill changes colour with the thresholds: set them in Energy → ⚙️ Meter and bill.")}</p>`;
}
Object.assign(ACT, {
  bdAllarme: el => apri("sicurezza", el.dataset.id),
  bdCam: el => apri("telecamere", el.dataset.id || modiCam()[0]),
  bdCfg: () => openSheet(foglio),
  bdOn: el => { const k = el.dataset.k, v = !badgeOn(k);
    cambia(l => { const b = { ...(l.badge || {}) }; b[k] = v; l.badge = b; }, (v ? "👁 " : "🙈 ") + (k === "allarme" ? t("Badge dell'allarme", "Alarm badge") : t("Badge delle telecamere", "Camera badge")) + (v ? t(" acceso", " on") : t(" spento", " off"))); },
});
