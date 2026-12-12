/* 🔌 Wallbox (0.8.11, #20): le colonnine di ricarica dell'auto.
   Si trovano da sole:
   - dall'integrazione (Wallbox, Easee, Zaptec, go-e, OCPP, openWB, evcc, myenergi zappi, Ohme, Pod Point, Tesla Wall Connector, KEBA, Alfen, Peblar, V2C, Wattpilot…);
   - dal produttore, dal modello o dal nome del dispositivo (Prisma, «wallbox», «charger», «colonnina»…: per le colonnine collegate con Modbus, MQTT o integrazioni meno note);
   - dalle prese smart col nome da ricarica (wallbox, charger, colonnina, ricarica) che hanno un misuratore.
   Ogni pezzo (stato, potenza, corrente, energia della sessione e totale, avvia/ferma, pausa, corrente impostabile, modalità solare/eco, cavo, auto collegata)
   si trova da solo e si sceglie a mano in ✏️ («✨ Automatico» torna alla scelta della plancia). Una colonnina senza dispositivo (sensori fatti a mano, Modbus)
   si aggiunge con «＋ Aggiungi una wallbox» e si compone pezzo per pezzo.
   Dove si vede: nella pagina Auto (o in una pagina sua se non ci sono auto), nella Home quando c'è un'auto collegata (scheda «Wallbox»), nella pagina Energia
   tra i consumi e nella scena «Adesso», tra i carichi suggeriti del distacco.
   Scelte della casa (LAYOUT.wallbox, solo amministratori):
     { _hide: [dispositivi], _add: [dispositivi o chiavi «wbm_…» delle wallbox fatte a mano],
       [chiave]: { nome, sensori: { ruolo: entity_id | "none" }, auto: dispositivo dell'auto | "none", minW, prezzo, home: "sempre" | "mai", noEnergia, nascondi: [entity_id] } } */
import { memoGen, memoVer, VERS, S, REG, DEVICES, ACT, CHG, LAYOUT, HOME_EXTRA, VISTE, t, LOC, esc, fnum, nm, nmHA, ok, val, attr, unit, W, card, empty, page,
  svc, toast, isAdmin, shortName, deviceClass, durata, openSheet, closeSheet, idsDispositivo, manca, myHA } from "./core.js";
import { cambia, scegli } from "./edit.js";
import { auto, datiAuto } from "./pages/auto.js";

/* ---------- riconoscimento ---------- */
/* integrazioni delle colonnine (dominio della piattaforma, ufficiali e di HACS) */
const PIATT = /^(wallbox|easee|zaptec|go_echarger|goecharger|goecharger_api2|goe|go_e|ocpp|openwb|openwb2mqtt|evcc|evcc_intg|myenergi|ohme|pod_point|podpoint|tesla_wall_connector|keba|alfen|alfen_wallbox|peblar|nrgkick|v2c|v2c_trydan|wattpilot|fronius_wattpilot|easywallbox|juicebox|enelx|hypervolt|smappee_ev|abb_terra_ac|charge_amps|chargeamps|evlink|witty|garo|prisma|prisma_solar)$/;
/* produttori e modelli di colonnine (il dispositivo, anche se l'integrazione è Modbus, MQTT o un'altra) */
const MARCHE = /wall\s?box|ev\s?charg|\bevse\b|charg(e|ing)\s?(point|station)|chargepoint|colonnin|punto di ricarica|stazione di ricarica|wattpilot|prisma|\bgo-?e\b|go-?echarger|easee|zaptec|zappi|\bohme\b|pod\s?point|\bkeba\b|alfen|juice\s?box|wall\s?connector|\bv2c\b|trydan|peblar|nrgkick|hypervolt|webasto|terra\s?ac|enel\s?x|openwb|\bevcc\b|charge\s?amps|evlink|mennekes|amtron|enector|\bgaro\b/i;
/* nomi da ricarica (dispositivi e prese smart) */
const NOME = /wall\s?box|colonnin|charger|ev.?charg|\bevse\b|ricarica|punto di ricarica/i;
/* cose che si chiamano «charger» ma non caricano un'auto */
const NON_WB = /mppt|smart\s?solar|solar\s?charg|blue\s?smart|battery\s?charg|caricabatt|inverter|\bups\b|phone|telefon|iphone|ipad|tablet|laptop|notebook|watch|orologio|\bbike\b|\bbici|e-?bike|scooter|monopattin|robot|vacuum|aspirapolv|mower|tosaerba|toothbrush|spazzolin|drill|trapano|avvitator|tool|attrezz|cuffie|headphone|airpods|controller|joystick|gamepad|drone/i;
const testo = id => (id + " " + nmHA(id)).toLowerCase();
const dom = (L, d) => L.filter(x => x.startsWith(d + "."));
const ePotenza = x => x.startsWith("sensor.") && (deviceClass(x) === "power" || /^(m|k)?w$/i.test(unit(x)));
const eEnergia = x => x.startsWith("sensor.") && (deviceClass(x) === "energy" || /^(m|k)?wh$/i.test(unit(x)));
const eCorrente = x => x.startsWith("sensor.") && (deviceClass(x) === "current" || /^m?a$/i.test(unit(x)));
const FASE = /phase_?[123]|fase_?[123]|(^|[_\s])l[123]($|[_\s])|_[123]$|nrg_[456]$/;
/** pezzi di una wallbox che si scelgono in ✏️: [ruolo, nome, filtro] */
const isD = (x, d) => x.startsWith(d + ".");
const RUOLI = () => [
  ["stato", t("Stato", "Status"), x => isD(x, "sensor") || isD(x, "binary_sensor") || isD(x, "select")],
  ["potenza", t("Potenza adesso", "Power now"), ePotenza],
  ["corrente", t("Corrente", "Current"), x => isD(x, "sensor")],
  ["sessione", t("Energia della ricarica (sessione)", "Charging energy (session)"), eEnergia],
  ["totale", t("Energia totale", "Total energy"), eEnergia],
  ["spina", t("Cavo collegato all'auto", "Cable plugged into the car"), x => isD(x, "binary_sensor")],
  ["carica", t("In carica (sì/no)", "Charging (yes/no)"), x => isD(x, "binary_sensor")],
  ["cmd", t("Avvia e ferma la ricarica", "Start and stop charging"), x => isD(x, "switch") || isD(x, "button") || isD(x, "input_boolean")],
  ["pausa", t("Pausa", "Pause"), x => isD(x, "switch") || isD(x, "button") || isD(x, "select") || isD(x, "input_boolean")],
  ["amp", t("Corrente di ricarica (impostabile)", "Charging current (settable)"), x => isD(x, "number") || isD(x, "select") || isD(x, "input_number")],
  ["modo", t("Modalità solare / eco", "Solar / eco mode"), x => isD(x, "select") || isD(x, "switch") || isD(x, "input_select") || isD(x, "input_boolean")],
];
const C = () => LAYOUT.wallbox || {};
const conf = k => C()[k] || {};
const aMano = k => String(k).startsWith("wbm_");
/** entità di una wallbox (quelle del dispositivo; per una wallbox fatta a mano nessuna: i pezzi si scelgono uno per uno) */
const entitaDi = k => aMano(k) ? [] : idsDispositivo(k).filter(id => !REG[id]?.hidden && S[id]);
/** il migliore di un elenco secondo un punteggio (solo sopra zero) */
function migliore(L, p) { let b = null, top = 0; for (const x of L) { const v = p(x); if (v > top) { top = v; b = x; } } return b; }

/** stato di una wallbox in parole della plancia, da qualsiasi integrazione:
    libera | collegata | pausa | carica | finita | errore | ? (non so) */
export function classifica(v) {
  const s = String(v ?? "").toLowerCase().replace(/[_\-:.,;()/]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s || s === "unknown" || s === "unavailable" || !isNaN(+s)) return "?";
  /* le lettere della norma IEC 61851 (openWB, evcc, OCPP): A libera, B collegata, C/D in carica, E/F errore */
  if (/^[a-f]$/.test(s)) return { a: "libera", b: "collegata", c: "carica", d: "carica", e: "errore", f: "errore" }[s];
  if (/error|fault|guast|errore|alarm|allarm|failure|problem|mid failed/.test(s)) return "errore";
  if (/not charging|non in carica|no charging/.test(s)) return "collegata";
  if (/disconnect|not connected|unplug|no car|no vehicle|no ev\b|nessun|scollegat|non collegat|^(idle|ready|available|free|standby|libera|libero|disponibile|vacant|off)$/.test(s)) return "libera";
  if (/^charging|in carica|in ricarica|\bcharging$|^charge$|^laden|diverting|boosting|discharging|charging (normal|solar|boost|reduced)/.test(s)) return "carica";
  if (/complet|finish|fully|charged|\bended?\b|done|terminat|finit|carica completa|\bfull\b/.test(s)) return "finita";
  if (/paus|suspend|stopped|halt|ferma|interrott|blocked/.test(s)) return "pausa";
  if (/connect|plug|wait|attesa|ready to charge|awaiting|prepar|pending|collegat|occupied|schedul|queue|reserved|prenotat|authori[sz]/.test(s)) return "collegata";
  return "?";
}

/** pezzi trovati da soli (senza le correzioni dell'utente) */
function calcola(k) {
  const E = entitaDi(k), sens = dom(E, "sensor"), bin = dom(E, "binary_sensor");
  const ctl = d => dom(E, d).filter(x => REG[x]?.cat !== 1);   // i comandi «diagnostici» no
  const pl = E.map(x => REG[x]?.platform).find(Boolean) || "";
  const presa = !PIATT.test(pl) && !MARCHE.test([DEVICES[k]?.maker, DEVICES[k]?.model].join(" "));
  const stato = migliore([...sens.filter(x => !unit(x) && deviceClass(x) !== "timestamp" && (deviceClass(x) === "enum" || isNaN(+S[x].state))), ...dom(E, "select").filter(x => /status|stato|state/.test(testo(x)))], x => {
    const n = testo(x); let p = 0;
    if (/charg(er|ing|e)?_?(state|status)|car_?(state|value|status)|plug_?status|status_?description|charge_?point_?status|connector_?status|vehicle_?status|ev_?status|stato_?(ricarica|wallbox|colonnin|auto)|operating_?mode|op_?mode/.test(n)) p += 4;
    else if (/status|stato|state|\bcar\b/.test(n)) p += 2;
    if (/lock|wifi|rssi|signal|firmware|update|cloud|network|\bip\b|error_?code|reason|motivo|phase|fase|schedul|version|serial|model|cable_?type|rfid|card|user|utente|last|ultim|time|ora\b|price|prezzo|tariff/.test(n)) p -= 5;
    if (/mode|modalit/.test(n) && !/op_?mode|operating_?mode/.test(n)) p -= 5;
    if (deviceClass(x) === "enum") p += 1;
    if (classifica(S[x].state) !== "?") p += 2;
    return p;
  });
  const potenza = migliore(sens.filter(ePotenza), x => { const n = testo(x); let p = 1;
    if (/charg|ricaric|session|\bcar\b|vehicle|\bev\b|nrg|power|potenza/.test(n)) p += 2;
    if (/charg|ricaric/.test(n)) p += 1;
    if (/grid|rete|\bpv\b|solar|solare|fotovolt|batter|home|house|casa|max|massim|limit|setpoint|surplus|available|disponibil|offered|dynamic|allowed|consentit|minimum|minim/.test(n) || FASE.test(n)) p -= 5;
    return p; });
  const ENERGIA = sens.filter(eEnergia);
  const sessione = migliore(ENERGIA, x => { const n = testo(x); let p = 0;
    if (/session|sessione|added|charged|this_?charge|current_?charge|ricarica|since|last_?charge|ultima|_wh$|energy_?wh$|caricat/.test(n)) p += 3;
    if (/total|lifetime|totale|\beto\b|_eto$|meter|contatore|cumulat|all_?time|day|daily|giorn|today|oggi|month|mese|year|anno|week|settiman/.test(n)) p -= 5;
    return p; });
  const totale = migliore(ENERGIA.filter(x => x !== sessione), x => { const n = testo(x); let p = 1;
    if (/total|lifetime|totale|\beto\b|_eto$|meter|contatore|cumulat|all_?time/.test(n)) p += 3;
    if (attr(x, "state_class") === "total_increasing") p += 1;
    if (/session|sessione|added|day|daily|today|oggi|month|mese|year|anno|week|giorn|settiman/.test(n)) p -= 5;
    return p; });
  const CORR = sens.filter(eCorrente).filter(x => !/max|limit|set|dynamic|offered|circuit|fuse|allowed|available|disponibil|\bmin|request|target|configur|richiest/.test(testo(x)));
  const corrente = CORR.find(x => !FASE.test(testo(x))) || CORR[0] || null;
  const fasi = CORR.filter(x => FASE.test(testo(x))).slice(0, 3);
  const spina = migliore(bin, x => { const n = testo(x); let p = 0;
    if (deviceClass(x) === "plug") p += 4;
    if (/plug|cable|cavo|car_?connected|vehicle_?connected|ev_?connected|connected|collegat/.test(n)) p += 2;
    if (/online|cloud|wifi|internet|lock|update|problem|error|charg/.test(n) || deviceClass(x) === "connectivity") p -= 5;
    return p; });
  const carica = migliore(bin.filter(x => x !== spina), x => { const n = testo(x); let p = 0;
    if (deviceClass(x) === "battery_charging") p += 4;
    if (/charging|in_?carica|ricaric|is_?charging/.test(n)) p += 2;
    if (/enabled|allowed|smart|schedul|lock|online|error|problem|cable|plug/.test(n)) p -= 5;
    return p; });
  const SW = ctl("switch"), BT = ctl("button"), SEL = ctl("select"), NUM = ctl("number");
  const NO_CMD = /smart|schedul|programm|idle|lock|cable|\bled\b|light|luce|eco|solar|solare|\bpv\b|_pv|fotovolt|surplus|pause|pausa|resume|riprend|boost|child|bambin|update|phase|fase|ocpp|rfid|auth|autori|green|\bsun\b|\bsole\b|display|sound|suono|buzzer/;
  const cmdSw = migliore(SW, x => { const n = testo(x); let p = 0;
    if (/charg|ricaric|enable|abilit|start|attiv|allow|consent|on_?off|alimentaz/.test(n)) p += 2;
    if (NOME.test(n)) p += 2;
    if (presa && REG[x]?.cat == null) p += 2;   // presa smart col nome da ricarica: è il suo interruttore
    if (NO_CMD.test(n)) p -= 6;
    return p; });
  const avviaB = BT.find(x => /start_?charg|charg(e|ing)_?start|avvia|_start$|^button\.start/.test(testo(x))) || null;
  const fermaB = BT.find(x => /stop_?charg|charg(e|ing)_?stop|ferma|_stop$|^button\.stop/.test(testo(x))) || null;
  const pausaSw = SW.find(x => /pause|pausa/.test(testo(x))) || null;
  const pausaB = BT.find(x => /pause|pausa/.test(testo(x)) && !/resume|riprend/.test(testo(x))) || null;
  const pausaSel = migliore(SEL, x => { const n = testo(x), O = (attr(x, "options") || []).map(o => String(o).toLowerCase()); let p = 0;
    if (/force|forz|\bfrc\b|_frc|pause|pausa/.test(n)) p += 3;
    if (O.some(o => /dont|don.?t|stop|paus|off|blocc/.test(o))) p += 1; else p -= 5;
    return p; });
  const amp = migliore([...NUM, ...SEL], x => { const n = testo(x); let p = 0;
    if (x.startsWith("number.") && /^m?a$/i.test(unit(x))) p += 3;
    if (/current|corrente|\bamp\b|_amp$|ampere|max_?charg|charg(e|ing)_?current|limit|dynamic|\bamps\b/.test(n)) p += 2;
    if (/\bmin_|minim|phase|fase|fuse|circuit|price|prezzo|soc|energy|kwh|time|delay|ritardo|led|brightness|luminos/.test(n) || unit(x) === "%") p -= 5;
    if (x.startsWith("select.")) { const O = attr(x, "options") || []; if (!O.length || !O.every(o => /^\d+(\.\d+)?\s*a?$/i.test(String(o).trim()))) p -= 5; }
    return p; });
  const modo = migliore([...SEL, ...SW], x => { const n = testo(x); let p = 0;
    if (x.startsWith("select.")) {
      const O = (attr(x, "options") || []).map(o => String(o).toLowerCase());
      if (/mode|modalit|logic|\blmo\b|_lmo|charge_?mode|eco|solar|\bpv\b|surplus/.test(n)) p += 2;
      if (O.some(o => /eco|\bpv\b|minpv|solar|\bsun\b|sole|surplus|green|daylight/.test(o))) p += 3;
      if (/phase|fase|\bled\b|light|colou?r|lock|cable|\bfrc\b|_frc|force|forz|schedul|current|corrente|amp/.test(n)) p -= 5;
    } else {
      if (/eco|solar|solare|\bpv\b|_pv|fotovolt|surplus|green|\bsun\b|\bsole\b/.test(n)) p += 4;
      if (/\bled\b|light|luce/.test(n)) p -= 5;
    }
    return p; });
  return { E, pl, presa, stato, potenza, sessione, totale, corrente, fasi, spina, carica,
    cmd: cmdSw || avviaB || fermaB || null, avviaB, fermaB,
    pausa: pausaSw || pausaB || pausaSel || null, riprendiB: BT.find(x => /resume|riprend/.test(testo(x))) || null,
    amp, modo: modo !== amp ? modo : null };
}
let RIL = {}, rilG = -1;
/** pezzi trovati da soli, una volta per ogni cambio di entità o di scelte */
function rilevati(k) { if (rilG !== VERS.gen) { RIL = {}; rilG = VERS.gen; } return RIL[k] || (RIL[k] = calcola(k)); }
/** pezzi della wallbox: quelli trovati da soli, corretti da quelli scelti in ✏️ («none» = nessuno) */
function ruoli(k) {
  const r = { ...rilevati(k) }, sc = conf(k).sensori || {};
  for (const [q] of RUOLI()) if (sc[q] === "none") r[q] = null; else if (sc[q] && S[sc[q]]) r[q] = sc[q];
  if (sc.corrente) r.fasi = [];
  return r;
}
/** è una wallbox? (dispositivo) */
function eWallbox(d, cars) {
  const D = DEVICES[d]; if (!D || D.disabled || cars.has(d)) return false;
  const E = idsDispositivo(d); if (!E.length) return false;
  const pl = E.map(x => REG[x]?.platform).find(Boolean) || "", marca = [D.maker, D.model].filter(Boolean).join(" "), nome = D.name || "";
  if (/^(mobile_app|ios|companion|browser_mod|fully_kiosk|tibber)$/.test(pl) || E.some(x => /^(vacuum|lawn_mower|media_player|climate|light|camera)\./.test(x))) return false;
  const daIntegrazione = PIATT.test(pl), daMarca = MARCHE.test(marca) || (NOME.test(nome) && !NON_WB.test(nome + " " + marca));
  const daPresa = !daIntegrazione && !daMarca && E.some(x => x.startsWith("switch.") && !REG[x]?.hidden && NOME.test(testo(x)) && !NON_WB.test(testo(x) + " " + marca));
  if (!daIntegrazione && !daMarca && !daPresa) return false;
  if (!daIntegrazione && NON_WB.test(marca + " " + nome)) return false;
  const r = rilevati(d);
  if (daPresa) return !!(r.potenza && r.cmd);
  /* evcc e simili creano anche il dispositivo del «sito» (rete, sole, batteria): senza niente di una colonnina non lo prendo */
  return !!(r.stato || r.spina || r.carica || (r.potenza && (r.cmd || r.amp || r.sessione || r.modo)));
}
const nome = k => conf(k).nome || DEVICES[k]?.name || t("Wallbox", "Wallbox");
const modello = k => { const m = DEVICES[k]?.maker || "", o = DEVICES[k]?.model || ""; return m && o.toLowerCase().startsWith(m.toLowerCase()) ? o : [m, o].filter(Boolean).join(" "); };   // «Easee Easee Home» → «Easee Home»
/** le wallbox (dispositivi, o chiavi «wbm_…» di quelle fatte a mano), in ordine di nome */
export const wallbox = memoGen(() => {
  const H = C()._hide || [], cars = new Set(auto());
  const agg = (C()._add || []).filter(k => aMano(k) ? !!C()[k] : DEVICES[k] && !DEVICES[k].disabled);
  return [...new Set([...Object.keys(DEVICES).filter(d => eWallbox(d, cars)), ...agg])].filter(k => !H.includes(k)).sort((a, b) => nome(a).localeCompare(nome(b), LOC));
});

/* ---------- stato ---------- */
const STATI = () => ({
  libera: ["🅿️", t("Libera", "Available"), t("nessuna auto collegata", "no car plugged in")],
  collegata: ["🔌", t("Auto collegata", "Car plugged in"), t("non sta caricando", "not charging")],
  pausa: ["⏸️", t("In pausa", "Paused"), t("auto collegata", "car plugged in")],
  carica: ["⚡", t("In carica", "Charging"), ""],
  finita: ["✅", t("Ricarica finita", "Charge complete"), t("auto ancora collegata", "car still plugged in")],
  errore: ["⚠️", t("Errore", "Error"), t("controlla la colonnina", "check the charger")],
  spenta: ["⏻", t("Spenta", "Off"), t("interruttore spento", "switched off")],
  offline: ["📡", t("Non raggiungibile", "Unreachable"), t("Home Assistant non la sente", "Home Assistant can't reach it")],
  "?": ["🔌", t("Wallbox", "Wallbox"), ""],
});
/** sopra questa potenza (W) la considero in carica: si sceglie in ✏️ (100 W se non scegli) */
const minW = k => { const v = +conf(k).minW; return v > 0 && v < 5000 ? v : 100; };
const potW = r => r.potenza && ok(r.potenza) ? W(r.potenza) : null;
const kwh = id => { const v = id && ok(id) ? val(id) : null; if (v == null) return null; const u = unit(id).toLowerCase(); return u === "wh" ? v / 1000 : u === "mwh" ? v * 1000 : v; };
/** la pausa: { on (in pausa adesso), metti: [dominio, servizio, dati, entità], togli: […] } */
function pausaDi(r) {
  const p = r.pausa; if (!p || !S[p]) return null;
  if (/^(switch|input_boolean)\./.test(p)) { const inv = /resume|riprend/.test(testo(p)), d = p.split(".")[0], acceso = S[p].state === "on";
    return { on: inv ? !acceso : acceso, metti: [d, inv ? "turn_off" : "turn_on", {}, p], togli: [d, inv ? "turn_on" : "turn_off", {}, p] }; }
  if (p.startsWith("select.")) { const O = attr(p, "options") || [], ferma = O.find(o => /dont|don.?t|stop|paus|blocc/i.test(o)) || O.find(o => /^off$/i.test(o)), va = O.find(o => /neutral|default|auto|^on$|^charge$|ricarica|carica/i.test(o) && o !== ferma) || O.find(o => o !== ferma);
    return ferma ? { on: S[p].state === ferma, metti: ["select", "select_option", { option: ferma }, p], togli: va ? ["select", "select_option", { option: va }, p] : null } : null; }
  if (p.startsWith("button.")) return { on: null, metti: ["button", "press", {}, p], togli: r.riprendiB ? ["button", "press", {}, r.riprendiB] : null };
  return null;
}
/** stato adesso: { k, raw (testo dell'integrazione se non lo conosco), da (da quando, ISO), w (W) } */
function statoDi(k, r = ruoli(k)) {
  const w = potW(r), soglia = minW(k), pz = pausaDi(r);
  const tutte = [r.stato, r.potenza, r.spina, r.carica, r.cmd].filter(x => x && S[x]);
  if (tutte.length && tutte.every(x => !ok(x))) return { k: "offline", w };
  let kk = "?", raw = null, da = null;
  if (r.stato && ok(r.stato)) {
    const v = S[r.stato].state;
    kk = r.stato.startsWith("binary_sensor.") ? (v === "on" ? "carica" : "?") : classifica(v);
    if (kk === "?" && !r.stato.startsWith("binary_sensor.")) raw = String(v).replace(/_/g, " ");
    da = S[r.stato].last_changed;
  }
  /* niente stato chiaro: lo ricavo dagli altri pezzi */
  if (kk === "?" || kk === "libera" || kk === "collegata") {
    if (r.carica && ok(r.carica) && S[r.carica].state === "on") { kk = "carica"; da = S[r.carica].last_changed; }
    else if (w != null && w > soglia && kk !== "libera") { kk = "carica"; da = da || S[r.potenza].last_changed; }
  }
  if (kk === "?") {
    if (w != null && w > soglia) kk = "carica";
    else if (pz?.on) kk = "pausa";
    else if (r.spina && ok(r.spina)) { kk = S[r.spina].state === "on" ? "collegata" : "libera"; da = S[r.spina].last_changed; }
    else if (r.cmd && /^(switch|input_boolean)\./.test(r.cmd) && ok(r.cmd) && S[r.cmd].state === "off") kk = "spenta";
  }
  if (kk === "collegata" && pz?.on) kk = "pausa";
  return { k: kk, raw: kk === "?" ? raw : null, da, w };
}
/** è in pausa? Con i pulsanti (pausa e riprendi) non lo so dall'interruttore: un'auto collegata che non carica la considero ferma, da riprendere */
const fermaPausa = (pz, st) => pz.on ?? (st.k === "pausa" || (st.k === "collegata" && !!pz.togli));
const attaccata = st => ["collegata", "pausa", "carica", "finita"].includes(st.k);
let STv = -1, STm = {};
/** stato di una wallbox, una volta per ogni cambio di stato */
const stato = k => { if (STv !== VERS.ver) { STv = VERS.ver; STm = {}; } return STm[k] || (STm[k] = statoDi(k)); };
/** etichetta dello stato: [icona, nome, sotto] */
function etichetta(st) {
  const [ic, n, s] = STATI()[st.k] || STATI()["?"];
  return [ic, st.raw ? st.raw[0].toUpperCase() + st.raw.slice(1) : n, s];
}

/* ---------- l'auto collegata ---------- */
/** a quale auto è collegata ogni wallbox: { chiave: dispositivo dell'auto | null }. Prima le scelte in ✏️, poi le wallbox con un'auto collegata
    (prima quelle che caricano): l'auto a casa (o di posizione sconosciuta) col cavo attaccato o in carica, una per wallbox.
    Con una sola auto e una sola wallbox basta che la wallbox veda un'auto. */
const legami = memoVer(() => {
  const L = wallbox(), out = {}, prese = new Set(), cars = auto().map(d => ({ d, x: datiAuto(d) }));
  for (const k of L) { const a = conf(k).auto; if (a === "none") out[k] = null; else if (a && DEVICES[a]) { out[k] = a; prese.add(a); } }
  const ord = L.filter(k => !(k in out)).map(k => ({ k, st: stato(k) })).filter(o => attaccata(o.st)).sort((a, b) => (b.st.k === "carica") - (a.st.k === "carica"));
  for (const { k, st } of ord) {
    const libere = cars.filter(c => !prese.has(c.d) && c.x.casa !== false), ric = st.k === "carica";
    let c = libere.filter(c => c.x.spina === true || c.x.ric).sort((a, b) => (b.x.ric === ric) - (a.x.ric === ric))[0];
    if (!c && cars.length === 1 && L.length === 1 && libere.length) c = libere[0];
    out[k] = c ? c.d : null; if (c) prese.add(c.d);
  }
  return out;
});
const autoDi = k => legami()[k] || null;

/* ---------- prezzo ---------- */
/** €/kWh della ricarica: quello scelto in ✏️ della wallbox, altrimenti quello della pagina Energia (energia.js, VISTE.prezzoKwh) */
function prezzo(k) {
  const v = parseFloat(String(conf(k).prezzo ?? "").replace(",", "."));
  if (v >= 0 && !isNaN(v) && conf(k).prezzo !== "" && conf(k).prezzo != null) return v;
  try { const p = VISTE.prezzoKwh?.(); return p != null && !isNaN(p) ? +p : null; } catch { return null; }
}
const soldi = v => { try { const f = VISTE.euro?.(v); if (f) return f; } catch {} return fnum(v, 2) + " €"; };
const kW = w => w == null ? "—" : Math.abs(w) >= 1000 ? fnum(w / 1000, w >= 10000 ? 1 : 2) + "<small> kW</small>" : Math.round(w) + "<small> W</small>";
const kWhTx = v => v == null ? "—" : fnum(v, v < 10 ? 2 : v < 1000 ? 1 : 0) + "<small> kWh</small>";

/* ---------- disegno ---------- */
/* la colonnina a muro con il suo cavo: libera = cavo arrotolato sul supporto e posto auto vuoto; con l'auto = cavo fino alla presa dell'auto;
   in carica l'energia scorre nel cavo (tratteggio che si muove, fermo con «movimento ridotto»). Tutto disegnato qui, niente immagini. */
const CAVO_AUTO = "M52 98 C52 136 98 142 126 130 C144 122 150 110 155 101";
const CAVO_SU = "M52 98 C52 128 16 132 19 110 C22 92 72 98 81 80";
const AUTO = "M150 117 L150 105 Q151 97 160 95 L175 93 Q185 79 200 77 L213 77 Q223 79 230 93 Q236 96 236 105 L236 117 Q236 121 232 121 L229 121 A11 11 0 0 0 207 121 L181 121 A11 11 0 0 0 159 121 L154 121 Q150 121 150 117 Z";
/* il simbolo dentro la luce della colonnina: fulmine (in carica, collegata), pausa, spunta (finita), punto esclamativo (errore), puntino (libera, spenta) */
const SIMBOLO = { carica: `<path class="wb1z" d="M54.5 44 l-8 11 h5.2 l-2.2 9 8-12 h-5.3z"/>`, pausa: `<rect class="wb1z" x="47" y="46.5" width="3.6" height="13" rx="1.2"/><rect class="wb1z" x="53.4" y="46.5" width="3.6" height="13" rx="1.2"/>`,
  finita: `<path class="wb1zs" d="M46.5 53.5 l3.8 3.8 7.4-7.6"/>`, errore: `<path class="wb1z" d="M50.5 45 h3 l-.6 10 h-1.8z M52 58.2 a1.8 1.8 0 1 0 .01 0z"/>`,
  libera: `<circle class="wb1z" cx="52" cy="53" r="2.6"/>`, spenta: `<circle class="wb1z" cx="52" cy="53" r="2.6"/>`, offline: `<circle class="wb1z" cx="52" cy="53" r="2.6"/>` };
function disegno(st, b, colB, cls = "") {
  const k = st.k, conAuto = attaccata(st), ric = k === "carica";
  const bat = conAuto && b != null ? `<rect class="wb1bb" x="176" y="56" width="44" height="13" rx="4"/><rect x="178.5" y="58.5" width="${(39 * Math.max(3, Math.min(100, b)) / 100).toFixed(1)}" height="8" rx="2.5" style="fill:${colB}"/><rect class="wb1bb" x="220" y="60" width="3" height="5" rx="1"/>` : "";
  return `<svg class="wb1s k-${k} ${cls}" viewBox="0 0 240 150" aria-hidden="true" focusable="false">
    <line class="wb1fl" x1="6" y1="136" x2="234" y2="136"/>
    ${conAuto ? "" : `<rect class="wb1p" x="146" y="128" width="88" height="8" rx="2"/><text class="wb1pt" x="190" y="112" text-anchor="middle">P</text>`}
    ${conAuto ? `<path class="wb1c" d="${CAVO_AUTO}"/>${ric ? `<path class="wb1e" d="${CAVO_AUTO}"/>` : ""}` : `<path class="wb1c" d="${CAVO_SU}"/><rect class="wb1h" x="77" y="62" width="10" height="20" rx="3.5"/>`}
    <rect class="wb1b" x="24" y="20" width="56" height="82" rx="15"/>
    <rect class="wb1g" x="32" y="29" width="40" height="52" rx="10"/>
    <circle class="wb1l" cx="52" cy="53" r="12"/>
    ${SIMBOLO[k] || SIMBOLO.carica}
    <rect class="wb1n" x="45" y="94" width="14" height="7" rx="3"/>
    ${conAuto ? `<g class="wb1a"><path class="wb1ab" d="${AUTO}"/><path class="wb1aw" d="M179 93 Q187 82 200 81 L212 81 Q220 82 226 93 Z"/><circle class="wb1aw2" cx="170" cy="123" r="8.5"/><circle class="wb1aw2" cx="218" cy="123" r="8.5"/><circle class="wb1ah" cx="170" cy="123" r="3"/><circle class="wb1ah" cx="218" cy="123" r="3"/><circle class="wb1ap" cx="155" cy="101" r="2.6"/>${bat}</g>` : ""}
  </svg>`;
}

/* ---------- comandi ---------- */
const nomeBreve = (id, k) => shortName(id).replace(new RegExp("^" + nome(k).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*", "i"), "") || shortName(id);
/** nome di un'opzione della modalità, in parole della plancia */
function opzione(o) {
  const s = String(o).toLowerCase().replace(/[_\-]+/g, " ").trim();
  if (/^(off|stop|stopped|disabled|spenta)$/.test(s)) return "⏹️ " + t("Ferma", "Off");
  if (/^(now|fast|boost|immediate|max|full|default|standard|normal|basic|subito)$/.test(s)) return "⚡ " + t("Subito", "Now");
  if (/minpv|min ?\+ ?pv|min pv/.test(s)) return "🌤 " + t("Minimo + sole", "Min + solar");
  if (/^(pv|solar|full solar|solare|sun|sole|eco ?\+|eco plus|surplus|solar only|only pv)$/.test(s)) return "☀️ " + t("Solo sole", "Solar only");
  if (/^(eco|eco mode|eco smart|green)$/.test(s)) return "🌿 Eco";
  if (/daylight|next trip|trip|partenza/.test(s)) return "🕒 " + t("Per la partenza", "Next trip");
  if (/schedul|program|timer/.test(s)) return "📅 " + t("Programmata", "Scheduled");
  return String(o).replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
}
const modoSolare = m => m && ok(m) && (/^(switch|input_boolean)\./.test(m) ? S[m].state === "on" : /eco|pv|solar|sun|sole|surplus|green/i.test(S[m].state));
/** comandi «in più» del dispositivo (quelli non usati sopra); tutti=true per l'elenco in ✏️ */
function altri(r, k, tutti = false) {
  const usati = new Set([r.cmd, r.avviaB, r.fermaB, r.pausa, r.riprendiB, r.amp, r.modo].filter(Boolean)), via = new Set(tutti ? [] : conf(k).nascondi || []);
  return r.E.filter(x => /^(switch|button|select|number)\./.test(x) && REG[x]?.cat == null && !usati.has(x) && !via.has(x));
}
function comandiHtml(k, r, st) {
  const big = (act, id, ic, n, on, extra = "") => `<button class="car-c ${on ? "on" : ""}" data-act="${act}" data-id="${esc(id)}" ${extra}>${ic}<span>${n}</span></button>`;
  const B = [], ric = st.k === "carica";
  /* avvia / ferma */
  const c = r.cmd;
  if (c && S[c] && /^(switch|input_boolean)\./.test(c)) { const on = S[c].state === "on"; B.push(big("wbToggle", c, on ? "⏹️" : "⚡", on ? (ric ? t("Ferma ricarica", "Stop charging") : t("Disattiva", "Disable")) + `<small>${t("adesso attiva", "now enabled")}</small>` : t("Avvia ricarica", "Start charging") + `<small>${t("adesso disattivata", "now disabled")}</small>`, on)); }
  else if (c && S[c] && c.startsWith("button.")) {
    const avvia = /stop|ferma/.test(testo(c)) ? r.avviaB : c, ferma = /stop|ferma/.test(testo(c)) ? c : r.fermaB;
    if (ric && ferma) B.push(big("wbPress", ferma, "⏹️", t("Ferma ricarica", "Stop charging"), true));
    else if (!ric && avvia) B.push(big("wbPress", avvia, "⚡", t("Avvia ricarica", "Start charging"), false));
    else if (ferma) B.push(big("wbPress", ferma, "⏹️", t("Ferma ricarica", "Stop charging"), false));
  }
  /* pausa / riprendi: quando c'è un'auto (o non so) */
  const pz = pausaDi(r);
  if (pz && (attaccata(st) || st.k === "?")) {
    const inPausa = fermaPausa(pz, st);
    if (inPausa && pz.togli) B.push(big("wbPausa", k, "▶️", t("Riprendi", "Resume"), true, 'data-v="0"'));
    else if (!inPausa) B.push(big("wbPausa", k, "⏸️", t("Pausa", "Pause"), false, 'data-v="1"'));
  }
  /* modalità solare / eco come interruttore */
  const m = r.modo;
  if (m && S[m] && /^(switch|input_boolean)\./.test(m)) B.push(big("wbToggle", m, "☀️", esc(nomeBreve(m, k)) + `<small>${S[m].state === "on" ? t("accesa", "on") : t("spenta", "off")}</small>`, S[m].state === "on"));
  let h = B.length ? `<div class="car-cs wb1cs">${B.join("")}</div>` : "";
  /* corrente di ricarica */
  const a = r.amp;
  if (a && S[a] && ok(a)) {
    if (/^(number|input_number)\./.test(a)) h += `<label class="fld1 car-n wb1r"><span>🔧 ${t("Corrente di ricarica", "Charging current")} <b>${fnum(val(a), 0)} ${esc(unit(a) || "A")}</b></span>
      <input type="range" min="${attr(a, "min") ?? 6}" max="${attr(a, "max") ?? 32}" step="${attr(a, "step") ?? 1}" value="${val(a)}" data-chg="wbNum" data-id="${a}" aria-label="${t("Corrente di ricarica", "Charging current")}">
      <small class="wb1rl"><span>${fnum(attr(a, "min") ?? 6, 0)}</span><span>${t("più corrente = più veloce, ma più potenza dalla rete", "more current = faster, but more power from the grid")}</span><span>${fnum(attr(a, "max") ?? 32, 0)}</span></small></label>`;
    else h += `<label class="fld1 wb1r"><span>🔧 ${t("Corrente di ricarica", "Charging current")}</span><select data-chg="wbSel" data-id="${a}">${(attr(a, "options") || []).map(o => `<option value="${esc(o)}" ${S[a].state === o ? "selected" : ""}>${esc(o)}${/a$/i.test(o) ? "" : " A"}</option>`).join("")}</select></label>`;
  }
  /* modalità come scelta (select) */
  if (m && S[m] && /^(select|input_select)\./.test(m) && ok(m)) {
    const O = attr(m, "options") || [];
    h += `<div class="wb1m"><span class="small muted">☀️ ${t("Modalità", "Mode")}${modoSolare(m) ? ` · <b class="wb1sol">${t("usa il sole", "uses solar")}</b>` : ""}</span>
      <div class="seg" role="group" aria-label="${t("Modalità", "Mode")}">${O.map(o => `<button class="${S[m].state === o ? "act" : ""}" data-act="wbModo" data-id="${m}" data-v="${esc(o)}" aria-pressed="${S[m].state === o}">${esc(opzione(o))}</button>`).join("")}</div></div>`;
  }
  return h;
}

/* ---------- scheda della wallbox ---------- */
/** pezzi importanti che non ho trovato (solo per l'amministratore): si scelgono subito, «🚫 Nessuno» toglie la riga */
function mancanti(k, r) {
  if (!isAdmin()) return "";
  const no = conf(k).sensori || {}, M = [
    ["stato", t("stato", "status")], ["potenza", t("potenza", "power")], ["sessione", t("energia della ricarica", "charging energy")],
  ].filter(([q]) => !r[q] && no[q] !== "none" && !(q === "stato" && (r.spina || r.carica)));
  if (!M.length) return "";
  return manca(t("Non ho trovato: ", "Not found: ") + M.map(([, n]) => n).join(", ") + t(". Se la wallbox li ha, scegli il sensore; se non li ha, scegli «🚫 Nessuno» e questa riga sparisce.", ". If the charger has them, pick the sensor; if it doesn't, pick «🚫 None» and this line goes away."),
    M.map(([q, n]) => `<button class="btn sm" data-act="wbRuolo" data-id="${esc(k)}" data-k="${q}">🔎 ${n[0].toUpperCase() + n.slice(1)}</button>`).join(""));
}
/** l'auto collegata: batteria e autonomia (dalla pagina Auto) */
function rigaAuto(k, st) {
  const d = autoDi(k); if (!d) return attaccata(st) ? `<div class="wb1au none"><span class="wb1ai">🚗</span><div class="tx"><b>${t("Auto collegata", "Car plugged in")}</b><span>${!isAdmin() ? "" : auto().length ? t("non so quale: sceglila in ✏️", "I don't know which: pick it in ✏️") : t("collega la tua auto a Home Assistant per vedere la batteria", "connect your car to Home Assistant to see its battery")}</span></div></div>` : "";
  const a = datiAuto(d);
  return `<button class="wb1au" data-act="go" data-id="auto">${a.foto("wb1ai")}<div class="tx"><b>${esc(a.nome)}</b>
    <span>${a.b != null ? `🔋 <b>${Math.round(a.b)}%</b>` : ""}${a.range ? ` · ${a.range}` : ""}${a.lim != null ? ` · ${t("fino al", "up to")} ${Math.round(a.lim)}%` : ""}${a.fine ? ` · ${t("piena tra", "full in")} ${esc(a.fine)}` : ""}</span>
    ${a.b != null ? `<span class="bar1"><i style="width:${Math.max(2, a.b)}%;background:${a.col}"></i></span>` : ""}</div><span class="st">›</span></button>`;
}
function scheda(k) {
  const r = ruoli(k), st = stato(k), [ic, n, sotto] = etichetta(st), w = st.w, ses = st.k === "libera" && !kwh(r.sessione) ? null : kwh(r.sessione), tot = kwh(r.totale), p = prezzo(k);
  const a = autoDi(k) ? datiAuto(autoDi(k)) : null;
  const da = st.da && ["carica", "collegata", "pausa"].includes(st.k) ? (Date.now() - Date.parse(st.da)) / 1000 : null;
  const corr = r.corrente && ok(r.corrente) ? `${fnum(val(r.corrente), 1)}<small> A</small>` : r.fasi.length && r.fasi.some(ok) ? r.fasi.map(x => ok(x) ? fnum(val(x), 0) : "—").join(" · ") + "<small> A</small>" : null;
  const info = [
    ses != null && [t("Questa ricarica", "This charge"), kWhTx(ses)],
    ses != null && p != null && [t("Costo", "Cost"), soldi(ses * p) + `<small class="wb1pk">${t("a", "at")} ${fnum(p, 3)}/kWh</small>`],
    corr && [t("Corrente", "Current"), corr],
    tot != null && [t("Energia totale", "Total energy"), kWhTx(tot)],
  ].filter(Boolean);
  const sottoTx = st.k === "carica" ? (da != null && da > 60 ? t("da ", "for ") + durata(da) : t("energia verso l'auto", "energy to the car")) : da != null && da > 60 && st.k !== "?" ? sotto + " · " + t("da ", "for ") + durata(da) : sotto;
  return `<section class="card span3 wb1 k-${st.k}">
    <div class="ch"><h2>🔌 ${esc(nome(k))}</h2>${modello(k) && modello(k) !== nome(k) ? `<span class="muted small">${esc(modello(k))}</span>` : ""}<span class="grow"></span>
      ${isAdmin() ? `<button class="btn sm" data-act="wbEdit" data-id="${esc(k)}" aria-label="${t("Modifica la wallbox", "Edit the charger")}">✏️</button>` : ""}</div>
    <div class="wb1gr">
      <div class="wb1d">${disegno(st, a?.b ?? null, a?.col || "var(--green)")}</div>
      <div class="wb1x">
        <div class="wb1st"><span class="wb1dot" aria-hidden="true"></span><div><b>${ic} ${esc(n)}</b>${sottoTx ? `<small>${esc(sottoTx)}</small>` : ""}</div>
          ${w != null && (w > 0 || st.k === "carica") ? `<div class="wb1w" title="${t("Potenza adesso", "Power now")}">${kW(w)}</div>` : ""}</div>
        ${info.length ? `<div class="car-i wb1i">${info.map(([x, v]) => `<div><small>${x}</small><b>${v}</b></div>`).join("")}</div>` : ""}
        ${ses != null && p == null && isAdmin() ? `<p class="small muted wb1np">💶 ${t("Per il costo della ricarica imposta il prezzo dell'energia nella pagina Energia (⚙️) o in ✏️ di questa wallbox.", "For the charging cost set the energy price in the Energy page (⚙️) or in this charger's ✏️.")}</p>` : ""}
        ${rigaAuto(k, st)}
        ${mancanti(k, r)}
        ${comandiHtml(k, r, st)}
      </div>
    </div>
    ${(() => { const L = altri(r, k); if (!L.length) return "";
      return `<details class="car-x"><summary>${t("Altri comandi", "More controls")} <small>${L.length}</small></summary><div class="car-xg">
        ${L.filter(x => x.startsWith("button.")).map(x => `<button class="btn" data-act="wbPress" data-id="${x}">▶ ${esc(nomeBreve(x, k))}</button>`).join("")}
        ${L.filter(x => x.startsWith("switch.")).map(x => `<button class="btn ${S[x].state === "on" ? "pri" : ""}" data-act="wbToggle" data-id="${x}" aria-pressed="${S[x].state === "on"}">${S[x].state === "on" ? "●" : "○"} ${esc(nomeBreve(x, k))}</button>`).join("")}</div>
        ${L.filter(x => x.startsWith("select.")).map(x => `<label class="fld1"><span>${esc(nomeBreve(x, k))}</span><select data-chg="wbSel" data-id="${x}">${(attr(x, "options") || []).map(o => `<option value="${esc(o)}" ${S[x].state === o ? "selected" : ""}>${esc(String(o).replace(/_/g, " "))}</option>`).join("")}</select></label>`).join("")}
        ${L.filter(x => x.startsWith("number.") && ok(x)).map(x => `<label class="fld1 car-n"><span>${esc(nomeBreve(x, k))} <b>${fnum(val(x), 0)} ${esc(unit(x))}</b></span><input type="range" min="${attr(x, "min") ?? 0}" max="${attr(x, "max") ?? 100}" step="${attr(x, "step") ?? 1}" value="${val(x)}" data-chg="wbNum" data-id="${x}"></label>`).join("")}
      </details>`; })()}
  </section>`;
}

/* ---------- ✏️ ---------- */
const valoreBreve = id => { if (!ok(id)) return t("non raggiungibile", "unavailable"); const v = String(S[id].state); return (v.length > 16 ? v.slice(0, 16) + "…" : v) + (unit(id) ? " " + unit(id) : ""); };
function config(k) {
  const r = ruoli(k), c = conf(k), cars = auto(), pAuto = (() => { try { return VISTE.prezzoKwh?.(); } catch { return null; } })(), legata = autoDi(k);
  const autoAuto = c.auto ? null : legata;
  return `<div class="sh-head"><div><h3>✏️ ${esc(nome(k))}</h3><div class="small muted">${esc(modello(k) || (aMano(k) ? t("Wallbox fatta a mano", "Hand-made charger") : ""))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome", "Name")}</span><input id="wb1n" type="text" value="${esc(c.nome || "")}" placeholder="${esc(DEVICES[k]?.name || t("Wallbox", "Wallbox"))}"></label>
    <label class="fld1"><span>🚗 ${t("Auto che carica", "Car it charges")}</span><select id="wb1a">
      <option value="">✨ ${t("Automatica", "Automatic")}${autoAuto ? " · " + esc(datiAuto(autoAuto).nome) : ""}</option>
      ${cars.map(d => `<option value="${esc(d)}" ${c.auto === d ? "selected" : ""}>${esc(datiAuto(d).nome)}</option>`).join("")}
      <option value="none" ${c.auto === "none" ? "selected" : ""}>🚫 ${t("Nessuna", "None")}</option></select></label>
    <p class="small muted" style="margin:4px 0 0">${t("Automatica: quando la wallbox vede un'auto collegata, prendo l'auto a casa col cavo attaccato. Così vedi la batteria e l'autonomia mentre carica.", "Automatic: when the charger sees a plugged-in car, I take the car at home with the cable attached. This way you see its battery and range while it charges.")}</p>
    <details class="car-x" ${c.sensori || aMano(k) ? "open" : ""}><summary>${t("Sensori e comandi", "Sensors and controls")} <small>${Object.keys(c.sensori || {}).length ? t("corretti da te", "corrected by you") : t("trovati da soli", "found automatically")}</small></summary>
      <p class="small muted" style="margin:8px 0 6px">${t("Li trovo da soli tra quelli della wallbox. Se uno è sbagliato o manca, toccalo e scegli quello giusto (anche di un'altra integrazione, per esempio un sensore Modbus o MQTT).", "I find them by myself among the charger's entities. If one is wrong or missing, tap it and choose the right one (even from another integration, for example a Modbus or MQTT sensor).")}</p>
      <div class="stack">${RUOLI().map(([q, n]) => { const sc = c.sensori?.[q], id = r[q];
        return `<button class="li" data-act="wbRuolo" data-id="${esc(k)}" data-k="${q}"><div class="tx"><b>${esc(n)}</b><span>${sc === "none" ? "🚫 " + t("nessuno", "none") : id ? (sc ? "✋ " : "✨ ") + esc(nm(id)) : "✨ " + t("non trovato", "not found")}</span></div>
          <span class="st">${id && S[id] ? esc(valoreBreve(id)) : "›"}</span></button>`; }).join("")}</div></details>
    <div class="fl1">⚡ ${t("Ricarica", "Charging")}</div>
    <label class="fld1"><span>${t("In carica sopra (W)", "Charging above (W)")}</span><input id="wb1w" type="number" min="1" max="4999" value="${minW(k)}"></label>
    <p class="small muted" style="margin:4px 0 0">${t("Quando lo stato non lo dice, sopra questa potenza la considero in carica (alcune colonnine consumano qualche watt anche ferme).", "When the status doesn't say it, above this power I consider it charging (some chargers use a few watts even when idle).")}</p>
    <label class="fld1"><span>💶 ${t("Prezzo della ricarica (per kWh)", "Charging price (per kWh)")}</span><input id="wb1p" type="number" min="0" step="0.001" value="${esc(c.prezzo ?? "")}" placeholder="${pAuto != null ? fnum(pAuto, 3) : ""}"></label>
    <p class="small muted" style="margin:4px 0 0">${t("Vuoto = il prezzo della pagina Energia", "Empty = the Energy page price")}${pAuto != null ? ` (${fnum(pAuto, 3)})` : t(" (non impostato)", " (not set)")}. ${t("Mettilo se hai una tariffa diversa per l'auto.", "Set it if you have a different tariff for the car.")}</p>
    <div class="fl1">${t("Cosa mostrare", "What to show")}</div>
    <div class="small muted" style="margin-bottom:6px">🏠 ${t("Scheda «Wallbox» nella Home", "«Charger» card on Home")}</div>
    <div class="seg" role="radiogroup" style="flex-wrap:wrap">${[["", t("Con un'auto collegata", "With a car plugged in")], ["sempre", t("Sempre", "Always")], ["mai", t("Mai", "Never")]].map(([v, x]) => `<button class="${(c.home || "") === v ? "act" : ""}" data-act="wbHomeSet" data-id="${esc(k)}" data-v="${v}" role="radio" aria-checked="${(c.home || "") === v}">${x}</button>`).join("")}</div>
    <label class="row" style="gap:8px;margin-top:10px"><input id="wb1e" type="checkbox" ${c.noEnergia ? "" : "checked"}> ⚡ ${t("Mostrala tra i consumi della pagina Energia", "Show it among the Energy page consumers")}</label>
    ${(() => { const L = altri(r, k, true); if (!L.length) return "";
      return `<div class="fl1">${t("Altri comandi", "More controls")}</div><p class="small muted" style="margin:0 0 6px">${t("Togli il segno a quelli che non usi: spariscono da «Altri comandi».", "Untick the ones you don't use: they disappear from «More controls».")}</p>
        <div class="stack">${L.map(x => `<label class="row" style="gap:8px"><input type="checkbox" data-chg="wbAltri" data-id="${esc(k)}" data-e="${x}" ${(c.nascondi || []).includes(x) ? "" : "checked"}> ${esc(nomeBreve(x, k))}</label>`).join("")}</div>`; })()}
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn pri" data-act="wbSave" data-id="${esc(k)}">💾 ${t("Salva", "Save")}</button>
      <button class="btn bad" data-act="wbHide" data-id="${esc(k)}">${aMano(k) ? "🗑 " + t("Elimina questa wallbox", "Delete this charger") : "🙈 " + t("Non è una wallbox: nascondi", "Not a charger: hide")}</button></div>`;
}
const wbSet = (k, fn, msg) => cambia(l => { l.wallbox = JSON.parse(JSON.stringify(l.wallbox || {})); l.wallbox[k] = { ...(l.wallbox[k] || {}) }; fn(l.wallbox[k], l.wallbox); }, msg);
/** il primo pezzo di una wallbox fatta a mano: indovino il ruolo dall'entità scelta */
function ruoloDi(id) {
  if (ePotenza(id)) return "potenza";
  if (eEnergia(id)) return /session|sessione|added|ricarica|charge/i.test(testo(id)) ? "sessione" : "totale";
  if (eCorrente(id)) return "corrente";
  if (id.startsWith("binary_sensor.")) return deviceClass(id) === "plug" || /plug|cavo|cable|connect|collegat/i.test(testo(id)) ? "spina" : "carica";
  if (/^(switch|button|input_boolean)\./.test(id)) return "cmd";
  if (/^(number|input_number)\./.test(id)) return "amp";
  if (/^(select|input_select)\./.test(id)) return /mode|modalit|eco|solar/i.test(testo(id)) ? "modo" : "stato";
  return "stato";
}
const runSvc = s => s && svc(s[0], s[1], s[2], { entity_id: s[3] });

Object.assign(ACT, {
  wbToggle: el => { const id = el.dataset.id, d = id.split(".")[0]; svc(d, "toggle", {}, { entity_id: id }); },
  wbPress: el => svc("button", "press", {}, { entity_id: el.dataset.id }).then(() => toast("✓ " + shortName(el.dataset.id))),
  wbPausa: el => { const k = el.dataset.id, pz = pausaDi(ruoli(k)); if (!pz) return;
    runSvc(el.dataset.v === "1" ? pz.metti : pz.togli)?.then(() => toast(el.dataset.v === "1" ? "⏸️ " + t("Ricarica in pausa", "Charging paused") : "▶️ " + t("Ricarica ripresa", "Charging resumed"))); },
  wbModo: el => { const id = el.dataset.id; svc(id.split(".")[0], "select_option", { option: el.dataset.v }, { entity_id: id }); },
  wbEdit: el => { const k = el.dataset.id; openSheet(() => config(k)); },
  wbRuolo: el => { const k = el.dataset.id, q = el.dataset.k, R = RUOLI().find(x => x[0] === q), det = rilevati(k)[q], sc = conf(k).sensori?.[q];
    scegli({ titolo: "🔌 " + R[1], sotto: esc(nome(k)), filtro: R[2], attuale: sc || "", auto: det || "", nessuno: true,
      onPick: id => wbSet(k, c => { const s = { ...(c.sensori || {}) }; if (id) s[q] = id; else delete s[q]; c.sensori = s; if (!Object.keys(s).length) delete c.sensori; }).then(() => openSheet(() => config(k))) }); },
  wbSave: el => { const k = el.dataset.id, $ = id => document.getElementById(id);
    const n = $("wb1n")?.value.trim(), a = $("wb1a")?.value, w = Math.round(+$("wb1w")?.value), p = String($("wb1p")?.value ?? "").trim().replace(",", "."), e = $("wb1e");
    closeSheet(); wbSet(k, c => { c.nome = n || undefined; if (!n) delete c.nome;
      if (a) c.auto = a; else delete c.auto;
      if (w > 0 && w < 5000 && w !== 100) c.minW = w; else delete c.minW;
      if (p !== "" && !isNaN(+p) && +p >= 0) c.prezzo = +p; else delete c.prezzo;
      if (e) { if (e.checked) delete c.noEnergia; else c.noEnergia = true; } }, "💾 " + (n || nome(k))); },
  wbHide: el => { const k = el.dataset.id; closeSheet();
    cambia(l => { const w = JSON.parse(JSON.stringify(l.wallbox || {}));
      if (aMano(k)) { delete w[k]; w._add = (w._add || []).filter(x => x !== k); }
      else { w._hide = [...new Set([...(w._hide || []), k])]; w._add = (w._add || []).filter(x => x !== k); }
      l.wallbox = w; }, (aMano(k) ? "🗑 " : "🙈 ") + nome(k)); },
  wbShow: el => { const k = el.dataset.id; cambia(l => { l.wallbox = { ...(l.wallbox || {}), _hide: (l.wallbox?._hide || []).filter(x => x !== k) }; }, "👁 " + nome(k)); },
  wbAdd: () => scegli({ titolo: "＋ " + t("Aggiungi una wallbox", "Add a charger"),
    sotto: t("Scegli un'entità della colonnina (stato, potenza, interruttore…): aggiungo tutto il suo dispositivo. Se non ha un dispositivo (sensori Modbus o fatti a mano), creo una wallbox e scegli gli altri pezzi in ✏️.", "Choose one of the charger's entities (status, power, switch…): I add its whole device. If it has no device (Modbus or hand-made sensors), I create a charger and you choose the other parts in ✏️."),
    auto: false, filtro: x => /^(sensor|binary_sensor|switch|button|number|select|input_boolean|input_number|input_select)\./.test(x) && !REG[x]?.hidden && !(REG[x]?.device && wallbox().includes(REG[x].device)),
    onPick: x => { if (!x || x === "none") return; const d = REG[x]?.device;
      if (d && DEVICES[d]) return cambia(l => { const w = { ...(l.wallbox || {}) }; w._add = [...new Set([...(w._add || []), d])]; w._hide = (w._hide || []).filter(y => y !== d); l.wallbox = w; }, "＋ " + (DEVICES[d].name || t("Wallbox", "Charger")));
      const k = "wbm_" + Date.now().toString(36);
      cambia(l => { const w = { ...(l.wallbox || {}) }; w._add = [...(w._add || []), k]; w[k] = { nome: t("Wallbox", "Charger"), sensori: { [ruoloDi(x)]: x } }; l.wallbox = w; }, "＋ " + t("Wallbox", "Charger")).then(() => openSheet(() => config(k))); } }),
  wbHomeCfg: () => openSheet(cfgHome),
});
CHG.wbNum = el => svc(el.dataset.id.split(".")[0], "set_value", { value: +el.value }, { entity_id: el.dataset.id });
CHG.wbSel = el => svc(el.dataset.id.split(".")[0], "select_option", { option: el.value }, { entity_id: el.dataset.id });
CHG.wbAltri = el => { const k = el.dataset.id, x = el.dataset.e, via = !el.checked;
  wbSet(k, c => { const n = new Set(c.nascondi || []); via ? n.add(x) : n.delete(x); c.nascondi = [...n]; if (!c.nascondi.length) delete c.nascondi; }); };

/* ---------- pagina (Auto o la sua) ---------- */
const bottoneAgg = (stile = "flex:1") => `<button class="add1" data-act="wbAdd" style="${stile}"><span>＋</span>${t("Aggiungi una wallbox che non ho riconosciuto", "Add a charger I didn't recognise")}</button>`;
/** le schede delle wallbox; per l'amministratore «＋ Aggiungi» e le wallbox nascoste (nella pagina Auto senza wallbox il pulsante sta accanto a «＋ Aggiungi un'auto») */
function sezione(L, sempre = true) {
  const H = (C()._hide || []).filter(k => DEVICES[k]);
  return `${L.map(scheda).join("")}
    ${isAdmin() && (sempre || L.length || H.length) ? `<section class="card span3 wb1ad"><div class="row" style="gap:8px;flex-wrap:wrap">${bottoneAgg()}</div>
      ${H.length ? `<div class="fl1">🙈 ${t("Nascoste (non sono wallbox)", "Hidden (not chargers)")}</div><div class="row" style="gap:8px;flex-wrap:wrap">${H.map(k => `<button class="btn sm" data-act="wbShow" data-id="${esc(k)}">↩︎ ${esc(nome(k))}</button>`).join("")}</div>` : ""}</section>` : ""}`;
}
/** nella pagina Auto (auto.js), sotto le auto: le wallbox, o per l'amministratore il pulsante per aggiungerne una */
VISTE.wallboxAuto = () => auto().length ? sezione(wallbox(), false) : "";
VISTE.wallboxAggiungi = () => isAdmin() && !wallbox().length && !(C()._hide || []).some(k => DEVICES[k]) ? bottoneAgg() : "";
VISTE.wallboxCarica = () => wallbox().some(k => stato(k).k === "carica");
/* senza auto la pagina Auto non c'è: le wallbox hanno una pagina loro */
const paginaSua = () => auto().length === 0;
page("wallbox", { title: t("Wallbox", "Charger"), short: "Wallbox", icon: "🔌", order: 33.6,
  show: () => paginaSua() && (wallbox().length > 0 || (isAdmin() && (C()._hide || []).some(k => DEVICES[k]))),
  badge: () => wallbox().some(k => stato(k).k === "carica"),
  render: () => `<div class="g g3">${wallbox().length ? "" : card("🔌 " + t("Wallbox", "Charger"), empty(t("Nessuna wallbox collegata a Home Assistant.", "No charger connected to Home Assistant.")), { cls: "span3" })}${sezione(wallbox())}</div>`,
  richiede: {
    cosa: t("La colonnina di ricarica dell'auto: stato, potenza, energia e costo della ricarica, avvia, pausa, corrente e modalità solare, con una scheda nella Home quando l'auto è collegata.", "Your EV charger: status, power, energy and cost of the charge, start, pause, current and solar mode, with a Home card when the car is plugged in."),
    serve: t("L'integrazione della tua wallbox in Home Assistant (Wallbox, Easee, Zaptec, go-e, OCPP, openWB, evcc, zappi, Ohme…), oppure i suoi sensori via Modbus o MQTT.", "Your charger's integration in Home Assistant (Wallbox, Easee, Zaptec, go-e, OCPP, openWB, evcc, zappi, Ohme…), or its sensors via Modbus or MQTT."),
    passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca della colonnina (alcune sono nel Marketplace).", "Settings → Devices & services → ＋ Add integration: search for your charger's brand (some are in the Marketplace)."),
      t("La trovo da sola dall'integrazione, dalla marca o dal nome; se non la vedi, sceglila qui sotto e completa i pezzi in ✏️.", "I find it by myself from the integration, brand or name; if you don't see it, pick it below and complete the parts in ✏️.")],
    link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]], scegli: ["wbAdd", t("Ce l'ho già: scegli la wallbox", "I have one: pick the charger")],
    manca: () => wallbox().length === 0,
    anteprima: [["🔌", "Wallbox", t("in carica · 7,4 kW", "charging · 7.4 kW"), "64%", 64]] },
});

/* ---------- Home ---------- */
/** wallbox nella scheda della Home: «Con un'auto collegata» (se non scegli), «Sempre» o «Mai» (✏️ della wallbox, o ⚙️ sulla scheda) */
const inHome = () => wallbox().filter(k => { const h = conf(k).home; return h === "sempre" || (h !== "mai" && attaccata(stato(k))); });
const paginaWb = () => paginaSua() ? "wallbox" : "auto";
function homeCard() {
  const L = inHome(); if (!L.length) return "";
  return card("🔌 " + t("Wallbox", "Charger"), `<div class="stack">${L.map(k => {
    const r = ruoli(k), st = stato(k), [ic, n] = etichetta(st), ses = kwh(r.sessione), p = prezzo(k), d = autoDi(k), a = d ? datiAuto(d) : null, pz = pausaDi(r);
    const tx = [st.w != null && st.k === "carica" ? kW(st.w) : "", ses != null ? kWhTx(ses) : "", ses != null && p != null ? soldi(ses * p) : ""].filter(Boolean).join(" · ");
    const az = pz && attaccata(st) ? (fermaPausa(pz, st) ? (pz.togli ? `<button class="btn sm" data-act="wbPausa" data-id="${esc(k)}" data-v="0" aria-label="${t("Riprendi", "Resume")}">▶️</button>` : "") : `<button class="btn sm" data-act="wbPausa" data-id="${esc(k)}" data-v="1" aria-label="${t("Pausa", "Pause")}">⏸️</button>`) : "";
    return `<div class="wb1hc k-${st.k}"><button class="wb1hb" data-act="go" data-id="${paginaWb()}">${disegno(st, a?.b ?? null, a?.col || "var(--green)", "sm")}<div class="tx"><b>${esc(nome(k))}</b>
      <span><em>${ic} ${esc(n)}</em>${tx ? " · " + tx : ""}</span>
      ${a ? `<span>🚗 ${esc(a.nome)}${a.b != null ? ` · 🔋 ${Math.round(a.b)}%` : ""}${a.range ? ` · ${a.range}` : ""}</span>${a.b != null ? `<span class="bar1"><i style="width:${Math.max(2, a.b)}%;background:${a.col}"></i></span>` : ""}` : ""}</div></button>${az}</div>`; }).join("")}</div>`);
}
/* ⚙️ della scheda nella Home (✏️ Modifica): quando mostrarla, per ogni wallbox */
function cfgHome() {
  return `<div class="sh-head"><div><h3>⚙️ ${t("Scheda «Wallbox»", "«Charger» card")}</h3><div class="small muted">${t("Vale per tutta la casa.", "It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <p class="small muted" style="margin:0 0 10px">${t("Quando mostrare ogni wallbox nella Home. Di solito basta quando c'è un'auto collegata: così la scheda c'è mentre carichi e sparisce quando stacchi.", "When to show each charger on Home. Usually only when a car is plugged in is enough: the card is there while you charge and goes away when you unplug.")}</p>
    <div class="stack">${wallbox().map(k => { const h = conf(k).home || "";
      return `<div class="li"><div class="tx"><b>🔌 ${esc(nome(k))}</b><span>${esc(etichetta(stato(k))[1])}</span></div></div>
        <div class="seg" role="radiogroup" style="flex-wrap:wrap;margin:-2px 0 6px">${[["", t("Con un'auto collegata", "With a car plugged in")], ["sempre", t("Sempre", "Always")], ["mai", t("Mai", "Never")]].map(([v, x]) => `<button class="${h === v ? "act" : ""}" data-act="wbHomeSet" data-id="${esc(k)}" data-v="${v}" data-home="1" role="radio" aria-checked="${h === v}">${x}</button>`).join("")}</div>`; }).join("")}</div>`;
}
HOME_EXTRA.wallbox = { title: () => t("Wallbox", "Charger"), render: homeCard, show: () => inHome().length > 0, cfg: "wbHomeCfg" };
/* dopo una scelta nella ⚙️ della Home o in ✏️ della wallbox riapro la stessa finestra */
ACT.wbHomeSet = el => { const k = el.dataset.id, v = el.dataset.v, home = el.dataset.home === "1";
  wbSet(k, c => { if (v) c.home = v; else delete c.home; }).then(() => openSheet(home ? cfgHome : () => config(k))); };

/* ---------- per le altre pagine (Energia, distacco) ---------- */
/** sensori di potenza delle wallbox da mettere tra i consumi della pagina Energia: [{ id, k, nome }] */
VISTE.wallboxConsumi = () => wallbox().filter(k => !conf(k).noEnergia).map(k => ({ id: ruoli(k).potenza, k, nome: nome(k) })).filter(x => x.id && S[x.id]);
/** nome della wallbox di un sensore di potenza (per «Chi consuma adesso») */
VISTE.wallboxDi = id => { const x = VISTE.wallboxConsumi().find(c => c.id === id); return x ? x.nome : null; };
/** sensori di potenza delle auto già contati dalla loro wallbox (niente doppioni tra i consumi) */
VISTE.wallboxDoppi = () => new Set(wallbox().filter(k => !conf(k).noEnergia && ruoli(k).potenza && autoDi(k)).map(k => datiAuto(autoDi(k)).potenza).filter(Boolean));
/** l'auto davanti a casa nella scena dell'Energia quando l'auto non ha la sua integrazione (o non dice la potenza): la ricarica vista dalla wallbox */
VISTE.wallboxScena = () => {
  const L = wallbox().map(k => ({ k, st: stato(k) })).filter(o => attaccata(o.st)); if (!L.length) return null;
  const o = L.find(x => x.st.k === "carica") || L[0], d = autoDi(o.k), a = d ? datiAuto(d) : null;
  return { id: ruoli(o.k).potenza || ruoli(o.k).stato || null, nome: a ? a.nome : t("L'auto", "The car"), b: a ? a.b : null, ric: o.st.k === "carica", w: o.st.k === "carica" ? o.st.w : null, spina: true, casa: true, wb: o.k };
};
/** interruttori delle wallbox (per i carichi suggeriti del distacco) e il loro misuratore */
VISTE.wallboxPrese = () => wallbox().map(k => ruoli(k).cmd).filter(x => x && x.startsWith("switch."));
VISTE.wallboxMisura = id => { const k = wallbox().find(k => ruoli(k).cmd === id); return k ? ruoli(k).potenza : null; };
VISTE.wallboxNome = id => { const k = wallbox().find(k => ruoli(k).cmd === id); return k ? "🔌 " + nome(k) : null; };
/* ⚡ Casa 3D (0.8.29.3): la colonnina disegnata si collega a un pezzo della wallbox (stato, potenza o interruttore); da lì lo stato di 'Nduja */
const pezzo3d = k => { const r = ruoli(k); return r.stato || r.potenza || r.cmd || null; };
/** le wallbox da collegare nella Casa 3D: [{ id (l'entità che le rappresenta), k, nome }] */
VISTE.wallboxCasa3d = () => wallbox().map(k => ({ id: pezzo3d(k), k, nome: nome(k) })).filter(x => x.id && S[x.id]);
/** lo stato della wallbox di un'entità (uno qualsiasi dei suoi pezzi): { k: libera | collegata | pausa | carica | finita | errore | spenta | offline | ?, w } o null */
VISTE.wallboxClassifica = classifica;
VISTE.wallboxStato3d = id => { const k = id && wallbox().find(k => Object.values(ruoli(k)).includes(id)); if (!k) return null; const s = stato(k); return { k: s.k, w: s.w }; };
