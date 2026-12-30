// ⚠️ Dalla 0.8.52 la pagina è 🔔 Notifiche → 📨 Automazioni, con altri tasti: le prove della plancia sono in v0852.mjs (queste non valgono più).
// Prove della 0.8.50: 📨 pagina «Messaggi delle automazioni» con 📱 App · ✈️ Telegram · Tutti e due.
// La parte con Home Assistant vero (automations.yaml identico byte per byte dopo andata e ritorno) è tools/mock/ponte/test_messaggi_app.py.
// Qui la plancia col finto Home Assistant (esempio/messaggi.js): andata e ritorno, più azioni, YAML non modificabile, cambiata a mano, tasti «tutte».
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0850.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0850";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ko = m => { errori++; console.log("❌", m); }, okk = m => console.log("✅", m);
const tema = process.env.L ? "-chiaro" : "";
async function apri(ls, { w = 1280, h = 1000, pagina = "messaggi" } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const log = [];
  p.on("pageerror", e => ko("PAGEERR " + e.message));
  p.on("console", m => log.push(m.text()));
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => [...document.querySelectorAll(s)].map(x => x.textContent.replace(/\s+/g, " ").trim()).join(" | "), sel);
const conta = (f, sel) => f.evaluate(s => document.querySelectorAll(s).length, sel);
const LSget = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), k);
const modo = (f, k) => f.evaluate(k => document.querySelector(`[data-msg="${k}"] [data-act="anAmModo"].act`)?.dataset.v, k);
const clic = async (p, f, k, v, ms = 900) => { await f.click(`[data-msg="${k}"] [data-act="anAmModo"][data-v="${v}"]`); await p.waitForTimeout(ms); };
async function foto(p, f, sel, nome) {
  const el = await f.$(sel);
  if (!el) return ko("niente da fotografare per " + nome);
  await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await el.screenshot({ path: `${dir}/${nome}${tema}.png` });
}
const ordina = x => Array.isArray(x) ? x.map(ordina) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordina(x[k])])) : x;
const uguale = (a, b) => JSON.stringify(ordina(a)) === JSON.stringify(ordina(b));
const CAN = "automation.cancello_aperto_telegram", BUON = "automation.buongiorno_meteo", LAV = "automation.lavatrice_finita_demo";

/* A) ⚙️: al posto dell'elenco lungo un tasto con il riassunto */
for (const [w, h, nome] of [[1280, 1000, "desktop"], [390, 844, "telefono"]]) {
  const { p, f } = await apri({ mockApp: "1" }, { w, h, pagina: "impostazioni" });
  const tx = await testo(f, "section.an1");
  (await conta(f, 'section.an1 [data-act="go"][data-id="messaggi"]')) === 1 ? okk(`A ${nome}: tasto 📨 in ⚙️`) : ko(`A ${nome}: manca il tasto`);
  /7 automazioni/.test(tx) ? okk(`A ${nome}: riassunto «7 automazioni»`) : ko(`A ${nome}: riassunto ` + tx.slice(0, 200));
  (await conta(f, 'section.an1 [data-act="anAmModo"], section.an1 [data-act="anAmOn"]')) === 0 ? okk(`A ${nome}: niente elenco lungo in ⚙️`) : ko(`A ${nome}: elenco ancora in ⚙️`);
  await foto(p, f, "section.an1", `a-impostazioni-${nome}`);
  await f.click('section.an1 [data-act="go"][data-id="messaggi"]'); await p.waitForTimeout(1200);
  (await conta(f, "[data-msg]")) === 8 ? okk(`A ${nome}: la pagina si apre con 7 righe e «Altri»`) : ko(`A ${nome}: righe ` + await conta(f, "[data-msg]"));
  const sw = await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  sw ? okk(`A ${nome}: niente scorrimento orizzontale`) : ko(`A ${nome}: la pagina scorre di lato`);
  await p.screenshot({ path: `${dir}/a-pagina-${nome}${tema}.png` });
  await p.close();
}

/* B) andata e ritorno App ↔ Telegram: l'automazione torna identica */
{
  const { p, f, log } = await apri({ mockApp: "1" });
  (await modo(f, CAN)) === "telegram" ? okk("B: di base «Telegram»") : ko("B: modo di base " + await modo(f, CAN));
  const no = await f.evaluate(() => [...document.querySelectorAll('[data-act="anAmModo"][data-v="app"].no')].map(x => x.closest("[data-msg]").dataset.msg).sort().join(","));
  no === "automation.allarme_inserito_demo,script.avviso_a_tutti" ? okk("B: «App» grigio per YAML e script") : ko("B: grigi " + no);
  await clic(p, f, CAN, "app", 1500);
  const iCopia = log.findIndex(x => /MESSAGGI COPIA salva automation.cancello_aperto_telegram/.test(x)), iPost = log.findIndex(x => /MSG CFG POST msgdemo_cancello/.test(x));
  iCopia >= 0 && iPost > iCopia ? okk("B: la copia è salvata prima di scrivere") : ko(`B: ordine copia ${iCopia} / scrittura ${iPost}`);
  const C1 = await LSget(p, "mockMsgCfg"), D1 = await LSget(p, "mockMsgDati");
  const az = C1.msgdemo_cancello.actions;
  az[1].action === "nduja_dashboard.notifica_app" && az[1].data.testo === "Il cancello è aperto da 10 minuti" && az[1].data.titolo === "*Cancello*" && az[0].action === "light.turn_on"
    ? okk("B: Telegram → notifica_app, stesso testo e titolo, il resto uguale") : ko("B: azioni " + JSON.stringify(az));
  (await modo(f, CAN)) === "app" ? okk("B: la riga dice «App»") : ko("B: modo dopo " + await modo(f, CAN));
  /prima: ✈️ Telegram/.test(await testo(f, `[data-msg="${CAN}"]`)) ? okk("B: «prima: Telegram»") : ko("B: testo riga");
  await clic(p, f, CAN, "telegram", 1500);
  const C2 = await LSget(p, "mockMsgCfg"), D2 = await LSget(p, "mockMsgDati");
  uguale(C2.msgdemo_cancello, D1.copie[CAN].prima) && JSON.stringify(C2.msgdemo_cancello) === JSON.stringify(D1.copie[CAN].prima)
    ? okk("B: tornata su Telegram identica (anche l'ordine delle chiavi)") : ko("B: non identica " + JSON.stringify(C2.msgdemo_cancello));
  !D2.copie[CAN] && (await modo(f, CAN)) === "telegram" ? okk("B: copia tolta, riga su «Telegram»") : ko("B: copia rimasta");
  /* C) più azioni nella stessa automazione: App poi «Tutti e due» */
  await clic(p, f, BUON, "app", 1500);
  const C3 = await LSget(p, "mockMsgCfg"), D3 = await LSget(p, "mockMsgDati"), bz = C3.msgdemo_buongiorno.actions;
  bz[0].action === "nduja_dashboard.notifica_app" && bz[1].choose[0].sequence[0].action === "nduja_dashboard.notifica_app" && bz[1].choose[0].conditions.length === 1
    ? okk("C: due azioni (anche dentro «choose») cambiate, le condizioni no") : ko("C: " + JSON.stringify(bz));
  await clic(p, f, BUON, "entrambi", 1500);
  const C4 = await LSget(p, "mockMsgCfg"), D4 = await LSget(p, "mockMsgDati");
  JSON.stringify(C4.msgdemo_buongiorno) === JSON.stringify(D3.copie[BUON].prima) && D4.voci[BUON]?.on === true && !D4.copie[BUON]
    ? okk("C: «Tutti e due» rimette l'automazione identica e accende la copia") : ko("C: " + JSON.stringify(D4.voci[BUON]));
  /* D) YAML e modello: niente scritto */
  const prima = log.filter(x => /MSG CFG POST/.test(x)).length;
  await clic(p, f, "automation.allarme_inserito_demo", "app");
  await clic(p, f, "automation.pile_scariche_demo", "app", 1200);
  log.filter(x => /MSG CFG POST/.test(x)).length === prima ? okk("D: YAML e dati in un modello: non scrive niente") : ko("D: ha scritto");
  /modello/.test(await f.evaluate(() => document.querySelector(".toast,#toast,.tst")?.textContent || document.body.innerText)) ? okk("D: dice perché") : ko("D: niente spiegazione");
  (await modo(f, "automation.pile_scariche_demo")) === "telegram" ? okk("D: riga rimasta «Telegram»") : ko("D: modo pile");
  /* E) cambiata a mano dopo il passaggio: avvisa e non sovrascrive */
  await clic(p, f, LAV, "app", 1500);
  await p.evaluate(() => { const C = JSON.parse(localStorage.getItem("mockMsgCfg")); C.msgdemo_lavatrice.alias = "Lavatrice finita (mia)"; localStorage.setItem("mockMsgCfg", JSON.stringify(C)); });
  const nPost = log.filter(x => /MSG CFG POST/.test(x)).length;
  await clic(p, f, LAV, "telegram", 1500);
  const C5 = await LSget(p, "mockMsgCfg");
  log.filter(x => /MSG CFG POST/.test(x)).length === nPost && C5.msgdemo_lavatrice.alias === "Lavatrice finita (mia)" ? okk("E: cambiata a mano: non sovrascrive") : ko("E: ha sovrascritto");
  (await modo(f, LAV)) === "app" && (await conta(f, `[data-msg="${LAV}"] .an1mw`)) === 1 ? okk("E: avviso nella riga, resta «App»") : ko("E: avviso");
  await foto(p, f, `[data-msg="${LAV}"]`, "e-cambiata-a-mano");
  await f.click(`[data-msg="${LAV}"] [data-act="anAmLascia"]`); await p.waitForTimeout(300);
  await f.click(`[data-msg="${LAV}"] [data-act="anAmLascia"]`); await p.waitForTimeout(1000);
  !(await LSget(p, "mockMsgDati")).copie[LAV] && (await conta(f, ".an1mw")) === 0 ? okk("E: «Lascia com'è» dimentica la copia") : ko("E: lascia");
  /* F) ricerca */
  await f.fill("#msg1q", "pioggia"); await p.waitForTimeout(500);
  (await conta(f, "[data-msg]")) === 1 ? okk("F: la ricerca filtra") : ko("F: ricerca " + await conta(f, "[data-msg]"));
  await f.fill("#msg1q", ""); await p.waitForTimeout(400);
  await p.close();
}

/* G) «tutte sull'app» e «tutte su Telegram»: tutto torna come prima */
{
  const { p, f, log } = await apri({ mockApp: "1" });
  const tasto = async v => { await f.click(`[data-act="anAmTutte"][data-v="${v}"]`); await p.waitForTimeout(300); await f.click(`[data-act="anAmTutte"][data-v="${v}"]`); await p.waitForTimeout(4000); };
  await tasto("app");
  const C1 = await LSget(p, "mockMsgCfg"), D1 = await LSget(p, "mockMsgDati");
  const app = Object.keys(D1.copie).sort().join(",");
  app === "automation.buongiorno_meteo,automation.cancello_aperto_telegram,automation.lavatrice_finita_demo,automation.pioggia_in_arrivo_demo"
    ? okk("G: «Tutte sull'app» cambia le 4 che si possono") : ko("G: sull'app " + app);
  C1.msgdemo_pioggia.actions[0].data.testo.includes("{{ states(") ? okk("G: il modello nel testo resta") : ko("G: testo pioggia");
  /1\/1|4 sull'app/.test(log.join(" ") + await f.evaluate(() => document.body.innerText)) ? okk("G: dice quante") : ko("G: niente riassunto");
  await foto(p, f, "section.an1p", "g-tutte-app");
  await p.screenshot({ path: `${dir}/g-tutte-app-pagina${tema}.png`, fullPage: true });
  await tasto("telegram");
  const C2 = await LSget(p, "mockMsgCfg"), D2 = await LSget(p, "mockMsgDati");
  const tutte = Object.keys(D1.copie).every(k => JSON.stringify(C2[D1.copie[k].id]) === JSON.stringify(D1.copie[k].prima));
  tutte && !Object.keys(D2.copie).length && D2.tutti.on === false ? okk("G: «Tutte su Telegram» rimette tutte identiche") : ko("G: non identiche");
  (await conta(f, '[data-act="anAmModo"][data-v="telegram"].act')) === 8 ? okk("G: tutte le righe su «Telegram»") : ko("G: righe telegram " + await conta(f, '[data-act="anAmModo"][data-v="telegram"].act'));
  await tasto("entrambi");
  const D3 = await LSget(p, "mockMsgDati");
  D3.tutti.on === true && (await conta(f, '[data-act="anAmModo"][data-v="entrambi"].act')) === 7 ? okk("G: «Tutte e due» = la copia della 0.8.40 (Altri escluso)") : ko("G: entrambi");
  /* scrittura che fallisce: la copia sparisce, niente a metà */
  await p.evaluate(() => localStorage.setItem("mockMsgRotto", "1"));
  await clic(p, f, CAN, "app", 1500);
  !(await LSget(p, "mockMsgDati")).copie[CAN] && (await modo(f, CAN)) === "entrambi" ? okk("G: Home Assistant rifiuta: nessuna copia, resta com'era") : ko("G: rotto");
  await p.close();
}

/* H) telefono, utente normale, Home: tutto come prima */
{
  const { p, f } = await apri({ mockApp: "1" }, { w: 390, h: 844 });
  await clic(p, f, CAN, "app", 1500);
  await f.click(`[data-msg="${CAN}"] [data-act="anAmApri"]`); await p.waitForTimeout(500);
  await p.screenshot({ path: `${dir}/h-telefono${tema}.png` });
  await foto(p, f, `[data-msg="${CAN}"]`, "h-riga-telefono");
  await p.close();
}
{
  const { p, f } = await apri({ mockApp: "1", mockNoAdmin: "1" }, { pagina: "impostazioni" });
  (await conta(f, '[data-id="messaggi"]')) === 0 ? okk("H: utente normale: niente tasto 📨") : ko("H: tasto per utente normale");
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1200);
  await p.close();
}
{
  const { p, f } = await apri({}, { pagina: "impostazioni" });
  (await conta(f, "section.an1")) === 0 ? okk("H: senza app niente scheda (come prima)") : ko("H: scheda senza app");
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1500);
  (await conta(f, "section.card")) > 2 ? okk("H: Home a posto") : ko("H: Home vuota");
  await p.close();
}
await b.close();
console.log(errori ? `\n${errori} controlli non passati` : "\nTutto a posto");
process.exit(errori ? 1 : 0);
