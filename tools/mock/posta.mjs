// Prova del 📬 badge della posta (0.8.38, #36) sul finto Home Assistant: dati inventati (mockPosta: «Cassetta della posta», sensore di presenza).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/posta.mjs [cartella-per-le-schermate]
// L'automazione scritta resta in /tmp/nduja-posta-aut.json per tools/mock/posta_ha.py (Home Assistant vero).
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const BASE = { configured: true, mode: "auto", energy: { pv: ["sensor.inverter_pv1_power", "sensor.inverter_pv2_power", "sensor.inverter_pv3_power"] } };
const SENS = "binary_sensor.cassetta_posta_occupancy";

async function apri({ ls = {}, layout = null, pagina = "home", w = 1280, h = 900, light = false, ctx = null, pulisci = true } = {}) {
  const p = await (ctx || b).newPage(ctx ? undefined : { viewport: { width: w, height: h } }), log = [];
  if (ctx) await p.setViewportSize({ width: w, height: h });
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  if (pulisci) await p.evaluate(([ls, light, layout]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    if (layout) localStorage.setItem("mockLayout", JSON.stringify(layout));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light, layout]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f, log };
}
const shot = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png` }); };
const pill = f => f.evaluate(() => { const e = document.querySelector("#strip .po1p"); return e ? { tx: e.innerText.replace(/\s+/g, " ").trim(), cls: e.className, title: e.title, vis: getComputedStyle(e).display !== "none" } : null; });
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.innerText || "").replace(/\s+/g, " "), sel);
const nessunErrore = log => !log.some(l => l.startsWith("PAGEERR"));
const api = log => log.filter(l => /^API (POST|DELETE) .*nduja_posta/.test(l));
const conPosta = (x = {}) => ({ ...BASE, posta: { sensore: SENS, ...x } });

/* 1) senza sensore scelto: niente di niente (anche con il sensore in casa) */
{
  const { p, f, log } = await apri({ ls: { mockPosta: "arrivata" } });
  ok(!(await pill(f)), "senza sensore scelto: nessun badge della posta");
  const m = await testo(f, "main");
  ok(!/È arrivata la posta/.test(m), "senza sensore scelto: nessun avviso della posta nella Home");
  ok(/Badge della posta/.test(m), "c'è un sensore che si chiama «posta»: «✨ Puoi aggiungere… 📬 Badge della posta»");
  ok(!api(log).length, "senza sensore scelto: nessuna automazione scritta");
  ok(nessunErrore(log), "senza sensore: nessun errore");
  await p.close();
}
/* 1b) la casa finta di sempre, senza nessun sensore della posta: la Home non cambia di una virgola (niente 📬 da nessuna parte) */
{
  const { p, f, log } = await apri();
  ok(!/📬|📭/.test(await testo(f, "body")), "casa senza sensore della posta: nessuna traccia di 📬 o 📭");
  ok(!api(log).length && nessunErrore(log), "casa senza sensore della posta: niente automazione, nessun errore");
  await p.close();
}
/* 2) posta non arrivata: 📭 verde; «nascosto»: niente */
for (const light of [false, true]) {
  const { p, f, log } = await apri({ ls: { mockPosta: "1" }, layout: conPosta(), light });
  const x = await pill(f);
  ok(x && x.tx === "📭" && /\bok\b/.test(x.cls), `posta non arrivata: 📭 verde${light ? " (chiaro)" : ""} (${x?.cls})`);
  await shot(p, "posta-vuota-1280" + (light ? "-chiaro" : ""));
  await f.click("#strip .po1p"); await p.waitForTimeout(600);
  const sh = await testo(f, "#sheet");
  ok(/Niente posta/.test(sh) && /ritirata/.test(sh) && /Anna Demo/.test(sh), "tocco su 📭: l'ultima volta (ritirata da Anna Demo) — " + sh.slice(0, 120));
  ok(nessunErrore(log), "nessun errore");
  await p.close();
}
{
  const { p, f } = await apri({ ls: { mockPosta: "1" }, layout: conPosta({ vuota: "nascosto" }) });
  ok(!(await pill(f)), "«nascosto»: senza posta nessun badge");
  await p.close();
}
/* 3) posta arrivata: 📬 giallo con l'ora, avviso nella Home, «Sì, ritirata» su due pagine aperte insieme */
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const A = await apri({ ls: { mockPosta: "arrivata" }, layout: conPosta(), ctx });
  const x = await pill(A.f);
  ok(x && /^📬 \d{1,2}[:.]\d{2} ?2$/.test(x.tx) && /\bat\b/.test(x.cls) && /pr1/.test(x.cls), "posta arrivata: «" + x?.tx + "» giallo, si vede sempre (pr1)");
  ok(/Posta arrivata alle/.test(x?.title || "") && /Cassetta della posta/.test(x?.title || ""), "suggerimento: " + x?.title);
  const av = await testo(A.f, "main");
  ok(/È arrivata la posta/.test(av), "avviso nella Home: «📬 È arrivata la posta»");
  await shot(A.p, "posta-arrivata-1280");
  const B = await apri({ layout: conPosta(), ctx, pulisci: false });
  ok(/^📬/.test((await pill(B.f))?.tx || ""), "seconda pagina aperta: 📬 anche lì");
  await A.f.click("#strip .po1p"); await A.p.waitForTimeout(600);
  const sh = await testo(A.f, "#sheet");
  ok(/La posta è arrivata alle/.test(sh) && /L'hai ritirata\?/.test(sh) && /Sì, ritirata/.test(sh) && /Non ancora/.test(sh), "foglio: «La posta è arrivata alle … L'hai ritirata?»");
  ok(/Ultime volte/i.test(sh) && /ritirata .* da Anna Demo/.test(sh), "foglio: le ultime volte");
  await shot(A.p, "posta-foglio-1280");
  await A.f.click('#sheet [data-act="poRitirata"]'); await A.p.waitForTimeout(1200);
  ok((await pill(A.f))?.tx === "📭", "«Sì, ritirata» → 📭");
  ok(A.log.some(l => /^POSTA ritirata Mario Demo/.test(l)), "il servizio nduja_dashboard.posta (ritirata) con il nome di chi l'ha toccato");
  /* due pagine nello stesso browser: il finto Home Assistant di ognuna non sente l'altra, quindi mando a B l'evento che Home Assistant manda a tutte */
  await B.f.evaluate(() => window.parent.mockCasaEv?.({ sezione: "posta", rev: 1e6 })); await B.p.waitForTimeout(900);
  ok((await pill(B.f))?.tx === "📭", "l'altra pagina aperta torna 📭 da sola");
  ok(!/È arrivata la posta/.test(await testo(A.f, "main")), "l'avviso nella Home sparisce");
  await A.f.click("#strip .po1p"); await A.p.waitForTimeout(600);
  ok(/ritirata .* da Mario Demo/.test(await testo(A.f, "#sheet")), "l'ultima volta: ritirata da Mario Demo");
  /* arriva di nuovo (dal servizio): giallo, poi un secondo scatto non cambia l'ora */
  await A.f.evaluate(() => window.parent.mockPosta("arrivata", "sensore")); await A.p.waitForTimeout(800);
  const y = await pill(A.f);
  ok(/^📬 \d/.test(y?.tx || "") && !/\d$/.test(y.tx.replace(/\d{2}$/, "")), "arriva di nuovo: «" + y?.tx + "»");
  await A.f.evaluate(() => window.parent.mockPosta("arrivata", "sensore")); await A.p.waitForTimeout(1500);
  ok(/ ?2$/.test((await pill(A.f))?.tx || "") && (await pill(A.f)).tx.startsWith(y.tx), "secondo scatto: stessa ora e il numerino 2 (" + (await pill(A.f))?.tx + ")");
  ok(nessunErrore(A.log) && nessunErrore(B.log), "nessun errore sulle due pagine");
  await ctx.close();
}
/* 4) chi non è amministratore la può ritirare */
{
  const { p, f, log } = await apri({ ls: { mockPosta: "arrivata", mockNoAdmin: "1" }, layout: conPosta() });
  await f.click("#strip .po1p"); await p.waitForTimeout(600);
  ok(!/Impostazioni/.test(await testo(f, "#sheet")), "non amministratore: niente ⚙️ nel foglio");
  await f.click('#sheet [data-act="poRitirata"]'); await p.waitForTimeout(1000);
  ok((await pill(f))?.tx === "📭" && log.some(l => /^POSTA ritirata Anna Demo/.test(l)), "non amministratore: «Sì, ritirata» funziona");
  await p.close();
}
/* 5) telefono 390 con allarme, telecamere e potenza: il 📬 si vede lo stesso */
for (const light of [false, true]) {
  const { p, f, log } = await apri({ ls: { mockPosta: "arrivata" }, layout: conPosta(), w: 390, h: 844, light });
  const x = await pill(f);
  const prima = await f.evaluate(() => [...document.querySelectorAll("#strip .pillv")].filter(e => getComputedStyle(e).display !== "none").length);
  ok(x?.vis, `telefono 390${light ? " chiaro" : ""}: 📬 visibile (${prima} pillole visibili)`);
  await shot(p, "posta-arrivata-390" + (light ? "-chiaro" : ""));
  await f.click("#strip .po1p"); await p.waitForTimeout(600);
  await shot(p, "posta-foglio-390" + (light ? "-chiaro" : ""));
  ok(nessunErrore(log), "telefono: nessun errore");
  await p.close();
}
/* 6) ✏️ Modifica → 🏷️ Badge → 📬 Posta: scelte, automazione con notifica e annuncio */
{
  const { p, f, log } = await apri({ ls: { mockPosta: "1" }, layout: { ...BASE } });
  await f.click('[data-act="edToggle"]').catch(() => {}); await p.waitForTimeout(700);
  await f.click('#strip [data-act="bdCfg"]'); await p.waitForTimeout(600);
  const sh = await testo(f, "#sheet");
  ok(/Posta nella cassetta/.test(sh) && /Scegli il sensore della cassetta/.test(sh), "foglio 🏷️ Badge: riga «📬 Posta nella cassetta»");
  await shot(p, "posta-badge-foglio");
  await f.click('#sheet [data-act="poCfg"]'); await p.waitForTimeout(600);
  await f.click('#sheet [data-act="poSens"]'); await p.waitForTimeout(600);
  const lista = await testo(f, "#sheet");
  ok(/Cassetta della posta/.test(lista), "scelta del sensore: c'è «Cassetta della posta»");
  await f.click(`#sheet [data-act="chPick"][data-id="${SENS}"]`); await p.waitForTimeout(1200);
  ok(/^📭/.test((await pill(f))?.tx || ""), "sensore scelto: compare 📭");
  const cfg = await testo(f, "#sheet");
  ok(/Quando non c'è posta/i.test(cfg) && /Si azzera da sola/i.test(cfg) && /Notifica sul telefono/i.test(cfg) && /Annuncio sulle casse/i.test(cfg) && /Negli Avvisi della Home/.test(cfg) && /riassunto/.test(cfg), "scelte: vuota, azzeramento, ritiro, notifica, annuncio, avvisi, riassunto");
  ok(!api(log).length, "solo il sensore: nessuna automazione");
  await f.click('#sheet [data-act="poNotOn"]'); await p.waitForTimeout(1200);
  await f.click('#sheet [data-act="poAnnOn"]'); await p.waitForTimeout(1200);
  await f.selectOption('#sheet [data-chg="poAzzera"]', "mezzanotte"); await p.waitForTimeout(900);
  const L = api(log).filter(l => l.startsWith("API POST")), aut = L.length ? JSON.parse(L[L.length - 1].slice(L[L.length - 1].indexOf("{"))) : null;
  ok(aut && aut.triggers.some(t => t.entity_id === "sensor.nduja_posta" && t.to === "arrivata") && aut.triggers.some(t => t.event_data?.action === "NDUJA_POSTA_RITIRATA"), "automazione «'Nduja · posta»: arrivo e tasto della notifica");
  const s = JSON.stringify(aut || {});
  ok(/notify\.\{\{ repeat\.item \}\}/.test(s) && /clear_notification/.test(s) && /"condition":"time"/.test(s) && /(tts\.speak|alexa_media)/.test(s), "notifica col tasto, «clear_notification» al ritiro, annuncio solo di giorno");
  if (aut) writeFileSync("/tmp/nduja-posta-aut.json", JSON.stringify(aut, null, 1));
  const lay = await f.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}").posta);
  ok(lay?.sensore === SENS && lay.notifica === true && lay.annuncio?.on === true && lay.azzera === "mezzanotte" && lay.firma, "scelte salvate in LAYOUT.posta: " + JSON.stringify(lay).slice(0, 160));
  await f.evaluate(() => document.querySelector("#sheet .sh-head")?.scrollIntoView()); await p.waitForTimeout(300);
  await shot(p, "posta-scelte");
  await f.evaluate(() => { const s = document.querySelector("#sheet"); s.scrollTop = 520; }); await p.waitForTimeout(300);
  await shot(p, "posta-scelte-2");
  /* spengo notifica e annuncio: l'automazione si toglie */
  await f.click('#sheet [data-act="poNotOn"]'); await p.waitForTimeout(1000);
  await f.click('#sheet [data-act="poAnnOn"]'); await p.waitForTimeout(1200);
  ok(api(log).some(l => l.startsWith("API DELETE")), "notifica e annuncio spenti: automazione tolta");
  /* tolgo il sensore: niente badge */
  await f.click('#sheet [data-act="poSens"]'); await p.waitForTimeout(600);
  await f.click('#sheet [data-act="chPick"][data-id="none"]'); await p.waitForTimeout(1200);
  ok(!(await pill(f)), "sensore tolto: badge sparito");
  ok(nessunErrore(log), "✏️: nessun errore");
  await p.close();
}
/* 7) riavvio non fatto: il servizio manca → messaggio chiaro */
{
  const { p, f, log } = await apri({ ls: { mockPosta: "arrivata", mockNoServPosta: "1" }, layout: conPosta() });
  await f.click("#strip .po1p"); await p.waitForTimeout(500);
  await f.click('#sheet [data-act="poRitirata"]'); await p.waitForTimeout(900);
  ok(log.some(l => /riavvia Home Assistant/i.test(l)) || /riavvia Home Assistant/i.test(await testo(f, "body")), "senza il servizio: «riavvia Home Assistant»");
  await p.close();
}
/* 8) riassunto della casa: l'avviso nei dati della plancia e la riga nel modello dell'automazione (con la posta tolta dal riassunto: niente) */
for (const via of [false, true]) {
  const { p, f, log } = await apri({ ls: { mockPosta: "arrivata" }, layout: { ...conPosta(via ? { riassunto: false } : {}), riassunto: { mattina: "07:00" } } });
  await p.waitForTimeout(1500);
  const L = log.filter(l => /^API POST .*nduja_riassunto/.test(l)), cfg = L.length ? L[L.length - 1].replace(/^API POST \S+ /, "") : "";
  ok(via ? !/nduja_posta/.test(cfg) : /is_state\('sensor\.nduja_posta', 'arrivata'\)/.test(cfg) && /È arrivata la posta \(alle/.test(cfg), via ? "posta tolta dal riassunto: niente nel modello" : "automazione del riassunto: riga «È arrivata la posta (alle …)» da sensor.nduja_posta");
  if (!via && cfg) writeFileSync("/tmp/nduja-riassunto-posta-aut.json", cfg);
  await f.click('[data-act="rsAgg"]').catch(() => {}); await p.waitForTimeout(2500);
  const ist = await f.evaluate(() => JSON.stringify((window.parent.mockIA || []).map(x => x.dati.instructions || x.dati.text || "")));
  ok(via ? !/arrivata la posta/.test(ist) : /È arrivata la posta \(alle \d/.test(ist), via ? "posta tolta dal riassunto: non va all'IA" : "«Aggiorna»: all'IA arriva «È arrivata la posta (alle …)»");
  await p.close();
}
await b.close();
console.log(fallite ? `\n✗ ${fallite} prove fallite` : "\n✓ tutte le prove passate");
process.exit(fallite ? 1 : 0);
