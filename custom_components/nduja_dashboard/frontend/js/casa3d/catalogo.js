/* 'Nduja Dashboard — 🧪 Casa 3D (parte 3): la libreria dei mobili di 'Nduja, disegnati qui in codice (niente modelli scaricati).
   Ogni mobile è un elenco di forme semplici (scatole, cilindri, sfere, anelli) in metri, nello stile di un plastico architettonico:
   le stesse forme danno il mobile della casa in 3D (mobili3d.js), la vista dall'alto della pianta e le anteprime del pannello (arreda.js).
   Sistema del mobile: x lungo la larghezza (0 … w), y in alto (0 … h), z nella profondità (0 = il retro, quello che va contro il muro; d = il davanti).
   Le forme sono funzioni delle misure, così allargando un divano le gambe restano gambe e i cuscini si dividono da soli.
   Ruoli dei colori (r): «c» = il materiale scelto (legno, tessuto chiaro o scuro, bianco, nero, metallo), «a» = la sua tinta di contrasto
   (cuscini, bordo del tappeto), gli altri sono fissi (ceramica, acciaio, vetro, schermo, paralume, lenzuola, foglie…). */
import { t } from "../core.js";

/** i materiali tra cui si sceglie: [nome, colore, ruvidità, metallo] */
export const MAT = () => ({
  legno: [t("Legno", "Wood"), "#b98a5e", .72, 0], tessuto_chiaro: [t("Tessuto chiaro", "Light fabric"), "#d8d1c4", .96, 0], tessuto_scuro: [t("Tessuto scuro", "Dark fabric"), "#525a68", .96, 0],
  bianco: [t("Bianco", "White"), "#eceae5", .45, 0], nero: [t("Nero", "Black"), "#2e3036", .5, 0], metallo: [t("Metallo", "Metal"), "#a9afb7", .32, .75],
  intonaco: [t("Intonaco", "Plaster"), "#e9e5de", .92, 0], cemento: [t("Cemento", "Concrete"), "#a9a69f", .95, 0], pietra: [t("Pietra", "Stone"), "#b7a58a", .98, 0], mattoni: [t("Mattoni", "Brick"), "#a65a3f", .95, 0],
});
/** i colori fissi: [colore, ruvidità, metallo, trasparenza] */
export const RUOLI = {
  ner: ["#2a2c31", .55, 0], acc: ["#b9bec6", .3, .7], cer: ["#f5f5f3", .22, 0], cer2: ["#e3e9ec", .18, 0], sed: ["#fbfbfa", .3, 0], vet: ["#bfe3f5", .06, .1, .28],
  sch: ["#16181d", .2, .1], par: ["#efe5cf", .85, 0], len: ["#f2f0ea", .95, 0], len2: ["#ffffff", .95, 0], cop: ["#8ea3b9", .95, 0], pia: ["#3b3d43", .35, 0],
  lav: ["#8c929a", .3, .6], fuoco: ["#16171b", .12, 0], forno: ["#1d2026", .1, 0], led: ["#1b2a3d", .3, 0], pan: ["#dfe2e6", .4, 0], ces: ["#5c626b", .35, .5],
  pal: ["#c7ccd3", .4, .3], vas: ["#b46c4a", .8, 0], ter: ["#4a3628", 1, 0], ver: ["#4f8f54", .85, 0], ver2: ["#3b7444", .85, 0],
  rad: ["#f1f1ee", .38, .05], lib1: ["#b5523f", .8, 0], lib2: ["#3f6f9e", .8, 0], lib3: ["#d0a24a", .8, 0], lib4: ["#5d8a5e", .8, 0], taglio: ["#353a45", .8, 0],
};
const mix = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); return "#" + [n >> 16, (n >> 8) & 255, n & 255].map(v => f(v).toString(16).padStart(2, "0")).join(""); };
/** il colore di un ruolo per un mobile col materiale mat: [colore, ruvidità, metallo, trasparenza] */
export function colore(r, mat) {
  if (r === "c" || r === "a") {
    const M = MAT()[mat] || MAT().legno, chiaro = parseInt(M[1].slice(1, 3), 16) > 150;
    return r === "c" ? [M[1], M[2], M[3]] : [mix(M[1], chiaro ? -.14 : .2), M[2], M[3]];
  }
  return RUOLI[r] || RUOLI.ner;
}

/* ---------- le forme ---------- */
const B = (r, x0, x1, y0, y1, z0, z1, o) => ({ t: "b", r, x0, x1, y0, y1, z0, z1, ...o });            // scatola (rz = girata intorno all'asse z che passa per o)
const C = (r, x, z, ra, y0, y1, rt = ra, o) => ({ t: "c", r, x, z, ra, rt, y0, y1, ...o });             // cilindro dritto (ra sotto, rt sopra)
const Cz = (r, x, y, ra, z0, z1, o) => ({ t: "cz", r, x, y, ra, z0, z1, ...o });                        // cilindro sdraiato verso il davanti
const Sf = (r, x, y, z, ra, o) => ({ t: "s", r, x, y, z, ra, ...o });                                    // sfera
const An = (r, x, y, z, ra, tubo, o) => ({ t: "o", r, x, y, z, ra, tubo, ...o });                       // anello verso il davanti
const Pz = (r, x0, x1, y0, z0, z1, yb, yf) => ({ t: "pz", r, x0, x1, y0, z0, z1, yb, yf });               // prisma con la cima inclinata: alto yb dietro (z0), yf davanti (z1)
/** sposta le forme di dx, dy, dz (per mettere un pezzo dentro un altro mobile) */
const sposta = (L, dx, dy, dz = 0) => L.map(f => { const g = { ...f };
  for (const k of ["x0", "x1", "x"]) if (k in g) g[k] += dx; for (const k of ["y0", "y1"]) if (k in g) g[k] += dy; if (g.t !== "b" && g.t !== "c" && "y" in g) g.y += dy;
  for (const k of ["z0", "z1"]) if (k in g) g[k] += dz; if ((g.t === "c" || g.t === "s" || g.t === "o") && "z" in g) g.z += dz; if (g.t === "pz") { g.yb += dy; g.yf += dy; }
  if (g.o) g.o = [g.o[0] + dx, g.o[1] + dy]; return g; });
/** ante sul davanti (z = d): n ante tra x0 e x1, da y0 a y1, con le maniglie verticali vicino a dove si incontrano */
function ante(x0, x1, y0, y1, d, n = 1, giu = false) {
  const L = [fessuraO(y0, x0, x1, d), fessuraO(y1, x0, x1, d)], w = (x1 - x0) / n;
  for (let i = 1; i < n; i++) L.push(fessuraV(x0 + w * i, y0, y1, d));
  for (let i = 0; i < n; i++) { const sx = n === 1 ? x1 - .05 : i % 2 ? x0 + w * i + .035 : x0 + w * (i + 1) - .045, my = giu ? y0 + .1 : y1 - .1;
    L.push(B("acc", sx, sx + .012, Math.max(y0 + .03, my - .08), Math.min(y1 - .03, my + .08), d, d + .022)); }
  return L;
}
/** cassetti sul davanti: n cassetti uguali tra y0 e y1, con la maniglia orizzontale */
function cassetti(x0, x1, y0, y1, d, n = 1) {
  const L = [], h = (y1 - y0) / n;
  for (let i = 0; i <= n; i++) L.push(fessuraO(y0 + h * i, x0, x1, d));
  for (let i = 0; i < n; i++) { const yy = y0 + h * (i + 1) - Math.min(.06, h * .3); L.push(B("acc", x0 + (x1 - x0) * .32, x0 + (x1 - x0) * .68, yy - .007, yy + .007, d, d + .02)); }
  return L;
}
/** una lavatrice o un'asciugatrice da mettere dentro un mobile (bianca, con l'oblò che gira nel gruppo g) */
function macchina(w, h, d, asciuga, g) { return [B("sed", 0, w, 0, h, 0, d), ...oblo(w, h, d, asciuga, g), ...(asciuga ? [fessuraO(.08, .03, w - .03, d)] : [])]; }
const gambe = (r, w, d, h, s = .04, m = .05) => [[m, m], [w - m - s, m], [m, d - m - s], [w - m - s, d - m - s]].map(([x, z]) => B(r, x, x + s, 0, h, z, z + s));
/** fessure e maniglie sul davanti (z = d) */
const fessuraV = (x, y0, y1, d) => B("ner", x - .003, x + .003, y0, y1, d, d + .003);
const fessuraO = (y, x0, x1, d) => B("ner", x0, x1, y - .003, y + .003, d, d + .003);

function divano(w, d, h, posti) {
  const ys = Math.min(.42, h * .5), br = Math.min(.17, w * .12), sb = Math.min(.22, d * .26), L = [...gambe("ner", w, d, .08, .04, .06)];
  L.push(B("c", 0, w, .08, ys, sb * .5, d), B("c", 0, w, .08, h, 0, sb), B("c", 0, br, .08, Math.min(h, ys + .2), sb * .5, d), B("c", w - br, w, .08, Math.min(h, ys + .2), sb * .5, d));
  const n = Math.max(1, posti), lw = (w - 2 * br) / n;
  for (let i = 0; i < n; i++) {
    const x0 = br + i * lw + .006, x1 = br + (i + 1) * lw - .006;
    L.push(B("a", x0, x1, ys, ys + .1, sb, d - .03), B("a", x0 + .02, x1 - .02, ys + .02, Math.max(ys + .12, h - .05), sb, sb + .15));
  }
  return L;
}
function base(w, d, h, o = {}) {   /* un mobile basso della cucina: zoccolo, corpo, piano di lavoro */
  const L = [B("ner", .01, w - .01, 0, .1, 0, d - .07), B("c", 0, w, .1, h - .04, 0, d - .025), B("pia", 0, w, h - .04, h, 0, d)];
  if (!o.senzaAnte) { if (w >= .75) L.push(fessuraV(w / 2, .12, h - .06, d - .025)); L.push(B("acc", w * .2, w * .8, h - .13, h - .115, d - .025, d - .008)); }
  return L;
}
function libri(w, d, y0, y1, seme) {
  let s = seme * 9301 + 49297, x = .04; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280), L = [];
  while (x < w - .08) { const sp = .02 + r() * .035, hh = Math.min(y1 - y0 - .02, .19 + r() * .1); if (r() < .14) { x += .06; continue; }
    L.push(B("lib" + (1 + Math.floor(r() * 4)), x, Math.min(w - .04, x + sp), y0, y0 + hh, d * .15, d - .02)); x += sp + .004; }
  return L;
}
function oblo(w, h, d, scuro, g = "ces") {   /* lavatrice e asciugatrice: oblò con il cestello che gira (gruppo «ces», «ces2» per la seconda macchina di un mobile) */
  const cy = h * .44, R = w * .3;
  /* le pale del cestello girano intorno al centro dell'oblò (o): si vede che gira */
  return [Cz("ces", w / 2, cy, R * .92, d + .002, d + .006, { g }),
    ...[0, 1, 2].map(i => B("pal", w / 2 - .014, w / 2 + .014, cy + R * .3, cy + R * .84, d + .006, d + .02, { g, rz: i * 2.0944, o: [w / 2, cy] })),
    An("acc", w / 2, cy, d + .022, R, .022), Cz("vet", w / 2, cy, R * .96, d + .018, d + .024),
    B(scuro ? "ner" : "pan", .03, w - .03, h - .11, h - .025, d, d + .004), Cz("acc", w * .8, h - .068, .022, d + .004, d + .022)];
}

/** la libreria: { k: { cat, n, w, d, h (cm), q (cm da terra, per i mobili appesi), mat, mats, muro (va contro il muro), piatto (tappeti), passa (sotto i tavoli),
    sospeso (appeso o appoggiato sopra un altro mobile), tondo, intero (non si taglia con i muri: lampade e piante), alSoffitto (posato è alto fino al soffitto; sospeso: appeso sotto il soffitto), strutt (può stare dentro i muri: pilastri), lega (media | luce | elettro | elettro2 | caldo | clima),
    tipo (e tipo2 per la seconda macchina di elettro2), anim, luce(w,d,h), h2 (cm: altezza dietro, per i mobili sotto il tetto), parti(w,d,h,x) } } */
export const CATALOGO = () => ({
  /* ---------- soggiorno ---------- */
  divano2: { cat: "soggiorno", n: t("Divano 2 posti", "2-seat sofa"), w: 165, d: 90, h: 85, mat: "tessuto_scuro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1, parti: (w, d, h) => divano(w, d, h, 2) },
  divano3: { cat: "soggiorno", n: t("Divano 3 posti", "3-seat sofa"), w: 225, d: 92, h: 85, mat: "tessuto_scuro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1, parti: (w, d, h) => divano(w, d, h, 3) },
  divano_angolo: { cat: "soggiorno", n: t("Divano ad angolo", "Corner sofa"), w: 265, d: 175, h: 85, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const ys = Math.min(.42, h * .5), p = Math.min(.95, d * .6, w * .4), br = .17, L = [...gambe("ner", w, d, .08, .04, .06)];
      L.push(B("c", 0, w, .08, ys, .1, p), B("c", w - p, w, .08, ys, p, d), B("c", 0, w, .08, h, 0, .21), B("c", w - .21, w, .08, h, .21, d), B("c", 0, br, .08, ys + .2, .1, p));
      const lw = (w - p - br) / 2;
      for (let i = 0; i < 2; i++) L.push(B("a", br + i * lw + .006, br + (i + 1) * lw - .006, ys, ys + .1, .21, p - .03));
      L.push(B("a", w - p + .006, w - .216, ys, ys + .1, .21, d - .03), B("a", br + .02, w - .23, ys + .02, h - .05, .21, .36), B("a", w - .36, w - .216, ys + .02, h - .05, .38, d - .06));
      return L; } },
  poltrona: { cat: "soggiorno", n: t("Poltrona", "Armchair"), w: 85, d: 85, h: 85, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 0, parti: (w, d, h) => divano(w, d, h, 1) },
  tavolino: { cat: "soggiorno", n: t("Tavolino", "Coffee table"), w: 110, d: 60, h: 40, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"],
    parti: (w, d, h) => [B("c", 0, w, h - .04, h, 0, d), B("c", .05, w - .05, h * .28, h * .28 + .02, .05, d - .05), ...gambe("c", w, d, h - .04, .035, .04)] },
  mobile_tv: { cat: "soggiorno", n: t("Mobile TV con TV", "TV unit with TV"), w: 180, d: 45, h: 50, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, lega: "media",
    parti: (w, d, h) => { const tw = Math.min(w - .1, 1.24), th = tw * .58, c = w / 2, L = [B("ner", .05, w - .05, 0, .06, .04, d - .04), B("c", 0, w, .06, h, 0, d)];
      for (const f of [1 / 3, 2 / 3]) L.push(fessuraV(w * f, .09, h - .03, d));
      L.push(B("ner", c - .16, c + .16, h, h + .015, d / 2 - .1, d / 2 + .06), B("ner", c - .03, c + .03, h, h + .09, d / 2 - .025, d / 2 + .005),
        B("ner", c - tw / 2, c + tw / 2, h + .07, h + .07 + th, d / 2 - .03, d / 2), B("sch", c - tw / 2 + .012, c + tw / 2 - .012, h + .082, h + .07 + th - .012, d / 2, d / 2 + .003));
      return L; } },
  tv: { cat: "soggiorno", n: t("TV a parete", "Wall TV"), w: 123, d: 6, h: 71, q: 100, mat: "nero", muro: 1, sospeso: 1, lega: "media",
    parti: (w, d, h) => [B("ner", 0, w, 0, h, 0, d), B("sch", .012, w - .012, .012, h - .012, d, d + .003)] },
  libreria: { cat: "soggiorno", n: t("Libreria", "Bookcase"), w: 100, d: 35, h: 200, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, .03, 0, h, 0, d), B("c", w - .03, w, 0, h, 0, d), B("c", .03, w - .03, h - .03, h, 0, d), B("c", .03, w - .03, 0, .06, 0, d), B("c", .03, w - .03, .06, h - .03, 0, .015)];
      const n = Math.max(2, Math.round((h - .1) / .38)), p = (h - .09) / n;
      for (let i = 0; i < n; i++) { const y = .06 + i * p; if (i) L.push(B("c", .03, w - .03, y - .02, y, .015, d)); L.push(...libri(w, d, y, y + p - .02, i + 1).map(b => ({ ...b, x0: Math.max(.035, b.x0), x1: Math.min(w - .035, b.x1) }))); }
      return L; } },
  /* ---------- camera ---------- */
  letto_matrimoniale: { cat: "camera", n: t("Letto matrimoniale", "Double bed"), w: 170, d: 210, h: 100, mat: "legno", mats: ["legno", "bianco", "nero", "tessuto_chiaro", "tessuto_scuro"], muro: 1, parti: (w, d, h) => letto(w, d, h) },
  letto_singolo: { cat: "camera", n: t("Letto singolo", "Single bed"), w: 95, d: 205, h: 90, mat: "legno", mats: ["legno", "bianco", "nero", "tessuto_chiaro", "tessuto_scuro"], muro: 1, parti: (w, d, h) => letto(w, d, h) },
  comodino: { cat: "camera", n: t("Comodino", "Nightstand"), w: 45, d: 40, h: 50, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...gambe("c", w, d, .07, .03, .02), B("c", 0, w, .07, h, 0, d), fessuraO(.07 + (h - .07) * .52, .025, w - .025, d), B("acc", w / 2 - .03, w / 2 + .03, h * .8 - .008, h * .8 + .008, d, d + .015)] },
  armadio: { cat: "camera", n: t("Armadio", "Wardrobe"), w: 160, d: 60, h: 230, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const n = Math.max(1, Math.round(w / .5)), L = [B("ner", .02, w - .02, 0, .06, .02, d - .03), B("c", 0, w, .06, h, 0, d)];
      for (let i = 1; i < n; i++) { const x = w * i / n; L.push(fessuraV(x, .08, h - .02, d)); if (i % 2) L.push(B("acc", x - .035, x - .022, h * .42, h * .6, d, d + .02), B("acc", x + .022, x + .035, h * .42, h * .6, d, d + .02)); }
      return L; } },
  cassettiera: { cat: "camera", n: t("Cassettiera", "Chest of drawers"), w: 100, d: 50, h: 85, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [...gambe("ner", w, d, .07, .035, .03), B("c", 0, w, .07, h, 0, d)], n = Math.max(2, Math.round((h - .07) / .25)), p = (h - .07) / n;
      for (let i = 0; i < n; i++) { const y = .07 + i * p; if (i) L.push(fessuraO(y, .02, w - .02, d)); L.push(B("acc", w * .35, w * .65, y + p * .55 - .008, y + p * .55 + .008, d, d + .018)); }
      return L; } },
  consolle_trucco: { cat: "camera", n: t("Consolle trucco con specchio", "Vanity table with mirror"), w: 110, d: 45, h: 160, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1, lega: "luce", luce: (w, d, h) => [w / 2, 1.2, .1],
    parti: (w, d, h) => { const ht = .76, L = [...gambe("c", w, d, ht - .04, .035, .03), B("c", 0, w, ht - .04, ht, 0, d), B("c", .04, w - .04, ht - .16, ht - .04, .02, d - .02), ...cassetti(.04, w - .04, ht - .16, ht - .04, d - .02, 1)];
      const y0 = ht + .1, y1 = Math.max(y0 + .4, h - .02), m = w * .15; L.push(B("c", m, w - m, y0, y1, 0, .025), B("vet", m + .03, w - m - .03, y0 + .03, y1 - .03, .025, .029));
      for (let i = 0; i < 4; i++) { const y = y0 + .06 + (y1 - y0 - .12) * i / 3; L.push(Sf("par", m + .015, y, .04, .018), Sf("par", w - m - .015, y, .04, .018)); }
      return L; } },
  armadio_muro: { cat: "camera", n: t("Armadio a muro", "Built-in wardrobe"), w: 200, d: 62, h: 260, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => { const n = Math.max(1, Math.round(w / .5)), hs = Math.min(.5, h * .18), L = [B("ner", .01, w - .01, 0, .08, 0, d - .05), B("c", 0, w, .08, h, 0, d)];
      for (let i = 1; i < n; i++) L.push(fessuraV(w * i / n, .09, h - .01, d));
      L.push(fessuraO(h - hs, .01, w - .01, d));
      for (let i = 0; i < n; i++) { const x = i % 2 ? w * i / n + .04 : w * (i + 1) / n - .05; L.push(B("acc", x, x + .012, (h - hs) * .4, (h - hs) * .6, d, d + .02), B("acc", w * (i + .3) / n, w * (i + .7) / n, h - hs + .04, h - hs + .052, d, d + .015)); }
      return L; } },
  /* ---------- tavoli e studio ---------- */
  tavolo_rett: { cat: "tavoli", n: t("Tavolo", "Table"), w: 160, d: 90, h: 75, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"],
    parti: (w, d, h) => [B("c", 0, w, h - .035, h, 0, d), B("c", .06, w - .06, h - .11, h - .035, .06, .08), B("c", .06, w - .06, h - .11, h - .035, d - .08, d - .06), ...gambe("c", w, d, h - .035, .06, .05)] },
  tavolo_tondo: { cat: "tavoli", n: t("Tavolo rotondo", "Round table"), w: 110, d: 110, h: 75, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"], tondo: 1,
    parti: (w, d, h) => { const r = Math.min(w, d) / 2; return [C("c", w / 2, d / 2, r, h - .035, h), C("c", w / 2, d / 2, .045, .03, h - .035), C("c", w / 2, d / 2, r * .45, 0, .03, r * .4)]; } },
  sedia: { cat: "tavoli", n: t("Sedia", "Chair"), w: 45, d: 52, h: 88, mat: "legno", mats: ["legno", "bianco", "nero", "metallo", "tessuto_scuro"], passa: 1,
    parti: (w, d, h) => [...gambe("c", w, d, .43, .03, .025), B("c", .01, w - .01, .43, .47, .02, d - .01), B("c", .025, .055, .47, h, .025, .055), B("c", w - .055, w - .025, .47, h, .025, .055),
      B("c", .025, w - .025, h - .2, h, .02, .05), B("c", .025, w - .025, h * .66, h * .66 + .04, .025, .05)] },
  scrivania: { cat: "tavoli", n: t("Scrivania", "Desk"), w: 140, d: 70, h: 75, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, h - .03, h, 0, d), B("ner", .03, .06, 0, h - .03, .04, d - .04), B("ner", w - .06, w - .03, 0, h - .03, .04, d - .04), B("c", .06, w - .06, h * .42, h - .03, .05, .07),
      B("c", w - .48, w - .06, h - .2, h - .03, .07, d - .06), fessuraO(h - .115, w - .46, w - .08, d - .06)] },
  /* ---------- cucina ---------- */
  cucina_base: { cat: "cucina", n: t("Base con piano", "Base unit"), w: 60, d: 60, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1, parti: (w, d, h) => base(w, d, h) },
  lavello: { cat: "cucina", n: t("Lavello", "Sink"), w: 80, d: 60, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...base(w, d, h), B("lav", .09, w - .09, h - .004, h + .001, .1, d - .1), C("acc", w / 2, .07, .016, h, h + .26), B("acc", w / 2 - .012, w / 2 + .012, h + .23, h + .255, .07, .24)] },
  piano_cottura: { cat: "cucina", n: t("Piano cottura", "Hob"), w: 60, d: 60, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...base(w, d, h), B("fuoco", .05, w - .05, h, h + .006, .06, d - .08), ...[[.3, .3], [.7, .3], [.3, .7], [.7, .7]].map(([u, v], i) => C("lav", .05 + (w - .1) * u, .06 + (d - .14) * v, i % 3 ? .055 : .075, h + .006, h + .009))] },
  forno: { cat: "cucina", n: t("Forno", "Oven"), w: 60, d: 60, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1, lega: "elettro", tipo: /forno|oven/i,
    parti: (w, d, h) => [...base(w, d, h, { senzaAnte: 1 }), B("ner", .02, w - .02, .12, h - .1, d - .025, d - .012), B("forno", .07, w - .07, .2, h * .62, d - .012, d - .006), B("acc", w * .15, w * .85, h * .66, h * .66 + .018, d - .012, d + .01), B("pan", .03, w - .03, h - .095, h - .055, d - .012, d - .008)] },
  lavastoviglie: { cat: "cucina", n: t("Lavastoviglie", "Dishwasher"), w: 60, d: 60, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero", "metallo"], muro: 1, lega: "elettro", tipo: /lavastovigl|dishwasher/i,
    parti: (w, d, h) => [...base(w, d, h, { senzaAnte: 1 }), B("acc", w * .2, w * .8, h - .14, h - .122, d - .025, d - .006), B("led", .03, w - .03, h - .09, h - .06, d - .025, d - .021)] },
  frigo: { cat: "cucina", n: t("Frigorifero", "Fridge"), w: 60, d: 65, h: 185, mat: "bianco", mats: ["bianco", "metallo", "nero"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), fessuraO(h * .62, .005, w - .005, d), B("acc", w - .07, w - .055, h * .66, h * .8, d, d + .035), B("acc", w - .07, w - .055, h * .42, h * .56, d, d + .035)] },
  pensile: { cat: "cucina", n: t("Pensile", "Wall cabinet"), w: 60, d: 35, h: 70, q: 145, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), ...(w >= .75 ? [fessuraV(w / 2, .01, h - .01, d)] : []), B("acc", w * .2, w * .8, .03, .045, d, d + .015)] },
  isola: { cat: "cucina", n: t("Isola", "Island"), w: 180, d: 90, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"],
    parti: (w, d, h) => { const L = [B("ner", .06, w - .06, 0, .1, .12, d - .12), B("c", .03, w - .03, .1, h - .04, .08, d - .08), B("pia", 0, w, h - .04, h, 0, d)], n = Math.max(1, Math.round(w / .6));
      for (let i = 1; i < n; i++) L.push(fessuraV(w * i / n, .12, h - .06, d - .08)); return L; } },
  /* ---------- bagno e lavanderia ---------- */
  lavandino: { cat: "bagno", n: t("Lavandino", "Washbasin"), w: 60, d: 46, h: 85, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [B("c", .02, w - .02, .28, h - .12, 0, d - .03), fessuraO(.28 + (h - .4) / 2, .04, w - .04, d - .03), B("cer", 0, w, h - .12, h, 0, d), B("cer2", .08, w - .08, h - .004, h + .001, .1, d - .07),
      C("acc", w / 2, .06, .014, h, h + .17), B("acc", w / 2 - .01, w / 2 + .01, h + .15, h + .17, .06, .17)] },
  wc: { cat: "bagno", n: "WC", w: 38, d: 62, h: 80, mat: "bianco", muro: 1,
    parti: (w, d, h) => { const zb = d - w / 2 - .01, hb = Math.min(.42, h * .55); return [B("cer", .03, w - .03, 0, h, 0, .17), B("cer", w * .22, w * .78, 0, hb - .1, .17, zb), C("cer", w / 2, zb, w * .3, 0, hb - .1, w * .42),
      B("cer", 0, w, hb - .1, hb, .17, zb), C("cer", w / 2, zb, w / 2, hb - .1, hb), B("sed", 0, w, hb, hb + .02, .19, zb), C("sed", w / 2, zb, w / 2 + .004, hb, hb + .02), B("acc", w / 2 - .03, w / 2 + .03, h - .006, h + .002, .05, .11)]; } },
  bidet: { cat: "bagno", n: "Bidet", w: 38, d: 55, h: 40, mat: "bianco", muro: 1,
    parti: (w, d, h) => { const zb = d - w / 2 - .01; return [B("cer", w * .22, w * .78, 0, h - .1, .05, zb), C("cer", w / 2, zb, w * .3, 0, h - .1, w * .42), B("cer", 0, w, h - .1, h, 0, zb), C("cer", w / 2, zb, w / 2, h - .1, h),
      B("cer2", .05, w - .05, h - .004, h + .001, .14, zb), C("acc", w / 2, .07, .012, h, h + .08)]; } },
  doccia: { cat: "bagno", n: t("Doccia", "Shower"), w: 90, d: 90, h: 200, mat: "bianco", muro: 1,
    parti: (w, d, h) => [B("cer", 0, w, 0, .05, 0, d), C("ner", w / 2, d / 2, .045, .05, .053), B("vet", .005, w, .05, h, d - .012, d), B("vet", 0, .012, .05, h, .005, d - .012), B("acc", 0, .012, .05, h, d - .015, d),
      B("acc", w / 2 - .012, w / 2 + .012, h - .32, h - .08, .005, .03), B("acc", w / 2 - .012, w / 2 + .012, h - .32, h - .3, .03, .2), C("acc", w / 2, .2, .1, h - .34, h - .315)] },
  vasca: { cat: "bagno", n: t("Vasca", "Bathtub"), w: 170, d: 75, h: 58, mat: "bianco", muro: 1,
    parti: (w, d, h) => [B("cer", 0, w, 0, h, 0, d), B("cer2", .07, w - .07, h - .004, h + .001, .07, d - .07), C("ner", .2, d / 2, .03, h - .002, h + .002), C("acc", .05, d / 2, .016, h, h + .14), B("acc", .04, .2, h + .12, h + .14, d / 2 - .012, d / 2 + .012)] },
  lavatrice: { cat: "lavanderia", n: t("Lavatrice", "Washing machine"), w: 60, d: 60, h: 85, mat: "bianco", mats: ["bianco", "metallo", "nero"], muro: 1, lega: "elettro", tipo: /lavatric|washer|washing/i, anim: "giro",
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), ...oblo(w, h, d, false)] },
  asciugatrice: { cat: "lavanderia", n: t("Asciugatrice", "Dryer"), w: 60, d: 62, h: 85, mat: "bianco", mats: ["bianco", "metallo", "nero"], muro: 1, lega: "elettro", tipo: /asciugatric|dryer/i, anim: "giro",
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), ...oblo(w, h, d, true), fessuraO(.08, .03, w - .03, d)] },
  /* ---------- lavanderia (0.8.20.3) ---------- */
  lav_affiancate: { cat: "lavanderia", n: t("Lavatrice e asciugatrice affiancate", "Washer and dryer side by side"), w: 150, d: 65, h: 240, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    lega: "elettro2", tipo: /lavatric|washer|washing/i, tipo2: /asciugatric|dryer/i, anim: "giro",
    parti: (w, d, h) => { const zc = .08, yc = Math.min(.5, h * .22), yn = yc + .88, b = w / 2, mw = Math.min(.6, b - .06), md = Math.min(.6, d - .05), L = [B("ner", .02, w - .02, 0, zc, 0, d - .05),
        B("c", 0, w, zc, yc, 0, d - .01), B("c", 0, w, yc, yn, 0, .02), B("c", 0, .02, yc, yn, 0, d - .01), B("c", w - .02, w, yc, yn, 0, d - .01), B("c", b - .01, b + .01, yc, yn, 0, d - .01), B("c", 0, w, yn - .02, yn, 0, d - .01)];
      if (h > yn + .1) L.push(B("c", 0, w, yn, h, 0, d - .01), ...ante(0, b, yn, h, d - .01, 2), ...ante(b, w, yn, h, d - .01, 2));
      L.push(...cassetti(0, b, zc, yc, d - .01, 2), ...cassetti(b, w, zc, yc, d - .01, 2), fessuraV(b, zc, yc, d - .01));
      L.push(...sposta(macchina(mw, .85, md, false, "ces"), (b - mw) / 2, yc + .005, d - .015 - md), ...sposta(macchina(mw, .85, md, true, "ces2"), b + (b - mw) / 2, yc + .005, d - .015 - md));
      return L; } },
  lav_colonna: { cat: "lavanderia", n: t("Colonna lavatrice e asciugatrice", "Washer and dryer column"), w: 70, d: 65, h: 240, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    lega: "elettro2", tipo: /lavatric|washer|washing/i, tipo2: /asciugatric|dryer/i, anim: "giro",
    parti: (w, d, h) => { const zc = .08, y1 = .42, y2 = y1 + .88, y3 = y2 + .88, mw = Math.min(.6, w - .06), md = Math.min(.6, d - .05), L = [B("ner", .02, w - .02, 0, zc, 0, d - .05), B("c", 0, w, zc, y1, 0, d - .01),
        ...cassetti(0, w, zc, y1, d - .01, 1), B("c", 0, w, y1, y3, 0, .02), B("c", 0, .02, y1, y3, 0, d - .01), B("c", w - .02, w, y1, y3, 0, d - .01), B("c", 0, w, y2 - .01, y2 + .01, 0, d - .01)];
      if (h > y3 + .1) L.push(B("c", 0, w, y3, h, 0, d - .01), ...ante(0, w, y3, h, d - .01, w > .8 ? 2 : 1));
      L.push(...sposta(macchina(mw, .85, md, false, "ces"), (w - mw) / 2, y1 + .005, d - .015 - md), ...sposta(macchina(mw, .85, md, true, "ces2"), (w - mw) / 2, y2 + .015, d - .015 - md));
      return L; } },
  lavatoio: { cat: "lavanderia", n: t("Lavatoio", "Utility sink"), w: 60, d: 60, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...base(w, d, h), B("lav", .05, w - .05, h - .006, h + .001, .06, d - .06), B("cer2", .07, w - .07, h - .22, h - .006, .08, d - .08), C("acc", w / 2, .06, .016, h, h + .3), B("acc", w / 2 - .012, w / 2 + .012, h + .27, h + .295, .06, .22)] },
  colonna_giorno: { cat: "lavanderia", n: t("Colonna a giorno", "Open column"), w: 45, d: 40, h: 240, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, w, 0, h, 0, .02), B("c", 0, .02, 0, h, 0, d), B("c", w - .02, w, 0, h, 0, d), B("c", 0, w, 0, .08, 0, d - .03)], n = Math.max(2, Math.round(h / .34));
      for (let i = 1; i <= n; i++) L.push(B("c", .02, w - .02, .08 + (h - .1) * i / n, .08 + (h - .1) * i / n + .02, .02, d)); return L; } },
  mobile_scope: { cat: "lavanderia", n: t("Mobile scope", "Broom cupboard"), w: 60, d: 60, h: 240, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .02, w - .02, 0, .08, 0, d - .05), B("c", 0, w, .08, h, 0, d), ...ante(0, w, .08, h * .78, d, w > .7 ? 2 : 1, true), ...ante(0, w, h * .78, h, d, w > .7 ? 2 : 1)] },
  /* ---------- ingresso (0.8.20.3) ---------- */
  scarpiera: { cat: "ingresso", n: t("Scarpiera", "Shoe cabinet"), w: 80, d: 30, h: 110, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .02, w - .02, 0, .06, 0, d - .03), B("c", 0, w, .06, h, 0, d), ...cassetti(.01, w - .01, .06, h - .03, d, 3)] },
  mobile_ingresso: { cat: "ingresso", n: t("Mobile ingresso", "Hall cabinet"), w: 120, d: 40, h: 85, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...gambe("ner", w, d, .14, .03, .04), B("c", 0, w, .14, h, 0, d), ...cassetti(.01, w - .01, h - .17, h - .02, d, 1), ...ante(.01, w - .01, .16, h - .17, d, Math.max(2, Math.round(w / .5)))] },
  consolle: { cat: "ingresso", n: t("Consolle", "Console table"), w: 100, d: 35, h: 80, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"], muro: 1,
    parti: (w, d, h) => [...gambe("c", w, d, h - .04, .035, .03), B("c", 0, w, h - .04, h, 0, d), B("c", .05, w - .05, .2, .22, .05, d - .05)] },
  specchio: { cat: "ingresso", n: t("Specchio", "Mirror"), w: 70, d: 3, h: 90, q: 110, mat: "legno", mats: ["legno", "nero", "bianco", "metallo"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("vet", .04, w - .04, .04, h - .04, d, d + .004)] },
  appendiabiti: { cat: "ingresso", n: t("Appendiabiti", "Coat stand"), w: 50, d: 50, h: 180, mat: "legno", mats: ["legno", "nero", "bianco", "metallo"], intero: 1, tondo: 1,
    parti: (w, d, h) => { const c = w / 2; return [C("c", c, c, w * .42, 0, .03, w * .38), C("c", c, c, .02, .03, h), ...[0, 1, 2, 3].map(i => { const a = i * Math.PI / 2, ex = c + Math.cos(a) * w * .22, ez = c + Math.sin(a) * w * .22; return Sf("c", ex, h - .14 + (i % 2) * .05, ez, .025); }), Sf("c", c, h, c, .03)]; } },
  panca: { cat: "ingresso", n: t("Panca", "Bench"), w: 100, d: 40, h: 45, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...gambe("c", w, d, h - .05, .04, .03), B("c", 0, w, h - .05, h - .02, 0, d), B("a", .02, w - .02, h - .02, h + .03, .02, d - .02), B("c", .04, w - .04, .12, .14, .04, d - .04)] },
  /* ---------- cucina, in più (0.8.20.3) ---------- */
  colonna_forno: { cat: "cucina", n: t("Colonna forno", "Oven column"), w: 60, d: 60, h: 220, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1, lega: "elettro", tipo: /forno|oven/i,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .1, 0, d - .07), B("c", 0, w, .1, h, 0, d - .025), ...cassetti(.01, w - .01, .1, .8, d - .025, 2), B("ner", .02, w - .02, .82, 1.42, d - .025, d - .012),
      B("forno", .07, w - .07, .9, 1.3, d - .012, d - .006), B("acc", w * .15, w * .85, 1.34, 1.358, d - .012, d + .01), B("pan", .03, w - .03, 1.37, 1.41, d - .012, d - .008), ...ante(.01, w - .01, 1.44, h, d - .025, 1, true)] },
  colonna_dispensa: { cat: "cucina", n: t("Colonna dispensa", "Pantry column"), w: 60, d: 60, h: 220, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .1, 0, d - .07), B("c", 0, w, .1, h, 0, d - .025), ...ante(.01, w - .01, .1, h * .6, d - .025, w > .7 ? 2 : 1, true), ...ante(.01, w - .01, h * .6, h, d - .025, w > .7 ? 2 : 1)] },
  frigo_incasso: { cat: "cucina", n: t("Frigo da incasso", "Built-in fridge"), w: 60, d: 60, h: 220, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .1, 0, d - .07), B("c", 0, w, .1, h, 0, d - .025), ...ante(.01, w - .01, .1, 1.0, d - .025, 1), ...ante(.01, w - .01, 1.0, h - .45, d - .025, 1, true), ...ante(.01, w - .01, h - .45, h, d - .025, 1)] },
  cappa: { cat: "cucina", n: t("Cappa", "Cooker hood"), w: 90, d: 50, h: 90, q: 150, mat: "metallo", mats: ["metallo", "bianco", "nero"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, .08, 0, d), Pz("c", w * .15, w * .85, .08, 0, d, .22, .12), B("c", w * .36, w * .64, .22, h, 0, Math.min(.3, d * .6)), B("ner", .03, w - .03, -.003, 0, .03, d - .03)] },
  penisola: { cat: "cucina", n: t("Penisola con piano snack", "Peninsula with breakfast bar"), w: 180, d: 90, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"],
    parti: (w, d, h) => { const L = [B("ner", .03, w - .03, 0, .1, 0, d - .35), B("c", 0, w, .1, h - .04, 0, d - .3), B("pia", 0, w, h - .04, h, 0, d)], n = Math.max(1, Math.round(w / .6));
      for (let i = 1; i < n; i++) L.push(fessuraV(w * i / n, .12, h - .06, 0)); return L; } },
  sgabello: { cat: "cucina", n: t("Sgabello", "Bar stool"), w: 40, d: 40, h: 75, mat: "legno", mats: ["legno", "nero", "bianco", "metallo"], passa: 1, tondo: 1,
    parti: (w, d, h) => { const c = w / 2; return [C("ner", c, c, w * .4, 0, .02, w * .36), C("ner", c, c, .025, .02, h - .05), C("ner", c, c, w * .3, h * .35, h * .35 + .015), C("c", c, c, w / 2, h - .05, h)]; } },
  mensola: { cat: "cucina", n: t("Mensola", "Shelf"), w: 80, d: 25, h: 3, q: 150, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d)] },
  base_angolo: { cat: "cucina", n: t("Base ad angolo", "Corner base unit"), w: 90, d: 90, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .1, 0, .53), B("ner", .01, .53, 0, .1, .53, d - .01), B("c", 0, w, .1, h - .04, 0, .575), B("c", 0, .575, .1, h - .04, .575, d), B("pia", 0, w, h - .04, h, 0, .6), B("pia", 0, .6, h - .04, h, .6, d),
      ...ante(.6, w, .12, h - .06, .575, 1), ...sposta(ante(0, .575, .12, h - .06, 0, 1), 0, 0, d)] },
  /* ---------- soggiorno, in più (0.8.20.3) ---------- */
  madia: { cat: "soggiorno", n: t("Madia", "Sideboard"), w: 180, d: 45, h: 80, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => [...gambe("ner", w, d, .12, .03, .05), B("c", 0, w, .12, h, 0, d), ...ante(.01, w - .01, .13, h - .01, d, Math.max(2, Math.round(w / .6)))] },
  vetrina: { cat: "soggiorno", n: t("Vetrina", "Display cabinet"), w: 90, d: 40, h: 190, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, w, 0, .08, 0, d), B("c", 0, w, h - .03, h, 0, d), B("c", 0, .025, .08, h, 0, d), B("c", w - .025, w, .08, h, 0, d), B("c", 0, w, .08, h, 0, .02)];
      for (const y of [.5, .9, 1.3]) if (y < h - .2) { L.push(B("vet", .025, w - .025, y, y + .01, .02, d - .02), B("lib3", w * .3, w * .45, y + .01, y + .2, d * .3, d * .6)); }
      L.push(B("vet", .025, w - .025, .08, h - .03, d - .012, d), fessuraV(w / 2, .08, h - .03, d), B("acc", w / 2 - .03, w / 2 - .018, h * .45, h * .55, d, d + .02)); return L; } },
  mensole_parete: { cat: "soggiorno", n: t("Mensole a parete", "Wall shelves"), w: 120, d: 25, h: 80, q: 120, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [0, .5, 1].flatMap((k, i) => [B("c", 0, w, k * (h - .03), k * (h - .03) + .03, 0, d), ...(i < 2 ? libri(w * .6, d, k * (h - .03) + .03, k * (h - .03) + .03 + (h - .09) / 2, i + 3) : [])]) },
  pouf: { cat: "soggiorno", n: t("Pouf", "Pouf"), w: 50, d: 50, h: 42, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, w / 2, w / 2, 0, h - .03, w / 2), C("a", w / 2, w / 2, w / 2 - .02, h - .03, h, w / 2 - .04)] },
  divano_chaise: { cat: "soggiorno", n: t("Divano con chaise longue", "Sofa with chaise longue"), w: 260, d: 160, h: 85, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const dd = Math.min(.95, d * .6), L = divano(w, dd, h, 3), sb = Math.min(.22, dd * .26), ys = Math.min(.42, h * .5);
      L.push(B("c", w - .75, w - .17, .08, ys, dd, d), B("a", w - .74, w - .18, ys, ys + .1, dd - .03, d - .03), B("c", w - .17, w, .08, Math.min(h, ys + .2), dd, d), ...gambe("ner", .6, d - dd, .08, .04, .04).map(f => sposta([f], w - .77, 0, dd)[0]));
      void sb; return L; } },
  stufa: { cat: "caldo", n: t("Stufa", "Stove"), w: 50, d: 50, h: 110, mat: "nero", mats: ["nero", "bianco", "metallo"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("fuoco", w * .15, w * .85, h * .3, h * .72, d, d + .006), B("forno", w * .2, w * .8, h * .34, h * .5, d + .006, d + .008), B("ner", w * .1, w * .9, h - .02, h, .03, d - .03), C("ner", w / 2, .12, .05, h, h + .45)] },
  camino: { cat: "caldo", n: t("Camino", "Fireplace"), w: 120, d: 40, h: 110, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w * .18, 0, h - .08, 0, d), B("c", w * .82, w, 0, h - .08, 0, d), B("c", 0, w, h - .3, h - .08, 0, d), B("a", -.03, w + .03, h - .08, h, 0, d + .04), B("fuoco", w * .18, w * .82, 0, h - .3, 0, d * .6),
      B("forno", w * .25, w * .75, .02, .12, d * .2, d * .5)] },
  /* ---------- pilastri e travi (0.8.20.9): alti fino al soffitto quando si posano (alSoffitto), possono stare dentro i muri (strutt) ---------- */
  pilastro: { cat: "struttura", n: t("Pilastro", "Pillar"), w: 30, d: 30, h: 270, mat: "intonaco", mats: ["intonaco", "cemento", "pietra", "mattoni", "legno"], alSoffitto: 1, strutt: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("a", -.006, w + .006, 0, .08, -.006, d + .006)] },
  pilastro_tondo: { cat: "struttura", n: t("Colonna tonda", "Round column"), w: 30, d: 30, h: 270, mat: "intonaco", mats: ["intonaco", "cemento", "pietra", "legno"], tondo: 1, alSoffitto: 1, strutt: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, 0, h), C("a", w / 2, d / 2, w / 2 + .03, 0, .1), C("a", w / 2, d / 2, w / 2 + .03, h - .1, h)] },
  trave: { cat: "struttura", n: t("Trave a vista", "Exposed beam"), w: 300, d: 20, h: 25, q: 245, mat: "legno", mats: ["legno", "intonaco", "cemento", "nero"], sospeso: 1, alSoffitto: 1, strutt: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d)] },
  /* ---------- su misura e sottotetto (0.8.20.3) ---------- */
  mobile_misura: { cat: "misura", n: t("Mobile con ante su misura", "Custom cabinet with doors"), w: 100, d: 50, h: 90, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .06, 0, d - .04), B("c", 0, w, .06, h, 0, d), ...ante(.01, w - .01, .07, h - .01, d, Math.max(1, Math.round(w / .5)), h > 1.2)] },
  cassettiera_misura: { cat: "misura", n: t("Mobile a cassetti su misura", "Custom chest of drawers"), w: 100, d: 50, h: 90, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .06, 0, d - .04), B("c", 0, w, .06, h, 0, d), ...cassetti(.01, w - .01, .07, h - .01, d, Math.max(1, Math.round((h - .07) / .22)))] },
  scaffale_misura: { cat: "misura", n: t("Scaffale a giorno su misura", "Custom open shelving"), w: 100, d: 40, h: 200, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, w, 0, h, 0, .015), B("c", 0, .025, 0, h, 0, d), B("c", w - .025, w, 0, h, 0, d), B("c", 0, w, 0, .025, 0, d), B("c", 0, w, h - .025, h, 0, d)], n = Math.max(1, Math.round(h / .38));
      for (let i = 1; i < n; i++) L.push(B("c", .025, w - .025, h * i / n, h * i / n + .02, .015, d)); return L; } },
  mobile_sottotetto: { cat: "misura", n: t("Mobile sotto il tetto", "Under-roof cabinet"), w: 120, d: 70, h: 130, h2: 50, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h, x) => { const hb = Math.min(h, x?.h2 ?? .5), L = [B("ner", .01, w - .01, 0, .06, 0, d - .04), Pz("c", 0, w, .06, 0, d, hb, h)], n = Math.max(1, Math.round(w / .5));
      L.push(fessuraO(.07, .01, w - .01, d)); for (let i = 1; i < n; i++) L.push(fessuraV(w * i / n, .07, h - .03, d));
      for (let i = 0; i < n; i++) { const sx = w * (i + .5) / n; L.push(B("acc", sx - .04, sx + .04, Math.min(h - .1, .5) - .007, Math.min(h - .1, .5) + .007, d, d + .02)); }
      return L; } },
  libreria_sottotetto: { cat: "misura", n: t("Libreria sotto il tetto", "Under-roof bookcase"), w: 120, d: 40, h: 130, h2: 70, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h, x) => { const hb = Math.min(h, x?.h2 ?? .7), L = [B("c", 0, w, 0, .02, 0, d), Pz("c", 0, .025, .02, 0, d, hb, h), Pz("c", w - .025, w, .02, 0, d, hb, h), Pz("c", .025, w - .025, Math.min(hb, h) - .02, 0, d, hb, h), B("c", 0, w, 0, Math.min(hb, h), 0, .012)];
      for (let y = .36; y < Math.min(hb, h) - .1; y += .34) L.push(B("c", .025, w - .025, y, y + .02, .012, d), ...libri(w, d, y - .32, y, Math.round(y * 10)));
      return L; } },
  /* ---------- riscaldamento (0.8.20.9): termosifoni e termoarredo; collegati a un termostato o a una valvola si scaldano (rossi) quando scaldano ---------- */
  termosifone: { cat: "caldo", n: t("Termosifone", "Radiator"), w: 80, d: 10, h: 60, q: 12, mat: "bianco", muro: 1, sospeso: 1, lega: "caldo",
    parti: (w, d, h) => { const n = Math.max(2, Math.round(w / .08)), p = w / n, L = [];
      for (let i = 0; i < n; i++) L.push(B("rad", i * p + .006, (i + 1) * p - .006, .02, h - .02, .025, d));
      L.push(B("rad", 0, w, .05, .09, .035, d - .02), B("rad", 0, w, h - .09, h - .05, .035, d - .02), C("acc", w - .03, d * .6, .012, -.08, .02), B("acc", w - .045, w - .015, -.1, -.06, d * .4, d * .8));
      return L; } },
  termosifone_ghisa: { cat: "caldo", n: t("Termosifone in ghisa", "Cast-iron radiator"), w: 90, d: 16, h: 75, q: 0, mat: "bianco", muro: 1, lega: "caldo",
    parti: (w, d, h) => { const n = Math.max(3, Math.round(w / .07)), p = w / n, L = [];
      for (let i = 0; i < n; i++) { const x0 = i * p + .008, x1 = (i + 1) * p - .008; L.push(B("rad", x0, x1, .1, h, .02, d - .02), C("rad", (x0 + x1) / 2, d / 2, (x1 - x0) / 2, h - .01, h + .01)); }
      L.push(B("rad", .02, .05, 0, .12, .03, d - .03), B("rad", w - .05, w - .02, 0, .12, .03, d - .03)); return L; } },
  termoarredo: { cat: "caldo", n: t("Termoarredo del bagno", "Towel radiator"), w: 50, d: 8, h: 120, q: 20, mat: "bianco", muro: 1, sospeso: 1, lega: "caldo",
    parti: (w, d, h) => { const L = [C("rad", .025, d / 2, .016, 0, h), C("rad", w - .025, d / 2, .016, 0, h)];
      for (let y = .05, k = 0; y < h - .03; y += k % 5 === 4 ? .09 : .045, k++) L.push(B("rad", .02, w - .02, y, y + .022, d / 2 - .011, d / 2 + .011));
      return L; } },
  /* condizionatore (0.8.20.10): lo split a muro, collegato al clima della stanza: la spia e il bagliore sono azzurri quando raffresca,
     arancioni quando scalda; l'aletta si apre quando lavora (vista3d.js → statiMobili) */
  condizionatore: { cat: "caldo", n: t("Condizionatore (split)", "Air conditioner (split)"), w: 90, d: 22, h: 30, q: 215, mat: "bianco", mats: ["bianco", "nero", "metallo"], muro: 1, sospeso: 1, intero: 1, lega: "clima",
    parti: (w, d, h) => [B("c", 0, w, .05, h, 0, d - .02), B("c", .01, w - .01, .07, h - .01, d - .02, d), B("a", .02, w - .02, 0, .05, 0, d - .05), B("ner", .04, w - .04, .045, .06, d - .06, d - .035),
      B("led", w - .09, w - .04, h - .08, h - .07, d, d + .003), B("led", .04, w - .04, .062, .07, d - .05, d - .04)] },
  /* ---------- luci (0.8.20.9: lampadari, plafoniere, faretti, applique, strisce LED) ---------- */
  lampadario: { cat: "luci", n: t("Lampadario", "Chandelier"), w: 70, d: 70, h: 70, q: 195, mat: "metallo", mats: ["metallo", "nero", "legno", "bianco"], sospeso: 1, tondo: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h * .38, d / 2],
    parti: (w, d, h) => { const c = w / 2, r = w * .36, L = [C("c", c, c, .012, h * .45, h), C("c", c, c, .06, h - .02, h, .07), C("c", c, c, .05, h * .32, h * .48, .035)];
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, x = c + Math.cos(a) * r, z = c + Math.sin(a) * r; L.push(B("c", Math.min(c, x) - .006, Math.max(c, x) + .006, h * .36, h * .38, Math.min(c, z) - .006, Math.max(c, z) + .006), C("par", x, z, .045, h * .36, h * .5, .065)); }
      return L; } },
  plafoniera: { cat: "luci", n: t("Plafoniera", "Ceiling light"), w: 40, d: 40, h: 10, q: 258, mat: "bianco", mats: ["bianco", "metallo", "nero"], sospeso: 1, tondo: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, 0, d / 2],
    parti: (w, d, h) => [C("c", w / 2, w / 2, w / 2, h - .02, h), C("par", w / 2, w / 2, w * .42, 0, h - .02, w / 2 - .01)] },
  sospensione: { cat: "luci", n: t("Lampada a sospensione", "Pendant light"), w: 35, d: 35, h: 100, q: 165, mat: "nero", mats: ["nero", "bianco", "metallo", "legno"], sospeso: 1, tondo: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, .08, d / 2],
    parti: (w, d, h) => { const c = w / 2; return [C("c", c, c, .05, h - .02, h), C("ner", c, c, .004, .22, h - .02), C("c", c, c, w / 2, 0, .22, .035), Sf("par", c, .07, c, .05)]; } },
  applique: { cat: "luci", n: t("Applique", "Wall light"), w: 30, d: 15, h: 25, q: 180, mat: "metallo", mats: ["metallo", "nero", "bianco", "legno"], sospeso: 1, muro: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h / 2, d * .7],
    parti: (w, d, h) => [B("c", w * .3, w * .7, h * .25, h * .75, 0, .02), B("c", w / 2 - .01, w / 2 + .01, h * .45, h * .55, .02, d * .45), C("par", w / 2, d * .65, w * .28, h * .2, h * .8, w * .2)] },
  faretti: { cat: "luci", n: t("Binario con faretti", "Track spotlights"), w: 100, d: 8, h: 14, q: 250, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, 0, d / 2],
    parti: (w, d, h) => { const L = [B("c", 0, w, h - .03, h, d / 2 - .02, d / 2 + .02)], n = Math.max(2, Math.round(w / .35));
      for (let i = 0; i < n; i++) { const x = w * (i + .5) / n; L.push(C("c", x, d / 2, .008, h * .45, h - .03), C("c", x, d / 2, .035, .02, h * .45, .03), C("par", x, d / 2, .028, 0, .02)); }
      return L; } },
  striscia_led: { cat: "luci", n: t("Striscia LED", "LED strip"), w: 200, d: 2, h: 1.5, q: 240, mat: "bianco", sospeso: 1, muro: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, 0, d],
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d * .5), B("par", 0, w, 0, h, d * .5, d)] },
  /* ---------- luci e decoro ---------- */
  lampada_terra: { cat: "luci", n: t("Lampada da terra", "Floor lamp"), w: 45, d: 45, h: 165, intero: 1, mat: "metallo", mats: ["metallo", "nero", "bianco", "legno"], lega: "luce", luce: (w, d, h) => [w / 2, h - .16, d / 2],
    parti: (w, d, h) => { const r = Math.min(w, d) / 2; return [C("c", w / 2, d / 2, r * .62, 0, .025, r * .58), C("c", w / 2, d / 2, .012, .025, h - .25), C("par", w / 2, d / 2, r * .95, h - .32, h, r * .7)]; } },
  lampada_tavolo: { cat: "luci", n: t("Lampada da tavolo", "Table lamp"), w: 26, d: 26, h: 45, q: 50, mat: "bianco", mats: ["bianco", "nero", "metallo", "legno"], sospeso: 1, lega: "luce", luce: (w, d, h) => [w / 2, h * .76, d / 2],
    parti: (w, d, h) => { const r = Math.min(w, d) / 2; return [C("c", w / 2, d / 2, r * .55, 0, .02, r * .5), C("c", w / 2, d / 2, r * .26, .02, h * .55, r * .16), C("par", w / 2, d / 2, r, h * .55, h, r * .72)]; } },
  tappeto: { cat: "decoro", n: t("Tappeto", "Rug"), w: 200, d: 140, h: 1.5, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], piatto: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("a", .1, w - .1, h, h + .002, .1, d - .1), B("c", .16, w - .16, h + .002, h + .003, .16, d - .16)] },
  pianta: { cat: "decoro", n: t("Pianta", "Plant"), w: 50, d: 50, h: 120, intero: 1,
    parti: (w, d, h) => { const r = Math.min(w, d) / 2, hv = Math.min(.42, h * .3), cx = w / 2, cz = d / 2, rf = Math.min(r * .78, (h - hv) * .28);
      return [C("vas", cx, cz, r * .62, 0, hv, r * .8), C("ter", cx, cz, r * .74, hv - .03, hv - .01), Sf("ver", cx, hv + rf * 1.1, cz, rf), Sf("ver2", cx - rf * .55, hv + rf * 2, cz + rf * .3, rf * .8),
        Sf("ver", cx + rf * .5, hv + rf * 2.5, cz - rf * .35, rf * .74), Sf("ver2", cx, Math.max(hv + rf * 2.7, h - rf * .62), cz, rf * .62)]; } },
});
function letto(w, d, h) {
  const L = [...gambe("ner", w, d, .1, .05, .04), B("c", 0, w, .1, .32, .05, d), B("c", 0, w, 0, h, 0, .06), B("len", .03, w - .03, .32, .52, .07, d - .03), B("cop", .015, w - .015, .3, .555, Math.min(.62, d * .32), d - .015)];
  const n = w > 1.2 ? 2 : 1, pw = (w - .12) / n;
  for (let i = 0; i < n; i++) L.push(B("len2", .06 + i * pw + .02, .06 + (i + 1) * pw - .02, .52, .62, .1, .42));
  return L;
}

/** le categorie del pannello: [chiave, icona, nome] */
export const CATEGORIE = () => [["soggiorno", "🛋️", t("Soggiorno", "Living room")], ["camera", "🛏️", t("Camera", "Bedroom")], ["tavoli", "🪑", t("Tavoli e studio", "Tables and study")],
  ["cucina", "🍳", t("Cucina", "Kitchen")], ["bagno", "🛁", t("Bagno", "Bathroom")], ["lavanderia", "🧺", t("Lavanderia", "Laundry")], ["ingresso", "🚪", t("Ingresso", "Hallway")],
  ["luci", "💡", t("Luci", "Lights")], ["caldo", "🌡️", t("Clima e riscaldamento", "Climate and heating")], ["decoro", "🪴", t("Decoro", "Decor")], ["struttura", "🏛️", t("Pilastri e travi", "Pillars and beams")], ["misura", "📐", t("Su misura e sottotetto", "Custom and under the roof")]];

let CACHE = null, LINGUA = null;
/** la scheda di un tipo di mobile (null se non esiste più) */
export function def(k) { const l = t("it", "en"); if (!CACHE || LINGUA !== l) { CACHE = CATALOGO(); LINGUA = l; } return CACHE[k] || null; }
export const tipi = () => { def("x"); return Object.keys(CACHE); };
const num = (v, a, b, d) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d;
/** le misure di un mobile in metri (quelle scelte, altrimenti quelle della libreria) e il materiale */
export function misure(m) {
  const D = def(m.k) || { w: 50, d: 50, h: 50 }, w = num(m.w, .1, 6, D.w / 100);
  const h = num(m.h, .01, 3, D.h / 100);
  return { w, d: D.tondo ? w : num(m.d, .1, 6, D.d / 100), h, q: D.sospeso ? num(m.q, 0, 3, (D.q || 0) / 100) : 0,
    mat: D.mats ? (D.mats.includes(m.mat) ? m.mat : D.mat) : D.mat || "bianco", ...(D.h2 ? { h2: num(m.h2, .05, h, Math.min(h, D.h2 / 100)) } : {}) };
}
/** le forme del mobile con le sue misure */
export function forme(m) { const D = def(m.k); if (!D) return []; const x = misure(m); try { return D.parti(x.w, x.d, x.h, x); } catch (e) { console.warn("casa3d mobile", m.k, e); return []; } }
