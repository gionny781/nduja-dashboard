// Prova della caldaia «dal termostato» (0.8.30, #25 #24) sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/caldaia_termo.mjs [cartella per gli screenshot]
// Controlla: pagina con un termostato e senza caldaia (scalda / a riposo), impianto a pavimento, ore di accensione, cronotermostato
// nella Caldaia e non nel Clima (e le altre due scelte), termostati scelti, pagina spenta e rimessa dal Clima, caldaia collegata come prima.
import { chromium } from "playwright-core";
const dir = process.argv[2] || "";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
const errori = [];
p.on("pageerror", e => { errori.push(e.message); console.log("PAGEERR", e.message); });
const ko = [], okk = [];
const prova = (nome, v) => (v ? okk : ko).push(nome);
async function apri(ls, layout) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, lay]) => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); if (lay) localStorage.setItem("mockLayout", JSON.stringify(lay)); }, [ls, layout]);
  await p.reload(); await p.waitForTimeout(2500);
  return p.frames()[1];
}
const vai = async (f, h) => { await f.evaluate(h => location.hash = h, h); await p.waitForTimeout(1200); };
const testo = f => f.evaluate(() => document.querySelector("main, #main, body").innerText);
const layout = f => f.evaluate(async () => (await import("/custom_components/nduja_dashboard/frontend/js/core.js")).LAYOUT.caldaia || {});

/* 1. senza caldaia, con i termostati */
let f = await apri({ mockNoCaldaia: "1" });
let menu = await f.evaluate(() => [...document.querySelectorAll("[data-act='go'], a, button")].some(x => /Caldaia/.test(x.textContent || "")));
prova("pagina Caldaia nel menu senza caldaia", menu);
await vai(f, "caldaia"); await p.waitForTimeout(1500);
let T = await testo(f);
prova("dal termostato", /dal termostato/.test(T));
prova("fiamma accesa quando chiede calore", await f.evaluate(() => !!document.querySelector(".cd1s.on.ch.fl")));
prova("ore di accensione", /Ore di riscaldamento/.test(T) && /Ultimi 7 giorni/i.test(T));
prova("cronotermostato nella Caldaia", /Cronotermostato/.test(T) && !!(await f.$("[data-act='crApri']")));
prova("niente rubinetto", !(await f.$(".cd1s .rub")));
/* nel Clima la riga del programma non c'è (admin) per i termostati della caldaia, c'è per gli altri */
await vai(f, "clima");
let cl = await f.evaluate(() => [...document.querySelectorAll(".cr1b")].map(x => x.closest("[data-tri], .clim, .card")?.textContent || "").join("|"));
prova("nel Clima niente programma dei termostati della caldaia", !/Termostato corridoio/.test(cl));
/* foglio del programma dalla Caldaia */
await vai(f, "caldaia");
await f.click("[data-act='crApri'][data-id='climate.termostato_corridoio']"); await p.waitForTimeout(700);
prova("foglio del programma si apre dalla Caldaia", /Programma/.test(await f.evaluate(() => document.querySelector(".sheet, #sheet, .sh")?.innerText || document.body.innerText)));
await f.evaluate(() => document.querySelector("[data-act='sheetClose']")?.click()); await p.waitForTimeout(400);
/* ✏️: impianto a pavimento, cronotermostato in tutti e due, termostati */
await f.evaluate(async () => { const c = await import("/custom_components/nduja_dashboard/frontend/js/core.js"); c.UI.edit = true; c.render(true); }); await p.waitForTimeout(600);
await f.click("[data-act='cdImp'][data-v='pav']"); await p.waitForTimeout(700);
prova("impianto a pavimento salvato e disegnato", (await layout(f)).impianto === "pav" && !!(await f.$(".cd1s .pav .spx")));
await f.click("[data-act='cdCrDove'][data-v='tutti']"); await p.waitForTimeout(700);
prova("cronotermostato in tutti e due", (await layout(f)).cronoDove === "tutti");
await f.evaluate(() => { const el = document.querySelector("[data-chg='cdTermo'][data-id='climate.radiatore_lavanderia']"); el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(700);
let L = await layout(f);
prova("termostato tolto", Array.isArray(L.termo) && !L.termo.includes("climate.radiatore_lavanderia") && L.termo.includes("climate.termostato_corridoio"));
if (dir) await p.screenshot({ path: dir + "/termo-modifica.png", fullPage: true });
await f.evaluate(async () => { const c = await import("/custom_components/nduja_dashboard/frontend/js/core.js"); c.UI.edit = false; c.render(true); }); await p.waitForTimeout(400);
await vai(f, "clima");
cl = await f.evaluate(() => [...document.querySelectorAll(".cr1b")].length);
prova("con «tutti e due» il programma torna anche nel Clima", cl > 0);
/* spegnere la pagina e rimetterla dal Clima */
await vai(f, "caldaia");
await f.evaluate(async () => { const c = await import("/custom_components/nduja_dashboard/frontend/js/core.js"); c.UI.edit = true; c.render(true); }); await p.waitForTimeout(500);
await f.evaluate(() => { const el = document.querySelector("[data-chg='cdTermoOn']"); el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(800);
prova("pagina spenta", (await layout(f)).daTermo === false && !(await f.evaluate(async () => (await import("/custom_components/nduja_dashboard/frontend/js/core.js")).PAGES.caldaia.show())));
await vai(f, "clima"); await f.evaluate(async () => { const c = await import("/custom_components/nduja_dashboard/frontend/js/core.js"); c.UI.edit = true; c.render(true); }); await p.waitForTimeout(600);
prova("nel Clima ✏️ «Rimetti la pagina Caldaia»", !!(await f.$("[data-act='cdTermoRimetti']")));
await f.click("[data-act='cdTermoRimetti']", { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(700);
prova("pagina rimessa", (await layout(f)).daTermo === undefined);

/* 2. a riposo (hvac_action idle) e senza hvac_action (temperatura sotto la voluta) */
f = await apri({ mockNoCaldaia: "1", mockEnt: JSON.stringify({ "climate.termostato_corridoio": ["heat", { friendly_name: "Termostato corridoio", current_temperature: 20.6, temperature: 20.5, hvac_modes: ["off", "heat"], hvac_action: "idle" }],
  "climate.smarther_cucina": null, "climate.radiatore_lavanderia": null }) });
await vai(f, "caldaia");
prova("a riposo: fiamma spenta", await f.evaluate(() => !!document.querySelector(".cd1s") && !document.querySelector(".cd1s.on")));
f = await apri({ mockNoCaldaia: "1", mockEnt: JSON.stringify({ "climate.termostato_corridoio": ["heat", { friendly_name: "Termostato corridoio", current_temperature: 19, temperature: 20.5, hvac_modes: ["off", "heat"], hvac_action: null }],
  "climate.smarther_cucina": null, "climate.radiatore_lavanderia": null }) });
await vai(f, "caldaia");
T = await testo(f);
prova("senza hvac_action: accesa se sotto la voluta", await f.evaluate(() => !!document.querySelector(".cd1s.on")));
prova("senza hvac_action: niente ore di accensione", !/Ore di riscaldamento/.test(T));

/* 3. caldaia collegata: come prima */
f = await apri({});
await vai(f, "caldaia");
T = await testo(f);
prova("caldaia collegata: niente «dal termostato»", !/dal termostato/.test(T) && /Riscaldamento/.test(T) && /Acqua calda/.test(T));
prova("caldaia collegata: cronotermostato nel Clima come prima", !/Cronotermostato/.test(T));
await vai(f, "clima");
prova("caldaia collegata: programma nel Clima", (await f.evaluate(() => document.querySelectorAll(".cr1b").length)) > 0);

console.log(`✅ ${okk.length} prove giuste · ❌ ${ko.length} sbagliate`); ko.forEach(x => console.log("❌", x));
await b.close();
process.exit(ko.length || errori.length ? 1 : 0);
