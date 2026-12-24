/* Elettrodomestici: lavatrice, asciugatrice, lavastoviglie, forno, frigo… Una scheda per elettrodomestico con
   stato (in funzione / finito / fermo), potenza adesso, consumo di oggi, ora di fine e la presa per accenderlo.
   Si trovano da soli dai nomi (anche se un elettrodomestico ha più dispositivi: presa smart + app del produttore);
   con ✏️ scegli tu nome, aspetto e qualsiasi sensore; con ＋ ne aggiungi di nuovi.
   Aspetto per fermo, in funzione e finito: le animazioni della plancia (disegni.js), le tue immagini o GIF (/local/…) oppure l'icona.
   Lo stesso aspetto compare nella pagina, nella scheda della Home e nella mappa (nella stanza della presa o del sensore). */
import { memoGen, memoVer, tutteLeEntita, S, REG, ACT, CHG, LAYOUT, UI, HOME_EXTRA, VISTE, AREAS, t, esc, nm, ok, val, attr, allEnts, deviceClass, watts, W, fnum, ago, hhmm, card, empty, page, svc, toast,
  openSheet, closeSheet, render, isAdmin, LOC, areaOf, go, ordina, domain, sGet, sSet, ws, idsDispositivo, durata, cached } from "../core.js";
import { casa, casaCambia } from "../casa.js";
import { ANN_EXTRA, automazioneAnnuncio, sceltaAnnunci, tutteCasse, nomeCassa, isAlexa, diGiorno, orariGiorno, ECHI, azioniParla, allinea as allineaAnnunci } from "../annunci.js";
import { TRASCINA } from "../trascina.js";
import { scegli, cambia, fileEsiste, indirizzoLocale } from "../edit.js";
import { disegno, DISEGNI, riconosci } from "../disegni.js";
import { oggi } from "./energia.js";
import { ciclo, inQuiete, valeCiclo, fineVera, nuovaCaduta, seguiElettro, CICLI_NOTI, POTENZE_EXTRA, SOGLIE, soglie, aggiornaAvvisiTelefono } from "../avvisi.js";
import { registra, tocca, schedeGrandi, em, quanto, articolo } from "../oggetti.js";
import { FASI, nomeFase, faseDa, sensoreFase, sensoreAvanzamento, percento, dettagli, stimaFase, stimabile, passi, opzioniFase, accesoTra, sogliaFase, SOGLIE_FASE } from "../fasi.js";

const TIPI = () => [
  ["lavatrice", /lavatric|washer|washing|lavabianch/i, "🧺", t("Lavatrice", "Washing machine")],
  ["asciugatrice", /asciugatric|dryer|tumble/i, "🌀", t("Asciugatrice", "Dryer")],
  ["lavastoviglie", /lavastovigl|dishwasher/i, "🍽️", t("Lavastoviglie", "Dishwasher")],
  ["forno", /forno|oven/i, "♨️", t("Forno", "Oven")],
  ["friggitrice", /friggitric|air.?fryer/i, "🍟", t("Friggitrice", "Air fryer")],
  ["frigo", /frigo|fridge|refrigerat|congelator|freezer/i, "🧊", t("Frigorifero", "Fridge")],
  ["microonde", /microonde|microwave/i, "📡", t("Microonde", "Microwave")],
  ["piano", /piano.?cottura|induzion|hob|cooktop/i, "🍳", t("Piano cottura", "Hob")],
  ["caffe", /caff[eè]|coffee|espresso/i, "☕", t("Macchina del caffè", "Coffee machine")],
  ["boiler", /boiler|scaldabagno|water.?heater/i, "🚿", t("Scaldabagno", "Water heater")],
];
const SCARTA = /internet|wrinkle|bubble|child|lock|led|light|luce|rssi|uptime|voltage|current|temperature|delta|saved|returned|powerenergy|signal|firmware|update/i;
const KEY = /(sensor|switch|binary_sensor)\./;

/* icone: tante emoji divise per gruppo, oppure un'immagine/GIF tua (/local/…) */
const ICONE = [
  ["🧺", "🫧", "🌀", "👕", "👖", "🧦", "🧼", "🧴", "🪣", "🧽"],
  ["🍽️", "🥣", "🍳", "♨️", "🔥", "🍕", "🍞", "🥐", "🍟", "🍗", "🥘", "🍲", "🥟", "🧇"],
  ["☕", "🫖", "🍵", "🥤", "🧃", "🍹", "🧊", "🥶", "❄️", "🍦"],
  ["🔌", "⚡", "💡", "🔋", "📺", "🖥️", "💻", "🎮", "🔊", "📡", "🖨️", "📠"],
  ["🚿", "🛁", "💧", "🌡️", "🔆", "💨", "🌬️", "🧯", "🪴", "🌱", "🐟", "🐶"],
  ["🤖", "🧹", "🪒", "💇", "🧖", "🏋️", "🚗", "🛵", "🚲", "⛽", "🔧", "🛠️"],
];
/** animazione quando è in funzione: scelta, altrimenti quella adatta al tipo */
const ANIM = () => [["auto", t("Automatica", "Automatic")], ["gira", t("Gira", "Spin")], ["vibra", t("Vibra", "Shake")], ["pulsa", t("Pulsa", "Pulse")], ["salta", t("Salta", "Bounce")], ["fumo", t("Vapore", "Steam")], ["no", t("Nessuna", "None")]];
const animDi = a => a.anim && a.anim !== "auto" ? a.anim : /lavatric|asciugat|wash|dry/i.test(a.id + a.nome) || ["🧺", "🌀", "🫧"].includes(a.icona) ? "gira"
  : /lavastov|dish|friggit|fryer|frull/i.test(a.id + a.nome) ? "vibra" : /forno|oven|piano|caff|coffee|boiler|scald|bollit/i.test(a.id + a.nome) ? "fumo" : "pulsa";
const immagine = v => /^(\/|https?:)/.test(v || "");
export const icona = (a, on) => `<span class="api1 ${on && animDi(a) !== "no" ? "an-" + animDi(a) : ""}">${immagine(a.icona) ? `<img src="${esc(a.icona)}" alt="">` : esc(a.icona || "🔌")}</span>`;

/* ---------- aspetto: animazioni della plancia, le tue immagini per ogni momento, oppure l'icona ---------- */
const MOMENTI = () => [["idle", t("Fermo", "Idle")], ["on", t("In funzione", "Running")], ["done", t("Finito", "Done")]];
const momento = k => k === "on" ? "on" : k === "done" ? "done" : "idle";
/** come si mostra: quello scelto con ✏️; altrimenti le animazioni della plancia per i tipi che riconosco e l'icona per gli altri.
    Chi aveva già messo una sua immagine o un'animazione nell'icona la ritrova com'era. */
export function aspettoDi(a) {
  if (["plancia", "immagini", "icona"].includes(a.aspetto)) return a.aspetto;
  if (immagine(a.icona) || (a.anim && a.anim !== "auto")) return "icona";
  return riconosci(a) ? "plancia" : "icona";
}
const disegnoDi = a => DISEGNI().some(([k]) => k === a.disegno) ? a.disegno : riconosci(a) || "presa";
/** la tua immagine per quel momento; se manca (o il file non c'è) uso quella di «fermo», o la prima che c'è */
const immagineDi = (a, k) => { const I = a.img || {}; return [I[k], I.idle, I.on, I.done].find(u => u && fileEsiste(u) !== "no") || ""; };
/** l'elettrodomestico disegnato nel momento k (on, done, idle); key distingue i disegni nella stessa pagina; cls: md, sm, xs */
export function vista(a, k, key, cls = "", f) {
  k = momento(k);
  let m = aspettoDi(a);
  if (m === "immagini" && !immagineDi(a, k)) m = riconosci(a) || a.disegno ? "plancia" : "icona";   // nessuna immagine: non lascio il vuoto
  if (m === "immagini") return `<span class="apv1 ${cls}"><img src="${esc(immagineDi(a, k))}" alt="">${k === "done" && immagineDi(a, k) !== a.img?.done ? `<b class="apok1">✓</b>` : ""}</span>`;
  /* in funzione: la fase sceglie l'animazione (cestello lento o veloce, acqua, resistenza, vapore…) */
  if (m === "plancia") return `<span class="apv1 ${cls}">${disegno(disegnoDi(a), k, key + (a.id || ""), k === "on" ? classiFase(f === undefined ? faseDi(a) : f) : "")}</span>`;
  return `<span class="apv1 ico2 ${cls}">${icona(a, k === "on")}</span>`;
}
/** elettrodomestici trovati da soli: per ogni tipo raccolgo i sensori di tutte le entità che lo nominano */
/* le entità di ogni tipo si cercano solo quando cambiano le entità di casa (memoGen), non a ogni ridisegno */
const trovati = memoGen(() => {
  const out = [], tutte = tutteLeEntita();
  for (const [k, re, ic, nome] of TIPI()) {
    const E = tutte.filter(id => KEY.test(id) && re.test(id + " " + nm(id)) && !REG[id]?.hidden && REG[id]?.cat == null);
    if (!E.length) continue;
    const pw = E.filter(id => id.startsWith("sensor.") && deviceClass(id) === "power" && !SCARTA.test(id));
    const en = E.filter(id => isEnergia(id) && !SCARTA.test(id));
    /* lo stato del produttore: prima quello della macchina (machine state, operation state), mai diagnosi, connessione o allarmi (0.8.15) */
    const stOrd = id => (/machine.?state|operation.?state|operating.?state|stato.?macchina/i.test(id + " " + nm(id)) ? 0 : 1) + (/diagnos|avvio|connession|connection|alarm|allarm|codice|error|cloud|reminder|promemoria/i.test(id + " " + nm(id)) ? 5 : 0);
    const st = E.filter(id => id.startsWith("sensor.") && /machine_state|operation_state|operating_state|stato|status|run_state/i.test(id)).sort((x, y) => stOrd(x) - stOrd(y));
    const fine = E.filter(id => id.startsWith("sensor.") && (deviceClass(id) === "timestamp" && /complet|fine|end|finish/i.test(id) || /remaining|residuo|time_left/i.test(id)));
    const sw = E.filter(id => id.startsWith("switch.") && !SCARTA.test(id));
    if (!pw.length && !st.length && !sw.length) continue;
    out.push({ k, ic, nome, pw, en, st, fine, sw });
  }
  return out;
});
const automatici = memoVer(() => {
  const out = [];
  for (const { k, ic, nome, pw, en, st, fine, sw } of trovati()) {
    const best = L => L.find(id => ok(id) && (W(id) || 0) > 0) || L.find(ok) || L[0] || null;
    /* il contatore di energia lo cerca energiaDi (anche sullo stesso dispositivo della presa): niente energy = ✨ automatico */
    out.push({ id: k, nome, icona: ic, power: best(pw), status: st[0] || null, end: fine[0] || null, switch: [...sw].sort((a, b) => a.length - b.length)[0] || null });
  }
  return out;
});
/* ---------- 📊 contatore di energia (0.8.11, #19) ----------
   Prima lo cercavo solo tra i sensori con il nome dell'elettrodomestico e con device_class «energy»: il contatore della presa («Shelly Plug S Energia»,
   «ENERGY Today» di Tasmota, in Wh, o con state_class «total» e last_reset) spesso non lo nomina, e senza device_class restava fuori.
   Ora cerco anche sullo stesso dispositivo della presa e del sensore di potenza, riconosco anche l'unità (Wh, kWh, MWh) e scarto ieri, immessa, costi.
   In ✏️ si sceglie ✨ automatico (energy assente), un sensore, oppure 🚫 nessuno (energy: "none"). */
const isEnergia = id => id.startsWith("sensor.") && (deviceClass(id) === "energy" || /^(k|m)?wh$/i.test(String(attr(id, "unit_of_measurement") || "")));
const ENERGIA_NO = /yesterday|ieri|(^|[^a-z])(last|previous|prev|precedente|scors[oa]|passat[oa])([^a-z]|$)|returned|export|immess|immission|restituit|produz|production|generat|feed.?in|(^|[^a-z])cost|costo|price|prezzo|tariff|forecast|previs|stimat|estimat/i;
const PERIODO = /(^|[^a-z])(today|oggi|daily|giorno|giornalier[oa]|day|week|settiman[ae]|month|mese|mensile|year|anno|annuale)([^a-z]|$)/i;
/** il contatore più adatto: prima quelli con le statistiche (state_class total o total_increasing), poi quelli «di sempre», poi «di oggi» */
const punteggio = id => (["total", "total_increasing"].includes(attr(id, "state_class")) ? 4 : 0) + (ok(id) ? 2 : 0) + (!PERIODO.test(id + " " + nm(id)) ? 1 : /today|oggi|daily|giorn|day/i.test(id + " " + nm(id)) ? .5 : 0);
const energieAuto = memoGen(() => new Map());
export function energiaAuto(a) {
  const k = [a.id, a.power, a.switch, a.status].join("|"), M = energieAuto(); if (M.has(k)) return M.get(k);
  const D = new Set([a.power, a.switch, a.status].filter(x => x && S[x]).map(x => REG[x]?.device).filter(Boolean));
  const L = [...[...D].flatMap(d => idsDispositivo(d)), ...(trovati().find(x => x.k === a.id)?.en || [])]
    .filter((id, i, T) => T.indexOf(id) === i && isEnergia(id) && !REG[id]?.hidden && !ENERGIA_NO.test(id + " " + nm(id)));
  const r = L.sort((x, y) => punteggio(y) - punteggio(x))[0] || null;
  M.set(k, r); return r;
}
/** il contatore di energia dell'elettrodomestico: quello scelto in ✏️, altrimenti quello trovato da solo; null se 🚫 nessuno */
export const energiaDi = a => a.energy === "none" ? null : a.energy && S[a.energy] ? a.energy : energiaAuto(a);
/** gli elettrodomestici, nell'ordine scelto trascinando le schede in ✏️ Modifica (LAYOUT.ordine.elettrodomestici) */
const elenco = memoVer(() => ordina(Array.isArray(LAYOUT.appliances) ? LAYOUT.appliances : automatici(), "elettrodomestici", a => a.id));
TRASCINA.elettrodomestici = { nome: id => elenco().find(a => a.id === id)?.nome || "",
  salva: ({ ids }) => cambia(l => { const o = l.ordine?.elettrodomestici || []; l.ordine = { ...(l.ordine || {}), elettrodomestici: [...ids, ...o.filter(x => !ids.includes(x))] }; }) };
POTENZE_EXTRA.push(() => elenco().map(a => a.power).filter(Boolean));
/* «ha finito» non ha senso per frigo e congelatore (il compressore si accende e spegne da solo): lì l'avviso parte spento, e niente «ultimo ciclo» */
const continuo = a => /frigo|fridge|freez|congel|refrigerat/i.test(a.id + " " + (a.nome || ""));
const avvisoDi = a => a.avviso ?? !continuo(a);
SOGLIE.push(id => { const a = elenco().find(x => x.power === id); return a && { threshold: a.threshold || 10, fineW: a.fineW, fineMin: a.fineMin, cicloMin: a.cicloMin, quiete: a.quiete, fineOre: a.fineOre != null ? oreFinito(a) : null, avviso: avvisoDi(a) }; });
/** per quante ore resta «Finito» (anche decimali: 0,5 = mezz'ora; 0 = non mostrarlo) */
const oreFinito = a => { const v = parseFloat(String(a.fineOre ?? 3).replace(",", ".")); return isNaN(v) || v < 0 ? 3 : v; };

/* stato: dal sensore di stato del produttore, altrimenti dal consumo */
const ATTIVO = /run|running|on\b|wash|dry|rins|spin|cook|heat|bake|active|in.?corso|lavaggio|asciug|cottura|funzion/i;
const FERMO = /stop|off|idle|ready|none|pausa|pause|finish|end|complet|standby|ferm/i;
/** quando ha finito l'ultimo ciclo (ms): dai dati di Home Assistant (analisi), aggiornato da questo browser per quello che è successo dopo */
const finitoAlle = a => a.power ? ciclo(a.power).fine || analisi(a)?.stato?.fine || 0 : 0;
function stato(a) {
  const w = a.power && ok(a.power) ? W(a.power) : null, soglia = a.threshold || 10;
  if (a.power) analisi(a);   // fa partire (o rinfresca ogni 5 minuti) il calcolo dei cicli dai dati di Home Assistant
  const s = a.status && ok(a.status) ? String(S[a.status].state) : null;
  /* dopo «Finito», nei minuti di quiete, i picchi brevi (antipiega…) non lo rimettono «in funzione» finché non lavora davvero per «Ciclo più breve» */
  const picco = w != null && w > soglia && !inQuiete(a.power);
  const acceso = s ? ATTIVO.test(s) && !FERMO.test(s) || picco : picco;
  if (acceso) return { k: "on", n: t("In funzione", "Running"), w };
  const fine = finitoAlle(a);
  if (fine && Date.now() - fine < oreFinito(a) * 3600e3) return { k: "done", n: t("Finito", "Done") + " · " + ago(new Date(fine).toISOString()), w };
  if (a.switch && S[a.switch]?.state === "off") return { k: "off", n: t("Spento", "Off"), w };
  /* «idle», «ready», «stop» del produttore: «Fermo» (prima si vedeva la parola inglese) */
  return { k: "idle", n: s && !/^none$/i.test(s) && !FERMO.test(s) ? s.replace(/_/g, " ") : t("Fermo", "Idle"), w };
}
function quandoFinisce(a) {
  if (!a.end || !ok(a.end)) return null;
  const v = S[a.end].state;
  if (deviceClass(a.end) === "timestamp" || /^\d{4}-\d\d-\d\dT/.test(v)) { const d = new Date(v); return d > Date.now() ? t("finisce alle ", "ends at ") + hhmm(d) : null; }
  const n = parseFloat(v); if (isNaN(n) || n <= 0) return null;
  const u = String(attr(a.end, "unit_of_measurement") || "min").toLowerCase(), min = u.startsWith("h") ? n * 60 : u.startsWith("s") ? n / 60 : n;
  return t("mancano ", "") + (min >= 60 ? Math.floor(min / 60) + " h " + Math.round(min % 60) + " min" : Math.round(min) + " min") + t("", " left");
}

/* ---------- 🧼 sanificazione di lavatrice e lavastoviglie (0.8.2, #6) ----------
   Ogni N lavaggi o ogni N giorni (regolabili in ✏️, 0 = non usare) gli Avvisi ricordano «fai un lavaggio di sanificazione»; «Fatto» azzera.
   Il conteggio sta nei dati della casa (sezione «elettro»: uguale su tutti i dispositivi, lo aggiorna e lo azzera chiunque) e si fa dalla potenza
   registrata da Home Assistant (statistiche ogni 5 minuti, altrimenti la cronologia), con le stesse soglie di «in funzione» e «ha finito»:
   così contano anche i lavaggi fatti a plancia chiusa, purché qualcuno la apra almeno una volta ogni 10 giorni (quanto Home Assistant tiene
   di solito quei dati). Senza un sensore di potenza contano solo i giorni.
   dati.sanif[id elettrodomestico] = { da: ultima sanificazione (ms), cicli, fino: lavaggi contati fino a qui (ms), prima?: { da, cicli, fino } (per «Annulla») } */
const SAN = "elettro", GIORNO = 864e5, MIN = 6e4;
const sanOn = a => a.sanif?.on ?? ["lavatrice", "lavastoviglie"].includes(riconosci(a) || "");
const sanCfg = a => ({ cicli: Math.max(0, Math.round(a.sanif?.cicli ?? 30)), giorni: Math.max(0, Math.round(a.sanif?.giorni ?? 30)) });
const sanRec = a => { const c = casa(SAN); return c?.stato === "ok" ? c.dati?.sanif?.[a.id] || null : undefined; };
/** a che punto è: { r, cicli, giorni, cfg, pct (0–1), tocca (va fatta) } oppure null (spenta o dati non ancora arrivati) */
function sanStato(a) {
  if (!sanOn(a)) return null;
  const r = sanRec(a); if (r === undefined) return null;
  const cfg = sanCfg(a), cicli = r?.cicli || 0, giorni = r ? Math.floor((Date.now() - r.da) / GIORNO) : 0;
  const q = [cfg.cicli && a.power ? cicli / cfg.cicli : 0, cfg.giorni ? giorni / cfg.giorni : 0];
  return { r, cicli, giorni, cfg, pct: Math.min(1, Math.max(...q)), tocca: !!r && ((cfg.cicli > 0 && !!a.power && cicli >= cfg.cicli) || (cfg.giorni > 0 && giorni >= cfg.giorni)) };
}
/** cicli finiti in una serie di campioni [{ t, hi, lo, me }] (hi: il valore più alto del tratto, lo: il più basso, me: la media; per la cronologia
    sono lo stesso valore, che resta fino al campione dopo), con le soglie di avvisi.js ({ on, off, min, ciclo, quiete }).
    Un tratto sopra «In funzione» fa partire (o continuare) un'attività; finisce quando resta sotto «Ha finito» per i minuti scelti. È un ciclo se dura
    almeno «Ciclo più breve»; nei minuti di quiete dopo un ciclo (ultimo) solo se ha lavorato davvero (media sopra la soglia) per «Ciclo più breve»:
    così i giri antipiega dopo il lavaggio non sono cicli nuovi e non spostano l'ora di fine (0.8.11, #19).
    Prima un tratto di 5 minuti con un picco e un calo chiudeva subito l'attività: un lavaggio con le pause tra un giro e l'altro non contava.
    → { fini: [ms], inCorso: inizio dell'attività non ancora finita o 0, cicli: [{ on, fine, att }], stato: { on, low, att, fine, ini, alto } } */
export function cicliFiniti(C, g, ora = Date.now(), ultimo = 0) {
  let on = 0, low = 0, att = 0, ini = 0, alto = false, cad = [], qd = ultimo; const fini = [], cicli = [], gq = { ...g, quiete: g.quiete ?? 60 };
  for (let i = 0; i < C.length; i++) {
    const { t: ti, hi, lo } = C[i], me = C[i].me ?? hi, fine = Math.max(ti, i + 1 < C.length ? C[i + 1].t : ora);
    alto = hi > g.on;
    if (alto) { if (!on) { on = ti; att = 0; cad = []; } low = 0; if (me > g.on) att += fine - ti; }
    else if (on && lo < g.off && !low) { low = ti; cad = nuovaCaduta(cad, ti, att, g); }
    if (on && low && fine - low >= g.min * MIN) {
      const f = fineVera(cad, att, low, g);   // i primi giri antipiega non spostano la fine
      if (valeCiclo(on, f, att, qd, gq)) { fini.push(f); cicli.push({ on, fine: f, att }); ultimo = f; ini = on; qd = f; }
      else if (ultimo) qd = low;   // un movimento breve dopo «ha finito»: la quiete continua da qui
      on = 0; low = 0; att = 0; cad = [];
    }
  }
  return { fini, inCorso: on, cicli, stato: { on, low, att, fine: ultimo, ini, alto, cad, qd } };
}
const inVolo = new Set(), ultimo = {};
const tempo = x => typeof x === "number" ? x : Date.parse(x);
/** statistiche ogni 5 minuti di un sensore di potenza (W) tra da e a: [{ t, hi, lo, me }] (vuoto se Home Assistant non le ha) */
async function stat5(id, da, a = Date.now()) {
  const k = String(attr(id, "unit_of_measurement") || "").toLowerCase() === "kw" ? 1000 : 1;
  const r = await ws({ type: "recorder/statistics_during_period", start_time: new Date(da).toISOString(), end_time: new Date(a).toISOString(), statistic_ids: [id], period: "5minute", types: ["max", "mean", "min"] });
  return (r?.[id] || []).map(x => ({ t: tempo(x.start), hi: (x.max ?? x.mean) * k, lo: (x.min ?? x.mean) * k, me: x.mean != null ? x.mean * k : undefined }))
    .filter(x => x.hi != null && x.lo != null && !isNaN(x.hi) && !isNaN(x.t)).sort((x, y) => x.t - y.t);
}
/** cronologia di un sensore di potenza (W) tra da e a: [{ t, hi, lo, me }] con lo stesso valore (resta fino al campione dopo) */
async function storia(id, da, a = Date.now()) {
  const k = String(attr(id, "unit_of_measurement") || "").toLowerCase() === "kw" ? 1000 : 1;
  const h = await ws({ type: "history/history_during_period", start_time: new Date(da).toISOString(), end_time: new Date(a).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false });
  return (h?.[id] || []).map(x => { const v = parseFloat(x.s) * k; return { t: (x.lu ?? x.lc) * 1000, hi: v, lo: v, me: v }; }).filter(x => !isNaN(x.hi) && !isNaN(x.t)).sort((x, y) => x.t - y.t);
}
/** la stessa cronologia, ma ricordata in AN[sensore].H: verso adesso chiede solo i campioni nuovi (dall'ultima richiesta, meno 1 minuto
    per quelli scritti in ritardo dal recorder); una finestra nel passato non cambia e si chiede una volta sola. Così ogni 5 minuti
    non si riscaricano due giorni di cronologia per ogni elettrodomestico e per ogni plancia aperta (0.8.11). */
async function storiaC(x, id, da, a, ora) {
  const c = x.H;
  if (a < ora) { const k = da + "-" + a; if (c?.k === k) return c.L; const L = await storia(id, da, a); x.H = { k, L }; return L; }
  if (c?.vivo && c.da <= da && ora - c.fino < GIORNO) {
    const N = await storia(id, c.fino - MIN, ora), u = c.L.length ? c.L[c.L.length - 1].t : -Infinity;
    let i = 0; for (let j = 0; j < c.L.length && c.L[j].t <= da; j++) i = j;   // l'ultimo campione prima di «da» vale ancora a «da»
    const L = [...c.L.slice(i), ...N.filter(p => p.t > u)];
    x.H = { vivo: true, da, fino: ora, L }; return L;
  }
  const L = await storia(id, da, ora); x.H = { vivo: true, da, fino: ora, L }; return L;
}
/** campioni della potenza da «da» a adesso: statistiche ogni 5 minuti (max e min), altrimenti la cronologia degli ultimi 2 giorni */
async function campioni(id, da) {
  try { const L = await stat5(id, da); if (L.length) return L; } catch {}
  return storia(id, Math.max(da, Date.now() - 2 * GIORNO));
}

/* ---------- 🕒 cicli dai dati di Home Assistant (0.8.11, #19) ----------
   Per ogni elettrodomestico con il sensore di potenza, ogni 5 minuti (e subito dopo un «ha finito» visto da questo browser):
   1. le statistiche ogni 5 minuti degli ultimi 10 giorni (la prima volta; poi solo quelle nuove) dicono dove sono i cicli;
   2. la cronologia dall'ultimo ciclo ad adesso (al massimo 2 giorni) li precisa al secondo, con le stesse regole e soglie del browser;
   3. l'energia del ciclo: dal contatore di energia (statistiche ogni 5 minuti), altrimenti dalla potenza.
   Vale per tutti i dispositivi e anche per i cicli fatti a plancia chiusa; il suo stato sostituisce quello del browser (CICLI_NOTI, avvisi.js).
   AN[sensore] = { C: statistiche, t: ultima analisi, k: soglie usate, ris: { t, ultimo: { on, fine, att, kwh } | null, stato }, en: energia dell'ultimo ciclo } */
const AN = {};
const chiaveAn = (a, g) => [g.on, g.off, g.min, g.ciclo, g.quiete, energiaDi(a) || ""].join("/");
function analisi(a) {
  const id = a.power; if (!id || !S[id] || continuo(a)) return null;   // frigo e congelatore: niente cicli da contare
  const x = AN[id] || (AN[id] = { C: [], t: 0 }), g = soglie(id), k = chiaveAn(a, g), ora = Date.now(), c = ciclo(id);
  const visto = c.fine && c.fine > (x.ris?.ultimo?.fine || 0) + 2 * MIN && x.visto !== c.fine;   // questo browser l'ha visto finire e i dati non lo hanno ancora
  if (!x.lavoro && (x.k !== k || ora - x.t > 5 * MIN || (visto && ora - x.t > MIN))) {
    if (visto) x.visto = c.fine;
    x.t = ora; x.k = k;
    x.lavoro = analizza(a, id, g, x).then(ris => {
      const prima = JSON.stringify([x.ris?.ultimo, ciclo(id).fine]);
      x.ris = ris; seguiElettro();
      if (JSON.stringify([ris.ultimo, ciclo(id).fine]) !== prima) render();
    }).catch(e => console.warn("nduja elettrodomestici", id, e)).finally(() => { x.lavoro = null; });
  }
  return x.ris || null;
}
CICLI_NOTI.push(id => { const r = AN[id]?.ris; return r && elenco().some(a => a.power === id) ? { ...r.stato, t: r.t } : null; });
async function analizza(a, id, g, x) {
  const ora = Date.now(), da = x.C.length ? x.C[x.C.length - 1].t : ora - 10 * GIORNO;
  let N = []; try { N = await stat5(id, da, ora); } catch {}
  x.C = [...x.C.filter(c => c.t < da && c.t > ora - 10 * GIORNO), ...N];
  /* niente statistiche (sensore senza state_class): solo la cronologia degli ultimi 2 giorni */
  if (!x.C.length) { const H = await storiaC(x, id, ora - 2 * GIORNO, ora, ora), r = cicliFiniti(H, g, ora);
    x.cicli10 = { da: ora - 2 * GIORNO, L: r.cicli };
    return { t: ora, ultimo: await conEnergia(a, r.cicli[r.cicli.length - 1], H), stato: r.stato }; }
  const r = cicliFiniti(x.C, g, ora), L = r.cicli, cl = L[L.length - 1] || null, cp = L[L.length - 2] || null;
  x.cicli10 = { da: x.C[0].t, L };   // i cicli degli ultimi 10 giorni (durata tipica e conteggio del mese, 0.8.15)
  if (!cl && !r.inCorso) return { t: ora, ultimo: null, stato: r.stato };
  /* la cronologia dall'ultimo ciclo (o dall'attività in corso) ad adesso; se è troppo lontano, solo intorno all'ultimo ciclo */
  const da2 = Math.min(cl ? cl.on : Infinity, r.inCorso || Infinity) - 15 * MIN, tutto = ora - da2 <= 2 * GIORNO;
  if (!tutto && !cl) return { t: ora, ultimo: null, stato: r.stato };
  const a2 = tutto ? ora : Math.min(ora, cl.fine + (g.min + 20) * MIN);
  let H = []; try { H = await storiaC(x, id, tutto ? da2 : cl.on - 15 * MIN, a2, ora); } catch {}
  if (!H.length) return { t: ora, ultimo: await conEnergia(a, cl, x.C), stato: r.stato };
  const rh = cicliFiniti(H, g, a2, cp && cp.fine < H[0].t ? cp.fine : 0);
  const ul = rh.cicli.length ? rh.cicli[rh.cicli.length - 1] : cp;   // la cronologia dice che l'ultimo «ciclo» delle statistiche non lo era
  const stato = tutto ? { ...rh.stato, ini: ul?.on || 0 } : { ...r.stato, fine: ul?.fine || 0, ini: ul?.on || 0 };
  return { t: ora, ultimo: await conEnergia(a, ul, rh.cicli.length ? H : x.C), stato };
}
const kwhK = id => { const u = String(attr(id, "unit_of_measurement") || "").toLowerCase(); return u === "wh" ? .001 : u === "mwh" ? 1000 : 1; };
/** kWh dalla potenza: campioni [{ t, me }] che valgono fino al campione dopo, tra da e a */
function integrale(P, da, a) {
  let wh = 0, visto = false;
  for (let i = 0; i < P.length; i++) { const x0 = Math.max(P[i].t, da), x1 = Math.min(i + 1 < P.length ? P[i + 1].t : a, a), w = P[i].me ?? (P[i].hi + P[i].lo) / 2;
    if (x1 > x0 && !isNaN(w)) { wh += w * (x1 - x0) / 3600e3; visto = true; } }
  return visto ? wh / 1000 : null;
}
/** l'ultimo ciclo con la sua energia: dal contatore se c'è (statistiche ogni 5 minuti, anche con state_class «total» e last_reset), altrimenti dalla potenza */
async function conEnergia(a, c, P) {
  if (!c) return null;
  const x = AN[a.power], e = energiaDi(a), k = c.on + "-" + c.fine + "|" + (e || "");
  if (x.en?.k === k) return { ...c, kwh: x.en.v };
  let v = null;
  if (e) try {
    const r = await ws({ type: "recorder/statistics_during_period", start_time: new Date(Math.floor(c.on / 3e5) * 3e5).toISOString(), end_time: new Date(Math.ceil(c.fine / 3e5) * 3e5).toISOString(), statistic_ids: [e], period: "5minute", types: ["change"] });
    const L = (r?.[e] || []).map(y => y.change).filter(y => y != null && !isNaN(y));
    if (L.length) v = L.reduce((s, y) => s + y, 0) * kwhK(e);
  } catch {}
  if (v == null || v < 0) v = integrale(P, c.on, c.fine);
  x.en = { k, v }; return { ...c, kwh: v };
}
/** ✨ riassunto (0.8.34): lavatrice, asciugatrice e lavastoviglie con il sensore di stato o della fase del produttore: [{ n, id }] */
export const perRiassunto = () => elenco().filter(a => /lavatric|asciugatric|lavastovigl|washer|washing|dryer|dishwasher/i.test(a.id + " " + (a.nome || "")))
  .map(a => ({ n: a.nome || nm(a.id), id: a.status && S[a.status] ? a.status : sensoreFase(famiglia(a)) })).filter(x => x.id && S[x.id]);
/** l'ultimo ciclo finito: { on, fine, kwh? } (dai dati di Home Assistant, o appena visto finire da questo browser) o null */
function ultimoCiclo(a) {
  if (!a.power) return null;
  const r = analisi(a)?.ultimo || null, c = ciclo(a.power);
  if (c.fine && c.ini && (!r || c.fine > r.fine + 2 * MIN)) return { on: c.ini, fine: c.fine };
  return r;
}
/** «oggi», «ieri», «lunedì», «27 nov» */
function giorno(ms) {
  const g0 = new Date(); g0.setHours(0, 0, 0, 0);
  const n = Math.round((g0 - new Date(ms).setHours(0, 0, 0, 0)) / GIORNO);
  return n <= 0 ? t("oggi", "today") : n === 1 ? t("ieri", "yesterday") : n < 7 ? new Date(ms).toLocaleDateString(LOC, { weekday: "long" }) : new Date(ms).toLocaleDateString(LOC, { day: "numeric", month: "short" });
}
/** «ieri 21:40–23:32 · 1 h 52 min · 0,9 kWh» */
/** «ieri 21:40–23:32 · 1 h 52 min · 0,9 kWh · 0,25 €» (corto: senza il quando, per «Ciclo finito: 1 h 52 min · 0,86 kWh · 0,23 €») */
function testoCiclo(u, corto = false) {
  if (!u) return "";
  const stesso = giorno(u.on) === giorno(u.fine), quando = giorno(u.on) + " " + hhmm(u.on) + (stesso ? "–" : " – " + giorno(u.fine) + " ") + hhmm(u.fine);
  const k = u.kwh != null && u.kwh > 0 ? u.kwh : null;
  return [corto ? "" : quando, durata((u.fine - u.on) / 1000), k != null ? fnum(k, k < 1 ? 2 : 1) + " kWh" : "", k != null ? costo(k) : ""].filter(Boolean).join(" · ");
}
/* ---------- 🧺 fase, avanzamento, consumo e costo del ciclo, cicli del mese (0.8.15) ----------
   La fase arriva dall'elettrodomestico (sensore «job state», «avanzamento», «program phase»…: fasi.js) oppure si stima dalla potenza
   con le soglie di ✏️ («stimata»). L'avanzamento: dal sensore in %, altrimenti dal tempo (inizio del ciclo → fine prevista), altrimenti
   dalla durata tipica degli ultimi cicli («circa»). I kWh del ciclo in corso li calcola la plancia (contatore ora − contatore all'inizio,
   dalle statistiche ogni 5 minuti; senza contatore dalla potenza): niente helper da creare a mano. Il costo usa il prezzo della pagina Energia. */
const famiglie = memoGen(() => new Map());
/** tutte le entità dell'elettrodomestico: le sue e quelle dei suoi dispositivi (presa, app del produttore) */
function famiglia(a) {
  const k = [a.id, a.power, a.status, a.switch, a.end, a.energy].join("|"), M = famiglie(); if (M.has(k)) return M.get(k);
  const L = [...new Set([a.power, a.status, a.switch, a.end, energiaDi(a), ...parenti(a)].filter(x => x && S[x]))];
  M.set(k, L); return L;
}
const autoFase = memoGen(() => new Map()), autoAvanz = memoGen(() => new Map());
const faseAuto = a => { const M = autoFase(), k = a.id + "|" + [a.power, a.status, a.end].join("|"); if (!M.has(k)) M.set(k, sensoreFase(famiglia(a))); return M.get(k); };
const avanzAuto = a => { const M = autoAvanz(), k = a.id + "|" + [a.power, a.status, a.end].join("|"); if (!M.has(k)) M.set(k, sensoreAvanzamento(famiglia(a))); return M.get(k); };
/** il sensore della fase: scelto in ✏️, «nessuno», oppure trovato da solo */
const faseSens = a => a.fase === "none" ? null : a.fase && S[a.fase] ? a.fase : faseAuto(a);
const avanzSens = a => a.avanz === "none" ? null : a.avanz && S[a.avanz] ? a.avanz : avanzAuto(a);
const tipoDi = a => riconosci(a) || disegnoDi(a);
/** la potenza del ciclo in corso: [{ t, me }] dalla cronologia già scaricata (analisi), più il valore di adesso */
function campioniCiclo(a) {
  const on = a.power ? ciclo(a.power).on : 0; if (!on) return [];
  const x = AN[a.power], H = x?.H?.L?.length ? x.H.L : x?.C || [];
  const L = H.filter(p => p.t >= on - MIN).map(p => ({ t: p.t, me: p.me ?? p.hi }));
  const w = W(a.power); if (w != null) L.push({ t: Date.now(), me: w });
  return L;
}
/** la fase di adesso: { k, sensore? (dall'elettrodomestico), stimata?, caldo? (scalda), quiete? } o null */
function faseDi(a, st = stato(a)) {
  const fs = faseSens(a), tipo = tipoDi(a), dalSens = fs && ok(fs) ? faseDa(S[fs].state) : undefined;
  if (st.k !== "on") {
    if (dalSens === "antipiega") return { k: "antipiega", sensore: fs };
    /* dopo «Finito» i giri antipiega (lavatrice, asciugatrice): li dico, ma resta finito */
    if (st.k === "done" && a.power && ["lavatrice", "asciugatrice"].includes(tipo) && (st.w ?? 0) > (a.threshold || 10) && inQuiete(a.power)) return { k: "antipiega", stimata: true, quiete: true };
    return null;
  }
  if (inPausa(a)) return null;
  if (dalSens) return { k: dalSens, sensore: fs, caldo: ["lavaggio", "prelavaggio", "risciacquo", "asciugatura"].includes(dalSens) && st.w != null && st.w >= sogliaFase(a, tipo === "asciugatrice" ? "asciugW" : "caldoW") };
  const e = stimaFase(tipo, a, st.w, campioniCiclo(a));
  return e ? { ...e, stimata: true } : null;
}
/** classi del disegno per la fase: «ph-centrifuga», «ca» (scalda) */
const classiFase = f => f ? "ph-" + f.k + (f.caldo ? " ca" : "") : "";
/** la durata tipica di un ciclo (ms): la mediana degli ultimi cicli degli ultimi 10 giorni, se ce ne sono almeno 2 */
function durataTipica(a) {
  const L = (AN[a.power]?.cicli10?.L || []).slice(-6).map(c => c.fine - c.on).filter(d => d > 5 * MIN).sort((x, y) => x - y);
  return L.length >= 2 ? L[Math.floor(L.length / 2)] : null;
}
/** inizio del ciclo in corso (ms): dalla potenza, altrimenti da quando lo stato del produttore è passato a «in funzione» */
const inizioCiclo = a => (a.power ? ciclo(a.power).on : 0) || (a.status && ok(a.status) && ATTIVO.test(S[a.status].state) ? Date.parse(S[a.status].last_changed) || 0 : 0);
/** a che punto è: { p (0–1), da: "sensore" | "tempo" | "stima", fine (ms, prevista) } o null */
function avanzamento(a, st = stato(a)) {
  if (st.k !== "on") return null;
  const v = percento(avanzSens(a)), on = inizioCiclo(a), fi = fineDi(a), ora = Date.now();
  const fine = fi ? +fi.ore : null;
  if (v != null) return { p: v / 100, da: "sensore", fine };
  if (fine && on && fine > on) return { p: Math.min(1, Math.max(0, (ora - on) / (fine - on))), da: "tempo", fine };
  const tip = a.power ? durataTipica(a) : null;
  if (tip && on) return { p: Math.min(.98, Math.max(0, (ora - on) / tip)), da: "stima", fine: Math.max(on + tip, ora + MIN) };
  return null;
}
/** «fine alle 11:40 · tra 25 min» (con la stima: «fine verso le 11:40») */
function fineTesto(a, av) {
  if (!av?.fine) return "";
  const min = Math.max(0, (av.fine - Date.now()) / MIN), tra = min < 1 ? t("tra poco", "any minute") : t("tra ", "in ") + durata(min * 60);
  return (av.da === "stima" ? t("fine verso le ", "ends around ") : t("fine alle ", "ends at ")) + hhmm(av.fine) + " · " + tra;
}
/** prezzo dell'energia e soldi, come nella pagina Energia (con le fasce: quella di adesso) */
const prezzo = () => { try { const p = VISTE.prezzoKwh?.(); return p != null && !isNaN(p) && p > 0 ? +p : null; } catch { return null; } };
const soldi = v => { try { const f = VISTE.euro?.(v); if (f) return f; } catch {} return fnum(v, 2) + " €"; };
const costo = kwh => kwh != null && kwh > 0 && prezzo() != null ? soldi(kwh * prezzo()) : "";
/** kWh del ciclo in corso (o null finché non lo so): ricalcolato al massimo ogni 2 minuti */
function kwhCiclo(a) {
  const on = inizioCiclo(a); if (!on || !a.power && !energiaDi(a)) return null;
  const id = a.power || energiaDi(a), x = AN[id] || (AN[id] = { C: [], t: 0 }), c = x.cc;
  if ((!c || c.on !== on || Date.now() - c.t > 2 * MIN) && !x.ccLavoro) {
    x.ccLavoro = calcolaKwh(a, on).then(v => { const prima = c?.v; x.cc = { on, v, t: Date.now() }; if (v !== prima) render(); })
      .catch(() => { x.cc = { on, v: c?.on === on ? c.v : null, t: Date.now() }; }).finally(() => { x.ccLavoro = null; });
  }
  return c?.on === on ? c.v : null;
}
async function calcolaKwh(a, on) {
  const e = energiaDi(a), ora = Date.now();
  if (e) {
    const da = Math.floor(on / 3e5) * 3e5;
    const r = await ws({ type: "recorder/statistics_during_period", start_time: new Date(da).toISOString(), end_time: new Date(ora).toISOString(), statistic_ids: [e], period: "5minute", types: ["change"] });
    const L = (r?.[e] || []).filter(y => y.change != null && !isNaN(y.change));
    if (L.length || ora - on < 10 * MIN) {
      let v = L.reduce((s, y) => s + y.change, 0) * kwhK(e);
      /* gli ultimi minuti non sono ancora nelle statistiche: li aggiungo dalla potenza di adesso */
      const fino = L.length ? tempo(L[L.length - 1].start) + 3e5 : da, w = a.power ? W(a.power) : null;
      if (w != null && ora > fino) v += w * (ora - fino) / 3600e3 / 1000;
      if (v >= 0) return v;
    }
  }
  if (!a.power) return null;
  const P = campioniCiclo(a); if (P.length < 2) return null;
  return integrale(P, on, ora);
}
/** cicli del mese e dell'anno: dalle statistiche orarie della potenza (Home Assistant le tiene per sempre), più precisi negli ultimi
    10 giorni con i cicli già trovati. Un ciclo nelle ore = ore di fila con il massimo sopra «In funzione» e almeno 20 Wh in tutto.
    → { mese, anno } o null; ricalcolato ogni 30 minuti */
const aCicli = a => ["lavatrice", "asciugatrice", "lavastoviglie"].includes(tipoDi(a)) && !continuo(a);
function cicliContati(a) {
  if (!a.power || !aCicli(a)) return null;   // contare i «cicli» ha senso per chi lavora a programmi (non forno, scaldabagno, frigo)
  const x = AN[a.power]; if (!x) return null;
  if ((!x.cnt || Date.now() - x.cnt.t > 30 * MIN) && !x.cntLavoro && x.cicli10) {
    x.cntLavoro = contaCicli(a, x).then(v => { const prima = JSON.stringify(x.cnt?.v); x.cnt = { t: Date.now(), v }; if (JSON.stringify(v) !== prima) render(); })
      .catch(() => { x.cnt = { t: Date.now(), v: x.cnt?.v || null }; }).finally(() => { x.cntLavoro = null; });
  }
  return x.cnt?.v || null;
}
async function contaCicli(a, x) {
  const id = a.power, g = soglie(id), ora = new Date(), anno = new Date(ora.getFullYear(), 0, 1).getTime(), mese = new Date(ora.getFullYear(), ora.getMonth(), 1).getTime();
  const k = String(attr(id, "unit_of_measurement") || "").toLowerCase() === "kw" ? 1000 : 1, taglio = x.cicli10.da;
  let ore = [];
  if (taglio > anno) {
    const r = await ws({ type: "recorder/statistics_during_period", start_time: new Date(anno).toISOString(), end_time: new Date(taglio).toISOString(), statistic_ids: [id], period: "hour", types: ["max", "mean"] });
    ore = (r?.[id] || []).map(y => ({ t: tempo(y.start), hi: (y.max ?? y.mean) * k, wh: (y.mean ?? 0) * k })).filter(y => !isNaN(y.t) && y.t < taglio).sort((p, q) => p.t - q.t);
  }
  const inizi = [];
  let run = null;
  for (const o of ore) {
    if (o.hi > g.on) { if (run && o.t - run.ult <= 3600e3) { run.ult = o.t; run.wh += o.wh; } else { if (run) inizi.push(run); run = { on: o.t, ult: o.t, wh: o.wh }; } }
    else if (run) { inizi.push(run); run = null; }
  }
  if (run) inizi.push(run);
  const vecchi = inizi.filter(r => r.wh >= 20).map(r => r.on), nuovi = (x.cicli10.L || []).map(c => c.on).filter(o => o >= taglio && o >= anno);
  const T = [...vecchi, ...nuovi], ciclo0 = inizioCiclo(a);
  if (ciclo0 && !T.some(o => Math.abs(o - ciclo0) < 30 * MIN)) T.push(ciclo0);   // quello in corso conta già
  return { mese: T.filter(o => o >= mese).length, anno: T.length, daAnno: !ore.length && taglio > anno ? taglio : null };
}
/** righe della scheda: la barra dei passi e i dettagli del programma */
function barraPassi(a, f) {
  if (!f?.sensore) return "";
  const fam = famiglia(a), P = passi(tipoDi(a), opzioniFase(f.sensore), f.k, { prelavaggio: accesoTra(fam, /prewash|pre.?wash|prelavagg/i), antipiega: accesoTra(fam, /wrinkle|crease|antipieg/i),
    lavasciuga: /lavasciug|washer.?dryer|wash.?dry/i.test(a.id + " " + (a.nome || "")) });
  if (P.length < 2) return "";
  const i = P.indexOf(f.k);
  return `<ol class="ap1ps" aria-label="${t("Fasi del programma", "Programme phases")}">${P.map((k, j) => `<li class="${i < 0 ? "" : j < i ? "ok" : j === i ? "now" : ""}"${j === i ? ` aria-current="step"` : ""}><i></i><span>${esc(nomeFase(k))}</span></li>`).join("")}</ol>`;
}
const dettagliDi = a => dettagli(famiglia(a));
function rigaDettagli(a, st) {
  if (st.k !== "on" && !inPausa(a)) return "";
  const D = dettagliDi(a); if (!D.length) return "";
  return `<div class="ap1dt">${D.map(([ic, tx, id]) => `<button data-act="more" data-id="${esc(id)}"><i aria-hidden="true">${ic}</i>${esc(tx)}</button>`).join("")}</div>`;
}
/** il disegno con l'anello di quanto manca (se si sa) */
function conAnello(v, av) {
  if (!av) return v;
  const p = Math.round(av.p * 100);
  return `<span class="ap1rg ${av.da}">${v}<svg class="ap1rgs" viewBox="0 0 100 100" aria-hidden="true"><circle class="tr" cx="50" cy="50" r="47" pathLength="100"/><circle class="pi" cx="50" cy="50" r="47" pathLength="100" style="stroke-dasharray:${p} 100"/></svg><b class="ap1pc">${av.da === "stima" ? "≈" : ""}${p}%</b></span>`;
}
/** la riga della fase: «Centrifuga» (e «stimata» piccolo) */
const testoFase = (f, st) => f ? (st.k === "done" ? t("Finito", "Done") + " · " + nomeFase(f.k).toLowerCase() : nomeFase(f.k)) : st.n;
/** conta i lavaggi nuovi (al massimo ogni 15 minuti per elettrodomestico, su questo dispositivo) e li salva nei dati della casa */
async function sanConta(a) {
  const r = sanRec(a), ora = Date.now();
  if (r === undefined || inVolo.has(a.id)) return;
  if (!r) { inVolo.add(a.id); try { await casaCambia(SAN, d => { d.sanif = d.sanif || {}; if (d.sanif[a.id]) return false; d.sanif[a.id] = { da: ora, cicli: 0, fino: ora }; }); } finally { inVolo.delete(a.id); } return; }
  if (!a.power || ora - (ultimo[a.id] || 0) < 15 * MIN || ora - r.fino < 10 * MIN) return;
  ultimo[a.id] = ora; inVolo.add(a.id);
  try {
    const C = await campioni(a.power, Math.max(r.fino - 12 * 3600e3, ora - 10 * GIORNO));   // già in W, in ordine
    if (!C.length) return;
    const { fini, inCorso } = cicliFiniti(C, soglie(a.power), ora), nuovi = fini.filter(x => x > r.fino).length;
    const fino = Math.max(r.fino, inCorso ? inCorso - 1 : C[C.length - 1].t);
    /* salvo solo con lavaggi nuovi, o una volta al giorno per non rileggere ogni volta giorni di dati */
    if (!nuovi && fino - r.fino < GIORNO) return;
    await casaCambia(SAN, d => { const x = d.sanif?.[a.id]; if (!x || x.da !== r.da || x.fino !== r.fino) return false; x.cicli = (x.cicli || 0) + nuovi; x.fino = fino; });
  } catch (e) { console.warn("nduja sanificazione", a.id, e); }
  finally { inVolo.delete(a.id); }
}
const plur = (n, s, p) => n + " " + (n === 1 ? s : p);
const sanMotivo = st => [st.cfg.cicli ? plur(st.cicli, t("lavaggio", "wash"), t("lavaggi", "washes")) : "", plur(st.giorni, t("giorno", "day"), t("giorni", "days"))].filter(Boolean).join(" · ") + t(" dall'ultima", " since the last one");
function rigaSan(a) {
  const st = sanStato(a); if (!st) return "";
  sanConta(a);
  const gg = st.cfg.giorni - st.giorni;
  const resta = [st.cfg.cicli && a.power ? t(`${st.cicli} di ${st.cfg.cicli} lavaggi`, `${st.cicli} of ${st.cfg.cicli} washes`) : "",
    st.cfg.giorni ? (gg <= 0 ? t(`l'ultima ${plur(st.giorni, "giorno", "giorni")} fa`, `last one ${plur(st.giorni, "day", "days")} ago`) : t(`tra ${plur(gg, "giorno", "giorni")}`, `in ${plur(gg, "day", "days")}`)) : ""].filter(Boolean).join(" · ");
  return `<div class="ap1san ${st.tocca ? "due" : ""}"><span aria-hidden="true">🧼</span><div class="tx"><b>${st.tocca ? t("Fai un lavaggio di sanificazione", "Run a sanitising wash") : t("Sanificazione", "Sanitising wash")}</b>
    <span>${!st.r ? t("Conto i lavaggi da oggi", "Counting washes from today") : esc(resta)}${!a.power && st.cfg.cicli ? " · " + t("senza misuratore conto solo i giorni", "with no power meter I only count days") : ""}</span><i class="bar1"><i style="width:${Math.round(st.pct * 100)}%"></i></i></div>
    ${st.r ? `<button class="btn sm ${st.tocca ? "pri" : ""}" data-act="apSanOk" data-id="${esc(a.id)}">✓ ${t("Fatto", "Done")}</button>` : ""}</div>`;
}
/* 🔊 sanificazione annunciata dalle casse (0.8.32, #40): la plancia tiene nei dati della casa (elettro.dovute) i nomi degli elettrodomestici
   che la aspettano; il sensore «'Nduja · sanificazione» (sensor.py) li mostra e l'automazione «'Nduja · annuncio · sanificazione» li fa dire
   alle casse scelte all'orario scelto, solo di giorno (gli orari del volume giorno e notte, annunci.js). Spenta di partenza.
   Scelte: LAYOUT.annunci.sanif = { on, ora: "HH:MM", a: [media_player], casa: true (solo se c'è qualcuno), tipo: "tts" (sugli Echo «Parla») } */
const SAN_ENT = "sensor.nduja_sanificazione", AUT_SAN = "nduja_annuncio_sanif";
const sanAnn = () => ({ ora: "10:00", a: [], casa: true, ...(LAYOUT.annunci?.sanif || {}) });
let dovuteInVolo = false;
/** tiene allineati i nomi delle sanificazioni da fare nei dati della casa (li legge il sensore) */
function sanDovute(L) {
  const c = casa(SAN); if (c?.stato !== "ok" || dovuteInVolo) return;
  if (elenco().some(a => sanOn(a) && sanRec(a) === undefined)) return;
  const nomi = L.map(a => a.nome).filter(Boolean).slice(0, 10), ora = c.dati?.dovute || [];
  if (nomi.length === ora.length && nomi.every((n, i) => n === ora[i])) return;
  dovuteInVolo = true;
  casaCambia(SAN, d => { if (!nomi.length) delete d.dovute; else d.dovute = nomi; }).catch(() => {}).finally(() => { dovuteInVolo = false; });
}
ANN_EXTRA[AUT_SAN] = () => {
  const c = sanAnn(); if (!c.on || !(c.a || []).some(id => S[id])) return null;
  return automazioneAnnuncio({ id: AUT_SAN, nome: t("sanificazione", "sanitising wash"), ora: c.ora, casse: c.a, tipo: c.tipo,
    descrizione: t("Creata da 'Nduja Dashboard (Elettrodomestici → ✏️ → 🔊 Sanificazione annunciata): all'orario scelto ricorda il lavaggio di sanificazione, se serve. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Appliances → ✏️ → 🔊 Announced sanitising wash): at the chosen time it reminds you of the sanitising wash, if needed. Change it from the dashboard."),
    messaggio: t("Promemoria: è ora di fare un lavaggio di sanificazione a ", "Reminder: it's time for a sanitising wash on ") + `{{ state_attr('${SAN_ENT}', 'nomi') | join('${t(" e ", " and ")}') }}`,
    condizioni: [{ condition: "numeric_state", entity_id: SAN_ENT, above: 0 }, ...(c.casa ? [{ condition: "numeric_state", entity_id: "zone.home", above: 0 }] : [])] });
};
function cardAnnuncioSan() {
  if (!isAdmin() || !UI.edit || !elenco().some(sanOn)) return "";
  const c = sanAnn(), C = tutteCasse(), [daG, daN] = orariGiorno(), conAlexa = (c.a || []).some(isAlexa);
  const sw = (on, act, b, s) => `<div class="li"><div class="tx"><b>${b}</b>${s ? `<span>${s}</span>` : ""}</div><button class="sw ${on ? "on" : ""}" data-act="${act}" aria-pressed="${on}" aria-label="${esc(b)}"><i></i></button></div>`;
  return card("🔊 " + t("Sanificazione annunciata", "Announced sanitising wash"), `
    ${sw(!!c.on, "apAnnOn", t("Annunciala anche sulle casse", "Announce it on the speakers too"), c.on ? t("Ogni giorno all'orario scelto, finché non tocchi «✓ Fatto».", "Every day at the chosen time, until you tap «✓ Done».") : t("Spenta: il promemoria resta negli Avvisi della Home.", "Off: the reminder stays in the Home alerts."))}
    ${c.on ? `<label class="fld1" style="margin-top:10px"><span>${t("A che ora", "At what time")}</span><input type="time" value="${esc(c.ora)}" data-chg="apAnnOra"></label>
      <p class="small muted" style="margin:6px 0 0">${t(`Solo di giorno: dalle ${daG} alle ${daN}, gli orari del volume giorno e notte (Alexa → 📢 Annunci). Il volume è quello di giorno.`, `Daytime only: from ${daG} to ${daN}, the day and night volume times (Alexa → 📢 Announcements). The volume is the daytime one.`)}</p>
      <div class="fl1">${t("Su quali casse", "On which speakers")}</div>
      <div class="cks1">${C.map(id => `<button class="ck1 ${(c.a || []).includes(id) ? "on" : ""}" data-act="apAnnCassa" data-k="${esc(id)}"><span class="bx"></span><span class="tx"><b>${isAlexa(id) ? "🔵 " : "🔊 "}${esc(nomeCassa(id))}</b></span></button>`).join("") || `<p class="small muted">${t("Nessuna cassa: servono gli Echo (Alexa Media Player) o un altoparlante con la sintesi vocale (Alexa → 📢 Annunci).", "No speakers: you need Echo devices (Alexa Media Player) or a speaker with text-to-speech (Alexa → 📢 Announcements).")}</p>`}</div>
      ${conAlexa ? `<div class="seg" style="margin-top:8px">${[["announce", "📢 " + t("Annuncio", "Announce")], ["tts", "🗣️ " + t("Parla", "Speak")]].map(([k, n]) => `<button class="${(c.tipo || "announce") === k ? "act" : ""}" data-act="apAnnTipo" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
      ${sw(!!c.casa, "apAnnCasa", "🏠 " + t("Solo se c'è qualcuno in casa", "Only if someone is home"), "")}
      ${!S[SAN_ENT] ? `<div class="note1" style="margin-top:8px">⚠️ ${t("Riavvia Home Assistant per finire l'aggiornamento: serve il sensore «'Nduja · sanificazione».", "Restart Home Assistant to finish the update: the «'Nduja · sanitising wash» sensor is needed.")}</div>` : ""}
      <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-act="apAnnProva" ${(c.a || []).some(id => S[id]) ? "" : "disabled"}>▶ ${t("Provalo adesso", "Try it now")}</button></div>` : ""}
    <p class="small muted" style="margin:8px 0 0">${t("Le casse la dicono solo quando un elettrodomestico aspetta la sanificazione (lo stesso promemoria degli Avvisi). L'automazione «'Nduja · annuncio · sanificazione» la scrive la plancia.", "The speakers say it only when an appliance is waiting for the sanitising wash (the same reminder as the Alerts). The dashboard writes the «'Nduja · announcement · sanitising wash» automation.")}</p>`, { cls: "span3" });
}
const annSet = (fn, msg) => sceltaAnnunci(a => { const s = a.sanif = { ...sanAnn(), ...(a.sanif || {}) }; fn(s); if (!s.on && !(s.a || []).length) delete a.sanif; }, msg);
Object.assign(ACT, {
  apAnnOn: () => annSet(s => { s.on = !s.on; if (s.on && !(s.a || []).length) s.a = tutteCasse().slice(0, 1); }, sanAnn().on ? "🔇 " + t("Sanificazione non più annunciata", "Sanitising wash no longer announced") : "🔊 " + t("Sanificazione annunciata", "Sanitising wash announced")),
  apAnnCassa: el => { const id = el.dataset.k; annSet(s => { const A = new Set(s.a || []); A.has(id) ? A.delete(id) : A.add(id); s.a = [...A]; }, "🔊 " + nomeCassa(id)); },
  apAnnTipo: el => annSet(s => { if (el.dataset.v === "tts") s.tipo = "tts"; else delete s.tipo; }),
  apAnnCasa: () => annSet(s => { s.casa = !s.casa; }),
  apAnnProva: async el => { const c = sanAnn(), ids = (c.a || []).filter(id => S[id]); if (!ids.length) return;
    const L = elenco().filter(a => sanStato(a)?.tocca).map(a => a.nome), nomi = L.length ? L : [elenco().find(sanOn)?.nome || t("lavatrice", "washer")];
    el.disabled = true; try { await ECHI.manda?.(t("Promemoria: è ora di fare un lavaggio di sanificazione a ", "Reminder: it's time for a sanitising wash on ") + nomi.join(t(" e ", " and ")), ids, c.tipo || "announce"); } finally { el.disabled = false; } },
});
CHG.apAnnOra = el => { const v = el.value; if (!/^\d{2}:\d{2}$/.test(v)) return;
  if (!diGiorno(v)) { el.value = sanAnn().ora; const [g, n] = orariGiorno(); return toast("🌙 " + t(`Di notte no: scegli un orario tra le ${g} e le ${n}`, `Not at night: choose a time between ${g} and ${n}`), true); }
  annSet(s => { s.ora = v; }, "🕐 " + v); };

/* 🔊 «ha finito» annunciato dalle casse (0.8.46, #45): una spunta in ✏️ di ogni elettrodomestico, senza fare un'automazione a parte.
   La plancia scrive «'Nduja · annuncio · elettrodomestico finito» (id nduja_annuncio_finito): un trigger per elettrodomestico sul suo sensore di
   potenza, con le sue soglie («Ha finito sotto» per «…per almeno»), solo se prima lavorava davvero e solo di giorno (gli orari del volume giorno e
   notte, annunci.js). Con il servizio «avviso_nuovo» (avvisi.py, tipo elettro_voce) un giro antipiega non è un altro «ha finito».
   Scelte nell'elettrodomestico: a.voce = { on, a: [media_player], tipo: "tts" (sugli Echo «Parla»), casa: false (anche se non c'è nessuno) } */
const AUT_FIN = "nduja_annuncio_finito";
const voceDi = a => a.voce?.on && a.power ? a.voce : null;
const fraseFinito = a => (soggetto(a) || a.nome || t("L'elettrodomestico", "The appliance")).replace(/[{}%#]/g, "") + " " + t("ha finito", "is done");
ANN_EXTRA[AUT_FIN] = () => {
  const L = elenco().filter(a => voceDi(a) && S[a.power] && (voceDi(a).a || []).some(id => S[id]));
  if (!L.length) return null;
  const [daG, daN] = orariGiorno(), decide = !!cached("services", 3600e3, () => ws({ type: "get_services" }))?.nduja_dashboard?.avviso_nuovo;
  const trig = L.map(a => { const g = soglie(a.power); return { trigger: "numeric_state", entity_id: a.power, below: g.off, for: { minutes: g.min }, id: a.id }; });
  const rami = L.map(a => { const v = voceDi(a), g = soglie(a.power);
    return { conditions: [{ condition: "trigger", id: a.id },
        /* «ha finito» solo se prima stava lavorando: il consumo a riposo che oscilla o la presa che torna dopo un riavvio non contano */
        { condition: "template", value_template: "{{ (trigger.from_state.state | float(0)) > " + g.on + " }}" },
        ...(v.casa !== false ? [{ condition: "numeric_state", entity_id: "zone.home", above: 0 }] : [])],
      sequence: [...(decide ? [{ action: "nduja_dashboard.avviso_nuovo", data: { tipo: "elettro_voce", entita: a.power, soglie: { [a.power]: [g.on, g.off, g.min, g.ciclo, g.quiete] } }, response_variable: "nuovo", continue_on_error: true },
        { condition: "template", value_template: "{{ nuovo is not defined or nuovo.nuovo is not defined or nuovo.nuovo }}" }] : []),
        ...azioniParla((v.a || []).filter(id => S[id]), fraseFinito(a), v.tipo)] }; });
  return { id: AUT_FIN, alias: "'Nduja · " + t("annuncio", "announcement") + " · " + t("elettrodomestico finito", "appliance done"),
    description: t("Creata da 'Nduja Dashboard (Elettrodomestici → ✏️ → 🔊 Annuncia «ha finito»): quando un elettrodomestico finisce il ciclo lo dice alle casse scelte, solo di giorno. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Appliances → ✏️ → 🔊 Announce «is done»): when an appliance finishes its cycle it tells the chosen speakers, daytime only. Change it from the dashboard."),
    triggers: trig, conditions: [{ condition: "time", after: daG + ":00", before: daN + ":00" }], actions: [{ choose: rami }], mode: "queued", max: 10 };
};
/** la parte di ✏️: spunta, casse, annuncio o voce, solo con qualcuno in casa, prova */
function parteVoce(a) {
  const C = tutteCasse(), [daG, daN] = orariGiorno();
  if (!C.length) return `<p class="small muted" style="margin:6px 0 0;line-height:1.45">🔊 ${t("Per sentire «ha finito» anche dalle casse servono gli Echo (Alexa Media Player) o un altoparlante con la sintesi vocale: pagina Alexa → 📢 Annunci.", "To hear «is done» from the speakers too you need Echo devices (Alexa Media Player) or a speaker with text-to-speech: Alexa page → 📢 Announcements.")}</p>`;
  const v = a.voce || {}, on = !!v.on, conAlexa = (v.a || []).some(isAlexa);
  return `<label class="row" style="gap:8px;margin-top:8px"><input type="checkbox" data-chg="apVoce" ${on ? "checked" : ""} ${a.power ? "" : "disabled"}> 🔊 ${t("Annuncia «ha finito» anche sulle casse", "Announce «is done» on the speakers too")}</label>
    ${!a.power ? `<p class="small muted" style="margin:4px 0 0">${t("Serve il sensore di potenza (qui sopra): lo capisco da quello.", "It needs the power sensor (above): that's how I tell.")}</p>` : ""}
    ${on && a.power ? `<div class="cks1" style="margin-top:6px">${C.map(id => `<button class="ck1 ${(v.a || []).includes(id) ? "on" : ""}" data-act="apVoceCassa" data-k="${esc(id)}"><span class="bx"></span><span class="tx"><b>${isAlexa(id) ? "🔵 " : "🔊 "}${esc(nomeCassa(id))}</b></span></button>`).join("")}</div>
      ${conAlexa ? `<div class="seg" style="margin-top:8px">${[["announce", "📢 " + t("Annuncio", "Announce")], ["tts", "🗣️ " + t("Parla", "Speak")]].map(([k, n]) => `<button class="${(v.tipo || "announce") === k ? "act" : ""}" data-act="apVoceTipo" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
      <label class="row" style="gap:8px;margin-top:8px"><input type="checkbox" data-chg="apVoceCasa" ${v.casa !== false ? "checked" : ""}> 🏠 ${t("Solo se c'è qualcuno in casa", "Only if someone is home")}</label>
      <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t(`Dice «${esc(fraseFinito(a))}» quando finisce il ciclo, con le soglie qui sopra. Solo di giorno: dalle ${daG} alle ${daN}, gli orari del volume giorno e notte (Alexa → 📢 Annunci). L'automazione «'Nduja · annuncio · elettrodomestico finito» la scrive la plancia quando salvi.`, `It says «${esc(fraseFinito(a))}» when the cycle ends, with the thresholds above. Daytime only: from ${daG} to ${daN}, the day and night volume times (Alexa → 📢 Announcements). The dashboard writes the «'Nduja · announcement · appliance done» automation when you save.`)}</p>
      ${!(v.a || []).length ? `<div class="small" style="color:var(--orange);margin-top:6px">⚠️ ${t("Scegli almeno una cassa.", "Pick at least one speaker.")}</div>` : ""}
      <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" data-act="apVoceProva" ${(v.a || []).some(id => S[id]) ? "" : "disabled"}>▶ ${t("Provalo adesso", "Try it now")}</button></div>` : ""}`;
}
CHG.apVoce = el => { const v = { ...(bz.voce || {}), on: el.checked }; if (v.on && !(v.a || []).length) v.a = tutteCasse().slice(0, 1); if (!v.on && !(v.a || []).length) delete bz.voce; else bz.voce = v; render(); };
CHG.apVoceCasa = el => { bz.voce = { ...(bz.voce || {}) }; if (el.checked) delete bz.voce.casa; else bz.voce.casa = false; };
Object.assign(ACT, {
  apVoceCassa: el => { const id = el.dataset.k, A = new Set(bz.voce?.a || []); A.has(id) ? A.delete(id) : A.add(id); bz.voce = { ...(bz.voce || {}), a: [...A] }; render(); },
  apVoceTipo: el => { bz.voce = { ...(bz.voce || {}) }; if (el.dataset.v === "tts") bz.voce.tipo = "tts"; else delete bz.voce.tipo; render(); },
  apVoceProva: async el => { const v = bz?.voce || {}, ids = (v.a || []).filter(id => S[id]); if (!ids.length) return;
    el.disabled = true; try { await ECHI.manda?.(fraseFinito(bz), ids, v.tipo || "announce"); } finally { el.disabled = false; } },
});

/** avvisi della Home (avvisi.js): sanificazione da fare */
VISTE.sanifAvvisi = () => { const L = elenco().map(a => { const st = sanStato(a); if (st) sanConta(a); return st?.tocca ? { k: "san:" + a.id + ":" + st.r.da, ic: "🧼", b: esc(a.nome) + ": " + t("fai un lavaggio di sanificazione", "run a sanitising wash"), s: esc(sanMotivo(st)), go: "elettrodomestici" } : null; }).filter(Boolean); sanDovute(elenco().filter(a => sanStato(a)?.tocca)); return L; };
ACT.apSanOk = el => {
  const id = el.dataset.id, a = elenco().find(x => x.id === id); if (!a) return;
  casaCambia(SAN, d => { d.sanif = d.sanif || {}; const p = d.sanif[id] || null, ora = Date.now(); d.sanif[id] = { da: ora, cicli: 0, fino: ora, ...(p ? { prima: { da: p.da, cicli: p.cicli || 0, fino: p.fino } } : {}) };
    if (Array.isArray(d.dovute)) { d.dovute = d.dovute.filter(n => n !== a.nome); if (!d.dovute.length) delete d.dovute; } })
    .then(ok => ok && toast("🧼 " + a.nome + ": " + t("sanificazione fatta, riparto da zero", "sanitising wash done, starting again from zero"), false,
      [t("Annulla", "Undo"), () => casaCambia(SAN, d => { const x = d.sanif?.[id]; if (!x?.prima) return false; d.sanif[id] = { ...x.prima }; }, "↶ " + t("Come prima", "Back as it was"))]));
};

function scheda(a, i) {
  const st = stato(a), en = energiaDi(a), kwh = en ? oggi(en) : null, u = continuo(a) ? null : ultimoCiclo(a);
  const sw = a.switch && S[a.switch], f = faseDi(a, st), av = avanzamento(a, st), fin = st.k === "on" ? fineTesto(a, av) || quandoFinisce(a) : null;
  const kc = st.k === "on" && !continuo(a) ? kwhCiclo(a) : null, cnt = continuo(a) ? null : cicliContati(a);
  /* la fase in grande sotto il disegno; «stimata» quando la ricavo dalla potenza */
  const titolo = inPausa(a) ? t("In pausa", "Paused") : st.k === "done" && !f ? t("Finito", "Done") : testoFase(f, st);
  return `<section class="card ap1 ${st.k}" data-tri="${esc(a.id)}">
    <div class="ch"><h2>${esc(a.nome)}</h2>${isAdmin() ? `<button class="btn sm" data-act="apEdit" data-i="${i}">✏️</button>` : ""}</div>
    <div class="ap1c">${tocca("elettro:" + a.id, conAnello(vista(a, st.k, "pg" + i, "", f), av), a.nome, "ap1t")}
      <div class="ap1fs">${esc(titolo)}${f?.stimata && st.k === "on" ? `<small>${t("stimata dai consumi", "estimated from power")}</small>` : ""}</div>
      ${st.k === "done" && !f ? `<div class="ap1tm">${esc(st.n.replace(/^[^·]*·\s*/, ""))}</div>` : ""}${fin ? `<div class="ap1tm">⏱ ${esc(fin)}</div>` : ""}</div>
    ${st.k === "on" ? barraPassi(a, f) : ""}
    ${rigaDettagli(a, st)}
    <div class="apg1">
      ${a.power ? `<button data-act="more" data-id="${a.power}"><small>${t("Adesso", "Now")}</small><b>${st.w != null ? watts(st.w) : "—"}</b></button>` : ""}
      ${st.k === "on" && (kc != null || aCicli(a) && inizioCiclo(a)) ? `<button data-act="more" data-id="${en || a.power}"><small>${t("Questo ciclo", "This cycle")}</small><b>${kc != null ? fnum(kc, kc < 1 ? 2 : 1) + " kWh" : "…"}</b>${kc != null && costo(kc) ? `<small>${esc(costo(kc))}</small>` : ""}</button>` : ""}
      ${en ? `<button data-act="more" data-id="${en}"><small>${t("Oggi", "Today")}</small><b>${kwh != null ? fnum(kwh, 2) + " kWh" : "—"}</b>${kwh != null && costo(kwh) ? `<small>${esc(costo(kwh))}</small>` : ""}</button>` : ""}
    </div>
    ${u ? `<div class="ap1ul ${st.k === "done" ? "fin" : ""}"><span aria-hidden="true">${st.k === "done" ? "✅" : "🕒"}</span><span><b>${st.k === "done" ? t("Ciclo finito", "Cycle done") : t("Ultimo ciclo", "Last cycle")}:</b> ${testoCiclo(u, st.k === "done").split(" · ").map(x => `<i>${esc(x)}</i>`).join(" · ")}</span></div>` : ""}
    ${cnt ? `<div class="ap1cc"><span aria-hidden="true">🔁</span><span>${esc(testoConteggio(cnt))}</span></div>` : ""}
    ${rigaSan(a)}
    ${sw ? `<div class="row between" style="margin-top:12px"><span class="small muted">🔌 ${t("Presa", "Plug")} · ${esc(nm(a.switch))}</span><button class="sw ${sw.state === "on" ? "on" : ""}" data-act="apSwitch" data-i="${i}" aria-label="${t("Presa", "Plug")}"><i></i></button></div>` : ""}
  </section>`;
}
/** «Cicli: 12 a dicembre · 148 nel 2026» */
const testoConteggio = c => { const d = new Date(), mese = d.toLocaleDateString(LOC, { month: "long" });
  return t(`Cicli: ${c.mese} a ${mese} · ${c.anno} nel ${d.getFullYear()}`, `Cycles: ${c.mese} in ${mese} · ${c.anno} in ${d.getFullYear()}`); };

/* ---------- ✏️ e ＋ ---------- */
let bz = null, idx = -1;
const VOCI = () => [["power", "⚡ " + t("Potenza (W)", "Power (W)"), id => id.startsWith("sensor.") && (deviceClass(id) === "power" || /^(k)?w$/i.test(attr(id, "unit_of_measurement") || ""))],
  ["energy", "📊 " + t("Contatore di energia (kWh)", "Energy meter (kWh)"), id => id.startsWith("sensor.") && (deviceClass(id) === "energy" || /wh$/i.test(attr(id, "unit_of_measurement") || ""))],
  ["status", "📋 " + t("Stato del produttore (facoltativo)", "Manufacturer status (optional)"), id => id.startsWith("sensor.") || id.startsWith("binary_sensor.")],
  ["end", "⏱ " + t("Ora di fine o tempo che manca", "End time or time left"), id => id.startsWith("sensor.")],
  ["fase", "🧭 " + t("Fase del programma (facoltativo)", "Programme phase (optional)"), id => id.startsWith("sensor.")],
  ["avanz", "📈 " + t("Avanzamento in % (facoltativo)", "Progress in % (optional)"), id => id.startsWith("sensor.") && attr(id, "unit_of_measurement") === "%"],
  ["switch", "🔌 " + t("Presa o interruttore", "Plug or switch"), id => id.startsWith("switch.") || id.startsWith("input_boolean.")],
  ["pausa", "⏸ " + t("Pausa (facoltativo)", "Pause (optional)"), id => /^(button|input_button|script|switch)\./.test(id)],
  ["riprendi", "▶ " + t("Riprendi (facoltativo)", "Resume (optional)"), id => /^(button|input_button|script|switch)\./.test(id)]];
/* anteprima dal vivo dei tre momenti, con quello di adesso evidenziato */
function anteprima(a) {
  const ora = momento(stato(a).k);
  return `<div class="apv2">${MOMENTI().map(([k, n]) => `<div class="${k === ora ? "now" : ""}">${vista(a, k, "pv" + k, "md")}<span>${n}${k === ora ? " · " + t("adesso", "now") : ""}</span></div>`).join("")}</div>`;
}
/* suggerimento per il nome del file, es. /local/lavatrice-ferma.gif */
const nomeFile = (a, k) => "/local/" + ({ lavatrice: t("lavatrice", "washer"), asciugatrice: t("asciugatrice", "dryer"), lavastoviglie: t("lavastoviglie", "dishwasher"),
  forno: t("forno", "oven"), friggitrice: t("friggitrice", "air-fryer"), frigo: t("frigo", "fridge"), presa: t("presa", "plug") }[disegnoDi(a)]) + "-" + { idle: t("ferma", "idle"), on: t("in-funzione", "running"), done: t("finita", "done") }[k] + ".gif";
function campoImmagine(a, k, n) {
  const v = a.img?.[k] || "", c = fileEsiste(v);
  const nota = c === "ok" ? `<small class="ok">✓ ${t("trovata", "found")}</small>` : c === "no" ? `<small class="no">⚠️ ${t("Non trovo il file: controlla il nome e che sia in /config/www.", "File not found: check the name and that it's in /config/www.")}</small>`
    : c === "?" ? `<small>${t("controllo…", "checking…")}</small>` : `<small>${k === "idle" ? t("Es. ", "E.g. ") + esc(nomeFile(a, k)) : t("Vuoto: uso quella di «Fermo».", "Empty: I use the «Idle» one.")}</small>`;
  return `<div class="apf1"><span class="apv1">${v && c !== "no" ? `<img src="${esc(v)}" alt="">` : ""}</span>
    <label class="fld1"><span>${n}</span><input type="text" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(v)}" placeholder="${esc(nomeFile(a, k))}" data-chg="apImg" data-k="${k}">${nota}</label></div>`;
}
function config() {
  const a = bz, asp = aspettoDi(a), ric = riconosci(a);
  const auto = k => k === "pausa" ? pausaAuto(a) : k === "riprendi" ? riprendiAuto(a) : k === "energy" ? energiaAuto(a) : k === "fase" ? faseAuto(a) : k === "avanz" ? avanzAuto(a) : null;
  const riga = ([k, label]) => `<button class="li" data-act="apPick" data-k="${k}"><div class="tx"><b>${label}</b><span>${a[k] && S[a[k]] ? esc(nm(a[k])) + " · " + esc(S[a[k]].state) + " " + esc(attr(a[k], "unit_of_measurement") || "") : auto(k) && a[k] !== "none" ? "✨ " + esc(nm(auto(k))) + " · " + t("trovato da solo", "found by itself") : t("nessuno", "none")}</span></div><span class="st">›</span></button>`;
  const parti = {
    plancia: `<div class="fl1">${t("Disegno", "Drawing")}</div>
      <div class="apk1"><button class="${!a.disegno || a.disegno === "auto" ? "on" : ""}" data-act="apDis" data-v="auto"><span class="apv1">${disegno(ric || "presa", "on", "pkauto")}</span>✨ ${t("Automatico", "Automatic")}</button>
        ${DISEGNI().map(([k, n]) => `<button class="${a.disegno === k ? "on" : ""}" data-act="apDis" data-v="${k}"><span class="apv1">${disegno(k, "on", "pk" + k)}</span>${esc(n)}</button>`).join("")}</div>`,
    immagini: `<p class="small muted" style="margin-top:8px;line-height:1.45">${t("Un'immagine o una GIF per ogni momento. Mettile nella cartella /config/www di Home Assistant e scrivi /local/nome-del-file.", "One image or GIF for each moment. Put them in Home Assistant's /config/www folder and write /local/file-name.")}</p>
      ${MOMENTI().map(([k, n]) => campoImmagine(a, k, n)).join("")}`,
    icona: `<div class="ico1" style="margin-top:10px">${ICONE.flat().map(ic => `<button class="${a.icona === ic ? "on" : ""}" data-act="apIco" data-v="${ic}">${ic}</button>`).join("")}</div>
      <label class="fld1"><span>${t("Oppure un'immagine o una GIF tua (es. /local/lavatrice.gif)", "Or your own image or GIF (e.g. /local/washer.gif)")}</span><input type="text" value="${immagine(a.icona) ? esc(a.icona) : ""}" data-chg="apF" data-k="icona" placeholder="/local/…"></label>
      <div class="fl1">${t("Animazione quando è in funzione", "Animation while running")}</div>
      <div class="seg" style="flex-wrap:wrap">${ANIM().map(([k, n]) => `<button class="${(a.anim || "auto") === k ? "act" : ""}" data-act="apAnim" data-v="${k}">${n}</button>`).join("")}</div>`,
  };
  return `<div class="sh-head"><div><h3>${idx < 0 ? t("Nuovo elettrodomestico", "New appliance") : "✏️ " + esc(a.nome)}</h3><div class="small muted">${t("Puoi scegliere qualsiasi sensore della casa.", "You can choose any sensor in the house.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome", "Name")}</span><input type="text" value="${esc(a.nome || "")}" data-chg="apF" data-k="nome" placeholder="${t("Lavatrice", "Washing machine")}"></label>
    <div class="vr1" style="margin:10px 0 4px">${TIPI().map(([, , ic, n]) => `<button data-act="apTipo" data-ic="${ic}" data-n="${esc(n)}">${ic} ${esc(n)}</button>`).join("")}</div>
    <div class="fl1">${t("Aspetto", "Look")}</div>
    <div class="seg" style="flex-wrap:wrap">${[["plancia", "🎞️ " + t("Animazioni della plancia", "Dashboard animations")], ["immagini", "🖼️ " + t("Le mie immagini", "My images")], ["icona", "🙂 " + t("Icona", "Icon")]]
      .map(([k, n]) => `<button class="${asp === k ? "act" : ""}" data-act="apAsp" data-v="${k}">${n}</button>`).join("")}</div>
    ${anteprima(a)}
    ${parti[asp]}
    <div class="fl1">${t("Sensori", "Sensors")}</div>
    <div class="stack">${VOCI().map(riga).join("")}</div>
    <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("Fase e avanzamento: li trovo da soli tra i sensori del produttore (SmartThings, LG ThinQ, Miele, Home Connect…). Se non ci sono, la fase la stimo dai consumi con le soglie qui sotto.", "Phase and progress: I find them by myself among the maker's sensors (SmartThings, LG ThinQ, Miele, Home Connect…). If there are none, I estimate the phase from power with the thresholds below.")}</p>
    <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("Pausa e Riprendi servono alla scheda grande: li trovo da soli tra i pulsanti del produttore (Home Connect, Miele…); se non ci sono, la pausa non compare.", "Pause and Resume are used by the big card: I find them by myself among the maker's buttons (Home Connect, Miele…); if there are none, pause doesn't show.")}</p>
    ${(() => { const M = manutenzioneDi(a, true), no = new Set(a.noManut || []);
      return `<div class="fl1">🧽 ${t("Manutenzione", "Maintenance")}</div>
      <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Filtri, sale, brillantante, pulizia del cestello…: li mostro nella scheda grande. Togli la spunta a quelli che non vuoi, con ＋ aggiungi qualsiasi sensore.", "Filters, salt, rinse aid, drum cleaning…: I show them on the big card. Untick the ones you don't want, add any sensor with ＋.")}</p>
      <div class="stack">${M.map(x => `<label class="li rfc1"><input type="checkbox" data-chg="apMan" data-v="${x}" ${no.has(x) ? "" : "checked"}><div class="tx"><b>${esc(nomeManut(a, x))}</b><span>${esc(valoreManut(x).tx)}${(a.manut || []).includes(x) ? " · " + t("aggiunto da te", "added by you") : ""}</span></div></label>`).join("") || `<div class="small muted">${t("Nessun sensore di manutenzione trovato.", "No maintenance sensor found.")}</div>`}
        <button class="add1" data-act="apManAdd"><span>＋</span>${t("Aggiungi un sensore", "Add a sensor")}</button></div>`; })()}
    ${(() => { const on = sanOn(a), c = sanCfg(a);
      return `<div class="fl1">🧼 ${t("Promemoria sanificazione", "Sanitising wash reminder")}</div>
      <label class="row" style="gap:8px"><input type="checkbox" data-chg="apSanOn" ${on ? "checked" : ""}> ${t("Ricordami di fare un lavaggio di sanificazione", "Remind me to run a sanitising wash")}</label>
      ${on ? `<div class="apn1" style="margin-top:6px"><label class="fld1"><span>${t("Ogni quanti lavaggi", "Every how many washes")}</span><input type="number" min="0" max="500" value="${c.cicli}" data-chg="apSanN" data-k="cicli"></label>
        <label class="fld1"><span>${t("Oppure ogni quanti giorni", "Or every how many days")}</span><input type="number" min="0" max="365" value="${c.giorni}" data-chg="apSanN" data-k="giorni"></label></div>
      <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("Vale quello che arriva prima; 0 = non usarlo. I lavaggi li conto dalla potenza (anche a plancia chiusa) con le soglie qui sotto; senza un sensore di potenza conto solo i giorni. Il promemoria compare negli Avvisi della Home e sulla scheda, con «✓ Fatto» per ripartire da zero.", "Whichever comes first; 0 = don't use it. I count washes from the power (even with the dashboard closed) with the thresholds below; with no power sensor I only count days. The reminder shows in the Home alerts and on the card, with «✓ Done» to start again from zero.")}</p>` : ""}`; })()}
    <div class="fl1">${t("Quando è in funzione e quando ha finito", "When it's running and when it's done")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Ogni elettrodomestico consuma a modo suo: guarda quanto segna a riposo e mentre lavora, e regola i numeri. Valgono per la scheda, per gli avvisi della Home e per quelli sul telefono.", "Every appliance draws power its own way: check what it reads at rest and while working, and adjust the numbers. They apply to the card, the Home alerts and the phone alerts.")}${a.power && ok(a.power) ? ` <b>${t("Adesso", "Now")}: ${watts(W(a.power))}</b>` : ""}</p>
    <div class="apn1">
      <label class="fld1"><span>${t("In funzione sopra (W)", "Running above (W)")}</span><input type="text" inputmode="decimal" value="${String(a.threshold || 10).replace(".", ",")}" data-chg="apN" data-k="threshold"></label>
      <label class="fld1"><span>${t("Ha finito sotto (W)", "Done below (W)")}</span><input type="text" inputmode="decimal" value="${String(a.fineW || 5).replace(".", ",")}" data-chg="apN" data-k="fineW"></label>
      <label class="fld1"><span>${t("…per almeno (minuti)", "…for at least (minutes)")}</span><input type="number" min="1" value="${a.fineMin || 3}" data-chg="apN" data-k="fineMin"></label>
      <label class="fld1"><span>${t("Ciclo più breve (minuti)", "Shortest cycle (minutes)")}</span><input type="number" min="0" value="${a.cicloMin ?? 10}" data-chg="apN" data-k="cicloMin"></label>
      <label class="fld1"><span>${t("«Finito» resta per (ore)", "«Done» stays for (hours)")}</span><input type="text" inputmode="decimal" value="${String(oreFinito(a)).replace(".", ",")}" data-chg="apN" data-k="fineOre"></label>
      <label class="fld1"><span>${t("Quiete dopo la fine (minuti)", "Quiet after the end (minutes)")}</span><input type="number" min="0" max="1440" value="${a.quiete ?? 60}" data-chg="apN" data-k="quiete"></label>
    </div>
    <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("«Ciclo più breve»: i cicli più corti non contano come «ha finito». «Finito» resta sulla scheda, nella scheda della Home e nella mappa per queste ore (anche 0,5 = mezz'ora), poi torna «Fermo» (0 = non mostrarlo). «Quiete dopo la fine»: dopo la fine molte lavatrici girano ancora il cestello ogni tanto (antipiega) e le asciugatrici la ventola; in quei minuti un consumo che non dura almeno «Ciclo più breve» non è un ciclo nuovo e non sposta l'ora di fine, e la quiete riparte da lì (0 = conta tutto). L'avviso «ha finito» della Home dura al massimo quanto «Finito» qui (se non è 0), e al massimo le ore di Home → Avvisi → ⚙️.", "«Shortest cycle»: shorter cycles don't count as «done». «Done» stays on the card, the Home card and the map for these hours (0.5 = half an hour works too), then goes back to «Idle» (0 = don't show it). «Quiet after the end»: after finishing many washers still turn the drum now and then (anti-crease) and dryers run the fan; in those minutes a draw that doesn't last at least «Shortest cycle» is not a new cycle and doesn't move the end time, and the quiet starts again from there (0 = count everything). The Home «is done» alert lasts at most as long as «Done» here (if not 0), and at most the hours in Home → Alerts → ⚙️.")}</p>
    ${(a.fineW || 5) >= (a.threshold || 10) ? `<div class="small" style="color:var(--orange);margin-top:6px">⚠️ ${t("«Ha finito sotto» deve essere più basso di «In funzione sopra».", "«Done below» must be lower than «Running above».")}</div>` : ""}
    ${(() => { const tp = tipoDi(a); if (!stimabile(tp)) return "";
      const F = tp === "lavatrice" ? [["caldoW", t("Scalda l'acqua sopra (W)", "Heating water above (W)")], ["centrW", t("Centrifuga sopra (W)", "Spinning above (W)")]]
        : tp === "asciugatrice" ? [["asciugW", t("Scalda (asciuga) sopra (W)", "Heating (drying) above (W)")]] : [["caldoW", t("Scalda l'acqua sopra (W)", "Heating water above (W)")]];
      const spiega = tp === "lavatrice" ? t("Lavatrice: sopra «Scalda» è il lavaggio che scalda l'acqua; tra «Centrifuga» e «Scalda» è la centrifuga; sotto è il lavaggio (o il risciacquo, dopo la prima centrifuga).", "Washer: above «Heating» it's the wash heating the water; between «Spinning» and «Heating» it's the spin; below it's the wash (or the rinse, after the first spin).")
        : tp === "asciugatrice" ? t("Asciugatrice: sopra la soglia asciuga; sotto il cestello gira e basta (all'inizio, o per raffreddare i panni alla fine).", "Dryer: above the threshold it's drying; below the drum just turns (at the start, or to cool the clothes at the end).")
        : t("Lavastoviglie: sopra la soglia scalda l'acqua; prima della prima volta è il prelavaggio, dopo il risciacquo, dopo la seconda l'asciugatura.", "Dishwasher: above the threshold it heats the water; before the first time it's the pre-wash, after it the rinse, after the second the drying.");
      return `<div class="fl1">🧭 ${t("Fase stimata dai consumi", "Phase estimated from power")}</div>
      <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Solo se l'elettrodomestico non dice la sua fase: la ricavo dalla potenza e scrivo «stimata».", "Only if the appliance doesn't report its phase: I work it out from power and write «estimated».")} ${spiega}</p>
      <div class="apn1">${F.map(([k, n]) => `<label class="fld1"><span>${n}</span><input type="text" inputmode="decimal" value="${String(sogliaFase(a, k)).replace(".", ",")}" data-chg="apFs" data-k="${k}"></label>`).join("")}</div>`; })()}
    <label class="row" style="gap:8px;margin-top:10px"><input type="checkbox" data-chg="apAvviso" ${avvisoDi(a) ? "checked" : ""}> 🔔 ${t("Avvisami quando ha finito (Home e telefono)", "Tell me when it's done (Home and phone)")}</label>
    ${isAdmin() && !continuo(a) ? parteVoce(a) : ""}
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" data-chg="apMappa" ${a.mappa === false ? "" : "checked"}> ${t("Mostra nella mappa (nella stanza della presa o del sensore)", "Show on the map (in the plug's or sensor's room)")}</label>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="apSave">💾 ${t("Salva", "Save")}</button>${idx >= 0 ? `<button class="btn bad" data-act="apDel">🗑 ${t("Togli", "Remove")}</button>` : ""}</div>`;
}
CHG.apF = el => { if (el.dataset.k === "icona" && !el.value.trim()) return; bz[el.dataset.k] = el.dataset.k === "threshold" ? +el.value || 10 : el.dataset.k === "icona" ? indirizzoLocale(el.value) : el.value; render(); };
/* immagini dei tre momenti: l'anteprima segue quello che scrivi, il controllo del file parte quando ti fermi */
function immagineScritta(el, fine) {
  const k = el.dataset.k, v = indirizzoLocale(el.value), I = { ...(bz.img || {}) };
  if (v) I[k] = v; else delete I[k];
  bz.img = I;
  if (fine && el.value !== v) el.value = v;
  if (fine || v) fileEsiste(v);
  render();
}
CHG.apImg = el => immagineScritta(el, true);
let attesaImg = null;
document.addEventListener("input", e => { if (e.target.dataset?.chg !== "apImg" || !bz) return; clearTimeout(attesaImg); const el = e.target; attesaImg = setTimeout(() => immagineScritta(el, false), 700); });
CHG.apN = el => { const k = el.dataset.k, v = parseFloat(String(el.value).replace(",", "."));
  const def = { threshold: 10, fineW: 5, fineMin: 3, cicloMin: 10, fineOre: 3, quiete: 60 }[k];
  bz[k] = isNaN(v) || v < 0 ? def : k === "cicloMin" || k === "quiete" ? Math.min(1440, Math.round(v)) : k === "fineOre" ? Math.round(v * 100) / 100 : Math.max(k === "fineMin" ? 1 : 0.1, v); render(); };
CHG.apAvviso = el => { bz.avviso = el.checked; };
CHG.apFs = el => { const k = el.dataset.k, v = parseFloat(String(el.value).replace(",", ".")); if (isNaN(v) || v <= 0 || v === SOGLIE_FASE[k]) delete bz[k]; else bz[k] = Math.min(10000, Math.round(v)); render(); };
CHG.apSanOn = el => { bz.sanif = { ...(bz.sanif || {}), on: el.checked }; render(); };
CHG.apSanN = el => { const v = parseInt(el.value, 10), k = el.dataset.k; bz.sanif = { ...(bz.sanif || {}), on: sanOn(bz), [k]: isNaN(v) || v < 0 ? 30 : Math.min(k === "cicli" ? 500 : 365, v) }; };
CHG.apMan = el => { const x = el.dataset.v, L = new Set(bz.noManut || []); if (el.checked) L.delete(x); else L.add(x); bz.noManut = L.size ? [...L] : undefined; };
CHG.apMappa = el => { if (el.checked) delete bz.mappa; else bz.mappa = false; };
const salva = L => cambia(l => { l.appliances = L; });
Object.assign(ACT, {
  apEdit: el => { idx = +el.dataset.i; bz = JSON.parse(JSON.stringify(elenco()[idx])); Object.values(bz.img || {}).forEach(u => fileEsiste(u, true)); openSheet(config); },
  apNew: () => { idx = -1; bz = { id: "a" + Date.now().toString(36), nome: "", icona: "🔌" }; openSheet(config); },
  apIco: el => { bz.icona = el.dataset.v; render(); },
  apAnim: el => { bz.anim = el.dataset.v; render(); },
  apAsp: el => { bz.aspetto = el.dataset.v; render(); },
  apDis: el => { if (el.dataset.v === "auto") delete bz.disegno; else bz.disegno = el.dataset.v; render(); },
  apTipo: el => { bz.icona = el.dataset.ic; if (!bz.nome) bz.nome = el.dataset.n; render(); },
  apPick: el => { const k = el.dataset.k, v = VOCI().find(x => x[0] === k), keep = { ...bz }, i = idx;
    /* pausa e riprendi: «automatico» li cerca tra i pulsanti del produttore, «nessuno» li toglie; il contatore di energia (0.8.11) allo stesso modo,
       cercandolo sullo stesso dispositivo della presa (energy assente = automatico, "none" = nessuno; il vecchio null vale automatico) */
    const opz = ["pausa", "riprendi", "energy", "fase", "avanz"].includes(k);
    scegli({ titolo: v[1], filtro: v[2], area: stanzaDi(bz), attuale: opz ? bz[k] || "" : bz[k] || "none", auto: opz ? ({ pausa: pausaAuto, riprendi: riprendiAuto, energy: energiaAuto, fase: faseAuto, avanz: avanzAuto }[k](bz)) || null : false, nessuno: true,
      onPick: id => { idx = i; bz = { ...keep, [k]: opz ? id || undefined : id && id !== "none" ? id : null }; openSheet(config); } }); },
  apManAdd: () => { const keep = { ...bz }, i = idx;
    scegli({ titolo: "🧽 " + t("Sensore di manutenzione", "Maintenance sensor"), sotto: t("Qualsiasi sensore: filtro, sale, pulizia…", "Any sensor: filter, salt, cleaning…"), auto: false, attuale: null,
      filtro: id => /^(sensor|binary_sensor)\./.test(id) && !manutenzioneDi(keep, true).includes(id),
      onPick: id => { idx = i; bz = { ...keep, manut: id ? [...new Set([...(keep.manut || []), id])] : keep.manut, noManut: (keep.noManut || []).filter(x => x !== id) }; if (!bz.noManut.length) delete bz.noManut; openSheet(config); } }); },
  apSave: () => { if (!bz.nome) return toast(t("Scrivi un nome", "Write a name"), true);
    const a = bz, I = Object.values(a.img || {}), manca = I.some(u => fileEsiste(u) === "no");
    const L = [...elenco()]; if (idx < 0) L.push(a); else L[idx] = a; closeSheet();
    salva(L).then(() => aggiornaAvvisiTelefono()).then(() => (a.voce || (LAYOUT.annunci?.firme || {})[AUT_FIN]) && allineaAnnunci(true)).then(() => toast(a.aspetto === "immagini" && !I.length ? "💾 " + t("Salvato: senza immagini uso l'animazione della plancia", "Saved: with no images I use the dashboard animation")
      : manca ? "💾 " + t("Salvato, ma un'immagine non si trova", "Saved, but an image can't be found") : "💾 " + a.nome, manca)); },
  apDel: () => { const L = elenco().filter((_, j) => j !== idx); closeSheet(); salva(L).then(() => (LAYOUT.annunci?.firme || {})[AUT_FIN] && allineaAnnunci(true)); },
  apAuto: () => cambia(l => { delete l.appliances; }),
  apSwitch: el => { const a = elenco()[+el.dataset.i], on = S[a.switch].state === "on";
    if (on && stato(a).k === "on" && !confirm(t("È in funzione: spegnendo la presa lo fermi. Continuo?", "It's running: switching off the plug will stop it. Continue?"))) return;
    svc(a.switch.split(".")[0], on ? "turn_off" : "turn_on", {}, { entity_id: a.switch }); },
  /* dalla Home e dalla mappa alla pagina (non mentre si modifica la mappa) */
  apGo: () => { if (!(UI.edit && UI.page === "mappa")) go("elettrodomestici"); },
});

/* ---------- Home e mappa: lo stesso aspetto della pagina ---------- */
function homeCard() {
  const L = elenco(); if (!L.length) return "";
  return card("🧺 " + t("Elettrodomestici", "Appliances"), `<div class="aph1">${L.map((a, i) => { const st = stato(a), f = faseDi(a, st), av = avanzamento(a, st);
    /* l'ultimo ciclo nel suggerimento (la scheda è stretta: nel testo restano la fase e l'ora di fine) */
    const u = st.k !== "on" && !continuo(a) ? ultimoCiclo(a) : null, fin = st.k === "on" ? quandoFinisce(a) : null;
    const riga = inPausa(a) ? t("In pausa", "Paused") : st.k === "on" ? [f ? nomeFase(f.k) : st.n, av?.fine ? (av.da === "stima" ? "≈ " : "") + hhmm(av.fine) : fin ? fin.replace(/^(finisce alle|ends at) /, "") : ""].filter(Boolean).join(" · ") : st.n;
    return `<button class="${st.k}" ${schedeGrandi() ? `data-act="ogApri" data-k="elettro:${esc(a.id)}"` : `data-act="apGo"`} ${u ? `title="${esc(a.nome + " · " + t("ultimo ciclo: ", "last cycle: ") + testoCiclo(u))}"` : ""}>${vista(a, st.k, "hm" + i, "sm", f)}<span class="tx"><b>${esc(a.nome)}</b><span>${esc(riga)}</span></span></button>`; }).join("")}</div>`,
    { link: [t("Tutti", "All"), "elettrodomestici"] });
}
HOME_EXTRA.elettrodomestici = { title: () => t("Elettrodomestici", "Appliances"), render: homeCard, show: () => elenco().length > 0 };
/** elettrodomestici in funzione per la scena della pagina Energia, dal più energivoro: { nome, w, vista(cls, key) } */
VISTE.elettroAccesi = () => elenco().map(a => ({ a, st: stato(a) })).filter(x => x.st.k === "on")
  .map(({ a, st }) => ({ nome: a.nome, w: st.w, vista: (cls, key) => vista(a, "on", key, cls) })).sort((x, y) => (y.w ?? -1) - (x.w ?? -1));
/** l'elettrodomestico comandato da una presa (per il distacco dei carichi, distacco.js): { nome, power, soglia, status, ciclo } o null.
    ciclo: lavora a cicli che si rovinano se si interrompono (non scaldabagno, frigo, caffè, microonde) */
VISTE.elettroPresa = sw => { const a = elenco().find(x => x.switch === sw); return a ? { nome: a.nome, power: a.power && S[a.power] ? a.power : null, soglia: a.threshold || 10, status: a.status && S[a.status] ? a.status : null,
  ciclo: !/boiler|scaldabagno|water.?heater|frigo|fridge|freez|congel|refrigerat|caff[eè]|coffee|espresso|microonde|microwave/i.test(a.id + " " + (a.nome || "")) } : null; };
/** l'elettrodomestico su quella presa è in funzione (a metà ciclo)? */
VISTE.elettroInFunzione = sw => { const a = elenco().find(x => x.switch === sw); return !!a && stato(a).k === "on"; };
/** gli elettrodomestici da collegare ai mobili della Casa 3D (🧪 parte 3): { id, nome, on = in funzione } */
/* 0.8.29: «acceso» per la macchinetta del caffè nella Casa 3D: in funzione, presa accesa o qualche watt (la spia); «on» = in funzione (sopra la soglia) */
VISTE.elettroCasa3d = () => elenco().map(a => { const st = stato(a), on = st.k === "on";
  return { id: a.id, nome: a.nome, on, acceso: on || (a.switch && S[a.switch] ? S[a.switch].state === "on" : st.w != null && st.w > 1) }; });
/** stanza di un elettrodomestico: quella della presa, altrimenti dei suoi sensori */
const stanzaDi = a => [a.switch, a.power, a.status, energiaDi(a), a.end].map(id => id && S[id] ? areaOf(id) : null).find(Boolean) || null;
/** pallini degli elettrodomestici di una stanza, per la mappa */
export function elettroMappa(area) { return elettroStanza(area).map(e => e.html).join(""); }
/** elettrodomestici di una stanza, uno per uno (per metterli al loro posto nella mappa e nella casa in 3D): [{ id, nome, on, html }] */
export function elettroStanza(area, pre = "mp") {
  return elenco().map((a, i) => [a, i]).filter(([a]) => a.mappa !== false && stanzaDi(a) === area).map(([a, i]) => { const st = stato(a);
    return { id: a.id, nome: a.nome, on: st.k === "on",
      html: `<span class="mpd2 ap2 ${st.k}"><button data-act="apGo" title="${esc(a.nome)} · ${esc(st.n)}" aria-label="${esc(a.nome)} · ${esc(st.n)}">${vista(a, st.k, pre + i, "xs")}</button></span>` }; });
}

/* ---------- scheda oggetto (oggetti.js): l'elettrodomestico disegnato, quanto manca, pausa, presa e manutenzione ---------- */
const apDi = id => elenco().find(a => a.id === id) || null;
/** le entità dei dispositivi dell'elettrodomestico (presa, sensori, app del produttore): per pausa e manutenzione */
function parenti(a) {
  const E = [a.power, a.status, a.switch, a.end, energiaDi(a)], D = new Set(E.filter(x => x && S[x]).map(x => REG[x]?.device).filter(Boolean)), mie = new Set(E);
  return Object.keys(S).filter(x => D.has(REG[x]?.device) && !mie.has(x));
}
const PAUSA = /pause|pausa|sospend|interromp/i, RIPRENDI = /resume|riprend|continu|start|avvia|play/i;
const pausaAuto = a => parenti(a).find(x => /^(button|input_button)\./.test(x) && PAUSA.test(x + " " + nm(x))) || null;
const riprendiAuto = a => parenti(a).find(x => /^(button|input_button)\./.test(x) && RIPRENDI.test(x + " " + nm(x)) && !PAUSA.test(x + " " + nm(x)) && !/delay|ritard|remote|update|aggiorn/i.test(x)) || null;
const scelto = (a, k, f) => a[k] === "none" ? null : a[k] && S[a[k]] ? a[k] : f(a);
const pausaDi = a => scelto(a, "pausa", pausaAuto), riprendiDi = a => scelto(a, "riprendi", riprendiAuto) || pausaDi(a);   // alcuni hanno un solo pulsante «avvia / pausa»
const inPausa = a => !!a.status && ok(a.status) && /paus/i.test(String(S[a.status].state));
const premi = id => { const d = domain(id); return d === "script" ? svc("script", "turn_on", {}, { entity_id: id }) : d === "switch" ? svc("switch", "toggle", {}, { entity_id: id }) : svc(d, "press", {}, { entity_id: id }); };
/* manutenzione: sensori del produttore che parlano di filtri, sale, pulizie (più quelli aggiunti in ✏️, meno quelli tolti) */
const MANUT = /filt|tub.?clean|drum.?clean|pulizi|clean|decalc|descal|calcare|\bsal[et]\b|salt|brillant|rinse.?aid|lint|lanugin|condens|detersiv|deterg|serbatoi|tank|maintenance|manutenz|odor|odour/i;
function manutenzioneDi(a, tutti = false) {
  const no = new Set(tutti ? [] : a.noManut || []);
  const L = parenti(a).filter(x => /^(sensor|binary_sensor)\./.test(x) && MANUT.test(x + " " + nm(x)) && !/time|tempo|power|energy|program|programma/i.test(x) && REG[x]?.hidden !== true);
  return [...new Set([...L, ...(a.manut || []).filter(x => S[x])])].filter(x => !no.has(x));
}
const nomeManut = (a, x) => nm(x).replace(new RegExp("^" + (a.nome || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*", "i"), "") || nm(x);
/* gli stati dei sensori di manutenzione dei produttori (spesso in inglese), detti come li diresti */
const STATI_MANUT = () => ({ low: t("basso", "low"), empty: t("vuoto", "empty"), required: t("da fare", "to do"), needed: t("da fare", "to do"), warning: t("da controllare", "check it"),
  ok: t("a posto", "fine"), full: t("pieno", "full"), present: t("presente", "present"), absent: t("manca", "missing"), off: t("a posto", "fine"), on: t("da controllare", "check it") });
function valoreManut(x) {
  if (!ok(x)) return { tx: t("non raggiungibile", "unavailable"), cls: "" };
  if (x.startsWith("binary_sensor.")) return S[x].state === "on" ? { tx: t("da controllare", "check it"), cls: "warn" } : { tx: t("a posto", "fine"), cls: "" };
  const u = attr(x, "unit_of_measurement") || "", v = S[x].state, n = String(v).toLowerCase().replace(/[\s-]+/g, "_");
  return { tx: isNaN(parseFloat(v)) ? STATI_MANUT()[n] || String(v).replace(/_/g, " ") : fnum(parseFloat(v), 0) + (u ? (u === "%" ? "" : " ") + u : ""), cls: /^(on|required|needed|low|empty|vuoto|warning|necessar)/i.test(v) ? "warn" : "" };
}
const femm = a => ["lavatrice", "asciugatrice", "lavastoviglie", "friggitrice"].includes(riconosci(a) || "") || /lavatric|asciugatric|lavastovigl|friggitric|macchina|presa|caldaia/i.test(a.nome || "");
const VERBO = () => ({ lavatrice: t("Sto lavando", "I'm washing"), asciugatrice: t("Sto asciugando", "I'm drying"), lavastoviglie: t("Sto lavando i piatti", "I'm washing the dishes"), forno: t("Sto cuocendo", "I'm cooking"), frigo: t("Sto raffreddando", "I'm cooling") });
/* cosa sto facendo, fase per fase (0.8.15); «+» = mentre scalda */
const VERBO_FASE = tipo => ({
  attesa: t("Parto più tardi", "I'll start later"), pesatura: t("Sto pesando il bucato", "I'm weighing the laundry"), prelavaggio: t("Sto facendo il prelavaggio", "I'm pre-washing"),
  lavaggio: tipo === "lavastoviglie" ? t("Sto lavando i piatti", "I'm washing the dishes") : t("Sto lavando", "I'm washing"),
  "lavaggio+": tipo === "lavastoviglie" ? t("Sto scaldando l'acqua per i piatti", "I'm heating the water for the dishes") : t("Sto scaldando l'acqua", "I'm heating the water"),
  risciacquo: t("Sto risciacquando", "I'm rinsing"), centrifuga: t("Sto centrifugando", "I'm spinning"),
  asciugatura: tipo === "lavastoviglie" ? t("Sto asciugando i piatti", "I'm drying the dishes") : t("Sto asciugando", "I'm drying"),
  raffreddamento: t("Sto raffreddando i panni", "I'm cooling the clothes down"), antipiega: t("Giro i panni ogni tanto perché non si stropiccino", "I'm turning the clothes now and then so they don't crease"),
  finito: t("Ho quasi finito", "I'm nearly done") });
const CONSIGLIO = () => ({ lavatrice: t("è ora di stendere!", "time to hang the washing!"), asciugatrice: t("piega i panni finché sono caldi.", "fold the clothes while they're warm."), lavastoviglie: t("apri lo sportello e fai uscire il vapore.", "open the door and let the steam out."), forno: t("attenzione, è ancora caldo.", "careful, it's still hot.") });
/** quando finisce: { ore (Date) oppure min (minuti che mancano) } */
function fineDi(a) {
  if (!a.end || !ok(a.end)) return null;
  const v = S[a.end].state;
  if (deviceClass(a.end) === "timestamp" || /^\d{4}-\d\d-\d\dT/.test(v)) { const d = new Date(v); return d > Date.now() ? { ore: d, min: (d - Date.now()) / 60e3 } : null; }
  const n = parseFloat(v); if (isNaN(n) || n <= 0) return null;
  const u = String(attr(a.end, "unit_of_measurement") || "min").toLowerCase(), min = u.startsWith("h") ? n * 60 : u.startsWith("s") ? n / 60 : n;
  return { ore: new Date(Date.now() + min * 60e3), min };   // anche dai minuti che mancano: l'ora di fine (0.8.15, «finisce alle 11:40» ovunque)
}
/* «38 minuti in anticipo»: la prima ora di fine che l'elettrodomestico ha detto in questo ciclo, confrontata con quando ha finito davvero.
   Si segna su questo dispositivo (come i cicli, vedi avvisi.js): { [id]: { on: inizio del ciclo (ms), fine: fine prevista (ms) } } */
let PREV = {}; try { PREV = JSON.parse(sGet("apPrev") || "{}") || {}; } catch {}
function segnaPrevisione(a) {
  if (!a.power || !a.end) return;
  const c = ciclo(a.power), fi = c.on ? fineDi(a) : null; if (!fi || PREV[a.id]?.on === c.on) return;
  PREV[a.id] = { on: c.on, fine: Math.round(fi.ore ? +fi.ore : Date.now() + fi.min * 60e3) };
  sSet("apPrev", JSON.stringify(PREV));
}
setInterval(() => { try { elenco().forEach(segnaPrevisione); } catch {} }, 30000);
/** minuti di anticipo (positivi) o di ritardo (negativi) dell'ultimo ciclo finito rispetto alla prima previsione; null se non lo so */
function anticipo(a) {
  if (!a.power) return null;
  const c = ciclo(a.power), r = PREV[a.id];
  if (!c.fine || !r || r.on > c.fine || c.fine - r.on > 12 * 3600e3) return null;
  return (r.fine - c.fine) / 60e3;   // c.fine è già quando il consumo è sceso (dalla 0.8.11), non quando me ne sono accorto
}
/** «38 minuti in anticipo», «con 12 minuti di ritardo», «puntuale» (null se non lo so) */
const comeAnticipo = m => m == null ? null : Math.abs(m) < 3 ? t("puntuale", "right on time") : m > 0 ? quanto(m * 60) + t(" in anticipo", " early") : t("con ", "") + quanto(-m * 60) + t(" di ritardo", " late");
/** chi è, per le frasi in terza persona: «La lavatrice» se il nome è quello del tipo, altrimenti il nome com'è («Miele») */
const soggetto = a => { const n = a.nome || ""; if (!riconosci(a) || !/^(la |il |lo |l')?(lavatric|asciugatric|lavastovigl|forno|frigo|friggitric|washer|washing|dryer|dishwasher|oven|fridge)/i.test(n)) return n;
  const x = articolo(n); return x[0].toUpperCase() + x.slice(1); };
const raggiungibileAp = a => [a.power, a.status, a.switch].some(x => x && ok(x)) || ![a.power, a.status, a.switch].some(Boolean);
function fraseElettro(a) {
  const f = femm(a), st = stato(a), tipo = riconosci(a) || disegnoDi(a), V0 = VERBO()[tipo] || t("Sono in funzione", "I'm running"), V = V0;
  if (!raggiungibileAp(a)) return t(`${em("Non ti sento")}: controlla la presa o la rete.`, `${em("I can't hear you")}: check the plug or the network.`);
  const M = manutenzioneDi(a).filter(x => valoreManut(x).cls === "warn"), coda = M.length ? " " + t(`Da controllare: ${em(nomeManut(a, M[0]).toLowerCase())}.`, `Please check: ${em(nomeManut(a, M[0]).toLowerCase())}.`) : "";
  if (inPausa(a)) return t(`Sono ${em("in pausa")}. Riprendo quando vuoi.`, `I'm ${em("paused")}. I'll carry on whenever you like.`) + coda;
  if (st.k === "on") {
    const fi = fineDi(a), c = a.power ? ciclo(a.power) : null, fz = faseDi(a, st);
    const V = (fz && VERBO_FASE(tipo)[fz.k + (fz.caldo ? "+" : "")]) || (fz && VERBO_FASE(tipo)[fz.k]) || V0;
    if (fi?.ore && fi.min > 2) return `${V}: ` + t(`${em("finisco alle " + hhmm(fi.ore))}.`, `${em("I'll finish at " + hhmm(fi.ore))}.`) + coda;
    if (fi && fi.min > 0) return `${V}: ` + t(`${em("mi mancano " + quanto(fi.min * 60))}.`, `${em(quanto(fi.min * 60) + " to go")}.`) + coda;
    const av = avanzamento(a, st);
    if (av?.da === "stima" && av.fine > Date.now() + 2 * MIN) return `${V}: ` + t(`di solito ${em("finisco verso le " + hhmm(av.fine))}.`, `I usually ${em("finish around " + hhmm(av.fine))}.`) + coda;
    if (c?.on && Date.now() - c.on > 120e3) return (V === V0 ? `${V} ` + t(`da ${em(quanto((Date.now() - c.on) / 1000))}`, `for ${em(quanto((Date.now() - c.on) / 1000))}`) : `${V}`) + (st.w != null ? t(`, consumo ${watts(st.w)}.`, `, using ${watts(st.w)}.`) : ".") + coda;
    return `${V}` + (st.w != null ? t(`: consumo ${em(watts(st.w))}.`, `: using ${em(watts(st.w))}.`) : ".") + coda;
  }
  if (st.k === "done") { const fine = finitoAlle(a), k = CONSIGLIO()[tipo];
    return t(`${em("Ho finito")}`, `${em("I'm done")}`) + (fine ? " " + t(`${quanto((Date.now() - fine) / 1000)} fa`, `${quanto((Date.now() - fine) / 1000)} ago`) : "") + (k ? t(": ", ": ") + k : ".") + coda; }
  if (st.k === "off") return t(`Sono ${em(f ? "spenta" : "spento")} dalla presa.`, `I'm ${em("switched off")} at the plug.`) + coda;
  if (tipo === "frigo") return t(`Tengo tutto ${em("al fresco")}.`, `I'm keeping everything ${em("cool")}.`) + coda;
  return t(`Sono ${em(f ? "pronta" : "pronto")} quando vuoi.`, `I'm ${em("ready")} when you are.`) + coda;
}
/** il disegno grande con l'anello di quanto manca (dal sensore in %, dal tempo o dalla durata tipica) e la fase in grande sotto */
function disegnoElettro(a, m) {
  const st = stato(a), f = faseDi(a, st), v = vista(a, inPausa(a) ? "idle" : st.k, "og" + m, "og1v " + m, f);
  if (m !== "xl") return v;
  const av = avanzamento(a, st), tit = inPausa(a) ? t("In pausa", "Paused") : st.k === "done" && !f ? t("Finito", "Done") : testoFase(f, st);
  return `${conAnello(v, av)}<b class="ap1fx">${esc(tit)}${f?.stimata && st.k === "on" ? `<small>${t("stimata dai consumi", "estimated from power")}</small>` : ""}</b>`;
}
registra("elettro", {
  nome: () => t("Elettrodomestici", "Appliances"), icona: "🧺", ordine: 50, pagina: "elettrodomestici",
  elenco: () => elenco().map(a => a.id), esiste: id => !!apDi(id),
  titolo: id => apDi(id).nome, luogo: id => AREAS[stanzaDi(apDi(id))]?.name || "",
  stato: id => { const a = apDi(id); if (!raggiungibileAp(a)) return "na"; if (inPausa(a)) return "warn"; const k = stato(a).k; return k === "on" ? "run" : k === "done" ? "warn" : k === "off" ? "off" : "ok"; },
  frase: id => fraseElettro(apDi(id)),
  semplice: id => { const a = apDi(id), st = stato(a), fi = st.k === "on" ? fineDi(a) : null, f = faseDi(a, st);
    if (!raggiungibileAp(a)) return t("Non raggiungibile", "Unavailable");
    return [inPausa(a) ? t("In pausa", "Paused") : st.k === "on" && f ? nomeFase(f.k) : st.n, fi ? t("fine ", "ends ") + hhmm(fi.ore) : st.k === "on" && st.w != null ? watts(st.w) : ""].filter(Boolean).join(" · "); },
  /* le entità dell'elettrodomestico (presa, sensori) portano a lui: per le frasi negli Avvisi */
  trova: e => elenco().find(a => a.id === e || [a.power, a.status, a.switch, a.end, energiaDi(a)].includes(e))?.id ?? null,
  /* negli Avvisi (se chi usa la plancia lo sceglie): «La lavatrice ha finito, 38 minuti in anticipo.» */
  avviso: id => { const a = apDi(id); if (stato(a).k !== "done") return null;
    const an = comeAnticipo(anticipo(a)), k = CONSIGLIO()[riconosci(a) || disegnoDi(a)], chi = esc(soggetto(a)) + " " + t("ha finito", "is done");
    return an ? `${chi}, ${an}.` : k ? `${chi}: ${k}` : chi + "."; },
  disegno: (id, m) => disegnoElettro(apDi(id), m),
  comandi: id => { const a = apDi(id), st = stato(a), B = [], p = pausaDi(a), r = riprendiDi(a);
    if (inPausa(a) && r) B.push({ act: "ogApPremi", id: r, ic: "▶", txt: t("Riprendi", "Resume"), pri: true, off: S[r]?.state === "unavailable" });
    else if (st.k === "on" && p) B.push({ act: "ogApPremi", id: p, ic: "⏸", txt: t("Pausa", "Pause"), pri: true, off: S[p]?.state === "unavailable" });
    if (a.switch && S[a.switch]) { const on = S[a.switch].state === "on", gira = on && st.k === "on";
      B.push(gira ? { act: "ogApPresa", id, ic: "🔌", txt: t("Spegni la presa", "Switch off the plug"), tieni: t("Tieni premuto: lo fermi mentre lavora", "Press and hold: it stops while running"), cls: "bad", off: !ok(a.switch) }
        : { act: "ogApPresa", id, ic: "🔌", txt: on ? t("Spegni la presa", "Switch off the plug") : t("Accendi la presa", "Switch on the plug"), pri: !on, off: !ok(a.switch) }); }
    return B; },
  dati: id => { const a = apDi(id), st = stato(a), en = energiaDi(a), kwh = en ? oggi(en) : null, u = st.k !== "on" && !continuo(a) ? ultimoCiclo(a) : null;
    const av = avanzamento(a, st), fin = st.k === "on" ? fineTesto(a, av) : "", kc = st.k === "on" && !continuo(a) ? kwhCiclo(a) : null, cnt = continuo(a) ? null : cicliContati(a);
    return [a.power ? ["⚡", st.w != null ? watts(st.w) : "—"] : null,
      fin ? ["⏱", esc(fin)] : null,
      kc != null ? ["🧺", fnum(kc, kc < 1 ? 2 : 1) + t(" kWh questo ciclo", " kWh this cycle") + (costo(kc) ? " · " + esc(costo(kc)) : "")] : null,
      kwh != null ? ["📊", fnum(kwh, 2) + t(" kWh oggi", " kWh today")] : null,
      u ? [st.k === "done" ? "✅" : "🕒", (st.k === "done" ? t("ciclo finito: ", "cycle done: ") + esc(testoCiclo(u, true)) : t("ultimo ciclo ", "last cycle ") + esc(testoCiclo(u)))] : null,
      st.k === "done" && comeAnticipo(anticipo(a)) ? ["🎯", esc(comeAnticipo(anticipo(a)))] : null,
      cnt ? ["🔁", esc(testoConteggio(cnt))] : null]; },
  extra: id => { const a = apDi(id), st = stato(a), M = manutenzioneDi(a), f = st.k === "on" ? faseDi(a, st) : null;
    const pr = (f ? barraPassi(a, f) : "") + rigaDettagli(a, st);
    return (pr ? `<div class="og1ap">${pr}</div>` : "") + (M.length ? `<div class="fl1">🧽 ${t("Manutenzione", "Maintenance")}</div><div class="og1mn">${M.map(x => { const v = valoreManut(x); return `<button class="${v.cls}" data-act="more" data-id="${x}"><small>${esc(nomeManut(a, x))}</small><b>${esc(v.tx)}</b></button>`; }).join("")}</div>` : ""); },
  gesti: id => { const a = apDi(id), st = stato(a), p = pausaDi(a), r = riprendiDi(a);
    if (inPausa(a) && r) return { tocco: () => premi(r).then(() => toast("▶ " + t("Riprendo", "Resuming"))).catch(() => {}), aiuto: t("Tocca il disegno per riprendere", "Tap the drawing to resume") };
    if (st.k === "on" && p) return { tocco: () => premi(p).then(() => toast("⏸ " + t("In pausa", "Paused"))).catch(() => {}), aiuto: t("Tocca il disegno per mettere in pausa", "Tap the drawing to pause") };
    return {}; },
});
Object.assign(ACT, {
  ogApPremi: el => premi(el.dataset.id).then(() => toast("✓ " + nm(el.dataset.id))).catch(() => {}),
  ogApPresa: el => { const a = apDi(el.dataset.id); if (!a?.switch) return; const on = S[a.switch].state === "on";
    svc(domain(a.switch), on ? "turn_off" : "turn_on", {}, { entity_id: a.switch }).then(() => toast("🔌 " + (on ? t("Presa spenta", "Plug off") : t("Presa accesa", "Plug on")))).catch(() => {}); },
});

function pagina() {
  const L = elenco();
  return `<div class="g g3" ${UI.edit && isAdmin() ? `data-tr="elettrodomestici"` : ""}>${L.map(scheda).join("")}
    ${cardAnnuncioSan()}
    ${!L.length ? card("🧺 " + t("Elettrodomestici", "Appliances"), empty(t("Non ho trovato elettrodomestici. Aggiungili con ＋: basta una presa smart che misura i consumi.", "No appliances found. Add them with ＋: a smart plug with power metering is enough.")), { cls: "span3" }) : ""}
    ${isAdmin() ? `<section class="card span3 row" style="gap:8px;flex-wrap:wrap"><button class="add1" data-act="apNew" style="flex:1"><span>＋</span>${t("Aggiungi elettrodomestico", "Add appliance")}</button>
      ${Array.isArray(LAYOUT.appliances) ? `<button class="btn sm" data-act="apAuto">✨ ${t("Torna a quelli trovati da soli", "Back to auto-detected")}</button>` : ""}
      ${UI.edit && L.length > 1 ? `<p class="small muted" style="flex-basis:100%;margin:2px 0 0">${t("Trascina le schede per cambiarne l'ordine: vale anche nella Home.", "Drag the cards to change their order: it applies on Home too.")}</p>` : ""}</section>` : ""}
  </div>`;
}
/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Lavatrice, asciugatrice e lavastoviglie: se stanno andando, quando finiscono e quanto consumano.", "Washer, dryer and dishwasher: whether they're running, when they finish and how much they use."),
  serve: t("Una presa smart che misura i consumi, oppure l'integrazione del produttore dell'elettrodomestico.", "A smart plug that measures power, or the appliance maker's integration."),
  passi: [t("Collega l'elettrodomestico a una presa smart che misura i consumi e aggiungila a Home Assistant.", "Plug the appliance into a smart plug that measures power and add it to Home Assistant."),
    t("Se la presa si chiama come l'elettrodomestico («Lavatrice»…) lo trovo da solo; altrimenti Elettrodomestici → ＋.", "If the plug is named after the appliance («Washer»…) I find it by myself; otherwise Appliances → ＋.")],
  anteprima: [["🧺", t("Lavatrice", "Washer"), t("finisce tra 25 min", "done in 25 min"), "1,9 kW"]] };
page("elettrodomestici", { richiede: RICHIEDE, title: t("Elettrodomestici", "Appliances"), short: t("Elettrod.", "Appliances"), icon: "🧺", order: 32, editable: true, show: () => elenco().length > 0 || isAdmin(),
  badge: () => elenco().some(a => stato(a).k === "done"), render: pagina });
