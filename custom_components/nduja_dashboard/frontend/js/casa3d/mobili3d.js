/* 'Nduja Dashboard — 🧪 Casa 3D (parte 3): i mobili nella casa in 3D, costruiti dalle forme della libreria (catalogo.js).
   Ogni mobile diventa un gruppo con poche mesh (le forme dello stesso colore unite in una sola geometria): pochi disegni per la scheda video.
   - Con i muri «tagliati» anche i mobili si tagliano alla stessa altezza, con la sezione scura in cima come i muri (stile plastico),
     tranne lampade e piante (sottili: tagliate non si capirebbe cosa sono);
     quelli tutti più in alto del taglio (i pensili) restano come un'ombra trasparente, così si vede dove sono e si possono prendere.
   - Schermi, paralumi, forno e spia della lavastoviglie hanno il loro materiale: vista3d.js li accende quando il dispositivo collegato è acceso;
     il cestello di lavatrice e asciugatrice è un gruppo a parte che gira mentre l'elettrodomestico lavora. */
import * as THREE from "../vendor/three/three.module.min.js";
import { def, misure, forme, colore, doppiaLuce, ROSONE_COL, puntoCurva } from "./catalogo.js";
import { mobiliDi, rad } from "./arreda.js";
import { matPav } from "./modello.js";

const ACCENDE = new Set(["sch", "par", "forno", "led", "rad", "neo", "alo", "vap", "caf", "par2", "neo2", "alo2", "par3", "neo3", "alo3", "get", "bag"]);
/* 0.8.29: l'alone delle luci, il vapore e il caffè che scende non si prendono col dito (sono luce, non mobile); 0.8.39: nemmeno i getti d'acqua e la terra bagnata */
const NON_PRENDE = new Set(["alo", "vap", "caf", "alo2", "alo3", "get", "bag"]);
/* 0.8.29.1: la seconda luce (m.ent2). Se il mobile non ha già parti «…2» (il controsoffitto con un secondo tipo di luce), le parti luminose dello stesso
   tipo si dividono a turno tra le due luci: un braccio sì e uno no del lampadario, un faretto sì e uno no, un neon sì e uno no. Con una parte sola resta
   una (vista3d.js la accende con la più forte delle due). */
const LUMINOSE = ["par", "neo", "alo"];
function divisa(F) {
  if (F.some(f => /^(par|neo|alo)[23]$/.test(f.r))) return F;
  const n = {}; for (const f of F) if (LUMINOSE.includes(f.r)) n[f.r] = (n[f.r] || 0) + 1;
  const i = {};
  return F.map(f => { if (!LUMINOSE.includes(f.r) || n[f.r] < 2) return f; const k = i[f.r] = (i[f.r] || 0) + 1; return k % 2 === 0 ? { ...f, r: f.r + "2" } : f; });
}
/** i materiali dei mobili: uno per colore, condivisi; quelli che si accendono, uno per mobile (libera() li butta tutti) */
export function materialiMobili() {
  const C = new Map();
  const fai = ([col, r, me, op]) => new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: r, metalness: me || 0, ...(op != null ? { transparent: true, opacity: op, depthWrite: false } : {}) });
  return {
    get(ruolo, mat) { const c = colore(ruolo, mat), k = c.join("|"); if (!C.has(k)) C.set(k, fai(c)); return C.get(k); },
    fai: (ruolo, mat) => fai(colore(ruolo, mat)),
    /* 0.8.29: l'alone di una luce (fascio, luce sul soffitto o a terra): si somma a quello che c'è dietro, nascosto finché la luce è spenta */
    alone: () => new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, visible: false }),
    /* 0.8.29: i teli aperti (baldacchino) si vedono da tutte e due le parti */
    doppio(ruolo, mat) { const c = colore(ruolo, mat), k = "2|" + c.join("|"); if (!C.has(k)) { const m = fai(c); m.side = THREE.DoubleSide; C.set(k, m); } return C.get(k); },
    fantasma: () => C.get("_f") || C.set("_f", new THREE.MeshStandardMaterial({ color: 0x9fb6cc, roughness: .6, transparent: true, opacity: .22, depthWrite: false })).get("_f"),
    /* lo schermo acceso: una luce blu sfumata, disegnata qui (si accende con emissive in vista3d.js) */
    schermo() {
      if (C.has("_sch")) return C.get("_sch");
      const c = document.createElement("canvas"); c.width = 128; c.height = 72; const g = c.getContext("2d"), L = g.createLinearGradient(0, 72, 128, 0);
      L.addColorStop(0, "#14306e"); L.addColorStop(.55, "#2f6fd0"); L.addColorStop(1, "#6b52c9"); g.fillStyle = L; g.fillRect(0, 0, 128, 72);
      const R = g.createRadialGradient(44, 30, 2, 44, 30, 70); R.addColorStop(0, "rgba(180,220,255,.55)"); R.addColorStop(1, "rgba(180,220,255,0)"); g.fillStyle = R; g.fillRect(0, 0, 128, 72);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; C.set("_sch", tx); return tx;
    },
    libera() { C.forEach(m => m.dispose()); C.clear(); if (this.pavC) { Object.values(this.pavC.pav).forEach(m => m.dispose()); this.pavC = null; } },
  };
}

/* ---------- da una forma a una geometria (taglio = altezza oltre la quale si taglia, nel sistema del mobile; null = intero) ---------- */
function geometria(f, taglio) {
  const T = taglio ?? Infinity;
  if (f.t === "b") {
    const y1 = Math.min(f.y1, T); if (y1 - f.y0 < .002) return null;
    const g = new THREE.BoxGeometry(Math.max(.001, f.x1 - f.x0), y1 - f.y0, Math.max(.001, f.z1 - f.z0)); g.translate((f.x0 + f.x1) / 2, (f.y0 + y1) / 2, (f.z0 + f.z1) / 2);
    if (f.rz) { g.translate(-f.o[0], -f.o[1], 0); g.rotateZ(f.rz); g.translate(f.o[0], f.o[1], 0); }
    if (f.rx) { g.translate(0, -f.ox[0], -f.ox[1]); g.rotateX(f.rx); g.translate(0, f.ox[0], f.ox[1]); }   // 0.8.24.3: girata intorno all'asse x (travetti, grigliati)
    if (f.ry) { g.translate(-f.oy[0], 0, -f.oy[1]); g.rotateY(f.ry); g.translate(f.oy[0], 0, f.oy[1]); }   // 0.8.28: girata intorno all'asse verticale (le foglie della palma)
    return { g, cap: f.y1 > T + .001 ? { t: "b", x0: f.x0 - .002, x1: f.x1 + .002, z0: f.z0 - .002, z1: f.z1 + .002 } : null };
  }
  if (f.t === "c") {
    const y1 = Math.min(f.y1, T); if (y1 - f.y0 < .002) return null;
    const rt = f.ra + (f.rt - f.ra) * (y1 - f.y0) / Math.max(.001, f.y1 - f.y0), seg = Math.max(f.ra, f.rt) > .2 ? 32 : 18;
    /* th = [inizio, ampiezza] (uno spicchio: la vasca angolare), sc = [sx, sz] (ovale) */
    const g = f.th ? new THREE.CylinderGeometry(rt, f.ra, y1 - f.y0, 24, 1, !!f.ap, f.th[0], f.th[1]) : new THREE.CylinderGeometry(rt, f.ra, y1 - f.y0, seg);
    if (f.sc) g.scale(f.sc[0], 1, f.sc[1]); g.translate(f.x, (f.y0 + y1) / 2, f.z);
    return { g, cap: f.y1 > T + .001 && !f.th && !f.sc ? { t: "c", x: f.x, z: f.z, r: rt + .002 } : null };
  }
  /* cz: th = [inizio, ampiezza] (π/2, π = il mezzo cerchio di sopra: lo specchio ad arco), sc = [sx, sy] (lo specchio ovale) */
  if (f.t === "cz") { if (f.y - f.ra * .5 > T) return null; const g = f.th ? new THREE.CylinderGeometry(f.ra, f.ra, Math.max(.001, f.z1 - f.z0), 28, 1, false, f.th[0], f.th[1]) : new THREE.CylinderGeometry(f.ra, f.ra, Math.max(.001, f.z1 - f.z0), 28);
    g.rotateX(Math.PI / 2); if (f.sc) g.scale(f.sc[0], f.sc[1], 1); g.translate(f.x, f.y, (f.z0 + f.z1) / 2); return { g }; }
  if (f.t === "s") { if (f.y - f.ra * .3 > T) return null; const g = f.lp ? new THREE.SphereGeometry(f.ra, 7, 5) : new THREE.SphereGeometry(f.ra, 16, 12);   /* lp = pochi lati (foglie, fiori) */ if (f.sc) g.scale(...f.sc); g.translate(f.x, f.y, f.z); return { g }; }
  if (f.t === "o") { if (f.y > T) return null; const g = new THREE.TorusGeometry(f.ra, f.tubo, 8, 32); g.translate(f.x, f.y, f.z); return { g }; }
  if (f.t === "pz") return prisma(f, T);
  return null;
}
/** il prisma con la cima inclinata (mobili sotto il tetto): il profilo di fianco (z, y), tagliato all'altezza T, tirato lungo x */
function prisma(f, T) {
  let P = [[f.z0, f.y0], [f.z1, f.y0], [f.z1, f.yf], [f.z0, f.yb]];
  if (Math.max(f.yb, f.yf) > T) {   /* il profilo tagliato da y ≤ T (Sutherland–Hodgman con un solo lato) */
    const Q = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], da = a[1] <= T, db = b[1] <= T;
      if (da) Q.push(a);
      if (da !== db) { const k = (T - a[1]) / (b[1] - a[1]); Q.push([a[0] + (b[0] - a[0]) * k, T]); }
    }
    P = Q;
  }
  if (P.length < 3 || Math.max(...P.map(p => p[1])) - f.y0 < .002) return null;
  const pos = [], x0 = f.x0, x1 = f.x1, v = (x, p) => pos.push(x, p[1], p[0]);
  for (let i = 1; i < P.length - 1; i++) { v(x0, P[0]); v(x0, P[i]); v(x0, P[i + 1]); v(x1, P[0]); v(x1, P[i + 1]); v(x1, P[i]); }   // i due fianchi
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; v(x0, a); v(x1, a); v(x1, b); v(x0, a); v(x1, b); v(x0, b); }   // il giro
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  const top = P.filter(p => Math.abs(p[1] - T) < 1e-6).map(p => p[0]);
  return { g, cap: top.length >= 2 ? { t: "b", x0: x0 - .002, x1: x1 + .002, z0: Math.min(...top) - .002, z1: Math.max(...top) + .002 } : null };
}
/** unisce le geometrie (stesso materiale) in una sola */
function unisci(L) {
  const G = L.map(g => { const x = g.index ? g.toNonIndexed() : g; if (x !== g) g.dispose(); return x; });
  let n = 0; for (const g of G) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const g of G) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); }
  const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.BufferAttribute(pos, 3)); r.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); r.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); r.computeBoundingSphere(); return r;
}

/**
 * Un mobile: { g (gruppo già al suo posto), acc: { sch|par|forno|led: [materiali] }, ces, ces2 (i gruppi dei cestelli: il secondo nei mobili con due macchine) | null, luce: [x,y,z] nel mondo | null, libera() }.
 * taglio = altezza del taglio dei muri (null = muri interi); MM = materialiMobili().
 */
export function costruisciMobile(m, MM, { taglio = null, ombre = false, semplice = false } = {}) {
  const D = def(m.k), x = misure(m), F0 = forme(m, semplice ? { semplice: true } : undefined), F = doppiaLuce(D) && m.ent2 ? divisa(F0) : F0, geos = [], propri = [];
  const g = new THREE.Group(), dentro = new THREE.Group(); g.add(dentro); dentro.position.set(-x.w / 2, 0, -x.d / 2);
  g.position.set(m.x, x.q, m.y); g.rotation.y = -rad(+m.a || 0); g.userData.mobile = m.id;
  const T = taglio == null || D.intero ? null : taglio - x.q, fantasma = T != null && T <= .02;
  const acc = {}, perRuolo = new Map(), gruppi = new Map();   // chiave: "ces|…" o "" + materiale
  const mat = r => {
    if (fantasma && !(D.velo && ACCENDE.has(r))) return MM.fantasma();   // 0.8.29: il controsoffitto tagliato resta un'ombra, ma i neon si vedono
    if (ACCENDE.has(r)) { if (!perRuolo.has(r)) { const mm = /^alo[23]?$/.test(r) ? MM.alone() : MM.fai(r.replace(/(par|neo)[23]$/, "$1"), x.mat); if (r === "sch") mm.emissiveMap = MM.schermo(); propri.push(mm); perRuolo.set(r, mm); (acc[r] = acc[r] || []).push(mm); } return perRuolo.get(r); }
    return MM.get(r, x.mat);
  };
  const perni = {};   // per ogni gruppo che gira (ces, ces2): il centro dell'oblò
  for (const f of F) {
    if (f.solo2d) continue;   // 0.8.29.3: le linee del rosone per la pianta (nel 3D c'è il disegno vero)
    const r = geometria(f, fantasma ? null : T); if (!r) continue;
    const k = f.g || "", M = f.ap && !fantasma ? MM.doppio(f.r, x.mat) : mat(f.r);
    if (k && !perni[k]) { const c = F.find(q => q.g === k && q.t === "cz"); const pv = F.find(q => q.g === k && q.pv)?.pv; perni[k] = D.perno?.[k] ? D.perno[k](x.w, x.d, x.h, x) : pv ? pv : c ? [c.x, c.y] : [x.w / 2, x.h / 2]; }   // 0.8.49: pv = il perno scritto nella forma (le lamelle della pergola)
    const key = k + "|" + M.uuid; if (!gruppi.has(key)) gruppi.set(key, { k, M, L: [], r: f.r }); gruppi.get(key).L.push(r.g);
    if (r.cap) {   /* la sezione scura in cima al pezzo tagliato */
      const c = r.cap, cg = c.t === "b" ? new THREE.BoxGeometry(c.x1 - c.x0, .006, c.z1 - c.z0) : new THREE.CylinderGeometry(c.r, c.r, .006, 24);
      cg.translate(c.t === "b" ? (c.x0 + c.x1) / 2 : c.x, T - .002, c.t === "b" ? (c.z0 + c.z1) / 2 : c.z);
      const Mt = MM.get("taglio"), kt = "|" + Mt.uuid; if (!gruppi.has(kt)) gruppi.set(kt, { k: "", M: Mt, L: [] }); gruppi.get(kt).L.push(cg);
    }
  }
  /* 0.8.28.3, vialetto: una lastra col motivo del pavimento scelto, coordinate in metri (come i pavimenti delle stanze) */
  if (D.pavim && !fantasma && x.vc) {   /* 〰️ 0.8.29.3: il vialetto in curva: una lastra a corona (estrusa), il motivo in metri sopra, il fianco in cemento */
    const y = Math.max(.005, x.h), vc = x.vc, N = Math.max(8, Math.ceil(vc.th * (vc.r + vc.lar) / .15)), sh = new THREE.Shape();
    for (let i = 0; i <= N; i++) { const q = puntoCurva(vc, vc.r + vc.lar, vc.th * i / N); if (i) sh.lineTo(q[0], q[1]); else sh.moveTo(q[0], q[1]); }
    for (let i = N; i >= 0; i--) { const q = puntoCurva(vc, vc.r, vc.th * i / N); sh.lineTo(q[0], q[1]); }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: y, bevelEnabled: false, curveSegments: 1 }); geo.rotateX(Math.PI / 2); geo.translate(0, y, 0); geos.push(geo);
    MM.pavC = MM.pavC || { pav: {} }; const mp = new THREE.Mesh(geo, [matPav(MM.pavC, x.pav || "porfido"), MM.get("c", "cemento")]); mp.receiveShadow = ombre; mp.userData.mobile = m.id; dentro.add(mp);
  } else if (D.pavim && !fantasma) {
    const y = Math.max(.005, x.h), geo = new THREE.BufferGeometry(), w = x.w, d = x.d;
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, y, 0, 0, y, d, w, y, d, w, y, 0]), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 0, -d, w, -d, w, 0]), 2)); geo.setIndex([0, 1, 2, 0, 2, 3]); geos.push(geo);
    MM.pavC = MM.pavC || { pav: {} }; const mp = new THREE.Mesh(geo, matPav(MM.pavC, x.pav || "porfido")); mp.receiveShadow = ombre; mp.userData.mobile = m.id; dentro.add(mp);
    const sk = new THREE.BoxGeometry(w, y, d); sk.translate(w / 2, y / 2 - .002, d / 2); geos.push(sk);
    const ms = new THREE.Mesh(sk, MM.get("c", "cemento")); ms.userData.mobile = m.id; dentro.add(ms);
  }
  /* 🧱 0.8.29.3, rosone: il disegno sul canvas, appena sopra la lastra (tondo: il fuori trasparente) */
  if (D.rosone && !fantasma) {
    const y = Math.max(.003, x.h) + .0015, geo = new THREE.PlaneGeometry(x.w, x.d); geo.rotateX(-Math.PI / 2); geo.translate(x.w / 2, y, x.d / 2); geos.push(geo);
    const mm = new THREE.MeshStandardMaterial({ map: texRosone(x), roughness: .88, metalness: 0, ...(x.forma === "tondo" ? { transparent: true, alphaTest: .5 } : {}), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    propri.push(mm); const mr = new THREE.Mesh(geo, mm); mr.receiveShadow = ombre; mr.userData.mobile = m.id; dentro.add(mr);
  }
  const giri = {};
  for (const { k, M, L, r } of gruppi.values()) {
    const geo = unisci(L); geos.push(geo);
    const mesh = new THREE.Mesh(geo, M); mesh.userData.mobile = m.id; if (NON_PRENDE.has(r)) mesh.raycast = () => {};
    mesh.castShadow = ombre && !D.piatto && !fantasma && !M.transparent; mesh.receiveShadow = ombre && !fantasma;
    if (k) { const p = perni[k], pz = p[2] || 0; if (!giri[k]) { giri[k] = new THREE.Group(); giri[k].position.set(p[0], p[1], pz); if (D.giro?.[k]) giri[k].rotation.x = D.giro[k]; dentro.add(giri[k]); } geo.translate(-p[0], -p[1], -pz); giri[k].add(mesh); }
    else dentro.add(mesh);
  }
  const ces = giri.ces || Object.values(giri)[0] || null, ces2 = giri.ces2 || null;
  let luce = null;
  if (D.luce) { const [lx, ly, lz] = D.luce(x.w, x.d, x.h, x), a = rad(+m.a || 0), u = lx - x.w / 2, v = lz - x.d / 2;
    luce = [m.x + u * Math.cos(a) - v * Math.sin(a), x.q + ly, m.y + u * Math.sin(a) + v * Math.cos(a)]; }
  return { g, acc, ces, ces2, giri, luce, fantasma, libera: () => { geos.forEach(q => q.dispose()); propri.forEach(q => q.dispose()); } };
}

/** tutti i mobili del piano: { gruppo, items: Map(id → { m, D, ...costruisciMobile }), libera() } */
export function costruisciArredo(P, MM, opz = {}) {
  const gruppo = new THREE.Group(), items = new Map();
  for (const m of mobiliDi(P)) {
    try { const x = costruisciMobile(m, MM, opz); gruppo.add(x.g); items.set(m.id, { m, D: def(m.k), ...x }); }
    catch (e) { console.warn("casa3d mobile 3D", m.k, e); }
  }
  return { gruppo, items, libera: () => items.forEach(x => x.libera()) };
}

/* ================= 0.8.29.3: 🧱 il disegno del rosone (fatto qui, su un canvas da 512 px; uno per forma, disegno e colore) ================= */
const ROS = new Map();
export function texRosone(x) {
  const forma = x.forma === "tondo" ? "tondo" : "quadrato", dis = ["venti", "cerchi"].includes(x.disegno) ? x.disegno : "stella", col = ROSONE_COL[x.colore] ? x.colore : "scuro", k = forma + dis + col;
  if (ROS.has(k)) return ROS.get(k);
  const n = 512, cv = document.createElement("canvas"); cv.width = cv.height = n; const g = cv.getContext("2d"), c = n / 2, [scuro, chiaro] = ROSONE_COL[col];
  /* il fondo: pietra chiara con la grana, come il cemento stampato intorno */
  g.fillStyle = "#cdbfa6"; if (forma === "tondo") { g.beginPath(); g.arc(c, c, c - 1, 0, 7); g.fill(); g.save(); g.clip(); } else g.fillRect(0, 0, n, n);
  let sm = 7; const r = () => (sm = (sm * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${r() < .5 ? "255,250,240" : "80,70,60"},${.05 + r() * .07})`; g.fillRect(r() * n, r() * n, 2, 2); }
  const linea = (w, s = scuro) => { g.strokeStyle = s; g.lineWidth = w; g.lineJoin = "round"; };
  const poli = (P, f) => { g.beginPath(); P.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); if (f) { g.fillStyle = f; g.fill(); } g.stroke(); };
  const pt = (a, rr) => [c + Math.cos(a) * rr, c - Math.sin(a) * rr];
  if (forma === "quadrato") { linea(10); g.strokeRect(9, 9, n - 18, n - 18); linea(3); g.strokeRect(24, 24, n - 48, n - 48); }
  else { linea(10); g.beginPath(); g.arc(c, c, c - 9, 0, 7); g.stroke(); linea(3); g.beginPath(); g.arc(c, c, c - 24, 0, 7); g.stroke(); }
  if (dis === "stella") {
    const Rr = forma === "quadrato" ? c - 30 : c - 30;
    linea(6); poli([0, 1, 2, 3].map(i => pt(i * Math.PI / 2, Rr)), "#d8cbb2");   // il rombo
    /* la stella a 8 punte: due quadrati, uno girato di 45°, con le punte a spicchi chiari e scuri */
    const Rs = Rr * .78, ri = Rs * .42;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, p = pt(a, Rs), l = pt(a - Math.PI / 8, ri), q = pt(a + Math.PI / 8, ri), o = [c, c];
      linea(2.5); poli([o, l, p], i % 2 ? chiaro : scuro); poli([o, p, q], i % 2 ? scuro : chiaro); }
    linea(4); g.beginPath(); g.arc(c, c, ri * .48, 0, 7); g.fillStyle = "#d8cbb2"; g.fill(); g.stroke();
  } else if (dis === "venti") {
    const Rr = c - 34; linea(4); g.beginPath(); g.arc(c, c, Rr * .78, 0, 7); g.stroke();
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, rr = i % 4 === 0 ? Rr : i % 2 === 0 ? Rr * .72 : Rr * .5, w = Math.PI / (i % 4 === 0 ? 14 : 18), p = pt(a, rr), l = pt(a - w * 2.2, rr * .16), q = pt(a + w * 2.2, rr * .16);
      linea(2); poli([[c, c], l, p], i % 2 ? "#d8cbb2" : chiaro); poli([[c, c], p, q], i % 2 ? chiaro : scuro); }
    linea(3); g.beginPath(); g.arc(c, c, Rr * .1, 0, 7); g.fillStyle = scuro; g.fill(); g.stroke();
  } else {
    const Rr = c - 34;
    for (const [k2, f] of [[1, chiaro], [.8, "#d8cbb2"], [.6, scuro], [.42, "#d8cbb2"], [.24, chiaro]]) { linea(4); g.beginPath(); g.arc(c, c, Rr * k2, 0, 7); g.fillStyle = f; g.fill(); g.stroke(); }
    linea(3); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, p = pt(a, Rr * .8), q = pt(a, Rr); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
    linea(3); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8, p = pt(a, Rr * .42), q = pt(a, Rr * .6); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
  }
  if (forma === "tondo") g.restore();
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; ROS.set(k, tx); return tx;
}
