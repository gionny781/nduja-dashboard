/* Persone: foto, dove sono e da quando, distanza da casa, batteria del telefono (e se è in carica).
   Il telefono si trova da solo tra i dispositivi della persona; con ✏️ si sceglie a mano. */
import { S, REG, ACT, CHG, LAYOUT, UI, t, esc, fnum, nm, nmHA, ok, val, attr, unit, ents, ago, km, card, saveLayout, toast, openSheet, closeSheet,
  deviceClass, allEnts, ordina, idsDispositivo, excluded, LOC, ws, cached, idsDi, isAdmin, myHA, durata, render, ESEMPIO, VISTE } from "./core.js";
import { item, addBtn, cambia, mostra } from "./edit.js";
import { TRASCINA, salvaOrdine } from "./trascina.js";

const TELEFONO = /iphone|phone|pixel|galaxy|sm_[a-z]|android|oneplus|xiaomi|redmi|huawei|motorola|moto_|nokia|oppo|realme|poco/i;
const conf = pid => (LAYOUT.people || {})[pid] || {};

/* ---------- batteria del telefono (0.8.2, #4) ----------
   Sul dispositivo del telefono ci possono essere più sensori «battery»: il livello vero, ma anche la salute della batteria (spesso in %),
   la temperatura, lo stato di carica… Prima il livello (battery_level / livello_batteria), poi un sensore «battery» in % con un valore 0–100;
   gli altri (salute, stato, temperatura, potenza, tensione, cicli…) non valgono mai. */
const LIVELLO = /battery_level|battery_percent|livello_(della_)?batteria|percentuale_batteria|battery level|livello (della )?batteria/i;
const NON_LIVELLO = /health|salute|stato|state|temp|charg|ricaric|power|potenza|volt|tension|current|corrente|cycle|cicli|capacit|time|tempo|plus/i;
function puntiBatteria(id) {
  if (!id.startsWith("sensor.")) return -1;
  const s = id + " " + nmHA(id), liv = LIVELLO.test(s), dc = deviceClass(id) === "battery";
  if (!liv && (!dc || NON_LIVELLO.test(s))) return -1;
  const u = unit(id); if (u && u !== "%") return -1;
  if (ok(id)) { const v = val(id); if (v == null || v < 0 || v > 100) return -1; }
  return (liv ? 4 : 0) + (dc ? 2 : 0) + (u === "%" ? 1 : 0) + (ok(id) ? 1 : 0);
}
/** quando è arrivato l'ultimo dato di un'entità (ms, 0 se non si sa) */
const agg = id => { const v = Date.parse(S[id]?.last_updated || S[id]?.last_changed || ""); return isNaN(v) ? 0 : v; };
/** il sensore del livello della batteria di un dispositivo (o null); a pari punti il più aggiornato */
function livelloDi(dev) {
  let best = null, top = 0;
  for (const id of dev ? idsDispositivo(dev) : []) { const p = puntiBatteria(id); if (p > top || (p === top && p > 0 && agg(id) > agg(best))) { top = p; best = id; } }
  return best;
}
/** il tracker scelto in ✏️ («Posizione da») vale come telefono solo se è suo o è dell'app di Home Assistant (non l'auto, non il tablet di casa) */
function trackerScelto(pid) {
  const x = conf(pid).tracker;
  return x && S[x] && ((attr(pid, "device_trackers") || []).includes(x) || REG[x]?.platform === "mobile_app") ? x : null;
}
/** telefono della persona: il tracker scelto in ✏️ se è un telefono, altrimenti quello che sembra di più un telefono (con la batteria, col GPS).
    0.8.8.2 (#24): prima il telefono dell'app di Home Assistant (mobile_app); a pari punti quello che ha mandato dati più di recente.
    Così un vecchio telefono rimasto collegato alla persona (o il telefono registrato due volte dopo aver reinstallato l'app),
    con la batteria ferma all'ultimo valore, non passa davanti a quello che si usa adesso. */
function telefono(pid) {
  const sc = trackerScelto(pid); if (sc && livelloDi(REG[sc]?.device)) return sc;
  const tr = (attr(pid, "device_trackers") || []).filter(id => S[id]);
  const batt = id => livelloDi(REG[id]?.device);
  const punti = id => (TELEFONO.test(id + nm(id)) ? 4 : 0) + (batt(id) ? 3 : 0) + (REG[id]?.platform === "mobile_app" ? 2 : 0) + (attr(id, "source_type") === "gps" ? 1 : 0) + (ok(id) ? 1 : 0)
    - (/watch|ipad|[._]tab[._]|tablet|lenovo/i.test(id) ? 5 : 0);
  const fresco = id => Math.max(agg(id), batt(id) ? agg(batt(id)) : 0);
  return tr.sort((a, b) => punti(b) - punti(a) || fresco(b) - fresco(a))[0] || null;
}
/** sensori dello stesso dispositivo del telefono */
function sulTelefono(pid, pred) {
  const tel = telefono(pid), dev = tel && REG[tel]?.device;
  return dev ? idsDispositivo(dev).filter(id => pred(id)) : [];
}
const batteriaDi = pid => (conf(pid).battery && S[conf(pid).battery] ? conf(pid).battery : null) || livelloDi(REG[telefono(pid)]?.device) || null;
function inCarica(pid) {
  const c = conf(pid).charging || sulTelefono(pid, id => (id.startsWith("binary_sensor.") && deviceClass(id) === "battery_charging") || (id.startsWith("sensor.") && /battery_state|stato_batteria|charger|ricarica/i.test(id)))[0];
  if (!c || !ok(c)) return false;
  const s = String(S[c].state).toLowerCase().replace(/_/g, " ").trim();
  /* «discharging», «not charging», «non in carica», «none» (nessun caricatore): non è in carica (fino alla 0.8.1 «discharging» sembrava in carica) */
  if (s === "off" || /dis|not|non|none|nessun|unplugged|scollegat/.test(s)) return false;
  return s === "on" || /charging|in carica|in ricarica|full|piena|completa|^ac$|usb|wireless/.test(s);
}

/** dove si trova la persona: le coordinate della persona; se non le ha (es. la persona segue anche il tracker del router o del Wi-Fi),
    quelle del suo tracker GPS più recente, come fanno le schede «person card» (0.7.65-dev2). Con ✏️ si sceglie a mano il tracker. */
/** coordinate di un'entità: latitude/longitude, oppure l'attributo «gps» [lat, lon] (o "lat,lon") che usano alcuni tracker (0.8.2, #4) */
export function coordinate(id) {
  const a = S[id]?.attributes; if (!a) return null;
  const n = v => v == null || v === "" || isNaN(+v) ? null : +v;
  let lat = n(a.latitude), lon = n(a.longitude);
  if (lat == null || lon == null) {
    const g = Array.isArray(a.gps) ? a.gps : typeof a.gps === "string" ? a.gps.split(/[,;\s]+/) : null;
    if (g && g.length >= 2) { lat = n(g[0]); lon = n(g[1]); }
  }
  return lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0) ? null : { lat, lon };
}
const conGps = id => !!coordinate(id);
/** tracker della persona col GPS, dal più recente */
const trackerGps = pid => (attr(pid, "device_trackers") || []).filter(conGps).sort((x, y) => (S[y].last_updated || "").localeCompare(S[x].last_updated || ""));
function posizione(pid) {
  const scelto = conf(pid).tracker;
  if (scelto && conGps(scelto)) return { ...coordinate(scelto), da: scelto };
  if (conGps(pid)) return { ...coordinate(pid), da: pid };
  const T = trackerGps(pid);
  return T[0] ? { ...coordinate(T[0]), da: T[0] } : null;
}
const kmDaCasa = p => { const h = coordinate("zone.home"); return p && h ? km(p.lat, p.lon, h.lat, h.lon) : null; };
/** indirizzo corto dal sensore «posizione geocodificata» dell'app di Home Assistant sul telefono (se c'è) */
function indirizzo(pid) {
  const g = conf(pid).address || sulTelefono(pid, id => id.startsWith("sensor.") && /geocoded|posizione_geocodificata/i.test(id))[0];
  if (!g || !ok(g)) return "";
  const a = S[g].attributes, loc = a.locality || a.Locality || a.sub_administrative_area || "", via = a.thoroughfare || a.Thoroughfare || "";
  return [via, loc].filter(Boolean).join(", ") || String(S[g].state).split(",").slice(0, 2).join(",").trim();
}
/* si avvicina o si allontana: confronto con la distanza di qualche minuto fa (ricordata in questa scheda del browser) */
const PRIMA = (() => { try { return JSON.parse(sessionStorage.getItem("nduja_pplDist") || "{}"); } catch { return {}; } })();
function verso(pid, d) {
  if (d == null) { delete PRIMA[pid]; return 0; }
  const ora = Date.now(), p = PRIMA[pid];
  if (!p || ora - p.t > 30 * 60000) { PRIMA[pid] = { d, t: ora, v: 0 }; }
  else if (ora - p.t > 90000 && Math.abs(d - p.d) > Math.max(0.2, p.d * 0.03)) { PRIMA[pid] = { d, t: ora, v: d < p.d ? -1 : 1 }; }
  try { sessionStorage.setItem("nduja_pplDist", JSON.stringify(PRIMA)); } catch {}
  return PRIMA[pid].v;
}
/* Distanza da casa (0.8.2, #4):
   - fuori o in un'altra zona: dalla posizione (persona, tracker scelto o GPS più recente, anche con l'attributo «gps»);
   - fuori ma nessun tracker ha il GPS (per esempio solo quello del router): lo si dice nella scheda, invece di non mostrare niente;
   - a casa: per Home Assistant è a casa (vale il router o il Wi-Fi) e la plancia mostra «A casa», come Home Assistant. Se però un GPS aggiornato
     DOPO che è arrivata a casa la dà lontana, lo si scrive sotto, in piccolo: di solito è il Wi-Fi che non si è ancora accorto che è uscita. */
function gpsLontano(pid) {
  const da = S[pid].last_changed || "", T = trackerGps(pid).filter(id => (S[id].last_updated || "") > da && Date.now() - new Date(S[id].last_updated).getTime() < 3 * 3600e3);
  const d = T[0] ? kmDaCasa(coordinate(T[0])) : null, r = Math.max(0.1, (+attr("zone.home", "radius") || 100) / 1000);
  return d != null && d > Math.max(1, r * 3) ? d : null;
}
export function info(pid) {
  const p = S[pid], a = p.attributes, z = p.state;
  const casa = z === "home", pos = posizione(pid);
  const dist = !casa && pos ? kmDaCasa(pos) : null;
  const tr = (a.device_trackers || []).filter(id => S[id]);
  const b = batteriaDi(pid);
  return { pid, nome: nm(pid), foto: a.entity_picture, casa, zona: z === "home" ? t("A casa", "Home") : z === "not_home" ? t("Fuori", "Away") : (S["zone." + z]?.attributes.friendly_name || z),
    da: p.last_changed, dist, verso: casa ? 0 : verso(pid, dist), dove: casa ? "" : indirizzo(pid), bat: b ? val(b) : null, batAgg: b && val(b) != null ? agg(b) : 0, carica: inCarica(pid),
    noGps: !casa && !pos && ok(pid) && tr.length ? tr.length : 0, gpsLontano: casa ? gpsLontano(pid) : null };
}
/** sotto quanti km si scrive «↘ si avvicina» (0.8.31, #25): 5, o quelli scelti in ✏️ di una persona (vale per tutta la casa: LAYOUT.arrivi.km).
    Gli stessi km decidono quando arriva «sta arrivando» sul telefono degli altri (fuoricasa.js) */
export const KM_VICINO = 5;
export const vicinoKm = () => { const v = +(LAYOUT.arrivi || {}).km; return v >= 0.5 && v <= 200 ? Math.round(v * 10) / 10 : KM_VICINO; };
const kmTesto = d => d < 1 ? Math.round(d * 1000) + " m" : fnum(d, d < 10 ? 1 : 0) + " km";

/* da quanto non arriva la batteria (0.8.8.2, #24): oltre un'ora lo scrivo («80% · 3 h fa»), così un dato vecchio non sembra fresco.
   Su iPhone l'app di Home Assistant manda la batteria solo quando si aggiorna in background: spesso ogni tanto, non di continuo. */
const daQuando = ms => !ms || Date.now() - ms <= 3600e3 ? "" : (Date.now() - ms >= 864e5 ? t("dal ", "since ") : "") + ago(new Date(ms).toISOString());
const vecchia = i => daQuando(i.batAgg);
function scheda(i) {
  const v = vecchia(i);
  const bat = i.bat == null ? "" : `<span class="pb2 ${i.bat < 20 && !i.carica ? "low" : ""}"><i style="width:${Math.max(4, Math.min(100, i.bat))}%"></i></span><em>${Math.round(i.bat)}%${i.carica ? " ⚡" : ""}</em>${v ? `<small class="bv2" title="${t("Valore della batteria fermo da: ", "Battery value unchanged since: ")}${esc(v)}">· ${esc(v)}</small>` : ""}`;
  return `<button class="ps2 ${i.casa ? "home" : ""}" data-act="pplApri" data-id="${i.pid}">
    <span class="av2" style="${i.foto ? `background-image:url('${esc(i.foto)}')` : ""}">${i.foto ? "" : esc(i.nome[0] || "?")}<b></b></span>
    <strong>${esc(i.nome)}</strong>
    <span class="zn2">${i.casa ? "🏠" : "📍"} ${esc(i.zona)}</span>
    <small>${t("da", "for")} ${esc(ago(i.da).replace(t(" fa", " ago"), ""))}</small>
    ${i.dist != null && conf(i.pid).noDist !== true ? `<span class="ds2">${esc(t(`${kmTesto(i.dist)} da casa`, `${kmTesto(i.dist)} from home`))}${i.verso < 0 && i.dist <= vicinoKm() ? ` · <b class="v2 in">↘ ${t("si avvicina", "coming closer")}</b>` : i.verso > 0 ? ` · <b class="v2 out">↗ ${t("si allontana", "moving away")}</b>` : ""}</span>` : ""}
    ${i.noGps && conf(i.pid).noDist !== true ? `<span class="ng2">${i.noGps > 1 ? t("Distanza non disponibile: i suoi tracker non hanno il GPS", "Distance not available: their trackers have no GPS") : t("Distanza non disponibile: questo tracker non ha il GPS", "Distance not available: this tracker has no GPS")}</span>` : ""}
    ${i.gpsLontano != null && conf(i.pid).noDist !== true ? `<span class="ng2" title="${t("Home Assistant la dà a casa (Wi-Fi o router), ma il GPS del telefono, più recente, dice altro", "Home Assistant says home (Wi-Fi or router), but the phone's newer GPS says otherwise")}">📡 ${esc(t(`il GPS dice ${kmTesto(i.gpsLontano)} da casa`, `GPS says ${kmTesto(i.gpsLontano)} from home`))}</span>` : ""}
    ${i.dove ? `<span class="ad2">📌 ${esc(i.dove)}</span>` : ""}
    ${bat ? `<span class="bt2">📱 ${bat}</span>` : ""}
  </button>`;
}
/** persone nell'ordine scelto trascinandole in ✏️ Modifica (LAYOUT.ordine.persone) */
const persone = () => ordina(ents("person"), "persone");
TRASCINA.persone = { nome: nm, salva: ({ ids }) => salvaOrdine("persone", persone(), ids) };
/** persone tolte apposta dalla plancia (✏️ → ✕): in ✏️ Modifica si rimettono da qui (0.8.2, #4) */
const nascoste = () => allEnts("person").filter(excluded).sort((a, b) => nm(a).localeCompare(nm(b)));
function rigaNascoste() {
  const N = nascoste(); if (!N.length) return "";
  return `<div class="pph2"><span>🙈 ${t("Persone nascoste:", "Hidden people:")}</span>${N.map(p => `<button class="btn sm" data-act="pplMostra" data-id="${p}">${esc(nm(p))} · ${t("Mostra", "Show")}</button>`).join("")}</div>`;
}
export function personeCard() {
  const P = persone();
  if (!P.length && !UI.edit) return "";
  return card("👥 " + t("Persone", "People"), `<div class="pg2" ${UI.edit ? `data-tr="persone"` : ""}>${P.map(p => item(p, scheda(info(p)))).join("")}${addBtn(["person"], { label: t("Aggiungi persona", "Add person") })}</div>
    ${UI.edit ? rigaNascoste() : ""}
    ${UI.edit ? `<div class="small muted" style="margin-top:10px">${t("Le persone nuove si creano in Home Assistant: Impostazioni → Persone. Poi compaiono qui con ＋.", "New people are created in Home Assistant: Settings → People. Then add them here with ＋.")}</div>` : ""}`, { cls: P.length > 2 ? "span2" : "" });
}

/* ---------- ✏️ di una persona: telefono, batteria, distanza ---------- */
let bozza = null, chi = null;
function config() {
  const pid = chi, c = { ...conf(pid), ...(bozza || {}) }, i = info(pid);
  /* i sensori dei telefoni della persona per primi; per ognuno il valore e da quanto non si aggiorna (0.8.8.2, #24) */
  const suoi = new Set((attr(pid, "device_trackers") || []).flatMap(tr => REG[tr]?.device ? idsDispositivo(REG[tr].device) : []));
  const BAT = allEnts("sensor", id => deviceClass(id) === "battery" || LIVELLO.test(id + " " + nmHA(id))).sort((a, b) => suoi.has(b) - suoi.has(a) || nm(a).localeCompare(nm(b)));
  const quandoB = id => daQuando(agg(id)) ? " · " + daQuando(agg(id)) : "";
  const CH = [...allEnts("binary_sensor", id => deviceClass(id) === "battery_charging"), ...allEnts("sensor", id => /battery_state|stato_batteria|charger/i.test(id))];
  const sel = (k, L, label, auto) => `<label class="fld1"><span>${label}</span><select data-chg="pplSel" data-k="${k}"><option value="">${t("Automatico", "Automatic")}${auto ? ` (${esc(nm(auto))}${k === "battery" && ok(auto) ? " · " + esc(S[auto].state) + (unit(auto) === "%" ? "%" : "") + quandoB(auto) : ""})` : ""}</option>${L.map(id => `<option value="${id}" ${c[k] === id ? "selected" : ""}>${esc(nm(id))} · ${ok(id) ? esc(S[id].state) + (k === "battery" && unit(id) === "%" ? "%" : "") + (k === "battery" ? quandoB(id) : "") : "—"}</option>`).join("")}</select></label>`;
  return `<div class="sh-head"><div><h3>👤 ${esc(i.nome)}</h3><div class="small muted">${t("Telefono trovato:", "Phone found:")} ${esc(telefono(pid) ? nm(telefono(pid)) : "—")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome nella plancia", "Name in the dashboard")}</span><input id="ppl1n" type="text" value="${esc(LAYOUT.names?.[pid] || "")}" placeholder="${esc(nmHA(pid))}"></label>
    ${sel("battery", BAT, "🔋 " + t("Batteria del telefono", "Phone battery"), !conf(pid).battery && batteriaDi(pid))}
    <div class="small muted" style="margin-top:4px">${t("Se la batteria resta ferma, scegli qui il sensore «Livello batteria» del telefono che usi adesso: accanto a ognuno vedi il valore e da quanto non si aggiorna.", "If the battery seems stuck, pick here the «Battery level» sensor of the phone you use now: next to each one you see its value and how long since it last updated.")}</div>
    ${sel("charging", CH, "⚡ " + t("Sensore di ricarica", "Charging sensor"))}
    ${sel("tracker", allEnts("device_tracker", conGps), "📍 " + t("Posizione da (tracker GPS)", "Location from (GPS tracker)"), !conf(pid).tracker && posizione(pid)?.da !== pid && posizione(pid)?.da)}
    ${!trackerGps(pid).length && !conGps(pid) ? `<div class="small muted" style="margin-top:6px">${t("Nessun tracker di questa persona ha il GPS (quelli del router o del Wi-Fi dicono solo «a casa» o «fuori»): per la distanza collega a questa persona il telefono con l'app di Home Assistant, in Home Assistant → Impostazioni → Persone.", "None of this person's trackers has GPS (router or Wi-Fi ones only say «home» or «away»): for the distance, link the phone with the Home Assistant app to this person, in Home Assistant → Settings → People.")}</div>` : ""}
    ${sel("address", allEnts("sensor", id => /geocoded|posizione_geocodificata/i.test(id)), "📌 " + t("Indirizzo (posizione geocodificata)", "Address (geocoded location)"))}
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" data-chg="pplDist" ${c.noDist ? "" : "checked"}> ${t("Mostra la distanza da casa", "Show distance from home")}</label>
    <div class="fl1">👣 ${t("Quando torna a casa", "When coming home")}</div>
    <label class="row" style="gap:8px"><input type="checkbox" data-chg="pplArrivo" ${c.avvisaArrivo ? "checked" : ""}> 📱 ${t("Avvisa gli altri quando sta arrivando", "Tell the others when they're coming home")}</label>
    <div class="small muted" style="margin-top:4px">${(() => { const D = VISTE.arriviDest?.(pid) || [];
      return D.length ? t(`Una notifica a ${D.join(", ")} quando arriva sotto i km qui sotto, venendo da più lontano. Una volta per rientro.`, `A notification to ${D.join(", ")} when they get within the km below, coming from farther away. Once per trip home.`)
        : t("Nessun altro telefono con l'app Home Assistant collegato alle altre persone: non c'è a chi scrivere.", "No other phone with the Home Assistant app linked to the other people: nobody to message."); })()}${!trackerGps(pid).length && !conGps(pid) ? " " + t("Serve il GPS del suo telefono.", "It needs their phone's GPS.") : ""}</div>
    <label class="fld1" style="margin-top:10px"><span>↘ ${t("Mostra «si avvicina» sotto i … km (per tutta la casa)", "Show «coming closer» within … km (for the whole home)")}</span><input id="ppl1km" type="number" inputmode="decimal" min="0.5" max="200" step="0.5" value="${vicinoKm()}"></label>
    <div class="small muted" style="margin-top:4px">${t(`Più lontano si vede solo la distanza (di partenza ${KM_VICINO} km). Gli stessi km valgono per «sta arrivando».`, `Farther away only the distance shows (${KM_VICINO} km by default). The same km apply to «coming home».`)}</div>
    <div class="fl1">📅 ${t("La giornata", "The day")}</div>
    <label class="row" style="gap:8px;margin-top:8px"><input type="checkbox" data-chg="pplGiorno" ${c.noGiornata ? "" : "checked"}> 📅 ${t("Mostra «La giornata» (dove è stata oggi)", "Show «The day» (where they've been today)")}</label>
    <div class="small muted" style="margin-top:4px">${t("Toccando la persona si vede dove è stata oggi, dalla cronologia di Home Assistant. Togli la spunta per non mostrarlo a nessuno.", "Tapping the person shows where they've been today, from Home Assistant's history. Untick it to show it to nobody.")}</div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="pplSave">💾 ${t("Salva", "Save")}</button>
      <button class="btn bad" data-act="edDel" data-id="${pid}">🙈 ${t("Nascondi dalla plancia", "Hide from the dashboard")}</button></div>
    <p class="small muted" style="margin-top:10px">${t("Una persona nascosta si rimette da ✏️ Modifica nella scheda Persone: «Persone nascoste · Mostra».", "A hidden person comes back from ✏️ Edit in the People card: «Hidden people · Show».")}</p>`;
}
CHG.pplSel = el => { bozza = bozza || {}; bozza[el.dataset.k] = el.value || undefined; };
CHG.pplDist = el => { bozza = bozza || {}; bozza.noDist = !el.checked; };
CHG.pplArrivo = el => { bozza = bozza || {}; bozza.avvisaArrivo = el.checked || undefined; };
CHG.pplGiorno = el => { bozza = bozza || {}; bozza.noGiornata = el.checked ? undefined : true; };
Object.assign(ACT, {
  pplEdit: el => { chi = el.dataset.id; bozza = null; openSheet(config); },
  pplMostra: el => { const id = el.dataset.id; cambia(l => mostra(l, id), "👤 " + nm(id)); },
  pplSave: async () => {
    const l = JSON.parse(JSON.stringify(LAYOUT)); l.people = l.people || {};
    l.people[chi] = { ...(l.people[chi] || {}), ...(bozza || {}) };
    const n = document.getElementById("ppl1n")?.value.trim(); l.names = { ...(l.names || {}) };
    if (n && n !== nmHA(chi)) l.names[chi] = n; else delete l.names[chi];
    for (const k of Object.keys(l.people[chi])) if (l.people[chi][k] === undefined) delete l.people[chi][k];
    /* ↘ «si avvicina» sotto i km scelti (per tutta la casa) */
    const km = Math.round(parseFloat(String(document.getElementById("ppl1km")?.value || "").replace(",", ".")) * 10) / 10;
    if (km >= 0.5 && km <= 200) { const a = { ...(l.arrivi || {}) }; if (km === KM_VICINO) delete a.km; else a.km = km; if (Object.keys(a).length) l.arrivi = a; else delete l.arrivi; }
    try { await saveLayout(l); closeSheet(); toast("💾 " + nm(chi));
      import("./fuoricasa.js").then(m => m.allinea(true)).catch(() => {});   // 👣 l'automazione «'Nduja · arrivi» si riscrive con le scelte nuove
    } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
  },
});
/* in modifica, la ✏️ di una persona apre questa scheda invece di quella generica */
const edItem = ACT.edItem;
ACT.edItem = el => el.dataset.id?.startsWith("person.") ? ACT.pplEdit(el) : edItem(el);

/* ---------- 👣 scheda della persona (0.8.24): la giornata, i dati del telefono, «Apri in Mappe» ----------
   Si apre toccando la persona (prima apriva i dettagli di Home Assistant, che restano col pulsante ℹ️). La vede solo chi vede già la persona;
   «La giornata» si spegne per ognuno in ✏️ (LAYOUT.people[pid].noGiornata). */
const ZONA_IC = n => /lavor|ufficio|office|work|azienda/i.test(n) ? "💼" : /scuol|school|univers|asilo/i.test(n) ? "🎒" : /palestr|gym|piscin/i.test(n) ? "🏋️" : /mare|spiaggia|beach/i.test(n) ? "🏖️"
  : /nonn|mamma|papà|papa|genitor|parent/i.test(n) ? "👵" : /super|spesa|market|negozi|shop/i.test(n) ? "🛒" : /ospedal|medic|clinic|farmac/i.test(n) ? "🏥" : "📌";
/** nome e icona di uno stato della persona */
function zonaDi(s) {
  if (s === "home") return { n: t("A casa", "Home"), ic: "🏠", k: "home" };
  if (s === "not_home") return { n: t("Fuori casa", "Away"), ic: "📍", k: "fuori" };
  const z = idsDi("zone").find(x => String(attr(x, "friendly_name") || "").toLowerCase() === String(s).toLowerCase());
  const n = z ? attr(z, "friendly_name") : s;
  return { n, ic: ZONA_IC(n), k: "zona" };
}
/** indirizzo corto da un testo «posizione geocodificata» (righe o virgole) */
const indirizzoCorto = s => String(s || "").split(/\n|,/).map(x => x.trim()).filter(Boolean).slice(0, 2).join(", ");
const sensoreIndirizzo = pid => { const g = conf(pid).address || sulTelefono(pid, id => id.startsWith("sensor.") && /geocoded|posizione_geocodificata/i.test(id))[0]; return g && S[g] ? g : null; };
const mezzanotte = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
/** spostamenti di oggi dalla cronologia di Home Assistant (in cache 5 minuti, o finché la persona non cambia zona) */
function giornata(pid) {
  const da = mezzanotte(), g = sensoreIndirizzo(pid), ids = [pid, ...(g ? [g] : [])];
  const r = cached("ppl:g:" + pid + ":" + da.getTime() + ":" + S[pid].last_changed, 5 * 60000, () => ws({ type: "history/history_during_period", start_time: da.toISOString(), entity_ids: ids,
    minimal_response: true, no_attributes: true, significant_changes_only: false }).catch(() => ({ errore: true })));
  if (!r) return null;
  if (r.errore) return { errore: true, seg: [] };
  const quando = x => Math.max(da.getTime(), ((x.lc ?? x.lu) || 0) * 1000);
  const seg = [];
  for (const x of r[pid] || []) {
    if (["unknown", "unavailable", ""].includes(x.s)) continue;
    const q = quando(x); if (seg.length && seg[seg.length - 1].s === x.s) continue;
    if (seg.length && seg[seg.length - 1].da === q) seg.pop();   // due cambi nello stesso istante: vale l'ultimo
    seg.push({ s: x.s, da: q });
  }
  if (!seg.length && ok(pid)) seg.push({ s: S[pid].state, da: Math.max(da.getTime(), Date.parse(S[pid].last_changed) || da.getTime()) });
  const G = (g && r[g] || []).map(x => ({ s: x.s, q: quando(x) })).filter(x => x.s && !["unknown", "unavailable"].includes(x.s));
  seg.forEach((x, i) => {
    x.a = seg[i + 1]?.da ?? null;
    if (x.s === "not_home") { const L = G.filter(y => y.q >= x.da && (x.a == null || y.q < x.a)); x.ind = L.length ? indirizzoCorto(L[L.length - 1].s) : x.a == null ? indirizzo(pid) : ""; }
  });
  return { seg };
}
const ora2 = ms => new Date(ms).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
function vistaGiornata(pid) {
  const G = giornata(pid);
  if (!G) return `<div class="small muted">${t("Carico gli spostamenti di oggi…", "Loading today's movements…")}</div>`;
  if (G.errore) return `<div class="small muted">${t("La cronologia di oggi non si legge: controlla che il registro (recorder) di Home Assistant sia acceso.", "Today's history can't be read: check that Home Assistant's recorder is on.")}</div>`;
  const ini = mezzanotte().getTime(), ora = Date.now(), tot = Math.max(1, ora - ini);
  const barra = G.seg.map(x => { const a = x.a ?? ora, z = zonaDi(x.s); return `<i class="${z.k}" style="left:${((x.da - ini) / tot * 100).toFixed(2)}%;width:${Math.max(.4, (a - x.da) / tot * 100).toFixed(2)}%" title="${esc(z.n)} · ${ora2(x.da)}–${x.a ? ora2(x.a) : t("adesso", "now")}"></i>`; }).join("");
  const righe = [...G.seg].reverse().map(x => { const z = zonaDi(x.s), fine = x.a == null;
    return `<div class="pg3r ${z.k} ${fine ? "ora" : ""}"><span class="pg3i">${z.ic}</span><div class="tx"><b>${esc(z.n)}</b>
      <span>${x.da <= ini ? t("da mezzanotte", "since midnight") : t("dalle ", "from ") + ora2(x.da)}${fine ? " · " + t("adesso", "now") : t(" alle ", " to ") + ora2(x.a)} · ${esc(durata(((x.a ?? ora) - x.da) / 1000))}</span>
      ${x.ind ? `<small>📌 ${esc(x.ind)}</small>` : ""}</div></div>`; }).join("");
  const zone = idsDi("zone").filter(z => z !== "zone.home" && !attr(z, "passive")).length;
  return `<div class="pg3b" role="img" aria-label="${t("La giornata da mezzanotte a adesso", "The day from midnight to now")}">${barra}</div>
    <div class="pg3x"><span>00:00</span><span>${t("adesso", "now")} ${ora2(ora)}</span></div>
    <div class="pg3l">${righe}</div>
    ${zone < 2 ? `<div class="small muted pg3h">💡 ${t("Con più zone la giornata è più precisa («Lavoro», «Scuola», «Palestra»…): si creano in Home Assistant → Impostazioni → Aree, etichette e zone → Zone.", "With more zones the day is more precise («Work», «School», «Gym»…): create them in Home Assistant → Settings → Areas, labels & zones → Zones.")}${isAdmin() && !ESEMPIO ? ` <a href="${esc(myHA("zones"))}" target="_blank" rel="noopener">↗ ${t("Apri le zone", "Open zones")}</a>` : ""}</div>` : ""}`;
}
/* dal telefono: passi di oggi, attività, rete (solo quelli che ci sono) */
const ATTIVITA = () => ({ stationary: t("fermo", "still"), still: t("fermo", "still"), walking: t("a piedi", "walking"), on_foot: t("a piedi", "on foot"), running: t("di corsa", "running"),
  automotive: t("in auto", "driving"), in_vehicle: t("in auto", "driving"), cycling: t("in bici", "cycling"), on_bicycle: t("in bici", "cycling") });
const ATT_IC = { stationary: "🧍", still: "🧍", walking: "🚶", on_foot: "🚶", running: "🏃", automotive: "🚗", in_vehicle: "🚗", cycling: "🚲", on_bicycle: "🚲" };
function datiTelefono(pid) {
  const uno = re => sulTelefono(pid, id => id.startsWith("sensor.") && re.test(id) && ok(id))[0] || null, C = [];
  /* passi: quello dell'iPhone conta da mezzanotte; lo «steps_sensor» di Android conta dall'ultima accensione e non è «oggi» */
  const p = sulTelefono(pid, id => id.startsWith("sensor.") && /_steps$|_passi$/.test(id) && ok(id) && !isNaN(+S[id].state))[0];
  if (p) C.push(["👣", Math.round(+S[p].state).toLocaleString(LOC), t("passi oggi", "steps today"), p]);
  const a = uno(/_activity$|_detected_activity$/);
  if (a) { const k = String(S[a].state).toLowerCase().replace(/\s+/g, "_"); if (ATTIVITA()[k]) C.push([ATT_IC[k] || "🧍", ATTIVITA()[k], t("attività", "activity"), a]); }
  const ct = uno(/_connection_type$|_network_type$/), ss = uno(/_ssid$|_wifi_connection$/);
  const ssid = ss && !/not.?connected|<.*>|^none$|^unknown$/i.test(S[ss].state) ? S[ss].state : "", tipo = ct ? String(S[ct].state).toLowerCase() : "";
  if (ssid || /wi-?fi|wlan/.test(tipo)) C.push(["📶", "Wi‑Fi", ssid || t("rete", "network"), ss || ct]);
  else if (/cell|mobile|lte|5g|4g/.test(tipo)) C.push(["📡", t("rete mobile", "mobile data"), t("rete", "network"), ct]);
  else if (/no.?conn|none|offline/.test(tipo)) C.push(["🚫", "offline", t("rete", "network"), ct]);
  return C;
}
const suApple = () => /iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(navigator.userAgent);
const linkMappe = (p, nome) => suApple() ? `https://maps.apple.com/?ll=${p.lat},${p.lon}&q=${encodeURIComponent(nome)}` : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
/** sezioni in più nella scheda della persona, aggiunte da altri moduli (👔 Lavoro, lavoro.js, 0.8.27): funzioni pid → html */
export const SEZ_PERSONA = [];
const sezioniInPiu = pid => SEZ_PERSONA.map(f => { try { return f(pid) || ""; } catch (e) { console.error("nduja persona", e); return ""; } }).join("");
let vista = null;
function schedaPersona() {
  const pid = vista; if (!S[pid]) return `<div class="sh-head"><h3>👤</h3><button class="x" data-act="sheetClose">×</button></div>`;
  const i = info(pid), p = posizione(pid), C = datiTelefono(pid), c = conf(pid);
  return `<div class="sh-head"><div class="row" style="gap:12px"><span class="av2 pg3a" style="${i.foto ? `background-image:url('${esc(i.foto)}')` : ""}">${i.foto ? "" : esc(i.nome[0] || "?")}</span>
      <div><h3>${esc(i.nome)}</h3><div class="small muted">${i.casa ? "🏠" : "📍"} ${esc(i.zona)} · ${t("da", "since")} ${esc(ora2(Date.parse(i.da)))} (${esc(ago(i.da))})</div></div></div>
      <div class="row" style="gap:6px">${isAdmin() ? `<button class="btn sm" data-act="pplEdit" data-id="${pid}" aria-label="${t("Modifica", "Edit")}">✏️</button>` : ""}<button class="x" data-act="sheetClose">×</button></div></div>
    ${i.dove ? `<div class="pg3ad">📌 ${esc(i.dove)}</div>` : ""}
    <div class="pg3c">
      ${i.dist != null && c.noDist !== true ? `<div><b>📏 ${esc(kmTesto(i.dist))}</b><span>${t("da casa", "from home")}</span></div>` : ""}
      ${i.bat != null ? `<div class="${i.bat < 20 && !i.carica ? "ko" : ""}"><b>${i.carica ? "⚡" : "🔋"} ${Math.round(i.bat)}%</b><span>${i.carica ? t("in carica", "charging") : t("batteria", "battery")}${vecchia(i) ? " · " + esc(vecchia(i)) : ""}</span></div>` : ""}
      ${C.map(([ic, v, l, id]) => `<div data-act="more" data-id="${id}" role="button"><b>${ic} ${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}
    </div>
    <div class="row pg3k">${p ? `<a class="btn sm" href="${esc(linkMappe(p, i.nome))}" target="_blank" rel="noopener">🗺 ${t("Apri in Mappe", "Open in Maps")}</a>` : ""}
      <button class="btn sm" data-act="more" data-id="${pid}">ℹ️ ${t("Dettagli di Home Assistant", "Home Assistant details")}</button></div>
    ${sezioniInPiu(pid)}
    ${c.noGiornata ? "" : `<div class="fl1">📅 ${t("La giornata", "The day")}</div>${vistaGiornata(pid)}`}`;
}
ACT.pplApri = el => { vista = el.dataset.id; openSheet(schedaPersona); setTimeout(() => render(), 60); };
