/* 🕸️ Mappa della rete (0.8.29, #44): un albero da sinistra a destra come la «Rete locale» dei router, disegnato da noi in HTML e CSS.
   Radice (router o coordinatore Zigbee) → ripetitori (access point, nodi mesh, router Zigbee) → dispositivi. Su ogni linea il tipo di
   collegamento (LAN, 2,4 / 5 / 6 GHz, Zigbee) e la velocità o il segnale; colore per la qualità (verde, arancione, rosso), continua se via cavo,
   tratteggiata se senza fili, grigia se il dispositivo non risponde. Ogni ramo si chiude e si apre; filtro «solo problemi» e ricerca per nome.
   Sul telefono (riquadro stretto, @container) l'albero si legge in verticale, con i rientri, senza scorrimento orizzontale.
   Qui c'è il disegno (albero) e la parte Wi-Fi (retiWifi, dai device_tracker del router: cosa dà ogni integrazione è scritto in testa a pages/rete.js);
   la parte Zigbee la costruisce zigbee.js. Scelte:
   - di questo dispositivo: Elenco / Mappa per ogni scheda (sGet «rtVista:<scheda>»), rami chiusi (in memoria);
   - di tutta la casa (✏️, solo amministratori) LAYOUT.rete.mappa { lento, medio (Mbit/s), debole, medio_dbm (dBm), radice (nome del nodo che è il router),
     sotto: { device_tracker: nome del ripetitore }, nascosti: [device_tracker] }. */
import { S, REG, DEVICES, ACT, CHG, UI, LAYOUT, t, LOC, esc, fnum, nm, ok, attr, unit, deviceClass, idsDispositivo, isAdmin, openSheet, closeSheet, render, sGet, sSet, toast, ago } from "./core.js";
import { cambia } from "./edit.js";

/* ---------- Elenco / Mappa ---------- */
export const vistaMappa = k => sGet("rtVista:" + k) === "mappa";
export const interruttore = k => `<div class="seg mp1sw" role="group" aria-label="${t("Elenco o mappa", "List or map")}">${[["elenco", "☰ " + t("Elenco", "List")], ["mappa", "🕸️ " + t("Mappa", "Map")]]
  .map(([v, n]) => `<button class="${(v === "mappa") === vistaMappa(k) ? "act" : ""}" data-act="mpVista" data-k="${esc(k)}" data-v="${v}">${n}</button>`).join("")}</div>`;

/* ---------- albero ----------
   nodo = { k, nome, sub, ic, act, data: {…}, link: { tipo: "lan" | "wl" | "zb" | "mesh", testo, q: "g" | "o" | "r" | "nd" }, ko, prob, figli: [nodo], ed (✏️ per spostarlo) } */
const CHIUSI = new Set(), CERCA = {}, SOLO = {};
const visibile = (n, f) => { if (f(n)) return true; return (n.figli || []).some(c => visibile(c, f)); };
const conta = n => (n.figli || []).reduce((a, c) => a + 1 + conta(c), 0);
function nodo(n, ck, f, radice) {
  const filtro = !!f, figli = (n.figli || []).filter(c => !f || visibile(c, f)), chiuso = !filtro && CHIUSI.has(ck + "|" + n.k);
  const L = n.link, lq = L ? ` mp1q-${n.ko ? "ko" : L.q || "nd"} mp1t-${L.tipo || "wl"}` : "";
  const dati = Object.entries(n.data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");
  const sub = [L?.testo ? `<span class="mp1lk">${esc(L.testo)}</span>` : "", n.sub ? `<span>${n.sub}</span>` : ""].filter(Boolean).join("");
  return `<li class="mp1i${lq}${radice ? " mp1r" : ""}">
    ${L ? `<span class="mp1l" aria-hidden="true"><i></i>${L.testo ? `<em>${esc(L.testo)}</em>` : ""}</span>` : ""}
    <div class="mp1b"><div class="mp1n${n.prob ? " pr" : ""}${n.ko ? " ko" : ""}${radice ? " rad" : figli.length ? " rip" : ""}">
      <button class="mp1x" ${n.act ? `data-act="${n.act}"${dati}` : "disabled"}><span class="ic">${n.ic || "🔗"}</span><span class="tx"><b>${esc(n.nome)}</b>${sub}</span></button>
      ${n.ed && UI.edit && isAdmin() ? `<button class="mp1e" data-act="mpSposta" data-id="${esc(n.k)}" aria-label="${t("Sposta o nascondi", "Move or hide")}">✏️</button>` : ""}
      ${figli.length && !filtro ? `<button class="mp1tg" data-act="mpApri" data-k="${esc(ck + "|" + n.k)}" aria-expanded="${!chiuso}" aria-label="${chiuso ? t("Apri il ramo", "Open branch") : t("Chiudi il ramo", "Close branch")}">${chiuso ? `+${conta(n)}` : "−"}</button>` : ""}
    </div>${figli.length && !chiuso ? `<ul class="mp1c">${figli.map(c => nodo(c, ck, f, false)).join("")}</ul>` : ""}</div></li>`;
}
/** l'albero con la barra (cerca, solo problemi). ck: chiave della scheda; extra: pulsanti in più nella barra (Aggiorna mappa…) */
export function albero(radice, ck, o = {}) {
  const q = (CERCA[ck] || "").trim().toLowerCase(), solo = !!SOLO[ck];
  const P = [], tutti = []; (function giro(n) { tutti.push(n); if (n.prob) P.push(n); (n.figli || []).forEach(giro); })(radice);
  const f = q || solo ? n => (!q || n.nome.toLowerCase().includes(q)) && (!solo || n.prob) : null;
  const vuoto = f && !visibile(radice, f);
  return `<div class="mp1bar"><input class="pk1q mp1q" type="search" data-mpq="${esc(ck)}" value="${esc(CERCA[ck] || "")}" placeholder="🔍 ${t("Cerca per nome…", "Search by name…")}" aria-label="${t("Cerca nella mappa", "Search the map")}" autocomplete="off">
      <button class="btn sm ${solo ? "act" : ""}" data-act="mpSolo" data-k="${esc(ck)}" ${P.length || solo ? "" : "disabled"} aria-pressed="${solo}">⚠️ ${t("Solo problemi", "Problems only")} ${P.length}</button>${o.extra || ""}</div>
    <div class="mp1w">${vuoto ? `<div class="small muted mp1v">${t("Nessun dispositivo da mostrare con questo filtro.", "No device to show with this filter.")}</div>` : `<ul class="mp1">${nodo(radice, ck, f, true)}</ul>`}</div>
    ${o.leg !== false ? legenda(o.leg) : ""}`;
}
function legenda(tipi = ["lan", "wl"]) {
  const v = (cls, txt) => `<span class="mp1g ${cls}"><i></i>${txt}</span>`;
  return `<div class="mp1leg">${tipi.includes("lan") ? v("mp1t-lan mp1q-nd", t("via cavo", "wired")) : ""}${tipi.includes("wl") ? v("mp1t-wl mp1q-nd", t("senza fili", "wireless")) : ""}${tipi.includes("zb") ? v("mp1t-zb mp1q-nd", "Zigbee") : ""}
    ${v("mp1t-lan mp1q-g", t("buono", "good"))}${v("mp1t-lan mp1q-o", t("così così", "so-so"))}${v("mp1t-lan mp1q-r", t("debole o lento", "weak or slow"))}${v("mp1t-lan mp1q-ko", t("non risponde", "not responding"))}</div>`;
}
Object.assign(ACT, {
  mpVista: el => { sSet("rtVista:" + el.dataset.k, el.dataset.v); render(); },
  mpApri: el => { const k = el.dataset.k; CHIUSI.has(k) ? CHIUSI.delete(k) : CHIUSI.add(k); render(); },
  mpSolo: el => { SOLO[el.dataset.k] = !SOLO[el.dataset.k]; render(); },
});
document.addEventListener("input", e => { const k = e.target?.dataset?.mpq; if (k != null) { CERCA[k] = e.target.value; render(); } });

/* ---------- Wi-Fi: scelte ---------- */
export const MP_DEF = { lento: 30, medio: 100, debole: -75, medio_dbm: -67 };
const MP_LIM = { lento: [1, 5000], medio: [1, 10000], debole: [-100, -30], medio_dbm: [-100, -30] };
export function mpScelte() {
  const m = LAYOUT.rete?.mappa || {}, r = {};
  for (const k in MP_DEF) { const v = +m[k], [lo, hi] = MP_LIM[k]; r[k] = m[k] != null && !isNaN(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : MP_DEF[k]; }
  if (r.medio < r.lento) r.medio = r.lento;
  if (r.medio_dbm < r.debole) r.medio_dbm = r.debole;
  r.radice = typeof m.radice === "string" ? m.radice : "";
  r.sotto = m.sotto && typeof m.sotto === "object" ? m.sotto : {};
  r.nascosti = Array.isArray(m.nascosti) ? m.nascosti : [];
  return r;
}

/* ---------- Wi-Fi: lettura degli attributi ---------- */
const NOME_RADICE = /^(fritz\.box|router|gateway|modem|.*\.(lan|home|fritz\.box))$|dream ?machine|\budm\b|\bucg\b|\busg\b|livebox|tim ?hub|vodafone|sky ?hub/i;
const breve = s => String(s || "").trim().toLowerCase().replace(/\.(lan|local|home|fritz\.box|localdomain)$/, "");
/** banda dagli attributi: radio di UniFi (ng / na / 6e), banda o frequenza scritte, oppure scritta chiara nel nome della rete («5G», «5 GHz») */
function banda(a) {
  const r = String(a.radio || a.band || a.radio_band || "").toLowerCase();
  if (/^(ng|b|g|bg|bgn|2\.?4)|2[.,]4 ?g/.test(r)) return "2,4 GHz";
  if (/^(na|a|ac|an|5)|^5 ?g/.test(r)) return "5 GHz";
  if (/^(6e|6g|ax6|6)/.test(r)) return "6 GHz";
  const fq = +a.frequency || +a.channel_frequency; if (fq > 2000) return fq < 3000 ? "2,4 GHz" : fq < 5925 ? "5 GHz" : "6 GHz";
  const s = String(a.ssid || a.essid || "");
  if (/(^|[\s_\-])(5 ?g|5 ?ghz)($|[\s_\-])/i.test(s)) return "5 GHz";
  if (/(^|[\s_\-])(2[.,]?4 ?g|2[.,]?4 ?ghz)($|[\s_\-])/i.test(s)) return "2,4 GHz";
  if (/(^|[\s_\-])(6 ?g|6 ?ghz)($|[\s_\-])/i.test(s)) return "6 GHz";
  return null;
}
/** numero in Mbit/s da «72», «72.2Mbps-20MHz/1S», «1.2 Gbps», «866000 kbps» */
function mbitDa(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v > 0 ? v : null;
  const m = /([\d.,]+)\s*(g|m|k)?(?:bit\/s|bps|b\/s)/i.exec(String(v)) || /^([\d.,]+)$/.exec(String(v).trim());
  if (!m) return null;
  const n = +m[1].replace(",", "."); if (!(n > 0)) return null;
  return n * ({ g: 1000, m: 1, k: 0.001 }[(m[2] || "m").toLowerCase()]);
}
const dbmDa = v => { const n = parseFloat(String(v ?? "")); return isNaN(n) ? null : n > 0 ? -n : n; };
export function velTesto(m) { return m == null ? "" : m >= 1000 ? fnum(m / 1000, m >= 10000 ? 0 : 1) + " Gbit/s" : fnum(m, m < 10 ? 1 : 0) + " Mbit/s"; }
/** quello che si sa del collegamento di un device_tracker: attributi, poi i sensori del suo dispositivo (segnale, velocità) */
export function collegamento(id) {
  const a = S[id]?.attributes || {}, dev = REG[id]?.device, E = dev ? idsDispositivo(dev) : [];
  const ct = String(a.connection_type || a.connection || a.interface_type || "");
  let filo = a.is_wired === true || /^(lan|ethernet|wired|cavo|cable|eth)/i.test(ct) ? true : a.is_wired === false || /wlan|wi-?fi|wireless|802\.11/i.test(ct) || a.ssid || a.essid || a.radio ? false : null;
  let vel = mbitDa(a.tx_rate ?? a["tx-rate"] ?? a.link_rate ?? a.link_speed ?? a.phy_rate ?? a.speed ?? a.rx_rate ?? a["rx-rate"]);
  let seg = dbmDa(a.signal ?? a.signal_strength ?? a["signal-strength"] ?? a.rssi);
  /* sensori del dispositivo (UniFi, OpenWrt e altri li danno come sensori, di solito disattivati) */
  if (vel == null) { const v = E.find(x => x.startsWith("sensor.") && ok(x) && (deviceClass(x) === "data_rate" || /bit\/s|bps/i.test(unit(x))) && /tx|link|rate|speed|velocit/i.test(x) && !/rx_bytes|download|upload|throughput/i.test(x));
    if (v) vel = mbitDa(S[v].state + " " + (unit(v) || "Mbit/s")); }
  if (seg == null) { const v = E.find(x => x.startsWith("sensor.") && ok(x) && (deviceClass(x) === "signal_strength" || /dBm/.test(unit(x)))); if (v) seg = dbmDa(S[v].state); }
  const b = filo ? null : banda(a);
  return { filo, banda: b, vel, seg, ssid: a.ssid || a.essid || null, nodo: a.connected_to || a.access_point || a.ap_name || null, apMac: a.ap_mac ? String(a.ap_mac).toLowerCase() : null,
    host: breve(a.host_name || a.hostname || ""), on: S[id]?.state === "home", ip: a.ip || null };
}
function qualita(c, M) {
  if (c.vel != null) return c.vel < M.lento ? "r" : c.vel < M.medio ? "o" : "g";
  if (c.seg != null) return c.seg < M.debole ? "r" : c.seg < M.medio_dbm ? "o" : "g";
  return "nd";
}
function testoLinea(c) {
  const tipo = c.filo ? "LAN" : c.banda || (c.filo === false ? "Wi-Fi" : t("rete", "network"));
  const num = c.vel != null ? velTesto(c.vel) : c.seg != null ? Math.round(c.seg) + " dBm" : "";
  return num ? `${tipo} → ${num}` : tipo;
}
/** icona dal nome (solo un aiuto per l'occhio) */
export function iconaNome(s) {
  s = String(s || "").toLowerCase();
  return /iphone|pixel|galaxy|telefon|phone|smartphone|xiaomi|redmi|oneplus|android/.test(s) ? "📱" : /ipad|tablet|tab\b|ebook|kindle|lettore/.test(s) ? "📲" : /watch|orologio/.test(s) ? "⌚"
    : /portatil|laptop|notebook|macbook/.test(s) ? "💻" : /\bpc\b|desktop|imac|computer|workstation/.test(s) ? "🖥️" : /\btv\b|televis|chromecast|fire ?tv|apple ?tv|shield/.test(s) ? "📺"
    : /stampant|printer/.test(s) ? "🖨️" : /\bnas\b|synology|diskstation|qnap/.test(s) ? "🗄️" : /cass[ae]|speaker|echo|sonos|nest ?(mini|audio)|home ?pod|google ?home/.test(s) ? "🔊"
    : /console|playstation|ps[45]|xbox|nintendo/.test(s) ? "🎮" : /camera|telecam|cam\b|campanell|doorbell/.test(s) ? "📷" : /lamp|luce|bulb|hue|led/.test(s) ? "💡"
    : /pres[ae]|plug|shelly|sonoff|tasmota|relè|rele/.test(s) ? "🔌" : /robot|roborock|roomba|aspirap/.test(s) ? "🤖" : /termost|thermostat|clima|condiz/.test(s) ? "🌡️"
    : /lavatric|asciug|lavastov|frigo|forno/.test(s) ? "🧺" : /repeater|ripetitor|mesh|\bap\b|access ?point/.test(s) ? "📡" : "🔗";
}

/** le reti Wi-Fi (una per integrazione del router): dai device_tracker con source_type router. routerNome(pl) → nome del router di quell'integrazione */
export function retiWifi(trackers, routerNome = () => null) {
  const M = mpScelte(), nascosti = new Set(M.nascosti), perPl = {};
  for (const id of trackers) { const pl = REG[id]?.platform || "router"; (perPl[pl] = perPl[pl] || []).push(id); }
  const R = [];
  for (const [pl, T] of Object.entries(perPl)) {
    const C = Object.fromEntries(T.map(id => [id, collegamento(id)]));
    /* nomi dei nodi: «connected_to» (FRITZ!Box), il dispositivo con il MAC dell'access point (UniFi), oppure scelto a mano */
    const nomeAP = mac => { const d = Object.keys(DEVICES).find(k => DEVICES[k].mac === mac); return d ? DEVICES[d].name : mac; };
    const nodoDi = id => M.sotto[id] || C[id].nodo || (C[id].apMac ? nomeAP(C[id].apMac) : null);
    const conNodo = T.filter(id => nodoDi(id));
    if (!conNodo.length && !T.some(id => C[id].filo != null || C[id].vel != null)) { R.push({ pl, k: "wf:" + pl, livelli: 0, T, C }); continue; }
    /* la radice: scelta a mano, il nodo che si chiama come un router, altrimenti quello con più dispositivi via cavo */
    const nodi = [...new Set(conNodo.map(nodoDi))];
    let rad = M.radice && nodi.includes(M.radice) ? M.radice : nodi.find(n => NOME_RADICE.test(n)) || null;
    if (!rad && pl !== "unifi" && nodi.length) rad = nodi.map(n => [n, conNodo.filter(id => nodoDi(id) === n && C[id].filo).length]).sort((a, b) => b[1] - a[1])[0][0];
    const nomeR = routerNome(pl) || rad || t("Router", "Router");
    /* i nodi intermedi: se c'è un dispositivo con lo stesso nome (host) è il collegamento del nodo verso la radice */
    const rip = nodi.filter(n => n !== rad), sonoNodi = new Set();
    const nodoTracker = n => T.find(id => C[id].host && C[id].host === breve(n)) || T.find(id => breve(nm(id)) === breve(n)) || T.find(id => { const d = REG[id]?.device; return d && breve(DEVICES[d]?.name) === breve(n); });
    const foglia = id => { const c = C[id], tolto = !c.on; return { k: id, nome: nm(id), ic: iconaNome(nm(id) + " " + (c.host || "")), act: "more", data: { id }, ed: true, ko: tolto,
      prob: tolto || qualita(c, M) === "r", sub: [c.ssid && !c.filo ? esc(c.ssid) : "", c.ip ? `<span class="mono">${esc(c.ip)}</span>` : "", tolto ? t("non risponde", "not responding") : ""].filter(Boolean).join(" · "),
      link: { tipo: c.filo ? "lan" : "wl", testo: testoLinea(c), q: qualita(c, M) } }; };
    const figliDi = n => T.filter(id => !nascosti.has(id) && !sonoNodi.has(id) && nodoDi(id) === n && (C[id].on || M.sotto[id])).map(foglia).sort((a, b) => a.nome.localeCompare(b.nome, LOC));
    const nRip = rip.map(n => { const tr = nodoTracker(n); if (tr) sonoNodi.add(tr); const c = tr ? C[tr] : null, sottoAP = tr && nodoDi(tr) && nodoDi(tr) !== n ? nodoDi(tr) : null;
      return { n, sottoAP, nodo: { k: "nodo:" + n, nome: tr ? nm(tr) : n, ic: "📡", sub: [tr && breve(nm(tr)) !== breve(n) ? esc(n) : "", t("ripetitore / access point", "repeater / access point")].filter(Boolean).join(" · "), act: tr ? "more" : null, data: tr ? { id: tr } : {},
        link: c ? { tipo: c.filo ? "lan" : "wl", testo: testoLinea(c), q: qualita(c, M) } : { tipo: "mesh", testo: "Mesh", q: "nd" }, prob: false, figli: [] } }; });
    for (const r of nRip) r.nodo.figli = figliDi(r.n);
    /* ripetitori sotto altri ripetitori (catena mesh), gli altri sotto la radice */
    const radFigli = [];
    for (const r of nRip) { const su = r.sottoAP && nRip.find(x => x.n === r.sottoAP); (su && su !== r ? su.nodo.figli : radFigli).push(r.nodo); }
    const senza = T.filter(id => !nascosti.has(id) && !sonoNodi.has(id) && !nodoDi(id) && C[id].on).map(foglia);
    const radice = { k: "rad:" + pl, nome: nomeR, ic: "📶", sub: [rad && rad !== nomeR ? esc(rad) : "", t("router", "router")].filter(Boolean).join(" · "), figli: [...radFigli, ...(rad ? figliDi(rad) : []), ...senza] };
    const fuori = T.filter(id => !C[id].on && !nascosti.has(id)).length;
    R.push({ pl, k: "wf:" + pl, livelli: rip.length ? 2 : 1, radice, T, C, fuori, nNascosti: T.filter(id => nascosti.has(id)).length,
      haVel: T.some(id => C[id].vel != null), haSeg: T.some(id => C[id].seg != null), haBanda: T.some(id => C[id].banda), haNodo: conNodo.length > 0, nodi: [rad, ...rip].filter(Boolean) });
  }
  return R;
}
/* cosa manca, per la riga ℹ️ sotto la mappa */
export function notaWifi(r) {
  const N = [];
  if (!r.haNodo) N.push(t("Questa integrazione non dice a quale ripetitore è collegato ogni dispositivo: tutti sotto il router. Con ✏️ puoi spostarli a mano.", "This integration doesn't say which repeater each device is connected to: all under the router. With ✏️ you can move them by hand."));
  if (!r.haVel && !r.haSeg) N.push(r.pl === "fritz" ? t("FRITZ!Box Tools dice a quale apparato è collegato ogni dispositivo, se via cavo o Wi-Fi e la rete, ma non la velocità: le linee non hanno numeri.", "FRITZ!Box Tools says which device each one is connected to, wired or Wi-Fi and the network, but not the speed: lines have no numbers.")
    : t("L'integrazione non dà velocità né segnale dei dispositivi: le linee non hanno numeri. Se ci sono i sensori di segnale o velocità (spesso disattivati), attivali in Home Assistant.", "The integration gives no device speed or signal: lines have no numbers. If there are signal or speed sensors (often disabled), enable them in Home Assistant."));
  if (r.fuori) N.push(r.fuori === 1 ? t("1 dispositivo non è collegato adesso e non compare.", "1 device isn't connected now and isn't shown.") : t(`${r.fuori} dispositivi non sono collegati adesso e non compaiono.`, `${r.fuori} devices aren't connected now and aren't shown.`));
  if (r.nNascosti) N.push(t(`${r.nNascosti} nascosti con ✏️.`, `${r.nNascosti} hidden with ✏️.`));
  return N;
}

/* ---------- ✏️ sposta o nascondi un dispositivo, ⚙️ scelte della mappa ---------- */
let spost = null;
const salvaM = (fn, msg) => cambia(l => { l.rete = JSON.parse(JSON.stringify(l.rete || {})); const m = { ...(l.rete.mappa || {}) }; fn(m);
  for (const k of Object.keys(m)) if (m[k] === undefined || (typeof m[k] === "object" && m[k] && !Object.keys(m[k]).length)) delete m[k];
  if (Object.keys(m).length) l.rete.mappa = m; else delete l.rete.mappa; }, msg);
export const NODI_WIFI = { v: () => [] };   // rete.js mette qui la funzione che dà i nodi della rete di un dispositivo
function schedaSposta() {
  const id = spost, M = mpScelte(), nodi = NODI_WIFI.v(id), adesso = M.sotto[id] || "";
  return `<div class="sh-head"><div><h3>✏️ ${esc(nm(id))}</h3><div class="small muted">${t("Dove sta nella mappa del Wi-Fi. Vale per tutta la casa.", "Where it sits on the Wi-Fi map. It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("Collegato a", "Connected to")}</div>
    <div class="pkl1"><button class="pk1 ${adesso ? "" : "sel1"}" data-act="mpSotto" data-v=""><span class="tx"><b>✨ ${t("Automatico", "Automatic")}</b><small>${t("come dice l'integrazione del router", "as the router integration says")}</small></span></button>
      ${nodi.map(n => `<button class="pk1 ${adesso === n ? "sel1" : ""}" data-act="mpSotto" data-v="${esc(n)}"><span class="tx"><b>📡 ${esc(n)}</b></span></button>`).join("")}</div>
    <p class="small muted" style="margin:8px 0 0;line-height:1.45">${t("Serve quando il router non sa dove è collegato un dispositivo (per esempio dietro un access point che non è suo).", "Useful when the router doesn't know where a device is connected (e.g. behind an access point that isn't its own).")}</p>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn bad" data-act="mpNascondi" data-id="${esc(id)}">🙈 ${t("Nascondi dalla mappa", "Hide from the map")}</button></div>`;
}
function schedaCfg() {
  const M = mpScelte(), fld = (k, ic, n, u, aiuto) => `<label class="fld1" style="flex:1;margin-top:0"><span>${ic} ${n}${u ? ` (${u})` : ""}</span><input type="number" step="1" min="${MP_LIM[k][0]}" max="${MP_LIM[k][1]}" value="${M[k]}" data-chg="mpNum" data-k="${k}"><small>${aiuto}</small></label>`;
  const nodi = NODI_WIFI.v(null);
  return `<div class="sh-head"><div><h3>🕸️ ${t("Mappa del Wi-Fi", "Wi-Fi map")}</h3><div class="small muted">${t("Vale per tutta la casa.", "It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("Velocità del collegamento", "Link speed")}</div>
    <div class="row" style="gap:10px;align-items:flex-start">${fld("lento", "🔴", t("Lento sotto", "Slow below"), "Mbit/s", t(`Di partenza ${MP_DEF.lento}.`, `Default ${MP_DEF.lento}.`))}${fld("medio", "🟠", t("Così così sotto", "So-so below"), "Mbit/s", t(`Di partenza ${MP_DEF.medio}.`, `Default ${MP_DEF.medio}.`))}</div>
    <div class="fl1">${t("Segnale (quando la velocità non c'è)", "Signal (when there's no speed)")}</div>
    <div class="row" style="gap:10px;align-items:flex-start">${fld("debole", "🔴", t("Debole sotto", "Weak below"), "dBm", t(`Di partenza ${MP_DEF.debole}.`, `Default ${MP_DEF.debole}.`))}${fld("medio_dbm", "🟠", t("Così così sotto", "So-so below"), "dBm", t(`Di partenza ${MP_DEF.medio_dbm}. Più vicino a 0 = più forte.`, `Default ${MP_DEF.medio_dbm}. Closer to 0 = stronger.`))}</div>
    ${nodi.length > 1 ? `<div class="fl1">${t("Qual è il router", "Which one is the router")}</div>
    <div class="pkl1"><button class="pk1 ${M.radice ? "" : "sel1"}" data-act="mpRadice" data-v=""><span class="tx"><b>✨ ${t("Automatico", "Automatic")}</b></span></button>${nodi.map(n => `<button class="pk1 ${M.radice === n ? "sel1" : ""}" data-act="mpRadice" data-v="${esc(n)}"><span class="tx"><b>📶 ${esc(n)}</b></span></button>`).join("")}</div>` : ""}
    ${M.nascosti.length ? `<div class="fl1">🙈 ${t("Nascosti dalla mappa", "Hidden from the map")} (${M.nascosti.length})</div><div class="stack">${M.nascosti.map(id => `<div class="li"><span class="ic">${iconaNome(S[id] ? nm(id) : id)}</span><div class="tx"><b>${esc(S[id] ? nm(id) : id)}</b></div><button class="btn sm" data-act="mpRimetti" data-id="${esc(id)}">👁 ${t("Rimetti", "Restore")}</button></div>`).join("")}</div>` : ""}`;
}
CHG.mpNum = el => {
  const k = el.dataset.k, [lo, hi] = MP_LIM[k], v = Math.round(+String(el.value).replace(",", "."));
  if (el.value === "" || !(v >= lo && v <= hi)) { el.value = mpScelte()[k]; return toast(t(`Scrivi un numero da ${lo} a ${hi}`, `Enter a number from ${lo} to ${hi}`), true); }
  salvaM(m => { m[k] = v === MP_DEF[k] ? undefined : v; }, "🕸️ " + t("Salvato", "Saved"));
};
Object.assign(ACT, {
  mpSposta: el => { if (!isAdmin()) return; spost = el.dataset.id; openSheet(schedaSposta); },
  mpSotto: el => { const id = spost, v = el.dataset.v; salvaM(m => { const s = { ...(m.sotto || {}) }; if (v) s[id] = v; else delete s[id]; m.sotto = s; }, "🕸️ " + t("Spostato", "Moved")); closeSheet(); },
  mpNascondi: el => { const id = el.dataset.id; salvaM(m => { m.nascosti = [...new Set([...(m.nascosti || []), id])]; }, "🙈 " + t("Nascosto dalla mappa", "Hidden from the map")); closeSheet(); },
  mpRimetti: el => { const id = el.dataset.id; salvaM(m => { m.nascosti = (m.nascosti || []).filter(x => x !== id); if (!m.nascosti.length) m.nascosti = undefined; }, "👁 " + t("Rimesso nella mappa", "Back on the map")); },
  mpRadice: el => { const v = el.dataset.v; salvaM(m => { m.radice = v || undefined; }, "📶 " + t("Salvato", "Saved")); },
  mpCfg: () => { if (isAdmin()) openSheet(schedaCfg); },
});
