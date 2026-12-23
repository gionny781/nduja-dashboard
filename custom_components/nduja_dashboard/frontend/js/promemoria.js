/* ⏰ Promemoria qualche ora prima (0.8.45, #47): agenda, faccende e scadenze.
   I messaggi li manda Home Assistant (promemoria.py), anche a plancia chiusa, sugli stessi telefoni degli avvisi (Home → Avvisi → 📱).
   Scelte della casa (solo amministratori), LAYOUT.promemoria = { agenda: minuti, cal: { calendar.x: minuti | 0 }, faccende: minuti,
   scadenze: minuti, ora: "HH:MM" }: senza valore quella parte è spenta. Per una faccenda la scelta sta nella faccenda («prima»).
   Le cose senza ora (eventi di tutto il giorno, faccende) valgono all'«ora» del loro giorno (09:00 se non si sceglie). */
import { ACT, CHG, LAYOUT, t, esc, nm, ents, isAdmin, openSheet, closeSheet, render, toast } from "./core.js";
import { cambia } from "./edit.js";
import { telefonoAttivo } from "./avvisi.js";

export const ANTICIPI = () => [[15, t("15 minuti prima", "15 minutes before")], [30, t("30 minuti prima", "30 minutes before")], [60, t("1 ora prima", "1 hour before")],
  [120, t("2 ore prima", "2 hours before")], [180, t("3 ore prima", "3 hours before")], [360, t("6 ore prima", "6 hours before")], [720, t("12 ore prima", "12 hours before")],
  [1440, t("1 giorno prima", "1 day before")], [2880, t("2 giorni prima", "2 days before")], [4320, t("3 giorni prima", "3 days before")], [10080, t("7 giorni prima", "7 days before")]];
const conf = () => LAYOUT.promemoria || {};
const valido = v => v != null && v !== "" && Number.isFinite(+v) && +v >= 0;
/** «2 ore prima», «mai», «spento» */
export function anticipoTesto(v) {
  if (!valido(v)) return t("spento", "off");
  if (+v === 0) return t("mai", "never");
  const x = ANTICIPI().find(a => a[0] === +v);
  return x ? x[1] : +v % 1440 === 0 ? t(`${+v / 1440} giorni prima`, `${+v / 1440} days before`) : +v % 60 === 0 ? t(`${+v / 60} ore prima`, `${+v / 60} hours before`) : t(`${+v} minuti prima`, `${+v} minutes before`);
}
/** il generale delle faccende (per «Come le altre» nella faccenda) */
export const anticipoFaccende = () => conf().faccende;
const opzioni = (v, vuoto, mai = false) => `<option value="" ${!valido(v) ? "selected" : ""}>${vuoto}</option>${mai ? `<option value="0" ${valido(v) && +v === 0 ? "selected" : ""}>${t("Mai", "Never")}</option>` : ""}
  ${ANTICIPI().map(([m, n]) => `<option value="${m}" ${valido(v) && +v === m ? "selected" : ""}>${esc(n)}</option>`).join("")}`;
/** la select per una faccenda: «Come le altre (2 ore prima)», «Mai» o un anticipo suo */
export function sceltaFaccenda(v, chg) {
  return `<label class="fld1"><span>⏰ ${t("Promemoria sul telefono", "Phone reminder")}</span><select data-chg="${chg}">${opzioni(v, t("Come le altre", "Like the others") + " · " + anticipoTesto(anticipoFaccende()), true)}</select></label>`;
}

/** la riga che apre le scelte (nelle pagine Calendario, Faccende e Scadenze): solo amministratori */
export function rigaPromemoria(tipo) {
  if (!isAdmin()) return "";
  const c = conf(), v = c[tipo], perCal = tipo === "agenda" && Object.values(c.cal || {}).some(x => valido(x) && +x > 0);
  const on = (valido(v) && +v > 0) || perCal;
  return `<button class="li pm1r" data-act="pmApri" data-k="${tipo}" style="width:100%;text-align:left;margin-top:10px"><span class="ic">⏰</span><div class="tx"><b>${t("Promemoria qualche ora prima", "Reminder a few hours before")}</b>
    <span>${on ? esc(valido(v) && +v > 0 ? anticipoTesto(v) : t("scelto per calendario", "set per calendar")) + (telefonoAttivo() ? "" : " · ⚠️ " + t("nessun telefono scelto", "no phone chosen")) : t("Spento: un messaggio sul telefono prima, anche a plancia chiusa.", "Off: a phone message beforehand, even with the dashboard closed.")}</span></div><span class="st">›</span></button>`;
}

let PB = null;
function scheda() {
  const c = PB, cal = ents("calendar"), tel = telefonoAttivo();
  const sel = (k, testo, sotto) => `<label class="fld1"><span>${testo}</span><select data-chg="pmV" data-k="${k}">${opzioni(c[k], t("Spento", "Off"))}</select></label>${sotto ? `<div class="small muted">${sotto}</div>` : ""}`;
  return `<div class="sh-head"><div><h3>⏰ ${t("Promemoria qualche ora prima", "Reminder a few hours before")}</h3><div class="small muted">${t("Vale per tutta la casa. Li manda Home Assistant, anche a plancia chiusa.", "For the whole home. Home Assistant sends them, even with the dashboard closed.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${tel ? `<p class="small muted" style="margin:0 0 6px">📱 ${t("Arrivano sugli stessi telefoni degli avvisi (Home → Avvisi → 📱).", "They reach the same phones as the alerts (Home → Alerts → 📱).")}</p>`
      : `<div class="gr1err">📱 ${t("Nessun telefono scelto per gli avvisi: sceglili in Home → Avvisi → 📱, poi i promemoria partono da soli.", "No phone chosen for the alerts: pick them in Home → Alerts → 📱, then reminders start by themselves.")} <button class="btn sm" data-act="avNotif">📱 ${t("Scegli", "Choose")}</button></div>`}
    <div class="fl1">📅 ${t("Agenda", "Agenda")}</div>
    ${cal.length ? sel("agenda", t("Eventi dei calendari", "Calendar events")) + (cal.length > 1 ? `<div class="pm1c">${cal.map(id => { const v = c.cal?.[id];
        return `<label class="fld1"><span>${esc(nm(id))}</span><select data-chg="pmCal" data-k="${esc(id)}">${opzioni(v, t("Come gli altri", "Like the others"), true)}</select></label>`; }).join("")}</div>
        <div class="small muted">${t("Per ogni calendario puoi scegliere un anticipo diverso, o «Mai» (per esempio per quello dei turni o della raccolta).", "For each calendar you can pick a different lead time, or «Never» (for example for the shifts or waste calendar).")}</div>` : "")
      : `<div class="small muted">${t("Nessun calendario in Home Assistant.", "No calendar in Home Assistant.")}</div>`}
    <div class="fl1">🧹 ${t("Faccende", "Chores")}</div>
    ${sel("faccende", t("Faccende da rifare", "Chores coming due"), t("Le faccende mai fatte non mandano promemoria. In ✏️ di una faccenda puoi scegliere un anticipo suo o «Mai».", "Chores never done don't send reminders. In a chore's ✏️ you can pick its own lead time or «Never»."))}
    <div class="fl1">⏰ ${t("Scadenze", "Deadlines")}</div>
    ${sel("scadenze", t("Scadenze con l'ora", "Deadlines with a time"), t("Solo quelle con l'ora: per quelle col solo giorno ci sono già i promemoria a giorni della pagina Scadenze (🔔).", "Only those with a time: for date-only ones there are already the day reminders of the Deadlines page (🔔)."))}
    <div class="fl1">🕘 ${t("Le cose senza ora", "Things without a time")}</div>
    <label class="fld1"><span>${t("Valgono alle", "They count at")}</span><input type="time" value="${esc(c.ora || "09:00")}" data-chg="pmOra"></label>
    <div class="small muted">${t("Eventi di tutto il giorno e faccende: «2 ore prima» = 2 ore prima di quest'ora, «1 giorno prima» = a quest'ora del giorno prima.", "All-day events and chores: «2 hours before» = 2 hours before this time, «1 day before» = at this time the day before.")}</div>
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn pri" data-act="pmSalva">💾 ${t("Salva", "Save")}</button></div>`;
}
const num = v => v === "" ? undefined : Math.max(0, Math.min(10080, Math.round(+v) || 0));
CHG.pmV = el => { PB[el.dataset.k] = num(el.value); if (PB[el.dataset.k] === 0) PB[el.dataset.k] = undefined; render(); };
CHG.pmCal = el => { const m = { ...(PB.cal || {}) }; const v = num(el.value); if (v === undefined) delete m[el.dataset.k]; else m[el.dataset.k] = v; PB.cal = Object.keys(m).length ? m : undefined; render(); };
CHG.pmOra = el => { PB.ora = /^\d{2}:\d{2}$/.test(el.value) && el.value !== "09:00" ? el.value : undefined; };
Object.assign(ACT, {
  pmApri: () => { PB = JSON.parse(JSON.stringify(conf())); openSheet(scheda); },
  pmSalva: async () => {
    const c = {}; for (const [k, v] of Object.entries(PB)) if (v !== undefined && v !== null) c[k] = v;
    await cambia(l => { if (Object.keys(c).length) l.promemoria = c; else delete l.promemoria; });
    closeSheet(); toast("⏰ " + t("Promemoria salvati", "Reminders saved"));
  },
});
