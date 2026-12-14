// Prove della 0.8.32: schede vuote nascoste, 🧹 Pulisci della chat, foto della casa col meteo, sanificazione annunciata, pacchi in arrivo.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0832.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0832";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ko = m => { errori++; console.log("❌", m); }, okk = m => console.log("✅", m);
const BASE = { configured: true, mode: "auto" };
async function apri(ls, { w = 1280, h = 1000, pagina = "home", lento = false } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  if (lento) await p.emulateMedia({ reducedMotion: "reduce" });
  p.on("pageerror", e => ko("PAGEERR " + e.message));
  p.on("console", m => { const x = m.text(); if (/^(CHAT|FOTOCASA|API)/.test(x)) console.log("   ", x.slice(0, 200)); });
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f };
}
const conta = (f, sel) => f.evaluate(s => document.querySelectorAll(s).length, sel);
const testo = (f, sel) => f.evaluate(s => [...document.querySelectorAll(s)].map(x => x.textContent.replace(/\s+/g, " ").trim()).join(" | "), sel);
const tema = process.env.L ? "-chiaro" : "";

/* ---------- A) schede vuote ---------- */
{
  const lay = { ...BASE, home: { vuote: true } };
  /* prima con le schede vuote visibili (com'era), poi nascoste */
  { const { p, f } = await apri({ mockLayout: { ...BASE }, mockVuote: "1" }); await p.waitForTimeout(1500);
    const n = await conta(f, "section[data-vuota]"); console.log("   vuote visibili di partenza:", n, await testo(f, "section[data-vuota] .ch h2"));
    n >= 2 ? okk("A: di partenza le schede vuote si vedono ancora (Agenda, Lista…)") : ko("A: mi aspettavo almeno 2 schede vuote, sono " + n); await p.close(); }
  const { p, f } = await apri({ mockLayout: lay, mockVuote: "1" }); await p.waitForTimeout(1500);
  const tit = await testo(f, ".g3 > section .ch h2");
  const vuote = await conta(f, "section[data-vuota]");
  console.log("   schede:", tit.slice(0, 300));
  vuote === 0 ? okk("A: nessuna scheda vuota fuori da ✏️") : ko("A: schede vuote visibili: " + vuote);
  await f.evaluate(() => { const b = document.querySelector('[data-act="edToggle"]'); b?.click(); });
  await p.waitForTimeout(900);
  const inEd = await conta(f, ".hct1 .hv1");
  console.log("   in ✏️ segnate «vuota»:", inEd, await testo(f, ".hc1:has(.hv1) .hct1 b"));
  inEd >= 2 ? okk("A: in ✏️ Modifica le vuote si vedono, segnate «vuota»") : ko("A: in ✏️ segnate " + inEd);
  await p.screenshot({ path: `${dir}/a-modifica${tema}.png`, fullPage: true });
  const sw = await conta(f, '[data-act="hmVuote"].on');
  sw ? okk("A: interruttore «Nascondi le schede vuote» acceso in ✏️") : ko("A: interruttore non trovato");
  await p.close();
}
/* ---------- B) chat: Pulisci ---------- */
{
  const { p, f } = await apri({ mockChatDemo: "1" });
  (await conta(f, '[data-act="ktPulisci"]')) ? okk("B: tasto 🧹 Pulisci nella scheda Chat") : ko("B: niente Pulisci");
  await f.click('[data-act="ktPulisci"]'); await p.waitForTimeout(700);
  await p.screenshot({ path: `${dir}/b-pulisci${tema}.png` });
  const voci = await testo(f, ".sheet [data-act^=ktPulOk] b, #sheet [data-act^=ktPulOk] b");
  console.log("   voci:", voci);
  /* togli dalla scheda, poi Annulla */
  await f.click('[data-modo="scheda"]'); await p.waitForTimeout(600);
  (await conta(f, '[data-act="ktPulisci"]')) === 0 ? okk("B: scheda tolta subito") : ko("B: la scheda è ancora lì");
  await f.click('[data-act="toastAz"]'); await p.waitForTimeout(600);
  (await conta(f, '[data-act="ktPulisci"]')) ? okk("B: «Annulla» la rimette") : ko("B: Annulla non funziona");
  /* svuota per tutti (amministratore): due tocchi, poi 6 secondi */
  await f.click('[data-act="ktPulisci"]'); await p.waitForTimeout(500);
  await f.click('[data-modo="tutti"]'); await p.waitForTimeout(300); await f.click('[data-modo="tutti"]');
  await p.waitForTimeout(7000);
  const resta = await p.evaluate(() => JSON.parse(localStorage.getItem("mockChat") || "{}").conv?.famiglia?.msg?.length);
  resta === 0 ? okk("B: conversazione svuotata dopo i secondi dell'Annulla") : ko("B: messaggi rimasti " + resta);
  await p.close();
}
/* ---------- C) foto della casa col meteo ---------- */
const meteo = (stato, sun) => JSON.stringify({ "weather.forecast_casa": [stato, {}], ...(sun ? { "sun.sun": sun } : {}) });
const NOTTE = ["below_horizon", { elevation: -30, rising: false, next_rising: "@+8h", next_setting: "@+19h" }];
const GIORNO = ["above_horizon", { elevation: 30, rising: true, next_rising: "@+20h", next_setting: "@+6h" }];
for (const [nome, st, sun, w] of [["pioggia", "rainy", GIORNO, 1280], ["neve", "snowy", GIORNO, 390], ["notte", "clear-night", NOTTE, 1280], ["temporale", "lightning-rainy", GIORNO, 390]]) {
  const lay = { ...BASE, home: { foto: { file: "demo.svg", saluto: nome === "notte" } } };
  const { p, f } = await apri({ mockLayout: lay, mockEnt: meteo(st, sun) }, { w, h: w < 500 ? 844 : 1000 });
  await p.waitForTimeout(nome === "temporale" ? 6500 : 800);
  const k = await f.evaluate(() => document.querySelector(".fm1c canvas.fm1cv")?.dataset.k);
  const px = await f.evaluate(() => { const c = document.querySelector(".fm1c canvas.fm1cv"); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  const img = await f.evaluate(() => !!document.querySelector(".fm1c img.fm1i"));
  (k && img && px > 50) ? okk(`C: ${nome}: foto e disegno (${k}, ${px} pixel)`) : ko(`C: ${nome}: k=${k} img=${img} px=${px}`);
  const el = await f.$(".fm1c"); await el?.scrollIntoViewIfNeeded();
  const card = await f.$("section:has(.fm1c)");
  await (card || p).screenshot({ path: `${dir}/c-${nome}-${w}${tema}.png` });
  if (nome === "notte") { const s = await f.$("section.hero1f"); s ? (okk("C: foto anche nel saluto"), await s.screenshot({ path: `${dir}/c-saluto${tema}.png` })) : ko("C: saluto senza foto"); }
  await p.close();
}
{ /* movimento ridotto: un disegno solo, poi fermo */
  const lay = { ...BASE, home: { foto: { file: "demo.svg" } } };
  const { p, f } = await apri({ mockLayout: lay, mockEnt: meteo("rainy", GIORNO) }, { lento: true });
  const a = await f.evaluate(() => document.querySelector(".fm1c canvas")?.toDataURL().length); await p.waitForTimeout(1500);
  const bb = await f.evaluate(() => document.querySelector(".fm1c canvas")?.toDataURL().length);
  a && a === bb ? okk("C: con «Riduci il movimento» il disegno resta fermo") : ko(`C: movimento ridotto: ${a} ${bb}`);
  await p.close();
}
{ /* ⚙️ del Meteo: caricare una foto (canvas → JPEG, niente EXIF) e l'anteprima */
  const { p, f } = await apri({ mockLayout: { ...BASE } });
  await f.evaluate(() => document.querySelector('[data-act="edToggle"]')?.click()); await p.waitForTimeout(800);
  await f.click('[data-act="wxEdit"]'); await p.waitForTimeout(600);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC", "base64");
  await f.setInputFiles('input[data-chg="fmFile"]', { name: "casa.png", mimeType: "image/png", buffer: png }); await p.waitForTimeout(1500);
  const file = await p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout")).home?.foto?.file);
  /^foto-[0-9a-f]{16}\.jpg$/.test(file || "") ? okk("C: foto caricata come JPEG ripassato: " + file) : ko("C: caricamento: " + file);
  await f.click('[data-act="fmAnt"][data-v="neve"]'); await p.waitForTimeout(800);
  await p.screenshot({ path: `${dir}/c-impostazioni${tema}.png` });
  await p.close();
}
/* ---------- D) sanificazione annunciata ---------- */
{
  const ora = Date.now(), vecchio = ora - 40 * 864e5;
  const mc = { elettro: { rev: 3, dati: { sanif: { lavatrice: { da: vecchio, cicli: 0, fino: ora - 3600e3 }, lavastoviglie: { da: ora - 2 * 864e5, cicli: 0, fino: ora - 3600e3 } } } } };
  const { p, f } = await apri({ mockCasa: mc }, { pagina: "elettrodomestici" });
  await p.waitForTimeout(2500);
  const dov = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).elettro.dati.dovute);
  JSON.stringify(dov || []).includes("Lavatrice") ? okk("D: sanificazione da fare nei dati della casa (per il sensore): " + JSON.stringify(dov)) : ko("D: dovute = " + JSON.stringify(dov));
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(900);
  (await conta(f, '[data-act="apAnnOn"]')) ? okk("D: in ✏️ la scheda «Sanificazione annunciata»") : ko("D: niente scheda in ✏️");
  const auts = []; p.on("console", m => { const x = m.text(); if (/^API POST .*nduja_annuncio_sanif/.test(x)) auts.push(x); });
  await f.click('[data-act="apAnnOn"]'); await p.waitForTimeout(1800);
  auts.length ? okk("D: automazione «'Nduja · annuncio · sanificazione» scritta") : ko("D: automazione non scritta");
  const corpo = auts[0] ? JSON.parse(auts[0].slice(auts[0].indexOf("{"))) : null;
  if (corpo) { console.log("   ", JSON.stringify(corpo.triggers), JSON.stringify(corpo.conditions), JSON.stringify(corpo.actions).slice(0, 260));
    corpo.conditions.some(c => c.entity_id === "sensor.nduja_sanificazione") ? okk("D: parte solo se il sensore dice che serve") : ko("D: manca la condizione del sensore"); }
  /* di notte no */
  await f.fill('input[data-chg="apAnnOra"]', "23:30"); await f.dispatchEvent('input[data-chg="apAnnOra"]', "change"); await p.waitForTimeout(700);
  const oraSalvata = await p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout")).annunci?.sanif?.ora);
  oraSalvata !== "23:30" ? okk("D: le 23:30 rifiutate (notte), resta " + oraSalvata) : ko("D: accettato un orario di notte");
  const card = await f.$("section:has([data-act=apAnnOn])"); await card?.screenshot({ path: `${dir}/d-sanificazione${tema}.png` });
  /* ✓ Fatto toglie la lavatrice dal sensore */
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(700);
  await f.click('[data-act="apSanOk"][data-id="lavatrice"]').catch(() => ko("D: niente ✓ Fatto")); await p.waitForTimeout(1200);
  const dov2 = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).elettro.dati.dovute);
  !dov2 ? okk("D: «✓ Fatto» svuota il sensore subito") : ko("D: dopo Fatto dovute = " + JSON.stringify(dov2));
  await p.close();
}
/* ---------- E) pacchi in arrivo ---------- */
{
  const { p, f } = await apri({ mockPacchi: "1" });
  const av = await testo(f, ".av3 b"); console.log("   avvisi:", av.slice(0, 200));
  /2 pacchi in arrivo oggi/.test(av) ? okk("E: «2 pacchi in arrivo oggi» negli Avvisi") : ko("E: niente avviso dei pacchi");
  const s2 = await testo(f, '.av3[data-act="pkDet"] .tx span'); /Amazon 1, DHL 1/.test(s2) ? okk("E: dettaglio " + s2) : ko("E: dettaglio " + s2);
  await f.click('.av3[data-act="pkDet"]'); await p.waitForTimeout(700);
  await p.screenshot({ path: `${dir}/e-pacchi${tema}.png` });
  await p.close();
  const q = await apri({});
  (await conta(q.f, '.av3[data-act="pkDet"]')) === 0 ? okk("E: senza Mail and Packages niente avviso") : ko("E: avviso senza integrazione");
  await q.p.close();
}
await b.close();
console.log(errori ? `\n${errori} controlli non passati` : "\nTutto a posto");
process.exit(errori ? 1 : 0);
