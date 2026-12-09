/* 'Nduja Dashboard — 🧪 Casa 3D (0.8.20.3): il sottotetto nella casa in 3D.
   - il soffitto inclinato, appena accennato (trasparente), quando si guarda il sottotetto da solo con i muri interi: si capisce dove
     scende il tetto senza coprire le stanze;
   - i lucernari (lucernari.js) sulla falda: telaio grigio e vetro che si alza quando il sensore dice «aperto» (o il motore è aperto). */
import * as THREE from "../vendor/three/three.module.min.js";
import * as G from "./geometria.js";
import { alChiuso } from "./falde.js";
import { lucernariDi, posto } from "./lucernari.js";

/** il soffitto: i triangoli della griglia delle falde dentro le stanze, all'altezza del soffitto (sof.h) */
export function costruisciSoffitto(P, sof) {
  /* 0.8.21.1: sof.nodo con il soffitto piano della stanza (stanza.soff) della cella: tra due stanze lo scalino sta sul muro */
  const g = sof.g, R = alChiuso(P), pos = []; let capC = Infinity; const h = (i, j) => sof.nodo ? sof.nodo(i, j, capC) : Math.max(sof.min, Math.min(sof.cap, g.H[g.hid(i, j)]));
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const c = [(g.xs[i] + g.xs[i + 1]) / 2, (g.ys[j] + g.ys[j + 1]) / 2]; if (!g.T[g.id(i, j)] || !R.some(s => G.dentro(c, s.pts))) continue;
    capC = sof.capCella ? sof.capCella(i, j) : Infinity;
    const v = (ii, jj) => [g.xs[ii], h(ii, jj), g.ys[jj]], a = v(i, j), b = v(i + 1, j), cc = v(i + 1, j + 1), d = v(i, j + 1);
    if (g.dg?.[g.id(i, j)]) pos.push(...a, ...d, ...b, ...b, ...d, ...cc); else pos.push(...a, ...cc, ...b, ...a, ...d, ...cc);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: .9, transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 3; m.userData.soffitto = true;
  return { mesh: m, libera: () => { geo.dispose(); mat.dispose(); } };
}

/**
 * I lucernari del piano P sul soffitto sof: { gruppo, items: [{ l, pivot, c }], libera() }.
 * Ogni lucernario sta in un gruppo girato come la falda (x di traverso, y perpendicolare alla falda, z verso la gronda);
 * il vetro gira intorno al lato alto (pivot.rotation.x, da 0 a −0,5 rad).
 */
export function costruisciLucernari(P, sof, M, { ombre = false } = {}) {
  const gruppo = new THREE.Group(), items = [], geos = [];
  const telaio = new THREE.MeshStandardMaterial({ color: 0x4b5058, roughness: .5, metalness: .35 });
  const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); geos.push(g); return g; };
  for (const l of lucernariDi(P)) {
    const x = posto(l, sof), k = x.k, e1 = new THREE.Vector3(x.u[0], k, x.u[1]).normalize(), e2 = new THREE.Vector3(x.n[0], 0, x.n[1]).normalize();
    const su = new THREE.Vector3().crossVectors(e2, e1).normalize(), giu = e1.clone().negate();
    const o = new THREE.Group(); o.matrixAutoUpdate = true;
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(e2, su, giu)); o.position.set(x.c[0], x.hc + .02, x.c[1]);
    const W = l.w, L = l.l, f = .07, sp = .08;
    /* il telaio: quattro listelli */
    for (const g of [box(W, sp, f, 0, sp / 2, -L / 2 + f / 2), box(W, sp, f, 0, sp / 2, L / 2 - f / 2), box(f, sp, L - 2 * f, -W / 2 + f / 2, sp / 2, 0), box(f, sp, L - 2 * f, W / 2 - f / 2, sp / 2, 0)]) {
      const m = new THREE.Mesh(g, telaio); m.castShadow = ombre; o.add(m);
    }
    /* il vetro con la sua cornice, intorno al lato alto */
    const pivot = new THREE.Group(); pivot.position.set(0, sp, -L / 2 + f); o.add(pivot);
    const vetro = new THREE.Mesh(box(W - 2 * f, .02, L - 2 * f, 0, .01, (L - 2 * f) / 2), M.vetro); pivot.add(vetro);
    const bordo = new THREE.Mesh(box(W - 2 * f + .02, .03, .04, 0, .015, L - 2 * f - .02), telaio); pivot.add(bordo);
    gruppo.add(o); items.push({ l, pivot, c: x.c, h: x.hc });
  }
  return { gruppo, items, libera: () => { geos.forEach(g => g.dispose()); telaio.dispose(); } };
}
