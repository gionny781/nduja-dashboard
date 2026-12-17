// Prova della 0.8.37 sul finto Home Assistant: ♻️ pagina Caldaia con la sola pompa di calore (#37) e 📊 accensioni del riscaldamento nel Clima (#33).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/pompa.mjs [cartella per gli screenshot]
// Controlla: pompa di calore idronica (Daikin finta: in funzione, raffresca, sbrina, acqua calda, ferma), pompa di calore di una marca «da caldaia»
// (Nimbus finta), split aria-aria da solo (niente pagina), caldaia e ibrido come prima, «dal termostato» con la scelta «Pompa di calore»,
// scelta a mano e ritorno ad automatico; striscia delle accensioni, unione delle pause brevi, stima, raffrescamento, nessuna cronologia,
// scheda della pagina e stessi conti delle ore della Caldaia.
import { chromium } from "playwright-core";
const dir = process.argv[2] || "";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
await p.clock.setFixedTime(new Date(process.env.ORA || "2026-12-17T18:30"));
const errori = [];
p.on("pageerror", e => { errori.push(e.message); console.log("PAGEERR", e.message); });
const ko = [], okk = [];
const prova = (nome, v) => (v ? okk : ko).push(nome);
const CORE = "/custom_components/nduja_dashboard/frontend/js/core.js";
async function apri(ls, layout) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, lay]) => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); if (lay) localStorage.setItem("mockLayout", JSON.stringify(lay)); }, [ls, layout]);
  await p.reload(); await p.waitForTimeout(2500);
  return p.frames()[1];
}
const vai = async (f, h) => { await f.evaluate(h => location.hash = h, h); await p.waitForTimeout(1500); };
const testo = f => f.evaluate(() => document.querySelector("#main").innerText);
const titolo = f => f.evaluate(() => document.querySelector("#pageTitle").textContent);
const layout = f => f.evaluate(async C => (await import(C)).LAYOUT.caldaia || {}, CORE);
const modifica = (f, on) => f.evaluate(async ([C, on]) => { const c = await import(C); c.UI.edit = on; c.render(true); }, [CORE, on]).then(() => p.waitForTimeout(600));
const homeCaldaia = f => f.evaluate(() => [...document.querySelectorAll("#main section")].find(s => s.querySelector(".cd1hb"))?.innerText || "");
/** cambia una scelta come farebbe l'amministratore (edit.js, cambia) */
const scelta = (f, js) => f.evaluate(async js => { const e = await import("/custom_components/nduja_dashboard/frontend/js/edit.js"); await e.cambia(new Function("l", js)); }, js).then(() => p.waitForTimeout(800));
const shot = async n => { if (dir) await p.screenshot({ path: `${dir}/${n}.png`, fullPage: true }); };

/* 1. pompa di calore idronica da sola */
const DK = { mockNoCaldaia: "1", mockPdc: "daikin" };
let f = await apri(DK);
await vai(f, "caldaia");
let T = await testo(f);
prova("pdc: titolo «Pompa di calore»", /Pompa di calore/.test(await titolo(f)));
prova("pdc: menu con ♻️", await f.evaluate(() => [...document.querySelectorAll(".nav")].some(x => /♻️/.test(x.textContent) && /Pompa di calore/.test(x.textContent))));
prova("pdc: disegno della pompa di calore", !!(await f.$(".cd1s.pd.hp.ch")));
prova("pdc: niente fiamma né gas nel disegno", !(await f.$(".cd1s .fia, .cd1s .bag, .cd1s .tu.g")) && !(await f.evaluate(() => [...document.querySelectorAll(".cd1s text")].some(x => x.textContent === "gas"))));
prova("pdc: niente «quale conviene» né consumi del gas", !(await f.$(".cd1ibc")) && !/Consumi del gas|conviene/.test(T));
prova("pdc: frase e tag", /Sta scaldando i termosifoni/.test(T) && /in funzione/.test(T));
prova("pdc: acqua calda", /Acqua calda sanitaria/.test(T) && !!(await f.$(".cd1s .rub")));
prova("pdc: elettricità con costo e COP del giorno", /Elettricità della pompa di calore/.test(T) && /11,6 kWh/.test(T) && /COP OGGI|COP oggi/i.test(T) && /3,2/.test(T));
prova("pdc: COP di adesso", /3,4/.test(T));
await shot("pdc-scalda");
await vai(f, "home");
let H = await homeCaldaia(f);
prova("pdc: scheda della Home", /Pompa di calore/.test(H) && /In funzione · 1,2 kW · COP 3,4/.test(H) && !!(await f.$(".cd1hs .cd1s.pd.xs")));
await vai(f, "clima");
prova("pdc: il circuito della pompa esce dal Clima, lo split resta", !/Altherma mandata/.test(await testo(f)) && /Split studio/.test(await testo(f)));
/* ✏️ sensori: niente fiamma e gas, sì sbrinamento e calore prodotto */
await vai(f, "caldaia"); await modifica(f, true);
prova("pdc ✏️: «Cosa scalda la casa» con automatico", !!(await f.$("[data-act='cdTipo'][data-v=''].act")) && /Adesso, da solo: ♻️ Pompa di calore/.test(await testo(f)));
await f.click("[data-act='cdSens']"); await p.waitForTimeout(600);
let sh = await f.evaluate(() => document.querySelector(".sheet, #sheet")?.innerText || document.body.innerText);
prova("pdc ✏️ sensori: ruoli giusti", /Sbrinamento/.test(sh) && /Calore prodotto/.test(sh) && !/Fiamma \(accesa/.test(sh) && !/Contatore del gas/.test(sh) && !/collegata alla caldaia/.test(sh));
await f.evaluate(() => document.querySelector("[data-act='sheetClose']")?.click()); await p.waitForTimeout(300);
/* scelta a mano «Caldaia» e ritorno ad automatico */
await f.click("[data-act='cdTipo'][data-v='caldaia']"); await p.waitForTimeout(800);
prova("scelta a mano «Caldaia»: pdcNo e pagina da caldaia", (await layout(f)).pdcNo === true && /Caldaia/.test(await titolo(f)) && !!(await f.$(".cd1s:not(.pd)")));
await f.click("[data-act='cdTipo'][data-v='']"); await p.waitForTimeout(800);
let L = await layout(f);
prova("ritorno ad automatico", !L.pdcNo && !L.tipo && !L.pdcSi && /Pompa di calore/.test(await titolo(f)));
await modifica(f, false);

/* stati della pompa di calore */
for (const [z, cls, re] of [["cool", ".cd1s.pd.cool", /Sta raffrescando/], ["sbrina", ".cd1s.pd.sb", /Sbrina l'unità esterna/], ["acs", ".cd1s.pd.acs", /Sta scaldando l'acqua calda/], ["off", ".cd1s.pd:not(.hp)", /A riposo/]]) {
  f = await apri({ ...DK, mockPdcStato: z }); await vai(f, "caldaia");
  prova(`pdc ${z}: disegno e frase`, !!(await f.$(cls)) && re.test(await testo(f)));
  if (z === "cool" || z === "sbrina") await shot("pdc-" + z);
  if (z === "off") { await vai(f, "home"); prova("pdc ferma: Home «Ferma»", /Ferma/.test(await homeCaldaia(f))); }
}

/* 2. pompa di calore di una marca «da caldaia», senza fiamma e senza gas */
f = await apri({ mockNoCaldaia: "1", mockPdc: "ariston" }); await vai(f, "caldaia");
prova("Nimbus finta: pompa di calore, non ibrido", /Pompa di calore/.test(await titolo(f)) && !!(await f.$(".cd1s.pd")) && !(await f.$(".cd1ibc")));

/* 3. solo uno split aria-aria (e niente termostati che scaldano soltanto): niente pagina */
f = await apri({ mockNoCaldaia: "1", mockPdc: "split", mockEnt: JSON.stringify({ "climate.termostato_corridoio": null, "climate.radiatore_lavanderia": null, "climate.smarther_cucina": null }) });
prova("solo split: niente pagina Caldaia", !(await f.evaluate(async C => (await import(C)).PAGES.caldaia.show(), CORE)));

/* 4. caldaia e ibrido come prima */
f = await apri({}); await vai(f, "caldaia"); T = await testo(f);
prova("caldaia: come prima", /Caldaia/.test(await titolo(f)) && !!(await f.$(".cd1s .fia")) && !(await f.$(".cd1s.pd")) && /Consumi del gas/.test(T) && !/Elettricità della pompa/.test(T));
f = await apri({ mockIbrida: "hp" }); await vai(f, "caldaia");
prova("ibrido: come prima", /Caldaia/.test(await titolo(f)) && !!(await f.$(".cd1ibc")) && !!(await f.$(".cd1s.ib")));
f = await apri({ mockPdc: "daikin" }); await vai(f, "caldaia");
prova("caldaia + pompa a parte trovata: resta la caldaia di prima", /Caldaia/.test(await titolo(f)) && !(await f.$(".cd1s.pd")) && !(await f.$(".cd1ibc")));

/* 5. «dal termostato» con la scelta «Pompa di calore» */
f = await apri({ mockNoCaldaia: "1" }); await scelta(f, "l.caldaia = { tipo: 'pdc' }"); await vai(f, "caldaia"); T = await testo(f);
prova("dal termostato + pompa di calore", /Pompa di calore/.test(await titolo(f)) && /dal termostato/.test(T) && !!(await f.$(".cd1s.pd")) && /la pompa di calore scalda/.test(T));
await modifica(f, true);
prova("dal termostato ✏️: scelta senza ibrido", !!(await f.$("[data-act='cdTipo'][data-v='pdc'].act")) && !(await f.$("[data-act='cdTipo'][data-v='ibrido']")));
await modifica(f, false);

/* 6. 📊 accensioni nel Clima */
f = await apri({ mockNoCaldaia: "1" }); await vai(f, "caldaia");
const oreCaldaia = await f.evaluate(() => [...document.querySelectorAll(".cd1k")].find(x => /Accesa oggi/.test(x.textContent))?.querySelector("b")?.textContent || "");
await vai(f, "clima"); await p.waitForTimeout(800); T = await testo(f);
const sotto = id => f.evaluate(id => { const c = [...document.querySelectorAll(".clim")].find(x => x.querySelector(`[data-id="${id}"]`)); return c?.querySelector(".ak1")?.innerText ?? null; }, id);
let cor = await sotto("climate.termostato_corridoio");
prova("striscia sotto il termostato", !!(await f.$(".clim .ak1g")) && /Oggi acceso \d+ volt/.test(cor || "") && /ultimi 7 giorni/.test(cor || ""));
prova("24 ore per striscia", await f.evaluate(() => document.querySelector(".clim .ak1g").children.length === 24));
prova("stima senza hvac_action", /stimato/.test(await sotto("climate.cucina") || ""));
prova("raffrescamento in azzurro", /raffrescato/.test(await sotto("climate.soggiorno") || "") && !!(await f.$(".clim .ak1h s")));
prova("nessuna cronologia: messaggio", /non ha la cronologia/.test(await sotto("climate.camera_ospiti") || ""));
prova("niente striscia sul deumidificatore", (await sotto("climate.deumidificatore_lavanderia")) === null);
prova("scheda «Accensioni del riscaldamento»", /Accensioni del riscaldamento/.test(T) && !!(await f.$(".ak1card .ak1u")));
const unione = await f.evaluate(() => document.querySelector(".ak1u .ak1c")?.textContent || "");
prova(`stesse ore della Caldaia (${oreCaldaia} / ${unione})`, !!oreCaldaia && unione.endsWith(oreCaldaia));
/* tocco su un'ora */
await f.click(".clim .ak1h:not(.fut) >> nth=7"); await p.waitForTimeout(500);
prova("tocco su un'ora: dettaglio", /7–8: /.test(await sotto("climate.termostato_corridoio") || ""));
await shot("clima-accensioni");
/* pause brevi: unite sotto i 3 minuti, contate con 0 */
const volteLav = async () => +(/Oggi acceso (\d+) volt/.exec(await sotto("climate.radiatore_lavanderia") || "")?.[1] || 0);
const v3 = await volteLav();
await scelta(f, "l.climaAccUnisci = 0"); await p.waitForTimeout(400);
const v0 = await volteLav();
prova(`pause brevi unite (3 min: ${v3}, 0 min: ${v0})`, v3 > 0 && v0 > v3);
/* ✏️: scelte della pagina e del termostato */
f = await apri({ mockNoCaldaia: "1" }); await vai(f, "clima"); await modifica(f, true);
await f.click("[data-act='akModo'][data-v='24h']"); await p.waitForTimeout(700);
prova("✏️ striscia delle ultime 24 ore", await f.evaluate(async C => (await import(C)).LAYOUT.climaAccModo === "24h", CORE));
await f.evaluate(async C => { const c = await import(C); c.ACT.edItem({ dataset: { id: "climate.termostato_corridoio" } }); }, CORE); await p.waitForTimeout(700);
const cb = await f.$("[data-chg='akOn'][data-id='climate.termostato_corridoio']");
prova("✏️ del termostato: «Accensioni sotto il termostato»", !!cb);
if (cb) { await f.evaluate(() => { const el = document.querySelector("[data-chg='akOn']"); el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(700); }
prova("tolta sotto il termostato", await f.evaluate(async C => (await import(C)).LAYOUT.climaAcc?.["climate.termostato_corridoio"] === false, CORE));
/* scheda grande del termostato */
f = await apri({ mockNoCaldaia: "1" }); await vai(f, "clima");
await f.evaluate(async () => { const o = await import("/custom_components/nduja_dashboard/frontend/js/core.js"); o.ACT.ogApri({ dataset: { k: "clima:climate.radiatore_lavanderia" } }); }); await p.waitForTimeout(1200);
sh = await f.evaluate(() => document.body.innerText);
prova("scheda grande: barre, la più lunga, la media", /La più lunga di oggi/.test(sh) && /per accensione/.test(sh) && !!(await f.$(".ak1big .gr1")));
await shot("clima-scheda-grande");

console.log(`✅ ${okk.length} prove giuste · ❌ ${ko.length} sbagliate`); ko.forEach(x => console.log("❌", x));
await b.close();
process.exit(ko.length || errori.length ? 1 : 0);
