/* 💧 Programmi dell'irrigazione (0.8.4, #5): un vero programmatore, che lavora anche a plancia chiusa, al posto di Irrigea e simili.
   - Programmi («Mattina», «Sera»…): giorni della settimana o «ogni N giorni», uno o più orari oppure «X minuti prima dell'alba»,
     zone in sequenza con la loro durata (ordine trascinabile) e una pausa tra una zona e l'altra, interruttore acceso/spento.
   - In Home Assistant la plancia crea e tiene aggiornati (solo amministratori, come il distacco dei carichi):
       · lo script «'Nduja · irrigazione · programmi» (script.nduja_irrigazione_programmi, mode queued: una zona alla volta,
         un programma che parte mentre ne gira un altro aspetta il suo turno). Prima di partire controlla sospensione, pioggia di oggi
         e previsione; poi apre una zona alla volta per i minuti × stagione, con l'umidità del terreno se scelta;
       · un'automazione «'Nduja · irrigazione · <programma>» per ogni programma acceso (orari, alba, giorni);
       · l'automazione «'Nduja · irrigazione · pioggia»: se inizia a piovere chiude le zone aperte e ferma i programmi;
         se la pioggia di oggi supera X mm sospende i programmi fino al giorno dopo (o per N giorni).
     Registro, programma in corso e sospensione stanno nei dati della casa (sezione «irrigazione», irrigazione.py), il sensore
     sensor.nduja_irrigazione li mostra allo script.
   - Litri d'acqua: con un contatore (o un flussimetro) della linea del giardino i litri veri; senza, portata della zona (L/min)
     × minuti di apertura reali dalla cronologia delle valvole, segnati come «stimati».
   Scelte della casa in LAYOUT.irrig (solo amministratori):
     programmi: [{ id, nome, on, giorni?: [1-7] (lun=1), ogni?: N, da?: "AAAA-MM-GG", orari: ["HH:MM"], alba?: min, zone: [{ id, min }], pausa?: s }],
     stagione?: %, zcfg: { zona: { umid?: sensore | "none", usa?: true, soglia?: %, portata?: L/min } },
     piog: { chiudi?: false, sensori?: [], meteo?: true, pluvio?: sensore | "none", mm?: X, giorni?: N, prev?: false, prevMm?: Y },
     avvisi: { servizi: [notify], alexa: [media_player], tipo: "announce" | "tts", eventi: [..], testi: { evento: testo } },
     acqua: { contatore?: sensore, prezzo?: €/m³, inizio?: "MM-GG" }, esterna?: "nduja" | "tengo", firmaP, linguaP */
import { S, REG, ACT, CHG, LAYOUT, UI, VISTE, HOOKS, t, IT, LOC, esc, nm, ok, attr, unit, fnum, ago, hhmm, card, render, toast, openSheet, closeSheet,
  isAdmin, api, ws, svc, cached, uncache, sGet, sSet, memoGen, idsDi, deviceClass, domain, areaOf, etichettaNduja, ESEMPIO, weatherEnt, forecast, WX, allEnts } from "./core.js";
import { cambia, scegli } from "./edit.js";
import { casa } from "./casa.js";
import { TRASCINA } from "./trascina.js";
import { barre } from "./grafici.js";
import { sensore as sensoreMeteo } from "./pages/meteo.js";

/** quello che serve della pagina Irrigazione (lo mette pages/irrigazione.js): zone, contesto, stato e i nomi */
export const IRR = { zone: () => [], ctx: id => ({ id, d: domain(id), p: "", run: null }), attiva: () => false, servizi: () => null, secco: () => 25, zuppo: () => 60,
  terreni: () => [], durTxt: ms => Math.round(ms / 6e4) + " min", quando: d => new Date(d).toLocaleString(LOC) };

/** fino a quando dura una sospensione o una pausa, con il mese (0.8.8.2, #24: prima usciva «lun 1 23:59», senza mese):
    «fino a stasera», «fino a domani sera», «fino a sabato 5 dicembre», «fino al 1° marzo», «fino all'8 marzo 2028» (l'anno solo se non è quest'anno),
    con «alle 7:00» solo se non finisce a fine giornata. In inglese «until tonight», «until Saturday 5 December», «until 1 March». */
export function finoA(x) {
  const d = new Date(x); if (isNaN(d)) return "";
  const g0 = y => { const z = new Date(y); z.setHours(0, 0, 0, 0); return z.getTime(); };
  const g = Math.round((g0(d) - g0(Date.now())) / 864e5), sera = d.getHours() === 23 && d.getMinutes() === 59, ora = sera ? "" : t(" alle ", " at ") + hhmm(d);
  if (g <= 0) return sera ? t("fino a stasera", "until tonight") : t("fino alle ", "until ") + hhmm(d);
  if (g === 1) return sera ? t("fino a domani sera", "until tomorrow night") : t("fino a domani", "until tomorrow") + ora;
  const anno = d.getFullYear() !== new Date().getFullYear(), sett = g < 7;
  if (IT) {
    const n = d.getDate(), num = n === 1 ? "1°" : String(n), mese = d.toLocaleDateString("it-IT", { month: "long" }) + (anno ? " " + d.getFullYear() : "");
    return (sett ? "fino a " + d.toLocaleDateString("it-IT", { weekday: "long" }) + " " : n === 8 || n === 11 ? "fino all'" : "fino al ") + num + " " + mese + ora;
  }
  return "until " + d.toLocaleDateString(LOC, { ...(sett ? { weekday: "long" } : {}), day: "numeric", month: "long", ...(anno ? { year: "numeric" } : {}) }) + ora;
}
/** lo stesso nel modello delle automazioni (Jinja), per il motivo «sospesa fino al 1° marzo» nel registro e negli avvisi sul telefono */
const finoJ = f => `{% set d = as_local(as_datetime(${f})) %}{% set sera = d.hour == 23 and d.minute == 59 %}`
  + (IT ? `fino {{ "all'" if d.day in [8, 11] else "al " }}{{ d.day }}{{ "°" if d.day == 1 else "" }} {{ ["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"][d.month - 1] }}`
    : `until {{ d.day }} {{ ["January","February","March","April","May","June","July","August","September","October","November","December"][d.month - 1] }}`)
  + `{{ (" " ~ d.year) if d.year != now().year else "" }}{{ "" if sera else ("${t(" alle ", " at ")}" ~ d.strftime("%H:%M")) }}`;

export const SCRIPT_P = "script.nduja_irrigazione_programmi", SCR_ID = "nduja_irrigazione_programmi";
const AUT = "nduja_irr_", AUT_PIOGGIA = "nduja_irr_pioggia", SENS = "sensor.nduja_irrigazione";
const I = () => LAYOUT.irrig || {};
const J = v => JSON.stringify(v);
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const virg = v => IT ? String(v).replace(".", ",") : String(v);

/* ================= scelte ================= */
export const programmi = () => (Array.isArray(I().programmi) ? I().programmi : []).filter(p => p && p.id && typeof p.nome === "string");
/** stagione: percentuale che allunga o accorcia tutte le durate (100 se non scegli; da 10 a 200) */
export const stagione = () => { const v = +I().stagione; return v >= 10 && v <= 200 ? Math.round(v) : 100; };
const zcfg = id => I().zcfg?.[id] || {};
const PG = () => I().piog || {};
const PDEF = { mm: 5, giorni: 0, prevMm: 5, pausa: 30, soglia: 60 };
const num = (v, d, a, b) => { const n = +v; return v != null && v !== "" && !isNaN(n) ? lim(n, a, b) : d; };
export const reg = {
  mm: () => num(PG().mm, PDEF.mm, .5, 200), giorni: () => Math.round(num(PG().giorni, PDEF.giorni, 0, 7)), prevMm: () => num(PG().prevMm, PDEF.prevMm, .5, 200),
  chiudi: () => PG().chiudi !== false, prev: () => PG().prev !== false, meteo: () => PG().meteo !== false,
};
/** zone che un programma può usare: tutte quelle della pagina tranne gli script e le stazioni OpenSprinkler senza sensore «in funzione» */
export const zoneProg = () => IRR.zone().filter(id => { const c = IRR.ctx(id); return ["switch", "valve", "input_boolean"].includes(c.d) && !(c.p === "opensprinkler" && !c.run); });
/** l'entità che dice se la zona sta irrigando (Hydrawise e OpenSprinkler hanno un sensore a parte) */
const statoDi = c => c.run && (c.p === "hydrawise" || c.p === "opensprinkler") ? c.run : c.id;

/* ---------- umidità del terreno della zona: scelta in ✏️, altrimenti un sensore nella stessa stanza o con lo stesso nome ---------- */
const parole = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^(irrigazione|irrigatore|zona|zone|valvola|valve|switch|sensore|sensor|umidita|moisture|soil|terreno|gocciolatore|drip|sprinkler)$/.test(w));
export function umidDi(id) {
  const v = zcfg(id).umid; if (v === "none") return null; if (v && S[v]) return v;
  return umidAuto().get(id) || null;
}
/** sensori del terreno abbinati da soli alle zone: per parole del nome in comune (prato, orto, siepe…), altrimenti l'unico nella stessa stanza.
    Un sensore va a una zona sola: se due zone hanno lo stesso punteggio non lo do a nessuna (si sceglie in ✏️). Rifatto quando cambiano zone o sensori */
let UA = null, UAk = "";
function umidAuto() {
  const T = IRR.terreni(), Z = IRR.zone(), k = Z.join() + "|" + T.join() + "|" + Z.map(nm).join();
  if (UA && UAk === k) return UA;
  const punti = (z, s) => { const W = parole(z.split(".")[1] + " " + nm(z)); return parole(s.split(".")[1] + " " + nm(s)).filter(w => W.includes(w)).length; };
  const M = new Map();
  for (const s of T) {
    const P = Z.map(z => [z, punti(z, s)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    if (P.length && (P.length === 1 || P[0][1] > P[1][1])) { if (!M.has(P[0][0])) M.set(P[0][0], s); continue; }
    if (!P.length) { const a = areaOf(s), Za = a ? Z.filter(z => areaOf(z) === a) : []; if (Za.length === 1 && !M.has(Za[0])) M.set(Za[0], s); }
  }
  UA = M; UAk = k; return M;
}
export const usaUmid = id => zcfg(id).usa === true && !!umidDi(id);
export const sogliaUmid = id => num(zcfg(id).soglia, IRR.zuppo() || PDEF.soglia, 1, 100);
/** il valore dell'umidità della zona per i disegni: { v, k: secco | ok | zuppo, id } o null */
export function umidZona(id) {
  const s = umidDi(id); if (!s || !ok(s)) return null;
  const v = parseFloat(S[s].state); if (isNaN(v)) return null;
  const sec = IRR.secco(), zup = usaUmid(id) ? sogliaUmid(id) : IRR.zuppo();
  return { v, id: s, k: v < sec ? "secco" : v > zup ? "zuppo" : "ok" };
}

/* ---------- sensori della pioggia ---------- */
const sMeteo = k => { try { return sensoreMeteo(k); } catch { return null; } };
/** «sta piovendo»: i sensori scelti, altrimenti quello della stazione (sì/no o intensità) */
export function sensoriPioggia() {
  const L = (PG().sensori || []).filter(id => S[id]); if (L.length) return L;
  return [sMeteo("piove"), sMeteo("intensita")].filter(id => id && S[id]);
}
/** il pluviometro con la pioggia di oggi */
export function pluvio() { const v = PG().pluvio; if (v === "none") return null; if (v && S[v]) return v; const s = sMeteo("pioggia"); return s && S[s] ? s : null; }
/** millimetri di una lettura (anche in pollici) */
const mmK = id => /^in/i.test(unit(id)) ? 25.4 : /^cm/i.test(unit(id)) ? 10 : 1;
const mmDi = id => { const v = parseFloat(S[id]?.state); return isNaN(v) ? null : v * mmK(id); };

/* ---------- avvisi ---------- */
const AV = () => I().avvisi || {};
const EVENTI = () => [["parte", "▶️ " + t("Parte un programma", "A schedule starts")], ["fine", "✅ " + t("Finisce un programma", "A schedule ends")], ["zona", "💧 " + t("Parte una zona", "A zone starts")],
  ["zonaFine", "■ " + t("Finisce una zona", "A zone ends")], ["salta", "⏭️ " + t("Salta (pioggia, terreno…)", "Skipped (rain, soil…)")], ["pioggia", "🌧️ " + t("Pioggia: chiudo o sospendo", "Rain: closing or suspending")]];
const EV_DEF = ["parte", "fine", "salta", "pioggia"];
const eventi = () => Array.isArray(AV().eventi) ? AV().eventi : EV_DEF;
export const TESTI = () => ({ parte: t("💧 Parte l'irrigazione «{programma}»", "💧 «{programma}» watering starts"), fine: t("✅ Irrigazione «{programma}» finita", "✅ «{programma}» watering done"),
  zona: t("💧 {zona}: {minuti} minuti", "💧 {zona}: {minuti} minutes"), zonaFine: t("■ {zona} chiusa", "■ {zona} closed"),
  salta: t("⏭️ Irrigazione «{programma}» saltata: {motivo}", "⏭️ «{programma}» watering skipped: {motivo}"), pioggia: t("🌧️ {motivo}", "🌧️ {motivo}") });
const testo = k => { const v = AV().testi?.[k]; return typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : TESTI()[k]; };
const SEGNAPOSTO = ["programma", "zona", "motivo", "minuti"];
/** testo dell'utente → Jinja: solo i segnaposto diventano variabili, le altre parentesi graffe si tolgono (niente modelli nascosti nel testo) */
const jinja = s => String(s).split(/(\{(?:programma|zona|motivo|minuti)\})/).map(p => { const m = /^\{(\w+)\}$/.exec(p);
  return m && SEGNAPOSTO.includes(m[1]) ? `{{ ${{ programma: "programma", zona: "zn", motivo: "motivo", minuti: "minuti" }[m[1]]} }}` : p.replace(/[{}]/g, ""); }).join("");
function servizi() { const s = IRR.servizi() || {}; return s; }
const telefoni = () => Object.keys(servizi().notify || {}).filter(k => !["send_message", "persistent_notification", "notify"].includes(k) && !k.startsWith("alexa_media")).sort();
const echi = () => idsDi("media_player").filter(id => REG[id]?.platform === "alexa_media" && !REG[id]?.hidden && S[id] && !/this_device|questo_dispositivo/i.test(id));
/** le azioni che mandano un avviso (telefono e Alexa), se quell'evento è scelto */
function avvisa(k, P) {
  if (!P.ev.includes(k)) return [];
  const msg = jinja(P.testi[k]), A = [];
  for (const s of P.tel) A.push({ action: "notify." + s, data: { title: "💧 'Nduja", message: msg }, continue_on_error: true });
  if (P.alexa.length) {
    const tipo = P.tipo === "tts" ? "tts" : "announce", sv = servizi().notify || {};
    if (sv.alexa_media || !P.alexa.every(x => sv["alexa_media_" + x.split(".")[1]])) A.push({ action: "notify.alexa_media", data: { message: msg, target: P.alexa, data: { type: tipo } }, continue_on_error: true });
    else P.alexa.forEach(x => A.push({ action: "notify.alexa_media_" + x.split(".")[1], data: { message: msg, data: { type: tipo } }, continue_on_error: true }));
  }
  return A;
}

/* ================= quello che va in Home Assistant ================= */
const cond = v => ({ condition: "template", value_template: v });
const ev = (tipo, extra = {}) => ({ action: "nduja_dashboard.irrigazione", data: { azione: "evento", tipo, programma: "{{ programma }}", ...extra }, continue_on_error: true });
/** apre la zona (minuti nella variabile «minuti»): il servizio dell'integrazione con la durata, se c'è; altrimenti accendo o apro */
function apri(c) {
  const SV = servizi(), ha = (d, s) => !!SV?.[d]?.[s];
  if (c.p === "rainbird" && c.d === "switch" && ha("rainbird", "start_irrigation")) return { action: "rainbird.start_irrigation", data: { entity_id: c.id, duration: "{{ [minuti | int, 1440] | min }}" } };
  if (c.p === "hydrawise" && c.run && ha("hydrawise", "start_watering")) return { action: "hydrawise.start_watering", data: { entity_id: c.run, duration: "{{ minuti | int }}" } };
  if (c.p === "rachio" && c.d === "switch" && ha("rachio", "start_watering")) return { action: "rachio.start_watering", data: { entity_id: c.id, duration: "{{ [minuti | int, 180] | min }}" } };
  if (c.p === "bhyve" && ha("bhyve", "start_watering")) return { action: "bhyve.start_watering", data: { entity_id: c.id, minutes: "{{ minuti | int }}" } };
  if (c.p === "opensprinkler") return { action: ha("opensprinkler", "run_station") ? "opensprinkler.run_station" : "opensprinkler.run", data: { entity_id: c.id, run_seconds: "{{ (minuti | int) * 60 }}" } };
  if (c.d === "valve") return { action: "valve.open_valve", target: { entity_id: c.id } };
  return { action: "homeassistant.turn_on", target: { entity_id: c.id } };
}
function chiudi(c) {
  const SV = servizi();
  if (c.p === "opensprinkler") return { action: "opensprinkler.stop", data: { entity_id: c.id }, continue_on_error: true };
  if (c.p === "bhyve" && SV?.bhyve?.stop_watering) return { action: "bhyve.stop_watering", data: { entity_id: c.id }, continue_on_error: true };
  if (c.d === "valve") return { action: "valve.close_valve", target: { entity_id: c.id }, continue_on_error: true };
  return { action: "homeassistant.turn_off", target: { entity_id: c.id }, continue_on_error: true };
}
const perZona = (Z, f) => ({ choose: Z.map(c => ({ conditions: [cond(`{{ z == ${J(c.id)} }}`)], sequence: [f(c)] })) });
const ACCESI = "['on', 'open', 'opening']";
/** tutto quello che serve, già risolto: si confronta con la firma per sapere se va riscritto */
export function progetto() {
  const Z = zoneProg().map(IRR.ctx), av = AV(), sv = servizi();
  const zone = Z.map(c => { const u = umidDi(c.id); return { c, n: nm(c.id), on: statoDi(c), u: u || "", usa: usaUmid(c.id), s: sogliaUmid(c.id) }; });
  const pl = pluvio(), w = weatherEnt();
  return {
    zone, pct: stagione(), pl, plK: pl ? mmK(pl) : 1, mm: reg.mm(), giorni: reg.giorni(), w: reg.prev() && w ? w : null, prevMm: reg.prevMm(),
    chiudi: reg.chiudi(), sp: sensoriPioggia(), meteoPiove: reg.meteo() && !sensoriPioggia().length && !!w ? w : null,
    progs: programmi().filter(p => p.on !== false && (p.zone || []).some(z => Z.some(c => c.id === z.id))),
    ev: eventi(), tel: (av.servizi || []).filter(s => !sv.notify || sv.notify[s]).sort(), alexa: (av.alexa || []).filter(id => S[id]).sort(), tipo: av.tipo || "announce",
    testi: Object.fromEntries(Object.keys(TESTI()).map(k => [k, testo(k)])), it: IT, timer: !!S["script.nduja_irrigazione"],
  };
}
const SOSPESA = `{% set f = state_attr(${J(SENS)}, 'sospesa_fino') %}{{ f is not none and as_datetime(f) is not none and as_datetime(f) > now() }}`;
const fmtMm = v => IT ? `{{ '%.1f' | format(${v}) | replace('.', ',') }}` : `{{ '%.1f' | format(${v}) }}`;
/** fino a quando sospendere per la pioggia di oggi: oggi alle 23:59, più i giorni scelti */
const FINO = g => `{{ (today_at('23:59:59') + timedelta(days=${g})).isoformat() }}`;
const finoTxt = g => g === 0 ? t("fino a domani", "until tomorrow") : g === 1 ? t("anche domani", "tomorrow too") : t(`per altri ${g} giorni`, `for ${g} more days`);
/** lo script che fa girare i programmi */
export function scriptCfg(P = progetto()) {
  const Zc = P.zone.map(z => z.c);
  const ZC = Object.fromEntries(P.zone.map(z => [z.c.id, { n: z.n, on: z.on, u: z.u, usa: z.usa, s: z.s }]));
  const APERTA = `{{ states(info.on) in ${ACCESI} }}`;
  const UMIDA = `(info.usa and info.u != '' and is_number(states(info.u)) and states(info.u) | float >= info.s)`;
  const controlli = [
    { if: [cond(SOSPESA)], then: [
      { variables: { motivo: t("sospesa ", "suspended ") + finoJ(`state_attr(${J(SENS)}, 'sospesa_fino')`) + `{% set m = state_attr(${J(SENS)}, 'motivo') %}{% if m %} (${"{{ m }}"}){% endif %}` } },
      ev("saltato", { motivo: "{{ motivo }}" }), ...avvisa("salta", P), { stop: "sospesa" }] },
  ];
  if (P.pl) controlli.push({ if: [cond(`{{ is_number(states(${J(P.pl)})) and (states(${J(P.pl)}) | float) * ${P.plK} >= ${P.mm} }}`)], then: [
    { variables: { motivo: fmtMm(`(states(${J(P.pl)}) | float) * ${P.plK}`) + t(" mm di pioggia oggi", " mm of rain today") } },
    { action: "nduja_dashboard.irrigazione", data: { azione: "sospendi", fino: FINO(P.giorni), motivo: "{{ motivo }}" }, continue_on_error: true },
    ev("saltato", { motivo: "{{ motivo }}" }), ...avvisa("salta", P), { stop: "pioggia di oggi" }] });
  if (P.w) controlli.push(
    { action: "weather.get_forecasts", target: { entity_id: P.w }, data: { type: "hourly" }, response_variable: "fo", continue_on_error: true },
    { action: "weather.get_forecasts", target: { entity_id: P.w }, data: { type: "daily" }, response_variable: "fg", continue_on_error: true },
    /* le prossime 24 ore dalla previsione oraria; senza, dal giorno che contiene «fra 12 ore» della previsione giornaliera */
    { variables: { mm_prev: `{% set W = ${J(P.w)} %}{% set H = fo[W].forecast if fo is defined and fo and W in fo and fo[W].forecast else [] %}`
      + `{% set ns = namespace(t=0, n=0) %}{% for f in H %}{% set d = as_datetime(f.datetime) %}{% if d is not none and d <= now() + timedelta(hours=24) and d > now() - timedelta(hours=1) %}{% set ns.t = ns.t + (f.precipitation | float(0)) %}{% set ns.n = ns.n + 1 %}{% endif %}{% endfor %}`
      + `{% if ns.n == 0 %}{% set G = fg[W].forecast if fg is defined and fg and W in fg and fg[W].forecast else [] %}{% set k = (now() + timedelta(hours=12)).date() %}`
      + `{% for f in G %}{% set d = as_datetime(f.datetime) %}{% if d is not none and as_local(d).date() == k %}{% set ns.t = ns.t + (f.precipitation | float(0)) %}{% endif %}{% endfor %}{% endif %}{{ ns.t | round(1) }}` } },
    { if: [cond(`{{ mm_prev | float(0) >= ${P.prevMm} }}`)], then: [
      { variables: { motivo: t("previsti ", "forecast ") + fmtMm("mm_prev | float(0)") + t(" mm nelle prossime 24 ore", " mm in the next 24 hours") } },
      ev("saltato", { motivo: "{{ motivo }}" }), ...avvisa("salta", P), { stop: "previsione" }] });
  const zonaVar = { z: "{{ repeat.item.id }}", info: `{{ zc.get(repeat.item.id, {'n': repeat.item.id, 'on': repeat.item.id, 'u': '', 'usa': false, 's': 100}) }}`,
    minuti: `{{ [1, ((repeat.item.min | float(0)) * pct / 100) | round(0) | int] | max }}`, zn: `{{ zc.get(repeat.item.id, {}).get('n', repeat.item.id) }}` };
  return {
    alias: "'Nduja · " + t("irrigazione · programmi", "irrigation · schedules"), icon: "mdi:sprinkler-variant", mode: "queued", max: 10,
    description: t("Creato da 'Nduja Dashboard (pagina Irrigazione): fa girare i programmi, una zona alla volta. Un programma che parte mentre ne gira un altro aspetta il suo turno. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Irrigation page): runs the schedules, one zone at a time. A schedule starting while another runs waits its turn. Change it from the dashboard."),
    fields: {
      programma: { name: t("Programma", "Schedule"), required: true, selector: { text: {} } },
      zone: { name: t("Zone", "Zones"), description: "[{id, min}]", required: true, selector: { object: {} } },
      pausa: { name: t("Pausa tra le zone (secondi)", "Pause between zones (seconds)"), default: 30, selector: { number: { min: 0, max: 600, unit_of_measurement: "s" } } },
      manuale: { name: t("Avvio a mano (senza controlli della pioggia)", "Manual start (no rain checks)"), default: false, selector: { boolean: {} } },
    },
    sequence: [
      { variables: { zc: ZC, pct: P.pct, motivo: "", minuti: 0, zn: "", z: "" } },
      { if: [cond("{{ not (manuale | default(false)) }}")], then: controlli },
      ev("parte"), ...avvisa("parte", P),
      { repeat: { for_each: "{{ zone }}", sequence: [
        { variables: zonaVar },
        { if: [cond(`{{ ${UMIDA} }}`)], then: [
          { variables: { motivo: "{{ zn }}: " + t("terreno al ", "soil at ") + "{{ states(info.u) | float | round(0) | int }}%" } },
          ev("zona_saltata", { zona: "{{ z }}", motivo: "{{ motivo }}" }), ...avvisa("salta", P)],
        else: [
          perZona(Zc, apri),
          { wait_template: APERTA, timeout: { seconds: 45 }, continue_on_timeout: true },
          { if: [cond("{{ not wait.completed }}")], then: [
            { variables: { motivo: t("non si è aperta", "it didn't open") } },
            ev("errore", { zona: "{{ z }}", motivo: "{{ motivo }}" }), perZona(Zc, chiudi)],
          else: [
            { variables: { da: "{{ now().isoformat() }}" } },
            ev("zona", { zona: "{{ z }}", minuti: "{{ minuti }}" }), ...avvisa("zona", P),
            { wait_template: `{{ not (states(info.on) in ${ACCESI}) or ${UMIDA} }}`, timeout: { minutes: "{{ minuti }}" }, continue_on_timeout: true },
            { variables: { motivo: `{% if not wait.completed %}{% elif states(info.on) not in ${ACCESI} %}${t("chiusa da fuori", "closed elsewhere")}{% else %}${t("terreno al ", "soil at ")}{{ states(info.u) | float | round(0) | int }}%{% endif %}`,
              minuti: "{{ ((as_timestamp(now()) - as_timestamp(da)) / 60) | round(1) }}" } },
            perZona(Zc, chiudi),
            ev("zona_fine", { zona: "{{ z }}", minuti: "{{ minuti }}", motivo: "{{ motivo }}" }), ...avvisa("zonaFine", P)] }] },
        { if: [cond("{{ not repeat.last and (pausa | int(30)) > 0 }}")], then: [{ delay: { seconds: "{{ pausa | int(30) }}" } }] },
      ] } },
      { variables: { motivo: "" } },
      ev("fine"), ...avvisa("fine", P),
    ],
  };
}
const WD = ["", "mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const oraOk = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "");
/** l'automazione di un programma: quando parte e con quali zone */
export function autProg(p, P = progetto()) {
  const Zok = new Set(P.zone.map(z => z.c.id)), zone = (p.zone || []).filter(z => Zok.has(z.id)).map(z => ({ id: z.id, min: Math.round(lim(+z.min || 10, 1, 240)) }));
  const alba = p.alba != null && p.alba !== "" && !isNaN(+p.alba);
  const triggers = alba ? [{ trigger: "sun", event: "sunrise", offset: "-" + new Date(lim(+p.alba, 0, 600) * 6e4).toISOString().slice(11, 19) }]
    : [...new Set((p.orari || []).filter(oraOk))].sort().map(o => ({ trigger: "time", at: o + ":00" }));
  const G = (p.giorni || []).filter(g => g >= 1 && g <= 7);
  const conditions = p.ogni >= 2 ? [cond(`{{ ((now().date() - strptime(${J(p.da || oggiStr())}, '%Y-%m-%d').date()).days) % ${Math.round(p.ogni)} == 0 }}`)]
    : G.length && G.length < 7 ? [{ condition: "time", weekday: [...new Set(G)].sort().map(g => WD[g]) }] : [];
  return { id: AUT + p.id, alias: "'Nduja · " + t("irrigazione", "irrigation") + " · " + p.nome,
    description: t("Creata da 'Nduja Dashboard (pagina Irrigazione → Programmi). Si cambia dalla plancia.", "Created by 'Nduja Dashboard (Irrigation page → Schedules). Change it from the dashboard."),
    triggers, conditions,
    actions: [{ action: "script.turn_on", target: { entity_id: SCRIPT_P }, data: { variables: { programma: p.nome, zone, pausa: Math.round(lim(+(p.pausa ?? PDEF.pausa), 0, 600)), manuale: false } } }],
    /* script.turn_on aspetta che lo script cambi stato: se un altro programma sta girando, questo resta in coda e l'automazione «in corso».
       parallel: un secondo orario dello stesso programma non va perso */
    mode: "parallel", max: 10 };
}
/** l'automazione della pioggia: se inizia a piovere chiude, se ne è caduta tanta sospende */
export function autPioggia(P = progetto()) {
  const Zc = P.zone.map(z => z.c), triggers = [];
  if (P.chiudi) {
    for (const id of P.sp) triggers.push(id.startsWith("binary_sensor.") ? { trigger: "state", entity_id: id, to: "on", id: "inizia" } : { trigger: "numeric_state", entity_id: id, above: 0, id: "inizia" });
    if (P.meteoPiove) triggers.push({ trigger: "state", entity_id: P.meteoPiove, to: ["rainy", "pouring", "lightning-rainy"], id: "inizia" });
  }
  if (P.pl) triggers.push({ trigger: "numeric_state", entity_id: P.pl, above: +(P.mm / P.plK).toFixed(3), id: "tanta" });
  if (!triggers.length || !Zc.length) return null;
  const aperte = `{{ ${J(P.zone.map(z => z.on))} | select('is_state', 'on') | list | count > 0 or ${J(P.zone.map(z => z.on))} | select('is_state', 'open') | list | count > 0 }}`;
  const ferma = [{ action: "script.turn_off", target: { entity_id: [SCRIPT_P, ...(P.timer ? ["script.nduja_irrigazione"] : [])] }, continue_on_error: true },
    ...Zc.map(c => ({ ...chiudi(c) }))];
  const programma = "{{ state_attr('" + SENS + "', 'programma') or '' }}";
  return { id: AUT_PIOGGIA, alias: "'Nduja · " + t("irrigazione · pioggia", "irrigation · rain"),
    description: t("Creata da 'Nduja Dashboard (pagina Irrigazione): se inizia a piovere chiude le zone aperte e ferma i programmi; se la pioggia di oggi supera la soglia sospende i programmi. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Irrigation page): when it starts raining it closes open zones and stops the schedules; when today's rain goes over the threshold it suspends the schedules. Change it from the dashboard."),
    triggers, conditions: [],
    actions: [{ variables: { programma, zn: "", minuti: 0 } }, { choose: [
      { conditions: [{ condition: "trigger", id: "inizia" }, cond(aperte)], sequence: [
        { variables: { motivo: t("Inizia a piovere: ho chiuso l'irrigazione", "It's starting to rain: I closed the irrigation") } }, ...ferma,
        ev("fermato", { motivo: t("inizia a piovere", "it's starting to rain") }), ...avvisa("pioggia", P)] },
      { conditions: [{ condition: "trigger", id: "tanta" }], sequence: [
        { variables: { motivo: fmtMm(`(states(${J(P.pl)}) | float(0)) * ${P.plK}`) + t(" mm di pioggia oggi: programmi sospesi ", " mm of rain today: schedules suspended ") + finoTxt(P.giorni) } },
        { action: "nduja_dashboard.irrigazione", data: { azione: "sospendi", fino: FINO(P.giorni), motivo: fmtMm(`(states(${J(P.pl)}) | float(0)) * ${P.plK}`) + t(" mm di pioggia oggi", " mm of rain today") }, continue_on_error: true },
        { if: [cond(aperte)], then: [...ferma, ev("fermato", { motivo: t("troppa pioggia", "too much rain") })] },
        ...avvisa("pioggia", P)] },
    ] }], mode: "queued" };
}
/** impronta, per sapere se va riscritto */
const firma = x => { let h = 7; for (const ch of J(x)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
export const autIds = () => idsDi("automation").filter(e => String(attr(e, "id") || "").startsWith(AUT));
const autDi = id => idsDi("automation").find(e => attr(e, "id") === id) || null;
/** perché i programmi non possono girare (o null): manca il servizio (Home Assistant da riavviare) */
export function manca() {
  const sv = servizi(); if (!sv || !Object.keys(sv).length) return null;
  return !sv.nduja_dashboard?.irrigazione || !S[SENS] ? "riavvia" : null;
}
/** zone da chiudere per sicurezza se Home Assistant si riavvia: quelle dei programmi */
export const zoneDeiProgrammi = () => [...new Set(programmi().flatMap(p => (p.zone || []).map(z => z.id)))].filter(id => zoneProg().includes(id)).sort();
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie script e automazioni quando cambiano le scelte, i nomi o le zone (solo amministratori) */
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;
  if (!isAdmin() || scrivendo || ESEMPIO) return;
  try { await allinea0(forza); } finally { if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  if (!forza && Date.now() - provato < 30e3) return;
  if (!IRR.servizi()) return;   // servizi non ancora arrivati
  provato = Date.now();
  const I0 = I(), serve = programmi().length > 0;
  if (!forza && I0.linguaP && I0.linguaP !== (IT ? "it" : "en")) return;   // salvate da un amministratore in un'altra lingua
  if (serve && manca()) return;
  const P = progetto(), cfgS = serve ? scriptCfg(P) : null, A = serve ? P.progs.map(p => autProg(p, P)) : [], AP = serve ? autPioggia(P) : null;
  const f = serve ? firma([cfgS, A, AP]) : "";
  const giaA = autIds();
  if (!forza && f === (I0.firmaP || "") && (!serve || (S[SCRIPT_P] && A.every(a => autDi(a.id)) && (!AP || autDi(AP.id)))) && giaA.length === A.length + (AP ? 1 : 0)) return;
  scrivendo = true;
  try {
    const nuovoS = serve && !S[SCRIPT_P];
    if (serve) await api("POST", "/api/config/script/config/" + SCR_ID, cfgS);
    else if (S[SCRIPT_P]) await api("DELETE", "/api/config/script/config/" + SCR_ID).catch(() => {});
    const vogliamo = new Set([...A.map(a => a.id), ...(AP ? [AP.id] : [])]);
    for (const e of giaA) { const id = attr(e, "id"); if (!vogliamo.has(id)) await api("DELETE", "/api/config/automation/config/" + id).catch(() => {}); }
    for (const a of [...A, ...(AP ? [AP] : [])]) { const nuova = !autDi(a.id); await api("POST", "/api/config/automation/config/" + a.id, a); if (nuova) etichettaNduja(() => autDi(a.id)); }
    if (nuovoS) etichettaNduja(() => S[SCRIPT_P] ? SCRIPT_P : null);
    await cambia(l => { l.irrig = { ...(l.irrig || {}) }; if (f) { l.irrig.firmaP = f; l.irrig.linguaP = IT ? "it" : "en"; } else { delete l.irrig.firmaP; delete l.irrig.linguaP; } });
  } catch (e) { console.warn("nduja irrigazione programmi", e); if (forza) toast(t("Programmi non salvati in Home Assistant: ", "Schedules not saved in Home Assistant: ") + (e.message || e), true); }
  finally { scrivendo = false; }
}
/* ogni tanto (al massimo ogni 30 s) controllo che script e automazioni siano allineati: nomi, zone e sensori possono cambiare altrove */
HOOKS.push(() => { if (isAdmin() && (programmi().length || I().firmaP)) allinea(); });
/** cambia una scelta dell'irrigazione e poi riallinea Home Assistant */
export const scelta = (fn, msg) => cambia(l => { l.irrig = JSON.parse(JSON.stringify(l.irrig || {})); fn(l.irrig); }, msg).then(() => allinea(true));

/* ================= quando partono ================= */
const oggiStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const g0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const giorniTra = (a, b) => Math.round((g0(b) - g0(a)) / 864e5);
/** l'alba di quel giorno: da sun.sun (l'ora della prossima alba, uguale per i giorni vicini), altrimenti le 6:30 */
function alba(d) {
  const nr = Date.parse(attr("sun.sun", "next_rising") || ""), x = new Date(d);
  if (!isNaN(nr)) { const a = new Date(nr); x.setHours(a.getHours(), a.getMinutes(), 0, 0); } else x.setHours(6, 30, 0, 0);
  return x;
}
const giornoOk = (p, d) => {
  if (p.ogni >= 2) { const n = giorniTra(new Date((p.da || oggiStr()) + "T12:00"), d); return ((n % p.ogni) + p.ogni) % p.ogni === 0; }
  const G = (p.giorni || []).filter(g => g >= 1 && g <= 7); return !G.length || G.includes(((d.getDay() + 6) % 7) + 1);
};
/** le prossime partenze di un programma acceso, a partire da «da» (le prime n) */
export function partenze(p, n = 1, da = Date.now()) {
  const out = []; if (p.on === false) return out;
  for (let i = 0; i < 60 && out.length < n; i++) {
    const d = new Date(da); d.setDate(d.getDate() + i); d.setHours(12, 0, 0, 0);
    if (!giornoOk(p, d)) continue;
    const ore = p.alba != null && p.alba !== "" ? [new Date(alba(d).getTime() - (+p.alba || 0) * 6e4)]
      : [...new Set((p.orari || []).filter(oraOk))].sort().map(o => { const x = new Date(d); const [h, m] = o.split(":").map(Number); x.setHours(h, m, 0, 0); return x; });
    for (const x of ore) if (x > da && out.length < n) out.push(x);
  }
  return out;
}
/** quanto dura un programma, con la stagione (minuti, pause comprese) */
export const durataProg = (p, pct = stagione()) => { const Z = (p.zone || []).filter(z => S[z.id]); return Z.reduce((a, z) => a + Math.max(1, Math.round((+z.min || 10) * pct / 100)), 0) + Math.max(0, Z.length - 1) * (+(p.pausa ?? PDEF.pausa) || 0) / 60; };
/** per prossime() della pagina: [{ titolo, da, prog }] */
export const prossimeProg = () => programmi().filter(p => p.on !== false && (p.zone || []).length).map(p => ({ titolo: "💧 " + p.nome, da: partenze(p)[0], prog: p.id })).filter(x => x.da);

/* ---------- dati della casa: registro, programma in corso, sospensione ---------- */
const dati = () => casa("irrigazione")?.dati || {};
export const registro = () => (dati().registro || []).filter(x => x && x.a);
export const corso = () => { const c = dati().corso; return c && typeof c === "object" ? c : null; };
export const sospesa = () => { const p = dati().pausa; return p && new Date(p.fino) > Date.now() ? p : null; };

/* ---------- previsione: millimetri nelle 24 ore dopo «da» (come fa lo script), e oggi / domani per la scheda ---------- */
function mmPrevisti(da) {
  const w = weatherEnt(); if (!w) return null;
  const H = forecast(w, "hourly") || [], a = da.getTime(), b = a + 24 * 3600e3;
  const L = H.filter(f => { const x = Date.parse(f.datetime); return x > a - 3600e3 && x <= b; });
  if (L.length >= 12) return Math.round(L.reduce((s, f) => s + (+f.precipitation || 0), 0) * 10) / 10;
  const k = new Date(a + 12 * 3600e3).toDateString(), g = (forecast(w, "daily") || []).find(f => new Date(f.datetime).toDateString() === k);
  return g && g.precipitation != null ? +g.precipitation : null;
}
/** cosa succederà alla prossima partenza: { k: "ok" | "salta" | "sospesa", s } */
export function verdetto(p, quando) {
  const so = sospesa(); if (so && new Date(so.fino) > quando) return { k: "sospesa", s: t("sospesa ", "suspended ") + finoA(so.fino) + (so.motivo ? " · " + so.motivo : "") };
  if (reg.prev() && quando - Date.now() < 48 * 3600e3) { const mm = mmPrevisti(quando); if (mm != null && mm >= reg.prevMm()) return { k: "salta", s: t(`probabilmente salta: ${virg(mm)} mm previsti nelle 24 ore`, `will likely skip: ${mm} mm forecast in 24 hours`) }; }
  const pl = pluvio(); if (pl && g0(quando).getTime() === g0(new Date()).getTime() && (mmDi(pl) || 0) >= reg.mm()) return { k: "salta", s: t(`salta: ${virg(mmDi(pl))} mm di pioggia oggi`, `skips: ${mmDi(pl)} mm of rain today`) };
  return { k: "ok", s: "" };
}
function giornoMeteo(off) {
  const w = weatherEnt(); if (!w) return null;
  const d = new Date(); d.setDate(d.getDate() + off);
  const f = (forecast(w, "daily") || []).find(x => new Date(x.datetime).toDateString() === d.toDateString());
  return f ? { n: off ? t("Domani", "Tomorrow") : t("Oggi", "Today"), ic: (WX()[f.condition] || ["·"])[0], mm: f.precipitation, pr: f.precipitation_probability, piove: (f.precipitation || 0) >= reg.prevMm() } : null;
}

/* ================= litri d'acqua ================= */
const AQ = () => I().acqua || {};
export const portata = id => { const v = +zcfg(id).portata; return v > 0 && v < 10000 ? v : null; };
/** inizio della stagione dell'irrigazione (scelto, «MM-GG»; dal 1° marzo se non scegli): quest'anno, o l'anno prima se non è ancora arrivato */
export function inizioStagione(ora = new Date()) {
  const m = /^(\d\d)-(\d\d)$/.exec(AQ().inizio || "") || [0, "03", "01"], d = new Date(ora.getFullYear(), +m[1] - 1, +m[2]);
  if (d > ora) d.setFullYear(d.getFullYear() - 1);
  return d;
}
const prezzoAcqua = () => { const v = +AQ().prezzo; if (v > 0) return v;
  const P = cached("energy:prefs", 10 * 6e4, () => ws({ type: "energy/get_prefs" }).catch(() => ({}))) || {}, w = (P.energy_sources || []).find(s => s.type === "water");
  return w?.number_energy_price > 0 ? +w.number_energy_price : w?.entity_energy_price && S[w.entity_energy_price] ? parseFloat(S[w.entity_energy_price].state) || null : null; };
/** intervalli in cui ogni zona è stata aperta, dalla cronologia di Home Assistant (dall'inizio della stagione): { zona: [[da, a]] } */
function aperture() {
  const Z = IRR.zone().filter(id => domain(id) !== "script"), on = new Map(Z.map(id => [statoDi(IRR.ctx(id)), id])), da = inizioStagione();
  const r = cached("irLitri:" + [...on.keys()].join(",") + oggiStr(da), 10 * 6e4, () => ws({ type: "history/history_during_period", start_time: da.toISOString(), entity_ids: [...on.keys()], minimal_response: true, no_attributes: true }).catch(() => ({})));
  if (r === undefined) return undefined;
  const out = {}, ora = Date.now();
  for (const [e, id] of on) {
    const L = (r?.[e] || []).map(x => [x.lu != null ? x.lu * 1000 : Date.parse(x.last_changed || x.last_updated), x.s ?? x.state]).filter(x => !isNaN(x[0])).sort((a, b) => a[0] - b[0]);
    const I = []; let a = null;
    for (const [q, s] of L) { const aperta = ["on", "open", "opening"].includes(s); if (aperta && a == null) a = Math.max(q, da.getTime()); else if (!aperta && a != null) { I.push([a, q]); a = null; } }
    if (a != null) I.push([a, ora]);
    out[id] = I;
  }
  return out;
}
/** minuti di apertura di ogni intervallo dentro [a, b) */
const minutiIn = (I, a, b) => I.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0) / 6e4;
/** contatore o flussimetro della linea del giardino: litri veri nei periodi (statistiche di Home Assistant) */
const contatore = () => { const v = AQ().contatore; return v && S[v] ? v : null; };
const litriK = id => { const u = String(unit(id)).toLowerCase(); return u === "m³" || u === "m3" ? 1000 : u === "gal" ? 3.785 : u === "ft³" || u === "ft3" ? 28.317 : u.startsWith("ml") ? .001 : 1; };
const flusso = id => /\/(min|h|s)$/i.test(unit(id)) || deviceClass(id) === "volume_flow_rate";
function veri(periodi) {
  const id = contatore(); if (!id) return null;
  const da = Math.min(...periodi.map(p => p[0])), fl = flusso(id), u = String(unit(id)).toLowerCase();
  const r = cached("irCnt:" + id + oggiStr(new Date(da)), 10 * 6e4, () => ws({ type: "recorder/statistics_during_period", start_time: new Date(da).toISOString(), statistic_ids: [id], period: "hour", types: fl ? ["mean"] : ["change"] }).catch(() => ({})));
  if (!r) return undefined;
  /* flussimetro: la media dell'ora × 60 minuti (in L/min; m³/h e L/h come conviene) */
  const [vol, tempo] = u.split("/"), kv = vol === "m³" || vol === "m3" ? 1000 : vol === "gal" ? 3.785 : vol === "ml" ? .001 : 1, kt = tempo === "min" ? 60 : tempo === "s" ? 3600 : 1;
  const perOra = p => fl ? Math.max(0, +p.mean || 0) * kv * kt : Math.max(0, +p.change || 0) * litriK(id);
  const ore = (r[id] || []).map(p => [typeof p.start === "number" ? p.start : Date.parse(p.start), perOra(p)]);
  return periodi.map(([a, b]) => ore.filter(([x]) => x >= a && x < b).reduce((s, [, v]) => s + v, 0));
}
/** i litri di oggi, settimana, mese e stagione: { P: [{ k, n, v }], zone: [{ id, L }], giorni: [{ x, per zona }], stimati, prezzo } */
export function litri() {
  const A = aperture(); if (A === undefined) return { carico: true };
  /* «7 giorni»: oggi e i sei giorni prima (per l'orto conta l'ultima settimana, non da lunedì) */
  const ora = new Date(), oggi0 = g0(ora), lun = new Date(oggi0); lun.setDate(lun.getDate() - 6);
  const mese0 = new Date(ora.getFullYear(), ora.getMonth(), 1), st0 = inizioStagione(ora);
  const per = [["oggi", t("Oggi", "Today"), oggi0], ["sett", t("7 giorni", "7 days"), lun], ["mese", t("Mese", "Month"), mese0], ["stag", t("Stagione", "Season"), st0]];
  const Z = Object.keys(A).filter(id => portata(id) || contatore());
  const stima = (id, a, b) => (portata(id) || 0) * minutiIn(A[id], a, b);
  const P = per.map(([k, n, a]) => ({ k, n, a, v: Z.reduce((s, id) => s + stima(id, a.getTime(), ora.getTime()), 0), min: Object.keys(A).reduce((s, id) => s + minutiIn(A[id], a.getTime(), ora.getTime()), 0) }));
  const V = veri(per.map(p => [p[2].getTime(), ora.getTime()]));
  if (V === undefined) return { carico: true };
  if (V) P.forEach((p, i) => { p.stima = p.v; p.v = V[i]; });
  /* per zona, nel periodo scelto: stimati, o i litri veri divisi in proporzione ai minuti × portata (o ai soli minuti) */
  /* i giorni per il grafico: dal più vecchio tra l'inizio del mese e sette giorni fa, fino a oggi */
  const giorni = [];
  for (let d = new Date(Math.min(mese0, lun)); d <= oggi0; d.setDate(d.getDate() + 1)) giorni.push(new Date(d).getTime());
  return { P, A, Z, giorni, stimati: !V, prezzo: prezzoAcqua(), ora: ora.getTime() };
}
const fmtL = v => v == null ? "—" : v >= 10000 ? fnum(v / 1000, 1) + " m³" : fnum(v, v < 10 ? 1 : 0) + " L";
const valuta = () => { const c = cached("haConfig", 3600e3, () => ws({ type: "get_config" }).catch(() => ({}))); return /^[A-Z]{3}$/.test(c?.currency || "") ? c.currency : "EUR"; };
const euro = v => { try { return v.toLocaleString(LOC, { style: "currency", currency: valuta() }); } catch { return fnum(v, 2) + " €"; } };

/* ================= la scheda «Programmi» ================= */
const GG = () => [t("Lu", "Mo"), t("Ma", "Tu"), t("Me", "We"), t("Gi", "Th"), t("Ve", "Fr"), t("Sa", "Sa"), t("Do", "Su")];
const sw = (on, act, lab, extra = "") => `<button class="sw ${on ? "on" : ""}" data-act="${act}" ${extra} role="switch" aria-checked="${on}" aria-label="${esc(lab)}"><i></i></button>`;
const aiuto = s => `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${s}</p>`;
/** «Lun, Mer, Ven · 06:00 e 20:00», «Ogni 2 giorni · 30 min prima dell'alba» */
export function quandoTxt(p) {
  const G = (p.giorni || []).filter(g => g >= 1 && g <= 7).sort();
  const giorni = p.ogni >= 2 ? t(`Ogni ${p.ogni} giorni`, `Every ${p.ogni} days`) : !G.length || G.length === 7 ? t("Tutti i giorni", "Every day")
    : G.join() === "1,2,3,4,5" ? t("Dal lunedì al venerdì", "Weekdays") : G.join() === "6,7" ? t("Sabato e domenica", "Weekends") : G.map(g => GG()[g - 1]).join(" ");
  const ore = p.alba != null && p.alba !== "" ? (+p.alba ? t(`${+p.alba} min prima dell'alba`, `${+p.alba} min before sunrise`) : t("all'alba", "at sunrise"))
    : [...new Set((p.orari || []).filter(oraOk))].sort().join(" · ") || t("nessun orario", "no time");
  return giorni + " · " + ore;
}
const minTxt = m => { m = Math.round(m); return m < 60 ? m + "′" : Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : ""); };
function rigaProg(p, Z) {
  const adm = isAdmin(), on = p.on !== false, P = partenze(p)[0], v = P ? verdetto(p, P) : null, c = corso(), qui = c && c.p === p.nome;
  const zone = (p.zone || []).filter(z => S[z.id]), pct = stagione();
  const zTxt = zone.map(z => `${esc(nm(z.id))} ${minTxt(Math.max(1, Math.round((+z.min || 10) * pct / 100)))}`).join(" → ") || `<i>${t("nessuna zona", "no zones")}</i>`;
  const tot = durataProg(p);
  return `<div class="ip1p ${on ? "" : "off"} ${qui ? "run" : ""}">
    ${adm ? sw(on, "ipOn", p.nome, `data-id="${esc(p.id)}"`) : `<span class="ip1d">${on ? "🗓" : "⏸"}</span>`}
    <div class="tx"><b>${esc(p.nome)}</b><span>${esc(quandoTxt(p))}</span><span class="ip1z">${zTxt}${zone.length ? ` · <em>${minTxt(tot)}${pct !== 100 ? ` (${pct}%)` : ""}</em>` : ""}</span>
      ${qui ? `<span class="ip1n run">💧 ${t("In corso", "Running")}${c.z ? " · " + esc(nm(c.z)) : ""}</span>`
        : !on ? `<span class="ip1n">${t("Spento: non parte da solo", "Off: it won't start by itself")}</span>`
        : P && v.k === "sospesa" ? `<span class="ip1n sospesa">⏸ ${esc(v.s.charAt(0).toUpperCase() + v.s.slice(1))} · ${t("in programma ", "scheduled ")}${esc(IRR.quando(P))}</span>`   // 0.8.31.3 (#30): non dico «Prossima» se non parte
        : P ? `<span class="ip1n ${v.k}">${t("Prossima", "Next")}: ${esc(IRR.quando(P))}${v.k !== "ok" ? ` · 🌧️ ${esc(v.s)}` : ""}</span>` : `<span class="ip1n">${t("Nessuna partenza: scegli giorni e orari", "No start: pick days and times")}</span>`}</div>
    <div class="ip1b">${zone.length ? `<button class="btn sm" data-act="ipVia" data-id="${esc(p.id)}" ${qui ? "disabled" : ""}>▶ ${t("Avvia ora", "Start now")}</button>` : ""}
      ${adm ? `<button class="btn sm" data-act="ipEd" data-id="${esc(p.id)}" aria-label="${t("Modifica", "Edit")} ${esc(p.nome)}">✏️</button>` : ""}</div></div>`;
}
function meteoBox() {
  const D = [giornoMeteo(0), giornoMeteo(1)].filter(Boolean); if (!D.length) return "";
  return `<div class="ip1m">${D.map(d => `<div class="${d.piove ? "wet" : ""}"><small>${d.n}</small><span class="ic">${d.ic}</span><b>${d.mm != null ? virg(fnum(d.mm, d.mm % 1 ? 1 : 0)) + " mm" : "—"}</b><em>${d.pr != null ? d.pr + "%" : ""}</em></div>`).join("")}</div>`;
}
/** cosa sta irrigando adesso (programma, zona, fino a quando) */
function corsoBox() {
  const c = corso(); if (!c) return "";
  const da = c.zda ? Date.parse(c.zda) : null, fine = da && c.min ? da + c.min * 6e4 : null, pr = fine ? lim((Date.now() - da) / (fine - da), 0, 1) : null;
  return `<div class="ip1c"><span class="ic">💧</span><div class="tx"><b>${esc(c.p || t("Programma", "Schedule"))}${c.z ? " · " + esc(nm(c.z)) : ""}</b>
    <span>${fine ? t("fino alle ", "until ") + hhmm(fine) + " · " + t("mancano ", "") + IRR.durTxt(Math.max(0, fine - Date.now())) + t("", " left") : t("in corso da ", "running for ") + IRR.durTxt(Date.now() - Date.parse(c.da))}</span>
    ${pr != null ? `<i class="ip1pr"><u style="width:${(pr * 100).toFixed(1)}%"></u></i>` : ""}</div>
    <button class="btn bad sm" data-act="ipFerma">■ ${t("Ferma tutto", "Stop all")}</button></div>`;
}
export function programmiCard() {
  const adm = isAdmin(), L = programmi(), Z = zoneProg(), so = sospesa(), m = manca(), pct = stagione(), c = corso();
  if (!adm && !L.length) return "";
  const qualcosa = c || IRR.zone().some(id => IRR.attiva(IRR.ctx(id)));
  const testa = `<div class="ip1t">${meteoBox()}<div class="ip1s">
      <button class="chip1 ${pct !== 100 ? "on" : ""}" data-act="ipStag">🌤 ${t("Stagione", "Season")} ${pct}%</button>
      ${so ? `<button class="chip1 warn" data-act="ipStag">⏸ ${t("Sospesi ", "Suspended ")}${esc(finoA(so.fino))}</button>` : `<button class="chip1" data-act="ipStag">⏸ ${t("Sospendi…", "Suspend…")}</button>`}
      ${qualcosa && !c ? `<button class="chip1 bad" data-act="ipFerma">■ ${t("Ferma tutto", "Stop all")}</button>` : ""}</div></div>`;
  const avv = m === "riavvia" && L.length ? `<div class="ip1w">⚠️ ${t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja: poi i programmi partono da soli, anche a plancia chiusa.", "Restart Home Assistant to finish the 'Nduja update: then the schedules run by themselves, even with the dashboard closed.")}</div>`
    : so?.motivo ? `<div class="ip1w s">⏸ ${esc(so.motivo)}</div>` : "";
  const vuoto = !L.length ? `<div class="ip1e">${Z.length ? t("Crea un programma: scegli i giorni, l'orario e le zone in fila con la loro durata. Parte da solo anche a plancia chiusa.", "Create a schedule: pick the days, the time and the zones in a row with their duration. It starts by itself even with the dashboard closed.")
    : t("Servono zone che la plancia comanda (valvole, prese o switch).", "Zones the dashboard controls are needed (valves, plugs or switches).")}</div>` : "";
  return card("🗓 " + t("Programmi", "Schedules"), `${testa}${corsoBox()}${avv}<div class="ip1l">${L.map(p => rigaProg(p, Z)).join("")}${vuoto}</div>
    ${adm && Z.length ? `<button class="add1" data-act="ipNuovo"><span>＋</span>${t("Nuovo programma", "New schedule")}</button>` : ""}`,
    { cls: "span3 ip1", right: adm ? `<button class="btn sm" data-act="irCfg" aria-label="${t("Pioggia, avvisi e acqua", "Rain, alerts and water")}">⚙️</button>` : "" });
}

/* ---------- ✏️ un programma (si modifica una copia, si salva con «Salva») ---------- */
let EDP = null, EDnuovo = false;
const nuovoId = () => "p" + Math.random().toString(36).slice(2, 8);
function foglioProg() {
  const p = EDP; if (!p) return "";
  const Z = zoneProg(), dentro = new Set((p.zone || []).map(z => z.id)), fuori = Z.filter(id => !dentro.has(id)), pct = stagione();
  const modoG = p.ogni >= 2 ? "ogni" : "giorni", modoO = p.alba != null && p.alba !== "" ? "alba" : "orari";
  const al = alba(new Date(Date.now() + 864e5));
  const tot = durataProg(p);
  return `<div class="sh-head"><div><h3>🗓 ${EDnuovo ? t("Nuovo programma", "New schedule") : esc(p.nome)}</h3><div class="small muted">${t("Vale per tutta la casa. Parte da solo anche a plancia chiusa.", "For the whole home. It starts by itself even with the dashboard closed.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome", "Name")}</span><input type="text" maxlength="40" value="${esc(p.nome)}" placeholder="${t("Mattina", "Morning")}" data-chg="ipNome"></label>
    <div class="row between" style="margin-top:10px;gap:8px"><span>${t("Acceso: parte da solo", "On: starts by itself")}</span>${sw(p.on !== false, "ipEdOn", t("Acceso", "On"))}</div>
    <div class="fl1">📅 ${t("Quando", "When")}</div>
    <div class="seg">${[["giorni", t("Giorni della settimana", "Days of the week")], ["ogni", t("Ogni N giorni", "Every N days")]].map(([k, n]) => `<button class="${modoG === k ? "act" : ""}" data-act="ipModoG" data-v="${k}">${n}</button>`).join("")}</div>
    ${modoG === "giorni" ? `<div class="ip1g" role="group">${GG().map((g, i) => { const on = (p.giorni || []).includes(i + 1); return `<button class="${on ? "on" : ""}" data-act="ipG" data-v="${i + 1}" aria-pressed="${on}">${g}</button>`; }).join("")}</div>
      ${aiuto(!(p.giorni || []).length ? t("Nessun giorno scelto = tutti i giorni.", "No day picked = every day.") : "")}`
      : `<div class="apn1"><label class="fld1"><span>${t("Ogni quanti giorni", "Every how many days")}</span><input type="number" inputmode="numeric" min="2" max="30" value="${p.ogni}" data-chg="ipOgni"></label>
        <label class="fld1"><span>${t("A partire da", "Starting on")}</span><input type="date" value="${esc(p.da || oggiStr())}" data-chg="ipDa"></label></div>`}
    <div class="fl1">🕒 ${t("A che ora", "At what time")}</div>
    <div class="seg">${[["orari", t("Orari", "Times")], ["alba", t("Prima dell'alba", "Before sunrise")]].map(([k, n]) => `<button class="${modoO === k ? "act" : ""}" data-act="ipModoO" data-v="${k}">${n}</button>`).join("")}</div>
    ${modoO === "orari" ? `<div class="ip1o">${(p.orari || []).map((o, i) => `<span class="ip1oi"><input type="time" value="${esc(o)}" data-chg="ipOra" data-i="${i}" aria-label="${t("Orario", "Time")} ${i + 1}">${(p.orari || []).length > 1 ? `<button class="x3" data-act="ipOraVia" data-i="${i}" aria-label="${t("Togli", "Remove")}">✕</button>` : ""}</span>`).join("")}
        ${(p.orari || []).length < 6 ? `<button class="btn sm" data-act="ipOraPiu">＋ ${t("Orario", "Time")}</button>` : ""}</div>`
      : `<label class="fld1"><span>${t("Minuti prima dell'alba", "Minutes before sunrise")}</span><span class="ar1in"><input type="number" inputmode="numeric" min="0" max="600" value="${+p.alba || 0}" data-chg="ipAlba"><em>min</em></span></label>
        ${aiuto(t(`Domani l'alba è alle ${hhmm(al)}: parte alle ${hhmm(new Date(al - (+p.alba || 0) * 6e4))}. L'ora si sposta da sola con le stagioni.`, `Tomorrow sunrise is at ${hhmm(al)}: it starts at ${hhmm(new Date(al - (+p.alba || 0) * 6e4))}. The time moves by itself with the seasons.`))}`}
    <div class="fl1">💧 ${t("Zone, una dopo l'altra", "Zones, one after another")}</div>
    <div class="ip1zl" data-tr="ipZone">${(p.zone || []).map((z, i) => `<div class="ip1zr" data-tri="${esc(z.id)}"><span class="ds1h" aria-hidden="true">⋮⋮</span><span class="ds1n">${i + 1}</span>
        <div class="tx"><b>${esc(nm(z.id))}</b><span>${S[z.id] ? (pct !== 100 ? t(`con la stagione: ${minTxt(Math.max(1, Math.round((+z.min || 10) * pct / 100)))}`, `with the season: ${minTxt(Math.max(1, Math.round((+z.min || 10) * pct / 100)))}`) : "") : t("non c'è più", "no longer exists")}</span></div>
        <span class="ar1in ip1mn"><input type="number" inputmode="numeric" min="1" max="240" value="${+z.min || 10}" data-chg="ipMin" data-i="${i}" aria-label="${t("Minuti", "Minutes")} · ${esc(nm(z.id))}"><em>min</em></span>
        <span class="ds1m"><button class="btn sm" data-act="ipSu" data-i="${i}" ${i ? "" : "disabled"} aria-label="${t("Prima", "Earlier")}">▲</button><button class="btn sm" data-act="ipGiu" data-i="${i}" ${i < p.zone.length - 1 ? "" : "disabled"} aria-label="${t("Dopo", "Later")}">▼</button><button class="x3" data-act="ipZVia" data-i="${i}" aria-label="${t("Togli", "Remove")}">✕</button></span></div>`).join("")}</div>
    ${fuori.length ? `<div class="ds1sg"><span class="small muted">＋</span>${fuori.map(id => `<button class="btn sm" data-act="ipZPiu" data-id="${esc(id)}">${esc(nm(id))}</button>`).join("")}</div>` : ""}
    ${(p.zone || []).length ? aiuto(t(`In tutto ${minTxt(tot)}. Si trascinano per cambiare l'ordine. Una zona alla volta; se parte mentre ne gira un altro, aspetta che finisca.`, `${minTxt(tot)} in all. Drag them to change the order. One zone at a time; if it starts while another runs, it waits for it to finish.`)) : ""}
    <label class="fld1" style="margin-top:10px"><span>${t("Pausa tra una zona e l'altra", "Pause between zones")}</span><span class="ar1in"><input type="number" inputmode="numeric" min="0" max="600" value="${p.pausa ?? PDEF.pausa}" data-chg="ipPausa"><em>s</em></span></label>
    ${aiuto(t("Dà tempo alla pressione di tornare e alla pompa di riposare.", "Gives the pressure time to recover and the pump a rest."))}
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn pri" data-act="ipSalva">💾 ${t("Salva", "Save")}</button>
      ${EDnuovo ? "" : `<button class="btn bad" data-act="ipElimina">🗑 ${t("Elimina", "Delete")}</button>`}<button class="btn" data-act="sheetClose">${t("Annulla", "Cancel")}</button></div>`;
}
const rifai = () => render(true);
TRASCINA.ipZone = { attivo: () => !!EDP, maniglia: ".ds1h", nome: id => nm(id),
  salva: ({ ids }) => { const per = new Map((EDP.zone || []).map(z => [z.id, z])); EDP.zone = [...ids.filter(id => per.has(id)).map(id => per.get(id)), ...EDP.zone.filter(z => !ids.includes(z.id))]; rifai(); } };
CHG.ipNome = el => { EDP.nome = el.value.trim().slice(0, 40); };
CHG.ipOgni = el => { EDP.ogni = Math.round(lim(+el.value || 2, 2, 30)); rifai(); };
CHG.ipDa = el => { if (/^\d{4}-\d\d-\d\d$/.test(el.value)) EDP.da = el.value; };
CHG.ipOra = el => { if (oraOk(el.value)) { EDP.orari[+el.dataset.i] = el.value; rifai(); } };
CHG.ipAlba = el => { EDP.alba = Math.round(lim(+el.value || 0, 0, 600)); rifai(); };
CHG.ipMin = el => { const z = EDP.zone[+el.dataset.i]; if (z) z.min = Math.round(lim(+el.value || 10, 1, 240)); rifai(); };
CHG.ipPausa = el => { EDP.pausa = Math.round(lim(+el.value || 0, 0, 600)); };
const sposta = (i, d) => { const L = EDP.zone, j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; rifai(); };
/** salva il programma: nome unico, almeno una zona e un orario */
function salvaProg() {
  const p = EDP; p.nome = (p.nome || "").trim();
  if (!p.nome) return toast(t("Dai un nome al programma", "Give the schedule a name"), true);
  if (programmi().some(x => x.id !== p.id && x.nome.toLowerCase() === p.nome.toLowerCase())) return toast(t("C'è già un programma con questo nome", "A schedule with this name already exists"), true);
  if (!(p.zone || []).length) return toast(t("Aggiungi almeno una zona", "Add at least one zone"), true);
  if (p.alba == null && !(p.orari || []).filter(oraOk).length) return toast(t("Scegli almeno un orario", "Pick at least one time"), true);
  const pulito = { id: p.id, nome: p.nome, on: p.on !== false, zone: p.zone.map(z => ({ id: z.id, min: Math.round(lim(+z.min || 10, 1, 240)) })), pausa: Math.round(lim(+(p.pausa ?? PDEF.pausa), 0, 600)) };
  if (p.ogni >= 2) { pulito.ogni = p.ogni; pulito.da = p.da || oggiStr(); } else pulito.giorni = [...new Set(p.giorni || [])].sort();
  if (p.alba != null && p.alba !== "") pulito.alba = +p.alba; else pulito.orari = [...new Set(p.orari.filter(oraOk))].sort();
  closeSheet(); EDP = null;
  scelta(I => { const L = (I.programmi || []).filter(x => x.id !== pulito.id); const i = (I.programmi || []).findIndex(x => x.id === pulito.id); if (i >= 0) L.splice(i, 0, pulito); else L.push(pulito); I.programmi = L; }, "💾 " + pulito.nome);
}
Object.assign(ACT, {
  /* un programma nuovo parte con le zone che la plancia comanda direttamente (valvole, prese, switch); quelle delle centraline solo se non ce ne sono
     o se hai scelto che i programmi li gestisca 'Nduja */
  ipNuovo: () => { EDnuovo = true; const n = programmi().length, Z = zoneProg(), dirette = Z.filter(id => !PROGRAMMATORI[REG[id]?.platform]);
    const scelte = I().esterna === "nduja" || !dirette.length ? Z : dirette;
    EDP = { id: nuovoId(), nome: n ? t(`Programma ${n + 1}`, `Schedule ${n + 1}`) : t("Mattina", "Morning"), on: true, giorni: [], orari: ["06:00"], zone: scelte.map(id => ({ id, min: Math.round(IRR.durataCasa ? IRR.durataCasa(id) : 10) })), pausa: PDEF.pausa }; openSheet(foglioProg); },
  ipEd: el => { const p = programmi().find(x => x.id === el.dataset.id); if (!p) return; EDnuovo = false; EDP = JSON.parse(JSON.stringify({ orari: [], giorni: [], zone: [], ...p })); if (!EDP.orari.length && EDP.alba == null) EDP.orari = ["06:00"]; openSheet(foglioProg); },
  ipEdOn: () => { EDP.on = EDP.on === false; rifai(); },
  ipModoG: el => { if (el.dataset.v === "ogni") { EDP.ogni = EDP.ogni >= 2 ? EDP.ogni : 2; EDP.da = EDP.da || oggiStr(); } else delete EDP.ogni; rifai(); },
  ipModoO: el => { if (el.dataset.v === "alba") EDP.alba = +EDP.alba || 30; else { delete EDP.alba; if (!(EDP.orari || []).length) EDP.orari = ["06:00"]; } rifai(); },
  ipG: el => { const g = +el.dataset.v, s = new Set(EDP.giorni || []); s.has(g) ? s.delete(g) : s.add(g); EDP.giorni = [...s].sort(); rifai(); },
  ipOraPiu: () => { const L = EDP.orari || []; L.push(L.includes("20:00") ? "12:00" : "20:00"); EDP.orari = L; rifai(); },
  ipOraVia: el => { EDP.orari.splice(+el.dataset.i, 1); rifai(); },
  ipZPiu: el => { EDP.zone = [...(EDP.zone || []), { id: el.dataset.id, min: Math.round(IRR.durataCasa ? IRR.durataCasa(el.dataset.id) : 10) }]; rifai(); },
  ipZVia: el => { EDP.zone.splice(+el.dataset.i, 1); rifai(); },
  ipSu: el => sposta(+el.dataset.i, -1), ipGiu: el => sposta(+el.dataset.i, 1),
  ipSalva: () => salvaProg(),
  ipElimina: () => { const p = EDP; if (!p || !confirm(t(`Elimino il programma «${p.nome}»? In Home Assistant tolgo anche la sua automazione.`, `Delete the «${p.nome}» schedule? Its automation in Home Assistant goes too.`))) return;
    closeSheet(); EDP = null; scelta(I => { I.programmi = (I.programmi || []).filter(x => x.id !== p.id); if (!I.programmi.length) delete I.programmi; }, "🗑 " + p.nome); },
  ipOn: el => { const id = el.dataset.id; scelta(I => { I.programmi = (I.programmi || []).map(p => p.id !== id ? p : { ...p, on: p.on === false }); }); },
  ipVia: el => avviaProg(el.dataset.id),
  ipFerma: () => fermaTutto(),
  ipStag: () => openSheet(foglioStag),
});
/** «Avvia ora»: il programma subito, senza i controlli della pioggia (l'hai chiesto tu) */
async function avviaProg(id) {
  const p = programmi().find(x => x.id === id); if (!p) return;
  if (!S[SCRIPT_P]) {
    if (!isAdmin()) return toast(t("I programmi non sono ancora pronti in Home Assistant: chiedi a un amministratore di aprire la pagina Irrigazione.", "Schedules aren't ready in Home Assistant yet: ask an administrator to open the Irrigation page."), true);
    toast("⏱ " + t("Preparo i programmi in Home Assistant…", "Setting up the schedules in Home Assistant…")); await allinea(true);
    for (let i = 0; i < 20 && !S[SCRIPT_P]; i++) await new Promise(r => setTimeout(r, 500));
    if (!S[SCRIPT_P]) return toast(manca() ? t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja.", "Restart Home Assistant to finish the 'Nduja update.") : t("Script non pronto: riprova fra poco.", "Script not ready: try again shortly."), true);
  }
  const Zok = new Set(zoneProg()), zone = (p.zone || []).filter(z => Zok.has(z.id)).map(z => ({ id: z.id, min: Math.round(lim(+z.min || 10, 1, 240)) }));
  /* non aspetto la risposta: se sta girando un altro programma, questo si mette in coda e Home Assistant risponde solo quando parte */
  const coda = !!corso();
  svc("script", "turn_on", { variables: { programma: p.nome, zone, pausa: Math.round(lim(+(p.pausa ?? PDEF.pausa), 0, 600)), manuale: true } }, { entity_id: SCRIPT_P }).catch(() => {});
  toast("▶ " + p.nome + (coda ? " · " + t("parte quando finisce quello in corso", "starts when the running one ends") : ""));
}
/** «Ferma tutto»: ferma i programmi (anche quelli in coda) e il timer, chiude le zone aperte */
async function fermaTutto() {
  const sc = [SCRIPT_P, "script.nduja_irrigazione"].filter(id => S[id]);
  try { if (sc.length) await svc("script", "turn_off", {}, { entity_id: sc }); } catch { /* già detto */ }
  for (const id of IRR.zone().filter(id => IRR.attiva(IRR.ctx(id)))) await IRR.ferma(id);
  if (corso()) await svc("nduja_dashboard", "irrigazione", { azione: "evento", tipo: "fermato", programma: corso().p || "", motivo: t("fermato a mano", "stopped by hand") }).catch(() => {});
  toast("■ " + t("Irrigazione fermata", "Irrigation stopped"));
}

/* ---------- stagione e sospensione ---------- */
function foglioStag() {
  const pct = stagione(), so = sospesa(), dom = new Date(Date.now() + 864e5);
  return `<div class="sh-head"><div><h3>🌤 ${t("Stagione e sospensione", "Season and suspension")}</h3><div class="small muted">${t("Valgono per tutti i programmi.", "They apply to every schedule.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">🌤 ${t("Stagione", "Season")}: <b>${pct}%</b></div>
    ${isAdmin() ? `<input type="range" class="ip1r" min="10" max="200" step="5" value="${pct}" data-chg="ipStagV" aria-label="${t("Stagione", "Season")}">
    <div class="seg" style="margin-top:8px">${[50, 80, 100, 120, 150].map(v => `<button class="${pct === v ? "act" : ""}" data-act="ipStagP" data-v="${v}">${v}%</button>`).join("")}</div>
    ${aiuto(t("Allunga o accorcia tutte le durate: per esempio 50% in primavera, 120% in piena estate. Vale anche per «Avvia ora».", "Lengthens or shortens every duration: for example 50% in spring, 120% in high summer. «Start now» uses it too."))}`
      : aiuto(t("La sceglie un amministratore.", "An administrator picks it."))}
    <div class="fl1">⏸ ${t("Sospendi i programmi", "Suspend the schedules")}</div>
    ${so ? `<div class="ip1w s">⏸ ${t("Sospesi ", "Suspended ")}<b>${esc(finoA(so.fino))}</b>${so.motivo ? " · " + esc(so.motivo) : ""}</div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn pri" data-act="ipRiprendi">▶ ${t("Riprendi adesso", "Resume now")}</button></div>`
      : `<div class="apn1"><label class="fld1"><span>${t("Fino al (compreso)", "Until (included)")}</span><input id="ip1sf" type="date" min="${oggiStr()}" value="${oggiStr(dom)}"></label></div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn pri" data-act="ipSosp">⏸ ${t("Sospendi", "Suspend")}</button></div>
      ${aiuto(t("Utile se sei via, se hai appena seminato o se ha piovuto tanto. Le zone a mano funzionano lo stesso.", "Handy if you're away, have just sown or it rained a lot. Zones started by hand still work."))}`}`;
}
CHG.ipStagV = el => { const v = Math.round(lim(+el.value || 100, 10, 200)); scelta(I => { if (v === 100) delete I.stagione; else I.stagione = v; }, "🌤 " + v + "%"); };
Object.assign(ACT, {
  ipStagP: el => { const v = +el.dataset.v; scelta(I => { if (v === 100) delete I.stagione; else I.stagione = v; }, "🌤 " + v + "%"); },
  ipSosp: () => { const v = document.getElementById("ip1sf")?.value; if (!/^\d{4}-\d\d-\d\d$/.test(v || "")) return toast(t("Scegli il giorno", "Pick the day"), true);
    svc("nduja_dashboard", "irrigazione", { azione: "sospendi", fino: v + "T23:59:59", motivo: t("sospesi a mano", "suspended by hand") })
      .then(() => { toast("⏸ " + t("Programmi sospesi", "Schedules suspended")); closeSheet(); }).catch(() => {}); },
  ipRiprendi: () => { closeSheet(); IRR.riprendi(); },
});

/* ---------- ⚙️ pioggia, avvisi e acqua dei programmi (dentro il ⚙️ della pagina) ---------- */
export function cfgProgrammi() {
  const sp = sensoriPioggia(), scelti = (PG().sensori || []).filter(id => S[id]).length > 0, pl = pluvio(), w = weatherEnt(), av = AV(), tel = telefoni(), E = echi(), ev = eventi();
  const numI = (k, lab, u, v, a, b, step = 1) => `<label class="fld1"><span>${lab}</span><span class="ar1in"><input type="number" inputmode="decimal" min="${a}" max="${b}" step="${step}" value="${v}" data-chg="ipPNum" data-k="${k}"><em>${u}</em></span></label>`;
  const ck = (on, act, k, n, s = "") => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}"><span class="bx"></span><span class="tx"><b>${n}</b>${s ? `<small>${s}</small>` : ""}</span></button>`;
  const val = id => !ok(id) ? t("non raggiungibile", "unavailable") : id.startsWith("binary_sensor.") ? (S[id].state === "on" ? t("piove", "raining") : t("asciutto", "dry")) : esc(S[id].state) + " " + esc(unit(id));
  const giorni = [[0, t("fino a domani (riprende il giorno dopo)", "until tomorrow (resumes the next day)")], [1, t("salta anche domani", "skip tomorrow too")], ...[2, 3, 5, 7].map(g => [g, t(`altri ${g} giorni`, `${g} more days`)])];
  const cnt = contatore();
  return `<div class="fl1">🌧️ ${t("Pioggia, per i programmi", "Rain, for the schedules")}</div>
    <div class="row between" style="gap:8px;margin-top:4px"><span>${t("Se inizia a piovere chiudi le zone aperte", "If it starts raining close the open zones")}</span>${sw(reg.chiudi(), "ipPSw", "", 'data-k="chiudi"')}</div>
    <div class="stack" style="margin-top:8px">${sp.map(id => `<div class="li"><span class="ic">☔</span><div class="tx"><b>${esc(nm(id))}</b><span>${val(id)}${scelti ? "" : " · " + t("trovato da solo", "found by itself")}</span></div>${scelti ? `<button class="x3" data-act="ipSpVia" data-id="${esc(id)}" aria-label="${t("Togli", "Remove")}">✕</button>` : ""}</div>`).join("")
      || `<div class="small muted">${w && reg.meteo() ? t("Nessun sensore di pioggia: uso il meteo («pioggia» o «rovesci» adesso).", "No rain sensor: I use the weather («rainy» or «pouring» now).") : t("Nessun sensore di pioggia.", "No rain sensor.")}</div>`}
      <button class="add1" data-act="ipSpPiu"><span>＋</span>${t("Sensore di pioggia (sì/no o intensità)", "Rain sensor (yes/no or rate)")}</button></div>
    ${!sp.length && w ? `<div class="row between" style="gap:8px;margin-top:8px"><span class="small">${t("Senza sensore, guarda il meteo di adesso", "Without a sensor, use the current weather")}</span>${sw(reg.meteo(), "ipPSw", "", 'data-k="meteo"')}</div>` : ""}
    <div class="li" style="margin-top:10px"><span class="ic">🌧️</span><div class="tx"><b>${pl ? esc(nm(pl)) : t("Nessun pluviometro", "No rain gauge")}</b><span>${pl ? t("pioggia di oggi: ", "rain today: ") + (mmDi(pl) != null ? virg(fnum(mmDi(pl), 1)) + " mm" : "—") + (PG().pluvio && PG().pluvio !== "none" ? "" : " · " + t("trovato da solo", "found by itself")) : t("con un pluviometro la plancia sospende i programmi dopo tanta pioggia", "with a rain gauge the dashboard suspends the schedules after heavy rain")}</span></div>
      <button class="btn sm" data-act="ipPlScegli">${pl ? "↻" : "＋"}</button>${pl ? `<button class="x3" data-act="ipPlNo" aria-label="${t("Non usarlo", "Don't use it")}">✕</button>` : PG().pluvio === "none" ? `<button class="btn sm" data-act="ipPlAuto">✨</button>` : ""}</div>
    ${pl ? `<div class="apn1">${numI("mm", t("Se oggi piove più di", "If today's rain is over"), "mm", reg.mm(), .5, 200, .5)}<label class="fld1"><span>${t("Sospendi", "Suspend")}</span><select data-chg="ipPGiorni">${giorni.map(([v, n]) => `<option value="${v}" ${reg.giorni() === v ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>` : ""}
    <div class="row between" style="gap:8px;margin-top:12px"><span>${t("Prima di partire guarda la previsione", "Check the forecast before starting")}</span>${sw(reg.prev(), "ipPSw", "", 'data-k="prev"')}</div>
    ${reg.prev() ? `<div class="apn1">${numI("prevMm", t("Salta se nelle prossime 24 ore sono previsti più di", "Skip if the next 24 hours forecast more than"), "mm", reg.prevMm(), .5, 200, .5)}</div>` : ""}
    ${aiuto(t("Ogni salto ha il suo motivo scritto nel registro, per esempio «Saltata: 6,2 mm di pioggia oggi». «Avvia ora» parte comunque.", "Every skip has its reason in the log, for example «Skipped: 6.2 mm of rain today». «Start now» runs anyway."))}
    <div class="fl1">📱 ${t("Avvisi dei programmi", "Schedule alerts")}</div>
    <div class="cks1">${EVENTI().map(([k, n]) => ck(ev.includes(k), "ipEv", k, n)).join("")}</div>
    <div class="small muted" style="margin-top:10px">${t("Sul telefono", "On the phone")}</div>
    <div class="cks1">${tel.map(k => ck((av.servizi || []).includes(k), "ipTel", k, esc(k.replace(/^mobile_app_/, "📱 ").replace(/_/g, " ")))).join("") || `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>
    ${E.length ? `<div class="small muted" style="margin-top:10px">🗣️ ${t("Annuncio su Alexa", "Alexa announcement")}</div>
      <div class="cks1">${E.map(id => ck((av.alexa || []).includes(id), "ipAlexa", id, esc(nm(id)))).join("")}</div>
      <div class="seg" style="margin-top:6px">${[["announce", "📢 " + t("Annuncio", "Announcement")], ["tts", "🗣️ " + t("Parla", "Speak")]].map(([k, n]) => `<button class="${(av.tipo || "announce") === k ? "act" : ""}" data-act="ipAlexaTipo" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
    <div class="small muted" style="margin-top:10px">${t("Testi (puoi usare {programma}, {zona}, {minuti}, {motivo})", "Texts (you can use {programma}, {zona}, {minuti}, {motivo})")}</div>
    ${EVENTI().filter(([k]) => ev.includes(k)).map(([k, n]) => `<label class="fld1"><span>${n}</span><input type="text" maxlength="200" value="${esc(av.testi?.[k] || "")}" placeholder="${esc(TESTI()[k])}" data-chg="ipTesto" data-k="${k}"></label>`).join("")}
    ${aiuto(t("Gli avvisi compaiono sempre anche nella plancia (registro e Home).", "Alerts always show in the dashboard too (log and Home)."))}
    <div class="fl1">🚰 ${t("Acqua", "Water")}</div>
    <div class="li"><span class="ic">🚰</span><div class="tx"><b>${cnt ? esc(nm(cnt)) : t("Nessun contatore dell'acqua del giardino", "No garden water meter")}</b><span>${cnt ? val(cnt) + " · " + t("litri veri", "real litres") : t("i litri si stimano dalla portata di ogni zona (✏️ sulla zona)", "litres are estimated from each zone's flow (✏️ on the zone)")}</span></div>
      <button class="btn sm" data-act="ipCnt">${cnt ? "↻" : "＋"}</button>${cnt ? `<button class="x3" data-act="ipCntVia" aria-label="${t("Togli", "Remove")}">✕</button>` : ""}</div>
    ${aiuto(t("Solo un contatore o un flussimetro sulla linea del giardino: quello di tutta la casa conterebbe anche la doccia.", "Only a meter or flow sensor on the garden line: the whole-house one would count the shower too."))}
    <div class="apn1"><label class="fld1"><span>${t("Prezzo dell'acqua", "Water price")} (€/m³)</span><input type="number" inputmode="decimal" min="0" step="0.01" value="${AQ().prezzo ?? ""}" placeholder="${prezzoAcqua() ?? ""}" data-chg="ipPrezzo"></label>
      <label class="fld1"><span>${t("La stagione inizia il", "The season starts on")}</span><input type="date" value="${oggiStr(inizioStagione())}" data-chg="ipInizio"></label></div>
    ${aiuto(t("Vuoto = il prezzo dell'acqua della configurazione Energia, se c'è. La stagione conta i litri dal giorno scelto (1° marzo se non scegli).", "Empty = the water price of the Energy configuration, if any. The season counts litres from the chosen day (March 1st if you don't choose)."))}`;
}
CHG.ipPNum = el => { const k = el.dataset.k, v = parseFloat(String(el.value).replace(",", ".")); scelta(I => { I.piog = { ...(I.piog || {}) }; if (isNaN(v)) delete I.piog[k]; else I.piog[k] = lim(Math.round(v * 10) / 10, .5, 200); }, "💾 " + virg(v)); };
CHG.ipPGiorni = el => scelta(I => { I.piog = { ...(I.piog || {}) }; const v = +el.value; if (v) I.piog.giorni = v; else delete I.piog.giorni; });
CHG.ipTesto = el => { const k = el.dataset.k, v = el.value.trim().slice(0, 200); scelta(I => { I.avvisi = { ...(I.avvisi || {}) }; I.avvisi.testi = { ...(I.avvisi.testi || {}) }; if (v) I.avvisi.testi[k] = v; else delete I.avvisi.testi[k]; }); };
CHG.ipPrezzo = el => { const v = parseFloat(String(el.value).replace(",", ".")); scelta(I => { I.acqua = { ...(I.acqua || {}) }; if (isNaN(v) || v <= 0) delete I.acqua.prezzo; else I.acqua.prezzo = v; }); };
CHG.ipInizio = el => { const m = /^\d{4}-(\d\d-\d\d)$/.exec(el.value); if (!m) return; scelta(I => { I.acqua = { ...(I.acqua || {}) }; if (m[1] === "03-01") delete I.acqua.inizio; else I.acqua.inizio = m[1]; }); };
const riapriCfg = () => { if (!UI.sheet && VISTE.irrCfg) setTimeout(() => VISTE.irrCfg(), 60); };
const lista = (k, id, via) => I => { I.piog = { ...(I.piog || {}) }; const L = new Set(I.piog[k] || []); via ? L.delete(id) : L.add(id); I.piog[k] = [...L]; if (!I.piog[k].length) delete I.piog[k]; };
const elenco = (k, id) => I => { I.avvisi = { ...(I.avvisi || {}) }; const L = new Set(I.avvisi[k] || []); L.has(id) ? L.delete(id) : L.add(id); I.avvisi[k] = [...L].sort(); if (!I.avvisi[k].length) delete I.avvisi[k]; };
Object.assign(ACT, {
  ipPSw: el => { const k = el.dataset.k, def = { chiudi: true, prev: true, meteo: true }[k]; scelta(I => { I.piog = { ...(I.piog || {}) }; const ora = I.piog[k] !== undefined ? I.piog[k] : def; if (!ora === def) delete I.piog[k]; else I.piog[k] = !ora; }); },
  ipSpVia: el => scelta(lista("sensori", el.dataset.id, true)),
  ipSpPiu: () => scegli({ titolo: "☔ " + t("Sensore di pioggia", "Rain sensor"), sotto: t("Un sensore sì/no (piove) o di intensità (mm/h).", "A yes/no (raining) or rate (mm/h) sensor."), auto: false, attuale: null,
    filtro: id => id.startsWith("binary_sensor.") || (id.startsWith("sensor.") && (deviceClass(id) === "precipitation_intensity" || /\/h$/.test(unit(id)))),
    onPick: id => { if (id && id !== "none") scelta(I => { const s = sensoriPioggia(); I.piog = { ...(I.piog || {}) }; I.piog.sensori = [...new Set([...((I.piog.sensori || []).length ? I.piog.sensori : s), id])]; }).then(riapriCfg); else riapriCfg(); } }),
  ipPlScegli: () => scegli({ titolo: "🌧️ " + t("Pluviometro: pioggia di oggi", "Rain gauge: rain today"), sotto: t("Il sensore dei millimetri caduti oggi (si azzera a mezzanotte).", "The sensor with today's millimetres (resets at midnight)."), auto: false, attuale: pluvio(),
    filtro: id => id.startsWith("sensor.") && (deviceClass(id) === "precipitation" || /^(mm|in)$/.test(unit(id))),
    onPick: id => { if (id && id !== "none") scelta(I => { I.piog = { ...(I.piog || {}), pluvio: id }; }).then(riapriCfg); else riapriCfg(); } }),
  ipPlNo: () => scelta(I => { I.piog = { ...(I.piog || {}), pluvio: "none" }; }),
  ipPlAuto: () => scelta(I => { I.piog = { ...(I.piog || {}) }; delete I.piog.pluvio; }),
  ipEv: el => { const k = el.dataset.k; scelta(I => { I.avvisi = { ...(I.avvisi || {}) }; const L = new Set(Array.isArray(I.avvisi.eventi) ? I.avvisi.eventi : EV_DEF); L.has(k) ? L.delete(k) : L.add(k); I.avvisi.eventi = EVENTI().map(e => e[0]).filter(x => L.has(x)); if (J(I.avvisi.eventi) === J(EV_DEF)) delete I.avvisi.eventi; }); },
  ipTel: el => scelta(elenco("servizi", el.dataset.k)),
  ipAlexa: el => scelta(elenco("alexa", el.dataset.k)),
  ipAlexaTipo: el => scelta(I => { I.avvisi = { ...(I.avvisi || {}) }; if (el.dataset.v === "announce") delete I.avvisi.tipo; else I.avvisi.tipo = el.dataset.v; }),
  ipCnt: () => scegli({ titolo: "🚰 " + t("Contatore dell'acqua del giardino", "Garden water meter"), sotto: t("Un contatore (L, m³) o un flussimetro (L/min) sulla linea dell'irrigazione.", "A meter (L, m³) or flow sensor (L/min) on the irrigation line."), auto: false, attuale: contatore(),
    filtro: id => id.startsWith("sensor.") && (["water", "volume", "volume_flow_rate"].includes(deviceClass(id)) || /^(l|m³|m3|gal|ft³|l\/min|l\/h|m³\/h|gal\/min)$/i.test(unit(id))),
    onPick: id => { if (id && id !== "none") scelta(I => { I.acqua = { ...(I.acqua || {}), contatore: id }; }).then(riapriCfg); else riapriCfg(); } }),
  ipCntVia: () => scelta(I => { I.acqua = { ...(I.acqua || {}) }; delete I.acqua.contatore; }),
});

/* ---------- ✏️ di una zona: umidità e portata ---------- */
export function cfgZona(id) {
  const u = umidDi(id), scelto = zcfg(id).umid, usa = zcfg(id).usa === true, q = portata(id), cz = zcfg(id).calc || {};
  const uv = u && ok(u) ? Math.round(parseFloat(S[u].state)) + "%" : "—";
  const calc = (+cz.n > 0 && +cz.q > 0) ? (+cz.n * +cz.q / (cz.u === "lh" ? 60 : 1)) : null, sec = (+cz.l > 0 && +cz.s > 0) ? +cz.l / (+cz.s / 60) : null;
  return `<div class="fl1">🌱 ${t("Umidità del terreno", "Soil moisture")}</div>
    <div class="li"><span class="ic">🌱</span><div class="tx"><b>${u ? esc(nm(u)) : t("Nessun sensore", "No sensor")}</b><span>${u ? uv + (scelto && scelto !== "none" ? "" : " · " + t("trovato da solo", "found by itself")) : t("i valori si vedono in grande sul disegno della zona", "values show large on the zone drawing")}</span></div>
      <button class="btn sm" data-act="ipUScegli">${u ? "↻" : "＋"}</button>${u ? `<button class="x3" data-act="ipUNo" aria-label="${t("Nessuno", "None")}">✕</button>` : scelto === "none" ? `<button class="btn sm" data-act="ipUAuto">✨</button>` : ""}</div>
    ${u ? `<div class="row between" style="gap:8px;margin-top:10px"><span>${t("Usa l'umidità per decidere", "Use moisture to decide")}</span>${sw(usa, "ipUUsa", t("Usa l'umidità per decidere", "Use moisture to decide"))}</div>
      ${usa ? `<label class="fld1"><span>${t("Bagnato da", "Wet from")}</span><span class="ar1in"><input type="number" inputmode="numeric" min="1" max="100" value="${sogliaUmid(id)}" data-chg="ipUSoglia"><em>%</em></span></label>` : ""}
      ${aiuto(usa ? t(`Nei programmi la zona salta se il terreno è sopra il ${sogliaUmid(id)}%, e si ferma prima se ci arriva mentre irriga.`, `In schedules the zone is skipped if the soil is above ${sogliaUmid(id)}%, and stops early if it gets there while watering.`)
        : t("Spento: il valore si vede, ma i programmi irrigano lo stesso.", "Off: the value shows, but schedules water anyway."))}` : ""}
    <div class="fl1">🚿 ${t("Portata", "Flow")}</div>
    <label class="fld1"><span>${t("Litri al minuto di questa zona", "Litres per minute for this zone")}</span><span class="ar1in"><input id="ip1q" type="number" inputmode="decimal" min="0" step="0.1" value="${q ?? ""}" placeholder="—" data-chg="ipQ"><em>L/min</em></span></label>
    ${aiuto(t("Serve per contare i litri senza contatore: portata × minuti in cui la valvola è rimasta aperta davvero. Non sai la portata? Calcolala qui sotto.", "It counts litres without a meter: flow × minutes the valve was really open. Don't know the flow? Work it out below."))}
    <details class="ip1k" ${q ? "" : "open"}><summary>🧮 ${t("Calcola la portata", "Work out the flow")}</summary>
      <div class="small" style="margin-top:8px"><b>${t("Gocciolatori o irrigatori", "Drippers or sprinklers")}</b></div>
      <div class="apn1"><label class="fld1"><span>${t("Quanti", "How many")}</span><input type="number" inputmode="numeric" min="0" value="${cz.n ?? ""}" data-chg="ipCalc" data-k="n"></label>
        <label class="fld1"><span>${t("Portata di ognuno", "Flow of each")}</span><span class="row" style="gap:6px"><input type="number" inputmode="decimal" min="0" step="0.1" value="${cz.q ?? ""}" data-chg="ipCalc" data-k="q" style="flex:1;min-width:0"><select data-chg="ipCalc" data-k="u">${[["lh", "L/h"], ["lm", "L/min"]].map(([k, n]) => `<option value="${k}" ${(cz.u || "lh") === k ? "selected" : ""}>${n}</option>`).join("")}</select></span></label></div>
      ${aiuto(t("La portata è scritta sul gocciolatore o sulla confezione: per esempio 2 L/h, 4 L/h; gli irrigatori dicono L/min o L/h.", "The flow is printed on the dripper or its pack: e.g. 2 L/h, 4 L/h; sprinklers say L/min or L/h."))}
      ${calc != null ? `<div class="ip1kr">= <b>${virg(fnum(calc, 2))} L/min</b> <button class="btn sm" data-act="ipCalcUsa" data-v="${calc.toFixed(2)}">${t("Usa questo valore", "Use this value")}</button></div>` : ""}
      <div class="small" style="margin-top:12px"><b>${t("Prova del secchio", "Bucket test")}</b></div>
      ${aiuto(t("Apri la zona, riempi un secchio da 10 litri con l'acqua della zona e misura quanti secondi ci vogliono.", "Open the zone, fill a 10-litre bucket with the zone's water and time how many seconds it takes."))}
      <div class="apn1"><label class="fld1"><span>${t("Litri del secchio", "Bucket litres")}</span><input type="number" inputmode="decimal" min="0" value="${cz.l ?? 10}" data-chg="ipCalc" data-k="l"></label>
        <label class="fld1"><span>${t("Secondi per riempirlo", "Seconds to fill it")}</span><input type="number" inputmode="numeric" min="0" value="${cz.s ?? ""}" data-chg="ipCalc" data-k="s"></label></div>
      ${sec != null ? `<div class="ip1kr">= <b>${virg(fnum(sec, 2))} L/min</b> <button class="btn sm" data-act="ipCalcUsa" data-v="${sec.toFixed(2)}">${t("Usa questo valore", "Use this value")}</button></div>` : ""}
    </details>`;
}
let ZID = null;
export const zonaInModifica = id => { ZID = id; };
const zScelta = (fn, msg) => scelta(I => { I.zcfg = { ...(I.zcfg || {}) }; const z = { ...(I.zcfg[ZID] || {}) }; fn(z); if (Object.keys(z).length) I.zcfg[ZID] = z; else delete I.zcfg[ZID]; if (!Object.keys(I.zcfg).length) delete I.zcfg; }, msg);
const riapriZona = () => { if (!UI.sheet && VISTE.irrZona) setTimeout(() => VISTE.irrZona(ZID), 60); };
CHG.ipUSoglia = el => zScelta(z => { const v = Math.round(lim(+el.value || 60, 1, 100)); if (v === (IRR.zuppo() || PDEF.soglia)) delete z.soglia; else z.soglia = v; });
CHG.ipQ = el => zScelta(z => { const v = parseFloat(String(el.value).replace(",", ".")); if (isNaN(v) || v <= 0) delete z.portata; else z.portata = Math.round(v * 100) / 100; }, "🚿 " + virg(el.value || "—") + " L/min");
CHG.ipCalc = el => zScelta(z => { const k = el.dataset.k, v = k === "u" ? el.value : parseFloat(String(el.value).replace(",", ".")); z.calc = { ...(z.calc || {}) }; if (k === "u") z.calc.u = v; else if (isNaN(v) || v <= 0) delete z.calc[k]; else z.calc[k] = v; if (!Object.keys(z.calc).length) delete z.calc; });
Object.assign(ACT, {
  ipUScegli: () => { const id = ZID; scegli({ titolo: "🌱 " + t("Umidità del terreno", "Soil moisture") + " · " + nm(id), sotto: t("Un sensore di umidità del terreno (%).", "A soil moisture sensor (%)."), auto: false, attuale: umidDi(id),
    filtro: x => x.startsWith("sensor.") && (deviceClass(x) === "moisture" || unit(x) === "%"),
    onPick: x => { if (x && x !== "none") zScelta(z => { z.umid = x; }).then(riapriZona); else riapriZona(); } }); },
  ipUNo: () => zScelta(z => { z.umid = "none"; delete z.usa; }),
  ipUAuto: () => zScelta(z => { delete z.umid; }),
  ipUUsa: () => zScelta(z => { if (z.usa) delete z.usa; else z.usa = true; }),
  ipCalcUsa: el => zScelta(z => { z.portata = Math.round(+el.dataset.v * 100) / 100; }, "🚿 " + virg(el.dataset.v) + " L/min"),
});

/* ================= litri ================= */
/* periodo della scheda dei litri: ricordato su questo dispositivo */
const perLitri = () => { const v = sGet("ipLitri"); return ["sett", "mese", "stag"].includes(v) ? v : "sett"; };
const COLORI = ["#64d2ff", "#30d158", "#ffd60a", "#ff9f0a", "#bf5af2", "#ff6482", "#5e5ce6", "#66d4cf"];
export function litriCard() {
  const Z = IRR.zone().filter(id => domain(id) !== "script"), adm = isAdmin(), conQ = Z.filter(portata), cnt = contatore();
  if (!Z.length || (!conQ.length && !cnt)) return adm && Z.length ? card("🚰 " + t("Litri d'acqua", "Litres of water"), `<div class="ip1e">${t("Per contare i litri imposta la portata di ogni zona (✏️ sulla zona, con il calcolo dei gocciolatori o la prova del secchio), oppure scegli un contatore dell'acqua del giardino in ⚙️.", "To count litres set each zone's flow (✏️ on the zone, with the dripper count or the bucket test), or pick a garden water meter in ⚙️.")}</div>`, { cls: "span3" }) : "";
  const D = litri();
  if (D.carico) return card("🚰 " + t("Litri d'acqua", "Litres of water"), `<div class="small muted">${t("Carico…", "Loading…")}</div>`, { cls: "span3" });
  const pr = D.prezzo, per = perLitri(), P0 = D.P.find(p => p.k === per);
  const tiles = D.P.map(p => `<div class="ip1lt"><small>${esc(p.n)}</small><b>${fmtL(p.v)}</b><span>${[p.min ? minTxt(p.min) : "", pr != null && p.v ? euro(p.v / 1000 * pr) : ""].filter(Boolean).join(" · ") || "&nbsp;"}</span></div>`).join("");
  /* per zona nel periodo scelto: stimati, oppure i litri veri divisi in proporzione */
  const a = P0.a.getTime(), stime = Z.map(id => ({ id, min: minutiIn(D.A[id] || [], a, D.ora), L: (portata(id) || 0) * minutiIn(D.A[id] || [], a, D.ora) }));
  const somma = stime.reduce((s, x) => s + x.L, 0), sommaMin = stime.reduce((s, x) => s + x.min, 0);
  if (!D.stimati) stime.forEach(x => { x.L = somma > 0 ? P0.v * x.L / somma : sommaMin > 0 ? P0.v * x.min / sommaMin : 0; });
  const max = Math.max(...stime.map(x => x.L), 1);
  const righe = stime.filter(x => x.min > 0 || portata(x.id)).sort((x, y) => y.L - x.L).map(x => `<button class="cn1" data-act="more" data-id="${x.id}"><span>${esc(nm(x.id))}${!portata(x.id) && D.stimati ? " · " + t("portata?", "flow?") : ""}</span><i><b style="width:${(x.L / max * 100).toFixed(1)}%;background:#64d2ff"></b></i><em>${fmtL(x.L)}</em></button>`).join("");
  /* grafico: litri al giorno per zona (gli ultimi 14 giorni o il mese), stimati o in proporzione */
  const xs = per === "stag" ? null : D.giorni.filter(x => x >= a);
  const serie = xs ? stime.filter(x => x.min > 0).map((x, i) => ({ nome: nm(x.id), colore: COLORI[i % COLORI.length],
    valori: xs.map(g => ({ x: g, v: (D.stimati ? (portata(x.id) || 0) : (x.min > 0 ? x.L / x.min : 0)) * minutiIn(D.A[x.id] || [], g, g + 864e5) })) })) : null;
  const seg = `<div class="seg" style="margin:12px 0 8px">${[["sett", t("7 giorni", "7 days")], ["mese", t("Mese", "Month")], ["stag", t("Stagione", "Season")]].map(([k, n]) => `<button class="${per === k ? "act" : ""}" data-act="ipLP" data-v="${k}">${n}</button>`).join("")}</div>`;
  return card("🚰 " + t("Litri d'acqua", "Litres of water") + ` <span class="tag ${D.stimati ? "warn" : "ok"}">${D.stimati ? t("stimati", "estimated") : t("dal contatore", "from the meter")}</span>`,
    `<div class="ip1lg">${tiles}</div>${seg}${serie && serie.length ? barre(serie, { u: "L", periodo: "day" }) : ""}<div class="stack" style="margin-top:10px">${righe || `<div class="small muted">${t("Nessuna irrigazione in questo periodo.", "No watering in this period.")}</div>`}</div>
    <div class="small muted" style="margin-top:8px">${D.stimati ? t("Stimati: portata di ogni zona × minuti in cui è rimasta aperta davvero (dalla cronologia di Home Assistant).", "Estimated: each zone's flow × minutes it was really open (from Home Assistant's history).")
      : t("Dal contatore del giardino; per zona divisi in proporzione a portata e minuti.", "From the garden meter; per zone split by flow and minutes.")}${pr != null ? " " + t("Prezzo", "Price") + ": " + euro(pr) + "/m³." : adm ? " " + t("Per i costi imposta il prezzo dell'acqua in ⚙️.", "For costs set the water price in ⚙️.") : ""}</div>`,
    { cls: "span3 ip1lc", right: adm ? `<button class="btn sm" data-act="irCfg" aria-label="${t("Acqua", "Water")}">⚙️</button>` : "" });
}
ACT.ipLP = el => { sSet("ipLitri", el.dataset.v); render(); };

/* ================= registro ================= */
const REG_TX = () => ({ parte: ["▶️", t("irrigazione partita", "watering started")], fine: ["✅", t("irrigazione finita", "watering finished")], zona: ["💧", t("aperta", "open")], zona_fine: ["■", t("chiusa", "closed")],
  zona_saltata: ["⏭️", t("saltata", "skipped")], saltato: ["⏭️", t("irrigazione saltata", "watering skipped")], fermato: ["⏹", t("irrigazione fermata", "watering stopped")], errore: ["⚠️", t("problema", "problem")],
  sospeso: ["⏸", t("programmi sospesi", "schedules suspended")], ripreso: ["▶", t("programmi ripresi", "schedules resumed")] });
const MOTIVI_FISSI = () => ({ riavvio: t("Home Assistant si è riavviato", "Home Assistant restarted") });
function rigaReg(r) {
  const [ic, tx] = REG_TX()[r.a] || ["•", r.a], z = r.z && S[r.z] ? nm(r.z) : r.z;
  const sotto = [r.min != null && (r.a === "zona" || r.a === "zona_fine") ? minTxt(r.min) : "", r.a === "sospeso" && r.f ? finoA(r.f) : "", r.m ? (MOTIVI_FISSI()[r.m] || r.m) : ""].filter(Boolean).join(" · ");
  return `<div class="ds1r"><span class="ic">${ic}</span><span class="tx"><b>${esc([r.p, z].filter(Boolean).join(" · ") || tx)}</b> ${r.p || z ? tx : ""}${sotto ? ` · ${esc(sotto)}` : ""}</span><time>${r.q ? esc(ago(r.q)) : ""}</time></div>`;
}
export function registroCard() {
  const R = registro(); if (!R.length) return "";
  return card("📜 " + t("Registro dell'irrigazione", "Irrigation log"), `<div class="ds1g">${R.slice(0, 6).map(rigaReg).join("")}</div>${R.length > 6 ? `<button class="btn sm" style="margin-top:8px" data-act="ipReg">📜 ${t("Tutto", "All")} (${R.length})</button>` : ""}`, { cls: "span3" });
}
ACT.ipReg = () => openSheet(() => `<div class="sh-head"><div><h3>📜 ${t("Registro dell'irrigazione", "Irrigation log")}</h3><div class="small muted">${t("Le ultime 60 voci, la più recente in alto.", "The last 60 entries, newest first.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
  <div class="ds1g">${registro().map(rigaReg).join("")}</div>`);

/* ================= avvisi nella Home ================= */
VISTE.irrigAvvisi = () => {
  const A = [], c = corso(), so = sospesa(), oggi = new Date().toDateString();
  if (c) A.push({ k: "ip:c:" + c.da, ic: "💧", go: "irrigazione", b: esc(t("Irrigazione in corso: ", "Watering: ") + (c.p || "")), s: esc([c.z ? nm(c.z) : "", t("dalle ", "since ") + hhmm(Date.parse(c.da))].filter(Boolean).join(" · ")) });
  for (const r of registro().filter(r => r.a === "saltato" && new Date(r.q).toDateString() === oggi).slice(0, 2))
    A.push({ k: "ip:s:" + r.q, ic: "⏭️", go: "irrigazione", b: esc(t(`Irrigazione «${r.p}» saltata`, `«${r.p}» watering skipped`)), s: esc((r.m || "") + " · " + ago(r.q)) });
  const f = registro().find(r => r.a === "fermato" && Date.now() - Date.parse(r.q) < 6 * 3600e3 && r.m && /piov|rain/i.test(r.m));
  if (f) A.push({ k: "ip:f:" + f.q, ic: "🌧️", go: "irrigazione", b: esc(t("Ho chiuso l'irrigazione", "I closed the irrigation")), s: esc(f.m + " · " + ago(f.q)) });
  if (so && programmi().some(p => p.on !== false)) A.push({ k: "ip:p:" + so.fino, ic: "⏸", go: "irrigazione", b: esc(t("Programmi sospesi ", "Schedules suspended ") + finoA(so.fino)), s: esc(so.motivo || "") });
  return A;
};

/* ================= Irrigea, Rain Bird e le altre centraline ================= */
const PROGRAMMATORI = { irrigea: "Irrigea", irrigae: "Irrigea", irrigation_unlimited: "Irrigation Unlimited", smart_irrigation: "Smart Irrigation", rainbird: "Rain Bird", hydrawise: "Hydrawise",
  rachio: "Rachio", bhyve: "b-hyve", opensprinkler: "OpenSprinkler", rainmachine: "RainMachine", gardena_smart_system: "Gardena", linktap: "LinkTap" };
/** le centraline o le integrazioni con i loro programmi che ci sono in casa: [{ k, nome, n }] */
export const esterne = memoGen(esterne0);
function esterne0() {
  const M = new Map();
  for (const id of Object.keys(REG)) {
    const p = REG[id]?.platform || ""; let k = PROGRAMMATORI[p] ? p : /(^|[._])irrig(ea|ae)([._]|$)/i.test(id) ? "irrigea" : null;
    if (!k || !S[id]) continue; M.set(k, (M.get(k) || 0) + 1);
  }
  return [...M].map(([k, n]) => ({ k, nome: PROGRAMMATORI[k], n }));
}
const COSA = () => ({
  irrigea: t("in Irrigea spegni i programmi (o l'interruttore generale dei programmi) e disattiva le sue automazioni di partenza: in Home Assistant → Impostazioni → Automazioni, cerca «irrig».", "in Irrigea switch off the schedules (or its main schedule switch) and disable its start automations: in Home Assistant → Settings → Automations, search «irrig»."),
  irrigation_unlimited: t("in Irrigation Unlimited togli o disattiva le sequenze e i programmi (nel suo YAML o con il servizio «disable»).", "in Irrigation Unlimited remove or disable the sequences and schedules (in its YAML or with the «disable» service)."),
  smart_irrigation: t("non apre le valvole da solo: spegni le automazioni che usano le sue durate.", "it doesn't open valves itself: switch off the automations using its durations."),
  _centralina: t("nell'app della centralina sospendi o cancella i suoi programmi automatici (le zone restano comandabili da qui).", "in the controller's app pause or delete its automatic schedules (zones stay controllable from here)."),
});
export function esternaCard() {
  if (!isAdmin()) return "";
  const E = esterne(), auto = (VISTE.irrPausabili?.() || []).filter(x => x.via === "auto").map(x => x.id), scelta0 = I().esterna;
  if ((!E.length && !auto.length) || scelta0 === "tengo") return "";
  const nduja = scelta0 === "nduja";
  if (nduja && !programmi().length) return "";
  if (nduja && I().esternaOk) return "";
  const nomi = [...E.map(e => e.nome), ...(auto.length ? [t("le tue automazioni dell'irrigazione", "your irrigation automations")] : [])];
  const passi = [...E.map(e => `<li><b>${esc(e.nome)}</b>: ${esc(COSA()[e.k] || COSA()._centralina)}</li>`),
    ...(auto.length ? [`<li><b>${t("Automazioni", "Automations")}</b>: ${t("disattiva ", "disable ")}${auto.map(id => `<button class="lnk1" data-act="more" data-id="${id}">${esc(nm(id))}</button>`).join(", ")}${t(" (le trovi anche in Automazioni).", " (also in Automations).")}</li>`] : [])].join("");
  return card("🔀 " + (nduja ? t("Ricordati di spegnere i programmi di prima", "Remember to switch off the old schedules") : t("Vuoi che i programmi li gestisca 'Nduja?", "Shall 'Nduja run the schedules?")),
    `<p class="small" style="line-height:1.5;margin:0">${nduja ? t("Così non partono due volte. Io non disattivo niente da sola:", "So they don't run twice. I don't disable anything by myself:")
      : t(`Ho trovato ${nomi.join(", ")}. Con i programmi di 'Nduja tutto si regola da qui e funziona anche a plancia chiusa. Se scegli sì, dall'altra parte va spento:`, `I found ${nomi.join(", ")}. With 'Nduja schedules everything is set here and works with the dashboard closed. If you say yes, on the other side switch off:`)}</p>
    <ul class="ip1x">${passi}</ul>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">${nduja ? `<button class="btn pri" data-act="ipEstOk">✓ ${t("Fatto, li ho spenti", "Done, I switched them off")}</button>`
      : `<button class="btn pri" data-act="ipEstSi">✓ ${t("Sì, li gestisce 'Nduja", "Yes, 'Nduja runs them")}</button><button class="btn" data-act="ipEstNo">${t("No, tengo i loro", "No, keep theirs")}</button>`}</div>`,
    { cls: "span3 ip1ex" });
}
Object.assign(ACT, {
  ipEstSi: () => scelta(I => { I.esterna = "nduja"; }).then(() => { if (!programmi().length && zoneProg().length) ACT.ipNuovo(); }),
  ipEstNo: () => scelta(I => { I.esterna = "tengo"; }, t("Va bene: tengo i loro programmi", "OK: keeping their schedules")),
  ipEstOk: () => scelta(I => { I.esternaOk = true; }, "✓"),
});
