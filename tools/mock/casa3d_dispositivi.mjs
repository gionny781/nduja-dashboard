// 🧪 Prova della Casa 3D · 0.8.20.10 sul finto Home Assistant (mockCasa3dDemo): 📍 i dispositivi messi dove stanno davvero
// (il clima del soggiorno e il sensore di temperatura: strumento «📍 Dispositivi», trascinare, altezza, pianta dal vivo, 3D) e il
// condizionatore della libreria collegato al clima (azzurro quando raffresca, arancione quando scalda).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_dispositivi.mjs [cartella]
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-dispositivi"] = process.argv;
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el = f.locator("body")) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "2d");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 30, azimuth: 215 }] })); });
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4000);
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const disp = () => V(async () => { const d = await import("./js/casa3d/dati.js"); return d.piano(Object.keys(d.D.dati.piani)[0]).disp; });
const trascina = async (a, b2) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b2, { steps: 12 }); await p.mouse.up(); await pausa(500); };

/* ---------- ✏️ → 📍 Dispositivi: mettere il clima e il sensore del soggiorno ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="icone"]').click(); await pausa(500);
ok((await f.locator('[data-act="c3tool"][data-v="icone"]').textContent()).includes("Dispositivi"), "lo strumento si chiama «📍 Dispositivi»");
const chip = f.locator('[data-act="c3dispMetti"][data-id="climate.soggiorno"]');
ok(await chip.count() === 1, "nel pannello il clima del soggiorno, da mettere");
await chip.click(); await pausa(600);
let D = await disp();
ok(D["climate.soggiorno"] && Math.abs(D["climate.soggiorno"].h - 2.15) < 1e-6, `messo nella stanza, alto ${D["climate.soggiorno"]?.h} m`);
await trascina(await da2d(...D["climate.soggiorno"].p), await da2d(2.0, .3));
D = await disp(); const pc = D["climate.soggiorno"].p;
ok(Math.abs(pc[0] - 2) < .15 && Math.abs(pc[1] - .3) < .15, `trascinato sul muro in alto: (${pc})`);
await f.locator('[data-act="c3dispH"][data-v="2.6"]').click(); await pausa(300);
ok((await disp())["climate.soggiorno"].h === 2.6, "altezza «Soffitto»: 2,60 m");
await f.locator('[data-act="c3desel"]').click(); await pausa(300);
await f.locator('[data-act="c3dispMetti"][data-id="sensor.temp_soggiorno"]').click(); await pausa(500);
ok(!!(await disp())["sensor.temp_soggiorno"], "anche il sensore di temperatura");
await f.locator('[data-act="c3dispVia"]').click(); await pausa(300);
ok(!(await disp())["sensor.temp_soggiorno"], "🗑 Togli dalla pianta");
await foto("01-strumento-dispositivi");

/* ---------- la pianta dal vivo: l'icona del clima dove sta, col suo stato ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
const dv = f.locator('.c3dv[data-id="climate.soggiorno"]');
ok(await dv.count() === 1 && (await dv.getAttribute("class")).includes("cl-freddo") && (await dv.textContent()).includes("25"), `pianta: ${await dv.textContent()} azzurro (raffresca)`);
await foto("02-pianta-dal-vivo", f.locator(".c3tela"));

/* ---------- il condizionatore della libreria, collegato da solo al clima della stanza ---------- */
const m = await V(async () => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), f0 = Object.keys(d.D.dati.piani)[0]; return u.posa("condizionatore", [2, .3], f0); });
ok(m?.ent === "climate.soggiorno" && Math.abs(m.y - .26) < .05, `condizionatore sul muro, collegato a ${m?.ent}`);
await V(() => { localStorage.setItem("nduja_c3q", "alta"); location.hash = "home"; }); await pausa(1000); await V(() => { location.hash = "casa3d"; }); await pausa(4000);
const led = () => V(async id => { const v = await import("./js/casa3d/vista3d.js"), it = v.V.arr.items.get(id); const e = it.acc.led[0].emissive; return { r: e.r, g: e.g, b: e.b, i: it.acc.led[0].emissiveIntensity }; }, m.id);
let x = await led(); ok(x.i > 1 && x.b > x.r, `3D: la spia del condizionatore è azzurra (raffresca)`);
ok(await f.locator('.c33d[data-id="climate.soggiorno"]').count() === 0, "3D: il clima collegato al condizionatore non ha l'icona doppia (0.8.36: si tocca il condizionatore)");
await V(async id => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { Object.values(dd.piani)[0].mobili.find(m => m.id === id).icona = 1; }); }, m.id); await pausa(1500);
ok(await f.locator('.c33d[data-id="climate.soggiorno"]').count() === 1, "3D: con «Mostra anche l'icona sopra» l'icona del clima sta dove l'ho messo");
ok(await f.locator('.c33c.cl[data-id="climate.soggiorno"]').count() === 0, "…e non è più ripetuta sul nome della stanza");
await V(() => window.parent.mockStati({ c: { "climate.soggiorno": { "+": { s: "heat", a: { hvac_action: "heating" } } } } })); await pausa(900);
x = await led(); ok(x.i > 1 && x.r > x.b, "scalda: la spia diventa arancione");
ok((await f.locator('.c33d[data-id="climate.soggiorno"]').getAttribute("class")).includes("cl-caldo"), "…e l'icona 🔥");
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(3.4, 1.7, 3.4); v.V.controls.target.set(2, 1.9, .3); v.V.controls.update(); }); await pausa(1200);
await foto("03-condizionatore-3d", f.locator(".c33tela"));


/* ---------- 🪟 veranda accanto alla lavanderia: vetrate sui lati liberi, il muro esterno verso la casa ---------- */
const W = await V(async () => { const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js"), f0 = Object.keys(d.D.dati.piani)[0];
  d.muta(dd => { Object.values(dd.piani)[0].stanze.push({ id: "ver", nome: "Veranda", area: null, pav: "piastrella", vetrata: true, pts: [[13, 0], [15.6, 0], [15.6, 4.4], [13, 4.4]] }); });
  const M = G.muri(d.piano(f0), d.cfg()).muri, casa = M.filter(m => Math.abs(m.a[0] - 13) < .01 && Math.abs(m.b[0] - 13) < .01 && Math.min(m.a[1], m.b[1]) < 4.3);
  return { vet: M.filter(m => m.vetrata).length, casa: casa.map(m => [m.sp, !!m.vetrata]) }; });
ok(W.vet === 3, `veranda: ${W.vet} vetrate sui lati liberi`);
ok(W.casa.length > 0 && W.casa.every(([sp, v]) => sp === .3 && !v), `verso la lavanderia resta il muro esterno da 30 cm (${JSON.stringify(W.casa)})`);
await V(() => { localStorage.setItem("nduja_c3muri", "intera"); location.hash = "home"; }); await pausa(1000); await V(() => { location.hash = "casa3d"; }); await pausa(4000);
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(19.5, 5.5, 8.5); v.V.controls.target.set(14.3, 1.1, 2.2); v.V.controls.update(); }); await pausa(1400);
await foto("04-veranda-3d", f.locator(".c33tela"));


/* ---------- porte e finestre senza sensore: aperte o chiuse come scelto ---------- */
const ante = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); const g = id => v.V.mod.mobili.find(o => o.ap.id === id)?.f; return { p2: g("p2"), f2: g("f2"), p1: g("p1") }; });
let A0 = await ante();
ok(A0.p2 > .9 && A0.f2 === 0, `di solito: porta senza sensore aperta (${A0.p2}), finestra chiusa (${A0.f2})`);
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const L = Object.values(dd.piani)[0].aperture; L.find(o => o.id === "p2").fisso = "chiusa"; L.find(o => o.id === "f2").fisso = "aperta"; }); }); await pausa(1500);
A0 = await ante();
ok(A0.p2 === 0 && A0.f2 === 1, "scelto «Chiusa» per la porta e «Aperta» per la finestra: nel 3D sono così");
await V(() => window.parent.mockStati({ c: { "binary_sensor.porta_ingresso": { "+": { s: "off" } } } })); await pausa(1200);
ok((await ante()).p1 === 0, "la porta d'ingresso col sensore chiuso: chiusa");
await V(() => window.parent.mockStati({ c: { "binary_sensor.porta_ingresso": { "+": { s: "on" } } } })); await pausa(1200);
ok((await ante()).p1 === 1, "…sensore aperto: si apre");

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
