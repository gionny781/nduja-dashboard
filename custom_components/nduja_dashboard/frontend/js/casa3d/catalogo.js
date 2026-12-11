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
  legno: [t("Legno", "Wood"), "#b98a5e", .72, 0], noce: [t("Noce", "Walnut"), "#7a5233", .7, 0], tessuto_chiaro: [t("Tessuto chiaro", "Light fabric"), "#d8d1c4", .96, 0], tessuto_scuro: [t("Tessuto scuro", "Dark fabric"), "#525a68", .96, 0],
  bianco: [t("Bianco", "White"), "#eceae5", .45, 0], nero: [t("Nero", "Black"), "#2e3036", .5, 0], metallo: [t("Metallo", "Metal"), "#a9afb7", .32, .75],
  intonaco: [t("Intonaco", "Plaster"), "#e9e5de", .92, 0], cemento: [t("Cemento", "Concrete"), "#a9a69f", .95, 0], pietra: [t("Pietra", "Stone"), "#b7a58a", .98, 0], mattoni: [t("Mattoni", "Brick"), "#a65a3f", .95, 0],
  terracotta: [t("Terracotta", "Terracotta"), "#b46c4a", .85, 0],
});
/** i colori fissi: [colore, ruvidità, metallo, trasparenza] */
export const RUOLI = {
  ner: ["#2a2c31", .55, 0], acc: ["#b9bec6", .3, .7], cer: ["#f5f5f3", .22, 0], cer2: ["#e3e9ec", .18, 0], sed: ["#fbfbfa", .3, 0], vet: ["#bfe3f5", .06, .1, .28],
  sch: ["#16181d", .2, .1], par: ["#efe5cf", .85, 0], len: ["#f2f0ea", .95, 0], len2: ["#ffffff", .95, 0], cop: ["#8ea3b9", .95, 0], pia: ["#3b3d43", .35, 0],
  lav: ["#8c929a", .3, .6], fuoco: ["#16171b", .12, 0], forno: ["#1d2026", .1, 0], led: ["#1b2a3d", .3, 0], pan: ["#dfe2e6", .4, 0], ces: ["#5c626b", .35, .5],
  pal: ["#c7ccd3", .4, .3], vas: ["#b46c4a", .8, 0], ter: ["#4a3628", 1, 0], ver: ["#4f8f54", .85, 0], ver2: ["#3b7444", .85, 0],
  rad: ["#f1f1ee", .38, .05], pel: ["#a8784f", 1, 0], leg: ["#c89a63", .7, 0], spe: ["#c4d3dc", .12, .15], pel2: ["#e2c8a4", 1, 0], acq: ["#5fb7e6", .05, 0, .35], lib1: ["#b5523f", .8, 0], lib2: ["#3f6f9e", .8, 0], lib3: ["#d0a24a", .8, 0], lib4: ["#5d8a5e", .8, 0], taglio: ["#353a45", .8, 0],
};
RUOLI.gua = ["#4a4d52", .8, .2];
/* 0.8.28, giardino: i verdi di siepi e piante (due toni ciascuno), i fiori, i tronchi e i frutti */
export const VERDI = { scuro: ["#2e5a32", "#3d6e3f"], medio: ["#467d3b", "#5b9248"], chiaro: ["#6e9e45", "#88b457"], oro: ["#8e9b38", "#aab24b"], rosso: ["#7a3b31", "#94503c"], argento: ["#7f9170", "#98a887"] };
const FIORI = { rosa: "#e483ad", bianco: "#f4f1e8", giallo: "#ecc94b", lilla: "#a77fd6", rosso: "#d2453c", arancio: "#ee8a3a" };
for (const [k, [a, b]] of Object.entries(VERDI)) { RUOLI["v_" + k] = [a, .92, 0]; RUOLI["v_" + k + "2"] = [b, .9, 0]; }
for (const [k, c] of Object.entries(FIORI)) RUOLI["fi_" + k] = [c, .8, 0];
Object.assign(RUOLI, { tro: ["#6a4b33", .95, 0], tro_p: ["#8a7458", .95, 0], tro_p2: ["#76624a", .95, 0], tro_u: ["#6f675a", .95, 0], fr_arance: ["#f08a1c", .6, 0], fr_limoni: ["#f2d43a", .6, 0], fr_mele: ["#c8322b", .55, 0] });
RUOLI.teg = ["#a9532f", .75, 0]; RUOLI.ard = ["#3f4247", .7, .05]; RUOLI.pol = ["#dde8ee", .15, 0, .45]; RUOLI.mur = ["#ece8e1", .9, 0];   // tegole, ardesia, policarbonato, muratura (0.8.24.4)   // guaina e lamiera della copertura (0.8.24.3)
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
/** la base a stella delle sedie da ufficio: due barre incrociate e cinque rotelle */
const razze = (c, z, r, ro) => [B("ner", c - r * .95, c + r * .95, .05, .085, z - .022, z + .022), B("ner", c - .022, c + .022, .05, .085, z - r * .95, z + r * .95),
  ...[0, 1, 2, 3, 4].map(i => Sf("ner", c + Math.cos(i * 1.2566) * r, ro, z + Math.sin(i * 1.2566) * r, ro))];
/* 0.8.24.3: il grigliato a rombi in un riquadro verticale. Su un fianco (piano x = x0…x1, nel riquadro z0…z1 × y0…y1) o davanti (piano z = z0…z1,
   nel riquadro x0…x1 × y0…y1): listelli a 45° nei due versi, tagliati sul bordo, più la cornice */
function grigliato(r, fianco, p0, p1, a0, a1, y0, y1, passo = .16) {
  const L = [], sp = .025, lato = (u0, u1, v0, v1) => fianco ? B(r, p0, p1, v0, v1, u0, u1) : B(r, u0, u1, v0, v1, p0, p1);
  L.push(lato(a0, a1, y0, y0 + .05), lato(a0, a1, y1 - .05, y1), lato(a0, a0 + .05, y0, y1), lato(a1 - .05, a1, y0, y1));
  const W = a1 - a0, H = y1 - y0;
  for (const sg of [1, -1]) for (let c = -H; c < W; c += passo) {
    /* la retta v = sg·(u − c) (u da 0 a W, v da 0 a H), tagliata nel riquadro */
    const ua = sg > 0 ? Math.max(0, c) : Math.max(0, c - H), ub = sg > 0 ? Math.min(W, c + H) : Math.min(W, c);
    if (ub - ua < .02) continue;
    const va = sg > 0 ? ua - c : c - ua, len = (ub - ua) * Math.SQRT2, ang = sg > 0 ? -Math.PI / 4 : Math.PI / 4;
    const u = a0 + ua, v = y0 + va;
    if (fianco) L.push(B(r, p0 + .01, p1 - .01, v - sp / 2, v + sp / 2, u, u + len, { rx: ang, ox: [v, u] }));
    else L.push(B(r, u, u + len, v - sp / 2, v + sp / 2, p0 + .01, p1 - .01, { rz: -ang, o: [u, v] }));
  }
  return L;
}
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
    sospeso (appeso o appoggiato sopra un altro mobile), tondo, intero (non si taglia con i muri: lampade e piante), alSoffitto (posato è alto fino al soffitto; sospeso: appeso sotto il soffitto), strutt (può stare dentro i muri: pilastri), lega (media | luce | elettro | elettro2 | caldo | clima | robot), asimm (si può specchiare: m.sx),
    tipo (e tipo2 per la seconda macchina di elettro2), anim, luce(w,d,h), h2 (cm: altezza dietro, per i mobili sotto il tetto), parti(w,d,h,x) } } */
export const CATALOGO = () => ({
  /* ---------- soggiorno ---------- */
  divano2: { cat: "soggiorno", n: t("Divano 2 posti", "2-seat sofa"), w: 165, d: 90, h: 85, mat: "tessuto_scuro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1, parti: (w, d, h) => divano(w, d, h, 2) },
  divano3: { cat: "soggiorno", n: t("Divano 3 posti", "3-seat sofa"), w: 225, d: 92, h: 85, mat: "tessuto_scuro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1, parti: (w, d, h) => divano(w, d, h, 3) },
  divano_angolo: { asimm: 1, cat: "soggiorno", n: t("Divano ad angolo", "Corner sofa"), w: 265, d: 175, h: 85, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const ys = Math.min(.42, h * .5), p = Math.min(.95, d * .6, w * .4), br = .17, L = [...gambe("ner", w, d, .08, .04, .06)];
      L.push(B("c", 0, w, .08, ys, .1, p), B("c", w - p, w, .08, ys, p, d), B("c", 0, w, .08, h, 0, .21), B("c", w - .21, w, .08, h, .21, d), B("c", 0, br, .08, ys + .2, .1, p));
      const lw = (w - p - br) / 2;
      for (let i = 0; i < 2; i++) L.push(B("a", br + i * lw + .006, br + (i + 1) * lw - .006, ys, ys + .1, .21, p - .03));
      L.push(B("a", w - p + .006, w - .216, ys, ys + .1, .21, d - .03), B("a", br + .02, w - .23, ys + .02, h - .05, .21, .36), B("a", w - .36, w - .216, ys + .02, h - .05, .38, d - .06));
      return L; } },
  poltrona: { cat: "soggiorno", n: t("Poltrona", "Armchair"), w: 85, d: 85, h: 85, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 0, parti: (w, d, h) => divano(w, d, h, 1) },
  tavolino: { cat: "soggiorno", n: t("Tavolino", "Coffee table"), w: 110, d: 60, h: 40, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"],
    parti: (w, d, h) => [B("c", 0, w, h - .04, h, 0, d), B("c", .05, w - .05, h * .28, h * .28 + .02, .05, d - .05), ...gambe("c", w, d, h - .04, .035, .04)] },
  mobile_tv: { asimm: 1, cat: "soggiorno", n: t("Mobile TV con TV", "TV unit with TV"), w: 180, d: 45, h: 50, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, lega: "media",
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
  consolle_trucco: { asimm: 1, cat: "camera", n: t("Consolle trucco con specchio", "Vanity table with mirror"), w: 110, d: 45, h: 160, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1, lega: "luce", luce: (w, d, h) => [w / 2, 1.2, .1],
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
  scrivania: { asimm: 1, cat: "tavoli", n: t("Scrivania", "Desk"), w: 140, d: 70, h: 75, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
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
  penisola: { asimm: 1, cat: "cucina", n: t("Penisola con piano snack", "Peninsula with breakfast bar"), w: 180, d: 90, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"],
    parti: (w, d, h) => { const L = [B("ner", .03, w - .03, 0, .1, 0, d - .35), B("c", 0, w, .1, h - .04, 0, d - .3), B("pia", 0, w, h - .04, h, 0, d)], n = Math.max(1, Math.round(w / .6));
      for (let i = 1; i < n; i++) L.push(fessuraV(w * i / n, .12, h - .06, 0)); return L; } },
  sgabello: { cat: "cucina", n: t("Sgabello", "Bar stool"), w: 40, d: 40, h: 75, mat: "legno", mats: ["legno", "nero", "bianco", "metallo"], passa: 1, tondo: 1,
    parti: (w, d, h) => { const c = w / 2; return [C("ner", c, c, w * .4, 0, .02, w * .36), C("ner", c, c, .025, .02, h - .05), C("ner", c, c, w * .3, h * .35, h * .35 + .015), C("c", c, c, w / 2, h - .05, h)]; } },
  mensola: { cat: "cucina", n: t("Mensola", "Shelf"), w: 80, d: 25, h: 3, q: 150, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d)] },
  base_angolo: { asimm: 1, cat: "cucina", n: t("Base ad angolo", "Corner base unit"), w: 90, d: 90, h: 90, mat: "bianco", mats: ["legno", "bianco", "nero"], muro: 1,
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
  divano_chaise: { asimm: 1, cat: "soggiorno", n: t("Divano con chaise longue", "Sofa with chaise longue"), w: 260, d: 160, h: 85, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const dd = Math.min(.95, d * .6), L = divano(w, dd, h, 3), sb = Math.min(.22, dd * .26), ys = Math.min(.42, h * .5);
      L.push(B("c", w - .75, w - .17, .08, ys, dd, d), B("a", w - .74, w - .18, ys, ys + .1, dd - .03, d - .03), B("c", w - .17, w, .08, Math.min(h, ys + .2), dd, d), ...gambe("ner", .6, d - dd, .08, .04, .04).map(f => sposta([f], w - .77, 0, dd)[0]));
      void sb; return L; } },
  stufa: { cat: "caldo", n: t("Stufa", "Stove"), w: 50, d: 50, h: 110, mat: "nero", mats: ["nero", "bianco", "metallo"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("fuoco", w * .15, w * .85, h * .3, h * .72, d, d + .006), B("forno", w * .2, w * .8, h * .34, h * .5, d + .006, d + .008), B("ner", w * .1, w * .9, h - .02, h, .03, d - .03), C("ner", w / 2, .12, .05, h, h + .45)] },
  camino: { cat: "caldo", n: t("Camino", "Fireplace"), w: 120, d: 40, h: 110, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w * .18, 0, h - .08, 0, d), B("c", w * .82, w, 0, h - .08, 0, d), B("c", 0, w, h - .3, h - .08, 0, d), B("a", -.03, w + .03, h - .08, h, 0, d + .04), B("fuoco", w * .18, w * .82, 0, h - .3, 0, d * .6),
      B("forno", w * .25, w * .75, .02, .12, d * .2, d * .5)] },
  /* ================= 0.8.20.11: bagno, specchi, cameretta, accessori, studio, librerie, casa ================= */
  /* ---------- bagno ---------- */
  vasca_angolare: { asimm: 1, cat: "bagno", n: t("Vasca angolare", "Corner bathtub"), w: 140, d: 140, h: 58, mat: "bianco", muro: 1,
    parti: (w, d, h) => { const k = [1, d / w], q = [0, Math.PI / 2]; return [C("cer", 0, 0, w, 0, h, w, { th: q, sc: k }), B("cer", 0, w, 0, h, 0, .012), B("cer", 0, .012, 0, h, 0, d),
      C("cer2", .06, .06, w - .2, h - .004, h + .001, w - .2, { th: q, sc: k }), C("ner", w * .34, d * .34, .03, h - .002, h + .003), C("acc", .13, .13, .016, h, h + .16), B("acc", .12, .3, h + .14, h + .16, .12, .145),
      B("acc", .3, .32, h + .1, h + .16, .12, .145)]; } },
  mobile_bagno: { cat: "bagno", n: t("Mobile bagno sospeso con lavabo", "Wall-hung vanity with basin"), w: 80, d: 46, h: 50, q: 35, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h - .04, 0, d - .01), ...cassetti(.01, w - .01, .01, h - .05, d - .01, 2), B("cer", 0, w, h - .04, h, 0, d), B("cer2", .1, w - .1, h - .002, h + .001, .1, d - .07),
      C("ner", w / 2, d / 2 + .02, .02, h - .001, h + .002), C("acc", w / 2, .07, .014, h, h + .2), B("acc", w / 2 - .01, w / 2 + .01, h + .18, h + .2, .07, .18)] },
  specchio_bagno: { cat: "bagno", n: t("Specchio tondo del bagno", "Round bathroom mirror"), w: 70, d: 3, h: 70, q: 120, mat: "nero", mats: ["nero", "metallo", "legno", "bianco"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [Cz("c", w / 2, h / 2, w / 2, 0, d, { sc: [1, h / w] }), Cz("spe", w / 2, h / 2, w / 2 - .02, d, d + .004, { sc: [1, (h - .04) / (w - .04)] })] },
  portasciugamani: { cat: "bagno", n: t("Portasciugamani a parete", "Wall towel rail"), w: 60, d: 12, h: 45, q: 90, mat: "metallo", mats: ["metallo", "nero", "legno"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", .02, .04, 0, h, 0, .03), B("c", w - .04, w - .02, 0, h, 0, .03), B("c", 0, w, h - .03, h, .02, d), B("c", 0, w, h * .45, h * .45 + .02, .02, d),
      B("len", .06, w - .06, h * .1, h - .01, d - .05, d - .02), B("cop", .1, w - .1, h * .3, h * .45 + .02, d - .055, d - .01)] },
  cesto_biancheria: { cat: "bagno", n: t("Cesto della biancheria", "Laundry basket"), w: 40, d: 40, h: 60, mat: "legno", mats: ["legno", "bianco", "tessuto_chiaro", "tessuto_scuro"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2 * .9, 0, h, w / 2), C("a", w / 2, d / 2, w / 2 + .006, h - .05, h), Sf("len", w / 2, h - .02, d / 2, w * .3, { sc: [1, .4, 1] })] },
  mobile_colonna_bagno: { cat: "bagno", n: t("Colonna del bagno", "Bathroom tall cabinet"), w: 35, d: 30, h: 170, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .05, 0, d - .03), B("c", 0, w, .05, h, 0, d), ...ante(.01, w - .01, .06, h * .55, d, 1, false), ...ante(.01, w - .01, h * .55 + .01, h - .01, d, 1, true)] },
  /* ---------- specchi (camera) ---------- */
  specchio_tondo: { cat: "camera", n: t("Specchio tondo", "Round mirror"), w: 80, d: 3, h: 80, q: 110, mat: "legno", mats: ["legno", "metallo", "nero", "bianco"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [Cz("c", w / 2, h / 2, w / 2, 0, d, { sc: [1, h / w] }), Cz("spe", w / 2, h / 2, w / 2 - .025, d, d + .004, { sc: [1, (h - .05) / (w - .05)] })] },
  specchio_ovale: { cat: "camera", n: t("Specchio ovale", "Oval mirror"), w: 60, d: 3, h: 100, q: 100, mat: "metallo", mats: ["metallo", "legno", "nero", "bianco"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [Cz("c", w / 2, h / 2, w / 2, 0, d, { sc: [1, h / w] }), Cz("spe", w / 2, h / 2, w / 2 - .025, d, d + .004, { sc: [1, (h - .05) / (w - .05)] })] },
  specchio_arco: { cat: "camera", n: t("Specchio ad arco (mezzaluna)", "Arched mirror"), w: 70, d: 3, h: 110, q: 60, mat: "nero", mats: ["nero", "metallo", "legno", "bianco"], muro: 1, sospeso: 1,
    parti: (w, d, h) => { const r = w / 2, hr = Math.max(.05, h - r), a = [Math.PI / 2, Math.PI]; return [B("c", 0, w, 0, hr, 0, d), Cz("c", r, hr, r, 0, d, { th: a }), B("spe", .025, w - .025, .025, hr, d, d + .004), Cz("spe", r, hr, r - .025, d, d + .004, { th: a })]; } },
  specchio_semicerchio: { cat: "camera", n: t("Specchio a semicerchio", "Half-moon mirror"), w: 100, d: 3, h: 50, q: 120, mat: "legno", mats: ["legno", "metallo", "nero", "bianco"], muro: 1, sospeso: 1,
    parti: (w, d, h) => { const a = [Math.PI / 2, Math.PI], k = [1, h / (w / 2)]; return [Cz("c", w / 2, 0, w / 2, 0, d, { th: a, sc: k }), Cz("spe", w / 2, .02, w / 2 - .025, d, d + .004, { th: a, sc: [1, (h - .04) / (w / 2 - .025)] })]; } },
  specchio_terra: { cat: "camera", n: t("Specchio da terra", "Floor mirror"), w: 60, d: 35, h: 175, mat: "legno", mats: ["legno", "metallo", "nero", "bianco"], muro: 1,
    parti: (w, d, h) => { const r = w / 2, hr = h - r, a = [Math.PI / 2, Math.PI]; return [B("c", 0, w, 0, hr, 0, .03), Cz("c", r, hr, r, 0, .03, { th: a }), B("spe", .03, w - .03, .03, hr, .03, .034), Cz("spe", r, hr, r - .03, .03, .034, { th: a }),
      B("c", 0, w, 0, .05, .03, d)]; } },
  /* ---------- 🧸 cameretta ---------- */
  culla: { cat: "bimbi", n: t("Culla", "Cradle"), w: 55, d: 95, h: 90, mat: "bianco", mats: ["bianco", "legno"],
    parti: (w, d, h) => { const L = [...gambe("c", w, d, .45, .04, .02), B("c", .02, w - .02, .42, .46, .02, d - .02), B("len", .04, w - .04, .46, .55, .04, d - .04), B("cop", .05, w - .05, .55, .57, d * .4, d - .05), B("len2", .1, w - .1, .55, .6, .06, .25)];
      for (const z of [.02, d - .04]) L.push(B("c", .02, w - .02, h - .04, h, z, z + .02)); for (const x of [.02, w - .04]) { L.push(B("c", x, x + .02, h - .04, h, .02, d - .02)); for (let z = .08; z < d - .06; z += .07) L.push(B("c", x, x + .02, .46, h - .04, z, z + .015)); }
      return L; } },
  lettino: { cat: "bimbi", n: t("Lettino con le sbarre", "Cot with bars"), w: 75, d: 135, h: 95, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, .05, 0, h, 0, .05), B("c", w - .05, w, 0, h, 0, .05), B("c", 0, .05, 0, h, d - .05, d), B("c", w - .05, w, 0, h, d - .05, d), B("c", .04, w - .04, .3, .34, .04, d - .04),
      B("len", .05, w - .05, .34, .45, .05, d - .05), B("cop", .06, w - .06, .45, .47, d * .45, d - .06), B("len2", .12, w - .12, .45, .52, .07, .3)];
      for (const x of [0, w - .05]) L.push(B("c", x, x + .05, h - .05, h, .05, d - .05)); for (const z of [0, d - .05]) L.push(B("c", .05, w - .05, h - .05, h, z, z + .05));
      for (let z = .12; z < d - .08; z += .08) for (const x of [.01, w - .03]) L.push(B("c", x, x + .02, .34, h - .05, z, z + .02));
      for (let x = .12; x < w - .08; x += .08) for (const z of [.01, d - .03]) L.push(B("c", x, x + .02, .34, h - .05, z, z + .02));
      return L; } },
  letto_castello: { asimm: 1, cat: "bimbi", n: t("Letto a castello", "Bunk bed"), w: 97, d: 205, h: 165, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [];
      for (const [x, z] of [[0, 0], [w - .06, 0], [0, d - .06], [w - .06, d - .06]]) L.push(B("c", x, x + .06, 0, h, z, z + .06));
      for (const y of [.25, h * .62]) { L.push(B("c", .03, w - .03, y, y + .05, .03, d - .03), B("len", .05, w - .05, y + .05, y + .2, .05, d - .05), B(y < .5 ? "cop" : "lib2", .05, w - .05, y + .2, y + .22, d * .4, d - .05), B("len2", .12, w - .12, y + .2, y + .3, .08, .4)); }
      L.push(B("c", 0, .06, h * .62 + .25, h - .01, .06, d - .06), B("c", w - .06, w, h * .62 + .25, h - .01, .06, d * .6));
      for (let y = .45; y < h * .62 + .2; y += .28) L.push(B("c", w - .02, w + .03, y, y + .03, d * .62, d - .1));
      L.push(B("c", w, w + .04, 0, h * .62 + .25, d * .62 - .02, d * .62 + .02), B("c", w, w + .04, 0, h * .62 + .25, d - .12, d - .08));
      return L; } },
  peluche: { cat: "bimbi", n: t("Peluche (orsetto)", "Teddy bear"), w: 30, d: 25, h: 35, mat: "legno",
    parti: (w, d, h) => { const c = w / 2, z = d / 2, s = h / .35; return [Sf("pel", c, .1 * s, z, .1 * s, { sc: [1, 1.1, .85] }), Sf("pel", c, .25 * s, z, .075 * s), Sf("pel", c - .055 * s, .31 * s, z, .028 * s), Sf("pel", c + .055 * s, .31 * s, z, .028 * s),
      Sf("pel2", c, .235 * s, z + .06 * s, .03 * s), Sf("ner", c, .245 * s, z + .085 * s, .01 * s), Sf("ner", c - .028 * s, .27 * s, z + .065 * s, .009 * s), Sf("ner", c + .028 * s, .27 * s, z + .065 * s, .009 * s),
      Sf("pel", c - .095 * s, .13 * s, z + .02, .035 * s, { sc: [1, 1.4, 1] }), Sf("pel", c + .095 * s, .13 * s, z + .02, .035 * s, { sc: [1, 1.4, 1] }), Sf("pel", c - .05 * s, .03 * s, z + .05 * s, .035 * s), Sf("pel", c + .05 * s, .03 * s, z + .05 * s, .035 * s),
      Sf("pel2", c, .1 * s, z + .065 * s, .055 * s, { sc: [1, 1, .4] })]; } },
  macchinine: { cat: "bimbi", n: t("Macchinine", "Toy cars"), w: 45, d: 30, h: 7, mat: "nero",
    parti: (w, d, h) => { const car = (x, z, r) => [B(r, x, x + .11, .012, .035, z, z + .055), B(r, x + .025, x + .08, .035, .058, z + .006, z + .049), B("vet", x + .03, x + .075, .037, .055, z + .005, z + .05),
      ...[[x + .022, z - .002], [x + .088, z - .002], [x + .022, z + .057], [x + .088, z + .057]].map(([a, b]) => Cz("ner", a, .012, .012, b - .004, b + .004))]; return [...car(.02, .02, "lib1"), ...car(.22, .05, "lib2"), ...car(.1, .17, "lib3"), ...car(.3, .2, "lib4")]; } },
  cesta_giochi: { cat: "bimbi", n: t("Cassa dei giochi", "Toy chest"), w: 70, d: 40, h: 45, mat: "bianco", mats: ["bianco", "legno"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, .02), B("c", 0, w, 0, h, d - .02, d), B("c", 0, .02, 0, h, 0, d), B("c", w - .02, w, 0, h, 0, d), B("c", 0, w, 0, .02, 0, d), B("c", 0, w, h, h + .3, -.02, 0),
      Sf("lib1", w * .25, h - .02, d / 2, .06), Sf("lib3", w * .5, h - .04, d * .4, .05), B("lib2", w * .62, w * .76, h - .1, h + .04, .08, .22), B("lib4", w * .3, w * .44, h - .06, h + .02, d * .55, d - .05), Sf("pel", w * .8, h - .02, d * .55, .06)] },
  cavallo_dondolo: { asimm: 1, cat: "bimbi", n: t("Cavallo a dondolo", "Rocking horse"), w: 30, d: 80, h: 65, mat: "legno", mats: ["legno", "bianco"],
    parti: (w, d, h) => [B("c", .02, .05, 0, .06, .02, d - .02), B("c", w - .05, w - .02, 0, .06, .02, d - .02), B("c", .04, w - .04, .06, .3, d * .3, d * .36), B("c", .04, w - .04, .06, .3, d * .64, d * .7),
      Sf("c", w / 2, .38, d / 2, .13, { sc: [.9, .8, 1.9] }), B("lib1", w / 2 - .09, w / 2 + .09, .46, .49, d * .38, d * .58), B("c", w / 2 - .06, w / 2 + .06, .4, h - .08, d * .72, d * .82), Sf("c", w / 2, h - .08, d * .86, .08, { sc: [.8, .9, 1.4] }),
      B("ner", w / 2 - .02, w / 2 + .02, .45, h, d * .66, d * .76)] },
  tenda_gioco: { cat: "bimbi", n: t("Tenda da gioco (tepee)", "Play tent (tepee)"), w: 110, d: 110, h: 150, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "bianco", "tessuto_scuro"], tondo: 1, intero: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, 0, h * .85, .05, { th: [.5, 5.3] }), C("lib1", w / 2, d / 2, .1, h * .85, h, .01), C("lib3", w / 2, d / 2, w * .35, .01, .03)] },
  tavolino_bimbi: { cat: "bimbi", n: t("Tavolino con due seggioline", "Kids' table and chairs"), w: 90, d: 60, h: 50, mat: "bianco", mats: ["bianco", "legno"],
    parti: (w, d, h) => { const L = [B("c", .15, w - .15, h - .03, h, .1, d - .1), ...sposta(gambe("c", w - .3, d - .2, h - .03, .03, .03), .15, 0, .1)];
      for (const [x, r] of [[.0, "lib1"], [w - .14, "lib2"]]) L.push(B(r, x, x + .14, .26, .29, d / 2 - .07, d / 2 + .07), B(r, x === 0 ? x : x + .11, x === 0 ? x + .03 : x + .14, .29, .5, d / 2 - .07, d / 2 + .07), ...sposta(gambe(r, .14, .14, .26, .02, .01), x, 0, d / 2 - .07));
      return L; } },
  tappeto_gioco: { cat: "bimbi", n: t("Tappeto da gioco", "Play mat"), w: 150, d: 120, h: 1.5, mat: "bianco", piatto: 1,
    parti: (w, d, h) => { const L = [B("c", 0, w, 0, h, 0, d)], R = ["lib1", "lib2", "lib3", "lib4"]; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) L.push(B(R[(i + j) % 4], .05 + i * (w - .1) / 4 + .01, .05 + (i + 1) * (w - .1) / 4 - .01, h, h + .002, .05 + j * (d - .1) / 3 + .01, .05 + (j + 1) * (d - .1) / 3 - .01)); return L; } },
  contenitori_giochi: { cat: "bimbi", n: t("Scaffale con contenitori colorati", "Shelf with coloured bins"), w: 94, d: 44, h: 91, mat: "bianco", mats: ["bianco", "legno"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, .02, 0, h, 0, d), B("c", w - .02, w, 0, h, 0, d), B("c", .02, w - .02, h - .02, h, 0, d), B("c", .02, w - .02, 0, .02, 0, d), B("c", w / 2 - .01, w / 2 + .01, .02, h - .02, 0, d)], R = ["lib1", "lib3", "lib2", "lib4", "lib1", "lib3"];
      for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) { const y = .04 + i * (h - .06) / 3, x0 = k ? w / 2 + .02 : .03; L.push(B(R[i * 2 + k], x0, x0 + w / 2 - .05, y, y + (h - .06) / 3 - .04, .02, d - .01)); } return L; } },
  costruzioni: { cat: "bimbi", n: t("Costruzioni", "Building blocks"), w: 40, d: 35, h: 20, mat: "legno",
    parti: (w, d, h) => [B("lib1", 0, .08, 0, .08, 0, .08), B("lib2", .08, .16, 0, .08, 0, .08), B("lib3", .04, .12, .08, .16, 0, .08), B("lib4", .2, .28, 0, .05, .05, .2), C("lib3", .32, .25, .04, 0, .12), B("lib1", .05, .17, 0, .04, .15, .23), C("lib2", .1, .19, .03, .04, .12)] },
  /* ---------- 🏠 accessori della casa ---------- */
  lampada_arco: { asimm: 1, cat: "luci", n: t("Lampada ad arco", "Arc floor lamp"), w: 160, d: 40, h: 200, mat: "metallo", mats: ["metallo", "nero", "bianco"], intero: 1, lega: "luce", luce: (w, d, h) => [w - .2, h - .32, d / 2],
    parti: (w, d, h) => { const L = [B("ner", 0, .34, 0, .06, d / 2 - .17, d / 2 + .17)], cx = .17, R = w - .2 - cx, n = 9; let pa = [cx, h * .45];
      L.push(C("c", cx, d / 2, .015, .06, h * .45));
      for (let i = 1; i <= n; i++) { const a = Math.PI / 2 * (1 - i / n), p = [cx + R * (1 - Math.sin(a)) , h * .45 + (h - .3 - h * .45) * Math.sin(Math.PI / 2 * i / n)]; const m = [(pa[0] + p[0]) / 2, (pa[1] + p[1]) / 2], L2 = Math.hypot(p[0] - pa[0], p[1] - pa[1]), ang = Math.atan2(p[1] - pa[1], p[0] - pa[0]);
        L.push(B("c", m[0] - L2 / 2 - .005, m[0] + L2 / 2 + .005, m[1] - .012, m[1] + .012, d / 2 - .012, d / 2 + .012, { rz: ang, o: m })); pa = p; }
      L.push(Sf("par", w - .2, h - .3, d / 2, .2, { sc: [1, .55, 1] })); return L; } },
  lampada_fungo: { cat: "luci", n: t("Lampada a fungo", "Mushroom lamp"), w: 30, d: 30, h: 35, q: 50, mat: "bianco", mats: ["bianco", "nero", "metallo"], sospeso: 1, tondo: 1, lega: "luce", luce: (w, d, h) => [w / 2, h * .72, d / 2],
    parti: (w, d, h) => [C("c", w / 2, d / 2, w * .3, 0, .02, w * .28), C("c", w / 2, d / 2, w * .09, .02, h * .6, w * .07), Sf("par", w / 2, h * .62, d / 2, w / 2, { sc: [1, (h * .38) / (w / 2), 1] })] },
  lampada_sfera: { cat: "luci", n: t("Lampada a sfera da terra", "Globe floor lamp"), w: 45, d: 45, h: 50, mat: "bianco", tondo: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h / 2, d / 2],
    parti: (w, d, h) => [C("ner", w / 2, d / 2, w * .2, 0, .03), Sf("par", w / 2, h / 2 + .01, d / 2, Math.min(w, h) / 2 - .01)] },
  lampada_treppiede: { cat: "luci", n: t("Lampada a treppiede", "Tripod lamp"), w: 60, d: 60, h: 160, mat: "legno", mats: ["legno", "nero", "metallo", "bianco"], intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h - .2, d / 2],
    parti: (w, d, h) => { const c = w / 2, y = h - .35, a = Math.atan2(c - .04, y); return [B("c", c - .016, c + .016, 0, y / Math.cos(a), d * .2, d * .2 + .03, { rz: -a, o: [c, 0] }), B("c", c - .016, c + .016, 0, y / Math.cos(a), d * .2, d * .2 + .03, { rz: a, o: [c, 0] }),
      B("c", c - .016, c + .016, 0, y, d * .75, d * .78), C("par", c, d / 2, w * .4, y - .05, h, w * .3)]; } },
  lampada_lettura: { asimm: 1, cat: "luci", n: t("Lampada da lettura (braccio)", "Reading lamp (arm)"), w: 35, d: 35, h: 145, mat: "nero", mats: ["nero", "metallo", "bianco"], intero: 1, lega: "luce", luce: (w, d, h) => [w * .8, h - .1, d / 2],
    parti: (w, d, h) => [C("c", w * .3, d / 2, .13, 0, .025), C("c", w * .3, d / 2, .012, .025, h - .1), B("c", w * .3, w * .8, h - .1, h - .08, d / 2 - .01, d / 2 + .01), C("par", w * .8, d / 2, .07, h - .2, h - .08, .04)] },
  sgabellino: { cat: "soggiorno", n: t("Sgabellino", "Low stool"), w: 35, d: 30, h: 25, mat: "legno", mats: ["legno", "bianco", "nero", "tessuto_scuro"], passa: 1,
    parti: (w, d, h) => [B("c", 0, w, h - .025, h, 0, d), B("c", .02, .045, 0, h - .025, .03, d - .03), B("c", w - .045, w - .02, 0, h - .025, .03, d - .03), B("c", .045, w - .045, .06, .08, d / 2 - .01, d / 2 + .01)] },
  tavolino_lato: { cat: "soggiorno", n: t("Tavolino portalampada", "Side table"), w: 45, d: 45, h: 55, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, h - .03, h), C("c", w / 2, d / 2, .025, .02, h - .03), C("c", w / 2, d / 2, w * .3, 0, .02)] },
  tavolini_coppia: { cat: "soggiorno", n: t("Coppia di tavolini tondi", "Pair of round coffee tables"), w: 110, d: 75, h: 42, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"],
    parti: (w, d, h) => { const r1 = d / 2, r2 = d * .34, L = [C("c", r1, d / 2, r1, h - .03, h), C("c", w - r2, d - r2, r2, h * .8 - .03, h * .8)];
      for (let i = 0; i < 3; i++) { const a = i * 2.094; L.push(C("ner", r1 + Math.cos(a) * r1 * .75, d / 2 + Math.sin(a) * r1 * .75, .012, 0, h - .03), C("ner", w - r2 + Math.cos(a + .5) * r2 * .75, d - r2 + Math.sin(a + .5) * r2 * .75, .012, 0, h * .8 - .03)); }
      return L; } },
  tavolino_basso: { cat: "soggiorno", n: t("Tavolino basso tondo", "Low round table"), w: 80, d: 80, h: 32, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, h - .03, h), C("a", w / 2, d / 2, w * .4, 0, h - .03, w * .36)] },
  portapiante: { cat: "decoro", n: t("Portapiante a tre piani", "Three-tier plant stand"), w: 60, d: 30, h: 90, mat: "metallo", mats: ["metallo", "nero", "legno", "bianco"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, .02, 0, h, 0, .02), B("c", w - .02, w, 0, h, 0, .02), B("c", 0, .02, 0, h * .7, d - .02, d), B("c", w - .02, w, 0, h * .7, d - .02, d)];
      for (const [y, z] of [[.03, d - .14], [h * .4, d * .6], [h - .03, .02]]) { L.push(B("c", 0, w, y, y + .02, z, z + .13)); for (const x of [.12, w - .12]) L.push(C("vas", x, z + .065, .055, y + .02, y + .14, .065), Sf(x < w / 2 ? "ver" : "ver2", x, y + .2, z + .065, .08)); }
      return L; } },
  pianta_alta: { cat: "decoro", n: t("Pianta alta (ficus)", "Tall plant (ficus)"), w: 60, d: 60, h: 180, intero: 1,
    parti: (w, d, h) => { const c = w / 2, L = [C("vas", c, c, w * .28, 0, .4, w * .34), C("ter", c, c, w * .32, .37, .39), C("c", c, c, .02, .39, h * .7)];
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = w * .26 * (i % 3 ? 1 : .45); L.push(Sf(i % 2 ? "ver" : "ver2", c + Math.cos(a) * r, h * (.5 + .055 * i), c + Math.sin(a) * r, w * .3, { sc: [1, .8, 1] })); } return L; } },
  quadro: { cat: "decoro", n: t("Quadro", "Picture"), w: 80, d: 3, h: 60, q: 140, mat: "legno", mats: ["legno", "nero", "bianco", "metallo"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("len2", .04, w - .04, .04, h - .04, d, d + .003), B("lib2", .08, w * .55, .08, h * .55, d + .003, d + .005), B("lib3", w * .4, w - .1, h * .35, h - .1, d + .003, d + .006), Cz("lib1", w * .7, h * .3, Math.min(w, h) * .12, d + .003, d + .007)] },
  orologio: { cat: "decoro", n: t("Orologio da parete", "Wall clock"), w: 35, d: 4, h: 35, q: 180, mat: "nero", mats: ["nero", "legno", "bianco", "metallo"], muro: 1, sospeso: 1,
    parti: (w, d, h) => [Cz("c", w / 2, h / 2, w / 2, 0, d), Cz("len2", w / 2, h / 2, w / 2 - .02, d, d + .003), B("ner", w / 2 - .004, w / 2 + .004, h / 2, h / 2 + w * .32, d + .003, d + .006), B("ner", w / 2, w / 2 + w * .22, h / 2 - .004, h / 2 + .004, d + .003, d + .006)] },
  tende: { cat: "decoro", n: t("Tende", "Curtains"), w: 160, d: 12, h: 250, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco"], muro: 1, intero: 1,
    parti: (w, d, h) => { const L = [C("acc", .02, d / 2, .012, h - .03, h - .005), C("acc", w - .02, d / 2, .012, h - .03, h - .005), B("acc", 0, w, h - .035, h - .015, d / 2 - .01, d / 2 + .01)];
      for (const x0 of [0, w - w * .25]) for (let i = 0; i < 5; i++) L.push(Cz("c", x0 + w * .025 + i * w * .05, h / 2 - .02, w * .028, .02, d - .02, { sc: [1, (h - .06) / (w * .056)] }));
      return L; } },
  vaso_decorativo: { cat: "decoro", n: t("Vaso decorativo", "Decorative vase"), w: 30, d: 30, h: 60, mat: "bianco", mats: ["bianco", "nero", "legno", "metallo"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w * .25, 0, h * .15, w * .45), C("c", w / 2, d / 2, w * .45, h * .15, h * .55, w * .3), C("c", w / 2, d / 2, w * .3, h * .55, h * .85, w * .12), C("c", w / 2, d / 2, w * .12, h * .85, h, w * .17),
      C("ver2", w / 2, d / 2, .005, h, h + .25), Sf("ver", w / 2 + .05, h + .2, d / 2, .06)] },
  acquario: { cat: "decoro", n: t("Acquario", "Aquarium"), w: 100, d: 40, h: 120, mat: "nero", mats: ["nero", "legno", "bianco"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h * .6, 0, d), B("acq", .01, w - .01, h * .6, h - .06, .01, d - .01), B("c", 0, w, h - .06, h, 0, d), B("ter", .02, w - .02, h * .6, h * .6 + .05, .02, d - .02),
      Sf("ver", w * .2, h * .6 + .12, d * .4, .06, { sc: [.6, 1.6, .6] }), Sf("ver2", w * .75, h * .6 + .1, d * .5, .05, { sc: [.6, 1.4, .6] }), Sf("lib1", w * .45, h * .78, d * .5, .025, { sc: [1.6, 1, .6] }), Sf("lib3", w * .6, h * .84, d * .45, .02, { sc: [1.6, 1, .6] })] },
  cuccia: { cat: "decoro", n: t("Cuccia per il cane", "Dog bed"), w: 80, d: 60, h: 22, mat: "tessuto_scuro", mats: ["tessuto_scuro", "tessuto_chiaro", "bianco"],
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, 0, h * .4, w / 2, { sc: [1, d / w] }), C("c", w / 2, d / 2, w / 2, h * .4, h, w / 2, { sc: [1, d / w], th: [Math.PI * .4, Math.PI * 1.2] }),
      C("len2", w / 2, d / 2 + .03, w / 2 - .09, h * .4, h * .55, w / 2 - .1, { sc: [1, (d - .18) / (w - .18)] })] },
  tiragraffi: { cat: "decoro", n: t("Tiragraffi per il gatto", "Cat tree"), w: 50, d: 50, h: 120, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro"],
    parti: (w, d, h) => [B("c", 0, w, 0, .04, 0, d), C("len", w * .3, d * .3, .05, .04, h * .55), C("len", w * .7, d * .7, .05, .04, h - .04), B("c", 0, w * .6, h * .55, h * .58, 0, d * .6), B("c", w * .35, w, h - .04, h, d * .35, d), Sf("c", w * .3, h * .65, d * .3, .07)] },
  albero_natale: { cat: "decoro", n: t("Albero di Natale", "Christmas tree"), w: 100, d: 100, h: 180, tondo: 1, intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h * .5, d / 2],
    parti: (w, d, h) => { const c = w / 2, L = [C("vas", c, c, w * .14, 0, .2, w * .16), C("ver2", c, c, w / 2, .2, h * .45, w * .32), C("ver", c, c, w * .4, h * .4, h * .68, w * .22), C("ver2", c, c, w * .3, h * .62, h * .9, .02), Sf("lib3", c, h * .92, c, .05)];
      /* le palline sulla superficie dei tre coni */
      const T = [[.2, h * .45, w / 2, w * .32], [h * .4, h * .68, w * .4, w * .22], [h * .62, h * .9, w * .3, .02]];
      for (let i = 0; i < 24; i++) { const [y0, y1, r0, r1] = T[i % 3], k = .2 + (i * .37) % .65, y = y0 + (y1 - y0) * k, r = r0 + (r1 - r0) * k + .015, a = i * 2.39996;
        L.push(Sf(["lib1", "lib3", "lib2", "par", "lib1"][i % 5], c + Math.cos(a) * r, y, c + Math.sin(a) * r, .035)); } return L; } },
  stendino: { cat: "lavanderia", n: t("Stendino", "Drying rack"), w: 140, d: 55, h: 95, mat: "metallo", mats: ["metallo", "bianco"],
    parti: (w, d, h) => { const L = [B("c", 0, .02, 0, h, d / 2 - .01, d / 2 + .01), B("c", w - .02, w, 0, h, d / 2 - .01, d / 2 + .01)]; for (let z = .03; z < d; z += .07) L.push(B("c", 0, w, h - .02, h, z, z + .008));
      L.push(B("cop", w * .15, w * .35, h * .55, h - .01, d * .3, d * .31), B("lib1", w * .5, w * .62, h * .7, h - .01, d * .6, d * .61), B("len", w * .7, w * .9, h * .5, h - .01, d * .45, d * .46)); return L; } },
  asse_stiro: { asimm: 1, cat: "lavanderia", n: t("Asse da stiro", "Ironing board"), w: 120, d: 38, h: 90, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro"],
    parti: (w, d, h) => [B("c", 0, w * .85, h - .03, h, 0, d), C("c", w * .85, d / 2, d / 2, h - .03, h, d / 2, { th: [0, Math.PI], sc: [1.3, 1] }), B("acc", w * .2, w * .22, 0, h - .03, d * .1, d * .15, { rz: .3, o: [w * .21, 0] }),
      B("acc", w * .6, w * .62, 0, h - .03, d * .85, d * .9, { rz: -.3, o: [w * .61, 0] }), B("pan", w * .05, w * .2, h, h + .1, d * .3, d * .7)] },
  /* ---------- 💻 studio e gaming ---------- */
  sedia_ufficio: { cat: "tavoli", n: t("Sedia da ufficio", "Office chair"), w: 62, d: 62, h: 105, mat: "nero", mats: ["nero", "tessuto_scuro", "bianco"], passa: 1,
    parti: (w, d, h) => { const c = w / 2, z = d / 2, L = [];
      L.push(...razze(c, z, w * .44, .03));
      L.push(C("acc", c, z, .03, .08, .45), B("c", .05, w - .05, .45, .52, .06, d - .04), B("c", .07, w - .07, .58, h, .03, .07), B("ner", .02, .06, .52, .68, .2, d - .1), B("ner", w - .06, w - .02, .52, .68, .2, d - .1)); return L; } },
  sedia_gaming: { asimm: 1, cat: "tavoli", n: t("Sedia da gaming", "Gaming chair"), w: 68, d: 68, h: 135, mat: "nero", mats: ["nero", "tessuto_scuro", "bianco"], passa: 1,
    parti: (w, d, h) => { const c = w / 2, z = d / 2, L = [];
      L.push(...razze(c, z, w * .44, .035));
      L.push(C("acc", c, z, .035, .09, .47), B("c", .06, w - .06, .47, .55, .06, d - .04), B("lib1", .03, .09, .5, .6, .08, d - .06), B("lib1", w - .09, w - .03, .5, .6, .08, d - .06),
        B("c", .08, w - .08, .6, h - .05, .02, .1), B("lib1", .04, .1, .6, h - .15, .03, .12), B("lib1", w - .1, w - .04, .6, h - .15, .03, .12), B("c", .14, w - .14, h - .12, h, .02, .1), B("lib1", c - .08, c + .08, h - .3, h - .2, .1, .12),
        B("ner", .02, .07, .55, .72, .25, d - .1), B("ner", w - .07, w - .02, .55, .72, .25, d - .1)); return L; } },
  computer: { cat: "tavoli", n: t("Computer (monitor, tastiera, mouse)", "Computer (monitor, keyboard, mouse)"), w: 70, d: 45, h: 45, q: 75, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, muro: 1,
    parti: (w, d, h) => [B("c", w / 2 - .1, w / 2 + .1, 0, .01, .04, .2), B("c", w / 2 - .02, w / 2 + .02, .01, .14, .08, .11), B("c", .03, w - .03, .1, h, .1, .13), B("led", .045, w - .045, .115, h - .015, .13, .132),
      B("c", w / 2 - .22, w / 2 + .22, 0, .02, d - .18, d - .04), B("pan", w / 2 - .21, w / 2 + .21, .02, .022, d - .17, d - .05), Sf("c", w - .06, .012, d - .1, .03, { sc: [.7, .4, 1] })] },
  computer_doppio: { asimm: 1, cat: "tavoli", n: t("Postazione gaming (due monitor e PC)", "Gaming setup (two monitors and PC)"), w: 130, d: 60, h: 50, q: 75, mat: "nero", mats: ["nero", "bianco"], sospeso: 1, muro: 1,
    parti: (w, d, h) => [B("c", w * .25 - .25, w * .25 + .25, .1, h, .12, .15, { rz: 0, o: [0, 0] }), B("led", w * .25 - .235, w * .25 + .235, .115, h - .015, .15, .152), B("c", w * .25 - .02, w * .25 + .02, 0, .12, .08, .11),
      B("c", w * .68 - .25, w * .68 + .25, .1, h, .12, .15), B("led", w * .68 - .235, w * .68 + .235, .115, h - .015, .15, .152), B("c", w * .68 - .02, w * .68 + .02, 0, .12, .08, .11),
      B("c", w - .22, w - .02, 0, .45, .05, .5), B("led", w - .215, w - .2, .05, .4, .1, .45), B("c", w * .46 - .22, w * .46 + .22, 0, .02, d - .2, d - .05), B("lib1", w * .46 - .21, w * .46 + .21, .02, .022, d - .19, d - .06), Sf("c", w * .46 + .3, .012, d - .12, .03, { sc: [.7, .4, 1] })] },
  portatile: { cat: "tavoli", n: t("Portatile", "Laptop"), w: 34, d: 24, h: 22, q: 75, mat: "metallo", mats: ["metallo", "nero", "bianco"], sospeso: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, .015, .02, d), B("pan", .02, w - .02, .015, .017, d * .4, d - .03), B("c", 0, w, .015, h, 0, .012, { rz: 0, o: [0, 0] }), B("led", .015, w - .015, .03, h - .015, .012, .014)] },
  pc_fisso: { cat: "tavoli", n: t("PC fisso (case)", "Desktop PC (case)"), w: 20, d: 45, h: 45, mat: "nero", mats: ["nero", "bianco"],
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d), B("vet", -.002, -.001, .03, h - .03, .03, d - .03), B("led", .02, w - .02, .05, .07, d, d + .002), Cz("lib2", w * .5, h * .7, .05, d, d + .003)] },
  /* ---------- 📚 librerie e mobili in stile nordico ---------- */
  libreria_cubi: { cat: "soggiorno", n: t("Libreria a cubi 4 × 4", "Cube bookcase 4 × 4"), w: 147, d: 39, h: 147, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [], n = 4, s = .025; for (let i = 0; i <= n; i++) { const x = (w - s) * i / n, y = (h - s) * i / n; L.push(B("c", x, x + s, 0, h, 0, d), B("c", 0, w, y, y + s, 0, d)); }
      const R = ["lib1", "lib2", "lib3", "lib4"]; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (w - s) * i / n + s, y = (h - s) * j / n + s, cw = (w - s) / n - s, ch = (h - s) / n - s, k = (i * 3 + j * 5) % 7;
        if (k === 0) L.push(B("a", x + .01, x + cw - .01, y, y + ch - .01, .02, d - .01)); else if (k === 1) L.push(B("lib" + (1 + (i + j) % 4), x + .01, x + cw - .01, y, y + ch - .01, .02, d - .01)); else if (k < 4) L.push(...libri(cw, d, y, y + ch - .02, i * 7 + j).map(f => ({ ...f, x0: (f.x0 ?? 0) + x, x1: (f.x1 ?? 0) + x }))); }
      return L; } },
  libreria_scala: { cat: "soggiorno", n: t("Libreria a scala", "Ladder shelf"), w: 60, d: 40, h: 180, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1,
    parti: (w, d, h) => { const a = Math.atan2(d - .05, h), L = [B("c", 0, .03, 0, h / Math.cos(a), d - .04, d - .01, {}), B("c", w - .03, w, 0, h, .0, .03)];
      for (let i = 0; i < 5; i++) { const y = .05 + i * (h - .1) / 4, dz = (d - .05) * (1 - y / h) + .04; L.push(B("c", .03, w - .03, y, y + .02, 0, dz)); if (i % 2 === 0 && i < 4) L.push(...libri(w - .1, dz - .02, y + .02, y + .24, i).map(f => ({ ...f, x0: f.x0 + .05, x1: f.x1 + .05 }))); }
      L.push(B("c", 0, .03, 0, h, 0, .03)); return L; } },
  libreria_alta: { cat: "soggiorno", n: t("Libreria alta stretta", "Tall narrow bookcase"), w: 80, d: 28, h: 202, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, .02, 0, h, 0, d), B("c", w - .02, w, 0, h, 0, d), B("c", 0, w, 0, .06, 0, d), B("c", 0, w, h - .02, h, 0, d), B("c", .02, w - .02, .06, h - .02, 0, .005)];
      for (let i = 1; i < 6; i++) { const y = .06 + i * (h - .08) / 6; L.push(B("c", .02, w - .02, y, y + .02, .005, d)); }
      for (let i = 0; i < 6; i++) { const y = .06 + i * (h - .08) / 6 + (i ? .02 : 0); if (i % 3 !== 2) L.push(...libri(w - .04, d - .02, y, y + (h - .08) / 6 - .04, i + 3).map(f => ({ ...f, x0: f.x0 + .02, x1: f.x1 + .02 }))); } return L; } },
  cassettiera_stretta: { cat: "camera", n: t("Cassettiera stretta a 6 cassetti", "Narrow 6-drawer chest"), w: 40, d: 48, h: 123, mat: "bianco", mats: ["bianco", "legno", "nero"], muro: 1,
    parti: (w, d, h) => [B("ner", .01, w - .01, 0, .04, 0, d - .03), B("c", 0, w, .04, h, 0, d), ...cassetti(.01, w - .01, .05, h - .01, d, 6)] },
  carrello: { cat: "cucina", n: t("Carrello a tre ripiani", "Three-tier trolley"), w: 35, d: 45, h: 78, mat: "bianco", mats: ["bianco", "nero", "metallo", "legno"],
    parti: (w, d, h) => { const L = []; for (const [x, z] of [[0, 0], [w - .02, 0], [0, d - .02], [w - .02, d - .02]]) L.push(B("c", x, x + .02, .05, h, z, z + .02), Sf("ner", x + .01, .025, z + .01, .025));
      for (const y of [.12, h * .55, h - .12]) L.push(B("c", 0, w, y, y + .01, 0, d), B("c", 0, w, y, y + .08, 0, .01), B("c", 0, w, y, y + .08, d - .01, d), B("c", 0, .01, y, y + .08, 0, d), B("c", w - .01, w, y, y + .08, 0, d));
      L.push(Sf("lib3", w * .3, h * .55 + .06, d * .3, .045), Sf("ver", w * .6, h - .06, d * .6, .06)); return L; } },
  poltrona_dondolo: { cat: "soggiorno", n: t("Poltrona in legno curvato", "Bentwood armchair"), w: 68, d: 82, h: 100, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "nero"],
    parti: (w, d, h) => { const L = [B("legno_c", 0, .03, 0, .03, .05, d - .03), B("legno_c", w - .03, w, 0, .03, .05, d - .03), B("legno_c", 0, .03, .03, .55, d * .65, d * .7), B("legno_c", w - .03, w, .03, .55, d * .65, d * .7), B("legno_c", 0, .03, .5, .55, .1, d - .05), B("legno_c", w - .03, w, .5, .55, .1, d - .05)];
      L.push(B("c", .04, w - .04, .35, .45, .25, d - .06), B("c", .04, w - .04, .4, h, .05, .15)); return L.map(f => f.r === "legno_c" ? { ...f, r: "leg" } : f); } },
  /* ---------- 🏋️ casa ---------- */
  cyclette: { cat: "decoro", n: t("Cyclette", "Exercise bike"), w: 55, d: 110, h: 130, mat: "nero", mats: ["nero", "bianco", "metallo"],
    parti: (w, d, h) => [B("c", w / 2 - .25, w / 2 + .25, 0, .05, .05, .12), B("c", w / 2 - .22, w / 2 + .22, 0, .05, d - .12, d - .05), B("c", w / 2 - .04, w / 2 + .04, .05, .5, .2, d - .2), Cz("acc", w / 2, .42, .2, d * .62, d * .62 + .04, { sc: [.25, 1] }),
      B("c", w / 2 - .03, w / 2 + .03, .4, .85, .2, .26), B("c", w / 2 - .12, w / 2 + .12, .85, .9, .12, .34), B("c", w / 2 - .03, w / 2 + .03, .5, h - .05, d - .3, d - .24), B("c", w / 2 - .25, w / 2 + .25, h - .05, h - .02, d - .3, d - .22), B("led", w / 2 - .08, w / 2 + .08, h - .12, h - .05, d - .23, d - .22)] },
  tapis_roulant: { cat: "decoro", n: t("Tapis roulant", "Treadmill"), w: 80, d: 180, h: 140, mat: "nero", mats: ["nero", "bianco", "metallo"],
    parti: (w, d, h) => [B("c", 0, w, 0, .18, .25, d), B("ner", .08, w - .08, .18, .19, .3, d - .05), B("c", 0, .06, .18, h - .05, .1, .3), B("c", w - .06, w, .18, h - .05, .1, .3), B("c", 0, w, h - .2, h, .02, .3), B("led", .2, w - .2, h - .15, h - .05, .3, .302)] },
  pianoforte: { asimm: 1, cat: "soggiorno", n: t("Pianoforte verticale", "Upright piano"), w: 150, d: 60, h: 125, mat: "nero", mats: ["nero", "legno", "bianco"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, .35), B("c", 0, .05, 0, .75, .35, d), B("c", w - .05, w, 0, .75, .35, d), B("c", .05, w - .05, .7, .75, .35, d - .05), B("len2", .06, w - .06, .75, .77, .37, d - .08),
      ...Array.from({ length: 36 }, (_, i) => B("ner", .08 + i * (w - .16) / 36, .08 + i * (w - .16) / 36 + .012, .77, .785, .37, .46)).filter((_, i) => i % 7 !== 2 && i % 7 !== 6), B("c", .2, w - .2, .9, 1.05, .35, .37)] },
  /* ---------- 0.8.21 (richieste di Fabrizio): gazebo con le luci sui quattro lati, robot aspirapolvere che si muove quando pulisce ---------- */
  gazebo: { cat: "esterno", n: t("Gazebo con luci", "Gazebo with lights"), w: 300, d: 300, h: 250, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"], intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h - .15, d / 2],
    parti: (w, d, h) => { const s = .1, L = [];
      for (const [x, z] of [[0, 0], [w - s, 0], [0, d - s], [w - s, d - s]]) L.push(B("c", x, x + s, 0, h, z, z + s), B("c", x - .03, x + s + .03, 0, .05, z - .03, z + s + .03));
      L.push(B("c", 0, w, h - .14, h, 0, s), B("c", 0, w, h - .14, h, d - s, d), B("c", 0, s, h - .14, h, 0, d), B("c", w - s, w, h - .14, h, 0, d));
      L.push(B("par", s, w - s, h - .155, h - .14, .02, .05), B("par", s, w - s, h - .155, h - .14, d - .05, d - .02), B("par", .02, .05, h - .155, h - .14, s, d - s), B("par", w - .05, w - .02, h - .155, h - .14, s, d - s));
      L.push(Pz("len", -.1, w + .1, h, -.1, d / 2, h, h + .55), Pz("len", -.1, w + .1, h, d / 2, d + .1, h + .55, h));
      return L; } },
  pergola: { cat: "esterno", n: t("Pergola con lamelle", "Louvred pergola"), w: 400, d: 300, h: 250, mat: "metallo", mats: ["metallo", "bianco", "nero", "legno"], intero: 1, lega: "luce", luce: (w, d, h) => [w / 2, h - .2, d / 2],
    parti: (w, d, h) => { const s = .12, L = [];
      for (const [x, z] of [[0, 0], [w - s, 0], [0, d - s], [w - s, d - s]]) L.push(B("c", x, x + s, 0, h, z, z + s));
      L.push(B("c", 0, w, h - .2, h, 0, s), B("c", 0, w, h - .2, h, d - s, d), B("c", 0, s, h - .2, h, 0, d), B("c", w - s, w, h - .2, h, 0, d));
      for (let z = s + .05; z < d - s - .1; z += .2) L.push(B("a", s, w - s, h - .07, h - .03, z, z + .16));
      L.push(B("par", s, w - s, h - .215, h - .2, s, s + .03), B("par", s, w - s, h - .215, h - .2, d - s - .03, d - s), B("par", s, s + .03, h - .215, h - .2, s, d - s), B("par", w - s - .03, w - s, h - .215, h - .2, s, d - s));
      return L; } },
  /* ---------- 0.8.24.3: la pergola in legno addossata al muro (coperta o solo travi, grigliati a scelta) e le tende da sole ---------- */
  pergola_legno: { cat: "esterno", n: t("Pergola in legno addossata", "Wall-mounted wooden pergola"), w: 450, d: 350, h: 240, mat: "legno", mats: ["legno", "noce", "bianco", "nero"], muro: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h + .1, d / 2],
    opz: () => [["cop", t("Copertura", "Roof"), [["chiusa", t("Coperta", "Covered")], ["aperta", t("Solo travi", "Beams only")]]],
      ["gr", t("Grigliati", "Lattice panels"), [["no", t("Nessuno", "None")], ["fianchi", t("Sui fianchi", "On the sides")], ["tre", t("Fianchi e davanti", "Sides and front")]]],
      ["pend", t("Pendenza", "Pitch"), [["5", "5%"], ["10", "10%"], ["15", "15%"]], "10"]],
    parti: (w, d, h, x) => {
      const s = .14, k = (+x?.pend || 10) / 100, ang = Math.atan(k), zp = Math.max(.6, d - .55), L = [];
      const tr = .16, yb = h + .24 + tr + k * (zp + s / 2), Lr = d / Math.cos(ang), giu = z => yb - k * z;   // giu = la cima dei travetti a z
      /* pilastri (ogni ~3,5 m), con la piastra a terra */
      const n = Math.max(1, Math.ceil((w - s) / 3.5)), px = Array.from({ length: n + 1 }, (_, i) => i * (w - s) / n);
      for (const x0 of px) L.push(B("c", x0, x0 + s, 0, h, zp, zp + s), B("acc", x0 - .02, x0 + s + .02, 0, .015, zp - .02, zp + s + .02), B("c", x0 - .04, x0 + s + .04, h - .02, h + .24, zp + s / 2 - .05, zp + s / 2 + .05, { rz: 0 }));
      L.push(B("c", -.15, w + .15, h, h + .24, zp - .01, zp + s + .01));                                  // la trave davanti
      L.push(B("c", -.1, w + .1, yb - tr - .16, yb - tr, 0, .12));                                         // la trave contro il muro
      for (let xr = 0; xr <= w - .08 + 1e-6; xr += Math.max(.5, (w - .08) / Math.max(1, Math.round((w - .08) / .65)))) L.push(B("c", xr, xr + .08, yb - tr, yb, 0, Lr, { rx: ang, ox: [yb, 0] }));
      if (x?.cop !== "aperta") {
        L.push(B("a", -.12, w + .12, yb, yb + .025, 0, Lr + .04, { rx: ang, ox: [yb, 0] }), B("gua", -.14, w + .14, yb + .025, yb + .06, 0, Lr + .07, { rx: ang, ox: [yb, 0] }));
        const yf = giu(d) + .02; L.push(B("gua", -.14, w + .14, yf - .1, yf, d + .03, d + .15), C("gua", -.08, d + .09, .035, 0, yf - .08));   // grondaia e pluviale
      }
      if (x?.gr === "fianchi" || x?.gr === "tre") for (const x0 of [0, w - s]) L.push(...grigliato("c", true, x0 + .04, x0 + s - .04, .12, zp, .08, h - .05));
      if (x?.gr === "tre") for (let i = 0; i < n; i++) L.push(...grigliato("c", false, zp + .04, zp + s - .04, px[i] + s, px[i + 1], .08, h - .05));
      return L; } },
  /* 0.8.24.4: la pensilina sopra la porta d'ingresso: mensole in legno o ferro, soletta in muratura o prefabbricata; tegole, coppi, ardesia, lamiera,
     vetro o policarbonato; a una o due falde. q = l'altezza da terra della parte più bassa */
  pensilina: { cat: "esterno", n: t("Pensilina d'ingresso", "Entrance canopy"), w: 160, d: 100, h: 50, q: 220, mat: "legno", mats: ["legno", "noce", "bianco", "nero", "metallo"], muro: 1, sospeso: 1, intero: 1,
    opz: () => [["str", t("Struttura", "Structure"), [["legno", t("Mensole in legno", "Wooden brackets")], ["ferro", t("Mensole in ferro", "Iron brackets")], ["muratura", t("Muratura", "Masonry")], ["prefab", t("Prefabbricata", "Prefabricated")]]],
      ["cop", t("Copertura", "Covering"), [["tegole", t("Tegole", "Tiles")], ["coppi", t("Coppi", "Clay tiles")], ["ardesia", t("Pietra / ardesia", "Stone / slate")], ["lamiera", t("Lamiera", "Metal sheet")], ["vetro", t("Vetro", "Glass")], ["policarbonato", t("Policarbonato", "Polycarbonate")]]],
      ["forma", t("Forma", "Shape"), [["una", t("Una falda", "Single slope")], ["due", t("Due falde", "Two slopes")]]],
      ["gro", t("Grondaia", "Gutter"), [["no", t("No", "No")], ["si", t("Sì", "Yes")]]]],
    parti: (w, d, h, x) => {
      const L = [], st = x?.str || "legno", cop = x?.cop || "tegole", due = x?.forma === "due", mur = st === "muratura";
      const rc = { tegole: "teg", coppi: "teg", ardesia: "ard", lamiera: "acc", vetro: "vet", policarbonato: "pol" }[cop] || "teg", tetto = ["tegole", "coppi", "ardesia"].includes(cop);
      const yb = h, base = mur ? .16 : 0, r = Math.max(.08, Math.min(h - base - .02, (due ? w / 2 : d) * .45));   // r = quanto sale la falda
      const sr = st === "ferro" ? "ner" : st === "prefab" ? "acc" : "c";
      if (mur) L.push(B("mur", -.04, w + .04, 0, base, 0, d + .04), B("mur", -.05, w + .05, base - .03, base, d, d + .06));   // la soletta (un pezzo di balcone)
      /* le mensole: un montante contro il muro, il braccio e il saetto */
      if (!mur) for (const x0 of [.06, w - .14]) { const s2 = st === "ferro" ? .03 : .08, ya = yb - r - .02, ang = Math.atan2(ya - .05, d * .75);
        L.push(B(sr, x0, x0 + s2, -.05, ya, 0, s2), B(sr, x0, x0 + s2, ya - .1, ya, 0, d - .02), B(sr, x0, x0 + s2, -.05, -.05 + s2, 0, Math.hypot(d * .75, ya - .05), { rx: -ang, ox: [-.05, 0] }));
        if (st === "ferro") L.push(An("ner", x0 + s2 / 2, ya - .25, .2, .1, .008)); }
      const piano = (x0, x1, z0, z1, o) => {   /* la falda (alla quota yb, poi girata): il supporto, la copertura (file di tegole con le nervature, o una lastra) */
        const sp = mur || st === "prefab" ? .03 : .025, Y = yb;
        L.push(B(mur ? "mur" : sr, x0, x1, Y - sp, Y, z0, z1, o));
        if (tetto) { const n = Math.max(2, Math.round((z1 - z0) / .3)), p = (z1 - z0) / n;
          /* ogni fila: la lastra, il bordo che sporge in basso (la riga tra una fila e l'altra) e le onde delle tegole, sfalsate di mezza tegola */
          const pt = cop === "coppi" ? .16 : cop === "ardesia" ? .3 : .22;
          for (let i = 0; i < n; i++) { const a = z0 + i * p, sf = i % 2 ? pt / 2 : 0;
            L.push(B(rc, x0 - .02, x1 + .02, Y, Y + .03, a, a + p + .04, o), B(rc, x0 - .02, x1 + .02, Y + .02, Y + .065, a + p - .03, a + p + .04, o));
            for (let xx = x0 + sf; xx < x1 - .05; xx += pt) L.push(B(rc, xx, Math.min(x1, xx + (cop === "coppi" ? .1 : cop === "ardesia" ? pt - .012 : .06)), Y + .03, Y + (cop === "coppi" ? .08 : cop === "ardesia" ? .04 : .055), a, a + p - .02, o)); } }
        else L.push(B(rc, x0 - .02, x1 + .02, Y, Y + (cop === "lamiera" ? .012 : .02), z0, z1 + .03, o));
      };
      if (!due) { const ang = Math.atan2(r, d), l = Math.hypot(r, d); piano(-.03, w + .03, 0, l + .05, { rx: ang, ox: [yb, 0] }); void l; }
      else { /* due falde: il colmo dal muro in fuori, in mezzo; ogni falda girata intorno a z */
        const ang = Math.atan2(r, w / 2), l = Math.hypot(r, w / 2) + .06;
        for (const sg of [1, -1]) { const o = { rz: sg * ang, o: [w / 2, yb] }; if (sg > 0) piano(w / 2 - l, w / 2, 0, d + .05, o); else piano(w / 2, w / 2 + l, 0, d + .05, o); }
        if (tetto) L.push(B(rc, w / 2 - .07, w / 2 + .07, yb - .01, yb + .07, 0, d + .08));   // il colmo
      }
      if (x?.gro === "si") { if (!due) { const yf = yb - r; L.push(B("acc", -.05, w + .05, yf - .1, yf - .02, d + .03, d + .12)); }
        else for (const xg of [w / 2 - Math.hypot(r, w / 2) - .1, w / 2 + Math.hypot(r, w / 2) + .01]) L.push(B("acc", xg, xg + .09, yb - r - .12, yb - r - .04, 0, d + .05)); }
      return L; } },
  tenda_bracci: { cat: "esterno", n: t("Tenda da sole a bracci", "Folding-arm awning"), w: 400, d: 250, h: 30, q: 250, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "legno"], muro: 1, sospeso: 1, intero: 1, lega: "tenda",
    /* il telo è il gruppo «tel»: si allunga e si accorcia col motore (anima: lungo z), girato in giù di 0,3 rad intorno al perno sotto il cassonetto */
    anima: { tel: "z" }, perno: { tel: (w, d, h) => [w / 2, h - .14, .12] }, giro: { tel: .3 },
    parti: (w, d, h) => { const yb = h - .14, z0 = .12, z1 = z0 + d * .95, L = [B("rad", 0, w, h - .2, h, 0, .2), B("acc", .2, .3, h - .25, h, 0, .04), B("acc", w - .3, w - .2, h - .25, h, 0, .04)];
      L.push(B("c", .04, w - .04, yb - .012, yb, z0, z1, { g: "tel" }), B("acc", 0, w, yb - .05, yb, z1 - .04, z1, { g: "tel" }), B("c", .04, w - .04, yb - .24, yb - .04, z1 - .012, z1 - .002, { g: "tel" }));
      for (const x0 of [.25, w - .29]) L.push(B("acc", x0, x0 + .04, yb - .045, yb - .015, z0, z1 - .05, { g: "tel" }));
      return L; } },
  tenda_caduta: { cat: "esterno", n: t("Tenda a caduta", "Drop-down awning"), w: 200, d: 15, h: 250, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco", "legno"], muro: 1, intero: 1, lega: "tenda",
    anima: { tel: "y" }, perno: { tel: (w, d, h) => [w / 2, h - .15, .075] },
    parti: (w, d, h) => [B("rad", 0, w, h - .15, h, 0, .15), B("acc", 0, .03, 0, h - .15, .06, .09), B("acc", w - .03, w, 0, h - .15, .06, .09),
      B("c", .03, w - .03, 0, h - .15, .07, .08, { g: "tel" }), B("acc", .03, w - .03, 0, .04, .06, .1, { g: "tel" })] },
  tavolo_esterno: { cat: "esterno", n: t("Tavolo da giardino con sedie", "Garden table and chairs"), w: 180, d: 160, h: 75, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"],
    parti: (w, d, h) => { const L = [B("c", .3, w - .3, h - .04, h, .3, d - .3), ...sposta(gambe("c", w - .6, d - .6, h - .04, .05, .03), .3, 0, .3)];
      for (const [x, z, r] of [[.45, .02, 0], [w - .9, .02, 0], [.45, d - .5, 1], [w - .9, d - .5, 1]]) { L.push(B("c", x, x + .45, .43, .47, z, z + .45), ...sposta(gambe("c", .45, .45, .43, .03, .02), x, 0, z), B("c", x, x + .45, .47, .88, r ? z + .42 : z, r ? z + .45 : z + .03)); }
      return L; } },
  ombrellone: { cat: "esterno", n: t("Ombrellone", "Patio umbrella"), w: 300, d: 300, h: 250, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "tessuto_scuro", "bianco"], tondo: 1, intero: 1,
    parti: (w, d, h) => [C("ner", w / 2, d / 2, .25, 0, .08, .22), C("acc", w / 2, d / 2, .025, .08, h), C("c", w / 2, d / 2, w / 2, h - .45, h - .3, .3), C("c", w / 2, d / 2, .3, h - .3, h - .05, .04)] },
  lettino_sole: { cat: "esterno", n: t("Lettino prendisole", "Sun lounger"), w: 70, d: 195, h: 80, mat: "bianco", mats: ["bianco", "legno", "nero"],
    parti: (w, d, h) => [B("c", 0, w, .25, .32, .55, d), ...sposta(gambe("c", w, d - .55, .25, .04, .03), 0, 0, .55), B("len2", .03, w - .03, .32, .38, .6, d - .03), Pz("c", 0, w, .25, 0, .58, h, .32), Pz("len2", .03, w - .03, .3, .03, .56, h - .02, .38)] },
  barbecue: { cat: "esterno", n: t("Barbecue", "Barbecue"), w: 110, d: 60, h: 115, mat: "nero", mats: ["nero", "metallo"],
    parti: (w, d, h) => [B("c", .15, w - .15, .05, .8, .05, d - .05), ...ante(.16, w - .16, .1, .78, d - .05, 2), B("c", .15, w - .15, .8, .95, .05, d - .05), Cz("c", w / 2, .95, (d - .1) / 2, .05, d - .05, { th: [Math.PI / 2, Math.PI], sc: [(w - .3) / (d - .1), 1] }),
      B("acc", w / 2 - .15, w / 2 + .15, 1.05, 1.07, d - .02, d), B("acc", 0, .15, .85, .87, .05, d - .05), B("acc", w - .15, w, .85, .87, .05, d - .05), ...gambe("acc", w, d, .05, .03, .1)] },
  piscina_fuori_terra: { cat: "esterno", n: t("Piscina fuori terra", "Above-ground pool"), w: 360, d: 360, h: 90, mat: "bianco", mats: ["bianco", "nero", "legno"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, 0, h), C("acq", w / 2, d / 2, w / 2 - .05, h - .12, h - .1), C("a", w / 2, d / 2, w / 2 + .02, h - .03, h + .01)] },
  /* ---------- 0.8.28 (#43): giardino più vero. Siepi (lunghe quanto vuoi, anche lungo tutto il bordo della zona: arredaui.js → c3mobSiepeBordo),
     cespugli, arbusti fioriti, palma, ulivo, albero da frutto, cipresso, vaso grande e aiuola. Forme leggere (sfere «lp» con pochi lati);
     con la grafica semplice (x.semplice) siepi e piante diventano scatole e sfere. ---------- */
  siepe: { cat: "esterno", n: t("Siepe", "Hedge"), w: 300, d: 60, h: 150, intero: 1, siepe: 1, lim: { w: [20, 2000], d: [40, 120], h: [50, 300] },
    opz: () => [["tipo", t("Tipo", "Type"), [["fitta", t("Verde fitta", "Dense")], ["potata", t("Potata squadrata", "Clipped square")], ["fiori", t("Con fiori", "Flowering")]]],
      ["verde", t("Verde", "Green"), OPZ_VERDE(), "medio"], ["fiore", t("Fiori (siepe con fiori)", "Flowers (flowering hedge)"), OPZ_FIORE(), "rosa"]],
    parti: (w, d, h, x) => siepe(w, d, h, x) },
  /* 0.8.28.3: il vialetto d'ingresso, una striscia lunga e larga quanto vuoi, col pavimento scelto (mobili3d.js lo disegna con il motivo dei pavimenti)
     e, se vuoi, il cordolo ai due lati; per le curve si mettono più pezzi girati */
  vialetto_ingresso: { cat: "esterno", n: t("Vialetto d'ingresso", "Entrance path"), w: 400, d: 120, h: 3, intero: 1, piatto: 1, pavim: 1, mat: "cemento", mats: ["cemento", "pietra", "bianco"],
    lim: { w: [50, 3000], d: [50, 400], h: [1, 20] },
    opz: () => [["pav", t("Pavimento", "Paving"), [["porfido", t("Porfido", "Porphyry setts")], ["autobloccanti", t("Autobloccanti", "Concrete pavers")], ["vialetto", t("Lastre di pietra", "Stone slabs")],
      ["pietra", t("Pietra", "Stone")], ["cemento", t("Cemento", "Concrete")], ["ghiaia", t("Ghiaia", "Gravel")], ["cotto", t("Cotto", "Terracotta")]], "porfido"],
      ["bordo", t("Cordolo", "Kerb"), [["si", t("Sì, ai due lati", "Yes, both sides")], ["no", t("No", "No")]], "si"]],
    parti: (w, d, h, x) => x?.bordo === "no" ? [] : [B("c", 0, w, 0, h + .03, 0, .08), B("c", 0, w, 0, h + .03, d - .08, d)] },
  cespuglio: { cat: "esterno", n: t("Cespuglio tondo", "Round shrub"), w: 90, d: 90, h: 75, tondo: 1, intero: 1, lim: { w: [20, 400], h: [20, 300] },
    opz: () => [["verde", t("Verde", "Green"), OPZ_VERDE(), "medio"]],
    parti: (w, d, h, x) => chioma(w / 2, 0, w / 2, w / 2, h, verde(x), x?.semplice, 5) },
  arbusto_fiorito: { cat: "esterno", n: t("Arbusto fiorito", "Flowering shrub"), w: 110, d: 110, h: 130, tondo: 1, intero: 1, lim: { w: [30, 400], h: [30, 400] },
    opz: () => [["fiore", t("Fiori", "Flowers"), OPZ_FIORE(), "rosa"], ["verde", t("Verde", "Green"), OPZ_VERDE(), "medio"]],
    parti: (w, d, h, x) => { const L = chioma(w / 2, 0, w / 2, w / 2, h, verde(x), x?.semplice, 6); if (!x?.semplice) L.push(...fiori(w / 2, h * .52, w / 2, w * .46, h * .5, x?.fiore, Math.round(26 + w * 18))); return L; } },
  palma: { cat: "esterno", n: t("Palma", "Palm tree"), w: 300, d: 300, h: 450, tondo: 1, intero: 1, lim: { w: [80, 800], h: [100, 1200] },
    parti: (w, d, h, x) => { const c = w / 2, yt = h - Math.min(.4, h * .08), n = 10, L = [];
      for (let i = 0; i < n; i++) { const y0 = yt * i / n, y1 = yt * (i + 1) / n + .01, r0 = .17 - .05 * i / n, r1 = .17 - .05 * (i + 1) / n; L.push(C(i % 2 ? "tro_p2" : "tro_p", c, c, r0 + .015, y0, y1, r1)); }
      L.push(Sf("tro_p2", c, yt, c, .2, { sc: [1, 1.3, 1], lp: 1 }));
      /* le foglie: ognuna un arco di tre pezzi sempre più piegati verso il basso e più stretti */
      const nf = x?.semplice ? 6 : 12, lf = c * 1.02, larg = Math.min(.5, lf * .26), PZ = x?.semplice ? [[.5, .35, 1]] : [[.36, -.22, 1], [.34, .32, .8], [.3, .85, .45]];
      for (let i = 0; i < nf; i++) { const a = i * 2 * Math.PI / nf + (i % 2) * .18, V = i % 3 ? "v_medio" : "v_scuro2", su = (i % 2) * .12;
        let y = yt + .06, z = c;
        for (const [l, gi, k] of PZ) { const ll = lf * l, g2 = gi + su; L.push(B(V, c - larg * k / 2, c + larg * k / 2, y - .012, y + .012, z, z + ll + .02, { rx: g2, ox: [y, z], ry: a, oy: [c, c] }));
          z += ll * Math.cos(g2); y -= ll * Math.sin(g2); } }
      return L; } },
  ulivo: { cat: "esterno", n: t("Ulivo", "Olive tree"), w: 300, d: 300, h: 320, tondo: 1, intero: 1, lim: { w: [80, 800], h: [100, 1000] },
    parti: (w, d, h, x) => { const c = w / 2, L = [C("tro_u", c, c, .19, 0, h * .34, .14), C("tro_u", c + .08, c - .05, .1, h * .3, h * .56, .06), C("tro_u", c - .1, c + .06, .09, h * .3, h * .52, .05)];
      if (x?.semplice) { L.push(Sf("v_argento", c, h * .7, c, w * .45, { sc: [1, (h * .32) / (w * .45), 1] })); return L; }
      for (let i = 0; i < 9; i++) { const a = i * 2.39, r = i ? w * .26 : 0, rr = w * (i ? .2 : .26);
        L.push(Sf(i % 2 ? "v_argento" : "v_argento2", c + Math.cos(a) * r, h * (.66 + .05 * (i % 3)) - (i ? 0 : -h * .06), c + Math.sin(a) * r, rr, { sc: [1, .55, 1], lp: 1 })); }
      return L; } },
  albero_frutto: { cat: "esterno", n: t("Albero da frutto", "Fruit tree"), w: 250, d: 250, h: 300, tondo: 1, intero: 1, lim: { w: [60, 700], h: [100, 900] },
    opz: () => [["frutto", t("Frutti", "Fruit"), [["arance", t("Arance", "Oranges")], ["limoni", t("Limoni", "Lemons")], ["mele", t("Mele", "Apples")], ["no", t("Nessuno", "None")]]]],
    parti: (w, d, h, x) => { const c = w / 2, hc = h * .36, L = [C("tro", c, c, .1, 0, hc + .2, .07)], rc = Math.min(w / 2, (h - hc) / 2) * .98, yc = h - rc;
      L.push(...chioma(c, hc, c, w / 2, h - hc, "v_scuro", x?.semplice, 5));
      if (!x?.semplice && x?.frutto !== "no") { const R = "fr_" + (x?.frutto || "arance");
        for (let i = 0; i < 22; i++) { const u = (i + .5) / 22, th = Math.acos(1 - 1.6 * u), ph = i * 2.39996; L.push(Sf(R, c + Math.sin(th) * Math.cos(ph) * w * .44, yc + Math.cos(th) * rc * .85 - rc * .1, c + Math.sin(th) * Math.sin(ph) * w * .44, .045, { lp: 1 })); } }
      return L; } },
  cipresso: { cat: "esterno", n: t("Cipresso", "Cypress"), w: 90, d: 90, h: 600, tondo: 1, intero: 1, lim: { w: [30, 300], h: [100, 1500] },
    opz: () => [["verde", t("Verde", "Green"), OPZ_VERDE(), "scuro"]],
    parti: (w, d, h, x) => { const c = w / 2, r = w / 2, V = verde(x, "scuro"), L = [C("tro", c, c, .07, 0, h * .08)];
      if (x?.semplice) { L.push(C(V, c, c, r * .7, h * .05, h * .4, r), C(V, c, c, r, h * .4, h - .02, .03)); return L; }
      /* la sagoma a fiamma: larga poco sopra la base, poi sempre più stretta fino alla punta; ogni piano un ciuffo e tre intorno */
      const n = Math.max(6, Math.round(h / .45));
      for (let i = 0; i < n; i++) { const tt = (i + .5) / n, y = h * .06 + h * .9 * tt, rr = Math.max(.05, r * Math.min(1, .7 + tt * 1.6) * (1 - Math.pow(tt, 1.8) * .88));
        L.push(Sf(V, c, y, c, rr, { sc: [1, 1.9, 1], lp: 1 }));
        for (let k = 0; k < 2; k++) { const a = i * 1.9 + k * 3.14; L.push(Sf(k ? V + "2" : V, c + Math.cos(a) * rr * .36, y + (k - .5) * h / n * .3, c + Math.sin(a) * rr * .36, Math.max(.05, rr * .7), { sc: [1, 2.3, 1], lp: 1 })); } }
      L.push(Sf(V, c, h - .14, c, Math.max(.05, r * .12), { sc: [1, 2.2, 1], lp: 1 }));
      return L; } },
  vaso_grande: { cat: "esterno", n: t("Vaso grande con pianta", "Large pot with plant"), w: 70, d: 70, h: 160, tondo: 1, intero: 1, mat: "terracotta", mats: ["terracotta", "cemento", "bianco", "nero", "pietra"], lim: { w: [30, 200], h: [40, 400] },
    opz: () => [["pianta", t("Pianta", "Plant"), [["foglie", t("Verde", "Leafy")], ["alberello", t("Alberello", "Topiary")], ["fiori", t("Fiorita", "Flowering")]]]],
    parti: (w, d, h, x) => { const c = w / 2, r = w / 2, hv = Math.min(.65, h * .36), L = [C("c", c, c, r * .72, 0, hv - .04, r * .96), C("a", c, c, r, hv - .05, hv, r), C("ter", c, c, r * .9, hv - .06, hv - .035)];
      if (x?.pianta === "alberello") { const rb = Math.min(w * .48, (h - hv) * .32); L.push(C("tro", c, c, .025, hv - .04, h - rb * 1.6), Sf("v_medio", c, h - rb, c, rb)); }
      else { L.push(...chioma(c, hv - .05, c, r * 1.05, h - hv + .05, "v_medio", x?.semplice, 4)); if (x?.pianta === "fiori" && !x?.semplice) L.push(...fiori(c, hv + (h - hv) * .5, c, r * .95, (h - hv) * .45, "rosa", 22)); }
      return L; } },
  aiuola: { cat: "esterno", n: t("Aiuola", "Flower bed"), w: 200, d: 80, h: 45, intero: 1, mat: "pietra", mats: ["pietra", "mattoni", "legno", "cemento", "terracotta"], lim: { w: [40, 1000], d: [30, 400], h: [15, 150] },
    opz: () => [["fiore", t("Fiori", "Flowers"), [["misti", t("Misti", "Mixed")], ...OPZ_FIORE()]]],
    parti: (w, d, h, x) => { const hb = Math.min(.3, h * .55), s = .06, L = [B("c", 0, w, 0, hb, 0, s), B("c", 0, w, 0, hb, d - s, d), B("c", 0, s, 0, hb, s, d - s), B("c", w - s, w, 0, hb, s, d - s), B("ter", s, w - s, 0, hb - .03, s, d - s)];
      if (x?.semplice) { L.push(B("v_medio", s + .02, w - s - .02, hb - .03, h, s + .02, d - s - .02)); return L; }
      const nx = Math.max(1, Math.round((w - 2 * s) / .3)), nz = Math.max(1, Math.round((d - 2 * s) / .3)), px = (w - 2 * s) / nx, pz = (d - 2 * s) / nz, rp = Math.min(px, pz) * .55, hp = Math.max(.06, h - hb);
      const M = Object.keys(FIORI), ky = Math.max(.55, Math.min(1.25, hp * .55 / rp)), yc = hb - .02 + rp * ky * .45;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const cx = s + px * (i + .5), cz = s + pz * (j + .5), fi = x?.fiore && x.fiore !== "misti" ? x.fiore : M[(i * 3 + j * 5) % M.length];
        L.push(Sf((i + j) % 2 ? "v_medio" : "v_medio2", cx, yc, cz, rp, { sc: [1, ky, 1], lp: 1 }));
        for (let k = 0; k < 3; k++) { const a = k * 2.09 + i + j; L.push(Fi("fi_" + fi, cx + Math.cos(a) * rp * .42, yc + rp * ky * (.78 + .08 * (k % 2)), cz + Math.sin(a) * rp * .42, Math.min(.04, rp * .26))); } }
      return L; } },
  robot_aspirapolvere: { cat: "lavanderia", n: t("Robot aspirapolvere", "Robot vacuum"), w: 35, d: 35, h: 10, mat: "bianco", mats: ["bianco", "nero"], tondo: 1, lega: "robot",
    parti: (w, d, h) => [C("c", w / 2, d / 2, w / 2, .01, h * .8), C("ner", w / 2, d / 2, w / 2 - .01, h * .8, h * .82), C("c", w / 2, d / 2 - .06, .045, h * .8, h), C("led", w / 2, d * .82, .012, h * .8, h * .82 + .002),
      B("ner", w * .2, w * .8, .01, h * .7, d - .02, d + .004), C("ner", w / 2, d / 2, w / 2 - .02, 0, .012)] },
  base_robot: { cat: "lavanderia", n: t("Base del robot", "Robot dock"), w: 34, d: 14, h: 11, mat: "bianco", mats: ["bianco", "nero"], muro: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d * .7), B("c", .03, w - .03, 0, .012, d * .7, d), B("led", w / 2 - .02, w / 2 + .02, h * .7, h * .78, d * .7, d * .7 + .002)] },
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
/* ---------- 0.8.28: aiuti per siepi e piante ---------- */
const OPZ_VERDE = () => [["scuro", t("Scuro", "Dark")], ["medio", t("Verde", "Green")], ["chiaro", t("Chiaro", "Light")], ["oro", t("Dorato", "Golden")], ["rosso", t("Rosso", "Red")]];
const OPZ_FIORE = () => [["rosa", t("Rosa", "Pink")], ["bianco", t("Bianchi", "White")], ["giallo", t("Gialli", "Yellow")], ["lilla", t("Lilla", "Lilac")], ["rosso", t("Rossi", "Red")], ["arancio", t("Arancio", "Orange")]];
const verde = (x, d0 = "medio") => "v_" + (VERDI[x?.verde] ? x.verde : d0);
/* un fiorellino: un cubetto (12 triangoli: da lontano è un puntino di colore, come una sfera ma molto più leggero) */
const Fi = (R, x, y, z, r) => B(R, x - r, x + r, y - r, y + r, z - r, z + r);
/* un numero fisso a caso per ogni i (le piante non cambiano a ogni disegno) */
const fisso = i => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };
/** una chioma tonda: n palle intorno a una centrale, dentro il cilindro di raggio r e alto h che parte da y0 (semplice = una palla sola) */
function chioma(cx, y0, cz, r, h, V, semplice, n = 5) {
  const k = Math.max(.35, Math.min(2.2, h / (2 * r)));
  if (semplice) return [Sf(V, cx, y0 + h / 2, cz, r * .96, { sc: [1, k, 1] })];
  const L = [Sf(V, cx, y0 + h * .5, cz, r * .72, { sc: [1, k * 1.05, 1], lp: 1 })];
  for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n + .4, q = r * .36;
    L.push(Sf(i % 2 ? V + "2" : V, cx + Math.cos(a) * q, y0 + h * (.4 + .12 * (i % 2)), cz + Math.sin(a) * q, r * .6, { sc: [1, k * .95, 1], lp: 1 })); }
  L.push(Sf(V + "2", cx + r * .08, y0 + h - r * .42 * k, cz - r * .06, r * .45, { sc: [1, k, 1], lp: 1 }));
  return L;
}
/** n fiorellini sulla superficie di una palla (centro cx, cy, cz; raggio r in pianta, ry in altezza), solo nella metà alta e intorno */
function fiori(cx, cy, cz, r, ry, col, n) {
  const R = "fi_" + (FIORI[col] ? col : "rosa"), L = [];
  for (let i = 0; i < n; i++) { const u = (i + .5) / n, th = Math.acos(1 - 1.5 * u), ph = i * 2.39996;
    L.push(Fi(R, cx + Math.sin(th) * Math.cos(ph) * r, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * r, .03 + fisso(i) * .012)); }
  return L;
}
/** la siepe: lunga w, spessa d, alta h; fitta (bozzi in cima e sui fianchi), potata (squadrata) o con fiori */
function siepe(w, d, h, x) {
  const V = verde(x), V2 = V + "2", tipo = x?.tipo || "fitta";
  if (tipo === "potata" || x?.semplice) return [B("tro", .04, w - .04, 0, .1, d * .2, d * .8), B(V, 0, w, .08, h - .04, 0, d), B(V2, .012, w - .012, h - .04, h, .012, d - .012)];
  const L = [B(V, .03, w - .03, .06, h - d * .3, .03, d - .03), B("tro", .06, w - .06, 0, .08, d * .25, d * .75)];
  const r = d * .42, n = Math.max(2, Math.round((w - r) / (r * 1.25)));
  for (let i = 0; i < n; i++) { const xi = r * .9 + (w - r * 1.8) * (n > 1 ? i / (n - 1) : .5);
    L.push(Sf(i % 2 ? V : V2, xi, h - r * .8, d / 2 + (fisso(i) - .5) * d * .1, r, { sc: [1.15, .8, 1.12], lp: 1 })); }
  /* i fianchi: grandi rigonfiamenti piatti dello stesso verde, a caso e sovrapposti (da lontano una superficie mossa, non a pallini) */
  const nf = Math.max(2, Math.round(w / (d * .55)));
  for (let i = 0; i < nf; i++) for (const z of [d * .2, d * .8]) { const xi = (i + .5) * w / nf + (fisso(i + z) - .5) * d * .3, y = (h - r) * (.3 + .45 * fisso(i * 3 + z)), rr = d * (.38 + .12 * fisso(i * 7 + z));
    L.push(Sf(V, Math.min(w - rr, Math.max(rr, xi)), y, z, rr, { sc: [1.25, 1.25, .4], lp: 1 })); }
  if (tipo === "fiori") { const R = "fi_" + (FIORI[x?.fiore] ? x.fiore : "rosa"), m = Math.round(w * 9);
    for (let i = 0; i < m; i++) { const u = fisso(i * 7 + 1), sopra = i % 3 === 0, z = sopra ? d * (.15 + .7 * fisso(i * 5)) : i % 3 === 1 ? -.005 : d + .005, y = sopra ? h - .03 : (h - r) * (.25 + .7 * fisso(i * 11));
      L.push(Fi(R, .05 + u * (w - .1), y, z, .026 + fisso(i * 13) * .012)); } }
  return L;
}
function letto(w, d, h) {
  const L = [...gambe("ner", w, d, .1, .05, .04), B("c", 0, w, .1, .32, .05, d), B("c", 0, w, 0, h, 0, .06), B("len", .03, w - .03, .32, .52, .07, d - .03), B("cop", .015, w - .015, .3, .555, Math.min(.62, d * .32), d - .015)];
  const n = w > 1.2 ? 2 : 1, pw = (w - .12) / n;
  for (let i = 0; i < n; i++) L.push(B("len2", .06 + i * pw + .02, .06 + (i + 1) * pw - .02, .52, .62, .1, .42));
  return L;
}

/** le categorie del pannello: [chiave, icona, nome] */
export const CATEGORIE = () => [["soggiorno", "🛋️", t("Soggiorno", "Living room")], ["camera", "🛏️", t("Camera", "Bedroom")], ["tavoli", "🪑", t("Tavoli e studio", "Tables and study")],
  ["cucina", "🍳", t("Cucina", "Kitchen")], ["bagno", "🛁", t("Bagno", "Bathroom")], ["lavanderia", "🧺", t("Lavanderia", "Laundry")], ["ingresso", "🚪", t("Ingresso", "Hallway")],
  ["luci", "💡", t("Luci", "Lights")], ["caldo", "🌡️", t("Clima e riscaldamento", "Climate and heating")], ["decoro", "🪴", t("Decoro", "Decor")], ["esterno", "🌳", t("Esterno e giardino", "Outdoor and garden")], ["bimbi", "🧸", t("Cameretta", "Kids' room")], ["struttura", "🏛️", t("Pilastri e travi", "Pillars and beams")], ["misura", "📐", t("Su misura e sottotetto", "Custom and under the roof")]];

let CACHE = null, LINGUA = null;
/** la scheda di un tipo di mobile (null se non esiste più) */
export function def(k) { const l = t("it", "en"); if (!CACHE || LINGUA !== l) { CACHE = CATALOGO(); LINGUA = l; } return CACHE[k] || null; }
export const tipi = () => { def("x"); return Object.keys(CACHE); };
const num = (v, a, b, d) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d;
/** le scelte di un mobile (0.8.24.3: D.opz() = [[chiave, nome, [[valore, nome], …], valore di partenza]]) */
export function opzioni(D, m) { const o = {}; for (const [k, , V, d0] of D?.opz?.() || []) o[k] = V.some(v => v[0] === m?.[k]) ? m[k] : d0 ?? V[0][0]; return o; }
/** le misure di un mobile in metri (quelle scelte, altrimenti quelle della libreria) e il materiale */
export function misure(m) {
  const D = def(m.k) || { w: 50, d: 50, h: 50 }, lim = k => (D.lim?.[k]?.[1] ?? (k === "h" ? 300 : 600)) / 100, w = num(m.w, .1, lim("w"), D.w / 100);
  const h = num(m.h, .01, lim("h"), D.h / 100);
  return { w, d: D.tondo ? w : num(m.d, .1, lim("d"), D.d / 100), h, q: D.sospeso ? num(m.q, 0, 3, (D.q || 0) / 100) : 0,
    ...opzioni(D, m), mat: D.mats ? (D.mats.includes(m.mat) ? m.mat : D.mat) : D.mat || "bianco", ...(D.h2 ? { h2: num(m.h2, .05, h, Math.min(h, D.h2 / 100)) } : {}) };
}
/** le forme del mobile con le sue misure */
export function forme(m, extra) { const D = def(m.k); if (!D) return []; const x = { ...misure(m), ...extra }; try { const F = D.parti(x.w, x.d, x.h, x); return m.sx && D.asimm ? specchia(F, x.w) : F; } catch (e) { console.warn("casa3d mobile", m.k, e); return []; } }
/** il mobile specchiato da sinistra a destra (0.8.21: il divano ad angolo con la penisola dall'altra parte); three.js: x = r sin θ, quindi θ → −θ */
function specchia(F, w) {
  return F.map(f => { const g = { ...f };
    if ("x0" in g) { g.x0 = w - f.x1; g.x1 = w - f.x0; }
    if ("x" in g) g.x = w - f.x;
    if (g.o) g.o = [w - f.o[0], f.o[1]]; if (g.rz) g.rz = -f.rz;
    if (g.th) g.th = [-(f.th[0] + f.th[1]), f.th[1]];
    return g; });
}
