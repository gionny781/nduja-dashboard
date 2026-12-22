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
   0.8.34: niente ripetizioni (il riassunto di prima e una «firma» per argomento: gli argomenti uguali vanno all'IA con «(uguale a prima)»), momento del
   giorno, avvisi col tempo (⚠️ in cima: aperti da troppo, luci, elettrodomestici finiti, consumo strano), ⚽ squadra, 🏎️ Formula 1, 🗑️ raccolta, 🎂 ricorrenze,
   ☀️ fotovoltaico rispetto al solito, 🌡️ stazione di casa. Le stesse cose fa l'automazione (variabile nduja_dati; tools/mock/riassunto_jinja.py).
   LAYOUT.riassunto = { on, modo, ent, attr, agg, ia, tono, lung, arg: { k: bool }, tmin, tmax, mattina, sera, ora, oraDa, oraA, extra, firma, lingua,
     av: { aperti|luci|elettro|consumo: false }, so: { garage, cancello, porta, finestra, luci, elettro, pvW }, staz: false, pv: false }
   sezione «riassunto» = { testo, quando, fonte: "plancia"|"auto", ia, errore: { msg, quando }, chiesto, firme: { argomento: firma } } */
import { S, REG, ACT, CHG, UI, LAYOUT, HOME_EXTRA, AREAS, VISTE, IT, t, LOC, esc, fnum, nm, nmHA, ok, val, attr, unit, watts, W, ents, idsDi, idsArea, deviceClass, areasSorted,
  roomTemp, roomTempSrc, openings, isOn, weatherEnt, WX, tempFuori, forecast, svc, svcResp, ws, api, cached, uncache, toast, openSheet, closeSheet, render,
  isAdmin, myHA, linkBtn, etichettaNduja, hhmm, ESEMPIO } from "./core.js";
import { casa, casaCambia, casaErrore } from "./casa.js";
import { cambia, scegli } from "./edit.js";
import { calendari, eventi, inizio, allDay, nelGiorno, perAgenda } from "./agenda.js";
import { avvisi } from "./avvisi.js";
import { batterie, nomeBreve } from "./batterie.js";
import { IA, pulsante, pulsanti, mancaInteg } from "./integrazioni.js";
import { fonti as fontiRaccolta } from "./raccolta.js";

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
const SERVONO = ["meteo", "piante", "irrigazione", "aria", "energia", "carburante", "elettrodomestici", "squadra", "formula1"];
/** prima di preparare i dati: tutte le pagine che servono caricate (la prima volta arrivano dopo la Home), e la Casa 3D per i cancelli (0.8.34) */
const caricaModuli = () => Promise.all([...SERVONO.map(n => n in MOD && MOD[n] ? MOD[n] : import(`./pages/${n}.js`).then(m => (MOD[n] = m)).catch(() => null)),
  MOD.c3d ? null : import("./casa3d/dati.js").then(m => { MOD.c3d = m; return m.D.caricato ? null : m.carica().catch(() => null); }).catch(() => null)]);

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
const ARGOMENTI = new Set(["☀", "💧", "🏠", "⚡", "🔔", "📅", "👥", "⛽", "🌧", "🌦", "⛅", "🌤", "☁", "❄", "🌱", "🪴", "🌿", "🌡", "🫧", "🪟", "🚪", "🔋", "🪫", "🧺", "⚠", "✅", "🌙", "💨", "🌫", "⛈", "🔥", "⚽", "🏎", "🗑", "🎂", "💡", "📈"]);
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
  ["persone", "👥", t("Chi è in casa, con i nomi", "Who's home, with names")], ["carburante", "⛽", t("Prezzi del carburante", "Fuel prices")],
  ["squadra", "⚽", t("Squadra del cuore", "Favourite team")], ["f1", "🏎️", t("Formula 1", "Formula 1")],
  ["raccolta", "🗑️", t("Raccolta differenziata di domani", "Tomorrow's waste collection")], ["ricorrenze", "🎂", t("Compleanni e ricorrenze", "Birthdays and anniversaries")]];
/* spenti finché non li scegli: agenda e persone dicono nomi e impegni; il carburante (0.8.13) e quelli della 0.8.34 interessano solo a chi li sceglie */
const ARG_OFF = ["agenda", "persone", "carburante", "squadra", "f1", "raccolta", "ricorrenze"];
export const argOn = k => { const a = C().arg?.[k]; return a != null ? !!a : !ARG_OFF.includes(k); };
/* 🔔 avvisi col tempo (0.8.34): dentro l'argomento 🔔, ognuno si spegne a parte (LAYOUT.riassunto.av = { k: false }); soglie in LAYOUT.riassunto.so */
const AV = () => [["aperti", "🚪", t("Aperti da troppo: garage, cancelli, porte e finestre", "Open too long: garage, gates, doors and windows")],
  ["luci", "💡", t("Luci accese senza nessuno o con il sole", "Lights on with nobody around or in full sun")],
  ["elettro", "🧺", t("Lavatrice, asciugatrice e lavastoviglie che hanno finito", "Washer, dryer and dishwasher that are done")],
  ["consumo", "📈", t("Consumo strano (il doppio del solito a quest'ora)", "Unusual consumption (twice the usual for this hour)")]];
export const avOn = k => C().av?.[k] !== false;
const SO0 = { garage: 15, cancello: 15, porta: 20, finestra: 30, luci: 30, elettro: 15, pvW: 1000 };
const SO_LIM = { pvW: [100, 20000] };
const soglia = k => { const [a, b] = SO_LIM[k] || [1, 720], v = Math.round(+(C().so || {})[k]); return v >= a && v <= b ? v : SO0[k]; };
/* ☀️ fotovoltaico dentro ⚡ (acceso di base) e 🌡️ meteo di oggi dalla stazione di casa (#34, acceso di base se c'è la stazione) */
const pvOn = () => C().pv !== false, stazOn = () => C().staz !== false;
const lim = (v, a, b, d) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isNaN(n) ? d : Math.max(a, Math.min(b, n)); };
const tMin = () => lim(C().tmin, 5, 30, 18), tMax = () => lim(C().tmax, 15, 40, 26);
const ariaSoglie = () => { const A = modulo("aria"); return { co2: prova(() => A.soglie("co2")[1], 1000), hum: prova(() => { const s = A.soglie("hum"); return [s[2], s[3]]; }, [35, 65]) }; };
const nomeStanza = a => AREAS[a]?.name || "";
const pulito = s => String(s ?? "").replace(/[{}%#]/g, "").replace(/\s+/g, " ").trim();
const stessoNome = s => pulito(s).slice(0, 60);
/* nei dati della plancia non serve togliere i segni dei modelli di Home Assistant */
const testoJS = s => String(s ?? "").replace(/\s+/g, " ").trim();
const nomeJS = s => testoJS(s).slice(0, 60);

/* ---------- pezzi comuni (0.8.34): durate, giorni, momento del giorno, firme ---------- */
const APERTO = ["on", "open", "opening"];
const FINE_EL = ["finish", "finished", "end", "ended", "complete", "completed", "done", "fine", "finito", "programended", "cyclefinished", "cyclecomplete"];
const RICORR = "compleann|birthday|anniversar|onomastic|ricorrenz";
const minutiDa = iso => { const q = Date.parse(iso); return isNaN(q) ? 0 : Math.max(0, Math.floor((Date.now() - q) / 6e4)); };
const durTx = m => m === 1 ? "1" + t(" minuto", " minute") : m < 60 ? m + t(" minuti", " minutes") : m < 120 ? t("1 ora", "1 hour") : Math.floor(m / 60) + t(" ore", " hours");
/** quanto è grave un «aperto da»: cambia solo quando peggiora (meno di 1 ora, 1, 2, 4, 8 ore) */
const fasciaMin = m => m < 60 ? 0 : m < 120 ? 1 : m < 240 ? 2 : m < 480 ? 3 : 4;
const hm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const glTx = ms => { const g = giornoDi(ms), o = giornoDi(Date.now()); return g === o ? t("oggi", "today") : g === giornoDi(o + 30 * 36e5) ? t("domani", "tomorrow") : GIORNI()[(new Date(ms).getDay() + 6) % 7]; };
const recente = ms => { const g = giornoDi(ms), o = giornoDi(Date.now()); return g === o || (g === giornoDi(o - 12 * 36e5) && new Date().getHours() < 12); };
const isoG = ms => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const momento = h => h >= 6 && h < 11 ? "mattina" : h >= 11 && h < 18 ? "giorno" : h >= 18 && h < 23 ? "sera" : "notte";
const MOM = () => ({ mattina: t("mattina: comincia dal meteo di oggi, dagli impegni e dalla partita se si gioca oggi", "morning: start with today's weather, the events and the match if it's today"),
  giorno: t("giorno: prima le novità, l'energia e gli avvisi", "daytime: news first, then energy and alerts"),
  sera: t("sera: cosa è rimasto aperto o acceso, com'è domani, la partita della sera", "evening: what's still open or on, what tomorrow looks like, tonight's match"),
  notte: t("notte: solo gli avvisi veri, in una frase sola; se non ce ne sono, una frase tranquilla", "night: only real alerts, in a single sentence; if there are none, one calm sentence") });
const UG = () => t(" (uguale a prima)", " (same as before)");
/** la firma di un argomento: solo lettere (e cifre se contano), così «16,5°» e «16.5°» o un minuto in più non la cambiano */
const firmaN = (x, cifre = true) => String(x ?? "").toLowerCase().replace(cifre ? /[^a-z0-9à-ÿ]+/g : /[^a-zà-ÿ]+/g, "").slice(0, 200);
/* ordine nei dati: gli avvisi col tempo (⚠️) in cima. Le firme: «testo» = le righe senza numeri, «tutto» = le righe intere, le altre le scrive l'argomento */
const ORD = ["avv", "meteo", "giardino", "aria", "energia", "casa", "agenda", "ricorrenze", "raccolta", "squadra", "f1", "persone", "carburante"];
const FIRMA_TESTO = ["giardino", "aria", "casa", "persone", "carburante"], FIRMA_TUTTO = ["agenda", "ricorrenze", "raccolta", "f1"];
const msDi = v => typeof v === "number" ? (v < 1e11 ? v * 1000 : v) : Date.parse(v);

/** l'apertura: garage | cancello | porta | finestra (null = non la seguo) */
function tipoApertura(id) {
  const d = deviceClass(id), s = id + " " + nm(id);
  if (id.startsWith("cover.")) return d === "garage" ? "garage" : d === "gate" ? "cancello" : null;
  if (d === "garage_door") return "garage";
  if (/cancell|\bgate\b|pedonal/i.test(s)) return "cancello";
  if (d === "window" || /finestr|window|lucernar/i.test(s)) return "finestra";
  return d === "door" || d === "opening" ? "porta" : null;
}
/** porte, finestre, garage e cancelli da seguire (anche quelli della Casa 3D col loro sensore), in ordine di entità come expand() di Home Assistant */
function apertiCandidati() {
  const M = new Map();
  for (const id of [...openings(), ...idsDi("cover")]) { if (!S[id] || REG[id]?.hidden) continue; const k = tipoApertura(id); if (k) M.set(id, k); }
  prova(() => Object.values(MOD.c3d?.D?.dati?.piani || {}).forEach(p => (p.aperture || []).forEach(a => {
    if (["garage", "cancello", "pedonale"].includes(a.tipo) && a.ent && S[a.ent]) M.set(a.ent, a.tipo === "garage" ? "garage" : "cancello"); })));
  return [...M].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(0, 40).map(([id, k]) => ({ id, k }));
}
/** stanze con le luci, e i loro sensori di movimento o presenza */
function stanzeLuci() {
  const L = [];
  for (const a of areasSorted()) {
    const ids = idsArea(a), luci = ids.filter(id => id.startsWith("light.") && S[id] && !REG[id]?.hidden && !Array.isArray(attr(id, "entity_id"))).sort().slice(0, 8);
    if (!luci.length) continue;
    const mov = ids.filter(id => id.startsWith("binary_sensor.") && S[id] && ["motion", "occupancy", "presence"].includes(deviceClass(id))).sort().slice(0, 4);
    L.push({ a, n: nomeStanza(a), luci, mov });
  }
  return L.slice(0, 20);
}

/** cosa c'è in casa per ogni argomento (uguale per la plancia e per l'automazione) */
function piano() {
  const P = {}, w = weatherEnt(), Me = modulo("meteo"), Pi = modulo("piante"), Ir = modulo("irrigazione"), Ar = modulo("aria"), En = modulo("energia");
  /* allerte: le stesse fonti della pagina Meteo (trovate da sole, più quelle aggiunte in ⚙️, meno quelle tolte), sì/no e sensori (0.8.8, #9);
     orarie: il meteo dà le previsioni ora per ora (per la pioggia in arrivo, con la soglia della pagina Meteo) */
  if (argOn("meteo") && w) {
    P.meteo = { w, allerte: prova(() => Me.fonti().filter(id => /^(binary_sensor|sensor)\./.test(id) && S[id]).slice(0, 16), []),
      orarie: prova(() => Me.haOrarie(w), false), sp: prova(() => Me.sogliaPioggia(), 50) };
    /* 🌡️ la stazione di casa (#34): temperatura, minima e massima di oggi, pioggia */
    if (stazOn() && prova(() => Me.haStazione(), false)) { const s = k => prova(() => Me.sensore(k), null); const st = { t: s("temp"), piove: s("piove"), int: s("intensita") }; if (st.t && S[st.t]) P.meteo.staz = st; }
  }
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
    const soc = prova(() => En.sensori().soc, null); if (soc && S[soc]) P.energia.soc = soc;
  }
  if (argOn("casa")) {
    P.casa = { ap: openings().slice(0, 40), bt: prova(() => batterie(), []).filter(b => b.id.startsWith("sensor.") && b.soglia > 0).slice(0, 60).map(b => ({ id: b.id, n: nomeBreve(b), s: b.soglia })) };
    /* 🔔 avvisi col tempo (0.8.34) */
    if (avOn("aperti")) P.casa.lungo = apertiCandidati();
    if (avOn("luci")) P.casa.luci = stanzeLuci();
    if (avOn("elettro")) P.casa.el = prova(() => modulo("elettrodomestici").perRiassunto(), []).sort((a, b) => a.id < b.id ? -1 : 1).slice(0, 6);
    /* consumo strano: solo con un sensore della potenza della casa (con le statistiche di Home Assistant) */
    if (avOn("consumo") && P.energia?.casa.length === 1) P.casa.cons = P.energia.casa[0];
    else if (avOn("consumo") && !P.energia) { const c = prova(() => En.haEnergia() ? (En.idsPotenza().casa || []).filter(id => S[id]) : [], []); if (c.length === 1) P.casa.cons = c[0]; }
    /* 📬 posta arrivata (0.8.38, posta.js): solo col sensore della cassetta scelto e se non l'hai tolta dal riassunto */
    if (prova(() => VISTE.postaRiassunto?.(), false)) P.casa.posta = VISTE.postaEnt;
  }
  if (argOn("agenda") && calendari().length) P.agenda = calendari().slice(0, 6);
  if (argOn("persone") && ents("person").length) P.persone = ents("person").slice(0, 10);
  /* ⛽ carburante (0.8.13): i carburanti della zona della scheda «Carburante»; se ne parla solo quando la tendenza esce dalla soglia della pagina */
  if (argOn("carburante")) { const x = prova(() => modulo("carburante").perRiassunto(), null); if (x?.L.length) P.carburante = x; }
  /* ⚽ 🏎️ 🗑️ 🎂 (0.8.34) */
  if (argOn("squadra")) { const L = prova(() => modulo("squadra").perRiassunto(), []).slice().sort(); if (L.length) P.squadra = L; }
  if (argOn("f1")) { const x = prova(() => modulo("formula1").perRiassunto(), null); if (x && (x.next || x.tt.length)) P.f1 = { next: x.next, tt: x.tt.slice().sort() }; }
  if (argOn("raccolta")) {
    const F = prova(() => fontiRaccolta(), null);
    if (F) { const R = { s: F.sensori.filter(x => x.quando === "domani").map(x => x.id).slice(0, 4), c: F.calendari.slice(0, 4), p: F.pacchetto?.ids?.length === 7 ? F.pacchetto.ids.map(id => id && S[id] ? id : "") : null };
      if (R.s.length || R.c.length || R.p) P.raccolta = R; }
  }
  if (argOn("ricorrenze") && calendari().length) P.ricorrenze = calendari().slice(0, 6);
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
/** statistiche orarie (media e variazione) degli ultimi 8 giorni: per il consumo strano e il fotovoltaico rispetto al solito */
async function statOra(ids) {
  if (!ids.length) return {};
  const da = new Date(Date.now() - 8 * 864e5); da.setMinutes(0, 0, 0);
  try { return (await ws({ type: "recorder/statistics_during_period", start_time: da.toISOString(), statistic_ids: ids, period: "hour", types: ["mean", "change"] })) || {}; } catch { return {}; }
}

/* ---------- ⚽ 🏎️ righe (uguali nel modello di Home Assistant) ---------- */
function partitaTx(id) {
  const a = S[id]?.attributes || {}, st = String(S[id]?.state || "").toUpperCase(), d = Date.parse(a.date), now = Date.now();
  const tm = nomeJS(a.team_name || nm(id)), op = nomeJS(a.opponent_name || ""), comp = nomeJS(a.league_name || a.league || "");
  const dove = a.team_homeaway === "home" ? t("in casa", "at home") : a.team_homeaway === "away" ? t("in trasferta", "away") : "";
  const ris = tm + " " + (a.team_score ?? "") + "-" + (a.opponent_score ?? "") + " " + op;
  if (st === "IN") return { tx: t("Partita in corso: ", "Match in progress: ") + ris + (a.clock ? ", " + testoJS(a.clock) : ""), f: "in" + ris };
  if (isNaN(d) || !op) return null;
  if (st === "PRE" && d > now && d - now < 3 * 864e5) {
    const g = glTx(d), tx = (g === t("oggi", "today") ? t("Partita di oggi: ", "Today's match: ") : t("Prossima partita: ", "Next match: ")) + tm + t(" contro ", " vs ") + op + ", " + g + t(" alle ", " at ") + hm(d) + (dove ? ", " + dove : "") + (comp ? ", " + comp : "");
    return { tx, f: tx };
  }
  if (st === "POST" && recente(d)) {
    const tx = t("Partita finita: ", "Match over: ") + ris + " (" + (a.team_winner === true ? t("vinta", "won") : a.opponent_winner === true ? t("persa", "lost") : t("pareggio", "draw")) + ")";
    return { tx, f: tx };
  }
  return null;
}
function f1Righe(x) {
  const L = [], now = Date.now(), F1 = "Formula 1, ";
  if (x.next) {
    const a = S[x.next].attributes || {}, q = Date.parse(a.qualifying_start || a.qualifying_start_utc), r = Date.parse(a.race_start || a.race_start_utc || S[x.next].state);
    if (!isNaN(r) && r > now - 3 * 36e5 && r - now < 3 * 864e5) L.push(F1 + nomeJS(a.race_name) + ": " + (!isNaN(q) && q > now - 2 * 36e5 ? t("qualifiche ", "qualifying ") + glTx(q) + t(" alle ", " at ") + hm(q) + ", " : "") + t("gara ", "race ") + glTx(r) + t(" alle ", " at ") + hm(r));
  }
  for (const id of x.tt) {
    const a = S[id]?.attributes || {}, st = String(S[id]?.state || "").toUpperCase(), d = Date.parse(a.date), ev = nomeJS(a.event_name || a.league_name || "");
    if (st === "IN") L.push(F1 + ev + t(": gara in corso", ": race in progress"));
    else if (st === "PRE" && !x.next && !isNaN(d) && d > now && d - now < 3 * 864e5) L.push(F1 + ev + ": " + t("gara ", "race ") + glTx(d) + t(" alle ", " at ") + hm(d));
    else if (st === "POST" && !isNaN(d) && recente(d)) {
      const v = String(a.last_play || "").split(",")[0].replace(/^ *1\. */, "").trim() || (String(a.team_score) === "1" ? nomeJS(a.team_name) : "");
      if (v) L.push(F1 + ev + t(": ha vinto ", ": the winner is ") + nomeJS(v));
    }
  }
  return [...new Set(L)];
}

/** i dati di adesso, come righe di testo (Aggiorna dalla plancia), con la firma di ogni argomento */
export async function datiPlanciaF() {
  await caricaModuli();
  const P = piano(), B = {}, FI = {}, d = new Date(), now = Date.now(), metti = (k, r) => (B[k] = B[k] || []).push(r);
  const ctx = { p2: false };
  const statIds = [P.casa?.cons, pvOn() && P.energia?.pv.length ? P.energia.oggi.pv : null].filter(Boolean);
  const ST = await statOra(statIds);
  if (P.meteo) {
    const w = P.meteo.w, wx = WX_T(), u = attr(w, "temperature_unit") || "°C";
    metti("meteo", t("Meteo adesso: ", "Weather now: ") + (wx[S[w].state] || S[w].state) + (tempFuori(w) != null ? ", " + num(tempFuori(w)) + " " + u : ""));
    let F = []; try { F = (await svcResp("weather", "get_forecasts", { type: "daily" }, w))?.[w]?.forecast || []; } catch { F = forecast(w) || []; }
    for (const f of F.slice(0, 2)) {
      const p = [wx[f.condition] || f.condition];
      if (f.templow != null) p.push(t("minima ", "low ") + num(f.templow, 0) + " " + u);
      if (f.temperature != null) p.push(t("massima ", "high ") + num(f.temperature, 0) + " " + u);
      if (f.precipitation_probability != null) p.push(t("pioggia ", "rain ") + Math.round(f.precipitation_probability) + "%");
      metti("meteo", etichettaGiorno(Date.parse(f.datetime)) + ": " + p.join(", "));
    }
    const fd = F.slice(0, 2).find(f => etichettaGiorno(Date.parse(f.datetime)) === t("Domani", "Tomorrow")) || {};
    /* pioggia in arrivo nelle prossime ore (0.8.8, #9): come la riga sotto la scena della pagina Meteo */
    let r = null;
    if (P.meteo.orarie) {
      let H = []; try { H = (await svcResp("weather", "get_forecasts", { type: "hourly" }, w))?.[w]?.forecast || []; } catch { H = forecast(w, "hourly") || []; }
      r = prova(() => modulo("meteo").pioggiaInArrivo(S[w].state, H.filter(f => Date.parse(f.datetime) > Date.now() - 3600e3), P.meteo.sp), null);
      if (r) { metti("meteo", pioggiaTx(r)); ctx.p2 = r.k === "ora" || (r.k !== "no" && r.ms - now < 2 * 36e5); }
    }
    if (P.meteo.staz) {
      const st = prova(() => modulo("meteo").datiStazione(), null);
      if (st && st.t != null) metti("meteo", t("Stazione meteo di casa: ", "Home weather station: ") + num(st.t) + " " + u + (st.min != null ? t(", minima di oggi ", ", today's low ") + num(st.min) + "°" : "") + (st.max != null ? t(", massima ", ", high ") + num(st.max) + "°" : "") + (st.piove ? t(", sta piovendo", ", it's raining") : ""));
    }
    const A = prova(() => modulo("meteo").allerte(w), null);
    if (A) metti("meteo", t("Allerte meteo: ", "Weather alerts: ") + (A.length ? A.slice(0, 3).map(a => testoJS(a.titolo) + (a.lv >= 2 ? t(" (livello ", " (level ") + a.lv + ")" : "")).join("; ") : t("nessuna", "none")));
    FI.meteo = firmaN((fd.condition || "") + (fd.templow != null ? Math.round(fd.templow) : "") + "|" + (fd.temperature != null ? Math.round(fd.temperature) : "") + "p" + (r ? (r.k !== "no" ? 1 : 0) : "x") + "a" + (A ? A.length : "x"));
  }
  if (P.giardino) {
    for (const x of P.giardino.T.slice(0, 6)) { const v = val(x.id); if (v != null) metti("giardino", t("Terreno di ", "Soil of ") + nomeJS(x.nome) + ": " + Math.round(v) + "%" + (x.min != null && x.max != null ? t(` (va bene tra ${x.min} e ${x.max}%)`, ` (fine between ${x.min} and ${x.max}%)`) : "")); }
    const pp = prova(() => modulo("irrigazione").prossimaPartenza(), null);
    if (pp?.da && pp.sospesa) metti("giardino", t("Irrigazione sospesa fino a ", "Irrigation suspended until ") + etichettaGiorno(+new Date(pp.sospesa)).toLowerCase() + " " + hhmm(+new Date(pp.sospesa)) + t(": non parte ", ": it won't run ") + nomeJS(pp.titolo) + t(" di ", " of ") + etichettaGiorno(+pp.da).toLowerCase() + " " + hhmm(+pp.da));   // 0.8.31.3 (#30)
    else if (pp?.da) metti("giardino", t("Prossima irrigazione: ", "Next irrigation: ") + nomeJS(pp.titolo) + ", " + etichettaGiorno(+pp.da).toLowerCase() + " " + hhmm(+pp.da));
    else if (P.giardino.Z) metti("giardino", t("Prossima irrigazione: nessuna in programma", "Next irrigation: none scheduled"));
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
    if (n) metti("aria", t("Aria nelle stanze: ", "Indoor air: ") + (fuori.length ? fuori.slice(0, 8).join("; ") : t("tutto nella norma (CO2, umidità e temperature)", "all normal (CO2, humidity and temperatures)")));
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
    if (p.length) metti("energia", t("Energia oggi: ", "Energy today: ") + p.join(", "));
    /* ☀️ fotovoltaico (0.8.34): oggi rispetto agli ultimi 7 giorni alla stessa ora, e «buon momento» quando il sole avanza e la batteria è carica */
    let buon = false;
    if (pvOn() && P.energia.pv.length) {
      const id = P.energia.oggi.pv, oggi = id ? kwhDi(id) : null;
      if (id && oggi != null) {
        const h = d.getHours(), g0 = giornoDi(now), giorni = new Set(); let s = 0;
        for (const e of ST[id] || []) { const ms = msDi(e.start); if (e.change == null || giornoDi(ms) === g0 || new Date(ms).getHours() >= h) continue; s += e.change * fKwh(id); giorni.add(giornoDi(ms)); }
        const m = giorni.size >= 3 ? s / giorni.size : null;
        if (m != null && m >= .5) metti("energia", t("Fotovoltaico: oggi finora ", "Solar: so far today ") + (Math.round(oggi * 10) / 10) + " kWh, " + (oggi > m * 1.2 ? t("sopra il solito", "above usual") : oggi < m * .8 ? t("sotto il solito", "below usual") : t("nella media", "about usual")) + t(" (di solito a quest'ora ", " (usually by this time ") + (Math.round(m * 10) / 10) + " kWh)");
      }
      const pvW = P.energia.pv.map(W).filter(v => v != null).reduce((a, v) => a + v, 0), casaW = L.casa, soc = P.energia.soc ? val(P.energia.soc) : null;
      if (casaW != null && pvW - casaW >= soglia("pvW") && (soc == null || soc >= 90)) { buon = true; metti("energia", t("Buon momento per lavatrice o lavastoviglie: il sole avanza ", "Good time for the washer or dishwasher: the sun has ") + Math.round(pvW - casaW) + t(" W sopra i consumi della casa", " W to spare over the home's use") + (soc != null ? t(" e la batteria è carica", " and the battery is full") : "")); }
    }
    FI.energia = firmaN("pv" + Math.round(T?.pv || 0) + "c" + Math.round((T?.casa ?? T?.imp ?? 0) / 2) + "b" + (buon ? 1 : 0));
  }
  if (P.casa) {
    /* ⚠️ avvisi col tempo (0.8.34): in cima, e la firma cambia solo quando peggiorano */
    const f = [], w = weatherEnt(), tf = w ? tempFuori(w) : null, tfC = tf != null && /F/.test(attr(w, "temperature_unit") || "") ? (tf - 32) * 5 / 9 : tf;
    const subito = ctx.p2 || (tfC != null && tfC < 8);
    if (P.casa.lungo) {
      const x = [];
      for (const o of P.casa.lungo) { const s = S[o.id]; if (!s || !APERTO.includes(s.state)) continue; const m = minutiDa(s.last_changed), so = o.k === "finestra" && subito ? 0 : soglia(o.k);
        if (m >= so) { x.push(stessoNome(nm(o.id)) + t(" da ", " for ") + durTx(m)); f.push(o.id + fasciaMin(m)); } }
      if (x.length) metti("avv", "⚠️ " + t("Aperti da troppo: ", "Open too long: ") + x.slice(0, 6).join("; "));
    }
    if (P.casa.luci) {
      const sole = (+attr("sun.sun", "elevation") || -90) > 25 && !!w && S[w]?.state === "sunny", vuote = [], solari = [];
      for (const r of P.casa.luci) {
        if (!r.luci.some(id => S[id]?.state === "on")) continue;
        if (r.mov.length && r.mov.every(id => S[id]?.state === "off") && Math.min(...r.mov.map(id => minutiDa(S[id].last_changed))) >= soglia("luci")) vuote.push(stessoNome(r.n));
        else if (sole) solari.push(stessoNome(r.n));
      }
      if (vuote.length) metti("avv", t(`Luci accese dove non passa nessuno da almeno ${soglia("luci")} minuti: `, `Lights on where nobody has been for at least ${soglia("luci")} minutes: `) + vuote.slice(0, 6).join(", "));
      if (solari.length) metti("avv", t("Luci accese di giorno con il sole: ", "Lights on in daytime with full sun: ") + solari.slice(0, 6).join(", "));
      f.push("l" + vuote.join("") + "s" + solari.join(""));
    }
    if (P.casa.el) {
      const x = [];
      for (const e of P.casa.el) { const s = S[e.id]; if (!s) continue; const st = String(s.state).toLowerCase().replace(/[^a-z]/g, ""), m = minutiDa(s.last_changed);
        if (FINE_EL.includes(st) && m >= soglia("elettro") && m < 720) { x.push(stessoNome(e.n) + t(" ha finito da ", " finished ") + durTx(m) + t("", " ago")); f.push(e.id + fasciaMin(m)); } }
      if (x.length) metti("avv", t("Elettrodomestici che hanno finito: ", "Appliances that are done: ") + x.join("; "));
    }
    if (P.casa.cons) {
      const id = P.casa.cons, ora = W(id), h = d.getHours(), g0 = giornoDi(now); let n = 0, s = 0;
      for (const e of ST[id] || []) { const ms = msDi(e.start); if (e.mean == null || new Date(ms).getHours() !== h || giornoDi(ms) === g0) continue; n++; s += e.mean * fW(id); }
      if (ora != null && n >= 3 && ora >= 300 && ora > 2 * (s / n)) { metti("avv", t("Consumo strano: adesso ", "Unusual consumption: now ") + Math.round(ora) + t(" W, di solito a quest'ora ", " W, usually at this hour ") + Math.round(s / n) + " W"); f.push("c"); }
    }
    if (B.avv) FI.avv = firmaN(f.join("|"));
    /* senza quelli già detti sopra (allerte meteo, aria, piante con sete, porte e finestre) e senza le novità per l'amministratore */
    const gia = [P.meteo ? "mt:" : "", P.aria ? "ar:" : "", P.giardino ? "pi:sete:" : "", P.carburante ? "cb:" : ""].filter(Boolean);
    const A = prova(() => avvisi(), []).filter(a => !/^(nv|up):/.test(a.k) && !gia.some(g => a.k.startsWith(g)) && (argOn("persone") || !/^tel:/.test(a.k)) && !/^posta:/.test(a.k));
    const ap = P.casa.ap.filter(isOn);
    metti("casa", t("Porte e finestre aperte: ", "Open doors and windows: ") + (ap.length ? ap.slice(0, 6).map(id => nomeJS(nm(id))).join(", ") + (ap.length > 6 ? t(` e altre ${ap.length - 6}`, ` and ${ap.length - 6} more`) : "") : t("nessuna", "none")));
    const al = A.filter(a => !/^(ap|cl|po):/.test(a.k)).slice(0, 6).map(a => testoJS(strip(a.b) + (a.s && !a.raw ? " (" + strip(a.s) + ")" : "")).slice(0, 120));
    metti("casa", t("Avvisi della plancia: ", "Dashboard alerts: ") + (al.length ? al.join("; ") : t("nessuno", "none")));
    /* 📬 posta (0.8.38): una riga sua, come nell'automazione (sensor.nduja_posta) */
    const po = P.casa.posta ? prova(() => VISTE.postaAvvisi?.() || [], [])[0] : null;
    if (po) metti("casa", t("È arrivata la posta (alle ", "The mail is here (at ") + hhmm(new Date(po.k.slice(6))) + ")");
  }
  if (P.agenda) {
    const E = perAgenda(await aspetta(() => eventi(P.agenda, 2))), oggi = new Date(), dom = new Date(Date.now() + 864e5);
    const L = (Array.isArray(E) ? E : []).filter(ev => (nelGiorno(ev, oggi) && (allDay(ev) || inizio(ev) > Date.now() - 36e5)) || nelGiorno(ev, dom)).slice(0, 4);
    metti("agenda", t("Impegni: ", "Events: ") + (L.length ? L.map(ev => etichettaGiorno(inizio(ev).getTime()).toLowerCase() + " " + (allDay(ev) ? t("tutto il giorno", "all day") : hhmm(inizio(ev))) + " " + testoJS(ev.summary).slice(0, 60)).join("; ") : t("nessuno oggi e domani", "none today and tomorrow")));
  }
  if (P.ricorrenze) {
    /* 🎂 compleanni e ricorrenze di oggi e domani dai calendari dell'agenda */
    const E = await aspetta(() => eventi(P.ricorrenze, 3)), g = [isoG(now), isoG(now + 30 * 36e5)], re = new RegExp(RICORR, "i");
    const L = (Array.isArray(E) ? E : []).filter(ev => re.test(ev.summary || "") && g.includes(String(ev.start).slice(0, 10).length === 10 && allDay(ev) ? String(ev.start).slice(0, 10) : isoG(inizio(ev).getTime())))
      .slice(0, 4).map(ev => glTx(inizio(ev).getTime()) + " " + testoJS(ev.summary).slice(0, 60));
    if (L.length) metti("ricorrenze", t("Compleanni e ricorrenze: ", "Birthdays and anniversaries: ") + [...new Set(L)].join("; "));
  }
  if (P.raccolta && d.getHours() >= 17) {
    /* 🗑️ la raccolta di domani, detta di sera */
    const x = [], dom = new Date(now + 30 * 36e5);
    P.raccolta.s.forEach(id => { if (ok(id)) x.push(testoJS(S[id].state).slice(0, 60)); });
    if (P.raccolta.c.length) { const E = await aspetta(() => eventi(P.raccolta.c, 3)); (Array.isArray(E) ? E : []).filter(ev => nelGiorno(ev, dom)).forEach(ev => x.push(testoJS(ev.summary).slice(0, 60))); }
    const pk = P.raccolta.p?.[(dom.getDay() + 6) % 7]; if (pk && ok(pk)) x.push(testoJS(S[pk].state).slice(0, 60));
    const u = [...new Set(x.filter(Boolean))];
    if (u.length) metti("raccolta", t("Raccolta di domani: ", "Tomorrow's collection: ") + u.slice(0, 5).join(", "));
  }
  if (P.squadra) { const f = []; for (const id of P.squadra) { const r = partitaTx(id); if (r) { metti("squadra", r.tx); f.push(r.f); } } if (f.length) FI.squadra = firmaN(f.join("|")); }
  if (P.f1) f1Righe(P.f1).forEach(r => metti("f1", r));
  if (P.persone) {
    const a = P.persone.filter(p => S[p].state === "home").map(p => nomeJS(nm(p))), f = P.persone.filter(p => S[p].state !== "home").map(p => nomeJS(nm(p)));
    metti("persone", t("In casa: ", "Home: ") + (a.join(", ") || t("nessuno", "nobody")) + (f.length ? t("; fuori: ", "; away: ") + f.join(", ") : ""));
  }
  if (P.carburante) { const r = prova(() => modulo("carburante").rigaRiassunto(), null); if (r) metti("carburante", testoJS(r)); }
  for (const k of FIRMA_TESTO) if (B[k]) FI[k] = firmaN(B[k].join(" "), false);
  for (const k of FIRMA_TUTTO) if (B[k]) FI[k] = firmaN(B[k].join(" "));
  /* 🔁 il riassunto di prima e le firme di prima: gli argomenti uguali (e non urgenti) con «(uguale a prima)» */
  const pr = datiSez(), pf = pr.firme && typeof pr.firme === "object" ? pr.firme : {}, pq = Date.parse(pr.quando);
  const R = [t("Data e ora: ", "Date and time: ") + GIORNI()[(d.getDay() + 6) % 7] + " " + d.toLocaleDateString(LOC) + " " + hhmm(d), t("Momento del giorno: ", "Time of day: ") + MOM()[momento(d.getHours())]];
  if (pr.testo && !isNaN(pq)) R.push(t("Riassunto precedente (", "Previous summary (") + String(new Date(pq).getDate()).padStart(2, "0") + "/" + String(new Date(pq).getMonth() + 1).padStart(2, "0") + " " + hm(pq) + "): «" + testoJS(pr.testo).slice(0, 600) + "»");
  const firme = {};
  for (const k of ORD) { if (!B[k]?.length) continue; const uguale = !!FI[k] && pf[k] === FI[k]; if (FI[k]) firme[k] = FI[k]; B[k].forEach(r => R.push(uguale ? r + UG() : r)); }
  return { testo: R.map(r => "- " + r).join("\n"), firme };
}
export async function datiPlancia() { return (await datiPlanciaF()).testo; }

/* ---------- gli stessi dati con i modelli di Home Assistant (per l'automazione degli orari) ---------- */
const J = s => JSON.stringify(String(s ?? "").replace(/[{}%#]/g, "").replace(/\s+/g, " "));   // stringa per Jinja (spazi in fondo compresi)
const jNum = (id, a) => a ? `state_attr(${JSON.stringify(id)}, ${JSON.stringify(a)})` : `states(${JSON.stringify(id)})`;
/** fattore per avere i watt da un sensore (kW, MW) */
const fW = id => ({ kw: 1000, mw: 1e6 }[unit(id).toLowerCase()] || 1);
const fKwh = id => ({ wh: .001, mwh: 1000 }[unit(id).toLowerCase()] || 1);
/** lista per Jinja senza null (Jinja non conosce null) */
const jList = L => JSON.stringify(L.map(x => x ?? ""));
const ADESSO = "as_timestamp(now())";
/** le azioni che servono prima (previsioni, impegni, statistiche) e il testo dei dati come modello: righe per argomento, poi «@@firme:» e le firme */
function datiModello() {
  const P = piano(), pre = [], R = [];
  const riga = (cond, txt) => R.push(cond ? `{% if ${cond} %}- ${txt}\n{% endif %}` : `- ${txt}\n`);
  const fatti = [];
  const blocco = (k, fn) => { R.push(`{% set b_${k} %}`); fn(); R.push(`{% endset %}`); fatti.push(k); };
  const OGGI = `now().strftime('%Y-%m-%d')`, DOMANI = `(now() + timedelta(days=1)).strftime('%Y-%m-%d')`;
  R.push(`{% set gg = ${JSON.stringify(GIORNI())} %}{% set FI = namespace(${ORD.map(k => k + "=''").join(", ")}) %}{% set G = namespace(p2=false) %}`);
  /* macro: durata («40 minuti», «2 ore») e giorno («oggi», «domani», «sabato») come nella plancia */
  R.push(`{% macro dur(m) %}{{ (m ~ ${J(t(" minuto", " minute"))}) if m == 1 else (m ~ ${J(t(" minuti", " minutes"))}) if m < 60 else ${J(t("1 ora", "1 hour"))} if m < 120 else ((m // 60) ~ ${J(t(" ore", " hours"))}) }}{% endmacro %}`
    + `{% macro fa(m) %}{{ 0 if m < 60 else 1 if m < 120 else 2 if m < 240 else 3 if m < 480 else 4 }}{% endmacro %}`
    + `{% macro gl(ts) %}{% set g = ts | timestamp_custom('%Y-%m-%d') %}{{ ${J(t("oggi", "today"))} if g == ${OGGI} else ${J(t("domani", "tomorrow"))} if g == ${DOMANI} else ${JSON.stringify(GIORNI())}[((ts | timestamp_custom('%w')) | int + 6) % 7] }}{% endmacro %}`
    + `{% macro rec(ts) %}{% set g = ts | timestamp_custom('%Y-%m-%d') %}{{ g == ${OGGI} or (g == (now() - timedelta(days=1)).strftime('%Y-%m-%d') and now().hour < 12) }}{% endmacro %}`);
  const statIds = [P.casa?.cons, pvOn() && P.energia?.pv.length ? P.energia.oggi.pv : null].filter(Boolean);
  if (statIds.length && haStatistiche()) pre.push({ action: "recorder.get_statistics", data: { start_time: "{{ (now() - timedelta(days=8)).replace(minute=0, second=0, microsecond=0).isoformat() }}", statistic_ids: statIds, period: "hour", types: ["mean", "change"] }, response_variable: "stat_ora", continue_on_error: true });
  const statDi = id => `((stat_ora.get('statistics', {}) if stat_ora is defined and stat_ora is mapping else {}).get(${JSON.stringify(id)}, []) or [])`;
  if (P.meteo) blocco("meteo", () => {
    const w = P.meteo.w, ws_ = JSON.stringify(w);
    pre.push({ action: "weather.get_forecasts", target: { entity_id: w }, data: { type: "daily" }, response_variable: "previsioni", continue_on_error: true });
    R.push(`{% set wx = ${JSON.stringify(WX_T())} %}{% set u = state_attr(${ws_}, 'temperature_unit') or '°C' %}{% set mt = namespace(fd='', p='x', a='x') %}`);
    riga("", t("Meteo adesso: ", "Weather now: ") + `{{ wx.get(states(${ws_}), states(${ws_})) }}{% if state_attr(${ws_}, 'temperature') is not none %}, {{ state_attr(${ws_}, 'temperature') }} {{ u }}{% endif %}`);
    R.push(`{% set f = previsioni[${ws_}].forecast if previsioni is defined and previsioni is mapping and previsioni.get(${ws_}) is mapping and previsioni[${ws_}].get('forecast') else [] %}`
      + `{% for d in f[:2] %}{% set g = as_timestamp(d.get('datetime'), 0) | timestamp_custom('%Y-%m-%d') %}- {{ ${J(t("Oggi", "Today"))} if g == ${OGGI} else ${J(t("Domani", "Tomorrow"))} if g == ${DOMANI} else g }}: {{ wx.get(d.get('condition'), d.get('condition')) }}`
      + `{% if d.get('templow') is not none %}, ${t("minima", "low")} {{ d.templow | round(0) | int }} {{ u }}{% endif %}{% if d.get('temperature') is not none %}, ${t("massima", "high")} {{ d.temperature | round(0) | int }} {{ u }}{% endif %}`
      + `{% if d.get('precipitation_probability') is not none %}, ${t("pioggia", "rain")} {{ d.precipitation_probability | round(0) | int }}%{% endif %}\n`
      + `{% if g == ${DOMANI} %}{% set mt.fd = (d.get('condition') or '') ~ ((d.templow | round(0) | int) if d.get('templow') is not none else '') ~ '|' ~ ((d.temperature | round(0) | int) if d.get('temperature') is not none else '') %}{% endif %}{% endfor %}`);
    if (P.meteo.orarie) {
      /* pioggia in arrivo (0.8.8, #9): la stessa regola della pagina Meteo (pioggiaInArrivo), con la sua soglia */
      pre.push({ action: "weather.get_forecasts", target: { entity_id: w }, data: { type: "hourly" }, response_variable: "previsioni_ora", continue_on_error: true });
      const sp = +P.meteo.sp || 50, RE = "rain|pour|lightning-rainy|snow|hail", ORA = "rain|pour|snow|hail|lightning";
      const quando = x => `{{ ${J(t("domani ", "tomorrow "))} if (as_timestamp(${x}, 0) | timestamp_custom('%Y-%m-%d')) != now().strftime('%Y-%m-%d') else '' }}${t("verso le ", "around ")}{{ as_timestamp(${x}, 0) | timestamp_custom('%H:%M') }}`;
      R.push(`{% set fo = namespace(l=[], i=-1, j=-1) %}{% for f in (previsioni_ora[${ws_}].forecast if previsioni_ora is defined and previsioni_ora is mapping and previsioni_ora.get(${ws_}) is mapping and previsioni_ora[${ws_}].get('forecast') else []) %}`
        + `{% if f.get('datetime') and as_timestamp(f.get('datetime'), 0) > as_timestamp(now()) - 3600 and fo.l | count < 24 %}{% set fo.l = fo.l + [f] %}{% endif %}{% endfor %}`
        + `{% for f in fo.l %}{% if fo.i < 0 and ((f.get('precipitation_probability') | float(0)) >= ${sp} or (f.get('condition') or '') is search('${RE}')) %}{% set fo.i = loop.index0 %}{% endif %}`
        + `{% if fo.j < 0 and (f.get('precipitation_probability') | float(0)) < ${sp - 10} and not ((f.get('condition') or '') is search('${ORA}')) %}{% set fo.j = loop.index0 %}{% endif %}{% endfor %}`
        + `{% if fo.l %}{% set mt.p = '1' if fo.i >= 0 else '0' %}{% set G.p2 = fo.i >= 0 and ((fo.i == 0 and states(${ws_}) is search('${ORA}')) or as_timestamp(fo.l[fo.i].datetime, 0) - ${ADESSO} < 7200) %}`
        + `- {% if fo.i < 0 %}${t("Pioggia nelle prossime 24 ore: nessuna", "Rain in the next 24 hours: none")}`
        + `{% elif fo.i == 0 and states(${ws_}) is search('${ORA}') %}${t("Pioggia: sta piovendo adesso, ", "Rain: it's raining now, ")}{% if fo.j > 0 %}${t("dovrebbe smettere ", "it should stop ")}${quando("fo.l[fo.j].datetime")}{% else %}${t("continua per tutto il giorno", "it keeps going all day")}{% endif %}`
        + `{% else %}{% set f = fo.l[fo.i] %}{{ ${J(t("Neve in arrivo: probabile ", "Snow on the way: likely "))} if (f.get('condition') or '') is search('snow') else ${J(t("Pioggia in arrivo: probabile ", "Rain on the way: likely "))} }}${quando("f.datetime")}`
        + `{% if f.get('precipitation_probability') is not none %} ({{ f.precipitation_probability | float(0) | round(0) | int }}%){% endif %}{% endif %}\n{% endif %}`);
    }
    if (P.meteo.staz) {
      /* 🌡️ stazione di casa (#34): adesso, minima e massima di oggi dalle statistiche (se Home Assistant ha recorder.get_statistics), pioggia */
      const st = P.meteo.staz, T = jNum(st.t);
      if (haStatistiche()) pre.push({ action: "recorder.get_statistics", data: { start_time: "{{ today_at().isoformat() }}", statistic_ids: [st.t], period: "hour", types: ["min", "max"] }, response_variable: "stat_staz", continue_on_error: true });
      R.push(`{% set sz = namespace(mn=none, mx=none) %}{% if ${T} | is_number %}{% set sz.mn = ${T} | float %}{% set sz.mx = ${T} | float %}{% endif %}`
        + `{% for e in ((stat_staz.get('statistics', {}) if stat_staz is defined and stat_staz is mapping else {}).get(${JSON.stringify(st.t)}, []) or []) %}`
        + `{% if e.get('min') is number and (sz.mn is none or e.min < sz.mn) %}{% set sz.mn = e.min %}{% endif %}{% if e.get('max') is number and (sz.mx is none or e.max > sz.mx) %}{% set sz.mx = e.max %}{% endif %}{% endfor %}`);
      const piove = [st.piove ? `is_state(${JSON.stringify(st.piove)}, 'on')` : "", st.int ? `(${jNum(st.int)} | float(0)) > 0` : ""].filter(Boolean).join(" or ") || "false";
      riga(`${T} | is_number`, t("Stazione meteo di casa: ", "Home weather station: ") + `{{ ${T} | float | round(1) }} {{ u }}{% if sz.mn is not none %}${t(", minima di oggi ", ", today's low ")}{{ sz.mn | round(1) }}°{% endif %}{% if sz.mx is not none %}${t(", massima ", ", high ")}{{ sz.mx | round(1) }}°{% endif %}{% if ${piove} %}${t(", sta piovendo", ", it's raining")}{% endif %}`);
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
        + `{% if is_state(${ws_}, 'exceptional') %}{% set al.l = al.l + [${J(t("Condizioni eccezionali (livello 3)", "Exceptional conditions (level 3)"))}] %}{% endif %}{% if al.n > 0 %}{% set mt.a = al.l | unique | list | count %}{% endif %}`);
      riga("al.n > 0", t("Allerte meteo: ", "Weather alerts: ") + `{{ (al.l | unique | list)[:3] | join('; ') if al.l else ${J(t("nessuna", "none"))} }}`);
    }
    R.push(`{% set FI.meteo = ((mt.fd ~ 'p' ~ mt.p ~ 'a' ~ mt.a) | lower | regex_replace('[^a-z0-9à-ÿ]+', ''))[:200] %}`);
  });
  if (P.giardino) blocco("giardino", () => {
    for (const x of P.giardino.T.slice(0, 6)) riga(`${jNum(x.id)} | is_number`, t("Terreno di ", "Soil of ") + `${stessoNome(x.nome)}: {{ ${jNum(x.id)} | float(0) | round(0) | int }}%` + (x.min != null && x.max != null ? t(` (va bene tra ${x.min} e ${x.max}%)`, ` (fine between ${x.min} and ${x.max}%)`) : ""));
    for (const x of P.giardino.X) riga(`as_timestamp(${jNum(x.id)}, 0) > as_timestamp(now())`, t("Prossima irrigazione: ", "Next irrigation: ") + `${stessoNome(x.zona)}, {{ as_timestamp(${jNum(x.id)}) | timestamp_custom('%d/%m %H:%M') }}`);
    /* irrigazione sospesa dalla plancia (0.8.31.3, #30): lo dico, così non si legge solo «prossima irrigazione domani» */
    const sf = `state_attr('sensor.nduja_irrigazione', 'sospesa_fino')`;
    riga(`as_timestamp(${sf}, 0) > as_timestamp(now())`, t("Irrigazione sospesa fino al ", "Irrigation suspended until ") + `{{ as_timestamp(${sf}) | timestamp_custom('%d/%m %H:%M') }}` + t(": le partenze di prima non partono", ": earlier starts won't run"));
  });
  if (P.aria) blocco("aria", () => {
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
  });
  if (P.energia) blocco("energia", () => {
    /* ogni parte solo se i suoi sensori hanno un numero (niente «0 W» da un sensore che non risponde) */
    const E = P.energia, somma = (L, f) => L.map(id => `(${jNum(id)} | float(0)) * ${f(id)}`).join(" + "), numeri = L => "(" + L.map(id => `${jNum(id)} | is_number`).join(" or ") + ")";
    const parte = (L, txt) => R.push(`{% if ${numeri(L)} %}{% set en.l = en.l + [${J(txt + " ")} ~ ${valore(L)}] %}{% endif %}`);
    let valore = () => "";
    R.push(`{% set en = namespace(l=[], pv=0, c=0, b=0) %}`);
    const kwh = (id, txt) => { valore = () => `(${jNum(id)} | float(0) * ${fKwh(id)}) | round(1) ~ ' kWh'`; parte([id], txt); };
    const consumo = E.oggi.casa || E.oggi.imp;
    if (E.oggi.casa) kwh(E.oggi.casa, t("consumati", "used")); else if (E.oggi.imp) kwh(E.oggi.imp, t("presi dalla rete", "from the grid"));
    if (E.oggi.pv) kwh(E.oggi.pv, t("prodotti dal sole", "made by the sun"));
    if (E.oggi.exp) kwh(E.oggi.exp, t("ceduti alla rete", "sent to the grid"));
    /* la casa: il suo sensore o, come fa la pagina Energia, sole + rete + batteria */
    const casaL = E.casa.length ? E.casa : [...E.pv, ...E.rete, ...E.bat];
    const casaW = E.casa.length ? somma(E.casa, fW) : E.pv.length || E.rete.length ? `[0, ${[E.pv.length ? somma(E.pv, fW) : "", E.rete.length ? `(${somma(E.rete, fW)}) * ${E.gridInv ? -1 : 1}` : "", E.bat.length ? `(${somma(E.bat, fW)}) * ${E.batInv ? -1 : 1}` : ""].filter(Boolean).join(" + ")}] | max` : "";
    if (casaW) { valore = () => `((${casaW}) | round(0) | int) ~ ' W'`; parte(casaL, t("potenza adesso", "power now")); }
    if (E.pv.length) { valore = () => `((${somma(E.pv, fW)}) | round(0) | int) ~ ' W'`; parte(E.pv, t("sole adesso", "sun now")); }
    riga("en.l", t("Energia oggi: ", "Energy today: ") + "{{ en.l | join(', ') }}");
    if (pvOn() && E.pv.length) {
      /* ☀️ fotovoltaico (0.8.34): come nella plancia, con le statistiche orarie di Home Assistant */
      if (E.oggi.pv) {
        const id = E.oggi.pv, O = `(${jNum(id)} | float(0) * ${fKwh(id)})`;
        R.push(`{% set pv = namespace(s=0, g=[]) %}{% for e in ${statDi(id)} %}{% set ts = as_timestamp(e.get('start'), 0) %}{% if e.get('change') is number and ts > 0 and (ts | timestamp_custom('%Y-%m-%d')) != ${OGGI} and (ts | timestamp_custom('%H') | int) < now().hour %}`
          + `{% set pv.s = pv.s + e.change * ${fKwh(id)} %}{% if (ts | timestamp_custom('%Y-%m-%d')) not in pv.g %}{% set pv.g = pv.g + [ts | timestamp_custom('%Y-%m-%d')] %}{% endif %}{% endif %}{% endfor %}`
          + `{% set m = (pv.s / (pv.g | count)) if pv.g | count >= 3 else 0 %}`);
        riga(`${jNum(id)} | is_number and m >= 0.5`, t("Fotovoltaico: oggi finora ", "Solar: so far today ") + `{{ ${O} | round(1) }} kWh, {{ ${J(t("sopra il solito", "above usual"))} if ${O} > m * 1.2 else ${J(t("sotto il solito", "below usual"))} if ${O} < m * 0.8 else ${J(t("nella media", "about usual"))} }}` + t(" (di solito a quest'ora ", " (usually by this time ") + "{{ m | round(1) }} kWh)");
      }
      if (casaW) {
        const soc = E.soc ? jNum(E.soc) : null, pvW = `(${somma(E.pv, fW)})`, cond = `${numeri(casaL)} and (${pvW} - (${casaW})) >= ${soglia("pvW")}` + (soc ? ` and (not (${soc} | is_number) or (${soc} | float) >= 90)` : "");
        R.push(`{% if ${cond} %}{% set en.b = 1 %}{% endif %}`);
        riga("en.b", t("Buon momento per lavatrice o lavastoviglie: il sole avanza ", "Good time for the washer or dishwasher: the sun has ") + `{{ (${pvW} - (${casaW})) | round(0) | int }}` + t(" W sopra i consumi della casa", " W to spare over the home's use") + (soc ? `{% if ${soc} | is_number %}${t(" e la batteria è carica", " and the battery is full")}{% endif %}` : ""));
      }
    }
    const pvK = E.oggi.pv ? `(${jNum(E.oggi.pv)} | float(0) * ${fKwh(E.oggi.pv)}) | round(0) | int` : "0", cK = consumo ? `((${jNum(consumo)} | float(0) * ${fKwh(consumo)}) / 2) | round(0) | int` : "0";
    R.push(`{% set FI.energia = ('pv' ~ (${pvK}) ~ 'c' ~ (${cK}) ~ 'b' ~ en.b) | lower %}`);
  });
  if (P.casa) blocco("avv", () => {
    /* ⚠️ avvisi col tempo (0.8.34): aperti da troppo, luci, elettrodomestici, consumo strano */
    const w = weatherEnt(), C_ = P.casa;
    R.push(`{% set av = namespace(f=[], x=[]) %}`);
    if (C_.lungo?.length) {
      const K = Object.fromEntries(C_.lungo.map(o => [o.id, [stessoNome(nm(o.id)), o.k, soglia(o.k)]]));
      const fr = w ? `(state_attr(${JSON.stringify(w)}, 'temperature') | float(99))` : "99", frC = w ? `((${fr} - 32) * 5 / 9 if (state_attr(${JSON.stringify(w)}, 'temperature_unit') or '') is search('F') else ${fr})` : "99";
      R.push(`{% set K = ${JSON.stringify(K)} %}{% set subito = G.p2 or ${frC} < 8 %}{% set av.x = [] %}`
        + `{% for s in expand(${JSON.stringify(C_.lungo.map(o => o.id))}) %}{% if s.state in ['on', 'open', 'opening'] and s.entity_id in K %}{% set k = K[s.entity_id] %}`
        + `{% set m = ((${ADESSO} - as_timestamp(s.last_changed, ${ADESSO})) / 60) | int %}{% set so = 0 if (k[1] == 'finestra' and subito) else k[2] %}`
        + `{% if m >= so %}{% set av.x = av.x + [k[0] ~ ${J(t(" da ", " for "))} ~ dur(m) | trim] %}{% set av.f = av.f + [s.entity_id ~ fa(m) | trim] %}{% endif %}{% endif %}{% endfor %}`);
      riga("av.x", "⚠️ " + t("Aperti da troppo: ", "Open too long: ") + "{{ av.x[:6] | join('; ') }}");
    }
    if (C_.luci?.length) {
      const sole = w ? `((state_attr('sun.sun', 'elevation') | float(-90)) > 25 and is_state(${JSON.stringify(w)}, 'sunny'))` : "false";
      R.push(`{% set lu = namespace(v=[], s=[]) %}`);
      for (const r of C_.luci) {
        const on = `(expand(${JSON.stringify(r.luci)}) | selectattr('state', 'eq', 'on') | list | count > 0)`, n = J(stessoNome(r.n));
        const vuota = r.mov.length ? `(expand(${JSON.stringify(r.mov)}) | count > 0 and expand(${JSON.stringify(r.mov)}) | rejectattr('state', 'eq', 'off') | list | count == 0 and (${ADESSO} - (expand(${JSON.stringify(r.mov)}) | map(attribute='last_changed') | map('as_timestamp') | max)) / 60 >= ${soglia("luci")})` : "false";
        R.push(`{% if ${on} %}{% if ${vuota} %}{% set lu.v = lu.v + [${n}] %}{% elif ${sole} %}{% set lu.s = lu.s + [${n}] %}{% endif %}{% endif %}`);
      }
      riga("lu.v", t(`Luci accese dove non passa nessuno da almeno ${soglia("luci")} minuti: `, `Lights on where nobody has been for at least ${soglia("luci")} minutes: `) + "{{ lu.v[:6] | join(', ') }}");
      riga("lu.s", t("Luci accese di giorno con il sole: ", "Lights on in daytime with full sun: ") + "{{ lu.s[:6] | join(', ') }}");
      R.push(`{% set av.f = av.f + ['l' ~ lu.v | join('') ~ 's' ~ lu.s | join('')] %}`);
    }
    if (C_.el?.length) {
      const N = Object.fromEntries(C_.el.map(e => [e.id, stessoNome(e.n)]));
      R.push(`{% set el = namespace(x=[]) %}{% set NE = ${JSON.stringify(N)} %}{% for s in expand(${JSON.stringify(C_.el.map(e => e.id))}) %}{% set m = ((${ADESSO} - as_timestamp(s.last_changed, ${ADESSO})) / 60) | int %}`
        + `{% if (s.state | string | lower | regex_replace('[^a-z]', '')) in ${JSON.stringify(FINE_EL)} and ${soglia("elettro")} <= m < 720 %}{% set el.x = el.x + [NE.get(s.entity_id, s.name) ~ ${J(t(" ha finito da ", " finished "))} ~ dur(m) | trim ~ ${J(t("", " ago"))}] %}{% set av.f = av.f + [s.entity_id ~ fa(m) | trim] %}{% endif %}{% endfor %}`);
      riga("el.x", t("Elettrodomestici che hanno finito: ", "Appliances that are done: ") + "{{ el.x | join('; ') }}");
    }
    if (C_.cons) {
      const id = C_.cons;
      R.push(`{% set co = namespace(n=0, s=0) %}{% for e in ${statDi(id)} %}{% set ts = as_timestamp(e.get('start'), 0) %}{% if e.get('mean') is number and ts > 0 and (ts | timestamp_custom('%H') | int) == now().hour and (ts | timestamp_custom('%Y-%m-%d')) != ${OGGI} %}{% set co.n = co.n + 1 %}{% set co.s = co.s + e.mean * ${fW(id)} %}{% endif %}{% endfor %}`
        + `{% set ora = ${jNum(id)} | float(-1) * ${fW(id)} %}{% set strano = co.n >= 3 and ora >= 300 and ora > 2 * co.s / co.n %}{% if strano %}{% set av.f = av.f + ['c'] %}{% endif %}`);
      riga("strano", t("Consumo strano: adesso ", "Unusual consumption: now ") + `{{ ora | round(0) | int }}` + t(" W, di solito a quest'ora ", " W, usually at this hour ") + "{{ (co.s / co.n) | round(0) | int }} W");
    }
    R.push(`{% set FI.avv = (av.f | join('|') | lower | regex_replace('[^a-z0-9à-ÿ]+', ''))[:200] %}`);
  });
  if (P.casa) blocco("casa", () => {
    if (P.casa.ap.length) {
      R.push(`{% set nomi = ${JSON.stringify(Object.fromEntries(P.casa.ap.map(id => [id, stessoNome(nm(id))])))} %}{% set ap = expand(${JSON.stringify(P.casa.ap)}) | selectattr('state', 'eq', 'on') | map(attribute='entity_id') | list %}`);
      riga("", t("Porte e finestre aperte: ", "Open doors and windows: ") + `{% if ap %}{% for x in ap[:6] %}{{ nomi.get(x, x) }}{{ ', ' if not loop.last }}{% endfor %}{% if ap | count > 6 %} ${t("e altre", "and")} {{ ap | count - 6 }}${t("", " more")}{% endif %}{% else %}${t("nessuna", "none")}{% endif %}`);
    }
    if (P.casa.bt.length) {
      R.push(`{% set bt = namespace(l=[]) %}` + P.casa.bt.map(b => `{% if ${jNum(b.id)} | is_number and ${jNum(b.id)} | float < ${b.s} %}{% set bt.l = bt.l + [${J(stessoNome(b.n))} ~ ' ' ~ (${jNum(b.id)} | float | round(0) | int) ~ '%'] %}{% endif %}`).join(""));
      riga("bt.l", t("Pile scariche: ", "Low batteries: ") + "{{ bt.l[:6] | join(', ') }}");
    }
    /* 📬 posta (0.8.38): le stesse parole dell'avviso della plancia */
    if (P.casa.posta) riga(`is_state('${P.casa.posta}', 'arrivata')`, t("È arrivata la posta (alle ", "The mail is here (at ") + `{{ as_timestamp(state_attr('${P.casa.posta}', 'arrivata_alle'), 0) | timestamp_custom('%H:%M') }})`);
  });
  if (P.agenda) blocco("agenda", () => {
    pre.push({ action: "calendar.get_events", target: { entity_id: P.agenda }, data: { duration: { hours: 36 } }, response_variable: "impegni", continue_on_error: true });
    R.push(`{% set ev = namespace(l=[]) %}{% if impegni is defined and impegni is mapping %}{% for v in impegni.values() %}{% for e in (v.get('events') or []) %}{% set ev.l = ev.l + [e] %}{% endfor %}{% endfor %}{% endif %}`);
    riga("", t("Impegni: ", "Events: ") + `{% for e in (ev.l | sort(attribute='start'))[:4] %}{{ (as_timestamp(e.start) | timestamp_custom('%d/%m %H:%M')) if 'T' in e.start else e.start }} {{ e.summary | truncate(60) }}{{ '; ' if not loop.last }}{% else %}${t("nessuno oggi e domani", "none today and tomorrow")}{% endfor %}`);
  });
  if (P.ricorrenze) blocco("ricorrenze", () => {
    pre.push({ action: "calendar.get_events", target: { entity_id: P.ricorrenze }, data: { duration: { hours: 48 } }, response_variable: "ricorrenze", continue_on_error: true });
    R.push(`{% set rc = namespace(l=[]) %}{% if ricorrenze is defined and ricorrenze is mapping %}{% for v in ricorrenze.values() %}{% for e in (v.get('events') or []) %}`
      + `{% set g = (e.get('start') or '') | string %}{% set ts = as_timestamp(g, 0) if 'T' in g else as_timestamp(g[:10] ~ 'T12:00:00', 0) %}`
      + `{% if (e.get('summary') or '') is search('${RICORR}', ignorecase=True) and g[:10] in [${OGGI}, ${DOMANI}] and ts > 0 %}{% set rc.l = rc.l + [gl(ts) | trim ~ ' ' ~ (e.summary | string)[:60]] %}{% endif %}{% endfor %}{% endfor %}{% endif %}`);
    riga("rc.l", t("Compleanni e ricorrenze: ", "Birthdays and anniversaries: ") + "{{ (rc.l | unique | list)[:4] | join('; ') }}");
  });
  if (P.raccolta) blocco("raccolta", () => {
    const Rc = P.raccolta;
    if (Rc.c.length) pre.push({ action: "calendar.get_events", target: { entity_id: Rc.c }, data: { duration: { hours: 54 } }, response_variable: "raccolta", continue_on_error: true });
    R.push(`{% set rf = namespace(l=[]) %}{% if now().hour >= 17 %}`
      + Rc.s.map(id => `{% if states(${JSON.stringify(id)}) not in ['unknown', 'unavailable', ''] %}{% set rf.l = rf.l + [states(${JSON.stringify(id)})[:60]] %}{% endif %}`).join("")
      + (Rc.c.length ? `{% if raccolta is defined and raccolta is mapping %}{% for v in raccolta.values() %}{% for e in (v.get('events') or []) %}{% if ((e.get('start') or '') | string)[:10] == ${DOMANI} %}{% set rf.l = rf.l + [(e.summary | string)[:60]] %}{% endif %}{% endfor %}{% endfor %}{% endif %}` : "")
      + (Rc.p ? `{% set pk = ${jList(Rc.p)}[(now() + timedelta(days=1)).weekday()] %}{% if pk and states(pk) not in ['unknown', 'unavailable', ''] %}{% set rf.l = rf.l + [states(pk)[:60]] %}{% endif %}` : "")
      + `{% endif %}`);
    riga("rf.l", t("Raccolta di domani: ", "Tomorrow's collection: ") + "{{ (rf.l | unique | list)[:5] | join(', ') }}");
  });
  if (P.squadra) blocco("squadra", () => {
    R.push(`{% set sq = namespace(f=[]) %}{% for s in expand(${JSON.stringify(P.squadra)}) %}{% set a = s.attributes %}{% set st = s.state | string | upper %}{% set d = as_timestamp(a.get('date'), 0) if a.get('date') else 0 %}`
      + `{% set tm = (a.get('team_name') or s.name) | string %}{% set op = (a.get('opponent_name') or '') | string %}{% set comp = (a.get('league_name') or a.get('league') or '') | string %}`
      + `{% set dove = ${J(t("in casa", "at home"))} if a.get('team_homeaway') == 'home' else ${J(t("in trasferta", "away"))} if a.get('team_homeaway') == 'away' else '' %}`
      + `{% set ris = tm ~ ' ' ~ (a.get('team_score') if a.get('team_score') is not none else '') ~ '-' ~ (a.get('opponent_score') if a.get('opponent_score') is not none else '') ~ ' ' ~ op %}`
      + `{% if st == 'IN' %}- ${t("Partita in corso: ", "Match in progress: ")}{{ ris }}{{ (', ' ~ a.clock) if a.get('clock') else '' }}\n{% set sq.f = sq.f + ['in' ~ ris] %}`
      + `{% elif d > 0 and op %}{% if st == 'PRE' and d > ${ADESSO} and d - ${ADESSO} < 259200 %}{% set g = gl(d) | trim %}`
      + `{% set tx = (${J(t("Partita di oggi: ", "Today's match: "))} if g == ${J(t("oggi", "today"))} else ${J(t("Prossima partita: ", "Next match: "))}) ~ tm ~ ${J(t(" contro ", " vs "))} ~ op ~ ', ' ~ g ~ ${J(t(" alle ", " at "))} ~ (d | timestamp_custom('%H:%M')) ~ ((', ' ~ dove) if dove else '') ~ ((', ' ~ comp) if comp else '') %}- {{ tx }}\n{% set sq.f = sq.f + [tx] %}`
      + `{% elif st == 'POST' and rec(d) | trim == 'True' %}{% set tx = ${J(t("Partita finita: ", "Match over: "))} ~ ris ~ ' (' ~ (${J(t("vinta", "won"))} if a.get('team_winner') == true else ${J(t("persa", "lost"))} if a.get('opponent_winner') == true else ${J(t("pareggio", "draw"))}) ~ ')' %}- {{ tx }}\n{% set sq.f = sq.f + [tx] %}{% endif %}{% endif %}{% endfor %}`
      + `{% set FI.squadra = (sq.f | join('|') | lower | regex_replace('[^a-z0-9à-ÿ]+', ''))[:200] %}`);
  });
  if (P.f1) blocco("f1", () => {
    const F1 = J("Formula 1, ");
    R.push(`{% set fu = namespace(l=[]) %}`);
    if (P.f1.next) {
      const a = k => `state_attr(${JSON.stringify(P.f1.next)}, '${k}')`;
      R.push(`{% set q = as_timestamp(${a("qualifying_start")} or ${a("qualifying_start_utc")} or '', 0) %}{% set r = as_timestamp(${a("race_start")} or ${a("race_start_utc")} or states(${JSON.stringify(P.f1.next)}), 0) %}`
        + `{% if r > ${ADESSO} - 10800 and r - ${ADESSO} < 259200 %}{% set fu.l = fu.l + [${F1} ~ (${a("race_name")} | string) ~ ': ' ~ ((${J(t("qualifiche ", "qualifying "))} ~ gl(q) | trim ~ ${J(t(" alle ", " at "))} ~ (q | timestamp_custom('%H:%M')) ~ ', ') if q > ${ADESSO} - 7200 else '') ~ ${J(t("gara ", "race "))} ~ gl(r) | trim ~ ${J(t(" alle ", " at "))} ~ (r | timestamp_custom('%H:%M'))] %}{% endif %}`);
    }
    if (P.f1.tt.length) R.push(`{% for s in expand(${JSON.stringify(P.f1.tt)}) %}{% set a = s.attributes %}{% set st = s.state | string | upper %}{% set d = as_timestamp(a.get('date'), 0) if a.get('date') else 0 %}{% set ev = (a.get('event_name') or a.get('league_name') or '') | string %}`
      + `{% if st == 'IN' %}{% set fu.l = fu.l + [${F1} ~ ev ~ ${J(t(": gara in corso", ": race in progress"))}] %}`
      + (P.f1.next ? "" : `{% elif st == 'PRE' and d > ${ADESSO} and d - ${ADESSO} < 259200 %}{% set fu.l = fu.l + [${F1} ~ ev ~ ': ' ~ ${J(t("gara ", "race "))} ~ gl(d) | trim ~ ${J(t(" alle ", " at "))} ~ (d | timestamp_custom('%H:%M'))] %}`)
      + `{% elif st == 'POST' and d > 0 and rec(d) | trim == 'True' %}{% set v = (((a.get('last_play') or '') | string).split(',')[0] | regex_replace('^ *1\\\\. *', '') | trim) or (a.get('team_name') if (a.get('team_score') | string) == '1' else '') %}`
      + `{% if v %}{% set fu.l = fu.l + [${F1} ~ ev ~ ${J(t(": ha vinto ", ": the winner is "))} ~ v] %}{% endif %}{% endif %}{% endfor %}`);
    R.push(`{% for x in fu.l | unique %}- {{ x }}\n{% endfor %}`);
  });
  if (P.persone) blocco("persone", () => {
    R.push(`{% set pp = expand(${JSON.stringify(P.persone)}) %}`);
    riga("", t("In casa: ", "Home: ") + `{{ pp | selectattr('state', 'eq', 'home') | map(attribute='name') | join(', ') or ${J(t("nessuno", "nobody"))} }}`);
  });
  if (P.carburante) blocco("carburante", () => {
    /* ⛽ (0.8.13): come rigaRiassunto della pagina Carburante, solo i carburanti con la tendenza oltre la soglia; il distributore dal sensore del minimo
       (cheapest_station) o, senza, dal primo della classifica (stations) */
    const so = +P.carburante.soglia || 2;
    R.push(`{% set cb = namespace(l=[]) %}`);
    for (const x of P.carburante.L) {
      const tr = x.ids.trend, mi = x.ids.min || x.ids.top; if (!tr || !mi) continue;
      /* 0.8.44: «stations» c'è solo nel sensore della classifica (top), non in quello del minimo: lo leggo da lì, con .get(), così se manca
         la riga salta il distributore senza errori nei log */
      const T = jNum(tr), M = jNum(mi), A = k => `state_attr(${JSON.stringify(mi)}, ${JSON.stringify(k)})`;
      const LS = x.ids.top ? `state_attr(${JSON.stringify(x.ids.top)}, 'stations')` : "none";
      R.push(`{% if ${T} | is_number and ${M} | is_number and (${T} | float | abs) >= ${so} %}{% set ls = ${LS} %}{% set l0 = ls[0] if ls is sequence and ls is not string and ls | count > 0 else {} %}{% set l0 = l0 if l0 is mapping else {} %}{% set st = ${A("cheapest_station")} or l0.get('name') %}{% set ind = ${A("cheapest_station_address")} or l0.get('address') %}{% set d = ${A("cheapest_station_distance_km")} or l0.get('distance_km') %}`
        + `{% set cb.l = cb.l + [${J(x.nome)} ~ (${J(t(" oggi costa meno del solito (", " costs less than usual today ("))} if (${T} | float) < 0 else ${J(t(" oggi costa più del solito (", " costs more than usual today ("))}) ~ ('+' if (${T} | float) > 0 else '−') ~ ((${T} | float | abs) | round(1)) ~ '%' ~ ${J(t(" sulla media degli ultimi giorni): il più basso in zona è ", " on the recent average): the lowest in the area is "))} ~ ((${M} | float) | round(3)) ~ ' ' ~ ${J(x.u)}`
        + ` ~ ((${J(t(" da ", " at "))} ~ st ~ ((', ' ~ ind) if ind else '') ~ ((${J(t(", a ", ", "))} ~ (d | round(1)) ~ ${J(t(" km", " km away"))}) if d is number else '')) if st else '')] %}{% endif %}`);
    }
    riga("cb.l", t("Carburante: ", "Fuel: ") + "{{ cb.l | join('; ') }}");
  });
  /* firme fatte dal testo (senza numeri o intere), poi tutto in ordine: data, momento, riassunto di prima, argomenti (⚠️ in cima) */
  for (const k of fatti) if (FIRMA_TESTO.includes(k)) R.push(`{% set FI.${k} = (b_${k} | lower | regex_replace('[^a-zà-ÿ]+', ''))[:200] %}`);
  for (const k of fatti) if (FIRMA_TUTTO.includes(k)) R.push(`{% set FI.${k} = (b_${k} | lower | regex_replace('[^a-z0-9à-ÿ]+', ''))[:200] %}`);
  const RS = "'sensor.nduja_riassunto'";
  R.push(`{% set pf = state_attr(${RS}, 'firme') %}{% set pf = pf if pf is mapping else {} %}{% set pt = (state_attr(${RS}, 'testo') or '') | string %}`);
  riga("", t("Data e ora: ", "Date and time: ") + "{{ gg[now().weekday()] }} {{ now().strftime('%d/%m/%Y %H:%M') }}");
  const M = MOM();
  riga("", t("Momento del giorno: ", "Time of day: ") + `{% set hh = now().hour %}{{ ${J(M.mattina)} if 6 <= hh < 11 else ${J(M.giorno)} if 11 <= hh < 18 else ${J(M.sera)} if 18 <= hh < 23 else ${J(M.notte)} }}`);
  riga(`pt | trim and as_timestamp(states(${RS}), 0) > 0`, t("Riassunto precedente (", "Previous summary (") + `{{ as_timestamp(states(${RS})) | timestamp_custom('%d/%m %H:%M') }}): «{{ (pt | replace('\\n', ' '))[:600] }}»`);
  for (const k of ORD) if (fatti.includes(k)) R.push(`{% if FI.${k} and pf.get('${k}') == FI.${k} and b_${k} | trim %}{{ b_${k} | replace('\\n', ${J(UG())} ~ '\\n') }}{% else %}{{ b_${k} }}{% endif %}`);
  R.push(`@@firme:v1` + ORD.filter(k => fatti.includes(k)).map(k => `{{ ('¦${k}=' ~ FI.${k}) if FI.${k} and b_${k} | trim else '' }}`).join(""));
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
Regole: al massimo ${n} frasi${n === 3 ? " brevi" : ""}; un argomento per frase, che comincia con il suo emoji (⚠️ avvisi urgenti, ☀️ meteo, 💧 terreno e irrigazione, 🏠 aria e casa, ⚡ energia, 🔔 avvisi, 📅 impegni, 🎂 compleanni, 🗑️ raccolta, ⚽ squadra, 🏎️ Formula 1, 👥 persone, ⛽ carburante); comincia dalle novità e da quello che c'è da fare adesso, e le righe con ⚠️ vanno all'inizio; segui il «Momento del giorno»; nei dati c'è il riassunto precedente: non ripetere quello che è uguale a prima (le righe con «(uguale a prima)»), a meno che sia urgente, e se lo ripeti usa parole diverse; se non è cambiato niente basta una frase (per esempio «Tutto tranquillo…»); nella frase del meteo, se il meteo è cambiato, di' com'è domani con la minima e la massima, se sono nei dati, e la pioggia in arrivo con l'orario, se c'è; consigli pratici (per esempio arieggiare, chiudere una finestra, rimandare l'irrigazione); niente dati inventati: se un dato manca non parlarne; niente saluti, titoli, elenchi o markdown. Tono ${T}.
Dati della casa:`, `You are a home's assistant. Write in English a summary for the people who live there, using only the data below.
Rules: at most ${n}${n === 3 ? " short" : ""} sentences; one topic per sentence, starting with its emoji (⚠️ urgent alerts, ☀️ weather, 💧 soil and irrigation, 🏠 air and home, ⚡ energy, 🔔 alerts, 📅 events, 🎂 birthdays, 🗑️ waste collection, ⚽ team, 🏎️ Formula 1, 👥 people, ⛽ fuel); start with what's new and what needs doing now, and lines with ⚠️ go first; follow the «Time of day»; the previous summary is in the data: don't repeat what's the same as before (lines marked «(same as before)») unless it's urgent, and if you repeat it use different words; if nothing changed one sentence is enough (e.g. «All quiet…»); in the weather sentence, if the weather changed, say what tomorrow looks like with the low and the high, if they are in the data, and the incoming rain with its time, if there is any; practical advice (e.g. air a room, close a window, postpone watering); no made-up data: if something is missing don't mention it; no greetings, titles, lists or markdown. Tone: ${T}.
Home data:`);
}
/** il messaggio completo per l'IA (anteprima in ⚙️ e Aggiorna) */
export async function richiesta() { return istruzioni() + "\n" + await datiPlancia(); }
/** il messaggio e le firme degli argomenti (per «Aggiorna»: le firme si salvano con il testo) */
async function richiestaF() { const D = await datiPlanciaF(); return { msg: istruzioni() + "\n" + D.testo, firme: D.firme }; }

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
    const { msg, firme } = await richiestaF();
    window.ndujaRiassuntoUltimo = msg;   // per le prove (tools/mock): l'ultima richiesta mandata
    const tx = pulisci(await chiediIA(ia, msg));
    if (!tx) throw new Error("empty");
    const salvato = casaOk && await casaCambia(SEZ, d => { d.testo = tx; d.quando = new Date().toISOString(); d.fonte = "plancia"; d.ia = ia; d.firme = firme; delete d.errore; });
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

/* ---------- ✨ «Com'è la casa?» nella chat dell'assistente (0.8.35) ---------- */
/** il riassunto di adesso per la chat: { stato: "ok" | "spento" | "vuoto" | "caricando", testo (con gli emoji, un capitolo per riga), voce, quando, puoAgg, lavora } */
export function riassuntoChat() {
  if (!prova(() => attiva() && pronta(), false)) return { stato: "spento" };
  const c = contenuto(); if (c.stato === "caricando") return { stato: "caricando" };
  const vero = MEM.testo && (!c.quando || MEM.testo.quando > c.quando) ? { ...c, testo: MEM.testo.testo, quando: MEM.testo.quando } : c;
  const { tx, q } = dataInFondo(pulisci(vero.testo || "")), cap = capitoli(tx);
  const puoAgg = modo() === "ia" ? !!iaScelta() : !!(C().agg && S[C().agg]);
  if (!cap.length) return { stato: "vuoto", puoAgg, lavora: !!STATO.lavora };
  return { stato: "ok", testo: cap.map(k => (k.e ? k.e + " " : "") + k.tx).join("\n"), voce: perVoce(tx), quando: q || vero.quando, puoAgg, lavora: !!STATO.lavora };
}
/** «fallo nuovo»: come ↻ Aggiorna della scheda (stesso blocco anti-ripetizione) */
export const aggiornaRiassunto = () => aggiorna();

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
    carburante: !!prova(() => modulo("carburante").principale(), null),
    squadra: prova(() => modulo("squadra").perRiassunto().length > 0, false), f1: prova(() => { const x = modulo("formula1").perRiassunto(); return !!(x.next || x.tt.length); }, false),
    raccolta: prova(() => { const F = fontiRaccolta(); return F.sensori.length + F.calendari.length > 0 || !!F.pacchetto; }, false), ricorrenze: calendari().length > 0 };
  /* come averla (0.8.34): gli argomenti che dipendono da un'integrazione che manca */
  const INT_ARG = { squadra: ["teamtracker"], f1: ["f1_sensor", "teamtracker"], raccolta: ["waste_collection_schedule"] };
  const comeAverla = Object.entries(INT_ARG).filter(([k, L]) => !disp[k] && prova(() => mancaInteg(L), false)).map(([k, L]) => { const a = ARG().find(x => x[0] === k);
    return `<div class="rz1ca"><span class="small">${a[1]} ${esc(a[2])}: ${k === "squadra" ? t("serve Team Tracker (dal Marketplace/HACS, vasqued2/ha-teamtracker) con la tua squadra.", "needs Team Tracker (from the Marketplace/HACS, vasqued2/ha-teamtracker) with your team.") : k === "f1" ? t("serve F1 Sensor oppure Team Tracker con la Formula 1 (Marketplace/HACS).", "needs F1 Sensor or Team Tracker with Formula 1 (Marketplace/HACS).") : t("serve Waste Collection Schedule (Marketplace/HACS) o un calendario della raccolta (pagina ♻️).", "needs Waste Collection Schedule (Marketplace/HACS) or a collection calendar (♻️ page).")}</span><span class="rz1b">${pulsanti(L, false)}</span></div>`; }).join("");
  const minuti_ = (k, n) => `<label class="fld1"><span>${n}</span><input type="number" inputmode="numeric" min="1" max="720" step="1" value="${soglia(k)}" data-chg="rsSo" data-k="${k}"></label>`;
  const opzMeteo = argOn("meteo") && disp.meteo && prova(() => modulo("meteo").haStazione(), false) ? `${ck(stazOn(), "rsStaz", "staz", "🌡️ " + t("Meteo di oggi dalla stazione di casa", "Today's weather from your home station"), t("temperatura, minima e massima di oggi, pioggia", "temperature, today's low and high, rain"))}` : "";
  const conPv = argOn("energia") && P.energia?.pv.length;
  const opzPv = conPv ? `${ck(pvOn(), "rsPv", "pv", "☀️ " + t("Fotovoltaico: rispetto al solito e «buon momento»", "Solar: compared with usual and «good time»"), t("produzione di oggi rispetto agli ultimi 7 giorni alla stessa ora; «buon momento per lavatrice o lavastoviglie» quando il sole avanza e la batteria è carica", "today's production vs the last 7 days at the same time; «good time for the washer or dishwasher» when there's spare sun and the battery is full"))}` : "";
  const opzPvW = conPv && pvOn() ? `<div class="row rz1tm"><label class="fld1"><span>☀️ ${t("«Buon momento» se il sole avanza almeno (W)", "«Good time» if spare sun is at least (W)")}</span><input type="number" inputmode="numeric" min="100" max="20000" step="100" value="${soglia("pvW")}" data-chg="rsSo" data-k="pvW"></label></div>` : "";
  const opzAvv = argOn("casa") ? `<div class="fl1">🔔 ${t("Avvisi col tempo", "Alerts over time")}</div>
    <div class="cks1">${AV().map(([k, e, n]) => ck(avOn(k), "rsAv", k, e + " " + n)).join("")}</div>
    ${avOn("aperti") ? `<div class="row rz1tm rz1so">${minuti_("garage", "🚗 " + t("Garage (min)", "Garage (min)"))}${minuti_("cancello", "🚧 " + t("Cancello (min)", "Gate (min)"))}${minuti_("porta", "🚪 " + t("Porte (min)", "Doors (min)"))}${minuti_("finestra", "🪟 " + t("Finestre (min)", "Windows (min)"))}</div>` : ""}
    ${avOn("luci") || avOn("elettro") ? `<div class="row rz1tm rz1so">${avOn("luci") ? minuti_("luci", "💡 " + t("Nessuno passa da (min)", "Nobody around for (min)")) : ""}${avOn("elettro") ? minuti_("elettro", "🧺 " + t("Finito da (min)", "Done for (min)")) : ""}</div>` : ""}
    <p class="small muted rz1n">${t("Dopo quanti minuti un'apertura è «aperta da troppo» (con la pioggia in arrivo entro 2 ore o fuori sotto gli 8 °C le finestre si dicono subito); luci accese dove i sensori di movimento non vedono nessuno da quei minuti, o di giorno con il sole alto e il cielo sereno; elettrodomestici col sensore di stato del produttore. Ogni avviso si ripete solo se peggiora.", "After how many minutes an opening is «open too long» (with rain within 2 hours or below 8 °C outside, windows are reported straight away); lights on where motion sensors haven't seen anyone for those minutes, or in daytime with high sun and clear sky; appliances with the maker's status sensor. Each alert is repeated only if it gets worse.")}</p>` : "";
  const nessuna = t("non c'è in casa", "not in your home");
  const corpoIA = !I.length ? `<div class="note1">${t("In Home Assistant non c'è ancora un'IA. Aggiungine una (Google Gemini ha un piano gratuito; anche OpenAI, Anthropic o Ollama sul tuo computer) da Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione. Poi torna qui.", "There's no AI in Home Assistant yet. Add one (Google Gemini has a free tier; also OpenAI, Anthropic or Ollama on your own computer) from Settings → Devices & services → ＋ Add integration. Then come back here.")}
      <div class="rz1b" style="margin-top:8px">${pulsanti(IA)}</div></div>`
    : `<div class="fl1">🤖 ${t("Quale IA", "Which AI")}</div><div class="stack">${I.map(id => `<button class="li ${id === ia ? "sel1" : ""}" data-act="rsIA" data-id="${esc(id)}"><span class="ic">${id.startsWith("ai_task.") ? "✨" : "💬"}</span><div class="tx"><b>${esc(nomeIA(id))}</b><span>${id.startsWith("ai_task.") ? t("Compito IA (ai_task.generate_data)", "AI task (ai_task.generate_data)") : t("Agente di conversazione (conversation.process)", "Conversation agent (conversation.process)")} · ${esc(id)}</span></div>${id === ia ? `<span class="st">✓</span>` : ""}</button>`).join("")}</div>
    <div class="fl1">🗣️ ${t("Tono", "Tone")}</div>${seg(TONI(), tono(), "rsTono")}
    <div class="fl1">📏 ${t("Lunghezza", "Length")}</div>${seg(LUNG(), lung(), "rsLung")}
    <p class="small muted rz1n">${lung() === "medio" ? t("Fino a 4 frasi.", "Up to 4 sentences.") : t("Fino a 3 frasi brevi.", "Up to 3 short sentences.")}</p>
    <div class="fl1">📋 ${t("Di cosa parla", "What it covers")}</div><div class="cks1">${ARG().map(([k, e, n]) => ck(argOn(k) && disp[k], "rsArg", k, e + " " + n, !disp[k] ? nessuna : k === "agenda" || k === "persone" || k === "squadra" || k === "f1" || k === "ricorrenze" ? t("spento se non lo scegli", "off unless you choose it") : k === "raccolta" ? t("spento se non lo scegli · detta la sera", "off unless you choose it · said in the evening") : k === "carburante" ? t(`spento se non lo scegli · solo quando costa più o meno del solito (oltre il ${fnum(prova(() => modulo("carburante").sogliaTrend(), 2), 1)}%)`, `off unless you choose it · only when it costs more or less than usual (beyond ${fnum(prova(() => modulo("carburante").sogliaTrend(), 2), 1)}%)`) : "", !disp[k])).join("")}</div>
    ${comeAverla}${opzMeteo || opzPv ? `<div class="cks1">${opzMeteo}${opzPv}</div>` : ""}${opzPvW}${opzAvv}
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
  /* 0.8.34: i dati si preparano in una variabile (nduja_dati: testo, poi «@@firme:» e le firme degli argomenti), così le firme si salvano con il testo */
  const ia = iaScelta(), D = datiModello(), msg = istruzioni() + "\n" + "{{ nduja_dati.split('@@firme:')[0] }}";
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
    actions: [...D.pre, { variables: { nduja_dati: D.testo } }, chiedi,
      { if: [{ condition: "template", value_template: `{{ risposta is defined and ${TX} | trim != '' }}` }],
        then: [{ action: "nduja_dashboard.salva_riassunto", data: { testo: `{{ ${TX} | trim }}`, firme: "{{ (nduja_dati.split('@@firme:') + [''])[1] }}" } }],
        else: [{ action: "nduja_dashboard.salva_riassunto", data: { errore: `{{ ${ERR} }}` } }] }],
    mode: "single", max_exceeded: "silent" };
}
/** impronta dell'automazione, per sapere se va riscritta */
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.triggers, cfg.conditions, cfg.actions])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false, SV_ULT = null;
/** c'è recorder.get_statistics? (Home Assistant 2025.8 e dopo): senza, l'automazione si fermerebbe, quindi niente statistiche */
const haStatistiche = () => !!(SV_ULT || servizi())?.recorder?.get_statistics;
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
  SV_ULT = sv;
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
/* 0.8.34: avvisi col tempo, soglie, stazione meteo e fotovoltaico */
ACT.rsAv = el => { const k = el.dataset.k; scelta(r => { const a = r.av = { ...(r.av || {}) }; if (avOn(k)) a[k] = false; else delete a[k]; if (!Object.keys(a).length) delete r.av; }); };
ACT.rsStaz = () => scelta(r => { if (stazOn()) r.staz = false; else delete r.staz; });
ACT.rsPv = () => scelta(r => { if (pvOn()) r.pv = false; else delete r.pv; });
CHG.rsSo = el => { const k = el.dataset.k, [a, b] = SO_LIM[k] || [1, 720], v = Math.round(+String(el.value).replace(",", "."));
  if (!(v >= a && v <= b)) { el.value = soglia(k); return toast(t(`Scegli un numero tra ${a} e ${b}`, `Pick a number between ${a} and ${b}`), true); }
  scelta(r => { const o = r.so = { ...(r.so || {}) }; if (v === SO0[k]) delete o[k]; else o[k] = v; if (!Object.keys(o).length) delete r.so; }, "🔔 " + v + (k === "pvW" ? " W" : " min")); };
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
