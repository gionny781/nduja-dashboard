/* Caldaia: la caldaia disegnata per 'Nduja (la fiamma si accende e cresce con la modulazione, l'acqua scorre nei tubi di
   mandata e ritorno fino al termosifone, l'acqua calda esce dal rubinetto), riscaldamento (on/off, estate/inverno/auto,
   mandata impostata), acqua calda sanitaria (temperatura, setpoint, comfort/eco, boost), impianto (pressione con avviso,
   temperatura esterna), errori e manutenzione (anche annotata a mano, con promemoria negli Avvisi) e consumi del gas
   dalle statistiche di Home Assistant, con il costo se il prezzo è nella configurazione Energia.
   Tutto si trova da solo (Ariston, myVAILLANT, ViCare, Bosch/Buderus, Remeha/Baxi/De Dietrich, Immergas, ebusd,
   OpenTherm Gateway, Plugwise, Netatmo…); con ✏️ (solo admin) si scelgono dispositivi e sensori: LAYOUT.caldaia.
   I circuiti della caldaia (clima che non sono il termostato di una stanza) escono dalla pagina Clima finché questa pagina
   è accesa; i termostati veri restano dove sono. In Home la scheda «Caldaia» (HOME_EXTRA).
   0.8.30 (#25, #24): senza caldaia collegata ma con un termostato che scalda, la pagina c'è lo stesso «dal termostato»: la caldaia
   disegnata si accende quando il termostato chiede calore (hvac_action, o la temperatura sotto quella voluta), impianto a radiatori o a
   pavimento, ore di accensione dalla cronologia e il cronotermostato (crono.js) qui invece che nel Clima (✏️: Caldaia / Clima / tutti e due). */
import { S, REG, DEVICES, AREAS, ACT, CHG, UI, LAYOUT, HOME_EXTRA, DEFAULT_OFF, VISTE, t, IT, LOC, esc, fnum, nm, nmHA, ok, val, attr, unit, card, page, svc, ws, cached,
  toast, openSheet, closeSheet, render, isAdmin, deviceClass, domain, utenteCfg, sGet, sSet, myHA, VERS, idsDi, areaOf } from "../core.js";
import { cambia, scegli } from "../edit.js";
import { statistiche, barre } from "../grafici.js";
import { rigaProgramma } from "../crono.js";

/* ---------- integrazioni e nomi ---------- */
const PIATT = /^(ariston|aristonnet|ariston_net|aristonremotethermo|mypyllant|myvaillant|vaillant|multimatic|vaillant_vsmart|vicare|viessmann|bosch|bosch_thermostat|nefit|nefiteasy|easycontrol|buderus|remeha_home|remeha|bdr_thermea|baxi|dedietrich|de_dietrich|immergas|dominus|beretta|riello|ebusd|opentherm_gw|opentherm|otgw|ems_esp|emsesp|wolflink|intergas|atag|elco|ferroli|chaffoteaux|saunier_duval|plugwise|netatmo)$/;
/* pompe di calore: hanno l'acqua calda ma non sono una caldaia */
const POMPE = /^(daikin|daikin_onecta|daikin_altherma|aquarea|panasonic_aquarea|nibe|nibe_heatpump|myuplink|stiebel_eltron|ecodan|melcloud|luxtronik|ecoforest|idm|weheat|hitachi_yutaki)$/;
const NOME = /caldaia|boiler|chaudi[eè]re|kessel|ariston|vaillant|viessmann|vito(dens|pend|crossal)|ecotec|bosch|buderus|junkers|baxi|dietrich|immergas|beretta|riello|ferroli|\bsime\b|chaffoteaux|saunier|hermann|nefit|remeha|intergas|opentherm|\botgw\b|ebus|\bems\b|heater.?central|scaldabagno|scaldacqua|water.?heater/i;

const conf = () => LAYOUT.caldaia || {};
const testo = id => (id + " " + nmHA(id)).toLowerCase();
const piatt = id => REG[id]?.platform || "";
const pct = id => unit(id) === "%";
const isTempS = id => id.startsWith("sensor.") && (deviceClass(id) === "temperature" || /^°\s?[CF]$/.test(unit(id)));
const SI = ["on", "true", "1", "yes", "si", "sì", "acceso", "accesa", "active", "attivo", "attiva", "running", "heating", "burning"];
const acceso = id => !!id && ok(id) && SI.includes(String(S[id].state).toLowerCase());
const giorno = 864e5;

/* ---------- ruoli: cosa fa ogni entità ---------- */
const R_FIAMMA = /flame|fiamma|burner|bruciatore|brenner/i, R_NO_FIAMMA = /fault|error|errore|guasto|lockout|blocco|start|avvii|hour|\bore\b|count|modulat|modulaz|power|potenza|consum|gas|time|tempo/i;
const R_MOD = /modulat|modulaz|rel(ative)?_?mod|burner_?power|flame_?level|potenza_?(bruciatore|fiamma)|burner_?load|brennerleistung/i;
const R_MANDATA = /flow|mandata|supply|vorlauf|leaving|ch_?water|boiler_?water|boiler_?temp|heating_?water|kesseltemp|temperatura_?caldaia|water_?temp/i;
const R_RITORNO = /return|ritorno|r[uü]e?cklauf/i;
const R_SET = /set_?point|setpoint|target|impostat|desired|intended|control_?set|max_?ch|_set\b|_set_|soll|comfort_?temp|reduced_?temp/i;
const R_ACS = /dhw|\bacs\b|_acs|sanitar|hot_?water|warm_?wasser|warmwasser|domestic|tap_?water|water_?heater|bollitore|accumulo|\btank\b|cylinder|storage/i;
const R_PRESS = /pressure|pressione|druck|press\b|_press_/i, R_NO_PRESS = /gas|\bair\b|aria|barometr|atmos|vapor|abgas|flue|fumi/i;
const R_EST = /outside|outdoor|esterna|esterno|external|au(ss|ß)en|exterior/i;
const R_ERR = /error|errore|fault|fehler|guasto|anomal|lockout|blocco|diagnostic_?code|status_?code|err_?code|oem_?code/i;
const R_ALLARME = /fault|error|errore|guasto|low_?water|low_?pressure|bassa_?pressione|lockout|blocco|overtemp|over_?temp|sovratemp|gas_?fault|air_?pressure|diagnostic|anomal|wassermangel|st[oö]rung/i;
const R_MANUT = /service|manutenz|maintenance|wartung|revision/i;
const R_GAS = /\bgas\b|_gas|gas_|metano|methane/i;
const R_POMPA = /pump|pompa|circulat|circolat|umw[aä]lz/i;
const R_CH = /central_?heating|\bch\b|_ch_|_ch$|ch_?active|ch_?mode|ch_?enable|heating|riscaldamento|heizung/i;
const R_NO_FLAG = /present|enable|config|transfer|support|block|override|ovrd|\brw\b|readwrite|priority|control_?type|remote|request|cooling|raffresc|filling|reset/i;
const R_BOOST = /boost|one_?time|onetime|einmal|charge_?once|quick_?heat|rapid|turbo|ricarica_?rapida|push/i;
/* pompa di calore collegata alla caldaia (sistemi ibridi, 0.8.5.1) */
const R_PDC = /heat.?pump|heating.?pump|pompa.?di.?calore|w[aä]rme.?pumpe|pompe.?[aà].?chaleur|\bhp\b|_hp_|_hp$|^hp_|compressor|compressore|kompressor|verdichter/i;
const R_IBRIDO = /hybrid|ibrid|energy.?source|heat.?source|sorgente|generator|generatore|priorit/i;
const R_ELETT = /electric|elettric|\belec\b|_elec|elec_|strom/i;
const R_PASSATO = /last.?month|previous|scors|precedent|letzte|yesterday|ieri/i;
const isPdcPiatt = x => POMPE.test(piatt(x));
const R_MODO = /plant_?mode|operating_?mode|operation_?mode|\bmode\b|_mode|modalit|season|stagion|betriebsart|programma|program/i;

const isFiamma = x => (x.startsWith("binary_sensor.") || (x.startsWith("sensor.") && isNaN(+S[x]?.state))) && R_FIAMMA.test(testo(x)) && !R_NO_FIAMMA.test(testo(x));
const isMod = x => x.startsWith("sensor.") && pct(x) && R_MOD.test(testo(x)) && !R_SET.test(testo(x)) && !/max|min/i.test(testo(x));
const isMandata = x => isTempS(x) && R_MANDATA.test(testo(x)) && !R_SET.test(testo(x)) && !R_ACS.test(testo(x)) && !R_RITORNO.test(testo(x)) && !R_EST.test(testo(x)) && !/max|min|room|ambient|stanza|exhaust|flue|fumi|abgas/i.test(testo(x));
const isRitorno = x => isTempS(x) && R_RITORNO.test(testo(x)) && !R_SET.test(testo(x)) && !R_ACS.test(testo(x));
const isPress = x => x.startsWith("sensor.") && (deviceClass(x) === "pressure" || /^(bar|psi|kpa|mbar|mpa)$/i.test(unit(x))) && !/^hpa$/i.test(unit(x)) && !R_NO_PRESS.test(testo(x));
const isIbrido = x => { const o = (attr(x, "options") || []).join(" "); return (attr(x, "options") || []).length > 1 && (R_IBRIDO.test(testo(x)) || (/\bhp\b|heat.?pump|pompa/i.test(o) && /boiler|caldaia|gas|kessel/i.test(o))); };
const kwh = x => deviceClass(x) === "energy" && ["total", "total_increasing"].includes(attr(x, "state_class"));
const isAcsTemp = x => isTempS(x) && R_ACS.test(testo(x)) && !R_SET.test(testo(x)) && !/max|min|solar|solare|collector|collettore/i.test(testo(x));

/** pressione in bar, qualunque sia l'unità */
function bar(id) {
  const v = val(id); if (v == null) return null;
  const u = unit(id).toLowerCase();
  return u === "psi" ? v / 14.5038 : u === "kpa" ? v / 100 : u === "mbar" ? v / 1000 : u === "mpa" ? v * 10 : u === "pa" ? v / 1e5 : v;
}
/** termostato di una stanza (resta nella pagina Clima) o circuito della caldaia (va nella pagina Caldaia)? */
export function termostatoVero(id) {
  const a = S[id]?.attributes || {}, cur = parseFloat(a.current_temperature);
  if (/circuit|circuito|heizkreis|\bhk\d|\bch\b|_ch_|_ch$|flow|mandata|supply|vorlauf|boiler|caldaia|kessel|central.?heating/i.test(testo(id))) return false;
  if (a.max_temp != null && +a.max_temp > 35) return false;   // la temperatura voluta è quella dell'acqua, non della stanza
  return !isNaN(cur) && cur >= 3 && cur <= 38;
}

/* ---------- dispositivi di Home Assistant ---------- */
function perDispositivo() {
  const G = {};
  /* le entità senza dispositivo (YAML, template, MQTT senza dispositivo) fanno gruppo da sole */
  for (const id of Object.keys(S)) { const r = REG[id]; if (r?.hidden) continue; const k = r?.device || id; (G[k] = G[k] || []).push(id); }
  return G;
}
const nomeDev = k => DEVICES[k]?.name || (S[k] ? nmHA(k) : k);
const testoDev = (k, E) => (nomeDev(k) + " " + (DEVICES[k]?.model || "") + " " + (DEVICES[k]?.maker || "") + " " + E.map(testo).join(" ")).toLowerCase();
function punti(E) {
  const c = f => E.some(f) ? 1 : 0;
  return c(isFiamma) + c(isMod) + c(isMandata) + c(isRitorno) + c(isPress) + c(isAcsTemp) + 2 * c(x => x.startsWith("water_heater."));
}
function eCaldaia(k, E) {
  if (DEVICES[k]?.disabled) return false;
  const pl = E.map(piatt).find(Boolean) || "";
  if (POMPE.test(pl) || E.some(x => /^(vacuum|lawn_mower|media_player|camera|light|device_tracker)\./.test(x))) return false;
  if (E.some(x => x.startsWith("water_heater."))) return true;
  const p = punti(E);
  if ((PIATT.test(pl) || NOME.test(testoDev(k, E))) && p >= 1) return true;
  return p >= 3 && E.some(x => isFiamma(x) || isMod(x));   // OpenTherm fatto in casa (ESPHome, MQTT): fiamma o modulazione e altri due segni
}
let memo = { k: "", v: null };
function trovaTutto() {
  const c = conf(), key = VERS.gen + ":" + Object.keys(DEVICES).length + ":" + JSON.stringify([c.extra, c.tolti]);
  if (memo.k === key && memo.v) return memo.v;
  const G = perDispositivo(), tolti = new Set(c.tolti || []), D = [];
  const extra = new Set((c.extra || []).map(id => REG[id]?.device || id).filter(k => G[k]));
  for (const [k, E] of Object.entries(G)) if (!tolti.has(k) && (extra.has(k) || eCaldaia(k, E))) D.push(k);
  const nascosti = [...tolti].filter(k => G[k]);
  memo = { k: key, v: { D, G, E: D.flatMap(k => G[k]), nascosti } };
  return memo.v;
}
/** ricalcolo al massimo ogni 250 ms o se cambiano le scelte */
const ogni = f => { let t0 = 0, c0 = null, v; return () => { const n = performance.now(); if (n - t0 > 250 || LAYOUT.caldaia !== c0) { v = f(); t0 = n; c0 = LAYOUT.caldaia; } return v; }; };

/** i ruoli di tutte le entità della caldaia (anche quelle «diagnostiche»); le scelte di ✏️ vincono */
const ruoli = ogni(() => {
  const { E } = trovaTutto(), sc = conf().sens || {}, trova = f => E.find(f) || null;
  const sens = E.filter(x => x.startsWith("sensor.")), bin = E.filter(x => x.startsWith("binary_sensor."));
  const temps = sens.filter(isTempS);
  const clima = E.filter(x => x.startsWith("climate."));
  const R = {
    fiamma: trova(isFiamma),
    mod: trova(isMod),
    mandata: temps.find(isMandata) || null,
    ritorno: temps.find(isRitorno) || null,
    setMandata: E.find(x => /^(number|input_number)\./.test(x) && R_MANDATA.test(testo(x)) && !R_ACS.test(testo(x)) && !R_RITORNO.test(testo(x)) && !/min/i.test(testo(x)))
      || E.find(x => /^(number|input_number)\./.test(x) && R_CH.test(testo(x)) && /temp|set/i.test(testo(x)) && !R_ACS.test(testo(x)))
      || temps.find(x => R_SET.test(testo(x)) && R_MANDATA.test(testo(x)) && !R_ACS.test(testo(x)) && !/min/i.test(testo(x)))
      || temps.find(x => /control_?setpoint|intended_?boiler|ch_?setpoint|ch_?target/i.test(testo(x))) || null,
    press: sens.filter(isPress).sort((a, b) => (R_PRESS.test(testo(b)) ? 1 : 0) - (R_PRESS.test(testo(a)) ? 1 : 0))[0] || null,
    esterna: temps.find(x => R_EST.test(testo(x)) && !R_SET.test(testo(x))) || null,
    errore: sens.find(x => R_ERR.test(testo(x)) && !/count|numero|number_of|total|hours|\bore\b/i.test(testo(x))) || null,
    manut: sens.find(x => R_MANUT.test(testo(x)) && !R_ERR.test(testo(x))) || null,
    servizio: bin.find(x => R_MANUT.test(testo(x)) && !/present|support/i.test(testo(x))) || null,
    gas: sens.find(x => (deviceClass(x) === "gas" || (/^(m³|m3|ft³|ft3|ccf|l)$/i.test(unit(x)) && R_GAS.test(testo(x))) || (deviceClass(x) === "energy" && R_GAS.test(testo(x))))
      && ["total", "total_increasing"].includes(attr(x, "state_class"))) || null,
    pompa: bin.find(x => R_POMPA.test(testo(x)) && !R_PDC.test(testo(x)) && !R_NO_FLAG.test(testo(x)) && !R_ALLARME.test(testo(x))) || null,
    chOn: bin.find(x => R_CH.test(testo(x)) && !R_NO_FLAG.test(testo(x)) && !R_ALLARME.test(testo(x)) && !R_ACS.test(testo(x)) && !/2\b|_2$/.test(x)) || null,
    dhwOn: bin.find(x => R_ACS.test(testo(x)) && !R_NO_FLAG.test(testo(x)) && !R_ALLARME.test(testo(x)) && !R_BOOST.test(testo(x))) || null,
    circuito: clima.find(x => !termostatoVero(x)) || null,
    interruttore: E.find(x => /^(switch|input_boolean)\./.test(x) && R_CH.test(testo(x)) && !R_ACS.test(testo(x)) && !R_BOOST.test(testo(x)) && !/auto|cooling|raffresc/i.test(testo(x))) || null,
    modo: E.find(x => /^(select|input_select)\./.test(x) && R_MODO.test(testo(x)) && !R_ACS.test(testo(x)) && !isIbrido(x) && (attr(x, "options") || []).length > 1) || null,
    wh: E.find(x => x.startsWith("water_heater.")) || null,
    acsTemp: temps.find(isAcsTemp) || null,
    acsSet: E.find(x => /^(number|input_number)\./.test(x) && R_ACS.test(testo(x)) && !/min|max|reduced|ridott|eco/i.test(testo(x)))
      || temps.find(x => R_ACS.test(testo(x)) && R_SET.test(testo(x)) && !/min|max/i.test(testo(x))) || null,
    acsModo: E.find(x => /^(select|input_select)\./.test(x) && R_ACS.test(testo(x)) && (attr(x, "options") || []).length > 1) || null,
    boost: E.find(x => /^(switch|button|input_boolean|input_button)\./.test(x) && R_BOOST.test(testo(x))) || null,
    /* pompa di calore: in funzione, potenza elettrica, COP, chi scalda (ibrido), consumi di elettricità e di gas per riscaldamento e acqua calda */
    pdc: bin.find(x => R_PDC.test(testo(x)) && !R_NO_FLAG.test(testo(x)) && !R_ALLARME.test(testo(x)) && !/defrost|sbrina|abtau|quiet|silenz/i.test(testo(x))) || null,
    pdcClima: clima.find(x => isPdcPiatt(x)) || null,
    pdcW: sens.find(x => deviceClass(x) === "power" && /^(w|kw)$/i.test(unit(x)) && (R_PDC.test(testo(x)) || isPdcPiatt(x)) && !R_GAS.test(testo(x))) || null,
    cop: sens.find(x => /\bs?cop\b|_s?cop$|_s?cop_|coefficient.?of.?performance/i.test(testo(x)) && val(x) != null) || null,
    ibrido: E.find(x => /^(select|input_select)\./.test(x) && isIbrido(x)) || null,
    elCh: sens.find(x => kwh(x) && R_ELETT.test(testo(x)) && R_CH.test(testo(x)) && !R_ACS.test(testo(x)) && !R_PASSATO.test(testo(x))) || null,
    elAcs: sens.find(x => kwh(x) && R_ELETT.test(testo(x)) && R_ACS.test(testo(x)) && !R_PASSATO.test(testo(x))) || null,
    gasCh: sens.find(x => kwh(x) && R_GAS.test(testo(x)) && R_CH.test(testo(x)) && !R_ACS.test(testo(x)) && !R_PASSATO.test(testo(x))) || null,
    gasAcs: sens.find(x => kwh(x) && R_GAS.test(testo(x)) && R_ACS.test(testo(x)) && !R_PASSATO.test(testo(x))) || null,
  };
  for (const r of Object.keys(R)) { const s = sc[r]; if (s === "none") R[r] = null; else if (s && S[s]) R[r] = s; }
  /* consumi del mese scorso, se l'integrazione li dà già fatti (Ariston): servono solo da confronto */
  R.passato = { el: sens.filter(x => R_ELETT.test(testo(x)) && R_PASSATO.test(testo(x)) && deviceClass(x) === "energy"), gas: sens.filter(x => R_GAS.test(testo(x)) && R_PASSATO.test(testo(x)) && deviceClass(x) === "energy") };
  /* c'è una pompa di calore collegata? «none» su tutti i suoi ruoli (✏️) la toglie */
  R.ibrida = conf().pdcNo ? false : !!(conf().pdcSi || R.pdc || R.pdcClima || R.pdcW || R.ibrido);
  R.termostati = clima.filter(x => termostatoVero(x) && x !== R.circuito);
  /* allarmi: trovati da soli, meno quelli che l'utente ignora, più quelli che aggiunge (✏️ → Sensori e comandi) */
  const no = new Set(conf().noAllarmi || []);
  R.allarmiTrovati = bin.filter(x => (deviceClass(x) === "problem" || deviceClass(x) === "safety" || R_ALLARME.test(testo(x))) && !R_MANUT.test(testo(x)) && !R_NO_FLAG.test(testo(x)) && x !== R.fiamma);
  R.allarmi = [...new Set([...R.allarmiTrovati, ...(conf().allarmi || []).filter(x => S[x])])].filter(x => !no.has(x));
  return R;
});

/* ---------- stato di adesso ---------- */
const NESSUN_ERR = /^(0|0x0+|none|no|false|off|ok|normal|normale|nessuno|nessun[oa]? ?errore|no[ _-]?errors?|no[ _-]?faults?|kein[ _]?fehler|aucune?( erreur)?|-|—|n\/a|standby)$/i;
/** errori in chiaro: codice e descrizione se l'integrazione li dà, più gli allarmi accesi */
function errori(R) {
  const L = [];
  if (R.errore && ok(R.errore)) {
    const s = String(S[R.errore].state).trim(), A = S[R.errore].attributes || {};
    if (s && !NESSUN_ERR.test(s)) {
      const desc = A.description || A.descrizione || A.error_description || A.message || A.text || A.testo || "";
      const codice = /^[a-z]?\d{1,4}[a-z]?$/i.test(s) || /^0x[0-9a-f]+$/i.test(s);
      L.push({ id: R.errore, cod: codice ? s : null, txt: codice ? (desc || "") : s, extra: !codice && desc ? desc : "" });
    }
    /* alcune integrazioni mettono l'elenco degli errori negli attributi */
    for (const e of (Array.isArray(A.errors) ? A.errors : Array.isArray(A.errori) ? A.errori : []).slice(0, 4)) {
      const c = typeof e === "object" ? (e.code ?? e.codice ?? e.fault_code ?? "") : "", d = typeof e === "object" ? (e.description ?? e.descrizione ?? e.text ?? e.name ?? "") : String(e);
      if ((c || d) && !L.some(x => x.cod === String(c) && x.txt === d)) L.push({ id: R.errore, cod: c ? String(c) : null, txt: String(d) });
    }
  }
  for (const id of R.allarmi) if (acceso(id)) L.push({ id, cod: null, txt: pulisci(id), allarme: true });
  return L;
}
/** nome senza il nome del dispositivo davanti («OpenTherm Gateway Low water pressure» → «Low water pressure») */
function pulisci(id) {
  const n = nm(id), d = DEVICES[REG[id]?.device]?.name;
  return d && n.toLowerCase().startsWith(d.toLowerCase() + " ") && n.length > d.length + 2 ? n.slice(d.length + 1) : n;
}
/** soglie della pressione (bar): 1 e 2,5 di partenza, cambiabili con ✏️ */
const soglie = () => ({ min: +(conf().pmin ?? 1), max: +(conf().pmax ?? 2.5) });
function pressione(R) {
  const p = R.press ? bar(R.press) : null, s = soglie();
  return { p, s, k: p == null ? "nd" : p < s.min ? "bassa" : p > s.max ? "alta" : "ok" };
}
/** soglia di potenza (W) sopra la quale la pompa di calore è «in funzione», se c'è solo il sensore di potenza (✏️) */
const sogliaPdc = () => { const v = +conf().pdcSoglia; return v > 0 ? v : 150; };
const watt = id => { const v = val(id); return v == null ? null : /^kw$/i.test(unit(id)) ? v * 1000 : v; };
/** la pompa di calore sta scaldando? true / false / null (non lo so o non c'è) */
function pdcAcceso(R) {
  if (!R.ibrida) return null;
  if (R.pdc && ok(R.pdc)) return acceso(R.pdc);
  if (R.pdcW && ok(R.pdcW)) return (watt(R.pdcW) ?? 0) >= sogliaPdc();
  if (R.pdcClima && ok(R.pdcClima)) return ["heating", "preheating"].includes(attr(R.pdcClima, "hvac_action"));
  return null;
}
/** come sta la caldaia adesso */
function stato(R = ruoli()) {
  const mod = R.mod ? val(R.mod) : null;
  let fiamma = R.fiamma && ok(R.fiamma) ? acceso(R.fiamma) : mod != null ? mod > 0 : R.circuito && ok(R.circuito) ? attr(R.circuito, "hvac_action") === "heating" : null;
  const acs = R.dhwOn ? acceso(R.dhwOn) : false;
  const ch = R.chOn ? acceso(R.chOn) : R.circuito && ok(R.circuito) ? attr(R.circuito, "hvac_action") === "heating" : fiamma && !acs;
  const pdc = pdcAcceso(R);
  const ch2 = ch || (pdc && !acs);
  const pompa = R.pompa && ok(R.pompa) ? acceso(R.pompa) : !!(fiamma && !acs) || !!ch2 || !!pdc;
  const E = errori(R), P = pressione(R);
  const raggiungibile = trovaTutto().E.some(ok);
  return { fiamma, mod: mod != null ? Math.max(0, Math.min(100, mod)) : fiamma ? 60 : 0, conMod: mod != null, acs, ch: !!ch2, pompa, err: E, P, raggiungibile, ibrida: R.ibrida, pdc };
}

/* ---------- manutenzione ---------- */
const oggi0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const dataISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daISO = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const piuMesi = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
const dataTesto = d => d.toLocaleDateString(LOC, { day: "numeric", month: "short", year: "numeric" });
/** giorni che mancano a una data scritta dall'integrazione (data, data e ora, o «giorni/ore/mesi che mancano») */
function giorniIntegrazione(id) {
  if (!id || !ok(id)) return null;
  const s = S[id].state, u = unit(id).toLowerCase();
  if (deviceClass(id) === "timestamp" || deviceClass(id) === "date" || /^\d{4}-\d{2}-\d{2}/.test(s)) { const ms = new Date(s.length === 10 ? s + "T00:00:00" : s).getTime(); return isNaN(ms) ? null : Math.round((ms - oggi0().getTime()) / giorno); }
  const v = val(id); if (v == null) return null;
  return /^(d|days?|giorni|g)$/.test(u) ? v : /^(h|hours?|ore)$/.test(u) ? v / 24 : /^(months?|mesi)$/.test(u) ? v * 30.4 : /^(w|weeks?|settimane)$/.test(u) ? v * 7 : null;
}
/** la prossima manutenzione: annotata a mano (vince) o dall'integrazione; { giorni, data, fonte, ultima, chiede } */
function manutenzione(R = ruoli()) {
  const m = conf().manut || {}, ultima = daISO(m.ultima), ogni = +(m.ogni || 12);
  let data = daISO(m.prossima) || (ultima ? piuMesi(ultima, ogni) : null), fonte = data ? "mano" : null;
  if (!data) { const g = giorniIntegrazione(R.manut); if (g != null) { data = new Date(oggi0().getTime() + Math.round(g) * giorno); fonte = "int"; } }
  const giorni = data ? Math.round((data.getTime() - oggi0().getTime()) / giorno) : null;
  return { giorni, data, fonte, ultima, ogni, nota: m.nota || "", chiede: acceso(R.servizio), testoInt: R.manut && ok(R.manut) && giorniIntegrazione(R.manut) == null ? S[R.manut].state : null };
}
/** quanti giorni prima della manutenzione avvisare (✏️ → Manutenzione): 30 di partenza */
const preavviso = () => { const v = +conf().preavviso; return v > 0 ? Math.round(v) : 30; };
const traGiorni = g => g === 0 ? t("oggi", "today") : g === 1 ? t("domani", "tomorrow") : g > 0 ? t(`tra ${g} giorni`, `in ${g} days`) : g === -1 ? t("da ieri", "since yesterday") : t(`scaduta da ${-g} giorni`, `overdue by ${-g} days`);

/* ---------- gas ---------- */
const prefs = () => cached("energy:prefs", 10 * 60000, () => ws({ type: "energy/get_prefs" }).catch(() => ({}))) || {};
const meta = ids => cached("cd:meta:" + ids.join(","), 3600e3, () => ws({ type: "recorder/get_statistics_metadata", statistic_ids: ids }).catch(() => []));
const UNITA = u => ({ m3: "m³", "m³": "m³", ft3: "ft³", "ft³": "ft³", kwh: "kWh", wh: "Wh", mwh: "MWh", ccf: "CCF", l: "L" }[String(u || "").toLowerCase()] || u || "");
/** contatori del gas: quello scelto con ✏️, altrimenti quelli della configurazione Energia (con il prezzo), altrimenti quello della caldaia */
function gas(R = ruoli()) {
  const sc = conf().sens?.gas, G = (prefs().energy_sources || []).filter(s => s.type === "gas" && s.stat_energy_from);
  let ids = [], prezzo = null, daEnergia = false;
  if (sc === "none") ids = [];
  else if (sc && S[sc]) ids = [sc];
  else if (G.length) { ids = G.map(s => s.stat_energy_from); daEnergia = true; }
  else if (R.gas) ids = [R.gas];
  /* il prezzo vale solo per i contatori della configurazione Energia (è per la loro unità: €/m³ o €/kWh) */
  const g = G.find(s => ids.includes(s.stat_energy_from));
  if (g) prezzo = g.number_energy_price != null ? +g.number_energy_price : g.entity_energy_price && S[g.entity_energy_price] ? val(g.entity_energy_price) : null;
  /* prezzo scritto a mano (✏️ → Sensori e comandi): vale solo se la configurazione Energia non ne ha uno */
  let aMano = false;
  if (prezzo == null && ids.length && +conf().prezzoGas > 0) { prezzo = +conf().prezzoGas; aMano = true; }
  let u = ids.map(id => S[id] && unit(id)).find(Boolean);
  if (!u && ids.length) { const M = meta(ids); u = Array.isArray(M) ? M.map(x => x.statistics_unit_of_measurement || x.display_unit_of_measurement).find(Boolean) : null; }
  return { ids, prezzo, daEnergia, aMano, u: UNITA(u) || "m³" };
}
const cambioIn = (id, periodo) => cached("cd:per:" + id + ":" + periodo + ":" + dataISO(oggi0()), 5 * 60000, () =>
  ws({ type: "recorder/statistic_during_period", statistic_id: id, calendar: { period: periodo }, types: ["change"] }).then(r => r?.change ?? null).catch(() => null));
const somma = (ids, periodo) => { const v = ids.map(id => cambioIn(id, periodo)); if (v.some(x => x === undefined)) return undefined; const n = v.filter(x => x != null); return n.length ? n.reduce((a, b) => a + b, 0) : null; };
/** valuta di Home Assistant (Impostazioni → Sistema → Generali), euro se non c'è */
const valuta = () => (cached("haConfig", 3600e3, () => ws({ type: "get_config" }).catch(() => ({}))) || {}).currency || "EUR";
const simbolo = () => { try { return (0).toLocaleString(LOC, { style: "currency", currency: valuta() }).replace(/[\d.,\s\u00a0]/g, "") || valuta(); } catch { return valuta(); } };
const euro = v => { if (v == null || isNaN(v)) return "—"; try { return v.toLocaleString(LOC, { style: "currency", currency: valuta() }); } catch { return v.toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); } };
const euro3 = v => { if (v == null || isNaN(v)) return "—"; try { return v.toLocaleString(LOC, { style: "currency", currency: valuta(), minimumFractionDigits: 3, maximumFractionDigits: 3 }); } catch { return fnum(v, 3); } };
const qta = (v, u) => v == null ? "—" : fnum(v, v < 10 ? 2 : v < 100 ? 1 : 0) + " " + u;

/* ---------- disegno: caldaia, termosifone e rubinetto (viewBox 320×200) ---------- */
/** forma di una fiamma con la base in (x, y) e alta h */
const lingua = (x, y, h, w) => `M${x} ${y}c${-w} ${(-h * .2).toFixed(1)} ${(-w * 1.1).toFixed(1)} ${(-h * .55).toFixed(1)} 0 ${-h}c${(w * 1.1).toFixed(1)} ${(h * .45).toFixed(1)} ${w} ${(h * .8).toFixed(1)} 0 ${h}z`;
/** pavimento riscaldato visto dall'alto: la serpentina va dalla mandata (58,152) al ritorno (22,152) (0.8.30) */
function pavimento(onda) {
  const X = [58, 50.8, 43.6, 36.4, 29.2, 22];
  let d = "M58 152V106";
  for (let i = 1; i < X.length; i++) { const su = i % 2 === 1; d += `A3.6 3.6 0 0 ${su ? 0 : 1} ${X[i]} ${su ? 106 : 146}` + (i === X.length - 1 ? "V152" : su ? "V146" : "V106"); }
  return `<g class="pav"><rect class="pv" x="12" y="98" width="56" height="52" rx="5"/><rect class="pvc" x="12" y="98" width="56" height="52" rx="5"/>
    <path class="pt" d="M26 98V150M40 98V150M54 98V150M12 115.3H68M12 132.6H68"/>
    <path class="sp" d="${d}"/><path class="spx" d="${d}"/>
    <g class="ond">${onda(24, 92)}${onda(40, 90)}${onda(56, 92)}</g></g>`;
}
/** svg della caldaia: s = stato(); o = { cls: "xs" (piccola, solo la caldaia), mandata, ritorno (testi), lcd (testo del display), pav (impianto a pavimento), noAcs (senza rubinetto) } */
export function scena(s, o = {}) {
  const xs = o.cls === "xs", m = s.fiamma ? s.mod / 100 : 0;
  const err = s.err.length > 0, pk = s.P.k === "bassa" || s.P.k === "alta";
  const pAng = s.P.p == null ? -120 : -120 + Math.max(0, Math.min(4, s.P.p)) / 4 * 240;
  const cls = ["cd1s", xs ? "xs" : "", s.fiamma ? "on" : "", s.pompa || s.fiamma || s.pdc ? "fl" : "", s.ibrida && !xs ? "ib" : "", s.pdc ? "hp" : "", s.ch || (s.pompa && !s.acs) ? "ch" : "", s.acs ? "acs" : "", err ? "err" : "", pk ? "pk" : "", s.raggiungibile ? "" : "un"].filter(Boolean).join(" ");
  const H = [19, 24, 28, 24, 19], fiamme = [137, 148.5, 160, 171.5, 183].map((x, i) => `<g class="lg l${i}"><path class="fo" d="${lingua(x, 76, H[i], 5)}"/><path class="fp" d="${lingua(x, 72, H[i] * .62, 3.4)}"/><path class="fc" d="${lingua(x, 76, H[i] * .34, 2.4)}"/></g>`).join("");
  const termosifone = [14, 24, 34, 44, 54].map((x, i) => `<rect class="col" x="${x}" y="98" width="8" height="52" rx="4"/><rect class="cal c${i}" x="${x}" y="98" width="8" height="52" rx="4"/>`).join("");
  const onda = (x, y) => `<path d="M${x} ${y}q2.6 -3 0 -6t0 -6 0 -6"/>`;
  return `<svg class="${cls}" style="--mod:${m.toFixed(2)}" viewBox="${xs ? "100 0 120 150" : "0 0 320 200"}" role="img" aria-label="${esc(t("Caldaia", "Boiler"))}">
    ${xs ? "" : `<g class="tb">
      <path class="tu m" d="M130 138V166H58V152"/><path class="tu r" d="M22 152V186H146V138"/>
      <path class="tu g" d="M162 138V196"/>${o.noAcs ? "" : `<path class="tu a" d="M180 138V164H262V125"/>`}
      <path class="fx m" d="M130 138V166H58V152"/><path class="fx r" d="M22 152V186H146V138"/>${o.noAcs ? "" : `<path class="fx a" d="M180 138V164H262V125"/>`}
      <rect class="vg" x="157" y="176" width="10" height="5" rx="1.5"/>
    </g>
    ${o.pav ? pavimento(onda) : `<g class="rad"><rect class="k2" x="12" y="104" width="52" height="3" rx="1.5"/><rect class="k2" x="12" y="141" width="52" height="3" rx="1.5"/>${termosifone}
      <g class="ond">${onda(24, 92)}${onda(38, 90)}${onda(52, 92)}</g></g>`}
    ${o.noAcs ? "" : `<g class="rub"><path class="mx" d="M262 112V106M255.5 105H268.5"/><rect class="cr" x="253" y="111" width="18" height="14" rx="5"/><path class="mx" d="M271 117.5H279a5 5 0 0 1 5 5V128"/>
      <g class="gcc"><circle cx="284" cy="135" r="1.8"/><circle cx="284" cy="143" r="1.6"/><circle cx="284" cy="151" r="1.4"/><circle cx="284" cy="159" r="1.2"/></g></g>`}
    ${o.acs ? `<text class="et a" x="222" y="158" text-anchor="middle">${esc(o.acs)}</text>` : ""}
    ${o.mandata ? `<text class="et m" x="94" y="161" text-anchor="middle">${esc(o.mandata)}</text>` : ""}${o.ritorno ? `<text class="et r" x="84" y="198" text-anchor="middle">${esc(o.ritorno)}</text>` : ""}
    <text class="et g" x="170" y="196">gas</text>
    ${s.ibrida ? `<g class="pdc">
      <path class="tu p" d="M232 46H210"/><path class="tu p q" d="M232 60H210"/><path class="fx p" d="M232 46H210"/><path class="fx p q" d="M210 60H232"/>
      <rect class="pc" x="232" y="18" width="80" height="62" rx="9"/><path class="hl" d="M240 23.5h34"/>
      <circle class="gr" cx="262" cy="49" r="22"/><circle class="gr g2" cx="262" cy="49" r="15"/>
      <g class="ve"><path d="M262 49c-2-9 1-15 7-17 1 6-2 12-7 17zM262 49c9-2 15 1 17 7-6 1-12-2-17-7zM262 49c2 9-1 15-7 17-1-6 2-12 7-17zM262 49c-9 2-15-1-17-7 6-1 12 2 17 7z"/></g>
      <circle class="hub" cx="262" cy="49" r="2.4"/>
      <path class="gl" d="M293 32h11M293 38h11M293 44h11M293 50h11M293 56h11M293 62h11"/><circle class="led2" cx="304" cy="72" r="2"/>
      <g class="ari"><path d="M240 92q4-4 8 0t8 0"/><path d="M262 92q4-4 8 0t8 0"/><path d="M284 92q4-4 8 0t8 0"/></g>
      ${o.pdc ? `<text class="et p" x="272" y="12" text-anchor="middle">${esc(o.pdc)}</text>` : ""}
    </g>` : ""}`}
    <rect class="cs" x="110" y="8" width="100" height="130" rx="16"/><path class="hl" d="M122 14.5h46"/>
    <rect class="fin" x="126" y="26" width="68" height="58" rx="11"/>
    <g class="bag"><ellipse cx="160" cy="70" rx="32" ry="11"/><ellipse cx="160" cy="71" rx="24" ry="8"/><ellipse cx="160" cy="72" rx="15" ry="5.5"/></g>
    <g class="fia">${fiamme}</g>
    <rect class="bru" x="132" y="76" width="56" height="4.4" rx="2.2"/>
    <rect class="lcd" x="128" y="92" width="64" height="20" rx="6"/><text class="lt" x="160" y="106.5" text-anchor="middle">${esc(o.lcd ?? "")}</text>
    <g class="man"><circle class="mq" cx="160" cy="126" r="7.5"/><path class="mz" d="M154.2 130.8a7.5 7.5 0 0 1 -1.3 -7.4"/><path class="mz" d="M167.1 123.4a7.5 7.5 0 0 1 -1.3 7.4"/>
      <path class="ago" style="transform:rotate(${pAng.toFixed(0)}deg)" d="M160 126V120.5"/><circle class="hub" cx="160" cy="126" r="1.4"/></g>
    <circle class="kn" cx="138" cy="126" r="4.2"/><circle class="kn" cx="182" cy="126" r="4.2"/><circle class="led" cx="196" cy="20" r="2.2"/>
  </svg>`;
}
const gradi = id => id && val(id) != null ? fnum(val(id), 0) + "°" : null;
/** temperatura dell'acqua calda: quella dello scaldacqua (water_heater), altrimenti il sensore */
const tempAcs = R => R.wh && S[R.wh] && attr(R.wh, "current_temperature") != null ? +attr(R.wh, "current_temperature") : R.acsTemp ? val(R.acsTemp) : null;
function lcd(R, s) {
  if (!s.raggiungibile) return "- - -";
  if (s.err.length) { const c = s.err.find(e => e.cod)?.cod; return c ? (/^[a-z]/i.test(c) ? c : "E" + c).slice(0, 5) : "⚠"; }
  if (s.acs) return gradi(R.acsTemp) || (R.wh && attr(R.wh, "current_temperature") != null ? fnum(attr(R.wh, "current_temperature"), 0) + "°" : "ACS");
  return gradi(R.mandata) || (s.fiamma ? "ON" : "– –");
}

/** testo sopra l'unità esterna: potenza o «PdC», più il COP se c'è */
function etichettaPdc(R, s) {
  const w = R.pdcW ? watt(R.pdcW) : null, c = R.cop ? val(R.cop) : null;
  return [s.pdc && w != null ? fnum(w / 1000, 1) + " kW" : t("pompa di calore", "heat pump"), c != null && s.pdc ? "COP " + fnum(c, 1) : ""].filter(Boolean).join(" · ");
}
/* ---------- schede ---------- */
const nomeCaldaia = () => conf().nome || (trovaTutto().D.length === 1 ? nomeDev(trovaTutto().D[0]) : "") || t("Caldaia", "Boiler");
const valore = (id, d = 0, u) => id && val(id) != null ? fnum(val(id), d) + (u ?? (isTempS(id) ? "°" : unit(id) ? " " + unit(id) : "")) : "—";
const tile = (k, v, id, cls = "", sub = "") => `<${id ? `button data-act="more" data-id="${id}"` : "div"} class="cd1k ${cls}"><small>${k}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ""}</${id ? "button" : "div"}>`;
function cardScena() {
  const R = ruoli(), s = stato(R), ed = UI.edit && isAdmin();
  const tag = !s.raggiungibile ? ["bad", t("non raggiungibile", "unavailable")] : s.err.length ? ["bad", t("errore", "error")]
    : s.pdc && s.fiamma ? ["warn", t("pompa di calore e fiamma", "heat pump and flame")] : s.pdc ? ["info", t("pompa di calore accesa", "heat pump on")] : s.fiamma ? ["warn", t("fiamma accesa", "flame on")] : s.fiamma === false ? ["", t("fiamma spenta", "flame off")] : ["info", t("stato sconosciuto", "unknown")];
  const frase = !s.raggiungibile ? t("La caldaia non risponde a Home Assistant.", "The boiler isn't responding to Home Assistant.")
    : s.pdc && s.fiamma ? "♻️🔥 " + t("Lavorano insieme pompa di calore e caldaia", "Heat pump and boiler working together")
    : s.pdc && s.acs ? "🚿 " + t("La pompa di calore sta scaldando l'acqua calda", "The heat pump is heating hot water")
    : s.pdc ? "♻️ " + t("La pompa di calore sta scaldando i termosifoni, la caldaia riposa", "The heat pump is heating the radiators, the boiler is resting")
    : s.fiamma && s.acs ? "🚿 " + t("Sta scaldando l'acqua calda", "Heating hot water")
    : s.fiamma ? "♨️ " + (pavimentoSi() ? t("Sta scaldando il pavimento", "Heating the floor") : t("Sta scaldando i termosifoni", "Heating the radiators"))
    : s.acs ? "🚿 " + t("Acqua calda in uso", "Hot water in use")
    : s.ch ? "♨️ " + t("Riscaldamento acceso, fiamma in pausa", "Heating on, flame resting")
    : s.fiamma === null ? "ℹ️ " + t("Non so se la fiamma è accesa", "I don't know if the flame is on")
    : "💤 " + t("A riposo", "Resting");
  const cal = s.fiamma && s.conMod ? `<span class="cd1bar"><i style="width:${Math.max(3, s.mod).toFixed(0)}%"></i></span>` : "";
  return `<section class="card span2 cd1h ${s.err.length || !s.raggiungibile ? "ko" : ""}">
    <div class="ch"><h2>🔥 ${esc(nomeCaldaia())} <span class="tag ${tag[0]}">${tag[1]}</span></h2>${ed ? `<button class="btn sm" data-act="cdSens">✏️ ${t("Sensori", "Sensors")}</button>` : ""}</div>
    <div class="cd1in">
      <div class="cd1sc">${scena(s, { mandata: gradi(R.mandata), ritorno: gradi(R.ritorno), acs: tempAcs(R) != null ? fnum(tempAcs(R), 0) + "°" : null, lcd: lcd(R, s), pdc: s.ibrida ? etichettaPdc(R, s) : null, pav: pavimentoSi() })}</div>
      <div class="cd1st">
        <div class="cd1f">${frase}</div>
        <div class="cd1ks">
          ${s.ibrida ? tile(t("Pompa di calore", "Heat pump"), s.pdc ? (R.pdcW && watt(R.pdcW) != null ? fnum(watt(R.pdcW) / 1000, 1) + " kW" : t("accesa", "on")) : s.pdc === false ? t("spenta", "off") : "—", R.pdc || R.pdcW || R.pdcClima, s.pdc ? "hp" : "") : ""}
          ${R.mod || R.fiamma ? tile("🔥 " + t("Modulazione", "Modulation"), s.fiamma === false ? t("spenta", "off") : s.conMod ? Math.round(s.mod) + "%" : t("accesa", "on"), R.mod || R.fiamma, s.fiamma ? "on" : "", cal) : ""}
          ${R.mandata ? tile("↗ " + t("Mandata", "Flow"), valore(R.mandata), R.mandata, "m") : ""}
          ${R.ritorno ? tile("↙ " + t("Ritorno", "Return"), valore(R.ritorno), R.ritorno, "r") : ""}
          ${R.press ? tile("⏲ " + t("Pressione", "Pressure"), s.P.p != null ? fnum(s.P.p, 1) + " bar" : "—", R.press, s.P.k === "ok" ? "" : s.P.k === "nd" ? "" : "bad") : ""}
        </div>
      </div>
    </div></section>`;
}
function cardImpianto() {
  const R = ruoli(), P = pressione(R), s = stato(R);
  if (!R.press && !R.esterna && !R.pompa) return "";
  const pos = v => Math.max(0, Math.min(100, v / 4 * 100)).toFixed(1);
  const msg = P.k === "bassa" ? ["bad", "⚠️ " + t(`Pressione bassa (sotto ${fnum(P.s.min, 1)} bar): l'impianto va ricaricato, come spiega il libretto della caldaia. Se cala spesso, c'è una perdita da far controllare.`, `Low pressure (below ${fnum(P.s.min, 1)} bar): the system needs topping up, as the boiler manual explains. If it keeps dropping, have a leak checked.`)]
    : P.k === "alta" ? ["bad", "⚠️ " + t(`Pressione alta (sopra ${fnum(P.s.max, 1)} bar): fai controllare l'impianto e il vaso d'espansione.`, `High pressure (above ${fnum(P.s.max, 1)} bar): have the system and the expansion vessel checked.`)]
    : P.k === "ok" ? ["ok", "✅ " + t(`Pressione giusta (tra ${fnum(P.s.min, 1)} e ${fnum(P.s.max, 1)} bar)`, `Pressure fine (between ${fnum(P.s.min, 1)} and ${fnum(P.s.max, 1)} bar)`)] : ["", t("Pressione non disponibile", "Pressure not available")];
  return card("🛠️ " + t("Impianto", "System"), `
    ${R.press ? `<button class="cd1p ${P.k}" data-act="more" data-id="${R.press}"><b>${P.p != null ? fnum(P.p, 1) : "—"}<small> bar</small></b>
      <span class="cd1pt"><i class="z" style="left:${pos(P.s.min)}%;width:${(+pos(P.s.max) - +pos(P.s.min)).toFixed(1)}%"></i>${P.p != null ? `<i class="n" style="left:${pos(P.p)}%"></i>` : ""}</span>
      <span class="cd1ps"><span>0</span><span>1</span><span>2</span><span>3</span><span>4</span></span></button>
    <div class="cd1msg ${msg[0]}">${msg[1]}</div>` : ""}
    <div class="stack" style="margin-top:12px">
      ${R.esterna ? `<button class="li" data-act="more" data-id="${R.esterna}"><span class="ic">🌤️</span><div class="tx"><b>${t("Temperatura esterna", "Outdoor temperature")} ${valore(R.esterna, 1)}</b><span>${t("la caldaia la usa per regolare la mandata", "the boiler uses it to set the flow temperature")}</span></div></button>` : ""}
      ${R.pompa ? `<div class="li"><span class="ic">🔄</span><div class="tx"><b>${t("Pompa", "Pump")}</b><span>${!ok(R.pompa) ? t("non raggiungibile", "unavailable") : acceso(R.pompa) ? t("in funzione: l'acqua gira nell'impianto", "running: water is circulating") : t("ferma", "stopped")}</span></div><span class="cd1dot ${acceso(R.pompa) ? "on" : ""}"></span></div>` : ""}
    </div>`, { cls: "cd1im" + (s.P.k === "bassa" || s.P.k === "alta" ? " ko" : "") });
}
/* ---------- modalità in parole ---------- */
const MODI = () => ({ summer: ["☀️", t("Estate", "Summer")], estate: ["☀️", t("Estate", "Summer")], winter: ["❄️", t("Inverno", "Winter")], inverno: ["❄️", t("Inverno", "Winter")],
  auto: ["✨", "Auto"], automatic: ["✨", "Auto"], automatico: ["✨", "Auto"], off: ["⏻", t("Spento", "Off")], spento: ["⏻", t("Spento", "Off")], standby: ["⏻", "Standby"],
  heating_only: ["♨️", t("Solo riscaldamento", "Heating only")], heating: ["♨️", t("Riscaldamento", "Heating")], heat: ["♨️", t("Riscaldamento", "Heating")],
  dhw_only: ["🚿", t("Solo acqua calda", "Hot water only")], dhw: ["🚿", t("Acqua calda", "Hot water")], heating_and_dhw: ["♨️", t("Riscaldamento e acqua calda", "Heating and hot water")], dhwandheating: ["♨️", t("Riscaldamento e acqua calda", "Heating and hot water")],
  cooling: ["❄️", t("Raffrescamento", "Cooling")], cooling_only: ["❄️", t("Solo raffrescamento", "Cooling only")], cool: ["❄️", t("Raffrescamento", "Cooling")],
  comfort: ["🌡️", "Comfort"], eco: ["🌿", "Eco"], economy: ["🌿", "Eco"], green: ["🌿", "Green"], performance: ["⚡", t("Prestazioni", "Performance")], high_demand: ["⚡", t("Alta richiesta", "High demand")],
  boost: ["⚡", "Boost"], electric: ["🔌", t("Elettrico", "Electric")], gas: ["🔥", "Gas"], heat_pump: ["♻️", t("Pompa di calore", "Heat pump")], manual: ["✋", t("Manuale", "Manual")],
  time_program: ["🗓️", t("Programma", "Schedule")], program: ["🗓️", t("Programma", "Schedule")], schedule: ["🗓️", t("Programma", "Schedule")], away: ["🧳", t("Fuori casa", "Away")],
  vacation: ["🧳", t("Vacanza", "Holiday")], holiday: ["🧳", t("Vacanza", "Holiday")], frost_protection: ["🧊", t("Antigelo", "Frost protection")], antifreeze: ["🧊", t("Antigelo", "Frost protection")],
  only_hp: ["♻️", t("Solo pompa di calore", "Heat pump only")], hp_only: ["♻️", t("Solo pompa di calore", "Heat pump only")], heat_pump_only: ["♻️", t("Solo pompa di calore", "Heat pump only")], only_heat_pump: ["♻️", t("Solo pompa di calore", "Heat pump only")], hp: ["♻️", t("Pompa di calore", "Heat pump")],
  only_boiler: ["🔥", t("Solo caldaia", "Boiler only")], boiler_only: ["🔥", t("Solo caldaia", "Boiler only")], boiler: ["🔥", t("Caldaia", "Boiler")], solo_caldaia: ["🔥", t("Solo caldaia", "Boiler only")], solo_pompa_di_calore: ["♻️", t("Solo pompa di calore", "Heat pump only")],
  emergency_only_boiler: ["🆘", t("Emergenza: solo caldaia", "Emergency: boiler only")], emergency: ["🆘", t("Emergenza", "Emergency")], hybrid: ["⚖️", t("Ibrido", "Hybrid")], ibrido: ["⚖️", t("Ibrido", "Hybrid")],
  night: ["🌙", t("Notte", "Night")], reduced: ["🌙", t("Ridotto", "Reduced")], normal: ["🌡️", t("Normale", "Normal")], on: ["⏻", t("Acceso", "On")] });
const nomeModo = m => { const k = String(m).toLowerCase().replace(/[\s-]+/g, "_"), x = MODI()[k]; return x ? x : ["", String(m).replace(/_/g, " ")]; };
/** scelta tra le modalità: pulsanti se sono poche, altrimenti un menu */
function scelta(id, opzioni, attuale, act, chg) {
  if (!opzioni?.length) return "";
  if (opzioni.length > 5) return `<select class="cd1sel" data-chg="${chg}" data-id="${id}">${opzioni.map(o => `<option value="${esc(o)}" ${o === attuale ? "selected" : ""}>${esc(nomeModo(o).join(" ").trim())}</option>`).join("")}</select>`;
  return `<div class="seg cd1seg">${opzioni.map(o => `<button class="${o === attuale ? "act" : ""}" data-act="${act}" data-id="${id}" data-v="${esc(o)}">${nomeModo(o)[0] ? `<span>${nomeModo(o)[0]}</span>` : ""}${esc(nomeModo(o)[1])}</button>`).join("")}</div>`;
}
/** − valore + : n (number/input_number), climate (temperature) o water_heater (temperature) */
function regola(id, v, passo, act, dec) {
  return `<div class="cd1rg"><button class="step" data-act="${act}" data-id="${id}" data-d="-1" aria-label="−">−</button><span class="tgt">${v == null ? "—" : fnum(v, dec) + "°"}</span><button class="step" data-act="${act}" data-id="${id}" data-d="1" aria-label="+">+</button></div>`;
}
const passoDi = id => { const s = +(attr(id, "step") || attr(id, "target_temp_step") || 0); return s > 0 ? s : 1; };
function cardRiscaldamento() {
  const R = ruoli(), s = stato(R), C = R.circuito && S[R.circuito] ? R.circuito : null;
  if (!C && !R.interruttore && !R.modo && !R.setMandata && !R.termostati.length && !R.chOn) return "";
  const H = C ? (attr(C, "hvac_modes") || []) : [];
  /* acceso o spento: l'interruttore, altrimenti il clima del circuito */
  let on = null, sw = "";
  if (R.interruttore && ok(R.interruttore)) { on = S[R.interruttore].state === "on"; sw = `<button class="sw ${on ? "on" : ""}" data-act="toggle" data-id="${R.interruttore}" aria-label="${t("Riscaldamento", "Heating")}"><i></i></button>`; }
  else if (C && ok(C) && H.includes("off")) { on = S[C].state !== "off"; sw = `<button class="sw ${on ? "on" : ""}" data-act="cpower" data-id="${C}" aria-label="${t("Riscaldamento", "Heating")}"><i></i></button>`; }
  const st = !on && on !== null ? t("spento", "off") : s.ch ? (s.pdc && !s.acs ? t("sta scaldando con la pompa di calore", "heating with the heat pump") : s.fiamma && !s.acs ? t("sta scaldando", "heating") : t("acceso, in attesa", "on, waiting")) : on ? t("acceso, la casa è in temperatura", "on, home is warm enough") : t("pronto", "ready");
  /* mandata impostata: number/input_number, oppure la temperatura del circuito se è quella dell'acqua (max sopra i 35°) */
  const nSet = R.setMandata && /^(number|input_number)\./.test(R.setMandata) && ok(R.setMandata) ? R.setMandata : null;
  const cAcqua = C && attr(C, "temperature") != null && (attr(C, "max_temp") == null || +attr(C, "max_temp") > 35) ? C : null;
  const setV = nSet ? val(nSet) : cAcqua ? +attr(cAcqua, "temperature") : R.setMandata ? val(R.setMandata) : null;
  const setHtml = nSet ? regola(nSet, setV, passoDi(nSet), "cdNum", passoDi(nSet) < 1 ? 1 : 0) : cAcqua ? regola(cAcqua, setV, passoDi(cAcqua), "cstep", passoDi(cAcqua) < 1 ? 1 : 0) : setV != null ? `<b class="cd1v">${fnum(setV, 0)}°</b>` : "";
  const modi = R.modo && ok(R.modo) ? scelta(R.modo, attr(R.modo, "options"), S[R.modo].state, "cdSel", "cdSelC") : C && H.length > 1 ? `<div class="seg cd1seg">${H.map(m => `<button class="${m === S[C].state ? "act" : ""}" data-act="cmode" data-id="${C}" data-v="${m}">${nomeModo(m)[0] ? `<span>${nomeModo(m)[0]}</span>` : ""}${esc(nomeModo(m)[1])}</button>`).join("")}</div>` : "";
  const preset = C && (attr(C, "preset_modes") || []).length > 1 ? scelta(C, attr(C, "preset_modes"), attr(C, "preset_mode"), "cdPreset", "cdPresetC") : "";
  const termo = R.termostati.filter(x => S[x]).map(x => `<button class="li" data-act="go" data-id="clima"><span class="ic">🌡️</span><div class="tx"><b>${esc(nm(x))}</b><span>${attr(x, "current_temperature") != null ? fnum(attr(x, "current_temperature"), 1) + "°" : "—"}${attr(x, "temperature") != null ? " → " + fnum(attr(x, "temperature"), 1) + "°" : ""} · ${esc((({ heating: t("chiede calore", "calling for heat"), idle: t("a riposo", "idle"), off: t("spento", "off") })[attr(x, "hvac_action")]) || S[x].state)}</span></div><span class="st">›</span></button>`).join("");
  return card("♨️ " + t("Riscaldamento", "Heating"), `
    <div class="cd1row"><div class="tx"><b>${t("Riscaldamento", "Heating")}</b><span class="${s.ch && (s.fiamma || s.pdc) && !s.acs ? "cd1hot" : ""}">${st}</span></div>${sw}</div>
    ${modi ? `<div class="fl1">${t("Modalità", "Mode")}</div>${modi}` : ""}
    ${preset ? `<div class="fl1">${t("Programma", "Preset")}</div>${preset}` : ""}
    ${setHtml ? `<div class="cd1row cd1rs"><div class="tx"><b>${t("Mandata impostata", "Flow set point")}</b><span>${t("quanto calda va l'acqua nei termosifoni", "how hot the water to the radiators is")}</span></div>${setHtml}</div>` : ""}
    ${termo ? `<div class="fl1">${t("Termostati", "Thermostats")}</div><div class="stack">${termo}</div>` : ""}`);
}
function cardAcqua() {
  const R = ruoli(), s = stato(R), W = R.wh && S[R.wh] ? R.wh : null;
  if (!W && !R.acsTemp && !R.acsSet && !R.dhwOn) return "";
  const cur = W && attr(W, "current_temperature") != null ? +attr(W, "current_temperature") : R.acsTemp ? val(R.acsTemp) : null;
  const sf = W ? +(attr(W, "supported_features") || 0) : 0, L = W ? (attr(W, "operation_list") || []) : [];
  const modi = W ? L.filter(m => !/^off$/i.test(m)) : [];
  const mAtt = W ? attr(W, "operation_mode") ?? S[W].state : null;
  /* acceso o spento: turn_on/turn_off (funzione 8) o la modalità «off» */
  const puoOnOff = W && ok(W) && ((sf & 8) || L.some(m => /^off$/i.test(m)));
  const spento = W && (S[W].state === "off" || /^off$/i.test(String(mAtt)));
  const nSet = R.acsSet && /^(number|input_number)\./.test(R.acsSet) && ok(R.acsSet) ? R.acsSet : null;
  const setV = W && attr(W, "temperature") != null ? +attr(W, "temperature") : R.acsSet ? val(R.acsSet) : null;
  const set = W && attr(W, "temperature") != null && ok(W) ? regola(W, setV, 1, "cdWhT", passoDi(W) < 1 ? 1 : 0) : nSet ? regola(nSet, setV, passoDi(nSet), "cdNum", passoDi(nSet) < 1 ? 1 : 0) : setV != null ? `<b class="cd1v">${fnum(setV, 0)}°</b>` : "";
  const boostMode = W ? L.find(m => R_BOOST.test(m)) : null;
  const bAttivo = R.boost ? (R.boost.startsWith("switch.") || R.boost.startsWith("input_boolean.") ? S[R.boost]?.state === "on" : false) : boostMode ? mAtt === boostMode : false;
  const boost = R.boost && S[R.boost] ? `<button class="btn ${bAttivo ? "warm" : ""}" data-act="cdBoost" data-id="${R.boost}">⚡ ${bAttivo ? t("Boost attivo", "Boost on") : "Boost"}</button>` : boostMode && ok(W) ? `<button class="btn ${bAttivo ? "warm" : ""}" data-act="cdWhM" data-id="${W}" data-v="${esc(bAttivo ? (modi.find(m => m !== boostMode) || boostMode) : boostMode)}">⚡ ${bAttivo ? t("Boost attivo", "Boost on") : "Boost"}</button>` : "";
  const modiSenzaBoost = modi.filter(m => m !== boostMode);
  const sceltaModi = W && modiSenzaBoost.length > 1 && ok(W) ? scelta(W, modiSenzaBoost, mAtt, "cdWhM", "cdWhMC") : R.acsModo && ok(R.acsModo) ? scelta(R.acsModo, attr(R.acsModo, "options"), S[R.acsModo].state, "cdSel", "cdSelC") : "";
  const stTxt = spento ? t("spenta", "off") : s.acs ? "🚿 " + t("in uso adesso", "in use now") : W && !ok(W) ? t("non raggiungibile", "unavailable") : t("pronta", "ready");
  return card("🚿 " + t("Acqua calda", "Hot water"), `
    <div class="cd1row"><div class="tx"><b>${t("Acqua calda sanitaria", "Domestic hot water")}</b><span class="${s.acs ? "cd1hot" : ""}">${stTxt}</span></div>
      ${puoOnOff ? `<button class="sw ${spento ? "" : "on"}" data-act="cdWhOn" data-id="${W}" aria-label="${t("Acqua calda", "Hot water")}"><i></i></button>` : ""}</div>
    <div class="cd1ac ${s.acs ? "on" : ""}">
      <div class="cd1at"><small>${t("Adesso", "Now")}</small><b>${cur != null ? fnum(cur, 0) + "°" : "—"}</b></div>
      ${set ? `<div class="cd1as"><small>${t("Voluta", "Target")}</small>${set}</div>` : ""}
    </div>
    ${sceltaModi ? `<div class="fl1">${t("Modalità", "Mode")}</div>${sceltaModi}` : ""}
    ${boost ? `<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">${boost}<span class="small muted">${t("acqua calda subito, per una volta", "hot water right away, just once")}</span></div>` : ""}`, { cls: s.acs ? "cd1acq on" : "cd1acq" });
}
function cardErrori() {
  const R = ruoli(), s = stato(R), M = manutenzione(R);
  const errHtml = s.err.length ? `<div class="stack">${s.err.map(e => `<button class="li cd1er" data-act="more" data-id="${e.id}"><span class="ic">${e.allarme ? "🚨" : "⚠️"}</span><div class="tx"><b>${e.cod ? `<span class="cd1cod">${esc(e.cod)}</span>` : ""}${esc(e.txt || t("Errore della caldaia", "Boiler error"))}</b><span>${e.extra ? esc(e.extra) + " · " : ""}${esc(new Date(S[e.id].last_changed).toLocaleString(LOC, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</span></div></button>`).join("")}</div>
      <p class="small muted" style="margin-top:8px">${t("Il significato preciso di ogni codice è nel libretto della caldaia.", "The exact meaning of each code is in the boiler manual.")}</p>`
    : `<div class="cd1ok">✅ ${R.errore || R.allarmi.length ? t("Nessun errore", "No errors") : t("L'integrazione non segnala errori", "The integration reports no error codes")}</div>`;
  const mcls = M.giorni == null ? "" : M.giorni < 0 ? "bad" : M.giorni <= preavviso() ? "warn" : "";
  const manut = `<div class="cd1mn ${mcls}">
      <span class="ic">🔧</span><div class="tx"><b>${M.data ? t("Prossima manutenzione", "Next service") + ": " + esc(dataTesto(M.data)) : M.testoInt ? esc(M.testoInt) : t("Manutenzione non annotata", "Service not recorded")}</b>
      <span>${M.giorni != null ? traGiorni(M.giorni) + (M.fonte === "int" ? " · " + t("dalla caldaia", "from the boiler") : "") : t("Annota l'ultima: ti ricordo la prossima negli Avvisi.", "Record the last one: I'll remind you of the next in Alerts.")}${M.ultima ? " · " + t("ultima", "last") + " " + esc(dataTesto(M.ultima)) : ""}</span>
      ${M.nota ? `<em>${esc(M.nota)}</em>` : ""}</div></div>
    ${M.chiede ? `<div class="cd1msg bad">🔧 ${t("La caldaia chiede la manutenzione.", "The boiler is asking for a service.")}</div>` : ""}
    ${isAdmin() ? `<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn sm" data-act="cdManut">✏️ ${t("Annota", "Record")}</button>${M.fonte === "mano" || !M.data ? `<button class="btn sm" data-act="cdFatta">✅ ${t("Fatta oggi", "Done today")}</button>` : ""}</div>` : ""}`;
  return card("⚠️ " + t("Errori e manutenzione", "Errors and service"), `${errHtml}<div class="fl1">🔧 ${t("Manutenzione", "Service")}</div>${manut}`, { cls: s.err.length ? "cd1ers ko" : "cd1ers" });
}

/* ---------- pompa di calore e caldaia (sistemi ibridi, 0.8.5.1) ---------- */
/* valori di partenza, tutti regolabili in ✏️ Sensori e comandi */
const PCS = () => +conf().pcs > 0 ? +conf().pcs : 10.69;    // kWh in un m³ di metano
const REND = () => +conf().rend > 0 ? +conf().rend / 100 : 0.95;
const COP7 = () => +conf().cop7 > 0 ? +conf().cop7 : 3.5;   // COP della pompa di calore con 7° fuori
/** prezzo dell'elettricità €/kWh: scritto qui, poi quello della pagina Energia, poi la configurazione Energia */
function prezzoEl() {
  if (+conf().prezzoEl > 0) return { v: +conf().prezzoEl, da: "mano" };
  const E = LAYOUT.energy || {}; if (E.prezzo != null && E.prezzo !== "" && +E.prezzo > 0) return { v: +E.prezzo, da: "energia" };
  const g = (prefs().energy_sources || []).find(x => x.type === "grid") || {}, f0 = (g.flow_from || [])[0] || {};
  const num = (n, ent) => n != null ? +n : ent && S[ent] ? val(ent) : null;
  const v = num(g.number_energy_price, g.entity_energy_price) ?? num(f0.number_energy_price, f0.entity_energy_price);
  return v > 0 ? { v, da: "energia" } : { v: null, da: null };
}
/** prezzo del gas per kWh: dal prezzo al m³ con i kWh in un m³ (regolabili) */
function prezzoGasKwh() {
  if (+conf().prezzoGasKwh > 0) return +conf().prezzoGasKwh;
  const g = gas(); if (g.prezzo == null) return null;
  return g.u === "kWh" ? g.prezzo : g.u === "MWh" ? g.prezzo / 1000 : g.u === "m³" ? g.prezzo / PCS() : null;
}
/** COP stimato con la temperatura esterna (cala di circa il 2,5% per grado sotto i 7°) */
const copA = T => Math.max(1.2, Math.min(6, COP7() * (1 + 0.025 * (T - 7))));
/** temperatura esterna: quella della caldaia, altrimenti il meteo */
function fuori(R) {
  if (R.esterna && val(R.esterna) != null) return val(R.esterna);
  const w = Object.keys(S).find(x => x.startsWith("weather.") && attr(x, "temperature") != null);
  return w ? +attr(w, "temperature") : null;
}
const statoPdc = (R, s) => s.pdc ? t("in funzione", "running") : s.pdc === false ? t("ferma", "off") : !R.pdc && !R.pdcW && !R.pdcClima ? t("stato non disponibile", "status not available") : t("non raggiungibile", "unavailable");
const SPIEGA_IB = () => ({ auto: t("Sceglie da sola chi scalda, in base alla temperatura esterna e ai prezzi impostati sulla caldaia.", "It picks who heats by itself, from the outdoor temperature and the prices set on the boiler."),
  hybrid: t("Sceglie da sola chi scalda, in base alla temperatura esterna e ai prezzi impostati sulla caldaia.", "It picks who heats by itself, from the outdoor temperature and the prices set on the boiler."),
  hp: t("Scalda solo la pompa di calore.", "Only the heat pump heats."), boiler: t("Scalda solo la caldaia, a gas.", "Only the gas boiler heats."),
  emergency: t("Solo la caldaia: serve se la pompa di calore ha un problema.", "Boiler only: for when the heat pump has a problem.") });
function spiegaIb(v) { const k = String(v || "").toLowerCase(), S2 = SPIEGA_IB();
  return /emerg/.test(k) ? S2.emergency : /\bhp\b|_hp|hp_|pump|pompa/.test(k.replace(/\s+/g, "_")) && !/boiler|caldaia/.test(k) ? S2.hp : /boiler|caldaia|gas/.test(k) ? S2.boiler : /auto|hybrid|ibrid/.test(k) ? S2.auto : ""; }
function cardIbrida() {
  const R = ruoli(), s = stato(R);
  if (!s.ibrida) return "";
  const kWh = v => v === undefined ? "…" : v == null ? "—" : fnum(v, v < 10 ? 1 : 0) + " kWh";
  const pE = prezzoEl().v, pG = prezzoGasKwh();
  /* chi lavora adesso */
  const gen = `<div class="cd1ib">
      <button class="cd1gen ${s.pdc ? "on" : ""}" ${R.pdc || R.pdcW || R.pdcClima ? `data-act="more" data-id="${R.pdc || R.pdcW || R.pdcClima}"` : ""}><span class="ic">♻️</span><span class="tx"><b>${t("Pompa di calore", "Heat pump")}</b><span>${statoPdc(R, s)}${s.pdc && R.pdcW && watt(R.pdcW) != null ? " · " + fnum(watt(R.pdcW) / 1000, 2) + " kW" : ""}${s.pdc && R.cop && val(R.cop) != null ? " · COP " + fnum(val(R.cop), 1) : ""}</span></span></button>
      <button class="cd1gen fi ${s.fiamma ? "on" : ""}" ${R.fiamma || R.mod ? `data-act="more" data-id="${R.fiamma || R.mod}"` : ""}><span class="ic">🔥</span><span class="tx"><b>${t("Caldaia", "Boiler")}</b><span>${s.fiamma ? t("fiamma accesa", "flame on") + (s.conMod ? " · " + Math.round(s.mod) + "%" : "") : s.fiamma === false ? t("fiamma spenta", "flame off") : t("non so", "unknown")}</span></span></button></div>`;
  /* chi può scaldare (select della modalità ibrida) */
  const modo = R.ibrido && ok(R.ibrido) ? `<div class="fl1">${t("Chi scalda", "Who heats")}</div>${scelta(R.ibrido, attr(R.ibrido, "options"), S[R.ibrido].state, "cdSel", "cdSelC")}
      ${spiegaIb(S[R.ibrido].state) ? `<p class="small muted" style="margin:8px 0 0;line-height:1.45">${spiegaIb(S[R.ibrido].state)}</p>` : ""}` : "";
  /* consumi: elettricità della pompa di calore e gas della caldaia */
  const el = [R.elCh, R.elAcs].filter(Boolean), gs = [R.gasCh, R.gasAcs].filter(Boolean);
  let cons = "";
  if (el.length || gs.length) {
    const sommaStati = L => { const v = L.map(val).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
    const per = [[t("Oggi", "Today"), el.length ? somma(el, "day") : null, gs.length ? somma(gs, "day") : null], [t("Questo mese", "This month"), el.length ? somma(el, "month") : null, gs.length ? somma(gs, "month") : null],
      ...(R.passato.el.length || R.passato.gas.length ? [[t("Mese scorso", "Last month"), sommaStati(R.passato.el), sommaStati(R.passato.gas)]] : [])];
    const costo = (e, g) => { const a = e != null && pE != null ? e * pE : null, b = g != null && pG != null ? g * pG : null; return a == null && b == null ? null : (a || 0) + (b || 0); };
    const [, eM, gM] = per[1], tot = (eM || 0) + (gM || 0);
    const qe = tot > 0 && eM !== undefined && gM !== undefined ? (eM || 0) / tot * 100 : null;
    cons = `<div class="fl1">${t("Energia usata per scaldare", "Energy used for heating")}</div>
      ${qe != null ? `<div class="cd1qt"><i class="e" style="width:${qe.toFixed(1)}%"></i><i class="g" style="width:${(100 - qe).toFixed(1)}%"></i></div>
      <div class="cd1qr"><span>⚡ ${t("elettricità", "electricity")} <b>${fnum(qe, 0)}%</b></span><span>🔥 gas <b>${fnum(100 - qe, 0)}%</b></span></div>` : ""}
      <div class="cd1per">${per.map(([n, e, g]) => `<div><small>${n}</small><b>⚡ ${kWh(e)}</b><b>🔥 ${kWh(g)}</b>${costo(e, g) != null && e !== undefined && g !== undefined ? `<span>${euro(costo(e, g))}</span>` : ""}</div>`).join("")}</div>
      <p class="small muted" style="margin:8px 0 0">${t("Dalla caldaia: elettricità della pompa di calore e gas, per riscaldamento e acqua calda.", "From the boiler: heat pump electricity and gas, for heating and hot water.")}</p>`;
  }
  /* quale conviene adesso: costo di un kWh di calore */
  const T = fuori(R);
  let conv = "";
  if (pE != null && pG != null && T != null) {
    const copV = s.pdc && R.cop && val(R.cop) > 0 ? val(R.cop) : copA(T), cHp = pE / copV, cG = pG / REND();
    const Tp = 7 + (pE * REND() / pG / COP7() - 1) / 0.025, hp = cHp <= cG;
    const soglia = Tp < -15 ? t("Con questi prezzi la pompa di calore conviene quasi sempre.", "With these prices the heat pump is almost always cheaper.") : Tp > 20 ? t("Con questi prezzi la caldaia conviene quasi sempre.", "With these prices the boiler is almost always cheaper.")
      : t(`Sotto circa ${fnum(Tp, 0)}° fuori conviene la caldaia, sopra la pompa di calore.`, `Below about ${fnum(Tp, 0)}° outside the boiler is cheaper, above it the heat pump.`);
    conv = `<div class="cd1cv ${hp ? "" : "g"}">${hp ? "♻️ " + t("Adesso conviene la pompa di calore", "Right now the heat pump is cheaper") : "🔥 " + t("Adesso conviene la caldaia", "Right now the boiler is cheaper")}:
      ${t("un kWh di calore costa circa", "a kWh of heat costs about")} <b>${euro3(hp ? cHp : cG)}</b> ${t("contro", "against")} ${euro3(hp ? cG : cHp)}${t(" con la " + (hp ? "caldaia" : "pompa di calore"), " with the " + (hp ? "boiler" : "heat pump"))}.
      <small>${soglia} ${t(`Stima con ${fnum(T, 0)}° fuori, COP ${fnum(copV, 1)} e caldaia al ${fnum(REND() * 100, 0)}%.`, `Estimate with ${fnum(T, 0)}° outside, COP ${fnum(copV, 1)} and boiler at ${fnum(REND() * 100, 0)}%.`)}${isAdmin() ? " " + t("I valori si cambiano in ✏️ Sensori e comandi.", "Change the values in ✏️ Sensors and controls.") : ""}</small></div>`;
  } else conv = `<p class="small muted" style="margin:12px 0 0;line-height:1.45">💡 ${t("Per sapere se adesso conviene la pompa di calore o la caldaia servono il prezzo dell'elettricità e quello del gas", "To know whether the heat pump or the boiler is cheaper right now I need the electricity and gas prices")}${isAdmin() ? t(": scrivili in ✏️ Sensori e comandi.", ": enter them in ✏️ Sensors and controls.") : "."}</p>`;
  return card("♻️ " + t("Pompa di calore e caldaia", "Heat pump and boiler"), `<div class="cd1ibw"><div>${gen}${modo}</div><div>${cons}${conv}</div></div>`, { cls: "span3 cd1ibc" });
}
/* 30 giorni o 12 mesi: scelta di questo dispositivo */
let VS = sGet("cdStor") === "anno" ? "anno" : "mese";
function cardGas() {
  const g = gas();
  if (!g.ids.length) return card("🔥 " + t("Consumi del gas", "Gas use"), `<p class="small muted" style="line-height:1.5">${t("Per vedere quanto gas usi aggiungi il contatore del gas nella configurazione Energia di Home Assistant (Impostazioni → Dashboard → Energia)", "To see your gas use add the gas meter to Home Assistant's Energy configuration (Settings → Dashboards → Energy)")}${isAdmin() ? t(", oppure scegline uno con ✏️ Modifica → Sensori.", ", or pick one with ✏️ Edit → Sensors.") : "."}</p>`, { cls: "span3" });
  const oggi = somma(g.ids, "day"), mese = somma(g.ids, "month");
  const [giorni, periodo] = VS === "anno" ? [365, "month"] : [30, "day"];
  const ora = new Date(), start = periodo === "month" ? new Date(ora.getFullYear(), ora.getMonth() - 11, 1) : new Date(ora.getFullYear(), ora.getMonth(), ora.getDate() - giorni + 1);
  const r = statistiche(g.ids, start, periodo, ["change"]);
  const punti = (() => { const m = {}; for (const id of g.ids) for (const p of (r?.[id] || [])) m[p.start] = (m[p.start] || 0) + (p.change || 0); return Object.entries(m).map(([x, v]) => ({ x: +x, v: Math.max(0, v) })); })();
  const tot = punti.reduce((a, q) => a + q.v, 0), cost = v => g.prezzo != null && v != null ? euro(v * g.prezzo) : null;
  const k = (n, v, c, cls = "") => `<div class="cd1g ${cls}"><small>${n}</small><b>${v === undefined ? "…" : qta(v, g.u)}</b>${c ? `<span>${c}</span>` : ""}</div>`;
  const media = mese != null ? mese / new Date().getDate() : null;
  return card("🔥 " + t("Consumi del gas", "Gas use"), `<div class="cd1gw">
    <div class="cd1gs">${k(t("Oggi", "Today"), oggi, cost(oggi))}${k(t("Questo mese", "This month"), mese, cost(mese))}${k(t("Media al giorno", "Daily average"), media, cost(media), "md")}
      ${g.prezzo != null ? `<div class="cd1g eu"><small>${VS === "anno" ? t("Ultimi 12 mesi", "Last 12 months") : t("Ultimi 30 giorni", "Last 30 days")}</small><b>${r === undefined ? "…" : euro(tot * g.prezzo)}</b><span>${r === undefined ? "" : qta(tot, g.u)}</span></div>` : ""}</div>
    <div class="cd1gc"><div class="seg" style="margin-bottom:10px">${[["mese", t("30 giorni", "30 days")], ["anno", t("12 mesi", "12 months")]].map(([x, n]) => `<button class="${VS === x ? "act" : ""}" data-act="cdStor" data-v="${x}">${n}</button>`).join("")}</div>
    ${r === undefined ? `<div class="small muted">${t("Carico…", "Loading…")}</div>` : barre([{ nome: t("Gas", "Gas"), colore: "#ff9f0a", valori: punti }], { u: g.u, periodo })}
    <div class="small muted" style="margin-top:8px">${g.prezzo != null ? t("Prezzo", "Price") + ": " + euro(g.prezzo) + "/" + esc(g.u) + " · " + (g.aMano ? t("scritto in ✏️ Sensori e comandi", "set in ✏️ Sensors and controls") : t("dalla configurazione Energia", "from the Energy configuration")) : (g.daEnergia ? t("Per il costo imposta il prezzo del gas nella configurazione Energia di Home Assistant", "For the cost set the gas price in Home Assistant's Energy configuration") : t("Dalle statistiche di Home Assistant", "From Home Assistant's statistics")) + (isAdmin() ? t(", oppure scrivilo in ✏️ Modifica → Sensori e comandi.", ", or enter it in ✏️ Edit → Sensors and controls.") : ".")}</div></div></div>`, { cls: "span3 cd1gas" });
}
ACT.cdStor = el => { VS = el.dataset.v; sSet("cdStor", VS); render(); };

function pagina() {
  const { D, nascosti } = trovaTutto(), ed = UI.edit && isAdmin();
  if (!D.length && modoTermo()) return paginaTermo();
  if (!D.length) return `<div class="g g3">${card("🔥 " + t("Caldaia", "Boiler"), `<p class="small muted" style="line-height:1.5">${t("Non trovo la caldaia in Home Assistant.", "I can't find the boiler in Home Assistant.")}${isAdmin() ? " " + t("Con ✏️ Modifica puoi aggiungerla scegliendo una sua entità qualsiasi.", "With ✏️ Edit you can add it by picking any of its entities.") : ""}</p>${ed ? `<button class="add1" data-act="cdAggiungi" style="margin-top:10px"><span>＋</span>${t("Aggiungi la caldaia", "Add the boiler")}</button>` : ""}`, { cls: "span3" })}</div>`;
  const modifica = ed ? `<section class="card span3 cd1e">
      <div class="ch"><h2>✏️ ${t("Scelte della caldaia", "Boiler settings")}</h2></div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" data-act="cdSens">🎛️ ${t("Sensori e comandi", "Sensors and controls")}</button>${isAdmin() ? `<button class="btn" data-act="cdManut">🔧 ${t("Manutenzione", "Service")}</button>` : ""}</div>
      <div class="fl1">${t("Dispositivi della caldaia", "Boiler devices")}</div>
      <div class="stack">${D.map(k => `<div class="li"><span class="ic">🔥</span><div class="tx"><b>${esc(nomeDev(k))}</b><span>${esc([DEVICES[k]?.maker, DEVICES[k]?.model].filter(Boolean).join(" ") || (trovaTutto().G[k] || []).length + " " + t("entità", "entities"))}</span></div><button class="btn sm bad" data-act="cdTogli" data-k="${esc(k)}">✕ ${t("Togli", "Remove")}</button></div>`).join("")}
        <button class="add1" data-act="cdAggiungi"><span>＋</span>${t("Aggiungi un dispositivo", "Add a device")}</button>
        <button class="add1" data-act="cdAggiungi" data-pdc="1"><span>♻️</span>${t("Aggiungi la pompa di calore collegata", "Add the connected heat pump")}</button></div>
      ${nascosti.length ? `<div class="fl1">👁 ${t("Tolti dalla pagina", "Removed from the page")} (${nascosti.length})</div><div class="stack">${nascosti.map(k => `<div class="li"><span class="ic">🙈</span><div class="tx"><b>${esc(nomeDev(k))}</b><span>${esc(DEVICES[k]?.model || k)}</span></div><button class="btn sm" data-act="cdRimetti" data-k="${esc(k)}">👁 ${t("Rimetti", "Restore")}</button></div>`).join("")}</div>` : ""}
      <p class="small muted" style="margin-top:12px">${t("I circuiti della caldaia escono dalla pagina Clima; i termostati delle stanze restano lì.", "The boiler circuits leave the Climate page; room thermostats stay there.")}</p>
      ${scelteComuni()}
    </section>` : "";
  const crono = cronoQui() ? cardCrono(termoCandidati()) : "";
  return `<div class="g g3 cd1">${cardScena()}${cardImpianto()}${cardRiscaldamento()}${cardAcqua()}${cardErrori()}${crono}${cardIbrida()}${cardGas()}${modifica}</div>`;
}

/* ---------- 🔥 caldaia «dal termostato» (0.8.30, #25 #24) ----------
   Per chi non ha la caldaia collegata a Home Assistant ma ha un termostato che scalda. Scelte in LAYOUT.caldaia:
   daTermo (false = pagina spenta), termo (termostati scelti; senza = quelli trovati da soli), impianto ("rad" | "pav"),
   cronoDove ("caldaia" | "clima" | "tutti"; senza = Caldaia se è «dal termostato», altrimenti Clima come prima). */
const pavimentoSi = () => conf().impianto === "pav";
const stufeClima = () => VISTE.stufeClima?.() || new Set();
/** termostati che possono scaldare (modalità «heat»), escluse le stufe a pellet che hanno la loro scheda */
const scaldanti = () => { const ST = stufeClima(); return idsDi("climate").filter(id => S[id] && !REG[id]?.hidden && !ST.has(id) && (attr(id, "hvac_modes") || []).includes("heat")); };
/** trovati da soli: scaldano soltanto (niente freddo, deumidifica o ventola: quelli sono condizionatori), misurano una stanza, non sono pompe di calore */
export function termoCandidati() {
  return scaldanti().filter(id => { const M = attr(id, "hvac_modes") || []; return !M.some(m => ["cool", "dry", "fan_only", "heat_cool"].includes(m)) && termostatoVero(id) && !isPdcPiatt(id); });
}
const termoScelti = () => Array.isArray(conf().termo) ? conf().termo.filter(id => S[id]) : termoCandidati();
/** la pagina è «dal termostato»: niente caldaia collegata, almeno un termostato, non spenta in ✏️ */
const modoTermo = () => { try { return !haCaldaia() && conf().daTermo !== false && termoScelti().length > 0; } catch { return false; } };
/** il termostato chiede calore? hvac_action se c'è, altrimenti temperatura sotto quella voluta in modalità caldo */
const SCALDA = ["heating", "preheating"];
const scaldaRiga = (st, a) => !a ? false : a.hvac_action != null ? SCALDA.includes(a.hvac_action) : ["heat", "auto"].includes(st) && a.current_temperature != null && a.temperature != null && +a.current_temperature < +a.temperature;
const scalda = id => ok(id) && scaldaRiga(S[id].state, S[id].attributes);
function statoTermo(L = termoScelti()) {
  const vivi = L.filter(ok), fiamma = vivi.length ? vivi.some(scalda) : null;
  return { fiamma, mod: fiamma ? 60 : 0, conMod: false, acs: false, ch: !!fiamma, pompa: !!fiamma, err: [], P: { p: null, s: soglie(), k: "nd" }, raggiungibile: vivi.length > 0, ibrida: false, pdc: null, termo: true };
}
/** dove si vede il cronotermostato */
const cronoDove = () => ["caldaia", "clima", "tutti"].includes(conf().cronoDove) ? conf().cronoDove : modoTermo() ? "caldaia" : "clima";
const cronoQui = () => cronoDove() !== "clima";
const listaCrono = () => modoTermo() ? termoScelti() : termoCandidati();
/* nel Clima (crono.js) la riga del programma sparisce per i termostati che la mostrano qui */
VISTE.cronoNascostoInClima = id => { try { return cronoDove() === "caldaia" && accesa() && (haCaldaia() || modoTermo()) && listaCrono().includes(id); } catch { return false; } };

/* ore di accensione: dalla cronologia di hvac_action degli ultimi 7 giorni (la caldaia è accesa se almeno un termostato chiede calore) */
function oreTermo(L) {
  if (!L.some(id => attr(id, "hvac_action") != null)) return null;
  const da = new Date(oggi0().getTime() - 6 * giorno);
  const r = cached("cdTermoH:" + L.join(",") + ":" + dataISO(oggi0()), 10 * 60e3, () => ws({ type: "history/history_during_period", start_time: da.toISOString(), entity_ids: L,
    minimal_response: false, no_attributes: false, significant_changes_only: false }).catch(() => ({})));
  if (r === undefined) return undefined;
  const I = [], ora = Date.now();
  for (const id of L) {
    let att = null, ini = null;
    for (const x of (r?.[id] || [])) {
      const ts = (x.lu ?? x.lc) * 1000; if (!ts) continue; if (x.a) att = x.a;
      const on = scaldaRiga(x.s, att);
      if (on && ini == null) ini = ts; else if (!on && ini != null) { I.push([ini, ts]); ini = null; }
    }
    if (ini != null) I.push([ini, scalda(id) ? ora : Math.max(ini, Date.parse(S[id]?.last_updated) || ora)]);
  }
  I.sort((a, b) => a[0] - b[0]);
  const U = []; for (const [a, b] of I) { const l = U[U.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else U.push([a, b]); }
  const giorni = Array.from({ length: 7 }, (_, i) => { const x = da.getTime() + i * giorno, y = x + giorno;
    return { x, v: U.reduce((t0, [a, b]) => t0 + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0) / 36e5 }; });
  return { giorni, oggi: giorni[6].v, sett: giorni.reduce((a, g) => a + g.v, 0) };
}
const oreTesto = h => { if (h == null) return "—"; const m = Math.round(h * 60); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""); };
const gr1 = v => v == null || isNaN(+v) ? "—" : fnum(+v, Math.abs(+v % 1) > .01 ? 1 : 0) + "°";

function cardScenaTermo() {
  const L = termoScelti(), s = statoTermo(L), ed = UI.edit && isAdmin(), O = oreTermo(L);
  const caldi = L.filter(scalda), primo = caldi[0] || L.find(ok) || L[0], A = S[primo]?.attributes || {};
  const tutti = L.filter(ok).every(id => S[id].state === "off") && L.some(ok);
  const tag = !s.raggiungibile ? ["bad", t("non raggiungibile", "unavailable")] : s.fiamma ? ["warn", t("fiamma accesa", "flame on")] : tutti ? ["", t("spenta", "off")] : ["", t("a riposo", "resting")];
  const dove = pavimentoSi() ? t("il pavimento", "the floor") : t("i termosifoni", "the radiators");
  const frase = !s.raggiungibile ? t("Il termostato non risponde a Home Assistant.", "The thermostat isn't responding to Home Assistant.")
    : s.fiamma ? "♨️ " + (caldi.length > 1 ? t(`${caldi.length} termostati chiedono calore: la caldaia scalda ${dove}`, `${caldi.length} thermostats are calling for heat: the boiler is heating ${dove}`) : t(`Il termostato chiede calore: la caldaia scalda ${dove}`, `The thermostat is calling for heat: the boiler is heating ${dove}`))
    : tutti ? "⏻ " + t("Termostati spenti: la caldaia non parte", "Thermostats off: the boiler won't start") : "💤 " + t("Casa in temperatura: la caldaia riposa", "Home is warm enough: the boiler is resting");
  return `<section class="card span2 cd1h ${s.raggiungibile ? "" : "ko"}">
    <div class="ch"><h2>🔥 ${esc(conf().nome || t("Caldaia", "Boiler"))} <span class="tag ${tag[0]}">${tag[1]}</span></h2><span class="small muted">🌡️ ${t("dal termostato", "from the thermostat")}</span></div>
    <div class="cd1in">
      <div class="cd1sc">${scena(s, { lcd: !s.raggiungibile ? "- - -" : A.current_temperature != null ? gr1(A.current_temperature) : s.fiamma ? "ON" : "– –", pav: pavimentoSi(), noAcs: true })}</div>
      <div class="cd1st">
        <div class="cd1f">${frase}</div>
        <div class="cd1ks">
          ${A.current_temperature != null ? tile("🌡️ " + t("In casa", "Indoors"), gr1(A.current_temperature), primo) : ""}
          ${A.temperature != null ? tile("🎯 " + t("Voluta", "Target"), gr1(A.temperature), primo) : ""}
          ${L.length > 1 ? tile("🔥 " + t("Chiedono calore", "Calling for heat"), `${caldi.length}/${L.length}`, null, caldi.length ? "on" : "") : ""}
          ${O ? tile("⏱ " + t("Accesa oggi", "On today"), oreTesto(O.oggi), null, s.fiamma ? "on" : "") : ""}
        </div>
        ${ed ? "" : `<p class="small muted" style="margin:10px 0 0;line-height:1.45">${t("Non ho la caldaia collegata: la disegno accesa quando il termostato chiede calore.", "The boiler isn't connected: I show it on when the thermostat calls for heat.")}</p>`}
      </div>
    </div></section>`;
}
function cardTermostati() {
  const L = termoScelti();
  return card("🌡️ " + t("Termostati", "Thermostats"), `<div class="stack">${L.map(id => { const a = S[id]?.attributes || {}, on = scalda(id), un = !ok(id), p = passoDi(id);
    const st = un ? t("non raggiungibile", "unavailable") : S[id].state === "off" ? t("spento", "off") : on ? t("chiede calore", "calling for heat") : t("a riposo", "idle");
    return `<div class="li cd1tm ${on ? "on" : ""}"><button class="cd1tmn" data-act="more" data-id="${id}"><span class="ic">${on ? "🔥" : "🌡️"}</span><span class="tx"><b>${esc(nm(id))}</b><span>${gr1(a.current_temperature)}${a.temperature != null ? " → " + gr1(a.temperature) : ""} · ${st}</span></span></button>
      ${a.temperature != null && !un && S[id].state !== "off" ? `<div class="cd1rg"><button class="step" data-act="cstep" data-id="${id}" data-d="-1" aria-label="−">−</button><span class="tgt">${gr1(a.temperature)}</span><button class="step" data-act="cstep" data-id="${id}" data-d="1" aria-label="+">+</button></div>` : ""}</div>`; }).join("")}</div>
    ${isAdmin() && !UI.edit ? `<p class="small muted" style="margin-top:10px">${t("Quali termostati accendono la caldaia si sceglie con ✏️ Modifica.", "Which thermostats start the boiler is chosen with ✏️ Edit.")}</p>` : ""}`);
}
function cardOre() {
  const O = oreTermo(termoScelti());
  if (O === null) return "";
  return card("⏱ " + t("Ore di riscaldamento", "Heating hours"), O === undefined ? `<div class="small muted">${t("Carico…", "Loading…")}</div>` : `
    <div class="cd1gs cd1or"><div class="cd1g"><small>${t("Oggi", "Today")}</small><b>${oreTesto(O.oggi)}</b></div><div class="cd1g"><small>${t("Ultimi 7 giorni", "Last 7 days")}</small><b>${oreTesto(O.sett)}</b></div></div>
    ${barre([{ nome: t("Caldaia accesa", "Boiler on"), colore: "#ff9f0a", valori: O.giorni.map(g => ({ x: g.x, v: Math.round(g.v * 100) / 100 })) }], { u: "h", periodo: "day", tocca: "cdOre" })}
    <p class="small muted" style="margin:8px 0 0;line-height:1.45">${t("Dalla cronologia di Home Assistant: conta il tempo in cui almeno un termostato chiedeva calore.", "From Home Assistant's history: it counts the time when at least one thermostat was calling for heat.")}</p>`, { cls: "cd1orc" });
}
/** il cronotermostato (crono.js) nella pagina della caldaia: stessi programmi, stesse automazioni */
function cardCrono(L) {
  const righe = L.map(rigaProgramma).filter(Boolean);
  if (!righe.length) return "";
  return card("📅 " + t("Cronotermostato", "Programmable thermostat"), `<div class="stack">${righe.join("")}</div>
    <p class="small muted" style="margin-top:10px;line-height:1.45">${t("Programmi per giorni e ore: Comfort, Eco e Notte. Tocca un termostato per cambiarli.", "Schedules by day and hour: Comfort, Eco and Night. Tap a thermostat to change them.")}${isAdmin() && cronoDove() === "caldaia" ? " " + t("Si vedono qui invece che nel Clima: lo cambi in ✏️.", "They show here instead of in Climate: change it in ✏️.") : ""}</p>`, { cls: "cd1crc" });
}
/** scelte che valgono per le due versioni della pagina: impianto e dove mostrare il cronotermostato */
function scelteComuni() {
  const imp = pavimentoSi() ? "pav" : "rad", dv = cronoDove();
  return `<div class="fl1">♨️ ${t("Impianto", "Heating system")}</div>
    <div class="seg">${[["rad", "▥ " + t("Radiatori", "Radiators")], ["pav", "▦ " + t("A pavimento", "Underfloor")]].map(([k, n]) => `<button class="${imp === k ? "act" : ""}" data-act="cdImp" data-v="${k}" aria-pressed="${imp === k}">${n}</button>`).join("")}</div>
    <p class="small muted" style="margin:6px 0 0">${t("Cambia il disegno e le frasi della pagina.", "It changes the drawing and the page's wording.")}</p>
    <div class="fl1">📅 ${t("Dove mostrare il cronotermostato", "Where to show the programmable thermostat")}</div>
    <div class="seg">${[["caldaia", "🔥 " + t("Caldaia", "Boiler")], ["clima", "🌡️ " + t("Clima", "Climate")], ["tutti", t("Tutti e due", "Both")]].map(([k, n]) => `<button class="${dv === k ? "act" : ""}" data-act="cdCrDove" data-v="${k}" aria-pressed="${dv === k}">${n}</button>`).join("")}</div>
    <p class="small muted" style="margin:6px 0 0">${t("Stessi programmi e stesse automazioni: cambia solo dove li vedi.", "Same schedules and same automations: only where you see them changes.")}</p>`;
}
function paginaTermo() {
  const ed = UI.edit && isAdmin(), L = termoScelti(), sc = new Set(L), g = gas();
  const modifica = ed ? `<section class="card span3 cd1e">
      <div class="ch"><h2>✏️ ${t("Scelte della caldaia", "Boiler settings")}</h2></div>
      <label class="li"><input type="checkbox" data-chg="cdTermoOn" checked><div class="tx"><b>🔥 ${t("Caldaia dal termostato", "Boiler from the thermostat")}</b><span>${t("La caldaia non è collegata a Home Assistant: la disegno accesa quando un termostato chiede calore. Togli la spunta per nascondere la pagina (la rimetti da Clima → ✏️ Modifica).", "The boiler isn't connected to Home Assistant: I show it on when a thermostat calls for heat. Untick to hide the page (bring it back from Climate → ✏️ Edit).")}</span></div></label>
      <div class="fl1">🌡️ ${t("Termostati che accendono la caldaia", "Thermostats that start the boiler")}</div>
      <div class="stack">${scaldanti().map(id => `<label class="li"><input type="checkbox" data-chg="cdTermo" data-id="${id}" ${sc.has(id) ? "checked" : ""}><div class="tx"><b>${esc(nm(id))}</b><span>${esc(AREAS[areaOf(id)]?.name || "")}${termoCandidati().includes(id) ? (AREAS[areaOf(id)] ? " · " : "") + "✨ " + t("trovato da solo", "found automatically") : ""}</span></div></label>`).join("")}</div>
      ${scelteComuni()}
      <button class="add1" data-act="cdAggiungi" style="margin-top:14px"><span>＋</span>${t("La mia caldaia è collegata a Home Assistant: aggiungila", "My boiler is connected to Home Assistant: add it")}</button>
    </section>` : "";
  return `<div class="g g3 cd1">${cardScenaTermo()}${cardTermostati()}${cardOre()}${cronoQui() ? cardCrono(L) : ""}${g.ids.length ? cardGas() : ""}${modifica}</div>`;
}
const salvaScelta = (fn, msg) => salvaC(fn, msg);
Object.assign(ACT, {
  cdImp: el => salvaScelta(C => { if (el.dataset.v === "pav") C.impianto = "pav"; else delete C.impianto; }, el.dataset.v === "pav" ? "▦ " + t("Impianto a pavimento", "Underfloor heating") : "▥ " + t("Radiatori", "Radiators")),
  cdCrDove: el => { const v = el.dataset.v, def = modoTermo() ? "caldaia" : "clima";
    salvaScelta(C => { if (v === def) delete C.cronoDove; else C.cronoDove = v; }, "📅 " + ({ caldaia: t("Cronotermostato nella Caldaia", "Programmable thermostat on Boiler"), clima: t("Cronotermostato nel Clima", "Programmable thermostat on Climate"), tutti: t("Cronotermostato in tutte e due", "Programmable thermostat on both") })[v]); },
});
CHG.cdTermoOn = el => { const on = el.checked;
  salvaC(C => { if (on) delete C.daTermo; else C.daTermo = false; }, on ? "🔥 " + t("Caldaia dal termostato", "Boiler from the thermostat") : "🙈 " + t("Pagina Caldaia nascosta: la rimetti da Clima → ✏️", "Boiler page hidden: bring it back from Climate → ✏️")); };
CHG.cdTermo = el => {
  const id = el.dataset.id, L = new Set(termoScelti()); if (el.checked) L.add(id); else L.delete(id);
  if (!L.size) { el.checked = true; return toast(t("Serve almeno un termostato", "At least one thermostat is needed"), true); }
  const auto = termoCandidati(), uguale = L.size === auto.length && auto.every(x => L.has(x));
  salvaC(C => { if (uguale) delete C.termo; else C.termo = scaldanti().filter(x => L.has(x)); });
};
/* nel Clima (✏️) un pulsante per riaccendere la pagina «dal termostato» */
VISTE.caldaiaTermoSpenta = () => { try { return isAdmin() && !haCaldaia() && conf().daTermo === false && termoScelti().length > 0; } catch { return false; } };
ACT.cdTermoRimetti = () => salvaC(C => { delete C.daTermo; }, "🔥 " + t("Caldaia dal termostato", "Boiler from the thermostat"));

/* ---------- ✏️ sensori e comandi ---------- */
const salvaC = (fn, msg) => cambia(l => { const C = l.caldaia = JSON.parse(JSON.stringify(l.caldaia || {})); fn(C); for (const k of ["sens", "manut"]) if (C[k] && !Object.keys(C[k]).length) delete C[k]; if (!Object.keys(C).length) delete l.caldaia; }, msg);
const dom = (...d) => id => d.includes(domain(id));
const RUOLI = () => [
  [t("Bruciatore e acqua", "Burner and water"), [["fiamma", "🔥 " + t("Fiamma (accesa/spenta)", "Flame (on/off)"), dom("binary_sensor", "sensor")], ["mod", "📶 " + t("Modulazione (%)", "Modulation (%)"), dom("sensor")],
    ["mandata", "↗ " + t("Temperatura di mandata", "Flow temperature"), dom("sensor")], ["ritorno", "↙ " + t("Temperatura di ritorno", "Return temperature"), dom("sensor")], ["pompa", "🔄 " + t("Pompa (in funzione sì/no)", "Pump (running yes/no)"), dom("binary_sensor")]]],
  [t("Riscaldamento", "Heating"), [["interruttore", "⏻ " + t("Riscaldamento acceso/spento", "Heating on/off"), dom("switch", "input_boolean")], ["modo", "🗓️ " + t("Modalità (estate/inverno/auto)", "Mode (summer/winter/auto)"), dom("select", "input_select")],
    ["circuito", "♨️ " + t("Circuito del riscaldamento (clima)", "Heating circuit (climate)"), dom("climate")], ["setMandata", "🎯 " + t("Mandata impostata", "Flow set point"), dom("number", "input_number", "sensor")], ["chOn", "♨️ " + t("Riscaldamento in funzione (sì/no)", "Heating active (yes/no)"), dom("binary_sensor")]]],
  [t("Acqua calda sanitaria", "Domestic hot water"), [["wh", "🚿 " + t("Acqua calda (water_heater)", "Hot water (water_heater)"), dom("water_heater")], ["acsTemp", "🌡️ " + t("Temperatura dell'acqua calda", "Hot water temperature"), dom("sensor")],
    ["acsSet", "🎯 " + t("Temperatura voluta", "Target temperature"), dom("number", "input_number", "sensor")], ["acsModo", "🌿 " + t("Modalità comfort/eco", "Comfort/eco mode"), dom("select", "input_select")],
    ["boost", "⚡ Boost", dom("switch", "button", "input_boolean", "input_button")], ["dhwOn", "🚿 " + t("Acqua calda in uso (sì/no)", "Hot water in use (yes/no)"), dom("binary_sensor")]]],
  [t("Pompa di calore collegata", "Connected heat pump"), [["pdc", "♻️ " + t("Pompa di calore in funzione (sì/no)", "Heat pump running (yes/no)"), dom("binary_sensor")], ["pdcW", "⚡ " + t("Potenza elettrica della pompa di calore", "Heat pump electric power"), dom("sensor")],
    ["pdcClima", "♻️ " + t("Pompa di calore (clima)", "Heat pump (climate)"), dom("climate")], ["ibrido", "⚖️ " + t("Chi scalda (modalità ibrida)", "Who heats (hybrid mode)"), dom("select", "input_select")], ["cop", "📈 COP", dom("sensor")],
    ["elCh", "⚡ " + t("Elettricità per il riscaldamento (kWh)", "Electricity for heating (kWh)"), dom("sensor")], ["elAcs", "⚡ " + t("Elettricità per l'acqua calda (kWh)", "Electricity for hot water (kWh)"), dom("sensor")],
    ["gasCh", "🔥 " + t("Gas per il riscaldamento (kWh)", "Gas for heating (kWh)"), dom("sensor")], ["gasAcs", "🔥 " + t("Gas per l'acqua calda (kWh)", "Gas for hot water (kWh)"), dom("sensor")]]],
  [t("Impianto, errori e gas", "System, errors and gas"), [["press", "⏲ " + t("Pressione dell'impianto", "System pressure"), dom("sensor")], ["esterna", "🌤️ " + t("Temperatura esterna della caldaia", "Boiler outdoor temperature"), dom("sensor")],
    ["errore", "⚠️ " + t("Codice di errore", "Error code"), dom("sensor")], ["manut", "🔧 " + t("Manutenzione (dall'integrazione)", "Service (from the integration)"), dom("sensor")], ["servizio", "🔧 " + t("Richiesta di manutenzione (sì/no)", "Service request (yes/no)"), dom("binary_sensor")],
    ["gas", "🔥 " + t("Contatore del gas", "Gas meter"), dom("sensor")]]],
];
const valoreDi = id => id && S[id] ? (ok(id) ? esc(S[id].state) + (unit(id) ? " " + esc(unit(id)) : "") : t("non raggiungibile", "unavailable")) : "—";
function schedaSensori() {
  const R = ruoli(), sc = conf().sens || {}, g = gas(R), s = soglie();
  const riga = (r, n) => { const id = r === "gas" ? (sc.gas === "none" ? null : g.ids[0] || null) : sc[r] === "none" ? null : R[r], man = !!sc[r];
    return `<button class="pk1 ${man ? "sel1" : ""}" data-act="cdRuolo" data-r="${r}"><span class="tx"><b>${n}</b><small>${id ? esc(S[id] ? nm(id) : id) + " · " + valoreDi(id) : t("nessuno", "none")}${man ? "" : " · ✨ " + t("automatico", "automatic")}${r === "gas" && !man && g.daEnergia ? " · " + t("configurazione Energia", "Energy configuration") : ""}</small></span><span class="st">›</span></button>`; };
  return `<div class="sh-head"><div><h3>🎛️ ${t("Sensori e comandi", "Sensors and controls")}</h3><div class="small muted">${t("Lascia «automatico» se va bene così.", "Leave «automatic» if it's fine.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome della caldaia", "Boiler name")}</span><input id="cd1n" type="text" value="${esc(BZ.cd1n ?? conf().nome ?? "")}" placeholder="${esc(trovaTutto().D.length === 1 ? nomeDev(trovaTutto().D[0]) : t("Caldaia", "Boiler"))}"></label>
    <label class="li" style="margin-top:12px"><input type="checkbox" data-chg="cdPdc" ${R.ibrida ? "checked" : ""}><div class="tx"><b>♻️ ${t("Ho una pompa di calore collegata alla caldaia", "I have a heat pump connected to the boiler")}</b><span>${t("Sistema ibrido: la pompa di calore e la caldaia scaldano la stessa casa. Se è un dispositivo a parte, aggiungilo con ＋ nella pagina o scegli qui sotto i suoi sensori.", "Hybrid system: heat pump and boiler heat the same home. If it's a separate device, add it with ＋ on the page or pick its sensors below.")}</span></div></label>
    ${RUOLI().filter(([, L]) => R.ibrida || L[0][0] !== "pdc").map(([tit, L]) => `<div class="fl1">${tit}</div><div class="pkl1">${L.map(([r, n]) => riga(r, n)).join("")}</div>`).join("")}
    ${R.ibrida ? `<div class="fl1">♻️ ${t("Conti della pompa di calore", "Heat pump numbers")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Servono per dire se adesso conviene la pompa di calore o la caldaia. Vuoti: uso i valori tra parentesi.", "Used to tell whether the heat pump or the boiler is cheaper right now. Empty: I use the values in brackets.")}</p>
    <div class="row" style="gap:10px;flex-wrap:wrap">
      ${prezzoEl().da !== "energia" ? `<label class="fld1" style="flex:1 1 140px;margin-top:0"><span>⚡ ${esc(simbolo())}/kWh</span><input id="cd1pe" type="text" inputmode="decimal" value="${esc(BZ.cd1pe ?? (conf().prezzoEl ?? ""))}" placeholder="${t("es. 0,28", "e.g. 0.28")}"></label>` : ""}
      ${gas(R).prezzo == null ? `<label class="fld1" style="flex:1 1 140px;margin-top:0"><span>🔥 ${esc(simbolo())}/kWh ${t("gas", "gas")}</span><input id="cd1pk" type="text" inputmode="decimal" value="${esc(BZ.cd1pk ?? (conf().prezzoGasKwh ?? ""))}" placeholder="${t("es. 0,10", "e.g. 0.10")}"></label>` : ""}
      <label class="fld1" style="flex:1 1 140px;margin-top:0"><span>${t("COP con 7° fuori", "COP at 7° outside")}</span><input id="cd1cop" type="text" inputmode="decimal" value="${esc(BZ.cd1cop ?? (conf().cop7 ?? ""))}" placeholder="(3,5)"><small>${t("dal libretto, «A7/W35»", "from the manual, «A7/W35»")}</small></label>
      <label class="fld1" style="flex:1 1 140px;margin-top:0"><span>${t("Rendimento caldaia %", "Boiler efficiency %")}</span><input id="cd1rd" type="number" min="50" max="110" step="1" value="${esc(BZ.cd1rd ?? (conf().rend ?? ""))}" placeholder="(95)"></label>
      ${gas(R).u === "m³" ? `<label class="fld1" style="flex:1 1 140px;margin-top:0"><span>${t("kWh in un m³ di gas", "kWh in one m³ of gas")}</span><input id="cd1pcs" type="text" inputmode="decimal" value="${esc(BZ.cd1pcs ?? (conf().pcs ?? ""))}" placeholder="(10,69)"><small>${t("è scritto in bolletta", "it's on your bill")}</small></label>` : ""}
      ${R.pdcW && !R.pdc ? `<label class="fld1" style="flex:1 1 140px;margin-top:0"><span>${t("Accesa sopra (W)", "On above (W)")}</span><input id="cd1sw" type="number" min="1" max="20000" step="10" value="${esc(BZ.cd1sw ?? (conf().pdcSoglia ?? ""))}" placeholder="(150)"></label>` : ""}
    </div>` : ""}
    <div class="fl1">🚨 ${t("Allarmi", "Alarms")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Sensori sì/no che segnalano un problema della caldaia. Togli la spunta a quelli che danno falsi allarmi; con ＋ ne aggiungi altri.", "Yes/no sensors that report a boiler problem. Untick the ones giving false alarms; add more with ＋.")}</p>
    <div class="stack">${[...new Set([...R.allarmiTrovati, ...(conf().allarmi || []).filter(x => S[x])])].map(x => `<label class="li"><input type="checkbox" data-chg="cdAll" data-id="${x}" ${(conf().noAllarmi || []).includes(x) ? "" : "checked"}><div class="tx"><b>${esc(pulisci(x))}</b><span>${valoreDi(x)}${(conf().allarmi || []).includes(x) ? " · " + t("aggiunto da te", "added by you") : ""}</span></div></label>`).join("") || `<div class="small muted">${t("Nessun allarme trovato.", "No alarm found.")}</div>`}
      <button class="add1" data-act="cdAllAdd"><span>＋</span>${t("Aggiungi un allarme", "Add an alarm")}</button></div>
    <div class="fl1">⏲ ${t("Avviso della pressione (bar)", "Pressure alert (bar)")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Fuori da questi valori la pagina e la Home ti avvisano. Il giusto per il tuo impianto è scritto sul libretto della caldaia.", "Outside these values the page and Home warn you. The right range for your system is in the boiler manual.")}${R.press && bar(R.press) != null ? ` <b>${t("Adesso", "Now")}: ${fnum(bar(R.press), 1)} bar</b>` : ""}</p>
    <div class="row" style="gap:10px"><label class="fld1" style="flex:1;margin-top:0"><span>${t("Sotto", "Below")}</span><input id="cd1pmin" type="number" step="0.1" min="0" max="6" value="${esc(BZ.cd1pmin ?? conf().pmin ?? "")}" placeholder="${fnum(s.min, 1)}"></label>
      <label class="fld1" style="flex:1;margin-top:0"><span>${t("Sopra", "Above")}</span><input id="cd1pmax" type="number" step="0.1" min="0" max="6" value="${esc(BZ.cd1pmax ?? conf().pmax ?? "")}" placeholder="${fnum(s.max, 1)}"></label></div>
    ${g.ids.length && !(g.prezzo != null && !g.aMano) ? `<div class="fl1">💶 ${t("Prezzo del gas", "Gas price")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Per vedere quanto spendi. Se lo metti nella configurazione Energia di Home Assistant vale quello e questo campo sparisce.", "To see what you spend. If you set it in Home Assistant's Energy configuration, that one is used and this field disappears.")}</p>
    <label class="fld1" style="margin-top:0"><span>${esc(simbolo())}/${esc(g.u)}</span><input id="cd1pg" type="text" inputmode="decimal" value="${esc(BZ.cd1pg ?? (conf().prezzoGas != null ? String(conf().prezzoGas).replace(".", IT ? "," : ".") : ""))}" placeholder="${t("es. 1,05", "e.g. 1.05")}"></label>` : ""}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="cdSalva">💾 ${t("Salva", "Save")}</button></div>
    <p class="small muted" style="margin-top:12px">${t("Le scelte valgono per tutta la casa e solo nella plancia.", "Choices apply to the whole home and only in the dashboard.")}</p>`;
}
function schedaManut() {
  const m = conf().manut || {}, ogni = +(BZ.ogni ?? m.ogni ?? 12);
  const ult = BZ.cd1u ?? m.ultima ?? "", calc = daISO(ult) ? dataISO(piuMesi(daISO(ult), ogni)) : "";
  return `<div class="sh-head"><div><h3>🔧 ${t("Manutenzione della caldaia", "Boiler service")}</h3><div class="small muted">${t("Ti ricordo la prossima negli Avvisi della Home, qualche giorno prima (lo scegli qui sotto).", "I'll remind you of the next one in the Home Alerts, a few days ahead (choose below).")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Ultima manutenzione", "Last service")}</span><input id="cd1u" type="date" value="${esc(ult)}" max="${dataISO(oggi0())}"></label>
    <div class="fl1">${t("Ogni quanto", "How often")}</div>
    <div class="row" style="gap:10px;align-items:flex-end;flex-wrap:wrap"><div class="seg">${[[12, t("Ogni anno", "Every year")], [24, t("Ogni 2 anni", "Every 2 years")]].map(([k, n]) => `<button class="${ogni === k ? "act" : ""}" data-act="cdOgni" data-v="${k}">${n}</button>`).join("")}</div>
      <label class="fld1" style="margin-top:0;width:130px"><span>${t("Mesi", "Months")}</span><input id="cd1og" type="number" min="1" max="120" step="1" value="${ogni}"></label></div>
    <label class="fld1"><span>${t("Prossima (vuota: la calcolo io)", "Next (empty: I work it out)")}</span><input id="cd1p" type="date" value="${esc(BZ.cd1p ?? m.prossima ?? "")}" placeholder="${esc(calc)}">${calc && !(BZ.cd1p ?? m.prossima) ? `<small>${t("Calcolata", "Worked out")}: ${esc(dataTesto(daISO(calc)))}</small>` : ""}</label>
    <label class="fld1"><span>${t("Avvisami quanti giorni prima", "Remind me how many days before")}</span><input id="cd1pv" type="number" min="1" max="365" step="1" value="${esc(BZ.cd1pv ?? preavviso())}"><small>${t("Da quel giorno il promemoria compare negli Avvisi e nella scheda della Home.", "From that day the reminder shows in Alerts and on the Home card.")}</small></label>
    <label class="fld1"><span>${t("Nota", "Note")}</span><input id="cd1nt" type="text" maxlength="120" value="${esc(BZ.cd1nt ?? m.nota ?? "")}" placeholder="${t("es. ditta della manutenzione, analisi dei fumi", "e.g. service company, flue gas test")}"></label>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="cdManSalva">💾 ${t("Salva", "Save")}</button><button class="btn" data-act="cdFatta">✅ ${t("Fatta oggi", "Done today")}</button>
      ${conf().manut ? `<button class="btn bad" data-act="cdManVia">🗑 ${t("Cancella", "Clear")}</button>` : ""}</div>`;
}

/* ---------- azioni ---------- */
let BZ = {};
document.addEventListener("input", e => {
  if (["cd1n", "cd1pmin", "cd1pmax", "cd1u", "cd1p", "cd1nt", "cd1pg", "cd1pv", "cd1pe", "cd1pk", "cd1cop", "cd1rd", "cd1pcs", "cd1sw"].includes(e.target.id)) { BZ[e.target.id] = e.target.value; if (e.target.id === "cd1u") render(); }
  if (e.target.id === "cd1og") { const v = Math.round(+e.target.value); if (v >= 1 && v <= 120) { BZ.ogni = v; render(); } }
});
const mesiTesto = n => n % 12 === 0 ? (n === 12 ? t("un anno", "a year") : t(`${n / 12} anni`, `${n / 12} years`)) : n === 1 ? t("un mese", "a month") : t(`${n} mesi`, `${n} months`);
const svcNum = (id, v) => svc(domain(id), "set_value", { value: v }, { entity_id: id });
Object.assign(ACT, {
  cdNum: el => {
    const id = el.dataset.id, s = passoDi(id), mn = attr(id, "min"), mx = attr(id, "max");
    let v = Math.round(((val(id) ?? 0) + s * +el.dataset.d) * 100) / 100;
    if (mn != null) v = Math.max(+mn, v); if (mx != null) v = Math.min(+mx, v);
    svcNum(id, v);
  },
  cdWhT: el => {
    const id = el.dataset.id, a = S[id].attributes, s = passoDi(id);
    let v = Math.round(((+a.temperature || 0) + s * +el.dataset.d) * 10) / 10;
    if (a.min_temp != null) v = Math.max(+a.min_temp, v); if (a.max_temp != null) v = Math.min(+a.max_temp, v);
    svc("water_heater", "set_temperature", { temperature: v }, { entity_id: id });
  },
  cdWhM: el => svc("water_heater", "set_operation_mode", { operation_mode: el.dataset.v }, { entity_id: el.dataset.id }).then(() => toast("🚿 " + nomeModo(el.dataset.v)[1])).catch(() => {}),
  cdWhOn: el => {
    const id = el.dataset.id, sf = +(attr(id, "supported_features") || 0), L = attr(id, "operation_list") || [], spento = S[id].state === "off" || /^off$/i.test(String(attr(id, "operation_mode")));
    if (sf & 8) return svc("water_heater", spento ? "turn_on" : "turn_off", {}, { entity_id: id });
    const off = L.find(m => /^off$/i.test(m)), su = L.find(m => !/^off$/i.test(m) && !R_BOOST.test(m));
    svc("water_heater", "set_operation_mode", { operation_mode: spento ? su : off }, { entity_id: id });
  },
  cdSel: el => svc(domain(el.dataset.id), "select_option", { option: el.dataset.v }, { entity_id: el.dataset.id }).then(() => toast("✓ " + nomeModo(el.dataset.v)[1])).catch(() => {}),
  cdPreset: el => svc("climate", "set_preset_mode", { preset_mode: el.dataset.v }, { entity_id: el.dataset.id }),
  cdBoost: el => {
    const id = el.dataset.id, d = domain(id);
    const p = d === "button" || d === "input_button" ? svc(d, "press", {}, { entity_id: id }) : svc(d, "toggle", {}, { entity_id: id });
    p.then(() => toast("⚡ Boost")).catch(() => {});
  },
  cdSens: () => { BZ = {}; openSheet(schedaSensori); },
  cdRuolo: el => {
    const r = el.dataset.r, ruolo = RUOLI().flatMap(x => x[1]).find(x => x[0] === r), { E } = trovaTutto();
    scegli({ titolo: ruolo[1], sotto: esc(nomeCaldaia()), filtro: id => ruolo[2](id) && (E.includes(id) || !REG[id]?.hidden), area: null, attuale: conf().sens?.[r] || "", nessuno: true,
      onPick: id => { salvaC(C => { C.sens = { ...(C.sens || {}) }; if (id) C.sens[r] = id; else delete C.sens[r]; }); setTimeout(() => openSheet(schedaSensori), 60); } });
  },
  cdSalva: () => {
    const n = document.getElementById("cd1n")?.value.trim(), pmin = document.getElementById("cd1pmin")?.value, pmax = document.getElementById("cd1pmax")?.value;
    const num = v => v === "" || v == null || isNaN(+v) ? null : Math.round(+v * 10) / 10;
    const pgEl = document.getElementById("cd1pg"), pg = pgEl ? parseFloat(String(pgEl.value).replace(",", ".")) : undefined;
    if (pgEl && pgEl.value.trim() && !(pg > 0)) return toast(t("Il prezzo del gas non è un numero valido", "The gas price isn't a valid number"), true);
    if (num(pmin) != null && num(pmax) != null && num(pmin) >= num(pmax)) return toast(t("La soglia bassa deve essere sotto quella alta", "The low threshold must be below the high one"), true);
    /* valori della pompa di calore: vuoto = predefinito */
    const dec = id => { const el = document.getElementById(id); if (!el) return undefined; const v = String(el.value).trim(); if (!v) return null; const x = parseFloat(v.replace(",", ".")); return x > 0 ? x : NaN; };
    const PDC = { prezzoEl: dec("cd1pe"), prezzoGasKwh: dec("cd1pk"), cop7: dec("cd1cop"), rend: dec("cd1rd"), pcs: dec("cd1pcs"), pdcSoglia: dec("cd1sw") };
    if (Object.values(PDC).some(v => Number.isNaN(v))) return toast(t("Uno dei valori della pompa di calore non è un numero valido", "One of the heat pump values isn't a valid number"), true);
    closeSheet();
    salvaC(C => { for (const [k, v] of Object.entries(PDC)) { if (v === undefined) continue; if (v == null) delete C[k]; else C[k] = Math.round(v * 10000) / 10000; }
      if (n) C.nome = n; else delete C.nome; if (num(pmin) != null) C.pmin = num(pmin); else delete C.pmin; if (num(pmax) != null) C.pmax = num(pmax); else delete C.pmax;
      if (pgEl) { if (pg > 0) C.prezzoGas = Math.round(pg * 10000) / 10000; else delete C.prezzoGas; } }, "💾 " + (n || nomeCaldaia()));
  },
  cdAggiungi: el => scegli({ titolo: el?.dataset?.pdc ? "♻️ " + t("Pompa di calore collegata alla caldaia", "Heat pump connected to the boiler") : "＋ " + t("Dispositivo della caldaia", "Boiler device"), sotto: t("Scegli una sua entità qualsiasi: aggiungo tutto il dispositivo.", "Pick any of its entities: I add the whole device."),
    filtro: id => /^(sensor|binary_sensor|water_heater|climate|switch|select|number)\./.test(id) && !REG[id]?.hidden && !trovaTutto().E.includes(id), auto: false,
    onPick: id => { if (!id || !S[id]) return; const k = REG[id]?.device || id; const pdc = !!el?.dataset?.pdc; salvaC(C => { C.extra = [...new Set([...(C.extra || []), id])]; if (pdc) { C.pdcSi = true; delete C.pdcNo; } C.tolti = (C.tolti || []).filter(x => x !== k); if (!C.tolti.length) delete C.tolti; }, "＋ " + nomeDev(k)); } }),
  cdTogli: el => { const k = el.dataset.k; salvaC(C => { C.tolti = [...new Set([...(C.tolti || []), k])]; C.extra = (C.extra || []).filter(id => (REG[id]?.device || id) !== k); if (!C.extra.length) delete C.extra; }, "✕ " + nomeDev(k)); },
  cdRimetti: el => { const k = el.dataset.k; salvaC(C => { C.tolti = (C.tolti || []).filter(x => x !== k); if (!C.tolti.length) delete C.tolti; }, "👁 " + nomeDev(k)); },
  cdManut: () => { BZ = {}; openSheet(schedaManut); },
  cdAllAdd: () => scegli({ titolo: "＋ " + t("Allarme della caldaia", "Boiler alarm"), sotto: t("Un sensore sì/no che si accende quando c'è un problema.", "A yes/no sensor that turns on when there's a problem."),
    filtro: id => id.startsWith("binary_sensor.") && !ruoli().allarmi.includes(id), auto: false,
    onPick: id => { if (id && S[id]) salvaC(C => { C.allarmi = [...new Set([...(C.allarmi || []), id])]; C.noAllarmi = (C.noAllarmi || []).filter(x => x !== id); if (!C.noAllarmi.length) delete C.noAllarmi; }, "＋ " + nm(id)); setTimeout(() => openSheet(schedaSensori), 60); } }),
  cdOgni: el => { BZ.ogni = +el.dataset.v; const f = document.getElementById("cd1og"); if (f) f.value = BZ.ogni; render(); },
  cdManSalva: () => {
    const u = document.getElementById("cd1u")?.value || "", p = document.getElementById("cd1p")?.value || "", nota = (document.getElementById("cd1nt")?.value || "").trim(), ogni = +(BZ.ogni ?? conf().manut?.ogni ?? 12);
    const pv = Math.round(+(document.getElementById("cd1pv")?.value ?? preavviso()));
    if (!u && !p) return toast(t("Scrivi almeno una data", "Enter at least one date"), true);
    closeSheet();
    salvaC(C => { C.manut = { ...(u ? { ultima: u } : {}), ...(p ? { prossima: p } : {}), ogni, ...(nota ? { nota } : {}) }; if (pv > 0 && pv !== 30) C.preavviso = pv; else delete C.preavviso; }, "🔧 " + t("Manutenzione annotata", "Service recorded"));
  },
  cdFatta: () => {
    const nota = (document.getElementById("cd1nt")?.value ?? conf().manut?.nota ?? "").trim(), ogni = +(BZ.ogni ?? conf().manut?.ogni ?? 12);
    const pvEl = document.getElementById("cd1pv"), pv = pvEl ? Math.round(+pvEl.value) : null;
    if (UI.sheet) closeSheet();
    salvaC(C => { C.manut = { ultima: dataISO(oggi0()), ogni, ...(nota ? { nota } : {}) }; if (pv != null) { if (pv > 0 && pv !== 30) C.preavviso = pv; else delete C.preavviso; } }, "✅ " + t("Manutenzione fatta oggi: la prossima tra ", "Service done today: next one in ") + mesiTesto(ogni));
  },
  cdManVia: () => { closeSheet(); salvaC(C => { delete C.manut; }, "🗑 " + t("Manutenzione cancellata", "Service cleared")); },
});
/* allarme spuntato o no: si salva subito */
CHG.cdAll = el => { const id = el.dataset.id, on = el.checked; salvaC(C => { const L = new Set(C.noAllarmi || []); if (on) L.delete(id); else L.add(id); if (L.size) C.noAllarmi = [...L]; else delete C.noAllarmi; }); };
/* «ho una pompa di calore»: si salva subito e il foglio si ridisegna */
CHG.cdPdc = el => { const on = el.checked; salvaC(C => { if (on) { delete C.pdcNo; C.pdcSi = true; } else { delete C.pdcSi; C.pdcNo = true; } }); setTimeout(() => openSheet(schedaSensori), 60); };
CHG.cdSelC = el => svc(domain(el.dataset.id), "select_option", { option: el.value }, { entity_id: el.dataset.id });
CHG.cdWhMC = el => svc("water_heater", "set_operation_mode", { operation_mode: el.value }, { entity_id: el.dataset.id });
CHG.cdPresetC = el => svc("climate", "set_preset_mode", { preset_mode: el.value }, { entity_id: el.dataset.id });

/* ---------- pagina, Home, collegamenti con le altre pagine ---------- */
export function haCaldaia() { try { return trovaTutto().D.length > 0; } catch { return false; } }
const accesa = () => LAYOUT.pages?.caldaia !== false && utenteCfg().pages?.caldaia !== false;
/** problemi da segnalare: errori, pressione fuori range, manutenzione scaduta o vicina */
function problemi() {
  const R = ruoli(), s = stato(R), M = manutenzione(R);
  return { s, M, err: s.err, press: s.P.k === "bassa" || s.P.k === "alta", manut: M.giorni != null && M.giorni <= preavviso(), scaduta: (M.giorni != null && M.giorni < 0) || M.chiede };
}
function homeCard() {
  const R = ruoli(), { s, M, err, press, manut, scaduta } = problemi();
  const W = R.wh && S[R.wh] ? R.wh : null, acs = W && attr(W, "current_temperature") != null ? +attr(W, "current_temperature") : R.acsTemp ? val(R.acsTemp) : null;
  const titolo = !s.raggiungibile ? t("Non raggiungibile", "Unavailable") : s.pdc && s.fiamma ? t("Pompa di calore e fiamma", "Heat pump and flame") : s.pdc ? t("Pompa di calore accesa", "Heat pump on") + (R.pdcW && watt(R.pdcW) != null ? " · " + fnum(watt(R.pdcW) / 1000, 1) + " kW" : "") : s.fiamma ? (s.acs ? t("Fiamma accesa · acqua calda", "Flame on · hot water") : t("Fiamma accesa", "Flame on") + (s.conMod ? " · " + Math.round(s.mod) + "%" : "")) : s.fiamma === false ? t("Fiamma spenta", "Flame off") : t("Caldaia", "Boiler");
  const righe = [acs != null ? `🚿 ${fnum(acs, 0)}° ${t("acqua calda", "hot water")}` : "", s.P.p != null ? `⏲ ${fnum(s.P.p, 1)} bar` : "", R.mandata && val(R.mandata) != null && (s.fiamma || s.pdc) ? `↗ ${fnum(val(R.mandata), 0)}°` : ""].filter(Boolean);
  const tags = [...err.slice(0, 2).map(e => `<span class="tag bad">${e.allarme ? "🚨" : "⚠️"} ${esc(e.cod ? e.cod + (e.txt ? " · " + e.txt : "") : e.txt || t("errore", "error"))}</span>`),
    press ? `<span class="tag bad">⏲ ${s.P.k === "bassa" ? t("pressione bassa", "low pressure") : t("pressione alta", "high pressure")}</span>` : "",
    manut || M.chiede ? `<span class="tag ${scaduta ? "bad" : "warn"}">🔧 ${M.chiede && !manut ? t("chiede la manutenzione", "asks for a service") : t("manutenzione", "service") + " " + traGiorni(M.giorni)}</span>` : ""].filter(Boolean);
  return card("🔥 " + t("Caldaia", "Boiler"), `<button class="cd1hb ${err.length || press || !s.raggiungibile ? "bad" : s.fiamma || s.pdc ? "on" : ""}" data-act="go" data-id="caldaia">
      <span class="cd1hs">${scena(s, { cls: "xs", lcd: lcd(R, s) })}</span><div class="tx"><b>${titolo}</b><span>${righe.join(" · ")}</span></div><span class="st">›</span></button>
    ${tags.length ? `<div class="cd1ht">${tags.join("")}</div>` : `<div class="small muted" style="margin-top:8px">✅ ${t("Nessun allarme", "No alarms")}</div>`}`, { link: [t("Tutto", "All"), "caldaia"] });
}
HOME_EXTRA.caldaia = { title: () => t("Caldaia", "Boiler"), render: homeCard, show: () => haCaldaia() && accesa() };
/** promemoria negli Avvisi della Home: manutenzione vicina o scaduta (avvisi.js) */
VISTE.caldaiaAvvisi = () => {
  if (!haCaldaia() || !accesa()) return [];
  const { M, manut } = problemi(); if (!manut && !M.chiede) return [];
  return [{ k: "cd:manut:" + (M.data ? dataISO(M.data) : "chiede") + (M.giorni != null && M.giorni < 0 ? ":scaduta" : ""), ic: "🔧", b: t("Manutenzione della caldaia", "Boiler service"),
    s: M.data ? esc(dataTesto(M.data)) + " · " + traGiorni(M.giorni) : t("la caldaia la chiede", "the boiler is asking for it"), go: "caldaia", cls: M.giorni != null && M.giorni < 0 ? "alert" : "" }];
};
/* i circuiti della caldaia escono dalla pagina Clima (e dalle stanze) finché questa pagina è accesa; i termostati veri restano */
let circ = { t: 0, l: null, p: null, s: new Set() };
function circuiti() {
  const n = performance.now();
  if (n - circ.t > 1000 || circ.l !== LAYOUT.caldaia || circ.p !== LAYOUT.pages) {
    let s = new Set();
    try { if (accesa() && haCaldaia()) { const c = ruoli().circuito; s = new Set(trovaTutto().E.filter(x => x.startsWith("climate.") && !termostatoVero(x))); if (c) s.add(c); } } catch {}
    circ = { t: n, l: LAYOUT.caldaia, p: LAYOUT.pages, s };
  }
  return circ.s;
}
DEFAULT_OFF.push(id => id.startsWith("climate.") && circuiti().has(id));
/** nella pagina Clima (✏️) un pulsante per aggiungere la caldaia quando non la trovo da solo */
VISTE.caldaiaTrovata = haCaldaia;

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("La caldaia: fiamma, pressione, acqua calda, errori e manutenzione. Anche con la pompa di calore collegata (sistemi ibridi).", "Your boiler: flame, pressure, hot water, errors and service. Also with a connected heat pump (hybrid systems)."),
  serve: t("La caldaia collegata a Home Assistant: integrazione della marca (Ariston, Vaillant, Viessmann, Bosch…), OpenTherm o ebusd, oppure uno scaldabagno.", "Your boiler connected to Home Assistant: its brand's integration (Ariston, Vaillant, Viessmann, Bosch…), OpenTherm or ebusd, or a water heater."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps.")], link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]], scegli: ["cdAggiungi", t("Ce l'ho già: scegli la caldaia", "I have one: pick the boiler")] };
page("caldaia", { richiede: RICHIEDE, title: t("Caldaia", "Boiler"), short: t("Caldaia", "Boiler"), icon: "🔥", order: 21, editable: true,
  show: () => haCaldaia() || (conf().extra || []).length > 0 || modoTermo(), badge: () => { try { const p = problemi(); return p.err.length > 0 || p.press || p.scaduta; } catch { return false; } }, render: pagina });
