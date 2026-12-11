// 🧪 Prova della Casa 3D · 0.8.28.3 sul finto Home Assistant (mockCasa3dDemo): porta del garage (sezionale, serranda, basculante, cinque colori),
// cancello carraio (a battente e scorrevole), cancelletto pedonale, muretti di recinzione con ringhiera, grata o siepe, vialetto d'ingresso.
// Il cancello con il comando si apre al tocco (con conferma) e senza sensore si richiude da solo; il garage segue la cover.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/casa3d_varchi.mjs [cartella]
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-varchi"] = process.argv;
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
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 35, azimuth: 200 }],
    "switch.cancello_finto": ["off", { friendly_name: "Cancello" }], "switch.cancelletto_finto": ["off", { friendly_name: "Cancelletto" }],
    "cover.garage_finto": ["closed", { friendly_name: "Garage", device_class: "garage", current_position: 0 }] })); });
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);

/* il giardino davanti, il muretto con la ringhiera, il cancello, il cancelletto, il vialetto; il garage sul muro di sotto della casa */
const B = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js"), u = await import("./js/casa3d/arredaui.js");
  const P = d.piano(f0), R = G.riquadro(P.stanze.flatMap(s => s.pts));
  const yM = R.y1 + 7, xm = (R.x0 + R.x1) / 2;
  /* il lato di sotto della casa: il primo lato orizzontale a y = R.y1 */
  const S = P.stanze.find(s => s.pts.some((q, i) => { const r = s.pts[(i + 1) % s.pts.length]; return Math.abs(q[1] - R.y1) < .01 && Math.abs(r[1] - R.y1) < .01 && Math.abs(q[0] - r[0]) > 3; }));
  const i = S.pts.findIndex((q, i) => { const r = S.pts[(i + 1) % S.pts.length]; return Math.abs(q[1] - R.y1) < .01 && Math.abs(r[1] - R.y1) < .01 && Math.abs(q[0] - r[0]) > 3; });
  const gx = (S.pts[i][0] + S.pts[(i + 1) % S.pts.length][0]) / 2;
  d.muta(dd => { const Q = dd.piani[f0];
    Q.aperture = Q.aperture.filter(a => !(Math.abs(a.y - R.y1) < .3 && Math.abs(a.x - gx) < 2.2));   // libero il pezzo di muro del garage
    Q.stanze.push({ id: "gia", nome: "Giardino", pav: "prato", fuori: "giardino", pts: [[R.x0 - 1, R.y1], [R.x1 + 1, R.y1], [R.x1 + 1, yM + 1], [R.x0 - 1, yM + 1]] });
    Q.muri.push({ id: "mur", a: [R.x0 - 1, yM], b: [R.x1 + 1, yM], est: true, h: .9, sopra: "ringhiera", fin: "pietra" });
    Q.aperture.push({ id: "can", tipo: "cancello", stile: "battente", col: "marrone", x: xm, y: yM, w: 3.5, h: 1.6, verso: 1, cern: 1, cmd: "switch.cancello_finto", chiudi: 6 },
      { id: "ped", tipo: "pedonale", col: "marrone", x: R.x0 + 1.5, y: yM, w: 1, h: 1.6, verso: 1, cern: 1, cmd: "switch.cancelletto_finto" },
      { id: "gar", tipo: "garage", stile: "sezionale", col: "marrone", x: gx, y: R.y1, w: 2.5, h: 2.2, verso: 1, cern: 1, ent: "cover.garage_finto" }); });
  const v = u.posa("vialetto_ingresso", [xm, (R.y1 + yM) / 2], f0);
  d.muta(dd => { const m = dd.piani[f0].mobili.find(o => o.id === v.id); Object.assign(m, { x: R.x0 + 1.5, y: (R.y1 + yM) / 2, a: 90, w: yM - R.y1 - .3, d: 1.2 }); });
  return { ...R, yM, xm, gx }; }, f0);
await pausa(2500);
const pos = await V(async () => { const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js"); const P = d.piano(Object.keys(d.D.dati.piani)[0]);
  return G.aperturePosate(P, G.muri(P, d.cfg()).muri).filter(x => ["can", "ped", "gar"].includes(x.ap.id)).map(x => x.ap.id + (x.orfana ? ":orfana" : "")); });
ok(pos.length === 3 && pos.every(x => !x.includes("orfana")), `garage, cancello e cancelletto stanno sui muri (${pos})`);
const mob = () => V(async () => (await import("./js/casa3d/vista3d.js")).V.mod.mobili.filter(m => ["can", "ped", "gar"].includes(m.ap.id)).map(m => ({ id: m.ap.id, f: +m.f.toFixed(2), garage: !!m.garage, ante: m.ante.length })));
let M = await mob();
ok(M.length === 3 && M.find(m => m.id === "can")?.ante === 2 && M.find(m => m.id === "ped")?.ante === 1 && M.find(m => m.id === "gar")?.garage, "nel 3D: cancello a due ante, cancelletto a una, garage sezionale");
ok(M.every(m => m.f === 0), "all'inizio tutto chiuso");
const cam = (px, py, pz, tx, ty, tz) => V(async ([px, py, pz, tx, ty, tz]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(px, py, pz); v.V.controls.target.set(tx, ty, tz); v.V.controls.update(); }, [px, py, pz, tx, ty, tz]);
await cam(B.xm + 3, 4.5, B.yM + 7, B.xm, .8, B.yM - 2); await pausa(1500);
await foto("01-cancello-garage-chiusi", f.locator(".c33tela"));
/* un tocco: «Apro?»; il secondo apre (senza sensore si richiude dopo 6 s) */
const btn = f.locator('[data-act="c3varco"][data-id="can"]');
ok(await btn.count() === 1 && await f.locator('[data-act="c3varco"]').count() === 3, "un pulsante sopra ognuno: garage, cancello e cancelletto");
await btn.click(); await pausa(300);
ok(/Apro\?|Open\?/.test(await btn.textContent()), "primo tocco: chiede «Apro?»");
await V(() => { window.__chiamate = []; const ws0 = window.parent.mockWs; }).catch(() => {});
await btn.click(); await pausa(1200);
M = await mob();
ok(M.find(m => m.id === "can").f > .9, `secondo tocco: il cancello si apre (f ${M.find(m => m.id === "can").f})`);
await foto("02-cancello-aperto", f.locator(".c33tela"));
await pausa(6500); M = await mob();
ok(M.find(m => m.id === "can").f < .1, `senza sensore si richiude da solo dopo il tempo scelto (f ${M.find(m => m.id === "can").f})`);
/* il garage segue la cover */
await f.locator('[data-act="c3tutti"][data-v="casa"]').click(); await pausa(3500);
await cam(B.gx + 3.5, 3.2, B.y1 + 7.5, B.gx, 1.1, B.y1); await pausa(1500);
ok(await V(async () => (await import("./js/casa3d/vista3d.js")).V.completa), "«🏠 Completa»: la casa da fuori");
await foto("03a-garage-chiuso", f.locator(".c33tela"));
ok(await f.locator('[data-act="c3varco"][data-id="gar"]').count() === 1, "anche da fuori il pulsante del garage");
await V(() => window.parent.mockStati({ c: { "cover.garage_finto": { "+": { s: "open", a: { current_position: 100 } } } } })); await pausa(1500);
M = await mob();
ok(M.find(m => m.id === "gar").f > .9, `la porta del garage si apre con la cover (f ${M.find(m => m.id === "gar").f})`);
await foto("03-garage-aperto", f.locator(".c33tela"));
/* serranda, basculante, colori; cancello scorrevole; grata e siepe */
for (const [stile, col, nome] of [["serranda", "zinco", "04-serranda-zinco"], ["basculante", "bianco", "05-basculante-bianca"]]) {
  await V(async ([stile, col]) => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const a = Object.values(dd.piani)[0].aperture.find(o => o.id === "gar"); a.stile = stile; a.col = col; }); }, [stile, col]); await pausa(1800);
  await V(() => window.parent.mockStati({ c: { "cover.garage_finto": { "+": { s: "open", a: { current_position: 50 } } } } })); await pausa(1200);
  await foto(nome, f.locator(".c33tela"));
}
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const Q = Object.values(dd.piani)[0]; const a = Q.aperture.find(o => o.id === "can"); a.stile = "scorrevole"; a.col = "verde"; Q.muri.find(o => o.id === "mur").sopra = "grata"; }); }); await pausa(1800);
await cam(B.xm + 3, 4.5, B.yM + 7, B.xm, .8, B.yM - 2); await pausa(1200);
M = await mob(); ok(M.find(m => m.id === "can") && M.find(m => m.id === "can").ante === 0, "cancello scorrevole: corre lungo il muretto");
await foto("06-scorrevole-grata", f.locator(".c33tela"));
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { Object.values(dd.piani)[0].muri.find(o => o.id === "mur").sopra = "siepe"; }); }); await pausa(1800);
await foto("07-siepe", f.locator(".c33tela"));
/* ✏️ il pannello nell'editor */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="sposta"]').click().catch(() => {}); await pausa(400);
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
await V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"); ed.inquadra?.(true); }, [0, 0]).catch(() => {}); await pausa(600);
await p.mouse.click(...await da2d(B.xm + .6, B.yM)); await pausa(700);
ok(await f.locator('[data-act="c3stileAp"]').count() === 2 && await f.locator('[data-act="c3colAp"]').count() === 6, "pannello del cancello: a battente o scorrevole, sei colori, sensore, comando, chi apre");
await foto("08-pannello-cancello", f.locator(".c3ed, .c3wrap, main").first());
console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
