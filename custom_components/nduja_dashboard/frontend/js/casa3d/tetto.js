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
import { griglia, alChiuso, TOL_SOPRA } from "./falde.js";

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

/**
 * Il tetto di un piano. R = stanze al chiuso del piano, S = stanze del piano di sopra (quello che copre), base = quota della cima dei muri,
 * tetto = tettoDi(cfg), maxSu = quanto può salire contro un piano più alto. Aggiunge a out { sopra, sotto, muro, bordo, muretto } i vertici.
 */
function falde(R, S, base, tetto, maxSu, out, tolS = 0) {
  const g = griglia(R, S, base, tetto, maxSu, tolS); if (!g) return;
  const { xs, ys, nx, ny, T, H, id, hid, bordi, top, piano } = g;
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
 * Il tetto di tutta la casa. parti = [{ P, y, alt }] dal piano più basso (vista3d.js; per un sottotetto alt = l'altezza dei muretti,
 * così le falde appoggiano lì e combaciano con il soffitto inclinato), cfg = cfg() della casa.
 * Restituisce { gruppo, top (la quota più alta), libera() }.
 */
export function costruisciTetto(parti, cfg, { ombre = false } = {}) {
  const tetto = tettoDi(cfg), out = { sopra: [], sotto: [], muro: [], bordo: [], muretto: [], top: -Infinity };
  parti.forEach((x, i) => {
    const R = alChiuso(x.P);
    /* coperte da un piano sopra: le stanze di tutti i piani più alti (un vano scala o un buco non disegnati al piano subito sopra non devono
       avere un pezzo di tetto dentro la casa), con un po' di tolleranza perché i disegni non combaciano al centimetro */
    /* solo i piani più in alto (un piano allo stesso livello, come il giardino, non copre niente) */
    const alti = parti.filter(o => o.y > x.y + .01).sort((a, b) => a.y - b.y), su = alti[0], S = alti.flatMap(x => x.P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.area(s.pts) > .05));
    falde(R, S, x.y + x.alt, tetto, su ? Math.max(.3, su.y + su.alt - (x.y + x.alt) - .15) : 6, out, TOL_SOPRA);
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
