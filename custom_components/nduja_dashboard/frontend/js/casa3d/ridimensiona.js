/* 'Nduja Dashboard — 🏠 Casa 3D (0.8.36, #45): cambiare tutta la casa senza ridisegnarla.
   - 📐 Ridimensiona: tutti i piani (o uno solo) più grandi o più piccoli intorno allo stesso centro, di una percentuale o da una misura
     vera («questa stanza è larga 4,20 m»). Si scalano le misure in pianta (stanze, lati curvi, muri, porte e finestre, luci, dispositivi,
     mobili, scale, lucernari, la planimetria con la sua scala, i lati del tetto su misura); non le altezze né gli spessori dei muri.
     Mobili, porte, finestre e scale cambiano misura solo se lo si chiede (hanno già le misure vere del catalogo): di solito si spostano
     e basta, e i mobili appoggiati a un muro restano appoggiati.
   - ✋ Sposta tutto il piano (con la planimetria): per allinearlo al piano di sopra o di sotto.
   - ✋ Sposta una stanza con quello che c'è dentro (contenuto() e trasla(), li usa editor.js per il trascinamento e le frecce).
   Le schede mostrano l'anteprima (dati provvisori, niente salvato); ✓ Applica fa una copia di sicurezza («casa3d», copie.py) e un passo
   solo di ↶ Annulla; ✖ Annulla o chiudere la scheda rimette tutto com'era. Nessun campo cambia nome: le case salvate prima restano uguali. */
import { ACT, CHG, UI, HOOKS, t, esc, fnum, toast, openSheet, closeSheet, render, sDel, isAdmin } from "../core.js";
import { D, cfg, provvisorio, istantanea, passo, rimetti, VISTA } from "./dati.js";
import * as G from "./geometria.js";
import { mobiliDi, rad, aggancia } from "./arreda.js";
import { misure } from "./catalogo.js";
import { scaleDi, forma } from "./scale.js";
import { salita, sopra as pianoSopra, sotto as pianoSotto, nome as nomePiano, elenco as elencoPiani } from "./piani.js";
import { copiaPrima } from "../copie.js";

const r3 = v => Math.round(v * 1000) / 1000;
const okP = q => Array.isArray(q) && q.length >= 2 && Number.isFinite(+q[0]) && Number.isFinite(+q[1]);
const num = v => v !== "" && v != null && Number.isFinite(+v);
/** la percentuale da mostrare: 110 %, 104,5 % (senza gli errori di arrotondamento: 1,1 × 100 = 110,00000000000001) */
const pcK = k => { const v = Math.round(k * 1000) / 10; return fnum(v, v % 1 ? 1 : 0); };
const cl = (v, a, b) => Math.max(a, Math.min(b, v));

/* ================= conti ================= */
/** il centro del riquadro di tutte le stanze (e muri) dei piani f (tutti se non dati): lo stesso per tutti i piani, così restano allineati */
export function centroCasa(d, soli = null) {
  const L = [];
  for (const [f, P] of Object.entries(d?.piani || {})) { if (soli && !soli.includes(f)) continue;
    for (const s of P.stanze || []) for (const q of s.pts || []) if (okP(q)) L.push(q);
    for (const m of P.muri || []) for (const q of [m.a, m.b]) if (okP(q)) L.push(q); }
  if (!L.length) for (const [f, P] of Object.entries(d?.piani || {})) if ((!soli || soli.includes(f)) && P.img && num(P.img.x)) L.push([+P.img.x, +P.img.y]);
  if (!L.length) return [0, 0];
  const B = G.riquadro(L); return [r3((B.x0 + B.x1) / 2), r3((B.y0 + B.y1) / 2)];
}

/** i muri a cui è appoggiato ogni mobile (faccia a meno di 3 cm): Map(id → [{ a, n, gap, sp }]) — per riappoggiarlo dopo il cambio di scala */
function appoggi(P, c) {
  const M = G.muri(P, c).muri, out = new Map();
  for (const m of mobiliDi(P)) {
    const x = misure(m), a = rad(+m.a || 0), ux = [Math.cos(a), Math.sin(a)], uz = [-Math.sin(a), Math.cos(a)], p = [+m.x, +m.y], L = [];
    for (const w of M) {
      const Lw = G.dist(w.a, w.b); if (Lw < .05) continue;
      const u = G.mul(G.sub(w.b, w.a), 1 / Lw), n0 = G.perp(u), s = G.dot(G.sub(p, w.a), n0), tt = G.dot(G.sub(p, w.a), u);
      if (tt < -.05 || tt > Lw + .05) continue;
      const h = Math.abs(G.dot(ux, n0)) * x.w / 2 + Math.abs(G.dot(uz, n0)) * x.d / 2, gap = Math.abs(s) - w.sp / 2 - h;
      if (Math.abs(gap) > .03) continue;
      const n = s >= 0 ? n0 : G.mul(n0, -1);
      if (L.some(o => Math.abs(G.dot(o.n, n)) > .9)) continue;   // due muri paralleli: tengo il primo
      L.push({ a: w.a, n, gap, sp: w.sp });
    }
    if (L.length) out.set(m.id, L);
  }
  return out;
}

/**
 * Trasforma il piano P (dati grezzi, cambiati sul posto): fp porta un punto della pianta nel punto nuovo, k è quanto cambiano le
 * lunghezze (1 = spostamento). misure = anche le misure di mobili, porte, finestre, scale e lucernari. c = cfg (per i muri).
 */
export function trasformaPiano(P, fp, k = 1, { misure: mis = false, c = cfg() } = {}) {
  if (!P || typeof P !== "object") return P;
  const app = k !== 1 && Array.isArray(P.mobili) ? appoggi({ stanze: P.stanze || [], muri: P.muri || [], aperture: P.aperture || [], mobili: P.mobili }, c) : null;
  const pt = q => okP(q) ? G.pulito(fp([+q[0], +q[1]])) : q;
  const xy = o => { if (o && num(o.x) && num(o.y)) { const q = G.pulito(fp([+o.x, +o.y])); o.x = q[0]; o.y = q[1]; } };
  const lung = (o, ...K) => { if (k === 1 || !mis) return; for (const kk of K) if (num(o[kk])) o[kk] = r3(+o[kk] * k); };
  for (const s of P.stanze || []) {
    if (Array.isArray(s.pts)) s.pts = s.pts.map(pt);
    if (k !== 1 && s.curve && typeof s.curve === "object") for (const i of Object.keys(s.curve)) if (num(s.curve[i])) s.curve[i] = +(+s.curve[i] * k).toFixed(2);
    if (s.ico && okP(s.ico.p)) s.ico = { ...s.ico, p: pt(s.ico.p) };
  }
  for (const w of P.muri || []) { w.a = pt(w.a); w.b = pt(w.b); }
  for (const ap of P.aperture || []) { xy(ap); lung(ap, "w"); }
  for (const K of ["luci", "disp"]) if (P[K] && typeof P[K] === "object") for (const o of Object.values(P[K])) if (o && okP(o.p)) o.p = pt(o.p);
  for (const m of P.mobili || []) {
    if (mis && k !== 1 && m && num(m.x)) { const x = misure(m); m.w = r3(x.w * k); m.d = r3(x.d * k); }
    xy(m);
  }
  for (const sc of P.scale || []) { xy(sc); lung(sc, "w", "l", "l2", "r", "bw"); }
  for (const l of P.lucernari || []) { xy(l); lung(l, "w", "l"); }
  if (P.img && num(P.img.x)) {
    xy(P.img);
    if (k !== 1) { if (num(P.img.s)) P.img.s = +(+P.img.s * k).toPrecision(8); if (P.img.scala && num(P.img.scala.m)) P.img.scala = { ...P.img.scala, m: r3(+P.img.scala.m * k) }; }
  }
  /* i mobili appoggiati a un muro restano appoggiati: la faccia alla stessa distanza dal muro (il muro non cambia spessore) */
  const Pn = { stanze: P.stanze || [], muri: P.muri || [], aperture: P.aperture || [], mobili: P.mobili };
  if (app) for (const m of P.mobili || []) {
    const L = app.get(m?.id); if (!L) continue;
    const x = misure(m), a = rad(+m.a || 0), ux = [Math.cos(a), Math.sin(a)], uz = [-Math.sin(a), Math.cos(a)];
    let p = [+m.x, +m.y];
    for (const o of L) { const a2 = fp(o.a), h = Math.abs(G.dot(ux, o.n)) * x.w / 2 + Math.abs(G.dot(uz, o.n)) * x.d / 2, voglio = o.sp / 2 + h + o.gap, ora = G.dot(G.sub(p, a2), o.n);
      p = G.add(p, G.mul(o.n, voglio - ora)); }
    m.x = r3(p[0]); m.y = r3(p[1]);
    /* rimpicciolendo, un fianco può finire dentro il muro accanto: lo riappoggio come quando lo si posa (in angolo) */
    if (k < 1) { const r = aggancia(m, Pn, c); if (r.muro && Math.hypot(r.x - m.x, r.y - m.y) < .35) { m.x = r.x; m.y = r.y; } }
  }
  return P;
}

/** le falde su misura del tetto seguono i lati (a, b e la distanza del punto); le altezze no. L'id del lato si rifà come in falde.js */
export function trasformaTetto(c, fp, k = 1) {
  const T = c?.tetto; if (!T || !Array.isArray(T.falde)) return;
  T.falde = T.falde.map(f0 => {
    if (!f0 || typeof f0 !== "object") return f0;
    const f = { ...f0 };
    if (okP(f.a) && okP(f.b)) {
      f.a = G.pulito(fp(f.a)); f.b = G.pulito(fp(f.b));
      const ang = parseFloat(String(f.lato || "").split(":")[0]);
      if (Number.isFinite(ang) && G.dist(f.a, f.b) > .01) {
        const n = [Math.sin(ang * Math.PI / 180), -Math.cos(ang * Math.PI / 180)], u = G.norm(G.sub(f.b, f.a));
        f.lato = `${Math.round(ang)}:${Math.round(G.dot(f.a, n) * 100)}:${Math.round((G.dot(f.a, u) + G.dot(f.b, u)) * 50)}`;
      }
    }
    if (k !== 1 && f.punto && num(f.punto.d)) f.punto = { ...f.punto, d: Math.round(+f.punto.d * k * 100) / 100 };
    return f;
  });
}

/** ridimensiona i dati d (sul posto): k intorno a C, sui piani F (null = tutti) */
export function ridimensiona(d, k, { F = null, misure: mis = false, C = null } = {}) {
  const c0 = { ...cfg(), ...(d.cfg || {}) }, Cx = C || centroCasa(d), fp = q => [Cx[0] + (q[0] - Cx[0]) * k, Cx[1] + (q[1] - Cx[1]) * k];
  for (const [f, P] of Object.entries(d.piani || {})) if (!F || F.includes(f)) trasformaPiano(P, fp, k, { misure: mis, c: c0 });
  if (!F || F.includes(pianoTettoDi(d))) trasformaTetto(d.cfg, fp, k);
  return d;
}
/** sposta tutto il piano f (dati d, sul posto) di v metri */
export function traslaPiano(d, f, v) {
  const P = d.piani?.[f]; if (!P) return d;
  const fp = q => [q[0] + v[0], q[1] + v[1]];
  trasformaPiano(P, fp, 1);
  if (pianoTettoDi(d) === f) trasformaTetto(d.cfg, fp, 1);
  return d;
}
/* il piano più alto con stanze al chiuso (come pianoTetto() di falde.js, ma sui dati d) */
export function pianoTettoDi(d) {
  const L = elencoPiani().filter(f => (d.piani?.[f]?.stanze || []).some(s => Array.isArray(s.pts) && s.pts.length >= 3 && !G.fuoriDi(s)));
  return L.at(-1) ?? null;
}

/* ---------- ✋ una stanza con quello che c'è dentro ---------- */
/**
 * Quello che sta nella stanza id del piano P: mobili, luci, dispositivi, scale e lucernari col centro dentro (nella stanza o in una zona
 * all'aperto disegnata dentro di lei), muri a mano con tutti e due i capi dentro o sul bordo, porte e finestre sui suoi lati, le zone dentro.
 * { stanze: [id], mobili, scale, lucernari, muri, aperture: [id], luci, disp: [entity_id] }
 */
export function contenuto(P, id) {
  const st = (P.stanze || []).find(s => s.id === id); if (!st || !Array.isArray(st.pts) || st.pts.length < 3) return null;
  const pc = G.puntiCurvi(st), A = G.area(pc);
  /* le zone all'aperto dentro (aiuole in un giardino): tutte dentro e più piccole */
  const zone = (P.stanze || []).filter(o => o.id !== id && G.fuoriDi(o) && Array.isArray(o.pts) && o.pts.length >= 3 && G.area(G.puntiCurvi(o)) < A - 1e-6 && G.puntiCurvi(o).every(q => G.dentro(q, pc) || G.spazioIntorno(q, pc) < .02));
  const mie = new Set([id, ...zone.map(z => z.id)]);
  /* il punto è «della stanza» se la stanza più piccola che lo contiene è lei o una sua zona */
  const di = q => { if (!okP(q)) return false; const L = (P.stanze || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.dentro(q, G.puntiCurvi(s))).sort((a, b) => G.area(G.puntiCurvi(a)) - G.area(G.puntiCurvi(b)));
    return !!L[0] && mie.has(L[0].id); };
  const sulBordo = q => okP(q) && (G.dentro(q, pc) || G.spazioIntorno(q, pc) < .03);
  const lati = [st, ...zone].flatMap(s => G.lati(s.pts));
  return {
    stanze: [...mie],
    mobili: (P.mobili || []).filter(m => m && num(m.x) && di([+m.x, +m.y])).map(m => m.id),
    scale: (P.scale || []).filter(s => s && num(s.x) && di([+s.x, +s.y])).map(s => s.id),
    lucernari: (P.lucernari || []).filter(l => l && num(l.x) && di([+l.x, +l.y])).map(l => l.id),
    muri: (P.muri || []).filter(w => sulBordo(w.a) && sulBordo(w.b)).map(w => w.id),
    aperture: (P.aperture || []).filter(ap => num(ap.x) && lati.some(([a, b]) => G.suSegmento([+ap.x, +ap.y], a, b).d < .05)).map(ap => ap.id),
    luci: Object.entries(P.luci || {}).filter(([, o]) => okP(o?.p) && di(o.p)).map(([k]) => k),
    disp: Object.entries(P.disp || {}).filter(([, o]) => okP(o?.p) && di(o.p)).map(([k]) => k),
  };
}
/** sposta di v quello che c'è in sel (da contenuto()); la stanza stessa no (la sposta chi chiama, con i suoi agganci), le zone dentro sì */
export function trasla(P, sel, v, senza = null) {
  if (!sel) return;
  const pt = q => okP(q) ? G.pulito([+q[0] + v[0], +q[1] + v[1]]) : q, xy = o => { if (o && num(o.x)) { o.x = r3(+o.x + v[0]); o.y = r3(+o.y + v[1]); } };
  const S = k => new Set(sel[k] || []);
  const st = S("stanze"), mo = S("mobili"), sc = S("scale"), lu = S("lucernari"), mu = S("muri"), ap = S("aperture");
  for (const s of P.stanze || []) if (st.has(s.id)) { if (s.id !== senza) s.pts = s.pts.map(pt); if (s.ico && okP(s.ico.p)) s.ico = { ...s.ico, p: pt(s.ico.p) }; }
  for (const m of P.mobili || []) if (mo.has(m.id)) xy(m);
  for (const s of P.scale || []) if (sc.has(s.id)) xy(s);
  for (const l of P.lucernari || []) if (lu.has(l.id)) xy(l);
  for (const w of P.muri || []) if (mu.has(w.id)) { w.a = pt(w.a); w.b = pt(w.b); }
  for (const a of P.aperture || []) if (ap.has(a.id)) xy(a);
  for (const K of ["luci", "disp"]) for (const id of sel[K] || []) if (P[K]?.[id] && okP(P[K][id].p)) P[K][id] = { ...P[K][id], p: pt(P[K][id].p) };
}

/* ================= le schede (⚙️ della Casa 3D, solo amministratori) ================= */
/* RZ: l'anteprima aperta. tipo "scala" | "sposta"; snap = i dati di prima (istantanea) */
let RZ = null;
const pianiCon = d => Object.entries(d?.piani || {}).filter(([, P]) => (P.stanze || []).length || (P.muri || []).length || P.img).map(([f]) => f);

/** il k della scheda (null se non va bene) */
function kDi() {
  if (RZ.modo === "vera") {
    const P = JSON.parse(RZ.snap).piani?.[RZ.f] || {}, s = (P.stanze || []).find(x => x.id === RZ.st); if (!s) return null;
    const B = G.riquadro(s.pts), ora = RZ.asse === "y" ? B.y1 - B.y0 : B.x1 - B.x0, v = parseFloat(String(RZ.vero).replace(",", "."));
    if (!(ora > .05) || !(v >= .1 && v <= 300)) return null;
    const k = v / ora; return k >= .5 && k <= 2 ? k : null;
  }
  const p = +RZ.perc; return p >= 50 && p <= 200 ? p / 100 : null;
}
/* i dati provvisori dell'anteprima, sempre a partire da quelli di prima */
function anteprima() {
  if (!RZ) return;
  const base = JSON.parse(RZ.snap);
  if (RZ.tipo === "scala") { const k = kDi(); RZ.k = k; if (k) ridimensiona(base, k, { F: RZ.tutti ? null : [RZ.f], misure: RZ.mis, C: RZ.C }); }
  else traslaPiano(base, RZ.f, [RZ.dx / 100, RZ.dy / 100]);
  provvisorio(d => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, base); });
  render();
}
function apri(x) {
  if (!isAdmin()) return;
  if (RZ) rimetti(RZ.snap);
  RZ = { snap: istantanea(), ...x };
  openSheet(scheda); RZ.fn = UI.sheet;
}
/* chiusa la scheda in un altro modo (×, fuori, un'altra scheda): l'anteprima sparisce */
HOOKS.push(() => { if (RZ && UI.sheet !== RZ.fn) { const s = RZ.snap; RZ = null; rimetti(s); } });

export function apriRidimensiona(f) {
  const d = D.dati, st = (d?.piani?.[f]?.stanze || []).filter(s => s.pts?.length >= 3), F = pianiCon(d);
  if (!F.length) return toast(t("Disegna prima qualche stanza.", "Draw some rooms first."), true);
  apri({ tipo: "scala", f, perc: 100, modo: "perc", tutti: true, mis: false, st: st[0]?.id || null, asse: "x", vero: "", C: centroCasa(d) });
}
export function apriSposta(f) {
  if (!(D.dati?.piani?.[f])) return toast(t("Questo piano è vuoto.", "This floor is empty."), true);
  apri({ tipo: "sposta", f, dx: 0, dy: 0, passo: 10 });
}

function scheda() {
  if (!RZ) return "";
  const x = RZ.tipo === "scala" ? schedaScala() : schedaSposta();
  return `<div class="sh-head"><div><h3>${RZ.tipo === "scala" ? "📐 " + t("Ridimensiona la casa", "Resize the home") : "✋ " + t("Sposta tutto il piano", "Move the whole floor") + " · " + esc(nomePiano(RZ.f))}</h3>
    <div class="small muted">${RZ.tipo === "scala" ? t("Senza ridisegnarla: tutto più grande o più piccolo, insieme.", "Without redrawing it: everything bigger or smaller, together.") : t("Tutto quello che c'è nel piano, planimetria compresa.", "Everything on the floor, floor plan included.")}</div></div>
    <button class="x" data-act="c3rzNo" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="c3rz">${x}</div>`;
}
const seg = (act, L, v) => `<div class="seg c3seg2">${L.map(([k, n]) => `<button class="${String(v) === String(k) ? "act" : ""}" data-act="${act}" data-v="${k}">${n}</button>`).join("")}</div>`;
function schedaScala() {
  const base = JSON.parse(RZ.snap), F = pianiCon(base), P0 = base.piani?.[RZ.f] || {}, st = (P0.stanze || []).filter(s => s.pts?.length >= 3), k = RZ.k;
  const sts = st.find(s => s.id === RZ.st) || st[0], B = sts ? G.riquadro(sts.pts) : null, ora = B ? (RZ.asse === "y" ? B.y1 - B.y0 : B.x1 - B.x0) : 0;
  /* l'avviso: stanze piccolissime dopo la riduzione */
  const ora2 = D.dati?.piani || {}, piccole = k && k < 1 ? Object.values(ora2).flatMap(P => (P.stanze || []).filter(s => s.pts?.length >= 3 && G.area(s.pts) < .5 && !(base.piani && Object.values(base.piani).some(Q => (Q.stanze || []).some(o => o.id === s.id && G.area(o.pts) < .5))))) : [];
  return `<div class="c3lbl">${t("Di quanto", "By how much")}</div>
    ${seg("c3rzModo", [["perc", t("Percentuale", "Percentage")], ["vera", t("Una misura vera", "A real measure")]], RZ.modo)}
    ${RZ.modo === "perc" ? `<div class="c3nr"><span>${t("Grandezza", "Size")}</span><button data-act="c3rzPerc" data-d="-1" aria-label="−1%">−</button><input inputmode="numeric" data-chg="c3rzPercV" value="${esc(String(RZ.perc))}" aria-label="${t("Percentuale", "Percentage")}"><small>%</small><button data-act="c3rzPerc" data-d="1" aria-label="+1%">＋</button></div>
      <div class="c3chips">${[80, 90, 95, 105, 110, 125].map(v => `<button class="${+RZ.perc === v ? "pro" : ""}" data-act="c3rzPercSet" data-v="${v}">${v}%</button>`).join("")}</div>
      <p class="small muted">${t("Da 50 a 200%. 100% = come adesso.", "From 50 to 200%. 100% = as it is now.")}</p>`
    : st.length ? `<p class="small muted" style="margin-top:2px">${t("Per chi ha sbagliato la scala: scegli una stanza e scrivi quanto è larga (o lunga) davvero. La percentuale la calcolo io.", "If the scale was wrong: pick a room and type how wide (or long) it really is. I work out the percentage.")}</p>
      <label class="fld1"><span>${t("Stanza", "Room")}</span><select data-chg="c3rzSt">${st.map(s => `<option value="${esc(s.id)}" ${s.id === sts?.id ? "selected" : ""}>${esc(s.nome || t("Stanza", "Room"))}</option>`).join("")}</select></label>
      ${seg("c3rzAsse", [["x", "↔ " + t("Larghezza", "Width")], ["y", "↕ " + t("Profondità", "Depth")]], RZ.asse)}
      <div class="c3nr c3nr3"><span>${t("Nel disegno", "In the drawing")} <b>${fnum(ora, 2)} m</b> · ${t("davvero", "really")}</span><input inputmode="decimal" data-chg="c3rzVero" value="${esc(String(RZ.vero))}" placeholder="${fnum(ora, 2)}" aria-label="${t("Misura vera in metri", "Real measure in metres")}"><small>m</small></div>
      <p class="small muted">${t("Misura da un muro all'altro, al centro dei muri come nel disegno.", "Measure wall to wall, to the middle of the walls as in the drawing.")}</p>`
    : `<p class="small muted">${t("In questo piano non ci sono stanze: usa la percentuale.", "There are no rooms on this floor: use the percentage.")}</p>`}
    ${F.length > 1 ? `<div class="c3lbl">${t("Cosa", "What")}</div>${seg("c3rzTutti", [["1", t("Tutti i piani", "All floors")], ["0", t("Solo questo piano", "Only this floor") + " · " + esc(nomePiano(RZ.f))]], RZ.tutti ? 1 : 0)}
      <p class="small muted">${RZ.tutti ? t("I piani restano allineati tra loro (la scala arriva sempre nel suo buco).", "The floors stay aligned with each other (the stairs still reach their opening).") : t("Gli altri piani restano come sono: potrebbero non combaciare più.", "The other floors stay as they are: they may no longer line up.")}</p>` : ""}
    <div class="li c3sw1"><div class="tx"><b>${t("Cambia anche le misure", "Change their sizes too")}</b><span style="white-space:normal">${t("Di mobili, porte, finestre e scale. Di solito no: hanno già le misure vere, si spostano soltanto (quelli contro il muro restano appoggiati). Altezze e spessori dei muri non cambiano mai.", "Of furniture, doors, windows and stairs. Usually not: they already have real sizes, they just move (those against a wall stay against it). Heights and wall thickness never change.")}</span></div>
      <button class="sw ${RZ.mis ? "on" : ""}" data-act="c3rzMis" role="switch" aria-checked="${!!RZ.mis}" aria-label="${t("Cambia anche le misure", "Change their sizes too")}"><i></i></button></div>
    ${disegnino()}
    ${k ? `<div class="c3num"><b>${pcK(k)}%</b><span>${t("della grandezza di adesso", "of the current size")}</span>${sts ? `<b>${fnum(ora * k, 2)} m</b><span>${esc(sts.nome || t("Stanza", "Room"))} ${RZ.asse === "y" ? "↕" : "↔"}</span>` : ""}</div>`
      : `<p class="small c3warn">⚠️ ${t("Scegli una grandezza tra 50 e 200%.", "Choose a size between 50 and 200%.")}</p>`}
    ${piccole.length ? `<p class="small c3warn">⚠️ ${t(`Così ${piccole.length === 1 ? "una stanza diventa più piccola" : piccole.length + " stanze diventano più piccole"} di 0,5 m²: ${esc(piccole.map(s => s.nome || "?").join(", "))}.`, `This makes ${piccole.length === 1 ? "a room" : piccole.length + " rooms"} smaller than 0.5 m²: ${esc(piccole.map(s => s.nome || "?").join(", "))}.`)}</p>` : ""}
    <div class="row c3rw"><button class="btn sm pri" data-act="c3rzOk" ${k && k !== 1 ? "" : "disabled"}>✓ ${t("Applica", "Apply")}</button><button class="btn sm" data-act="c3rzNo">✖ ${t("Annulla", "Cancel")}</button></div>
    <p class="small muted">${t("Prima di applicare faccio una copia di sicurezza; dopo, ↶ Annulla rimette tutto com'era.", "Before applying I make a safety copy; afterwards, ↶ Undo puts everything back.")}</p>`;
}
function schedaSposta() {
  const sp = RZ.passo, cm = v => fnum(v, 0) + " cm";
  const su = pianoSopra(RZ.f), giu = pianoSotto(RZ.f);
  return `<p class="small muted" style="margin-top:2px">${t("Stanze, muri, porte e finestre, mobili, luci, dispositivi, scale e la planimetria, tutti insieme. Nel disegnino tratteggiato", "Rooms, walls, doors and windows, furniture, lights, devices, stairs and the floor plan, all together. Dashed in the small drawing")} ${[giu, su].filter(Boolean).map(f => "«" + esc(nomePiano(f)) + "»").join(t(" e ", " and ")) || t("gli altri piani", "the other floors")}: ${t("allinealo a loro.", "line it up with them.")}</p>
    <div class="c3frecce" role="group" aria-label="${t("Sposta", "Move")}">
      <button class="btn sm" data-act="c3rzFreccia" data-x="0" data-y="-1" aria-label="${t("Su", "Up")}">↑</button>
      <button class="btn sm" data-act="c3rzFreccia" data-x="-1" data-y="0" aria-label="${t("Sinistra", "Left")}">←</button>
      <button class="btn sm" data-act="c3rzFreccia" data-x="1" data-y="0" aria-label="${t("Destra", "Right")}">→</button>
      <button class="btn sm" data-act="c3rzFreccia" data-x="0" data-y="1" aria-label="${t("Giù", "Down")}">↓</button></div>
    <div class="c3lbl">${t("Passo delle frecce", "Arrow step")}</div>${seg("c3rzPasso", [[1, "1 cm"], [5, "5 cm"], [10, "10 cm"], [50, "50 cm"]], sp)}
    <div class="c3nr c3nr3"><span>→ ${t("In orizzontale", "Horizontal")}</span><input inputmode="decimal" data-chg="c3rzDx" value="${fnum(RZ.dx, 0)}" aria-label="${t("Centimetri in orizzontale", "Horizontal centimetres")}"><small>cm</small></div>
    <div class="c3nr c3nr3"><span>↓ ${t("In verticale", "Vertical")}</span><input inputmode="decimal" data-chg="c3rzDy" value="${fnum(RZ.dy, 0)}" aria-label="${t("Centimetri in verticale", "Vertical centimetres")}"><small>cm</small></div>
    <p class="small muted">${t("Positivo = verso destra e verso il basso della pianta.", "Positive = towards the right and the bottom of the plan.")}</p>
    ${disegnino()}
    <div class="c3num"><b>${cm(RZ.dx)}</b><span>→</span><b>${cm(RZ.dy)}</b><span>↓</span></div>
    <div class="row c3rw"><button class="btn sm pri" data-act="c3rzOk" ${RZ.dx || RZ.dy ? "" : "disabled"}>✓ ${t("Applica", "Apply")}</button><button class="btn sm" data-act="c3rzNo">✖ ${t("Annulla", "Cancel")}</button></div>
    <p class="small muted">${t("Prima di applicare faccio una copia di sicurezza; dopo, ↶ Annulla rimette tutto com'era. Il buco della scala nel piano di sopra segue la scala da solo.", "Before applying I make a safety copy; afterwards, ↶ Undo puts everything back. The stair opening on the floor above follows the stairs by itself.")}</p>`;
}
/* il disegnino dell'anteprima: com'era (tratteggiato) e come diventa; per «Sposta» anche i piani di sopra e di sotto */
function disegnino() {
  const base = JSON.parse(RZ.snap), ora = D.dati, F = RZ.tipo === "scala" ? (RZ.tutti ? Object.keys(ora.piani || {}) : [RZ.f]) : [RZ.f];
  const stanze = (d, f) => (d.piani?.[f]?.stanze || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 3);
  const altri = RZ.tipo === "sposta" ? [pianoSotto(RZ.f), pianoSopra(RZ.f)].filter(Boolean) : [];
  const L = [...F.flatMap(f => [...stanze(base, f), ...stanze(ora, f)]), ...altri.flatMap(f => stanze(ora, f))].flatMap(s => s.pts);
  if (!L.length) return "";
  const B = G.riquadro(L), m = .6, w = B.x1 - B.x0 + 2 * m, h = B.y1 - B.y0 + 2 * m, vb = `${(B.x0 - m).toFixed(2)} ${(B.y0 - m).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`;
  const sw = Math.max(w, h) / 260, d = s => "M" + s.pts.map(q => q[0].toFixed(3) + " " + q[1].toFixed(3)).join("L") + "Z";
  const out = [];
  for (const f of altri) out.push(...stanze(ora, f).map(s => `<path class="altro" d="${d(s)}" style="stroke-width:${sw * 1.2}px;stroke-dasharray:${sw * 5} ${sw * 3}"/>`));
  for (const f of F) out.push(...stanze(base, f).map(s => `<path class="prima" d="${d(s)}" style="stroke-width:${sw}px;stroke-dasharray:${sw * 3} ${sw * 3}"/>`));
  for (const f of F) out.push(...stanze(ora, f).map(s => `<path class="dopo" d="${d(s)}" style="stroke-width:${sw * 1.4}px"/>`));
  /* le scale (si vede se arrivano ancora nel buco del piano di sopra) */
  for (const f of F) for (const sc of scaleDi(ora.piani?.[f] || {})) { try { const fo = forma(sc, salita(f)); out.push(`<path class="scala" d="M${fo.pts.map(q => q[0].toFixed(3) + " " + q[1].toFixed(3)).join("L")}Z" style="stroke-width:${sw}px"/>`); } catch {} }
  return `<svg class="c3rzsvg" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${t("Anteprima", "Preview")}">${out.join("")}</svg>
    <div class="c3rzleg small muted"><span><i class="prima"></i>${t("adesso", "now")}</span><span><i class="dopo"></i>${t("dopo", "after")}</span>${altri.length ? `<span><i class="altro"></i>${esc(altri.map(nomePiano).join(", "))}</span>` : ""}</div>`;
}

const cambia = fn => { if (!RZ) return; fn(RZ); anteprima(); };
Object.assign(ACT, {
  c3rzModo: el => cambia(r => { r.modo = el.dataset.v; }),
  c3rzPerc: el => cambia(r => { r.modo = "perc"; r.perc = cl(Math.round((+r.perc || 100) + +el.dataset.d), 50, 200); }),
  c3rzPercSet: el => cambia(r => { r.perc = +el.dataset.v; }),
  c3rzAsse: el => cambia(r => { r.asse = el.dataset.v === "y" ? "y" : "x"; }),
  c3rzTutti: el => cambia(r => { r.tutti = el.dataset.v === "1"; r.C = centroCasa(JSON.parse(r.snap), r.tutti ? null : [r.f]); }),
  c3rzMis: () => cambia(r => { r.mis = !r.mis; }),
  c3rzPasso: el => { if (RZ) { RZ.passo = +el.dataset.v; render(); } },
  c3rzFreccia: el => cambia(r => { r.dx = Math.round(r.dx + +el.dataset.x * r.passo); r.dy = Math.round(r.dy + +el.dataset.y * r.passo); }),
  c3rzNo: () => { if (RZ) { const s = RZ.snap; RZ = null; rimetti(s); } closeSheet(); },
  c3rzOk: async () => {
    if (!RZ) return;
    if (RZ.tipo === "scala" && !(RZ.k && RZ.k !== 1)) return;
    if (RZ.tipo === "sposta" && !RZ.dx && !RZ.dy) return;
    const x = RZ; RZ = null;   // da qui la scheda può chiudersi senza rimettere niente
    await copiaPrima("casa3d");
    /* l'anteprima è già nei dati: diventa un passo solo di ↶ Annulla */
    passo(x.snap);
    closeSheet();
    ricentra();
    toast(x.tipo === "scala" ? "📐 " + t(`Casa ridimensionata al ${pcK(x.k)}%`, `Home resized to ${pcK(x.k)}%`) : "✋ " + t("Piano spostato", "Floor moved"), false, [t("Annulla", "Undo"), () => ACT.c3annulla?.()]);
  },
});
Object.assign(CHG, {
  c3rzPercV: el => cambia(r => { const v = parseFloat(String(el.value).replace(",", ".")); r.modo = "perc"; r.perc = Number.isFinite(v) ? Math.round(v * 10) / 10 : r.perc; }),
  c3rzSt: el => cambia(r => { r.st = el.value; }),
  c3rzVero: el => cambia(r => { r.vero = String(el.value).trim(); }),
  c3rzDx: el => cambia(r => { const v = parseFloat(String(el.value).replace(",", ".")); if (Number.isFinite(v)) r.dx = cl(Math.round(v), -5000, 5000); }),
  c3rzDy: el => cambia(r => { const v = parseFloat(String(el.value).replace(",", ".")); if (Number.isFinite(v)) r.dy = cl(Math.round(v), -5000, 5000); }),
});
/** dopo il cambio: le viste salvate (2D e 3D) guarderebbero nel posto sbagliato; si riparte dalla casa intera */
function ricentra() {
  const F = [...Object.keys(D.dati?.piani || {}), "*", "#", "_"];
  for (const f of F) { sDel("c3vista_" + f); for (const m of ["tagliata", "intera", "pavimenti", "casa"]) sDel("c3cam_" + f + "_" + m); }
  VISTA.gen++;
  render(true);
}
