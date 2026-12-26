/* 🗺️ Mappa con più tracker nelle pagine personalizzate (0.8.48, #53).
   I device_tracker aggiunti a una pagina personalizzata finiscono in una scheda con la mappa: tutti insieme, con nome, icona,
   ultimo aggiornamento, batteria (se c'è) e distanza da casa. La mappa è fatta qui, senza librerie: tasselli di OpenStreetMap
   (proiezione di Mercatore), trascina, pizzica, rotellina, doppio tocco, ＋ − e «⌂ mostra tutti».
   Il riquadro della mappa ha data-keep: il disegno normale della pagina non lo tocca, lo aggiorna monta() dopo ogni disegno.
   Finché non la muovi, la mappa si risistema da sola quando i tracker si spostano; ⌂ torna a quel modo.
   L'icona di ogni tracker si cambia in ✏️ Modifica (tocco sull'icona), salvata nella pagina (customPages[].icone). */
import { S, ACT, LAYOUT, REG, UI, t, esc, nm, ok, attr, ago, fnum, km, saveLayout, toast, openSheet, closeSheet, render, idsDispositivo } from "./core.js";
import { coordinate } from "./people.js";
import { item } from "./edit.js";

const TS = 256, ZMIN = 2, ZMAX = 19, ZFIT = 16;
const tile = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const ICONE = ["📍", "🚗", "🔑", "🎒", "👜", "🧳", "🛵", "🚲", "🐾", "📱", "⌚", "🏷️", "👤", "🚐", "🚜", "⛵"];
const ST = {};   // stato di ogni mappa: { cu, cv, z, auto, sel, el, tiles: Map, ... }

export const eTracker = id => id.startsWith("device_tracker.");

/* ---------- dati di un tracker ---------- */
const pagina = k => (LAYOUT.customPages || []).find(p => p.id === k);
function iconaAuto(id) {
  const s = (nm(id) + " " + id).toLowerCase();
  return /auto\b|car\b|macchin|vettur|tesla|model_?\d|fiat|panda/.test(s) ? "🚗" : /chiav|key/.test(s) ? "🔑" : /moto|scooter|vespa/.test(s) ? "🛵"
    : /bici|bike/.test(s) ? "🚲" : /zain|backpack|bag\b|borsa|valig/.test(s) ? "🎒" : /cane|dog|gatt|cat\b|pet/.test(s) ? "🐾"
    : /watch|orolog/.test(s) ? "⌚" : /telefon|phone|iphone|pixel|galaxy|smartphone/.test(s) ? "📱" : /tag|tile|airtag/.test(s) ? "🏷️" : "📍";
}
const icona = (k, id) => pagina(k)?.icone?.[id] || iconaAuto(id);
const foto = id => { const u = attr(id, "entity_picture"); return typeof u === "string" && u ? u : null; };
/** batteria: attributo del tracker, oppure il sensore di batteria dello stesso dispositivo (o con lo stesso nome: sensor.<nome>_battery…) */
export function batteria(id) {
  for (const a of ["battery_level", "battery"]) { const v = attr(id, a); if (v != null && v !== "" && !isNaN(+v)) return Math.round(+v); }
  const ob = id.split(".")[1], dev = REG[id]?.device;
  const cand = [...(dev ? idsDispositivo(dev) : []), ...Object.keys(S).filter(x => x.startsWith("sensor." + ob + "_batt"))];
  const s = cand.find(x => x.startsWith("sensor.") && ok(x) && !isNaN(+S[x].state) && (attr(x, "device_class") === "battery" || /_batt/.test(x)));
  return s ? Math.round(+S[s].state) : null;
}
/** quando l'ha visto l'ultima volta: last_seen & co. se il tracker lo dice, altrimenti l'ultimo aggiornamento in Home Assistant */
export function visto(id) {
  for (const a of ["last_seen", "last_update", "last_updated", "last_time_reported", "timestamp"]) {
    const v = attr(id, a); if (v == null || v === "") continue;
    const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
    if (!isNaN(d)) return d.toISOString();
  }
  return S[id]?.last_updated || S[id]?.last_changed || null;
}
function dove(id) {
  if (!ok(id)) return t("non raggiungibile", "unavailable");
  const s = S[id].state;
  if (s === "home") return "🏠 " + t("A casa", "Home");
  if (s === "not_home") return t("Fuori casa", "Away");
  const z = Object.keys(S).find(x => x.startsWith("zone.") && (x.split(".")[1] === s || attr(x, "friendly_name") === s));
  return "📍 " + (z ? attr(z, "friendly_name") || s : s);
}
const casa = () => coordinate("zone.home");
function distanza(id) {
  const p = coordinate(id), h = casa(); if (!p || !h || S[id]?.state === "home") return "";
  const d = km(p.lat, p.lon, h.lat, h.lon);
  return d < 1 ? Math.round(d * 1000) + " m" : fnum(d, d < 10 ? 1 : 0) + " km";
}

/* ---------- proiezione (Mercatore, coordinate 0..1) ---------- */
const U = lon => (lon + 180) / 360;
const V = lat => { const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const mondo = z => TS * Math.pow(2, z);
const metriPx = (lat, z) => 40075016.686 * Math.cos(lat * Math.PI / 180) / mondo(z);

/* ---------- la scheda ---------- */
/** la scheda della mappa per i tracker T della pagina k (tutti: quelli senza coordinate restano solo nell'elenco) */
export function mappaCard(k, T) {
  const m = ST[k] || (ST[k] = { auto: true, sel: null, z: null, tiles: new Map() });
  if (m.sel && !T.includes(m.sel)) m.sel = null;
  const G = T.filter(id => coordinate(id));
  const riga = id => {
    const b = batteria(id), v = visto(id), ic = icona(k, id), f = foto(id), d = distanza(id), gps = !!coordinate(id);
    const pic = f ? `<img src="${esc(f)}" alt="" loading="lazy" onerror="this.remove()">` : "";
    const icHtml = UI.edit ? `<button class="trk1ic" data-act="mtIco" data-k="${esc(k)}" data-id="${id}" title="${esc(t("Cambia icona", "Change icon"))}">${pic}<em>${ic}</em></button>`
      : `<span class="trk1ic">${pic}<em>${ic}</em></span>`;
    const sotto = [dove(id), d, v ? "🕒 " + ago(v) : ""].filter(Boolean).map(esc).join(" · ");
    return item(id, `<div class="trk1r ${m.sel === id ? "on" : ""} ${ok(id) ? "" : "dis"}">
      ${icHtml}
      <button class="trk1tx" ${gps ? `data-act="mtSel" data-k="${esc(k)}" data-id="${id}"` : `data-act="more" data-id="${id}"`}><b>${esc(nm(id))}</b><span>${sotto}${gps ? "" : " · " + esc(t("senza posizione", "no location"))}</span></button>
      ${b != null ? `<span class="trk1bt ${b <= 15 ? "low" : ""}" title="${esc(t("Batteria", "Battery"))}">${b <= 15 ? "🪫" : "🔋"} ${b}%</span>` : ""}
      <button class="trk1i" data-act="more" data-id="${id}" aria-label="${esc(t("Dettagli", "Details"))}">ℹ️</button></div>`, k);
  };
  const sel = m.sel && coordinate(m.sel);
  const mappa = G.length || casa() ? `<div class="trk1m" data-keep data-mt="${esc(k)}" role="application" aria-label="${esc(t("Mappa dei tracker", "Tracker map"))}"></div>
      <div class="trk1f">${sel ? `<a class="btn sm" href="https://www.openstreetmap.org/?mlat=${sel.lat}&mlon=${sel.lon}#map=17/${sel.lat}/${sel.lon}" target="_blank" rel="noopener">🗺️ ${esc(nm(m.sel))}: ${t("apri la mappa", "open map")}</a>` : ""}
        <span class="trk1at">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></span></div>` : "";
  const tr = UI.edit ? ` data-tr="pg" data-trc="${esc(k)}"` : "";
  return `<section class="card span3 trk1">
    <div class="row between" style="gap:8px;flex-wrap:wrap;margin-bottom:10px"><h3 style="margin:0">🗺️ ${t("Mappa", "Map")}</h3>
      <span class="small muted">${G.length === 1 ? t("1 tracker sulla mappa", "1 tracker on the map") : t(`${G.length} tracker sulla mappa`, `${G.length} trackers on the map`)}</span></div>
    ${mappa}
    <div class="trk1l"${tr}>${T.map(riga).join("")}</div>
  </section>`;
}

/* ---------- disegno della mappa (dopo ogni disegno della pagina) ---------- */
export function monta() {
  document.querySelectorAll(".trk1m[data-mt]").forEach(el => {
    const k = el.dataset.mt, p = pagina(k), m = ST[k]; if (!p || !m) return;
    if (m.el !== el || !m.lt || !el.contains(m.lt)) prepara(el, m, k);
    m.ids = p.items.filter(id => S[id] && eTracker(id) && coordinate(id));
    if (m.auto || m.z == null) adatta(m);
    disegna(m);
  });
}
function prepara(el, m, k) {
  m.el = el; m.k = k; m.tiles = new Map();
  el.innerHTML = `<div class="trk1t"></div><div class="trk1o"></div><div class="trk1c">
    <button data-act="mtZoom" data-k="${esc(k)}" data-v="1" aria-label="${esc(t("Avvicina", "Zoom in"))}">＋</button>
    <button data-act="mtZoom" data-k="${esc(k)}" data-v="-1" aria-label="${esc(t("Allontana", "Zoom out"))}">−</button>
    <button data-act="mtTutti" data-k="${esc(k)}" aria-label="${esc(t("Mostra tutti", "Show all"))}" title="${esc(t("Mostra tutti", "Show all"))}">⌂</button></div>`;
  m.lt = el.querySelector(".trk1t"); m.lo = el.querySelector(".trk1o"); m.ultimo = null;
  if (el._mt) return;   // stesso riquadro ridisegnato: ascoltatori già messi
  el._mt = 1;
  try { new ResizeObserver(() => { if (m.el !== el) return; if (m.auto) adatta(m); disegna(m); }).observe(el); } catch {}
  gesti(el, m);
}
function dim(m) { return [m.el.clientWidth || 300, m.el.clientHeight || 300]; }
function punti(m) {
  const P = m.ids.map(id => coordinate(id));
  if (!P.length) { const h = casa(); if (h) P.push(h); }
  return P;
}
function adatta(m) {
  const P = punti(m), [w, h] = dim(m);
  if (!P.length) { m.cu = U(12.5); m.cv = V(42); m.z = 5; return; }
  const us = P.map(p => U(p.lon)), vs = P.map(p => V(p.lat));
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  /* margini: sopra il segnaposto col nome (alto ~70 px), ai lati il nome, sotto poco */
  /* a destra anche i pulsanti ＋ − ⌂ */
  const SU = 72, GIU = 24, SX = 60, DX = 96, du = Math.max(u1 - u0, 1e-9), dv = Math.max(v1 - v0, 1e-9);
  const z = Math.log2(Math.min(Math.max(60, w - SX - DX) / (du * TS), Math.max(60, h - SU - GIU) / (dv * TS)));
  m.z = P.length > 1 && isFinite(z) ? Math.max(ZMIN, Math.min(ZFIT, z)) : 15;
  m.cu = (u0 + u1) / 2 + (DX - SX) / 2 / mondo(m.z); m.cv = (v0 + v1) / 2 - (SU - GIU) / 2 / mondo(m.z);
}
function limita(m) {
  m.z = Math.max(ZMIN, Math.min(ZMAX, m.z));
  m.cu = ((m.cu % 1) + 1) % 1;
  m.cv = Math.max(0, Math.min(1, m.cv));
}
function disegna(m) {
  if (!m.el || !m.el.isConnected) return;
  limita(m);
  const [w, h] = dim(m), tz = Math.max(0, Math.min(ZMAX, Math.round(m.z))), n = 1 << tz;
  /* tasselli dello zoom intero più vicino; quelli di altri zoom restano sotto finché i nuovi non sono arrivati */
  const pos = (z, x, y) => { const sc = Math.pow(2, m.z - z), cx = m.cu * TS * (1 << z), cy = m.cv * TS * (1 << z);
    return [w / 2 + (x * TS - cx) * sc, h / 2 + (y * TS - cy) * sc, TS * sc]; };
  const sc = Math.pow(2, m.z - tz), cx = m.cu * TS * n, cy = m.cv * TS * n;
  const x0 = Math.floor((cx - w / 2 / sc) / TS), x1 = Math.floor((cx + w / 2 / sc) / TS);
  const y0 = Math.max(0, Math.floor((cy - h / 2 / sc) / TS)), y1 = Math.min(n - 1, Math.floor((cy + h / 2 / sc) / TS));
  const ora = new Set();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const key = `${tz}/${x}/${y}`; ora.add(key);
    let im = m.tiles.get(key);
    if (!im) {
      im = document.createElement("img"); im.alt = ""; im.draggable = false; im.decoding = "async";
      im.onload = () => { im.dataset.ok = "1"; pulisci(m); }; im.onerror = () => { im.dataset.ok = "1"; im.style.visibility = "hidden"; pulisci(m); };
      im.src = tile(tz, ((x % n) + n) % n, y); im._z = tz; im._x = x; im._y = y;
      m.tiles.set(key, im); m.lt.appendChild(im);
    }
  }
  m.ora = ora;
  for (const [key, im] of m.tiles) {
    const [l, tp, s] = pos(im._z, im._x, im._y), fuori = l > w || tp > h || l + s < 0 || tp + s < 0;
    if (fuori && (im._z === tz ? !ora.has(key) : true)) { im.remove(); m.tiles.delete(key); continue; }
    im.style.cssText = `left:0;top:0;width:${s + .5}px;height:${s + .5}px;transform:translate(${l}px,${tp}px);z-index:${im._z === tz ? 2 : 1}`;
  }
  pulisci(m);
  /* segnaposti: casa, poi i tracker (quello scelto sopra a tutti) */
  const scr = (lat, lon) => [w / 2 + (U(lon) - m.cu) * mondo(m.z), h / 2 + (V(lat) - m.cv) * mondo(m.z)];
  const hm = casa(); let html = "";
  if (hm) {
    const [x, y] = scr(hm.lat, hm.lon), r = (+attr("zone.home", "radius") || 100) / metriPx(hm.lat, m.z);
    if (r > 6) html += `<i class="trk1z" style="left:${x}px;top:${y}px;width:${r * 2}px;height:${r * 2}px"></i>`;
    html += `<span class="trk1h" style="left:${x}px;top:${y}px" title="${esc(attr("zone.home", "friendly_name") || t("Casa", "Home"))}">🏠</span>`;
  }
  const ids = [...m.ids].sort((a, b) => (a === m.sel) - (b === m.sel));
  for (const id of ids) {
    const p = coordinate(id), [x, y] = scr(p.lat, p.lon), acc = +attr(id, "gps_accuracy") || 0, r = acc / metriPx(p.lat, m.z), f = foto(id);
    if (r > 8 && acc < 20000) html += `<i class="trk1a" style="left:${x}px;top:${y}px;width:${r * 2}px;height:${r * 2}px"></i>`;
    html += `<button class="trk1p ${m.sel === id ? "on" : ""} ${ok(id) ? "" : "dis"}" style="left:${x}px;top:${y}px" data-act="mtSel" data-k="${esc(m.k)}" data-id="${id}" aria-label="${esc(nm(id))}">
      <span class="trk1pi">${f ? `<img src="${esc(f)}" alt="" onerror="this.remove()">` : ""}<em>${icona(m.k, id)}</em></span><b>${esc(nm(id))}</b></button>`;
  }
  if (html !== m.ultimo) { m.lo.innerHTML = html; m.ultimo = html; }
}
/* via i tasselli di altri zoom quando quelli nuovi visibili sono tutti arrivati */
function pulisci(m) {
  if (!m.ora) return;
  for (const key of m.ora) if (m.tiles.get(key)?.dataset.ok !== "1") return;
  for (const [key, im] of m.tiles) if (!m.ora.has(key)) { im.remove(); m.tiles.delete(key); }
}

/* ---------- gesti: trascina, pizzica, rotellina, doppio tocco ---------- */
function zoomA(m, z, sx, sy) {
  const [w, h] = dim(m), z1 = Math.max(ZMIN, Math.min(ZMAX, z));
  const u = m.cu + (sx - w / 2) / mondo(m.z), v = m.cv + (sy - h / 2) / mondo(m.z);
  m.cu = u - (sx - w / 2) / mondo(z1); m.cv = v - (sy - h / 2) / mondo(z1); m.z = z1;
}
function gesti(el, m) {
  const dita = new Map(); let ini = null, mosso = false, raf = 0;
  const ridisegna = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; disegna(m); }); };
  const loc = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const stato = () => {
    const P = [...dita.values()];
    if (P.length === 1) return { n: 1, x: P[0][0], y: P[0][1], cu: m.cu, cv: m.cv, z: m.z };
    const [a, b] = P; return { n: 2, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, cu: m.cu, cv: m.cv, z: m.z };
  };
  el.addEventListener("pointerdown", e => {
    if (e.target.closest(".trk1c")) return;
    if (dita.size >= 2) return;
    dita.set(e.pointerId, loc(e)); ini = stato(); if (dita.size === 1) mosso = false;
    try { el.setPointerCapture(e.pointerId); } catch {}
  });
  el.addEventListener("pointermove", e => {
    if (!dita.has(e.pointerId)) return;
    dita.set(e.pointerId, loc(e)); const s = stato();
    if (s.n !== ini.n) { ini = s; return; }
    if (s.n === 1) {
      const dx = s.x - ini.x, dy = s.y - ini.y; if (!mosso && Math.hypot(dx, dy) < 5) return;
      mosso = true; m.auto = false; m.cu = ini.cu - dx / mondo(m.z); m.cv = ini.cv - dy / mondo(m.z);
    } else {
      mosso = true; m.auto = false; m.cu = ini.cu; m.cv = ini.cv; m.z = ini.z;
      zoomA(m, ini.z + Math.log2(s.d / ini.d), ini.x, ini.y);
      m.cu -= (s.x - ini.x) / mondo(m.z); m.cv -= (s.y - ini.y) / mondo(m.z);
    }
    ridisegna();
  });
  const fine = e => { if (!dita.has(e.pointerId)) return; dita.delete(e.pointerId); ini = dita.size ? stato() : null; };
  el.addEventListener("pointerup", fine); el.addEventListener("pointercancel", fine);
  /* un trascinamento che finisce su un segnaposto non lo sceglie */
  el.addEventListener("click", e => { if (mosso) { e.stopPropagation(); e.preventDefault(); mosso = false; } }, true);
  el.addEventListener("wheel", e => { e.preventDefault(); m.auto = false; const [x, y] = loc(e); zoomA(m, m.z - e.deltaY * (e.deltaMode ? .05 : .0025), x, y); ridisegna(); }, { passive: false });
  el.addEventListener("dblclick", e => { if (e.target.closest(".trk1c,.trk1p")) return; e.preventDefault(); m.auto = false; const [x, y] = loc(e); zoomA(m, Math.round(m.z) + 1, x, y); ridisegna(); });
}

/* ---------- azioni ---------- */
const pagIcone = k => (LAYOUT.customPages || []).find(p => p.id === k);
function schedaIcona(k, id) {
  const att = pagIcone(k)?.icone?.[id] || "";
  return `<div class="sh-head"><div><h3>${t("Icona sulla mappa", "Map icon")}</h3><div class="small muted">${esc(nm(id))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="ic1">${ICONE.map(i => `<button class="${att === i ? "act" : ""}" data-act="mtIcoSet" data-k="${esc(k)}" data-id="${id}" data-v="${i}">${i}</button>`).join("")}</div>
    <button class="btn sm" data-act="mtIcoSet" data-k="${esc(k)}" data-id="${id}" data-v="" style="margin-top:12px">↺ ${t("Automatica", "Automatic")} (${iconaAuto(id)})</button>`;
}
Object.assign(ACT, {
  mtSel: el => {
    const m = ST[el.dataset.k]; if (!m) return;
    const id = el.dataset.id; m.sel = m.sel === id ? null : id;
    const p = m.sel && coordinate(m.sel);
    if (p && m.el) { m.auto = false; m.cu = U(p.lon); m.cv = V(p.lat); if (m.z < 14) m.z = 15; }
    render();
  },
  mtZoom: el => { const m = ST[el.dataset.k]; if (!m?.el) return; m.auto = false; const [w, h] = dim(m); zoomA(m, Math.round(m.z) + (+el.dataset.v), w / 2, h / 2); disegna(m); },
  mtTutti: el => { const m = ST[el.dataset.k]; if (!m?.el) return; m.auto = true; m.sel = null; adatta(m); render(); },
  mtIco: el => openSheet(() => schedaIcona(el.dataset.k, el.dataset.id)),
  mtIcoSet: async el => {
    const { k, id, v } = el.dataset, l = JSON.parse(JSON.stringify(LAYOUT)), p = (l.customPages || []).find(x => x.id === k); if (!p) return;
    p.icone = { ...(p.icone || {}) }; if (v) p.icone[id] = v; else delete p.icone[id];
    if (!Object.keys(p.icone).length) delete p.icone;
    try { await saveLayout(l); closeSheet(); toast("💾 " + (v || iconaAuto(id)) + " " + nm(id)); } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
  },
});
