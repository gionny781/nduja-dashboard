// Prova dei badge in alto (0.8.8, #1) e del riassunto con il meteo di domani e la pioggia in arrivo (#9), sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/prova_badge.mjs [cartella-per-le-schermate]
// Controlla: pillola dell'allarme in tutti gli stati e con due centrali, modalità delle telecamere Arlo (base aarlo), registrazione e privacy,
// tocchi verso Sicurezza e Telecamere, scelta dei badge in ✏️, pillola della potenza con le soglie (arancione, rossa con ⚠️, prese staccate),
// percentuali regolabili usate anche dalla lancetta, riassunto con domani e pioggia tra 3 ore, allerte DPC nel riassunto, tempi con 3000 entità.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0, prove = 0;
const ok = (c, msg) => { prove++; if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });

async function apri(ls = {}, { w = 1280, h = 900, pagina = "home", tema = "", extra = {} } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, ...extra }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, tema]) => { localStorage.clear(); if (tema) localStorage.setItem("nduja_theme", tema); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }, [ls, tema]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1300);
  return { p, f, log };
}
const strip = f => f.evaluate(() => document.querySelector("#strip")?.innerText.replace(/\s+/g, " ") || "");
const pill = (f, sel) => f.evaluate(s => { const e = document.querySelector("#strip " + s); return e ? { tx: e.innerText.replace(/\s+/g, " ").trim(), cls: e.className, title: e.title, vis: getComputedStyle(e).display !== "none" } : null; }, sel);
const shot = async (p, nome, full = false) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: full }); };
const ent = o => JSON.stringify(o);

/* 1) allarme e telecamere: Alarmo disinserito, base Arlo «fuori casa», una telecamera che registra */
{
  const { p, f, log } = await apri();
  const a = await pill(f, ".bd1:not(.bd1c)"), c = await pill(f, ".bd1.bd1c");
  ok(a && /🔓 Disinserito/.test(a.tx) && /off/.test(a.cls), "allarme: «🔓 Disinserito» (" + a?.tx + ")");
  ok(c && /📷 🚶 ?Fuori casa/.test(c.tx) && /⏺️ 1/.test(c.tx), "telecamere: «📷 🚶 Fuori casa» e una che registra (" + c?.tx + ")");
  ok(!/Base Arlo/.test(a.title), "la base Arlo non finisce nel badge dell'allarme");
  const ordine = await f.evaluate(() => [...document.querySelectorAll("#strip .pillv")].slice(0, 3).map(e => e.className));
  ok(ordine.some(c => /bd1/.test(c)), "le pillole dell'allarme e delle telecamere sono tra le prime");
  await shot(p, "badge-scuro-1280");
  await f.click("#strip .bd1:not(.bd1c)"); await p.waitForTimeout(900);
  ok(await f.evaluate(() => location.hash) === "#sicurezza", "tocco sull'allarme → Sicurezza");
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(900);
  await f.click("#strip .bd1.bd1c"); await p.waitForTimeout(900);
  ok(await f.evaluate(() => location.hash) === "#telecamere", "tocco sulle telecamere → Telecamere");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}

/* 2) tutti gli stati dell'allarme */
const STATI = [["armed_home", /🛡️ Inserito in casa/, "on"], ["armed_away", /🛡️ Inserito fuori casa/, "on"], ["armed_night", /🛡️ Inserito notte/, "on"],
  ["arming", /⏳ In inserimento/, "at"], ["pending", /⏳ Sta per scattare/, "at"], ["triggered", /🚨 Scattato!/, "ko"], ["disarmed", /🔓 Disinserito/, "off"], ["unavailable", /Non raggiungibile/, "na"]];
{
  const { p, f } = await apri();
  for (const [s, re, cls] of STATI) {
    await f.evaluate(s => window.parent.mockStati({ c: { "alarm_control_panel.alarmo": { "+": { s } } } }), s); await p.waitForTimeout(700);
    const a = await pill(f, ".bd1:not(.bd1c)");
    ok(a && re.test(a.tx) && a.cls.split(" ").includes(cls), `allarme ${s}: «${a?.tx}» (${cls})`);
    if (s === "triggered") { ok(/pr1/.test(a.cls), "scattato: si vede sempre, anche sul telefono"); await shot(p, "badge-scattato"); }
  }
  await p.close();
}

/* 3) due centrali: la peggiore e quante */
{
  const { p, f } = await apri({ mockAllarme2: "triggered" });
  let a = await pill(f, ".bd1:not(.bd1c)");
  ok(a && /🚨 Scattato! ?1\/2/.test(a.tx), "due centrali, una scattata: «🚨 Scattato! 1/2» (" + a?.tx + ")");
  ok(/Alarmo: Disinserito/.test(a.title) && /Allarme garage: Scattato/.test(a.title), "il suggerimento dice lo stato di tutte e due");
  await f.evaluate(() => window.parent.mockStati({ c: { "alarm_control_panel.allarme_garage": { "+": { s: "disarmed" } } } })); await p.waitForTimeout(700);
  a = await pill(f, ".bd1:not(.bd1c)");
  ok(a && /🔓 Disinserito ?2$/.test(a.tx), "due centrali disinserite: «🔓 Disinserito 2» (" + a?.tx + ")");
  await f.evaluate(() => window.parent.mockStati({ c: { "alarm_control_panel.allarme_garage": { "+": { s: "armed_away" } } } })); await p.waitForTimeout(700);
  a = await pill(f, ".bd1:not(.bd1c)");
  ok(a && /Inserito fuori casa ?1\/2/.test(a.tx), "una inserita e una no: vince l'inserita (" + a?.tx + ")");
  await p.close();
}

/* 4) modalità delle telecamere Arlo, privacy, nessuna modalità */
{
  const { p, f } = await apri();
  for (const [s, re] of [["armed_home", /🏠 ?In casa/], ["disarmed", /💤 ?Disattivate/], ["armed_night", /🌙 ?Notte/], ["Casa vacanze", /🎛️ ?Casa vacanze/], ["triggered", /🚨 ?Allarme!/]]) {
    await f.evaluate(s => window.parent.mockStati({ c: { "alarm_control_panel.aarlo_base_arlo": { "+": { s } } } }), s); await p.waitForTimeout(700);
    const c = await pill(f, ".bd1.bd1c"); ok(c && re.test(c.tx), `telecamere ${s}: «${c?.tx}»`);
  }
  await f.evaluate(() => window.parent.mockStati({ c: { "alarm_control_panel.aarlo_base_arlo": { "+": { s: "disarmed" } }, "switch.arlo_cancello_privacy": { "+": { s: "on" } } } })); await p.waitForTimeout(700);
  const c = await pill(f, ".bd1.bd1c");
  ok(c && /🙈 1/.test(c.tx) && /off/.test(c.cls), "privacy accesa: «🙈 1» (" + c?.tx + ")");
  await p.close();
}
{
  const { p, f } = await apri({ mockEnt: ent({ "alarm_control_panel.aarlo_base_arlo": null }) });
  ok(!(await pill(f, ".bd1.bd1c")), "senza modalità delle telecamere: niente badge (di partenza)");
  await p.close();
}
{
  const { p, f } = await apri({ mockEnt: ent({ "alarm_control_panel.alarmo": null, "alarm_control_panel.aarlo_base_arlo": null }) });
  ok(!(await pill(f, ".bd1")), "senza centrali: niente badge");
  await p.close();
}

/* 5) scelta dei badge in ✏️ Modifica della Home */
{
  const { p, f, log } = await apri();
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(600);
  ok(!!(await pill(f, ".bd1cfg")), "in ✏️ Modifica c'è «🏷️ Badge»");
  await f.click("#strip .bd1cfg"); await p.waitForTimeout(700);
  const sh = await f.evaluate(() => document.querySelector("#sheet")?.innerText || "");
  ok(/Badge in alto/.test(sh) && /Alarmo/.test(sh) && /Base Arlo/.test(sh), "il foglio elenca centrali e modalità delle telecamere");
  await shot(p, "badge-foglio");
  await f.click('#sheet [data-act="bdOn"][data-k="allarme"]'); await p.waitForTimeout(900);
  const L = await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockLayout") || "{}").badge);
  ok(L && L.allarme === false, "spento: LAYOUT.badge.allarme = false");
  ok(!(await pill(f, ".bd1:not(.bd1c)")), "…e la pillola dell'allarme sparisce");
  await f.click('#sheet [data-act="bdOn"][data-k="allarme"]'); await p.waitForTimeout(900);
  ok(!!(await pill(f, ".bd1:not(.bd1c)")), "riacceso: torna");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
{
  const { p, f } = await apri({ mockNoAdmin: "1" });
  ok(!!(await pill(f, ".bd1")) && !(await pill(f, ".bd1cfg")), "chi non è amministratore vede i badge ma non li sceglie");
  await p.close();
}

/* 6) potenza con le soglie: solo contatore, 3 kW impegnati, distacco spento (riferimento 3 kW) */
const DS = { on: true, carichi: [{ id: "switch.stufetta_bagno" }, { id: "switch.scaldabagno" }] };
for (const [w, cls, re, nome] of [["1500", "", /^⚡ 1,50 kW$/, "normale"], ["2500", "at", /^⚡ 2,50 kW$/, "arancione dall'80%"], ["3200", "ko", /^⚠️ 3,20 kW$/, "rossa con ⚠️ oltre il 100%"]]) {
  const { p, f } = await apri({ mockTipoCasa: "contatore-w", mockCntW: w, mockLayout: ent({ configured: true }) });
  const x = await pill(f, ".pw1");
  ok(x && re.test(x.tx) && (cls ? x.cls.split(" ").includes(cls) : !/ at | ko /.test(" " + x.cls + " ")), `potenza ${w} W: ${nome} («${x?.tx}»)`);
  if (cls === "ko") { ok(/pr1/.test(x.cls) && /della potenza impegnata/.test(x.title), "oltre: si vede sempre e il suggerimento dice la percentuale"); await shot(p, "potenza-rossa"); }
  if (cls === "at") await shot(p, "potenza-arancione");
  await p.close();
}
/* con il distacco acceso il riferimento è la sua soglia (110% → 3300 W): 3200 W è arancione, 3400 rosso */
for (const [w, cls] of [["3200", "at"], ["3400", "ko"]]) {
  const { p, f } = await apri({ mockTipoCasa: "contatore-w", mockCntW: w, mockLayout: ent({ configured: true, distacco: DS }) });
  const x = await pill(f, ".pw1");
  ok(x && x.cls.split(" ").includes(cls) && /soglia del distacco/.test(x.title), `distacco acceso, ${w} W: ${cls} verso la soglia del distacco («${x?.title}»)`);
  await p.close();
}
/* percentuali scelte: arancione dal 60%, rosso oltre il 90% → 2 kW arancione, 2,8 kW rosso; anche la lancetta */
{
  const { p, f } = await apri({ mockTipoCasa: "contatore-w", mockCntW: "2800", mockLayout: ent({ configured: true, energy: { pctAt: 60, pctKo: 90 } }) }, { pagina: "energia" });
  let x = await pill(f, ".pw1");
  ok(x && /ko/.test(x.cls), "rosso oltre il 90% scelto (2,8 kW di 3)");
  ok(await f.evaluate(() => document.querySelector(".en8")?.classList.contains("ko")), "…e la lancetta usa gli stessi valori");
  await f.evaluate(() => window.parent.mockStato("sensor.shelly_em_potenza", "2000")); await p.waitForTimeout(900);
  x = await pill(f, ".pw1");
  ok(x && /at/.test(x.cls) && await f.evaluate(() => document.querySelector(".en8")?.classList.contains("at")), "2 kW: arancione dal 60% (pillola e lancetta)");
  await p.close();
}
/* ⚙️ Contatore e bolletta: i due campi, salvataggio e controllo arancione < rosso */
{
  const { p, f } = await apri({ mockTipoCasa: "contatore-w", mockCntW: "1500", mockLayout: ent({ configured: true }) }, { pagina: "energia" });
  await f.click('[data-act="enCnt"]'); await p.waitForTimeout(800);
  ok(await f.evaluate(() => !!document.querySelector('#sheet [data-k="pctAt"]') && !!document.querySelector('#sheet [data-k="pctKo"]')), "⚙️ Contatore e bolletta: «Arancione da» e «Rosso oltre»");
  await f.fill('#sheet [data-k="pctAt"]', "70"); await f.press('#sheet [data-k="pctAt"]', "Tab"); await p.waitForTimeout(900);
  let E = await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockLayout") || "{}").energy || {});
  ok(E.pctAt === 70, "arancione dal 70% salvato");
  await f.fill('#sheet [data-k="pctKo"]', "65"); await f.press('#sheet [data-k="pctKo"]', "Tab"); await p.waitForTimeout(900);
  E = await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockLayout") || "{}").energy || {});
  ok(E.pctKo == null && /sopra l'arancione/.test(await f.evaluate(() => document.getElementById("toast")?.innerText || "")), "rosso sotto l'arancione: non salvato, con il motivo");
  await shot(p, "contatore-colori", true);
  await p.close();
}
/* prese staccate dal distacco: «⚡ 2 staccate» → sezione del distacco */
{
  const q = new Date().toISOString();
  const casa = { distacco: { rev: 1, dati: { staccati: [{ id: "switch.stufetta_bagno", w: 1180, p: 3600, quando: q }, { id: "switch.scaldabagno", w: 1200, p: 3500, quando: q }], registro: [] } } };
  const { p, f, log } = await apri({ mockTipoCasa: "contatore-w", mockCntW: "2400", mockCasa: ent(casa), mockLayout: ent({ configured: true, distacco: DS }) }, { w: 390, h: 844 });
  const x = await pill(f, ".pw1ds");
  ok(x && /⚡ 2 staccate/.test(x.tx) && x.vis, "«⚡ 2 staccate», visibile anche sul telefono (" + x?.tx + ")");
  await shot(p, "telefono-staccate");
  await f.click("#strip .pw1ds"); await p.waitForTimeout(2200);
  ok(await f.evaluate(() => location.hash) === "#energia", "tocco → Energia");
  ok(await f.evaluate(() => { const r = document.querySelector(".ds1")?.getBoundingClientRect(); return !!r && r.top < innerHeight && r.bottom > 0; }), "…sulla sezione Distacco carichi");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
/* fotovoltaico: la pillola della rete (prelievo) prende i colori */
{
  const { p, f } = await apri({ mockEnt: ent({ "sensor.grid_power": ["2900"] }) });
  const x = await pill(f, ".pw1");
  ok(x && /^↓ 2,90 kW$/.test(x.tx) && /at/.test(x.cls), "con il fotovoltaico: prelievo di 2,9 kW arancione (" + x?.tx + ")");
  await p.close();
}

/* 7) telefono e tablet, chiaro e scuro */
for (const [w, h, tema, nome] of [[390, 844, "", "telefono-scuro"], [390, 844, "light", "telefono-chiaro"], [820, 1180, "light", "tablet-chiaro"], [1280, 900, "light", "badge-chiaro-1280"]]) {
  const { p, f, log } = await apri({ mockAllarme2: "triggered", mockTipoCasa: "contatore-w", mockCntW: "3200", mockLayout: ent({ configured: true }) }, { w, h, tema });
  const vis = await f.evaluate(() => [...document.querySelectorAll("#strip .pillv")].filter(e => getComputedStyle(e).display !== "none").map(e => e.innerText.replace(/\s+/g, " ").trim()));
  ok(vis.some(x => /Scattato/.test(x)) && vis.some(x => /⚠️/.test(x)), `${nome}: allarme scattato e potenza oltre la soglia si vedono (${vis.join(" | ")})`);
  ok(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${nome}: niente scorrimento orizzontale`);
  ok(!log.some(l => l.startsWith("PAGEERR")), `${nome}: nessun errore`);
  await shot(p, nome);
  await p.close();
}
/* movimento ridotto: niente lampeggio */
{
  const { p, f } = await apri({ mockTipoCasa: "contatore-w", mockCntW: "3200", mockLayout: ent({ configured: true }) }, { extra: { reducedMotion: "reduce" } });
  ok(await f.evaluate(() => getComputedStyle(document.querySelector("#strip .pw1")).animationName) === "none", "movimento ridotto: la pillola rossa non lampeggia");
  await p.close();
  const q = await apri({ mockTipoCasa: "contatore-w", mockCntW: "3200", mockLayout: ent({ configured: true }) });
  ok(await q.f.evaluate(() => getComputedStyle(document.querySelector("#strip .pw1")).animationName) === "bd1Pulse", "senza movimento ridotto: lampeggia piano");
  await q.p.close();
}

/* 8) riassunto: domani con minima e massima, pioggia tra 3 ore, allerte DPC */
{
  const { p, f, log } = await apri({ mockPioggiaOre: "3", mockDPC: "1" });
  await f.click('[data-act="rsAgg"]'); await p.waitForTimeout(3500);
  const R = await f.evaluate(() => window.parent.mockIA || []), msg = R[R.length - 1]?.dati?.instructions || "";
  const h3 = await f.evaluate(() => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 3); return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }); });
  console.log("   " + msg.split("\n").filter(x => /Meteo|Oggi|Domani|Pioggia|Allerte/.test(x)).join("\n   "));
  ok(/di' sempre com'è domani con la minima e la massima/.test(msg), "istruzioni: dire sempre domani con minima e massima");
  ok(/^- Domani: .*minima \d+ °C, massima \d+ °C/m.test(msg), "dati: domani con minima e massima");
  ok(new RegExp(`^- Pioggia in arrivo: probabile (domani )?verso le ${h3} \\(70%\\)`, "m").test(msg), `dati: pioggia in arrivo verso le ${h3} (70%)`);
  ok(/Allerte meteo: .*Rischio temporali/.test(msg) && /Livello rischio idraulico \(livello 3\)/.test(msg), "allerte DPC della pagina Meteo nel riassunto");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
/* soglia della pagina Meteo: al 80% la pioggia al 70% non è «probabile» */
{
  const { p, f } = await apri({ mockPioggiaOre: "3", mockLayout: ent({ configured: true, meteo: { pioggiaPr: 80 } }) });
  await f.click('[data-act="rsAgg"]'); await p.waitForTimeout(3500);
  const R = await f.evaluate(() => window.parent.mockIA || []), msg = R[R.length - 1]?.dati?.instructions || "";
  ok(/^- Pioggia in arrivo: probabile .*verso le/m.test(msg), "condizione «rainy» conta anche sotto la soglia (come la pagina Meteo)");
  await p.close();
}
/* automazione degli orari: previsioni ora per ora e allerte DPC anche in Home Assistant (modelli provati con riassunto_jinja.py) */
{
  const { p, log } = await apri({ mockPioggiaOre: "3", mockDPC: "1", mockLayout: ent({ configured: true, riassunto: { mattina: "07:00" } }) });
  await p.waitForTimeout(2500);
  const post = log.filter(l => /^API POST .*nduja_riassunto/.test(l));
  ok(post.length >= 1, "automazione «'Nduja · riassunto» scritta");
  if (post.length) {
    const cfg = JSON.parse(post[post.length - 1].replace(/^API POST \S+ /, "")), js = JSON.stringify(cfg);
    ok(cfg.actions.some(a => a.action === "weather.get_forecasts" && a.data?.type === "hourly" && a.response_variable === "previsioni_ora"), "chiede anche le previsioni ora per ora");
    ok(/binary_sensor\.dpc_savigno_tomorrow_thunderstorm_risk/.test(js) && /sensor\.dpc_savigno_tomorrow_hydraulic_risk_level/.test(js), "allerte DPC (sì/no e livelli) nell'automazione");
    writeFileSync("/tmp/nduja-riassunto-aut-088.json", JSON.stringify(cfg, null, 1));
    let out = "", esito = true;
    try { out = execFileSync("python3", ["tools/mock/riassunto_jinja.py", "/tmp/nduja-riassunto-aut-088.json"], { encoding: "utf8" }); } catch (e) { esito = false; out = String(e.stdout || e); }
    const righe = out.split("\n").filter(x => /^- (Domani|Pioggia|Allerte)/.test(x));
    console.log("   " + [...new Set(righe)].slice(0, 4).join("\n   "));
    ok(esito && /Pioggia in arrivo: probabile/.test(out) && /Rischio temporali \(livello 2\)/.test(out) && /idraulico \(livello 3\)/.test(out), "modelli dell'automazione: domani, pioggia in arrivo e allerte DPC, senza errori");
  }
  await p.close();
}

/* 9) tempi: 3000 entità in più, ridisegni sotto ~0,4 s */
{
  const { p, f } = await apri({ mockTante: "3000" });
  const ms = await f.evaluate(async () => { const { render } = await import("./js/core.js"); const T = []; for (let i = 0; i < 6; i++) { const t0 = performance.now(); render(true); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); T.push(performance.now() - t0); } return T; });
  const n = await f.evaluate(async () => { const { S } = await import("./js/core.js"); return Object.keys(S).length; });
  ok(n > 3000 && Math.max(...ms.slice(1)) < 400, `ridisegno della Home con ${n} entità: ${ms.map(x => Math.round(x)).join(", ")} ms`);
  await p.close();
}

console.log(`\n${prove - fallite} su ${prove} prove riuscite`);
await b.close();
process.exit(fallite ? 1 : 0);
