// Prova delle 👔 ore di lavoro (0.8.27) sul finto Home Assistant: apre Mario, il registro, un giorno «da segnare», aggiunge entrata e uscita a mano,
// controlla le ore (con la pausa tolta), scarica il CSV del mese e segna un permesso dal… al…. Uso (dalla radice, con python3 -m http.server 8765):
//   node tools/mock/lavoro.mjs /cartella/per/le/immagini
import { chromium } from "playwright-core";
const SH = process.argv[2] || ".";
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, locale: "it-IT" });
const p = await ctx.newPage();
p.on("pageerror", e => console.log("PAGEERR", e.message));
p.on("console", m => { if (/LAVORO/.test(m.text())) console.log(m.text().slice(0, 160)); });
await p.goto("http://localhost:8765/tools/mock/host.html");
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("mockLavoro", "1"); localStorage.setItem("nduja_lite","0"); });
await p.reload(); await p.waitForTimeout(2500);
const f = p.frames()[1];
await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1500);
const c = async s => { await f.click(s); await p.waitForTimeout(600); };
await c('.ps2[data-id="person.mario"]'); await c('.lv1k [data-act=lvReg]');
await c('.lv1r.ds');
await f.fill('#lv1no', '08:45'); await f.fill('#lv1nn', 'telefono scarico'); await c('[data-act=lvAggiungi]');
await f.fill('#lv1no', '17:20'); await c('[data-act=lvAggiungi]');
await p.screenshot({ path: SH + "/giorno-corretto.png" });
const txt = await f.$eval('#sheet', el => el.innerText);
console.log("ORE:", /7 h 35/.test(txt) && /8 h 35/.test(txt) ? "ok: 8 h 35 di presenza, 7 h 35 tolta la pausa" : "SBAGLIATE " + txt.slice(0, 300));
await c('[data-act=lvIndietro]');
const [dl] = await Promise.all([p.waitForEvent("download"), f.click('.lv1k [data-act=lvCsv]')]);
const fp = SH + "/mese.csv"; await dl.saveAs(fp); console.log("CSV", dl.suggestedFilename());
await c('.lv1k [data-act=lvAssNuova]');
await f.fill('#lv1ad', '2026-12-28'); await f.fill('#lv1aa', '2026-12-30'); await c('[data-act=lvAssTipo][data-v=permesso]'); await c('[data-act=lvAssSalva]');
await p.screenshot({ path: SH + "/dopo-assenza.png" });
await b.close();
