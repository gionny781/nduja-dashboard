/* 'Nduja Dashboard — nucleo: connessione a Home Assistant, stati, registri (aree, piani, dispositivi),
   lingua, componenti comuni, navigazione e disegno della pagina senza ricostruirla ogni volta.
   Gira dentro il pannello della barra laterale: usa la connessione già aperta da Home Assistant. */

/* ================= stato condiviso ================= */
export const S = {};          // stati delle entità
export const REG = {};        // entity_id -> { area, device, hidden, cat, platform, labels, tk }
export const AREAS = {};      // area_id -> { name, floor, icon }
export const FLOORS = {};     // floor_id -> { name, level, icon }
export const DEVICES = {};    // device_id -> { name, area, model, maker, entries }
export const ACT = {};        // azioni: data-act="nome"
export const CHG = {};        // azioni su change (slider, select)
export const UI = { page: null, sheet: null, user: null, opt: {}, version: "", edit: false, ss: false };
/* scelte dell'utente, salvate in Home Assistant e uguali su tutti i dispositivi:
   { configured, mode:"auto"|"manual", include:[] (manuale), exclude:[] (automatica), hiddenAreas:[], areaOrder:[],
     (le persone seguono sempre exclude, anche in manuale: 0.8.2), names:{id:nome}, rooms:{id:area}, sensors:{area:{temp,hum}}, weather, pages:{id:false}, customPages:[{id,title,icon,items}],
     seen:[entity_id già visti], seenCars:[dispositivi delle auto già viste] (novita.js) } */
export const LAYOUT = {};
/* ---------- velocità con tante entità (0.7.59) ----------
   Con migliaia di entità, rifare le stesse scansioni di tutti gli stati decine di volte per ogni ridisegno blocca i tablet.
   VERS.gen cambia quando cambiano le entità presenti, il registro o le scelte della casa; VERS.ver anche a ogni cambio di stato.
   memoGen: risultati che dipendono solo da quali entità ci sono (riconoscimenti automatici, elenchi per dominio e per area);
   memoVer: risultati che dipendono anche dagli stati: calcolati una volta sola finché nessuno stato cambia. */
export const VERS = { gen: 0, ver: 0 };
export const nuovaGen = () => { VERS.gen++; VERS.ver++; };
export function memoGen(fn) { let g = -1, v; return () => { if (g !== VERS.gen) { v = fn(); g = VERS.gen; } return v; }; }
export function memoVer(fn) { let g = -1, v; return () => { if (g !== VERS.ver) { v = fn(); g = VERS.ver; } return v; }; }
let IDX = null, IDXg = -1;
function indice() {
  if (IDX && IDXg === VERS.gen) return IDX;
  const tutti = Object.keys(S), dom = {}, area = {}, disp = {};
  for (const id of tutti) {
    const d = id.slice(0, id.indexOf("."));
    (dom[d] || (dom[d] = [])).push(id);
    const a = areaOf(id); if (a) (area[a] || (area[a] = [])).push(id);
    const dv = REG[id]?.device; if (dv) (disp[dv] || (disp[dv] = [])).push(id);
  }
  IDXg = VERS.gen; return (IDX = { tutti, dom, area, disp });
}
/** tutti gli id delle entità (come Object.keys(S), ma senza rifarlo ogni volta): non modificare l'elenco restituito */
export const tutteLeEntita = () => indice().tutti;
/** id delle entità di un dominio / di un'area: non modificare l'elenco restituito */
export const idsDi = dom => indice().dom[dom] || [];
export const idsArea = a => indice().area[a] || [];
/** id delle entità di un dispositivo: non modificare l'elenco restituito */
export const idsDispositivo = d => indice().disp[d] || [];
export const isAdmin = () => !!UI.user?.is_admin;
export let conn = null;

export const $ = s => document.querySelector(s);
/* ---------- 🏡 casa di esempio (esempio.js, 0.7.62) ----------
   Accesa (sessionStorage «nduja_esempio», solo in questa scheda del browser) la plancia parla con il finto Home Assistant
   in memoria di esempio/casa.js e non usa la connessione vera: niente arriva a Home Assistant e niente della casa vera viene letto.
   Anche le scelte di questo dispositivo restano in memoria e spariscono uscendo; si leggono solo quelle dell'aspetto (tema, grafica,
   leggibilità…), così la casa di esempio si vede come il resto della plancia. */
export const ESEMPIO = (() => { try { return sessionStorage.getItem("nduja_esempio") === "1"; } catch { return false; } })();
const ES_MEM = new Map(), ES_ASPETTO = ["theme", "lite", "liteAuto", "liteSoglia", "liteFps", "kiosk", "nav", "testo", "contrasto", "moto", "sfondo", "sfLite", "oggetti", "frasi", "manuale", "nbPos", "nbDim", "scorri"];
/** scelte di questo dispositivo (localStorage «nduja_…»): non toccano gli altri dispositivi */
export const sGet = k => {
  if (ESEMPIO && (ES_MEM.has(k) || !ES_ASPETTO.includes(k))) return ES_MEM.get(k) ?? null;
  try { return localStorage.getItem("nduja_" + k); } catch { return null; }
};
export const sSet = (k, v) => { if (ESEMPIO) { ES_MEM.set(k, String(v)); return; } try { localStorage.setItem("nduja_" + k, v); } catch {} };
export const sDel = k => { if (ESEMPIO) { ES_MEM.set(k, null); return; } try { localStorage.removeItem("nduja_" + k); } catch {} };

/* ================= lingua ================= */
const LANG = (() => { try { return (parent.document.documentElement.lang || navigator.language || "en").slice(0, 2); } catch { return (navigator.language || "en").slice(0, 2); } })();
export const IT = LANG === "it";
export const LOC = IT ? "it-IT" : (navigator.language || "en-US");
/** testo nelle due lingue: t("Ciao", "Hello") */
export const t = (it, en) => IT ? it : en;

/* ================= helper valori ================= */
export const ok = id => !!S[id] && !["unavailable", "unknown", ""].includes(S[id].state);
/** un clima che sta lavorando davvero (0.8.11.1): se dice cosa sta facendo (hvac_action) conta solo quando scalda, raffredda,
    deumidifica o ventila; un termostato in automatico/programma che aspetta («idle») non è «acceso». Senza hvac_action (condizionatori
    a infrarossi) basta che non sia spento. */
const CLIMA_LAVORA = ["heating", "cooling", "drying", "fan", "preheating", "defrosting"];
export const climaLavora = id => {
  /* potenza collegata con la soglia scelta dall'utente (0.8.11.2): comanda lei, anche se lo accendi o spegni col telecomando */
  const P = LAYOUT.climaPot?.[id], ps = P && P.w != null && P.w !== "" ? potenzaClima(id) : null;
  if (ps && ok(ps) && !isNaN(+S[ps].state)) return +S[ps].state > +P.w;
  if (!ok(id) || S[id].state === "off") return false;
  const a = S[id].attributes?.hvac_action;
  return a == null ? true : CLIMA_LAVORA.includes(a);
};
export const isOn = id => ["on", "open", "opening", "playing", "home", "unlocked"].includes(S[id]?.state);
export const fnum = (v, d = 1) => (v == null || v === "" || isNaN(+v)) ? "—" : (+v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
export const val = id => ok(id) && !isNaN(+S[id].state) ? +S[id].state : null;
export const attr = (id, a) => S[id]?.attributes?.[a];
export const unit = id => attr(id, "unit_of_measurement") || "";
export const nmHA = id => String(S[id]?.attributes?.friendly_name || id.split(".")[1].replace(/_/g, " ")).trim();
/** nome da mostrare: quello scelto dall'utente, altrimenti quello di Home Assistant */
export const nm = id => LAYOUT.names?.[id] || nmHA(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const watts = w => w == null ? "—" : Math.abs(w) >= 1000 ? fnum(w / 1000, 2) + " kW" : Math.round(w) + " W";
/** potenza in W qualunque sia l'unità (W, kW, MW) */
export const W = id => { const v = val(id); if (v == null) return null; const u = unit(id).toLowerCase(); return u === "kw" ? v * 1000 : u === "mw" ? v * 1e6 : v; };
export const ago = iso => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return t("adesso", "now");
  if (s < 3600) return Math.floor(s / 60) + t(" min fa", " min ago");
  if (s < 86400) return Math.floor(s / 3600) + t(" h fa", " h ago");
  return new Date(iso).toLocaleDateString(LOC, { day: "numeric", month: "short" });
};
/** durata leggibile da secondi: «45 s», «12 min», «5 h 20 min», «3 g 4 h» */
export const durata = sec => {
  if (sec == null || isNaN(sec) || sec < 0) return "—";
  const g = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
  if (g) return g + t(" g", " d") + (h && g < 10 ? " " + h + " h" : "");
  if (h) return h + " h" + (m ? " " + m + " min" : "");
  return m ? m + " min" : Math.round(sec) + " s";
};
export const hhmm = d => new Date(d).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
export const domain = id => id.split(".")[0];
/* in modalità manuale queste cose si vedono solo se l'utente le ha aggiunte */
/* le persone (person.*) non ci sono (0.8.2, #4): compaiono sempre, anche in modalità manuale, salvo quelle tolte apposta (LAYOUT.exclude) */
export const MANUAL = ["light", "climate", "switch", "cover", "fan", "media_player", "lock", "humidifier", "vacuum", "valve", "siren", "scene", "camera", "alarm_control_panel", "remote"];
/** entità nascoste finché l'utente non le aggiunge (doppioni delle telecamere, mappe dei robot…): funzioni registrate dalle pagine */
export const DEFAULT_OFF = [];
export const defaultOff = id => DEFAULT_OFF.some(f => { try { return f(id); } catch { return false; } }) && !(LAYOUT.show || []).includes(id);
/* ---------- entità «tecniche» (0.8.6, #14) ----------
   Integrazioni che creano entità per ogni browser o tablet e non per la casa: browser_mod (percorso, visibilità, utente, misure,
   pila, schermo come luce, lettore… per ogni browser registrato) e Fully Kiosk (lettore, telecamera, schermo, salvaschermo del tablet a muro).
   Restano fuori da tutta la plancia, in tutte e due le modalità, finché l'utente non le aggiunge a mano con ＋ (LAYOUT.show).
   0.8.9.1 (#26): in manuale non basta più LAYOUT.include, che si riempie anche con «Tutti» della configurazione guidata o passando
   da automatica a manuale (così tornavano i lettori dei browser in «Dove ascolti»); ＋ ora le mette anche in LAYOUT.show (edit.js, mostra).
   Senza registro (entità senza unique_id) le riconosco dall'attributo type: "browser_mod", se c'è.
   I sensori dell'app di Home Assistant (mobile_app) non sono qui: li usano già Persone e Batterie, e le altre pagine non li mostrano. */
export const PIATT_TECNICHE = ["browser_mod", "fully_kiosk"];
export const tecnica = id => PIATT_TECNICHE.includes(REG[id]?.platform) || (!REG[id] && S[id]?.attributes?.type === "browser_mod");
DEFAULT_OFF.push(tecnica);
/** nascosta di partenza? In automatica tutte quelle di DEFAULT_OFF; in manuale (dove si vede solo quello che hai scelto) le tecniche, salvo quelle aggiunte con ＋ */
export const nascostaPartenza = id => isManual() ? tecnica(id) && !(LAYOUT.show || []).includes(id) : defaultOff(id);
export const OPENING = ["door", "window", "opening", "garage_door"];
export const manualKind = id => MANUAL.includes(id.split(".")[0]) || (id.startsWith("binary_sensor.") && OPENING.includes(S[id]?.attributes?.device_class));
export const isManual = () => LAYOUT.mode === "manual";
/** le persone si tolgono solo apposta (✏️ → ✕, in tutte e due le modalità) e non spariscono con una stanza nascosta: una persona non è un dispositivo della stanza */
export const isPerson = id => id.startsWith("person.");
export const excluded = id => isPerson(id) ? (LAYOUT.exclude || []).includes(id)
  : (isManual() ? manualKind(id) && !(LAYOUT.include || []).includes(id) : (LAYOUT.exclude || []).includes(id))
  || (!!areaOf(id) && (LAYOUT.hiddenAreas || []).includes(areaOf(id)));
/** tutte le entità di un dominio che hanno senso in una plancia (senza filtri del wizard) */
const BASE = {}, VIS = {}; let baseG = -1, visV = -1;
function base(dom) {
  if (baseG !== VERS.gen) { baseG = VERS.gen; for (const k in BASE) delete BASE[k]; }
  return BASE[dom] || (BASE[dom] = idsDi(dom).filter(id => !REG[id]?.hidden && REG[id]?.cat == null));
}
function visibili(dom) {
  if (visV !== VERS.ver) { visV = VERS.ver; for (const k in VIS) delete VIS[k]; }
  return VIS[dom] || (VIS[dom] = base(dom).filter(id => !excluded(id) && !nascostaPartenza(id)));
}
export const allEnts = (dom, pred) => pred ? base(dom).filter(id => pred(id, S[id])) : base(dom).slice();
/** entità visibili: come sopra, meno quelle tolte nel wizard */
export const ents = (dom, pred) => pred ? visibili(dom).filter(id => pred(id, S[id])) : visibili(dom).slice();
export const areaOf = id => LAYOUT.rooms?.[id] || REG[id]?.area || null;
export const inArea = (area, dom, pred) => { const A = new Set(idsArea(area)); return visibili(dom).filter(id => A.has(id) && (!pred || pred(id, S[id]))); };
export const deviceClass = id => attr(id, "device_class");
/** nome breve: toglie il nome della stanza davanti ("Cucina Luce" → "Luce") */
export function shortName(id) {
  const n = nm(id), a = AREAS[areaOf(id)]?.name;
  if (a && n.toLowerCase().startsWith(a.toLowerCase() + " ") && n.length > a.length + 2) return n.slice(a.length + 1);
  return n;
}
/** stanze ordinate per piano */
export function areasSorted(all) {
  const fl = f => FLOORS[f]?.level ?? 99, ord = LAYOUT.areaOrder || [];
  const pos = a => { const i = ord.indexOf(a); return i < 0 ? 999 : i; };
  return Object.keys(AREAS).filter(a => all || !(LAYOUT.hiddenAreas || []).includes(a))
    .sort((a, b) => fl(AREAS[a].floor) - fl(AREAS[b].floor) || pos(a) - pos(b) || AREAS[a].name.localeCompare(AREAS[b].name, LOC));
}
/** ordine scelto dall'utente per un elenco (LAYOUT.ordine[chiave], si sceglie trascinando in ✏️ Modifica):
    prima quelli scelti, nel loro ordine, poi i nuovi nell'ordine di oggi. id(x) dà la chiave di un elemento (se non è già un id). */
export function ordina(L, chiave, id = x => x) {
  const o = LAYOUT.ordine?.[chiave]; if (!Array.isArray(o) || !o.length) return [...L];
  const pos = new Map(o.map((k, i) => [k, i])), p = (x, i) => pos.has(id(x)) ? pos.get(id(x)) : 1e6 + i;
  return L.map((x, i) => [x, p(x, i)]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
}
/** temperatura e umidità di una stanza: il primo sensore adatto nell'area */
export const climateSensors = (area, dc) => allEnts("sensor", id => areaOf(id) === area && deviceClass(id) === dc && ok(id));
/* sensori che NON sono la temperatura della stanza: caldaie, interni dei dispositivi, CPU, batterie, esterni */
const NON_STANZA = /device_temp|temperatura_?dispositivo|cpu|chip|processor|\bsoc\b|disk|nas\b|router|modem|fritz|flow|mandata|ritorno|return|setpoint|target|\bch_|_ch_|dhw|boiler|caldaia|acqua|water|module|modulo|inner|interna|internal|esterna|outdoor|outside|batter|switch_\d|channel_\d|relay|inverter|plug|presa|dew|rugiada|feels|percepita|min\b|max\b/i;
/* umidità senza device_class (sensori modello, alcuni Zigbee e Tuya: solo l'unità «%», 0.8.6 #10): la riconosco dal nome */
const NOME_UMID = /umid|humid|\bhum\b|_hum(_|$)|\brh\b|igro|hygro/i;
const isUmidStanza = id => { const dc = deviceClass(id); return dc === "humidity" || (!dc && unit(id) === "%" && NOME_UMID.test(id + " " + nmHA(id))); };
function climateSensor(area, dc) {
  const k = dc === "temperature" ? "temp" : "hum", sc = LAYOUT.sensors?.[area]?.[k];
  if (sc === "none") return null; if (sc && S[sc]) return sc;
  let best = null, top = -99;
  const ok_ = dc === "temperature" ? id => deviceClass(id) === dc : isUmidStanza;
  for (const id of inArea(area, "sensor", id => ok_(id) && ok(id))) {
    if (NON_STANZA.test(id + " " + nmHA(id))) continue;
    let p = 0, dev = REG[id]?.device;
    const altro = dc === "temperature" ? "humidity" : "temperature";
    if (dev && idsDispositivo(dev).some(x => x !== id && deviceClass(x) === altro)) p += 2;   // termoigrometro vero
    if (dc === "temperature" && /temp|temperatura/i.test(nmHA(id))) p += 1;
    if (dc === "temperature") { const v = val(id); if (v != null && (v < 5 || v > 40)) p -= 3; }
    /* sonde delle piante (Mi Flora, plant): misurano il vaso, non la stanza (0.8.6) */
    if (REG[id]?.platform === "plant" || (dev && idsDispositivo(dev).some(x => deviceClass(x) === "moisture" || /S\/cm$/.test(unit(x))))) p -= 4;
    if (dc === "humidity" && deviceClass(id) !== "humidity") p -= 1;   // senza tipo: va bene, ma uno col tipo giusto vince
    if (p > top) { top = p; best = id; }
  }
  return best;
}
export const roomTemp = area => { const c = inArea(area, "climate").find(id => attr(id, "current_temperature") != null); const s = climateSensor(area, "temperature"); return s ? val(s) : c ? attr(c, "current_temperature") : null; };
/** da dove viene la temperatura di una stanza: [entity_id, attributo o null] (riassunto.js la legge anche nell'automazione) */
export const roomTempSrc = area => { const s = climateSensor(area, "temperature"); if (s) return [s, null]; const c = inArea(area, "climate").find(id => attr(id, "current_temperature") != null); return c ? [c, "current_temperature"] : null; };
/** da dove viene l'umidità di una stanza: un sensore, altrimenti l'umidità letta dal termostato o dall'umidificatore della stanza (0.8.6, #10) */
export const roomHumSrc = area => {
  if (LAYOUT.sensors?.[area]?.hum === "none") return null;
  const s = climateSensor(area, "humidity"); if (s) return [s, null];
  const c = [...inArea(area, "climate"), ...inArea(area, "humidifier")].find(id => ok(id) && attr(id, "current_humidity") != null && !isNaN(+attr(id, "current_humidity")));
  return c ? [c, "current_humidity"] : null;
};
export const roomHum = area => { const r = roomHumSrc(area); if (!r) return null; return r[1] ? +attr(r[0], r[1]) : val(r[0]); };
/* ---------- presenza nella stanza (0.8.6, #10) ----------
   Movimento (PIR), occupazione e presenza (mmWave, FP2…): binary_sensor con il tipo giusto, anche senza tipo se il nome lo dice,
   e i sensori «stato della presenza» dei radar (Zigbee2MQTT, Tuya: «presence», «move», «none»…). Si sceglie a mano in ✏️ della stanza
   (LAYOUT.sensors[stanza].pres = entity_id | "none"). */
export const PRESENZA = ["motion", "occupancy", "presence"];
const NOME_PRES = /presen|occupan|mmwave|radar|movimento|motion|\bpir\b/i;
const PRES_SI = /^(on|presence|present|presente|occupied|occupato|detected|move|moving|movement|small_?move|large_?move|peaceful|someone|people|motion|home|true|yes|si|sì)$/i;
export const isPresenza = id => {
  if (id.startsWith("binary_sensor.")) { const dc = deviceClass(id); return PRESENZA.includes(dc) || (!dc && NOME_PRES.test(id + " " + nmHA(id))); }
  return id.startsWith("sensor.") && /presen|occupan/i.test(id + " " + nmHA(id)) && !unit(id) && isNaN(+S[id]?.state) && deviceClass(id) !== "timestamp";
};
/** c'è qualcuno secondo questo sensore? */
export const presente = id => ok(id) && (id.startsWith("binary_sensor.") ? S[id].state === "on" : PRES_SI.test(String(S[id].state).trim()));
/** sensori di presenza di una stanza: quello scelto, oppure tutti quelli trovati nella stanza */
export function sensoriPresenza(area) {
  const sc = LAYOUT.sensors?.[area]?.pres;
  if (sc === "none") return []; if (sc && S[sc]) return [sc];
  return [...inArea(area, "binary_sensor", isPresenza), ...inArea(area, "sensor", isPresenza)];
}
/** presenza nella stanza adesso: null se non ci sono sensori, altrimenti { on: [sensori che vedono qualcuno], ic: 🏃 (movimento) o 👤 (presenza) } */
export function roomPresence(area) {
  const L = sensoriPresenza(area); if (!L.length) return null;
  const on = L.filter(presente);
  return { ids: L, on, ic: on.length && on.every(id => deviceClass(id) === "motion") ? "🏃" : "👤" };
}
export const openings = () => ents("binary_sensor", id => OPENING.includes(deviceClass(id)));
/** distanza in km tra due punti (lat/lon) */
export function km(a1, o1, a2, o2) {
  if ([a1, o1, a2, o2].some(v => v == null)) return null;
  const R = 6371, r = x => x * Math.PI / 180, d1 = r(a2 - a1), d2 = r(o2 - o1);
  const q = Math.sin(d1 / 2) ** 2 + Math.cos(r(a1)) * Math.cos(r(a2)) * Math.sin(d2 / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(q));
}
/* ---------- luci: luci vere, gruppi e interruttori usati come luci (scelti con ✏️ nella pagina Luci) ---------- */
/** membri di un gruppo di luci (gruppi di Home Assistant, Zigbee, Hue…: hanno l'attributo entity_id) */
export function membriLuce(id) {
  const e = attr(id, "entity_id");
  if (Array.isArray(e)) return e.filter(x => /^(light|switch)\./.test(x) && x !== id);
  /* gruppi Hue: hanno i nomi delle luci (attributo lights), non le entità */
  const N = attr(id, "lights"); if (!Array.isArray(N) || !N.length) return [];
  const nomi = new Set(N.map(n => String(n).toLowerCase()));
  return Object.keys(S).filter(x => x !== id && x.startsWith("light.") && !Array.isArray(attr(x, "lights")) && nomi.has(nmHA(x).toLowerCase()));
}
export const isLightGroup = id => id.startsWith("light.") && (membriLuce(id).length > 0 || attr(id, "is_hue_group") === true);
/** interruttori (switch) che comandano una luce: li sceglie l'utente con ✏️ */
export const isLightSwitch = id => id.startsWith("switch.") && (LAYOUT.lightSwitches || []).includes(id);
/** tutte le luci della plancia (anche i gruppi), di una stanza o della casa */
export const luci = area => [...ents("light"), ...ents("switch", isLightSwitch)].filter(id => !area || areaOf(id) === area);
/** le luci da contare: senza i gruppi che ripetono luci già presenti nella plancia (niente doppioni) */
export function luciContate(area) {
  const L = luci(), vis = new Set(L);
  const doppio = id => isLightGroup(id) && membriLuce(id).some(m => vis.has(m));
  return L.filter(id => !doppio(id) && (!area || areaOf(id) === area));
}
export const lightsOn = area => luciContate(area).filter(id => S[id].state === "on");
/** accende o spegne un elenco di luci (anche interruttori) */
export function luciComando(ids, on) {
  const per = {}; ids.forEach(id => (per[domain(id)] = per[domain(id)] || []).push(id));
  return Promise.all(Object.entries(per).map(([d, L]) => svc(d, on ? "turn_on" : "turn_off", {}, { entity_id: L })));
}
/* ---------- TV e schermi (pagina Media): TV, decoder, Apple TV, Chromecast, Fire TV, console ---------- */
const TV_PIATT = ["androidtv_remote", "androidtv", "apple_tv", "samsungtv", "webostv", "braviatv", "philips_js", "roku", "vizio", "panasonic_viera", "ps4", "xbox", "firetv"];
/** il telecomando (remote.*) di un lettore: sullo stesso dispositivo, altrimenti con lo stesso nome */
export function remotoDi(id) {
  const dev = REG[id]?.device, R = idsDi("remote");
  return (dev && R.find(x => REG[x]?.device === dev)) || R.find(x => nmHA(x).toLowerCase() === nmHA(id).toLowerCase()) || null;
}
/** il lettore (media_player) di un telecomando, se c'è */
export function lettoreDi(rid) {
  const dev = REG[rid]?.device, M = idsDi("media_player");
  return (dev && M.find(x => REG[x]?.device === dev)) || M.find(x => nmHA(x).toLowerCase() === nmHA(rid).toLowerCase()) || null;
}
/** è uno schermo (TV, decoder, box, console) e non una cassa? Prima la correzione dell'amministratore (LAYOUT.mdTv, pagina Media → ✏️) */
export const isTV = id => id.startsWith("media_player.") && (LAYOUT.mdTv?.[id] != null ? !!LAYOUT.mdTv[id] : tvAuto(id));
/** riconoscimento automatico: classe, integrazione, telecomando, nome o modello */
export function tvAuto(id) {
  if (!id.startsWith("media_player.")) return false;
  const dc = attr(id, "device_class"); if (dc === "tv" || dc === "receiver") return true;
  if (dc === "speaker") return false;
  if (TV_PIATT.includes(REG[id]?.platform) || remotoDi(id)) return true;
  const mod = String(DEVICES[REG[id]?.device]?.model || "");
  if (REG[id]?.platform === "cast") return /chromecast(?!\s*audio)|google\s*tv|shield|\btv\b/i.test(mod + " " + nmHA(id));
  return /\btv\b|_tv\b|^media_player\.tv_|televis|chromecast(?!\s*audio)|fire\s*tv|apple\s*tv|shield|decoder|sky\s*q|tim\s*box|xbox|playstation|\bps[45]\b/i.test(id + " " + nmHA(id) + " " + mod);
}
/** le TV vanno nella pagina Media (se c'è e non è spenta): allora la pagina Musica tiene solo le casse */
export const tvInMedia = () => { try { return !!PAGES.media && PAGES.media.show() && LAYOUT.pages?.media !== false && utenteCfg().pages?.media !== false; } catch { return false; } };

/* ================= servizi ================= */
/** messaggio a comparsa; azione = [testo, funzione] aggiunge un pulsante (es. «Annulla») e lo lascia qualche secondo in più */
export function toast(msg, err, azione) {
  const el = $("#toast"); toast._az = azione?.[1] || null;
  if (azione) el.innerHTML = `<span>${esc(msg)}</span><button class="tst1b" data-act="toastAz">${esc(azione[0])}</button>`; else el.textContent = msg;
  el.className = "toast show" + (err ? " err" : "") + (azione ? " az" : "");
  clearTimeout(toast._t); toast._t = setTimeout(() => { el.className = "toast"; toast._az = null; }, Math.max(azione ? 6500 : 2800, Math.min(9000, String(msg).length * 55)));   // i messaggi lunghi restano il tempo di leggerli
}
export const ws = msg => conn.sendMessagePromise(msg);
/* ---------- codice per aprire gli accessi (codice.js, 0.8.6, #13) ----------
   I comandi che possono aprire qualcosa passano da GUARDIA.f(dom, service, data, target): null = vai, altrimenti una promessa che dice
   se il codice è giusto (il tastierino). Così vale ovunque si apra un accesso: Sicurezza, Home, Colpo d'occhio, schede, finestre delle stanze.
   Senza codice giusto il comando non parte e la promessa fallisce con e.codice (in silenzio, vedi sotto). */
export const GUARDIA = { f: null };
const DOM_ACCESSI = /^(lock|cover|switch|button|input_button|input_boolean|script)$/;
window.addEventListener("unhandledrejection", e => { if (e.reason?.codice) e.preventDefault(); });
export async function svc(dom, service, data = {}, target) {
  const p = GUARDIA.f && DOM_ACCESSI.test(dom) ? GUARDIA.f(dom, service, data, target) : null;
  if (p && !(await p)) { const e = new Error(t("Serve il codice", "Code needed")); e.codice = true; throw e; }
  try { return await ws({ type: "call_service", domain: dom, service, service_data: data, target }); }
  catch (e) { toast(t("Comando non riuscito: ", "Command failed: ") + (e.message || e.code || dom + "." + service), true); throw e; }
}
export async function svcResp(dom, service, data, entity_id) {
  const r = await ws({ type: "call_service", domain: dom, service, service_data: data || {}, target: entity_id ? { entity_id } : undefined, return_response: true });
  return r.response;
}
const cache = {};
/** valore caricato una volta e tenuto per ttl; ridisegna quando arriva */
export function cached(key, ttl, loader) {
  const c = cache[key];
  if (c && (Date.now() - c.t < ttl || c.loading)) return c.v;
  cache[key] = { t: Date.now(), v: c?.v, loading: true };
  loader().then(v => { cache[key] = { t: Date.now(), v }; render(); }).catch(e => { console.warn(key, e); cache[key] = { t: Date.now(), v: c?.v }; });
  return c?.v;
}
/** dimentica i valori in cache che iniziano con prefix (per ricaricarli subito) */
export function uncache(prefix) { for (const k of Object.keys(cache)) if (k.startsWith(prefix)) delete cache[k]; }
/** meteo di casa: quello scelto, altrimenti il più adatto (scarta meteo di circuiti, città lontane…) */
export function weatherEnt() {
  if (LAYOUT.weather && S[LAYOUT.weather]) return LAYOUT.weather;
  const casa = String(attr("zone.home", "friendly_name") || "").toLowerCase();
  let best = null, top = -99;
  for (const id of ents("weather")) {
    if (REG[id]?.platform === "astroweather") continue;   // AstroWeather non è un meteo: dà le condizioni per osservare il cielo (astro.js)
    const n = (id + " " + nmHA(id)).toLowerCase(); let p = 0;
    if (/^weather\.(home|forecast_home|casa)$/.test(id)) p += 3;
    if (casa && casa.split(/\s+/).some(w => w.length > 2 && n.includes(w))) p += 2;
    if (/home|casa|forecast/.test(n)) p += 1;
    if (/f1|formula|circuit|grand prix|\bgp\b|race|gara|airport|aeroporto|meteoalarm/.test(n)) p -= 6;
    if (!ok(id)) p -= 2;
    if (p > top) { top = p; best = id; }
  }
  return best;
}
/** temperatura di fuori da mostrare: quella della stazione di casa se l'amministratore l'ha scelta (pagina Meteo → ⚙️, 0.7.66), altrimenti quella del meteo */
export const tempFuori = w => { try { const v = VISTE.tempStazione?.(); if (v != null) return v; } catch {} return attr(w, "temperature"); };
/** la temperatura viene dalla stazione? */
export const daStazione = () => { try { return VISTE.tempStazione?.() != null; } catch { return false; } };
export const forecast = (eid, type = "daily") => cached("fc:" + eid + type, 30 * 60000, async () => (await svcResp("weather", "get_forecasts", { type }, eid))?.[eid]?.forecast || []) || [];

/* ================= componenti ================= */
/* o.vuota: la scheda non ha niente da mostrare (la Home può nasconderla, 0.8.32) */
export const card = (title, body, o = {}) => `<section class="card ${o.cls || ""}"${o.vuota ? ' data-vuota="1"' : ""}>
  ${title ? `<div class="ch"><h2>${title}</h2>${o.link ? `<a data-act="go" data-id="${o.link[1]}">${o.link[0]} ›</a>` : o.right || ""}</div>` : ""}${body}</section>`;
export const stat = (k, v, u, s, cls = "") => `<div class="stat ${cls}"><div class="k">${k}</div><div class="v">${v}${u ? `<small>${u}</small>` : ""}</div>${s ? `<div class="s">${s}</div>` : ""}</div>`;
export const empty = txt => `<div class="empty">${txt}</div>`;
export const HVAC = () => ({ off: t("Spento", "Off"), heat: t("Caldo", "Heat"), cool: t("Freddo", "Cool"), auto: "Auto", heat_cool: "Auto", dry: t("Deumidifica", "Dry"), fan_only: t("Ventola", "Fan"), on: t("Acceso", "On") });
export const ACTION = () => ({ heating: t("sta scaldando", "heating"), cooling: t("sta raffreddando", "cooling"), idle: t("a riposo", "idle"), off: t("spento", "off"), drying: t("deumidifica", "drying"), fan: t("ventila", "fan"), preheating: t("preriscalda", "preheating") });
export const WX = () => ({ "clear-night": ["🌙", t("Sereno", "Clear")], cloudy: ["☁️", t("Nuvoloso", "Cloudy")], fog: ["🌫️", t("Nebbia", "Fog")], hail: ["🌨️", t("Grandine", "Hail")],
  lightning: ["🌩️", t("Temporale", "Storm")], "lightning-rainy": ["⛈️", t("Temporale", "Storm")], partlycloudy: ["⛅", t("Poco nuvoloso", "Partly cloudy")], pouring: ["🌧️", t("Rovesci", "Pouring")],
  rainy: ["🌦️", t("Pioggia", "Rain")], snowy: ["❄️", t("Neve", "Snow")], "snowy-rainy": ["🌨️", t("Nevischio", "Sleet")], sunny: ["☀️", t("Sereno", "Sunny")], windy: ["💨", t("Vento", "Windy")],
  "windy-variant": ["💨", t("Vento", "Windy")], exceptional: ["⚠️", t("Allerta", "Alert")] });

/* la tessera delle luci vera è in luce.js (VISTE.luce); questa resta se luce.js non si carica */
const lightIcon = id => { const s = id + nm(id); return /led|strip|striscia/i.test(s) ? "▮" : /spot|faretti/i.test(s) ? "✨" : /lamp|abat|piantana/i.test(s) ? "🛋" : /esterno|outdoor|giardino|garden|portico|porch/i.test(s) ? "🏮" : "💡"; };
export function lightTile(id, label) {
  const s = S[id]; if (!s) return "";
  if (VISTE.luce) return VISTE.luce(id, label);
  const on = s.state === "on", b = s.attributes.brightness, un = !ok(id);
  const dim = on && b != null, pct = b != null ? Math.round(b / 2.55) : null;
  const rgb = on && s.attributes.rgb_color ? `style="--lc:rgb(${s.attributes.rgb_color.join(",")})"` : "";
  return `<div class="tile ${on ? "on" : ""} ${un ? "dis" : ""}" data-act="toggle" data-id="${id}" role="button" ${rgb}>
    <div class="row" style="width:100%"><span class="ti">${lightIcon(id)}</span><span class="grow"></span>${dim ? `<span class="mono">${pct}%</span>` : ""}</div>
    <b>${esc(label || shortName(id))}</b><span>${un ? t("non raggiungibile", "unavailable") : on ? t("accesa", "on") : t("spenta", "off")}</span>
    ${dim ? `<input type="range" min="1" max="100" value="${pct}" data-chg="bright" data-id="${id}">` : ""}</div>`;
}
/** disegni registrati da altri moduli (climadisegni.js: VISTE.clima(id) = l'aspetto del clima, animato o con le tue immagini;
    crono.js: VISTE.climaProg(id) = la riga «📅» del programma, 0.8.10) */
export const VISTE = {};
/** sensore di potenza (W) di un clima: quello scelto in ✏️ (LAYOUT.climaPot[id].s), altrimenti il più adatto trovato da solo
    (stesso dispositivo, poi stessa stanza o nome simile: «Toshiba Salotto» ↔ «Condizionatore Salotto Power»), 0.8.11.2 */
const potenzeClima = memoGen(() => new Map());
export function potenzaClima(id) {
  const P = LAYOUT.climaPot?.[id]; if (P?.s === "none") return null; if (P?.s && S[P.s]) return P.s;
  /* la ricerca passa tutte le entità: la ricordo finché non cambiano le entità di casa (0.8.15: ora la chiedono più parti della scheda) */
  const M = potenzeClima(); if (M.has(id)) return M.get(id);
  const r = potenzaClimaAuto(id); M.set(id, r); return r;
}
function potenzaClimaAuto(id) {
  const parole = x => String(x || "").toLowerCase().split(/[^a-zà-ù0-9]+/).filter(w => w.length > 3 && !["power", "potenza", "consumo", "sensor", "condizionatore", "climatizzatore"].includes(w));
  const mie = new Set([...parole(nm(id)), ...parole(id.split(".")[1])]), dev = REG[id]?.device, ar = areaOf(id);
  let best = null, top = 0;
  for (const s of Object.keys(S)) {
    if (!s.startsWith("sensor.") || S[s].attributes.device_class !== "power") continue;
    let p = 0; const dv = REG[s]?.device;
    /* la presa di un altro clima non è la sua (0.8.15: due climi nella stessa stanza) */
    if (dv && dv !== dev && idsDispositivo(dv).some(x => x.startsWith("climate.") && x !== id)) continue;
    if (dev && dv === dev) p += 10;
    if (ar && areaOf(s) === ar) p += 4;
    const nomeS = nm(s) + " " + s;
    if (parole(nomeS).some(w => mie.has(w))) p += 3;
    if (/condizion|climatizz|clima|split|\bac\b|aircon/i.test(nomeS)) p += 3;
    if (p > top) { top = p; best = s; }
  }
  return top >= 6 ? best : null;
}
export function climateCard(id, label) {
  const c = S[id]; if (!c) return "";
  const a = c.attributes, m = c.state, H = HVAC(), A = ACTION(), pw = potenzaClima(id), W = pw && ok(pw) ? +S[pw].state : null;
  const active = LAYOUT.climaPot?.[id]?.w != null && LAYOUT.climaPot[id].w !== "" && W != null ? climaLavora(id) : m !== "off" && ok(id);
  const modes = (a.hvac_modes || []).filter(x => x !== "heat_cool" || !a.hvac_modes.includes("auto"));
  const step = a.target_temp_step || (unit(id) === "°F" ? 1 : 0.5);
  return `<div class="clim ${active ? (m === "cool" || m === "dry" ? "cool" : "heat") : ""}">
    <div class="row between"><div class="row clh1">${VISTE.clima ? VISTE.clima(id) : ""}<div class="clt1"><b style="font-size:15px">${esc(label || shortName(id))}</b><div class="small muted">${H[m] || m}${a.current_temperature != null ? t(" · in stanza ", " · room ") + fnum(a.current_temperature) + "°" : ""}${!VISTE.climaVivo && a.hvac_action ? " · " + (A[a.hvac_action] || a.hvac_action) : ""}${!VISTE.climaVivo && W != null && !isNaN(W) ? ` · ⚡ ${fnum(W, 0)} W` : ""}</div></div></div>
    ${modes.includes("off") ? `<button class="btn sm ${active ? "bad" : "warm"}" data-act="cpower" data-id="${id}">${active ? t("⏻ Spegni", "⏻ Off") : t("⏻ Accendi", "⏻ On")}</button>` : ""}</div>
    ${VISTE.climaVivo ? VISTE.climaVivo(id) : ""}
    ${a.temperature != null ? `<div class="row" style="justify-content:center;gap:18px;margin:12px 0">
      <button class="step" data-act="cstep" data-id="${id}" data-d="-1" aria-label="−">−</button><span class="tgt">${fnum(a.temperature, step >= 1 ? 0 : 1)}°</span>
      <button class="step" data-act="cstep" data-id="${id}" data-d="1" aria-label="+">+</button></div>` : ""}
    ${modes.length > 1 ? `<div class="seg">${modes.map(x => `<button class="${x === m ? "act" : ""}" data-act="cmode" data-id="${id}" data-v="${x}">${H[x] || x}</button>`).join("")}</div>` : ""}
    ${VISTE.climaProg ? VISTE.climaProg(id) : ""}
    ${VISTE.climaStoria ? VISTE.climaStoria(id) : ""}
  </div>`;
}
/** riga generica per interruttori, prese, tapparelle, ventole, serrature */
export function entityRow(id) {
  const d = domain(id), s = S[id]; if (!s) return "";
  const on = isOn(id), un = !ok(id);
  const ic = { switch: "🔌", fan: "🌀", cover: "🪟", lock: on ? "🔓" : "🔒", media_player: "📺", input_boolean: "🔘", scene: "🎬", script: "▶️", button: "⏺", vacuum: "🤖" }[d] || "•";
  const st = d === "cover" ? ({ open: t("aperta", "open"), closed: t("chiusa", "closed"), opening: t("si apre", "opening"), closing: t("si chiude", "closing") }[s.state] || s.state) + (attr(id, "current_position") != null ? ` · ${attr(id, "current_position")}%` : "")
    : d === "lock" ? (s.state === "locked" ? t("chiusa", "locked") : t("aperta", "unlocked"))
    : d === "media_player" ? (s.state === "playing" ? (attr(id, "media_title") || t("in riproduzione", "playing")) : s.state === "off" ? t("spento", "off") : s.state)
    : on ? t("acceso", "on") : t("spento", "off");
  const ctl = d === "cover" ? `<div class="row" style="gap:6px"><button class="btn sm" data-act="cover" data-v="open_cover" data-id="${id}">▲</button><button class="btn sm" data-act="cover" data-v="stop_cover" data-id="${id}">■</button><button class="btn sm" data-act="cover" data-v="close_cover" data-id="${id}">▼</button></div>`
    : ["scene", "script", "button"].includes(d) ? `<button class="btn sm" data-act="toggle" data-id="${id}">▶</button>`
    : `<button class="sw ${on ? "on" : ""}" data-act="toggle" data-id="${id}" aria-label="${esc(nm(id))}"><i></i></button>`;
  return `<div class="li ${un ? "dis" : ""}"><span class="ic">${ic}</span><div class="tx"><b>${esc(shortName(id))}</b><span>${un ? t("non raggiungibile", "unavailable") : esc(st)}</span></div>${un ? "" : ctl}</div>`;
}
/** doppio tocco di conferma (aprire un'auto, un cancello…): il primo tocco trasforma il pulsante in «⚠️ msg» per 3,5 s,
    il secondo restituisce true. Intanto il pulsante non viene ridisegnato (data-sure, vedi morph). */
export function sicuro(el, msg) {
  if (el.dataset.sure === "1") { clearTimeout(el._sureT); el._sureFine?.(); return true; }
  const html = el.innerHTML, cls = el.className;
  el.dataset.sure = "1"; el.innerHTML = `⚠️<span>${esc(msg)}</span>`; el.classList.add("warn");
  el._sureFine = () => { el._sureFine = null; el.dataset.sure = ""; el.innerHTML = html; el.className = cls; render(); };
  el._sureT = setTimeout(() => { if (el.isConnected) el._sureFine?.(); }, 3500);
  return false;
}
/** apre la finestra «dettagli» di Home Assistant per un'entità */
export function moreInfo(id) {
  if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio i dettagli di Home Assistant non si aprono", "In the sample home Home Assistant's details don't open"));
  const e = new Event("hass-more-info", { bubbles: true, composed: true }); e.detail = { entityId: id };
  try { (parent.document.querySelector("home-assistant") || parent.document.body).dispatchEvent(e); } catch { /* fuori da HA */ }
}

/* ================= azioni comuni ================= */
Object.assign(ACT, {
  go: el => go(el.dataset.id),
  toggle: el => {
    const id = el.dataset.id, d = domain(id);
    if (["light", "switch", "fan", "input_boolean", "media_player", "humidifier", "siren"].includes(d)) svc(d, "toggle", {}, { entity_id: id });
    else if (d === "cover") svc("cover", "toggle", {}, { entity_id: id });
    else if (d === "scene" || d === "script") svc(d, "turn_on", {}, { entity_id: id });
    else if (d === "button" || d === "input_button") svc(d, "press", {}, { entity_id: id });
    else if (d === "lock") svc("lock", S[id].state === "locked" ? "unlock" : "lock", {}, { entity_id: id });
    else moreInfo(id);
  },
  cover: el => svc("cover", el.dataset.v, {}, { entity_id: el.dataset.id }),
  cpower: el => { const id = el.dataset.id; svc("climate", S[id].state === "off" ? "turn_on" : "turn_off", {}, { entity_id: id }); },
  cmode: el => svc("climate", "set_hvac_mode", { hvac_mode: el.dataset.v }, { entity_id: el.dataset.id }),
  cstep: el => {
    const id = el.dataset.id, a = S[id].attributes, step = a.target_temp_step || 0.5;
    let v = Math.round((+a.temperature + step * +el.dataset.d) * 10) / 10;
    if (a.min_temp != null) v = Math.max(a.min_temp, v); if (a.max_temp != null) v = Math.min(a.max_temp, v);
    svc("climate", "set_temperature", { temperature: v }, { entity_id: id });
  },
  more: el => el.dataset.id ? moreInfo(el.dataset.id) : $("#more").classList.toggle("open"),
  lightsOff: el => { const L = el.dataset.area ? lightsOn(el.dataset.area) : lightsOn(); if (L.length) luciComando(L, false).then(() => toast(t("Luci spente: ", "Lights off: ") + L.length)); },
  sheetClose: () => closeSheet(),
  toastAz: () => { const f = toast._az; toast._az = null; clearTimeout(toast._t); $("#toast").className = "toast"; try { f?.(); } catch (e) { console.error(e); } },
});
CHG.bright = el => svc("light", "turn_on", { brightness_pct: +el.value }, { entity_id: el.dataset.id });

/* ================= pagine e navigazione ================= */
export const PAGES = {};
/** funzioni chiamate prima di ogni disegno (per esempio le pagine create dall'utente) */
export const HOOKS = [];
/** nomi delle stanze scelti nella plancia */
export function nomiStanze() { for (const a in AREAS) AREAS[a].name = LAYOUT.areaNames?.[a] || AREAS[a].nameHA || AREAS[a].name; }
HOOKS.push(nomiStanze);
/** registra una pagina: { title, short, icon, render, badge, order, show, richiede }
    richiede (facoltativo, per le pagine che compaiono solo con certi dispositivi): cosa serve, letto da «✨ Cosa puoi aggiungere» (aggiungi.js) */
export function page(id, def) { PAGES[id] = { order: 50, show: () => true, ...def }; if (conn) render(); }
/** scelte per la persona che sta usando la plancia (pagine e schede della Home), decise dall'amministratore */
export const utenteCfg = () => (UI.user?.id && LAYOUT.users?.[UI.user.id]) || {};
/** ordine delle pagine nel menu: quello scelto trascinando in ✏️ Modifica (LAYOUT.navOrder, vale per tutti),
    con le pagine nuove al loro posto naturale (dopo la pagina che le precede); senza scelte, quello di partenza */
export function ordineNav() {
  const K = Object.keys(PAGES).filter(k => !PAGES[k].hiddenNav).sort((a, b) => PAGES[a].order - PAGES[b].order);
  const o = (Array.isArray(LAYOUT.navOrder) ? LAYOUT.navOrder : []).filter((k, i, A) => K.includes(k) && A.indexOf(k) === i);
  if (!o.length) return K;
  K.forEach((k, i) => { if (o.includes(k)) return; const prima = K.slice(0, i).reverse().find(x => o.includes(x)); o.splice(prima ? o.indexOf(prima) + 1 : 0, 0, k); });
  return o;
}
/* ---------- pagine nel menu (0.8.6, #13) ----------
   Molte pagine si aprono all'amministratore anche vuote, per riempirle (show() vero con isAdmin()). Nel menu però compaiono solo
   quando hanno qualcosa da mostrare, come per tutti gli altri: le pagine vuote si aprono da «✨ Cosa puoi aggiungere» (Impostazioni e Home in ✏️).
   Home, Impostazioni e le pagine solo per amministratori restano come sono. */
const SEMPRE = ["home", "impostazioni"];
function comeUtente(f) {
  const u = UI.user; if (!u?.is_admin) { try { return !!f(); } catch { return false; } }
  UI.user = { ...u, is_admin: false };
  try { return !!f(); } catch { return false; } finally { UI.user = u; }
}
/** la pagina ha qualcosa da mostrare (vale per il menu) */
export const piena = k => !!PAGES[k] && (SEMPRE.includes(k) || PAGES[k].admin ? (() => { try { return !!PAGES[k].show(); } catch { return false; } })() : comeUtente(PAGES[k].show));
/** si può togliere dal menu con 🙈 (✏️ Modifica): tutte tranne Home e Impostazioni */
export const togliibile = k => !!PAGES[k] && !SEMPRE.includes(k) && !PAGES[k].bare;
export const visible = () => ordineNav().filter(k => piena(k) && LAYOUT.pages?.[k] !== false && utenteCfg().pages?.[k] !== false && (!PAGES[k].admin || isAdmin()));
/** pagine tolte dal menu con 🙈 (o in Impostazioni → Pagine) che oggi avrebbero qualcosa da mostrare: «Pagine nascoste · Mostra» in ✏️ Modifica */
export const nascosteMenu = () => ordineNav().filter(k => LAYOUT.pages?.[k] === false && togliibile(k) && piena(k));
/* le pagine «secondarie» arrivano dopo la Home: se si apre direttamente una di queste, la mostro appena c'è */
let pronte = false, attesa = null;
export function tuttePronte() { pronte = true; if (attesa) { const a = attesa; attesa = null; go(a); } else render(true); }
/** vero quando tutte le pagine sono caricate (e hanno registrato i loro filtri, per esempio le auto) */
export const pronto = () => pronte;
export function go(id) {
  HOOKS.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  if (id && !PAGES[id] && !pronte) { attesa = id; id = "home"; }
  if (!LAYOUT.configured && isAdmin() && PAGES.benvenuto && id !== "impostazioni") id = "benvenuto";
  if (!PAGES[id] || !PAGES[id].show() || (PAGES[id].admin && !isAdmin()) || (utenteCfg().pages?.[id] === false && id !== "impostazioni")) id = "home";
  if (UI.page !== id) UI.edit = false;
  UI.page = id; sSet("page", id);
  try { if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id); } catch {}
  $("#more").classList.remove("open");
  $("#main").innerHTML = ""; window.scrollTo(0, 0);
  render(true);
}
window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (id && id !== UI.page) go(id); });
export function openSheet(fn) { UI.sheet = fn; $("#sheet").classList.add("open"); $("#backdrop").classList.add("open"); $("#sheet").innerHTML = ""; render(true); }
export function closeSheet() { UI.sheet = null; $("#sheet").classList.remove("open"); $("#backdrop").classList.remove("open"); render(); }

/* aggiorna il DOM senza ricostruirlo (mantiene focus, slider trascinati, iframe con data-keep) */
let dragging = null;
/* sezioni che si aprono (<details>): da quando qualcuno la tocca comanda lui, e il ridisegno non la riapre né la richiude (0.8.54.4).
   Quelle con data-act sulla riga tengono da sole il loro stato e restano com'erano. */
document.addEventListener("click", e => { const s = e.target.closest?.("summary"), d = s?.parentElement; if (d?.tagName === "DETAILS" && !s.dataset.act) d._mano = d.className; }, true);
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
  if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== 1) return;
  if (a.hasAttribute("data-keep") && b.hasAttribute("data-keep")) return;
  if (a.getAttribute("data-sure") === "1") return;   // pulsante in attesa di conferma: non lo tocco finché non scade
  if (a.getAttribute("data-drag") === "1") return;   // luce che si sta regolando col dito (luce.js) o elenco che si sta trascinando (trascina.js)
  /* un menu a tendina riusato per un'altra entità (o con altre voci): lo sostituisco, altrimenti mostrerebbe le voci vecchie */
  if (a.tagName === "SELECT" && a !== document.activeElement && a.innerHTML !== b.innerHTML) { a.replaceWith(b); return; }
  if (a.tagName === "DETAILS" && a._mano === b.className) b.open = a.open;
  for (const at of [...a.attributes]) if (!b.hasAttribute(at.name) && at.name !== "data-nv") a.removeAttribute(at.name);   // data-nv: lo mette fluido.js (fuori schermo)
  for (const at of [...b.attributes]) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  if (a.tagName === "INPUT" && a.type === "range" && a !== dragging) a.value = b.getAttribute("value") ?? a.value;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName) && a.type !== "range") return;
  const ac = [...a.childNodes], bc = [...b.childNodes];
  bc.forEach((n, i) => { if (i < ac.length) morph(ac[i], n); else a.appendChild(n); });
  for (let i = bc.length; i < ac.length; i++) ac[i].remove();
}
export function patch(el, html) {
  if (el.getAttribute("data-drag") === "1") return;   // elenco che si sta trascinando (trascina.js)
  if (!el.firstChild) { el.innerHTML = html; return; }
  const tmp = document.createElement(el.tagName); tmp.innerHTML = html;
  const ac = [...el.childNodes], bc = [...tmp.childNodes];
  bc.forEach((n, i) => { if (i < ac.length) morph(ac[i], n); else el.appendChild(n); });
  for (let i = bc.length; i < ac.length; i++) ac[i].remove();
}
/* ---------- tema: automatico (come Home Assistant), chiaro o scuro; scelto per ogni dispositivo ---------- */
export const tema = () => sGet("theme") || "auto";
function haScuro() {
  try { const h = parent.document.querySelector("home-assistant")?.hass; if (h?.themes && typeof h.themes.darkMode === "boolean") return h.themes.darkMode; } catch {}
  return matchMedia("(prefers-color-scheme: dark)").matches;
}
/** modalità leggera: niente sfocature né sfondo animato. «auto» = accesa sui dispositivi Android (Fully Kiosk, app di HA, Chrome)
    e su quelli dove la misura di fluido.js ha visto la plancia andare a scatti */
export const grafica = () => sGet("lite") || "auto";
/** movimento ridotto (leggibilita.js, 0.7.62): «auto» segue il sistema (prefers-reduced-motion), «1» sempre, su questo dispositivo */
export const motoScelta = () => sGet("moto") === "1" ? "1" : "auto";
export const menoMoto = () => motoScelta() === "1" || (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } })();
export const leggera = () => grafica() === "1" || (grafica() === "auto" && (/Android/i.test(navigator.userAgent) || sGet("liteAuto") === "1"));
export function applyTheme() {
  applyKiosk();
  document.body.classList.toggle("lite", leggera());
  const m = tema(), scuro = m === "dark" || (m === "auto" && haScuro());
  document.body.classList.toggle("light", !scuro);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", scuro ? "#05070d" : "#eef2f8");
}
ACT.theme = () => { const o = ["auto", "light", "dark"], m = o[(o.indexOf(tema()) + 1) % 3]; sSet("theme", m); applyTheme(); render(true);
  toast({ auto: t("Tema automatico (come Home Assistant)", "Automatic theme (follows Home Assistant)"), light: t("Tema chiaro", "Light theme"), dark: t("Tema scuro", "Dark theme") }[m]); };
try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { applyTheme(); }); } catch {}

/* ---------- barra di navigazione: sempre visibile o a scomparsa (scelta per dispositivo) ---------- */
export const navMode = () => sGet("nav") || "fixed";
let navT = null;
export function navShow(ms = 3500) {
  if (navMode() !== "auto") return;
  document.body.classList.remove("navhide"); clearTimeout(navT);
  navT = setTimeout(() => { if (!document.querySelector(".rail:hover,.tabbar:hover,.more.open")) document.body.classList.add("navhide"); }, ms);
}
let navPrev = null;
export function applyNav() {
  const m = navMode(); if (m === navPrev) return; navPrev = m;
  document.body.classList.toggle("navauto", m === "auto");
  if (m === "auto") navShow(); else { document.body.classList.remove("navhide"); clearTimeout(navT); }
}
ACT.navMode = el => { sSet("nav", el.dataset.v); applyNav(); render(true); toast(el.dataset.v === "auto" ? t("Barra a scomparsa: avvicinati al bordo per farla comparire", "Auto-hide bar: move to the edge to show it") : t("Barra sempre visibile", "Bar always visible")); };
ACT.navPeek = () => navShow(5000);
/* ---------- barra in basso del telefono (0.8.1): posizione e dimensione, scelte per dispositivo ----------
   Posizione: «basso» attaccata al fondo, «normale», «alto» (com'era fino alla 0.8.0). Dimensione: «compatta», «normale», «grande» (com'era).
   Chi usava già la plancia su questo dispositivo prima della 0.8.1 (c'è l'ultima pagina aperta salvata) tiene com'era finché non cambia. */
const NB_POS = ["basso", "normale", "alto"], NB_DIM = ["compatta", "normale", "grande"];
const giaUsata = () => { try { return localStorage.getItem("nduja_page") != null; } catch { return false; } };
(() => { if (ESEMPIO) return; if (sGet("nbPos") == null && sGet("nbDim") == null) { const v = giaUsata(); sSet("nbPos", v ? "alto" : "normale"); sSet("nbDim", v ? "grande" : "normale"); } })();
export const barraPos = () => NB_POS.includes(sGet("nbPos")) ? sGet("nbPos") : "normale";
export const barraDim = () => NB_DIM.includes(sGet("nbDim")) ? sGet("nbDim") : "normale";
let nbPrev = "", nbOss = null;
/** classi della barra sul body e altezza vera della barra (--nb-h), che sposta con sé microfono, menu «Altro», mini lettore e fondo della pagina */
export function applyBarra() {
  const k = barraPos() + "|" + barraDim();
  if (k !== nbPrev) { nbPrev = k; NB_POS.forEach(p => document.body.classList.toggle("nbp-" + p, p === barraPos())); NB_DIM.forEach(d => document.body.classList.toggle("nbd-" + d, d === barraDim())); }
  const tb = $("#tabbar");
  if (tb && !nbOss && window.ResizeObserver) {
    nbOss = new ResizeObserver(() => { const h = tb.offsetHeight; if (h > 0) document.documentElement.style.setProperty("--nb-h", h + "px"); });
    nbOss.observe(tb);
  }
}
ACT.nbPos = el => { sSet("nbPos", el.dataset.v); applyBarra(); render(true); };
ACT.nbDim = el => { sSet("nbDim", el.dataset.v); applyBarra(); render(true); };
/* ↺ Ordine automatico delle pagine (✏️ Modifica): toglie l'ordine scelto, con «Annulla» */
ACT.navAuto = async () => {
  const prima = LAYOUT.navOrder, l = JSON.parse(JSON.stringify(LAYOUT)); delete l.navOrder;
  try { await saveLayout(l); } catch (e) { return toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
  toast("↺ " + t("Pagine nell'ordine automatico", "Pages in the default order"), false, [t("Annulla", "Undo"), () => { const m = JSON.parse(JSON.stringify(LAYOUT)); m.navOrder = prima; saveLayout(m).then(() => toast("↶ " + t("Come prima", "Back as it was"))).catch(() => {}); }]);
};

/* 🙈 toglie una pagina dal menu per tutta la casa (LAYOUT.pages[k] = false, come in Impostazioni → Pagine), con «Annulla»; 👁 la rimette */
function pagineMenu(k, mostra) {
  const prima = LAYOUT.pages?.[k], l = JSON.parse(JSON.stringify(LAYOUT));
  l.pages = { ...(l.pages || {}) }; if (mostra) delete l.pages[k]; else l.pages[k] = false;
  const torna = () => { const m = JSON.parse(JSON.stringify(LAYOUT)); m.pages = { ...(m.pages || {}) }; if (prima === undefined) delete m.pages[k]; else m.pages[k] = prima; saveLayout(m).then(() => toast("↶ " + t("Come prima", "Back as it was"))).catch(() => {}); };
  saveLayout(l).then(() => {
    if (!mostra && UI.page === k) go("home");
    toast(mostra ? "👁 " + PAGES[k].title + t(" è di nuovo nel menu", " is back in the menu")
      : "🙈 " + PAGES[k].title + t(" non è più nel menu: la ritrovi in fondo al menu in ✏️ Modifica", " is no longer in the menu: find it at the bottom of the menu in ✏️ Edit"), false, [t("Annulla", "Undo"), torna]);
  }).catch(e => toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true));
}
ACT.navHide = el => { if (isAdmin() && togliibile(el.dataset.id)) pagineMenu(el.dataset.id, false); };
ACT.navShow = el => { if (isAdmin()) pagineMenu(el.dataset.id, true); };
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("nvh1")) { e.preventDefault(); e.stopPropagation(); ACT.navHide(e.target); } }, true);

/* ---------- schermo intero e modalità chiosco (per ogni dispositivo) ----------
   ⛶ mette la plancia a tutto schermo (dove il browser lo permette, es. tablet, PC, Android);
   la modalità chiosco nasconde barra laterale e intestazione di Home Assistant e resta attiva ad ogni apertura
   (funziona anche su iPhone, dove il tutto schermo non esiste). */
export function chiosco() { return sGet("kiosk") === "1"; }
var KCSS = `ha-sidebar,.toolbar,app-header,app-toolbar,ha-top-app-bar-fixed>*[slot=navigationIcon]{display:none!important}
  ha-drawer{--mdc-drawer-width:0px!important}
  :host{--header-height:0px!important;--mdc-drawer-width:0px!important}
  .content,#content,hass-subpage{top:0!important;height:100%!important;padding-top:0!important}`;
function radici() { const R = []; try { let n = window.frameElement; while (n) { const r = n.getRootNode(); if (r && r !== document && r.host) { R.push(r); n = r.host; } else break; } } catch {} return R; }
export function applyKiosk() {
  for (const r of radici()) {
    let st = r.querySelector("style[data-nduja-kiosk]");
    if (chiosco() && !st) { st = document.createElement("style"); st.setAttribute("data-nduja-kiosk", ""); st.textContent = KCSS; r.appendChild(st); }
    if (!chiosco() && st) st.remove();
  }
}
const fsEl = () => { try { return parent.document.fullscreenElement || parent.document.webkitFullscreenElement; } catch { return document.fullscreenElement; } };
export const puoFullscreen = () => { try { const f = window.frameElement || document.documentElement; return !!(f.requestFullscreen || f.webkitRequestFullscreen); } catch { return false; } };
ACT.fullscreen = async () => {
  try {
    if (fsEl()) { const d = fsEl().ownerDocument; await (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const f = window.frameElement || document.documentElement;
    if (f.requestFullscreen || f.webkitRequestFullscreen) { await (f.requestFullscreen || f.webkitRequestFullscreen).call(f); return; }
  } catch (e) { console.warn("fullscreen", e); }
  ACT.kiosk();   /* niente tutto schermo (iPhone): uso la modalità chiosco */
};
ACT.kiosk = () => { sSet("kiosk", chiosco() ? "0" : "1"); applyKiosk(); toast(chiosco() ? "🖥️ " + t("Modalità chiosco attiva", "Kiosk mode on") : t("Modalità chiosco spenta", "Kiosk mode off")); render(true); };
document.addEventListener("fullscreenchange", () => render(true));
try { parent.document.addEventListener("fullscreenchange", () => render(true)); } catch {}
/** entra nella casa di esempio (da benvenuto, ⚙️ Impostazioni o dalla Home vuota): la plancia ripartirà con il finto Home Assistant */
export function entraEsempio() {
  try { sessionStorage.setItem("nduja_esempio", "1"); sessionStorage.setItem("nduja_esempio_da", UI.page || "home"); }
  catch { return toast(t("Questo browser non permette la casa di esempio", "This browser doesn't allow the sample home"), true); }
  try { history.replaceState(null, "", "#home"); } catch {}
  location.reload();
}
/** esce dalla casa di esempio: torna alla casa vera, sulla pagina da cui era entrato */
export function esciEsempio() {
  let da = "home";
  try { da = sessionStorage.getItem("nduja_esempio_da") || "home"; sessionStorage.removeItem("nduja_esempio"); sessionStorage.removeItem("nduja_esempio_da"); } catch {}
  try { history.replaceState(null, "", "#" + da); } catch {}
  location.reload();
}
ACT.esEntra = () => entraEsempio();
ACT.esEsci = () => esciEsempio();
/* ---------- ✏️ Modifica al sicuro (0.8.3, #5): dove sta il pulsante, scelto per ogni dispositivo ----------
   «cima» in alto nella pagina (com'era), «menu» in fondo al menu laterale o nel pannello «Altro» del telefono, «nascosto»
   (si entra da ⚙️ Impostazioni o tenendo premuto il titolo della pagina). Se non scegli: in cima, ma nel menu sui tablet in modalità
   chiosco (Fully Kiosk o la modalità chiosco della plancia) e per chi non è amministratore. «Chiedi conferma»: un secondo tocco per entrare. */
const ED_POS = ["cima", "menu", "nascosto"];
export const fullyKiosk = () => { try { return /FullyKiosk|Fully Kiosk/i.test(navigator.userAgent) || !!window.fully || !!parent.fully; } catch { return /FullyKiosk|Fully Kiosk/i.test(navigator.userAgent); } };
export const edPosAuto = () => chiosco() || fullyKiosk() || !isAdmin() ? "menu" : "cima";
export const edPos = () => ED_POS.includes(sGet("edPos")) ? sGet("edPos") : edPosAuto();
export const edConferma = () => sGet("edConf") === "1";
/** si può modificare questa pagina? (editTutti: anche chi non è amministratore, per esempio Colpo d'occhio) */
export const puoModificare = (P = PAGES[UI.page]) => !!P?.editable && (isAdmin() || !!P.editTutti);
/** entra o esce da ✏️ Modifica. el: il pulsante toccato (per la conferma col secondo tocco); senza el la conferma arriva nel messaggio in basso */
export function modifica(el) {
  if (!UI.edit && edConferma()) {
    if (el && !sicuro(el, t("Tocca ancora per modificare", "Tap again to edit"))) return;
    if (!el) return toast("✏️ " + t("Vuoi modificare questa pagina?", "Edit this page?"), false, [t("Modifica", "Edit"), () => { UI.edit = true; render(true); }]);
  }
  UI.edit = !UI.edit; render(true);
}
/* tenendo premuto il titolo della pagina si entra in ✏️ Modifica (sempre, ma serve soprattutto con il pulsante nascosto) */
let premiT = null;
document.addEventListener("pointerdown", e => {
  if (!e.target.closest?.("#pageTitle") || !puoModificare()) return;
  clearTimeout(premiT); premiT = setTimeout(() => { premiT = null; try { navigator.vibrate?.(15); } catch {} modifica(); }, 650);
});
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) document.addEventListener(ev, () => { clearTimeout(premiT); premiT = null; }, true);
document.addEventListener("contextmenu", e => { if (e.target.closest?.("#pageTitle") && puoModificare()) e.preventDefault(); });

let lastY = 0;
window.addEventListener("scroll", () => { if (navMode() !== "auto") return; const y = window.scrollY; if (y < lastY - 8 || y < 40) navShow(); else if (y > lastY + 8) { document.body.classList.add("navhide"); clearTimeout(navT); } lastY = y; }, { passive: true });
document.addEventListener("mousemove", e => { if (navMode() === "auto" && (e.clientX < 36 || e.clientY > innerHeight - 50)) navShow(); }, { passive: true });
document.addEventListener("touchstart", e => { const p = e.touches[0]; if (navMode() === "auto" && p && (p.clientX < 24 || p.clientY > innerHeight - 40)) navShow(5000); }, { passive: true });
applyTheme();

let pending = false;
export function render(now) {
  if (pending && !now) return; pending = true;
  requestAnimationFrame(() => {
    pending = false;
    if (!conn || !UI.page || UI.ss) return;   // salvaschermo acceso: sotto non si vede niente (salvaschermo.js)
    HOOKS.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    const P = PAGES[UI.page]; if (!P) return go("home");
    document.body.classList.toggle("editing", UI.edit); document.body.classList.toggle("nonav", !!P.noNav); applyTheme(); applyNav(); applyBarra();
    try {
      $("#pageTitle").textContent = P.title;
      document.title = P.title + " · 'Nduja";
      renderNav(); renderStrip();
      const t0 = performance.now();
      patch($("#main"), P.render());
      durataRender = durataRender * .6 + (performance.now() - t0) * .4;
      P.after?.();
      if (UI.sheet) patch($("#sheet"), `<div class="grab"></div>` + UI.sheet());
    } catch (e) { console.error(e); }
    FISSI.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  });
}
/* la versione installata sotto il logo (e in fondo al menu «Altro» del telefono): viene da UI.version, quindi cambia da sola a ogni aggiornamento.
   Toccandola: se c'è un aggiornamento di 'Nduja da installare apre Aggiornamenti, altrimenti le novità della versione installata su GitHub */
const versione = () => UI.version ? `<button class="ver1" data-act="verInfo" data-trfine title="${t("'Nduja Dashboard: versione installata. Tocca per le novità", "'Nduja Dashboard: installed version. Tap for what's new")}">v${esc(UI.version)}</button>` : "";
ACT.verInfo = () => {
  const agg = Object.keys(S).some(id => id.startsWith("update.") && S[id].state === "on" && /gionny781\/nduja-dashboard/.test(S[id].attributes?.release_url || ""));
  if (agg && visible().includes("aggiornamenti")) return go("aggiornamenti");
  apriFuori("https://github.com/gionny781/nduja-dashboard/releases/tag/v" + encodeURIComponent(UI.version));
};
function renderNav() {
  const v = visible(), mod = isAdmin() && UI.edit;
  /* in ✏️ Modifica (amministratori) le pagine si trascinano: barra laterale, barra in basso del telefono e menu «Altro» (trascina.js) */
  document.body.classList.toggle("navtr", mod);
  [["rail", "rail"], ["tabbar", "bar"], ["more", "altro"]].forEach(([id, c]) => { const n = $("#" + id); if (n) { n.dataset.tr = "nav"; n.dataset.trc = c; } });
  /* in ✏️ Modifica ogni pagina ha 🙈 per toglierla dal menu (0.8.6, #13); in fondo le pagine nascoste, con 👁 per rimetterle */
  const togli = k => mod && togliibile(k) ? `<span class="nvh1" role="button" tabindex="0" data-act="navHide" data-id="${k}" title="${esc(t("Togli dal menu", "Remove from the menu"))}" aria-label="${esc(t("Togli dal menu: ", "Remove from the menu: ") + PAGES[k].title)}">🙈</span>` : "";
  const nav = k => `<button class="nav ${k === UI.page ? "act" : ""}" data-act="go" data-id="${k}" data-tri="${k}"><span class="i">${PAGES[k].icon}</span>${PAGES[k].short || PAGES[k].title}${PAGES[k].badge?.() ? '<span class="dot"></span>' : ""}${togli(k)}</button>`;
  const NH = mod ? nascosteMenu() : [];
  const nascoste = NH.length ? `<div class="nvx0" data-trfine>🙈 ${t("Nascoste", "Hidden")}</div>` + NH.map(k => `<button class="nav nvx1" data-act="navShow" data-id="${k}" data-trfine title="${esc(t("Rimetti nel menu", "Put back in the menu"))}"><span class="i">${PAGES[k].icon}</span>${PAGES[k].short || PAGES[k].title}<span class="nvs1">👁 ${t("Mostra", "Show")}</span></button>`).join("") : "";
  const nuova = mod ? `<button class="nav nw1" data-act="edNewPage" data-trfine><span class="i">＋</span>${t("Pagina", "Page")}</button>`
    + (Array.isArray(LAYOUT.navOrder) ? `<button class="nav nw1" data-act="navAuto" title="${t("Torna all'ordine di partenza delle pagine", "Back to the default page order")}"><span class="i">↺</span>${t("Ordine automatico", "Default order")}</button>` : "") + nascoste : "";
  /* ✏️ Modifica nel menu (0.8.3): in fondo alla barra laterale e al pannello «Altro» del telefono */
  const ed = edPos() === "menu" && puoModificare() ? `<button class="nav edm1 ${UI.edit ? "act" : ""}" data-act="edToggle" data-trfine><span class="i">${UI.edit ? "✓" : "✏️"}</span>${UI.edit ? t("Fatto", "Done") : t("Modifica", "Edit")}</button>` : "";
  /* ✨ Aggiungi (0.8.14): in fondo al menu, solo per gli amministratori e solo se c'è qualcosa da aggiungere (aggiungi.js) */
  const nAg = isAdmin() && !UI.edit ? (() => { try { return VISTE.aggiungiN?.() || 0; } catch { return 0; } })() : 0;
  const agg = nAg ? `<button class="nav agm1 ${UI.page === "aggiungi" ? "act" : ""}" data-act="go" data-id="aggiungi" data-trfine title="${esc(t("Cosa puoi aggiungere a 'Nduja", "What you can add to 'Nduja"))}"><span class="i">✨</span>${t("Aggiungi", "Add")}<span class="agm1n">${nAg}</span></button>` : "";
  patch($("#rail"), `<div class="logo" title="'Nduja ${esc(UI.version)}">🌶️</div>` + versione() + v.map(nav).join("") + nuova + agg + ed);
  const main = v.slice(0, 4);
  patch($("#tabbar"), main.map(nav).join("") + (v.length > 4 || ed || agg ? `<button class="nav ${main.includes(UI.page) ? "" : "act"}" data-act="more" data-trfine><span class="i">☰</span>${t("Altro", "More")}</button>` : ""));
  patch($("#more"), v.slice(4).map(nav).join("") + nuova + agg + ed + versione());
  if (!$("#navh")) document.body.insertAdjacentHTML("beforeend", `<button id="navh" class="navh1" data-act="navPeek" aria-label="${t("Mostra il menu", "Show menu")}"></button>`);
}
/** elementi fissi fuori dalla pagina, che restano quando si cambia pagina (il mini lettore della musica):
    funzioni chiamate dopo ogni disegno */
export const FISSI = [];
/* pillole in alto: meteo, persone, luci accese, energia (se configurata) */
export const STRIP = [];
/** pillole che vanno prima delle altre (0.8.8, #1: allarme e telecamere): sul telefono si vedono solo le prime tre.
    Una pillola con la classe «pr1» (allarme scattato, potenza oltre la soglia) si vede sempre, anche sul telefono */
export const STRIP_PRIMA = [];
/** schede della Home aggiunte dalle altre pagine: { chiave: { title(), render(), show(), cfg? } } (compaiono solo se show() è vero; cfg() facoltativo mette ⚙️ sulla scheda in ✏️ Modifica) */
export const HOME_EXTRA = {};
/** blocchi pronti per 👁️ Colpo d'occhio (pages/colpo.js) che non sono già schede della Home:
    { chiave: { title(), icon, render(dim), show(), pagina } }. dim = "s" | "m" | "l" (la misura della tessera);
    pagina = la pagina che apre la pressione lunga (e che, se è spenta per quella persona, toglie il blocco). */
export const COLPO = {};

/* ---------- «✨ Cosa puoi aggiungere» (aggiungi.js) ----------
   Le pagine (e le schede di HOME_EXTRA) che compaiono solo con certi dispositivi dichiarano accanto a show() cosa serve:
   richiede: { cosa: "una frase su cosa fa", serve: "cosa serve", passi: ["passo", …], link: [[testo, indirizzo], …],
     scegli: [azione, testo] (c'è già un'entità: si sceglie subito), anteprima: [[icona, titolo, sotto, valore, %], …] (finto aspetto),
     manca: () => vero se manca davvero qualcosa (facoltativo: altrimenti conta show() come la vede chi non è amministratore) } */
/** altre cose che compaiono solo con certi dispositivi e non sono pagine né schede (per esempio il salvaschermo del fotovoltaico):
    { chiave: { title(), icon, tipo() (cosa è, per esempio «Salvaschermo»), ord (dove metterla nell'elenco), richiede (con manca) } } */
export const AGGIUNGI = {};
/** link «my» di Home Assistant: apre la pagina giusta nel Home Assistant di chi lo tocca */
export const myHA = (dove, q) => "https://my.home-assistant.io/redirect/" + dove + "/" + (q ? "?" + new URLSearchParams(q) : "");
/** aggiunge un'integrazione ufficiale di Home Assistant (dominio) */
export const linkIntegrazione = dominio => myHA("config_flow_start", { domain: dominio });
/** apre un'integrazione di terzi in HACS (fino a Home Assistant 2026.10; dalla 2026.11 si cerca nel Marketplace) */
export const linkHacs = (owner, repository) => myHA("hacs_repository", { owner, repository, category: "integration" });
/** riga «manca qualcosa» dentro una pagina già visibile: testo e pulsanti (scegli l'entità, apri i passi) */
export const manca = (testo, bottoni = "") => `<div class="ag1mc"><span class="ag1mci" aria-hidden="true">＋</span><span class="tx">${testo}</span>${bottoni ? `<span class="ag1mcb">${bottoni}</span>` : ""}</div>`;
/** pulsante che apre i passi per avere quello che serve a una pagina (richiede) */
export const comeFare = id => `<button class="btn sm" data-act="agPassi" data-id="${id}">📋 ${t("Come fare", "How to")}</button>`;
/* ================= link esterni (0.8.31.5, #46) =================
   La plancia sta nell'iframe del pannello di Home Assistant, che ha «sandbox» senza «allow-popups-to-escape-sandbox»: una scheda aperta
   da qui eredita il sandbox, e i browser rifiutano le pagine con la COOP (Google Maps, GitHub…: Firefox NS_ERROR_DOM_COOP_FAILED,
   Chrome ERR_BLOCKED_BY_RESPONSE). L'iframe ha la stessa origine di Home Assistant: apro il link dalla pagina di Home Assistant,
   con un <a> creato lì, così la scheda nuova nasce senza sandbox. Fuori dall'iframe (o se non si può) apro come sempre. */
const esterno = u => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) && x.origin !== location.origin ? x.href : null; } catch { return null; } };
function daSopra(url) {
  try {
    if (window.top === window) return false;
    const d = window.top.document, a = d.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.style.display = "none";
    d.body.appendChild(a); a.click(); a.remove(); return true;
  } catch { return false; }
}
/** apre un indirizzo in una scheda nuova (link esterni: dalla pagina di Home Assistant, vedi sopra) */
export function apriFuori(url) {
  const u = esterno(url);
  if (u && daSopra(u)) return;
  window.open(url, "_blank", "noopener");
}
/* tutti i link della plancia con target="_blank" verso altri siti passano da qui, anche quelli scritti nelle pagine */
document.addEventListener("click", e => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[target="_blank"][href]'); if (!a) return;
  const u = esterno(a.getAttribute("href")); if (!u || !daSopra(u)) return;
  e.preventDefault();
});
/** pulsante-link verso Home Assistant o un repository, in una nuova scheda */
export const linkBtn = (testo, url, cls = "") => `<a class="btn sm ${cls}" href="${esc(url)}" target="_blank" rel="noopener">↗ ${testo}</a>`;
function renderStrip() {
  const w = weatherEnt(), home = ents("person").filter(p => S[p].state === "home").length, L = lightsOn().length;
  const pill = L => L.map(f => { try { return f() || ""; } catch { return ""; } }).join("");
  const extra = pill(STRIP_PRIMA) + pill(STRIP);
  /* editTutti: la pagina si modifica anche da chi non è amministratore (Colpo d'occhio: ognuno ha la sua vista) */
  const P = PAGES[UI.page], canEdit = puoModificare(P);
  if (P?.bare) { patch($("#strip"), ""); return; }   // benvenuto e configurazione: niente dati in alto
  /* ✏️ in cima solo se scelto (0.8.3); mentre modifichi «✓ Fatto» c'è sempre, per uscire */
  patch($("#strip"), `${canEdit && (UI.edit || edPos() === "cima") ? `<button class="pillv edt1 ${UI.edit ? "on" : ""}" data-act="edToggle">${UI.edit ? "✓ " + t("Fatto", "Done") : "✏️ " + t("Modifica", "Edit")}</button>` : ""}${extra}
    ${ents("person").length ? `<span class="pillv">🏠 ${home} ${t("in casa", "home")}</span>` : ""}
    ${L ? `<span class="pillv sun" data-act="go" data-id="luci">💡 ${L}</span>` : ""}
    ${w ? `<span class="pillv">${(WX()[S[w].state] || ["🌡️"])[0]} ${fnum(tempFuori(w))}°</span>` : ""}
    ${(() => { try { return VISTE.plancePill?.() || ""; } catch { return ""; } })()}
    <button class="pillv th1" data-act="theme" title="${t("Tema", "Theme")}">${{ auto: "◐", light: "☀︎", dark: "☾" }[tema()]}</button>
    <button class="pillv th1 ${fsEl() || chiosco() ? "on" : ""}" data-act="fullscreen" title="${t("Tutto schermo", "Full screen")}">${fsEl() ? "🗗" : "⛶"}</button>
    ${UI.page === "home" ? "" : `<span class="pillv"><span class="st ${conn?.connected ? "ok" : ""}"></span>${hhmm(Date.now())}</span>`}`);
}

/* ================= eventi ================= */
document.addEventListener("click", e => {
  if (e.target.id === "backdrop") return closeSheet();
  const el = e.target.closest("[data-act]");
  if (!el || ["INPUT", "SELECT", "TEXTAREA", "LABEL"].includes(e.target.tagName)) return;
  const f = ACT[el.dataset.act];
  if (f) { e.preventDefault(); try { f(el, e); } catch (err) { console.error(err); } }
});
document.addEventListener("change", e => { const el = e.target, f = CHG[el.dataset.chg]; if (f) f(el, e); });
document.addEventListener("pointerdown", e => { if (e.target.type === "range") dragging = e.target; });
document.addEventListener("pointerup", () => { dragging = null; });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

/* ================= connessione ================= */
async function getConn() {
  if (ESEMPIO) return (await import("./esempio.js")).connessioneEsempio();
  try { if (window.parent !== window && window.parent.hassConnection) { const r = await window.parent.hassConnection; if (r?.conn) return r.conn; } } catch { /* origine diversa */ }
  /* dentro l'app 'Nduja per iPhone/iPad: collegamento diretto, senza l'interfaccia di Home Assistant */
  if (window.NDUJA_APP) {
    /* nell'app non mi arrendo: dopo un cambio di rete (Wi‑Fi ↔ 5G) il primo tentativo può fallire */
    const { connetti } = await import("./appconn.js");
    for (let i = 0; ; i++) {
      try { const c = await connetti(); $("#connect").classList.remove("show"); return c; } catch (e) { console.error(e); }
      const box = $("#connect p");
      if (box) box.textContent = LANG === "it" ? "Mi collego a Home Assistant… (tentativo " + (i + 2) + ")" : "Connecting to Home Assistant… (attempt " + (i + 2) + ")";
      $("#connect").classList.add("show");
      await new Promise(r => setTimeout(r, Math.min(15000, 2000 * (i + 1))));
    }
  }
  return null;
}
/** chiamata REST a Home Assistant con il token della sessione (serve per salvare le automazioni) */
/** token della sessione di Home Assistant (per le chiamate REST e per caricare le foto) */
export async function tokenHA() {
  if (ESEMPIO) return "esempio";
  if (window.NDUJA_APP && !(window.parent !== window && window.parent.hassConnection)) return (await import("./appconn.js")).accessToken();
  const r = await window.parent.hassConnection, auth = r?.auth;
  if (!auth) throw new Error("no auth");
  if (auth.expired) await auth.refreshAccessToken();
  return auth.accessToken;
}
export async function api(method, path, body) {
  const token = await tokenHA();
  const res = await fetch(path, { method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(res.status + " " + (await res.text().catch(() => "")));
  const tx = await res.text(); try { return JSON.parse(tx); } catch { return tx; }
}
/** apre una pagina di Home Assistant (fuori dalla plancia) */
export function apriHA(path) {
  if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio le pagine di Home Assistant non si aprono", "In the sample home Home Assistant's pages don't open"));
  try { parent.history.pushState(null, "", path); parent.dispatchEvent(new CustomEvent("location-changed")); } catch { window.open(path, "_top"); } }
/** etichetta «'Nduja» sulle automazioni e sugli script creati dalla plancia: la crea se manca e la aggiunge
   senza togliere le altre. trova() restituisce l'entity_id appena Home Assistant lo crea. Se qualcosa non va, niente. */
export async function etichettaNduja(trova) {
  try {
    let id = null;
    for (let i = 0; i < 40 && !(id = trova()); i++) await new Promise(r => setTimeout(r, 500));   // Home Assistant ricarica le automazioni: aspetto l'entità
    if (!id) return;
    const norm = s => String(s || "").toLowerCase().replace(/[’`´]/g, "'").trim();
    let lab = ((await ws({ type: "config/label_registry/list" })) || []).find(l => norm(l.name) === "'nduja");
    if (!lab) lab = await ws({ type: "config/label_registry/create", name: "'Nduja", icon: "mdi:chili-hot" });
    const e = await ws({ type: "config/entity_registry/get", entity_id: id }), L = e?.labels || [];
    if (lab?.label_id && !L.includes(lab.label_id)) await ws({ type: "config/entity_registry/update", entity_id: id, labels: [...L, lab.label_id] });
  } catch (e) { /* in silenzio */ }
}
async function loadRegistry() {
  const q = type => ws({ type }).catch(() => null);
  const [er, dr, ar, fr] = await Promise.all([q("config/entity_registry/list_for_display"), q("config/device_registry/list"), q("config/area_registry/list"), q("config/floor_registry/list")]);
  for (const k in FLOORS) delete FLOORS[k]; for (const k in AREAS) delete AREAS[k]; for (const k in DEVICES) delete DEVICES[k]; for (const k in REG) delete REG[k];
  (fr || []).forEach(f => FLOORS[f.floor_id] = { name: f.name, level: f.level ?? 0, icon: f.icon });
  (ar || []).forEach(a => AREAS[a.area_id] = { name: LAYOUT.areaNames?.[a.area_id] || a.name, nameHA: a.name, floor: a.floor_id, icon: a.icon });
  /* entries: le voci delle integrazioni del dispositivo (0.8.13: il titolo della voce di Fuel Prices Italy, «Casa», «Lavoro»…) */
  (dr || []).forEach(d => DEVICES[d.id] = { name: d.name_by_user || d.name, area: d.area_id, model: d.model, maker: d.manufacturer, disabled: !!d.disabled_by, via: d.via_device_id || null, entries: d.config_entries || [],
    /* 🕸️ mappa della rete (0.8.29): MAC (per gli access point di UniFi) e indirizzo Zigbee (Zigbee2MQTT: «zigbee2mqtt_0x…») */
    mac: ((d.connections || []).find(c => c[0] === "mac") || [])[1]?.toLowerCase() || null,
    zb: (d.identifiers || []).map(i => (String(i[1] || "").match(/0x[0-9a-f]{16}/i) || [])[0]).find(Boolean)?.toLowerCase() || null });
  /* areaOwn: l'area scelta proprio per l'entità (non quella del dispositivo): serve a «Unisci con…» delle stanze (0.8.5) */
  /* tk: la chiave di traduzione dell'entità, che non cambia se l'utente la rinomina (0.8.13: riconosco i sensori di Fuel Prices Italy) */
  (er?.entities || []).forEach(e => REG[e.ei] = { area: e.ai || (e.di && DEVICES[e.di]?.area) || null, areaOwn: e.ai || null, device: e.di || null, hidden: !!e.hb, cat: e.ec ?? null, platform: e.pl, labels: e.lb || [], tk: e.tk || null });
  nuovaGen();
}
/** rilegge subito aree, dispositivi ed entità (dopo averli cambiati dalla plancia, per esempio unendo due stanze) */
export const ricaricaRegistro = () => loadRegistry().then(() => render());
/* ---------- stanza dal nome (0.8.5, #9 e #12) ----------
   Sensori senza stanza in Home Assistant (sensori modello, «muffa» calcolati…) ma con il nome della stanza dentro
   («sensor.t_h_taverna_pm25», «Muffa soggiorno»): la stanza la ricavo dal nome. Solo se il nome di UNA stanza compare intero
   (le parole più lunghe vincono: «Camera ospiti» prima di «Camera»); con due stanze diverse dello stesso peso, niente. */
const normNome = s => " " + String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " ";
export const nomeNorm = s => normNome(s).trim();
let SDN = null, SDNg = -1;
export function stanzaDalNome(id) {
  if (SDNg !== VERS.gen) { SDNg = VERS.gen; SDN = new Map(); }
  if (SDN.has(id)) return SDN.get(id);
  const tx = normNome(id.split(".")[1] + " " + nmHA(id));
  let best = null, lun = 0, pari = false;
  for (const a in AREAS) for (const n of new Set([AREAS[a].nameHA, AREAS[a].name, a])) {
    const k = normNome(n); if (k.trim().length < 3 || !tx.includes(k)) continue;
    if (k.length > lun) { best = a; lun = k.length; pari = false; } else if (k.length === lun && best !== a) pari = true;
  }
  const r = pari ? null : best; SDN.set(id, r); return r;
}
async function loadConfig() {
  try { const c = await ws({ type: "nduja_dashboard/config" }); UI.opt = c.options || {}; UI.version = c.version || "";
    /* rileggo le scelte anche a ogni ritorno sulla finestra: se non sono cambiate non rifaccio niente (con migliaia di entità costa, 0.7.65) */
    const L = c.layout || {};
    /* scelte vuote ma una plancia già configurata qui prima, o Home Assistant che sta ripartendo: riprovo tra poco
       invece di mostrare il benvenuto (0.8.8.1: un tablet a muro restava fermo lì fino a un ricaricamento) */
    if (!Object.keys(L).length && (loadConfig.tent || 0) < 6) { loadConfig.tent = (loadConfig.tent || 0) + 1; setTimeout(() => loadConfig().then(() => render()), 2500); }
    else if (Object.keys(L).length) loadConfig.tent = 0;
    if (JSON.stringify(L) === JSON.stringify(LAYOUT)) return;
    for (const k in LAYOUT) delete LAYOUT[k]; Object.assign(LAYOUT, L); nuovaGen();
    /* le scelte sono arrivate dopo: se ero finito sul benvenuto per scelte vuote, torno alla Home */
    if (LAYOUT.configured && UI.page === "benvenuto") setTimeout(() => go("home"), 0); } catch {}
}
/** salva le scelte del wizard in Home Assistant (solo amministratori) */
export async function saveLayout(layout) {
  /* scelte mai arrivate da Home Assistant: non sovrascrivo quelle salvate con un pezzo solo (0.8.8.1) */
  if (!Object.keys(LAYOUT).length && !("configured" in layout)) throw new Error(t("scelte della plancia non ancora caricate, riprova tra poco", "dashboard settings not loaded yet, try again shortly"));
  await ws({ type: "nduja_dashboard/save_layout", layout });
  mettiLayout(layout);
}
/** usa subito delle scelte già salvate in Home Assistant (per esempio una copia di sicurezza appena ripristinata, copie.js) */
export function mettiLayout(layout) { for (const k in LAYOUT) delete LAYOUT[k]; Object.assign(LAYOUT, layout); nuovaGen(); render(); }
/** pagina all'apertura della plancia, scelta per ogni dispositivo in ⚙️ Impostazioni (sGet "start"):
    "home", "colpo" (Colpo d'occhio, per il tablet a muro) oppure, se non scegli, l'ultima aperta (come sempre) */
export const paginaIniziale = () => ["home", "colpo"].includes(sGet("start")) ? sGet("start") : sGet("page") || "home";
/* abbonamento agli stati in formato compatto (come fa Home Assistant stesso) */
function toState(id, c) {
  const lc = c.lc ? new Date(c.lc * 1000).toISOString() : undefined;
  return { entity_id: id, state: c.s, attributes: c.a || {}, last_changed: lc, last_updated: c.lu ? new Date(c.lu * 1000).toISOString() : lc };
}
function onEntities(m) {
  if (m.a || m.r) nuovaGen(); else VERS.ver++;
  if (m.a) for (const id in m.a) S[id] = toState(id, m.a[id]);
  if (m.r) for (const id of m.r) delete S[id];
  if (m.c) for (const id in m.c) {
    const cur = S[id]; if (!cur) continue;
    const n = { ...cur, attributes: { ...cur.attributes } }, p = m.c[id]["+"], r = m.c[id]["-"];
    if (p) {
      if (p.s !== undefined) n.state = p.s;
      if (p.a) Object.assign(n.attributes, p.a);
      if (p.lc) n.last_updated = n.last_changed = new Date(p.lc * 1000).toISOString(); else if (p.lu) n.last_updated = new Date(p.lu * 1000).toISOString();
    }
    if (r?.a) for (const k of r.a) delete n.attributes[k];
    S[id] = n;
  }
  if (!UI.page) { go(location.hash.slice(1) || paginaIniziale()); window.ndujaPronta?.(); } else renderDaStati();   // dati arrivati: niente schermata d'errore (errore.js)
}
/* Gli stati cambiano anche più volte al secondo (sensori di potenza, lettori…): ridisegnare tutta la pagina
   a ogni cambio fa scattare i telefoni. Qui ridisegno al massimo ogni 400 ms e mai mentre il dito è sullo schermo;
   i tocchi dell'utente continuano a ridisegnare subito. */
let ultimoRender = 0, attesaRender = null, tocco = false, durataRender = 0;
function renderDaStati() {
  if (attesaRender) return;
  attesaRender = setTimeout(() => {
    attesaRender = null;
    if (tocco) return renderDaStati();
    ultimoRender = performance.now(); render();
  }, Math.max(0, Math.max(document.body.classList.contains("lite") ? 900 : 400, durataRender * 4) - (performance.now() - ultimoRender)));
  /* in modalità leggera ridisegno meno spesso; e se un ridisegno costa tanto (tablet lento, casa enorme) lascio almeno
     tre volte quel tempo libero tra un ridisegno e l'altro, così tocchi e animazioni restano fluidi */
}
document.addEventListener("pointerdown", () => { tocco = true; }, { passive: true });
for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { setTimeout(() => { tocco = false; }, 120); }, { passive: true });
async function start() {
  conn = await getConn();
  if (!conn) { if (window.ndujaErrore) window.ndujaErrore("fuori"); else $("#connect").classList.add("show"); return; }
  try { UI.user = await ws({ type: "auth/current_user" }); } catch {}
  await loadConfig();
  await loadRegistry();
  /* riconnessione (Home Assistant riavviato, rete tornata): rileggo anche le scelte, non solo i registri */
  conn.addEventListener("ready", () => loadConfig().then(loadRegistry).then(() => render()));
  conn.addEventListener("disconnected", () => render());
  /* registri cambiati (nuove aree, dispositivi spostati): li ricarico */
  for (const ev of ["area_registry_updated", "device_registry_updated", "entity_registry_updated", "floor_registry_updated"])
    conn.subscribeEvents(() => { clearTimeout(start._r); start._r = setTimeout(() => loadRegistry().then(() => render()), 1500); }, ev).catch(() => {});
  /* scelte cambiate da un altro dispositivo */
  conn.subscribeEvents(() => loadConfig().then(() => render()), "nduja_dashboard_layout_updated").catch(() => {});
  window.addEventListener("focus", () => loadConfig().then(() => render()));
  conn.subscribeMessage(onEntities, { type: "subscribe_entities" });
}
setInterval(() => render(), 15000);
export const ready = start();
