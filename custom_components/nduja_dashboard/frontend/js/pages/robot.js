/* Robot aspirapolvere: stato, batteria, mappa, comandi, pulizia per stanza, impostazioni rapide e manutenzione.
   Tutto viene dal dispositivo del robot; con ✏️ (amministratori) si scelgono, per ogni robot, in LAYOUT.vacuums[id]:
   { map: camera | image | "none", quick: [select], passate: 2|3 (pulizia per stanza), ricambi: % (rosso sotto), noManut: [sensori da non mostrare],
     base: dispositivo | "none", baseAdd: [entità aggiunte alla base], baseNo: [entità della base da non mostrare],
     mappaGrande: true (0.8.33, #25: la mappa nella pagina larga quanto la scheda, sopra i comandi) }
   0.8.33 (#25): un tocco sulla mappa la apre a tutto schermo (apriMappa: pizzica o rotellina per ingrandire, trascina, doppio tocco,
   🔄 per girarla quando il telefono è in verticale), aggiornata dal vivo finché resta aperta; ✕ o Esc per uscire.
   0.8.5 (#8, #11): la mappa si cerca tra camera.* e image.* (Roborock, Valetudo, Dreame recenti ed Ecovacs la danno come immagine),
   preferendo quella della mappa in uso; in ✏️ si sceglie tra tutte. La base (stazione di svuotamento e lavaggio) è spesso un dispositivo
   a sé: la riconosco (via_device, nome con base/dock/station/stazione, stesso produttore) e metto i suoi comandi e sensori nel gruppo «🏠 Base». */
import { S, REG, DEVICES, ACT, CHG, LAYOUT, VISTE, AREAS, render, openSheet, closeSheet, UI, t, IT, esc, nm, nmHA, ok, val, attr, unit, ents, card, empty, page, svc, ws, cached, toast, isAdmin, shortName, deviceClass, DEFAULT_OFF, myHA, areaOf, fnum, idsDispositivo, idsDi, nomeNorm, linkHacs, linkBtn, LOC, durata } from "../core.js";
import { item, addBtn, scegli, cambia } from "../edit.js";
import { registra, tocca, schedeGrandi, em, articolo, frase } from "../oggetti.js";
import { disegnoRobot } from "../disegni.js";
import { funzione, rigaFunzione } from "../integrazioni.js";

const conf = id => LAYOUT.vacuums?.[id] || {};
/** salva una scelta del robot: chi lascia tutto come prima non ha niente in LAYOUT */
const salvaV = (id, fn, msg) => cambia(l => { l.vacuums = { ...(l.vacuums || {}) }; const c = { ...(l.vacuums[id] || {}) }; fn(c);
  for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k];
  if (Object.keys(c).length) l.vacuums[id] = c; else delete l.vacuums[id]; if (!Object.keys(l.vacuums).length) delete l.vacuums; }, msg);
/** ricambi: rosso sotto questa percentuale, arancione fino a 20 punti sopra (prima fissi 15% e 35%) */
const RIC_DEF = 15;
const sottoRic = id => { const v = +conf(id).ricambi; return v >= 1 && v <= 80 ? Math.round(v) : RIC_DEF; };
/** passate per la pulizia delle stanze (1 come prima, 2 o 3 se scelte in ✏️) */
const passate = id => [2, 3].includes(+conf(id).passate) ? +conf(id).passate : 1;
const delDispositivo = (id, pred) => { const d = REG[id]?.device; return d ? idsDispositivo(d).filter(x => x !== id && pred(x)) : []; };
/** è una mappa? camera o immagine con «map» (o mappa, karte, carte) nel nome, senza i dati grezzi e la mappa del Wi‑Fi */
const MAPPA = x => /^(camera|image)\./.test(x) && /map|mappa|karte|carte|plan/i.test(x + " " + nmHA(x)) && !/map_?data|wifi|calibrat|raw/i.test(x);
/* le mappe dei robot non sono telecamere: fuori dalla pagina Telecamere finché non le aggiungi */
DEFAULT_OFF.push(id => id.startsWith("camera.") && /(^|_)map(_\d+)?$|map_data|wifi_map/.test(id));
/** nome della mappa in uso: attributo del robot o selettore della mappa dello stesso dispositivo (Roborock: «Mappa selezionata») */
function mappaInUso(id) {
  const a = attr(id, "selected_map") ?? attr(id, "map_name") ?? attr(id, "current_map"); if (a != null && typeof a !== "object" && a !== "") return String(a);
  const s = delDispositivo(id, x => x.startsWith("select.") && /selected_map|current_map|map_select|mappa|active_map/i.test(x) && ok(x))[0];
  return s ? S[s].state : null;
}
/** tutte le mappe possibili di un robot: prima quelle del suo dispositivo, poi (con un solo robot) quelle sparse, per esempio Xiaomi Cloud Map Extractor */
function mappeDi(id) {
  /* sul dispositivo del robot ogni immagine è una mappa (Roborock le chiama col nome del piano: «Piano terra»), le telecamere solo con «map» */
  const L = delDispositivo(id, x => MAPPA(x) || (x.startsWith("image.") && !/wifi|calibrat|raw|room_?\d/i.test(x)));
  if (L.length) return L;
  const sparse = [...idsDi("camera"), ...idsDi("image")].filter(x => MAPPA(x) && !REG[x]?.hidden && (!REG[x]?.device || !idsDispositivo(REG[x].device).some(y => y.startsWith("vacuum."))));
  const mio = sparse.filter(x => nomeNorm(nmHA(x)).includes(nomeNorm(nmHA(id))));
  return mio.length ? mio : ents("vacuum").length === 1 ? sparse : [];
}
function mappa(id) {
  const c = conf(id).map;
  if (c === "none") return null;
  if (c && S[c]) return c;
  const L = mappeDi(id); if (!L.length) return null;
  const inUso = mappaInUso(id), n = inUso ? nomeNorm(inUso) : "";
  const punti = x => (n && n.length > 1 && nomeNorm(x.split(".")[1] + " " + nmHA(x)).includes(n) ? 8 : 0) + (ok(x) ? 4 : 0) + (/_map$/.test(x) ? 2 : 0) + (x.startsWith("camera.") ? 1 : 0) - (/_\d+$/.test(x) ? 1 : 0);
  return [...L].sort((a, b) => punti(b) - punti(a) || a.localeCompare(b))[0];
}
/** indirizzo dell'immagine della mappa: per le immagini (image.*) cambia quando cambia lo stato (l'ora dell'ultimo aggiornamento), così il browser la ricarica */
function srcMappa(m) {
  const p = attr(m, "entity_picture") || ""; if (!p) return "";
  return m.startsWith("image.") && S[m]?.state ? p + (p.includes("?") ? "&" : "?") + "v=" + encodeURIComponent(S[m].state) : p;
}
/** cosa installare per avere la mappa, secondo la marca del robot: [testo, integrazione da consigliare (integrazioni.js) o null]
    0.8.14: Roborock e Dreame collegati con l'integrazione Xiaomi → le loro integrazioni (Roborock ufficiale, Dreame Vacuum da HACS), che danno la mappa
    senza YAML; gli altri Xiaomi, Roidmi e Viomi → Xiaomi Cloud Map Extractor (si configura in YAML: lo dice la guida) */
function senzaMappa(id) {
  const dev = DEVICES[REG[id]?.device] || {}, pl = REG[id]?.platform || "", mk = (dev.maker || "") + " " + (dev.model || "") + " " + pl;
  if (pl === "roborock") return [t("Roborock dà la mappa come immagine, una per piano: in Home Assistant apri il dispositivo del robot e attiva l'entità della mappa se è disattivata.", "Roborock provides the map as an image, one per floor: in Home Assistant open the robot's device and enable the map entity if it's disabled."), null];
  if (pl === "dreame_vacuum") return [t("Con l'integrazione Dreame Vacuum la mappa è una telecamera «… Map»: controlla nelle opzioni dell'integrazione che la mappa sia attiva.", "With the Dreame Vacuum integration the map is a «… Map» camera: check in the integration options that the map is enabled."), null];
  if (/roborock/i.test(mk)) return [t("Con l'integrazione ufficiale Roborock arriva anche la mappa del tuo robot, poi sceglila qui con ✏️.", "With the official Roborock integration you also get your robot's map, then pick it here with ✏️."), "roborock"];
  if (/dreame/i.test(mk)) return [t("Con l'integrazione Dreame Vacuum arriva anche la mappa del tuo robot (vale anche per i Dreame col marchio Xiaomi), poi sceglila qui con ✏️.", "With the Dreame Vacuum integration you also get your robot's map (Xiaomi-branded Dreame robots too), then pick it here with ✏️."), "dreame_vacuum"];
  if (/xiaomi_miio/.test(pl) || /xiaomi|roidmi|viomi/i.test(mk))
    return [t("Con l'integrazione Xiaomi la mappa non arriva: la dà «Xiaomi Cloud Map Extractor», poi sceglila qui con ✏️.", "The Xiaomi integration doesn't provide the map: «Xiaomi Cloud Map Extractor» does, then pick it here with ✏️."), "xiaomi_cloud_map_extractor"];
  if (/ecovacs|deebot/i.test(mk)) return [t("Ecovacs dà la mappa come immagine: in Home Assistant apri il dispositivo del robot e attiva l'entità «Mappa» se è disattivata.", "Ecovacs provides the map as an image: in Home Assistant open the robot's device and enable the «Map» entity if it's disabled."), null];
  if (/valetudo|mqtt/i.test(mk)) return [t("Con Valetudo cerca l'entità della mappa nel dispositivo del robot (via MQTT): se c'è, sceglila con ✏️.", "With Valetudo look for the map entity in the robot's device (via MQTT): if it's there, pick it with ✏️."), null];
  return [t("Questo robot non dà la mappa a Home Assistant, o la sua entità è disattivata. Se hai una mappa (telecamera o immagine), sceglila con ✏️.", "This robot doesn't give Home Assistant a map, or its entity is disabled. If you have a map (camera or image), pick it with ✏️."), null];
}
/** robot senza mappa che con un'integrazione la avrebbero: [[robot, integrazione]] */
const robotSenzaMappa = () => ents("vacuum").filter(id => conf(id).map !== "none" && !mappa(id)).map(id => [id, senzaMappa(id)[1]]).filter(([, i]) => i);
/* ✨ «Cosa puoi aggiungere» e riga nella scheda del robot (0.8.14) */
funzione("robotMappa", { pagina: "robot", paginaNome: () => t("Robot", "Vacuum"), icona: "🗺️", ord: 35.1,
  titolo: () => t("Mappa del robot", "Vacuum map"),
  cosa: () => t("La mappa della casa disegnata dal robot, accanto ai comandi e alle stanze.", "The home map drawn by the robot, next to the controls and rooms."),
  integ: () => [...new Set(robotSenzaMappa().map(([, i]) => i))],
  manca: () => robotSenzaMappa().length > 0,
  passi: () => [t("Quando c'è, la mappa la trovo da sola; se no, nella scheda del robot tocca ✏️ «Scegli la mappa».", "Once it's there I find the map by myself; otherwise in the robot's card tap ✏️ «Choose the map».")] });

/* ---------- 🏠 la base (0.8.5, #11) ---------- */
const DOCK = /\b(base|dock|docking|station|stazione|stazioni|basis|clean ?base|auto ?empty|svuotamento)\b/i;
/** il dispositivo della base: scelto in ✏️, altrimenti riconosciuto (via_device, nome, produttore) */
function baseDi(id) {
  const c = conf(id).base; if (c === "none") return null; if (c && DEVICES[c]) return c;
  const dev = REG[id]?.device, D = DEVICES[dev]; if (!dev || !D) return null;
  const nomeD = d => (DEVICES[d]?.name || "") + " " + (DEVICES[d]?.model || "");
  const vivi = Object.keys(DEVICES).filter(d => d !== dev && !DEVICES[d].disabled && idsDispositivo(d).length && !idsDispositivo(d).some(x => x.startsWith("vacuum.")));
  const figli = vivi.filter(d => DEVICES[d].via === dev);
  if (figli.length === 1) return figli[0];
  const figliDock = figli.filter(d => DOCK.test(nomeD(d))); if (figliDock.length) return figliDock[0];
  if (D.via && DEVICES[D.via] && DOCK.test(nomeD(D.via))) return D.via;
  const L = vivi.filter(d => DOCK.test(nomeD(d)) && (!D.maker || !DEVICES[d].maker || DEVICES[d].maker === D.maker));
  const conNome = L.filter(d => { const n = nomeNorm(DEVICES[d].name); return n.includes(nomeNorm(D.name)) || n.includes(nomeNorm(nm(id))); });
  return conNome[0] || (ents("vacuum").length === 1 && L.length === 1 ? L[0] : null);
}
const BASE_DOM = /^(button|switch|select|number|sensor|binary_sensor|input_boolean)\./;
/** le entità della base da mostrare: quelle del suo dispositivo (meno le tolte in ✏️) più quelle aggiunte */
function entitaBase(id, tutte = false) {
  const b = baseDi(id), no = new Set(tutte ? [] : conf(id).baseNo || []);
  const L = b ? idsDispositivo(b).filter(x => BASE_DOM.test(x) && !REG[x]?.hidden && S[x]) : [];
  return [...new Set([...L, ...(conf(id).baseAdd || []).filter(x => S[x])])].filter(x => !no.has(x))
    .sort((x, y) => ord(x) - ord(y) || nm(x).localeCompare(nm(y), LOC));
}
const ord = x => ({ button: 0, switch: 1, input_boolean: 1, select: 2, number: 3, binary_sensor: 4, sensor: 5 }[x.split(".")[0]] ?? 9);
/** nome corto di un'entità della base: senza il nome del dispositivo davanti */
const nomeBase = (id, x) => { const b = baseDi(id), n = b ? DEVICES[b]?.name || "" : ""; const s = shortName(x); return n && s.toLowerCase().startsWith(n.toLowerCase() + " ") ? s.slice(n.length + 1) : s; };
/* i pulsanti di Home Assistant restano «unknown» finché non si premono: non sono «non raggiungibili» */
const giu = x => !S[x] || (x.startsWith("button.") ? S[x].state === "unavailable" : !ok(x));
const statoTx = x => {
  const d = x.split(".")[0];
  if (giu(x)) return t("non raggiungibile", "unavailable");
  if (d === "button") return t("pulsante", "button");
  const st = S[x].state;
  if (d === "binary_sensor") return st === "on" ? (deviceClass(x) === "problem" ? t("problema", "problem") : t("sì", "yes")) : (deviceClass(x) === "problem" ? "ok" : t("no", "no"));
  if (d === "switch" || d === "input_boolean") return st === "on" ? t("acceso", "on") : t("spento", "off");
  const v = parseFloat(st); return (isNaN(v) || /^\d{4}-\d\d-\d\d/.test(st) ? String(st).replace(/_/g, " ") : fnum(v, v % 1 ? 1 : 0)) + (unit(x) ? " " + unit(x) : "");
};
/** il gruppo «🏠 Base» nella scheda del robot */
function gruppoBase(id) {
  const L = entitaBase(id); if (!L.length) return "";
  const b = baseDi(id), comandi = L.filter(x => /^(button|switch|input_boolean|select|number)\./.test(x)), stato = L.filter(x => !comandi.includes(x));
  const riga = x => { const d = x.split(".")[0], n = esc(nomeBase(id, x)), un = giu(x);
    if (d === "button") return `<button class="btn sm vb2c" data-act="vacBaseBtn" data-id="${x}" ${un ? "disabled" : ""}>▶ ${n}</button>`;
    if (d === "switch" || d === "input_boolean") return `<div class="li vb2r ${un ? "dis" : ""}"><div class="tx"><b>${n}</b><span>${statoTx(x)}</span></div>${un ? "" : `<button class="sw ${S[x].state === "on" ? "on" : ""}" data-act="toggle" data-id="${x}" aria-label="${n}"><i></i></button>`}</div>`;
    if (d === "select") return `<label class="fld1 vb2r"><span>${n}</span><select data-chg="vacSel" data-id="${x}" ${un ? "disabled" : ""}>${(attr(x, "options") || []).map(o => `<option value="${esc(o)}" ${S[x].state === o ? "selected" : ""}>${esc(String(o).replace(/_/g, " "))}</option>`).join("")}</select></label>`;
    if (d === "number") { const s = +attr(x, "step") || 1; return `<div class="li vb2r ${un ? "dis" : ""}"><div class="tx"><b>${n}</b><span>${statoTx(x)}</span></div>${un ? "" : `<span class="row" style="gap:6px"><button class="step" data-act="vacNum" data-id="${x}" data-d="${-s}" aria-label="−">−</button><button class="step" data-act="vacNum" data-id="${x}" data-d="${s}" aria-label="+">+</button></span>`}</div>`; }
    return "";
  };
  const bottoni = comandi.filter(x => x.startsWith("button.")), altri = comandi.filter(x => !x.startsWith("button."));
  return `<div class="fl1">🏠 ${t("Base", "Dock")}${b ? ` <small class="muted">· ${esc(DEVICES[b]?.name || "")}</small>` : ""}</div>
    ${bottoni.length ? `<div class="row vb2b">${bottoni.map(riga).join("")}</div>` : ""}
    ${altri.length ? `<div class="stack">${altri.map(riga).join("")}</div>` : ""}
    ${stato.length ? `<div class="vb2s">${stato.map(x => `<button data-act="more" data-id="${x}" class="${ok(x) ? "" : "dis"} ${x.startsWith("binary_sensor.") && S[x].state === "on" && deviceClass(x) === "problem" ? "ko" : ""}"><small>${esc(nomeBase(id, x))}</small><b>${esc(statoTx(x))}</b></button>`).join("")}</div>` : ""}`;
}
const batteria = id => attr(id, "battery_level") ?? attr(id, "battery") ?? (() => { const b = delDispositivo(id, x => x.startsWith("sensor.") && deviceClass(x) === "battery")[0]; return b ? val(b) : null; })();
const STATO = () => ({ cleaning: t("Sta pulendo", "Cleaning"), docked: t("Alla base", "Docked"), returning: t("Torna alla base", "Returning"), paused: t("In pausa", "Paused"), idle: t("Fermo", "Idle"), error: t("Errore", "Error") });
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" })) || {};

/* stanze del robot (Dreame e simili espongono attributes.rooms per mappa) */
function stanze(id) {
  const r = attr(id, "rooms"); if (!r || typeof r !== "object") return [];
  const m = attr(id, "selected_map"), L = Array.isArray(r) ? r : (r[m] || Object.values(r)[0] || []);
  return L.filter(x => x && x.id != null).map(x => ({ id: x.id, nome: x.name || "#" + x.id }));
}
const sel = {};   // stanze scelte per robot (solo su questo dispositivo, finché non parte)
/** le passate si possono chiedere solo a Dreame (repeats) e Roborock (repeat); gli altri robot puliscono una volta */
const passateOk = () => { const sv = servizi(); return !!(sv.dreame_vacuum?.vacuum_clean_segment || sv.roborock); };
function pulisciStanze(id, ids) {
  const sv = servizi(), n = passate(id);
  if (sv.dreame_vacuum?.vacuum_clean_segment) return svc("dreame_vacuum", "vacuum_clean_segment", { segments: ids, ...(n > 1 ? { repeats: n } : {}) }, { entity_id: id });
  if (sv.roborock) return svc("vacuum", "send_command", { command: "app_segment_clean", params: [{ segments: ids, repeat: n }] }, { entity_id: id });
  return svc("vacuum", "send_command", { command: "app_segment_clean", params: ids }, { entity_id: id });
}

/* impostazioni rapide: select del robot (potenza, modalità, umidità del mop…) */
const RAPIDE = /suction|fan_speed|cleaning_mode|mop_pad_humidity|water_volume|mop_mode|potenza|modalit/i;
function rapide(id) {
  const c = conf(id).quick;
  const L = delDispositivo(id, x => x.startsWith("select.") && ok(x) && !/room_\d/.test(x));
  return c ? c.filter(x => S[x]) : L.filter(x => RAPIDE.test(x)).slice(0, 4);
}
/* manutenzione: sensori «…_left» in % del robot, con il pulsante di azzeramento se c'è; quelli tolti in ✏️ non compaiono (tutti = anche quelli) */
/* i nomi delle parti in inglese (come arrivano da molte integrazioni), in italiano se la plancia è in italiano */
const PARTI_IT = [[/^main\s*brush/i, "Spazzola principale"], [/^side\s*brush/i, "Spazzola laterale"], [/^filter/i, "Filtro"], [/^sensors?(\s*dirty)?/i, "Sensori"],
  [/^mop(\s*pad)?/i, "Panno"], [/^dust\s*bag/i, "Sacchetto"], [/^(cleaning\s*)?brush/i, "Spazzola"], [/^detergent/i, "Detergente"]];
const nomeRic = (id, x) => { const n = shortName(x).replace(new RegExp("^" + nm(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*", "i"), "").replace(/\s*(left|rimanente)$/i, "");
  if (!IT) return n; const r = PARTI_IT.find(([re]) => re.test(n)); return r ? r[1] : n; };
function manutenzione(id, tutti = false) {
  const no = new Set(tutti ? [] : conf(id).noManut || []);
  return delDispositivo(id, x => x.startsWith("sensor.") && /_left$/.test(x) && attr(x, "unit_of_measurement") === "%" && ok(x) && !no.has(x)).map(x => {
    const k = x.replace(/^sensor\./, "").replace(/_left$/, ""), base = k.split("_")[0], cosa = k.slice(base.length + 1);
    const reset = idsDi("button").find(b => b === `button.${base}_reset_${cosa}` || (b.startsWith("button.") && REG[b]?.device === REG[id]?.device && b.endsWith("reset_" + cosa)));
    return { id: x, v: val(x), reset };
  });
}


/* ---------- 🕘 ultime pulizie (0.8.24) ----------
   Dreame (e chi fa uguale): attributo «cleaning_history_picture» della mappa, { "1: 12/07 00:39 - Room Cleaning (Completed)": indirizzo dell'immagine };
   anche come elenco di oggetti { name|title, url|picture }. Gli altri (Roborock…): i sensori dell'ultima pulizia (inizio, fine, area, durata), senza immagine. */
const MESI_FUT = 864e5;
function dataStorico(tx) {
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(tx), d = null;
  if (m) d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  else if ((m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s+(\d{1,2}):(\d{2})/.exec(tx))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : new Date().getFullYear();
    d = new Date(y, m[1] - 1, +m[2], +m[4], +m[5]);
    if (!m[3] && d.getTime() > Date.now() + MESI_FUT) d.setFullYear(d.getFullYear() - 1);   // a gennaio, «12/30» è dell'anno scorso
  }
  return d && !isNaN(d) ? d.getTime() : null;
}
function voceStorico(tx, url) {
  const q = dataStorico(tx), testo = String(tx).replace(/^\s*\d+\s*:\s*/, "").replace(/^[\d/:\- T]+(?:\s*-\s*)?/, "").trim();
  const st = /\(([^)]+)\)\s*$/.exec(testo)?.[1] || "", tipo = testo.replace(/\([^)]*\)\s*$/, "").trim();
  return { q, url, tipo: /room|stanz|segment/i.test(tipo) ? t("Per stanze", "By room") : /zone|zona/i.test(tipo) ? t("Zona", "Zone") : /spot|punto/i.test(tipo) ? t("Punto", "Spot")
      : /custom|personal/i.test(tipo) ? t("Personalizzata", "Custom") : /clean|pulizia/i.test(tipo) ? t("Tutta la casa", "Whole home") : tipo || t("Pulizia", "Cleaning"),
    fine: /complet|finish|done|success|finit/i.test(st) ? "ok" : /interrupt|stop|cancel|abort|fail|interrott/i.test(st) ? "ko" : st ? "?" : "", st, tx: String(tx) };
}
function storico(id) {
  const cand = [...new Set([mappa(id), ...delDispositivo(id, x => /^(camera|image)\./.test(x))].filter(Boolean))];
  for (const c of cand) {
    const h = attr(c, "cleaning_history_picture") ?? attr(c, "cleaning_history"); if (!h || typeof h !== "object") continue;
    const L = Array.isArray(h) ? h.map(x => typeof x === "string" ? null : voceStorico(x.name || x.title || x.date || "", x.url || x.picture || x.entity_picture || "")).filter(Boolean)
      : Object.entries(h).map(([k, u]) => voceStorico(k, typeof u === "string" ? u : u?.url || u?.picture || ""));
    const ok_ = L.filter(x => x.q != null || x.url);
    if (ok_.length) return ok_.sort((a, b) => (b.q ?? 0) - (a.q ?? 0)).slice(0, 6);
  }
  /* sensori dell'ultima pulizia */
  const uno = re => delDispositivo(id, x => x.startsWith("sensor.") && re.test(x) && ok(x))[0];
  const ini = uno(/last_clean_(begin|start)|ultima_pulizia_inizio/), fin = uno(/last_clean_end|ultima_pulizia_fine/), ar = uno(/last_clean_area/), du = uno(/last_clean_(duration|time)/);
  const q = ini ? Date.parse(S[ini].state) : fin ? Date.parse(S[fin].state) : NaN;
  if (isNaN(q)) return [];
  const sec = du ? val(du) * ({ min: 60, h: 3600 }[unit(du)] || 1) : ini && fin ? (Date.parse(S[fin].state) - Date.parse(S[ini].state)) / 1000 : null;
  return [{ q, url: "", tipo: t("Ultima pulizia", "Last cleaning"), fine: "", st: "", tx: "", area: ar ? val(ar) : null, sec: sec > 0 ? sec : null }];
}
const giornoOra = q => { const x = new Date(q).toLocaleString(LOC, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); return x.charAt(0).toUpperCase() + x.slice(1); };
function vistaStorico(id) {
  const L = storico(id); if (!L.length) return "";
  return `<div class="fl1">🕘 ${t("Ultime pulizie", "Recent cleanings")}</div><div class="vh1">${L.map((x, i) => `<button class="${x.fine === "ko" ? "ko" : ""}" ${x.url ? `data-act="vacStorico" data-id="${id}" data-i="${i}"` : "disabled"}>
      <b>${x.q != null ? esc(giornoOra(x.q)) : esc(x.tx)}</b><span>${esc(x.tipo)}${x.fine === "ok" ? " · ✓" : x.fine === "ko" ? " · " + t("interrotta", "interrupted") : x.st ? " · " + esc(x.st) : ""}</span>
      ${x.area != null || x.sec != null ? `<small>${[x.area != null ? fnum(x.area, 0) + " m²" : "", x.sec != null ? esc(durata(x.sec)) : ""].filter(Boolean).join(" · ")}</small>` : x.url ? `<small>🗺️ ${t("percorso", "path")}</small>` : ""}</button>`).join("")}</div>`;
}

/* ---------- 💧 mocio (0.8.24): umidità e lavaggio dei moci, solo quando il robot lava ---------- */
const PAROLE_MOCIO = () => ({ slightly_dry: t("Leggermente asciutto", "Slightly dry"), moist: t("Umido", "Moist"), wet: t("Bagnato", "Wet"), dry: t("Asciutto", "Dry"),
  by_area: t("Per area", "By area"), by_time: t("Per tempo", "By time"), by_room: t("Per stanza", "By room"), off: t("Spento", "Off"), low: t("Bassa", "Low"), medium: t("Media", "Medium"),
  moderate: t("Media", "Medium"), high: t("Alta", "High"), intense: t("Intensa", "Intense"), ultrahigh: t("Altissima", "Very high"), mild: t("Leggera", "Mild"), standard: "Standard" });
const parolaM = o => PAROLE_MOCIO()[o] || String(o).replace(/_/g, " ");
function mocioDi(id) {
  const D = (dom, re) => delDispositivo(id, x => x.startsWith(dom + ".") && !/room_?\d/.test(x) && re.test(x + " " + (REG[x]?.tk || "")) && ok(x))[0] || null;
  const umN = D("number", /wetness|mop_humidity|mop_water|water_level|umidit/i), umS = D("select", /mop_pad_humidity|mop_humidity|water_volume|mop_intensity|scrub_intensity|wetness/i);
  const fr = D("select", /self_clean_frequency|mop_wash_frequency|wash_frequency|mop_clean_frequency|washing_frequency/i);
  const frA = D("number", /self_clean_area|wash_area/i), frT = D("number", /self_clean_time|wash_time|wash_interval/i);
  const modo = D("select", /cleaning_mode|clean_mode/i);
  if (!umN && !umS && !fr) return null;
  /* lava? Dalla modalità di pulizia, se c'è: «solo aspira» = no. Senza, non lo so: mostro tutto */
  const lava = modo ? !/^(sweeping|sweep|vacuum|vacuum_only|aspira)$/i.test(S[modo].state) : null;
  return { umN, umS, fr, frA, frT, lava, ids: new Set([umN, umS, fr, frA, frT].filter(Boolean)) };
}
function vistaMocio(id) {
  const M = mocioDi(id); if (!M) return "";
  if (M.lava === false) return `<div class="fl1">💧 ${t("Mocio", "Mop")}</div><div class="small muted vmo1x">${t("Umidità e lavaggio dei moci contano solo quando lava: adesso solo aspira.", "Mop wetness and washing only matter when it mops: right now it only vacuums.")}</div>`;
  const chips = (x, act) => `<div class="vr1 vmo1c">${(attr(x, "options") || []).map(o => `<button class="${S[x].state === o ? "on" : ""}" data-act="${act}" data-id="${x}" data-v="${esc(o)}">${esc(parolaM(o))}</button>`).join("")}</div>`;
  const N = M.umN ? S[M.umN].attributes : null, fs = M.fr ? S[M.fr].state : "";
  const passo = x => { const a = S[x].attributes, st = +a.step || 1; return `<div class="li vmo1n"><div class="tx"><b>${esc(fnum(+S[x].state, st % 1 ? 1 : 0))} ${esc(unit(x))}</b><span>${x === M.frA ? t("ogni quanti m² lava i moci", "washes the mops every … m²") : t("ogni quanti minuti lava i moci", "washes the mops every … minutes")}</span></div>
    <span class="row" style="gap:6px"><button class="step" data-act="vacNum" data-id="${x}" data-d="${-st}" aria-label="−">−</button><button class="step" data-act="vacNum" data-id="${x}" data-d="${st}" aria-label="+">+</button></span></div>`; };
  return `<div class="fl1">💧 ${t("Mocio", "Mop")}</div><div class="vmo1">
    ${M.umN || M.umS ? `<div class="vmo1k">${t("Umidità del mocio", "Mop wetness")}${M.umN ? ` <b data-wetv="${M.umN}">${esc(fnum(+S[M.umN].state, 0))}</b><small>/ ${esc(fnum(+N.max, 0))}</small>` : ""}</div>` : ""}
    ${M.umN ? `<input class="vmo1r" type="range" min="${esc(N.min ?? 1)}" max="${esc(N.max ?? 32)}" step="${esc(N.step ?? 1)}" value="${esc(S[M.umN].state)}" data-chg="vacWet" data-id="${M.umN}" aria-label="${t("Umidità del mocio", "Mop wetness")}">` : ""}
    ${M.umS ? chips(M.umS, "vacOpt") : ""}
    ${M.fr ? `<div class="vmo1k">${t("Lavaggio dei moci", "Mop washing")}</div>${chips(M.fr, "vacOpt")}${fs === "by_area" && M.frA ? passo(M.frA) : fs === "by_time" && M.frT ? passo(M.frT) : ""}` : ""}
    <small class="muted">${t("Contano solo quando lava.", "They only matter when it mops.")}</small></div>`;
}
/* ---------- 🗺️ mappa a tutto schermo (0.8.33, #25) ---------- */
/** la mappa nella pagina: un tocco la apre a tutto schermo */
const imgMappa = (id, m, cls = "") => `<img class="vm1 ${cls}" src="${esc(srcMappa(m))}" alt="${t("Mappa", "Map")}" data-act="vacMapFull" data-id="${esc(id)}" title="${esc(t("Tocca per vederla a tutto schermo", "Tap to see it full screen"))}">`;
/** indirizzo per il visore: le telecamere danno una foto ferma, la richiedo ogni 3 secondi; le immagini cambiano indirizzo da sole quando cambiano */
const srcViva = m => { const p = srcMappa(m); return !p || !m.startsWith("camera.") ? p : p + (p.includes("?") ? "&" : "?") + "_=" + Math.floor(Date.now() / 3000); };
const MF = { id: null, el: null, img: null, s: 1, x: 0, y: 0, r: 0, dita: new Map(), d0: 0, s0: 1, timer: null, src: "", carica: false };
const fermo = () => { try { return document.body.classList.contains("rm") || matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
function disegnaMF(anima) {
  const W = MF.el.clientWidth, H = MF.el.clientHeight, lim = (v, L) => Math.max(-L, Math.min(L, v));
  if (MF.s <= 1) { MF.s = 1; MF.x = 0; MF.y = 0; } else { MF.x = lim(MF.x, W * (MF.s - 1) / 2 + 40); MF.y = lim(MF.y, H * (MF.s - 1) / 2 + 40); }
  MF.img.style.transition = anima && !fermo() ? "transform .2s ease" : "none";
  MF.img.style.transform = `translate(${MF.x}px,${MF.y}px) scale(${MF.s}) rotate(${MF.r}deg)`;
  MF.el.classList.toggle("rot", MF.r % 180 !== 0);
  MF.el.querySelector('[data-z="0"]').disabled = MF.s === 1 && MF.r === 0;
}
/** ingrandisce di f intorno al punto (px, py) dello schermo */
function zoomMF(f, px, py, anima) {
  const r = MF.el.getBoundingClientRect(), cx = (px ?? r.left + r.width / 2) - r.left - r.width / 2, cy = (py ?? r.top + r.height / 2) - r.top - r.height / 2;
  const s = Math.max(1, Math.min(8, MF.s * f)), k = s / MF.s;
  MF.x = cx - (cx - MF.x) * k; MF.y = cy - (cy - MF.y) * k; MF.s = s; disegnaMF(anima);
}
function aggiornaMF() {
  const id = MF.id; if (!id || !MF.el) return;
  if (!S[id]) return chiudiMappa();
  const m = mappa(id), st = MF.el.querySelector(".vmf1st"), b = batteria(id);
  if (st) st.textContent = [STATO()[S[id].state] || String(attr(id, "status") || S[id].state).replace(/_/g, " "), b != null ? "🔋 " + Math.round(b) + "%" : ""].filter(Boolean).join(" · ");
  const src = m ? srcViva(m) : "";
  if (!src || src === MF.src || MF.carica) return;
  /* la nuova la scarico prima: cambio l'immagine solo quando è pronta, così non lampeggia */
  MF.carica = true; const nuova = new Image();
  nuova.onload = () => { MF.carica = false; if (MF.img && MF.id === id) { MF.img.src = src; MF.src = src; } };
  nuova.onerror = () => { MF.carica = false; MF.src = src; };
  nuova.src = src;
}
function chiudiMappa() {
  clearInterval(MF.timer); MF.timer = null;
  if (MF.el) { MF.el.remove(); document.removeEventListener("keydown", tastoMF); }
  const id = MF.id; MF.el = MF.img = null; MF.id = null; MF.dita.clear();
  if (id) document.querySelector(`[data-act="vacMapFull"][data-id="${CSS.escape(id)}"]`)?.focus?.();
}
const tastoMF = e => { if (e.key === "Escape") { e.preventDefault(); chiudiMappa(); } else if (e.key === "+" || e.key === "=") zoomMF(1.4, null, null, true); else if (e.key === "-") zoomMF(1 / 1.4, null, null, true); };
export function apriMappa(id) {
  const m = mappa(id); if (!m) return;
  chiudiMappa();
  Object.assign(MF, { id, s: 1, x: 0, y: 0, r: 0, src: srcViva(m), carica: false });
  const el = MF.el = document.createElement("div");
  el.className = "vmf1"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", t("Mappa di ", "Map of ") + nm(id));
  el.innerHTML = `<div class="vmf1s"><img alt="${esc(t("Mappa di ", "Map of ") + nm(id))}" draggable="false" src="${esc(MF.src)}"></div>
    <div class="vmf1t"><b>🗺️ ${esc(nm(id))}</b><span class="vmf1st"></span></div>
    <div class="vmf1k" role="group" aria-label="${esc(t("Comandi della mappa", "Map controls"))}">
      <button type="button" data-z="-" aria-label="${esc(t("Rimpicciolisci", "Zoom out"))}">−</button><button type="button" data-z="+" aria-label="${esc(t("Ingrandisci", "Zoom in"))}">＋</button>
      <button type="button" data-z="r" aria-label="${esc(t("Gira di 90°", "Rotate 90°"))}" title="${esc(t("Gira di 90°", "Rotate 90°"))}">🔄</button><button type="button" data-z="0" aria-label="${esc(t("Come all'inizio", "Reset"))}">⟲</button>
      <button type="button" class="vmf1x" data-z="x" aria-label="${esc(t("Chiudi", "Close"))}">✕</button></div>
    <div class="vmf1h">${esc(t("Pizzica o usa la rotellina per ingrandire · trascina per spostarti · doppio tocco per avvicinarti", "Pinch or scroll to zoom · drag to move · double tap to zoom in"))}</div>`;
  document.body.appendChild(el);
  MF.img = el.querySelector("img");
  const sc = el.querySelector(".vmf1s");
  el.querySelector(".vmf1k").addEventListener("click", e => { const z = e.target.closest("button")?.dataset.z; if (!z) return;
    if (z === "x") chiudiMappa(); else if (z === "+") zoomMF(1.5, null, null, true); else if (z === "-") zoomMF(1 / 1.5, null, null, true);
    else if (z === "r") { MF.r = (MF.r + 90) % 360; disegnaMF(true); } else if (z === "0") { MF.s = 1; MF.r = 0; disegnaMF(true); } });
  /* dita e mouse: uno trascina, due pizzicano */
  sc.addEventListener("pointerdown", e => { sc.setPointerCapture?.(e.pointerId); MF.dita.set(e.pointerId, [e.clientX, e.clientY]);
    if (MF.dita.size === 2) { const [a, b] = [...MF.dita.values()]; MF.d0 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; MF.s0 = MF.s; } });
  sc.addEventListener("pointermove", e => { const p = MF.dita.get(e.pointerId); if (!p) return;
    if (MF.dita.size === 1) { if (MF.s > 1) { MF.x += e.clientX - p[0]; MF.y += e.clientY - p[1]; disegnaMF(); } MF.dita.set(e.pointerId, [e.clientX, e.clientY]); return; }
    MF.dita.set(e.pointerId, [e.clientX, e.clientY]);
    const [a, b] = [...MF.dita.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    zoomMF(MF.s0 * d / MF.d0 / MF.s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
  const su = e => { MF.dita.delete(e.pointerId); if (MF.dita.size === 1) { const [k, v] = [...MF.dita.entries()][0]; MF.dita.set(k, v); } };
  sc.addEventListener("pointerup", su); sc.addEventListener("pointercancel", su);
  sc.addEventListener("wheel", e => { e.preventDefault(); zoomMF(Math.pow(1.0015, -e.deltaY), e.clientX, e.clientY); }, { passive: false });
  sc.addEventListener("dblclick", e => { if (MF.s > 1.2) { MF.s = 1; disegnaMF(true); } else zoomMF(2.5, e.clientX, e.clientY, true); });
  document.addEventListener("keydown", tastoMF);
  disegnaMF(); aggiornaMF();
  MF.timer = setInterval(aggiornaMF, 1500);
  el.querySelector(".vmf1x").focus();
}

function robot(id) {
  const s = S[id], st = s.state, b = batteria(id), m = mappa(id), R = stanze(id), MO = mocioDi(id), Q = rapide(id).filter(x => !MO?.ids.has(x)), M = manutenzione(id);
  const err = attr(id, "error"), errOk = !err || /no.?error|none|^0$/i.test(String(err));
  const scelte = sel[id] || [];
  const btn = (act, ic, n, on = true) => on ? `<button class="btn ${act === "start" ? "pri" : ""}" data-act="vac" data-v="${act}" data-id="${id}">${ic} ${n}</button>` : "";
  const area = attr(id, "cleaned_area"), tempo = attr(id, "cleaning_time"), prog = attr(id, "cleaning_progress"), grande = conf(id).mappaGrande === true;
  return `<section class="card span3 vac1">
    <div class="ch"><h2>🤖 ${esc(nm(id))}</h2>${isAdmin() ? `<button class="btn sm" data-act="vacEdit" data-id="${id}">✏️</button>` : ""}</div>
    ${m && grande ? imgMappa(id, m, "grande") : ""}
    <div class="vg1">
      <div>
        <div class="row vs1r">${tocca("robot:" + id, `<span class="apv1 og1v sm">${disegnoRobot(kRobot(id), { off: !ok(id), carica: inCarica(id), piccolo: true })}</span>`, nm(id), "vac1t")}<div class="vs1"><b>${esc(STATO()[st] || attr(id, "status") || st)}</b>${attr(id, "status") && STATO()[st] ? `<span class="muted small">${esc(String(attr(id, "status")).replace(/_/g, " "))}</span>` : ""}</div></div>
        <div class="row" style="gap:14px;margin:10px 0 14px;flex-wrap:wrap">
          ${b != null ? `<span class="vb1">🔋 <b>${Math.round(b)}%</b>${attr(id, "charging") ? " ⚡" : ""}</span>` : ""}
          ${area != null ? `<span class="vb1">📐 <b>${area}</b> m²</span>` : ""}${tempo != null ? `<span class="vb1">⏱ <b>${tempo}</b> min</span>` : ""}
          ${st === "cleaning" && prog ? `<span class="vb1">📈 <b>${prog}%</b></span>` : ""}
        </div>
        ${!errOk ? `<div class="note1">⚠️ ${esc(String(err))}</div>` : ""}
        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${btn("start", "▶", st === "paused" ? t("Riprendi", "Resume") : t("Pulisci tutto", "Clean all"), st !== "cleaning")}
          ${btn("pause", "⏸", t("Pausa", "Pause"), st === "cleaning")}
          ${btn("stop", "⏹", t("Ferma", "Stop"), ["cleaning", "paused", "returning"].includes(st))}
          ${btn("return_to_base", "🏠", t("Alla base", "Dock"), st !== "docked")}
          ${btn("locate", "📍", t("Trova", "Locate"))}
        </div>
        ${R.length ? `<div class="fl1">${t("Pulisci solo alcune stanze", "Clean some rooms only")}</div>
          <div class="vr1">${R.map(r => `<button class="${scelte.includes(r.id) ? "on" : ""}" data-act="vacRoom" data-id="${id}" data-v="${r.id}">${esc(r.nome)}</button>`).join("")}</div>
          ${scelte.length ? `<button class="btn pri" data-act="vacRooms" data-id="${id}" style="margin-top:10px">▶ ${t(`Pulisci ${scelte.length} stanz${scelte.length === 1 ? "a" : "e"}`, `Clean ${scelte.length} room${scelte.length === 1 ? "" : "s"}`)}${passate(id) > 1 && passateOk() ? " · " + t(`${passate(id)} passate`, `${passate(id)} passes`) : ""}</button>` : ""}` : ""}
        ${Q.length ? `<div class="fl1">${t("Impostazioni rapide", "Quick settings")}</div>${Q.map(q => `<label class="fld1"><span>${esc(shortName(q).replace(new RegExp("^" + nm(id) + "\\s*", "i"), ""))}</span>
          <select data-chg="vacSel" data-id="${q}">${(attr(q, "options") || []).map(o => `<option value="${esc(o)}" ${S[q].state === o ? "selected" : ""}>${esc(String(o).replace(/_/g, " "))}</option>`).join("")}</select></label>`).join("")}` : ""}
        ${vistaMocio(id)}
      </div>
      <div>
        ${m && grande ? "" : m ? imgMappa(id, m) : conf(id).map === "none" ? "" : (() => { const [tx, ig] = senzaMappa(id);
          return `<div class="vm1 none">🗺️<small>${esc(tx)}</small>${isAdmin() ? `<span class="row" style="gap:6px;flex-wrap:wrap;justify-content:center"><button class="btn sm" data-act="vacMap" data-id="${id}">✏️ ${t("Scegli la mappa", "Choose the map")}</button></span>` : ""}</div>
            ${ig ? rigaFunzione("robotMappa", { integ: [ig], testo: t("🗺️ La mappa di ", "🗺️ The map of ") + nm(id) + "." }) : ""}`; })()}
        ${vistaStorico(id)}
        ${gruppoBase(id)}
        ${M.length ? `<div class="fl1">${t("Manutenzione", "Maintenance")}</div><div class="stack">${M.map(x => `<div class="vmn1"><span>${esc(nomeRic(id, x.id))}</span><span class="bar1"><i style="width:${Math.max(3, x.v)}%;background:${x.v < sottoRic(id) ? "var(--red)" : x.v < sottoRic(id) + 20 ? "var(--orange)" : "var(--green)"}"></i></span><b>${Math.round(x.v)}%</b>${x.reset && isAdmin() ? `<button class="btn sm" data-act="vacReset" data-id="${x.reset}" title="${t("Azzera dopo la sostituzione", "Reset after replacing")}">↺</button>` : ""}</div>`).join("")}</div>` : ""}
      </div>
    </div></section>`;
}

/* ✏️ robot: mappa e impostazioni rapide */
function config(id) {
  const Q = rapide(id), L = delDispositivo(id, x => x.startsWith("select.") && ok(x) && !/room_\d/.test(x));
  const M = manutenzione(id, true), no = new Set(conf(id).noManut || []), P = passate(id);
  return `<div class="sh-head"><div><h3>✏️ ${esc(nm(id))}</h3><div class="small muted">${t("Vale per tutta la casa.", "It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <button class="li" data-act="vacMap" data-id="${id}"><span class="ic">🗺️</span><div class="tx"><b>${t("Mappa", "Map")}</b><span>${conf(id).map === "none" ? t("nessuna", "none") : mappa(id) ? esc(nm(mappa(id))) + (conf(id).map ? "" : " · ✨ " + t("trovata da sola", "found automatically")) : "—"}</span></div><span class="st">›</span></button>
    ${conf(id).map !== "none" ? `<div class="fl1">${t("Mappa nella pagina", "Map on the page")}</div>
    <div class="seg">${[[false, t("Normale", "Normal")], [true, t("Grande", "Large")]].map(([g, n]) => `<button class="${(conf(id).mappaGrande === true) === g ? "act" : ""}" data-act="vacMapDim" data-id="${id}" data-v="${g ? 1 : 0}">${n}</button>`).join("")}</div>
    <p class="small muted" style="margin:6px 0 4px;line-height:1.45">${t("«Grande»: la mappa occupa tutta la larghezza della scheda, sopra i comandi. In tutti e due i casi un tocco la apre a tutto schermo.", "«Large»: the map takes the full width of the card, above the controls. Either way one tap opens it full screen.")}</p>` : ""}
    <button class="li" data-act="vacBase" data-id="${id}"><span class="ic">🏠</span><div class="tx"><b>${t("Base", "Dock")}</b><span>${conf(id).base === "none" ? t("nessuna", "none") : baseDi(id) ? esc(DEVICES[baseDi(id)]?.name || "") + (conf(id).base ? "" : " · ✨ " + t("trovata da sola", "found automatically")) : t("nessuna trovata: sceglila tu", "none found: choose it")}</span></div><span class="st">›</span></button>
    ${(() => { const T = entitaBase(id, true), no = new Set(conf(id).baseNo || []), add = new Set(conf(id).baseAdd || []); return `<div class="fl1">🏠 ${t("Comandi e sensori della base", "Dock controls and sensors")}</div>
      <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Svuotamento, lavaggio, acqua pulita e sporca, asciugatura…: quelli del dispositivo della base. Togli la spunta a quelli che non vuoi vedere, ＋ ne aggiunge altri.", "Emptying, washing, clean and dirty water, drying…: the ones on the dock's device. Untick the ones you don't want to see, ＋ adds others.")}</p>
      <div class="stack">${T.map(x => `<label class="li rfc1"><input type="checkbox" data-chg="vacBaseNo" data-id="${id}" data-v="${x}" ${no.has(x) ? "" : "checked"}><div class="tx"><b>${add.has(x) ? "✋ " : ""}${esc(nomeBase(id, x))}</b><span>${esc(statoTx(x) || x)}</span></div></label>`).join("")}</div>
      <button class="add1" data-act="vacBaseAdd" data-id="${id}" style="margin-top:8px"><span>＋</span>${t("Aggiungi un comando o un sensore", "Add a control or sensor")}</button>`; })()}
    <div class="fl1">${t("Impostazioni rapide da mostrare", "Quick settings to show")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("I menu del robot (potenza, modalità, acqua del mop…) da avere sulla scheda. Senza scelta mostro i primi quattro adatti.", "The robot's menus (power, mode, mop water…) to keep on the card. Without a choice I show the first four that fit.")}</p>
    <div class="stack">${L.map(x => `<label class="li rfc1"><input type="checkbox" data-chg="vacQuick" data-id="${id}" data-v="${x}" ${Q.includes(x) ? "checked" : ""}><div class="tx"><b>${esc(shortName(x))}</b><span>${esc(S[x].state)}</span></div></label>`).join("") || `<div class="small muted">—</div>`}</div>
    ${stanze(id).length && passateOk() ? `<div class="fl1">${t("Pulizia delle stanze scelte", "Cleaning the chosen rooms")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Quante volte il robot passa su ogni stanza quando usi «Pulisci solo alcune stanze».", "How many times the robot goes over each room when you use «Clean some rooms only».")}</p>
    <div class="seg">${[1, 2, 3].map(n => `<button class="${P === n ? "act" : ""}" data-act="vacPass" data-id="${id}" data-v="${n}">${n === 1 ? t("1 passata", "1 pass") : t(`${n} passate`, `${n} passes`)}</button>`).join("")}</div>` : ""}
    ${M.length ? `<div class="fl1">${t("Manutenzione", "Maintenance")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Spazzole, filtro, mop…: quanta vita resta. Togli la spunta a quelli che non vuoi vedere.", "Brushes, filter, mop…: how much life is left. Untick the ones you don't want to see.")}</p>
    <div class="stack">${M.map(x => `<label class="li rfc1"><input type="checkbox" data-chg="vacMan" data-id="${id}" data-v="${x.id}" ${no.has(x.id) ? "" : "checked"}><div class="tx"><b>${esc(nomeRic(id, x.id))}</b><span>${Math.round(x.v)}%</span></div></label>`).join("")}</div>
    <label class="fld1"><span>${t("Da cambiare sotto (%)", "Replace below (%)")}</span><input type="number" min="1" max="80" step="1" value="${sottoRic(id)}" data-chg="vacRic" data-id="${id}">
      <small>${t(`Sotto questa percentuale la barra è rossa, fino a 20 punti sopra è arancione. Di partenza ${RIC_DEF}%.`, `Below this percentage the bar is red, up to 20 points above it's orange. Default ${RIC_DEF}%.`)}</small></label>` : ""}`;
}

/** la mappa che sceglierei da solo (per «✨ Automatico» quando ne è stata scelta una a mano) */
function mappaAuto(id) { if (!conf(id).map) return mappa(id); const v = LAYOUT.vacuums[id].map; delete LAYOUT.vacuums[id].map; try { return mappa(id); } finally { LAYOUT.vacuums[id].map = v; } }
/* ✏️ → Base: tutti i dispositivi della casa, prima quelli che sembrano una base e quelli dello stesso produttore */
const BS = { id: null, q: "" };
function sceltaBase() {
  const id = BS.id, dev = REG[id]?.device, D = DEVICES[dev] || {}, c = conf(id).base, q = BS.q.toLowerCase();
  const prima = { ...(LAYOUT.vacuums?.[id] || {}) }; let auto = null;
  if (c) { LAYOUT.vacuums[id] = { ...prima, base: undefined }; try { auto = baseDi(id); } finally { LAYOUT.vacuums[id] = prima; } } else auto = baseDi(id);
  const punti = d => (DOCK.test((DEVICES[d].name || "") + " " + (DEVICES[d].model || "")) ? 4 : 0) + (D.maker && DEVICES[d].maker === D.maker ? 2 : 0) + (DEVICES[d].via === dev ? 3 : 0);
  const L = Object.keys(DEVICES).filter(d => d !== dev && !DEVICES[d].disabled && idsDispositivo(d).some(x => BASE_DOM.test(x)) && (!q || ((DEVICES[d].name || "") + " " + (DEVICES[d].maker || "") + " " + (DEVICES[d].model || "")).toLowerCase().includes(q)))
    .sort((a, b) => punti(b) - punti(a) || String(DEVICES[a].name).localeCompare(String(DEVICES[b].name), LOC)).slice(0, 80);
  const riga = d => `<button class="pk1 ${c === d ? "sel1" : ""}" data-act="vacBasePick" data-v="${esc(d)}"><span class="tx"><b>${esc(DEVICES[d].name || d)}</b><small>${esc([DEVICES[d].maker, DEVICES[d].model].filter(Boolean).join(" · "))} · ${idsDispositivo(d).length} ${t("entità", "entities")}</small></span></button>`;
  return `<div class="sh-head"><div><h3>🏠 ${t("Base di", "Dock of")} ${esc(nm(id))}</h3><div class="small muted">${t("Il dispositivo della stazione: svuotamento, lavaggio dei panni, acqua…", "The station's device: emptying, mop washing, water…")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <input id="vb2q" class="pk1q" type="search" placeholder="🔍 ${t("Cerca un dispositivo…", "Search a device…")}" value="${esc(BS.q)}" autocomplete="off">
    <div class="pkl1"><button class="pk1 ${!c ? "sel1" : ""}" data-act="vacBasePick" data-v=""><span class="tx"><b>✨ ${t("Automatico", "Automatic")}</b><small>${auto ? esc(DEVICES[auto]?.name || "") : t("non ne trovo una", "I can't find one")}</small></span></button>
      <button class="pk1 ${c === "none" ? "sel1" : ""}" data-act="vacBasePick" data-v="none"><span class="tx"><b>🚫 ${t("Nessuna", "None")}</b><small>${t("il robot non ha una base a parte", "the robot has no separate dock")}</small></span></button></div>
    <div class="fl1">${t("Dispositivi", "Devices")}</div><div class="pkl1">${L.map(riga).join("") || `<div class="empty">${t("Nessun risultato.", "No results.")}</div>`}</div>`;
}
document.addEventListener("input", e => { if (e.target.id === "vb2q") { BS.q = e.target.value; render(); } });
Object.assign(ACT, {
  vac: el => svc("vacuum", el.dataset.v, {}, { entity_id: el.dataset.id }),
  vacRoom: el => { const id = el.dataset.id, v = isNaN(+el.dataset.v) ? el.dataset.v : +el.dataset.v, L = sel[id] = sel[id] || []; const i = L.indexOf(v); i < 0 ? L.push(v) : L.splice(i, 1); render(); },
  vacRooms: el => { const id = el.dataset.id, L = [...(sel[id] || [])];
    pulisciStanze(id, L).then(() => { toast("🤖 " + t("Partito", "Started")); sel[id] = []; giro[id] = { ids: L, t: Date.now() }; }).catch(() => {}); },
  vacReset: el => svc("button", "press", {}, { entity_id: el.dataset.id }).then(() => toast("↺ " + nm(el.dataset.id))),
  vacEdit: el => { const id = el.dataset.id; openSheet(() => config(id)); },
  vacPass: el => { const id = el.dataset.id, n = +el.dataset.v; salvaV(id, c => { if (n > 1) c.passate = n; else delete c.passate; }, "🤖 " + (n === 1 ? t("1 passata", "1 pass") : t(`${n} passate`, `${n} passes`))); },
  vacMap: el => { const id = el.dataset.id, c = conf(id).map; scegli({ titolo: "🗺️ " + esc(nm(id)), sotto: t("Tutte le telecamere e le immagini della casa, anche di altri dispositivi.", "Every camera and image in the house, from other devices too."), area: areaOf(id),
    filtro: x => /^(camera|image)\./.test(x), attuale: c || "", auto: mappaAuto(id), nessuno: true,
    onPick: v => salvaV(id, x => { x.map = v || undefined; }, "🗺️ " + (v === "none" ? t("Nessuna mappa", "No map") : v ? nm(v) : t("Automatica", "Automatic"))) }); },
  vacBase: el => { BS.id = el.dataset.id; BS.q = ""; openSheet(sceltaBase); },
  vacMapDim: el => { const id = el.dataset.id, g = el.dataset.v === "1"; salvaV(id, c => { c.mappaGrande = g || undefined; }, "🗺️ " + (g ? t("Mappa grande", "Large map") : t("Mappa normale", "Normal map"))); },
  vacMapFull: el => apriMappa(el.dataset.id),
  vacBasePick: el => { const id = BS.id, v = el.dataset.v; closeSheet(); salvaV(id, c => { c.base = v || undefined; }, "🏠 " + (v === "none" ? t("Nessuna base", "No dock") : v ? DEVICES[v]?.name || v : t("Automatica", "Automatic"))); },
  vacBaseAdd: el => { const id = el.dataset.id, qui = new Set(entitaBase(id, true));
    scegli({ titolo: "＋ " + t("Base", "Dock"), sotto: t("Pulsanti, interruttori, menu e sensori: compaiono nel gruppo «🏠 Base».", "Buttons, switches, menus and sensors: they show in the «🏠 Dock» group."), auto: false, attuale: null,
      filtro: x => BASE_DOM.test(x) && !qui.has(x), onPick: x => x && x !== "none" && salvaV(id, c => { c.baseAdd = [...new Set([...(c.baseAdd || []), x])]; c.baseNo = (c.baseNo || []).filter(y => y !== x); if (!c.baseNo.length) c.baseNo = undefined; }, "＋ " + nm(x)) }); },
  vacBaseBtn: el => svc("button", "press", {}, { entity_id: el.dataset.id }).then(() => toast("▶ " + nm(el.dataset.id))).catch(() => {}),
  vacOpt: el => { const x = el.dataset.id, v = el.dataset.v; if (S[x]?.state === v) return;
    svc("select", "select_option", { option: v }, { entity_id: x }).then(() => toast("💧 " + parolaM(v))).catch(() => {}); },
  vacStorico: el => { const id = el.dataset.id, x = storico(id)[+el.dataset.i]; if (!x?.url) return;
    openSheet(() => `<div class="sh-head"><div><h3>🕘 ${x.q != null ? esc(giornoOra(x.q)) : esc(x.tx)}</h3><div class="small muted">${esc(nm(id))} · ${esc(x.tipo)}${x.fine === "ok" ? " · ✓ " + t("completata", "completed") : x.fine === "ko" ? " · " + t("interrotta", "interrupted") : ""}</div></div><button class="x" data-act="sheetClose">×</button></div>
      <img class="vh1img" src="${esc(x.url)}" alt="${t("Percorso della pulizia", "Cleaning path")}">`); },
  vacNum: el => { const x = el.dataset.id, a = S[x].attributes, v = Math.round((+S[x].state + +el.dataset.d) * 1000) / 1000;
    svc("number", "set_value", { value: Math.max(+(a.min ?? -Infinity), Math.min(+(a.max ?? Infinity), v)) }, { entity_id: x }).catch(() => {}); },
});
{
  CHG.vacWet = el => { const x = el.dataset.id, v = +el.value; svc("number", "set_value", { value: v }, { entity_id: x }).then(() => toast("💧 " + t(`Umidità del mocio: ${v}`, `Mop wetness: ${v}`))).catch(() => {}); };
  /* mentre si trascina il cursore dell'umidità, il numero accanto segue il dito (si invia solo quando lo lasci) */
  document.addEventListener("input", e => { const el = e.target; if (el.dataset?.chg !== "vacWet") return; const b = document.querySelector(`[data-wetv="${CSS.escape(el.dataset.id)}"]`); if (b) b.textContent = el.value; });
  CHG.vacSel = el => svc("select", "select_option", { option: el.value }, { entity_id: el.dataset.id });
  CHG.vacQuick = el => { const id = el.dataset.id, x = el.dataset.v, cur = rapide(id);
    cambia(l => { l.vacuums = l.vacuums || {}; l.vacuums[id] = { ...(l.vacuums[id] || {}), quick: el.checked ? [...new Set([...cur, x])] : cur.filter(q => q !== x) }; }); };
  /* manutenzione: spunta tolta = non la mostro; soglia dei ricambi */
  CHG.vacBaseNo = el => { const id = el.dataset.id, x = el.dataset.v, on = el.checked;
    salvaV(id, c => { const L = new Set(c.baseNo || []); if (on) L.delete(x); else L.add(x); c.baseNo = L.size ? [...L] : undefined;
      if (!on && (c.baseAdd || []).includes(x)) { c.baseAdd = c.baseAdd.filter(y => y !== x); c.baseNo = [...L].filter(y => y !== x); if (!c.baseAdd.length) c.baseAdd = undefined; if (!c.baseNo.length) c.baseNo = undefined; } }); };
  CHG.vacMan = el => { const id = el.dataset.id, x = el.dataset.v, on = el.checked;
    salvaV(id, c => { const L = new Set(c.noManut || []); if (on) L.delete(x); else L.add(x); c.noManut = L.size ? [...L] : undefined; }); };
  CHG.vacRic = el => { const id = el.dataset.id, v = Math.round(+String(el.value).replace(",", "."));
    if (!(v >= 1 && v <= 80)) { el.value = sottoRic(id); return toast(t("Scrivi un numero da 1 a 80", "Enter a number from 1 to 80"), true); }
    salvaV(id, c => { c.ricambi = v === RIC_DEF ? undefined : v; }, "🔧 " + t(`Da cambiare sotto il ${v}%`, `Replace below ${v}%`)); };
}

/* ---------- scheda oggetto (oggetti.js): il robot disegnato, la mappa con le stanze da toccare, le parti del robot ---------- */
const giro = {};   // stanze chieste da questa plancia, nell'ordine in cui le hai toccate (per dire «sto pulendo la cucina, poi il corridoio»)
const STATI_R = ["cleaning", "docked", "returning", "paused", "idle", "error"];
const kRobot = id => !ok(id) ? "idle" : STATI_R.includes(S[id].state) ? S[id].state : "idle";
const inCarica = id => { const b = batteria(id); return attr(id, "charging") === true || (S[id]?.state === "docked" && b != null && b < 100); };
/* la stanza che sta pulendo, se il robot lo dice (attributo o sensore dello stesso dispositivo) */
const STANZA_ORA = /current_room|current_segment|cleaning_room|stanza_attuale|stanza_corrente|current_area/i;
function stanzaOra(id) {
  const R = stanze(id), daId = v => { const r = R.find(x => String(x.id) === String(v)); return r ? r.nome : null; };
  for (const k of ["current_room", "current_segment", "cleaning_room", "room_name"]) { const v = attr(id, k); if (v != null && v !== "" && typeof v !== "object") return daId(v) || (isNaN(+v) ? String(v) : null); }
  const x = delDispositivo(id, e => e.startsWith("sensor.") && STANZA_ORA.test(e) && ok(e))[0];
  return x ? daId(S[x].state) || (isNaN(+S[x].state) ? S[x].state : null) : null;
}
const nomeStanzaR = (id, rid) => stanze(id).find(r => String(r.id) === String(rid))?.nome || null;
const ricambiBassi = id => manutenzione(id).filter(x => x.v < sottoRic(id)).sort((a, b) => a.v - b.v);
function fraseRobot(id) {
  if (!ok(id)) return t(`${em("Non ti sento")}: forse sono spento o senza Wi‑Fi.`, `${em("I can't hear you")}: maybe I'm off or without Wi‑Fi.`);
  const st = S[id].state, b = batteria(id), err = attr(id, "error"), errOk = !err || /no.?error|none|^0$/i.test(String(err));
  let f;
  if (st === "error" || !errOk) f = t(`Ho un problema: ${em(String(err || "errore").replace(/_/g, " "))}.`, `I have a problem: ${em(String(err || "error").replace(/_/g, " "))}.`);
  else if (st === "cleaning") {
    const g = giro[id] && Date.now() - giro[id].t < 4 * 3600e3 ? giro[id].ids.map(r => nomeStanzaR(id, r)).filter(Boolean) : [], ora = stanzaOra(id);
    const dopo = ora ? g.slice(g.findIndex(n => n.toLowerCase() === ora.toLowerCase()) + 1).filter(n => n.toLowerCase() !== ora.toLowerCase()) : [];
    const prog = attr(id, "cleaning_progress");
    if (ora) f = t(`Sto pulendo ${em(articolo(ora))}`, `I'm cleaning ${em(articolo(ora))}`) + (g.length && dopo.length && g.some(n => n.toLowerCase() === ora.toLowerCase()) ? t(", poi ", ", then ") + esc(dopo.map(articolo).join(t(" e ", " and "))) : "") + ".";
    else if (g.length) f = t(`Sto pulendo ${em(g.map(articolo).join(", ").replace(/, ([^,]*)$/, " e $1"))}.`, `I'm cleaning ${em(g.map(articolo).join(", ").replace(/, ([^,]*)$/, " and $1"))}.`);
    else f = t(`Sto ${em("pulendo casa")}`, `I'm ${em("cleaning the house")}`) + (prog ? t(`: sono al ${prog}%.`, `: ${prog}% done.`) : ".");
    if (b != null && b < 20) f += " " + t(`La batteria è al ${Math.round(b)}%: tra poco torno alla base.`, `Battery at ${Math.round(b)}%: I'll head back soon.`);
  }
  else if (st === "returning") f = t(`${em("Torno alla base")}`, `${em("Heading back to the dock")}`) + (b != null && b < 30 ? t(" a ricaricarmi.", " to recharge.") : ".");
  else if (st === "paused") f = t(`Sono ${em("in pausa")}. Riprendo quando vuoi.`, `I'm ${em("paused")}. I'll carry on whenever you like.`);
  else if (st === "docked") {
    f = inCarica(id) && b != null ? t(`Sono ${em("alla base")} e mi sto ricaricando: batteria al ${Math.round(b)}%.`, `I'm ${em("on the dock")}, charging: battery at ${Math.round(b)}%.`)
      : t(`Sono ${em("alla base")}`, `I'm ${em("on the dock")}`) + (b != null ? t(`, carico al ${Math.round(b)}%. Pronto quando vuoi.`, `, charged to ${Math.round(b)}%. Ready when you are.`) : t(". Pronto quando vuoi.", ". Ready when you are."));
    const a = attr(id, "cleaned_area"), tm = attr(id, "cleaning_time");
    if (a != null && tm != null && +a > 0 && !ricambiBassi(id).length) f += " " + t(`L'ultima volta ho pulito ${fnum(a, 0)} m² in ${fnum(tm, 0)} minuti.`, `Last time I cleaned ${fnum(a, 0)} m² in ${fnum(tm, 0)} minutes.`);
  }
  else f = t(`Sono ${em("fermo")}. Tocca e parto.`, `I'm ${em("stopped")}. Tap and I'll go.`);
  const R = ricambiBassi(id)[0];
  if (R && !["cleaning", "error"].includes(st) && errOk) f += " " + t(`${esc(nomeRic(id, R.id))}: ${em(Math.round(R.v) + "%")}, da cambiare.`, `${esc(nomeRic(id, R.id))}: ${em(Math.round(R.v) + "%")}, needs replacing.`);
  return f;
}
const vistaMappa = {};   // per robot: al centro la mappa invece del disegno (su questo dispositivo, finché resta aperta la plancia)
function comandiRobot(id) {
  const st = S[id].state, off = !ok(id), b = (v, ic, txt, pri) => ({ act: "vac", id, v, ic, txt, pri, off });
  if (st === "cleaning") return [b("pause", "⏸", t("Pausa", "Pause"), true), b("return_to_base", "🏠", t("Alla base", "Dock"))];
  if (st === "paused") return [b("start", "▶", t("Riprendi", "Resume"), true), b("return_to_base", "🏠", t("Alla base", "Dock")), b("stop", "⏹", t("Ferma", "Stop"))];
  if (st === "returning") return [b("start", "▶", t("Pulisci tutto", "Clean all"), true), b("stop", "⏹", t("Ferma", "Stop"))];
  return [b("start", "▶", t("Pulisci tutto", "Clean all"), true), st !== "docked" ? b("return_to_base", "🏠", t("Alla base", "Dock")) : null, b("locate", "📍", t("Trova", "Locate"))].filter(Boolean);
}
function extraRobot(id) {
  const R = stanze(id), scelte = sel[id] || [], M = manutenzione(id);
  return `${R.length ? `<div class="fl1">${t("Tocca le stanze da pulire", "Tap the rooms to clean")}</div>
    <div class="vr1 og1st">${R.map(r => `<button class="${scelte.includes(r.id) ? "on" : ""}" data-act="vacRoom" data-id="${id}" data-v="${r.id}">${scelte.includes(r.id) ? `<i>${scelte.indexOf(r.id) + 1}</i>` : ""}${esc(r.nome)}</button>`).join("")}</div>
    ${scelte.length ? `<button class="btn pri og1sp" data-act="vacRooms" data-id="${id}">▶ ${t(`Pulisci ${scelte.length} stanz${scelte.length === 1 ? "a" : "e"}`, `Clean ${scelte.length} room${scelte.length === 1 ? "" : "s"}`)}${passate(id) > 1 && passateOk() ? " · " + t(`${passate(id)} passate`, `${passate(id)} passes`) : ""}</button>` : ""}` : ""}
    ${M.length ? `<div class="fl1">${t("Parti del robot", "Robot parts")}</div><div class="stack">${M.map(x => `<div class="vmn1"><span>${esc(nomeRic(id, x.id))}</span><span class="bar1"><i style="width:${Math.max(3, x.v)}%;background:${x.v < sottoRic(id) ? "var(--red)" : x.v < sottoRic(id) + 20 ? "var(--orange)" : "var(--green)"}"></i></span><b>${Math.round(x.v)}%</b>${x.reset && isAdmin() ? `<button class="btn sm" data-act="vacReset" data-id="${x.reset}" title="${t("Azzera dopo la sostituzione", "Reset after replacing")}">↺</button>` : ""}</div>`).join("")}</div>` : ""}`;
}
registra("robot", {
  nome: () => t("Robot", "Vacuums"), icona: "🤖", ordine: 30, pagina: "robot",
  elenco: () => ents("vacuum"), esiste: id => !!S[id] && id.startsWith("vacuum."),
  titolo: id => nm(id), luogo: id => AREAS[areaOf(id)]?.name || "",
  stato: id => { if (!ok(id)) return "na"; const st = S[id].state, err = attr(id, "error"); if (st === "error" || (err && !/no.?error|none|^0$/i.test(String(err)))) return "bad";
    return ["cleaning", "returning"].includes(st) ? "run" : st === "paused" ? "warn" : ricambiBassi(id).length ? "warn" : "ok"; },
  frase: fraseRobot,
  semplice: id => { if (!ok(id)) return t("Non raggiungibile", "Unavailable"); const st = S[id].state, b = batteria(id), ora = st === "cleaning" ? stanzaOra(id) : null;
    return [STATO()[st] || String(attr(id, "status") || st).replace(/_/g, " "), ora, b != null ? Math.round(b) + "%" + (inCarica(id) ? " ⚡" : "") : ""].filter(Boolean).join(" · "); },
  disegno: (id, m) => m === "xl" && vistaMappa[id] && mappa(id) ? imgMappa(id, mappa(id), "og1mp")
    : `<span class="apv1 og1v ${m}">${disegnoRobot(kRobot(id), { off: !ok(id), carica: inCarica(id), piccolo: m !== "xl" })}</span>`,
  angolo: id => mappa(id) ? `<button class="og1sw" data-act="ogMappa" data-id="${id}">${vistaMappa[id] ? "🤖 " + t("Robot", "Robot") : "🗺️ " + t("Mappa", "Map")}</button>` : "",
  comandi: comandiRobot,
  dati: id => { const b = batteria(id), a = attr(id, "cleaned_area"), tm = attr(id, "cleaning_time"), pr = attr(id, "cleaning_progress"), fs = attr(id, "fan_speed");
    return [b != null ? ["🔋", Math.round(b) + "%" + (inCarica(id) ? " ⚡" : ""), b < 20 ? "bad" : ""] : null, S[id].state === "cleaning" && pr ? ["📈", pr + "%"] : null,
      a != null ? ["📐", fnum(a, 0) + " m²"] : null, tm != null ? ["⏱", fnum(tm, 0) + " min"] : null, fs ? ["🌀", esc(String(fs).replace(/_/g, " "))] : null]; },
  extra: extraRobot,
  gesti: id => { if (!ok(id) || vistaMappa[id]) return {};
    const st = S[id].state, vac = v => svc("vacuum", v, {}, { entity_id: id }).then(() => toast({ start: "▶ " + t("Parto", "Starting"), pause: "⏸ " + t("In pausa", "Paused"), return_to_base: "🏠 " + t("Torno alla base", "Heading home"), locate: "📍 " + t("Eccomi!", "Here I am!") }[v])).catch(() => {});
    return { tocco: () => vac(st === "cleaning" ? "pause" : "start"), lungo: () => vac(st === "docked" ? "locate" : "return_to_base"),
      aiuto: t("Tocca il robot per farlo partire o metterlo in pausa · tienilo premuto per mandarlo alla base", "Tap the robot to start or pause it · press and hold to send it to the dock") };
  },
});
ACT.ogMappa = el => { const id = el.dataset.id; vistaMappa[id] = !vistaMappa[id]; render(); };
/** riga del robot nella finestra della stanza (Home) */
VISTE.oggRigaVac = id => !schedeGrandi() || !S[id] ? "" : `<button class="li og1li" data-act="ogApri" data-k="robot:${esc(id)}"><span class="apv1 og1v xs2">${disegnoRobot(kRobot(id), { off: !ok(id), carica: inCarica(id), piccolo: true })}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc(frase("robot:" + id, { testo: true }))}</span></div><span class="st">›</span></button>`;

function pagina() {
  const V = ents("vacuum");
  return `<div class="g g3">${V.map(id => item(id, robot(id))).join("")}
    ${!V.length ? card("🤖 " + t("Robot", "Vacuums"), empty(t("Nessun robot aspirapolvere.", "No robot vacuum.")) + addBtn(["vacuum"], { big: true }), { cls: "span3" }) : UI.edit ? `<section class="card span3">${addBtn(["vacuum"], { big: true })}</section>` : ""}</div>`;
}
/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Il robot aspirapolvere: avvia, ferma, rimanda alla base, stanze, mappa e ricambi.", "Your robot vacuum: start, stop, send home, rooms, map and parts."),
  serve: t("Un robot aspirapolvere in Home Assistant (per esempio Roborock o Dreame).", "A robot vacuum in Home Assistant (for example Roborock or Dreame)."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps.")], link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]],
  anteprima: [["🤖", "Robot", t("pulisce la cucina", "cleaning the kitchen"), "81%", 81]] };
page("robot", { richiede: RICHIEDE, title: t("Robot", "Vacuum"), short: "Robot", icon: "🤖", order: 35, editable: true, show: () => ents("vacuum").length > 0, badge: () => ents("vacuum").some(id => S[id].state === "cleaning" || S[id].state === "error"), render: pagina });
