/* Impostazioni: il wizard per scegliere cosa mostrare nella plancia.
   Si parte da tutto acceso e si toglie quello che non serve; le scelte si salvano in Home Assistant
   (valgono su tutti i dispositivi) e solo un amministratore può cambiarle.
   Dalla 0.8.53 la pagina è un elenco corto: una riga per sezione (SEZIONI), se ne apre una alla volta e in alto si cerca dentro tutte.
   Per aprirne una da un'altra pagina: data-act="impVai" data-v="<chiave>" (o VISTE.impVai(chiave)). */
import { scegli, isTemp, isHum, cambia } from "../edit.js";
import { TRASCINA, riordina } from "../trascina.js";
import { ssMin, ssVoce } from "../salvaschermo.js";
import { aspettoCard } from "../sfondi.js";
import { schedeHome } from "./home.js";
import { controllaCard } from "../controlla.js";
import { assistenteCard } from "../assistente.js";
import { aggiungiCard } from "../aggiungi.js";
import { manualeCard } from "../manuale.js";
import { copiaPrima, copieCard } from "../copie.js";
import { backupCard } from "../backup.js";
import { casaRicarica } from "../casa.js";
import { segnalaCard } from "../segnala.js";
import { schedeGrandi } from "../oggetti.js";
import { dimTesto, contrastoAlto } from "../leggibilita.js";
import { esitoMisura, fpsMisurati, sogliaFps } from "../fluido.js";
import { S, UI, AREAS, FLOORS, REG, ACT, CHG, LAYOUT, PAGES, HOOKS, VISTE, t, LOC, esc, nm, ok, attr, allEnts, shortName, climateSensors,
  saveLayout, mettiLayout, render, toast, go, page, ws, openSheet, isAdmin, deviceClass, HVAC, manualKind, excluded, tecnica, tema, navMode, chiosco, sGet, sSet, sDel, grafica, leggera, applyTheme, ESEMPIO, motoScelta, menoMoto, barraPos, barraDim, edPos, edPosAuto, edConferma, puoModificare, visible } from "../core.js";
import { scorriAcceso } from "../scorri.js";
import { avvisoDoppie } from "../stanze.js";
import { avvioCard } from "../avvio.js";
import { appNotificheCard } from "../appnotifiche.js";
import { labCard, labPiede } from "../laboratorio.js";

const DEV = ["cover", "switch", "fan", "lock", "media_player", "humidifier", "vacuum", "siren", "valve"];
const OPEN = ["door", "window", "opening", "garage_door"];
const W = { step: 0, d: null, ripreso: false, inCima: false, copia: false };   // copia: copia di sicurezza già fatta in questa procedura
const BASE = () => ({ mode: "auto", hiddenAreas: [], areaOrder: [], exclude: [], include: [], sensors: {}, pages: {}, weather: null });
const draft = () => {
  if (!W.d) W.d = JSON.parse(JSON.stringify({ ...BASE(), ...LAYOUT }));
  return W.d;
};
/* bozza della procedura guidata: resta su questo dispositivo finché non salvi o annulli,
   così se chiudi la plancia a metà riparti dal passo in cui eri */
const BOZZA = "wizard";
function salvaBozza() { if (W.d) sSet(BOZZA, JSON.stringify({ step: W.step, d: W.d, ts: Date.now() })); }
export function cancellaBozza() { sDel(BOZZA); W.ripreso = false; W.inCima = false; }
export function bozza() { try { const b = JSON.parse(sGet(BOZZA) || "null"); return b && b.d && Date.now() - (b.ts || 0) < 30 * 864e5 ? b : null; } catch { return null; } }
(() => { const b = bozza(); if (b) { W.d = b.d; W.step = Math.max(0, Math.min(7, +b.step || 0)); W.ripreso = true; W.inCima = true; } })();
const PASSI = () => [t("Inizio", "Start"), t("Stanze", "Rooms"), t("Luci", "Lights"), t("Clima", "Climate"), t("Dispositivi", "Devices"), t("Casa", "Home"), t("Pagine", "Pages"), t("Fine", "Done")];

/* ---------- aiuti ---------- */
const areaDi = id => REG[id]?.area && AREAS[REG[id].area] ? REG[id].area : "_";
const visibile = a => a === "_" || !draft().hiddenAreas.includes(a);
function stanzeOrdinate() {
  const d = draft(), fl = f => FLOORS[f]?.level ?? 99, pos = a => { const i = d.areaOrder.indexOf(a); return i < 0 ? 999 : i; };
  return Object.keys(AREAS).sort((a, b) => fl(AREAS[a].floor) - fl(AREAS[b].floor) || pos(a) - pos(b) || AREAS[a].name.localeCompare(AREAS[b].name, LOC));
}
const statoBreve = id => { const s = S[id]; if (!s) return ""; if (!ok(id)) return t("non raggiungibile", "unavailable"); if (id.startsWith("climate.")) return HVAC()[s.state] || s.state; return s.state === "on" ? t("acceso", "on") : s.state === "off" ? t("spento", "off") : esc(s.state) + (attr(id, "unit_of_measurement") ? " " + esc(attr(id, "unit_of_measurement")) : ""); };
const manuale = id => draft().mode === "manual" && manualKind(id);
const acceso = id => manuale(id) ? draft().include.includes(id) : !draft().exclude.includes(id);
function riga(id) {
  const on = acceso(id);
  return `<button class="ck1 ${on ? "on" : ""}" data-act="wzX" data-id="${id}"><span class="bx"></span><span class="tx"><b>${esc(shortName(id))}</b><small>${esc(id)}</small></span><span class="st">${statoBreve(id)}</span></button>`;
}
/** elenco per stanza con «tutti / nessuno» */
function perStanza(ids, vuoto) {
  ids = ids.filter(id => !tecnica(id) || (draft().show || []).includes(id));   // browser_mod e Fully Kiosk: solo con ＋ nelle pagine (core.js, 0.8.9.1)
  if (!ids.length) return `<div class="small muted">${vuoto}</div>`;
  const g = {}; ids.forEach(id => (g[areaDi(id)] = g[areaDi(id)] || []).push(id));
  const ord = [...stanzeOrdinate().filter(a => g[a] && visibile(a)), ...(g._ ? ["_"] : [])];
  const nascoste = Object.keys(g).filter(a => a !== "_" && !visibile(a)).length;
  return ord.map(a => `<div class="wg1"><div class="row between"><b>${esc(a === "_" ? t("Senza stanza", "No room") : AREAS[a].name)}</b>
      <span class="row" style="gap:6px"><button class="btn sm" data-act="wzAll" data-v="1" data-ids="${g[a].join(",")}">${t("Tutti", "All")}</button><button class="btn sm" data-act="wzAll" data-v="0" data-ids="${g[a].join(",")}">${t("Nessuno", "None")}</button></span></div>
      <div class="cks1">${g[a].sort((x, y) => shortName(x).localeCompare(shortName(y), LOC)).map(riga).join("")}</div></div>`).join("")
    + (nascoste ? `<div class="small muted" style="margin-top:8px">${t(`${nascoste} stanze nascoste non sono elencate.`, `${nascoste} hidden rooms are not listed.`)}</div>` : "");
}

/* «Salta per ora»: rimetto questo passo com'era prima e vado avanti */
const OPEN_ID = id => id.startsWith("binary_sensor.") && OPEN.includes(deviceClass(id));
const DEL_PASSO = [null,
  null,
  id => id.startsWith("light."),
  id => id.startsWith("climate."),
  id => DEV.some(d => id.startsWith(d + ".")) || OPEN_ID(id),
  id => id.startsWith("person.") || id.startsWith("scene."),
  null, null];
function salta(step) {
  const d = draft(), L = { ...BASE(), ...JSON.parse(JSON.stringify(LAYOUT)) }, f = DEL_PASSO[step];
  if (step === 1) { d.hiddenAreas = L.hiddenAreas; d.areaOrder = L.areaOrder; }
  if (f) for (const k of ["include", "exclude"]) d[k] = [...d[k].filter(id => !f(id)), ...(L[k] || []).filter(f)];
  if (step === 3) d.sensors = L.sensors;
  if (step === 5) d.weather = L.weather;
  if (step === 6) d.pages = L.pages;
}

/* ---------- passi ---------- */
function passoInizio() {
  const n = d => allEnts(d).length;
  return `<div class="wz-h"><span>🌶️</span><div><h3>${t("Configuriamo la plancia", "Let's set up your dashboard")}</h3><p>${t("Ho trovato tutto questo in casa tua. Nei prossimi passi tieni acceso quello che vuoi vedere e spegni il resto: puoi tornare qui quando vuoi.", "This is what I found in your home. In the next steps keep on what you want to see and switch off the rest: you can come back any time.")}</p></div></div>
    <div class="wz-n">${[[Object.keys(AREAS).length, t("stanze", "rooms")], [n("light"), t("luci", "lights")], [n("climate"), t("termostati", "thermostats")], [DEV.reduce((s, d) => s + n(d), 0), t("dispositivi", "devices")], [n("person"), t("persone", "people")], [n("scene"), t("scene", "scenes")]]
      .map(([v, k]) => `<div><b>${v}</b><small>${k}</small></div>`).join("")}</div>
    <h4 class="wz-s">${t("Modalità", "Mode")}</h4>
    <div class="seg" style="max-width:520px">${[["auto", "✨ " + t("Automatica", "Automatic")], ["manual", "🛠️ " + t("Manuale", "Manual")]].map(([k, n]) => `<button class="${draft().mode === k ? "act" : ""}" data-act="wzMode" data-v="${k}">${n}</button>`).join("")}</div>
    <p class="small muted" style="margin-top:8px">${draft().mode === "manual" ? t("Manuale: si vede solo quello che accendi tu nei prossimi passi (o con ＋ Aggiungi nelle pagine).", "Manual: only what you switch on in the next steps (or add with ＋ Add on the pages) is shown.") : t("Automatica: si vede tutto quello che trovo, tranne quello che spegni.", "Automatic: everything I find is shown, except what you switch off.")}</p>
    ${!Object.keys(AREAS).length ? `<div class="note1">${t("Non ci sono aree in Home Assistant: creale in Impostazioni → Aree e assegna i dispositivi, la plancia funziona molto meglio.", "There are no areas in Home Assistant: create them in Settings → Areas and assign your devices, the dashboard works much better.")}</div>` : ""}`;
}
function passoStanze() {
  const d = draft(), A = stanzeOrdinate();
  if (!A.length) return `<div class="small muted">${t("Nessuna stanza.", "No rooms.")}</div>`;
  /* le stanze di ogni piano in un elenco a sé: si trascinano (o ▲▼) solo dentro il loro piano */
  const piani = [...new Set(A.map(a => AREAS[a].floor || ""))];
  const riga = a => { const on = !d.hiddenAreas.includes(a), n = Object.keys(S).filter(id => REG[id]?.area === a).length;
    return `<div class="ck1 ar ${on ? "on" : ""}" data-tri="${a}"><button class="ckb" data-act="wzA" data-id="${a}"><span class="bx"></span><span class="tx"><b>${esc(AREAS[a].name)}</b><small>${n} ${t("entità", "entities")}</small></span></button>
      <span class="row" style="gap:4px"><button class="btn sm" data-act="wzMove" data-id="${a}" data-v="-1" aria-label="${t("Sposta su", "Move up")}">▲</button><button class="btn sm" data-act="wzMove" data-id="${a}" data-v="1" aria-label="${t("Sposta giù", "Move down")}">▼</button></span></div>`; };
  return avvisoDoppie() + `<p class="wz-p">${t("Scegli le stanze da mostrare e trascinale nell'ordine che preferisci (o usa ▲▼). Le stanze nascoste spariscono da tutte le pagine, con i loro dispositivi.", "Choose which rooms to show and drag them into your order (or use ▲▼). Hidden rooms disappear from every page, with their devices.")}</p>`
    + piani.map(f => `${piani.length > 1 || f ? `<div class="fl1">${esc(FLOORS[f]?.name || t("Senza piano", "No floor"))}</div>` : ""}<div class="wz1st" data-tr="wzstanze" data-trc="${esc(f)}">${A.filter(a => (AREAS[a].floor || "") === f).map(riga).join("")}</div>`).join("");
}
/* trascina le stanze nel wizard: cambia la bozza (si salva alla fine del wizard, come ▲▼); «Annulla» la rimette com'era */
TRASCINA.wzstanze = { attivo: () => isAdmin(), gruppo: true, nome: a => AREAS[a]?.name || a,
  puo: (da, a) => da === a || t("Le stanze si spostano solo nel loro piano: il piano si cambia in Home Assistant (Impostazioni → Aree).", "Rooms move only within their floor: the floor is set in Home Assistant (Settings → Areas)."),
  salva: ({ ids }) => { const d = draft(), prima = [...(d.areaOrder || [])]; d.areaOrder = riordina(stanzeOrdinate(), ids); render(); return () => { draft().areaOrder = prima; render(); }; } };
const passoLuci = () => `<p class="wz-p">${draft().mode === "manual" ? t("Tocca le luci che vuoi nella plancia: diventano verdi.", "Tap the lights you want on the dashboard: they turn green.") : t("Spegni le luci che non vuoi vedere (per esempio i doppioni dei gruppi o le luci tecniche).", "Switch off the lights you don't want to see (for example group duplicates or technical lights).")}</p>` + perStanza(allEnts("light"), t("Nessuna luce.", "No lights."));
function passoClima() {
  const d = draft();
  const voce = (a, k) => { const v = d.sensors[a]?.[k] || "";
    return `<button class="btn sm sns2" data-act="wzSensorPick" data-id="${a}" data-k="${k}">${k === "temp" ? "🌡️" : "💧"} ${v === "none" ? t("nessuno", "none") : v && S[v] ? esc(shortName(v)) + ` <small>${esc(S[v].state)}${esc(attr(v, "unit_of_measurement") || "")}</small>` : t("Automatico", "Automatic")} ›</button>`; };
  const stanze = stanzeOrdinate().filter(a => visibile(a));
  return `<p class="wz-p">${t("Termostati e condizionatori da mostrare.", "Thermostats and air conditioners to show.")}</p>${perStanza(allEnts("climate"), t("Nessun termostato.", "No thermostats."))}
    ${stanze.length ? `<h4 class="wz-s">${t("Temperatura e umidità di ogni stanza", "Temperature and humidity of each room")}</h4><p class="wz-p">${t("Tocca per scegliere il sensore: puoi prendere qualsiasi sensore della casa, anche di un'altra stanza.", "Tap to choose the sensor: you can pick any sensor in the house, even from another room.")}</p>
      <div class="sns1">${stanze.map(a => `<div><b>${esc(AREAS[a].name)}</b>${voce(a, "temp")}${voce(a, "hum")}</div>`).join("")}</div>` : ""}`;
}
const passoDispositivi = () => `<p class="wz-p">${t("Tapparelle, prese, ventilatori, TV e serrature che compaiono nelle stanze.", "Covers, plugs, fans, TVs and locks shown in the rooms.")}</p>${perStanza(DEV.flatMap(d => allEnts(d)), t("Nessun dispositivo.", "No devices."))}
  <h4 class="wz-s">${t("Porte e finestre", "Doors and windows")}</h4>${perStanza(allEnts("binary_sensor", id => OPEN.includes(deviceClass(id))), t("Nessun sensore di porte o finestre.", "No door or window sensors."))}`;
function passoCasa() {
  const d = draft(), W2 = allEnts("weather"), P = allEnts("person"), SC = allEnts("scene");
  return `${W2.length ? `<h4 class="wz-s" style="margin-top:0">${t("Meteo", "Weather")}</h4><select data-chg="wzWeather" class="wz-sel"><option value="">${t("Automatico", "Automatic")}</option>${W2.map(id => `<option value="${id}" ${d.weather === id ? "selected" : ""}>${esc(nm(id))}</option>`).join("")}</select>` : ""}
    ${P.length ? `<h4 class="wz-s">${t("Persone", "People")}</h4><div class="cks1">${P.map(riga).join("")}</div>` : ""}
    ${SC.length ? `<h4 class="wz-s">${t("Scene nella Home", "Scenes on Home")}</h4><div class="cks1">${SC.map(riga).join("")}</div>` : ""}
    <h4 class="wz-s">${t("Altro nella Home", "More on Home")}</h4>${personalizza()}
    ${!W2.length && !P.length && !SC.length ? `<div class="small muted">${t("Niente da scegliere qui.", "Nothing to choose here.")}</div>` : ""}`;
}
function passoPagine() {
  const d = draft(), L = Object.keys(PAGES).filter(k => !["home", "impostazioni", "aggiungi"].includes(k) && PAGES[k].show()).sort((a, b) => PAGES[a].order - PAGES[b].order);
  return `<p class="wz-p">${t("Le pagine che compaiono nel menu. La Home e le Impostazioni ci sono sempre.", "Pages shown in the menu. Home and Settings are always there.")}</p>
    <div class="cks1">${L.filter(k => !k.startsWith("c_")).map(k => `<button class="ck1 ${d.pages[k] !== false ? "on" : ""}" data-act="wzPage" data-id="${k}"><span class="bx"></span><span class="tx"><b>${PAGES[k].icon} ${esc(PAGES[k].title)}</b></span></button>`).join("")}</div>
    <h4 class="wz-s">${t("Le tue pagine", "Your pages")}</h4>
    <p class="wz-p">${t("Crea pagine tue (Giardino, Ufficio, Bambini…) e mettici dentro quello che vuoi con ✏️ Modifica → ＋ Aggiungi.", "Create your own pages (Garden, Office, Kids…) and put anything in them with ✏️ Edit → ＋ Add.")}</p>
    <div class="cks1">${(LAYOUT.customPages || []).map(p => `<button class="ck1 on" data-act="go" data-id="c_${p.id}"><span class="tx"><b>${esc(p.icon)} ${esc(p.title)}</b><small>${p.items.length} ${t("elementi", "items")}</small></span><span class="st">›</span></button>`).join("")}
      <button class="add1" data-act="edNewPage"><span>＋</span>${t("Nuova pagina", "New page")}</button></div>`;
}
function passoFine() {
  const d = draft(), tolte = d.mode === "manual" ? d.include.filter(id => S[id] && (!tecnica(id) || (d.show || []).includes(id))).length : d.exclude.filter(id => S[id]).length;
  return `<div class="wz-h"><span>✅</span><div><h3>${t("Tutto pronto", "All set")}</h3><p>${t(`Modalità ${d.mode === "manual" ? "manuale" : "automatica"} · stanze nascoste: ${d.hiddenAreas.length} · elementi ${d.mode === "manual" ? "scelti" : "tolti"}: ${tolte}. Premi «Salva»: le scelte valgono su tutti i tablet e telefoni. Per cambiarle torna in ⚙️ Impostazioni.`, `${d.mode === "manual" ? "Manual" : "Automatic"} mode · hidden rooms: ${d.hiddenAreas.length} · items ${d.mode === "manual" ? "chosen" : "removed"}: ${tolte}. Press «Save»: your choices apply to every tablet and phone. To change them come back to ⚙️ Settings.`)}</p></div></div>
    <button class="btn sm" data-act="wzReset" style="margin-top:10px">↺ ${t("Annulla le scelte di questi passi", "Undo the choices in these steps")}</button>`;
}

/* scorciatoie per tutto quello che si può personalizzare */
function personalizza() {
  const b = (act, ic, n, s, id = "") => `<button class="li" data-act="${act}" ${id ? `data-id="${id}"` : ""}><span class="ic">${ic}</span><div class="tx"><b>${n}</b><span>${s}</span></div><span class="st">›</span></button>`;
  return `<div class="stack">
    ${b("goEdit", "🏠", t("Home: schede, ordine, stanze", "Home: cards, order, rooms"), t("Apre la Home in modifica: trascina schede e stanze (o ▲▼), nascondi, ✏️ sulle stanze e sui sensori", "Opens Home in edit mode: drag cards and rooms (or ▲▼), hide, ✏️ rooms and sensors"), "home")}
    ${b("rsCfg", "✨", t("Riassunto della casa", "Home summary"), t("Poche righe sulla casa scritte dalla tua IA (Gemini, OpenAI…) o un testo che hai già; orari e argomenti", "A few lines about the home written by your AI (Gemini, OpenAI…) or a text you already have; times and topics"))}
    ${b("wxEdit", "🌤️", t("Meteo", "Weather"), t("Da dove prendo il meteo", "Weather source"))}
    ${b("rfEdit", "♻️", t("Raccolta differenziata", "Waste collection"), t("Sensori e calendari dei ritiri", "Pickup sensors and calendars"))}
    ${b("calEdit", "📅", t("Calendari", "Calendars"), t("Quali calendari mostrare", "Which calendars to show"))}
    ${b("sqEdit", "⚽", t("La mia squadra", "My team"), t("Le squadre che segui: Team Tracker, Calcio Live o un calendario", "The teams you follow: Team Tracker, Calcio Live or a calendar"))}
    ${b("f1Edit", "🏎️", "Formula 1", t("F1 Sensor, un calendario o Team Tracker; pilota e team preferiti", "F1 Sensor, a calendar or Team Tracker; favourite driver and team"))}
    ${b("natCfg", "🎄", t("Natale", "Christmas"), t("Il periodo di festa e quando compare la pagina delle luci; aprila per prepararla", "The festive season and when the lights page shows up; open it to get it ready"))}
    ${b("cfgExport", "⬇️", t("Esporta le impostazioni", "Export settings"), t("Scarica un file con tutte le scelte della plancia (backup o per un altro Home Assistant)", "Download a file with every dashboard choice (backup or another Home Assistant)"))}
    ${b("cfgImport", "⬆️", t("Importa le impostazioni", "Import settings"), t("Carica un file esportato prima: sostituisce le scelte attuali", "Load a previously exported file: replaces the current choices"))}
  </div>`;
}

/* scelte di questo tablet o telefono (non toccano gli altri dispositivi), a gruppi: tema, avvio, menu, salvaschermo, grafica (0.8.53) */
function dispositivo(quale) {
  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}">${n}</button>`).join("")}</div>`;
  const G = {
  tema: () => `<div><b>${t("Tema", "Theme")}</b>${seg("themeSet", tema(), [["auto", "◐ " + t("Automatico", "Auto")], ["light", "☀︎ " + t("Chiaro", "Light")], ["dark", "☾ " + t("Scuro", "Dark")]])}</div>
    <div class="dev1l"><b>🔠 ${t("Leggibilità", "Readability")}</b>
      <span class="small">${t("Dimensione del testo", "Text size")}</span>${seg("txSet", dimTesto(), [["0", t("Normale", "Normal")], ["1", t("Grande", "Large")], ["2", t("Molto grande", "Extra large")]])}
      <small class="muted">${t("Ingrandisce testi, icone e tasti (+15% o +30%); i disegni restano come sono.", "Enlarges text, icons and buttons (+15% or +30%); drawings stay as they are.")}</small>
      <span class="small">${t("Contrasto alto", "High contrast")}</span>${seg("hcSet", contrastoAlto() ? "1" : "0", [["0", t("Spento", "Off")], ["1", "◑ " + t("Acceso", "On")]])}
      <small class="muted">${t("Testi pieni al posto di quelli grigi, bordi ben visibili sulle schede e un velo più coprente sotto il vetro, nel tema chiaro e in quello scuro.", "Solid text instead of grey, clearly visible card borders and a more opaque veil under the glass, in both light and dark themes.")}</small>
      <span class="small">${t("Movimento ridotto", "Reduced motion")}</span>${seg("rmSet", motoScelta(), [["auto", t("Come il sistema", "Like the system")], ["1", "🐢 " + t("Sempre", "Always")]])}
      <small class="muted">${t("Niente animazioni decorative (sfondi che si muovono, effetti, transizioni). «Come il sistema» lo accende da solo se il telefono o il computer chiede di ridurre il movimento", "No decorative animations (moving backgrounds, effects, transitions). «Like the system» turns it on by itself if the phone or computer asks to reduce motion")}: ${menoMoto() ? t("ora è attivo.", "now on.") : t("ora è spento.", "now off.")}</small></div>`,
  avvio: () => `<div><b>${t("Pagina iniziale", "Start page")}</b>${seg("startSet", ["home", "colpo"].includes(sGet("start")) ? sGet("start") : "", [["", t("L'ultima aperta", "The last one")], ["home", "🏠 Home"], ["colpo", "👁️ " + t("Colpo d'occhio", "At a glance")]])}
      <small class="muted">${t("Cosa compare quando apri la plancia su questo dispositivo. «Colpo d'occhio» è l'ideale per il tablet a muro: le tue cose più importanti, grandi.", "What shows when you open the dashboard on this device. «At a glance» is ideal for a wall tablet: your most important things, big.")}</small></div>
    <div><b>👋 ${t("Saluto della Home", "Home greeting")}</b>${seg("salQui", ["p", "m", "g"].includes(sGet("salMis")) ? sGet("salMis") : "", [["", "🏠 " + t("Come la casa", "Like the home")], ["p", t("Piccolo", "Small")], ["m", t("Medio", "Medium")], ["g", t("Grande", "Large")]])}
      <small class="muted">${t("Quanto è grande il saluto con l'orologio su questo dispositivo: per esempio Grande sul tablet a muro, Piccolo sul telefono. «Come la casa» usa la scelta fatta in ✏️ Modifica → ⚙️ del saluto.", "How big the greeting with the clock is on this device: for example Large on the wall tablet, Small on the phone. «Like the home» uses the choice made in ✏️ Edit → the greeting's ⚙️.")}</small></div>
    <div><b>${t("Apri gli oggetti come schede grandi", "Open objects as big cards")}</b>${seg("ogSet", schedeGrandi() ? "1" : "0", [["1", "🖼️ " + t("Schede grandi", "Big cards")], ["0", t("Pannelli di prima", "Previous panels")]])}
      <small class="muted">${t("Toccando cancello, porta con serratura, robot, clima, elettrodomestico, cassa o TV si apre la sua scheda grande: il disegno che si muove con lo stato vero, una frase come se parlasse e i comandi più usati. «Pannelli di prima»: tutto come prima. Le frasi si spengono in 🎨 Aspetto.", "Tapping a gate, a door lock, the vacuum, a climate device, an appliance, a speaker or a TV opens its big card: the drawing moving with the real state, a sentence as if it were talking and the most used controls. «Previous panels»: everything as before. Sentences can be turned off in 🎨 Appearance.")}</small></div>`,
  menu: () => `${window.NDUJA_APP ? "" : `<div><b>🧭 ${t("Cambia plancia", "Switch dashboard")}</b>${seg("planceSet", sGet("plance") === "0" ? "0" : "1", [["1", t("Visibile", "Visible")], ["0", t("Nascosto", "Hidden")]])}
      <small class="muted">${t("Il pulsante 🧭 in alto apre l'elenco delle altre plance di Home Assistant (Panoramica, Mappa, Energia…) e ci va senza ricaricare, anche nell'app.", "The 🧭 button at the top opens the list of Home Assistant's other dashboards (Overview, Map, Energy…) and goes there without reloading, in the app too.")}</small></div>`}
    <div><b>${t("Barra di navigazione", "Navigation bar")}</b>${seg("navMode", navMode(), [["fixed", t("Sempre visibile", "Always visible")], ["auto", t("A scomparsa", "Auto-hide")]])}
      <small class="muted">${t("A scomparsa: compare avvicinandoti al bordo, toccando la linguetta o scorrendo verso l'alto.", "Auto-hide: it appears when you move to the edge, tap the handle or scroll up.")}</small></div>
    ${modificaCard()}
    <div><b>👆 ${t("Scorri tra le pagine col dito", "Swipe between pages")}</b>${seg("scorriSet", scorriAcceso() ? "1" : "0", [["1", t("Acceso", "On")], ["0", t("Spento", "Off")]])}
      <small class="muted">${t("Scorri verso sinistra per la pagina successiva del menu, verso destra per la precedente. Sul PC anche con il trackpad (due dita) e con le frecce ← →. Se non scegli: acceso su telefono e tablet, spento sul PC con il mouse.", "Swipe left for the next page in the menu, right for the previous one. On a PC also with the trackpad (two fingers) and the ← → keys. If you don't choose: on for phones and tablets, off for a PC with a mouse.")}</small></div>
    ${barraCard()}`,
  salvaschermo: () => `<div><b>${t("Salvaschermo", "Screensaver")}</b>${seg("ssMin", String(ssMin()), [["0", t("Spento", "Off")], ["1", "1 min"], ["5", "5 min"], ["10", "10 min"], ["30", "30 min"]])}
      ${ssMin() ? ssVoce() : ""}
      <small class="muted">${t("Dopo qualche minuto senza tocchi: orologio, analogico, cielo vivo, fotovoltaico, consumi, meteo, la giornata, la tua casa, un minimal per la notte, le tue foto o uno sfondo animato; oppure «Automatico» o «Alterna». Si sveglia al tocco.", "After a few minutes without touches: clock, analog, live sky, solar, energy use, weather, your day, your home, a night minimal, your photos or an animated background; or «Automatic» or «Rotate». Wakes on touch.")}</small></div>`,
  grafica: () => `<div><b>${t("Grafica", "Graphics")}</b>${seg("liteSet", grafica(), [["auto", t("Automatica", "Auto")], ["1", "⚡ " + t("Leggera", "Light")], ["0", "✨ " + t("Completa", "Full")]])}
      <small class="muted">${t("Leggera: senza effetto vetro sfocato e con lo sfondo fermo (anche quelli animati, salvo che tu scelga altrimenti in 🎨 Aspetto), molto più fluida su tablet Android e Fully Kiosk. «Automatica» la accende da sola sui dispositivi Android e su quelli dove misura che la plancia va a scatti.", "Light: no blurred glass and a still background (animated ones too, unless you choose otherwise in 🎨 Appearance), much smoother on Android tablets and Fully Kiosk. «Auto» turns it on by itself on Android devices and wherever it measures that the dashboard stutters.")}${leggera() ? " ✓ " + t("Ora è attiva.", "Now on.") : ""}</small>
      ${graficaMisura()}</div>
    <div><b>${t("Modalità chiosco", "Kiosk mode")}</b>${seg("kioskSet", chiosco() ? "1" : "0", [["0", t("Spenta", "Off")], ["1", "🖥️ " + t("Attiva", "On")]])}
      <small class="muted">${t("Nasconde la barra laterale e l'intestazione di Home Assistant su questo dispositivo, a ogni apertura. Il pulsante ⛶ in alto mette a tutto schermo (dove il browser lo permette).", "Hides Home Assistant's sidebar and header on this device, every time. The ⛶ button at the top goes full screen (where the browser allows it).")}</small></div>` };
  return `<section class="card dev1"><div class="dev1g">${G[quale]()}</div></section>`;
}
/** ✏️ dove sta il pulsante Modifica su questo dispositivo, con la conferma facoltativa (0.8.3, #5) */
function modificaCard() {
  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}">${n}</button>`).join("")}</div>`;
  const pag = visible().filter(k => puoModificare(PAGES[k])), auto = !["cima", "menu", "nascosto"].includes(sGet("edPos"));
  return `<div><b>✏️ ${t("Pulsante «Modifica»", "«Edit» button")}</b>${seg("edPosSet", edPos(), [["cima", t("In cima alla pagina", "At the top of the page")], ["menu", "☰ " + t("Nel menu", "In the menu")], ["nascosto", "🙈 " + t("Nascosto", "Hidden")]])}
      <small class="muted">${t("Per non entrare in Modifica per sbaglio: «Nel menu» lo mette in fondo al menu delle pagine (sul telefono in «☰ Altro»); «Nascosto» lo toglie, e si entra da qui sotto o tenendo premuto il titolo della pagina.", "To avoid entering Edit by mistake: «In the menu» puts it at the bottom of the page menu (on phones in «☰ More»); «Hidden» removes it, and you get in from below here or by pressing and holding the page title.")}
        ${auto ? " " + (edPosAuto() === "menu" ? t("Se non scegli: nel menu, perché questo è un tablet in modalità chiosco o non sei amministratore.", "If you don't choose: in the menu, because this is a kiosk tablet or you're not an administrator.") : t("Se non scegli: in cima alla pagina (nel menu sui tablet in modalità chiosco e per chi non è amministratore).", "If you don't choose: at the top of the page (in the menu on kiosk tablets and for non-administrators).")) : ""}</small>
      <span class="small">${t("Chiedi conferma prima di entrare", "Ask before entering")}</span>${seg("edConfSet", edConferma() ? "1" : "0", [["0", t("No", "No")], ["1", "✋ " + t("Sì, con un secondo tocco", "Yes, with a second tap")]])}
      ${edPos() === "nascosto" && pag.length ? `<span class="small">${t("Modifica una pagina", "Edit a page")}</span><div class="ed2p">${pag.map(k => `<button class="btn sm" data-act="goEdit" data-id="${k}">${PAGES[k].icon} ${esc(PAGES[k].short || PAGES[k].title)}</button>`).join("")}</div>` : ""}</div>`;
}
ACT.edPosSet = el => { sSet("edPos", el.dataset.v); render(true); toast({ cima: "✏️ " + t("Modifica in cima alla pagina", "Edit at the top of the page"), menu: "☰ " + t("Modifica nel menu", "Edit in the menu"), nascosto: "🙈 " + t("Modifica nascosto: tieni premuto il titolo della pagina", "Edit hidden: press and hold the page title") }[el.dataset.v]); };
ACT.edConfSet = el => { sSet("edConf", el.dataset.v); render(true); };
/** barra in basso del telefono: posizione e dimensione, con l'anteprima che cambia mentre scegli (sul telefono cambia anche la barra vera) */
function barraCard() {
  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}">${n}</button>`).join("")}</div>`;
  const P = barraPos(), D = barraDim();
  return `<div class="nb1"><b>${t("Barra in basso", "Bottom bar")}</b>
    <div class="nb1g"><div class="nb1c"><span class="small">${t("Posizione", "Position")}</span>${seg("nbPos", P, [["basso", t("Attaccata al fondo", "At the bottom")], ["normale", t("Normale", "Normal")], ["alto", t("Più in alto", "Higher")]])}
      <span class="small">${t("Dimensione", "Size")}</span>${seg("nbDim", D, [["compatta", t("Compatta", "Compact")], ["normale", t("Normale", "Normal")], ["grande", t("Grande", "Large")]])}</div>
      <div class="nb1v nbvp-${P} nbvd-${D}" aria-hidden="true"><i class="nb1vt"></i><i class="nb1vt c"></i><i class="nb1vm"></i><span class="nb1vb">${["🏠", "💡", "🌡️", "⚡", "☰"].map(i => `<span>${i}</span>`).join("")}</span><i class="nb1vh"></i></div></div>
    <small class="muted">${t("Sul telefono (schermi stretti): quanto sta in alto la barra e quanto è grande. Il microfono, il menu «Altro», il lettore della musica e il fondo della pagina si spostano con lei, così niente resta coperto.", "On phones (narrow screens): how high the bar sits and how big it is. The microphone, the «More» menu, the music player and the bottom of the page move with it, so nothing stays covered.")}</small></div>`;
}
ACT.startSet = el => { sSet("start", el.dataset.v); render(true); toast(el.dataset.v === "colpo" ? "👁️ " + t("Si apre su Colpo d'occhio", "Opens on At a glance") : el.dataset.v === "home" ? "🏠 " + t("Si apre sulla Home", "Opens on Home") : t("Si apre sull'ultima pagina aperta", "Opens on the last page")); };
ACT.ogSet = el => { sSet("oggetti", el.dataset.v); render(true); toast(el.dataset.v === "0" ? t("Oggetti con i pannelli di prima", "Objects with the previous panels") : "🖼️ " + t("Oggetti come schede grandi", "Objects as big cards")); };
/** fluidità misurata su questo dispositivo (fluido.js): esito, pulsante per rimisurare e soglia degli scatti */
function graficaMisura() {
  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}">${n}</button>`).join("")}</div>`;
  const e = esitoMisura(), fps = fpsMisurati();
  const esito = e == null ? t("Fluidità non ancora misurata su questo dispositivo.", "Smoothness not measured yet on this device.")
    : e === "1" ? t(`Ultima misura: ${fps} fotogrammi al secondo, va a scatti con la grafica completa.`, `Last check: ${fps} frames per second, full graphics stutters.`)
    : t(`Ultima misura: ${fps} fotogrammi al secondo, fluida.`, `Last check: ${fps} frames per second, smooth.`);
  return `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px"><button class="btn sm" data-act="liteMisura">⏱️ ${t("Misura la fluidità", "Measure smoothness")}</button>
      <span class="small muted">${esito}</span></div>
    <div style="margin-top:6px"><span class="small">${t("Va a scatti sotto", "Stutters below")}</span> ${seg("liteSoglia", String(sogliaFps()), [["30", "30 fps"], ["40", "40 fps"], ["50", "50 fps"]])}
      <small class="muted" style="display:block;margin-top:4px">${t("Con «Automatica», se la misura scende sotto questa soglia la plancia accende la grafica leggera su questo dispositivo. Più alta = più facile che la accenda.", "With «Auto», if the measurement drops below this threshold the dashboard turns on light graphics on this device. Higher = more likely to turn it on.")}</small></div>`;
}
ACT.liteSet = el => { sSet("lite", el.dataset.v); applyTheme(); render(true); };
ACT.kioskSet = el => { if ((el.dataset.v === "1") !== chiosco()) ACT.kiosk(); };
ACT.themeSet = el => { sSet("theme", el.dataset.v); ACT.theme && (document.body.classList.remove("light")); render(true); };

/* 🏡 casa di esempio (esempio.js): per vedere com'è la plancia in una casa piena di cose, senza toccare la tua */
function esempioCard() {
  return `<section class="card es1c"><div class="row" style="gap:12px;flex-wrap:wrap"><span class="es1ci" aria-hidden="true">🏡</span>
    <div style="flex:1;min-width:200px"><b>${t("Casa di esempio", "Sample home")}</b><div class="small muted">${ESEMPIO
      ? t("Stai guardando la casa di esempio: niente di quello che tocchi arriva a Home Assistant. Uscendo torni alla tua casa, com'era.", "You're looking at the sample home: nothing you touch reaches Home Assistant. When you exit you're back to your home, as it was.")
      : t("Una casa finta completa (luci, clima, energia, telecamere, elettrodomestici, auto…) per vedere cosa sa fare la plancia. Niente di quello che tocchi arriva a Home Assistant: la tua casa resta com'è.", "A complete pretend home (lights, climate, energy, cameras, appliances, cars…) to see what the dashboard can do. Nothing you touch reaches Home Assistant: your home stays as it is.")}</div></div>
    ${ESEMPIO ? `<button class="btn warm" data-act="esEsci">${t("Esci dalla casa di esempio", "Exit the sample home")}</button>` : `<button class="btn pri" data-act="esEntra">👀 ${t("Prova la casa di esempio", "Try the sample home")}</button>`}</div></section>`;
}

const inCorso = () => W.inCima && !!W.d;
/* ---------- l'elenco delle sezioni (0.8.53) ----------
   IM.ap: quella aperta (una alla volta) · IM.q: la ricerca · IM.prox: da aprire appena si arriva nella pagina.
   Uscendo dalle Impostazioni si richiude tutto. Il contenuto si costruisce solo se la sezione è aperta o se si cerca. */
const IM = { ap: "", q: "", prox: "" };
HOOKS.push(() => { if (UI.page && UI.page !== "impostazioni") { IM.ap = ""; IM.q = ""; } });
const testoDi = h => String(h).replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const semplice = x => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** la riga di stato scritta in una scheda (copie, backup) */
const statoIn = h => testoDi(/class="small cp1cs">([\s\S]*?)<\/div>/.exec(h)?.[1] || "");
const ricominciaCard = () => `<section class="card rst1"><div class="row" style="gap:12px;flex-wrap:wrap"><span style="font-size:28px">🌶️</span>
      <div style="flex:1;min-width:200px"><b>${t("Ricomincia dal benvenuto", "Restart from the welcome screen")}</b><div class="small muted">${t("Riparte la configurazione da zero: scegli di nuovo Automatica o Manuale. Le pagine create da te restano.", "Setup starts over: choose Automatic or Manual again. Pages you created are kept.")}</div></div>
      <button class="btn warm" data-act="wzRestart">🔄 ${t("Riavvia il wizard", "Restart the wizard")}</button></div></section>`;
const personeCard = () => `<section class="card"><div class="ch"><h2>👥 ${t("Plancia per persona", "Per-person dashboard")}</h2></div>
      <p class="small muted" style="margin:0 0 10px">${t("Per ogni utente di Home Assistant scegli quali pagine e quali schede della Home vede (per esempio una plancia più semplice per chi non ci smanetta). Gli amministratori vedono sempre Impostazioni.", "For each Home Assistant user choose which pages and Home cards they see (e.g. a simpler dashboard for less techy people). Admins always see Settings.")}</p>
      <div class="vr1">${utenti().map(u => `<button data-act="usEdit" data-id="${esc(u.id)}">${u.is_owner ? "👑" : u.group_ids?.includes("system-admin") ? "🛠️" : "👤"} ${esc(u.name)}${LAYOUT.users?.[u.id] ? " ✏️" : ""}</button>`).join("") || `<span class="small muted">${t("Carico gli utenti…", "Loading users…")}</span>`}</div></section>`;
const personalizzaCard = () => `<section class="card"><div class="ch"><h2>🎨 ${t("Personalizza", "Customize")}</h2></div>${personalizza()}
      <p class="small muted" style="margin-top:10px">${t("In ogni pagina c'è ✏️ Modifica in alto: ＋ aggiungi, ✏️ cambia, ✕ togli.", "Every page has ✏️ Edit at the top: ＋ add, ✏️ change, ✕ remove.")}</p></section>`;
function guidaCard() {
  const P = PASSI(), s = W.step, corpo = [passoInizio, passoStanze, passoLuci, passoClima, passoDispositivi, passoCasa, passoPagine, passoFine][s]();
  return `<section class="card wz1">
    <div class="wz-steps">${P.map((n, i) => `<button class="${i === s ? "act" : i < s ? "done" : ""}" data-act="wzGo" data-v="${i}"><i>${i < s ? "✓" : i + 1}</i><span>${n}</span></button>`).join("")}</div>
    ${W.ripreso ? `<div class="note1 wz-rip">↩️ ${t(`Ho ripreso da dove eri rimasto (passo ${s + 1}, ${P[s]}). Le scelte non sono ancora salvate.`, `Picked up where you left off (step ${s + 1}, ${P[s]}). Your choices are not saved yet.`)}
      <button class="btn sm" data-act="wzDaCapo">${t("Ricomincia da capo", "Start over")}</button></div>` : ""}
    <div class="wz-body">${corpo}</div>
    <div class="wz-nav"><button class="btn" data-act="wzGo" data-v="${s - 1}" ${s === 0 ? "disabled" : ""}>← ${t("Indietro", "Back")}</button>
      <button class="btn ghost" data-act="wzAnnulla" title="${t("Esci senza salvare", "Leave without saving")}">${t("Annulla", "Cancel")}</button><span class="grow"></span>
      ${s < P.length - 1 ? `${s > 0 && s < P.length - 1 ? `<button class="btn ghost" data-act="wzSalta">${t("Salta per ora", "Skip for now")}</button>` : ""}<button class="btn" data-act="wzSave">${t("Salva", "Save")}</button><button class="btn pri" data-act="wzGo" data-v="${s + 1}">${t("Avanti", "Next")} →</button>` : `<button class="btn pri" data-act="wzSave">💾 ${t("Salva", "Save")}</button>`}</div>
  </section>`;
}
/** [titolo del gruppo, [{ k, ic, n: nome, d: cosa c'è dentro, html(), act (facoltativo: apre subito un foglio o una pagina), cerca }]] */
function sezioni() {
  const adm = isAdmin(), notif = appNotificheCard(), cop = adm ? copieCard() : "", bk = adm ? backupCard() : "", lab = labCard();
  return [
    [t("Questo dispositivo", "This device"), [
      { k: "tema", ic: "🌗", n: t("Tema e leggibilità", "Theme and readability"), d: t("Chiaro o scuro, testo grande, contrasto, movimento", "Light or dark, large text, contrast, motion"), html: () => dispositivo("tema") },
      { k: "aspetto", ic: "🎨", n: t("Aspetto", "Appearance"), d: t("Sfondi e frasi degli oggetti", "Backgrounds and object sentences"), html: aspettoCard },
      { k: "inizio", ic: "🏠", n: t("Pagina iniziale e saluto", "Start page and greeting"), d: t("Cosa si apre per primo, schede grandi", "What opens first, big cards"), html: () => dispositivo("avvio") },
      { k: "menu", ic: "🧭", n: t("Menu, barra e pulsante Modifica", "Menu, bar and Edit button"), d: t("Barra in basso, scorrimento tra le pagine", "Bottom bar, swiping between pages"), html: () => dispositivo("menu") },
      { k: "salvaschermo", ic: "🌙", n: t("Salvaschermo", "Screensaver"), d: ssMin() ? t(`Dopo ${ssMin()} min`, `After ${ssMin()} min`) : t("Spento", "Off"), html: () => dispositivo("salvaschermo") },
      { k: "grafica", ic: "⚡", n: t("Grafica e modalità chiosco", "Graphics and kiosk mode"), d: t("Se la plancia va a scatti, o per il tablet a muro", "If the dashboard stutters, or for the wall tablet"), html: () => dispositivo("grafica") },
      { k: "voce", ic: "🎙️", n: t("Assistente vocale", "Voice assistant"), d: t("Quale assistente, lingua, voce, regole e ricordi", "Which assistant, language, voice, rules and memories"), html: assistenteCard }]],
    [t("Tutta la casa", "The whole home"), [
      ...(notif ? [{ k: "notifiche", ic: "🔔", n: t("Notifiche", "Notifications"), d: testoDi(/<div class="tx">[\s\S]*?<span>([\s\S]*?)<\/span>/.exec(notif)?.[1] || ""), html: () => notif, act: "go", id: "notifiche", cerca: "telegram iphone silenzio livelli" }] : []),
      ...(adm ? [
        { k: "personalizza", ic: "🧩", n: t("Personalizza", "Customize"), d: t("Home, meteo, raccolta, calendari, squadra, Natale, esporta e importa", "Home, weather, waste, calendars, team, Christmas, export and import"), html: personalizzaCard },
        { k: "guida", ic: "🪄", n: t("Configurazione guidata", "Guided setup"), d: t("Stanze, luci, clima, dispositivi e pagine da mostrare", "Rooms, lights, climate, devices and pages to show"), html: guidaCard },
        { k: "aggiungi", ic: "✨", n: t("Cosa puoi aggiungere", "What you can add"), d: t("Le pagine e le funzioni che non hai ancora", "The pages and features you don't have yet"), html: aggiungiCard },
        { k: "persone", ic: "👥", n: t("Plancia per persona", "Per-person dashboard"), d: t("Cosa vede ognuno in casa", "What each person sees"), html: personeCard }] : [])]],
    ...(adm ? [[t("Controlli e copie", "Checks and copies"), [
      { k: "controlla", ic: "🩺", n: t("Controlla Home Assistant", "Check Home Assistant"), d: t("Cerca cosa c'è da sistemare", "Looks for things to fix"), html: controllaCard },
      ...(cop ? [{ k: "copie", ic: "🛟", n: t("Copie di sicurezza", "Safety copies"), d: statoIn(cop) || t("Le scelte della plancia", "The dashboard's choices"), html: () => cop, act: "cpApri" }] : []),
      ...(bk ? [{ k: "backup", ic: "💾", n: t("Backup di Home Assistant", "Home Assistant backups"), d: statoIn(bk) || t("Tutto Home Assistant", "All of Home Assistant"), html: () => bk, act: "bkApri" }] : []),
      ...(lab ? [{ k: "lab", ic: "🧪", n: t("Laboratorio", "Lab"), d: t("Funzioni in prova", "Features being tested"), html: () => lab }] : [])]]] : []),
    [t("Aiuto", "Help"), [
      { k: "manuale", ic: "📖", n: t("Manuale di istruzioni", "User manual"), d: t("Ogni pagina spiegata in parole semplici", "Every page in plain words"), html: manualeCard },
      { k: "avvio", ic: "🚀", n: t("Apri 'Nduja all'avvio", "Open 'Nduja at start-up"), d: t("La prima pagina di Home Assistant", "Home Assistant's first page"), html: avvioCard },
      { k: "esempio", ic: "🏡", n: t("Casa di esempio", "Sample home"), d: t("Una casa finta per provare tutto", "A pretend home to try everything"), html: esempioCard },
      { k: "segnala", ic: "🐞", n: t("Segnala un problema", "Report a problem"), d: t("O racconta un'idea", "Or share an idea"), html: segnalaCard, act: "sgApri" },
      ...(adm ? [{ k: "ricomincia", ic: "🌶️", n: t("Ricomincia dal benvenuto", "Restart from the welcome screen"), d: t("Rifà la configurazione da zero", "Sets everything up again"), html: ricominciaCard }] : [])]],
  ];
}
/** per la ricerca: dove compare (i titoletti in grassetto che contengono le parole) */
function trovate(x, q) {
  const h = x.html(), P = q.split(/\s+/).filter(Boolean), c = y => { const z = semplice(y); return P.every(w => z.includes(w)); };
  if (!c(`${x.n} ${x.d} ${x.cerca || ""} ${testoDi(h)}`)) return null;
  const B = [...h.matchAll(/<(b|h2|h3|h4)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(m => testoDi(m[2])).filter(y => y && y.length < 60 && y !== x.n && c(y));
  return [...new Set(B)].slice(0, 3);
}
function rigaSez(x, trov) {
  const on = !x.act && IM.ap === x.k;
  return `<div class="im1 ${on ? "on" : ""}" id="im-${x.k}" data-sez="${x.k}"><button class="im1t" data-act="${x.act || "imApri"}" data-v="${x.k}" ${x.id ? `data-id="${x.id}"` : ""} ${x.act ? "" : `aria-expanded="${on}"`}><span class="ic" aria-hidden="true">${x.ic}</span>
      <span class="tx"><b>${esc(x.n)}</b><small>${trov?.length ? "🔍 " + trov.map(esc).join(" · ") : esc(x.d)}</small></span><span class="chev" aria-hidden="true">${on ? "⌄" : "›"}</span></button>${on ? `<div class="im1c">${x.html()}</div>` : ""}</div>`;
}
function pagina() {
  if (IM.prox) { IM.ap = IM.prox; IM.prox = ""; }
  const q = semplice(IM.q.trim()), corso = isAdmin() && inCorso();
  const G = sezioni().map(([n, L]) => [n, L.filter(x => !(corso && x.k === "guida")).map(x => [x, q ? trovate(x, q) : []]).filter(x => x[1])]).filter(x => x[1].length);
  /* procedura guidata in corso: la metto in cima, aperta, così si vede subito */
  return `<div class="g">${corso ? guidaCard() : ""}<input id="imq" class="pk1q im1q" type="search" placeholder="🔍 ${t("Cerca un'impostazione…", "Search a setting…")}" value="${esc(IM.q)}" aria-label="${t("Cerca nelle impostazioni", "Search settings")}" autocomplete="off">
    ${G.map(([n, L]) => `<section class="im1g"><div class="fl1">${esc(n)}</div><div class="card im1l">${L.map(([x, tr]) => rigaSez(x, tr)).join("")}</div></section>`).join("")}
    ${q && !G.length ? `<p class="small muted im1n">${t("Niente con queste parole.", "Nothing with these words.")}</p>` : ""}
    ${isAdmin() ? "" : `<p class="small muted im1n">${t("Le altre impostazioni le può cambiare solo un amministratore.", "Other settings can only be changed by an administrator.")}</p>`}${labPiede()}</div>`;
}
document.addEventListener("input", e => { if (e.target.id === "imq") { IM.q = e.target.value; IM.ap = ""; render(); } });
const inVista = (k, ms = 60) => setTimeout(() => document.getElementById("im-" + k)?.scrollIntoView({ block: "start", behavior: menoMoto() ? "auto" : "smooth" }), ms);
ACT.imApri = el => { const k = el.dataset.v; IM.ap = IM.ap === k ? "" : k; render(true); if (IM.ap) inVista(k); };
/** apre le Impostazioni sulla sezione k (da qualsiasi pagina) */
const impVai = k => { IM.prox = k; UI.edit = false; go("impostazioni"); inVista(k, 350); };
ACT.impVai = el => impVai(el.dataset.v);
VISTE.impVai = impVai;

/* dispositivi già visti (novita.js): valgono quelli di adesso, non quelli copiati quando è partita la procedura */
const visti = () => Object.fromEntries(["seen", "seenCars"].filter(k => Array.isArray(LAYOUT[k])).map(k => [k, LAYOUT[k]]));

/* ---------- azioni ---------- */
const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); };
/* ogni azione del wizard aggiorna anche la bozza di questo dispositivo */
const conBozza = o => { for (const k in o) { const f = o[k]; o[k] = async (...a) => { const r = await f(...a); if (W.d && k !== "wzAnnulla" && k !== "wzRestart") salvaBozza(); return r; }; } return o; };
Object.assign(ACT, conBozza({
  wzSalta: () => { salta(W.step); W.ripreso = false; ACT.wzGo({ dataset: { v: W.step + 1 } }); toast("⏭️ " + t("Saltato: potrai farlo quando vuoi da ⚙️ Impostazioni.", "Skipped: you can do it any time from ⚙️ Settings.")); },
  wzDaCapo: () => { const m = draft().mode; cancellaBozza(); W.d = null; draft().mode = m; W.step = 0; W.inCima = true; render(true); },
  wzAnnulla: () => {
    W.d = null; W.step = 0; W.copia = false; cancellaBozza();
    toast(t("Nessuna modifica salvata.", "Nothing was changed."));
    go(LAYOUT.configured ? "home" : "benvenuto");
  },
}));
Object.assign(ACT, conBozza({
  wzGo: el => { W.ripreso = false; W.step = Math.max(0, Math.min(PASSI().length - 1, +el.dataset.v)); draft(); render(); document.querySelector(".wz1")?.scrollIntoView({ block: "start" }); },
  wzX: el => { const id = el.dataset.id; toggle(manuale(id) ? draft().include : draft().exclude, id); render(); },
  wzMode: el => {
    const d = draft(), m = el.dataset.v; if (d.mode === m) return;
    const K = Object.keys(S).filter(id => manualKind(id) && !tecnica(id));
    if (m === "manual") d.include = K.filter(id => !d.exclude.includes(id) && !REG[id]?.hidden && REG[id]?.cat == null);   // tengo quello che si vede adesso
    else d.exclude = K.filter(id => !d.include.includes(id));
    d.mode = m; render();
  },
  wzA: el => { toggle(draft().hiddenAreas, el.dataset.id); render(); },
  wzAll: el => {
    const d = draft(), ids = el.dataset.ids.split(","), on = el.dataset.v === "1", man = ids.filter(manuale), aut = ids.filter(id => !manuale(id));
    d.include = on ? [...new Set([...d.include, ...man])] : d.include.filter(x => !man.includes(x));
    d.exclude = on ? d.exclude.filter(x => !aut.includes(x)) : [...new Set([...d.exclude, ...aut])]; render();
  },
  wzPage: el => { const d = draft(), k = el.dataset.id; d.pages[k] = d.pages[k] === false ? true : false; render(); },
  wzMove: el => {
    const d = draft(), A = stanzeOrdinate(), i = A.indexOf(el.dataset.id), j = i + +el.dataset.v;
    if (j < 0 || j >= A.length || AREAS[A[j]].floor !== AREAS[A[i]].floor) return;
    [A[i], A[j]] = [A[j], A[i]]; d.areaOrder = A; render();
  },
  wzRestart: async el => {
    if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = t("Sicuro? Tocca ancora", "Sure? Tap again"); setTimeout(() => { if (el.isConnected) { el.dataset.sure = ""; el.textContent = "🔄 " + t("Riavvia il wizard", "Restart the wizard"); } }, 3500); return; }
    await copiaPrima("predefiniti");
    try { await saveLayout({ configured: false, customPages: LAYOUT.customPages || [] }); W.d = null; W.step = 0; W.copia = false; cancellaBozza(); go("benvenuto"); }
    catch (e) { toast(t("Non riuscito: ", "Failed: ") + (e.message || e.code), true); }
  },
  wzReset: () => { W.d = { mode: draft().mode, hiddenAreas: [], areaOrder: [], exclude: [], include: [], sensors: {}, pages: {}, weather: null, customPages: draft().customPages || [] }; render(); },
  wzSave: async () => {
    if (!W.copia) { W.copia = true; await copiaPrima("guidata"); }   // una copia di sicurezza per procedura, prima del primo salvataggio
    try { await saveLayout({ ...draft(), customPages: LAYOUT.customPages || [], ...visti(), configured: true }); toast("💾 " + t("Impostazioni salvate", "Settings saved")); if (W.step === PASSI().length - 1) { W.step = 0; W.d = null; W.copia = false; cancellaBozza(); go("home"); } else W.ripreso = false; }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
  },
  wzAuto: async () => { await copiaPrima("guidata"); return saveLayout({ ...LAYOUT, configured: true }).then(() => toast("👍 " + t("Ok, mostro tutto. Puoi cambiare idea in ⚙️ Impostazioni.", "Ok, showing everything. You can change it in ⚙️ Settings."))).catch(() => {}); },
}));
/* ---------- plancia per persona ---------- */
let UT = null;
function utenti() { if (!UT) { UT = []; ws({ type: "config/auth/list" }).then(L => { UT = L.filter(u => !u.system_generated && u.is_active); render(); }).catch(() => {}); } return UT; }
let uSel = null;
function schedaUtente() {
  const u = utenti().find(x => x.id === uSel); if (!u) return "";
  const c = LAYOUT.users?.[u.id] || {}, P = Object.keys(PAGES).filter(k => !PAGES[k].hiddenNav && !["home", "impostazioni"].includes(k) && PAGES[k].show()).sort((a, b) => PAGES[a].order - PAGES[b].order);
  const ck = (on, act, k, n) => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${k}"><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
  return `<div class="sh-head"><div><h3>👤 ${esc(u.name)}</h3><div class="small muted">${t("Spegni quello che questa persona non deve vedere. Vale su tutti i suoi dispositivi.", "Switch off what this person shouldn't see. Applies on all their devices.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("Pagine", "Pages")}</div><div class="cks1">${P.map(k => ck(c.pages?.[k] !== false, "usPage", k, PAGES[k].icon + " " + esc(PAGES[k].title))).join("")}</div>
    <div class="fl1">${t("Schede della Home", "Home cards")}</div><div class="cks1">${schedeHome().map(([k, n]) => ck(!(c.homeHidden || []).includes(k), "usHome", k, esc(n))).join("")}</div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn" data-act="usSemplice">🧸 ${t("Plancia semplice", "Simple dashboard")}</button><button class="btn" data-act="usReset">↺ ${t("Vede tutto", "Sees everything")}</button></div>
    <p class="small muted" style="margin-top:10px">${t("«Plancia semplice»: solo Home, Colpo d'occhio, Luci, Clima e Musica; in Home saluto, meteo, stanze, momenti e persone.", "«Simple dashboard»: only Home, At a glance, Lights, Climate and Music; on Home greeting, weather, rooms, moments and people.")}</p>`;
}
const salvaU = fn => { const id = uSel; return cambia(l => { l.users = { ...(l.users || {}) }; const c = l.users[id] = JSON.parse(JSON.stringify(l.users[id] || {})); fn(c); if (!Object.keys(c.pages || {}).length && !(c.homeHidden || []).length) delete l.users[id]; }); };
Object.assign(ACT, {
  usEdit: el => { uSel = el.dataset.id; openSheet(schedaUtente); },
  usPage: el => salvaU(c => { c.pages = c.pages || {}; const k = el.dataset.k; if (c.pages[k] === false) delete c.pages[k]; else c.pages[k] = false; }),
  usHome: el => salvaU(c => { const h = new Set(c.homeHidden || []), k = el.dataset.k; h.has(k) ? h.delete(k) : h.add(k); c.homeHidden = [...h]; }),
  usReset: () => salvaU(c => { delete c.pages; delete c.homeHidden; }),
  usSemplice: () => salvaU(c => {
    const tieni = ["colpo", "luci", "clima", "musica"]; c.pages = {};
    Object.keys(PAGES).filter(k => !["home", "impostazioni", ...tieni].includes(k) && !PAGES[k].hiddenNav).forEach(k => c.pages[k] = false);
    c.homeHidden = schedeHome().map(([k]) => k).filter(k => !["riepilogo", "meteo", "stanze", "momenti", "persone"].includes(k));
  }),
});
ACT.cfgExport = async () => {
  /* anche il disegno della 🏠 Casa 3D (0.8.20.7), se c'è: «Importa» lo rimette */
  const c3 = await ws({ type: "nduja_dashboard/casa3d_get" }).catch(() => null), d3 = c3?.dati && Object.keys(c3.dati.piani || {}).length ? { casa3d: c3.dati } : {};
  const dati = { nduja: UI.version, esportato: new Date().toISOString(), layout: LAYOUT, ...d3 };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(dati, null, 2)], { type: "application/json" }));
  a.download = "nduja-dashboard-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(a); a.click(); a.remove();
  toast("⬇️ " + t("File scaricato", "File downloaded"));
};
ACT.cfgImport = () => {
  const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json";
  i.onchange = async () => {
    try {
      const d = JSON.parse(await i.files[0].text()), l = d.layout || d;
      if (!l || typeof l !== "object" || Array.isArray(l)) throw new Error(t("file non valido", "invalid file"));
      /* i file scaricati dalle copie di sicurezza hanno anche i dati della casa (Faccende, Bacheca, Liste…) */
      const casa = d.layout && d.casa && typeof d.casa === "object" && !Array.isArray(d.casa) ? d.casa : null;
      if (!confirm(casa ? t("Sostituire tutte le scelte della plancia e i dati della casa (Colpo d'occhio, Faccende, Bacheca, Liste…) con quelli del file? Prima faccio una copia di sicurezza di adesso.", "Replace every dashboard choice and the home data (At a glance, Chores, Board, Lists…) with the file's? First I make a safety copy of now.")
        : t("Sostituire tutte le scelte della plancia con quelle del file? Prima faccio una copia di sicurezza di adesso.", "Replace every dashboard choice with the file's? First I make a safety copy of now."))) return;
      /* 🧪 il disegno della Casa 3D (0.8.20), se il file lo ha: torna anche lui */
      const c3 = d.layout && d.casa3d && typeof d.casa3d === "object" && !Array.isArray(d.casa3d) ? { casa3d: d.casa3d } : {};
      await ws({ type: "nduja_dashboard/copie_ripristina", dati: casa ? { layout: l, casa, ...c3 } : { layout: l, ...c3 } });   // fa prima la copia «prima dell'importazione»
      mettiLayout(l); if (casa) casaRicarica();
      toast("⬆️ " + t("Impostazioni importate", "Settings imported")); go("home");
    } catch (e) { toast(t("Non importato: ", "Not imported: ") + (e.message || e), true); }
  };
  i.click();
};
ACT.goEdit = el => { ACT.go(el); UI.edit = true; render(true); };
ACT.wzSensorPick = el => { const a = el.dataset.id, k = el.dataset.k, d = draft();
  scegli({ titolo: (k === "temp" ? "🌡️ " : "💧 ") + esc(AREAS[a].name), filtro: k === "temp" ? isTemp : isHum, area: a, attuale: d.sensors[a]?.[k] || "", nessuno: true,
    onPick: id => { d.sensors[a] = { ...(d.sensors[a] || {}), [k]: id || undefined }; salvaBozza(); } }); };
CHG.wzSensor = el => { const d = draft(), a = el.dataset.id; d.sensors[a] = { ...(d.sensors[a] || {}), [el.dataset.k]: el.value || undefined }; salvaBozza(); };
CHG.wzWeather = el => { draft().weather = el.value || null; salvaBozza(); };

page("impostazioni", { title: t("Impostazioni", "Settings"), short: t("Impost.", "Settings"), icon: "⚙️", order: 99, bare: true, render: pagina });

/** dal benvenuto: modalità manuale, si parte da zero e si va ai passi */
export function startManual() {
  W.d = JSON.parse(JSON.stringify({ hiddenAreas: [], areaOrder: [], sensors: {}, pages: {}, weather: null, ...LAYOUT, mode: "manual", include: [], exclude: [] }));
  W.step = 1; W.ripreso = false; W.inCima = true; W.copia = false; salvaBozza(); go("impostazioni");
}
/** dal riepilogo dell'automatica: «voglio scegliere io», si parte con tutto acceso */
export function startAuto() {
  W.d = JSON.parse(JSON.stringify({ ...BASE(), ...LAYOUT, mode: "auto" }));
  W.step = 1; W.ripreso = false; W.inCima = true; W.copia = false; salvaBozza(); go("impostazioni");
}
/** riprende la procedura guidata lasciata a metà */
export function riprendi() { const b = bozza(); if (b) { W.d = b.d; W.step = b.step; W.ripreso = true; W.inCima = true; } go("impostazioni"); }
