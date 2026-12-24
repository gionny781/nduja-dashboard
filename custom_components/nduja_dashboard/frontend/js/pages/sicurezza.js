/* Sicurezza: allarme (inserisci / disinserisci col codice), accessi (cancelli, garage, portoni, porte e serrature),
   telecamere (anteprime, diretta al tocco col lettore di video.js), porte e finestre aperte, fumo, gas, acqua, monossido, movimento. I sensori di pericolo accesi finiscono anche negli Avvisi della Home.
   ⚙️ (amministratori): LAYOUT.sicurezza = { noPericoli:[] (trovati da soli ma senza allarme), pericoli:[] (aggiunti a mano), movimenti: quanti (0 = scheda nascosta), camere: "no" | id di un gruppo,
   camOnOff: { camera: { e: entità | "none", inv: true se acceso = telecamera spenta } } (0.8.46) } */
import { S, REG, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, t, LOC, esc, fnum, nm, nmHA, ok, attr, ents, isOn, ago, card, empty, page, svc, toast, openSheet, closeSheet, render,
  deviceClass, openings, shortName, areaOf, AREAS, isAdmin, domain, sicuro, PAGES, excluded, myHA, ordina, COLPO, idsDispositivo } from "../core.js";
import { item, addBtn, scegli, cambia } from "../edit.js";
import { TRASCINA, riordina, salvaOrdine } from "../trascina.js";
import { rqBtn, rqCls, rqAvvolgi } from "../misure.js";
import { anteprima, telecamere, gruppiCam, gruppoDi, flussi } from "../video.js";
import { registra, tocca, schedeGrandi, quanto, em, frase } from "../oggetti.js";
import { disegnoCancello, disegnoPorta } from "../disegni.js";
import { codiceRiga, codiceAttivo, codiceChiudi, protetti } from "../codice.js";
import { rigaGarage, voceConfig, apriCfg, allinea as allineaGarage } from "../garage.js";
import { vociSicurezza, rigaMovimento, allinea as allineaCasaVuota } from "../fuoricasa.js";

const sc = () => LAYOUT.sicurezza || {};
const PERICOLO = ["smoke", "gas", "carbon_monoxide", "moisture", "safety", "tamper"], MOVIMENTO = ["motion", "occupancy", "presence"];
const aggiunti = () => (sc().pericoli || []).filter(id => S[id] && !excluded(id));
/** sensori che danno l'allarme: trovati dalla device_class più quelli aggiunti in ⚙️, meno quelli a cui l'utente ha tolto la spunta */
export function sensoriPericolo() {
  const no = new Set(sc().noPericoli || []);
  return [...new Set([...ents("binary_sensor", id => PERICOLO.includes(deviceClass(id)) && !sensorePioggia(id)), ...aggiunti()])].filter(id => !no.has(id));
}
/** 🌧️ 0.8.44 (#51 #58): il sensore di pioggia di una stazione meteo (Ecowitt piezo…) ha spesso la classe «moisture» ma non è un allagamento:
    non è più un pericolo da solo (resta nella pagina Meteo; chi lo vuole lo aggiunge in Sicurezza → ⚙️) */
export const sensorePioggia = id => deviceClass(id) === "moisture" && /rain|pioggia|piogg|piov|precipit/i.test(id + " " + nm(id)) && !NOME_ACQUA_PERDITA.test(id + " " + nm(id));
const NOME_ACQUA_PERDITA = /allag|leak|perdit|flood|bagnat|pozzett|lavatric|lavastovigl|boiler|caldaia|scaldabagno/i;
export const pericoli = () => sensoriPericolo().filter(isOn);
/* 💧 i sensori di allagamento tra quelli di pericolo (0.8.13, #39): il gruppo «Allagamento» del Colpo d'occhio usa questi, così tessera e avvisi dicono la stessa cosa.
   D'acqua = device_class moisture, oppure aggiunto a mano con un nome che lo dice */
const NOME_ACQUA = /allag|acqua|water|leak|flood|perdit|bagnat|\bwet\b/i;
export const allagamento = () => sensoriPericolo().filter(id => deviceClass(id) === "moisture" || (!PERICOLO.includes(deviceClass(id)) && NOME_ACQUA.test(id + " " + nm(id))));
VISTE.allagamento = allagamento;
/** quanti sensori di movimento mostrare: 12, o quelli scelti in ⚙️ (0 = scheda nascosta) */
const quantiMov = () => { const v = sc().movimenti; return v === 0 ? 0 : +v >= 1 && +v <= 99 ? Math.round(+v) : 12; };
const STATO = () => ({ disarmed: [t("Disinserito", "Disarmed"), "ok"], armed_home: [t("Inserito in casa", "Armed home"), "warn"], armed_away: [t("Inserito fuori casa", "Armed away"), "bad"], armed_night: [t("Inserito notte", "Armed night"), "warn"], armed_vacation: [t("Inserito vacanza", "Armed vacation"), "bad"], armed_custom_bypass: [t("Inserito personalizzato", "Armed custom"), "warn"], arming: [t("Si sta inserendo…", "Arming…"), "warn"], pending: [t("In attesa…", "Pending…"), "warn"], triggered: [t("ALLARME!", "TRIGGERED!"), "bad"] });
const MODI = () => [["arm_home", 1, "🏠 " + t("In casa", "Home")], ["arm_away", 2, "🚶 " + t("Fuori casa", "Away")], ["arm_night", 4, "🌙 " + t("Notte", "Night")], ["arm_vacation", 32, "🏖️ " + t("Vacanza", "Vacation")]];
const ICO = { smoke: "🔥", gas: "💨", carbon_monoxide: "☠️", moisture: "💧", motion: "🏃", occupancy: "👤", presence: "👤", tamper: "🛠️", safety: "⚠️", vibration: "📳", sound: "🔊" };

/* ---------- allarme ---------- */
let K = { id: null, srv: null, code: "" };
function tastiera() {
  const dot = "●".repeat(K.code.length) || "&nbsp;";
  return `<div class="sh-head"><div><h3>🔐 ${esc(nm(K.id))}</h3><div class="small muted">${t("Inserisci il codice", "Enter the code")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="kpd1"><div class="kpv1">${dot}</div>${[1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "✓"].map(k => `<button data-act="kpKey" data-v="${k}" class="${k === "✓" ? "ok" : ""}">${k}</button>`).join("")}</div>`;
}
function allarme(id) {
  const st = S[id].state, [n, cls] = STATO()[st] || [st, "info"], f = attr(id, "supported_features") || 0;
  const modi = MODI().filter(([, bit]) => f & bit);
  return `<section class="card al1 ${cls}"><div class="ch"><h2>🛡️ ${esc(nm(id))}</h2><span class="tag ${cls}">${esc(n)}</span></div>
    <div class="small muted" style="margin-bottom:12px">${t("da", "since")} ${ago(S[id].last_changed).replace(t(" fa", " ago"), "")}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap">${st === "disarmed" ? modi.map(([s, , l]) => `<button class="btn" data-act="alArm" data-id="${id}" data-v="alarm_${s}">${l}</button>`).join("")
      : `<button class="btn pri" data-act="alArm" data-id="${id}" data-v="alarm_disarm">🔓 ${t("Disinserisci", "Disarm")}</button>`}</div></section>`;
}
async function esegui(id, srv, code) {
  try { await svc("alarm_control_panel", srv, code ? { code } : {}, { entity_id: id }); toast("🛡️ " + nm(id)); closeSheet(); } catch {}
}
Object.assign(ACT, {
  alArm: el => { const id = el.dataset.id, srv = el.dataset.v, serve = attr(id, "code_format") && (srv === "alarm_disarm" || attr(id, "code_arm_required") !== false);
    if (!serve) return esegui(id, srv); K = { id, srv, code: "" }; openSheet(tastiera); },
  kpKey: el => { const v = el.dataset.v;
    if (v === "⌫") K.code = K.code.slice(0, -1); else if (v === "✓") return esegui(K.id, K.srv, K.code); else if (K.code.length < 12) K.code += v; render(); },
});

/* ---------- accessi: cancello, cancelletto, garage, portone, porta ----------
   Da soli: le cover gate/garage/door e le serrature. Con ＋ qualsiasi lock, cover, switch, button, input_button o script.
   Scelte in LAYOUT.accessi = { voci: { entity_id: { nome, icona, cmd, sensore, extra, impulso, home } }, tolti: [entity_id], ordine: [entity_id] }
   (extra: aggiunto a mano; impulso: secondi dell'impulso di un interruttore, se non è 1; home: false = non nella scheda della Home;
   tolti: trovati da soli ma tolti con ✕). */
const DOMINI = /^(lock|cover|switch|button|input_button|script)\./;
const FORME = () => [["cancello", t("Cancello", "Gate")], ["cancelletto", t("Cancelletto", "Pedestrian gate")], ["garage", "Garage"], ["portone", t("Portone", "Main door")], ["porta", t("Porta", "Door")]];
const raggiungibile = id => !!S[id] && S[id].state !== "unavailable";
const conf = () => LAYOUT.accessi || {};
function formaAuto(id) {
  const s = (id + " " + nmHA(id)).toLowerCase(), dc = deviceClass(id);
  if (dc === "garage" || /garage|basculant|autorimess|\bbox\b/.test(s)) return "garage";
  if (/cancellett|pedonal|wicket|pedestrian/.test(s)) return "cancelletto";
  if (dc === "gate" || /cancell|carrab|carrai|\bgate\b|driveway/.test(s)) return "cancello";
  if (/portone|condomin|front.?door|main.?door|entrance/.test(s)) return "portone";
  return "porta";
}
const formaDi = a => FORME().some(([k]) => k === a.icona) ? a.icona : formaAuto(a.id);
const nomeDi = a => a.nome || shortName(a.id);
/* per 🅿 il controllo del garage con la telecamera (garage.js, 0.8.23) */
export { formaDi as formaAccesso, nomeDi as nomeAccesso, statoDi as statoAccesso };
/** comandi possibili: il primo è quello di partenza */
function comandiDi(id) {
  const d = domain(id), f = +attr(id, "supported_features") || 0;
  if (d === "cover") return f & 8 ? ["tre", "toggle", "impulso"] : ["toggle", "impulso"];
  if (d === "lock") return f & 1 ? ["toggle", "impulso"] : ["toggle"];
  if (d === "switch") return ["impulso", "toggle"];
  return ["impulso"];
}
const cmdDi = a => comandiDi(a.id).includes(a.cmd) ? a.cmd : comandiDi(a.id)[0];
/** quanti secondi resta acceso un interruttore col comando a impulso: 1, o quelli scelti con ✏️ (da 0,2 a 10) */
const impulsoS = a => { const v = +a.impulso; return v >= 0.2 && v <= 10 ? Math.round(v * 10) / 10 : 1; };
const NOMI_CMD = () => ({ toggle: t("Apri / chiudi", "Open / close"), impulso: t("Impulso", "Pulse"), tre: t("Apri · stop · chiudi", "Open · stop · close") });
function spiegaCmd(a, c) {
  const id = a.id, d = domain(id), s = impulsoS(a);
  if (c === "tre") return t("Tre pulsanti: apri, ferma e chiudi.", "Three buttons: open, stop and close.");
  if (c === "toggle") return d === "lock" ? t("Sblocca o blocca la serratura.", "Unlocks or locks the lock.") : d === "switch" ? t("Acceso vuol dire aperto, spento chiuso.", "On means open, off means closed.") : t("Un pulsante: apre se è chiuso, chiude se è aperto.", "One button: opens when closed, closes when open.");
  return d === "lock" ? t("Apre la porta (sgancia lo scrocco).", "Opens the door (releases the latch).")
    : d === "switch" ? (s === 1 ? t("Accende per un secondo e spegne, come il telecomando.", "On for one second, then off, like a remote.") : t(`Accende per ${fnum(s, s % 1 ? 1 : 0)} secondi e spegne, come il telecomando.`, `On for ${fnum(s, s % 1 ? 1 : 0)} seconds, then off, like a remote.`))
    : d === "cover" ? t("Un tocco come il telecomando: apre, ferma o chiude.", "One tap like the remote: opens, stops or closes.") : d === "script" ? t("Avvia lo script.", "Runs the script.") : t("Preme il pulsante.", "Presses the button.");
}
/** accessi in ordine: [{ id, nome, icona, cmd, sensore }] */
export function accessi() {
  const C = conf(), V = C.voci || {}, tolti = new Set(C.tolti || []), o = C.ordine || [];
  const trovati = [...ents("cover", id => ["gate", "garage", "door"].includes(deviceClass(id))), ...ents("lock")];
  const L = [...new Set([...trovati, ...Object.keys(V).filter(id => V[id]?.extra)])].filter(id => S[id] && !tolti.has(id)).map(id => ({ ...(V[id] || {}), id }));
  const pos = id => { const i = o.indexOf(id); return i < 0 ? 1e6 : i; };
  return L.sort((a, b) => pos(a.id) - pos(b.id) || nomeDi(a).localeCompare(nomeDi(b), LOC));
}
/** stato: open, closed, opening, closing, jammed oppure null (non noto); src = entità da cui viene */
function statoDi(a) {
  const id = a.id, s = S[id]?.state, d = domain(id), sn = a.sensore && ok(a.sensore) ? a.sensore : null;
  let k = null, src = id;
  if (d === "cover" && (s === "opening" || s === "closing")) k = s;
  else if (d === "lock" && ["opening", "unlocking", "locking", "jammed"].includes(s)) k = s === "locking" ? "closing" : s === "jammed" ? "jammed" : "opening";
  if (!k && sn) { k = S[sn].state === "on" ? "open" : "closed"; src = sn;
    /* porta chiusa ma serratura non girata: «chiusa, non a chiave» (0.8.8.4: prima diceva solo «Chiusa») */
    if (k === "closed" && d === "lock" && (s === "unlocked" || s === "open")) { k = "unlocked"; src = id; } }
  if (!k && ok(id)) {
    if (d === "cover") k = s === "open" ? "open" : s === "closed" ? "closed" : null;
    else if (d === "lock") k = s === "locked" ? "closed" : s === "unlocked" || s === "open" ? "open" : null;
    else if (d === "switch" && cmdDi(a) === "toggle") k = s === "on" ? "open" : s === "off" ? "closed" : null;
  }
  return { k, src };
}
const parola = (k, f) => ({ open: f ? t("Aperta", "Open") : t("Aperto", "Open"), closed: f ? t("Chiusa", "Closed") : t("Chiuso", "Closed"), opening: t("Si apre…", "Opening…"),
  unlocked: f ? t("Chiusa, non a chiave", "Closed, not locked") : t("Chiuso, non a chiave", "Closed, not locked"),
  closing: t("Si chiude…", "Closing…"), jammed: f ? t("Bloccata", "Jammed") : t("Bloccato", "Jammed") }[k] || "");

/* disegni della plancia (SVG fatti apposta, animati solo col CSS «accessi» di nduja.css): .mv è la parte che si muove */
const DISEGNO = {
  cancello: () => `<rect class="po" x="4" y="14" width="5" height="28" rx="1.2"/><rect class="po" x="39" y="14" width="5" height="28" rx="1.2"/>
    <svg x="9" y="4" width="30" height="38" viewBox="9 4 30 38"><g class="mv"><path class="lf" d="M9.5 17Q24 3 38.5 17V38H9.5Z"/><path d="M9.5 17Q24 3 38.5 17M9.5 20h29M9.5 37h29"/>
    <path d="M13 14v26M18.5 11v29M24 10v30M29.5 11v29M35 14v26"/></g></svg>`,
  cancelletto: () => `<path class="po" d="M9 15h4v27H9zM35 15h4v27h-4z"/><g class="mv"><path class="lf" d="M13.5 19Q24 9 34.5 19V39H13.5Z"/><path d="M13.5 39V19Q24 9 34.5 19V39M13.5 22.5h21M13.5 36h21M19 15.6V39M24 14v25M29 15.6V39"/></g>`,
  garage: () => `<path class="po" d="M4 22 24 8l20 14"/><path d="M8 20v22M40 20v22"/><rect class="in" x="12" y="23" width="24" height="19"/>
    <svg x="12" y="23" width="24" height="19" viewBox="12 23 24 19"><g class="mv"><rect class="lf" x="12.5" y="23.5" width="23" height="18.5" rx="1"/><path d="M12.5 28.2h23M12.5 32.8h23M12.5 37.4h23"/></g></svg><path d="M11 42V22h26v20"/>`,
  portone: () => `<path class="in" d="M11 42V20.5a13 13 0 0 1 26 0V42Z"/><path d="M9 42V20.5a15 15 0 0 1 30 0V42"/>
    <g class="mv l"><path class="lf" d="M11 42V20.5A13 13 0 0 1 24 7.5V42Z"/><path d="M14.5 19.5h6v7.5h-6zM14.5 30.5h6v8h-6z"/><circle class="pm" cx="22" cy="28.8" r="1.1"/></g>
    <g class="mv r"><path class="lf" d="M37 42V20.5A13 13 0 0 0 24 7.5V42Z"/><path d="M27.5 19.5h6v7.5h-6zM27.5 30.5h6v8h-6z"/><circle class="pm" cx="26" cy="28.8" r="1.1"/></g>`,
  porta: () => `<rect class="in" x="14" y="8" width="20" height="34"/><path d="M12 42V6h24v36"/>
    <g class="mv l"><rect class="lf" x="14" y="8" width="20" height="34" rx="1"/><path d="M17.5 12h13v11h-13zM17.5 27h13v11h-13z"/><circle class="pm" cx="30.5" cy="25" r="1.3"/></g>`,
};
export const disegnoAccesso = (forma, k) => `<svg class="acd1 k-${forma} s-${k || "closed"}" viewBox="0 0 48 48" aria-hidden="true"><path class="gr" d="M3 42h42"/>${(DISEGNO[forma] || DISEGNO.porta)()}</svg>`;

/** pulsanti: [comando, testo, icona, chiede conferma, principale] */
function pulsanti(a, st) {
  const c = cmdDi(a), k = st.k, lock = domain(a.id) === "lock", aperto = k === "open" || k === "opening" || k === "unlocked", moto = k === "opening" || k === "closing";
  const AP = [t("Apri", "Open"), lock ? "🔓" : "▲"], CH = [k === "unlocked" ? t("Chiudi a chiave", "Lock") : t("Chiudi", "Close"), lock ? "🔒" : "▼"];
  if (c === "tre") return [["apri", ...AP, true, !moto && k !== "open"], ["stop", t("Ferma", "Stop"), "■", false, moto], ["chiudi", ...CH, false, !moto && k === "open"]];
  if (c === "toggle") return [aperto ? ["chiudi", ...CH, false, true] : ["apri", ...AP, true, true]];
  return [["impulso", ...(lock || !(k === "open") ? AP : CH), true, true]];
}
const chiedi = (a, cosa) => cmdDi(a) === "tre" ? t("Tocca ancora", "Tap again") : cosa === "impulso" && domain(a.id) !== "lock" && statoDi(a).k === "open" ? t("Tocca ancora per chiudere", "Tap again to close") : t("Tocca ancora per aprire", "Tap again to open");
/* con il codice per aprire (codice.js, 0.8.6) il doppio tocco non serve: lo sostituisce il tastierino, e sul pulsante c'è 🔐 */
const conCodice = (a, cosa) => cosa !== "stop" && (cosa !== "chiudi" || codiceChiudi()) && codiceAttivo() && protetti().some(x => x.id === a.id);
const bottone = (a, [cosa, txt, ic, conf, pri], cls = "") => { const cc = conCodice(a, cosa);
  return `<button class="acx1 ${pri ? "pri" : ""} ${cls}" data-act="acCmd" data-id="${a.id}" data-v="${cosa}" ${conf && !cc ? `data-ask="${esc(chiedi(a, cosa))}"` : ""} ${raggiungibile(a.id) ? "" : "disabled"}><i>${ic}</i><span>${esc(txt)}</span>${cc ? `<em class="cd1lk" title="${t("Chiede il codice", "Asks for the code")}">🔐</em>` : ""}</button>`; };
function riassunto(a, st) {
  if (!raggiungibile(a.id)) return `<em class="na">${t("non raggiungibile", "unavailable")}</em>`;
  const w = parola(st.k, formaDi(a) === "porta");
  return w ? `<em>${esc(w)}</em> · ${esc(ago(S[st.src].last_changed))}` : esc(AREAS[areaOf(a.id)]?.name || (domain(a.id) === "script" ? "Script" : t("comando", "command")));
}
function accesso(a, i, n) {
  const st = statoDi(a), P = pulsanti(a, st);
  const html = `<div class="ac1 st-${st.k || "na"} ${raggiungibile(a.id) ? "" : "dis"}">
    <div class="ac1h">${disegnoTocca(a, st)}<div class="tx"><b>${esc(nomeDi(a))}</b><span>${riassunto(a, st)}</span></div></div>${rigaGarage(a)}
    <div class="acb1 ${P.length > 1 ? "tre" : ""}">${P.map(p => bottone(a, p)).join("")}</div></div>`;
  if (!UI.edit) return rqAvvolgi("accessi", a.id, html);   // misura scelta in ✏️ (0.8.12, misure.js)
  return `<div class="ed1 ${rqCls("accessi", a.id)}" data-tri="${a.id}">${html}<div class="edb">${rqBtn("accessi", a.id, "s", nomeDi(a))}<button data-act="acMove" data-id="${a.id}" data-v="-1" ${i ? "" : "disabled"} aria-label="${t("Sposta prima", "Move earlier")}">◀</button><button data-act="acMove" data-id="${a.id}" data-v="1" ${i < n - 1 ? "" : "disabled"} aria-label="${t("Sposta dopo", "Move later")}">▶</button>
    <button data-act="acEdit" data-id="${a.id}" aria-label="${t("Modifica", "Edit")}">✏️</button><button data-act="acDel" data-id="${a.id}" aria-label="${t("Togli", "Remove")}">✕</button></div></div>`;
}
function accessiCard() {
  const L = accessi(); if (!L.length && !UI.edit) return "";
  allineaGarage();   // 🅿 automazioni del controllo con la telecamera (al massimo una volta al minuto, solo amministratori)
  return card("🚪 " + t("Accessi", "Access"), `<div class="rqc"><div class="acg1" ${UI.edit ? `data-tr="accessi"` : ""}>${L.map((a, i) => accesso(a, i, L.length)).join("")}
    ${UI.edit ? `<button class="add1" data-act="acAdd"><span>＋</span>${t("Aggiungi accesso", "Add access")}</button>` : ""}</div></div>
    ${UI.edit && !L.length ? `<p class="small muted" style="margin-top:10px">${t("Cancello, cancelletto, porta del garage, portone: qualsiasi serratura, cover, interruttore, pulsante o script.", "Gate, pedestrian gate, garage door, main door: any lock, cover, switch, button or script.")}</p>` : ""}`, { cls: "span3", right: L.length && isAdmin() ? `<button class="btn sm" data-act="kcCfg" title="${t("Codice per aprire", "Code to open")}" aria-label="${t("Impostazioni degli accessi", "Access settings")}">⚙️</button>` : "" });
}

/* comandi */
async function comando(a, cosa) {
  const id = a.id, d = domain(id), T = { entity_id: id };
  if (cosa === "apri") return d === "cover" ? svc("cover", "open_cover", {}, T) : d === "lock" ? svc("lock", "unlock", {}, T) : svc(d, "turn_on", {}, T);
  if (cosa === "chiudi") return d === "cover" ? svc("cover", "close_cover", {}, T) : d === "lock" ? svc("lock", "lock", {}, T) : svc(d, "turn_off", {}, T);
  if (cosa === "stop") return svc("cover", "stop_cover", {}, T);
  if (d === "cover") return svc("cover", "toggle", {}, T);
  if (d === "lock") return svc("lock", "open", {}, T);
  if (d === "switch") { await svc("switch", "turn_on", {}, T); setTimeout(() => svc("switch", "turn_off", {}, T).catch(() => {}), impulsoS(a) * 1000); return; }
  if (d === "script") return svc("script", "turn_on", {}, T);
  return svc(d, "press", {}, T);
}

/* ---------- schede oggetto (oggetti.js): il cancello e la porta con serratura ----------
   Il cancello: le forme «cancello» e «cancelletto» (qualsiasi comando); la porta: le serrature (lock) con la forma porta o portone.
   Garage e portoni senza serratura restano con il pannello di sempre. Scelte in più nelle voci degli accessi:
   apertura ("scorrevole" | "battente", solo per il cancello) e tieni (entità che lo tiene aperto, facoltativa). */
const accessoDi = id => accessi().find(a => a.id === id) || null;
export function tipoOggetto(a) {
  const f = formaDi(a);
  if (f === "cancello" || f === "cancelletto") return "cancello";
  return domain(a.id) === "lock" && (f === "porta" || f === "portone") ? "porta" : null;
}
const chiaveOgg = a => tipoOggetto(a) ? tipoOggetto(a) + ":" + a.id : null;
/** il disegno della scheda Accessi: con le schede grandi diventa un pulsante che apre la scheda del cancello o della porta */
const disegnoTocca = (a, st) => { const k = chiaveOgg(a), html = `<span class="aci1">${disegnoAccesso(formaDi(a), st.k)}</span>`; return k ? tocca(k, html, nomeDi(a), "aci1t") : html; };
/* scorrevole o a battente: dal nome, altrimenti scorrevole (come il disegno piccolo); si cambia in ✏️ */
const APERTURE = () => [["scorrevole", "↔️ " + t("Scorrevole", "Sliding")], ["battente", "↩️ " + t("A battente", "Swing")]];
const aperturaAuto = id => /battent|swing|\bante\b|two.?leaf/i.test(id + " " + nmHA(id)) ? "battente" : "scorrevole";
const aperturaDi = a => ["scorrevole", "battente"].includes(a.apertura) ? a.apertura : aperturaAuto(a.id);
const disegnoDi = a => formaDi(a) === "cancelletto" ? "cancelletto" : aperturaDi(a);
/* «tieni aperto»: un interruttore, pulsante o script del cancello che lo tiene aperto (scelto in ✏️, altrimenti trovato dal nome) */
const TIENI = /tieni.?apert|keep.?open|hold.?open|sempre.?apert|always.?open|apertura.?(fissa|permanente)|fermo.?apert|open.?hold/i;
const tieniAuto = id => { const d = REG[id]?.device; return d ? idsDispositivo(d).find(x => x !== id && /^(switch|button|input_boolean|script|input_button)\./.test(x) && TIENI.test(x + " " + nmHA(x))) || null : null; };
const tieniDi = a => a.tieni === "none" ? null : a.tieni && S[a.tieni] ? a.tieni : tieniAuto(a.id);
const tieniAcceso = a => { const h = tieniDi(a); return !!h && /^(switch|input_boolean)\./.test(h) && S[h].state === "on"; };
async function tieniAperto(a, on) {
  const h = tieniDi(a); if (!h) return; const d = domain(h), T = { entity_id: h };
  if (d === "switch" || d === "input_boolean") return svc(d, on ? "turn_on" : "turn_off", {}, T);
  if (!on) return;
  return d === "script" ? svc("script", "turn_on", {}, T) : svc(d, "press", {}, T);
}
const notte = () => { const h = new Date().getHours(); return h >= 22 || h < 6; };
/* il cancello parla (al maschile: cancello, cancelletto) */
function fraseCancello(a) {
  if (!raggiungibile(a.id)) return t(`${em("Non ti sento")}: controlla la corrente o la rete del cancello.`, `${em("I can't hear you")}: check the gate's power or network.`);
  const st = statoDi(a), da = st.k && S[st.src] ? (Date.now() - new Date(S[st.src].last_changed)) / 1000 : 0;
  if (st.k === "opening") return t(`${em("Mi sto aprendo")}, un attimo.`, `${em("I'm opening")}, just a moment.`);
  if (st.k === "closing") return t(`${em("Mi sto chiudendo")}.`, `${em("I'm closing")}.`);
  if (st.k === "jammed") return t(`Mi sono ${em("bloccato")} a metà: dai un'occhiata.`, `I'm ${em("stuck")} halfway: have a look.`);
  if (st.k === "open") {
    if (tieniAcceso(a)) return t(`Resto ${em("aperto")} finché non mi chiudi.`, `I'll stay ${em("open")} until you close me.`);
    if (notte() && da > 300) return t(`È notte e sono ancora ${em("aperto")}.`, `It's night and I'm still ${em("open")}.`);
    return t(`Sono ${em("aperto")} da ${quanto(da)}.`, `I've been ${em("open")} for ${quanto(da)}.`);
  }
  if (st.k === "closed") return da < 600 ? t(`Mi sono ${em("chiuso")} ${quanto(da)} fa. Tutto tranquillo.`, `I ${em("closed")} ${quanto(da)} ago. All quiet.`) : t(`Sono ${em("chiuso")}. Tutto tranquillo.`, `I'm ${em("closed")}. All quiet.`);
  return t(`Tocca e ${em("mi apro")}. Non so dirti se sono aperto: mi manca un sensore.`, `Tap and ${em("I'll open")}. I can't tell whether I'm open: I have no sensor.`);
}
/* comando del tocco sul disegno: ferma se si muove (tre pulsanti), chiude se è aperto, altrimenti apre */
function cosaTocco(a) {
  const c = cmdDi(a), k = statoDi(a).k;
  if (c === "impulso") return "impulso";
  if (c === "tre" && (k === "opening" || k === "closing")) return "stop";
  return k === "open" || k === "opening" ? "chiudi" : "apri";
}
const DETTO = () => ({ apri: "▲ " + t("Apro", "Opening"), chiudi: "▼ " + t("Chiudo", "Closing"), stop: "■ " + t("Fermo", "Stopping"), impulso: "▶ " + t("Comando inviato", "Command sent") });
const vai = (a, cosa) => comando(a, cosa).then(() => toast(DETTO()[cosa] + " · " + nomeDi(a))).catch(() => {});
async function chiudiCancello(a, cosa) { if (tieniAcceso(a)) await tieniAperto(a, false).catch(() => {}); return vai(a, cosa); }
registra("cancello", {
  nome: () => t("Cancelli", "Gates"), icona: "🚧", ordine: 10, pagina: "sicurezza",
  elenco: () => accessi().filter(a => tipoOggetto(a) === "cancello").map(a => a.id),
  esiste: id => { const a = accessoDi(id); return !!a && tipoOggetto(a) === "cancello"; },
  titolo: id => nomeDi(accessoDi(id)), luogo: id => AREAS[areaOf(id)]?.name || "",
  stato: id => { const a = accessoDi(id), k = statoDi(a).k; return !raggiungibile(id) ? "na" : k === "open" ? "warn" : k === "opening" || k === "closing" ? "run" : k === "jammed" ? "bad" : k === "closed" ? "ok" : "na"; },
  frase: id => fraseCancello(accessoDi(id)),
  semplice: id => { const a = accessoDi(id); if (!raggiungibile(id)) return t("Non raggiungibile", "Unavailable");
    const k = statoDi(a).k, n = { open: t("Aperto", "Open"), closed: t("Chiuso", "Closed"), opening: t("Si apre…", "Opening…"), closing: t("Si chiude…", "Closing…"), jammed: t("Bloccato", "Stuck") }[k] || t("Stato non noto", "Unknown state");
    return n + (k === "open" && tieniAcceso(a) ? " · " + t("tenuto aperto", "held open") : ""); },
  disegno: (id, m) => { const a = accessoDi(id); return `<span class="apv1 og1v ${m}">${disegnoCancello(disegnoDi(a), statoDi(a).k, { off: !raggiungibile(id), tieni: tieniAcceso(a) })}</span>`; },
  comandi: id => {
    const a = accessoDi(id), st = statoDi(a), off = !raggiungibile(id), h = tieniDi(a);
    const B = pulsanti(a, st).map(([cosa, txt, ic, , pri]) => ({ act: "ogAcc", id, v: cosa, ic, txt, pri, off }));
    if (h) B.push(tieniAcceso(a) ? { act: "ogTieni", id, v: "0", ic: "📌", txt: t("Lascialo chiudere", "Let it close"), off: !ok(h) } : { act: "ogTieni", id, v: "1", ic: "📌", txt: t("Apri e tieni aperto", "Open and hold"), off: off || !ok(h) });
    return B;
  },
  dati: id => {
    const a = accessoDi(id), st = statoDi(a), c = cmdDi(a);
    return [S[st.src] && raggiungibile(id) ? ["🕒", t("Ultimo cambio ", "Last change ") + esc(ago(S[st.src].last_changed))] : null,
      ["🎛️", esc(NOMI_CMD()[c]) + (c === "impulso" && domain(id) === "switch" ? " · " + fnum(impulsoS(a), impulsoS(a) % 1 ? 1 : 0) + " s" : "")],
      a.sensore && S[a.sensore] ? ["📡", esc(nm(a.sensore))] : null, tieniDi(a) ? ["📌", esc(nm(tieniDi(a)))] : null];
  },
  gesti: id => { const a = accessoDi(id); if (!raggiungibile(id)) return {};
    const h = tieniDi(a), cosa = cosaTocco(a);
    return { tocco: () => cosa === "chiudi" || cosa === "stop" ? chiudiCancello(a, cosa) : vai(a, cosa),
      lungo: h ? () => { vai(a, cmdDi(a) === "impulso" ? "impulso" : "apri"); tieniAperto(a, true).then(() => toast("📌 " + t("Lo tengo aperto", "Holding it open"))).catch(() => {}); } : null,
      aiuto: h ? t("Tocca il cancello per aprirlo o chiuderlo · tienilo premuto per aprirlo e tenerlo aperto", "Tap the gate to open or close it · press and hold to open it and keep it open")
        : t("Tocca il cancello per aprirlo o chiuderlo", "Tap the gate to open or close it") };
  },
});
/* la porta con la serratura parla (al femminile) */
function statoPorta(a) {
  const s = S[a.id]?.state, ap = !!a.sensore && ok(a.sensore) && S[a.sensore].state === "on";
  const k = { locked: "locked", unlocked: "unlocked", open: "open", opening: "opening", unlocking: "unlocking", locking: "locking", jammed: "jammed" }[s] || "na";
  return { k, aperta: ap || k === "open" || k === "opening" };
}
const battPorta = id => { const v = attr(id, "battery_level"); if (v != null && !isNaN(+v)) return +v;
  const d = REG[id]?.device, b = d && idsDispositivo(d).find(x => x.startsWith("sensor.") && deviceClass(x) === "battery" && ok(x)); return b ? +S[b].state : null; };
const sogliaBatt = () => { const v = +LAYOUT.batterie?.soglia; return v > 0 && v < 100 ? v : 20; };   // la stessa soglia della pagina Batterie
const puoAprire = id => !!((+attr(id, "supported_features") || 0) & 1);
const nessunoInCasa = () => { const P = ents("person"); return P.length > 0 && P.every(p => S[p].state !== "home"); };
function frasePorta(a) {
  if (!raggiungibile(a.id)) return t(`${em("Non ti sento")}: controlla la batteria o il collegamento della serratura.`, `${em("I can't hear you")}: check the lock's battery or connection.`);
  const p = statoPorta(a), da = (Date.now() - new Date(S[a.id].last_changed)) / 1000, b = battPorta(a.id);
  const coda = b != null && b < sogliaBatt() ? " " + t(`La mia batteria è al ${em(Math.round(b) + "%")}: cambiala presto.`, `My battery is at ${em(Math.round(b) + "%")}: replace it soon.`) : "";
  let f;
  if (p.k === "unlocking" || p.k === "opening") f = t(`Sto ${em("girando la chiave")}…`, `I'm ${em("turning the key")}…`);
  else if (p.k === "locking") f = t(`Mi sto ${em("chiudendo a chiave")}…`, `I'm ${em("locking")}…`);
  else if (p.k === "jammed") f = t(`La serratura si è ${em("bloccata")}: controlla la porta.`, `The lock is ${em("jammed")}: check the door.`);
  else if (p.k === "open") f = t(`Ti apro: ${em("spingi pure")}.`, `I'm open: ${em("just push")}.`);
  else if (p.k === "locked") f = p.aperta ? t(`Sono chiusa a chiave ma ${em("la porta è aperta")}: accostala.`, `I'm locked but ${em("the door is open")}: close it.`) : t(`Sono ${em("chiusa a chiave")}. Tutto tranquillo.`, `I'm ${em("locked")}. All quiet.`);
  else if (p.k === "unlocked") f = p.aperta ? t(`Sono ${em("aperta")} da ${quanto(da)}.`, `I've been ${em("open")} for ${quanto(da)}.`)
    : nessunoInCasa() ? t(`Non c'è nessuno in casa e sono ${em("sbloccata")}.`, `Nobody's home and I'm ${em("unlocked")}.`) : t(`Sono ${em("sbloccata")} da ${quanto(da)}.`, `I've been ${em("unlocked")} for ${quanto(da)}.`);
  else f = t("Non so dirti come sono messa.", "I can't tell how I am.");
  return f + coda;
}
registra("porta", {
  nome: () => t("Porte con serratura", "Doors with a lock"), icona: "🔐", ordine: 20, pagina: "sicurezza",
  elenco: () => accessi().filter(a => tipoOggetto(a) === "porta").map(a => a.id),
  esiste: id => { const a = accessoDi(id); return !!a && tipoOggetto(a) === "porta"; },
  titolo: id => nomeDi(accessoDi(id)), luogo: id => AREAS[areaOf(id)]?.name || "",
  stato: id => { if (!raggiungibile(id)) return "na"; const p = statoPorta(accessoDi(id)); return p.k === "jammed" ? "bad" : ["unlocking", "locking", "opening"].includes(p.k) ? "run" : p.k === "locked" && !p.aperta ? "ok" : p.k === "na" ? "na" : "warn"; },
  frase: id => frasePorta(accessoDi(id)),
  semplice: id => { const a = accessoDi(id); if (!raggiungibile(id)) return t("Non raggiungibile", "Unavailable");
    const p = statoPorta(a), b = battPorta(id), n = { locked: t("Chiusa a chiave", "Locked"), unlocked: t("Sbloccata", "Unlocked"), open: t("Aperta", "Open"), opening: t("Si apre…", "Opening…"),
      unlocking: t("Si sblocca…", "Unlocking…"), locking: t("Si chiude a chiave…", "Locking…"), jammed: t("Bloccata", "Jammed") }[p.k] || t("Stato non noto", "Unknown state");
    return [n, p.aperta && p.k !== "open" && p.k !== "opening" ? t("porta aperta", "door open") : "", b != null && b < sogliaBatt() ? t("batteria ", "battery ") + Math.round(b) + "%" : ""].filter(Boolean).join(" · "); },
  disegno: (id, m) => { const p = statoPorta(accessoDi(id)); return `<span class="apv1 og1v ${m}">${disegnoPorta(p.k, { off: !raggiungibile(id) }).replace('class="ogd1 og-pt', `class="ogd1 og-pt${p.aperta ? " ajar" : ""}`)}</span>`; },
  comandi: id => {
    const p = statoPorta(accessoDi(id)), off = !raggiungibile(id) || ["unlocking", "locking", "opening"].includes(p.k), B = [];
    if (p.k === "locked" || p.k === "jammed" || p.k === "na") B.push({ act: "ogPorta", id, v: "unlock", ic: "🔓", txt: t("Sblocca", "Unlock"), tieni: t("Tieni premuto per sbloccare", "Press and hold to unlock"), off });
    if (p.k !== "locked") B.push({ act: "ogPorta", id, v: "lock", ic: "🔒", txt: t("Chiudi a chiave", "Lock"), pri: true, off });
    if (puoAprire(id)) B.push({ act: "ogPorta", id, v: "open", ic: "🚪", txt: t("Apri la porta", "Open the door"), tieni: t("Tieni premuto per aprire la porta", "Press and hold to open the door"), off });
    return B;
  },
  dati: id => { const a = accessoDi(id), b = battPorta(id);
    return [b != null ? ["🔋", Math.round(b) + "%", b < sogliaBatt() ? "bad" : ""] : null, raggiungibile(id) ? ["🕒", t("Ultimo cambio ", "Last change ") + esc(ago(S[id].last_changed))] : null,
      a.sensore && S[a.sensore] ? ["📡", esc(nm(a.sensore)) + " · " + (S[a.sensore].state === "on" ? t("aperta", "open") : t("chiusa", "closed"))] : null]; },
  gesti: id => { if (!raggiungibile(id)) return {};
    const p = statoPorta(accessoDi(id)), chiusa = p.k === "locked", apre = puoAprire(id);
    return { tocco: chiusa ? null : () => ogPorta(id, "lock"),
      lungo: chiusa ? () => ogPorta(id, "unlock") : apre ? () => ogPorta(id, "open") : null,
      aiuto: chiusa ? t("Tieni premuta la porta per sbloccarla", "Press and hold the door to unlock it")
        : apre ? t("Tocca la porta per chiuderla a chiave · tienila premuta per aprirla", "Tap the door to lock it · press and hold to open it") : t("Tocca la porta per chiuderla a chiave", "Tap the door to lock it") };
  },
});
function ogPorta(id, cosa) {
  return svc("lock", cosa, {}, { entity_id: id }).then(() => toast({ lock: "🔒 " + t("Chiudo a chiave", "Locking"), unlock: "🔓 " + t("Sblocco", "Unlocking"), open: "🚪 " + t("Apro la porta", "Opening the door") }[cosa] + " · " + nomeDi(accessoDi(id) || { id }))).catch(() => {});
}
Object.assign(ACT, {
  ogAcc: el => { const a = accessoDi(el.dataset.id); if (!a) return; const cosa = el.dataset.v; cosa === "chiudi" || cosa === "stop" ? chiudiCancello(a, cosa) : vai(a, cosa); },
  ogTieni: el => { const a = accessoDi(el.dataset.id); if (!a) return;
    if (el.dataset.v === "1") { vai(a, cmdDi(a) === "impulso" ? "impulso" : "apri"); tieniAperto(a, true).then(() => toast("📌 " + t("Lo tengo aperto", "Holding it open"))).catch(() => {}); }
    else tieniAperto(a, false).then(() => toast("📌 " + t("Non lo tengo più aperto", "No longer holding it open"))).catch(() => {}); },
  ogPorta: el => ogPorta(el.dataset.id, el.dataset.v),
});
/** riga di una serratura nella finestra della stanza (Home): con le schede grandi si tocca e si apre la scheda della porta */
/** Avvisi: una serratura con la porta chiusa ma non a chiave da più dei minuti delle porte aperte (⚙️ Avvisi), 0.8.8.4 */
VISTE.accessiAvvisi = (minuti = 10) => accessi().filter(a => domain(a.id) === "lock" && raggiungibile(a.id)).flatMap(a => {
  const st = statoDi(a); if (st.k !== "unlocked") return [];
  const da = (Date.now() - new Date(S[a.id].last_changed)) / 60000; if (da < minuti) return [];
  return [{ k: "lk:" + a.id + S[a.id].last_changed, ic: "🔓", b: esc(nomeDi(a)) + " " + t("chiusa ma non a chiave", "closed but not locked"),
    s: t("da ", "for ") + ago(S[a.id].last_changed).replace(t(" fa", " ago"), ""), id: a.id, cls: "alert" }];
});
VISTE.oggRigaLock = id => { const a = accessoDi(id); if (!a || tipoOggetto(a) !== "porta" || !schedeGrandi()) return "";
  const p = statoPorta(a);
  return `<button class="li og1li" data-act="ogApri" data-k="porta:${esc(id)}"><span class="apv1 og1v xs2">${disegnoPorta(p.k, { off: !raggiungibile(id) })}</span><div class="tx"><b>${esc(nomeDi(a))}</b><span>${esc(frase("porta:" + id, { testo: true }))}</span></div><span class="st">›</span></button>`; };

/* ✏️ e ＋: nome, disegno, comando e sensore facoltativo */
let bz = null, nuovo = false;
function config() {
  const a = bz, C = comandiDi(a.id), c = cmdDi(a), st = statoDi(a);
  return `<div class="sh-head"><div><h3>${nuovo ? "＋ " + t("Nuovo accesso", "New access") : "✏️ " + esc(nomeDi(a))}</h3><div class="small muted mono">${esc(a.id)}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome", "Name")}</span><input id="ac1n" type="text" value="${esc(a.nome || "")}" placeholder="${esc(shortName(a.id))}" data-chg="acNome"></label>
    <div class="fl1">${t("Icona", "Icon")}</div>
    <div class="ack1">${FORME().map(([k, n]) => `<button class="${formaDi(a) === k ? "on" : ""}" data-act="acIco" data-v="${k}"><span class="aci1">${disegnoAccesso(k, "closed")}</span>${esc(n)}</button>`).join("")}</div>
    ${formaDi(a) === "cancello" ? `<div class="fl1">${t("Come si apre", "How it opens")}</div>
    <div class="seg" style="flex-wrap:wrap"><button class="${!a.apertura ? "act" : ""}" data-act="acAper" data-v="">✨ ${t("Automatico", "Automatic")} · ${esc(APERTURE().find(x => x[0] === aperturaAuto(a.id))[1])}</button>${APERTURE().map(([k, n]) => `<button class="${a.apertura === k ? "act" : ""}" data-act="acAper" data-v="${k}">${esc(n)}</button>`).join("")}</div>
    <p class="small muted" style="margin-top:6px">${t("Serve al disegno grande del cancello: l'anta che scorre dietro il muretto o le due ante che girano.", "Used by the gate's big drawing: a leaf sliding behind the wall or two swinging leaves.")}</p>` : ""}
    <div class="fl1">${t("Comando", "Command")}</div>
    ${C.length > 1 ? `<div class="seg" style="flex-wrap:wrap">${C.map(k => `<button class="${c === k ? "act" : ""}" data-act="acCmdSet" data-v="${k}">${esc(NOMI_CMD()[k])}</button>`).join("")}</div>`
      : `<div class="vb1" style="display:inline-block">${esc(NOMI_CMD()[c])}</div>`}
    <p class="small muted" style="margin-top:6px">${esc(spiegaCmd(a, c))} ${t("Per aprire serve il doppio tocco.", "Opening needs a double tap.")}</p>
    ${domain(a.id) === "switch" && c === "impulso" ? `<label class="fld1"><span>${t("Durata dell'impulso (secondi)", "Pulse length (seconds)")}</span><input id="ac1i" type="number" min="0.2" max="10" step="0.1" value="${impulsoS(a)}" data-chg="acImp"></label>
    <p class="small muted" style="margin-top:6px">${t("Quanto resta acceso il relè prima di spegnersi. Di solito basta 1 secondo; alcune centraline di cancelli e garage vogliono un impulso più lungo o più corto.", "How long the relay stays on before switching off. 1 second is usually enough; some gate and garage controllers want a longer or shorter pulse.")}</p>` : ""}
    <div class="fl1">${t("Sensore aperto / chiuso (facoltativo)", "Open / closed sensor (optional)")}</div>
    <button class="li" data-act="acSens" style="width:100%;text-align:left"><span class="ic">📡</span><div class="tx"><b>${a.sensore && S[a.sensore] ? esc(nm(a.sensore)) : t("Nessuno", "None")}</b>
      <span>${a.sensore && S[a.sensore] ? esc(a.sensore) + " · " + (S[a.sensore].state === "on" ? t("aperto", "open") : S[a.sensore].state === "off" ? t("chiuso", "closed") : esc(S[a.sensore].state)) : t("Un binary_sensor che dice se è aperto: così vedi lo stato anche dei comandi a impulso.", "A binary_sensor telling whether it's open: so you see the state even with pulse commands.")}</span></div><span class="st">›</span></button>
    ${tipoOggetto(a) === "cancello" ? `<div class="fl1">📌 ${t("Tieni aperto (facoltativo)", "Hold open (optional)")}</div>
    <button class="li" data-act="acTieni" style="width:100%;text-align:left"><span class="ic">📌</span><div class="tx"><b>${tieniDi(a) ? esc(nm(tieniDi(a))) : t("Nessuno", "None")}${tieniDi(a) && !a.tieni ? " · ✨ " + t("trovato da solo", "found by itself") : ""}</b>
      <span>${t("L'interruttore, il pulsante o lo script della centralina che tiene il cancello aperto. Nella scheda grande: tieni premuto il cancello per aprirlo e tenerlo aperto.", "The controller's switch, button or script that keeps the gate open. On the big card: press and hold the gate to open it and keep it open.")}</span></div><span class="st">›</span></button>` : ""}
    ${nuovo ? "" : voceConfig(a)}
    <div class="acpv1 st-${st.k || "na"}"><span class="aci1">${disegnoAccesso(formaDi(a), st.k)}</span><span>${t("Adesso", "Now")}: <b>${esc(parola(st.k, formaDi(a) === "porta") || t("stato non noto", "state unknown"))}</b></span></div>
    <div class="li" style="margin-top:10px"><span class="ic">🏠</span><div class="tx"><b>${t("Nella scheda della Home", "On the Home card")}</b><span>${t("Spento: resta solo qui nella pagina Sicurezza.", "Off: it stays only here on the Security page.")}</span></div>
      <button class="sw ${a.home !== false ? "on" : ""}" data-act="acHome" aria-pressed="${a.home !== false}" aria-label="${t("Nella scheda della Home", "On the Home card")}"><i></i></button></div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="acSave">💾 ${t("Salva", "Save")}</button>${nuovo ? "" : `<button class="btn bad" data-act="acDel" data-id="${esc(a.id)}">✕ ${t("Togli dagli accessi", "Remove from access")}</button>`}</div>`;
}
const salvaAccessi = (fn, msg) => cambia(l => { const C = JSON.parse(JSON.stringify(l.accessi || {})); C.voci = C.voci || {}; C.tolti = C.tolti || []; C.ordine = C.ordine || []; fn(C); l.accessi = C; }, msg);
const apri = (a, n) => { bz = a; nuovo = n; openSheet(config); };
CHG.acNome = el => { if (bz) bz.nome = el.value.trim(); };
CHG.acImp = el => { if (!bz) return; const v = +String(el.value).replace(",", "."); bz.impulso = v >= 0.2 && v <= 10 ? v : 1; el.value = impulsoS(bz); render(); };
Object.assign(ACT, {
  acCmd: el => { const id = el.dataset.id, cosa = el.dataset.v, a = accessi().find(x => x.id === id) || { id };
    if (el.dataset.ask && !sicuro(el, el.dataset.ask)) return;
    comando(a, cosa).then(() => toast({ apri: "▲ " + t("Apro", "Opening"), chiudi: "▼ " + t("Chiudo", "Closing"), stop: "■ " + t("Fermo", "Stopping"), impulso: "▶ " + t("Comando inviato", "Command sent") }[cosa] + " · " + nomeDi(a))).catch(() => {}); },
  acAdd: () => { const gia = new Set(accessi().map(a => a.id));
    scegli({ titolo: "＋ " + t("Accesso", "Access"), sotto: t("Serrature, cover, interruttori, pulsanti e script: scegli quello che apre il cancello, il garage o la porta.", "Locks, covers, switches, buttons and scripts: pick the one that opens the gate, the garage or the door."),
      filtro: id => DOMINI.test(id) && !gia.has(id), auto: false, attuale: null, onPick: id => { if (id) apri({ ...(conf().voci?.[id] || {}), id }, true); } }); },
  acEdit: el => { const a = accessi().find(x => x.id === el.dataset.id); if (a) apri(JSON.parse(JSON.stringify(a)), false); },
  acIco: el => { bz.icona = el.dataset.v; render(); },
  acCmdSet: el => { bz.cmd = el.dataset.v; render(); },
  acHome: () => { bz.home = bz.home === false ? undefined : false; render(); },
  acSens: () => { const keep = { ...bz, nome: document.getElementById("ac1n")?.value.trim() ?? bz.nome }, n = nuovo;
    scegli({ titolo: "📡 " + t("Sensore aperto / chiuso", "Open / closed sensor"), sotto: t("Acceso vuol dire aperto.", "On means open."), filtro: id => id.startsWith("binary_sensor."),
      area: areaOf(keep.id), attuale: keep.sensore || "none", auto: false, nessuno: true, onPick: id => apri({ ...keep, sensore: id && id !== "none" ? id : undefined }, n) }); },
  acAper: el => { bz.apertura = el.dataset.v || undefined; render(); },
  /* 🅿 controllo con la telecamera (garage.js): si salva da solo; «‹ Torna alla porta» riapre ✏️ con le modifiche non ancora salvate */
  acGarage: () => { const keep = { ...bz, nome: document.getElementById("ac1n")?.value.trim() ?? bz.nome }, n = nuovo; apriCfg(keep.id, () => apri(keep, n)); },
  acTieni: () => { const keep = { ...bz, nome: document.getElementById("ac1n")?.value.trim() ?? bz.nome }, n = nuovo;
    scegli({ titolo: "📌 " + t("Tieni aperto", "Hold open"), sotto: t("Acceso (o premuto) vuol dire: resta aperto.", "On (or pressed) means: stay open."),
      filtro: id => /^(switch|button|input_boolean|input_button|script)\./.test(id) && id !== keep.id, area: areaOf(keep.id), attuale: keep.tieni || "", auto: tieniAuto(keep.id) || false, nessuno: true,
      onPick: id => apri({ ...keep, tieni: id === "none" ? "none" : id || undefined }, n) }); },
  acSave: () => { const a = bz, n = (document.getElementById("ac1n")?.value || "").trim(), id = a.id;
    const v = { extra: true };   // salvato a mano: resta anche se Home Assistant cambia la device_class
    if (n && n !== shortName(id)) v.nome = n;
    if (a.icona && a.icona !== formaAuto(id)) v.icona = a.icona;
    if (a.cmd && a.cmd !== comandiDi(id)[0]) v.cmd = a.cmd;
    if (a.sensore) v.sensore = a.sensore;
    if (a.apertura && formaDi(a) === "cancello") v.apertura = a.apertura;
    if (a.tieni && tipoOggetto(a) === "cancello") v.tieni = a.tieni;
    if (domain(id) === "switch" && impulsoS(a) !== 1) v.impulso = impulsoS(a);   // tenuto anche col comando apri / chiudi: se si torna all'impulso c'è ancora
    if (a.home === false) v.home = false;
    closeSheet();
    salvaAccessi(C => { C.voci[id] = v; C.tolti = C.tolti.filter(x => x !== id); if (!C.ordine.includes(id)) C.ordine = [...accessi().map(x => x.id).filter(x => x !== id), id]; }, "💾 " + (n || shortName(id))); },
  acDel: el => { const id = el.dataset.id; if (UI.sheet) closeSheet();
    salvaAccessi(C => { delete C.voci[id]; C.tolti = [...new Set([...C.tolti, id])]; C.ordine = C.ordine.filter(x => x !== id); }, "✕ " + nomeDi({ ...(conf().voci?.[id] || {}), id })); },
  acMove: el => { const id = el.dataset.id, d = +el.dataset.v, o = accessi().map(a => a.id), i = o.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; salvaAccessi(C => { C.ordine = o; }); },
});

/* scheda compatta nella Home: un pulsante principale per accesso (senza quelli tolti dalla Home con ✏️) */
const inHome = () => accessi().filter(a => a.home !== false);
function homeCard() {
  const L = inHome(); if (!L.length) return "";
  allineaGarage();
  return card("🚪 " + t("Accessi", "Access"), `<div class="ach1">${L.map(a => { const st = statoDi(a), p = pulsanti(a, st).find(x => x[4]) || pulsanti(a, st)[0];
    return `<div class="st-${st.k || "na"} ${raggiungibile(a.id) ? "" : "dis"}">${disegnoTocca(a, st)}<div class="tx"><b>${esc(nomeDi(a))}</b><span>${riassunto(a, st)}</span></div>${bottone(a, p)}</div>${rigaGarage(a, true)}`; }).join("")}</div>`,
    { link: [t("Tutti", "All"), "sicurezza"] });
}
/* senza cancello, garage o portone la scheda non c'è: in «✨ Cosa puoi aggiungere» (aggiungi.js) spiego cosa serve; se gli accessi ci sono ma li hai tolti dalla Home è una scelta, non manca niente */
HOME_EXTRA.accessi = { title: () => t("Accessi", "Access"), render: homeCard, show: () => inHome().length > 0,
  richiede: { icona: "🚪", pagina: "sicurezza", manca: () => accessi().length === 0,
    cosa: t("Cancello, cancelletto, garage e portone nella Home: un tocco per aprire, con lo stato aperto o chiuso.", "Gate, wicket, garage and front door on Home: one tap to open, with the open or closed state."),
    serve: t("Una serratura, la cover del cancello o del garage, oppure l'interruttore (relè) che li apre.", "A lock, the gate or garage cover, or the switch (relay) that opens them."),
    passi: [t("Se il cancello o il garage è in Home Assistant come cover o serratura, compare da solo.", "If the gate or garage is in Home Assistant as a cover or lock, it shows up by itself."),
      t("Se lo apre un relè (interruttore, pulsante o script), sceglilo qui sotto: poi decidi il comando e l'icona.", "If a relay opens it (switch, button or script), pick it below: then choose the command and the icon.")],
    scegli: ["acAdd", t("Scegli cosa apre", "Pick what opens it")],
    anteprima: [["🚧", t("Cancello", "Gate"), t("chiuso", "closed"), t("Apri", "Open")]] } };

/* ---------- telecamere: anteprime leggere, la diretta parte al tocco ---------- */
/** telecamere da mostrare qui: tutte, nessuna ("no") o quelle di un gruppo della pagina Telecamere (scelta in ⚙️) */
function camQui() {
  const v = sc().camere; if (v === "no") return [];
  const L = telecamere(); return v && gruppiCam().some(g => g.id === v) ? L.filter(id => gruppoDi(id) === v) : L;
}
function telecamereCard() {
  const L = camQui(); if (!L.length) return "";
  const pag = PAGES.telecamere && PAGES.telecamere.show() && LAYOUT.pages?.telecamere !== false;
  return card(`📷 ${t("Telecamere", "Cameras")} <span class="tag info">${L.length}</span>`,
    `<div class="cms1 sct1">${L.map(id => `<div class="cm1 ${ok(id) ? "" : "dis"}">${anteprima(id)}</div>`).join("")}</div>`,
    { cls: "span3", link: pag ? [t("Tutte", "All"), "telecamere"] : null });
}

/* ---------- 📷 telecamere accese e spente (0.8.46, #45) ----------
   Come l'allarme: abilitare e disabilitare le telecamere dalla Sicurezza, una per una o per gruppo (i gruppi della pagina Telecamere).
   Il comando lo trovo da solo sullo stesso dispositivo della telecamera: l'interruttore «privacy» (acceso = telecamera spenta, Ezviz, Tapo, Arlo…),
   altrimenti quello che la arma o la abilita, altrimenti il rilevamento del movimento o la registrazione. In ⚙️ si sceglie a mano un altro
   interruttore (anche un input_boolean), la telecamera stessa se sa accendersi e spegnersi, oppure nessuno. Senza nessun comando la scheda non c'è. */
const NO_CMD = /luce|light|\bled\b|\bir\b|infrar|night|nott|siren|audio|microf|mic\b|suon|sound|chime|campanel|dnd|disturb|flip|ptz|track|segui|ftp|email|push|notif|allert|alert|spot|flood|faro|wifi|update|aggiorn|ota\b|riavvi|restart/i;
const CMD_AUTO = [[/privac/i, true], [/\b(armed|armat[ao]|abilitat[ao]|enabled?|camera on|on.?off)\b/i, false], [/rilevament|motion.?detect|detection|movimento|motion|record|registraz/i, false]];
const camCfg = id => sc().camOnOff?.[id] || {};
const dispCam = id => { const f = flussi(id); return [...new Set([id, f.diretta, f.anteprima].filter(x => x && S[x]).map(x => REG[x]?.device).filter(Boolean))]; };
/** il comando trovato da solo: { e, inv } o null */
function cmdCamAuto(id) {
  if (/fully_kiosk|browser_mod/.test(REG[id]?.platform || "")) return null;   // la «telecamera» di un tablet non è una telecamera di sicurezza
  const L = dispCam(id).flatMap(d => idsDispositivo(d)).filter(x => x.startsWith("switch.") && S[x] && !NO_CMD.test(x + " " + nmHA(x)));
  for (const [re, inv] of CMD_AUTO) { const x = L.find(e => re.test(e + " " + nmHA(e))); if (x) return { e: x, inv }; }
  return null;
}
/** il comando di una telecamera: { e, inv, auto } o null */
export function cmdCam(id) {
  const c = camCfg(id);
  if (c.e === "none") return null;
  if (c.e && S[c.e]) return { e: c.e, inv: c.inv ?? /privac/i.test(c.e + " " + nmHA(c.e)), auto: false };
  const a = cmdCamAuto(id); return a && { ...a, auto: true };
}
const camOnOff = id => (+attr(id, "supported_features") || 0) & 1;
/** accesa (true), spenta (false) o non so (null) */
function camAccesa(id) {
  const c = cmdCam(id); if (!c || !ok(c.e)) return null;
  const s = S[c.e].state; if (c.e.startsWith("camera.")) return s !== "off";
  return s === "on" ? !c.inv : s === "off" ? !!c.inv : null;
}
const camComando = (id, accendi) => { const c = cmdCam(id); if (!c) return Promise.resolve();
  const d = domain(c.e), su = c.e.startsWith("camera.") ? accendi : c.inv ? !accendi : accendi;
  return svc(d, su ? "turn_on" : "turn_off", {}, { entity_id: c.e }); };
/** le telecamere con un comando; due telecamere con lo stesso comando (la diretta e «ultima istantanea» dello stesso apparecchio) una volta sola */
const camSpegnibili = () => { const visti = new Set(); return camQui().filter(id => { const c = cmdCam(id); if (!c || visti.has(c.e)) return false; visti.add(c.e); return true; }); };
function camOnOffCard() {
  const L = camSpegnibili(); if (!L.length) return "";
  const G = gruppiCam().map(g => ({ k: g.id, n: g.nome, L: L.filter(id => gruppoDi(id) === g.id) })).filter(g => g.L.length);
  const senza = L.filter(id => !gruppoDi(id));
  const gruppi = G.length ? [...G, ...(senza.length ? [{ k: "_", n: t("Senza gruppo", "No group"), L: senza }] : [])] : [{ k: "*", n: t("Tutte", "All"), L }];
  const acc = L.filter(id => camAccesa(id) === true).length;
  const riga = id => { const a = camAccesa(id), na = a === null;
    return `<div class="li co1 ${a === false ? "off" : ""}"><span class="ic">${na ? "❔" : a ? "📹" : "🚫"}</span><div class="tx"><b>${esc(nm(id))}</b><span>${na ? t("stato non noto", "state unknown") : a ? t("accesa", "on") : t("spenta", "off")} · ${esc(nm(cmdCam(id).e))}</span></div>
      <button class="btn sm ${a ? "" : "pri"}" data-act="coCam" data-id="${esc(id)}" data-v="${a ? "0" : "1"}" ${!ok(cmdCam(id).e) ? "disabled" : ""}>⏻ ${a ? t("Spegni", "Turn off") : t("Accendi", "Turn on")}</button></div>`; };
  const testa = g => { const n = g.L.filter(id => camAccesa(id) === true).length;
    return `<div class="row between co1g"><b>${esc(g.n)} <span class="tag ${n === g.L.length ? "ok" : n ? "warn" : "info"}">${t(`${n} accese su ${g.L.length}`, `${n} on of ${g.L.length}`)}</span></b>
      <span class="row" style="gap:6px">${n < g.L.length ? `<button class="btn sm pri" data-act="coGr" data-k="${esc(g.k)}" data-v="1">📹 ${t("Accendi", "Turn on")}${g.L.length > 1 ? " " + t("tutte", "all") : ""}</button>` : ""}${n ? `<button class="btn sm" data-act="coGr" data-k="${esc(g.k)}" data-v="0">🚫 ${t("Spegni", "Turn off")}${g.L.length > 1 ? " " + t("tutte", "all") : ""}</button>` : ""}</span></div>`; };
  return card(`📹 ${t("Telecamere accese e spente", "Cameras on and off")} <span class="tag ${acc === L.length ? "ok" : acc ? "warn" : "info"}">${acc}/${L.length}</span>`,
    gruppi.map(g => `${testa(g)}<div class="stack" style="margin:6px 0 12px">${g.L.map(riga).join("")}</div>`).join("") +
    `<p class="small muted" style="margin:0">${t("Spenta: non riprende e non manda avvisi (privacy o rilevamento spento, dipende dalla telecamera). Per spegnere serve il doppio tocco.", "Off: it doesn't record or send alerts (privacy or detection off, depending on the camera). Turning off needs a double tap.")}</p>`, { right: cfgBtn() });
}
const camDelGruppo = k => { const L = camSpegnibili(); return k === "*" ? L : k === "_" ? L.filter(id => !gruppoDi(id)) : L.filter(id => gruppoDi(id) === k); };
Object.assign(ACT, {
  coCam: el => { const id = el.dataset.id, on = el.dataset.v === "1";
    if (!on && !sicuro(el, t("Tocca ancora per spegnerla", "Tap again to turn it off"))) return;
    camComando(id, on).then(() => toast((on ? "📹 " : "🚫 ") + nm(id) + (on ? t(": accesa", ": on") : t(": spenta", ": off")))).catch(() => {}); },
  coGr: el => { const on = el.dataset.v === "1", L = camDelGruppo(el.dataset.k).filter(id => camAccesa(id) !== on && ok(cmdCam(id).e));
    if (!L.length) return;
    if (!on && !sicuro(el, t("Tocca ancora per spegnerle", "Tap again to turn them off"))) return;
    Promise.all(L.map(id => camComando(id, on))).then(() => toast((on ? "📹 " : "🚫 ") + (on ? t(`Accese ${L.length} telecamere`, `${L.length} cameras on`) : t(`Spente ${L.length} telecamere`, `${L.length} cameras off`)))).catch(() => {}); },
});
/** ⚙️: il comando di ogni telecamera */
function cfgOnOff() {
  const L = camQui(); if (!L.length) return "";
  return `<div class="fl1">📹 ${t("Accendere e spegnere le telecamere", "Turning cameras on and off")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Il comando lo trovo da solo sulla telecamera (privacy, armata, rilevamento del movimento). Toccane una per sceglierne un altro o nessuno; «al contrario» vuol dire che acceso = telecamera spenta, come la privacy.", "I find the command by myself on the camera (privacy, armed, motion detection). Tap one to pick another or none; «reversed» means on = camera off, like privacy.")}</p>
    <div class="stack">${L.map(id => { const c = cmdCam(id);
      return `<div class="li"><button class="tx" data-act="coCfg" data-id="${esc(id)}" style="text-align:left;flex:1;background:none;border:0;color:inherit;padding:0"><b>${esc(nm(id))}</b><span>${c ? (c.auto ? "✨ " : "") + esc(nm(c.e)) : camCfg(id).e === "none" ? "🚫 " + t("nessun comando", "no command") : t("nessun comando trovato: tocca per sceglierlo", "no command found: tap to pick one")}</span></button>
        ${c && !c.e.startsWith("camera.") ? `<label class="row small" style="gap:6px;white-space:nowrap"><input type="checkbox" data-chg="coInv" data-id="${esc(id)}" ${c.inv ? "checked" : ""}> ${t("al contrario", "reversed")}</label>` : ""}</div>`; }).join("")}</div>`;
}
const camCambia = (id, fn, msg) => sicCambia(c => { const M = c.camOnOff = { ...(c.camOnOff || {}) }; const v = M[id] = { ...(M[id] || {}) }; fn(v); if (!Object.keys(v).length) delete M[id]; if (!Object.keys(M).length) delete c.camOnOff; }, msg);
CHG.coInv = el => { const id = el.dataset.id, c = cmdCam(id); if (!c) return;
  camCambia(id, v => { v.e = c.e; v.inv = el.checked; }, "📹 " + nm(id)).then(() => openSheet(foglioCfg)); };
ACT.coCfg = el => { const id = el.dataset.id, a = cmdCamAuto(id);
  scegli({ titolo: "📹 " + nm(id), sotto: t("L'interruttore che accende e spegne questa telecamera (o la sua privacy).", "The switch that turns this camera (or its privacy) on and off."), area: areaOf(id),
    filtro: x => /^(switch|input_boolean)\./.test(x) || (x === id && camOnOff(id)), attuale: camCfg(id).e || "", auto: a?.e || false, nessuno: true,
    onPick: v => camCambia(id, c => { if (!v) { delete c.e; delete c.inv; } else c.e = v; if (v && v !== camCfg(id).e) delete c.inv; }, "📹 " + nm(id)).then(() => openSheet(foglioCfg)) }); };

/* ---------- pezzi ---------- */
/* quieto: sensore di pericolo a cui è stata tolta la spunta in ⚙️ (niente rosso) */
const riga = (id, extra = "", quieto = false) => `<div class="li ${isOn(id) && !quieto ? "alert" : ""}" data-act="more" data-id="${id}" role="button"><span class="ic">${ICO[deviceClass(id)] || ((sc().pericoli || []).includes(id) ? "⚠️" : isOn(id) ? "🔓" : "🔒")}</span>
  <div class="tx"><b>${esc(shortName(id))}</b><span>${esc(AREAS[areaOf(id)]?.name || "")}${AREAS[areaOf(id)] ? " · " : ""}${extra || (isOn(id) ? t("ATTIVO", "ACTIVE") : t("tutto ok", "all good"))}${quieto ? " · 🔕 " + t("senza allarme", "no alarm") : ""} · ${ago(S[id].last_changed)}</span></div></div>`;
const cfgBtn = () => isAdmin() ? `<button class="btn sm" data-act="siCfg" title="${t("Impostazioni", "Settings")}" aria-label="${t("Impostazioni", "Settings")}">⚙️</button>` : "";

function pagina() {
  allineaCasaVuota();   // 🏠 automazioni di arrivi, uscita e movimento (fuoricasa.js: al massimo una volta al minuto, solo amministratori)
  const A = ordina(ents("alarm_control_panel"), "allarmi"), AC = accessi(), O = openings(), aperte = O.filter(isOn), no = new Set(sc().noPericoli || []);
  const P = ordina([...new Set([...ents("binary_sensor", id => ["smoke", "gas", "carbon_monoxide", "moisture"].includes(deviceClass(id)) && !sensorePioggia(id)), ...aggiunti()])], "pericoli");
  const nM = quantiMov(), M = ents("binary_sensor", id => MOVIMENTO.includes(deviceClass(id))).sort((a, b) => new Date(S[b].last_changed) - new Date(S[a].last_changed)).slice(0, nM);
  const PB = pericoli();
  return `<div class="g g3" ${UI.edit && A.length > 1 ? `data-tr="allarmi"` : ""}>
    ${PB.length ? `<section class="card span3 al1 bad"><div class="ch"><h2>🚨 ${t("Attenzione", "Warning")}</h2>${cfgBtn()}</div><div class="stack">${PB.map(id => riga(id)).join("")}</div></section>` : ""}
    ${accessiCard()}
    ${telecamereCard()}
    ${camOnOffCard()}
    ${A.map(id => item(id, allarme(id))).join("")}
    ${card(`🚪 ${t("Porte e finestre", "Doors and windows")} <span class="tag ${aperte.length ? "warn" : "ok"}">${aperte.length ? aperte.length + " " + t("aperte", "open") : t("tutte chiuse", "all closed")}</span>`,
      O.length ? `<div class="stack">${[...aperte, ...O.filter(id => !isOn(id))].map(id => item(id, riga(id, isOn(id) ? t("aperta", "open") : t("chiusa", "closed")))).join("")}</div>` : empty(t("Nessun sensore di porte o finestre.", "No door or window sensors.")))}
    ${P.length ? card("🔥 " + t("Fumo, gas e acqua", "Smoke, gas and water"), `<div class="stack" ${UI.edit ? `data-tr="pericoli"` : ""}>${P.map(id => item(id, riga(id, "", no.has(id)))).join("")}</div>`, { right: cfgBtn() }) : ""}
    ${M.length ? card("🏃 " + t("Movimento", "Motion"), `${rigaMovimento()}<div class="stack" style="margin-top:8px">${M.map(id => item(id, riga(id, isOn(id) ? t("movimento", "motion") : t("libero", "clear")))).join("")}</div>`, { right: cfgBtn() }) : ""}
    ${!A.length && !AC.length && !O.length && !P.length && !M.length && !UI.edit ? card("🛡️ " + t("Sicurezza", "Security"), empty(t("Nessun allarme, accesso o sensore di sicurezza.", "No alarm, access or security sensor.")), { cls: "span3" }) : ""}
    ${UI.edit ? `<section class="card span3">${addBtn(["alarm_control_panel", "lock", "binary_sensor"], { big: true, label: t("Aggiungi allarme, serratura o sensore", "Add alarm, lock or sensor") })}
      ${isAdmin() ? `<button class="add1 wide1" data-act="siCfg" style="margin-top:8px"><span>⚙️</span>${t("Sensori di pericolo, movimento e telecamere di questa pagina", "Danger sensors, motion and cameras on this page")}</button>` : ""}</section>` : ""}
  </div>`;
}

/* ---------- trascina e sposta (✏️ Modifica, trascina.js): accessi, allarmi, sensori di pericolo ---------- */
TRASCINA.accessi = { nome: id => nomeDi({ ...(conf().voci?.[id] || {}), id }), salva: ({ ids }) => salvaAccessi(C => { C.ordine = riordina(accessi().map(a => a.id), ids); }) };
/* 👁️ Colpo d'occhio: gli allarmi con i loro pulsanti (inserisci, disinserisci col codice) */
COLPO.allarme = { title: () => t("Allarme", "Alarm"), icon: "🛡️", pagina: "sicurezza", show: () => ents("alarm_control_panel").length > 0,
  render: () => ordina(ents("alarm_control_panel"), "allarmi").map(allarme).join("") };
TRASCINA.allarmi = { nome: nm, salva: ({ ids }) => salvaOrdine("allarmi", ordina(ents("alarm_control_panel"), "allarmi"), ids) };
TRASCINA.pericoli = { nome: nm, salva: ({ ids }) => salvaOrdine("pericoli", ordina([...new Set([...ents("binary_sensor", id => ["smoke", "gas", "carbon_monoxide", "moisture"].includes(deviceClass(id)) && !sensorePioggia(id)), ...aggiunti()])], "pericoli"), ids) };

/* ---------- ⚙️ scelte della pagina (amministratori, valgono per tutta la casa) ---------- */
const sicCambia = (fn, msg) => cambia(l => { const c = JSON.parse(JSON.stringify(l.sicurezza || {})); fn(c);
  for (const k of ["noPericoli", "pericoli"]) if (Array.isArray(c[k]) && !c[k].length) delete c[k];
  if (Object.keys(c).length) l.sicurezza = c; else delete l.sicurezza; }, msg);   // tutto come di partenza: niente chiave
/* sensori di sicurezza tolti con ✕ (in ＋ Aggiungi compaiono solo porte e finestre): qui si rimettono */
const tolti = () => (LAYOUT.exclude || []).filter(id => id.startsWith("binary_sensor.") && S[id] && ([...PERICOLO, ...MOVIMENTO].includes(deviceClass(id)) || (sc().pericoli || []).includes(id)));
function foglioCfg() {
  const no = new Set(sc().noPericoli || []), agg = aggiunti(), trovati = ents("binary_sensor", id => PERICOLO.includes(deviceClass(id)) && !sensorePioggia(id)), T = [...new Set([...trovati, ...agg])];
  const statoP = id => !ok(id) ? t("non raggiungibile", "unavailable") : isOn(id) ? "⚠️ " + t("attivo adesso", "active now") : t("tutto ok", "all good");
  const nMov = ents("binary_sensor", id => MOVIMENTO.includes(deviceClass(id))).length, q = quantiMov();
  const G = gruppiCam(), cv = sc().camere === "no" ? "no" : G.some(g => g.id === sc().camere) ? sc().camere : "";
  return `<div class="sh-head"><div><h3>⚙️ ${t("Sicurezza", "Security")}</h3><div class="small muted">${t("Valgono per tutta la casa.", "They apply to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${accessi().length ? codiceRiga() : ""}
    ${vociSicurezza()}
    <div class="fl1">🚨 ${t("Sensori di pericolo", "Danger sensors")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Quando uno di questi si accende compaiono la scheda rossa «Attenzione», il pallino sulla pagina e l'avviso nella Home. Togli la spunta a quelli che danno falsi allarmi (per esempio i sensori di manomissione); con ＋ aggiungi un sensore sì/no che non ho riconosciuto da solo.", "When one of these turns on you get the red «Warning» card, the dot on the page and the alert on Home. Untick the ones giving false alarms (tamper sensors, for example); with ＋ add a yes/no sensor I didn't recognise by myself.")}</p>
    <div class="stack">${T.map(id => `<label class="li"><input type="checkbox" data-chg="siPer" data-id="${id}" ${no.has(id) ? "" : "checked"}><div class="tx"><b>${esc(nm(id))}</b><span>${esc(statoP(id))}${agg.includes(id) && !trovati.includes(id) ? " · " + t("aggiunto da te", "added by you") : ""}</span></div></label>`).join("") || `<div class="small muted">${t("Nessun sensore di pericolo trovato.", "No danger sensor found.")}</div>`}
      <button class="add1" data-act="siPerAdd"><span>＋</span>${t("Aggiungi un sensore di pericolo", "Add a danger sensor")}</button></div>
    <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("Togliere la spunta a un sensore lo toglie anche dagli avvisi della Home, dagli avvisi sul telefono e dal gruppo 💧 «Allagamento» del Colpo d'occhio.", "Unticking a sensor also removes it from the Home alerts, the phone alerts and the 💧 «Flooding» group in At a glance.")}</p>
    ${nMov ? `<label class="fld1"><span>🏃 ${t("Sensori di movimento da mostrare", "Motion sensors to show")}</span><select data-chg="siMov">${[[0, t("Nessuno (scheda nascosta)", "None (card hidden)")], ...[...new Set([4, 6, 8, 12, 20, 40, q || 12])].sort((a, b) => a - b).map(n => [n, n === 12 ? n + " · " + t("predefinito", "default") : n])].map(([n, x]) => `<option value="${n}" ${q === n ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <p class="small muted" style="margin:6px 0 0">${t(`Prima quelli che si sono accesi o spenti da poco. In casa ne hai ${nMov}.`, `The most recently changed first. You have ${nMov} at home.`)}</p>` : ""}
    ${telecamere().length ? `<div class="fl1">📷 ${t("Telecamere in questa pagina", "Cameras on this page")}</div>
    <div class="pkt1">${[["", t("Tutte", "All")], ...G.map(g => [g.id, g.nome]), ["no", t("Nessuna", "None")]].map(([k, n]) => `<button class="${cv === k ? "act" : ""}" data-act="siCam" data-v="${esc(k)}">${esc(n)}</button>`).join("")}</div>
    <p class="small muted" style="margin:6px 0 0">${t("I gruppi si creano nella pagina Telecamere (✏️ Modifica → 🗂 Gruppi). La pagina Telecamere resta com'è.", "Groups are made on the Cameras page (✏️ Edit → 🗂 Groups). The Cameras page stays as it is.")}</p>` : ""}
    ${cfgOnOff()}
    ${tolti().length ? `<div class="fl1">✕ ${t("Tolti dalla pagina", "Removed from the page")}</div><div class="stack">${tolti().map(id => `<div class="li"><div class="tx"><b>${esc(nm(id))}</b><span>${esc(id)}</span></div><button class="btn sm" data-act="siRimetti" data-id="${id}">↺ ${t("Rimetti", "Restore")}</button></div>`).join("")}</div>` : ""}`;
}
/* l'automazione degli avvisi sul telefono (avvisi.js), se è attiva, si riscrive con i sensori nuovi */
const telefono = () => import("../avvisi.js").then(m => m.aggiornaAvvisiTelefono()).catch(() => {});
CHG.siPer = el => { const id = el.dataset.id, on = el.checked;
  sicCambia(c => { if ((c.pericoli || []).includes(id) && !ents("binary_sensor", x => x === id && PERICOLO.includes(deviceClass(x)) && !sensorePioggia(x)).length) { if (!on) c.pericoli = c.pericoli.filter(x => x !== id); return; }   // aggiunto a mano: togliere la spunta lo toglie
    c.noPericoli = on ? (c.noPericoli || []).filter(x => x !== id) : [...new Set([...(c.noPericoli || []), id])]; }, (on ? "🚨 " : "🔕 ") + nm(id)).then(telefono); };
CHG.siMov = el => { const n = +el.value; sicCambia(c => { if (n === 12) delete c.movimenti; else c.movimenti = n; }, "🏃 " + (n ? n : t("Scheda nascosta", "Card hidden"))); };
Object.assign(ACT, {
  siCfg: () => openSheet(foglioCfg),
  siCam: el => { const v = el.dataset.v; sicCambia(c => { if (v) c.camere = v; else delete c.camere; }, "📷 " + el.textContent.trim()); },
  siPerAdd: () => { const gia = new Set([...ents("binary_sensor", id => PERICOLO.includes(deviceClass(id)) && !sensorePioggia(id)), ...aggiunti()]);
    scegli({ titolo: "🚨 " + t("Sensore di pericolo", "Danger sensor"), sotto: t("Un sensore sì/no: acceso vuol dire pericolo (allagamento, fumo, gas, guasto…).", "A yes/no sensor: on means danger (leak, smoke, gas, fault…)."),
      filtro: id => id.startsWith("binary_sensor.") && !gia.has(id), auto: false, attuale: null,
      onPick: id => { if (!id) return openSheet(foglioCfg); sicCambia(c => { c.pericoli = [...new Set([...(c.pericoli || []), id])]; c.noPericoli = (c.noPericoli || []).filter(x => x !== id); }, "＋ " + nm(id)).then(() => { openSheet(foglioCfg); telefono(); }); } }); },
  siRimetti: el => { const id = el.dataset.id; cambia(l => { l.exclude = (l.exclude || []).filter(x => x !== id); }, "↺ " + nm(id)); },
});

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Allarme, serrature, accessi, porte e finestre aperte e sensori di fumo, gas e allagamento.", "Alarm, locks, gates, open doors and windows and smoke, gas and leak sensors."),
  serve: t("Un allarme, una serratura, sensori di porte e finestre o sensori di pericolo.", "An alarm, a lock, door and window sensors or danger sensors."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps.")], link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]] };
page("sicurezza", { richiede: RICHIEDE, title: t("Sicurezza", "Security"), short: t("Sicurezza", "Security"), icon: "🛡️", order: 45, editable: true,
  show: () => ents("alarm_control_panel").length + accessi().length + openings().length > 0 || isAdmin(),
  badge: () => pericoli().length > 0 || ents("alarm_control_panel").some(id => S[id].state === "triggered"), render: pagina });
/* per il codice per aprire gli accessi (codice.js): stato, comando, «tieni aperto», nome e disegno di un accesso */
export { statoDi, cmdDi, tieniDi, nomeDi, formaDi };
