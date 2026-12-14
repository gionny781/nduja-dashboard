/* Raccolta differenziata: «Stasera esponi …» e i prossimi ritiri.
   Fonti trovate da sole: sensori con il tipo di rifiuto nello stato (oggi / domani) e calendari della raccolta.
   Dalla 0.8.2 (#5) valgono solo quelli con un nome da rifiuti E con ritiri veri (Plastica, Carta, Umido…): un calendario
   di promemoria non diventa mai la raccolta, e un evento qualunque non diventa mai «♻️» o «🗑️ Indifferenziato».
   Con ✏️ si sceglie: ✨ automatico, ✋ a mano (LAYOUT.waste = { sensors, calendars, when, pacchetto }) o 🚫 nessuna raccolta (LAYOUT.waste = { off: true }).
   Dalla 0.8.7 vale anche un «pacchetto» con un testo per giorno (input_text.rifiuto_lunedi … _domenica, anche coi nomi inglesi):
   dice cosa passa oggi, domani e nei prossimi giorni. La procedura «♻️ Imposta la raccolta» (raccoltacrea.js) crea il calendario dalla plancia. */
import { S, REG, ACT, CHG, LAYOUT, UI, t, esc, nm, ok, ents, allEnts, idsDi, memoGen, memoVer, card, saveLayout, toast, openSheet, closeSheet, isAdmin, render } from "./core.js";
import { RIFIUTI, PIATT_RIFIUTI, TIPI_RIFIUTO, eRifiuto, tipoProprio, calRaccoltaAuto, calNomeRifiuti, eventi, nelGiorno, nomeGiorno, inizio } from "./agenda.js";

/** stati che vogliono dire «niente da ritirare» */
const NIENTE = /^(nessun|niente|none|no\b|nothing|keine|kein|aucun|geen|unknown|unavailable|-|—|$)/i;
/** «Sacco Carta e Vetro» → [carta, vetro]. libero: lo stato di un sensore della raccolta (scelto a mano o di un'integrazione
    dei rifiuti) si mostra anche se non è un tipo conosciuto; altrimenti, un testo che non parla di rifiuti non è un ritiro */
export function tipi(testo, libero = false) {
  const s = String(testo ?? "").trim();
  if (NIENTE.test(s)) return [];
  const P = tipoProprio(s); if (P) return [{ c: P.c, e: P.e, n: P.n }];
  const T = TIPI_RIFIUTO.filter(([re]) => re.test(s));
  if (T.length) return T.map(([, c, e, n]) => ({ c, e, n: n() }));
  return libero || eRifiuto(s) ? [{ c: "#8a8f98", e: "♻️", n: s }] : [];
}
export const chip = x => `<span class="rf1" style="--c:${x.c}">${x.e} ${esc(x.n)}</span>`;

const piattRifiuti = id => PIATT_RIFIUTI.includes(REG[id]?.platform);
const testoSensore = id => ok(id) && isNaN(+S[id].state) && !/^\d{4}-\d\d-\d\d/.test(S[id].state);
const NON_RACCOLTA = /version|versione|aggiornament|notific|orario|promemoria|reminder/i;
/** sensore della raccolta trovato da solo: di un'integrazione dei rifiuti, oppure col nome da rifiuti e lo stato che è un ritiro (o «niente») */
const sensoreRifiuti = id => !NON_RACCOLTA.test(id + " " + nm(id)) && testoSensore(id)
  && (piattRifiuti(id) || RIFIUTI.test(id + " " + nm(id)) && (tipi(S[id].state).length > 0 || NIENTE.test(String(S[id].state).trim())));
const domani = id => /domani|tomorrow|morgen/i.test(id + " " + nm(id)) || /_2$/.test(id) && ents("sensor").includes(id.replace(/_2$/, ""));
/* ---------- pacchetto con un testo per giorno (0.8.7) ---------- */
/** giorni della settimana negli id, da lunedì (0) a domenica (6) */
const GIORNI_ID = [["lunedi", "monday", "mon"], ["martedi", "tuesday", "tue"], ["mercoledi", "wednesday", "wed"], ["giovedi", "thursday", "thu"], ["venerdi", "friday", "fri"], ["sabato", "saturday", "sat"], ["domenica", "sunday", "sun"]];
const RE_GIORNO = new RegExp("^(input_text|input_select|sensor)\\.(.*?)_?(" + GIORNI_ID.flat().join("|") + ")$");
/** il pacchetto trovato da solo: { ids: [id del lunedì, …, della domenica] (null se manca un giorno), pre: «input_text.rifiuto» } oppure null.
    Serve un nome da rifiuti e almeno 5 giorni su 7 (un pacchetto con un giorno mancante va bene, sette entità a caso no) */
export const pacchetto = memoGen(() => {
  const G = {};
  for (const d of ["input_text", "input_select", "sensor"]) for (const id of idsDi(d)) {
    const m = id.match(RE_GIORNO); if (!m) continue;
    const pre = m[1] + "." + m[2], g = GIORNI_ID.findIndex(L => L.includes(m[3]));
    if (!RIFIUTI.test(m[2] + " " + nm(id)) && !/rifiuto|bidone|sacco|\bbin\b/i.test(m[2])) continue;
    (G[pre] = G[pre] || Array(7).fill(null))[g] = id;
  }
  const best = Object.entries(G).map(([pre, ids]) => ({ pre, ids, n: ids.filter(Boolean).length })).filter(x => x.n >= 5)
    .sort((a, b) => b.n - a.n || (a.pre.startsWith("input_text.") ? -1 : 1))[0];
  return best ? { ids: best.ids, pre: best.pre } : null;
});
/** cosa dice il pacchetto per il giorno d */
export const dalPacchetto = (P, d) => { const id = P?.ids[(d.getDay() + 6) % 7]; return id && S[id] ? tipi(S[id].state, true) : []; };

/** i sensori della raccolta trovati da soli: scorrere tutti i sensori costa (3000 entità), lo rifaccio solo quando cambiano gli stati o le scelte */
const sensoriAuto = memoVer(() => allEnts("sensor", sensoreRifiuti));

/** «auto» | «mano» | «off» */
export const modoRaccolta = () => LAYOUT.waste?.off ? "off" : LAYOUT.waste ? "mano" : "auto";

/** fonti: { sensori: [{id, quando:"oggi"|"domani", libero}], calendari: [], pacchetto: null | { ids, nome } } */
export function fonti() {
  const w = LAYOUT.waste || {};
  if (w.off) return { sensori: [], calendari: [], pacchetto: null };
  const sens = Array.isArray(w.sensors) ? w.sensors.filter(id => S[id]) : sensoriAuto();
  const cals = Array.isArray(w.calendars) ? w.calendars.filter(id => S[id]) : ents("calendar").filter(calRaccoltaAuto);
  return { sensori: sens.map(id => ({ id, quando: w.when?.[id] || (domani(id) ? "domani" : "oggi"), libero: Array.isArray(w.sensors) || piattRifiuti(id) })), calendari: cals,
    pacchetto: !LAYOUT.waste || w.pacchetto ? pacchetto() : null };
}

/** cosa si ritira oggi e domani, e i prossimi giorni dal calendario (solo gli eventi che sono ritiri: gli altri restano nell'Agenda) */
export function ritiri() {
  const F = fonti(), out = { oggi: [], domani: [], prossimi: [] };
  for (const s of F.sensori) out[s.quando].push(...tipi(S[s.id].state, s.libero));
  const ev = (eventi(F.calendari, 8) || []).filter(e => tipi(e.summary).length);
  const oggi = new Date(), dom = new Date(Date.now() + 864e5);
  if (!F.sensori.some(s => s.quando === "oggi")) ev.filter(e => nelGiorno(e, oggi)).forEach(e => out.oggi.push(...tipi(e.summary)));
  if (!F.sensori.some(s => s.quando === "domani")) ev.filter(e => nelGiorno(e, dom)).forEach(e => out.domani.push(...tipi(e.summary)));
  /* pacchetto con un testo per giorno: oggi e domani (se un sensore non lo dice già) */
  if (F.pacchetto) {
    if (!F.sensori.some(s => s.quando === "oggi")) out.oggi.push(...dalPacchetto(F.pacchetto, oggi));
    if (!F.sensori.some(s => s.quando === "domani")) out.domani.push(...dalPacchetto(F.pacchetto, dom));
  }
  const g = {};
  ev.filter(e => inizio(e) >= new Date(new Date().setHours(0, 0, 0, 0) + 2 * 864e5)).forEach(e => { const k = inizio(e).toDateString(); (g[k] = g[k] || { d: inizio(e), x: [] }).x.push(...tipi(e.summary)); });
  /* i prossimi giorni dal pacchetto, quando non c'è un calendario che li dica */
  if (F.pacchetto && !F.calendari.length) for (let i = 2; i < 7; i++) { const d = new Date(new Date().setHours(12, 0, 0, 0) + i * 864e5), x = dalPacchetto(F.pacchetto, d); if (x.length) g[d.toDateString()] = { d, x }; }
  out.prossimi = Object.values(g).slice(0, 4);
  const uniq = L => [...new Map(L.map(x => [x.n, x])).values()];
  out.oggi = uniq(out.oggi); out.domani = uniq(out.domani);
  return out;
}
export const haRaccolta = () => { const F = fonti(); return F.sensori.length + F.calendari.length > 0 || !!F.pacchetto; };
const nomePacchetto = P => t("Testi dei giorni", "Day texts") + " · " + P.pre + "_" + t("lunedì … _domenica", "monday … _sunday");
const nomiFonti = () => { const F = fonti(); return [...[...F.calendari, ...F.sensori.map(s => s.id)].map(id => "«" + nm(id) + "»"), ...(F.pacchetto ? [nomePacchetto(F.pacchetto)] : [])].join(", "); };
/** il calendario creato dalla procedura (raccoltacrea.js) è una fonte: i giorni della scheda si toccano per le eccezioni */
const gestita = () => { const c = LAYOUT.raccolta?.cal; return !!c && !!S[c] && fonti().calendari.includes(c); };
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
/** l'amministratore ha solo calendari della raccolta senza eventi nei prossimi 14 giorni (e non fatti dalla plancia): lo invito a riempirli */
const vuoti = () => { if (!isAdmin() || LAYOUT.raccolta?.cal) return false; const F = fonti();
  return !F.sensori.length && !F.pacchetto && F.calendari.length > 0 && F.calendari.every(c => eventi([c], 14)?.length === 0); };
/** pulsante «♻️ Imposta la raccolta» (solo amministratori) */
export const bottoneImposta = (cls = "") => isAdmin() ? `<button class="btn sm ${cls}" data-act="rfImposta">♻️ ${LAYOUT.raccolta?.cal && S[LAYOUT.raccolta.cal] ? t("Settimana della raccolta", "Collection week") : t("Imposta la raccolta", "Set up collection")}</button>` : "";

export function raccoltaCard() {
  /* vuota: la vede l'amministratore (per impostarla), a meno che l'abbia spenta; gli altri non la vedono */
  if (!haRaccolta() && !UI.edit && !(isAdmin() && modoRaccolta() !== "off")) return "";
  const R = ritiri(), sera = new Date().getHours() >= 12, G = gestita(), oggi = new Date(), dom = new Date(Date.now() + 864e5);
  /* con il calendario della plancia ogni giorno si tocca: si sposta o si toglie solo quella data (feste, ritiro spostato) */
  const tocca = d => G ? ` data-act="rfGiorno" data-d="${iso(d)}" role="button" tabindex="0" title="${t("Sposta o togli questo ritiro", "Move or remove this pickup")}"` : "";
  const riga = (titolo, L, forte, d) => `<div class="rfr1 ${forte ? "on" : ""} ${G && L.length ? "rfx1" : ""}"${L.length ? tocca(d) : ""}><small>${titolo}</small><div>${L.length ? L.map(chip).join("") : `<span class="muted small">${t("niente", "nothing")}</span>`}</div></div>`;
  const ed = UI.edit && isAdmin() ? `<button class="btn sm" data-act="rfEdit">✏️</button>` : "";
  const titolo = "♻️ " + t("Raccolta differenziata", "Waste collection");
  if (!haRaccolta()) return card(titolo, modoRaccolta() === "off"
    ? `<div class="small muted">${t("Spenta: non uso nessun sensore o calendario come raccolta. Riaccendila con ✏️.", "Off: no sensor or calendar is used as waste collection. Turn it back on with ✏️.")}</div>`
    : `<div class="rfv1"><span class="rfv1i" aria-hidden="true">♻️</span><div class="tx"><b>${t("Che giorno passa la plastica?", "Which day is plastic collected?")}</b>
      <span>${t("Dimmi cosa passa ogni giorno della settimana: ti ricordo la sera prima cosa esporre. Bastano pochi tocchi, niente YAML.", "Tell me what's collected each day of the week: I'll remind you the evening before. Just a few taps, no YAML.")}</span></div></div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">${bottoneImposta("pri")}${isAdmin() ? `<button class="btn sm" data-act="rfEdit">📅 ${t("Ho già un calendario o un sensore", "I already have a calendar or sensor")}</button>` : ""}</div>`, { right: ed });
  return card(titolo, `
    ${riga(sera ? "🌙 " + t("Stasera esponi", "Put out tonight") : "☀️ " + t("Oggi si ritira", "Collected today"), sera ? R.domani : R.oggi, true, sera ? dom : oggi)}
    ${riga(sera ? t("Ritirato oggi", "Collected today") : t("Domani", "Tomorrow"), sera ? R.oggi : R.domani, false, sera ? oggi : dom)}
    ${R.prossimi.length ? `<div class="rfn1">${R.prossimi.map(p => `<div class="${G ? "rfx1" : ""}"${tocca(p.d)}><small>${esc(nomeGiorno(p.d))}</small>${p.x.map(chip).join("")}</div>`).join("")}</div>` : ""}
    ${vuoti() ? `<div class="rfv1 rfv1s" style="margin:8px 0 0"><span class="rfv1i" aria-hidden="true">🗓️</span><div class="tx"><b>${t("Il calendario della raccolta è vuoto", "The collection calendar is empty")}</b>
      <span>${t("Dimmi cosa passa ogni giorno: lo riempio io, con le ripetizioni.", "Tell me what's collected each day: I'll fill it, with the repeats.")}</span></div>${bottoneImposta("pri")}</div>` : ""}
    ${UI.edit ? `<div class="small muted rf1fo">${modoRaccolta() === "mano" ? "✋ " : "✨ "}${t("Da", "From")} ${esc(nomiFonti())}</div>` : ""}`, { right: ed, vuota: !R.oggi.length && !R.domani.length && !R.prossimi.length && !vuoti() });
}

/* ---------- ✏️ scelta delle fonti: ✨ automatico, ✋ a mano, 🚫 nessuna ---------- */
let bz = null;
/** i prossimi eventi di un calendario, per capire a colpo d'occhio se è la raccolta o no */
function anteprimaCal(id) {
  const E = eventi([id], 14);
  if (E === undefined) return t("carico gli eventi…", "loading events…");
  if (!E.length) return t("nessun evento nei prossimi 14 giorni", "no events in the next 14 days");
  const r = E.filter(e => eRifiuto(e.summary)).length;
  const tag = r === E.length ? "♻️ " + t("solo ritiri", "pickups only") : r ? "♻️ " + t(`${r} ritiri su ${E.length} eventi`, `${r} pickups out of ${E.length} events`) : "📅 " + t("eventi normali, nessun ritiro", "regular events, no pickups");
  return tag + " · " + E.slice(0, 3).map(e => e.summary || "—").join(", ");
}
function config() {
  const F = fonti();
  bz = bz || { modo: modoRaccolta(), sensors: F.sensori.map(s => s.id), calendars: F.calendari, when: Object.fromEntries(F.sensori.map(s => [s.id, s.quando])), pacchetto: !!F.pacchetto };
  const w = bz;
  let S1 = allEnts("sensor", id => testoSensore(id) && !/version|versione/i.test(id + nm(id)) && (piattRifiuti(id) || RIFIUTI.test(id + " " + nm(id))));
  if (!S1.length) S1 = allEnts("sensor", id => testoSensore(id) && !/version|versione/i.test(id + nm(id))).slice(0, 60);
  S1 = [...new Set([...w.sensors.filter(id => S[id]), ...S1])];
  /* calendari: prima quelli con un nome da rifiuti */
  const C1 = [...ents("calendar")].sort((a, b) => calNomeRifiuti(b) - calNomeRifiuti(a) || nm(a).localeCompare(nm(b)));
  const modi = [["auto", "✨ " + t("Automatico", "Automatic")], ["mano", "✋ " + t("Scelgo io", "I choose")], ["off", "🚫 " + t("Nessuna", "None")]];
  const trovati = () => { const A = { sensori: sensoriAuto(), cal: ents("calendar").filter(calRaccoltaAuto) };
    const L = [...A.cal, ...A.sensori], P = pacchetto();
    return L.length || P ? `<div class="stack">${L.map(id => `<div class="li"><span class="ic">${id.startsWith("calendar.") ? "📅" : "📈"}</span><div class="tx"><b>${esc(nm(id))}</b><span>${id.startsWith("calendar.") ? esc(anteprimaCal(id)) : esc(S[id].state)}</span></div></div>`).join("")}
      ${P ? `<div class="li"><span class="ic">🗓️</span><div class="tx"><b>${esc(nomePacchetto(P))}</b><span>${esc(testiPacchetto(P))}</span></div></div>` : ""}</div>`
      : `<div class="small muted">${t("Non ho trovato niente che sembri la raccolta: nessun ritiro viene mostrato.", "Nothing looks like waste collection: no pickups are shown.")}</div>`; };
  const P = pacchetto();
  return `<div class="sh-head"><div><h3>♻️ ${t("Raccolta differenziata", "Waste collection")}</h3><div class="small muted">${t("Scegli da dove prendo i ritiri.", "Choose where pickups come from.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${isAdmin() ? `<div class="rfv1 rfv1s"><span class="rfv1i" aria-hidden="true">🗓️</span><div class="tx"><b>${LAYOUT.raccolta?.cal && S[LAYOUT.raccolta.cal] ? t("La settimana della raccolta", "The collection week") : t("Non hai ancora la raccolta? Creala da qui", "No collection yet? Create it here")}</b>
      <span>${t("Tocchi cosa passa ogni giorno: creo io il calendario in Home Assistant, con le ripetizioni.", "Tap what's collected each day: I create the calendar in Home Assistant, with the repeats.")}</span></div>${bottoneImposta("pri")}</div>` : ""}
    <div class="seg" style="margin-bottom:8px">${modi.map(([v, n]) => `<button class="${w.modo === v ? "act" : ""}" data-act="rfModo" data-v="${v}">${n}</button>`).join("")}</div>
    <p class="small muted" style="margin:4px 0 10px">${w.modo === "auto"
      ? t("Uso solo i calendari e i sensori con un nome da rifiuti e con ritiri veri (Plastica, Carta, Umido…). I promemoria e gli altri eventi restano nell'Agenda col loro titolo.", "I only use calendars and sensors with a waste-like name and real pickups (Plastic, Paper, Organic…). Reminders and other events stay in the Agenda with their own title.")
      : w.modo === "off" ? t("Nessun sensore o calendario è la raccolta: la scheda e l'avviso «Stasera esponi» spariscono. Gli eventi restano nell'Agenda.", "No sensor or calendar is waste collection: the card and the «Put out tonight» alert go away. Events stay in the Agenda.")
      : t("Spunta tu le fonti. Anche qui, di un calendario conto solo gli eventi che sono ritiri: gli altri restano nell'Agenda.", "Tick the sources yourself. Here too, from a calendar I only count events that are pickups: the others stay in the Agenda.")}</p>
    ${w.modo === "auto" ? `<div class="fl1">${t("Trovati", "Found")}</div>${trovati()}` : ""}
    ${w.modo === "mano" ? `<div class="fl1">${t("Calendari", "Calendars")}</div>
    <div class="stack">${C1.map(id => `<label class="li rfc1"><input type="checkbox" data-chg="rfCal" data-id="${id}" ${w.calendars.includes(id) ? "checked" : ""}><div class="tx"><b>${esc(nm(id))}</b><span>${esc(anteprimaCal(id))}</span></div></label>`).join("") || `<div class="small muted">—</div>`}</div>
    ${P ? `<div class="fl1">${t("Testi dei giorni", "Day texts")}</div>
    <label class="li rfc1"><input type="checkbox" data-chg="rfPac" ${bz.pacchetto ? "checked" : ""}><div class="tx"><b>${esc(nomePacchetto(P))}</b><span>${esc(testiPacchetto(P))}</span></div></label>` : ""}
    <div class="fl1">${t("Sensori (lo stato dice cosa si ritira)", "Sensors (state says what is collected)")}</div>
    <div class="stack">${S1.map(id => `<label class="li rfc1"><input type="checkbox" data-chg="rfSens" data-id="${id}" ${w.sensors.includes(id) ? "checked" : ""}><div class="tx"><b>${esc(nm(id))}</b><span>${esc(S[id].state)}</span></div>
      <select data-chg="rfWhen" data-id="${id}"><option value="oggi" ${w.when[id] !== "domani" ? "selected" : ""}>${t("oggi", "today")}</option><option value="domani" ${w.when[id] === "domani" ? "selected" : ""}>${t("domani", "tomorrow")}</option></select></label>`).join("") || `<div class="small muted">—</div>`}</div>` : ""}
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn pri" data-act="rfSave">💾 ${t("Salva", "Save")}</button></div>`;
}
const tog = (L, id, on) => on ? [...new Set([...L, id])] : L.filter(x => x !== id);
CHG.rfSens = el => { bz.sensors = tog(bz.sensors, el.dataset.id, el.checked); };
CHG.rfCal = el => { bz.calendars = tog(bz.calendars, el.dataset.id, el.checked); };
CHG.rfWhen = el => { bz.when[el.dataset.id] = el.value; };
CHG.rfPac = el => { bz.pacchetto = el.checked; };
/** «lun Umido · mar Plastica …» */
export const testiPacchetto = P => P.ids.map((id, g) => id && S[id] ? new Date(2024, 0, 1 + g).toLocaleDateString(t("it-IT", "en-GB"), { weekday: "short" }) + " " + (tipi(S[id].state, true).map(x => x.n).join(", ") || "—") : null).filter(Boolean).join(" · ");
/** salva la scelta: w = null (automatico), { off: true } o le fonti scelte */
async function salva(w, chiudi = true) {
  const l = JSON.parse(JSON.stringify(LAYOUT)), prima = LAYOUT.waste;
  if (w) l.waste = w; else delete l.waste;
  try {
    await saveLayout(l); if (chiudi) closeSheet();
    toast("♻️ " + (w?.off ? t("Raccolta spenta", "Waste collection off") : t("Salvato", "Saved")), false, [t("Annulla", "Undo"), () => {
      const m = JSON.parse(JSON.stringify(LAYOUT)); if (prima) m.waste = prima; else delete m.waste;
      saveLayout(m).then(() => toast("↶ " + t("Come prima", "Back as it was"))).catch(() => {}); }]);
  } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
}
/** dall'Agenda (✏️ Calendari): questo calendario è la raccolta sì o no. Passa alle fonti scelte a mano, partendo da quelle di adesso */
export function calRaccolta(id, si) {
  const F = fonti(), w = LAYOUT.waste?.off ? { sensors: [], calendars: [], when: {} }
    : { sensors: F.sensori.map(s => s.id), calendars: F.calendari, when: Object.fromEntries(F.sensori.map(s => [s.id, s.quando])), ...(F.pacchetto ? { pacchetto: true } : {}) };
  w.calendars = tog(w.calendars, id, si);
  return salva(w, false);
}
export const eCalRaccolta = id => fonti().calendari.includes(id);
Object.assign(ACT, {
  rfEdit: () => { bz = null; openSheet(config); },
  rfModo: el => {
    bz.modo = el.dataset.v;
    if (bz.modo === "mano" && !bz.sensors.length && !bz.calendars.length && !bz.pacchetto) { const F = fonti(); bz.sensors = F.sensori.map(s => s.id); bz.calendars = F.calendari; bz.pacchetto = !!F.pacchetto; }
    render();
  },
  rfSave: () => salva(bz.modo === "auto" ? null : bz.modo === "off" ? { off: true } : { sensors: bz.sensors, calendars: bz.calendars, when: bz.when, ...(bz.pacchetto && pacchetto() ? { pacchetto: true } : {}) }),
  rfAuto: () => salva(null),
});
