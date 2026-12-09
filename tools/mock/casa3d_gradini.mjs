// 🧪 Prova della Casa 3D · 0.8.20.10 sul finto Home Assistant (mockPiani + mockCasa3dDemo): i «gradini» (pochi gradini a scelta, col
// pianerottolo in cima, senza buco al piano di sopra), il numero di gradini scelto a mano su una scala vera, e un piano di Home Assistant
// non disegnato che non deve lasciare il vuoto tra i piani nella «Completa».
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_gradini.mjs [cartella]
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-gradini"] = process.argv;
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);
async function apri(ls) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(ls => { localStorage.clear(); localStorage.setItem("nduja_c3q", "alta");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 30, azimuth: 215 }] }));
    for (const [k, v] of Object.entries({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", ...ls })) localStorage.setItem(k, v); }, ls);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4200);
}
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const scale = () => V(async () => (await import("./js/casa3d/dati.js")).piano("terra").scale);
const misura = id => V(async id => { const d = await import("./js/casa3d/dati.js"), S = await import("./js/casa3d/scale.js"), P = await import("./js/casa3d/piani.js"); const sc = d.piano("terra").scale.find(o => o.id === id), F = S.forma(sc, P.salita("terra")); return { ...F.x, alzata: F.alzata, ripiani: F.gradini.filter(g => g.ripiano).length, gradini: F.gradini.length, su: S.saleSu(sc) }; }, id);

/* ---------- ▤ Gradini: tre gradini nel soggiorno, poi quattro col pianerottolo ---------- */
await apri({ nduja_c3q: "2d" });
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="scalini"]').click(); await pausa(500);
ok(await f.locator('[data-act="c3tipoScala"][data-v="gradini"]').count() === 1, "strumento scale: c'è «Gradini»");
await f.locator('[data-act="c3tipoScala"][data-v="gradini"]').click(); await pausa(300);
await p.mouse.click(...await da2d(1.6, 2.6)); await pausa(600);
let L = await scale(), g = L.find(o => o.tipo === "gradini");
ok(!!g, "gradini messi nel soggiorno");
let x = await misura(g.id);
ok(x.n === 3 && Math.abs(x.h - .51) < 1e-6 && !x.su, `3 gradini da 17 cm (in tutto ${Math.round(x.h * 100)} cm), non salgono al piano di sopra`);
await f.locator('[data-act="c3scN"][data-d="1"]').click(); await pausa(300);
await f.locator('[data-act="c3scPl"][data-v="1"]').click(); await pausa(300);
x = await misura(g.id);
ok(x.n === 4 && x.pl >= .8 && x.ripiani === 1 && x.gradini === 4, `4 gradini col pianerottolo in cima profondo ${Math.round(x.pl * 100)} cm (3 pedate + il pianerottolo)`);
await f.locator('[data-act="c3scNum"][data-k="alz"][data-d="-0.01"]').click(); await pausa(300);
x = await misura(g.id); ok(Math.abs(x.alz - .16) < 1e-6 && Math.abs(x.h - .64) < 1e-6, `alzata 16 cm: salgono di ${Math.round(x.h * 100)} cm`);
ok(await f.locator(".c3sc.grd").count() === 1 && (await f.locator(".c3sc.grd .c3sct").textContent()).includes("+64"), "nella pianta la scritta «+64» al posto di «SU»");
await foto("01-gradini-pianta", f.locator(".c3tela"));
/* al piano di sopra niente buco per i gradini (solo quello della scala vera) */
const giu = await V(async () => { const S = await import("./js/casa3d/scale.js"), d = await import("./js/casa3d/dati.js"); return d.piano("terra").scale.filter(S.saleSu).length; });
ok(giu === 1, "al primo piano arriva solo la scala vera");

/* ---------- il numero di gradini scelto su una scala vera ---------- */
const sc1 = (await scale()).find(o => o.tipo !== "gradini");
const n0 = (await misura(sc1.id)).n;
const c1 = await V(async id => { const d = await import("./js/casa3d/dati.js"), S = await import("./js/casa3d/scale.js"), P = await import("./js/casa3d/piani.js"); const q = S.forma(d.piano("terra").scale.find(o => o.id === id), P.salita("terra")).gradini[1].pts; return [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length]; }, sc1.id);
await p.mouse.click(...await da2d(...c1)); await pausa(500);
if (await f.locator('[data-act="c3scN"][data-d="1"]').count()) { await f.locator('[data-act="c3scN"][data-d="1"]').click(); await pausa(300); }
x = await misura(sc1.id);
ok(x.n === n0 + 1, `scala a L: ${n0} gradini calcolati → ${x.n} scelti a mano (alzata ${(x.alzata * 100).toFixed(1)} cm)`);
await f.locator('[data-act="c3scNauto"]').click(); await pausa(300);
ok((await misura(sc1.id)).n === n0, "↺ di nuovo calcolati dall'altezza");

/* ---------- 3D: i gradini col pianerottolo ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(600);
await V(() => { localStorage.setItem("nduja_c3q", "alta"); location.hash = "home"; }); await pausa(1000); await V(() => { location.hash = "casa3d"; }); await pausa(3800);
x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); let n = 0; m.V.scene.traverse(o => { if (o.userData?.scala) n++; }); return n; });
ok(x >= 2, `nel 3D le scale del piano terra: ${x}`);
await V(async () => { const m = await import("./js/casa3d/vista3d.js"); m.V.camera.position.set(4.2, 2.6, 5.2); m.V.controls.target.set(1.6, .3, 2.6); m.V.controls.update(); }); await pausa(1200);
await foto("02-gradini-3d", f.locator(".c33tela"));

/* ---------- un piano di Home Assistant non disegnato tra il terra e il primo: niente vuoto ---------- */
await apri({ nduja_c3tutti: "casa", mockFloors: JSON.stringify([{ floor_id: "terra", name: "Piano terra", level: 0 }, { floor_id: "esterno", name: "Esterno", level: null }, { floor_id: "primo", name: "Primo piano", level: 1 }]) });
x = await V(async () => { const P = await import("./js/casa3d/piani.js"), m = await import("./js/casa3d/vista3d.js"); return { q: P.quota("primo"), su: P.sopra("terra"), giu: P.sotto("primo"), y: m.V.parti.map(o => [o.f, +o.y.toFixed(2)]) }; });
ok(Math.abs(x.q - 3) < 1e-6 && x.su === "primo" && x.giu === "terra", `piano «Esterno» vuoto in mezzo: il primo piano sta a ${x.q} m, le scale salgono al primo piano (${JSON.stringify(x.y)})`);
/* …e disegnato (il giardino allo stesso livello della casa, come «Giardino Fuori» di Giovanni): stessa quota del piano terra, niente vuoto */
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani.esterno = { stanze: [{ id: "gz", nome: "Giardino", pav: "prato", fuori: "giardino", pts: [[14, 0], [22, 0], [22, 8], [14, 8]] }], muri: [], aperture: [] }; }); }); await pausa(2500);
x = await V(async () => { const P = await import("./js/casa3d/piani.js"), m = await import("./js/casa3d/vista3d.js"); return { q: P.quota("primo"), qe: P.quota("esterno"), su: P.sopra("terra"), giu: P.sotto("primo"), y: m.V.parti.map(o => [o.f, +o.y.toFixed(2)]) }; });
ok(Math.abs(x.q - 3) < 1e-6 && x.qe === 0 && x.su === "primo" && x.giu === "terra", `giardino disegnato allo stesso livello: sta a ${x.qe} m come la casa, il primo piano a ${x.q} m, le scale vanno dal terra al primo (${JSON.stringify(x.y)})`);
await foto("04-completa-giardino", f.locator(".c33tela"));
await foto("03-completa-piano-vuoto", f.locator(".c33tela"));

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
