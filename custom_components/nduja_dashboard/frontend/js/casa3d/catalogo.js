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
  /* 0.8.29: i colori pastello delle camerette, il rosso e l'acciaio (macchinetta del caffè) */
  azzurro: [t("Azzurro", "Light blue"), "#a9cbe3", .7, 0], rosa: [t("Rosa", "Pink"), "#efc0cb", .7, 0], salvia: [t("Verde salvia", "Sage green"), "#b4c8ad", .7, 0],
  giallo: [t("Giallo", "Yellow"), "#f2dc96", .7, 0], rosso: [t("Rosso", "Red"), "#b3312b", .38, 0], acciaio: [t("Acciaio", "Steel"), "#c4c9cf", .28, .8],
  /* 0.8.39 (#45): il verde chiaro (anche per la cucina) */
  verde_chiaro: [t("Verde chiaro", "Light green"), "#a9c98f", .6, 0], verde: [t("Verde", "Green"), "#3f6b46", .7, 0],
});
/** 🎨 0.8.39 (#45): i colori proposti in «Altro colore…» (m.mat = "#rrggbb", per tutti i mobili che hanno la scelta del materiale) */
export const COLORI_LIBERI = () => [["#a9c98f", t("Verde chiaro", "Light green")], ["#b4c8ad", t("Verde salvia", "Sage green")], ["#3f6b46", t("Verde bosco", "Forest green")], ["#a9cbe3", t("Azzurro", "Light blue")],
  ["#3d5f8f", t("Blu", "Blue")], ["#b8ab98", t("Tortora", "Taupe")], ["#8d9299", t("Grigio", "Grey")], ["#f2dc96", t("Giallo", "Yellow")]];
export const coloreLibero = v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
/** i colori fissi: [colore, ruvidità, metallo, trasparenza] */
export const RUOLI = {
  ner: ["#2a2c31", .55, 0], acc: ["#b9bec6", .3, .7], cer: ["#f5f5f3", .22, 0], cer2: ["#e3e9ec", .18, 0], sed: ["#fbfbfa", .3, 0], vet: ["#bfe3f5", .06, .1, .28],
  sch: ["#16181d", .2, .1], par: ["#efe5cf", .85, 0], len: ["#f2f0ea", .95, 0], len2: ["#ffffff", .95, 0], cop: ["#8ea3b9", .95, 0], pia: ["#3b3d43", .35, 0],
  lav: ["#8c929a", .3, .6], fuoco: ["#16171b", .12, 0], forno: ["#1d2026", .1, 0], led: ["#1b2a3d", .3, 0], pan: ["#dfe2e6", .4, 0], ces: ["#5c626b", .35, .5],
  pal: ["#c7ccd3", .4, .3], vas: ["#b46c4a", .8, 0], ter: ["#4a3628", 1, 0], ver: ["#4f8f54", .85, 0], ver2: ["#3b7444", .85, 0],
  rad: ["#f1f1ee", .38, .05], pel: ["#a8784f", 1, 0], leg: ["#c89a63", .7, 0], spe: ["#c4d3dc", .12, .15], pel2: ["#e2c8a4", 1, 0], acq: ["#5fb7e6", .05, 0, .35], lib1: ["#b5523f", .8, 0], lib2: ["#3f6f9e", .8, 0], lib3: ["#d0a24a", .8, 0], lib4: ["#5d8a5e", .8, 0], taglio: ["#353a45", .8, 0],
};
RUOLI.gua = ["#4a4d52", .8, .2];
RUOLI.memb = ["#3d4047", .55, .15];   // 0.8.49: le membrane delle casse
/* 0.8.29: neon e LED (si accendono), alone della luce (trasparente, solo quando è accesa), vapore e caffè (macchinetta), chicchi, cristalli,
   lavagna, i quattro pastello fissi dei giochi, asfalto e prato del tappeto a pista */
Object.assign(RUOLI, { neo: ["#eef2f4", .3, 0], alo: ["#fff4d8", .9, 0, .25], vap: ["#f4f6f8", 1, 0, .55], caf: ["#5b3420", .25, 0], chi: ["#4a2c1a", .7, 0], cri: ["#e6f3fb", .05, .15, .55],
  lvg: ["#2f4a3c", .85, 0], pa1: ["#a9cbe3", .75, 0], pa2: ["#efc0cb", .75, 0], pa3: ["#b4c8ad", .75, 0], pa4: ["#f2dc96", .75, 0], asf: ["#5d6168", .9, 0], pst: ["#9cbf8f", .95, 0], pst2: ["#7fae72", .95, 0] });
/* 0.8.28, giardino: i verdi di siepi e piante (due toni ciascuno), i fiori, i tronchi e i frutti */
export const VERDI = { scuro: ["#2e5a32", "#3d6e3f"], medio: ["#467d3b", "#5b9248"], chiaro: ["#6e9e45", "#88b457"], oro: ["#8e9b38", "#aab24b"], rosso: ["#7a3b31", "#94503c"], argento: ["#7f9170", "#98a887"] };
const FIORI = { rosa: "#e483ad", bianco: "#f4f1e8", giallo: "#ecc94b", lilla: "#a77fd6", rosso: "#d2453c", arancio: "#ee8a3a" };
for (const [k, [a, b]] of Object.entries(VERDI)) { RUOLI["v_" + k] = [a, .92, 0]; RUOLI["v_" + k + "2"] = [b, .9, 0]; }
for (const [k, c] of Object.entries(FIORI)) RUOLI["fi_" + k] = [c, .8, 0];
Object.assign(RUOLI, { tro: ["#6a4b33", .95, 0], tro_p: ["#8a7458", .95, 0], tro_p2: ["#76624a", .95, 0], tro_u: ["#6f675a", .95, 0], fr_arance: ["#f08a1c", .6, 0], fr_limoni: ["#f2d43a", .6, 0], fr_mele: ["#c8322b", .55, 0] });
RUOLI.teg = ["#a9532f", .75, 0]; RUOLI.ard = ["#3f4247", .7, .05]; RUOLI.pol = ["#dde8ee", .15, 0, .45]; RUOLI.mur = ["#ece8e1", .9, 0];   // tegole, ardesia, policarbonato, muratura (0.8.24.4)   // guaina e lamiera della copertura (0.8.24.3)
const mix = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); return "#" + [n >> 16, (n >> 8) & 255, n & 255].map(v => f(v).toString(16).padStart(2, "0")).join(""); };
/** il colore di un ruolo per un mobile col materiale mat: [colore, ruvidità, metallo, trasparenza] */
/** 0.8.29.1: le luci (non il ventilatore né la giostrina, che usano già ent2 per altro) possono avere una seconda luce collegata (m.ent2) */
export const doppiaLuce = D => D?.lega === "luce" && !D.ventola && !D.giostra;
/** 💡 0.8.39 (#45): quante luci si possono collegare a un oggetto (la piantana a tre luci ha anche m.ent3) */
export const luciDi = D => D?.luci3 ? 3 : doppiaLuce(D) ? 2 : 1;
export function colore(r, mat) {
  if (r === "c" || r === "a") {
    const lib = coloreLibero(mat), M = lib ? ["", mat.toLowerCase(), .6, 0] : MAT()[mat] || MAT().legno, ch = i => parseInt(M[1].slice(i, i + 2), 16);
    const chiaro = lib ? ch(1) * .3 + ch(3) * .59 + ch(5) * .11 > 150 : ch(1) > 150;   // il colore libero: chiaro o scuro dalla luminosità
    return r === "c" ? [M[1], M[2], M[3]] : [mix(M[1], chiaro ? -.14 : .2), M[2], M[3]];
  }
  return RUOLI[r] || RUOLI[String(r).replace(/[23]$/, "")] || RUOLI.ner;   // «par2», «neo2», «alo2» (e «…3», 0.8.39): le parti della seconda e terza luce, stesso colore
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
  mobile_tv: { asimm: 1, cat: "soggiorno", n: t("Mobile TV con TV", "TV unit with TV"), w: 180, d: 45, h: 50, mat: "legno", mats: ["legno", "bianco", "nero"], muro: 1, lega: "media", ledTv: 1, opz: () => [OPZ_LED_TV()],
    parti: (w, d, h, x) => { const tw = Math.min(w - .1, 1.24), th = tw * .58, c = w / 2, L = [B("ner", .05, w - .05, 0, .06, .04, d - .04), B("c", 0, w, .06, h, 0, d)];
      if (x?.led === "si") L.push(...ledTv(c - tw / 2, c + tw / 2, h + .07, h + .07 + th, d / 2 - .03));
      for (const f of [1 / 3, 2 / 3]) L.push(fessuraV(w * f, .09, h - .03, d));
      L.push(B("ner", c - .16, c + .16, h, h + .015, d / 2 - .1, d / 2 + .06), B("ner", c - .03, c + .03, h, h + .09, d / 2 - .025, d / 2 + .005),
        B("ner", c - tw / 2, c + tw / 2, h + .07, h + .07 + th, d / 2 - .03, d / 2), B("sch", c - tw / 2 + .012, c + tw / 2 - .012, h + .082, h + .07 + th - .012, d / 2, d / 2 + .003));
      return L; } },
  tv: { cat: "soggiorno", n: t("TV a parete", "Wall TV"), w: 123, d: 6, h: 71, q: 100, mat: "nero", muro: 1, sospeso: 1, lega: "media", ledTv: 1, opz: () => [OPZ_LED_TV()],
    parti: (w, d, h, x) => [B("ner", 0, w, 0, h, 0, d), B("sch", .012, w - .012, .012, h - .012, d, d + .003), ...(x?.led === "si" ? ledTv(0, w, 0, h, d * .4) : [])] },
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
      /* 0.8.49 (#54): ogni lamella è un gruppo che gira intorno al suo asse (l0, l1…): chiuse piatte, aperte quasi dritte (vista3d.js, cover collegata o scelta) */
      let i = 0; for (let z = s + .05; z < d - s - .1; z += .2, i++) L.push(B("a", s, w - s, h - .07, h - .03, z, z + .16, { g: "l" + i, pv: [w / 2, h - .05, z + .08] }));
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
  vialetto_ingresso: { cat: "esterno", n: t("Vialetto d'ingresso", "Entrance path"), w: 400, d: 120, h: 3, intero: 1, piatto: 1, pavim: 1, vialetto: 1, mat: "cemento", mats: ["cemento", "pietra", "bianco"],
    lim: { w: [50, 3000], d: [50, 400], h: [1, 20] },
    opz: () => [["pav", t("Pavimento", "Paving"), [["porfido", t("Porfido", "Porphyry setts")], ["autobloccanti", t("Autobloccanti", "Concrete pavers")], ["vialetto", t("Lastre di pietra", "Stone slabs")],
      ["pietra", t("Pietra", "Stone")], ["cemento", t("Cemento", "Concrete")], ["stampato", t("Cemento stampato", "Stamped concrete")], ["ghiaia", t("Ghiaia", "Gravel")], ["cotto", t("Cotto", "Terracotta")]], "porfido"],
      ["bordo", t("Cordolo", "Kerb"), [["si", t("Sì, ai due lati", "Yes, both sides")], ["no", t("No", "No")]], "si"],
      /* 〰️ 0.8.29.3: dritto o in curva (angolo, verso, raggio interno) */
      ["forma", t("Forma", "Shape"), [["dritto", t("Dritto", "Straight")], ["curva", t("Curva", "Curve")]], "dritto"],
      ["verso", t("Gira", "Turns"), [["destra", t("A destra", "Right")], ["sinistra", t("A sinistra", "Left")]], "destra", { se: m => m.forma === "curva" }],
      ["angolo", t("Angolo", "Angle"), ["15", "30", "45", "60", "90", "120", "150", "180"].map(v => [v, v + "°"]), "90", { se: m => m.forma === "curva" }],
      ["raggio", t("Raggio interno", "Inner radius"), ["0.5", "1", "1.5", "2", "3", "4", "5", "6", "8", "10"].map(v => [v, v.replace(".", t(",", ".")) + " m"]), "2", { se: m => m.forma === "curva" }]],
    /* in curva le misure (w × d) sono il riquadro dell'arco, la larghezza del vialetto è in lar (= la «d» scritta dall'utente) */
    dimOpz: x => x.forma === "curva" ? curvaVialetto(x) : null,
    parti: (w, d, h, x) => x?.vc ? partiCurva(h, x) : x?.bordo === "no" ? [] : [B("c", 0, w, 0, h + .03, 0, .08), B("c", 0, w, 0, h + .03, d - .08, d)] },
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
    opz: () => [["pianta", t("Pianta", "Plant"), [["foglie", t("Verde", "Leafy")], ["alberello", t("Alberello", "Topiary")], ["fiori", t("Fiorita", "Flowering")], ["limone", t("Limone", "Lemon tree")]]]],
    parti: (w, d, h, x) => { const c = w / 2, r = w / 2, hv = Math.min(.65, h * .36), L = [C("c", c, c, r * .72, 0, hv - .04, r * .96), C("a", c, c, r, hv - .05, hv, r), C("ter", c, c, r * .9, hv - .06, hv - .035)];
      /* 🍋 0.8.39 (#45): il limone in vaso: alberello col fusto, chioma tonda e una decina di limoni */
      if (x?.pianta === "limone") { const rb = Math.max(.12, Math.min(w * .62, (h - hv) * .36)), yc = h - rb * .95;
        L.push(C("tro", c, c, .03, hv - .04, yc - rb * .5, .022), ...chioma(c, yc - rb * .95, c, rb, rb * 1.9, "v_scuro", x?.semplice, 4));
        if (!x?.semplice) for (let i = 0; i < 11; i++) { const u = (i + .5) / 11, th = Math.acos(1 - 1.5 * u), ph = i * 2.39996;
          L.push(Sf("fr_limoni", c + Math.sin(th) * Math.cos(ph) * rb * .98, yc + Math.cos(th) * rb * .85 - rb * .12, c + Math.sin(th) * Math.sin(ph) * rb * .98, Math.max(.025, rb * .09), { sc: [1, 1.25, 1], lp: 1 })); }
      }
      else if (x?.pianta === "alberello") { const rb = Math.min(w * .48, (h - hv) * .32); L.push(C("tro", c, c, .025, hv - .04, h - rb * 1.6), Sf("v_medio", c, h - rb, c, rb)); }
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
  striscia_led: { cat: "luci", n: t("Striscia LED", "LED strip"), w: 200, d: 2, h: 1.5, q: 240, mat: "bianco", sospeso: 1, muro: 1, intero: 1, lega: "luce", luce: (w, d, h, x) => x?.dir === "v" ? [w / 2, h / 2, d] : [w / 2, 0, d],
    /* 0.8.49 (#54): anche in verticale (lungo lo spigolo, dietro un mobile): l'altezza diventa la lunghezza; cambiando verso le misure ripartono */
    opz: () => [["dir", t("Verso", "Direction"), [["o", t("Orizzontale", "Horizontal")], ["v", t("Verticale", "Vertical")]], "o"]], rimetti: ["dir"],
    base: o => o.dir === "v" ? { w: 10, h: 200, q: 30 } : null,
    parti: (w, d, h, x) => x?.dir === "v" ? [B("c", w / 2 - .008, w / 2 + .008, 0, h, 0, d * .5), B("par", w / 2 - .008, w / 2 + .008, 0, h, d * .5, d)] : [B("c", 0, w, 0, h, 0, d * .5), B("par", 0, w, 0, h, d * .5, d)] },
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
  ...nuovi029(),
  ...nuovi02993(),
  ...rosone02993(),
  ...nuovi0839(),
  ...nuovi0849(),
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
  ["luci", "💡", t("Luci", "Lights")], ["audio", "🔊", t("Audio e hi-fi", "Audio and hi-fi")], ["caldo", "🌡️", t("Clima e riscaldamento", "Climate and heating")], ["decoro", "🪴", t("Decoro", "Decor")], ["esterno", "🌳", t("Esterno e giardino", "Outdoor and garden")], ["fuori", "🏮", t("Luci da fuori", "Outdoor lights")], ["bimbi", "🧸", t("Cameretta", "Kids' room")], ["energia", "⚡", t("Energia", "Energy")], ["struttura", "🏛️", t("Pilastri e travi", "Pillars and beams")], ["misura", "📐", t("Su misura e sottotetto", "Custom and under the roof")]];

let CACHE = null, LINGUA = null;
/** la scheda di un tipo di mobile (null se non esiste più) */
export function def(k) { const l = t("it", "en"); if (!CACHE || LINGUA !== l) { CACHE = conVerdi(CATALOGO()); LINGUA = l; } return CACHE[k] || null; }
/* 🎨 0.8.39 (#45): verde chiaro e verde salvia anche per la cucina, gli armadi, le cassettiere, le librerie, i mobili del bagno e del soggiorno */
const CON_VERDI = ["cucina_base", "lavello", "piano_cottura", "forno", "lavastoviglie", "pensile", "isola", "colonna_forno", "colonna_dispensa", "frigo_incasso", "penisola", "base_angolo",
  "armadio", "armadio_muro", "cassettiera", "cassettiera_stretta", "comodino", "libreria", "libreria_cubi", "libreria_alta", "madia", "vetrina", "mobile_tv", "mobile_bagno", "mobile_colonna_bagno",
  "mobile_ingresso", "scarpiera", "mobile_misura", "cassettiera_misura", "scaffale_misura"];
function conVerdi(K) { for (const k of CON_VERDI) { const D = K[k]; if (D?.mats) for (const v of ["verde_chiaro", "salvia"]) if (!D.mats.includes(v)) D.mats = [...D.mats, v]; } return K; }
export const tipi = () => { def("x"); return Object.keys(CACHE); };
const num = (v, a, b, d) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d;
/** le scelte di un mobile (0.8.24.3: D.opz() = [[chiave, nome, [[valore, nome], …], valore di partenza]]) */
export function opzioni(D, m) { const o = {}; for (const [k, , V, d0] of D?.opz?.() || []) o[k] = V.some(v => v[0] === m?.[k]) ? m[k] : d0 ?? V[0][0]; return o; }
/** 0.8.49 (#54): i mobili da terra che si possono alzare (non tappeti e pavimenti, pilastri, siepi, irrigatori, pannelli, robot, né chi cambia posa con le scelte) */
export const alzabile = D => !!D && !D.sospeso && !D.piatto && !D.strutt && !D.alSoffitto && !D.dimOpz && !D.sospesoSe && !D.siepe && !D.bordo && !D.irr && !D.pavim && !D.fv && !D.inv && D.lega !== "robot" && D.lega !== "irrig" && D.lega !== "allaga";
/** le misure di un mobile in metri (quelle scelte, altrimenti quelle della libreria) e il materiale */
function misureBase(m) {
  const D1 = def(m.k) || { w: 50, d: 50, h: 50 }, o = opzioni(D1, m);
  /* 0.8.39: alcune scelte cambiano le misure di partenza (l'unità esterna con due ventole) e l'essere appesa (a muro: «Da terra») */
  const D = D1.base ? { ...D1, ...D1.base(o) } : D1, sosp = !!(D.sospeso || D.sospesoSe?.(o));
  const lim = k => (D.lim?.[k]?.[1] ?? (k === "h" ? 300 : 600)) / 100, w = num(m.w, .1, lim("w"), D.w / 100);
  const h = num(m.h, .01, lim("h"), D.h / 100);
  /* 0.8.49 (#54): anche i mobili da terra si alzano a piacere (m.q, «Da terra»): il mobile TV attaccato al muro, un pensile fatto con un mobile basso… */
  return { w, d: D.tondo ? w : num(m.d, .1, lim("d"), D.d / 100), h, q: sosp ? num(m.q, 0, 3, (D.q || 0) / 100) : alzabile(D) ? num(m.q, 0, 3, 0) : 0, ...(sosp && !D.sospeso ? { sosp: true } : {}),
    ...o, mat: D.mats ? (D.mats.includes(m.mat) || coloreLibero(m.mat) ? m.mat : D.mat) : D.mat || "bianco", ...(D.h2 ? { h2: num(m.h2, .05, h, Math.min(h, D.h2 / 100)) } : {}),
    ...(doppiaLuce(D) && m.ent2 ? { ent2: m.ent2 } : {}) };   // 0.8.29.1: con la seconda luce alcune forme cambiano (il controsoffitto con due tipi di luce)
}
/* 0.8.29.3: alcuni mobili (i pannelli solari) hanno le misure date dalle scelte (file × colonne…): D.dimOpz(x) → { w, d, h } */
export function misure(m) { const x = misureBase(m), D = def(m.k); return D?.dimOpz ? { ...x, ...D.dimOpz(x) } : x; }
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

/* ================= 0.8.29: 💡 luci, 🏮 luci da fuori, 🧸 camerette, ☕ caffè, ▭ controsoffitto (richieste di Giovanni dell'11 dicembre) =================
   Tutto disegnato qui con le stesse forme semplici. Le luci hanno lega "luce": il paralume e i bulbi («par»), i neon e i LED («neo») si accendono col colore
   e la luminosità della luce collegata; l'alone («alo», trasparente) c'è solo quando è accesa. Il ventilatore ha anche un ventilatore (m.ent2) che fa girare
   le pale; la giostrina gira con la luce accesa o con un media player che suona; la macchinetta del caffè (lega "elettro") ha la spia, il vapore e il caffè
   che scende (vista3d.js → statiMobili). Il controsoffitto (velo) con i muri tagliati resta un'ombra trasparente, ma i neon accesi si vedono. */
const nOpz = (x, k, a, b, d) => { const v = Math.round(+x?.[k]); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
const OPZ_N = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [String(a + i), String(a + i)]);
const PASTELLI = ["bianco", "azzurro", "rosa", "salvia", "giallo"];
/** un pezzo orizzontale che va dal centro (cx, cz) verso l'angolo a (three.js: girata di a intorno all'asse verticale), lungo len, spesso s */
const raggio = (r, cx, cz, l0, len, a, y0, y1, s, o) => B(r, cx + l0, cx + len, y0, y1, cz - s, cz + s, { ry: a, oy: [cx, cz], ...o });
/** il punto alla distanza l dal centro nella direzione a (lo stesso verso di raggio()) */
const punta = (cx, cz, l, a) => [cx + l * Math.cos(a), cz - l * Math.sin(a)];
/** un anello orizzontale di n pezzi (raggio R, spessore s) all'altezza y0…y1 */
const anelloO = (r, cx, cz, R, y0, y1, s, n = 28) => Array.from({ length: n }, (_, i) => { const L = 2 * Math.PI * R / n * 1.08; return B(r, cx - L / 2, cx + L / 2, y0, y1, cz - R - s, cz - R + s, { ry: i * 2 * Math.PI / n, oy: [cx, cz] }); });
/** una tazzina sul piattino (cx, cz, base y) */
const tazzina = (cx, y, cz) => [C("cer", cx, cz, .036, y, y + .006), C("cer", cx, cz, .024, y + .006, y + .058, .031), B("cer", cx + .028, cx + .042, y + .022, y + .046, cz - .004, cz + .004)];
/** il filo di vapore sopra la tazzina (gruppo «vap», gira piano) */
const vapore = (cx, y, cz) => [Sf("vap", cx + .008, y + .035, cz, .012, { sc: [1, 2.2, 1], g: "vap" }), Sf("vap", cx - .007, y + .08, cz + .004, .015, { sc: [1, 2, 1], g: "vap" }),
  Sf("vap", cx + .011, y + .13, cz - .003, .018, { sc: [1, 1.8, 1], g: "vap" }), Sf("vap", cx - .004, y + .18, cz + .002, .016, { sc: [1, 1.6, 1], g: "vap" })];
/** dove stanno la tazzina e il beccuccio nei tre modelli di macchinetta: [x, y del vassoio, z, y del beccuccio] */
const posCaffe = (w, d, h, mod) => mod === "espresso" ? [w * .42, .028, d * .8, h * .4] : mod === "super" ? [w / 2, .022, d * .79, h * .42] : [w / 2, .022, d * .79, h * .5];

function nuovi029() { return {
  /* ---------- 💡 luci in casa ---------- */
  faretto_incasso: { cat: "luci", n: t("Faretto da incasso", "Recessed downlight"), w: 10, d: 10, h: 3, q: 267, mat: "bianco", mats: ["bianco", "nero", "metallo"], sospeso: 1, alSoffitto: 1, tondo: 1, intero: 1, lega: "luce",
    lim: { w: [5, 40], h: [1, 15] }, luce: (w, d, h) => [w / 2, 0, d / 2],
    opz: () => [["forma", t("Forma", "Shape"), [["tondo", t("Tondo", "Round")], ["quadro", t("Quadrato", "Square")]]]],
    parti: (w, d, h, x) => x?.forma === "quadro" ? [B("c", 0, w, h * .6, h, 0, d), B("c", w * .1, w * .9, .004, h * .6, w * .1, w * .9), B("par", w * .2, w * .8, 0, .006, w * .2, w * .8)]
      : [C("c", w / 2, w / 2, w / 2, h * .6, h), C("c", w / 2, w / 2, w * .4, .004, h * .6, w * .44), C("par", w / 2, w / 2, w * .3, 0, .006)] },
  binario_orientabili: { cat: "luci", n: t("Binario con faretti orientabili", "Track with adjustable spots"), w: 150, d: 10, h: 22, q: 248, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, alSoffitto: 1, intero: 1, lega: "luce",
    lim: { w: [40, 600] }, luce: (w, d, h) => [w / 2, h * .2, d / 2],
    opz: () => [["n", t("Faretti", "Spots"), OPZ_N(2, 6), "4"]],
    parti: (w, d, h, x) => { const n = nOpz(x, "n", 2, 6, 4), c = d / 2, yj = Math.max(.1, h - .07), L = [B("c", 0, w, h - .035, h, c - .018, c + .018), B("c", -.004, .03, h - .042, h, c - .022, c + .022), B("c", w - .03, w + .004, h - .042, h, c - .022, c + .022)];
      for (let i = 0; i < n; i++) { const xx = w * (i + .5) / n, tl = (i % 2 ? 1 : -1) * (.35 + .12 * (i % 3)), o = { rx: tl, ox: [yj, c] };
        L.push(C("c", xx, c, .007, yj, h - .035), Sf("c", xx, yj, c, .014), B("c", xx - .03, xx + .03, yj - .13, yj - .012, c - .03, c + .03, o), B("par", xx - .025, xx + .025, yj - .136, yj - .13, c - .025, c + .025, o)); }
      return L; } },
  lampadario_bracci: { cat: "luci", n: t("Lampadario a bracci", "Arm chandelier"), w: 75, d: 75, h: 75, q: 190, mat: "metallo", mats: ["metallo", "nero", "legno", "bianco"], sospeso: 1, tondo: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .32, d / 2], opz: () => [["n", t("Bracci", "Arms"), OPZ_N(3, 8), "6"]],
    parti: (w, d, h, x) => { const n = nOpz(x, "n", 3, 8, 6), c = w / 2, r = w / 2 - .045, ya = h * .2, L = [C("c", c, c, .05, h - .02, h, .06), C("c", c, c, .008, h * .4, h - .02), C("c", c, c, .045, h * .24, h * .4, .028), Sf("c", c, ya, c, .045)];
      for (let i = 0; i < n; i++) { const a = (i + .5) / n * 2 * Math.PI, [ex, ez] = punta(c, c, r, a);
        L.push(raggio("c", c, c, 0, r, a, ya - .009, ya + .009, .009), C("c", ex, ez, .012, ya, ya + .05), C("c", ex, ez, .03, ya + .05, ya + .064, .036), C("len2", ex, ez, .011, ya + .064, ya + .16), Sf("par", ex, ya + .185, ez, .016, { sc: [1, 1.6, 1] })); }
      return L; } },
  lampadario_cristallo: { cat: "luci", n: t("Lampadario di cristallo", "Crystal chandelier"), w: 60, d: 60, h: 70, q: 195, mat: "metallo", mats: ["metallo", "nero", "bianco"], sospeso: 1, tondo: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .45, d / 2],
    parti: (w, d, h) => { const c = w / 2, L = [C("c", c, c, .05, h - .02, h, .06), C("c", c, c, .006, h * .7, h - .02), Sf("par", c, h * .45, c, Math.min(.06, w * .1)), C("c", c, c, .02, h * .1, h * .7)];
      for (const [k, yy, rr, n] of [[0, .62, .44, 18], [1, .42, .36, 14], [2, .24, .22, 10]]) { L.push(...anelloO("c", c, c, w * rr, h * yy - .004, h * yy + .004, .004, 20));
        for (let i = 0; i < n; i++) { const [px, pz] = punta(c, c, w * rr, (i + k * .5) / n * 2 * Math.PI); L.push(Sf("cri", px, h * yy - .05 - (i % 2) * .025, pz, .013, { sc: [1, 2.4, 1], lp: 1 })); } }
      L.push(Sf("cri", c, h * .06, c, .025, { sc: [1, 2, 1] })); return L; } },
  sospensione_multipla: { cat: "luci", n: t("Sospensione multipla", "Multi-pendant light"), w: 120, d: 25, h: 100, q: 170, mat: "nero", mats: ["nero", "bianco", "metallo", "legno"], sospeso: 1, alSoffitto: 1, intero: 1, lega: "luce",
    lim: { w: [30, 400] }, luce: (w, d, h) => [w / 2, .1, d / 2],
    opz: () => [["n", t("Lampade", "Lamps"), OPZ_N(2, 5), "3"], ["disp", t("Disposizione", "Layout"), [["fila", t("In fila su una barra", "In a row on a bar")], ["grappolo", t("A grappolo", "Cluster")]]]],
    parti: (w, d, h, x) => { const n = nOpz(x, "n", 2, 5, 3), gr = x?.disp === "grappolo", L = [];
      const P = gr ? Array.from({ length: n }, (_, i) => { const r = Math.min(w, d) / 2 * .55, a = i / n * 2 * Math.PI; return [w / 2 + (n > 1 ? r * Math.cos(a) : 0), d / 2 + (n > 1 ? r * Math.sin(a) * Math.min(1, d / w) : 0), .1 * (i % 3)]; })
        : Array.from({ length: n }, (_, i) => [w * (i + .5) / n, d / 2, 0]);
      const rr = Math.max(.05, Math.min(.12, (gr ? Math.min(w, d) * .3 : w / n * .38)));
      L.push(gr ? C("c", w / 2, d / 2, Math.min(w, d) * .3, h - .02, h) : B("c", .02, w - .02, h - .025, h, d / 2 - .025, d / 2 + .025));
      for (const [px, pz, dy] of P) L.push(C("ner", px, pz, .003, .17 + dy, h - .02), C("c", px, pz, rr, .02 + dy, .17 + dy, rr * .28), C("c", px, pz, rr * .3, .17 + dy, .19 + dy), Sf("par", px, .055 + dy, pz, rr * .38));
      return L; } },
  plafoniera_quadrata: { cat: "luci", n: t("Plafoniera quadrata", "Square ceiling light"), w: 50, d: 50, h: 8, q: 262, mat: "bianco", mats: ["bianco", "nero", "metallo", "legno"], sospeso: 1, alSoffitto: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, 0, d / 2], parti: (w, d, h) => [B("c", 0, w, h * .6, h, 0, d), B("par", .012, w - .012, 0, h * .6, .012, d - .012)] },
  plafoniera_anello: { cat: "luci", n: t("Plafoniera ad anello LED", "LED ring ceiling light"), w: 70, d: 70, h: 25, q: 245, mat: "bianco", mats: ["bianco", "nero", "metallo"], sospeso: 1, alSoffitto: 1, tondo: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, .02, d / 2], opz: () => [["n", t("Anelli", "Rings"), OPZ_N(1, 3), "1"]],
    parti: (w, d, h, x) => { const n = nOpz(x, "n", 1, 3, 1), c = w / 2, L = [C("c", c, c, .07, h - .015, h, .08)];
      for (let i = 0; i < n; i++) { const R = (w / 2 - .02) * (1 - i * .3), y = .01 + i * .05; L.push(...anelloO("c", c, c, R, y + .012, y + .028, .012), ...anelloO("neo", c, c, R, y, y + .012, .01));
        for (let k = 0; k < 3; k++) { const [px, pz] = punta(c, c, R, k * 2.094 + i); L.push(C("acc", px, pz, .0015, y + .028, h - .015)); } }
      return L; } },
  profilo_led: { cat: "luci", n: t("Profilo LED", "LED profile"), w: 200, d: 6, h: 4, q: 262, mat: "metallo", mats: ["metallo", "bianco", "nero"], sospeso: 1, alSoffitto: 1, intero: 1, lega: "luce",
    lim: { w: [20, 1500], d: [2, 20], h: [1, 15] }, luce: (w, d, h) => [w / 2, 0, d / 2],
    opz: () => [["posa", t("Posa", "Mounting"), [["soffitto", t("A soffitto (luce verso il basso)", "On the ceiling (light down)")], ["gola", t("In gola (luce verso il soffitto)", "In a cove (light up to the ceiling)")]]]],
    parti: (w, d, h, x) => x?.posa === "gola" ? [B("c", 0, w, 0, h - .006, 0, d), B("neo", .004, w - .004, h - .006, h, d * .15, d * .85), B("alo", -.05, w + .05, h + .004, h + .006, -.35, d + .35)]
      : [B("c", 0, w, .008, h, 0, d), B("neo", .004, w - .004, 0, .008, d * .12, d * .88)] },
  applique_su_giu: { cat: "luci", n: t("Applique su e giù", "Up-down wall light"), w: 10, d: 11, h: 22, q: 170, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h / 2, d * .6],
    parti: (w, d, h) => [B("c", w * .3, w * .7, h * .3, h * .7, 0, .015), B("c", w * .12, w * .88, 0, h, .015, d), B("par", w * .2, w * .8, -.003, 0, .03, d - .01), B("par", w * .2, w * .8, h, h + .003, .03, d - .01),
      C("alo", w / 2, d * .62, .03, h, h + .5, .2, { sc: [1, .45] }), C("alo", w / 2, d * .62, .2, -.5, 0, .03, { sc: [1, .45] })] },
  lampada_muro_braccio: { asimm: 1, cat: "luci", n: t("Lampada da lettura a muro", "Wall reading lamp"), w: 16, d: 50, h: 28, q: 105, mat: "nero", mats: ["nero", "metallo", "bianco", "legno"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h - .17, d - .06],
    parti: (w, d, h) => { const c = w / 2, ya = h - .03; return [B("c", c - .04, c + .04, h - .14, h, 0, .016), C("c", c, .04, .016, ya - .03, ya + .02), B("c", c - .008, c + .008, ya - .008, ya + .008, .016, d - .06), Sf("c", c, ya, d - .06, .016),
      C("c", c, d - .06, .006, ya - .07, ya), C("c", c, d - .06, .05, h - .17, ya - .07, .022), C("par", c, d - .06, .045, h - .175, h - .17)]; } },
  segnapasso_parete: { cat: "luci", n: t("Segnapasso a parete", "Wall step light"), w: 12, d: 4, h: 8, q: 30, mat: "bianco", mats: ["bianco", "nero", "metallo"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    lim: { q: [5, 120] }, luce: (w, d, h) => [w / 2, h * .3, d + .05],
    parti: (w, d, h, x) => [B("c", 0, w, 0, h, 0, d), B("ner", w * .1, w * .9, h * .1, h * .5, d, d + .004), B("par", w * .14, w * .86, h * .14, h * .44, d + .002, d + .005),
      C("alo", w / 2, d + .2, .22, -(x?.q ?? .3) + .004, -(x?.q ?? .3) + .007, .22, { sc: [1, .75] })] },
  led_sottopensile: { cat: "luci", n: t("LED sotto il pensile", "Under-cabinet LED"), w: 60, d: 32, h: 1.5, q: 143, mat: "metallo", mats: ["metallo", "bianco", "nero"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    lim: { w: [20, 400] }, luce: (w, d, h) => [w / 2, 0, d - .02],
    parti: (w, d, h) => [B("c", .01, w - .01, .005, h, d - .035, d - .005), B("neo", .015, w - .015, 0, .005, d - .03, d - .01)] },
  lampada_scrivania: { asimm: 1, cat: "luci", n: t("Lampada da scrivania", "Desk lamp"), w: 18, d: 46, h: 45, q: 75, mat: "nero", mats: ["nero", "bianco", "metallo", "rosso"], sospeso: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .62, d * .86],
    parti: (w, d, h) => { const c = w / 2, za = d * .17, yj = h * .88, zj = d * .4, l1 = Math.hypot(yj - .02, zj - za), a1 = Math.atan2(zj - za, yj - .02), zh = d * .86, yh = h * .72, l2 = Math.hypot(yh - yj, zh - zj), a2 = Math.atan2(zh - zj, yh - yj);
      return [C("c", c, za, .075, 0, .02, .07), B("c", c - .008, c + .008, .02, .02 + l1, za - .008, za + .008, { rx: a1, ox: [.02, za] }), Sf("c", c, yj, zj, .016),
        B("c", c - .008, c + .008, yj, yj + l2, zj - .008, zj + .008, { rx: a2, ox: [yj, zj] }), C("c", c, zh, .055, yh - .07, yh, .02), C("par", c, zh, .05, yh - .075, yh - .07)]; } },
  abat_jour: { cat: "luci", n: t("Abat-jour da comodino", "Bedside lamp"), w: 30, d: 30, h: 46, q: 50, mat: "bianco", mats: ["bianco", "azzurro", "rosa", "salvia", "nero", "legno"], sospeso: 1, tondo: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .7, d / 2],
    parti: (w, d, h) => { const c = w / 2; return [C("c", c, c, w * .2, 0, .015), Sf("c", c, h * .22, c, w * .26, { sc: [1, 1.15, 1] }), C("acc", c, c, .01, h * .45, h * .55), C("par", c, c, w / 2, h * .5, h, w * .3), Sf("acc", c, h + .012, c, .012)]; } },
  piantana_indiretta: { cat: "luci", n: t("Piantana a luce indiretta", "Uplighter floor lamp"), w: 35, d: 35, h: 180, mat: "nero", mats: ["nero", "bianco", "metallo"], tondo: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h, d / 2],
    parti: (w, d, h) => { const c = w / 2; return [C("c", c, c, w * .4, 0, .025, w * .38), C("c", c, c, .012, .025, h - .1), C("c", c, c, .05, h - .1, h - .02, w / 2), C("par", c, c, w / 2 - .015, h - .025, h - .02),
      C("alo", c, c, w / 2 - .02, h, h + .55, w * 1.7)]; } },
  ventilatore_luce: { cat: "luci", n: t("Ventilatore da soffitto con luce", "Ceiling fan with light"), w: 120, d: 120, h: 45, q: 225, mat: "legno", mats: ["legno", "bianco", "nero", "metallo"], sospeso: 1, alSoffitto: 1, tondo: 1, intero: 1, lega: "luce", ventola: 1,
    lim: { w: [60, 180] }, luce: (w, d, h) => [w / 2, h * .1, d / 2], perno: { pale: (w, d, h) => [w / 2, h * .4, d / 2] },
    opz: () => [["pale", t("Pale", "Blades"), OPZ_N(3, 5), "4"]],
    parti: (w, d, h, x) => { const n = nOpz(x, "pale", 3, 5, 4), c = w / 2, yp = h * .4, L = [C("acc", c, c, .07, h - .03, h, .08), C("acc", c, c, .012, h * .55, h - .03), C("acc", c, c, .1, h * .32, h * .55, .11),
      C("acc", c, c, .09, h * .16, h * .32, .1), Sf("par", c, h * .16, c, .09, { sc: [1, .55, 1] })];
      for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; L.push(raggio("acc", c, c, .08, .18, a, yp - .006, yp + .006, .02, { g: "pale" }), raggio("c", c, c, .16, w / 2, a, yp - .005, yp + .005, .06, { g: "pale", vedi: 1 })); }
      return L; } },
  lampadina_nuda: { cat: "luci", n: t("Lampadina nuda con portalampada", "Bare bulb with lampholder"), w: 12, d: 12, h: 45, q: 225, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, alSoffitto: 1, tondo: 1, intero: 1, lega: "luce",
    lim: { h: [15, 200] }, luce: (w, d, h) => [w / 2, .045, d / 2],
    parti: (w, d, h) => { const c = w / 2; return [C("c", c, c, .035, h - .015, h), C("ner", c, c, .0025, .12, h - .015), C("c", c, c, .017, .085, .12, .014), Sf("par", c, .045, c, .03, { sc: [1, 1.35, 1] })]; } },
  /* ▭ il controsoffitto in cartongesso (veletta) con dentro i neon: a vista sotto, LED in gola (alone sul soffitto) o faretti a incasso */
  controsoffitto: { cat: "luci", n: t("Controsoffitto con luci", "Drop ceiling with lights"), w: 220, d: 90, h: 20, q: 250, mat: "bianco", mats: ["bianco", "intonaco"], sospeso: 1, alSoffitto: 1, velo: 1, lega: "luce",
    lim: { w: [40, 1200], d: [20, 800], h: [5, 60] }, luce: (w, d, h) => [w / 2, -.15, d / 2],
    opz: () => { const M = [["neon", t("Neon a vista sotto", "Exposed tubes below")], ["gola", t("LED in gola", "Cove LED")], ["faretti", t("Faretti a incasso", "Recessed spots")]];
      return [["modo", t("Luci", "Lights"), M], ["modo2", t("Luci della seconda luce", "Second light's lights"), [["", t("Metà e metà", "Half and half")], ...M], "", { se: m => !!m?.ent2 }]]; },
    /* 0.8.29.1: con la seconda luce collegata (m.ent2) «modo2» sceglie cosa accende: un altro tipo (faretti + LED in gola, neon + faretti…) con le parti «…2»,
       oppure «metà e metà» (vuoto o uguale al primo): le luci dello stesso tipo si dividono tra le due (mobili3d.js) */
    parti: (w, d, h, x) => { const L = [], m = x?.modo || "neon", m2 = x?.ent2 && x?.modo2 && x.modo2 !== m ? x.modo2 : null, ha = k => m === k || m2 === k, sf = k => m2 === k ? "2" : "";
      const dueSotto = ha("neon") && ha("faretti");   // neon e faretti insieme: i neon al centro, i faretti in due file vicino ai bordi lunghi
      if (ha("gola")) { const r = Math.min(.1, w * .08, d * .08), a = .32, n = "neo" + sf("gola"), al = "alo" + sf("gola");
        L.push(B("c", 0, w, 0, h - .06, 0, d), B("c", r, w - r, h - .06, h, r, d - r),
          B(n, .01, w - .01, h - .06, h - .05, .01, .03), B(n, .01, w - .01, h - .06, h - .05, d - .03, d - .01), B(n, .01, .03, h - .06, h - .05, .03, d - .03), B(n, w - .03, w - .01, h - .06, h - .05, .03, d - .03),
          B(al, -a, w + a, h - .004, h - .001, -a, r), B(al, -a, w + a, h - .004, h - .001, d - r, d + a), B(al, -a, r, h - .004, h - .001, r, d - r), B(al, w - r, w + a, h - .004, h - .001, r, d - r)); }
      else L.push(B("c", 0, w, 0, h, 0, d));
      if (ha("faretti")) { const nx = Math.max(1, Math.round(w / .8)), Z = dueSotto ? (d >= .45 ? [d * .14, d * .86] : [d / 2]) : Array.from({ length: Math.max(1, Math.round(d / .9)) }, (_, j, A) => d * (j + .5) / Math.max(1, Math.round(d / .9))), p = "par" + sf("faretti");
        for (let i = 0; i < nx; i++) for (const pz of Z) { const px = w * (i + .5) / nx; if (dueSotto && Z.length === 1 && i % 2 === 0) continue; L.push(C("acc", px, pz, .045, -.004, 0), C(p, px, pz, .032, -.007, -.004)); } }
      if (ha("neon")) { const z0 = dueSotto && d >= .45 ? d * .28 : 0, z1 = dueSotto && d >= .45 ? d * .72 : d, n = Math.max(1, Math.min(8, Math.round((z1 - z0) / .3))), q = "neo" + sf("neon");
        for (let j = 0; j < n; j++) { const z = z0 + (z1 - z0) * (j + .5) / n; L.push(B(q, .1, w - .1, -.034, -.01, z - .013, z + .013));
          for (const px of [.12, w - .12]) L.push(B("acc", px - .015, px + .015, -.02, 0, z - .018, z + .018)); } }
      return L; } },

  /* ---------- 🏮 luci da fuori (si vedono accese anche nella «🏠 Completa») ---------- */
  lampione: { cat: "fuori", n: t("Lampione da giardino", "Garden lamp post"), w: 40, d: 40, h: 300, mat: "nero", mats: ["nero", "metallo", "bianco"], tondo: 1, intero: 1, lega: "luce",
    lim: { h: [150, 450] }, luce: (w, d, h) => [w / 2, h - .25, d / 2],
    opz: () => [["stile", t("Lanterna", "Lantern"), [["classica", t("Classica", "Classic")], ["moderna", t("Moderna", "Modern")]]]],
    parti: (w, d, h, x) => { const c = w / 2;
      if (x?.stile === "moderna") return [C("c", c, c, w * .3, 0, .04), B("c", c - .045, c + .045, .04, h - .03, c - .045, c + .045), B("c", c - .11, c + .11, h - .06, h, c - .11, c + .11), B("par", c - .09, c + .09, h - .068, h - .06, c - .09, c + .09),
        B("par", c - .046, c + .046, h - .5, h - .1, c + .045, c + .048)];
      const L = [C("c", c, c, w * .26, 0, .25, w * .18), C("c", c, c, .035, .25, h - .5, .03), Sf("c", c, h - .5, c, .05), C("c", c, c, .09, h - .47, h - .43, .12), C("vet", c, c, .12, h - .43, h - .13, .15),
        Sf("par", c, h - .27, c, .065, { sc: [1, 1.4, 1] }), C("c", c, c, .17, h - .13, h - .07, .02), C("c", c, c, .03, h - .07, h - .03, .01), Sf("c", c, h - .025, c, .025)];
      for (let i = 0; i < 4; i++) { const [px, pz] = punta(c, c, .135, i * Math.PI / 2 + .785); L.push(C("c", px, pz, .008, h - .43, h - .13)); }
      return L; } },
  paletto: { cat: "fuori", n: t("Paletto luminoso", "Bollard light"), w: 16, d: 16, h: 60, mat: "nero", mats: ["nero", "metallo", "bianco"], tondo: 1, intero: 1, lega: "luce",
    lim: { h: [30, 120] }, luce: (w, d, h) => [w / 2, h - .08, d / 2],
    opz: () => [["stile", t("Forma", "Shape"), [["tondo", t("Tondo", "Round")], ["quadro", t("Quadrato", "Square")]]]],
    parti: (w, d, h, x) => { const c = w / 2, r = w / 2;
      return x?.stile === "quadro" ? [B("c", 0, w, 0, h - .13, 0, w), B("par", .008, w - .008, h - .13, h - .03, .008, w - .008), B("c", -.005, w + .005, h - .03, h, -.005, w + .005)]
        : [C("c", c, c, r, 0, h - .13), C("par", c, c, r * .92, h - .13, h - .03), C("c", c, c, r + .006, h - .03, h)]; } },
  segnapasso_terra: { cat: "fuori", n: t("Segnapasso a terra", "In-ground step light"), w: 12, d: 12, h: 2, mat: "metallo", mats: ["metallo", "nero"], tondo: 1, intero: 1, piatto: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h, d / 2], parti: (w, d, h) => [C("c", w / 2, w / 2, w / 2, 0, h), C("par", w / 2, w / 2, w * .34, h, h + .003)] },
  faretto_terra: { cat: "fuori", n: t("Faretto da incasso a terra", "In-ground uplight"), w: 18, d: 18, h: 3, mat: "metallo", mats: ["metallo", "nero"], tondo: 1, intero: 1, piatto: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h + .3, d / 2],
    opz: () => [["fascio", t("Fascio", "Beam"), [["alto", t("Alto (alberi)", "Tall (trees)")], ["basso", t("Basso (muri, cespugli)", "Low (walls, shrubs)")]]]],
    parti: (w, d, h, x) => { const c = w / 2, H = x?.fascio === "basso" ? 1.1 : 2.6; return [C("c", c, c, w / 2, 0, h), C("ner", c, c, w * .36, h, h + .002), C("par", c, c, w * .28, h + .002, h + .005), C("alo", c, c, w * .28, h + .005, h + H, H * .22)]; } },
  applique_esterno: { cat: "fuori", n: t("Applique da esterno", "Outdoor wall light"), w: 22, d: 22, h: 32, q: 180, mat: "nero", mats: ["nero", "metallo", "bianco"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .45, d * .6],
    opz: () => [["stile", t("Modello", "Model"), [["lanterna", t("Lanterna", "Lantern")], ["cubo", t("Cubo su e giù", "Up-down cube")]]]],
    parti: (w, d, h, x) => { const c = w / 2;
      if (x?.stile === "cubo") { const s = Math.min(w, h) * .5, y0 = h / 2 - s / 2; return [B("c", c - s / 2, c + s / 2, y0, y0 + s, 0, s), B("par", c - s * .4, c + s * .4, y0 - .003, y0, .01, s - .01), B("par", c - s * .4, c + s * .4, y0 + s, y0 + s + .003, .01, s - .01),
        C("alo", c, s * .55, .04, y0 + s, y0 + s + .45, .2, { sc: [1, .5] }), C("alo", c, s * .55, .2, y0 - .45, y0, .04, { sc: [1, .5] })]; }
      const zc = d * .62, L = [B("c", c - .04, c + .04, h * .35, h * .75, 0, .015), B("c", c - .01, c + .01, h * .62, h * .66, .015, zc), C("c", c, zc, .02, h * .55, h * .66),
        C("c", c, zc, .075, h * .52, h * .55, .085), C("vet", c, zc, .07, h * .2, h * .52, .055), Sf("par", c, h * .35, zc, .04, { sc: [1, 1.3, 1] }), C("c", c, zc, .055, h * .15, h * .2, .07)];
      for (let i = 0; i < 4; i++) { const [px, pz] = punta(c, zc, .062, i * Math.PI / 2 + .785); L.push(C("c", px, pz, .005, h * .2, h * .52)); }
      return L; } },
  proiettore_led: { cat: "fuori", n: t("Proiettore LED con sensore", "LED floodlight with sensor"), w: 26, d: 20, h: 24, q: 250, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .4, d * .8],
    parti: (w, d, h) => { const c = w / 2, o = { rx: .5, ox: [h * .55, d * .3] }; const L = [B("c", c - .03, c + .03, h * .5, h * .7, 0, .02), B("c", c - .008, c + .008, h * .5, h * .6, .02, d * .3),
      B("c", c - w * .45, c + w * .45, h * .2, h * .9, d * .3, d * .6, o), B("par", c - w * .4, c + w * .4, h * .25, h * .85, d * .6, d * .62, o)];
      for (let i = 0; i < 5; i++) L.push(B("c", c - w * .4 + i * w * .2, c - w * .4 + i * w * .2 + .006, h * .25, h * .85, d * .22, d * .3, o));
      L.push(C("c", c, d * .14, .02, h * .3, h * .5), Sf("ner", c, h * .3, d * .14, .028)); return L; } },
  lampada_solare: { cat: "fuori", n: t("Lampada solare a picchetto", "Solar stake light"), w: 12, d: 12, h: 45, mat: "nero", mats: ["nero", "metallo", "bianco"], tondo: 1, intero: 1, lega: "luce",
    lim: { h: [20, 100] }, luce: (w, d, h) => [w / 2, h - .07, d / 2],
    parti: (w, d, h) => { const c = w / 2; return [C("c", c, c, .008, 0, h - .12), C("c", c, c, .02, h - .12, h - .11), Sf("par", c, h - .07, c, .042), C("c", c, c, .05, h - .03, h, .048), B("led", c - .032, c + .032, h, h + .003, c - .032, c + .032)]; } },
  catenaria: { cat: "fuori", n: t("Catenaria di lucine", "String lights"), w: 600, d: 10, h: 40, q: 240, mat: "nero", mats: ["nero", "legno", "metallo"], sospeso: 1, intero: 1, lega: "luce",
    lim: { w: [100, 3000], h: [8, 200], d: [5, 40] }, luce: (w, d, h) => [w / 2, .1, d / 2],
    opz: () => [["pali", t("Pali alle estremità", "Posts at the ends"), [["no", t("No (tra due muri o alberi)", "No (between two walls or trees)")], ["si", t("Sì", "Yes")]]]],
    parti: (w, d, h, x) => { const c = d / 2, sag = Math.max(.02, h - .06), n = Math.max(4, Math.min(80, Math.round(w / .5))), y = u => h - .02 - sag * 4 * u * (1 - u), L = [];
      const M = Math.max(8, Math.min(60, n)); let pa = [0, y(0)];
      for (let i = 1; i <= M; i++) { const p = [w * i / M, y(i / M)], m = [(pa[0] + p[0]) / 2, (pa[1] + p[1]) / 2], l = Math.hypot(p[0] - pa[0], p[1] - pa[1]) + .004;
        L.push(B("ner", m[0] - l / 2, m[0] + l / 2, m[1] - .003, m[1] + .003, c - .003, c + .003, { rz: Math.atan2(p[1] - pa[1], p[0] - pa[0]), o: m })); pa = p; }
      for (let i = 0; i < n; i++) { const u = (i + .5) / n, xx = w * u, yy = y(u); L.push(C("ner", xx, c, .007, yy - .04, yy), Sf("par", xx, yy - .065, c, .024, { sc: [1, 1.3, 1] })); }
      if (x?.pali === "si") { const q = x?.q ?? 2.4; for (const px of [0, w]) L.push(B("c", px - .035, px + .035, -q, h + .05, c - .035, c + .035)); }
      return L; } },
  lucine_siepe: { cat: "fuori", n: t("Lucine per siepe", "Hedge net lights"), w: 200, d: 60, h: 30, q: 120, mat: "nero", sospeso: 1, intero: 1, sopra: 1, lega: "luce",
    lim: { w: [30, 2000], d: [20, 200], h: [5, 150] }, luce: (w, d, h) => [w / 2, h, d / 2],
    parti: (w, d, h) => { const L = [], p = Math.max(.15, Math.sqrt(w * d / 160)), nx = Math.max(2, Math.round(w / p)), nz = Math.max(2, Math.round(d / p));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) L.push(Fi("par", w * i / nx, h + .005, d * j / nz, .012));
      for (let i = 0; i <= nx; i++) for (const z of [-.01, d + .01]) for (let k = 1; k <= 2; k++) if (h * k / 2.5 > .03) L.push(Fi("par", w * i / nx, h - h * k / 2.5, z, .011));
      return L; } },
  lucine_albero: { cat: "fuori", n: t("Lucine per albero o cespuglio", "Tree and shrub lights"), w: 300, d: 300, h: 100, q: 175, mat: "nero", sospeso: 1, tondo: 1, intero: 1, sopra: 1, lega: "luce",
    lim: { w: [30, 800], h: [20, 800] }, luce: (w, d, h) => [w / 2, h / 2, d / 2],
    parti: (w, d, h) => { const c = w / 2, n = Math.max(30, Math.min(320, Math.round(w * h * 26))), L = [];
      for (let i = 0; i < n; i++) { const u = (i + .5) / n, th = Math.acos(1 - 1.6 * u), ph = i * 2.39996;   /* la parte di sopra e i fianchi: sotto la chioma non si vedono */ L.push(Fi("par", c + Math.sin(th) * Math.cos(ph) * c * 1.02, h / 2 + Math.cos(th) * h / 2 * 1.02, c + Math.sin(th) * Math.sin(ph) * c * 1.02, .013)); }
      return L; } },

  /* ---------- 🧸 camerette ---------- */
  letto_casetta: { cat: "bimbi", n: t("Letto a casetta (Montessori)", "House bed (Montessori)"), w: 98, d: 198, h: 185, mat: "legno", mats: ["legno", ...PASTELLI], muro: 1, intero: 1,
    parti: (w, d, h) => { const s = .045, hw = Math.min(h - .25, h * .6), a = Math.atan2(h - s - hw, w / 2), lr = Math.hypot(w / 2, h - s - hw) + s * .6, L = [];
      L.push(B("c", 0, w, .05, .18, 0, d), B("len", .04, w - .04, .18, .34, .04, d - .04), B("cop", .035, w - .035, .335, .35, d * .4, d - .035), B("len2", .12, w - .12, .34, .44, .07, .4));
      for (const z of [0, d - s]) L.push(B("c", 0, s, 0, hw, z, z + s), B("c", w - s, w, 0, hw, z, z + s), B("c", 0, lr, hw - s, hw, z, z + s, { rz: a, o: [0, hw - s] }), B("c", w - lr, w, hw - s, hw, z, z + s, { rz: -a, o: [w, hw - s] }));
      L.push(B("c", 0, s, hw - s, hw, 0, d), B("c", w - s, w, hw - s, hw, 0, d), B("c", w / 2 - s / 2, w / 2 + s / 2, h - s, h, 0, d), B("c", 0, s * .8, .34, .5, d * .08, d * .42), B("c", w - s * .8, w, .34, .5, d * .08, d * .42));
      /* la ghirlanda di pompon appesa al colmo */
      for (let i = 0; i < 7; i++) { const u = (i + .7) / 8, z = d * (.12 + .76 * u), y = h - s - .06 - .07 * Math.sin(u * Math.PI * 3) ** 2; L.push(C("len2", w / 2, z, .0025, y, h - s), Sf(["pa1", "pa2", "pa4", "pa3"][i % 4], w / 2, y, z, .028)); }
      return L; } },
  letto_soppalco: { asimm: 1, cat: "bimbi", n: t("Letto a soppalco con scrivania", "Loft bed with desk"), w: 97, d: 205, h: 185, mat: "bianco", mats: ["bianco", "legno", ...PASTELLI.slice(1)], muro: 1,
    parti: (w, d, h) => { const s = .06, yb = h - .5, L = [];
      for (const [x, z] of [[0, 0], [w - s, 0], [0, d - s], [w - s, d - s]]) L.push(B("c", x, x + s, 0, h, z, z + s));
      L.push(B("c", .03, w - .03, yb, yb + .06, .03, d - .03), B("len", .05, w - .05, yb + .06, yb + .2, .05, d - .05), B("cop", .05, w - .05, yb + .195, yb + .215, d * .4, d - .05), B("len2", .12, w - .12, yb + .2, yb + .3, .08, .4));
      L.push(B("c", 0, s * .6, yb + .2, h - .02, s, d - s), B("c", w - s * .6, w, yb + .2, h - .02, s, d * .6), B("c", s, w - s, yb + .2, h - .02, 0, s * .6), B("c", s, w - s, yb + .2, h - .02, d - s * .6, d));
      for (let y = .3; y < yb; y += .28) L.push(B("c", w - .02, w + .03, y, y + .03, d * .64, d - .1));
      L.push(B("c", w, w + .04, 0, yb + .2, d * .62, d * .66), B("c", w, w + .04, 0, yb + .2, d - .12, d - .08));
      L.push(B("a", .02, w - .08, .72, .75, .08, d * .55), B("a", .02, w - .08, 0, .72, .08, .1), B("a", .02, w - .08, 0, .72, d * .55 - .02, d * .55),
        B("c", .02, w - .08, 0, .72, d * .58, d * .8), ...cassetti(.02, w - .08, .02, .7, d * .8, 3), B("lib2", .1, .32, .75, .77, .2, .5), B("sch", .3, .55, .75, .76, .25, .45));
      return L; } },
  letto_sponde: { asimm: 1, cat: "bimbi", n: t("Letto singolo con le sponde", "Single bed with rails"), w: 95, d: 200, h: 75, mat: "bianco", mats: [...PASTELLI, "legno"], muro: 1,
    parti: (w, d, h) => [...letto(w, d, h), B("c", -.005, .03, .5, .68, .1, d * .5), B("c", -.005, .03, .32, .5, .1, .14), B("c", -.005, .03, .32, .5, d * .5 - .04, d * .5), B("c", 0, w, .3, .55, d - .04, d)] },
  fasciatoio: { cat: "bimbi", n: t("Fasciatoio con cassetti", "Changing table with drawers"), w: 80, d: 50, h: 92, mat: "bianco", mats: [...PASTELLI, "legno"], muro: 1,
    parti: (w, d, h) => [B("ner", .02, w - .02, 0, .06, .02, d - .05), B("c", 0, w, .06, h - .05, 0, d), ...cassetti(.01, w - .01, .07, h - .06, d, 3), B("c", 0, w, h - .05, h - .03, 0, d),
      B("pa1", .03, w - .03, h - .03, h, .03, d - .03), B("pa1", .03, w - .03, h, h + .05, .03, .07), B("pa1", .03, .07, h, h + .05, .07, d - .03), B("pa1", w - .07, w - .03, h, h + .05, .07, d - .03),
      Sf("pel", w * .78, h + .05, d * .5, .045), B("len2", w * .12, w * .3, h, h + .06, d * .2, d * .7)] },
  seggiolone: { cat: "bimbi", n: t("Seggiolone", "High chair"), w: 50, d: 60, h: 100, mat: "bianco", mats: [...PASTELLI, "legno"],
    parti: (w, d, h) => { const ys = h * .55, L = [];
      for (const [x, z, sx, sz] of [[.03, .05, 1, 1], [w - .06, .05, -1, 1], [.03, d - .08, 1, -1], [w - .06, d - .08, -1, -1]]) L.push(B("c", x, x + .03, 0, ys, z, z + .03, { rx: sz * .12, ox: [ys, z + .015], rz: 0 }));
      L.push(B("c", .08, w - .08, ys * .35, ys * .35 + .025, d * .25, d * .75), B("a", .07, w - .07, ys, ys + .05, d * .2, d * .7), B("c", .07, w - .07, ys + .05, h, d * .16, d * .2, { rx: -.15, ox: [ys + .05, d * .18] }),
        B("c", .06, .09, ys + .05, ys + .2, d * .2, d * .72), B("c", w - .09, w - .06, ys + .05, ys + .2, d * .2, d * .72), B("pa1", .04, w - .04, ys + .2, ys + .23, d * .62, d), Sf("pa4", w * .4, ys + .25, d * .82, .025));
      return L; } },
  box_recinto: { cat: "bimbi", n: t("Box (recinto)", "Playpen"), w: 100, d: 100, h: 70, mat: "bianco", mats: ["bianco", "legno", ...PASTELLI.slice(1)],
    parti: (w, d, h) => { const s = .04, L = [B("pa3", .02, w - .02, 0, .05, .02, d - .02)];
      for (const [x, z] of [[0, 0], [w - s, 0], [0, d - s], [w - s, d - s]]) L.push(B("c", x, x + s, 0, h, z, z + s));
      for (const z of [0, d - s]) L.push(B("c", s, w - s, h - s, h, z, z + s), B("c", s, w - s, .06, .09, z, z + s));
      for (const x of [0, w - s]) L.push(B("c", x, x + s, h - s, h, s, d - s), B("c", x, x + s, .06, .09, s, d - s));
      for (let v = .1; v < w - .06; v += .075) for (const z of [.01, d - .03]) L.push(B("c", v, v + .02, .09, h - s, z, z + .02));
      for (let v = .1; v < d - .06; v += .075) for (const x of [.01, w - .03]) L.push(B("c", x, x + .02, .09, h - s, v, v + .02));
      L.push(Sf("lib1", w * .3, .13, d * .4, .08), Sf("pel", w * .65, .1, d * .6, .05), B("lib4", w * .55, w * .65, .05, .15, d * .25, d * .35));
      return L; } },
  scivolo: { asimm: 1, cat: "bimbi", n: t("Scivolo da interno", "Indoor slide"), w: 48, d: 160, h: 88, mat: "bianco", mats: ["bianco", ...PASTELLI.slice(1)],
    parti: (w, d, h) => { const hp = h * .72, z0 = d * .28, l = Math.hypot(d - z0, hp - .03), a = Math.atan2(hp - .03, d - z0), o = { rx: a, ox: [hp, z0] }, L = [];
      L.push(B("c", 0, .04, 0, h, 0, .04), B("c", w - .04, w, 0, h, 0, .04), B("c", 0, .04, 0, h, z0 - .04, z0), B("c", w - .04, w, 0, h, z0 - .04, z0), B("pa4", .04, w - .04, hp - .03, hp, 0, z0));
      for (let y = .18; y < hp - .05; y += .18) L.push(B("pa3", .04, w - .04, y, y + .03, -.005, .03));
      L.push(B("pa2", .04, w - .04, hp - .025, hp, z0, z0 + l, o), B("pa2", 0, .04, hp - .025, hp + .08, z0, z0 + l, o), B("pa2", w - .04, w, hp - .025, hp + .08, z0, z0 + l, o), B("c", 0, w, h - .03, h, 0, .03));
      return L; } },
  lavagna: { cat: "bimbi", n: t("Lavagna in piedi", "Standing easel board"), w: 60, d: 55, h: 115, mat: "legno", mats: ["legno", "bianco", ...PASTELLI.slice(1)],
    parti: (w, d, h) => { const a = Math.atan2(d / 2 - .02, h), l = Math.hypot(h, d / 2 - .02), c = d / 2, of = { rx: -a, ox: [h, c] }, ob = { rx: a, ox: [h, c] };
      const L = [B("c", 0, .035, h - l, h, c, c + .03, of), B("c", w - .035, w, h - l, h, c, c + .03, of), B("c", 0, .035, h - l, h, c - .03, c, ob), B("c", w - .035, w, h - l, h, c - .03, c, ob),
        B("lvg", .035, w - .035, h - l * .9, h - .04, c + .005, c + .02, of), B("cer", .035, w - .035, h - l * .9, h - .04, c - .02, c - .005, ob),
        B("c", 0, w, h - l * .92, h - l * .9, c + .02, c + .07, of), B("len2", w * .25, w * .35, h - l * .5, h - l * .5 + .01, c + .02, c + .023, of), B("lib3", w * .55, w * .7, h - l * .4, h - l * .3, c + .02, c + .023, of)];
      return L; } },
  libreria_frontale: { cat: "bimbi", n: t("Libreria frontale bassa", "Low front-facing bookcase"), w: 80, d: 30, h: 70, mat: "bianco", mats: [...PASTELLI, "legno"], muro: 1,
    parti: (w, d, h) => { const L = [B("c", 0, .02, 0, h, 0, d), B("c", w - .02, w, 0, h, 0, d), B("c", .02, w - .02, 0, h, 0, .012)], n = 3, tr = (h - .04) / n;
      for (let i = 0; i < n; i++) { const y = .02 + i * tr; L.push(B("c", .02, w - .02, y, y + .02, .012, d), B("c", .02, w - .02, y + .02, y + .07, d - .02, d));
        const nb = Math.max(1, Math.floor((w - .04) / .19)); for (let k = 0; k < nb; k++) { const x0 = .03 + k * (w - .06) / nb; L.push(B("lib" + (1 + (i + k) % 4), x0 + .01, x0 + (w - .06) / nb - .01, y + .02, y + Math.min(tr - .02, .24), d - .06, d - .035)); } }
      return L; } },
  poltroncina_bimbi: { cat: "bimbi", n: t("Poltroncina per bambini", "Kids' armchair"), w: 55, d: 50, h: 52, mat: "azzurro", mats: [...PASTELLI.slice(1), "tessuto_chiaro", "tessuto_scuro"], parti: (w, d, h) => divano(w, d, h, 1) },
  puff_bimbi: { cat: "bimbi", n: t("Puff per bambini", "Kids' pouf"), w: 45, d: 45, h: 32, mat: "rosa", mats: [...PASTELLI.slice(1), "tessuto_chiaro", "tessuto_scuro"], tondo: 1,
    parti: (w, d, h) => [C("c", w / 2, w / 2, w / 2 * .9, 0, .03, w / 2 * .96), C("c", w / 2, w / 2, w / 2 * .96, .03, h - .03, w / 2 * .96), C("c", w / 2, w / 2, w / 2 * .96, h - .03, h, w / 2 * .86), Sf("a", w / 2, h, w / 2, .02, { sc: [1, .5, 1] })] },
  armadio_bimbi: { cat: "bimbi", n: t("Armadio colorato", "Coloured wardrobe"), w: 100, d: 55, h: 180, mat: "azzurro", mats: PASTELLI, muro: 1,
    parti: (w, d, h) => [B("ner", .02, w - .02, 0, .06, 0, d - .04), B("c", 0, w, .06, h, 0, d), ...ante(.01, w - .01, .07, h - .01, d, Math.max(1, Math.round(w / .5)), true), B("a", -.01, w + .01, h - .03, h, -.005, d + .01)] },
  cassettiera_bimbi: { cat: "bimbi", n: t("Cassettiera colorata", "Coloured chest of drawers"), w: 80, d: 45, h: 80, mat: "salvia", mats: PASTELLI, muro: 1,
    parti: (w, d, h) => [B("ner", .02, w - .02, 0, .06, 0, d - .04), B("c", 0, w, .06, h, 0, d), ...cassetti(.01, w - .01, .07, h - .01, d, Math.max(2, Math.round((h - .07) / .2)))] },
  giostrina: { cat: "bimbi", n: t("Giostrina sopra la culla", "Cot mobile"), w: 40, d: 40, h: 75, q: 50, mat: "bianco", mats: ["bianco", "legno", ...PASTELLI.slice(1)], sospeso: 1, intero: 1, sopra: 1, lega: "luce", giostra: 1,
    luce: (w, d, h) => [w / 2, h - .05, d / 2], perno: { gio: (w, d, h) => [w / 2, h - .1, d / 2] },
    parti: (w, d, h) => { const c = w / 2, yr = h - .1, L = [B("c", 0, .04, 0, .08, 0, .03), C("c", .02, .02, .008, .05, h - .03), B("c", .012, c, h - .04, h - .025, .012, .028, { ry: -Math.atan2(c - .02, c - .02), oy: [.02, .02] }),
      Sf("c", c, h - .035, c, .018), Sf("par", c, h - .06, c, .022), C("c", c, c, .004, yr, h - .05)];
      L.push(raggio("c", c, c, -c * .8, c * .8, 0, yr - .004, yr + .004, .004, { g: "gio" }), raggio("c", c, c, -c * .8, c * .8, Math.PI / 2, yr - .004, yr + .004, .004, { g: "gio" }));
      const F = [["pa4", [.7, 1, .3]], ["pa1", [1, 1, 1]], ["len2", [1.3, .9, .9]], ["pa2", [1, 1, .4]]];
      for (let i = 0; i < 4; i++) { const [px, pz] = punta(c, c, c * .78, i * Math.PI / 2), yy = yr - .12 - (i % 2) * .05;
        L.push(C("ner", px, pz, .0015, yy + .03, yr, .0015, { g: "gio" }), Sf(F[i][0], px, yy, pz, .03, { sc: F[i][1], g: "gio" })); }
      return L; } },
  luce_notturna: { cat: "bimbi", n: t("Luce notturna", "Night light"), w: 18, d: 8, h: 20, q: 50, mat: "bianco", mats: ["bianco", "legno", ...PASTELLI.slice(1)], sospeso: 1, intero: 1, lega: "luce",
    luce: (w, d, h) => [w / 2, h * .55, d / 2],
    opz: () => [["forma", t("Forma", "Shape"), [["luna", t("Luna", "Moon")], ["stella", t("Stella", "Star")]]]],
    parti: (w, d, h, x) => { const c = w / 2, z = d / 2, cy = .025 + (h - .025) / 2, R = Math.min(w, h - .025) / 2 * .92, L = [B("c", c - w * .35, c + w * .35, 0, .025, z - d * .45, z + d * .45)];
      if (x?.forma === "stella") { L.push(Sf("par", c, cy, z, R * .38, { sc: [1, 1, .6] }));
        for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + i * 2 * Math.PI / 5; L.push(B("par", c, c + R * .62, cy - R * .2, cy + R * .2, z - d * .25, z + d * .25, { rz: a, o: [c, cy] }), B("par", c, c + R, cy - R * .09, cy + R * .09, z - d * .2, z + d * .2, { rz: a, o: [c, cy] })); }
        L.push(C("c", c, z, .01, .025, cy - R * .3)); return L; }
      for (let i = 0; i <= 10; i++) { const u = i / 10, a = Math.PI * (.32 + 1.36 * u), r = R * (.1 + .34 * Math.sin(Math.PI * u)); L.push(Sf("par", c + .15 * R + Math.cos(a) * R * .72, cy + Math.sin(a) * R * .8, z, r, { sc: [1, 1, .55] })); }
      L.push(C("c", c, z, .01, .025, cy - R * .7)); return L; } },
  baldacchino: { cat: "bimbi", n: t("Baldacchino sopra il letto", "Bed canopy"), w: 130, d: 65, h: 140, q: 120, mat: "tessuto_chiaro", mats: ["tessuto_chiaro", "bianco", ...PASTELLI.slice(1)], sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => { const c = w / 2, r = Math.min(w / 2, d); return [C("a", c, .002, .17, h - .08, h, .15, { th: [-Math.PI / 2, Math.PI] }), C("c", c, .002, r, 0, h - .08, .15, { th: [-Math.PI / 2, 1.15], ap: 1 }),
      C("c", c, .002, r, 0, h - .08, .15, { th: [Math.PI / 2 - 1.15, 1.15], ap: 1 }), Sf("a", c, h + .01, .03, .025)]; } },
  tappeto_pista: { cat: "bimbi", n: t("Tappeto a pista per macchinine", "Car track play rug"), w: 150, d: 100, h: 1, mat: "bianco", piatto: 1,
    parti: (w, d, h) => { const R = Math.min(w, d) * .2, cx = w / 2, cz = d / 2, s = .1, L = [B("pst", 0, w, 0, h, 0, d)];
      L.push(B("asf", 0, w, h, h + .001, cz - s / 2, cz + s / 2), B("asf", cx - s / 2, cx + s / 2, h, h + .001, 0, d), B("asf", w * .12 - s / 2, w * .12 + s / 2, h, h + .001, 0, cz));
      L.push(...anelloO("asf", cx, cz, R, h + .001, h + .002, s / 2, 32), C("pst2", cx, cz, R - s / 2, h + .002, h + .003));
      for (let x0 = .03; x0 < w - .05; x0 += .1) if (Math.abs(x0 + .02 - cx) > R + s / 2) L.push(B("len2", x0, x0 + .045, h + .001, h + .0025, cz - .004, cz + .004));
      for (let z0 = .03; z0 < d - .05; z0 += .1) if (Math.abs(z0 + .02 - cz) > R + s / 2) L.push(B("len2", cx - .004, cx + .004, h + .001, h + .0025, z0, z0 + .045));
      for (const [px, pz, r] of [[w * .3, d * .18, "lib1"], [w * .78, d * .2, "lib2"], [w * .3, d * .8, "lib3"], [w * .8, d * .82, "pa2"]]) L.push(B(r, px - .07, px + .07, h, h + .002, pz - .05, pz + .05));
      for (const [px, pz] of [[w * .92, d * .12], [w * .62, d * .85], [w * .05, d * .75]]) L.push(C("ver", px, pz, .035, h, h + .0025));
      return L; } },
  mensole_nuvola: { cat: "bimbi", n: t("Mensola a nuvola", "Cloud shelf"), w: 60, d: 15, h: 30, q: 140, mat: "bianco", mats: PASTELLI, sospeso: 1, muro: 1,
    parti: (w, d, h) => [B("c", w * .12, w * .88, .025, h * .45, 0, d * .5), Cz("c", w * .22, h * .4, h * .3, 0, d * .5), Cz("c", w * .43, h * .6, h * .38, 0, d * .5), Cz("c", w * .66, h * .55, h * .33, 0, d * .5), Cz("c", w * .84, h * .36, h * .22, 0, d * .5),
      B("a", w * .08, w * .92, 0, .025, 0, d), B("lib2", w * .2, w * .24, .025, .2, d * .55, d * .9), B("lib3", w * .245, w * .28, .025, .18, d * .55, d * .9), Sf("pel", w * .7, .07, d * .7, .045)] },

  /* ---------- ☕ caffè ---------- */
  macchina_caffe: { cat: "cucina", n: t("Macchinetta del caffè", "Coffee machine"), w: 28, d: 38, h: 34, q: 90, mat: "nero", mats: ["nero", "bianco", "rosso", "acciaio"], sospeso: 1, muro: 1, intero: 1, lega: "elettro", caffe: 1, tipo: /caff[eè]|coffee|espresso/i,
    perno: { vap: (w, d, h, x) => { const [cx, , cz] = posCaffe(w, d, h, x?.modello); return [cx, 0, cz]; } },
    opz: () => [["modello", t("Modello", "Model"), [["capsule", t("A capsule", "Capsule")], ["espresso", t("Espresso col braccio", "Espresso with portafilter")], ["super", t("Superautomatica", "Bean-to-cup")]]]],
    parti: (w, d, h, x) => { const mod = x?.modello || "capsule", [cx, ty, cz, ys] = posCaffe(w, d, h, mod), L = [];
      if (mod === "espresso") {
        L.push(B("c", 0, w, 0, h * .86, 0, d * .66), B("acc", .015, w - .015, h * .86, h * .88, .015, d * .64), B("acc", .02, w - .02, h * .88, h * .93, .015, .025), B("acc", .02, .03, h * .88, h * .93, .025, d * .64), B("acc", w - .03, w - .02, h * .88, h * .93, .025, d * .64),
          ...tazzina(w * .3, h * .88, d * .35), B("acc", .02, w - .02, 0, ty, d * .66, d * .97), B("ner", .03, w - .03, ty, ty + .002, d * .68, d * .95),
          B("c", cx - .05, cx + .05, h * .52, h * .64, d * .66, d * .86), C("acc", cx, cz, .036, h * .44, h * .52), C("ner", cx, cz, .03, ys, h * .44), B("ner", cx - .011, cx + .011, ys + .01, ys + .03, cz, d * .99),
          B("acc", w * .86 - .004, w * .86 + .004, h * .25, h * .62, d * .7, d * .72, { rz: .22, o: [w * .86, h * .62] }), Cz("acc", w * .86, h * .66, .012, d * .66, d * .72),
          Cz("cer", w * .76, h * .74, .024, d * .66, d * .67), B("ner", w * .76 - .001, w * .76 + .013, h * .74 - .001, h * .74 + .003, d * .67, d * .673), B("led", w * .1, w * .16, h * .74, h * .77, d * .66, d * .664));
      } else if (mod === "super") {
        L.push(B("c", 0, w, 0, h * .9, 0, d * .6), B("c", 0, w, h * .48, h * .9, d * .6, d * .95), B("c", 0, w * .12, 0, h * .48, d * .6, d * .95), B("c", w * .88, w, 0, h * .48, d * .6, d * .95),
          B("acc", w * .12, w * .88, 0, ty, d * .6, d * .95), B("sch", w * .2, w * .8, h * .66, h * .86, d * .95, d * .952), B("led", w * .26, w * .74, h * .7, h * .82, d * .952, d * .955),
          C("acc", cx - .012, cz, .007, h * .42, h * .48), C("acc", cx + .012, cz, .007, h * .42, h * .48), C("vet", w * .32, d * .3, .065, h * .9, h * .99, .075), C("chi", w * .32, d * .3, .06, h * .9, h * .95, .064), C("ner", w * .32, d * .3, .076, h * .99, h, .074),
          Cz("acc", w * .78, h * .62, .012, d * .95, d * .965));
      } else {
        L.push(B("c", w * .1, w * .9, 0, h * .9, 0, d * .55), B("c", w * .12, w * .88, h * .56, h * .9, d * .55, d * .93), B("a", w * .18, w * .82, h * .9, h * .95, d * .25, d * .9),
          B("acq", w * .14, w * .86, .04, h * .84, .005, d * .18), B("a", w * .2, w * .8, .03, h * .2, d * .55, d * .6), B("acc", w * .4, w * .6, h * .1, h * .13, d * .6, d * .62),
          B("acc", w * .15, w * .85, 0, ty, d * .55, d * .97), B("ner", w * .17, w * .83, ty, ty + .002, d * .57, d * .95), C("acc", cx, cz, .012, ys, h * .56), B("led", w * .62, w * .74, h * .8, h * .83, d * .93, d * .934),
          C("lib1", w * .3, d * .4, .019, h * .95, h * .95 + .012), C("lib2", w * .5, d * .4, .019, h * .95, h * .95 + .012), C("lib3", w * .7, d * .4, .019, h * .95, h * .95 + .012));
      }
      L.push(...tazzina(cx, ty, cz), C("caf", cx, cz, .028, ty + .05, ty + .054), B("caf", cx - .003, cx + .003, ty + .05, ys, cz - .003, cz + .003), ...vapore(cx, ty + .058, cz));
      return L; } },
  moka: { cat: "cucina", n: t("Moka", "Moka pot"), w: 17, d: 11, h: 22, q: 90, mat: "acciaio", mats: ["acciaio", "nero", "rosso", "bianco"], sospeso: 1, intero: 1,
    parti: (w, d, h) => { const c = .055, z = d / 2; return [C("c", c, z, .048, 0, h * .42, .042), C("c", c, z, .036, h * .42, h * .48, .036), C("c", c, z, .038, h * .48, h * .88, .05), C("c", c, z, .052, h * .88, h * .92, .036), Sf("ner", c, h * .94, z, .012),
      B("c", c - .065, c - .04, h * .8, h * .86, z - .006, z + .006, { rz: .4, o: [c - .045, h * .83] }), B("ner", c + .045, c + .065, h * .5, h * .86, z - .008, z + .008), B("ner", c + .04, c + .06, h * .84, h * .87, z - .008, z + .008), B("ner", c + .04, c + .06, h * .5, h * .53, z - .008, z + .008)]; } },
  macinacaffe: { cat: "cucina", n: t("Macinacaffè", "Coffee grinder"), w: 16, d: 20, h: 38, q: 90, mat: "acciaio", mats: ["acciaio", "nero", "bianco", "rosso"], sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => { const c = w / 2, zc = d * .42; return [B("c", 0, w, 0, h * .55, 0, d * .85), B("vet", w * .15, w * .85, .03, h * .3, d * .85, d), B("caf", w * .2, w * .8, .03, h * .12, d * .86, d * .98), B("ner", w * .4, w * .6, h * .4, h * .45, d * .85, d * .87),
      C("vet", c, zc, .042, h * .55, h * .94, .07), C("chi", c, zc, .04, h * .56, h * .78, .056), C("ner", c, zc, .072, h * .94, h, .065), Cz("ner", w * .5, h * .25, .012, d * .85, d * .87)]; } },
}; }

/* ================= 0.8.29.3: ⚡ energia — pannelli solari, inverter, batterie di casa, wallbox (richiesta di Giovanni dell'11 dicembre) =================
   Disegni nostri, niente marchi. lega "fv": la produzione del fotovoltaico (le celle brillano, chip con i W; l'inverter ha il display e la spia
   di stato, m.ent2); lega "batteria": potenza (m.ent, + = scarica come Home Assistant) e carica in % (m.ent2: la barra sul fronte sale e scende,
   gruppo «liv»), freccia ↑ in carica e ↓ in scarica; lega "wallbox": lo stato della colonnina (wallbox.js) con la spia blu, verde, gialla o rossa.
   I pannelli «sul tetto» si appoggiano sulla falda nella «🏠 Completa» (vista3d.js → pannelliSulTetto). Ruoli che si accendono: «led» (celle, spie),
   «sch» (display), «neo» (barra della batteria), «par» e «par2» (le frecce). */
export const PANNELLO = { w: 1.13, l: 1.72, gap: .02, sp: .04 };
/** quanti gradi è inclinato il campo: a terra la scelta, sulla pensilina 5°, sul tetto 0 (lo inclina la falda) */
const inclFv = x => x?.mont === "terra" ? nOpz(x, "incl", 0, 40, 25) : x?.mont === "pensilina" ? 5 : 0;
/** le misure del campo fotovoltaico dalle scelte: w (largo), d (in pianta), h, L (lungo la pendenza), pw e pl (il pannello) */
export function campoFv(x) {
  const vert = x?.verso !== "orizzontale", pw = vert ? PANNELLO.w : PANNELLO.l, pl = vert ? PANNELLO.l : PANNELLO.w;
  const nf = nOpz(x, "file", 1, 10, 2), nc = nOpz(x, "col", 1, 20, 4), a = inclFv(x) * Math.PI / 180, L = nf * pl + (nf - 1) * PANNELLO.gap, w = nc * pw + (nc - 1) * PANNELLO.gap;
  const hp = x?.mont === "pensilina" ? nOpz(x, "alt", 180, 400, 250) / 100 : 0, y0 = x?.mont === "terra" ? .35 : x?.mont === "pensilina" ? hp : .06;
  return { w, d: L * Math.cos(a), h: y0 + L * Math.sin(a) + PANNELLO.sp + .02, L, pw, pl, nf, nc, a, y0 };
}
function pannelliFv(w, d, h, x) {
  const c = campoFv(x), L = [], { a, y0, pw, pl } = c, rot = a > 1e-4 ? { rx: a, ox: [y0, c.d], ry: 1e-6, oy: [0, 0] } : null, sp = PANNELLO.sp;
  /* i pannelli: si posano piatti dietro il bordo basso (z = d) e si girano intorno a lui; la cornice (materiale scelto), le celle («led»), due righe chiare */
  for (let i = 0; i < c.nf; i++) for (let j = 0; j < c.nc; j++) {
    const x0 = j * (pw + PANNELLO.gap), z1 = c.d - i * (pl + PANNELLO.gap), z0 = z1 - pl, o = rot || {};
    L.push(B("c", x0, x0 + pw, y0, y0 + sp, z0, z1, o), B("led", x0 + .025, x0 + pw - .025, y0 + sp, y0 + sp + .004, z0 + .025, z1 - .025, o));
    if (!x?.semplice) for (const k of [1, 2]) { const xx = x0 + pw * k / 3; L.push(B("pan", xx - .003, xx + .003, y0 + sp + .004, y0 + sp + .006, z0 + .03, z1 - .03, o)); }
  }
  /* sotto: le guide e i sostegni */
  const zb = c.d - c.L * Math.cos(a), yb = y0 + c.L * Math.sin(a), ny = Math.max(2, Math.ceil(w / 2.2) + 1);
  if (x?.mont === "terra" || x?.mont === "pensilina") for (let k = 0; k < ny; k++) {
    const xx = Math.min(w - .05, k * (w - .05) / (ny - 1)), alto = x?.mont === "pensilina" ? y0 : null;
    L.push(B("acc", xx, xx + .05, 0, (alto ?? y0) + .01, c.d - .12, c.d - .07));                   // gamba davanti
    L.push(B("acc", xx, xx + .05, 0, (alto ?? yb) - .02, Math.max(0, zb) + .05, Math.max(0, zb) + .1));   // gamba dietro
    L.push(B("acc", xx, xx + .05, y0 - .04, y0, 0, c.d, rot || {}));                                     // trave sotto i pannelli
  }
  else for (const zz of [c.d - c.L * .22, c.d - c.L * .78]) L.push(B("acc", 0, w, .01, y0, zz - .02, zz + .02));   // sul tetto: due guide
  if (x?.mont === "pensilina") L.push(B("c", -.04, w + .04, y0 - .12, y0 - .04, -.04, c.d + .04));            // la trave della pensilina
  return L;
}
/** la freccia sul fronte (verso l'alto o il basso), alta s, nel ruolo r: l'asta e le due alette della punta */
function freccia(r, cx, cy, s, z, su) {
  const k = su ? 1 : -1, tip = cy + k * s * .5, th = .006, ali = s * .32;
  return [B(r, cx - th, cx + th, Math.min(cy - k * s * .5, tip), Math.max(cy - k * s * .5, tip), z, z + .004),
    ...[-.785, -2.356].map(a => B(r, cx, cx + ali, tip - th, tip + th, z, z + .005, { rz: su ? a : -a, o: [cx, tip] }))];
}
function nuovi02993() { return {
  pannelli_fv: { cat: "energia", n: t("Pannelli solari", "Solar panels"), w: 452, d: 344, h: 10, mat: "nero", mats: ["nero", "metallo"], intero: 1, lega: "fv", fv: 1, lim: { w: [100, 4000], d: [100, 2000], h: [5, 600] },
    opz: () => [["mont", t("Dove", "Where"), [["tetto", t("Sul tetto", "On the roof")], ["terra", t("A terra (telaio)", "Ground frame")], ["pensilina", t("Pensilina o pergola", "Carport or pergola")]], "tetto"],
      ["file", t("File", "Rows"), OPZ_N(1, 10), "2"], ["col", t("Colonne", "Columns"), OPZ_N(1, 20), "4"],
      ["verso", t("Pannelli", "Panels"), [["verticale", t("In verticale", "Portrait")], ["orizzontale", t("In orizzontale", "Landscape")]], "verticale"],
      ["incl", t("Inclinazione", "Tilt"), [0, 5, 10, 15, 20, 25, 30, 35, 40].map(v => [String(v), v + "°"]), "25", { se: m => m.mont === "terra" }],
      ["alt", t("Altezza della pensilina", "Carport height"), [200, 220, 250, 280, 300, 350].map(v => [String(v), v + " cm"]), "250", { se: m => m.mont === "pensilina" }]],
    dimOpz: x => { const c = campoFv(x); return { w: c.w, d: c.d, h: c.h }; },
    parti: (w, d, h, x) => pannelliFv(w, d, h, x) },
  inverter: { cat: "energia", n: t("Inverter", "Inverter"), w: 45, d: 18, h: 58, q: 120, mat: "bianco", mats: ["bianco", "metallo", "nero"], muro: 1, sospeso: 1, intero: 1, lega: "fv", inv: 1,
    parti: (w, d, h) => [B("c", 0, w, 0, h, 0, d - .01), B("a", .01, w - .01, .01, h - .01, d - .01, d), B("ner", w * .2, w * .8, h * .55, h * .78, d, d + .003), B("sch", w * .23, w * .77, h * .58, h * .75, d + .003, d + .005),
      Cz("led", w * .5, h * .42, .012, d, d + .008), ...[.2, .4, .6, .8].map(k => B("ner", w * k - .012, w * k + .012, -.03, 0, d * .3, d * .7)),
      ...[0, 1, 2, 3].map(i => B("ner", .015, .025, h * (.2 + i * .1), h * (.2 + i * .1) + .03, .02, d - .03))] },
  batteria_casa: { cat: "energia", n: t("Batteria di casa", "Home battery"), w: 60, d: 22, h: 100, mat: "bianco", mats: ["bianco", "metallo", "nero"], muro: 1, intero: 1, lega: "batteria",
    opz: () => [["n", t("Moduli", "Modules"), OPZ_N(1, 8), "4"], ["posa", t("Posa", "Mounting"), [["terra", t("A terra", "On the floor")], ["parete", t("A parete", "On the wall")]], "terra"]],
    dimOpz: x => ({ h: (x.posa === "parete" ? .3 : .08) + nOpz(x, "n", 1, 8, 4) * .22 + .06 }),
    perno: { liv: (w, d, h, x) => [w * .86, (x?.posa === "parete" ? .3 : .08) + .04, d] },
    parti: (w, d, h, x) => { const y0 = x?.posa === "parete" ? .3 : .08, n = nOpz(x, "n", 1, 8, 4), L = [], yt = y0 + n * .22, sl = .05;
      if (x?.posa === "parete") L.push(B("acc", w * .2, w * .8, y0 - .04, yt, 0, .02)); else L.push(B("ner", .03, w - .03, 0, y0, .02, d - .02));
      for (let i = 0; i < n; i++) { const a = y0 + i * .22; L.push(B("c", 0, w, a + .004, a + .218, 0, d), B("a", .01, w - .01, a + .02, a + .2, d, d + .004), B("ner", .02, w * .7, a + .005, a + .012, d, d + .006)); }
      L.push(B("c", -.005, w + .005, yt, yt + .06, -.005, d + .005));
      /* la barra della carica: lo sfondo scuro e la luce che sale (gruppo «liv», scala in altezza) */
      L.push(B("ner", w * .86 - sl / 2, w * .86 + sl / 2, y0 + .03, yt - .03, d + .004, d + .007), B("neo", w * .86 - sl / 2 + .006, w * .86 + sl / 2 - .006, y0 + .04, yt - .04, d + .007, d + .01, { g: "liv", vedi: 1 }));
      const cy = Math.min(yt - .12, y0 + .11 + (n - 1) * .22 * .5); L.push(...freccia("par", w * .4, cy + .06, .1, d + .006, true), ...freccia("par2", w * .4, cy - .06, .1, d + .006, false));
      return L; } },
  wallbox: { cat: "energia", n: t("Wallbox (ricarica dell'auto)", "Wallbox (EV charger)"), w: 26, d: 16, h: 140, mat: "bianco", mats: ["bianco", "nero", "metallo"], muro: 1, intero: 1, lega: "wallbox",
    opz: () => [["mont", t("Montaggio", "Mounting"), [["parete", t("A parete", "On the wall")], ["colonna", t("Su piedistallo", "On a pedestal")]], "parete"]],
    parti: (w, d, h, x) => { const y0 = h - .4, L = [];
      if (x?.mont === "colonna") L.push(B("a", w * .3, w * .7, 0, y0, .01, d * .7), B("ner", w * .15, w * .85, 0, .03, -.02, d));
      L.push(B("c", 0, w, y0, h, 0, d - .01), B("a", .012, w - .012, y0 + .012, h - .012, d - .01, d), An("led", w / 2, h - .12, d + .002, .045, .008), Cz("ner", w / 2, h - .12, .03, d, d + .004),
        B("ner", w * .35, w * .65, y0 + .04, y0 + .1, d, d + .04));
      /* il cavo arrotolato sul fianco */
      for (let i = 0; i < 3; i++) L.push(An("ner", w + .1, y0 + .1 - i * .015, d * .5, .085 - i * .012, .011));
      L.push(B("ner", w, w + .1, y0 + .16, y0 + .2, d * .4, d * .6));
      return L; } },
}; }

/* ================= 0.8.29.3: 🧱 il rosone nel pavimento (piazzali in cemento stampato) =================
   Una lastra sottile sopra il pavimento con il disegno fatto su un <canvas> (mobili3d.js → texRosone): stella a 8 punte dentro il rombo,
   rosa dei venti o cerchi; tondo o quadrato da 60 a 300 cm. In pianta e nell'anteprima si vedono le linee principali (forme «solo2d»). */
export const ROSONE_COL = { scuro: ["#4b453d", "#7a7064"], terracotta: ["#a4532f", "#c98256"], antracite: ["#383b40", "#60646b"] };
Object.assign(RUOLI, { ros: ["#cdbfa6", .9, 0] });
for (const [k, [a, b]] of Object.entries(ROSONE_COL)) { RUOLI["ros_" + k] = [a, .85, 0]; RUOLI["ros2_" + k] = [b, .85, 0]; }
function rosone02993() { return {
  rosone: { cat: "esterno", n: t("Rosone nel pavimento", "Floor rosette"), w: 150, d: 150, h: 1, intero: 1, piatto: 1, tondo: 1, rosone: 1, lim: { w: [60, 300], h: [.5, 3] },
    opz: () => [["forma", t("Forma", "Shape"), [["quadrato", t("Quadrato", "Square")], ["tondo", t("Tondo", "Round")]], "quadrato"],
      ["disegno", t("Disegno", "Pattern"), [["stella", t("Stella a 8 punte nel rombo", "8-point star in a diamond")], ["venti", t("Rosa dei venti", "Compass rose")], ["cerchi", t("Cerchi", "Rings")]], "stella"],
      ["colore", t("Colore", "Colour"), [["scuro", t("Fuga scura", "Dark joints")], ["terracotta", t("Terracotta", "Terracotta")], ["antracite", t("Grigio antracite", "Anthracite")]], "scuro"]],
    parti: (w, d, h, x) => {
      const c = w / 2, R = w / 2, col = ROSONE_COL[x?.colore] ? x.colore : "scuro", L1 = "ros_" + col, L2 = "ros2_" + col, y = h + .0005, s = Math.max(.012, w * .012);
      const L = [x?.forma === "tondo" ? C("ros", c, c, R, 0, h) : B("ros", 0, w, 0, h, 0, w)];
      /* le linee per la pianta: una «stecca» lunga l che passa per il centro, girata di a */
      const stecca = (r, l, a, sp = s) => B(r, c - l / 2, c + l / 2, h, y, c - sp / 2, c + sp / 2, { ry: a, oy: [c, c], solo2d: 1 });
      if (x?.disegno === "cerchi") for (const k of [.92, .66, .4]) L.push(C(k === .66 ? L2 : L1, c, c, R * k, h, y + .0001 * k, R * k, { solo2d: 1 }));
      else if (x?.disegno === "venti") { for (let i = 0; i < 8; i++) L.push(stecca(i % 2 ? L2 : L1, w * (i % 2 ? .62 : .94), i * Math.PI / 4, s * (i % 2 ? 2 : 3))); L.push(C(L1, c, c, R * .12, h, y + .001, R * .12, { solo2d: 1 })); }
      else { const q = R * Math.SQRT2 * .92; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, o = [c + Math.cos(a) * R * .46, c - Math.sin(a) * R * .46];
          L.push(B(L1, o[0] - q / 2, o[0] + q / 2, h, y, o[1] - s / 2, o[1] + s / 2, { ry: a + Math.PI / 2, oy: o, solo2d: 1 })); }
        for (let i = 0; i < 4; i++) L.push(stecca(i % 2 ? L2 : L1, w * .8, i * Math.PI / 4, s * 2.2)); }
      return L; } },
}; }

/* ================= 0.8.29.3: 〰️ il vialetto in curva =================
   Nel sistema del mobile (x lungo, z largo) il vialetto parte dal lato x = 0 (largo lar, da z = 0 a z = lar) andando verso +x e gira a destra
   (verso +z) o a sinistra intorno al centro, con raggio interno r e angolo th. Il riquadro del mobile è quello dell'arco (ox, oz: lo spostamento). */
export function curvaVialetto(x) {
  const lar = Math.max(.3, +x.d || 1.2), r = Math.max(.5, Math.min(10, +x.raggio || 2)), th = Math.max(15, Math.min(180, +x.angolo || 90)) * Math.PI / 180, s = x.verso === "sinistra" ? -1 : 1;
  const P0 = (R, f) => [R * Math.sin(f), s > 0 ? lar + r - R * Math.cos(f) : R * Math.cos(f) - r];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i <= 36; i++) for (const R of [r, r + lar]) { const [a, b] = P0(R, th * i / 36); x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, b); z1 = Math.max(z1, b); }
  const vc = { r, lar, th, s, ox: -x0, oz: -z0 };
  return { w: Math.max(.1, x1 - x0), d: Math.max(.1, z1 - z0), lar, vc };
}
/** un punto dell'arco (raggio R dal centro, angolo f dall'inizio) nel sistema del mobile */
export const puntoCurva = (vc, R, f) => [R * Math.sin(f) + vc.ox, (vc.s > 0 ? vc.lar + vc.r - R * Math.cos(f) : R * Math.cos(f) - vc.r) + vc.oz];
/** la direzione di marcia all'angolo f */
export const dirCurva = (vc, f) => [Math.cos(f), vc.s * Math.sin(f)];
/** i cordoli lungo i due bordi (pezzi girati) e, solo per la pianta, la lastra a spicchi */
function partiCurva(h, x) {
  const vc = x.vc, L = [], seg = (r, p, q, w, y0, y1, o) => { const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); return B(r, p[0], p[0] + l + .015, y0, y1, p[1] - w / 2, p[1] + w / 2, { ry: Math.atan2(-dz, dx), oy: [p[0], p[1]], ...o }); };
  const N = Math.max(6, Math.ceil(vc.th * (vc.r + vc.lar) / .25)), Rc = vc.r + vc.lar / 2;
  for (let i = 0; i < N; i++) L.push(seg("viap", puntoCurva(vc, Rc, vc.th * i / N), puntoCurva(vc, Rc, vc.th * (i + 1) / N), vc.lar, 0, h, { solo2d: 1 }));
  if (x.bordo !== "no") for (const R of [vc.r + .04, vc.r + vc.lar - .04]) for (let i = 0; i < N; i++) L.push(seg("c", puntoCurva(vc, R, vc.th * i / N), puntoCurva(vc, R, vc.th * (i + 1) / N), .08, 0, h + .03));
  return L;
}
RUOLI.viap = ["#b9b2a5", .9, 0];
/** i due capi del vialetto (dritto o in curva) nel sistema del mobile centrato: { inizio: { p, dir }, fine: { p, dir } } (dir = verso di marcia) */
export function capiVialetto(x) {
  const hw = x.w / 2, hd = x.d / 2;
  if (!x.vc) return { inizio: { p: [-hw, 0], dir: [1, 0] }, fine: { p: [hw, 0], dir: [1, 0] } };
  const vc = x.vc, Rc = vc.r + vc.lar / 2, a = puntoCurva(vc, Rc, 0), b = puntoCurva(vc, Rc, vc.th);
  return { inizio: { p: [a[0] - hw, a[1] - hd], dir: [1, 0] }, fine: { p: [b[0] - hw, b[1] - hd], dir: dirCurva(vc, vc.th) } };
}

/* ================= 0.8.39 (#45, idee di Fabrizio): ❄️ unità esterna del condizionatore, 💧 irrigatori e tubo gocciolante, 💡 piantana a tre luci,
   🏡 casetta da giardino, 📺 LED dietro la TV, 🏮 plafoniera da esterno, 🟩 pozzetto delle elettrovalvole, ▦ griglie di scolo, 🚿 doccia da esterno =================
   Disegni nostri con le solite forme semplici. Ruoli nuovi: «get» (getti e gocce d'acqua: trasparenti, si vedono solo mentre l'acqua scorre), «bag» (la terra
   bagnata sotto il tubo gocciolante), «tub» (il tubo marrone), «pie» (la pedana di pietra). lega "irrig": m.ent = una zona della pagina Irrigazione (o un
   interruttore / una valvola qualsiasi); lega "allaga": m.ent = un sensore di allagamento (bagnato = l'acqua dentro il pozzetto e il bordo che pulsa). */
Object.assign(RUOLI, { get: ["#8fd3ff", .08, 0, .5], bag: ["#2b241c", 1, 0, .4], tub: ["#4a3a2e", .8, 0], pie: ["#b7a58a", .95, 0] });
const OPZ_LED_TV = () => ["led", t("LED dietro la TV", "LEDs behind the TV"), [["no", t("No", "No")], ["si", t("Sì", "Yes")]], "no"];
/** i LED dietro la TV (schermo da x0 a x1, da y0 a y1, retro a z): una cornice di «neo» appena fuori dai bordi e l'alone sul muro dietro (solo da accesi) */
function ledTv(x0, x1, y0, y1, z) {
  const s = .006, zz = Math.max(.002, z - .012);
  return [B("neo", x0 - s, x1 + s, y1, y1 + s, zz, zz + .008), B("neo", x0 - s, x1 + s, y0 - s, y0, zz, zz + .008), B("neo", x0 - s, x0, y0, y1, zz, zz + .008), B("neo", x1, x1 + s, y0, y1, zz, zz + .008),
    B("alo", x0 - .28, x1 + .28, Math.max(-.2, y0 - .2), y1 + .3, .001, .003)];
}
/* ❄️ l'unità esterna: le ventole (una, o due una sopra l'altra) nella parte sinistra del davanti */
const yPiedi = x => x?.posa === "muro" ? 0 : .08;
function ventoleEst(w, d, h, x) {
  const y0 = yPiedi(x), n = x?.ven === "2" ? 2 : 1, fw = w * .68, hh = (h - y0) / n, R = Math.max(.07, Math.min(fw * .42, hh * .4));
  return Array.from({ length: n }, (_, i) => ({ cx: fw / 2 + .015, cy: y0 + hh * (n - i - .5), R, g: i ? "ven2" : "ven" }));
}
function climaEsterno(w, d, h, x) {
  const y0 = yPiedi(x), L = [], s = .012;
  if (y0) L.push(B("ner", .04, .14, 0, y0, .03, d - .01), B("ner", w - .14, w - .04, 0, y0, .03, d - .01));
  else for (const xx of [.08, w - .12]) { const l = Math.hypot(.3, d * .85), a = Math.atan2(.3, d * .85);   // le staffe: il braccio sotto, il montante al muro, il saetto
    L.push(B("acc", xx, xx + .04, -.04, 0, 0, d + .03), B("acc", xx, xx + .04, -.34, h * .45, 0, .025), B("acc", xx + .01, xx + .03, -.33, -.31, .02, .02 + l, { rx: -a, ox: [-.32, .02] })); }
  L.push(B("c", 0, w, y0, h - .01, 0, d - s), B("c", s, w - s, y0 + s, h - s, d - s, d), B("a", -.004, w + .004, h - .012, h + .004, -.004, d + .004));
  for (const { cx, cy, R, g } of ventoleEst(w, d, h, x)) {
    L.push(Cz("ner", cx, cy, R, d - .028, d + .001), Cz("pal", cx, cy, R * .2, d - .032, d - .01, { g }));
    for (let i = 0; i < 4; i++) L.push(B("pal", cx - R * .14, cx + R * .14, cy + R * .16, cy + R * .9, d - .026, d - .014, { g, rz: i * Math.PI / 2 + .35, o: [cx, cy] }));
    L.push(An("a", cx, cy, d + .004, R * 1.03, .012));
    for (const k of [.76, .52, .28]) L.push(An("ner", cx, cy, d + .005, R * k, .0035));
    L.push(B("ner", cx - R, cx + R, cy - .0035, cy + .0035, d + .001, d + .007), B("ner", cx - .0035, cx + .0035, cy - R, cy + R, d + .001, d + .007));
  }
  /* a destra: le alette (righe scure) e, sul fianco, il coperchio dei rubinetti con i due tubi che entrano nel muro (uno con l'isolante scuro) */
  const xa = w * .68 + .04, xb = w - .035;
  for (let y = y0 + .05; y < h - .05; y += .028) L.push(B("ner", xa, xb, y, y + .007, d, d + .003));
  const hc = Math.min(.2, (h - y0) * .4);
  L.push(B("a", w - .004, w + .018, y0 + .03, y0 + .03 + hc, d * .4, d - .03));
  for (const [r, yy, sp] of [["ner", y0 + .03 + hc * .62, .03], ["acc", y0 + .03 + hc * .25, .017]]) { const xt = w + .05, z1 = d * .62;
    L.push(B(r, w + .018, xt + sp / 2, yy, yy + sp, z1 - sp / 2, z1 + sp / 2), B(r, xt - sp / 2, xt + sp / 2, yy, yy + sp, 0, z1 + sp / 2)); }
  return L;
}
/* 💧 un getto d'acqua: un arco di n pezzi dal punto (cx, y, cz) fino a terra, lungo R nella direzione a (come raggio(): a = 0 verso +x, −π/2 verso il davanti) */
function getto(cx, cz, y, R, a, n, o, sp = 1) {
  const L = [], H = Math.min(1.5, R * .22), P = u => [cx + R * u, y * (1 - u) + 4 * H * u * (1 - u)];
  for (let k = 0; k < n; k++) { const [x0, y0] = P(k / n), [x1, y1] = P((k + 1) / n), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = Math.hypot(x1 - x0, y1 - y0) + .01, th = (.006 + .016 * (k + .5) / n) * sp;
    L.push(B("get", mx - l / 2, mx + l / 2, my - th, my + th, cz - th, cz + th, { rz: Math.atan2(y1 - y0, x1 - x0), o: [mx, my], ry: a, oy: [cx, cz], ...o })); }
  return L;
}
export const gittata = x => Math.max(1, Math.min(12, +x?.git || 4));
export const settore = x => Math.max(30, Math.min(360, +x?.set || 360));
function irrigatore(w, d, h, x) {
  const c = w / 2, r = w / 2, tipo = x?.tipo || "statico", R = gittata(x), S = settore(x) * Math.PI / 180, yt = h + .06, L = [];
  L.push(C("ner", c, c, r, 0, h * .7, r * .9), C("pal", c, c, r * .92, h * .7, h * .78), C("ner", c, c, r * .3, h * .5, h, r * .26, { g: "test" }), C("pal", c, c, r * .42, h - .012, h + .004, r * .42, { g: "test" }));
  if (tipo === "impatto") L.push(B("acc", c - .004, c + .004, h, h + .05, c - .02, c + .02, { g: "test" }), B("acc", c - .003, c + .003, h + .045, h + .05, c, c + .06, { g: "test" }));
  const mid = -Math.PI / 2;
  if (tipo === "statico") {   /* il ventaglio: un arco ogni ~22° nel settore, tutti fermi */
    const n = Math.max(3, Math.round(settore(x) / 22.5)), pieno = S >= 2 * Math.PI - 1e-3;
    for (let i = 0; i < n + (pieno ? 0 : 1); i++) L.push(...getto(c, c, yt, R * (.86 + .14 * fisso(i)), mid - S / 2 + S * i / n, 6));
  } else {   /* turbina e impatto: un getto lungo (e uno corto) nel gruppo «get», che gira o va avanti e indietro nel settore (vista3d.js) */
    L.push(...getto(c, c, yt, R, mid, tipo === "impatto" ? 9 : 8, { g: "get" }, tipo === "impatto" ? 1.3 : 1), ...getto(c, c, yt, R * .35, mid + Math.PI, 4, { g: "get" }, .8));
  }
  return L;
}
/* 🚿 le gocce della doccia: file di gocce dal soffione (sx, ys, sz) fino a terra, ogni p metri; il gruppo «goc» scende di p e ricomincia (vista3d.js) */
export const PASSO_GOCCE = .16;
function pioggia(sx, sz, ys, rag) {
  const L = [];
  for (let j = 0, y = ys; y > .02; j++, y -= PASSO_GOCCE) for (let i = 0; i < 7; i++) { const a = i * 2 * Math.PI / 7 + j * .9, rr = rag * (.35 + .65 * fisso(i * 3 + j)) * (1 + j * .02);
    L.push(Sf("get", sx + Math.cos(a) * rr, y, sz + Math.sin(a) * rr, .006, { sc: [1, 2.6, 1], g: "goc", lp: 1 })); }
  return L;
}
/** la casetta: il tetto (due falde con il colmo da sinistra a destra, o una falda alta dietro) con la gronda che sporge 10 cm */
function casetta(w, d, h, x) {
  const L = [], s = .04, pf = .05, una = x?.tetto === "una", r = Math.min(h - 1.9, una ? d * .3 : d * .38), hw = h - Math.max(.1, r), rc = x?.cop === "tegole" ? "teg" : x?.cop === "legno" ? "a" : "ard";
  L.push(B("a", -.02, w + .02, 0, pf, -.02, d + .02));   // il pavimento rialzato
  const assi = (r0, x0, x1, z0, z1, y1, fronte) => { for (let y = pf + .12; y < y1 - .02; y += .12) L.push(fronte ? B("ner", x0, x1, y - .003, y + .003, z0, z1) : B("ner", x0, x1, y - .003, y + .003, z0, z1)); };
  if (una) {   /* alto dietro (h), basso davanti (hw) */
    L.push(B("c", 0, w, pf, h - .02, 0, s), B("c", 0, w, pf, hw, d - s, d), Pz("c", 0, s, pf, s, d - s, h - .02, hw), Pz("c", w - s, w, pf, s, d - s, h - .02, hw));
    const a = Math.atan2(h - hw, d), l = Math.hypot(h - hw, d) + .2;
    L.push(B(rc, -.1, w + .1, h, h + .04, -.1, l - .1, { rx: a, ox: [h, -.1 + .1] }));
  } else {     /* due falde: davanti e dietro alti hw, i fianchi col timpano */
    L.push(B("c", 0, w, pf, hw, 0, s), B("c", 0, w, pf, hw, d - s, d));
    for (const x0 of [0, w - s]) L.push(B("c", x0, x0 + s, pf, hw, s, d - s), Pz("c", x0, x0 + s, hw, 0, d / 2, hw, h - .02), Pz("c", x0, x0 + s, hw, d / 2, d, h - .02, hw));
    const a = Math.atan2(h - hw, d / 2), l = Math.hypot(h - hw, d / 2) + .12;
    L.push(B(rc, -.1, w + .1, h - .02, h + .02, d / 2 - l, d / 2, { rx: -a, ox: [h, d / 2] }), B(rc, -.1, w + .1, h - .02, h + .02, d / 2, d / 2 + l, { rx: a, ox: [h, d / 2] }), B(rc, -.11, w + .11, h - .01, h + .05, d / 2 - .05, d / 2 + .05));
  }
  /* le assi: una fessura ogni 12 cm davanti, dietro e sui fianchi */
  assi("ner", 0, w, d, d + .003, hw, true); assi("ner", 0, w, -.003, 0, una ? h - .02 : hw, true);
  for (let y = pf + .12; y < hw - .02; y += .12) L.push(B("ner", -.003, 0, y - .003, y + .003, 0, d), B("ner", w, w + .003, y - .003, y + .003, 0, d));
  /* la porta (singola o doppia) con la maniglia */
  const dw = x?.porta === "doppia" ? Math.min(w - .2, 1.3) : Math.min(w - .2, .8), hp = Math.min(hw - .08, 1.85), x0 = (w - dw) / 2;
  L.push(B("a", x0, x0 + dw, pf, pf + hp, d, d + .014), B("c", x0 - .04, x0, pf, pf + hp + .04, d, d + .02), B("c", x0 + dw, x0 + dw + .04, pf, pf + hp + .04, d, d + .02), B("c", x0 - .04, x0 + dw + .04, pf + hp, pf + hp + .04, d, d + .02));
  if (x?.porta === "doppia") L.push(fessuraV(w / 2, pf, pf + hp, d + .014), B("acc", w / 2 - .05, w / 2 - .035, pf + hp * .5, pf + hp * .58, d + .014, d + .03), B("acc", w / 2 + .035, w / 2 + .05, pf + hp * .5, pf + hp * .58, d + .014, d + .03));
  else L.push(B("acc", x0 + dw - .09, x0 + dw - .075, pf + hp * .5, pf + hp * .58, d + .014, d + .03));
  /* la finestrella sul fianco destro, con la croce */
  if (x?.fin !== "no" && d > .7) { const fz0 = d * .3, fz1 = Math.min(d - .15, fz0 + .5), fy0 = Math.max(pf + .9, hw - .75), fy1 = Math.min(hw - .12, fy0 + .5);
    if (fy1 - fy0 > .2) L.push(B("c", w, w + .025, fy0 - .04, fy1 + .04, fz0 - .04, fz1 + .04), B("vet", w + .025, w + .03, fy0, fy1, fz0, fz1),
      B("c", w + .025, w + .035, (fy0 + fy1) / 2 - .015, (fy0 + fy1) / 2 + .015, fz0, fz1), B("c", w + .025, w + .035, fy0, fy1, (fz0 + fz1) / 2 - .015, (fz0 + fz1) / 2 + .015)); }
  return L;
}
/** 💡 la piantana a tre luci: dove sta il paralume della luce n (1, 2, 3) [x, y, z] e da che parte guarda (angolo, come raggio()) */
function paralumiTre(w, d, h, x) {
  const c = w / 2, k = h / 1.75, stelo = x?.modello === "stelo", Y = [1.65, 1.4, 1.15].map(y => y * k), A = [Math.PI / 2, Math.PI / 2 + 2.094, Math.PI / 2 + 4.189], r = stelo ? .13 : Math.max(.12, w / 2 - .1);
  return Y.map((y, i) => { const [px, pz] = punta(c, c, r, A[i]); return { x: px, y, z: pz, a: A[i], r }; });
}
function piantanaTre(w, d, h, x) {
  const c = w / 2, P = paralumiTre(w, d, h, x), L = [C("c", c, c, w * .3, 0, .025, w * .28), C("c", c, c, .012, .025, Math.max(...P.map(p => p.y)) + .03)];
  P.forEach((p, i) => { const R = i ? "par" + (i + 1) : "par", ya = p.y;
    L.push(raggio("c", c, c, 0, p.r, p.a, ya - .006, ya + .006, .006), Sf("c", p.x, ya, p.z, .012));
    if (x?.par === "sfera") L.push(C("c", p.x, p.z, .006, ya - .03, ya), Sf(R, p.x, ya - .09, p.z, .065));
    else if (x?.par === "cono") L.push(C("c", p.x, p.z, .022, ya - .02, ya + .006), C(R, p.x, p.z, .085, ya - .16, ya - .02, .022));
    else L.push(C("c", p.x, p.z, .03, ya - .018, ya + .006), C(R, p.x, p.z, .1, ya - .12, ya - .018, .03), C("c", p.x, p.z, .101, ya - .126, ya - .118)); });
  return L;
}
function nuovi0839() { return {
  clima_esterno: { cat: "esterno", n: t("Unità esterna del condizionatore", "Air conditioner outdoor unit"), w: 80, d: 30, h: 55, q: 150, mat: "bianco", mats: ["bianco", "metallo", "nero"], muro: 1, intero: 1,
    lega: "clima", esterna: 1, lim: { w: [50, 120], d: [20, 50], h: [40, 120] },
    opz: () => [["ven", t("Ventole", "Fans"), [["1", "1"], ["2", t("2 (multi-split grande)", "2 (large multi-split)")]], "1"],
      ["posa", t("Posa", "Mounting"), [["terra", t("A terra, sui piedini", "On the ground, on feet")], ["muro", t("A muro, sulle staffe", "On the wall, on brackets")]], "terra"]],
    base: o => o.ven === "2" ? { w: 95, d: 35, h: 110 } : null, sospesoSe: o => o.posa === "muro",
    parti: (w, d, h, x) => climaEsterno(w, d, h, x) },
  irrigatore: { cat: "esterno", n: t("Irrigatore", "Sprinkler"), w: 10, d: 10, h: 12, tondo: 1, intero: 1, lega: "irrig", irr: "irrigatore", lim: { w: [5, 30], h: [5, 30] },
    opz: () => [["tipo", t("Tipo", "Type"), [["statico", t("Statico (a ventaglio)", "Fixed spray")], ["turbina", t("A turbina", "Rotor")], ["impatto", t("A impatto", "Impact")]], "statico"],
      ["git", t("Gittata", "Throw"), ["2", "3", "4", "6", "8", "10"].map(v => [v, v + " m"]), "4"], ["set", t("Settore", "Arc"), ["90", "180", "270", "360"].map(v => [v, v + "°"]), "360"]],
    perno: { test: (w, d) => [w / 2, 0, d / 2], get: (w, d) => [w / 2, 0, d / 2] },
    zona2d: x => ({ r: gittata(x), set: settore(x) }),
    parti: (w, d, h, x) => irrigatore(w, d, h, x) },
  tubo_goccia: { cat: "esterno", n: t("Tubo gocciolante", "Drip line"), w: 300, d: 3, h: 1.6, intero: 1, piatto: 1, lega: "irrig", irr: "goccia", bordo: 1, lim: { w: [20, 3000], d: [2, 10], h: [1, 4] },
    perno: { goc: () => [0, 0, 0] },
    parti: (w, d, h) => { const c = d / 2, r = Math.min(d / 2, h / 2), L = [B("tub", 0, w, 0, h, c - r, c + r)], n = Math.max(1, Math.floor((w - .1) / .3) + 1);
      for (let i = 0; i < n; i++) { const xx = Math.min(w - .04, .15 + i * .3);
        L.push(B("ner", xx - .008, xx + .008, h * .3, h + .002, c - r - .002, c + r + .002), Sf("get", xx, h * .45, c + r + .005, .005, { sc: [1, 1.5, 1], g: "goc", lp: 1 }), C("bag", xx, c + r + .015, .05, 0, .002, .05, { sc: [1, .8] })); }
      return L; } },
  piantana_tre: { cat: "luci", n: t("Piantana a tre luci", "Three-light floor lamp"), w: 50, d: 50, h: 175, mat: "nero", mats: ["nero", "bianco", "metallo", "legno"], tondo: 1, intero: 1, lega: "luce", luci3: 1,
    lim: { w: [30, 90], h: [120, 220] },
    opz: () => [["modello", t("Modello", "Model"), [["bracci", t("Tre bracci", "Three arms")], ["stelo", t("Paralumi sullo stelo", "Shades on the stem")]], "bracci"],
      ["par", t("Paralumi", "Shades"), [["cupola", t("Cupola", "Dome")], ["cono", t("Cono", "Cone")], ["sfera", t("Sfera", "Globe")]], "cupola"]],
    luce: (w, d, h, x, n = 1) => { const p = paralumiTre(w, d, h, x)[Math.max(0, Math.min(2, n - 1))]; return [p.x, p.y - .08, p.z]; },
    parti: (w, d, h, x) => piantanaTre(w, d, h, x) },
  casetta: { cat: "esterno", n: t("Casetta da giardino", "Garden shed"), w: 200, d: 150, h: 215, mat: "legno", mats: ["legno", "noce", "bianco", "verde_chiaro", "salvia"], intero: 1,
    lim: { w: [100, 500], d: [80, 400], h: [180, 300] },
    opz: () => [["tetto", t("Tetto", "Roof"), [["due", t("A due falde", "Gable")], ["una", t("A una falda", "Single slope")]], "due"],
      ["cop", t("Copertura", "Covering"), [["guaina", t("Guaina scura", "Dark felt")], ["tegole", t("Tegole", "Tiles")], ["legno", t("Legno", "Wood")]], "guaina"],
      ["porta", t("Porta", "Door"), [["singola", t("Singola", "Single")], ["doppia", t("Doppia", "Double")]], "singola"], ["fin", t("Finestra", "Window"), [["si", t("Sì", "Yes")], ["no", t("No", "No")]], "si"]],
    parti: (w, d, h, x) => casetta(w, d, h, x) },
  plafoniera_esterno: { cat: "fuori", n: t("Plafoniera da esterno", "Outdoor bulkhead light"), w: 35, d: 12, h: 9, q: 240, mat: "nero", mats: ["nero", "bianco", "metallo"], sospeso: 1, muro: 1, intero: 1, lega: "luce",
    lim: { w: [15, 80], d: [6, 40] },
    opz: () => [["posa", t("Posa", "Mounting"), [["soffitto", t("A soffitto (portico, pensilina)", "On the ceiling (porch, canopy)")], ["parete", t("A parete", "On the wall")]], "soffitto"],
      ["modello", t("Modello", "Model"), [["liscia", t("Liscia", "Plain")], ["griglia", t("Con la griglia", "With a grille")]], "liscia"]],
    base: o => o.posa === "parete" ? { d: 9, h: 12, q: 200 } : null,
    luce: (w, d, h, x) => x?.posa === "parete" ? [w / 2, h / 2, d + .02] : [w / 2, -.02, d / 2],
    parti: (w, d, h, x) => { const g = x?.modello === "griglia", n = Math.max(2, Math.round(w / .09));
      if (x?.posa === "parete") { const L = [B("c", 0, w, 0, h, 0, d * .45), B("c", -.004, w + .004, -.004, h + .004, d * .45, d * .55), B("par", .012, w - .012, .012, h - .012, d * .55, d)];
        if (g) for (let i = 1; i < n; i++) L.push(B("c", w * i / n - .003, w * i / n + .003, .01, h - .01, d, d + .006)); return L; }
      const L = [B("c", 0, w, h * .5, h, 0, d), B("c", -.004, w + .004, h * .42, h * .5, -.004, d + .004), B("par", .012, w - .012, 0, h * .42, .012, d - .012)];
      if (g) for (let i = 1; i < n; i++) L.push(B("c", w * i / n - .003, w * i / n + .003, -.006, 0, .01, d - .01)); return L; } },
  pozzetto: { cat: "esterno", n: t("Pozzetto delle elettrovalvole", "Valve box"), w: 54, d: 39, h: 5, intero: 1, mat: "verde", mats: ["verde", "nero", "cemento"], lega: "allaga", lim: { w: [30, 80], d: [20, 60], h: [2, 15] },
    opz: () => [["cop", t("Coperchio", "Lid"), [["chiuso", t("Chiuso", "Closed")], ["aperto", t("Aperto (si vedono le valvole)", "Open (valves showing)")]], "chiuso"],
      ["n", t("Valvole", "Valves"), OPZ_N(2, 4), "3", { se: m => m.cop === "aperto" }]],
    parti: (w, d, h, x) => { const f = .03, L = [B("a", 0, w, 0, h * .7, 0, f), B("a", 0, w, 0, h * .7, d - f, d), B("a", 0, f, 0, h * .7, f, d - f), B("a", w - f, w, 0, h * .7, f, d - f)];
      const yn = h * .7, rb = (x0, x1, z0, z1) => B("neo", x0, x1, yn, yn + .002, z0, z1);   // il bordo che pulsa quando è bagnato (una cornice, non il coperchio)
      L.push(rb(0, w, 0, f), rb(0, w, d - f, d), rb(0, f, f, d - f), rb(w - f, w, f, d - f));
      const coperchio = (x0, z0, y0) => { const cw = w - 2 * f - .004, cd = d - 2 * f - .004, P = [B("c", x0, x0 + cw, y0, y0 + h * .3, z0, z0 + cd)];
        for (let z = z0 + .03; z < z0 + cd - .02; z += .025) P.push(B("a", x0 + .02, x0 + cw - .02, y0 + h * .3, y0 + h * .3 + .003, z, z + .006));
        P.push(B("ner", x0 + cw / 2 - .035, x0 + cw / 2 + .035, y0 + h * .3 - .002, y0 + h * .3 + .001, z0 + cd - .05, z0 + cd - .03)); return P; };
      if (x?.cop !== "aperto") { L.push(...coperchio(f + .002, f + .002, h * .4)); return L; }
      /* aperto: il buco scuro, le valvole coi tubi, il coperchio appoggiato accanto, l'acqua (solo se il sensore è bagnato) */
      L.push(B("ner", f, w - f, -.002, .004, f, d - f), B("get", f, w - f, .004, h * .5, f, d - f), ...coperchio(w + .03, f, 0));
      const n = nOpz(x, "n", 2, 4, 3), px = (w - 2 * f) / n;
      L.push(B("pal", f, w - f, .02, .045, d / 2 - .012, d / 2 + .012));
      for (let i = 0; i < n; i++) { const cx = f + px * (i + .5); L.push(B("ner", cx - .022, cx + .022, .015, .055, d / 2 - .03, d / 2 + .03), C("ner", cx, d / 2, .016, .055, .1), C("ner", cx, d / 2, .018, .1, .112), B("pal", cx - .01, cx + .01, .02, .045, d / 2 + .03, d - f)); }
      return L; } },
  griglia_scolo: { cat: "esterno", n: t("Griglia di scolo", "Drain grate"), w: 100, d: 12, h: 1, intero: 1, piatto: 1, mat: "metallo", mats: ["metallo", "nero", "acciaio"], lim: { w: [10, 1000], d: [8, 60], h: [.5, 3] },
    opz: () => [["tipo", t("Tipo", "Type"), [["canaletta", t("Canaletta (lunga e stretta)", "Channel (long and narrow)")], ["quadrata", t("Quadrata (a quadretti)", "Square (grid)")]], "canaletta"]],
    base: o => o.tipo === "quadrata" ? { w: 30, d: 30 } : null,
    parti: (w, d, h, x) => { const f = Math.min(.012, d * .12), L = [B("ner", f, w - f, 0, h * .4, f, d - f), B("c", 0, w, 0, h, 0, f), B("c", 0, w, 0, h, d - f, d), B("c", 0, f, 0, h, f, d - f), B("c", w - f, w, 0, h, f, d - f)];
      if (x?.tipo === "quadrata") { const p = Math.max(.02, Math.min(w, d) / 14);
        for (let u = f + p; u < w - f - .004; u += p) L.push(B("c", u - .0025, u + .0025, h * .3, h, f, d - f));
        for (let v = f + p; v < d - f - .004; v += p) L.push(B("c", f, w - f, h * .3, h, v - .0025, v + .0025)); }
      else { const p = Math.max(.015, (w - 2 * f) / 260); for (let u = f + p / 2; u < w - f; u += p) L.push(B("c", u - .003, u + .003, h * .25, h, f, d - f)); }
      return L; } },
  doccia_esterno: { cat: "esterno", n: t("Doccia da esterno", "Outdoor shower"), w: 60, d: 60, h: 220, intero: 1, lega: "irrig", irr: "doccia", lim: { w: [40, 150], d: [40, 150], h: [180, 260] },
    opz: () => [["col", t("Colonna", "Column"), [["acciaio", t("Acciaio", "Steel")], ["legno", t("Legno", "Wood")]], "acciaio"],
      ["ped", t("Pedana", "Base"), [["doghe", t("Doghe di legno", "Wooden slats")], ["pietra", t("Pietra", "Stone")], ["no", t("Niente", "None")]], "doghe"]],
    perno: { goc: () => [0, 0, 0] },
    parti: (w, d, h, x) => { const cx = w / 2, cz = .07, L = [], yp = x?.ped === "no" ? 0 : .05, sx = cx, sz = Math.min(d - .12, .4), R = x?.col === "legno" ? "leg" : "acc";
      if (x?.ped === "pietra") L.push(B("pie", 0, w, 0, yp, 0, d));
      else if (x?.ped !== "no") { L.push(B("leg", .04, .08, 0, .025, 0, d), B("leg", w - .08, w - .04, 0, .025, 0, d)); for (let xx = .01; xx < w - .05; xx += .075) L.push(B("leg", xx, xx + .06, .025, yp, 0, d)); }
      if (x?.col === "legno") L.push(B("leg", cx - .05, cx + .05, 0, h, 0, .1)); else L.push(C("acc", cx, cz, .025, 0, h - .05), C("acc", cx, cz, .08, 0, .015));
      L.push(B(R === "leg" ? "acc" : "acc", cx - .012, cx + .012, h - .07, h - .046, cz, sz), C("acc", sx, sz, .012, h - .1, h - .058), C("acc", sx, sz, .1, h - .112, h - .1, .06), C("ner", sx, sz, .09, h - .114, h - .112));
      L.push(Cz("acc", cx, 1.05, .03, cz + .02, cz + .07), B("acc", cx - .05, cx + .05, 1.04, 1.06, cz + .07, cz + .085), C("acc", cx + .09, cz + .05, .012, .8, .95), B("acc", cx + .07, cx + .11, .95, .97, cz + .03, cz + .07));
      L.push(...pioggia(sx, sz, h - .13, .07));
      return L; } },
}; }

/* ================= 0.8.49 (#54, erikamrc84): 🔊 impianto audio e 🌬️ VMC =================
   Casse da terra, da scaffale, centrale, subwoofer e soundbar, sintoamplificatore, giradischi e lettore CD (lega "media", audio: il ruolo).
   Si collegano a un media_player: di solito tutte allo stesso dell'amplificatore (il giradischi anche alla zona 2). Acceso: si illuminano il display
   («sch») e la spia («led»); mentre suona le membrane delle casse battono (gruppo «mem») e il piatto del giradischi gira (gruppo «pia»).
   La VMC (lega "vmc") si collega a un ventilatore, un interruttore o un clima: accesa la spia è verde e il rotore dietro la griglia gira. */
const MATS_CASSA = ["nero", "legno", "noce", "bianco"];
/** una membrana di raggio r al centro (cx, cy) sul davanti z = d: il bordo nero fisso, il cono e la cupola che battono (gruppo «mem») */
const membrana = (cx, cy, r, d) => [An("ner", cx, cy, d + .004, r, Math.max(.004, r * .09)), Cz("ner", cx, cy, r * .96, d - .004, d + .002),
  Cz("memb", cx, cy, r * .78, d + .001, d + .008, { g: "mem" }), Sf("acc", cx, cy, d + .006, r * .24, { sc: [1, 1, .5], g: "mem" })];
/** il mobiletto di una cassa: il corpo (materiale scelto) e il frontale scuro */
const corpoCassa = (w, d, h, y0 = 0) => [B("c", 0, w, y0, h, 0, d - .012), B("ner", .006, w - .006, y0 + .006, h - .006, d - .012, d - .002)];
function nuovi0849() { return {
  cassa_terra: { cat: "audio", n: t("Cassa da terra", "Floor-standing speaker"), w: 24, d: 30, h: 100, mat: "nero", mats: MATS_CASSA, lega: "media", audio: "cassa", muro: 1, intero: 1,
    parti: (w, d, h) => { const L = [...corpoCassa(w, d, h, .03), ...[[.02, .02], [w - .04, .02], [.02, d - .04], [w - .04, d - .04]].map(([x, z]) => B("acc", x, x + .02, 0, .03, z, z + .02))];
      const r = Math.min(w * .38, .1);
      L.push(...membrana(w / 2, h * .26, r, d), ...membrana(w / 2, h * .5, r, d), An("acc", w / 2, h * .78, d + .002, r * .45, .004), Sf("par", w / 2, h * .78, d - .004, r * .3, { sc: [1, 1, .5] }));
      return L; } },
  cassa_scaffale: { cat: "audio", n: t("Cassa da scaffale", "Bookshelf speaker"), w: 18, d: 24, h: 30, q: 75, mat: "nero", mats: MATS_CASSA, lega: "media", audio: "cassa", sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => [...corpoCassa(w, d, h), ...membrana(w / 2, h * .36, Math.min(w * .38, .075), d), An("acc", w / 2, h * .76, d + .002, w * .13, .004), Sf("par", w / 2, h * .76, d - .004, w * .09, { sc: [1, 1, .5] })] },
  cassa_centrale: { cat: "audio", n: t("Cassa centrale", "Centre speaker"), w: 60, d: 22, h: 18, q: 55, mat: "nero", mats: MATS_CASSA, lega: "media", audio: "cassa", sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => { const r = Math.min(h * .36, .06); return [...corpoCassa(w, d, h), ...membrana(w * .24, h / 2, r, d), ...membrana(w * .76, h / 2, r, d), An("acc", w / 2, h / 2, d + .002, r * .5, .004), Sf("par", w / 2, h / 2, d - .004, r * .34, { sc: [1, 1, .5] })]; } },
  subwoofer: { cat: "audio", n: t("Subwoofer", "Subwoofer"), w: 38, d: 40, h: 40, mat: "nero", mats: MATS_CASSA, lega: "media", audio: "cassa", intero: 1,
    parti: (w, d, h) => [...corpoCassa(w, d, h, .02), ...[[.03, .03], [w - .05, .03], [.03, d - .05], [w - .05, d - .05]].map(([x, z]) => C("ner", x + .01, z + .01, .016, 0, .02)), ...membrana(w / 2, h * .52, Math.min(w, h) * .36, d), B("led", w / 2 - .006, w / 2 + .006, .045, .052, d, d + .002)] },
  soundbar: { cat: "audio", n: t("Soundbar", "Soundbar"), w: 90, d: 10, h: 7, q: 52, mat: "nero", mats: ["nero", "bianco", "metallo"], lega: "media", audio: "cassa", sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => { const L = [B("c", 0, w, 0, h, 0, d - .006), B("ner", .01, w - .01, .006, h - .006, d - .006, d)];
      for (let k = 0; k < 4; k++) L.push(Cz("memb", w * (.14 + k * .24), h / 2, h * .3, d - .002, d + .003, { g: "mem" }));
      L.push(B("led", w / 2 - .02, w / 2 + .02, h * .2, h * .2 + .004, d, d + .002)); return L; } },
  sintoampli: { cat: "audio", n: t("Sintoamplificatore", "AV receiver"), w: 43.5, d: 38, h: 17, q: 45, mat: "nero", mats: ["nero", "metallo"], lega: "media", audio: "ampli", sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => [B("ner", .03, .07, 0, .02, .04, .08), B("ner", w - .07, w - .03, 0, .02, .04, .08), B("ner", .03, .07, 0, .02, d - .08, d - .04), B("ner", w - .07, w - .03, 0, .02, d - .08, d - .04),
      B("c", 0, w, .02, h, 0, d - .01), B("a", 0, w, .02, h, d - .01, d), B("sch", w * .3, w * .7, h * .5, h * .78, d, d + .002),
      Cz("acc", w * .84, h * .56, Math.min(.04, h * .28), d, d + .025), An("ner", w * .84, h * .56, d + .026, Math.min(.03, h * .2), .003), Cz("acc", w * .14, h * .56, Math.min(.022, h * .16), d, d + .016),
      ...[.33, .41, .49, .57, .65].map(k => B("ner", w * k, w * k + .02, h * .22, h * .3, d, d + .004)), B("led", w * .06, w * .075, h * .25, h * .32, d, d + .003),
      ...[.15, .35, .55, .75].map(k => B("ner", w * .1, w * .9, h - .002, h, d * k, d * k + .02))] },
  giradischi: { cat: "audio", n: t("Giradischi", "Turntable"), w: 45, d: 36, h: 12, q: 75, mat: "legno", mats: ["legno", "noce", "nero", "bianco"], lega: "media", audio: "giradischi", sospeso: 1, intero: 1,
    perno: { pia: (w, d, h) => [w * .42, 0, d * .5] },
    parti: (w, d, h) => { const cx = w * .42, cz = d * .5, R = Math.min(w * .36, d * .44), y = h * .55;
      return [...[[.03, .03], [w - .05, .03], [.03, d - .05], [w - .05, d - .05]].map(([x, z]) => C("ner", x + .01, z + .01, .014, 0, .015)), B("c", 0, w, .015, y, 0, d),
        C("acc", cx, cz, R, y, y + .02, R, { g: "pia" }), C("ner", cx, cz, R * .97, y + .02, y + .024, R * .97, { g: "pia" }), C("lib1", cx, cz, R * .3, y + .024, y + .026, R * .3, { g: "pia" }), C("acc", cx, cz, .004, y + .026, y + .04, .004, { g: "pia" }),
        C("acc", w * .86, d * .24, .025, y, y + .035), B("acc", w * .855, w * .865, y + .03, y + .038, d * .24, d * .72, { ry: -.32, oy: [w * .86, d * .24] }), B("ner", w * .8, w * .84, y + .015, y + .035, d * .7, d * .76),
        Cz("acc", w * .1, y * .5, .012, d, d + .012), B("led", w * .18, w * .2, y * .45, y * .6, d, d + .002)]; } },
  lettore_cd: { cat: "audio", n: t("Lettore CD", "CD player"), w: 43.5, d: 30, h: 9, q: 55, mat: "nero", mats: ["nero", "metallo"], lega: "media", audio: "lettore", sospeso: 1, muro: 1, intero: 1,
    parti: (w, d, h) => [B("ner", .03, .06, 0, .015, .04, .07), B("ner", w - .06, w - .03, 0, .015, .04, .07), B("c", 0, w, .015, h, 0, d - .008), B("a", 0, w, .015, h, d - .008, d),
      B("ner", w * .08, w * .5, h * .6, h * .7, d, d + .002), B("sch", w * .58, w * .86, h * .38, h * .72, d, d + .002), ...[.12, .2, .28].map(k => Cz("acc", w * k, h * .32, .006, d, d + .006)), B("led", w * .9, w * .915, h * .3, h * .4, d, d + .002)] },
  vmc: { cat: "caldo", n: t("VMC (ventilazione meccanica)", "MVHR ventilation unit"), w: 40, d: 18, h: 40, q: 190, mat: "bianco", mats: ["bianco", "metallo", "nero"], lega: "vmc", sospeso: 1, muro: 1, intero: 1,
    perno: { rot: (w, d, h) => [w / 2, h * .54, 0] },
    parti: (w, d, h) => { const cy = h * .54, R = Math.min(w, h) * .33, L = [B("c", 0, w, 0, h, 0, d - .01), B("c", .006, w - .006, .006, h - .006, d - .01, d), Cz("ner", w / 2, cy, R, d - .02, d + .001)];
      L.push(Cz("pal", w / 2, cy, R * .2, d - .026, d - .012, { g: "rot" }));
      for (let i = 0; i < 5; i++) L.push(B("pal", w / 2 - R * .13, w / 2 + R * .13, cy + R * .16, cy + R * .9, d - .022, d - .014, { g: "rot", rz: i * 1.2566 + .3, o: [w / 2, cy] }));
      for (const k of [1.02, .74, .48]) L.push(An("a", w / 2, cy, d + .004, R * k, .004));
      L.push(B("a", w / 2 - R, w / 2 + R, cy - .003, cy + .003, d + .001, d + .007), B("a", w / 2 - .003, w / 2 + .003, cy - R, cy + R, d + .001, d + .007), B("led", w * .44, w * .56, h * .08, h * .1, d, d + .003));
      return L; } },
}; }
