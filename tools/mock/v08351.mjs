// Prove della 0.8.35.1: ⏱️ attività in corso (Live Activity) nella pagina 🔔 Notifiche → 📱 Telefoni (dalla 0.8.52; prima in ⚙️).
// La parte che decide e manda al ponte è in Python: tools/mock/ponte/test_attivita.py. Qui la plancia: elenco, tipi, acceso/spento per telefono.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v08351.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v08351";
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
  if (pagina === "notifiche" && await f.$('[data-act="anScheda"][data-v="telefoni"]')) { await f.click('[data-act="anScheda"][data-v="telefoni"]'); await p.waitForTimeout(700); }
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => [...document.querySelectorAll(s)].map(x => x.textContent.replace(/\s+/g, " ").trim()).join(" | "), sel);
const conta = (f, sel) => f.evaluate(s => document.querySelectorAll(s).length, sel);
async function foto(p, f, nome) {
  const el = await f.$("section.an1");
  if (!el) return ko("niente scheda per " + nome);
  await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await el.screenshot({ path: `${dir}/${nome}${tema}.png` });
}

/* A) amministratore, un telefono con l'app 0.13.0 e uno più vecchio */
for (const [w, h, nome] of [[1280, 1000, "desktop"], [390, 844, "telefono"]]) {
  const { p, f, log } = await apri({ mockApp: "1" }, { w, h });
  const t = await testo(f, "section.an1");
  /Attività in corso/.test(t) ? okk(`A ${nome}: sezione ⏱️ Attività in corso`) : ko(`A ${nome}: manca la sezione`);
  /Lavatrice/.test(t) && /In carica · Auto Demo/.test(t) ? okk(`A ${nome}: attività di adesso`) : ko(`A ${nome}: attività di adesso ` + t.slice(0, 200));
  /serve l'app 0\.13\.0/.test(t) ? okk(`A ${nome}: l'iPad vecchio dice che serve la 0.13.0`) : ko(`A ${nome}: manca «serve l'app 0.13.0»`);
  (await conta(f, '[data-act="anAttTipo"]')) === 4 ? okk(`A ${nome}: 4 tipi da scegliere`) : ko(`A ${nome}: tipi ` + await conta(f, '[data-act="anAttTipo"]'));
  /più di 10 minuti/.test(t) ? okk(`A ${nome}: soglia del garage dagli avvisi`) : ko(`A ${nome}: soglia del garage`);
  const sw = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  sw ? okk(`A ${nome}: niente scorrimento orizzontale`) : ko(`A ${nome}: la pagina scorre di lato`);
  await foto(p, f, `a-attivita-${nome}`);
  if (nome === "desktop") {
    await f.click('[data-act="anAttTipo"][data-k="garage"]'); await p.waitForTimeout(800);
    log.some(x => /ATTIVITA SCELTE.*"tipi_off":\["garage"\]/.test(x)) ? okk("A: garage spento per tutti") : ko("A: tipi non salvati " + log.filter(x => /ATTIVITA/.test(x)));
    (await conta(f, '[data-act="anAttTipo"][data-k="garage"].on')) === 0 ? okk("A: casella del garage spenta") : ko("A: casella ancora accesa");
    await f.click('[data-act="anAttTel"]'); await p.waitForTimeout(800);
    log.some(x => /ATTIVITA SCELTE.*"telefono":"a1b2c3d4e5f6","on":false/.test(x)) ? okk("A: attività spente per l'iPhone") : ko("A: telefono non salvato");
    /spente per questo telefono/.test(await testo(f, "section.an1")) ? okk("A: la riga del telefono dice «spente»") : ko("A: riga del telefono");
    await foto(p, f, "a-attivita-spente");
  }
  await p.close();
}

/* B) utente normale: vede il suo telefono e le attività, non i tipi della casa */
{
  const { p, f } = await apri({ mockApp: "1", mockNoAdmin: "1" });
  (await conta(f, '[data-act="anAttTipo"]')) === 0 ? okk("B: niente tipi della casa per chi non è amministratore") : ko("B: tipi visibili");
  /Attività in corso/.test(await testo(f, "section.an1")) ? ok0() : ko("B: niente sezione");
  function ok0() { okk("B: vede la sezione"); }
  await foto(p, f, "b-utente");
  await p.close();
}

/* C) nessun telefono con la 0.13.0: solo la riga «come averla»; niente in corso */
{
  const D = { silenzio: { on: false, da: "23:00", a: "07:00" }, telefoni: [{ id: "0f9e8d7c6b5a", nome: "iPad di Anna", modello: "iPad", versione: "0.11.0", ambiente: "production", u: "u1", utente: "Anna Demo",
    creato: new Date().toISOString(), visto: new Date().toISOString(), attivita: null }] };
  const { p, f } = await apri({ mockApp: "1", mockAppDati: JSON.stringify(D) });
  const t = await testo(f, "section.an1");
  /Aggiorna l'app e riaprila/.test(t) && !(await conta(f, '[data-act="anAttTipo"]')) ? okk("C: senza app 0.13.0 solo «come averla»") : ko("C: " + t.slice(0, 200));
  await foto(p, f, "c-senza-0130");
  await p.close();
}
{
  const { p, f } = await apri({ mockApp: "1", mockAttivita: "vuoto" });
  /non c'è niente in corso/.test(await testo(f, "section.an1")) ? okk("C: «niente in corso»") : ko("C: niente in corso");
  await p.close();
}
/* D) senza app: la scheda non c'è (come prima) */
{
  const { p, f } = await apri({});
  (await conta(f, "section.an1")) === 0 ? okk("D: senza app nessuna scheda (non cambia niente)") : ko("D: scheda presente senza app");
  await p.close();
}
/* E) le altre pagine vanno ancora */
for (const pg of ["home", "elettrodomestici", "auto", "sicurezza", "stampante3d"]) {
  const { p, f } = await apri({ mockApp: "1" }, { pagina: pg });
  (await conta(f, ".card, section")) > 0 ? okk(`E: ${pg} si apre`) : ko(`E: ${pg} vuota`);
  if (pg === "home") await p.screenshot({ path: `${dir}/e-home${tema}.png` });
  await p.close();
}
await b.close();
console.log(errori ? `\n${errori} problemi` : "\nTutto a posto");
process.exit(errori ? 1 : 0);
