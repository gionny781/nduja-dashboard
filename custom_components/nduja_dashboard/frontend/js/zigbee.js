/* 🐝 Rete Zigbee (0.8.24) per la pagina Rete: ZHA e Zigbee2MQTT, trovati da soli (se ci sono tutti e due, due schede).
   ZHA: l'elenco completo dei dispositivi arriva da «zha/devices» (ruolo, LQI, RSSI, ultima volta visto, alimentazione); se Home Assistant
   non lo dà (per esempio a chi non è amministratore) uso le entità di ZHA: sensori LQI/RSSI (di solito disattivati) e disponibilità.
   Zigbee2MQTT: il dispositivo «Bridge» (stato della connessione, versione, accoppiamento), i dispositivi collegati al bridge o con il sensore
   «linkquality», l'ultima volta visto dal sensore «last_seen» (se acceso in Zigbee2MQTT) e la disponibilità.
   Scelte di tutta la casa in LAYOUT.rete.zigbee { ore (non risponde da più di, 24), lqi (segnale debole sotto, 60), avviso: false (niente avviso in Home) }. */
import { S, REG, DEVICES, ACT, CHG, LAYOUT, VISTE, t, LOC, esc, nm, ok, val, deviceClass, ago, durata, card, render, ws, cached, memoGen,
  idsDispositivo, isAdmin, openSheet, closeSheet, toast, sGet, sSet, apriHA, VERS, uncache } from "./core.js";
import { cambia } from "./edit.js";
import { albero, interruttore, vistaMappa } from "./mappa.js";

/* ---------- scelte ---------- */
export const ZB_DEF = { ore: 24, lqi: 60 };
const ZB_LIM = { ore: [1, 720], lqi: [1, 254] };
export function zbScelte() {
  const z = LAYOUT.rete?.zigbee || {}, r = {};
  for (const k in ZB_DEF) { const v = +z[k], [lo, hi] = ZB_LIM[k]; r[k] = z[k] != null && !isNaN(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : ZB_DEF[k]; }
  r.avviso = z.avviso !== false;
  r.base = typeof z.base === "string" && /^[A-Za-z0-9_\-/]{1,64}$/.test(z.base) ? z.base : "zigbee2mqtt";   // argomento MQTT di Zigbee2MQTT (0.8.29)
  return r;
}

/* ---------- riconoscimento ---------- */
const piatt = id => REG[id]?.platform || "";
/** dispositivi con almeno un'entità di questa integrazione */
const dispositiviDi = pl => Object.keys(DEVICES).filter(d => !DEVICES[d].disabled && idsDispositivo(d).some(x => piatt(x) === pl));
const haZha = memoGen(() => Object.keys(REG).some(id => REG[id].platform === "zha"));
/** bridge di Zigbee2MQTT: il dispositivo «Bridge» del produttore Zigbee2MQTT */
const bridgeZ2m = memoGen(() => Object.keys(DEVICES).filter(d => !DEVICES[d].disabled && (/zigbee2mqtt/i.test(DEVICES[d].maker || "") || (/bridge/i.test(DEVICES[d].model || "") && /zigbee2mqtt|z2m/i.test(DEVICES[d].name || "")))));
const LQI_Z2M = id => id.startsWith("sensor.") && (REG[id]?.tk === "linkquality" || /_linkquality$/.test(id));
const LQI_ZHA = id => id.startsWith("sensor.") && (REG[id]?.tk === "lqi" || /_lqi$/.test(id));
const RSSI = id => id.startsWith("sensor.") && (REG[id]?.tk === "rssi" || /_rssi$/.test(id));
const VISTO = id => id.startsWith("sensor.") && (REG[id]?.tk === "last_seen" || /_last_seen$/.test(id)) && (deviceClass(id) === "timestamp" || !isNaN(Date.parse(S[id]?.state)));
/** batteria di un dispositivo di Home Assistant (%) */
function batteriaDev(dev) {
  const b = dev ? idsDispositivo(dev).find(x => x.startsWith("sensor.") && deviceClass(x) === "battery" && (!S[x].attributes.unit_of_measurement || S[x].attributes.unit_of_measurement === "%")) : null;
  return b ? { v: val(b), id: b } : null;   // v null: c'è la pila ma adesso non si legge (il dispositivo non risponde)
}
/** disponibilità e «da quando» dalle entità del dispositivo: tutte non disponibili = non risponde */
function dispDa(E) {
  const V = E.filter(x => S[x] && !/^(button|update|event)\./.test(x));
  if (!V.length) return { disp: null, da: null };
  const giu = V.filter(x => S[x].state === "unavailable");
  if (giu.length < V.length) return { disp: true, da: null };
  return { disp: false, da: Math.max(...giu.map(x => Date.parse(S[x].last_changed) || 0)) || null };
}

/* ZHA: elenco completo (solo se Home Assistant lo dà) */
const zhaElenco = () => cached("zb:zha", 2 * 60000, () => ws({ type: "zha/devices" }).then(r => Array.isArray(r) ? r : { errore: "x" }).catch(e => ({ errore: e?.code || "x" })));
const RUOLO_ZHA = { Coordinator: "coord", Router: "router", EndDevice: "end" };
/** «2026-12-10T10:48:28» (ora di casa, senza fuso) o un istante vero */
const quando = s => { const v = Date.parse(s); return isNaN(v) ? null : v; };
function reteZha() {
  const L = zhaElenco(), carico = Array.isArray(L);
  let D;
  if (carico) D = L.map(z => {
    const dev = z.device_reg_id && DEVICES[z.device_reg_id] ? z.device_reg_id : null, E = dev ? idsDispositivo(dev) : (z.entities || []).map(e => e.entity_id).filter(x => S[x]);
    const b = batteriaDev(dev), dd = dispDa(E);
    return { k: dev || z.ieee, dev, nome: (dev && DEVICES[dev]?.name) || z.user_given_name || z.name || z.ieee, maker: z.manufacturer || "", model: z.model || "",
      ruolo: RUOLO_ZHA[z.device_type] || null, lqi: z.lqi != null && !isNaN(+z.lqi) ? +z.lqi : null, rssi: z.rssi != null && !isNaN(+z.rssi) ? +z.rssi : null,
      visto: quando(z.last_seen), disp: typeof z.available === "boolean" ? z.available : dd.disp, giuDa: dd.da, batt: b?.v ?? null, battId: b?.id || null,
      rete: /mains/i.test(z.power_source || "") ? "mains" : /battery/i.test(z.power_source || "") ? "batt" : null, ieee: z.ieee, E, vicini: Array.isArray(z.neighbors) ? z.neighbors : null };
  });
  else D = dispositiviDi("zha").map(dev => {
    const E = idsDispositivo(dev), lq = E.find(LQI_ZHA), rs = E.find(RSSI), b = batteriaDev(dev), dd = dispDa(E), m = DEVICES[dev];
    const coord = /coordinator|coordinatore/i.test((m.model || "") + " " + (m.name || ""));
    return { k: dev, dev, nome: m.name || dev, maker: m.maker || "", model: m.model || "", ruolo: coord ? "coord" : b ? "end" : "router", ruoloStimato: !coord,
      lqi: lq ? val(lq) : null, rssi: rs ? val(rs) : null, visto: null, disp: dd.disp, giuDa: dd.da, batt: b?.v ?? null, battId: b?.id || null, rete: null, E };
  });
  const coord = D.find(d => d.ruolo === "coord");
  return { k: "zha", fonte: "ZHA", nome: "ZHA", coord: coord ? coord.nome : null, coordIeee: coord?.ieee || null, coordVicini: coord?.vicini || null, coordSub: coord ? [coord.maker, coord.model].filter(Boolean).join(" ") : "",
    D: D.filter(d => d.ruolo !== "coord"), completo: carico, carica: L === undefined, conVisto: carico };
}
/* Zigbee2MQTT: una rete per ogni bridge */
function retiZ2m() {
  const B = bridgeZ2m(), tutti = dispositiviDi("mqtt").filter(d => !B.includes(d));
  const conLqi = new Set(tutti.filter(d => idsDispositivo(d).some(LQI_Z2M)));
  return B.map((br, i) => {
    const E = idsDispositivo(br), st = E.find(x => x.startsWith("binary_sensor.") && /connection_state|connessione/i.test(x + " " + (REG[x]?.tk || "")));
    const ver = E.find(x => x.startsWith("sensor.") && /version|versione/i.test(x + " " + (REG[x]?.tk || "")));
    const acc = E.find(x => x.startsWith("switch.") && /permit_join|accoppiament/i.test(x + " " + (REG[x]?.tk || "")));
    const miei = tutti.filter(d => DEVICES[d].via === br || (B.length === 1 && conLqi.has(d)));
    const D = miei.map(dev => {
      const Ed = idsDispositivo(dev), lq = Ed.find(LQI_Z2M), vs = Ed.find(VISTO), b = batteriaDev(dev), dd = dispDa(Ed), m = DEVICES[dev];
      return { k: dev, dev, nome: m.name || dev, maker: m.maker || "", model: m.model || "", ruolo: b ? "end" : "router", ruoloStimato: true, ieee: m.zb || null,
        lqi: lq ? val(lq) : null, rssi: null, visto: vs && ok(vs) ? quando(S[vs].state) : null, disp: dd.disp, giuDa: dd.da, batt: b?.v ?? null, battId: b?.id || null, rete: b ? "batt" : "mains", E: Ed };
    });
    return { k: "z2m:" + br, fonte: "Zigbee2MQTT", nome: B.length > 1 ? DEVICES[br].name : "Zigbee2MQTT", bridge: br, coord: DEVICES[br].name || "Zigbee2MQTT",
      coordSub: ver && ok(ver) ? "v" + S[ver].state : "", stato: st ? (ok(st) ? S[st].state === "on" : false) : null, statoId: st || null, accoppia: acc && S[acc]?.state === "on" ? acc : null,
      D, completo: true, carica: false, conVisto: D.some(d => d.visto != null), idx: i };
  });
}
/** tutte le reti Zigbee trovate (ricalcolate a ogni cambio di stato, una volta sola per disegno) */
let memoR = { v: -1, r: null, s: "", z: null };
export function retiZigbee() {
  const s = JSON.stringify(LAYOUT.rete?.zigbee || {}), z = haZha() ? zhaElenco() : null;
  if (memoR.v === VERS.ver && memoR.s === s && memoR.z === z && Date.now() - memoR.t < 30000) return memoR.r;
  const R = []; try { if (haZha()) R.push(reteZha()); } catch (e) { console.warn("zigbee zha", e); }
  try { R.push(...retiZ2m()); } catch (e) { console.warn("zigbee z2m", e); }
  const Z = zbScelte(), ora = Date.now();
  for (const r of R) for (const d of r.D) {
    /* non risponde: ultima volta visto più vecchia della soglia; senza «visto», tutte le entità non disponibili da più della soglia */
    const rif = d.visto ?? (d.disp === false ? d.giuDa : null);
    d.muto = rif != null && ora - rif > Z.ore * 3600e3;
    d.giu = d.disp === false;
    d.debole = !d.muto && !d.giu && d.lqi != null && d.lqi < Z.lqi;
    d.prob = d.muto || d.giu || d.debole;
  }
  memoR = { v: VERS.ver, r: R.filter(r => r.D.length || r.coord), s, z, t: Date.now() };
  return memoR.r;
}
export const haZigbee = () => { try { return retiZigbee().length > 0; } catch { return false; } };
/** dispositivi che non rispondono da più della soglia (tutte le reti) */
export const zigbeeMuti = () => retiZigbee().flatMap(r => r.D.filter(d => d.muto));

/* ---------- disegni ---------- */
/** colore del segnale: rosso sotto la soglia, arancione fino a 60 punti sopra, verde oltre */
const livello = lqi => { const s = zbScelte().lqi; return lqi == null ? "nd" : lqi < s ? "r" : lqi < s + 60 ? "o" : "g"; };
/** quattro tacche come sul telefono, più il numero */
function tacche(d) {
  const n = d.lqi == null ? 0 : Math.max(1, Math.min(4, Math.ceil(d.lqi / 64))), lv = d.muto || d.giu ? "nd" : livello(d.lqi);
  return `<span class="zb1s ${lv}" title="LQI ${d.lqi ?? "—"}${d.rssi != null ? " · RSSI " + d.rssi + " dBm" : ""}"><span class="zb1t" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= n && !(d.muto || d.giu) ? "on" : ""}" style="height:${25 * i}%"></i>`).join("")}</span><b>${d.lqi == null ? "—" : Math.round(d.lqi)}</b></span>`;
}
const RUOLI = () => ({ coord: ["🧠", t("Coordinatore", "Coordinator")], router: ["🔌", "Router"], end: ["🔋", t("Terminale", "End device")] });
const icona = d => d.muto || d.giu ? "📴" : (RUOLI()[d.ruolo] || ["📡"])[0];
function sotto(d) {
  const P = [];
  if (d.muto) P.push(`<em class="bad">${t("non risponde da", "silent for")} ${esc(durata((Date.now() - (d.visto ?? d.giuDa)) / 1000))}</em>`);
  else if (d.giu) P.push(`<em class="bad">${t("non disponibile", "unavailable")}${d.giuDa ? " · " + esc(ago(new Date(d.giuDa).toISOString())) : ""}</em>`);
  else if (d.debole) P.push(`<em class="warn">${t("segnale debole", "weak signal")}</em>`);
  if (d.ruolo && RUOLI()[d.ruolo]) P.push(esc(RUOLI()[d.ruolo][1]));
  if (d.visto != null && !d.muto) P.push(t("visto ", "seen ") + esc(ago(new Date(d.visto).toISOString())));
  if (d.batt != null) P.push(`🔋 ${Math.round(d.batt)}%`);
  return P.join(" · ");
}
const riga = (r, d) => `<button class="li zb1r ${d.muto || d.giu ? "ko" : d.debole ? "de" : ""}" data-act="zbDev" data-r="${esc(r.k)}" data-k="${esc(d.k)}">
  <span class="ic">${icona(d)}</span><div class="tx"><b>${esc(d.nome)}</b><span>${sotto(d)}</span></div>${tacche(d)}</button>`;

/* ---------- 🕸️ mappa (0.8.29, #44) ----------
   ZHA: «zha/devices» dà per ogni router e per il coordinatore i vicini (neighbors: ieee, lqi, relationship Parent/Child/Sibling: il vicino rispetto
   a chi lo vede). Il genitore di un terminale è chi lo vede come Child (o il vicino che lui vede come Parent), con il miglior LQI; i router si attaccano
   al coordinatore o tra loro con il miglior LQI (albero dei collegamenti più forti partendo dal coordinatore). «zha/topology/update» rifà la scansione.
   Zigbee2MQTT: la mappa «raw» chiesta via MQTT da zigbeemappa.py (nduja_dashboard/zigbee_mappa); nei collegamenti «source» è il vicino di «target»
   e relationship 0 = il vicino è il genitore, 1 = è un figlio, 2 = fratello. Senza mappa: un solo livello, coordinatore → dispositivi con il loro segnale. */
const z2mMappa = base => cached("zb:z2m:" + base, 60000, () => ws({ type: "nduja_dashboard/zigbee_mappa", base }).catch(e => ({ errore: e?.code || "x" })));
const AGG = {};   // rete → "in corso" | "scaduto" | "errore"
function alberoZigbee(r) {
  const D = r.D, perIeee = {}, perNome = {}, C = "coord", gen = {}, adi = {}, ruoloM = {};
  for (const d of D) { if (d.ieee) perIeee[d.ieee.toLowerCase()] = d; perNome[d.nome.toLowerCase()] = d; }
  const byK = Object.fromEntries(D.map(d => [d.k, d]));
  const arco = (a, b, q) => { if (q == null || isNaN(q)) return; for (const [x, y] of [[a, b], [b, a]]) { adi[x] = adi[x] || {}; if ((adi[x][y] ?? -1) < q) adi[x][y] = q; } };
  const padre = (f, p, q) => { if (f === p) return; const g = gen[f]; if (!g || (q ?? -1) > (g.q ?? -1)) gen[f] = { p, q }; };
  let livelli = 1, info = null, quando = null;
  const instradabile = k => k === C || (ruoloM[k] || byK[k]?.ruolo) === "router";
  if (r.fonte === "ZHA") {
    const cI = (r.coordIeee || "").toLowerCase(), chi = ie => { ie = String(ie || "").toLowerCase(); return ie && ie === cI ? C : perIeee[ie]?.k || null; };
    const V = [[C, r.coordVicini], ...D.map(d => [d.k, d.vicini])].filter(([, v]) => Array.isArray(v) && v.length);
    for (const [a, L] of V) for (const nb of L) {
      const b = chi(nb.ieee), q = nb.lqi != null && !isNaN(+nb.lqi) ? +nb.lqi : null, rel = String(nb.relationship || "").toLowerCase(); if (!b || b === a) continue;
      if (rel === "child") padre(b, a, q); else if (rel === "parent") padre(a, b, q);
      if (/router|coordinator/i.test(nb.device_type || "")) ruoloM[b] = b === C ? "coord" : "router";
      if (instradabile(a) && (instradabile(b) || /router|coordinator/i.test(nb.device_type || ""))) arco(a, b, q);
    }
    if (V.length) livelli = 2;
    else info = !r.completo ? t("La mappa la dà ZHA solo agli amministratori: qui ogni dispositivo è sotto il coordinatore.", "ZHA gives the map to admins only: here every device is under the coordinator.")
      : t("ZHA non ha ancora i vicini dei dispositivi: tocca «Aggiorna mappa».", "ZHA doesn't have the device neighbours yet: tap «Update map».");
  } else if (r.bridge) {
    const R = z2mMappa(zbScelte().base), M = R?.mappa;
    if (R === undefined) info = t("Carico la mappa da Zigbee2MQTT…", "Loading the map from Zigbee2MQTT…");
    else if (R?.mqtt === false || R?.errore) info = t("'Nduja non riesce a parlare con Zigbee2MQTT via MQTT: qui ogni dispositivo è sotto il coordinatore, con il suo segnale.", "'Nduja can't talk to Zigbee2MQTT over MQTT: here every device is under the coordinator, with its signal.");
    else if (!M) info = isAdmin() ? t("Nessuna mappa ancora: tocca «Aggiorna mappa» (Zigbee2MQTT ci mette fino a un minuto).", "No map yet: tap «Update map» (Zigbee2MQTT takes up to a minute).")
      : t("Nessuna mappa ancora: la chiede un amministratore con «Aggiorna mappa».", "No map yet: an admin asks for it with «Update map».");
    else {
      quando = M.quando ? M.quando * 1000 : null;
      const coordI = new Set(M.nodi.filter(n => /coordinator/i.test(n.tipo)).map(n => n.ieee.toLowerCase()));
      const tipo = {}; for (const n of M.nodi) tipo[n.ieee.toLowerCase()] = n;
      const chi = ie => { ie = String(ie || "").toLowerCase(); if (coordI.has(ie)) return C; const d = perIeee[ie] || perNome[(tipo[ie]?.nome || "").toLowerCase()]; return d?.k || null; };
      for (const n of M.nodi) { const k = chi(n.ieee); if (k && k !== C) ruoloM[k] = /router/i.test(n.tipo) ? "router" : /end/i.test(n.tipo) ? "end" : null; }
      for (const l of M.link) {
        const a = chi(l.s), b = chi(l.t), q = typeof l.lqi === "number" ? l.lqi : null; if (!a || !b || a === b) continue;
        if (+l.rel === 0) padre(b, a, q); else if (+l.rel === 1) padre(a, b, q);
        if (instradabile(a) && instradabile(b)) arco(a, b, q);
      }
      livelli = 2;
    }
  }
  /* router: i collegamenti più forti partendo dal coordinatore */
  const dentro = new Set([C]), padreR = {}, router = D.filter(d => instradabile(d.k)).map(d => d.k);
  for (;;) {
    let best = null;
    for (const x of dentro) for (const [y, q] of Object.entries(adi[x] || {})) if (!dentro.has(y) && router.includes(y) && (!best || q > best.q)) best = { x, y, q };
    if (!best) break; dentro.add(best.y); padreR[best.y] = { p: best.x, q: best.q };
  }
  const nodi = {}, d2n = d => { const ko = d.muto || d.giu, g = padreR[d.k] || (instradabile(d.k) ? null : gen[d.k] && (gen[d.k].p === C || byK[gen[d.k].p]) ? gen[d.k] : null);
    const q = g?.q ?? d.lqi, ruolo = ruoloM[d.k] || d.ruolo;
    return nodi[d.k] = { k: d.k, nome: d.nome, ic: ko ? "📴" : ruolo === "router" ? "🔌" : (RUOLI()[ruolo] || ["📡"])[0], act: "zbDev", data: { r: r.k, k: d.k }, ko, prob: d.prob, sub: sotto(d), padre: g?.p || C, ruolo,
      link: { tipo: "zb", testo: q != null ? "LQI " + Math.round(q) : "Zigbee", q: ko ? "ko" : livello(q) }, figli: [] }; };
  D.forEach(d2n);
  const rad = { k: C, nome: r.coord || r.fonte, ic: "🧠", sub: esc([r.bridge ? "Zigbee2MQTT" : t("coordinatore", "coordinator"), r.coordSub].filter(Boolean).join(" · ")), figli: [] };
  for (const n of Object.values(nodi)) (nodi[n.padre] || rad).figli.push(n);
  const ord = (a, b) => (b.figli.length > 0) - (a.figli.length > 0) || (a.ruolo === "router" ? 0 : 1) - (b.ruolo === "router" ? 0 : 1) || a.nome.localeCompare(b.nome, LOC);
  (function so(n) { n.figli.sort(ord); n.figli.forEach(so); })(rad);
  return { rad, livelli, info, quando };
}
function mappaHtml(r) {
  const A = alberoZigbee(r), st = AGG[r.k];
  const puo = isAdmin() && (r.fonte === "ZHA" ? r.completo : !!r.bridge);
  const extra = puo ? `<button class="btn sm" data-act="zbAggMappa" data-r="${esc(r.k)}" ${st === "in corso" ? "disabled" : ""}>${st === "in corso" ? "⏳ " + t("Aggiorno la mappa…", "Updating the map…") : "🔄 " + t("Aggiorna mappa", "Update map")}</button>` : "";
  const N = [A.info, st === "scaduto" ? t("Zigbee2MQTT non ha risposto in tempo: controlla in ⚙️ l'argomento MQTT di Zigbee2MQTT.", "Zigbee2MQTT didn't answer in time: check the Zigbee2MQTT MQTT topic in ⚙️.") : "",
    st === "errore" ? t("La mappa non si è aggiornata: riprova tra poco.", "The map didn't update: try again shortly.") : "",
    A.quando ? t("Mappa di ", "Map from ") + ago(new Date(A.quando).toISOString()) + "." : "",
    A.livelli > 1 ? t("Sulle linee il segnale (LQI) tra i due dispositivi; i router si collegano con il collegamento più forte verso il coordinatore.", "On the lines the signal (LQI) between the two devices; routers attach through the strongest link towards the coordinator.") : ""].filter(Boolean);
  return albero(A.rad, "zb:" + r.k, { extra, leg: ["zb"] }) + (N.length ? `<div class="small muted zb1n">ℹ️ ${N.map(esc).join("<br>")}</div>` : "");
}
ACT.zbAggMappa = async el => {
  const r = retiZigbee().find(x => x.k === el.dataset.r); if (!r || !isAdmin()) return;
  AGG[r.k] = "in corso"; render(); toast("🔄 " + t("Chiedo la mappa: può volerci un minuto", "Asking for the map: it may take a minute"));
  try {
    if (r.fonte === "ZHA") { await ws({ type: "zha/topology/update" }); uncache("zb:zha"); delete AGG[r.k]; }
    else { const base = zbScelte().base, x = await ws({ type: "nduja_dashboard/zigbee_mappa", base, aggiorna: true }); uncache("zb:z2m:" + base);
      AGG[r.k] = x?.scaduto ? "scaduto" : x?.mqtt === false || x?.errore ? "errore" : undefined; if (!AGG[r.k]) delete AGG[r.k]; }
    if (!AGG[r.k]) toast("🕸️ " + t("Mappa aggiornata", "Map updated"));
  } catch (e) { console.warn("zigbee mappa", e); AGG[r.k] = "errore"; }
  render();
};

/* filtro «solo problemi» e «mostra tutti»: scelte di questo dispositivo / di questa apertura */
const soloProb = k => sGet("zbProb:" + k) === "1";
const tutti = {};
const MAX = 8;
function schedaRete(r) {
  const Z = zbScelte(), D = [...r.D], P = D.filter(d => d.prob), M = D.filter(d => d.muto || d.giu);
  const router = D.filter(d => d.ruolo === "router").length, term = D.filter(d => d.ruolo === "end").length;
  const L = D.filter(d => d.lqi != null && !(d.muto || d.giu)).map(d => d.lqi), medio = L.length ? Math.round(L.reduce((a, b) => a + b, 0) / L.length) : null;
  const solo = soloProb(r.k) && P.length;
  const ord = (a, b) => (b.muto || b.giu) - (a.muto || a.giu) || b.debole - a.debole || (a.lqi ?? 999) - (b.lqi ?? 999) || a.nome.localeCompare(b.nome, LOC);
  const vis = (solo ? P : D).sort(ord), mostra = solo || tutti[r.k] ? vis : vis.slice(0, MAX);
  const statoBr = r.stato == null ? "" : r.stato ? `<span class="tag ok">${t("connesso", "connected")}</span>` : `<span class="tag bad">${t("non connesso", "disconnected")}</span>`;
  const mappa = D.length && vistaMappa("zb:" + r.k);
  const right = (D.length ? interruttore("zb:" + r.k) : "") + (isAdmin() ? `<button class="btn sm" data-act="zbCfg" title="${t("Scelte della rete Zigbee", "Zigbee network settings")}" aria-label="${t("Scelte della rete Zigbee", "Zigbee network settings")}">⚙️</button>` : "");
  const nota = [];
  if (r.carica) nota.push(t("Carico l'elenco dei dispositivi da ZHA…", "Loading the device list from ZHA…"));
  if (r.fonte === "ZHA" && !r.completo && !r.carica) nota.push(t("Ruolo, ultima volta visto e segnale di ogni dispositivo li dà ZHA solo agli amministratori: qui vedi quello che dicono le entità.", "ZHA gives role, last seen and signal for each device to admins only: here you see what the entities say."));
  if (D.length && !D.some(d => d.lqi != null)) nota.push(r.fonte === "ZHA" ? t("Il segnale (LQI) non c'è: in Home Assistant attiva i sensori «LQI» dei dispositivi ZHA (sono disattivati di partenza).", "No signal (LQI): in Home Assistant enable the «LQI» sensors of the ZHA devices (they're disabled by default).")
    : t("Il segnale non c'è: in Home Assistant attiva i sensori «Linkquality» dei dispositivi Zigbee2MQTT (sono disattivati di partenza).", "No signal: in Home Assistant enable the «Linkquality» sensors of the Zigbee2MQTT devices (they're disabled by default)."));
  if (r.fonte === "Zigbee2MQTT" && D.length && !r.conVisto) nota.push(t("Per «ultima volta visto» accendi «last_seen» in Zigbee2MQTT (Impostazioni → Avanzate) e il sensore «Last seen» in Home Assistant; intanto conta chi risulta non disponibile.", "For «last seen» turn on «last_seen» in Zigbee2MQTT (Settings → Advanced) and the «Last seen» sensor in Home Assistant; meanwhile unavailable devices count."));
  if (D.some(d => d.ruoloStimato)) nota.push(t("Router e terminali sono stimati: a batteria = terminale, alla corrente = router.", "Routers and end devices are estimated: on battery = end device, on mains = router."));
  return card(`🐝 ${t("Rete Zigbee", "Zigbee network")} <span class="tag">${esc(r.nome)}</span> ${statoBr}`, `
    <div class="zb1h">
      ${r.coord ? `<div><small>${r.bridge ? "Bridge" : t("Coordinatore", "Coordinator")}</small><b class="zb1nm">${esc(r.coord)}</b>${r.coordSub ? `<span>${esc(r.coordSub)}</span>` : ""}</div>`
        : `<div><small>${t("Integrazione", "Integration")}</small><b class="zb1nm">${esc(r.fonte)}</b><span>${t("coordinatore non indicato", "coordinator not shown")}</span></div>`}
      <div><small>${t("Dispositivi", "Devices")}</small><b>${D.length}</b><span>🔌 ${router} · 🔋 ${term}</span></div>
      <div><small>${t("Segnale medio", "Average signal")}</small><b class="zb1c ${livello(medio)}">${medio ?? "—"}</b><span>LQI 0–255</span></div>
      <div class="${M.length ? "ko" : ""}"><small>${t("Non rispondono", "Not responding")}</small><b>${M.length}</b><span>${M.length ? t(`da più di ${Z.ore} h o non disponibili`, `over ${Z.ore} h or unavailable`) : "✅ " + t("tutti a posto", "all fine")}</span></div>
    </div>
    ${r.accoppia ? `<div class="note1">🔓 ${t("Accoppiamento aperto: i dispositivi nuovi possono entrare nella rete.", "Pairing open: new devices can join the network.")}</div>` : ""}
    ${mappa ? `<div class="zb1mp">${mappaHtml(r)}</div>` : D.length ? `<div class="row between zb1f"><div class="seg"><button class="${solo ? "" : "act"}" data-act="zbFiltro" data-k="${esc(r.k)}" data-v="0">${t("Tutti", "All")} ${D.length}</button><button class="${solo ? "act" : ""}" data-act="zbFiltro" data-k="${esc(r.k)}" data-v="1" ${P.length ? "" : "disabled"}>⚠️ ${t("Solo problemi", "Problems only")} ${P.length}</button></div></div>
    <div class="zb1l">${mostra.map(d => riga(r, d)).join("")}</div>
    ${!solo && vis.length > MAX ? `<button class="btn sm zb1m" data-act="zbTutti" data-k="${esc(r.k)}">${tutti[r.k] ? t("Mostra meno", "Show less") : t(`Mostra tutti (${vis.length})`, `Show all (${vis.length})`)}</button>` : ""}` : ""}
    ${nota.length ? `<div class="small muted zb1n">${nota.map(esc).join("<br>")}</div>` : ""}`, { cls: "span3 zb1", right: right ? `<div class="row zb1hr">${right}</div>` : "" });
}
/** le schede Zigbee della pagina Rete (una per rete) */
export const zigbeeSchede = () => retiZigbee().map(schedaRete).join("");

/* ---------- scheda di un dispositivo ---------- */
let aperto = null;
function schedaDev() {
  const r = retiZigbee().find(x => x.k === aperto?.r), d = r?.D.find(x => x.k === aperto.k);
  if (!d) return `<div class="sh-head"><h3>🐝 Zigbee</h3><button class="x" data-act="sheetClose">×</button></div><div class="empty">${t("Dispositivo non trovato.", "Device not found.")}</div>`;
  const v = (k, x, cls = "") => `<div class="${cls}"><small>${k}</small><b>${x}</b></div>`;
  const E = d.E.filter(x => S[x] && x !== d.battId).sort((a, b) => a.localeCompare(b)).slice(0, 30);
  const vistoTx = d.visto != null ? `${esc(Date.now() - d.visto < 60000 ? t("adesso", "now") : t(`${durata((Date.now() - d.visto) / 1000)} fa`, `${durata((Date.now() - d.visto) / 1000)} ago`))}<span>${esc(new Date(d.visto).toLocaleString(LOC, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</span>` : "—";
  return `<div class="sh-head"><div><h3>${icona(d)} ${esc(d.nome)}</h3><div class="small muted">${esc([d.maker, d.model].filter(Boolean).join(" · ") || r.fonte)} · ${esc(r.nome)}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${d.muto ? `<div class="note1 bad">📴 ${t("Non risponde da", "Not responding for")} <b>${esc(durata((Date.now() - (d.visto ?? d.giuDa)) / 1000))}</b>. ${d.battId ? t("Controlla la pila, poi avvicinalo a un router (un dispositivo Zigbee alla corrente).", "Check the battery, then move it closer to a router (a mains-powered Zigbee device).") : t("Controlla che sia alimentato; se lo è, spegnilo e riaccendilo.", "Check it has power; if it does, turn it off and on again.")}</div>`
      : d.giu ? `<div class="note1">⚠️ ${t("Adesso non è disponibile in Home Assistant.", "It's unavailable in Home Assistant right now.")}</div>` : d.debole ? `<div class="note1">📶 ${t("Segnale debole: un router Zigbee (una presa o una lampadina Zigbee) tra lui e il coordinatore aiuta.", "Weak signal: a Zigbee router (a Zigbee plug or bulb) between it and the coordinator helps.")}</div>` : ""}
    <div class="zb1h zb1d">
      ${v(t("Segnale (LQI)", "Signal (LQI)"), d.lqi == null ? "—" : `<span class="zb1c ${livello(d.lqi)}">${Math.round(d.lqi)}</span><span class="zb1b"><i class="${livello(d.lqi)}" style="width:${Math.max(3, Math.min(100, d.lqi / 2.55))}%"></i></span>`)}
      ${d.rssi != null ? v("RSSI", `${Math.round(d.rssi)} dBm`) : ""}
      ${v(t("Ultima volta visto", "Last seen"), vistoTx)}
      ${v(t("Ruolo", "Role"), d.ruolo ? esc(RUOLI()[d.ruolo][1]) + (d.ruoloStimato ? ` <span>${t("stimato", "estimated")}</span>` : "") : "—")}
      ${d.battId ? v(t("Batteria", "Battery"), d.batt != null ? `${Math.round(d.batt)}%` : `— <span>${t("non si legge adesso", "can't be read now")}</span>`, d.batt != null && d.batt < 20 ? "ko" : "") : d.rete === "mains" ? v(t("Alimentazione", "Power"), t("alla corrente", "mains")) : ""}
      ${d.ieee ? v("IEEE", `<span class="mono">${esc(d.ieee)}</span>`) : ""}
    </div>
    ${E.length ? `<div class="fl1">${t("Entità", "Entities")}</div><div class="stack">${E.map(x => `<button class="li" data-act="more" data-id="${x}"><div class="tx"><b>${esc(nm(x))}</b><span>${ok(x) ? esc(S[x].state) + (S[x].attributes.unit_of_measurement ? " " + esc(S[x].attributes.unit_of_measurement) : "") : t("non disponibile", "unavailable")}</span></div><span class="st">›</span></button>`).join("")}</div>` : ""}
    ${isAdmin() && d.dev ? `<div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn" data-act="zbApriHA" data-id="${esc(d.dev)}">↗ ${t("Apri in Home Assistant", "Open in Home Assistant")}</button></div>` : ""}`;
}

/* ---------- ⚙️ scelte ---------- */
function schedaCfg() {
  const Z = zbScelte(), M = zigbeeMuti().length;
  return `<div class="sh-head"><div><h3>🐝 ${t("Rete Zigbee", "Zigbee network")}</h3><div class="small muted">${t("Vale per tutta la casa.", "It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>📴 ${t("Non risponde da più di (ore)", "Not responding for more than (hours)")}</span><input type="number" min="1" max="720" step="1" value="${Z.ore}" data-chg="zbNum" data-k="ore">
      <small>${t(`Un dispositivo che non si fa sentire da più di queste ore è «non risponde». I sensori a pila parlano poco: con meno di 6 ore potresti avere falsi allarmi. Di partenza ${ZB_DEF.ore}.`, `A device not heard from for more than these hours is «not responding». Battery sensors talk rarely: under 6 hours you may get false alarms. Default ${ZB_DEF.ore}.`)}</small></label>
    <label class="fld1"><span>📶 ${t("Segnale debole sotto (LQI)", "Weak signal below (LQI)")}</span><input type="number" min="1" max="254" step="1" value="${Z.lqi}" data-chg="zbNum" data-k="lqi">
      <small>${t(`L'LQI va da 0 a 255: sotto questo numero la barra è rossa, fino a 60 sopra è arancione. Di partenza ${ZB_DEF.lqi}.`, `LQI goes from 0 to 255: below this number the bar is red, up to 60 above it's orange. Default ${ZB_DEF.lqi}.`)}</small></label>
    ${retiZigbee().some(r => r.bridge) ? `<label class="fld1"><span>🕸️ ${t("Argomento MQTT di Zigbee2MQTT", "Zigbee2MQTT MQTT topic")}</span><input type="text" value="${esc(Z.base)}" data-chg="zbBase" autocomplete="off" spellcheck="false">
      <small>${t("Serve per la mappa della rete: è il «base_topic» di Zigbee2MQTT (Impostazioni → MQTT). Di partenza «zigbee2mqtt».", "Needed for the network map: it's Zigbee2MQTT's «base_topic» (Settings → MQTT). Default «zigbee2mqtt».")}</small></label>` : ""}
    <label class="li rfc1" style="margin-top:12px"><input type="checkbox" data-chg="zbAvv" ${Z.avviso ? "checked" : ""}><div class="tx"><b>🔔 ${t("Avviso in Home", "Alert on Home")}</b><span>${t("Negli Avvisi della Home quando uno o più dispositivi Zigbee non rispondono.", "In Home's Alerts when one or more Zigbee devices aren't responding.")}${M ? " " + t(`Adesso: ${M}.`, `Now: ${M}.`) : ""}</span></div></label>`;
}
const salvaZ = (fn, msg) => cambia(l => { l.rete = JSON.parse(JSON.stringify(l.rete || {})); const z = { ...(l.rete.zigbee || {}) }; fn(z);
  for (const k of Object.keys(z)) if (z[k] === undefined) delete z[k]; if (Object.keys(z).length) l.rete.zigbee = z; else delete l.rete.zigbee; }, msg);
CHG.zbNum = el => {
  const k = el.dataset.k, [lo, hi] = ZB_LIM[k], v = Math.round(+String(el.value).replace(",", "."));
  if (el.value === "" || !(v >= lo && v <= hi)) { el.value = zbScelte()[k]; return toast(t(`Scrivi un numero da ${lo} a ${hi}`, `Enter a number from ${lo} to ${hi}`), true); }
  salvaZ(z => { z[k] = v === ZB_DEF[k] ? undefined : v; }, "🐝 " + t("Salvato", "Saved"));
};
CHG.zbBase = el => {
  const v = String(el.value || "").trim().replace(/\/+$/, "");
  if (v && !/^[A-Za-z0-9_\-/]{1,64}$/.test(v)) { el.value = zbScelte().base; return toast(t("Solo lettere, numeri, «_», «-» e «/»", "Only letters, digits, «_», «-» and «/»"), true); }
  salvaZ(z => { z.base = !v || v === "zigbee2mqtt" ? undefined : v; }, "🕸️ " + t("Salvato", "Saved"));
};
CHG.zbAvv = el => salvaZ(z => { z.avviso = el.checked ? undefined : false; }, el.checked ? "🔔 " + t("Avviso in Home acceso", "Home alert on") : "🔕 " + t("Avviso in Home spento", "Home alert off"));
Object.assign(ACT, {
  zbDev: el => { aperto = { r: el.dataset.r, k: el.dataset.k }; openSheet(schedaDev); },
  zbCfg: () => { if (isAdmin()) openSheet(schedaCfg); },
  zbFiltro: el => { sSet("zbProb:" + el.dataset.k, el.dataset.v); render(); },
  zbTutti: el => { tutti[el.dataset.k] = !tutti[el.dataset.k]; render(); },
  zbApriHA: el => { closeSheet(); apriHA("/config/devices/device/" + encodeURIComponent(el.dataset.id)); },
});

/* ---------- avviso negli Avvisi della Home ---------- */
VISTE.zigbeeAvvisi = () => {
  if (!zbScelte().avviso) return [];
  const M = zigbeeMuti(); if (!M.length) return [];
  return [{ k: "zb:" + M.map(d => d.k).sort().join(","), ic: "🐝", go: "rete",
    b: M.length === 1 ? esc(M[0].nome) + " " + t("non risponde", "isn't responding") : t(`Zigbee: ${M.length} non rispondono`, `Zigbee: ${M.length} not responding`),
    s: M.length === 1 ? t("da ", "for ") + esc(durata((Date.now() - (M[0].visto ?? M[0].giuDa)) / 1000)) + " · Zigbee" : esc(M.slice(0, 3).map(d => d.nome).join(", ") + (M.length > 3 ? "…" : "")) }];
};
/** una riga per la scheda Rete della Home */
export function zigbeeRigaHome() {
  const R = retiZigbee(); if (!R.length) return "";
  const M = zigbeeMuti(), n = R.reduce((a, r) => a + r.D.length, 0);
  return M.length ? `<span class="tag bad">🐝 ${M.length === 1 ? esc(M[0].nome) + " " + t("non risponde", "not responding") : t(`${M.length} Zigbee non rispondono`, `${M.length} Zigbee not responding`)}</span>`
    : `<span class="tag ok">🐝 ${n} Zigbee ${t("ok", "ok")}</span>`;
}
