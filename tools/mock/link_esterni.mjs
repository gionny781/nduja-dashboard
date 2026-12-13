// Prova dei link esterni dentro il pannello di Home Assistant (0.8.31.5, #46).
// L'iframe del finto Home Assistant prende lo stesso «sandbox» di ha-panel-iframe; le pagine esterne (Google Maps, GitHub) rispondono
// finte con la COOP, come quelle vere. Senza la correzione la scheda nuova finisce in errore (ERR_BLOCKED_BY_RESPONSE), con la correzione si apre.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/link_esterni.mjs   (NOSB=1: senza sandbox)
import { chromium } from "playwright-core";
const SB = "allow-forms allow-popups allow-pointer-lock allow-same-origin allow-scripts allow-modals allow-downloads";   // come ha-panel-iframe
const PROVE = [["carburante", ".cb1r", "classifica dei distributori"], ["carburante", 'svg a[target="_blank"]', "puntina sulla mappa"], ["home", '[data-act="verInfo"]', "versione sotto il logo (window.open)"]];
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let fallite = 0;
for (const [pg, sel, nome] of PROVE) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.route(/^https:\/\/(www\.)?(google\.com|github\.com)\//, r => r.fulfill({ status: 200, contentType: "text/html",
    headers: { "Cross-Origin-Opener-Policy": "same-origin-allow-popups" }, body: "<title>finta</title><h1 id=ok>caricata</h1>" }));
  const p = await ctx.newPage();
  p.on("pageerror", e => { console.log("PAGEERR", e.message); fallite++; });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`); await p.evaluate(() => localStorage.clear());
  if (!process.env.NOSB) await p.addInitScript(sb => document.addEventListener("DOMContentLoaded", () => { const f = document.getElementById("fr"); if (f) { f.setAttribute("sandbox", sb); f.src = f.src; } }), SB);
  await p.reload(); await p.waitForTimeout(3500);
  const f = p.frames().find(x => x !== p.mainFrame());
  await f.evaluate(h => location.hash = h, pg); await p.waitForTimeout(1800);
  const [pop] = await Promise.all([ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null), f.click(sel)]);
  if (pop) { await pop.waitForLoadState().catch(() => {}); await pop.waitForTimeout(1000); }
  const ok = !!pop && await pop.$("#ok").then(x => !!x).catch(() => false);
  if (!ok) fallite++;
  console.log((ok ? "✓ " : "✗ ") + nome + (pop ? " · " + pop.url() : " · nessuna scheda"));
  await ctx.close();
}
await b.close();
console.log("\nfallite:", fallite); process.exit(fallite ? 1 : 0);
