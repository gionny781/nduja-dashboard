// Prova delle 📻 Radio della pagina Musica e delle 📰 Notizie nel saluto (0.8.26).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/radio.mjs [cartella per gli screenshot]
// Radio: preferite cercate su Radio Browser finto e con l'indirizzo, casse Alexa + Google Cast insieme (TuneIn sugli Echo, flusso sulle altre),
//   volume e ⏹, radio sveglia salvata nei dati della casa; package delle web radio finto (mockRadioPkg): stazioni, gruppo, sveglia; senza Radio Browser né Echo.
// Notizie: sensore Feedparser finto + Feedreader (nduja_dashboard/notizie), vecchie escluse, foglio con il riassunto senza HTML, meno movimento, nessuna fonte.
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let falliti = 0, errori = 0;
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
async function apri(ls = {}, pagina = "musica", o = {}) {
  const p = await b.newPage({ viewport: { width: o.w || 1280, height: o.h || 1000 }, reducedMotion: o.fermo ? "reduce" : "no-preference" });
  p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(ls => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, ls);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1400);
  return [p, f];
}
const clic = async (p, f, sel, ms = 500) => { await f.click(sel); await p.waitForTimeout(ms); };
const svcLog = p => p.evaluate(() => (window.mockSvc || []).slice());
const foto = (p, n) => DIR ? p.screenshot({ path: `${DIR}/${n}.png`, fullPage: true }) : null;

/* ---------- 1. preferite di 'Nduja ---------- */
{
  console.log("\n📻 preferite di 'Nduja");
  const [p, f] = await apri();
  ok(await f.$(".rd1") !== null, "la sezione Radio c'è in cima alla Musica");
  await clic(p, f, '[data-act="rdEd"]', 900);
  ok(await f.$('#sheet [data-act="rdBrApri"]') !== null, "✏️: le cartelle di Radio Browser");
  await clic(p, f, '#sheet [data-act="rdBrApri"]', 900);   // Popolari
  const n = await f.$$eval('#sheet [data-act="rdAgg"]', L => L.length);
  ok(n === 5, "Popolari: 5 stazioni da aggiungere (" + n + ")");
  for (let i = 0; i < 4; i++) { await clic(p, f, `#sheet [data-act="rdAgg"][data-i="${i}"]`, 500); }
  await f.fill("#rd1q", "classica"); await p.waitForTimeout(600);
  ok((await f.$$eval('#sheet [data-act="rdAgg"]', L => L.length)) === 1, "il filtro trova «Notturno Classica»");
  await f.fill("#rd1n", "Radio del Paese"); await f.fill("#rd1u", "https://esempio.invalid/flusso.mp3");
  await clic(p, f, '#sheet [data-act="rdAggUrl"]', 700);
  let L = await f.evaluate(async () => (await import("./js/core.js")).LAYOUT.radio?.preferite || []);
  ok(L.length === 5 && L[0].uuid && L[0].logo && L[4].url, "5 preferite salvate in LAYOUT.radio (con uuid, logo e indirizzo)");
  await clic(p, f, '#sheet [data-act="rdGiu"][data-i="0"]', 600);
  L = await f.evaluate(async () => (await import("./js/core.js")).LAYOUT.radio.preferite.map(x => x.nome));
  ok(L[0] === "Radio Collina" && L[1] === "Onda Uno", "↓ cambia l'ordine");
  await foto(p, "radio-modifica");
  await clic(p, f, '#sheet [data-act="sheetClose"]', 600);
  /* casse: un Echo e un Google Cast insieme */
  await clic(p, f, '[data-act="rdDove"]', 700);
  await clic(p, f, '#sheet [data-act="rdCassa"][data-id="media_player.echo_cucina"]', 400);
  await clic(p, f, '#sheet [data-act="rdCassa"][data-id="media_player.nest_studio"]', 400);
  await foto(p, "radio-casse");
  await clic(p, f, '#sheet [data-act="sheetClose"]', 500);
  await p.evaluate(() => { window.mockSvc = []; });
  await clic(p, f, '[data-act="rdSuona"][data-i="1"]', 1200);   // Onda Uno
  const S1 = await svcLog(p);
  ok(S1.some(x => /^media_player\.play_media .*"media_content_id":"Onda Uno".*"TUNEIN".*echo_cucina/.test(x)), "Echo: TuneIn con il nome");
  ok(S1.some(x => /^media_player\.play_media .*radio_browser\/9f1c0a2e-0001.*"music".*nest_studio/.test(x)), "Nest: il flusso di Radio Browser");
  ok(await f.$('.rd1t.on[data-i="1"]') !== null, "la stazione che suona è evidenziata");
  ok(await f.$(".rd1on input[data-chg=rdVol]") !== null, "volume e ⏹ sotto le stazioni");
  await foto(p, "radio-suona");
  await p.evaluate(() => { window.mockSvc = []; });
  await f.$eval(".rd1on input[data-chg=rdVol]", el => { el.value = 45; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(500);
  ok((await svcLog(p)).filter(x => /volume_set \{"volume_level":0.45\}/.test(x)).length === 2, "il volume va su tutte e due le casse");
  await p.evaluate(() => { window.mockSvc = []; });
  await clic(p, f, '[data-act="rdStop"]', 700);
  ok((await svcLog(p)).filter(x => /media_stop/.test(x)).length === 2, "⏹ ferma tutte e due");
  /* indirizzo su Nest; su Alexa un flusso senza nome TuneIn va comunque col nome */
  await p.evaluate(() => { window.mockSvc = []; });
  await clic(p, f, '[data-act="rdSuona"][data-i="4"]', 900);
  ok((await svcLog(p)).some(x => /play_media .*esempio.invalid\/flusso.mp3.*nest_studio/.test(x)), "una radio con l'indirizzo parte sul Nest");
  /* sveglia */
  await clic(p, f, '[data-act="rdSvNuova"]', 700);
  await f.$eval('#sheet input[data-chg="rdEdOra"]', el => { el.value = "06:30"; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await f.$eval('#sheet input[data-chg="rdEdFine"]', el => { el.value = "07:15"; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await clic(p, f, '#sheet [data-act="rdEdG"][data-g="5"]', 300);
  await f.selectOption('#sheet select[data-chg="rdEdSt"]', "2");
  await foto(p, "radio-sveglia-modifica");
  await clic(p, f, '#sheet [data-act="rdEdSalva"]', 900);
  const C = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa") || "{}").radio?.dati?.sveglie || []);
  ok(C.length === 1 && C[0].ora === "06:30" && C[0].fine === "07:15" && C[0].giorni.join() === "0,1,2,3,4,5" && C[0].stazione.nome === "Faro FM" && C[0].casse.length === 2,
    "sveglia salvata nei dati della casa: " + JSON.stringify(C[0] && { ora: C[0].ora, fine: C[0].fine, g: C[0].giorni, st: C[0].stazione.nome, casse: C[0].casse }));
  ok(await f.$(".rd1sv .rd1px") !== null, "la sveglia dice quando suona la prossima volta");
  await clic(p, f, '[data-act="rdSvOn"]', 700);
  ok((await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).radio.dati.sveglie[0].on)) === false, "si spegne con l'interruttore");
  await foto(p, "radio-sveglia");
  await p.close();
}
/* ---------- 2. telefono, chiaro ---------- */
{
  const [p, f] = await apri({ mockLayout: JSON.stringify({ configured: true, radio: { preferite: [{ nome: "Onda Uno", uuid: "9f1c0a2e-0001-4d5e-9a00-00000000a001" }, { nome: "Faro FM", uuid: "9f1c0a2e-0003-4d5e-9a00-00000000a003" }, { nome: "Radio del Paese", url: "https://esempio.invalid/x.mp3" }], casse: ["media_player.nest_studio"] } }), nduja_theme: "light" }, "musica", { w: 390, h: 844 });
  ok(await f.$$eval(".rd1t", L => L.length) === 3, "telefono: 3 stazioni dalle scelte della casa");
  ok(/Nest Mini studio/.test(await f.$eval(".rd1ds", el => el.textContent)), "le casse di partenza della casa");
  await foto(p, "radio-telefono-chiaro");
  await p.close();
}
/* ---------- 3. package delle web radio ---------- */
{
  console.log("\n📦 package delle web radio");
  const [p, f] = await apri({ mockRadioPkg: "1" });
  const N = await f.$$eval(".rd1t > b", L => L.map(x => x.textContent.trim()));
  ok(N.join("|") === "ONDA UNO|RADIO COLLINA|FARO FM|MIX DEMO", "le stazioni del package senza le righe «-- … --»: " + N.join(", "));
  ok(await f.$('.rd1t.on[data-i="1"]') !== null, "quella accesa (RADIO COLLINA) è evidenziata");
  ok(await f.$('.rd1t[data-i="1"] img') !== null, "con il logo del sensore del package");
  ok((await f.$$eval(".rd1t img", L => L.length)) === 3, "i loghi di tutte le stazioni dal file del package, non solo di quella che suona");
  await p.evaluate(() => { window.mockSvc = []; });
  await clic(p, f, '[data-act="rdPkg"][data-i="2"]', 800);
  const S2 = await svcLog(p);
  ok(S2.some(x => /input_select.select_option \{"option":"FARO FM"\}.*stazioni_radio_alexa/.test(x)), "un tocco cambia la stazione del package");
  ok(!S2.some(x => /media_player.play_media/.test(x)), "e non manda niente alle casse da sola (lo fa il package)");
  await p.evaluate(() => { window.mockSvc = []; });
  await f.$eval(".rd1on input[data-chg=rdPkgVol]", el => { el.value = 60; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(400);
  ok((await svcLog(p)).some(x => /input_number.set_value \{"value":0.6\}.*volume_radio_alexa/.test(x)), "volume del package");
  await clic(p, f, '[data-act="rdPkgCassa"][data-v="Echo Pop di Mario"]', 1300);
  const g = await f.evaluate(async () => (await import("./js/core.js")).S["group.multiroom_alexa"].attributes.entity_id);
  ok(g.includes("media_player.echo_pop_corridoio"), "multiroom: la cassa entra nel gruppo del package (" + g.join(", ") + ")");
  ok(await f.$('[data-act="rdPkgSv"]') !== null && await f.$('input[data-id="input_datetime.ora_sveglia_alexa_on"]') !== null, "la sveglia è quella del package");
  await p.evaluate(() => { window.mockSvc = []; });
  await f.$eval('input[data-id="input_datetime.ora_sveglia_alexa_on"]', el => { el.value = "06:10"; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(400);
  ok((await svcLog(p)).some(x => /input_datetime.set_datetime \{"time":"06:10:00"\}/.test(x)), "cambia l'ora della sveglia del package");
  ok((await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa") || "{}").radio)) == null, "nessuna seconda sveglia di 'Nduja");
  await foto(p, "radio-package");
  await clic(p, f, '[data-act="rdEd"]', 800);
  await f.$eval('#sheet input[data-chg="rdLogoPkg"][data-v="FARO FM"]', el => { el.value = "/local/loghi/faro.png"; el.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(700);
  ok(await f.evaluate(async () => (await import("./js/core.js")).LAYOUT.radio?.loghiPkg?.["alexa|FARO FM"]) === "/local/loghi/faro.png", "✏️: un logo scelto a mano per una stazione del package");
  await foto(p, "radio-package-loghi");
  await clic(p, f, '#sheet [data-act="rdPkgUsa"]', 900);
  ok(await f.evaluate(async () => (await import("./js/core.js")).LAYOUT.radio?.noPacchetto === true), "✏️: l'interruttore passa alle preferite di 'Nduja");
  await clic(p, f, '#sheet [data-act="sheetClose"]', 500);
  ok(await f.$('[data-act="rdPkg"]') === null, "senza package: le preferite di 'Nduja");
  await p.close();
}
/* ---------- 4. senza Radio Browser né Echo: solo «come averla» ---------- */
{
  const [p, f] = await apri({ mockNoRadioBrowser: "1", mockNoEcho: "1" });
  const tx = await f.$eval(".rd1", el => el.textContent).catch(() => "");
  ok(/Radio Browser/.test(tx) && await f.$(".rd1 .rd1t") === null, "senza Radio Browser né Echo: la riga «come averla»");
  await p.close();
}

/* ---------- 5. notizie ---------- */
{
  console.log("\n📰 notizie nel saluto");
  for (const [mis, w, h, tema] of [["m", 1280, 900, ""], ["g", 1024, 1000, "light"], ["p", 390, 844, ""]]) {
    const [p, f] = await apri({ mockLayout: JSON.stringify({ configured: true, home: { saluto: { misura: mis } } }), ...(tema ? { nduja_theme: tema } : {}) }, "home", { w, h });
    const T = await f.$$eval(".nz1g:first-child .nz1i", L => L.map(x => x.textContent));
    ok(T.length === 15, `saluto ${mis}: 15 titoli in fila (${T.length})`);
    ok(!T.some(x => /vecchia/.test(x)), `saluto ${mis}: niente notizie di più di 24 ore`);
    ok(T.some(x => /GAZZETTA DELLA VALLE|Gazzetta della Valle/i.test(x)) && T.some(x => /Notizie del Borgo/i.test(x)), `saluto ${mis}: il nome della fonte (due fonti)`);
    await foto(p, `notizie-${mis}-${w}${tema ? "-chiaro" : ""}`);
    await p.close();
  }
  const [p, f] = await apri({}, "home");
  const anim = await f.$eval(".nz1t", el => getComputedStyle(el).animationName);
  ok(anim === "nz1", "i titoli scorrono");
  await f.hover(".nz1"); await p.waitForTimeout(200);
  ok(await f.$eval(".nz1t", el => getComputedStyle(el).animationPlayState) === "paused", "si ferma passandoci sopra");
  await clic(p, f, '.nz1g:first-child .nz1i[data-i="0"]', 900);
  const sh = await f.$eval("#sheet", el => el.innerHTML);
  ok(/Ultime notizie/.test(sh) && /Apri l'articolo/.test(sh) && /target="_blank"/.test(sh), "tocco → foglio «Ultime notizie» con «Apri l'articolo» in una nuova scheda");
  ok(!/&lt;b&gt;|<b>inventata|<img src="x"/.test(sh) && /Una notizia inventata/.test(sh), "riassunto senza HTML");
  await foto(p, "notizie-foglio");
  await clic(p, f, '#sheet [data-act="sheetClose"]', 400);
  /* ✏️ del saluto: fonti e velocità */
  await f.evaluate(() => { document.querySelector('[data-act="edToggle"]')?.click(); }); await p.waitForTimeout(700);
  await f.evaluate(async () => (await import("./js/core.js")).ACT.hmCfg()); await p.waitForTimeout(800);
  ok(await f.$$eval('#sheet [data-act="nzFonte"]', L => L.length) === 2, "✏️ del saluto: le due fonti");
  await clic(p, f, '#sheet [data-act="nzFonte"]', 800);
  const nz = await f.evaluate(async () => (await import("./js/core.js")).LAYOUT.home?.saluto?.notizie);
  ok(Array.isArray(nz?.fonti) && nz.fonti.length === 1, "spegnere una fonte: " + JSON.stringify(nz));
  await clic(p, f, '#sheet [data-act="nzVel"][data-v="l"]', 700);
  ok(await f.evaluate(async () => (await import("./js/core.js")).LAYOUT.home.saluto.notizie.vel) === "l", "velocità Lenta per la casa");
  await clic(p, f, '#sheet [data-act="nzVelQui"][data-v="v"]', 500);
  ok(await p.evaluate(() => localStorage.getItem("nduja_nzVel")) === "v", "velocità Veloce solo qui");
  await foto(p, "notizie-modifica");
  await p.close();
}
{
  const [p, f] = await apri({}, "home", { fermo: true });
  ok(await f.$(".nz1.fermo") !== null && await f.$(".nz1t") === null, "meno movimento: un titolo alla volta");
  const a = await f.$eval(".nz1 .nz1i", el => el.textContent);
  await p.waitForTimeout(6500);
  const b2 = await f.$eval(".nz1 .nz1i", el => el.textContent);
  ok(a !== b2, "dopo 6 secondi cambia titolo");
  await p.close();
}
{
  const [p, f] = await apri({ mockNoNotizie: "1" }, "home");
  ok(await f.$(".nz1") === null, "senza fonti: niente riga");
  await f.evaluate(() => { document.querySelector('[data-act="edToggle"]')?.click(); }); await p.waitForTimeout(600);
  await f.evaluate(async () => (await import("./js/core.js")).ACT.hmCfg()); await p.waitForTimeout(900);
  const sh = await f.$eval("#sheet", el => el.textContent);
  ok(/Feedreader/.test(sh) && /ansait_rss/.test(sh), "✏️ del saluto spiega come aggiungere le fonti");
  await foto(p, "notizie-nessuna");
  await p.close();
}
await b.close();
console.log(`\n${falliti ? "✗ " + falliti + " prove non passate" : "✓ tutte le prove passate"}${errori ? " · " + errori + " PAGEERR" : ""}`);
if (falliti || errori) process.exit(1);
