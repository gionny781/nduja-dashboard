// Prova 0.8.5.3: brani di Jellyfin (finto, tools/mock/jellyfin_finto.py sulla porta 8766) su questo dispositivo e sulle casse.
// node tools/mock/prova_jellyfin.mjs chromium <brano|tutto|casuale> <qui|media_player.x|sel:media_player.x> <out.png> [larghezza] [altezza] [L=chiaro]
import { chromium } from "playwright-core";
const [,, _br = "chromium", brano = "Secondo passo", dove = "qui", out = "jf.png", w = "1280", h = "1000", light = ""] = process.argv;
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on("pageerror", e => console.log("PAGEERR", e.message));
p.on("console", m => { const x = m.text(); if (/^SVC|PAGEERR/.test(x) || (m.type() === "error" && !/404|Failed to load resource/.test(x))) console.log("CONSOLE", x.slice(0, 400)); });
await p.goto("http://localhost:8765/tools/mock/host.html");
await p.evaluate(([light, dove]) => { localStorage.clear(); localStorage.setItem("mockJF", "http://127.0.0.1:8766"); if (light) localStorage.setItem("nduja_theme", "light"); }, [light, dove]);
await p.reload(); await p.waitForTimeout(2500);
const f = p.frames()[1];
await f.evaluate(() => location.hash = "musica"); await p.waitForTimeout(1500);
if (dove !== "qui") {
  // scelta nel «Suona su» della ricerca di Music Assistant, come Giovanni
  if (dove.startsWith("sel:")) { await f.selectOption('select[data-chg="ma1cassa"]', dove.slice(4)); }
  else await f.click(`[data-act="mu1dove"][data-id="${dove}"]`);
  await p.waitForTimeout(1200);
}
for (const n of ["Jellyfin", "Musica", "Trio Prova", "Strade di prova"]) { await f.click(`.mu1tb:has-text("${n}")`).catch(e => console.log("CLICK FAIL", n)); await p.waitForTimeout(900); }
if (brano === "tutto" || brano === "casuale") await f.click(`[data-act="mu1tutto"]${brano === "casuale" ? '[data-v="1"]' : ':not([data-v])'}`);
else await f.click(`.mu1lr:has-text("${brano}")`);
await p.waitForTimeout(4000);
const st = await f.evaluate(() => ({ lettore: document.querySelector(".mu1q .mu1n")?.innerText.replace(/\n/g, " | "), tempo: document.querySelector("[data-mu1t]")?.textContent,
  toast: [...document.querySelectorAll(".toast, .toasts *")].map(x => x.innerText).filter(Boolean).slice(-2).join(" / "), dove: localStorage.getItem("nduja_mu_dove") || Object.entries(localStorage).filter(([k]) => /mu_dove/.test(k)).map(x => x.join("=")).join() }));
console.log("STATO", JSON.stringify(st));
await p.screenshot({ path: out, fullPage: false });
await b.close();
