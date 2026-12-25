// Prova della 0.8.47 sul finto Home Assistant: 📡 canali preferiti della TV nella pagina Media (#52).
// Senza canali scelti la pagina Media resta com'era; in ✏️ l'amministratore li legge dalla TV LG (satellite e terrestre separati)
// o li scrive a mano; tocchi e la TV va sul canale (LG: tv/openChannel col suo id; le altre: le cifre col telecomando).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0847.mjs [cartella-per-le-schermate]  (L=1 tema chiaro)
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765, L = process.env.L ? "-chiaro" : "";
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
async function apri({ ls = {}, pagina = "media", w = 1280, h = 1000 } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  await p.route(/wikipedia|wikimedia/, r => r.abort());
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, !!process.env.L]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " "), sel);
const errori = log => log.filter(l => l.startsWith("PAGEERR"));
const layout = p => p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const clic = async (f, p, sel, ms = 700) => { await f.click(sel); await p.waitForTimeout(ms); };
const svc = p => p.evaluate(() => window.mockSvc || []);
const LG = "media_player.lg_camera", SAM = "media_player.tv_soggiorno";

/* 1) senza canali: niente sezione, nemmeno per l'amministratore fuori da ✏️ */
{ const { p, f, log } = await apri();
  ok(!(await f.$(".md1cns")) && !/Canali/.test(await testo(f, "#main")), "senza canali scelti nessuna sezione «Canali» (Samsung)");
  await clic(f, p, `[data-act="mdSel"][data-id="${LG}"]`, 900);
  ok(!/📡 Canali/.test(await testo(f, "#main")), "senza canali scelti nessuna sezione «Canali» (LG)");
  ok(!(await f.$(".md1st")), "la colonna delle App è quella di prima");
  ok(!errori(log).length, "nessun errore");
  await p.close(); }

/* 2) LG: in ✏️ leggi i canali, satellite e terrestre separati, scegli, ordina, apri */
for (const [w, h, nome] of [[1280, 1000, "canali"], [390, 844, "canali-tel"]]) {
  const { p, f, log } = await apri({ w, h });
  await clic(f, p, `[data-act="mdSel"][data-id="${LG}"]`, 900);
  await clic(f, p, '[data-act="edToggle"]', 900);
  ok(/＋ Scegli i canali/.test(await testo(f, "#main")), `${nome}: in ✏️ «＋ Scegli i canali»`);
  await clic(f, p, '[data-act="mdCnEd"]', 900);
  /* TV spenta: la lettura fallisce con un messaggio chiaro */
  await clic(f, p, '[data-act="mdCnLeggi"]', 900);
  ok(/Non riesco a leggere i canali/.test(await testo(f, "#sheet")), `${nome}: TV spenta → «Non riesco a leggere i canali» e si può aggiungere a mano`);
  /* la accendo col suo ⏻ e riapro il foglio */
  await clic(f, p, '#sheet [data-act="sheetClose"]', 500);
  await clic(f, p, `.md1a1 [data-act="mdK"][data-k="power"]`, 900);
  await clic(f, p, '[data-act="mdCnEd"]', 900);
  await clic(f, p, '[data-act="mdCnLeggi"]', 1200);
  const sh = await testo(f, "#sheet");
  ok(/Tutti · 12/.test(sh) && /Satellite · 6/.test(sh) && /Digitale terrestre · 5/.test(sh) && /Cavo · 1/.test(sh), `${nome}: lista letta dalla TV, tuner separati (il nascosto no)`);
  await clic(f, p, '[data-act="mdCnF"][data-v="sat"]', 600);
  ok(!/Canale Uno/.test(await testo(f, ".md1cnl2")) && /Prima Sat HD/.test(await testo(f, ".md1cnl2")), `${nome}: filtro 🛰️ Satellite`);
  const tocca = async n => { const id = await f.evaluate(n => [...document.querySelectorAll('[data-act="mdCnT"]')].find(x => x.textContent.includes(n))?.dataset.v, n); await clic(f, p, `[data-act="mdCnT"][data-v="${id}"]`, 900); };
  await tocca("Prima Sat HD"); await tocca("Notizie dal Cielo");
  await clic(f, p, '[data-act="mdCnF"][data-v="ter"]', 600);
  await tocca("Canale Uno");
  await f.fill("#cn1q", "radio"); await p.waitForTimeout(500);
  await clic(f, p, '[data-act="mdCnF"][data-v=""]', 600);
  await tocca("Radio Lassù");
  let lay = await layout(p), C = lay.mdCanali?.[LG] || [];
  ok(C.length === 4 && C[0].n === "1" && C[0].tu === "sat" && C[2].n === "1" && C[2].tu === "ter" && C.every(x => x.id) && C[3].r === true, `${nome}: salvati 4 canali, il «1» satellite e il «1» terrestre distinti (${JSON.stringify(C.map(x => x.n + x.tu))})`);
  /* a mano: 20 terrestre (lo trova nella lista e prende l'id) */
  await f.fill("#cn1n", "20"); await f.selectOption("#cn1t", "ter"); await p.waitForTimeout(200);
  await clic(f, p, '[data-act="mdCnAgg"]', 900);
  lay = await layout(p); C = lay.mdCanali?.[LG] || [];
  ok(C.length === 5 && C[4].n === "20" && C[4].nome === "Venti Film" && !!C[4].id, `${nome}: a mano «20 · terrestre» con nome e id dalla lista`);
  await clic(f, p, '[data-act="mdCnSp"][data-i="4"][data-v="-1"]', 900);
  lay = await layout(p); C = lay.mdCanali?.[LG] || [];
  ok(C[3].n === "20", `${nome}: ↑ sposta il canale`);
  await clic(f, p, '[data-act="mdCnVia"][data-i="4"]', 900);
  lay = await layout(p); C = lay.mdCanali?.[LG] || [];
  ok(C.length === 4 && !C.some(x => x.r), `${nome}: ✕ toglie il canale`);
  if (DIR) await p.screenshot({ path: `${DIR}/${nome}-foglio${L}.png` });
  await clic(f, p, '#sheet [data-act="sheetClose"]', 600);
  await clic(f, p, '[data-act="edToggle"]', 900);
  ok((await f.$$('.md1cns [data-act="mdCn"]')).length === 4, `${nome}: fuori da ✏️ la sezione «📡 Canali» con 4 pulsanti`);
  await p.evaluate(() => window.mockSvc.length = 0);
  await clic(f, p, '.md1cns [data-act="mdCn"][data-i="1"]', 1200);
  const S1 = await svc(p);
  ok(S1.some(x => /webostv\.command .*tv\/openChannel.*S_9_501/.test(x)), `${nome}: tocco «501» → tv/openChannel con l'id del satellite`);
  ok(await f.$('.md1cns [data-i="1"].ora'), `${nome}: il canale in onda è segnato`);
  /* un id cambiato (risintonizzazione): lo ritrova per numero e tuner */
  await p.evaluate(id => { const l = JSON.parse(localStorage.getItem("mockLayout")); l.mdCanali[id][0].id = "vecchio"; localStorage.setItem("mockLayout", JSON.stringify(l)); }, LG);
  if (DIR) { await f.evaluate(() => document.querySelector(".md1cns")?.scrollIntoView({ block: "center" })); await p.waitForTimeout(300); await p.screenshot({ path: `${DIR}/${nome}${L}.png` }); }
  ok(!errori(log).length, `${nome}: nessun errore`);
  await p.close();
}

/* 3) id vecchio → ritrovato per numero e tuner; TV spenta → si accende prima */
{ const lay = { mdCanali: { [LG]: [{ n: "1", nome: "Prima Sat HD", tu: "sat", id: "vecchio" }, { n: "5", nome: "", tu: "" }] } };
  const { p, f, log } = await apri();
  await p.evaluate(l => { const x = JSON.parse(localStorage.getItem("mockLayout") || "{}"); Object.assign(x, l); localStorage.setItem("mockLayout", JSON.stringify(x)); }, lay);
  await p.reload(); await p.waitForTimeout(2800);
  const f2 = p.frames()[1]; await f2.evaluate(() => location.hash = "media"); await p.waitForTimeout(1500);
  await clic(f2, p, `[data-act="mdSel"][data-id="${LG}"]`, 900);
  await p.evaluate(() => window.mockSvc.length = 0);
  await clic(f2, p, '.md1cns [data-act="mdCn"][data-i="0"]', 4200);
  const S2 = await svc(p);
  ok(S2[0]?.startsWith("media_player.turn_on") && S2.some(x => /tv\/getChannelList/.test(x)) && S2.some(x => /openChannel.*S_5_1_/.test(x)), `TV spenta: si accende, l'id vecchio non va, lo ritrova per numero (${S2.length} comandi)`);
  await p.evaluate(() => window.mockSvc.length = 0);
  await clic(f2, p, '.md1cns [data-act="mdCn"][data-i="1"]', 1500);
  const S3 = await svc(p);
  ok(S3.some(x => /webostv\.button \{"button":"5"\}/.test(x)), `«5 · qualsiasi tuner» senza id: preme il 5 come il telecomando`);
  ok(!errori(log).length, "nessun errore");
  await p.close(); }

/* 4) Samsung: le cifre col telecomando */
{ const lay = { mdCanali: { [SAM]: [{ n: "105", nome: "Prova", tu: "" }] } };
  const { p, f, log } = await apri();
  await p.evaluate(l => { const x = JSON.parse(localStorage.getItem("mockLayout") || "{}"); Object.assign(x, l); localStorage.setItem("mockLayout", JSON.stringify(x)); }, lay);
  await p.reload(); await p.waitForTimeout(2800);
  const f2 = p.frames()[1]; await f2.evaluate(() => location.hash = "media"); await p.waitForTimeout(1500);
  await clic(f2, p, `[data-act="mdSel"][data-id="${SAM}"]`, 900);
  await p.evaluate(() => window.mockSvc.length = 0);
  await clic(f2, p, '.md1cns [data-act="mdCn"][data-i="0"]', 2000);
  const S4 = (await svc(p)).filter(x => /remote\.send_command/.test(x)).map(x => /"command":"(\w+)"/.exec(x)?.[1]);
  ok(S4.join(",") === "KEY_1,KEY_0,KEY_5", `Samsung: «105» → ${S4.join(",")}`);
  ok(!errori(log).length, "nessun errore");
  await p.close(); }

/* 5) le altre pagine non si rompono */
for (const pg of ["home", "impostazioni", "musica", "auto"]) { const { p, log } = await apri({ pagina: pg }); ok(!errori(log).length, `${pg}: nessun errore`); await p.close(); }

await b.close();
console.log(fallite ? `\n✗ ${fallite} prove fallite` : "\n✓ tutte le prove passate");
process.exit(fallite ? 1 : 0);
