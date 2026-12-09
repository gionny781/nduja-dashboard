// Prova della pagina 🍳 Cucina (0.8.21) sul finto Home Assistant (Mealie finto: custom_components/nduja_dashboard/frontend/esempio/mealie.js).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/cucina.mjs [cartella-per-le-schermate]
// Controlla: pagina e scheda della Home con Mealie, nessuna pagina e nessun errore senza Mealie, foto firmate e icona quando la foto
// non c'è o non si apre, scheda della ricetta (tempi, porzioni, valori, ingredienti con le cose sempre in casa senza spunta, passaggi),
// «🛒 Ingredienti nella spesa» (salta quelli già in lista), «Metti nel menu», «scegli per pranzo», «🎲 a caso», ✕ con il secondo tocco,
// Home Assistant non riavviato (niente foto, la pagina c'è lo stesso), Mealie spento (messaggio chiaro), riga del salvaschermo.
// Screenshot: telefono 390, tablet 820, desktop 1280, chiaro e scuro.
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0, prove = 0;
const ok = (c, msg) => { prove++; if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });

async function apri(ls = {}, pagina = "cucina", w = 1280, h = 1000, light = false) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => document.querySelector(s)?.innerText || "", sel);
const svcs = f => f.evaluate(() => window.parent.mockSvc || []);
const shot = async (p, nome, full = true) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: full }); };
const nessunErrore = log => !log.some(l => l.startsWith("PAGEERR"));

/* 1) la pagina con Mealie */
{
  const { p, f, log } = await apri();
  ok(await f.evaluate(() => location.hash === "#cucina"), "la pagina Cucina si apre (Mealie c'è)");
  ok(await f.evaluate(() => !!document.querySelector('#rail [data-id="cucina"]')), "Cucina è nel menu");
  const oggi = await testo(f, ".cu1g.hero");
  ok(/Oggi a tavola/i.test(oggi) && /Pasta con la 'nduja/.test(oggi) && /Minestra di fagioli/.test(oggi) && /Contorno/.test(oggi), "«Oggi a tavola» con colazione, pranzo, cena e contorno");
  const dom = await testo(f, ".cu1gg .cu1g:not(.hero)");
  ok(/Pizza da asporto/.test(dom) && /Colazione: scegli/.test(dom), "«Domani» con la nota e «Colazione: scegli» per il pasto che manca");
  ok(await f.evaluate(() => document.querySelectorAll(".cu1d").length === 7 && document.querySelectorAll(".cu1d .cu1s:not(.on)").length >= 5), "la settimana: 7 giorni con gli spazi vuoti da toccare");
  ok(await f.evaluate(() => document.querySelectorAll(".cu1rc").length === 15), "ricettario con le 15 ricette");
  await p.waitForTimeout(800);
  ok(await f.evaluate(() => [...document.querySelectorAll(".cu1rc .cu1f img.ok")].every(i => i.getAttribute("src").startsWith("data:")) && document.querySelectorAll(".cu1rc .cu1f img.ok").length >= 12), "foto delle ricette (indirizzi firmati dal comando mealie_foto)");
  ok(await f.evaluate(() => { const c = [...document.querySelectorAll(".cu1rc")].find(x => /Torta di mele/.test(x.innerText)); return c && !c.querySelector("img") && /🍰/.test(c.querySelector(".cu1f i").textContent); }), "foto che non si apre: resta l'icona del dolce, niente riquadro rotto");
  ok(await f.evaluate(() => { const c = [...document.querySelectorAll(".cu1rc")].find(x => /Frittata/.test(x.innerText)); return c && !c.querySelector("img") && /🍳/.test(c.innerText); }), "ricetta senza foto: icona dalle uova");
  await shot(p, "cucina-desktop-scuro");
  /* ricerca ed etichette */
  await f.fill("#cu1q", "zuppe"); await p.waitForTimeout(500);
  ok(await f.evaluate(() => document.querySelectorAll(".cu1rc").length === 3), "ricerca «zuppe»: 3 ricette");
  await f.click('[data-act="ckPulisci"]'); await p.waitForTimeout(300);
  await f.click('.cu1tg button:has-text("Dolci")'); await p.waitForTimeout(300);
  ok(await f.evaluate(() => [...document.querySelectorAll(".cu1rc b")].map(x => x.textContent).join("|") === "Torta di mele soffice|Biscotti all'olio"), "etichetta «Dolci» come filtro");
  await f.click('[data-act="ckPulisci"]'); await p.waitForTimeout(300);
  /* scheda della ricetta */
  await f.click('.cu1rc:has-text("Pasta con la")'); await p.waitForTimeout(900);
  const sch = await testo(f, "#sheet");
  ok(/Pasta con la 'nduja e pomodorini/.test(sch) && /10 min preparazione/.test(sch) && /15 min cottura/.test(sch) && /25 min in tutto/.test(sch) && /4 porzioni/.test(sch), "scheda: nome, tempi e porzioni");
  ok(/Valori nutrizionali per porzione/i.test(sch) && /520/.test(sch) && /proteine/.test(sch), "scheda: valori nutrizionali per porzione");
  ok(/Metti la 'nduja|sciogli la 'nduja/i.test(sch) && /Ricetta originale/.test(sch), "scheda: passaggi e link all'originale");
  const spunte = await f.evaluate(() => [...document.querySelectorAll(".cu1in button")].map(x => (x.classList.contains("on") ? "✓" : "·") + x.innerText.trim()));
  ok(spunte.includes("·olio extravergine q.b.") && spunte.includes("·sale q.b.") && spunte.includes("✓360 g di pasta corta") && spunte.includes("✓80 g di 'nduja"), "sale, olio e q.b. partono senza spunta, il resto spuntato");
  ok(await f.evaluate(() => getComputedStyle(document.querySelector("#sheet .cu1f.xl")).aspectRatio !== "auto"), "foto grande in cima alla scheda");
  await shot(p, "cucina-ricetta", false);
  /* 🛒 nella spesa: «Pomodorini» è già nella lista finta */
  const prima = await f.evaluate(() => (window.parent.mockSvc || []).length);
  await f.click('[data-act="ckSpesa"]'); await p.waitForTimeout(1500);
  const nuovi = (await svcs(f)).slice(prima).filter(s => s.startsWith("todo.add_item"));
  ok(nuovi.length === 4 && nuovi.every(s => /todo\.shopping_list/.test(s) && /per Pasta con la 'nduja/.test(s)), "4 ingredienti nella lista della spesa, con la nota «per …» (" + nuovi.length + ")");
  ok(!nuovi.some(s => /"item":"300 g di pomodorini/i.test(s)), "«300 g di pomodorini» saltato: «Pomodorini» è già in lista");
  ok(/4 ingredienti in «Lista della spesa» \(1 c'era già\)/.test(await testo(f, "#toast")), "messaggio: quanti aggiunti e quanti c'erano già");
  /* metti nel menu: sabato a pranzo */
  const sab = await f.evaluate(() => document.querySelector("#cu1md option:nth-child(4)").value);
  await f.selectOption("#cu1md", sab); await f.selectOption("#cu1mt", "lunch");
  await f.click('[data-act="ckMettiR"]'); await p.waitForTimeout(1200);
  ok((await svcs(f)).some(s => s.startsWith("mealie.set_mealplan") && s.includes(`"date":"${sab}"`) && s.includes('"entry_type":"lunch"') && s.includes('"recipe_id":"7e1c0a01')), "«Metti nel menu» → mealie.set_mealplan con giorno, pasto e ricetta");
  ok(await f.evaluate(() => !document.querySelector("#sheet.open")), "la scheda si chiude dopo «Aggiungi»");
  ok(await f.evaluate(d => [...document.querySelectorAll(".cu1d")][3].innerText.includes("Pasta con la"), sab), "la settimana si aggiorna da sola");
  /* scegli per la colazione di domani */
  await f.click('.cu1g:not(.hero) [data-act="ckScegli"][data-t="breakfast"]'); await p.waitForTimeout(700);
  ok(/Colazione · domani/.test(await testo(f, "#sheet .sh-head")), "«scegli»: colazione di domani");
  await f.fill("#cu1q2", "pancake"); await p.waitForTimeout(500);
  ok(await f.evaluate(() => document.querySelectorAll(".cu1pk button").length === 1), "«scegli»: ricerca");
  await shot(p, "cucina-scegli", false);
  await f.click(".cu1pk button"); await p.waitForTimeout(1200);
  ok(/Pancake allo yogurt/.test(await testo(f, ".cu1gg .cu1g:not(.hero)")), "la colazione di domani compare in «Domani»");
  /* 🎲 a caso per la colazione di sabato (spazio vuoto) */
  await f.click('.cu1d:nth-child(4) [data-t="breakfast"]'); await p.waitForTimeout(600);
  await f.click('#sheet [data-act="ckCaso"]'); await p.waitForTimeout(1200);
  ok((await svcs(f)).some(s => s.startsWith("mealie.set_random_mealplan") && s.includes('"entry_type":"breakfast"')), "🎲 a caso → mealie.set_random_mealplan");
  ok(/🎲 .+ → colazione di/.test(await testo(f, "#toast")), "messaggio con la ricetta scelta a caso");
  /* ✕ con il secondo tocco */
  const n0 = await f.evaluate(() => document.querySelectorAll(".cu1g.hero .cu1pi").length);
  await f.click('.cu1g.hero .cu1pi:nth-child(4) .cu1x'); await p.waitForTimeout(300);
  ok((await svcs(f)).every(s => !s.startsWith("mealie.delete_mealplan")) && /Togli\?/.test(await testo(f, ".cu1g.hero .cu1pi:nth-child(4) .cu1x")), "✕: il primo tocco chiede conferma");
  await f.click('.cu1g.hero .cu1pi:nth-child(4) .cu1x'); await p.waitForTimeout(1200);
  ok((await svcs(f)).some(s => s.startsWith("mealie.delete_mealplan")) && await f.evaluate(() => document.querySelectorAll(".cu1g.hero .cu1pi").length) === n0 - 1, "✕: il secondo tocco toglie il piatto");
  ok(nessunErrore(log), "nessun errore della pagina");
  await p.close();
}
/* 2) Home: scheda «Oggi a tavola» e riga del salvaschermo */
{
  const { p, f, log } = await apri({}, "home");
  const h = await testo(f, ".cu1h");
  ok(/Oggi a tavola/.test(h) && /Pranzo/.test(h) && /Pasta con la 'nduja/.test(h) && /Cena/.test(h) && /Minestra/.test(h), "Home: «🍽 Oggi a tavola» con pranzo e cena");
  await f.click(".cu1h .cu1hr"); await p.waitForTimeout(700);
  ok(await f.evaluate(() => location.hash === "#cucina"), "un tocco sulla scheda apre la Cucina");
  const ss = await f.evaluate(async () => { const { VISTE } = await import("./js/core.js"); return VISTE.cucinaSS(); });
  const ora = new Date().getHours();
  ok(ora < 10 || ora >= 21 ? ss === "" : /^🍽️ (Pranzo: Pasta con la 'nduja e pomodorini · )?Cena: Minestra di fagioli e cicoria$/.test(ss), "riga del salvaschermo: «" + ss + "» (alle " + ora + ")");
  await shot(p, "home-oggi-a-tavola");
  ok(nessunErrore(log), "Home senza errori");
  await p.close();
}
/* 3) senza Mealie: niente pagina, niente scheda, niente errori; Liste e Home funzionano */
{
  const { p, f, log } = await apri({ mockNoMealie: "1" });
  ok(await f.evaluate(() => location.hash !== "#cucina" && !document.querySelector('#rail [data-id="cucina"]') && !document.querySelector(".cu1h")), "senza Mealie: nessuna pagina Cucina e nessuna scheda in Home");
  await f.evaluate(() => location.hash = "liste"); await p.waitForTimeout(900);
  ok(/Latte/.test(await testo(f, "#main")), "Liste funziona ancora");
  ok(nessunErrore(log), "senza Mealie nessun errore");
  await p.close();
}
/* 4) Home Assistant non riavviato: niente mealie_info né foto; la pagina c'è con le icone e in ✏️ il motivo */
{
  const { p, f, log } = await apri({ mockMealieCmd: "no" });
  ok(await f.evaluate(() => location.hash === "#cucina" && document.querySelectorAll(".cu1rc").length === 15 && !document.querySelector(".cu1rc img")), "HA non riavviato: pagina con le icone al posto delle foto");
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(600);
  ok(/riavvia Home Assistant/.test(await testo(f, ".cu1edc")), "✏️: dice di riavviare Home Assistant per le foto");
  ok(nessunErrore(log), "nessun errore");
  await p.close();
}
/* 5) Mealie spento: messaggio chiaro */
{
  const { p, f, log } = await apri({ mockMealieErr: "spento" });
  ok(/Mealie non risponde/.test(await testo(f, "#main")) && await f.evaluate(() => !!document.querySelector('[data-act="ckRiprova"]')), "Mealie spento: «Mealie non risponde» e «Riprova»");
  ok(nessunErrore(log), "nessun errore");
  await p.close();
}
/* 6) Home Assistant senza set_random_mealplan: niente 🎲 */
{
  const { p, f } = await apri({ mockMealieNoRandom: "1" });
  await p.waitForTimeout(500);
  ok(await f.evaluate(() => !document.querySelector('[data-act="ckCaso"]')), "senza set_random_mealplan: niente 🎲");
  await p.close();
}
/* 7) due Mealie e due liste della spesa: le scelte in ✏️ */
{
  const { p, f, log } = await apri({ mockMealieDue: "1", mockMealieLista: "1" });
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(600);
  const ed = await testo(f, ".cu1edc");
  ok(/Quale Mealie/.test(ed) && /Lista della spesa per gli ingredienti/.test(ed) && /Sempre in casa/.test(ed), "✏️: quale Mealie, quale lista della spesa, cose sempre in casa");
  await f.selectOption('[data-chg="ckSpesa"]', "todo.mealie_spesa"); await p.waitForTimeout(500);
  await f.fill('[data-chg="ckCasa"]', "sale, olio, pepe, aglio"); await f.press('[data-chg="ckCasa"]', "Tab"); await p.waitForTimeout(600);
  ok(await f.evaluate(() => { const c = JSON.parse(window.parent.localStorage.getItem("mockLayout") || "{}").cucina || {}; return c.spesa === "todo.mealie_spesa" && c.casa === "sale, olio, pepe, aglio"; }), "scelte salvate per tutta la casa (LAYOUT.cucina)");
  await shot(p, "cucina-modifica");
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(400);
  await f.click('.cu1rc:has-text("Orata")'); await p.waitForTimeout(900);
  const sp = await f.evaluate(() => [...document.querySelectorAll(".cu1in button")].map(x => (x.classList.contains("on") ? "✓" : "·") + x.innerText.trim()));
  ok(sp.includes("·1 spicchio d'aglio") && sp.includes("✓1 limone"), "le cose sempre in casa scelte valgono subito (aglio senza spunta)");
  ok(/Va in «Mealie Spesa»/.test(await testo(f, "#sheet")), "gli ingredienti vanno nella lista scelta");
  ok(nessunErrore(log), "nessun errore");
  await p.close();
}
/* 8) misure e temi */
for (const [w, h, nome] of [[390, 844, "telefono"], [820, 1180, "tablet"], [1280, 1000, "desktop"]]) for (const light of [false, true]) {
  const { p, f, log } = await apri({}, "cucina", w, h, light);
  ok(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${nome} ${light ? "chiaro" : "scuro"}: niente scorrimento di lato`);
  await shot(p, `cucina-${nome}-${light ? "chiaro" : "scuro"}`);
  if (w === 390) { await f.click('.cu1rc:has-text("Polpette")'); await p.waitForTimeout(900); await shot(p, `cucina-ricetta-${nome}-${light ? "chiaro" : "scuro"}`, false);
    await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(300); await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(900); await shot(p, `home-${nome}-${light ? "chiaro" : "scuro"}`); }
  ok(nessunErrore(log), `${nome} ${light ? "chiaro" : "scuro"}: nessun errore`);
  await p.close();
}
await b.close();
console.log(`\n${prove - fallite}/${prove} prove riuscite`);
process.exit(fallite ? 1 : 0);
