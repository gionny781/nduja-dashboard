/* ⚡ Distacco automatico dei carichi (pagina Energia, 0.8.3, #5): al posto di integrazioni come «Power Control».
   Quando la casa supera la soglia (per esempio il 110% della potenza impegnata) per il ritardo scelto, stacca una alla volta
   le prese dell'elenco, nell'ordine di priorità, finché si torna sotto; quando c'è margine per i minuti scelti le riattacca
   in ordine inverso, una alla volta, e solo quelle che ha staccato lui. Oppure, se scelto, non le riattacca e avvisa.
   Funziona anche a plancia chiusa: la plancia crea e tiene aggiornata l'automazione «'Nduja · distacco carichi» in Home Assistant
   (come il riassunto della casa: si riscrive da sola quando cambiano le scelte, la potenza impegnata o i nomi).
   Quali prese sono staccate e il registro delle ultime 20 volte stanno nei dati della casa (sezione «distacco», distacco.py),
   e il sensore sensor.nduja_distacco_carichi li mostra all'automazione.
   Scelte della casa (LAYOUT.distacco, solo amministratori):
     { on, carichi: [{ id, ciclo?: "salta" }] (in ordine di priorità), mai: [entity_id], soglia?: W, ritardo?: s, minuti?: min,
       margine?: W, minW?: W, manuale?: true (non riattaccare da solo), servizi: [notify], potenza?: [sensor], firma, lingua } */
import { S, REG, ACT, CHG, LAYOUT, UI, VISTE, HOOKS, t, IT, esc, nm, nmHA, ok, attr, unit, W, watts, fnum, ago, card, render, toast, openSheet, closeSheet,
  isAdmin, api, ws, cached, uncache, svc, idsDi, idsDispositivo, deviceClass, etichettaNduja, ESEMPIO } from "./core.js";
import { cambia, scegli } from "./edit.js";
import { casa } from "./casa.js";
import { TRASCINA } from "./trascina.js";

export const AUT = "nduja_distacco";
const C = () => LAYOUT.distacco || {};
/** le cose che servono dalla pagina Energia (la potenza impegnata e da dove si legge la potenza): le mette energia.js */
export const FONTE = { impegnata: () => 3, potenza: () => ({ ids: [], segno: 1 }), colori: () => ({ at: .8, ko: 1 }) };

/* ---------- numeri regolabili ---------- */
const DEF = { ritardo: 20, minuti: 5, margine: 300, minW: 10 };
const LIM = { soglia: [300, 100000], ritardo: [5, 600], minuti: [1, 240], margine: [0, 20000], minW: [0, 1000] };
const lim = (k, v) => Math.min(LIM[k][1], Math.max(LIM[k][0], Math.round(v)));
/** soglia predefinita: il 110% della potenza impegnata (3 kW → 3300 W), così cambia da sola se cambi la potenza impegnata */
export const sogliaAuto = () => Math.round(FONTE.impegnata() * 1100);
export function regole() {
  const c = C(), n = k => c[k] != null && c[k] !== "" && !isNaN(+c[k]) ? lim(k, +c[k]) : null;
  return { soglia: n("soglia") ?? sogliaAuto(), ritardo: n("ritardo") ?? DEF.ritardo, minuti: n("minuti") ?? DEF.minuti, margine: n("margine") ?? DEF.margine, minW: n("minW") ?? DEF.minW };
}

/* ---------- le prese ---------- */
const presa = id => /^switch\./.test(id);
/** cose che di solito non si staccano mai: le propongo come «mai da staccare» e non le suggerisco */
const DELICATE = /frigo|fridge|freezer|congel|refrigerat|caldaia|boiler.?gas|server|(^|[^a-z])nas([^a-z]|$)|router|modem|allarm|alarm|acquario|aquarium|pompa.?(di.?calore|sommers|pozzo)|sump|medic|ossigen|oxygen|telecamer|(^|[^a-z])nvr([^a-z]|$)|(^|[^a-z])ups([^a-z]|$)/i;
const SUGGERITI = /forno|oven|stufett|stufa.?elettr|termoconvett|convector|heater|scaldabagno|boiler|water.?heater|lavatric|washer|asciugatric|dryer|lavastovigl|dishwasher|bollitor|kettle|ferro|iron|condizion|clima|deumid|dehumid|wallbox|charger|ricarica|colonnin|piastra|induzion|friggitric|fryer|phon|asciugacapell/i;
const misura = x => x.startsWith("sensor.") && (deviceClass(x) === "power" || /^(k|m)?w$/i.test(unit(x)));
/** l'elettrodomestico su questa presa (pagina Elettrodomestici), se c'è: { nome, power, soglia, status } */
const app = id => { try { return VISTE.elettroPresa?.(id) || null; } catch { return null; } };
/** il misuratore della presa: quello dell'elettrodomestico, altrimenti un sensore di potenza dello stesso dispositivo */
function misuratore(id) {
  const a = app(id); if (a?.power && S[a.power]) return a.power;
  const wb = (() => { try { return VISTE.wallboxMisura?.(id) || null; } catch { return null; } })(); if (wb && S[wb]) return wb;   // la potenza della wallbox (wallbox.js, 0.8.11)
  const d = REG[id]?.device; if (!d) return null;
  return idsDispositivo(d).filter(misura).sort((x, y) => x.length - y.length)[0] || null;
}
const nomeDi = id => app(id)?.nome || (() => { try { return VISTE.wallboxNome?.(id) || null; } catch { return null; } })() || nm(id);
/** l'elenco in ordine di priorità, solo prese che esistono ancora */
export const carichi = () => (Array.isArray(C().carichi) ? C().carichi : []).filter(c => c && S[c.id] && presa(c.id));
const mai = () => (C().mai || []).filter(id => S[id]);
/** è a metà ciclo adesso? (per la plancia; l'automazione fa lo stesso controllo in Home Assistant) */
function inFunzione(id) { try { return !!VISTE.elettroInFunzione?.(id); } catch { return false; } }

/* ---------- la potenza ---------- */
function fonte() {
  const scelti = (C().potenza || []).filter(id => S[id]);
  if (scelti.length) return { ids: scelti, segno: 1, scelta: true };
  const f = FONTE.potenza(); return { ids: (f.ids || []).filter(id => S[id]), segno: f.segno || 1, scelta: false };
}
/** la potenza adesso (W) come la legge l'automazione: null se manca un sensore */
export function potenzaOra() {
  const f = fonte(); if (!f.ids.length) return null;
  const v = f.ids.map(W); if (v.some(x => x == null)) return null;
  return v.reduce((a, x) => a + x, 0) * f.segno;
}
/** il sensore della plancia con le prese staccate */
export const sensore = () => idsDi("sensor").find(id => REG[id]?.platform === "nduja_dashboard" && Array.isArray(attr(id, "staccati"))) || (S["sensor.nduja_distacco_carichi"] ? "sensor.nduja_distacco_carichi" : null);
const dati = () => { const c = casa("distacco"); return c?.stato === "ok" ? c.dati || {} : null; };
/** le prese staccate adesso, in ordine di stacco: [{ id, w, p, quando, ciclo }] */
export const staccati = () => (dati()?.staccati || []).filter(x => x && x.id);

/* ================= l'automazione ================= */
const J = v => JSON.stringify(v);
/** potenza di un sensore in W, in Jinja: l'unità (W, kW, MW) la so già (se cambia, cambia la firma e l'automazione si riscrive) */
const fattore = id => { const u = unit(id).toLowerCase(); return u === "kw" ? 1000 : u === "mw" ? 1e6 : 1; };
const wJ = id => fattore(id) === 1 ? `(states(${J(id)}) | float(0))` : `((states(${J(id)}) | float(0)) * ${fattore(id)})`;
const ATTIVO = "(?i)run|on$|wash|dry|rins|spin|cook|heat|bake|active|in.?corso|lavaggio|asciug|cottura|funzion", FERMO = "(?i)stop|off|idle|ready|none|pausa|pause|finish|end|complet|standby|ferm";
/** tutto quello che serve all'automazione, già risolto: si confronta con la firma per sapere se va riscritta */
export function progetto() {
  const R = regole(), f = fonte(), sens = sensore() || "sensor.nduja_distacco_carichi";
  const L = carichi().filter(c => !mai().includes(c.id)).map(c => {
    const a = app(c.id), m = misuratore(c.id);
    return { id: c.id, nome: nomeDi(c.id), m, run: a?.ciclo && (a.power || a.status) ? { p: a.power || null, s: a.soglia || 10, st: a.status || null } : null, salta: c.ciclo === "salta" && !!a?.ciclo };
  });
  return { R, f, sens, L, servizi: (C().servizi || []).slice().sort(), manuale: !!C().manuale, it: IT };
}
export function automazione(P = progetto()) {
  const { R, f, sens, L, servizi, manuale } = P;
  /* la potenza della casa (W) e «tutti i sensori rispondono» */
  const PW = `{% set pw = ${f.segno < 0 ? "-" : ""}(${f.ids.map(wJ).join(" + ")}) %}`;
  const OK = `(${J(f.ids)} | select('has_value') | list | count == ${f.ids.length})`;
  const run = c => !c.run ? "false" : "(" + [c.run.p ? `(has_value(${J(c.run.p)}) and ${wJ(c.run.p)} > ${+c.run.s})` : "", c.run.st ? `(states(${J(c.run.st)}) is search(${J(ATTIVO)}) and not states(${J(c.run.st)}) is search(${J(FERMO)}))` : ""].filter(Boolean).join(" or ") + ")";
  /* le prese che si possono staccare adesso, in ordine di priorità: accese, che consumano davvero (se hanno il misuratore),
     e non a metà ciclo se per quella presa hai scelto «saltala» */
  const CAND = `{% set nsc = namespace(c=[]) %}` + L.map(c => {
    let k = `is_state(${J(c.id)}, 'on')`;
    if (c.m) k += ` and (not has_value(${J(c.m)}) or ${wJ(c.m)} > ${R.minW})`;
    if (c.salta) k += ` and not ${run(c)}`;
    return `{% if ${k} %}{% set nsc.c = nsc.c + [${J(c.id)}] %}{% endif %}`;
  }).join("");
  const NOMI = J(Object.fromEntries(L.map(c => [c.id, c.nome])));
  const MIS = `{% set nsm = namespace(w=none) %}` + L.filter(c => c.m).map(c => `{% if presa == ${J(c.id)} and has_value(${J(c.m)}) %}{% set nsm.w = ${wJ(c.m)} | round(0) %}{% endif %}`).join("") + `{{ nsm.w }}`;
  const RUN = `{% set nsr = namespace(r=false) %}` + L.filter(c => c.run).map(c => `{% if presa == ${J(c.id)} and ${run(c)} %}{% set nsr.r = true %}{% endif %}`).join("") + `{{ nsr.r }}`;
  const kW = v => IT ? `{{ '%.1f' | format(${v} / 1000) | replace('.', ',') }}` : `{{ '%.1f' | format(${v} / 1000) }}`;
  const nome = `{{ ${NOMI}.get(presa, state_attr(presa, 'friendly_name') or presa) }}`;
  const avvisa = msg => servizi.map(s => ({ action: "notify." + s, data: { title: "🌶️ 'Nduja", message: msg }, continue_on_error: true }));
  /* c'è margine: ci sono prese staccate, tutti i sensori rispondono, la casa più il consumo dell'ultima presa più il margine sta sotto la soglia,
     e da almeno 50 s non ho staccato né riattaccato niente (così i minuti di margine ripartono da capo dopo ogni presa) */
  const NSET = `{% set n = state_attr(${J(sens)}, 'staccati') or [] %}`;
  const MARGX = `n | count > 0 and ${OK} and pw + (state_attr(${J(sens)}, 'ultimo_w') | float(0)) + ${R.margine} <= ${R.soglia}`
    + ` and states[${J(sens)}] is not none and (as_timestamp(now()) - as_timestamp(states[${J(sens)}].last_changed, 0)) > 50${manuale ? ` and not state_attr(${J(sens)}, 'ultimo_avvisato')` : ""}`;
  const MARG = `${NSET}{{ ${MARGX} }}`;
  /* stacca una presa alla volta finché si scende sotto la soglia (al massimo tutte quelle dell'elenco) */
  const STACCA = [{ repeat: {
    while: [{ condition: "template", value_template: `${PW}${CAND}{{ pw > ${R.soglia} and nsc.c | count > 0 and repeat.index <= ${L.length} }}` }],
    sequence: [
      { variables: { presa: `${CAND}{{ nsc.c[0] if nsc.c | count > 0 else '' }}`, p0: `${PW}{{ pw | round(0) }}` } },
      { variables: { carico: MIS, ciclo: RUN } },
      /* prima lo segno (così, se l'automazione riparte a metà, la presa resta tra quelle da riattaccare), poi la stacco */
      { action: "nduja_dashboard.distacco", data: { azione: "stacca", entity_id: "{{ presa }}", potenza: "{{ p0 }}", carico: "{{ carico }}", ciclo: "{{ ciclo }}", sensori: f.ids, segno: f.segno, dopo: R.ritardo } },
      { action: "homeassistant.turn_off", target: { entity_id: "{{ presa }}" } },
      ...avvisa(t(`⚡ Ho staccato ${nome}: eri a ${kW("p0")} kW`, `⚡ I switched off ${nome}: you were at ${kW("p0")} kW`) + `{% if ciclo %}${t(" (era a metà ciclo: si è fermato)", " (it was mid-cycle: it stopped)")}{% endif %}`),
      /* aspetto che la potenza si aggiorni prima di decidere se staccarne un'altra */
      { delay: { seconds: R.ritardo } },
    ] } }];
  /* riattacca l'ultima staccata (o, se scelto, avvisa soltanto) */
  const RIATTACCA = [
    { variables: { presa: `{{ state_attr(${J(sens)}, 'ultimo') or '' }}`, p0: `${PW}{{ pw | round(0) }}` } },
    { condition: "template", value_template: "{{ presa != '' }}" },
    ...(manuale ? [
      { action: "nduja_dashboard.distacco", data: { azione: "margine", entity_id: "{{ presa }}" } },
      ...avvisa(t(`🔌 C'è di nuovo margine (${kW("p0")} kW): puoi riaccendere ${nome}`, `🔌 There's headroom again (${kW("p0")} kW): you can switch ${nome} back on`)),
    ] : [
      { action: "nduja_dashboard.distacco", data: { azione: "riattacca", entity_id: "{{ presa }}", potenza: "{{ p0 }}" } },
      { action: "homeassistant.turn_on", target: { entity_id: "{{ presa }}" } },
      ...avvisa(t(`🔌 Ho riattaccato ${nome}: c'è di nuovo margine`, `🔌 I switched ${nome} back on: there's headroom again`)),
    ]),
  ];
  return {
    id: AUT, alias: "'Nduja · " + t("distacco carichi", "load shedding"),
    description: t("Creata da 'Nduja Dashboard (Energia → ⚡ Distacco carichi): sopra la soglia stacca le prese scelte una alla volta, nell'ordine di priorità, e le riattacca quando c'è margine. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Energy → ⚡ Load shedding): above the threshold it switches off the chosen plugs one at a time, in priority order, and switches them back on when there's headroom. Change it from the dashboard."),
    triggers: [
      { trigger: "template", value_template: `${PW}{{ pw > ${R.soglia} }}`, for: { seconds: R.ritardo }, id: "sopra" },
      { trigger: "template", value_template: PW + MARG, for: { minutes: R.minuti }, id: "margine" },
      /* all'avvio di Home Assistant e quando l'automazione viene riscritta i controlli qui sopra non scattano se sono già veri: guardo io */
      { trigger: "homeassistant", event: "start", id: "avvio" },
      { trigger: "event", event_type: "automation_reloaded", id: "avvio" },
    ],
    conditions: [],
    actions: [{ choose: [
      { conditions: [{ condition: "trigger", id: "sopra" }], sequence: STACCA },
      { conditions: [{ condition: "trigger", id: "margine" }], sequence: RIATTACCA },
      { conditions: [{ condition: "trigger", id: "avvio" }], sequence: [
        { delay: { seconds: R.ritardo } },
        { if: [{ condition: "template", value_template: `${PW}{{ pw > ${R.soglia} }}` }], then: STACCA,
          else: [{ if: [{ condition: "template", value_template: PW + MARG }], then: [
            { wait_template: `${PW}${NSET}{{ not (${MARGX}) }}`, timeout: { minutes: R.minuti } },
            { if: [{ condition: "template", value_template: "{{ not wait.completed }}" }], then: RIATTACCA },
          ] }] },
      ] },
    ] }],
    /* restart: se la casa torna sopra mentre aspetto, ricomincio subito dal controllo (le prese staccate restano segnate) */
    mode: "restart",
  };
}
/** impronta dell'automazione, per sapere se va riscritta */
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.alias, cfg.triggers, cfg.actions, cfg.mode])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
/** perché non si può accendere (o null): manca la potenza, mancano le prese, Home Assistant da riavviare */
export function manca() {
  if (!fonte().ids.length) return "potenza";
  if (!carichi().filter(c => !mai().includes(c.id)).length) return "prese";
  const sv = cached("services", 3600e3, () => ws({ type: "get_services" }));
  if (sv && !sv.nduja_dashboard?.distacco) return "riavvia";
  return null;
}
const autId = () => idsDi("automation").find(e => attr(e, "id") === AUT) || null;
const vuole = () => C().on === true && !manca();
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie l'automazione quando cambiano le scelte, la potenza impegnata o i nomi (solo amministratori) */
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;
  if (!isAdmin() || scrivendo || ESEMPIO) return;
  try { await allinea0(forza); } finally { if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  if (!forza && Date.now() - provato < 30e3) return;
  provato = Date.now();
  const c = C(), esiste = !!autId() || !!c.firma;
  if (!vuole()) {
    if (!esiste || (c.on === true && manca() === "riavvia")) return;
    scrivendo = true;
    try {
      await api("DELETE", "/api/config/automation/config/" + AUT).catch(() => {});
      if (c.firma) await cambia(l => { l.distacco = { ...(l.distacco || {}) }; delete l.distacco.firma; delete l.distacco.lingua; });
      /* spento: le prese restano come sono, ma non le seguo più come «staccate» */
      if (staccati().length) await svc("nduja_dashboard", "distacco", { azione: "dimentica" }).catch(() => {});
    } finally { scrivendo = false; }
    return;
  }
  if (!forza && c.lingua && c.lingua !== (IT ? "it" : "en")) return;   // l'ha salvata un amministratore in un'altra lingua
  if (!sensore()) return;   // Home Assistant non ancora riavviato: il sensore delle prese staccate non c'è
  const cfg = automazione(), f = firma(cfg);
  if (!forza && f === c.firma && autId()) return;
  scrivendo = true;
  try {
    await api("POST", "/api/config/automation/config/" + AUT, cfg);
    if (!autId()) etichettaNduja(autId);
    await cambia(l => { l.distacco = { ...(l.distacco || {}), firma: f, lingua: IT ? "it" : "en" }; });
  } catch (e) { console.warn("nduja distacco automazione", e); if (forza) toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
  finally { scrivendo = false; }
}
/* ogni tanto (al massimo ogni 30 s) controllo che l'automazione sia allineata: i nomi o la potenza impegnata possono cambiare altrove */
HOOKS.push(() => { if (isAdmin() && (C().on || C().firma)) allinea(); });
/** cambia una scelta e poi riallinea l'automazione */
const scelta = (fn, msg) => cambia(l => { l.distacco = JSON.parse(JSON.stringify(l.distacco || {})); fn(l.distacco); }, msg).then(() => allinea(true));

/* ================= avvisi della plancia ================= */
const kwTx = p => p == null ? "" : fnum(p / 1000, 1) + " kW";
VISTE.distaccoAvvisi = () => C().on !== true ? [] : staccati().map(x => ({ k: "ds:" + x.id + x.quando, ic: "⚡", cls: "alert", go: "energia",
  b: esc(t(`Ho staccato ${nomeDi(x.id)}`, `I switched off ${nomeDi(x.id)}`)),
  s: [x.p != null ? t("eri a ", "you were at ") + kwTx(x.p) : "", x.quando ? ago(x.quando) : "", x.ciclo ? t("era a metà ciclo", "it was mid-cycle") : "",
    C().manuale ? t("riaccendila tu quando c'è margine", "switch it back on when there's headroom") : t("la riattacco quando c'è margine", "I'll switch it back on when there's headroom")].filter(Boolean).join(" · ") }));

/* ================= la sezione nella pagina Energia ================= */
const sw = (on, act, lab) => `<button class="sw ${on ? "on" : ""}" data-act="${act}" role="switch" aria-checked="${on}" aria-label="${esc(lab)}"><i></i></button>`;
const REG_TX = () => ({ stacca: ["⚡", t("staccata", "switched off")], riattacca: ["🔌", t("riattaccata", "switched back on")], mano: ["✋", t("riaccesa a mano", "switched on by hand")] });
function rigaReg(r) {
  const [ic, tx] = REG_TX()[r.a] || ["•", r.a];
  return `<div class="ds1r"><span class="ic">${ic}</span><span class="tx"><b>${esc(nomeDi(r.id))}</b> ${tx}${r.p != null && r.a === "stacca" ? ` · ${t("eri a", "you were at")} ${kwTx(r.p)}` : ""}${r.w ? ` · ${watts(r.w)}` : ""}${r.ciclo ? ` · ${t("a metà ciclo", "mid-cycle")}` : ""}</span><time>${r.q ? esc(ago(r.q)) : ""}</time></div>`;
}
/** la lancetta orizzontale verso la soglia: arancione e rossa con le percentuali di ⚙️ Contatore e bolletta (0.8.8) */
function barra(p, R) {
  const SC = FONTE.colori(), q = p == null ? 0 : Math.max(0, p) / R.soglia, liv = q > SC.ko ? "ko" : q >= SC.at ? "at" : "";
  return `<div class="ds1b ${liv}"><div class="ds1bt"><b>${p == null ? "—" : watts(p)}</b><span>${p == null ? t("in attesa della potenza", "waiting for the power reading") : Math.round(q * 100) + "% " + t("della soglia", "of the threshold")} · ${t("soglia", "threshold")} ${watts(R.soglia)}</span></div>
    <i><u style="width:${Math.min(100, q * 100).toFixed(1)}%"></u></i></div>`;
}
const MOTIVI = () => ({ potenza: t("Serve un sensore di potenza (W) della casa o della rete: sceglilo in ⚙️ Regole.", "A power sensor (W) for the house or the grid is needed: pick it in ⚙️ Rules."),
  prese: t("Aggiungi almeno una presa da staccare.", "Add at least one plug to switch off."),
  riavvia: t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja: poi il distacco parte da solo.", "Restart Home Assistant to finish the 'Nduja update: then load shedding starts by itself.") });
export function distaccoCard() {
  const c = C(), on = c.on === true, adm = isAdmin();
  if (!adm && !on) return "";
  if (adm && on) allinea();
  const R = regole(), p = potenzaOra(), L = carichi(), ST = staccati(), st = new Set(ST.map(x => x.id)), m = manca(), reg = dati()?.registro || [];
  const stato = !on ? t("Spento: la plancia non stacca niente.", "Off: the dashboard doesn't switch anything off.")
    : m ? "⚠️ " + MOTIVI()[m]
    : autId() ? t(`Attivo, anche a plancia chiusa: sopra ${watts(R.soglia)} per ${R.ritardo} s stacco una presa alla volta.`, `On, even with the dashboard closed: above ${watts(R.soglia)} for ${R.ritardo} s I switch off one plug at a time.`)
    : adm ? t("Preparo l'automazione in Home Assistant…", "Setting up the automation in Home Assistant…")
    : t("Acceso: l'automazione in Home Assistant la crea un amministratore aprendo questa pagina.", "On: an administrator creates the automation in Home Assistant by opening this page.");
  const riga = (x, i) => {
    const w = x.m ? W(x.m) : null, a = app(x.id)?.ciclo ? app(x.id) : null, fz = !!a && inFunzione(x.id), giu = st.has(x.id);
    return `<div class="ds1i ${giu ? "giu" : ""}" data-tri="${esc(x.id)}">
      ${adm ? `<span class="ds1h" aria-hidden="true">⋮⋮</span>` : ""}<span class="ds1n">${i + 1}</span>
      <div class="tx"><b>${esc(nomeDi(x.id))}</b><span>${giu ? "⚡ " + t("staccata dal distacco", "switched off by load shedding") : S[x.id].state === "on" ? t("accesa", "on") : S[x.id].state === "off" ? t("spenta", "off") : t("non raggiungibile", "unavailable")}${w != null ? " · " + watts(w) : ""}${fz ? " · 🧺 " + t("a metà ciclo", "mid-cycle") : ""}</span>
        ${a && adm ? `<button class="ds1c ${x.ciclo === "salta" ? "on" : ""}" data-act="dsCiclo" data-id="${esc(x.id)}">${x.ciclo === "salta" ? "⏭️ " + t("A metà ciclo la salto", "Mid-cycle: skip it") : "⚠️ " + t("A metà ciclo la stacco e ti avviso", "Mid-cycle: switch off and tell you")}</button>` : ""}</div>
      ${giu ? `<button class="btn sm" data-act="dsRiattacca" data-id="${esc(x.id)}">🔌 ${t("Riaccendi", "Switch on")}</button>` : ""}
      ${adm ? `<span class="ds1m"><button class="btn sm" data-act="dsSu" data-id="${esc(x.id)}" ${i ? "" : "disabled"} aria-label="${t("Più importante da staccare", "Switch off earlier")}">▲</button><button class="btn sm" data-act="dsGiu" data-id="${esc(x.id)}" ${i < L.length - 1 ? "" : "disabled"} aria-label="${t("Meno importante da staccare", "Switch off later")}">▼</button><button class="x3" data-act="dsTogli" data-id="${esc(x.id)}" aria-label="${t("Togli", "Remove")}">✕</button></span>` : ""}</div>`; };
  const altri = ST.filter(x => !L.some(c => c.id === x.id));   // staccate e poi tolte dall'elenco: si possono comunque riaccendere
  return card("⚡ " + t("Distacco carichi", "Load shedding"), `
    <div class="ds1s">${adm ? sw(on, "dsOn", t("Distacco carichi", "Load shedding")) : ""}<div class="small ${m && on ? "" : "muted"}">${stato}</div></div>
    ${on || adm ? barra(p, R) : ""}
    <p class="small muted ds1p">${t(`Le prese in alto si staccano per prime. Riattacco in ordine inverso quando la casa resta sotto ${watts(Math.max(0, R.soglia - R.margine))} (meno il consumo della presa) per ${R.minuti} min${c.manuale ? ", ma solo se lo fai tu: ti avviso" : ""}.`,
      `Plugs at the top are switched off first. I switch them back on in reverse order when the house stays below ${watts(Math.max(0, R.soglia - R.margine))} (minus the plug's own use) for ${R.minuti} min${c.manuale ? ", but only if you do it: I'll tell you" : ""}.`)}</p>
    <div class="ds1l" ${adm ? `data-tr="distacco"` : ""}>${L.map(c => ({ ...c, m: misuratore(c.id) })).map(riga).join("") || `<div class="small muted">${t("Nessuna presa nell'elenco.", "No plugs in the list.")}</div>`}
      ${adm && !L.length && suggeriti().length ? `<div class="ds1sg"><span class="small muted">✨ ${t("Suggerite", "Suggested")}:</span>${suggeriti().slice(0, 6).map(id => `<button class="btn sm" data-act="dsSug" data-id="${esc(id)}">＋ ${esc(nomeDi(id))}</button>`).join("")}</div>` : ""}
      ${adm ? `<button class="add1" data-act="dsAdd" data-trfine><span>＋</span>${t("Aggiungi una presa da staccare", "Add a plug to switch off")}</button>` : ""}</div>
    ${altri.map(x => `<div class="li"><span class="ic">⚡</span><div class="tx"><b>${esc(nomeDi(x.id))}</b><span>${t("staccata dal distacco", "switched off by load shedding")}</span></div><button class="btn sm" data-act="dsRiattacca" data-id="${esc(x.id)}">🔌 ${t("Riaccendi", "Switch on")}</button></div>`).join("")}
    ${mai().length ? `<div class="small muted ds1x">🛡️ ${t("Mai da staccare", "Never switch off")}: ${mai().map(id => esc(nomeDi(id))).join(", ")}</div>` : ""}
    ${reg.length ? `<div class="fl1">📜 ${t("Ultime volte", "Recent")}</div><div class="ds1g">${reg.slice(0, 3).map(rigaReg).join("")}</div>${reg.length > 3 ? `<button class="btn sm" data-act="dsReg">📜 ${t("Registro", "Log")} (${reg.length})</button>` : ""}` : ""}`,
    { cls: "span3 ds1", right: adm ? `<button class="btn sm" data-act="dsCfg">⚙️ ${t("Regole", "Rules")}</button>` : "" });
}
TRASCINA.distacco = { attivo: () => isAdmin(), maniglia: ".ds1h", nome: id => nomeDi(id),
  salva: ({ ids }) => scelta(d => { const L = carichi(), per = new Map(L.map(c => [c.id, c])); d.carichi = [...ids.filter(id => per.has(id)).map(id => per.get(id)), ...L.filter(c => !ids.includes(c.id))]; }) };

/* ---------- ⚙️ regole (amministratori) ---------- */
function servizi() { const s = cached("services", 3600e3, () => ws({ type: "get_services" })) || {}; return Object.keys(s.notify || {}).filter(k => !["send_message", "persistent_notification", "notify"].includes(k)).sort(); }
function schedaRegole() {
  const c = C(), R = regole(), f = fonte(), sv = servizi(), sc = new Set(c.servizi || []);
  const num = (k, lab, u, ph) => `<label class="fld1"><span>${lab}</span><input type="number" inputmode="numeric" min="${LIM[k][0]}" max="${LIM[k][1]}" value="${c[k] ?? ""}" placeholder="${ph}" data-chg="dsNum" data-k="${k}"></label>`;
  const aiuto = s => `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${s}</p>`;
  const ck = (on, act, k, n, s = "") => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}"><span class="bx"></span><span class="tx"><b>${n}</b>${s ? `<small>${s}</small>` : ""}</span></button>`;
  return `<div class="sh-head"><div><h3>⚙️ ${t("Regole del distacco", "Load shedding rules")}</h3><div class="small muted">${t("Valgono per tutta la casa. L'automazione in Home Assistant si aggiorna da sola.", "They apply to the whole home. The automation in Home Assistant updates by itself.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">⚡ ${t("Quando staccare", "When to switch off")}</div>
    <div class="apn1">${num("soglia", t("Soglia (W)", "Threshold (W)"), "W", sogliaAuto())}${num("ritardo", t("Sopra per almeno (secondi)", "Above for at least (seconds)"), "s", DEF.ritardo)}</div>
    ${aiuto(t(`Vuoto = il 110% della potenza impegnata (${fnum(FONTE.impegnata(), FONTE.impegnata() % 1 ? 1 : 0)} kW → ${watts(sogliaAuto())}), che si cambia in ⚙️ Contatore e bolletta. Il contatore tollera un po' di sforamento per poco tempo: il ritardo evita di staccare per un picco di pochi secondi.`,
      `Empty = 110% of your contracted power (${fnum(FONTE.impegnata(), FONTE.impegnata() % 1 ? 1 : 0)} kW → ${watts(sogliaAuto())}), set in ⚙️ Meter and bill. The meter tolerates a short overrun: the delay avoids switching off for a spike of a few seconds.`))}
    ${aiuto(t(`🎨 La pillola della potenza in alto diventa arancione dal ${Math.round(FONTE.colori().at * 100)}% di questa soglia e rossa con ⚠️ oltre il ${Math.round(FONTE.colori().ko * 100)}%, prima che io stacchi qualcosa. Le percentuali si cambiano in ⚙️ Contatore e bolletta.`,
      `🎨 The power pill at the top turns orange from ${Math.round(FONTE.colori().at * 100)}% of this threshold and red with ⚠️ above ${Math.round(FONTE.colori().ko * 100)}%, before I switch anything off. The percentages are set in ⚙️ Meter and bill.`))}
    <div class="apn1">${num("minW", t("Salta le prese sotto (W)", "Skip plugs below (W)"), "W", DEF.minW)}</div>
    ${aiuto(t("Una presa con misuratore che consuma meno di così (in stand-by) non aiuta: la salto e passo alla successiva.", "A metered plug using less than this (standby) doesn't help: I skip it and move to the next one."))}
    <div class="fl1">🔌 ${t("Quando riattaccare", "When to switch back on")}</div>
    <div class="seg">${[["", "🔌 " + t("Riattacca da solo", "Switch back on by itself")], ["1", "🔔 " + t("Non riattaccare, avvisami", "Don't, just tell me")]].map(([v, n]) => `<button class="${(c.manuale ? "1" : "") === v ? "act" : ""}" data-act="dsManuale" data-v="${v}">${n}</button>`).join("")}</div>
    <div class="apn1">${num("minuti", t("Con margine per (minuti)", "With headroom for (minutes)"), "min", DEF.minuti)}${num("margine", t("Margine in più (W)", "Extra headroom (W)"), "W", DEF.margine)}</div>
    ${aiuto(t(`C'è margine quando la potenza di adesso, più quello che consumava la presa, più il margine in più, resta sotto la soglia. Riattacco una presa alla volta, l'ultima staccata per prima, e solo quelle staccate da me.`,
      `There's headroom when the current power, plus what the plug was using, plus the extra headroom, stays below the threshold. I switch one plug back on at a time, the last one switched off first, and only those I switched off.`))}
    <div class="fl1">🛡️ ${t("Mai da staccare", "Never switch off")}</div>
    <div class="stack">${mai().map(id => `<div class="li"><span class="ic">🛡️</span><div class="tx"><b>${esc(nomeDi(id))}</b><span>${esc(id)}</span></div><button class="x3" data-act="dsMaiVia" data-id="${esc(id)}" aria-label="${t("Togli", "Remove")}">✕</button></div>`).join("")}
      <button class="add1" data-act="dsMaiAdd"><span>＋</span>${t("Aggiungi (frigo, congelatore, caldaia, server…)", "Add (fridge, freezer, boiler, server…)")}</button></div>
    ${aiuto(t("Queste prese non si possono mettere nell'elenco: il distacco non le tocca mai.", "These plugs can't be put in the list: load shedding never touches them."))}
    <div class="fl1">📈 ${t("Potenza da controllare", "Power to watch")}</div>
    <button class="li" data-act="dsPot"><span class="ic">📈</span><div class="tx"><b>${f.ids.length ? esc(f.ids.map(nm).join(" + ")) : t("Nessun sensore di potenza", "No power sensor")}</b><span>${f.scelta ? t("scelto da te", "chosen by you") : t("automatico: rete o consumo della casa della pagina Energia", "automatic: grid or house use from the Energy page")}${potenzaOra() != null ? " · " + watts(potenzaOra()) : ""}</span></div><span class="st">›</span></button>
    ${f.scelta ? `<button class="btn sm" data-act="dsPotAuto" style="margin-top:6px">✨ ${t("Automatico", "Automatic")}</button>` : ""}
    ${aiuto(t("Serve un sensore in W che segua il contatore: positivo quando prelevi dalla rete. Con il fotovoltaico conta il prelievo, non il consumo della casa.", "It needs a sensor in W that follows the meter: positive when importing from the grid. With solar, what counts is the import, not the house use."))}
    <div class="fl1">📱 ${t("Avvisi sul telefono", "Phone alerts")}</div>
    <div class="cks1">${sv.map(k => ck(sc.has(k), "dsServ", k, esc(k.replace(/^mobile_app_/, "📱 ").replace(/_/g, " ")))).join("") || `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>
    ${aiuto(t("Gli avvisi compaiono sempre anche nella Home della plancia, finché la presa resta staccata.", "Alerts always show on the dashboard Home too, while the plug stays off."))}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn" data-act="dsDef">↺ ${t("Valori di partenza", "Defaults")}</button></div>`;
}
function schedaRegistro() {
  const reg = dati()?.registro || [];
  return `<div class="sh-head"><div><h3>📜 ${t("Registro del distacco", "Load shedding log")}</h3><div class="small muted">${t("Le ultime 20 volte, la più recente in alto.", "The last 20 times, newest first.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="ds1g">${reg.map(rigaReg).join("") || `<div class="empty">${t("Ancora niente.", "Nothing yet.")}</div>`}</div>`;
}
const sposta = (id, d) => scelta(x => { const L = carichi(), i = L.findIndex(c => c.id === id), j = i + d; if (i < 0 || j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; x.carichi = L; });
const riapri = () => { if (!UI.sheet) openSheet(schedaRegole); };
CHG.dsNum = el => { const k = el.dataset.k, v = parseFloat(String(el.value).replace(",", "."));
  scelta(d => { if (el.value === "" || isNaN(v)) delete d[k]; else d[k] = lim(k, v); }, "💾 " + t("Salvato", "Saved")).then(riapri); };
Object.assign(ACT, {
  dsOn: () => { const on = C().on !== true, giu = staccati().map(x => x.id).filter(id => S[id]?.state === "off");
    scelta(d => { d.on = on; }, on ? "⚡ " + t("Distacco carichi acceso", "Load shedding on") : t("Distacco carichi spento", "Load shedding off"))
      .then(() => {
        if (on && manca()) toast("⚠️ " + MOTIVI()[manca()], true);
        /* spento con delle prese ancora staccate: non le riaccendo da solo, ma lo propongo */
        if (!on && giu.length) toast(t(`Distacco spento: ${giu.length === 1 ? "una presa è" : giu.length + " prese sono"} ancora staccate`, `Load shedding off: ${giu.length === 1 ? "one plug is" : giu.length + " plugs are"} still off`), false,
          ["🔌 " + t("Riaccendile", "Switch on"), () => svc("homeassistant", "turn_on", {}, { entity_id: giu })]);
      }); },
  dsCfg: () => { uncache("services"); openSheet(schedaRegole); },
  dsReg: () => openSheet(schedaRegistro),
  dsAdd: () => scegli({ titolo: "⚡ " + t("Presa da staccare", "Plug to switch off"),
    sotto: t("Prese e interruttori che comandano qualcosa che consuma tanto: forno, stufetta, scaldabagno, lavatrice… Si aggiunge in fondo: poi spostala più su se va staccata prima.", "Plugs and switches powering something that uses a lot: oven, heater, water heater, washer… It's added at the bottom: then move it up if it should go first."),
    auto: false, attuale: null,
    filtro: id => presa(id) && !REG[id]?.hidden && REG[id]?.cat == null && !carichi().some(c => c.id === id) && !mai().includes(id) && !(LAYOUT.lightSwitches || []).includes(id),
    onPick: id => { if (!id || id === "none") return;
      if (DELICATE.test(id + " " + nomeDi(id)) && !confirm(t(`«${nomeDi(id)}» sembra una cosa da non spegnere mai (frigo, caldaia, server…). La aggiungo lo stesso?`, `«${nomeDi(id)}» looks like something that should never be switched off (fridge, boiler, server…). Add it anyway?`))) return;
      scelta(d => { d.carichi = [...carichi(), { id }]; }, "＋ " + nomeDi(id)); } }),
  dsSug: el => { const id = el.dataset.id; scelta(d => { d.carichi = [...carichi(), { id }]; }, "＋ " + nomeDi(id)); },
  dsTogli: el => { const id = el.dataset.id; scelta(d => { d.carichi = carichi().filter(c => c.id !== id); }, "✕ " + nomeDi(id)); },
  dsSu: el => sposta(el.dataset.id, -1),
  dsGiu: el => sposta(el.dataset.id, 1),
  dsCiclo: el => { const id = el.dataset.id; scelta(d => { d.carichi = carichi().map(c => c.id !== id ? c : c.ciclo === "salta" ? { id: c.id } : { ...c, ciclo: "salta" }); }); },
  dsRiattacca: el => svc("homeassistant", "turn_on", {}, { entity_id: el.dataset.id }).then(() => toast("🔌 " + nomeDi(el.dataset.id))),
  dsManuale: el => scelta(d => { if (el.dataset.v) d.manuale = true; else delete d.manuale; }).then(riapri),
  dsServ: el => { const k = el.dataset.k; scelta(d => { const s = new Set(d.servizi || []); s.has(k) ? s.delete(k) : s.add(k); d.servizi = [...s].sort(); if (!d.servizi.length) delete d.servizi; }).then(riapri); },
  dsDef: () => scelta(d => { for (const k of ["soglia", "ritardo", "minuti", "margine", "minW"]) delete d[k]; delete d.manuale; }, "↺ " + t("Valori di partenza", "Defaults")).then(riapri),
  dsMaiAdd: () => scegli({ titolo: "🛡️ " + t("Mai da staccare", "Never switch off"), sotto: t("Frigo, congelatore, caldaia, server, acquario…", "Fridge, freezer, boiler, server, aquarium…"), auto: false, attuale: null,
    filtro: id => presa(id) && !mai().includes(id),
    onPick: id => id && id !== "none" && scelta(d => { d.mai = [...mai(), id]; d.carichi = carichi().filter(c => c.id !== id); }, "🛡️ " + nomeDi(id)).then(riapri) }),
  dsMaiVia: el => { const id = el.dataset.id; scelta(d => { d.mai = mai().filter(x => x !== id); if (!d.mai.length) delete d.mai; }).then(riapri); },
  dsPot: () => scegli({ titolo: "📈 " + t("Potenza da controllare", "Power to watch"), sotto: t("Un sensore in W: la rete (positivo quando prelevi) o il consumo della casa.", "A sensor in W: the grid (positive when importing) or the house use."), auto: false, attuale: (C().potenza || [])[0] || null,
    filtro: id => misura(id), onPick: id => id && id !== "none" && scelta(d => { d.potenza = [id]; }, "📈 " + nm(id)).then(riapri) }),
  dsPotAuto: () => scelta(d => { delete d.potenza; }).then(riapri),
});
/** suggerite per l'elenco vuoto: cose che consumano tanto e non sono delicate */
const NON_PRESA = /internet|wi-?fi|child|bambin|lock|blocco|(^|[^a-z])led([^a-z]|$)|update|firmware|eco.?mode|notif|sound|suono|display/i;
const suggeriti = () => { const wb = (() => { try { return VISTE.wallboxPrese?.() || []; } catch { return []; } })();   // le wallbox (0.8.11) per prime: sono il carico più grosso di casa
  return [...wb.filter(id => S[id] && !REG[id]?.hidden && !mai().includes(id)), ...idsDi("switch").filter(id => !wb.includes(id) && !REG[id]?.hidden && REG[id]?.cat == null && SUGGERITI.test(id + " " + nomeDi(id)) && !NON_PRESA.test(id + " " + nmHA(id)) && !DELICATE.test(id + " " + nomeDi(id)) && !mai().includes(id) && !(LAYOUT.lightSwitches || []).includes(id))]; };
