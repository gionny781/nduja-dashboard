/* 'Nduja Dashboard — 🧪 Casa 3D (parte 3): i mobili nella casa in 3D, costruiti dalle forme della libreria (catalogo.js).
   Ogni mobile diventa un gruppo con poche mesh (le forme dello stesso colore unite in una sola geometria): pochi disegni per la scheda video.
   - Con i muri «tagliati» anche i mobili si tagliano alla stessa altezza, con la sezione scura in cima come i muri (stile plastico),
     tranne lampade e piante (sottili: tagliate non si capirebbe cosa sono);
     quelli tutti più in alto del taglio (i pensili) restano come un'ombra trasparente, così si vede dove sono e si possono prendere.
   - Schermi, paralumi, forno e spia della lavastoviglie hanno il loro materiale: vista3d.js li accende quando il dispositivo collegato è acceso;
     il cestello di lavatrice e asciugatrice è un gruppo a parte che gira mentre l'elettrodomestico lavora. */
import * as THREE from "../vendor/three/three.module.min.js";
import { def, misure, forme, colore } from "./catalogo.js";
import { mobiliDi, rad } from "./arreda.js";

const ACCENDE = new Set(["sch", "par", "forno", "led"]);
/** i materiali dei mobili: uno per colore, condivisi; quelli che si accendono, uno per mobile (libera() li butta tutti) */
export function materialiMobili() {
  const C = new Map();
  const fai = ([col, r, me, op]) => new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: r, metalness: me || 0, ...(op != null ? { transparent: true, opacity: op, depthWrite: false } : {}) });
  return {
    get(ruolo, mat) { const c = colore(ruolo, mat), k = c.join("|"); if (!C.has(k)) C.set(k, fai(c)); return C.get(k); },
    fai: (ruolo, mat) => fai(colore(ruolo, mat)),
    fantasma: () => C.get("_f") || C.set("_f", new THREE.MeshStandardMaterial({ color: 0x9fb6cc, roughness: .6, transparent: true, opacity: .22, depthWrite: false })).get("_f"),
    /* lo schermo acceso: una luce blu sfumata, disegnata qui (si accende con emissive in vista3d.js) */
    schermo() {
      if (C.has("_sch")) return C.get("_sch");
      const c = document.createElement("canvas"); c.width = 128; c.height = 72; const g = c.getContext("2d"), L = g.createLinearGradient(0, 72, 128, 0);
      L.addColorStop(0, "#14306e"); L.addColorStop(.55, "#2f6fd0"); L.addColorStop(1, "#6b52c9"); g.fillStyle = L; g.fillRect(0, 0, 128, 72);
      const R = g.createRadialGradient(44, 30, 2, 44, 30, 70); R.addColorStop(0, "rgba(180,220,255,.55)"); R.addColorStop(1, "rgba(180,220,255,0)"); g.fillStyle = R; g.fillRect(0, 0, 128, 72);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; C.set("_sch", tx); return tx;
    },
    libera() { C.forEach(m => m.dispose()); C.clear(); },
  };
}

/* ---------- da una forma a una geometria (taglio = altezza oltre la quale si taglia, nel sistema del mobile; null = intero) ---------- */
function geometria(f, taglio) {
  const T = taglio ?? Infinity;
  if (f.t === "b") {
    const y1 = Math.min(f.y1, T); if (y1 - f.y0 < .002) return null;
    const g = new THREE.BoxGeometry(Math.max(.001, f.x1 - f.x0), y1 - f.y0, Math.max(.001, f.z1 - f.z0)); g.translate((f.x0 + f.x1) / 2, (f.y0 + y1) / 2, (f.z0 + f.z1) / 2);
    if (f.rz) { g.translate(-f.o[0], -f.o[1], 0); g.rotateZ(f.rz); g.translate(f.o[0], f.o[1], 0); }
    return { g, cap: f.y1 > T + .001 ? { t: "b", x0: f.x0 - .002, x1: f.x1 + .002, z0: f.z0 - .002, z1: f.z1 + .002 } : null };
  }
  if (f.t === "c") {
    const y1 = Math.min(f.y1, T); if (y1 - f.y0 < .002) return null;
    const rt = f.ra + (f.rt - f.ra) * (y1 - f.y0) / Math.max(.001, f.y1 - f.y0), seg = Math.max(f.ra, f.rt) > .2 ? 32 : 18;
    const g = new THREE.CylinderGeometry(rt, f.ra, y1 - f.y0, seg); g.translate(f.x, (f.y0 + y1) / 2, f.z);
    return { g, cap: f.y1 > T + .001 ? { t: "c", x: f.x, z: f.z, r: rt + .002 } : null };
  }
  if (f.t === "cz") { if (f.y - f.ra * .5 > T) return null; const g = new THREE.CylinderGeometry(f.ra, f.ra, Math.max(.001, f.z1 - f.z0), 22); g.rotateX(Math.PI / 2); g.translate(f.x, f.y, (f.z0 + f.z1) / 2); return { g }; }
  if (f.t === "s") { if (f.y - f.ra * .3 > T) return null; const g = new THREE.SphereGeometry(f.ra, 14, 10); g.translate(f.x, f.y, f.z); return { g }; }
  if (f.t === "o") { if (f.y > T) return null; const g = new THREE.TorusGeometry(f.ra, f.tubo, 8, 32); g.translate(f.x, f.y, f.z); return { g }; }
  return null;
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
 * Un mobile: { g (gruppo già al suo posto), acc: { sch|par|forno|led: [materiali] }, ces (gruppo del cestello) | null, luce: [x,y,z] nel mondo | null, libera() }.
 * taglio = altezza del taglio dei muri (null = muri interi); MM = materialiMobili().
 */
export function costruisciMobile(m, MM, { taglio = null, ombre = false } = {}) {
  const D = def(m.k), x = misure(m), F = forme(m), geos = [], propri = [];
  const g = new THREE.Group(), dentro = new THREE.Group(); g.add(dentro); dentro.position.set(-x.w / 2, 0, -x.d / 2);
  g.position.set(m.x, x.q, m.y); g.rotation.y = -rad(+m.a || 0); g.userData.mobile = m.id;
  const T = taglio == null || D.intero ? null : taglio - x.q, fantasma = T != null && T <= .02;
  const acc = {}, perRuolo = new Map(), gruppi = new Map();   // chiave: "ces|…" o "" + materiale
  const mat = r => {
    if (fantasma) return MM.fantasma();
    if (ACCENDE.has(r)) { if (!perRuolo.has(r)) { const mm = MM.fai(r, x.mat); if (r === "sch") mm.emissiveMap = MM.schermo(); propri.push(mm); perRuolo.set(r, mm); (acc[r] = acc[r] || []).push(mm); } return perRuolo.get(r); }
    return MM.get(r, x.mat);
  };
  let perno = null;
  for (const f of F) {
    const r = geometria(f, fantasma ? null : T); if (!r) continue;
    const k = f.g || "", M = mat(f.r);
    if (k && !perno) { const c = F.find(q => q.g === k && q.t === "cz"); perno = c ? [c.x, c.y] : [x.w / 2, x.h / 2]; }
    const key = k + "|" + M.uuid; if (!gruppi.has(key)) gruppi.set(key, { k, M, L: [] }); gruppi.get(key).L.push(r.g);
    if (r.cap) {   /* la sezione scura in cima al pezzo tagliato */
      const c = r.cap, cg = c.t === "b" ? new THREE.BoxGeometry(c.x1 - c.x0, .006, c.z1 - c.z0) : new THREE.CylinderGeometry(c.r, c.r, .006, 24);
      cg.translate(c.t === "b" ? (c.x0 + c.x1) / 2 : c.x, T - .002, c.t === "b" ? (c.z0 + c.z1) / 2 : c.z);
      const Mt = MM.get("taglio"), kt = "|" + Mt.uuid; if (!gruppi.has(kt)) gruppi.set(kt, { k: "", M: Mt, L: [] }); gruppi.get(kt).L.push(cg);
    }
  }
  let ces = null;
  for (const { k, M, L } of gruppi.values()) {
    const geo = unisci(L); geos.push(geo);
    const mesh = new THREE.Mesh(geo, M); mesh.userData.mobile = m.id;
    mesh.castShadow = ombre && !D.piatto && !fantasma && !M.transparent; mesh.receiveShadow = ombre && !fantasma;
    if (k) { if (!ces) { ces = new THREE.Group(); ces.position.set(perno[0], perno[1], 0); dentro.add(ces); } geo.translate(-perno[0], -perno[1], 0); ces.add(mesh); }
    else dentro.add(mesh);
  }
  let luce = null;
  if (D.luce) { const [lx, ly, lz] = D.luce(x.w, x.d, x.h), a = rad(+m.a || 0), u = lx - x.w / 2, v = lz - x.d / 2;
    luce = [m.x + u * Math.cos(a) - v * Math.sin(a), x.q + ly, m.y + u * Math.sin(a) + v * Math.cos(a)]; }
  return { g, acc, ces, luce, fantasma, libera: () => { geos.forEach(q => q.dispose()); propri.forEach(q => q.dispose()); } };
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
