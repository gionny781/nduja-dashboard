/* 👔 Ore di lavoro e presenze (0.8.27, #41).
   Nella scheda della persona (people.js, SEZ_PERSONA) la sezione «👔 Lavoro»: dentro/fuori, ore di oggi, settimana e mese, straordinari,
   ferie e malattia, i giorni «da segnare»; il 📋 registro del mese con le correzioni a mano e le assenze; ⬇️ il mese in CSV.
   In Home la scheda «Lavoro» (HOME_EXTRA), solo alla persona stessa e solo se l'ha accesa.
   Entrate e uscite le registra l'integrazione (lavoro.py) ascoltando la persona, anche a plancia chiusa: qui si leggono con
   nduja_dashboard/lavoro_get e si correggono con lavoro_cambia. Le scelte (LAYOUT.lavoro[pid]) le salva la persona stessa o un
   amministratore con lavoro_imposta. Privacy: le ore di una persona le vedono solo lei e gli amministratori (lo controlla anche lavoro.py).
   Niente nomi fissi: le zone di lavoro si trovano da sole («Lavoro», «Work», «Ufficio», «Office») o si scelgono in ✏️. */
import { S, ACT, CHG, LAYOUT, UI, HOME_EXTRA, FISSI, AGGIUNGI, LOC, t, esc, nm, attr, idsDi, isAdmin, ws, conn, ready, render, toast, openSheet, closeSheet, nuovaGen,
  myHA, manca, linkBtn, card, ESEMPIO } from "./core.js";
import { SEZ_PERSONA } from "./people.js";
import { funzione } from "./integrazioni.js";

/* ================= dati ================= */
const LV = { stato: null, carico: false, persone: {}, attese: {}, giro: {}, err: null };
async function carica() {
  LV.carico = true;
  try {
    const r = await ws({ type: "nduja_dashboard/lavoro_get" });
    Object.assign(LV, { stato: "ok", persone: r.persone || {}, attese: r.attese || {}, giro: r.giro || {}, err: null });
  } catch (e) { if (LV.stato !== "ok") LV.stato = "errore"; LV.err = e?.code || e?.message || String(e); }
  finally { LV.carico = false; }
  render();
}
const dati = () => { if (!LV.stato && !LV.carico) carica(); return LV; };
ready.then(() => {
  if (!conn) return;
  conn.subscribeMessage(ev => { if (ev?.sezione === "lavoro" && LV.stato) carica(); }, { type: "nduja_dashboard/casa_subscribe" }).catch(() => {});
  conn.addEventListener("ready", () => { if (LV.stato) carica(); });
}).catch(() => {});
async function cambiaReg(msg, ok) {
  try { await ws({ type: "nduja_dashboard/lavoro_cambia", ...msg }); await carica(); if (ok) toast(ok); return true; }
  catch (e) { toast(t("Non salvato: ", "Not saved: ") + (/unknown/i.test(e?.code || "") ? t("riavvia Home Assistant", "restart Home Assistant") : e?.message || e?.code || e), true); return false; }
}

/* ================= scelte ================= */
const TURNI_DEF = () => [{ id: "m", nome: t("Mattina", "Morning"), da: "06:00", a: "14:00", pausa: 30 }, { id: "p", nome: t("Pomeriggio", "Afternoon"), da: "14:00", a: "22:00", pausa: 30 },
  { id: "n", nome: t("Notte", "Night"), da: "22:00", a: "06:00", pausa: 30 }];
const DEF = () => ({ minIn: 5, minOut: 5, turno: "fisso", fisso: { da: "08:00", a: "17:00", pausa: 60 }, turni: TURNI_DEF(), cal: {}, giorni: [0, 1, 2, 3, 4], ore: null, stMin: 15 });
const cfg = pid => ({ ...DEF(), ...(LAYOUT.lavoro?.[pid] || {}) });
const acceso = pid => !!LAYOUT.lavoro?.[pid]?.on;
const TIPI_DEF = () => [["ferie", t("Ferie", "Holiday"), "🏖"], ["malattia", t("Malattia", "Sick leave"), "🤒"], ["permesso", t("Permesso", "Leave"), "🕐"], ["altro", t("Altro", "Other"), "📝"]];
/** i tipi di assenza: quelli scelti in ✏️ (testi) o i quattro di partenza; [chiave, nome, icona] */
const tipi = c => Array.isArray(c.tipi) && c.tipi.length ? c.tipi.map(x => { const d = TIPI_DEF().find(y => y[0] === x.toLowerCase()); return d || [x, x, "📝"]; }) : TIPI_DEF();
const tipoDi = (c, k) => tipi(c).find(x => x[0] === k) || TIPI_DEF().find(x => x[0] === k) || [k, k, "📝"];

/** chi può vedere le ore di questa persona: lei stessa o un amministratore */
const vede = pid => isAdmin() || (!!UI.user?.id && attr(pid, "user_id") === UI.user.id);
const mia = () => idsDi("person").find(p => UI.user?.id && attr(p, "user_id") === UI.user.id) || null;
const zoneTutte = () => idsDi("zone").filter(z => !attr(z, "passive"));
const zoneAuto = () => zoneTutte().filter(z => /lavor|work|ufficio|office/i.test(String(attr(z, "friendly_name") || z)));
const zoneDi = c => (c.zone || []).length ? c.zone.filter(z => S[z]) : zoneAuto();
const haTracker = pid => (attr(pid, "device_trackers") || []).length > 0;
/** serve: un tracker della persona e almeno una zona oltre a Casa */
const puoAverlo = pid => haTracker(pid) && zoneTutte().some(z => z !== "zone.home");

/* ================= conti ================= */
const p2 = n => String(n).padStart(2, "0");
const chiave = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
const daChiave = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const dopo = (k, n) => { const d = daChiave(k); d.setDate(d.getDate() + n); return chiave(d); };
const oggi = () => chiave(new Date());
const minDi = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m ? +m[1] * 60 + +m[2] : null; };
const ora2 = ms => new Date(ms).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
/** «7 h 35», «45 min» */
function oreTesto(ms, segno) {
  const m = Math.round(Math.abs(ms) / 60000), h = Math.floor(m / 60), r = m % 60;
  return (segno && ms > 0 ? "+" : ms < 0 ? "−" : "") + (h ? h + " h" + (r ? " " + p2(r) : "") : r + " min");
}
const reg = pid => dati().persone[pid] || { ev: [], ass: {} };
const eventi = pid => [...(reg(pid).ev || [])].sort((a, b) => a.q - b.q);
/** intervalli di lavoro [inizio, fine, aperto] in ms: un'entrata e la sua uscita; l'ultima entrata senza uscita arriva ad adesso */
function intervalli(pid) {
  const I = []; let ap = null;
  for (const e of eventi(pid)) {
    if (e.e === "in" && ap == null) ap = e.q * 1000;
    else if (e.e === "out" && ap != null) { I.push([ap, e.q * 1000, false]); ap = null; }
  }
  if (ap != null) I.push([ap, Math.max(ap, Date.now()), true]);
  return I;
}
const dentroOra = pid => { const E = eventi(pid), u = E[E.length - 1]; return u?.e === "in" ? u.q * 1000 : null; };
function turnoDel(c, k) {
  const wd = (daChiave(k).getDay() + 6) % 7, abit = (c.giorni || []).includes(wd);
  if (c.turno !== "turni") return abit ? c.fisso : null;
  const v = c.cal?.[k], T = c.turni || [];
  if (v === "r") return null;
  if (v) return T.find(x => x.id === v) || null;
  return abit ? T[0] || null : null;
}
const durataTurno = tu => { const da = minDi(tu?.da), a = minDi(tu?.a); if (da == null || a == null) return 0; return Math.max(0, ((a - da + 1440) % 1440 || 1440) - (+tu.pausa || 0)); };
const oreGiornoAuto = c => c.turno === "turni" ? durataTurno((c.turni || [])[0]) : durataTurno(c.fisso);
/** inizio del registro: il giorno dell'accensione o della prima voce (prima non si chiede niente) */
const inizioReg = (pid, c) => { const E = eventi(pid), f = E[0] ? chiave(new Date(E[0].q * 1000)) : null; return [c.dal, f].filter(Boolean).sort()[0] || oggi(); };
/** un giorno: ore fatte, previste, straordinario, assenza, da segnare, le coppie entrata–uscita */
function giorno(pid, k, c = cfg(pid), I = intervalli(pid)) {
  const a = daChiave(k).getTime(), b = daChiave(dopo(k, 1)).getTime(), adesso = Date.now();
  const coppie = I.filter(([x, y]) => x < b && y > a);
  const pres = coppie.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0);
  const ass = reg(pid).ass?.[k] || null, tu = turnoDel(c, k);
  /* pausa: se resta dentro anche a pranzo la tolgo lo stesso (dopo 6 ore di presenza), meno le pause già fatte uscendo; si spegne in ✏️ */
  let pausa = 0;
  if (c.pausaAuto !== false && pres > 6 * 3600e3) {
    const P = (tu ? +tu.pausa : c.turno === "turni" ? +(c.turni?.[0]?.pausa) : +c.fisso?.pausa) || 0;
    const fuori = coppie.slice(1).reduce((s, [x], i) => s + Math.max(0, Math.max(x, a) - Math.min(coppie[i][1], b)), 0);
    pausa = Math.max(0, P * 60000 - fuori);
  }
  const fatte = Math.max(0, pres - pausa);
  const prev = ass || !tu ? 0 : (c.ore != null && c.ore !== "" ? +c.ore * 60 : durataTurno(tu)) * 60000;
  const extra = fatte - prev, st = extra >= (+c.stMin || 0) * 60000 && extra > 0 ? extra : 0;
  const daSegnare = k < oggi() && k >= inizioReg(pid, c) && prev > 0 && !ass && fatte < 60000;
  return { k, fatte, pres, pausa, prev: a > adesso ? 0 : prev, prevTot: prev, st, ass, tu, daSegnare, coppie };
}
/** somme da k1 a k2 (compresi, non oltre oggi) */
function periodo(pid, k1, k2) {
  const c = cfg(pid), I = intervalli(pid), o = { fatte: 0, prev: 0, st: 0, ass: {}, daSegnare: [] };
  for (let k = k1; k <= k2 && k <= oggi(); k = dopo(k, 1)) {
    const g = giorno(pid, k, c, I);
    o.fatte += g.fatte; o.prev += g.prev; o.st += g.st;
    if (g.ass) o.ass[g.ass.k] = (o.ass[g.ass.k] || 0) + 1;
    if (g.daSegnare) o.daSegnare.push(k);
  }
  return o;
}
const lunedi = k => { const d = daChiave(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return chiave(d); };
const meseDi = k => k.slice(0, 7);
const fineMese = m => { const [y, mm] = m.split("-").map(Number); return chiave(new Date(y, mm, 0)); };
const nomeMese = m => { const [y, mm] = m.split("-").map(Number); const s = new Date(y, mm - 1, 1).toLocaleDateString(LOC, { month: "long", year: "numeric" }); return s[0].toUpperCase() + s.slice(1); };
const nomeGiorno = k => daChiave(k).toLocaleDateString(LOC, { weekday: "short", day: "numeric" });
const daSegnareTutti = pid => periodo(pid, inizioReg(pid, cfg(pid)) > dopo(oggi(), -62) ? inizioReg(pid, cfg(pid)) : dopo(oggi(), -62), dopo(oggi(), -1)).daSegnare;

/* ================= scheda della persona ================= */
const barra = (fatte, prev) => prev > 0 ? `<i class="lv1b" aria-hidden="true"><i style="width:${Math.min(100, fatte / prev * 100).toFixed(1)}%"></i>${fatte > prev ? `<i class="st" style="left:${(prev / fatte * 100).toFixed(1)}%"></i>` : ""}</i>` : "";
function stato(pid) {
  const d = dentroOra(pid), g = giorno(pid, oggi()), att = dati().attese?.[pid];
  const tx = d != null ? t("Dentro dalle ", "In since ") + ora2(d) : g.ass ? tipoDi(cfg(pid), g.ass.k)[2] + " " + tipoDi(cfg(pid), g.ass.k)[1] : t("Fuori", "Out");
  const sotto = t("oggi ", "today ") + oreTesto(g.fatte) + (g.prevTot ? t(" di ", " of ") + oreTesto(g.prevTot) : "") + (g.st ? ` · <b class="lv1x">${t("straordinario", "overtime")} ${oreTesto(g.st, true)}</b>` : "");
  return `<div class="lv1o ${d != null ? "in" : ""}"><span class="lv1p" aria-hidden="true"></span><div class="tx"><b>${esc(tx)}</b><span>${sotto}</span>
    ${att === "out" && dati().giro?.[pid] ? `<small>🚑 ${t("in giro: l'uscita si conta a fine turno, alle ", "out and about: the exit counts at the end of the shift, at ")}${esc(ora2(dati().giro[pid] * 1000))}</small>`
      : att ? `<small>⏳ ${att === "in" ? t("appena arrivato al lavoro: l'entrata si conta tra pochi minuti", "just arrived at work: the entry counts in a few minutes") : t("appena uscito: l'uscita si conta tra pochi minuti", "just left: the exit counts in a few minutes")}</small>` : ""}</div></div>${barra(g.fatte, g.prevTot)}`;
}
function riquadri(pid) {
  const c = cfg(pid), k = oggi(), W = periodo(pid, lunedi(k), k), M = periodo(pid, meseDi(k) + "-01", k);
  const R = [["📅", oreTesto(W.fatte), t("settimana", "week") + (W.prev ? " / " + oreTesto(W.prev) : "")],
    ["⏱", oreTesto(W.st, true), t("straordinari settimana", "overtime this week"), W.st ? "st" : ""],
    ["🗓", oreTesto(M.fatte), nomeMese(meseDi(k)).split(" ")[0].toLowerCase() + (M.prev ? " / " + oreTesto(M.prev) : "")],
    ["⏱", oreTesto(M.st, true), t("straordinari mese", "overtime this month"), M.st ? "st" : ""]];
  for (const [kk, n] of Object.entries(M.ass)) { const T = tipoDi(c, kk); R.push([T[2], n + " " + (n === 1 ? t("giorno", "day") : t("giorni", "days")), T[1].toLowerCase() + " · " + t("mese", "month")]); }
  return `<div class="pg3c lv1c">${R.map(([ic, v, l, cl]) => `<div class="${cl || ""}"><b>${ic} ${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>`;
}
function righeComeAverla() {
  return manca(t("👔 <b>Ore di lavoro</b>: entrate, uscite e straordinari contati da soli. Serve l'app Companion di Home Assistant sul telefono con la posizione (o un altro tracker) e una zona «Lavoro».",
    "👔 <b>Working hours</b>: entries, exits and overtime counted automatically. You need the Home Assistant Companion app on the phone with location (or another tracker) and a «Work» zone."),
    `<button class="btn sm" data-act="agPassi" data-id="altro:lavoro">📋 ${t("Come fare", "How to")}</button>${isAdmin() && !ESEMPIO ? linkBtn(t("Zone", "Zones"), myHA("zones")) : ""}`);
}
function sezione(pid) {
  if (!vede(pid)) return "";
  const testa = (bt = "") => `<div class="fl1 lv1h"><span>👔 ${t("Lavoro", "Work")}</span>${bt}</div>`;
  if (!acceso(pid)) {
    if (!puoAverlo(pid)) return testa() + righeComeAverla();
    return testa() + `<div class="lv1z"><span>${t("Conta da solo entrate, uscite, ore e straordinari quando arriva e quando va via dalla zona di lavoro.", "Counts entries, exits, hours and overtime by itself when arriving at and leaving the work zone.")}</span>
      <button class="btn sm pri" data-act="lvImp" data-id="${pid}">👔 ${t("Attiva", "Turn on")}</button></div>`;
  }
  const D = dati();
  const bt = `<button class="btn sm" data-act="lvImp" data-id="${pid}" aria-label="${t("Scelte del lavoro", "Work settings")}">✏️</button>`;
  if (D.stato !== "ok") return testa(bt) + `<div class="small muted">${D.stato === "errore" ? (/unknown/i.test(D.err || "") ? t("Riavvia Home Assistant per finire l'aggiornamento: poi qui compaiono le ore.", "Restart Home Assistant to finish the update: then the hours show up here.") : t("Le ore non si leggono: ", "Hours can't be read: ") + esc(D.err)) : t("Carico le ore…", "Loading hours…")}</div>`;
  const zs = zoneDi(cfg(pid)), SG = daSegnareTutti(pid);
  return testa(bt) + (zs.length ? "" : `<div class="small muted lv1w">⚠️ ${t("Nessuna zona di lavoro: sceglila con ✏️.", "No work zone: choose it with ✏️.")}</div>`) + stato(pid) + riquadri(pid)
    + (SG.length ? `<button class="lv1sg" data-act="lvReg" data-id="${pid}" data-m="${meseDi(SG[SG.length - 1])}">⚠️ ${SG.length === 1 ? t("1 giorno lavorativo senza presenze: da segnare", "1 working day with no attendance: to mark") : t(`${SG.length} giorni lavorativi senza presenze: da segnare`, `${SG.length} working days with no attendance: to mark`)} ›</button>` : "")
    + `<div class="row lv1k"><button class="btn sm" data-act="lvReg" data-id="${pid}">📋 ${t("Registro", "Log")}</button><button class="btn sm" data-act="lvAssNuova" data-id="${pid}">🏖 ${t("Assenza", "Absence")}</button>
      <button class="btn sm" data-act="lvCsv" data-id="${pid}" data-m="${meseDi(oggi())}">⬇️ CSV</button></div>`;
}
SEZ_PERSONA.push(sezione);

/* ================= scheda della Home (solo alla persona stessa) ================= */
function homeCard() {
  const pid = mia(); if (!pid) return "";
  const D = dati(); if (D.stato !== "ok") return card("👔 " + t("Lavoro", "Work"), `<div class="small muted">${t("Carico le ore…", "Loading hours…")}</div>`);
  const SG = daSegnareTutti(pid), W = periodo(pid, lunedi(oggi()), oggi());
  return card("👔 " + t("Lavoro", "Work"), `<div class="lv1hc" data-act="pplApri" data-id="${pid}" role="button">${stato(pid)}
    <div class="lv1hw"><span>📅 ${t("Settimana", "Week")} <b>${oreTesto(W.fatte)}</b>${W.prev ? ` / ${oreTesto(W.prev)}` : ""}</span>${W.st ? `<span class="lv1x">⏱ ${oreTesto(W.st, true)}</span>` : ""}
      ${SG.length ? `<span class="lv1w">⚠️ ${SG.length} ${t("da segnare", "to mark")}</span>` : ""}</div></div>`);
}
HOME_EXTRA.lavoro = { title: () => t("Lavoro", "Work"), render: homeCard, show: () => { const p = mia(); return !!p && acceso(p) && !cfg(p).noHome; } };

/* ================= 📋 registro del mese ================= */
const RG = { pid: null, m: null, g: null, vista: "mese", nuovo: { e: "in", ora: "", n: "" }, ass: { dal: "", al: "", k: "ferie", n: "" } };
function coppieTesto(g) {
  return g.coppie.map(([x, y, ap]) => ora2(Math.max(x, daChiave(g.k).getTime())) + "–" + (ap ? t("adesso", "now") : y >= daChiave(dopo(g.k, 1)).getTime() ? "24:00" : ora2(y))).join(" · ");
}
function vistaMese() {
  const pid = RG.pid, c = cfg(pid), m = RG.m, k1 = m + "-01", k2 = fineMese(m), P = periodo(pid, k1, k2), I = intervalli(pid), E = eventi(pid);
  const righe = [];
  for (let k = k2 > oggi() ? oggi() : k2; k >= k1; k = dopo(k, -1)) {
    const g = giorno(pid, k, c, I);
    const ev = E.filter(e => chiave(new Date(e.q * 1000)) === k);
    const prossimaAss = reg(pid).ass?.[k];
    if (!g.fatte && !g.prevTot && !g.ass && !ev.length && !prossimaAss) continue;
    const T = g.ass ? tipoDi(c, g.ass.k) : null;
    righe.push(`<button class="lv1r ${g.daSegnare ? "ds" : ""} ${g.ass ? "as" : ""} ${k === oggi() ? "og" : ""}" data-act="lvGiorno" data-k="${k}">
      <span class="lv1rd">${esc(nomeGiorno(k))}</span>
      <span class="lv1rc">${g.coppie.length ? esc(coppieTesto(g)) : g.ass ? `${T[2]} ${esc(T[1])}${g.ass.n ? " · " + esc(g.ass.n) : ""}` : g.daSegnare ? `<em>⚠️ ${t("da segnare", "to mark")}</em>` : g.prevTot ? `<em>${t("nessuna presenza", "no attendance")}</em>` : ""}${ev.some(e => e.m) ? ` <small title="${t("corretto a mano", "corrected by hand")}">✍️</small>` : ""}</span>
      <span class="lv1rt"><b>${g.fatte ? oreTesto(g.fatte) : "—"}</b>${g.st ? `<small class="lv1x">${oreTesto(g.st, true)}</small>` : ""}</span></button>`);
  }
  // le assenze già segnate più avanti in questo mese (ferie in anticipo)
  const avanti = Object.entries(reg(pid).ass || {}).filter(([k]) => k > oggi() && meseDi(k) === m).sort(([a], [b]) => a.localeCompare(b));
  const assTot = Object.entries(P.ass).map(([k, n]) => { const T = tipoDi(c, k); return `${T[2]} ${n} ${esc(T[1].toLowerCase())}`; }).join(" · ");
  return `<div class="lv1m"><button class="btn sm" data-act="lvMese" data-v="-1" aria-label="${t("Mese prima", "Previous month")}">‹</button><b>${esc(nomeMese(m))}</b>
      <button class="btn sm" data-act="lvMese" data-v="1" ${m >= meseDi(oggi()) ? "disabled" : ""} aria-label="${t("Mese dopo", "Next month")}">›</button></div>
    <div class="pg3c lv1c"><div><b>🕘 ${oreTesto(P.fatte)}</b><span>${t("fatte", "worked")}</span></div><div><b>🎯 ${oreTesto(P.prev)}</b><span>${t("previste", "expected")}</span></div>
      <div class="${P.st ? "st" : ""}"><b>⏱ ${oreTesto(P.st, true)}</b><span>${t("straordinari", "overtime")}</span></div>${P.daSegnare.length ? `<div class="ko"><b>⚠️ ${P.daSegnare.length}</b><span>${t("da segnare", "to mark")}</span></div>` : ""}</div>
    ${assTot ? `<div class="small muted lv1at">${assTot}</div>` : ""}
    <div class="lv1l">${righe.join("") || `<div class="small muted">${t("Niente in questo mese.", "Nothing this month.")}</div>`}</div>
    ${avanti.length ? `<div class="fl1">${t("Già segnate", "Already marked")}</div><div class="lv1l">${avanti.map(([k, a]) => { const T = tipoDi(c, a.k); return `<button class="lv1r as" data-act="lvGiorno" data-k="${k}"><span class="lv1rd">${esc(nomeGiorno(k))}</span><span class="lv1rc">${T[2]} ${esc(T[1])}${a.n ? " · " + esc(a.n) : ""}</span><span class="lv1rt"></span></button>`; }).join("")}</div>` : ""}
    <div class="row lv1k"><button class="btn sm" data-act="lvAssNuova" data-id="${pid}">🏖 ${t("Assenza dal… al…", "Absence from… to…")}</button><button class="btn sm" data-act="lvCsv" data-id="${pid}" data-m="${m}">⬇️ ${t("Esporta il mese (CSV)", "Export the month (CSV)")}</button></div>`;
}
const oraInput = q => { const d = new Date(q * 1000); return p2(d.getHours()) + ":" + p2(d.getMinutes()); };
function vistaGiorno() {
  const pid = RG.pid, c = cfg(pid), k = RG.g, g = giorno(pid, k, c), E = eventi(pid).filter(e => chiave(new Date(e.q * 1000)) === k), ass = reg(pid).ass?.[k];
  const futuro = k > oggi();
  const righe = E.map(e => `<div class="lv1e ${e.e}"><span class="lv1ei">${e.e === "in" ? "➡️" : "⬅️"}</span><b>${e.e === "in" ? t("Entrata", "In") : t("Uscita", "Out")}</b>
      <input type="time" value="${oraInput(e.q)}" data-chg="lvSposta" data-id="${e.id}" aria-label="${t("Ora", "Time")}">
      <span class="lv1en">${e.m ? "✍️ " : ""}${esc(e.n || "")}</span><button class="btn sm ghost" data-act="lvTogli" data-id="${e.id}" aria-label="${t("Togli", "Remove")}">🗑</button></div>`).join("");
  return `<div class="lv1m"><button class="btn sm" data-act="lvIndietro">‹ ${esc(nomeMese(meseDi(k)).split(" ")[0])}</button><b>${esc(daChiave(k).toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" }))}</b><span></span></div>
    ${futuro ? "" : `<div class="pg3c lv1c"><div><b>🕘 ${oreTesto(g.fatte)}</b><span>${t("fatte", "worked")}</span></div><div><b>🎯 ${oreTesto(g.prevTot)}</b><span>${g.tu ? esc(g.tu.nome || (g.tu.da + "–" + g.tu.a)) : t("previste", "expected")}</span></div>${g.st ? `<div class="st"><b>⏱ ${oreTesto(g.st, true)}</b><span>${t("straordinario", "overtime")}</span></div>` : ""}</div>
    ${g.pausa ? `<div class="small muted lv1at">☕ ${t("Presenza ", "Presence ")}${oreTesto(g.pres)} ${t("meno la pausa", "minus the break")} (${oreTesto(g.pausa)})</div>` : ""}
    <div class="fl1">${t("Entrate e uscite", "Entries and exits")}</div>${righe || `<div class="small muted">${t("Nessuna voce.", "No entries.")}</div>`}
    <div class="lv1a"><div class="seg" role="group"><button class="${RG.nuovo.e === "in" ? "act" : ""}" data-act="lvNuovoTipo" data-v="in">➡️ ${t("Entrata", "In")}</button><button class="${RG.nuovo.e === "out" ? "act" : ""}" data-act="lvNuovoTipo" data-v="out">⬅️ ${t("Uscita", "Out")}</button></div>
      <input type="time" id="lv1no" value="${esc(RG.nuovo.ora)}" aria-label="${t("Ora", "Time")}"><input type="text" id="lv1nn" maxlength="200" value="${esc(RG.nuovo.n)}" placeholder="${t("Nota (es. GPS spento)", "Note (e.g. GPS off)")}">
      <button class="btn sm pri" data-act="lvAggiungi">＋ ${t("Aggiungi", "Add")}</button></div>
    <div class="small muted">${t("Per quando il GPS sbaglia: aggiungi, sposta o togli un'entrata o un'uscita. Le voci messe a mano hanno ✍️.", "For when GPS gets it wrong: add, move or remove an entry or exit. Hand-made entries show ✍️.")}</div>`}
    <div class="fl1">${t("Assenza", "Absence")}</div>
    <div class="lv1t">${tipi(c).map(([kk, n, ic]) => `<button class="chip1 ${ass?.k === kk ? "on" : ""}" data-act="lvAssGiorno" data-v="${esc(kk)}">${ic} ${esc(n)}</button>`).join("")}${ass ? `<button class="chip1" data-act="lvAssGiorno" data-v="">✕ ${t("Nessuna", "None")}</button>` : ""}</div>
    ${ass ? `<label class="fld1"><span>${t("Nota dell'assenza", "Absence note")}</span><input type="text" maxlength="200" value="${esc(ass.n || "")}" data-chg="lvAssNota" placeholder="${t("facoltativa", "optional")}"></label>` : ""}`;
}
function vistaAssenza() {
  const c = cfg(RG.pid), A = RG.ass;
  return `<div class="lv1m"><button class="btn sm" data-act="lvIndietro">‹ ${t("Registro", "Log")}</button><b>🏖 ${t("Assenza dal… al…", "Absence from… to…")}</b><span></span></div>
    <div class="row lv1d2"><label class="fld1"><span>${t("Dal", "From")}</span><input type="date" id="lv1ad" value="${esc(A.dal)}"></label><label class="fld1"><span>${t("Al (compreso)", "To (included)")}</span><input type="date" id="lv1aa" value="${esc(A.al)}"></label></div>
    <div class="lv1t" style="margin-top:12px">${tipi(c).map(([kk, n, ic]) => `<button class="chip1 ${A.k === kk ? "on" : ""}" data-act="lvAssTipo" data-v="${esc(kk)}">${ic} ${esc(n)}</button>`).join("")}<button class="chip1 ${A.k === "" ? "on" : ""}" data-act="lvAssTipo" data-v="">✕ ${t("Togli le assenze", "Remove absences")}</button></div>
    <label class="fld1"><span>${t("Nota", "Note")}</span><input type="text" id="lv1an" maxlength="200" value="${esc(A.n)}" placeholder="${t("facoltativa", "optional")}"></label>
    <div class="row" style="margin-top:14px"><button class="btn pri" data-act="lvAssSalva">💾 ${t("Salva", "Save")}</button></div>
    <p class="small muted">${t("Vale anche in anticipo (ferie già decise). Solo i giorni lavorativi contano come assenza nei conti; gli altri restano segnati.", "Works in advance too (holidays already planned). Only working days count as absence in the totals; the others stay marked.")}</p>`;
}
function schedaRegistro() {
  const pid = RG.pid;
  const testa = `<div class="sh-head"><div><h3>📋 ${t("Registro del lavoro", "Work log")}</h3><div class="small muted">👤 ${esc(nm(pid))}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>`;
  if (!vede(pid)) return testa;
  if (dati().stato !== "ok") return testa + `<div class="small muted">${t("Carico le ore…", "Loading hours…")}</div>`;
  return testa + `<div class="lv1">${RG.vista === "giorno" ? vistaGiorno() : RG.vista === "ass" ? vistaAssenza() : vistaMese()}</div>`;
}
/* il ridisegno (morph di core.js) non tocca il valore delle caselle già usate: dopo ogni disegno rimetto quello giusto
   (per esempio l'ora di una voce appena aggiunta, o i turni dopo averne tolto uno), tranne nella casella dove si sta scrivendo */
FISSI.push(() => {
  for (const el of document.querySelectorAll("#sheet .lv1 input:not([type=checkbox])")) {
    if (el === document.activeElement) continue;
    const v = el.getAttribute("value") ?? ""; if (el.value !== v) el.value = v;
  }
});
const leggiCampo = id => document.getElementById(id)?.value ?? "";
CHG.lvSposta = el => {
  const e = eventi(RG.pid).find(x => x.id === el.dataset.id); if (!e || !/^\d{1,2}:\d{2}$/.test(el.value)) return;
  const [h, m] = el.value.split(":").map(Number), d = daChiave(RG.g); d.setHours(h, m, 0, 0);
  if (d.getTime() > Date.now()) { toast(t("Non si può mettere un orario nel futuro", "A time in the future isn't allowed"), true); render(); return; }
  cambiaReg({ persona: RG.pid, op: "sposta", ev: e.id, q: Math.round(d.getTime() / 1000) }, "🕘 " + el.value);
};
CHG.lvAssNota = el => { const a = reg(RG.pid).ass?.[RG.g]; if (a) cambiaReg({ persona: RG.pid, op: "assenza", dal: RG.g, k: a.k, n: el.value.trim().slice(0, 200) }); };
document.addEventListener("input", e => {
  if (e.target.id === "lv1no") RG.nuovo.ora = e.target.value; else if (e.target.id === "lv1nn") RG.nuovo.n = e.target.value;
  else if (e.target.id === "lv1ad") RG.ass.dal = e.target.value; else if (e.target.id === "lv1aa") RG.ass.al = e.target.value; else if (e.target.id === "lv1an") RG.ass.n = e.target.value;
});

/* CSV del mese: un giorno per riga, con ; (si apre bene in Excel e LibreOffice in italiano) */
function csv(pid, m) {
  const c = cfg(pid), I = intervalli(pid), E = eventi(pid), h = ms => (ms / 3600000).toFixed(2).replace(".", IT_DEC ? "," : ".");
  const R = [[t("Data", "Date"), t("Giorno", "Day"), t("Entrate e uscite", "Entries and exits"), t("Ore fatte", "Hours worked"), t("Ore previste", "Expected hours"), t("Straordinario", "Overtime"), t("Assenza", "Absence"), t("Note", "Notes")]];
  for (let k = m + "-01"; k <= fineMese(m) && k <= oggi(); k = dopo(k, 1)) {
    const g = giorno(pid, k, c, I), note = E.filter(e => chiave(new Date(e.q * 1000)) === k && e.n).map(e => e.n);
    if (g.ass?.n) note.push(g.ass.n);
    R.push([k, daChiave(k).toLocaleDateString(LOC, { weekday: "long" }), coppieTesto(g), h(g.fatte), h(g.prev), h(g.st), g.ass ? tipoDi(c, g.ass.k)[1] : g.daSegnare ? t("da segnare", "to mark") : "", note.join(" / ")]);
  }
  const P = periodo(pid, m + "-01", fineMese(m));
  R.push([], [t("Totale", "Total"), "", "", h(P.fatte), h(P.prev), h(P.st), Object.entries(P.ass).map(([k, n]) => tipoDi(c, k)[1] + " " + n).join(", "), ""]);
  return "﻿" + R.map(r => r.map(x => /[";\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x).join(";")).join("\r\n");
}
const IT_DEC = (1.5).toLocaleString(LOC).includes(",");
function scarica(nome, testo) {
  try {
    const u = URL.createObjectURL(new Blob([testo], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
    a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    toast("⬇️ " + nome);
  } catch { toast(t("Non riesco a scaricare il file", "Can't download the file"), true); }
}

/* ================= ✏️ scelte del lavoro ================= */
const IM = { pid: null, b: null, calM: null };
const DOW = () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(LOC, { weekday: "short" }));
function prendi(o, path) { return path.split(".").reduce((x, k) => x?.[k], o); }
function metti(o, path, v) { const K = path.split("."); let x = o; K.slice(0, -1).forEach(k => { x = x[k] = Array.isArray(x[k]) ? [...x[k]] : typeof x[k] === "object" && x[k] ? { ...x[k] } : {}; }); x[K[K.length - 1]] = v; }
function calendario(b) {
  const m = IM.calM || meseDi(oggi()), [y, mm] = m.split("-").map(Number), primo = new Date(y, mm - 1, 1), vuoti = (primo.getDay() + 6) % 7, n = new Date(y, mm, 0).getDate();
  const T = b.turni || [], celle = [];
  for (let i = 0; i < vuoti; i++) celle.push("<span></span>");
  for (let d = 1; d <= n; d++) {
    const k = m + "-" + p2(d), v = b.cal?.[k], tu = turnoDel(b, k), cls = v === "r" ? "r" : tu ? "lvc lvc" + Math.max(0, T.indexOf(tu)) % 4 : "", man = v ? "man" : "";
    celle.push(`<button class="lv1cd ${cls} ${man} ${k === oggi() ? "og" : ""}" data-act="lvCal" data-k="${k}" title="${esc(tu ? tu.nome + " " + tu.da + "–" + tu.a : t("riposo", "rest"))}"><b>${d}</b><small>${v === "r" ? "R" : tu ? esc((tu.nome || "?").slice(0, 1).toUpperCase()) : "·"}</small></button>`);
  }
  return `<div class="lv1m"><button class="btn sm" data-act="lvCalM" data-v="-1">‹</button><b>${esc(nomeMese(m))}</b><button class="btn sm" data-act="lvCalM" data-v="1">›</button></div>
    <div class="lv1cal">${DOW().map(x => `<span class="dw">${esc(x)}</span>`).join("")}${celle.join("")}</div>
    <div class="small muted">${t("Tocca un giorno per cambiare turno: passa da un turno all'altro, poi R (riposo), poi · (come i giorni abituali, col primo turno). I giorni cambiati a mano sono sottolineati.", "Tap a day to change shift: it cycles through the shifts, then R (rest), then · (like the usual days, with the first shift). Days changed by hand are underlined.")}</div>`;
}
function schedaImpostazioni() {
  const pid = IM.pid, b = IM.b;
  const testa = `<div class="sh-head"><div><h3>👔 ${t("Lavoro", "Work")} · ${esc(nm(pid))}</h3><div class="small muted">${t("Le ore le vedono solo ", "Hours are seen only by ")}${esc(nm(pid))}${t(" e gli amministratori.", " and the administrators.")}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>`;
  if (!vede(pid)) return testa;
  const num = (k, label, min, max, step = 1, ph = "") => `<label class="fld1"><span>${label}</span><input type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${esc(prendi(b, k) ?? "")}" placeholder="${esc(ph)}" data-chg="lvImpV" data-k="${k}" data-n="1"></label>`;
  const ora = (k, label) => `<label class="fld1"><span>${label}</span><input type="time" value="${esc(prendi(b, k) || "")}" data-chg="lvImpV" data-k="${k}"></label>`;
  const Z = zoneTutte(), zs = new Set(zoneDi(b)), TR = (attr(pid, "device_trackers") || []).filter(id => S[id]);
  const giorni = b.giorni || [];
  return testa + `<div class="lv1 lv1i">
    <label class="row lv1on"><input type="checkbox" data-chg="lvImpOn" ${b.on ? "checked" : ""}> <b>${t("Conta le ore di lavoro", "Count working hours")}</b></label>
    <div class="fl1">📍 ${t("Dove lavora", "Where they work")}</div>
    <div class="lv1t">${Z.map(z => `<button class="chip1 ${zs.has(z) ? "on" : ""}" data-act="lvZona" data-id="${z}">${zs.has(z) ? "✓" : "＋"} ${esc(attr(z, "friendly_name") || z)}</button>`).join("") || `<span class="small muted">${t("Nessuna zona.", "No zones.")}</span>`}</div>
    <div class="small muted">${t("Una o più zone. All'inizio quella che si chiama «Lavoro», «Ufficio» o «Work». Le zone si creano in Home Assistant → Impostazioni → Aree, etichette e zone.", "One or more zones. At first the one called «Work», «Office» or «Lavoro». Zones are created in Home Assistant → Settings → Areas, labels & zones.")}${isAdmin() && !ESEMPIO ? ` <a href="${esc(myHA("zones"))}" target="_blank" rel="noopener">↗ ${t("Zone", "Zones")}</a>` : ""}</div>
    <label class="fld1"><span>${t("Posizione da", "Location from")}</span><select data-chg="lvImpV" data-k="tracker"><option value="">${t("La persona (tutti i suoi tracker)", "The person (all their trackers)")}</option>${TR.map(id => `<option value="${id}" ${b.tracker === id ? "selected" : ""}>${esc(nm(id))}</option>`).join("")}</select></label>
    <div class="row lv1d2">${num("minIn", t("Minuti dentro per contare l'entrata", "Minutes inside to count the entry"), 0, 240)}${num("minOut", t("Minuti fuori per contare l'uscita", "Minutes outside to count the exit"), 0, 240)}</div>
    <div class="small muted">${t("Così un passaggio veloce davanti al lavoro non conta. L'ora registrata resta quella vera dell'arrivo e dell'uscita.", "So quickly passing by work doesn't count. The recorded time stays the real arrival and exit time.")}</div>
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" data-chg="lvImpGiro" ${b.giro ? "checked" : ""}> 🚑 ${t("Lavora anche in giro: durante il turno le uscite non contano", "Also works out and about: exits during the shift don't count")}</label>
    <div class="small muted">${t("Per chi esce col mezzo (ambulanza, autisti, tecnici): l'uscita si conta a fine turno, o quando arriva a casa se è prima. Fuori turno conta come sempre.", "For who leaves with a vehicle (ambulance, drivers, technicians): the exit counts at the end of the shift, or on getting home if earlier. Outside the shift it counts as usual.")}</div>
    <div class="fl1">🕘 ${t("Orario", "Schedule")}</div>
    <div class="seg" role="group"><button class="${b.turno !== "turni" ? "act" : ""}" data-act="lvTurnoTipo" data-v="fisso">${t("Orario fisso", "Fixed hours")}</button><button class="${b.turno === "turni" ? "act" : ""}" data-act="lvTurnoTipo" data-v="turni">${t("A turni", "Shifts")}</button></div>
    ${b.turno === "turni" ? `<div class="lv1tl">${(b.turni || []).map((tu, i) => `<div class="lv1tr lvc${i % 4}"><input type="text" maxlength="24" value="${esc(tu.nome)}" data-chg="lvImpV" data-k="turni.${i}.nome" aria-label="${t("Nome del turno", "Shift name")}">
        <input type="time" value="${esc(tu.da)}" data-chg="lvImpV" data-k="turni.${i}.da" aria-label="${t("Inizio", "Start")}"><input type="time" value="${esc(tu.a)}" data-chg="lvImpV" data-k="turni.${i}.a" aria-label="${t("Fine", "End")}">
        <input type="number" min="0" max="240" value="${esc(tu.pausa ?? 0)}" data-chg="lvImpV" data-k="turni.${i}.pausa" data-n="1" aria-label="${t("Pausa (min)", "Break (min)")}" title="${t("Pausa (min)", "Break (min)")}">
        ${(b.turni || []).length > 1 ? `<button class="btn sm ghost" data-act="lvTurnoVia" data-v="${i}" aria-label="${t("Togli", "Remove")}">✕</button>` : ""}</div>`).join("")}
        <div class="small muted">${t("Nome · inizio · fine · pausa in minuti. Il primo turno vale per i giorni abituali.", "Name · start · end · break in minutes. The first shift applies to the usual days.")}</div>
        ${(b.turni || []).length < 6 ? `<button class="btn sm" data-act="lvTurnoNuovo">＋ ${t("Turno", "Shift")}</button>` : ""}</div>${calendario(b)}`
      : `<div class="row lv1d3">${ora("fisso.da", t("Inizio", "Start"))}${ora("fisso.a", t("Fine", "End"))}${num("fisso.pausa", t("Pausa (min)", "Break (min)"), 0, 240)}</div>`}
    <div class="fl1">📆 ${t("Giorni lavorativi abituali", "Usual working days")}</div>
    <div class="lv1g">${DOW().map((n, i) => `<button class="chip1 ${giorni.includes(i) ? "on" : ""}" data-act="lvGiornoSet" data-v="${i}">${esc(n)}</button>`).join("")}</div>
    <div class="row lv1d2">${num("ore", t("Ore previste al giorno", "Expected hours per day"), 0, 24, 0.25, t("dal turno: ", "from the shift: ") + oreTesto(oreGiornoAuto(b) * 60000))}${num("stMin", t("Straordinario da (minuti)", "Overtime from (minutes)"), 0, 240)}</div>
    <div class="small muted">${t("Vuoto = dalla durata del turno meno la pausa. Lo straordinario conta solo oltre questi minuti in più al giorno.", "Empty = from the shift length minus the break. Overtime counts only beyond these extra minutes per day.")}</div>
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" data-chg="lvImpPausa" ${b.pausaAuto === false ? "" : "checked"}> ☕ ${t("Togli la pausa anche se resta al lavoro (dopo 6 ore)", "Deduct the break even when staying at work (after 6 hours)")}</label>
    <label class="fld1"><span>${t("Tipi di assenza (separati da virgola)", "Absence types (comma separated)")}</span><input type="text" maxlength="200" value="${esc((b.tipi || []).join(", "))}" placeholder="${esc(TIPI_DEF().map(x => x[1].toLowerCase()).join(", "))}" data-chg="lvImpTipi"></label>
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" data-chg="lvImpHome" ${b.noHome ? "" : "checked"}> ${t("Scheda «Lavoro» nella Home (la vede solo ", "«Work» card on Home (seen only by ")}${esc(nm(pid))})</label>
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn pri" data-act="lvImpSalva">💾 ${t("Salva", "Save")}</button></div>
    <p class="small muted">${t("Entrate e uscite le registra Home Assistant, anche a plancia chiusa: serve il telefono con l'app di Home Assistant e la posizione attiva.", "Entries and exits are recorded by Home Assistant, even with the dashboard closed: you need the phone with the Home Assistant app and location on.")}</p></div>`;
}
const imp = fn => { fn(IM.b); render(); };
CHG.lvImpV = el => imp(b => { let v = el.value; if (el.dataset.n) v = v === "" ? (el.dataset.k === "ore" ? null : 0) : Math.max(0, +v); if (el.dataset.k === "tracker" && !v) v = undefined; metti(b, el.dataset.k, v); });
CHG.lvImpOn = el => imp(b => { b.on = el.checked; });
CHG.lvImpGiro = el => imp(b => { b.giro = el.checked || undefined; });
CHG.lvImpPausa = el => imp(b => { b.pausaAuto = el.checked ? undefined : false; });
CHG.lvImpHome = el => imp(b => { b.noHome = el.checked ? undefined : true; });
CHG.lvImpTipi = el => imp(b => { const L = el.value.split(",").map(x => x.trim()).filter(Boolean).slice(0, 10); b.tipi = L.length ? L : undefined; });

Object.assign(ACT, {
  lvImp: el => {
    IM.pid = el.dataset.id; const c = LAYOUT.lavoro?.[IM.pid];
    IM.b = JSON.parse(JSON.stringify(c ? { ...DEF(), ...c } : { ...DEF(), on: true, zone: zoneAuto() }));
    IM.calM = meseDi(oggi()); openSheet(schedaImpostazioni);
  },
  lvZona: el => imp(b => { const Z = new Set(zoneDi(b)); Z.has(el.dataset.id) ? Z.delete(el.dataset.id) : Z.add(el.dataset.id); b.zone = [...Z]; }),
  lvTurnoTipo: el => imp(b => { b.turno = el.dataset.v; if (!(b.turni || []).length) b.turni = TURNI_DEF(); }),
  lvTurnoNuovo: () => imp(b => { b.turni = [...(b.turni || []), { id: Math.random().toString(36).slice(2, 7), nome: t("Turno ", "Shift ") + ((b.turni || []).length + 1), da: "09:00", a: "17:00", pausa: 30 }]; }),
  lvTurnoVia: el => imp(b => { const i = +el.dataset.v, via = b.turni[i]?.id; b.turni = b.turni.filter((_, j) => j !== i); b.cal = Object.fromEntries(Object.entries(b.cal || {}).filter(([, v]) => v !== via)); }),
  lvGiornoSet: el => imp(b => { const i = +el.dataset.v, G = new Set(b.giorni || []); G.has(i) ? G.delete(i) : G.add(i); b.giorni = [...G].sort(); }),
  lvCalM: el => { const [y, m] = (IM.calM || meseDi(oggi())).split("-").map(Number); IM.calM = meseDi(chiave(new Date(y, m - 1 + +el.dataset.v, 1))); render(); },
  lvCal: el => imp(b => {
    const k = el.dataset.k, ids = (b.turni || []).map(x => x.id), ciclo = [...ids, "r", ""], v = b.cal?.[k] || "";
    const nv = ciclo[(ciclo.indexOf(v) + 1) % ciclo.length]; b.cal = { ...(b.cal || {}) };
    if (nv) b.cal[k] = nv; else delete b.cal[k];
    // calendario: tengo solo da un anno fa in poi (non cresce per sempre)
    const lim = dopo(oggi(), -366); for (const x of Object.keys(b.cal)) if (x < lim) delete b.cal[x];
  }),
  lvImpSalva: async () => {
    const b = JSON.parse(JSON.stringify(IM.b));
    for (const k of Object.keys(b)) if (b[k] === undefined) delete b[k];
    if (b.on && !LAYOUT.lavoro?.[IM.pid]?.dal) b.dal = oggi();
    if (b.ore === "" || b.ore == null) b.ore = null;
    try {
      const r = await ws({ type: "nduja_dashboard/lavoro_imposta", persona: IM.pid, scelte: b });
      LAYOUT.lavoro = r.lavoro || {}; nuovaGen(); closeSheet(); toast("👔 " + nm(IM.pid) + " · " + (b.on ? t("salvato", "saved") : t("spento", "off"))); carica();
    } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (/unknown/i.test(e?.code || "") ? t("riavvia Home Assistant", "restart Home Assistant") : e?.message || e?.code || e), true); }
  },
  lvReg: el => { Object.assign(RG, { pid: el.dataset.id, m: el.dataset.m || meseDi(oggi()), g: null, vista: "mese" }); openSheet(schedaRegistro); },
  lvMese: el => { const [y, m] = RG.m.split("-").map(Number); RG.m = meseDi(chiave(new Date(y, m - 1 + +el.dataset.v, 1))); render(); },
  lvGiorno: el => { RG.g = el.dataset.k; RG.vista = "giorno"; RG.nuovo = { e: "in", ora: "", n: "" }; render(); },
  lvIndietro: () => { RG.vista = "mese"; RG.g = null; render(); },
  lvNuovoTipo: el => { RG.nuovo.e = el.dataset.v; render(); },
  lvAggiungi: async () => {
    const o = RG.nuovo.ora || leggiCampo("lv1no"); if (!/^\d{1,2}:\d{2}$/.test(o)) { toast(t("Scegli l'ora", "Pick the time"), true); return; }
    const [h, m] = o.split(":").map(Number), d = daChiave(RG.g); d.setHours(h, m, 0, 0);
    if (d.getTime() > Date.now()) { toast(t("Non si può mettere un orario nel futuro", "A time in the future isn't allowed"), true); return; }
    const n = (RG.nuovo.n || leggiCampo("lv1nn")).trim().slice(0, 200);
    if (await cambiaReg({ persona: RG.pid, op: "aggiungi", q: Math.round(d.getTime() / 1000), e: RG.nuovo.e, ...(n ? { n } : {}) }, "✍️ " + o)) RG.nuovo = { e: RG.nuovo.e === "in" ? "out" : "in", ora: "", n: "" };
  },
  lvTogli: el => cambiaReg({ persona: RG.pid, op: "togli", ev: el.dataset.id }, "🗑 " + t("Tolta", "Removed")),
  lvAssGiorno: el => cambiaReg({ persona: RG.pid, op: "assenza", dal: RG.g, k: el.dataset.v || null }, el.dataset.v ? tipoDi(cfg(RG.pid), el.dataset.v)[2] + " " + tipoDi(cfg(RG.pid), el.dataset.v)[1] : t("Assenza tolta", "Absence removed")),
  lvAssNuova: el => {
    const pid = el.dataset.id, aperto = UI.sheet === schedaRegistro;
    Object.assign(RG, { pid, vista: "ass", m: RG.pid === pid && RG.m ? RG.m : meseDi(oggi()), ass: { dal: oggi(), al: oggi(), k: "ferie", n: "" } });
    if (!aperto) openSheet(schedaRegistro); else render();
  },
  lvAssTipo: el => { RG.ass.k = el.dataset.v; render(); },
  lvAssSalva: async () => {
    const A = { ...RG.ass, dal: leggiCampo("lv1ad") || RG.ass.dal, al: leggiCampo("lv1aa") || RG.ass.al, n: leggiCampo("lv1an") || RG.ass.n };
    if (!A.dal) { toast(t("Scegli il primo giorno", "Pick the first day"), true); return; }
    const al = A.al && A.al >= A.dal ? A.al : A.dal;
    if (await cambiaReg({ persona: RG.pid, op: "assenza", dal: A.dal, al, k: A.k || null, ...(A.n.trim() ? { n: A.n.trim().slice(0, 200) } : {}) },
      A.k ? tipoDi(cfg(RG.pid), A.k)[2] + " " + tipoDi(cfg(RG.pid), A.k)[1] : t("Assenze tolte", "Absences removed"))) { RG.vista = "mese"; RG.m = meseDi(A.dal); render(); }
  },
  lvCsv: el => { const pid = el.dataset.id, m = el.dataset.m || meseDi(oggi()); scarica(`lavoro-${String(nm(pid)).toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-${m}.csv`, csv(pid, m)); },
});

/* ✨ come averla: app di Home Assistant con la posizione + una zona di lavoro */
funzione("lavoro", { pagina: "home", paginaNome: () => t("Persone · 👔 Lavoro", "People · 👔 Work"), icona: "👔", ord: 60, integ: ["mobile_app"],
  titolo: () => t("Ore di lavoro e presenze", "Working hours and attendance"),
  cosa: () => t("Entrate e uscite dal lavoro contate da sole con la posizione del telefono: ore di oggi, della settimana e del mese, straordinari, ferie e malattia, il registro da correggere e il CSV del mese.",
    "Work entries and exits counted automatically from the phone's location: hours today, this week and this month, overtime, holidays and sick leave, a log you can correct and the month as CSV."),
  passi: () => [t("Installa l'app Companion di Home Assistant sul telefono e accedi con il tuo utente; consenti la posizione «sempre».", "Install the Home Assistant Companion app on the phone and sign in with your user; allow location «always»."),
    t("In Home Assistant → Impostazioni → Persone, collega il telefono (il suo tracker) alla persona.", "In Home Assistant → Settings → People, link the phone (its tracker) to the person."),
    t("In Home Assistant → Impostazioni → Aree, etichette e zone → Zone, crea una zona «Lavoro» sul posto di lavoro (il raggio giusto è 100–200 m).", "In Home Assistant → Settings → Areas, labels & zones → Zones, create a «Work» zone at the workplace (a 100–200 m radius is right)."),
    t("Apri la persona nella plancia: in «👔 Lavoro» tocca «Attiva».", "Open the person in the dashboard: in «👔 Work» tap «Turn on».")],
  link: () => [[t("Zone di Home Assistant", "Home Assistant zones"), myHA("zones")], [t("App Companion", "Companion app"), "https://companion.home-assistant.io/"]],
  manca: () => !idsDi("person").some(puoAverlo) });
/* l'app può esserci già ma mancare la zona (o il tracker della persona): manca finché nessuna persona ha tutti e due */
AGGIUNGI.lavoro.richiede.manca = () => isAdmin() && !idsDi("person").some(puoAverlo);
