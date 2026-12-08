// 🧪 Prova della Casa 3D · 0.8.20.9 sul finto Home Assistant (mockCasa3dDemo): porte scorrevoli (legno e vetro) e archi in muratura,
// i mobili nuovi (💡 luci: lampadario, plafoniera, sospensione, applique, faretti, striscia LED; 🔥 riscaldamento: termosifone,
// termosifone in ghisa, termoarredo; camera: consolle trucco, armadio a muro) e il termosifone che si scalda col termostato.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_porte.mjs [cartella]
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-porte"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900);
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}.png` }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(light => {
  localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 30, azimuth: 215 }],
    "binary_sensor.porta_cucina": ["off", { friendly_name: "Porta cucina", device_class: "door" }] }));
  if (light) localStorage.setItem("nduja_theme", "light");
}, process.env.L || "");
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
await V(() => { location.hash = "casa3d"; }); await pausa(4000);
const piano = () => V(async () => { const d = await import("./js/casa3d/dati.js"); return d.piano(Object.keys(d.D.dati.piani)[0]); });
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const clic = async (x, y) => { await p.mouse.click(...await da2d(x, y)); await pausa(450); };

/* ---------- ✏️ Modifica → 🚪 Porta: Porta / Scorrevole / Arco ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="porta"]').click(); await pausa(500);
ok(await f.locator('[data-act="c3tipoPorta"]').count() === 3, "strumento porta: si sceglie Porta, Scorrevole o Arco");
await f.locator('[data-act="c3tipoPorta"][data-v="scorrevole"]').click(); await pausa(300);
await clic(10.2, 2.5);
let P = await piano(), sc = P.aperture.find(a => a.tipo === "scorrevole");
ok(sc && sc.mat === "legno" && Math.abs(sc.w - .9) < 1e-6, `porta scorrevole tra cucina e lavanderia (larga ${sc?.w} m, ${sc?.mat})`);
ok(await f.locator('[data-act="c3scMatAp"]').count() === 2, "pannello: anta di legno o di vetro");
await f.locator('[data-act="c3scMatAp"][data-v="vetro"]').click(); await pausa(300);
P = await piano(); sc = P.aperture.find(a => a.tipo === "scorrevole");
ok(sc.mat === "vetro", "anta di vetro");
await V(async id => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const a = Object.values(dd.piani)[0].aperture.find(o => o.id === id); a.ent = "binary_sensor.porta_cucina"; }); }, sc.id); await pausa(400);
ok(await f.locator(".c3ap.po.sc").count() === 1, "nella pianta la scorrevole si disegna come anta lungo il muro");
await foto("01-scorrevole-pianta", f.locator(".c3tela"));

await f.locator('[data-act="c3tipoPorta"]').first().waitFor({ timeout: 1500 }).catch(() => {});
await f.locator('[data-act="c3tool"][data-v="porta"]').click(); await pausa(300);
await f.locator('[data-act="c3tipoPorta"][data-v="arco"]').click(); await pausa(300);
await clic(7.3, 4.4);
P = await piano(); let ar = P.aperture.find(a => a.tipo === "arco");
ok(ar && ar.arco === "tondo" && Math.abs(ar.h - 2.3) < 1e-6, `arco a tutto sesto tra cucina e corridoio (alto ${ar?.h} m)`);
ok(await f.locator('[data-act="c3arco"]').count() === 3 && await f.locator('[data-act="c3sensore"]').count() === 0, "pannello dell'arco: tre forme, nessun sensore");
await foto("02-arco-pianta", f.locator(".c3tela"));

/* ---------- 🛋️ i mobili nuovi nel catalogo ---------- */
await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(600);
const cats = await f.locator(".c3cats button").count();
ok(cats === 12, `catalogo: ${cats} categorie (💡 Luci, 🔥 Riscaldamento, 🏛️ Pilastri e travi nuove)`);
const nel = async cat => { await f.locator(`.c3cats button[data-v="${cat}"]`).click(); await pausa(300); return f.locator(".c3mobt").evaluateAll(l => l.map(e => e.dataset.c3mob)); };
const luci = await nel("luci"), caldo = await nel("caldo"), camera = await nel("camera");
ok(["lampadario", "plafoniera", "sospensione", "applique", "faretti", "striscia_led", "lampada_terra", "lampada_tavolo"].every(k => luci.includes(k)), "💡 Luci: " + luci.join(", "));
ok(["termosifone", "termosifone_ghisa", "termoarredo", "stufa", "camino"].every(k => caldo.includes(k)), "🔥 Riscaldamento: " + caldo.join(", "));
ok(camera.includes("consolle_trucco") && camera.includes("armadio_muro"), "camera: consolle trucco e armadio a muro");
await foto("03-catalogo-caldo", f.locator(".c3ins"));
let x;
const strutt = await nel("struttura");
ok(["pilastro", "pilastro_tondo", "trave"].every(k => strutt.includes(k)), "🏛️ Pilastri e travi: " + strutt.join(", "));
/* pilastro posato a cavallo del muro tra soggiorno e camera, colonna in soggiorno, trave a vista: alti fino al soffitto, nessun bordo rosso per il muro */
x = await V(async () => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), f0 = Object.keys(d.D.dati.piani)[0];
  const a = u.posa("pilastro", [5.2, 5.6], f0)?.id, b2 = u.posa("pilastro_tondo", [1.5, 2.6], f0)?.id, c = u.posa("trave", [3, 2.8], f0)?.id;
  const M = d.piano(f0).mobili, g = id => M.find(m => m.id === id), C = u.conflitti(f0);
  return { a: g(a), b: g(b2), c: g(c), ca: C.get(a) || null, cb: C.get(b2) || null, cc: C.get(c) || null };
});
ok(x.a?.h === 2.7 && x.b?.h === 2.7, `pilastro e colonna alti fino al soffitto (${x.a?.h} m, ${x.b?.h} m)`);
ok(x.c?.q === 2.45, `trave appesa sotto il soffitto (da ${x.c?.q} m)`);
ok(x.ca === null, "il pilastro dentro l'angolo dei muri non è segnato come sbagliato");
ok(x.cb === null && x.cc === null, "la trave appoggiata sulla colonna: nessuna sovrapposizione segnata");
await foto("03b-pilastri-pianta", f.locator(".c3tela"));

/* ---------- arredo nuovo: termoarredo in bagno col termostato, termosifone, consolle, armadio a muro, luci ---------- */
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const m = Object.values(dd.piani)[0].mobili;
  const k5 = m.find(o => o.id === "k5"); Object.assign(k5, { k: "armadio_muro", w: 1.6, x: .46, y: 6.47 });
  m.push({ id: "n1", k: "termoarredo", x: 5.29, y: 6.9, a: 270, ent: "climate.termostato_corridoio" }, { id: "n2", k: "termosifone", x: 1.4, y: .2, a: 0, ent: "climate.radiatore_lavanderia" },
    { id: "n3", k: "consolle_trucco", x: 1.0, y: 9.625, a: 180 }, { id: "n5", k: "lampadario", x: 2.5, y: 7.8, a: 0, ent: "light.lampada_soggiorno" },
    { id: "n6", k: "applique", x: 10.5, y: 9.8, a: 180 }, { id: "n7", k: "faretti", x: 8, y: 2.5, a: 0 }); }); }); await pausa(500);
await f.locator('[data-act="edToggle"]').first().click(); await pausa(2500);
x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), i = m.V.arr.items; const e = id => i.get(id)?.acc?.rad?.[0]?.emissiveIntensity;
  return { n: i.size, ter: e("n1"), rad: e("n2"), tutti: ["n3", "k5", "n5", "n6", "n7"].every(k => i.has(k)) && i.get("k5").m0?.k !== "armadio", sc: m.V.mod.mobili.filter(o => o.scorre).length }; });
ok(x.tutti, `consolle, armadio a muro, lampadario, applique e faretti nel 3D (${x.n} mobili)`);
ok(x.ter > .3, `termoarredo collegato al termostato che scalda: si colora di caldo (${x.ter})`);
ok(x.rad === 0, `termosifone col radiatore fermo (idle): resta bianco (${x.rad})`);
ok(x.sc === 1, "nel 3D la porta scorrevole ha la sua anta");
/* la porta scorrevole col sensore: aperta l'anta scorre */
const pos = () => V(async () => { const m = await import("./js/casa3d/vista3d.js"), o = m.V.mod.mobili.find(o => o.scorre); return { f: o.f, p: o.scorre.g.position.toArray() }; });
const s0 = await pos();
await V(() => window.parent.mockStati({ c: { "binary_sensor.porta_cucina": { "+": { s: "on" } }, "climate.radiatore_lavanderia": { "+": { s: "heat", a: { hvac_action: "heating" } } } } })); await pausa(1800);
const s1 = await pos();
const d = Math.hypot(s1.p[0] - s0.p[0], s1.p[2] - s0.p[2]);
ok(s1.f > .95 && d > .8, `sensore aperto: l'anta scorre lungo il muro di ${d.toFixed(2)} m`);
x = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("n2").acc.rad[0].emissiveIntensity);
ok(x > .3, `radiatore che parte: il termosifone si scalda (${x})`);
const cam = async (pos, tgt) => { await V(async ([a, b2]) => { const m = await import("./js/casa3d/vista3d.js"); m.V.camera.position.set(...a); m.V.controls.target.set(...b2); m.V.controls.update(); }, [pos, tgt]); await pausa(1200); };
/* muri interi, da dentro casa: l'arco dal corridoio, la scorrevole di vetro dalla cucina, consolle e armadio, termoarredo */
await V(() => { localStorage.setItem("nduja_c3muri", "intera"); location.hash = "home"; }); await pausa(1200); await V(() => { location.hash = "casa3d"; }); await pausa(3500);
await cam([7.0, 1.5, 2.0], [7.3, 1.7, 4.4]); await foto("04-arco-3d", f.locator(".c33tela"));
await cam([8.4, 1.3, 2.5], [10.2, 1.2, 2.5]); await foto("05-scorrevole-3d", f.locator(".c33tela"));
await cam([3.5, 1.7, 7.2], [0.9, 1.1, 8.6]); await foto("06-consolle-3d", f.locator(".c33tela"));
await cam([3.8, 1.6, 8.9], [0.5, 1.3, 6.5]); await foto("06b-armadio-muro-3d", f.locator(".c33tela"));
await cam([7.2, 1.6, 8.2], [5.3, 1.0, 6.9]); await foto("07-termoarredo-3d", f.locator(".c33tela"));
await cam([2.6, 1.5, 3.0], [1.4, .5, .2]); await foto("08-termosifone-3d", f.locator(".c33tela"));
await cam([4.2, 1.7, 4.0], [1.5, 1.4, 2.6]); await foto("09-colonna-trave-3d", f.locator(".c33tela"));

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
