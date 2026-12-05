// Prova del cronotermostato (0.8.10, #1) sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/crono.mjs [cartella-per-le-schermate]
// 1) Programma settimanale di 'Nduja su climate.termostato_corridoio: accensione, griglia dipinta col mouse, fascia scritta a mano,
//    copia di un giorno, modello pronto, temperature, presenza, salvataggio → automazione «'Nduja · programma · …» (scritta anche in
//    /tmp/nduja-crono-cfg.json per tools/mock/crono_ha.py), temperatura applicata subito, vacanza, «fino alle…», spegnimento (automazione tolta).
// 2) Smarther con Netatmo: programmi, preimpostazioni, «fino a…», «torna al programma», avviso se si usano tutti e due i programmi,
//    scheda grande del termostato e ritorno.
// 3) Chi non è amministratore vede il programma ma non lo cambia. 4) Schermate: telefono e tablet, tema scuro e chiaro.
// L'ora è ferma a lunedì 7 dicembre 2026 alle 18:40 (ORA per cambiarla).
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765, ORA = process.env.ORA || "2026-12-07T18:40:00";
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const T = "climate.termostato_corridoio", NT = "climate.smarther_cucina", AID = "nduja_crono_termostato_corridoio";

async function apri({ ls = {}, lay = null, w = 1280, h = 1000, chiaro = false } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  await p.clock.setFixedTime(new Date(ORA));
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, lay, chiaro]) => { localStorage.clear(); if (lay) localStorage.setItem("mockLayout", lay); if (chiaro) localStorage.setItem("nduja_theme", "light");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, lay ? JSON.stringify(lay) : "", chiaro]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(() => location.hash = "clima"); await p.waitForTimeout(2200);
  return { p, f, log };
}
const posts = log => log.filter(l => /^API (POST|DELETE) \/api\/config\/automation\/config\//.test(l)).map(l => { const m = /^API (POST|DELETE) \/api\/config\/automation\/config\/([\w-]+) ?(.*)$/.exec(l); return { metodo: m[1], id: m[2], cfg: m[3] ? JSON.parse(m[3]) : null }; });
const svc = p => p.evaluate(() => window.mockSvc || []);
const foglio = f => f.evaluate(() => document.querySelector("#sheet")?.innerText || "");
const layout = p => p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const clic = async (f, sel, ms = 500) => { const l = f.locator(sel).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await l.click(); await f.page().waitForTimeout(ms); };
const giorno = (f, g) => f.evaluate(g => [...document.querySelectorAll(`.cr1bar[data-g="${g}"] i`)].map(i => i.className.slice(2)).join(""), g);
const shot = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: true }); };
/** trascina il mouse sulle mezz'ore da..a di un giorno */
async function dipingi(p, f, g, da, a) {
  const c = f.locator(`.cr1bar[data-g="${g}"] i[data-s="${da}"]`); await c.scrollIntoViewIfNeeded();
  const b1 = await c.boundingBox(), b2 = await f.locator(`.cr1bar[data-g="${g}"] i[data-s="${a}"]`).boundingBox();
  await p.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2); await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b1.x + b1.width / 2 + (b2.x - b1.x) * i / 8, b1.y + b1.height / 2, { steps: 2 });
  await p.mouse.up(); await p.waitForTimeout(400);
}
const LAV = "n".repeat(13) + "ccc" + "e".repeat(19) + "c".repeat(10) + "n".repeat(3);
const WE = "n".repeat(16) + "c".repeat(30) + "nn";

/* ---------- 1) programma settimanale di 'Nduja ---------- */
let cfgHA = null;
{
  const { p, f, log } = await apri();
  ok(await f.locator(`[data-act="crApri"][data-id="${T}"]`).count() === 1, "nella pagina Clima l'amministratore vede «📅 Programma settimanale» sul termostato");
  await clic(f, `[data-act="crApri"][data-id="${T}"]`);
  let tx = await foglio(f);
  ok(/Usa il programma di 'Nduja/.test(tx) && /Comfort/.test(tx) && /Eco/.test(tx) && /Notte/.test(tx), "il foglio ha l'interruttore e i tre livelli");
  ok(!/Vacanza/i.test(tx), "senza programma acceso niente eccezioni");
  ok(await giorno(f, 0) === LAV && await giorno(f, 5) === WE, "programma di partenza: lavoro dal lunedì al venerdì, weekend sabato e domenica");
  ok(await f.locator(".cr1r.sel .cr1d").innerText() === "Lun", "giorno scelto: oggi (lunedì)");
  await clic(f, '[data-act="crOn"]');
  ok(/Salva e accendi/.test(await foglio(f)), "acceso ma non ancora salvato: «Salva e accendi»");
  ok(posts(log).length === 0, "niente scritto in Home Assistant prima di salvare");
  await clic(f, '[data-act="crPenn"][data-v="e"]');
  await dipingi(p, f, 0, 36, 39);
  ok(await giorno(f, 0) === LAV.slice(0, 36) + "eeee" + LAV.slice(40), "trascinando sul lunedì 18:00–20:00 diventa Eco");
  await clic(f, '[data-act="crGiorno"][data-v="2"]');
  await f.selectOption('[data-chg="crDa"]', "26"); await p.waitForTimeout(300);
  await f.selectOption('[data-chg="crA"]', "30"); await p.waitForTimeout(300);
  await clic(f, '[data-act="crLv"][data-v="n"]'); await clic(f, '[data-act="crFascia"]');
  ok((await giorno(f, 2)).slice(26, 30) === "nnnn" && /13:00 – 15:00\s*🌙 Notte/.test(await foglio(f)), "fascia a mano: mercoledì 13:00–15:00 Notte, con l'elenco degli orari");
  await clic(f, '[data-act="crGiorno"][data-v="0"]'); await clic(f, '[data-act="crCopia"][data-v="0,1,2,3,4"]');
  const lun = await giorno(f, 0);
  ok([1, 2, 3, 4].every(async g => true) && (await Promise.all([1, 2, 3, 4].map(g => giorno(f, g)))).every(s => s === lun), "«Copia lunedì su lun–ven»: martedì–venerdì come lunedì");
  await clic(f, '[data-act="crModello"][data-v="casa"]');
  ok((await giorno(f, 3)) === "n".repeat(13) + "c".repeat(32) + "nnn", "modello «Casa tutto il giorno» su tutti i giorni");
  await clic(f, '[data-act="toastAz"]');
  ok((await giorno(f, 3)) === lun, "«Annulla» del modello torna come prima");
  await clic(f, '[data-act="crModello"][data-v="weekend"]'); await f.evaluate(() => document.querySelector('[data-act="toastAz"]')?.remove());
  await clic(f, '[data-act="crLiv"][data-v="c"][data-d="1"]');
  ok(/21,5°/.test(await f.locator(".cr1l.l-c").innerText()), "Comfort a 21,5° (passo del termostato)");
  await clic(f, '[data-act="crPres"]');
  await clic(f, '[data-act="crSalva"]', 1500);
  const P = posts(log).filter(x => x.id === AID);
  ok(P.length === 1 && P[0].metodo === "POST", "salvando la plancia crea l'automazione " + AID);
  const A = cfgHA = P[0]?.cfg || {};
  ok(A.alias === "'Nduja · programma · Termostato corridoio", "nome dell'automazione: «'Nduja · programma · Termostato corridoio»");
  const at = A.triggers?.find(x => x.trigger === "time")?.at || [];
  ok(["06:30:00", "08:00:00", "17:30:00", "18:00:00", "20:00:00", "22:30:00", "23:00:00"].every(x => at.includes(x)) && !at.includes("00:00:00"), "orari dei cambi di fascia come trigger (" + at.join(", ") + ")");
  ok(A.triggers?.some(x => x.trigger === "homeassistant") && A.triggers?.some(x => x.trigger === "state" && x.entity_id === T && x.from === "off") && A.triggers?.some(x => x.entity_id === "zone.home"), "riparte all'avvio, quando il termostato si riaccende e quando cambia chi è in casa");
  const V = A.actions?.[0]?.variables || {};
  ok(JSON.stringify(V.prog?.[0]) === JSON.stringify([[0, "n"], [390, "c"], [480, "e"], [1050, "c"], [1080, "e"], [1200, "c"], [1350, "n"]]), "lunedì nell'automazione: " + JSON.stringify(V.prog?.[0]));
  ok(V.temp?.c === 21.5 && V.temp?.e === 18 && V.temp?.n === 17 && V.pres === true, "temperature e presenza nell'automazione");
  ok(A.actions?.some(x => x.action === "climate.set_temperature" && x.target?.entity_id === T), "imposta la temperatura con climate.set_temperature");
  const L = await layout(p);
  ok(L.crono?.[T]?.on === true && L.crono[T].g?.length === 7 && L.crono[T].firma && L.crono[T].lingua === "it", "scelte salvate per tutta la casa (LAYOUT.crono) con l'impronta");
  ok((await svc(p)).some(s => s.startsWith("climate.set_temperature") && s.includes('"temperature":18') && s.includes(T)), "applicato subito: lunedì 18:40 è Eco, 18°");
  tx = await foglio(f);
  ok(/Salvato e attivo/.test(tx) && /🍃 Eco 18° · alle 20:00 ☀️ 21,5°/.test(tx), "«adesso Eco 18° · alle 20:00 Comfort 21,5°»");
  ok(/Vacanza/i.test(tx) && /Fino alle/i.test(tx), "con il programma acceso compaiono le eccezioni");
  await shot(p, "1-foglio-pc");
  /* vacanza */
  await f.fill('[data-chg="crVacDa"]', "2026-12-20T08:00"); await f.dispatchEvent('[data-chg="crVacDa"]', "change");
  await f.fill('[data-chg="crVacA"]', "2026-12-27T18:00"); await f.dispatchEvent('[data-chg="crVacA"]', "change");
  await clic(f, '[data-act="crVacT"][data-d="-1"]'); await clic(f, '[data-act="crVac"]', 1500);
  let P2 = posts(log).filter(x => x.id === AID), A2 = P2[P2.length - 1]?.cfg || {};
  ok(P2.length === 2 && A2.actions?.[0]?.variables?.vac?.t === 14.5 && A2.triggers.filter(x => x.trigger === "template").length === 2, "vacanza 20–27 dicembre a 14,5°: automazione riscritta con inizio e fine");
  ok(/fino al 27 dicembre alle 18:00/.test(await foglio(f)), "si vede «fino al 27 dicembre alle 18:00» con «Togli»");
  await clic(f, '[data-act="crVacVia"]', 1500);
  P2 = posts(log).filter(x => x.id === AID); A2 = P2[P2.length - 1]?.cfg || {};
  ok(P2.length === 3 && A2.actions[0].variables.vac === null && !A2.triggers.some(x => x.trigger === "template"), "vacanza tolta: automazione senza vacanza");
  /* fino alle */
  await f.fill('[data-chg="crFinoOra"]', "21:15"); await f.dispatchEvent('[data-chg="crFinoOra"]', "change");
  await clic(f, '[data-act="crFinoT"][data-d="1"]'); await clic(f, '[data-act="crFinoT"][data-d="1"]'); await clic(f, '[data-act="crFino"]', 1500);
  P2 = posts(log).filter(x => x.id === AID); A2 = P2[P2.length - 1]?.cfg || {};
  ok(A2.actions?.[0]?.variables?.fino?.t === 22 && new Date(A2.actions[0].variables.fino.a).getHours() === 21, "«fino alle 21:15» a 22°: nell'automazione");
  ok((await svc(p)).some(s => s.startsWith("climate.set_temperature") && s.includes('"temperature":22') && s.includes(T)), "«fino alle» applicato subito: 22°");
  ok(/⏱️ 22° fino alle 21:15/.test(await foglio(f)), "si vede «22° fino alle 21:15»");
  cfgHA = A2;
  await shot(p, "2-eccezioni-pc");
  /* fuori dal foglio: la riga nella scheda del termostato */
  await clic(f, '[data-act="sheetClose"]');
  ok(/⏱️ 22° fino alle 21:15/.test(await f.locator(`[data-act="crApri"][data-id="${T}"]`).innerText()), "nella pagina Clima la riga dice il programma di adesso");
  /* spegnere */
  await clic(f, `[data-act="crApri"][data-id="${T}"]`); await clic(f, '[data-act="crOn"]'); await clic(f, '[data-act="crSalva"]', 1500);
  const P3 = posts(log).filter(x => x.id === AID);
  ok(P3[P3.length - 1]?.metodo === "DELETE", "spento e salvato: automazione tolta");
  const L3 = await layout(p);
  ok(L3.crono?.[T]?.on === false && !L3.crono[T].fino && !L3.crono[T].firma && L3.crono[T].g?.length === 7, "spento: la griglia resta salvata, le eccezioni no");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore nella pagina");
  await p.close();
}
writeFileSync("/tmp/nduja-crono-cfg.json", JSON.stringify(cfgHA, null, 1));

/* ---------- 2) Smarther con Netatmo ---------- */
{
  const { p, f, log } = await apri();
  ok(/Inverno/.test(await f.locator(`[data-act="crApri"][data-id="${NT}"]`).innerText()), "la riga dello Smarther dice il programma Netatmo attivo («Inverno»)");
  await clic(f, `[data-act="crApri"][data-id="${NT}"]`);
  let tx = await foglio(f);
  ok(/Programmi di Netatmo/i.test(tx) && /Settimana corta/.test(tx) && /Fuori casa/.test(tx) && /Antigelo/.test(tx) && /Massimo/.test(tx), "programmi Netatmo e preimpostazioni con i nomi in italiano");
  ok(/app Netatmo o BTicino/.test(tx), "spiega che le fasce si cambiano nell'app Netatmo/BTicino");
  ok(await f.locator('.cr1np button.act').innerText().then(s => /Inverno/.test(s)), "il programma attivo è in evidenza");
  await clic(f, '[data-act="crNtProg"][data-v="Settimana corta"]', 900);
  let S = await svc(p);
  ok(S.some(s => s.startsWith("netatmo.set_schedule") && s.includes('"schedule_name":"Settimana corta"') && s.includes(NT)), "cambio di programma con netatmo.set_schedule");
  ok(/Settimana corta/.test(await f.locator('.cr1np button.act').innerText()), "il programma nuovo è in evidenza");
  await clic(f, '[data-act="crPreset"][data-v="away"]', 900);
  ok((await svc(p)).some(s => s.startsWith("climate.set_preset_mode") && s.includes('"preset_mode":"away"')), "«Fuori casa» con climate.set_preset_mode");
  await f.fill('[data-chg="crNtA"]', "2026-12-08T07:30"); await f.dispatchEvent('[data-chg="crNtA"]', "change");
  await clic(f, '[data-act="crNtPre"][data-v="frost_guard"]', 900);
  ok((await svc(p)).some(s => s.startsWith("netatmo.set_preset_mode_with_end_datetime") && s.includes('"preset_mode":"frost_guard"') && s.includes('"end_datetime":"2026-12-08 07:30:00"')), "«Antigelo fino a» con netatmo.set_preset_mode_with_end_datetime");
  await clic(f, '[data-act="crNtT"][data-d="1"]'); await clic(f, '[data-act="crNtTemp"]', 900);
  ok((await svc(p)).some(s => s.startsWith("netatmo.set_temperature_with_end_datetime") && s.includes('"target_temperature":20.5')), "«Questa temperatura fino a» con netatmo.set_temperature_with_end_datetime");
  ok(/scelta a mano/.test(await foglio(f)), "dopo la temperatura a mano: «scelta a mano» con «Torna al programma»");
  await clic(f, '[data-act="crNtTorna"]', 900);
  ok((await svc(p)).some(s => s.startsWith("netatmo.clear_temperature_setting")), "«Torna al programma» con netatmo.clear_temperature_setting");
  await clic(f, '[data-act="crOn"]');
  ok(/ha già un programma suo \(Netatmo\)/.test(await foglio(f)), "accendendo anche quello di 'Nduja avvisa di non usarli insieme");
  await clic(f, '[data-act="crRipristina"]');
  ok(!/ha già un programma suo/.test(await foglio(f)), "«Annulla le modifiche» torna come prima");
  await shot(p, "3-netatmo-pc");
  await clic(f, '[data-act="sheetClose"]');
  /* scheda grande del termostato */
  await clic(f, `[data-k="clima:${NT}"]`, 800);
  tx = await foglio(f);
  ok(/Programmi di Netatmo/i.test(tx) && /Preimpostazioni/i.test(tx) && /Programma settimanale di 'Nduja/.test(tx), "nella scheda grande: programmi, preimpostazioni e il programma di 'Nduja");
  await shot(p, "4-scheda-pc");
  await clic(f, `#sheet [data-act="crApri"][data-id="${NT}"]`);
  ok(await f.locator('[data-act="crIndietro"]').count() === 1, "aperto dalla scheda grande: c'è «‹ Termostato»");
  await clic(f, '[data-act="crIndietro"]');
  ok(/Programmi di Netatmo/i.test(await foglio(f)) && await f.locator(".og1").count() === 1, "«‹ Termostato» torna alla scheda grande");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore nella pagina");
  await p.close();
}

/* ---------- 3) chi non è amministratore ---------- */
const LAY = { configured: true, mode: "auto", energy: { pv: ["sensor.inverter_pv1_power", "sensor.inverter_pv2_power", "sensor.inverter_pv3_power"] },
  crono: { [T]: { on: true, pres: false, liv: { c: 21, e: 18, n: 17 }, g: [0, 1, 2, 3, 4, 5, 6].map(d => d < 5 ? LAV : WE) } } };
{
  const { p, f, log } = await apri({ ls: { mockNoAdmin: "1" }, lay: LAY });
  ok(await f.locator('[data-act="crApri"].vuoto').count() === 0, "chi non è amministratore non vede «Programma settimanale» dove non c'è");
  ok(/☀️ Comfort 21° · alle 22:30 🌙 17°/.test(await f.locator(`[data-act="crApri"][data-id="${T}"]`).innerText()), "ma vede il programma acceso («Comfort 21° · alle 22:30 Notte 17°»)");
  await clic(f, `[data-act="crApri"][data-id="${T}"]`);
  const tx = await foglio(f);
  ok(/Solo un amministratore/.test(tx) && await f.locator('[data-act="crSalva"]').count() === 0 && await f.locator('.cr1g.ed').count() === 0 && await f.locator('[data-act="crOn"][disabled]').count() === 1, "foglio in sola lettura");
  ok(posts(log).length === 0, "chi non è amministratore non scrive automazioni");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore nella pagina");
  await p.close();
}

/* ---------- 4) l'amministratore apre la plancia: l'automazione mancante si ricrea da sola ---------- */
{
  const { p, f, log } = await apri({ lay: LAY });
  await p.waitForTimeout(1500);
  const P = posts(log).filter(x => x.id === AID);
  ok(P.length === 1 && P[0].metodo === "POST", "programma acceso senza automazione (per esempio cancellata in Home Assistant): la plancia la ricrea");
  ok((await layout(p)).crono?.[T]?.firma, "e salva l'impronta");
  await p.close();
}

/* ---------- 5) schermate: telefono e tablet, scuro e chiaro ---------- */
if (DIR) for (const [w, h, nome] of [[390, 2300, "tel"], [820, 2000, "tablet"]]) for (const chiaro of [false, true]) {
  const { p, f } = await apri({ w, h, chiaro, lay: { ...LAY, crono: { [T]: { ...LAY.crono[T], pres: true, fino: { a: "2026-12-07T21:00:00.000Z", t: 22 } } } } });
  await shot(p, `5-${nome}-${chiaro ? "chiaro" : "scuro"}-pagina`);
  await clic(f, `[data-act="crApri"][data-id="${T}"]`, 800);
  await f.evaluate(() => { const s = document.querySelector("#sheet"); s.scrollTop = 0; });
  await shot(p, `5-${nome}-${chiaro ? "chiaro" : "scuro"}-programma`);
  await clic(f, '[data-act="sheetClose"]');
  await clic(f, `[data-act="crApri"][data-id="${NT}"]`, 800);
  await shot(p, `5-${nome}-${chiaro ? "chiaro" : "scuro"}-netatmo`);
  await p.close();
}
await b.close();
console.log(fallite ? `\n${fallite} prove fallite` : "\nTutto bene");
process.exit(fallite ? 1 : 0);
