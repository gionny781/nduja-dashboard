/* 📅 Cronotermostato (0.8.10, #1): programmi per giorni e ore.
   A) Programmi del termostato già presenti: Netatmo (anche BTicino Smarther «with Netatmo») ha i programmi creati nella sua app.
      Il termostato dice quale è attivo (attributo selected_schedule); l'elenco sta nel select della casa Netatmo (select.<casa>, opzioni =
      nomi dei programmi). Si cambiano con netatmo.set_schedule; le modalità (preset_mode: schedule, away, frost_guard, boost, manual)
      con climate.set_preset_mode, «fino a…» con netatmo.set_preset_mode_with_end_datetime e netatmo.set_temperature_with_end_datetime,
      «torna al programma» con netatmo.clear_temperature_setting. Le fasce orarie dei programmi Netatmo Home Assistant non le può scrivere.
      Le modalità degli altri termostati (preset_modes) si vedono e si cambiano con i nomi in italiano.
   B) Programma settimanale di 'Nduja, per ogni termostato con una sola temperatura voluta: griglia giorni × mezz'ore con tre livelli
      (Comfort, Eco, Notte, temperature scelte), modelli pronti, copia di un giorno sugli altri, eccezioni «Vacanza dal… al…» e
      «Fino alle…», presenza facoltativa («se non c'è nessuno, Eco» da zone.home). Lavora a plancia chiusa: la plancia crea
      l'automazione «'Nduja · programma · <termostato>» (id nduja_crono_<oggetto>) che a ogni cambio di fascia, all'avvio di Home Assistant,
      quando il termostato si riaccende, quando finisce un'eccezione o cambia chi è in casa calcola la temperatura di adesso e la imposta
      (solo se il termostato non è spento e se è diversa). Interruttore spento di partenza; si cambia solo da amministratore.
   Scelte della casa in LAYOUT.crono[climate.x] = { on, liv: { c, e, n }, g: [7 × 48 caratteri «c»|«e»|«n», lunedì = 0], pres,
     vac?: { da, a (ISO), t }, fino?: { a (ISO), t }, firma, lingua } */
import { S, REG, ACT, CHG, LAYOUT, UI, VISTE, HOOKS, t, IT, LOC, esc, nm, ok, attr, unit, fnum, hhmm, toast, openSheet, render,
  isAdmin, api, svc, idsDi, ents, etichettaNduja, ESEMPIO, AREAS, areaOf } from "./core.js";
import { cambia } from "./edit.js";
import { finoA } from "./programmi.js";
import { apriOggetto } from "./oggetti.js";

/* ================= livelli e programma ================= */
const N = 48;                                   // mezz'ore in un giorno
export const LIV = ["c", "e", "n"];
const NOME = () => ({ c: "Comfort", e: "Eco", n: t("Notte", "Night") });
const ICO = { c: "☀️", e: "🍃", n: "🌙" };
const GIORNI = () => [t("Lun", "Mon"), t("Mar", "Tue"), t("Mer", "Wed"), t("Gio", "Thu"), t("Ven", "Fri"), t("Sab", "Sat"), t("Dom", "Sun")];
const GIORNI_L = () => IT ? ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"] : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const J = v => JSON.stringify(v);
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
/** gradi Fahrenheit? (i climate non hanno l'unità: la ricavo dai limiti) */
const fahr = id => unit(id) === "°F" || attr(id, "temperature_unit") === "°F" || +attr(id, "max_temp") > 60;
const passo = id => +attr(id, "target_temp_step") || (fahr(id) ? 1 : .5);
const limiti = id => { const F = fahr(id), lo = +attr(id, "min_temp"), hi = +attr(id, "max_temp"); return [isNaN(lo) ? (F ? 45 : 7) : lo, isNaN(hi) ? (F ? 95 : 35) : hi]; };
const tonda = (id, v) => { const p = passo(id), [lo, hi] = limiti(id); return lim(Math.round(v / p) * p, lo, hi); };
const gr = (id, v) => v == null || isNaN(+v) ? "—" : fnum(+v, passo(id) < 1 && Math.abs(+v % 1) > .01 ? 1 : 0) + "°";
const DEF = id => fahr(id) ? { c: 70, e: 64, n: 62, v: 59 } : { c: 21, e: 18, n: 17, v: 15 };
const hm = s => `${String(Math.floor(s / 2)).padStart(2, "0")}:${s % 2 ? "30" : "00"}`;   // mezz'ora → «06:30»
/** ora leggibile di una mezz'ora: «6:30», «24:00» a fine giornata */
const oraTxt = s => s >= N ? "24:00" : hhmm(new Date(2000, 0, 1, Math.floor(s / 2), s % 2 ? 30 : 0));

/** un giorno da punti di cambio [[ora, livello]] (ore decimali, la prima alle 0) */
function giorno(P) { let s = ""; for (let i = 0; i < N; i++) { let l = P[0][1]; for (const [h, x] of P) if (i >= h * 2) l = x; s += l; } return s; }
const P_CASA = [[0, "n"], [6.5, "c"], [22.5, "n"]], P_LAVORO = [[0, "n"], [6.5, "c"], [8, "e"], [17.5, "c"], [22.5, "n"]], P_WEEKEND = [[0, "n"], [8, "c"], [23, "n"]];
/** modelli pronti: quali giorni cambiano e come */
const MODELLI = () => [
  { k: "casa", ic: "🏠", n: t("Casa tutto il giorno", "Home all day"), s: t("tutti i giorni: Comfort 6:30–22:30", "every day: Comfort 6:30–22:30"), g: [0, 1, 2, 3, 4, 5, 6], p: P_CASA },
  { k: "lavoro", ic: "💼", n: t("Lavoro 8–18", "Work 8–18"), s: t("lun–ven: Comfort la mattina e la sera, Eco dalle 8 alle 17:30", "Mon–Fri: Comfort morning and evening, Eco from 8 to 17:30"), g: [0, 1, 2, 3, 4], p: P_LAVORO },
  { k: "weekend", ic: "🛋️", n: t("Weekend", "Weekend"), s: t("sab e dom: Comfort 8–23", "Sat and Sun: Comfort 8–23"), g: [5, 6], p: P_WEEKEND },
];
const G_DEF = () => [0, 1, 2, 3, 4, 5, 6].map(d => giorno(d < 5 ? P_LAVORO : P_WEEKEND));
const okG = g => Array.isArray(g) && g.length === 7 && g.every(s => typeof s === "string" && s.length === N && /^[cen]+$/.test(s));
const futuro = x => !!x && !isNaN(new Date(x)) && new Date(x).getTime() > Date.now();

/** il programma di un termostato, completo (quello salvato o quello di partenza) */
export function cfg(id) {
  const c = LAYOUT.crono?.[id] || {}, d = DEF(id), L = c.liv || {};
  return { on: c.on === true, pres: c.pres === true, g: okG(c.g) ? c.g : G_DEF(),
    liv: { c: +L.c || d.c, e: +L.e || d.e, n: +L.n || d.n },
    vac: c.vac && futuro(c.vac.a) ? c.vac : null, fino: c.fino && futuro(c.fino.a) ? c.fino : null, firma: c.firma || "", lingua: c.lingua || "" };
}
/** si può fare il programma di 'Nduja? Serve una sola temperatura voluta (non «tra 20 e 24») */
/*  (spento, molti termostati non danno la temperatura: allora conta supported_features, 1 = TARGET_TEMPERATURE) */
export const programmabile = id => !!S[id] && id.startsWith("climate.") && ((attr(id, "temperature") != null && !isNaN(+attr(id, "temperature"))) || (+attr(id, "supported_features") & 1) === 1);

/** fasce di un giorno: [[inizio, fine, livello]] in mezz'ore */
function fasce(s) { const F = []; for (let i = 0; i < N; i++) if (!F.length || F[F.length - 1][2] !== s[i]) F.push([i, i + 1, s[i]]); else F[F.length - 1][1] = i + 1; return F; }
/** livello e temperatura voluti in un momento: eccezioni, presenza, programma */
function obiettivo(id, c, d = new Date()) {
  const g = (d.getDay() + 6) % 7, s = d.getHours() * 2 + (d.getMinutes() >= 30 ? 1 : 0), l = c.g[g][s];
  const ora = d.getTime(), dentro = (a, b) => ora >= new Date(a).getTime() && ora < new Date(b).getTime();
  if (c.vac && dentro(c.vac.da, c.vac.a)) return { k: "vac", l, v: +c.vac.t };
  if (c.fino && ora < new Date(c.fino.a).getTime()) return { k: "fino", l, v: +c.fino.t };
  if (c.pres && nessuno() && c.liv[l] > c.liv.e) return { k: "pres", l: "e", v: c.liv.e };
  return { k: "prog", l, v: c.liv[l] };
}
/** il prossimo cambio di livello del programma (nei prossimi 7 giorni) */
function prossimo(c, d = new Date()) {
  const a = new Date(d); a.setMinutes(a.getMinutes() >= 30 ? 30 : 0, 0, 0);
  const l0 = c.g[(a.getDay() + 6) % 7][a.getHours() * 2 + (a.getMinutes() ? 1 : 0)];
  for (let i = 1; i <= 7 * N; i++) {
    const x = new Date(a.getTime() + i * 18e5), l = c.g[(x.getDay() + 6) % 7][x.getHours() * 2 + (x.getMinutes() >= 30 ? 1 : 0)];
    if (l !== l0) return { quando: x, l };
  }
  return null;
}
/** nessuno in casa (zone.home conta le persone in casa) */
const nessuno = () => S["zone.home"]?.state === "0";
const quando = x => { const d = new Date(x), oggi = new Date(), dom = new Date(Date.now() + 864e5);
  const ug = (a, b) => a.toDateString() === b.toDateString();
  return ug(d, oggi) ? t("alle ", "at ") + hhmm(d) : ug(d, dom) ? t("domani alle ", "tomorrow at ") + hhmm(d) : GIORNI_L()[(d.getDay() + 6) % 7] + t(" alle ", " at ") + hhmm(d); };

/* ================= programmi già nel termostato ================= */
/** termostato Netatmo (anche Smarther «with Netatmo»)? */
export const netatmo = id => REG[id]?.platform === "netatmo" || attr(id, "selected_schedule") != null;
/** i programmi Netatmo: { attivo, elenco } (l'elenco dal select della casa che contiene il programma attivo) */
export function programmiNetatmo(id) {
  const attivo = attr(id, "selected_schedule") ?? null;
  const SEL = idsDi("select").filter(x => REG[x]?.platform === "netatmo" && Array.isArray(attr(x, "options")) && attr(x, "options").length);
  const dev = REG[id]?.device;
  const s = SEL.find(x => attivo != null && attr(x, "options").includes(attivo) && (!dev || REG[x]?.device === dev))
    || SEL.find(x => attivo != null && attr(x, "options").includes(attivo)) || (SEL.length === 1 ? SEL[0] : null);
  const elenco = s ? attr(s, "options").map(String) : attivo != null ? [String(attivo)] : [];
  return { attivo: attivo ?? (s && ok(s) ? S[s].state : null), elenco, sel: s };
}
const chiave = p => String(p ?? "").toLowerCase().replace(/[\s-]+/g, "_");
/** nome delle modalità (preset) in italiano */
export function nomePreset(p) {
  const k = chiave(p), N_ = { schedule: [t("Programma", "Schedule"), "📅"], away: [t("Fuori casa", "Away"), "🧳"], frost_guard: [t("Antigelo", "Frost guard"), "❄️"],
    hg: [t("Antigelo", "Frost guard"), "❄️"], boost: [t("Massimo (boost)", "Boost"), "🔥"], max: [t("Massimo (boost)", "Boost"), "🔥"], manual: [t("Manuale", "Manual"), "✋"],
    home: [t("In casa", "Home"), "🏠"], eco: ["Eco", "🍃"], comfort: ["Comfort", "☀️"], sleep: [t("Notte", "Sleep"), "🌙"], activity: [t("Attività", "Activity"), "🏃"],
    none: [t("Nessuna", "None"), "•"], off: [t("Spento", "Off"), "⏻"], vacation: [t("Vacanza", "Vacation"), "🏖️"], holiday: [t("Vacanza", "Holiday"), "🏖️"],
    auto: ["Auto", "✨"], program: [t("Programma", "Program"), "📅"], schedule_mode: [t("Programma", "Schedule"), "📅"] };
  return N_[k] || [String(p ?? "").replace(/_/g, " "), "•"];
}
/** il termostato ha già un programma suo? Nome dell'integrazione (Netatmo, tado°, Nest…) o null */
export function programmaSuo(id) {
  const pl = REG[id]?.platform || "", NOMI = { netatmo: "Netatmo", tado: "tado°", nest: "Nest", ecobee: "ecobee", plugwise: "Plugwise", evohome: "evohome", honeywell: "Honeywell",
    tuya: "Tuya", smartthings: "SmartThings", bosch_shc: "Bosch", homematicip_cloud: "Homematic IP", homematic: "Homematic", wiser: "Wiser", drayton_wiser: "Wiser", hive: "Hive",
    tado_x: "tado° X", vicare: "ViCare", ariston: "Ariston", mypyllant: "myVAILLANT", danfoss_ally: "Danfoss Ally", eurotronic_cometblue: "Comet Blue", better_thermostat: "Better Thermostat" };
  if (netatmo(id)) return "Netatmo";
  if (NOMI[pl]) return NOMI[pl];
  return (attr(id, "preset_modes") || []).some(p => /schedul|program|planning|zeitplan|auto_?mode|^timer$/i.test(String(p))) ? t("il termostato", "the thermostat") : null;
}

/* ================= automazione in Home Assistant ================= */
const AUT = "nduja_crono_";
export const autId = id => AUT + id.split(".")[1].replace(/[^a-z0-9_]/gi, "_").toLowerCase();
const autDi = a => idsDi("automation").find(e => attr(e, "id") === a) || null;
const iso = x => new Date(x).toISOString();
/** il modello Jinja della temperatura voluta adesso (lo stesso calcolo di obiettivo()) */
const TPL = `{% set n = now() %}{% set m = n.hour * 60 + n.minute %}{% set ns = namespace(l = prog[n.weekday()][0][1]) %}`
  + `{% for f in prog[n.weekday()] if f[0] <= m %}{% set ns.l = f[1] %}{% endfor %}{% set v = temp[ns.l] %}`
  + `{% if vac and n >= as_datetime(vac.da) and n < as_datetime(vac.a) %}{% set v = vac.t %}`
  + `{% elif fino and n < as_datetime(fino.a) %}{% set v = fino.t %}`
  + `{% elif pres and states('zone.home') == '0' and v > temp.e %}{% set v = temp.e %}{% endif %}{{ v }}`;
/** l'automazione del programma di un termostato (null se spento) */
export function autCfg(id, c = cfg(id)) {
  if (!c.on || !S[id]) return null;
  /* punti di cambio di ogni giorno, in minuti: [[minuto, livello]] (il primo a mezzanotte) */
  const prog = c.g.map(s => fasce(s).map(([a, , l]) => [a * 30, l]));
  const ore = new Set();
  prog.forEach((P, g) => { P.forEach(([m]) => { if (m > 0) ore.add(m); }); if (P[0][1] !== c.g[(g + 6) % 7][N - 1]) ore.add(0); });
  const at = [...ore].sort((a, b) => a - b).map(m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`);
  const vac = c.vac ? { da: iso(c.vac.da), a: iso(c.vac.a), t: +c.vac.t } : null, fino = c.fino ? { a: iso(c.fino.a), t: +c.fino.t } : null;
  const triggers = [
    ...(at.length ? [{ trigger: "time", at }] : []),
    { trigger: "homeassistant", event: "start" },
    { trigger: "state", entity_id: id, from: "off" },
    ...(vac ? [{ trigger: "template", value_template: `{{ now() >= as_datetime('${vac.da}') }}` }, { trigger: "template", value_template: `{{ now() >= as_datetime('${vac.a}') }}` }] : []),
    ...(fino ? [{ trigger: "template", value_template: `{{ now() >= as_datetime('${fino.a}') }}` }] : []),
    ...(c.pres ? [{ trigger: "state", entity_id: "zone.home" }] : []),
  ];
  return { id: autId(id), alias: "'Nduja · " + t("programma · ", "schedule · ") + nm(id),
    description: t("Creata da 'Nduja Dashboard (Clima → 📅 Programma): imposta la temperatura del termostato ai cambi di fascia del programma settimanale. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Climate → 📅 Schedule): sets the thermostat temperature when the weekly schedule changes slot. Change it from the dashboard."),
    triggers, conditions: [],
    actions: [
      { variables: { termostato: id, prog, temp: { ...c.liv }, vac, fino, pres: c.pres } },
      { variables: { obiettivo: TPL } },
      { condition: "template", value_template: "{{ obiettivo is number and states(termostato) not in ['off', 'unavailable', 'unknown'] and (state_attr(termostato, 'temperature') | float(-100)) != obiettivo }}" },
      { action: "climate.set_temperature", target: { entity_id: id }, data: { temperature: "{{ obiettivo }}" } },
    ], mode: "queued", max: 5 };
}
/** impronta, per sapere se va riscritta */
const firma = x => { let h = 7; for (const ch of J(x)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie le automazioni dei programmi (solo amministratori); toglie le eccezioni finite */
export async function allinea(forza = false) {
  if (scrivendo) { if (forza) ancora = true; return; }
  if (!isAdmin() || ESEMPIO) return;
  if (!forza && Date.now() - provato < 30e3) return;
  provato = Date.now(); scrivendo = true;
  try {
    const C = LAYOUT.crono || {}, mod = {};
    for (const id of Object.keys(C)) {
      const c0 = C[id] || {}, c = cfg(id), vuoleA = S[id] ? autCfg(id, c) : null, f = vuoleA ? firma(vuoleA) : "", e = autDi(autId(id));
      const scadute = (c0.vac && !c.vac) || (c0.fino && !c.fino);
      if (!S[id] && !scadute) continue;   // termostato sparito (per ora): non tocco niente
      if (!forza && c0.lingua && c0.lingua !== (IT ? "it" : "en") && !scadute) continue;   // salvata da un amministratore in un'altra lingua
      if (!forza && !scadute && f === (c0.firma || "") && !!e === !!vuoleA) continue;
      if (vuoleA) { await api("POST", "/api/config/automation/config/" + vuoleA.id, vuoleA); if (!e) etichettaNduja(() => autDi(vuoleA.id)); }
      else if (e) await api("DELETE", "/api/config/automation/config/" + autId(id)).catch(() => {});
      mod[id] = { f, scadute };
    }
    if (Object.keys(mod).length) await cambia(l => { l.crono = JSON.parse(J(l.crono || {}));
      for (const [id, m] of Object.entries(mod)) { const x = l.crono[id]; if (!x) continue;
        if (x.vac && !futuro(x.vac.a)) delete x.vac; if (x.fino && !futuro(x.fino.a)) delete x.fino;
        if (m.f) { x.firma = m.f; x.lingua = IT ? "it" : "en"; } else { delete x.firma; delete x.lingua; } } });
  } catch (e) { console.warn("nduja crono", e); if (forza) toast(t("Programma non salvato in Home Assistant: ", "Schedule not saved in Home Assistant: ") + (e.message || e), true); }
  finally { scrivendo = false; if (ancora) { ancora = false; allinea(true); } }
}
/* ogni tanto (al massimo ogni 30 s) controllo che le automazioni ci siano e siano giuste: nomi e eccezioni finite cambiano da soli */
HOOKS.push(() => { if (isAdmin() && LAYOUT.crono && Object.keys(LAYOUT.crono).length) allinea(); });
/** porta subito il termostato alla temperatura del programma (come farebbe l'automazione) */
async function applicaOra(id) {
  const c = cfg(id); if (!c.on || !ok(id) || S[id].state === "off") return null;
  const o = obiettivo(id, c), v = tonda(id, o.v);
  if (+attr(id, "temperature") !== v) await svc("climate", "set_temperature", { temperature: v }, { entity_id: id }).catch(() => {});
  return o;
}

/* ================= frasi ================= */
/** com'è il programma di 'Nduja adesso: «☀️ Comfort 21° · alle 22:30 🌙 17°» */
export function statoProgramma(id) {
  const c = cfg(id); if (!c.on) return "";
  const o = obiettivo(id, c), nx = prossimo(c);
  if (o.k === "vac") return `🏖️ ${t("Vacanza", "Holiday")} · ${gr(id, o.v)} ${finoA(c.vac.a)}`;
  if (o.k === "fino") return `⏱️ ${gr(id, o.v)} ${finoA(c.fino.a)}`;
  const ora = `${ICO[o.l]} ${NOME()[o.l]} ${gr(id, o.v)}${o.k === "pres" ? " · " + t("nessuno in casa", "nobody home") : ""}`;
  return ora + (nx ? ` · ${quando(nx.quando)} ${ICO[nx.l]} ${gr(id, c.liv[nx.l])}` : "");
}
/** riga «📅» nella scheda del clima (core.js, climateCard): programma Netatmo o di 'Nduja; per l'amministratore, nella pagina Clima, anche vuota */
/** nella pagina Clima il programma si nasconde se l'amministratore lo vuole nella Caldaia (pages/caldaia.js, 0.8.30) */
const soloInCaldaia = id => UI.page === "clima" && !!VISTE.cronoNascostoInClima?.(id);
VISTE.climaProg = id => {
  if (!S[id] || soloInCaldaia(id)) return "";
  const c = cfg(id), nt = netatmo(id) ? programmiNetatmo(id) : null, pm = attr(id, "preset_mode");
  let tx = "", sub = "", vuoto = false;
  if (c.on && programmabile(id)) { tx = statoProgramma(id); sub = "'Nduja"; }
  else if (nt?.attivo) { tx = "📅 " + nt.attivo; sub = pm && !["schedule", "home"].includes(chiave(pm)) ? nomePreset(pm)[1] + " " + nomePreset(pm)[0] : "Netatmo"; }
  else if (isAdmin() && UI.page === "clima" && programmabile(id)) { tx = "📅 " + t("Programma settimanale", "Weekly schedule"); vuoto = true; }
  else return "";
  return `<button class="cr1b ${vuoto ? "vuoto" : ""}" data-act="crApri" data-id="${esc(id)}"><span>${esc(tx)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}<i aria-hidden="true">›</i></button>`;
};

/** una riga per termostato fuori dalla pagina Clima (pages/caldaia.js, 0.8.30): nome, programma di adesso, › per aprirlo */
export function rigaProgramma(id) {
  if (!S[id]) return "";
  const c = cfg(id), nt = netatmo(id) ? programmiNetatmo(id) : null, prg = programmabile(id), mio = c.on && prg;
  if (!mio && !nt?.attivo && !(isAdmin() && prg)) return "";
  const tx = mio ? statoProgramma(id) : nt?.attivo ? "📅 " + nt.attivo : t("Nessun programma: tocca per crearne uno", "No schedule: tap to create one");
  const oggi = mio ? c.g[(new Date().getDay() + 6) % 7] : "", adesso = (new Date().getHours() * 60 + new Date().getMinutes()) / 1440 * 100;
  return `<button class="li cr1li ${mio || nt?.attivo ? "" : "vuoto"}" data-act="crApri" data-id="${esc(id)}"><span class="ic">${mio || nt?.attivo ? "📅" : "🗓️"}</span>
    <div class="tx"><b>${esc(nm(id))}</b><span>${esc(tx)}${mio ? " · 'Nduja" : nt?.attivo ? " · Netatmo" : ""}</span>
      ${oggi ? `<div class="cr1bar cr1mini" aria-hidden="true">${[...oggi].map(l => `<i class="l-${l}"></i>`).join("")}<b class="cr1now" style="left:${adesso.toFixed(2)}%"></b></div>` : ""}</div><span class="st">›</span></button>`;
}

/* 📅 0.8.44 (#1): il tasto «Programma» acceso. Netatmo (Smarther) quando segue il programma non sempre dice preset «Schedule»: a volte
   «home» o niente, con la modalità «auto». Se nessun tasto corrisponde al preset di adesso e il termostato è in «auto» (o Netatmo dice
   «home»), è acceso il tasto del programma; prima restava spento subito dopo averlo premuto. */
const comeProgramma = p => /schedul|program|planning|zeitplan/i.test(String(p ?? ""));
function presetAcceso(id, P, pm) {
  const k = chiave(pm);
  if (P.some(p => chiave(p) === k)) return k;
  const prog = P.find(comeProgramma);
  return prog && (S[id]?.state === "auto" || (netatmo(id) && ["home", "", "none", "null"].includes(k))) ? chiave(prog) : k;
}
/* ================= sezione nella scheda del termostato (clima.js, extra) e nel foglio ================= */
const btnP = (act, id, v, txt, ic, on, off) => `<button class="${on ? "act" : ""}" data-act="${act}" data-id="${esc(id)}" data-v="${esc(v)}" ${off ? "disabled" : ""} aria-pressed="${!!on}"><i>${ic}</i>${esc(txt)}</button>`;
/** programmi Netatmo e modalità del termostato. pieno: anche «fino a…» e le spiegazioni (nel foglio del programma) */
export function sezioneTermostato(id, pieno) {
  if (!S[id]) return "";
  const off = !ok(id), nt = netatmo(id) ? programmiNetatmo(id) : null, P = (attr(id, "preset_modes") || []).filter(p => chiave(p) !== "manual"), pm = attr(id, "preset_mode");
  let h = "";
  if (nt && nt.elenco.length) h += `<div class="fl1">📅 ${t("Programmi di Netatmo", "Netatmo schedules")}</div>
    <div class="cr1np">${nt.elenco.map(p => btnP("crNtProg", id, p, p, p === nt.attivo ? "✓" : "📅", p === nt.attivo, off)).join("")}</div>`;
  if (P.length) {
    const manuale = chiave(pm) === "manual", pmE = presetAcceso(id, P, pm);
    h += `<div class="fl1">${t("Preimpostazioni", "Presets")}</div><div class="og1md cr1md">${P.map(p => { const [n, ic] = nomePreset(p); return btnP("crPreset", id, p, n, ic, chiave(p) === pmE, off); }).join("")}</div>`;
    if (manuale) h += `<div class="cr1nota">✋ ${t("Adesso la temperatura è scelta a mano.", "The temperature is set by hand right now.")}${nt ? ` <button class="btn sm" data-act="crNtTorna" data-id="${esc(id)}" ${off ? "disabled" : ""}>↩ ${t("Torna al programma", "Back to the schedule")}</button>` : ""}</div>`;
  }
  if (nt && pieno) {
    const pAway = P.find(p => chiave(p) === "away"), pGelo = P.find(p => ["frost_guard", "hg"].includes(chiave(p)));
    const [lo, hi] = limiti(id), T = FN[id] ?? tonda(id, +attr(id, "temperature") || DEF(id).c), A = FA[id] || orePiu(3);
    h += `<div class="fl1">⏱️ ${t("Per un po', poi torna al programma", "For a while, then back to the schedule")}</div>
      <div class="cr1fa"><label class="fld1"><span>${t("Fino a", "Until")}</span><input type="datetime-local" value="${esc(A)}" data-chg="crNtA" data-id="${esc(id)}"></label>
        <div class="cr1fb">${pAway ? `<button class="btn sm" data-act="crNtPre" data-id="${esc(id)}" data-v="${esc(pAway)}" ${off ? "disabled" : ""}>🧳 ${t("Fuori casa", "Away")}</button>` : ""}
          ${pGelo ? `<button class="btn sm" data-act="crNtPre" data-id="${esc(id)}" data-v="${esc(pGelo)}" ${off ? "disabled" : ""}>❄️ ${t("Antigelo", "Frost guard")}</button>` : ""}
          <span class="cr1st"><button class="step" data-act="crNtT" data-id="${esc(id)}" data-d="-1" aria-label="−" ${T <= lo ? "disabled" : ""}>−</button><b>${gr(id, T)}</b><button class="step" data-act="crNtT" data-id="${esc(id)}" data-d="1" aria-label="+" ${T >= hi ? "disabled" : ""}>+</button></span>
          <button class="btn sm" data-act="crNtTemp" data-id="${esc(id)}" ${off ? "disabled" : ""}>🌡️ ${t("Questa temperatura", "This temperature")}</button></div></div>
      <p class="small muted cr1p">${t("Le fasce orarie dei programmi Netatmo si cambiano nell'app Netatmo o BTicino (Home + Control): Home Assistant può scegliere il programma e la modalità, ma non può scriverne gli orari.",
        "The time slots of Netatmo schedules are changed in the Netatmo or BTicino (Home + Control) app: Home Assistant can pick the schedule and the mode, but can't write their times.")}</p>`;
  }
  return h;
}
/** il pezzo nella scheda grande del termostato: programmi e modalità, più il pulsante del programma settimanale */
export function extraScheda(id) {
  const s = sezioneTermostato(id, false), st = statoProgramma(id);
  const btn = programmabile(id) && (isAdmin() || cfg(id).on) && !soloInCaldaia(id) ? `<button class="cr1b cr1bx" data-act="crApri" data-id="${esc(id)}" data-da="og"><span>${esc(st || "🗓️ " + t("Programma settimanale di 'Nduja", "'Nduja weekly schedule"))}</span>${st ? "<small>'Nduja</small>" : ""}<i aria-hidden="true">›</i></button>` : "";
  const netPieno = netatmo(id) ? `<button class="cr1b cr1bx" data-act="crApri" data-id="${esc(id)}" data-da="og"><span>⏱️ ${t("Fuori casa o antigelo fino a…", "Away or frost guard until…")}</span><i aria-hidden="true">›</i></button>` : "";
  return s || btn ? `<div class="cr1x">${s}${btn || netPieno}</div>` : "";
}
/* «fino a…» di Netatmo: temperatura e data scelte nel foglio (solo in memoria) */
const FN = {}, FA = {};
const locale = d => { const z = new Date(d), p = n => String(n).padStart(2, "0"); return `${z.getFullYear()}-${p(z.getMonth() + 1)}-${p(z.getDate())}T${p(z.getHours())}:${p(z.getMinutes())}`; };
const orePiu = h => { const d = new Date(Date.now() + h * 36e5); d.setMinutes(d.getMinutes() >= 30 ? 30 : 0, 0, 0); return locale(d); };
/** «2026-12-05 18:30:00», come lo vogliono i servizi di Netatmo (ora locale) */
const perNetatmo = v => String(v).replace("T", " ").slice(0, 16) + ":00";

/* ================= il foglio «📅 Programma» ================= */
let B = null;   // bozza: { id, on, liv, g, pres, gs (giorno scelto), br (livello del pennello), da, a, lv, vac:{da,a,t}, fino:{ora,t}, og }
const puo = () => isAdmin();
const salvata = id => { const c = cfg(id); return { on: c.on, liv: c.liv, g: c.g, pres: c.pres }; };
const cambiata = () => !!B && J({ on: B.on, liv: B.liv, g: B.g, pres: B.pres }) !== J(salvata(B.id));
function apri(id, og) {
  const c = cfg(id), d = DEF(id), oggi = (new Date().getDay() + 6) % 7, dom = new Date(Date.now() + 864e5);
  B = { id, ...JSON.parse(J(salvata(id))), gs: oggi, br: "c", da: 13, a: 16, lv: "c", og: !!og,
    vac: { da: locale(new Date(dom.setHours(8, 0, 0, 0))), a: locale(new Date(dom.getTime() + 6 * 864e5 + 10 * 36e5)), t: tonda(id, c.vac?.t ?? d.v) },
    fino: { ora: hm(Math.min(N - 1, new Date().getHours() * 2 + 4)), t: tonda(id, c.fino?.t ?? c.liv.c) } };
  openSheet(foglio);
}
const sw = (on, act, lab, dis) => `<button class="sw ${on ? "on" : ""}" data-act="${act}" role="switch" aria-checked="${on}" aria-label="${esc(lab)}" ${dis ? "disabled" : ""}><i></i></button>`;
const aiuto = s => `<p class="small muted cr1p">${s}</p>`;
const passoBtn = (act, k, v, id, dis) => `<span class="cr1st"><button class="step" data-act="${act}" data-v="${k}" data-d="-1" aria-label="−" ${dis || v <= limiti(id)[0] ? "disabled" : ""}>−</button><b>${gr(id, v)}</b><button class="step" data-act="${act}" data-v="${k}" data-d="1" aria-label="+" ${dis || v >= limiti(id)[1] ? "disabled" : ""}>+</button></span>`;
function griglia(id) {
  const oggi = (new Date().getDay() + 6) % 7, adesso = (new Date().getHours() * 60 + new Date().getMinutes()) / 1440 * 100, G = GIORNI();
  const ore = [0, 6, 12, 18, 24].map(h => `<span style="left:${h / 24 * 100}%">${h}</span>`).join("");
  return `<div class="cr1g ${puo() ? "ed" : ""}" role="group" aria-label="${t("Programma della settimana", "Weekly schedule")}">
    <div class="cr1r cr1h"><span></span><div class="cr1t" aria-hidden="true">${ore}</div></div>
    ${B.g.map((s, d) => `<div class="cr1r ${d === B.gs ? "sel" : ""}"><button class="cr1d" data-act="crGiorno" data-v="${d}" aria-pressed="${d === B.gs}">${G[d]}</button>
      <div class="cr1bar" data-g="${d}" aria-label="${esc(GIORNI_L()[d] + ": " + fasce(s).map(([a, b, l]) => `${oraTxt(a)}–${oraTxt(b)} ${NOME()[l]}`).join(", "))}">${[...s].map((l, i) => `<i class="l-${l}" data-s="${i}"></i>`).join("")}${d === oggi ? `<b class="cr1now" style="left:${adesso.toFixed(2)}%" aria-hidden="true"></b>` : ""}</div></div>`).join("")}
  </div>`;
}
function foglio() {
  if (!B || !S[B.id]) return `<div class="sh-head"><div><h3>📅 ${t("Programma", "Schedule")}</h3></div><button class="x" data-act="sheetClose">×</button></div>`;
  const id = B.id, c = cfg(id), ed = puo(), NM = NOME(), dirty = cambiata(), luogo = AREAS[areaOf(id)]?.name || "", suo = programmaSuo(id), prg = programmabile(id);
  const F = fasce(B.g[B.gs]), sel = Array.from({ length: N }, (_, i) => `<option value="${i}">${oraTxt(i)}</option>`);
  const opt = (v, ini) => sel.slice(ini ? 0 : 1).concat(ini ? [] : [`<option value="${N}">24:00</option>`]).join("").replace(`value="${v}"`, `value="${v}" selected`);
  const persone = ents("person").length > 0;
  const sezT = sezioneTermostato(id, true);
  return `<div class="sh-head"><div><h3>📅 ${t("Programma", "Schedule")}</h3><div class="small muted">${esc(nm(id))}${luogo ? " · " + esc(luogo) : ""}</div></div>
      <div class="row" style="gap:6px">${B.og ? `<button class="btn sm" data-act="crIndietro">‹ ${t("Termostato", "Thermostat")}</button>` : ""}<button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div></div>
    ${sezT ? `<section class="cr1s">${sezT}</section>` : ""}
    ${prg ? `<section class="cr1s">
      <div class="row between cr1on"><div><b>🗓️ ${t("Usa il programma di 'Nduja", "Use the 'Nduja schedule")}</b><div class="small muted">${t("Imposta da solo la temperatura ai cambi di fascia, anche a plancia chiusa.", "Sets the temperature by itself at each slot change, even with the dashboard closed.")}</div></div>${sw(B.on, "crOn", t("Usa il programma di 'Nduja", "Use the 'Nduja schedule"), !ed)}</div>
      ${suo && B.on ? `<div class="cr1w">⚠️ ${t(`Questo termostato ha già un programma suo (${esc(suo)}). Non usarli tutti e due insieme: quello di 'Nduja cambia la temperatura a mano e il termostato può tornare al suo programma, o il contrario.`, `This thermostat already has its own schedule (${esc(suo)}). Don't use both at once: the 'Nduja one sets the temperature by hand and the thermostat may go back to its own schedule, or the other way round.`)}</div>` : ""}
      ${c.on && !dirty ? `<div class="cr1ora">${esc(statoProgramma(id))}${S[id].state === "off" ? `<small>${t("Il termostato è spento: il programma riparte quando lo riaccendi.", "The thermostat is off: the schedule starts again when you turn it back on.")}</small>` : ""}</div>` : ""}
      <div class="fl1">${t("Temperature", "Temperatures")}</div>
      <div class="cr1lv">${LIV.map(k => `<div class="cr1l l-${k} ${B.br === k && ed ? "act" : ""}"><button class="cr1lb" data-act="crPenn" data-v="${k}" ${ed ? "" : "disabled"} aria-pressed="${B.br === k}"><i class="sq l-${k}"></i>${ICO[k]} ${NM[k]}</button>${passoBtn("crLiv", k, B.liv[k], id, !ed)}</div>`).join("")}</div>
      <div class="fl1">${t("Settimana", "Week")}</div>
      ${griglia(id)}
      ${aiuto(ed ? t(`Scegli un livello qui sopra (adesso ${ICO[B.br]} ${NM[B.br]}), poi tocca o trascina sulle ore per colorarle. Tocca un giorno per vederne gli orari.`, `Pick a level above (now ${ICO[B.br]} ${NM[B.br]}), then tap or drag over the hours to colour them. Tap a day to see its times.`)
        : t("Solo un amministratore può cambiare il programma.", "Only an administrator can change the schedule."))}
      <div class="fl1">${esc(GIORNI_L()[B.gs])}</div>
      <div class="cr1f">${F.map(([a, b, l]) => `<div class="cr1fr"><i class="sq l-${l}"></i><span>${oraTxt(a)} – ${oraTxt(b)}</span><b>${ICO[l]} ${NM[l]} ${gr(id, B.liv[l])}</b></div>`).join("")}</div>
      ${ed ? `<div class="cr1ed"><label class="fld1"><span>${t("Dalle", "From")}</span><select data-chg="crDa">${opt(B.da, true)}</select></label>
        <label class="fld1"><span>${t("Alle", "To")}</span><select data-chg="crA">${opt(B.a, false)}</select></label>
        <div class="seg cr1sg">${LIV.map(k => `<button class="${B.lv === k ? "act" : ""}" data-act="crLv" data-v="${k}">${ICO[k]} ${NM[k]}</button>`).join("")}</div>
        <button class="btn sm" data-act="crFascia">✓ ${t("Applica", "Apply")}</button></div>
      <div class="cr1cp"><span class="small muted">📋 ${t(`Copia ${GIORNI_L()[B.gs]} su`, `Copy ${GIORNI_L()[B.gs]} to`)}</span>
        <button class="btn sm" data-act="crCopia" data-v="0,1,2,3,4">${t("lun–ven", "Mon–Fri")}</button><button class="btn sm" data-act="crCopia" data-v="5,6">${t("sab e dom", "Sat and Sun")}</button><button class="btn sm" data-act="crCopia" data-v="0,1,2,3,4,5,6">${t("tutta la settimana", "the whole week")}</button></div>
      <div class="fl1">${t("Modelli pronti", "Ready-made")}</div>
      <div class="cr1mo">${MODELLI().map(m => `<button class="li" data-act="crModello" data-v="${m.k}"><span class="ic">${m.ic}</span><div class="tx"><b>${esc(m.n)}</b><span>${esc(m.s)}</span></div></button>`).join("")}</div>` : ""}
      <div class="fl1">👥 ${t("Presenza", "Presence")}</div>
      <div class="row between cr1on"><div><b>${t("Se non c'è nessuno, Eco", "If nobody's home, Eco")}</b><div class="small muted">${persone ? t("Quando tutte le persone di Home Assistant sono fuori casa, al posto di Comfort tiene Eco; quando torna qualcuno riprende il programma.", "When all Home Assistant people are away it keeps Eco instead of Comfort; when someone comes back the schedule resumes.") : t("Servono le persone in Home Assistant (Impostazioni → Persone), con il telefono che dice dove sono.", "You need people in Home Assistant (Settings → People), with a phone that tells where they are.")}</div></div>${sw(B.pres, "crPres", t("Se non c'è nessuno, Eco", "If nobody's home, Eco"), !ed || !persone)}</div>
      ${ed ? `<div class="row cr1sv">${dirty ? `<button class="btn pri" data-act="crSalva">💾 ${B.on ? (c.on ? t("Salva", "Save") : t("Salva e accendi", "Save and turn on")) : c.on ? t("Salva e spegni", "Save and turn off") : t("Salva", "Save")}</button><button class="btn" data-act="crRipristina">↶ ${t("Annulla le modifiche", "Undo changes")}</button>` : `<span class="small muted">✓ ${c.on ? t("Salvato e attivo", "Saved and active") : t("Salvato, spento", "Saved, off")}</span>`}</div>` : ""}
      ${aiuto(t(`La plancia crea in Home Assistant l'automazione «'Nduja · programma · ${esc(nm(id))}». Se il termostato è spento il programma non lo accende.`, `The dashboard creates the automation «'Nduja · schedule · ${esc(nm(id))}» in Home Assistant. If the thermostat is off the schedule doesn't turn it on.`))}
    </section>
    ${c.on ? `<section class="cr1s">
      <div class="fl1">🏖️ ${t("Vacanza", "Holiday")}</div>
      ${c.vac ? `<div class="cr1ec"><span>🏖️ ${t("Dal", "From")} ${esc(new Date(c.vac.da).toLocaleString(LOC, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))} · ${gr(id, c.vac.t)} ${esc(finoA(c.vac.a))}</span>${ed ? `<button class="btn sm bad" data-act="crVacVia">✕ ${t("Togli", "Remove")}</button>` : ""}</div>`
        : ed ? `<div class="cr1eci"><label class="fld1"><span>${t("Dal", "From")}</span><input type="datetime-local" value="${esc(B.vac.da)}" data-chg="crVacDa"></label><label class="fld1"><span>${t("Al (rientro)", "To (back home)")}</span><input type="datetime-local" value="${esc(B.vac.a)}" data-chg="crVacA"></label>
          <div class="cr1ecb">${passoBtn("crVacT", "v", B.vac.t, id)}<button class="btn sm" data-act="crVac">🏖️ ${t("Imposta la vacanza", "Set the holiday")}</button></div></div>` : `<p class="small muted">${t("Nessuna vacanza in programma.", "No holiday planned.")}</p>`}
      <div class="fl1">⏱️ ${t("Fino alle…", "Until…")}</div>
      ${c.fino ? `<div class="cr1ec"><span>⏱️ ${gr(id, c.fino.t)} ${esc(finoA(c.fino.a))}, ${t("poi torna il programma", "then back to the schedule")}</span>${ed ? `<button class="btn sm bad" data-act="crFinoVia">✕ ${t("Togli", "Remove")}</button>` : ""}</div>`
        : ed ? `<div class="cr1eci"><label class="fld1"><span>${t("Fino alle", "Until")}</span><input type="time" value="${esc(B.fino.ora)}" data-chg="crFinoOra"></label>
          <div class="cr1ecb">${passoBtn("crFinoT", "f", B.fino.t, id)}<button class="btn sm" data-act="crFino">⏱️ ${t("Imposta", "Set")}</button></div></div>` : `<p class="small muted">${t("Nessuna temperatura a tempo.", "No timed temperature.")}</p>`}
      ${aiuto(t("Finita l'eccezione, il termostato torna da solo al programma.", "When the exception ends the thermostat goes back to the schedule by itself."))}
    </section>` : ""}` : `<section class="cr1s">${aiuto(t("Il programma settimanale di 'Nduja funziona con i termostati che hanno una sola temperatura voluta.", "The 'Nduja weekly schedule works with thermostats that have a single target temperature."))}</section>`}`;
}

/* ---------- dipingere la griglia col dito o col mouse ---------- */
let PT = null;
function dipingi(el) {
  const d = +el.parentNode.dataset.g, s = +el.dataset.s, str = B.g[d];
  if (isNaN(d) || isNaN(s) || str[s] === B.br) return;
  B.g[d] = str.slice(0, s) + B.br + str.slice(s + 1); el.className = "l-" + B.br; PT.cambiato = true;
}
document.addEventListener("pointerdown", e => {
  const el = e.target.closest?.(".cr1g.ed .cr1bar i"); if (!el || !B || !puo() || e.button > 0) return;
  e.preventDefault(); const g = el.closest(".cr1g"); g.setAttribute("data-drag", "1");
  PT = { g, cambiato: false }; B.gs = +el.parentNode.dataset.g; dipingi(el);
});
document.addEventListener("pointermove", e => {
  if (!PT) return; const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".cr1bar i");
  if (el && PT.g.contains(el)) dipingi(el);
}, { passive: true });
for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { if (!PT) return; PT.g.removeAttribute("data-drag"); PT = null; render(true); });

/* ---------- comandi ---------- */
const rifai = () => render(true);
const conBozza = f => el => { if (!B) return; f(el); rifai(); };
/** salva una scelta del programma di un termostato e riallinea Home Assistant */
async function scelta(id, fn, msg) {
  await cambia(l => { l.crono = JSON.parse(J(l.crono || {})); const x = l.crono[id] = l.crono[id] || {}; fn(x); }, msg);
  await allinea(true);
  return applicaOra(id);
}
Object.assign(ACT, {
  crApri: el => apri(el.dataset.id, el.dataset.da === "og"),
  crIndietro: () => { const id = B?.id; if (id) apriOggetto("clima:" + id); },
  crGiorno: conBozza(el => { B.gs = +el.dataset.v; }),
  crPenn: conBozza(el => { B.br = el.dataset.v; B.lv = el.dataset.v; }),
  crLv: conBozza(el => { B.lv = el.dataset.v; }),
  crLiv: conBozza(el => { const k = el.dataset.v; B.liv[k] = tonda(B.id, B.liv[k] + passo(B.id) * +el.dataset.d); }),
  crOn: conBozza(() => { B.on = !B.on; }),
  crPres: conBozza(() => { B.pres = !B.pres; }),
  crFascia: conBozza(() => { const a = Math.min(B.da, B.a), b = Math.max(B.da, B.a); if (a === b) return toast(t("Scegli un orario di fine dopo l'inizio", "Pick an end time after the start"), true);
    const s = B.g[B.gs]; B.g[B.gs] = s.slice(0, a) + B.lv.repeat(b - a) + s.slice(b); }),
  crCopia: conBozza(el => { const src = B.g[B.gs], prima = J(B.g); el.dataset.v.split(",").map(Number).forEach(d => { B.g[d] = src; });
    if (J(B.g) !== prima) toast("📋 " + t(`Copiato ${GIORNI_L()[B.gs]}: ricordati di salvare`, `${GIORNI_L()[B.gs]} copied: remember to save`), false, [t("Annulla", "Undo"), () => { if (B) { B.g = JSON.parse(prima); rifai(); } }]); }),
  crModello: conBozza(el => { const m = MODELLI().find(x => x.k === el.dataset.v); if (!m) return; const prima = J(B.g), s = giorno(m.p); m.g.forEach(d => { B.g[d] = s; });
    toast(m.ic + " " + m.n + t(": ricordati di salvare", ": remember to save"), false, [t("Annulla", "Undo"), () => { if (B) { B.g = JSON.parse(prima); rifai(); } }]); }),
  crRipristina: conBozza(() => { Object.assign(B, JSON.parse(J(salvata(B.id)))); }),
  crSalva: async () => {
    if (!B || !puo()) return; const id = B.id, x = { on: B.on, liv: { ...B.liv }, g: [...B.g], pres: B.pres };
    const o = await scelta(id, c => { Object.assign(c, x); if (!x.on) { delete c.vac; delete c.fino; } }, null);
    toast(x.on ? "📅 " + t("Programma acceso", "Schedule on") + (o ? " · " + t("adesso ", "now ") + ICO[o.l] + " " + gr(id, tonda(id, o.v)) : "") : "📅 " + t("Programma salvato", "Schedule saved") + (cfg(id).on ? "" : " · " + t("spento", "off")));
  },
  crVacT: conBozza(el => { B.vac.t = tonda(B.id, B.vac.t + passo(B.id) * +el.dataset.d); }),
  crFinoT: conBozza(el => { B.fino.t = tonda(B.id, B.fino.t + passo(B.id) * +el.dataset.d); }),
  crVac: async () => {
    if (!B || !puo()) return; const da = new Date(B.vac.da), a = new Date(B.vac.a);
    if (isNaN(da) || isNaN(a)) return toast(t("Scegli le date della vacanza", "Pick the holiday dates"), true);
    if (a <= da) return toast(t("Il rientro deve essere dopo la partenza", "Back home must be after leaving"), true);
    if (a.getTime() <= Date.now()) return toast(t("Il rientro è già passato", "Back home is already past"), true);
    await scelta(B.id, c => { c.vac = { da: da.toISOString(), a: a.toISOString(), t: B.vac.t }; }, "🏖️ " + t("Vacanza impostata ", "Holiday set ") + finoA(a));
  },
  crVacVia: () => { if (B && puo()) scelta(B.id, c => { delete c.vac; }, "🏖️ " + t("Vacanza tolta: torna il programma", "Holiday removed: back to the schedule")); },
  crFino: async () => {
    if (!B || !puo()) return; const m = /^(\d\d):(\d\d)$/.exec(B.fino.ora || ""); if (!m) return toast(t("Scegli l'ora", "Pick the time"), true);
    const a = new Date(); a.setHours(+m[1], +m[2], 0, 0); if (a.getTime() <= Date.now() + 6e4) a.setDate(a.getDate() + 1);
    await scelta(B.id, c => { c.fino = { a: a.toISOString(), t: B.fino.t }; }, "⏱️ " + gr(B.id, B.fino.t) + " " + finoA(a));
  },
  crFinoVia: () => { if (B && puo()) scelta(B.id, c => { delete c.fino; }, "⏱️ " + t("Tolto: torna il programma", "Removed: back to the schedule")); },
  /* Netatmo e modalità: per tutti, come gli altri comandi del termostato */
  crNtProg: el => { const id = el.dataset.id, v = el.dataset.v; svc("netatmo", "set_schedule", { schedule_name: v }, { entity_id: id }).then(() => toast("📅 " + v)).catch(() => {}); },
  crPreset: el => { const id = el.dataset.id, v = el.dataset.v; svc("climate", "set_preset_mode", { preset_mode: v }, { entity_id: id }).then(() => toast(nomePreset(v)[1] + " " + nomePreset(v)[0])).catch(() => {}); },
  crNtTorna: el => svc("netatmo", "clear_temperature_setting", {}, { entity_id: el.dataset.id }).then(() => toast("↩ " + t("Torna al programma", "Back to the schedule"))).catch(() => {}),
  crNtT: el => { const id = el.dataset.id; FN[id] = tonda(id, (FN[id] ?? (+attr(id, "temperature") || DEF(id).c)) + passo(id) * +el.dataset.d); rifai(); },
  crNtPre: el => { const id = el.dataset.id, A = FA[id] || orePiu(3); if (new Date(A).getTime() <= Date.now()) return toast(t("Scegli un'ora che deve ancora venire", "Pick a time still to come"), true);
    svc("netatmo", "set_preset_mode_with_end_datetime", { preset_mode: el.dataset.v, end_datetime: perNetatmo(A) }, { entity_id: id })
      .then(() => toast(nomePreset(el.dataset.v)[1] + " " + nomePreset(el.dataset.v)[0] + " " + finoA(new Date(A)))).catch(() => {}); },
  crNtTemp: el => { const id = el.dataset.id, A = FA[id] || orePiu(3), v = FN[id] ?? tonda(id, +attr(id, "temperature") || DEF(id).c);
    if (new Date(A).getTime() <= Date.now()) return toast(t("Scegli un'ora che deve ancora venire", "Pick a time still to come"), true);
    svc("netatmo", "set_temperature_with_end_datetime", { target_temperature: v, end_datetime: perNetatmo(A) }, { entity_id: id }).then(() => toast("🌡️ " + gr(id, v) + " " + finoA(new Date(A)))).catch(() => {}); },
});
CHG.crDa = el => { if (B) { B.da = +el.value; if (B.a <= B.da) B.a = Math.min(N, B.da + 1); rifai(); } };
CHG.crA = el => { if (B) { B.a = +el.value; rifai(); } };
CHG.crVacDa = el => { if (B && el.value) B.vac.da = el.value; };
CHG.crVacA = el => { if (B && el.value) B.vac.a = el.value; };
CHG.crFinoOra = el => { if (B && el.value) B.fino.ora = el.value; };
CHG.crNtA = el => { if (el.value) FA[el.dataset.id] = el.value; };
