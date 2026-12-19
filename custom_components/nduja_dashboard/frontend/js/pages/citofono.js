/* 🔔 Citofono (0.8.22): una pagina per ogni citofono o videocampanello, con tutto quello che la sua integrazione offre.
   - Riconoscimento (per tutti, niente nomi di entità fissi): un dispositivo è un citofono se ha un event.* «doorbell», un binary_sensor
     del campanello (chiave di traduzione, tipo o nome: campanello, doorbell, ding, ring, visitor…), oppure è di un'integrazione fatta
     solo per i citofoni (EZVIZ HP7, DoorBird), oppure di un'integrazione di telecamere (EZVIZ, Ring, Reolink, UniFi Protect, Nest, Tapo,
     Hikvision, Dahua, Netatmo…) con un modello da citofono (Doorbell, HP7, DB1, VTO, DS-KV…) e una telecamera.
     Le entità del dispositivo si dividono da sole per ruolo (ruolo()): dalla chiave di traduzione (tk) per le integrazioni conosciute,
     poi da dominio, tipo, categoria e parole del nome (IT/EN).
   - Pagina: video (diretta col lettore di video.js + ultima istantanea), comandi di apertura col secondo tocco, stato, «Oggi»
     (cronologia della giornata da history/history_during_period, con i modi di apertura), impostazioni rapide, diagnostica (solo amministratori).
   - Quando suonano: il video si apre da solo a tutto schermo con i pulsanti di apertura sotto, sopra al salvaschermo, e si richiude dopo
     N secondi se nessuno lo tocca. Lo guardo io ogni 700 ms (anche col salvaschermo acceso la plancia non si ridisegna).
   - Fuori dalla pagina: scheda della Home (HOME_EXTRA.citofono) e avviso «cancello aperto da X minuti» (VISTE.citofonoAvvisi, avvisi.js).
   Scelte per tutta la casa (amministratori, ✏️): LAYOUT.citofono = {
     <device_id>: { nome, live, snap (camera.* | "none"), diretta: "subito" | "tocco", stopMin, sez: { entity_id: sezione }, nomi: { entity_id: etichetta },
                    extra: [entity_id di cancelli e serrature di altri dispositivi] },
     _opz: { apri: "tutti" | "admin" | "disp", disp: [{ id, nome }], popupSec, avvisoCancello (false = spento), cancelloMin },
     _agg: [device_id aggiunti a mano], _no: [device_id che non sono citofoni] }
   Scelte di questo dispositivo (sGet/sSet): citPopup ("0" = non aprire il video), citSuono ("1" = suono breve), citDisp (il suo id per «solo i
   dispositivi scelti»), citTab (citofono aperto). Mai aperture automatiche: i comandi partono solo dal secondo tocco di una persona. */
import { S, REG, DEVICES, AREAS, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, t, LOC, esc, nm, nmHA, ok, attr, card, page, render, sGet, sSet, toast,
  svc, ws, cached, uncache, isAdmin, memoGen, idsDi, idsDispositivo, deviceClass, domain, sicuro, openSheet, closeSheet, go, patch, ago, hhmm, durata,
  utenteCfg, myHA, linkIntegrazione, openings, fnum } from "../core.js";
import { cambia, scegli } from "../edit.js";
import { fotoCam } from "../video.js";
import { cosaVede } from "../camextra.js";

const MIN = 6e4;
const conf = () => LAYOUT.citofono || {};
const opz = () => conf()._opz || {};
const cdev = d => { const c = conf()[d]; return c && typeof c === "object" && !Array.isArray(c) ? c : {}; };
const num = (v, def, lo, hi) => { const n = Math.round(+v); return v != null && v !== "" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
/** secondi prima che il video dello squillo si richiuda (60 se non scegli, da 15 a 300) */
const popupSec = () => num(opz().popupSec, 60, 15, 300);
/** minuti di cancello aperto prima dell'avviso (5 se non scegli, da 1 a 240) */
const cancelloMin = () => num(opz().cancelloMin, 5, 1, 240);
/** minuti di diretta nella pagina senza tocchi prima di fermarla (5 se non scegli, da 1 a 60) */
const stopMin = d => num(cdev(d).stopMin, 5, 1, 60);

/* ================= riconoscimento ================= */
/* integrazioni fatte solo per citofoni e videocampanelli: basta una telecamera */
const PIATT_CITOFONO = ["ezviz_hp7", "doorbird"];
/* integrazioni di telecamere che hanno anche citofoni: serve un modello (o un nome) da citofono */
const PIATT_CAM = ["ezviz", "ring", "reolink", "unifiprotect", "nest", "google_nest", "tapo", "tapo_control", "hikvision", "hikvision_next", "dahua", "amcrest",
  "onvif", "netatmo", "aqara", "eufy_security", "blink", "aarlo", "arlo", "homekit_controller", "matter", "akuvox", "bticino", "comelit"];
const MODELLO = /doorbell|door\s*bell|video\s*door|citofon|intercom|campanell|\bhpd?\d\b|\bcp\d\b|\bdb\d\b|\bvto\d*|\bds-kv|doorbird|\bding\b/i;
/* chiavi di traduzione (tk) dei campanelli nelle integrazioni conosciute */
const TK_SUONO = ["doorbell_ringing", "doorbell", "ding", "visitor", "doorbell_ring", "ring", "chime", "doorbell_pressed", "call"];
const NOME_SUONO = /campanell|citofon|doorbell|door\s*bell|suonat|squill|visitor|visitator/i;
const NOME_DEBOLE = /\bding\b|\bring(ing)?\b|\bchime\b/i;
const testo = id => (REG[id]?.tk || "") + " " + id.split(".")[1] + " " + nmHA(id);
const camereDi = d => idsDispositivo(d).filter(x => x.startsWith("camera."));
/** è il campanello di un citofono? (binary_sensor o event) */
function suonoForte(id) {
  if (id.startsWith("event.")) return deviceClass(id) === "doorbell" || TK_SUONO.includes(REG[id]?.tk) || NOME_SUONO.test(testo(id));
  if (!id.startsWith("binary_sensor.") || REG[id]?.cat === "diagnostic" || REG[id]?.cat === "config") return false;
  if (["battery", "connectivity", "problem", "update", "power", "plug"].includes(deviceClass(id))) return false;
  return TK_SUONO.includes(REG[id]?.tk) || NOME_SUONO.test(testo(id));
}
const tutti = memoGen(() => {
  const no = new Set(conf()._no || []), trovati = new Set();
  for (const id of [...idsDi("event"), ...idsDi("binary_sensor")]) {
    const d = REG[id]?.device; if (!d || trovati.has(d) || DEVICES[d]?.disabled) continue;
    /* «ding», «ring», «chime» da soli sono parole troppo comuni: contano solo se il dispositivo ha anche una telecamera */
    if (suonoForte(id) || (NOME_DEBOLE.test(testo(id)) && camereDi(d).length && REG[id]?.cat == null && !["battery", "connectivity", "problem", "update"].includes(deviceClass(id)))) trovati.add(d);
  }
  const deboli = new Set();
  for (const id of idsDi("camera")) {
    const d = REG[id]?.device; if (!d || trovati.has(d) || DEVICES[d]?.disabled) continue;
    const pl = REG[id]?.platform, D = DEVICES[d] || {};
    if (PIATT_CITOFONO.includes(pl)) trovati.add(d);
    else if (PIATT_CAM.includes(pl) && MODELLO.test((D.model || "") + " " + (D.name || ""))) deboli.add(d);
  }
  /* lo stesso citofono con due integrazioni (per esempio l'EZVIZ HP7 sia con «ezviz_hp7» sia con «ezviz»): quello trovato solo dal modello
     non lo ripeto se c'è già un citofono vero con la stessa marca, lo stesso modello e la stessa stanza (si rimette con ＋ Aggiungi un citofono) */
  const firma = d => [DEVICES[d]?.maker, DEVICES[d]?.model, DEVICES[d]?.area].map(x => String(x || "").toLowerCase()).join("|");
  const forti = new Set([...trovati].map(firma));
  for (const d of deboli) if (!forti.has(firma(d))) trovati.add(d);
  for (const d of conf()._agg || []) if (DEVICES[d] && idsDispositivo(d).length) trovati.add(d);
  const L = [...trovati].filter(d => !no.has(d) && idsDispositivo(d).some(x => S[x]));
  return L.sort((a, b) => nomeCit(a).localeCompare(nomeCit(b), LOC));
});
/** i citofoni della casa (device_id), in ordine di nome */
export const citofoni = () => tutti();
/** nome del citofono: quello scelto, altrimenti quello del dispositivo senza il numero di serie tra parentesi */
export function nomeCit(d) {
  const c = cdev(d); if (c.nome) return c.nome;
  const n = String(DEVICES[d]?.name || "").replace(/\s*\([A-Z0-9][A-Z0-9_\-:.]{5,}\)\s*/gi, " ").trim();
  return n || t("Citofono", "Intercom");
}

/* ================= ruoli delle entità ================= */
/* ruolo → sezione della pagina: video (live/snap), comandi (apri), stato, imp (impostazioni), diag (diagnostica), nascosta.
   Gli eventi della giornata («Oggi») usano i ruoli suono, moto, persona, aperto, serratura, modo, apri. */
const TK = {
  /* EZVIZ HP7 / HPD7 (ezviz_hp7) */
  live: "live", last_snapshot: "snap", unlock_gate: "apri", unlock_door: "apri",
  doorbell_ringing: "suono", motion_trigger: "moto", smart_detection_alarm: "persona", intelligent_detection_alarm: "persona",
  gate_open: "aperto", unlock_lock: "serratura", unlock_rfid: "modo", unlock_face: "modo", unlock_palm: "modo", unlock_code: "modo", unlock_app: "modo",
  unlock_fingerprint: "modo", unlock_card: "modo", unlock_nfc: "modo", unlock_password: "modo", unlock_remote: "modo",
  feature_mute: "diag", feature_loitering: "diag", feature_stranger_detection: "diag", feature_human_detection: "diag",
  status: "online", last_alarm_time: "allarme", alarm_name: "tipoAllarme", seconds_last_trigger: "ultimoMoto",
  signal: "segnale", ssid: "privata", local_ip: "privata", wan_ip: "privata", ip: "privata", mac: "privata", version: "firmware", firmware: "firmware",
  upgrade_available: "aggiorna", mic_volume: "diag", name: "nascosta",
  chime_sound: "imp", dnd: "imp", privacy: "imp", defence: "imp", label_light: "imp", chime_pir: "imp", chime_volume: "imp", chime_ringtone: "imp", chime_pir_ringtone: "imp",
  /* Ring */
  ding: "suono", live_view: "live", last_recording: "snap", last_ding: "snap", last_motion: "snap", intercom_unlock: "modo", open_door: "apri",
  /* Reolink, UniFi Protect, DoorBird, Nest */
  visitor: "suono", doorbell: "suono", chime: "suono", person: "persona", face: "persona", package: "persona", vehicle: "moto", animal: "moto",
  last_ring: "snap", relay: "apri", relay_1: "apri", relay_2: "apri",
};
const TK_DOM = { "sensor:motion": "nascosta", "event:motion": "moto", "binary_sensor:motion": "moto", "sensor:status": "online", "sensor:name": "nascosta" };
const NO_APRI = /restart|reboot|riavv|reset|snapshot|istantan|update|aggiorn|identify|identif|ping|test|format|siren|sirena|light|luce|ir\b|cleanup|refresh|aggiorna/i;
const SI_APRI = /unlock|sblocc|\bapri|\bopen|relay|relè|\brele\b|cancell|\bgate\b|door|porta|portone|serratur|lock/i;
function ruoloAuto(id) {
  const d = domain(id), tk = REG[id]?.tk, cat = REG[id]?.cat, dc = deviceClass(id), tx = testo(id);
  if (tk && TK_DOM[d + ":" + tk]) return TK_DOM[d + ":" + tk];
  if (tk && TK[tk]) {
    const r = TK[tk];
    /* la stessa chiave in un altro dominio: per esempio «doorbell» su un pulsante della suoneria (Reolink) è un'impostazione */
    if (r === "suono" && !/^(binary_sensor|event)$/.test(d)) return /^(switch|number|select)$/.test(d) ? "imp" : "nascosta";
    if ((r === "live" || r === "snap") && d !== "camera") return "nascosta";
    if (r === "apri" && !/^(button|input_button|lock|cover|switch|script)$/.test(d)) return "nascosta";
    return r;
  }
  if (d === "camera") return /snapshot|istantan|last|ultim|recording|registraz|\bding\b|ring_?photo|foto/i.test(tx) ? "snap" : "live";
  if (d === "image") return "snap";   // l'ultima immagine del movimento o dello squillo (EZVIZ, Reolink…)
  if (d === "event") {
    if (dc === "doorbell" || NOME_SUONO.test(tx) || NOME_DEBOLE.test(tx)) return "suono";
    if (dc === "motion" || /motion|moviment/i.test(tx)) return "moto";
    if (/person|persona|human|umano|people|face|volto/i.test(tx)) return "persona";
    if (/unlock|sblocc|open|apert/i.test(tx)) return "modo";
    return "nascosta";
  }
  if (/^(button|input_button|script)$/.test(d)) return SI_APRI.test(tx) && !NO_APRI.test(tx) ? "apri" : cat ? "diag" : "nascosta";
  if (d === "lock") return "apri";
  if (d === "cover") return ["gate", "garage", "door"].includes(dc) || SI_APRI.test(tx) ? "apri" : "imp";
  if (d === "binary_sensor") {
    if (cat === "diagnostic" || cat === "config") return "diag";
    if (dc === "lock" || /serratur|\block\b/i.test(tx)) return "serratura";
    if (["door", "garage_door", "opening", "window"].includes(dc) || /cancell|\bgate\b|portone|\bopen\b|apert/i.test(tx)) return /unlock|sblocc/i.test(tx) ? "modo" : "aperto";
    if (/unlock|sblocc/i.test(tx)) return "modo";
    if (NOME_SUONO.test(tx) || NOME_DEBOLE.test(tx)) return "suono";
    if (/person|persona|human|umano|people|estrane|stranger|face|volto|intelligent|smart/i.test(tx)) return "persona";
    if (["motion", "occupancy", "presence", "moving"].includes(dc) || /motion|moviment|\bpir\b/i.test(tx)) return "moto";
    if (dc === "connectivity" || /online|connesso|connected/i.test(tx)) return "online";
    return "stato";
  }
  if (d === "sensor") {
    if (dc === "signal_strength" || /signal|rssi|segnale|wi-?fi.?(strength|quality)/i.test(tx)) return "segnale";
    if (/(^|[\s_])(ip|ipv4|ipv6|wan|lan|ssid|mac|bssid)([\s_]|$)|ip_address|indirizzo/i.test(tx)) return "privata";
    if (/firmware|software|version|versione/i.test(tx)) return "firmware";
    if (/upgrade|aggiornament/i.test(tx)) return "aggiorna";
    if (dc === "battery" || /batter|pila/i.test(tx)) return "batteria";
    if (cat === "diagnostic") return "diag";
    if (dc === "timestamp" && /alarm|allarm|ding|ring|event|evento|last|ultim/i.test(tx)) return "allarme";
    if (/alarm.?(type|name)|tipo.?allarm/i.test(tx)) return "tipoAllarme";
    if (/(^|[\s_])(status|stato)([\s_]|$)/i.test(tx) && isNaN(+S[id]?.state)) return "online";
    return cat ? "diag" : "stato";
  }
  if (d === "update") return "aggiorna";
  if (/^(switch|number|select|light|siren|input_boolean|input_number|input_select)$/.test(d)) return cat === "diagnostic" ? "diag" : "imp";
  return "nascosta";
}
const SEZ_DI = { live: "video", snap: "video", apri: "comandi", aperto: "stato", serratura: "stato", moto: "stato", persona: "stato", suono: "stato",
  online: "stato", allarme: "stato", batteria: "stato", stato: "stato", imp: "imp", segnale: "diag", firmware: "diag", aggiorna: "diag", diag: "diag",
  modo: "nascosta", tipoAllarme: "nascosta", ultimoMoto: "nascosta", privata: "nascosta", nascosta: "nascosta" };
export const SEZIONI = () => [["comandi", "🔓 " + t("Comandi", "Controls")], ["stato", "📍 " + t("Stato", "Status")], ["imp", "🎛️ " + t("Impostazioni", "Settings")],
  ["diag", "🩺 " + t("Diagnostica", "Diagnostics")], ["nascosta", "🙈 " + t("Nascosta", "Hidden")]];
const ruoli = memoGen(() => new Map());
export function ruolo(id) { const M = ruoli(); if (!M.has(id)) M.set(id, ruoloAuto(id)); return M.get(id); }
/** sezione di un'entità del citofono: quella scelta in ✏️, altrimenti quella del ruolo */
const sezioneAuto = id => SEZ_DI[ruolo(id)] || "nascosta";
function sezione(d, id) { const s = cdev(d).sez?.[id]; return s && SEZIONI().some(([k]) => k === s) && ruolo(id) !== "live" && ruolo(id) !== "snap" ? s : sezioneAuto(id); }
/* le immagini (image.*) si vedono solo come istantanea, non nelle sezioni */
/** entità del dispositivo (con stato) più quelle aggiunte a mano da altri dispositivi */
const proprie = d => idsDispositivo(d).filter(x => S[x]);
const aggiunte = d => (cdev(d).extra || []).filter(x => S[x]);
const entita = d => [...new Set([...proprie(d), ...aggiunte(d)])];
const inSez = (d, s) => entita(d).filter(id => (aggiunte(d).includes(id) && !proprie(d).includes(id) ? (cdev(d).sez?.[id] || "comandi") : sezione(d, id)) === s);
/** entità con uno di questi ruoli, meno quelle nascoste apposta in ✏️ */
const conRuolo = (d, ...R) => entita(d).filter(id => R.includes(ruolo(id)) && cdev(d).sez?.[id] !== "nascosta");
/** telecamera della diretta e dell'istantanea */
function camLive(d) {
  const c = cdev(d).live; if (c && S[c]) return c;
  const C = camereDi(d).filter(x => S[x]);
  return C.find(x => ruolo(x) === "live" && ok(x)) || C.find(x => ruolo(x) === "live") || C.find(ok) || C[0] || null;
}
function camSnap(d) {
  const c = cdev(d).snap; if (c === "none") return null; if (c && S[c]) return c;
  const C = camereDi(d).filter(x => S[x] && x !== camLive(d));
  return C.find(x => ruolo(x) === "snap") || idsDispositivo(d).find(x => x.startsWith("image.") && S[x] && attr(x, "entity_picture")) || null;
}
/** la diretta parte da sola aprendo la pagina? Per le telecamere a batteria (Ring, Blink, Arlo, eufy) di partenza no: si tocca ▶ */
const BATTERIA = ["ring", "blink", "aarlo", "arlo", "eufy_security", "eisenberg"];
const direttaSubito = d => { const v = cdev(d).diretta; if (v === "subito") return true; if (v === "tocco") return false; return !BATTERIA.includes(REG[camLive(d)]?.platform); };

/* ---------- nomi ---------- */
/** nome breve di un'entità del citofono: senza il nome del dispositivo davanti */
function breve(id, d) {
  const scelto = LAYOUT.names?.[id]; if (scelto) return scelto;
  let n = nmHA(id); const dn = DEVICES[REG[id]?.device]?.name;
  if (dn && n.toLowerCase().startsWith(dn.toLowerCase()) && n.length > dn.length + 1) n = n.slice(dn.length).trim();
  return n.charAt(0).toUpperCase() + n.slice(1);
}
const MODI = () => ({ rfid: t("con la tessera", "with the card"), card: t("con la tessera", "with the card"), nfc: t("con la tessera (NFC)", "with the card (NFC)"), face: t("col volto", "by face"),
  palm: t("col palmo", "by palm"), code: t("col codice", "with the code"), password: t("col codice", "with the code"), fingerprint: t("con l'impronta", "by fingerprint"),
  app: t("dall'app", "from the app"), remote: t("da remoto", "remotely"), intercom: t("dal citofono", "from the intercom") });
function modoDi(id) {
  const tk = REG[id]?.tk || "", tx = (tk + " " + testo(id)).toLowerCase(), M = MODI();
  for (const k of Object.keys(M)) if (new RegExp("(^|[^a-z])" + k + "([^a-z]|$)").test(tx)) return M[k];
  if (/tessera|badge/.test(tx)) return M.rfid; if (/volto/.test(tx)) return M.face; if (/palmo/.test(tx)) return M.palm; if (/codice|pin/.test(tx)) return M.code; if (/impront/.test(tx)) return M.fingerprint;
  return breve(id).replace(/^(sblocco|unlock)\s*/i, "").toLowerCase() || t("apertura", "unlock");
}
/** pulsante di apertura: etichetta, icona e messaggio dopo il comando */
function comando(d, id) {
  const tk = REG[id]?.tk, mio = cdev(d).nomi?.[id], dm = domain(id), dc = deviceClass(id), tx = testo(id);
  const cancelletto = tk === "unlock_door" || /cancellett|pedonal|wicket|\bdoor\b|porta(?!le)/i.test(tx) && !/garage/i.test(tx);
  const garage = dc === "garage" || /garage|basculant/i.test(tx), cancello = tk === "unlock_gate" || dc === "gate" || /cancello|\bgate\b|carrai/i.test(tx);
  const ic = garage ? "🚗" : cancello && !cancelletto ? "🚧" : dm === "lock" ? "🔐" : "🚪";
  const cosa = garage ? t("Garage", "Garage") : cancello && !cancelletto ? t("Cancello", "Gate") : tk === "unlock_door" || /cancellett/i.test(tx) ? t("Cancelletto", "Wicket gate") : null;
  const label = mio || (cosa ? t("Apri ", "Open ") + cosa.toLowerCase() : breve(id, d));
  const fatto = mio ? mio + " · " + t("fatto", "done") : cosa ? cosa + " " + t("aperto", "opened") : label + " · " + t("comando inviato", "command sent");
  return { id, ic, label, fatto };
}

/* ================= chi può aprire ================= */
const mioDisp = () => sGet("citDisp") || "";
const dispScelti = () => (opz().disp || []).filter(x => x && x.id);
/** questo dispositivo può vedere i pulsanti di apertura? */
export function puoAprire() {
  const m = opz().apri;
  if (m === "admin") return isAdmin();
  if (m === "disp") return !!mioDisp() && dispScelti().some(x => x.id === mioDisp());
  return true;
}
const NOME_DISP = () => { const u = navigator.userAgent; return /iPad/.test(u) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(u)) ? "iPad" : /iPhone/.test(u) ? "iPhone" : /Android/.test(u) ? (/Mobile/.test(u) ? t("Telefono Android", "Android phone") : t("Tablet Android", "Android tablet")) : /Mac/.test(u) ? "Mac" : "PC"; };

/* ================= comandi ================= */
const vibra = () => { try { navigator.vibrate?.(30); } catch {} };
async function esegui(d, id, cosa) {
  const dm = domain(id);
  if (dm === "button" || dm === "input_button") await svc(dm, "press", {}, { entity_id: id });
  else if (dm === "lock") await svc("lock", cosa === "chiudi" ? "lock" : cosa === "apri" && (+attr(id, "supported_features") & 1) && S[id].state === "unlocked" ? "open" : "unlock", {}, { entity_id: id });
  else if (dm === "cover") await svc("cover", cosa === "chiudi" ? "close_cover" : cosa === "stop" ? "stop_cover" : "open_cover", {}, { entity_id: id });
  else if (dm === "script") await svc("script", "turn_on", {}, { entity_id: id });
  else if (dm === "switch") await svc("switch", S[id].state === "on" && cosa !== "apri" ? "turn_off" : "turn_on", {}, { entity_id: id });
  setTimeout(() => uncache("cit:"), 4000);   // «Oggi» si aggiorna con l'apertura
}
/** pulsanti di apertura di un'entità: [[cosa, testo, icona, conferma?, principale?]] */
function pulsantiDi(d, id) {
  const c = comando(d, id), dm = domain(id), st = S[id]?.state;
  if (dm === "lock") return st === "locked" || st === "locking" ? [["apri", c.label.replace(/^🔐\s*/, ""), c.ic, true, true]] : [["chiudi", t("Chiudi", "Lock"), "🔒", false, true], ...((+attr(id, "supported_features") & 1) ? [["apri", t("Apri", "Open"), "🔓", true, false]] : [])];
  if (dm === "cover") return [["apri", t("Apri", "Open"), "▲", true, true], ["stop", t("Ferma", "Stop"), "■", false, false], ["chiudi", t("Chiudi", "Close"), "▼", false, false]];
  return [["apri", c.label, c.ic, true, true]];
}
function bottoni(d, big = true) {
  if (!puoAprire()) return "";
  const L = inSez(d, "comandi"); if (!L.length) return "";
  return `<div class="ct1cm ${big ? "big" : ""}">${L.map(id => {
    const c = comando(d, id), dis = S[id]?.state === "unavailable" ? "disabled" : "";
    return pulsantiDi(d, id).map(([cosa, tx, ic, conf, pri]) => `<button class="ct1b ${pri ? "pri" : ""} ${cosa}" data-act="citApri" data-dev="${d}" data-id="${id}" data-v="${cosa}" data-c="${conf ? 1 : 0}" ${dis}>
      <span class="ic" aria-hidden="true">${ic}</span><span class="tx">${esc(domain(id) === "cover" || domain(id) === "lock" ? (pri && cosa === "apri" ? c.label : tx) : tx)}</span></button>`).join(""); }).join("")}</div>`;
}
ACT.citApri = async el => {
  const d = el.dataset.dev, id = el.dataset.id, cosa = el.dataset.v;
  if (!puoAprire() || !S[id]) return;
  const c = comando(d, id);
  if (el.dataset.c === "1" && !sicuro(el, t("Tocca ancora: ", "Tap again: ") + c.label)) return;
  vibra();
  try { await esegui(d, id, cosa); toast(cosa === "chiudi" ? "🔒 " + c.label.replace(/^(apri|open)\s*/i, "") + " · " + t("chiudo", "closing") : cosa === "stop" ? "■ " + t("Fermo", "Stopping") : "🔓 " + c.fatto); }
  catch { /* svc ha già detto cosa non va (o serve il codice) */ }
};

/* ================= stato ================= */
const ON = id => S[id]?.state === "on";
const quandoTesto = ms => { const d = new Date(ms), oggi = new Date().toDateString() === d.toDateString(), ieri = new Date(Date.now() - 864e5).toDateString() === d.toDateString();
  return (oggi ? t("oggi alle ", "today at ") : ieri ? t("ieri alle ", "yesterday at ") : d.toLocaleDateString(LOC, { day: "numeric", month: "short" }) + " " + t("alle ", "at ")) + hhmm(d); };
const daQuando = id => ago(S[id].last_changed).replace(t(" fa", " ago"), "");
const ALLARMI = () => [[/smart|intelligent|human|person|umano|persona/i, t("rilevamento intelligente", "smart detection")], [/motion|pir|moviment/i, t("movimento", "motion")],
  [/ring|call|doorbell|chiamat|squill/i, t("squillo", "ring")], [/tamper|manomiss/i, t("manomissione", "tampering")], [/stranger|estrane/i, t("estraneo", "stranger")], [/loiter|sosta/i, t("sosta", "loitering")]];
const tipoAllarmeTesto = v => { for (const [re, n] of ALLARMI()) if (re.test(v)) return n; return v; };
const ONLINE = /^(online|on|connected|connesso|ok|1|true|idle|normal|normale|ready|attivo)$/i;
/** ultimo movimento: dalla cronologia di oggi, dai «secondi dall'ultimo movimento», altrimenti da quando il sensore è cambiato */
function ultimoMovimento(d) {
  let best = 0;
  const E = storiaGiorno(d, 0); if (Array.isArray(E)) for (const e of E) if (e.k === "moto" && e.t > best) best = e.t;
  for (const id of conRuolo(d, "ultimoMoto")) { const v = +S[id]?.state; if (ok(id) && Number.isFinite(v)) best = Math.max(best, new Date(S[id].last_updated || S[id].last_changed).getTime() - v * 1000); }
  for (const id of conRuolo(d, "moto")) if (ok(id) && id.startsWith("binary_sensor.") && S[id].state === "off") best = Math.max(best, new Date(S[id].last_changed).getTime());
  return best || null;
}
/** righe in evidenza: non disturbare, privacy, suono spento, muto */
function avvertenze(d) {
  const R = [];
  for (const id of entita(d)) {
    const tk = REG[id]?.tk || "", tx = testo(id); if (!ok(id) || sezione(d, id) === "nascosta") continue;
    if ((tk === "dnd" || /non.?disturb|do.?not.?disturb|\bdnd\b/i.test(tx)) && ON(id)) R.push(["🔕", t("Non disturbare attivo: il campanello non suona", "Do not disturb on: the bell doesn't ring"), id]);
    else if ((tk === "privacy" || /privacy/i.test(tx)) && ON(id) && /^(switch|binary_sensor|input_boolean)\./.test(id)) R.push(["🙈", t("Privacy attiva: la telecamera non riprende", "Privacy on: the camera isn't recording"), id]);
    else if ((tk === "chime_sound" || /suono.?campanell|chime.?(sound|enabled)|doorbell.?(sound|chime)/i.test(tx)) && /^switch\./.test(id) && S[id].state === "off") R.push(["🔕", t("Suono del campanello spento", "Doorbell sound off"), id]);
    else if ((tk === "feature_mute" || /(^|\s)(muto|mute)(\s|$)/i.test(breve(id, d))) && ON(id)) R.push(["🔇", t("Il citofono è muto", "The intercom is muted"), id]);
  }
  return R;
}
const riga = (ic, tit, sub, cls = "", id = "") => `<div class="li ct1r ${cls}" ${id ? `data-act="more" data-id="${id}" role="button"` : ""}><span class="ic">${ic}</span><div class="tx"><b>${tit}</b>${sub ? `<span>${sub}</span>` : ""}</div></div>`;
function statoTesto(id) {
  const s = S[id]; if (!ok(id)) return t("non disponibile", "unavailable");
  const dm = domain(id);
  if (dm === "binary_sensor") return s.state === "on" ? t("sì", "yes") : t("no", "no");
  if (deviceClass(id) === "timestamp") { const q = Date.parse(s.state); return isNaN(q) ? s.state : quandoTesto(q); }
  const v = +s.state, u = attr(id, "unit_of_measurement") || "";
  return (Number.isFinite(v) && s.state !== "" ? fnum(v, Math.abs(v) < 10 && v % 1 ? 1 : 0) : s.state) + (u ? " " + u : "");
}
function statoCard(d) {
  const R = [], usati = new Set(), S0 = inSez(d, "stato");
  for (const [ic, tx, id] of avvertenze(d)) R.push(riga(ic, esc(tx), "", "warn1", id));
  const ruoloIn = r => S0.filter(id => ruolo(id) === r);
  for (const id of ruoloIn("aperto")) { usati.add(id); const k = REG[id]?.tk === "gate_open" ? t("Cancello", "Gate") : breve(id, d);
    if (!ok(id)) R.push(riga("🚧", esc(k), t("non disponibile", "unavailable"), "", id));
    else R.push(riga(ON(id) ? "🚧" : "✅", esc(k) + ": " + (ON(id) ? t("aperto", "open") : t("chiuso", "closed")), ON(id) ? t("da ", "for ") + daQuando(id) : t("da ", "since ") + daQuando(id), ON(id) ? "on1" : "", id)); }
  for (const id of ruoloIn("serratura")) { usati.add(id); if (ok(id)) R.push(riga(ON(id) ? "🔓" : "🔒", t("Serratura: ", "Lock: ") + (ON(id) ? t("aperta", "open") : t("chiusa", "closed")), t("da ", "for ") + daQuando(id), ON(id) ? "on1" : "", id)); }
  const persone = ruoloIn("persona"); persone.forEach(id => usati.add(id));
  if (persone.some(ON)) R.push(riga("👤", t("Persona davanti al citofono", "Person at the intercom"), t("adesso", "now"), "on1", persone.find(ON)));
  const moti = ruoloIn("moto"); moti.forEach(id => usati.add(id));
  if (moti.some(ON)) R.push(riga("🏃", t("Movimento adesso", "Motion now"), "", "on1", moti.find(ON)));
  else if (moti.length || conRuolo(d, "ultimoMoto").length) { const u = ultimoMovimento(d); R.push(riga("🏃", t("Ultimo movimento", "Last motion"), u ? ago(new Date(u).toISOString()) + " · " + hhmm(u) : "—", "", moti[0] || "")); }
  const suoni = ruoloIn("suono"); suoni.forEach(id => usati.add(id));
  if (suoni.length) { const u = ultimoSquillo(d); R.push(riga("🔔", suoni.some(ON) ? t("Stanno suonando", "Ringing now") : t("Ultimo squillo", "Last ring"), suoni.some(ON) ? "" : u ? quandoTesto(u) : t("oggi nessuno", "none today"), suoni.some(ON) ? "on1" : "")); }
  for (const id of ruoloIn("online")) { usati.add(id); const on = ok(id) && (id.startsWith("binary_sensor.") ? ON(id) : ONLINE.test(String(S[id].state).trim()));
    R.push(riga(on ? "🟢" : "🔴", on ? t("Citofono in linea", "Intercom online") : t("Citofono non in linea", "Intercom offline"), on ? "" : (ok(id) ? esc(S[id].state) + " · " : "") + t("da ", "for ") + daQuando(id), on ? "" : "bad1", id)); }
  if (!ruoloIn("online").length) { const cam = camLive(d); if (cam && S[cam]?.state === "unavailable") R.push(riga("🔴", t("Telecamera non raggiungibile", "Camera unreachable"), t("da ", "for ") + daQuando(cam), "bad1", cam)); }
  for (const id of ruoloIn("allarme")) { usati.add(id); const q = Date.parse(S[id]?.state); if (isNaN(q)) continue;
    const tip = conRuolo(d, "tipoAllarme").find(ok); R.push(riga("⚠️", t("Ultimo allarme", "Last alarm"), quandoTesto(q) + (tip ? " · " + esc(tipoAllarmeTesto(S[tip].state)) : ""), "", id)); }
  for (const id of ruoloIn("batteria")) { usati.add(id); const v = +S[id]?.state; R.push(riga(v < 20 ? "🪫" : "🔋", t("Pila", "Battery"), ok(id) ? fnum(v, 0) + "%" : t("non disponibile", "unavailable"), v < 20 ? "warn1" : "", id)); }
  for (const id of aggiunte(d).filter(x => /^(cover|lock)\./.test(x) && !proprie(d).includes(x))) { const st = S[id].state, ap = APERTA.includes(st), nome = cdev(d).nomi?.[id] || breve(id);
    R.push(riga(id.startsWith("lock.") ? (ap ? "🔓" : "🔒") : ap ? "🚧" : "✅", esc(nome.replace(/^(apri|open)\s+/i, "")) + ": " + (!ok(id) ? t("non disponibile", "unavailable") : { open: t("aperto", "open"), opening: t("si apre…", "opening…"), closing: t("si chiude…", "closing…"), closed: t("chiuso", "closed"), locked: t("chiusa", "locked"), unlocked: t("aperta", "unlocked"), locking: t("si chiude…", "locking…"), unlocking: t("si apre…", "unlocking…") }[st] || st),
      ok(id) ? t("da ", "for ") + daQuando(id) : "", ap ? "on1" : "", id)); }
  for (const id of S0) if (!usati.has(id)) R.push(riga(id.startsWith("binary_sensor.") && ON(id) ? "🔴" : "•", esc(breve(id, d)), esc(statoTesto(id)), "", id));
  if (!R.length) return "";
  return card("📍 " + t("Stato", "Status"), `<div class="stack ct1st">${R.join("")}</div>`);
}

/* ================= oggi: cronologia della giornata ================= */
const mezzanotte = (giorniFa = 0) => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - giorniFa); return x; };
const RUOLI_OGGI = ["suono", "moto", "persona", "aperto", "serratura", "modo", "apri"];
const idsOggi = d => entita(d).filter(id => RUOLI_OGGI.includes(ruolo(id)) || (aggiunte(d).includes(id) && /^(lock|cover|button|input_button|switch|script)\./.test(id)))
  .filter(id => (cdev(d).sez?.[id] || "") !== "nascosta").sort();
/** eventi di un giorno (0 = oggi, 1 = ieri): undefined mentre li carico */
function storiaGiorno(d, giorno) {
  const ids = idsOggi(d); if (!ids.length) return [];
  const da = mezzanotte(giorno), a = giorno ? mezzanotte(giorno - 1) : null;
  return cached("cit:" + d + ":" + giorno + ":" + da.getTime() + ":" + ids.join(","), giorno ? 30 * MIN : 2 * MIN, () => ws({ type: "history/history_during_period", start_time: da.toISOString(),
    ...(a ? { end_time: a.toISOString() } : {}), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false })
    .then(r => eventi(d, r || {}, da.getTime(), a ? a.getTime() : Date.now())));
}
const tempo = x => x.lc != null ? x.lc * 1000 : x.lu != null ? x.lu * 1000 : Date.parse(x.last_changed || x.last_updated || "");
const APERTA = ["unlocked", "unlocking", "open", "opening"], CHIUSA = ["locked", "locking", "closed", "closing"];
/** dalle righe della cronologia agli eventi: { t, k: suono|moto|persona|apertura|cancello, ic, tx, sub, modi } */
export function eventi(d, R, da, a) {
  const E = [];
  for (const id of Object.keys(R)) {
    const rows = R[id] || [], dm = domain(id), r = aggiunte(d).includes(id) && !proprie(d).includes(id) ? (/^(lock|cover)$/.test(dm) ? "accesso" : "apri") : ruolo(id);
    let prima = null; const visti = new Set();
    rows.forEach((x, i) => {
      const s = x.s ?? x.state, q = tempo(x);
      /* event.* e button.*: lo stato è l'ora dell'evento (o dell'ultima pressione) */
      if (/^(event|button|input_button)$/.test(dm)) {
        const w = Date.parse(s); if (isNaN(w) || w < da || w > a + 5000 || visti.has(s)) return; visti.add(s);
        if (r === "suono") E.push({ t: w, k: "suono", ic: "🔔", tx: t("Hanno suonato", "Someone rang") });
        else if (r === "moto") E.push({ t: w, k: "moto", ic: "🏃", tx: t("Movimento", "Motion") });
        else if (r === "persona") E.push({ t: w, k: "persona", ic: "👤", tx: t("Persona", "Person") });
        else if (r === "modo") E.push({ t: w, k: "apertura", ic: "🔓", tx: t("Aperto", "Opened"), modi: [modoDi(id)] });
        else if (r === "apri") { const c = comando(d, id); E.push({ t: w, k: "apertura", ic: "🔓", tx: c.fatto.split(" · ")[0], modi: [t("da Home Assistant (plancia, app o automazione)", "from Home Assistant (dashboard, app or automation)")] }); }
        return;
      }
      if (i === 0 && q <= da + 1500) { prima = s; return; }   // lo stato a mezzanotte: non è un evento
      if (s === prima) return;
      const su = s === "on" && prima !== "on";
      if (r === "suono" && su) E.push({ t: q, k: "suono", ic: "🔔", tx: t("Hanno suonato", "Someone rang") });
      else if (r === "moto" && su) E.push({ t: q, k: "moto", ic: "🏃", tx: t("Movimento", "Motion") });
      else if (r === "persona" && su) E.push({ t: q, k: "persona", ic: "👤", tx: t("Rilevamento intelligente", "Smart detection") });
      else if (r === "modo" && su) E.push({ t: q, k: "apertura", ic: "🔓", tx: t("Aperto", "Opened"), modi: [modoDi(id)] });
      else if (r === "serratura" && su) E.push({ t: q, k: "apertura", ic: "🔓", tx: t("Serratura aperta", "Lock opened"), modi: [] });
      else if (r === "apri" && dm === "switch" && su) E.push({ t: q, k: "apertura", ic: "🔓", tx: comando(d, id).fatto.split(" · ")[0], modi: [] });
      else if (r === "apri" && dm === "script" && s === "on") E.push({ t: q, k: "apertura", ic: "🔓", tx: comando(d, id).fatto.split(" · ")[0], modi: [] });
      else if (r === "aperto" || ((r === "accesso" || r === "apri") && /^(lock|cover)$/.test(dm))) {
        const nome = REG[id]?.tk === "gate_open" ? t("Cancello", "Gate") : breve(id, d);
        const ap = dm === "binary_sensor" ? s === "on" : APERTA.includes(s), era = prima == null ? null : dm === "binary_sensor" ? prima === "on" : APERTA.includes(prima);
        if (ap && era !== true) E.push({ t: q, k: dm === "lock" ? "apertura" : "cancello", ic: dm === "lock" ? "🔓" : "🚧", tx: nome + " · " + (dm === "lock" ? t("aperta", "unlocked") : t("aperto", "open")), id, modi: [] });
        else if (!ap && era === true && (dm === "binary_sensor" ? s === "off" : CHIUSA.includes(s))) {
          const ultimo = [...E].reverse().find(e => e.id === id && e.k !== "chiuso");
          E.push({ t: q, k: "chiuso", ic: dm === "lock" ? "🔒" : "✅", tx: nome + " · " + (dm === "lock" ? t("chiusa", "locked") : t("chiuso", "closed")), id, sub: ultimo ? t("rimasto aperto ", "open for ") + durata((q - ultimo.t) / 1000) : "" });
        }
      }
      prima = s;
    });
  }
  E.sort((x, y) => x.t - y.t);
  /* un'apertura sola anche se la vedono più sensori (serratura + «sblocco con la tessera» + pulsante): li unisco se a meno di 30 s */
  const out = [];
  for (const e of E) {
    const p = out[out.length - 1];
    /* il cancello che si apre subito dopo (o subito prima) un'apertura è la stessa cosa: una riga sola */
    if (e.k === "cancello" && p?.k === "apertura" && e.t - p.t < 30e3) { if (!p.tx.toLowerCase().startsWith(e.tx.split(" · ")[0].toLowerCase())) p.modi = [...(p.modi || []), e.tx]; continue; }
    if (e.k === "apertura" && p?.k === "cancello" && e.t - p.t < 30e3) { out.pop(); out.push({ ...e, modi: [...(e.modi || []), ...(e.tx.toLowerCase().startsWith(p.tx.split(" · ")[0].toLowerCase()) ? [] : [p.tx])] }); continue; }
    if (e.k === "apertura" && p?.k === "apertura" && e.t - p.t < 30e3) {
      p.modi = [...new Set([...(p.modi || []), ...(e.modi || [])])];
      if (/serratura|lock opened/i.test(p.tx) && !/serratura|lock opened/i.test(e.tx)) p.tx = e.tx;
      continue;
    }
    out.push({ ...e });
  }
  return out;
}
/** ultimo squillo (ms): dalla cronologia di oggi, altrimenti dagli eventi e dai sensori */
function ultimoSquillo(d) {
  let best = 0;
  const E = storiaGiorno(d, 0); if (Array.isArray(E)) for (const e of E) if (e.k === "suono" && e.t > best) best = e.t;
  for (const id of conRuolo(d, "suono")) { const s = S[id]; if (!s) continue;
    const q = id.startsWith("event.") ? Date.parse(s.state) : s.state === "on" ? Date.parse(s.last_changed) : NaN; if (!isNaN(q) && q > best) best = q; }
  return best || null;
}
const V = { giorno: 0, filtro: "tutto", tutti: false, live: {}, stop: {}, ultimoTocco: Date.now() };
const FILTRI = () => [["tutto", t("Tutto", "All")], ["suono", "🔔 " + t("Squilli", "Rings")], ["aperture", "🔓 " + t("Aperture", "Openings")], ["moto", "🏃 " + t("Movimenti", "Motion")]];
const passa = (e, f) => f === "tutto" || (f === "suono" && e.k === "suono") || (f === "aperture" && ["apertura", "cancello", "chiuso"].includes(e.k)) || (f === "moto" && ["moto", "persona"].includes(e.k));
function contaTesto(E, d) {
  const n = k => E.filter(e => e.k === k).length, ap = n("apertura") || n("cancello");
  /* le aperture si contano solo se il citofono sa aprire o dire quando si apre */
  const apre = entita(d).some(id => ["apri", "aperto", "serratura", "modo"].includes(ruolo(id))) || aggiunte(d).length > 0;
  const P = [[n("suono"), t("squillo", "ring"), t("squilli", "rings")], [ap, t("apertura", "opening"), t("aperture", "openings")], [n("moto"), t("movimento", "motion"), t("movimenti", "motion events")], [n("persona"), t("persona", "person"), t("persone", "people")]];
  return P.filter(([c], i) => c || i === 0 || (i === 1 && apre)).map(([c, s, p]) => `<b>${c}</b> ${c === 1 ? s : p}`).join(" · ");
}
function oggiCard(d) {
  if (!idsOggi(d).length) return "";
  const E = storiaGiorno(d, V.giorno);
  const testa = `<div class="seg ct1g">${[[0, t("Oggi", "Today")], [1, t("Ieri", "Yesterday")]].map(([g, n]) => `<button class="${V.giorno === g ? "act" : ""}" data-act="citGiorno" data-v="${g}">${n}</button>`).join("")}</div>`;
  if (!Array.isArray(E)) return card("📅 " + t("Cosa è successo", "What happened"), `<div class="small muted">${t("Leggo la cronologia…", "Reading the history…")}</div>`, { right: testa });
  const L = E.filter(e => passa(e, V.filtro)).reverse(), max = V.tutti ? L.length : 30;
  const righe = L.slice(0, max).map(e => `<div class="ct1ev k-${e.k}"><time>${hhmm(e.t)}</time><span class="ic" aria-hidden="true">${e.ic}</span><div class="tx"><b>${esc(e.tx)}</b>${(e.modi || []).length || e.sub ? `<span>${esc([...(e.modi || []), e.sub].filter(Boolean).join(" · "))}</span>` : ""}</div></div>`).join("");
  return card("📅 " + t("Cosa è successo", "What happened"), `<p class="ct1sum">${V.giorno ? t("Ieri: ", "Yesterday: ") : t("Oggi: ", "Today: ")}${contaTesto(E, d)}</p>
    <div class="pkt1 ct1fl">${FILTRI().map(([k, n]) => `<button class="${V.filtro === k ? "act" : ""}" data-act="citFiltro" data-v="${k}">${n}</button>`).join("")}</div>
    ${L.length ? `<div class="ct1evs">${righe}</div>${L.length > max ? `<button class="btn sm ct1all" data-act="citTutti">${t("Mostra tutti", "Show all")} (${L.length})</button>` : ""}`
      : `<div class="empty">${V.filtro === "tutto" ? (V.giorno ? t("Ieri non è successo niente.", "Nothing happened yesterday.") : t("Oggi non è ancora successo niente.", "Nothing has happened yet today.")) : t("Niente di questo tipo.", "Nothing of this kind.")}</div>`}`, { right: testa });
}
Object.assign(ACT, {
  citGiorno: el => { V.giorno = +el.dataset.v; V.tutti = false; render(true); },
  citFiltro: el => { V.filtro = el.dataset.v; V.tutti = false; render(true); },
  citTutti: () => { V.tutti = true; render(true); },
  citDiag: () => { V.diag = !V.diag; render(true); },
});

/* ================= impostazioni rapide e diagnostica ================= */
function impRiga(d, id) {
  const dm = domain(id), n = esc(breve(id, d)), un = !ok(id);
  if (/^(switch|light|siren|input_boolean)$/.test(dm)) return `<div class="li ${un ? "dis" : ""}"><span class="ic">${icImp(id)}</span><div class="tx"><b>${n}</b><span>${un ? t("non disponibile", "unavailable") : ON(id) ? t("acceso", "on") : t("spento", "off")}</span></div>
    ${un ? "" : `<button class="sw ${ON(id) ? "on" : ""}" data-act="citSw" data-id="${id}" role="switch" aria-checked="${ON(id)}" aria-label="${n}"><i></i></button>`}</div>`;
  if (/^(number|input_number)$/.test(dm)) {
    const lo = +attr(id, "min") || 0, hi = attr(id, "max") != null ? +attr(id, "max") : 100, st = +attr(id, "step") || 1, v = +S[id]?.state, fuori = Number.isFinite(v) && (v < lo || v > hi);
    return `<div class="li ct1n ${un ? "dis" : ""}"><span class="ic">${icImp(id)}</span><div class="tx"><b>${n}</b><span>${un ? t("non disponibile", "unavailable") : fnum(v, st < 1 ? 1 : 0) + (attr(id, "unit_of_measurement") ? " " + esc(attr(id, "unit_of_measurement")) : "") + (fuori ? " · " + t("fuori scala", "out of range") + ` (${fnum(lo, 0)}–${fnum(hi, 0)})` : "")}</span>
      ${un ? "" : `<input type="range" min="${lo}" max="${hi}" step="${st}" value="${Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo))}" data-chg="citNum" data-id="${id}" aria-label="${n}">`}</div></div>`;
  }
  if (/^(select|input_select)$/.test(dm)) return `<div class="li ${un ? "dis" : ""}"><span class="ic">${icImp(id)}</span><div class="tx"><b>${n}</b></div>
    ${un ? `<span class="small muted">${t("non disponibile", "unavailable")}</span>` : `<select class="ct1sel" data-chg="citSel" data-id="${id}" aria-label="${n}">${(attr(id, "options") || []).map(o => `<option ${o === S[id].state ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`}</div>`;
  if (dm === "cover") return `<div class="li"><span class="ic">🪟</span><div class="tx"><b>${n}</b><span>${esc(S[id]?.state || "")}</span></div></div>`;
  return riga("•", n, esc(statoTesto(id)), "", id);
}
const icImp = id => { const tx = testo(id), tk = REG[id]?.tk;
  return tk === "dnd" || /disturb/i.test(tx) ? "🔕" : tk === "privacy" || /privacy/i.test(tx) ? "🙈" : /volume|vol\b/i.test(tx) ? "🔊" : /suoneria|ringtone|melod/i.test(tx) ? "🎵" : tk === "chime_sound" || /suono|chime|sound/i.test(tx) ? "🔔"
    : /luce|light|led|targhett/i.test(tx) ? "💡" : /allarm|defen|arm/i.test(tx) ? "🛡️" : /moviment|motion|pir/i.test(tx) ? "🏃" : /mic/i.test(tx) ? "🎙️" : "⚙️"; };
function impCard(d) {
  const L = inSez(d, "imp"); if (!L.length) return "";
  return card("🎛️ " + t("Impostazioni rapide", "Quick settings"), `<div class="stack">${L.map(id => impRiga(d, id)).join("")}</div>
    <p class="small muted ct1nt">${t("Cambiano subito il citofono. I cursori mandano il valore quando lasci.", "They change the intercom right away. Sliders send the value when you let go.")}</p>`, { cls: "ct1imp" });
}
ACT.citSw = el => { const id = el.dataset.id, era = ON(id); svc(domain(id), "toggle", {}, { entity_id: id }).then(() => toast((era ? "○ " : "● ") + breve(id) + ": " + (era ? t("spento", "off") : t("acceso", "on")))).catch(() => {}); };
CHG.citNum = el => { const id = el.dataset.id; svc(domain(id), "set_value", { value: +el.value }, { entity_id: id }).then(() => toast("🎛️ " + breve(id) + ": " + el.value)).catch(() => render()); };
CHG.citSel = el => { const id = el.dataset.id; svc(domain(id), "select_option", { option: el.value }, { entity_id: id }).then(() => toast("🎛️ " + breve(id) + ": " + el.value)).catch(() => render()); };
const dbm = v => Math.max(0, Math.min(100, Math.round((v + 90) * 2.5)));   // -90 dBm = 0 %, -50 dBm = 100 %
function diagCard(d) {
  if (!isAdmin()) return "";
  const L = inSez(d, "diag"); if (!L.length) return "";
  const righe = L.map(id => {
    const r = ruolo(id), n = esc(breve(id, d));
    if (r === "segnale" && ok(id)) { const v = +S[id].state, u = attr(id, "unit_of_measurement") || "", p = /dbm/i.test(u) || v < 0 ? dbm(v) : Math.max(0, Math.min(100, v));
      return `<div class="li"><span class="ic">📶</span><div class="tx"><b>${n}</b><span>${fnum(v, 0)} ${esc(u)}</span><div class="bar ${p < 35 ? "low" : ""}"><i style="width:${p}%"></i></div></div></div>`; }
    if (r === "aggiorna") { const on = ok(id) && (/^(on|yes|si|sì|true|1|available|disponibile)$/i.test(S[id].state)); return riga(on ? "⬆️" : "✅", n, on ? t("c'è un aggiornamento", "an update is available") : t("aggiornato", "up to date"), on ? "warn1" : "", id); }
    if (r === "firmware") return riga("💾", n, esc(statoTesto(id)), "", id);
    if (/^(switch|number|select|light|siren)\./.test(id)) return impRiga(d, id);
    return riga(id.startsWith("binary_sensor.") ? (ON(id) ? "●" : "○") : "•", n, esc(id.startsWith("binary_sensor.") ? (ON(id) ? t("attivo", "on") : t("spento", "off")) : statoTesto(id)), "", id);
  }).join("");
  /* aperta o chiusa la tengo io: il ridisegno della pagina toglierebbe l'attributo «open» */
  return `<details class="card ct1dg" ${V.diag ? "open" : ""}><summary data-act="citDiag"><h2>🩺 ${t("Diagnostica", "Diagnostics")}</h2><span class="small muted">${t("solo amministratori", "admins only")}</span></summary><div class="stack">${righe}</div></details>`;
}

/* ================= video ================= */
function videoCard(d) {
  const live = camLive(d), snap = camSnap(d), nome = nomeCit(d);
  if (!live && !snap) return "";
  /* la stessa diretta è già aperta nel video dello squillo: qui non ne apro una seconda (le dirette dal cloud ne reggono una) */
  const vivo = live && ((direttaSubito(d) && !V.stop[d]) || V.live[d]) && S[live]?.state !== "unavailable" && !(POP.el && POP.dev === d);
  const foto = x => x && attr(x, "entity_picture") ? `<img src="${esc(fotoCam(x))}" alt="" loading="lazy">` : `<span class="ct1nf">📷</span>`;
  const allarme = conRuolo(d, "allarme").map(id => Date.parse(S[id]?.state)).filter(x => !isNaN(x)).sort().pop();
  const grande = vivo ? `<div class="vp1 ct1vp" data-keep data-cam="${live}" data-ruolo="diretta"></div>`
    : live ? `<button class="ct1big" data-act="citLive" data-dev="${d}" aria-label="${esc(t("Guarda la diretta", "Watch live"))}">${foto(snap && !attr(live, "entity_picture") ? snap : live)}<span class="ct1play"><b>▶</b>${POP.el && POP.dev === d ? t("La diretta è nel video dello squillo", "The live view is in the ring video") : V.stop[d] ? t("Diretta ferma dopo ", "Live view stopped after ") + stopMin(d) + t(" min senza tocchi · tocca per riprendere", " min without touches · tap to resume") : t("Guarda la diretta", "Watch live")}</span></button>`
    : `<div class="ct1big">${foto(snap)}</div>`;
  const piccola = live && snap ? `<button class="ct1sn" data-act="citSnap" data-id="${snap}" aria-label="${esc(t("Ultima istantanea", "Last snapshot"))}">${foto(snap)}<span>📸 ${t("Ultima istantanea", "Last snapshot")}${allarme ? " · " + esc(quandoTesto(allarme)) : ""}</span></button>` : "";
  return `<section class="card ct1v"><div class="ch"><h2>📹 ${esc(nome)}</h2><div class="row" style="gap:6px">${vivo ? `<button class="btn sm" data-act="citLiveStop" data-dev="${d}">■ ${t("Ferma", "Stop")}</button>` : ""}${live ? `<button class="btn sm" data-act="more" data-id="${live}">⤢ ${t("Apri in HA", "Open in HA")}</button>` : ""}</div></div>
    <div class="ct1vw ${piccola ? "con" : ""}">${grande}${piccola}</div>
    ${live ? cosaVede(live) : ""}</section>`;
}
let fotoAperta = null;
const fotoFoglio = () => fotoAperta && S[fotoAperta] ? `<div class="sh-head"><div><h3>📸 ${t("Ultima istantanea", "Last snapshot")}</h3><div class="small muted">${esc(breve(fotoAperta))}</div></div><button class="x" data-act="sheetClose">×</button></div>
  <img class="ct1fs" src="${esc(fotoCam(fotoAperta))}" alt="">` : "";
Object.assign(ACT, {
  citLive: el => { const d = el.dataset.dev; if (POP.el && POP.dev === d) return; V.live[d] = Date.now(); delete V.stop[d]; V.ultimoTocco = Date.now(); render(true); },
  citLiveStop: el => { const d = el.dataset.dev; delete V.live[d]; V.stop[d] = true; render(true); },
  citSnap: el => { fotoAperta = el.dataset.id; openSheet(fotoFoglio); },
});
/* la diretta nella pagina si ferma dopo i minuti scelti senza tocchi: un tablet lasciato sul citofono non tiene aperta la diretta (né il salvaschermo spento) per sempre */
document.addEventListener("pointerdown", () => { V.ultimoTocco = Date.now(); }, { passive: true, capture: true });
setInterval(() => {
  if (UI.page !== "citofono") { V.stop = {}; V.live = {}; return; }   // tornando sulla pagina la diretta riparte come scelto
  const d = attivo(); if (!d) return;
  if (Date.now() - V.ultimoTocco > stopMin(d) * MIN && (V.live[d] || (direttaSubito(d) && !V.stop[d]))) { V.stop[d] = true; delete V.live[d]; render(true); }
}, 10e3);

/* ================= pagina ================= */
const attivo = () => { const L = citofoni(), s = sGet("citTab"); return L.includes(s) ? s : L[0] || null; };
function linguette() {
  const L = citofoni(); if (L.length < 2) return "";
  return `<div class="seg ct1tab">${L.map(d => `<button class="${d === attivo() ? "act" : ""}" data-act="citTab" data-id="${d}">🔔 ${esc(nomeCit(d))}</button>`).join("")}</div>`;
}
ACT.citTab = el => { sSet("citTab", el.dataset.id); V.giorno = 0; V.tutti = false; V.ultimoTocco = Date.now(); render(true); };
function comandiCard(d) {
  const b = bottoni(d, true);
  if (!b) {
    if (inSez(d, "comandi").length && !puoAprire()) return card("🔓 " + t("Apri", "Open"), `<div class="small muted">${opz().apri === "admin" ? t("I pulsanti di apertura si vedono solo dagli amministratori.", "The open buttons are shown to admins only.") : t("Da questo dispositivo non si apre: l'amministratore ha scelto i dispositivi che possono aprire.", "This device can't open: the admin picked the devices that can.")}</div>`);
    return "";
  }
  return card("🔓 " + t("Apri", "Open"), b + `<p class="small muted ct1nt">${t("Tocca due volte: la prima chiede conferma.", "Tap twice: the first tap asks for confirmation.")}</p>`);
}
function pagina() {
  const L = citofoni();
  if (!L.length) return `<div class="g">${card("🔔 " + t("Citofono", "Intercom"), `<div class="empty">${t("Non ho trovato citofoni o videocampanelli. Se ne hai uno, aggiungilo da qui.", "I didn't find any intercom or video doorbell. If you have one, add it from here.")}</div>
    ${isAdmin() ? `<button class="btn pri" data-act="citAgg">＋ ${t("Scegli il citofono", "Pick the intercom")}</button>` : ""}`)}</div>`;
  const d = attivo();
  const bloccoEdit = UI.edit && isAdmin() ? card("✏️ " + t("Citofono", "Intercom"), `<div class="row ct1ed">
      <button class="btn" data-act="citCfg" data-id="${d}">⚙️ ${esc(nomeCit(d))}</button>
      <button class="btn" data-act="citOpz">🔒 ${t("Apertura e avvisi", "Opening and alerts")}</button>
      <button class="btn" data-act="citAgg">＋ ${t("Aggiungi un citofono", "Add an intercom")}</button></div>
    <p class="small muted ct1nt">${t("⚙️ sceglie le telecamere, sposta o nasconde le entità, rinomina i pulsanti e aggiunge cancelli e serrature di altri dispositivi. 🔒 decide chi può aprire, quanto resta aperto il video quando suonano e l'avviso del cancello.", "⚙️ picks the cameras, moves or hides entities, renames buttons and adds gates and locks from other devices. 🔒 decides who can open, how long the video stays open when someone rings and the gate alert.")}</p>`) : "";
  return `<div class="ct1">${linguette()}${bloccoEdit}
    <div class="ct1gr"><div class="ct1c1">${videoCard(d)}${comandiCard(d)}${impCard(d)}</div>
    <div class="ct1c2">${statoCard(d)}${oggiCard(d)}${diagCard(d)}
      <div class="ct1qd"><button class="btn sm ghost" data-act="citQui">📱 ${t("Su questo dispositivo", "On this device")}</button></div></div></div></div>`;
}

/* ================= 📱 su questo dispositivo (chiunque) ================= */
const popupQui = () => sGet("citPopup") !== "0";
const suonoQui = () => sGet("citSuono") === "1";
function quiFoglio() {
  const sw = (on, act, tit, sub) => `<div class="li"><div class="tx"><b>${tit}</b><span>${sub}</span></div><button class="sw ${on ? "on" : ""}" data-act="${act}" role="switch" aria-checked="${on}" aria-label="${esc(tit)}"><i></i></button></div>`;
  const m = opz().apri, mio = mioDisp(), abil = dispScelti().some(x => x.id === mio);
  return `<div class="sh-head"><div><h3>📱 ${t("Su questo dispositivo", "On this device")}</h3><div class="small muted">${t("Valgono solo qui: un tablet a muro può aprire il video quando suonano, il PC no.", "They apply here only: a wall tablet can open the video when someone rings, the PC not.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack">${sw(popupQui(), "citPopupT", "🔔 " + t("Apri il video quando suonano", "Open the video when someone rings"), t(`A tutto schermo, anche sopra al salvaschermo, con i pulsanti per aprire. Si richiude dopo ${popupSec()} secondi se nessuno lo tocca.`, `Full screen, even over the screensaver, with the open buttons. It closes after ${popupSec()} seconds if nobody touches it.`))}
      ${sw(suonoQui(), "citSuonoT", "🔊 " + t("Suono breve", "Short sound"), t("Un «din-don» quando si apre il video (se il browser lascia suonare).", "A «ding-dong» when the video opens (if the browser allows sound)."))}</div>
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn sm" data-act="citProva">▶ ${t("Prova il video dello squillo", "Try the ring video")}</button>${suonoQui() ? `<button class="btn sm" data-act="citDin">🔊 ${t("Prova il suono", "Try the sound")}</button>` : ""}</div>
    ${m === "disp" ? `<p class="small ct1nt">${abil ? "✅ " + t("Questo dispositivo può aprire.", "This device can open.") : "🚫 " + t("Questo dispositivo non può aprire: lo abilita un amministratore (✏️ → 🔒 Apertura e avvisi).", "This device can't open: an admin enables it (✏️ → 🔒 Opening and alerts).")}</p>` : ""}`;
}
Object.assign(ACT, {
  citQui: () => openSheet(quiFoglio),
  citPopupT: () => { sSet("citPopup", popupQui() ? "0" : "1"); render(true); },
  citSuonoT: () => { sSet("citSuono", suonoQui() ? "0" : "1"); if (suonoQui()) dinDon(); render(true); },
  citDin: () => dinDon(),
  citProva: () => { closeSheet(); const d = attivo(); if (d) apriPopup(d, true); },
});

/* ================= quando suonano ================= */
/** «din-don» disegnato qui (due note), niente file */
function dinDon() {
  try {
    const A = dinDon.ctx ||= new (window.AudioContext || window.webkitAudioContext)(); A.resume?.();
    const nota = (f, t0, dur) => { const o = A.createOscillator(), g = A.createGain(); o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, A.currentTime + t0); g.gain.exponentialRampToValueAtTime(0.25, A.currentTime + t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, A.currentTime + t0 + dur);
      o.connect(g).connect(A.destination); o.start(A.currentTime + t0); o.stop(A.currentTime + t0 + dur + 0.05); };
    nota(784, 0, 0.6); nota(622, 0.45, 0.9);
  } catch { /* niente audio: pazienza */ }
}
const POP = { dev: null, fino: 0, tenuto: false, el: null, prova: false };
function popHtml() {
  const d = POP.dev; if (!d) return "";
  const live = camLive(d), snap = camSnap(d), resta = Math.max(0, Math.ceil((POP.fino - Date.now()) / 1000));
  const vid = live && S[live]?.state !== "unavailable" ? `<div class="vp1 ct1pv" data-keep data-cam="${live}" data-ruolo="diretta"></div>`
    : `<div class="ct1pv ct1pf">${snap || live ? `<img src="${esc(fotoCam(snap || live))}" alt="">` : "📷"}</div>`;
  return `<div class="ct1pp" role="dialog" aria-modal="true" aria-label="${esc(t("Suonano alla porta", "Someone's at the door"))}">
    <div class="ct1ph"><div class="ct1bell" aria-hidden="true">🔔</div><div class="tx"><b>${POP.prova ? t("Prova: ", "Test: ") : ""}${t("Suonano alla porta", "Someone's at the door")}</b><span>${esc(nomeCit(d))} · ${hhmm(Date.now())}</span></div>
      <button class="x" data-act="citPopChiudi" aria-label="${t("Chiudi", "Close")}">×</button></div>
    ${vid}
    ${bottoni(d, true)}
    <div class="ct1pt"><span>${POP.tenuto ? "📌 " + t("Resta aperto finché non lo chiudi", "Stays open until you close it") : `⏱️ ${t("Si chiude tra", "Closes in")} <b>${resta}</b> s · ${t("tocca per tenerlo aperto", "tap to keep it open")}`}</span>
      <button class="btn sm ghost" data-act="citPopPagina">🔔 ${t("Apri la pagina", "Open the page")}</button></div></div>`;
}
function disegnaPop() { if (POP.el) patch(POP.el, popHtml()); }
export function apriPopup(d, prova = false) {
  if (!d) return;
  const nuovo = !POP.el;
  POP.dev = d; POP.prova = prova; POP.fino = Date.now() + popupSec() * 1000; if (nuovo) POP.tenuto = false;
  if (nuovo) {
    POP.el = document.createElement("div"); POP.el.className = "ct1pop"; document.body.appendChild(POP.el); document.body.classList.add("ct1on");
    POP.el.addEventListener("pointerdown", () => { if (!POP.tenuto) { POP.tenuto = true; disegnaPop(); } });
    requestAnimationFrame(() => POP.el?.classList.add("on"));
  }
  disegnaPop(); render();   // la pagina del citofono, se è aperta, lascia la diretta al video dello squillo
  if (suonoQui()) dinDon();
  vibra();
}
function chiudiPopup() {
  const e = POP.el; POP.el = null; POP.dev = null; POP.tenuto = false; document.body.classList.remove("ct1on");
  if (e) { e.classList.remove("on"); setTimeout(() => e.remove(), 300); }
  render();
}
Object.assign(ACT, {
  citPopChiudi: () => chiudiPopup(),
  citPopPagina: () => { const d = POP.dev; chiudiPopup(); if (d) sSet("citTab", d); go("citofono"); },
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && POP.el) chiudiPopup(); }, true);
/* guardia: ogni 700 ms guardo i campanelli dei citofoni (pochi sensori, anche col salvaschermo acceso) */
const visti = new Map();
function suonato(d) {
  uncache("cit:");
  if (!popupQui() || utenteCfg().pages?.citofono === false) return;
  apriPopup(d);
}
setInterval(() => {
  let L; try { L = citofoni(); } catch { return; }
  for (const d of L) for (const id of conRuolo(d, "suono")) {
    const s = S[id]; if (!s) continue;
    const k = id.startsWith("event.") ? "e:" + s.state : s.state === "on" ? "on:" + s.last_changed : "off";
    const prima = visti.get(id); visti.set(id, k);
    if (prima === undefined || prima === k || k === "off") continue;
    const q = id.startsWith("event.") ? Date.parse(s.state) : Date.parse(s.last_changed);
    if (isNaN(q) || Date.now() - q > 90e3) continue;   // un evento vecchio (riconnessione, riavvio): niente video
    suonato(d);
  }
  if (POP.el) { if (!POP.tenuto && Date.now() > POP.fino) chiudiPopup(); else disegnaPop(); }
}, 700);

/* ================= ✏️ un citofono (amministratori) ================= */
let ED = null;   // device_id nel foglio
const salvaDev = (d, fn, msg) => cambia(l => { const C = JSON.parse(JSON.stringify(l.citofono || {})); const x = C[d] = C[d] && typeof C[d] === "object" ? C[d] : {}; fn(x, C);
  for (const k of Object.keys(x)) if (x[k] === "" || x[k] == null || (typeof x[k] === "object" && !Array.isArray(x[k]) && !Object.keys(x[k]).length) || (Array.isArray(x[k]) && !x[k].length)) delete x[k];
  if (!Object.keys(x).length) delete C[d]; l.citofono = C; }, msg);
const salvaOpz = (fn, msg) => cambia(l => { const C = JSON.parse(JSON.stringify(l.citofono || {})); C._opz = C._opz || {}; fn(C._opz, C); l.citofono = C; }, msg);
function cfgFoglio() {
  const d = ED; if (!d || !DEVICES[d]) return "";
  const c = cdev(d), live = camLive(d), snap = camSnap(d), P = proprie(d).filter(id => !/^(camera|image)\./.test(id)), X = aggiunte(d).filter(id => !proprie(d).includes(id));
  const camBtn = (ruoloCam, x) => `<button class="li cfl2" data-act="citCam" data-v="${ruoloCam}">${x && attr(x, "entity_picture") ? `<img class="cmt1" src="${esc(fotoCam(x))}" alt="">` : `<span class="cmt1">${x ? "📷" : "🚫"}</span>`}<div class="tx"><b>${x ? esc(breve(x, d)) : t("Nessuna", "None")}</b><span>${x ? esc(x) : ""}${(ruoloCam === "live" ? c.live : c.snap) ? "" : " · ✨ " + t("scelta da sola", "picked automatically")}</span></div><span class="st">›</span></button>`;
  const selSez = id => `<select class="ct1sel" data-chg="citSez" data-id="${id}" aria-label="${esc(t("Sezione di ", "Section of ") + breve(id, d))}">${SEZIONI().map(([k, n]) => `<option value="${k}" ${sezione(d, id) === k ? "selected" : ""}>${n}${sezioneAuto(id) === k ? " ✨" : ""}</option>`).join("")}</select>`;
  const rigaEnt = id => { const s = sezione(d, id), auto = sezioneAuto(id) === s;
    return `<div class="ct1er ${s === "nascosta" ? "off" : ""}"><div class="tx"><b>${esc(breve(id, d))}</b><small>${esc(id)}${ruolo(id) === "privata" && auto ? " · 🔒 " + t("dato di rete: nascosto di partenza", "network data: hidden by default") : ""}</small></div>${selSez(id)}
      ${s === "comandi" ? `<input class="pk1q ct1lb" type="text" placeholder="${esc(comando(d, id).label)}" value="${esc(c.nomi?.[id] || "")}" data-chg="citNome1" data-id="${id}" aria-label="${esc(t("Nome del pulsante", "Button name"))}">` : ""}</div>`; };
  const ord = SEZIONI().map(([k]) => k), P2 = [...P].sort((a, b) => ord.indexOf(sezione(d, a)) - ord.indexOf(sezione(d, b)) || breve(a, d).localeCompare(breve(b, d), LOC));
  return `<div class="sh-head"><div><h3>⚙️ ${esc(nomeCit(d))}</h3><div class="small muted">${esc([DEVICES[d].maker, DEVICES[d].model].filter(Boolean).join(" · "))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome nella plancia", "Name in the dashboard")}</span><input type="text" value="${esc(c.nome || "")}" placeholder="${esc(nomeCit(d))}" data-chg="citNomeC"></label>
    <div class="fl1">📹 ${t("Telecamere", "Cameras")}</div>
    <div class="cfl1"><div class="cfl1h">▶ ${t("Diretta", "Live view")}</div>${camBtn("live", live)}</div>
    <div class="cfl1"><div class="cfl1h">📸 ${t("Ultima istantanea", "Last snapshot")}</div>${camBtn("snap", snap)}</div>
    <div class="fl1">${t("Diretta nella pagina", "Live view on the page")}</div>
    <div class="seg cms2">${[["", "✨ " + t("Automatico", "Automatic")], ["subito", "▶ " + t("Subito", "Right away")], ["tocco", "👆 " + t("Al tocco", "On tap")]].map(([v, n]) => `<button class="${(c.diretta || "") === v ? "act" : ""}" data-act="citDir" data-v="${v}">${n}</button>`).join("")}</div>
    <p class="small muted cmn2">${t("Automatico: subito, tranne le telecamere a batteria (Ring, Blink, Arlo, eufy), che si consumano. ", "Automatic: right away, except battery cameras (Ring, Blink, Arlo, eufy), which drain. ")}${t("Adesso: ", "Now: ")}${direttaSubito(d) ? t("subito", "right away") : t("al tocco", "on tap")}.</p>
    <label class="fld1"><span>${t("Ferma la diretta dopo (minuti senza tocchi)", "Stop the live view after (minutes without touches)")}</span><input type="number" min="1" max="60" step="1" inputmode="numeric" value="${c.stopMin || ""}" placeholder="5" data-chg="citStop" style="width:120px"></label>
    <p class="small muted cmn2">${t("Da 1 a 60, predefinito 5: così un tablet lasciato su questa pagina non tiene la diretta aperta tutto il giorno.", "1 to 60, default 5: so a tablet left on this page doesn't keep the live view open all day.")}</p>
    <div class="fl1">🧩 ${t("Entità del citofono", "Intercom entities")}</div>
    <p class="small muted cmn2">${t("Le ho messe da sole nella sezione giusta (✨). Cambia la sezione per spostarle, «Nascosta» per toglierle; nei comandi puoi scrivere il nome del pulsante.", "I put them in the right section by myself (✨). Change the section to move them, «Hidden» to remove them; for controls you can type the button name.")}</p>
    <div class="ct1ers">${P2.map(rigaEnt).join("")}</div>
    <div class="fl1">🚧 ${t("Cancelli e serrature di altri dispositivi", "Gates and locks from other devices")}</div>
    ${X.length ? `<div class="ct1ers">${X.map(id => `<div class="ct1er"><div class="tx"><b>${esc(breve(id))}</b><small>${esc(id)}</small></div>
      <input class="pk1q ct1lb" type="text" placeholder="${esc(comando(d, id).label)}" value="${esc(c.nomi?.[id] || "")}" data-chg="citNome1" data-id="${id}" aria-label="${esc(t("Nome del pulsante", "Button name"))}">
      <button class="btn sm bad" data-act="citXDel" data-id="${id}" aria-label="${t("Togli", "Remove")}">✕</button></div>`).join("")}</div>` : `<p class="small muted cmn2">${t("Per esempio il cancello carraio comandato da uno Shelly: compare tra i pulsanti per aprire, con il secondo tocco.", "For example the driveway gate driven by a Shelly: it shows up among the open buttons, with the second tap.")}</p>`}
    <button class="btn sm" data-act="citXAdd">＋ ${t("Aggiungi cancello o serratura", "Add gate or lock")}</button>
    <div class="row" style="gap:8px;margin-top:18px;flex-wrap:wrap"><button class="btn bad" data-act="citNo">🚫 ${t("Non è un citofono", "It's not an intercom")}</button></div>
    <p class="small muted" style="margin-top:10px">${t("Tutto vale per tutti i dispositivi; Home Assistant resta com'è.", "Everything applies to every device; Home Assistant stays as it is.")}</p>`;
}
Object.assign(ACT, {
  citCfg: el => { ED = el.dataset.id; openSheet(cfgFoglio); },
  citCam: el => { const d = ED, r = el.dataset.v;
    scegli({ titolo: r === "live" ? "▶ " + t("Telecamera della diretta", "Live view camera") : "📸 " + t("Telecamera dell'istantanea", "Snapshot camera"),
      sotto: t("Di solito sono dello stesso citofono; puoi sceglierne anche un'altra.", "Usually they belong to the same intercom; you can pick another one too."),
      filtro: x => r === "snap" ? /^(camera|image)\./.test(x) : x.startsWith("camera."), area: DEVICES[d]?.area, attuale: cdev(d)[r] || "", auto: r === "live" ? null : undefined, nessuno: r === "snap",
      onPick: x => salvaDev(d, c => { c[r] = x || ""; }, "📹 " + (x && x !== "none" ? breve(x) : x === "none" ? t("Nessuna", "None") : "✨ " + t("Automatico", "Automatic"))).then(() => { ED = d; openSheet(cfgFoglio); }) }); },
  citDir: el => { const v = el.dataset.v; salvaDev(ED, c => { c.diretta = v; }, "📹 " + el.textContent.trim()); delete V.live[ED]; delete V.stop[ED]; },
  citXAdd: () => { const d = ED;
    scegli({ titolo: "🚧 " + t("Cancello o serratura", "Gate or lock"), sotto: t("Una cover (cancello, garage), una serratura, un pulsante, un interruttore (relè) o uno script.", "A cover (gate, garage), a lock, a button, a switch (relay) or a script."),
      filtro: x => /^(cover|lock|button|input_button|switch|script)\./.test(x) && !idsDispositivo(d).includes(x) && !(cdev(d).extra || []).includes(x), area: DEVICES[d]?.area, auto: false,
      onPick: x => { if (!x || x === "none") return; salvaDev(d, c => { c.extra = [...new Set([...(c.extra || []), x])]; }, "＋ " + breve(x)).then(() => { ED = d; openSheet(cfgFoglio); }); } }); },
  citXDel: el => { const id = el.dataset.id; salvaDev(ED, c => { c.extra = (c.extra || []).filter(x => x !== id); if (c.nomi) delete c.nomi[id]; }, "✕ " + breve(id)); },
  citNo: el => { const d = ED; if (!sicuro(el, t("Tocca ancora: non è un citofono", "Tap again: not an intercom"))) return;
    closeSheet(); cambia(l => { const C = JSON.parse(JSON.stringify(l.citofono || {})); C._no = [...new Set([...(C._no || []), d])]; C._agg = (C._agg || []).filter(x => x !== d); l.citofono = C; }, "🚫 " + nomeCit(d)); },
  citAgg: () => openSheet(aggFoglio),
  citAggPick: el => { const d = el.dataset.id; closeSheet(); sSet("citTab", d);
    cambia(l => { const C = JSON.parse(JSON.stringify(l.citofono || {})); C._agg = [...new Set([...(C._agg || []), d])]; C._no = (C._no || []).filter(x => x !== d); l.citofono = C; }, "🔔 " + nomeCit(d)).then(() => { if (UI.page !== "citofono") go("citofono"); }); },
});
CHG.citSez = el => { const id = el.dataset.id, v = el.value; salvaDev(ED, c => { c.sez = { ...(c.sez || {}) }; if (v === sezioneAuto(id)) delete c.sez[id]; else c.sez[id] = v; }, "↪ " + breve(id) + " · " + (SEZIONI().find(([k]) => k === v)?.[1] || v)); };
CHG.citNome1 = el => { const id = el.dataset.id, v = el.value.trim(); salvaDev(ED, c => { c.nomi = { ...(c.nomi || {}) }; if (v) c.nomi[id] = v; else delete c.nomi[id]; }, "✏️ " + (v || comando(ED, id).label)); };
CHG.citNomeC = el => { const v = el.value.trim(); salvaDev(ED, c => { c.nome = v; }, "✏️ " + (v || nomeCit(ED))); };
CHG.citStop = el => { const v = el.value.trim(), n = Math.round(+v);
  if (v !== "" && !(n >= 1 && n <= 60)) { toast(t("Da 1 a 60 minuti", "1 to 60 minutes"), true); el.value = cdev(ED).stopMin || ""; return; }
  salvaDev(ED, c => { c.stopMin = v === "" || n === 5 ? "" : n; }, "⏱️ " + (v === "" ? 5 : n) + " min"); };
/* ＋ un citofono a mano: i dispositivi con una telecamera o un campanello che non ho riconosciuto (anche quelli tolti con «Non è un citofono») */
function aggFoglio() {
  const gia = new Set(citofoni()), C = [...new Set(Object.keys(DEVICES).filter(d => !gia.has(d) && !DEVICES[d].disabled && idsDispositivo(d).some(x => x.startsWith("camera.") || x.startsWith("event.") || (x.startsWith("binary_sensor.") && REG[x]?.cat == null))))]
    .filter(d => idsDispositivo(d).some(x => S[x])).sort((a, b) => (camereDi(b).length > 0) - (camereDi(a).length > 0) || nomeCit(a).localeCompare(nomeCit(b), LOC));
  return `<div class="sh-head"><div><h3>＋ ${t("Aggiungi un citofono", "Add an intercom")}</h3><div class="small muted">${t("I dispositivi con una telecamera o un sensore che non ho riconosciuto come citofono. Prima quelli con la telecamera.", "Devices with a camera or a sensor that I didn't recognise as an intercom. Those with a camera first.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="pkl1">${C.slice(0, 120).map(d => { const cam = camereDi(d)[0];
      return `<button class="pk1" data-act="citAggPick" data-id="${d}">${cam && attr(cam, "entity_picture") ? `<img class="cmt1" src="${esc(fotoCam(cam))}" alt="" loading="lazy">` : `<span class="cmt1">${cam ? "📷" : "🔘"}</span>`}<span class="tx"><b>${esc(nomeCit(d))}</b><small>${esc([DEVICES[d].maker, DEVICES[d].model, AREAS[DEVICES[d].area]?.name].filter(Boolean).join(" · "))}${(conf()._no || []).includes(d) ? " · 🚫 " + t("tolto da te", "removed by you") : ""}</small></span><span class="plus">＋</span></button>`; }).join("") || `<div class="empty">${t("Nessun altro dispositivo adatto.", "No other suitable device.")}</div>`}</div>`;
}

/* ================= 🔒 apertura e avvisi (amministratori) ================= */
function opzFoglio() {
  const o = opz(), m = o.apri || "tutti", D = dispScelti(), mio = mioDisp(), qui = D.some(x => x.id === mio);
  return `<div class="sh-head"><div><h3>🔒 ${t("Apertura e avvisi", "Opening and alerts")}</h3><div class="small muted">${t("Per tutti i citofoni e tutta la casa.", "For every intercom and the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("Chi vede i pulsanti per aprire", "Who sees the open buttons")}</div>
    <div class="seg cms2">${[["tutti", "👪 " + t("Tutti", "Everyone")], ["admin", "🛡️ " + t("Solo amministratori", "Admins only")], ["disp", "📱 " + t("Solo i dispositivi scelti", "Chosen devices only")]].map(([v, n]) => `<button class="${m === v ? "act" : ""}" data-act="citApriChi" data-v="${v}">${n}</button>`).join("")}</div>
    <p class="small muted cmn2">${t("Sempre col secondo tocco e mai da soli. Se hai il codice per aprire gli accessi (Sicurezza), vale anche qui.", "Always with the second tap and never by themselves. If you set the code to open accesses (Security), it applies here too.")}</p>
    ${m === "disp" ? `<div class="stack" style="margin-top:8px">${D.map(x => `<div class="li"><span class="ic">📱</span><div class="tx"><b>${esc(x.nome)}</b><span>${x.id === mio ? t("questo dispositivo", "this device") : ""}</span></div><button class="btn sm bad" data-act="citDispDel" data-id="${esc(x.id)}" aria-label="${t("Togli", "Remove")}">✕</button></div>`).join("") || `<div class="empty">${t("Nessun dispositivo: da nessuna parte si vedono i pulsanti.", "No devices: the buttons show nowhere.")}</div>`}</div>
      ${qui ? "" : `<div class="row" style="gap:8px;margin-top:8px"><input id="ct1dn" class="pk1q" type="text" value="${esc(NOME_DISP())}" aria-label="${esc(t("Nome di questo dispositivo", "Name of this device"))}" style="flex:1;margin:0"><button class="btn pri" data-act="citDispAdd">＋ ${t("Questo dispositivo", "This device")}</button></div>`}
      <p class="small muted cmn2">${t("Per abilitare un altro dispositivo apri questa scheda da lì (con un utente amministratore). Toglierlo dall'elenco basta per bloccarlo.", "To enable another device open this sheet from there (with an admin user). Removing it from the list is enough to block it.")}</p>` : ""}
    <div class="fl1">🔔 ${t("Quando suonano", "When someone rings")}</div>
    <label class="fld1"><span>${t("Il video si richiude dopo (secondi senza tocchi)", "The video closes after (seconds without touches)")}</span><input type="number" min="15" max="300" step="5" inputmode="numeric" value="${o.popupSec || ""}" placeholder="60" data-chg="citPopSec" style="width:120px"></label>
    <p class="small muted cmn2">${t("Da 15 a 300, predefinito 60. Toccandolo resta aperto; se risuonano il tempo riparte. Su quali dispositivi si apre lo sceglie ognuno in 📱 Su questo dispositivo.", "15 to 300, default 60. Touching it keeps it open; if they ring again the time restarts. Each device chooses whether it opens in 📱 On this device.")}</p>
    <div class="fl1">🚧 ${t("Avviso del cancello", "Gate alert")}</div>
    <div class="li"><div class="tx"><b>${t("Cancello rimasto aperto", "Gate left open")}</b><span>${t("Negli Avvisi della Home quando il cancello del citofono resta aperto.", "In the Home alerts when the intercom gate stays open.")}</span></div><button class="sw ${o.avvisoCancello !== false ? "on" : ""}" data-act="citAvvT" role="switch" aria-checked="${o.avvisoCancello !== false}" aria-label="${esc(t("Cancello rimasto aperto", "Gate left open"))}"><i></i></button></div>
    ${o.avvisoCancello !== false ? `<label class="fld1"><span>${t("Dopo quanti minuti", "After how many minutes")}</span><input type="number" min="1" max="240" step="1" inputmode="numeric" value="${o.cancelloMin || ""}" placeholder="5" data-chg="citCanMin" style="width:120px"></label>
      <p class="small muted cmn2">${t("Da 1 a 240, predefinito 5.", "1 to 240, default 5.")}</p>` : ""}`;
}
Object.assign(ACT, {
  citOpz: () => openSheet(opzFoglio),
  citApriChi: el => { const v = el.dataset.v; salvaOpz(o => { if (v === "tutti") delete o.apri; else o.apri = v; }, "🔒 " + el.textContent.trim()); },
  citDispAdd: () => { const n = (document.getElementById("ct1dn")?.value || "").trim() || NOME_DISP();
    let id = mioDisp(); if (!id) { id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); sSet("citDisp", id); }
    salvaOpz(o => { o.disp = [...(o.disp || []).filter(x => x.id !== id), { id, nome: n }]; }, "📱 " + n); },
  citDispDel: el => { const id = el.dataset.id; salvaOpz(o => { o.disp = (o.disp || []).filter(x => x.id !== id); }, "✕ " + t("dispositivo tolto", "device removed")); },
  citAvvT: () => salvaOpz(o => { if (o.avvisoCancello === false) delete o.avvisoCancello; else o.avvisoCancello = false; }, "🚧"),
});
CHG.citPopSec = el => { const v = el.value.trim(), n = Math.round(+v);
  if (v !== "" && !(n >= 15 && n <= 300)) { toast(t("Da 15 a 300 secondi", "15 to 300 seconds"), true); el.value = opz().popupSec || ""; return; }
  salvaOpz(o => { if (v === "" || n === 60) delete o.popupSec; else o.popupSec = n; }, "⏱️ " + (v === "" ? 60 : n) + " s"); };
CHG.citCanMin = el => { const v = el.value.trim(), n = Math.round(+v);
  if (v !== "" && !(n >= 1 && n <= 240)) { toast(t("Da 1 a 240 minuti", "1 to 240 minutes"), true); el.value = opz().cancelloMin || ""; return; }
  salvaOpz(o => { if (v === "" || n === 5) delete o.cancelloMin; else o.cancelloMin = n; }, "🚧 " + (v === "" ? 5 : n) + " min"); };

/* ================= avvisi: cancello aperto da più di X minuti ================= */
VISTE.citofonoAvvisi = () => {
  if (opz().avvisoCancello === false) return [];
  const A = [], gia = new Set(openings()), lim = cancelloMin() * MIN, visti2 = new Set();
  for (const d of citofoni()) for (const id of [...inSez(d, "stato").filter(x => ruolo(x) === "aperto"), ...aggiunte(d).filter(x => x.startsWith("cover.") && ["gate", "garage"].includes(deviceClass(x)))]) {
    if (visti2.has(id) || gia.has(id) || !S[id]) continue; visti2.add(id);
    const aperto = id.startsWith("cover.") ? ["open", "opening"].includes(S[id].state) : S[id].state === "on";
    if (!aperto || Date.now() - new Date(S[id].last_changed).getTime() < lim) continue;
    const nome = REG[id]?.tk === "gate_open" ? t("Cancello", "Gate") : breve(id, d);
    A.push({ k: "cit:" + id + S[id].last_changed, ic: "🚧", b: `${esc(nome)} ${t("aperto da", "open for")} ${daQuando(id)}`, s: esc(nomeCit(d)), go: "citofono", cls: "alert" });
  }
  return A;
};

/* ================= 🔔 notifiche ricche sull'app «Nduja Casa» 0.15.0 (0.8.41, appnotifiche.js → ricche.py) ================= */
/* servizio che apre, come esegui() qui sopra */
function servizioApri(id) {
  const dm = domain(id);
  if (dm === "button" || dm === "input_button") return dm + ".press";
  if (dm === "lock") return (+attr(id, "supported_features") & 1) ? "lock.open" : "lock.unlock";
  if (dm === "cover") return "cover.open_cover";
  if (dm === "script") return "script.turn_on";
  if (dm === "switch") return "switch.turn_on";
  return null;
}
/** per ogni citofono: nome, telecamere, quella proposta, i sensori dello squillo e i comandi di apertura (al massimo 3) */
VISTE.citofonoNotifica = () => citofoni().map(d => ({
  id: d, nome: nomeCit(d), camera: camLive(d) || camSnap(d),
  camere: [...new Set([...camereDi(d), ...idsDi("camera")])].filter(x => S[x]),
  suoni: conRuolo(d, "suono").filter(x => /^(binary_sensor|event)\./.test(x)),
  azioni: inSez(d, "comandi").filter(id => servizioApri(id)).slice(0, 3).map(id => ({
    titolo: comando(d, id).label.replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 40), servizio: servizioApri(id), entity_id: id, ...(domain(id) === "lock" ? { conferma: true } : {}) })),
}));

/* ================= scheda della Home ================= */
function homeCard() {
  const L = citofoni(); if (!L.length) return "";
  return card("🔔 " + t("Citofono", "Intercom"), `<div class="stack ct1h">${L.map(d => {
    const snap = camSnap(d) || camLive(d), u = ultimoSquillo(d), oggi = u && new Date(u).toDateString() === new Date().toDateString();
    const aperti = inSez(d, "stato").filter(x => ruolo(x) === "aperto" && ON(x));
    return `<div class="ct1hr"><button class="ct1hi" data-act="citVai" data-id="${d}" aria-label="${esc(nomeCit(d))}">${snap && attr(snap, "entity_picture") ? `<img src="${esc(fotoCam(snap))}" alt="" loading="lazy">` : `<span>🔔</span>`}</button>
      <div class="tx" data-act="citVai" data-id="${d}" role="button"><b>${esc(nomeCit(d))}</b><span>${u ? (oggi ? t("Ultimo squillo alle ", "Last ring at ") + hhmm(u) : t("Ultimo squillo ", "Last ring ") + esc(quandoTesto(u))) : t("Oggi nessuno squillo", "No rings today")}${aperti.length ? " · 🚧 " + t("aperto", "open") : ""}</span></div></div>
      ${bottoni(d, false)}`; }).join("")}</div>`, { link: [t("Apri", "Open"), "citofono"] });
}
ACT.citVai = el => { sSet("citTab", el.dataset.id); go("citofono"); };
const RICHIEDE = {
  cosa: t("Il citofono o videocampanello: diretta e ultima istantanea, apri cancello e cancelletto, cosa è successo oggi, impostazioni e il video che si apre da solo quando suonano.", "Your intercom or video doorbell: live view and last snapshot, open gate and wicket, what happened today, settings and the video that opens by itself when someone rings."),
  serve: t("Un citofono o videocampanello in Home Assistant (EZVIZ HP7, Ring, Reolink, UniFi Protect, DoorBird, Nest…).", "An intercom or video doorbell in Home Assistant (EZVIZ HP7, Ring, Reolink, UniFi Protect, DoorBird, Nest…)."),
  passi: [t("Aggiungi l'integrazione della marca del citofono: Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione.", "Add your intercom brand's integration: Settings → Devices & services → ＋ Add integration."),
    t("Se la plancia non lo riconosce da sola, sceglilo qui sotto.", "If the dashboard doesn't recognise it by itself, pick it below.")],
  link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")], ["Ring", linkIntegrazione("ring")], ["DoorBird", linkIntegrazione("doorbird")]],
  scegli: ["citAgg", t("Scegli il citofono", "Pick the intercom")],
  anteprima: [["🔔", t("Citofono", "Intercom"), t("ultimo squillo alle 18:42", "last ring at 18:42"), t("Apri", "Open")]] };
HOME_EXTRA.citofono = { title: () => t("Citofono", "Intercom"), render: homeCard, show: () => citofoni().length > 0 && utenteCfg().pages?.citofono !== false };
page("citofono", { richiede: RICHIEDE, title: t("Citofono", "Intercom"), short: t("Citofono", "Intercom"), icon: "🔔", order: 47, editable: true,
  show: () => citofoni().length > 0 || (isAdmin() && idsDi("camera").length > 0), render: pagina });
