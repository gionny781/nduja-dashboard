// 🏠 Prova della Casa 3D · 0.8.25 sul finto Home Assistant (mockPiani + mockCasa3dDemo): la casa rialzata da terra.
// Con rialzo 0 tutto come prima; con 50 cm: il terreno e il piano «giardino» allo stesso livello scendono di 50 cm, sotto le stanze lo zoccolo
// pieno fino a terra, i muri esterni con lo zoccolo (intonaco, pietra o mattoni), i «gradini» fuori dalle stanze che partono da terra
// (3 da 16,7 cm, calcolati dal rialzo) e quelli col numero scelto a mano che restano come sono; la sezione con il terreno più in basso.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/casa3d_rialzo.mjs [cartella]
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-rialzo"] = process.argv;
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);
const FLOORS = JSON.stringify([{ floor_id: "terra", name: "Piano terra", level: 0 }, { floor_id: "esterno", name: "Giardino Fuori", level: 0 }, { floor_id: "primo", name: "Primo piano", level: 1 }]);
async function apri(ls) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(ls => { localStorage.clear(); localStorage.setItem("nduja_c3q", "alta");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 30, azimuth: 215 }] }));
    for (const [k, v] of Object.entries({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", ...ls })) localStorage.setItem(k, v); }, ls);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4200);
}
/** quanto scende ogni cosa nel 3D (y più bassa nel mondo) */
const scena = () => V(async () => {
  const m = await import("./js/casa3d/vista3d.js"), T = m.V.scene, THREE = await import("./js/vendor/three/three.module.min.js"), box = o => new THREE.Box3().setFromObject(o);
  const r = { terreno: null, scale: {}, zoccolo: 0, stanze: [], parti: m.V.parti.map(o => [o.f, +o.y.toFixed(3)]) };
  T.updateMatrixWorld(true);
  T.traverse(o => {
    if (o.userData?.terreno) r.terreno = +box(o).max.y.toFixed(3);
    if (o.userData?.scala) { const B = box(o); r.scale[o.userData.scala] = [+B.min.y.toFixed(3), +B.max.y.toFixed(3)]; }
    if (o.userData?.stanza && o.isMesh) r.stanze.push([o.userData.stanza, +box(o).min.y.toFixed(3)]);
    if (o.isMesh && [].concat(o.material).some(x => x?.color?.getHex?.() === 0xa65a3f)) r.zoccolo++;
  });
  return r;
});
const metti = () => V(async () => {
  const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js");
  const P = d.piano("terra"), B = G.riquadro(P.stanze.filter(s => !s.fuori).flatMap(s => s.pts));
  d.muta(dd => {
    dd.piani.esterno = { stanze: [{ id: "gz", nome: "Giardino", pav: "prato", fuori: "giardino", pts: [[B.x1 + 2, B.y0], [B.x1 + 9, B.y0], [B.x1 + 9, B.y1], [B.x1 + 2, B.y1]] }], muri: [], aperture: [] };
    const T = dd.piani.terra; T.scale = [...(T.scale || []).filter(s => !/^gr/.test(s.id)),
      { id: "grT", tipo: "gradini", x: (B.x0 + B.x1) / 2, y: B.y1 + .6, a: 0, w: 1.2 },          // fuori, davanti alla casa: partono da terra
      { id: "grN", tipo: "gradini", x: B.x0 + 1.5, y: B.y1 + .6, a: 0, w: 1, n: 2 }];            // fuori, ma con 2 gradini scelti a mano: restano come sono
    dd.cfg = { ...dd.cfg, terreno: "prato" };
  });
  return B;
});

/* ---------- 1) rialzo 0: tutto come prima ---------- */
await apri({ mockFloors: FLOORS, nduja_c3tutti: "casa" });
await metti(); await pausa(3000);
let s = await scena(), q = await V(async () => { const P = await import("./js/casa3d/piani.js"); return { t: P.quota("terra"), e: P.quota("esterno"), p: P.quota("primo"), r: P.rialzo() }; });
ok(q.r === 0 && q.t === 0 && q.e === 0 && Math.abs(q.p - 3) < 1e-6, `senza rialzo: piano terra e giardino a 0, primo piano a ${q.p} m`);
ok(s.terreno != null && s.terreno > -.3 && s.terreno < -.1, `senza rialzo il prato sta appena sotto il pavimento (${s.terreno} m)`);
ok(s.scale.grT && Math.abs(s.scale.grT[0]) < .01 && Math.abs(s.scale.grT[1] - .51) < .02, `senza rialzo i gradini partono dal pavimento (${JSON.stringify(s.scale.grT)})`);
ok(s.zoccolo === 0, "senza rialzo nessuno zoccolo");
await foto("01-rialzo-0", f.locator(".c33tela"));

/* ---------- 2) ⚙️: rialzo 50 cm e zoccolo in mattoni ---------- */
await f.locator('[data-act="c3cfg"]').first().click(); await pausa(700);
ok(await f.locator('[data-chg="c3rialzo"]').count() === 1, "⚙️ ha «Rialzo da terra» accanto a «Intorno»");
ok(await f.locator('[data-act="c3zoccolo"]').count() === 0, "con rialzo 0 la scelta dello zoccolo non c'è");
await f.locator('[data-chg="c3rialzo"]').fill("250"); await f.locator('[data-chg="c3rialzo"]').dispatchEvent("change"); await pausa(500);
ok((await V(async () => (await import("./js/casa3d/dati.js")).cfg().rialzo)) == null, "250 cm rifiutato (al massimo 200)");
await f.locator('[data-chg="c3rialzo"]').fill("50"); await f.locator('[data-chg="c3rialzo"]').dispatchEvent("change"); await pausa(700);
ok(await f.locator('[data-act="c3zoccolo"]').count() === 3, "con il rialzo compare lo zoccolo: intonaco, pietra, mattoni");
await f.locator('[data-act="c3zoccolo"][data-v="mattoni"]').click(); await pausa(500);
const c = await V(async () => (await import("./js/casa3d/dati.js")).cfg());
ok(c.rialzo === .5 && c.zoccolo === "mattoni", `salvati rialzo ${c.rialzo} m e zoccolo ${c.zoccolo}`);
await foto("02-cfg", f.locator("#sheet"));
await V(() => document.querySelector('[data-act="sheetClose"]')?.click()); await pausa(2500);

/* ---------- 3) il 3D con 50 cm ---------- */
s = await scena(); q = await V(async () => { const P = await import("./js/casa3d/piani.js"); return { t: P.quota("terra"), e: P.quota("esterno"), p: P.quota("primo") }; });
ok(q.t === 0 && q.e === -.5 && Math.abs(q.p - 3) < 1e-6, `il piano terra resta a 0, il giardino scende a ${q.e} m, il primo piano non si muove (${q.p} m)`);
ok(s.parti.find(x => x[0] === "esterno")?.[1] === -.5, `nella «Completa» il giardino sta a −0,50 m (${JSON.stringify(s.parti)})`);
ok(s.terreno != null && s.terreno < -.5 && s.terreno > -.53, `il prato è sceso: sta appena sotto lo zoccolo (${s.terreno} m)`);
const dentro = s.stanze.filter(([id, y]) => id !== "gz" && y < 1), giu = Math.max(...dentro.map(x => x[1]));
ok(dentro.length && giu <= -.5, `sotto le stanze il pieno arriva a terra (le stanze del piano terra fino a ${giu} m)`);
ok(s.zoccolo > 3, `zoccolo in mattoni sotto i muri esterni e sotto le stanze (${s.zoccolo} pezzi)`);
ok(s.scale.grT && Math.abs(s.scale.grT[0] + .5) < .01 && Math.abs(s.scale.grT[1]) < .01, `i gradini davanti alla casa partono da terra e arrivano al pavimento (${JSON.stringify(s.scale.grT)})`);
const nT = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); let n = 0; m.V.scene.traverse(o => { if (o.userData?.scala === "grT") o.traverse(x => { if (x.isMesh) n++; }); }); return n; });
ok(s.scale.grN && Math.abs(s.scale.grN[0]) < .01 && Math.abs(s.scale.grN[1] - .34) < .02, `quelli con 2 gradini scelti a mano restano come sono (${JSON.stringify(s.scale.grN)})`);
const sc = await V(async () => { const d = await import("./js/casa3d/dati.js"); return d.piano("terra").scale.find(x => x.id === "grT"); });
ok(sc && sc.n == null && sc.alz == null, "il disegno dei gradini non cambia (il numero si calcola solo per il 3D)");
await V(async () => { const m = await import("./js/casa3d/vista3d.js"); m.V.camera.position.set(-9, 5.5, 21); m.V.controls.target.set(5, 0, 4); m.V.controls.update(); }); await pausa(1500);
await foto("03-rialzo-50-mattoni", f.locator(".c33tela"));
/* 0.8.29.2: nel giardino un garage (stanza al chiuso, senza scale): la casa resta rialzata, il giardino col garage sta giù */
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const z = dd.piani.esterno.stanze[0].pts, x0 = z[0][0], y0 = z[0][1];
  dd.piani.esterno.stanze.push({ id: "gar", nome: "Garage", pav: "pietra", pts: [[x0, y0 - 6], [x0 + 5, y0 - 6], [x0 + 5, y0 - 1], [x0, y0 - 1]] }); }); }); await pausa(2600);
s = await scena(); q = await V(async () => { const P = await import("./js/casa3d/piani.js"); return { t: P.quota("terra"), e: P.quota("esterno") }; });
ok(q.t === 0 && q.e === -.5, `col garage nel giardino: la casa resta a 0 e il giardino a ${q.e} m`);
ok(s.scale.grT && Math.abs(s.scale.grT[0] + .5) < .01 && Math.abs(s.scale.grT[1]) < .01, `col garage nel giardino i gradini partono ancora da terra (${JSON.stringify(s.scale.grT)})`);
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani.esterno.stanze = dd.piani.esterno.stanze.filter(o => o.id !== "gar"); }); }); await pausa(2000);
/* pietra e intonaco */
for (const z of ["pietra", "intonaco"]) {
  await V(async z => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.cfg = { ...dd.cfg, zoccolo: z }; }); }, z); await pausa(2600);
  await V(async () => { const m = await import("./js/casa3d/vista3d.js"); m.V.camera.position.set(-9, 5.5, 21); m.V.controls.target.set(5, 0, 4); m.V.controls.update(); }); await pausa(1200);
  await foto("04-zoccolo-" + z, f.locator(".c33tela"));
}

/* ---------- 4) un piano da solo e la sezione ---------- */
await apri({ mockFloors: FLOORS, nduja_c3tutti: "uno" });
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.cfg = { ...dd.cfg, rialzo: .5, terreno: "prato" }; }); }); await pausa(3000);
s = await scena();
ok(s.terreno != null && s.terreno < -.5, `il piano terra da solo: anche qui il prato è più giù (${s.terreno} m)`);
const X = await V(async () => { const S = await import("./js/casa3d/sezione.js"); const x = S.calcola(); const v = S.svgSezione(x); return { r: x.rialzo, y0: x.y0, ok: !v.vuoto && v.svg.length > 500 }; });
ok(X.r === .5 && X.y0 <= -.6 && X.ok, `la sezione: terreno a −0,50 m e lo zoccolo (y0 = ${X.y0})`);

/* ---------- 5) di nuovo a 0: si toglie e tutto torna come prima ---------- */
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { delete dd.cfg.rialzo; }); }); await pausa(2600);
s = await scena();
ok(s.terreno > -.3 && s.zoccolo === 0, "rialzo tolto: il prato torna su, nessuno zoccolo");

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
