/* 'Nduja Dashboard — 🧪 Casa 3D: la superficie delle falde del tetto, solo conti (niente three.js).
   La usano il tetto della vista «🏠 Completa» (tetto.js) e il soffitto inclinato del sottotetto (0.8.20.3): così il soffitto
   dentro e le tegole fuori sono la stessa superficie.
   Come si costruisce: una griglia con le linee sui bordi delle stanze (così una casa «dritta» non ha scalini) e passi di al più 25 cm;
   le celle coperte formano la superficie; l'altezza di ogni nodo viene dalla distanza dal bordo (padiglione: falde su tutti i lati,
   anche 5 o più se la casa non è un rettangolo) o dal bordo davanti e dietro (due falde): è la forma vera di un tetto a falde.
   Sottotetto: piani[f].mansarda = { min } (altezza dei muretti dove il tetto appoggia, in metri). Il soffitto parte da min sui muri
   esterni e sale con la pendenza del tetto fino al colmo; se il piano ha un'altezza scritta (piani[f].alt) il soffitto non va oltre
   (un controsoffitto). */
import * as G from "./geometria.js";
import { D, piano, cfg, tettoDi } from "./dati.js";
import { sopra as sopraDi, quota, altezza } from "./piani.js";

export const SPORTO = .4, PASSO = .25, ABITABILE = 1.5, MIN0 = 1.2;

/** le linee della griglia lungo un asse: i bordi delle stanze (e della gronda), più linee in mezzo ogni al più 25 cm */
function linee(V, a, b) {
  const L = [...new Set([a, b, ...V.filter(v => v > a && v < b)].map(v => Math.round(v * 1000) / 1000))].sort((x, y) => x - y), out = [];
  for (let i = 0; i + 1 < L.length; i++) { const n = Math.max(1, Math.ceil((L[i + 1] - L[i]) / PASSO - 1e-9)); for (let k = 0; k < n; k++) out.push(L[i] + (L[i + 1] - L[i]) * k / n); }
  out.push(L[L.length - 1]); return out;
}
const dentroUna = (p, R) => R.some(s => G.dentro(p, s.pts));
/* la distanza «a quadretti» (la più grande tra quella in x e quella in y) da un bordo della griglia (sempre dritto): con questa le falde
   di una casa a L o a U si incontrano negli angoli rientranti lungo un compluvio dritto a 45°, come nei tetti veri (con la distanza
   normale verrebbe un angolo arrotondato) */
const dInf = (p, a, b) => Math.max(Math.max(0, Math.min(a[0], b[0]) - p[0], p[0] - Math.max(a[0], b[0])), Math.max(0, Math.min(a[1], b[1]) - p[1], p[1] - Math.max(a[1], b[1])));
/** le stanze al chiuso che si possono coprire (non terrazzi né giardini, non storte) */
export const alChiuso = P => P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && !G.fuoriDi(s) && G.area(s.pts) > .05 && !G.siIncrocia(s.pts));

/**
 * La griglia delle falde sopra le stanze R (non dove ci sono le stanze S del piano di sopra), con la gronda a quota base.
 * maxSu = quanto può salire contro un piano più alto. Restituisce null se non c'è niente da coprire, altrimenti
 * { xs, ys, nx, ny, T (celle coperte), H (quota dei nodi), bordi: [[a, b, contro, "h"|"v"]], top, piano, base }.
 */
export function griglia(R, S, base, tetto, maxSu = 6, tolS = 0) {
  if (!R.length) return null;
  const piano = tetto.tipo === "piano", sp = piano ? .12 : SPORTO, k = tetto.pend / 100;
  const B = G.riquadro(R.flatMap(s => s.pts)), xs0 = [...R, ...S].flatMap(s => s.pts.map(p => p[0])), ys0 = [...R, ...S].flatMap(s => s.pts.map(p => p[1]));
  const gableX = B.x1 - B.x0 >= B.y1 - B.y0;   // due falde: il colmo lungo il lato lungo
  const xs = linee([...xs0, ...xs0.map(v => v - sp), ...xs0.map(v => v + sp)], B.x0 - sp, B.x1 + sp), ys = linee([...ys0, ...ys0.map(v => v - sp), ...ys0.map(v => v + sp)], B.y0 - sp, B.y1 + sp);
  const nx = xs.length - 1, ny = ys.length - 1, id = (i, j) => j * nx + i;
  const coperta = new Uint8Array(nx * ny), sopra = new Uint8Array(nx * ny), T = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    /* coperta dai piani di sopra: dentro una loro stanza o a meno di tolS dal bordo (i disegni dei piani non combaciano mai al centimetro:
       senza tolleranza verrebbero strisce di tetto e grondaie tra un piano e l'altro) */
    sopra[id(i, j)] = S.length && (dentroUna(c, S) || (tolS > 0 && S.some(s => G.lati(s.pts).some(([a, b]) => G.suSegmento(c, a, b).d < tolS)))) ? 1 : 0;
    coperta[id(i, j)] = !sopra[id(i, j)] && dentroUna(c, R) ? 1 : 0;
  }
  /* la gronda: le celle libere vicine (entro lo sporto) a una cella coperta; con le due falde solo davanti e dietro (i timpani sono a filo) */
  const cx = i => (xs[i] + xs[i + 1]) / 2, cy = j => (ys[j] + ys[j + 1]) / 2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = id(i, j); if (coperta[q]) { T[q] = 1; continue; } if (sopra[q]) continue;
    let vicino = false;
    for (let jj = 0; jj < ny && !vicino; jj++) { if (Math.abs(cy(jj) - cy(j)) > sp + 1e-6) continue;
      for (let ii = 0; ii < nx; ii++) { if (Math.abs(cx(ii) - cx(i)) > sp + 1e-6 || !coperta[id(ii, jj)]) continue;
        if (tetto.tipo === "due_falde" && (gableX ? Math.abs(cx(ii) - cx(i)) > 1e-6 : Math.abs(cy(jj) - cy(j)) > 1e-6)) continue;
        vicino = true; break; } }
    if (vicino) T[q] = 1;
  }
  if (!T.some(v => v)) return null;
  /* i bordi della superficie: [a, b, contro] (contro = lungo un muro del piano di sopra: lì il tetto sale, niente gronda) */
  const bordi = [], dentroT = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && T[id(i, j)], suSopra = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && sopra[id(i, j)];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!T[id(i, j)]) continue;
    if (!dentroT(i, j - 1)) bordi.push([[xs[i], ys[j]], [xs[i + 1], ys[j]], suSopra(i, j - 1), "h"]);
    if (!dentroT(i, j + 1)) bordi.push([[xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]], suSopra(i, j + 1), "h"]);
    if (!dentroT(i - 1, j)) bordi.push([[xs[i], ys[j + 1]], [xs[i], ys[j]], suSopra(i - 1, j), "v"]);
    if (!dentroT(i + 1, j)) bordi.push([[xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], suSopra(i + 1, j), "v"]);
  }
  const liberi = bordi.filter(b => !b[2]), perp = liberi.filter(b => b[3] === (gableX ? "h" : "v"));
  /* l'altezza di ogni nodo */
  const H = new Float32Array((nx + 1) * (ny + 1)), hid = (i, j) => j * (nx + 1) + i;
  let top = base;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const p = [xs[i], ys[j]];
    let d = Infinity;
    if (!piano && tetto.tipo === "due_falde") for (const [a, b] of perp) { const lo = Math.min(a[gableX ? 0 : 1], b[gableX ? 0 : 1]), hi = Math.max(a[gableX ? 0 : 1], b[gableX ? 0 : 1]), v = p[gableX ? 0 : 1];
      if (v < lo - 1e-6 || v > hi + 1e-6) continue; d = Math.min(d, Math.abs(p[gableX ? 1 : 0] - a[gableX ? 1 : 0])); }
    if (!piano && d === Infinity) for (const [a, b] of liberi) d = Math.min(d, dInf(p, a, b));
    const h = piano ? base + .04 : Math.min(base + maxSu, base + k * ((d === Infinity ? 0 : d) - sp));
    H[hid(i, j)] = h; top = Math.max(top, h);
  }
  return { xs, ys, nx, ny, T, H, id, hid, bordi, top, piano, base };
}

/** la cella della griglia che contiene v (ricerca binaria), -1 se fuori */
function cella(L, v) {
  if (v < L[0] - 1e-9 || v > L[L.length - 1] + 1e-9) return -1;
  let a = 0, b = L.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (L[m] <= v) a = m; else b = m; }
  return a;
}
/** la quota della superficie nel punto p, sugli stessi triangoli che disegna tetto.js (null fuori dalle celle coperte) */
export function quotaIn(g, p) {
  const i = cella(g.xs, p[0]), j = cella(g.ys, p[1]); if (i < 0 || j < 0 || !g.T[g.id(i, j)]) return null;
  const fx = (p[0] - g.xs[i]) / (g.xs[i + 1] - g.xs[i]), fy = (p[1] - g.ys[j]) / (g.ys[j + 1] - g.ys[j]);
  const a = g.H[g.hid(i, j)], b = g.H[g.hid(i + 1, j)], c = g.H[g.hid(i + 1, j + 1)], d = g.H[g.hid(i, j + 1)];
  return fx >= fy ? a + fx * (b - a) + fy * (c - b) : a + fy * (d - a) + fx * (c - d);
}

/* ================= il soffitto inclinato del sottotetto ================= */
/** le stanze di tutti i piani sopra f (quello subito sopra, e quelli ancora più su): dove c'è un piano sopra non c'è tetto */
export function stanzeSopra(f) {
  const out = []; let su = sopraDi(f);
  while (su) { out.push(...piano(su).stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.area(s.pts) > .05)); su = sopraDi(su); }
  return out;
}
/** quanto può non combaciare il disegno di un piano con quello di sotto (metri) */
export const TOL_SOPRA = .2;
/** è un sottotetto? */
export const mansarda = f => { const m = D.dati?.piani?.[f]?.mansarda; return !!m && typeof m === "object"; };
/** l'altezza dei muretti del sottotetto f (metri) */
export const altMin = f => { const v = +D.dati?.piani?.[f]?.mansarda?.min; return v >= .3 && v <= 4 ? v : MIN0; };
const CACHE = new Map();
/**
 * Il soffitto del piano f, se è un sottotetto: { h(p) → altezza del soffitto da terra (m), hc(p) (per la «Completa»: 7 cm sotto le tegole),
 * min, colmo, max, g, tetto, sopra (nome del piano di sopra, se ha stanze) } | null. Con il tetto piano non c'è niente di inclinato: null.
 * Se sopra c'è un altro piano con le stanze, il soffitto è inclinato solo dove sopra non c'è niente: sotto le stanze di sopra resta dritto
 * all'altezza del piano (come il tetto della «Completa», che lì non c'è).
 */
export function soffitto(f) {
  if (!mansarda(f)) return null;
  const c = cfg(), tetto = tettoDi(c); if (tetto.tipo === "piano") return null;
  const P = piano(f), R = alChiuso(P), min = altMin(f), cap = +D.dati?.piani?.[f]?.alt || Infinity, su = sopraDi(f);
  const S = stanzeSopra(f);
  const pieno = altezza(f), maxSu = su ? Math.max(.3, quota(su) + altezza(su) - (quota(f) + min) - .15) : 99;
  const k = [JSON.stringify(R.map(s => s.pts)), JSON.stringify(S.map(s => s.pts)), tetto.tipo, tetto.pend, min, cap, pieno, maxSu].join("|");
  if (CACHE.get(f)?.k === k) return CACHE.get(f).v;
  const g = griglia(R, S, min, tetto, maxSu, TOL_SOPRA);
  const sottoS = p => S.some(s => G.dentro(p, s.pts));
  const h = (p, giu = 0) => { const z = quotaIn(g, p); return z == null ? (sottoS(p) ? pieno : min) : Math.max(min, Math.min(cap, z) - giu); };
  const v = g ? { g, min, tetto, colmo: g.top, max: Math.max(min, Math.min(cap, g.top), S.length ? pieno : 0), cap, h, hc: p => h(p, .07), falda: p => quotaIn(g, p) != null, sopra: S.length ? su : null } : null;
  CACHE.set(f, { k, v }); return v;
}

/** i m² di una stanza (pts) dove il soffitto è alto almeno «soglia» (a campioni di 10 cm) */
export function areaAlta(sof, pts, soglia = ABITABILE) {
  const B = G.riquadro(pts), s = .1; let n = 0;
  for (let y = B.y0 + s / 2; y < B.y1; y += s) for (let x = B.x0 + s / 2; x < B.x1; x += s) { const p = [x, y]; if (G.dentro(p, pts) && sof.h(p) >= soglia - 1e-6) n++; }
  return n * s * s;
}

/** la linea dove il soffitto è alto esattamente «soglia» (marching triangles sulla griglia): [[a, b]…] in metri */
export function curva(sof, soglia = ABITABILE) {
  const g = sof.g, out = [], q = (i, j) => [g.xs[i], g.ys[j], Math.min(sof.cap, g.H[g.hid(i, j)])];
  const lato = (A, B) => { const t = (soglia - A[2]) / (B[2] - A[2]); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; };
  const tri = (A, B, C) => {
    const P = [A, B, C], su = P.map(p => p[2] >= soglia), n = su.filter(Boolean).length; if (n === 0 || n === 3) return;
    const L = []; for (let i = 0; i < 3; i++) { const X = P[i], Y = P[(i + 1) % 3]; if (su[i] !== su[(i + 1) % 3]) L.push(lato(X, Y)); }
    if (L.length === 2) out.push(L);
  };
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    if (!g.T[g.id(i, j)]) continue;
    const a = q(i, j), b = q(i + 1, j), c = q(i + 1, j + 1), d = q(i, j + 1);
    tri(a, c, b); tri(a, d, c);
  }
  return out;
}

/** la superficie del sottotetto f: { tot, alta (m² con il soffitto ≥ 1,50 m), stanze: Map(id → { tot, alta }) } sulle superfici calpestabili, o null */
const AB = new Map();
export function abitabile(f) {
  const sof = soffitto(f); if (!sof) return null;
  const P = piano(f), k = [sof.g.top, sof.min, sof.cap, JSON.stringify(P.stanze.map(s => [s.id, s.pts, s.fuori])), JSON.stringify(cfg())].join("|");
  if (AB.get(f)?.k === k) return AB.get(f).v;
  const { spLato } = G.muri(P, cfg()), stanze = new Map(); let tot = 0, alta = 0;
  for (const s of alChiuso(P)) {
    const n = G.netta(s.pts, spLato.get(s.id)) || s.pts, a = G.area(n), h = Math.min(a, areaAlta(sof, n));
    stanze.set(s.id, { tot: a, alta: h }); tot += a; alta += h;
  }
  const v = { tot, alta, stanze }; AB.set(f, { k, v }); return v;
}
