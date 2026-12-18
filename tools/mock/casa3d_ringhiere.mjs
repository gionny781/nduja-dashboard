// 🧪 Prova della Casa 3D · 0.8.28.2 sul finto Home Assistant (mockPiani + mockCasa3dDemo): 🪜 le ringhiere delle scale a scelta
// (lato, tipo, colore; la ringhiera intorno al buco al piano di sopra a parte) e 🌙 i gradini a mezzaluna e a quarto di cerchio.
// - la scala a L dello studio senza ringhiera sulla rampa, ma col buco protetto al primo piano;
// - gradini nel soggiorno con la ringhiera a bacchette bianca a destra e il pianerottolo in cima (la ringhiera continua dritta);
// - gradini a mezzaluna e a quarto di cerchio: pianta (gli archi), 3D (prismi curvi), il pannello «Forma».
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_ringhiere.mjs [cartella]          variabili: L=1 tema chiaro; W=390 telefono
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-ringhiere"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true } : {}) })).newPage();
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
  await p.evaluate(([ls, light]) => { localStorage.clear(); localStorage.setItem("nduja_c3q", "alta");
    if (light) localStorage.setItem("nduja_theme", "light");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 35, azimuth: 200 }] }));
    for (const [k, v] of Object.entries({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", ...ls })) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4200);
}
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const muta = (fn, arg) => V(async ([src, arg]) => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { (0, eval)(src)(dd, arg); }); }, [fn.toString(), arg]);
const scala = (piano, id) => V(async ([piano, id]) => (await import("./js/casa3d/dati.js")).piano(piano).scale.find(o => o.id === id), [piano, id]);
/* i pezzi di ringhiera nel 3D: per la scala id (fe = ferro, ve = vetro, mu = muretto) e intorno ai buchi */
const pezzi3d = id => V(async id => { const m = await import("./js/casa3d/vista3d.js"), out = { scala: {}, buco: {}, tri: 0, col: null };
  m.V.scene.traverse(o => { if (!o.isMesh || !o.userData?.rg) return; const sc = o.parent?.userData?.scala;
    if (String(o.userData.rg).startsWith("buco-")) out.buco[o.userData.rg.slice(5)] = (out.buco[o.userData.rg.slice(5)] || 0) + o.geometry.attributes.position.count;
    else if (sc === id) { out.scala[o.userData.rg] = o.geometry.attributes.position.count; if (o.userData.rg === "fe") out.col = "#" + o.material.color.getHexString(); } });
  m.V.scene.traverse(o => { if (o.userData?.scala === id) o.traverse(x => { if (x.isMesh) out.tri += x.geometry.attributes.position.count / 3; }); });
  return out; }, id);
const vista = (pos, tgt) => V(async ([pos, tgt]) => { const m = await import("./js/casa3d/vista3d.js"); m.V.camera.position.set(...pos); m.V.controls.target.set(...tgt); m.V.controls.update(); }, [pos, tgt]);
const ricarica3d = async () => { await V(() => { location.hash = "home"; }); await pausa(900); await V(() => { location.hash = "casa3d"; }); await pausa(3800); };

/* ---------- di partenza: tutto come prima (muri «Intera»: con quelli tagliati le scale vere non hanno ringhiera, come prima) ---------- */
await apri({ nduja_c3muri: "intera" });
let x = await pezzi3d("sc1");
ok(x.scala.fe > 0 && !x.scala.ve && !x.scala.mu, `scala a L senza scelta: il corrimano sui lati come prima (${x.scala.fe} vertici di ferro)`);
const d0 = await V(async () => { const S = await import("./js/casa3d/scale.js"), d = await import("./js/casa3d/dati.js"); return [S.ringDi(d.piano("terra").scale[0]), S.ringDi({ tipo: "gradini" })]; });
ok(d0[0].l === "due" && d0[0].t === "corrimano" && d0[0].c === "nero" && d0[0].buco && d0[1].l === "no" && !d0[1].buco, "valori di partenza: scale col corrimano sui due lati e il buco protetto, gradini senza");

/* ---------- ✏️ il pannello della scala: niente ringhiera sulla rampa, buco protetto ---------- */
await V(() => { localStorage.setItem("nduja_c3q", "2d"); }); await ricarica3d();
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="scalini"]').click(); await pausa(500);
const c1 = await V(async () => { const d = await import("./js/casa3d/dati.js"), S = await import("./js/casa3d/scale.js"), P = await import("./js/casa3d/piani.js"); const q = S.forma(d.piano("terra").scale[0], P.salita("terra")).gradini[1].pts; return [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length]; });
if (TEL) { await V(async c => { const ed = await import("./js/casa3d/editor.js"); Object.assign(ed.E.v, { cx: c[0], cy: c[1] }); }, c1); await f.locator('[data-act="c3tool"][data-v="scalini"]').click(); await pausa(500); }
const pc1 = await da2d(...c1); if (TEL) await p.touchscreen.tap(...pc1); else await p.mouse.click(...pc1); await pausa(600);
ok(await f.locator('[data-act="c3scRg"][data-k="l"]').count() === 4 && await f.locator('[data-act="c3scRg"][data-k="buco"]').count() === 2, "pannello della scala: lato (4 scelte) e «intorno al buco» (sì/no)");
ok(await f.locator('[data-act="c3scRg"][data-k="t"]').count() === 4 && await f.locator('[data-act="c3scRg"][data-k="c"]').count() === 5, "…tipo (corrimano, bacchette, vetro, muretto) e colore (5: dalla 0.8.39 anche il verde)");
await f.locator('[data-act="c3scRg"][data-k="t"][data-v="ringhiera"]').click(); await pausa(400);
await f.locator('[data-act="c3scRg"][data-k="buco"]').first().scrollIntoViewIfNeeded(); await pausa(300);
await foto("01-pannello-scala", f.locator(".c3ins"));
await f.locator('[data-act="c3scRg"][data-k="t"][data-v="corrimano"]').click(); await pausa(400);
await f.locator('[data-act="c3scRg"][data-k="l"][data-v="no"]').click(); await pausa(400);
ok((await scala("terra", "sc1")).rg?.l === "no", "«Nessuna»: salvata sulla scala (rg.l = no)");
ok(await f.locator('[data-act="c3scRg"][data-k="t"]').count() === 0 && await f.locator('[data-act="c3scRg"][data-k="c"]').count() === 5, "senza ringhiera sparisce il tipo; il colore resta per il buco (5 colori: 0.8.39 anche il verde)");
await f.locator('[data-act="edToggle"]').first().click(); await pausa(600);
await V(() => { localStorage.setItem("nduja_c3q", "alta"); }); await ricarica3d();
x = await pezzi3d("sc1");
ok(!x.scala.fe && !x.scala.ve && !x.scala.mu, "nel 3D: la rampa senza ringhiera");
await V(() => { localStorage.setItem("nduja_c3piano", "primo"); }); await ricarica3d();
x = await pezzi3d("sc1");
ok(x.buco.fe > 0, `al primo piano il buco ha ancora la ringhiera (${x.buco.fe} vertici)`);
await vista([13.6, 3.6, 10.6], [11.2, 0, 7.4]); await pausa(1200);
await foto("02-buco-primo-piano", f.locator(".c33tela"));
await muta((d) => { d.piani.terra.scale[0].rg = { ...d.piani.terra.scale[0].rg, buco: false }; }); await pausa(2500);
x = await pezzi3d("sc1"); ok(!x.buco.fe, "«intorno al buco: no» → al primo piano niente ringhiera");
await muta((d) => { d.piani.terra.scale[0].rg = { l: "no", buco: true, t: "vetro", c: "bianco" }; }); await pausa(2500);
x = await pezzi3d("sc1"); ok(x.buco.ve > 0 && x.buco.fe > 0, "buco col vetro: lastre di vetro e corrimano");
await muta((d) => { d.piani.terra.scale[0].rg = { l: "no", buco: true }; }); await pausa(1500);

/* ---------- gradini con la ringhiera a bacchette bianca a destra e il pianerottolo ---------- */
await V(() => { localStorage.setItem("nduja_c3piano", "terra"); }); await ricarica3d();
await muta((d) => { d.piani.terra.scale.push({ id: "gr1", tipo: "gradini", x: 2.2, y: 2.6, a: 0, w: 1.2, n: 3, alz: .17, ped: .3, pl: 1, rg: { l: "dx", t: "ringhiera", c: "bianco" } }); }); await pausa(2600);
x = await pezzi3d("gr1");
ok(x.scala.fe > 0 && x.col === "#eceae5", `gradini col pianerottolo: ringhiera a bacchette bianca (${x.scala.fe} vertici, colore ${x.col})`);
const lato = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); let xs = []; m.V.scene.traverse(o => { if (o.isMesh && o.userData?.rg === "fe" && o.parent?.userData?.scala === "gr1") { o.geometry.computeBoundingBox(); xs = [o.geometry.boundingBox.min.x, o.geometry.boundingBox.max.x, o.geometry.boundingBox.min.z, o.geometry.boundingBox.max.z]; } }); return xs; });
ok(lato[0] > 2.6 && lato[1] < 2.9, `a destra di chi sale (x da ${lato[0]?.toFixed(2)} a ${lato[1]?.toFixed(2)}; i gradini vanno da 1,6 a 2,8)`);
ok(lato[3] - lato[2] > 1.4, `continua dritta sul pianerottolo (lunga ${(lato[3] - lato[2]).toFixed(2)} m su 1,6)`);
await muta((d) => { d.piani.terra.scale.find(o => o.id === "gr1").rg = { l: "due", t: "muretto" }; }); await pausa(2500);
x = await pezzi3d("gr1"); ok(x.scala.mu > 0 && !x.scala.fe, "tutte e due a muretto: muretti, niente ferro");
await muta((d) => { d.piani.terra.scale.find(o => o.id === "gr1").rg = { l: "dx", t: "vetro", c: "legno" }; }); await pausa(2500);
x = await pezzi3d("gr1"); ok(x.scala.ve > 0 && x.col === "#9a6b42", `a destra in vetro col corrimano in legno (${x.col})`);
await muta((d) => { d.piani.terra.scale.find(o => o.id === "gr1").rg = { l: "dx", t: "ringhiera", c: "bianco" }; }); await pausa(2500);
/* contro un muro: la gradinata attaccata al muro del soggiorno (x = 0) con la ringhiera a sinistra → non si disegna */
await muta((d) => { d.piani.terra.scale.push({ id: "gr2", tipo: "gradini", x: .75, y: 4.4, a: 0, w: 1.2, n: 2, alz: .17, ped: .3, rg: { l: "sx", t: "ringhiera" } }); }); await pausa(2500);
x = await pezzi3d("gr2"); ok(!x.scala.fe, "ringhiera a sinistra contro il muro: non si disegna");
await muta((d) => { d.piani.terra.scale.find(o => o.id === "gr2").rg = { l: "due", t: "ringhiera" }; }); await pausa(2500);
x = await pezzi3d("gr2"); ok(x.scala.fe > 0, "tutte e due: si disegna solo quella libera");
await muta((d) => { d.piani.terra.scale = d.piani.terra.scale.filter(o => o.id !== "gr2"); }); await pausa(1500);
await vista([4.6, 2.6, 5.4], [2.2, .3, 2.4]); await pausa(1200);
await foto("03-gradini-ringhiera-destra", f.locator(".c33tela"));

/* ---------- 🌙 gradini a mezzaluna e a quarto di cerchio ---------- */
await muta((d) => { d.piani.terra.scale.push({ id: "ml1", tipo: "gradini", forma: "mezzaluna", x: 8.1, y: 10.65, a: 0, w: 2, n: 3, alz: .16, ped: .3 },
  { id: "qc1", tipo: "gradini", forma: "quarto", x: 13.75, y: 10.75, a: 0, w: 1.2, n: 3, alz: .16, ped: .3, mat: "cotto" }); }); await pausa(2600);
const fm = await V(async () => { const S = await import("./js/casa3d/scale.js"), d = await import("./js/casa3d/dati.js"), L = d.piano("terra").scale;
  const g = id => { const F = S.forma(L.find(o => o.id === id), 1); return { n: F.gradini.length, lati: F.gradini.map(s => s.pts.length), r: F.gradini.map(s => +s.r.toFixed(3)), y: F.gradini.map(s => [+s.y0.toFixed(2), +s.y1.toFixed(2)]), ped: F.pedata, ing: S.ingombro(F.x) }; };
  return { ml: g("ml1"), qc: g("qc1") }; });
ok(fm.ml.n === 3 && fm.ml.lati.every(k => k >= 24 && k <= 34) && JSON.stringify(fm.ml.r) === "[1,0.7,0.4]", `mezzaluna: 3 semicerchi (${fm.ml.lati.join(", ")} lati), raggi ${fm.ml.r.join(" · ")} m (diametro 2 m, pedata 30 cm)`);
ok(JSON.stringify(fm.ml.y) === "[[0,0.16],[0.16,0.32],[0.32,0.48]]", "…uno sull'altro, alzata 16 cm");
ok(fm.qc.n === 3 && JSON.stringify(fm.qc.r) === "[1.2,0.9,0.6]" && Math.abs(fm.qc.ing[0] - 1.2) < 1e-9 && Math.abs(fm.qc.ing[1] - 1.2) < 1e-9, `quarto di cerchio: raggi ${fm.qc.r.join(" · ")}, ingombro 1,2 × 1,2 m`);
await muta((d) => { const o = d.piani.terra.scale.find(o => o.id === "ml1"); o.pl = .5; }); await pausa(1500);
const pl = await V(async () => { const S = await import("./js/casa3d/scale.js"), d = await import("./js/casa3d/dati.js"), F = S.forma(d.piano("terra").scale.find(o => o.id === "ml1"), 1); return F.gradini.map(s => +s.r.toFixed(3)); });
ok(JSON.stringify(pl) === "[1.1,0.8,0.5]", `col pianerottolo: in cima il mezzo cerchio pieno da 50 cm, i gradini intorno (${pl.join(" · ")})`);
await muta((d) => { const o = d.piani.terra.scale.find(o => o.id === "ml1"); o.rg = { l: "due", t: "ringhiera", c: "grigio" }; }); await pausa(2500);
x = await pezzi3d("ml1"); ok(!x.scala.fe && x.tri > 200, `3D mezzaluna: prismi curvi (${Math.round(x.tri)} triangoli); contro il muro della casa le estremità non hanno ringhiera`);
await muta((d) => { d.piani.terra.scale.find(o => o.id === "ml1").y = 12; }); await pausa(2500);
x = await pezzi3d("ml1"); ok(x.scala.fe > 0, `staccata dal muro: la ringhiera grigia sulle due estremità (${x.scala.fe} vertici)`);
await muta((d) => { const o = d.piani.terra.scale.find(o => o.id === "ml1"); o.y = 10.65; delete o.rg; }); await pausa(1500);
x = await pezzi3d("qc1"); ok(x.tri > 100 && !x.scala.fe, `3D quarto di cerchio: ${Math.round(x.tri)} triangoli, senza ringhiera`);
/* casa rialzata di 60 cm: il quarto di cerchio con 3 gradini scelti a mano e «da terra» → 3 gradini da 20 cm, dalla terra al pavimento */
const alto = () => V(async () => { const m = await import("./js/casa3d/vista3d.js"), T = await import("./js/vendor/three/three.module.min.js"); let o = null; m.V.scene.traverse(x => { if (x.userData?.scala === "qc1") o = x; });
  const B = new T.Box3().setFromObject(o), fl = new T.Box3(); m.V.scene.traverse(x => { if (x.userData?.stanza === "sog") fl.setFromObject(x); }); return { y0: B.min.y, y1: B.max.y, pav: fl.max.y }; });
await muta((d) => { d.cfg.rialzo = .6; const o = d.piani.terra.scale.find(o => o.id === "qc1"); o.n = 3; }); await pausa(2600);
let ya = await alto();
await muta((d) => { d.piani.terra.scale.find(o => o.id === "qc1").terra = true; }); await pausa(2600);
let yb = await alto();
ok(Math.abs(ya.y0 - ya.pav) < .02 && Math.abs(yb.y1 - yb.pav) < .02 && Math.abs(yb.y1 - yb.y0 - .6) < .02, `casa rialzata: col numero scelto partono dal pavimento (${ya.y0.toFixed(2)}); «da terra» salgono da ${yb.y0.toFixed(2)} al pavimento (${yb.pav.toFixed(2)})`);
await muta((d) => { delete d.cfg.rialzo; const o = d.piani.terra.scale.find(o => o.id === "qc1"); delete o.terra; }); await pausa(1500);
await V(() => { localStorage.setItem("nduja_c3muri", "tagliata"); }); await ricarica3d();
await vista([15.6, 3.2, 15.4], [11, .2, 10.4]); await pausa(1300);
await foto("04-mezzaluna-quarto-3d", f.locator(".c33tela"));

/* pianta 2D: gli archi, il tocco li sceglie, il pannello «Forma» */
await V(() => { localStorage.setItem("nduja_c3q", "2d"); }); await ricarica3d();
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="scalini"]').click(); await pausa(500);
await V(async () => { const ed = await import("./js/casa3d/editor.js"); Object.assign(ed.E.v, { cx: 11, cy: 9.5 }); });
await f.locator('[data-act="c3tool"][data-v="scalini"]').click(); await pausa(500);
const archi = await f.locator(".c3sc.grd").evaluateAll(L => L.map(g => [...g.querySelectorAll(".c3scg")].reduce((s, e) => s + (e.getAttribute("d").match(/L/g) || []).length, 0)));
ok(archi.filter(k => k > 30).length >= 2, `pianta: gli archi dei gradini curvi (${archi.join(", ")} tratti)`);
await p.mouse.click(...await da2d(13.75, 10.75)); await pausa(600);
ok(await V(async () => (await import("./js/casa3d/editor.js")).E.sel?.id) === "qc1", "tocco sul quarto di cerchio: scelto");
ok(await f.locator('[data-act="c3scForma"]').count() === 3 && await f.locator('[data-act="c3scForma"].act[data-v="quarto"]').count() === 1, "pannello: «Forma» con dritti, mezzaluna, quarto di cerchio");
ok(/Raggio del gradino più basso/.test(await f.locator("#c3w").innerText()), "a quarto di cerchio la misura è il raggio");
await muta((d) => { d.cfg.rialzo = .6; }); await pausa(800);
ok(await f.locator('[data-act="c3scTerra"]').count() === 2, "casa rialzata: nel pannello «Partono da terra / dal pavimento»");
await f.locator('[data-act="c3scTerra"][data-v="0"]').click(); await pausa(400);
ok((await scala("terra", "qc1")).terra === false, "«Dal pavimento» salvato (terra = false)");
await muta((d) => { delete d.cfg.rialzo; delete d.piani.terra.scale.find(o => o.id === "qc1").terra; }); await pausa(800);
await f.locator(".c3tela").evaluate(e => e.scrollIntoView()); await foto("05-pianta-curvi", f.locator(".c3tela"));
await f.locator('[data-act="c3scForma"][data-v="mezzaluna"]').click(); await pausa(400);
let s = await scala("terra", "qc1"); ok(s.forma === "mezzaluna" && s.w >= 2.4 - 1e-9, `→ mezzaluna: diametro ${s.w} m (il doppio del raggio)`);
await f.locator('[data-act="c3scForma"][data-v="dritti"]').click(); await pausa(400);
s = await scala("terra", "qc1"); ok(!s.forma, "→ dritti: come i gradini di prima");
/* girare un gradino curvo con la maniglia */
await f.locator('[data-act="c3scForma"][data-v="quarto"]').click(); await pausa(400);
await f.locator('[data-act="c3scGira"]').click(); await pausa(400);
s = await scala("terra", "qc1"); ok(+s.a === 90, "↻ 90°: il quarto di cerchio si gira come gli altri");

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
