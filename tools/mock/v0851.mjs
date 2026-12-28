// Prove della 0.8.51: 📺 Media — ➕ aggiungi app e aprirle davvero (ADB), nomi leggibili, una TV sola invece dei doppioni, «Acceso» solo quando è vero.
// Case finte in esempio/tvdoppie.js (mockTv, mockTvNoAdb, mockTvSola). I pavimenti esterni (#44) si provano con casa3d_esterni_44.mjs.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0851.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const dir = process.argv[2] || "/tmp/v0851"; mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ok = (c, m, x = "") => { if (!c) errori++; console.log((c ? "✅ " : "❌ ") + m + (c ? "" : " → " + JSON.stringify(x))); };
const tema = process.env.L ? "-chiaro" : "";
async function apri(ls = {}, { w = 1280, h = 1000, pagina = "media" } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  p.on("pageerror", e => ok(false, "PAGEERR " + e.message));
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, L]) => { localStorage.clear(); if (L) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1]; await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1300);
  return { p, f };
}
const testo = (f, s = "#app, main, body") => f.evaluate(s => document.querySelector(s)?.innerText || "", s);
const chips = f => f.evaluate(() => [...document.querySelectorAll('.md1ch')].map(x => x.dataset.id));
const lay = f => f.evaluate(async () => JSON.parse(JSON.stringify((await import("./js/core.js")).LAYOUT)));
const metti = (f, x) => f.evaluate(async x => { const c = await import("./js/core.js"); await c.saveLayout({ ...JSON.parse(JSON.stringify(c.LAYOUT)), ...x }); }, x);
const svc = f => f.evaluate(() => parent.mockSvc || []);
const modifica = f => f.evaluate(async () => { const c = await import("./js/core.js"); c.UI.edit = true; document.body.classList.add("editing"); c.render(true); });
const foto = (p, n, full = true) => p.screenshot({ path: `${dir}/${n}${tema}.png`, fullPage: full });
const SP = "media_player.sala_prove", sel = async (p, f, id) => { await f.click(`.md1ch[data-id="${id}"]`); await p.waitForTimeout(500); };

/* A) una TV sola, gemelle separate, browser fuori */
{ const { p, f } = await apri({ mockTv: "1" });
  let C = await chips(f);
  ok(C.includes(SP) && !["_cast", "_ma", "_jf"].some(x => C.includes(SP + x)), "Remote + ADB + Cast + Jellyfin + Music Assistant: una TV sola", C);
  ok(C.includes("media_player.gemella_a") && C.includes("media_player.gemella_b"), "due TV con lo stesso nome in stanze diverse: restano due", C);
  ok(!C.some(x => /jf_chrome|jf_iphone|dashboard_display/.test(x)), "browser, iPhone e Dashboard display fuori dalle TV", C);
  ok(["media_player.tv_soggiorno", "media_player.lg_camera", "media_player.apple_tv_soggiorno", "media_player.google_tv_cucina", "remote.harmony_studio"].every(x => C.includes(x)), "Samsung, LG, Apple TV, Google TV e Harmony come prima", C);
  ok(C.includes("media_player.tv_cantina_cast") && await f.evaluate(() => /Inattivo/.test(document.querySelector('.md1ch[data-id="media_player.tv_cantina_cast"]').innerText)), "TV solo Cast in idle: c'è, e non dice «Acceso»");
  await sel(p, f, SP);
  let T = await testo(f, ".md1a1");
  ok(/Il giro del lago/.test(T), "titolo in onda dal lettore Cast collegato", T);
  ok(!/com\.\w+\./.test(await testo(f)), "nessun pacchetto Android in pagina");
  await sel(p, f, "media_player.gemella_b"); ok(await f.evaluate(() => /DAZN/.test(document.querySelector(".md1a1 .md1lg")?.innerText || "")), "com.dazn si legge DAZN");
  /* ✏️: collegati, separa, proposta */
  await sel(p, f, SP); await modifica(f); await p.waitForTimeout(600);
  ok(await f.locator(".md1lgs .row").count() >= 3, "✏️: si vedono i lettori collegati");
  await foto(p, "media-modifica"); { const L = await f.$(".card:has(.md1lgs)"); await L.screenshot({ path: `${dir}/elenco-modifica${tema}.png` }); }
  ok(await f.locator('[data-act="mdUnisci"]').count() === 1, "✏️: «TV portico», stesso nome ma dubbia: proposta", await f.locator('[data-act="mdUnisci"]').count());
  await f.click(`[data-act="mdSepara"][data-id="${SP}"][data-v="${SP}_cast"]`); await p.waitForTimeout(700);
  C = await chips(f); ok(C.includes(SP + "_cast") && C.includes(SP), "«Separa»: il Cast torna una voce sua", C);
  ok(!C.includes(SP + "_ma"), "gli altri restano uniti", C);
  await f.click(`[data-act="mdSepara"][data-id="${SP}"][data-v="${SP}_jf"]`); await p.waitForTimeout(700);
  C = await chips(f); ok(C.includes(SP + "_jf"), "«Separa» anche per il lettore Jellyfin", C);
  await f.click('[data-act="mdUnisci"]'); await p.waitForTimeout(700);
  C = await chips(f); ok(C.filter(x => /portico/.test(x)).length === 1, "«Sì, uniscile»: TV portico è una", C);
  await f.click('[data-act="mdTv"][data-id="media_player.jf_chrome"][data-v="1"]'); await p.waitForTimeout(700);
  C = await chips(f); ok(C.includes("media_player.jf_chrome"), "un browser lasciato fuori si rimette con ＋", [(await lay(f)).mdTv, C]);
  await f.evaluate(async () => { const c = await import("./js/core.js"); await c.saveLayout({ ...JSON.parse(JSON.stringify(c.LAYOUT)), mdSep: [] }); }); await p.waitForTimeout(500);
  await f.click(`[data-act="mdTv"][data-id="${SP}"][data-v="0"]`); await p.waitForTimeout(700);
  C = await chips(f); ok(!C.some(x => x.startsWith(SP)), "«È una cassa» sposta in Musica tutte le voci di quell'apparecchio", C);
  await p.close(); }

/* B) ➕ aggiungi app: proposta ADB (nascosto), lettura, NOW, ordine, nome, apertura */
{ const { p, f } = await apri({ mockTv: "1", nduja_md_tv: SP });
  ok(!(await svc(f)).some(x => /adb_command/.test(x)), "adb_command non parte da solo");
  await modifica(f); await p.waitForTimeout(500);
  await f.click('[data-act="mdAgEd"]'); await p.waitForTimeout(700);
  ok(await f.locator('[data-act="mdAdbSi"][data-v="media_player.box_demo"]').count() === 1, "propone il lettore ADB nascosto");
  ok(!(await svc(f)).some(x => /adb_command/.test(x)), "prima della conferma niente ADB");
  await foto(p, "app-proposta", false);
  await f.click('[data-act="mdAdbSi"][data-v="media_player.box_demo"]'); await p.waitForTimeout(2200);
  ok((await lay(f)).mdAdb?.[SP] === "media_player.box_demo", "abbinamento salvato");
  ok(await f.locator('[data-act="mdAgPiu"][data-v="it.pallademo.tv"]').innerText().then(x => /Pallademo/.test(x)).catch(() => false), "app installate lette, con un nome leggibile");
  ok(await f.locator('[data-act="mdAgPiu"][data-v="com.android.tv.settings"]').count() === 0, "le app di sistema non ci sono");
  await foto(p, "app-installate", false);
  await f.click('[data-act="mdAgPiu"][data-v="com.nowtv.it"]'); await p.waitForTimeout(500);
  await f.click('[data-act="mdAgPiu"][data-v="it.pallademo.tv"]'); await p.waitForTimeout(500);
  await f.click('[data-act="mdAgSp"][data-i="1"][data-v="-1"]'); await p.waitForTimeout(500);
  await f.fill('[data-chg="mdAgNome"][data-i="0"]', "Partite"); await f.press('[data-chg="mdAgNome"][data-i="0"]', "Tab"); await p.waitForTimeout(600);
  const A = (await lay(f)).mdAgg?.[SP]; ok(JSON.stringify(A) === JSON.stringify([{ p: "it.pallademo.tv", n: "Partite" }, { p: "com.nowtv.it" }]), "aggiunte, riordinate e rinominate", A);
  await f.evaluate(() => { document.querySelector("details.md1agm").open = true; }); await f.fill("#ag1p", "com.x; reboot"); await f.click('[data-act="mdAgMano"]'); await p.waitForTimeout(400);
  ok((await lay(f)).mdAgg[SP].length === 2, "un pacchetto scritto male non passa");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(300);
  await f.evaluate(async () => { const c = await import("./js/core.js"); c.UI.edit = false; c.render(true); }); await p.waitForTimeout(500);
  await f.click('.md1ap[aria-label="Apri NOW"]'); await p.waitForTimeout(2200);
  const S = await svc(f); ok(S.some(x => x === 'media_player.select_source {"source":"com.nowtv.it"} → {"entity_id":"media_player.box_demo"}'), "NOW aperta con ADB (select_source col pacchetto)", S.slice(-3));
  ok(await f.locator(".md1es").count() === 0 && await f.locator('.md1ap.ora[aria-label="Apri NOW"]').count() === 1, "NOW risulta aperta, nessun avviso");
  await foto(p, "media-now");
  await f.click('[data-act="mdK"][data-k="su"]'); await p.waitForTimeout(200);
  ok((await svc(f)).at(-1).includes('"DPAD_UP"') && (await svc(f)).at(-1).includes("remote.sala_prove"), "il telecomando resta quello di Android TV Remote", (await svc(f)).at(-1));
  /* preferite del telecomando disegnato */
  const pr = await f.evaluate(async k => { await import("./js/pages/media.js"); return (await import("./js/oggetti.js")) && 1; }, SP); ok(!!pr, "schede oggetto caricate");
  await p.close(); }

/* C) senza ADB l'app non si apre: lo dice, e spiega come fare */
{ const { p, f } = await apri({ mockTv: "1", mockTvNoAdb: "1", nduja_md_tv: SP, mockLayout: "" });
  await metti(f, { mdAgg: { [SP]: [{ p: "com.nowtv.it" }] } }); await p.waitForTimeout(500);
  await f.click('.md1ap[aria-label="Apri NOW"]'); await p.waitForTimeout(9800);
  ok((await svc(f)).some(x => x.includes("market://launch?id=com.nowtv.it")), "senza ADB prova col telecomando");
  ok(/NOW non si è aperta/.test(await testo(f, ".md1es")), "avviso «non si è aperta»"); await foto(p, "app-non-aperta");
  await f.click('[data-act="mdEsCome"]'); await p.waitForTimeout(500); ok(/Android Debug Bridge/.test(await testo(f)), "«Come fare» spiega l'integrazione"); await foto(p, "come-fare", false);
  await p.close(); }
{ const { p, f } = await apri({ mockTv: "apre", mockTvNoAdb: "1", nduja_md_tv: SP });
  await metti(f, { mdAgg: { [SP]: [{ p: "com.nowtv.it" }] } }); await p.waitForTimeout(500);
  await f.click('.md1ap[aria-label="Apri NOW"]'); await p.waitForTimeout(9500);
  ok(await f.locator(".md1es").count() === 0, "se il telecomando la apre: nessun avviso"); await p.close(); }

/* D) scelte vecchie: salvate sul doppione, si ritrovano; una TV sola resta uguale */
{ const { p, f } = await apri({ mockTv: "1", nduja_md_tv: SP + "_cast" });
  await metti(f, { mdPref: { [SP + "_cast"]: ["YouTube", "Netflix"] }, mdApp: { [SP]: ["Twitch"] }, jfTv: { [SP + "_cast"]: SP + "_jf" } }); await p.waitForTimeout(600);
  ok(await f.evaluate(k => document.querySelector(".md1ch.act")?.dataset.id === k, SP), "lo schermo scelto era il doppione: apre la TV unita");
  ok(await f.locator('.md1ap[aria-label="Apri Twitch"]').count() === 0, "app nascosta: resta nascosta");
  const C = await chips(f); ok(!C.includes(SP + "_jf"), "abbinamento Jellyfin fatto sul doppione: ancora valido", C);
  const L = await lay(f); ok(L.jfTv[SP + "_cast"] === SP + "_jf" && L.mdPref[SP + "_cast"].length === 2, "le scelte salvate non cambiano da sole");
  await p.close(); }
{ const { p, f } = await apri({ mockTv: "1", mockTvSola: "1", nduja_md_tv: SP });
  ok((await chips(f)).filter(x => /sala_prove/.test(x)).length === 1, "TV sola da una integrazione: una voce"); await modifica(f); await p.waitForTimeout(400);
  ok(!/sala prove/.test(await f.evaluate(() => [...document.querySelectorAll(".md1lgs")].map(x => x.innerText).join(" | "))), "nessun «collegato» per lei", await f.evaluate(() => [...document.querySelectorAll(".md1lgs")].map(x => x.innerText))); await p.close(); }

/* E) telefono e tablet */
for (const [w, h, n] of [[390, 844, "telefono"], [820, 1100, "tablet"]]) {
  const { p, f } = await apri({ mockTv: "1", nduja_md_tv: SP }, { w, h });
  await metti(f, { mdAdb: { [SP]: "media_player.box_demo" }, mdAgg: { [SP]: [{ p: "com.nowtv.it" }, { p: "it.rainet.androidtv" }, { p: "it.pallademo.tv", n: "Partite della domenica" }] } }); await p.waitForTimeout(500);
  await foto(p, "media-" + n); await modifica(f); await p.waitForTimeout(400); await foto(p, "media-modifica-" + n); await (await f.$(".card:has(.md1lgs)")).screenshot({ path: `${dir}/elenco-${n}${tema}.png` });
  await f.click('[data-act="mdAgEd"]'); await p.waitForTimeout(1800); await foto(p, "app-" + n, false);
  ok(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), n + ": niente scorrimento di lato"); await p.close(); }
await b.close(); console.log(errori ? `❌ ${errori} controlli falliti` : "✅ tutto bene"); process.exit(errori ? 1 : 0);
