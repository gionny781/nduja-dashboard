/* Avvisi intelligenti sulla Home: unisce i vecchi «Da sistemare» a controlli più furbi.
   - finestra aperta con il clima acceso nella stessa stanza
   - pioggia in arrivo con finestre aperte
   - porta aperta da più di 10 minuti (o dei minuti scelti in ⚙️)
   - elettrodomestico finito (lavatrice, asciugatrice, lavastoviglie: dal consumo)
   - pile scariche, telefoni scarichi, aggiornamenti, raccolta da esporre stasera
   - scadenze di oggi e scadute (pagina Scadenze)
   - allerte meteo da arancione in su, o dal livello scelto (pagina Meteo)
   - una stanza con l'aria «Scarsa» da più dei minuti scelti (pagina Aria, 30 se non scegli)
   - possibile perdita: l'acqua scorre senza sosta da più dei minuti scelti (pagina Acqua e gas, 120 se non scegli)
   - piante da annaffiare o da concimare oggi (promemoria) e piante che hanno sete (sensore) (pagina Piante)
   - prese staccate dal distacco dei carichi, finché restano staccate (pagina Energia, distacco.js)
   - carburante: il prezzo più basso in zona sotto la soglia scelta (pagina Carburante → ⚙️)
   - backup di Home Assistant non riuscito o più vecchio dei giorni scelti (8 se non scegli; solo amministratori, backup.js)
   Dalla 0.8.14 qui si spegne anche «✨ Puoi aggiungere 3 cose a 'Nduja» (in cima alla Home, con le novità: aggiungi.js e novita.js).
   Ogni avviso si può nascondere con ✕ (torna se la situazione cambia). Con ⚙️ (solo amministratori) si scelgono
   i numeri degli avvisi di questo file (minuti della porta, ore e probabilità della pioggia, telefono scarico…)
   e quali mostrare nella Home; valgono per tutta la casa (LAYOUT.avvisi).
   🧹 Cancellare (0.8.40): uno alla volta (✕, e sul telefono trascinando l'avviso di lato), tutti insieme («🧹 Cancella tutti», con
   conferma) o tutti e due: LAYOUT.avvisi.cancella = "uno" | "tutti" (senza scelta: tutti e due). Cancellare è «nascondere» come prima:
   l'avviso torna se la situazione cambia. Le notifiche sul telefono partono da sole quando cambia lo stato (automazione «'Nduja · avvisi»),
   non da qui: cancellarne uno non ne manda un altro. Allarme e pericoli (fumo, gas, acqua) non si cancellano tutti insieme, solo uno alla volta. */
import { climaLavora, S, ACT, CHG, LAYOUT, PAGES, VISTE, utenteCfg, t, esc, nm, ok, val, W, attr, ents, allEnts, isOn, ago, deviceClass, areaOf, openings, shortName, card, render, sGet, sSet, weatherEnt, forecast,
  ws, cached, api, toast, openSheet, closeSheet, isAdmin, etichettaNduja, idsDi, sicuro, HOOKS, pronto, ESEMPIO } from "./core.js";
import { cambia } from "./edit.js";
import { ritiri, chip, haRaccolta } from "./raccolta.js";
import { pericoli, sensorePioggia } from "./pages/sicurezza.js";
import { novitaAvvisi } from "./novita.js";
import { daCambiare, perAutomazione, tTipo } from "./batterie.js";
import { info } from "./people.js";
import { frase } from "./oggetti.js";
import { telefoniApp } from "./appnotifiche.js";

const MIN = 6e4;
const vecchio = id => Date.now() - new Date(S[id].last_changed).getTime();
const nascosti = () => { try { return JSON.parse(sGet("dismiss") || "{}"); } catch { return {}; } };

/* --- regole scelte dall'amministratore (⚙️ nella scheda Avvisi): senza scelte, i valori di sempre --- */
export const REGOLE_DEF = { portaMin: 10, pioggiaOre: 3, pioggiaPr: 60, finitoOre: 6, telBatt: 20, raccoltaOra: 17, backupGiorni: 8, ripetiMin: 30 };
/* limiti dei campi: [minimo, massimo] */
export const REGOLE_LIM = { portaMin: [1, 1440], pioggiaOre: [1, 24], pioggiaPr: [5, 100], finitoOre: [1, 48], telBatt: [1, 99], raccoltaOra: [0, 23], backupGiorni: [1, 90], ripetiMin: [0, 1440] };
/** i numeri degli avvisi: { portaMin, pioggiaOre, pioggiaPr, finitoOre, telBatt, raccoltaOra, backupGiorni } */
export function regole() {
  const a = LAYOUT.avvisi || {}, r = {};
  for (const k in REGOLE_DEF) { const v = +a[k], [lo, hi] = REGOLE_LIM[k]; r[k] = a[k] != null && !isNaN(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : REGOLE_DEF[k]; }
  return r;
}
/** tipi di avviso che si possono togliere dalla Home (i pericoli e l'allarme restano sempre) */
const TIPI_HOME = () => [
  ["aperture", "🪟 " + t("Porte e finestre aperte", "Open doors and windows")],
  ["pioggia", "🌧️ " + t("Pioggia con finestre aperte", "Rain with windows open")],
  ["elettro", "🧺 " + t("Elettrodomestico finito", "Appliance done")],
  ["telefoni", "📱 " + t("Telefoni scarichi", "Phones low on battery")],
  ["pile", "🪫 " + t("Pile scariche", "Low batteries")],
  ["raccolta", "♻️ " + t("Raccolta da esporre stasera", "Waste to put out tonight")],
  ["aggiornamenti", "⬆️ " + t("Aggiornamenti", "Updates")],
  ["backup", "🛟 " + t("Backup non riuscito o vecchio", "Backup failed or old")],
  ["pacchi", "📦 " + t("Pacchi in arrivo oggi", "Parcels arriving today")],
  ["stampa", "🖨️ " + t("Stampa 3D finita o con errore", "3D print finished or failed")],
  ...(LAYOUT.posta?.sensore ? [["posta", "📬 " + t("Posta arrivata", "Mail arrived")]] : []),   // 0.8.38: solo con il sensore della cassetta (posta.js)
  ["aggiungi", "✨ " + t("«Puoi aggiungere… a 'Nduja» (in cima)", "«You can add… to 'Nduja» (at the top)")],
];
const inHome = k => !(LAYOUT.avvisi?.off || []).includes(k);
/** come si cancellano gli avvisi: { uno, tutti } (senza scelta tutti e due) */
const CANC = ["entrambi", "uno", "tutti"];
const modoCanc = (v = LAYOUT.avvisi?.cancella) => CANC.includes(v) ? v : "entrambi";
const cancUno = () => modoCanc() !== "tutti", cancTutti = () => modoCanc() !== "uno";
/** allarme e pericoli: si cancellano solo uno alla volta */
const urgente = k => /^(al|pe):/.test(k);

/* --- elettrodomestici: seguo il consumo nel browser --- */
const ELETTRO = /lavatric|asciugatric|lavastovigl|washer|washing|dryer|dishwasher|forno|oven/i;
/** sensori di potenza da seguire in più (quelli scelti nella pagina Elettrodomestici) */
export const POTENZE_EXTRA = [];
/** soglie scelte da chi usa la plancia per ogni elettrodomestico (pagina Elettrodomestici → ✏️): ogni funzione riceve
    il sensore di potenza e restituisce { threshold, fineW, fineMin, cicloMin, avviso } oppure niente */
export const SOGLIE = [];
/** soglie di un sensore di potenza: quelle scelte, altrimenti valori adatti alla maggior parte degli elettrodomestici */
export function soglie(id) {
  let s = null;
  for (const f of SOGLIE) { try { s = f(id); } catch {} if (s) break; }
  s = s || {};
  /* quiete (0.8.11, #19): nei minuti dopo «ha finito» i movimenti brevi (giri antipiega della lavatrice, ventola dell'asciugatrice…) non sono un ciclo nuovo
     se non lavorano davvero per almeno «Ciclo più breve»; ore: quanto resta «Finito» sulla scheda (pagina Elettrodomestici → ✏️) */
  return { on: +s.threshold || 15, off: +s.fineW || 5, min: +s.fineMin || 3, ciclo: s.cicloMin === 0 ? 0 : (+s.cicloMin || 10), quiete: s.quiete == null || isNaN(+s.quiete) ? 60 : Math.max(0, +s.quiete),
    ore: s.fineOre == null || isNaN(+s.fineOre) ? null : Math.max(0, +s.fineOre), avviso: s.avviso !== false };
}
const elettro = () => [...new Set([...allEnts("sensor", id => deviceClass(id) === "power" && ELETTRO.test(id + " " + nm(id)) && ok(id)), ...POTENZE_EXTRA.flatMap(f => { try { return f(); } catch { return []; } }).filter(id => S[id] && ok(id))])];
/** i sensori di potenza degli elettrodomestici che la plancia segue (anche per «Quando un elettrodomestico finisce» delle automazioni) */
export const elettrodomestici = () => elettro();
/** stato del ciclo di un sensore di potenza: { on: inizio dell'attività in corso (ms) o 0, fine: fine dell'ultimo ciclo (ms), ini: inizio dell'ultimo ciclo,
    att: ms passati sopra la soglia nell'attività in corso } */
export const ciclo = id => EL[id] || { on: 0, fine: 0 };
/** l'attività in corso è un movimento breve dopo «ha finito» (antipiega…), non ancora un ciclo nuovo? */
export function inQuiete(id, adesso = Date.now()) {
  const c = ciclo(id), g = soglie(id);
  return !!c.fine && g.quiete > 0 && (c.on || adesso) - (c.qd || c.fine) < g.quiete * MIN && (c.att || 0) < g.ciclo * MIN;
}
/** l'attività appena finita conta come ciclo? Dopo un «ha finito», per i minuti di quiete conta solo se ha lavorato davvero (sopra la soglia)
    almeno «Ciclo più breve»; altrimenti deve durare almeno «Ciclo più breve». Stessa regola di cicliFiniti (pages/elettrodomestici.js).
    qd: fine dell'ultima attività dopo un «ha finito» (anche di quelle che non contavano): così un antipiega che dura ore resta tutto «quiete» */
export const valeCiclo = (on, low, att, qd, g) => qd && g.quiete > 0 && on - qd < g.quiete * MIN ? att >= g.ciclo * MIN : low - on >= g.ciclo * MIN;
/** quando è finito davvero: se dopo un calo ci sono stati solo picchi brevi (in tutto meno dei minuti di «…per almeno»), il ciclo era già finito
    a quel calo. cad: i cali dell'attività [[ms, att a quel momento]]; così i primi giri antipiega, se arrivano prima dei minuti scelti,
    non spostano in avanti la fine (e la durata) del lavaggio */
export const fineVera = (cad, att, low, g) => (cad || []).find(([, a]) => att - a < g.min * MIN)?.[0] || low;
/** aggiunge un calo all'elenco, togliendo quelli che non possono più essere la fine (dopo di loro ha già lavorato troppo) */
export const nuovaCaduta = (cad, t, att, g) => [...(cad || []).filter(([, a]) => att - a < g.min * MIN), [t, att]];
/* Prima (fino alla 0.8.10) lo stato stava solo in questo browser, che guardava la potenza ogni 30 secondi: ogni picco dei giri antipiega faceva
   ripartire un «ciclo» che poi «finiva» di nuovo e spostava in avanti l'ora di fine (e un tablet rimasto spento segnava «finito» quando si riaccendeva).
   Ora l'ultimo stato calcolato dalla cronologia di Home Assistant (CICLI_NOTI, pages/elettrodomestici.js) sostituisce quello del browser,
   che serve solo per accorgersi subito di quello che succede dopo. */
/** stato del ciclo calcolato dai dati di Home Assistant: ogni funzione riceve il sensore di potenza e restituisce { t, on, low, att, fine, ini } o niente */
export const CICLI_NOTI = [];
let EL = {}; try { EL = JSON.parse(sGet("appl") || "{}"); } catch {}
const chiaveEl = s => [s.on, s.low, s.fine, s.ini, s.qd].join("/");
export function seguiElettro() {
  let cambiato = false;
  for (const id of elettro()) {
    let s = { on: 0, low: 0, fine: 0, ...(EL[id] || {}) };
    const w = W(id) ?? 0, now = Date.now(), g = soglie(id), prima = chiaveEl(s);
    for (const f of CICLI_NOTI) { let n = null; try { n = f(id); } catch {} if (!n) continue; if (n.t > (s.sync || 0)) s = { on: n.on || 0, low: n.low || 0, att: n.att || 0, fine: n.fine || 0, ini: n.ini || 0, qd: n.qd || 0, alto: n.alto ? 1 : 0, cad: n.cad || [], ult: n.t, sync: n.t }; break; }
    if (s.on && s.alto && s.ult) s.att = (s.att || 0) + Math.max(0, Math.min(now - s.ult, 10 * MIN));   // era sopra la soglia dall'ultima occhiata
    if (w > g.on) { if (!s.on) { s.on = now; s.att = 0; s.cad = []; } s.low = 0; s.alto = 1; }
    else { s.alto = 0; if (s.on && w < g.off && !s.low) { s.low = now; s.cad = nuovaCaduta(s.cad, now, s.att || 0, g); } }
    if (s.on && s.low && now - s.low >= g.min * MIN) { const f = fineVera(s.cad, s.att || 0, s.low, g); if (valeCiclo(s.on, f, s.att || 0, s.qd || s.fine, g)) { s.fine = f; s.ini = s.on; s.qd = f; } else if (s.fine) s.qd = s.low; s.on = 0; s.low = 0; s.att = 0; s.cad = []; }
    s.ult = now;
    EL[id] = s;
    if (chiaveEl(s) !== prima) cambiato = true;
  }
  if (cambiato) sSet("appl", JSON.stringify(EL));
}
setInterval(seguiElettro, 30000);

const pioggia = r => {
  const w = weatherEnt(); if (!w) return false;
  if (/rain|pour|lightning|hail/.test(S[w].state)) return true;
  const f = forecast(w, "hourly").slice(0, r.pioggiaOre);
  return f.some(x => /rain|pour|lightning|hail/.test(x.condition || "") || (x.precipitation_probability || 0) >= r.pioggiaPr);
};

/** elenco degli avvisi: { k (chiave per nasconderlo), ic, b, s, id?, go?, act?, cls, ogg? (l'entità di un oggetto: con le frasi negli Avvisi, b diventa la sua frase) } */
export function avvisi() {
  seguiElettro();
  const A = [], R = regole(), aperte = inHome("aperture") ? openings().filter(isOn) : [];
  ents("alarm_control_panel", id => S[id].state === "triggered").forEach(id => A.push({ k: "al:" + id + S[id].last_changed, ic: "🚨", b: esc(nm(id)) + " — " + t("ALLARME!", "TRIGGERED!"), s: ago(S[id].last_changed), go: "sicurezza", cls: "alert" }));
  pericoli().forEach(id => A.push({ k: "pe:" + id + S[id].last_changed, ic: { smoke: "🔥", gas: "💨", carbon_monoxide: "☠️", moisture: "💧" }[deviceClass(id)] || "⚠️", b: esc(nm(id)), s: t("rilevato", "detected") + " · " + ago(S[id].last_changed), id, cls: "alert" }));
  try { A.push(...(VISTE.codiceAvvisi?.() || [])); } catch {}
  if (inHome("aperture")) try { A.push(...(VISTE.accessiAvvisi?.(R.portaMin) || [])); } catch {}   // porta chiusa ma non a chiave (pages/sicurezza.js)   // codici sbagliati per aprire gli accessi (codice.js)
  try { A.push(...(VISTE.citofonoAvvisi?.() || [])); } catch {}
  try { A.push(...(VISTE.garageAvvisi?.() || [])); } catch {}   // 🅿 la telecamera non è d'accordo con il sensore del garage (garage.js)   // cancello del citofono aperto da più dei minuti scelti (pages/citofono.js)
  try { A.push(...(VISTE.meteoAvvisi?.() || [])); } catch {}   // allerte meteo da arancione in su (pages/meteo.js)
  try { A.push(...(VISTE.ariaAvvisi?.() || [])); } catch {}   // aria scarsa da più di 30 minuti, o dei minuti scelti (pages/aria.js)
  try { A.push(...(VISTE.acquaAvvisi?.() || [])); } catch {}   // possibile perdita d'acqua dal sensore di portata (pages/acqua.js)
  const clima = ents("climate", climaLavora);
  for (const o of aperte) {
    const conClima = clima.find(c => areaOf(c) && areaOf(c) === areaOf(o));
    const porta = ["door", "garage_door"].includes(deviceClass(o));
    if (conClima) A.push({ k: "cl:" + o + S[o].last_changed, ic: "🌡️", b: `${esc(shortName(o))} ${t("aperta col clima acceso", "open with climate on")}`, s: esc(nm(conClima)) + " · " + ago(S[o].last_changed), id: o, cls: "alert" });
    else if (porta && vecchio(o) > R.portaMin * MIN) A.push({ k: "po:" + o + S[o].last_changed, ic: "🚪", b: `${esc(shortName(o))} ${t("aperta da", "open for")} ${ago(S[o].last_changed).replace(t(" fa", " ago"), "")}`, s: t("forse è rimasta aperta", "maybe left open"), id: o, cls: "alert" });
    else A.push({ k: "ap:" + o + S[o].last_changed, ic: "🪟", b: esc(nm(o)), s: t("aperta", "open") + " · " + ago(S[o].last_changed), id: o, cls: "alert" });
  }
  if (inHome("pioggia") && openings().some(o => isOn(o) && deviceClass(o) === "window") && pioggia(R))
    A.unshift({ k: "rain", ic: "🌧️", b: t("Sta arrivando la pioggia", "Rain is coming"), s: t("ci sono finestre aperte", "some windows are open"), cls: "alert" });
  /* «ha finito» resta per le ore di ⚙️ (finitoOre), ma non più di quanto resta «Finito» sulla scheda dell'elettrodomestico (se non è 0), e sparisce
     quando parte un ciclo nuovo. Nascosto con ✕ resta nascosto anche se l'ora di fine si precisa di qualche minuto (dai dati di Home Assistant) */
  if (inHome("elettro")) { const N0 = nascosti(), ora = Date.now();
    const tolto = (id, f) => Object.keys(N0).some(k => k.startsWith("el:" + id) && Math.abs(+k.slice(3 + id.length) - f) < 30 * MIN);
    for (const id of elettro()) { const g = soglie(id), c = EL[id], ore = g.ore > 0 ? Math.min(R.finitoOre, g.ore) : R.finitoOre;
      if (!g.avviso || !c?.fine || ora - c.fine >= ore * 3600e3 || (c.on > c.fine && !inQuiete(id, ora) && ora - c.on >= g.ciclo * MIN) || tolto(id, c.fine)) continue;
      A.push({ k: "el:" + id + c.fine, ic: "🧺", b: `${esc(shortName(id).replace(/\s*(potenza|power|consumo)\s*/ig, " ").trim())} ${t("ha finito", "is done")}`, s: ago(new Date(c.fine).toISOString()), id, ogg: id }); } }
  const RF = inHome("raccolta") && new Date().getHours() >= R.raccoltaOra ? ritiri().domani : [];
  if (RF.length) A.push({ k: "rf:" + new Date().toDateString(), ic: "♻️", b: t("Stasera esponi", "Put out tonight"), s: RF.map(chip).join(" "), raw: true });
  /* pile scariche: le scelte della pagina Batterie (soglie, nascoste, aggiunte; niente telefoni, auto e batteria di casa) */
  const pagBatt = PAGES.batterie?.show() && LAYOUT.pages?.batterie !== false && utenteCfg().pages?.batterie !== false;
  /* i telefoni non sono pile: restano qui come prima (sotto il 20%, o la soglia scelta in ⚙️, e non in carica) */
  if (inHome("telefoni")) ents("person").map(info).filter(p => p.bat != null && p.bat < R.telBatt && !p.carica).forEach(p => A.push({ k: "tel:" + p.pid, ic: "📱", b: t("Telefono di ", "Phone of ") + esc(p.nome), s: `${t("batteria al", "battery at")} ${Math.round(p.bat)}%`, id: p.pid }));
  if (inHome("pile")) daCambiare().forEach(x => A.push({ k: "bt:" + x.k, ic: "🪫", b: esc(x.nome), s: (x.pct != null ? `${t("pila al", "battery at")} ${Math.round(x.pct)}%` : t("pila scarica", "battery low")) + (x.tipo ? " · " + esc(tTipo(x)) : ""), ...(pagBatt ? { go: "batterie" } : { id: x.id }) }));
  if (inHome("stampa")) try { A.push(...(VISTE.stampaAvvisi?.() || [])); } catch {}   // 🖨️ stampa 3D finita ed errori della stampante (pages/stampante3d.js, 0.8.33)
  if (inHome("posta")) try { A.push(...(VISTE.postaAvvisi?.() || [])); } catch {}   // 📬 posta arrivata nella cassetta (posta.js, 0.8.38)
  if (inHome("pacchi")) try { A.push(...(VISTE.pacchiAvvisi?.() || [])); } catch {}   // 📦 pacchi in arrivo oggi da Mail and Packages (pacchi.js, 0.8.32)
  try { A.push(...(VISTE.distaccoAvvisi?.() || [])); } catch {}   // prese staccate dal distacco dei carichi (distacco.js)
  if (inHome("backup")) try { A.push(...(VISTE.backupAvvisi?.(R.backupGiorni) || [])); } catch {}   // backup di Home Assistant non riuscito o vecchio (backup.js, solo amministratori)
  try { A.push(...(VISTE.irrigAvvisi?.() || [])); } catch {}   // programmi dell'irrigazione: in corso, saltati, chiusi per pioggia, sospesi (programmi.js)
  try { A.push(...(VISTE.caldaiaAvvisi?.() || [])); } catch {}
  try { A.push(...(VISTE.stufaAvvisi?.() || [])); } catch {}   // pellet quasi finito, allarme della stufa (stufa.js)
  try { A.push(...(VISTE.sanifAvvisi?.() || [])); } catch {}   // sanificazione di lavatrice e lavastoviglie (pages/elettrodomestici.js)   // promemoria della manutenzione della caldaia (pages/caldaia.js)
  try { A.push(...(VISTE.scadenzeAvvisi?.() || [])); } catch {}   // scadenze di oggi e scadute (pages/scadenze.js)
  try { A.push(...(VISTE.pianteAvvisi?.() || [])); } catch {}   // piante da annaffiare o concimare, piante con sete (pages/piante.js)
  try { A.push(...(VISTE.carburanteAvvisi?.() || [])); } catch {}   // carburante sotto la soglia scelta (pages/carburante.js)
  try { A.push(...(VISTE.zigbeeAvvisi?.() || [])); } catch {}   // 🐝 dispositivi Zigbee che non rispondono (zigbee.js, pagina Rete)
  A.push(...novitaAvvisi());   // dispositivi nuovi e auto nuove (solo amministratori)
  const U = idsDi("update").filter(id => S[id].state === "on");
  if (U.length && inHome("aggiornamenti")) A.push({ k: "up:" + U.join(","), ic: "⬆️", b: `${U.length} ${t(U.length === 1 ? "aggiornamento" : "aggiornamenti", U.length === 1 ? "update" : "updates")}`, s: U.slice(0, 3).map(id => esc(String(attr(id, "title") || nm(id)).replace(/\s*(update|aggiornamento)$/i, ""))).join(", "), go: "aggiornamenti" });
  const N = nascosti();
  return A.filter(a => !N[a.k]);
}

export function avvisiCard() {
  const A = avvisi().map(a => { const f = a.ogg ? frase(a.ogg, { avviso: true, testo: true }) : null; return f ? { ...a, b: esc(f) } : a; }), n = A.length;
  const uno = cancUno(), nTutti = cancTutti() ? A.filter(a => !urgente(a.k)).length : 0;
  /* «Cancella tutti» quando ce n'è più di uno da cancellare (o uno solo se non si cancellano uno alla volta) */
  const tutti = nTutti > (uno ? 1 : 0) ? `<button class="btn sm" data-act="avTutti" title="${t("Cancella tutti gli avvisi", "Clear all alerts")}">🧹 ${t("Cancella tutti", "Clear all")}</button>` : "";
  const right = tutti || isAdmin() ? `<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${tutti}${isAdmin() ? `<button class="btn sm" data-act="avRegole" title="${t("Regole degli avvisi", "Alert rules")}" aria-label="${t("Regole degli avvisi", "Alert rules")}">⚙️</button><button class="btn sm" data-act="avNotif" title="${t("Avvisi sul telefono", "Alerts on the phone")}">📱${telefonoAttivo() ? " ✓" : ""}</button>` : ""}</div>` : "";
  return card(`🔔 ${t("Avvisi", "Alerts")} <span class="tag ${n ? "warn" : "ok"}">${n || t("tutto ok", "all good")}</span>`, n ? `<div class="stack">${A.map(a => `<div class="li av3 ${a.cls || ""}" ${a.act ? `data-act="${a.act}"${a.aid ? ` data-id="${esc(a.aid)}"` : ""}` : a.go ? `data-act="go" data-id="${a.go}"` : a.id ? `data-act="more" data-id="${a.id}"` : ""} role="button"${uno ? ` data-sw="${esc(a.k)}" data-noscorri` : ""}>
      <span class="ic">${a.ic}</span><div class="tx"><b>${a.b}</b><span>${a.s}</span></div>${uno || urgente(a.k) ? `<button class="x3" data-act="avHide" data-k="${esc(a.k)}" aria-label="${t("Cancella", "Clear")}">✕</button>` : ""}</div>`).join("")}</div>`
    : `<div class="small muted">${t("Nessuna finestra aperta, nessuna pila scarica, nessun aggiornamento.", "No open windows, no low batteries, no updates.")}</div>`,
    { vuota: !n, right });
}

/* ---------- avvisi anche sul telefono: creo (o aggiorno) l'automazione «'Nduja · avvisi» in Home Assistant ---------- */
const TIPI_N = () => [
  ["pericolo", "🚨 " + t("Fumo, gas, acqua, manomissione", "Smoke, gas, water, tamper")],
  ["allarme", "🛡️ " + t("Allarme scattato", "Alarm triggered")],
  ["porta", "🚪 " + t(`Porta o finestra aperta da ${regole().portaMin} min`, `Door or window open ${regole().portaMin} min`)],
  ["elettro", "🧺 " + t("Elettrodomestico finito", "Appliance done")],
  ["batteria", "🪫 " + t("Pila scarica (soglie della pagina Batterie)", "Low battery (thresholds from the Batteries page)")],
  ["pioggia", "🌧️ " + t("Inizia a piovere con finestre aperte", "Rain starts with windows open")],
  ["aggiornamento", "⬆️ " + t("Nuovo aggiornamento disponibile", "New update available")],
  ...(VISTE.statiStampa?.().length ? [["stampa", "🖨️ " + t("Stampa 3D finita o con errore", "3D print finished or failed")]] : []),
];
/** avvisi sul telefono attivi: telefoni con l'app di Home Assistant (servizi notify) o con l'app «Nduja Casa» (0.8.33.1, app: id dei telefoni) */
export const telefonoAttivo = (n = LAYOUT.notifiche) => !!(n?.servizi?.length || n?.app?.length);
/* pagina della plancia che si apre toccando la notifica sull'app «Nduja Casa», per tipo di avviso (solo pagine che esistono) */
const PAGINA_N = { pericolo: "sicurezza", allarme: "sicurezza", elettro: "elettrodomestici", batteria: "batterie", batteria_attr: "batterie", batteria_bassa: "batterie",
  pioggia: "meteo", aggiornamento: "aggiornamenti", stampa: "stampante3d" };
const servizi = () => { const s = cached("services", 3600e3, () => ws({ type: "get_services" })) || {}; return Object.keys(s.notify || {}).filter(k => !["send_message", "persistent_notification", "notify"].includes(k)).sort(); };
let NB = null;
function schedaNotifiche() {
  const c = NB, sv = servizi(), ap = telefoniApp();
  const ck = (on, act, k, n) => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${k}"><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
  return `<div class="sh-head"><div><h3>📱 ${t("Avvisi sul telefono", "Alerts on the phone")}</h3><div class="small muted">${t("Creo in Home Assistant l'automazione «'Nduja · avvisi»: funziona anche a plancia chiusa.", "I create the «'Nduja · alerts» automation in Home Assistant: it works even with the dashboard closed.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("A chi", "To")}</div><div class="cks1">${ap.map(p => ck(c.app.includes(p.id), "avnA", p.id, "🌶️ " + esc(p.nome || "iPhone") + " (" + t("app Nduja Casa", "Nduja Casa app") + ")")).join("")}${sv.map(k => ck(c.servizi.includes(k), "avnS", k, esc(k.replace(/^mobile_app_/, "📱 ").replace(/_/g, " ")))).join("")}${sv.length || ap.length ? "" : `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>
    <div class="fl1">${t("Cosa", "What")}</div><div class="cks1">${TIPI_N().map(([k, n]) => ck(c.tipi[k] !== false, "avnT", k, n)).join("")}</div>
    <div class="small muted" style="margin-top:6px">🧺 ${t("Quando un elettrodomestico è in funzione o ha finito lo decidi tu, per ognuno: pagina Elettrodomestici → ✏️.", "When an appliance is running or done is up to you, for each one: Appliances page → ✏️.")}<br>🚪 ${t("Dopo quanti minuti avvisarti di una porta aperta lo scegli con ⚙️ nella scheda Avvisi.", "After how many minutes to tell you about an open door is set with ⚙️ on the Alerts card.")}</div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="avnSave">💾 ${t("Salva in Home Assistant", "Save to Home Assistant")}</button>${telefonoAttivo() ? `<button class="btn bad" data-act="avnOff">${t("Spegni gli avvisi sul telefono", "Turn off phone alerts")}</button>` : ""}</div>`;
}
/* 🔔 cosa conosce il servizio di Home Assistant, chiesto al momento e non alla cache: «origine» (0.8.41), «tipo» per i livelli (0.8.43) */
async function capacita(c) {
  if (!c.app?.length) return {};
  try { const r = await ws({ type: "nduja_dashboard/app_telefoni" }); return { origine: r?.ricche === true, livelli: !!r?.livelli }; } catch { return {}; }
}
/* 🔔 0.8.44 (#51 #58): un avviso una volta sola per evento. Pericoli, pioggia ed elettrodomestici passano prima dal servizio
   nduja_dashboard.avviso_nuovo (avvisi.py), che guarda la cronologia: un sensore che si accende e si spegne di continuo non avvisa di nuovo
   finché non resta tranquillo per i minuti scelti in ⚙️ («ripetiMin»), e un giro antipiega dopo la fine non è un altro «ha finito».
   I trigger che tornano da «non disponibile» (riavvio, sensore che perde il segnale) non contano. Il messaggio e le pagine hanno solo i rami
   dei trigger che ci sono davvero (Spook segnalava i trigger id mancanti). */
const DECIDE = ["pericolo", "pioggia", "elettro"];
const NON_OK = ["unavailable", "unknown"];
function automazione(c, { origine = false, livelli = false, decide = false } = {}) {
  const T = [], tipo = k => c.tipi[k] !== false, R = regole();
  /* pericoli: per tipo, corretti dalle scelte della pagina Sicurezza → ⚙️ (LAYOUT.sicurezza: noPericoli tolti, pericoli aggiunti) */
  const sic = LAYOUT.sicurezza || {}, noP = new Set(sic.noPericoli || []);
  const danger = [...new Set([...allEnts("binary_sensor", id => ["smoke", "gas", "carbon_monoxide", "moisture", "tamper", "safety"].includes(deviceClass(id)) && !sensorePioggia(id)), ...(sic.pericoli || []).filter(id => S[id])])].filter(id => !noP.has(id)).sort();
  if (tipo("pericolo") && danger.length) T.push({ trigger: "state", entity_id: danger, from: "off", to: "on", id: "pericolo" });
  const al = allEnts("alarm_control_panel").sort(); if (tipo("allarme") && al.length) T.push({ trigger: "state", entity_id: al, to: "triggered", not_from: NON_OK, id: "allarme" });
  const op = ents("binary_sensor", id => ["door", "window", "garage_door", "opening"].includes(deviceClass(id))).sort(); if (tipo("porta") && op.length) T.push({ trigger: "state", entity_id: op, from: "off", to: "on", for: { minutes: R.portaMin }, id: "porta" });
  /* elettrodomestici: ognuno con le sue soglie (pagina Elettrodomestici → ✏️); raggruppo quelli con le stesse */
  const el = elettro().filter(id => soglie(id).avviso).sort(), gruppi = {};
  for (const id of el) { const g = soglie(id), k = g.off + "/" + g.min; (gruppi[k] = gruppi[k] || { below: g.off, min: g.min, ids: [] }).ids.push(id); }
  if (tipo("elettro")) for (const g of Object.values(gruppi)) T.push({ trigger: "numeric_state", entity_id: g.ids, below: g.below, for: { minutes: g.min }, id: "elettro" });
  const sopra = Object.fromEntries(el.map(id => [id, soglie(id).on]));
  /* pile: con le soglie e senza le pile nascoste della pagina Batterie */
  if (tipo("batteria")) {
    const B = perAutomazione();
    for (const [sg, L] of Object.entries(B.soglie)) T.push({ trigger: "numeric_state", entity_id: L, below: +sg, id: "batteria" });
    for (const [sg, L] of Object.entries(B.attributi)) T.push({ trigger: "numeric_state", entity_id: L, attribute: "battery_level", below: +sg, id: "batteria_attr" });
    if (B.basse.length) T.push({ trigger: "state", entity_id: B.basse, from: "off", to: "on", id: "batteria_bassa" });
  }
  const fin = ents("binary_sensor", id => deviceClass(id) === "window").sort(), w = weatherEnt(), PIOVE = ["rainy", "pouring", "lightning-rainy", "hail", "snowy-rainy"];
  if (tipo("pioggia") && fin.length && w) T.push({ trigger: "state", entity_id: w, to: PIOVE, not_from: [...PIOVE, ...NON_OK], id: "pioggia" });
  const up = idsDi("update").slice().sort();   // gli update hanno quasi sempre una categoria (config): allEnts li scarterebbe
  if (tipo("aggiornamento") && up.length) T.push({ trigger: "state", entity_id: up, from: "off", to: "on", id: "aggiornamento" });
  /* stampa 3D finita o con errore (pages/stampante3d.js, 0.8.33): solo se prima stava stampando (niente avvisi dopo un riavvio) */
  const sp = VISTE.statiStampa?.() || [];
  if (tipo("stampa") && sp.length) T.push({ trigger: "state", entity_id: sp, from: ["running", "pause", "prepare", "slicing", "init"], to: ["finish", "failed"], id: "stampa" });
  const ids = [...new Set(T.map(x => x.id))], c_ = k => ids.includes(k);
  /* il testo: solo i rami dei trigger presenti (l'ultimo è l'«else») */
  const RAMI = [
    ["pericolo", "🚨 {{ n }}: " + t("rilevato!", "detected!")],
    ["allarme", "🚨 " + t("Allarme scattato", "Alarm triggered") + ": {{ n }}"],
    ["porta", "🚪 {{ n }} " + t(`aperta da ${R.portaMin} minuti`, `open for ${R.portaMin} minutes`)],
    ["elettro", "🧺 {{ n | regex_replace('(?i)\\s*(power|potenza|consumo)$', '') }} " + t("ha finito", "is done")],
    ["pioggia", "🌧️ " + t("Inizia a piovere e ci sono finestre aperte", "It's starting to rain and windows are open")],
    ["aggiornamento", "⬆️ " + t("Aggiornamento disponibile", "Update available") + ": {{ state_attr(trigger.entity_id, 'title') or n }} {{ state_attr(trigger.entity_id, 'latest_version') or '' }}"],
    ["stampa", "🖨️ {{ n | regex_replace('(?i)\\s*(print status|stato( di)? stampa)$', '') }}: {% if trigger.to_state.state == 'finish' %}" + t("stampa finita", "print finished") + "{% else %}" + t("la stampa si è fermata per un errore", "the print stopped with an error") + "{% endif %}"],
    ["batteria_bassa", "🪫 {{ n | regex_replace('(?i)\\s*(battery|batteria)(\\s*(low|bassa))?$', '') }}: " + t("pila scarica", "battery low")],
    ["batteria_attr", "🪫 {{ n }} " + t("al", "at") + " {{ trigger.to_state.attributes.battery_level }}%"],
    ["batteria", "🪫 {{ n }} " + t("al", "at") + " {{ trigger.to_state.state }}%"],
  ].filter(([k]) => c_(k));
  const msg = "{% set n = trigger.to_state.name %}" + (RAMI.length < 2 ? (RAMI[0]?.[1] || "{{ n }}")
    : RAMI.map(([k, x], i) => (i === RAMI.length - 1 ? "{% else %}" : (i ? "{% elif" : "{% if") + ` trigger.id == '${k}' %}`) + x).join("") + "{% endif %}");
  const pagine = Object.fromEntries(Object.entries(PAGINA_N).filter(([k, p]) => PAGES[p] && c_(k)));
  /* le pile e i trigger numerici che tornano da «non disponibile» non sono un avviso nuovo */
  const numerici = ["batteria", "batteria_attr"].filter(c_);
  const daDecidere = decide ? DECIDE.filter(c_) : [];
  const soglieEl = Object.fromEntries(el.map(id => { const g = soglie(id); return [id, [g.on, g.off, g.min, g.ciclo, g.quiete]]; }));
  return { id: "nduja_avvisi", alias: "'Nduja · " + t("avvisi sul telefono", "phone alerts"), description: t("Creata da 'Nduja Dashboard (Home → Avvisi → 📱)", "Created by 'Nduja Dashboard (Home → Alerts → 📱)"),
    triggers: T, conditions: [
      /* elettrodomestico finito solo se prima stava davvero lavorando (sopra 10 W): così il consumo a riposo che oscilla
         intorno ai 5 W, o la presa che torna disponibile dopo un riavvio, non manda avvisi a caso */
      ...(el.length && c_("elettro") ? [{ condition: "template", value_template: "{{ trigger.id != 'elettro' or (trigger.from_state.state | float(0)) > " + JSON.stringify(sopra) + ".get(trigger.entity_id, 15) }}" }] : []),
      ...(numerici.length ? [{ condition: "template", value_template: "{{ trigger.id not in " + JSON.stringify(numerici) + " or trigger.from_state is none or trigger.from_state.state not in " + JSON.stringify(NON_OK) + " }}" }] : []),
      ...(fin.length && c_("pioggia") ? [{ condition: "template", value_template: "{{ trigger.id != 'pioggia' or " + JSON.stringify(fin) + " | select('is_state', 'on') | list | count > 0 }}" }] : [])],
    actions: [
      /* 🔔 0.8.44: pericoli, pioggia ed elettrodomestici solo se è un evento nuovo. Se il servizio non risponde, l'avviso parte lo stesso */
      /* al primo livello (una condizione dentro un «if» fermerebbe solo quel ramo): per gli altri tipi il servizio risponde sempre «nuovo» */
      ...(daDecidere.length ? [
        { action: "nduja_dashboard.avviso_nuovo", data: { tipo: "{{ trigger.id if trigger.id in " + JSON.stringify(daDecidere) + " else 'altro' }}", entita: "{{ trigger.entity_id }}", ripeti: R.ripetiMin,
            ...(daDecidere.includes("elettro") ? { soglie: soglieEl } : {}) }, response_variable: "nuovo", continue_on_error: true },
        { condition: "template", value_template: "{{ nuovo is not defined or nuovo.nuovo is not defined or nuovo.nuovo }}" }] : []),
      ...(c.servizi || []).map(s => ({ action: "notify." + s, data: { title: "🌶️ 'Nduja", message: msg } })),
      /* app «Nduja Casa» (0.8.33.1): un'azione sola per tutti i telefoni scelti; pericoli e allarme suonano anche nelle ore di silenzio */
      ...(c.app?.length ? [{ action: "nduja_dashboard.notifica_app", data: { titolo: "🌶️ 'Nduja", testo: msg, telefoni: [...c.app],
        critico: c_("pericolo") || c_("allarme") ? "{{ trigger.id in " + JSON.stringify(["pericolo", "allarme"].filter(c_)) + " }}" : false,
        pagina: "{{ " + JSON.stringify(pagine) + ".get(trigger.id, 'home') }}",
        /* 🔔 0.8.41: il garage aperto non arriva due volte a chi lo riceve già con foto e «Chiudi» (ricche.py) */
        ...(origine && c_("porta") ? { origine: "{{ trigger.entity_id if trigger.id == 'porta' else '' }}" } : {}),
        /* 🚨 0.8.43: il tipo di avviso; il livello (critico, urgente, normale, passivo) lo sceglie Home Assistant al momento, così
           cambiarlo in ⚙️ → Notifiche sull'iPhone vale subito. Ai telefoni con l'app più vecchia della 0.21.0 non cambia niente */
        ...(livelli ? { tipo: "{{ trigger.id }}" } : {}) } }] : [])], mode: "queued", max: 20 };
}
/** il servizio «un avviso una volta sola» c'è? (Home Assistant riavviato dopo l'aggiornamento alla 0.8.44) */
const haDecide = () => { const s = cached("services", 3600e3, () => ws({ type: "get_services" })); return !!s?.nduja_dashboard?.avviso_nuovo; };
/** impronta di quello che fa l'automazione, senza i testi (che dipendono dalla lingua di chi la salva) */
const firmaAvvisi = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.triggers, cfg.conditions, cfg.actions.map(a => [a.action, a.condition, a.value_template, a.data?.telefoni, a.data?.tipo, a.data?.origine, a.data?.pagina, a.data?.ripeti, a.data?.soglie])])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
/** scrive l'automazione e si segna la sua impronta */
async function scriviAvvisi(c) {
  const cfg = automazione(c, { ...(await capacita(c)), decide: haDecide() });
  if (!cfg.triggers.length) return null;
  await api("POST", "/api/config/automation/config/nduja_avvisi", cfg);
  return firmaAvvisi(cfg);
}
/** dopo aver cambiato le soglie di un elettrodomestico: se gli avvisi sul telefono sono attivi, riscrivo l'automazione */
export async function aggiornaAvvisiTelefono() {
  if (!telefonoAttivo()) return false;
  const c = { tipi: {}, servizi: [], ...LAYOUT.notifiche };
  try { const f = await scriviAvvisi(c); if (!f) return false;
    const fp = firmaAvvisi(automazione(c, { decide: haDecide(), livelli: true, origine: true }));
    if (f !== LAYOUT.notifiche?.firma || fp !== LAYOUT.notifiche?.firmaPiena) await cambia(l => { if (l.notifiche) l.notifiche = { ...l.notifiche, firma: f, firmaPiena: fp }; });
    return true; } catch { return false; }
}
/* 🔄 0.8.44: l'automazione si aggiorna da sola (amministratore, plancia aperta) quando cambia quello che deve controllare: un aggiornamento
   o un sensore che compare o sparisce, un'integrazione tolta (Spook segnalava le entità che non c'erano più), o la versione nuova delle regole.
   Al massimo una volta ogni 10 minuti e solo a pagine caricate; un'impronta che non si riesce a scrivere non si riprova. */
let riscrivendo = false, provato = 0; const fallite = new Set();
async function allineaAvvisi() {
  if (!isAdmin() || ESEMPIO || riscrivendo || !pronto() || !telefonoAttivo() || Date.now() - provato < 10 * MIN) return;
  if (!cached("services", 3600e3, () => ws({ type: "get_services" }))) return;   // aspetto l'elenco dei servizi
  provato = Date.now();
  const c = { tipi: {}, servizi: [], ...LAYOUT.notifiche };
  const f = firmaAvvisi(automazione(c, { decide: haDecide(), livelli: true, origine: true }));
  if (f === LAYOUT.notifiche?.firmaPiena || fallite.has(f)) return;
  riscrivendo = true;
  try { const g = await scriviAvvisi(c); if (g) await cambia(l => { if (l.notifiche) l.notifiche = { ...l.notifiche, firma: g, firmaPiena: f }; }); }
  catch (e) { fallite.add(f); console.warn("nduja avvisi sul telefono", e); } finally { riscrivendo = false; }
}
HOOKS.push(() => { allineaAvvisi(); });
VISTE.aggiornaAvvisiTelefono = aggiornaAvvisiTelefono;   // 🔔 appnotifiche.js, dopo «Foto e pulsanti» e dopo i 🚨 livelli
Object.assign(ACT, {
  avNotif: () => { NB = JSON.parse(JSON.stringify(LAYOUT.notifiche || { servizi: [], tipi: {} })); NB.tipi = NB.tipi || {}; NB.servizi = NB.servizi || []; NB.app = NB.app || []; openSheet(schedaNotifiche); },
  avnS: el => { const k = el.dataset.k, i = NB.servizi.indexOf(k); i < 0 ? NB.servizi.push(k) : NB.servizi.splice(i, 1); render(); },
  avnA: el => { const k = el.dataset.k, i = NB.app.indexOf(k); i < 0 ? NB.app.push(k) : NB.app.splice(i, 1); render(); },
  avnT: el => { const k = el.dataset.k; NB.tipi[k] = NB.tipi[k] === false; render(); },
  avnSave: async () => {
    const c = JSON.parse(JSON.stringify(NB)); if (!c.app?.length) delete c.app;   // senza telefoni dell'app: le scelte restano come prima di questa versione
    if (!telefonoAttivo(c)) return toast(t("Scegli almeno un telefono", "Choose at least one phone"), true);
    const cfg = automazione(c, { ...(await capacita(c)), decide: haDecide() }); if (!cfg.triggers.length) return toast(t("Niente da controllare in casa tua per questi avvisi", "Nothing to watch in your home for these alerts"), true);
    const nuova = !telefonoAttivo();
    c.firma = firmaAvvisi(cfg); c.firmaPiena = firmaAvvisi(automazione(c, { decide: haDecide(), livelli: true, origine: true }));
    try { await api("POST", "/api/config/automation/config/nduja_avvisi", cfg);
      if (nuova) etichettaNduja(() => Object.keys(S).find(e => e.startsWith("automation.") && attr(e, "id") === "nduja_avvisi"));   // nuova: etichetta «'Nduja»
      await cambia(l => { l.notifiche = c; }); closeSheet(); toast("📱 " + t("Avvisi sul telefono attivi", "Phone alerts on")); }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e), true); }
  },
  avnOff: async () => { try { await api("DELETE", "/api/config/automation/config/nduja_avvisi"); } catch {} await cambia(l => { delete l.notifiche; }); closeSheet(); toast(t("Avvisi sul telefono spenti", "Phone alerts off")); },
});
/* ---------- ⚙️ regole degli avvisi (per tutta la casa, solo amministratori) ---------- */
let RB = null;
function schedaRegole() {
  const r = RB, w = weatherEnt();
  const num = (k, lab) => `<label class="fld1"><span>${lab}</span><input type="number" inputmode="numeric" min="${REGOLE_LIM[k][0]}" max="${REGOLE_LIM[k][1]}" value="${r[k]}" data-chg="avrN" data-k="${k}"></label>`;
  const aiuto = s => `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${s}</p>`;
  const ore = Array.from({ length: 12 }, (_, i) => i + 12);
  const ck = ([k, n]) => `<button class="ck1 ${r.off.includes(k) ? "" : "on"}" data-act="avrT" data-k="${k}"><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
  const bat = ents("person").map(info).filter(p => p.bat != null);
  return `<div class="sh-head"><div><h3>⚙️ ${t("Regole degli avvisi", "Alert rules")}</h3><div class="small muted">${t("Valgono per tutta la casa: nella Home e, dove serve, negli avvisi sul telefono.", "They apply to the whole home: on Home and, where it matters, in the phone alerts.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">🚪 ${t("Porte", "Doors")}</div>
    <div class="apn1">${num("portaMin", t("Rimasta aperta dopo (minuti)", "Left open after (minutes)"))}</div>
    ${aiuto(t("Una porta aperta da più di così diventa «forse è rimasta aperta»; con 📱 attivo arriva anche sul telefono (porte e finestre).", "A door open longer than this becomes «maybe left open»; with 📱 on it also reaches the phone (doors and windows)."))}
    <div class="fl1">🌧️ ${t("Pioggia con finestre aperte", "Rain with windows open")}</div>
    <div class="apn1">${num("pioggiaOre", t("Guarda le prossime (ore)", "Look ahead (hours)"))}${num("pioggiaPr", t("Pioggia probabile da (%)", "Rain likely from (%)"))}</div>
    ${aiuto(t("Avviso se piove già o se le previsioni orarie danno pioggia, o almeno questa probabilità, nelle prossime ore.", "Alert if it's already raining or the hourly forecast shows rain, or at least this chance, in the next hours.") + (w ? ` ${t("Meteo usato", "Weather used")}: <b>${esc(nm(w))}</b>.` : ` ⚠️ ${t("Nessun meteo in casa.", "No weather in your home.")}`))}
    <div class="fl1">🔁 ${t("Avvisi sul telefono che si ripetono", "Repeated phone alerts")}</div>
    <div class="apn1">${num("ripetiMin", t("Di nuovo solo dopo (minuti tranquillo)", "Again only after (quiet minutes)"))}</div>
    ${aiuto(t("Fumo, gas, acqua e pioggia avvisano una volta sola: un sensore che si accende e si spegne di continuo avvisa di nuovo solo se nel frattempo è rimasto tranquillo per questi minuti (0 = avvisa ogni volta). Nella Home l'avviso resta finché il pericolo c'è. Gli elettrodomestici seguono «Ciclo più breve» e «Quiete dopo la fine» della pagina Elettrodomestici → ✏️.", "Smoke, gas, water and rain alert only once: a sensor that keeps going on and off alerts again only if it stayed quiet for these minutes in between (0 = alert every time). On Home the alert stays while the danger is there. Appliances follow «Shortest cycle» and «Quiet after the end» on the Appliances page → ✏️."))}
    <div class="fl1">🧺 ${t("Elettrodomestici", "Appliances")}</div>
    <div class="apn1">${num("finitoOre", t("«Ha finito» resta per (ore)", "«Done» stays for (hours)"))}</div>
    ${aiuto(t("Dopo questo tempo l'avviso sparisce da solo; sparisce prima se «Finito» sulla scheda dell'elettrodomestico dura meno, o se parte un altro ciclo. Le soglie di ogni elettrodomestico sono nella pagina Elettrodomestici → ✏️.", "After this time the alert goes away by itself; it goes earlier if «Done» on the appliance card lasts less, or if another cycle starts. Each appliance's thresholds are on the Appliances page → ✏️."))}
    <div class="fl1">📱 ${t("Telefoni", "Phones")}</div>
    <div class="apn1">${num("telBatt", t("Scarico sotto (%)", "Low below (%)"))}</div>
    ${aiuto(t("Solo quando il telefono non è in carica.", "Only when the phone isn't charging.") + (bat.length ? " " + t("Adesso", "Now") + ": " + bat.map(p => `${esc(p.nome)} <b>${Math.round(p.bat)}%</b>`).join(" · ") + "." : "") + " " + t("Le pile dei sensori hanno le loro soglie nella pagina Batterie.", "Sensor batteries have their own thresholds on the Batteries page."))}
    ${haRaccolta() ? `<div class="fl1">♻️ ${t("Raccolta differenziata", "Waste collection")}</div>
    <label class="fld1"><span>${t("«Stasera esponi» dalle", "«Put out tonight» from")}</span><select data-chg="avrN" data-k="raccoltaOra">${ore.map(h => `<option value="${h}" ${h === r.raccoltaOra ? "selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("")}</select></label>
    ${aiuto(t("Da quest'ora gli Avvisi ricordano cosa portare fuori per il ritiro di domani.", "From this time the Alerts remind you what to put out for tomorrow's pickup."))}` : ""}
    ${VISTE.backupConf?.() ? `<div class="fl1">🛟 ${t("Backup di Home Assistant", "Home Assistant backups")}</div>
    <div class="apn1">${num("backupGiorni", t("Avvisa se più vecchio di (giorni)", "Alert if older than (days)"))}</div>
    ${aiuto(t("Avviso se l'ultimo backup automatico non è riuscito o è più vecchio di così. Cosa salvare, quando e dove: ⚙️ Impostazioni → 🛟 Backup.", "Alert if the last automatic backup failed or is older than this. What, when and where: ⚙️ Settings → 🛟 Backups."))}` : ""}
    <div class="fl1">🧹 ${t("Come si cancellano gli avvisi", "How alerts are cleared")}</div>
    <div class="seg">${[["uno", t("Uno alla volta", "One at a time")], ["tutti", t("Tutti insieme", "All together")], ["entrambi", t("Tutti e due", "Both")]].map(([k, n]) => `<button class="${modoCanc(r.cancella) === k ? "act" : ""}" data-act="avrC" data-v="${k}" aria-pressed="${modoCanc(r.cancella) === k}">${n}</button>`).join("")}</div>
    ${aiuto(t("Uno alla volta: ✕ su ogni avviso (sul telefono anche trascinandolo di lato). Tutti insieme: il pulsante «🧹 Cancella tutti», con conferma; allarme, fumo, gas e acqua si cancellano sempre uno alla volta. Un avviso cancellato torna se la situazione cambia; vale per questo dispositivo.", "One at a time: ✕ on each alert (on the phone also by swiping it sideways). All together: the «🧹 Clear all» button, with confirmation; alarm, smoke, gas and water are always cleared one at a time. A cleared alert comes back if the situation changes; it applies to this device."))}
    <div class="fl1">🏠 ${t("Da mostrare nella Home", "Show on Home")}</div>
    <div class="cks1">${TIPI_HOME().filter(([k]) => (k !== "backup" || VISTE.backupConf?.()) && (k !== "pacchi" || VISTE.haPacchi?.()) && (k !== "stampa" || VISTE.haStampanti?.())).map(ck).join("")}</div>
    ${aiuto(t("Fumo, gas, acqua e allarme si vedono sempre. Gli avvisi delle altre pagine (aria, acqua, meteo, piante, scadenze…) si regolano nelle loro pagine.", "Smoke, gas, water and alarm are always shown. Alerts from other pages (air, water, weather, plants, deadlines…) are set on their own pages."))}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="avrSave">💾 ${t("Salva", "Save")}</button><button class="btn" data-act="avrDef">↺ ${t("Valori di partenza", "Defaults")}</button></div>`;
}
CHG.avrN = el => { const k = el.dataset.k, v = parseInt(el.value, 10), [lo, hi] = REGOLE_LIM[k];
  RB[k] = isNaN(v) ? REGOLE_DEF[k] : Math.min(hi, Math.max(lo, v)); render(); };
Object.assign(ACT, {
  avRegole: () => { RB = { ...regole(), off: [...(LAYOUT.avvisi?.off || [])], cancella: modoCanc() }; openSheet(schedaRegole); },
  avrC: el => { RB.cancella = modoCanc(el.dataset.v); render(); },
  avrT: el => { const k = el.dataset.k, i = RB.off.indexOf(k); i < 0 ? RB.off.push(k) : RB.off.splice(i, 1); render(); },
  avrDef: () => { RB = { ...REGOLE_DEF, off: [], cancella: "entrambi" }; render(); },
  avrSave: async () => {
    /* salvo solo quello che è diverso dai valori di partenza: chi non cambia niente resta come prima */
    const a = {}; for (const k in REGOLE_DEF) if (RB[k] !== REGOLE_DEF[k]) a[k] = RB[k];
    if (RB.off.length) a.off = [...RB.off];
    if (modoCanc(RB.cancella) !== "entrambi") a.cancella = RB.cancella;
    const porta = regole().portaMin, ripeti = regole().ripetiMin;
    await cambia(l => { if (Object.keys(a).length) l.avvisi = a; else delete l.avvisi; });
    if (JSON.stringify(LAYOUT.avvisi || {}) !== JSON.stringify(a)) return;   // non salvato: l'errore l'ha già detto cambia()
    closeSheet();
    /* l'automazione del telefono usa i minuti della porta: la riscrivo se sono cambiati */
    const tel = (regole().portaMin !== porta || regole().ripetiMin !== ripeti) && await aggiornaAvvisiTelefono();
    toast("⚙️ " + t("Regole salvate", "Rules saved") + (tel ? " · 📱 " + t("automazione aggiornata", "automation updated") : ""));
  },
});
/** nasconde (cancella) gli avvisi con queste chiavi su questo dispositivo */
function nascondi(chiavi) {
  const N = nascosti(), ora = Date.now();
  for (const k of chiavi) N[k] = ora;
  for (const k of Object.keys(N)) if (ora - N[k] > 7 * 864e5) delete N[k];   // pulizia
  sSet("dismiss", JSON.stringify(N)); render();
}
ACT.avHide = (el, e) => { e?.stopPropagation?.(); nascondi([el.dataset.k]); };
/* 🧹 Cancella tutti: tocca ancora per confermare. Allarme e pericoli restano (si cancellano uno alla volta) */
ACT.avTutti = (el, e) => {
  e?.stopPropagation?.();
  if (!cancTutti()) return;
  const L = avvisi().filter(a => !urgente(a.k)).map(a => a.k);
  if (!L.length) return;
  if (!sicuro(el, t(`Tocca ancora: cancello ${L.length} avvisi`, `Tap again: I'll clear ${L.length} alerts`))) return;
  nascondi(L);
  toast("🧹 " + t(`${L.length} avvisi cancellati: tornano se la situazione cambia`, `${L.length} alerts cleared: they come back if the situation changes`));
};

/* 👆 trascina di lato per cancellare un avviso (dito o penna; col mouse resta ✕). La pagina non scorre di lato sopra gli avvisi (data-noscorri) */
let SW = null;
const SOGLIA_SW = 0.35;   // frazione della larghezza oltre cui l'avviso si cancella
document.addEventListener("pointerdown", e => {
  if (e.pointerType === "mouse" || SW) return;
  const r = e.target.closest?.(".av3[data-sw]"); if (!r || e.target.closest(".x3") || !cancUno()) return;
  SW = { r, k: r.dataset.sw, x0: e.clientX, y0: e.clientY, dx: 0, via: false, id: e.pointerId };
}, { passive: true });
document.addEventListener("pointermove", e => {
  if (!SW || e.pointerId !== SW.id) return;
  const dx = e.clientX - SW.x0, dy = e.clientY - SW.y0;
  if (!SW.via) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { SW = null; return; }   // scorre in su o in giù
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    SW.via = true; SW.r.classList.add("sw1on");
    try { SW.r.setPointerCapture(e.pointerId); } catch {}
  }
  SW.dx = dx;
  SW.r.style.transform = `translateX(${dx}px)`;
  SW.r.style.opacity = String(Math.max(.25, 1 - Math.abs(dx) / (SW.r.offsetWidth || 300)));
}, { passive: true });
function fineSw(e) {
  const s = SW; if (!s || (e && e.pointerId !== s.id)) return;
  SW = null;
  if (!s.via) return;
  /* il tocco che ha trascinato non deve aprire l'avviso */
  const blocca = ev => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener("click", blocca, { capture: true, once: true });
  setTimeout(() => document.removeEventListener("click", blocca, { capture: true }), 400);
  const w = s.r.offsetWidth || 300, via = Math.abs(s.dx) > w * SOGLIA_SW && e?.type !== "pointercancel";
  const piano = matchMedia("(prefers-reduced-motion: reduce)").matches;
  s.r.style.transition = piano ? "none" : "transform .18s ease, opacity .18s ease";
  if (via) {
    s.r.style.transform = `translateX(${Math.sign(s.dx) * w}px)`; s.r.style.opacity = "0";
    setTimeout(() => nascondi([s.k]), piano ? 0 : 180);
  } else {
    s.r.style.transform = ""; s.r.style.opacity = "";
    setTimeout(() => { s.r.style.transition = ""; s.r.classList.remove("sw1on"); }, 200);
  }
}
document.addEventListener("pointerup", fineSw, { passive: true });
document.addEventListener("pointercancel", fineSw, { passive: true });
