// Prove della 0.8.54.4: le sezioni che si aprono (<details>) restano come le lascia chi le tocca, anche quando la pagina si aggiorna.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v08544.mjs [cartella]
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v08544"; await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const vero = (c, m, x = "") => { if (!c) errori++; console.log(c ? "✅" : "❌", m, c ? "" : x); };
async function apri(ls, pagina) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); p.on("pageerror", e => vero(false, "PAGEERR " + e.message));
  await p.goto("http://localhost:8765/tools/mock/host.html"); await p.evaluate(ls => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, ls);
  await p.reload(); await p.waitForTimeout(2800); const f = p.frames()[1]; await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1600); return { p, f };
}
const LAB = JSON.stringify({ configured: true, mode: "auto", lab: { caffe: ["u1"] } });
const CASI = [["caffe", "details.kfx", { mockCaffe: "ready", mockLayout: LAB }], ["auto", "details.car-x", {}]];
for (const [pag, q, ls] of CASI) {
  const { p, f } = await apri(ls, pag), sta = () => f.evaluate(q => document.querySelector(q)?.open, q);
  const giri = async () => { for (let i = 0; i < 3; i++) { await p.evaluate(i => window.mockStati({ c: { "sensor.macchina_caffe_espresso_water_level": { "+": { s: String(60 + i), lc: Date.now() / 1000 } } } }), i); await f.evaluate(() => import("/custom_components/nduja_dashboard/frontend/js/core.js").then(m => m.render(true))); await p.waitForTimeout(400); } };
  const c = await f.$(q + ">summary"); vero(!!c, `${pag}: c'è la sezione`); if (!c) { await p.close(); continue; }
  const prima = await sta(); await giri(); vero(await sta() === prima, `${pag}: non toccata, resta com'è`);
  await c.click(); await giri(); vero(await sta() === !prima, `${pag}: toccata, resta come l'ho lasciata`); await p.screenshot({ path: `${dir}/${pag}.png` });
  await c.click(); await giri(); vero(await sta() === prima, `${pag}: toccata di nuovo, torna com'era`);
  await c.focus(); await p.keyboard.press("Enter"); await giri(); vero(await sta() === !prima, `${pag}: anche da tastiera`); await p.close();
}
await b.close(); console.log(errori ? `\n${errori} controlli non passati` : "\nTutto a posto"); process.exit(errori ? 1 : 0);
