/* ♻️ Imposta la raccolta (0.8.7): la raccolta differenziata creata dalla plancia, senza YAML e senza pacchetti.
   Si tocca cosa passa ogni giorno della settimana (Umido, Plastica, Carta, Vetro, Indifferenziato, Verde o tipi propri),
   ogni quanto (ogni settimana, ogni 2 settimane, solo in alcuni mesi) e si controllano le prossime 2 settimane.
   In Home Assistant: un Calendario locale (flusso di configurazione «local_calendar», come la lista delle Scadenze) con un evento
   di giornata intera che si ripete per ogni tipo (comando WebSocket calendar/event/create con «rrule»: il servizio
   calendar.create_event la ripetizione non la accetta). Verificato sul codice di Home Assistant 2026.11 e della libreria ical 14.3.
   Gli eventi della plancia hanno «'Nduja» nella descrizione: riscrivendo la settimana tocco solo quelli, e solo quelli cambiati
   (gli altri restano, con le loro eccezioni). Quelli cambiati li chiudo da domani in poi (i ritiri passati restano nel calendario).
   Eccezioni (feste, ritiro spostato): si tocca il giorno nella scheda della Home o nel Calendario → si sposta o si toglie solo quella data
   (calendar/event/update e calendar/event/delete con recurrence_id).
   Il piano resta in LAYOUT.raccolta = { cal, tipi: [{ k, n, e, c }], piano: { k: { g: [0-6, lunedì = 0], ogni: 1|2, parte: "lunedì della prima settimana", mesi: [da, a] | null } } }. */
import { S, ACT, CHG, LAYOUT, AGGIUNGI, t, LOC, esc, nm, nmHA, ents, ws, api, openSheet, closeSheet, render, toast, isAdmin, saveLayout, uncache, apriHA, linkHacs, linkBtn, sicuro } from "./core.js";
import { calNomeRifiuti, puoScrivere, eventi } from "./agenda.js";
import { pacchetto, testiPacchetto, tipi, haRaccolta, modoRaccolta, fonti } from "./raccolta.js";

/* ---------- date ---------- */
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const daISO = s => new Date(String(s).slice(0, 10) + "T12:00:00");
const oggi12 = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };
const piuGiorni = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const lunedi = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const settimaneTra = (a, b) => Math.round((lunedi(a) - lunedi(b)) / (7 * 864e5));
const gSett = d => (d.getDay() + 6) % 7;   // lunedì = 0
const BYDAY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const nomeG = (g, w = "long") => { const s = new Date(2024, 0, 1 + g).toLocaleDateString(LOC, { weekday: w }); return s[0].toUpperCase() + s.slice(1); };
const nomeM = m => { const s = new Date(2024, m - 1, 1).toLocaleDateString(LOC, { month: "long" }); return s[0].toUpperCase() + s.slice(1); };
const corta = d => d.toLocaleDateString(LOC, { weekday: "short", day: "numeric", month: "short" });
const lunga = d => { const s = d.toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" }); return s[0].toUpperCase() + s.slice(1); };

/* ---------- tipi di rifiuto ---------- */
const TIPI_BASE = () => [
  { k: "umido", n: t("Umido", "Organic"), e: "🍂", c: "#a0682e" },
  { k: "plastica", n: t("Plastica e metalli", "Plastic and cans"), e: "🧴", c: "#f5c518" },
  { k: "carta", n: t("Carta", "Paper"), e: "📦", c: "#3d8bff" },
  { k: "vetro", n: t("Vetro", "Glass"), e: "🍾", c: "#2fbf71" },
  { k: "secco", n: t("Indifferenziato", "General waste"), e: "🗑️", c: "#6b6f76" },
  { k: "verde", n: t("Verde e sfalci", "Garden waste"), e: "🌿", c: "#5cb85c" },
];
const COLORI = ["#a0682e", "#f5c518", "#3d8bff", "#2fbf71", "#6b6f76", "#5cb85c", "#e07a5f", "#c792ea", "#ff6b9a", "#5ee0d0"];
/** il nome di un tipo conosciuto (dal riconoscimento della raccolta) → la chiave dei tipi di base */
const DA_NOME = { Plastica: "plastica", Plastic: "plastica", Metalli: "plastica", Metal: "plastica", Carta: "carta", Paper: "carta", Vetro: "vetro", Glass: "vetro",
  Umido: "umido", Organic: "umido", Verde: "verde", Garden: "verde", Indifferenziato: "secco", "General waste": "secco" };
const chipT = x => `<span class="rf1" style="--c:${x.c}">${esc(x.e)} ${esc(x.n)}</span>`;

/* ---------- il piano: quando passa un tipo ---------- */
/** mesi [da, a] → [4,5,…,10]; anche a cavallo dell'anno (novembre-febbraio) */
const mesiDi = m => !m ? null : m[0] <= m[1] ? Array.from({ length: m[1] - m[0] + 1 }, (_, i) => m[0] + i) : [...Array.from({ length: 13 - m[0] }, (_, i) => m[0] + i), ...Array.from({ length: m[1] }, (_, i) => i + 1)];
/** il tipo p passa il giorno d? (stessa regola dell'RRULE: settimane contate dal lunedì, come WKST=MO) */
function passa(p, d) {
  if (!p?.g?.length || !p.g.includes(gSett(d))) return false;
  if (p.ogni === 2 && ((settimaneTra(d, daISO(p.parte)) % 2) + 2) % 2) return false;
  const M = mesiDi(p.mesi); return !M || M.includes(d.getMonth() + 1);
}
const primo = (p, da) => { for (let i = 0; i < 800; i++) { const d = piuGiorni(da, i); if (passa(p, d)) return d; } return null; };
const regola = p => "FREQ=WEEKLY" + (p.ogni === 2 ? ";INTERVAL=2" : "") + ";BYDAY=" + [...p.g].sort().map(g => BYDAY[g]).join(",") + (p.mesi ? ";BYMONTH=" + [...mesiDi(p.mesi)].sort((a, b) => a - b).join(",") : "");
/** RRULE → confronto senza badare all'ordine delle parti */
const normRegola = r => { const o = Object.fromEntries(String(r || "").split(";").filter(Boolean).map(x => x.split("=")));
  const ins = v => (v || "").split(",").filter(Boolean).sort().join(","); return [o.FREQ, o.INTERVAL || "1", ins(o.BYDAY), ins(o.BYMONTH), o.UNTIL || "", o.COUNT || ""].join("|"); };
const MARCA = /'Nduja/;
const descrizione = () => "♻️ 'Nduja · " + t("ripetizione creata dalla plancia (cambiala da ♻️ Imposta la raccolta)", "repeat created by the dashboard (change it from ♻️ Set up collection)");

/* ---------- Home Assistant ---------- */
/** eventi di un calendario con uid e recurrence_id (l'API REST del calendario: calendar.get_events non li dà) */
async function leggi(cal, da, giorni) {
  const a = piuGiorni(da, giorni), d0 = new Date(da); d0.setHours(0, 0, 0, 0); a.setHours(0, 0, 0, 0);
  const L = await api("GET", `/api/calendars/${encodeURIComponent(cal)}?start=${encodeURIComponent(d0.toISOString())}&end=${encodeURIComponent(a.toISOString())}`);
  return (Array.isArray(L) ? L : []).map(e => ({ ...e, data: String(e.start?.date || e.start?.dateTime || e.start || "").slice(0, 10), giorno: !!e.start?.date }));
}
/** le ripetizioni della plancia nel calendario: [{ uid, summary, rrule, description, occ: [{ rid, data }] }] (da oggi per 400 giorni: c'è anche il verde di primavera) */
async function serie(cal) {
  const G = {};
  for (const e of await leggi(cal, oggi12(), 400)) {
    if (!e.rrule || !MARCA.test(e.description || "")) continue;
    (G[e.uid] = G[e.uid] || { uid: e.uid, summary: e.summary, rrule: e.rrule, description: e.description, occ: [] }).occ.push({ rid: e.recurrence_id, data: e.data });
  }
  return Object.values(G);
}
const creaEvento = (cal, x) => ws({ type: "calendar/event/create", entity_id: cal, event: { summary: x.summary, dtstart: x.data, dtend: iso(piuGiorni(daISO(x.data), 1)), description: x.description || descrizione(), rrule: x.rrule } });
/** chiude una ripetizione dal giorno `data` in poi: i ritiri prima restano (se è la prima volta, sparisce tutta) */
const chiudi = (cal, s, data) => { const o = s.occ.find(x => x.data >= data); return o ? ws({ type: "calendar/event/delete", entity_id: cal, uid: s.uid, recurrence_id: o.rid, recurrence_range: "THISANDFUTURE" }).then(() => ({ ...s, da: o.data })) : null; };

/** crea il Calendario locale con il flusso di configurazione (come le Scadenze); restituisce l'entity_id */
async function creaCalendario(nome) {
  const prima = new Set(Object.keys(S).filter(x => x.startsWith("calendar.")));
  let r = await api("POST", "/api/config/config_entries/flow", { handler: "local_calendar", show_advanced_options: false });
  if (r?.type === "form") r = await api("POST", "/api/config/config_entries/flow/" + r.flow_id, { calendar_name: nome });
  if (r?.type === "abort" && r.reason === "already_configured") {
    const c = ents("calendar").find(x => nmHA(x).toLowerCase() === nome.toLowerCase()); if (c) return c;
    throw new Error(t("esiste già un calendario con questo nome", "a calendar with this name already exists"));
  }
  if (r?.type !== "create_entry") throw new Error(r?.reason || r?.errors?.base || r?.type || "?");
  const nuovo = () => Object.keys(S).find(x => x.startsWith("calendar.") && !prima.has(x) && nmHA(x).toLowerCase() === nome.toLowerCase()) || Object.keys(S).find(x => x.startsWith("calendar.") && !prima.has(x));
  let id = null; for (let i = 0; i < 40 && !(id = nuovo()); i++) await new Promise(res => setTimeout(res, 500));   // Home Assistant crea l'entità
  if (!id) throw new Error(t("il calendario non compare", "the calendar doesn't show up"));
  return id;
}

/* ---------- la procedura ---------- */
let W = null;
const NUOVO = "+nuovo";
const NOME_CAL = () => t("Raccolta differenziata", "Waste collection");
/** calendari dove si può scrivere: prima quelli della raccolta */
const scrivibili = () => ents("calendar").filter(puoScrivere).sort((a, b) => calNomeRifiuti(b) - calNomeRifiuti(a) || nm(a).localeCompare(nm(b)));
const usati = () => W.tipi.filter(x => W.piano[x.k]?.g?.length);
const pianoVuoto = () => ({ g: [], ogni: 1, parte: iso(lunedi(oggi12())), mesi: null });

function inizia() {
  const R = LAYOUT.raccolta, cal = R?.cal && S[R.cal] ? R.cal : null;
  const tipi0 = R?.tipi?.length ? JSON.parse(JSON.stringify(R.tipi)) : TIPI_BASE();
  const piano = Object.fromEntries(tipi0.map(x => [x.k, { ...pianoVuoto(), ...(R?.piano?.[x.k] || {}) }]));
  const S1 = scrivibili(), primoRifiuti = S1.find(calNomeRifiuti);
  W = { passo: cal ? 1 : 0, tipi: tipi0, piano, cal: cal || primoRifiuti || NUOVO, gia: !!cal, inCorso: false, errore: "", daPacchetto: false, nomi: false, altri: false, nomeCal: NOME_CAL() };
}
/** «Passa al calendario»: copio i giorni dal pacchetto (non tocco il pacchetto) */
function daPacchetto() {
  const P = pacchetto(); if (!P) return;
  for (const p of Object.values(W.piano)) p.g = [];
  P.ids.forEach((id, g) => {
    if (!id || !S[id]) return;
    for (const x of tipi(S[id].state, true)) {
      let k = DA_NOME[x.n] || W.tipi.find(y => y.n.toLowerCase() === x.n.toLowerCase())?.k;
      if (!k) { k = "t" + W.tipi.length + Date.now().toString(36).slice(-3); W.tipi.push({ k, n: x.n, e: x.e || "♻️", c: COLORI[W.tipi.length % COLORI.length] }); W.piano[k] = pianoVuoto(); }
      if (!W.piano[k].g.includes(g)) W.piano[k].g.push(g);
    }
  });
  W.daPacchetto = true;
}

const passi = () => [t("Inizio", "Start"), t("Giorni", "Days"), t("Ogni quanto", "How often"), t("Controlla", "Check")];
function testa() {
  return `<div class="sh-head"><div><h3>♻️ ${W.gia ? t("Settimana della raccolta", "Collection week") : t("Imposta la raccolta", "Set up collection")}</h3>
    <div class="rc1p" aria-label="${t("Passo", "Step")} ${W.passo + 1}/4">${passi().map((n, i) => `<span class="${i === W.passo ? "on" : i < W.passo ? "ok" : ""}">${i < W.passo ? "✓" : i + 1} ${esc(n)}</span>`).join("")}</div></div>
    <button class="x" data-act="sheetClose">×</button></div>`;
}
const piede = (avanti, indietro = true) => `<div class="rc1f">${indietro && W.passo > (W.gia ? 1 : 0) ? `<button class="btn" data-act="rcPasso" data-v="-1">‹ ${t("Indietro", "Back")}</button>` : "<span></span>"}${avanti}</div>`;

/* passo 0: da dove si parte */
function passo0() {
  const P = pacchetto(), S1 = scrivibili(), A = S1.filter(calNomeRifiuti), B = S1.filter(x => !calNomeRifiuti(x));
  const contaEv = id => { const E = eventi([id], 14); return E === undefined ? t("carico…", "loading…") : !E.length ? t("vuoto nei prossimi 14 giorni", "empty for the next 14 days") : t(`${E.length} eventi nei prossimi 14 giorni (restano)`, `${E.length} events in the next 14 days (they stay)`); };
  const opz = (v, tit, sotto) => `<button class="li rc1o ${W.cal === v ? "sel1" : ""}" data-act="rcCal" data-id="${esc(v)}"><span class="ic">${W.cal === v ? "◉" : "○"}</span><div class="tx"><b>${tit}</b><span>${sotto}</span></div></button>`;
  return `${testa()}
    <p class="small muted" style="margin:0 0 10px">${t("Tocchi cosa passa ogni giorno e ogni quanto: creo io in Home Assistant un calendario con le ripetizioni. Da lì arrivano la scheda in Home, il promemoria della sera prima, il salvaschermo e il riassunto. Il calendario lo vedi anche nelle app di Home Assistant.", "Tap what's collected each day and how often: I create a calendar with the repeats in Home Assistant. That feeds the Home card, the evening-before reminder, the screensaver and the summary. You'll see the calendar in the Home Assistant apps too.")}</p>
    ${P ? `<div class="rc1b"><b>🗓️ ${t("Hai già i testi dei giorni", "You already have day texts")}</b>
      <div class="small muted">${esc(testiPacchetto(P))}</div>
      <p class="small muted" style="margin:6px 0 8px">${t("Posso usarli così come sono (la plancia legge oggi, domani e i prossimi giorni), oppure copiarli in un calendario. Del pacchetto non cancello niente.", "I can use them as they are (the dashboard reads today, tomorrow and the next days), or copy them into a calendar. I don't delete anything from your package.")}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="rcUsaPac">✅ ${t("Usa quello che hai già", "Use what I have")}</button><button class="btn sm ${W.daPacchetto ? "pri" : ""}" data-act="rcDaPac">🗓️ ${t("Passa al calendario", "Switch to a calendar")}${W.daPacchetto ? " ✓" : ""}</button></div></div>` : ""}
    <div class="fl1">📅 ${t("Dove scrivo i ritiri", "Where I write the pickups")}</div>
    <div class="stack">${A.map(id => opz(id, "♻️ " + esc(nm(id)), esc(contaEv(id)) + " · " + t("lo riempio invece di crearne un altro", "I fill it instead of creating another"))).join("")}
      ${opz(NUOVO, "＋ " + t("Nuovo calendario «", "New calendar «") + esc(W.nomeCal) + "»", t("un Calendario locale di Home Assistant, creato da me", "a Home Assistant Local Calendar, created by me"))}
      ${B.length ? W.altri || B.includes(W.cal) ? B.map(id => opz(id, "📅 " + esc(nm(id)), t("un altro calendario: i suoi eventi restano", "another calendar: its events stay"))).join("") : `<button class="btn sm ghost" data-act="rcAltri" style="justify-self:start">${t("Usa un altro calendario…", "Use another calendar…")}</button>` : ""}</div>
    ${comune()}
    ${piede(`<button class="btn pri" data-act="rcPasso" data-v="1">${t("Avanti", "Next")} ›</button>`, false)}`;
}
/** D) del tutto automatico dal comune: Waste Collection Schedule (detto con onestà: non tutti i comuni) */
const comune = () => `<div class="rc1b rc1c"><b>🏛️ ${t("Il tuo comune potrebbe avere il calendario automatico", "Your town might have an automatic calendar")}</b>
  <p class="small muted" style="margin:4px 0 8px">${t("Waste Collection Schedule, un'integrazione gratuita della comunità, scarica le date da sola per alcuni comuni e gestori italiani (per esempio quelli sulla piattaforma SiUnet), oppure dal file del calendario (ICS) che alcuni comuni pubblicano. Non tutti ci sono: controlla il tuo. Si installa dal Marketplace (con Home Assistant 2026.10 o precedente: da HACS); la plancia la trova da sola.", "Waste Collection Schedule, a free community integration, fetches the dates by itself for some Italian towns and operators (for example those on the SiUnet platform), or from the calendar file (ICS) some towns publish. Not every town is there: check yours. Install it from the Marketplace (Home Assistant 2026.10 or older: from HACS); the dashboard finds it by itself.")}</p>
  <div class="row" style="gap:8px;flex-wrap:wrap">${linkBtn("Waste Collection Schedule", linkHacs("mampfes", "hacs_waste_collection_schedule"))}${linkBtn(t("Elenco dei comuni", "List of towns"), "https://github.com/mampfes/hacs_waste_collection_schedule#supported-service-providers")}</div></div>`;

/* passo 1: cosa passa ogni giorno */
function passo1() {
  const giorno = g => `<div class="rc1g"><b>${esc(nomeG(g))}</b><div class="rc1t">${W.tipi.map(x => { const on = W.piano[x.k].g.includes(g);
    return `<button class="rc1x ${on ? "on" : ""}" style="--c:${x.c}" data-act="rcTipo" data-k="${esc(x.k)}" data-g="${g}" aria-pressed="${on}">${esc(x.e)} ${esc(x.n)}</button>`; }).join("")}
    ${W.tipi.some(x => W.piano[x.k].g.includes(g)) ? "" : `<span class="rc1n">${t("niente", "nothing")}</span>`}</div></div>`;
  return `${testa()}
    <p class="small muted" style="margin:0 0 10px">${t("Tocca cosa passa in ogni giorno (anche più cose). Il giorno è quello del ritiro: la sera prima ti ricordo cosa esporre.", "Tap what's collected on each day (several is fine). The day is the pickup day: I'll remind you the evening before.")}</p>
    <div class="rc1w">${[0, 1, 2, 3, 4, 5, 6].map(giorno).join("")}</div>
    <button class="btn sm ghost" data-act="rcNomi" style="margin-top:10px">✏️ ${t("Nomi, icone e colori", "Names, icons and colours")} ${W.nomi ? "▴" : "▾"}</button>
    ${W.nomi ? `<p class="small muted" style="margin:6px 0">${t("Chiamali come il tuo comune (es. «Multimateriale», «Sacco giallo»): il nome diventa il titolo dell'evento nel calendario.", "Name them like your town does (e.g. «Mixed recycling», «Yellow bag»): the name becomes the event title in the calendar.")}</p>
      <div class="stack">${W.tipi.map(x => `<div class="rc1e"><input type="text" maxlength="4" value="${esc(x.e)}" data-chg="rcE" data-k="${esc(x.k)}" aria-label="${t("Icona", "Icon")}">
        <input type="text" maxlength="40" value="${esc(x.n)}" data-chg="rcN" data-k="${esc(x.k)}" aria-label="${t("Nome", "Name")}">
        <span class="rc1cl">${COLORI.map(c => `<button data-act="rcC" data-k="${esc(x.k)}" data-v="${c}" style="background:${c}" class="${x.c === c ? "on" : ""}" aria-label="${c}"></button>`).join("")}</span>
        ${TIPI_BASE().some(b => b.k === x.k) ? "" : `<button class="btn sm ghost" data-act="rcVia" data-k="${esc(x.k)}" title="${t("Togli", "Remove")}">🗑</button>`}</div>`).join("")}</div>
      <button class="btn sm" data-act="rcAgg" style="margin-top:8px">＋ ${t("Altro tipo (ingombranti, pannolini…)", "Another type (bulky waste, nappies…)")}</button>` : ""}
    ${piede(`<button class="btn pri" data-act="rcPasso" data-v="1">${t("Avanti", "Next")} ›</button>`)}`;
}

/* passo 2: ogni quanto */
function passo2() {
  const oggi = oggi12(), L1 = lunedi(oggi), L2 = piuGiorni(L1, 7);
  const riga = x => {
    const p = W.piano[x.k], giorni = [...p.g].sort().map(g => nomeG(g, "short")).join(", ");
    /* le due settimane di partenza: questa e la prossima, con il primo giorno di ritiro di ognuna */
    const prima = L => { const q = { ...p, ogni: 1, mesi: null }; for (let i = 0; i < 7; i++) { const d = piuGiorni(L, i); if (passa(q, d)) return d; } return L; };
    const sett = settimaneTra(L1, daISO(p.parte)), questa = ((sett % 2) + 2) % 2 === 0;
    const prossime = (() => { const o = []; let d = oggi; for (let i = 0; i < 4; i++) { const n = primo(p, d); if (!n) break; o.push(n); d = piuGiorni(n, 1); } return o; })();
    return `<div class="rc1r"><div class="rc1rh">${chipT(x)}<span class="small muted">${esc(giorni)}</span></div>
      <div class="seg rc1s"><button class="${p.ogni !== 2 ? "act" : ""}" data-act="rcOgni" data-k="${esc(x.k)}" data-v="1">${t("Ogni settimana", "Every week")}</button><button class="${p.ogni === 2 ? "act" : ""}" data-act="rcOgni" data-k="${esc(x.k)}" data-v="2">${t("Ogni 2 settimane", "Every 2 weeks")}</button></div>
      ${p.ogni === 2 ? `<div class="small muted" style="margin:8px 0 4px">${t("Da quale settimana parte?", "Which week does it start?")}</div>
        <div class="seg rc1s"><button class="${questa ? "act" : ""}" data-act="rcParte" data-k="${esc(x.k)}" data-v="${iso(L1)}">${t("Questa", "This week")} · ${esc(corta(prima(L1)))}</button><button class="${!questa ? "act" : ""}" data-act="rcParte" data-k="${esc(x.k)}" data-v="${iso(L2)}">${t("La prossima", "Next week")} · ${esc(corta(prima(L2)))}</button></div>` : ""}
      <label class="row rc1m"><input type="checkbox" data-chg="rcMesi" data-k="${esc(x.k)}" ${p.mesi ? "checked" : ""}> ${t("Solo in alcuni mesi", "Only in some months")}</label>
      ${p.mesi ? `<div class="row rc1m2"><span>${t("da", "from")}</span><select data-chg="rcMese" data-k="${esc(x.k)}" data-i="0">${opMesi(p.mesi[0])}</select><span>${t("a", "to")}</span><select data-chg="rcMese" data-k="${esc(x.k)}" data-i="1">${opMesi(p.mesi[1])}</select></div>` : ""}
      <div class="small muted rc1pr">📅 ${prossime.length ? t("Prossimi: ", "Next: ") + esc(prossime.map(corta).join(" · ")) : t("Nessun ritiro nei prossimi mesi", "No pickups in the coming months")}</div></div>`;
  };
  return `${testa()}
    <p class="small muted" style="margin:0 0 10px">${t("Per ogni rifiuto: ogni settimana o ogni 2 settimane, e se passa solo in certi mesi (per esempio il verde da aprile a ottobre). Sotto vedi subito le prossime date.", "For each type: every week or every 2 weeks, and whether it's only in some months (e.g. garden waste April to October). The next dates show right below.")}</p>
    <div class="stack">${usati().map(riga).join("")}</div>
    ${piede(`<button class="btn pri" data-act="rcPasso" data-v="1">${t("Avanti", "Next")} ›</button>`)}`;
}
const opMesi = v => Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${v === i + 1 ? "selected" : ""}>${esc(nomeM(i + 1))}</option>`).join("");

/* passo 3: anteprima di 2 settimane e salvataggio */
function passo3() {
  const oggi = oggi12(), U = usati();
  const giorni = Array.from({ length: 14 }, (_, i) => piuGiorni(oggi, i)).map(d => ({ d, x: U.filter(x => passa(W.piano[x.k], d)) }));
  const dove = W.cal === NUOVO ? t("un nuovo Calendario locale «", "a new Local Calendar «") + esc(W.nomeCal) + "»" : "«" + esc(nm(W.cal)) + "»";
  return `${testa()}
    <p class="small muted" style="margin:0 0 10px">${t("Le prossime 2 settimane. Se è tutto giusto, salva: scrivo i ritiri in ", "The next 2 weeks. If it's all right, save: I write the pickups in ")}${dove}.</p>
    <div class="rc1a">${giorni.map(({ d, x }) => `<div class="${x.length ? "" : "vuoto"}"><small>${esc(corta(d))}</small><span>${x.length ? x.map(y => chipT(y)).join("") : "—"}</span></div>`).join("")}</div>
    <p class="small muted" style="margin:10px 0 0">${t("Ogni rifiuto diventa un evento di tutto il giorno che si ripete. Gli eventi che hai aggiunto a mano non li tocco. Per una festa o un ritiro spostato, tocca il giorno nella scheda della Home.", "Each type becomes an all-day repeating event. I don't touch events you added yourself. For a holiday or a moved pickup, tap the day on the Home card.")}</p>
    ${W.errore ? aMano() : ""}
    ${piede(`<button class="btn pri" data-act="rcSalva" ${W.inCorso ? "disabled" : ""}>${W.inCorso ? "⏳ " + t("Scrivo in Home Assistant…", "Writing to Home Assistant…") : "💾 " + t("Salva in Home Assistant", "Save to Home Assistant")}</button>`)}`;
}
/** Home Assistant ha detto no: i passi a mano */
const aMano = () => `<div class="note1">${t("Non ci sono riuscito", "I couldn't do it")}${W.errore && W.errore !== "?" ? ` (${esc(W.errore)})` : ""}.
  ${W.cal === NUOVO ? t(" Crea tu il calendario, ci vuole un minuto: Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione → «Calendario locale» → nome «", " Create the calendar yourself, it takes a minute: Settings → Devices & services → ＋ Add integration → «Local Calendar» → name «") + esc(W.nomeCal) + t("». Poi riapri ♻️ Imposta la raccolta: lo trovo da solo e ci scrivo i ritiri.", "». Then reopen ♻️ Set up collection: I'll find it and write the pickups.")
    : t(" Controlla che il calendario si possa modificare (il Calendario locale sì) e riprova.", " Check the calendar can be edited (a Local Calendar can) and try again.")}
  ${W.cal === NUOVO ? `<div style="margin-top:8px"><button class="btn sm" data-act="rcApriHA">↗ ${t("Apri Aggiungi integrazione", "Open Add integration")}</button></div>` : ""}</div>`;

function foglio() {
  if (!W) inizia();
  return [passo0, passo1, passo2, passo3][W.passo]();
}

/* ---------- salva: scrive in Home Assistant solo quello che è cambiato ---------- */
async function salva() {
  if (W.inCorso) return;
  W.inCorso = true; W.errore = ""; render(true);
  const primaLayout = JSON.parse(JSON.stringify(LAYOUT));
  let cal = W.cal;
  try {
    if (cal === NUOVO) { cal = await creaCalendario(W.nomeCal); W.cal = cal; }
    const vecchie = await serie(cal), domani = iso(piuGiorni(oggi12(), 1));
    /* da quando valgono i cambi: da oggi la prima volta, da domani se c'erano già ripetizioni (oggi il sacco magari è già fuori) */
    const da = vecchie.length ? piuGiorni(oggi12(), 1) : oggi12();
    const nuove = usati().map(x => { const p = W.piano[x.k], d = primo(p, da); return d && { summary: x.n.trim(), rrule: regola(p), data: iso(d), p }; }).filter(Boolean);
    /* uguale a una che c'è già (stesso titolo, stessa regola e, ogni 2 settimane, stessa settimana): la lascio com'è, con le sue eccezioni */
    const resta = new Set(), daCreare = [];
    for (const n of nuove) {
      const v = vecchie.find(s => !resta.has(s.uid) && s.summary.trim().toLowerCase() === n.summary.toLowerCase() && normRegola(s.rrule) === normRegola(n.rrule)
        && (n.p.ogni !== 2 || s.occ.some(o => o.data >= iso(da) && passa({ ...n.p, mesi: null }, daISO(o.data)))));
      if (v) resta.add(v.uid); else daCreare.push(n);
    }
    const chiuse = [];
    for (const s of vecchie.filter(s => !resta.has(s.uid))) { const c = await chiudi(cal, s, domani); if (c) chiuse.push(c); }
    for (const n of daCreare) await creaEvento(cal, n);
    const create = daCreare.length ? (await serie(cal)).filter(s => !vecchie.some(v => v.uid === s.uid)).map(s => s.uid) : [];
    /* scelte della casa: il piano e la raccolta che lo usa */
    const l = JSON.parse(JSON.stringify(LAYOUT));
    l.raccolta = { cal, tipi: W.tipi.map(({ k, n, e, c }) => ({ k, n: n.trim(), e, c })),
      piano: Object.fromEntries(usati().map(x => { const p = W.piano[x.k]; return [x.k, { g: [...p.g].sort(), ogni: p.ogni === 2 ? 2 : 1, ...(p.ogni === 2 ? { parte: p.parte } : {}), ...(p.mesi ? { mesi: p.mesi } : {}) }]; })) };
    if (W.daPacchetto) l.waste = { sensors: [], calendars: [cal], when: {} };   // dal pacchetto al calendario: il pacchetto resta com'è, ma non lo leggo più
    else if (l.waste?.off) delete l.waste;
    else if (Array.isArray(l.waste?.calendars) && !l.waste.calendars.includes(cal)) l.waste.calendars = [...l.waste.calendars, cal];
    else if (!l.waste && !calNomeRifiuti(cal)) { const F = fonti(); l.waste = { sensors: F.sensori.map(s => s.id), calendars: [...F.calendari, cal], when: Object.fromEntries(F.sensori.map(s => [s.id, s.quando])), ...(F.pacchetto ? { pacchetto: true } : {}) }; }
    await saveLayout(l);
    uncache("ev:");
    W.inCorso = false; const nuovo = !vecchie.length; closeSheet(); W = null;
    const msg = !daCreare.length && !chiuse.length ? t("Niente da cambiare: era già così", "Nothing to change: it was already like this")
      : nuovo ? t("Raccolta creata in Home Assistant", "Collection created in Home Assistant") : t("Settimana aggiornata (da domani)", "Week updated (from tomorrow)");
    toast("♻️ " + msg, false, daCreare.length || chiuse.length ? [t("Annulla", "Undo"), () => annulla(cal, create, chiuse, primaLayout)] : null);
  } catch (e) {
    console.warn("nduja raccolta", e);
    let m = String(e?.message || e?.code || e || "").replace(/^\d{3}\s*/, ""); try { m = JSON.parse(m).message || m; } catch {}
    W.errore = m.slice(0, 140) || "?"; W.inCorso = false; render(true);
    setTimeout(() => document.querySelector("#sheet .note1")?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
  }
}
/** «Annulla»: tolgo le ripetizioni nuove e rimetto quelle chiuse dal giorno in cui le avevo chiuse */
async function annulla(cal, create, chiuse, primaLayout) {
  try {
    for (const uid of create) await ws({ type: "calendar/event/delete", entity_id: cal, uid });
    for (const s of chiuse) await creaEvento(cal, { summary: s.summary, rrule: s.rrule, data: s.da, description: s.description });
    const l = JSON.parse(JSON.stringify(LAYOUT));
    for (const k of ["raccolta", "waste"]) { if (primaLayout[k]) l[k] = primaLayout[k]; else delete l[k]; }
    await saveLayout(l); uncache("ev:"); toast("↶ " + t("Come prima", "Back as it was"));
  } catch (e) { toast(t("Non annullato: ", "Not undone: ") + (e.message || e.code || e), true); }
}

/* ---------- eccezioni: un giorno solo ---------- */
let EC = null;
async function caricaGiorno() {
  const { cal, data } = EC;
  try { EC.ev = (await leggi(cal, daISO(data), 1)).filter(e => e.data === data); }
  catch (e) { EC.ev = []; EC.errore = String(e?.message || e).slice(0, 120); }
  render(true);
}
function giorno() {
  const d = daISO(EC.data);
  const L = EC.ev;
  return `<div class="sh-head"><div><h3>♻️ ${esc(lunga(d))}</h3><div class="small muted">${t("Solo questa data: le altre settimane restano come sono.", "Only this date: the other weeks stay as they are.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${!L ? `<div class="small muted">${t("Carico…", "Loading…")}</div>` : !L.length ? `<div class="small muted">${EC.errore ? esc(EC.errore) : t("In questo giorno nel calendario della raccolta non c'è niente.", "There's nothing on this day in the collection calendar.")}</div>`
    : `<div class="stack">${L.map((e, i) => { const x = tipi(e.summary, true)[0] || { c: "#8a8f98", e: "♻️", n: e.summary };
      return `<div class="rc1r"><div class="rc1rh">${chipT(x)}<span class="small muted">${e.rrule ? "🔁 " + t("si ripete", "repeats") : ""}</span></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sm bad" data-act="rcToglie" data-i="${i}">🚫 ${t("Niente ritiro quel giorno", "No pickup that day")}</button>
          <label class="rc1sp"><span>${t("Sposta a", "Move to")}</span><input type="date" id="rc1d${i}" value="${esc(EC.sposta?.[i] || iso(piuGiorni(d, 1)))}" data-chg="rcSpD" data-i="${i}"></label>
          <button class="btn sm" data-act="rcSposta" data-i="${i}">📅 ${t("Sposta", "Move")}</button></div></div>`; }).join("")}</div>`}
    <p class="small muted" style="margin-top:12px">${t("Per cambiare tutte le settimane usa ♻️ Settimana della raccolta.", "To change every week use ♻️ Collection week.")} ${isAdmin() ? `<a data-act="rfImposta" href="#">♻️ ${t("Apri", "Open")}</a>` : ""}</p>`;
}
const evento = (e, data) => ({ summary: e.summary, dtstart: data, dtend: iso(piuGiorni(daISO(data), 1)), ...(e.description ? { description: e.description } : {}) });
CHG.rcSpD = el => { EC.sposta = { ...(EC.sposta || {}), [el.dataset.i]: el.value }; };

Object.assign(ACT, {
  rfImposta: () => { if (!isAdmin()) return; inizia(); openSheet(foglio); },
  rcPasso: el => {
    const v = +el.dataset.v;
    if (v > 0 && W.passo === 1 && !usati().length) return toast(t("Tocca almeno un rifiuto in un giorno", "Tap at least one type on a day"), true);
    if (v > 0 && W.passo === 2) { const muti = usati().filter(x => !primo(W.piano[x.k], oggi12())); if (muti.length) return toast(t("Questi non passano mai: ", "These never come: ") + muti.map(x => x.n).join(", "), true); }
    W.passo = Math.max(0, Math.min(3, W.passo + v)); W.errore = ""; render(true);
    document.getElementById("sheet")?.scrollTo?.({ top: 0 });
  },
  rcCal: el => { W.cal = el.dataset.id; render(); },
  rcAltri: () => { W.altri = true; render(); },
  rcUsaPac: async () => {
    /* il pacchetto come fonte: in automatico lo trovo già; con le fonti scelte a mano lo aggiungo */
    const l = JSON.parse(JSON.stringify(LAYOUT)), prima = LAYOUT.waste;
    if (l.waste?.off) delete l.waste; else if (l.waste) l.waste.pacchetto = true;
    try { await saveLayout(l); closeSheet(); W = null;
      toast("♻️ " + t("Uso i testi dei giorni", "Using the day texts"), false, [t("Annulla", "Undo"), () => { const m = JSON.parse(JSON.stringify(LAYOUT)); if (prima) m.waste = prima; else delete m.waste; saveLayout(m).catch(() => {}); }]); }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
  },
  rcDaPac: () => { daPacchetto(); W.passo = 1; render(true); },
  rcTipo: el => { const p = W.piano[el.dataset.k], g = +el.dataset.g, i = p.g.indexOf(g); i < 0 ? p.g.push(g) : p.g.splice(i, 1); render(); },
  rcNomi: () => { W.nomi = !W.nomi; render(); },
  rcC: el => { const x = W.tipi.find(y => y.k === el.dataset.k); if (x) x.c = el.dataset.v; render(); },
  rcAgg: () => { const k = "t" + Date.now().toString(36); W.tipi.push({ k, n: t("Ingombranti", "Bulky waste"), e: "🛋️", c: COLORI[W.tipi.length % COLORI.length] }); W.piano[k] = pianoVuoto(); render(); },
  rcVia: el => { const k = el.dataset.k; W.tipi = W.tipi.filter(x => x.k !== k); delete W.piano[k]; render(); },
  rcOgni: el => { W.piano[el.dataset.k].ogni = +el.dataset.v; render(); },
  rcParte: el => { W.piano[el.dataset.k].parte = el.dataset.v; render(); },
  rcSalva: () => salva(),
  rcApriHA: () => apriHA("/config/integrations/dashboard/add?domain=local_calendar"),
  /* eccezioni */
  rfGiorno: el => { const cal = LAYOUT.raccolta?.cal; if (!cal || !S[cal] || !el.dataset.d) return; EC = { cal, data: el.dataset.d, ev: null }; openSheet(giorno); caricaGiorno(); },
  rcToglie: async el => {
    const e = EC?.ev?.[+el.dataset.i]; if (!e) return;
    if (!sicuro(el, t("Tocca ancora per togliere", "Tap again to remove"))) return;
    try {
      await ws({ type: "calendar/event/delete", entity_id: EC.cal, uid: e.uid, ...(e.recurrence_id ? { recurrence_id: e.recurrence_id } : {}) });
      uncache("ev:"); toast("🚫 " + e.summary + " · " + corta(daISO(EC.data))); closeSheet();
    } catch (x) { toast(t("Non riuscito: ", "Failed: ") + (x.message || x.code || x), true); }
  },
  rcSposta: async el => {
    const i = +el.dataset.i, e = EC?.ev?.[i], a = document.getElementById("rc1d" + i)?.value || EC.sposta?.[i];
    if (!e || !/^\d{4}-\d\d-\d\d$/.test(a || "")) return toast(t("Scegli il giorno", "Pick the day"), true);
    if (a === EC.data) return toast(t("È lo stesso giorno", "It's the same day"), true);
    const cal = EC.cal, da = EC.data, rid = e.recurrence_id ? { recurrence_id: e.recurrence_id } : {};
    try {
      await ws({ type: "calendar/event/update", entity_id: cal, uid: e.uid, ...rid, event: evento(e, a) });
      uncache("ev:"); closeSheet();
      toast("📅 " + e.summary + ": " + corta(daISO(a)), false, [t("Annulla", "Undo"), () => ws({ type: "calendar/event/update", entity_id: cal, uid: e.uid, ...rid, event: evento(e, da) })
        .then(() => { uncache("ev:"); render(); toast("↶ " + t("Come prima", "Back as it was")); }).catch(x => toast(t("Non annullato: ", "Not undone: ") + (x.message || x.code || x), true))]);
    } catch (x) { toast(t("Non riuscito: ", "Failed: ") + (x.message || x.code || x), true); }
  },
});
Object.assign(CHG, {
  rcE: el => { const x = W.tipi.find(y => y.k === el.dataset.k); if (x) x.e = el.value.trim() || "♻️"; render(); },
  rcN: el => { const x = W.tipi.find(y => y.k === el.dataset.k), v = el.value.trim(); if (!x) return;
    if (!v) { el.value = x.n; return; }
    if (W.tipi.some(y => y !== x && y.n.trim().toLowerCase() === v.toLowerCase())) { el.value = x.n; return toast(t("C'è già un tipo con questo nome", "There's already a type with this name"), true); }
    x.n = v; render(); },
  rcMesi: el => { W.piano[el.dataset.k].mesi = el.checked ? [4, 10] : null; render(); },
  rcMese: el => { const p = W.piano[el.dataset.k]; p.mesi = [...p.mesi]; p.mesi[+el.dataset.i] = +el.value; render(); },
});

/* «✨ Cosa puoi aggiungere» (aggiungi.js): la raccolta, quando non c'è nessuna fonte */
AGGIUNGI.raccolta = { title: () => t("Raccolta differenziata", "Waste collection"), icon: "♻️", tipo: () => t("Scheda della Home", "Home card"), ord: 40.2,
  richiede: {
    cosa: t("Cosa esporre stasera e i prossimi ritiri, in Home, sul salvaschermo e negli Avvisi, con il promemoria della sera prima.", "What to put out tonight and the next pickups, on Home, the screensaver and the alerts, with an evening-before reminder."),
    serve: t("Un calendario della raccolta: la plancia lo crea per te in pochi tocchi (cosa passa ogni giorno, ogni quanto).", "A collection calendar: the dashboard creates it for you in a few taps (what's collected each day, how often)."),
    passi: [t("Premi «Imposta la raccolta» e tocca cosa passa ogni giorno della settimana.", "Press «Set up collection» and tap what's collected each day of the week."),
      t("Oppure, se il tuo comune c'è, installa Waste Collection Schedule: le date arrivano da sole.", "Or, if your town is supported, install Waste Collection Schedule: the dates arrive by themselves.")],
    link: [["Waste Collection Schedule", linkHacs("mampfes", "hacs_waste_collection_schedule")]],
    scegli: ["rfImposta", t("Imposta la raccolta", "Set up collection")],
    anteprima: [["🧴", t("Stasera esponi", "Put out tonight"), t("Plastica e metalli", "Plastic and cans")], ["📦", t("Giovedì", "Thursday"), t("Carta", "Paper")]],
    quando: t("Appena salvi, la scheda «Raccolta differenziata» compare nella Home.", "As soon as you save, the «Waste collection» card shows up on Home."),
    manca: () => !haRaccolta() && modoRaccolta() !== "off",
  } };
