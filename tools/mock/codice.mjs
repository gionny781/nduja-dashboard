// Prova del codice per aprire gli accessi (0.8.6, #13) sul finto Home Assistant: tastierino ovunque si apre un accesso,
// sblocco per N secondi, codice sbagliato con l'attesa, assistente vocale, ⚙️ della Sicurezza (nuovo codice, scelte, togli).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/codice.mjs [cartella degli screenshot]
// Variabili: L=1 tema chiaro; PORT.
import { chromium } from "playwright-core";
const OUT = process.argv[2] || "/tmp/codice";
import { mkdirSync } from "node:fs"; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
let errori = 0, prove = 0;
const ok = (cond, nome) => { prove++; if (!cond) errori++; console.log((cond ? "✓ " : "✗ ") + nome); };

async function apri(pagina, ls = {}, w = 1280, h = 1000) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f };
}
const svc = p => p.evaluate(() => (window.mockSvc || []).slice());
const tastiera = f => f.locator('#sheet.open .kpd1.cd1').count();
async function scrivi(f, cod) { for (const c of cod) { await f.click(`[data-act="kcKey"][data-v="${c}"]`); } await f.click('[data-act="kcKey"][data-v="✓"]'); await f.waitForTimeout(700); }
const DEMO = { mockCodiceDemo: "1234" };

/* 1. Sicurezza: il cancello chiede il codice; giusto → apre; poi il garage si apre senza chiedere (30 s) */
{ const { p, f } = await apri("sicurezza", DEMO);
  await f.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(700);
  ok(await tastiera(f) === 1, "Sicurezza: il cancello apre il tastierino (niente doppio tocco)");
  ok(!(await svc(p)).some(s => s.includes("cover.cancello")), "…e intanto non parte niente");
  await p.screenshot({ path: OUT + "/1-sicurezza-tastierino.png" });
  await scrivi(f, "1234");
  ok((await svc(p)).some(s => s.startsWith("cover.open_cover") && s.includes("cover.cancello")), "codice giusto: il cancello si apre");
  ok(await tastiera(f) === 0, "il tastierino si chiude");
  await f.click('[data-act="acCmd"][data-id="lock.porta_ingresso"]'); await p.waitForTimeout(600);
  ok(await tastiera(f) === 0 && (await svc(p)).some(s => s.startsWith("lock.") && s.includes("lock.porta_ingresso")), "entro 30 s la serratura si apre senza richiederlo");
  await p.close(); }

/* 2. codice sbagliato: tre volte → attesa crescente e avviso */
{ const { p, f } = await apri("sicurezza", DEMO);
  await f.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(600);
  await scrivi(f, "0000");
  ok(await f.locator(".cd1m.bad").count() === 1, "codice sbagliato: lo dice");
  await scrivi(f, "1111"); await scrivi(f, "2222");
  const txt = await f.locator(".cd1m").innerText();
  ok(/riprova tra|try again in/i.test(txt), "al terzo errore: attesa («" + txt.trim() + "»)");
  ok(await f.locator('[data-act="kcKey"][data-v="1"]').isDisabled(), "durante l'attesa i tasti sono spenti");
  await p.screenshot({ path: OUT + "/2-sbagliato-attesa.png" });
  ok(!(await svc(p)).some(s => s.includes("cover.cancello")), "il cancello resta chiuso");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(500);
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1200);
  ok(await f.locator("text=codici sbagliati").count() > 0, "avviso negli Avvisi della Home");
  /* ricaricando l'attesa resta (la decide Home Assistant) */
  await p.reload(); await p.waitForTimeout(2500); const f2 = p.frames()[1];
  await f2.evaluate(() => location.hash = "sicurezza"); await p.waitForTimeout(1500);
  await f2.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(700);
  ok(/riprova tra|try again in/i.test(await f2.locator(".cd1m").innerText()), "ricaricando la pagina l'attesa resta");
  await p.close(); }

/* 3. Home (scheda Accessi) al telefono, poi × annulla */
{ const { p, f } = await apri("home", DEMO, 390, 844);
  const b1 = f.locator('.ach1 [data-act="acCmd"][data-id="cover.cancello"]');
  await b1.scrollIntoViewIfNeeded(); await b1.click(); await p.waitForTimeout(700);
  ok(await tastiera(f) === 1, "Home: la scheda Accessi chiede il codice");
  await p.screenshot({ path: OUT + "/3-home-telefono.png" });
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(600);
  ok(!(await svc(p)).some(s => s.includes("cover.cancello")), "× chiude e non apre");
  await p.close(); }

/* 4. scheda oggetto del cancello: «Apri e tieni aperto» = un solo tastierino per i due comandi */
{ const { p, f } = await apri("sicurezza", DEMO, 390, 844);
  await f.click('[data-k="cancello:cover.cancello"]'); await p.waitForTimeout(800);
  await f.click('[data-act="ogTieni"][data-v="1"]'); await p.waitForTimeout(700);
  ok(await tastiera(f) === 1, "scheda oggetto: «Apri e tieni aperto» chiede il codice");
  await p.screenshot({ path: OUT + "/4-scheda-oggetto.png" });
  await scrivi(f, "1234"); await p.waitForTimeout(500);
  const S = await svc(p);
  ok(S.some(s => s.includes("cover.cancello")) && S.some(s => s.includes("switch.cancello_tieni_aperto")), "un codice solo: si apre e resta aperto");
  ok(await f.locator('[data-act="ogTieni"]').count() > 0, "dopo il codice torna la scheda del cancello");
  await p.close(); }

/* 5. finestre delle stanze / qualsiasi svc (ACT.toggle di core.js) e Colpo d'occhio */
{ const { p, f } = await apri("home", DEMO);
  f.evaluate(() => import("./js/core.js").then(m => m.ACT.toggle({ dataset: { id: "lock.porta_ingresso" } })));
  await p.waitForTimeout(800);
  ok(await tastiera(f) === 1, "toggle di una serratura (finestra della stanza) chiede il codice");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(400);
  f.evaluate(() => import("./js/core.js").then(m => m.svc("cover", "close_cover", {}, { entity_id: "cover.garage" })));
  await p.waitForTimeout(700);
  ok(await tastiera(f) === 0 && (await svc(p)).some(s => s.startsWith("cover.close_cover")), "chiudere non chiede il codice (se non scelto)");
  await p.close(); }
{ const { p, f } = await apri("colpo", { ...DEMO, mockCasa: JSON.stringify({ colpo: { rev: 1, dati: { u1: { t: [{ id: "a", k: "e", x: "cover.cancello", d: "m" }] } } } }) });
  const el = f.locator('[data-id="cover.cancello"]').first();
  await el.click(); await p.waitForTimeout(500); if (!(await tastiera(f))) { await el.click().catch(() => {}); await p.waitForTimeout(700); }
  ok(await tastiera(f) === 1, "Colpo d'occhio: il cancello chiede il codice");
  await p.screenshot({ path: OUT + "/5-colpo.png" });
  await p.close(); }

/* 6. assistente: «apri il cancello» scritto → tastierino; annullato → non parte niente */
{ const { p, f } = await apri("home", DEMO);
  await f.click('[data-act="vcApri"]').catch(() => {}); await p.waitForTimeout(600);
  await f.fill("#vc1q", "apri il cancello").catch(() => console.log("no #vc1q")); await f.press("#vc1q", "Enter").catch(() => {}); await p.waitForTimeout(900);
  ok(await tastiera(f) === 1, "assistente: «apri il cancello» chiede il codice prima di mandare la frase");
  await p.screenshot({ path: OUT + "/6-assistente.png" });
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(800);
  ok(!(await svc(p)).some(s => s.includes("cover.cancello")), "annullato: Home Assistant non riceve la frase");
  ok(await f.locator("text=serve il codice").count() > 0, "e l'assistente lo dice");
  await f.fill("#vc1q", "apri il cancello"); await f.press("#vc1q", "Enter"); await p.waitForTimeout(800);
  await scrivi(f, "1234"); await p.waitForTimeout(1200);
  ok((await svc(p)).some(s => s.includes("cover.cancello")), "col codice la frase arriva e il cancello si apre");
  await f.fill("#vc1q", "spegni tutte le luci"); await f.press("#vc1q", "Enter"); await p.waitForTimeout(1200);
  ok(await tastiera(f) === 0, "le altre frasi non chiedono niente");
  await p.screenshot({ path: OUT + "/6b-assistente-dopo.png" });
  await p.close(); }

/* 7. assistente a voce: con il codice Home Assistant prima trascrive soltanto, poi parte la frase */
{ const { p, f } = await apri("home", { ...DEMO, mockAssistFrase: "apri il cancello", nduja_asVoce: "0" });
  await f.click('[data-act="vcApri"]'); await p.waitForTimeout(500);
  await f.click('[data-act="vcMic"]').catch(() => console.log("no vcMic")); await p.waitForTimeout(4500);
  const L = await p.evaluate(() => (window.mockAssistLog || []).map(x => x.msg.start_stage + ">" + x.msg.end_stage));
  ok(L[0] === "stt>stt", "voce: prima corsa solo trascrizione (" + L.join(", ") + ")");
  ok(await tastiera(f) === 1, "voce: tastierino prima di aprire");
  await scrivi(f, "1234"); await p.waitForTimeout(1500);
  const L2 = await p.evaluate(() => (window.mockAssistLog || []).map(x => x.msg.start_stage + ">" + x.msg.end_stage));
  ok(L2[1] === "intent>intent" && (await svc(p)).some(s => s.includes("cover.cancello")), "voce: seconda corsa dall'intento, il cancello si apre");
  await p.close(); }

/* 8. ⚙️ della Sicurezza: senza codice → «Chiedi un codice per aprire»; nuovo codice due volte; scelte; togli */
{ const { p, f } = await apri("sicurezza", {});
  await f.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(300); await f.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(500);
  ok((await svc(p)).some(s => s.includes("cover.cancello")) && await tastiera(f) === 0, "senza codice: tutto come prima (doppio tocco)");
  await f.click('[data-act="kcCfg"]'); await p.waitForTimeout(600);
  await f.locator('[data-act="kcNuovo"]').scrollIntoViewIfNeeded();
  await p.screenshot({ path: OUT + "/8a-cfg-senza.png" });
  await f.click('[data-act="kcNuovo"]'); await p.waitForTimeout(500);
  await scrivi(f, "2468"); await scrivi(f, "2468"); await p.waitForTimeout(600);
  const C = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCodiceDati") || "{}"));
  ok(C.segreto && !JSON.stringify(C).includes("2468") && C.cfg?.on, "codice salvato come hash, attivo");
  ok(await f.locator('[data-act="kcModifica"]').count() === 1, "torna il foglio ⚙️ con il codice impostato");
  await f.locator('[data-act="kcModifica"]').scrollIntoViewIfNeeded();
  await p.screenshot({ path: OUT + "/8b-cfg-impostato.png" });
  await f.click('[data-act="kcModifica"]'); await p.waitForTimeout(400); await scrivi(f, "2468"); await p.waitForTimeout(400);
  await f.click('[data-act="kcSolo"][data-v="alcuni"]'); await p.waitForTimeout(300);
  await f.uncheck('[data-chg="kcAcc"][data-id="cover.garage"]'); await p.waitForTimeout(200);
  await f.click('[data-act="kcChiudi"]'); await p.waitForTimeout(200);
  await f.selectOption('[data-chg="kcSec"]', "0"); await p.waitForTimeout(300);
  await f.locator('[data-act="kcSalva"]').scrollIntoViewIfNeeded();
  await p.screenshot({ path: OUT + "/8c-cfg-scelte.png" });
  await f.click('[data-act="kcSalva"]'); await p.waitForTimeout(600);
  const C2 = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCodiceDati") || "{}").cfg);
  ok(Array.isArray(C2.solo) && !C2.solo.includes("cover.garage") && C2.chiudi && C2.sec === 0, "scelte salvate (" + JSON.stringify(C2) + ")");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(500);
  await f.click('[data-act="acCmd"][data-id="cover.garage"][data-v="apri"]'); await p.waitForTimeout(300);
  ok(await tastiera(f) === 0, "il garage tolto dall'elenco non chiede il codice");
  await f.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(500);
  ok(await tastiera(f) === 1, "il cancello sì"); await scrivi(f, "2468");
  await p.waitForTimeout(3500);   // «Chiedi sempre»: passata la grazia di 3 s si chiede di nuovo, anche per chiudere
  await f.evaluate(() => import("./js/core.js").then(m => { m.svc("cover", "close_cover", {}, { entity_id: "cover.cancello" }).catch(() => {}); }));
  await p.waitForTimeout(600);
  ok(await tastiera(f) === 1, "«Chiedi sempre» + «anche per chiudere»: chiudere il cancello chiede il codice");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(400);
  /* cambia codice: prima quello di adesso, poi il nuovo due volte */
  await f.click('[data-act="kcCfg"]'); await p.waitForTimeout(500);
  await f.click('[data-act="kcCambia"]'); await p.waitForTimeout(400); await scrivi(f, "2468"); await scrivi(f, "13579"); await scrivi(f, "13579");
  const C3 = await p.evaluate(() => localStorage.getItem("mockCodiceDati"));
  ok(!C3.includes("13579") && !C3.includes("2468"), "codice cambiato, mai in chiaro");
  /* togli: serve il codice nuovo */
  await f.click('[data-act="kcTogli"]'); await p.waitForTimeout(400); await scrivi(f, "2468"); await p.waitForTimeout(300);
  ok(await f.locator(".cd1m.bad").count() === 1, "togliere col codice vecchio: sbagliato");
  await scrivi(f, "13579"); await p.waitForTimeout(500);
  const C4 = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCodiceDati")));
  ok(!C4.segreto && await f.locator('[data-act="kcNuovo"]').count() === 1, "codice tolto: si torna a «Chiedi un codice per aprire»");
  await p.close(); }

/* 9. chi non è amministratore: il tastierino sì, le scelte del codice no */
{ const { p, f } = await apri("sicurezza", { ...DEMO, mockNoAdmin: "1" }, 390, 844);
  await f.click('[data-act="acCmd"][data-id="cover.cancello"][data-v="apri"]'); await p.waitForTimeout(700);
  ok(await tastiera(f) === 1, "chi non è amministratore: tastierino");
  await scrivi(f, "1234");
  ok((await svc(p)).some(s => s.includes("cover.cancello")), "…e col codice apre");
  await p.close(); }

await b.close();
console.log(`\n${prove} prove, ${errori} errori`);
process.exit(errori ? 1 : 0);
