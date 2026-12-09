// Prova di 🅿 Garage controllato con la telecamera (0.8.23) sul finto Home Assistant (cover.garage aperta, camera.garage, ai_task.gemini_finto).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/garage.mjs [cartella-per-le-schermate]
// Controlla: niente riga finché il controllo è spento; ✏️ della porta → impostazioni; automazione scritta (trigger, servizio, notifica con l'immagine),
// riscritta quando cambiano le scelte e tolta quando si spegne; «Ricontrolla adesso» → esito d'accordo / non d'accordo / incerto / errore;
// avviso nella Home; riga corta nella scheda Accessi della Home; senza servizio (Home Assistant non riavviato) niente automazione.
// L'automazione scritta resta in /tmp/nduja-garage-aut.json per tools/mock/garage_ha.py (servizio e automazione nel Home Assistant vero).
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ON = { "cover.garage": { on: true, cam: "camera.garage" } };

async function apri(ls = {}, pagina = "sicurezza", w = 1280, h = 1000, light = false, layout = null) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light, layout]) => { localStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    if (layout) localStorage.setItem("mockLayout", JSON.stringify({ configured: true, mode: "auto", ...layout }));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light, layout]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const shot = async (p, nome, full = true) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: full }); };
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " "), sel);
const nessunErrore = log => !log.some(l => l.startsWith("PAGEERR"));
const api = log => log.filter(l => /^API (POST|DELETE) .*nduja_garage_/.test(l));
const corpo = l => JSON.parse(l.slice(l.indexOf("{")));

/* 1) spento: nessuna riga, ma ✏️ della porta offre il controllo */
{
  const { p, f, log } = await apri();
  ok(!(await f.evaluate(() => !!document.querySelector(".gr1"))), "controllo spento: nessuna riga sotto la porta");
  ok(!api(log).length, "controllo spento: nessuna automazione");
  await f.click('[data-act="edToggle"]').catch(() => {}); await p.waitForTimeout(600);
  await f.click('[data-act="acEdit"][data-id="cover.garage"]'); await p.waitForTimeout(600);
  ok(/Controllo con la telecamera/.test(await testo(f, "#sheet")), "✏️ della porta del garage: voce «Controllo con la telecamera»");
  await f.click('[data-act="acGarage"]'); await p.waitForTimeout(600);
  const sh = await testo(f, "#sheet");
  ok(/Controlla con la telecamera/.test(sh) && /Proposta: Garage/.test(sh) && /Ogni ora/.test(sh) && /Anche dopo ogni apertura/.test(sh), "impostazioni: interruttore, telecamera proposta, ogni ora, dopo i movimenti");
  await shot(p, "garage-cfg-spento", false);
  await f.click('[data-act="grOn"]'); await p.waitForTimeout(2500);
  const L = api(log); ok(L.some(l => l.startsWith("API POST")), "acceso: automazione scritta");
  const c = corpo(L.find(l => l.startsWith("API POST")));
  ok(c.id === "nduja_garage_garage" && /'Nduja · garage · /.test(c.alias), "id e nome dell'automazione: " + c.alias);
  ok(c.triggers.some(x => x.trigger === "time_pattern" && typeof x.minutes === "number" && !x.hours) && c.triggers.some(x => x.trigger === "state" && x.entity_id.includes("cover.garage") && x.for.minutes === 1), "trigger: ogni ora (minuto fisso) e 1 minuto dopo il movimento");
  ok(c.actions[0].action === "nduja_dashboard.controlla_garage" && c.actions[0].data.porta === "cover.garage" && c.actions[0].response_variable === "esito" && c.actions.length === 1, "azione: controlla_garage, senza telefoni niente notifica");
  ok(await f.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}").garage?.["cover.garage"]?.cam === "camera.garage"), "telecamera proposta salvata");
  /* telefoni e ogni 15 minuti: l'automazione si aggiorna da sola */
  await f.click('[data-act="grTel"][data-k="mobile_app_telefono_demo"]'); await p.waitForTimeout(2200);
  await f.selectOption('[data-chg="grOgni"]', "15"); await p.waitForTimeout(2200);
  const L2 = api(log).filter(l => l.startsWith("API POST")), c2 = corpo(L2[L2.length - 1]);
  ok(L2.length >= 3, "le scelte cambiate riscrivono l'automazione (" + L2.length + " volte)");
  const n = c2.actions[1]?.then?.[0];
  ok(c2.triggers[0].minutes === "/15" && n?.action === "notify.mobile_app_telefono_demo" && n.data.data.image === "/api/camera_proxy/camera.garage" && /avvisa/.test(c2.actions[1].if[0].value_template), "ogni 15 minuti e notifica al telefono con l'immagine, solo se «avvisa»");
  await shot(p, "garage-cfg", false);
  writeFileSync("/tmp/nduja-garage-aut.json", JSON.stringify(c2, null, 1));   // per tools/mock/garage_ha.py (Home Assistant vero)
  /* domanda personalizzata */
  await f.fill(".gr1q", "La basculante è aperta o chiusa? Rispondi solo aperta o chiusa"); await f.dispatchEvent(".gr1q", "change"); await p.waitForTimeout(1500);
  ok(await f.evaluate(() => /basculante/.test(JSON.parse(localStorage.getItem("mockLayout")).garage["cover.garage"].domanda || "")), "domanda personalizzata salvata");
  /* indietro alla porta */
  await f.click('[data-act="grIndietro"]'); await p.waitForTimeout(500);
  ok(/Acceso · Garage/.test(await testo(f, "#sheet")), "‹ Torna alla porta: ✏️ della porta con «Acceso · Garage»");
  await p.keyboard.press("Escape"); await f.evaluate(() => document.querySelector('[data-act="sheetClose"]')?.click()); await p.waitForTimeout(400);
  /* spento: l'automazione si toglie */
  await f.click('[data-act="acEdit"][data-id="cover.garage"]'); await p.waitForTimeout(400); await f.click('[data-act="acGarage"]'); await p.waitForTimeout(400);
  await f.click('[data-act="grOn"]'); await p.waitForTimeout(2200);
  ok(api(log).some(l => l.startsWith("API DELETE")), "spento: automazione tolta");
  ok(nessunErrore(log), "nessun errore");
  await p.close();
}

/* 2) acceso: riga, ricontrolla, esiti */
for (const [ia, atteso, nome] of [["chiusa", /la vede chiusa ma il sensore dice aperta/, "disaccordo"], ["aperta", /d'accordo: aperta/, "accordo"], ["boh", /non è sicura/, "incerta"]]) {
  const { p, f, log } = await apri({ mockGarageIA: ia }, "sicurezza", 1280, 1000, false, { garage: ON });
  ok(/Non ancora controllata/.test(await testo(f, ".gr1")), `${nome}: riga «Non ancora controllata» prima del primo controllo`);
  await f.click('.gr1'); await p.waitForTimeout(500);
  await f.click('#sheet [data-act="grOra"]'); await p.waitForTimeout(400);
  ok(/Guardo/.test(await testo(f, "#sheet")), `${nome}: «Guardo…» mentre l'IA lavora`);
  await p.waitForTimeout(1800);
  const sh = await testo(f, "#sheet");
  ok(atteso.test(sh), `${nome}: esito nel foglio — ` + sh.slice(0, 160));
  ok(await f.evaluate(() => !!document.querySelector(".gr1f img")), `${nome}: immagine guardata`);
  ok(/Il sensore diceva/.test(sh) && /L'IA ha risposto/.test(sh), `${nome}: risposta dell'IA e sensore`);
  ok((await f.evaluate(() => window.parent.mockSvc || [])).some(x => /nduja_dashboard\.controlla_garage \{"porta":"cover.garage"\}/.test(x)), `${nome}: servizio chiamato con la porta`);
  if (nome === "disaccordo") { await shot(p, "garage-esito"); }
  await f.evaluate(() => document.querySelector('[data-act="sheetClose"]')?.click()); await p.waitForTimeout(400);
  ok(atteso.test(await testo(f, ".gr1")) || nome !== "disaccordo", `${nome}: riga sotto la porta aggiornata`);
  if (nome === "disaccordo") {
    await shot(p, "garage-sicurezza");
    await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1500);
    ok(/Porta garage: la telecamera la vede chiusa, il sensore dice aperta/.test(await f.evaluate(() => document.body.innerText)), "avviso nella Home");
    ok(await f.evaluate(() => !!document.querySelector(".ach1 .gr1.sm.k-bad")), "riga corta nella scheda Accessi della Home");
    await f.click('.av3[data-act="grApri"]').catch(() => {}); await p.waitForTimeout(500);
    ok(/sensore dice aperta/.test(await testo(f, "#sheet")), "l'avviso apre l'esito");
    await shot(p, "garage-home");
  }
  ok(nessunErrore(log), `${nome}: nessun errore`);
  await p.close();
}

/* 3) errore dell'IA: tiene l'ultimo esito e lo dice */
{
  const { p, f, log } = await apri({ mockGarageIA: "errore" }, "sicurezza", 390, 844, false, { garage: ON });
  await f.click('.gr1'); await p.waitForTimeout(400); await f.click('#sheet [data-act="grOra"]'); await p.waitForTimeout(2200);
  ok(/RESOURCE_EXHAUSTED/.test(await testo(f, "#sheet")), "errore dell'IA spiegato nel foglio");
  ok(nessunErrore(log), "errore: nessun errore di pagina");
  await p.close();
}
/* 4) Home Assistant non riavviato: niente automazione, lo dice */
{
  const { p, f, log } = await apri({ mockNoServGarage: "1" }, "sicurezza", 1280, 1000, false, { garage: ON });
  await p.waitForTimeout(1500);
  ok(!api(log).length, "senza servizio: nessuna automazione scritta");
  await f.click('[data-act="edToggle"]').catch(() => {}); await p.waitForTimeout(500);
  await f.click('[data-act="acEdit"][data-id="cover.garage"]'); await p.waitForTimeout(400); await f.click('[data-act="acGarage"]'); await p.waitForTimeout(600);
  ok(/Riavvia Home Assistant/.test(await testo(f, "#sheet")), "senza servizio: «Riavvia Home Assistant»");
  await p.close();
}
/* 5) schermate: telefono e tablet, chiaro e scuro */
if (DIR) for (const [w, h, light, n] of [[390, 844, false, "tel"], [390, 844, true, "tel-chiaro"], [820, 1180, true, "tablet-chiaro"], [1280, 900, true, "desk-chiaro"]]) {
  const { p, f, log } = await apri({ mockGarageIA: "chiusa" }, "sicurezza", w, h, light, { garage: ON });
  await f.click('.gr1'); await p.waitForTimeout(300); await f.click('#sheet [data-act="grOra"]'); await p.waitForTimeout(2300);
  await shot(p, "garage-esito-" + n, false);
  await f.evaluate(() => document.querySelector('[data-act="sheetClose"]')?.click()); await p.waitForTimeout(400);
  await shot(p, "garage-pagina-" + n);
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1500); await shot(p, "garage-home-" + n);
  await f.click('[data-act="edToggle"]').catch(() => {}); await f.evaluate(() => location.hash = "sicurezza"); await p.waitForTimeout(900);
  await f.click('[data-act="acEdit"][data-id="cover.garage"]').catch(() => {}); await p.waitForTimeout(400); await f.click('[data-act="acGarage"]').catch(() => {}); await p.waitForTimeout(600);
  await shot(p, "garage-cfg-" + n, false);
  ok(nessunErrore(log), "schermate " + n + ": nessun errore");
  await p.close();
}
await b.close();
console.log(fallite ? `\n${fallite} prove fallite` : "\nTutte le prove passate");
process.exit(fallite ? 1 : 0);
