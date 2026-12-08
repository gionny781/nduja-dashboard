/* 'Nduja Dashboard — 🧪 Casa 3D (0.8.20.3): i lucernari, le finestre nel tetto del sottotetto (solo conti e disegni 2D, niente three.js).
   Un lucernario: piani[f].lucernari = [{ id, x, y (centro, in metri), w (larghezza, 78 cm), l (lunghezza lungo la falda, 118 cm), ent }].
   Non si gira a mano: sta sempre lungo la falda (la direzione in cui il soffitto sale nel punto dove lo metti). Il lato «l» è misurato sul
   tetto, quindi nella pianta si vede più corto (l × coseno della pendenza).
   ent = il sensore della finestra (binary_sensor porta/finestra) o il motore (cover, per esempio i Velux): quando è aperto nella pianta
   diventa arancione e nel 3D il vetro si alza. */
import { S, isOn, attr } from "../core.js";
import * as G from "./geometria.js";

export const W0 = .78, L0 = 1.18;
const num = (v, a, b, d) => Number.isFinite(+v) && +v >= a && +v <= b ? +v : d;
/** i lucernari del piano, con le misure sistemate */
export const lucernariDi = P => (P?.lucernari || []).map(l => ({ ...l, x: +l.x, y: +l.y, w: num(l.w, .3, 3, W0), l: num(l.l, .3, 4, L0) }));

/** la direzione in cui sale la falda nel punto p: { u: [x, y] (in pianta, verso il colmo), k (pendenza: metri in su per metro in pianta) } */
export function dirFalda(sof, p) {
  const e = .08, hx = (sof.h([p[0] + e, p[1]]) - sof.h([p[0] - e, p[1]])) / (2 * e), hy = (sof.h([p[0], p[1] + e]) - sof.h([p[0], p[1] - e])) / (2 * e), k = Math.hypot(hx, hy);
  return k < .02 ? { u: [0, -1], k: 0 } : { u: [hx / k, hy / k], k };
}
/** dove sta il lucernario: { c, u, n (di traverso), k, hc (altezza del soffitto al centro), pts (i 4 angoli in pianta) } */
export function posto(l, sof) {
  const c = [l.x, l.y], { u, k } = sof ? dirFalda(sof, c) : { u: [0, -1], k: 0 }, n = [-u[1], u[0]], lp = l.l / Math.sqrt(1 + k * k);
  const P = (a, b) => G.add(c, G.add(G.mul(u, a * lp / 2), G.mul(n, b * l.w / 2)));
  return { c, u, n, k, hc: sof ? sof.h(c) : null, lp, pts: [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)] };
}
/** quanto è aperto (0 … 1) secondo il sensore o il motore collegato */
export function apertura(l) {
  const e = l.ent; if (!e || !S[e]) return 0;
  if (e.startsWith("cover.")) { const p = attr(e, "current_position"); return Number.isFinite(+p) ? Math.max(0, Math.min(1, +p / 100)) : isOn(e) ? 1 : 0; }
  return isOn(e) ? 1 : 0;
}
/** il lucernario sotto il punto p (marg = quanto si allarga per il dito), o null */
export function lucernarioSotto(P, sof, p, marg = 0) {
  for (const l of lucernariDi(P).reverse()) { const x = posto(l, sof), q = G.sub(p, x.c), a = Math.abs(G.dot(q, x.u)), b = Math.abs(G.dot(q, x.n));
    if (a <= x.lp / 2 + marg && b <= l.w / 2 + marg) return l; }
  return null;
}
/** il lucernario nella pianta (SVG in pixel): il telaio, il vetro e la freccia verso il colmo; X = da metri a schermo */
export function pianta(l, sof, X, cls = "") {
  const x = posto(l, sof), P = q => { const s = X(q); return s[0].toFixed(1) + " " + s[1].toFixed(1); }, ap = apertura(l) > .02;
  const dentro = x.pts.map(q => G.lerp(q, x.c, .22)), a = G.add(x.c, G.mul(x.u, -x.lp * .2)), b = G.add(x.c, G.mul(x.u, x.lp * .22)), f1 = G.add(b, G.add(G.mul(x.u, -.12), G.mul(x.n, .08))), f2 = G.add(b, G.add(G.mul(x.u, -.12), G.mul(x.n, -.08)));
  return `<g class="c3luc ${ap ? "aperta" : ""} ${cls}" data-luc="${l.id}"><path class="tl" d="M${x.pts.map(P).join("L")}Z"/><path class="vt" d="M${dentro.map(P).join("L")}Z"/>
    ${x.k > 0 ? `<path class="fr" d="M${P(a)}L${P(b)}M${P(f1)}L${P(b)}L${P(f2)}"/>` : ""}</g>`;
}
