// Prova del microfono dell'app «Nduja Casa» (window.NDUJA_APP.microfono): la plancia chiede il microfono all'app
// invece che al browser, riceve i pezzi PCM e li manda ad Assist; «negato» mostra la spiegazione.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/micapp.mjs
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0, prove = 0;
const ok = (c, n) => { prove++; if (!c) errori++; console.log((c ? "✓ " : "✗ ") + n); };
async function apri(ls = {}) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(ls => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, ls);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(() => {
    window.__msg = [];
    window.NDUJA_APP = Object.assign(window.NDUJA_APP || {}, { microfono: true });
    window.webkit = { messageHandlers: { nduja: { postMessage: m => window.__msg.push(m) } } };
    // niente microfono del browser: se la plancia lo usasse, si vedrebbe
    navigator.mediaDevices && (navigator.mediaDevices.getUserMedia = () => { window.__gum = 1; return Promise.reject(new Error("browser")); });
  });
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1200);
  return { p, f };
}
{ const { p, f } = await apri({ mockAssistFrase: "accendi la luce", nduja_asVoce: "0" });
  await f.click('[data-act="vcApri"]'); await p.waitForTimeout(500);
  ok(await f.locator('[data-act="vcMic"]:not(.no)').count() === 1, "il microfono è disponibile anche senza https (lo dà l'app)");
  await f.click('[data-act="vcMic"]'); await p.waitForTimeout(800);
  ok((await f.evaluate(() => window.__msg)).includes("mic:avvia"), "la plancia chiede all'app di aprire il microfono");
  ok(!(await f.evaluate(() => window.__gum)), "…e non usa il microfono del browser");
  // l'app manda 3 pezzi di silenzio (Int16, 1600 campioni) in base64
  await f.evaluate(() => { const z = btoa(String.fromCharCode(...new Uint8Array(3200))); for (let i = 0; i < 3; i++) window.ndujaMicPCM?.(z); });
  await p.waitForTimeout(500);
  await f.click('[data-act="vcMic"]'); await p.waitForTimeout(3000);
  ok((await f.evaluate(() => window.__msg)).includes("mic:ferma"), "secondo tocco: la plancia chiude il microfono dell'app");
  const L = await p.evaluate(() => (window.mockAssistLog || []).map(x => x.msg.start_stage));
  ok(L[0] === "stt", "parte la corsa di Assist dalla voce (" + L.join(",") + ")");
  await p.close(); }
{ const { p, f } = await apri();
  await f.click('[data-act="vcApri"]'); await p.waitForTimeout(500);
  await f.click('[data-act="vcMic"]'); await p.waitForTimeout(500);
  await f.evaluate(() => window.ndujaMicErrore?.("negato")); await p.waitForTimeout(400);
  ok(/Impostazioni → Nduja Casa → Microfono/.test(await f.locator("body").innerText()), "permesso negato: spiega dove attivarlo");
  await p.close(); }
await b.close();
console.log(`\n${prove} prove, ${errori} errori`);
process.exit(errori ? 1 : 0);
