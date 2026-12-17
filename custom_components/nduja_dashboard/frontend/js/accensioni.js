/* 📊 Accensioni del riscaldamento (0.8.37, #33): quante volte e per quanto si è acceso ogni termostato, dalla cronologia di Home Assistant.
   Sotto ogni termostato della pagina Clima una striscia di 24 pastiglie, una per ora (come le «nuvole per quota» del Meteo): più è piena,
   più a lungo ha scaldato in quell'ora (arancione) o raffrescato (azzurro). Sotto, in parole: oggi, ieri e gli ultimi 7 giorni.
   La stessa cronologia (una sola richiesta, una sola cache) serve anche alle ore della Caldaia «dal termostato» (pages/caldaia.js, oreTermo).
   Scelte (amministratore, per tutta la casa): LAYOUT.climaAcc[id] = false per toglierla sotto un termostato, LAYOUT.climaAccModo = "24h"
   (ultime 24 ore invece di oggi dalle 0), LAYOUT.climaAccUnisci = minuti sotto i quali due accensioni vicine sono una sola (3 di partenza). */
import { S, REG, LAYOUT, UI, ACT, CHG, t, esc, fnum, ok, attr, nm, ws, cached, isAdmin, idsDi, LOC, render } from "./core.js";
import { cambia } from "./edit.js";
import { barre } from "./grafici.js";

const ORA = 36e5, G = 864e5;
const oggi0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** inizio della cronologia: le 0 di 6 giorni fa (oggi più i 6 giorni prima = «ultimi 7 giorni», come le ore della Caldaia) */
export const inizioSett = () => { const d = new Date(oggi0()); d.setDate(d.getDate() - 6); return d.getTime(); };

/* ---------- che cosa fa il termostato in una riga della cronologia ---------- */
export const SCALDA = ["heating", "preheating"];
/** "h" scalda, "c" raffresca, "d" sbrina, "o" niente. Senza hvac_action: stima dalla temperatura della stanza rispetto a quella voluta */
export function tipoRiga(st, a) {
  if (!a) return "o";
  const act = a.hvac_action;
  if (act != null) return SCALDA.includes(act) ? "h" : act === "cooling" ? "c" : act === "defrosting" ? "d" : "o";
  const cur = a.current_temperature, tg = a.temperature;
  if (cur == null || tg == null) return "o";
  if (["heat", "auto"].includes(st) && +cur < +tg) return "h";
  if (st === "cool" && +cur > +tg) return "c";
  return "o";
}
/** il termostato scalda (o raffresca) adesso? */
const adesso = (id, k) => ok(id) && tipoRiga(S[id].state, S[id].attributes) === k;
/** sa scaldare? (ha la modalità caldo, automatica o caldo/freddo) */
export const scaldante = id => (attr(id, "hvac_modes") || []).some(m => ["heat", "heat_cool", "auto"].includes(m));

/* ---------- la cronologia: una richiesta per tutti i termostati che scaldano, da 7 giorni fa, 10 minuti in cache ---------- */
const tuttiTermo = () => idsDi("climate").filter(id => S[id] && !REG[id]?.hidden && scaldante(id));
/** cronologia grezza di Home Assistant; undefined mentre carica, null se la richiesta non va */
export function storia(altri = []) {
  const L = [...new Set([...tuttiTermo(), ...altri])].filter(id => S[id]).sort();
  if (!L.length) return {};
  return cached("akH:" + L.join(",") + ":" + oggi0(), 10 * 60e3, () => ws({ type: "history/history_during_period", start_time: new Date(inizioSett()).toISOString(), entity_ids: L,
    minimal_response: false, no_attributes: false, significant_changes_only: false }).catch(() => null));
}
/** punti di un termostato: [istante (ms), "h" | "c" | "d" | "o", con hvac_action?] */
function punti(righe) {
  let att = null; const P = [];
  for (const x of righe || []) { const ts = (x.lu ?? x.lc) * 1000; if (!ts) continue; if (x.a) att = x.a; P.push([ts, tipoRiga(x.s, att), att?.hvac_action != null]); }
  return P;
}
/** intervalli [inizio, fine] in cui fa «k»; con ponte, lo sbrinamento dentro un'accensione non la interrompe */
function intervalli(P, id, k, ponte = false) {
  const I = []; let ini = null;
  for (const [ts, x] of P) {
    const on = x === k || (ponte && x === "d" && ini != null);
    if (on && ini == null) ini = ts; else if (!on && ini != null) { I.push([ini, ts]); ini = null; }
  }
  if (ini != null) I.push([ini, adesso(id, k) || (ponte && adesso(id, "d")) ? Date.now() : Math.max(ini, Date.parse(S[id]?.last_updated) || Date.now())]);
  return I;
}
/** intervalli in cui scalda, termostato per termostato (per le ore della Caldaia: stessi conti di prima della 0.8.37) */
export function intervalliCaldo(r, L) { const out = {}; for (const id of L) out[id] = intervalli(punti(r?.[id]), id, "h"); return out; }
/** unione di intervalli che si toccano o si sovrappongono */
export function unisci(I, gap = 0) {
  const U = []; for (const [a, b] of [...I].sort((x, y) => x[0] - y[0])) { const l = U[U.length - 1]; if (l && a - l[1] <= gap) l[1] = Math.max(l[1], b); else U.push([a, b]); }
  return U;
}
const sovrapp = (I, x, y) => I.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

/* ---------- scelte ---------- */
const minUnisci = () => { const v = LAYOUT.climaAccUnisci; return v != null && v !== "" && +v >= 0 ? +v : 3; };
const modo24 = () => LAYOUT.climaAccModo === "24h";
const sotto = id => LAYOUT.climaAcc?.[id] !== false;

/** tutto quello che serve di un termostato: undefined (carico), { err }, { vuoto }, oppure i conti */
export function analisi(id) {
  const r = storia([id]);
  if (r === undefined) return undefined;
  if (r === null) return { err: true };
  const P = punti(r[id]);
  if (!P.length) return { vuoto: true };
  const gap = minUnisci() * 60e3;
  const caldo = intervalli(P, id, "h"), freddo = intervalli(P, id, "c");
  return { da: P[0][0], stimato: !P.some(p => p[2]), caldo, freddo, acc: unisci(intervalli(P, id, "h", true), gap), accF: unisci(freddo, gap) };
}
/** numeri di un periodo [x, y): volte (accensioni iniziate lì), ore, più lunga */
function conti(A, x, y, f = false) {
  const acc = (f ? A.accF : A.acc).filter(([a]) => a >= x && a < y);
  return { n: acc.length, h: sovrapp(f ? A.freddo : A.caldo, x, y) / ORA, lunga: acc.reduce((m, q) => q[1] - q[0] > (m ? m[1] - m[0] : 0) ? q : m, null) };
}

/* ---------- parole ---------- */
export const durata = h => { if (h == null) return "—"; const m = Math.round(h * 60); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""); };
const volte = n => n === 1 ? t("1 volta", "once") : t(`${n} volte`, `${n} times`);
const hh = ms => new Date(ms).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
const giornoNome = ms => ms >= oggi0() ? t("oggi", "today") : new Date(ms).toLocaleDateString(LOC, { weekday: "long" });
/** riassunto in parole: oggi, ieri, settimana (o «da quando ci sono i dati») */
function riassunto(id, A) {
  const o = oggi0(), ie = new Date(o); ie.setDate(ie.getDate() - 1); const w = inizioSett(), n = Date.now();
  const da = Math.max(w, A.da), parz = A.da > w + ORA;
  const riga = f => {
    const O = conti(A, o, n, f), I = conti(A, ie.getTime(), o, f), W = conti(A, w, n, f);
    if (f && !W.n && W.h < 1 / 60) return "";
    /* chi raffresca soltanto (split d'estate) non ha bisogno della riga «non si è mai acceso» */
    if (!f && !W.n && W.h < 1 / 60 && (A.accF.length || A.freddo.length)) return "";
    const verbo = f ? t("raffrescato", "cooled") : t("acceso", "on");
    const primo = O.n || O.h >= 1 / 60 ? `${f ? "❄️" : "🔥"} ${t("Oggi", "Today")} ${verbo} <b>${volte(O.n)}</b>, ${t("per", "for")} <b>${durata(O.h)}</b>`
      : f ? `❄️ ${t("Oggi non ha raffrescato", "No cooling today")}`
      : S[id]?.state === "off" && Date.parse(S[id].last_changed) < o ? `⏻ ${t("Spento tutto il giorno", "Off all day")}` : `💤 ${t("Oggi non si è mai acceso", "Not on at all today")}`;
    const ieri = A.da <= ie.getTime() + ORA ? `${t("ieri", "yesterday")} ${volte(I.n)}, ${durata(I.h)}` : "";
    const sett = da >= o ? "" : `${parz ? t(`da ${giornoNome(da)}`, `since ${giornoNome(da)}`) : t("ultimi 7 giorni", "last 7 days")} ${volte(W.n)}, ${durata(W.h)}`;
    return [primo, ieri, sett].filter(Boolean).join(" · ");
  };
  const L = [riga(false), riga(true)].filter(Boolean);
  return L.join("<br>") + (A.stimato ? ` <small class="muted">(${t("stimato", "estimated")})</small>` : "") + (parz ? `<br><small class="muted">${t(`Da quando ci sono i dati (${giornoNome(da)})`, `Since the data starts (${giornoNome(da)})`)}</small>` : "");
}

/* ---------- la striscia: 24 pastiglie, una per ora ---------- */
const SEL = {};
/** le 24 ore della striscia: [inizio, fine] */
function ore() {
  const n = Date.now(), x0 = modo24() ? Math.floor(n / ORA) * ORA - 23 * ORA : oggi0();
  return Array.from({ length: 24 }, (_, i) => { const d = new Date(x0); d.setHours(d.getHours() + i); const e = new Date(d); e.setHours(e.getHours() + 1); return [d.getTime(), e.getTime()]; });
}
function striscia(id, A, { etichette = true } = {}) {
  const n = Date.now(), H = ore(), sel = SEL[id];
  const p = H.map(([x, y]) => {
    const fine = Math.min(y, n), dur = fine - x;
    if (x >= n) return { fut: true };
    if (y <= A.da) return { nd: true };
    return { h: dur > 0 ? sovrapp(A.caldo, x, fine) / dur : 0, c: dur > 0 ? sovrapp(A.freddo, x, fine) / dur : 0, ora: n >= x && n < y ? (n - x) / (y - x) : null };
  });
  const pill = (q, i) => { const [x] = H[i], hr = new Date(x).getHours();
    return `<button class="ak1h ${q.fut ? "fut" : ""} ${q.nd ? "nd" : ""} ${sel === i ? "sel" : ""}" data-act="akOra" data-id="${esc(id)}" data-i="${i}" ${q.fut ? "disabled" : ""} aria-label="${esc(hr + ":00")}">
      <i>${q.h ? `<u style="height:${Math.max(8, q.h * 100).toFixed(0)}%"></u>` : ""}${q.c ? `<s style="height:${Math.max(8, q.c * 100).toFixed(0)}%"></s>` : ""}${q.ora != null ? `<b class="ak1now" style="left:${(q.ora * 100).toFixed(1)}%"></b>` : ""}</i>${etichette ? `<small>${hr % 3 === 0 ? hr : ""}</small>` : ""}</button>`; };
  const tot = conti(A, H[0][0], n);
  const aria = t(`Accensioni ora per ora: ${volte(tot.n)}, ${durata(tot.h)}`, `On hour by hour: ${volte(tot.n)}, ${durata(tot.h)}`);
  return `<div class="ak1g" role="group" aria-label="${esc(aria)}">${p.map(pill).join("")}</div>`;
}
/** la riga sotto la striscia quando si tocca un'ora: «14–15: acceso 35 min, 2 volte» */
function dettaglio(id, A) {
  const i = SEL[id]; if (i == null) return "";
  const [x, y] = ore()[i], n = Date.now(), c = conti(A, x, Math.min(y, n)), f = conti(A, x, Math.min(y, n), true);
  const h0 = new Date(x).getHours(), h1 = new Date(y).getHours();
  const parti = [c.h >= 1 / 60 || c.n ? `🔥 ${t("acceso", "on")} ${durata(c.h)}${c.n ? ", " + volte(c.n) : ""}` : "", f.h >= 1 / 60 ? `❄️ ${t("raffrescato", "cooling")} ${durata(f.h)}` : ""].filter(Boolean);
  return `<div class="ak1d"><b>${h0}–${h1}</b>: ${y <= A.da ? t("nessun dato", "no data") : parti.join(" · ") || t("spento", "off")}</div>`;
}
const caricando = () => `<div class="ak1 ak1x small muted">📊 ${t("Carico le accensioni…", "Loading heating cycles…")}</div>`;
const senzaDati = A => A.err ? "" : `<div class="ak1 ak1x small muted">📊 ${t("Home Assistant non ha la cronologia di questo termostato.", "Home Assistant has no history for this thermostat.")}</div>`;

/** sotto il termostato nella pagina Clima (climateCard in core.js, VISTE.climaStoria) */
export function sottoTermostato(id) {
  if (UI.page !== "clima" || !S[id] || !scaldante(id) || !sotto(id)) return "";
  const A = analisi(id);
  if (A === undefined) return caricando();
  if (A.err || A.vuoto) return senzaDati(A);
  return `<div class="ak1">${striscia(id, A)}${dettaglio(id, A)}<div class="ak1t">${riassunto(id, A)}</div></div>`;
}
/** nella scheda grande del termostato (clima.js, extra): striscia, riassunto, 7 giorni a barre, la più lunga e la media */
export function grande(id) {
  if (!S[id] || !scaldante(id) || !sotto(id)) return "";
  const A = analisi(id);
  if (A === undefined) return `<div class="fl1">📊 ${t("Accensioni", "Heating cycles")}</div>${caricando()}`;
  if (A.err || A.vuoto) return `<div class="fl1">📊 ${t("Accensioni", "Heating cycles")}</div>${senzaDati(A)}`;
  const w = inizioSett(), n = Date.now(), o = oggi0(), O = conti(A, o, n), W = conti(A, Math.max(w, A.da), n);
  const giorni = Array.from({ length: 7 }, (_, i) => { const d = new Date(w); d.setDate(d.getDate() + i); const e = new Date(d); e.setDate(e.getDate() + 1); return [d.getTime(), e.getTime()]; });
  const raff = A.freddo.length > 0;
  const serie = [{ nome: t("Riscaldamento", "Heating"), colore: "#ff9f0a", valori: giorni.map(([x, y]) => ({ x, v: Math.round(conti(A, x, Math.min(y, n)).h * 100) / 100 })) },
    ...(raff ? [{ nome: t("Raffrescamento", "Cooling"), colore: "#64d2ff", valori: giorni.map(([x, y]) => ({ x, v: Math.round(conti(A, x, Math.min(y, n), true).h * 100) / 100 })) }] : [])];
  const extra = [O.lunga ? `${t("La più lunga di oggi", "Longest today")}: <b>${durata((O.lunga[1] - O.lunga[0]) / ORA)}</b> (${hh(O.lunga[0])}–${hh(O.lunga[1])})` : "",
    W.n ? `${t("in media", "on average")} <b>${durata(W.h / W.n)}</b> ${t("per accensione", "per cycle")}` : ""].filter(Boolean).join(" · ");
  return `<div class="fl1">📊 ${t("Accensioni", "Heating cycles")}</div><div class="ak1 ak1big">${striscia(id, A)}${dettaglio(id, A)}<div class="ak1t">${riassunto(id, A)}${extra ? "<br>" + extra : ""}</div>
    <div class="ak1b">${barre(serie, { u: "h", periodo: "day", tocca: "akG:" + id })}</div></div>`;
}

/* ---------- la scheda della pagina Clima: una striscia per termostato, una sotto l'altra ---------- */
/** L = termostati della pagina; caldaia = { L: termostati che accendono la caldaia, nome } per la riga «La caldaia è partita» */
export function schedaPagina(L, caldaia) {
  const T = L.filter(id => S[id] && scaldante(id));
  if (!T.length) return "";
  const r = storia(T);
  if (r === undefined) return `<div class="small muted">${t("Carico…", "Loading…")}</div>`;
  const AA = T.map(id => [id, analisi(id)]).filter(([, A]) => A && !A.err && !A.vuoto);
  if (!AA.length) return "";
  const riga = (id, nome, A, cls = "") => { const c = conti(A, ore()[0][0], Date.now());
    return `<div class="ak1r ${cls}"><span class="ak1n" title="${esc(nome)}">${esc(nome)}</span><div>${striscia(id, A, { etichette: false })}${dettaglio(id, A)}</div><span class="ak1c">${c.n ? `${c.n}× · ` : ""}${durata(c.h)}</span></div>`; };
  let un = "";
  const C = (caldaia?.L || []).filter(id => AA.some(([x]) => x === id));
  if (C.length > 1) {
    /* la caldaia parte se almeno un termostato chiede calore: lo stesso conto delle ore della Caldaia */
    const P = C.map(id => AA.find(([x]) => x === id)[1]), gap = minUnisci() * 60e3;
    const A = { da: Math.min(...P.map(a => a.da)), caldo: unisci(P.flatMap(a => a.caldo)), freddo: [], acc: unisci(P.flatMap(a => a.acc), gap), accF: [] };
    un = riga("_caldaia", caldaia.nome, A, "ak1u");
  }
  const scala = `<div class="ak1r ak1sc"><span></span><div class="ak1g">${ore().map(([x]) => `<small>${new Date(x).getHours() % 3 === 0 ? new Date(x).getHours() : ""}</small>`).join("")}</div><span></span></div>`;
  return `<div class="ak1p">${AA.map(([id, A]) => riga(id, nm(id), A)).join("")}${un}${scala}</div>
    <p class="small muted" style="margin:8px 0 0;line-height:1.45">${modo24() ? t("Ultime 24 ore", "Last 24 hours") : t("Oggi dalle 0", "Today from midnight")}: ${t("più è pieno, più è stato acceso in quell'ora (🔥 arancione scalda, ❄️ azzurro raffresca). Tocca un'ora per i dettagli.", "the fuller, the longer it was on in that hour (🔥 orange heats, ❄️ blue cools). Tap an hour for details.")}</p>`;
}

/* ---------- ✏️ ---------- */
/** nella ✏️ del termostato (clima.js, VISTE.climaPot): sì/no sotto il termostato */
export function sceltaTermostato(id) {
  if (!scaldante(id)) return "";
  return `<label class="li" style="margin-top:12px"><input type="checkbox" data-chg="akOn" data-id="${esc(id)}" ${sotto(id) ? "checked" : ""}><div class="tx"><b>📊 ${t("Accensioni sotto il termostato", "Heating cycles under the thermostat")}</b><span>${t("Nella pagina Clima: una striscia con le ore in cui ha scaldato e quante volte si è acceso oggi, ieri e in settimana.", "On the Climate page: a strip with the hours it heated and how many times it came on today, yesterday and this week.")}</span></div></label>`;
}
/** nella ✏️ della pagina Clima (amministratore): oggi o ultime 24 ore, minuti per unire le accensioni vicine */
export function sceltePagina() {
  if (!isAdmin()) return "";
  return `<div class="fl1">📊 ${t("Accensioni del riscaldamento", "Heating cycles")}</div>
    <div class="seg">${[["oggi", t("Oggi (dalle 0)", "Today (from 0:00)")], ["24h", t("Ultime 24 ore", "Last 24 hours")]].map(([k, n]) => `<button class="${(modo24() ? "24h" : "oggi") === k ? "act" : ""}" data-act="akModo" data-v="${k}" aria-pressed="${(modo24() ? "24h" : "oggi") === k}">${n}</button>`).join("")}</div>
    <label class="fld1" style="max-width:320px"><span>${t("Unisci le accensioni a meno di … minuti", "Merge cycles less than … minutes apart")}</span><input type="number" min="0" max="60" step="1" inputmode="numeric" data-chg="akUnisci" value="${esc(String(LAYOUT.climaAccUnisci ?? ""))}" placeholder="3">
      <small>${t("Alcuni termostati staccano e riattaccano per pochi secondi: così una pausa breve non conta come una nuova accensione. 0 = conta tutto.", "Some thermostats drop out and back in for a few seconds: this way a short pause doesn't count as a new cycle. 0 = count everything.")}</small></label>`;
}
Object.assign(ACT, {
  akOra: el => { const id = el.dataset.id, i = +el.dataset.i; SEL[id] = SEL[id] === i ? null : i; render(); },
  akModo: el => cambia(l => { if (el.dataset.v === "24h") l.climaAccModo = "24h"; else delete l.climaAccModo; }, "📊 " + (el.dataset.v === "24h" ? t("Ultime 24 ore", "Last 24 hours") : t("Oggi dalle 0", "Today from midnight"))),
});
CHG.akOn = el => { const id = el.dataset.id, on = el.checked; cambia(l => { const C = l.climaAcc = { ...(l.climaAcc || {}) }; if (on) delete C[id]; else C[id] = false; if (!Object.keys(C).length) delete l.climaAcc; }); };
CHG.akUnisci = el => { const v = el.value.trim(); cambia(l => { if (v === "" || isNaN(+v) || +v < 0) delete l.climaAccUnisci; else l.climaAccUnisci = Math.min(60, Math.round(+v)); },
  "📊 " + (v === "" ? t("Unione di partenza (3 min)", "Default merge (3 min)") : t(`Unisco sotto ${Math.round(+v)} min`, `Merging under ${Math.round(+v)} min`))); };
