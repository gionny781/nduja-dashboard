/* 🪟 Ricambio d'aria guidato (0.8.55): quale finestra aprire e per quanto, il conto da quando si apre, l'avviso per chiudere, il controllo dopo
   15 e 30 minuti. Il motore è in Home Assistant (ricambio.py) e lavora anche a plancia chiusa; qui ci sono la scheda in cima alla pagina Aria,
   le scelte (⚙️, amministratori) e la «mappa»: quali finestre, sensori e climatizzatori ha ogni stanza, come li vede la plancia. La mappa la
   scrivo in LAYOUT.ricambio insieme alle scelte e la tengo aggiornata da solo (allinea), perché Home Assistant da solo non sa quale sensore
   hai scelto per una stanza o quali stanze sono di fuori. Spento di base: senza «on» la pagina Aria resta com'era.
   LAYOUT.ricambio = le scelte descritte in cima a ricambio.py, più quelle che servono solo a fare la mappa:
     fin: { stanza: [finestre scelte a mano] }, senza: { stanza: true|false } (stanza senza finestra: ricambio passante),
     fuoriDa: "meteo" | "sens" (senza scelta: la stazione di casa se c'è, altrimenti il meteo), fuoriT, fuoriH: sensori scelti. */
import { S, REG, AREAS, FLOORS, ACT, CHG, LAYOUT, UI, VISTE, HOOKS, ESEMPIO, LOC, t, esc, nm, ok, attr, unit, fnum, ents, allEnts, areaOf, areasSorted, deviceClass, openings, stanzaDalNome,
  isAdmin, ws, cached, uncache, toast, openSheet, render, pronto, weatherEnt, hhmm, myHA, OPENING } from "./core.js";
import { cambia, scegli, isTemp, isHum } from "./edit.js";
import { casa } from "./casa.js";
import { funzione, rigaFunzione } from "./integrazioni.js";
import { sensorePioggia } from "./pages/sicurezza.js";
import { sensore as sensMeteo } from "./pages/meteo.js";
import { fontiRicambio } from "./pages/aria.js";

const SEZ = "ricambio", K = "rc:stato", MIN = 60;
const C = () => LAYOUT.ricambio || {};
const on = () => C().on === true;
const DEF = { giorno: 3, max: 20, calo: 3, pausa: 3, prom: 10, eta: 120, mite: 20 }, LIM = { giorno: [1, 12], max: [5, 120], calo: [.5, 10], pausa: [.5, 24], prom: [0, 120], eta: [15, 1440], mite: [5, 40] };
const num = k => { const v = +C()[k]; return C()[k] == null || isNaN(v) ? DEF[k] : Math.min(LIM[k][1], Math.max(LIM[k][0], v)); };
const minuti = n => n === 1 ? t("1 minuto", "1 minute") : t(`${n} minuti`, `${n} minutes`);
const nomeStanza = a => AREAS[a]?.name || C().mappa?.stanze?.[a]?.n || a;

/* ================= la mappa della casa ================= */
const CORRIDOIO = /corrid|disimpegn|ingress|andito|atrio|hallway|corridor|landing|pianerott|\bhall\b|entryway|foyer/i;
const PORTAFIN = /porta.?finestr|french|balcon|terrazz|patio/i;
const stanzaDi = id => areaOf(id) || stanzaDalNome(id);
/** i sensori di apertura di una stanza (finestre e porte) */
const contatti = a => openings().filter(id => stanzaDi(id) === a && deviceClass(id) !== "garage_door").sort();
/** le finestre di una stanza: scelte a mano, altrimenti i sensori di tipo finestra (e le portefinestre riconosciute dal nome) */
function finestre(a, c = C()) {
  const sc = c.fin?.[a]; if (Array.isArray(sc)) return sc.filter(id => S[id] || REG[id]);
  return contatti(a).filter(id => ["window", "opening"].includes(deviceClass(id)) || PORTAFIN.test(nm(id) + " " + id));
}
/** la stanza non ha finestre (ricambio passante)? La scelta, altrimenti dal nome (corridoio, ingresso, disimpegno…) */
const senzaFinestra = (a, c = C()) => typeof c.senza?.[a] === "boolean" ? c.senza[a] : CORRIDOIO.test(nomeStanza(a) + " " + a);
/** i due sensori di fuori: { t, h } oppure null = il meteo */
function fuoriSens(c = C()) {
  if (c.fuoriDa === "meteo") return null;
  const a = c.fuoriDa === "sens" ? { t: c.fuoriT, h: c.fuoriH } : { t: sensMeteo("temp"), h: sensMeteo("hum") };
  return a.t && a.h && S[a.t] && S[a.h] ? a : null;
}
/** tutte le stanze di casa con quello che hanno: [{ a, n, p, fin, senza, t, h, co2, pm, mf, mf10, cl }] */
function stanze(c = C()) {
  return fontiRicambio().stanze.map(f => { const fin = finestre(f.a, c);
    return { ...f, n: nomeStanza(f.a), p: AREAS[f.a]?.floor || null, fin, senza: !fin.length && senzaFinestra(f.a, c), cl: ents("climate", id => areaOf(id) === f.a).sort() }; });
}
/** si può guardare? con una finestra serve un sensore dell'aria; senza finestra basta la coppia (guardo le stanze delle due finestre) */
const usabile = s => s.fin.length ? !!(s.h || s.co2 || s.pm) : s.senza;
/** la mappa per Home Assistant */
function mappa(c = C()) {
  const st = {}, f = fuoriSens(c), w = weatherEnt();
  for (const s of stanze(c)) if (usabile(s) || s.fin.length) { const { a, senza, ...x } = s; for (const k of Object.keys(x)) if (x[k] == null || (Array.isArray(x[k]) && !x[k].length && k !== "fin")) delete x[k]; st[a] = x; }
  return { stanze: st, fuori: { ...(f ? { t: [f.t, null], h: [f.h, null] } : {}), ...(fontiRicambio().pmFuori ? { pm: fontiRicambio().pmFuori } : {}), ...(w ? { meteo: w } : {}),
    pioggia: allEnts("binary_sensor", sensorePioggia).sort() } };
}
const uguale = (a, b) => JSON.stringify(ordinato(a)) === JSON.stringify(ordinato(b));
const ordinato = x => Array.isArray(x) ? x.map(ordinato) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordinato(x[k])])) : x;
/** salva una scelta (e con lei la mappa aggiornata) */
const rcCambia = (fn, msg) => cambia(l => { const c = JSON.parse(JSON.stringify(l.ricambio || {})); fn(c);
  for (const k of ["fin", "senza", "coppie", "tg"]) if (c[k] && !Object.keys(c[k]).length) delete c[k];
  if (c.on) c.mappa = mappa(c); l.ricambio = c; }, msg).then(r => { uncache(K); render(); return r; });
/* 🔄 la mappa segue la casa: un sensore nuovo, una stanza che cambia nome, una finestra tolta. Al massimo ogni 10 minuti, solo un amministratore
   e solo se i sensori di prima rispondono (a metà di un riavvio la casa sembra vuota e scriverei una mappa sbagliata) */
let provato = Date.now() - 9 * 6e4, scrivo = false;
const entita = m => Object.values(m?.stanze || {}).flatMap(s => [s.t?.[0], s.h?.[0], s.co2, s.pm, ...(s.fin || []), ...(s.cl || [])]).filter(Boolean);
HOOKS.push(() => {
  if (!on() || !isAdmin() || ESEMPIO || scrivo || !pronto() || Date.now() - provato < 10 * 6e4) return;
  provato = Date.now();
  if (entita(C().mappa).some(id => REG[id] && !ok(id))) return;
  const m = mappa(); if (uguale(m, C().mappa)) return;
  scrivo = true; cambia(l => { if (l.ricambio) l.ricambio = { ...l.ricambio, mappa: m }; }).catch(() => {}).finally(() => { scrivo = false; });
});

/* ================= stato dal motore ================= */
let revVista = null;
/** { on, perche, fuori, stanze, n, max, persone?, telegram? } | { manca: true } (da riavviare) | { errore } | undefined (sto guardando) */
function stato() {
  const r = casa(SEZ)?.rev; if (r !== revVista) { revVista = r; uncache(K); }   // il motore ha scritto qualcosa di nuovo
  return cached(K, 45e3, async () => { try { return await ws({ type: "nduja_dashboard/ricambio_stato" }); } catch (e) { return e?.code === "unknown_command" ? { manca: true } : { errore: e?.message || e?.code || "?" }; } });
}
const dati = () => { const c = casa(SEZ); return c?.stato === "ok" ? c.dati || {} : {}; };
const RIAVVIA = () => t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia) per finire l'aggiornamento 0.8.55.", "Restart Home Assistant (Settings → System → ⏻ → Restart) to finish the 0.8.55 update.");
const fa = q => Math.max(0, Math.floor((Date.now() / 1000 - q) / MIN));

/* ---------- numeri ---------- */
const ps = T => 6.112 * Math.exp(17.62 * T / (243.12 + T));
/** umidità assoluta in g/m³ (come ricambio.py) */
export const assoluta = (T, U) => T == null || U == null || !(U > 0 && U <= 100) ? null : 216.7 * (U / 100 * ps(T)) / (273.15 + T);
const gradiF = () => /F/.test(attr(weatherEnt(), "temperature_unit") || "");
const T_ = v => fnum(gradiF() ? v * 9 / 5 + 32 : v, 1) + "°";
const leggi = s => { if (!s) return null; const [id, a] = Array.isArray(s) ? s : [s, null]; if (!ok(id)) return null; const v = a ? attr(id, a) : S[id].state; return v == null || isNaN(+v) ? null : +v; };
/** i valori di una stanza adesso, con le fonti della mappa: { t (°C), h, ah, co2, pm } */
function adesso(a) {
  const s = C().mappa?.stanze?.[a] || {}; let T = leggi(s.t);
  if (T != null && /F/.test(s.t[1] ? attr(s.t[0], "temperature_unit") || "" : unit(s.t[0]))) T = (T - 32) * 5 / 9;
  const h = leggi(s.h); return { t: T, h, ah: assoluta(T ?? 20, h), co2: leggi(s.co2), pm: leggi(s.pm) };
}
const MISURE = () => [["h", "💧", t("Umidità", "Humidity"), v => Math.round(v) + "%", -1], ["ah", "🫧", t("Vapore nell'aria", "Water in the air"), v => fnum(v, 1) + " g/m³", -1], ["co2", "🫁", "CO₂", v => Math.round(v) + " ppm", -1],
  ["pm", "🌫️", "PM2.5", v => Math.round(v) + " µg/m³", -1], ["t", "🌡️", t("Temperatura", "Temperature"), T_, 0]];
/** tabella prima → adesso (o dopo), con fuori a fianco */
function tabella(prima, dopo, fuori, titoli) {
  const R = MISURE().filter(([k]) => prima?.[k] != null || dopo?.[k] != null);
  if (!R.length) return "";
  const cF = fuori && R.some(([k]) => fuori[k] != null);
  return `<div class="wi1t ${cF ? "" : "no"}" role="table"><div class="h" role="row"><span></span><span>${titoli[0]}</span><span>${titoli[1]}</span>${cF ? `<span>${t("Fuori", "Outside")}</span>` : ""}</div>
    ${R.map(([k, ic, n, f, verso]) => { const p = prima?.[k], d = dopo?.[k], giu = verso && p != null && d != null && f(p) !== f(d) ? (d < p ? "giu" : "su") : "";
      return `<div role="row"><span>${ic} ${n}</span><b>${p == null ? "—" : f(p)}</b><b class="${giu}">${d == null ? "—" : f(d)}</b>${cF ? `<em>${fuori[k] == null ? "—" : f(fuori[k])}</em>` : ""}</div>`; }).join("")}</div>`;
}

/* ---------- disegno: una finestra che si apre, con l'aria che passa (SVG e CSS, tutto nostro) ---------- */
function disegno(aperta, due = false) {
  const una = (x, v) => `<g transform="translate(${x} 0)" class="${v ? "v" : ""}"><rect class="te" x="6" y="8" width="52" height="66" rx="4"/><rect class="ci" x="11" y="13" width="42" height="56" rx="2"/>
    <circle class="so" cx="42" cy="26" r="5"/><path class="co" d="M11 60c8-9 15-10 22-3 6-6 13-5 20 2v8a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2z"/>
    ${aperta ? `<path class="an" d="M11 13 30 20v56L11 69z"/><path class="ma" d="M27 44v7"/>` : `<path class="an ch" d="M11 13h42v56H11z"/><path class="st" d="M32 13v56"/><path class="ma" d="M29 38v7"/>`}</g>`;
  const aria = aperta ? `<g class="ar"><path d="M${due ? 62 : 34} 30c14-8 22 8 ${due ? 30 : 44} 0"/><path d="M${due ? 62 : 34} 44c14-8 22 8 ${due ? 30 : 48} 0"/><path d="M${due ? 62 : 34} 58c14-8 22 8 ${due ? 30 : 40} 0"/></g>` : "";
  return `<svg class="wi1d" viewBox="0 0 ${due ? 154 : 92} 82" aria-hidden="true">${una(0)}${due ? una(90, 1) : ""}${aria}</svg>`;
}

/* ---------- parole ---------- */
const nomeFin = id => S[id] ? nm(id) : id;
const elenco = L => L.map(w => `«${esc(nomeFin(w))}»`).join(t(" e ", " and "));
const MOTIVO = m => ({ h: t(`umidità ${m.v}%`, `humidity ${m.v}%`), mf: t(`rischio muffa ${m.v}%`, `mould risk ${m.v}%`), co2: `CO₂ ${m.v} ppm`, pm: `PM2.5 ${m.v} µg/m³` })[m.k] || "";
const GENERALE = () => ({ orario: t(`Le proposte arrivano dalle ${C().da || "08:00"} alle ${C().a || "21:00"}.`, `Suggestions come from ${C().da || "08:00"} to ${C().a || "21:00"}.`),
  piove: t("Sta piovendo: niente proposte finché non smette.", "It's raining: no suggestions until it stops."), casa: t("Non c'è nessuno in casa: niente proposte.", "Nobody is home: no suggestions."),
  massimo: t("Per oggi le proposte sono finite (le scegli in ⚙️).", "No more suggestions for today (you choose how many in ⚙️)."), polveri: t("Fuori ci sono molte polveri sottili: meglio tenere chiuso.", "There's a lot of fine dust outside: better keep closed."),
  stanze: t("Nessuna stanza da guardare: apri ⚙️ e scegli finestre e sensori.", "No rooms to watch: open ⚙️ and choose windows and sensors.") });
const PERCHE = () => ({ bene: ["ok", t("l'aria va bene", "the air is fine")], fuori: ["no", t("umida, ma fuori l'aria ha più vapore: aprire non serve", "damp, but the air outside holds more water: opening won't help")],
  fuori_ignoto: ["no", t("umida, ma non so com'è l'aria fuori", "damp, but I don't know the air outside")], fermo: ["no", t("il sensore non manda valori nuovi: aspetto", "the sensor isn't sending new readings: waiting")],
  senza: ["no", t("nessun valore dai sensori", "no readings from the sensors")], aperta: ["ok", t("finestra aperta", "window open")], pausa: ["ok", t("già fatta o proposta da poco", "done or suggested recently")],
  clima: ["ok", t("il clima sta già asciugando l'aria", "the air conditioner is already drying the air")], coppia: ["no", t("servono due stanze con la finestra sullo stesso piano", "it needs two rooms with a window on the same floor")],
  finestra: ["no", t("il sensore della finestra non risponde", "the window sensor isn't responding")] });
const CHIUDI = () => ({ cambiata: t("l'aria è cambiata", "the air has changed"), stima: t("è passato il tempo stimato", "the estimated time is up"), massimo: t("è il tempo massimo scelto", "it's the maximum time chosen"),
  freddo: t("la stanza si raffredda troppo", "the room is getting too cold"), piove: t("ha cominciato a piovere", "it has started to rain") });
const quando = q => { const d = new Date(q * 1000), oggi = new Date().toDateString() === d.toDateString(); return (oggi ? t("oggi alle ", "today at ") : d.toLocaleDateString(LOC, { weekday: "long" }) + t(" alle ", " at ")) + hhmm(d); };

/* ================= la scheda nella pagina Aria ================= */
function inCorso(s) {
  const n = fa(s.apertura), due = s.tipo === "passante", manca = due && !s.doppia, conto = fa(s.inizio), pc = Math.min(100, Math.round(conto / Math.max(1, s.min) * 100)), ch = s.chiudi;
  const chiuse = s.fin.filter(w => !s.aperte.includes(w)), L = (s.mis || []).filter(z => s.prima?.[z]).slice(0, 2);
  const frase = ch ? `<b class="wi1ok">${s.aperte.length > 1 ? t("Chiudi le finestre", "Close the windows") : t("Chiudi la finestra", "Close the window")}</b><span>${esc(CHIUDI()[ch.perche] || "")}</span>`
    : manca ? `<b>${t("Apri anche ", "Also open ")}${elenco(chiuse.slice(0, 2))}</b><span>${t("Il conto parte quando sono aperte tutte e due. Lascia aperte le porte interne.", "The count starts when both are open. Leave the inside doors open.")}</span>`
    : `<b>${s.aperte.length > 1 ? t("aperte da ", "open for ") : t("aperta da ", "open for ")}${minuti(n)}</b><span>${conto < s.min ? t(`servono circa ${minuti(s.min)}: ti avviso io`, `it takes about ${minuti(s.min)}: I'll tell you`) : t("aspetto che l'aria cambi ancora un po'", "waiting for the air to change a bit more")}</span>`;
  return `<div class="wi1c ${ch ? "ch" : ""}">${disegno(true, due)}<div class="wi1x"><div class="wi1n">${esc(nomeStanza(s.stanza))}${due ? ` <small>${t("ricambio passante", "cross airing")}</small>` : ""}</div>
      <div class="wi1f">${frase}</div>${manca || ch ? "" : `<div class="wi1b" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pc}"><i style="width:${pc}%"></i></div>`}
      <small class="wi1w">🪟 ${s.aperte.map(w => esc(nomeFin(w))).join(" · ")}${ch ? " · " + t("aperta da ", "open for ") + minuti(n) : ""}</small></div>
    <div class="wi1v">${L.map(z => (L.length > 1 ? `<div class="fl1">${esc(nomeStanza(z))}</div>` : "") + tabella(s.prima[z], adesso(z), s.fuori, [t("Prima", "Before"), t("Adesso", "Now")])).join("")}</div>
    <button class="btn sm ghost wi1l" data-act="rcLascia" data-id="${esc(s.id)}">✕ ${t("Non seguirla", "Stop watching")}</button></div>`;
}
function proposta(p) {
  const due = p.tipo === "passante";
  return `<div class="wi1c pr">${disegno(false, due)}<div class="wi1x"><div class="wi1n">${esc(nomeStanza(p.stanza))} <small>${p.motivi.map(MOTIVO).map(esc).join(" · ")}</small></div>
    <div class="wi1f"><b>${t("Apri ", "Open ")}${p.fin.slice(0, 3).map(w => `«${esc(nomeFin(w))}»`).join(due ? t(" e ", " and ") : " / ")}</b><span>${t(`per circa ${minuti(p.min)}`, `for about ${minuti(p.min)}`)}${due ? t(", con le porte interne aperte", ", with the inside doors open") : ""}. ${t("Il conto parte da solo quando apri.", "The count starts by itself when you open.")}</span></div></div>
    <button class="btn sm ghost wi1l" data-act="rcIgnora" data-id="${esc(p.id)}">${t("Non adesso", "Not now")}</button></div>`;
}
const GIUD = () => ({ meglio: ["✅", t("aria cambiata", "air changed")], poco: ["➖", t("è cambiato poco", "little change")], fermo: ["❔", t("il sensore non ha mandato valori nuovi", "the sensor sent no new readings")], riaperta: ["🪟", t("riaperta prima del controllo", "opened again before the check")] });
function esito(x) {
  const c = x.c30 || x.c15, z = (x.mis || [])[0], p = x.prima?.[z], d = c?.v?.[z], g = GIUD()[x.giudizio], K = [...new Set((x.motivi.length ? x.motivi.map(m => m.k === "mf" ? "h" : m.k) : ["h", "co2"]))];
  const tratti = c?.nuovo === false ? "" : MISURE().filter(([k]) => K.includes(k) && p?.[k] != null && d?.[k] != null).map(([k, , n, f]) => `${n} ${f(p[k])} → <strong>${f(d[k])}</strong>`).join(" · ");
  const att = x.giudizio ? "" : x.c15 ? t("ricontrollo ancora a 30 minuti dalla chiusura", "checking again 30 minutes after closing") : t("ricontrollo a 15 e 30 minuti dalla chiusura", "checking 15 and 30 minutes after closing");
  return `<div class="li wi1e"><span class="ic">${g ? g[0] : "⏳"}</span><div class="tx"><b>${esc(nomeStanza(x.stanza))}${g ? " · " + g[1] : ""}</b>
    <span>${[t("chiusa ", "closed ") + quando(x.fine), t("aperta ", "open ") + minuti(Math.max(1, Math.round((x.fine - x.apertura) / MIN))), tratti ? tratti + ` (${t("dopo ", "after ")}${minuti(Math.round((c.q - x.fine) / MIN))})` : "", att].filter(Boolean).join(" · ")}</span>
    ${x.giudizio === "poco" ? `<span>${x.tipo === "passante" ? t("Controlla che le porte interne fossero aperte.", "Check that the inside doors were open.") : t("La prossima volta spalancala o tienila aperta un po' di più.", "Next time open it wide or keep it open a bit longer.")}</span>` : ""}</div></div>`;
}
function righeStanze(st) {
  return `<div class="stack">${(st.stanze || []).map(r => { const p = PERCHE()[r.perche] || ["no", r.perche], da = !r.perche && r.motivi.length;
    return `<div class="li"><span class="ic">${da ? "🪟" : p[0] === "ok" ? "✓" : "·"}</span><div class="tx"><b>${esc(nomeStanza(r.a))}</b><span>${[r.motivi.map(MOTIVO).map(esc).join(" · "), da ? t(`da arieggiare circa ${minuti(r.min)}`, `air it for about ${minuti(r.min)}`) : p[1],
      r.tipo === "passante" && r.fin.length ? elenco(r.fin) : ""].filter(Boolean).join(" · ")}</span></div></div>`; }).join("")}</div>`;
}
function scheda() {
  if (!on()) return "";
  const st = stato(), d = dati(), corso = d.corso || [], es = Object.values(d.esiti || {}).sort((a, b) => b.fine - a.fine), adm = isAdmin();
  const testa = `<div class="ch"><h2>🪟 ${t("Ricambio d'aria", "Airing")}</h2><div class="row" style="gap:6px"><button class="btn sm" data-act="rcControlla" ${RC.lav ? "disabled" : ""}>${RC.lav ? "⏳" : "🔍"} ${t("Controlla adesso", "Check now")}</button>${adm ? `<button class="btn sm" data-act="rcCfg" aria-label="${t("Impostazioni", "Settings")} · ${t("Ricambio d'aria", "Airing")}">⚙️</button>` : ""}</div></div>`;
  const guscio = x => `<section class="card span3 wi1">${testa}${x}</section>`;
  if (st?.manca) return guscio(`<p class="small">⚠️ ${RIAVVIA()}</p>`);
  if (st?.errore) return guscio(`<p class="small">⚠️ ${esc(st.errore)}</p>`);
  const F = st?.fuori, fu = F && F.ah != null ? `<span class="wi1o">🌳 ${t("Fuori", "Outside")} ${F.t == null ? "" : T_(F.t)} · ${Math.round(F.h)}% · ${fnum(F.ah, 1)} g/m³ ${F.fonte === "meteo" ? `<small>${t("dal meteo", "from the weather")}</small>` : ""}</span>` : "";
  const niente = !corso.length && !d.proposta ? `<div class="wi1z">${disegno(false)}<div><b>${!st ? t("Guardo le stanze…", "Looking at the rooms…") : st.perche && GENERALE()[st.perche] ? GENERALE()[st.perche] : (st.stanze || []).some(r => !r.perche && r.motivi.length) ? t("Una stanza è da arieggiare: la proposta arriva tra pochi minuti.", "A room needs airing: the suggestion comes in a few minutes.") : st.stanze?.some(r => r.perche === "fuori") ? t("In casa c'è umidità, ma fuori l'aria ha ancora più vapore: per ora tieni chiuso.", "It's damp indoors, but the air outside holds even more water: keep closed for now.")
        : st.stanze?.length && st.stanze.every(r => ["fermo", "senza", "finestra", "coppia"].includes(r.perche)) ? t("Aspetto valori nuovi dai sensori.", "Waiting for new readings from the sensors.") : t("Adesso non serve aprire.", "No need to open right now.")}</b>
      <span>${t("Se apri tu una finestra, conto i minuti e ti dico quando chiudere.", "If you open a window yourself, I count the minutes and tell you when to close.")}</span></div></div>` : "";
  return guscio(`${corso.map(inCorso).join("")}${d.proposta ? proposta(d.proposta) : ""}${niente}${fu}
    ${es.length ? `<div class="fl1">${t("Ultimi ricambi", "Latest airings")}</div><div class="stack">${es.slice(0, 3).map(esito).join("")}</div>` : ""}
    ${st?.stanze?.length ? `<details class="ar1al wi1s" id="rc1stanze"><summary>${t("Stanza per stanza", "Room by room")} (${st.stanze.length})</summary><div style="margin-top:8px">${righeStanze(st)}</div></details>` : ""}`);
}
VISTE.ricambioCard = scheda;
/** per i consigli della pagina Aria: i minuti stimati dal motore e se fuori è più umido ({} se spento) */
VISTE.ricambioStanza = a => { if (!on()) return {}; const r = (stato()?.stanze || []).find(x => x.a === a); return r ? { min: r.min, fuori: r.perche === "fuori", passante: r.tipo === "passante" } : {}; };
/** la riga della scheda «Aria» della Home: solo con un ricambio in corso o una proposta */
VISTE.ricambioHome = () => { if (!on()) return ""; const d = dati(), s = (d.corso || [])[0], p = d.proposta;
  const r = (ic, b, x) => `<button class="mf1h wi1h" data-act="go" data-id="aria"><i></i><span>${ic} <b>${b}</b> ${x}</span></button>`;
  if (s) return s.chiudi ? r("🪟", s.aperte.length > 1 ? t("Chiudi le finestre", "Close the windows") : t("Chiudi la finestra", "Close the window"), "· " + esc(nomeStanza(s.stanza)) + " · " + esc(CHIUDI()[s.chiudi.perche] || ""))
    : r("🪟", esc(nomeStanza(s.stanza)), t("aperta da ", "open for ") + minuti(fa(s.apertura)));
  return p ? r("🪟", t("Cambia l'aria: ", "Air the room: ") + esc(nomeStanza(p.stanza)), "· " + t("circa ", "about ") + minuti(p.min)) : ""; };
setInterval(() => { if (on() && UI.page === "aria" && !document.hidden && (dati().corso || []).length) render(); }, 30e3);   // «aperta da 12 minuti» va avanti da solo

/* ================= ⚙️ scelte (amministratori) ================= */
const RC = { lav: "", esito: null };
const sw = (acceso, act, b, s) => `<div class="li"><div class="tx"><b>${b}</b>${s ? `<span>${s}</span>` : ""}</div><button class="sw ${acceso ? "on" : ""}" data-act="${act}" aria-pressed="${!!acceso}" aria-label="${b}"><i></i></button></div>`;
const aiuto = s => `<p class="small muted wi1a">${s}</p>`;
const campo = (k, n, u, step = 1) => `<label class="fld1"><span>${n}</span><span class="ar1in"><input type="number" inputmode="decimal" min="${LIM[k][0]}" max="${LIM[k][1]}" step="${step}" value="${num(k)}" data-chg="rcNum" data-k="${k}" aria-label="${n}"><em>${u}</em></span></label>`;
const canale = () => ["telegram", "entrambi"].includes(C().canale) ? C().canale : "app";
const persone = () => ents("person");
/** la chat Telegram da proporre a una persona: quella col suo nome, altrimenti l'unica riconosciuta */
function chatDi(p, L) { const S1 = (L || []).filter(x => x.sicuro), n = nm(p).toLowerCase().split(/\s+/)[0]; return (S1.find(x => n.length > 2 && x.nome.toLowerCase().includes(n)) || (S1.length === 1 ? S1[0] : null))?.id || ""; }
function foglioDove(st) {
  const P = persone(), sc = C().persone || [], c = canale(), info = st?.persone || {}, TG = st?.telegram || [];
  if (!P.length) return aiuto("⚠️ " + t("Servono le persone di Home Assistant (Impostazioni → Persone).", "You need Home Assistant people (Settings → People)."));
  const conApp = c !== "telegram", conTg = c !== "app";
  const riga = p => { const si = sc.includes(p), x = info[p] || { app: [], ha: [] }, tel = [...x.app.map(n => "🌶️ " + n), ...x.ha.map(n => "📱 " + n.replace(/^mobile_app_/, "").replace(/_/g, " "))], sel = C().tg?.[p] || "";
    return `<div class="wi1p ${si ? "on" : ""}"><button class="ck1 ${si ? "on" : ""}" data-act="rcPers" data-k="${esc(p)}" aria-pressed="${si}"><span class="bx"></span><span class="tx"><b>👤 ${esc(nm(p))}</b></span></button>
      ${si && conApp ? `<small>${tel.length ? esc(tel.join(" · ")) : st ? "⚠️ " + t("nessun telefono con un'app collegato a questa persona", "no phone with an app linked to this person") : "…"}</small>` : ""}
      ${si && conTg ? `<label class="fld1"><select data-chg="rcTg" data-k="${esc(p)}" aria-label="Telegram · ${esc(nm(p))}"><option value="">✈️ ${t("scegli la chat Telegram…", "choose the Telegram chat…")}</option>${TG.map(o => `<option value="${esc(o.id)}" ${o.id === sel ? "selected" : ""}>${o.sicuro ? "✈️ " : "🔔 "}${esc(o.nome)}</option>`).join("")}${sel && !TG.some(o => o.id === sel) ? `<option value="${esc(sel)}" selected>⚠️ ${esc(sel.slice(4))}</option>` : ""}</select></label>` : ""}</div>`; };
  const senzaTg = conTg && st && !TG.some(x => x.sicuro);
  return `<div class="fl1">👥 ${t("A chi", "To whom")}</div><div class="wi1g">${P.map(riga).join("")}</div>
    ${!sc.length ? aiuto("⚠️ " + t("Senza nessuno scelto le proposte si vedono solo in questa pagina.", "With nobody chosen, suggestions only show on this page.")) : ""}
    <div class="fl1">📨 ${t("Dove", "Where")}</div><div class="seg">${[["app", "📱 App"], ["telegram", "✈️ Telegram"], ["entrambi", t("Tutti e due", "Both")]].map(([k, n]) => `<button class="${c === k ? "act" : ""}" data-act="rcCanale" data-v="${k}" aria-pressed="${c === k}">${n}</button>`).join("")}</div>
    ${conApp ? aiuto(t("«App» è «Nduja Casa» se la persona ce l'ha, altrimenti l'app di Home Assistant. Se in Home → Avvisi → 📱 hai già scelto dei telefoni, uso quelli.", "«App» is «Nduja Casa» if the person has it, otherwise the Home Assistant app. If you've already chosen phones in Home → Alerts → 📱, I use those.")) : ""}
    ${senzaTg ? rigaFunzione("ricambioTelegram") || aiuto("⚠️ " + t("Non riconosco nessuna chat Telegram: se la tua ha un altro nome sceglila dall'elenco, altrimenti aggiungi l'integrazione Telegram bot.", "I don't recognise any Telegram chat: if yours has another name pick it from the list, otherwise add the Telegram bot integration.")) : ""}
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center"><button class="btn sm" data-act="rcProva" ${RC.lav || !sc.length ? "disabled" : ""}>${RC.lav === "prova" ? "⏳ " + t("Mando…", "Sending…") : "🔔 " + t("Manda una prova", "Send a test")}</button>${RC.esito ? `<span class="small">${esc(RC.esito)}</span>` : ""}</div>`;
}
function foglioStanze() {
  const no = new Set(C().no || []), L = stanze(), mf = Object.keys(FLOORS).length > 0;
  const tutteFin = L.filter(s => s.fin.length && !no.has(s.a));
  return L.map(s => { const si = !no.has(s.a), us = usabile(s), con = [...new Set([...contatti(s.a), ...s.fin])], mio = Array.isArray(C().fin?.[s.a]);
    const ha = [s.h ? t("umidità", "humidity") : "", s.t ? t("temperatura", "temperature") : "", s.co2 ? "CO₂" : "", s.pm ? "PM2.5" : ""].filter(Boolean).join(", ");
    const piano = mf && s.p && FLOORS[s.p] ? " · " + FLOORS[s.p].name : "";
    const cosa = s.fin.length ? (us ? t("guardo ", "I watch ") + ha : "⚠️ " + t("serve un sensore di umidità (o CO₂) in questa stanza", "it needs a humidity (or CO₂) sensor in this room"))
      : s.senza ? t("senza finestra: ricambio passante", "no window: cross airing") + (ha ? " · " + t("guardo ", "I watch ") + ha : " · " + t("guardo le stanze delle due finestre", "I watch the two windows' rooms"))
      : t("nessun sensore sulla finestra: non posso seguirla", "no sensor on the window: I can't follow it");
    let corpo = "";
    if (si && s.fin.length || (si && con.length)) corpo += `<div class="wi1k">${con.map(w => `<button class="${s.fin.includes(w) ? "on" : ""}" data-act="rcFin" data-a="${esc(s.a)}" data-id="${esc(w)}" aria-pressed="${s.fin.includes(w)}">${["door", "opening"].includes(deviceClass(w)) ? "🚪" : "🪟"} ${esc(nm(w))}</button>`).join("")}<button data-act="rcFinAdd" data-a="${esc(s.a)}">＋ ${t("altra finestra", "another window")}</button>${mio ? `<button data-act="rcFinAuto" data-a="${esc(s.a)}">✨ ${t("da solo", "automatic")}</button>` : ""}</div>`;
    if (si && !s.fin.length) corpo += `<div class="wi1k">${!con.length ? `<button data-act="rcFinAdd" data-a="${esc(s.a)}">＋ ${t("scegli la finestra", "choose the window")}</button>` : ""}<button class="${s.senza ? "on" : ""}" data-act="rcSenza" data-a="${esc(s.a)}" aria-pressed="${s.senza}">↔️ ${t("non ha finestre", "it has no windows")}</button></div>`;
    if (si && s.senza && !s.fin.length) {
      const V = tutteFin.filter(x => x.p === s.p), auto = [...V].sort((x, y) => (adessoH(y) ?? -1) - (adessoH(x) ?? -1) || x.n.localeCompare(y.n)).slice(0, 2).map(x => x.fin[0]), sc = C().coppie?.[s.a] || [];
      const op = i => `<label class="fld1"><select data-chg="rcCoppia" data-a="${esc(s.a)}" data-i="${i}" aria-label="${t("Finestra", "Window")} ${i + 1} · ${esc(s.n)}"><option value="">✨ ${auto[i] && auto.length > 1 ? t("adesso: ", "now: ") + esc(nm(auto[i])) : t("da solo", "automatic")}</option>${V.flatMap(x => x.fin.map(w => `<option value="${esc(w)}" ${sc[i] === w ? "selected" : ""}>${esc(x.n)} · ${esc(nm(w))}</option>`)).join("")}</select></label>`;
      corpo += V.length < 2 ? aiuto("⚠️ " + t("Servono due stanze con la finestra sullo stesso piano.", "It needs two rooms with a window on the same floor.") + (mf ? "" : " " + t("In Home Assistant non hai piani: conto tutta la casa.", "You have no floors in Home Assistant: I count the whole home.")))
        : `<div class="wi1q">${op(0)}${op(1)}</div>${aiuto(sc.length ? t("Coppia scelta da te.", "Pair chosen by you.") : t("Da solo: le finestre delle due stanze più umide del piano, scelte ogni volta. Per fissarle scegline due.", "Automatic: the windows of the two most humid rooms on the floor, chosen each time. To fix them pick two."))}`; }
    return `<div class="wi1r ${si && us ? "" : "off"}"><div class="li"><div class="tx"><b>${esc(s.n)}</b><span>${cosa}${esc(piano)}</span></div><button class="sw ${si ? "on" : ""}" data-act="rcStanza" data-a="${esc(s.a)}" aria-pressed="${si}" aria-label="${esc(s.n)}"><i></i></button></div>${corpo}</div>`; }).join("");
}
const adessoH = s => s.h ? leggi(s.h) : null;
function foglioFuori() {
  const c = C(), m = c.fuoriDa === "meteo" ? "meteo" : c.fuoriDa === "sens" ? "sens" : "", f = fuoriSens(), w = weatherEnt();
  const uso = f ? t("Uso ", "I use ") + `<b>${esc(nm(f.t))}</b> · <b>${esc(nm(f.h))}</b>` : w ? t("Uso il meteo ", "I use the weather ") + `<b>${esc(nm(w))}</b>` : "⚠️ " + t("Non ho niente per sapere com'è l'aria fuori: aggiungi un meteo in Home Assistant (per esempio Met.no) o un sensore esterno.", "I have nothing to know the air outside: add a weather service in Home Assistant (for example Met.no) or an outdoor sensor.");
  return `<div class="seg">${[["", "✨ " + t("Da solo", "Automatic")], ["meteo", "🌦️ " + t("Meteo", "Weather")], ["sens", "📈 " + t("Scelgo i sensori", "I choose the sensors")]].map(([k, n]) => `<button class="${m === k ? "act" : ""}" data-act="rcFuori" data-v="${k}" aria-pressed="${m === k}">${n}</button>`).join("")}</div>
    ${m === "sens" ? `<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sm" data-act="rcFuoriS" data-k="fuoriT">🌡️ ${c.fuoriT && S[c.fuoriT] ? esc(nm(c.fuoriT)) : t("scegli la temperatura", "choose the temperature")}</button><button class="btn sm" data-act="rcFuoriS" data-k="fuoriH">💧 ${c.fuoriH && S[c.fuoriH] ? esc(nm(c.fuoriH)) : t("scegli l'umidità", "choose the humidity")}</button></div>` : ""}
    ${aiuto(uso + ". " + t("Servono temperatura e umidità: confronto i grammi di vapore in un metro cubo d'aria, non la percentuale. D'inverno fuori può esserci il 95% e l'aria essere comunque molto più asciutta di quella di casa.", "It needs temperature and humidity: I compare the grams of water in a cubic metre of air, not the percentage. In winter it can be 95% outside and the air still much drier than indoors."))}`;
}
const serve = () => `<details class="ar1al" id="rc1serve" ${on() ? "" : "open"}><summary>🧰 ${t("Cosa serve e come averlo", "What you need and how to get it")}</summary><div class="stack wi1m">
  <p><b>🪟 ${t("Un sensore sulla finestra", "A sensor on the window")}</b> ${t("(apertura porta/finestra, Zigbee, Wi-Fi, Bluetooth…): fa partire il conto quando apri. Dopo averlo aggiunto a Home Assistant mettilo nella sua stanza e, se serve, scegli «Mostra come: Finestra».", "(door/window contact, Zigbee, Wi-Fi, Bluetooth…): it starts the count when you open. After adding it to Home Assistant put it in its room and, if needed, choose «Show as: Window».")}</p>
  <p><b>💧 ${t("Un termometro con l'umidità", "A thermometer with humidity")}</b> ${t("nella stanza: basta questo, la plancia fa tutto con la sola umidità.", "in the room: this is enough, the dashboard does everything with humidity alone.")}</p>
  <p><b>🌳 ${t("L'aria di fuori", "The air outside")}</b>: ${t("un sensore esterno di temperatura e umidità (o la stazione meteo); se non c'è uso il meteo di Home Assistant.", "an outdoor temperature and humidity sensor (or the weather station); otherwise I use Home Assistant's weather.")}</p>
  <p><b>🫁 CO₂, 🌫️ PM2.5</b>: ${t("facoltativi. Se ci sono, contano anche loro.", "optional. If present, they count too.")}</p>
  <a class="btn sm" href="${myHA("integrations")}" target="_blank" rel="noopener">＋ ${t("Aggiungi un dispositivo in Home Assistant", "Add a device in Home Assistant")}</a></div></details>`;
function foglio() {
  const c = C(), st = stato(), acceso = on();
  const testa = `<div class="sh-head"><div><h3>🪟 ${t("Ricambio d'aria guidato", "Guided airing")}</h3><div class="small muted">${t("Quale finestra aprire, per quanto, e quando chiudere. Vale per tutta la casa.", "Which window to open, for how long, and when to close. It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>`;
  if (st?.manca) return testa + `<div class="gr1err">⚠️ ${RIAVVIA()}</div>`;
  const inizio = sw(acceso, "rcOn", t("Attivo", "On"), acceso ? t("Lavora in Home Assistant, anche a plancia chiusa.", "It works in Home Assistant, even with the dashboard closed.") : t("Spento: la pagina Aria resta com'è.", "Off: the Air page stays as it is."));
  if (!acceso) return testa + inizio + `<p class="small muted wi1a">${t("Quando una stanza è umida (o la CO₂ è alta) e fuori l'aria è più asciutta, 'Nduja ti dice quale finestra aprire e per quanto. Apri, parte il conto; quando l'aria è cambiata, o la stanza si raffredda troppo, ti arriva l'avviso per chiudere. Dopo 15 e 30 minuti ricontrolla.", "When a room is damp (or CO₂ is high) and the air outside is drier, 'Nduja tells you which window to open and for how long. You open, the count starts; when the air has changed, or the room gets too cold, you get the alert to close. It checks again after 15 and 30 minutes.")}</p>` + serve();
  return testa + inizio + foglioDove(st)
    + `<div class="fl1">🏠 ${t("Stanze e finestre", "Rooms and windows")}</div>${foglioStanze()}`
    + `<div class="fl1">🌳 ${t("Aria di fuori", "Air outside")}</div>${foglioFuori()}`
    + `<div class="fl1">💡 ${t("Proposte", "Suggestions")}</div><div class="wi1q"><label class="fld1"><span>${t("Dalle", "From")}</span><input type="time" value="${esc(c.da || "08:00")}" data-chg="rcOra" data-k="da"></label><label class="fld1"><span>${t("Alle", "To")}</span><input type="time" value="${esc(c.a || "21:00")}" data-chg="rcOra" data-k="a"></label>
      ${campo("giorno", t("Al massimo in un giorno", "At most in a day"), t("proposte", "suggestions"))}${campo("pausa", t("Stessa stanza, di nuovo dopo", "Same room, again after"), t("ore", "hours"), .5)}</div>
      ${aiuto(t("Mai se piove, se non c'è nessuno in casa o se fuori l'aria è più umida. Da che valore una stanza è «da arieggiare» lo decidono le soglie della pagina Aria (⚙️ → 📏 Soglie e 🍄 Rischio muffa).", "Never if it's raining, nobody is home or the air outside is damper. When a room «needs airing» is decided by the Air page thresholds (⚙️ → 📏 Thresholds and 🍄 Mould risk)."))}`
    + `<div class="fl1">⏱️ ${t("Chiusura", "Closing")}</div><div class="wi1q">${campo("max", t("Minuti massimi", "Maximum minutes"), "min")}${campo("calo", t("La stanza può perdere", "The room can lose"), "°C", .5)}${campo("prom", t("Ricordamelo se resta aperta (0 = mai)", "Remind me if left open (0 = never)"), "min")}${campo("eta", t("Un valore è vecchio dopo", "A reading is old after"), "min", 5)}</div>
      ${aiuto(t("I sensori a pile mandano valori di rado: se con la finestra aperta non arriva niente di nuovo, l'avviso arriva al tempo stimato.", "Battery sensors report rarely: if nothing new arrives with the window open, the alert comes at the estimated time."))}`
    + `<div class="stack" style="margin-top:10px">${sw(c.sempre !== false, "rcSempre", t("Segui anche le finestre che apro io", "Also follow windows I open myself"), t("Senza proposta: parte il conto e ti dico quando chiudere.", "Without a suggestion: the count starts and I tell you when to close."))}
      ${sw(c.clima !== false, "rcClima", t("Avvisa se il clima è acceso", "Alert if the climate is on"), t("Climatizzatore o termostato che lavora nella stanza con la finestra aperta.", "Air conditioner or thermostat running in the room with the window open."))}</div>
      ${c.sempre !== false ? `<div class="wi1q">${campo("mite", t("…ma non se fuori ci sono più di", "…but not if outside is warmer than"), "°C")}</div>${aiuto(t("Così d'estate, con le finestre aperte tutto il giorno, non ti disturbo.", "So in summer, with the windows open all day, I don't bother you."))}` : ""}
      <div class="fl1">📋 ${t("Com'è andata (30 minuti dopo)", "How it went (30 minutes later)")}</div><div class="seg">${[["poco", t("Avvisa se è cambiato poco", "Alert if little changed")], ["sempre", t("Sempre", "Always")], ["mai", t("Solo nella pagina", "Only on the page")]].map(([k, n]) => `<button class="${(c.esito || "poco") === k ? "act" : ""}" data-act="rcEsito" data-v="${k}" aria-pressed="${(c.esito || "poco") === k}">${n}</button>`).join("")}</div>`
    + `<div style="margin-top:14px">${serve()}</div>`;
}
/** la riga in ⚙️ della pagina Aria */
VISTE.ricambioRiga = () => `<div class="fl1">🪟 ${t("Ricambio d'aria guidato", "Guided airing")}</div><button class="li" data-act="rcCfg"><span class="ic">🪟</span><div class="tx"><b>${on() ? t("Attivo", "On") : t("Spento: tocca per attivarlo", "Off: tap to turn it on")}</b><span>${t("Quale finestra aprire e per quanto, con l'avviso per chiudere. Anche per i corridoi senza finestra.", "Which window to open and for how long, with the alert to close. Hallways without windows too.")}</span></div><span class="st">›</span></button>`;

async function azione(m, lav) {
  if (RC.lav) return; RC.lav = lav; render();
  try { const r = await ws({ type: "nduja_dashboard/ricambio_azione", ...m }); uncache(K); return r; }
  catch (e) { toast(e?.code === "unknown_command" ? RIAVVIA() : t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"), true); }
  finally { RC.lav = ""; render(); }
}
const metti = (c, k, a, v) => { c[k] = { ...(c[k] || {}) }; if (v == null) delete c[k][a]; else c[k][a] = v; };
Object.assign(ACT, {
  rcCfg: () => { RC.esito = null; openSheet(foglio); },
  rcControlla: async () => { const r = await azione({ azione: "controlla" }, "controlla"); if (!r) return;
    const p = r.stanze?.find(x => !x.perche && x.motivi.length);
    toast("🔍 " + (["proposta", "corso"].includes(r.perche) ? t("Guarda qui sotto", "Look below") : GENERALE()[r.perche] || (p ? nomeStanza(p.a) : t("Adesso non serve aprire", "No need to open right now")))); },
  rcIgnora: el => azione({ azione: "ignora", id: el.dataset.id }, "ignora"),
  rcLascia: el => azione({ azione: "lascia", id: el.dataset.id }, "lascia"),
  rcOn: () => { if (on()) return rcCambia(c => { c.on = false; }, "🪟 " + t("Ricambio d'aria spento", "Airing off"));
    const io = persone().find(p => attr(p, "user_id") === UI.user?.id);
    return rcCambia(c => { c.on = true; if (!Array.isArray(c.persone)) c.persone = io ? [io] : []; }, "🪟 " + t("Ricambio d'aria attivo", "Airing on")); },
  rcPers: el => { const p = el.dataset.k, tg = chatDi(p, stato()?.telegram); RC.esito = null;
    rcCambia(c => { const L = new Set(c.persone || []); L.has(p) ? L.delete(p) : L.add(p); c.persone = [...L]; if (L.has(p) && ["telegram", "entrambi"].includes(c.canale) && !c.tg?.[p] && tg) metti(c, "tg", p, tg); }); },
  rcCanale: el => { const v = el.dataset.v, L = stato()?.telegram; RC.esito = null;
    rcCambia(c => { c.canale = v; if (v !== "app") for (const p of c.persone || []) { const g = chatDi(p, L); if (!c.tg?.[p] && g) metti(c, "tg", p, g); } }); },
  rcProva: async () => { if (RC.lav) return; if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non parte nessuna notifica", "In the sample home no notification is sent"));
    RC.lav = "prova"; RC.esito = null; render();
    try { const r = await ws({ type: "nduja_dashboard/ricambio_prova" }); RC.esito = (r.mandati ? "✅ " + t(`Mandata (${r.mandati})`, `Sent (${r.mandati})`) : "⚠️ " + t("Non mandata", "Not sent")) + (r.errori?.length ? " · " + r.errori.join(" · ") : "") + (r.vuoti?.length ? " · " + t("senza destinazione: ", "no destination: ") + r.vuoti.map(nm).join(", ") : ""); }
    catch (e) { RC.esito = "⚠️ " + (e?.code === "unknown_command" ? RIAVVIA() : e?.message || e?.code || "?"); } RC.lav = ""; render(); },
  rcStanza: el => { const a = el.dataset.a; rcCambia(c => { const L = new Set(c.no || []); L.has(a) ? L.delete(a) : L.add(a); if (L.size) c.no = [...L]; else delete c.no; }); },
  rcFin: el => { const a = el.dataset.a, w = el.dataset.id, L = new Set(finestre(a)); L.has(w) ? L.delete(w) : L.add(w); rcCambia(c => metti(c, "fin", a, [...L].sort())); },
  rcFinAuto: el => rcCambia(c => metti(c, "fin", el.dataset.a, null), "✨"),
  rcFinAdd: el => { const a = el.dataset.a, qui = finestre(a);
    scegli({ titolo: "🪟 " + esc(nomeStanza(a)), sotto: t("Il sensore di apertura della finestra.", "The window's contact sensor."), area: a, auto: false, attuale: null, filtro: id => id.startsWith("binary_sensor.") && OPENING.includes(deviceClass(id)) && !qui.includes(id),
      onPick: id => { if (!id || id === "none") return; rcCambia(c => metti(c, "fin", a, [...new Set([...qui, id])].sort()), "🪟 " + nm(id)).then(() => openSheet(foglio)); } }); },
  rcSenza: el => { const a = el.dataset.a, v = !senzaFinestra(a); rcCambia(c => metti(c, "senza", a, v)); },
  rcFuori: el => rcCambia(c => { if (el.dataset.v) c.fuoriDa = el.dataset.v; else delete c.fuoriDa; }),
  rcFuoriS: el => { const k = el.dataset.k, T = k === "fuoriT";
    scegli({ titolo: (T ? "🌡️ " : "💧 ") + t("Sensore di fuori", "Outdoor sensor"), auto: false, attuale: C()[k] || null, filtro: T ? isTemp : isHum, onPick: id => { if (!id || id === "none") return; rcCambia(c => { c[k] = id; }, nm(id)).then(() => openSheet(foglio)); } }); },
  rcSempre: () => rcCambia(c => { if (c.sempre === false) delete c.sempre; else c.sempre = false; }),
  rcClima: () => rcCambia(c => { if (c.clima === false) delete c.clima; else c.clima = false; }),
  rcEsito: el => rcCambia(c => { if (el.dataset.v === "poco") delete c.esito; else c.esito = el.dataset.v; }),
});
CHG.rcNum = el => { const k = el.dataset.k, [lo, hi] = LIM[k], v = parseFloat(String(el.value).replace(",", "."));
  if (isNaN(v) || v < lo || v > hi) { el.value = num(k); return toast(t(`Scegli un numero da ${fnum(lo, lo % 1 ? 1 : 0)} a ${hi}`, `Pick a number from ${lo} to ${hi}`), true); }
  rcCambia(c => { if (v === DEF[k]) delete c[k]; else c[k] = v; }, "💾 " + fnum(v, v % 1 ? 1 : 0)); };
CHG.rcOra = el => { const k = el.dataset.k, v = el.value; if (!/^\d\d:\d\d$/.test(v)) { el.value = C()[k] || (k === "da" ? "08:00" : "21:00"); return; } rcCambia(c => { c[k] = v; }, "🕗 " + v); };
CHG.rcTg = el => { const p = el.dataset.k, v = el.value; RC.esito = null; rcCambia(c => metti(c, "tg", p, v || null)); };
CHG.rcCoppia = el => { const a = el.dataset.a, i = +el.dataset.i, v = el.value, dove = {}; for (const s of stanze()) for (const w of s.fin) dove[w] = s.a;
  /* la coppia è sempre di due stanze diverse: se ne scegli una sola, l'altra è la prima di un'altra stanza dello stesso piano */
  if (!v) return rcCambia(c => metti(c, "coppie", a, null), "✨");
  const sc = C().coppie?.[a] || [], p = AREAS[a]?.floor || null, no = new Set(C().no || []);
  let altra = sc[1 - i]; if (!altra || dove[altra] === dove[v]) altra = stanze().find(s => s.fin.length && !no.has(s.a) && s.p === p && s.a !== dove[v])?.fin[0];
  if (!altra) return render();
  rcCambia(c => metti(c, "coppie", a, i ? [altra, v] : [v, altra]), "↔️ " + nm(v) + " + " + nm(altra)); };

/* come avere Telegram (solo a chi lo ha scelto e non ce l'ha) */
funzione("ricambioTelegram", { pagina: "aria", paginaNome: () => t("Aria · 🪟 Ricambio d'aria", "Air · 🪟 Airing"), icona: "✈️", ord: 22.5, integ: ["telegram_bot"], titolo: () => t("Avvisi del ricambio d'aria su Telegram", "Airing alerts on Telegram"),
  cosa: () => t("Gli avvisi per aprire e chiudere le finestre anche su Telegram, alla persona che scegli.", "The alerts to open and close the windows on Telegram too, to the person you choose."),
  manca: () => on() && canale() !== "app" && Array.isArray(stato()?.telegram) && !stato().telegram.some(x => x.sicuro) });
