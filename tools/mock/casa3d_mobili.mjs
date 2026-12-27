// 🧪 Prova della Casa 3D · parte 3 (0.8.19): i mobili, sulla casa di esempio arredata stanza per stanza (mockCasa3dDemo).
// Pianta 2D (✏️ → 🛋️ Mobili): catalogo, trascinare dal pannello, appoggio al muro, maniglia per girare, misure, materiale, duplica,
// elimina, ↶ Annulla, sovrapposizioni, collegamento ai dispositivi. Casa in 3D: «🛋️ Arreda», trascinare e girare nel 3D, posare dal
// pannello, schermo della TV, lampada, cestello della lavatrice. Telefono: tocco lungo per trascinare, tocco per posare.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_mobili.mjs [cartella] [passi]     passi: tutti (predefinito) | foto | dito (con W=390)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-mobili", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true, deviceScaleFactor: 2 } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(), fr = await f.frameElement().then(e => e.boundingBox()); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}.png` }); console.log("  📸", nome); };

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(light => {
  localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 30, azimuth: 215 }] }));
  if (light) localStorage.setItem("nduja_theme", "light");
}, process.env.L || "");
await p.reload(); await pausa(2500);
const f = p.frames()[1];
const fr = await f.frameElement().then(e => e.boundingBox());
await f.evaluate(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
const vai = async id => { await f.evaluate(id => location.hash = id, id); await pausa(1200); };
await vai("casa3d"); await pausa(3500);
const V = (fn, arg) => f.evaluate(fn, arg);
/** i mobili salvati del piano */
const mobili = () => V(async () => { const d = await import("./js/casa3d/dati.js"); return d.piano(Object.keys(d.D.dati.piani)[0]).mobili; });
const mob = async id => (await mobili()).find(m => m.id === id);
const sel = () => V(async () => (await import("./js/casa3d/arredaui.js")).A.sel);
const conflitti = () => V(async () => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"); return [...u.conflitti(Object.keys(d.D.dati.piani)[0])]; });
/** da metri della pianta 2D a punto della pagina */
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const da3d = (x, y, h = 0) => V(async ([x, y, h]) => { const m = await import("./js/casa3d/vista3d.js"), s = m.prova.aSchermo(x, h, y), r = document.querySelector(".c33tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y, h]).then(([x, y]) => [fr.x + x, fr.y + y]);
const centro = async loc => { const r = await loc.boundingBox(); return [fr.x + r.x + r.width / 2, fr.y + r.y + r.height / 2]; };
const trascina = async (a, b2, passi = 12) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b2, { steps: passi }); await p.mouse.up(); await pausa(500); };

if (PASSI !== "dito") {
/* ---------- la casa di esempio arredata, in 3D ---------- */
let x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); return { n: m.V.arr?.items.size, giri: m.V.giri.length, tv: m.V.arr.items.get("m1").acc.sch[0].emissiveIntensity, tvCam: m.V.arr.items.get("k8").acc.sch[0].emissiveIntensity, pens: m.V.arr.items.get("c7").fantasma }; });
ok(x.n === 46, `casa di esempio arredata: ${x.n} mobili nel 3D`);
ok(x.tv > .3 && x.tvCam === 0, `TV del soggiorno accesa (schermo illuminato ${x.tv}), TV della camera spenta`);
ok(x.giri === 1, "lavatrice in funzione: il suo cestello gira (l'asciugatrice è ferma)");
ok(x.pens === true, "muri tagliati: i pensili (sopra il taglio) restano come un'ombra trasparente");
const C0 = await conflitti(); ok(C0.length === 0, "nessun mobile si sovrappone nella casa di esempio " + JSON.stringify(C0));
await foto("60-casa-arredata", f.locator(".c33tela"));
if (PASSI === "foto") { await b.close(); process.exit(errori ? 1 : 0); }

/* ---------- ✏️ Modifica → 🛋️ Mobili: la pianta arredata e il catalogo ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(600);
ok(await f.locator(".c3mob").count() === 46, "nella pianta 2D i 46 mobili visti dall'alto");
ok(await f.locator(".c3mobt").count() === 22 && await f.locator(".c3cats button").count() === 17, "pannello: 17 categorie (0.8.29.3: ⚡ Energia; 0.8.49: 🔊 Audio), 22 mobili nel soggiorno");
await foto("61-pianta-mobili");

/* ---------- trascinare un mobile dal pannello: si appoggia al muro (e in angolo) ---------- */
const prima = (await mobili()).length;
await trascina(await centro(f.locator('.c3mobt[data-c3mob="divano2"]')), await da2d(1.05, 9.5), 16);
let n = await mobili(), nuovo = n.find(m => m.k === "divano2");
ok(n.length === prima + 1 && nuovo, "divano 2 posti trascinato dal pannello nella camera");
ok(nuovo && nuovo.a === 180 && Math.abs(nuovo.y - 9.396) < .01 && Math.abs(nuovo.x - .979) < .01, `si è appoggiato al muro in fondo e messo in angolo: (${nuovo?.x}, ${nuovo?.y}) girato di ${nuovo?.a}°`);
ok(await sel() === nuovo?.id && await f.locator('.c3ins [data-chg="c3mobNum"]').count() === 4, "è scelto: nel pannello le sue misure (0.8.49: anche «Da terra»), il materiale, la rotazione");
await foto("62-divano-posato");
/* misure: più largo, resta in angolo; materiale; rotazione con ↶ Annulla */
await f.locator('.c3ins [data-chg="c3mobNum"][data-k="w"]').fill("200"); await f.locator('.c3ins [data-chg="c3mobNum"][data-k="w"]').press("Enter"); await pausa(500);
let m = await mob(nuovo.id); ok(m.w === 2 && Math.abs(m.x - (.15 + 1 + .004)) < .01, `larghezza 200 cm: resta appoggiato in angolo (x ${m.x})`);
await f.locator('[data-act="c3mobPiu"][data-k="h"][data-d="0.05"]').click(); await pausa(300);
ok((await mob(nuovo.id)).h === .9, "＋ sull'altezza: 90 cm");
await f.locator('[data-act="c3mobMat"][data-v="tessuto_chiaro"]').click(); await pausa(300);
ok((await mob(nuovo.id)).mat === "tessuto_chiaro", "materiale: tessuto chiaro");
await f.locator('[data-act="c3mobGira"][data-v="15"]').click(); await pausa(300);
ok((await mob(nuovo.id)).a === 195, "⟳ 15°: girato a 195°");
await f.locator('[data-act="c3annulla"]').click(); await pausa(400);
ok((await mob(nuovo.id)).a === 180, "↶ Annulla: di nuovo a 180°");
/* la maniglia ↻: trascinata a destra del mobile lo gira verso destra, a scatti di 15° */
m = await mob(nuovo.id);
const man = await V(async () => { const g = document.querySelector(".c3mg"); const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await trascina([fr.x + man[0], fr.y + man[1]], await da2d(m.x + 1.2, m.y));
ok((await mob(nuovo.id)).a === 270, `maniglia trascinata a destra: girato a ${(await mob(nuovo.id)).a}° (davanti verso destra)`);
await foto("63-maniglia");
await f.locator('[data-act="c3annulla"]').click(); await pausa(300);
/* trascinare il mobile: si sposta e torna ad appoggiarsi al muro */
await trascina(await da2d(m.x, m.y), await da2d(m.x + 1.2, m.y - .3));
m = await mob(nuovo.id); ok(Math.abs(m.y - 9.396) < .01 && m.x > 2, `trascinato: (${m.x}, ${m.y}), sempre appoggiato al muro`);
/* duplica, elimina, tastiera */
await f.locator('[data-act="c3mobDup"]').click(); await pausa(400);
ok((await mobili()).length === prima + 2 && await sel() !== nuovo.id, "⧉ Duplica: una copia accanto, già scelta");
await f.locator('[data-act="c3mobDel"]').click(); await pausa(400);
ok((await mobili()).length === prima + 1 && !(await sel()), "🗑 Elimina");
await p.mouse.click(...await da2d(m.x, m.y)); await pausa(300);
await p.keyboard.press("r"); await pausa(300);
ok((await mob(nuovo.id)).a === 195, "tasto R: gira di 15°");
await p.keyboard.press("Delete"); await pausa(300);
ok(!(await mob(nuovo.id)), "tasto Canc: eliminato");
await p.keyboard.press("Control+z"); await pausa(400);
ok(!!(await mob(nuovo.id)), "Ctrl+Z: rimesso");
/* sovrapposizione: una sedia trascinata sopra il divano del soggiorno → bordo rosso e avviso */
await trascina(await da2d(2.6, 3.5), await da2d(3.4, 1.6));
ok((await conflitti()).some(([a, b2]) => a === "m9" && b2 === "m3"), "sedia sopra il divano: si sovrappongono");
ok(await f.locator(".c3mob.sovr").count() >= 2 && /Si sovrappone a «Divano 3 posti»/.test(await f.locator(".c3ins").innerText()), "bordo rosso e avviso «Si sovrappone a «Divano 3 posti»»");
await foto("64-sovrapposizione");
await f.locator('[data-act="c3annulla"]').click(); await pausa(400);
ok(!(await conflitti()).some(([a]) => a === "m9"), "↶ Annulla: la sedia torna al tavolo");
/* tocco (clic) su un mobile del catalogo: al centro della vista; poi ✏️ 🗑 Cancella lo toglie */
await f.locator('[data-act="c3mobDesel"]').first().click(); await pausa(300);
await f.locator('[data-act="c3mobCat"][data-v="decoro"]').click(); await pausa(300);
await f.locator('.c3mobt[data-c3mob="pianta"]').click(); await pausa(500);
n = await mobili(); const pt = n.at(-1);
ok(n.length === prima + 2 && pt.k === "pianta" && await sel() === pt.id, `clic su «Pianta»: messa al centro della vista (${pt.x}, ${pt.y})`);
await f.locator('[data-act="c3tool"][data-v="cancella"]').click(); await pausa(300);
await p.mouse.click(...await da2d(pt.x, pt.y)); await pausa(400);
ok(!(await mob(pt.id)), "🗑 Cancella: tocco sulla pianta, tolta");
await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(300);
/* collegamenti proposti da soli: forno in cucina → elettrodomestico «Forno»; TV a parete nel soggiorno → un'altra TV del soggiorno */
await f.locator('[data-act="c3mobCat"][data-v="cucina"]').click(); await pausa(300);
await trascina(await centro(f.locator('.c3mobt[data-c3mob="forno"]')), await da2d(6.45, 2.0), 16);
const fo = (await mobili()).at(-1);
ok(fo.k === "forno" && fo.ent === "forno" && fo.a === 270, `forno contro il muro della cucina, collegato da solo all'elettrodomestico «${fo.ent}» (${fo.a}°)`);
ok(/Forno/.test(await f.locator(".c3ins .c3chips button.pro").innerText()), "nel pannello l'elettrodomestico collegato è evidenziato");
await foto("65-forno-collegato");
await f.locator('[data-act="c3mobCat"][data-v="soggiorno"]').click().catch(() => {}); await f.locator('[data-act="c3mobDesel"]').first().click(); await pausa(200);
await f.locator('[data-act="c3mobCat"][data-v="soggiorno"]').click(); await pausa(200);
await f.locator('.c3mobt[data-c3mob="tv"]').scrollIntoViewIfNeeded(); await pausa(200);
await trascina(await centro(f.locator('.c3mobt[data-c3mob="tv"]')), await da2d(5.85, 1.3), 16);
const tv = (await mobili()).at(-1);
ok(tv.k === "tv" && /^media_player\..*soggiorno/.test(tv.ent || "") && tv.ent !== "media_player.tv_soggiorno", `TV a parete nel soggiorno: collegata da sola a ${tv.ent} (quella già usata no)`);
for (let i = 0; i < 2; i++) { await f.locator('[data-act="c3annulla"]').click(); await pausa(300); }
ok((await mobili()).length === prima + 1, "↶ Annulla due volte: via TV e forno");
await f.locator('[data-act="edToggle"]').first().click(); await pausa(1500);
}

if (PASSI !== "dito") {
/* ---------- casa in 3D: «🛋️ Arreda» ---------- */
await f.locator('[data-act="c3arreda"]').click(); await pausa(700);
ok(await f.locator(".c33pan:not([hidden]) .c3mobt").count() > 0 && await f.locator(".c33p").count() === 0, "🛋️ Arreda: il pannello dei mobili al posto dei riquadri");
ok(await f.locator('[data-act="c3arreda"]').getAttribute("aria-pressed") === "true", "il pulsante resta premuto");
await foto("70-arreda-3d");
/* trascinare la poltrona del soggiorno nel 3D */
const st3 = () => V(async () => { const m = await import("./js/casa3d/vista3d.js"); return { sf: m.prova.sfera(), sel: !!m.V.selG }; });
const c0 = (await st3()).sf;
const po0 = await mob("m6");
await trascina(await da3d(po0.x, po0.y, .45), await da3d(po0.x - .6, po0.y + 1.4, .45), 14); await pausa(1200);
let po = await mob("m6"), c1 = (await st3()).sf;
ok(Math.hypot(po.x - po0.x, po.y - po0.y) > .8 && await sel() === "m6", `poltrona trascinata nel 3D: (${po0.x}, ${po0.y}) → (${po.x}, ${po.y}), scelta`);
ok(Math.abs(c1.az - c0.az) < .01 && Math.abs(c1.r - c0.r) < .01, "mentre si trascina un mobile la casa non gira");
ok((await st3()).sel && await f.locator(".c33gira").count() === 1, "contorno del mobile scelto e maniglia ↻");
await foto("71-poltrona-spostata", f.locator(".c33tela"));
/* la maniglia nel 3D: gira a scatti di 15° */
const g = await centro(f.locator(".c33gira")), cc = await da3d(po.x, po.y, 0);
await trascina(g, [cc[0] + (cc[0] - g[0]) * .2 + 120, cc[1] + 40], 10); await pausa(1000);
const po2 = await mob("m6"); ok(po2.a !== po.a && po2.a % 15 === 0, `maniglia ↻ nel 3D: da ${po.a}° a ${po2.a}°`);
/* un mobile trascinato dal pannello sul pavimento del 3D */
await f.locator('[data-act="c3mobDesel"]').first().click(); await pausa(300);
await f.locator('.c33pan [data-act="c3mobCat"][data-v="decoro"]').click(); await pausa(300);
const nPrima = (await mobili()).length;
await f.locator('.c33pan .c3mobt[data-c3mob="pianta"]').scrollIntoViewIfNeeded(); await pausa(300);
await trascina(await centro(f.locator('.c33pan .c3mobt[data-c3mob="pianta"]')), await da3d(4.2, 3.0), 16); await pausa(1200);
const pi = (await mobili()).at(-1);
ok((await mobili()).length === nPrima + 1 && pi.k === "pianta" && Math.hypot(pi.x - 4.2, pi.y - 3) < .2, `pianta trascinata dal pannello sul pavimento del 3D: (${pi.x}, ${pi.y})`);
ok(await V(async id => !!(await import("./js/casa3d/vista3d.js")).V.arr.items.get(id), pi.id), "…e c'è nel 3D");
await foto("72-pianta-posata", f.locator(".c33tela"));
await f.locator('.c33pan [data-act="c3mobDesel"]').first().click(); await pausa(300);
const nP = (await mobili()).length, tile = await centro(f.locator('.c33pan .c3mobt[data-c3mob="tappeto"]'));
await trascina(tile, [tile[0] + 20, tile[1] - 140], 8); await pausa(600);
ok((await mobili()).length === nP, "lasciato sopra il pannello (non sulla casa): non si posa niente");
/* un tocco sul pavimento lascia il mobile scelto (e non apre la scheda della stanza) */
await p.mouse.click(...await da3d(1.6, 3.2)); await pausa(600);
ok(!(await sel()) && await f.locator("#sheet.open").count() === 0, "tocco sul pavimento: nessun mobile scelto, nessuna scheda aperta");
/* i dispositivi collegati: la TV si spegne, la lampada si accende, il cestello gira */
await V(() => window.parent.mockStati({ c: { "media_player.tv_soggiorno": { "+": { s: "off" } }, "light.lampada_soggiorno": { "+": { s: "on", a: { brightness: 220, rgb_color: [255, 190, 120] } } } } })); await pausa(900);
const acc = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); const i = m.V.arr.items; return { tv: i.get("m1").acc.sch[0].emissiveIntensity, lamp: i.get("m5").acc.par[0].emissiveIntensity, luce: m.V.luci.find(l => l.id === "light.lampada_soggiorno") }; });
ok(acc.tv === 0, "TV del soggiorno spenta: schermo spento");
ok(acc.lamp > .5 && acc.luce?.lampada === "m5" && Math.abs(acc.luce.hh - 1.49) < .02, `lampada accesa: il paralume si illumina (${acc.lamp.toFixed(2)}) e la luce parte dalla lampada (${acc.luce?.hh} m)`);
const r1 = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("l1").ces.rotation.z); await pausa(700);
const r2 = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("l1").ces.rotation.z);
ok(Math.abs(r2 - r1) > .5, `cestello della lavatrice: gira (${r1.toFixed(2)} → ${r2.toFixed(2)} rad)`);
ok(await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("l2").ces.rotation.z) === 0, "asciugatrice ferma: il cestello sta fermo");
await V(() => window.parent.mockStati({ c: { "media_player.tv_soggiorno": { "+": { s: "on" } } } })); await pausa(500);
/* Arreda spento: tornano i riquadri, niente pannello */
await f.locator('[data-act="c3arreda"]').click(); await pausa(600);
ok(await f.locator(".c33pan:not([hidden])").count() === 0 && await f.locator(".c33p").count() === 2 && await f.locator(".c33gira").count() === 0, "Arreda spento: tornano i riquadri «Casa» e «Momenti»");
/* muri interi: niente fantasmi, i pensili interi */
await V(() => { localStorage.setItem("nduja_c3muri", "intera"); }); await vai("home"); await vai("casa3d"); await pausa(2500);
ok(await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("c7").fantasma) === false, "muri interi: i pensili si vedono interi");
await foto("73-intera", f.locator(".c33tela"));
await V(() => { localStorage.setItem("nduja_c3muri", "tagliata"); });
/* uscita dalla pagina: la scheda video si libera, nessun errore nelle altre pagine */
await vai("luci");
ok(await V(async () => { const m = await import("./js/casa3d/vista3d.js"); return !m.V.renderer && !m.V.arr && !m.V.MM; }), "uscendo: modello, mobili e materiali liberati");
for (const pg of ["home", "impostazioni", "elettrodomestici", "casa3d"]) await vai(pg);
}

if (PASSI === "dito") {
/* ---------- telefono: il pannello sotto la casa, tocco per posare, tocco lungo per trascinare ---------- */
const cdp = await ctx.newCDPSession(p), tt = async (tipo, pts) => { await cdp.send("Input.dispatchTouchEvent", { type: tipo, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) }); await pausa(30); };
await f.locator('[data-act="c3arreda"]').tap(); await pausa(800);
ok(await f.locator(".c33sotto .c33ins .c3mobt").count() > 0 && await f.locator(".c33pan:not([hidden])").count() === 0, "telefono: il pannello dei mobili sta sotto la casa");
await foto("80-telefono-arreda");
const n0 = (await mobili()).length;
await f.locator('.c33sotto [data-act="c3mobCat"][data-v="decoro"]').tap(); await pausa(400);
await f.locator('.c33sotto .c3mobt[data-c3mob="pianta"]').tap(); await pausa(900);
ok((await mobili()).length === n0 + 1 && (await mobili()).at(-1).k === "pianta", "tocco su «Pianta»: messa al centro della vista");
await f.locator('.c33sotto [data-act="c3mobDesel"]').first().tap(); await pausa(400);
await f.locator('.c33sotto [data-act="c3mobCat"][data-v="soggiorno"]').tap(); await pausa(400);
/* tocco lungo sulla poltrona e trascinamento fino al soggiorno: la pagina non scorre */
await f.locator('.c33sotto .c3mobt[data-c3mob="poltrona"]').evaluate(e => e.scrollIntoView({ block: "center" })); await pausa(400);
const y0 = await V(() => scrollY), da = await centro(f.locator('.c33sotto .c3mobt[data-c3mob="poltrona"]'));
const tela = await f.locator(".c33tela").boundingBox();
/* il punto della casa ancora visibile sopra il pannello (lontano dai bordi, dove la pagina scorre da sola) */
const vt = Math.max(fr.y + tela.y, 70), vb = Math.min(fr.y + tela.y + tela.height, da[1] - 60), sg = await da3d(3, 2.8), dove = sg[1] + 71 > vt && sg[1] + 71 < vb ? [sg[0], sg[1] + 71] : [fr.x + tela.x + tela.width / 2, (vt + vb) / 2];   // il disegnino sta 71 px sopra il dito
console.log("  ℹ️ dito da", da.map(Math.round), "a", dove.map(Math.round), "tela", Math.round(fr.y + tela.y), Math.round(fr.y + tela.y + tela.height), "scrollY", await V(() => scrollY));
await tt("touchStart", [da]); await pausa(450);
for (let i = 1; i <= 14; i++) await tt("touchMove", [[da[0] + (dove[0] - da[0]) * i / 14, da[1] + (dove[1] - da[1]) * i / 14]]);
const gh = await V(async () => { const g = document.querySelector(".c3ghost"); if (!g) return null; const r = g.getBoundingClientRect(), m = await import("./js/casa3d/vista3d.js");
  return { su: g.classList.contains("su"), r: r.toJSON(), p: m.prova.suPavimento(r.left + r.width / 2, r.top + r.height / 2) }; });
const atteso2 = gh?.p;
ok(gh?.su, "il mobile segue il dito ed è sopra la casa " + JSON.stringify(gh?.r));
await foto("81-telefono-trascino"); await tt("touchEnd", []); await pausa(1200);
const po = (await mobili()).at(-1);
ok((await mobili()).length === n0 + 2 && po.k === "poltrona" && atteso2 && Math.hypot(po.x - atteso2[0], po.y - atteso2[1]) < .15, `tocco lungo e trascinamento: poltrona posata dove si vedeva il suo disegnino (${po.x}, ${po.y})`);
ok(Math.abs(await V(() => scrollY) - y0) < 4, "mentre trascinavo la pagina non è scesa né salita");
await foto("82-telefono-posata");
/* ✏️ Modifica → 🛋️ Mobili sul telefono */
await f.locator('[data-act="c3arreda"]').tap(); await pausa(400);
await f.locator('[data-act="edToggle"]').first().tap(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="mobili"]').tap(); await pausa(600);
await f.locator(".c3tela").scrollIntoViewIfNeeded(); await foto("83-telefono-pianta");
}
await b.close(); process.exit(falliti || errori ? 1 : 0);
