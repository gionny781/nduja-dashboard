/* 'Nduja Dashboard — 🧪 Casa 3D: la superficie delle falde del tetto, solo conti (niente three.js).
   La usano il tetto della vista «🏠 Completa» (tetto.js) e il soffitto inclinato del sottotetto (0.8.20.3): così il soffitto
   dentro e le tegole fuori sono la stessa superficie.
   Come si costruisce: una griglia con le linee sui bordi delle stanze (così una casa «dritta» non ha scalini) e passi di al più 25 cm;
   le celle coperte formano la superficie; l'altezza di ogni nodo viene dalla distanza dal bordo (padiglione: falde su tutti i lati,
   anche 5 o più se la casa non è un rettangolo) o dal bordo davanti e dietro (due falde): è la forma vera di un tetto a falde.
   Sottotetto: piani[f].mansarda = { min } (altezza dei muretti dove il tetto appoggia, in metri). Il soffitto parte da min sui muri
   esterni e sale con la pendenza del tetto fino al colmo; se il piano ha un'altezza scritta (piani[f].alt) il soffitto non va oltre
   (un controsoffitto).
   0.8.21.1 — falde una per una: cfg.tetto.falde = [{ lato, a, b, gronda, pend | punto: { d, h }, no }] per ogni lato del perimetro del piano
   più alto (perimetro()), e cfg.tetto.colmo (altezza massima). L'altezza di ogni nodo è la più bassa tra le falde che lo coprono
   (gronda + pendenza × distanza dal lato); i lati senza falda (no) sono timpani: le falde vicine arrivano fino al bordo.
   Senza falde né colmo resta tutto come prima (griglia()). Ogni stanza del sottotetto può avere un soffitto piano (stanza.soff). */
import * as G from "./geometria.js";
import { D, piano, cfg, tettoDi } from "./dati.js";
import { sopra as sopraDi, quota, altezza, disegnati } from "./piani.js";
import { t } from "../core.js";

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
  const piano = tetto.tipo === "piano", sp = piano ? .12 : sporto(tetto), k = tetto.pend / 100;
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
  let i = cella(g.xs, p[0]), j = cella(g.ys, p[1]); if (i < 0 || j < 0) return null;
  /* un punto proprio sul bordo destro o in basso della superficie (il muro di un timpano): vale la cella prima */
  if (!g.T[g.id(i, j)]) { const ii = i > 0 && Math.abs(p[0] - g.xs[i]) < 1e-6 ? i - 1 : i, jj = j > 0 && Math.abs(p[1] - g.ys[j]) < 1e-6 ? j - 1 : j;
    const alt = [[ii, j], [i, jj], [ii, jj]].find(([x, y]) => (x !== i || y !== j) && g.T[g.id(x, y)]); if (!alt) return null; [i, j] = alt; }
  const fx = Math.max(0, Math.min(1, (p[0] - g.xs[i]) / (g.xs[i + 1] - g.xs[i]))), fy = Math.max(0, Math.min(1, (p[1] - g.ys[j]) / (g.ys[j + 1] - g.ys[j])));
  const a = g.H[g.hid(i, j)], b = g.H[g.hid(i + 1, j)], c = g.H[g.hid(i + 1, j + 1)], d = g.H[g.hid(i, j + 1)];
  if (g.dg?.[g.id(i, j)]) return fx + fy <= 1 ? a + fx * (b - a) + fy * (d - a) : c + (1 - fx) * (d - c) + (1 - fy) * (b - c);
  return fx >= fy ? a + fx * (b - a) + fy * (c - b) : a + fy * (d - a) + fx * (c - d);
}

/* ================= 0.8.21.1: le falde una per una ================= */
/** il piano più alto con stanze al chiuso: il tetto «su misura» sta sopra di lui */
export function pianoTetto() {
  const L = disegnati().filter(f => alChiuso(piano(f)).length); if (!L.length) return null;
  return L.reduce((a, b) => quota(b) > quota(a) + 1e-6 || (Math.abs(quota(b) - quota(a)) < 1e-6 && areaDi(b) > areaDi(a)) ? b : a);
}
const areaDi = f => alChiuso(piano(f)).reduce((s, x) => s + G.area(x.pts), 0);
const PROVA = .18;   // quanto fuori dal muro si guarda per capire se un lato è esterno (i disegni non combaciano al centimetro)
const PER = new Map();
/**
 * I lati esterni dell'insieme delle stanze R (uniti quando sono sulla stessa retta e si toccano):
 * [{ id, a, b, u (verso), n (normale verso fuori), L, ang (gradi della normale nella pianta: 0 = in alto), ca, cb (angolo convesso in a / in b) }]
 */
export function perimetro(R) {
  const k = JSON.stringify(R.map(s => s.pts)); if (PER.has(k)) return PER.get(k);
  const pezzi = [];
  for (const s of R) {
    const sg = G.areaSegno(s.pts) > 0 ? 1 : -1;
    for (const [a, b] of G.lati(s.pts)) {
      const L = G.dist(a, b); if (L < .05) continue;
      const u = G.mul(G.sub(b, a), 1 / L), n = G.mul(G.perp(u), -sg), passo = Math.min(.05, L / 4), N = Math.ceil(L / passo);
      let da = null;
      for (let i = 0; i <= N; i++) {
        const fuori = i < N && !R.some(o => G.dentro(G.add(G.add(a, G.mul(u, (i + .5) * L / N)), G.mul(n, PROVA)), o.pts));
        if (fuori && da == null) da = i * L / N;
        if (!fuori && da != null) { const fino = i * L / N; if (fino - da > .2) pezzi.push({ a: G.add(a, G.mul(u, da)), b: G.add(a, G.mul(u, fino)), u, n }); da = null; }
      }
    }
  }
  /* sulla stessa retta e che si toccano: un lato solo */
  const out = [];
  for (const p of pezzi) {
    const off = G.dot(p.a, p.n), s0 = G.dot(p.a, p.u), s1 = G.dot(p.b, p.u);
    const x = out.find(o => G.dot(o.n, p.n) > .9995 && Math.abs(o.off - off) < .03 && Math.min(o.s1, s1) - Math.max(o.s0, s0) > -.06);
    if (x) { x.s0 = Math.min(x.s0, s0); x.s1 = Math.max(x.s1, s1); } else out.push({ u: p.u, n: p.n, off, s0, s1 });
  }
  /* unire può far toccare due lati prima staccati: un secondo giro */
  for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i; j--) { const o = out[i], p = out[j];
    if (G.dot(o.n, p.n) > .9995 && Math.abs(o.off - p.off) < .03 && Math.min(o.s1, p.s1) - Math.max(o.s0, p.s0) > -.06) { o.s0 = Math.min(o.s0, p.s0); o.s1 = Math.max(o.s1, p.s1); out.splice(j, 1); } }
  const lati = out.map(o => { const piede = G.mul(o.n, o.off), a = G.pulito(G.add(piede, G.mul(o.u, o.s0))), b = G.pulito(G.add(piede, G.mul(o.u, o.s1)));
    const ang = ((Math.atan2(o.n[0], -o.n[1]) * 180 / Math.PI) + 360) % 360;
    return { a, b, u: o.u, n: o.n, L: G.dist(a, b), ang, id: `${Math.round(ang)}:${Math.round(o.off * 100)}:${Math.round((o.s0 + o.s1) * 50)}` }; });
  /* gli angoli: convesso se, andando oltre la fine del lato, si esce dalla casa */
  const dentroR = q => R.some(o => G.dentro(q, o.pts));
  for (const l of lati) { l.ca = !dentroR(G.add(G.sub(l.a, G.mul(l.u, .12)), G.mul(l.n, -.05))); l.cb = !dentroR(G.add(G.add(l.b, G.mul(l.u, .12)), G.mul(l.n, -.05))); }
  lati.sort((x, y) => x.ang - y.ang || G.dot(x.a, x.u) - G.dot(y.a, y.u));
  if (PER.size > 20) PER.clear(); PER.set(k, lati); return lati;
}
/** il lato del perimetro vicino a un tratto a-b (un lato di una stanza): null se il tratto non sta sul perimetro */
export function latoDi(lati, a, b) {
  const m = G.lerp(a, b, .5), u = G.norm(G.sub(b, a));
  return lati.find(l => Math.abs(G.cross(l.u, u)) < .02 && G.suSegmento(m, l.a, l.b).d < .03) || null;
}
const num = (v, a, b) => Number.isFinite(+v) && v !== null && v !== "" && +v >= a && +v <= b ? +v : null;
/** la sporgenza del tetto oltre i muri (0.8.24.2: si sceglie, per tutto il tetto o lato per lato; prima sempre 40 cm) */
export const sporto = (T, x) => num(x?.sporto, 0, 2.5) ?? num(T?.sporto, 0, 2.5) ?? SPORTO;
/** la falda salvata per il lato l: prima lo stesso id, poi lo stesso verso, la retta più vicina (entro 60 cm) e un pezzo in comune */
export function faldaDi(l, falde) {
  if (!Array.isArray(falde)) return null;
  const ug = falde.find(f => f.lato === l.id); if (ug) return ug;
  let best = null;
  for (const f of falde) {
    if (!Array.isArray(f.a) || !Array.isArray(f.b)) continue;
    const u = G.norm(G.sub(f.b, f.a)); if (G.dot(u, l.u) < .995) continue;
    const dOff = Math.abs(G.dot(G.sub(f.a, l.a), l.n)); if (dOff > .6) continue;
    const s0 = G.dot(G.sub(f.a, l.a), l.u), s1 = G.dot(G.sub(f.b, l.a), l.u), comune = Math.min(l.L, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
    if (comune <= .05) continue;
    const v = dOff - comune * .01; if (!best || v < best.v) best = { f, v };
  }
  return best?.f || null;
}
/** due falde: il colmo lungo il lato lungo della casa; i lati con la normale lungo il colmo sono i timpani */
const timpano = (l, B) => { const lungoX = B.x1 - B.x0 >= B.y1 - B.y0; return Math.abs(lungoX ? l.n[0] : l.n[1]) > .7; };
/**
 * Le regole del tetto «su misura» (falde una per una e/o colmo), o null se non ci sono (allora il tetto è quello di sempre).
 * { f (il piano più alto), man (è un sottotetto: le altezze partono dal suo pavimento, altrimenti dalla cima dei muri), lati: [{ ...lato,
 *   g (gronda, m), k (pendenza, m/m), no, punto }], colmo (m, o null), g0, k0, chiave }
 */
export function regole() {
  const c = cfg(), T = tettoDi(c); if (T.tipo === "piano" || (!T.falde && T.colmo == null)) return null;
  const f = pianoTetto(); if (!f) return null;
  return regoleDi(f, T);
}
/** le falde di ogni lato del piano f come le vedrebbe il tetto (anche senza falde su misura: quelle di partenza del tipo di tetto) */
export function regoleDi(f, T = tettoDi(cfg())) {
  const R = alChiuso(piano(f)); if (!R.length) return null;
  const man = mansarda(f), g0 = man ? altMin(f) : 0, k0 = T.pend / 100, B = G.riquadro(R.flatMap(s => s.pts));
  const lati = perimetro(R).map(l => {
    const x = T.falde ? faldaDi(l, T.falde) : null, g = num(x?.gronda, -2, 6) ?? g0;
    const no = x ? !!x.no : T.tipo === "due_falde" && timpano(l, B);
    const punto = x?.punto && num(x.punto.d, .05, 30) != null && num(x.punto.h, -2, 12) != null ? { d: +x.punto.d, h: +x.punto.h } : null;
    const k = punto ? Math.max(.01, Math.min(4, (punto.h - g) / punto.d)) : (num(x?.pend, 1, 400) ?? T.pend) / 100;
    return { ...l, g, k, no, punto, sp: sporto(T, x), spMano: num(x?.sporto, 0, 2.5), pend: punto ? null : num(x?.pend, 1, 400), salvata: !!x };
  });
  const colmo = T.colmo ?? null;
  return { f, man, lati, colmo, g0, k0, modo: T.tipo, chiave: JSON.stringify([f, man, g0, colmo, T.tipo, lati.map(l => [l.id, l.g, l.k, l.no, l.sp])]) };
}
/**
 * La griglia delle falde una per una (come griglia(), stessa forma del risultato) sopra le stanze R; base = la quota da cui si misurano
 * gronde e colmo (il pavimento del sottotetto o la cima dei muri).
 */
export function grigliaFalde(R, base, RG) {
  if (!R.length || !RG) return null;
  const SP = [...new Set(RG.lati.filter(l => !l.no).map(l => l.sp ?? SPORTO))], sp = Math.max(SPORTO, ...SP), B = G.riquadro(R.flatMap(s => s.pts)), xs0 = R.flatMap(s => s.pts.map(p => p[0])), ys0 = R.flatMap(s => s.pts.map(p => p[1]));
  /* 0.8.23.1: anche una riga a 4 cm da ogni angolo, così dove una falda finisce (il gradino di una casa a L) il tetto scende quasi a piombo
     invece di fare una rampa larga una cella sopra il muro */
  const angoli = RG.lati.flatMap(l => [l.a, l.b]), vic = (k, a, b) => angoli.map(q => q[k]).filter(v => v > a + .05 && v < b - .05).flatMap(v => [v - .04, v + .04]);   // solo i gradini del perimetro dentro il riquadro
  const fuori = (v0, k) => SP.flatMap(q => v0.map(v => v + k * q));
  const xs = linee([...xs0, ...vic(0, B.x0, B.x1), ...fuori(xs0, -1), ...fuori(xs0, 1)], B.x0 - sp, B.x1 + sp), ys = linee([...ys0, ...vic(1, B.y0, B.y1), ...fuori(ys0, -1), ...fuori(ys0, 1)], B.y0 - sp, B.y1 + sp);
  const nx = xs.length - 1, ny = ys.length - 1, id = (i, j) => j * nx + i, T = new Uint8Array(nx * ny);
  /* le falde attive, con quanto la loro gronda va oltre la fine del lato (solo verso un angolo convesso con un'altra falda) */
  const att = RG.lati.filter(l => !l.no).map(l => {
    const vicino = q => RG.lati.find(o => o !== l && (G.dist(o.a, q) < .06 || G.dist(o.b, q) < .06));
    const va = vicino(l.a), vb = vicino(l.b);
    /* ra / rb: la falda vicina in un angolo rientrante (lì le due gronde si incontrano lungo il compluvio) */
    const s = l.sp ?? SPORTO;
    return { ...l, sp: s, ea: l.ca && va && !va.no ? Math.min(s, va.sp ?? SPORTO) : 0, eb: l.cb && vb && !vb.no ? Math.min(s, vb.sp ?? SPORTO) : 0, ra: !l.ca && va && !va.no ? va : null, rb: !l.cb && vb && !vb.no ? vb : null };
  });
  const loc = (p, l) => { const q = G.sub(p, l.a), s = G.dot(q, l.u); return { s, d: -G.dot(q, l.n), over: Math.max(0, -s, s - l.L) }; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    if (dentroUna(c, R)) { T[id(i, j)] = 1; continue; }
    /* la gronda: fuori dal muro, entro lo sporto, lungo un lato con la falda */
    if (att.some(l => { const x = loc(c, l); return x.d < 0 && x.d > -l.sp - 1e-6 && x.s > -l.ea - 1e-6 && x.s < l.L + l.eb + 1e-6; })) T[id(i, j)] = 1;
  }
  if (!T.some(v => v)) return null;
  const bordi = [], dentroT = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && T[id(i, j)];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!T[id(i, j)]) continue;
    if (!dentroT(i, j - 1)) bordi.push([[xs[i], ys[j]], [xs[i + 1], ys[j]], 0, "h"]);
    if (!dentroT(i, j + 1)) bordi.push([[xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]], 0, "h"]);
    if (!dentroT(i - 1, j)) bordi.push([[xs[i], ys[j + 1]], [xs[i], ys[j]], 0, "v"]);
    if (!dentroT(i + 1, j)) bordi.push([[xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], 0, "v"]);
  }
  const H = new Float32Array((nx + 1) * (ny + 1)), hid = (i, j) => j * (nx + 1) + i, cima = base + (RG.colmo ?? 12);
  /* nella gronda di l: fuori dal muro entro lo sporto; in un angolo rientrante solo dalla sua parte del compluvio (più vicino al suo muro) */
  const gronda = (p, l, x) => x.d < 0 && x.d > -l.sp - 1e-6 && x.s > -l.ea - 1e-6 && x.s < l.L + l.eb + 1e-6
    && !(l.ra && x.s < (l.ra.sp ?? SPORTO) + 1e-6 && x.d < loc(p, l.ra).d - 1e-9) && !(l.rb && x.s > l.L - (l.rb.sp ?? SPORTO) - 1e-6 && x.d < loc(p, l.rb).d - 1e-9);
  /* l'altezza: la più bassa tra le falde che coprono il punto. Dentro, la distanza dal lato è «a quadretti» oltre le sue estremità
     (compluvi dritti negli angoli rientranti, come griglia()); con le due falde prima solo i lati che il punto ha davanti, come griglia() */
  const alt0 = (p, salta) => { let h = Infinity, h1 = Infinity;
    for (const l of att) {
      const x = loc(p, l); let D_;
      /* 0.8.22.1: oltre un'estremità convessa la falda non c'è (lì c'è il displuvio con la falda vicina): senza questo una falda
         «sbordava» dietro l'angolo e un'ala più bassa di una casa a L o a gradino tagliava il tetto dell'altra. Con 3 cm di tolleranza:
         un lato appena storto (pochi centimetri) non deve perdere la sua falda sul bordo */
      if (salta && x.over > .03 && ((x.s < 0 && l.ca) || (x.s > l.L && l.cb)) && !gronda(p, l, x)) continue;
      if (x.d >= -1e-6) D_ = Math.max(x.d, x.over);
      else if (gronda(p, l, x)) D_ = x.d;
      else continue;
      const v = base + l.g + l.k * D_; h = Math.min(h, v); if (x.d < 0 || x.over < 1e-6) h1 = Math.min(h1, v);
    }
    return RG.modo === "due_falde" && h1 < Infinity ? h1 : h; };
  /* se dopo il taglio non resta nessuna falda (un nodo della gronda proprio sull'angolo) si torna alla regola di prima */
  const alt = p => { let h = alt0(p, true); if (h === Infinity) h = alt0(p, false); return Math.min(h, cima); };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) H[hid(i, j)] = alt([xs[i], ys[j]]);
  /* ogni cella si divide in due triangoli lungo la diagonale che segue meglio la falda (displuvi e compluvi nei due versi);
     il colmo: solo i nodi delle celle coperte */
  const dg = new Uint8Array(nx * ny); let top = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!T[id(i, j)]) continue;
    const a = H[hid(i, j)], b2 = H[hid(i + 1, j)], c = H[hid(i + 1, j + 1)], d = H[hid(i, j + 1)], m = alt([(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2]);
    if (Math.abs((b2 + d) / 2 - m) + 1e-5 < Math.abs((a + c) / 2 - m)) dg[id(i, j)] = 1;
    top = Math.max(top, a, b2, c, d);
  }
  return { xs, ys, nx, ny, T, H, id, hid, bordi, top, piano: false, base, dg };
}
/** le quote di un pezzo di tetto sotto le falde su misura: il piano di ogni falda prolungato (sporto compreso), il più basso;
    un nodo dove nessuna falda arriva o che finirebbe sotto il pezzo (una sporgenza molto larga) tiene la quota di prima */
function estendiFalde(g, RG, fb, base) {
  const att = RG.lati.filter(l => !l.no); if (!att.length) return;
  let top = -Infinity;
  for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
    const p = [g.xs[i], g.ys[j]]; let h = Infinity;
    for (const l of att) { const d = -G.dot(G.sub(p, l.a), l.n); if (d < -(l.sp ?? SPORTO) - 1e-6) continue; h = Math.min(h, fb + l.g + l.k * d); }
    if (h < Infinity && h > base - .5 && h < base + 6) g.H[g.hid(i, j)] = h;
  }
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (g.T[g.id(i, j)]) top = Math.max(top, g.H[g.hid(i, j)], g.H[g.hid(i + 1, j)], g.H[g.hid(i, j + 1)], g.H[g.hid(i + 1, j + 1)]);
  if (top > -Infinity) g.top = top;
}
/** le parti del tetto di tutta la casa (la «Completa» e la sezione): parti = [{ P, y, alt, f }] dal basso → [{ g, base }] */
export function pezziTetto(parti, c = cfg()) {
  const tetto = tettoDi(c), RG = regole(), out = [];
  parti.forEach(x => {
    const R = alChiuso(x.P);
    /* coperte da un piano sopra: le stanze di tutti i piani più alti (un vano scala o un buco non disegnati al piano subito sopra non devono
       avere un pezzo di tetto dentro la casa), con un po' di tolleranza perché i disegni non combaciano al centimetro;
       solo i piani più in alto (un piano allo stesso livello, come il giardino, non copre niente) */
    const alti = parti.filter(o => o.y > x.y + .01).sort((a, b) => a.y - b.y), su = alti[0], S = alti.flatMap(o => o.P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.area(s.pts) > .05));
    /* le falde su misura sopra il sottotetto: le tegole stanno sopra il soffitto quanto lo spessore del tetto, così con la gronda bassa
       il tetto passa sopra i muri esterni e il solaio (sono parallele al soffitto: la stessa griglia, alzata) */
    if (RG && x.f === RG.f && !S.length) { const sp = RG.man ? spessoreTetto(RG, c) : 0, base = x.y + (RG.man ? 0 : x.alt), g = grigliaFalde(R, base + sp, RG); if (g) out.push({ g, base: base + sp, f: x.f, sp }); return; }
    const base = x.y + x.alt, g = griglia(R, S, base, tetto, su ? Math.max(.3, su.y + su.alt - (x.y + x.alt) - .15) : 6, TOL_SOPRA);
    /* 0.8.22.2: il tetto di un piano che sporge subito sotto il piano con le falde su misura continua quelle falde (stessa quota e stessa
       pendenza: una striscia di tegole davanti a un muro arretrato è il prolungamento della falda accanto), non è un tetto a sé */
    if (g && RG && su && su.f === RG.f) estendiFalde(g, RG, su.y + (RG.man ? 0 : su.alt) + (RG.man ? spessoreTetto(RG, c) : 0), base);
    if (g) out.push({ g, base, f: x.f });
  });
  return out;
}
/** lo spessore del tetto sopra il soffitto del sottotetto su misura: abbastanza perché la falda passi sopra la metà esterna del muro */
export const spessoreTetto = (RG, c = cfg()) => Math.max(.07, Math.min(.4, Math.max(0, ...RG.lati.filter(l => !l.no).map(l => l.k)) * (+c.muroEst || .3) / 2 + .08));
/** il nome di un lato: Nord, Nord-est… secondo il nord della pianta (⚙️), con un numero se ce ne sono più nello stesso verso */
export function nomiLati(lati) {
  const nord = +cfg().nord || 0, N = [t("Nord", "North"), t("Nord-est", "North-east"), t("Est", "East"), t("Sud-est", "South-east"), t("Sud", "South"), t("Sud-ovest", "South-west"), t("Ovest", "West"), t("Nord-ovest", "North-west")];
  const base = lati.map(l => N[Math.round((((l.ang - nord) % 360) + 360) % 360 / 45) % 8]), quanti = new Map(), visti = new Map();
  base.forEach(n => quanti.set(n, (quanti.get(n) || 0) + 1));
  return base.map(n => { if (quanti.get(n) < 2) return n; const k = (visti.get(n) || 0) + 1; visti.set(n, k); return `${n} ${k}`; });
}
/** l'angolo in gradi di una pendenza (m/m) */
export const gradi = k => Math.atan(k) * 180 / Math.PI;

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
/** il soffitto piano di una stanza del sottotetto (stanza.soff, metri) o null */
export const soffStanza = s => { const v = +s?.soff; return v >= .5 && v <= 8 ? v : null; };
/**
 * Il soffitto del piano f, se è un sottotetto: { h(p) → altezza del soffitto da terra (m), hc(p) (per la «Completa»: 7 cm sotto le tegole),
 * min, colmo, max, g, tetto, sopra (nome del piano di sopra, se ha stanze), nodo(i, j, cap) e capCella(i, j) (per disegnare la griglia) } | null.
 * Con il tetto piano non c'è niente di inclinato: null.
 * Se sopra c'è un altro piano con le stanze, il soffitto è inclinato solo dove sopra non c'è niente: sotto le stanze di sopra resta dritto
 * all'altezza del piano (come il tetto della «Completa», che lì non c'è).
 * 0.8.21.1: sul piano più alto con le falde su misura (regole()) le altezze partono dal pavimento (gronda anche 0); una stanza con soff ha il
 * soffitto piano a quell'altezza (mai più su delle falde); sui muri tra due stanze vale il soffitto più alto.
 */
export function soffitto(f) {
  if (!mansarda(f)) return null;
  const c = cfg(), tetto = tettoDi(c); if (tetto.tipo === "piano") return null;
  const P = piano(f), R = alChiuso(P), min = altMin(f), cap = +D.dati?.piani?.[f]?.alt || Infinity, su = sopraDi(f);
  const S = stanzeSopra(f), RG = regole(), nuovo = !!RG && RG.f === f && !S.length;
  const pieno = altezza(f), maxSu = su ? Math.max(.3, quota(su) + altezza(su) - (quota(f) + min) - .15) : 99;
  const k = [JSON.stringify(R.map(s => [s.pts, soffStanza(s)])), JSON.stringify(S.map(s => s.pts)), tetto.tipo, tetto.pend, min, cap, pieno, maxSu, nuovo ? RG.chiave : ""].join("|");
  if (CACHE.get(f)?.k === k) return CACHE.get(f).v;
  const g = nuovo ? grigliaFalde(R, 0, RG) : griglia(R, S, min, tetto, maxSu, TOL_SOPRA);
  const lo = nuovo ? 0 : min, RS = R.filter(s => soffStanza(s) != null);
  /* il soffitto piano delle stanze: dentro una stanza il suo; sul muro tra due stanze il più alto dei due */
  const capIn = !RS.length ? () => Infinity : p => {
    const st = R.find(s => G.dentro(p, s.pts) && G.spazioIntorno(p, s.pts) > .03); if (st) return soffStanza(st) ?? Infinity;
    const vic = R.filter(s => G.dentro(p, s.pts) || G.spazioIntorno(p, s.pts) <= .03); if (!vic.length) return Infinity;
    return Math.max(...vic.map(s => soffStanza(s) ?? Infinity));
  };
  const sottoS = p => S.some(s => G.dentro(p, s.pts));
  /* 0.8.22.3: un punto appena fuori dalla superficie del tetto (lo spessore di un muro esterno sotto un lato senza gronda, la punta di un
     muro che gira l'angolo) prende la quota del tetto lì vicino: prima valeva l'altezza minima e restava uno spuntone di muro sopra le tegole */
  const vicino = p => { if (!nuovo) return null; let z = null;
    for (const r of [.12, .25, .4]) { for (let a = 0; a < 8; a++) { const q = quotaIn(g, [p[0] + r * Math.cos(a * Math.PI / 4), p[1] + r * Math.sin(a * Math.PI / 4)]); if (q != null) z = z == null ? q : Math.min(z, q); } if (z != null) return z; }
    return null; };
  const h = (p, giu = 0) => { let z = quotaIn(g, p); if (z == null && !sottoS(p)) z = vicino(p); return z == null ? (sottoS(p) ? pieno : min) : Math.max(lo, Math.min(Math.min(cap, z) - giu, capIn(p))); };
  const capCella = !RS.length ? () => Infinity : (i, j) => { const c2 = [(g.xs[i] + g.xs[i + 1]) / 2, (g.ys[j] + g.ys[j + 1]) / 2], st = R.find(s => G.dentro(c2, s.pts)); return soffStanza(st) ?? Infinity; };
  const nodo = (i, j, cc = Infinity) => Math.max(lo, Math.min(cap, cc, g.H[g.hid(i, j)]));
  const v = g ? { g, min, lo, tetto, colmo: g.top, max: Math.max(min, Math.min(cap, g.top), S.length ? pieno : 0), cap, h, hc: nuovo ? p => h(p) : p => h(p, .07), falda: p => quotaIn(g, p) != null, sopra: S.length ? su : null,
    nuovo, capCella, nodo } : null;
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
  const g = sof.g, out = []; let cc = Infinity; const q = (i, j) => [g.xs[i], g.ys[j], sof.nodo ? sof.nodo(i, j, cc) : Math.min(sof.cap, g.H[g.hid(i, j)])];
  const lato = (A, B) => { const t = (soglia - A[2]) / (B[2] - A[2]); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; };
  const tri = (A, B, C) => {
    const P = [A, B, C], su = P.map(p => p[2] >= soglia), n = su.filter(Boolean).length; if (n === 0 || n === 3) return;
    const L = []; for (let i = 0; i < 3; i++) { const X = P[i], Y = P[(i + 1) % 3]; if (su[i] !== su[(i + 1) % 3]) L.push(lato(X, Y)); }
    if (L.length === 2) out.push(L);
  };
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    if (!g.T[g.id(i, j)]) continue;
    cc = sof.capCella ? sof.capCella(i, j) : Infinity;
    const a = q(i, j), b = q(i + 1, j), c = q(i + 1, j + 1), d = q(i, j + 1);
    if (g.dg?.[g.id(i, j)]) { tri(a, d, b); tri(b, d, c); } else { tri(a, c, b); tri(a, d, c); }
  }
  return out;
}

/** la superficie del sottotetto f: { tot, alta (m² con il soffitto ≥ soglia, 1,50 m), stanze: Map(id → { tot, alta }) } sulle superfici calpestabili, o null */
const AB = new Map();
export function abitabile(f, soglia = ABITABILE) {
  const sof = soffitto(f); if (!sof) return null;
  const P = piano(f), k = [sof.g.top, sof.min, sof.cap, JSON.stringify(P.stanze.map(s => [s.id, s.pts, s.fuori, s.soff])), JSON.stringify(cfg()), soglia].join("|");
  const kk = f + "|" + soglia; if (AB.get(kk)?.k === k) return AB.get(kk).v;
  const { spLato } = G.muri(P, cfg()), stanze = new Map(); let tot = 0, alta = 0;
  for (const s of alChiuso(P)) {
    const n = G.netta(s.pts, spLato.get(s.id)) || s.pts, a = G.area(n), h = Math.min(a, areaAlta(sof, n, soglia));
    stanze.set(s.id, { tot: a, alta: h }); tot += a; alta += h;
  }
  const v = { tot, alta, stanze }; AB.set(kk, { k, v }); return v;
}
