/* 'Nduja Dashboard — 🧪 Casa 3D: i conti sulla pianta (solo matematica, niente pagina).
   Tutte le misure sono in metri; x verso destra, y verso il basso (come lo schermo).
   Le stanze sono poligoni disegnati lungo la mezzeria dei muri: due stanze vicine condividono lo stesso lato.
   I muri si ricavano da soli dai lati delle stanze: un lato (o un pezzo di lato) in comune con un'altra stanza è un muro interno,
   il resto è muro esterno; in più ci sono i muri disegnati a mano. Le porte e le finestre sono punti che si agganciano al muro più vicino. */

export const EPS = 1e-9;
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = a => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = a => { const l = len(a); return l < EPS ? [0, 0] : [a[0] / l, a[1] / l]; };
export const perp = a => [-a[1], a[0]];
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const round = (v, p = .001) => Math.round(v / p) * p;
/** punto arrotondato al millimetro (per salvare numeri puliti) */
export const pulito = p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

/** area con segno (formula di Gauss): positiva o negativa secondo il verso in cui è disegnato */
export function areaSegno(P) { let s = 0; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
export const area = P => Math.abs(areaSegno(P));
export const perimetro = P => P.reduce((s, p, i) => s + dist(p, P[(i + 1) % P.length]), 0);
/** i lati del poligono: [a, b, i] */
export const lati = P => P.map((p, i) => [p, P[(i + 1) % P.length], i]);
export function riquadro(L) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of L) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { x0, y0, x1, y1 };
}
/** il punto sta dentro il poligono? */
export function dentro(p, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/** distanza di p dal segmento a-b: { d, t (0…1 lungo il segmento), q (il punto più vicino) } */
export function suSegmento(p, a, b) {
  const v = sub(b, a), l2 = dot(v, v);
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), v) / l2)), q = add(a, mul(v, t));
  return { d: dist(p, q), t, q };
}
/** intersezione delle rette p+t·u e q+s·v (null se parallele) */
export function incrocio(p, u, q, v) {
  const c = cross(u, v); if (Math.abs(c) < 1e-9) return null;
  const t = cross(sub(q, p), v) / c; return add(p, mul(u, t));
}
/** i lati si incrociano tra loro? (una stanza disegnata a «farfalla» non va) */
export function siIncrocia(P) {
  const n = P.length; if (n < 4) return false;
  const tocca = (a, b, c, d) => { const r = sub(b, a), s = sub(d, c), k = cross(r, s); if (Math.abs(k) < EPS) return false;
    const t = cross(sub(c, a), s) / k, u = cross(sub(c, a), r) / k; return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6; };
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (tocca(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return true; }
  return false;
}
/** toglie i punti doppi e quelli in mezzo a un lato dritto */
export function semplifica(P, tol = .005) {
  let Q = P.filter((p, i) => dist(p, P[(i + 1) % P.length]) > tol);
  let cambiato = true;
  while (cambiato && Q.length > 3) {
    cambiato = false;
    for (let i = 0; i < Q.length; i++) {
      const a = Q[(i + Q.length - 1) % Q.length], b = Q[i], c = Q[(i + 1) % Q.length];
      if (Math.abs(cross(sub(b, a), sub(c, b))) / Math.max(EPS, dist(a, c)) < tol) { Q.splice(i, 1); cambiato = true; break; }
    }
  }
  return Q;
}

/* ---------- il punto per il nome della stanza: il più lontano dai muri (anche nelle stanze a L) ---------- */
/** quanto spazio c'è intorno al punto p dentro il poligono (la distanza dal lato più vicino) */
export const spazioIntorno = (p, P) => { let m = Infinity; for (const [a, b] of lati(P)) m = Math.min(m, suSegmento(p, a, b).d); return m; };
/** il baricentro dell'area */
export function baricentro(P) {
  const A = areaSegno(P); if (Math.abs(A) < 1e-9) { const B = riquadro(P); return [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2]; }
  let x = 0, y = 0; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n], k = a[0] * b[1] - b[0] * a[1]; x += (a[0] + b[0]) * k; y += (a[1] + b[1]) * k; }
  return [x / (6 * A), y / (6 * A)];
}
/** dove scrivere il nome: un punto ben dentro la stanza (almeno l'85% dello spazio migliore), il più vicino al centro
    (così in un corridoio lungo il nome sta a metà e non in fondo, e in una stanza a L non cade nel vuoto) */
export function puntoEtichetta(P, buchi = null) {
  if (P.length < 3) return P[0] || [0, 0];
  if (!buchi?.length && BUCHI.has(P)) buchi = BUCHI.get(P);
  /* 0.8.29.3: con le zone dentro (l'aiuola nel piazzale) il nome va dove il piazzale c'è davvero, fuori dai buchi */
  const B = riquadro(P), dd = buchi?.length ? p => Math.min(spazioIntorno(p, P), ...buchi.map(h => dentro(p, h) ? -1 : spazioIntorno(p, h))) : p => spazioIntorno(p, P), C = baricentro(P);
  let top = 0; const cand = [];
  for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) {
    const p = [B.x0 + (B.x1 - B.x0) * i / 40, B.y0 + (B.y1 - B.y0) * j / 40]; if (!dentro(p, P)) continue;
    const d = dd(p); if (d < 0) continue; cand.push([p, d]); if (d > top) top = d;
  }
  if (!cand.length) return C;
  let best = null, bd = Infinity;
  for (const [p, d] of cand) if (d >= top * .85 - 1e-9) { const q = dist(p, C); if (q < bd) { bd = q; best = p; } }
  return best;
}

/* ---------- muri ----------
   Per ogni lato di ogni stanza cerco i lati delle altre stanze sulla stessa retta (paralleli, a meno di TOL) e che si sovrappongono:
   quei tratti sono muri interni (una volta sola, li disegna la stanza che viene prima), il resto del lato è muro esterno.
   Stanze all'aperto (0.8.20, s.fuori): tra una stanza e un terrazzo o un giardino c'è un muro esterno (lo disegna la stanza);
   i lati liberi di un terrazzo hanno il parapetto (sottile e basso, par = ringhiera | muretto | vetro), quelli di un giardino niente;
   tra due spazi all'aperto niente. */
const TOL = .03;
export const FUORI = ["terrazzo", "giardino"];
/** la stanza è all'aperto? "terrazzo" | "giardino" | null */
export const fuoriDi = s => FUORI.includes(s?.fuori) ? s.fuori : null;
/** la stanza è una veranda (0.8.20.10)? Chiusa e coperta (fa parte della casa e del tetto), ma i lati liberi sono vetrate */
export const verandaDi = s => !!s?.vetrata && !fuoriDi(s);
/* ---------- 0.8.29.3: 〰️ lati curvi delle zone all'aperto ----------
   stanza.curve = { "<indice del lato>": freccia in metri }: quanto il centro del lato si stacca dalla corda (positivo verso fuori, negativo
   verso dentro, al massimo metà del lato). Il lato diventa un arco di cerchio, campionato ogni ~15 cm (al massimo 48 punti per lato).
   Solo per le zone all'aperto; le stanze al chiuso restano a lati dritti. */
export const CURVA_MAX = 48;
/** la freccia del lato k (metri, 0 = dritto), già nei limiti */
export function curvaDi(s, k) {
  if (!fuoriDi(s) || !s.curve || typeof s.curve !== "object" || !Array.isArray(s.pts)) return 0;
  const v = +s.curve[k], n = s.pts.length; if (!Number.isFinite(v) || Math.abs(v) < .005 || k >= n) return 0;
  const L = dist(s.pts[k], s.pts[(k + 1) % n]); return Math.max(-L / 2, Math.min(L / 2, v));
}
/** i punti dell'arco dal vertice a al vertice b (b escluso) con freccia f verso «fuori» (normale esterna nf) */
export function arco(a, b, f, nf) {
  const L = dist(a, b); if (Math.abs(f) < .005 || L < .02) return [a];
  const h = Math.abs(f), d = mul(nf, Math.sign(f)), u = mul(sub(b, a), 1 / L), m = lerp(a, b, .5), R = (L * L / 4 + h * h) / (2 * h), c = sub(m, mul(d, R - h));
  const al = Math.asin(Math.min(1, L / 2 / R)), giro = h > L / 2 - 1e-9 ? Math.PI / 2 : al, arcoL = 2 * giro * R;
  const N = Math.max(2, Math.min(CURVA_MAX, Math.ceil(arcoL / .15))), out = [a];
  for (let i = 1; i < N; i++) { const th = -giro + 2 * giro * i / N; out.push(add(c, add(mul(d, R * Math.cos(th)), mul(u, R * Math.sin(th))))); }
  return out;
}
/** la normale verso fuori del lato a→b di un poligono girato col segno sg (areaSegno > 0 → 1) */
const fuoriLato = (a, b, sg) => mul(perp(norm(sub(b, a))), -sg);
const CURVI = new WeakMap();
/** il poligono «vero» della stanza, con gli archi al posto dei lati curvi (le stanze senza curve: i loro punti) */
export function puntiCurvi(s) {
  const P = s?.pts; if (!Array.isArray(P) || P.length < 3 || !fuoriDi(s) || !s.curve || !Object.keys(s.curve).length) return P || [];
  const c = CURVI.get(s), chiave = JSON.stringify([P, s.curve]); if (c?.k === chiave) return c.P;
  const sg = areaSegno(P) > 0 ? 1 : -1, out = [];
  for (const [a, b, k] of lati(P)) out.push(...arco(a, b, curvaDi(s, k), fuoriLato(a, b, sg)));
  CURVI.set(s, { k: chiave, P: out }); return out;
}
/** i pezzi dritti del lato k (uno solo se è dritto, tanti sull'arco): [[a, b]…] */
export function pezziLato(s, k) {
  const P = s.pts, n = P.length, a = P[k], b = P[(k + 1) % n], f = curvaDi(s, k); if (!f) return [[a, b]];
  const Q = [...arco(a, b, f, fuoriLato(a, b, areaSegno(P) > 0 ? 1 : -1)), b]; return Q.slice(0, -1).map((p, i) => [p, Q[i + 1]]);
}
/** il punto a metà dell'arco del lato k (dove sta il pallino 〰️ dell'editor) */
export function mezzoLato(s, k) {
  const P = s.pts, n = P.length, a = P[k], b = P[(k + 1) % n], f = curvaDi(s, k), m = lerp(a, b, .5);
  return f ? add(m, mul(fuoriLato(a, b, areaSegno(P) > 0 ? 1 : -1), f)) : m;
}
/** la freccia (metri, con segno) che fa passare l'arco del lato k per il punto p (la distanza di p dalla corda, verso fuori positiva) */
export function frecciaPer(s, k, p) {
  const P = s.pts, n = P.length, a = P[k], b = P[(k + 1) % n], L = dist(a, b), nf = fuoriLato(a, b, areaSegno(P) > 0 ? 1 : -1);
  return Math.max(-L / 2, Math.min(L / 2, dot(sub(p, lerp(a, b, .5)), nf)));
}

/* ---------- 0.8.29.3: 🌴 zone dentro zone ----------
   Una zona all'aperto disegnata tutta dentro un'altra (l'aiuola nel piazzale, il piazzale nel prato) «vince»: nel 3D la grande ha il buco,
   in pianta si disegna sopra, un tocco sceglie la più piccola. zoneDentro(stanze) = Map(id della zona grande → [contorni delle zone dirette dentro]).
   BUCHI ricorda per ogni contorno (quello di puntiCurvi) i buchi, così il nome della zona va fuori dall'aiuola anche dove si conosce solo la stanza. */
export const BUCHI = new WeakMap();
export function zoneDentro(stanze) {
  const R = (stanze || []).filter(s => fuoriDi(s) && Array.isArray(s.pts) && s.pts.length >= 3), PC = new Map(R.map(s => [s, puntiCurvi(s)])), A = new Map(R.map(s => [s, area(PC.get(s))]));
  const sta = (o, s) => o !== s && A.get(o) < A.get(s) - 1e-6 && PC.get(o).every(p => dentro(p, PC.get(s)) && spazioIntorno(p, PC.get(s)) > .005);
  const out = new Map();
  for (const s of R) { const L = R.filter(o => sta(o, s)), dir = L.filter(o => !L.some(q => q !== o && sta(o, q))).map(o => PC.get(o));
    if (dir.length) { out.set(s.id, dir); BUCHI.set(PC.get(s), dir); } else BUCHI.delete(PC.get(s)); }
  return out;
}

/** due contorni hanno un pezzo di superficie in comune (non solo un bordo che si tocca)? (0.8.51, #44) Taglio i lati di uno dove incontrano
    quelli dell'altro: se un pezzo passa dentro l'altro (più di 5 mm), si sovrappongono; se nessuno ci passa, possono solo essere uguali. */
export function sovrapposti(A, B) {
  const sta = (p, Q) => dentro(p, Q) && spazioIntorno(p, Q) > .005;
  const passa = (P, Q) => lati(P).some(([p, q]) => {
    const u = sub(q, p), T = [0, 1];
    for (const [c, d] of lati(Q)) { const v = sub(d, c), k = cross(u, v); if (Math.abs(k) < 1e-9) continue;
      const t = cross(sub(c, p), v) / k, w = cross(sub(c, p), u) / k; if (t > 0 && t < 1 && w >= -1e-9 && w <= 1 + 1e-9) T.push(t); }
    T.sort((x, y) => x - y);
    return T.some((t, i) => i && t - T[i - 1] > 1e-6 && sta(add(p, mul(u, (t + T[i - 1]) / 2)), Q));
  });
  return passa(A, B) || passa(B, A) || sta(puntoEtichetta(A), B);
}
/** a che «strato» sta ogni zona all'aperto (0.8.51, #44): 0 se non è sopra nessuna, altrimenti uno in più della più alta tra quelle più grandi
    che copre anche solo in parte. Così due zone che si sovrappongono non sono mai alla stessa altezza. Quelle tutte dentro un'altra non
    contano: lì la grande ha il buco (zoneDentro). Map(id → strato), solo le zone con strato maggiore di 0. */
export function stratiZone(stanze) {
  const R = (stanze || []).filter(s => fuoriDi(s) && Array.isArray(s.pts) && s.pts.length >= 3).map(s => { const P = puntiCurvi(s); return { id: s.id, P, a: area(P) }; });
  R.sort((x, y) => y.a - x.a);   // dalla più grande (a pari superficie, nell'ordine del disegno)
  const out = new Map();
  R.forEach((s, i) => { let n = 0;
    for (const g of R.slice(0, i)) { if (!sovrapposti(s.P, g.P)) continue;
      if (s.a < g.a - 1e-6 && s.P.every(p => dentro(p, g.P) && spazioIntorno(p, g.P) > .005)) continue;
      n = Math.max(n, (out.get(g.id) || 0) + 1); }
    if (n) out.set(s.id, n); });
  return out;
}

/** il parapetto di un lato di un terrazzo (0.8.24.3: si sceglie anche lato per lato, stanza.pl[k]; misto = muretti ai lati e ringhiera
    in mezzo, zoccolo = muretto basso con la ringhiera sopra) */
export const PAR_TIPI = ["ringhiera", "muretto", "misto", "zoccolo", "vetro", "no", "archi"], PAR_COL = ["nero", "grigio", "bianco", "legno", "verde"];   // 0.8.39: ad archi, verde
export function parDi(s, k) { const v = s?.pl?.[k] ?? s?.par; return PAR_TIPI.includes(v) ? v : "ringhiera"; }
/** l'altezza del parapetto di un terrazzo (metri; 1 m se non scelta) */
export const parH = s => Number.isFinite(+s?.parH) && +s.parH >= .3 && +s.parH <= 2 ? +s.parH : PARAPETTO.h;
/** il parapetto dei terrazzi: spessore e altezza (metri) */
export const PARAPETTO = { sp: .12, h: 1 };
/** lo spessore delle vetrate delle verande (il telaio) */
export const VETRATA = .1;
/** lo spessore scelto a mano (metri, da 2 cm a 1,5 m) o null */
const spOk = v => { const x = +v; return Number.isFinite(x) && x >= .02 && x <= 1.5 ? x : null; };
/** lo spessore scelto a mano per il lato k della stanza s, o null */
export const spMano = (s, k) => s?.sp && typeof s.sp === "object" ? spOk(s.sp[k]) : null;
/** l'altezza scelta a mano per il muro del lato k (0.8.20.12: stanza.hm[k], da 20 cm a 8 m) o null = fino al soffitto */
const hOk = v => { const x = +v; return Number.isFinite(x) && x >= .2 && x <= 8 ? x : null; };
export const altMano = (s, k) => s?.hm && typeof s.hm === "object" ? hOk(s.hm[k]) : null;
/** dopo che gli angoli di una stanza sono cambiati (uno in più, uno in meno): gli spessori scelti passano ai lati nuovi che stanno
    sugli stessi muri di prima (vecchi = gli angoli di prima) */
export function spRimappa(o, vecchi) {
  if (!Array.isArray(vecchi)) return;
  const prima = lati(vecchi);
  for (const K of ["sp", "hm", "pl", "curve"]) {   /* sp = spessore, hm = altezza del muro (0.8.20.12), curve = lati curvi (0.8.29.3) */
    if (!o?.[K] || typeof o[K] !== "object") continue;
    const nuovo = {};
    for (const [a, b, k] of lati(o.pts)) {
      const m = lerp(a, b, .5); let best = null;
      for (const [c, d, j] of prima) { if (o[K][j] == null) continue; const r = suSegmento(m, c, d); if (K === "curve" && Math.abs(dist(a, b) - dist(c, d)) > .02) continue;   /* un lato curvo diviso in due torna dritto */
        if (r.d < .02 && (!best || r.d < best.d)) best = { d: r.d, j }; }
      if (best) nuovo[k] = o[K][best.j];
    }
    if (Object.keys(nuovo).length) o[K] = nuovo; else delete o[K];
  }
}
/** pezzi di muro di tutto il piano: [{ a, b, sp, est, man (disegnato a mano), id, par }] e lo spessore medio di ogni lato di ogni stanza */
export function muri(piano, cfg) {
  const est = +cfg.muroEst || .3, int = +cfg.muroInt || .1, R = (piano.stanze || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 3);
  const out = [], spLato = new Map();
  R.forEach((s, i) => {
    const sp = [], fi = fuoriDi(s);
    for (const [a, b, k] of lati(s.pts)) {
      const L = dist(a, b); if (L < .01) { sp.push(fi ? 0 : est / 2); continue; }
      const u = mul(sub(b, a), 1 / L), tagli = [0, L], sopra = [];
      R.forEach((o, j) => {
        if (j === i) return;
        for (const [c, d, kk] of lati(o.pts)) {
          const v = norm(sub(d, c)); if (Math.abs(cross(u, v)) > .02) continue;
          if (Math.abs(cross(u, sub(c, a))) > TOL || Math.abs(cross(u, sub(d, a))) > TOL) continue;
          const s1 = dot(sub(c, a), u), s2 = dot(sub(d, a), u), lo = Math.max(0, Math.min(s1, s2)), hi = Math.min(L, Math.max(s1, s2));
          if (hi - lo > .01) { sopra.push([lo, hi, j, kk]); tagli.push(lo, hi); }
        }
      });
      /* 0.8.29.3: un lato curvo di una zona all'aperto (non contro la casa): niente muri, il parapetto del terrazzo segue l'arco a pezzi */
      if (fi && curvaDi(s, k) && !sopra.some(([, , j]) => !fuoriDi(R[j]))) {
        const par = fi === "terrazzo" && parDi(s, k) !== "no";
        if (par) pezziLato(s, k).forEach(([p, q], c) => out.push({ a: p, b: q, sp: PARAPETTO.sp, est: true, man: false, id: `s${s.id}:${k}:c${c}`, st: s.id, par: parDi(s, k), ph: parH(s), pc: PAR_COL.includes(s.parC) ? s.parC : "nero" }));
        sp.push(par ? PARAPETTO.sp / 2 : 0); continue;
      }
      const T = [...new Set(tagli.map(x => Math.round(x * 1e4) / 1e4))].sort((x, y) => x - y);
      let somma = 0;
      for (let q = 0; q + 1 < T.length; q++) {
        const t0 = T[q], t1 = T[q + 1]; if (t1 - t0 < .005) continue;
        const m = (t0 + t1) / 2, J = sopra.filter(([lo, hi]) => m > lo && m < hi).map(x => x[2]);
        const Jin = J.filter(j => !fuoriDi(R[j])), Jout = J.length - Jin.length, ve = verandaDi(s);
        /* la casa e la veranda: tra loro il muro esterno della casa; tra due verande una vetrata interna */
        const Jcasa = Jin.filter(j => !verandaDi(R[j])), Jver = Jin.length - Jcasa.length;
        /* int = muro interno; est = esterno disegnato da questa stanza; altro = esterno disegnato dalla stanza vicina; par = parapetto; vet = vetrata
           della veranda; null = niente */
        const tipo = ve ? (Jcasa.length ? "altro" : Jver ? "int" : "vet") : !fi ? (Jcasa.length ? "int" : "est") : Jin.length ? "altro" : Jout ? null : fi === "terrazzo" && parDi(s, k) !== "no" ? "par" : null;
        /* lo spessore scelto a mano per questo lato (0.8.20.11: stanza.sp[k]) o per il lato della stanza vicina sullo stesso muro */
        const mano = tipo === "int" || tipo === "est" || tipo === "altro" ? spMano(s, k) ?? sopra.filter(([lo, hi]) => m > lo && m < hi).map(([, , j, kk]) => spMano(R[j], kk)).find(v => v != null) : null;
        const altM = tipo === "int" || tipo === "est" || tipo === "altro" ? altMano(s, k) ?? sopra.filter(([lo, hi]) => m > lo && m < hi).map(([, , j, kk]) => altMano(R[j], kk)).find(v => v != null) : null;
        const spes = mano ?? (tipo === "int" ? int : tipo === "est" || tipo === "altro" ? est : tipo === "par" ? PARAPETTO.sp : tipo === "vet" ? VETRATA : 0);
        somma += (t1 - t0) * spes / 2;
        if (!tipo || tipo === "altro") continue;
        if (tipo === "int" && Math.min(...(ve ? Jin.filter(j => verandaDi(R[j])) : Jcasa)) < i) continue;   // lo disegna la stanza che viene prima
        out.push({ a: add(a, mul(u, t0)), b: add(a, mul(u, t1)), sp: spes, est: tipo !== "int", man: false, id: `s${s.id}:${k}:${q}`, st: s.id,
          ...(tipo === "par" ? { par: parDi(s, k), ph: parH(s), pc: PAR_COL.includes(s.parC) ? s.parC : "nero" } : {}), ...(tipo === "vet" || (tipo === "int" && ve) ? { vetrata: true } : {}), ...(altM != null ? { alt: altM } : {}) });
      }
      sp.push(somma / L);
    }
    spLato.set(s.id, sp);
  });
  /* 0.8.39 (#45): con la recinzione sopra il muro può essere solo un cordolo (2–19 cm): la ringhiera «libera» */
  const hMan = m => hOk(m.h) ?? (m.sopra && +m.h >= .02 && +m.h < .2 ? +m.h : null);
  for (const m of piano.muri || []) if (Array.isArray(m.a) && Array.isArray(m.b) && dist(m.a, m.b) > .01) out.push({ a: m.a, b: m.b, sp: spOk(m.sp) ?? (m.est ? est : int), ...(hMan(m) != null ? { alt: hMan(m) } : {}), est: !!m.est, man: true, id: "m" + m.id, mid: m.id,
    ...(["ringhiera", "grata", "siepe", "archi"].includes(m.sopra) ? { sopra: m.sopra, sh: +m.sh >= .2 && +m.sh <= 2 ? +m.sh : null, sc: m.sc || null } : {}), ...(["pietra", "mattoni"].includes(m.fin) ? { fin: m.fin } : {}) });   // 0.8.28.3: recinzione
  unisci(out);
  return { muri: out, spLato };
}
/** quali estremi dei muri girano un angolo (si allungano di mezzo spessore, come un muro vero) e quali continuano dritti in un altro pezzo */
function unisci(M) {
  const chiave = p => Math.round(p[0] * 50) + "," + Math.round(p[1] * 50), E = new Map();
  M.forEach((m, i) => { for (const [p, f] of [[m.a, 0], [m.b, 1]]) { const k = chiave(p); (E.get(k) || E.set(k, []).get(k)).push([i, f]); } });
  M.forEach(m => { m.ea = m.sp / 2; m.eb = m.sp / 2; });
  for (const L of E.values()) for (const [i, f] of L) for (const [j] of L) {
    if (i === j) continue;
    const u = norm(sub(M[i].b, M[i].a)), v = norm(sub(M[j].b, M[j].a));
    if (Math.abs(cross(u, v)) < .02) { if (f === 0) M[i].ea = 0; else M[i].eb = 0; }   // prosegue dritto in un altro pezzo: niente allungamento
  }
}

/** la stanza «calpestabile»: il poligono spostato verso l'interno di mezzo muro per ogni lato. null se non viene un poligono sensato */
export function netta(pts, spLato) {
  const n = pts.length; if (n < 3 || !spLato || spLato.length !== n) return null;
  const sgn = areaSegno(pts) > 0 ? 1 : -1, L = [];
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], u = norm(sub(b, a)), nin = mul(perp(u), sgn); L.push([add(a, mul(nin, spLato[i])), u]); }
  const Q = [];
  for (let i = 0; i < n; i++) {
    const [p1, u1] = L[(i + n - 1) % n], [p2, u2] = L[i];
    Q.push(incrocio(p1, u1, p2, u2) || p2);
  }
  const A0 = area(pts), A1 = areaSegno(Q) * sgn;
  return A1 > 0 && A1 <= A0 + 1e-9 && !siIncrocia(Q) ? Q : null;
}

/* ---------- porte e finestre: il muro su cui stanno ---------- */
/** il muro più vicino al punto p (entro mezzo spessore + 15 cm): { m, t (metri dall'inizio), L, u (direzione), n (normale), d } */
export function muroDi(p, M, tol = .15) {
  let best = null;
  for (const m of M) {
    if (m.par) continue;   // niente porte e finestre sui parapetti
    const r = suSegmento(p, m.a, m.b); if (r.d > m.sp / 2 + tol) continue;
    if (!best || r.d < best.d) { const L = dist(m.a, m.b), u = mul(sub(m.b, m.a), 1 / L); best = { m, t: r.t * L, L, u, n: perp(u), d: r.d, q: r.q }; }
  }
  return best;
}
/** dove sta davvero ogni apertura: { ap, w (muro), c (centro sul muro), t0, t1 } oppure { ap, orfana: true } */
export function aperturePosate(piano, M) {
  return (piano.aperture || []).filter(ap => Number.isFinite(ap.x) && Number.isFinite(ap.y)).map(ap => {
    const w = muroDi([ap.x, ap.y], M); if (!w) return { ap, orfana: true };
    const mezza = Math.min(ap.w || .8, w.L) / 2, t = Math.max(mezza, Math.min(w.L - mezza, w.t));
    return { ap, w, c: add(w.m.a, mul(w.u, t)), t0: t - mezza, t1: t + mezza };
  });
}

/* ---------- Mappa 2D → contorno: l'unione delle caselle di una stanza diventa un poligono ---------- */
export function contornoCelle(celle) {
  const C = new Set(celle.map(([x, y]) => x + "," + y)), da = new Map(), ha = (x, y) => C.has(x + "," + y);
  const metti = (a, b) => { const k = a.join(","); (da.get(k) || da.set(k, []).get(k)).push(b); };
  for (const k of C) {
    const [x, y] = k.split(",").map(Number);
    if (!ha(x, y - 1)) metti([x, y], [x + 1, y]);
    if (!ha(x + 1, y)) metti([x + 1, y], [x + 1, y + 1]);
    if (!ha(x, y + 1)) metti([x + 1, y + 1], [x, y + 1]);
    if (!ha(x - 1, y)) metti([x, y + 1], [x, y]);
  }
  const giri = [];
  for (const [k0, L0] of da) while (L0.length) {
    const giro = [k0.split(",").map(Number)]; let cur = L0.pop(), sic = 0;
    while (cur.join(",") !== k0 && sic++ < 10000) { giro.push(cur); const L = da.get(cur.join(",")); if (!L?.length) break; cur = L.pop(); }
    if (giro.length >= 4) giri.push(semplifica(giro, 1e-6));
  }
  return giri.sort((a, b) => area(b) - area(a))[0] || null;
}

/* ================= stanze staccate (0.8.20.5): lo spazio tra due stanze vicine diventa un muro interno ================= */
/* Chi ricalca la planimetria sul filo interno dei muri lascia uno spazio tra le stanze: così ognuna fa il suo muro esterno (30 cm) e tra
   due stanze vengono due muri grossi. Qui si trovano i lati che si guardano a meno di 45 cm e si portano tutti e due a metà strada. */
const versoFuori = (P, a, b) => { const u = norm(sub(b, a)), n = perp(u), m = lerp(a, b, .5); return dentro(add(m, mul(n, .01)), P) ? mul(n, -1) : n; };
/** le coppie di lati che si guardano con uno spazio in mezzo: [{ i, k (stanza e lato), j, l, g (spazio, metri), o (quanto si sovrappongono) }] */
export function staccate(stanze, maxG = .45) {
  const R = stanze.map(s => (Array.isArray(s.pts) && s.pts.length >= 3 && !fuoriDi(s) ? s.pts : null)), out = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    if (!R[i] || !R[j]) continue;
    for (const [a, b, k] of lati(R[i])) {
      const L = dist(a, b); if (L < .2) continue;
      const u = mul(sub(b, a), 1 / L), n = versoFuori(R[i], a, b);
      for (const [c, d, l] of lati(R[j])) {
        if (Math.abs(cross(u, norm(sub(d, c)))) > .02) continue;
        const g = dot(sub(c, a), n), g2 = dot(sub(d, a), n); if (Math.abs(g - g2) > .02 || g <= TOL || g > maxG) continue;
        if (dot(versoFuori(R[j], c, d), n) > -.98) continue;   // devono guardarsi
        const s1 = dot(sub(c, a), u), s2 = dot(sub(d, a), u), o = Math.min(L, Math.max(s1, s2)) - Math.max(0, Math.min(s1, s2));
        if (o > .3) out.push({ i, k, j, l, g: (g + g2) / 2, o });
      }
    }
  }
  return out;
}
/** le stanze con i lati staccati portati a metà strada (un nuovo elenco; le stanze che verrebbero storte restano com'erano) */
export function avvicina(stanze, maxG = .45) {
  const C = staccate(stanze, maxG), sp = new Map();   // "stanza:lato" → { d, o }: di quanto si sposta il lato verso fuori
  const metti = (i, k, d, o) => { const q = sp.get(i + ":" + k); if (!q || o > q.o) sp.set(i + ":" + k, { d, o }); };
  for (const c of C) { metti(c.i, c.k, c.g / 2, c.o); metti(c.j, c.l, c.g / 2, c.o); }
  return stanze.map((s, i) => {
    if (![...sp.keys()].some(k => k.startsWith(i + ":"))) return s;
    const P = s.pts, n = P.length, N = lati(P).map(([a, b]) => versoFuori(P, a, b)), D = P.map((_, k) => sp.get(i + ":" + k)?.d || 0);
    const nuovi = P.map((p, k) => {
      const k0 = (k + n - 1) % n, n0 = N[k0], n1 = N[k], d0 = D[k0], d1 = D[k];
      if (!d0 && !d1) return p;
      const det = cross(n0, n1);
      if (Math.abs(det) < .05) return pulito(add(p, mul(n1, Math.max(d0, d1))));   // lati quasi dritti uno dopo l'altro
      /* il punto che sta a d0 dalla retta del lato prima e a d1 da quella del lato dopo */
      return pulito(add(p, [(d0 * n1[1] - d1 * n0[1]) / det, (n0[0] * d1 - n1[0] * d0) / det]));
    });
    return siIncrocia(nuovi) || Math.abs(area(nuovi) - area(P)) > area(P) * .3 ? s : { ...s, pts: semplifica(nuovi, .004) };
  });
}
