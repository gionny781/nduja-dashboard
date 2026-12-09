// Prova della pagina 🔔 Citofono (0.8.22) sul finto Home Assistant (citofoni finti in custom_components/nduja_dashboard/frontend/esempio/casa.js:
// «Citofono cancello» come l'EZVIZ HP7 e il campanello «Ring»).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/citofono.mjs [cartella-per-le-schermate] [lento]
// Controlla: riconoscimento dei due citofoni, sezioni, «cosa è successo» (aperture unite, modi, filtri, ieri), secondo tocco e servizio giusto,
// chi può aprire, ✏️ (sezioni, nomi, cancello di un altro dispositivo, «non è un citofono»), video quando suonano (si apre, sopra al salvaschermo,
// niente doppioni, si chiude), scheda della Home, avviso del cancello, nessun citofono → nessuna pagina. Con «lento» prova anche la chiusura dopo 60 s.
// Screenshot: telefono 390, tablet 820, desktop 1280, chiaro e scuro.
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", LENTO = process.argv[3] === "lento", PORT = process.env.PORT || 8765;
let fallite = 0, prove = 0;
const ok = (c, msg) => { prove++; if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium", args: ["--autoplay-policy=no-user-gesture-required"] });
const EZ = "dev_citofono", RING = "dev_bell";

async function apri(ls = {}, pagina = "citofono", w = 1280, h = 1000, light = false, layout = null) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light, layout]) => { localStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    if (layout) localStorage.setItem("mockLayoutPiu", JSON.stringify(layout));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light, layout]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => document.querySelector(s)?.innerText || "", sel);
const svcs = f => f.evaluate(() => window.parent.mockSvc || []);
const shot = async (p, nome, full = true) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: full }); };
const nessunErrore = log => !log.some(l => l.startsWith("PAGEERR"));
/* salva scelte della casa come farebbe la plancia (solo il pezzo LAYOUT.citofono) */
const scelte = (f, c) => f.evaluate(async c => { const core = await import("./js/core.js"); const l = JSON.parse(JSON.stringify(core.LAYOUT)); l.citofono = c; await core.saveLayout(l); }, c);
const tab = async (f, p, dev) => { await f.click(`[data-act="citTab"][data-id="${dev}"]`).catch(() => {}); await p.waitForTimeout(900); };

/* 1) pagina, riconoscimento e sezioni */
{
  const { p, f, log } = await apri();
  ok(await f.evaluate(() => location.hash === "#citofono"), "la pagina Citofono si apre");
  ok(await f.evaluate(() => !!document.querySelector('#rail [data-id="citofono"]')), "Citofono è nel menu");
  const tabs = await f.evaluate(() => [...document.querySelectorAll('[data-act="citTab"]')].map(x => x.dataset.id));
  ok(tabs.includes("dev_citofono") && tabs.includes("dev_bell") && tabs.length === 2, "due citofoni riconosciuti (EZVIZ HP7 e Ring), con le linguette: " + tabs.join(", "));
  ok(!(await f.evaluate(() => [...document.querySelectorAll('[data-act="citTab"]')].some(x => /Garage|Cortile|Giardino|Soggiorno|Porta/.test(x.textContent)))), "le altre telecamere non sono citofoni");
  await tab(f, p, EZ);
  ok(await f.evaluate(() => !!document.querySelector(".ct1v .vp1[data-cam='camera.citofono_cancello_live']")), "EZVIZ: diretta subito, con la telecamera «live»");
  ok(/Ultima istantanea/.test(await testo(f, ".ct1sn")), "EZVIZ: riquadro dell'ultima istantanea con l'ora");
  const bt = await f.evaluate(() => [...document.querySelectorAll(".ct1c1 .ct1b")].map(x => x.innerText.trim()));
  ok(bt.some(x => /Apri cancello$/.test(x)) && bt.some(x => /Apri cancelletto$/.test(x)), "pulsanti «Apri cancello» e «Apri cancelletto»: " + bt.join(" | "));
  const st = await testo(f, ".ct1st");
  ok(/Cancello: chiuso/.test(st) && /Serratura: chiusa/.test(st) && /Ultimo movimento/.test(st) && /Ultimo squillo/.test(st) && /in linea/.test(st) && /Ultimo allarme/.test(st), "Stato: cancello, serratura, movimento, squillo, in linea, ultimo allarme");
  const tutto = await f.evaluate(() => document.querySelector(".ct1")?.innerText || "");
  ok(!/192\.0\.2\.10|CasaDemo/.test(tutto), "IP e SSID non compaiono nella pagina");
  const imp = await testo(f, ".ct1imp");
  ok(/Suono campanello/.test(imp) && /Non disturbare/.test(imp) && /Volume campanello/.test(imp) && /Luce targhetta/.test(imp), "impostazioni rapide: interruttori e cursori");
  ok(await f.evaluate(() => !!document.querySelector("details.ct1dg") && !document.querySelector("details.ct1dg").open), "diagnostica chiusa (amministratore)");
  const sum = await testo(f, ".ct1sum");
  ok(/2\s*squilli/.test(sum) && /3\s*aperture/.test(sum) && /movimenti/.test(sum), "riassunto di oggi: " + sum.replace(/\s+/g, " "));
  const ev = await f.evaluate(() => [...document.querySelectorAll(".ct1ev")].map(x => x.innerText.replace(/\s+/g, " ")));
  ok(ev.some(x => /con la tessera/.test(x)) && ev.some(x => /col volto/.test(x)), "aperture con il modo (tessera, volto)");
  ok(ev.filter(x => /^13:41/.test(x)).length === 1 && ev.some(x => /rimasto aperto 3 min/.test(x)), "apertura dal pulsante e cancello aperto uniti in una riga; chiusura con la durata");
  await shot(p, "cit-desktop-scuro");
  await f.click('[data-act="citFiltro"][data-v="aperture"]'); await p.waitForTimeout(500);
  const ap = await f.evaluate(() => [...document.querySelectorAll(".ct1ev")].map(x => x.className));
  ok(ap.length >= 3 && ap.every(c => /apertura|cancello|chiuso/.test(c)), "filtro «Aperture»");
  await f.click('[data-act="citGiorno"][data-v="1"]'); await p.waitForTimeout(900);
  ok(/Ieri: 1\s*squillo/.test(await testo(f, ".ct1sum")), "«Ieri» con un tocco: " + (await testo(f, ".ct1sum")).replace(/\s+/g, " "));
  await f.click('[data-act="citGiorno"][data-v="0"]'); await f.click('[data-act="citFiltro"][data-v="tutto"]'); await p.waitForTimeout(500);
  /* secondo tocco */
  const sel = '.ct1c1 [data-act="citApri"][data-id="button.citofono_cancello_sblocca_cancello"]';
  await f.click(sel); await p.waitForTimeout(400);
  ok(/Tocca ancora/.test(await testo(f, sel)) && !(await svcs(f)).some(x => /button.press/.test(x)), "primo tocco: chiede conferma, niente comando");
  await shot(p, "cit-conferma", false);
  await f.click(sel); await p.waitForTimeout(1500);
  const sv = await svcs(f);
  ok(sv.some(x => /^button\.press .*sblocca_cancello/.test(x)), "secondo tocco: button.press del cancello");
  ok(/Cancello aperto/.test(await testo(f, "#toast")), "messaggio «🔓 Cancello aperto»");
  await p.waitForTimeout(800);
  ok(/Cancello: aperto/.test(await testo(f, ".ct1st")), "lo stato passa a «Cancello: aperto»");
  /* Ring */
  await tab(f, p, RING);
  ok(await f.evaluate(() => !document.querySelector(".ct1v .vp1") && !!document.querySelector('.ct1v [data-act="citLive"]')), "Ring (a batteria): la diretta parte al tocco");
  ok(!/aperture/.test(await testo(f, ".ct1sum")) && /1\s*squillo/.test(await testo(f, ".ct1sum")), "Ring: niente aperture nel riassunto, uno squillo");
  ok(!(await f.evaluate(() => !!document.querySelector(".ct1c1 .ct1b"))), "Ring: niente pulsanti di apertura");
  await f.click('.ct1v [data-act="citLive"]'); await p.waitForTimeout(800);
  ok(await f.evaluate(() => !!document.querySelector(".ct1v .vp1")), "Ring: ▶ avvia la diretta");
  await shot(p, "cit-ring");
  ok(nessunErrore(log), "nessun errore JavaScript (pagina)");
  await p.close();
}

/* 2) telefono, tablet e tema chiaro */
for (const [w, h, light, nome] of [[390, 844, false, "cit-tel-scuro"], [390, 844, true, "cit-tel-chiaro"], [820, 1180, false, "cit-tablet-scuro"], [1280, 1000, true, "cit-desktop-chiaro"]]) {
  const { p, f, log } = await apri({ nduja_citTab: EZ }, "citofono", w, h, light);
  const largo = await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  ok(largo && nessunErrore(log), `${nome}: niente scorrimento di lato, nessun errore`);
  await shot(p, nome);
  await p.close();
}

/* 3) ✏️ un citofono, apertura e avvisi */
{
  const { p, f, log } = await apri({ nduja_citTab: EZ });
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(600);
  ok(await f.evaluate(() => !!document.querySelector('[data-act="citCfg"]') && !!document.querySelector('[data-act="citOpz"]')), "✏️: pulsanti ⚙️ citofono e 🔒 apertura e avvisi");
  await f.click('[data-act="citCfg"]'); await p.waitForTimeout(700);
  const sh = await testo(f, "#sheet");
  ok(/Diretta/i.test(sh) && /Ultima istantanea/i.test(sh) && /Entità del citofono/i.test(sh) && /Cancelli e serrature di altri dispositivi/i.test(sh), "foglio ⚙️: telecamere, entità, cancelli di altri dispositivi");
  ok(/dato di rete: nascosto di partenza/.test(sh), "IP e SSID nascosti di partenza");
  await shot(p, "cit-edit-foglio", false);
  /* sposto «Allarme armato» in Nascosta */
  await f.selectOption('#sheet select[data-id="switch.citofono_cancello_allarme_armato"]', "nascosta"); await p.waitForTimeout(800);
  ok(await f.evaluate(() => (window.parent.JSON.parse(window.parent.localStorage.getItem("mockLayout") || "{}").citofono || {}).dev_citofono?.sez?.["switch.citofono_cancello_allarme_armato"] === "nascosta"), "sezione cambiata e salvata in LAYOUT.citofono[device_id].sez");
  /* nome del pulsante */
  await f.fill('#sheet input[data-id="button.citofono_cancello_sblocca_porta"]', "Apri il pedonale"); await f.press('#sheet input[data-id="button.citofono_cancello_sblocca_porta"]', "Tab"); await p.waitForTimeout(800);
  await f.click('#sheet [data-act="sheetClose"]'); await p.waitForTimeout(500);
  ok(/Apri il pedonale/.test(await testo(f, ".ct1c1")), "pulsante rinominato");
  ok(!/Allarme armato/.test(await testo(f, ".ct1imp")), "entità nascosta non compare più");
  /* cancello di un altro dispositivo */
  await f.click('[data-act="citCfg"]'); await p.waitForTimeout(500);
  await f.click('[data-act="citXAdd"]'); await p.waitForTimeout(500);
  await f.fill("#ch1q", "cancello"); await p.waitForTimeout(400);
  const scelto = await f.evaluate(() => [...document.querySelectorAll('#sheet [data-act="chPick"]')].map(x => x.dataset.id).find(x => /^cover\./.test(x)));
  if (scelto) { await f.click(`#sheet [data-act="chPick"][data-id="${scelto}"]`); await p.waitForTimeout(900); }
  await f.click('#sheet [data-act="sheetClose"]').catch(() => {}); await p.waitForTimeout(500);
  ok(!!scelto && await f.evaluate(id => !!document.querySelector(`.ct1c1 [data-act="citApri"][data-id="${id}"]`), scelto), "cancello di un altro dispositivo tra i comandi: " + scelto);
  /* chi può aprire */
  await f.click('[data-act="citOpz"]'); await p.waitForTimeout(500);
  await f.click('[data-act="citApriChi"][data-v="disp"]'); await p.waitForTimeout(700);
  await shot(p, "cit-opz-foglio", false);
  await f.click('#sheet [data-act="sheetClose"]'); await p.waitForTimeout(500);
  ok(!(await f.evaluate(() => !!document.querySelector(".ct1c1 .ct1b"))) && /Da questo dispositivo non si apre/.test(await testo(f, ".ct1c1")), "«solo i dispositivi scelti»: qui niente pulsanti");
  await f.click('[data-act="citOpz"]'); await p.waitForTimeout(500);
  await f.click('[data-act="citDispAdd"]'); await p.waitForTimeout(700);
  await f.click('#sheet [data-act="sheetClose"]'); await p.waitForTimeout(500);
  ok(await f.evaluate(() => !!document.querySelector(".ct1c1 .ct1b")), "abilitato questo dispositivo: i pulsanti tornano");
  /* non è un citofono */
  await tab(f, p, RING);
  await f.click('[data-act="citCfg"]'); await p.waitForTimeout(500);
  await f.click('[data-act="citNo"]'); await p.waitForTimeout(300); await f.click('[data-act="citNo"]'); await p.waitForTimeout(900);
  ok(!(await f.evaluate(() => !!document.querySelector('[data-act="citTab"]'))), "«Non è un citofono»: resta un citofono solo, niente linguette");
  await f.click('[data-act="citAgg"]'); await p.waitForTimeout(500);
  ok(/Campanello/.test(await testo(f, "#sheet")) && /tolto da te/.test(await testo(f, "#sheet")), "＋ Aggiungi un citofono: il campanello tolto si può rimettere");
  await f.click(`#sheet [data-act="citAggPick"][data-id="${RING}"]`); await p.waitForTimeout(900);
  ok(await f.evaluate(() => document.querySelectorAll('[data-act="citTab"]').length === 2), "rimesso: di nuovo due citofoni");
  /* lo stesso citofono anche con l'integrazione EZVIZ ufficiale: non fa doppione, ma si può aggiungere; l'istantanea viene dall'image.* */
  await f.click('[data-act="citAgg"]'); await p.waitForTimeout(500);
  ok(/Postazione prova/.test(await testo(f, "#sheet")), "il doppione trovato solo dal modello non è un citofono in più, ma è in ＋ Aggiungi");
  await f.click('#sheet [data-act="citAggPick"][data-id="dev_cit_ezviz"]'); await p.waitForTimeout(900);
  ok(await f.evaluate(() => document.querySelectorAll('[data-act="citTab"]').length === 3 && !!document.querySelector('.ct1sn img[src*="img=1"]')), "aggiunto: tre linguette, istantanea dall'immagine (image.*)");
  ok(nessunErrore(log), "nessun errore JavaScript (✏️)");
  await p.close();
}

/* 4) quando suonano */
{
  const { p, f, log } = await apri({ nduja_citTab: RING }, "home");
  await p.evaluate(() => window.mockSuona("ezviz")); await p.waitForTimeout(1800);
  ok(await f.evaluate(() => !!document.querySelector(".ct1pop .ct1pp")), "squillo: il video si apre da solo");
  ok(/Suonano alla porta/.test(await testo(f, ".ct1pop")) && /Citofono cancello/.test(await testo(f, ".ct1pop")), "titolo «🔔 Suonano alla porta» col nome del citofono");
  ok(await f.evaluate(() => !!document.querySelector(".ct1pop .vp1[data-cam='camera.citofono_cancello_live']") && document.querySelectorAll(".ct1pop .ct1b").length === 2), "con la diretta e i pulsanti di apertura sotto");
  ok(/Si chiude tra/.test(await testo(f, ".ct1pt")), "conto alla rovescia");
  await shot(p, "cit-squillo-desktop", false);
  await p.evaluate(() => window.mockSuona("ezviz")); await p.waitForTimeout(1500);
  ok(await f.evaluate(() => document.querySelectorAll(".ct1pop").length === 1), "risuonano: niente doppioni");
  await f.click(".ct1pop .ct1pt"); await p.waitForTimeout(800);
  ok(/Resta aperto/.test(await testo(f, ".ct1pt")), "toccandolo resta aperto");
  await f.click('.ct1pop [data-act="citPopChiudi"]'); await p.waitForTimeout(600);
  ok(!(await f.evaluate(() => !!document.querySelector(".ct1pop"))), "× lo chiude");
  /* Ring: event doorbell */
  await p.evaluate(() => window.mockSuona("ring")); await p.waitForTimeout(1800);
  ok(/Campanello/.test(await testo(f, ".ct1pop")) && !(await f.evaluate(() => !!document.querySelector(".ct1pop .ct1b"))), "Ring (event doorbell): il video si apre, senza pulsanti (non ne ha)");
  await f.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))); await p.waitForTimeout(500);
  /* sopra al salvaschermo */
  await f.evaluate(async () => { const m = await import("./js/salvaschermo.js"); m.mostra(true); }); await p.waitForTimeout(1200);
  await p.evaluate(() => window.mockSuona("ezviz")); await p.waitForTimeout(1800);
  const sopra = await f.evaluate(() => { const a = document.querySelector(".ct1pop"), s = document.querySelector(".ss1"); return !!a && !!s && +getComputedStyle(a).zIndex > +getComputedStyle(s).zIndex; });
  ok(sopra, "il video dello squillo sta sopra al salvaschermo");
  await shot(p, "cit-squillo-salvaschermo", false);
  /* «Apri il video quando suonano» spento su questo dispositivo */
  await f.evaluate(() => { document.querySelector('.ct1pop [data-act="citPopChiudi"]')?.click(); localStorage.setItem("nduja_citPopup", "0"); });
  await p.waitForTimeout(600);
  await p.evaluate(() => window.mockSuona("ezviz")); await p.waitForTimeout(1500);
  ok(!(await f.evaluate(() => !!document.querySelector(".ct1pop"))), "spento su questo dispositivo: niente video");
  ok(nessunErrore(log), "nessun errore JavaScript (squillo)");
  await p.close();
}
/* telefono: video dello squillo a tutto schermo, e chiusura dopo 60 s */
{
  const { p, f, log } = await apri({}, "home", 390, 844);
  await p.evaluate(() => window.mockSuona("ezviz")); await p.waitForTimeout(1800);
  await shot(p, "cit-squillo-telefono", false);
  ok(await f.evaluate(() => { const r = document.querySelector(".ct1pp")?.getBoundingClientRect(); return r && r.width >= 389; }), "telefono: il video dello squillo prende tutto lo schermo");
  if (LENTO) { await p.waitForTimeout(61000); ok(!(await f.evaluate(() => !!document.querySelector(".ct1pop"))), "si richiude da solo dopo 60 secondi senza tocchi"); }
  ok(nessunErrore(log), "nessun errore JavaScript (telefono)");
  await p.close();
}

/* 5) Home: scheda e avviso del cancello */
{
  const { p, f, log } = await apri({}, "home");
  const h = await f.evaluate(() => [...document.querySelectorAll(".card")].find(c => /Citofono/.test(c.querySelector("h2")?.textContent || ""))?.innerText || "");
  ok(/Citofono cancello/.test(h) && /Ultimo squillo alle/.test(h) && /Apri cancello/.test(h), "scheda della Home: ultimo squillo e pulsanti");
  await f.evaluate(() => [...document.querySelectorAll(".card")].find(c => /Citofono/.test(c.querySelector("h2")?.textContent || ""))?.scrollIntoView());
  await p.waitForTimeout(400);
  if (DIR) { const el = await f.$$(".card"); for (const c of el) if (/Citofono/.test(await c.evaluate(x => x.querySelector("h2")?.textContent || ""))) { await c.screenshot({ path: `${DIR}/cit-home.png` }); break; } }
  /* cancello aperto da 7 minuti */
  await p.evaluate(() => window.mockStati({ c: { "binary_sensor.citofono_cancello_cancello_aperto": { "+": { s: "on", lc: Date.now() / 1000 - 7 * 60 } } } })); await p.waitForTimeout(1500);
  ok(/Cancello aperto da 7 min/.test(await f.evaluate(() => document.querySelector("#main")?.innerText || "")), "Avvisi: «Cancello aperto da 7 min»");
  ok(nessunErrore(log), "nessun errore JavaScript (Home)");
  await p.close();
}

/* 6) senza citofoni: niente pagina, niente scheda, niente errori; Telecamere e Sicurezza funzionano */
{
  const { p, f, log } = await apri({ mockNoCitofono: "1" }, "home");
  ok(!(await f.evaluate(() => !!document.querySelector('#rail [data-id="citofono"]'))), "senza citofoni la pagina non è nel menu");
  for (const pg of ["telecamere", "sicurezza", "impostazioni"]) { await f.evaluate(id => location.hash = id, pg); await p.waitForTimeout(1200); ok(await f.evaluate(id => location.hash === "#" + id && document.querySelector("#main").innerText.length > 50, pg), pg + " funziona"); }
  ok(nessunErrore(log), "nessun errore JavaScript (senza citofoni)");
  await p.close();
}
{
  const { p, f, log } = await apri({}, "telecamere");
  const cams = await f.evaluate(() => [...document.querySelectorAll('[data-act="camLive"]')].map(x => x.dataset.id));
  ok(cams.includes("camera.citofono_cancello_live") && cams.includes("camera.campanello"), "le telecamere dei citofoni restano anche in Telecamere");
  for (const pg of ["sicurezza", "home"]) { await f.evaluate(id => location.hash = id, pg); await p.waitForTimeout(1200); ok(await f.evaluate(id => location.hash === "#" + id, pg), pg + " funziona con i citofoni"); }
  ok(nessunErrore(log), "nessun errore JavaScript (Telecamere, Sicurezza)");
  await p.close();
}
await b.close();
console.log(`\n${prove - fallite}/${prove} prove superate`);
process.exit(fallite ? 1 : 0);
