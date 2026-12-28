// 🧪 Prova della Casa 3D · 0.8.28 sul finto Home Assistant (mockCasa3dDemo): 🌳 giardino più vero (#43: siepi anche lungo il bordo della zona,
// cespugli e piante da esterno, pavimenti ghiaia / vialetto / autobloccanti / terra), 🌬️ getto d'aria degli split (#43) e ☀️ sole, luna e stelle
// nel cielo (#44).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_giardino.mjs [cartella] [passi]     passi: tutti (predefinito) | foto (solo screenshot)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); Q=semplice per la grafica semplice.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-giardino", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 700, Q = process.env.Q || "alta";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { errori++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : W < 1100 ? "-tab" : "") + (Q !== "alta" ? "-" + Q : "");
let f = null, fr = null;
const foto = async (nome, el) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);
/* cambia il sole e aspetta che la 3D l'abbia preso (la macchina di prova può essere lenta) */
const sole = async (el, az) => { await V(([el, az]) => window.parent.mockStati({ c: { "sun.sun": { "+": { s: el > 0 ? "above_horizon" : "below_horizon", a: { elevation: el, azimuth: az } } } } }), [el, az]);
  for (let i = 0; i < 40; i++) { if (await V(async el => { const v = (await import("./js/casa3d/vista3d.js")).V; return v.astro?.sole.el === el && !!v.skyK; }, el)) break; await pausa(150); } await pausa(300); };

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, q]) => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", q); localStorage.setItem("nduja_c3muri", "intera");
  if (light) localStorage.setItem("nduja_theme", "light");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 35, azimuth: 110 }] })); }, [process.env.L || "", Q]);
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);

const misuraFps = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); let n = 0; v.V.camera.position.set(28, 12, 18); v.V.controls.target.set(9, 0, 5.5); v.V.controls.update(); const t0 = performance.now();
  await new Promise(ok => { const giro = () => { v.prova.gira(.02); n++; if (performance.now() - t0 < 2500) requestAnimationFrame(giro); else ok(); }; requestAnimationFrame(giro); });
  return +(n / ((performance.now() - t0) / 1000)).toFixed(1); });
await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.cfg = { ...dd.cfg, terreno: "prato" }; }); }); await pausa(1200);   // il prato intorno anche prima: si confronta solo il giardino
const fps0 = await misuraFps();
/* ---------- 🌳 le zone all'aperto con i pavimenti nuovi ---------- */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  d.muta(dd => { dd.cfg = { ...dd.cfg, terreno: "prato" }; dd.piani[f0].stanze.push(
    { id: "gia", nome: "Giardino", pav: "prato", fuori: "giardino", pts: R(13, 0, 22, 7) },
    { id: "via", nome: "Vialetto", pav: "vialetto", fuori: "giardino", pts: R(13, 7, 22, 8.4) },
    { id: "ghi", nome: "Ghiaia", pav: "ghiaia", fuori: "giardino", pts: R(13, 8.4, 22, 10) },
    { id: "pau", nome: "Posto auto", pav: "autobloccanti", fuori: "giardino", pts: R(0, 10, 6, 13) },
    { id: "ort", nome: "Orto", pav: "terra", fuori: "giardino", pts: R(6, 10, 13, 12) }); }); }, f0);
await pausa(1500);
const pav = await V(async () => { const m = await import("./js/casa3d/modello.js"); return ["ghiaia", "vialetto", "autobloccanti", "terra"].map(k => { const tx = m.texPavimento(k); return [k, tx.image.width]; }); });
ok(pav.every(([, w]) => w === 512), "pavimenti all'aperto disegnati: " + pav.map(x => x[0]).join(", "));
const nPav = await V(async () => (await import("./js/casa3d/editor.js")).PAV().length);
ok(nPav === 18, `nella scheda della stanza ${nPav} pavimenti (con porfido e cemento, 0.8.28.3, il cemento stampato, 0.8.29.3, e i tre della 0.8.49)`);

/* ---------- siepe lungo il bordo del giardino (non sul lato della casa), piante ---------- */
const sp = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), a = await import("./js/casa3d/arreda.js");
  const s = u.posa("siepe", [17.5, 1], f0); const L = u.siepeBordo(f0, s.id) || [];
  const M = a.mobiliDi(d.piano(f0)).filter(m => m.k === "siepe"), C = u.conflitti(f0);
  return { n: L.length, w: L.map(m => m.w), x: L.map(m => [m.x, m.y, m.a]), conf: M.filter(m => C.has(m.id)).map(m => C.get(m.id)), lato: L.some(m => Math.abs(m.x - 13.3) < .2 && m.a % 180 === 90) }; }, f0);
ok(sp.n === 3 && !sp.lato, `siepe lungo il bordo: ${sp.n} pezzi (${sp.w.join(", ")} m), niente sul lato della casa`);
ok(!sp.conf.length, "i pezzi di siepe non si danno fastidio negli angoli" + (sp.conf.length ? ": " + sp.conf.join(",") : ""));
const piante = [["palma", 15.2, 2.4], ["ulivo", 19.6, 4.2], ["cespuglio", 14.2, 5.8], ["arbusto_fiorito", 21, 1.4], ["albero_frutto", 16.8, 5], ["cipresso", 14, 9.2], ["cipresso", 21, 9.2], ["vaso_grande", 13.6, 7.7],
  ["aiuola", 19, 1.3], ["siepe", 9.5, 11.6]];
const ids = await V(async ([f0, piante]) => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"); const out = [];
  for (const [k, x, y] of piante) { const m = u.posa(k, [x, y], f0); out.push(m?.id); }
  const o = out[out.length - 1]; d.muta(dd => { const m = dd.piani[f0].mobili.find(q => q.id === o); Object.assign(m, { tipo: "fiori", fiore: "giallo", verde: "chiaro", h: 1, w: 4, a: 0, x: 9.5, y: 11.6 }); });
  const m4 = out[3]; d.muta(dd => { const m = dd.piani[f0].mobili.find(q => q.id === m4); m.fiore = "lilla"; });
  return out; }, [f0, piante]);
ok(ids.every(Boolean), `piante messe: ${piante.map(x => x[0]).join(", ")}`);
await pausa(1500);
const costr = await V(async ids => { const v = await import("./js/casa3d/vista3d.js"); return ids.map(id => { const it = v.V.arr?.items.get(id); let n = 0; it?.g.traverse(o => { if (o.isMesh) n += o.geometry.attributes.position.count; }); return n; }); }, ids);
ok(costr.every(n => n > 0), "piante e siepi nel 3D (vertici: " + costr.join(", ") + ")");
const semp = await V(async () => { const C = await import("./js/casa3d/catalogo.js"); return ["siepe", "palma", "ulivo", "cespuglio", "aiuola"].map(k => [k, C.forme({ k }).length, C.forme({ k }, { semplice: true }).length]); });
ok(semp.every(([, a, s]) => s < a), "grafica semplice: piante più leggere (" + semp.map(([k, a, s]) => `${k} ${a}→${s}`).join(", ") + ")");
const lim = await V(async () => { const C = await import("./js/casa3d/catalogo.js"); return [C.misure({ k: "siepe", w: 15, h: 3, d: 1.2 }), C.misure({ k: "cipresso", h: 9 })]; });
ok(lim[0].w === 15 && lim[0].h === 3 && lim[1].h === 9, "misure: siepe lunga 15 m, cipresso alto 9 m");
/* la pianta 2D disegna le foglie della palma (girate) */
const imp = await V(async () => { const a = await import("./js/casa3d/arreda.js"); return (a.pianta({ k: "palma", x: 0, y: 0, a: 0 }, q => [q[0] * 50, q[1] * 50], 50).match(/<path|<polygon/g) || []).length; });
ok(imp >= 6, `pianta 2D della palma: si vedono le foglie (${imp} forme)`);

/* ---------- 🌬️ gli split: azzurro con swing nel soggiorno, arancione in cucina ---------- */
const sx = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js");
  const a = u.posa("condizionatore", [1.4, .2], f0), b = u.posa("condizionatore", [6.2, 2.2], f0);
  d.muta(dd => { const M = dd.piani[f0].mobili; M.find(o => o.id === a.id).ent = "climate.soggiorno"; M.find(o => o.id === b.id).ent = "climate.cucina"; });
  return { a: a.id, b: b.id, pa: [a.x, a.y, a.a], pb: [b.x, b.y, b.a], fa: u.flussoClima("climate.soggiorno"), fb: u.flussoClima("climate.cucina") }; }, f0);
console.log("  split:", JSON.stringify([sx.pa, sx.pb]));
ok(sx.fa?.k === "freddo" && sx.fa.vel === .8 && sx.fa.swing.v && !sx.fa.swing.o, `soggiorno: raffresca, ventola alta, swing su e giù (${JSON.stringify(sx.fa)})`);
ok(sx.fb?.k === "caldo" && sx.fb.vel === .25 && !sx.fb.swing.v, `cucina: scalda, ventola bassa, niente swing`);
await pausa(1500);
const getto = id => V(async id => { const it = (await import("./js/casa3d/vista3d.js")).V.arr.items.get(id), A = it?.aria; if (!A) return null;
  const c = A.geo.attributes.color.array, P = A.geo.attributes.position.array; return { vis: A.pts.visible, col: [c[0], c[1], c[2]], p: Array.from(P.slice(0, 12)).map(v => +v.toFixed(3)), n: A.N }; }, id);
const g1 = await getto(sx.a); await pausa(500); const g2 = await getto(sx.a), gb = await getto(sx.b);
ok(g1?.vis && g1.col[2] > g1.col[0], `getto azzurro nel soggiorno (${g1?.n} particelle)`);
ok(gb?.vis && gb.col[0] > gb.col[2], "getto arancione in cucina");
ok(g1 && g2 && g1.p.some((v, i) => Math.abs(v - g2.p[i]) > .01), "il getto si muove");
await V(async ([x, y]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(x + 3.6, 2.1, 3.4); v.V.controls.target.set(x, 1.5, .9); v.V.controls.update(); }, sx.pa); await pausa(900);
await foto("10-getto-freddo", f.locator(".c33tela"));
await V(async ([x, y]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(x + 5, 2.5, y + 2.6); v.V.controls.target.set(x + .7, 1.45, y); v.V.controls.update(); }, sx.pb); await pausa(900);
await foto("11-getto-caldo", f.locator(".c33tela"));
/* i due getti dall'alto, con i muri tagliati (lo split sopra il taglio resta un'ombra trasparente, il getto si vede) */
await V(async () => { localStorage.setItem("nduja_c3muri", "tagliata"); (await import("./js/core.js")).render(true); }); await pausa(2500);
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(7.2, 5.2, 6.8); v.V.controls.target.set(3.6, 1, 1.6); v.V.controls.update(); }); await pausa(1200);
await foto("12-getti-dall-alto", f.locator(".c33tela"));
await V(async () => { localStorage.setItem("nduja_c3muri", "intera"); (await import("./js/core.js")).render(true); }); await pausa(2500);
await V(() => window.parent.mockStati({ c: { "climate.soggiorno": { "+": { s: "off", a: { hvac_action: "off" } } } } })); await pausa(800);
ok((await getto(sx.a))?.vis === false, "clima spento: niente getto");
await V(() => window.parent.mockStati({ c: { "climate.soggiorno": { "+": { s: "cool", a: { hvac_action: "cooling" } } } } })); await pausa(600);
/* «Riduci movimento»: il getto resta fermo */
await p.emulateMedia({ reducedMotion: "reduce" }); await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.ver = -1; v.statiCambiati(); }); await pausa(300);
const r1 = await getto(sx.a); await pausa(600); const r2 = await getto(sx.a);
ok(r1?.vis && r1.p.every((v, i) => Math.abs(v - r2.p[i]) < 1e-6), "con «Riduci movimento» il getto c'è ma è fermo");
await p.emulateMedia({ reducedMotion: "no-preference" }); await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.ver = -1; v.statiCambiati(); });

/* ---------- ☀️ il cielo: sole al mattino, tramonto, notte con la luna e le stelle ---------- */
/* guarda verso un azimut: la telecamera dalla parte opposta, un po' bassa, verso il centro della casa */
const guarda = (az, alto = 7, dist = 22) => V(async ([az, alto, dist]) => { const v = await import("./js/casa3d/vista3d.js"), V_ = v.V, d = v.prova.dirCielo(az), c = V_.centro;
  V_.camera.position.set(c.x - d[0] * dist, alto, c.z - d[1] * dist); V_.controls.target.set(c.x, 0, c.z); V_.controls.update(); }, [az, alto, dist]);
const pixel = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"), c = v.V.sky, P = v.V.cieloP; if (!c || c.hidden) return { nasc: true };
  const g = c.getContext("2d"), k = c.width / v.V.W, leggi = q => q ? Array.from(g.getImageData(Math.round(q[0] * k), Math.round(q[1] * k), 1, 1).data) : null;
  const d = g.getImageData(0, 0, c.width, Math.round(P.hy * k)).data; let stelle = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 150) stelle++;
  return { sole: leggi(P.sole), luna: leggi(P.luna), P, stelle }; });
await guarda(110); await pausa(900);
let px = await pixel();
ok(px.sole && px.sole[3] > 200 && px.sole[0] > 230, `mattino (35°, 110°): il sole nel cielo dietro la casa (${px.P?.sole?.map(Math.round)})`);
await foto("20-sole-mattino", f.locator(".c33tela"));
await guarda(290); await pausa(500); px = await pixel();
ok(!px.sole, "guardando dall'altra parte il sole non c'è");
await sole(2, 240); await guarda(240); await pausa(900);
const s2 = await V(() => getComputedStyle(document.querySelector(".c33tela")).getPropertyValue("--c3s2"));
const rgb = s2.match(/\d+/g).map(Number);
px = await pixel();
ok(rgb[0] > rgb[2] && px.sole, `tramonto (2°, 240°): sole basso e cielo caldo (${s2.trim()})`);
await foto("21-tramonto", f.locator(".c33tela"));
await sole(-2.5, 248); await pausa(600); px = await pixel();
ok(!px.sole, "sole sotto l'orizzonte: non si vede");
await sole(-25, 330);
const lu = await V(async () => (await import("./js/casa3d/vista3d.js")).prova.data("2026-12-17T19:30:00Z").luna);
ok(lu.el > 15 && lu.eta > .15 && lu.eta < .35, `luna del 17 dicembre 2026 alle 20:30: alta ${lu.el.toFixed(0)}°, fase ${lu.eta.toFixed(2)} (primo quarto)`);
await guarda(lu.az, 6); await pausa(900); px = await pixel();
ok(px.luna && px.luna[3] > 150, `notte: la luna nel cielo (${px.P?.luna?.map(Math.round)})`);
ok(px.stelle > 30, `notte: le stelle (${px.stelle} pixel)`);
await foto("22-notte-luna", f.locator(".c33tela"));
const piena = await V(async () => (await import("./js/casa3d/vista3d.js")).prova.data("2026-12-24T21:00:00Z").luna);
ok(piena.eta > .45 && piena.eta < .55, `24 dicembre 2026: luna piena (${piena.eta.toFixed(2)})`);
const sens = await V(async () => { const c = await import("./js/core.js"); c.S["sensor.moon_phase"] = { entity_id: "sensor.moon_phase", state: "last_quarter", attributes: {} };
  const e = (await import("./js/casa3d/vista3d.js")).prova.data("2026-12-24T21:00:00Z").luna.eta; delete c.S["sensor.moon_phase"]; return e; });
ok(sens === .75, "con l'integrazione Luna la fase viene dal sensore (ultimo quarto)");
await V(async () => (await import("./js/casa3d/vista3d.js")).prova.data("2026-12-17T19:30:00Z"));
/* ⚙️ l'interruttore */
await V(async () => { const c = await import("./js/core.js"); c.ACT.c3cieloSw(); }); await pausa(500);
ok((await pixel()).nasc, "⚙️ «Sole e luna nel cielo» spento: niente cielo");
await V(async () => { const c = await import("./js/core.js"); c.ACT.c3cieloSw(); }); await pausa(500);
ok(!(await pixel()).nasc, "…e riacceso");

/* ---------- la casa col giardino, di giorno, e la pianta 2D ---------- */
await sole(35, 110); await V(async () => (await import("./js/casa3d/vista3d.js")).prova.data(null));
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(28, 12, 18); v.V.controls.target.set(14, 0, 5.5); v.V.controls.update(); }); await pausa(1200);
await foto("30-giardino", f.locator(".c33tela"));
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(19, 4.2, 12.5); v.V.controls.target.set(17, 1, 4); v.V.controls.update(); }); await pausa(1000);
await foto("31-piante", f.locator(".c33tela"));
const fps1 = await misuraFps();
console.log(`  ⏱ girando la casa (grafica «${Q}», macchina di prova senza scheda video): ${fps0} fps senza giardino, ${fps1} con giardino, piante e getti`);
ok(fps1 >= fps0 * .6, "il giardino non rallenta troppo (almeno il 60% dei fotogrammi di prima)");
if (PASSI === "tutti") {
  await V(() => { localStorage.setItem("nduja_c3q", "2d"); }); await V(async () => (await import("./js/core.js")).render(true)); await pausa(2500);
  ok(await V(() => document.querySelectorAll('#c3p-ghiaia,#c3p-vialetto,#c3p-autobloccanti,#c3p-terra').length === 4), "pianta 2D: i motivi dei pavimenti nuovi");
  await f.locator(".c3tela").first().evaluate(e => e.scrollIntoView()); await foto("40-pianta-2d", f.locator(".c3tela").first());
}

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
