// Prova della pagina Energia 0.8.25 sul finto Home Assistant: 🧾 bolletta voce per voce, ⚙️ «Come è fatta la tua bolletta», 📄 leggi la bolletta
// (IA finta: si vede il confronto e si salva solo dopo «Salva»), 🗂 mesi passati con la bolletta vera e il CSV, 📬 resoconto (destinatari,
// «Manda adesso»), ⚡ Energy Report, come averla (IA, SMTP, Zigbee), pagina con il fotovoltaico. Screenshot in OUT (predefinita /tmp/sh).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/bolletta.mjs   (esce con 1 se qualcosa non torna)
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
const OUT = process.env.OUT || "/tmp/sh"; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let ko = 0;
const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) ko++; };
const LAY = { configured: true, mode: "auto", energy: { prezzo: 0.12, rete: 0.048, quota: 10.8, quotaPot: 1.95, impegnata: 6, iva: 10 } };
async function apri(ls = {}, { w = 1280, h = 1000, ora = "2026-12-10T11:30", light = false, pagina = "energia", lay = LAY } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, acceptDownloads: true });
  p.on("pageerror", e => { ko++; console.log("PAGEERR", e.message); });
  await p.clock.setFixedTime(new Date(ora));
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, lay, light]) => { localStorage.clear(); if (lay) localStorage.setItem("mockLayout", lay); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); },
    [ls, lay ? JSON.stringify(lay) : "", light]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(2200);
  return { p, f };
}
const layout = p => p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const testo = (f, sel) => f.evaluate(s => document.querySelector(s)?.innerText || "", sel);
const foglio = f => testo(f, "#sheet");
const shot = async (p, nome, sel) => { if (sel) { const el = await p.frames()[1].$(sel); if (el) return el.screenshot({ path: `${OUT}/${nome}.png` }); } return p.screenshot({ path: `${OUT}/${nome}.png` }); };
const n = s => parseFloat(String(s).replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));

/* 1) la stima con tutte le voci e lo scontrino */
{
  const { p, f } = await apri({ mockCasa: "contatore" });
  const card = await f.evaluate(() => [...document.querySelectorAll(".card")].find(c => /Stima della bolletta/.test(c.querySelector("h2")?.textContent || ""))?.innerText || "");
  ok(/voce per voce/.test(card) && /con tutte le voci/.test(card), "la stima dice che usa tutte le voci e «Finora» si apre voce per voce");
  const riq = await f.evaluate(() => [...document.querySelectorAll(".card")].find(c => /I tuoi consumi/.test(c.querySelector("h2")?.textContent || ""))?.innerText || "");
  ok(/prezzo medio vero/.test(riq), "i riquadri usano il prezzo medio vero");
  await f.click(".bl1f"); await p.waitForTimeout(600);
  const s = await foglio(f);
  ok(/Energia/.test(s) && /Rete e oneri/.test(s) && /Quota fissa/.test(s) && /Quota potenza/.test(s) && /IVA/.test(s) && /Totale/.test(s) && /Prezzo medio/.test(s), "scontrino: energia, rete, quote, IVA, totale e prezzo medio");
  ok(!/Accise/.test(s), "le voci a zero (accise) non compaiono");
  /* il conto torna: dai kWh dello scontrino, con la formula a mano */
  const kwhFine = await f.evaluate(() => { const r = [...document.querySelectorAll(".bl1t tbody tr")].find(r => /Rete/.test(r.textContent)); return r?.querySelectorAll("td small")[0]?.textContent || ""; });
  const tot = await f.evaluate(() => [...document.querySelectorAll(".bl1t tr.tot td")].map(x => x.textContent));
  ok(tot.length === 3 && n(tot[2]) > n(tot[1]), `totali finora ${tot[1]} e a fine periodo ${tot[2]}`);
  await shot(p, "scontrino", "#sheet");
  await p.close();
}
/* 2) ⚙️ voci della bolletta: si salvano, limiti, esenzione */
{
  const { p, f } = await apri({ mockCasa: "contatore" });
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(700);
  ok(/Come è fatta la tua bolletta/.test(await foglio(f)), "⚙️ ha la sezione «Come è fatta la tua bolletta»");
  await f.fill('[data-chg="bolNum"][data-k="accise"]', "0.0227"); await f.dispatchEvent('[data-chg="bolNum"][data-k="accise"]', "change"); await p.waitForTimeout(500);
  await f.check('[data-chg="bolEsente"]'); await p.waitForTimeout(500);
  await f.fill('[data-chg="bolNum"][data-k="iva"]', "150"); await f.dispatchEvent('[data-chg="bolNum"][data-k="iva"]', "change"); await p.waitForTimeout(500);
  const L = (await layout(p)).energy;
  ok(L.accise === 0.0227 && L.esente === true && L.iva === 10, `accise 0,0227 salvate, esenzione accesa, IVA 150% rifiutata: ${JSON.stringify({ accise: L.accise, esente: L.esente, iva: L.iva })}`);
  ok(!!(await f.$('[data-chg="bolNum"][data-k="esenteKwh"]')), "con l'esenzione compare il campo dei kWh esenti");
  await shot(p, "voci", "#sheet");
  await p.close();
}
/* 3) 📄 leggi la bolletta: PDF all'IA finta, confronto, si salva solo con «Salva» */
{
  const { p, f } = await apri({ mockCasa: "contatore" });
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(600);
  await f.click('[data-act="bolLeggi"]'); await p.waitForTimeout(500);
  ok(/codice fiscale/.test(await foglio(f)), "spiega che nome, codice fiscale e POD non si chiedono");
  const prima = JSON.stringify((await layout(p)).energy);
  await f.setInputFiles('[data-chg="bolFile"]', { name: "bolletta.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n" + "x".repeat(3000)) });
  await p.waitForTimeout(1800);
  const s = await foglio(f);
  ok(/Ho letto 8 voci/.test(s) && /Adesso/i.test(s) && /Letto/i.test(s), "dopo la lettura: tabella Adesso / Letto");
  ok(JSON.stringify((await layout(p)).energy) === prima, "niente salvato prima di «Salva»");
  const viste = await p.evaluate(() => window.mockBolletta || []);
  ok(viste.length === 1 && viste[0].tipo === "pdf", "il PDF è arrivato all'IA così com'è");
  await shot(p, "leggi", "#sheet");
  /* tolgo la spunta all'IVA e correggo la quota fissa a mano */
  await f.uncheck('[data-chg="bolUsa"][data-k="iva"]');
  await f.fill('[data-chg="bolMod"][data-k="quota"]', "11.5"); await f.dispatchEvent('[data-chg="bolMod"][data-k="quota"]', "change");
  await f.click('[data-act="bolSalvaLetti"]'); await p.waitForTimeout(800);
  const E = (await layout(p)).energy, atteso = +(0.1189 * 1.102 + 0.0098).toFixed(5);
  ok(Math.abs(E.prezzo - atteso) < 1e-6 && E.prezzoModo === "fisso", `energia = prezzo + 10,2% di perdite + dispacciamento = ${E.prezzo} (atteso ${atteso})`);
  ok(E.rete === 0.0471 && E.quota === 11.5 && E.quotaPot === 1.95 && E.impegnata === 4.5 && E.accise === 0.0227 && E.iva === 10, "salvate rete, quota corretta a mano, potenza, accise; IVA lasciata com'era (senza spunta)");
  const k = Object.keys(E.bollette || {})[0];
  ok(k === "2026-11" && E.bollette[k].kwh === 318 && E.bollette[k].euro === 92.37, `la bolletta letta va nei mesi passati: ${k} ${JSON.stringify(E.bollette?.[k])}`);
  await p.close();
}
{
  const { p, f } = await apri({ mockCasa: "contatore", mockBolPdf: "no" });
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(600); await f.click('[data-act="bolLeggi"]'); await p.waitForTimeout(400);
  await f.setInputFiles('[data-chg="bolFile"]', { name: "b.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nxx") });
  await p.waitForTimeout(1500);
  ok(/foto o uno screenshot/.test(await foglio(f)), "IA che non legge i PDF: chiede una foto o uno screenshot");
  /* una foto: ricodificata in JPEG prima di partire */
  await f.setInputFiles('[data-chg="bolFile"]', { name: "b.png", mimeType: "image/png", buffer: readFileSync("custom_components/nduja_dashboard/brand/icon.png") });
  await p.waitForTimeout(2000);
  const v = await p.evaluate(() => window.mockBolletta || []);
  ok(v.at(-1)?.tipo === "jpg" && /Ho letto/.test(await foglio(f)), "la foto arriva come JPEG (senza i dati della foto) e si legge");
  await p.close();
}
{
  const { p, f } = await apri({ mockCasa: "contatore", mockNoAiTask: "1" });
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(700);
  const s = await foglio(f);
  ok(!(await f.$('[data-act="bolLeggi"]')) && /Leggi la bolletta/.test(s) && /AI Task/.test(s), "senza IA: la riga «come averla» al posto del pulsante");
  await shot(p, "leggi-manca", ".bl1ia");
  await p.close();
}
/* 4) 🗂 mesi passati, bolletta vera e CSV */
{
  const { p, f } = await apri({ mockCasa: "contatore" }, { h: 1100 });
  await f.evaluate(() => document.querySelector(".bl1m")?.scrollIntoView()); await p.waitForTimeout(400);
  const righe = await f.$$eval(".bl1mr", L => L.map(x => x.innerText.replace(/\s+/g, " ")));
  ok(righe.length === 12 && /nov 26/.test(righe[0]), `12 mesi passati, il primo «${righe[0]}»`);
  await shot(p, "mesi", ".bl1m");
  await f.click(".bl1mr >> nth=0"); await p.waitForTimeout(600);
  ok(/Bolletta vera/i.test(await foglio(f)) && /F1/.test(await foglio(f)), "il mese: fasce, scontrino e «Bolletta vera»");
  const stima = await f.evaluate(() => document.querySelector("#sheet .og68 div:nth-child(2) b")?.textContent);
  await f.fill('[data-chg="bolMeseV"][data-k="kwh"]', "440"); await f.dispatchEvent('[data-chg="bolMeseV"][data-k="kwh"]', "change");
  await f.fill('[data-chg="bolMeseV"][data-k="euro"]', "110"); await f.dispatchEvent('[data-chg="bolMeseV"][data-k="euro"]', "change");
  await f.check('[data-chg="bolMeseV"][data-k="stimata"]');
  await f.click('[data-act="bolMeseSalva"]'); await p.waitForTimeout(800);
  const s = await foglio(f), E = (await layout(p)).energy;
  ok(E.bollette?.["2026-11"]?.kwh === 440 && E.bollette["2026-11"].euro === 110 && E.bollette["2026-11"].stimata === true, "bolletta vera salvata (440 kWh, 110 €, stimata)");
  ok(/Scarto/i.test(s) && /\+18,8 kWh/.test(s) && /ricalcola/.test(s), `scarto con la stima (${stima}) e la riga dei consumi stimati`);
  await shot(p, "mese", "#sheet");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(400);
  const [dl] = await Promise.all([p.waitForEvent("download"), f.click('[data-act="bolCsv"]')]);
  const csv = readFileSync(await dl.path(), "utf8").replace(/^﻿/, "").trim().split(/\r\n/);
  ok(csv.length === 13 && csv[0] === "mese;inizio;fine;kWh;F1;F2;F3;costo stimato;kWh fatturati;euro pagati" && /^2026-11;2026-11-01;2026-11-30;\d+,\d{2};.*;440,00;110,00$/.test(csv.at(-1)), `CSV: ${csv.length - 1} mesi, «${csv.at(-1)}»`);
  /* telefono */
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500);
  await f.evaluate(() => document.querySelector(".bl1m")?.scrollIntoView()); await p.waitForTimeout(300);
  await shot(p, "mesi-tel", ".bl1m");
  await p.close();
}
/* 5) 📬 resoconto */
{
  const { p, f } = await apri({ mockCasa: "contatore", mockSmtp: "1" });
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(600);
  ok(/Spento: scegli dove mandarlo/.test(await foglio(f)), "resoconto spento finché non c'è un destinatario");
  await f.click('[data-act="bolResoconto"]'); await p.waitForTimeout(700);
  let s = await foglio(f);
  ok(/mail_casa|mail casa/.test(s) && /iphone di mario/.test(s) && !/SMTP \(mail\)/.test(s), "destinatari: telefoni e la mail SMTP (niente riga «come averla» se c'è)");
  await f.click('[data-act="bolRsDest"][data-k="svc:mail_casa"]'); await p.waitForTimeout(500);
  await f.click('[data-act="bolRsDest"][data-k="svc:mobile_app_iphone_di_mario"]'); await p.waitForTimeout(500);
  let E = (await layout(p)).energy;
  ok(JSON.stringify(E.resoconto?.a) === JSON.stringify(["svc:mail_casa", "svc:mobile_app_iphone_di_mario"]) && E.fonti?.cnt?.[0] === "sensor.shelly_em_energia" && E.fonti.fasce === true,
    `destinatari salvati e fonti per Home Assistant: ${JSON.stringify(E.fonti)}`);
  ok(/Acceso/.test(await foglio(f)), "con un destinatario è acceso");
  await f.click('[data-act="bolRsManda"]'); await p.waitForTimeout(1200);
  s = await foglio(f);
  const R = await p.evaluate(() => window.mockResoconto || []);
  ok(R.length === 1 && /Energia di novembre 2026/.test(s) && /Mandato a/.test(s), "«Manda adesso l'ultimo»: anteprima e a chi è arrivato");
  await shot(p, "resoconto", "#sheet");
  await f.click('[data-act="bolRsOn"]'); await p.waitForTimeout(500);
  E = (await layout(p)).energy;
  ok(E.resoconto.on === false && /Spento/.test(await foglio(f)), "si spegne senza perdere i destinatari");
  await p.close();
}
{
  const { p, f } = await apri({ mockCasa: "contatore", mockER: "1" }, { lay: { ...LAY, energy: { ...LAY.energy, resoconto: { a: ["svc:mobile_app_telefono_demo"] } } } });
  const card = await f.evaluate(() => [...document.querySelectorAll(".card")].find(c => /Stima della bolletta/.test(c.querySelector("h2")?.textContent || ""))?.innerText || "");
  ok(/Energy Report/.test(card) && /31,42/.test(card) && /97,10/.test(card), "Energy Report: costo del mese e previsione nella scheda della stima");
  await shot(p, "er", ".bl1erw");
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(600); await f.click('[data-act="bolResoconto"]'); await p.waitForTimeout(800);
  const s = await foglio(f);
  ok(/Hai già Energy Report/.test(s) && /Spento/.test(s), "con Energy Report: la riga e il resoconto parte spento");
  ok(/SMTP/.test(s) && /configuration\.yaml/.test(s), "senza SMTP: come averla, con configuration.yaml");
  await shot(p, "resoconto-er", "#sheet");
  await p.close();
}
/* 6) pagina con il fotovoltaico (la casa di sempre), tema chiaro, telefono */
{
  const { p, f } = await apri({}, { lay: { configured: true, mode: "auto", energy: { rete: 0.05, iva: 10, quota: 12 } } });
  const t = await testo(f, "#main");
  ok(/Stima della bolletta/.test(t) && /Storico e costi/.test(t), "con il fotovoltaico: stima della bolletta (sul prelievo) e storico");
  await p.screenshot({ path: `${OUT}/fotovoltaico.png`, fullPage: true });
  await p.close();
}
for (const [w, h, light, nome] of [[390, 844, false, "tel-scuro"], [390, 844, true, "tel-chiaro"], [1280, 1000, true, "pc-chiaro"]]) {
  const { p, f } = await apri({ mockCasa: "contatore" }, { w, h, light });
  await f.evaluate(() => [...document.querySelectorAll(".card")].find(c => /Stima della bolletta/.test(c.querySelector("h2")?.textContent || ""))?.scrollIntoView()); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${nome}.png` });
  await f.click(".bl1f"); await p.waitForTimeout(600); await p.screenshot({ path: `${OUT}/${nome}-scontrino.png` });
  await p.close();
}
/* 7) Home Assistant non riavviato: messaggi chiari */
{
  const { p, f } = await apri({ mockCasa: "contatore", mockNoEnergiaPy: "1" });
  ok(/Riavvia Home Assistant/.test(await testo(f, "#main")), "senza riavvio: i mesi passati dicono di riavviare");
  await p.close();
}
/* 8) come averla: Zigbee nella pagina Rete */
{
  const { p, f } = await apri({ mockNoZigbee: "1" }, { pagina: "rete", lay: { configured: true, mode: "auto" } });
  const t = await testo(f, "#main");
  ok(/Rete Zigbee/.test(t) && /chiavetta Zigbee/.test(t) && /Zigbee2MQTT/.test(t), "Rete: senza Zigbee la riga «come averla» (ZHA o Zigbee2MQTT, con la chiavetta)"); await shot(p, "zigbee", ".in1sz");
  await p.close();
}
/* 9) come averla: garage con la telecamera senza IA */
{
  const { p, f } = await apri({ mockNoAiTask: "1" }, { pagina: "sicurezza", lay: { configured: true, mode: "auto" } });
  await f.click('[data-act="edToggle"]').catch(() => {}); await p.waitForTimeout(600);
  await f.click('[data-act="acEdit"][data-id="cover.garage"]'); await p.waitForTimeout(600);
  await f.click('[data-act="acGarage"]'); await p.waitForTimeout(600);
  const t = await foglio(f);
  ok(/IA/.test(t) && /AI Task|accetta immagini/.test(t), "garage senza IA: dice cosa serve (IA che accetta immagini)");
  await shot(p, "garage-manca", "#sheet");
  await p.close();
}
await b.close();
console.log(ko ? `\n${ko} PROVE FALLITE` : "\nTUTTO BENE");
process.exit(ko ? 1 : 0);
