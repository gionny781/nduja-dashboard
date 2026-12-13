/* ⛽ Carburante (0.8.13): i prezzi dei distributori vicino a casa, dall'integrazione Fuel Prices Italy (nuggetz/ha-fuel-prices-ita,
   dominio fuel_prices_italy: dati aperti del MIMIT, aggiornati ogni mattina alle 8, nessuna chiave). 'Nduja non installa niente:
   se l'integrazione c'è la riconosce, se non c'è la pagina e la scheda non compaiono (la trovi in «✨ Cosa puoi aggiungere»).
   Riconoscimento: piattaforma «fuel_prices_italy» nel registro e chiave di traduzione «<carburante>_<self|servito>_<min|avg|max|top|avg_7d|trend_7d>»,
   che resta uguale anche se l'utente rinomina le entità (senza chiave, dall'entity_id). Ogni voce dell'integrazione (casa, lavoro…)
   è un dispositivo a sé: un gruppo, col titolo della voce.
   - Home: scheda «⛽ Carburante» col carburante scelto (prezzo più basso, distributore, distanza, media in zona, tendenza) e una riga
     per ogni altro carburante acceso. ⚙️ della scheda: zona e carburante.
   - Pagina: per ogni carburante minimo, medio e massimo (self e servito), tendenza e media di 7 giorni; i 5 distributori più economici
     (tocco = navigazione), una mappa disegnata dalla plancia (niente mappe da internet), l'andamento di 30 giorni e il costo del pieno.
   - Avvisi (facoltativi, ⚙️ della pagina): «avvisami quando scende sotto … €» → riga negli Avvisi della Home e, se scelto, l'automazione
     «'Nduja · Carburante» sul telefono (una volta per ogni calo sotto la soglia), che si riscrive da sola quando cambiano le soglie.
   - Riassunto della casa: argomento «⛽ Carburante» (spento di base), solo quando la tendenza esce dalla soglia scelta qui.
   LAYOUT.carburante = { home: "dispositivo|carburante|modo", soglia (± % della tendenza, 2), avvisi: { "dispositivo|carburante|modo": € },
     notif: { servizi, firma }, tolti: [dispositivi delle zone nascoste] }
   Scelte del dispositivo: cbZona, cbCarb, cbModo (cosa è aperto nella pagina), cbLitri_<carburante> (il serbatoio). */
import { S, REG, DEVICES, ACT, CHG, LAYOUT, HOME_EXTRA, VISTE, IT, t, LOC, esc, fnum, val, attr, unit, card, page, render, isAdmin,
  openSheet, closeSheet, toast, cached, ws, api, sGet, sSet, km, hhmm, VERS, linkHacs, linkIntegrazione, myHA, linkBtn, etichettaNduja } from "../core.js";
import { cambia } from "../edit.js";
import { statistiche } from "../grafici.js";

/* ================= riconoscimento ================= */
const PIATT = "fuel_prices_italy";
const ORD = ["gasoline", "diesel", "lpg", "methane", "hvo", "blue_diesel"];
const NOMI = () => ({ gasoline: t("Benzina", "Petrol"), diesel: t("Gasolio", "Diesel"), lpg: t("GPL", "LPG"), methane: t("Metano", "CNG"), hvo: "HVO", blue_diesel: "Blue Diesel" });
const nomeCarb = c => NOMI()[c] || String(c).replace(/_/g, " ");
const nomeModo = m => m === "servito" ? t("servito", "full service") : "self";
/* chiave dell'integrazione → ruolo */
const RUOLO = { min: "min", avg: "avg", max: "max", top: "top", avg_7d: "avg7", trend_7d: "trend" };
const TK = /^([a-z0-9_]+?)_(self|servito)_(avg_7d|trend_7d|min|avg|max|top)$/;
/* senza chiave di traduzione: l'entity_id come lo scrive l'integrazione (README: sensor.fuel_prices_italy_{fuel}_{self_service|full_service}_{stat}) */
const EID = /^sensor\.(?:fuel_prices_italy_)?([a-z_]+?)_(self_service|full_service)_(min|avg|max|cheapest_5|7_day_average|7_day_trend)(?:_\d+)?$/;
const EID_R = { min: "min", avg: "avg", max: "max", cheapest_5: "top", "7_day_average": "avg7", "7_day_trend": "trend" };
function riconosci(id) {
  if (!id.startsWith("sensor.") || REG[id]?.platform !== PIATT) return null;
  let m = REG[id].tk ? TK.exec(REG[id].tk) : null;
  if (m) return { carb: m[1], modo: m[2], r: RUOLO[m[3]] };
  m = EID.exec(id);
  return m ? { carb: m[1], modo: m[2] === "full_service" ? "servito" : "self", r: EID_R[m[3]] } : null;
}

/* titoli delle voci dell'integrazione («Prezzi carburante (5 km)», «Prezzi carburante - Via Roma 1, Milano», o come le ha chiamate l'utente) */
const voci_ = () => cached("cb:voci", 10 * 6e4, () => ws({ type: "config_entries/get", domain: PIATT }).then(L => Array.isArray(L) ? L : []).catch(() => [])) || [];
/** un gruppo per voce dell'integrazione: { k (dispositivo), titolo, casa (è la posizione di casa), V: { "carburante|modo": voce } } */
let memo = { k: "", G: [] };
export function gruppi() {
  const E = voci_(), k = VERS.gen + "|" + E.map(e => e.entry_id + e.title).join(",");
  if (memo.k === k) return memo.G;
  const per = {};
  for (const id of Object.keys(S)) {
    const x = riconosci(id); if (!x) continue;
    const dev = REG[id].device || "_", g = per[dev] || (per[dev] = { k: dev, V: {} });
    const vk = x.carb + "|" + x.modo, v = g.V[vk] || (g.V[vk] = { key: dev + "|" + vk, g, carb: x.carb, modo: x.modo, ids: {} });
    v.ids[x.r] = id;
  }
  const G = Object.values(per).filter(g => Object.values(g.V).some(v => v.ids.min || v.ids.top));
  for (const g of G) {
    const e = E.find(e => (DEVICES[g.k]?.entries || []).includes(e.entry_id)) || (G.length === 1 && E.length === 1 ? E[0] : null);
    const tit = String(e?.title || DEVICES[g.k]?.name || "").trim(), m1 = /^prezzi carburante\s*\(([^)]*)\)$/i.exec(tit), m2 = /^prezzi carburante\s*[-–]\s*(.+)$/i.exec(tit);
    g.casa = !!m1 || !tit || /^fuel prices italy$/i.test(tit);
    g.titolo = m2 ? bello(m2[1]) : g.casa ? t("Vicino a casa", "Near home") : tit;
  }
  G.sort((a, b) => (b.casa - a.casa) || a.titolo.localeCompare(b.titolo, LOC));
  memo = { k, G };
  return G;
}
const C = () => LAYOUT.carburante || {};
/** le zone da mostrare (senza quelle nascoste in ⚙️) */
export const zone = () => gruppi().filter(g => !(C().tolti || []).includes(g.k));
/** le voci (carburante + modo) di un gruppo con un prezzo, in ordine: benzina, gasolio, GPL, metano…; self prima del servito */
const voci = g => Object.values(g.V).filter(v => v.ids.min || v.ids.top)
  .sort((a, b) => ((ORD.indexOf(a.carb) + 1 || 99) - (ORD.indexOf(b.carb) + 1 || 99)) || a.carb.localeCompare(b.carb) || (a.modo === "self" ? -1 : 1));
/** una voce per carburante (quella self, se c'è) */
const perCarburante = g => { const out = []; for (const v of voci(g)) if (!out.some(x => x.carb === v.carb)) out.push(v); return out; };
const voceDa = key => { const [dev, carb, modo] = String(key || "").split("|"); return gruppi().find(g => g.k === dev)?.V[carb + "|" + modo] || null; };
/** il carburante della scheda nella Home (e del riassunto): quello scelto in ⚙️, altrimenti il primo acceso della prima zona */
export function principale() {
  const Z = zone(); if (!Z.length) return null;
  const v = voceDa(C().home); if (v && Z.includes(v.g) && (v.ids.min || v.ids.top)) return v;
  return voci(Z[0])[0] || null;
}

/* ================= valori ================= */
const prezzo = v => val(v.ids.min) ?? val(v.ids.top);
const media = v => val(v.ids.avg);
const pr = (x, d = 3) => x == null ? "—" : fnum(x, d);
/** «€/L» o «€/kg» (il metano si vende al chilo) */
const um = v => String(unit(v.ids.min) || unit(v.ids.top) || unit(v.ids.avg) || "EUR/L").replace(/^EUR/i, "€");
const alKg = v => /kg/i.test(um(v));
const nomeVoce = (v, conModo = true) => nomeCarb(v.carb) + (conModo ? " " + nomeModo(v.modo) : "");
const ATT = (v, k) => { for (const r of ["top", "min", "avg", "max"]) { const x = attr(v.ids[r], k); if (x != null) return x; } return null; };
/** data del MIMIT («07/12/2026 07:58:00») */
function dataMimit(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(s ?? "").trim());
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
  if (!s) return null; const d = new Date(s); return isNaN(d) ? null : d;
}
/* 0.8.30.3 (#46): la data più RECENTE tra quelle che si conoscono (last_updated dei sensori e prezzi dei singoli distributori), non la prima trovata:
   il last_updated di un sensore può essere l'ultima comunicazione del solo distributore più economico, che non cambia prezzo anche per settimane */
const AGG_IDS = v => ["top", "min", "avg", "max"].map(r => v.ids[r]).filter(Boolean);
function aggiornato(v) {
  let n = 0;
  for (const id of AGG_IDS(v)) { const d = dataMimit(attr(id, "last_updated")); if (d && d.getTime() > n) n = d.getTime(); }
  for (const s of stazioni(v)) if (s.agg && s.agg.getTime() > n) n = s.agg.getTime();
  return n ? new Date(n) : null;
}
/** «oggi 07:58», «ieri 19:10», «5 dic 08:00» */
function quando(d) {
  if (!d) return "";
  const g = x => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y.getTime(); }, n = Math.round((g(Date.now()) - g(d)) / 864e5);
  return (n === 0 ? t("oggi", "today") : n === 1 ? t("ieri", "yesterday") : d.toLocaleDateString(LOC, { day: "numeric", month: "short" })) + " " + hhmm(d);
}
/** ultimo aggiornamento dei DATI (0.8.31.3, #46): il prezzo comunicato più recente oppure l'ultima volta che un valore dei sensori (minimo, media,
    massimo, elenco) è cambiato in Home Assistant, se è dopo. È la data in fondo alla pagina e quella che decide «prezzi vecchi» */
function datiAggiornati(v) {
  let n = aggiornato(v)?.getTime() || 0;
  for (const id of AGG_IDS(v)) { const c = new Date(S[id]?.last_changed || 0).getTime(); if (c > n) n = c; }
  return n ? new Date(n) : null;
}
/* «prezzi vecchi» solo se TUTTO è fermo da più di 3 giorni: nessun prezzo comunicato di recente e nessun valore dei sensori cambiato in Home Assistant
   (la media di zona cambia quasi ogni giorno quando i dati arrivano) */
const vecchi = v => { const d = datiAggiornati(v); return !!d && d.getTime() <= Date.now() - 3 * 864e5; };

/* nomi e indirizzi del MIMIT sono in maiuscolo («ROSSI CARBURANTI SRL», «VIA ROMA 12, MILANO (MI)»): li rendo leggibili */
const PICCOLE = new Set(["di", "del", "della", "dei", "delle", "dello", "degli", "da", "dal", "dalla", "e", "a", "al", "alla", "in", "per", "con", "su", "de", "lo", "la", "le", "il", "gli"]);
const MAIUSC = new Set(["srl", "srls", "snc", "sas", "spa", "sapa", "ss", "sp", "sr", "sc", "ip", "api", "eni", "q8", "ag", "esso", "s.r.l.", "s.n.c.", "s.a.s.", "s.p.a.", "s.s.", "s.p.", "s.r."]);
export function bello(s) {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  if (!s || /[a-zà-ÿ]/.test(s)) return s;
  let i = 0;
  return s.toLowerCase().replace(/[a-zà-ÿ0-9.'’]+/g, w => {
    const primo = i++ === 0;
    if (MAIUSC.has(w) || /\d/.test(w)) return w.toUpperCase();
    if (!primo && PICCOLE.has(w)) return w;
    return w.replace(/(^|['’.])([a-zà-ÿ])/g, (m, a, c) => a + c.toUpperCase());
  }).replace(/\(([a-z]{2})\)/gi, (m, p) => "(" + p.toUpperCase() + ")");
}
/** i distributori più economici: { nome, marchio, indirizzo, prezzo, km, lat, lon, agg } (senza classifica: il più economico dal sensore del minimo) */
function stazioni(v) {
  const L = attr(v.ids.top, "stations");
  if (Array.isArray(L) && L.length) return L.filter(s => s && s.price != null && !isNaN(+s.price)).map(s => {
    const marchio = bello(s.brand || ""), n = String(s.name || "").trim();
    /* «GESTORE (MARCHIO)»: il marchio lo mostro a parte */
    const nome = bello(marchio && n.toLowerCase().endsWith("(" + String(s.brand).toLowerCase() + ")") ? n.slice(0, -String(s.brand).length - 2).trim() : n) || marchio;
    return { nome, marchio, indirizzo: bello(s.address || ""), prezzo: +s.price, km: s.distance_km != null && !isNaN(+s.distance_km) ? +s.distance_km : null,
      lat: s.latitude != null ? +s.latitude : null, lon: s.longitude != null ? +s.longitude : null, agg: dataMimit(s.last_updated || s.updated || s.date || s.dt_comu) };
  });
  const n = attr(v.ids.min, "cheapest_station"), p = val(v.ids.min);
  if (!n || p == null) return [];
  const m = /^(.*)\(([^)]+)\)\s*$/.exec(n);
  return [{ nome: bello(m ? m[1].trim() : n), marchio: bello(m ? m[2] : ""), indirizzo: bello(attr(v.ids.min, "cheapest_station_address") || ""), prezzo: p,
    km: attr(v.ids.min, "cheapest_station_distance_km") ?? null, lat: null, lon: null, agg: null }];
}
const kmTx = x => x == null || isNaN(+x) ? "" : +x < 1 ? Math.round(+x * 1000 / 10) * 10 + " m" : fnum(+x, 1) + " km";
/** marchio in una pastiglia: sigla e colore inventati dal nome (niente loghi) */
function pastiglia(m) {
  const s = String(m || "").trim(); if (!s || /pompe bianche/i.test(s)) return `<span class="cb1b pb" aria-hidden="true">⛽</span>`;
  const w = s.split(/[\s-]+/).filter(Boolean), sig = s.length <= 4 ? s.toUpperCase() : w.length > 1 ? w.slice(0, 3).map(x => x[0]).join("").toUpperCase() : s.slice(0, 3).toUpperCase();
  let h = 0; for (const c of s.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="cb1b" style="--h:${h}" aria-hidden="true">${esc(sig)}</span>`;
}
/** navigazione verso un distributore: Mappe su iPhone e iPad, Google Maps altrove */
const ios = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const strada = s => s.lat != null && s.lon != null ? (ios() ? `maps://?daddr=${s.lat},${s.lon}` : `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`)
  : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([s.nome, s.indirizzo].filter(Boolean).join(", "))}`;

/* ---------- tendenza: oggi rispetto alla media dei giorni raccolti ---------- */
/** oltre quanti punti percentuali la tendenza si segnala (frecce colorate, riassunto): 2, o quella scelta in ⚙️ */
export const sogliaTrend = () => { const v = +C().soglia; return v >= .5 && v <= 10 ? v : 2; };
function tendenza(v) {
  const tr = val(v.ids.trend), giorni = attr(v.ids.trend, "days_collected") ?? attr(v.ids.avg7, "days_collected");
  if (tr == null) return { k: "nd", giorni };
  const s = sogliaTrend();
  return { k: tr <= -s ? "giu" : tr >= s ? "su" : "pari", tr, giorni };
}
function trendTx(T, corto = false) {
  const p = T.tr != null ? fnum(Math.abs(T.tr), 1) + "%" : "";
  if (T.k === "giu") return corto ? "↓ " + p : "↓ " + t("più basso del solito del ", "lower than usual by ") + p;
  if (T.k === "su") return corto ? "↑ " + p : "↑ " + t("più alto del solito del ", "higher than usual by ") + p;
  if (T.k === "pari") return corto ? "≈ " + (T.tr > 0 ? "+" : T.tr < 0 ? "−" : "") + p : "≈ " + t("come al solito", "as usual") + ` (${T.tr > 0 ? "+" : T.tr < 0 ? "−" : ""}${p})`;
  return corto ? "" : t("tendenza tra qualche giorno", "trend in a few days");
}
const trendTag = (T, corto) => T.k === "nd" && corto ? "" : `<span class="cb1t ${T.k}">${esc(trendTx(T, corto))}</span>`;

/* ================= 🏠 scheda della Home ================= */
function homeCard() {
  const v = principale(); if (!v) return "";
  const p = prezzo(v), s0 = stazioni(v)[0], T = tendenza(v), m = media(v), Z = zone();
  const altre = perCarburante(v.g).filter(x => x.carb !== v.carb);
  const riga = x => { const s = stazioni(x)[0], Tx = tendenza(x);
    return `<button class="cb1hr" data-act="go" data-id="carburante"><span class="tx"><b>${esc(nomeVoce(x))}</b><small>${s ? esc([s.marchio || s.nome, kmTx(s.km)].filter(Boolean).join(" · ")) : t("nessun distributore in zona", "no station in range")}</small></span>
      ${trendTag(Tx, true)}<span class="cb1hp">${pr(prezzo(x))}<small>${esc(um(x))}</small></span></button>`; };
  return card("⛽ " + t("Carburante", "Fuel"), `<button class="cb1h" data-act="go" data-id="carburante">
      <span class="cb1hi" aria-hidden="true">${pompa(T.k)}</span>
      <span class="tx"><small>${esc(nomeVoce(v))}${Z.length > 1 ? " · " + esc(v.g.titolo) : ""}</small>
        <b class="cb1hpp">${pr(p)}<small>${esc(um(v))}</small></b>
        <span>${s0 ? esc([s0.marchio && s0.marchio !== s0.nome ? s0.marchio : "", s0.nome, kmTx(s0.km)].filter(Boolean).join(" · ")) : p == null ? t("nessun prezzo in zona per adesso", "no price in range right now") : ""}</span>
        <span class="cb1hm">${m != null ? t("media in zona ", "area average ") + `<b>${pr(m)}</b>` : ""}${trendTag(T, false)}</span></span><span class="st">›</span></button>
    ${altre.length ? `<div class="cb1hl">${altre.map(riga).join("")}</div>` : ""}`, { link: [t("Prezzi", "Prices"), "carburante"] });
}
/* il disegno della scheda: un distributore di carburante tutto nostro (SVG), con la goccia che dice la tendenza */
const pompa = k => `<svg viewBox="0 0 48 48" class="cb1ps ${k}"><rect x="9" y="8" width="20" height="32" rx="4" class="cp"/><rect x="13" y="12" width="12" height="9" rx="2" class="cs"/>
  <rect x="6" y="38" width="26" height="4" rx="2" class="cb"/><path d="M29 16h4a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0 5 0V17l-4-5" class="ct"/>
  <path d="M19 25.5c0 0-3.2 3.6-3.2 5.6a3.2 3.2 0 0 0 6.4 0c0-2-3.2-5.6-3.2-5.6z" class="cg"/></svg>`;
HOME_EXTRA.carburante = { title: () => t("Carburante", "Fuel"), render: homeCard, show: () => !!principale(), cfg: "cbHomeCfg" };

/* ⚙️ della scheda nella Home (✏️ Modifica): zona e carburante, per tutta la casa */
function cfgHome() {
  const Z = zone(), v = principale();
  return `<div class="sh-head"><div><h3>⚙️ ${t("Scheda «Carburante»", "«Fuel» card")}</h3><div class="small muted">${t("Quale prezzo mostrare in grande. Vale per tutta la casa.", "Which price to show big. It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${Z.map(g => `${Z.length > 1 ? `<div class="fl1">📍 ${esc(g.titolo)}</div>` : ""}<div class="stack">${voci(g).map(x => `<button class="li ${x === v ? "sel1" : ""}" data-act="cbHomeSet" data-k="${esc(x.key)}" aria-pressed="${x === v}">
      <span class="ic">⛽</span><div class="tx"><b>${esc(nomeVoce(x))}</b><span>${t("adesso", "now")} ${pr(prezzo(x))} ${esc(um(x))}</span></div>${x === v ? `<span class="st">✓</span>` : ""}</button>`).join("")}</div>`).join("")}
    <p class="small muted" style="margin-top:10px;line-height:1.45">${t("Gli altri carburanti accesi della stessa zona compaiono sotto, una riga ciascuno. Benzina e gasolio self sono accesi di base; GPL, metano e servito si accendono in Home Assistant, nelle entità di Fuel Prices Italy.", "The other fuels turned on for the same area appear below, one row each. Petrol and diesel self-service are on by default; LPG, CNG and full service are turned on in Home Assistant, in Fuel Prices Italy's entities.")}</p>`;
}

/* ================= pagina ================= */
const zonaPagina = Z => Z.find(g => g.k === sGet("cbZona")) || Z.find(g => g === principale()?.g) || Z[0];
function pagina() {
  const Z = zone();
  if (!Z.length) return `<div class="g g3">${card("⛽ " + t("Carburante", "Fuel"), `<p class="small muted">${t("Hai nascosto tutte le zone di Fuel Prices Italy.", "You've hidden all Fuel Prices Italy areas.")}</p>
    ${isAdmin() ? `<button class="btn" data-act="cbCfg" style="margin-top:10px">⚙️ ${t("Rimettile", "Show them again")}</button>` : ""}`, { cls: "span3" })}</div>`;
  const g = zonaPagina(Z), F = perCarburante(g), carb = F.find(x => x.carb === sGet("cbCarb"))?.carb || (principale()?.g === g ? principale().carb : F[0]?.carb);
  const modi = voci(g).filter(x => x.carb === carb), v = modi.find(x => x.modo === sGet("cbModo")) || modi[0];
  const testa = `<div class="cb1top span3">${Z.length > 1 ? `<div class="seg cb1z" role="tablist">${Z.map(x => `<button class="${x === g ? "act" : ""}" data-act="cbZona" data-k="${esc(x.k)}" role="tab" aria-selected="${x === g}">📍 ${esc(x.titolo)}</button>`).join("")}</div>` : `<span class="small muted">📍 ${esc(g.titolo)}${raggio(g) ? " · " + t("entro ", "within ") + fnum(raggio(g), 0) + " km" : ""}</span>`}
    <span class="grow"></span>${isAdmin() ? `<button class="btn sm" data-act="cbCfg">⚙️ ${t("Avvisi e scelte", "Alerts and options")}</button>` : ""}</div>`;
  const tessere = F.map(x => tessera(g, x.carb, x.carb === carb)).join("");
  return `<div class="g g3 cb1pg">${testa}${tessere}${v ? classifica(v, modi) + mappaCard(v) + pieno(v) + andamento(v) : ""}
    <p class="small muted cb1src span3">${t("Dati aperti del MIMIT (Ministero delle Imprese e del Made in Italy, licenza IODL 2.0) attraverso Fuel Prices Italy: i distributori comunicano i prezzi, l'elenco si aggiorna ogni mattina alle 8.", "Open data from MIMIT (Italian Ministry of Enterprises, IODL 2.0 licence) through Fuel Prices Italy: stations report their prices, the list is refreshed every morning at 8.")}
      ${v && datiAggiornati(v) ? " " + t("Dati aggiornati: ", "Data updated: ") + esc(quando(datiAggiornati(v))) + "." : ""}</p></div>`;
}
const raggio = g => { for (const v of voci(g)) { const r = ATT(v, "radius_km"); if (r != null && !isNaN(+r)) return +r; } return null; };
/** la tessera di un carburante: self in grande, servito sotto (se acceso) */
function tessera(g, carb, sel) {
  const L = voci(g).filter(x => x.carb === carb), v = L[0], sv = L.find(x => x.modo === "servito" && x !== v), T = tendenza(v);
  const p = prezzo(v), m = media(v), mx = val(v.ids.max), m7 = val(v.ids.avg7), n = ATT(v, "stations_count"), r = raggio(g);
  return `<button class="card cb1f ${sel ? "on" : ""} ${T.k}" data-act="cbCarb" data-k="${esc(carb)}" aria-pressed="${sel}">
    <div class="cb1fh"><b>${esc(nomeCarb(carb))}</b><span class="tag info">${esc(nomeModo(v.modo))}</span><span class="grow"></span>${trendTag(T, true)}</div>
    <div class="cb1fp">${pr(p)}<small>${esc(um(v))}</small></div>
    <div class="cb1fl">${t("il più basso in zona", "lowest in the area")}</div>
    <div class="cb1fr"><span>${t("media", "average")} <b>${pr(m)}</b></span>${mx != null ? `<span>${t("massimo", "highest")} <b>${pr(mx)}</b></span>` : ""}</div>
    <div class="cb1fn">${T.k === "nd" ? esc(T.giorni != null && T.giorni < 2 ? t("Tendenza: servono almeno 2 giorni di prezzi (ora ", "Trend: needs at least 2 days of prices (now ") + T.giorni + ")" : trendTx(T)) : esc(trendTx(T))}${m7 != null ? ` · ${T.giorni && T.giorni < 7 ? t(`media ${T.giorni} giorni`, `${T.giorni}-day average`) : t("media 7 giorni", "7-day average")} ${pr(m7)}` : ""}</div>
    ${n != null ? `<div class="cb1fn">${n} ${t(+n === 1 ? "distributore" : "distributori", +n === 1 ? "station" : "stations")}${r ? " " + t("entro ", "within ") + fnum(r, 0) + " km" : ""}</div>` : ""}
    ${sv ? `<div class="cb1fs"><b>${t("Servito", "Full service")}</b> ${t("min", "min")} ${pr(prezzo(sv))} · ${t("media", "avg")} ${pr(media(sv))}${val(sv.ids.max) != null ? ` · ${t("max", "max")} ${pr(val(sv.ids.max))}` : ""}</div>` : ""}
    ${vecchi(v) ? `<div class="cb1fn"><span class="tag warn">${t("prezzi vecchi", "old prices")}</span> ${esc(quando(datiAggiornati(v)))}</div>` : ""}
  </button>`;
}
/** 🏆 i 5 più economici */
function classifica(v, modi) {
  const L = stazioni(v), m = media(v), best = L[0]?.prezzo;
  const seg = modi.length > 1 ? `<div class="seg cb1m">${modi.map(x => `<button class="${x === v ? "act" : ""}" data-act="cbModo" data-k="${x.modo}">${esc(nomeModo(x.modo))}</button>`).join("")}</div>` : "";
  const riga = (s, i) => `<a class="cb1r ${i === 0 ? "top" : ""}" href="${esc(strada(s))}" target="_blank" rel="noopener" title="${esc(t("Portami qui", "Take me there"))}">
      <span class="cb1n">${i + 1}</span>${pastiglia(s.marchio)}
      <span class="tx"><b>${esc(s.nome || s.marchio || t("Distributore", "Station"))}</b><small>${esc([s.marchio && s.marchio !== s.nome ? s.marchio : "", s.indirizzo].filter(Boolean).join(" · "))}</small>
        ${i === 0 && m != null && m > s.prezzo ? `<em>${t("Il più economico", "The cheapest")} · ${pr(m - s.prezzo)} € ${t("sotto la media", "below average")}</em>` : i > 0 && best != null ? `<em class="dif">+${pr(s.prezzo - best)} €</em>` : ""}
        ${s.agg ? `<small>${t("prezzo del ", "price from ")}${esc(quando(s.agg))}</small>` : ""}</span>
      <span class="cb1rp"><b>${pr(s.prezzo)}</b><small>${esc(kmTx(s.km))}</small></span><span class="cb1go" aria-hidden="true">↗</span></a>`;
  return card(`🏆 ${t("I più economici", "The cheapest")} <span class="muted">${esc(nomeVoce(v))}</span>`, `${seg}
    ${L.length ? `<div class="cb1rl">${L.map(riga).join("")}</div>
      <p class="small muted" style="margin-top:8px">↗ ${t("Tocca un distributore per la strada", "Tap a station for directions")} (${ios() ? t("Mappe", "Maps") : "Google Maps"}).</p>`
    : `<div class="empty">${prezzo(v) == null ? t("Nessun distributore con questo carburante entro il raggio scelto in Fuel Prices Italy.", "No station with this fuel within the radius set in Fuel Prices Italy.") : t("L'elenco dei distributori arriva col sensore «più economiche» dell'integrazione: accendilo in Home Assistant.", "The station list comes with the integration's «cheapest» sensor: turn it on in Home Assistant.")}</div>`}`, { cls: "span2 cb1cl" });
}

/* ---------- 🗺️ mappa disegnata: la casa (o il centro della ricerca) e i distributori, con i cerchi della distanza ---------- */
/** il centro della ricerca dalle distanze dei distributori (la voce «Lavoro» non è casa): minimi quadrati, in km */
function centroStimato(P) {
  const D = P.filter(p => p.s.km != null); if (D.length < 3) return null;
  let x = D.reduce((a, p) => a + p.xy[0], 0) / D.length, y = D.reduce((a, p) => a + p.xy[1], 0) / D.length;
  for (let i = 0; i < 400; i++) {
    let gx = 0, gy = 0;
    for (const p of D) { const dx = x - p.xy[0], dy = y - p.xy[1], r = Math.hypot(dx, dy) || 1e-6, e = r - p.s.km; gx += e * dx / r; gy += e * dy / r; }
    x -= .5 * gx / D.length; y -= .5 * gy / D.length;
  }
  const err = D.reduce((a, p) => a + Math.abs(Math.hypot(x - p.xy[0], y - p.xy[1]) - p.s.km), 0) / D.length;
  return err < .25 ? [x, y] : null;
}
function mappa(v) {
  const L = stazioni(v).map((s, i) => ({ s, i })).filter(p => p.s.lat != null && p.s.lon != null && !isNaN(p.s.lat) && !isNaN(p.s.lon));
  if (!L.length) return "";
  const la0 = L.reduce((a, p) => a + p.s.lat, 0) / L.length, lo0 = L.reduce((a, p) => a + p.s.lon, 0) / L.length, cosL = Math.cos(la0 * Math.PI / 180);
  const XY = (la, lo) => [(lo - lo0) * 111.32 * cosL, (la - la0) * 110.57];
  for (const p of L) p.xy = XY(p.s.lat, p.s.lon);
  /* casa: zone.home, se le distanze dell'integrazione tornano (la voce di casa); altrimenti il centro ricavato dalle distanze */
  const hl = +attr("zone.home", "latitude"), ho = +attr("zone.home", "longitude");
  const conCasa = !isNaN(hl) && !isNaN(ho) && attr("zone.home", "latitude") != null && L.every(p => p.s.km == null || Math.abs(km(hl, ho, p.s.lat, p.s.lon) - p.s.km) <= Math.max(.25, p.s.km * .06));
  const c = conCasa ? XY(hl, ho) : centroStimato(L) || [0, 0], segno = conCasa ? "casa" : c[0] || c[1] ? "centro" : "";
  const R = Math.max(.4, ...L.map(p => Math.hypot(p.xy[0] - c[0], p.xy[1] - c[1]))) * 1.18, k = 100 / R;
  const X = p => ((p[0] - c[0]) * k).toFixed(1), Y = p => (-(p[1] - c[1]) * k).toFixed(1);
  const passo = [.25, .5, 1, 2, 3, 5, 10, 20, 50].find(x => R / x <= 4) || 50;
  const cerchi = []; for (let r = passo; r < R * 1.05; r += passo) cerchi.push(r);
  /* le distanze dei cerchi non le scrivo sui cerchi (finirebbero sotto i distributori): le dice la riga sotto la mappa */
  const anelli = cerchi.map(r => `<circle r="${(r * k).toFixed(1)}" class="cma"/>`).join("");
  mappa.passo = passo;
  /* l'etichetta sotto la casa solo se non finisce sotto un distributore */
  const libera = !L.some(p => Math.hypot(+X(p.xy), +Y(p.xy) - 20) < 24), et = s => libera ? `<text y="22" class="cml">${esc(s)}</text>` : "";
  const centro = segno === "casa" ? `<g class="cmc"><title>${esc(t("Casa", "Home"))}</title><path d="M-9 2 0-7 9 2V9H-9Z"/><path d="M-3 9V4h6v5" class="cmd"/></g>${et(t("Casa", "Home"))}`
    : segno === "centro" ? `<g class="cmc"><title>${esc(v.g.titolo)}</title><circle r="5"/><circle r="10" class="cmr"/></g>${et(v.g.titolo)}` : "";
  const pin = p => `<a href="${esc(strada(p.s))}" target="_blank" rel="noopener"><title>${esc(`${p.i + 1}. ${p.s.nome} · ${pr(p.s.prezzo)} ${um(v)} · ${kmTx(p.s.km)}`)}</title>
    <g class="cmp ${p.i === 0 ? "top" : ""}" transform="translate(${X(p.xy)} ${Y(p.xy)})"><circle r="${p.i === 0 ? 12 : 10}"/><text y="4">${p.i + 1}</text></g></a>`;
  return `<svg viewBox="-112 -112 224 224" class="cb1map" role="img" aria-label="${esc(t("Mappa dei distributori", "Station map"))}">${anelli}
    <g class="cmn"><path d="M96-104 100-94 96-96 92-94Z"/><text x="96" y="-80">N</text></g>${centro}${[...L].reverse().map(pin).join("")}</svg>`;
}
function mappaCard(v) {
  if (!stazioni(v).length) return "";   // niente distributori: niente mappa (lo dice già la classifica)
  const m = mappa(v);
  const ps = mappa.passo, dist = ps < 1 ? ps * 1000 + " m" : fnum(ps, ps % 1 ? 1 : 0) + " km";
  return card("🗺️ " + t("Dove sono", "Where they are"), m ? `${m}<p class="small muted" style="margin-top:6px">${t(`Disegnata dalla plancia con le coordinate del MIMIT: un cerchio ogni ${dist} in linea d'aria. Tocca un numero per la strada.`, `Drawn by the dashboard from MIMIT coordinates: one circle every ${dist} as the crow flies. Tap a number for directions.`)}</p>`
    : `<div class="empty">${t("Mancano le coordinate dei distributori.", "Station coordinates are missing.")}</div>`, { cls: "cb1mc" });
}

/* ---------- 📈 andamento di 30 giorni: il minimo e la media in zona, dalle statistiche di Home Assistant ---------- */
const COL_MIN = "#30d158", COL_MED = "#64d2ff";
function puntiStoria(v) {
  const H = attr(v.ids.avg7, "history");
  if (!Array.isArray(H)) return null;
  const P = H.map(h => { const d = new Date(h.date + "T12:00:00"); return { x: d.getTime(), min: +h.min, avg: +h.avg }; }).filter(p => !isNaN(p.x));
  return { min: P.filter(p => !isNaN(p.min)).map(p => ({ x: p.x, y: p.min })), med: P.filter(p => !isNaN(p.avg)).map(p => ({ x: p.x, y: p.avg })) };
}
function datiAndamento(v) {
  const ids = [v.ids.min, v.ids.avg].filter(id => id && S[id]?.attributes?.state_class === "measurement");
  let A = { min: [], med: [] }, carico = false;
  if (ids.length) {
    const d = new Date(Date.now() - 30 * 864e5); d.setHours(0, 0, 0, 0);
    const r = statistiche(ids, d, "day", ["mean", "min"]);
    if (r === undefined) carico = true;
    else {
      A.min = (r[v.ids.min] || []).map(p => ({ x: +new Date(p.start), y: p.min ?? p.mean })).filter(p => p.y != null);
      A.med = (r[v.ids.avg] || []).map(p => ({ x: +new Date(p.start), y: p.mean })).filter(p => p.y != null);
    }
  }
  /* statistiche troppo corte (integrazione appena installata, recorder senza storia): i giorni che tiene l'integrazione */
  if (!carico && A.min.length < 2 && A.med.length < 2) { const H = puntiStoria(v); if (H && (H.min.length >= 2 || H.med.length >= 2)) A = { ...H, breve: true }; }
  return { ...A, carico };
}
function linee(serie, u) {
  const W = 640, H = 220, PL = 46, PB = 22, PT = 10, P = serie.flatMap(s => s.P);
  const xs = P.map(p => p.x), ys = P.map(p => p.y);
  let [y0, y1] = [Math.min(...ys), Math.max(...ys)]; if (y1 - y0 < .02) { y0 -= .01; y1 += .01; } const pad = (y1 - y0) * .1; y0 -= pad; y1 += pad;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), X = x => PL + (x - x0) / ((x1 - x0) || 1) * (W - PL - 8), Y = y => PT + (1 - (y - y0) / (y1 - y0)) * (H - PT - PB);
  const griglia = [0, .25, .5, .75, 1].map(f => { const v = y0 + (y1 - y0) * f; return `<line x1="${PL}" x2="${W}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="gg1"/><text x="${PL - 6}" y="${(Y(v) + 4).toFixed(1)}" class="gl1" text-anchor="end">${fnum(v, 2)}</text>`; }).join("");
  const giorni = [...new Set(xs)].sort((a, b) => a - b), passo = Math.max(1, Math.ceil(giorni.length / 6));
  const tick = giorni.filter((_, i) => i % passo === 0).map(x => `<text x="${X(x).toFixed(1)}" y="${H - 4}" class="gl1" text-anchor="${x === x1 ? "end" : x === x0 ? "start" : "middle"}">${new Date(x).toLocaleDateString(LOC, { day: "numeric", month: "short" })}</text>`).join("");
  const tratti = serie.map(s => s.P.length ? `<path d="${s.P.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join("")}" fill="none" stroke="${s.c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${X(s.P[s.P.length - 1].x).toFixed(1)}" cy="${Y(s.P[s.P.length - 1].y).toFixed(1)}" r="4" fill="${s.c}"/>` : "").join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="gr1" role="img" aria-label="${esc(serie.map(s => s.n).join(", "))}">${griglia}${tick}${tratti}</svg>
    <div class="grs1">${serie.filter(s => s.P.length).map(s => { const L = s.P.map(p => p.y); return `<span><i style="background:${s.c}"></i>${esc(s.n)} <b>${pr(L[L.length - 1])} ${esc(u)}</b> <small class="muted">(${t("da", "from")} ${pr(Math.min(...L))} ${t("a", "to")} ${pr(Math.max(...L))})</small></span>`; }).join("")}</div>`;
}
function andamento(v) {
  const D = datiAndamento(v), u = um(v);
  const corpo = D.carico ? `<div class="small muted">${t("Carico…", "Loading…")}</div>`
    : D.min.length < 2 && D.med.length < 2 ? `<div class="empty">${t("Il grafico si riempie giorno dopo giorno: l'integrazione registra i prezzi una volta al giorno, e Home Assistant li tiene nelle sue statistiche.", "The chart fills up day by day: the integration records prices once a day, and Home Assistant keeps them in its statistics.")}</div>`
    : linee([{ n: t("il più basso", "lowest"), c: COL_MIN, P: D.min }, { n: t("media in zona", "area average"), c: COL_MED, P: D.med }], u);
  return card(`📈 ${D.breve ? t("Ultimi giorni", "Last days") : t("Ultimi 30 giorni", "Last 30 days")} <span class="muted">${esc(nomeVoce(v))}</span>`, corpo, { cls: "span2" });
}

/* ---------- ⛽ il pieno: quanto costa al più economico e quanto risparmi sulla media in zona (litri scelti per dispositivo) ---------- */
const LITRI_DEF = { methane: 15, lpg: 40 };
const litri = carb => { const v = +String(sGet("cbLitri_" + carb) ?? "").replace(",", "."); return v > 0 && v <= 500 ? v : LITRI_DEF[carb] || 50; };
function pieno(v) {
  const l = litri(v.carb), p = prezzo(v), m = media(v), mx = val(v.ids.max), kg = alKg(v), eur = x => x == null ? "—" : fnum(x, 2) + " €";
  const costo = p != null ? l * p : null, medio = m != null ? l * m : null, caro = mx != null ? l * mx : null;
  return card("⛽ " + t("Il pieno", "A full tank"), `<label class="fld1"><span>${kg ? t("Chili del serbatoio", "Tank size (kg)") : t("Litri del serbatoio", "Tank size (litres)")}</span>
      <input type="number" inputmode="decimal" min="1" max="500" step="1" value="${l}" data-chg="cbLitri" data-k="${esc(v.carb)}" style="width:120px"></label>
    <p class="small muted" style="margin:6px 0 10px;line-height:1.45">${t("Si ricorda su questo dispositivo, per ogni carburante.", "Remembered on this device, for each fuel.")}</p>
    <div class="g g2 cb1pn">${`<div class="stat"><div class="k">${t("Al più economico", "At the cheapest")}</div><div class="v">${eur(costo)}</div><div class="s">${l} ${kg ? "kg" : "L"} × ${pr(p)}</div></div>`}
      <div class="stat"><div class="k">${t("Alla media in zona", "At the area average")}</div><div class="v">${eur(medio)}</div><div class="s">${pr(m)} ${esc(um(v))}</div></div></div>
    ${costo != null && medio != null ? `<div class="cb1sv ${medio - costo >= .005 ? "" : "zero"}"><span>💶 ${medio - costo >= .005 ? t("Risparmi ", "You save ") + `<b>${eur(medio - costo)}</b>` + t(" rispetto alla media in zona", " compared to the area average") : t("Il più economico costa come la media", "The cheapest costs the same as the average")}</span>${caro != null && caro - costo >= .005 ? `<small>${t("e ", "and ")}${eur(caro - costo)} ${t("rispetto al più caro in zona", "compared to the most expensive in the area")}</small>` : ""}</div>` : ""}`, { cls: "cb1pc" });
}

/* ================= 🔔 avvisi sotto soglia ================= */
const soglie = () => C().avvisi || {};
/** righe per gli Avvisi della Home (avvisi.js): il prezzo più basso è sotto la soglia scelta */
VISTE.carburanteAvvisi = () => {
  const out = [], Z = zone();
  for (const [key, sg] of Object.entries(soglie())) {
    const v = voceDa(key); if (!v || !Z.includes(v.g)) continue;
    const p = prezzo(v); if (p == null || !(p < +sg)) continue;
    const s0 = stazioni(v)[0], d = aggiornato(v);
    out.push({ k: "cb:" + key + ":" + (d ? d.toDateString() : ""), ic: "⛽", b: `${esc(nomeVoce(v))} ${t("a", "at")} ${pr(p)} ${esc(um(v))}`,
      s: `${t("sotto", "below")} ${pr(+sg)} €${s0 ? " · " + esc([s0.marchio || s0.nome, kmTx(s0.km)].filter(Boolean).join(" · ")) : ""}${Z.length > 1 ? " · " + esc(v.g.titolo) : ""}`, go: "carburante" });
  }
  return out;
};

/* 📱 automazione «'Nduja · Carburante»: una volta per ogni calo sotto la soglia (numeric_state scatta solo quando la attraversa) */
const AUT = "nduja_carburante";
const servizi = () => { const s = cached("services", 3600e3, () => ws({ type: "get_services" })) || {}; return Object.keys(s.notify || {}).filter(k => !["send_message", "persistent_notification", "notify"].includes(k)).sort(); };
function automazione(c) {
  const T = [], nomi = {};
  for (const [key, sg] of Object.entries(c.avvisi || {})) {
    const v = voceDa(key), id = v && (v.ids.min || v.ids.top); if (!id) continue;
    T.push({ trigger: "numeric_state", entity_id: id, below: +sg, id: key });
    nomi[key] = (nomeVoce(v) + (zone().length > 1 ? " · " + v.g.titolo : "") + "|" + um(v) + "|" + String(sg)).replace(/[{}%#]/g, "");
  }
  const num = x => IT ? `('%.3f' | format(${x} | float(0))) | replace('.', ',')` : `'%.3f' | format(${x} | float(0))`;
  const msg = `{% set n = (${JSON.stringify(nomi)}.get(trigger.id) or '||').split('|') %}`
    + `{% set s = state_attr(trigger.entity_id, 'cheapest_station') %}{% set km = state_attr(trigger.entity_id, 'cheapest_station_distance_km') %}`
    + `{% set l = state_attr(trigger.entity_id, 'stations') %}{% if not s and l %}{% set s = l[0].name %}{% set km = l[0].distance_km %}{% endif %}`
    + `⛽ {{ n[0] }} ${t("a", "at")} {{ ${num("trigger.to_state.state")} }} {{ n[1] }} (${t("sotto", "below")} {{ ${num("n[2]")} }} €){% if s %}: {{ s }}{% if km is number %} · {{ ${IT ? "('%.1f' | format(km)) | replace('.', ',')" : "'%.1f' | format(km)"} }} km{% endif %}{% endif %}`;
  return { id: AUT, alias: "'Nduja · " + t("Carburante", "Fuel"), description: t("Creata da 'Nduja Dashboard (Carburante → ⚙️)", "Created by 'Nduja Dashboard (Fuel → ⚙️)"),
    triggers: T, conditions: [], actions: (c.servizi || []).map(s => ({ action: "notify." + s, data: { title: "⛽ 'Nduja", message: msg } })), mode: "queued", max: 10 };
}
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.triggers, cfg.actions.map(a => a.action)])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
const autId = () => Object.keys(S).find(e => e.startsWith("automation.") && attr(e, "id") === AUT);
/** scrive o toglie l'automazione per le scelte c; restituisce la firma (o null se non c'è automazione) */
async function scriviAut(c) {
  const cfg = automazione(c);
  if (!c.servizi?.length || !cfg.triggers.length) { if (autId() || c.firma) await api("DELETE", "/api/config/automation/config/" + AUT).catch(() => {}); return null; }
  const nuova = !autId();
  await api("POST", "/api/config/automation/config/" + AUT, cfg);
  if (nuova) etichettaNduja(autId);
  return firma(cfg);
}
let riscrivendo = false;
/** le entità sono cambiate (carburante acceso o spento, voce rinominata): se gli avvisi sul telefono sono attivi, l'automazione si riallinea */
async function riallinea() {
  const c = C(); if (!isAdmin() || riscrivendo || !c.notif?.servizi?.length || !c.notif.firma) return;
  const cfg = automazione({ ...c, servizi: c.notif.servizi }); if (!cfg.triggers.length || firma(cfg) === c.notif.firma) return;
  riscrivendo = true;
  try { const f = await scriviAut({ ...c, servizi: c.notif.servizi }); await cambia(l => { l.carburante = { ...(l.carburante || {}), notif: { ...(l.carburante?.notif || {}), firma: f } }; }); }
  catch (e) { console.warn("nduja carburante", e); } finally { riscrivendo = false; }
}

/* ================= ⚙️ della pagina (amministratori): tendenza, soglie, telefono, zone, blueprint ================= */
let B = null;   // bozza
const BP = () => [["price_below_threshold", t("Prezzo sotto soglia", "Price below threshold")], ["good_time_to_refuel", t("Momento buono per il pieno", "Good time to refuel")], ["cheapest_stations_digest", t("Riepilogo giornaliero dei più economici", "Daily cheapest stations digest")]];
const bpLink = f => myHA("blueprint_import", { blueprint_url: "https://github.com/nuggetz/ha-fuel-prices-ita/blob/main/blueprints/automation/fuel_prices_italy/" + f + ".yaml" });
function scheda() {
  const G = gruppi(), sv = servizi(), ck = (on, act, k, n, sub = "") => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}" aria-pressed="${on}"><span class="bx"></span><span class="tx"><b>${n}</b>${sub ? `<small>${sub}</small>` : ""}</span></button>`;
  const aiuto = s => `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${s}</p>`;
  return `<div class="sh-head"><div><h3>⛽ ${t("Carburante", "Fuel")}</h3><div class="small muted">${t("Valgono per tutta la casa.", "They apply to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">📈 ${t("Tendenza", "Trend")}</div>
    <label class="fld1"><span>${t("Segnala quando il prezzo si scosta dal solito di almeno (%)", "Point it out when the price differs from usual by at least (%)")}</span><input type="number" inputmode="decimal" min="0.5" max="10" step="0.5" value="${esc(B.soglia)}" data-chg="cbSoglia" style="width:120px"></label>
    ${aiuto(t("«Il solito» è la media in zona degli ultimi 7 giorni (Fuel Prices Italy la costruisce giorno dopo giorno). Oltre questa soglia la freccia diventa verde o arancione e il riassunto della casa, se ha l'argomento ⛽, ne parla. Predefinito: 2%.", "«Usual» is the area average over the last 7 days (Fuel Prices Italy builds it day by day). Beyond this threshold the arrow turns green or orange and the home summary, with the ⛽ topic on, mentions it. Default: 2%."))}
    <div class="fl1">🔔 ${t("Avvisami quando scende sotto", "Alert me when it drops below")}</div>
    ${aiuto(t("Scrivi un prezzo in euro (per esempio 1,70): quando il più basso in zona scende sotto, compare negli Avvisi della Home. Vuoto = nessun avviso.", "Write a price in euros (for example 1.70): when the lowest in the area drops below it, it shows in the Home Alerts. Empty = no alert."))}
    <div class="stack" style="margin-top:8px">${G.flatMap(g => voci(g).map(v => `<div class="li cb1av"><span class="ic">⛽</span><div class="tx"><b>${esc(nomeVoce(v))}${G.length > 1 ? " · " + esc(g.titolo) : ""}</b><span>${t("adesso", "now")} ${pr(prezzo(v))} ${esc(um(v))}</span></div>
      <input type="text" inputmode="decimal" placeholder="${t("spento", "off")}" value="${esc(B.avvisi[v.key] ?? "")}" data-chg="cbAvv" data-k="${esc(v.key)}" aria-label="${esc(t("Soglia in euro per ", "Threshold in euros for ") + nomeVoce(v))}"></div>`)).join("")}</div>
    <div class="fl1">📱 ${t("Anche sul telefono", "On the phone too")}</div>
    ${aiuto(t("Creo in Home Assistant l'automazione «'Nduja · Carburante»: avvisa una volta per ogni calo sotto la soglia, anche a plancia chiusa, e si aggiorna da sola quando cambi le soglie. Nessun telefono scelto = solo nella Home.", "I create the «'Nduja · Fuel» automation in Home Assistant: it alerts once per drop below the threshold, even with the dashboard closed, and updates itself when you change the thresholds. No phone chosen = Home only."))}
    <div class="cks1" style="margin-top:8px">${sv.map(k => ck(B.servizi.includes(k), "cbTel", k, esc(k.replace(/^mobile_app_/, "📱 ").replace(/_/g, " ")), (LAYOUT.notifiche?.servizi || []).includes(k) ? t("riceve già gli avvisi della Home", "already gets the Home alerts") : "")).join("") || `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>
    ${G.length > 1 ? `<div class="fl1">📍 ${t("Zone", "Areas")}</div>${aiuto(t("Ogni voce di Fuel Prices Italy è una zona (casa, lavoro…). Togli il segno a quelle da non mostrare.", "Each Fuel Prices Italy entry is an area (home, work…). Untick the ones not to show."))}
      <div class="cks1" style="margin-top:8px">${G.map(g => ck(!B.tolti.includes(g.k), "cbZonaOn", g.k, "📍 " + esc(g.titolo), voci(g).map(v => esc(nomeVoce(v))).join(", "))).join("")}</div>` : ""}
    <div class="fl1">🧩 ${t("Blueprint di Fuel Prices Italy", "Fuel Prices Italy blueprints")}</div>
    ${aiuto(t("L'integrazione ha anche 3 automazioni pronte da importare: soglia di prezzo, momento buono per il pieno (quando i prezzi scendono sotto la media recente) e riepilogo giornaliero. Tocca per importarne una, poi creala da Impostazioni → Automazioni e scene → Blueprint (serve Home Assistant 2024.10 o successivo).", "The integration also has 3 ready automations to import: price threshold, good time to refuel (when prices drop below the recent average) and daily digest. Tap to import one, then create it from Settings → Automations & scenes → Blueprints (needs Home Assistant 2024.10 or later)."))}
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">${BP().map(([f, n]) => linkBtn(n, bpLink(f))).join("")}</div>
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn pri" data-act="cbSalva">💾 ${t("Salva", "Save")}</button></div>`;
}
/** «1,70» → 1.7; vuoto → null; sbagliato → NaN */
const euro = s => { const x = String(s ?? "").trim().replace(/\s|€/g, "").replace(",", "."); if (!x) return null; const n = +x; return n > 0 && n < 10 ? Math.round(n * 1000) / 1000 : NaN; };
CHG.cbSoglia = el => { B.soglia = el.value; };
CHG.cbAvv = el => { B.avvisi[el.dataset.k] = el.value; };
CHG.cbLitri = el => { const v = +String(el.value).replace(",", "."); if (v > 0 && v <= 500) sSet("cbLitri_" + el.dataset.k, String(v)); else toast(t("Scrivi un numero da 1 a 500", "Write a number from 1 to 500"), true); render(); };
const salvaC = (fn, msg) => cambia(l => { const c = l.carburante = JSON.parse(JSON.stringify(l.carburante || {})); fn(c); if (!Object.keys(c).length) delete l.carburante; }, msg);
Object.assign(ACT, {
  cbZona: el => { sSet("cbZona", el.dataset.k); render(true); },
  cbCarb: el => { sSet("cbCarb", el.dataset.k); render(true); },
  cbModo: el => { sSet("cbModo", el.dataset.k); render(true); },
  cbHomeCfg: () => openSheet(cfgHome),
  cbHomeSet: el => { const k = el.dataset.k; salvaC(c => { c.home = k; }, "⛽ " + nomeVoce(voceDa(k))).then(() => openSheet(cfgHome)); },
  cbCfg: () => { const c = C(); B = { soglia: String(sogliaTrend()).replace(".", IT ? "," : "."), avvisi: Object.fromEntries(Object.entries(c.avvisi || {}).map(([k, v]) => [k, fnum(v, 3).replace(/[.,]?0+$/, "")])),
    servizi: [...(c.notif?.servizi || [])], tolti: [...(c.tolti || [])] }; openSheet(scheda); },
  cbTel: el => { const k = el.dataset.k, i = B.servizi.indexOf(k); i < 0 ? B.servizi.push(k) : B.servizi.splice(i, 1); render(); },
  cbZonaOn: el => { const k = el.dataset.k, i = B.tolti.indexOf(k); i < 0 ? B.tolti.push(k) : B.tolti.splice(i, 1); render(); },
  cbSalva: async () => {
    /* prendo anche quello che è scritto nei campi ma non ancora «cambiato» (il campo col cursore dentro) */
    document.querySelectorAll("#sheet [data-chg]").forEach(el => CHG[el.dataset.chg]?.(el));
    const so = +String(B.soglia).replace(",", ".");
    if (!(so >= .5 && so <= 10)) return toast(t("La tendenza va da 0,5 a 10%", "The trend goes from 0.5 to 10%"), true);
    const avvisi = {};
    for (const [k, s] of Object.entries(B.avvisi)) { const e = euro(s); if (e === null) continue; if (isNaN(e)) return toast(t("Prezzo non valido: ", "Invalid price: ") + s, true); if (voceDa(k)) avvisi[k] = e; }
    if (gruppi().length && gruppi().every(g => B.tolti.includes(g.k))) return toast(t("Lascia almeno una zona", "Keep at least one area"), true);
    const prima = C(), c = { ...prima, avvisi, tolti: B.tolti.filter(k => gruppi().some(g => g.k === k)) };
    if (so === 2) delete c.soglia; else c.soglia = so;
    if (!Object.keys(avvisi).length) delete c.avvisi; if (!c.tolti.length) delete c.tolti;
    let f = null;
    try { f = await scriviAut({ ...c, servizi: B.servizi, firma: prima.notif?.firma }); }
    catch (e) { return toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
    if (f && B.servizi.length) c.notif = { servizi: [...B.servizi], firma: f }; else delete c.notif;
    await salvaC(x => { for (const k of Object.keys(x)) delete x[k]; Object.assign(x, JSON.parse(JSON.stringify(c))); });
    closeSheet();
    toast("⛽ " + t("Salvato", "Saved") + (f ? " · 📱 " + t("avvisi sul telefono attivi", "phone alerts on") : prima.notif?.firma ? " · " + t("avvisi sul telefono spenti", "phone alerts off") : ""));
  },
});

/* ================= per il riassunto della casa (riassunto.js) ================= */
/** i carburanti della zona della scheda: { soglia, L: [{ nome, ids, u }] } (il principale per primo) */
export function perRiassunto() {
  const v = principale(); if (!v) return null;
  const L = [v, ...perCarburante(v.g).filter(x => x.carb !== v.carb)];
  return { soglia: sogliaTrend(), L: L.map(x => ({ nome: nomeVoce(x), ids: x.ids, u: um(x) })) };
}
/** la riga dei dati per l'IA (dalla plancia): solo i carburanti con la tendenza oltre la soglia */
export function rigaRiassunto() {
  const P = perRiassunto(); if (!P) return null;
  const R = [];
  for (const x of P.L) {
    const tr = val(x.ids.trend), p = val(x.ids.min) ?? val(x.ids.top); if (tr == null || p == null || Math.abs(tr) < P.soglia) continue;
    const s0 = stazioni({ ids: x.ids })[0];
    R.push(x.nome + (tr < 0 ? t(" oggi costa meno del solito (", " costs less than usual today (") : t(" oggi costa più del solito (", " costs more than usual today (")) + (tr > 0 ? "+" : "−") + fnum(Math.abs(tr), 1) + t("% sulla media degli ultimi giorni): il più basso in zona è ", "% on the recent average): the lowest in the area is ")
      + pr(p) + " " + x.u + (s0 ? t(" da ", " at ") + [s0.marchio && s0.marchio !== s0.nome ? s0.marchio : "", s0.nome, s0.indirizzo].filter(Boolean).join(", ") + (s0.km != null ? t(", a ", ", ") + kmTx(s0.km) + t("", " away") : "") : ""));
  }
  return R.length ? t("Carburante: ", "Fuel: ") + R.join("; ") : null;
}

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js; Impostazioni) */
const RICHIEDE = {
  cosa: t("I prezzi dei distributori vicino a casa: il più economico, la media in zona, la tendenza, i 5 più convenienti con la strada, il costo del pieno e un avviso quando scende sotto la tua soglia.", "Fuel prices at the stations near home: the cheapest, the area average, the trend, the 5 best deals with directions, the cost of a full tank and an alert when it drops below your threshold."),
  serve: t("Fuel Prices Italy da HACS (gratis: dati aperti del MIMIT, nessuna chiave, solo in Italia).", "Fuel Prices Italy from HACS (free: MIMIT open data, no key, Italy only)."),
  integ: ["fuel_prices_italy"],
  passi: [t("Nell'integrazione scegli il raggio e i carburanti. Per il lavoro o un'altra zona aggiungila un'altra volta con un indirizzo.", "In the integration pick the radius and the fuels. For work or another area add it again with an address."),
    t("Di base sono accesi benzina e gasolio self; GPL, metano, servito e prezzo massimo si accendono nelle entità dell'integrazione. La media e la tendenza arrivano dal secondo giorno.", "Petrol and diesel self-service are on by default; LPG, CNG, full service and highest price are turned on in the integration's entities. Average and trend arrive from the second day.")],
  anteprima: [["⛽", t("Benzina self", "Petrol self"), t("Fiamma · 1,2 km · ↓ 2,1%", "Fiamma · 1.2 km · ↓ 2.1%"), "1,689 €"], ["⛽", t("Gasolio self", "Diesel self"), t("Petrolsud · 2,4 km", "Petrolsud · 2.4 km"), "1,612 €"]] };
page("carburante", { richiede: RICHIEDE, title: t("Carburante", "Fuel"), short: t("Carburante", "Fuel"), icon: "⛽", order: 33.6,
  show: () => gruppi().length > 0, badge: () => { try { return VISTE.carburanteAvvisi().length > 0; } catch { return false; } },
  render: () => { setTimeout(riallinea, 0); return pagina(); } });
