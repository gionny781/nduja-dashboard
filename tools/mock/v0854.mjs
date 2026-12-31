// Prove della 0.8.54: 🧪 Laboratorio con ☕ Macchina del caffè (solo per chi la accende).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0854.mjs [cartella]   (L=1 tema chiaro)
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0854", tema = process.env.L ? "-chiaro" : "";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const vero = (c, m, x = "") => { if (!c) errori++; console.log(c ? "✅" : "❌", m, c ? "" : x); };
const ACCESO = JSON.stringify({ configured: true, mode: "auto", lab: { caffe: ["u1"] } });
async function apri(ls, { w = 390, h = 844, pagina = "caffe" } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }), rete = [];
  p.on("pageerror", e => vero(false, "PAGEERR " + e.message)); p.on("request", r => rete.push(r.url()));
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  rete.length = 0; await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1]; await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1600);
  return { p, f, rete, testo: () => f.evaluate(() => document.querySelector("#main").innerText), log: () => p.evaluate(() => window.mockCaffeLog || []) };
}
const dove = f => f.evaluate(() => location.hash);

/* chi non c'entra non vede e non scarica niente */
for (const [n, ls] of [["senza macchina", { mockLayout: ACCESO }], ["spento", { mockCaffe: "ready" }], ["altro utente", { mockCaffe: "ready", mockNoAdmin: "1", mockLayout: ACCESO }], ["altro amministratore", { mockCaffe: "ready", mockNoPerson: "1", mockLayout: ACCESO }]]) {
  const A = await apri(ls);
  vero(await dove(A.f) === "#home" && !(await A.f.$('.kf, [data-id="caffe"]')) && !A.rete.some(u => /pages\/caffe\.js|css\/caffe\.css/.test(u)), `${n}: niente pagina, niente scheda, codice non scaricato`, await dove(A.f)); await A.p.close();
}
/* i 7 tocchi */
{ const A = await apri({ mockCaffe: "ready" }, { pagina: "impostazioni" });
  for (let i = 0; i < 7; i++) await A.f.click('[data-act="labVer"]', { delay: 5 });
  await A.p.waitForTimeout(900); if (!await A.f.$('[data-act="labSw"]')) await A.f.click("#im-lab>.im1t"); await A.p.waitForTimeout(500);
  await A.p.screenshot({ path: `${dir}/laboratorio${tema}.png` });
  await A.f.click('[data-act="labSw"][data-k="caffe"]'); await A.p.waitForTimeout(900);
  vero(JSON.stringify((await A.p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout")))).lab) === '{"caffe":["u1"]}', "acceso solo per chi l'ha toccato");
  await A.f.evaluate(() => location.hash = "caffe"); await A.p.waitForTimeout(1200); vero(await dove(A.f) === "#caffe", "la pagina c'è");
  await A.f.evaluate(() => location.hash = "impostazioni"); await A.p.waitForTimeout(900); if (!await A.f.$('[data-act="labSw"]')) await A.f.click("#im-lab>.im1t"); await A.p.waitForTimeout(400);
  await A.f.click('[data-act="labSw"][data-k="caffe"]'); await A.p.waitForTimeout(700);
  vero(!(await A.p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout")))).lab, "spento: non resta niente"); await A.p.close(); }
/* la voce nel menu: ci si arriva toccando, non dall'indirizzo (0.8.54.2); con l'ordine della Home già personalizzato la scheda c'è lo stesso */
for (const w of [390, 1280]) { const A = await apri({ mockCaffe: "standby", mockLayout: JSON.stringify({ ...JSON.parse(ACCESO), home: { hidden: ["acqua"], order: ["riepilogo", "persone", "meteo", "stanze"] } }) }, { w, h: 844, pagina: "home" });
  vero(!!(await A.f.$(".card.kf")), `scheda nella Home con ordine personalizzato (${w})`);
  if (w < 700) { await A.f.evaluate(() => [...document.querySelectorAll("button")].find(x => /^\W*Altro$/.test(x.innerText.trim()))?.click()); await A.p.waitForTimeout(700); }
  const vede = await A.f.evaluate(() => [...document.querySelectorAll('[data-act="go"][data-id="caffe"]')].filter(x => x.matches(".nav, .tab, nav *, .sheet *, .more *") && x.offsetParent).length);
  vero(vede > 0, `voce Caffè nel menu (${w})`); await A.p.screenshot({ path: `${dir}/menu-${w}${tema}.png` });
  await A.f.evaluate(() => [...document.querySelectorAll('[data-act="go"][data-id="caffe"]')].filter(x => x.offsetParent && !x.closest(".card")).pop()?.click()); await A.p.waitForTimeout(1200); vero(await dove(A.f) === "#caffe", `dal menu si apre (${w})`, await dove(A.f)); await A.p.close(); }
/* gli stati */
for (const [s, re] of [["ready", /Metti la tazza/], ["standby", /si accende da sola/], ["brewing", /sta scendendo/], ["processing", /Scalda o risciacqua/], ["action_required", /Guarda il pannello/], ["error", /segnala un errore/], ["unavailable", /Stacca la spina/]]) {
  const A = await apri({ mockCaffe: s, mockLayout: ACCESO }), T = await A.testo();
  const st = await A.f.evaluate(() => ({ off: [...document.querySelectorAll('[data-act="kfFai"]')].map(x => x.disabled), largo: document.documentElement.scrollWidth <= innerWidth + 1 }));
  vero(re.test(T) && st.largo && st.off.length === 2 && st.off.every(x => x === !["ready", "standby"].includes(s)), `stato ${s}`, JSON.stringify(st) + T.slice(0, 200));
  if (s === "standby") vero(/si legge da accesa/.test(T), "da spenta non dice che mancano i chicchi");
  await A.p.screenshot({ path: `${dir}/tel-${s}${tema}.png` }); await A.p.close();
}
{ const A = await apri({ mockCaffe: "ready", mockCaffeAcqua: "0", mockCaffeFondi: "12", mockLayout: ACCESO });
  vero(/Manca l'acqua/.test(await A.testo()) && /svuota/.test(await A.testo()) && await A.f.evaluate(() => document.querySelector('[data-act="kfFai"]').disabled), "senz'acqua non parte; fondi da svuotare"); await A.p.close(); }
/* decalcificazione e filtro (0.8.54.1): quanto resta, avviso dal 10% in giù */
{ const riga = f => f.evaluate(() => [...document.querySelectorAll(".kfll.due .kfl")].map(x => x.innerText.replace(/\s+/g, " ") + (x.classList.contains("ko") ? " !" : "")).join(" | "));
  for (const [ls, re, n] of [[{}, /Decalcificazione 90% \| .*Filtro 1\/8 60%$/, "percentuali senza avviso"], [{ mockCaffeCalcare: "10", mockCaffeFiltro: "4", mockCaffeNumero: "3" }, /10% · da fare ! \| .*3\/8 4% · cambialo !/, "dal 10% avvisa"],
    [{ mockCaffeFiltro: "0", mockCaffeNumero: "0" }, /^(?!.*Filtro).*90%$/, "senza filtro montato non lo chiede"]]) {
    const A = await apri({ mockCaffe: "ready", mockLayout: ACCESO, ...ls }), r = await riga(A.f); vero(re.test(r) && await A.f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "cura: " + n, r);
    await A.f.evaluate(() => document.querySelector(".kfll")?.scrollIntoView({ block: "center" })); await A.p.waitForTimeout(300); await A.p.screenshot({ path: `${dir}/cura-${n.replace(/\W+/g, "-")}${tema}.png` });
    if (ls.mockCaffeCalcare) { await A.f.evaluate(() => location.hash = "home"); await A.p.waitForTimeout(1200); vero(/decalcifica[\s\S]*cambia il filtro/.test(await A.f.evaluate(() => document.querySelector(".card.kf")?.innerText || "")), "cura: avviso anche nella Home"); }
    await A.p.close(); } }
/* un caffè: due tocchi, un comando solo */
{ const A = await apri({ mockCaffe: "ready", mockLayout: ACCESO }), q = '[data-act="kfFai"][data-k="espresso"]';
  await A.f.click(q); await A.p.waitForTimeout(300); vero(!(await A.log()).length && /La tazza c'è/.test(await A.testo()), "primo tocco: chiede la tazza, non manda niente");
  await A.p.screenshot({ path: `${dir}/tazza${tema}.png` });
  await A.f.evaluate(q => { const x = document.querySelector(q); x.click(); x.click(); x.click(); }, q); await A.p.waitForTimeout(1500);
  vero((await A.log()).length === 1 && /sta scendendo/.test(await A.testo()), "secondo tocco: un comando solo, anche toccando a raffica", JSON.stringify(await A.log())); await A.p.close(); }
/* comando senza risposta */
{ const A = await apri({ mockCaffe: "ready", mockCaffeMuta: "1", mockLayout: ACCESO }), q = '[data-act="kfFai"][data-k="lungo"]';
  await A.f.click(q); await A.p.waitForTimeout(200); await A.f.click(q); await A.p.waitForTimeout(700);
  vero(/Comando inviato/.test(await A.testo()) && await A.f.evaluate(q => document.querySelector(q).disabled, q), "in attesa: pulsanti fermi");
  await A.f.evaluate(() => { const v = Date.now; Date.now = () => v() + 160e3; }); await A.p.evaluate(() => window.mockStato("sensor.macchina_caffe_espresso_water_level", "69")); await A.p.waitForTimeout(900);
  vero(/non ha confermato/.test(await A.testo()) && (await A.log()).length === 1, "senza conferma lo dice e non riprova da solo", await A.testo()); await A.p.screenshot({ path: `${dir}/muta${tema}.png` });
  await A.f.click('[data-act="kfOk"]'); await A.p.waitForTimeout(500); vero(await A.f.evaluate(q => !document.querySelector(q).disabled, q), "«Ho guardato»: si può riprovare"); await A.p.close(); }
/* 0.8.54.3: accesa dal riposo i chicchi restano a 0 fino al primo caffè, e non devono fermare i pulsanti */
{ const A = await apri({ mockCaffe: "standby", mockLayout: ACCESO }), q = '[data-act="kfFai"][data-k="espresso"]', libero = () => A.f.evaluate(q => !document.querySelector(q).disabled, q);
  await A.f.click('[data-act="kfAcc"]'); await A.p.waitForTimeout(200); await A.f.click('[data-act="kfAcc"]'); await A.p.waitForTimeout(1500);
  const T = await A.testo(); vero(/Pronta/.test(T) && /dopo il primo caffè/.test(T) && !/manchino/.test(T) && await libero(), "accesa dal riposo: chicchi non ancora letti, pulsanti liberi", T.slice(0, 300)); await A.p.screenshot({ path: `${dir}/chicchi${tema}.png` });
  await A.f.click(q); await A.p.waitForTimeout(200); await A.f.click(q); await A.p.waitForTimeout(1200); vero((await A.log()).length === 2 && /sta scendendo/.test(await A.testo()), "accesa dal riposo: l'espresso parte"); await A.p.close(); }
{ const A = await apri({ mockCaffe: "ready", mockLayout: ACCESO }); await A.p.evaluate(() => window.mockStati({ c: { "sensor.macchina_caffe_espresso_bean_level": { "+": { s: "0", lc: Date.now() / 1000 } } } })); await A.p.waitForTimeout(900);
  vero(/Sembra che manchino i chicchi/.test(await A.testo()) && await A.f.evaluate(() => !document.querySelector('[data-act="kfFai"]').disabled), "chicchi finiti da accesa: avvisa ma non blocca", (await A.testo()).slice(0, 300)); await A.p.close(); }
/* accendi e spegni */
{ const A = await apri({ mockCaffe: "ready", mockLayout: ACCESO }); await A.f.click('[data-act="kfAcc"]'); await A.p.waitForTimeout(1500);
  vero(/Spenta/.test(await A.testo()), "si spegne"); await A.f.click('[data-act="kfAcc"]'); await A.p.waitForTimeout(200); await A.f.click('[data-act="kfAcc"]'); await A.p.waitForTimeout(1500);
  vero(/Pronta/.test(await A.testo()) && (await A.log()).length === 2, "si riaccende con conferma"); await A.p.close(); }
/* Home, computer, modifica */
{ const A = await apri({ mockCaffe: "brewing", mockLayout: ACCESO }, { pagina: "home" }); const el = await A.f.$(".card.kf"); vero(!!el, "scheda nella Home"); if (el) { await el.scrollIntoViewIfNeeded(); await A.p.waitForTimeout(400); await el.screenshot({ path: `${dir}/home${tema}.png` }); } await A.p.close(); }
for (const s of ["ready", "brewing"]) { const A = await apri({ mockCaffe: s, mockLayout: ACCESO }, { w: 1280, h: 900 }); await A.p.screenshot({ path: `${dir}/pc-${s}${tema}.png` }); await A.p.close(); }
{ const A = await apri({ mockCaffe: "ready", mockLayout: ACCESO }); await A.f.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "edit"; document.body.append(x); }); const e = await A.f.$('[data-act="edit"], [data-act="editToggle"]'); await A.f.evaluate(() => 0);
  const bt = await A.f.evaluate(() => [...document.querySelectorAll("button")].find(x => /Modifica/.test(x.innerText + x.title + (x.getAttribute("aria-label") || "")))?.click()); await A.p.waitForTimeout(700);
  const c = await A.f.$('[data-chg="kfFondi"]'); vero(!!c, "✏️ soglia dei fondi"); if (c) { await c.fill("3"); await c.press("Tab"); await A.p.waitForTimeout(700); vero((await A.p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout")))).caffe?.fondi === 3 && /svuota/.test(await A.testo()), "la soglia si salva e vale subito"); } await A.p.close(); }
await b.close(); console.log(errori ? `\n${errori} controlli non passati` : "\nTutto a posto"); process.exit(errori ? 1 : 0);
