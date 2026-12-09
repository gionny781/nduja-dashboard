/* 🍳 Cucina (0.8.21): il menu e le ricette di Mealie dentro la plancia.
   Tutto passa dall'integrazione ufficiale Mealie di Home Assistant: servizi mealie.get_recipes, get_recipe, get_mealplan, set_mealplan,
   set_random_mealplan, delete_mealplan (con return_response). Niente indirizzi, token, liste o script da creare.
   - Oggi a tavola e Domani: i piatti del piano pasti (colazione, pranzo, cena, e contorno, dolce… se ci sono), «＋ Aggiungi», «🎲 a caso»
     per il pasto che manca, ✕ per togliere (secondo tocco di conferma).
   - La settimana: 7 giorni × colazione/pranzo/cena, gli spazi vuoti si toccano per scegliere.
   - Ricettario: ricerca, le etichette più usate come filtri, foto, tempo totale, data di aggiunta.
   - Scheda della ricetta: foto, tempi, porzioni, descrizione, etichette, valori nutrizionali, ingredienti con la spunta, passaggi,
     link all'originale, «Metti nel menu». «🛒 Ingredienti nella spesa» li aggiunge alla lista della spesa di 'Nduja (pages/liste.js),
     salta quelli già in lista; le cose «sempre in casa» (sale, olio… scelte in ✏️) partono senza spunta.
   - Foto: indirizzi firmati da Home Assistant (mealie.py): le chiede a Mealie con la connessione dell'integrazione, così funzionano anche
     da fuori casa e il token non arriva al browser. Senza foto (o se non si apre) un'icona del piatto, mai un riquadro rotto.
   Fuori dalla pagina: scheda «🍽 Oggi a tavola» nella Home (HOME_EXTRA.cucina), riga del menu nel salvaschermo (VISTE.cucinaSS).
   Scelte della casa (✏️, solo amministratori, LAYOUT.cucina): entry (con più Mealie), spesa (con più liste della spesa), casa (le cose
   sempre in casa, separate da virgole). La pagina c'è solo se Home Assistant ha una voce di Mealie caricata. */
import { S, REG, DEVICES, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, t, IT, LOC, esc, nm, card, page, ws, svcResp, cached, toast, render, isAdmin,
  openSheet, closeSheet, sicuro, go, memoGen, tutteLeEntita, ready, conn as connessione, linkIntegrazione } from "../core.js";
import { cambia } from "../edit.js";
import { listeSpesa, diHome, aggiungiVoci } from "./liste.js";

/* ================= date e pasti ================= */
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const oggi = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };
const piu = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const daYmd = s => new Date(String(s).slice(0, 10) + "T12:00:00");
const grande = s => s ? s.charAt(0).toLocaleUpperCase(LOC) + s.slice(1) : s;
const nomeGiorno = (d, corto) => d.toLocaleDateString(LOC, { weekday: corto ? "short" : "long" });
/** «oggi», «domani», «venerdì 12» */
function giornoTx(d) {
  const g = Math.round((daYmd(ymd(d)) - oggi()) / 864e5);
  return g === 0 ? t("oggi", "today") : g === 1 ? t("domani", "tomorrow") : nomeGiorno(d) + " " + d.getDate();
}
/** [tipo di Mealie, icona, nome] */
const TIPI = () => [["breakfast", "☕", t("Colazione", "Breakfast")], ["lunch", "🍝", t("Pranzo", "Lunch")], ["dinner", "🍽️", t("Cena", "Dinner")],
  ["side", "🥗", t("Contorno", "Side")], ["snack", "🍎", t("Spuntino", "Snack")], ["dessert", "🍰", t("Dolce", "Dessert")], ["drink", "🥤", t("Bevanda", "Drink")]];
const MAIN = ["breakfast", "lunch", "dinner"];
const tipo = k => TIPI().find(x => x[0] === k) || [k, "🍴", k];
const ordTipo = k => { const i = TIPI().findIndex(x => x[0] === k); return i < 0 ? 99 : i; };

/* ================= Mealie: quale voce ================= */
/** c'è l'integrazione Mealie? (una sua entità nel registro: crea sempre i sensori delle ricette) */
const haMealie = memoGen(() => tutteLeEntita().some(id => REG[id]?.platform === "mealie"));
const MEM = new Map();
/** valore caricato da fn(), tenuto per ttl ms; dopo un errore riprova tra 30 s. { v, err, loading } */
function dato(k, ttl, fn) {
  let x = MEM.get(k); const ora = Date.now();
  if (!x || (!x.loading && ora - x.t > (x.err ? 30000 : ttl))) {
    const prima = x?.v; x = { v: prima, err: null, t: ora, loading: true }; MEM.set(k, x);
    fn().then(v => MEM.set(k, { v, err: null, t: Date.now(), loading: false }), e => { console.warn("nduja cucina", k, e); MEM.set(k, { v: prima, err: e, t: Date.now(), loading: false }); }).finally(() => render());
  }
  return x;
}
const dimentica = pre => { for (const k of [...MEM.keys()]) if (k.startsWith(pre)) MEM.delete(k); };
/* Home Assistant riavviato: le firme delle foto non valgono più, ricarico tutto */
ready.then(() => connessione?.addEventListener?.("ready", () => { MEM.clear(); for (const k in FOTO) delete FOTO[k]; FOTO_NO = false; render(); })).catch(() => {});

/** le voci di Mealie in Home Assistant: [{ id, nome, ok }]. Prima il comando della plancia (vale anche per chi non è amministratore),
    poi config_entries/get (Home Assistant non ancora riavviato), poi il registro dei dispositivi. */
async function caricaVoci() {
  try { const r = await ws({ type: "nduja_dashboard/mealie_info" }); return (r?.voci || []).map(v => ({ id: v.entry_id, nome: v.titolo || "Mealie", ok: !!v.caricata })); }
  catch (e) { if (e?.code !== "unknown_command") console.warn("nduja mealie_info", e); }
  try { const r = await ws({ type: "config_entries/get", domain: "mealie" }); if (Array.isArray(r)) return r.map(e => ({ id: e.entry_id, nome: e.title || "Mealie", ok: e.state === "loaded" })); } catch {}
  const ids = new Set();
  for (const id of tutteLeEntita()) if (REG[id]?.platform === "mealie" && S[id] && S[id].state !== "unavailable") (DEVICES[REG[id].device]?.entries || []).forEach(x => ids.add(x));
  return [...ids].map(id => ({ id, nome: "Mealie", ok: true }));
}
const VOCI = () => haMealie() ? dato("voci", 5 * 60000, caricaVoci) : { v: [] };
const vociOk = () => (VOCI().v || []).filter(v => v.ok);
/** la voce di Mealie in uso: quella scelta in ✏️, altrimenti la prima caricata */
const voce = () => { const L = vociOk(), c = LAYOUT.cucina?.entry; return L.find(v => v.id === c) || L[0] || null; };
const entry = () => voce()?.id || null;
const C = () => LAYOUT.cucina || {};

/* ---------- servizi che ci sono in questa versione di Home Assistant ---------- */
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" }));
/** il servizio c'è? Finché non lo so, sì (se poi manca, l'errore lo spiega) */
const haServ = s => { const sv = servizi(); return !sv || !!sv.mealie?.[s]; };

/* ---------- errori in parole semplici ---------- */
function erroreTesto(e) {
  const m = String(e?.message || e?.code || e || "");
  if (/connect|timeout|timed out|unreachable|non risponde|cannot|refused|502|503|504/i.test(m)) return t("Mealie non risponde: è acceso e raggiungibile da Home Assistant?", "Mealie isn't answering: is it on and reachable from Home Assistant?");
  if (/401|403|unauthori[sz]ed|forbidden|token|reauth/i.test(m)) return t("Mealie non accetta più l'accesso di Home Assistant: in Home Assistant apri Impostazioni → Dispositivi e servizi → Mealie e rimetti il token.", "Mealie no longer accepts Home Assistant's access: in Home Assistant open Settings → Devices & services → Mealie and enter the token again.");
  if (/service.*not found|not_found|unknown.?service/i.test(m)) return t("Questa versione di Home Assistant non ha ancora questa funzione di Mealie: aggiorna Home Assistant.", "This Home Assistant version doesn't have this Mealie feature yet: update Home Assistant.");
  if (/config.?entry|not loaded|non caricat/i.test(m)) return t("L'integrazione Mealie non è caricata in Home Assistant.", "The Mealie integration isn't loaded in Home Assistant.");
  return t("Mealie non ha risposto bene: ", "Mealie didn't answer properly: ") + m.slice(0, 160);
}

/* ================= dati: ricette e menu ================= */
const MAX_RICETTE = 100;   // il massimo che dà get_recipes in una volta; oltre si cerca in Mealie
const ricetteDato = () => { const e = entry(); return e ? dato("r:" + e, 10 * 60000, async () => (await svcResp("mealie", "get_recipes", { config_entry_id: e, result_limit: MAX_RICETTE }))?.recipes?.items || []) : { v: null }; };
const ricette = () => ricetteDato().v;
/** il menu da oggi a 6 giorni (la chiave cambia a mezzanotte) */
const pianiDato = () => { const e = entry(), o = oggi(); return e ? dato("p:" + e + ":" + ymd(o), 5 * 60000, async () => (await svcResp("mealie", "get_mealplan", { config_entry_id: e, start_date: ymd(o), end_date: ymd(piu(o, 6)) }))?.mealplan || []) : { v: null }; };
const piani = () => pianiDato().v;
const ricarica = () => { dimentica("p:"); render(); };
const dettaglio = slug => { const e = entry(); return e && slug ? dato("d:" + e + ":" + slug, 30 * 60000, async () => (await svcResp("mealie", "get_recipe", { config_entry_id: e, recipe_id: slug }))?.recipe || null) : { v: null }; };
/** ricerca in Mealie (solo con più di 100 ricette: le prime 100 le filtro qui) */
const cercaDato = q => { const e = entry(); return e ? dato("s:" + e + ":" + q, 10 * 60000, async () => (await svcResp("mealie", "get_recipes", { config_entry_id: e, search_terms: q, result_limit: 60 }))?.recipes?.items || []) : { v: null }; };
const dataPiano = p => String(p.mealplan_date || "").slice(0, 10);
const pianiDel = d => (piani() || []).filter(p => dataPiano(p) === ymd(d)).sort((a, b) => ordTipo(a.entry_type) - ordTipo(b.entry_type));
const ricettaDi = p => p?.recipe || null;
const nomeDi = p => ricettaDi(p)?.name || p?.title || t("Nota", "Note");

/* ---------- tempi: total_time_seconds (Home Assistant recente) o il testo di Mealie («1 hour 30 minutes», «PT1H30M», «45 min») ---------- */
function minutiTesto(v) {
  if (v == null || v === "" || v === "none") return null;
  if (typeof v === "number") return v > 0 ? Math.round(v) : null;
  const s = String(v), iso = s.match(/^P(?:T)?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (iso && (iso[1] || iso[2])) return (+iso[1] || 0) * 60 + (+iso[2] || 0) || null;
  const h = +(s.match(/(\d+(?:[.,]\d+)?)\s*(h\b|hour|hr|or[ae])/i)?.[1]?.replace(",", ".") || 0), m = +(s.match(/(\d+)\s*(m\b|min)/i)?.[1] || 0);
  if (h || m) return Math.round(h * 60 + m) || null;
  return /^\d+$/.test(s.trim()) ? +s : null;
}
function minuti(r, k) {
  const sec = r?.[k + "_time_seconds"]; if (sec) return Math.round(sec / 60);
  const v = minutiTesto(r?.[k + "_time"]); if (v) return v;
  if (k === "total") { const a = minuti(r, "prep") || 0, b = minuti(r, "perform") || 0; return a + b || null; }
  return null;
}
const durataTx = m => m == null ? "" : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`;
const porzioni = r => { const n = +r?.recipe_servings || +r?.recipe_yield_quantity; return n > 0 ? n : null; };
const aggiunta = r => { if (!r?.date_added) return ""; const d = daYmd(r.date_added); return isNaN(d) ? "" : d.toLocaleDateString(LOC, { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) }); };

/* ================= foto ================= */
const FOTO = {};        // "misura:id:image" -> indirizzo firmato | null (senza foto)
let FOTO_NO = false;    // Home Assistant non ancora riavviato (manca il comando): solo icone
const CODA = new Map(); let codaT = null;
const ROTTE = new Set(), CARICATE = new Set();
function fotoUrl(r, misura) {
  if (FOTO_NO || !r?.image || !r.recipe_id || !entry()) return null;
  const k = misura + ":" + r.recipe_id + ":" + r.image;
  if (k in FOTO) return FOTO[k];
  CODA.set(k, [misura, r.recipe_id, String(r.image)]);
  if (!codaT) codaT = setTimeout(chiediFoto, 30);
  return null;
}
async function chiediFoto() {
  codaT = null; const e = entry(); if (!e) return;
  const tutte = [...CODA.entries()]; CODA.clear();
  for (const k of tutte.map(x => x[0])) FOTO[k] = null;   // chieste: intanto l'icona (niente richieste doppie)
  for (const misura of ["min", "orig"]) {
    const L = tutte.filter(x => x[1][0] === misura);
    for (let i = 0; i < L.length; i += 150) {
      const pezzo = L.slice(i, i + 150);
      try {
        const r = await ws({ type: "nduja_dashboard/mealie_foto", entry_id: e, misura, ricette: pezzo.map(x => [x[1][1], x[1][2]]) });
        for (const [k, x] of pezzo) FOTO[k] = r?.foto?.[x[1]] || null;
      } catch (err) { if (err?.code === "unknown_command") FOTO_NO = true; else console.warn("nduja mealie_foto", err); }
    }
  }
  render();
}
/* l'immagine si vede quando è arrivata (dissolvenza); se non si apre la tolgo e resta l'icona */
document.addEventListener("load", ev => { const im = ev.target; if (im?.tagName === "IMG" && im.parentElement?.classList.contains("cu1f")) { CARICATE.add(im.getAttribute("src")); im.classList.add("ok"); } }, true);
document.addEventListener("error", ev => { const im = ev.target; if (im?.tagName === "IMG" && im.parentElement?.classList.contains("cu1f")) { ROTTE.add(im.getAttribute("src")); im.remove(); } }, true);
/* l'icona del piatto: dal nome e dalle etichette (italiano e inglese) */
const ICONE = [[/pizza|focacc|calzon/, "🍕"], [/burrito|piadin|wrap|tacos?\b/, "🌯"], [/pancake|cornett|croissant|colazion|breakfast|waffle|crêpe|crepe/, "🥞"],
  [/torta|cake|cheesecake|dolc|dessert|tiramis|crostat|muffin|brownie|budin|pudding/, "🍰"], [/biscott|cookie|frollin/, "🍪"], [/gelat|ice.?cream|sorbett/, "🍨"],
  [/insalat|salad/, "🥗"], [/zupp|minestr|vellutat|brodo|soup|stew|ramen/, "🍲"], [/risott|riso\b|rice|paella/, "🍚"], [/pasta|spaghett|penne|lasagn|gnocch|ravioli|tagliatell|fusill|rigaton|noodle|ditalin/, "🍝"],
  [/pesce|orata|branzin|salmon|tonno|fish|merluzz|baccal|spigol/, "🐟"], [/gamber|cozz|vongol|frutti di mare|shrimp|prawn|seafood|calamar|polp[oi]\b/, "🦐"],
  [/pollo|chicken|tacchin|turkey|nugget/, "🍗"], [/manzo|beef|bistecc|steak|polpett|meatball|hamburger|burger|carne|maial|pork|salsicc|arrost/, "🥩"],
  [/uov|frittat|omelet|egg/, "🍳"], [/patat|potato|chips|fries/, "🥔"], [/melanzan|eggplant|aubergine/, "🍆"], [/mais|corn|frittell/, "🌽"], [/pane|bread|panin|toast|sandwich|bruschett/, "🍞"],
  [/formagg|cheese|mozzarell/, "🧀"], [/frutt|fruit|mel[ae]\b|apple|arance|orange|fragol|strawberr|banan/, "🍎"], [/frullat|smoothie|succo|juice|cocktail|drink|bevand/, "🥤"],
  [/verdur|vegetable|vegan|zucchin|carot|broccol|spinac|cavol|legum|fagiol|ceci|lenticch|bean/, "🥦"]];
function icona(r) {
  const s = ((r?.name || r?.title || "") + " " + (r?.tags || []).map(x => x.name).join(" ")).toLowerCase();
  return (ICONE.find(([re]) => re.test(s)) || [null, "🍲"])[1];
}
const tinta = s => { let x = 7; for (const c of String(s || "")) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; };
/** foto della ricetta (o l'icona su un fondo colorato): cls = sm | md | lg | xl */
function foto(r, cls = "") {
  const u = r ? fotoUrl(r, cls === "xl" ? "orig" : "min") : null;
  return `<span class="cu1f ${cls}" style="--h:${tinta(r?.name || r?.title)}"><i aria-hidden="true">${r ? icona(r) : "📝"}</i>${u && !ROTTE.has(u) ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async" class="${CARICATE.has(u) ? "ok" : ""}">` : ""}</span>`;
}

/* ================= «sempre in casa» e lista della spesa ================= */
const CASA0 = () => t("sale, olio, acqua, pepe, q.b.", "salt, oil, water, pepper, to taste");
const paroleCasa = () => String(C().casa ?? (CASA0() + (IT ? ", salt, oil, water, pepper, to taste" : ""))).split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 40);
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\.\s+/g, ".").replace(/\s+/g, " ").trim();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** l'ingrediente è tra le cose sempre in casa? (parola intera: «sale» sì, «salsa» no; «q.b.» anche scritto «qb») */
function sempreInCasa(testo) {
  const n = norm(testo);
  return paroleCasa().some(w => { const p = norm(w); if (!p) return false;
    return new RegExp("(^|[^a-z0-9])" + escRe(p).replace(/\\\./g, "\\.?").replace(/ /g, "\\s*") + "($|[^a-z0-9])").test(n); });
}
/** la lista della spesa: quella scelta in ✏️, altrimenti quella in Home su questo dispositivo (se è della spesa), altrimenti la prima della spesa */
function listaSpesa() {
  let L = []; try { L = listeSpesa(); } catch {}
  const s = C().spesa; if (L.includes(s)) return s;
  let h = null; try { h = diHome(); } catch {}
  return L.includes(h) ? h : L[0] || null;
}
/** il testo di un ingrediente */
function testoIng(x) {
  if (!x) return "";
  const d = x.display || x.note || x.original_text;
  if (d && String(d).trim()) return String(d).replace(/\s+/g, " ").trim();
  return [x.quantity > 0 ? x.quantity : "", x.unit?.name || "", x.food?.name || ""].filter(Boolean).join(" ").trim();
}
/* parole di misura da togliere per riconoscere un ingrediente già in lista («2 spicchi d'aglio» = «Aglio») */
const MISURE = /\b(g|gr|kg|ml|cl|dl|l|litr[oi]|cucchia[ii]n[oi]|cucchia[ii]|cucchiaio|cucchiaino|tazz[ae]|bicchier[ei]|pizzic[oh]i?|spicch[io]|ramett[oi]|fogli[ae]|fett[ae]|pezz(etto|etti|o|i)|ciuff[oi]|mazzett[oi]|bustin[ae]|confezion[ei]|scatol[ae]|q\.?\s?b\.?|qb|di|d|del|della|dello|dei|degli|delle|un|uno|una|cups?|tbsp|tsp|tablespoons?|teaspoons?|pinch|cloves?|of|a|an)\b/g;
const nucleo = s => norm(s).replace(/[’']/g, " ").replace(/\([^)]*\)/g, " ").replace(/[\d/½¼¾.,]+/g, " ").replace(MISURE, " ").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
const stessoIng = (voce, ing) => { const a = nucleo(voce), b = nucleo(ing); return !!a && !!b && (a === b || b.split(" ")[0] === a); };

/* ================= pezzi della pagina ================= */
/** un piatto del menu: foto, pasto, nome, tempo; ✕ per toglierlo */
function piatto(p, cls = "") {
  const r = ricettaDi(p), [, ic, n] = tipo(p.entry_type), min = r ? minuti(r, "total") : null;
  const sotto = r ? (min ? "⏱ " + durataTx(min) : "") : p.description || t("nota", "note");
  return `<div class="cu1pi ${cls}" ${r ? `data-act="ckApri" data-v="${esc(r.slug)}" role="button" tabindex="0"` : ""}>
    ${r ? foto(r, "md") : `<span class="cu1f md nota" style="--h:${tinta(p.title)}"><i aria-hidden="true">📝</i></span>`}
    <div class="tx"><small>${ic} ${esc(n)}</small><b>${esc(nomeDi(p))}</b>${sotto ? `<span>${esc(sotto)}</span>` : ""}</div>
    ${haServ("delete_mealplan") ? `<button class="cu1x" data-act="ckTogli" data-v="${esc(String(p.mealplan_id))}" aria-label="${esc(t("Togli dal menu: ", "Remove from the menu: ") + nomeDi(p))}" title="${esc(t("Togli dal menu", "Remove from the menu"))}">✕</button>` : ""}</div>`;
}
/* il disegno del piatto fumante (SVG fatto apposta; il vapore si ferma con «Riduci movimento») */
const fumante = `<svg class="cu1fm" viewBox="0 0 48 48" aria-hidden="true"><path class="v" d="M17 17c-3-4 3-6 0-10"/><path class="v v2" d="M24 16c-3-4 3-6 0-10"/><path class="v v3" d="M31 17c-3-4 3-6 0-10"/>
  <path class="c" d="M6 25h36a18 14 0 0 1-36 0z"/><path class="b" d="M4 25h40"/><path class="p" d="M14 42h20"/></svg>`;
function giorno(d, titolo, cls = "") {
  const L = pianiDel(d), manca = MAIN.filter(k => !L.some(p => p.entry_type === k)), caso = haServ("set_random_mealplan");
  return `<section class="card cu1g ${cls}"><div class="cu1gh"><div class="tx"><small>${titolo}</small><h2>${esc(grande(nomeGiorno(d)))} ${d.getDate()}</h2></div>
      ${cls ? fumante : ""}<button class="btn sm" data-act="ckScegli" data-d="${ymd(d)}" data-t="${manca[0] || "dinner"}">＋ ${t("Aggiungi", "Add")}</button></div>
    <div class="cu1pl">${L.length ? L.map(p => piatto(p)).join("") : `<div class="cu1v0">${t("Niente in programma.", "Nothing planned.")}</div>`}</div>
    ${manca.length ? `<div class="cu1mn">${manca.map(k => { const [, ic, n] = tipo(k);
      return `<span class="cu1ch"><button data-act="ckScegli" data-d="${ymd(d)}" data-t="${k}">${ic} ${esc(n)}: ${t("scegli", "choose")}</button>${caso ? `<button class="dado" data-act="ckCaso" data-d="${ymd(d)}" data-t="${k}" title="${esc(t("A caso", "Random") + " · " + n)}" aria-label="${esc(t("Ricetta a caso per ", "Random recipe for ") + n)}">🎲</button>` : ""}</span>`; }).join("")}</div>` : ""}</section>`;
}
function settimana() {
  const G = Array.from({ length: 7 }, (_, i) => piu(oggi(), i));
  return card("📅 " + t("La settimana", "The week"), `<div class="cu1w">${G.map((d, i) => { const L = pianiDel(d);
    return `<div class="cu1d ${i === 0 ? "oggi" : ""}"><div class="cu1dh"><b>${esc(grande(nomeGiorno(d, true)))}</b><span>${d.getDate()}</span></div>
      ${MAIN.map(k => { const p = L.find(x => x.entry_type === k), r = ricettaDi(p), [, ic, n] = tipo(k);
        return p ? `<button class="cu1s on" data-act="${r ? "ckApri" : "ckScegli"}" data-v="${esc(r?.slug || "")}" data-d="${ymd(d)}" data-t="${k}" title="${esc(n + ": " + nomeDi(p))}"><i aria-hidden="true">${ic}</i><span>${esc(nomeDi(p))}</span></button>`
          : `<button class="cu1s" data-act="ckScegli" data-d="${ymd(d)}" data-t="${k}" aria-label="${esc(n + " · " + giornoTx(d) + ": " + t("scegli", "choose"))}"><i aria-hidden="true">${ic}</i><span>＋</span></button>`; }).join("")}
      ${L.filter(p => !MAIN.includes(p.entry_type)).map(p => { const r = ricettaDi(p), [, ic, n] = tipo(p.entry_type);
        return `<button class="cu1s on ex" ${r ? `data-act="ckApri" data-v="${esc(r.slug)}"` : "disabled"} title="${esc(n + ": " + nomeDi(p))}"><i aria-hidden="true">${ic}</i><span>${esc(nomeDi(p))}</span></button>`; }).join("")}</div>`; }).join("")}</div>
    <p class="small muted cu1nt">${t("Tocca uno spazio vuoto per scegliere. Il menu è quello di Mealie: lo vedi uguale anche nella sua app.", "Tap an empty slot to choose. It's Mealie's menu: you see the same one in its app.")}</p>`, { cls: "cu1wc" });
}

/* ---------- ricettario ---------- */
const UIC = { q: "", tag: "", n: 48 };
function etichette(L) {
  const c = {};
  for (const r of L || []) for (const x of r.tags || []) if (x?.name) c[x.name] = (c[x.name] || 0) + 1;
  return Object.entries(c).filter(([, n]) => n > 1 || Object.keys(c).length < 8).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], LOC)).slice(0, 12).map(x => x[0]);
}
const testoRic = r => norm(r.name + " " + (r.description || "") + " " + (r.tags || []).map(x => x.name).join(" "));
/** le ricette filtrate: le 100 caricate e, con più di 100 ricette, anche quelle trovate in Mealie */
function filtrate(q = UIC.q, tag = UIC.tag) {
  const R = ricette() || [], nq = norm(q), parole = nq.split(" ").filter(Boolean);
  let L = R.filter(r => (!tag || (r.tags || []).some(x => x.name === tag)) && parole.every(w => testoRic(r).includes(w)));
  if (nq.length >= 3 && R.length >= MAX_RICETTE) { const S2 = cercaDato(nq).v || [], ci = new Set(L.map(r => r.recipe_id)); L = L.concat(S2.filter(r => !ci.has(r.recipe_id) && (!tag || (r.tags || []).some(x => x.name === tag)))); }
  return L.sort((a, b) => String(b.date_added || "").localeCompare(String(a.date_added || "")) || a.name.localeCompare(b.name, LOC));
}
function ricettario() {
  const R = ricette() || [], L = filtrate(), T = etichette(R), mostra = L.slice(0, UIC.n);
  return card(`📖 ${t("Ricettario", "Recipe book")} <span class="tag">${R.length >= MAX_RICETTE ? MAX_RICETTE + "+" : R.length}</span>`, `
    <div class="cu1bar"><input id="cu1q" class="cu1q" type="search" enterkeyhint="search" autocomplete="off" value="${esc(UIC.q)}" placeholder="🔍 ${esc(t("Cerca: pasta, pollo, zuppa…", "Search: pasta, chicken, soup…"))}" aria-label="${esc(t("Cerca una ricetta", "Search a recipe"))}">
      ${UIC.q || UIC.tag ? `<button class="btn sm" data-act="ckPulisci">✕ ${t("Tutte", "All")}</button>` : ""}</div>
    ${T.length ? `<div class="cu1tg" role="group" aria-label="${esc(t("Etichette", "Tags"))}">${T.map(x => `<button class="${UIC.tag === x ? "on" : ""}" data-act="ckTag" data-v="${esc(x)}" aria-pressed="${UIC.tag === x}">${esc(x)}</button>`).join("")}</div>` : ""}
    ${mostra.length ? `<div class="cu1gr">${mostra.map(r => { const m = minuti(r, "total"), a = aggiunta(r);
      return `<button class="cu1rc" data-act="ckApri" data-v="${esc(r.slug)}">${foto(r, "lg")}<b>${esc(r.name)}</b><span>${[m ? "⏱ " + durataTx(m) : "", a ? t("aggiunta ", "added ") + a : ""].filter(Boolean).map(esc).join(" · ") || "&nbsp;"}</span></button>`; }).join("")}</div>`
      : `<div class="empty">${R.length ? t("Nessuna ricetta trovata.", "No recipes found.") : t("In Mealie non ci sono ancora ricette.", "There are no recipes in Mealie yet.")}</div>`}
    ${R.length >= MAX_RICETTE && !UIC.q ? `<p class="small muted cu1nt">${t(`Qui ci sono ${MAX_RICETTE} ricette (Home Assistant non ne dà di più in una volta): le altre le trovi con la ricerca.`, `There are ${MAX_RICETTE} recipes here (Home Assistant doesn't give more at once): find the others with search.`)}</p>` : ""}
    ${L.length > mostra.length ? `<div class="cu1piu"><button class="btn sm" data-act="ckPiu">${t(`Mostra altre ${Math.min(48, L.length - mostra.length)}`, `Show ${Math.min(48, L.length - mostra.length)} more`)} (${L.length - mostra.length})</button></div>` : ""}`, { cls: "cu1rb" });
}

/* ---------- ✏️ scelte della casa (amministratori) ---------- */
function cardModifica() {
  if (!UI.edit || !isAdmin()) return "";
  const V = vociOk(), Ls = (() => { try { return listeSpesa(); } catch { return []; } })(), ls = listaSpesa();
  const mealie = V.length > 1 ? `<label class="fld1"><span>🍳 ${t("Quale Mealie", "Which Mealie")}</span><select data-chg="ckEntry">${V.map(v => `<option value="${esc(v.id)}" ${v.id === entry() ? "selected" : ""}>${esc(v.nome)}</option>`).join("")}</select></label>` : "";
  const spesa = Ls.length > 1 ? `<label class="fld1"><span>🛒 ${t("Lista della spesa per gli ingredienti", "Shopping list for the ingredients")}</span><select data-chg="ckSpesa">
      <option value="" ${!Ls.includes(C().spesa) ? "selected" : ""}>✨ ${t("Automatica", "Automatic")}: ${esc(ls ? nm(ls) : "—")}</option>${Ls.map(id => `<option value="${esc(id)}" ${C().spesa === id ? "selected" : ""}>${esc(nm(id))}</option>`).join("")}</select></label>
    <p class="small muted cu1nt">${t("«Automatica»: la lista che ogni dispositivo mostra in Home, se è della spesa.", "«Automatic»: the list each device shows on Home, if it's a shopping list.")}</p>`
    : `<p class="small muted cu1nt">🛒 ${ls ? t("Gli ingredienti vanno in ", "Ingredients go to ") + "«" + esc(nm(ls)) + "»." : t("Non c'è ancora una lista della spesa: aggiungine una in Home Assistant (per esempio «Lista della spesa») e qui compare «Ingredienti nella spesa».", "There's no shopping list yet: add one in Home Assistant (for example «Shopping list») and «Ingredients to shopping» shows up here.")}</p>`;
  const casa = `<label class="fld1"><span>🧂 ${t("Sempre in casa", "Always at home")}</span><input type="text" maxlength="400" data-chg="ckCasa" value="${esc(C().casa ?? CASA0())}" placeholder="${esc(CASA0())}"></label>
    <p class="small muted cu1nt">${t("Separate da virgole. Negli ingredienti di una ricetta queste partono senza spunta, così non finiscono nella spesa (le puoi sempre spuntare).", "Separated by commas. In a recipe's ingredients these start unticked, so they don't end up on the shopping list (you can always tick them).")}</p>`;
  const nota = FOTO_NO ? `<div class="note1">📷 ${t("Per vedere le foto delle ricette riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia): l'aggiornamento ha aggiunto la parte che le prende da Mealie.", "To see the recipe photos restart Home Assistant (Settings → System → ⏻ Restart): the update added the part that fetches them from Mealie.")}</div>` : "";
  return card("✏️ " + t("Cucina", "Kitchen"), `<div class="cu1ed">${mealie}${spesa}${casa}${nota}</div>`, { cls: "cu1edc" });
}
CHG.ckEntry = el => cambia(l => { l.cucina = { ...(l.cucina || {}), entry: el.value }; }, "🍳 " + (vociOk().find(v => v.id === el.value)?.nome || "Mealie"));
CHG.ckSpesa = el => cambia(l => { const c = l.cucina = { ...(l.cucina || {}) }; if (el.value) c.spesa = el.value; else delete c.spesa; if (!Object.keys(c).length) delete l.cucina; }, "🛒 " + (el.value ? nm(el.value) : t("Automatica", "Automatic")));
CHG.ckCasa = el => { const v = el.value.replace(/\s+/g, " ").trim().slice(0, 400);
  cambia(l => { const c = l.cucina = { ...(l.cucina || {}) }; if (!v || v === CASA0()) delete c.casa; else c.casa = v; if (!Object.keys(c).length) delete l.cucina; }, "🧂 " + t("Salvato", "Saved")); };

/* ================= pagina ================= */
function pagina() {
  const R = ricetteDato(), P = pianiDato();
  if (!R.v && !P.v) {
    const e = R.err || P.err;
    return `<div class="cu1">${card("🍳 " + t("Cucina", "Kitchen"), e ? `<div class="cu1err">⚠️ ${esc(erroreTesto(e))} <button class="btn sm" data-act="ckRiprova">↻ ${t("Riprova", "Retry")}</button></div>`
      : `<div class="empty"><span class="cu1spin" aria-hidden="true"></span> ${t("Carico menu e ricette da Mealie…", "Loading menu and recipes from Mealie…")}</div>`)}${cardModifica()}</div>`;
  }
  const o = oggi(), err = P.err && !P.v ? `<div class="cu1err">⚠️ ${esc(erroreTesto(P.err))} <button class="btn sm" data-act="ckRiprova">↻ ${t("Riprova", "Retry")}</button></div>` : "";
  return `<div class="cu1">${err}<div class="cu1gg">${giorno(o, t("Oggi a tavola", "On the table today"), "hero")}${giorno(piu(o, 1), t("Domani", "Tomorrow"))}</div>
    ${settimana()}${ricettario()}${cardModifica()}</div>`;
}

/* ================= fogli: ricetta e «scegli» ================= */
let SCH = null;   // { slug, sel: Set | null, d, t }
function schedaRicetta() {
  if (!SCH) return "";
  const D = dettaglio(SCH.slug), base = (ricette() || []).find(x => x.slug === SCH.slug) || (piani() || []).map(ricettaDi).find(x => x?.slug === SCH.slug);
  const r = D.v || base;
  if (!r) return `<div class="sh-head"><h3>🍳 ${t("Ricetta", "Recipe")}</h3><button class="x" data-act="sheetClose">×</button></div>${D.err ? `<div class="cu1err">⚠️ ${esc(erroreTesto(D.err))}</div>` : `<div class="empty"><span class="cu1spin" aria-hidden="true"></span> ${t("Carico la ricetta…", "Loading the recipe…")}</div>`}`;
  const ing = D.v?.ingredients || null, passi = D.v?.instructions || [], nu = D.v?.nutrition || {};
  if (ing && !SCH.sel) SCH.sel = new Set(ing.map((x, i) => [x, i]).filter(([x]) => testoIng(x) && !sempreInCasa(testoIng(x))).map(([, i]) => i));
  const pz = porzioni(r), tm = [["🔪", t("preparazione", "prep"), minuti(r, "prep")], ["🔥", t("cottura", "cooking"), minuti(r, "perform")], ["⏱", t("in tutto", "total"), minuti(r, "total")]].filter(x => x[2]);
  const NU = [["calories", t("kcal", "kcal"), ""], ["protein_content", t("proteine", "protein"), "g"], ["carbohydrate_content", t("carboidrati", "carbs"), "g"], ["fat_content", t("grassi", "fat"), "g"],
    ["fiber_content", t("fibre", "fibre"), "g"], ["sugar_content", t("zuccheri", "sugar"), "g"]].filter(([k]) => nu[k] != null && String(nu[k]).trim() !== "" && String(nu[k]) !== "0");
  const nv = v => { const s = String(v).trim(); return /^\d+([.,]\d+)?$/.test(s) ? (+s.replace(",", ".")).toLocaleString(LOC, { maximumFractionDigits: 1 }) : s; };
  const ls = listaSpesa(), n = SCH.sel?.size || 0, oggi0 = oggi();
  const sezIng = !D.v ? (D.err ? `<div class="cu1err">⚠️ ${esc(erroreTesto(D.err))}</div>` : `<div class="small muted"><span class="cu1spin" aria-hidden="true"></span> ${t("Carico ingredienti e passaggi…", "Loading ingredients and steps…")}</div>`)
    : !ing.length ? `<div class="small muted">${t("Questa ricetta non ha ingredienti in Mealie.", "This recipe has no ingredients in Mealie.")}</div>`
    : `<div class="cu1in">${ing.map((x, i) => { const tx = testoIng(x), on = SCH.sel.has(i);
        return `${x.title ? `<div class="cu1ih">${esc(x.title)}</div>` : ""}${tx ? `<button class="${on ? "on" : ""}" data-act="ckIng" data-v="${i}" role="checkbox" aria-checked="${on}"><i aria-hidden="true"></i><span>${esc(tx)}</span></button>` : ""}`; }).join("")}</div>
      ${ls ? `<div class="cu1sp"><button class="btn pri" data-act="ckSpesa" ${n ? "" : "disabled"}>🛒 ${n ? t(`Metti ${n} ${n === 1 ? "ingrediente" : "ingredienti"} nella spesa`, `Put ${n} ingredient${n === 1 ? "" : "s"} on the shopping list`) : t("Spunta cosa comprare", "Tick what to buy")}</button>
          <button class="btn sm" data-act="ckIngTutti">${n === ing.filter(x => testoIng(x)).length ? t("Nessuno", "None") : t("Tutti", "All")}</button></div>
        <p class="small muted cu1nt">${t(`Va in «${esc(nm(ls))}». `, `Goes to «${esc(nm(ls))}». `)}${t("Le cose sempre in casa (sale, olio…) partono senza spunta; quelle già in lista non si ripetono.", "Things always at home (salt, oil…) start unticked; items already on the list aren't repeated.")}</p>`
        : `<p class="small muted cu1nt">🛒 ${t("Per mettere gli ingredienti nella spesa serve una lista della spesa in Home Assistant (per esempio «Lista della spesa»).", "To put ingredients on the shopping list you need a shopping list in Home Assistant (for example «Shopping list»).")}</p>`}`;
  const dove = SCH.d || ymd(oggi0), cosa = SCH.t || (new Date().getHours() < 15 ? "lunch" : "dinner");
  return `<div class="sh-head"><div><h3>${esc(r.name)}</h3><div class="small muted">${[...tm.map(([ic, k, m]) => `${ic} ${durataTx(m)} ${k}`), pz ? "🍽️ " + t(`${pz} porzion${pz === 1 ? "e" : "i"}`, `${pz} serving${pz === 1 ? "" : "s"}`) : ""].filter(Boolean).map(esc).join(" · ")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="cu1rt">${foto(r, "xl")}${r.description ? `<p>${esc(r.description)}</p>` : ""}</div>
    ${(r.tags || []).length ? `<div class="cu1tg sm">${r.tags.slice(0, 12).map(x => `<span>${esc(x.name)}</span>`).join("")}</div>` : ""}
    ${NU.length ? `<div class="fl1">📊 ${t("Valori nutrizionali per porzione", "Nutrition per serving")}</div><div class="cu1nu">${NU.map(([k, n1, u]) => `<div><b>${esc(nv(nu[k]))}${u && /^\d/.test(String(nu[k]).trim()) && !/[a-z]/i.test(String(nu[k])) ? `<small>${u}</small>` : ""}</b><span>${esc(n1)}</span></div>`).join("")}</div>` : ""}
    <div class="fl1">🧺 ${t("Ingredienti", "Ingredients")}</div>${sezIng}
    ${haServ("set_mealplan") ? `<div class="fl1">📅 ${t("Metti nel menu", "Add to the menu")}</div>
    <div class="cu1mm"><select id="cu1md" aria-label="${esc(t("Giorno", "Day"))}">${Array.from({ length: 7 }, (_, i) => piu(oggi0, i)).map(d => `<option value="${ymd(d)}" ${ymd(d) === dove ? "selected" : ""}>${esc(grande(giornoTx(d)))}</option>`).join("")}</select>
      <select id="cu1mt" aria-label="${esc(t("Pasto", "Meal"))}">${TIPI().map(([k, ic, n1]) => `<option value="${k}" ${k === cosa ? "selected" : ""}>${ic} ${esc(n1)}</option>`).join("")}</select>
      <button class="btn warm" data-act="ckMettiR">📅 ${t("Aggiungi", "Add")}</button></div>` : ""}
    ${passi.length ? `<div class="fl1">👩‍🍳 ${t("Preparazione", "Method")}</div><ol class="cu1ps">${passi.map(p => `<li>${p.title ? `<b>${esc(p.title)}</b> ` : ""}${esc(p.text || "")}</li>`).join("")}</ol>` : ""}
    ${r.original_url && /^https?:\/\//i.test(r.original_url) ? `<a class="btn sm cu1or" href="${esc(r.original_url)}" target="_blank" rel="noopener">🔗 ${t("Ricetta originale", "Original recipe")}</a>` : ""}`;
}
let PICK = null;   // { d, t, q }
function schedaScegli() {
  if (!PICK) return "";
  const d = daYmd(PICK.d), [, ic, n] = tipo(PICK.t), L = filtrate(PICK.q, "").slice(0, 80), R = ricette();
  return `<div class="sh-head"><div><h3>${ic} ${esc(n)} · ${esc(giornoTx(d))}</h3><div class="small muted">${t("Tocca una ricetta per metterla nel menu.", "Tap a recipe to add it to the menu.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="cu1tp" role="group" aria-label="${esc(t("Pasto", "Meal"))}">${TIPI().map(([k, ic1, n1]) => `<button class="${k === PICK.t ? "on" : ""}" data-act="ckTipo" data-v="${k}" aria-pressed="${k === PICK.t}">${ic1} ${esc(n1)}</button>`).join("")}</div>
    <div class="cu1bar"><input id="cu1q2" class="cu1q" type="search" autocomplete="off" value="${esc(PICK.q)}" placeholder="🔍 ${esc(t("Cerca…", "Search…"))}" aria-label="${esc(t("Cerca una ricetta", "Search a recipe"))}">
      ${haServ("set_random_mealplan") ? `<button class="btn warm" data-act="ckCaso" data-d="${PICK.d}" data-t="${PICK.t}">🎲 ${t("A caso", "Random")}</button>` : ""}</div>
    ${!R ? `<div class="empty"><span class="cu1spin" aria-hidden="true"></span> ${t("Carico le ricette…", "Loading recipes…")}</div>`
      : L.length ? `<div class="cu1pk">${L.map(r => { const m = minuti(r, "total");
        return `<button data-act="ckMetti" data-v="${esc(r.recipe_id)}">${foto(r, "sm")}<span class="tx"><b>${esc(r.name)}</b><small>${m ? "⏱ " + durataTx(m) : "&nbsp;"}</small></span><span class="pl" aria-hidden="true">＋</span></button>`; }).join("")}</div>`
      : `<div class="empty">${t("Nessuna ricetta trovata.", "No recipes found.")}</div>`}
    <div class="fl1">📝 ${t("Oppure una nota", "Or a note")}</div>
    <div class="cu1bar"><input id="cu1nota" class="cu1q" type="text" maxlength="120" enterkeyhint="done" autocomplete="off" placeholder="${esc(t("Pizza da asporto, avanzi, fuori a cena…", "Takeaway pizza, leftovers, eating out…"))}" aria-label="${esc(t("Nota", "Note"))}">
      <button class="btn" data-act="ckNota" aria-label="${esc(t("Aggiungi la nota", "Add the note"))}">＋</button></div>`;
}

/* ================= comandi ================= */
let LAVORA = false;
async function chiama(service, data, msg) {
  const e = entry(); if (!e) return false;
  try { await svcResp("mealie", service, { config_entry_id: e, ...data }); if (msg) toast(msg); return true; }
  catch (err) { console.warn("nduja cucina", service, err); toast(erroreTesto(err), true); return false; }
  finally { ricarica(); }
}
const doveTx = (d, k) => tipo(k)[2].toLowerCase() + t(" di ", " for ") + giornoTx(daYmd(d));
async function metti(data, nome) {
  if (LAVORA) return; LAVORA = true;
  try { if (await chiama("set_mealplan", data, `📅 ${nome} → ${doveTx(data.date, data.entry_type)}`)) closeSheet(); } finally { LAVORA = false; }
}
/* delete_mealplan: l'id del piano è un numero; se Home Assistant lo vuole scritto come testo (o viceversa) riprovo nell'altro modo */
async function togli(id) {
  const e = entry(), p = (piani() || []).find(x => String(x.mealplan_id) === String(id)); if (!e) return;
  const prova = v => svcResp("mealie", "delete_mealplan", { config_entry_id: e, mealplan_id: v });
  try { try { await prova(p ? p.mealplan_id : id); } catch (err) { if (!/expected|invalid|not a valid|must be/i.test(String(err?.message || ""))) throw err; await prova(typeof p?.mealplan_id === "number" ? String(p.mealplan_id) : +id); }
    toast("✕ " + (p ? nomeDi(p) : t("Tolto", "Removed")) + t(" tolto dal menu", " removed from the menu"));
  } catch (err) { toast(erroreTesto(err), true); }
  finally { ricarica(); }
}
Object.assign(ACT, {
  ckRiprova: () => { MEM.clear(); render(); },
  ckApri: el => { const slug = el.dataset.v; if (!slug) return; SCH = { slug, sel: null, d: el.dataset.d || "", t: el.dataset.t || "" }; openSheet(schedaRicetta); },
  ckScegli: el => { PICK = { d: el.dataset.d || ymd(oggi()), t: el.dataset.t || "dinner", q: "" }; openSheet(schedaScegli); },
  ckTipo: el => { if (PICK) { PICK.t = el.dataset.v; render(); } },
  ckMetti: el => { const r = (ricette() || []).concat(cercaDato(norm(PICK?.q || "")).v || []).find(x => x.recipe_id === el.dataset.v); if (PICK) metti({ date: PICK.d, entry_type: PICK.t, recipe_id: el.dataset.v }, r?.name || t("Ricetta", "Recipe")); },
  ckNota: () => { const i = document.getElementById("cu1nota"), v = (i?.value || "").replace(/\s+/g, " ").trim(); if (!v) { toast(t("Scrivi la nota", "Write the note"), true); i?.focus(); return; } if (PICK) metti({ date: PICK.d, entry_type: PICK.t, note_title: v.slice(0, 120) }, "📝 " + v); },
  ckMettiR: () => { const d = document.getElementById("cu1md")?.value, k = document.getElementById("cu1mt")?.value, r = dettaglio(SCH?.slug).v || (ricette() || []).find(x => x.slug === SCH?.slug);
    if (d && k && r) metti({ date: d, entry_type: k, recipe_id: r.recipe_id }, r.name); },
  ckCaso: async el => {
    if (LAVORA) return; LAVORA = true; const d = el.dataset.d, k = el.dataset.t, e = entry();
    try { const r = await svcResp("mealie", "set_random_mealplan", { config_entry_id: e, date: d, entry_type: k });
      const nome = r?.mealplan?.recipe?.name || r?.recipe?.name; toast(`🎲 ${nome || t("Una ricetta a caso", "A random recipe")} → ${doveTx(d, k)}`); if (UI.sheet) closeSheet(); }
    catch (err) { toast(erroreTesto(err), true); }
    finally { LAVORA = false; ricarica(); }
  },
  ckTogli: el => { if (!sicuro(el, t("Togli?", "Remove?"))) return; togli(el.dataset.v); },
  ckTag: el => { UIC.tag = UIC.tag === el.dataset.v ? "" : el.dataset.v; UIC.n = 48; render(true); },
  ckPulisci: () => { UIC.q = ""; UIC.tag = ""; UIC.n = 48; const i = document.getElementById("cu1q"); if (i) i.value = ""; render(true); },
  ckPiu: () => { UIC.n += 48; render(true); },
  ckIng: el => { if (!SCH?.sel) return; const i = +el.dataset.v; SCH.sel.has(i) ? SCH.sel.delete(i) : SCH.sel.add(i); render(true); },
  ckIngTutti: () => { const ing = dettaglio(SCH?.slug).v?.ingredients; if (!ing || !SCH) return; const tutti = ing.map((x, i) => [x, i]).filter(([x]) => testoIng(x)).map(([, i]) => i);
    SCH.sel = SCH.sel?.size === tutti.length ? new Set() : new Set(tutti); render(true); },
  ckSpesa: async el => {
    const r = dettaglio(SCH?.slug).v, ls = listaSpesa(); if (!r || !SCH?.sel?.size || !ls) return;
    el.disabled = true;
    const testi = [...SCH.sel].sort((a, b) => a - b).map(i => testoIng(r.ingredients[i])).filter(Boolean);
    const res = await aggiungiVoci(ls, testi, { nota: t("per ", "for ") + r.name, salta: stessoIng });
    el.disabled = false;
    const a = res.aggiunte.length, g = res.gia.length;
    if (a) toast(`🛒 ${t(`${a} ${a === 1 ? "ingrediente" : "ingredienti"} in «${nm(ls)}»`, `${a} ingredient${a === 1 ? "" : "s"} on «${nm(ls)}»`)}${g ? t(` (${g} c'${g === 1 ? "era" : "erano"} già)`, ` (${g} already there)`) : ""}`, false, [t("Apri la lista", "Open the list"), () => { closeSheet(); go("liste"); }]);
    else if (g) toast("🛒 " + t("Erano già tutti nella lista", "They were all on the list already"));
    else if (res.errori) toast(t("Spesa non aggiornata", "Shopping list not updated"), true);
    render(true);
  },
});
let cercaT = null;
document.addEventListener("input", e => {
  if (e.target.id === "cu1q") { UIC.q = e.target.value; UIC.n = 48; clearTimeout(cercaT); cercaT = setTimeout(() => render(), 160); }
  if (e.target.id === "cu1q2" && PICK) { PICK.q = e.target.value; clearTimeout(cercaT); cercaT = setTimeout(() => render(), 160); }
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing && e.target.id === "cu1nota") { e.preventDefault(); ACT.ckNota(); }
  if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("cu1pi") && e.target.dataset.act === "ckApri") { e.preventDefault(); ACT.ckApri(e.target); }
});

/* ================= fuori dalla pagina ================= */
const mostra = () => haMealie() && !!voce();
/** pranzo e cena di oggi: { lunch: [piani], dinner: [piani] } (null finché il menu non è arrivato) */
function aTavola() {
  if (!mostra()) return null;
  const P = pianiDato(); if (!P.v) return null;
  const L = pianiDel(oggi());
  return { lunch: L.filter(p => p.entry_type === "lunch"), dinner: L.filter(p => p.entry_type === "dinner") };
}
/* scheda della Home: «🍽 Oggi a tavola» con pranzo e cena; un tocco apre la Cucina */
function homeCard() {
  const A = aTavola();
  const riga = (k, L) => { const [, ic, n] = tipo(k), p = L[0];
    return `<button class="cu1hr" data-act="go" data-id="cucina">${p ? (ricettaDi(p) ? foto(ricettaDi(p), "sm") : `<span class="cu1f sm nota" style="--h:${tinta(p.title)}"><i aria-hidden="true">📝</i></span>`) : `<span class="cu1f sm vuota"><i aria-hidden="true">${ic}</i></span>`}
      <span class="tx"><small>${ic} ${esc(n)}</small><b>${p ? esc(L.map(nomeDi).join(" · ")) : `<em>${t("niente in programma", "nothing planned")}</em>`}</b></span></button>`; };
  return `<section class="card cu1h"><div class="ch"><h2>🍽️ ${t("Oggi a tavola", "On the table today")}</h2><a data-act="go" data-id="cucina">${t("Cucina", "Kitchen")} ›</a></div>
    ${A ? `<div class="cu1hl">${riga("lunch", A.lunch)}${riga("dinner", A.dinner)}</div>` : `<div class="small muted">${pianiDato().err ? esc(erroreTesto(pianiDato().err)) : t("Carico il menu…", "Loading the menu…")}</div>`}</section>`;
}
HOME_EXTRA.cucina = { title: () => t("Oggi a tavola", "On the table today"), render: homeCard, show: mostra };
/** la riga del salvaschermo: «🍽 Pranzo: … · Cena: …» dalle 10 alle 21 (dopo le 15 solo la cena) */
VISTE.cucinaSS = () => {
  const h = new Date().getHours(); if (h < 10 || h >= 21) return "";
  const A = aTavola(); if (!A) return "";
  const parti = [h < 15 && A.lunch.length ? t("Pranzo: ", "Lunch: ") + A.lunch.map(nomeDi).join(", ") : "", A.dinner.length ? t("Cena: ", "Dinner: ") + A.dinner.map(nomeDi).join(", ") : ""].filter(Boolean);
  return parti.length ? "🍽️ " + parti.join(" · ") : "";
};

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Il menu di oggi e della settimana, il ricettario con le foto, una ricetta a caso e gli ingredienti che finiscono nella lista della spesa con un tocco.", "Today's and this week's menu, the recipe book with photos, a random recipe and ingredients that go on the shopping list with one tap."),
  serve: t("Mealie (il ricettario che installi tu, anche come app di Home Assistant) con l'integrazione ufficiale Mealie di Home Assistant.", "Mealie (the recipe manager you host, also as a Home Assistant app) with Home Assistant's official Mealie integration."),
  integ: ["mealie"],
  passi: [t("In Mealie apri il tuo profilo → «API Tokens» e crea un token.", "In Mealie open your profile → «API Tokens» and create a token."),
    t("In Home Assistant aggiungi l'integrazione Mealie con l'indirizzo di Mealie e il token: la pagina Cucina compare da sola.", "In Home Assistant add the Mealie integration with Mealie's address and the token: the Kitchen page shows up by itself.")],
  link: [[t("Aggiungi Mealie", "Add Mealie"), linkIntegrazione("mealie")]],
  anteprima: [["🍝", t("Pranzo: pasta e ceci", "Lunch: pasta and chickpeas"), "⏱ 45 min", "", null], ["🛒", t("5 ingredienti nella spesa", "5 ingredients to shopping"), "", "", null]],
  manca: () => !haMealie() };
page("cucina", { richiede: RICHIEDE, title: t("Cucina", "Kitchen"), short: t("Cucina", "Kitchen"), icon: "🍳", order: 40.6, editable: true,
  show: mostra, render: pagina });
