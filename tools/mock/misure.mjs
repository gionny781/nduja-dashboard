// Prova delle misure di schede e riquadri (0.8.12) sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/misure.mjs <pagina> <larghezza> <altezza> "passo|passo|…"
// Passi: edit (entra in ✏️ Modifica), click:<selettore>, wait:<ms>, shot:<file.png> (schermata), full:<file.png> (pagina intera),
//   layout (stampa le scelte salvate: misure, riquadri, schede, ordine, home), reload (ricarica la plancia e torna alla pagina),
//   eval:<js> (nella plancia, stampa il risultato), drag:<da>~><a>[@dopo|@prima|@sopra|@sotto] col mouse, dito:<da>~><a> col dito (pressione lunga).
// Variabili come shot.mjs: L=1, LAYOUT='{…}', LS='{…}', TOUCH=1 (schermo touch).
import { chromium } from "playwright-core";
const [,, pagina = "home", w = "1280", h = "1000", passi = ""] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, hasTouch: !!process.env.TOUCH || passi.includes("dito:"), deviceScaleFactor: 1 });
const p = await ctx.newPage();
p.on("pageerror", e => console.log("PAGEERR", e.message));
p.on("console", m => { if (m.type() === "error" && !/404|TUNNEL/.test(m.text())) console.log("CONSOLE", m.text()); });
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([lay, light, ls]) => { localStorage.clear(); if (lay) localStorage.setItem("mockLayout", lay); if (light) localStorage.setItem("nduja_theme", "light");
  for (const [k, v] of Object.entries(JSON.parse(ls || "{}"))) localStorage.setItem(k, v); }, [process.env.LAYOUT || "", process.env.L || "", process.env.LS || ""]);
let f;
async function apri() { await p.reload(); await p.waitForTimeout(2500); f = p.frames()[1]; await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500); }
await apri();
const cdp = await ctx.newCDPSession(p);
const tocca = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
async function centro(sel) {
  const [s, lato] = sel.split("@"), el = f.locator(s).first();
  await el.evaluate(e => { const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 120) e.scrollIntoView({ block: "center" }); }).catch(() => {});
  const r = await el.boundingBox(); if (!r) throw new Error("non trovo " + s);
  return { x: r.x + (lato === "dopo" ? r.width * .9 : lato === "prima" ? r.width * .1 : lato === "sotto" ? r.width / 2 : r.width / 2), y: r.y + (lato === "sotto" ? r.height * .9 : lato === "sopra" ? r.height * .1 : r.height / 2) };
}
async function trascina(da, a, dito) {
  const A = await centro(da);
  if (dito) { await tocca("touchStart", A.x, A.y); await p.waitForTimeout(450); } else { await p.mouse.move(A.x, A.y); await p.mouse.down(); }
  const B = await centro(a), N = 20;
  for (let i = 1; i <= N; i++) { const x = A.x + (B.x - A.x) * i / N, y = A.y + (B.y - A.y) * i / N; dito ? await tocca("touchMove", x, y) : await p.mouse.move(x, y); await p.waitForTimeout(30); }
  await p.waitForTimeout(400);
  dito ? await tocca("touchEnd") : await p.mouse.up(); await p.waitForTimeout(900);
}
for (const s of passi.split("|").filter(Boolean)) {
  const i = s.indexOf(":"), k = i < 0 ? s : s.slice(0, i), v = i < 0 ? "" : s.slice(i + 1);
  if (k === "edit") { await f.click('[data-act="edToggle"]'); await p.waitForTimeout(700); }
  else if (k === "click") { await f.click(v).catch(e => console.log("CLICK FAIL", v, e.message.split("\n")[0])); await p.waitForTimeout(700); }
  else if (k === "wait") await p.waitForTimeout(+v);
  else if (k === "shot") await p.screenshot({ path: v });
  else if (k === "full") { const H = await f.evaluate(() => document.documentElement.scrollHeight); await p.setViewportSize({ width: +w, height: Math.min(H + 40, 6000) }); await p.waitForTimeout(500); await p.screenshot({ path: v }); await p.setViewportSize({ width: +w, height: +h }); }
  else if (k === "layout") { const l = JSON.parse(await p.evaluate(() => localStorage.getItem("mockLayout")) || "{}"); console.log("LAYOUT", JSON.stringify({ misure: l.misure, riquadri: l.riquadri, schede: l.schede, ordine: l.ordine, home: l.home })); }
  else if (k === "reload") await apri();
  else if (k === "eval") console.log("EVAL", JSON.stringify(await f.evaluate(v)));
  else if (k === "drag" || k === "dito") { const [da, a] = v.split("~>"); await trascina(da, a, k === "dito"); console.log("TOAST", await f.evaluate(() => document.querySelector("#toast.show")?.textContent || "")); }
}
await b.close();
