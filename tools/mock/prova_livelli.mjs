// 🚨 Prova dei livelli delle notifiche (0.8.43) sul finto Home Assistant: pagina 🔔 Notifiche → 🚨 Livelli.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/prova_livelli.mjs [larghezza] [altezza] [file.png]     L=1 tema chiaro; LS='{…}' altre chiavi (mockAppVer, mockLivelli…)
// Cambia il livello delle «Pile scariche», manda la prova «Critico» e controlla in console cosa arriva al finto Home Assistant.
import { chromium } from "playwright-core";
const [,, w = "1280", h = "900", out = "livelli.png"] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const log = [];
p.on("pageerror", e => console.log("PAGEERR", e.message));
p.on("console", m => { const x = m.text(); if (/LIVELLI|PROVA APP/.test(x)) log.push(x); if (m.type() === "error" && !/404/.test(x)) console.log("CONSOLE", x); });
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ls]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light");
  for (const [k, v] of Object.entries({ mockApp: "1", mockAppVer: "0.21.0", ...JSON.parse(ls || "{}") })) localStorage.setItem(k, v); }, [process.env.L || "", process.env.LS || ""]);
await p.reload(); await p.waitForTimeout(2500);
const f = p.frames()[1];
await f.evaluate(() => location.hash = "notifiche"); await p.waitForTimeout(2000);
await f.click('[data-act="anScheda"][data-v="livelli"]'); await p.waitForTimeout(700);
const sel = f.locator('select[data-chg="anLiv"][data-k="batteria"]');
if (await sel.count()) {
  await sel.selectOption("passivo"); await p.waitForTimeout(800);
  await f.locator('[data-act="anLivProva"][data-k="critico"]').click(); await p.waitForTimeout(1200);
}
console.log("SELECT", await f.locator('select[data-chg="anLiv"]').count());
for (const x of log) console.log(x);
const c = f.locator('.fl1', { hasText: /Livelli degli avvisi|Alert levels/ });
if (await c.count()) { await c.scrollIntoViewIfNeeded(); await p.waitForTimeout(400); }
await p.waitForTimeout(2500);   // il toast se ne va
const card = f.locator("section.card.an1");
const box = await c.boundingBox().catch(() => null), cb = await card.boundingBox().catch(() => null);
if (box && cb) { const y = box.y - 10; await p.setViewportSize({ width: +w, height: Math.ceil(cb.y + cb.height + 20) }); await p.waitForTimeout(500);
  const b2 = await c.boundingBox(), c2 = await card.boundingBox();
  await p.screenshot({ path: out, clip: { x: c2.x, y: b2.y - 10, width: c2.width, height: Math.min(+h, c2.y + c2.height - b2.y + 10) } }); }
else await p.screenshot({ path: out });
await b.close();
