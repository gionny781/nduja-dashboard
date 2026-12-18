/* 'Nduja Dashboard — 🧪 Casa 3D (parte 3): i conti dei mobili, senza three.js (li usano la pianta 2D, la casa in 3D e il pannello).
   Un mobile nel disegno: piani[f].mobili = [{ id, k (tipo della libreria), x, y (centro, in metri), a (gradi, in senso orario; 0 = il retro verso
   l'alto della pianta), w, d, h, q (misure e altezza da terra in metri, solo se cambiate), mat, ent (il dispositivo collegato) }].
   - aggancia(): vicino a un muro il mobile ci si appoggia col retro (e si gira come il muro); se c'è un altro muro di fianco si mette in angolo;
   - controlla(): i mobili che si sovrappongono tra loro o entrano in un muro (solo un avviso: il mobile resta dove l'utente lo mette);
   - pianta(): il mobile visto dall'alto per la pianta SVG; anteprima(): il disegnino in assonometria per il pannello. */
import * as G from "./geometria.js";
import { def, misure, forme, colore, opzioni, capiVialetto } from "./catalogo.js";

export const rad = a => a * Math.PI / 180;
export const normAng = a => { const v = ((a % 360) + 360) % 360; return Math.round(v * 10) / 10 % 360; };
/** i mobili del piano che si sanno disegnare */
export const mobiliDi = P => (Array.isArray(P?.mobili) ? P.mobili : []).filter(m => m && def(m.k) && Number.isFinite(+m.x) && Number.isFinite(+m.y) && m.x !== "" && m.y !== "")
  .map(m => typeof m.x === "number" && typeof m.y === "number" ? m : { ...m, x: +m.x, y: +m.y });   // numeri veri anche se scritti a mano come testo
/** un punto del mobile (lx lungo la larghezza, lz verso il davanti, dal centro) nella pianta */
export function inPianta(m, lx, lz) { const a = rad(+m.a || 0), c = Math.cos(a), s = Math.sin(a); return [m.x + lx * c - lz * s, m.y + lx * s + lz * c]; }
/** un punto della pianta nel sistema del mobile */
export function nelMobile(m, p) { const a = rad(+m.a || 0), c = Math.cos(a), s = Math.sin(a), dx = p[0] - m.x, dy = p[1] - m.y; return [dx * c + dy * s, -dx * s + dy * c]; }
/** i quattro angoli dell'ingombro (marg allarga o stringe) */
export function ingombro(m, x = misure(m), marg = 0) { const w = x.w / 2 + marg, d = x.d / 2 + marg; return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => inPianta(m, u, v)); }
/** il punto davanti al mobile dove sta la maniglia per girarlo */
export const puntoGira = (m, x = misure(m), off = .38) => inPianta(m, 0, x.d / 2 + off);
/** il mobile è sotto il punto p? */
export function sotto(m, p, marg = 0) { const x = misure(m), q = nelMobile(m, p); return Math.abs(q[0]) <= x.w / 2 + marg && Math.abs(q[1]) <= x.d / 2 + marg; }
/** dall'alto: il mobile più in alto sotto il punto (i tappeti per ultimi) */
export function mobileSotto(P, p, marg = 0) {
  const L = mobiliDi(P).filter(m => sotto(m, p, marg));
  return L.sort((a, b) => cima(b) - cima(a))[0] || null;
}
/** quanto arriva in alto (da terra), dalle sue forme */
const CIMA = new Map();
export function cima(m) {
  const x = misure(m), k = [m.k, x.w, x.d, x.h, x.h2].join("|");
  if (!CIMA.has(k)) { let h = 0; for (const f of forme(m)) h = Math.max(h, f.t === "s" ? f.y + f.ra : f.t === "o" || f.t === "cz" ? (f.y + f.ra) : f.t === "pz" ? Math.max(f.yb, f.yf) : f.y1); CIMA.set(k, h || x.h); }
  return x.q + CIMA.get(k);
}

/* ================= appoggio ai muri ================= */
/**
 * Dove va il mobile m vicino ai muri del piano: { x, y, a, muro } (muro = appoggiato).
 * libero = anche se è girato in un altro modo (quando lo si posa la prima volta); altrimenti solo se è già quasi parallelo al muro (35°).
 */
export function aggancia(m, P, cfg, { libero = false, muri = null } = {}) {
  const x = misure(m), D = def(m.k);
  if (D?.vialetto) { const r = attaccaVialetto(m, P, x); if (r) return r; }   // 0.8.29.3: un vialetto vicino alla fine di un altro ci si attacca
  const M = muri || G.muri(P, cfg).muri, c = [m.x, m.y], tol = D?.muro ? .32 : .12;
  const a = rad(+m.a || 0), retro = [Math.sin(a), -Math.cos(a)];
  let best = null;
  for (const w of M) {
    const L = G.dist(w.a, w.b); if (L < .05) continue;
    const u = G.mul(G.sub(w.b, w.a), 1 / L), n0 = G.perp(u), s = G.dot(G.sub(c, w.a), n0), n = s >= 0 ? n0 : G.mul(n0, -1), t = G.dot(G.sub(c, w.a), u);
    if (t < -.15 || t > L + .15) continue;
    if (!libero && G.dot(retro, G.mul(n, -1)) < Math.cos(rad(35))) continue;
    const gap = Math.abs(s) - w.sp / 2 - x.d / 2;   // tra il retro e la faccia del muro, se fosse già girato giusto
    if (gap > tol || gap < -x.d * .45) continue;
    if (!best || Math.abs(gap) < Math.abs(best.gap)) best = { w, u, n, t, gap };
  }
  if (!best) return { x: m.x, y: m.y, a: normAng(+m.a || 0), muro: false };
  const an = normAng(Math.atan2(-best.n[0], best.n[1]) * 180 / Math.PI);
  let p = G.add(G.add(best.w.a, G.mul(best.u, best.t)), G.mul(best.n, best.w.sp / 2 + x.d / 2 + .004));
  /* di fianco: un muro quasi perpendicolare vicino a un lato → in angolo */
  let lato = null;
  for (const w2 of M) {
    if (w2 === best.w) continue;
    const L2 = G.dist(w2.a, w2.b); if (L2 < .05) continue;
    const u2 = G.mul(G.sub(w2.b, w2.a), 1 / L2); if (Math.abs(G.dot(u2, best.u)) > .2) continue;
    const n2 = G.perp(u2), s2 = G.dot(G.sub(p, w2.a), n2), t2 = G.dot(G.sub(p, w2.a), u2), side = Math.abs(s2) - w2.sp / 2 - x.w / 2;
    if (t2 < -.05 || t2 > L2 + .05 || side > .15 || side < -x.w * .4) continue;
    if (!lato || Math.abs(side) < Math.abs(lato.side)) lato = { n2, s2, side, w2 };
  }
  if (lato) p = G.add(p, G.mul(lato.n2, (lato.s2 >= 0 ? 1 : -1) * (lato.w2.sp / 2 + x.w / 2 + .004) - lato.s2));
  return { x: +p[0].toFixed(3), y: +p[1].toFixed(3), a: an, muro: true };
}

/* ================= sovrapposizioni ================= */
function separati(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], n = [a[1] - b[1], b[0] - a[0]];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of A) { const v = p[0] * n[0] + p[1] * n[1]; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
    for (const p of B) { const v = p[0] * n[0] + p[1] * n[1]; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return true;
  }
  return false;
}
/* 0.8.29.3: i pannelli solari «sul tetto» stanno sopra la casa: non urtano muri né mobili */
const sulTetto = m => !!def(m.k)?.fv && opzioni(def(m.k), m).mont === "tetto";
const TAVOLI = new Set(["tavolo_rett", "tavolo_tondo", "scrivania", "isola", "penisola"]);
/** Map(id del mobile → "muro" | id dell'altro mobile): quelli che entrano in un muro o in un altro mobile (alla stessa altezza) */
export function controlla(P, cfg) {
  const out = new Map(), L = mobiliDi(P).filter(m => !def(m.k).piatto && !sulTetto(m)).map(m => ({ m, D: def(m.k), x: misure(m), poly: ingombro(m, undefined, -.012) }));
  for (const o of L) { o.y0 = o.x.q; o.y1 = cima(o.m); }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const A = L[i], B = L[j];
    if (A.y1 <= B.y0 + .005 || B.y1 <= A.y0 + .005) continue;                                  // uno sopra l'altro (pensile sopra la base)
    if ((A.D.passa && TAVOLI.has(B.m.k)) || (B.D.passa && TAVOLI.has(A.m.k))) continue;          // le sedie vanno sotto il tavolo
    if (A.D.strutt && B.D.strutt) continue;                                                      // la trave appoggiata sul pilastro
    if (A.D.siepe && B.D.siepe) continue;                                                        // 0.8.28: i pezzi di siepe si toccano negli angoli
    if (A.D.sopra || B.D.sopra) continue;                                                        // 0.8.29: lucine e giostrina stanno sopra un altro mobile
    if (!separati(A.poly, B.poly)) { if (!out.has(A.m.id)) out.set(A.m.id, B.m.id); if (!out.has(B.m.id)) out.set(B.m.id, A.m.id); }
  }
  const { muri } = G.muri(P, cfg), R = muri.filter(w => G.dist(w.a, w.b) > .02).map(w => {
    const u = G.norm(G.sub(w.b, w.a)), n = G.mul(G.perp(u), w.sp / 2), a = G.sub(w.a, G.mul(u, w.ea || 0)), b = G.add(w.b, G.mul(u, w.eb || 0));
    return [G.add(a, n), G.add(b, n), G.sub(b, n), G.sub(a, n)];
  });
  for (const o of L) if (!out.has(o.m.id) && !o.D.strutt && R.some(r => !separati(o.poly, r))) out.set(o.m.id, "muro");   // i pilastri stanno anche dentro i muri
  return out;
}
/** la stanza in cui cade il punto (la più piccola), o null */
export function stanzaIn(P, p) { return (P.stanze || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 3 && G.dentro(p, s.pts)).sort((a, b) => G.area(a.pts) - G.area(b.pts))[0] || null; }

/* 〰️ 0.8.29.3: i vialetti si attaccano tra loro. Se l'inizio del vialetto m arriva entro 30 cm dalla fine di un altro (o la sua fine
   dall'inizio di un altro), si sposta e si gira così che i due capi combacino e la direzione di marcia continui. */
export const ATTACCO = .3;
const capiMondo = (o, xo = misure(o)) => { const C = capiVialetto(xo), a = rad(+o.a || 0), c = Math.cos(a), s = Math.sin(a), gira = d => [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
  return { inizio: { p: inPianta(o, ...C.inizio.p), dir: gira(C.inizio.dir) }, fine: { p: inPianta(o, ...C.fine.p), dir: gira(C.fine.dir) } }; };
export function attaccaVialetto(m, P, x = misure(m)) {
  const mio = capiMondo(m, x), C = capiVialetto(x); let best = null;
  for (const o of mobiliDi(P)) {
    if (o.id === m.id || !def(o.k)?.vialetto) continue;
    const lui = capiMondo(o);
    for (const [mioK, suoK] of [["inizio", "fine"], ["fine", "inizio"]]) { const d = G.dist(mio[mioK].p, lui[suoK].p); if (d < ATTACCO && (!best || d < best.d)) best = { d, mioK, T: lui[suoK] }; }
  }
  if (!best) return null;
  const L = C[best.mioK], a = Math.atan2(best.T.dir[1], best.T.dir[0]) - Math.atan2(L.dir[1], L.dir[0]), c = Math.cos(a), s = Math.sin(a);
  const pos = G.sub(best.T.p, [L.p[0] * c - L.p[1] * s, L.p[0] * s + L.p[1] * c]);
  return { x: Math.round(pos[0] * 1000) / 1000, y: Math.round(pos[1] * 1000) / 1000, a: normAng(Math.round(a * 180 / Math.PI * 100) / 100), muro: false, attacco: true };
}

/* ================= disegni ================= */
const hex = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
/** le impronte delle forme viste dall'alto, dal basso verso l'alto: [{ tipo:"poly"|"cerchio", pts | c+r, col, alfa, y }] (in metri, nel sistema del mobile centrato) */
function impronte(m) {
  const x = misure(m), hw = x.w / 2, hd = x.d / 2, out = [];
  for (const f of forme(m)) {
    if ((f.g && !f.vedi) || f.rz || (f.rx && !f.ry) || LUCE_SOLO.has(f.r)) continue;   // il cestello della lavatrice: dall'alto non si vede (0.8.29: le pale del ventilatore sì; alone, vapore e caffè no)
    const [col, , , op] = colore(f.r, x.mat), alfa = op ?? 1;
    if (f.ry && f.t === "b") {   /* 0.8.28: girata intorno all'asse verticale (le foglie della palma), con rx accorciata in pianta */
      const k = f.rx ? Math.cos(f.rx) : 1, z0 = f.rx ? f.ox[1] + (f.z0 - f.ox[1]) * k : f.z0, z1 = f.rx ? f.ox[1] + (f.z1 - f.ox[1]) * k : f.z1, c = Math.cos(f.ry), s = Math.sin(f.ry);
      const gira = ([u, v]) => { const a = u - f.oy[0], b = v - f.oy[1]; return [f.oy[0] + a * c + b * s - hw, f.oy[1] - a * s + b * c - hd]; };
      out.push({ tipo: "poly", pts: [[f.x0, z0], [f.x1, z0], [f.x1, z1], [f.x0, z1]].map(gira), col, alfa, y: f.y1 }); continue;
    }
    if (f.t === "b" || f.t === "pz") out.push({ tipo: "poly", pts: [[f.x0 - hw, f.z0 - hd], [f.x1 - hw, f.z0 - hd], [f.x1 - hw, f.z1 - hd], [f.x0 - hw, f.z1 - hd]], col, alfa, y: f.t === "pz" ? Math.max(f.yb, f.yf) : f.y1 });
    else if (f.t === "c" && (f.th || f.sc)) {   /* spicchio o ovale: il contorno a punti (three.js: x = r sin θ, z = r cos θ) */
      const r = Math.max(f.ra, f.rt), [a0, da] = f.th || [0, 2 * Math.PI], sx = f.sc?.[0] ?? 1, sz = f.sc?.[1] ?? 1, P = f.th ? [[f.x - hw, f.z - hd]] : [];
      for (let k = 0; k <= 24; k++) { const a = a0 + da * k / 24; P.push([f.x + r * sx * Math.sin(a) - hw, f.z + r * sz * Math.cos(a) - hd]); }
      out.push({ tipo: "poly", pts: P, col, alfa, y: f.y1 });
    }
    else if (f.t === "c") out.push({ tipo: "cerchio", c: [f.x - hw, f.z - hd], r: Math.max(f.ra, f.rt), col, alfa, y: f.y1 });
    else if (f.t === "s") out.push({ tipo: "cerchio", c: [f.x - hw, f.z - hd], r: f.ra * Math.max(f.sc?.[0] ?? 1, f.sc?.[2] ?? 1), col, alfa, y: f.y + f.ra * (f.sc?.[1] ?? 1) });
    else if (f.t === "cz") { const rx = f.ra * (f.sc?.[0] ?? 1); out.push({ tipo: "poly", pts: [[f.x - rx - hw, f.z0 - hd], [f.x + rx - hw, f.z0 - hd], [f.x + rx - hw, f.z1 - hd], [f.x - rx - hw, f.z1 - hd]], col, alfa, y: f.y + f.ra * (f.sc?.[1] ?? 1) }); }
  }
  return out.sort((a, b) => a.y - b.y);
}
const IMP = new Map();
const LUCE_SOLO = new Set(["alo", "alo2", "alo3", "vap", "caf", "get", "bag"]);   // 0.8.39: anche i getti d'acqua e la terra bagnata
function improntePresto(m) { const x = misure(m), k = [m.k, x.w, x.d, x.h, x.h2, x.mat, JSON.stringify(opzioni(def(m.k), m)), x.ent2 ? 2 : 1].join("|"); if (!IMP.has(k)) { if (IMP.size > 400) IMP.clear(); IMP.set(k, impronte(m)); } return IMP.get(k); }
/**
 * Il mobile visto dall'alto in SVG. X(p) = punto della pianta → [x, y] sullo schermo; k = pixel per metro.
 * cls: classi in più (sel, sovrap, fantasma…); acceso = il dispositivo collegato è acceso (si illumina).
 */
export function pianta(m, X, k, cls = "", acceso = false) {
  const D = def(m.k); if (!D) return "";
  const F = improntePresto(m), x = misure(m), pt = p => { const q = X(inPianta(m, p[0], p[1])); return q[0].toFixed(1) + " " + q[1].toFixed(1); };
  const velo = D.velo || sulTetto(m) ? .3 : 1;   // 0.8.29.3: anche i pannelli sul tetto (stanno sopra le stanze)   // 0.8.29: il controsoffitto in pianta è velato (si vede cosa c'è sotto)
  const corpo = F.map(f => {
    const a = f.alfa * velo, st = `fill="${f.col}"${a < 1 ? ` fill-opacity="${Math.max(velo < 1 ? .2 : .25, a).toFixed(2)}"` : ""} stroke="${hex(f.col, -.38)}"`;
    if (f.tipo === "cerchio") { const c = X(inPianta(m, f.c[0], f.c[1])); return `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${Math.max(.6, f.r * k).toFixed(1)}" ${st}/>`; }
    return `<path d="M${f.pts.map(pt).join("L")}Z" ${st}/>`;
  }).join("");
  const box = ingombro(m, x).map(p => X(p).map(v => v.toFixed(1)).join(" ")).join("L");
  /* 💧 0.8.39: l'irrigatore scelto mostra fin dove arriva (cerchio o spicchio chiaro), così si mette dove sta davvero e si vede cosa copre */
  let zona = "";
  if (D.zona2d && /\bsel\b/.test(cls)) { const z = D.zona2d(x), S = z.set * Math.PI / 180, c = X(inPianta(m, 0, 0)), n = Math.max(8, Math.round(z.set / 6)), P = [];
    if (z.set < 360) P.push(c);
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 - S / 2 + S * i / n; P.push(X(inPianta(m, z.r * Math.cos(a), -z.r * Math.sin(a)))); }
    zona = `<path class="c3gitt" d="M${P.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L")}Z"/>`; }
  return `<g class="c3mob ${x.q >= 1.2 ? "alto" : ""} ${acceso ? "acc" : ""} ${cls}" data-mob="${m.id}">${zona}${corpo}<path class="c3mobb" d="M${box}Z"/></g>`;
}

/* ---------- anteprima in assonometria (per il pannello): il mobile con le misure di partenza, visto da davanti a destra ---------- */
const CS = Math.cos(Math.PI / 6), SN = .5;
const iso = (x, y, z) => [(x - z) * CS, (x + z) * SN - y];
function inviluppo(P) {
  const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
const ANT = new Map();
export function anteprima(k, mat) {
  const ch = k + "|" + (mat || ""); if (ANT.has(ch)) return ANT.get(ch);
  const m = { k, x: 0, y: 0, a: 0, ...(mat ? { mat } : {}) }, x = misure(m), facce = [];
  const giro = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2));
  for (const f of forme(m)) {
    if (LUCE_SOLO.has(f.r) && f.r !== "get") continue;   // 0.8.39: nell'anteprima i getti dell'irrigatore sì (si capisce cos'è)
    const [col, , , op] = colore(f.r, x.mat), alfa = op ?? 1, key = (fx, fy, fz) => fx + fz + fy * .9;
    if (f.t === "b" && (f.rz || f.rx || f.ry)) {   /* 0.8.29: le scatole girate (bracci, pale, tetti dei letti): il contorno degli otto spigoli */
      const P = [];
      for (const xx of [f.x0, f.x1]) for (const yy of [f.y0, f.y1]) for (const zz of [f.z0, f.z1]) { let p = [xx, yy, zz];
        if (f.rz) { const [ox, oy] = f.o, a = f.rz, u = p[0] - ox, v = p[1] - oy; p = [ox + u * Math.cos(a) - v * Math.sin(a), oy + u * Math.sin(a) + v * Math.cos(a), p[2]]; }
        if (f.rx) { const [oy, oz] = f.ox, a = f.rx, u = p[1] - oy, v = p[2] - oz; p = [p[0], oy + u * Math.cos(a) - v * Math.sin(a), oz + u * Math.sin(a) + v * Math.cos(a)]; }
        if (f.ry) { const [ox, oz] = f.oy, a = f.ry, u = p[0] - ox, v = p[2] - oz; p = [ox + u * Math.cos(a) + v * Math.sin(a), p[1], oz - u * Math.sin(a) + v * Math.cos(a)]; }
        P.push(p); }
      const cx = P.reduce((s, p) => s + p[0], 0) / 8, cy = P.reduce((s, p) => s + p[1], 0) / 8, cz = P.reduce((s, p) => s + p[2], 0) / 8;
      facce.push({ k: key(cx, cy, cz), parti: [{ q: inviluppo(P.map(p => iso(...p))), l: 0 }], col, alfa }); continue;
    }
    if (f.rz || f.rx || f.ry) continue;
    if (f.t === "b") {
      const { x0, x1, y0, y1, z0, z1 } = f;
      facce.push({ k: key((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), parti: [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]].map((q, i) => ({ q: q.map(p => iso(...p)), l: [.1, 0, -.2][i] })), col, alfa });
    } else if (f.t === "pz") {   /* cima inclinata: sopra, davanti e il fianco destro (un trapezio) */
      const { x0, x1, y0, z0, z1, yb, yf } = f;
      facce.push({ k: key((x0 + x1) / 2, (y0 + Math.max(yb, yf)) / 2, (z0 + z1) / 2), parti: [[[x0, yb, z0], [x1, yb, z0], [x1, yf, z1], [x0, yf, z1]], [[x0, y0, z1], [x1, y0, z1], [x1, yf, z1], [x0, yf, z1]], [[x1, y0, z0], [x1, y0, z1], [x1, yf, z1], [x1, yb, z0]]].map((q, i) => ({ q: q.map(p => iso(...p)), l: [.1, 0, -.2][i] })), col, alfa });
    } else if (f.t === "c") {
      const lato = inviluppo([...giro(18, a => iso(f.x + f.ra * Math.cos(a), f.y0, f.z + f.ra * Math.sin(a))), ...giro(18, a => iso(f.x + f.rt * Math.cos(a), f.y1, f.z + f.rt * Math.sin(a)))]);
      facce.push({ k: key(f.x, (f.y0 + f.y1) / 2, f.z), parti: [{ q: lato, l: -.12 }, { q: giro(24, a => iso(f.x + f.rt * Math.cos(a), f.y1, f.z + f.rt * Math.sin(a))), l: .1 }], col, alfa });
    } else if (f.t === "cz") {
      const cap = z => giro(18, a => iso(f.x + f.ra * Math.cos(a), f.y + f.ra * Math.sin(a), z));
      facce.push({ k: key(f.x, f.y, f.z1), parti: [{ q: inviluppo([...cap(f.z0), ...cap(f.z1)]), l: -.15 }, { q: cap(f.z1), l: 0 }], col, alfa });
    } else if (f.t === "s") facce.push({ k: key(f.x, f.y, f.z), cerchio: [...iso(f.x, f.y, f.z), f.ra], col, alfa });
    else if (f.t === "o") facce.push({ k: key(f.x, f.y, f.z) + .01, anello: { q: giro(24, a => iso(f.x + f.ra * Math.cos(a), f.y + f.ra * Math.sin(a), f.z)), sp: f.tubo * 2 }, col, alfa });
  }
  facce.sort((a, b) => a.k - b.k);
  const tutti = facce.flatMap(f => f.cerchio ? [[f.cerchio[0] - f.cerchio[2], f.cerchio[1] - f.cerchio[2]], [f.cerchio[0] + f.cerchio[2], f.cerchio[1] + f.cerchio[2]]] : f.anello ? f.anello.q : f.parti.flatMap(p => p.q));
  const xs = tutti.map(p => p[0]), ys = tutti.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), W = Math.max(.05, Math.max(...xs) - x0), H = Math.max(.05, Math.max(...ys) - y0), pad = Math.max(W, H) * .06;
  const P = q => q.map(p => p[0].toFixed(3) + " " + p[1].toFixed(3)).join("L");
  const svg = `<svg class="c3pv" viewBox="${(x0 - pad).toFixed(3)} ${(y0 - pad).toFixed(3)} ${(W + 2 * pad).toFixed(3)} ${(H + 2 * pad).toFixed(3)}" aria-hidden="true">${facce.map(f => {
    const op = f.alfa < 1 ? ` fill-opacity="${Math.max(.3, f.alfa)}"` : "";
    if (f.cerchio) return `<circle cx="${f.cerchio[0].toFixed(3)}" cy="${f.cerchio[1].toFixed(3)}" r="${f.cerchio[2].toFixed(3)}" fill="${hex(f.col, .04)}" stroke="${hex(f.col, -.35)}"${op}/>`;
    if (f.anello) return `<path class="an" d="M${P(f.anello.q)}Z" fill="none" stroke="${f.col}" stroke-width="${f.anello.sp.toFixed(3)}"/>`;
    return f.parti.map(p => `<path d="M${P(p.q)}Z" fill="${hex(f.col, p.l)}" stroke="${hex(f.col, -.4)}"${op}/>`).join("");
  }).join("")}</svg>`;
  ANT.set(ch, svg); return svg;
}
