/* 'Nduja Dashboard — 🧪 Casa 3D (parte 2): il modello in 3D costruito dal disegno della parte 1 (solo geometria, niente stati).
   Sistema: metri; nel disegno x verso destra e y verso il basso, qui X = x, Z = y e Y verso l'alto (il pavimento è a Y = 0).
   - pavimenti: una lastra per stanza (lungo la mezzeria dei muri), col materiale scelto; i motivi (parquet, piastrelle, marmo, moquette)
     sono disegnati qui su un <canvas>, in metri veri;
   - muri: i pezzi ricavati da geometria.js (G.muri), alzati all'altezza del piano o «tagliati» a mezza altezza, con i buchi di porte
     e finestre (sopra la porta l'architrave, sotto la finestra il davanzale), il battiscopa dalla parte delle stanze e la sezione scura
     in cima, come un plastico tagliato;
   - porte e finestre: stipiti, ante che girano davvero (vista3d.js le apre quando il sensore dice «aperta»), vetri e tapparelle.
   Ogni muro è un oggetto a parte: nella vista «Intera» i muri esterni dalla parte di chi guarda diventano trasparenti.
   0.8.20: terrazzi e giardini (pavimenti all'aperto: cotto, pietra, prato; parapetti a ringhiera, muretto o vetro), il buco nel pavimento
   dove arriva una scala dal piano di sotto e, facoltativo, il terreno intorno alla casa (prato o cortile). */
import * as THREE from "../vendor/three/three.module.min.js";
import * as G from "./geometria.js";

export const MODI = ["tagliata", "intera", "pavimenti"];
/** quanto sono alti i muri nei tre modi */
export const altezzaMuri = (modo, alt) => modo === "intera" ? alt : modo === "pavimenti" ? .04 : Math.min(alt * .5, 1.35);
const SP_PAV = .12, TELAIO = .045;
/** il cordolo delle zone all'aperto (0.8.29.3): largo e alto (metri) */
export const CORDOLO = { w: .08, h: .08 };
/** l'altezza di partenza dei vani, se non è scritta (per l'arco è l'altezza in chiave) */
const H_AP = { porta: 2.1, scorrevole: 2.1, arco: 2.3, portafinestra: 2.3, finestra: 1.4, garage: 2.2, cancello: 1.6, pedonale: 1.6 };
/* 0.8.28.3: i varchi verso fuori: porta del garage (sezionale, serranda, basculante), cancello carraio (a battente o scorrevole), cancelletto pedonale */
export const VARCHI = ["garage", "cancello", "pedonale"];
export const COL_VARCO = { bianco: 0xeceae4, marrone: 0x5a3a26, verde: 0x2f5b3c, beige: 0xd6c6a6, zinco: 0x9ba1a7, nero: 0x232529 };
function matVarco(M, c) { const k = COL_VARCO[c] ? c : "marrone", kk = "vc_" + k;
  return M[kk] || (M[kk] = new THREE.MeshStandardMaterial({ color: COL_VARCO[k], roughness: k === "zinco" ? .38 : .6, metalness: k === "zinco" ? .65 : .18 })); }

/* ================= motivi dei pavimenti (disegnati da noi, in metri) ================= */
function caso(seme) { let s = seme >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const TEX = new Map();
function tela(px, disegna) { const c = document.createElement("canvas"); c.width = c.height = px; disegna(c.getContext("2d"), px); return c; }
const rgb = (h, d = 0) => { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v + d))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
/** [lato del motivo in metri, disegno] */
const MOTIVI = {
  /* parquet: assi da 20 × 120 cm sfalsate, ognuna col suo tono e le venature */
  legno_chiaro: [2.4, (g, n) => assi(g, n, "#c8a477", 11)], legno_scuro: [2.4, (g, n) => assi(g, n, "#7d5b40", 23)],
  piastrella: [1.2, (g, n) => { const r = caso(5), q = n / 2; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = rgb("#c7d0d8", (r() - .5) * 10); g.fillRect(i * q, j * q, q, q); }
    g.strokeStyle = "rgba(80,92,108,.55)"; g.lineWidth = n / 240; for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(k * q, 0); g.lineTo(k * q, n); g.moveTo(0, k * q); g.lineTo(n, k * q); g.stroke(); } }],
  marmo: [1.6, (g, n) => { const r = caso(9), q = n / 2; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = rgb("#e7e3db", (r() - .5) * 8); g.fillRect(i * q, j * q, q, q); }
    for (let v = 0; v < 7; v++) { g.strokeStyle = `rgba(130,124,132,${.12 + r() * .18})`; g.lineWidth = n / 300 + r() * n / 260; g.beginPath(); let x = r() * n, y = 0; g.moveTo(x, y);
      while (y < n) { const x2 = x + (r() - .5) * n * .25, y2 = y + n * (.1 + r() * .15); g.quadraticCurveTo((x + x2) / 2 + (r() - .5) * n * .1, (y + y2) / 2, x2, y2); x = x2; y = y2; } g.stroke(); }
    g.strokeStyle = "rgba(90,88,96,.3)"; g.lineWidth = n / 400; for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(k * q, 0); g.lineTo(k * q, n); g.moveTo(0, k * q); g.lineTo(n, k * q); g.stroke(); } }],
  moquette: [.6, (g, n) => { const r = caso(3); g.fillStyle = "#6b7a97"; g.fillRect(0, 0, n, n); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < .5 ? "255,255,255" : "20,26,40"},${.05 + r() * .08})`; g.fillRect(r() * n, r() * n, 2, 2); } }],
  /* 0.8.20, all'aperto: cotto (quadrotte da 30 cm), pietra (lastre sfalsate da 40 × 60), prato (fili d'erba di tanti verdi) */
  cotto: [1.2, (g, n) => { const r = caso(17), q = n / 4; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = rgb("#b8643c", (r() - .5) * 30); g.fillRect(i * q, j * q, q, q);
      g.fillStyle = `rgba(255,220,180,${r() * .08})`; g.fillRect(i * q + q * .1, j * q + q * .1, q * .5, q * .4); }
    g.strokeStyle = "rgba(230,214,190,.85)"; g.lineWidth = n / 160; for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * q, 0); g.lineTo(k * q, n); g.moveTo(0, k * q); g.lineTo(n, k * q); g.stroke(); } }],
  pietra: [2.4, (g, n) => { const r = caso(29), h = n / 6, L = n / 4; for (let j = 0; j < 6; j++) { const off = j % 2 ? L / 2 : 0; for (let x = -off; x < n; x += L) { g.fillStyle = rgb("#b9b2a5", (r() - .5) * 26); g.fillRect(x, j * h, L, h);
      for (let v = 0; v < 18; v++) { g.fillStyle = `rgba(${r() < .5 ? "255,255,255" : "60,56,50"},${.05 + r() * .06})`; g.fillRect(x + r() * L, j * h + r() * h, 3, 3); } } }
    g.strokeStyle = "rgba(90,86,80,.55)"; g.lineWidth = n / 300; for (let j = 0; j <= 6; j++) { g.beginPath(); g.moveTo(0, j * h); g.lineTo(n, j * h); g.stroke(); const off = j % 2 ? L / 2 : 0; for (let x = -off; x < n; x += L) { g.beginPath(); g.moveTo(x, j * h); g.lineTo(x, j * h + h); g.stroke(); } } }],
  prato: [1.6, (g, n) => { const r = caso(41); g.fillStyle = "#5d8f3e"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < .5 ? "40,80,30" : "140,180,80"},${.08 + r() * .1})`; const x = r() * n, y = r() * n, w = n * (.04 + r() * .08); g.beginPath(); g.ellipse(x, y, w, w * .7, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 3200; i++) { const x = r() * n, y = r() * n, l = 3 + r() * 6; g.strokeStyle = `rgba(${r() < .5 ? "38,84,30" : "150,196,92"},${.25 + r() * .35})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 3, y - l); g.stroke(); } }],
  /* 0.8.28, giardino più vero: ghiaia (sassolini da 1–2 cm con la loro ombra), vialetto (lastre irregolari con l'erba nelle fughe),
     autobloccanti (masselli 20 × 10 a cestino, tre grigi), terra (zolle, sassi e qualche ciuffo) */
  ghiaia: [1, (g, n) => { const r = caso(53); g.fillStyle = "#8f877a"; g.fillRect(0, 0, n, n);
    const tinte = ["#cfc8bb", "#b9b1a3", "#a39b8e", "#d9d4ca", "#9a9184", "#c4b59c"];
    for (let i = 0; i < 5200; i++) { const x = r() * n, y = r() * n, w = n * (.005 + r() * .009), h = w * (.6 + r() * .4), a = r() * 3.14;
      for (const dx of [0, -n, n]) for (const dy of [0, -n, n]) { if (x + dx < -12 || x + dx > n + 12 || y + dy < -12 || y + dy > n + 12) continue;
        g.fillStyle = "rgba(40,34,28,.35)"; g.beginPath(); g.ellipse(x + dx + w * .25, y + dy + w * .3, w, h, a, 0, 7); g.fill();
        g.fillStyle = tinte[i % tinte.length]; g.beginPath(); g.ellipse(x + dx, y + dy, w, h, a, 0, 7); g.fill();
        g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.ellipse(x + dx - w * .3, y + dy - h * .35, w * .35, h * .3, a, 0, 7); g.fill(); } } }],
  vialetto: [2, (g, n) => lastre(g, n, caso(61))],
  /* 0.8.29.3: cemento stampato a pietre irregolari (opus incertum): pietre poligonali di 20–50 cm, beige-grigio, fughe più scure, qualche pietra più calda */
  stampato: [2.4, (g, n) => stampato(g, n, caso(97))],
  /* 0.8.28.3: porfido (cubetti da 10 cm a file un po' storte, rossicci e grigi) e cemento (lastre da 1 m con i giunti e la grana) */
  porfido: [.8, (g, n) => { const r = caso(83), q = n / 8, tinte = ["#8a5a4e", "#7a6a62", "#956b5c", "#6e5d57", "#a07866", "#7f5248"];
    g.fillStyle = "#4b403b"; g.fillRect(0, 0, n, n);
    for (let j = 0; j < 8; j++) { const off = (j % 2) * q / 2; for (let i = -1; i < 9; i++) { const x = i * q + off + (r() - .5) * q * .12, y = j * q + (r() - .5) * q * .1, w = q * (.86 + r() * .1), h = q * (.86 + r() * .1);
      g.fillStyle = rgb(tinte[Math.floor(r() * tinte.length)], (r() - .5) * 16); g.beginPath(); g.moveTo(x + 2, y + r() * 3); g.lineTo(x + w - r() * 3, y + 1); g.lineTo(x + w, y + h - r() * 3); g.lineTo(x + r() * 3, y + h); g.closePath(); g.fill();
      g.fillStyle = "rgba(255,255,255,.08)"; g.fillRect(x + 3, y + 3, w * .5, 2); } } }],
  cemento: [2, (g, n) => { const r = caso(89); g.fillStyle = "#b9b6af"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < .5 ? "255,255,255" : "70,68,64"},${.04 + r() * .07})`; g.fillRect(r() * n, r() * n, 2, 2); }
    g.strokeStyle = "rgba(80,78,72,.5)"; g.lineWidth = n / 220; for (const k of [0, n / 2, n]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, n); g.moveTo(0, k); g.lineTo(n, k); g.stroke(); } }],
  autobloccanti: [1.2, (g, n) => { const r = caso(67), q = n / 6, b = q / 2, tinte = ["#8e8d89", "#a3a19b", "#7d7b77", "#b2aea5"];
    g.fillStyle = "#5c5a56"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 2; k++) {
      const oriz = (i + j) % 2 === 0, x = i * q + (oriz ? 0 : k * b), y = j * q + (oriz ? k * b : 0), w = oriz ? q : b, h = oriz ? b : q;
      g.fillStyle = rgb(tinte[Math.floor(r() * tinte.length)], (r() - .5) * 10); g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
      g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(x + 1.5, y + 1.5, w - 3, 2); g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(x + 1.5, y + h - 3.5, w - 3, 2);
      for (let v = 0; v < 6; v++) { g.fillStyle = `rgba(${r() < .5 ? "255,255,255" : "40,40,40"},${.05 + r() * .06})`; g.fillRect(x + 3 + r() * (w - 8), y + 3 + r() * (h - 8), 3, 3); } } }],
  /* 0.8.49 (#54): spina ungherese (listelli a 45°, colonne alternate), gres effetto legno (listoni grigio-tortora), lastre grandi 60 × 120 */
  spina: [1.2, (g, n) => spina(g, n, caso(101))],
  gres_legno: [2.4, (g, n) => assi(g, n, "#a99d8d", 37)],
  lastre_grandi: [2.4, (g, n) => { const r = caso(113), cw = n / 4, rh = n / 2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { g.fillStyle = rgb("#dcd7ce", (r() - .5) * 9); g.fillRect(i * cw, j * rh, cw, rh);
      for (let v = 0; v < 3; v++) { g.strokeStyle = `rgba(150,144,136,${.06 + r() * .08})`; g.lineWidth = n / 500 + r() * n / 400; g.beginPath(); const x = i * cw + r() * cw; g.moveTo(x, j * rh); g.quadraticCurveTo(x + (r() - .5) * cw, j * rh + rh / 2, i * cw + r() * cw, j * rh + rh); g.stroke(); } }
    g.strokeStyle = "rgba(96,92,86,.42)"; g.lineWidth = n / 420; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * cw, 0); g.lineTo(i * cw, n); g.stroke(); } for (let j = 0; j <= 2; j++) { g.beginPath(); g.moveTo(0, j * rh); g.lineTo(n, j * rh); g.stroke(); } }],
  terra: [1.6, (g, n) => { const r = caso(71); g.fillStyle = "#6e5039"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 420; i++) { const x = r() * n, y = r() * n, w = n * (.02 + r() * .06); g.fillStyle = `rgba(${r() < .5 ? "48,32,20" : "140,108,78"},${.1 + r() * .14})`; g.beginPath(); g.ellipse(x, y, w, w * (.5 + r() * .4), r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < .5 ? "36,24,14" : "168,136,100"},${.2 + r() * .3})`; g.fillRect(r() * n, r() * n, 2, 2); }
    for (let i = 0; i < 90; i++) { const x = r() * n, y = r() * n, w = 2 + r() * 4; g.fillStyle = "rgba(30,20,12,.4)"; g.beginPath(); g.arc(x + 1, y + 1.5, w, 0, 7); g.fill(); g.fillStyle = rgb("#a89b88", (r() - .5) * 30); g.beginPath(); g.arc(x, y, w, 0, 7); g.fill(); }
    for (let i = 0; i < 26; i++) { const x = r() * n, y = r() * n; for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(${r() < .5 ? "70,110,44" : "110,150,64"},.7)`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 8, y - 4 - r() * 7); g.stroke(); } } }],
};
/* le lastre del vialetto: celle di Voronoi su una griglia mossa a caso, ripetibili (i punti si guardano anche nelle copie intorno) */
function lastre(g, n, r) {
  const k = 5, c = n / k, P = [];
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) P.push([(i + .2 + r() * .6) * c, (j + .2 + r() * .6) * c, (r() - .5) * 28]);
  /* per ogni pixel bastano le celle vicine (5 × 5, con le copie oltre il bordo) */
  const vicini = (ci, cj) => { const L = []; for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) { const i = ci + di, j = cj + dj, ii = (i + k) % k, jj = (j + k) % k, p = P[ii * k + jj];
    L.push([p[0] + (i - ii) * c, p[1] + (j - jj) * c, p[2]]); } return L; };
  const VC = []; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) VC[i * k + j] = vicini(i, j);
  const im = g.createImageData(n, n), d = im.data, fuga = n * .012, base = [178, 168, 150], erba = [84, 122, 58];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 1e9, b = 1e9, s = 0; for (const q of VC[Math.min(k - 1, Math.floor(x / c)) * k + Math.min(k - 1, Math.floor(y / c))]) { const dd = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (dd < a) { b = a; a = dd; s = q[2]; } else if (dd < b) b = dd; }
    const bordo = Math.sqrt(b) - Math.sqrt(a), o = (y * n + x) * 4, z = ((x * 7 + y * 13) % 11) - 5;
    if (bordo < fuga) { const v = (x * 31 + y * 17) % 9 - 4; d[o] = erba[0] + v * 3; d[o + 1] = erba[1] + v * 4; d[o + 2] = erba[2] + v * 2; }
    else { const sc = bordo < fuga * 2.2 ? -18 : 0; d[o] = base[0] + s + z + sc; d[o + 1] = base[1] + s + z + sc; d[o + 2] = base[2] + s * .8 + z + sc; }
    d[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
export const PAV_FUORI = ["cotto", "pietra", "prato", "ghiaia", "vialetto", "autobloccanti", "terra", "porfido", "cemento", "stampato"];
/* il cemento stampato: celle di Voronoi (ripetibili, come le lastre) con i punti più fitti dove capita, così le pietre vengono di misure diverse;
   la fuga è un solco scuro con un filo d'ombra, ogni pietra ha il suo tono e una grana a puntini (lo stampo) */
function stampato(g, n, r) {
  const k = 7, c = n / k, P = [];
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const caldo = r() < .16; P.push([(i + .1 + r() * .8) * c, (j + .1 + r() * .8) * c, (r() - .5) * 22, caldo ? 1 : 0]);
    if (r() < .35) P.push([(i + .1 + r() * .8) * c, (j + .1 + r() * .8) * c, (r() - .5) * 22, r() < .16 ? 1 : 0]); }
  const NC = P.length, griglia = Array.from({ length: k * k }, () => []);
  for (const p of P) griglia[Math.min(k - 1, Math.floor(p[0] / c)) * k + Math.min(k - 1, Math.floor(p[1] / c))].push(p);
  const VC = []; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const L = []; for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) { const a = i + di, b = j + dj, aa = (a + k) % k, bb = (b + k) % k;
    for (const p of griglia[aa * k + bb]) L.push([p[0] + (a - aa) * c, p[1] + (b - bb) * c, p[2], p[3]]); } VC[i * k + j] = L; }
  void NC;
  const im = g.createImageData(n, n), d = im.data, fuga = n * .0055, base = [192, 183, 166], caldo = [204, 172, 136], solco = [108, 100, 90];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 1e9, b = 1e9, q = null; for (const p of VC[Math.min(k - 1, Math.floor(x / c)) * k + Math.min(k - 1, Math.floor(y / c))]) { const dd = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (dd < a) { b = a; a = dd; q = p; } else if (dd < b) b = dd; }
    const bordo = (Math.sqrt(b) - Math.sqrt(a)) / 2, o = (y * n + x) * 4, z = (((x * 13 + y * 7) ^ (x * y)) % 9) - 4;
    if (bordo < fuga) { const v = z * 2; d[o] = solco[0] + v; d[o + 1] = solco[1] + v; d[o + 2] = solco[2] + v; }
    else { const B = q[3] ? caldo : base, sc = bordo < fuga * 2.4 ? -16 : bordo < fuga * 3.4 ? 8 : 0, s0 = q[2] + z + sc;
      d[o] = B[0] + s0; d[o + 1] = B[1] + s0; d[o + 2] = B[2] + s0 * .9; }
    d[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(${r() < .5 ? "255,250,240" : "70,64,56"},${.05 + r() * .08})`; g.fillRect(r() * n, r() * n, 1.6, 1.6); }
}
/* la spina ungherese: 4 colonne larghe 30 cm, listelli inclinati a 45° in su e in giù a colonne alterne, passo 10 cm (ripetibile: lo scarto di una colonna è 3 passi) */
function spina(g, n, r) {
  const cw = n / 4, p = n / 12;
  for (let c = 0; c < 4; c++) { const x0 = c * cw, su = c % 2 === 0;
    g.save(); g.beginPath(); g.rect(x0, 0, cw, n); g.clip();
    for (let k = -4; k < 16; k++) { const y = k * p, y1 = su ? y - cw : y + cw;
      g.fillStyle = rgb("#b98d5f", (r() - .5) * 30); g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + cw, y1); g.lineTo(x0 + cw, y1 + p); g.lineTo(x0, y + p); g.closePath(); g.fill();
      g.strokeStyle = "rgba(40,24,10,.10)"; g.lineWidth = 1; for (let v = 0; v < 2; v++) { const o = p * (.25 + r() * .5); g.beginPath(); g.moveTo(x0, y + o); g.lineTo(x0 + cw, y1 + o); g.stroke(); }
      g.strokeStyle = "rgba(40,24,10,.34)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + cw, y1); g.stroke(); }
    g.restore(); g.fillStyle = "rgba(40,24,10,.3)"; g.fillRect(x0, 0, 1.5, n); }
}
/** 0.8.49 (#54): gira il motivo del pavimento di una stanza (gradi): le coordinate della texture girano intorno all'origine */
export function giraMotivo(geo, gradi) {
  const a = (+gradi || 0) * Math.PI / 180, uv = geo.attributes.uv; if (!a || !uv) return geo;
  const c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, u * c - v * s, u * s + v * c); }
  uv.needsUpdate = true; return geo;
}
function assi(g, n, base, seme) {
  const r = caso(seme), h = n / 12, L = n / 2;   // 2,4 m: 12 file da 20 cm, assi da 1,2 m
  for (let j = 0; j < 12; j++) {
    const off = r() * L;
    for (let x = -off; x < n; x += L) {
      g.fillStyle = rgb(base, (r() - .5) * 26); g.fillRect(x, j * h, L, h);
      g.strokeStyle = "rgba(40,24,10,.10)"; g.lineWidth = 1;
      for (let v = 0; v < 4; v++) { const y = j * h + h * (.15 + r() * .7); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + L * .3, y + (r() - .5) * h * .3, x + L * .6, y + (r() - .5) * h * .3, x + L, y); g.stroke(); }
      g.fillStyle = "rgba(40,24,10,.35)"; g.fillRect(x, j * h, 1.5, h);
    }
    g.fillStyle = "rgba(40,24,10,.32)"; g.fillRect(0, j * h, n, 1.5);
  }
}
/** la texture di un pavimento (una per tipo, condivisa; si ripete ogni «lato» metri) */
export function texPavimento(k, aniso = 4) {
  const M = MOTIVI[k] ? k : "legno_chiaro";
  if (TEX.has(M)) return TEX.get(M);
  const [lato, fn] = MOTIVI[M], tx = new THREE.CanvasTexture(tela(512, fn));
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(1 / lato, 1 / lato); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = aniso;
  TEX.set(M, tx); return tx;
}
/** le lamelle della tapparella */
function texLamelle() {
  if (TEX.has("_tapp")) return TEX.get("_tapp");
  const tx = new THREE.CanvasTexture(tela(64, (g, n) => { g.fillStyle = "#9aa0a8"; g.fillRect(0, 0, n, n); g.fillStyle = "rgba(30,34,42,.45)"; for (let y = 0; y < n; y += 8) g.fillRect(0, y, n, 1.5); }));
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; TEX.set("_tapp", tx); return tx;
}

/* ================= materiali (uno per tipo, condivisi) ================= */
export function materiali() {
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .9, metalness: 0, ...o });
  const M = {
    muro: std(0xe9e5de), taglio: std(0x353a45, { roughness: .8 }), bordo: std(0x2a2e37), battiscopa: std(0xf3f1ec, { roughness: .6 }),
    telaio: std(0xf4f2ee, { roughness: .55 }), anta: std(0xcdb89a, { roughness: .65 }),
    vetro: new THREE.MeshStandardMaterial({ color: 0xa9dcff, roughness: .08, metalness: .1, transparent: true, opacity: .26, depthWrite: false, side: THREE.DoubleSide }),
    tapp: new THREE.MeshStandardMaterial({ map: texLamelle(), roughness: .7, color: 0xffffff }),
    lampada: std(0x8d929c, { roughness: .4 }),
    ferro: std(0x2c3038, { roughness: .45, metalness: .55 }), muretto: std(0xe4dfd6),
    pav: {},
  };
  return M;
}
export function liberaMateriali(M) {
  for (const [k, m] of Object.entries(M)) { if (k === "pav") Object.values(m).forEach(x => x.dispose()); else m.dispose?.(); }
}
export function matPav(M, k, aniso) { const K = MOTIVI[k] ? k : "legno_chiaro"; return M.pav[K] || (M.pav[K] = new THREE.MeshStandardMaterial({ map: texPavimento(K, aniso), roughness: K === "marmo" ? .35 : K === "piastrella" || K === "lastre_grandi" ? .5 : K === "moquette" || K === "prato" || K === "terra" ? 1 : K === "ghiaia" || K === "vialetto" || K === "stampato" ? .95 : K === "cotto" || K === "pietra" || K === "autobloccanti" ? .85 : .72, metalness: 0 })); }

/* ================= scatole: geometria fatta a mano (niente librerie in più) ================= */
const V3 = (p, y) => [p[0], y, p[1]];   // [x, y] del disegno + altezza → punto 3D
class Pezzi {
  constructor() { this.pos = { s: [], t: [] }; this.nor = { s: [], t: [] }; }
  /* un quadrilatero (p0 p1 p2 p3 in giro) che guarda verso n; g = "s" lati, "t" cima */
  quad(g, p0, p1, p2, p3, n) {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const giro = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0 ? [p0, p3, p2, p1] : [p0, p1, p2, p3];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.pos[g].push(...giro[i]); this.nor[g].push(...n); }
  }
  /** una scatola lungo il segmento a→b (del disegno), larga sp, da y0 a y1 */
  scatola(a, b, sp, y0, y1, { cima = true, sotto = false, cimaS = false } = {}) {
    if (y1 - y0 < 1e-4 || G.dist(a, b) < 1e-4) return;
    const u = G.norm(G.sub(b, a)), n = G.mul(G.perp(u), sp / 2);
    const A1 = G.add(a, n), A2 = G.sub(a, n), B1 = G.add(b, n), B2 = G.sub(b, n);
    const N = q => [q[0], 0, q[1]], nn = G.norm(n);
    this.quad("s", V3(A1, y0), V3(B1, y0), V3(B1, y1), V3(A1, y1), N(nn));
    this.quad("s", V3(A2, y0), V3(B2, y0), V3(B2, y1), V3(A2, y1), N(G.mul(nn, -1)));
    this.quad("s", V3(A1, y0), V3(A2, y0), V3(A2, y1), V3(A1, y1), N(G.mul(u, -1)));
    this.quad("s", V3(B1, y0), V3(B2, y0), V3(B2, y1), V3(B1, y1), N(u));
    if (cima) this.quad(cimaS ? "s" : "t", V3(A1, y1), V3(B1, y1), V3(B2, y1), V3(A2, y1), [0, 1, 0]);   // cimaS: la cima color muro (un muretto più basso del soffitto)
    if (sotto) this.quad("s", V3(A1, y0), V3(B1, y0), V3(B2, y0), V3(A2, y0), [0, -1, 0]);
  }
  /** 0.8.39 (#45): una sbarra inclinata da (a, ya) a (b, yb) nel piano verticale lungo u, larga sp e spessa th (gli archi di ringhiere e cancelli) */
  sbarra(a, ya, b, yb, sp, th, u) {
    const ds = (b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1], dy = yb - ya, l = Math.hypot(ds, dy); if (l < 1e-4) return;
    const n = G.mul(G.perp(u), sp / 2), oy = ds / l * th / 2, op = G.mul(u, -dy / l * th / 2), nn = G.norm(n), up = [u[0] * -dy / l, ds / l, u[1] * -dy / l];
    const P = (c, s1, s2) => [c[0] + n[0] * s1 + op[0] * s2, (c === a ? ya : yb) + oy * s2, c[1] + n[1] * s1 + op[1] * s2];
    this.quad("s", P(a, 1, -1), P(b, 1, -1), P(b, 1, 1), P(a, 1, 1), [nn[0], 0, nn[1]]);
    this.quad("s", P(a, -1, -1), P(b, -1, -1), P(b, -1, 1), P(a, -1, 1), [-nn[0], 0, -nn[1]]);
    this.quad("s", P(a, 1, 1), P(b, 1, 1), P(b, -1, 1), P(a, -1, 1), up);
    this.quad("s", P(a, 1, -1), P(b, 1, -1), P(b, -1, -1), P(a, -1, -1), up.map(v => -v));
  }
  /** come scatola, ma la cima va da ya (in a) a yb (in b): i muri sotto il soffitto inclinato del sottotetto */
  scatolaInclinata(a, b, sp, y0, ya, yb) {
    if (Math.abs(ya - yb) < 1e-4) return this.scatola(a, b, sp, y0, ya);
    if (Math.max(ya, yb) - y0 < 1e-4 || G.dist(a, b) < 1e-4) return;
    if (ya < y0 || yb < y0) {   /* la cima scende sotto la base: si tiene solo il pezzo sopra */
      const k = (y0 - ya) / (yb - ya), c = G.lerp(a, b, k);
      return ya < y0 ? this.scatolaInclinata(c, b, sp, y0, y0, yb) : this.scatolaInclinata(a, c, sp, y0, ya, y0);
    }
    const L = G.dist(a, b), u = G.norm(G.sub(b, a)), n = G.mul(G.perp(u), sp / 2);
    const A1 = G.add(a, n), A2 = G.sub(a, n), B1 = G.add(b, n), B2 = G.sub(b, n);
    const N = q => [q[0], 0, q[1]], nn = G.norm(n), k = (yb - ya) / L, nl = Math.hypot(k, 1), nt = [-u[0] * k / nl, 1 / nl, -u[1] * k / nl];
    this.quad("s", V3(A1, y0), V3(B1, y0), V3(B1, yb), V3(A1, ya), N(nn));
    this.quad("s", V3(A2, y0), V3(B2, y0), V3(B2, yb), V3(A2, ya), N(G.mul(nn, -1)));
    this.quad("s", V3(A1, y0), V3(A2, y0), V3(A2, ya), V3(A1, ya), N(G.mul(u, -1)));
    this.quad("s", V3(B1, y0), V3(B2, y0), V3(B2, yb), V3(B1, yb), N(u));
    this.quad("t", V3(A1, ya), V3(B1, yb), V3(B2, yb), V3(A2, ya), nt);
  }
  /** il muro sopra un arco (0.8.20.9): punti {p (asse del muro), yb (curva sotto), yt (cima)} lungo il vano; le due facce piane
      (senza gradini), l'intradosso curvo e la cima; i fianchi li chiudono i pezzi di muro accanto */
  arcata(pts, u, sp) {
    const n = G.mul(G.perp(u), sp / 2), nn = G.norm(n), N = q => [q[0], 0, q[1]];
    for (let k = 0; k < pts.length - 1; k++) {
      const P = pts[k], Q = pts[k + 1];
      if (P.yt - P.yb < 1e-4 && Q.yt - Q.yb < 1e-4) continue;
      const P1 = G.add(P.p, n), P2 = G.sub(P.p, n), Q1 = G.add(Q.p, n), Q2 = G.sub(Q.p, n);
      this.quad("s", V3(P1, P.yb), V3(Q1, Q.yb), V3(Q1, Q.yt), V3(P1, P.yt), N(nn));
      this.quad("s", V3(P2, P.yb), V3(Q2, Q.yb), V3(Q2, Q.yt), V3(P2, P.yt), N(G.mul(nn, -1)));
      const dt = G.dist(P.p, Q.p), dy = Q.yb - P.yb, l = Math.hypot(dt, dy) || 1, nx = dy / l, ny = -dt / l;
      this.quad("s", V3(P1, P.yb), V3(Q1, Q.yb), V3(Q2, Q.yb), V3(P2, P.yb), [u[0] * nx, ny, u[1] * nx]);
      this.quad("t", V3(P1, P.yt), V3(Q1, Q.yt), V3(Q2, Q.yt), V3(P2, P.yt), [0, 1, 0]);
    }
  }
  vuoto() { return !this.pos.s.length && !this.pos.t.length; }
  /** BufferGeometry con due gruppi: 0 = lati, 1 = cima */
  geometria() {
    const g = new THREE.BufferGeometry(), ns = this.pos.s.length / 3, nt = this.pos.t.length / 3;
    g.setAttribute("position", new THREE.Float32BufferAttribute([...this.pos.s, ...this.pos.t], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([...this.nor.s, ...this.nor.t], 3));
    g.addGroup(0, ns, 0); g.addGroup(ns, nt, 1); g.computeBoundingSphere(); return g;
  }
}
const ruotaY = d => Math.atan2(-d[1], d[0]);   // la rotazione intorno a Y che porta +X sulla direzione d (del disegno)

/* ================= la casa ================= */
/**
 * Costruisce il piano P (dati.js) con le misure cfg. modo = tagliata | intera | pavimenti; ombre = muri e pavimenti fanno e prendono ombra.
 * Restituisce { gruppo, stanze: Map(id → { s, centro, B, geo (contorno per i bagliori), mesh }),
 *               muri: [{ pezzi (muro, battiscopa, telai, ante, tapparelle), est, fuori: verso l'esterno [x,y] | null }],
 *               mobili: [{ ap, ante: [{ pivot, aC, delta }], f, porta }], tapp: [{ mesh, ap, h }], sensori: [{ ap, c, porta }],
 *               B (riquadro), H (altezza dei muri), alt, libera() }.
 */
/** il buco b tagliato con i lati della stanza (pts) che lo attraversano: per ogni lato, il semipiano dalla parte della stanza (Sutherland–Hodgman) */
function tagliaBuco(b, pts) {
  const B = G.riquadro(b); let P = b.slice();
  const area2 = q => { let a = 0; for (let i = 0; i < q.length; i++) { const u = q[i], v = q[(i + 1) % q.length]; a += u[0] * v[1] - v[0] * u[1]; } return a; };
  const verso = Math.sign(area2(pts)) || 1;
  for (let i = 0; i < pts.length && P.length >= 3; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length], lo = [Math.min(a[0], c[0]), Math.min(a[1], c[1])], hi = [Math.max(a[0], c[0]), Math.max(a[1], c[1])];
    if (hi[0] < B.x0 || lo[0] > B.x1 || hi[1] < B.y0 || lo[1] > B.y1) continue;   // solo i lati che passano sopra il buco
    const lato = q => verso * ((c[0] - a[0]) * (q[1] - a[1]) - (c[1] - a[1]) * (q[0] - a[0]));   // > 0: dalla parte della stanza
    const out = [];
    for (let k = 0; k < P.length; k++) {
      const u = P[k], v = P[(k + 1) % P.length], du = lato(u), dv = lato(v);
      if (du >= 0) out.push(u);
      if ((du >= 0) !== (dv >= 0)) { const t = du / (du - dv); out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); }
    }
    P = out;
  }
  return P.length >= 3 ? P : null;
}
/* casa rialzata da terra (0.8.25): il materiale dello zoccolo (l'intonaco è quello dei muri) */
const ZOCCOLI = { pietra: [0xb7a58a, .98], mattoni: [0xa65a3f, .95] };
function matZoccolo(M, k) { if (!ZOCCOLI[k]) return M.muro; const n = "zoccolo_" + k; return M[n] || (M[n] = new THREE.MeshStandardMaterial({ color: ZOCCOLI[k][0], roughness: ZOCCOLI[k][1], metalness: 0 })); }
export function costruisci(P, cfg, modo, M, { ombre = false, aniso = 4, alt: altPiano = null, buchi = [], terreno = null, solaio = SP_PAV, soffitto = null, rialzo = 0, zoccolo = null } = {}) {
  /* rialzo (0.8.25, solo il piano terra): sotto le stanze al chiuso e i terrazzi il pieno fino a terra (lo zoccolo), i muri esterni scendono
     fino a terra, le stanze «giardino» e il terreno stanno giù, a −rialzo */
  const Mz = rialzo > 0 ? matZoccolo(M, zoccolo) : null, flush = !zoccolo || !ZOCCOLI[zoccolo];
  /* con il solaio vero (tutti i piani: piani sopra il primo) i muri scendono fino a sotto il solaio: la facciata è continua, senza la fascia scura */
  const giuMuri = solaio > SP_PAV ? solaio : 0;
  const gruppo = new THREE.Group(), alt = altPiano || +cfg.alt || 2.7, H = altezzaMuri(modo, alt);
  /* sottotetto (0.8.20.3): i muri finiscono sotto il soffitto inclinato; Hp(p) = quanto può salire un muro nel punto p */
  const Hp = soffitto ? p => Math.min(H, soffitto(p)) : () => H;
  const geos = [], mats = [], tieni = g => (geos.push(g), g);
  const stanze = new Map(), muriOut = [], mobili = [], tapp = [];
  const R = P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.area(s.pts) > .05 && !G.siIncrocia(s.pts));
  const Rin = R.filter(s => !G.fuoriDi(s));
  const dentroStanza = p => Rin.some(s => G.dentro(p, s.pts));

  /* ---------- pavimenti (con il buco dove arriva una scala dal piano di sotto, se cade tutto dentro la stanza) ---------- */
  const fori = [];
  /* 0.8.29.3: le zone all'aperto col loro contorno vero (lati curvi) e le zone dentro altre zone (l'aiuola nel piazzale): quella grande ha il buco */
  const PC = new Map(R.map(s => [s.id, G.puntiCurvi(s)])), Rf = R.filter(s => G.fuoriDi(s)), ZD = G.zoneDentro(R);
  const dentroZona = (o, s) => o !== s && G.area(PC.get(o.id)) < G.area(PC.get(s.id)) - 1e-6 && PC.get(o.id).every(p => G.dentro(p, PC.get(s.id)) && G.spazioIntorno(p, PC.get(s.id)) > .005);
  const sopraZona = (o, s) => o !== s && G.area(PC.get(o.id)) < G.area(PC.get(s.id)) - 1e-6 && G.dentro(G.puntoEtichetta(PC.get(o.id)), PC.get(s.id));
  for (const s of R) {
    const pc = PC.get(s.id), sh = new THREE.Shape(pc.map(p => new THREE.Vector2(p[0], -p[1])));
    for (const h of ZD.get(s.id) || []) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], -p[1]))));
    /* dentro un'altra ma toccando il bordo (niente buco): 5 mm più su, così non sfarfalla */
    const su = G.fuoriDi(s) && Rf.some(o => sopraZona(s, o) && !dentroZona(s, o)) ? .005 : 0;
    for (const b of buchi) {
      let f = b.every(p => G.dentro(p, s.pts)) && !s.pts.some(p => G.dentro(p, b)) ? b : null;
      /* 0.8.23.2: una scala che arriva in parte fuori dalla stanza (sotto una falda o oltre un muro arretrato): il buco è la parte che sta
         dentro, tagliata sui lati della stanza che la attraversano; la scala si vede lo stesso */
      if (!f && b.some(p => G.dentro(p, s.pts))) { const c = tagliaBuco(b, s.pts); if (c && G.area(c) > .3 && c.every(p => G.dentro(p, s.pts) || G.spazioIntorno(p, s.pts) < .02)) f = c; }
      if (f) { sh.holes.push(new THREE.Path(f.map(p => new THREE.Vector2(p[0], -p[1])))); if (f !== b) b.taglio = f; fori.push(b); }
    }
    const giardino = s.fuori === "giardino", sotto = rialzo > 0 && !giardino ? Math.max(solaio, rialzo + .05) : solaio, giu = rialzo > 0 && giardino ? rialzo : 0;
    const g = tieni(new THREE.ExtrudeGeometry(sh, { depth: sotto, bevelEnabled: false, curveSegments: 1 }));
    giraMotivo(g, s.pavDir); g.rotateX(-Math.PI / 2); g.translate(0, -sotto - giu + su, 0);
    const m = new THREE.Mesh(g, [matPav(M, s.pav, aniso), Mz && !giardino ? Mz : giuMuri && !G.fuoriDi(s) ? M.muro : M.bordo]); m.receiveShadow = ombre; m.castShadow = ombre && !!Mz && !giardino; m.userData = { stanza: s.id };
    gruppo.add(m);
    const geo = tieni(new THREE.ShapeGeometry(sh)); geo.rotateX(-Math.PI / 2); if (giu || su) geo.translate(0, -giu + su, 0);
    stanze.set(s.id, { s, centro: G.puntoEtichetta(pc), B: G.riquadro(pc), geo, mesh: m });
    /* 🌴 0.8.29.3: il cordolo intorno alla zona (aiuole, piazzali): alto 8 cm, largo 8, in cemento, dentro il bordo; niente contro la casa */
    if (G.fuoriDi(s) && s.cordolo && modo !== "pavimenti") {
      const cz = new Pezzi(), sg = G.areaSegno(pc) > 0 ? 1 : -1, y0 = -giu + su;
      for (const [a, b] of G.lati(pc)) {
        const L = G.dist(a, b); if (L < .01) continue;
        const u = G.mul(G.sub(b, a), 1 / L), nin = G.mul(G.perp(u), sg), mz = G.lerp(a, b, .5);
        if (dentroStanza(G.add(mz, G.mul(nin, -.12)))) continue;
        const d = G.mul(nin, CORDOLO.w / 2); cz.scatola(G.sub(G.add(a, d), G.mul(u, .004)), G.add(G.add(b, d), G.mul(u, .004)), CORDOLO.w, y0 - .02, y0 + CORDOLO.h);
      }
      if (!cz.vuoto()) { const mc = new THREE.Mesh(tieni(cz.geometria()), [M.cordolo || (M.cordolo = new THREE.MeshStandardMaterial({ color: 0xbcb8b0, roughness: .92 })), M.cordolo]); mc.castShadow = ombre; mc.receiveShadow = ombre; gruppo.add(mc); }
    }
  }

  /* ---------- muri con i buchi ---------- */
  const { muri } = G.muri(P, cfg), pos = G.aperturePosate(P, muri);
  const vani = new Map(); for (const x of pos) if (!x.orfana) (vani.get(x.w.m) || vani.set(x.w.m, []).get(x.w.m)).push(x);
  for (const m of muri) {
    const L = G.dist(m.a, m.b); if (L < .01) continue;
    if (m.par) { parapetto(m, L); continue; }
    const u = G.mul(G.sub(m.b, m.a), 1 / L), n = G.perp(u), at = t => G.add(m.a, G.mul(u, t));
    /* da che parte ci sono le stanze (per il battiscopa e per capire qual è il «fuori» dei muri esterni: un terrazzo è fuori) */
    const mezzo = at(L / 2), lato = s => dentroStanza(G.add(mezzo, G.mul(n, s * (m.sp / 2 + .2))));
    const l1 = lato(1), l2 = lato(-1), fuori = l1 && !l2 ? G.mul(n, -1) : l2 && !l1 ? n : null;
    const pz = new Pezzi(), bs = new Pezzi(), telai = new Pezzi(), extra = [], vfe = new Pezzi(), vvt = new Pezzi();   // vfe, vvt: telaio e vetri delle verande   // extra: ante e tapparelle di questo muro (sbiadiscono con lui)
    const buchi = (vani.get(m) || []).map(x => ({ x, t0: x.t0, t1: x.t1 })).sort((a, b) => a.t0 - b.t0);
    let t = 0;
    if (m.fin) m.mfin = matZoccolo(M, m.fin);   // 0.8.28.3: muretto in pietra o mattoni
    const capH = y => m.alt ? Math.min(y, m.alt) : y;   // l'altezza scelta per questo muro (0.8.20.12): mai più del soffitto o del tetto
    const pieno = (t0, t1, y0, y1, ea, eb, conBs) => {
      const a = G.sub(at(t0), G.mul(u, ea)), b = G.add(at(t1), G.mul(u, eb)), yb = y0 === 0 && modo !== "pavimenti" ? -giuMuri : y0;
      if (m.vetrata && modo !== "pavimenti") {   /* veranda (0.8.20.10): profili sotto e sopra, montanti ogni metro circa, il vetro in mezzo */
        const top = capH(Math.min(y1, soffitto ? Math.min(Hp(a), Hp(b)) : y1)), LL = G.dist(a, b); if (top - y0 < .01 || LL < .01) return;
        if (y0 === 0) vfe.scatola(a, b, m.sp, yb, Math.min(top, .07));
        if (y1 >= H - 1e-6) vfe.scatola(a, b, m.sp, Math.max(y0, top - .06), top);
        const k = Math.max(1, Math.ceil(LL / 1.1));
        for (let i = 0; i <= k; i++) { const c = G.lerp(a, b, i / k), d = G.mul(u, .025); vfe.scatola(G.sub(c, d), G.add(c, d), m.sp, y0, top); }
        vvt.scatola(a, b, .02, Math.max(y0, y0 === 0 ? .07 : y0), top);
        return;
      }
      if (soffitto && y1 >= H - 1e-6) {   /* fino al soffitto: a pezzi di al più 25 cm, la cima segue la falda */
        const LL = G.dist(a, b), n = Math.max(1, Math.ceil(LL / .25));
        for (let i = 0; i < n; i++) { const p = G.lerp(a, b, i / n), q = G.lerp(a, b, (i + 1) / n); pz.scatolaInclinata(p, q, m.sp, yb, capH(Hp(p)), capH(Hp(q))); }
      } else pz.scatola(a, b, m.sp, yb, capH(y1), { cimaS: !!m.alt && m.alt < y1 - 1e-6 });
      if (conBs && y0 === 0 && modo !== "pavimenti") for (const s of [1, -1]) if (s === 1 ? l1 : l2) {
        const off = G.mul(n, s * (m.sp / 2 + .006)); bs.scatola(G.add(a, off), G.add(b, off), .012, 0, Math.min(.08, y1));
      }
    };
    for (const h of [...buchi, { t0: L, t1: L }]) {
      if (h.t0 - t > .002) pieno(t, h.t0, 0, H, t === 0 ? m.ea : 0, h.t0 >= L - 1e-6 ? m.eb : 0, true);
      if (h.x) {
        const ap = h.x.ap, arco = ap.tipo === "arco", dav = ap.tipo === "finestra" ? Math.max(0, +ap.dav || 0) : 0, alto0 = dav + (+ap.h || H_AP[ap.tipo] || 1.4);
        /* sotto il soffitto inclinato una porta o una finestra troppo alta si ferma 8 cm sotto il soffitto */
        const Hv = Math.min(Hp(at(h.t0)), Hp(at(h.t1))), alto1 = soffitto ? Math.min(alto0, Math.max(dav + .3, Hv - .08)) : alto0, alto = VARCHI.includes(ap.tipo) ? Math.min(alto1, H) : capH(alto1);   // in un muretto più basso la porta si ferma lì
        if (dav > 0) pieno(h.t0, h.t1, 0, Math.min(dav, H), 0, 0, true);   // sotto la finestra
        if (arco && ap.arco !== "dritto") {   /* arco in muratura (0.8.20.9): il muro sopra a fette sottili, con la curva sotto */
          const w = h.t1 - h.t0, rise = Math.max(.05, Math.min(ap.arco === "ribassato" ? w / 6 : w / 2, alto - 1.5)), imp = alto - rise, N = 32;
          /* tutto sesto: mezzo cerchio (ellisse se il vano è più largo dell'altezza che resta); ribassato: un arco di cerchio più piatto */
          const R = (w * w / 4 + rise * rise) / (2 * rise), yA = q => ap.arco === "ribassato" ? imp + rise - R + Math.sqrt(Math.max(0, R * R - ((q - .5) * w) ** 2)) : imp + rise * Math.sqrt(Math.max(0, 1 - (2 * q - 1) ** 2));
          const pts = []; for (let k = 0; k <= N; k++) { const tt = h.t0 + w * k / N, top = capH(Math.min(H, Hp(at(tt)))); pts.push({ p: at(tt), yt: top, yb: Math.min(top, yA(k / N)) }); }
          pz.arcata(pts, u, m.sp);
        } else if (alto < capH(H) - 1e-3) pieno(h.t0, h.t1, alto, H, 0, 0, false);       // architrave (in un muretto più basso del cancello: niente)
        if (modo !== "pavimenti" && !arco) apertura(h.x, m, u, n, dav, alto, fuori, telai, extra);
      }
      t = Math.max(t, h.t1);
    }
    const pezzi = [], pezzi0 = pezzi;
    /* lo zoccolo sotto i muri esterni della casa rialzata, da terra al pavimento (0.8.25): a filo con l'intonaco, un po' in fuori se è pietra o mattoni */
    if (Mz && m.est) { const zc = new Pezzi(), a = G.sub(m.a, G.mul(u, m.ea || 0)), b = G.add(m.b, G.mul(u, m.eb || 0));
      zc.scatola(a, b, m.sp + (flush ? 0 : .04), -rialzo - .05, -giuMuri || 0, { cima: !flush });   /* 5 cm sotto terra: niente fessura sul prato */ const mz = new THREE.Mesh(tieni(zc.geometria()), [Mz, Mz]); mz.castShadow = ombre; mz.receiveShadow = ombre; pezzi.push(mz); }
    /* 0.8.28.3, recinzione: sopra il muretto una ringhiera, una grata o una siepe, solo dove non ci sono cancelli */
    if (m.sopra && m.alt && modo !== "pavimenti") {
      const y0 = m.alt, sh = m.sh || (m.sopra === "siepe" ? .6 : .9), y1 = y0 + sh, fe = new Pezzi(), Mf = ferroDi(M, m.sc), liberi = [];
      let tt = 0; for (const h of buchi) { if (h.t0 - tt > .05) liberi.push([tt, h.t0 - (h.x && ["cancello", "pedonale"].includes(h.x.ap.tipo) ? .3 : 0)]); tt = Math.max(tt, h.t1 + (h.x && ["cancello", "pedonale"].includes(h.x.ap.tipo) ? .3 : 0)); }
      if (L - tt > .05) liberi.push([tt, L]);
      for (const [s0, s1] of liberi) { const p = at(s0), q = at(s1), l = s1 - s0; if (l < .05) continue;
        if (m.sopra === "siepe") { const sp2 = new Pezzi(); sp2.scatola(p, q, m.sp + .12, y0, y1); const ms = new THREE.Mesh(tieni(sp2.geometria()), [M.siepeTop || (M.siepeTop = new THREE.MeshStandardMaterial({ color: 0x3f6a34, roughness: 1 })), M.siepeTop]); ms.castShadow = ombre; pezzi0.push(ms); continue; }
        if (m.sopra === "archi") { const uu = G.norm(G.sub(q, p)); fe.scatola(p, q, .045, y1 - .04, y1); fe.scatola(p, q, .03, y0 + .02, y0 + .05); ringhieraArchi(fe, p, q, uu, y0 + .05, y1, { cor: .04 }); continue; }   // 0.8.39
        fe.scatola(p, q, .045, y1 - .04, y1); fe.scatola(p, q, .03, y0 + .02, y0 + .05); if (m.sopra === "grata") fe.scatola(p, q, .02, (y0 + y1) / 2 - .015, (y0 + y1) / 2 + .015);
        const k = Math.max(2, Math.round(l / (m.sopra === "grata" ? .1 : .13)));
        for (let i = 0; i <= k; i++) { const c = at(s0 + l * i / k), w = i === 0 || i === k ? .02 : .008; fe.scatola(G.sub(c, G.mul(u, w)), G.add(c, G.mul(u, w)), .016, y0, y1 - .04); }
      }
      if (!fe.vuoto()) { const mf = new THREE.Mesh(tieni(fe.geometria()), [Mf, Mf]); mf.castShadow = ombre; pezzi0.push(mf); }
    }
    if (!pz.vuoto()) { const mesh = new THREE.Mesh(tieni(pz.geometria()), [m.mfin || M.muro, m.mfin || M.taglio]); mesh.castShadow = ombre && modo !== "pavimenti"; mesh.receiveShadow = ombre; pezzi.push(mesh); }
    if (!bs.vuoto()) pezzi.push(new THREE.Mesh(tieni(bs.geometria()), [M.battiscopa, M.battiscopa]));
    if (!vfe.vuoto()) { const mf = new THREE.Mesh(tieni(vfe.geometria()), [M.ferro, M.taglio]); mf.castShadow = ombre; pezzi.push(mf); }
    if (!vvt.vuoto()) pezzi.push(new THREE.Mesh(tieni(vvt.geometria()), [M.vetro, M.vetro]));
    if (!telai.vuoto()) { const mt = new THREE.Mesh(tieni(telai.geometria()), [M.telaio, M.telaio]); mt.castShadow = ombre; pezzi.push(mt); }
    pezzi.forEach(x => gruppo.add(x));
    if (pezzi.length) muriOut.push({ pezzi: [...pezzi, ...extra], est: m.est, fuori });
  }
  /* i sensori delle porte e delle finestre (anche senza muri, in «Solo pavimenti»): per le icone arancioni */
  const sensori = pos.filter(x => !x.orfana && x.ap.ent && x.ap.tipo !== "arco" && !(VARCHI.includes(x.ap.tipo) && (x.ap.cmd || x.ap.ent.startsWith("cover.")))).map(x => ({ ap: x.ap, c: x.c, porta: x.ap.tipo === "porta" || x.ap.tipo === "scorrevole" }));

  /* ---------- porte, finestre, tapparelle ---------- */
  function apertura(x, m, u, n, dav, alto, fuori, telai, extra) {
    const ap = x.ap, y1 = Math.min(alto, H), cA = G.add(m.a, G.mul(u, x.t0)), cB = G.add(m.a, G.mul(u, x.t1)), w = x.t1 - x.t0;
    if (y1 - dav < .05) return;
    if (VARCHI.includes(ap.tipo)) return varco(ap, m, u, n, cA, cB, w, y1, fuori, telai, extra);
    /* stipiti, traverso e davanzale */
    telai.scatola(cA, G.add(cA, G.mul(u, TELAIO)), m.sp + .02, dav, y1);
    telai.scatola(G.sub(cB, G.mul(u, TELAIO)), cB, m.sp + .02, dav, y1);
    if (alto <= H) telai.scatola(cA, cB, m.sp + .02, alto - TELAIO, alto);
    if (dav > 0) { const fx = fuori ? G.mul(fuori, .03) : [0, 0]; telai.scatola(G.add(cA, fx), G.add(cB, fx), m.sp + .06, dav - .03, dav + .02); }
    if (ap.tipo === "scorrevole") return scorrevole(ap, m, u, n, cA, cB, w, alto, extra);
    /* le ante: la porta una, le finestre due se sono larghe; girano intorno al cardine verso la parte giusta (come nella pianta) */
    const vers = (ap.verso || 1) >= 0 ? 1 : -1, apre = G.mul(n, vers), luce = w - 2 * TELAIO, hh = Math.max(.05, Math.min(alto - TELAIO, H) - dav - (dav > 0 ? .02 : .01));
    /* 0.8.39 (#45): ap.ante = 1 o 2 (assente: automatico, una fino a 90 cm); con un'anta il cardine dalla parte di «cern» (di partenza a sinistra, come prima) */
    const porta = ap.tipo === "porta", nAnte = porta ? 1 : ap.ante === 1 || ap.ante === 2 ? ap.ante : w > .9 ? 2 : 1;
    const cardini = porta ? [(ap.cern || 1) >= 0 ? [cB, -1] : [cA, 1]] : nAnte === 2 ? [[cA, 1], [cB, -1]] : [(ap.cern || 1) >= 0 ? [cA, 1] : [cB, -1]];
    const lw = luce / nAnte, ante = [];
    for (const [c0, s] of cardini) {
      const Hc = G.add(c0, G.mul(u, s * TELAIO)), dirC = G.mul(u, s), pivot = new THREE.Group();
      pivot.position.set(Hc[0], dav + (dav > 0 ? .02 : .005), Hc[1]);
      const sp = porta ? .04 : .03, box = tieni(new THREE.BoxGeometry(lw, hh, sp)); box.translate(lw / 2, hh / 2, 0);
      const anta = new THREE.Mesh(box, porta ? M.anta : M.vetro); anta.castShadow = ombre && porta; pivot.add(anta); extra.push(anta);
      if (!porta) {   /* il telaio dell'anta della finestra: quattro listelli sottili */
        const tg = new Pezzi(), q = .035;
        tg.scatola([0, 0], [lw, 0], sp + .01, 0, q); tg.scatola([0, 0], [lw, 0], sp + .01, hh - q, hh);
        tg.scatola([0, 0], [q, 0], sp + .01, 0, hh); tg.scatola([lw - q, 0], [lw, 0], sp + .01, 0, hh);
        const mt = new THREE.Mesh(tieni(tg.geometria()), [M.telaio, M.telaio]); pivot.add(mt); extra.push(mt);
      }
      const aC = ruotaY(dirC), aO = ruotaY(apre); let delta = aO - aC; while (delta > Math.PI) delta -= 2 * Math.PI; while (delta < -Math.PI) delta += 2 * Math.PI;
      pivot.rotation.y = aC; gruppo.add(pivot); ante.push({ pivot, aC, delta: delta * (porta ? 1 : .8) });
    }
    mobili.push({ ap, ante, f: -1, porta });
    /* tapparella collegata: dalla parte di fuori, scende dall'alto */
    if (ap.tap && !porta) {
      const fx = fuori ? G.mul(fuori, m.sp / 2 + .02) : [0, 0], cc = G.add(G.lerp(cA, cB, .5), fx), tw = w - .02, top = Math.min(alto, H);
      const geo = tieni(new THREE.BoxGeometry(tw, 1, .03)); geo.translate(0, -.5, 0);
      /* materiale suo: le lamelle restano alte 8 cm mentre la tapparella scende (vista3d.js cambia map.repeat) */
      const mat = M.tapp.clone(); mat.map = M.tapp.map.clone(); mat.map.needsUpdate = true; mats.push(mat);
      const ms = new THREE.Mesh(geo, mat); ms.position.set(cc[0], top, cc[1]); ms.rotation.y = ruotaY(u); ms.castShadow = ombre;
      ms.visible = false; gruppo.add(ms); extra.push(ms);
      tapp.push({ mesh: ms, ap, h: Math.max(.05, top - dav) });
    }
  }

  /* ---------- 0.8.28.3: porta del garage, cancello carraio, cancelletto pedonale ----------
     Il garage sta nel vano, a filo della faccia di fuori; si apre come quello vero (vista3d.js → apriAnte): la sezionale e la serranda salgono,
     la basculante si ribalta in fuori e in su. I cancelli hanno due pilastri e ante a bacchette: a battente girano verso «verso», scorrevoli corrono lungo il muro. */
  function varco(ap, m, u, n, cA, cB, w, hh, fuori, telai, extra) {
    const Mc = matVarco(M, ap.col), c = G.lerp(cA, cB, .5), vers = (ap.verso || 1) >= 0 ? 1 : -1, out = fuori || G.mul(n, -vers);
    const mesh = (pz, mat) => { const ms = new THREE.Mesh(tieni(pz.geometria()), [mat, mat]); ms.castShadow = ombre; return ms; };
    if (ap.tipo === "garage") {
      const st = ["serranda", "basculante"].includes(ap.stile) ? ap.stile : "sezionale";
      telai.scatola(cA, G.add(cA, G.mul(u, TELAIO)), m.sp + .02, 0, hh); telai.scatola(G.sub(cB, G.mul(u, TELAIO)), cB, m.sp + .02, 0, hh);
      const lw = w - 2 * TELAIO + .02, cc = G.add(c, G.mul(out, Math.max(0, m.sp / 2 - .06))), g = new THREE.Group(), pv = new THREE.Group();
      const th = ruotaY(u); g.rotation.y = th; g.position.set(cc[0], hh, cc[1]); g.add(pv);
      const sOut = Math.sign(out[0] * Math.sin(th) + out[1] * Math.cos(th)) || 1, x0 = -lw / 2, x1 = lw / 2, pz = new Pezzi();
      if (st === "sezionale") { const k = Math.max(3, Math.round(hh / .55)), q = hh / k;
        for (let i = 0; i < k; i++) { const y0 = -hh + i * q; pz.scatola([x0, 0], [x1, 0], .045, y0 + .006, y0 + q - .006);
          pz.scatola([x0 + .02, sOut * .024], [x1 - .02, sOut * .024], .006, y0 + q * .48, y0 + q * .52); } }   // la scanalatura in mezzo al pannello
      else if (st === "serranda") { for (let y = -hh; y < -.005; y += .075) pz.scatola([x0, 0], [x1, 0], .025, y + .004, Math.min(0, y + .071));
        const cs = new Pezzi(), co = G.add(c, G.mul(out, m.sp / 2 + .13)); cs.scatola(G.sub(co, G.mul(u, lw / 2 + .06)), G.add(co, G.mul(u, lw / 2 + .06)), .26, hh, Math.min(H, hh + .26));
        const mcs = mesh(cs, Mc); gruppo.add(mcs); extra.push(mcs); }   // il cassonetto fuori, sopra il vano
      else { pz.scatola([x0, 0], [x1, 0], .04, -hh + .01, -.005);
        for (let x = x0 + .12; x < x1 - .06; x += .16) pz.scatola([x, sOut * .025], [x + .03, sOut * .025], .012, -hh + .05, -.05);
        pz.scatola([-.12, sOut * .035], [.12, sOut * .035], .02, -hh + .95, -hh + 1.0); }   // la maniglia
      const ms = mesh(pz, Mc); pv.add(ms); gruppo.add(g); extra.push(ms);
      mobili.push({ ap, ante: [], f: -1, porta: true, garage: { pv, st, sOut }, c, yt: hh });
      return;
    }
    /* cancelli: i pilastri (30 × 30, poco più alti dell'anta e del muretto) */
    const top = Math.max(hh, m.alt || 0) + .1, sq = Math.max(.3, m.sp + .06), pil = new Pezzi();
    pil.scatola(G.sub(cA, G.mul(u, .3)), cA, sq, -.02, top); pil.scatola(cB, G.add(cB, G.mul(u, .3)), sq, -.02, top);
    pil.scatola(G.sub(cA, G.mul(u, .32)), G.add(cA, G.mul(u, .02)), sq + .04, top, top + .05); pil.scatola(G.sub(cB, G.mul(u, .02)), G.add(cB, G.mul(u, .32)), sq + .04, top, top + .05);
    const mp = new THREE.Mesh(tieni(pil.geometria()), [m.mfin || M.muro, m.mfin || M.muro]); mp.castShadow = ombre; gruppo.add(mp); extra.push(mp);
    const hA = hh - .06;
    /* un'anta a bacchette larga lw (da 0 a lw lungo x), alta hA */
    /* 0.8.39 (#45): il disegno dell'anta: a bacchette (come prima), ad archi tondi in cima, piena (lamiera) */
    const motivo = ["archi", "pieno"].includes(ap.motivo) ? ap.motivo : "bacchette";
    const anta = lw => { const p = new Pezzi();
      p.scatola([0, 0], [lw, 0], .05, .06, .12); p.scatola([0, 0], [lw, 0], .05, hA - .07, hA);
      p.scatola([0, 0], [.05, 0], .05, .06, hA); p.scatola([lw - .05, 0], [lw, 0], .05, .06, hA);
      if (motivo === "pieno") { p.scatola([.05, 0], [lw - .05, 0], .02, .12, hA - .07); for (let y = .3; y < hA - .15; y += .25) p.scatola([.07, 0], [lw - .07, 0], .028, y, y + .012); }
      else if (motivo === "archi") ringhieraArchi(p, [.05, 0], [lw - .05, 0], [1, 0], .12, hA - .07, { sp: .022, bar: .011, cor: 0 });
      else { p.scatola([0, 0], [lw, 0], .03, hA * .55, hA * .55 + .04); const k = Math.max(2, Math.round(lw / .12)); for (let i = 1; i < k; i++) { const x = lw * i / k; p.scatola([x - .011, 0], [x + .011, 0], .022, .12, hA - .07); } }
      return mesh(p, Mc); };
    if (ap.tipo === "cancello" && ap.stile === "scorrevole") {
      const s = (ap.cern || 1) >= 0 ? 1 : -1, cc = G.add(c, G.mul(out, -(m.sp / 2 + .06))), g = new THREE.Group();
      g.rotation.y = ruotaY(u); g.position.set(cc[0], 0, cc[1]);
      const ms = anta(w + .1); ms.position.x = -(w + .1) / 2; g.add(ms); gruppo.add(g); extra.push(ms);
      const rb = new Pezzi(), r0 = G.add(cc, G.mul(u, -s * w / 2)), r1 = G.add(cc, G.mul(u, s * (w * 1.5 + .1))); rb.scatola(r0, r1, .05, -.01, .03);
      const mr = mesh(rb, M.ferro); gruppo.add(mr); extra.push(mr);
      const da = new THREE.Vector3(cc[0], 0, cc[1]), a = new THREE.Vector3(cc[0] + u[0] * s * w, 0, cc[1] + u[1] * s * w);
      mobili.push({ ap, ante: [], f: -1, porta: true, scorre: { g, da, a }, c, yt: hh });
      return;
    }
    const apre = G.mul(n, vers), due = ap.tipo === "cancello", cardini = due ? [[cA, 1], [cB, -1]] : [(ap.cern || 1) >= 0 ? [cB, -1] : [cA, 1]];
    const lw = (w - .02) / cardini.length, ante = [];
    for (const [c0, sg] of cardini) {
      const dirC = G.mul(u, sg), pivot = new THREE.Group(); pivot.position.set(c0[0], .02, c0[1]);
      const ms = anta(lw); pivot.add(ms); extra.push(ms);
      const aC = ruotaY(dirC), aO = ruotaY(apre); let delta = aO - aC; while (delta > Math.PI) delta -= 2 * Math.PI; while (delta < -Math.PI) delta += 2 * Math.PI;
      pivot.rotation.y = aC; gruppo.add(pivot); ante.push({ pivot, aC, delta });
    }
    mobili.push({ ap, ante, f: -1, porta: true, c, yt: hh });
  }

  /* porta scorrevole (0.8.20.9): un'anta di legno o di vetro sulla faccia del muro (dalla parte «verso»), con il binario sopra;
     aperta scorre lungo il muro verso «cern» (vista3d.js → apriAnte la sposta) */
  function scorrevole(ap, m, u, n, cA, cB, w, alto, extra) {
    const vers = (ap.verso || 1) >= 0 ? 1 : -1, s = (ap.cern || 1) >= 0 ? 1 : -1, c = G.add(G.lerp(cA, cB, .5), G.mul(n, vers * (m.sp / 2 + .03)));
    const pw = w + .06, ph = Math.max(.3, Math.min(alto + .02, H)), vetro = ap.mat === "vetro", g = new THREE.Group();
    g.rotation.y = ruotaY(u); g.position.set(c[0], 0, c[1]);
    const box = tieni(new THREE.BoxGeometry(pw, ph - .01, vetro ? .012 : .035)); box.translate(0, (ph - .01) / 2 + .005, 0);
    const anta = new THREE.Mesh(box, vetro ? M.vetro : M.anta); anta.castShadow = ombre && !vetro; g.add(anta); extra.push(anta);
    const tg = new Pezzi(), q = vetro ? .03 : .012;
    if (vetro) { tg.scatola([-pw / 2, 0], [pw / 2, 0], .03, 0, q); tg.scatola([-pw / 2, 0], [pw / 2, 0], .03, ph - q, ph); tg.scatola([-pw / 2, 0], [-pw / 2 + q, 0], .03, 0, ph); tg.scatola([pw / 2 - q, 0], [pw / 2, 0], .03, 0, ph); }
    tg.scatola([pw / 2 * -s - .02 * s, 0], [pw / 2 * -s + .02 * s, 0], .045, ph * .42, ph * .58);   // la maniglia a incasso, sul bordo che si tira
    const mt = new THREE.Mesh(tieni(tg.geometria()), [M.ferro, M.ferro]); g.add(mt); extra.push(mt);
    gruppo.add(g);
    /* il binario sopra, fermo, lungo quanto la corsa */
    const rb = new Pezzi(), r0 = G.add(c, G.mul(u, -s * pw / 2)), r1 = G.add(c, G.mul(u, s * (w * .95 + pw / 2)));
    rb.scatola(r0, r1, .05, Math.min(ph, H - .01), Math.min(ph + .05, H)); const mr = new THREE.Mesh(tieni(rb.geometria()), [M.ferro, M.ferro]); gruppo.add(mr); extra.push(mr);
    const da = new THREE.Vector3(c[0], 0, c[1]), a = new THREE.Vector3(c[0] + u[0] * s * w * .95, 0, c[1] + u[1] * s * w * .95);
    mobili.push({ ap, ante: [], f: -1, porta: true, scorre: { g, da, a } });
  }

  /* ---------- parapetti dei terrazzi: ringhiera (montanti sottili e corrimano), muretto o vetro; alti 1 m (anche con i muri tagliati) ---------- */
  function parapetto(m, L) {
    const hp = modo === "pavimenti" ? .04 : Math.min(m.ph ?? G.PARAPETTO.h, alt), u = G.mul(G.sub(m.b, m.a), 1 / L);
    const a = G.sub(m.a, G.mul(u, m.ea)), b = G.add(m.b, G.mul(u, m.eb)), pezzi = [], LL = G.dist(a, b), fe = new Pezzi(), mu = new Pezzi(), Mf = ferroDi(M, m.pc);
    const muretto = (p, q, y0, y1) => mu.scatola(p, q, m.sp, y0, y1);
    /* la ringhiera tra p e q, da y0 a y1: corrimano, traverso basso e montanti (ogni tanto uno più grosso) */
    const ringhiera = (p, q, y0, y1) => { const l = G.dist(p, q); if (l < .05) return;
      fe.scatola(p, q, .05, y1 - .045, y1); fe.scatola(p, q, .03, y0 + .07, y0 + .1);
      const k = Math.max(2, Math.round(l / .11));
      for (let i = 0; i <= k; i++) { const c = G.add(p, G.mul(u, l * i / k)), grosso = i % 12 === 0 || i === k, w = grosso ? .022 : .009;
        fe.scatola(G.sub(c, G.mul(u, w)), G.add(c, G.mul(u, w)), grosso ? .04 : .018, grosso ? y0 : y0 + .1, y1 - .045); } };
    if (m.par === "archi" && modo !== "pavimenti") { fe.scatola(a, b, .05, hp - .045, hp); fe.scatola(a, b, .03, .07, .1); ringhieraArchi(fe, a, b, u, .1, hp, { sp: .018 }); }   // 0.8.39 (#45)
    else if (m.par === "muretto" || modo === "pavimenti") muretto(a, b, 0, hp);
    else if (m.par === "zoccolo") { const hz = Math.min(.45, hp * .45); muretto(a, b, 0, hz); ringhiera(a, b, hz, hp); }
    else if (m.par === "misto") {   /* i muretti ai due lati (un quarto ciascuno, da 30 cm a 1,20 m) e la ringhiera in mezzo */
      const e = Math.max(.3, Math.min(1.2, LL * .25));
      if (LL < 2 * e + .4) muretto(a, b, 0, hp);
      else { const p1 = G.add(a, G.mul(u, e)), p2 = G.sub(b, G.mul(u, e)); muretto(a, p1, 0, hp); muretto(p2, b, 0, hp); ringhiera(p1, p2, 0, hp - .02); }
    } else if (m.par === "vetro") {
      fe.scatola(a, b, .05, hp - .045, hp);
      for (const t of [0, LL]) { const c = G.add(a, G.mul(u, Math.min(LL - .02, Math.max(.02, t)))); fe.scatola(G.sub(c, G.mul(u, .02)), G.add(c, G.mul(u, .02)), .04, 0, hp); }
      const vt = new Pezzi(); vt.scatola(a, b, .02, .04, hp - .045); pezzi.push(new THREE.Mesh(tieni(vt.geometria()), [M.vetro, M.vetro]));
    } else ringhiera(a, b, 0, hp);
    if (!mu.vuoto()) pezzi.push(new THREE.Mesh(tieni(mu.geometria()), [M.muretto, M.muretto]));
    if (!fe.vuoto()) { const mf = new THREE.Mesh(tieni(fe.geometria()), [Mf, Mf]); mf.castShadow = ombre; pezzi.unshift(mf); }
    pezzi.forEach(x => { x.receiveShadow = ombre; gruppo.add(x); });
    muriOut.push({ pezzi, est: true, fuori: null, par: true });
  }

  /* ---------- il terreno intorno alla casa (facoltativo, solo al piano terra): prato o cortile, un po' più grande della casa ---------- */
  const tutti = [...R.flatMap(s => PC.get(s.id)), ...P.muri.flatMap(m => [m.a, m.b])];
  const B = tutti.length ? G.riquadro(tutti) : { x0: 0, y0: 0, x1: 8, y1: 6 };
  if (terreno && tutti.length) {
    const mg = 3.5, x0 = B.x0 - mg, x1 = B.x1 + mg, y0 = B.y0 - mg, y1 = B.y1 + mg, rr = 1.2, sh = new THREE.Shape();
    sh.moveTo(x0 + rr, -y0); sh.lineTo(x1 - rr, -y0); sh.quadraticCurveTo(x1, -y0, x1, -y0 - rr); sh.lineTo(x1, -y1 + rr); sh.quadraticCurveTo(x1, -y1, x1 - rr, -y1);
    sh.lineTo(x0 + rr, -y1); sh.quadraticCurveTo(x0, -y1, x0, -y1 + rr); sh.lineTo(x0, -y0 - rr); sh.quadraticCurveTo(x0, -y0, x0 + rr, -y0);
    const g = tieni(new THREE.ExtrudeGeometry(sh, { depth: .14, bevelEnabled: false, curveSegments: 6 })); g.rotateX(-Math.PI / 2); g.translate(0, rialzo > 0 ? -rialzo - .155 : -SP_PAV - .155, 0);   // con il rialzo il prato sta appena sotto lo zoccolo (0.8.25)
    const tm = new THREE.Mesh(g, [matPav(M, terreno === "cortile" ? "pietra" : "prato", aniso), M.terra || (M.terra = new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 1 }))]);
    tm.receiveShadow = ombre; tm.userData.terreno = true; gruppo.add(tm);
  }
  return { gruppo, stanze, muri: muriOut, mobili, tapp, sensori, B, H, alt, fori, libera: () => { geos.forEach(g => g.dispose()); mats.forEach(m => { m.map?.dispose(); m.dispose(); }); } };
}

/* 0.8.24.3: il colore della ringhiera dei terrazzi (nero di sempre, grigio, bianco, legno): un materiale in più in M, liberato con gli altri; 0.8.39: anche verde */
const TINTE = { grigio: 0x8d9299, bianco: 0xeceae5, legno: 0x9a6b42, verde: 0x2f5b3c };
/** 🟩 0.8.39 (#45): una ringhiera ad archi tra p e q (lungo u), da y0 a y1: le bacchette, e in cima, sotto il corrimano, una fila di archi tondi
    (uno ogni ~30 cm, otto pezzetti ciascuno) con le bacchette che partono dai piedi e dalla chiave degli archi. Serve a muretti, terrazzi e cancelli. */
export function ringhieraArchi(fe, p, q, u, y0, y1, { sp = .016, bar = .009, cor = .045 } = {}) {
  const l = G.dist(p, q); if (l < .05) return;
  const n = Math.max(1, Math.round(l / .3)), w = l / n, r = w / 2, th = .014, yt = y1 - cor, yc = yt - r - th / 2;
  for (let i = 0; i <= 2 * n; i++) { const c = G.add(p, G.mul(u, w * i / 2)), e = i === 0 || i === 2 * n, ww = e ? .02 : bar;
    fe.scatola(G.sub(c, G.mul(u, ww)), G.add(c, G.mul(u, ww)), e ? .04 : sp, y0, i % 2 ? yt : yc + th / 2); }
  fe.scatola(p, q, sp + .01, yc - th / 2, yc + th / 2);   // il traverso dove poggiano gli archi
  for (let i = 0; i < n; i++) { const c = G.add(p, G.mul(u, w * (i + .5)));
    for (let k = 0; k < 8; k++) { const a0 = Math.PI * k / 8, a1 = Math.PI * (k + 1) / 8;
      fe.sbarra(G.add(c, G.mul(u, -r * Math.cos(a0))), yc + r * Math.sin(a0), G.add(c, G.mul(u, -r * Math.cos(a1))), yc + r * Math.sin(a1), sp, th, u); } }
}
function ferroDi(M, c) { if (!TINTE[c]) return M.ferro; const k = "ferro_" + c; if (!M[k]) { const x = M.ferro.clone(); x.color.setHex(TINTE[c]); if (c === "legno") { x.metalness = 0; x.roughness = .75; } M[k] = x; } return M[k]; }
/** posizione di un'anta: f = 0 chiusa … 1 aperta */
export function apriAnte(mo, f) { mo.f = f; for (const a of mo.ante) a.pivot.rotation.y = a.aC + a.delta * f; if (mo.scorre) mo.scorre.g.position.lerpVectors(mo.scorre.da, mo.scorre.a, f);
  if (mo.garage) { const { pv, st, sOut } = mo.garage; if (st === "basculante") pv.rotation.x = -sOut * f * Math.PI * .47; else pv.scale.y = Math.max(.05, 1 - f * .95); } }

/* ================= bagliore delle luci sul pavimento: un cerchio sfumato che resta dentro la stanza ================= */
const VS = `varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `uniform vec2 c; uniform float r; uniform vec3 col; uniform float k; varying vec2 vW;
  void main(){ float d = distance(vW, c) / r; float a = k * pow(max(0.0, 1.0 - d), 1.6); gl_FragColor = vec4(col * a, 1.0); }`;
export function bagliore(geo) {
  const mat = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Vector2() }, r: { value: 2 }, col: { value: new THREE.Color() }, k: { value: 0 } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.Mesh(geo, mat); m.position.y = .004; m.renderOrder = 2; m.visible = false; return m;
}
