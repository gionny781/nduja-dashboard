/* 'Nduja Dashboard — 🧪 Casa 3D (parte 4): le scale nella casa in 3D (forme da scale.js).
   - Dritta e a L: gradini pieni, come una scala in muratura, con il corrimano sui lati; a chiocciola: lastre intorno al palo,
     un montante per gradino e il corrimano a elica.
   - Con i muri «Tagliata» la scala si taglia alla stessa altezza dei muri, con la sezione scura in cima; il pezzo sopra il taglio resta
     come un'ombra trasparente, così si capisce dove va.
   - Al piano di sopra: la ringhiera intorno al buco nel pavimento (tranne dal lato dove si arriva e lungo i muri).
   - 0.8.28.2: le ringhiere a scelta (scale.js → ringDi: lato, tipo, colore, buco) e i gradini curvi (a mezzaluna, a quarto di cerchio). */
import * as THREE from "../vendor/three/three.module.min.js";
import * as G from "./geometria.js";
import { forma, matScala, TEX_SCALA, ringDi } from "./scale.js";
import { texPavimento } from "./modello.js";

const COL = { pietra: 0xd9d3c7, legno: 0xa9774c, metallo: 0x3b4049 }, TINTE = { grigio: 0x8d9299, bianco: 0xeceae5, legno: 0x9a6b42, verde: 0x2f5b3c };
/** i materiali delle scale (condivisi; libera() li butta) */
export function materialiScale() {
  const C = new Map(), std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .7, metalness: 0, ...o });
  const get = (k, fn) => C.get(k) || C.set(k, fn()).get(k);
  return {
    pedata: m => get("p" + m, () => TEX_SCALA[m] ? std(0xffffff, { map: texPavimento(TEX_SCALA[m]), roughness: m === "marmo" ? .35 : m === "piastrella" ? .5 : .8 })
      : std(COL[m] || COL.pietra, m === "metallo" ? { roughness: .45, metalness: .55 } : m === "legno" ? { roughness: .6 } : {})),
    fianco: () => get("f", () => std(0xe9e5de, { roughness: .9 })),
    taglio: () => get("t", () => std(0x353a45, { roughness: .8 })),
    ferro: () => get("x", () => std(0x2c3038, { roughness: .45, metalness: .55 })),
    /* 0.8.28.2: il colore della ringhiera (come i parapetti dei terrazzi), il vetro e il muretto */
    rg: c => !TINTE[c] ? get("x", () => std(0x2c3038, { roughness: .45, metalness: .55 })) : get("x" + c, () => std(TINTE[c], c === "legno" ? { roughness: .75 } : { roughness: .45, metalness: .4 })),
    vetro: () => get("v", () => new THREE.MeshStandardMaterial({ color: 0xbfd8e6, roughness: .08, metalness: .1, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide })),
    fantasma: () => get("g", () => new THREE.MeshStandardMaterial({ color: 0x9fb6cc, roughness: .6, transparent: true, opacity: .2, depthWrite: false })),
    libera() { C.forEach(m => m.dispose()); C.clear(); },
  };
}

/* un prisma (poligono convesso della pianta, da y0 a y1): lati, cima e fondo; restituisce tre liste di triangoli */
function prisma(pts, y0, y1, out) {
  const P = G.areaSegno(pts) > 0 ? pts : [...pts].reverse(), n = P.length, v = (p, y) => [p[0], y, p[1]];
  const tri = (L, a, b, c, nn) => { L.pos.push(...a, ...b, ...c); L.nor.push(...nn, ...nn, ...nn); };
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], u = G.norm(G.sub(b, a)), nn = [u[1], 0, -u[0]];   // verso l'esterno (poligono in senso antiorario nel piano x, y)
    tri(out.s, v(a, y0), v(b, y1), v(b, y0), nn); tri(out.s, v(a, y0), v(a, y1), v(b, y1), nn);
  }
  for (let i = 1; i + 1 < n; i++) { tri(out.t, v(P[0], y1), v(P[i + 1], y1), v(P[i], y1), [0, 1, 0]); tri(out.s, v(P[0], y0), v(P[i], y0), v(P[i + 1], y0), [0, -1, 0]); }
}
const liste = () => ({ pos: [], nor: [] });
function geo(L) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(L.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(L.nor, 3)); g.computeBoundingSphere(); return g; }
/** una barra dritta tra due punti 3D (corrimano, montanti) */
function barra(a, b, sp, geos) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B); if (L < 1e-4) return null;
  const g = new THREE.BoxGeometry(sp, L, sp); g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); g.translate(A.x, A.y, A.z);
  geos.push(g); return g;
}
/** unisce le geometrie (non indicizzate) in una sola */
function unite(L) {
  const G2 = L.map(g => g.index ? g.toNonIndexed() : g); let n = 0; for (const g of G2) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of G2) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  L.forEach(g => g.dispose()); G2.forEach(g => g.dispose());
  const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.BufferAttribute(pos, 3)); r.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); r.computeBoundingSphere(); return r;
}

/** una lastra (vetro o muretto) da p a q, spessa sp: in basso da lo0 a lo1, in alto da hi0 a hi1 (segue la pendenza della rampa) */
function lastra(p, q, lo0, hi0, lo1, hi1, sp, L) {
  const u = G.norm(G.sub(q, p)), n = G.mul(G.perp(u), sp / 2), V = (a, y) => [a[0], y, a[1]];
  const a0 = G.add(p, n), a1 = G.sub(p, n), b0 = G.add(q, n), b1 = G.sub(q, n);
  const v = [V(a0, lo0), V(b0, lo1), V(b0, hi1), V(a0, hi0), V(a1, lo0), V(b1, lo1), V(b1, hi1), V(a1, hi0)];
  const c = [0, 1, 2].map(k => v.reduce((s, x) => s + x[k], 0) / 8), pos = [];
  for (let [a, b, cc, d] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) {
    /* il verso della faccia: la normale deve guardare fuori dal centro */
    const A = v[a], B = v[b], C = v[cc], e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], m = [0, 1, 2].map(k => (A[k] + C[k]) / 2 - c[k]);
    if (nn[0] * m[0] + nn[1] * m[1] + nn[2] * m[2] < 0) [b, d] = [d, b];
    pos.push(...v[a], ...v[b], ...v[cc], ...v[a], ...v[cc], ...v[d]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); L.push(g);
}
const H_RG = .9;
/**
 * 0.8.28.2: un tratto di ringhiera da p0 a p1; y0, y1 = l'altezza del piede (lo spigolo dei gradini o il pianerottolo), il corrimano 90 cm sopra.
 * tipo: corrimano | ringhiera (bacchette) | vetro | muretto. O = { fe: [], ve: [], mu: [] } (ferro col colore, vetro, muretto).
 * capo0/capo1 = il montante di testa a quel capo (niente dove il tratto continua).
 */
export function tratto(p0, y0, p1, y1, tipo, O, { capo0 = true, capo1 = true } = {}) {
  const L = G.dist(p0, p1); if (L < .03) return;
  const at = (k, dy) => { const p = G.lerp(p0, p1, k); return [p[0], y0 + (y1 - y0) * k + dy, p[1]]; };
  const capi = s => { if (capo0) barra(at(0, 0), at(0, H_RG), s, O.fe); if (capo1) barra(at(1, 0), at(1, H_RG), s, O.fe); };
  if (tipo === "muretto") { lastra(p0, p1, 0, y0 + H_RG, 0, y1 + H_RG, .1, O.mu); return; }
  barra(at(0, H_RG), at(1, H_RG), tipo === "corrimano" ? .04 : .05, O.fe);
  if (tipo === "vetro") { lastra(p0, p1, y0 + .06, y0 + H_RG - .03, y1 + .06, y1 + H_RG - .03, .02, O.ve); capi(.04); return; }
  if (tipo === "ringhiera") {
    barra(at(0, .1), at(1, .1), .03, O.fe);
    const k = Math.max(1, Math.round(L / .11));
    for (let j = 1; j < k; j++) barra(at(j / k, .1), at(j / k, H_RG - .02), .014, O.fe);
    capi(.035); return;
  }
  capi(.03);
}
/** il tratto p→q corre lungo un muro? (lì la ringhiera non serve) */
const lungoMuro = (p, q, muri) => { const c = G.lerp(p, q, .5), u = G.norm(G.sub(q, p));
  return muri.some(m => { const v = G.norm(G.sub(m.b, m.a)); return Math.abs(G.cross(u, v)) < .25 && G.suSegmento(c, m.a, m.b).d < (m.sp || .1) / 2 + .1; }); };
/** le ringhiere scelte per una scala (non chiocciola, non botola) */
function ringhiereScala(sc, F, O, muri) {
  const R = ringDi(sc); if (R.l === "no") return;
  const lati = R.l === "due" ? [1, -1] : R.l === "dx" ? [1] : [-1];   // +1 = a destra di chi sale (G.perp della direzione di salita)
  if (F.gradini[0]?.curvo) {
    /* gradini curvi: la ringhiera sta sulle due estremità dritte, dal bordo di fuori fino al gradino più alto, poi dritta sul pieno in cima */
    const c = F.centro, ult = F.gradini[F.gradini.length - 1], R0 = F.gradini[0].r, rT = ult.r;
    for (const s of lati) {
      const e = G.norm(G.sub(F.archi[s > 0 ? 0 : 1], c)), dentro = G.mul(s > 0 ? G.perp(e) : G.mul(G.perp(e), -1), .04), P = r => G.add(G.add(c, G.mul(e, r)), dentro);
      const pa = P(R0 - .02), pb = P(rT), pc = P(.08);
      if (lungoMuro(pa, pc, muri)) continue;
      tratto(pa, 0, pb, ult.y1, R.t, O, { capo1: rT < .25 }); if (rT >= .25) tratto(pb, ult.y1, pc, ult.y1, R.t, O, { capo0: false });
    }
    return;
  }
  const rampe = []; let cur = [], ripiano = null;
  for (const st of F.gradini) { if (st.ripiano) { if (cur.length) rampe.push(cur); cur = []; ripiano = st; continue; } cur.push(st); ripiano = null; }
  if (cur.length) rampe.push(cur);
  const fine = F.x.tipo === "gradini" && ripiano && F.x.pl > 0 ? ripiano : null;   // il pianerottolo in cima ai «gradini»
  rampe.forEach((Rm, i) => {
    const a = Rm[0], b = Rm[Rm.length - 1], ua = G.lerp(a.bordo[0], a.bordo[1], .5), ub = G.lerp(b.bordo[0], b.bordo[1], .5), dir = G.norm(G.sub(ub, ua)), n = G.perp(dir);
    const w = G.dist(a.bordo[0], a.bordo[1]) / 2 - .04, prof = G.area(a.pts) / Math.max(.01, G.dist(a.bordo[0], a.bordo[1]));
    const giu = Math.max(0, a.y1 - F.alzata);   // il piede della rampa: il pavimento o il pianerottolo da cui parte
    for (const s of lati) {
      const p0 = G.add(G.sub(ua, G.mul(dir, prof)), G.mul(n, s * w)), p1 = G.add(ub, G.mul(n, s * w));
      const p2 = fine && i === rampe.length - 1 ? G.add(p1, G.mul(dir, Math.max(0, F.x.pl - .04))) : null;
      if (!lungoMuro(p0, p1, muri)) tratto(p0, giu, p1, b.y1, R.t, O, { capo1: !p2 });
      if (p2 && !lungoMuro(p1, p2, muri)) tratto(p1, b.y1, p2, b.y1, R.t, O, { capo0: lungoMuro(p0, p1, muri) });
    }
  });
}

/**
 * Le scale del piano: { gruppo, libera() }. L = le scale (scale.js → scaleDi), h = quanto salgono, taglio = altezza dei muri tagliati (null = intere).
 */
export function costruisciScale(L, h, MS, { taglio = null, ombre = false, da = 0, fantasmi = true, muri = [] } = {}) {
  const gruppo = new THREE.Group(), geos = [];
  for (const sc of L) {
    const F = forma(sc, h), T = taglio ?? Infinity, mat = matScala(sc, F.x.tipo);
    const pieni = { s: liste(), t: liste() }, cap = { s: liste(), t: liste() }, ghost = { s: liste(), t: liste() }, ferro = [], ferroG = [], O = { fe: [], ve: [], mu: [] }, RG = ringDi(sc);
    const g = new THREE.Group(); g.userData.scala = sc.id;
    if (F.x.tipo === "botola") {   /* la scala retrattile: due montanti, i pioli e il coperchio aperto, in legno */
      const legno = [], legnoG = [], sp = (a, b, s, L1 = legno, L2 = legnoG) => {   /* una barra tagliata tra da e T: sotto piena, sopra fantasma */
        const A = [...a], B = [...b]; if (Math.max(A[1], B[1]) < da) return;
        const k = y => (y - A[1]) / (B[1] - A[1] || 1e-9), at = y => { const q = k(y); return [A[0] + (B[0] - A[0]) * q, y, A[2] + (B[2] - A[2]) * q]; };
        const lo = A[1] < da ? at(da) : A, top = Math.max(A[1], B[1]);
        if (top <= T) barra(lo, B, s, L1); else if (lo[1] >= T) barra(lo, B, s, L2); else { const m = at(T); barra(lo, m, s, L1); barra(m, B, s, L2); }
      };
      for (const m of F.montanti) sp([m.a[0], 0, m.a[1]], [m.b[0], h, m.b[1]], .055);
      for (const q of F.pioli) sp([q.a[0], q.y, q.a[1]], [q.b[0], q.y, q.b[1]], .035);
      /* il coperchio: appeso al lato dietro della botola, scende lungo la scaletta */
      const c = F.coperchio, dir = G.norm(G.sub(c.giu, G.lerp(c.a, c.b, .5))), L = F.x.l * .9, ang = Math.atan2(h * .42, h), dz = Math.sin(ang) * L, dy = Math.cos(ang) * L;
      const mid = G.lerp(c.a, c.b, .5), fondo = G.add(mid, G.mul(dir, dz + .02)), pz = new THREE.BoxGeometry(G.dist(c.a, c.b) - .02, L, .03);
      pz.translate(0, -L / 2, 0); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(fondo[0] - mid[0], -dy, fondo[1] - mid[1]).normalize());
      const yaw = Math.atan2(c.b[0] - c.a[0], c.b[1] - c.a[1]) - Math.PI / 2; pz.rotateY(yaw); pz.applyQuaternion(q); pz.translate(mid[0], h - .01, mid[1]); geos.push(pz);
      const lm = new THREE.Mesh(pz, h - dy > T ? MS.fantasma() : MS.pedata("legno")); lm.castShadow = ombre; if (!da && (fantasmi || h - dy <= T)) g.add(lm);
      const mat2 = ["legno", "metallo"].includes(sc.mat) ? sc.mat : "legno";
      if (legno.length) { const gg = unite(legno); geos.push(gg); const m = new THREE.Mesh(gg, MS.pedata(mat2)); m.castShadow = ombre; g.add(m); }
      if (legnoG.length && fantasmi) { const gg = unite(legnoG); geos.push(gg); const m = new THREE.Mesh(gg, MS.fantasma()); m.renderOrder = 3; g.add(m); }
      gruppo.add(g); continue;
    }
    for (const st of F.gradini) {
      const y1 = Math.min(st.y1, T), y0 = Math.max(st.y0, da);   // da = da che altezza (le ultime rampe viste dal buco del piano di sopra)
      if (y1 - y0 > .002) prisma(st.pts, y0, y1, st.y1 > T + .001 ? { s: pieni.s, t: cap.t } : pieni);
      if (st.y1 > T + .001) prisma(st.pts, Math.max(st.y0, T), st.y1, ghost);
    }
    /* corrimano e montanti */
    if (F.x.tipo === "chiocciola") {
      const P = F.palo; barra([P.c[0], da, P.c[1]], [P.c[0], Math.min(h + (da ? 0 : .9), T), P.c[1]], P.r * 2, ferro);
      if (h + .9 > T) barra([P.c[0], T, P.c[1]], [P.c[0], h + .9, P.c[1]], P.r * 2, ferroG);
      const rr = F.x.r - .04, curva = [];
      if (RG.l !== "no") for (const st of F.gradini) {
        if (st.y1 < da) continue;
        const p = G.add(P.c, G.mul(G.norm(G.sub(st.pts[2], P.c)), rr)), y = st.y1;   // a metà dello spicchio, sul bordo
        const yy = y + .9; if (yy <= T) barra([p[0], y, p[1]], [p[0], yy, p[1]], .018, O.fe); else if (y < T) { barra([p[0], y, p[1]], [p[0], T, p[1]], .018, O.fe); barra([p[0], T, p[1]], [p[0], yy, p[1]], .018, ferroG); } else barra([p[0], y, p[1]], [p[0], yy, p[1]], .018, ferroG);
        curva.push(new THREE.Vector3(p[0], yy, p[1]));
      }
      if (curva.length > 2 && T === Infinity && !da) { const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curva), curva.length * 3, .022, 6, false); O.fe.push(tg); }
    } else if ((T === Infinity || F.x.tipo === "gradini") && !da) ringhiereScala(sc, F, O, muri);
    /* 0.8.28.2: lato, tipo e colore a scelta (prima: corrimano sui due lati); i «gradini» sono bassi: la ringhiera si vede anche coi muri tagliati */
    const add = (L2, mats, cast, ghostM) => {
      if (!L2.s.pos.length && !L2.t.pos.length) return;
      const gg = new THREE.BufferGeometry(), ns = L2.s.pos.length / 3, nt = L2.t.pos.length / 3;
      gg.setAttribute("position", new THREE.Float32BufferAttribute([...L2.s.pos, ...L2.t.pos], 3)); gg.setAttribute("normal", new THREE.Float32BufferAttribute([...L2.s.nor, ...L2.t.nor], 3));
      /* le coordinate della texture: la pianta (x, z), come i pavimenti (0.8.24.4: cotto, piastrelle… sulle pedate) */
      const P2 = [...L2.s.pos, ...L2.t.pos], uv = new Float32Array(P2.length / 3 * 2); for (let i = 0; i < P2.length / 3; i++) { uv[i * 2] = P2[i * 3]; uv[i * 2 + 1] = -P2[i * 3 + 2]; }
      gg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      gg.addGroup(0, ns, 0); gg.addGroup(ns, nt, 1); gg.computeBoundingSphere(); geos.push(gg);
      const m = new THREE.Mesh(gg, mats); m.castShadow = cast; m.receiveShadow = ombre && !ghostM; if (ghostM) m.renderOrder = 3; g.add(m);
    };
    const lato = F.x.tipo === "chiocciola" ? MS.pedata(mat) : MS.fianco();
    add(pieni, [lato, MS.pedata(mat)], ombre); add(cap, [lato, MS.taglio()], ombre); if (fantasmi) add(ghost, [MS.fantasma(), MS.fantasma()], false, true);
    if (ferro.length) { const gg = unite(ferro); geos.push(gg); const m = new THREE.Mesh(gg, MS.ferro()); m.castShadow = ombre; g.add(m); }
    if (O.fe.length) { const gg = unite(O.fe); geos.push(gg); const m = new THREE.Mesh(gg, MS.rg(RG.c)); m.castShadow = ombre; m.userData.rg = "fe"; g.add(m); }
    if (O.ve.length) { const gg = unite(O.ve); geos.push(gg); const m = new THREE.Mesh(gg, MS.vetro()); m.renderOrder = 2; m.userData.rg = "ve"; g.add(m); }
    if (O.mu.length) { const gg = unite(O.mu); geos.push(gg); const m = new THREE.Mesh(gg, MS.fianco()); m.castShadow = ombre; m.receiveShadow = ombre; m.userData.rg = "mu"; g.add(m); }
    if (ferroG.length && fantasmi) { const gg = unite(ferroG); geos.push(gg); const m = new THREE.Mesh(gg, MS.fantasma()); m.renderOrder = 3; g.add(m); }
    gruppo.add(g);
  }
  return { gruppo, libera: () => geos.forEach(x => x.dispose()) };
}

/**
 * La ringhiera intorno al buco del pavimento dove arriva una scala dal piano di sotto: sui lati del buco, tranne quello da cui si arriva
 * e quelli lungo un muro. fori = i buchi davvero aperti nei pavimenti (modello.js), L = le scale del piano di sotto, h = quanto salgono.
 */
export function ringhiere(L, h, fori, muri, MS, { alt = 2.7, modo = "tagliata" } = {}) {
  const gruppo = new THREE.Group(), geos = [], hp = modo === "pavimenti" ? 0 : Math.min(1, alt);
  if (!hp) return { gruppo, libera: () => {} };
  const pezzi = new Map(), O = c => pezzi.get(c) || pezzi.set(c, { fe: [], ve: [], mu: [] }).get(c);
  for (const sc of L) {
    const RG = ringDi(sc); if (!RG.buco) continue;   /* 0.8.28.2: si può togliere; stesso tipo e colore della ringhiera della scala */
    const o = O(RG.c), tipo = RG.t === "corrimano" ? "ringhiera" : RG.t;
    const F = forma(sc, h), fb = F.x.tipo === "botola" ? null : fori.find(b => b.length === F.pts.length && b.every((p, i) => G.dist(p, F.pts[i]) < 1e-6)); if (!fb) continue;
    const [A1, A2] = F.arrivo, sulMuro = (a, b) => { const c = G.lerp(a, b, .5); return muri.some(m => G.suSegmento(c, m.a, m.b).d < m.sp / 2 + .03); };
    /* 0.8.23.2: un buco tagliato dalla stanza (la scala arriva in parte fuori): la ringhiera gira solo intorno alla parte aperta */
    const PT = fb.taglio || F.pts, n = PT.length, curvo = F.x.tipo === "chiocciola" && !fb.taglio;
    for (let i = 0; i < n; i++) {
      const a = PT[i], b = PT[(i + 1) % n], c = G.lerp(a, b, .5);
      if (curvo) {   /* chiocciola: libero l'ultimo spicchio (dove si arriva) */
        const ang = Math.atan2(c[1] - F.palo.c[1], c[0] - F.palo.c[0]), fine = Math.atan2(A2[1] - F.palo.c[1], A2[0] - F.palo.c[0]), al = F.giro / F.x.n;
        let d = (fine - ang) * F.x.verso; while (d < 0) d += 2 * Math.PI; while (d >= 2 * Math.PI) d -= 2 * Math.PI;
        if (d < al * 1.8 || d > 2 * Math.PI - .2) continue;
      } else if (G.suSegmento(c, A1, A2).d < .02) continue;
      if (sulMuro(a, b)) continue;
      if (tipo === "muretto") { lastra(a, b, 0, hp, 0, hp, .1, o.mu); continue; }
      barra([a[0], hp - .04, a[1]], [b[0], hp - .04, b[1]], .045, o.fe);
      if (tipo === "vetro") { lastra(a, b, .05, hp - .06, .05, hp - .06, .02, o.ve); for (const p of [a, b]) barra([p[0], 0, p[1]], [p[0], hp - .04, p[1]], .04, o.fe); continue; }
      const L2 = G.dist(a, b), k = Math.max(1, Math.round(L2 / .12));
      for (let j = 0; j <= k; j++) { const p = G.lerp(a, b, j / k); barra([p[0], 0, p[1]], [p[0], hp - .04, p[1]], j === 0 || j === k ? .035 : .014, o.fe); }
    }
  }
  for (const [c, o] of pezzi) for (const [k, M] of [["fe", MS.rg(c)], ["ve", MS.vetro()], ["mu", MS.fianco()]]) if (o[k].length) {
    const gg = unite(o[k]); geos.push(gg); const m = new THREE.Mesh(gg, M); m.userData.rg = "buco-" + k; if (k === "ve") m.renderOrder = 2; gruppo.add(m); }
  return { gruppo, libera: () => geos.forEach(x => x.dispose()) };
}
