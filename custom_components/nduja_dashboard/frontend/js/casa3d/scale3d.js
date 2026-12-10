/* 'Nduja Dashboard — 🧪 Casa 3D (parte 4): le scale nella casa in 3D (forme da scale.js).
   - Dritta e a L: gradini pieni, come una scala in muratura, con il corrimano sui lati; a chiocciola: lastre intorno al palo,
     un montante per gradino e il corrimano a elica.
   - Con i muri «Tagliata» la scala si taglia alla stessa altezza dei muri, con la sezione scura in cima; il pezzo sopra il taglio resta
     come un'ombra trasparente, così si capisce dove va.
   - Al piano di sopra: la ringhiera intorno al buco nel pavimento (tranne dal lato dove si arriva e lungo i muri). */
import * as THREE from "../vendor/three/three.module.min.js";
import * as G from "./geometria.js";
import { forma, matScala, TEX_SCALA } from "./scale.js";
import { texPavimento } from "./modello.js";

const COL = { pietra: 0xd9d3c7, legno: 0xa9774c, metallo: 0x3b4049 };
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

/**
 * Le scale del piano: { gruppo, libera() }. L = le scale (scale.js → scaleDi), h = quanto salgono, taglio = altezza dei muri tagliati (null = intere).
 */
export function costruisciScale(L, h, MS, { taglio = null, ombre = false, da = 0, fantasmi = true } = {}) {
  const gruppo = new THREE.Group(), geos = [];
  for (const sc of L) {
    const F = forma(sc, h), T = taglio ?? Infinity, mat = matScala(sc, F.x.tipo);
    const pieni = { s: liste(), t: liste() }, cap = { s: liste(), t: liste() }, ghost = { s: liste(), t: liste() }, ferro = [], ferroG = [];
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
      for (const st of F.gradini) {
        if (st.y1 < da) continue;
        const p = G.add(P.c, G.mul(G.norm(G.sub(st.pts[2], P.c)), rr)), y = st.y1;   // a metà dello spicchio, sul bordo
        const yy = y + .9; if (yy <= T) barra([p[0], y, p[1]], [p[0], yy, p[1]], .018, ferro); else if (y < T) { barra([p[0], y, p[1]], [p[0], T, p[1]], .018, ferro); barra([p[0], T, p[1]], [p[0], yy, p[1]], .018, ferroG); } else barra([p[0], y, p[1]], [p[0], yy, p[1]], .018, ferroG);
        curva.push(new THREE.Vector3(p[0], yy, p[1]));
      }
      if (curva.length > 2 && T === Infinity && !da) { const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curva), curva.length * 3, .022, 6, false); ferro.push(tg); }
    } else if (T === Infinity && !da && F.x.tipo !== "gradini") {
      /* corrimano a 90 cm sopra lo spigolo dei gradini, sui due lati di ogni rampa */
      const rampe = []; let cur = [];
      for (const st of F.gradini) { if (st.ripiano) { if (cur.length) rampe.push(cur); cur = []; continue; } cur.push(st); }
      if (cur.length) rampe.push(cur);
      for (const R of rampe) {
        const a = R[0], b = R[R.length - 1], ua = G.lerp(a.bordo[0], a.bordo[1], .5), ub = G.lerp(b.bordo[0], b.bordo[1], .5), dir = G.norm(G.sub(ub, ua)), n = G.perp(dir);
        const w = G.dist(a.bordo[0], a.bordo[1]) / 2 - .04;
        for (const s of [1, -1]) {
          const prof = G.area(a.pts) / Math.max(.01, G.dist(a.bordo[0], a.bordo[1])), p0 = G.add(G.sub(ua, G.mul(dir, prof)), G.mul(n, s * w)), p1 = G.add(ub, G.mul(n, s * w));
          barra([p0[0], .9, p0[1]], [p1[0], b.y1 + .9, p1[1]], .04, ferro);
          for (const [p, y] of [[p0, 0], [p1, b.y1]]) barra([p[0], y, p[1]], [p[0], y + .9, p[1]], .03, ferro);
        }
      }
    }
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
  const pezzi = [];
  for (const sc of L) {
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
      barra([a[0], hp - .04, a[1]], [b[0], hp - .04, b[1]], .045, pezzi);
      const L2 = G.dist(a, b), k = Math.max(1, Math.round(L2 / .12));
      for (let j = 0; j <= k; j++) { const p = G.lerp(a, b, j / k); barra([p[0], 0, p[1]], [p[0], hp - .04, p[1]], j === 0 || j === k ? .035 : .014, pezzi); }
    }
  }
  if (pezzi.length) { const gg = unite(pezzi); geos.push(gg); gruppo.add(new THREE.Mesh(gg, MS.ferro())); }
  return { gruppo, libera: () => geos.forEach(x => x.dispose()) };
}
