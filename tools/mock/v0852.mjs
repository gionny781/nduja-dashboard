// Prove della 0.8.52: 🔔 pagina «Notifiche» e 📨 «le sposto su 'Nduja?» / «le riporto su Telegram?».
// La parte con Home Assistant vero è tools/mock/ponte/test_messaggi_app.py. Qui la plancia col finto Home Assistant (esempio/messaggi.js).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0852.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0852";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ko = m => { errori++; console.log("❌", m); }, okk = m => console.log("✅", m);
const tema = process.env.L ? "-chiaro" : "";
async function apri(ls, { w = 1280, h = 1000, pagina = "notifiche" } = {}) {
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
const modo = (f, k) => f.evaluate(k => document.querySelector(`[data-msg="${k}"]`)?.dataset.modo, k);
const premi = async (p, f, sel, ms = 1500) => { await f.click(sel); await p.waitForTimeout(ms); };
const due = async (p, f, sel, ms) => { await premi(p, f, sel, 300); await premi(p, f, sel, ms); };
const gruppo = (f, k) => f.evaluate(k => [...document.querySelectorAll(`.an1b-${k} [data-msg]`)].map(x => x.dataset.msg.split(".")[1]).sort().join(","), k);
async function foto(p, f, sel, nome) {
  const el = await f.$(sel);
  if (!el) return ko("niente da fotografare per " + nome);
  await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await el.screenshot({ path: `${dir}/${nome}${tema}.png` });
}
const CAN = "automation.cancello_aperto_telegram", PANNI = "automation.panni_stesi_demo";
const SPOSTABILI = "buongiorno_meteo,cancello_aperto_telegram,lavatrice_finita_demo,panni_stesi_demo,pioggia_in_arrivo_demo";
const riga = (k, a, v) => `[data-msg="${k}"] [data-act="${a}"]` + (v ? `[data-v="${v}"]` : "");

/* 0) 👥 «A chi, di base» (0.8.55.1): la scelta vale per chi non ne ha una sua */
for (const w of [390, 1280]) {
  const ls = { mockApp: "1", mockMsgDati: JSON.stringify({ tutti: { on: true, persone: [], telefoni: [] }, voci: { [PANNI]: { on: true, persone: [], telefoni: [] } }, copie: {} }) };
  const { p, f } = await apri(ls, { w }), chi = k => testo(f, `[data-msg="${k}"] [data-act="anAmApri"]`), vale = (c, m, x) => c ? okk(`base ${w}: ${m}`) : ko(`base ${w}: ${m} ${x ?? ""}`);
  vale(/tutti i telefoni/.test(await testo(f, "[data-base]")), "parte da tutti i telefoni", await testo(f, "[data-base]"));
  await premi(p, f, '[data-base] [data-act="anAmApri"]', 500); const q = '[data-base] [data-act="anAmChi"][data-tipo="persone"]', P = await f.evaluate(q => [...document.querySelectorAll(q)].map(x => x.dataset.v), q);
  vale(P.length > 1, "si sceglie tra le persone", P); await premi(p, f, `${q}[data-v="${P[0]}"]`);
  vale((await LSget(p, "mockMsgDati")).tutti.persone.join() === P[0], "salvata"); await foto(p, f, "[data-base]", "base-" + w);
  const B = await chi(CAN), N = B.replace("👥", "").trim(); vale(!/tutti i telefoni/.test(B) && N, "chi non ha una scelta sua la segue", B); vale((await chi(PANNI)) === B, "anche chi aveva «copia» accesa senza nomi", await chi(PANNI));
  await premi(p, f, `[data-msg="${CAN}"] [data-act="anAmApri"]`, 500); await premi(p, f, `[data-msg="${CAN}"] [data-act="anAmChi"][data-v="${P[1]}"]`);
  vale((await LSget(p, "mockMsgDati")).voci[CAN].persone.join() === `${P[0]},${P[1]}`, "aggiungo una persona a un messaggio solo"); vale(/1 ha una scelta sua/.test(await testo(f, "[data-base]")), "lo dice in alto", await testo(f, "[data-base]"));
  vale((await LSget(p, "mockMsgDati")).tutti.persone.join() === P[0], "la base non cambia"); vale(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "niente scorrimento di lato"); await p.screenshot({ path: `${dir}/base-pagina-${w}${tema}.png` }); await p.close();
}

/* A) ⚙️ ha solo il tasto; la pagina ha le schede e la domanda */
for (const [w, h, nome] of [[1280, 1000, "desktop"], [390, 844, "telefono"]]) {
  const { p, f } = await apri({ mockApp: "1" }, { w, h, pagina: "impostazioni" });
  const alta = await f.evaluate(() => Math.round(document.querySelector("#im-notifiche").getBoundingClientRect().height));
  alta < 130 ? okk(`A ${nome}: in ⚙️ solo un tasto (${alta}px)`) : ko(`A ${nome}: scheda ancora lunga ${alta}px`);
  await f.click('#im-notifiche [data-act="go"][data-id="notifiche"]'); await p.waitForTimeout(1200);
  (await conta(f, '[data-act="anScheda"]')) === 5 ? okk(`A ${nome}: cinque schede`) : ko(`A ${nome}: schede ` + await conta(f, '[data-act="anScheda"]'));
  (await gruppo(f, "da")) === SPOSTABILI ? okk(`A ${nome}: propone solo quelle che si possono spostare`) : ko(`A ${nome}: ` + await gruppo(f, "da"));
  /Vuoi spostarle su 'Nduja\?/.test(await testo(f, ".an1b-da")) ? okk(`A ${nome}: chiede «vuoi spostarle?»`) : ko(`A ${nome}: niente domanda`);
  await p.screenshot({ path: `${dir}/a-${nome}${tema}.png` });
  await premi(p, f, '[data-act="anAmFermi"]', 500);
  const no = await testo(f, ".an1b-no");
  ["Menu e comandi del bot", "Mandano foto", "Annunci vocali", "Scritte a mano in YAML", "Script"].every(x => no.includes(x)) ? okk(`A ${nome}: le altre hanno il perché`) : ko(`A ${nome}: perché ` + no.slice(0, 300));
  (await conta(f, ".an1b-no .an1x")) === 6 && (await conta(f, ".an1b-da .an1x")) === 0 && /Questo meglio non toccare/.test(no) ? okk(`A ${nome}: «Questo meglio non toccare» sulle righe giuste`) : ko(`A ${nome}: etichette`);
  await f.evaluate(() => document.querySelector(".an1b-no").scrollIntoView()); await p.waitForTimeout(300);
  await p.screenshot({ path: `${dir}/a-fermi-${nome}${tema}.png` });
  for (const k of ["telefoni", "foto", "livelli", "silenzio"]) {
    await premi(p, f, `[data-act="anScheda"][data-v="${k}"]`, 900);
    (await testo(f, ".an1c1")).length > 60 ? okk(`A ${nome}: scheda ${k}`) : ko(`A ${nome}: scheda ${k} vuota`);
    (await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)) ? 0 : ko(`A ${nome}: ${k} scorre di lato`);
    await p.screenshot({ path: `${dir}/a-${k}-${nome}${tema}.png` });
  }
  await p.close();
}

/* B) una alla volta: sposta e riporta, identica */
{
  const { p, f } = await apri({ mockApp: "1" });
  await premi(p, f, riga(CAN, "anAmModo", "app"));
  const D1 = await LSget(p, "mockMsgDati"), C1 = await LSget(p, "mockMsgCfg");
  C1.msgdemo_cancello.actions[1].action === "nduja_dashboard.notifica_app" && (await gruppo(f, "su")) === "cancello_aperto_telegram" ? okk("B: spostata, ora è nel gruppo di 'Nduja") : ko("B: " + await gruppo(f, "su"));
  await foto(p, f, ".an1b-su", "b-spostata");
  await premi(p, f, riga(CAN, "anAmModo", "telegram"));
  const C2 = await LSget(p, "mockMsgCfg");
  JSON.stringify(C2.msgdemo_cancello) === JSON.stringify(D1.copie[CAN].prima) && (await gruppo(f, "su")) === "" && (await modo(f, CAN)) === "telegram" ? okk("B: riportata, identica a prima") : ko("B: ritorno");
  /* Alexa resta al suo posto */
  await premi(p, f, riga(PANNI, "anAmModo", "app"));
  const a = (await LSget(p, "mockMsgCfg")).msgdemo_panni.actions;
  a[0].action === "nduja_dashboard.notifica_app" && a[1].action === "notify.alexa_media_ovunque_demo" ? okk("B: il messaggio si sposta, Alexa continua a parlare") : ko("B: " + JSON.stringify(a));
  (await conta(f, ".an1mw")) === 0 ? okk("B: nessun avviso") : ko("B: avviso di troppo");
  await p.close();
}

/* C) il caso dei doppioni: «Tutti» della 0.8.40 acceso → «Spostale tutte» e poi «Riportale tutte» */
{
  const { p, f, log } = await apri({ mockApp: "1", mockMsgDati: JSON.stringify({ tutti: { on: true, persone: [], telefoni: [] }, voci: {}, copie: {} }) });
  /11 automazioni ti arrivano doppie/.test(await testo(f, ".an1md")) ? okk("C: dice quante arrivano doppie") : ko("C: doppie " + await testo(f, ".an1md"));
  await p.screenshot({ path: `${dir}/c-doppie${tema}.png` });
  await due(p, f, '[data-act="anAmTutte"][data-v="app"]', 5000);
  const D = await LSget(p, "mockMsgDati"), C = await LSget(p, "mockMsgCfg");
  Object.keys(D.copie).map(x => x.split(".")[1]).sort().join(",") === SPOSTABILI ? okk("C: spostate solo quelle giuste") : ko("C: " + Object.keys(D.copie));
  ["msgdemo_menu", "msgdemo_foto", "msgdemo_timer", "msgdemo_pile"].every(k => !log.some(x => x.startsWith("MSG CFG POST " + k))) && C.msgdemo_menu.actions[0].data.inline_keyboard ? okk("C: menu del bot, foto e Alexa mai toccati") : ko("C: toccate");
  D.tutti.on === false && (await conta(f, ".an1md")) === 0 ? okk("C: niente più doppioni") : ko("C: doppioni rimasti");
  await p.screenshot({ path: `${dir}/c-spostate${tema}.png` });
  await due(p, f, '[data-act="anAmTutte"][data-v="telegram"]', 5000);
  const D2 = await LSget(p, "mockMsgDati"), C2 = await LSget(p, "mockMsgCfg");
  Object.values(D.copie).every(c => JSON.stringify(C2[c.id]) === JSON.stringify(c.prima)) && !Object.keys(D2.copie).length && (await gruppo(f, "da")) === SPOSTABILI ? okk("C: riportate tutte, identiche") : ko("C: ritorno");
  await p.close();
}
{
  const { p, f } = await apri({ mockApp: "1", mockMsgDati: JSON.stringify({ tutti: { on: true, persone: [], telefoni: [] }, voci: {}, copie: {} }) });
  await due(p, f, '[data-act="anAmDoppie"]', 1200);
  (await LSget(p, "mockMsgDati")).tutti.on === false && (await gruppo(f, "da")) === SPOSTABILI && !(await LSget(p, "mockMsgCfg")) ? okk("C: «Togli i doppioni» spegne le copie senza toccare le automazioni") : ko("C: togli i doppioni");
  /* la ricerca limita «tutte» a quelle trovate */
  await f.fill("#msg1q", "pioggia"); await p.waitForTimeout(500);
  (await gruppo(f, "da")) === "panni_stesi_demo,pioggia_in_arrivo_demo" ? okk("C: ricerca") : ko("C: ricerca " + await gruppo(f, "da"));
  await due(p, f, '[data-act="anAmTutte"][data-v="app"]', 2500);
  Object.keys((await LSget(p, "mockMsgDati")).copie).length === 2 ? okk("C: con la ricerca sposta solo quelle trovate") : ko("C: ricerca e tutte");
  await p.close();
}

/* D) spostata con la 0.8.50 perdendo Alexa: «Sistema» rimette l'annuncio e lascia il messaggio su 'Nduja */
{
  const prima = { id: "msgdemo_panni", alias: "Panni stesi e pioggia", triggers: [{ trigger: "state", entity_id: "weather.casa_demo", to: "rainy" }], conditions: [],
    actions: [{ action: "telegram_bot.send_message", data: { message: "Piove" } }, { action: "notify.alexa_media_ovunque_demo", data: { message: "Piove", data: { type: "announce" } } }], mode: "single" };
  const app = { action: "nduja_dashboard.notifica_app", data: { testo: "Piove", titolo: "Panni stesi e pioggia", tipo: "messaggi" } }, dopo = { ...prima, actions: [app, app] };
  const { p, f } = await apri({ mockApp: "1", mockMsgDati: JSON.stringify({ tutti: { on: true, persone: [], telefoni: [] }, voci: {}, copie: { [PANNI]: { id: "msgdemo_panni", prima, dopo, azioni: ["telegram_bot.send_message", "notify.alexa_media_ovunque_demo"], quando: Date.now() / 1000, cambiata: false } } }) });
  await p.evaluate(d => { localStorage.setItem("mockMsgCfg", JSON.stringify({ msgdemo_panni: d })); }, dopo);
  /annuncio di Alexa/.test(await testo(f, `[data-msg="${PANNI}"]`)) ? okk("D: dice che si è perso l'annuncio") : ko("D: niente avviso");
  await foto(p, f, `[data-msg="${PANNI}"]`, "d-persa");
  await premi(p, f, riga(PANNI, "anAmSistema"), 2500);
  const a = (await LSget(p, "mockMsgCfg")).msgdemo_panni.actions;
  a.length === 2 && a[0].action === "nduja_dashboard.notifica_app" && a[1].action === "notify.alexa_media_ovunque_demo" && !(await conta(f, `[data-msg="${PANNI}"] .an1mw`)) ? okk("D: sistemata") : ko("D: " + JSON.stringify(a));
  await p.close();
}

/* D2) «Sistemale tutte» (0.8.53): il menu del bot torna com'era e resta su Telegram, l'altra si rimette con Alexa */
{
  const MENU = "automation.menu_bot_demo", app = m => ({ action: "nduja_dashboard.notifica_app", data: { testo: m, titolo: "x", tipo: "messaggi" } });
  const m1 = { id: "msgdemo_menu", alias: "Menu del bot", triggers: [{ trigger: "event", event_type: "telegram_command" }], actions: [{ action: "telegram_bot.send_message", data: { message: "Cosa?", inline_keyboard: ["Luci:/luci"] } }] };
  const p1 = { id: "msgdemo_panni", alias: "Panni", triggers: [], actions: [{ action: "telegram_bot.send_message", data: { message: "Piove" } }, { action: "notify.alexa_media_x", data: { message: "Piove" } }] };
  const m2 = { ...m1, actions: [app("Cosa?")] }, p2 = { ...p1, actions: [app("Piove"), app("Piove")] }, c = (id, prima, dopo) => ({ id, prima, dopo, azioni: ["telegram_bot.send_message"], quando: 1, cambiata: false });
  const { p, f } = await apri({ mockApp: "1", mockMsgCfg: JSON.stringify({ msgdemo_menu: m2, msgdemo_panni: p2 }), mockMsgDati: JSON.stringify({ tutti: { on: true, persone: [], telefoni: [] }, voci: {}, copie: { [MENU]: c("msgdemo_menu", m1, m2), [PANNI]: c("msgdemo_panni", p1, p2) } }) });
  /2 automazioni hanno perso qualcosa/.test(await testo(f, ".an1mp")) ? okk("D2: dice quante hanno perso qualcosa") : ko("D2: avviso " + await testo(f, ".an1mp"));
  await p.screenshot({ path: `${dir}/d2-persi${tema}.png` });
  await premi(p, f, '[data-act="anAmSistemaTutte"]', 3000);
  const C = await LSget(p, "mockMsgCfg"), D = await LSget(p, "mockMsgDati");
  JSON.stringify(C.msgdemo_menu) === JSON.stringify(m1) && !D.copie[MENU] && D.voci[MENU]?.on === false ? okk("D2: menu del bot rimesso identico, senza copia doppia") : ko("D2: menu " + JSON.stringify(D.voci));
  C.msgdemo_panni.actions[1].action === "notify.alexa_media_x" && C.msgdemo_panni.actions[0].action === "nduja_dashboard.notifica_app" && !(await conta(f, ".an1mp")) ? okk("D2: l'altra resta su 'Nduja con Alexa") : ko("D2: panni " + JSON.stringify(C.msgdemo_panni));
  await p.close();
}

/* E) rifiuto, cambiata a mano */
{
  const { p, f, log } = await apri({ mockApp: "1" });
  await p.evaluate(() => localStorage.setItem("mockMsgRotto", "1"));
  await premi(p, f, riga(CAN, "anAmModo", "app"));
  !(await LSget(p, "mockMsgDati"))?.copie?.[CAN] && (await modo(f, CAN)) === "telegram" ? okk("E: Home Assistant rifiuta: resta com'era") : ko("E: rifiuto");
  await p.evaluate(() => localStorage.removeItem("mockMsgRotto"));
  await premi(p, f, riga(CAN, "anAmModo", "app"));
  await p.evaluate(() => { const C = JSON.parse(localStorage.getItem("mockMsgCfg")); C.msgdemo_cancello.alias = "Mia"; localStorage.setItem("mockMsgCfg", JSON.stringify(C)); });
  const n = log.filter(x => /MSG CFG POST/.test(x)).length;
  await premi(p, f, riga(CAN, "anAmModo", "telegram"));
  log.filter(x => /MSG CFG POST/.test(x)).length === n && (await conta(f, ".an1mw")) === 1 ? okk("E: cambiata a mano: non sovrascrive e lo dice") : ko("E: sovrascritta");
  await due(p, f, riga(CAN, "anAmLascia"), 1200);
  !(await LSget(p, "mockMsgDati")).copie[CAN] ? okk("E: «Lascia com'è»") : ko("E: lascia");
  await p.close();
}

/* F) utente normale, senza app, vecchio indirizzo, menu */
{
  const { p, f } = await apri({ mockApp: "1", mockNoAdmin: "1" });
  (await conta(f, '[data-act="anScheda"]')) === 0 && (await conta(f, "[data-msg]")) === 0 && /Manda una prova/.test(await testo(f, ".an1c1")) ? okk("F: utente normale: solo i suoi telefoni") : ko("F: utente normale");
  await p.close();
}
{
  const { p, f } = await apri({ mockApp: "1" }, { pagina: "messaggi" });
  (await conta(f, ".an1b-da")) === 1 ? okk("F: #messaggi funziona ancora") : ko("F: #messaggi");
  await premi(p, f, '[data-act="anScheda"][data-v="telefoni"]', 900);
  /Manda una prova/.test(await testo(f, ".an1c1")) ? okk("F: da #messaggi si cambia scheda") : ko("F: cambio scheda");
  (await conta(f, 'nav [data-id="notifiche"], [data-act="go"][data-id="notifiche"]')) > 0 ? okk("F: 🔔 nel menu") : ko("F: non è nel menu");
  await p.close();
}
{
  const { p, f } = await apri({}, { pagina: "impostazioni" });
  (await conta(f, "#im-notifiche")) === 0 && (await conta(f, '[data-id="notifiche"]')) === 0 ? okk("F: senza app non cambia niente") : ko("F: senza app");
  await p.close();
}
await b.close();
console.log(errori ? `\n${errori} controlli non passati` : "\nTutto a posto");
process.exit(errori ? 1 : 0);
