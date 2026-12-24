// Prova della 0.8.46 sul finto Home Assistant: 🔊 «ha finito» annunciato sulle casse (#45), 📹 telecamere accese e spente dalla Sicurezza (#45).
// Senza scelte nuove non cambia niente: nessuna automazione nuova, nessuna scheda in più dove le telecamere non hanno un comando.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0846.mjs [cartella-per-le-schermate]  (L=1 tema chiaro)
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765, L = process.env.L ? "-chiaro" : "";
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
async function apri({ ls = {}, pagina = "home", w = 1280, h = 1000 } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  await p.route(/wikipedia|wikimedia/, r => r.abort());
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, !!process.env.L]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " "), sel);
const errori = log => log.filter(l => l.startsWith("PAGEERR"));
const corpo = l => JSON.parse(l.slice(l.indexOf("{")));
const ultima = (log, id) => { const X = log.filter(l => new RegExp(`^API POST .*${id}`).test(l)); return X.length ? corpo(X[X.length - 1]) : null; };
const layout = p => p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const clic = async (f, p, sel, ms = 700) => { await f.click(sel); await p.waitForTimeout(ms); };
const svc = p => p.evaluate(() => (window.mockSvc || []).map(x => JSON.stringify(x)));

/* 1) 🔊 «ha finito» sulle casse */
for (const [w, h, nome] of [[1280, 1000, "finito-alexa"], [390, 844, "finito-alexa-tel"]]) {
  const { p, f, log } = await apri({ pagina: "elettrodomestici", w, h });
  ok(!log.some(l => /^API POST .*nduja_annuncio_finito/.test(l)), `${nome}: senza la spunta nessuna automazione nuova`);
  await clic(f, p, '[data-act="edToggle"]', 900);
  await clic(f, p, '[data-act="apEdit"]');
  const sch = await testo(f, "#sheet");
  ok(/Annuncia «ha finito» anche sulle casse/.test(sch), `${nome}: in ✏️ la spunta «Annuncia «ha finito» anche sulle casse»`);
  await f.check('[data-chg="apVoce"]'); await p.waitForTimeout(500);
  const sch2 = await testo(f, "#sheet");
  ok(/Solo se c'è qualcuno in casa/.test(sch2) && /Provalo adesso/.test(sch2) && /Solo di giorno/.test(sch2), `${nome}: casse, «solo se c'è qualcuno», «Provalo adesso», solo di giorno`);
  await f.evaluate(() => document.querySelector('[data-chg="apVoce"]').scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  if (DIR) await p.screenshot({ path: `${DIR}/${nome}${L}.png` });
  await clic(f, p, '[data-act="apVoceProva"]', 900);
  ok(log.some(l => /ha finito/.test(l)) || (await svc(p)).some(x => /ha finito|is done/.test(x)), `${nome}: «Provalo adesso» fa dire «… ha finito»`);
  await clic(f, p, '[data-act="apSave"]', 2500);
  const lay = await layout(p), ap = (lay.appliances || [])[0];
  ok(ap?.voce?.on === true && ap.voce.a?.length >= 1, `${nome}: scelta salvata nell'elettrodomestico (${JSON.stringify(ap?.voce)})`);
  const a = ultima(log, "nduja_annuncio_finito");
  ok(!!a, `${nome}: automazione «'Nduja · annuncio · elettrodomestico finito» scritta`);
  if (a) {
    const tr = a.triggers[0], ramo = a.actions[0].choose[0];
    ok(tr.trigger === "numeric_state" && tr.entity_id === ap.power && tr.below === (ap.fineW || 5) && tr.for.minutes === (ap.fineMin || 3), `${nome}: trigger sulla potenza con le soglie dell'elettrodomestico`);
    ok(a.conditions[0].condition === "time" && a.conditions[0].after && a.conditions[0].before, `${nome}: solo di giorno (${a.conditions[0].after}–${a.conditions[0].before})`);
    ok(ramo.conditions.some(c => c.entity_id === "zone.home") && ramo.conditions.some(c => /from_state/.test(c.value_template || "")), `${nome}: solo se lavorava davvero e c'è qualcuno in casa`);
    ok(ramo.sequence.some(x => /alexa_media|tts\.speak/.test(x.action || "")), `${nome}: lo dice alle casse (${ramo.sequence.map(x => x.action || x.condition).join(", ")})`);
    ok(ramo.sequence.some(x => x.data?.tipo === "elettro_voce") || !ramo.sequence.some(x => x.action === "nduja_dashboard.avviso_nuovo"), `${nome}: «un avviso sola volta» con le sue chiavi (elettro_voce)`);
  }
  /* togliendo la spunta l'automazione sparisce */
  await clic(f, p, '[data-act="apEdit"]');
  await f.uncheck('[data-chg="apVoce"]'); await p.waitForTimeout(300);
  await clic(f, p, '[data-act="apSave"]', 2500);
  ok(log.some(l => /^API DELETE .*nduja_annuncio_finito/.test(l)), `${nome}: senza spunta l'automazione si cancella`);
  ok(!errori(log).length, `${nome}: nessun errore`);
  await p.close();
}

/* 2) 📹 telecamere accese e spente */
for (const [w, h, nome] of [[1280, 1000, "telecamere-onoff"], [390, 844, "telecamere-onoff-tel"]]) {
  const { p, f, log } = await apri({ pagina: "sicurezza", w, h });
  const card = await testo(f, "#main");
  ok(/Telecamere accese e spente/.test(card), `${nome}: la scheda «📹 Telecamere accese e spente»`);
  ok(/Arlo Cancello/.test(card) && /Privacy/.test(card), `${nome}: Arlo con il suo interruttore privacy trovato da solo`);
  const sezT = await testo(f, "section:has([data-act=coCam])");
  ok(!/Soggiorno|Garage|Cortile/.test(sezT), `${nome}: le telecamere senza comando non compaiono`);
  ok((sezT.match(/Citofono cancello/g) || []).length === 2 && !/Ultima istantanea/.test(sezT), `${nome}: due telecamere dello stesso dispositivo con lo stesso comando compaiono una volta sola`);
  const sez = await f.$("section:has([data-act=coCam])");
  if (DIR && sez) { await sez.scrollIntoViewIfNeeded(); await sez.screenshot({ path: `${DIR}/${nome}${L}.png` }); }
  /* spegni con doppio tocco: privacy accesa */
  const sel = '[data-act="coCam"][data-id="camera.arlo_cancello"]';
  await clic(f, p, sel, 300);
  ok(!(await svc(p)).some(x => /arlo_cancello_privacy/.test(x)), `${nome}: un tocco solo non spegne`);
  await clic(f, p, sel, 1000);
  ok((await svc(p)).some(x => /turn_on/.test(x) && /arlo_cancello_privacy/.test(x)), `${nome}: doppio tocco → privacy accesa (telecamera spenta)`);
  ok(/spenta/.test(await testo(f, "section:has([data-act=coCam])")), `${nome}: la scheda dice «spenta»`);
  /* tutte insieme */
  const gr = await f.$('[data-act="coGr"][data-v="1"]');
  if (gr) { await gr.click(); await p.waitForTimeout(1000); }
  ok((await svc(p)).some(x => /turn_off/.test(x) && /arlo_cancello_privacy/.test(x)), `${nome}: «Accendi tutte» riaccende`);
  /* ⚙️: comando scelto a mano e «al contrario» */
  await clic(f, p, 'section:has([data-act=coCam]) [data-act="siCfg"]');
  ok(/Accendere e spegnere le telecamere/.test(await testo(f, "#sheet")), `${nome}: in ⚙️ la sezione per scegliere i comandi`);
  ok(!errori(log).length, `${nome}: nessun errore`);
  await p.close();
}

/* 3) senza comandi: niente scheda (tolgo gli interruttori finti) */
{
  const tolti = { "switch.arlo_cancello_privacy": null, "switch.arlo_cancello_rilevamento_movimento": null };
  const { p, f, log } = await apri({ pagina: "sicurezza", ls: { mockEnt: JSON.stringify(tolti), mockNoCitofono: "1" } });
  ok(!/Telecamere accese e spente/.test(await testo(f, "#main")), "senza interruttori: la scheda non c'è (tutto come prima)");
  ok(!errori(log).length, "senza interruttori: nessun errore");
  await p.close();
}
await b.close();
console.log(fallite ? `✗ ${fallite} prove fallite` : "✓ tutto bene");
process.exit(fallite ? 1 : 0);
