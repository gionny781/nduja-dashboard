// Prova di «🧺 elettrodomestico finito» dopo un riavvio (0.8.31.3, #42): scrive in /tmp/nduja-lavatrice-aut.json l'automazione che la plancia
// crea per «Quando un elettrodomestico finisce» (con una notifica), com'è oggi e com'era prima, per tools/mock/lavatrice_ha.py.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/lavatrice.mjs && /tmp/hav/bin/python tools/mock/lavatrice_ha.py
import { chromium } from "playwright-core";
import { writeFileSync } from "fs";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage();
p.on("pageerror", e => console.log("PAGEERR", e.message));
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
const f = p.frames()[1];
const cfg = await f.evaluate(async () => {
  const M = await import("/custom_components/nduja_dashboard/frontend/js/automazioni-modello.js");
  const el = M.elettrodomestici()[0];
  const m = { v: 2, nome: "Lavatrice finita", quando: [{ tipo: "elettro", entita: el }], soloSe: { modo: "e", cond: [] }, azioni: [{ tipo: "notifica", servizio: "mobile_app_telefono_demo", messaggio: "La lavatrice ha finito" }] };
  const nuova = M.inHA(m, "nduja_lavatrice"), vecchia = JSON.parse(JSON.stringify(nuova));
  delete vecchia.triggers[0].id; vecchia.conditions = []; vecchia.id = "nduja_lavatrice_vecchia"; vecchia.alias += " (com'era prima)";
  return { el, nuova, vecchia };
});
writeFileSync("/tmp/nduja-lavatrice-aut.json", JSON.stringify(cfg, null, 1));
console.log("sensore:", cfg.el, "\ntrigger:", JSON.stringify(cfg.nuova.triggers), "\ncondizioni:", JSON.stringify(cfg.nuova.conditions));
await p.close();
/* chi l'aveva già creata non la rifà: all'apertura della plancia (amministratore) l'automazione di prima si riscrive da sola */
{
  const p = await b.newPage(), log = [];
  p.on("pageerror", e => console.log("PAGEERR", e.message));
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  const { vecchia } = cfg, mod = { v: 2, nome: vecchia.alias, descrizione: "", modo: "single", quando: [{ tipo: "elettro", entita: cfg.el }], soloSe: { modo: "e", cond: [] },
    azioni: [{ tipo: "notifica", servizio: "mobile_app_telefono_demo", messaggio: "La lavatrice ha finito" }], firma: JSON.stringify(vecchia.triggers) };
  await p.evaluate(([lay, me]) => { localStorage.clear(); localStorage.setItem("mockLayout", lay); localStorage.setItem("mockEnt", me); },
    [JSON.stringify({ configured: true, autoModels: { nduja_lavatrice_vecchia: mod } }), JSON.stringify({ "automation.lavatrice_finita": ["on", { id: "nduja_lavatrice_vecchia", friendly_name: vecchia.alias }] })]);
  await p.reload(); await p.waitForTimeout(6000);
  const post = log.find(x => /^API POST .*nduja_lavatrice_vecchia/.test(x)) || "";
  const ok = /"id":"nduja_elettro"/.test(post) && /trigger\.from_state is not none/.test(post);
  console.log((ok ? "✓ " : "✗ ") + "l'automazione di prima si è riscritta da sola con la condizione del riavvio");
  if (!ok) process.exitCode = 1;
  await p.close();
}
await b.close();
