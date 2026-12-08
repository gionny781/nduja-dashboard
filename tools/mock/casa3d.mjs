// 🧪 Prova della Casa 3D (Laboratorio, 0.8.17) sul finto Home Assistant: dal Laboratorio spento (niente file 3D scaricati)
// ai 7 tocchi sulla versione, poi planimetria, scala, stanze, muri, porte, finestre, sposta, cancella, annulla, vista con le luci.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d.mjs [cartella-screenshot] [passi]      passi: tutti (predefinito) | spento | demo | mappa | tocco (con W=390)
// Variabili: L=1 tema chiaro; W=larghezza H=altezza (predefinite 1280 × 900).
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "fs";
const [,, OUT = "/tmp/casa3d", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const rete = [];
p.on("request", r => rete.push(r.url()));
const G_area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const foto = async nome => { await p.screenshot({ path: `${OUT}/${nome}.png` }); console.log("  📸", nome); };

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, demo]) => { localStorage.clear(); localStorage.setItem("nduja_c3q", "2d"); /* la pianta 2D della parte 1 (la 3D ha la sua prova: casa3d_3d.mjs) */ if (light) localStorage.setItem("nduja_theme", "light"); if (demo) localStorage.setItem("mockCasa3dDemo", "1"); }, [process.env.L || "", ["demo", "tocco"].includes(PASSI) ? "1" : ""]);
await p.reload(); await pausa(2500);
const f = p.frames()[1];
const vai = async id => { await f.evaluate(id => location.hash = id, id); await pausa(1200); };
const tela = async () => f.locator(".c3tela").boundingBox();

/* ---------- 1. Laboratorio spento: niente pagina, niente file ---------- */
if (!["demo", "tocco"].includes(PASSI)) {
  for (const pg of ["home", "impostazioni", "mappa", "luci"]) await vai(pg);
  await pausa(1500);
  const casa3d = rete.filter(u => /casa3d\/|pages\/casa3d|casa3d\.css|vendor\/three/.test(u));
  ok(!casa3d.length, "Laboratorio spento: nessun file della Casa 3D scaricato (nemmeno three.js)" + (casa3d.length ? " → " + casa3d.join(", ") : ""));
  ok(await f.evaluate(async () => { const { PAGES } = await import("./js/core.js"); return !PAGES.casa3d; }), "Laboratorio spento: la pagina non esiste");
  ok(!(await f.locator('#rail [data-id="casa3d"]').count()), "Laboratorio spento: niente voce nel menu");
  await vai("casa3d"); ok(await f.evaluate(() => location.hash) !== "#casa3d", "Laboratorio spento: #casa3d riporta alla Home");
  await vai("impostazioni");
  ok(!(await f.locator("#lab1").count()), "Impostazioni: niente sezione Laboratorio prima dei 7 tocchi");
  const ver = f.locator('[data-act="labVer"]'); await ver.scrollIntoViewIfNeeded();
  for (let i = 0; i < 6; i++) { await ver.click(); await pausa(120); }
  await pausa(300); ok(!(await f.locator("#lab1").count()), "6 tocchi: ancora niente");
  await ver.click(); await pausa(700);
  ok(await f.locator("#lab1").count() === 1, "7 tocchi: compare «🧪 Laboratorio»");
  await f.locator("#lab1").scrollIntoViewIfNeeded(); await foto("01-laboratorio");
  if (PASSI === "spento") { console.log(errori ? `✗ ${errori} errori` : "✓ niente errori"); await b.close(); process.exit(falliti || errori ? 1 : 0); }
  await f.locator('[data-act="labSw"][data-k="casa3d"]').click(); await pausa(900);
  ok(await f.evaluate(async () => { const { LAYOUT } = await import("./js/core.js"); return LAYOUT.lab?.casa3d === true; }), "Interruttore: LAYOUT.lab.casa3d = true");
  ok(await f.locator('#rail [data-id="casa3d"]').count() === 1 || TEL, "Laboratorio acceso: «Casa 3D» nel menu");
} else {
  await f.evaluate(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
}
await vai("casa3d"); await pausa(1500);
await foto(["demo", "tocco"].includes(PASSI) ? "10-vista" : "02-benvenuto");

/* aiuti: da pixel della planimetria o da metri allo schermo (le coordinate della pagina) */
const daPx = (x, y) => f.evaluate(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), pl = await import("./js/casa3d/planimetria.js"), d = await import("./js/casa3d/dati.js");
  const img = d.piano(ed.E.f).img, s = ed.aSchermo(pl.daImg(img, [x, y])), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]);
const daM = (x, y) => f.evaluate(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]);
const dati = () => f.evaluate(async () => { const ed = await import("./js/casa3d/editor.js"), d = await import("./js/casa3d/dati.js"); return { P: d.piano(ed.E.f), stato: d.D.stato, tool: ed.E.tool, sel: ed.E.sel, cfg: d.cfg() }; });
const netta = nome => f.evaluate(async nome => { const ed = await import("./js/casa3d/editor.js"); const c = ed.conti(); for (const x of c.st.values()) if (x.s.nome === nome) return x.netta; return null; }, nome);
const trascina = async (a, b, passi = 12) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= passi; i++) await p.mouse.move(a[0] + (b[0] - a[0]) * i / passi, a[1] + (b[1] - a[1]) * i / passi); await p.mouse.up(); await pausa(250); };
const tocca = async q => { if (TEL) await p.touchscreen.tap(q[0], q[1]); else await p.mouse.click(q[0], q[1]); await pausa(220); };
const strumento = async k => { await f.locator(`[data-act="c3tool"][data-v="${k}"]`).first().click(); await pausa(250); };

if (PASSI === "tutti") {
  /* ---------- 2. planimetria ---------- */
  /* la planimetria finta in PNG (come una foto o uno screenshot): esempio/planimetria.svg disegnata da Chromium */
  const png = `${OUT}/planimetria.png`;
  { const q = await b.newPage({ viewport: { width: 1500, height: 1200 } });
    await q.setContent(`<body style="margin:0">${readFileSync(new URL("../../custom_components/nduja_dashboard/frontend/esempio/planimetria.svg", import.meta.url), "utf8")}</body>`);
    await q.screenshot({ path: png }); await q.close(); }
  const ch = p.waitForEvent("filechooser");
  await f.locator('label.c3file').first().click();   // il pulsante è un <label> con l'input del file dentro (0.8.18.1)
  (await ch).setFiles(process.env.PIANTA || png);
  await pausa(2500);
  let x = await dati();
  ok(!!x.P.img?.file && x.P.img.w === 1500 && x.P.img.h === 1200, "planimetria caricata (1500 × 1200 px) " + (x.P.img?.file || ""));
  ok(x.tool === "scala", "dopo il caricamento si passa alla scala");
  await foto("03-scala-da-segnare");
  /* ---------- 3. scala: i due capi della quota 4,20 ---------- */
  await tocca(await daPx(700, 40)); await tocca(await daPx(1120, 40));
  await f.locator("#c3scm").fill("4,20"); await pausa(200); await foto("04-scala-segnata");
  await f.locator('[data-act="c3scalaOk"]').click(); await pausa(500);
  x = await dati();
  ok(Math.abs(x.P.img.s - .01) < .0002, `scala: 1 px = ${(x.P.img.s * 100).toFixed(3)} cm (atteso 1)`);
  ok(x.tool === "rett", "dopo la scala si passa a «Stanza»");
  /* ---------- 4. stanze rettangolari, agganciate ---------- */
  await trascina(await daPx(100, 100), await daPx(700, 660)); await pausa(300);
  x = await dati(); ok(x.P.stanze.length === 1, "prima stanza disegnata");
  await foto("05-prima-stanza");
  await f.locator('[data-act="c3areaChip"]', { hasText: "Soggiorno" }).first().click(); await pausa(400);
  x = await dati(); ok(x.P.stanze[0].nome === "Soggiorno" && x.P.stanze[0].area === "soggiorno", "«Che stanza è?» → Soggiorno collegato all'area");
  await trascina(await daPx(703, 103), await daPx(1120, 540));
  await f.locator('input[data-chg="c3nome"]').fill("Cucina"); await f.locator('input[data-chg="c3nome"]').press("Enter"); await f.locator('input[data-chg="c3nome"]').blur(); await pausa(400);
  x = await dati(); const cu = x.P.stanze[1];
  ok(cu?.area === "cucina", "nome «Cucina» → area proposta dal nome: " + cu?.area);
  ok(cu && Math.abs(cu.pts[0][0] - x.P.stanze[0].pts[1][0]) < 1e-6, "la cucina si attacca all'angolo del soggiorno");
  /* ---------- 5. forma libera ---------- */
  await strumento("libera");
  for (const q of [[1120, 100], [1400, 100], [1400, 540], [1120, 540]]) await tocca(await daPx(...q));
  await foto("06-forma-libera");
  await tocca(await daPx(1120, 100)); await pausa(300);
  x = await dati(); ok(x.P.stanze.length === 3 && x.P.stanze[2].pts.length === 4, "forma libera chiusa toccando il primo punto (4 angoli)");
  await f.locator('input[data-chg="c3nome"]').fill("Lavanderia"); await f.locator('input[data-chg="c3nome"]').blur(); await pausa(300);
  await strumento("rett"); await trascina(await daPx(700, 540), await daPx(1400, 660));
  await f.locator('input[data-chg="c3nome"]').fill("Disimpegno"); await f.locator('input[data-chg="c3nome"]').blur(); await pausa(300);
  await f.locator('select[data-chg="c3area"]').selectOption("corridoio"); await pausa(300);
  x = await dati(); ok(x.P.stanze[3]?.area === "corridoio", "area scelta a mano: Disimpegno → corridoio");
  /* soggiorno 6,00 × 5,60 al centro dei muri: a sinistra, sopra e sotto muri esterni (15 cm), a destra interni (5 cm) → 5,80 × 5,30 */
  const ns = await netta("Soggiorno"); ok(Math.abs(ns - 5.8 * 5.3) < .02, `superficie calpestabile del soggiorno ${ns?.toFixed(2)} m² (attesa 30,74)`);
  const nc = await netta("Cucina"); ok(Math.abs(nc - 4.1 * 4.2) < .02, `cucina ${nc?.toFixed(2)} m² (attesa 4,10 × 4,20 = 17,22)`);
  /* ---------- 6. porte e finestre ---------- */
  await strumento("porta"); await tocca(await daPx(700, 420)); await tocca(await daPx(100, 380));
  await strumento("finestra"); await tocca(await daPx(400, 100));
  await f.locator('[data-act="c3tipoAp"][data-v="portafinestra"]').click(); await pausa(200);
  await f.locator('[data-act="c3num"][data-k="w"][data-d="0.05"]').click(); await pausa(200);
  x = await dati(); ok(x.P.aperture.length === 3, "due porte e una finestra"); ok(x.P.aperture[2]?.tipo === "portafinestra" && Math.abs(x.P.aperture[2].w - 1.25) < 1e-6, "finestra → portafinestra larga 125 cm");
  await tocca(await daPx(900, 900)); await pausa(200);
  ok((await dati()).P.aperture.length === 3, "toccando fuori dai muri non si mette niente");
  await foto("07-porte-finestre");
  /* ---------- 7. muro a mano ---------- */
  await strumento("muro"); await trascina(await daPx(100, 1150), await daPx(700, 1150));
  x = await dati(); ok(x.P.muri.length === 1 && Math.abs(Math.hypot(x.P.muri[0].b[0] - x.P.muri[0].a[0], x.P.muri[0].b[1] - x.P.muri[0].a[1]) - 6) < .06, "muro disegnato, lungo 6 m");
  /* ---------- 8. sposta: un lato del disimpegno trascina anche gli angoli attaccati ---------- */
  await strumento("rett"); await trascina(await daPx(620, 660), await daPx(900, 1100));
  await f.locator('[data-act="c3areaChip"]').first().waitFor({ timeout: 1500 }).catch(() => {});
  await f.locator('input[data-chg="c3nome"]').fill("Bagno"); await f.locator('input[data-chg="c3nome"]').blur(); await pausa(300);
  await strumento("sposta");
  await tocca(await daPx(1000, 600)); await pausa(200);
  x = await dati(); ok(x.sel?.tipo === "stanza", "✋ toccando il disimpegno lo scelgo");
  const prima = JSON.stringify(x.P.stanze);
  await trascina(await daPx(1250, 660), await daPx(1250, 700)); await pausa(300);
  x = await dati(); const di = x.P.stanze[3], P0 = JSON.parse(prima);
  ok(Math.abs(Math.max(...di.pts.map(q => q[1])) - Math.max(...P0[3].pts.map(q => q[1])) - .4) < .051, "lato del disimpegno spostato di 40 cm");
  ok(JSON.stringify(x.P.stanze[0].pts) === JSON.stringify(P0[0].pts), "il soggiorno (allineato ma senza muro in comune) resta com'è");
  ok(x.P.stanze[4].pts.length === 6, `il bagno (muro in comune solo in parte, incrocio a T) prende due angoli: ${x.P.stanze[4].pts.length} angoli`);
  await foto("08-sposta-lato");
  await f.locator('[data-act="c3annulla"]').click(); await pausa(300);
  ok(JSON.stringify((await dati()).P.stanze) === prima, "↶ Annulla rimette com'era");
  await f.locator('[data-act="c3ripeti"]').click(); await pausa(300);
  ok(JSON.stringify((await dati()).P.stanze) !== prima, "↷ Ripeti lo rifà"); await f.locator('[data-act="c3annulla"]').click(); await pausa(300);
  /* ---------- 9. cancella ---------- */
  await strumento("cancella"); await tocca(await daPx(400, 1150)); await pausa(300);
  ok((await dati()).P.muri.length === 0, "🗑 muro cancellato"); await f.locator('[data-act="c3annulla"]').click(); await pausa(300); ok((await dati()).P.muri.length === 1, "↶ e torna");
  await pausa(1200); x = await dati(); ok(x.stato === "ok", "disegno salvato in Home Assistant");
  const salvato = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa3d") || "null"));
  ok(salvato?.dati?.piani && Object.values(salvato.dati.piani)[0].stanze.length === 5, "nel finto Home Assistant ci sono 5 stanze");
  /* ---------- 10. vista ---------- */
  await strumento("sposta"); await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
  await foto("09-vista");
}
if (PASSI === "demo") {
  /* ---------- la casa di esempio già disegnata: vista, modifica, planimetria (raddrizza e ritaglia), ⚙️ ---------- */
  let x = await dati();
  ok(x.P.stanze.length === 7 && x.P.aperture.length === 16, "casa di esempio: 7 stanze, 16 porte e finestre");
  ok((await f.locator(".c3lb").count()) >= 5, "vista: nomi e misure sopra le stanze");
  ok((await f.locator(".c3li").count()) >= 2, "vista: le luci delle stanze collegate");
  const ap = await f.evaluate(async () => [...document.querySelectorAll(".c3ap.aperta")].length);
  ok(ap === 2, "porta d'ingresso e portafinestra aperte (sensori) in arancione: " + ap);
  const lc = f.locator('.c3li[data-id="light.cucina"]'); if (await lc.count()) { const prima = await f.evaluate(async () => (await import("./js/core.js")).S["light.cucina"].state); await lc.click(); await pausa(600);
    ok(await f.evaluate(async () => (await import("./js/core.js")).S["light.cucina"].state) !== prima, "tocco su una luce della pianta: si accende o si spegne"); }
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(800);
  await foto("11-modifica-demo");
  await strumento("img"); await pausa(300); await foto("12-pannello-planimetria");
  /* raddrizza: la giro di 3°, poi tocco i due capi del muro di sopra */
  await f.locator('input[data-c3img="fine"]').evaluate(el => { el.value = "3"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }); await pausa(400);
  ok(Math.abs((await dati()).P.img.rot - 3) < .01, "«Di poco»: planimetria girata di 3°");
  await foto("13-storta");
  await f.locator('[data-act="c3modoImg"][data-v="raddrizza"]').click(); await pausa(200);
  await tocca(await daPx(150, 660)); await tocca(await daPx(1350, 660)); await pausa(500);   // una riga ben dentro la tela (in cima può finire sotto l'aiuto)
  ok(Math.abs((await dati()).P.img.rot) < .05, "📐 Raddrizza con un muro: torna dritta (" + (await dati()).P.img.rot + "°)");
  await f.locator('[data-act="c3modoImg"][data-v="ritaglia"]').click(); await pausa(300); await foto("14-ritaglia");
  const c0 = (await dati()).P.img.crop;
  await trascina(await daPx(c0[0], c0[1]), await daPx(c0[0] + 200, c0[1] + 100)); await pausa(300);
  const c1 = (await dati()).P.img.crop; ok(c1[0] > c0[0] + 150 && c1[1] > c0[1] + 60, "✂️ ritaglio: l'angolo in alto a sinistra trascinato " + JSON.stringify(c1));
  await f.locator('[data-act="c3annulla"]').click(); await pausa(300);
  await f.locator('[data-act="c3modoImg"][data-v=""]').first().click(); await pausa(200);
  await f.locator('[data-act="c3cfg"]').click(); await pausa(500); await foto("15-impostazioni");
  await f.locator('input[data-chg="c3cfgN"][data-k="muroInt"]').fill("12"); await f.locator('input[data-chg="c3cfgN"][data-k="muroInt"]').blur(); await pausa(400);
  ok(Math.abs((await dati()).cfg.muroInt - .12) < 1e-9, "⚙️ muri interni 12 cm");
  await f.locator('[data-act="sheetClose"]').first().click(); await pausa(300);
  await strumento("sposta"); await tocca(await daM(2.5, 2.5)); await pausa(300); await foto("16-stanza-scelta");
}
if (PASSI === "mappa") {
  /* ---------- dalla Mappa 2D ---------- */
  await f.evaluate(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js");
    await saveLayout({ ...LAYOUT, map: { _: { rooms: { soggiorno: { x: 0, y: 0, w: 4, h: 3 }, cucina: { x: 4, y: 0, w: 3, h: 3, extra: [{ x: 7, y: 0, w: 1, h: 2 }] }, corridoio: { x: 0, y: 3, w: 8, h: 1 } },
      aperture: [{ id: "a1", o: "v", x: 4, y: 1, w: 1, tipo: "porta" }, { id: "a2", o: "h", x: 1, y: 0, w: 2, tipo: "finestra", ent: "binary_sensor.finestra_soggiorno" }] } } }); });
  await vai("home"); await vai("casa3d"); await pausa(800);
  ok(await f.locator('[data-act="c3mappa"]').count() > 0, "benvenuto: «Parti dalla Mappa 2D»");
  await f.locator('[data-act="c3mappa"]').first().click(); await pausa(500); await foto("20-dalla-mappa");
  await f.locator('input[data-chg="c3casella"]').fill("1,5"); await f.locator('input[data-chg="c3casella"]').blur(); await pausa(300);
  await f.locator('[data-act="c3mappaOk"]').click(); await pausa(900);
  const x = await dati(), cu = x.P.stanze.find(s => s.area === "cucina");
  ok(x.P.stanze.length === 3, "3 stanze dalla Mappa"); ok(cu?.pts.length === 6, "la cucina a L diventa un poligono di 6 angoli");
  ok(Math.abs(G_area(cu.pts) - 1.5 * 1.5 * 11) < 1e-6, "cucina: 11 caselle × 2,25 m²");
  ok(x.P.aperture.length === 2 && x.P.aperture.some(a => a.ent === "binary_sensor.finestra_soggiorno"), "porte e finestre prese, col sensore");
  await foto("21-dalla-mappa-fatto");
}
if (PASSI === "tocco") {
  /* ---------- con il dito (telefono): rettangolo trascinato, lente sopra il dito, due dita per lo zoom ---------- */
  const cdp = await ctx.newCDPSession(p);
  const dito = (type, P) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: P.map(([x, y], i) => ({ x, y, id: i })) });
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(700);
  await strumento("rett");
  const n0 = (await dati()).P.stanze.length, a = await daM(1, 11), z = await daM(4, 13);
  await dito("touchStart", [a]); for (let i = 1; i <= 8; i++) { await dito("touchMove", [[a[0] + (z[0] - a[0]) * i / 8, a[1] + (z[1] - a[1]) * i / 8]]); await pausa(30); }
  await pausa(150); ok(await f.locator(".c3lente.on").count() === 1, "lente sopra il dito mentre trascino"); await foto("30-lente");
  await dito("touchEnd", []); await pausa(400);
  ok(await f.locator(".c3lente.on").count() === 0, "dito alzato: la lente sparisce");
  ok((await dati()).P.stanze.length === n0 + 1, "stanza disegnata col dito");
  const k0 = await f.evaluate(async () => (await import("./js/casa3d/editor.js")).E.v.k), c = await daM(6.5, 5);
  await dito("touchStart", [[c[0] - 40, c[1]], [c[0] + 40, c[1]]]); for (let i = 1; i <= 6; i++) { await dito("touchMove", [[c[0] - 40 - i * 12, c[1]], [c[0] + 40 + i * 12, c[1]]]); await pausa(30); }
  await dito("touchEnd", []); await pausa(300);
  const k1 = await f.evaluate(async () => (await import("./js/casa3d/editor.js")).E.v.k);
  ok(k1 > k0 * 1.6, `due dita: ingrandito da ${k0.toFixed(1)} a ${k1.toFixed(1)} px/m`);
  ok((await dati()).P.stanze.length === n0 + 1, "le due dita non disegnano niente");
  await foto("31-zoom");
}
console.log(errori ? `✗ ${errori} errori della pagina` : "✓ niente errori della pagina");
await b.close();
process.exit(falliti || errori ? 1 : 0);
