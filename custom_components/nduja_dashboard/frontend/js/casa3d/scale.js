/* 'Nduja Dashboard — 🧪 Casa 3D (parte 4): le scale tra un piano e l'altro (solo conti e disegno 2D, niente three.js).
   Una scala sta nel piano da cui parte: piani[f].scale = [{ id, tipo, x, y, a, w, l, l2, r, verso, mat }] (metri; a in gradi in senso orario,
   come i mobili: con a = 0 si sale verso l'alto della pianta). Sale fino al pavimento del piano sopra (piani.js → salita): lì, nello stesso
   punto, si apre il buco nel pavimento con la ringhiera.
   - dritta: una rampa larga w e lunga l;
   - elle (a L): una rampa lunga l, il pianerottolo w × w e la seconda rampa lunga l2, che gira a destra (verso = 1) o a sinistra (−1);
   - chiocciola: gradini a spicchio intorno a un palo, raggio r; verso = 1 sale in senso orario, −1 antiorario.
   Le misure mancanti si calcolano dall'altezza da salire: alzata di circa 17,5 cm e pedata di 27 cm (2a + p ≈ 62 cm, la regola di Blondel).
   I gradini sono «pieni» (scala in muratura) per dritta ed elle, lastre sospese intorno al palo per la chiocciola. */
import * as G from "./geometria.js";
import { inPianta, nelMobile } from "./arreda.js";
import { t, fnum } from "../core.js";

export const TIPI_SCALA = () => [["dritta", "▮", t("Dritta", "Straight")], ["elle", "⌐", t("A L", "L-shaped")], ["chiocciola", "◌", t("A chiocciola", "Spiral")]];
export const MAT_SCALA = () => [["pietra", t("Pietra", "Stone")], ["legno", t("Legno", "Wood")], ["metallo", t("Metallo", "Metal")]];
const ALZ = .175, PED = .27, CUT = 1.2, RI = .07;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d, a, b) => { const x = +v; return Number.isFinite(x) && x >= a && x <= b ? x : d; };

/** quanti gradini (alzate) per salire h metri */
export const nGradini = h => cl(Math.round(h / ALZ), 3, 30);
/** le misure della scala, con quelle mancanti calcolate dall'altezza h */
export function misure(sc, h) {
  const n = nGradini(h), tipo = ["dritta", "elle", "chiocciola"].includes(sc.tipo) ? sc.tipo : "dritta", corsa = (n - 1) * PED;
  const w = num(sc.w, tipo === "chiocciola" ? .7 : .9, .5, 3);
  if (tipo === "chiocciola") { const r = num(sc.r, .8, .5, 2); return { tipo, n, h, w: r * 2, r, verso: (sc.verso ?? 1) >= 0 ? 1 : -1 }; }
  if (tipo === "elle") return { tipo, n, h, w, l: num(sc.l, Math.round(corsa * .6 * 20) / 20, .5, 10), l2: num(sc.l2, Math.round(corsa * .4 * 20) / 20, .3, 10), verso: (sc.verso ?? 1) >= 0 ? 1 : -1 };
  return { tipo, n, h, w, l: num(sc.l, Math.round(n * PED * 20) / 20, .6, 12) };
}
/** quanto è grande l'ingombro (larghezza lungo x e profondità lungo la salita, prima della rotazione) */
export function ingombro(x) { return x.tipo === "chiocciola" ? [2 * x.r, 2 * x.r] : x.tipo === "elle" ? [x.w + x.l2, x.l + x.w] : [x.w, x.l]; }

/**
 * La forma della scala sc nella pianta, per salire h metri:
 * { x (misure), pts (ingombro), gradini: [{ pts, y0, y1 }], palo: { c, r } | null, linea (il percorso di chi sale, per la freccia),
 *   arrivo: [a, b] (il bordo dove si arriva), alzata, pedata }
 */
export function forma(sc, h) {
  const x = misure(sc, h), P = (u, v) => G.pulito(inPianta(sc, u, v)), alz = h / x.n, out = { x, gradini: [], palo: null, alzata: alz };
  if (x.tipo === "dritta") {
    const p = x.l / x.n, w2 = x.w / 2, l2 = x.l / 2;
    for (let i = 0; i < x.n; i++) { const q = [[-w2, l2 - i * p], [w2, l2 - i * p], [w2, l2 - (i + 1) * p], [-w2, l2 - (i + 1) * p]].map(q => P(...q)); out.gradini.push({ pts: q, y0: 0, y1: (i + 1) * alz, bordo: [q[3], q[2]] }); }
    out.pts = [[-w2, -l2], [w2, -l2], [w2, l2], [-w2, l2]].map(q => P(...q));
    out.linea = [P(0, l2 - .12), P(0, -l2 + .12)]; out.arrivo = [P(-w2, -l2), P(w2, -l2)]; out.pedata = p;
  } else if (x.tipo === "elle") {
    /* prima della rotazione, in X (0…bx) e Z (0…bz); la seconda rampa gira a destra. Per la sinistra si specchia la X */
    const bx = x.w + x.l2, bz = x.l + x.w, n1 = cl(Math.round((x.n - 1) * x.l / (x.l + x.l2)), 1, x.n - 2), n2 = x.n - 1 - n1, p1 = x.l / n1, p2 = x.l2 / n2;
    const Q = (X, Z) => P(x.verso * (X - bx / 2), Z - bz / 2), R = (x0, z0, x1, z1) => [Q(x0, z0), Q(x1, z0), Q(x1, z1), Q(x0, z1)];
    for (let i = 0; i < n1; i++) { const q = R(0, bz - i * p1, x.w, bz - (i + 1) * p1); out.gradini.push({ pts: q, y0: 0, y1: (i + 1) * alz, bordo: [q[3], q[2]] }); }
    out.gradini.push({ pts: R(0, x.w, x.w, 0), y0: 0, y1: (n1 + 1) * alz, ripiano: true });
    for (let j = 0; j < n2; j++) { const q = R(x.w + j * p2, 0, x.w + (j + 1) * p2, x.w); out.gradini.push({ pts: q, y0: 0, y1: (n1 + 2 + j) * alz, bordo: [q[1], q[2]] }); }
    out.pts = [Q(0, bz), Q(0, 0), Q(bx, 0), Q(bx, x.w), Q(x.w, x.w), Q(x.w, bz)];
    out.linea = [Q(x.w / 2, bz - .12), Q(x.w / 2, x.w / 2), Q(bx - .12, x.w / 2)]; out.arrivo = [Q(bx, 0), Q(bx, x.w)]; out.pedata = Math.min(p1, p2);
  } else {
    /* chiocciola: si parte dal basso della pianta (lz > 0) e si gira; l'ultimo gradino arriva al pavimento di sopra */
    const giro = cl(x.n * 24, 270, 390) * Math.PI / 180, al = giro / x.n, a0 = Math.PI / 2, arco = (r, a) => P(r * Math.cos(a), r * Math.sin(a));
    for (let i = 0; i < x.n; i++) {
      const A = a0 + x.verso * i * al, B = a0 + x.verso * (i + 1) * al, pts = [];
      for (let k = 0; k <= 4; k++) pts.push(arco(x.r, A + (B - A) * k / 4));
      pts.push(arco(RI, B), arco(RI, A));
      out.gradini.push({ pts, y0: (i + 1) * alz - .05, y1: (i + 1) * alz, A, B, bordo: [pts[4], pts[5]] });
    }
    out.pts = Array.from({ length: 40 }, (_, k) => arco(x.r, k / 40 * 2 * Math.PI));
    out.palo = { c: P(0, 0), r: .06 };
    const rl = x.r * .62; out.linea = Array.from({ length: 13 }, (_, k) => arco(rl, a0 + x.verso * (al * .5 + (giro - al) * k / 12)));
    const fine = a0 + x.verso * giro; out.arrivo = [arco(RI, fine), arco(x.r, fine)]; out.pedata = rl * al; out.giro = giro; out.a0 = a0;
  }
  return out;
}
/** la scala è comoda? Blondel: 2 alzate + 1 pedata tra 60 e 66 cm; alzata al massimo 19 cm (21 per la chiocciola) */
export function comoda(F) {
  const a = F.alzata, p = F.pedata, sp = F.x.tipo === "chiocciola", b = 2 * a + p;
  if (a > (sp ? .21 : .19)) return { ok: false, msg: t(`Gradini alti ${fnum(a * 100, 1)} cm: troppi pochi gradini per questa altezza.`, `Steps ${fnum(a * 100, 1)} cm high: too few steps for this height.`) };
  if (!sp && p < .22) return { ok: false, msg: t(`Pedata di ${fnum(p * 100, 0)} cm: la rampa è corta, allungala.`, `Tread of ${fnum(p * 100, 0)} cm: the flight is short, make it longer.`) };
  if (!sp && (b < .58 || b > .68)) return { ok: false, msg: t(`Passo poco comodo (2 alzate + 1 pedata = ${fnum(b * 100, 0)} cm, meglio tra 60 e 66).`, `Uncomfortable stride (2 risers + 1 tread = ${fnum(b * 100, 0)} cm, better between 60 and 66).`) };
  return { ok: true };
}

/** le scale del piano che si sanno disegnare */
export const scaleDi = P => (Array.isArray(P?.scale) ? P.scale : []).filter(s => s && Number.isFinite(+s.x) && Number.isFinite(+s.y)).map(s => ({ ...s, x: +s.x, y: +s.y }));
/** la scala sotto il punto p */
export function scalaSotto(L, p, h) { for (let i = L.length - 1; i >= 0; i--) if (G.dentro(p, forma(L[i], h).pts)) return L[i]; return null; }
/** la maniglia per girarla: davanti al primo gradino */
export function puntoGira(sc, h, off = .42) { const x = misure(sc, h), [, d] = ingombro(x); return inPianta(sc, 0, d / 2 + off); }
export { nelMobile as nellaScala };

/* ---------- disegno 2D: la scala vista dall'alto, nel piano da cui parte («su») e nel buco del piano sopra («giù») ---------- */
const XY = (f, p) => { const q = f(p); return q[0].toFixed(1) + " " + q[1].toFixed(1); };
/** il punto a d metri dall'inizio della linea */
function lungo(L, d) { for (let i = 0; i + 1 < L.length; i++) { const l = G.dist(L[i], L[i + 1]); if (d <= l) return G.lerp(L[i], L[i + 1], d / l); d -= l; } return L[L.length - 1]; }
/** freccia lungo la linea di salita, con la punta in fondo */
function freccia(f, L) {
  const S = L.map(f), a = S[S.length - 2], b = S[S.length - 1], u = G.norm(G.sub(b, a)), n = G.perp(u), k = 7;
  const tip = [G.add(G.sub(b, G.mul(u, k * 1.6)), G.mul(n, k)), b, G.sub(G.sub(b, G.mul(u, k * 1.6)), G.mul(n, k))];
  return `<path class="c3scl" d="M${S.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L")}"/><path class="c3scl" d="M${tip.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L")}"/>`;
}
/**
 * La scala sc nella pianta SVG. aSchermo = da metri a pixel. giu = è il buco nel piano di sopra (gradini tratteggiati, freccia che scende).
 * cls in più: "sel" (scelta), "fantasma" (anteprima). I gradini più alti del taglio della pianta (1,20 m) sono tratteggiati, come nei progetti.
 */
export function pianta(sc, h, aSchermo, { cls = "", giu = false, testo = true } = {}) {
  const F = forma(sc, h), f = aSchermo, out = [];
  out.push(`<path class="c3scf" d="M${F.pts.map(p => XY(f, p)).join("L")}Z"/>`);
  if (F.palo) { const c = f(F.palo.c), k = G.dist(f(F.palo.c), f(G.add(F.palo.c, [F.palo.r, 0]))); out.push(`<circle class="c3scp" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${Math.max(2, k).toFixed(1)}"/>`); }
  let pieni = "", sopra = "";
  for (const g of F.gradini) {
    if (g.ripiano) continue;
    const L = `M${XY(f, g.bordo[0])}L${XY(f, g.bordo[1])}`;   // il bordo di arrivo del gradino
    if (giu || g.y1 > CUT) sopra += L; else pieni += L;
  }
  if (pieni) out.push(`<path class="c3scg" d="${pieni}"/>`);
  if (sopra) out.push(`<path class="c3scg tr" d="${sopra}"/>`);
  out.push(freccia(f, giu ? [...F.linea].reverse() : F.linea));
  if (testo) { const q = f(lungo(giu ? [...F.linea].reverse() : F.linea, .5)); out.push(`<text class="c3sct" x="${q[0].toFixed(1)}" y="${(q[1] + 4).toFixed(1)}" text-anchor="middle">${giu ? t("GIÙ", "DOWN") : t("SU", "UP")}</text>`); }
  return `<g class="c3sc ${giu ? "giu" : ""} ${cls}">${out.join("")}</g>`;
}
