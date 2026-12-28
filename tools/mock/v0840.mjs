// Prove della 0.8.40: 📨 messaggi delle automazioni anche sull'app (⚙️ → 🔔 Notifiche sull'iPhone) e 🧹 avvisi cancellati uno o tutti.
// ⚠️ Dalla 0.8.50 l'elenco non sta più in ⚙️ ma nella pagina «Messaggi delle automazioni»: le prove della plancia sono in v0850.mjs (qui la parte A non vale più).
// La parte che ascolta le automazioni e manda al ponte è in Python: tools/mock/ponte/test_messaggi.py. Qui la plancia.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0840.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0840";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ko = m => { errori++; console.log("❌", m); }, okk = m => console.log("✅", m);
const tema = process.env.L ? "-chiaro" : "";
async function apri(ls, { w = 1280, h = 1000, pagina = "impostazioni", touch = false } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch });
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
async function foto(p, f, sel, nome) {
  const el = await f.$(sel);
  if (!el) return ko("niente da fotografare per " + nome);
  await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await el.screenshot({ path: `${dir}/${nome}${tema}.png` });
}

/* A) amministratore con due telefoni: la sezione 📨, tutto spento di base */
for (const [w, h, nome] of [[1280, 1000, "desktop"], [390, 844, "telefono"]]) {
  const { p, f, log } = await apri({ mockApp: "1" }, { w, h });
  const t = await testo(f, "section.an1");
  /Messaggi delle tue automazioni/.test(t) ? okk(`A ${nome}: sezione 📨`) : ko(`A ${nome}: manca la sezione`);
  /Cancello aperto \(Telegram\)/.test(t) && /Avviso a tutti/.test(t) && /Altri messaggi/.test(t) ? okk(`A ${nome}: automazioni, script e «Altri»`) : ko(`A ${nome}: elenco ` + t.slice(0, 300));
  /Telegram/.test(t) && /app di Home Assistant/.test(t) ? okk(`A ${nome}: azioni con nomi semplici`) : ko(`A ${nome}: nomi delle azioni`);
  (await conta(f, '[data-act="anAmOn"].on')) === 0 ? okk(`A ${nome}: tutto spento di base`) : ko(`A ${nome}: qualcosa è acceso di base`);
  const sw = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  sw ? okk(`A ${nome}: niente scorrimento orizzontale`) : ko(`A ${nome}: la pagina scorre di lato`);
  await foto(p, f, "section.an1", `a-messaggi-spenti-${nome}`);
  if (nome === "desktop" || nome === "telefono") {
    await f.click('[data-act="anAmOn"][data-k="automation.cancello_aperto_telegram"]'); await p.waitForTimeout(700);
    log.some(x => /MESSAGGI SCELTE.*cancello_aperto_telegram.*"on":true/.test(x)) ? okk(`A ${nome}: acceso per un'automazione`) : ko(`A ${nome}: non salvato ` + log.filter(x => /MESSAGGI/.test(x)));
    (await conta(f, '[data-act="anAmOn"][data-k="automation.cancello_aperto_telegram"].on')) === 1 ? okk(`A ${nome}: interruttore acceso`) : ko(`A ${nome}: interruttore`);
    await f.click('[data-act="anAmApri"][data-k="automation.cancello_aperto_telegram"]'); await p.waitForTimeout(400);
    (await conta(f, '[data-act="anAmChi"][data-k="automation.cancello_aperto_telegram"]')) >= 2 ? okk(`A ${nome}: «a chi» si apre`) : ko(`A ${nome}: «a chi» non si apre`);
    await f.click('[data-act="anAmChi"][data-k="automation.cancello_aperto_telegram"][data-tipo="telefoni"]'); await p.waitForTimeout(700);
    log.some(x => /MESSAGGI SCELTE.*"telefoni":\["a1b2c3d4e5f6"\]/.test(x)) ? okk(`A ${nome}: a un telefono solo`) : ko(`A ${nome}: telefono non salvato`);
    /iPhone di Mario/.test(await testo(f, '[data-act="anAmApri"][data-k="automation.cancello_aperto_telegram"]')) ? okk(`A ${nome}: il pulsante dice a chi`) : ko(`A ${nome}: pulsante a chi`);
    await f.click('[data-act="anAmOn"][data-k="tutti"]'); await p.waitForTimeout(700);
    (await conta(f, '[data-act="anAmOn"].on')) >= 4 ? okk(`A ${nome}: «Tutti» accende l'elenco`) : ko(`A ${nome}: tutti ` + await conta(f, '[data-act="anAmOn"].on'));
    (await conta(f, '[data-act="anAmOn"][data-k="altri"].on')) === 0 ? okk(`A ${nome}: «Altri» resta spento`) : ko(`A ${nome}: altri acceso`);
    await foto(p, f, "section.an1", `a-messaggi-accesi-${nome}`);
  }
  await p.close();
}
/* B) utente normale: niente sezione 📨; Home Assistant non riavviato; nessuna automazione */
{
  const { p, f } = await apri({ mockApp: "1", mockNoAdmin: "1" });
  /Messaggi delle tue automazioni/.test(await testo(f, "section.an1")) ? ko("B: un utente normale vede la sezione") : okk("B: solo amministratori");
  await p.close();
}
{
  const { p, f } = await apri({ mockApp: "1", mockMsg: "riavvia" });
  /Riavvia Home Assistant.*0\.8\.40/.test(await testo(f, "section.an1")) ? okk("B: «riavvia Home Assistant»") : ko("B: manca «riavvia»");
  await p.close();
}
{
  const { p, f } = await apri({ mockApp: "1", mockMsg: "vuoto" });
  /Non ho trovato automazioni/.test(await testo(f, "section.an1")) ? okk("B: nessuna automazione con messaggi") : ko("B: vuoto");
  await p.close();
}
{
  const { p, f } = await apri({});
  (await conta(f, "section.an1")) === 0 ? okk("B: senza app nessuna scheda (non cambia niente)") : ko("B: scheda presente senza app");
  await p.close();
}

/* C) 🧹 avvisi della Home: cancella tutti (con conferma) e uno alla volta, anche trascinando */
const avv = f => f.evaluate(() => [...document.querySelectorAll(".av3")].length);
for (const [w, h, nome, touch] of [[1280, 1000, "desktop", false], [390, 844, "telefono", true]]) {
  const { p, f } = await apri({}, { w, h, pagina: "home", touch });
  const n0 = await avv(f);
  n0 >= 2 ? okk(`C ${nome}: ${n0} avvisi finti`) : ko(`C ${nome}: pochi avvisi (${n0})`);
  (await conta(f, '[data-act="avTutti"]')) === 1 ? okk(`C ${nome}: «Cancella tutti» c'è`) : ko(`C ${nome}: manca «Cancella tutti»`);
  const card = await f.$('.av3'); const sez = card ? await card.evaluateHandle(e => e.closest("section,.card")) : null;
  if (sez) { await sez.asElement().scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await sez.asElement().screenshot({ path: `${dir}/c-avvisi-${nome}${tema}.png` }); }
  // uno alla volta: ✕ o trascinando
  if (touch) {
    const r = await (await f.$(".av3[data-sw]")).boundingBox(), fr = await (await p.$("iframe")).boundingBox();
    const y = fr.y + r.y + r.height / 2, x0 = fr.x + r.x + r.width * .3;
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= 10; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + i * 22, y }] }); await p.waitForTimeout(16); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(600);
    (await avv(f)) === n0 - 1 ? okk(`C ${nome}: trascinato di lato, cancellato`) : ko(`C ${nome}: trascinare non cancella (${await avv(f)} su ${n0})`);
    (await f.evaluate(() => location.hash)) === "#home" ? okk(`C ${nome}: trascinare non apre l'avviso né cambia pagina`) : ko(`C ${nome}: pagina cambiata ` + await f.evaluate(() => location.hash));
  } else {
    await f.click(".av3 .x3"); await p.waitForTimeout(400);
    (await avv(f)) === n0 - 1 ? okk(`C ${nome}: ✕ ne cancella uno`) : ko(`C ${nome}: ✕`);
  }
  const n1 = await avv(f), urg = await conta(f, '.av3[data-sw^="al:"], .av3[data-sw^="pe:"]');
  await f.click('[data-act="avTutti"]'); await p.waitForTimeout(300);
  (await avv(f)) === n1 ? okk(`C ${nome}: chiede conferma prima`) : ko(`C ${nome}: niente conferma`);
  /Tocca ancora/.test(await testo(f, '[data-act="avTutti"]')) ? okk(`C ${nome}: «Tocca ancora»`) : ko(`C ${nome}: testo della conferma`);
  if (sez) await sez.asElement().screenshot({ path: `${dir}/c-conferma-${nome}${tema}.png` });
  await f.click('[data-act="avTutti"]'); await p.waitForTimeout(500);
  (await avv(f)) === urg ? okk(`C ${nome}: cancellati tutti (restano ${urg} allarmi/pericoli)`) : ko(`C ${nome}: dopo «tutti» restano ${await avv(f)}`);
  await p.close();
}
/* D) regole: «Uno alla volta» / «Tutti insieme» */
{
  const { p, f, log } = await apri({}, { pagina: "home" });
  await f.click('[data-act="avRegole"]'); await p.waitForTimeout(500);
  (await conta(f, '[data-act="avrC"]')) === 3 ? okk("D: scelta «Come si cancellano» in ⚙️") : ko("D: manca la scelta");
  (await conta(f, '[data-act="avrC"][data-v="entrambi"].act')) === 1 ? okk("D: di base «Tutti e due»") : ko("D: base");
  await foto(p, f, ".sheet.open", "d-regole");
  await f.click('[data-act="avrC"][data-v="tutti"]'); await f.click('[data-act="avrSave"]'); await p.waitForTimeout(800);
  (await conta(f, ".av3 .x3")) === (await conta(f, '.av3 [data-k^="al:"], .av3 [data-k^="pe:"]')) && (await conta(f, '[data-act="avTutti"]')) === 1 ? okk("D: «Tutti insieme»: niente ✕ (tranne allarmi/pericoli)") : ko("D: tutti insieme");
  await f.click('[data-act="avRegole"]'); await p.waitForTimeout(500);
  await f.click('[data-act="avrC"][data-v="uno"]'); await f.click('[data-act="avrSave"]'); await p.waitForTimeout(800);
  (await conta(f, '[data-act="avTutti"]')) === 0 && (await conta(f, ".av3 .x3")) > 0 ? okk("D: «Uno alla volta»: niente «Cancella tutti»") : ko("D: uno alla volta");
  await p.close();
}
/* E) le altre pagine vanno ancora */
for (const pg of ["home", "impostazioni", "auto", "sicurezza", "elettrodomestici"]) {
  const { p, f } = await apri({ mockApp: "1" }, { pagina: pg });
  (await conta(f, ".card, section")) > 0 ? okk(`E: ${pg} si apre`) : ko(`E: ${pg} vuota`);
  await p.close();
}
await b.close();
console.log(errori ? `\n${errori} problemi` : "\nTutto a posto");
process.exit(errori ? 1 : 0);
