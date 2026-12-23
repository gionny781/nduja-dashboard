/* Calendario: gli eventi di oggi e dei prossimi giorni dai calendari di Home Assistant, con «＋ Evento». */
import { S, ACT, CHG, LAYOUT, UI, t, LOC, esc, nm, ents, card, empty, page, svc, toast, openSheet, closeSheet, saveLayout, uncache, isAdmin, render, sGet, sSet, linkIntegrazione, manca, linkBtn } from "../core.js";
import { calendari, colore, COLORI, puoScrivere, eventi, nelGiorno, ora, nomeGiorno, allDay, inizio, calNomeRifiuti, perAgenda } from "../agenda.js";
import { calRaccolta, eCalRaccolta } from "../raccolta.js";
import { pulsante } from "../integrazioni.js";
import { rigaPromemoria } from "../promemoria.js";

/* giorni mostrati: scelta di questo dispositivo (oggi, settimana, mese) */
const V = { giorni: [1, 7, 30].includes(+sGet("calGiorni")) ? +sGet("calGiorni") : 7 };
/** agenda della Home: quanti giorni (2 = oggi e domani) e quanti eventi al massimo; scelte di tutta la casa (✏️ Calendari) */
const agendaCfg = () => ({ giorni: [2, 3, 7].includes(+LAYOUT.agenda?.giorni) ? +LAYOUT.agenda.giorni : 2, max: [3, 5, 8, 12].includes(+LAYOUT.agenda?.max) ? +LAYOUT.agenda.max : 5 });
/* i ritiri del calendario della raccolta creato dalla plancia (0.8.7) si toccano: si sposta o si toglie solo quella data */
const evRiga = ev => `<div class="ev1 ${ev.cal === LAYOUT.raccolta?.cal && allDay(ev) ? "rfx1" : ""}" style="--c:${colore(ev.cal)}"${ev.cal === LAYOUT.raccolta?.cal && allDay(ev) ? ` data-act="rfGiorno" data-d="${esc(String(ev.start).slice(0, 10))}" role="button" tabindex="0"` : ""}><span class="eh1">${esc(ora(ev))}</span><div class="tx"><b>${esc(ev.summary || t("(senza titolo)", "(untitled)"))}</b>
  <span>${esc(nm(ev.cal))}${ev.location ? " · 📍 " + esc(ev.location) : ""}</span>${ev.description ? `<small>${esc(String(ev.description).slice(0, 140))}</small>` : ""}</div></div>`;

function elenco(giorni) {
  const C = calendari(), E = eventi(C, giorni);
  if (!C.length) return empty(t("Nessun calendario scelto.", "No calendar selected."));
  if (E === undefined) return `<div class="small muted">${t("Carico gli eventi…", "Loading events…")}</div>`;
  const out = [];
  for (let i = 0; i < giorni; i++) {
    const d = new Date(Date.now() + i * 864e5), L = E.filter(e => nelGiorno(e, d));
    if (!L.length && i > 1) continue;
    out.push(`<div class="fl1">${esc(nomeGiorno(d))}</div>${L.length ? `<div class="stack">${L.map(evRiga).join("")}</div>` : `<div class="small muted">${t("Niente in programma.", "Nothing planned.")}</div>`}`);
  }
  return out.join("");
}

/** agenda breve per la Home: oggi e domani */
export function agendaCard() {
  const C = calendari(); if (!C.length) return "";
  const A = agendaCfg(), E = perAgenda(eventi(C, A.giorni)) || [], ora0 = new Date();
  const giorni = Array.from({ length: A.giorni }, (_, i) => new Date(Date.now() + i * 864e5));
  const L = E.filter(e => giorni.some(d => nelGiorno(e, d)) && (allDay(e) || new Date(e.end) > ora0)).slice(0, A.max);
  /* davanti all'ora: niente per oggi, «dom» (o «domani» se guardo più giorni, per non confonderlo con domenica) per domani, giorno e data per i giorni dopo */
  const quando = e => nelGiorno(e, ora0) ? "" : nelGiorno(e, giorni[1]) ? (A.giorni === 2 ? t("dom ", "tmrw ") : t("domani ", "tomorrow ")) : inizio(e).toLocaleDateString(LOC, { weekday: "short", day: "numeric" }) + " ";
  return card("📅 " + t("Agenda", "Agenda"), L.length ? `<div class="stack">${L.map(e => evRiga(e).replace('class="eh1">', `class="eh1">${esc(quando(e))}`)).join("")}</div>`
    : `<div class="small muted">${A.giorni === 2 ? t("Niente in programma oggi e domani.", "Nothing planned today or tomorrow.") : t(`Niente in programma nei prossimi ${A.giorni} giorni.`, `Nothing planned in the next ${A.giorni} days.`)}</div>`,
    /* ✏️ per scegliere i calendari anche da qui (0.8.8.2, #24): prima si arrivava solo dalla pagina Calendario o dalle Impostazioni */
    { vuota: !L.length, right: `<span class="row" style="gap:10px">${isAdmin() ? `<button class="btn sm" data-act="calEdit" aria-label="${t("Scegli i calendari", "Choose calendars")}" title="${t("Scegli i calendari", "Choose calendars")}">✏️</button>` : ""}<a data-act="go" data-id="calendario">${t("Calendario", "Calendar")} ›</a></span>` });
}

/* ---------- ＋ Evento ---------- */
let F = null;
const oggiISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
/* 0.8.14 (#24): i calendari della raccolta (stessa regola di raccolta.js: quelli usati per i ritiri o con un nome da rifiuti) vanno per ultimi
   e non si scelgono da soli: un evento nuovo non deve finire tra i ritiri. Se ci sono solo loro, il calendario si sceglie apposta. */
const diRaccolta = id => eCalRaccolta(id) || id === LAYOUT.raccolta?.cal || (!Array.isArray(LAYOUT.waste?.calendars) && calNomeRifiuti(id));   // con le fonti scelte a mano vale la scelta («Non è la raccolta»)
function nuovo() {
  const W0 = ents("calendar").filter(puoScrivere), W = [...W0.filter(id => !diRaccolta(id)), ...W0.filter(diRaccolta)], solo = W.length > 0 && W.every(diRaccolta);
  F = F || { cal: solo ? "" : W.find(id => !diRaccolta(id) && calendari().includes(id)) || W.find(id => !diRaccolta(id)), titolo: "", data: oggiISO(), da: "09:00", a: "10:00", tutto: false, dove: "" };
  if (!W.length) return `<div class="sh-head"><h3>＋ ${t("Evento", "Event")}</h3><button class="x" data-act="sheetClose">×</button></div>${empty(t("Nessun calendario permette di aggiungere eventi (per esempio il calendario locale di Home Assistant o Google).", "No calendar accepts new events (e.g. Home Assistant's Local calendar or Google)."))}
    ${isAdmin() ? manca(t("Crea un Calendario locale in Home Assistant: compare qui e ci puoi scrivere.", "Create a Local Calendar in Home Assistant: it shows up here and you can write to it."), linkBtn(t("Crea un Calendario locale", "Create a Local Calendar"), linkIntegrazione("local_calendar"), "pri")) : ""}`;
  return `<div class="sh-head"><h3>＋ ${t("Nuovo evento", "New event")}</h3><button class="x" data-act="sheetClose">×</button></div>
    ${solo && isAdmin() ? manca(t("Gli eventi finirebbero nel calendario della raccolta: crea un Calendario locale tuo (es. «Casa»).", "Events would end up in the waste collection calendar: create a Local Calendar of your own (e.g. «Home»)."), pulsante("local_calendar", "pri", true)) : ""}
    <label class="fld1"><span>${t("Titolo", "Title")}</span><input type="text" data-chg="evF" data-k="titolo" value="${esc(F.titolo)}" placeholder="${t("Dentista, cena da Caterina…", "Dentist, dinner…")}"></label>
    <label class="fld1"><span>${t("Calendario", "Calendar")}</span><select data-chg="evF" data-k="cal">${solo ? `<option value="" ${F.cal ? "" : "selected"} disabled>${t("Scegli il calendario…", "Choose the calendar…")}</option>` : ""}${W.map(id => `<option value="${id}" ${F.cal === id ? "selected" : ""}>${esc(nm(id))}${diRaccolta(id) ? " · ♻️ " + t("raccolta", "collection") : ""}</option>`).join("")}</select></label>
    ${solo ? `<p class="small muted" style="margin:4px 2px 0">${t("Si può aggiungere anche lì, se lo scegli apposta: comparirà tra i ritiri solo se il titolo è un rifiuto.", "You can still add it there if you choose it on purpose: it shows among the pickups only if the title is a type of waste.")}</p>` : ""}
    <label class="fld1"><span>${t("Giorno", "Day")}</span><input type="date" data-chg="evF" data-k="data" value="${F.data}"></label>
    <label class="row" style="gap:8px;margin:10px 0"><input type="checkbox" data-chg="evAll" ${F.tutto ? "checked" : ""}> ${t("Tutto il giorno", "All day")}</label>
    ${F.tutto ? "" : `<div class="row" style="gap:10px"><label class="fld1" style="flex:1"><span>${t("Dalle", "From")}</span><input type="time" data-chg="evF" data-k="da" value="${F.da}"></label><label class="fld1" style="flex:1"><span>${t("Alle", "To")}</span><input type="time" data-chg="evF" data-k="a" value="${F.a}"></label></div>`}
    <label class="fld1"><span>${t("Dove (facoltativo)", "Where (optional)")}</span><input type="text" data-chg="evF" data-k="dove" value="${esc(F.dove)}"></label>
    <button class="btn pri" data-act="evSave" style="margin-top:14px">💾 ${t("Aggiungi", "Add")}</button>`;
}
CHG.evF = el => { F[el.dataset.k] = el.value; };
CHG.evAll = el => { F.tutto = el.checked; };

/* ---------- ✏️ calendari da mostrare ---------- */
let scelti = null, colori = null, ag = null, aperto = null;
function scelta() {
  scelti = scelti || calendari(); colori = colori || { ...(LAYOUT.calColors || {}) }; ag = ag || agendaCfg();
  const col = id => colori[id] || colore(id);
  return `<div class="sh-head"><div><h3>📅 ${t("Calendari", "Calendars")}</h3><div class="small muted">${t("Scegli quali mostrare e il loro colore (tocca il pallino).", "Choose which to show and their colour (tap the dot).")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack">${ents("calendar").map(id => `<div><label class="li rfc1"><input type="checkbox" data-chg="calPick" data-id="${id}" ${scelti.includes(id) ? "checked" : ""}><button class="dot1" data-act="calCol" data-id="${id}" style="background:${col(id)};width:22px;height:22px;border:2px solid var(--line);padding:0;cursor:pointer" aria-label="${t("Colore", "Colour")}" title="${t("Colore", "Colour")}"></button><div class="tx"><b>${esc(nm(id))}</b><span>${esc(id)}${puoScrivere(id) ? " · ✍️" : ""}</span></div></label>${rigaRaccolta(id)}
      ${aperto === id ? `<div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0 4px 34px">${COLORI.map(c => `<button data-act="calColV" data-id="${id}" data-v="${c}" aria-label="${c}" style="width:30px;height:30px;border-radius:50%;background:${c};border:3px solid ${col(id) === c ? "var(--tx)" : "transparent"};cursor:pointer"></button>`).join("")}</div>` : ""}</div>`).join("")}</div>
    <div class="fl1">🏠 ${t("Agenda nella Home", "Agenda on Home")}</div>
    <p class="small muted" style="margin:0 0 6px">${t("Quanti giorni guarda la scheda «Agenda» della Home e quanti eventi mostra al massimo.", "How many days the Home «Agenda» card looks ahead and how many events it shows at most.")}</p>
    <div class="seg" style="flex-wrap:wrap">${[[2, t("Oggi e domani", "Today and tomorrow")], [3, t("3 giorni", "3 days")], [7, t("Settimana", "Week")]].map(([v, n]) => `<button class="${ag.giorni === v ? "act" : ""}" data-act="calAg" data-k="giorni" data-v="${v}">${n}</button>`).join("")}</div>
    <div class="seg" style="flex-wrap:wrap;margin-top:8px">${[3, 5, 8, 12].map(v => `<button class="${ag.max === v ? "act" : ""}" data-act="calAg" data-k="max" data-v="${v}">${v} ${t("eventi", "events")}</button>`).join("")}</div>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn pri" data-act="calSave">💾 ${t("Salva", "Save")}</button><button class="btn" data-act="calAuto">${t("Automatico", "Automatic")}</button></div>
    <p class="small muted" style="margin-top:10px">${t("«Automatico» mostra tutti i calendari tranne quelli che hanno solo i ritiri della raccolta differenziata. I ritiri stanno nella scheda ♻️ Raccolta: l'Agenda della Home non li ripete, così restano i posti per gli altri impegni (qui nella pagina Calendario si vedono tutti).", "«Automatic» shows all calendars except those with only waste pickups. Pickups live in the ♻️ Collection card: the Home Agenda doesn't repeat them, so there's room for your other events (here on the Calendar page you see everything).")}</p>
    <button class="btn sm" data-act="rfEdit" style="margin-top:4px">♻️ ${t("Raccolta differenziata…", "Waste collection…")}</button>`;
}
/** sotto un calendario: è la fonte della raccolta? (0.8.2, #5) Solo per quelli usati come raccolta o che ne hanno il nome */
function rigaRaccolta(id) {
  const si = eCalRaccolta(id);
  if (!si && !calNomeRifiuti(id)) return "";
  return `<div class="cal1rf small muted"><span>${si ? "♻️ " + t("È la raccolta: ne prendo i ritiri (Plastica, Carta…), gli altri eventi restano qui", "It's waste collection: I take its pickups (Plastic, Paper…), other events stay here")
    : "📅 " + t("Non è usato per la raccolta", "Not used for waste collection")}</span>
    <button class="btn sm" data-act="calRac" data-id="${id}" data-v="${si ? "0" : "1"}">${si ? t("Non è la raccolta", "Not waste collection") : "♻️ " + t("È la raccolta", "It's waste collection")}</button></div>`;
}
CHG.calPick = el => { scelti = el.checked ? [...new Set([...scelti, el.dataset.id])] : scelti.filter(x => x !== el.dataset.id); };
/** salva calendari (null = automatico), colori e agenda della Home */
async function salvaCal(v) {
  const l = JSON.parse(JSON.stringify(LAYOUT)); if (v) l.calendars = v; else delete l.calendars;
  if (colori && Object.keys(colori).length) l.calColors = colori; else delete l.calColors;
  if (ag && (ag.giorni !== 2 || ag.max !== 5)) l.agenda = { giorni: ag.giorni, max: ag.max }; else delete l.agenda;
  try { await saveLayout(l); closeSheet(); uncache("ev:"); toast("📅 " + t("Salvato", "Saved")); } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
}

Object.assign(ACT, {
  calDays: el => { V.giorni = +el.dataset.v; sSet("calGiorni", V.giorni); render(true); },
  evNew: () => { F = null; openSheet(nuovo); },
  evSave: async () => {
    if (!F.titolo.trim()) return toast(t("Scrivi un titolo", "Write a title"), true);
    if (!F.cal) return toast(t("Scegli il calendario", "Choose the calendar"), true);
    const d = { summary: F.titolo.trim() };
    if (F.dove) d.location = F.dove;
    if (F.tutto) { d.start_date = F.data; d.end_date = new Date(new Date(F.data + "T12:00:00").getTime() + 864e5).toISOString().slice(0, 10); }
    else { d.start_date_time = `${F.data} ${F.da}:00`; d.end_date_time = `${F.data} ${F.a > F.da ? F.a : F.da}:00`; }
    try { await svc("calendar", "create_event", d, { entity_id: F.cal }); closeSheet(); uncache("ev:"); toast("📅 " + d.summary); } catch {}
  },
  calEdit: () => { scelti = colori = ag = aperto = null; openSheet(scelta); },
  calCol: el => { aperto = aperto === el.dataset.id ? null : el.dataset.id; render(); },
  calColV: el => { colori[el.dataset.id] = el.dataset.v; render(); },
  calAg: el => { ag = { ...ag, [el.dataset.k]: +el.dataset.v }; render(); },
  calSave: () => salvaCal(scelti),
  calAuto: () => salvaCal(null),
  /* ♻️ questo calendario è la raccolta sì / no: si salva subito (con «Annulla»); se non lo è più, lo spunto tra quelli da mostrare */
  calRac: el => { const id = el.dataset.id, si = el.dataset.v === "1"; if (!si && scelti) scelti = [...new Set([...scelti, id])]; calRaccolta(id, si); },
});

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Gli impegni di casa di oggi, della settimana o del mese, e un evento nuovo in due tocchi.", "Your home's events today, this week or this month, and a new event in two taps."),
  serve: t("Un calendario in Home Assistant (Calendario locale, Google Calendar…).", "A calendar in Home Assistant (Local Calendar, Google Calendar…)."),
  integ: ["local_calendar", "google"],
  passi: [t("Per cominciare basta un Calendario locale: dagli un nome tuo, per esempio «Casa».", "A Local Calendar is enough to start: give it a name of your own, for example «Home».")],
  anteprima: [["📅", t("Dentista", "Dentist"), t("domani alle 10:00", "tomorrow at 10:00")], ["🎂", t("Compleanno della nonna", "Grandma's birthday"), t("sabato", "Saturday")]] };
page("calendario", { richiede: RICHIEDE, title: t("Calendario", "Calendar"), short: t("Agenda", "Agenda"), icon: "📅", order: 40,
  show: () => ents("calendar").length > 0,
  render: () => `<div class="g g3">${card("📅 " + t("Calendario", "Calendar"), `
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px"><div class="seg">${[[1, t("Oggi", "Today")], [7, t("Settimana", "Week")], [30, t("Mese", "Month")]].map(([v, n]) => `<button class="${V.giorni === v ? "act" : ""}" data-act="calDays" data-v="${v}">${n}</button>`).join("")}</div>
        <span style="flex:1"></span>${ents("calendar").some(puoScrivere) ? `<button class="btn pri sm" data-act="evNew">＋ ${t("Evento", "Event")}</button>` : ""}${isAdmin() ? `<button class="btn sm" data-act="calEdit">✏️ ${t("Calendari", "Calendars")}</button>` : ""}</div>
      ${elenco(V.giorni)}${rigaPromemoria("agenda")}`, { cls: "span3" })}</div>` });
