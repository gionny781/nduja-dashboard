// 🧪 Prova della Casa 3D · 0.8.21 sul finto Home Assistant (mockCasa3dDemo), le richieste di Fabrizio: ⇆ mobili specchiati (divano ad angolo
// con la penisola dall'altra parte), 🌳 esterno e giardino (gazebo e pergola con le luci, tavolo, ombrellone, lettino, barbecue, piscina) e
// 🤖 il robot aspirapolvere che gira per la stanza mentre pulisce e torna alla base.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_fuori.mjs [cartella]
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-fuori"] = process.argv;
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { errori++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["below_horizon", { elevation: -10, azimuth: 280 }], "light.gazebo": ["on", { friendly_name: "Luci gazebo", brightness: 255, rgb_color: [255, 120, 40], supported_color_modes: ["rgb"], color_mode: "rgb" }] })); });
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);

/* ---------- ⇆ specchiare il divano ad angolo ---------- */
const xs = await V(async () => { const C = await import("./js/casa3d/catalogo.js"); const r = sx => C.forme({ k: "divano_angolo", sx }).filter(q => q.t === "b" && q.z1 > 1.2).map(q => +((q.x0 + q.x1) / 2).toFixed(2)); return { no: r(0), si: r(1), w: C.misure({ k: "divano_angolo" }).w }; });
ok(xs.no.length > 2 && xs.no.every((x, i) => Math.abs(x + xs.si[i] - xs.w) < .015), `divano ad angolo specchiato: ogni pezzo dall'altra parte (x ${xs.no} → ${xs.si})`);
const nsx = await V(async () => { const C = await import("./js/casa3d/catalogo.js"); return C.tipi().filter(k => C.def(k).asimm).length; });
ok(nsx >= 15, `${nsx} mobili si possono specchiare`);

/* ---------- 🌳 esterno e giardino, il robot ---------- */
const cat = await V(async () => { const C = await import("./js/casa3d/catalogo.js"); return C.tipi().filter(k => C.def(k).cat === "esterno"); });
ok(["gazebo", "pergola", "tavolo_esterno", "ombrellone", "lettino_sole", "barbecue", "piscina_fuori_terra"].every(k => cat.includes(k)), "🌳 Esterno e giardino: " + cat.join(", "));
const ids = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js");
  d.muta(dd => { dd.piani[f0].stanze.push({ id: "gia", nome: "Giardino", pav: "prato", fuori: "giardino", pts: [[13, 0], [22, 0], [22, 10], [13, 10]] }); });
  const g = u.posa("gazebo", [16, 3], f0), r = u.posa("robot_aspirapolvere", [3, 2.4], f0), dv = u.posa("divano_angolo", [17, 8], f0);
  d.muta(dd => { const M = dd.piani[f0].mobili; M.find(o => o.id === g.id).ent = "light.gazebo"; M.find(o => o.id === dv.id).sx = 1; });
  return { g: g.id, r: r.id, ent: r.ent }; }, f0);
ok(ids.ent?.startsWith("vacuum."), `robot nel soggiorno collegato da solo a ${ids.ent}`);
await pausa(2500);
const gz = await V(async id => (await import("./js/casa3d/vista3d.js")).V.arr.items.get(id).acc.par?.[0]?.emissiveIntensity ?? 0, ids.g);
ok(gz > .5, `gazebo con le luci accese (${gz.toFixed(2)})`);
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(19.5, 5, 9.5); v.V.controls.target.set(16.5, 1, 3.5); v.V.controls.update(); }); await pausa(1300);
await foto("01-gazebo", f.locator(".c33tela"));
/* il robot pulisce: si muove restando nel soggiorno; finito torna alla base */
const pos = () => V(async id => { const it = (await import("./js/casa3d/vista3d.js")).V.arr.items.get(id); return [+it.g.position.x.toFixed(3), +it.g.position.z.toFixed(3)]; }, ids.r);
const p0 = await pos();
await V(e => window.parent.mockStati({ c: { [e]: { "+": { s: "cleaning" } } } }), ids.ent); await pausa(3000);
const p1 = await pos();
await pausa(2500);
const p2 = await pos();
const dentro = q => q[0] > .15 && q[0] < 5.85 && q[1] > .15 && q[1] < 5.55;
ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > .2 && Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) > .2 && dentro(p1) && dentro(p2), `il robot pulisce: ${p0} → ${p1} → ${p2}, sempre nel soggiorno`);
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(3, 4.5, 6.5); v.V.controls.target.set(3, 0, 2.6); v.V.controls.update(); }); await pausa(900);
await foto("02-robot", f.locator(".c33tela"));
await V(e => window.parent.mockStati({ c: { [e]: { "+": { s: "docked" } } } }), ids.ent); await pausa(1200);
const p3 = await pos();
ok(Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) < .01, `finito: di nuovo alla base (${p3})`);

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
