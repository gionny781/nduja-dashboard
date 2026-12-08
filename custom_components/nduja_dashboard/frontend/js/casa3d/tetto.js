/* 'Nduja Dashboard — 🧪 Casa 3D: il tetto della vista «🏠 Completa» (tutti i piani uniti, muri interi e tetto sopra).
   Ogni piano ha il suo pezzo di tetto dove non c'è niente sopra: sopra le sue stanze al chiuso (non terrazzi né giardini) e non sotto
   le stanze del piano di sopra (un terrazzo del piano di sopra fa già da tetto a quello di sotto).
   Forme (cfg.tetto.tipo, tutta la casa): «padiglione» (falde su tutti i lati), «due_falde» (colmo lungo il lato lungo della casa, timpani
   sui lati corti), «piano» (terrazzo di copertura con il muretto). La pendenza è cfg.tetto.pend (in %), il colore cfg.tetto.col
   (coppi = cotto, ardesia = grigio scuro). Contro il muro di un piano più alto il tetto sale verso il muro (una falda sola).
   Come si costruisce: una griglia con le linee sui bordi delle stanze (così una casa «dritta» non ha scalini) e passi di al più 25 cm;
   le celle coperte formano la superficie; l'altezza di ogni nodo viene dalla distanza dal bordo (padiglione) o dal bordo davanti e
   dietro (due falde): è la forma vera di un tetto a falde. Più la gronda di 40 cm, il frontalino, i timpani e il sottotetto scuro. */
import * as THREE from "../vendor/three/three.module.min.js";
import * as G from "./geometria.js";
import { tettoDi } from "./dati.js";

const SPORTO = .4, PASSO = .25;

/* ---------- le tegole, disegnate da noi ---------- */
const TEX = new Map();
function texTegole(col) {
  if (TEX.has(col)) return TEX.get(col);
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  let s = 7; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const base = col === "ardesia" ? [74, 80, 90] : [170, 86, 58];
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) {
    const x = i * 32 + (j % 2 ? 16 : 0), y = j * 32, d = (r() - .5) * 26, f = v => Math.max(0, Math.min(255, Math.round(v + d)));
    if (col === "ardesia") { g.fillStyle = `rgb(${f(base[0])},${f(base[1])},${f(base[2])})`; g.fillRect(x + 1, y + 1, 30, 30); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x, y + 29, 32, 3); }
    else {   /* coppi: file di tegole curve con l'ombra sotto */
      const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, `rgb(${f(base[0] - 30)},${f(base[1] - 20)},${f(base[2] - 15)})`); gr.addColorStop(.5, `rgb(${f(base[0] + 18)},${f(base[1] + 10)},${f(base[2] + 6)})`); gr.addColorStop(1, `rgb(${f(base[0] - 34)},${f(base[1] - 24)},${f(base[2] - 18)})`);
      g.fillStyle = gr; g.fillRect(x + 1, y, 30, 32); g.fillStyle = "rgba(40,16,8,.45)"; g.fillRect(x, y + 28, 32, 4);
    }
  }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  TEX.set(col, tx); return tx;
}

/** le linee della griglia lungo un asse: i bordi delle stanze (e della gronda), più linee in mezzo ogni al più 25 cm */
function linee(V, a, b) {
  const L = [...new Set([a, b, ...V.filter(v => v > a && v < b)].map(v => Math.round(v * 1000) / 1000))].sort((x, y) => x - y), out = [];
  for (let i = 0; i + 1 < L.length; i++) { const n = Math.max(1, Math.ceil((L[i + 1] - L[i]) / PASSO - 1e-9)); for (let k = 0; k < n; k++) out.push(L[i] + (L[i + 1] - L[i]) * k / n); }
  out.push(L[L.length - 1]); return out;
}
const dentroUna = (p, R) => R.some(s => G.dentro(p, s.pts));

/**
 * Il tetto di un piano. R = stanze al chiuso del piano, S = stanze del piano di sopra (quello che copre), base = quota della cima dei muri,
 * tetto = tettoDi(cfg), maxSu = quanto può salire contro un piano più alto. Restituisce { sopra, sotto, lati: { muro, bordo }, top } in liste di vertici.
 */
function falde(R, S, base, tetto, maxSu, out) {
  if (!R.length) return;
  const piano = tetto.tipo === "piano", sp = piano ? .12 : SPORTO, k = tetto.pend / 100;
  const B = G.riquadro(R.flatMap(s => s.pts)), xs0 = [...R, ...S].flatMap(s => s.pts.map(p => p[0])), ys0 = [...R, ...S].flatMap(s => s.pts.map(p => p[1]));
  const gableX = B.x1 - B.x0 >= B.y1 - B.y0;   // due falde: il colmo lungo il lato lungo
  const xs = linee([...xs0, ...xs0.map(v => v - sp), ...xs0.map(v => v + sp)], B.x0 - sp, B.x1 + sp), ys = linee([...ys0, ...ys0.map(v => v - sp), ...ys0.map(v => v + sp)], B.y0 - sp, B.y1 + sp);
  const nx = xs.length - 1, ny = ys.length - 1, id = (i, j) => j * nx + i;
  const coperta = new Uint8Array(nx * ny), sopra = new Uint8Array(nx * ny), T = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    sopra[id(i, j)] = S.length && dentroUna(c, S) ? 1 : 0;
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
  if (!T.some(v => v)) return;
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
    if (!piano && d === Infinity) for (const [a, b] of liberi) d = Math.min(d, G.suSegmento(p, a, b).d);
    const h = piano ? base + .04 : Math.min(base + maxSu, base + k * ((d === Infinity ? 0 : d) - sp));
    H[hid(i, j)] = h; top = Math.max(top, h);
  }
  /* superficie (sopra: tegole; sotto: il sottotetto scuro, 6 cm più in basso) */
  const v = (i, j, dy = 0) => [xs[i], H[hid(i, j)] + dy, ys[j]];
  const tri = (L, a, b, c) => L.push(...a, ...b, ...c);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!T[id(i, j)]) continue;
    const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
    tri(out.sopra, a, c, b); tri(out.sopra, a, d, c);
    const a2 = v(i, j, -.06), b2 = v(i + 1, j, -.06), c2 = v(i + 1, j + 1, -.06), d2 = v(i, j + 1, -.06);
    tri(out.sotto, a2, b2, c2); tri(out.sotto, a2, c2, d2);
  }
  /* lungo i bordi: il frontalino della gronda, i timpani e il lato alto delle falde contro i muri (dalla cima dei muri al tetto), il muretto del tetto piano */
  const nodo = p => [xs.indexOf(p[0]), ys.indexOf(p[1])], hp = p => { const [i, j] = nodo(p); return H[hid(i, j)]; };
  const quad = (L, a, b, y0a, y1a, y0b, y1b) => { const A0 = [a[0], y0a, a[1]], A1 = [a[0], y1a, a[1]], B0 = [b[0], y0b, b[1]], B1 = [b[0], y1b, b[1]]; tri(L, A0, B0, B1); tri(L, A0, B1, A1); };
  for (const [a, b, contro] of bordi) {
    const ha = hp(a), hb = hp(b);
    if (piano) { if (!contro) { quad(out.muretto, a, b, base - .06, base + .32, base - .06, base + .32); quad(out.muretto, b, a, base - .06, base + .32, base - .06, base + .32); } continue; }
    if (ha > base + .02 || hb > base + .02) quad(out.muro, a, b, base - .02, ha - .03, base - .02, hb - .03);   // timpano o lato alto: muro sotto le tegole
    if (!contro) quad(out.bordo, a, b, ha - .1, ha + .005, hb - .1, hb + .005);                                  // frontalino
  }
  out.top = Math.max(out.top, top + (piano ? .32 : 0));
}

/** i vertici (x, y, z…) in una geometria con le normali di ogni triangolo e le coordinate per la trama */
function geo(pos, uv) {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (uv) { const U = []; for (let i = 0; i < pos.length; i += 3) U.push(pos[i] * .9, (pos[i + 2] + pos[i + 1]) * .9); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); }
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/**
 * Il tetto di tutta la casa. parti = [{ P, y, alt }] dal piano più basso (vista3d.js), cfg = cfg() della casa.
 * Restituisce { gruppo, top (la quota più alta), libera() }.
 */
export function costruisciTetto(parti, cfg, { ombre = false } = {}) {
  const tetto = tettoDi(cfg), out = { sopra: [], sotto: [], muro: [], bordo: [], muretto: [], top: -Infinity };
  parti.forEach((x, i) => {
    const R = x.P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && !G.fuoriDi(s) && G.area(s.pts) > .05 && !G.siIncrocia(s.pts));
    const su = parti[i + 1], S = su ? su.P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.area(s.pts) > .05) : [];
    falde(R, S, x.y + x.alt, tetto, su ? Math.max(.3, su.y + su.alt - (x.y + x.alt) - .15) : 6, out);
  });
  const gruppo = new THREE.Group(), geos = [], mats = [];
  const metti = (pos, mat, uv, cast) => { if (!pos.length) return; const g = geo(pos, uv); geos.push(g); mats.push(mat); const m = new THREE.Mesh(g, mat); m.castShadow = cast && ombre; m.receiveShadow = ombre; m.userData.tetto = true; gruppo.add(m); };
  const piano = tetto.tipo === "piano";
  metti(out.sopra, new THREE.MeshStandardMaterial(piano ? { color: 0x8d9098, roughness: .95 } : { map: texTegole(tetto.col), roughness: .8, side: THREE.DoubleSide }), !piano, true);
  metti(out.sotto, new THREE.MeshStandardMaterial({ color: 0x5b4a3c, roughness: .9 }), false, false);
  metti(out.muro, new THREE.MeshStandardMaterial({ color: 0xe9e5de, roughness: .9, side: THREE.DoubleSide }), false, true);
  metti(out.bordo, new THREE.MeshStandardMaterial({ color: tetto.col === "ardesia" ? 0x3a3f47 : 0x6e4630, roughness: .7, side: THREE.DoubleSide }), false, false);
  metti(out.muretto, new THREE.MeshStandardMaterial({ color: 0xe4dfd6, roughness: .9, side: THREE.DoubleSide }), false, true);
  return { gruppo, top: out.top, libera: () => { geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); } };
}
