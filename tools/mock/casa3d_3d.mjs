// 🧪 Prova della Casa 3D · parte 2 (0.8.18): la casa in 3D dal vivo sulla casa di esempio del finto Home Assistant.
// Modello, luci vere, icone, porte che si aprono col sensore, gesti, viste, riquadri, livelli di grafica (anche la discesa
// automatica sotto i 30 fps), ✏️ «💡 Icone 3D», tapparella collegata, uscita dalla pagina (scheda video liberata).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_3d.mjs [cartella] [passi]      passi: tutti (predefinito) | foto (solo screenshot) | gif (rotazione) | dito (con W=390)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); SOLE="35,210" altezza e direzione del sole (altrimenti l'ora vera).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
import { execFileSync } from "child_process";
const [,, OUT = "/tmp/casa3d-3d", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const foto = async (nome, clip) => { await p.screenshot({ path: `${OUT}/${nome}.png`, ...(clip ? { clip } : {}) }); console.log("  📸", nome); };

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, sole]) => {
  localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta");
  if (light) localStorage.setItem("nduja_theme", "light");
  if (sole) { const [el, az] = sole.split(",").map(Number); localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": [el > 0 ? "above_horizon" : "below_horizon", { elevation: el, azimuth: az }] })); }
}, [process.env.L || "", process.env.SOLE || ""]);
await p.reload(); await pausa(2500);
const f = p.frames()[1];
await f.evaluate(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
const vai = async id => { await f.evaluate(id => location.hash = id, id); await pausa(1200); };
await vai("casa3d"); await pausa(3500);
const V = (fn, arg) => f.evaluate(fn, arg);
const stato = () => V(async () => { const m = await import("./js/casa3d/vista3d.js"), v = m.V;
  return { q: v.q, modo: v.modo, luci: v.luci.length, lamp: v.luci.filter(l => l.lampada).length, pool: v.pool.length, ombre: v.renderer?.shadowMap.enabled, mobili: v.mod?.mobili.length, sensori: v.mod?.sensori.length, muri: v.mod?.muri.length,
    stanze: v.mod?.stanze.size, H: v.mod?.H, canvas: !!document.querySelector(".c33cv"), sf: m.prova.sfera(), via: v.mod?.muri.filter(w => w.via).length, fps: v.fps }; });
const tela = () => f.locator(".c33tela").boundingBox();
/* da metri della pianta (x, y) e altezza h allo schermo */
const schermo = async (x, y, h = 0) => { const r = await tela(), s = await V(async ([x, y, h]) => (await import("./js/casa3d/vista3d.js")).prova.aSchermo(x, h, y), [x, y, h]); return [r.x + s[0], r.y + s[1]]; };
const giro = async (dAz, dPol = 0) => { await V(async ([a, b]) => (await import("./js/casa3d/vista3d.js")).prova.gira(a, b), [dAz, dPol]); await pausa(120); };
const S = id => V(async id => (await import("./js/core.js")).S[id]?.state, id);

if (PASSI === "gif") {
  /* ---------- una breve registrazione della rotazione (GIF) ---------- */
  const r = await tela(), clip = { x: r.x, y: r.y, width: r.width, height: r.height };
  await V(async () => { document.querySelector(".c33rq").style.display = "none"; });
  for (let i = 0; i < 36; i++) { await giro(Math.PI * 2 / 36); await pausa(60); await p.screenshot({ path: `${OUT}/g${String(i).padStart(2, "0")}.png`, clip }); }
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "12", "-i", `${OUT}/g%02d.png`, "-vf", "scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", "-loop", "0", `${OUT}/rotazione.gif`]);
  console.log("  🎞️", `${OUT}/rotazione.gif`);
  await b.close(); process.exit(errori ? 1 : 0);
}

if (PASSI === "dito") {
  /* ---------- telefono: un dito gira, due dita ingrandiscono, tocco su una luce, tocco lungo su una stanza ---------- */
  const cdp = await ctx.newCDPSession(p), t0 = async (tipo, pts) => { await cdp.send("Input.dispatchTouchEvent", { type: tipo, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) }); await pausa(30); };
  await foto("50-telefono");
  const r = await tela(), c = [r.x + r.width / 2, r.y + r.height * .75];
  let a = (await stato()).sf;
  await t0("touchStart", [c]); for (let i = 1; i <= 8; i++) await t0("touchMove", [[c[0] - i * 14, c[1]]]); await t0("touchEnd", []); await pausa(900);
  let b2 = (await stato()).sf; ok(Math.abs(b2.az - a.az) > .2, `un dito: la casa gira (${(a.az * 57.3).toFixed(0)}° → ${(b2.az * 57.3).toFixed(0)}°)`);
  const m = [r.x + r.width / 2, r.y + r.height / 2];
  await t0("touchStart", [[m[0] - 30, m[1]], [m[0] + 30, m[1]]]); for (let i = 1; i <= 8; i++) await t0("touchMove", [[m[0] - 30 - i * 10, m[1]], [m[0] + 30 + i * 10, m[1]]]); await t0("touchEnd", []); await pausa(900);
  const b3 = (await stato()).sf; ok(b3.r < b2.r * .85, `due dita allargate: si avvicina (${b2.r.toFixed(1)} → ${b3.r.toFixed(1)} m)`);
  await f.locator('[data-act="c3vista"][data-v="rimetti"]').click(); await pausa(1000);
  ok(await V(() => [...document.querySelectorAll(".c33l")].every(e => e.style.visibility === "hidden")), "casa intera sul telefono: le luci delle stanze piccole non si vedono (niente mucchi)");
  /* con la casa intera il soggiorno è coperto dal suo nome: tocco lungo sul nome */
  const nmS = await f.locator('.c33s button.c3nm', { hasText: "Soggiorno" }).boundingBox(), [sx, sy] = [nmS.x + nmS.width / 2, nmS.y + nmS.height / 2];
  await t0("touchStart", [[sx, sy]]); await pausa(750); await t0("touchEnd", []); await pausa(1100);
  const st = (await stato()).sf; ok(Math.hypot(st.t[0] - 3, st.t[2] - 2.8) < .4, "tocco lungo col dito sul nome del soggiorno: inquadrato");
  ok(await f.locator("#sheet.open").count() === 0, "…e non apre anche la scheda della stanza");
  await foto("51-telefono-stanza");
  const lu = await V(async () => (await import("./js/casa3d/vista3d.js")).V.luci.find(l => l.area === "soggiorno").id), prima = await S(lu);
  ok(await f.locator(`.c33l[data-id="${lu}"]`).evaluate(e => e.style.visibility !== "hidden"), "inquadrato: le luci del soggiorno compaiono");
  const q = await f.locator(`.c33l[data-id="${lu}"]`).boundingBox();
  await p.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); await pausa(700);
  ok(await S(lu) !== prima, `tocco col dito su ${lu}: ${prima} → ${await S(lu)}`);
  await f.locator(".c33sotto").scrollIntoViewIfNeeded(); await pausa(300); await foto("52-telefono-riquadri");
  ok(await f.locator(".c33sotto .c33p").count() === 2, "telefono: i riquadri stanno sotto la casa");
  console.log(falliti || errori ? `✗ ${falliti} controlli falliti, ${errori} errori` : "✓ tutto a posto");
  await b.close(); process.exit(falliti || errori ? 1 : 0);
}

let x = await stato();
ok(x.canvas && x.q === "alta", "3D montata con la grafica «Alta» (tela WebGL)");
ok(x.stanze === 7 && x.mobili === 16 && x.sensori === 2, `modello: ${x.stanze} stanze, ${x.mobili} porte e finestre con le ante, ${x.sensori} sensori, ${x.muri} muri`);
ok(x.luci >= 5 && x.pool === x.luci && x.ombre, `luci: ${x.luci} nel 3D, ${x.pool} luci vere (una per lampadina), ombre del sole accese`);
await foto("30-casa3d-iso");
if (PASSI === "foto") { await b.close(); process.exit(errori ? 1 : 0); }

ok(await f.locator(".c33s").count() === 7, "un gruppo di icone per stanza (7)");
ok(await f.locator(".c33l").count() === x.luci - x.lamp, `un'icona per luce, tranne quelle nelle lampade (0.8.36: ${x.lamp} si comandano toccando la lampada)`);
ok(await f.locator(".c33a").count() === 2, "porta d'ingresso e portafinestra aperte: due icone arancioni");
const anta = id => V(async id => { const m = await import("./js/casa3d/vista3d.js"); return m.V.mod.mobili.find(x => x.ap.ent === id)?.f; }, id);
ok(Math.abs(await anta("binary_sensor.porta_ingresso") - 1) < .01, "la porta d'ingresso (sensore aperto) è aperta nel modello");
ok(await f.locator(".c33p").count() === 2 && /luci accese/.test(await f.locator('.c33p[data-rq="casa"]').innerText()), "riquadri «Casa» e «Momenti»");

/* ---------- sensore: la porta si chiude davvero ---------- */
await V(() => window.parent.mockStati({ c: { "binary_sensor.porta_ingresso": { "+": { s: "off" } } } }));
const passi = []; for (let i = 0; i < 14; i++) { passi.push(await anta("binary_sensor.porta_ingresso")); await pausa(90); }
await pausa(500);
ok(passi.some(v => v > .05 && v < .95) && await anta("binary_sensor.porta_ingresso") < .01, `porta chiusa dal sensore con l'animazione (${passi.map(v => v.toFixed(2)).join(" ")})`);
ok(await f.locator(".c33a").count() === 1, "chiusa: l'icona arancione sparisce");
await V(() => window.parent.mockStati({ c: { "binary_sensor.porta_ingresso": { "+": { s: "on" } } } })); await pausa(1100);

/* ---------- tocco su una luce: si accende o si spegne (e la lampadina nel 3D) ---------- */
const lu = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); const l = m.V.luci.find(l => document.querySelector(`.c33l[data-id="${l.id}"]`)); return l.id; });
const prima = await S(lu);
await f.locator(`.c33l[data-id="${lu}"]`).click(); await pausa(700);
const em = await V(async id => (await import("./js/casa3d/vista3d.js")).V.luci.find(l => l.id === id).sf.material.emissiveIntensity, lu);
ok(await S(lu) !== prima && ((await S(lu)) === "on") === em > 0, `tocco su ${lu}: ${prima} → ${await S(lu)}, lampadina 3D ${em > 0 ? "accesa" : "spenta"}`);
await f.locator(`.c33l[data-id="${lu}"]`).click(); await pausa(500);

/* ---------- tocco lungo su una stanza: la inquadra; tocco: la sua scheda ---------- */
let sx, sy; for (const q of [[4.6, 4.6], [1, 4.8], [5.2, 4], [.8, 1], [3, 4.8]]) { [sx, sy] = await schermo(...q); if (await V(([x, y]) => document.elementFromPoint(x, y)?.classList.contains("c33cv"), [sx, sy])) break; }
await p.mouse.move(sx, sy); await p.mouse.down(); await pausa(750); await p.mouse.up(); await pausa(1000);
x = await stato();
ok(Math.hypot(x.sf.t[0] - 3, x.sf.t[2] - 2.8) < .4, `tocco lungo sul soggiorno: inquadrato (centro ${x.sf.t.map(v => v.toFixed(1)).join(", ")})`);
await foto("31-stanza-inquadrata");
const [cx, cy] = await schermo(9.7, 3.9);
await p.mouse.click(cx, cy); await pausa(700);
ok(await f.locator("#sheet.open").count() === 1, "tocco sulla cucina: si apre la scheda della stanza");
await f.locator('#sheet [data-act="sheetClose"]').first().click().catch(() => {}); await pausa(400);

/* ---------- viste rapide ---------- */
await f.locator('[data-act="c3vista"][data-v="alto"]').click(); await pausa(1000);
x = await stato(); ok(x.sf.pol < .05, `«Dall'alto»: telecamera sopra la casa (polare ${x.sf.pol.toFixed(3)})`); await foto("32-dall-alto");
await f.locator('[data-act="c3vista"][data-v="iso"]').click(); await pausa(1000);
x = await stato(); ok(Math.abs(x.sf.pol - .86) < .02, "«Isometrica»");
await f.locator('[data-act="c3vista"][data-v="stanza"]').click(); await pausa(300);
ok(await f.locator(".c33st button").count() === 7, "«Per stanza»: l'elenco delle 7 stanze");
await foto("33-per-stanza");
await f.locator(".c33st button", { hasText: "Studio" }).click(); await pausa(1000);
x = await stato(); ok(Math.hypot(x.sf.t[0] - 10.5, x.sf.t[2] - 7.8) < .4, "scelta «Studio»: inquadrato");
/* gesti col mouse: trascina = gira, rotellina = zoom */
await f.locator('[data-act="c3vista"][data-v="rimetti"]').click(); await pausa(1000);
const s0 = (await stato()).sf, r = await tela();
await p.mouse.move(r.x + r.width * .45, r.y + r.height * .7); await p.mouse.down(); await p.mouse.move(r.x + r.width * .3, r.y + r.height * .66, { steps: 8 }); await p.mouse.up(); await pausa(900);
const s1 = (await stato()).sf; ok(Math.abs(s1.az - s0.az) > .2, `trascinando col mouse la casa gira (${(s0.az * 57.3).toFixed(0)}° → ${(s1.az * 57.3).toFixed(0)}°)`);
await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.wheel(0, -500); await pausa(900);
ok((await stato()).sf.r < s1.r * .95, "rotellina: si avvicina");
await f.locator('[data-act="c3zoom3"][data-v="1.33"]').click(); await pausa(500);
await f.locator('[data-act="c3vista"][data-v="rimetti"]').click(); await pausa(1000);

/* ---------- riquadri: richiudi, sposta ---------- */
await f.locator('[data-act="c3rqApri"][data-k="casa"]').click(); await pausa(300);
ok(await f.locator('.c33p.chiuso[data-rq="casa"]').count() === 1, "riquadro «Casa» richiuso");
await f.locator('[data-act="c3rqApri"][data-k="casa"]').click(); await pausa(300);
const h = await f.locator('[data-rqdrag="scene"]').boundingBox();
await p.mouse.move(h.x + 40, h.y + h.height / 2); await p.mouse.down(); await p.mouse.move(h.x - 300, h.y + 260, { steps: 6 }); await p.mouse.up(); await pausa(300);
const pos = await V(() => localStorage.getItem("nduja_c3rqp_scene") || localStorage.getItem("c3rqp_scene"));
ok(!!pos, "riquadro «Momenti» spostato, posizione ricordata " + pos);

/* ---------- ⚙️: muri, riquadri, grafica ---------- */
await f.locator('[data-act="c3cfg"]').click(); await pausa(500); await foto("34-impostazioni");
await f.locator('[data-act="c3muriSet"][data-v="intera"]').click(); await pausa(1200);
x = await stato(); ok(x.modo === "intera" && x.via > 0, `muri «Intera»: ${x.via} muri davanti diventano trasparenti`);
await f.locator('[data-act="sheetClose"]').first().click(); await pausa(500); await foto("35-intera");
await f.locator('[data-act="c3cfg"]').click(); await pausa(400);
await f.locator('[data-act="c3muriSet"][data-v="pavimenti"]').click(); await pausa(1000);
x = await stato(); ok(x.modo === "pavimenti" && x.H < .05 && await f.locator(".c33a").count() === 2, "«Solo pavimenti»: niente muri, le porte aperte restano segnate");
await f.locator('[data-act="c3muriSet"][data-v="tagliata"]').click(); await pausa(800);
await f.locator('[data-act="c3rqSw"][data-k="scene"]').click(); await pausa(500);
ok(await f.locator('.c33p[data-rq="scene"]').count() === 0, "⚙️ riquadro «Momenti» spento");
await f.locator('[data-act="c3rqSw"][data-k="scene"]').click(); await pausa(300);
await f.locator('[data-act="c3qSet"][data-v="semplice"]').click(); await pausa(1500);
x = await stato(); ok(x.q === "semplice" && !x.ombre && x.pool <= 6 && x.canvas, `grafica «Semplice»: niente ombre, ${x.pool} luci vere (una per stanza)`);
await f.locator('[data-act="c3qSet"][data-v="2d"]').click(); await pausa(1200);
ok(await f.locator("#c3w .c3svg").count() === 1 && !(await f.locator(".c33cv").count()), "grafica «2D»: la pianta della parte 1, niente tela 3D");
await f.locator('[data-act="sheetClose"]').first().click(); await pausa(300);
await f.locator('[data-act="c3tre"][data-v="3d"]').click(); await pausa(2000);
ok((await stato()).canvas, "3D ↔ 2D dall'intestazione");

/* ---------- discesa automatica sotto i 30 fps ---------- */
await V(() => { localStorage.setItem("nduja_c3q", "auto"); localStorage.setItem("nduja_c3qAuto", "alta"); }); await vai("home"); await vai("casa3d"); await pausa(2500);
ok((await stato()).q === "alta", "automatica: parte da «Alta»");
await V(async () => (await import("./js/casa3d/vista3d.js")).prova.simulaFps(22)); await pausa(1800);
ok((await stato()).q === "semplice" && await V(() => localStorage.getItem("nduja_c3qAuto")) === "semplice", "22 fps → scende da sola a «Semplice» (e lo ricorda)");
await V(async () => (await import("./js/casa3d/vista3d.js")).prova.simulaFps(18)); await pausa(1500);
ok(await f.locator("#c3w .c3svg").count() === 1, "ancora sotto 30 → la pianta 2D");
await V(() => { localStorage.setItem("nduja_c3q", "alta"); }); await vai("home"); await vai("casa3d"); await pausa(2500);
await V(async () => (await import("./js/casa3d/vista3d.js")).prova.simulaFps(15)); await pausa(800);
ok((await stato()).q === "alta", "con «Alta» scelta a mano non scende");
/* gli fps veri di questa macchina (solo per informazione: qui disegna il processore, non una scheda video) */
await V(async () => { const m = await import("./js/casa3d/vista3d.js"); m.V.fps = null; m.vai(m.prova.vistaCasa("alto"), 1500); }); await pausa(1800);
console.log("  ℹ️ fps misurati qui:", (await stato()).fps ?? "pochi fotogrammi", "(Chromium senza scheda video)");
await f.locator('[data-act="c3vista"][data-v="iso"]').click(); await pausa(1200);

/* ---------- ✏️ 💡 Icone 3D: sposto una luce, nascondo la temperatura del soggiorno ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="icone"]').click(); await pausa(400);
await foto("36-icone-3d");
const daM = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]);
const L0 = await V(async () => { const ic = await import("./js/casa3d/icone.js"), d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"); const l = ic.luciPiano(d.piano(ed.E.f)).find(l => l.area === "cucina"); return l; });
const fr = await f.frameElement().then(e => e.boundingBox());
const a0 = await daM(...L0.p), a1 = await daM(7, 3.5);
await p.mouse.move(fr.x + a0[0], fr.y + a0[1]); await p.mouse.down(); await p.mouse.move(fr.x + a1[0], fr.y + a1[1], { steps: 10 }); await p.mouse.up(); await pausa(500);
const sv = await V(async id => { const d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"); return d.piano(ed.E.f).luci[id]; }, L0.id);
ok(sv?.p && Math.hypot(sv.p[0] - 7, sv.p[1] - 3.5) < .1, `luce ${L0.id} trascinata in (7, 3,5): ${JSON.stringify(sv)}`);
await foto("37-luce-spostata");
const pS = await daM(...(await V(async () => { const ic = await import("./js/casa3d/icone.js"), d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"); return ic.posIcone(d.piano(ed.E.f).stanze.find(s => s.nome === "Soggiorno")); })));
await p.mouse.click(fr.x + pS[0], fr.y + pS[1]); await pausa(400);
await f.locator('[data-act="c3icoTipo"][data-k="temp"]').click(); await pausa(300);
await f.locator('[data-act="c3icoTipo"][data-k="umi"]').click(); await pausa(300);
await foto("38-icone-stanza");
ok(await V(async () => { const d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"); return d.piano(ed.E.f).stanze.find(s => s.nome === "Soggiorno").ico?.no?.join(","); }) === "temp,umi", "soggiorno: temperatura e umidità nascoste nel 3D");
await f.locator('[data-act="c3annulla"]').click(); await pausa(300);
ok(await V(async () => { const d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"); return d.piano(ed.E.f).stanze.find(s => s.nome === "Soggiorno").ico?.no?.join(","); }) === "temp", "↶ Annulla rimette l'umidità");
/* tapparella collegata a una finestra (il soggiorno: f1) */
const cov = await V(async () => { const { S, AREAS } = await import("./js/core.js"); return Object.keys(S).find(id => id.startsWith("cover.") && S[id].attributes.current_position != null); });
await V(async c => { const d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"); d.muta(x => { x.piani[ed.E.f].aperture.find(a => a.id === "f2").tap = c; }); }, cov);
await f.locator('[data-act="edToggle"]').first().click(); await pausa(2200);
x = await stato();
const L1 = await V(async id => (await import("./js/casa3d/vista3d.js")).V.luci.find(l => l.id === id)?.p, L0.id);
ok(L1 && Math.hypot(L1[0] - 7, L1[1] - 3.5) < .1, "nel 3D la luce sta dove l'ho messa");
ok(!/🌡️/.test(await f.locator(".c33s", { hasText: "Soggiorno" }).innerText()), "nel 3D il soggiorno non mostra più la temperatura");
const tp = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), { S } = await import("./js/core.js"); const t = m.V.mod.tapp[0]; return t && { vis: t.mesh.visible, sc: t.mesh.scale.y, h: t.h, pos: S[t.ap.tap].attributes.current_position }; });
ok(tp && Math.abs(tp.sc - tp.h * (1 - tp.pos / 100)) < .01 && tp.vis === tp.pos < 100, `tapparella ${cov} sulla finestra della cucina: al ${tp?.pos}% → ${tp?.sc.toFixed(2)} m di ${tp?.h.toFixed(2)}`);
/* il pulsante 🪟 della stanza: tutte le tapparelle su o giù, e nel 3D scende davvero */
const chip = f.locator('.c33s .c33c.tp').first(), area = await V(async c => (await import("./js/core.js")).areaOf(c), cov);
await V(async c => (await import("./js/core.js")).svc("cover", "set_cover_position", { position: 30 }, { entity_id: c }), cov);
let tp2; for (let i = 0; i < 40; i++) { await pausa(250); tp2 = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), { S } = await import("./js/core.js"); const t = m.V.mod.tapp[0]; return { vis: t.mesh.visible, sc: t.mesh.scale.y, h: t.h, pos: S[t.ap.tap].attributes.current_position }; }); if (tp2.pos === 30 && Math.abs(tp2.sc - tp2.h * .7) < .01) break; }
tp2 = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), { S } = await import("./js/core.js"); const t = m.V.mod.tapp[0]; return { vis: t.mesh.visible, sc: t.mesh.scale.y, h: t.h, pos: S[t.ap.tap].attributes.current_position }; });
ok(tp2.vis && tp2.pos < 100 && Math.abs(tp2.sc - tp2.h * (1 - tp2.pos / 100)) < .01, `${cov} al ${tp2.pos}%: nel 3D è scesa di ${tp2.sc.toFixed(2)} m su ${tp2.h.toFixed(2)}`);
await foto("40-tapparella");
if (await chip.count()) { const ids = (await chip.getAttribute("data-ids")).split(","); await chip.click(); await pausa(4500);
  const P = await V(async L => { const { S } = await import("./js/core.js"); return L.map(id => S[id].attributes.current_position); }, ids);
  ok(P.every(v => v === 0) || P.every(v => v === 100), `🪟 della stanza (${area}): tutte insieme → ${P.join(", ")}`); }
await foto("39-dopo-modifiche");

/* ---------- 🏷️ nomi e 🌡️ dati delle stanze (0.8.28.1): si tolgono e tornano, la scelta resta ---------- */
const conta = () => V(() => ({ nomi: document.querySelectorAll(".c33ov .c3nm").length, chip: document.querySelectorAll(".c33ov .c33s .c33c").length }));
const et0 = await conta();
ok(et0.nomi > 0, `🏷️ nomi delle stanze visibili all'inizio (${et0.nomi})`);
await f.locator(".c33nomi").click(); await pausa(600);
let et1 = await conta();
ok(et1.nomi === 0 && et1.chip === et0.chip, `🏷️ tolti i nomi: 0 nomi, i dati restano (${et1.chip})`);
await foto("40-senza-nomi");
await f.locator(".c33chip").click(); await pausa(600);
et1 = await conta();
ok(et1.nomi === 0 && et1.chip === 0, "🌡️ tolti anche i dati: la vista è pulita");
ok(await V(() => localStorage.getItem("nduja_c3nomi") === "0" && localStorage.getItem("nduja_c3chip") === "0"), "la scelta resta su questo dispositivo");
await foto("41-senza-nomi-ne-dati");
await f.locator(".c33nomi").click(); await f.locator(".c33chip").click(); await pausa(600);
et1 = await conta();
ok(et1.nomi === et0.nomi && et1.chip === et0.chip, "🏷️🌡️ tornano tutti e due");

/* ---------- uscita: la scheda video si libera; si torna e riparte ---------- */
await vai("luci");
ok(await V(async () => !(await import("./js/casa3d/vista3d.js")).V.renderer), "uscendo dalla pagina: renderer liberato");
await vai("casa3d"); await pausa(2500);
ok((await stato()).canvas, "tornando: la 3D riparte");
for (const pg of ["home", "impostazioni", "luci"]) await vai(pg);
ok(errori === 0, "nessun errore JavaScript");
console.log(falliti ? `✗ ${falliti} controlli falliti` : "✓ tutto a posto");
await b.close(); process.exit(falliti || errori ? 1 : 0);
