/* 'Nduja Dashboard — 🧪 Casa 3D (parte 4): le scale tra un piano e l'altro (solo conti e disegno 2D, niente three.js).
   Una scala sta nel piano da cui parte: piani[f].scale = [{ id, tipo, x, y, a, w, l, l2, r, verso, mat }] (metri; a in gradi in senso orario,
   come i mobili: con a = 0 si sale verso l'alto della pianta). Sale fino al pavimento del piano sopra (piani.js → salita): lì, nello stesso
   punto, si apre il buco nel pavimento con la ringhiera.
   - dritta: una rampa larga w e lunga l;
   - elle (a L): una rampa lunga l, il pianerottolo w × w e la seconda rampa lunga l2, che gira a destra (verso = 1) o a sinistra (−1);
   - chiocciola: gradini a spicchio intorno a un palo, raggio r; verso = 1 sale in senso orario, −1 antiorario;
   - u (0.8.20.2): prima rampa lunga l, pianerottolo largo quanto le due rampe, seconda rampa lunga l2 che torna indietro di fianco alla prima
     (a destra con verso = 1, a sinistra con −1), gap = lo spazio tra le due rampe;
   - composta («Su misura», 0.8.20.2): pezzi = [{ t: "r" (rampa) | "p" (pianerottolo), l, g }] uno dopo l'altro; dopo un pianerottolo si va
     g = dritto | destra | sinistra | u_destra | u_sinistra (torna indietro di fianco). La U è una composta già pronta: rampa, pianerottolo, rampa.
   - botola (0.8.20.3): il buco nel soffitto w × l con la scala retrattile (una scaletta ripida attaccata al coperchio, che scende
     dal lato dietro della botola verso chi sale); serve di solito per il sottotetto. Niente ringhiera intorno al buco.
   - gradini (0.8.20.10): pochi gradini a scelta (n, alzata alz, pedata ped) e, se pl > 0, il pianerottolo in cima profondo pl; non arriva al
     piano di sopra (niente buco): un dislivello in casa, i gradini dell'ingresso, una pedana. Alta n × alz.
   0.8.28.2: i gradini possono essere a mezzaluna o a quarto di cerchio (forma, vedi sotto), e ogni scala sceglie la sua ringhiera (rg).
   Tutte le scale (tranne la botola) possono avere il numero di gradini scelto (n); senza, si calcola dall'altezza.
   Le misure mancanti si calcolano dall'altezza da salire: alzata di circa 17,5 cm e pedata di 27 cm (2a + p ≈ 62 cm, la regola di Blondel).
   I gradini sono «pieni» (scala in muratura) per dritta ed elle, lastre sospese intorno al palo per la chiocciola. */
import * as G from "./geometria.js";
import { inPianta, nelMobile } from "./arreda.js";
import { t, fnum } from "../core.js";

export const TIPI_SCALA = () => [["dritta", "▮", t("Dritta", "Straight")], ["elle", "⌐", t("A L", "L-shaped")], ["u", "⊔", t("A U", "U-shaped")], ["chiocciola", "◌", t("A chiocciola", "Spiral")], ["composta", "✎", t("Su misura", "Custom")], ["gradini", "▤", t("Gradini", "Steps")], ["botola", "⊡", t("Botola", "Hatch")]];
/** la scala sale al piano di sopra (e lì apre il buco)? I «gradini» no */
export const saleSu = sc => sc?.tipo !== "gradini";
/** dove si va dopo un pianerottolo: [chiave, icona, nome] */
export const GIRI = () => [["dritto", "⬆", t("Dritto", "Straight on")], ["destra", "↱", t("A destra", "Right")], ["sinistra", "↰", t("A sinistra", "Left")],
  ["u_destra", "⮎", t("Indietro a destra", "Back on the right")], ["u_sinistra", "⮌", t("Indietro a sinistra", "Back on the left")]];
const GK = ["dritto", "destra", "sinistra", "u_destra", "u_sinistra"];
/** i pezzi di una scala su misura, puliti (al massimo 8, almeno una rampa) */
export function pezziPuliti(L, w, corsa) {
  const P = (Array.isArray(L) ? L : []).slice(0, 8).filter(x => x && (x.t === "r" || x.t === "p"))
    .map(x => x.t === "r" ? { t: "r", l: num(x.l, 1.5, .3, 12) } : { t: "p", l: num(x.l, w, .3, 6), g: GK.includes(x.g) ? x.g : "dritto" });
  if (P.some(x => x.t === "r")) return P;
  const m = Math.round(corsa / 2 * 20) / 20; return [{ t: "r", l: m }, { t: "p", l: w, g: "u_destra" }, { t: "r", l: m }];
}
export const MAT_SCALA = () => [["pietra", t("Pietra", "Stone")], ["legno", t("Legno", "Wood")], ["metallo", t("Metallo", "Metal")],
  /* 0.8.24.4: gli stessi pavimenti delle stanze, sulla pedata (scale, gradini e pianerottolo) */
  ["cotto", t("Cotto", "Terracotta")], ["piastrella", t("Piastrelle", "Tiles")], ["marmo", t("Marmo", "Marble")], ["lastre", t("Lastre di pietra", "Stone slabs")], ["parquet", t("Parquet", "Parquet")], ["parquet_scuro", t("Parquet scuro", "Dark parquet")]];
/** la pedata con la texture di un pavimento (modello.js → texPavimento) */
export const TEX_SCALA = { cotto: "cotto", piastrella: "piastrella", marmo: "marmo", lastre: "pietra", parquet: "legno_chiaro", parquet_scuro: "legno_scuro" };
/** il materiale di una scala: quello scelto o quello di partenza del tipo */
export const matScala = (sc, tipo) => MAT_SCALA().some(([k]) => k === sc?.mat) && !(tipo === "botola" && !["legno", "metallo"].includes(sc.mat)) ? sc.mat : tipo === "chiocciola" ? "metallo" : tipo === "botola" ? "legno" : "pietra";
/* 0.8.28.2: la ringhiera della scala (sc.rg = { l, t, c, buco }), a scelta toccando la scala:
   l = lato, guardando chi sale (nessuna, sinistra, destra, tutte e due); lungo un muro non si disegna mai;
   t = tipo (solo corrimano, ringhiera a bacchette, vetro, muretto: gli stessi dei parapetti dei terrazzi); c = colore (come parC dei terrazzi);
   buco = la ringhiera intorno al buco al piano di sopra (stesso tipo e colore). Di partenza come prima: le scale col corrimano sui due lati
   e il buco protetto, i gradini senza. La chiocciola ha solo il corrimano a elica (sì/no: l = "no" lo toglie). */
export const RG_LATI = () => [["no", t("Nessuna", "None")], ["sx", t("Sinistra", "Left")], ["dx", t("Destra", "Right")], ["due", t("Tutte e due", "Both")]];
export const RG_TIPI = () => [["corrimano", t("Solo corrimano", "Handrail only")], ["ringhiera", t("A bacchette", "Balusters")], ["vetro", t("Vetro", "Glass")], ["muretto", t("Muretto", "Low wall")]];
export const RG_COL = () => [["nero", t("Nera", "Black")], ["grigio", t("Grigia", "Grey")], ["bianco", t("Bianca", "White")], ["legno", t("Legno", "Wood")], ["verde", t("Verde", "Green")]];   // 0.8.39: verde
/** la ringhiera scelta per la scala sc (con i valori di partenza) */
export function ringDi(sc) {
  const r = sc?.rg && typeof sc.rg === "object" ? sc.rg : {}, gr = sc?.tipo === "gradini", has = (L, v) => L().some(([k]) => k === v);
  return { l: has(RG_LATI, r.l) ? r.l : gr ? "no" : "due", t: has(RG_TIPI, r.t) ? r.t : "corrimano", c: has(RG_COL, r.c) ? r.c : "nero", buco: r.buco !== false && !gr && sc?.tipo !== "botola" };
}
/** 0.8.28.2: la forma dei «gradini» (sc.forma): dritti, a mezzaluna (semicerchi uno sull'altro), a quarto di cerchio (per un angolo) */
export const FORME_GRADINI = () => [["dritti", "▤", t("Dritti", "Straight")], ["mezzaluna", "◓", t("A mezzaluna", "Half-moon")], ["quarto", "◔", t("A quarto di cerchio", "Quarter circle")]];
const ALZ = .175, PED = .27, CUT = 1.2, RI = .07;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d, a, b) => { const x = +v; return Number.isFinite(x) && x >= a && x <= b ? x : d; };

/** quanti gradini (alzate) per salire h metri */
export const nGradini = h => cl(Math.round(h / ALZ), 3, 30);
/** il numero di gradini scelto a mano (sc.n), se c'è */
const nScelto = (sc, a, b) => { const n = Math.round(+sc.n); return Number.isFinite(n) && n >= a && n <= b ? n : null; };
/** le misure della scala, con quelle mancanti calcolate dall'altezza h */
export function misure(sc, h) {
  const tipo = ["dritta", "elle", "u", "chiocciola", "composta", "gradini", "botola"].includes(sc.tipo) ? sc.tipo : "dritta";
  if (tipo === "botola") { const w = num(sc.w, .7, .5, 1.5), l = num(sc.l, 1.2, .6, 2.5), n = cl(Math.round(h / .26), 4, 20); return { tipo, n, h, w, l, run: h * .42, lw: Math.min(w - .1, .5) }; }
  if (tipo === "gradini") {
    const n = nScelto(sc, 1, 20) ?? 3, alz = num(sc.alz, .17, .05, .3), ped = num(sc.ped, .3, .15, 1), pl = num(sc.pl, 0, 0, 8), w = num(sc.w, 1, .4, 8);
    const fg = ["mezzaluna", "quarto"].includes(sc.forma) ? sc.forma : "dritti";
    if (fg !== "dritti") {
      /* gradini curvi: w = il diametro del gradino più basso (a quarto di cerchio: il raggio); ognuno rientra di una pedata.
         Con il pianerottolo in cima c'è il mezzo cerchio (o il quarto) pieno, di raggio pl, e i gradini gli girano intorno */
      let R, rTop, pedC = ped;
      if (pl > 0) { rTop = cl(pl, .2, 8); R = rTop + (n - 1) * ped; }
      else { R = fg === "quarto" ? w : w / 2; if (n > 1) pedC = Math.min(ped, (R - .12) / (n - 1)); pedC = Math.max(pedC, .02); rTop = R - (n - 1) * pedC; }
      return { tipo, forma: fg, n, h: n * alz, w, alz, ped, pedC, pl, R, rTop, l: R, bw: fg === "quarto" ? R : 2 * R };
    }
    return { tipo, forma: fg, n, h: n * alz, w, alz, ped, pl, l: pl > 0 ? (n - 1) * ped + pl : n * ped };
  }
  const n = nScelto(sc, 2, 40) ?? nGradini(h), corsa = (n - 1) * PED;
  const w = num(sc.w, tipo === "chiocciola" ? .7 : .9, .5, 3), gap = num(sc.gap, .1, 0, 1.5);
  if (tipo === "u") { const m = Math.round(corsa / 2 * 20) / 20, l = num(sc.l, m, .5, 10), l2 = num(sc.l2, m, .5, 10), verso = (sc.verso ?? 1) >= 0 ? 1 : -1;
    return dimensioni({ tipo, n, h, w, gap, l, l2, verso, pezzi: [{ t: "r", l }, { t: "p", l: w, g: verso > 0 ? "u_destra" : "u_sinistra" }, { t: "r", l: l2 }] }); }
  if (tipo === "composta") return dimensioni({ tipo, n, h, w, gap, pezzi: pezziPuliti(sc.pezzi, w, corsa) });
  if (tipo === "chiocciola") { const r = num(sc.r, .8, .5, 2); return { tipo, n, h, w: r * 2, r, verso: (sc.verso ?? 1) >= 0 ? 1 : -1 }; }
  if (tipo === "elle") return { tipo, n, h, w, l: num(sc.l, Math.round(corsa * .6 * 20) / 20, .5, 10), l2: num(sc.l2, Math.round(corsa * .4 * 20) / 20, .3, 10), verso: (sc.verso ?? 1) >= 0 ? 1 : -1 };
  return { tipo, n, h, w, l: num(sc.l, Math.round(n * PED * 20) / 20, .6, 12) };
}
/** quanto è grande l'ingombro (larghezza lungo x e profondità lungo la salita, prima della rotazione) */
export function ingombro(x) { return x.tipo === "gradini" ? [x.bw ?? x.w, x.l] : x.tipo === "botola" ? [x.w, 2 * Math.max(x.l / 2, x.l / 2 - .06 + x.run)] : x.pezzi ? [x.bx, x.bz] : x.tipo === "chiocciola" ? [2 * x.r, 2 * x.r] : x.tipo === "elle" ? [x.w + x.l2, x.l + x.w] : [x.w, x.l]; }

/* ---------- scale a pezzi (u e su misura): una «tartaruga» che parte in basso e sale verso l'alto della pianta ---------- */
const destraDi = u => [-u[1], u[0]], sinistraDi = u => [u[1], -u[0]];
/** i pezzi messi in fila, prima della rotazione e senza centrare: rettangoli { r: [x0,y0,x1,y1], tipo, u, p, l, k } */
function percorso(x) {
  let p = [0, 0], u = [0, -1]; const out = [], w = x.w, gap = x.gap;
  const rett = (p, u, d, a, b) => { const r = destraDi(u), Q = [G.add(p, G.mul(r, a)), G.add(p, G.mul(r, b)), G.add(G.add(p, G.mul(r, b)), G.mul(u, d)), G.add(G.add(p, G.mul(r, a)), G.mul(u, d))];
    const B = G.riquadro(Q); return [B.x0, B.y0, B.x1, B.y1]; };
  for (const z of x.pezzi) {
    if (z.t === "r") { out.push({ tipo: "r", r: rett(p, u, z.l, -w / 2, w / 2), p: [...p], u: [...u], l: z.l }); p = G.add(p, G.mul(u, z.l)); continue; }
    const g = z.g, d = g === "dritto" || g.startsWith("u_") ? z.l : Math.max(z.l, w);
    if (g === "dritto") { out.push({ tipo: "p", r: rett(p, u, d, -w / 2, w / 2), p: [...p], u: [...u], l: d }); p = G.add(p, G.mul(u, d)); }
    else if (g === "destra" || g === "sinistra") {
      out.push({ tipo: "p", r: rett(p, u, d, -w / 2, w / 2), p: [...p], u: [...u], l: d, c: G.add(p, G.mul(u, d / 2)) });
      const n = g === "destra" ? destraDi(u) : sinistraDi(u); p = G.add(G.add(p, G.mul(u, d / 2)), G.mul(n, w / 2)); u = n;
    } else {
      const s = g === "u_destra" ? 1 : -1, a = s > 0 ? -w / 2 : -(w / 2 + gap + w), b = s > 0 ? w / 2 + gap + w : w / 2;
      out.push({ tipo: "p", r: rett(p, u, d, a, b), p: [...p], u: [...u], l: d, c: G.add(G.add(p, G.mul(u, d / 2)), G.mul(destraDi(u), s * (w + gap) / 2)) });
      p = G.add(p, G.mul(destraDi(u), s * (w + gap))); u = G.mul(u, -1);
    }
  }
  return { pezzi: out, fine: p, u };
}
/** l'ingombro (bx × bz) e il centro di una scala a pezzi */
function dimensioni(x) {
  const P = percorso(x), xs = P.pezzi.flatMap(z => [z.r[0], z.r[2]]), ys = P.pezzi.flatMap(z => [z.r[1], z.r[3]]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { ...x, bx: x1 - x0, bz: y1 - y0, c0: [(x0 + x1) / 2, (y0 + y1) / 2] };
}
/** la forma di una scala a pezzi (stessa uscita di forma()) */
function formaPezzi(sc, x, alz, P) {
  const W = percorso(x), C = x.c0, Q = q => P(q[0] - C[0], q[1] - C[1]), out = { gradini: [] }, w = x.w;
  /* i gradini: un livello per ogni pianerottolo, il resto diviso tra le rampe secondo la loro lunghezza (almeno uno ciascuna) */
  const R = W.pezzi.filter(z => z.tipo === "r"), np = W.pezzi.length - R.length, T = Math.max(R.length, x.n - np), tot = R.reduce((s, z) => s + z.l, 0);
  R.forEach(z => { z.k = Math.max(1, Math.round(T * z.l / tot)); });
  let diff = T - R.reduce((s, z) => s + z.k, 0);
  while (diff) { const z = diff > 0 ? R.reduce((a, b) => b.l / b.k > a.l / a.k ? b : a) : R.filter(z => z.k > 1).reduce((a, b) => b.l / b.k < a.l / a.k ? b : a, R.find(z => z.k > 1)); if (!z) break; z.k += Math.sign(diff); diff -= Math.sign(diff); }
  let c = 0, ped = Infinity; const linea = [];
  for (const z of W.pezzi) {
    if (z.tipo === "r") {
      const s = z.l / z.k, r = destraDi(z.u), A = G.mul(r, -w / 2), B = G.mul(r, w / 2); ped = Math.min(ped, s);
      for (let j = 0; j < z.k; j++) {
        const n0 = G.add(z.p, G.mul(z.u, j * s)), n1 = G.add(z.p, G.mul(z.u, (j + 1) * s)), q = [G.add(n0, A), G.add(n0, B), G.add(n1, B), G.add(n1, A)].map(Q);
        out.gradini.push({ pts: q, y0: 0, y1: (c + j + 1) * alz, bordo: [q[3], q[2]] });
      }
      c += z.k; linea.push(Q(G.add(z.p, G.mul(z.u, linea.length ? 0 : .12))), Q(G.add(z.p, G.mul(z.u, z.l))));
    } else {
      const [x0, y0, x1, y1] = z.r; out.gradini.push({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(Q), y0: 0, y1: (c + 1) * alz, ripiano: true }); c++;
      linea.push(Q(z.c || G.add(z.p, G.mul(z.u, z.l / 2))));
    }
  }
  /* l'arrivo: il bordo davanti all'ultimo pezzo */
  const ult = W.pezzi[W.pezzi.length - 1], r = destraDi(W.u);
  out.arrivo = [Q(G.add(W.fine, G.mul(r, -w / 2))), Q(G.add(W.fine, G.mul(r, w / 2)))];
  if (ult.tipo === "r") { const L = linea[linea.length - 1], pr = linea[linea.length - 2]; linea[linea.length - 1] = G.add(L, G.mul(G.norm(G.sub(pr, L)), .12)); }
  out.linea = linea.filter((q, i) => i === 0 || G.dist(q, linea[i - 1]) > .01);
  /* l'ingombro: l'unione dei rettangoli (sono tutti dritti prima della rotazione) */
  const xs = [...new Set(W.pezzi.flatMap(z => [z.r[0], z.r[2]]).map(v => +v.toFixed(4)))].sort((a, b) => a - b), ys = [...new Set(W.pezzi.flatMap(z => [z.r[1], z.r[3]]).map(v => +v.toFixed(4)))].sort((a, b) => a - b);
  const celle = [];
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) { const m = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    if (W.pezzi.some(z => m[0] > z.r[0] && m[0] < z.r[2] && m[1] > z.r[1] && m[1] < z.r[3])) celle.push([i, j]); }
  const K = G.contornoCelle(celle) || [[0, 0], [xs.length - 1, 0], [xs.length - 1, ys.length - 1], [0, ys.length - 1]];
  out.pts = K.map(([i, j]) => Q([xs[i], ys[j]]));
  out.pedata = ped === Infinity ? .27 : ped;
  return out;
}

/**
 * La forma della scala sc nella pianta, per salire h metri:
 * { x (misure), pts (ingombro), gradini: [{ pts, y0, y1 }], palo: { c, r } | null, linea (il percorso di chi sale, per la freccia),
 *   arrivo: [a, b] (il bordo dove si arriva), alzata, pedata }
 */
export function forma(sc, h) {
  const x = misure(sc, h), P = (u, v) => G.pulito(inPianta(sc, u, v)), alz = x.h / x.n, out = { x, gradini: [], palo: null, alzata: alz };
  if (x.pezzi) return { ...out, ...formaPezzi(sc, x, alz, P) };
  if (x.tipo === "botola") {
    /* la botola: il buco l × w; la scaletta parte dal lato dietro (lz = l/2) in alto e scende verso chi sale, inclinata di circa 67° */
    const w2 = x.w / 2, l2 = x.l / 2, vt = l2 - .06, vf = vt + x.run, lw = x.lw / 2, vy = y => vf - (vf - vt) * y / h;
    out.pts = [[-w2, -l2], [w2, -l2], [w2, l2], [-w2, l2]].map(q => P(...q));
    out.scaletta = [[-lw, vt], [lw, vt], [lw, vf], [-lw, vf]].map(q => P(...q));
    out.pioli = Array.from({ length: x.n - 1 }, (_, i) => { const y = (i + 1) * alz, v = vy(y); return { a: P(-lw, v), b: P(lw, v), y }; });
    out.montanti = [-lw, lw].map(u => ({ a: P(u, vf), b: P(u, vt) }));
    out.coperchio = { a: P(-w2, vt - .05), b: P(w2, vt - .05), giu: P(0, vt + .2) };   // dietro la scaletta, come il coperchio a cui è attaccata
    out.linea = [P(0, vf - .05), P(0, -l2 + .15)]; out.arrivo = [P(-w2, -l2), P(w2, -l2)]; out.pedata = x.run / x.n;
    return out;
  }
  if (x.tipo === "gradini" && x.forma !== "dritti") {
    /* 0.8.28.2 gradini curvi: il centro sta sul lato dietro (mezzaluna: a metà; quarto: nell'angolo dietro a sinistra), i semicerchi (o i quarti)
       si aprono verso chi sale; ogni gradino è un prisma curvo (32 o 16 lati sull'arco) appoggiato su quello sotto */
    const q = x.forma === "quarto", l2 = x.l / 2, c = q ? [-l2, -l2] : [0, -l2], a1 = q ? Math.PI / 2 : Math.PI, N = q ? 16 : 32;
    const arco = r => Array.from({ length: N + 1 }, (_, k) => { const th = a1 * k / N; return [c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]; });
    const raggio = i => x.pl > 0 ? x.rTop + (x.n - 1 - i) * x.ped : x.R - i * x.pedC;
    for (let i = 0; i < x.n; i++) {
      const r = raggio(i), A = arco(r), pts = (q ? [...A, c] : A).map(p => P(...p));
      out.gradini.push({ pts, y0: i * alz, y1: (i + 1) * alz, r, bordo: A.map(p => P(...p)), curvo: true });
    }
    out.pts = (q ? [...arco(x.R), c] : arco(x.R)).map(p => P(...p));
    out.centro = P(...c); out.archi = [0, a1].map(th => P(c[0] + Math.cos(th), c[1] + Math.sin(th)));   // le due estremità dritte (destra, sinistra di chi sale)
    const d = q ? [Math.SQRT1_2, Math.SQRT1_2] : [0, 1], lungoD = r => P(c[0] + d[0] * r, c[1] + d[1] * r);
    out.linea = [lungoD(x.R - .08), lungoD(Math.max(x.rTop * .45, .05))];
    out.arrivo = q ? [P(...c), lungoD(Math.min(.2, x.rTop))] : [P(-x.rTop, -l2), P(x.rTop, -l2)]; out.pedata = x.pl > 0 ? x.ped : x.pedC;
  } else if (x.tipo === "gradini") {
    /* dal basso della pianta (lz = l/2) verso l'alto: i gradini e, in cima, il pianerottolo (alto quanto l'ultimo gradino) */
    const w2 = x.w / 2, l2 = x.l / 2, k = x.pl > 0 ? x.n - 1 : x.n;
    for (let i = 0; i < k; i++) { const q = [[-w2, l2 - i * x.ped], [w2, l2 - i * x.ped], [w2, l2 - (i + 1) * x.ped], [-w2, l2 - (i + 1) * x.ped]].map(q => P(...q)); out.gradini.push({ pts: q, y0: 0, y1: (i + 1) * alz, bordo: [q[3], q[2]] }); }
    if (x.pl > 0) { const z0 = l2 - k * x.ped; out.gradini.push({ pts: [[-w2, z0], [w2, z0], [w2, -l2], [-w2, -l2]].map(q => P(...q)), y0: 0, y1: x.n * alz, ripiano: true, bordo: k ? null : [P(-w2, z0), P(w2, z0)] }); }
    out.pts = [[-w2, -l2], [w2, -l2], [w2, l2], [-w2, l2]].map(q => P(...q));
    out.linea = [P(0, l2 - .08), P(0, x.pl > 0 ? l2 - k * x.ped - Math.min(.3, x.pl / 2) : -l2 + .08)]; out.arrivo = [P(-w2, -l2), P(w2, -l2)]; out.pedata = x.ped;
  } else if (x.tipo === "dritta") {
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
  if (F.x.tipo === "botola") return { ok: true };
  if (F.x.tipo === "gradini") return F.alzata > .19 ? { ok: false, msg: t(`Gradini alti ${fnum(F.alzata * 100, 1)} cm: scomodi (meglio al massimo 17–18 cm).`, `Steps ${fnum(F.alzata * 100, 1)} cm high: uncomfortable (better 17–18 cm at most).`) } : { ok: true };
  const a = F.alzata, p = F.pedata, sp = F.x.tipo === "chiocciola", b = 2 * a + p;
  if (a > (sp ? .21 : .19)) return { ok: false, msg: t(`Gradini alti ${fnum(a * 100, 1)} cm: troppi pochi gradini per questa altezza.`, `Steps ${fnum(a * 100, 1)} cm high: too few steps for this height.`) };
  if (!sp && p < .22) return { ok: false, msg: t(`Pedata di ${fnum(p * 100, 0)} cm: la rampa è corta, allungala.`, `Tread of ${fnum(p * 100, 0)} cm: the flight is short, make it longer.`) };
  if (!sp && (b < .58 || b > .68)) return { ok: false, msg: t(`Passo poco comodo (2 alzate + 1 pedata = ${fnum(b * 100, 0)} cm, meglio tra 60 e 66).`, `Uncomfortable stride (2 risers + 1 tread = ${fnum(b * 100, 0)} cm, better between 60 and 66).`) };
  return { ok: true };
}

/** il numero di gradini scelto a mano per i «gradini» (1–20), o null */
export const nManoGradini = sc => { const n = Math.round(+sc?.n); return Number.isFinite(n) && n >= 1 && n <= 20 ? n : null; };
/**
 * Casa rialzata (0.8.25): i «gradini» partono da terra e arrivano al pavimento? Di partenza sì se sono fuori dalle stanze al chiuso e senza
 * un numero scelto a mano; 0.8.28.2: sc.terra = true sempre (anche col numero scelto: l'alzata la dà il rialzo), false mai.
 */
export function daTerraScala(sc, P) {
  if (sc?.tipo !== "gradini" || sc.terra === false) return false;
  if (sc.terra === true) return true;
  return !nManoGradini(sc) && !(P?.stanze || []).some(s => !s.fuori && Array.isArray(s.pts) && s.pts.length >= 3 && G.dentro([+sc.x, +sc.y], s.pts));
}
/** le scale del piano che si sanno disegnare */
export const scaleDi = P => (Array.isArray(P?.scale) ? P.scale : []).filter(s => s && Number.isFinite(+s.x) && Number.isFinite(+s.y)).map(s => ({ ...s, x: +s.x, y: +s.y }));
/** la scala sotto il punto p */
export function scalaSotto(L, p, h) { for (let i = L.length - 1; i >= 0; i--) { const F = forma(L[i], h); if (G.dentro(p, F.pts) || (F.scaletta && G.dentro(p, F.scaletta))) return L[i]; } return null; }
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
  if (F.x.tipo === "botola") {
    /* la botola: il buco (sopra la testa: tratteggiato al piano di sotto), la scaletta con i pioli e la scritta */
    out.push(`<path class="c3scf ${giu ? "" : "bt"}" d="M${F.pts.map(p => XY(f, p)).join("L")}Z"/>`);
    if (!giu) {
      out.push(`<path class="c3scg" d="${F.montanti.map(m => `M${XY(f, m.a)}L${XY(f, m.b)}`).join("")}"/>`);
      const pi = F.pioli.filter(q => q.y <= CUT).map(q => `M${XY(f, q.a)}L${XY(f, q.b)}`).join(""), ps = F.pioli.filter(q => q.y > CUT).map(q => `M${XY(f, q.a)}L${XY(f, q.b)}`).join("");
      if (pi) out.push(`<path class="c3scg" d="${pi}"/>`); if (ps) out.push(`<path class="c3scg tr" d="${ps}"/>`);
    }
    out.push(freccia(f, giu ? [...F.linea].reverse() : F.linea));
    if (testo) { const q = f(G.lerp(F.pts[0], F.pts[2], .5)); out.push(`<text class="c3sct" x="${q[0].toFixed(1)}" y="${(q[1] + 4).toFixed(1)}" text-anchor="middle">${t("BOTOLA", "HATCH")}</text>`); }
    return `<g class="c3sc bot ${giu ? "giu" : ""} ${cls}">${out.join("")}</g>`;
  }
  out.push(`<path class="c3scf" d="M${F.pts.map(p => XY(f, p)).join("L")}Z"/>`);
  if (F.palo) { const c = f(F.palo.c), k = G.dist(f(F.palo.c), f(G.add(F.palo.c, [F.palo.r, 0]))); out.push(`<circle class="c3scp" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${Math.max(2, k).toFixed(1)}"/>`); }
  let pieni = "", sopra = "";
  for (const g of F.gradini) {
    if (g.ripiano) continue;
    if (!g.bordo) continue;
    const L = `M${g.bordo.map(p => XY(f, p)).join("L")}`;   // il bordo di arrivo del gradino (curvo per i gradini a mezzaluna)
    if (giu || g.y1 > CUT) sopra += L; else pieni += L;
  }
  if (pieni) out.push(`<path class="c3scg" d="${pieni}"/>`);
  if (sopra) out.push(`<path class="c3scg tr" d="${sopra}"/>`);
  out.push(freccia(f, giu ? [...F.linea].reverse() : F.linea));
  if (testo) { const q = f(lungo(giu ? [...F.linea].reverse() : F.linea, .5)); out.push(`<text class="c3sct" x="${q[0].toFixed(1)}" y="${(q[1] + 4).toFixed(1)}" text-anchor="middle">${giu ? t("GIÙ", "DOWN") : F.x.tipo === "gradini" ? "+" + fnum(F.x.h * 100, 0) : t("SU", "UP")}</text>`); }
  return `<g class="c3sc ${giu ? "giu" : ""} ${F.x.tipo === "gradini" ? "grd" : ""} ${cls}">${out.join("")}</g>`;
}
