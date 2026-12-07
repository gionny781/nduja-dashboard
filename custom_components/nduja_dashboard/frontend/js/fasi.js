/* Fasi degli elettrodomestici (0.8.15): a che punto è il programma, detto in chiaro.
   1. Se l'elettrodomestico dice la sua fase (SmartThings «job state», LG ThinQ «run state», Miele «program phase», Home Connect…)
      la traduco in una delle fasi della plancia, qualunque sia la lingua dell'entity_id (conta il valore, non il nome).
   2. Altrimenti la stimo dalla potenza con soglie che ognuno regola in ✏️ (riscaldamento, centrifuga, asciugatura): «stimata».
   Qui ci sono anche i dettagli del programma (temperatura, giri, risciacqui, livello di asciugatura) e i passi da mostrare nella barra.
   Solo funzioni che leggono gli stati: niente chiamate a Home Assistant. */
import { S, REG, t, ok, attr, nm, deviceClass, idsDispositivo, fnum } from "./core.js";

/** le fasi della plancia, nell'ordine in cui di solito arrivano: [chiave, nome] */
export const FASI = () => [
  ["attesa", t("Partenza ritardata", "Delayed start")], ["pesatura", t("Pesatura", "Weighing")], ["prelavaggio", t("Prelavaggio", "Pre-wash")],
  ["lavaggio", t("Lavaggio", "Washing")], ["risciacquo", t("Risciacquo", "Rinsing")], ["centrifuga", t("Centrifuga", "Spinning")],
  ["asciugatura", t("Asciugatura", "Drying")], ["raffreddamento", t("Raffreddamento", "Cooling down")], ["antipiega", t("Antipiega", "Anti-crease")],
  ["finito", t("Finito", "Done")]];
export const nomeFase = k => FASI().find(x => x[0] === k)?.[1] || "";

/* i valori dei produttori (scritti senza spazi, trattini e maiuscole) → fase della plancia.
   null = fermo o in pausa (non è una fase: lo dice già lo stato). L'ordine dei controlli «contiene» conta: prima i più lunghi. */
const ESATTI = {
  weightsensing: "pesatura", laundrysensing: "pesatura", weighing: "pesatura", detecting: "pesatura", detectingload: "pesatura", sensing: "pesatura", loaddetection: "pesatura", pesatura: "pesatura",
  prewash: "prelavaggio", prewashing: "prelavaggio", soak: "prelavaggio", soaking: "prelavaggio", ammollo: "prelavaggio", prelavaggio: "prelavaggio", predishwash: "prelavaggio", prerinse: "prelavaggio", prerinsing: "prelavaggio",
  wash: "lavaggio", washing: "lavaggio", mainwash: "lavaggio", maindishwash: "lavaggio", airwash: "lavaggio", airwashing: "lavaggio", aiwash: "lavaggio", steam: "lavaggio", steaming: "lavaggio",
  sanitizing: "lavaggio", sanitize: "lavaggio", hygiene: "lavaggio", heating: "lavaggio", heatingup: "lavaggio", running: null, lavaggio: "lavaggio", dishwash: "lavaggio", cleaning: "lavaggio",
  rinse: "risciacquo", rinsing: "risciacquo", rinses: "risciacquo", airinse: "risciacquo", finalrinse: "risciacquo", intermediaterinse: "risciacquo", rinsehold: "risciacquo", risciacquo: "risciacquo",
  spin: "centrifuga", spinning: "centrifuga", aispin: "centrifuga", drain: "centrifuga", draining: "centrifuga", predrain: "centrifuga", centrifuga: "centrifuga", scarico: "centrifuga",
  dry: "asciugatura", drying: "asciugatura", aidrying: "asciugatura", dryingwithdooropen: "asciugatura", asciugatura: "asciugatura",
  cooling: "raffreddamento", cooldown: "raffreddamento", coolingdown: "raffreddamento", raffreddamento: "raffreddamento",
  wrinkleprevent: "antipiega", wrinklecare: "antipiega", wrinkleprevention: "antipiega", anticrease: "antipiega", crease: "antipiega", smoothing: "antipiega", antipiega: "antipiega",
  delaywash: "attesa", delaystart: "attesa", delayedstart: "attesa", delay: "attesa", reserved: "attesa", reservation: "attesa", programmed: "attesa", waitingtostart: "attesa", partenzaritardata: "attesa",
  finish: "finito", finished: "finito", end: "finito", ended: "finito", complete: "finito", completed: "finito", done: "finito", fine: "finito", finito: "finito", programended: "finito",
  none: null, idle: null, off: null, standby: null, ready: null, stop: null, stopped: null, initial: null, pause: null, paused: null, unknown: null, unavailable: null, inactive: null, on: null,
};
const CONTIENE = [["pesatur", "pesatura"], ["weigh", "pesatura"], ["sensing", "pesatura"], ["prewash", "prelavaggio"], ["prelav", "prelavaggio"], ["soak", "prelavaggio"],
  ["rinse", "risciacquo"], ["risciac", "risciacquo"], ["spin", "centrifuga"], ["centrif", "centrifuga"], ["drain", "centrifuga"], ["wrinkle", "antipiega"], ["crease", "antipiega"],
  ["antipieg", "antipiega"], ["cool", "raffreddamento"], ["raffredd", "raffreddamento"], ["drying", "asciugatura"], ["asciug", "asciugatura"], ["delay", "attesa"], ["ritard", "attesa"],
  ["wash", "lavaggio"], ["lavagg", "lavaggio"], ["finish", "finito"], ["complet", "finito"]];
const norm = v => String(v ?? "").toLowerCase().replace(/^[a-z]+\.enumtype\.[a-z]+\./, "").replace(/[^a-z0-9]/g, "");
/** la fase della plancia per un valore del produttore: chiave, null (fermo, in pausa) o undefined (non lo conosco) */
export function faseDa(v) {
  const n = norm(v); if (!n) return null;
  if (n in ESATTI) return ESATTI[n];
  for (const [p, k] of CONTIENE) if (n.includes(p)) return k;
  return undefined;
}

/* ---------- quali entità: fase, avanzamento in %, dettagli del programma ---------- */
const NOME_FASE = /job.?state|avanzamento(?!.?perc)|(^|[^a-z])fase|phase|cycle.?state|run.?state|wash.?state|dry.?state|program.?state|progress(?!.?perc)|operation.?phase|current.?course|stato.?ciclo/i;
const numerico = v => v !== "" && v != null && !isNaN(+v);
/** quanto un sensore sembra la fase del programma (0 = per niente) */
function punteggioFase(id) {
  if (!id.startsWith("sensor.") || !S[id]) return 0;
  const s = S[id].state, O = attr(id, "options") || [], nome = id + " " + nm(id);
  if (numerico(s) || /%/.test(attr(id, "unit_of_measurement") || "") || deviceClass(id) === "timestamp") return 0;
  const chiavi = new Set(O.map(faseDa).filter(Boolean));
  let p = chiavi.size >= 3 ? 10 : 0;
  if (NOME_FASE.test(nome)) p += 5;
  if (ok(id) && faseDa(s)) p += 2;
  if (/machine.?state|operation.?state|operating.?state|stato.?macchina|diagnos|connession|connection|alarm|allarme|error|codice/i.test(nome)) p -= 8;
  return p >= 7 ? p : 0;
}
/** il sensore della fase tra queste entità (le parenti dell'elettrodomestico), o null */
export function sensoreFase(ids) {
  let best = null, top = 0;
  for (const id of ids) { const p = punteggioFase(id); if (p > top) { top = p; best = id; } }
  return best;
}
/** il sensore dell'avanzamento in % tra queste entità, o null */
export function sensoreAvanzamento(ids) {
  return ids.find(id => id.startsWith("sensor.") && attr(id, "unit_of_measurement") === "%" && /progress|avanzament|percent|completion|completament|stato.?ciclo/i.test(id + " " + nm(id))
    && !/batter|humid|umid|detersiv|deterg|ammorb|softener|filter|filtro|signal|segnale|sale|salt/i.test(id + " " + nm(id))) || null;
}
/** a che punto è in % (0–100) dal sensore, o null */
export function percento(id) {
  if (!id || !ok(id)) return null;
  const v = parseFloat(S[id].state); return isNaN(v) || v < 0 || v > 100 ? null : v;
}

/* dettagli del programma: [chiave, icona, regola sul nome] — tra select, number e sensori dello stesso elettrodomestico */
const DETTAGLI = [
  ["temp", "🌡️", /water.?temp|wash.?temp|temperatura.?(di.?)?lavaggio|temperatura.?acqua|(^|[^a-z])temperatur|(^|[^a-z])temp([^a-z]|$)/i],
  ["giri", "🌀", /spin|centrifug|(^|[^a-z])giri|rpm/i],
  ["risc", "💧", /rinse|risciacq/i],
  ["secco", "☀️", /dry(ing)?.?level|livello.?(di.?)?asciug|dryness|grado.?asciug|dry.?option/i],
  ["prog", "📋", /(^|[^a-z])program(ma|me)?([^a-z]|$)|course|(^|[^a-z])ciclo([^a-z]|$)|(^|[^a-z])cycle([^a-z]|$)|wash.?program|lavaggio.?programma/i],
];
const NON_DETTAGLIO = /state|stato|count|conteg|contat|completion|complet|tempo|time|remaining|residu|fine|end|phase|fase|progress|avanzament|aid|brillant|hold.?time|device|dispositivo|switch_\d|power|potenza|energy|energia|alarm|allarm|diagnos|reminder|promemoria|delay|ritard|clean|pulizia/i;
const parola = s => { s = String(s).replace(/_/g, " ").trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
const LIVELLI = () => ({ damp: t("umido", "damp"), less: t("poco asciutto", "less dry"), normal: t("normale", "normal"), more: t("molto asciutto", "more dry"), very: t("extra asciutto", "very dry"),
  extra: t("extra asciutto", "extra dry"), iron: t("da stirare", "iron dry"), cupboard: t("da armadio", "cupboard dry"), low: t("basso", "low"), mid: t("medio", "medium"), medium: t("medio", "medium"), high: t("alto", "high") });
/** testo leggibile di un dettaglio, o "" se il valore non dice niente (codici come «1c», vuoto, non disponibile) */
function testoDettaglio(k, id) {
  if (!ok(id)) return "";
  const v = String(S[id].state), n = parseFloat(v);
  if (k === "temp") return /cold|fredd/i.test(v) ? t("a freddo", "cold") : !isNaN(n) && n > 0 && n <= 95 ? fnum(n, 0) + "°" : "";
  if (k === "giri") return /no.?spin|nospin/i.test(v) ? t("senza centrifuga", "no spin") : /rinse.?hold/i.test(v) ? t("stop con l'acqua", "rinse hold") : !isNaN(n) && n >= 100 ? fnum(n, 0) + t(" giri", " rpm") : "";
  if (k === "risc") return !isNaN(n) && n >= 0 && n <= 9 ? (n === 1 ? t("1 risciacquo", "1 rinse") : fnum(n, 0) + t(" risciacqui", " rinses")) : "";
  if (k === "secco") { const m = norm(v); return LIVELLI()[m] || (m ? parola(v) : ""); }
  if (k === "prog") return /^[0-9a-f]{1,3}$/i.test(v) || numerico(v) || /^(none|unknown|off|idle)$/i.test(v) ? "" : parola(v);
  return "";
}
/** i dettagli del programma tra queste entità: [[icona, testo, entity_id]] */
export function dettagli(ids) {
  const out = [];
  for (const [k, ic, re] of DETTAGLI) {
    const id = ids.find(x => /^(select|input_select|number|sensor)\./.test(x) && re.test(x + " " + nm(x)) && !NON_DETTAGLIO.test(x.replace(/^[a-z_]+\./, "").replace(/(temperatur[ae]?|centrifuga|risciacquo|ciclo|program\w*)/g, "")) && !(k === "risc" && /aid|brillant/i.test(x + nm(x)))
      && !(k === "temp" && (x.startsWith("sensor.") && !/wash|lavagg|water|acqua/i.test(x + " " + nm(x)))));
    const tx = id ? testoDettaglio(k, id) : "";
    if (tx) out.push([ic, tx, id]);
  }
  return out;
}

/* ---------- fase stimata dalla potenza ---------- */
/** soglie della stima (✏️ dell'elettrodomestico): W */
export const SOGLIE_FASE = { caldoW: 1200, centrW: 250, asciugW: 400 };
export const sogliaFase = (a, k) => { const v = parseFloat(String(a[k] ?? "").replace(",", ".")); return isNaN(v) || v <= 0 ? SOGLIE_FASE[k] : v; };
/** da questo tipo so stimare la fase? */
export const stimabile = tipo => ["lavatrice", "asciugatrice", "lavastoviglie"].includes(tipo);
/** fase stimata: w = potenza adesso, P = campioni del ciclo in corso [{ t, me }] (per sapere cosa è già successo), quiete = movimento dopo «finito».
    → { k, caldo } oppure null */
export function stimaFase(tipo, a, w, P = [], quiete = false) {
  if (w == null || !stimabile(tipo)) return null;
  if (quiete && tipo !== "lavastoviglie") return { k: "antipiega" };
  const caldo = sogliaFase(a, "caldoW"), centr = sogliaFase(a, "centrW"), asc = sogliaFase(a, "asciugW");
  if (tipo === "lavatrice") {
    if (w >= caldo) return { k: "lavaggio", caldo: true };
    if (w >= centr) return { k: "centrifuga" };
    return { k: P.some(p => p.me >= centr && p.me < caldo) ? "risciacquo" : "lavaggio" };   // dopo la prima centrifuga, il giro lento è un risciacquo
  }
  if (tipo === "asciugatrice") {
    if (w >= asc) return { k: "asciugatura", caldo: true };
    return { k: P.some(p => p.me >= asc) ? "raffreddamento" : "asciugatura" };   // gira senza scaldare: all'inizio parte, dopo l'asciugatura raffredda
  }
  /* lavastoviglie: quante volte ha già scaldato (tratti sopra la soglia) */
  if (w >= caldo) return { k: "lavaggio", caldo: true };
  let scaldate = 0, sopra = false; for (const p of P) { const s = p.me >= caldo; if (s && !sopra) scaldate++; sopra = s; }
  return { k: scaldate === 0 ? "prelavaggio" : scaldate === 1 ? "risciacquo" : "asciugatura" };
}

/* ---------- passi del programma, per la barra ---------- */
/** i passi da mostrare: opzioni = le fasi che il sensore conosce, cur = fase di adesso, extra = { prelavaggio, antipiega, lavasciuga } accesi */
export function passi(tipo, opzioni, cur, extra = {}) {
  const O = new Set(opzioni), c = cur;
  if (tipo === "lavatrice") return [O.has("pesatura") || c === "pesatura" ? "pesatura" : null, extra.prelavaggio || c === "prelavaggio" ? "prelavaggio" : null, "lavaggio", "risciacquo", "centrifuga",
    c === "asciugatura" || extra.lavasciuga ? "asciugatura" : null, "finito"].filter(Boolean);
  if (tipo === "asciugatrice") return ["asciugatura", O.has("raffreddamento") || c === "raffreddamento" ? "raffreddamento" : null, extra.antipiega || O.has("antipiega") || c === "antipiega" ? "antipiega" : null, "finito"].filter(Boolean);
  if (tipo === "lavastoviglie") return ["prelavaggio", "lavaggio", "risciacquo", "asciugatura", "finito"];
  return [];
}
/** le fasi che un sensore conosce (dalle sue opzioni) */
export const opzioniFase = id => [...new Set((attr(id, "options") || []).map(faseDa).filter(Boolean))];
/** un interruttore acceso dello stesso elettrodomestico che parla di quella cosa (prelavaggio, antipiega) */
export const accesoTra = (ids, re) => ids.some(x => /^(switch|binary_sensor|select)\./.test(x) && re.test(x + " " + nm(x)) && ["on", "true"].includes(String(S[x]?.state).toLowerCase()));
/** entità degli stessi dispositivi */
export const delDispositivo = ids => { const D = new Set(ids.filter(x => x && S[x]).map(x => REG[x]?.device).filter(Boolean)); return [...D].flatMap(d => idsDispositivo(d)); };
