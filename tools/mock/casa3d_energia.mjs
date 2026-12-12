// 🧪 Prova della Casa 3D · 0.8.29.3 sul finto Home Assistant (mockCasa3dDemo): ⚡ energia — ☀️ pannelli solari sul tetto (sulla falda, nella
// «🏠 Completa») e a terra su telaio, inverter col display e la spia, 🔋 batterie al 70 % in carica (barra e freccia ↑), 🔌 wallbox in carica
// (spia verde che pulsa, kW nel chip). Entità finte della casa di esempio (sensor.inverter_pv*_power, sensor.battery_*, le wallbox finte).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_energia.mjs [cartella]
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); DPR=2 foto più nitide.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-energia"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 700;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1), ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { errori++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : W < 1100 ? "-tab" : "");
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}${suf}.png` }); console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);
/* di giorno, batteria al 70 % che carica 1,2 kW, fotovoltaico che produce (tre stringhe: 4,2 kW) */
const ENT = { "sun.sun": ["above_horizon", { elevation: 38, azimuth: 170 }], "sensor.battery_soc": ["70", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Inverter battery soc" }],
  "sensor.battery_power": ["-1200", { device_class: "power", unit_of_measurement: "W", friendly_name: "Battery power" }],
  "sensor.inverter_stato": ["Normal", { friendly_name: "Inverter stato di funzionamento" }] };

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ent]) => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  if (light) localStorage.setItem("nduja_theme", "light"); localStorage.setItem("mockEnt", JSON.stringify(ent)); }, [process.env.L || "", ENT]);
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; });
await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);
const cam = (pos, tg) => V(async ([pos, tg]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(...pos); v.V.controls.target.set(...tg); v.V.controls.update(); }, [pos, tg]);
const stati = c => V(c => window.parent.mockStati({ c }), c);
const items = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"), o = {};
  for (const it of v.V.arr?.items.values() || []) { const em = r => Math.max(0, ...(it.acc[r] || []).map(m => m.visible === false ? 0 : m.emissiveIntensity)), col = r => it.acc[r]?.[0] ? it.acc[r][0].emissive.toArray().map(x => +x.toFixed(2)) : null;
    o[it.m.k] = { y: +it.g.position.y.toFixed(3), rx: +it.g.rotation.x.toFixed(3), led: em("led"), ledC: col("led"), sch: em("sch"), neo: em("neo"), su: em("par"), giu: em("par2"), liv: it.giri?.liv ? +it.giri.liv.scale.y.toFixed(2) : null, tetto: !!it.tetto }; }
  return o; });

/* aspetta che il 3D abbia preso gli stati nuovi (la macchina di prova può essere lenta) */
const aspetta = async c => { let x = null; for (let i = 0; i < 25; i++) { x = await items(); if (c(x)) break; await pausa(200); } return x; };
/* ---------- la casa: un giardino a est, il tetto a padiglione ---------- */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  d.muta(dd => { dd.cfg = { ...dd.cfg, terreno: "prato", tetto: { tipo: "padiglione", pend: 35, col: "coppi" } }; dd.piani[f0].stanze.push({ id: "gia", nome: "Giardino", pav: "prato", fuori: "giardino", pts: R(13.4, 0, 22, 10) }); }); }, f0);
await pausa(1200);
const cat = await V(async () => { const c = await import("./js/casa3d/catalogo.js"); return { cat: c.CATEGORIE().some(x => x[0] === "energia"), k: c.tipi().filter(k => c.def(k).cat === "energia") }; });
ok(cat.cat && ["pannelli_fv", "inverter", "batteria_casa", "wallbox"].every(k => cat.k.includes(k)), `categoria «⚡ Energia»: ${cat.k.join(", ")}`);
const dim = await V(async () => { const c = await import("./js/casa3d/catalogo.js"); return [c.misure({ k: "pannelli_fv", file: "2", col: "4" }), c.misure({ k: "pannelli_fv", file: "3", col: "10", verso: "orizzontale", mont: "terra", incl: "30" })]; });
ok(Math.abs(dim[0].w - 4.58) < .01 && Math.abs(dim[0].d - 3.46) < .01, `misure dalle scelte: 2 × 4 in verticale = ${dim[0].w.toFixed(2)} × ${dim[0].d.toFixed(2)} m`);
ok(Math.abs(dim[1].w - 17.38) < .01 && dim[1].h > 1.5, `3 × 10 in orizzontale a terra, 30°: ${dim[1].w.toFixed(2)} m di larghezza, alto ${dim[1].h.toFixed(2)} m`);

/* ---------- posa: pannelli sul tetto (falda sud), a terra nel giardino, inverter, batteria e wallbox sul muro est ---------- */
const ids = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js");
  const tet = u.posa("pannelli_fv", [6.5, 8.2], f0), ter = u.posa("pannelli_fv", [18.5, 6.5], f0), inv = u.posa("inverter", [13.5, .45], f0), bat = u.posa("batteria_casa", [13.55, 1.2], f0), wb = u.posa("wallbox", [13.5, 3.6], f0);
  d.muta(dd => { const M = dd.piani[f0].mobili, g = id => M.find(m => m.id === id);
    Object.assign(g(tet.id), { x: 6.5, y: 8.2, a: 0, file: "2", col: "6" }); Object.assign(g(ter.id), { x: 18.5, y: 6.5, a: 0, mont: "terra", file: "2", col: "4", incl: "30" });
    g(wb.id).ent = "sensor.easee_garage_status"; });
  return { tet: tet.id, ter: ter.id, inv, bat, wb: wb.id, pos: [inv, bat, wb].map(m => [m.x, m.y, m.a]) }; }, f0);
console.log("  posati sul muro est:", JSON.stringify(ids.pos));
ok(ids.pos.every(([x]) => x > 13.1), "inverter, batteria e wallbox appoggiati al muro da fuori (giardino)");
ok(ids.inv.ent === "sensor.inverter_pv1_power" && ids.inv.ent2 === "sensor.inverter_stato", `inverter collegato da solo alla produzione e allo stato (${ids.inv.ent}, ${ids.inv.ent2})`);
ok(ids.bat.ent === "sensor.battery_power" && ids.bat.ent2 === "sensor.battery_soc", "batteria collegata da sola a potenza e carica della pagina Energia");
await pausa(1500);
let x = await items();
ok(!x.pannelli_fv || !x.pannelli_fv.tetto, "piano da solo: i pannelli sul tetto non stanno in mezzo alla stanza (si vedono nella «Completa»)");
ok(x.batteria_casa?.liv === .7 && x.batteria_casa.su > 1 && !x.batteria_casa.giu, `batteria al 70 % in carica: barra a ${x.batteria_casa?.liv}, freccia ↑ accesa`);
ok(x.wallbox?.led > .5 && x.wallbox.ledC?.[1] > .8 && x.wallbox.ledC[2] < .6, `wallbox in carica: spia verde (${x.wallbox?.ledC})`);
ok(x.inverter?.led > 1 && x.inverter.ledC?.[1] > .8 && x.inverter.sch > .3, "inverter: spia verde (Normal) e display acceso");
const chip = await V(() => [...document.querySelectorAll(".c33e")].map(e => e.textContent));
ok(chip.some(s => /70%.*↑ 1,2 kW|70%.*↑ 1.2 kW/.test(s)) && chip.some(s => /🔌 6[,.]9 kW/.test(s)) && chip.some(s => /☀️ 4[,.]2 kW/.test(s)), `chip: ${chip.join(" | ")}`);
/* la spia della wallbox pulsa */
const pl = []; for (let i = 0; i < 4; i++) { pl.push(await V(async () => (await import("./js/casa3d/vista3d.js")).V.pulsa?.[0]?.emissiveIntensity)); await pausa(230); }
ok(pl[0] != null && Math.max(...pl) - Math.min(...pl) > .05, `la spia verde pulsa (${pl.map(v => v?.toFixed(2)).join(" → ")})`);
/* scarica, errore della wallbox, notte */
await stati({ "sensor.battery_power": { "+": { s: "800" } }, "sensor.easee_garage_status": { "+": { s: "error" } } });
x = await aspetta(x => x.batteria_casa?.giu > 1 && x.wallbox?.ledC?.[1] < .4);
ok(x.batteria_casa.giu > 1 && !x.batteria_casa.su, "batteria in scarica: freccia ↓");
ok(x.wallbox.ledC[0] > .8 && x.wallbox.ledC[1] < .4, "wallbox in errore: spia rossa");
await stati({ "sensor.easee_garage_status": { "+": { s: "awaiting_start" } }, "sensor.easee_garage_power": { "+": { s: "0" } } }); x = await aspetta(x => x.wallbox?.ledC?.[1] > .6);
ok(x.wallbox.ledC[0] > .8 && x.wallbox.ledC[1] > .6 && x.wallbox.ledC[2] < .3, "auto collegata in attesa: spia gialla");
await stati({ "sensor.easee_garage_status": { "+": { s: "charging" } }, "sensor.easee_garage_power": { "+": { s: "6.9" } }, "sensor.battery_power": { "+": { s: "-1200" } } });

/* ---------- 🏠 Completa: i pannelli sulla falda ---------- */
await f.locator('[data-act="c3tutti"][data-v="casa"]').click(); await pausa(3500);
const tt = await V(async () => { const v = await import("./js/casa3d/vista3d.js"); const it = [...v.V.arr.items.values()].find(i => i.m.k === "pannelli_fv" && i.tetto);
  const q = v.V.mod.tetto?.quota?.([it?.m.x, it?.m.y]); return it ? { y: it.g.position.y, rx: it.g.rotation.x, q, k: [...v.V.arr.items.values()].map(i => i.m.k) } : { k: [...v.V.arr.items.values()].map(i => i.m.k) }; });
ok(tt.y && tt.q && Math.abs(tt.y - tt.q) < .1 && tt.rx > .25 && tt.rx < .4, `pannelli sulla falda sud: a ${tt.y?.toFixed(2)} m (tetto ${tt.q?.toFixed(2)} m), inclinati ${(tt.rx * 180 / Math.PI).toFixed(0)}° (falda al 35 % = 19°)`);
ok(tt.k?.includes("wallbox") && tt.k.includes("batteria_casa"), "«Completa»: si vedono anche wallbox e batterie (stanno fuori)");
x = await items();
ok(x.pannelli_fv?.led > .2 && x.pannelli_fv.led < .45, `di giorno, 4,2 kW: le celle brillano (${x.pannelli_fv?.led.toFixed(2)})`);
await cam([3, 13, 22], [6.5, 3, 6]); await pausa(1800);
await foto("tetto-pannelli", f.locator(".c33tela"));
await cam([26, 6, 15], [17, 1, 6]); await pausa(1500);
await foto("giorno-campo-a-terra", f.locator(".c33tela"));
await cam([16.6, 1.9, 4.6], [13.1, 1.1, 2.3]); await pausa(1500);
await foto("wallbox-batterie", f.locator(".c33tela"));
/* sera: niente produzione, celle scure */
await stati({ "sun.sun": { "+": { s: "below_horizon", a: { elevation: -12, azimuth: 280 } } }, "sensor.inverter_pv1_power": { "+": { s: "0" } }, "sensor.inverter_pv2_power": { "+": { s: "0" } }, "sensor.inverter_pv3_power": { "+": { s: "0" } } });
x = await aspetta(x => x.pannelli_fv?.led === 0);
ok(x.pannelli_fv?.led === 0, "di sera, produzione 0: celle scure");
await cam([3, 13, 22], [6.5, 3, 6]); await pausa(1500);
await foto("sera-tetto", f.locator(".c33tela"));
await cam([16.6, 1.9, 4.6], [13.1, 1.1, 2.3]); await pausa(1200);
await foto("sera-wallbox-batterie", f.locator(".c33tela"));
/* la scheda del mobile (pianta 2D, strumento Mobili) */
await V(async () => { const { sSet, render } = await import("./js/core.js"); sSet("c3tutti", "0"); render(true); }); await pausa(2500);
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(800);
await V(async () => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = null; u.A.ridisegna?.(); }); await pausa(500);
await f.locator('[data-act="c3mobCat"][data-v="energia"]').click(); await pausa(500);
ok(await f.locator(".c3mobt").count() === 4, "pannello «⚡ Energia»: 4 oggetti");
await foto("catalogo-energia");
await V(async id => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = id; u.A.ridisegna?.(); }, ids.tet); await pausa(700);
ok(await f.locator('[data-act="c3mobOpz"][data-k="col"]').count() === 20, "scheda dei pannelli: colonne da 1 a 20");
ok(!(await f.locator(".c3warn").count()), "i pannelli sul tetto non «si sovrappongono» ai mobili delle stanze sotto");
await foto("scheda-pannelli");
await V(async id => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = id; u.A.ridisegna?.(); }, ids.wb); await pausa(700);
ok(await f.locator(".c3chips [data-act=c3mobProp]").count() === 2, "scheda della wallbox: le due wallbox da scegliere");
await foto("scheda-wallbox");
ok(!errori, "nessun errore nella pagina");
console.log(falliti ? `✗ ${falliti} controlli falliti` : "✓ tutto bene");
await b.close();
process.exit(falliti || errori ? 1 : 0);
