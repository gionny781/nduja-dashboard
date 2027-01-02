// Prova del 🪟 ricambio d'aria guidato (0.8.55) sul finto Home Assistant (mockRicambio, frontend/esempio/ricambio.js): dati inventati.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/ricambio.mjs [cartella-per-le-schermate]
// Il motore vero (ricambio.py) si prova con tools/mock/ricambio_ha.py.
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const BASE = { configured: true, mode: "auto" };
async function apri({ caso = "", ls = {}, layout = BASE, pagina = "aria", w = 1280, h = 1000, light = false, en = false } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  if (en) await p.route("**/tools/mock/host.html", async q => { const x = await q.fetch(); await q.fulfill({ response: x, body: (await x.text()).replace('lang="it"', 'lang="en"') }); });
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light, layout]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    localStorage.setItem("mockLayout", JSON.stringify(layout)); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [{ ...(caso ? { mockRicambio: caso } : {}), ...ls }, light, layout]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1]; await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.innerText || "").replace(/\s+/g, " "), sel);
const lay = f => f.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}").ricambio);
const pulita = log => !log.some(l => l.startsWith("PAGEERR"));
const shot = async (p, n) => { if (DIR) await p.screenshot({ path: `${DIR}/${n}.png` }); };
const clic = async (p, f, s) => { await f.click(s); await p.waitForTimeout(900); };

/* 1) spento: la pagina Aria resta com'era; da ⚙️ si attiva */
let L;
{
  const { p, f, log } = await apri({ caso: "1" });
  ok(!(await f.$(".wi1")) && /Aria in casa/.test(await testo(f, "main")), "spento: nessuna scheda del ricambio nella pagina Aria");
  ok(!log.some(l => /ricambio_stato/.test(l)) && /apri la finestra 10 minuti/.test(await testo(f, "main")), "spento: i consigli restano con i minuti di sempre");
  await clic(p, f, '.ar1h [data-act="arCfg"]');
  ok(/Spento: tocca per attivarlo/.test(await testo(f, "#sheet")), "⚙️ della pagina Aria: riga «Ricambio d'aria guidato»");
  await clic(p, f, '#sheet [data-act="rcCfg"]');
  ok(/Cosa serve e come averlo/.test(await testo(f, "#sheet")) && /basta questo/.test(await testo(f, "#sheet")), "spento: spiega cosa serve e come averlo");
  await shot(p, "ricambio-spento");
  await clic(p, f, '#sheet [data-act="rcOn"]');
  L = await lay(f);
  ok(L?.on === true && JSON.stringify(L.persone) === '["person.mario"]', "attivo: parte con la persona che lo accende");
  const M = L?.mappa?.stanze || {};
  ok(M.camera?.fin?.[0] === "binary_sensor.finestra_camera" && M.camera.h?.[0] === "sensor.camera_umidita" && M.camera.t?.[0] === "sensor.camera_temperatura" && M.camera.p === "primo", "mappa: Camera con finestra, temperatura, umidità e piano");
  ok(M.corridoio && !M.corridoio.fin.length && M.corridoio.co2 === "sensor.aria_corridoio_co2", "mappa: Corridoio senza finestra (riconosciuto dal nome), con la sua CO₂");
  ok(!M.cucina && !M.esterno, "mappa: niente Cucina (finestra senza sensore) e niente stanze di fuori");
  ok(M.lavanderia === undefined, "mappa: Lavanderia senza sensore sulla finestra resta fuori finché non la scegli");
  ok(L.mappa.fuori.meteo === "weather.forecast_casa" && L.mappa.fuori.t && L.mappa.fuori.h, "mappa: stazione di casa per l'aria di fuori, con il meteo di riserva");
  const s = await testo(f, "#sheet");
  ok(/nessun sensore sulla finestra/.test(s) && /ricambio passante/.test(s) && /iphone di mario/.test(s), "scelte: stanze, corridoio e dove arriva l'avviso");
  await shot(p, "ricambio-scelte");
  await f.evaluate(() => { document.querySelector("#sheet").scrollTop = 620; }); await p.waitForTimeout(300); await shot(p, "ricambio-scelte-2");
  /* persone e canale */
  await clic(p, f, '#sheet [data-act="rcPers"][data-k="person.anna"]');
  await clic(p, f, '#sheet [data-act="rcCanale"][data-v="entrambi"]');
  L = await lay(f);
  ok(L.persone.length === 2 && L.canale === "entrambi" && L.tg?.["person.anna"] === "ent:notify.bot_casa_anna" && L.tg?.["person.mario"] === "ent:notify.bot_casa_mario", "due persone, app e Telegram: propone a ognuno la sua chat");
  await clic(p, f, '#sheet [data-act="rcProva"]');
  ok(log.some(l => /^RICAMBIO prova .*person\.anna.*entrambi/.test(l)) && /Mandata \(2\)/.test(await testo(f, "#sheet")), "«Manda una prova» alle persone e sui canali scelti");
  await clic(p, f, '#sheet [data-act="rcPers"][data-k="person.marco"]');
  ok(/nessun telefono con un'app/.test(await testo(f, "#sheet")), "una persona senza telefono: lo dice");
  await clic(p, f, '#sheet [data-act="rcPers"][data-k="person.marco"]');
  /* coppia del corridoio */
  const sel = '#sheet [data-chg="rcCoppia"][data-a="corridoio"]';
  await f.selectOption(sel + '[data-i="0"]', "binary_sensor.finestra_bagno"); await p.waitForTimeout(900);
  L = await lay(f);
  ok(L.coppie?.corridoio?.join() === "binary_sensor.finestra_bagno,binary_sensor.finestra_camera", "corridoio: scelgo una finestra, l'altra è di un'altra stanza del piano");
  await f.selectOption(sel + '[data-i="0"]', ""); await p.waitForTimeout(900);
  ok(!(await lay(f)).coppie, "…e torna «da solo»");
  /* una stanza cieca diventa passante; una finestra aggiunta a mano */
  await clic(p, f, '#sheet [data-act="rcSenza"][data-a="lavanderia"]');
  ok((await lay(f)).mappa.stanze.lavanderia?.fin.length === 0, "Lavanderia «non ha finestre»: entra come ricambio passante");
  await clic(p, f, '#sheet [data-act="rcFinAdd"][data-a="cucina"]');
  await clic(p, f, '#sheet [data-act="chPick"][data-id="binary_sensor.lucernario_studio"]');
  L = await lay(f);
  ok(L.fin?.cucina?.[0] === "binary_sensor.lucernario_studio" && L.mappa.stanze.cucina?.fin.length === 1 && /Ricambio d'aria guidato/.test(await testo(f, "#sheet")), "finestra scelta a mano per la Cucina, e torna alle scelte");
  await clic(p, f, '#sheet [data-act="rcStanza"][data-a="cucina"]');
  ok((await lay(f)).no?.includes("cucina"), "una stanza si esclude con l'interruttore");
  /* numeri e orari */
  await f.fill('#sheet [data-chg="rcNum"][data-k="max"]', "500"); await f.press('#sheet [data-chg="rcNum"][data-k="max"]', "Tab"); await p.waitForTimeout(600);
  ok((await lay(f)).max === undefined, "minuti fuori dai limiti: non si salva");
  await f.fill('#sheet [data-chg="rcNum"][data-k="max"]', "25"); await f.press('#sheet [data-chg="rcNum"][data-k="max"]', "Tab"); await p.waitForTimeout(900);
  await f.fill('#sheet [data-chg="rcOra"][data-k="a"]', "20:30"); await f.press('#sheet [data-chg="rcOra"][data-k="a"]', "Tab"); await p.waitForTimeout(900);
  await clic(p, f, '#sheet [data-act="rcFuori"][data-v="meteo"]');
  L = await lay(f);
  ok(L.max === 25 && L.a === "20:30" && L.fuoriDa === "meteo" && !L.mappa.fuori.t, "minuti massimi, orario e aria di fuori dal meteo salvati");
  ok(pulita(log), "scelte: nessun errore");
  await p.close();
}
const ACCESO = { ...BASE, ricambio: { ...L, no: undefined, fin: undefined, canale: "app" } };
/* la mappa giusta per i casi: la rifà la plancia aprendo ⚙️ → la prendo dalla prova di prima, senza Cucina */
delete ACCESO.ricambio.mappa.stanze.cucina; delete ACCESO.ricambio.mappa.stanze.lavanderia; delete ACCESO.ricambio.senza;
/* 2) i casi */
const CASI = [["1", /Adesso non serve aprire/], ["proposta", /Apri «Finestra camera» per circa 8 minuti/], ["aperta", /aperta da 12 minuti/], ["chiudi", /Chiudi la finestra l'aria è cambiata/],
  ["passante", /Corridoio ricambio passante aperte da 6 minuti/], ["meta", /Apri anche «Finestra camera»/], ["esiti", /Corridoio · è cambiato poco/], ["umido", /fuori l'aria ha ancora più vapore/], ["piove", /Sta piovendo/], ["fermo", /Adesso non serve/], ["riavvia", /Riavvia Home Assistant/]];
for (const [caso, re] of CASI) {
  for (const [w, h, light] of ["aperta", "passante", "esiti", "proposta"].includes(caso) ? [[1280, 1000, false], [390, 844, true], [390, 844, false], [1280, 1000, true]] : [[1280, 1000, false]]) {
    const { p, f, log } = await apri({ caso, layout: ACCESO, w, h, light });
    const s = await testo(f, ".wi1");
    ok(re.test(s), `${caso} ${w}${light ? " chiaro" : ""}: ${s.slice(0, 130)}`);
    const largo = await f.evaluate(() => [...document.querySelectorAll(".wi1 *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length);
    ok(!largo && pulita(log), `${caso} ${w}: niente fuori dallo schermo, nessun errore`);
    await shot(p, `ricambio-${caso}-${w}${light ? "-chiaro" : ""}`);
    if (w === 1280 && !light) {
      if (caso === "aperta") ok(/Umidità 72% 61% 82%/.test(s) && /Vapore nell'aria 12,6 g\/m³/.test(s), "prima, adesso e fuori nella tabella");
      if (caso === "umido" || caso === "fermo") { await f.click("#rc1stanze summary"); await p.waitForTimeout(400); const r = await testo(f, "#rc1stanze"); ok((caso === "umido" ? /aprire non serve/ : /non manda valori nuovi/).test(r), `stanza per stanza: ${r.slice(0, 140)}`); await shot(p, `ricambio-${caso}-stanze`); }
      if (caso === "proposta") { await clic(p, f, '[data-act="rcIgnora"]'); ok(log.some(l => l === "RICAMBIO ignora p1") && !(await f.$(".wi1c")), "«Non adesso»: la proposta sparisce"); }
      if (caso === "passante") { await clic(p, f, '[data-act="rcLascia"]'); ok(log.some(l => l === "RICAMBIO lascia r1") && !(await f.$(".wi1c")), "«Non seguirla»: il conto si ferma"); }
    }
    await p.close();
  }
}
/* 3) Home, non amministratore, inglese, senza Telegram */
{
  const { p, f, log } = await apri({ caso: "chiudi", layout: ACCESO, pagina: "home" });
  ok(/Chiudi la finestra · Camera/.test(await testo(f, ".wi1h")) && pulita(log), "Home, scheda Aria: «Chiudi la finestra · Camera»"); await p.close();
}
{
  const { p, f, log } = await apri({ caso: "aperta", layout: ACCESO, ls: { mockNoAdmin: "1" } });
  ok(/aperta da 12 minuti/.test(await testo(f, ".wi1")) && !(await f.$('.wi1 [data-act="rcCfg"]')) && pulita(log), "chi non è amministratore vede il ricambio, senza ⚙️"); await p.close();
}
{
  const { p, f, log } = await apri({ caso: "aperta", layout: ACCESO, en: true });
  const s = await testo(f, ".wi1"); await clic(p, f, '.wi1 [data-act="rcCfg"]'); const g = (await testo(f, "#sheet")).replace(/Finestra \w+/g, "");
  ok(/open for 12 minutes/.test(s) && /Guided airing/.test(g) && !/finestr|aria |stanza|quando|minuti/i.test(g) && pulita(log), "inglese: " + s.slice(0, 90)); await p.close();
}
{
  const { p, f, log } = await apri({ caso: "1", layout: { ...ACCESO, ricambio: { ...ACCESO.ricambio, canale: "telegram" } }, ls: { mockNoTelegram: "1" } });
  await clic(p, f, '.wi1 [data-act="rcCfg"]');
  const s = await testo(f, "#sheet"); ok(/Telegram bot/.test(s) && pulita(log), "Telegram scelto ma non c'è: spiega come averlo"); await shot(p, "ricambio-senza-telegram"); await p.close();
}
{
  const { p, f, log } = await apri({ caso: "esiti", layout: ACCESO, w: 390, h: 844 });
  await clic(p, f, '.wi1 [data-act="rcCfg"]'); await shot(p, "ricambio-scelte-390");
  const largo = await f.evaluate(() => [...document.querySelectorAll("#sheet *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length);
  ok(!largo && pulita(log), "scelte sul telefono: niente fuori dallo schermo"); await p.close();
}
await b.close();
console.log(fallite ? `\n✗ ${fallite} prove fallite` : "\n✓ tutte le prove passate");
process.exit(fallite ? 1 : 0);
