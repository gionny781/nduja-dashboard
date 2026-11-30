/* Raccolta differenziata: «Stasera esponi …» e i prossimi ritiri.
   Fonti trovate da sole: sensori con il tipo di rifiuto nello stato (oggi / domani) e calendari della raccolta.
   Dalla 0.8.2 (#5) valgono solo quelli con un nome da rifiuti E con ritiri veri (Plastica, Carta, Umido…): un calendario
   di promemoria non diventa mai la raccolta, e un evento qualunque non diventa mai «♻️» o «🗑️ Indifferenziato».
   Con ✏️ si sceglie: ✨ automatico, ✋ a mano (LAYOUT.waste = { sensors, calendars, when }) o 🚫 nessuna raccolta (LAYOUT.waste = { off: true }). */
import { S, REG, ACT, CHG, LAYOUT, UI, t, esc, nm, ok, ents, allEnts, card, saveLayout, toast, openSheet, closeSheet, isAdmin, render } from "./core.js";
import { RIFIUTI, PIATT_RIFIUTI, TIPI_RIFIUTO, eRifiuto, calRaccoltaAuto, calNomeRifiuti, eventi, nelGiorno, nomeGiorno, inizio } from "./agenda.js";

/** stati che vogliono dire «niente da ritirare» */
const NIENTE = /^(nessun|niente|none|no\b|nothing|keine|kein|aucun|geen|unknown|unavailable|-|—|$)/i;
/** «Sacco Carta e Vetro» → [carta, vetro]. libero: lo stato di un sensore della raccolta (scelto a mano o di un'integrazione
    dei rifiuti) si mostra anche se non è un tipo conosciuto; altrimenti, un testo che non parla di rifiuti non è un ritiro */
export function tipi(testo, libero = false) {
  const s = String(testo ?? "").trim();
  if (NIENTE.test(s)) return [];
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
/** «auto» | «mano» | «off» */
export const modoRaccolta = () => LAYOUT.waste?.off ? "off" : LAYOUT.waste ? "mano" : "auto";

/** fonti: { sensori: [{id, quando:"oggi"|"domani", libero}], calendari: [] } */
export function fonti() {
  const w = LAYOUT.waste || {};
  if (w.off) return { sensori: [], calendari: [] };
  const sens = Array.isArray(w.sensors) ? w.sensors.filter(id => S[id]) : allEnts("sensor", sensoreRifiuti);
  const cals = Array.isArray(w.calendars) ? w.calendars.filter(id => S[id]) : ents("calendar").filter(calRaccoltaAuto);
  return { sensori: sens.map(id => ({ id, quando: w.when?.[id] || (domani(id) ? "domani" : "oggi"), libero: Array.isArray(w.sensors) || piattRifiuti(id) })), calendari: cals };
}

/** cosa si ritira oggi e domani, e i prossimi giorni dal calendario (solo gli eventi che sono ritiri: gli altri restano nell'Agenda) */
export function ritiri() {
  const F = fonti(), out = { oggi: [], domani: [], prossimi: [] };
  for (const s of F.sensori) out[s.quando].push(...tipi(S[s.id].state, s.libero));
  const ev = (eventi(F.calendari, 8) || []).filter(e => tipi(e.summary).length);
  const oggi = new Date(), dom = new Date(Date.now() + 864e5);
  if (!F.sensori.some(s => s.quando === "oggi")) ev.filter(e => nelGiorno(e, oggi)).forEach(e => out.oggi.push(...tipi(e.summary)));
  if (!F.sensori.some(s => s.quando === "domani")) ev.filter(e => nelGiorno(e, dom)).forEach(e => out.domani.push(...tipi(e.summary)));
  const g = {};
  ev.filter(e => inizio(e) >= new Date(new Date().setHours(0, 0, 0, 0) + 2 * 864e5)).forEach(e => { const k = inizio(e).toDateString(); (g[k] = g[k] || { d: inizio(e), x: [] }).x.push(...tipi(e.summary)); });
  out.prossimi = Object.values(g).slice(0, 4);
  const uniq = L => [...new Map(L.map(x => [x.n, x])).values()];
  out.oggi = uniq(out.oggi); out.domani = uniq(out.domani);
  return out;
}
export const haRaccolta = () => { const F = fonti(); return F.sensori.length + F.calendari.length > 0; };
const nomiFonti = () => { const F = fonti(); return [...F.calendari, ...F.sensori.map(s => s.id)].map(id => "«" + nm(id) + "»").join(", "); };

export function raccoltaCard() {
  if (!haRaccolta() && !UI.edit) return "";
  const R = ritiri(), sera = new Date().getHours() >= 12;
  const riga = (titolo, L, forte) => `<div class="rfr1 ${forte ? "on" : ""}"><small>${titolo}</small><div>${L.length ? L.map(chip).join("") : `<span class="muted small">${t("niente", "nothing")}</span>`}</div></div>`;
  const ed = UI.edit && isAdmin() ? `<button class="btn sm" data-act="rfEdit">✏️</button>` : "";
  const titolo = "♻️ " + t("Raccolta differenziata", "Waste collection");
  if (!haRaccolta()) return card(titolo, `<div class="small muted">${modoRaccolta() === "off"
    ? t("Spenta: non uso nessun sensore o calendario come raccolta. Riaccendila con ✏️.", "Off: no sensor or calendar is used as waste collection. Turn it back on with ✏️.")
    : t("Non ho trovato sensori o calendari della raccolta. Sceglili con ✏️.", "No waste sensors or calendars found. Pick them with ✏️.")}</div>`, { right: ed });
  return card(titolo, `
    ${riga(sera ? "🌙 " + t("Stasera esponi", "Put out tonight") : "☀️ " + t("Oggi si ritira", "Collected today"), sera ? R.domani : R.oggi, true)}
    ${riga(sera ? t("Ritirato oggi", "Collected today") : t("Domani", "Tomorrow"), sera ? R.oggi : R.domani)}
    ${R.prossimi.length ? `<div class="rfn1">${R.prossimi.map(p => `<div><small>${esc(nomeGiorno(p.d))}</small>${p.x.map(chip).join("")}</div>`).join("")}</div>` : ""}
    ${UI.edit ? `<div class="small muted rf1fo">${modoRaccolta() === "mano" ? "✋ " : "✨ "}${t("Da", "From")} ${esc(nomiFonti())}</div>` : ""}`, { right: ed });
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
  bz = bz || { modo: modoRaccolta(), sensors: F.sensori.map(s => s.id), calendars: F.calendari, when: Object.fromEntries(F.sensori.map(s => [s.id, s.quando])) };
  const w = bz;
  let S1 = allEnts("sensor", id => testoSensore(id) && !/version|versione/i.test(id + nm(id)) && (piattRifiuti(id) || RIFIUTI.test(id + " " + nm(id))));
  if (!S1.length) S1 = allEnts("sensor", id => testoSensore(id) && !/version|versione/i.test(id + nm(id))).slice(0, 60);
  S1 = [...new Set([...w.sensors.filter(id => S[id]), ...S1])];
  /* calendari: prima quelli con un nome da rifiuti */
  const C1 = [...ents("calendar")].sort((a, b) => calNomeRifiuti(b) - calNomeRifiuti(a) || nm(a).localeCompare(nm(b)));
  const modi = [["auto", "✨ " + t("Automatico", "Automatic")], ["mano", "✋ " + t("Scelgo io", "I choose")], ["off", "🚫 " + t("Nessuna", "None")]];
  const trovati = () => { const A = { sensori: allEnts("sensor", sensoreRifiuti), cal: ents("calendar").filter(calRaccoltaAuto) };
    const L = [...A.cal, ...A.sensori];
    return L.length ? `<div class="stack">${L.map(id => `<div class="li"><span class="ic">${id.startsWith("calendar.") ? "📅" : "📈"}</span><div class="tx"><b>${esc(nm(id))}</b><span>${id.startsWith("calendar.") ? esc(anteprimaCal(id)) : esc(S[id].state)}</span></div></div>`).join("")}</div>`
      : `<div class="small muted">${t("Non ho trovato niente che sembri la raccolta: nessun ritiro viene mostrato.", "Nothing looks like waste collection: no pickups are shown.")}</div>`; };
  return `<div class="sh-head"><div><h3>♻️ ${t("Raccolta differenziata", "Waste collection")}</h3><div class="small muted">${t("Scegli da dove prendo i ritiri.", "Choose where pickups come from.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="seg" style="margin-bottom:8px">${modi.map(([v, n]) => `<button class="${w.modo === v ? "act" : ""}" data-act="rfModo" data-v="${v}">${n}</button>`).join("")}</div>
    <p class="small muted" style="margin:4px 0 10px">${w.modo === "auto"
      ? t("Uso solo i calendari e i sensori con un nome da rifiuti e con ritiri veri (Plastica, Carta, Umido…). I promemoria e gli altri eventi restano nell'Agenda col loro titolo.", "I only use calendars and sensors with a waste-like name and real pickups (Plastic, Paper, Organic…). Reminders and other events stay in the Agenda with their own title.")
      : w.modo === "off" ? t("Nessun sensore o calendario è la raccolta: la scheda e l'avviso «Stasera esponi» spariscono. Gli eventi restano nell'Agenda.", "No sensor or calendar is waste collection: the card and the «Put out tonight» alert go away. Events stay in the Agenda.")
      : t("Spunta tu le fonti. Anche qui, di un calendario conto solo gli eventi che sono ritiri: gli altri restano nell'Agenda.", "Tick the sources yourself. Here too, from a calendar I only count events that are pickups: the others stay in the Agenda.")}</p>
    ${w.modo === "auto" ? `<div class="fl1">${t("Trovati", "Found")}</div>${trovati()}` : ""}
    ${w.modo === "mano" ? `<div class="fl1">${t("Calendari", "Calendars")}</div>
    <div class="stack">${C1.map(id => `<label class="li rfc1"><input type="checkbox" data-chg="rfCal" data-id="${id}" ${w.calendars.includes(id) ? "checked" : ""}><div class="tx"><b>${esc(nm(id))}</b><span>${esc(anteprimaCal(id))}</span></div></label>`).join("") || `<div class="small muted">—</div>`}</div>
    <div class="fl1">${t("Sensori (lo stato dice cosa si ritira)", "Sensors (state says what is collected)")}</div>
    <div class="stack">${S1.map(id => `<label class="li rfc1"><input type="checkbox" data-chg="rfSens" data-id="${id}" ${w.sensors.includes(id) ? "checked" : ""}><div class="tx"><b>${esc(nm(id))}</b><span>${esc(S[id].state)}</span></div>
      <select data-chg="rfWhen" data-id="${id}"><option value="oggi" ${w.when[id] !== "domani" ? "selected" : ""}>${t("oggi", "today")}</option><option value="domani" ${w.when[id] === "domani" ? "selected" : ""}>${t("domani", "tomorrow")}</option></select></label>`).join("") || `<div class="small muted">—</div>`}</div>` : ""}
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn pri" data-act="rfSave">💾 ${t("Salva", "Save")}</button></div>`;
}
const tog = (L, id, on) => on ? [...new Set([...L, id])] : L.filter(x => x !== id);
CHG.rfSens = el => { bz.sensors = tog(bz.sensors, el.dataset.id, el.checked); };
CHG.rfCal = el => { bz.calendars = tog(bz.calendars, el.dataset.id, el.checked); };
CHG.rfWhen = el => { bz.when[el.dataset.id] = el.value; };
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
    : { sensors: F.sensori.map(s => s.id), calendars: F.calendari, when: Object.fromEntries(F.sensori.map(s => [s.id, s.quando])) };
  w.calendars = tog(w.calendars, id, si);
  return salva(w, false);
}
export const eCalRaccolta = id => fonti().calendari.includes(id);
Object.assign(ACT, {
  rfEdit: () => { bz = null; openSheet(config); },
  rfModo: el => {
    bz.modo = el.dataset.v;
    if (bz.modo === "mano" && !bz.sensors.length && !bz.calendars.length) { const F = fonti(); bz.sensors = F.sensori.map(s => s.id); bz.calendars = F.calendari; }
    render();
  },
  rfSave: () => salva(bz.modo === "auto" ? null : bz.modo === "off" ? { off: true } : { sensors: bz.sensors, calendars: bz.calendars, when: bz.when }),
  rfAuto: () => salva(null),
});
