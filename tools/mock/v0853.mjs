// Prove della 0.8.53: ⚙️ Impostazioni come elenco corto, una sezione alla volta, con la ricerca.
// Controlla che nessun comando di prima sia andato perso (con VECCHIA=http://localhost:8766 accesa su una copia della 0.8.52).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0853.mjs [cartella]
// Variabili: L=1 tema chiaro. Esce con 1 se un controllo non passa o se la pagina dà errori (PAGEERR).
import { chromium } from "playwright-core";
const dir = process.argv[2] || "/tmp/v0853";
await import("node:fs").then(fs => fs.mkdirSync(dir, { recursive: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0; const ko = m => { errori++; console.log("❌", m); }, okk = m => console.log("✅", m), vero = (c, m, x = "") => c ? okk(m) : ko(m + " " + x);
const tema = process.env.L ? "-chiaro" : "";
async function apri(ls, { w = 390, h = 844, pagina = "impostazioni", base = "http://localhost:8765" } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  p.on("pageerror", e => ko("PAGEERR " + e.message));
  await p.goto(base + "/tools/mock/host.html");
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1500);
  return { p, f };
}
const comandi = f => f.evaluate(() => [...document.querySelectorAll("#main [data-act], #main [data-chg]")].map(x => (x.dataset.act ? "act " + x.dataset.act + (["go", "goEdit"].includes(x.dataset.act) ? " " + x.dataset.id : "") : "chg " + x.dataset.chg)));
const sez = f => f.evaluate(() => [...document.querySelectorAll("[data-sez]")].map(x => x.dataset.sez));
const testo = (f, s) => f.evaluate(s => document.querySelector(s)?.innerText || "", s);
const lunga = f => f.evaluate(() => document.documentElement.scrollHeight);

for (const [ruolo, ls] of [["amministratore", { mockApp: "1" }], ["utente", { mockApp: "1", mockNoAdmin: "1" }], ["senza app", {}]]) {
  const { p, f } = await apri(ls);
  const alta = await lunga(f), K = await sez(f);
  vero(alta < 844 * (ruolo === "utente" ? 2 : 2.6), `${ruolo}: elenco corto (${alta}px, ${(alta / 844).toFixed(1)} schermate, ${K.length} sezioni)`);
  await p.screenshot({ path: `${dir}/elenco-${ruolo.replace(" ", "-")}${tema}.png`, fullPage: true });
  const visti = new Set(await comandi(f));
  for (const k of K) {
    const apre = await f.evaluate(k => document.querySelector(`#im-${k}>.im1t`).dataset.act, k);
    if (apre !== "imApri") continue;
    await f.click(`#im-${k}>.im1t`); await p.waitForTimeout(700);
    const st = await f.evaluate(k => ({ aperte: document.querySelectorAll(".im1.on").length, testo: document.querySelector(`#im-${k} .im1c`)?.innerText.length || 0, largo: document.documentElement.scrollWidth <= innerWidth + 1, y: document.querySelector(`#im-${k}`).getBoundingClientRect().top }), k);
    if (!(st.aperte === 1 && st.testo > 30 && st.largo && st.y >= -2 && st.y < 700)) ko(`${ruolo}: ${k} ` + JSON.stringify(st));
    for (const c of await comandi(f)) visti.add(c);
    if (ruolo === "amministratore") await p.screenshot({ path: `${dir}/s-${k}${tema}.png` });
  }
  okk(`${ruolo}: ogni sezione si apre da sola, una alla volta`);
  if (process.env.VECCHIA) {
    const v = await apri(ls, { base: process.env.VECCHIA }), prima = new Set(await comandi(v.f));
    const persi = [...prima].filter(c => !visti.has(c));
    vero(!persi.length, `${ruolo}: nessun comando perso (${prima.size} di prima)`, persi.join(", "));
    console.log(`   prima ${await lunga(v.f)}px, adesso ${alta}px`); await v.p.close();
  }
  await p.close();
}
/* ricerca */
{
  const { p, f } = await apri({ mockApp: "1" });
  const cerca = async q => { await f.fill("#imq", q); await p.waitForTimeout(400); return sez(f); };
  for (const [q, k] of [["salvaschermo", "salvaschermo"], ["natale", "personalizza"], ["scuro", "tema"], ["chiosco", "grafica"], ["telegram", "notifiche"], ["sfondo", "aspetto"], ["perché", null], ["PIÙ GRANDE", null], ["citta zzz", null]]) {
    const r = await cerca(q); if (k) vero(r.includes(k), `ricerca «${q}» → ${k}`, r.join(",")); }
  vero(/Niente con queste parole/.test(await testo(f, "#main")), "ricerca senza risultati: lo dice");
  await cerca("natale"); await p.screenshot({ path: `${dir}/ricerca${tema}.png` });
  vero(/Natale/.test(await testo(f, "#im-personalizza small")), "la ricerca dice cosa ha trovato dentro");
  vero(await f.evaluate(() => document.activeElement?.id === "imq"), "scrivendo il campo non perde il cursore");
  await f.click("#im-personalizza>.im1t"); await p.waitForTimeout(500);
  vero(await f.evaluate(() => !!document.querySelector('#im-personalizza [data-act="natCfg"]')), "dal risultato si apre la sezione");
  await cerca(""); await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(900); await f.evaluate(() => location.hash = "impostazioni"); await p.waitForTimeout(900);
  vero(await f.evaluate(() => !document.querySelector(".im1.on")), "tornando nelle Impostazioni è tutto richiuso");
  /* i comandi funzionano dentro la sezione e resta aperta */
  await f.click("#im-tema>.im1t"); await p.waitForTimeout(500); await f.click('#im-tema [data-act="txSet"][data-v="1"]'); await p.waitForTimeout(600);
  vero(await f.evaluate(() => !!document.querySelector("#im-tema.on .act[data-act=txSet][data-v='1']")), "si cambia un'impostazione e la sezione resta aperta");
  await f.click("#im-guida>.im1t"); await p.waitForTimeout(500); await f.click('[data-act="wzGo"][data-v="1"]'); await p.waitForTimeout(700);
  vero(await f.evaluate(() => document.querySelectorAll(".wz1").length === 1 && /act/.test(document.querySelectorAll(".wz-steps button")[1].className)), "la configurazione guidata va avanti nella sua sezione");
  await p.reload(); await p.waitForTimeout(3500);
  const f2 = p.frames()[1]; await f2.evaluate(() => location.hash = "impostazioni"); await p.waitForTimeout(1200);
  vero(await f2.evaluate(() => document.querySelectorAll(".wz1").length === 1 && !document.querySelector("#im-guida") && document.querySelector(".g").firstElementChild.classList.contains("wz1")), "lasciata a metà: riparte in cima");
  await p.close();
}
/* dalle altre pagine alla sezione giusta; fogli diretti */
{
  const { p, f } = await apri({ mockApp: "1" }, { pagina: "home" });
  await f.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "impVai"; x.dataset.v = "aggiungi"; x.id = "prova"; document.body.append(x); x.click(); }); await p.waitForTimeout(1800);
  const y = await f.evaluate(() => document.querySelector("#im-aggiungi.on")?.getBoundingClientRect().top);
  vero(y != null && y > -5 && y < 400, "da un'altra pagina si apre la sezione giusta, in vista", String(y));
  for (const [k, act] of [["copie", "cpApri"], ["backup", "bkApri"], ["segnala", "sgApri"]]) {
    await f.click(`#im-${k}>.im1t`); await p.waitForTimeout(900);
    vero(await f.evaluate(() => document.querySelector("#sheet").classList.contains("open")), `${k}: apre subito il suo foglio (${act})`);
    await f.evaluate(() => document.querySelector('#sheet [data-act="sheetClose"]').click()); await p.waitForTimeout(400);
  }
  await f.click("#im-notifiche>.im1t"); await p.waitForTimeout(900);
  vero(await f.evaluate(() => location.hash) === "#notifiche", "🔔 porta alla pagina Notifiche");
  await p.close();
}
{ const { p, f } = await apri({ mockApp: "1" }, { w: 1280, h: 900 }); await p.screenshot({ path: `${dir}/desktop${tema}.png`, fullPage: true });
  await f.click("#im-tema>.im1t"); await p.waitForTimeout(700); await p.screenshot({ path: `${dir}/desktop-tema${tema}.png` }); await p.close(); }
await b.close();
console.log(errori ? `\n${errori} controlli non passati` : "\nTutto a posto");
process.exit(errori ? 1 : 0);
