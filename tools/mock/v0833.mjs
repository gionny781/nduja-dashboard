// Prove della 0.8.33: 🖨️ stampante 3D Bambu Lab (#5) e 🤖 mappa del robot a tutto schermo (#25).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0833.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0833";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ko = m => { errori++; console.log("❌", m); }, okk = m => console.log("✅", m);
const tema = process.env.L ? "-chiaro" : "";
async function apri(ls, { w = 1280, h = 1000, pagina = "stampante3d", mobile = false } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: mobile });
  p.on("pageerror", e => ko("PAGEERR " + e.message));
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f };
}
const conta = (f, sel) => f.evaluate(s => document.querySelectorAll(s).length, sel);
const testo = (f, sel) => f.evaluate(s => [...document.querySelectorAll(s)].map(x => x.textContent.replace(/\s+/g, " ").trim()).join(" | "), sel);
const svc = p => p.evaluate(() => (window.mockSvc || []).slice());

/* ---------- A) in stampa: scheda, avanzamento, bobine, telecamera, comandi ---------- */
for (const [w, h, nome, mobile] of [[1280, 1000, "desktop", false], [820, 1180, "tablet", true], [390, 844, "telefono", true]]) {
  const { p, f } = await apri({}, { w, h, mobile });
  if (nome === "desktop") {
    (await conta(f, ".p3")) === 1 ? okk("A: una scheda per la stampante") : ko("A: schede " + await conta(f, ".p3"));
    const pr = await testo(f, ".p3p");
    /45%/.test(pr) && /112 \/ 250/.test(pr) ? okk("A: 45% · strato 112 / 250") : ko("A: avanzamento " + pr);
    /Finisce alle/.test(await testo(f, ".p3f")) ? okk("A: ora di fine e tempo rimanente") : ko("A: frase " + await testo(f, ".p3f"));
    (await conta(f, ".p3b")) === 4 ? okk("A: AMS con 4 bobine") : ko("A: bobine " + await conta(f, ".p3b"));
    (await conta(f, ".p3b.on")) === 1 ? okk("A: una bobina in uso") : ko("A: bobine in uso " + await conta(f, ".p3b.on"));
    (await conta(f, '.p3c[data-act="camLive"]')) ? okk("A: telecamera con il lettore delle Telecamere") : ko("A: niente telecamera");
    (await conta(f, ".p3t")) === 3 ? okk("A: ugello, piatto e camera") : ko("A: temperature " + await conta(f, ".p3t"));
    /* Stop: il primo tocco chiede conferma */
    await f.click('[data-act="p3Cmd"][data-k="stop"]'); await p.waitForTimeout(300);
    (await svc(p)).some(x => x.startsWith("button.press")) ? ko("A: Stop partito senza conferma") : okk("A: Stop chiede conferma");
    await p.screenshot({ path: `${dir}/a-stop-conferma${tema}.png` });
    await f.click('[data-act="p3Cmd"][data-k="stop"]'); await p.waitForTimeout(600);
    (await svc(p)).some(x => /button\.press .*stop_printing/.test(x)) ? okk("A: Stop dopo il secondo tocco") : ko("A: Stop non chiamato " + JSON.stringify(await svc(p)));
    await f.waitForTimeout(400);
    /Pronta/.test(await testo(f, ".p3 .tag")) ? okk("A: dopo lo Stop è «Pronta»") : ko("A: stato dopo Stop " + await testo(f, ".p3 .tag"));
    await p.close();
    /* Pausa → Riprendi */
    const r = await apri({});
    await r.f.click('[data-act="p3Cmd"][data-k="pausa"]'); await r.p.waitForTimeout(800);
    (await conta(r.f, '[data-act="p3Cmd"][data-k="riprendi"]')) ? okk("A: Pausa → compare Riprendi") : ko("A: niente Riprendi");
    await r.f.click('[data-act="p3Vel"][data-v="sport"]'); await r.p.waitForTimeout(500);
    (await svc(r.p)).some(x => /select\.select_option \{"option":"sport"\}/.test(x)) ? okk("A: velocità Sport") : ko("A: velocità");
    /* telecamera: si apre il lettore */
    await r.f.click(".p3c"); await r.p.waitForTimeout(1500);
    (await conta(r.f, '#sheet .vp1[data-cam="camera.stampante_officina_camera"]')) ? okk("A: diretta della telecamera nel foglio") : ko("A: lettore non aperto");
    await r.p.screenshot({ path: `${dir}/a-telecamera${tema}.png` });
    await r.p.close();
    /* ✏️ */
    const e = await apri({});
    await e.f.evaluate(() => document.querySelector('[data-act="edToggle"]')?.click()); await e.p.waitForTimeout(800);
    (await conta(e.f, '[data-chg="p3Fine"]')) ? okk("A: ✏️ ore dell'avviso «Stampa finita»") : ko("A: niente campo in ✏️");
    await e.p.screenshot({ path: `${dir}/a-modifica${tema}.png`, fullPage: true });
    await e.p.close();
    continue;
  }
  await p.screenshot({ path: `${dir}/a-${nome}${tema}.png`, fullPage: true });
  const largo = await f.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2);
  largo ? ko(`A: ${nome} scorre in orizzontale`) : okk(`A: ${nome} senza scorrimento orizzontale`);
  await p.close();
}
{ const { p } = await apri({}); await p.screenshot({ path: `${dir}/a-desktop${tema}.png`, fullPage: true }); await p.close(); }

/* ---------- B) finita, C) errore, D) due stampanti: pagina e avvisi della Home ---------- */
for (const [modo, atteso, avviso] of [["finita", /Finita/, /Stampa finita/], ["errore", /Errore/, /Errore della stampante/], ["pausa", /In pausa/, null], ["ferma", /Pronta/, null]]) {
  const { p, f } = await apri({ mockBambu: modo });
  const tg = await testo(f, ".p3 .tag");
  atteso.test(tg) ? okk(`B: ${modo} → ${tg}`) : ko(`B: ${modo} → ${tg}`);
  if (modo === "errore") /aggrovigliato/.test(await testo(f, ".p3e")) ? okk("C: il testo dell'errore è nella scheda") : ko("C: testo errore");
  await p.screenshot({ path: `${dir}/b-${modo}${tema}.png`, fullPage: true });
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1500);
  const av = await testo(f, ".av3");
  if (avviso) avviso.test(av) ? okk(`B: avviso nella Home (${modo})`) : ko(`B: avviso mancante (${modo}): ${av.slice(0, 200)}`);
  else /stampa|stampante/i.test(av) ? ko(`B: avviso che non dovrebbe esserci (${modo})`) : okk(`B: nessun avviso (${modo})`);
  await p.close();
}
{ const { p, f } = await apri({ mockBambu: "due" });
  (await conta(f, ".p3")) === 2 ? okk("D: due stampanti, due schede") : ko("D: schede " + await conta(f, ".p3"));
  /Bobina esterna/.test(await testo(f, ".p3ah")) ? okk("D: bobina esterna della seconda") : ko("D: bobina esterna");
  await p.close(); }
/* ---------- E) senza Bambu: niente pagina, voce in «Cosa puoi aggiungere» ---------- */
{ const { p, f } = await apri({ mockNoBambu: "1" }, { pagina: "home" });
  const menu = await testo(f, ".rail"); /Stampa 3D/.test(menu) ? ko("E: la pagina c'è senza stampante") : okk("E: senza stampante niente pagina");
  await f.evaluate(() => location.hash = "aggiungi"); await p.waitForTimeout(1500);
  /Stampante 3D/.test(await testo(f, "#main")) ? okk("E: voce in «Cosa puoi aggiungere»") : ko("E: voce mancante");
  await p.close(); }
/* ---------- F) avvisi sul telefono: la voce «Stampa 3D» e il trigger ---------- */
{ const { p, f } = await apri({}, { pagina: "home" });
  await f.click('[data-act="avNotif"]'); await p.waitForTimeout(700);
  /Stampa 3D finita/.test(await testo(f, "#sheet")) ? okk("F: «Stampa 3D finita» tra gli avvisi sul telefono") : ko("F: voce mancante nel foglio 📱");
  await p.close(); }

/* ---------- G) robot: mappa a tutto schermo, Grande ---------- */
for (const [w, h, nome, mobile] of [[1280, 900, "desktop", false], [390, 844, "telefono", true], [844, 390, "telefono-orizzontale", true]]) {
  const { p, f } = await apri({}, { w, h, pagina: "robot", mobile });
  await f.click('.vac1 [data-act="vacMapFull"]'); await p.waitForTimeout(600);
  (await conta(f, ".vmf1")) ? okk(`G: mappa a tutto schermo (${nome})`) : ko(`G: visore non aperto (${nome})`);
  if (nome === "desktop") {
    const t0 = await f.evaluate(() => document.querySelector(".vmf1s img").style.transform);
    await f.hover(".vmf1s"); await p.mouse.wheel(0, -400); await p.waitForTimeout(300);
    const t1 = await f.evaluate(() => document.querySelector(".vmf1s img").style.transform);
    /scale\((1\.[5-9]|[2-8])/.test(t1) && t1 !== t0 ? okk("G: la rotellina ingrandisce: " + t1) : ko("G: rotellina " + t0 + " → " + t1);
    const r = await f.evaluate(() => { const b = document.querySelector(".vmf1s").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const fr = await p.evaluate(() => { const e = document.querySelector("iframe").getBoundingClientRect(); return [e.left, e.top]; });
    await p.mouse.move(fr[0] + r[0], fr[1] + r[1]); await p.mouse.down(); await p.mouse.move(fr[0] + r[0] + 120, fr[1] + r[1] + 60, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
    const t2 = await f.evaluate(() => document.querySelector(".vmf1s img").style.transform);
    /translate\((?!0px,0px)/.test(t2) ? okk("G: trascina per spostarsi: " + t2) : ko("G: trascinamento " + t2);
    await f.click('.vmf1k [data-z="r"]'); await p.waitForTimeout(300);
    (await f.evaluate(() => document.querySelector(".vmf1").classList.contains("rot"))) ? okk("G: 🔄 gira la mappa") : ko("G: rotazione");
    await p.screenshot({ path: `${dir}/g-zoom${tema}.png` });
    /* si aggiorna dal vivo: la telecamera della mappa viene richiesta di nuovo */
    const s0 = await f.evaluate(() => document.querySelector(".vmf1s img").src); await p.waitForTimeout(4600);
    const s1 = await f.evaluate(() => document.querySelector(".vmf1s img").src);
    s1 !== s0 ? okk("G: l'immagine si aggiorna da sola") : ko("G: immagine ferma " + s0);
    await f.click('.vmf1k [data-z="x"]'); await p.waitForTimeout(300);
    (await conta(f, ".vmf1")) ? ko("G: ✕ non chiude") : okk("G: ✕ chiude");
    await f.click('.vac1 [data-act="vacMapFull"]'); await p.waitForTimeout(400); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
    (await conta(f, ".vmf1")) ? ko("G: Esc non chiude") : okk("G: Esc chiude");
    /* ✏️ → Grande */
    await f.click('[data-act="vacEdit"]'); await p.waitForTimeout(500);
    await p.screenshot({ path: `${dir}/g-modifica${tema}.png` });
    await f.click('[data-act="vacMapDim"][data-v="1"]'); await p.waitForTimeout(800);
    await f.evaluate(() => document.querySelector('[data-act="sheetClose"]')?.click()); await p.waitForTimeout(600);
    (await conta(f, ".vac1 > img.vm1.grande")) ? okk("G: mappa Grande, larga quanto la scheda") : ko("G: mappa grande mancante");
    await p.screenshot({ path: `${dir}/g-grande${tema}.png`, fullPage: true });
  } else {
    /* pizzica con due dita (eventi touch) */
    const cdp = await p.context().newCDPSession(p);
    const fr = await p.evaluate(() => { const e = document.querySelector("iframe").getBoundingClientRect(); return [e.left, e.top]; });
    const cx = fr[0] + w / 2, cy = fr[1] + h / 2;
    const tocca = async (type, d) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
    await tocca("touchStart", 30); for (const d of [50, 80, 110, 140]) await tocca("touchMove", d); await tocca("touchEnd", 0); await p.waitForTimeout(300);
    const tr = await f.evaluate(() => document.querySelector(".vmf1s img").style.transform);
    /scale\(([2-8]|1\.[5-9])/.test(tr) ? okk(`G: pizzica per ingrandire (${nome}): ${tr}`) : ko(`G: pizzico (${nome}): ${tr}`);
    await p.screenshot({ path: `${dir}/g-${nome}${tema}.png` });
  }
  await p.close();
}
/* la scheda grande del robot: 🗺️ e tocco sulla mappa */
{ const { p, f } = await apri({}, { pagina: "home" });
  await f.evaluate(() => document.querySelector('[data-act="ogApri"][data-k^="robot:"]')?.click()); await p.waitForTimeout(800);
  if (await conta(f, '[data-act="ogMappa"]')) { await f.click('[data-act="ogMappa"]'); await p.waitForTimeout(500);
    await f.click('#sheet .og1mp[data-act="vacMapFull"]').catch(() => {}); await p.waitForTimeout(500);
    (await conta(f, ".vmf1")) ? okk("G: anche dalla scheda grande del robot") : ko("G: dalla scheda grande non si apre"); }
  else console.log("   (scheda grande del robot non trovata nella Home: salto)");
  await p.close(); }

await b.close();
console.log(errori ? `\n${errori} controlli non passati` : "\nTutto ok");
process.exit(errori ? 1 : 0);
