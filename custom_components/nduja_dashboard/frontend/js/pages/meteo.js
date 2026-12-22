/* Meteo: pagina completa dal meteo di casa (weatherEnt, scelto in Home → ✏️) o da un altro meteo scelto su questo dispositivo (📍).
   A) Adesso: la scena animata dell'Energia (scenaenergia.js: solo cielo, colline e casa) con temperatura e cielo, poi le tessere:
      percepita, umidità, pressione, vento con la bussola, UV, visibilità, alba e tramonto (compaiono solo se il meteo ha quel dato).
   B) Previsioni: ora per ora (weather.get_forecasts «hourly», 24 o 48 ore) con il grafico di temperatura e probabilità di pioggia;
      giornaliere («daily», oppure «twice_daily» unite per giorno) per 7-10 giorni con le barre minima-massima.
   C) Sensori di casa: stazione meteo o sensori esterni (temperatura, umidità, pluviometro, anemometro, direzione, pressione, UV),
      trovati da soli o scelti dall'amministratore (⚙️), con accanto il valore della previsione. I servizi di previsione non contano.
   D) Allerte: Meteoalarm, Protezione Civile, DWD, Météo-France, NWS e simili, o il meteo stesso; in evidenza con il colore del livello.
      In Home, negli Avvisi, da arancione in su (il livello lo sceglie l'amministratore).
   E) Radar: solo se c'è una telecamera radar in Home Assistant o un indirizzo immagine scritto dall'amministratore: niente di nascosto.
   Scelte della casa (LAYOUT.meteo, solo amministratori):
     { sensori: { temp, hum, pioggia, intensita, piove, vento, raffica, dir, pressione, uv: entity_id | "none" },
       allerte: { piu: [entity_id], meno: [entity_id], home: 3 (2 giallo, 3 arancione, 4 rosso, 0 mai) },
       radar: { cam: entity_id | "none", url: "", min: 5 }, pioggiaPr: % da cui la pioggia è «probabile» (senza = 50),
       ordine: [sezione…], nascoste: [sezione…] (✏️ Modifica, 0.8.6), riepilogo: "sopra" (riepilogo della stazione sopra la casetta; senza = sotto) }
   Scelte di questo dispositivo: nduja_meteoEnt (meteo da mostrare), nduja_meteoOre (24 | 48), nduja_meteoRadar (cam | url). */
import { S, REG, AREAS, ACT, CHG, LAYOUT, VISTE, PAGES, utenteCfg, IT, t, LOC, esc, fnum, nm, nmHA, ok, attr, unit, deviceClass, allEnts, areaOf, page,
  forecast, weatherEnt, WX, hhmm, sGet, sSet, render, openSheet, closeSheet, isAdmin, toast, durata, linkIntegrazione, memoVer, idsDispositivo, idsDi, memoGen,
  ws, cached, DEVICES, ago, UI } from "../core.js";
import { cambia, scegli, indirizzoLocale } from "../edit.js";
import { TRASCINA, riordina } from "../trascina.js";
import { statistiche, barre, grafico } from "../grafici.js";
import { scena, sole } from "../scenaenergia.js";
import { astroCard, diAstro, haAstro, SOGLIE_ASTRO, sogliaAstro } from "../astro.js";
import { funzione, rigaFunzione } from "../integrazioni.js";

const C = () => LAYOUT.meteo || {};
const G = 864e5;
const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };
const A = (w, k) => num(attr(w, k));
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
/** da quale probabilità (%) la pioggia è «probabile»: 50, o quella scelta dall'amministratore in ⚙️ (LAYOUT.meteo.pioggiaPr) */
const PR = [20, 30, 40, 50, 60, 70, 80];
const soglPioggia = () => { const v = +C().pioggiaPr; return PR.includes(v) ? v : 50; };

export const sogliaPioggia = () => soglPioggia();
/** il meteo dà le previsioni ora per ora? */
export const haOrarie = w => !!w && puo(w, F_ORA);
/** pioggia nelle prossime 24 ore dalle previsioni orarie H (da adesso), uguale per la pagina e per il riassunto (0.8.8, #9).
    statoAdesso: lo stato del meteo. null = niente previsioni; { k: "no" } = niente pioggia; { k: "ora", fine: ms | null } = piove adesso
    (fine: quando dovrebbe smettere); { k: "arriva", ms, p, neve } = la prima ora con la probabilità oltre la soglia (o con pioggia o neve) */
export function pioggiaInArrivo(statoAdesso, H, sp = soglPioggia()) {
  const L = (H || []).slice(0, 24); if (!L.length) return null;
  const i = L.findIndex(f => (num(f.precipitation_probability) || 0) >= sp || /rain|pour|lightning-rainy|snow|hail/.test(f.condition || ""));
  if (i < 0) return { k: "no" };
  if (i === 0 && /rain|pour|snow|hail|lightning/.test(statoAdesso || "")) {
    const j = L.findIndex(f => (num(f.precipitation_probability) || 0) < sp - 10 && !/rain|pour|snow|hail|lightning/.test(f.condition || ""));
    return { k: "ora", fine: j > 0 ? Date.parse(L[j].datetime) : null };
  }
  return { k: "arriva", ms: Date.parse(L[i].datetime), p: num(L[i].precipitation_probability), neve: /snow/.test(L[i].condition || "") };
}

/* ---------- quale meteo ---------- */
/** il meteo di questa pagina: quello scelto su questo dispositivo, altrimenti quello di casa */
export const meteoPagina = () => { const s = sGet("meteoEnt"); return s && S[s] ? s : weatherEnt(); };
const meteiTutti = () => idsDi("weather").filter(id => !REG[id]?.hidden && !diAstro(id));   // AstroWeather ha la sua sezione 🔭 (astro.js)
/* funzioni del meteo (WeatherEntityFeature): previsioni giornaliere, orarie, due volte al giorno */
const F_GIORNO = 1, F_ORA = 2, F_META = 4;
const puo = (w, f) => ((+attr(w, "supported_features") || 0) & f) === f;

/* ---------- unità e conversioni ---------- */
const fahr = w => /F/.test(attr(w, "temperature_unit") || "");
const inC = (v, w) => v == null ? null : fahr(w) ? (v - 32) * 5 / 9 : v;
const uVento = w => attr(w, "wind_speed_unit") || "km/h";
const kmh = (v, u = "km/h") => v == null ? null : /m\/s/i.test(u) ? v * 3.6 : /mph/i.test(u) ? v * 1.609 : /kn|kt/i.test(u) ? v * 1.852 : /ft\/s/i.test(u) ? v * 1.097 : v;
const hPa = (v, u = "hPa") => v == null ? null : /inhg/i.test(u) ? v * 33.864 : /mmhg/i.test(u) ? v * 1.3332 : /kpa/i.test(u) ? v * 10 : /psi/i.test(u) ? v * 68.948 : v;
const km = (v, u = "km") => v == null ? null : /mi/i.test(u) ? v * 1.609 : /^m$/i.test(u) ? v / 1000 : v;
const gr = v => v == null ? "—" : fnum(v, Math.abs(v) < 10 && v % 1 ? 1 : 0) + "°";
const intero = v => v == null ? "—" : fnum(v, 0);

/* colore di una temperatura (in °C): viola, blu, verde, giallo, arancio, rosso */
const SCALA_T = [[-10, [94, 92, 230]], [0, [100, 210, 255]], [10, [48, 209, 88]], [20, [255, 214, 10]], [28, [255, 159, 10]], [36, [255, 69, 58]]];
function coloreT(c) {
  if (c == null) return "#8e8e93";
  if (c <= SCALA_T[0][0]) return `rgb(${SCALA_T[0][1]})`;
  for (let i = 1; i < SCALA_T.length; i++) if (c <= SCALA_T[i][0]) {
    const [a, ca] = SCALA_T[i - 1], [b, cb] = SCALA_T[i], k = (c - a) / (b - a);
    return `rgb(${ca.map((v, j) => Math.round(v + (cb[j] - v) * k)).join(",")})`;
  }
  return `rgb(${SCALA_T[SCALA_T.length - 1][1]})`;
}

/* ---------- vento ---------- */
const PUNTI = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** direzione in gradi: numero, oppure sigla (N, NNE… anche in italiano con la O di ovest) */
export function gradi(v) {
  if (v == null || v === "") return null;
  const n = parseFloat(v); if (!isNaN(n)) return ((n % 360) + 360) % 360;
  const i = PUNTI.indexOf(String(v).toUpperCase().trim().replace(/O/g, "W")); return i < 0 ? null : i * 22.5;
}
const sigla = g => (IT ? ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"] : PUNTI)[Math.round(g / 22.5) % 16];
const DIR8 = () => [t("nord", "north"), t("nord-est", "north-east"), t("est", "east"), t("sud-est", "south-east"), t("sud", "south"), t("sud-ovest", "south-west"), t("ovest", "west"), t("nord-ovest", "north-west")];
const VENTI = ["tramontana", "grecale", "levante", "scirocco", "ostro", "libeccio", "ponente", "maestrale"];
/** «da nord-ovest (maestrale)»: da dove arriva il vento; in italiano anche il nome del vento */
const daDove = g => { const i = Math.round(g / 45) % 8; return t("da ", "from ") + DIR8()[i] + (IT ? ` (${VENTI[i]})` : ""); };
const BF = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
const BFN = () => IT ? ["calma", "bava di vento", "brezza leggera", "brezza tesa", "vento moderato", "vento teso", "vento fresco", "vento forte", "burrasca", "burrasca forte", "tempesta", "fortunale", "uragano"]
  : ["calm", "light air", "light breeze", "gentle breeze", "moderate breeze", "fresh breeze", "strong breeze", "near gale", "gale", "strong gale", "storm", "violent storm", "hurricane"];
const beaufort = k => { let i = 0; while (i < BF.length && k >= BF[i]) i++; return i; };
/** bussola: la freccia va dove soffia il vento (la coda è da dove arriva) */
function bussola(g, piccola) {
  const tacche = Array.from({ length: 16 }, (_, i) => `<path d="M0 -28V${i % 4 ? -25.5 : -23}" transform="rotate(${i * 22.5})"/>`).join("");
  const card = [["N", 0], [t("E", "E"), 90], ["S", 180], [t("O", "W"), 270]].map(([l, a]) => { const r = a * Math.PI / 180;
    return `<text x="${(Math.sin(r) * 16.5).toFixed(1)}" y="${(-Math.cos(r) * 16.5 + 3.4).toFixed(1)}" class="${a ? "" : "nn"}">${l}</text>`; }).join("");
  return `<svg class="mt1bs ${piccola ? "pk" : ""}" viewBox="-32 -32 64 64" aria-hidden="true"><circle class="o" r="30"/><g class="tk">${tacche}</g>${piccola ? "" : card}
    ${g == null ? "" : `<g transform="rotate(${Math.round(g + 180)})"><g class="fr"><path d="M0 -27L6.5 -14.5H2V22H-2V-14.5H-6.5Z"/><circle cy="22" r="3.2"/></g></g>`}</svg>`;
}

/* ---------- percepita (se il meteo non la dà: temperatura apparente di Steadman, con umidità e vento) ---------- */
function percepita(w) {
  const a = A(w, "apparent_temperature"); if (a != null) return { v: a, calc: false };
  const T = inC(A(w, "temperature"), w), RH = A(w, "humidity"), v = kmh(A(w, "wind_speed"), uVento(w));
  if (T == null || RH == null || v == null) return null;
  const e = RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T)), at = T + .33 * e - .7 * (v / 3.6) - 4;
  return { v: fahr(w) ? at * 9 / 5 + 32 : at, calc: true };
}

/* ---------- previsioni ---------- */
const inizioOggi = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const giornoDi = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** previsioni orarie da adesso (l'ora in corso compresa) */
function orarie(w) {
  if (!puo(w, F_ORA)) return [];
  const da = Date.now() - 3600e3;
  return (forecast(w, "hourly") || []).filter(f => Date.parse(f.datetime) > da);
}
/** previsioni per giorno da oggi: giornaliere, oppure le due metà del giorno (giorno e notte) unite */
function giornaliere(w) {
  const tipo = puo(w, F_GIORNO) ? "daily" : puo(w, F_META) ? "twice_daily" : null; if (!tipo) return [];
  const F = (forecast(w, tipo) || []).filter(f => giornoDi(Date.parse(f.datetime)) >= inizioOggi());
  if (tipo === "daily") return F.slice(0, 10).map(f => ({ ...f, g: giornoDi(Date.parse(f.datetime)) }));
  const per = new Map();
  for (const f of F) { const g = giornoDi(Date.parse(f.datetime)); (per.get(g) || per.set(g, []).get(g)).push(f); }
  return [...per.entries()].slice(0, 10).map(([g, L]) => {
    const T = L.flatMap(f => [num(f.temperature), num(f.templow)]).filter(v => v != null), giorno = L.find(f => f.is_daytime !== false) || L[0];
    const P = L.map(f => num(f.precipitation_probability)).filter(v => v != null), mm = L.map(f => num(f.precipitation)).filter(v => v != null);
    return { ...giorno, g, temperature: T.length ? Math.max(...T) : null, templow: T.length > 1 ? Math.min(...T) : null,
      precipitation_probability: P.length ? Math.max(...P) : null, precipitation: mm.length ? mm.reduce((a, b) => a + b, 0) : null };
  });
}
/* notte o giorno di un'ora delle previsioni: is_daytime se c'è, altrimenti dall'orario di alba e tramonto */
function minutiSole() {
  const s = sole(), m = ms => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  return [s.alba ? m(s.alba) : 420, s.tramonto ? m(s.tramonto) : 1140];
}
function icona(cond, notte) {
  if (notte && (cond === "sunny" || cond === "clear-night")) return "🌙";
  if (notte && cond === "partlycloudy") return "☁️";
  return (WX()[cond] || ["·"])[0];
}

/* ================= D) allerte ================= */
const PIATT_ALL = /^(meteoalarm|dpc|meteo_france|dwd_weather_warnings|nws_alerts|weatheralerts|met_alerts|meteoswiss|knmi|allertameteo|allerta_meteo|protezione_civile|italian_civil_protection)$/;
const NOME_ALL = /allert|alert|warning|warnung|vigilan|meteoalarm|protezione.?civile|(^|[._ ])dpc([._ ]|$)/i;
const NON_ALL = /batter|door|porta|finestr|window|smoke|fumo|\bgas\b|leak|perdit|allagament|update|aggiorn|cpu|disk|ups|filtr|filter|manuten|maintenance|tesla|stampant|printer|tamper|manomiss|lavatric|washer|dryer|frigo|fridge|caldaia|boiler|pomp|pump|inverter|solar|router|fritz|server|nas\b|intrus|siren|sirena|sicurezza|security|motion|movimento|presence|presenza|lock|serratur|robot|vacuum|car\b|auto_|veicol|vehicle|phone|telefono/i;
const LIV = () => ({ 2: [t("Allerta gialla", "Yellow warning"), "#ffd60a", "🟡"], 3: [t("Allerta arancione", "Orange warning"), "#ff9f0a", "🟠"], 4: [t("Allerta rossa", "Red warning"), "#ff453a", "🔴"] });
const LIV_TXT = [[/rosso|rossa|(^|[^a-z])red([^a-z]|$)|rouge|(^|[^a-z])rot([^a-z]|$)|extreme|estrem|viola|purple/i, 4], [/arancio|orange|severe|markant/i, 3], [/giall|yellow|jaune|gelb|moderat/i, 2],
  [/verde|green|(^|[^a-z])vert([^a-z]|$)|grün|gruen|minor|nessun|none|keine|aucun|no warning|nessuna/i, 1]];
const livTesto = s => { s = String(s ?? ""); for (const [re, v] of LIV_TXT) if (re.test(s)) return v; return 0; };
/** livello da un colore (#rrggbb): rosso/viola 4, arancio 3, giallo 2, verde 1 */
function livColore(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "").trim()); if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx - mn < .15) return 0;
  let h = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn); h = (h * 60 + 360) % 360;
  return h < 14 || h >= 260 ? 4 : h < 38 ? 3 : h < 72 ? 2 : h < 170 ? 1 : 0;
}
const TIPI_MA = () => ({ 1: ["💨", t("Vento", "Wind")], 2: ["❄️", t("Neve e ghiaccio", "Snow and ice")], 3: ["⛈️", t("Temporali", "Thunderstorms")], 4: ["🌫️", t("Nebbia", "Fog")],
  5: ["🥵", t("Caldo", "High temperature")], 6: ["🥶", t("Freddo", "Low temperature")], 7: ["🌊", t("Mareggiate", "Coastal event")], 8: ["🔥", t("Incendi boschivi", "Forest fire")],
  9: ["🏔️", t("Valanghe", "Avalanches")], 10: ["🌧️", t("Pioggia", "Rain")], 12: ["🌊", t("Alluvioni", "Flooding")], 13: ["🌧️", t("Pioggia e alluvioni", "Rain and flooding")] });
const ICONA_ALL = [[/temporal|thunder|orage|gewitter|fulmin|lightning/i, "⛈️"], [/vent|wind|sturm|böe|boe|bufer|burrasc|gale/i, "💨"], [/neve|snow|ghiacc|\bice\b|neige|verglas|schnee|glätte|gelat/i, "❄️"],
  [/nebbia|fog|brouill|nebel/i, "🌫️"], [/caldo|heat|canicul|hitze|ondat/i, "🥵"], [/freddo|cold|frost|grand froid|gelo/i, "🥶"], [/idrogeo|idraul|alluvion|flood|inond|hochwasser|piena|frane/i, "🌊"],
  [/pioggia|rain|pluie|regen|precipit/i, "🌧️"], [/incend|fire|feu|waldbrand/i, "🔥"], [/valang|avalanch|lawin/i, "🏔️"], [/mare|coast|vagues|submersion|wave|mareggiat/i, "🌊"]];
const iconaAllerta = s => (ICONA_ALL.find(([re]) => re.test(s || "")) || [0, "⚠️"])[1];
/** legge un'allerta da un insieme di attributi (Meteoalarm, DPC, voci delle liste di NWS…); stato = stato dell'entità */
function leggiAllerta(x, stato) {
  const g = (...K) => { for (const k of K) for (const n of [k, k.toLowerCase(), k[0].toUpperCase() + k.slice(1)]) { const v = x?.[n]; if (v != null && v !== "") return v; } };
  const al = g("awareness_level"), at = g("awareness_type");
  let lv = 0;
  if (al != null) { const m = String(al).match(/^\s*(\d)/); lv = livTesto(al) || (m ? Math.min(4, +m[1]) : 0); }
  if (!lv) lv = livTesto(g("color", "colore", "level_color", "colour")) || livColore(g("color", "colore", "colour"));
  if (!lv) { const l = g("level", "livello", "alert_level", "warning_level", "severity", "severita", "gravita"); if (l != null) lv = /^\s*\d+\s*$/.test(l) ? Math.min(4, +l) : livTesto(l); }
  if (!lv && stato != null) lv = /^\s*\d+\s*$/.test(stato) ? Math.min(4, +stato) : livTesto(stato);
  const tm = at != null ? String(at).match(/^\s*(\d+)/) : null, tipo = tm ? TIPI_MA()[+tm[1]] : null;
  const titolo = String(g("headline", "event", "title", "titolo", "evento", "rischio", "risk", "name") || (tipo ? tipo[1] : at ? String(at).replace(/^\s*\d+\s*;\s*/, "") : "") || "");
  return { lv, titolo, ic: tipo ? tipo[0] : iconaAllerta(titolo + " " + (at || "") + " " + (g("event") || "")),
    testo: String(g("description", "descrizione", "instruction", "info", "message", "messaggio") || ""), da: g("onset", "effective", "start", "inizio", "from", "valid_from"),
    a: g("expires", "ends", "end", "fine", "until", "to", "valid_to") };
}
/** tutte le allerte di un'entità (alcune ne hanno più di una) */
function allerteDi(id) {
  const s = S[id]; if (!s || !ok(id)) return [];
  const a = s.attributes || {}, base = { id, fonte: nm(id) }, out = [], dom = id.split(".")[0];
  /* liste negli attributi: NWS Alerts, weatheralerts, alcuni meteo */
  const lista = [a.alerts, a.Alerts, a.warnings, a.Warnings].find(Array.isArray);
  if (lista) { lista.forEach((x, i) => { const o = leggiAllerta(x); if (o.lv >= 2) out.push({ ...base, ...o, k: id + ":" + i }); }); }
  else if (a.warning_1_name != null || a.warning_count != null) {   // DWD
    for (let i = 1; i <= 20; i++) { const n = a[`warning_${i}_name`]; if (!n) break;
      const lv = livColore(a[`warning_${i}_color`]) || [0, 2, 3, 4, 4][+a[`warning_${i}_level`]] || 0;
      if (lv >= 2) out.push({ ...base, k: id + ":" + i, lv, titolo: String(n), ic: iconaAllerta(n), testo: String(a[`warning_${i}_headline`] || a[`warning_${i}_description`] || ""), da: a[`warning_${i}_start`], a: a[`warning_${i}_end`] }); }
  } else if (REG[id]?.platform === "meteo_france" || /^(vert|jaune|orange|rouge)$/i.test(s.state)) {   // Météo-France: un attributo per rischio
    for (const [k, v] of Object.entries(a)) if (typeof v === "string" && /^(vert|jaune|orange|rouge)$/i.test(v)) { const lv = livTesto(v); if (lv >= 2) out.push({ ...base, k: id + ":" + k, lv, titolo: k, ic: iconaAllerta(k), testo: "" }); }
    if (!out.length) { const lv = livTesto(s.state); if (lv >= 2) out.push({ ...base, k: id, lv, titolo: nm(id), ic: "⚠️", testo: "" }); }
  } else if (dom === "weather") {
    if (s.state === "exceptional") out.push({ ...base, k: id, lv: 3, titolo: t("Condizioni eccezionali", "Exceptional conditions"), ic: "⚠️", testo: "" });
  } else if (dom !== "binary_sensor" || s.state === "on") {
    const o = leggiAllerta(a, dom === "binary_sensor" ? null : s.state);
    if (dom === "binary_sensor" && !o.lv) o.lv = 2;    // acceso ma senza colore: allerta generica
    if (o.lv >= 2) out.push({ ...base, ...o, k: id, titolo: o.titolo || nm(id) });
  }
  /* finite: via; quelle che iniziano più avanti restano (con «da …») */
  return out.filter(o => { const f = Date.parse(o.a); return isNaN(f) || f > Date.now(); });
}
/** fonti di allerte trovate da sole (per integrazione o per nome) */
export const fontiAuto = memoGen(() => fontiTrovate());   // nomi, integrazioni e categorie cambiano solo col registro (0.7.65)
function fontiTrovate() {
  return Object.keys(S).filter(id => /^(sensor|binary_sensor)\./.test(id) && (PIATT_ALL.test(REG[id]?.platform || "")
    || (!REG[id]?.hidden && REG[id]?.cat == null && NOME_ALL.test(id + " " + nmHA(id)) && !NON_ALL.test(id + " " + nmHA(id)) && !(id.startsWith("binary_sensor.") && deviceClass(id)))));
}
/** le fonti delle allerte usate dalla pagina: quelle trovate da sole più quelle aggiunte in ⚙️, meno quelle tolte (le usa anche il riassunto, 0.8.8) */
export const fonti = () => { const al = C().allerte || {}, meno = al.meno || []; return [...new Set([...fontiAuto(), ...(al.piu || [])])].filter(id => S[id] && !meno.includes(id)); };
/** allerte attive (gialle, arancioni, rosse) dalle fonti e dal meteo, la più grave prima */
export function allerte(w = weatherEnt()) {
  const L = [...fonti(), ...(w ? [w] : [])].flatMap(id => { try { return allerteDi(id); } catch { return []; } });
  const visti = new Set();
  return L.filter(a => { const k = a.lv + "|" + a.titolo.toLowerCase() + "|" + (a.da || "") + "|" + (a.a || ""); if (visti.has(k)) return false; visti.add(k); return true; })
    .sort((x, y) => y.lv - x.lv || (Date.parse(x.da) || 0) - (Date.parse(y.da) || 0));
}
/** un'allerta che parla di pioggia, temporali, alluvioni o neve (per non contraddirla con «niente pioggia», #49) */
const allertaPioggia = a => /🌧️|⛈️|🌊|❄️/.test(a.ic || "") || /piogg|precipit|rain|temporal|thunder|idrogeo|idraul|alluvion|flood|neve|snow/i.test(a.titolo || "");
const quando = a => {
  const d = Date.parse(a.da), f = Date.parse(a.a), fmt = ms => { const x = new Date(ms), oggi = giornoDi(ms) === inizioOggi(), dom = giornoDi(ms) === inizioOggi() + G;
    return (oggi ? t("oggi", "today") : dom ? t("domani", "tomorrow") : x.toLocaleDateString(LOC, { weekday: "short", day: "numeric" })) + " " + hhmm(ms); };
  if (!isNaN(d) && d > Date.now()) return t("da ", "from ") + fmt(d) + (!isNaN(f) ? t(" a ", " to ") + fmt(f) : "");
  return !isNaN(f) ? t("fino a ", "until ") + fmt(f) : t("in corso", "now");
};
const APERTE = new Set();
function allerteCard(L) {
  if (!L.length) return "";
  const N = LIV();
  return `<section class="card span3 mt1al">${L.map(a => { const [nome, col, pal] = N[a.lv], lungo = a.testo.length > (window.innerWidth < 700 ? 150 : 330), aperta = APERTE.has(a.k);
    return `<div class="mt1a l${a.lv}" style="--lv:${col}"><span class="ic">${a.ic}</span><div class="tx"><div class="hd"><span class="lvp">${pal} ${esc(nome)}</span><small>${esc(quando(a))}</small></div>
      <b>${esc(a.titolo)}</b>${a.testo ? `<p class="${lungo && !aperta ? "cut" : ""}">${esc(a.testo)}</p>${lungo ? `<button class="lnk" data-act="mtAlx" data-k="${esc(a.k)}">${aperta ? t("Meno", "Less") : t("Leggi tutto", "Read more")}</button>` : ""}` : ""}
      <small class="fo">${esc(a.fonte)}</small></div></div>`; }).join("")}</section>`;
}
ACT.mtAlx = el => { const k = el.dataset.k; APERTE.has(k) ? APERTE.delete(k) : APERTE.add(k); render(); };
const pagAttiva = () => !!PAGES.meteo?.show() && LAYOUT.pages?.meteo !== false && utenteCfg().pages?.meteo !== false;
/* avvisi della Home (avvisi.js): da arancione in su, o dal livello scelto dall'amministratore */
VISTE.meteoAvvisi = () => {
  const fu = (() => { try { return avvisoFulmini(); } catch { return []; } })();   // fulmini vicini (0.8.2)
  const soglia = C().allerte?.home ?? 3; if (!soglia) return fu;
  return [...fu, ...allerte().filter(a => a.lv >= soglia).map(a => ({ k: "mt:" + a.k + ":" + a.lv + ":" + (a.da || "") + (a.a || ""), ic: a.ic, b: `${LIV()[a.lv][2]} ${livTesto(a.titolo) >= 2 ? esc(a.titolo) : esc(LIV()[a.lv][0]) + " · " + esc(a.titolo)}`,
    s: esc(quando(a)) + " · " + esc(a.fonte), ...(pagAttiva() ? { go: "meteo" } : { id: a.id }), cls: "alert" }))];
};

/* ================= C) sensori di casa ================= */
/* integrazioni di previsione: i loro sensori non sono misure di casa */
const PREV = /^(openweathermap|accuweather|pirateweather|tomorrowio|metoffice|meteo_france|weatherkit|aemet|ipma|nws|smhi|environment_canada|bom|open_meteo|met|met_eireann|meteoblue|weatherbit|visual_crossing|dwd_weather|meteoalarm|nws_alerts|weatheralerts|dpc|meteoswiss|knmi|ilmeteo|meteoam|weatherflow_forecast|openmeteo|yr|foreca|meteonorway)$/;
const ESTERNO = /estern|outdoor|outside|fuori|balcon|terrazz|giardin|garden|cortile|yard|patio|veranda|meteo|weather|stazione|station|ecowitt|tempest|davis|ambient|netatmo|weatherlink|weatherflow|(^|[^a-z])wh\d|(^|[^a-z])(ws|gw)[-_ ]?\d{4}|(^|[^a-z])st[-_]\d{6}/i;
/* integrazioni delle stazioni meteo di casa (0.7.66): i loro sensori sono «fuori» anche senza un nome che lo dica (Tempest: «Air temperature») */
const STAZ_PL = /^(ecowitt|ecowitt_iot|ecowitt_local|netatmo|weatherflow|weatherflow_cloud|ambient_station|ambient_network|davis_vantage|weatherlink|fineoffset|wh_fine_offset|weewx|meteobridge|wunderground|pws|awekas|smartweather)$/;
/* modulo dentro casa (la base Netatmo: misura anche CO₂ o rumore) */
const interno = id => { const d = REG[id]?.device; return !!d && idsDispositivo(d).some(x => ["carbon_dioxide", "sound_pressure"].includes(deviceClass(x)) || /noise|rumore/i.test(x)); };
const esterno = id => (ESTERNO.test(testoDi(id)) || STAZ_PL.test(REG[id]?.platform || "")) && !interno(id);
const NON_EST = /cpu|chip|batter|acqua|water|piscina|pool|frigo|fridge|freezer|congel|caldaia|boiler|mandata|ritorno|flow|return|dew|rugiada|feels|percepit|apparent|soil|terreno|suolo|interna|indoor|inside|(^|[^a-z])(min|max)([^a-z]|$)|forecast|previs|domani|tomorrow|setpoint|target|heat.?index|wind.?chill|chill|tesla|vehicle|veicol|(^|[^a-z])car([^a-z]|$)|model.?[3sxy]([^a-z]|$)/i;
const testoDi = id => id + " " + nmHA(id) + " " + (AREAS[areaOf(id)]?.nameHA || "") + " " + (AREAS[areaOf(id)]?.name || "");
const daPrevisione = id => PREV.test(REG[id]?.platform || "") || /forecast|previsione/i.test(id + " " + nmHA(id));
const numerico = id => ok(id) && !isNaN(parseFloat(S[id].state));
const nomeV = id => id + " " + nmHA(id);
const KIND = () => [
  ["temp", "🌡️", t("Temperatura esterna", "Outdoor temperature")], ["hum", "💧", t("Umidità esterna", "Outdoor humidity")],
  ["percepita", "🤒", t("Temperatura percepita", "Feels-like temperature")], ["rugiada", "💦", t("Punto di rugiada", "Dew point")],
  ["nubi", "☁️", t("Base delle nubi", "Cloud base")],
  ["pioggia", "🌧️", t("Pioggia di oggi (pluviometro)", "Rain today (rain gauge)")], ["intensita", "☔", t("Intensità della pioggia", "Rain rate")], ["piove", "🌂", t("Sensore di pioggia (sì/no)", "Rain sensor (yes/no)")],
  ["vento", "💨", t("Vento (anemometro)", "Wind (anemometer)")], ["raffica", "🌬️", t("Raffiche", "Gusts")], ["dir", "🧭", t("Direzione del vento", "Wind direction")],
  ["pressione", "⏱️", t("Pressione", "Pressure")], ["uv", "🕶️", t("Indice UV", "UV index")],
  ["lux", "🔆", t("Luminosità esterna", "Outdoor brightness")], ["rad", "☀️", t("Radiazione solare", "Solar radiation")],
];
/* sensori delle piante (Mi Flora…): la loro luce è quella all'ombra della pianta, non del cielo */
const PIANTA = /flower|plant|piant|flora|soil|terreno|suolo|xiaomi_ble|miflora/i;
/* base delle nubi nel nome (0.8.11, #18) */
const NUBI = /cloud.?base|base.?(delle.?)?nub|wolken.?(basis|untergrenze)|base.?(des.?)?nuages|base.?de.?(las.?)?nubes/i;
/* trovati da soli: misure vere di casa */
const AUTO = {
  temp: id => deviceClass(id) === "temperature" && esterno(id) && !NON_EST.test(nomeV(id)),
  hum: id => deviceClass(id) === "humidity" && esterno(id) && !NON_EST.test(nomeV(id)),
  percepita: id => deviceClass(id) === "temperature" && /feels|percepit|apparent|heat.?index|wind.?chill/i.test(nomeV(id)) && esterno(id),
  rugiada: id => deviceClass(id) === "temperature" && /dew|rugiada/i.test(nomeV(id)) && esterno(id),
  /* base delle nubi misurata o data dalla stazione (0.8.11, #18): un'altezza (m, km, ft) con «cloud base» o «base nubi» nel nome */
  nubi: id => NUBI.test(nomeV(id)) && (deviceClass(id) === "distance" || /^(m|km|ft|mi)$/i.test(unit(id))),
  lux: id => deviceClass(id) === "illuminance" && esterno(id) && !PIANTA.test(nomeV(id) + " " + (REG[id]?.platform || "")),
  rad: id => (deviceClass(id) === "irradiance" || /^w\/m(²|2)$/i.test(unit(id))) && esterno(id) && !PIANTA.test(nomeV(id) + " " + (REG[id]?.platform || "")),
  pioggia: id => deviceClass(id) === "precipitation" || (/^(mm|in)$/.test(unit(id)) && /rain|pioggia|piogg|precip/i.test(nomeV(id)) && !/rate|intens|\/h/i.test(nomeV(id))),
  intensita: id => deviceClass(id) === "precipitation_intensity" || /^(mm|in)\/h$/.test(unit(id)),
  vento: id => deviceClass(id) === "wind_speed" && !/gust|raffic|max/i.test(nomeV(id)),
  raffica: id => deviceClass(id) === "wind_speed" && /gust|raffic/i.test(nomeV(id)) && !/max|daily|giorn/i.test(nomeV(id)),
  dir: id => deviceClass(id) === "wind_direction" || (unit(id) === "°" && /wind|vento|bearing|direz/i.test(nomeV(id))),
  pressione: id => deviceClass(id) === "atmospheric_pressure" || (deviceClass(id) === "pressure" && /baro|atmos|relativ|absolut|sea|livello del mare|meteo|weather|ecowitt|netatmo|stazione|station/i.test(testoDi(id)) && !/caldaia|boiler|acqua|water|tire|tyre|pneum|gomm|(^|[^a-z])ch([^a-z]|$)/i.test(nomeV(id))),
  uv: id => /(^|[^a-z])uv([^a-z]|$)|uv_?index|uvi([^a-z]|$)|indice.?uv/i.test(nomeV(id)) && !/lamp|light|luce|steril/i.test(nomeV(id)),
};
/* quale scegliere quando ce n'è più di uno: meglio una stazione meteo (lo stesso dispositivo misura anche altro tempo atmosferico)
   che la sonda esterna di una caldaia o di una pompa di calore; per la pioggia meglio il totale di oggi che quello orario o settimanale */
const METEO_DC = ["humidity", "wind_speed", "wind_direction", "precipitation", "precipitation_intensity", "atmospheric_pressure"];
const RISCALDA = /caldaia|boiler|ariston|vaillant|viessmann|vicare|remeha|baxi|buderus|bosch|immergas|otgw|opentherm|ebusd|pompa.?di.?calore|heat.?pump|daikin|mitsubishi|panasonic|nibe|clima|climate|termostat|thermostat/i;
function punti(id, k) {
  let p = 0; const dev = REG[id]?.device;
  if (dev && idsDispositivo(dev).some(x => x !== id && x.startsWith("sensor.") && METEO_DC.includes(deviceClass(x)) && deviceClass(x) !== deviceClass(id))) p += 3;
  if (/meteo|weather|stazione|station|ecowitt|netatmo|tempest|davis|ambient/i.test(testoDi(id) + " " + (REG[id]?.platform || ""))) p += 2;
  if (RISCALDA.test(nomeV(id) + " " + (REG[id]?.platform || ""))) p -= 3;
  if (k === "pressione") p += /relativ|sea|mare|slp|baromet/i.test(nomeV(id)) ? 1 : /absol|assolut|station.?press/i.test(nomeV(id)) ? -1 : 0;
  if (k === "pioggia") { const s = nomeV(id); p += (/daily|giorn|oggi|today|(^|[^a-z])day|24h/i.test(s) ? 2 : 0) - (/hour|orari|rate|event|week|settim|month|mese|year|anno|total|totale|yesterday|ieri/i.test(s) ? 3 : 0); }
  return p;
}
/* con migliaia di entità la scelta costa: la rifaccio una volta sola finché nessuno stato cambia (memoVer, 0.7.65) e calcolo i punti una volta per sensore */
const AUTO_M = {};
function autoSensore(k) { return (AUTO_M[k] || (AUTO_M[k] = memoVer(() => trovaSensore(k))))(); }
function trovaSensore(k) {
  if (FK[k]) return trovaFulmine(k);
  if (k === "piove") return allEnts("binary_sensor", id => deviceClass(id) === "moisture" && /rain|pioggia|piov/i.test(nomeV(id)) && !daPrevisione(id)).sort()[0] || null;
  const L = allEnts("sensor", id => !daPrevisione(id) && numerico(id) && AUTO[k](id)), P = new Map(L.map(id => [id, punti(id, k)]));
  return L.sort((a, b) => P.get(b) - P.get(a) || a.localeCompare(b))[0] || null;
}
/** il sensore di casa di un tipo: quello scelto, altrimenti quello trovato */
export function sensore(k) { const v = C().sensori?.[k]; if (v === "none") return null; if (v && S[v]) return v; return autoSensore(k); }
/* per la scelta a mano: tutti i sensori adatti */
const FILTRO = {
  temp: id => id.startsWith("sensor.") && (deviceClass(id) === "temperature" || /°\s?[CF]$/.test(unit(id))),
  hum: id => id.startsWith("sensor.") && (deviceClass(id) === "humidity" || unit(id) === "%"),
  pioggia: id => id.startsWith("sensor.") && (deviceClass(id) === "precipitation" || /^(mm|in)$/.test(unit(id))),
  intensita: id => id.startsWith("sensor.") && (deviceClass(id) === "precipitation_intensity" || /\/h$/.test(unit(id))),
  piove: id => id.startsWith("binary_sensor."),
  vento: id => id.startsWith("sensor.") && (deviceClass(id) === "wind_speed" || /^(km\/h|m\/s|mph|kn|kt|ft\/s|bft)$/i.test(unit(id))),
  dir: id => id.startsWith("sensor.") && (deviceClass(id) === "wind_direction" || unit(id) === "°" || /dir|bearing/i.test(nomeV(id))),
  pressione: id => id.startsWith("sensor.") && (["pressure", "atmospheric_pressure"].includes(deviceClass(id)) || /^(hpa|mbar|inhg|mmhg|kpa)$/i.test(unit(id))),
  uv: id => id.startsWith("sensor.") && !isNaN(parseFloat(S[id]?.state)),
  lux: id => id.startsWith("sensor.") && (deviceClass(id) === "illuminance" || /^(lx|klx)$/i.test(unit(id))),
  rad: id => id.startsWith("sensor.") && (deviceClass(id) === "irradiance" || /^w\/m(²|2)$/i.test(unit(id))),
};
FILTRO.percepita = FILTRO.rugiada = id => FILTRO.temp(id);
FILTRO.nubi = id => id.startsWith("sensor.") && (deviceClass(id) === "distance" || /^(m|km|ft|mi)$/i.test(unit(id)) || NUBI.test(nomeV(id)));
FILTRO.raffica = FILTRO.vento;
const valTxt = id => !ok(id) ? t("non raggiungibile", "unavailable") : deviceClass(id) === "timestamp" && !isNaN(Date.parse(S[id].state)) ? esc(ago(new Date(Date.parse(S[id].state)).toISOString())) : id.startsWith("binary_sensor.") ? (S[id].state === "on" ? t("piove", "raining") : t("asciutto", "dry"))
  : isNaN(parseFloat(S[id].state)) ? esc(S[id].state) : fnum(parseFloat(S[id].state), Math.abs(parseFloat(S[id].state)) < 100 && parseFloat(S[id].state) % 1 ? 1 : 0) + (unit(id) ? " " + esc(unit(id)) : "");

function sensoriCard(w, D) {
  const K = KIND().map(([k, ic, n]) => [k, ic, n, sensore(k)]).filter(x => x[3] && S[x[3]]);
  if (!K.length) return "";
  const v = id => num(S[id]?.state), oggi = D.find(d => d.g === inizioOggi());
  const riga = ([k, ic, n, id]) => {
    let prev = "", diff = "", extra = "";
    const u = unit(id);
    if (k === "temp" && A(w, "temperature") != null) { prev = gr(A(w, "temperature")); const d = v(id) != null ? v(id) - A(w, "temperature") : null; if (d != null && Math.abs(d) >= .5) diff = (d > 0 ? "+" : "−") + fnum(Math.abs(d), 1) + "°"; }
    if (k === "hum" && A(w, "humidity") != null) prev = Math.round(A(w, "humidity")) + "%";
    if ((k === "vento" || k === "raffica") && A(w, k === "vento" ? "wind_speed" : "wind_gust_speed") != null) prev = fnum(A(w, k === "vento" ? "wind_speed" : "wind_gust_speed"), 0) + " " + esc(uVento(w));
    if (k === "pressione" && A(w, "pressure") != null) prev = fnum(A(w, "pressure"), /inhg/i.test(attr(w, "pressure_unit") || "") ? 2 : 0) + " " + esc(attr(w, "pressure_unit") || "hPa");
    if (k === "uv" && A(w, "uv_index") != null) prev = fnum(A(w, "uv_index"), 0);
    if (k === "pioggia" && oggi?.precipitation != null) prev = fnum(oggi.precipitation, 1) + " " + esc(attr(w, "precipitation_unit") || "mm");
    if (k === "dir") { const g = gradi(S[id]?.state), gw = gradi(attr(w, "wind_bearing")); extra = bussola(g, true); if (gw != null) prev = sigla(gw); return `<button class="mt1sr" data-act="more" data-id="${id}">${extra}<span class="tx"><small>${esc(n)}</small><b>${g == null ? "—" : sigla(g) + " · " + Math.round(g) + "°"}</b>${g != null ? `<em>${esc(daDove(g))}</em>` : ""}</span>${prev ? `<span class="pv"><small>${t("previsione", "forecast")}</small>${prev}</span>` : ""}</button>`; }
    if (k === "intensita") extra = (v(id) || 0) > 0 ? `<em class="si">${t("sta piovendo", "it's raining")}</em>` : `<em>${t("non piove", "not raining")}</em>`;
    const valore = k === "piove" ? (S[id].state === "on" ? "☔ " + t("Piove", "Raining") : t("Asciutto", "Dry")) : valTxt(id);
    return `<button class="mt1sr ${k === "piove" && S[id].state === "on" ? "on" : ""}" data-act="more" data-id="${id}"><span class="ic">${ic}</span><span class="tx"><small>${esc(n)}</small><b>${valore}${diff ? `<i>${diff}</i>` : ""}</b>${extra}</span>
      ${prev ? `<span class="pv"><small>${k === "pioggia" ? t("previsti oggi", "expected today") : t("previsione", "forecast")}</small>${prev}</span>` : ""}</button>`;
  };
  return `<section class="card mt1sc"><div class="ch"><h2>🏡 ${t("Sensori di casa", "Home sensors")}</h2><span class="small muted">${t("misure vere", "real readings")}</span></div><div class="mt1sl">${K.map(riga).join("")}</div></section>`;
}

/* ================= F) 🏡 la mia stazione (0.7.66) =================
   I dati veri di casa prima delle previsioni: temperatura con la minima e la massima di oggi (e a che ora), percepita, umidità e rugiada,
   pioggia di oggi, 7 giorni (o settimana), mese e anno, vento con raffica massima di oggi, pressione con la tendenza delle ultime 3 ore,
   UV, luminosità e radiazione; grafici delle ultime 24 ore e 7 giorni; confronto con il meteo. Ecowitt, Netatmo, Davis/WeatherLink,
   Tempest, Ambient Weather, Fine Offset o sensori sparsi (un termometro esterno e un pluviometro Zigbee): li trovo da solo, si correggono in ⚙️.
   Scelte della casa: LAYOUT.meteo.tempHome (prev | staz | tutte: la temperatura della stazione nella Home e nel Colpo d'occhio, 0.8.11;
   la vecchia usaStazione = «staz»).
   Scelte di questo dispositivo: nduja_stG (temp | pioggia | vento | pressione), nduja_stP (24h | 7g). */
const ORA = 3600e3;
/** c'è una stazione (o almeno un sensore esterno)? Solo accanto al meteo di casa */
export const haStazione = () => ["temp", "pioggia", "vento", "pressione"].some(k => { const id = sensore(k); return id && S[id]; });
/** storia di un sensore da un momento (cronologia di Home Assistant): [{ t, v }] (cache 5 minuti) */
function storia(id, da) {
  const r = cached("stH:" + id + ":" + Math.floor(da / 6e4), 5 * 6e4, () => ws({ type: "history/history_during_period", start_time: new Date(da).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true })
    .then(x => (x?.[id] || []).map(s => ({ t: (s.lu || s.lc || 0) * 1000, v: parseFloat(s.s) })).filter(p => !isNaN(p.v))).catch(() => []));
  return r;
}
/** minima e massima di oggi con l'ora: { min: { v, t }, max: { v, t } } (null = sto caricando) */
function minMaxOggi(id) {
  const H = storia(id, inizioOggi()); if (H === undefined) return null;
  const L = [...H, ...(num(S[id]?.state) != null ? [{ t: Date.now(), v: num(S[id].state) }] : [])].filter(p => p.t >= inizioOggi() - 6e4);
  if (!L.length) return {};
  let mn = L[0], mx = L[0]; for (const p of L) { if (p.v < mn.v) mn = p; if (p.v > mx.v) mx = p; }
  return { min: mn, max: mx };
}
/** pressione: quanto è cambiata nelle ultime 3 ore (hPa) */
/** undefined = sto caricando, null = non lo so */
function tendenza3h(id) {
  const H = storia(id, Math.floor((Date.now() - 3.25 * ORA) / 6e5) * 6e5); if (H === undefined) return undefined; if (!H.length) return null;
  const da = Date.now() - 3 * ORA, prima = H.find(p => p.t >= da - 10 * 6e4) || H[0], ora = num(S[id]?.state);
  if (ora == null || Date.now() - prima.t < 1.5 * ORA) return null;
  return hPa(ora, unit(id)) - hPa(prima.v, unit(id));
}
/** pioggia di un periodo: dal sensore di quel periodo se la stazione lo ha, altrimenti dalle statistiche */
const PER_P = { sett: /week|settiman/i, mese: /month|mensil|mese/i, anno: /year|annual|anno/i };
function sensorePeriodo(base, k) {
  const dev = REG[base]?.device; if (!dev) return null;
  return idsDispositivo(dev).find(id => id !== base && id.startsWith("sensor.") && (deviceClass(id) === "precipitation" || /^(mm|in)$/.test(unit(id))) && PER_P[k].test(nomeV(id)) && !/rate|intens|\/h/i.test(nomeV(id)) && numerico(id)) || null;
}
function cambioPeriodo(id, k) {
  const q = k === "oggi" ? { calendar: { period: "day" } } : k === "7g" ? { rolling_window: { duration: { days: 7 } } } : { calendar: { period: k === "mese" ? "month" : "year" } };
  return cached("stP:" + id + k + new Date().toDateString(), 10 * 6e4, () => ws({ type: "recorder/statistic_during_period", statistic_id: id, types: ["change"], ...q }).then(r => r?.change ?? null).catch(() => null));
}
/** somma dei massimi di ogni giorno (sensori «di oggi» senza state_class total): pioggia dal giorno da */
function sommaMassimi(id, da) {
  const r = statistiche([id], new Date(da), "day", ["max"]); if (r === undefined) return undefined;
  const L = r?.[id] || []; return L.length ? L.reduce((a, p) => a + Math.max(0, p.max || 0), 0) : null;
}
function piogge(id) {
  const tot = ["total", "total_increasing"].includes(attr(id, "state_class")), oggiS = /daily|giorn|oggi|today|(^|[^a-z])day/i.test(nomeV(id)) || !tot;
  const ora = new Date(), mese0 = new Date(ora.getFullYear(), ora.getMonth(), 1).getTime(), anno0 = new Date(ora.getFullYear(), 0, 1).getTime();
  const v = k => { const s = k !== "oggi" && k !== "7g" && sensorePeriodo(id, k); if (s) return { v: num(S[s].state), u: unit(s), da: "sens" };
    if (k === "7g") { const s7 = sensorePeriodo(id, "sett"); if (s7) return { v: num(S[s7].state), u: unit(s7), da: "sett" }; }
    if (k === "oggi" && oggiS) return { v: num(S[id].state), u: unit(id) };
    if (tot) { const c = cambioPeriodo(id, k); return { v: c === undefined ? undefined : c, u: unit(id) }; }
    const c = sommaMassimi(id, k === "7g" ? inizioOggi() - 6 * G : k === "mese" ? mese0 : anno0); return { v: c, u: unit(id) }; };
  return { oggi: v("oggi"), g7: v("7g"), mese: v("mese"), anno: v("anno") };
}
const mm = (x, u = "mm") => x?.v === undefined ? "…" : x?.v == null ? "—" : fnum(x.v, x.v < 100 ? 1 : 0) + " " + esc(x.u || u);
const SG = { get g() { const v = sGet("stG"); return ["temp", "pioggia", "vento", "pressione"].includes(v) ? v : "temp"; }, set g(v) { sSet("stG", v); },
  get p() { return sGet("stP") === "7g" ? "7g" : "24h"; }, set p(v) { sSet("stP", v); } };
Object.assign(ACT, { stG: el => { SG.g = el.dataset.v; render(); }, stP: el => { SG.p = el.dataset.v; render(); } });
/** pioggia ora per ora (24 ore) o giorno per giorno (7 giorni) */
function barrePioggia(id) {
  const g7 = SG.p === "7g", da = g7 ? new Date(inizioOggi() - 6 * G) : new Date(Math.floor((Date.now() - 23 * ORA) / ORA) * ORA);
  const tot = ["total", "total_increasing"].includes(attr(id, "state_class"));
  const r = statistiche([id], da, g7 ? "day" : "hour", tot ? ["change"] : ["max"]); if (r === undefined) return `<div class="small muted">${t("Carico…", "Loading…")}</div>`;
  let P = (r?.[id] || []).map(p => ({ x: typeof p.start === "number" ? p.start : Date.parse(p.start), v: tot ? Math.max(0, p.change || 0) : p.max || 0 }));
  /* sensore «di oggi» senza total: ogni ora quanto è salito il massimo (a mezzanotte riparte) */
  if (!tot && !g7) P = P.map((p, i) => ({ x: p.x, v: i && new Date(p.x).getDate() === new Date(P[i - 1].x).getDate() ? Math.max(0, p.v - P[i - 1].v) : p.v }));
  const xs = []; for (let x = da.getTime(); x <= Date.now(); x = g7 ? new Date(new Date(x).setDate(new Date(x).getDate() + 1)).getTime() : x + ORA) xs.push(x);
  const per = new Map(P.map(p => [p.x, p.v]));
  return barre([{ nome: t("Pioggia", "Rain"), colore: "#64d2ff", valori: xs.map(x => ({ x, v: per.get(x) ?? 0 })) }], { u: unit(id) || "mm", periodo: g7 ? "day" : "hour", tocca: "stPiog" + SG.p, xs });
}
/* ================= G) ⚡ fulmini (0.8.2, #2) =================
   Sensori dei fulmini: Ecowitt WH57 (integrazione ecowitt: «Lightning strikes», «Lightning strike distance», «Last lightning strike»),
   AS3935 con ESPHome, Blitzortung (`sensor.blitzortung_lightning_distance` / `_counter` / `_azimuth`), nomi italiani («fulmini», «distanza fulmine»).
   Ruoli: fOggi (fulmini di oggi), fTot (contatore: totale, o quello che cresce sempre), fDist (distanza dell'ultimo), fUlt (ora dell'ultimo, sensore timestamp).
   Se manca il sensore «di oggi» li conto dalle statistiche del contatore (quanto è cresciuto da mezzanotte); il totale lo mostro solo se è davvero più
   grande dei fulmini di oggi (la WH57 dà un solo numero che riparte ogni giorno: non lo spaccio per totale).
   Scelte della casa: LAYOUT.meteo.sensori.fOggi|fTot|fDist|fUlt (come gli altri sensori), LAYOUT.meteo.fulmini = { km (soglia dell'avviso, 15),
   min (quanto è «recente» l'ultimo fulmine, 30), avviso: false (niente avviso) }. */
const FULMINE = /lightning|fulmin|strike|blitz|as3935|thunder|saett|tuon/i;
const F_OGGI = /today|oggi|daily|giorn|(^|[^a-z])day([^a-z]|$)|24h/i;
const F_TOT = /total|totale|totali|cumul|counter|contator/i;
const F_NO = /distan|azimut|direz|bearing|energ|time|ora([^a-z]|$)|last|ultim|rate|minut|hour|batter|signal|segnal|noise|disturb|power|potenz/i;
const kmUnit = u => /^(km|mi|m)$/i.test(String(u || "").trim());
const FK = {
  fDist: id => FULMINE.test(nomeV(id)) && (deviceClass(id) === "distance" || kmUnit(unit(id))) && !/azimut|energ/i.test(nomeV(id)),
  fUlt: id => FULMINE.test(nomeV(id)) && deviceClass(id) === "timestamp",
  fConta: id => FULMINE.test(nomeV(id)) && deviceClass(id) !== "timestamp" && deviceClass(id) !== "distance" && !kmUnit(unit(id)) && !F_NO.test(nomeV(id)) && numerico(id),
};
FK.fOggi = id => FK.fConta(id) && F_OGGI.test(nomeV(id));
FK.fTot = id => FK.fConta(id) && !F_OGGI.test(nomeV(id));
/** sensore dei fulmini trovato da solo: preferisco quelli della stazione (stesso dispositivo degli altri sensori dei fulmini) */
function trovaFulmine(k) {
  const cand = kk => allEnts("sensor", id => !daPrevisione(id) && (kk === "fUlt" ? ok(id) : kk === "fDist" ? numerico(id) : true) && FK[kk](id));
  const pt = id => (STAZ_PL.test(REG[id]?.platform || "") ? 2 : 0) + (F_TOT.test(nomeV(id)) ? 3 : 0) + (/blitzortung/i.test(nomeV(id) + (REG[id]?.platform || "")) ? -1 : 0) + (/^km$/i.test(unit(id)) ? 1 : 0);
  const best = L => L.sort((a, b) => pt(b) - pt(a) || a.localeCompare(b))[0] || null;
  if (k === "fOggi") {
    const o = best(cand("fOggi")); if (o) return o;
    /* due contatori, uno dichiaratamente «totale»: l'altro (la WH57 «Lightning strikes») è quello di oggi */
    const T = cand("fTot"), tot = T.filter(id => F_TOT.test(nomeV(id)));
    return tot.length ? best(T.filter(id => !F_TOT.test(nomeV(id)))) : null;
  }
  return best(cand(k));
}
const KF = () => [["fOggi", "⚡", t("Fulmini di oggi", "Lightning strikes today")], ["fTot", "🔢", t("Fulmini (contatore o totale)", "Lightning strikes (counter or total)")],
  ["fDist", "📏", t("Distanza dell'ultimo fulmine", "Distance of the last strike")], ["fUlt", "🕒", t("Ora dell'ultimo fulmine", "Time of the last strike")]];
Object.assign(FILTRO, {
  fOggi: id => id.startsWith("sensor.") && !isNaN(parseFloat(S[id]?.state)), fTot: id => id.startsWith("sensor.") && !isNaN(parseFloat(S[id]?.state)),
  fDist: id => id.startsWith("sensor.") && (deviceClass(id) === "distance" || kmUnit(unit(id))), fUlt: id => id.startsWith("sensor.") && deviceClass(id) === "timestamp",
});
const FU_KM = [3, 5, 10, 15, 20, 30, 40], FU_MIN = [10, 15, 30, 60, 120];
const fuCfg = () => { const f = C().fulmini || {}; return { km: FU_KM.includes(+f.km) ? +f.km : 15, min: FU_MIN.includes(+f.min) ? +f.min : 30, avviso: f.avviso !== false }; };
/** quanti fulmini oggi dalle statistiche di un contatore (undefined = sto caricando, null = non lo so) */
function fulminiOggiDa(id) {
  if (!["total", "total_increasing"].includes(attr(id, "state_class"))) return null;
  return cached("fuO:" + id + new Date().toDateString(), 5 * 6e4, () => ws({ type: "recorder/statistic_during_period", statistic_id: id, types: ["change"], calendar: { period: "day" } }).then(r => r?.change ?? null).catch(() => null));
}
const isAz = x => x.startsWith("sensor.") && /azimut|bearing|direz/i.test(nomeV(x)) && FULMINE.test(nomeV(x));
const azimuti = memoGen(() => idsDi("sensor").filter(isAz));
/** i fulmini: { oggi, tot, km, ult (ms), dir (gradi o null) } oppure null se non ci sono sensori */
export function fulmini() {
  const s = k => { const id = sensore(k); return id && S[id] ? id : null; }, oid = s("fOggi"), tid = s("fTot"), did = s("fDist"), uid = s("fUlt");
  if (!oid && !tid && !did) return null;
  const n = id => id ? num(S[id].state) : null;
  let oggi = oid ? n(oid) : tid ? fulminiOggiDa(tid) : null;
  const tv = tid && tid !== oid ? n(tid) : null, tot = tv != null && (oggi == null || tv > oggi) ? tv : null;
  if (oggi == null && oid == null && tid && tot == null) oggi = n(tid);   // contatore che riparte ogni giorno, senza statistiche
  let ult = uid ? Date.parse(S[uid].state) : NaN;
  if (isNaN(ult)) { const L = [did, oid, tid].filter(Boolean).map(id => Date.parse(S[id].last_changed) || 0); ult = L.length ? Math.max(...L) : NaN; }
  if (isNaN(ult) || ult > Date.now() + 6e4) ult = null;
  /* direzione (Blitzortung: «Lightning azimuth»): sullo stesso dispositivo, altrimenti tra tutti i sensori */
  const dev = REG[did || oid || tid]?.device, az = [...(dev ? idsDispositivo(dev).filter(isAz) : []), ...azimuti()].find(numerico) || null;
  return { oggi, tot, km: did ? km(n(did), unit(did)) : null, ult, dir: az ? gradi(S[az].state) : null, ids: { oid, tid, did, uid } };
}
/** l'ultimo fulmine è vicino e recente? (per l'avviso) */
function fulmineVicino(F = fulmini()) {
  const c = fuCfg(); return !!F && F.km != null && F.ult != null && Date.now() - F.ult < c.min * 6e4 && F.km <= c.km;
}
const kmTxt = v => v == null ? "—" : v < 1 ? Math.round(v * 1000) + " m" : fnum(v, v < 10 ? 1 : 0) + " km";
/** disegno: la casa al centro, i cerchi a 10, 20 e 40 km e il lampo alla distanza dell'ultimo fulmine (direzione vera se il sensore la dà) */
function disegnoFulmini(F) {
  const R = 27, r = d => Math.min(R, Math.sqrt(Math.max(0, d) / 40) * R), a = (F.dir ?? 315) * Math.PI / 180, d = F.km != null ? r(F.km) : null;
  const x = d == null ? 0 : Math.sin(a) * d, y = d == null ? 0 : -Math.cos(a) * d, rec = F.ult != null && Date.now() - F.ult < 15 * 6e4;
  return `<svg class="mt2fu ${rec ? "on" : ""}" viewBox="-32 -32 64 64" aria-hidden="true">${[10, 20, 40].map(k => `<circle class="o" r="${r(k).toFixed(1)}"/>`).join("")}
    <path class="ca" d="M-4.6 1.4L0 -3L4.6 1.4V5.6H-4.6Z"/>${d == null ? "" : `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="al" r="7"/><path class="lp" d="M1.6 -8L-4.2 1H-0.3L-1.9 8L4.2 -1.3H0.3Z"/></g>`}</svg>`;
}
function tesseraFulmini() {
  const F = fulmini(); if (!F) return "";
  const vic = fulmineVicino(F), quanti = F.oggi === undefined ? "…" : F.oggi == null ? "—" : fnum(F.oggi, 0);
  const ultimo = F.ult == null ? "" : (Date.now() - F.ult < 6e4 ? t("adesso", "just now") : Date.now() - F.ult < 864e5 ? ago(new Date(F.ult).toISOString()) + " (" + hhmm(F.ult) + ")" : ago(new Date(F.ult).toISOString()));
  const righe = [F.km != null ? `${t("Ultimo a", "Last one")} <b>${kmTxt(F.km)}</b>${F.dir != null ? " " + t("verso ", "to the ") + sigla(F.dir) : ""}${ultimo ? " · " + esc(ultimo) : ""}` : ultimo ? t("Ultimo ", "Last one ") + esc(ultimo) : "",
    F.tot != null ? t("Totale ", "Total ") + `<b>${fnum(F.tot, 0)}</b>` : ""].filter(Boolean);
  const testa = vic ? `<b class="fu">⚡ ${t("Fulmini vicini", "Lightning nearby")}</b><br>` : "";
  return tessera("fu " + (vic ? "on" : ""), "⚡", t("Fulmini", "Lightning"), `${quanti}<small>${t("oggi", "today")}</small>`, testa + righe.join("<br>"), disegnoFulmini(F));
}
/* avviso negli Avvisi della Home e della plancia: l'ultimo fulmine è entro la soglia e recente */
function avvisoFulmini() {
  if (!fuCfg().avviso) return [];
  const F = fulmini(); if (!fulmineVicino(F)) return [];
  return [{ k: "fu:" + Math.floor(F.ult / 3600e3), ic: "⚡", b: t("Fulmini a ", "Lightning ") + kmTxt(F.km) + t("", " away"),
    s: t("ultimo ", "last one ") + esc(ago(new Date(F.ult).toISOString())) + (F.oggi ? " · " + fnum(F.oggi, 0) + " " + t("oggi", "today") : "") + " · " + t("resta al riparo", "stay indoors"),
    ...(pagAttiva() ? { go: "meteo" } : { id: F.ids.did || F.ids.oid || F.ids.tid }), cls: "alert" }];
}

/** la temperatura della stazione (per Home, Colpo d'occhio e salvaschermo) */
export function tempStazione() { const id = sensore("temp"); return id ? num(S[id]?.state) : null; }
/** quale temperatura di fuori nella Home, nel Colpo d'occhio e in alto (0.8.11): «prev» solo quella delle previsioni, «staz» solo quella della stazione
    (al suo posto, come la vecchia casella «usaStazione» della 0.7.66, che vale ancora), «tutte» le previsioni con accanto una riga piccola della stazione
    (predefinito: con la stazione si vedono tutte e due). LAYOUT.meteo.tempHome */
export const tempHome = () => { const v = C().tempHome; return ["prev", "staz", "tutte"].includes(v) ? v : C().usaStazione ? "staz" : "tutte"; };
VISTE.tempStazione = () => tempHome() === "staz" && meteoPagina() ? tempStazione() : null;
/* la temperatura della stazione da mettere accanto a quella delle previsioni (scheda Meteo della Home) */
VISTE.tempStazioneAccanto = () => tempHome() === "tutte" && meteoPagina() ? tempStazione() : null;
/** i dati della stazione per il salvaschermo «Meteo»: { t, min, max, hum, vento, ventoU, perc, piove } */
export function datiStazione() {
  if (!haStazione()) return null;
  const v = k => { const id = sensore(k); return id ? num(S[id]?.state) : null; }, T = v("temp"), id = sensore("temp"), M = id ? minMaxOggi(id) : null;
  const P = sensore("percepita") ? v("percepita") : percepitaDa(T, v("hum"), kmh(v("vento"), unit(sensore("vento") || "")));
  return { t: T, min: M?.min?.v ?? null, max: M?.max?.v ?? null, hum: v("hum"), vento: v("vento"), ventoU: sensore("vento") ? unit(sensore("vento")) : "", perc: P,
    piove: sensore("piove") ? S[sensore("piove")].state === "on" : (v("intensita") || 0) > 0 };
}
/** percepita di Steadman da temperatura (°C), umidità e vento (km/h) */
function percepitaDa(T, RH, v) { if (T == null || RH == null) return null; const e = RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T)); return T + .33 * e - .7 * ((v || 0) / 3.6) - 4; }
/** punto di rugiada (Magnus) */
const rugiadaDa = (T, RH) => { if (T == null || RH == null || RH <= 0) return null; const a = 17.62, b = 243.12, g = Math.log(RH / 100) + a * T / (b + T); return b * g / (a - g); };
/* ☁️ base delle nubi (0.8.11, #18): quella di un sensore della stazione se c'è (anche scelto in ⚙️, LAYOUT.meteo.sensori.nubi), altrimenti la stima
   «di Espy»: ≈ 125 m per ogni grado tra temperatura e punto di rugiada (quello del sensore della rugiada, altrimenti con Magnus da temperatura e umidità).
   Arrotondata a 50 m sotto i 1000 m e poi a 100 m (in piedi, con i °F: 100 e 250). null = mancano i dati o il valore non ha senso.
   NB_ULT: l'ultimo calcolo, per la spiegazione in ℹ️ */
let NB_ULT = null;
function baseNubi(T, tid, H) {
  NB_ULT = null;
  const sid = sensore("nubi");
  if (sid && ok(sid)) { const v = num(S[sid].state), u = unit(sid); if (v != null && v >= 0) return NB_ULT = { sid, testo: fnum(v, v < 10 && v % 1 ? 1 : 0) + (u ? " " + esc(u) : "") }; }
  if (T == null || !tid) return null;
  const aC = (v, u) => v == null ? null : /F/.test(u || "") ? (v - 32) * 5 / 9 : v, F = /F/.test(unit(tid));
  const tC = aC(T, unit(tid)), rid = sensore("rugiada"), dS = rid ? num(S[rid]?.state) : null, dC = dS != null ? aC(dS, unit(rid)) : rugiadaDa(tC, H);
  if (dC == null || tC - dC < -1) return null;   // senza rugiada, o due sensori che non vanno d'accordo
  const m = 125 * Math.max(0, tC - dC), x = F ? m * 3.281 : m, passo = F ? (x < 3000 ? 100 : 250) : (x < 1000 ? 50 : 100), v = Math.round(x / passo) * passo;
  return NB_ULT = { testo: v ? "≈ " + fnum(v, 0) + (F ? " ft" : " m") : t("al suolo", "at ground level"), T, D: dS ?? (F ? dC * 9 / 5 + 32 : dC), rid: dS != null ? rid : null, H, m: v, F };
}
function infoNubi() {
  const N = NB_ULT, g = v => fnum(v, 1) + "°";
  const come = !N ? "" : N.sid ? `<p>${t("Adesso viene dal sensore", "Right now it comes from the sensor")} <b>${esc(nm(N.sid))}</b>: <b>${N.testo}</b>.</p>`
    : `<p>${t("Adesso la calcolo dalla tua stazione", "Right now I work it out from your station")}: ${t("temperatura", "temperature")} <b>${g(N.T)}</b>, ${t("punto di rugiada", "dew point")} <b>${g(N.D)}</b>
      ${N.rid ? `(${t("dal sensore", "from the sensor")} ${esc(nm(N.rid))})` : `(${t("calcolato dall'umidità", "worked out from the humidity")} ${Math.round(N.H)}% ${t("con la formula di Magnus", "with the Magnus formula")})`}: ${t("una differenza di", "a gap of")} ${fnum(Math.abs(N.T - N.D), 1)}° → <b>${N.testo}</b>.</p>`;
  return `<div class="sh-head"><div><h3>ℹ️ ${t("Base delle nubi", "Cloud base")}</h3><div class="small muted">${t("A che altezza da terra cominciano le nuvole", "How high above the ground the clouds start")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack mf1i">
      <p>${t("L'aria che sale si raffredda di circa 1° ogni 100 m, mentre il suo punto di rugiada scende molto più piano. Dove i due si incontrano il vapore diventa nuvola: ogni grado di differenza tra temperatura e rugiada a terra vale circa 125 m di altezza.", "Rising air cools by about 1° every 100 m, while its dew point drops much more slowly. Where the two meet, the vapour turns into cloud: each degree between temperature and dew point at ground level is worth about 125 m of height.")}</p>
      ${come}
      <p>${t("È una <b>stima</b> e vale per le <b>nubi cumuliformi</b>, i «batuffoli» che nascono dall'aria scaldata dal suolo (bel tempo, rovesci, temporali). Non dice niente delle nubi alte o a strati che arrivano da lontano, e funziona male con la nebbia, di notte o d'inverno quando l'aria vicino a terra è ferma.", "It's an <b>estimate</b> and applies to <b>cumulus-type clouds</b>, the «puffs» that form from air warmed by the ground (fair weather, showers, thunderstorms). It says nothing about high or layered clouds coming from far away, and works poorly with fog, at night or in winter when the air near the ground is still.")}</p>
      <p class="small muted">${t("Arrotondata a 50 m sotto i 1000 m, poi a 100 m: più precisa non sarebbe vera. «Al suolo» vuol dire aria satura: nebbia o nubi bassissime.", "Rounded to 50 m below 1000 m, then to 100 m: more precise wouldn't be true. «At ground level» means saturated air: fog or very low cloud.")}${isAdmin() ? " " + t("Se la tua stazione ha un sensore della base delle nubi lo uso io; si sceglie in ⚙️ → Sensori di casa.", "If your station has a cloud base sensor I use it; pick it in ⚙️ → Home sensors.") : ""}</p></div>`;
}
ACT.mtNubi = () => openSheet(infoNubi);
/** i pezzi della stazione (0.8.6, #10): { riep (le scritte di riepilogo, senza il numero grande), conf (confronto col meteo), K (tessere), gr (grafici),
    copre (tessere del meteo con un dato che la stazione dà già: con la stazione non si ripetono), T, tid, P (percepita), sotto (modello e aggiornamento) } */
function stazioneParti(w) {
  const s = k => sensore(k), v = k => { const id = s(k); return id ? num(S[id]?.state) : null; };
  const tid = s("temp"), T = v("temp"), M = tid ? minMaxOggi(tid) : null, H = v("hum"), dev = DEVICES[REG[tid || s("pioggia") || s("vento") || s("pressione")]?.device];
  const g = x => x == null ? "—" : fnum(x, 1) + "°";
  /* percepita e rugiada: dalla stazione, altrimenti calcolate */
  const P = s("percepita") ? { v: v("percepita"), calc: false } : T != null && H != null ? { v: percepitaDa(T, H, kmh(v("vento"), unit(s("vento") || ""))), calc: true } : null;
  const R = s("rugiada") ? { v: v("rugiada"), calc: false } : T != null && H != null ? { v: rugiadaDa(T, H), calc: true } : null;
  /* confronto con le previsioni */
  const Tw = w && S[w] ? inC(A(w, "temperature"), w) : null, conf = T != null && Tw != null ? `<div class="mt2cf">🌐 ${t("Il meteo dice", "The forecast says")} <b>${g(Tw)}</b>, ${t("la tua stazione", "your station")} <b>${g(T)}</b>${Math.abs(T - Tw) >= .5 ? ` <i>(${T > Tw ? "+" : "−"}${fnum(Math.abs(T - Tw), 1)}°)</i>` : ""}</div>` : "";
  const quando = p => p?.t ? hhmm(p.t) : "";
  const righe = [P?.v != null ? t("Percepita ", "Feels like ") + g(P.v) + (P.calc ? `<i> · ${t("calcolata", "estimated")}</i>` : "") : "", H != null ? "💧 " + Math.round(H) + "%" : "", R?.v != null ? t("rugiada ", "dew point ") + g(R.v) : ""].filter(Boolean).join(" · ");
  const NB = baseNubi(T, tid, H), nubi = NB ? `<span class="mt2nb">☁️ ${t("Base delle nubi", "Cloud base")} <b>${NB.testo}</b><button class="mt2nbi" data-act="mtNubi" title="${t("Come la calcolo", "How I work it out")}" aria-label="${t("Base delle nubi: come la calcolo", "Cloud base: how I work it out")}">ℹ️</button></span>` : "";
  const riep = tid || nubi ? `<div class="mt2x">${!tid ? "" : M == null ? `<span class="muted">${t("Carico la minima e la massima…", "Loading today's low and high…")}</span>` : M.min ? `<span class="mm"><b class="lo">↓ ${g(M.min.v)}</b> ${t("alle", "at")} ${quando(M.min)}</span><span class="mm"><b class="hi">↑ ${g(M.max.v)}</b> ${t("alle", "at")} ${quando(M.max)}</span>` : ""}
        ${righe ? `<span>${righe}</span>` : ""}${nubi}</div>` : "";
  const K = [], copre = new Set();
  if (P?.v != null) copre.add("pe");
  if (H != null) copre.add("um");
  /* pioggia */
  const pid = s("pioggia"), it = v("intensita"), piove = s("piove") ? S[s("piove")].state === "on" : it != null ? it > 0 : null;
  if (pid) { const Pg = piogge(pid);
    K.push(tessera("pg " + (piove ? "on" : ""), "🌧️", t("Pioggia", "Rain"), mm(Pg.oggi) + `<small>${t("oggi", "today")}</small>`,
      `${piove ? `<b class="si">☔ ${t("Sta piovendo", "It's raining")}${it ? " · " + fnum(it, 1) + " " + esc(unit(s("intensita"))) : ""}</b><br>` : it != null ? t("Non piove adesso", "Not raining now") + "<br>" : ""}`
      + `${Pg.g7.da === "sett" ? t("Settimana", "Week") : t("7 giorni", "7 days")} <b>${mm(Pg.g7)}</b> · ${t("Mese", "Month")} <b>${mm(Pg.mese)}</b> · ${t("Anno", "Year")} <b>${mm(Pg.anno)}</b>`)); }
  else if (s("piove") || it != null) K.push(tessera("pg " + (piove ? "on" : ""), "🌂", t("Pioggia", "Rain"), piove ? "☔ " + t("Piove", "Raining") : t("Asciutto", "Dry"), it != null ? t("intensità ", "rate ") + fnum(it, 1) + " " + esc(unit(s("intensita"))) : ""));
  /* vento */
  const vid = s("vento"), V = v("vento"), rid = s("raffica"), Rf = v("raffica"), gD = gradi(s("dir") ? S[s("dir")].state : null);
  if (vid || rid) { copre.add("ve");
    const maxS = rid && REG[rid]?.device ? idsDispositivo(REG[rid].device).find(x => x.startsWith("sensor.") && deviceClass(x) === "wind_speed" && /max/i.test(nomeV(x)) && numerico(x)) : null;
    const RM = maxS ? { v: num(S[maxS].state) } : rid ? minMaxOggi(rid)?.max : null, u = esc(unit(vid || rid));
    K.push(tessera("ve", "💨", t("Vento", "Wind"), V != null ? `${fnum(V, V < 10 && V % 1 ? 1 : 0)}<small>${u}</small>` : "—",
      [V != null ? BFN()[beaufort(kmh(V, unit(vid)))] : "", gD != null ? daDove(gD) : "", Rf != null ? t("raffiche ", "gusts ") + fnum(Rf, 0) : "", RM?.v != null ? t("massima di oggi ", "today's max ") + `<b>${fnum(RM.v, 0)} ${u}</b>` + (RM.t ? ` ${t("alle", "at")} ${hhmm(RM.t)}` : "") : ""].filter(Boolean).join(" · "), bussola(gD))); }
  /* pressione con la tendenza */
  const prid = s("pressione"), pr = v("pressione");
  if (prid && pr != null) { copre.add("pr"); const d0 = tendenza3h(prid), d = d0 ?? null, h = hPa(pr, unit(prid)), freccia = d == null ? "" : d > .8 ? "↑" : d < -.8 ? "↓" : "→";
    const frase = d == null ? "" : d <= -3 ? t("in calo veloce: probabile peggioramento", "falling fast: worse weather likely") : d < -.8 ? t("in calo: possibile peggioramento", "falling: weather may get worse")
      : d >= 3 ? t("in aumento veloce: tempo in miglioramento, con vento", "rising fast: improving, with wind") : d > .8 ? t("in aumento: tempo in miglioramento", "rising: weather improving") : t("stabile", "steady");
    K.push(tessera("pr", "⏱️", t("Pressione", "Pressure"), `${fnum(pr, /inhg/i.test(unit(prid)) ? 2 : 0)}<small>${esc(unit(prid))}</small>${freccia ? `<span class="mt2tr ${d < -.8 ? "giu" : d > .8 ? "su" : ""}">${freccia}</span>` : ""}`,
      (d != null ? `<b>${esc(frase)}</b> · ${(d > 0 ? "+" : d < 0 ? "−" : "") + fnum(Math.abs(d), 1)} hPa ${t("in 3 ore", "in 3 hours")}` : d0 === undefined ? t("calcolo la tendenza…", "working out the trend…") : "")
      + (h < 1005 ? " · " + t("bassa", "low") : h > 1022 ? " · " + t("alta", "high") : ""))); }
  /* fulmini (0.8.2) */
  { const f = tesseraFulmini(); if (f) K.push(f); }
  /* UV, luce, radiazione */
  const uv = v("uv"); if (uv != null) { copre.add("uv"); const [, n, col] = uvLiv(uv); K.push(tessera("uv", "🕶️", t("Indice UV", "UV index"), fnum(uv, uv < 10 && uv % 1 ? 1 : 0), `<b style="color:${col}">${n}</b>`, `<div class="mt1uv"><i style="left:${lim(uv / 11 * 100, 0, 100)}%"></i></div>`)); }
  const lx = v("lux"), rad = v("rad");
  if (lx != null || rad != null) K.push(tessera("lx", "☀️", rad != null ? t("Radiazione solare", "Solar radiation") : t("Luminosità", "Brightness"),
    rad != null ? `${fnum(rad, 0)}<small>${esc(unit(s("rad")) || "W/m²")}</small>` : `${fnum(lx >= 10000 ? lx / 1000 : lx, lx >= 10000 ? 1 : 0)}<small>${lx >= 10000 ? "klx" : "lx"}</small>`,
    rad != null && lx != null ? t("luminosità ", "brightness ") + fnum(lx, 0) + " lx" : ""));
  /* grafici */
  const GR = [["temp", "🌡️ " + t("Temperatura", "Temperature"), tid], ["pioggia", "🌧️ " + t("Pioggia", "Rain"), pid], ["vento", "💨 " + t("Vento", "Wind"), vid || rid], ["pressione", "⏱️ " + t("Pressione", "Pressure"), prid]].filter(x => x[2]);
  const gs = GR.find(x => x[0] === SG.g) || GR[0];
  const grafico1 = !gs ? "" : gs[0] === "pioggia" ? barrePioggia(gs[2]) : grafico(gs[2], SG.p, { colore: { temp: "#ff9f0a", vento: "#64d2ff", pressione: "#bf5af2" }[gs[0]] });
  const gr = GR.length ? `<div class="mt2gr"><div class="row between" style="gap:8px;flex-wrap:wrap"><div class="seg">${GR.map(([k, n]) => `<button class="${gs[0] === k ? "act" : ""}" data-act="stG" data-v="${k}">${n}</button>`).join("")}</div>
      <div class="seg">${[["24h", t("24 ore", "24 h")], ["7g", t("7 giorni", "7 days")]].map(([k, n]) => `<button class="${SG.p === k ? "act" : ""}" data-act="stP" data-v="${k}">${n}</button>`).join("")}</div></div>${grafico1}</div>` : "";
  const agg = [tid, pid, vid, prid].filter(Boolean).map(id => Date.parse(S[id].last_updated || S[id].last_changed) || 0), ultimo = agg.length ? Math.max(...agg) : 0;
  const sotto = esc(dev?.model || dev?.name || t("sensori di casa", "home sensors")) + (ultimo ? " · " + esc(ago(new Date(ultimo).toISOString())) : "");
  return { riep, conf, K, gr, copre, T, tid, P, sotto };
}
const btnCfg = () => isAdmin() ? `<button class="btn sm" data-act="mtCfg" title="${t("Impostazioni", "Settings")}" aria-label="${t("Impostazioni", "Settings")}">⚙️</button>` : "";
/** «La mia stazione» da sola: quando non c'è un meteo da mostrare (niente previsioni né casetta) */
function stazioneCard(w) {
  if (!haStazione()) return "";
  const X = stazioneParti(w);
  const testa = X.tid ? `<div class="mt2t"><div class="mt2v" style="--tc:${coloreT(X.T)}">${X.T != null ? fnum(X.T, 1) : "—"}<sup>°</sup></div>${X.riep}</div>` : "";
  return `<section class="card span3 mt2"><div class="ch"><h2>🏡 ${t("La mia stazione", "My station")}</h2><div class="row" style="gap:6px">
      <span class="small muted">${X.sotto}</span>${btnCfg()}</div></div>
    ${testa}${X.conf}
    ${X.K.length ? `<div class="mt1g mt2g">${X.K.join("")}</div>` : ""}${X.gr}</section>`;
}
/* le scritte di riepilogo della stazione (minima e massima di oggi, percepita, umidità, rugiada, confronto col meteo)
   sotto la casetta, insieme a tutti i sensori (predefinito), oppure sopra: si sceglie in ✏️ Modifica, sulla barra di «Adesso» (LAYOUT.meteo.riepilogo) */
const riepSopra = () => C().riepilogo === "sopra";

/* ================= E) radar ================= */
const radarAuto = () => idsDi("camera").filter(id => (/radar|rainviewer|precipit|regen|buienradar/i.test(nomeV(id)) || /^(rainviewer|buienradar)$/.test(REG[id]?.platform || ""))).sort()[0] || null;
function radarCam() { const r = C().radar || {}; if (r.cam === "none") return null; if (r.cam && S[r.cam]) return r.cam; return radarAuto(); }
const radarUrl = () => indirizzoLocale(C().radar?.url || "");
const radarMin = () => lim(+C().radar?.min || 5, 1, 120);
const conGiro = u => u + (u.includes("?") ? "&" : "?") + "nduja=" + Math.floor(Date.now() / (radarMin() * 6e4));
function radarCard() {
  const cam = radarCam(), url = radarUrl(); if (!cam && !url) return "";
  const scelta = cam && url ? (sGet("meteoRadar") === "url" ? "url" : "cam") : cam ? "cam" : "url";
  const pic = scelta === "cam" ? attr(cam, "entity_picture") : url, src = pic ? conGiro(pic) : "";
  return `<section class="card mt1rc"><div class="ch"><h2>🛰️ ${t("Radar pioggia", "Rain radar")}</h2>${cam && url ? `<div class="seg"><button class="${scelta === "cam" ? "act" : ""}" data-act="mtRad" data-v="cam">📷 ${esc(nm(cam))}</button><button class="${scelta === "url" ? "act" : ""}" data-act="mtRad" data-v="url">🔗 ${t("Immagine", "Image")}</button></div>` : ""}</div>
    ${src ? `<div class="mt1rd"><img src="${esc(src)}" alt="${t("Radar della pioggia", "Rain radar")}" loading="lazy"></div>` : `<div class="small muted">${t("Il radar non è raggiungibile.", "The radar is unavailable.")}</div>`}
    <div class="small muted mt1rf">${scelta === "cam" ? esc(nm(cam)) : t("Indirizzo scelto da un amministratore", "Address chosen by an admin")} · ${t("si aggiorna ogni ", "refreshes every ")}${radarMin()} min</div></section>`;
}
ACT.mtRad = el => { sSet("meteoRadar", el.dataset.v); render(); };

/* ================= A) adesso ================= */
const UVL = () => [[3, t("basso", "low"), "#30d158"], [6, t("moderato", "moderate"), "#ffd60a"], [8, t("alto", "high"), "#ff9f0a"], [11, t("molto alto", "very high"), "#ff453a"], [99, t("estremo", "extreme"), "#bf5af2"]];
const uvLiv = v => UVL().find(([m]) => v < m);
function tessera(cls, ic, k, v, s, disegno = "") {
  return `<div class="mt1k ${cls}"><div class="kh"><span>${ic}</span>${k}</div><div class="kv">${v}</div>${disegno}${s ? `<div class="ks">${s}</div>` : ""}</div>`;
}
function tessere(w, H, oggi, copre = new Set()) {   // copre: tessere che la stazione dà già (0.8.6)
  const out = [], a = S[w].attributes;
  /* percepita */
  const P = percepita(w), T = A(w, "temperature");
  if (P && !copre.has("pe")) { const d = T != null ? P.v - T : 0;
    out.push(tessera("pe", "🌡️", t("Percepita", "Feels like"), gr(P.v), (Math.abs(d) < 1 ? t("come quella vera", "same as actual") : d < 0 ? t(`${fnum(-d, 0)}° più fresca`, `${fnum(-d, 0)}° cooler`) : t(`${fnum(d, 0)}° più calda`, `${fnum(d, 0)}° warmer`))
      + (P.calc ? ` · <i>${t("calcolata", "estimated")}</i>` : ""))); }
  /* umidità */
  const U = A(w, "humidity");
  if (U != null && !copre.has("um")) { const dp = A(w, "dew_point");
    out.push(tessera("um", "💧", t("Umidità", "Humidity"), Math.round(U) + "<small>%</small>", dp != null ? t("punto di rugiada ", "dew point ") + gr(dp) : U >= 85 ? t("molto umido", "very humid") : U <= 30 ? t("aria secca", "dry air") : "",
      `<div class="mt1bar"><i style="width:${lim(U, 0, 100)}%"></i></div>`)); }
  /* vento */
  const V = A(w, "wind_speed"), g = gradi(a.wind_bearing), R = A(w, "wind_gust_speed");
  if (V != null && !copre.has("ve")) { const b = beaufort(kmh(V, uVento(w)));
    out.push(tessera("ve", "💨", t("Vento", "Wind"), `${fnum(V, V < 10 && V % 1 ? 1 : 0)}<small>${esc(uVento(w))}</small>`,
      [BFN()[b], g != null ? daDove(g) : "", R != null ? t("raffiche ", "gusts ") + fnum(R, 0) : ""].filter(Boolean).join(" · "), bussola(g))); }
  /* pressione: lancetta da 960 a 1050 hPa */
  const pr = A(w, "pressure");
  if (pr != null && !copre.has("pr")) { const pu = attr(w, "pressure_unit") || "hPa", h = hPa(pr, pu), k = lim((h - 960) / 90, 0, 1), ang = -120 + k * 240;
    const arco = (a0, a1) => { const p = x => [(Math.sin(x * Math.PI / 180) * 24).toFixed(1), (-Math.cos(x * Math.PI / 180) * 24).toFixed(1)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M${x0} ${y0}A24 24 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
    out.push(tessera("pr", "⏱️", t("Pressione", "Pressure"), `${fnum(pr, /inhg/i.test(pu) ? 2 : 0)}<small>${esc(pu)}</small>`,
      h < 1005 ? t("bassa", "low") : h > 1022 ? t("alta", "high") : t("nella media", "normal"),
      `<svg class="mt1pg" viewBox="-30 -30 60 44" aria-hidden="true"><path class="tr" d="${arco(-120, 120)}"/><path class="lo" d="${arco(-120, -40)}"/><path class="hi" d="${arco(40, 120)}"/>
        <g transform="rotate(${ang.toFixed(1)})"><path class="ag" d="M0 -21L2.6 0H-2.6Z"/></g><circle class="pv" r="3.6"/></svg>`)); }
  /* UV: dal meteo, altrimenti dalla prima ora delle previsioni, altrimenti da un sensore di casa */
  let uv = A(w, "uv_index"), uvDa = "";
  if (uv == null && H[0]?.uv_index != null) uv = num(H[0].uv_index);
  if (uv == null && sensore("uv") && num(S[sensore("uv")].state) != null) { uv = num(S[sensore("uv")].state); uvDa = t(" · dal sensore", " · from sensor"); }
  if (uv == null && oggi?.uv_index != null) { uv = num(oggi.uv_index); uvDa = t(" · massimo di oggi", " · today's max"); }
  if (uv != null && !copre.has("uv")) { const [, n, col] = uvLiv(uv);
    out.push(tessera("uv", "🕶️", t("Indice UV", "UV index"), fnum(uv, 0), `<b style="color:${col}">${n}</b>${uv >= 3 ? t(" · proteggiti dal sole", " · use sun protection") : ""}${uvDa}`,
      `<div class="mt1uv"><i style="left:${lim(uv / 11 * 100, 0, 100)}%"></i></div>`)); }
  /* visibilità */
  const vi = A(w, "visibility");
  if (vi != null) { const vu = attr(w, "visibility_unit") || "km", k = km(vi, vu);
    out.push(tessera("vi", "👁️", t("Visibilità", "Visibility"), `${fnum(vi, vi < 10 && vi % 1 ? 1 : 0)}<small>${esc(vu)}</small>`,
      k >= 20 ? t("ottima", "excellent") : k >= 10 ? t("buona", "good") : k >= 4 ? t("discreta", "moderate") : k >= 1 ? t("scarsa", "poor") : t("nebbia fitta", "dense fog"))); }
  /* alba e tramonto */
  if (S["sun.sun"]) { const s = sole(), luce = s.alba && s.tramonto ? ((s.tramonto - s.alba) % G + G) % G : null, f = s.su ? s.f : null;
    const x = f == null ? null : (8 + 104 * f).toFixed(1), y = f == null ? null : (52 - Math.sin(Math.PI * f) * 44).toFixed(1);
    const manca = s.su ? (s.tramonto ? t("tramonta tra ", "sets in ") + durata((s.tramonto - Date.now()) / 1000) : "") : (s.alba ? t("sorge tra ", "rises in ") + durata((s.alba - Date.now()) / 1000) : "");
    out.push(tessera("so", "🌅", t("Alba e tramonto", "Sunrise and sunset"), `<span class="ab"><small>↑</small>${s.alba ? hhmm(s.alba) : "—"}</span><span class="ab"><small>↓</small>${s.tramonto ? hhmm(s.tramonto) : "—"}</span>`,
      [luce ? durata(luce / 1000) + t(" di luce", " of daylight") : "", manca].filter(Boolean).join(" · "),
      `<svg class="mt1sa" viewBox="0 0 120 58" aria-hidden="true"><path class="or" d="M2 52H118"/><path class="ar" d="M8 52A52 44 0 0 1 112 52"/>
        ${f != null ? `<path class="fat" d="M8 52A52 44 0 0 1 ${x} ${y}"/><circle class="sl" cx="${x}" cy="${y}" r="6"/>` : `<circle class="nt" cx="60" cy="52" r="4"/>`}</svg>`)); }
  return out.join("");
}
/** Adesso: la casetta con il cielo e la pioggia delle prossime 24 ore, poi le tessere. Con la stazione di casa (0.8.6, #10) è una scheda sola:
    la temperatura grande è quella della stazione, il riepilogo della stazione sta sotto la casetta (o sopra, ✏️), le tessere della stazione
    prendono il posto di quelle del meteo con lo stesso dato e in fondo ci sono i grafici. Prima erano due schede quasi uguali. */
function adesso(w, D, H, X) {
  const a = S[w].attributes, stretto = window.innerWidth < 700, oggi = D.find(d => d.g === inizioOggi());
  const sc = scena({ stretto, meteo: true, w, titolo: t("Meteo adesso", "Weather now") });
  const st = !sc.sole.su && S[w].state === "sunny" ? "clear-night" : S[w].state, [ic, tx] = WX()[st] || ["🌡️", S[w].state];
  const conSt = !!X && X.T != null, P = conSt && X.P?.v != null ? X.P : percepita(w);
  const fuori = !X && w === weatherEnt() ? sensore("temp") : null, tf = fuori ? num(S[fuori].state) : null;
  const hiLo = oggi && (oggi.temperature != null || oggi.templow != null) ? `${oggi.temperature != null ? "↑ " + gr(num(oggi.temperature)) : ""}${oggi.templow != null ? "  ↓ " + gr(num(oggi.templow)) : ""}` : "";
  const pioggia = (() => { const r = pioggiaInArrivo(S[w].state, H); if (!r) return "";
    if (r.k === "no") {
      /* 0.8.44 (#49): con un'allerta ufficiale di pioggia o temporali in zona le due righe non devono dire cose opposte */
      const al = allerte(w).find(allertaPioggia), sp = soglPioggia();
      return al ? `${LIV()[al.lv]?.[2] || "⚠️"} ${esc(al.titolo || t("Allerta pioggia", "Rain warning"))} ${t("nella zona", "in the area")} · ${t(`il tuo meteo non dà pioggia sopra il ${sp}% nelle prossime 24 ore`, `your forecast shows no rain above ${sp}% in the next 24 hours`)}`
        : "☀️ " + t("niente pioggia nelle prossime 24 ore", "no rain in the next 24 hours"); }
    if (r.k === "ora") return "☂️ " + (r.fine ? t("dovrebbe smettere verso le ", "should stop around ") + hhmm(r.fine) : t("continua per tutto il giorno", "keeps going all day"));
    return "🌂 " + (r.neve ? t("neve", "snow") : t("pioggia", "rain")) + t(" probabile verso le ", " likely around ") + hhmm(r.ms) + (r.p != null ? ` (${Math.round(r.p)}%)` : ""); })();
  const chi = meteiTutti().length > 1 || sGet("meteoEnt");
  const grande = conSt ? `<div class="mt1t">${fnum(X.T, 1)}<sup>°</sup></div>` : `<div class="mt1t">${a.temperature != null ? fnum(a.temperature, 0) : "—"}<sup>°</sup></div>`;
  const riep = X && (X.riep || X.conf) ? `<div class="mt2rs ${riepSopra() ? "su" : ""}">${X.riep}${X.conf}</div>` : "";
  const scenaHtml = `<div class="en7 mt1sc0 ${stretto ? "tel" : ""}">${sc.html}
      <div class="mt1o">${grande}<div class="mt1x"><b>${esc(tx)}</b>${hiLo ? `<span>${hiLo}</span>` : ""}
        ${P?.v != null ? `<span>${t("Percepita ", "Feels like ")}${gr(P.v)}</span>` : ""}${conSt ? `<span class="fu">🏡 ${t("dalla tua stazione", "from your station")}</span>` : tf != null ? `<span class="fu">🏡 ${gr(tf)} ${t("dal tuo sensore", "your sensor")}</span>` : ""}</div></div></div>`;
  const K = X ? X.K.join("") : "", Km = tessere(w, H, oggi, X?.copre);
  return `<section class="card span3 mt1c ${X ? "mt2" : ""}"><div class="ch"><h2>${ic} ${t("Adesso", "Now")}</h2><div class="row" style="gap:6px">
      ${X ? `<span class="small muted mt2so">🏡 ${X.sotto}</span>` : ""}
      ${chi ? `<button class="btn sm" data-act="mtEnt" title="${t("Quale meteo", "Which weather")}">📍 ${esc(nm(w))}</button>` : `<span class="small muted">${esc(nm(w))}</span>`}
      ${btnCfg()}</div></div>
    ${riepSopra() ? riep : ""}${scenaHtml}
    ${pioggia ? `<div class="mt1pi">${pioggia}</div>` : ""}
    ${riepSopra() ? "" : riep}
    ${K || Km ? `<div class="mt1g ${X ? "mt2g" : ""}">${K}${Km}</div>` : ""}${X ? X.gr : ""}</section>`;
}

/* ================= B) previsioni ================= */
function oraPerOra(w, H) {
  if (!H.length) return "";
  const n = sGet("meteoOre") === "48" && H.length > 24 ? 48 : 24, F = H.slice(0, n), N = F.length, COL = 44, VW = N * COL, Hh = 232;
  const yI = 24, yT0 = 66, yT1 = 132, yP0 = 152, yP1 = 196, yO = 220, ogni = N > 24 ? 2 : 1;
  const T = F.map(f => num(f.temperature)), tv = T.filter(v => v != null);
  if (!tv.length) return "";
  let lo = Math.min(...tv), hi = Math.max(...tv); if (hi - lo < 4) { const m = (hi + lo) / 2; lo = m - 2; hi = m + 2; }
  const X = i => i * COL + COL / 2, Y = v => yT1 - (v - lo) / (hi - lo) * (yT1 - yT0);
  const pts = T.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean);
  /* curva morbida (Catmull-Rom → Bézier) */
  const curva = pts.map((p, i) => { if (!i) return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`; const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p3 = pts[i + 1] || p;
    const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6], c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
    return `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`; }).join("");
  const area = curva + `L${pts[pts.length - 1][0].toFixed(1)} ${yT1 + 12}L${pts[0][0].toFixed(1)} ${yT1 + 12}Z`;
  const [ma, mt] = minutiSole(), cU = attr(w, "precipitation_unit") || "mm";
  const colonne = F.map((f, i) => {
    const d = new Date(f.datetime), mins = d.getHours() * 60 + d.getMinutes(), notte = f.is_daytime != null ? f.is_daytime === false : (mins < ma || mins >= mt);
    const p = num(f.precipitation_probability), mm = num(f.precipitation), x = X(i), mostra = i % ogni === 0, mezzanotte = d.getHours() === 0 && i > 0;
    const hP = p != null ? Math.max(p > 0 ? 2 : 0, p / 100 * (yP1 - yP0)) : mm != null && mm > 0 ? Math.min(1, mm / 4) * (yP1 - yP0) : 0;
    const titolo = `${d.toLocaleDateString(LOC, { weekday: "short" })} ${hhmm(d)} · ${(WX()[f.condition] || ["", f.condition || ""])[1]} · ${gr(T[i])}${p != null ? " · " + Math.round(p) + "%" : ""}${mm ? " · " + fnum(mm, 1) + " " + cU : ""}${f.wind_speed != null ? " · " + t("vento ", "wind ") + fnum(f.wind_speed, 0) + " " + uVento(w) : ""}`;
    return `<g><title>${esc(titolo)}</title><rect class="hz" x="${i * COL}" y="0" width="${COL}" height="${Hh}"/>
      ${mezzanotte ? `<path class="mz" d="M${i * COL} 8V${yO - 12}"/><text class="gn" x="${i * COL + 4}" y="${yO + 1}">${esc(d.toLocaleDateString(LOC, { weekday: "short" }))}</text>` : ""}
      ${mostra ? `<text class="ic" x="${x}" y="${yI}">${icona(f.condition, notte)}</text>` : ""}
      ${mostra && T[i] != null ? `<text class="tv" x="${x}" y="${(Y(T[i]) - 10).toFixed(1)}" style="fill:${coloreT(inC(T[i], w))}">${Math.round(T[i])}°</text>` : ""}
      ${hP > 0 ? `<rect class="pb" x="${(x - COL * .26).toFixed(1)}" y="${(yP1 - hP).toFixed(1)}" width="${(COL * .52).toFixed(1)}" height="${hP.toFixed(1)}" rx="3" style="opacity:${(.38 + (p ?? 50) / 100 * .62).toFixed(2)}"/>` : ""}
      ${mostra && p != null && p >= 20 ? `<text class="pp" x="${x}" y="${(yP1 - hP - 4).toFixed(1)}">${Math.round(p)}%</text>` : ""}
      ${mezzanotte ? "" : `<text class="or" x="${x}" y="${yO}">${i === 0 ? t("Ora", "Now") : mostra ? String(d.getHours()).padStart(2, "0") : ""}</text>`}</g>`;
  }).join("");
  /* gradiente della linea: il colore segue la temperatura */
  const stops = [0, .25, .5, .75, 1].map(k => { const v = hi - (hi - lo) * k; return `<stop offset="${(k * 100).toFixed(0)}%" stop-color="${coloreT(inC(v, w))}"/>`; }).join("");
  const svg = `<svg class="mt1h" viewBox="0 0 ${VW} ${Hh}" style="min-width:${N * 38}px" role="img" aria-label="${t("Temperatura e probabilità di pioggia, ora per ora", "Temperature and chance of rain, hour by hour")}">
    <defs><linearGradient id="mt1lg" gradientUnits="userSpaceOnUse" x1="0" y1="${yT0}" x2="0" y2="${yT1}">${stops}</linearGradient>
      <linearGradient id="mt1ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd60a" stop-opacity=".22"/><stop offset="1" stop-color="#ffd60a" stop-opacity="0"/></linearGradient></defs>
    <path class="bp" d="M0 ${yP1 + .5}H${VW}"/>${colonne}<path class="ar" d="${area}"/><path class="ln" d="${curva}" stroke="url(#mt1lg)"/>
    <circle class="ad" cx="${pts[0][0]}" cy="${pts[0][1]}" r="4.5"/></svg>`;
  return `<section class="card span3 mt1hc"><div class="ch"><h2>🕐 ${t("Ora per ora", "Hour by hour")}</h2>${H.length > 24 ? `<div class="seg"><button class="${n === 24 ? "act" : ""}" data-act="mtOre" data-v="24">24 h</button><button class="${n === 48 ? "act" : ""}" data-act="mtOre" data-v="48">48 h</button></div>` : ""}</div>
    <div class="mt1hs">${svg}</div>
    <div class="mt1lgd"><span><i class="lt"></i>${t("Temperatura", "Temperature")}</span><span><i class="lp"></i>${t("Probabilità di pioggia", "Chance of rain")}</span></div></section>`;
}
ACT.mtOre = el => { sSet("meteoOre", el.dataset.v); render(); };

function prossimiGiorni(w, D, largo) {
  if (!D.length) return "";
  const vals = D.flatMap(d => [num(d.temperature), num(d.templow)]).filter(v => v != null); if (!vals.length) return "";
  const mn = Math.min(...vals), mx = Math.max(...vals), sp = (mx - mn) || 1, pos = v => ((v - mn) / sp * 100).toFixed(1), Tn = A(w, "temperature"), cU = attr(w, "precipitation_unit") || "mm";
  const righe = D.map((d, i) => {
    const oggi = d.g === inizioOggi(), dom = d.g === inizioOggi() + G, hiV = num(d.temperature), loV = num(d.templow) ?? hiV, p = num(d.precipitation_probability), mm = num(d.precipitation);
    const nome = oggi ? t("Oggi", "Today") : dom ? t("Domani", "Tomorrow") : new Date(d.g).toLocaleDateString(LOC, { weekday: window.innerWidth < 700 ? "short" : "long" });
    const vento = d.wind_speed != null ? `💨 ${fnum(d.wind_speed, 0)}${gradi(d.wind_bearing) != null ? " " + sigla(gradi(d.wind_bearing)) : ""}` : "";
    return `<div class="mt1d ${oggi ? "oggi" : ""}"><span class="dn"><b>${esc(nome)}</b><small>${esc(new Date(d.g).toLocaleDateString(LOC, { day: "numeric", month: "short" }))}</small></span>
      <span class="di" title="${esc((WX()[d.condition] || ["", d.condition || ""])[1])}">${icona(d.condition)}</span>
      <span class="dp ${p != null && p >= soglPioggia() ? "hi" : ""}">${p != null && p >= 10 ? "💧" + Math.round(p) + "%" : mm ? "💧" + fnum(mm, 1) : ""}</span>
      <span class="dl">${loV != null ? gr(loV) : ""}</span>
      <span class="db"><i style="left:${pos(loV ?? hiV)}%;right:${(100 - pos(hiV ?? loV)).toFixed(1)}%;background:linear-gradient(90deg,${coloreT(inC(loV, w))},${coloreT(inC(hiV, w))})"></i>${oggi && Tn != null ? `<u style="left:${lim(+pos(Tn), 0, 100)}%"></u>` : ""}</span>
      <span class="dh">${hiV != null ? gr(hiV) : ""}</span>
      ${largo ? `<span class="dx">${vento}${mm ? ` · ${fnum(mm, 1)} ${esc(cU)}` : ""}</span>` : ""}</div>`;
  }).join("");
  return `<section class="card mt1dc ${largo ? "span2" : "span3"}"><div class="ch"><h2>📅 ${t("Prossimi giorni", "Next days")}</h2><span class="small muted">${D.length} ${t("giorni", "days")}</span></div><div class="mt1dl ${largo ? "lg" : ""}">${righe}</div></section>`;
}

/* ================= pagina ================= */
/* sezioni della pagina (0.8.6, #10): in ✏️ Modifica si spostano trascinandole dalla barra arancione (o con ▲▼) e si nascondono con 🙈,
   come le schede della Home. Scelte della casa: LAYOUT.meteo.ordine = [chiave…], LAYOUT.meteo.nascoste = [chiave…]. */
const SEZ = () => ({ allerte: "⚠️ " + t("Allerte meteo", "Weather warnings"), adesso: "🌤️ " + t("Adesso", "Now"), ore: "🕐 " + t("Ora per ora", "Hour by hour"),
  giorni: "📅 " + t("Prossimi giorni", "Next days"), sensori: "🏡 " + t("Sensori di casa", "Home sensors"), radar: "🛰️ " + t("Radar pioggia", "Rain radar"), astro: "🔭 " + t("Cielo stellato", "Starry sky") });
/* stanno in una colonna accanto ai prossimi giorni, se vengono subito dopo */
const LATO = ["sensori", "radar"];
const ordineSez = () => { const K = Object.keys(SEZ()), o = (Array.isArray(C().ordine) ? C().ordine : []).filter((k, i, X) => K.includes(k) && X.indexOf(k) === i);
  K.forEach((k, i) => { if (o.includes(k)) return; const prima = K.slice(0, i).reverse().find(x => o.includes(x)); o.splice(prima ? o.indexOf(prima) + 1 : 0, 0, k); });
  return o; };
const nascosteSez = () => Array.isArray(C().nascoste) ? C().nascoste : [];
const modSez = () => UI.edit && isAdmin();
/** barra arancione della sezione in ✏️ Modifica (come le schede della Home) */
function attrezzi(k, html, i, n, conSt) {
  const off = nascosteSez().includes(k);
  const riep = k === "adesso" && conSt ? `<button data-act="mtRiep" title="${t("Dove mettere le scritte di riepilogo della stazione", "Where to put the station's summary")}">${riepSopra() ? "⬆️ " + t("Riepilogo sopra", "Summary above") : "⬇️ " + t("Riepilogo sotto", "Summary below")}</button>` : "";
  const bar = `<div class="hct1"><b>${esc(SEZ()[k])}</b><span class="grow"></span>${riep}
    <button data-act="mtSecMove" data-id="${k}" data-v="-1" ${i === 0 ? "disabled" : ""} aria-label="${t("Su", "Up")}">▲</button><button data-act="mtSecMove" data-id="${k}" data-v="1" ${i === n - 1 ? "disabled" : ""} aria-label="${t("Giù", "Down")}">▼</button>
    <button data-act="mtSecHide" data-id="${k}">${off ? "👁 " + t("Mostra", "Show") : "🙈 " + t("Nascondi", "Hide")}</button></div>`;
  if (!html) html = `<section class="card span3"><div class="small muted">${k === "allerte" ? t("Nessuna allerta adesso: quando c'è, compare qui.", "No warnings right now: when there is one, it shows up here.") : t("Niente da mostrare per ora.", "Nothing to show right now.")}</div></section>`;
  return html.replace(/<section class="card([^"]*)"/, `<section class="card$1 hc1 ${off ? "off" : ""}" data-tri="${k}"`).replace(/(<section[^>]*>)/, `$1${bar}`);
}
/* ✨ funzioni della pagina che servono un'integrazione (0.8.14): al posto della sezione vuota, per gli amministratori, la riga «manca» */
const sezManca = k => { const r = rigaFunzione(k); return r ? `<section class="card span3 in1sz">${r}</section>` : ""; };
const nomeMeteo = () => t("Meteo", "Weather");
funzione("meteoAstro", { pagina: "meteo", paginaNome: nomeMeteo, icona: "🔭", ord: 16.51, integ: ["astroweather"],
  titolo: () => t("Cielo stellato", "Starry sky"),
  cosa: () => t("Stanotte si vedono le stelle? Nuvole, seeing, trasparenza, Luna e le ore migliori per guardare il cielo, nella pagina Meteo e in Colpo d'occhio.", "Can you see the stars tonight? Clouds, seeing, transparency, Moon and the best hours to look at the sky, on the Weather page and in At a glance."),
  testo: () => t("🔭 Cielo stellato: le ore migliori per guardare le stelle stanotte.", "🔭 Starry sky: the best hours to look at the stars tonight."),
  manca: () => !!meteoPagina() && !haAstro() });
funzione("meteoAllerte", { pagina: "meteo", paginaNome: nomeMeteo, icona: "⚠️", ord: 16.52, integ: ["meteoalarm", "dpc"],
  titolo: () => t("Allerte meteo", "Weather warnings"),
  cosa: () => t("Le allerte gialle, arancioni e rosse della tua zona in cima alla pagina Meteo, negli Avvisi della Home e nel riassunto.", "Yellow, orange and red warnings for your area at the top of the Weather page, in the Home alerts and in the summary."),
  testo: () => t("⚠️ Allerte meteo: gialle, arancioni e rosse della tua zona, anche negli Avvisi.", "⚠️ Weather warnings: yellow, orange and red ones for your area, also in Alerts."),
  passi: () => [t("MeteoAlarm vale in tutta Europa (scegli il paese e la provincia); DPC Allerte dà quelle della Protezione Civile per il tuo comune.", "MeteoAlarm covers all of Europe (pick the country and province); DPC Alert gives the Italian Civil Protection ones for your town."),
    t("Hai già un sensore delle allerte che non ho riconosciuto? Aggiungilo in Meteo → ⚙️ → Allerte meteo.", "Already have a warnings sensor I didn't recognise? Add it in Weather → ⚙️ → Weather warnings.")],
  manca: () => !!meteoPagina() && fonti().length === 0 });
function pagina() {
  const w = meteoPagina();
  /* senza meteo: la stazione da sola, se c'è (0.7.66) */
  if (!w || !S[w]) return `<div class="g g3 mt1p">${haStazione() ? stazioneCard(null) : ""}${astroCard()}<section class="card span3">${`<div class="empty">${haStazione() ? t("Per le previsioni aggiungi un'integrazione meteo (per esempio «Meteorologisk institutt (Met.no)»).", "For the forecast add a weather integration (for example «Meteorologisk institutt (Met.no)»).") : t("Nessun meteo in Home Assistant: aggiungi un'integrazione meteo (per esempio «Meteorologisk institutt (Met.no)»).", "No weather in Home Assistant: add a weather integration (for example «Meteorologisk institutt (Met.no)»).")}</div>`}</section></div>`;
  const D = giornaliere(w), H = orarie(w), L = allerte(w), casa = w === weatherEnt(), conSt = casa && haStazione();
  const ed = modSez(), off = new Set(ed ? [] : nascosteSez());
  /* i sensori di casa solo accanto al meteo di casa, non a quello di un altro posto; con la stazione stanno in «Adesso» */
  const fa = { allerte: () => allerteCard(L) || sezManca("meteoAllerte"), adesso: () => adesso(w, D, H, conSt ? stazioneParti(w) : null), ore: () => oraPerOra(w, H),
    sensori: () => casa && !conSt ? sensoriCard(w, D) : "", radar: () => radarCard(), astro: () => astroCard() || sezManca("meteoAstro") };
  /* le sezioni che ci sono (in ✏️ anche le allerte, per poterle spostare o nascondere quando non ce ne sono) */
  const html = {}, K = ordineSez().filter(k => !off.has(k) && (k === "giorni" ? D.length : (html[k] = fa[k]()) || (ed && k === "allerte")));
  const giorni = i => prossimiGiorni(w, D, LATO.includes(K[i + 1]) && !!html[K[i + 1]]);
  let corpo = "";
  if (ed) corpo = K.map((k, i) => attrezzi(k, k === "giorni" ? giorni(i) : html[k], i, K.length, conSt)).join("");
  else for (let i = 0; i < K.length; i++) {
    const k = K[i];
    if (!LATO.includes(k)) { corpo += k === "giorni" ? giorni(i) : html[k]; continue; }
    /* sensori e radar uno sotto l'altro in una colonna (accanto ai prossimi giorni, se vengono subito dopo) */
    let lato = ""; while (i < K.length && LATO.includes(K[i])) lato += html[K[i++]]; i--;
    corpo += `<div class="mt1sd">${lato}</div>`;
  }
  const fonte = attr(w, "attribution");
  return `<div class="g g3 mt1p" ${ed ? `data-tr="meteo"` : ""}>${corpo}${ed ? `<section class="card span3"><p class="small muted" style="margin:0;line-height:1.45">✋ ${t("Per cambiare l'ordine trascina le sezioni dalla loro barra arancione (col dito tieni premuto un attimo, poi sposta) o usa ▲▼. Con 🙈 nascondi una sezione per tutta la casa; dopo ogni spostamento puoi toccare «Annulla».", "To change the order drag the sections by their orange bar (with a finger, press and hold for a moment, then move) or use ▲▼. 🙈 hides a section for the whole home; after each move you can tap «Undo».")}</p></section>` : ""}
    ${!D.length && !H.length ? `<section class="card span3"><div class="small muted">${t("Questo meteo non dà previsioni.", "This weather source has no forecast.")}</div></section>` : ""}
    ${fonte ? `<div class="span3 small muted mt1fo">${esc(fonte)}</div>` : ""}</div>`;
}
const salvaSez = (fn, msg) => salvaMeteo(m => { const o = fn(m); if (o) m.ordine = o; if (!m.nascoste?.length) delete m.nascoste; }, msg);
Object.assign(ACT, {
  mtSecMove: el => { const k = el.dataset.id, d = +el.dataset.v; salvaSez(() => { const o = ordineSez(), i = o.indexOf(k), j = i + d; if (j < 0 || j >= o.length) return null; [o[i], o[j]] = [o[j], o[i]]; return o; }); },
  mtSecHide: el => { const k = el.dataset.id, era = nascosteSez().includes(k);
    salvaSez(m => { const h = new Set(m.nascoste || []); era ? h.delete(k) : h.add(k); m.nascoste = [...h]; return null; },
      (era ? "👁 " : "🙈 ") + SEZ()[k].replace(/^\S+\s/, "") + (era ? t(" di nuovo nella pagina", " back on the page") : t(" nascosta", " hidden"))); },
  mtRiep: () => salvaMeteo(m => { if (riepSopra()) delete m.riepilogo; else m.riepilogo = "sopra"; },
    riepSopra() ? "⬇️ " + t("Riepilogo della stazione sotto la casetta", "Station summary below the house") : "⬆️ " + t("Riepilogo della stazione sopra la casetta", "Station summary above the house")),
});
/* trascina e sposta (trascina.js): le sezioni si prendono dalla loro barra */
TRASCINA.meteo = { maniglia: ".hct1", nome: k => SEZ()[k] || k, salva: ({ ids }) => salvaSez(() => riordina(ordineSez(), ids)) };

/* ---------- 📍 quale meteo (su questo dispositivo) ---------- */
function sceltaMeteo() {
  const cur = sGet("meteoEnt") || "", casa = weatherEnt();
  const riga = (id, tit, sub, sel) => { const [ic] = WX()[S[id]?.state] || ["🌡️"]; return `<button class="li ${sel ? "sel1" : ""}" data-act="mtEntSet" data-id="${id === casa && !tit ? "" : id}"><span class="ic">${ic}</span><div class="tx"><b>${esc(tit || nm(id))}</b><span>${sub}</span></div></button>`; };
  return `<div class="sh-head"><div><h3>📍 ${t("Quale meteo", "Which weather")}</h3><div class="small muted">${t("Vale solo su questo dispositivo. Il meteo di casa si sceglie in Home → ✏️ Modifica.", "Only on this device. The home weather is chosen in Home → ✏️ Edit.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack">${casa ? riga(casa, "🏠 " + t("Meteo di casa", "Home weather"), esc(nm(casa)) + " · " + gr(A(casa, "temperature")), !cur) : ""}
    ${meteiTutti().sort((a, b) => nm(a).localeCompare(nm(b), LOC)).map(id => `<button class="li ${cur === id ? "sel1" : ""}" data-act="mtEntSet" data-id="${id}"><span class="ic">${(WX()[S[id].state] || ["🌡️"])[0]}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc((WX()[S[id].state] || ["", S[id].state])[1])} · ${gr(A(id, "temperature"))} · ${esc(id)}</span></div></button>`).join("")}</div>`;
}
Object.assign(ACT, {
  mtEnt: () => openSheet(sceltaMeteo),
  mtEntSet: el => { sSet("meteoEnt", el.dataset.id || ""); closeSheet(); toast("📍 " + nm(meteoPagina())); },
});

/* ---------- ⚙️ impostazioni della casa (amministratori) ---------- */
function impostazioni() {
  const c = C(), al = c.allerte || {}, r = c.radar || {}, soglia = al.home ?? 3, F = fonti(), meno = (al.meno || []).filter(id => S[id]);
  const rigaS = ([k, ic, n]) => { const v = c.sensori?.[k], au = autoSensore(k);
    return `<button class="li" data-act="mtSens" data-k="${k}"><span class="ic">${ic}</span><div class="tx"><b>${n}</b><span>${v === "none" ? "🚫 " + t("nessuno", "none") : v && S[v] ? esc(nm(v)) + " · " + valTxt(v) : au ? "✨ " + esc(nm(au)) + " · " + valTxt(au) : "✨ " + t("automatico: non trovato", "automatic: not found")}</span></div><span class="st">›</span></button>`; };
  const cam = radarCam();
  return `<div class="sh-head"><div><h3>⚙️ ${t("Meteo", "Weather")}</h3><div class="small muted">${t("Valgono per tutta la casa.", "They apply to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">🏡 ${t("Sensori di casa", "Home sensors")}</div>
    <p class="small muted" style="margin:0 2px 8px">${t("Le misure della tua stazione meteo o dei sensori esterni, mostrate accanto alle previsioni. Li trovo da solo; se sbaglio, scegli tu.", "Readings from your weather station or outdoor sensors, shown next to the forecast. I find them myself; if I get it wrong, pick them.")}</p>
    <div class="stack">${KIND().map(rigaS).join("")}</div>
    <div class="row between" style="gap:10px;flex-wrap:wrap;margin-top:12px"><span class="small"><b>🌡️ ${t("Temperatura nella Home", "Temperature on Home")}</b><br><span class="muted">${t("nella scheda Meteo, nel Colpo d'occhio e in alto", "in the Weather card, in Glance and at the top")}</span></span>
      <div class="seg">${[["prev", "🌐 " + t("Solo previsioni", "Forecast only")], ["staz", "🏡 " + t("Solo stazione", "Station only")], ["tutte", t("Tutte e due", "Both")]].map(([v, n]) => `<button class="${tempHome() === v ? "act" : ""}" data-act="mtTempHome" data-v="${v}" ${sensore("temp") || v === "prev" ? "" : "disabled"}>${n}</button>`).join("")}</div></div>
    <p class="small muted" style="margin:6px 2px 0">${sensore("temp") ? t("«Tutte e due»: la temperatura delle previsioni grande e sotto, piccola, quella misurata dalla tua stazione («🏡 Stazione 17,4°»). «Solo stazione»: quella della stazione al posto delle previsioni, anche nel Colpo d'occhio e in alto.", "«Both»: the forecast temperature big and, small below it, the one measured by your station («🏡 Station 17.4°»). «Station only»: the station's instead of the forecast's, in Glance and at the top too.") : t("Serve la temperatura esterna di una stazione o di un sensore: finché manca, la Home mostra quella delle previsioni.", "Needs the outdoor temperature from a station or sensor: until then, Home shows the forecast's.")}</p>
    ${sezioneFulmini(rigaS)}
    ${haAstro() ? `<div class="fl1">🔭 ${t("Cielo stellato (AstroWeather)", "Starry sky (AstroWeather)")}</div>
    <label class="fld1"><span>${t("Un'ora è buona per osservare da (condizione)", "An hour is good for observing from (condition)")}</span><select data-chg="mtAsSoglia">${SOGLIE_ASTRO.map(v => `<option value="${v}" ${sogliaAstro() === v ? "selected" : ""}>${v}%</option>`).join("")}</select></label>
    <p class="small muted" style="margin:6px 2px 0">${t("Decide le «ore migliori» e le colonne verdi del grafico della notte. AstroWeather chiama «buono» da 60 e «eccellente» da 80; per la fotografia del cielo profondo conviene 75 o più.", "Sets the «best hours» and the green bars of the night chart. AstroWeather calls «good» from 60 and «excellent» from 80; for deep-sky photography 75 or more is better.")}</p>
    <label class="row" style="gap:8px;margin:10px 2px 0;font-size:13px;align-items:flex-start"><input type="checkbox" data-chg="mtAsColpo" ${C().astroColpo === false ? "" : "checked"}> <span>${t("In Colpo d'occhio mostra 🔭 in alto quando stanotte il cielo è buono", "In At a glance show 🔭 at the top when tonight's sky is good")}</span></label>` : ""}
    <div class="fl1">⚠️ ${t("Allerte meteo", "Weather warnings")}</div>
    <p class="small muted" style="margin:0 2px 8px">${t("Da Meteoalarm, Protezione Civile, DWD, Météo-France, NWS e simili. Le trovo da solo; puoi aggiungerne o toglierne.", "From Meteoalarm, Civil Protection, DWD, Météo-France, NWS and similar. I find them myself; you can add or remove them.")}</p>
    <div class="stack">${F.map(id => { const n = allerteDi(id).length; return `<div class="li"><span class="ic">${n ? "⚠️" : "✅"}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc(id)} · ${n ? n + " " + t(n === 1 ? "allerta" : "allerte", n === 1 ? "warning" : "warnings") : t("nessuna allerta", "no warnings")}</span></div><button class="btn sm" data-act="mtAlMeno" data-id="${id}">✕</button></div>`; }).join("")
      || `<div class="small muted" style="padding:4px 2px">${t("Nessuna fonte di allerte trovata.", "No warning source found.")}</div>`}
      ${meno.map(id => `<div class="li dis"><span class="ic">🚫</span><div class="tx"><b>${esc(nm(id))}</b><span>${t("tolta", "removed")}</span></div><button class="btn sm" data-act="mtAlRimetti" data-id="${id}">↺ ${t("Rimetti", "Restore")}</button></div>`).join("")}
      <button class="add1" data-act="mtAlPiu"><span>＋</span>${t("Aggiungi una fonte di allerte", "Add a warning source")}</button></div>
    <div class="row between" style="gap:10px;flex-wrap:wrap;margin-top:12px"><span class="small"><b>${t("In Home, negli Avvisi", "On Home, in Alerts")}</b><br><span class="muted">${t("da quale livello mostrare l'allerta", "from which level to show the warning")}</span></span>
      <div class="seg">${[[2, "🟡 " + t("Gialla", "Yellow")], [3, "🟠 " + t("Arancione", "Orange")], [4, "🔴 " + t("Rossa", "Red")], [0, t("Mai", "Never")]].map(([v, n]) => `<button class="${soglia === v ? "act" : ""}" data-act="mtAlHome" data-v="${v}">${n}</button>`).join("")}</div></div>
    <div class="fl1">🌂 ${t("Previsione della pioggia", "Rain forecast")}</div>
    <label class="fld1"><span>${t("Pioggia «probabile» da (probabilità nelle previsioni ora per ora)", "Rain is «likely» from (chance in the hourly forecast)")}</span><select data-chg="mtPioggiaPr">${PR.map(v => `<option value="${v}" ${soglPioggia() === v ? "selected" : ""}>${v}%</option>`).join("")}</select></label>
    <p class="small muted" style="margin:6px 2px 0">${t("Decide la riga «pioggia probabile verso le…» sotto la scena, la pioggia in arrivo del ✨ riassunto della casa e quali giorni hanno la goccia in evidenza. Più basso: ti avviso prima, anche per pioggia incerta. L'avviso delle finestre aperte ha una sua regola, in Home → Avvisi → ⚙️.", "Sets the «rain likely around…» line under the scene, the incoming rain in the ✨ home summary and which days get the highlighted drop. Lower: you're warned sooner, even for uncertain rain. The open-windows alert has its own rule, in Home → Alerts → ⚙️.")}${(() => { const w = weatherEnt(), P = w ? orarie(w).slice(0, 24).map(f => num(f.precipitation_probability)).filter(v => v != null) : []; return P.length ? " " + t("Nelle prossime 24 ore: al massimo ", "Next 24 hours: at most ") + Math.round(Math.max(...P)) + "%." : ""; })()}</p>
    <div class="fl1">🛰️ ${t("Radar pioggia", "Rain radar")}</div>
    <p class="small muted" style="margin:0 2px 8px">${t("Compare solo se c'è una telecamera radar in Home Assistant (per esempio RainViewer) o se scrivi qui l'indirizzo di un'immagine. Non carico nient'altro.", "Shown only if there's a radar camera in Home Assistant (for example RainViewer) or if you enter an image address here. I don't load anything else.")}</p>
    <div class="stack"><button class="li" data-act="mtRadCam"><span class="ic">📷</span><div class="tx"><b>${t("Telecamera radar", "Radar camera")}</b><span>${r.cam === "none" ? "🚫 " + t("nessuna", "none") : r.cam && S[r.cam] ? esc(nm(r.cam)) : cam ? "✨ " + esc(nm(cam)) : "✨ " + t("automatica: non trovata", "automatic: not found")}</span></div><span class="st">›</span></button></div>
    <label class="fld1"><span>${t("Indirizzo di un'immagine radar (facoltativo)", "Radar image address (optional)")}</span><input id="mt1ru" type="url" inputmode="url" value="${esc(r.url || "")}" placeholder="https://… ${t("oppure", "or")} /local/radar.gif" autocomplete="off"></label>
    <label class="fld1"><span>${t("Ogni quanti minuti ricaricarla", "Reload every how many minutes")}</span><input id="mt1rm" type="number" min="1" max="120" step="1" value="${radarMin()}" style="max-width:120px"></label>
    <p class="small muted" style="margin:6px 2px 0">${t("Vale anche per la telecamera. Un'immagine pubblica di un servizio radar va bene; controlla che il servizio ne permetta l'uso.", "Applies to the camera too. A public image from a radar service is fine; check the service allows it.")}</p>
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn pri" data-act="mtRadSalva">💾 ${t("Salva il radar", "Save radar")}</button>${r.url ? `<button class="btn bad" data-act="mtRadVia">✕ ${t("Togli l'indirizzo", "Remove address")}</button>` : ""}</div>`;
}
/* ⚡ fulmini in ⚙️ (0.8.2): i sensori, la soglia e il tempo dell'avviso */
function sezioneFulmini(rigaS) {
  const F = fulmini(), c = fuCfg(), on = c.avviso;
  const sel = (k, L, f) => `<select data-chg="mtFu" data-k="${k}" ${on ? "" : "disabled"}>${L.map(v => `<option value="${v}" ${c[k] === v ? "selected" : ""}>${f(v)}</option>`).join("")}</select>`;
  return `<div class="fl1">⚡ ${t("Fulmini", "Lightning")}</div>
    <p class="small muted" style="margin:0 2px 8px">${t("Dal sensore dei fulmini (Ecowitt WH57, AS3935, Blitzortung…): quanti oggi, a che distanza e quando l'ultimo. Li trovo da solo; se sbaglio, scegli tu.", "From the lightning sensor (Ecowitt WH57, AS3935, Blitzortung…): how many today, how far and when the last one. I find them myself; if I get it wrong, pick them.")}</p>
    <div class="stack">${KF().map(rigaS).join("")}</div>
    <div class="li" style="margin-top:10px"><span class="ic">🔔</span><div class="tx"><b>${t("Avviso «⚡ Fulmini a … km»", "«⚡ Lightning … away» alert")}</b><span>${t("Negli Avvisi della Home, con il pallino sulla pagina Meteo.", "In Home's Alerts, with the dot on the Weather page.")}</span></div>
      <button class="sw ${on ? "on" : ""}" data-act="mtFuAv" role="switch" aria-checked="${on}" aria-label="${t("Avviso fulmini", "Lightning alert")}"><i></i></button></div>
    <div class="apn1">
      <label class="fld1"><span>${t("Quando l'ultimo è entro", "When the last one is within")}</span>${sel("km", FU_KM, v => v + " km")}</label>
      <label class="fld1"><span>${t("ed è caduto negli ultimi", "and struck in the last")}</span>${sel("min", FU_MIN, v => v < 60 ? v + " min" : v / 60 + (v === 60 ? t(" ora", " hour") : t(" ore", " hours")))}</label></div>
    <p class="small muted" style="margin:6px 2px 0">${t("Un temporale a 15 km può arrivare in mezz'ora: con una distanza più grande ti avviso prima, con una più piccola solo quando è vicino. L'avviso sparisce da solo quando i fulmini smettono.", "A storm 15 km away can arrive within half an hour: a larger distance warns you sooner, a smaller one only when it's close. The alert goes away by itself when the strikes stop.")}${F?.km != null ? " " + t("Adesso: ultimo a ", "Now: last one ") + `<b>${kmTxt(F.km)}</b>` + (F.ult != null ? ", " + esc(ago(new Date(F.ult).toISOString())) : "") + "." : ""}</p>`;
}
const riapri = () => openSheet(impostazioni);
const salvaMeteo = (fn, msg) => cambia(l => { l.meteo = JSON.parse(JSON.stringify(l.meteo || {})); fn(l.meteo); }, msg);
const salvaFu = (fn, msg) => salvaMeteo(m => { const f = { ...(m.fulmini || {}) }; fn(f); if (Object.keys(f).length) m.fulmini = f; else delete m.fulmini; }, msg);
CHG.mtFu = el => { const k = el.dataset.k, v = +el.value; salvaFu(f => { if ((k === "km" && v === 15) || (k === "min" && v === 30)) delete f[k]; else f[k] = v; },
  "⚡ " + (k === "km" ? t("Avviso entro ", "Alert within ") + v + " km" : t("Fulmini recenti: ultimi ", "Recent strikes: last ") + v + " min")).then(riapri); };
ACT.mtFuAv = () => { const on = !fuCfg().avviso; salvaFu(f => { if (on) delete f.avviso; else f.avviso = false; }, on ? "🔔 " + t("Avviso fulmini acceso", "Lightning alert on") : "🔕 " + t("Avviso fulmini spento", "Lightning alert off")).then(riapri); };
CHG.mtAsSoglia = el => { const v = +el.value; salvaMeteo(m => { if (v === 60) delete m.astroSoglia; else m.astroSoglia = v; }, "🔭 " + t("Ore buone da ", "Good hours from ") + v + "%").then(riapri); };
CHG.mtAsColpo = el => salvaMeteo(m => { if (el.checked) delete m.astroColpo; else m.astroColpo = false; }, "🔭 " + (el.checked ? t("In Colpo d'occhio", "In At a glance") : t("Non in Colpo d'occhio", "Not in At a glance"))).then(riapri);
/* temperatura nella Home (0.8.11): «Solo stazione» tiene anche usaStazione, così una plancia più vecchia la capisce ancora */
ACT.mtTempHome = el => { const v = el.dataset.v; salvaMeteo(m => { if (v === "tutte") delete m.tempHome; else m.tempHome = v; if (v === "staz") m.usaStazione = true; else delete m.usaStazione; },
  v === "staz" ? "🏡 " + t("Temperatura della stazione", "Station temperature") : v === "prev" ? "🌐 " + t("Temperatura delle previsioni", "Forecast temperature") : "🌐🏡 " + t("Previsioni e stazione", "Forecast and station")).then(riapri); };
CHG.mtPioggiaPr = el => { const v = +el.value; cambia(l => { const m = { ...(l.meteo || {}) }; if (v === 50) delete m.pioggiaPr; else m.pioggiaPr = v; if (Object.keys(m).length) l.meteo = m; else delete l.meteo; }, "🌂 " + t("Pioggia probabile da ", "Rain likely from ") + v + "%"); };
Object.assign(ACT, {
  mtCfg: () => riapri(),
  mtSens: el => {
    const k = el.dataset.k, [, ic, n] = [...KIND(), ...KF()].find(x => x[0] === k), au = autoSensore(k);
    scegli({ titolo: ic + " " + esc(n), sotto: t("Scegli il sensore di casa, «Automatico» o «Nessuno».", "Pick the home sensor, «Automatic» or «None»."), filtro: FILTRO[k], auto: au || undefined,
      attuale: C().sensori?.[k] || "", nessuno: true,
      onPick: id => salvaMeteo(m => { m.sensori = { ...(m.sensori || {}) }; if (id) m.sensori[k] = id; else delete m.sensori[k]; }, "💾 " + n).then(riapri) });
  },
  mtAlMeno: el => { const id = el.dataset.id; salvaMeteo(m => { const a = m.allerte = { ...(m.allerte || {}) }; a.piu = (a.piu || []).filter(x => x !== id); if (fontiAuto().includes(id)) a.meno = [...new Set([...(a.meno || []), id])]; }, "✕ " + nm(id)); },
  mtAlRimetti: el => { const id = el.dataset.id; salvaMeteo(m => { const a = m.allerte = { ...(m.allerte || {}) }; a.meno = (a.meno || []).filter(x => x !== id); }, "↺ " + nm(id)); },
  mtAlPiu: () => scegli({ titolo: "＋ " + t("Fonte di allerte", "Warning source"), sotto: t("Un sensore che dà le allerte meteo della tua zona.", "A sensor that gives the weather warnings for your area."), auto: false, attuale: null,
    filtro: id => /^(sensor|binary_sensor)\./.test(id) && !fonti().includes(id),
    onPick: id => id && id !== "none" && salvaMeteo(m => { const a = m.allerte = { ...(m.allerte || {}) }; a.piu = [...new Set([...(a.piu || []), id])]; a.meno = (a.meno || []).filter(x => x !== id); }, "＋ " + nm(id)).then(riapri) }),
  mtAlHome: el => { const v = +el.dataset.v; salvaMeteo(m => { m.allerte = { ...(m.allerte || {}), home: v }; }, v ? "🔔 " + t("Avvisi da ", "Alerts from ") + LIV()[v][0].toLowerCase() : t("Allerte meteo non più negli Avvisi", "Weather warnings no longer in Alerts")); },
  mtRadCam: () => scegli({ titolo: "📷 " + t("Telecamera radar", "Radar camera"), sotto: t("Una telecamera di Home Assistant con l'immagine del radar.", "A Home Assistant camera with the radar image."), filtro: id => id.startsWith("camera."),
    auto: radarAuto() || undefined, attuale: C().radar?.cam || "", nessuno: true,
    onPick: id => salvaMeteo(m => { m.radar = { ...(m.radar || {}) }; if (id) m.radar.cam = id; else delete m.radar.cam; }, "📷 " + (id && id !== "none" ? nm(id) : id === "none" ? t("Nessuna telecamera", "No camera") : t("Automatica", "Automatic"))).then(riapri) }),
  mtRadSalva: () => {
    const u = (document.getElementById("mt1ru")?.value || "").trim(), mi = Math.round(+(document.getElementById("mt1rm")?.value || 5));
    if (u && !/^(https?:\/\/|\/)/i.test(indirizzoLocale(u))) return toast(t("L'indirizzo deve iniziare con https:// o /local/", "The address must start with https:// or /local/"), true);
    if (!(mi >= 1 && mi <= 120)) return toast(t("Minuti: da 1 a 120", "Minutes: 1 to 120"), true);
    salvaMeteo(m => { m.radar = { ...(m.radar || {}), min: mi }; if (u) m.radar.url = indirizzoLocale(u); else delete m.radar.url; }, "🛰️ " + t("Radar salvato", "Radar saved"));
  },
  mtRadVia: () => salvaMeteo(m => { m.radar = { ...(m.radar || {}) }; delete m.radar.url; }, t("Indirizzo tolto", "Address removed")),
});

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Il tempo di casa con le previsioni ora per ora e per 10 giorni, le allerte, il radar e la tua stazione meteo.", "Your home's weather with hourly and 10-day forecasts, warnings, radar and your own weather station."),
  serve: t("Un servizio meteo in Home Assistant, per esempio Meteorologisk institutt (Met.no), che è gratuito.", "A weather service in Home Assistant, for example the free Meteorologisk institutt (Met.no)."),
  integ: ["met"],
  passi: [t("Met.no usa la posizione di casa di Home Assistant: non serve altro.", "Met.no uses Home Assistant's home location: nothing else needed.")],
  anteprima: [["⛅", t("Poco nuvoloso", "Partly cloudy"), t("umidità 64% · vento 9 km/h", "humidity 64% · wind 9 km/h"), "18°"]] };
page("meteo", { richiede: RICHIEDE, title: t("Meteo", "Weather"), short: t("Meteo", "Weather"), icon: "🌦️", order: 16.5, editable: true,
  show: () => !!meteoPagina() || haStazione() || haAstro(),
  badge: () => { try { return allerte().some(a => a.lv >= 3) || (fuCfg().avviso && fulmineVicino()); } catch { return false; } },
  render: pagina });
