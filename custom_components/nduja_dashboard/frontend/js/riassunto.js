/* ✨ Riassunto della casa (0.7.67): poche righe su com'è la casa adesso, scritte da un'intelligenza artificiale.
   Nella Home (in cima, HOME_EXTRA), come blocco del Colpo d'occhio e come riga che scorre nel salvaschermo «La giornata».
   Due modi, scelti dall'amministratore in ⚙️ della scheda (LAYOUT.riassunto):
   1. «Testo che hai già» (modo "testo"): un input_text o un sensore (anche un suo attributo, per testi oltre 255 caratteri)
      che una tua automazione riempie già. «Aggiorna» esegue l'automazione o lo script scelto.
   2. «Lo prepara la plancia» (modo "ia"): con ai_task.generate_data (Google Gemini, OpenAI, Anthropic, Ollama… configurati in
      Home Assistant) o, se manca, con conversation.process e un agente IA. La plancia prepara i DATI, corti e solo quelli scelti:
      meteo, terreno e irrigazione, aria delle stanze fuori dall'intervallo, energia, porte e finestre e avvisi, e a scelta
      impegni e persone. Il testo va nei dati della casa (sezione «riassunto», casa.js): è lo stesso su tutti i dispositivi.
      Per gli orari (mattina e/o sera) crea l'automazione «'Nduja · riassunto», che fa tutto in Home Assistant anche a plancia
      chiusa (dati con i modelli di Home Assistant) e salva il testo con il servizio nduja_dashboard.salva_riassunto.
   Limiti: «Aggiorna» si blocca per 60 s dopo l'uso (per tutti i dispositivi); al massimo un riassunto automatico ogni 30 minuti.
   Errori dell'IA spiegati in italiano: la scheda tiene l'ultimo testo buono.
   0.8.21 (#24, #38): anche «🕐 Ogni ora» dalle/alle (ora: true, oraDa, oraA: ore 0–23) nella stessa automazione, e «✍️ Aggiungi qualcosa per l'IA»
   (extra, al massimo 300 caratteri) in coda alle istruzioni, per «Aggiorna» e per l'automazione (le modifiche a mano all'automazione si perdono).
   LAYOUT.riassunto = { on, modo, ent, attr, agg, ia, tono, lung, arg: { k: bool }, tmin, tmax, mattina, sera, ora, oraDa, oraA, extra, firma, lingua }
   sezione «riassunto» = { testo, quando, fonte: "plancia"|"auto", ia, errore: { msg, quando }, chiesto } */
import { S, REG, ACT, CHG, UI, LAYOUT, HOME_EXTRA, AREAS, VISTE, IT, t, LOC, esc, fnum, nm, nmHA, ok, val, attr, unit, watts, ents, idsDi, areasSorted,
  roomTemp, roomTempSrc, openings, isOn, weatherEnt, WX, tempFuori, forecast, svc, svcResp, ws, api, cached, uncache, toast, openSheet, closeSheet, render,
  isAdmin, myHA, linkBtn, etichettaNduja, hhmm, ESEMPIO } from "./core.js";
import { casa, casaCambia, casaErrore } from "./casa.js";
import { cambia, scegli } from "./edit.js";
import { calendari, eventi, inizio, allDay, nelGiorno, perAgenda } from "./agenda.js";
import { avvisi } from "./avvisi.js";
import { batterie, nomeBreve } from "./batterie.js";
import { IA, pulsante, pulsanti } from "./integrazioni.js";

const SEZ = "riassunto", AUT = "nduja_riassunto", BLOCCO_MS = 60e3, AUTO_MIN = 30, TIMEOUT_MS = 90e3, MAX_TESTO = 1500;
const C = () => LAYOUT.riassunto || {};
const salvaC = (fn, msg) => cambia(l => { const r = l.riassunto = JSON.parse(JSON.stringify(l.riassunto || {})); fn(r); if (!Object.keys(r).length) delete l.riassunto; }, msg);

/* ---------- pagine caricate dopo la Home: le prendo quando servono ---------- */
const MOD = {};
function modulo(nome) {
  if (!(nome in MOD)) { MOD[nome] = null; import(`./pages/${nome}.js`).then(m => { MOD[nome] = m; render(); }).catch(() => {}); }
  return MOD[nome];
}
const prova = (f, d) => { try { const v = f(); return v ?? d; } catch { return d; } };
const SERVONO = ["meteo", "piante", "irrigazione", "aria", "energia", "carburante"];
/** prima di preparare i dati: tutte le pagine che servono caricate (la prima volta arrivano dopo la Home) */
const caricaModuli = () => Promise.all(SERVONO.map(n => n in MOD && MOD[n] ? MOD[n] : import(`./pages/${n}.js`).then(m => (MOD[n] = m)).catch(() => null)));

/* ================= le IA di Home Assistant ================= */
/** entità ai_task (Home Assistant 2025.8 e dopo): Gemini, OpenAI, Anthropic, Ollama… */
const aiTask = () => idsDi("ai_task").filter(id => S[id] && !REG[id]?.hidden);
/** agenti di conversazione con un'IA: tutti tranne quello di Home Assistant (che capisce solo i comandi) */
const agenti = () => idsDi("conversation").filter(id => S[id] && id !== "conversation.home_assistant" && REG[id]?.platform !== "conversation" && !REG[id]?.hidden);
export const iaDisponibili = () => [...aiTask(), ...agenti()];
/** l'IA da usare: quella scelta (se c'è ancora), altrimenti la prima ai_task, altrimenti il primo agente */
const iaScelta = () => { const c = C().ia; if (c && S[c]) return c; return aiTask()[0] || agenti()[0] || null; };
const modo = () => C().modo === "testo" || C().modo === "ia" ? C().modo : !iaDisponibili().length && C().ent ? "testo" : "ia";
/** la scheda è accesa? Scelta dell'amministratore; se non ha scelto, sì quando c'è un'IA in Home Assistant */
const accesa = () => C().on === true || (C().on !== false && (iaDisponibili().length > 0 || !!(C().ent && S[C().ent])));
/** pronta a mostrare qualcosa a chi non è amministratore */
const pronta = () => modo() === "testo" ? !!(C().ent && S[C().ent]) : !!iaScelta();
export const attiva = () => accesa() && (pronta() || isAdmin());
const nomeIA = id => id ? nmHA(id).replace(/\s*(ai task|conversation|conversazione)\s*$/i, "").trim() || nmHA(id) : "";

/* ================= il testo ================= */
const sez = () => casa(SEZ);
const datiSez = () => { const s = sez(); return s?.stato === "ok" ? s.dati || {} : {}; };
/** il testo da mostrare: { testo, quando (ms o null), errore, fonte, stato } */
function contenuto() {
  if (modo() === "testo") {
    const id = C().ent; if (!id || !S[id]) return { stato: "manca" };
    const v = C().attr ? attr(id, C().attr) : ok(id) ? S[id].state : "";
    const tx = typeof v === "string" ? v : v == null ? "" : String(v), q = Date.parse(C().attr ? S[id].last_updated : S[id].last_changed);
    return { stato: "ok", testo: tx, quando: isNaN(q) ? null : q, fonte: nm(id) };
  }
  const s = sez(); if (!s || s.stato === "caricando") return { stato: "caricando" };
  if (s.stato === "errore") return { stato: casaErrore(SEZ) === "riavvia" ? "riavvia" : "errore" };
  const d = s.dati || {}, q = Date.parse(d.quando), e = d.errore && Date.parse(d.errore.quando) >= (isNaN(q) ? 0 : q) ? d.errore : null;
  return { stato: "ok", testo: d.testo || "", quando: isNaN(q) ? null : q, errore: e, fonte: d.ia && S[d.ia] ? nomeIA(d.ia) : "" };
}
/** toglie il markdown che a volte aggiungono le IA (grassetti, titoli, elenchi) e taglia i testi troppo lunghi */
export function pulisci(tx) {
  let s = String(tx || "").replace(/\r/g, "").replace(/\*\*|__|`/g, "").replace(/^\s*#{1,6}\s*/gm, "").replace(/^\s*[-*•]\s+/gm, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (s.length > MAX_TESTO) s = s.slice(0, MAX_TESTO).replace(/\s+\S*$/, "") + "…";
  return s;
}
/** data e ora in fondo al testo («… 27/11/2026 20:30»), come le scrivono molte automazioni: la tolgo e la uso come «aggiornato» */
function dataInFondo(tx) {
  const m = /\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})[ ,]+(?:ore\s*)?(\d{1,2})[:.](\d{2})\s*$/i.exec(tx);
  if (!m) return { tx, q: null };
  const y = +m[3] < 100 ? 2000 + +m[3] : +m[3], d = new Date(y, +m[2] - 1, +m[1], +m[4], +m[5]);
  return isNaN(d) || d.getDate() !== +m[1] ? { tx, q: null } : { tx: tx.slice(0, m.index).trim(), q: d.getTime() };
}
/* emoji: un «capitoletto» comincia con un emoji all'inizio del testo, dopo la fine di una frase o (per quelli degli argomenti) dopo uno spazio */
const EMO = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}️?)*/gu;
const ARGOMENTI = new Set(["☀", "💧", "🏠", "⚡", "🔔", "📅", "👥", "⛽", "🌧", "🌦", "⛅", "🌤", "☁", "❄", "🌱", "🪴", "🌿", "🌡", "🫧", "🪟", "🚪", "🔋", "🪫", "🧺", "⚠", "✅", "🌙", "💨", "🌫", "⛈", "🔥"]);
/** il testo diviso in capitoletti: [{ e: emoji o "", tx }] */
export function capitoli(tx) {
  const s = String(tx || ""), tagli = [];
  for (const m of s.matchAll(EMO)) {
    const prima = s.slice(0, m.index), b0 = [...m[0]][0];
    if (!prima.trim() || /[.!?;:\n]\s*$/.test(prima) || (ARGOMENTI.has(b0) && /\s$/.test(prima))) tagli.push(m.index);
  }
  if (!tagli.length) return s.trim() ? s.split(/\n+/).map(x => ({ e: "", tx: x.trim() })).filter(x => x.tx) : [];
  const out = [], inizio0 = s.slice(0, tagli[0]).trim();
  if (inizio0) out.push({ e: "", tx: inizio0 });
  tagli.forEach((i, k) => {
    const pezzo = s.slice(i, tagli[k + 1] ?? s.length), m = pezzo.match(new RegExp("^" + EMO.source, "u"));
    const e = m ? m[0] : "", tx = pezzo.slice(e.length).replace(/^[\s:–-]+/, "").trim();
    if (tx || e) out.push({ e, tx });
  });
  return out.filter(x => x.tx);
}
/** il testo per la voce: senza emoji */
const perVoce = tx => capitoli(tx).map(c => c.tx).join(" ").replace(EMO, "").replace(/\s+/g, " ").trim();
/** «oggi alle 20:30», «ieri alle 7:00», «27 nov, 20:30» */
function quandoTx(ms) {
  if (!ms) return "";
  const d = new Date(ms), g0 = new Date(); g0.setHours(0, 0, 0, 0);
  if (ms >= g0.getTime()) return t("oggi alle ", "today at ") + hhmm(d);
  if (ms >= g0.getTime() - 864e5) return t("ieri alle ", "yesterday at ") + hhmm(d);
  return d.toLocaleDateString(LOC, { day: "numeric", month: "short" }) + ", " + hhmm(d);
}

/* ================= blocco di «Aggiorna» (60 s, per tutti i dispositivi) ================= */
const STATO = { lavora: false, fino: 0, t: null, voce: false };
function bloccatoFino() {
  const ch = modo() === "ia" ? Date.parse(datiSez().chiesto) : NaN;
  return Math.max(STATO.fino, isNaN(ch) ? 0 : Math.min(ch + BLOCCO_MS, Date.now() + BLOCCO_MS));
}
/** ridisegno quando finisce il blocco, così il pulsante torna da solo */
function sveglia(fino) { clearTimeout(STATO.t); const ms = fino - Date.now(); if (ms > 0) STATO.t = setTimeout(() => render(), Math.min(ms + 80, BLOCCO_MS + 1000)); }

/* ================= i dati per l'IA ================= */
const ARG = () => [["meteo", "☀️", t("Meteo", "Weather")], ["giardino", "💧", t("Terreno e irrigazione", "Soil and irrigation")], ["aria", "🏠", t("Aria nelle stanze", "Indoor air")],
  ["energia", "⚡", t("Energia di oggi", "Today's energy")], ["casa", "🔔", t("Porte, finestre e avvisi", "Doors, windows and alerts")], ["agenda", "📅", t("Impegni del calendario", "Calendar events")],
  ["persone", "👥", t("Chi è in casa, con i nomi", "Who's home, with names")], ["carburante", "⛽", t("Prezzi del carburante", "Fuel prices")]];
/* spenti finché non li scegli: agenda e persone dicono nomi e impegni; il carburante (0.8.13) interessa solo a chi lo sceglie */
const ARG_OFF = ["agenda", "persone", "carburante"];
export const argOn = k => { const a = C().arg?.[k]; return a != null ? !!a : !ARG_OFF.includes(k); };
const lim = (v, a, b, d) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isNaN(n) ? d : Math.max(a, Math.min(b, n)); };
const tMin = () => lim(C().tmin, 5, 30, 18), tMax = () => lim(C().tmax, 15, 40, 26);
const ariaSoglie = () => { const A = modulo("aria"); return { co2: prova(() => A.soglie("co2")[1], 1000), hum: prova(() => { const s = A.soglie("hum"); return [s[2], s[3]]; }, [35, 65]) }; };
const nomeStanza = a => AREAS[a]?.name || "";
const pulito = s => String(s ?? "").replace(/[{}%#]/g, "").replace(/\s+/g, " ").trim();
const stessoNome = s => pulito(s).slice(0, 60);
/* nei dati della plancia non serve togliere i segni dei modelli di Home Assistant */
const testoJS = s => String(s ?? "").replace(/\s+/g, " ").trim();
const nomeJS = s => testoJS(s).slice(0, 60);

/** cosa c'è in casa per ogni argomento (uguale per la plancia e per l'automazione) */
function piano() {
  const P = {}, w = weatherEnt(), Me = modulo("meteo"), Pi = modulo("piante"), Ir = modulo("irrigazione"), Ar = modulo("aria"), En = modulo("energia");
  /* allerte: le stesse fonti della pagina Meteo (trovate da sole, più quelle aggiunte in ⚙️, meno quelle tolte), sì/no e sensori (0.8.8, #9);
     orarie: il meteo dà le previsioni ora per ora (per la pioggia in arrivo, con la soglia della pagina Meteo) */
  if (argOn("meteo") && w) P.meteo = { w, allerte: prova(() => Me.fonti().filter(id => /^(binary_sensor|sensor)\./.test(id) && S[id]).slice(0, 16), []),
    orarie: prova(() => Me.haOrarie(w), false), sp: prova(() => Me.sogliaPioggia(), 50) };
  if (argOn("giardino")) {
    /* le piante con il sensore del terreno, poi i sensori del terreno dell'irrigazione (senza doppioni) */
    const T0 = [...prova(() => Pi.terreni(), []), ...prova(() => Ir.terreniIrr(), [])], visti = new Set(), T = T0.filter(x => !visti.has(x.id) && visti.add(x.id)).slice(0, 8);
    const X = prova(() => Ir.prossimeSensori(), []).slice(0, 4), Z = prova(() => Ir.zone(), []);
    if (T.length || X.length || Z.length) P.giardino = { T, X, Z: Z.length };
  }
  if (argOn("aria")) {
    const L = [], sens = prova(() => Ar.sensori(), []);
    for (const a of areasSorted()) {
      const co2 = sens.filter(x => x.a === a && x.k === "co2" && !x.fuori && /^(ppm)?$/i.test(unit(x.id).trim())).map(x => x.id).slice(0, 2);
      const hum = sens.filter(x => x.a === a && x.k === "hum" && !x.fuori).map(x => x.id).slice(0, 1);
      const tp = roomTempSrc(a);
      if (co2.length || hum.length || tp) L.push({ a, n: nomeStanza(a), co2, hum, tp, F: tp ? /F/i.test(tp[1] ? attr(tp[0], "temperature_unit") || unit(tp[0]) : unit(tp[0])) : false });
    }
    /* 🍄 rischio muffa (0.8.5, #9): dai sensori o calcolato dalla plancia */
    const M = prova(() => Ar.muffaFonti(), null);
    if (L.length || M?.L.length) P.aria = { L: L.slice(0, 12), M: M?.L.length ? { ...M, L: M.L.slice(0, 12) } : null };
  }
  if (argOn("energia") && prova(() => En.haEnergia(), false)) {
    const I = prova(() => En.idsPotenza(), {});
    const giorno = id => S[id] && /today|daily|oggi|giorn|_day\b|day_/i.test(id + " " + nmHA(id)) && /^(k|m)?wh$/i.test(unit(id)) ? id : null;
    const O = UI.opt || {}, g = k => [...prova(() => En.scelti(k + "Kwh"), []), O[{ pv: "pv_today", imp: "grid_import_today", exp: "grid_export_today", casa: "home_today" }[k]]].map(giorno).find(Boolean) || null;
    P.energia = { casa: (I.casa || []).filter(id => S[id]), pv: (I.pv || []).filter(id => S[id]), rete: (I.rete || []).filter(id => S[id]), bat: (I.bat || []).filter(id => S[id]),
      gridInv: !!I.gridInv, batInv: !!I.batInv, oggi: { casa: g("casa"), pv: g("pv"), imp: g("imp"), exp: g("exp") } };
  }
  if (argOn("casa")) {
    P.casa = { ap: openings().slice(0, 40), bt: prova(() => batterie(), []).filter(b => b.id.startsWith("sensor.") && b.soglia > 0).slice(0, 60).map(b => ({ id: b.id, n: nomeBreve(b), s: b.soglia })) };
  }
  if (argOn("agenda") && calendari().length) P.agenda = calendari().slice(0, 6);
  if (argOn("persone") && ents("person").length) P.persone = ents("person").slice(0, 10);
  /* ⛽ carburante (0.8.13): i carburanti della zona della scheda «Carburante»; se ne parla solo quando la tendenza esce dalla soglia della pagina */
  if (argOn("carburante")) { const x = prova(() => modulo("carburante").perRiassunto(), null); if (x?.L.length) P.carburante = x; }
  return P;
}
const WX_T = () => Object.fromEntries(Object.entries(WX()).map(([k, v]) => [k, v[1]]));
const GIORNI = () => IT ? ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"] : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const num = (v, d = 1) => v == null || isNaN(+v) ? null : fnum(+v, d);
const kwhDi = id => { const v = val(id); if (v == null) return null; const u = unit(id).toLowerCase(); return u === "wh" ? v / 1000 : u === "mwh" ? v * 1000 : v; };
const strip = h => String(h || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const giornoDi = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const etichettaGiorno = ms => { const g = giornoDi(ms), o = giornoDi(Date.now()); return g === o ? t("Oggi", "Today") : g === o + 864e5 ? t("Domani", "Tomorrow") : new Date(ms).toLocaleDateString(LOC, { weekday: "long" }); };

/** la riga della pioggia in arrivo per l'IA: «Pioggia in arrivo: probabile verso le 15:00 (70%)» */
function pioggiaTx(r) {
  if (r.k === "no") return t("Pioggia nelle prossime 24 ore: nessuna", "Rain in the next 24 hours: none");
  if (r.k === "ora") return t("Pioggia: sta piovendo adesso, ", "Rain: it's raining now, ") + (r.fine ? (giornoDi(r.fine) !== giornoDi(Date.now()) ? t("domani ", "tomorrow ") : "") + t("dovrebbe smettere verso le ", "it should stop around ") + hhmm(r.fine) : t("continua per tutto il giorno", "it keeps going all day"));
  return (r.neve ? t("Neve in arrivo: probabile ", "Snow on the way: likely ") : t("Pioggia in arrivo: probabile ", "Rain on the way: likely ")) + (giornoDi(r.ms) !== giornoDi(Date.now()) ? t("domani ", "tomorrow ") : "")
    + t("verso le ", "around ") + hhmm(r.ms) + (r.p != null ? ` (${Math.round(r.p)}%)` : "");
}
/** aspetto un valore che la plancia carica da sola (cached): fino a ~2,5 s */
async function aspetta(f) { for (let i = 0; i < 9; i++) { const v = prova(f, undefined); if (v !== undefined && v !== null) return v; await new Promise(r => setTimeout(r, 300)); } return prova(f, null); }

/** i dati di adesso, come righe di testo (Aggiorna dalla plancia) */
export async function datiPlancia() {
  await caricaModuli();
  const P = piano(), R = [], d = new Date();
  R.push(t("Data e ora: ", "Date and time: ") + GIORNI()[(d.getDay() + 6) % 7] + " " + d.toLocaleDateString(LOC) + " " + hhmm(d));
  if (P.meteo) {
    const w = P.meteo.w, wx = WX_T(), u = attr(w, "temperature_unit") || "°C";
    R.push(t("Meteo adesso: ", "Weather now: ") + (wx[S[w].state] || S[w].state) + (tempFuori(w) != null ? ", " + num(tempFuori(w)) + " " + u : ""));
    let F = []; try { F = (await svcResp("weather", "get_forecasts", { type: "daily" }, w))?.[w]?.forecast || []; } catch { F = forecast(w) || []; }
    for (const f of F.slice(0, 2)) {
      const p = [wx[f.condition] || f.condition];
      if (f.templow != null) p.push(t("minima ", "low ") + num(f.templow, 0) + " " + u);
      if (f.temperature != null) p.push(t("massima ", "high ") + num(f.temperature, 0) + " " + u);
      if (f.precipitation_probability != null) p.push(t("pioggia ", "rain ") + Math.round(f.precipitation_probability) + "%");
      R.push(etichettaGiorno(Date.parse(f.datetime)) + ": " + p.join(", "));
    }
    /* pioggia in arrivo nelle prossime ore (0.8.8, #9): come la riga sotto la scena della pagina Meteo */
    if (P.meteo.orarie) {
      let H = []; try { H = (await svcResp("weather", "get_forecasts", { type: "hourly" }, w))?.[w]?.forecast || []; } catch { H = forecast(w, "hourly") || []; }
      const r = prova(() => modulo("meteo").pioggiaInArrivo(S[w].state, H.filter(f => Date.parse(f.datetime) > Date.now() - 3600e3), P.meteo.sp), null);
      if (r) R.push(pioggiaTx(r));
    }
    const st = prova(() => modulo("meteo").datiStazione(), null);
    if (st && st.t != null) R.push(t("Stazione meteo di casa: ", "Home weather station: ") + num(st.t) + " " + u + (st.min != null ? t(", minima di oggi ", ", today's low ") + num(st.min) + "°" : "") + (st.max != null ? t(", massima ", ", high ") + num(st.max) + "°" : "") + (st.piove ? t(", sta piovendo", ", it's raining") : ""));
    const A = prova(() => modulo("meteo").allerte(w), null);
    if (A) R.push(t("Allerte meteo: ", "Weather alerts: ") + (A.length ? A.slice(0, 3).map(a => testoJS(a.titolo) + (a.lv >= 2 ? t(" (livello ", " (level ") + a.lv + ")" : "")).join("; ") : t("nessuna", "none")));
  }
  if (P.giardino) {
    for (const x of P.giardino.T.slice(0, 6)) { const v = val(x.id); if (v != null) R.push(t("Terreno di ", "Soil of ") + nomeJS(x.nome) + ": " + Math.round(v) + "%" + (x.min != null && x.max != null ? t(` (va bene tra ${x.min} e ${x.max}%)`, ` (fine between ${x.min} and ${x.max}%)`) : "")); }
    const pp = prova(() => modulo("irrigazione").prossimaPartenza(), null);
    if (pp?.da && pp.sospesa) R.push(t("Irrigazione sospesa fino a ", "Irrigation suspended until ") + etichettaGiorno(+new Date(pp.sospesa)).toLowerCase() + " " + hhmm(+new Date(pp.sospesa)) + t(": non parte ", ": it won't run ") + nomeJS(pp.titolo) + t(" di ", " of ") + etichettaGiorno(+pp.da).toLowerCase() + " " + hhmm(+pp.da));   // 0.8.31.3 (#30)
    else if (pp?.da) R.push(t("Prossima irrigazione: ", "Next irrigation: ") + nomeJS(pp.titolo) + ", " + etichettaGiorno(+pp.da).toLowerCase() + " " + hhmm(+pp.da));
    else if (P.giardino.Z) R.push(t("Prossima irrigazione: nessuna in programma", "Next irrigation: none scheduled"));
  }
  if (P.aria) {
    const so = ariaSoglie(), fuori = []; let n = 0;
    for (const r of P.aria.L) {
      const c = r.co2.map(val).filter(v => v != null), h = r.hum.map(val).filter(v => v != null), T = roomTemp(r.a); n += c.length + h.length + (T != null ? 1 : 0); const mn = r.F ? tMin() * 9 / 5 + 32 : tMin(), mx = r.F ? tMax() * 9 / 5 + 32 : tMax();
      if (c.length && Math.max(...c) > so.co2) fuori.push(r.n + t(": CO2 alta ", ": high CO2 ") + Math.round(Math.max(...c)) + " ppm");
      if (h.length && (h[0] > so.hum[1] || h[0] < so.hum[0])) fuori.push(r.n + (h[0] > so.hum[1] ? t(": umidità alta ", ": high humidity ") : t(": umidità bassa ", ": low humidity ")) + Math.round(h[0]) + "%");
      if (T != null && (T < mn || T > mx)) fuori.push(r.n + (T < mn ? t(": fredda, ", ": cold, ") : t(": calda, ", ": warm, ")) + num(T) + "°");
    }
    for (const x of prova(() => modulo("aria").muffaStanze(), [])) {
      if (x.v == null) continue; n++;
      if (x.lv >= 1) fuori.push(nomeStanza(x.a) + (x.lv === 2 ? t(": rischio muffa elevato ", ": high mould risk ") : t(": rischio muffa moderato ", ": moderate mould risk ")) + Math.round(x.v) + "%" + (prova(() => modulo("aria").pareteM(x), false) ? t(" di umidità vicino alla parete", " humidity near the wall") : ""));
    }
    if (n) R.push(t("Aria nelle stanze: ", "Indoor air: ") + (fuori.length ? fuori.slice(0, 8).join("; ") : t("tutto nella norma (CO2, umidità e temperature)", "all normal (CO2, humidity and temperatures)")));
  }
  if (P.energia) {
    const En = modulo("energia"), T = await aspetta(() => { const x = En.totali(); return x && (x.casa != null || x.imp != null || x.pv != null || !x.ok) ? x : undefined; });
    const p = [];
    if (T?.casa != null) p.push(t("consumati ", "used ") + num(T.casa) + " kWh"); else if (T?.imp != null) p.push(t("presi dalla rete ", "from the grid ") + num(T.imp) + " kWh");
    if (T?.pv != null && T.pv > 0) p.push(t("prodotti dal sole ", "made by the sun ") + num(T.pv) + " kWh");
    if (T?.exp != null && T.exp > 0) p.push(t("ceduti alla rete ", "sent to the grid ") + num(T.exp) + " kWh");
    const L = prova(() => En.letture(), {});
    if (L.casa != null) p.push(t("potenza adesso ", "power now ") + watts(L.casa));
    if (L.pv != null && L.pv > 0) p.push(t("sole adesso ", "sun now ") + watts(L.pv));
    if (p.length) R.push(t("Energia oggi: ", "Energy today: ") + p.join(", "));
  }
  if (P.casa) {
    /* senza quelli già detti sopra (allerte meteo, aria, piante con sete, porte e finestre) e senza le novità per l'amministratore */
    const gia = [P.meteo ? "mt:" : "", P.aria ? "ar:" : "", P.giardino ? "pi:sete:" : "", P.carburante ? "cb:" : ""].filter(Boolean);
    const A = prova(() => avvisi(), []).filter(a => !/^(nv|up):/.test(a.k) && !gia.some(g => a.k.startsWith(g)) && (argOn("persone") || !/^tel:/.test(a.k)));
    const ap = P.casa.ap.filter(isOn);
    R.push(t("Porte e finestre aperte: ", "Open doors and windows: ") + (ap.length ? ap.slice(0, 6).map(id => nomeJS(nm(id))).join(", ") + (ap.length > 6 ? t(` e altre ${ap.length - 6}`, ` and ${ap.length - 6} more`) : "") : t("nessuna", "none")));
    const al = A.filter(a => !/^(ap|cl|po):/.test(a.k)).slice(0, 6).map(a => testoJS(strip(a.b) + (a.s && !a.raw ? " (" + strip(a.s) + ")" : "")).slice(0, 120));
    R.push(t("Avvisi della plancia: ", "Dashboard alerts: ") + (al.length ? al.join("; ") : t("nessuno", "none")));
  }
  if (P.agenda) {
    const E = perAgenda(await aspetta(() => eventi(P.agenda, 2))), oggi = new Date(), dom = new Date(Date.now() + 864e5);
    const L = (Array.isArray(E) ? E : []).filter(ev => (nelGiorno(ev, oggi) && (allDay(ev) || inizio(ev) > Date.now() - 36e5)) || nelGiorno(ev, dom)).slice(0, 4);
    R.push(t("Impegni: ", "Events: ") + (L.length ? L.map(ev => etichettaGiorno(inizio(ev).getTime()).toLowerCase() + " " + (allDay(ev) ? t("tutto il giorno", "all day") : hhmm(inizio(ev))) + " " + testoJS(ev.summary).slice(0, 60)).join("; ") : t("nessuno oggi e domani", "none today and tomorrow")));
  }
  if (P.persone) {
    const a = P.persone.filter(p => S[p].state === "home").map(p => nomeJS(nm(p))), f = P.persone.filter(p => S[p].state !== "home").map(p => nomeJS(nm(p)));
    R.push(t("In casa: ", "Home: ") + (a.join(", ") || t("nessuno", "nobody")) + (f.length ? t("; fuori: ", "; away: ") + f.join(", ") : ""));
  }
  if (P.carburante) { const r = prova(() => modulo("carburante").rigaRiassunto(), null); if (r) R.push(testoJS(r)); }
  return R.map(r => "- " + r).join("\n");
}

/* ---------- gli stessi dati con i modelli di Home Assistant (per l'automazione degli orari) ---------- */
const J = s => JSON.stringify(String(s ?? "").replace(/[{}%#]/g, "").replace(/\s+/g, " "));   // stringa per Jinja (spazi in fondo compresi)
const jNum = (id, a) => a ? `state_attr(${JSON.stringify(id)}, ${JSON.stringify(a)})` : `states(${JSON.stringify(id)})`;
/** fattore per avere i watt da un sensore (kW, MW) */
const fW = id => ({ kw: 1000, mw: 1e6 }[unit(id).toLowerCase()] || 1);
const fKwh = id => ({ wh: .001, mwh: 1000 }[unit(id).toLowerCase()] || 1);
/** le azioni che servono prima (previsioni, impegni) e il testo dei dati come modello */
function datiModello() {
  const P = piano(), pre = [], R = [];
  const riga = (cond, txt) => R.push(cond ? `{% if ${cond} %}- ${txt}\n{% endif %}` : `- ${txt}\n`);
  R.push(`{% set gg = ${JSON.stringify(GIORNI())} %}`);
  riga("", t("Data e ora: ", "Date and time: ") + "{{ gg[now().weekday()] }} {{ now().strftime('%d/%m/%Y %H:%M') }}");
  if (P.meteo) {
    const w = P.meteo.w, ws_ = JSON.stringify(w);
    pre.push({ action: "weather.get_forecasts", target: { entity_id: w }, data: { type: "daily" }, response_variable: "previsioni", continue_on_error: true });
    R.push(`{% set wx = ${JSON.stringify(WX_T())} %}{% set u = state_attr(${ws_}, 'temperature_unit') or '°C' %}`);
    riga("", t("Meteo adesso: ", "Weather now: ") + `{{ wx.get(states(${ws_}), states(${ws_})) }}{% if state_attr(${ws_}, 'temperature') is not none %}, {{ state_attr(${ws_}, 'temperature') }} {{ u }}{% endif %}`);
    R.push(`{% set f = previsioni[${ws_}].forecast if previsioni is defined and previsioni[${ws_}] is defined else [] %}`
      + `{% for d in f[:2] %}{% set g = as_timestamp(d.datetime, 0) | timestamp_custom('%Y-%m-%d') %}- {{ ${J(t("Oggi", "Today"))} if g == now().strftime('%Y-%m-%d') else ${J(t("Domani", "Tomorrow"))} if g == (now() + timedelta(days=1)).strftime('%Y-%m-%d') else g }}: {{ wx.get(d.condition, d.condition) }}`
      + `{% if d.templow is defined and d.templow is not none %}, ${t("minima", "low")} {{ d.templow | round(0) | int }} {{ u }}{% endif %}{% if d.temperature is defined and d.temperature is not none %}, ${t("massima", "high")} {{ d.temperature | round(0) | int }} {{ u }}{% endif %}`
      + `{% if d.precipitation_probability is defined and d.precipitation_probability is not none %}, ${t("pioggia", "rain")} {{ d.precipitation_probability | round(0) | int }}%{% endif %}\n{% endfor %}`);
    if (P.meteo.orarie) {
      /* pioggia in arrivo (0.8.8, #9): la stessa regola della pagina Meteo (pioggiaInArrivo), con la sua soglia */
      pre.push({ action: "weather.get_forecasts", target: { entity_id: w }, data: { type: "hourly" }, response_variable: "previsioni_ora", continue_on_error: true });
      const sp = +P.meteo.sp || 50, RE = "rain|pour|lightning-rainy|snow|hail", ORA = "rain|pour|snow|hail|lightning";
      const quando = x => `{{ ${J(t("domani ", "tomorrow "))} if (as_timestamp(${x}, 0) | timestamp_custom('%Y-%m-%d')) != now().strftime('%Y-%m-%d') else '' }}${t("verso le ", "around ")}{{ as_timestamp(${x}, 0) | timestamp_custom('%H:%M') }}`;
      R.push(`{% set fo = namespace(l=[], i=-1, j=-1) %}{% for f in (previsioni_ora[${ws_}].forecast if previsioni_ora is defined and previsioni_ora[${ws_}] is defined else []) %}`
        + `{% if f.datetime is defined and as_timestamp(f.datetime, 0) > as_timestamp(now()) - 3600 and fo.l | count < 24 %}{% set fo.l = fo.l + [f] %}{% endif %}{% endfor %}`
        + `{% for f in fo.l %}{% if fo.i < 0 and ((f.get('precipitation_probability') | float(0)) >= ${sp} or (f.get('condition') or '') is search('${RE}')) %}{% set fo.i = loop.index0 %}{% endif %}`
        + `{% if fo.j < 0 and (f.get('precipitation_probability') | float(0)) < ${sp - 10} and not ((f.get('condition') or '') is search('${ORA}')) %}{% set fo.j = loop.index0 %}{% endif %}{% endfor %}`
        + `{% if fo.l %}- {% if fo.i < 0 %}${t("Pioggia nelle prossime 24 ore: nessuna", "Rain in the next 24 hours: none")}`
        + `{% elif fo.i == 0 and states(${ws_}) is search('${ORA}') %}${t("Pioggia: sta piovendo adesso, ", "Rain: it's raining now, ")}{% if fo.j > 0 %}${t("dovrebbe smettere ", "it should stop ")}${quando("fo.l[fo.j].datetime")}{% else %}${t("continua per tutto il giorno", "it keeps going all day")}{% endif %}`
        + `{% else %}{% set f = fo.l[fo.i] %}{{ ${J(t("Neve in arrivo: probabile ", "Snow on the way: likely "))} if (f.get('condition') or '') is search('snow') else ${J(t("Pioggia in arrivo: probabile ", "Rain on the way: likely "))} }}${quando("f.datetime")}`
        + `{% if f.precipitation_probability is defined and f.precipitation_probability is not none %} ({{ f.precipitation_probability | float(0) | round(0) | int }}%){% endif %}{% endif %}\n{% endif %}`);
    }
    if (P.meteo.allerte.length) {
      /* allerte (0.8.8, #9): le stesse fonti della pagina Meteo. Sì/no acceso = allerta (gialla se non dice il livello); sensore = livello
         dallo stato (numero 2-4 o colore: giallo, arancione, rosso). Finite (scadenza passata): via. Livello anche dagli attributi. */
      const LV = x => `(([${x} | int(0), 4] | min) if ${x} is match('^ *[0-9]+ *$') else 4 if ${x} is search('(^|[^a-z])(red|rot)([^a-z]|$)|ross|rouge|extrem|estrem|viola|purple') else 3 if ${x} is search('arancio|orange|severe|markant') else 2 if ${x} is search('giall|yellow|jaune|gelb|moderat') else 0)`;
      R.push(`{% set al = namespace(l=[], n=0) %}{% for s in expand(${JSON.stringify(P.meteo.allerte)}) %}{% if s.state not in ['unavailable', 'unknown', ''] %}{% set al.n = al.n + 1 %}`
        + `{% set a = s.attributes %}{% set tx = ((a.awareness_level or a.level or a.livello or a.alert_level or a.color or a.colore or a.severity or '') | string | lower) %}{% set st = s.state | string | lower %}`
        + `{% set fine = a.expires or a.ends or a.end or a.fine or a.until or a.valid_to %}`
        + `{% if s.domain == 'binary_sensor' %}{% set lv = ([${LV("tx")}, 2] | max) if st == 'on' else 0 %}{% else %}{% set lv = ${LV("tx")} or ${LV("st")} %}{% endif %}`
        + `{% if lv >= 2 and not (fine and as_timestamp(fine, 0) > 0 and as_timestamp(fine, 0) < as_timestamp(now())) %}`
        + `{% set al.l = al.l + [((a.headline or a.event or a.title or a.titolo or s.name) | string) ~ ${J(t(" (livello ", " (level "))} ~ lv ~ ')'] %}{% endif %}{% endif %}{% endfor %}`
        + `{% if is_state(${ws_}, 'exceptional') %}{% set al.l = al.l + [${J(t("Condizioni eccezionali (livello 3)", "Exceptional conditions (level 3)"))}] %}{% endif %}`);
      riga("al.n > 0", t("Allerte meteo: ", "Weather alerts: ") + `{{ (al.l | unique | list)[:3] | join('; ') if al.l else ${J(t("nessuna", "none"))} }}`);
    }
  }
  if (P.giardino) {
    for (const x of P.giardino.T.slice(0, 6)) riga(`${jNum(x.id)} | is_number`, t("Terreno di ", "Soil of ") + `${stessoNome(x.nome)}: {{ ${jNum(x.id)} | float(0) | round(0) | int }}%` + (x.min != null && x.max != null ? t(` (va bene tra ${x.min} e ${x.max}%)`, ` (fine between ${x.min} and ${x.max}%)`) : ""));
    for (const x of P.giardino.X) riga(`as_timestamp(${jNum(x.id)}, 0) > as_timestamp(now())`, t("Prossima irrigazione: ", "Next irrigation: ") + `${stessoNome(x.zona)}, {{ as_timestamp(${jNum(x.id)}) | timestamp_custom('%d/%m %H:%M') }}`);
    /* irrigazione sospesa dalla plancia (0.8.31.3, #30): lo dico, così non si legge solo «prossima irrigazione domani» */
    const sf = `state_attr('sensor.nduja_irrigazione', 'sospesa_fino')`;
    riga(`as_timestamp(${sf}, 0) > as_timestamp(now())`, t("Irrigazione sospesa fino al ", "Irrigation suspended until ") + `{{ as_timestamp(${sf}) | timestamp_custom('%d/%m %H:%M') }}` + t(": le partenze di prima non partono", ": earlier starts won't run"));
  }
  if (P.aria) {
    const so = ariaSoglie();
    R.push(`{% set ns = namespace(a=[], n=0) %}`);
    const ids = P.aria.L.flatMap(r => [...r.co2.slice(0, 1), ...r.hum].map(id => jNum(id)).concat(r.tp ? [jNum(r.tp[0], r.tp[1])] : []));
    R.push(ids.map(x => `{% if ${x} | is_number %}{% set ns.n = ns.n + 1 %}{% endif %}`).join(""));   // quanti valori veri: senza nessuno non dico «tutto nella norma»
    for (const r of P.aria.L) {
      const n = stessoNome(r.n), mn = r.F ? tMin() * 9 / 5 + 32 : tMin(), mx = r.F ? tMax() * 9 / 5 + 32 : tMax();
      for (const id of r.co2.slice(0, 1)) R.push(`{% if ${jNum(id)} | float(0) > ${so.co2} %}{% set ns.a = ns.a + [${J(n + t(": CO2 alta ", ": high CO2 "))} ~ (${jNum(id)} | float(0) | round(0) | int) ~ ' ppm'] %}{% endif %}`);
      for (const id of r.hum) R.push(`{% set h = ${jNum(id)} | float(-1) %}{% if h > ${so.hum[1]} %}{% set ns.a = ns.a + [${J(n + t(": umidità alta ", ": high humidity "))} ~ (h | round(0) | int) ~ '%'] %}{% elif 0 <= h < ${so.hum[0]} %}{% set ns.a = ns.a + [${J(n + t(": umidità bassa ", ": low humidity "))} ~ (h | round(0) | int) ~ '%'] %}{% endif %}`);
      if (r.tp) R.push(`{% set tt = ${jNum(r.tp[0], r.tp[1])} | float(-99) %}{% if -99 < tt < ${mn} %}{% set ns.a = ns.a + [${J(n + t(": fredda, ", ": cold, "))} ~ (tt | round(1)) ~ '°'] %}{% elif tt > ${mx} %}{% set ns.a = ns.a + [${J(n + t(": calda, ", ": warm, "))} ~ (tt | round(1)) ~ '°'] %}{% endif %}`);
    }
    if (P.aria.M) {
      /* rischio muffa: il sensore (Airthings da 0 a 10) o lo stesso calcolo della plancia (aria.js, calcolaMuffa) */
      const M = P.aria.M, E = "2.718281828459045", ps = x => `(${E} ** (17.62 * ${x} / (243.12 + ${x})))`;
      const giudica = n => `{% if m >= ${M.s[1]} %}{% set ns.a = ns.a + [${J(n + t(": rischio muffa elevato ", ": high mould risk "))} ~ (m | round(0) | int) ~ '%'] %}{% elif m >= ${M.s[0]} %}{% set ns.a = ns.a + [${J(n + t(": rischio muffa moderato ", ": moderate mould risk "))} ~ (m | round(0) | int) ~ '%'] %}{% endif %}`;
      for (const x of M.L) {
        const n = stessoNome(nomeStanza(x.a));
        if (x.sens) R.push(`{% if ${jNum(x.sens)} | is_number %}{% set ns.n = ns.n + 1 %}{% set m = (${jNum(x.sens)} | float(0)) * ${x.x10 ? 10 : 1} %}${giudica(n)}{% endif %}`);
        else R.push(`{% set ti = ${jNum(x.temp[0], x.temp[1])} | float(-99) %}{% set u = ${jNum(x.hum)} | float(-1) %}{% if ti > -99 and u > 0 %}{% set ns.n = ns.n + 1 %}`
          + `{% set tf = ${M.fuori ? `state_attr(${JSON.stringify(M.fuori)}, 'temperature') | float(ti - 15)` : "ti - 15"} %}{% set tp = ti if tf >= ti else tf + ${M.f} * (ti - tf) %}`
          + `{% set m = [u * ${ps("ti")} / ${ps("tp")}, 100] | min | round(0) %}${giudica(n)}{% endif %}`);
      }
    }
    riga("ns.n > 0", t("Aria nelle stanze: ", "Indoor air: ") + `{{ ns.a[:8] | join('; ') if ns.a else ${J(t("tutto nella norma (CO2, umidità e temperature)", "all normal (CO2, humidity and temperatures)"))} }}`);
  }
  if (P.energia) {
    /* ogni parte solo se i suoi sensori hanno un numero (niente «0 W» da un sensore che non risponde) */
    const E = P.energia, somma = (L, f) => L.map(id => `(${jNum(id)} | float(0)) * ${f(id)}`).join(" + "), numeri = L => "(" + L.map(id => `${jNum(id)} | is_number`).join(" or ") + ")";
    const parte = (L, txt) => R.push(`{% if ${numeri(L)} %}{% set en.l = en.l + [${J(txt + " ")} ~ ${valore(L)}] %}{% endif %}`);
    let valore = () => "";
    R.push(`{% set en = namespace(l=[]) %}`);
    const kwh = (id, txt) => { valore = () => `(${jNum(id)} | float(0) * ${fKwh(id)}) | round(1) ~ ' kWh'`; parte([id], txt); };
    if (E.oggi.casa) kwh(E.oggi.casa, t("consumati", "used")); else if (E.oggi.imp) kwh(E.oggi.imp, t("presi dalla rete", "from the grid"));
    if (E.oggi.pv) kwh(E.oggi.pv, t("prodotti dal sole", "made by the sun"));
    if (E.oggi.exp) kwh(E.oggi.exp, t("ceduti alla rete", "sent to the grid"));
    /* la casa: il suo sensore o, come fa la pagina Energia, sole + rete + batteria */
    const casaL = E.casa.length ? E.casa : [...E.pv, ...E.rete, ...E.bat];
    const casaW = E.casa.length ? somma(E.casa, fW) : E.pv.length || E.rete.length ? `[0, ${[E.pv.length ? somma(E.pv, fW) : "", E.rete.length ? `(${somma(E.rete, fW)}) * ${E.gridInv ? -1 : 1}` : "", E.bat.length ? `(${somma(E.bat, fW)}) * ${E.batInv ? -1 : 1}` : ""].filter(Boolean).join(" + ")}] | max` : "";
    if (casaW) { valore = () => `((${casaW}) | round(0) | int) ~ ' W'`; parte(casaL, t("potenza adesso", "power now")); }
    if (E.pv.length) { valore = () => `((${somma(E.pv, fW)}) | round(0) | int) ~ ' W'`; parte(E.pv, t("sole adesso", "sun now")); }
    riga("en.l", t("Energia oggi: ", "Energy today: ") + "{{ en.l | join(', ') }}");
  }
  if (P.casa) {
    if (P.casa.ap.length) {
      R.push(`{% set nomi = ${JSON.stringify(Object.fromEntries(P.casa.ap.map(id => [id, stessoNome(nm(id))])))} %}{% set ap = expand(${JSON.stringify(P.casa.ap)}) | selectattr('state', 'eq', 'on') | map(attribute='entity_id') | list %}`);
      riga("", t("Porte e finestre aperte: ", "Open doors and windows: ") + `{% if ap %}{% for x in ap[:6] %}{{ nomi[x] }}{{ ', ' if not loop.last }}{% endfor %}{% if ap | count > 6 %} ${t("e altre", "and")} {{ ap | count - 6 }}${t("", " more")}{% endif %}{% else %}${t("nessuna", "none")}{% endif %}`);
    }
    if (P.casa.bt.length) {
      R.push(`{% set bt = namespace(l=[]) %}` + P.casa.bt.map(b => `{% if ${jNum(b.id)} | is_number and ${jNum(b.id)} | float < ${b.s} %}{% set bt.l = bt.l + [${J(stessoNome(b.n))} ~ ' ' ~ (${jNum(b.id)} | float | round(0) | int) ~ '%'] %}{% endif %}`).join(""));
      riga("bt.l", t("Pile scariche: ", "Low batteries: ") + "{{ bt.l[:6] | join(', ') }}");
    }
  }
  if (P.agenda) {
    pre.push({ action: "calendar.get_events", target: { entity_id: P.agenda }, data: { duration: { hours: 36 } }, response_variable: "impegni", continue_on_error: true });
    R.push(`{% set ev = namespace(l=[]) %}{% if impegni is defined %}{% for v in impegni.values() %}{% for e in v.events %}{% set ev.l = ev.l + [e] %}{% endfor %}{% endfor %}{% endif %}`);
    riga("", t("Impegni: ", "Events: ") + `{% for e in (ev.l | sort(attribute='start'))[:4] %}{{ (as_timestamp(e.start) | timestamp_custom('%d/%m %H:%M')) if 'T' in e.start else e.start }} {{ e.summary | truncate(60) }}{{ '; ' if not loop.last }}{% else %}${t("nessuno oggi e domani", "none today and tomorrow")}{% endfor %}`);
  }
  if (P.persone) {
    R.push(`{% set pp = expand(${JSON.stringify(P.persone)}) %}`);
    riga("", t("In casa: ", "Home: ") + `{{ pp | selectattr('state', 'eq', 'home') | map(attribute='name') | join(', ') or ${J(t("nessuno", "nobody"))} }}`);
  }
  if (P.carburante) {
    /* ⛽ (0.8.13): come rigaRiassunto della pagina Carburante, solo i carburanti con la tendenza oltre la soglia; il distributore dal sensore del minimo
       (cheapest_station) o, senza, dal primo della classifica (stations) */
    const so = +P.carburante.soglia || 2;
    R.push(`{% set cb = namespace(l=[]) %}`);
    for (const x of P.carburante.L) {
      const tr = x.ids.trend, mi = x.ids.min || x.ids.top; if (!tr || !mi) continue;
      const T = jNum(tr), M = jNum(mi), A = k => `state_attr(${JSON.stringify(mi)}, ${JSON.stringify(k)})`, L0 = `((${A("stations")} or [{}])[0])`;
      R.push(`{% if ${T} | is_number and ${M} | is_number and (${T} | float | abs) >= ${so} %}{% set st = ${A("cheapest_station")} or ${L0}.name %}{% set ind = ${A("cheapest_station_address")} or ${L0}.address %}{% set d = ${A("cheapest_station_distance_km")} or ${L0}.distance_km %}`
        + `{% set cb.l = cb.l + [${J(x.nome)} ~ (${J(t(" oggi costa meno del solito (", " costs less than usual today ("))} if (${T} | float) < 0 else ${J(t(" oggi costa più del solito (", " costs more than usual today ("))}) ~ ('+' if (${T} | float) > 0 else '−') ~ ((${T} | float | abs) | round(1)) ~ '%' ~ ${J(t(" sulla media degli ultimi giorni): il più basso in zona è ", " on the recent average): the lowest in the area is "))} ~ ((${M} | float) | round(3)) ~ ' ' ~ ${J(x.u)}`
        + ` ~ ((${J(t(" da ", " at "))} ~ st ~ ((', ' ~ ind) if ind else '') ~ ((${J(t(", a ", ", "))} ~ (d | round(1)) ~ ${J(t(" km", " km away"))}) if d is number else '')) if st else '')] %}{% endif %}`);
    }
    riga("cb.l", t("Carburante: ", "Fuel: ") + "{{ cb.l | join('; ') }}");
  }
  return { pre, testo: R.join("") };
}

/* ---------- le istruzioni per l'IA, nella lingua della plancia ---------- */
const TONI = () => [["semplice", t("Semplice", "Simple")], ["simpatico", t("Simpatico", "Friendly")], ["essenziale", t("Essenziale", "Essential")]];
const LUNG = () => [["breve", t("Breve", "Short")], ["medio", t("Medio", "Medium")]];
const tono = () => TONI().some(x => x[0] === C().tono) ? C().tono : "semplice";
const lung = () => C().lung === "medio" ? "medio" : "breve";
/** le richieste in più dell'amministratore (0.8.21): senza graffe, così nell'automazione non diventano un modello di Home Assistant */
export const MAX_EXTRA = 300;
const extra = () => String(C().extra || "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_EXTRA);
function istruzioni() {
  const x = extra();
  return istruzioni0() + (x ? "\n" + t("Richiesta in più di chi vive in casa (seguila, sempre con le regole sopra e solo con i dati qui sotto): ", "Extra request from the people who live here (follow it, still with the rules above and only with the data below): ") + x : "");
}
function istruzioni0() {
  const n = lung() === "medio" ? 4 : 3;
  const T = { semplice: t("semplice e chiaro, come parlerebbe una persona di famiglia", "simple and clear, like a family member would talk"),
    simpatico: t("simpatico e caldo, con un pizzico di ironia ma senza esagerare", "friendly and warm, with a touch of humour but not too much"),
    essenziale: t("essenziale: solo i fatti e i consigli, frasi corte", "essential: just facts and advice, short sentences") }[tono()];
  return t(`Sei l'assistente di una casa. Scrivi in italiano un riassunto per chi ci vive, usando solo i dati qui sotto.
Regole: al massimo ${n} frasi${n === 3 ? " brevi" : ""}; un argomento per frase, che comincia con il suo emoji (☀️ meteo, 💧 terreno e irrigazione, 🏠 aria e casa, ⚡ energia, 🔔 avvisi, 📅 impegni, 👥 persone, ⛽ carburante); nella frase del meteo di' sempre com'è domani con la minima e la massima, se sono nei dati, e la pioggia in arrivo con l'orario, se c'è; consigli pratici (per esempio arieggiare, chiudere una finestra, rimandare l'irrigazione); niente dati inventati: se un dato manca non parlarne; niente saluti, titoli, elenchi o markdown. Tono ${T}.
Dati della casa:`, `You are a home's assistant. Write in English a summary for the people who live there, using only the data below.
Rules: at most ${n}${n === 3 ? " short" : ""} sentences; one topic per sentence, starting with its emoji (☀️ weather, 💧 soil and irrigation, 🏠 air and home, ⚡ energy, 🔔 alerts, 📅 events, 👥 people, ⛽ fuel); in the weather sentence always say what tomorrow looks like with the low and the high, if they are in the data, and the incoming rain with its time, if there is any; practical advice (e.g. air a room, close a window, postpone watering); no made-up data: if something is missing don't mention it; no greetings, titles, lists or markdown. Tone: ${T}.
Home data:`);
}
/** il messaggio completo per l'IA (anteprima in ⚙️ e Aggiorna) */
export async function richiesta() { return istruzioni() + "\n" + await datiPlancia(); }

/* ================= chiedere all'IA ================= */
/** errore dell'IA in parole semplici */
export function spiega(e) {
  const m = String(e?.message || e?.code || e || "");
  if (/api[ _-]?key|unauthori[sz]ed|\b401\b|\b403\b|permission|forbidden|invalid.?(auth|key|credential)|expired|scadut|reauth/i.test(m)) return t("la chiave dell'IA non è valida o è scaduta: rinnovala nell'integrazione dell'IA in Home Assistant (Impostazioni → Dispositivi e servizi).", "the AI key is invalid or expired: renew it in the AI integration in Home Assistant (Settings → Devices & services).");
  if (/\b429\b|quota|rate.?limit|resource.?exhausted|too many|limite|billing|credit|insufficient/i.test(m)) return t("hai raggiunto il limite del tuo piano dell'IA (troppe richieste o credito finito): riprova più tardi o controlla il piano.", "you've reached your AI plan's limit (too many requests or no credit left): try again later or check your plan.");
  if (/timeout|timed out|tempo/i.test(m)) return t("l'IA non ha risposto in tempo: riprova tra poco.", "the AI didn't answer in time: try again shortly.");
  if (/not.?found|unknown.?(service|entity)|service_not_found|non trovat/i.test(m)) return t("non trovo l'IA scelta in Home Assistant: controlla che l'integrazione sia caricata, o scegline un'altra in ⚙️.", "I can't find the chosen AI in Home Assistant: check its integration is loaded, or pick another one in ⚙️.");
  if (/safety|blocked|content.?filter|prompt.?feedback/i.test(m)) return t("l'IA ha rifiutato di rispondere (filtro dei contenuti): riprova.", "the AI refused to answer (content filter): try again.");
  if (/vuot|empty|no.?text/i.test(m)) return t("l'IA ha risposto senza testo: riprova.", "the AI answered with no text: try again.");
  return t("l'IA non ha risposto: ", "the AI didn't answer: ") + m.slice(0, 160);
}
const conTempo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
/** manda il messaggio all'IA e restituisce il testo */
async function chiediIA(ia, msg) {
  if (ia.startsWith("ai_task.")) {
    const r = await conTempo(svcResp("ai_task", "generate_data", { task_name: "'Nduja · " + t("riassunto", "summary"), instructions: msg, entity_id: ia }), TIMEOUT_MS);
    const tx = typeof r?.data === "string" ? r.data : r?.data != null ? JSON.stringify(r.data) : "";
    if (!tx.trim()) throw new Error("empty");
    return tx;
  }
  const r = await conTempo(svcResp("conversation", "process", { text: msg, agent_id: ia, language: IT ? "it" : (navigator.language || "en").slice(0, 2) }), TIMEOUT_MS);
  const x = r?.response || r, tx = x?.speech?.plain?.speech || "";
  if (x?.response_type === "error") throw new Error(tx || x?.data?.code || "error");
  if (!tx.trim()) throw new Error("empty");
  return tx;
}

/* ================= Aggiorna ================= */
async function aggiorna() {
  if (STATO.lavora) return;
  const fino = bloccatoFino();
  if (fino > Date.now()) { sveglia(fino); return toast("⏳ " + t(`Appena aggiornato: riprova tra ${Math.ceil((fino - Date.now()) / 1000)} s`, `Just updated: try again in ${Math.ceil((fino - Date.now()) / 1000)} s`)); }
  STATO.fino = Date.now() + BLOCCO_MS; sveglia(STATO.fino);
  if (modo() === "testo") {
    const a = C().agg; if (!a || !S[a]) return;
    try {
      if (a.startsWith("automation.")) await svc("automation", "trigger", { skip_condition: true }, { entity_id: a });
      else await svc("script", "turn_on", {}, { entity_id: a });
      toast("✨ " + t("Ho chiesto un riassunto nuovo: arriva appena è pronto", "I asked for a new summary: it shows as soon as it's ready"));
    } catch { /* il messaggio lo dà svc */ }
    return;
  }
  const ia = iaScelta(); if (!ia) return toast(t("Manca un'IA in Home Assistant", "No AI in Home Assistant"), true);
  STATO.lavora = true; render(true);
  /* il blocco vale per tutti: segno quando l'ho chiesto (se non riesce a salvarlo, vale almeno qui) */
  const casaOk = sez()?.stato === "ok";
  if (casaOk) casaCambia(SEZ, d => { d.chiesto = new Date().toISOString(); }).catch(() => {});
  try {
    const msg = await richiesta();
    window.ndujaRiassuntoUltimo = msg;   // per le prove (tools/mock): l'ultima richiesta mandata
    const tx = pulisci(await chiediIA(ia, msg));
    if (!tx) throw new Error("empty");
    const salvato = casaOk && await casaCambia(SEZ, d => { d.testo = tx; d.quando = new Date().toISOString(); d.fonte = "plancia"; d.ia = ia; delete d.errore; });
    if (!salvato) MEM.testo = { testo: tx, quando: Date.now() };   // dati della casa non disponibili (Home Assistant da riavviare): lo mostro almeno qui
    toast("✨ " + t("Riassunto aggiornato", "Summary updated"));
  } catch (e) {
    console.warn("nduja riassunto", e);
    const m = spiega(e);
    if (casaOk) casaCambia(SEZ, d => { d.errore = { msg: m, quando: new Date().toISOString() }; }).catch(() => {});
    toast("⚠️ " + t("Riassunto non aggiornato: ", "Summary not updated: ") + m, true);
  } finally { STATO.lavora = false; render(true); }
}
const MEM = { testo: null };

/* ================= leggi ad alta voce ================= */
const puoParlare = () => { try { return "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function"; } catch { return false; } };
const echi = () => prova(() => VISTE.alexaEchi?.() || [], []);
function parlaQui(tx) {
  try {
    const s = window.speechSynthesis;
    if (s.speaking) { s.cancel(); STATO.voce = false; render(); return; }
    const u = new SpeechSynthesisUtterance(tx); u.lang = IT ? "it-IT" : (navigator.language || "en-US"); u.rate = 1;
    const v = s.getVoices().find(x => x.lang?.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase())); if (v) u.voice = v;
    u.onend = u.onerror = () => { STATO.voce = false; render(); };
    STATO.voce = true; s.speak(u); render();
  } catch (e) { toast(t("Questo dispositivo non sa leggere ad alta voce", "This device can't read aloud"), true); }
}
function foglioLeggi() {
  const E = echi(), nomeE = id => prova(() => VISTE.alexaNome(id), nm(id));
  return `<div class="sh-head"><div><h3>🔊 ${t("Leggi il riassunto", "Read the summary")}</h3><div class="small muted">${t("Dove lo leggo?", "Where should I read it?")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack">${puoParlare() ? `<button class="li" data-act="rzVoce" data-id=""><span class="ic">📱</span><div class="tx"><b>${t("Su questo dispositivo", "On this device")}</b><span>${t("Con la voce del browser", "With the browser's voice")}</span></div><span class="st">›</span></button>` : ""}
    ${E.map(id => `<button class="li" data-act="rzVoce" data-id="${esc(id)}"><span class="ic">🗣️</span><div class="tx"><b>${esc(nomeE(id))}</b><span>${t("Con la voce di Alexa", "With Alexa's voice")}</span></div><span class="st">›</span></button>`).join("")}</div>`;
}

/* ================= la scheda ================= */
const lampo = `<span class="rz1sk" aria-hidden="true"><i></i><i></i><i></i></span>`;
/** la scheda: dove = "home" (Home e Colpo d'occhio) */
export function scheda() {
  if (!attiva()) return "";
  const c = contenuto(), m = modo(), adm = isAdmin(), ia = iaScelta();
  const ingr = adm ? `<button class="btn sm rz1cfg" data-act="rsCfg" aria-label="${t("Impostazioni del riassunto", "Summary settings")}">⚙️</button>` : "";
  const testa = `<div class="ch"><h2><span class="rz1i" aria-hidden="true">✨</span> ${t("Riassunto della casa", "Home summary")}</h2>${ingr}</div>`;
  let corpo = "", piede = "";
  if (m === "ia" && !ia) {
    if (!adm) return "";
    corpo = `<p class="rz1v">${t("Per scrivere il riassunto serve un'intelligenza artificiale in Home Assistant (Google Gemini, OpenAI, Anthropic, Ollama…): aggiungila da Impostazioni → Dispositivi e servizi.", "To write the summary you need an AI in Home Assistant (Google Gemini, OpenAI, Anthropic, Ollama…): add one from Settings → Devices & services.")}
      ${t("Oppure mostra qui un testo che hai già, scritto da una tua automazione.", "Or show here a text you already have, written by one of your automations.")}</p>
      <div class="rz1b">${pulsante(IA[0], "pri", true)}<button class="btn sm" data-act="agPassi" data-id="home:riassunto">📋 ${t("Altre IA", "Other AIs")}</button><button class="btn sm" data-act="rsEnt">📝 ${t("Ho già un testo", "I already have a text")}</button></div>`;
    return `<section class="card rz1 vuota">${testa}${corpo}</section>`;
  }
  if (c.stato === "manca") {
    if (!adm) return "";
    return `<section class="card rz1 vuota">${testa}<p class="rz1v">${t("Scegli l'entità con il testo (un input_text o un sensore).", "Pick the entity with the text (an input_text or a sensor).")}</p><div class="rz1b"><button class="btn sm pri" data-act="rsEnt">📝 ${t("Scegli il testo", "Pick the text")}</button></div></section>`;
  }
  if (c.stato === "riavvia" && !MEM.testo) corpo = `<p class="rz1v">${t("Per tenere il riassunto uguale su tutti i dispositivi riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia): l'aggiornamento della plancia ha cambiato anche la parte che salva i dati.", "To keep the summary the same on every device restart Home Assistant (Settings → System → ⏻ Restart): the dashboard update also changed the part that stores the data.")}</p>`;
  else if (c.stato === "caricando") corpo = `<div class="rz1t carica">${lampo}</div>`;
  else if (c.stato === "errore") corpo = `<p class="rz1v">${t("Non riesco a leggere il riassunto da Home Assistant: riprova tra poco.", "I can't read the summary from Home Assistant: try again shortly.")}</p>`;
  const vero = MEM.testo && (!c.quando || MEM.testo.quando > c.quando) ? { ...c, testo: MEM.testo.testo, quando: MEM.testo.quando } : c;
  const { tx, q } = dataInFondo(pulisci(vero.testo || "")), quando = q || vero.quando, cap = capitoli(tx);
  if (!corpo) corpo = STATO.lavora ? `<div class="rz1t carica" role="status">${lampo}<span class="rz1sc">${t("La tua IA sta scrivendo…", "Your AI is writing…")}</span></div>`
    : cap.length ? `<div class="rz1t" ${STATO.voce ? `data-voce="1"` : ""}>${cap.map(k => `<p class="rz1c${k.e ? "" : " no-e"}">${k.e ? `<span class="rz1e" aria-hidden="true">${esc(k.e)}</span>` : ""}<span>${esc(k.tx)}</span></p>`).join("")}</div>`
    : `<p class="rz1v">${m === "ia" ? t("Tocca «Aggiorna» e la tua IA ti scrive in poche righe com'è la casa: meteo, aria, porte e finestre, energia e avvisi.", "Tap «Update» and your AI writes in a few lines how the home is doing: weather, air, doors and windows, energy and alerts.") : t("Il testo è vuoto: aspetta che la tua automazione lo scriva.", "The text is empty: wait for your automation to write it.")}</p>`;
  const fino = bloccatoFino(), blocco = fino > Date.now();
  if (blocco) sveglia(fino);
  const puoAgg = m === "ia" ? !!ia : !!(C().agg && S[C().agg]);
  /* 0.8.21 (#24): con un testo di prima l'errore è una riga piccola («non aggiornato alle 15:00: motivo»), il testo resta; senza testo, l'avviso */
  const qe = c.errore ? Date.parse(c.errore.quando) : NaN;
  const err = m !== "ia" || !c.errore || STATO.lavora ? "" : cap.length
    ? `<p class="rz1ne" role="status">⚠️ ${t("non aggiornato", "not updated")}${isNaN(qe) ? "" : t(" alle ", " at ") + esc(hhmm(qe))}: ${esc(c.errore.msg)}</p>`
    : `<div class="rz1er" role="alert">⚠️ ${t("L'ultimo aggiornamento non è riuscito: ", "The last update failed: ")}${esc(c.errore.msg)}</div>`;
  const leggi = cap.length && !STATO.lavora && (puoParlare() || echi().length) ? `<button class="btn sm ${STATO.voce ? "on" : ""}" data-act="rsLeggi" aria-pressed="${STATO.voce}">${STATO.voce ? "⏹ " + t("Ferma", "Stop") : "🔊 " + t("Leggi", "Read")}</button>` : "";
  piede = `<div class="rz1f"><span class="rz1q">${quando ? "🕒 " + esc(quandoTx(quando)) : ""}${vero.fonte && quando ? " · " + esc(vero.fonte) : ""}</span>
    <span class="rz1b">${puoAgg ? `<button class="btn sm" data-act="rsAgg" ${STATO.lavora || blocco ? "disabled" : ""} title="${blocco && !STATO.lavora ? esc(t("Si può aggiornare di nuovo tra poco", "You can update again shortly")) : ""}">${STATO.lavora ? "⏳" : "↻"} ${t("Aggiorna", "Update")}</button>` : ""}${leggi}</span></div>`;
  return `<section class="card rz1 ${STATO.lavora ? "lavora" : ""}">${testa}${corpo}${err}${piede}</section>`;
}

/* ---------- salvaschermo «La giornata»: la riga che scorre piano ---------- */
/** il testo per il salvaschermo (senza capitoli, con gli emoji): "" se non c'è */
export function testoSalvaschermo() {
  if (!prova(() => attiva() && pronta(), false)) return "";
  const c = contenuto(); if (c.stato !== "ok") return "";
  const vero = MEM.testo && (!c.quando || MEM.testo.quando > c.quando) ? MEM.testo.testo : c.testo;
  return capitoli(dataInFondo(pulisci(vero || "")).tx).map(k => (k.e ? k.e + " " : "") + k.tx).join("   ·   ");
}

/* ================= ⚙️ impostazioni (solo amministratori) ================= */
let ANTE = null;   // anteprima dei dati: { testo } mentre la preparo
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" }));
const haServizio = () => { const s = servizi(); return s ? !!s.nduja_dashboard?.salva_riassunto : null; };
const orari = () => ["mattina", "sera"].map(k => [k, /^\d{2}:\d{2}$/.test(C()[k] || "") ? C()[k] : ""]).filter(([, v]) => v);
/* 🕐 ogni ora (0.8.21): dalle oraDa alle oraA comprese (predefinito 7–23); fuori da quella fascia non aggiorna, così di notte non consuma */
const ORA_DA = 7, ORA_A = 23;
const oraOn = () => C().ora === true;
const oreN = (v, d) => { const n = Math.round(+v); return v !== "" && v != null && n >= 0 && n <= 23 ? n : d; };
const oraDa = () => oreN(C().oraDa, ORA_DA), oraA = () => oreN(C().oraA, ORA_A);
/** l'ora h è nella fascia? (anche se passa la mezzanotte, per esempio dalle 22 alle 2) */
const inFascia = h => oraDa() <= oraA() ? h >= oraDa() && h <= oraA() : h >= oraDa() || h <= oraA();
const hh = n => String(n).padStart(2, "0");
/** c'è almeno un orario automatico */
const automatico = () => oraOn() || orari().length > 0;
const minuti = hm => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
const oreFascia = () => oraDa() <= oraA() ? oraA() - oraDa() + 1 : 24 - oraDa() + oraA() + 1;
function foglio() {
  const c = C(), m = modo(), I = iaDisponibili(), ia = iaScelta(), ck = (on, act, k, n, sub = "", dis = false) => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}" ${dis ? "disabled" : ""} aria-pressed="${on}"><span class="bx"></span><span class="tx"><b>${n}</b>${sub ? `<small>${sub}</small>` : ""}</span></button>`;
  const seg = (L, cur, act) => `<div class="seg">${L.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}">${n}</button>`).join("")}</div>`;
  const P = piano(), disp = { meteo: !!weatherEnt(), giardino: !!P.giardino || !argOn("giardino"), aria: !!P.aria || !argOn("aria"), energia: !!P.energia || !argOn("energia"), casa: true, agenda: calendari().length > 0, persone: ents("person").length > 0,
    carburante: !!prova(() => modulo("carburante").principale(), null) };
  const nessuna = t("non c'è in casa", "not in your home");
  const corpoIA = !I.length ? `<div class="note1">${t("In Home Assistant non c'è ancora un'IA. Aggiungine una (Google Gemini ha un piano gratuito; anche OpenAI, Anthropic o Ollama sul tuo computer) da Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione. Poi torna qui.", "There's no AI in Home Assistant yet. Add one (Google Gemini has a free tier; also OpenAI, Anthropic or Ollama on your own computer) from Settings → Devices & services → ＋ Add integration. Then come back here.")}
      <div class="rz1b" style="margin-top:8px">${pulsanti(IA)}</div></div>`
    : `<div class="fl1">🤖 ${t("Quale IA", "Which AI")}</div><div class="stack">${I.map(id => `<button class="li ${id === ia ? "sel1" : ""}" data-act="rsIA" data-id="${esc(id)}"><span class="ic">${id.startsWith("ai_task.") ? "✨" : "💬"}</span><div class="tx"><b>${esc(nomeIA(id))}</b><span>${id.startsWith("ai_task.") ? t("Compito IA (ai_task.generate_data)", "AI task (ai_task.generate_data)") : t("Agente di conversazione (conversation.process)", "Conversation agent (conversation.process)")} · ${esc(id)}</span></div>${id === ia ? `<span class="st">✓</span>` : ""}</button>`).join("")}</div>
    <div class="fl1">🗣️ ${t("Tono", "Tone")}</div>${seg(TONI(), tono(), "rsTono")}
    <div class="fl1">📏 ${t("Lunghezza", "Length")}</div>${seg(LUNG(), lung(), "rsLung")}
    <p class="small muted rz1n">${lung() === "medio" ? t("Fino a 4 frasi.", "Up to 4 sentences.") : t("Fino a 3 frasi brevi.", "Up to 3 short sentences.")}</p>
    <div class="fl1">📋 ${t("Di cosa parla", "What it covers")}</div><div class="cks1">${ARG().map(([k, e, n]) => ck(argOn(k) && disp[k], "rsArg", k, e + " " + n, !disp[k] ? nessuna : k === "agenda" || k === "persone" ? t("spento se non lo scegli", "off unless you choose it") : k === "carburante" ? t(`spento se non lo scegli · solo quando costa più o meno del solito (oltre il ${fnum(prova(() => modulo("carburante").sogliaTrend(), 2), 1)}%)`, `off unless you choose it · only when it costs more or less than usual (beyond ${fnum(prova(() => modulo("carburante").sogliaTrend(), 2), 1)}%)`) : "", !disp[k])).join("")}</div>
    ${argOn("aria") && P.aria ? `<div class="row rz1tm"><label class="fld1"><span>🌡️ ${t("Stanze fredde sotto (°C)", "Rooms cold below (°C)")}</span><input type="number" inputmode="decimal" min="5" max="30" step="0.5" value="${tMin()}" data-chg="rsTmin"></label>
      <label class="fld1"><span>🌡️ ${t("Stanze calde sopra (°C)", "Rooms warm above (°C)")}</span><input type="number" inputmode="decimal" min="15" max="40" step="0.5" value="${tMax()}" data-chg="rsTmax"></label></div>
      <p class="small muted rz1n">${t(`Racconta solo quello che è fuori posto: temperature fuori da questo intervallo, CO2 sopra ${ariaSoglie().co2} ppm e umidità fuori da ${ariaSoglie().hum[0]}–${ariaSoglie().hum[1]}% (le soglie della pagina Aria).`, `It only mentions what's off: temperatures outside this range, CO2 above ${ariaSoglie().co2} ppm and humidity outside ${ariaSoglie().hum[0]}–${ariaSoglie().hum[1]}% (the Air page thresholds).`)}</p>` : ""}
    <div class="fl1">⏰ ${t("Quando", "When")}</div>
    <p class="small muted rz1n">${t("Sempre con un tocco su «Aggiorna». Se scegli un orario creo in Home Assistant l'automazione «'Nduja · riassunto»: prepara il riassunto anche a plancia chiusa e lo salva per tutti i dispositivi.", "Always with a tap on «Update». If you pick a time I create the «'Nduja · summary» automation in Home Assistant: it prepares the summary even with the dashboard closed and saves it for every device.")}</p>
    <div class="row rz1tm">${[["mattina", "☀️ " + t("Ogni mattina", "Every morning"), "07:00"], ["sera", "🌙 " + t("Ogni sera", "Every evening"), "19:30"]].map(([k, n, d]) => `<div class="rz1or">${ck(!!c[k], "rsOra", k, n)}<input type="time" value="${esc(c[k] || d)}" data-chg="rsOraV" data-k="${k}" ${c[k] ? "" : "disabled"} aria-label="${esc(n)}"></div>`).join("")}</div>
    <div class="rz1or rz1oo">${ck(oraOn(), "rsOgniOra", "ora", "🕐 " + t("Ogni ora", "Every hour"))}
      <span class="rz1fs"><label class="rz1fa"><span>${t("dalle", "from")}</span><select data-chg="rsOraDa" ${oraOn() ? "" : "disabled"} aria-label="${t("Ogni ora: dalle", "Every hour: from")}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === oraDa() ? "selected" : ""}>${hh(h)}:00</option>`).join("")}</select></label>
      <label class="rz1fa"><span>${t("alle", "to")}</span><select data-chg="rsOraA" ${oraOn() ? "" : "disabled"} aria-label="${t("Ogni ora: alle", "Every hour: to")}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === oraA() ? "selected" : ""}>${hh(h)}:00</option>`).join("")}</select></label></span></div>
    ${oraOn() ? `<p class="small muted rz1n">${t(`Un riassunto a ogni ora piena, dalle ${hh(oraDa())}:00 alle ${hh(oraA())}:00 (${oreFascia()} al giorno): fuori da questa fascia non aggiorna, così di notte non consuma.`, `A summary on every full hour, from ${hh(oraDa())}:00 to ${hh(oraA())}:00 (${oreFascia()} a day): outside this window it doesn't update, so it uses nothing at night.`)}${orari().some(([, v]) => inFascia(+v.slice(0, 2))) ? " " + t("Gli orari di mattina e sera dentro la fascia non servono più: li copre «ogni ora».", "Morning and evening times inside the window aren't needed: «every hour» covers them.") : ""}</p>` : ""}
    ${automatico() && haServizio() === false ? `<div class="note1">⚠️ ${t("Per gli orari riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia): l'aggiornamento ha aggiunto il servizio che salva il riassunto. Appena riavviato, l'automazione si crea da sola.", "For the schedule restart Home Assistant (Settings → System → ⏻ Restart): the update added the service that saves the summary. Once restarted, the automation is created by itself.")}</div>` : ""}
    ${automatico() && S[autId()] ? `<p class="small muted rz1n">✓ ${t("Automazione «'Nduja · riassunto» attiva", "«'Nduja · summary» automation on")}${attr(autId(), "last_triggered") ? " · " + t("ultima volta ", "last ran ") + esc(quandoTx(Date.parse(attr(autId(), "last_triggered")))) : ""}. ${t(`Al massimo un riassunto automatico ogni ${AUTO_MIN} minuti.`, `At most one automatic summary every ${AUTO_MIN} minutes.`)}</p>` : ""}
    <div class="fl1">✍️ ${t("Aggiungi qualcosa per l'IA", "Add something for the AI")}</div>
    <textarea class="rz1x" rows="2" maxlength="${MAX_EXTRA}" data-chg="rsExtra" placeholder="${esc(t("es. di' anche com'è il meteo di oggi", "e.g. also say what today's weather is like"))}" aria-label="${esc(t("Aggiungi qualcosa per l'IA", "Add something for the AI"))}">${esc(c.extra || "")}</textarea>
    <p class="small muted rz1n">${t(`Facoltativo, al massimo ${MAX_EXTRA} caratteri: va in fondo alla richiesta, sia per «Aggiorna» sia agli orari.`, `Optional, up to ${MAX_EXTRA} characters: it goes at the end of the request, both for «Update» and on schedule.`)}</p>
    <p class="small muted rz1n">${t("L'automazione la scrive la plancia: le modifiche fatte a mano in Home Assistant si perdono, scrivi qui cosa vuoi in più.", "The dashboard writes the automation: changes made by hand in Home Assistant are lost, write here what else you want.")}</p>
    <div class="fl1">🔒 ${t("Costi e privacy", "Cost and privacy")}</div>
    <p class="small muted rz1n">${t("Ogni riassunto è una richiesta alla tua IA (può costare, se è a pagamento). I dati della casa vanno solo al servizio che hai scelto in Home Assistant: valori, nomi delle stanze, delle piante e dei dispositivi; i nomi delle persone e gli impegni solo se li scegli. Dopo ogni «Aggiorna» si aspetta un minuto.", "Each summary is a request to your AI (it may cost, if it's a paid plan). The home data only goes to the service you chose in Home Assistant: values and the names of rooms, plants and devices; people's names and events only if you choose them. After each «Update» there's a one-minute wait.")}</p>
    <details class="rz1d" ${ANTE ? "open" : ""}><summary data-act="rsAnte">👁️ ${t("Vedi cosa mando all'IA", "See what I send to the AI")}</summary>${ANTE ? `<pre class="rz1pre">${esc(ANTE.testo)}</pre>` : `<p class="small muted">${t("Lo preparo…", "Preparing it…")}</p>`}</details>`;
  const ent = c.ent && S[c.ent], attrs = ent ? Object.entries(S[c.ent].attributes || {}).filter(([k, v]) => typeof v === "string" && !/^(friendly_name|icon|entity_picture|unit_of_measurement|device_class|state_class|attribution|pattern|mode|options)$/.test(k)).map(([k]) => k).concat(c.attr && !(c.attr in (S[c.ent].attributes || {})) ? [c.attr] : []) : [];
  const corpoTesto = `<div class="fl1">📝 ${t("Il testo", "The text")}</div>
    <button class="li" data-act="rsEnt"><span class="ic">📝</span><div class="tx"><b>${ent ? esc(nm(c.ent)) : t("Scegli l'entità", "Pick the entity")}</b><span>${ent ? esc(c.ent) : t("Un input_text o un sensore che la tua automazione riempie", "An input_text or a sensor your automation fills")}</span></div><span class="st">›</span></button>
    ${ent && c.ent.startsWith("sensor.") || (ent && attrs.length) ? `<label class="fld1" style="margin-top:10px"><span>${t("Dove sta il testo", "Where the text is")}</span><select data-chg="rsAttr"><option value="">${t("Lo stato dell'entità (fino a 255 caratteri)", "The entity's state (up to 255 characters)")}</option>${attrs.map(a => `<option value="${esc(a)}" ${c.attr === a ? "selected" : ""}>${t("Attributo ", "Attribute ")}«${esc(a)}»</option>`).join("")}</select></label>
      <p class="small muted rz1n">${t("Per i testi lunghi metti il riassunto in un attributo di un sensore modello (lo stato si ferma a 255 caratteri).", "For long texts put the summary in an attribute of a template sensor (the state stops at 255 characters).")}</p>` : ""}
    <div class="fl1">↻ ${t("«Aggiorna» esegue", "«Update» runs")}</div>
    <button class="li" data-act="rsAggScegli"><span class="ic">▶️</span><div class="tx"><b>${c.agg && S[c.agg] ? esc(nm(c.agg)) : t("Niente (solo lettura)", "Nothing (read only)")}</b><span>${c.agg && S[c.agg] ? esc(c.agg) : t("L'automazione o lo script che rigenera il testo", "The automation or script that rebuilds the text")}</span></div><span class="st">›</span></button>`;
  return `<div class="sh-head"><div><h3>✨ ${t("Riassunto della casa", "Home summary")}</h3><div class="small muted">${t("Vale per tutta la casa.", "It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="rz1s"><div class="cks1 rz1on">${ck(accesa(), "rsOn", "on", t("Mostra la scheda", "Show the card"), t("In cima alla Home, nel Colpo d'occhio (＋ Aggiungi → blocchi) e nel salvaschermo «La giornata»", "At the top of Home, in Glance (＋ Add → blocks) and in the «Your day» screensaver"))}</div>
    <div class="fl1">${t("Da dove arriva il testo", "Where the text comes from")}</div>${seg([["ia", "✨ " + t("Lo prepara la plancia", "The dashboard writes it")], ["testo", "📝 " + t("Testo che hai già", "A text you already have")]], m, "rsModo")}
    <p class="small muted rz1n">${m === "ia" ? t("La plancia raccoglie i dati della casa e li manda alla tua IA di Home Assistant, che scrive poche frasi con un emoji per argomento.", "The dashboard collects the home data and sends it to your Home Assistant AI, which writes a few sentences with an emoji per topic.") : t("Mostra il testo di un'entità che riempi già tu (per esempio con un'automazione e Gemini). La plancia lo divide in capitoli dagli emoji.", "Shows the text of an entity you already fill (for example with an automation and Gemini). The dashboard splits it into chapters by its emoji.")}</p>
    ${m === "ia" ? corpoIA : corpoTesto}</div>`;
}

/* ================= l'automazione degli orari ================= */
const autId = () => { const L = idsDi("automation"); return L.find(e => attr(e, "id") === AUT) || null; };
const vuoleAut = () => accesa() && modo() === "ia" && !!iaScelta() && automatico();
/** la configurazione dell'automazione «'Nduja · riassunto» */
function automazione() {
  const ia = iaScelta(), D = datiModello(), msg = istruzioni() + "\n" + D.testo;
  const chiedi = ia.startsWith("ai_task.") ? { action: "ai_task.generate_data", data: { task_name: "'Nduja · " + t("riassunto", "summary"), instructions: msg, entity_id: ia }, response_variable: "risposta", continue_on_error: true }
    : { action: "conversation.process", data: { text: msg, agent_id: ia, language: IT ? "it" : "en" }, response_variable: "risposta", continue_on_error: true };
  const TX = ia.startsWith("ai_task.") ? "(risposta.data | default('') | string)" : "((risposta.response.speech.plain.speech | default('')) if risposta.response.response_type | default('') != 'error' else '')";
  const ERR = ia.startsWith("ai_task.") ? `${JSON.stringify(t("l'IA non ha risposto: guarda il registro di Home Assistant.", "the AI didn't answer: check the Home Assistant log."))}` : `(risposta.response.speech.plain.speech | default(${JSON.stringify(t("l'IA non ha risposto", "the AI didn't answer"))}) if risposta is defined else ${JSON.stringify(t("l'IA non ha risposto: guarda il registro di Home Assistant.", "the AI didn't answer: check the Home Assistant log."))})`;
  return { id: AUT, alias: "'Nduja · " + t("riassunto", "summary"),
    description: t("Creata da 'Nduja Dashboard (✨ Riassunto della casa): agli orari scelti chiede il riassunto alla tua IA e lo salva nella plancia. Si cambia dalla plancia.", "Created by 'Nduja Dashboard (✨ Home summary): at the chosen times it asks your AI for the summary and saves it in the dashboard. Change it from the dashboard."),
    /* con «ogni ora» gli orari di mattina e sera dentro la fascia sono già coperti: restano solo quelli fuori (niente doppioni nella stessa ora) */
    triggers: [...(oraOn() ? [{ trigger: "time_pattern", minutes: 0, id: "ogni_ora" }] : []),
      ...orari().filter(([, v]) => !oraOn() || !inFascia(+v.slice(0, 2))).map(([k, v]) => ({ trigger: "time", at: v + ":00", id: k }))],
    conditions: [{ condition: "template", value_template: `{% set u = this.attributes.last_triggered if this is defined and this.attributes is defined else none %}{{ u is none or (as_timestamp(now()) - as_timestamp(u, 0)) > ${AUTO_MIN * 60} }}` },
      /* la fascia vale solo per l'ora piena (mattina e sera, se fuori fascia, passano lo stesso); «before» è escluso: :01 tiene l'ultima ora */
      ...(oraOn() ? [{ condition: "or", conditions: [{ condition: "not", conditions: [{ condition: "trigger", id: "ogni_ora" }] },
        { condition: "time", after: hh(oraDa()) + ":00:00", before: hh(oraA()) + ":00:01" }] }] : [])],
    actions: [...D.pre, chiedi,
      { if: [{ condition: "template", value_template: `{{ risposta is defined and ${TX} | trim != '' }}` }],
        then: [{ action: "nduja_dashboard.salva_riassunto", data: { testo: `{{ ${TX} | trim }}` } }],
        else: [{ action: "nduja_dashboard.salva_riassunto", data: { errore: `{{ ${ERR} }}` } }] }],
    mode: "single", max_exceeded: "silent" };
}
/** impronta dell'automazione, per sapere se va riscritta */
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.triggers, cfg.conditions, cfg.actions])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie l'automazione quando cambiano le scelte o le entità della casa (solo amministratori, nella loro lingua) */
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;   // una scelta cambiata mentre scrivo: riallineo appena finisco
  if (!isAdmin() || scrivendo || ESEMPIO && !forza) return;
  try { await allinea0(forza); } finally { if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  if (!forza && Date.now() - provato < 60e3) return;
  provato = Date.now();
  const c = C(), esiste = !!autId() || !!c.firma;
  if (!vuoleAut()) {
    if (!esiste) return;
    scrivendo = true;
    try { await api("DELETE", "/api/config/automation/config/" + AUT).catch(() => {}); if (c.firma) await salvaC(r => { delete r.firma; delete r.lingua; }); }
    finally { scrivendo = false; }
    return;
  }
  if (!forza && c.lingua && c.lingua !== (IT ? "it" : "en")) return;   // l'ha salvata un amministratore in un'altra lingua: non la cambio io
  const sv = (forza ? null : servizi()) || await ws({ type: "get_services" }).catch(() => null);
  if (!sv?.nduja_dashboard?.salva_riassunto) return;   // Home Assistant non ancora riavviato dopo l'aggiornamento
  await caricaModuli();
  const cfg = automazione(), f = firma(cfg);
  if (!forza && f === c.firma && autId()) return;
  scrivendo = true;
  try {
    await api("POST", "/api/config/automation/config/" + AUT, cfg);
    if (!autId()) etichettaNduja(autId);
    await salvaC(r => { r.firma = f; r.lingua = IT ? "it" : "en"; });
  } catch (e) { console.warn("nduja riassunto automazione", e); if (forza) toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
  finally { scrivendo = false; }
}
/** cambia una scelta e poi allinea l'automazione */
const scelta = (fn, msg) => salvaC(fn, msg).then(() => { ANTE = null; return allinea(true); });

/* ================= azioni ================= */
Object.assign(ACT, {
  rsAgg: () => aggiorna(),
  rsCfg: () => { ANTE = null; uncache("services"); openSheet(foglio); },
  rsLeggi: () => {
    const c = contenuto(), tx = perVoce(dataInFondo(pulisci((MEM.testo && (!c.quando || MEM.testo.quando > c.quando) ? MEM.testo.testo : c.testo) || "")).tx);
    if (!tx) return;
    if (STATO.voce) { try { speechSynthesis.cancel(); } catch {} STATO.voce = false; return render(); }
    if (echi().length) return openSheet(foglioLeggi);
    parlaQui(tx);
  },
  rzVoce: el => {
    const id = el.dataset.id, c = contenuto(), tx = perVoce(dataInFondo(pulisci((MEM.testo && (!c.quando || MEM.testo.quando > c.quando) ? MEM.testo.testo : c.testo) || "")).tx);
    closeSheet(); if (!tx) return;
    if (!id) return parlaQui(tx);
    prova(() => VISTE.alexaParla(tx, [id]), null);
  },
  rsOn: () => scelta(r => { r.on = !accesa(); }, accesa() ? "✨ " + t("Riassunto nascosto", "Summary hidden") : "✨ " + t("Riassunto acceso", "Summary on")),
  rsModo: el => scelta(r => { r.modo = el.dataset.v; }),
  rsIA: el => scelta(r => { r.ia = el.dataset.id; }, "🤖 " + nomeIA(el.dataset.id)),
  rsTono: el => scelta(r => { if (el.dataset.v === "semplice") delete r.tono; else r.tono = el.dataset.v; }),
  rsLung: el => scelta(r => { if (el.dataset.v === "breve") delete r.lung; else r.lung = el.dataset.v; }),
  rsArg: el => { const k = el.dataset.k; scelta(r => { const a = r.arg = { ...(r.arg || {}) }, v = !argOn(k); if (v === !ARG_OFF.includes(k)) delete a[k]; else a[k] = v; if (!Object.keys(a).length) delete r.arg; }); },
  rsOra: el => { const k = el.dataset.k, d = k === "mattina" ? "07:00" : "19:30";
    if (C()[k]) return scelta(r => { delete r[k]; }, "⏰ " + t("Orario tolto", "Time removed"));
    const altro = C()[k === "mattina" ? "sera" : "mattina"];
    if (altro && Math.abs(minuti(altro) - minuti(d)) < AUTO_MIN) return toast(t(`Tra i due orari servono almeno ${AUTO_MIN} minuti`, `The two times must be at least ${AUTO_MIN} minutes apart`), true);
    scelta(r => { r[k] = d; }, "⏰ " + d); },
  rsAnte: el => { if (ANTE) { ANTE = null; return render(); } ANTE = { testo: "" }; richiesta().then(x => { ANTE = { testo: x }; render(); }).catch(e => { ANTE = { testo: String(e) }; render(); }); },
  rsEnt: () => scegli({ titolo: "📝 " + t("Il testo del riassunto", "The summary text"), sotto: t("Un input_text o un sensore con il testo (anche in un attributo).", "An input_text or a sensor with the text (also in an attribute)."), auto: false, attuale: C().ent || null,
    filtro: id => /^(input_text|sensor|text)\./.test(id) && id !== "sensor.nduja_riassunto",   // il sensore della plancia è già questo riassunto
    onPick: id => id && scelta(r => { r.ent = id; r.modo = "testo"; delete r.attr; if (r.on === false) delete r.on; }, "📝 " + nm(id)).then(() => openSheet(foglio)) }),
  rsAggScegli: () => scegli({ titolo: "↻ " + t("«Aggiorna» esegue", "«Update» runs"), sotto: t("L'automazione o lo script che rigenera il testo. «Nessuno»: la scheda mostra solo il testo.", "The automation or script that rebuilds the text. «None»: the card just shows the text."), auto: false, attuale: C().agg || null, nessuno: true,
    filtro: id => /^(automation|script)\./.test(id),
    onPick: id => scelta(r => { if (id && id !== "none") r.agg = id; else delete r.agg; }).then(() => openSheet(foglio)) }),
});
ACT.rsOgniOra = () => scelta(r => { if (r.ora) { delete r.ora; } else r.ora = true; }, oraOn() ? "🕐 " + t("Ogni ora: spento", "Every hour: off") : "🕐 " + t(`Ogni ora dalle ${hh(oraDa())} alle ${hh(oraA())}`, `Every hour from ${hh(oraDa())} to ${hh(oraA())}`));
CHG.rsOraDa = el => { const v = oreN(el.value, ORA_DA); if (v === oraA()) { el.value = oraDa(); return toast(t("«Dalle» e «alle» devono essere diverse", "«From» and «to» must be different"), true); } scelta(r => { if (v === ORA_DA) delete r.oraDa; else r.oraDa = v; }, "🕐 " + hh(v) + ":00"); };
CHG.rsOraA = el => { const v = oreN(el.value, ORA_A); if (v === oraDa()) { el.value = oraA(); return toast(t("«Dalle» e «alle» devono essere diverse", "«From» and «to» must be different"), true); } scelta(r => { if (v === ORA_A) delete r.oraA; else r.oraA = v; }, "🕐 " + hh(v) + ":00"); };
CHG.rsExtra = el => { const v = String(el.value || "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_EXTRA);
  if (v === (C().extra || "")) return;
  scelta(r => { if (v) r.extra = v; else delete r.extra; }, "✍️ " + (v ? t("Richiesta in più salvata", "Extra request saved") : t("Richiesta in più tolta", "Extra request removed"))); };
CHG.rsAttr = el => scelta(r => { if (el.value) r.attr = el.value; else delete r.attr; });
CHG.rsTmin = el => { const v = lim(el.value, 5, 30, 18); if (v >= tMax()) return toast(t("Deve essere sotto la temperatura «calda»", "It must be below the «warm» temperature"), true); scelta(r => { if (v === 18) delete r.tmin; else r.tmin = v; }, "🌡️ " + fnum(v) + "°"); };
CHG.rsTmax = el => { const v = lim(el.value, 15, 40, 26); if (v <= tMin()) return toast(t("Deve essere sopra la temperatura «fredda»", "It must be above the «cold» temperature"), true); scelta(r => { if (v === 26) delete r.tmax; else r.tmax = v; }, "🌡️ " + fnum(v) + "°"); };
CHG.rsOraV = el => { const k = el.dataset.k, v = el.value; if (!/^\d{2}:\d{2}$/.test(v)) return;
  const altro = C()[k === "mattina" ? "sera" : "mattina"];
  if (altro && Math.abs(minuti(altro) - minuti(v)) < AUTO_MIN) { el.value = C()[k] || ""; return toast(t(`Tra i due orari servono almeno ${AUTO_MIN} minuti`, `The two times must be at least ${AUTO_MIN} minutes apart`), true); }
  scelta(r => { r[k] = v; }, "⏰ " + v); };

/* ================= dove si vede ================= */
HOME_EXTRA.riassunto = { title: () => t("Riassunto della casa", "Home summary"), cima: true, cfg: "rsCfg", show: attiva,
  render: () => { allinea(); return scheda(); },
  richiede: { icona: "✨", manca: () => isAdmin() && C().on !== false && !iaDisponibili().length && !(C().ent && S[C().ent]),
    cosa: t("Poche righe su com'è la casa adesso, scritte dalla tua intelligenza artificiale: meteo, aria delle stanze, porte e finestre, energia e avvisi, con un consiglio pratico. Anche letto ad alta voce.", "A few lines on how your home is doing, written by your AI: weather, room air, doors and windows, energy and alerts, with practical advice. It can be read aloud too."),
    serve: t("Un'IA in Home Assistant (Google Gemini, OpenAI, Anthropic, Ollama…), oppure un testo che una tua automazione scrive già in un input_text o in un sensore.", "An AI in Home Assistant (Google Gemini, OpenAI, Anthropic, Ollama…), or a text one of your automations already writes to an input_text or a sensor."),
    integ: IA,
    passi: [t("Torna nella Home: la scheda ✨ compare da sola. Tocca «Aggiorna».", "Back on Home the ✨ card shows up by itself. Tap «Update».")],
    scegli: ["rsEnt", t("Ho già un testo: sceglilo", "I already have a text: pick it")],
    anteprima: [["☀️", t("Oggi nuvoloso, minima 2° e massima 7°", "Cloudy today, low 2° and high 7°"), "", "", 0], ["🏠", t("CO2 alta in soggiorno: arieggia", "High CO2 in the living room: air it"), "", "", 0]] } };
