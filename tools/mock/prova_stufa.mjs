// Prove della stufa a pellet e della sanificazione (0.8.2, #6) sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/prova_stufa.mjs   (esce con 1 se qualcosa non torna)
import { chromium } from "playwright-core";
const PORT = process.env.PORT || 8765;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "NO  ") + m); if (!c) errori++; };
async function apri(ls, pagina) {
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  p.on("pageerror", e => { console.log("PAGEERR", e.message); errori++; });
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(ls => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, ls);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1]; await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(2500);
  return { p, f };
}
const n = Date.now();
/* 1. fasi della stufa su presa */
for (const k of ["spenta", "accensione", "funzione", "spegnimento"]) {
  const { p, f } = await apri({ mockStufa: k }, "clima");
  const tx = await f.evaluate(() => document.querySelector('[data-k="stufa:s:switch.stufa_pellet"] .st1f')?.textContent || "");
  ok(tx.includes({ spenta: "Spenta", accensione: "Accensione", funzione: "In funzione", spegnimento: "Spegnimento" }[k]), `fase ${k}: «${tx.trim()}»`);
  await p.close();
}
/* 2. fasePresa con una cronologia inventata: modulazione (90 → 70 W) resta «in funzione», un calo vero diventa «spegnimento» */
{ const { p, f } = await apri({}, "clima");
  const r = await f.evaluate(async () => { const { fasePresa } = await import("./js/stufa.js"), M = 6e4, o = Date.now(), g = { off: 15, acc: 250, spePct: 60, speMin: 3 };
    const C = a => a.map(([m, w]) => ({ t: o - m * M, w }));
    return [fasePresa(C([[120, 2], [100, 320], [85, 100], [40, 70]]), g, o).k, fasePresa(C([[120, 2], [100, 320], [85, 100], [10, 40]]), g, o).k,
      fasePresa(C([[120, 2], [100, 320], [85, 100], [2, 40]]), g, o).k, fasePresa(C([[120, 2], [100, 320], [85, 100], [30, 40], [20, 3]]), g, o).k,
      fasePresa(C([[120, 2], [100, 60]]), g, o).k]; });
  ok(r.join() === "funzione,spegnimento,funzione,spenta,accensione", "macchina a stati: " + r.join());
  await p.close(); }
/* 3. togliere corrente mentre brucia: niente comando, messaggio */
{ const { p, f } = await apri({ mockStufa: "funzione" }, "clima");
  await f.click('[data-act="stPresa"]'); await p.waitForTimeout(400); await f.click('[data-act="stPresa"]').catch(() => {}); await p.waitForTimeout(400);
  const svc = await p.evaluate(() => (window.mockSvc || []).filter(x => x.startsWith("switch.")));
  ok(!svc.length, "presa non spenta mentre brucia");
  await p.close(); }
{ const { p, f } = await apri({ mockStufa: "spenta" }, "clima");
  await f.click('[data-act="stPresa"]'); await p.waitForTimeout(300);
  let svc = await p.evaluate(() => (window.mockSvc || []).filter(x => x.startsWith("switch.")));
  ok(!svc.length, "primo tocco: solo conferma");
  await f.click('[data-act="stPresa"]'); await p.waitForTimeout(500);
  svc = await p.evaluate(() => (window.mockSvc || []).filter(x => x.startsWith("switch.")));
  ok(svc.length === 1 && svc[0].includes("turn_off"), "secondo tocco a stufa spenta: " + svc[0]);
  await p.close(); }
/* 4. pellet basso: avviso nella Home e scheda «Stufa» */
{ const { p, f } = await apri({ mockStufa: "funzione", mockEnt: JSON.stringify({ "sensor.livello_pellet": ["12", { unit_of_measurement: "%", friendly_name: "Livello pellet" }] }) }, "home");
  const r = await f.evaluate(async () => { const a = (await import("./js/avvisi.js")).avvisi(); return { av: a.map(x => x.b).join(" | "), card: !!document.querySelector(".st1h") }; });
  ok(/pellet quasi finito/.test(r.av), "avviso pellet: " + r.av.match(/[^|]*pellet[^|]*/)?.[0]);
  ok(r.card, "scheda Stufa nella Home");
  await p.close(); }
/* 5. sensore in cm con pieno e vuoto (distanza dall'alto) */
{ const { p, f } = await apri({ mockEnt: JSON.stringify({ "sensor.livello_pellet": ["38", { unit_of_measurement: "cm", friendly_name: "Livello pellet" }] }),
    mockLayout: JSON.stringify({ configured: true, stufe: [{ id: "x", nome: "Stufa", switch: "switch.stufa_pellet", power: "sensor.stufa_pellet_potenza", pellet: "sensor.livello_pellet", pieno: 10, vuoto: 50 }] }) }, "clima");
  const tx = await f.evaluate(() => document.querySelector(".st1p em")?.textContent);
  ok(tx === "30%", "cm con pieno 10 e vuoto 50, 38 cm → " + tx);
  await p.close(); }
/* 6. sanificazione: conteggio dalla potenza, avviso, Fatto */
{ const casa = { elettro: { rev: 1, dati: { sanif: { lavatrice: { da: n - 33 * 864e5, cicli: 27, fino: n - 9 * 864e5 } } } } };
  const { p, f } = await apri({ mockCasa: JSON.stringify(casa) }, "elettrodomestici");
  let c = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).elettro.dati.sanif);
  ok(c.lavatrice.cicli === 33 && c.lavastoviglie?.cicli === 0, `cicli contati: lavatrice ${c.lavatrice.cicli} (27 + 6 in 9 giorni), lavastoviglie nuova ${c.lavastoviglie?.cicli}`);
  const av = await f.evaluate(async () => (await import("./js/avvisi.js")).avvisi().filter(x => x.k.startsWith("san:")).map(x => x.b + " / " + x.s));
  ok(av.length === 1, "avviso: " + av[0]);
  await f.click('[data-act="apSanOk"][data-id="lavatrice"]'); await p.waitForTimeout(800);
  c = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).elettro.dati.sanif);
  ok(c.lavatrice.cicli === 0 && c.lavatrice.prima?.cicli === 33, "Fatto azzera (e ricorda il prima per Annulla)");
  await f.click('[data-act="toastAz"]'); await p.waitForTimeout(800);
  c = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).elettro.dati.sanif);
  ok(c.lavatrice.cicli === 33, "Annulla rimette 33");
  /* ricarico: non deve ricontare gli stessi cicli */
  await p.reload(); await p.waitForTimeout(2500); const f2 = p.frames()[1]; await f2.evaluate(() => location.hash = "elettrodomestici"); await p.waitForTimeout(2500);
  c = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).elettro.dati.sanif);
  ok(c.lavatrice.cicli === 33, "nessun doppio conteggio dopo il ricaricamento: " + c.lavatrice.cicli);
  await p.close(); }
/* 7. cicliFiniti con le statistiche ogni 5 minuti */
{ const { p, f } = await apri({}, "elettrodomestici");
  const r = await f.evaluate(async () => { const { cicliFiniti } = await import("./js/pages/elettrodomestici.js"), M = 6e4, o = Date.now(), g = { on: 10, off: 5, min: 3, ciclo: 10 };
    const B = a => a.map(([m, hi, lo]) => ({ t: o - m * M, hi, lo }));
    return [cicliFiniti(B([[120, 2, 1], [115, 500, 2], [110, 500, 400], [60, 300, 2], [55, 2, 1], [50, 2, 1]]), g, o).fini.length,   // un ciclo
      cicliFiniti(B([[30, 2, 1], [25, 500, 2], [20, 3, 1], [15, 2, 1]]), g, o).fini.length,   // troppo corto (5 min): non conta
      cicliFiniti(B([[30, 2, 1], [25, 500, 2], [20, 500, 300]]), g, o).inCorso > 0]; });
  ok(r.join() === "1,0,true", "cicliFiniti: " + r.join());
  await p.close(); }
await b.close();
console.log(errori ? errori + " problemi" : "tutto ok"); process.exit(errori ? 1 : 0);
