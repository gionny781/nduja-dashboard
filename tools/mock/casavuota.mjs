// Prova di 🏠 Casa vuota (0.8.31, #1 e #25) sul finto Home Assistant: 👣 «si avvicina» con la distanza scelta e «sta arrivando»,
// 🚪 resoconto quando uscite tutti, 🚨 movimento con l'allarme inserito (foto, IA, «Tieni» / «Butta»).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/casavuota.mjs [cartella-per-le-schermate]
// Le automazioni scritte restano in /tmp/nduja-arrivi-aut.json, /tmp/nduja-uscita-aut.json e /tmp/nduja-movimento-aut.json
// per tools/mock/casavuota_ha.py (Home Assistant vero).
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });

/* tre persone a distanze diverse: Mario a 22 km che si avvicina, Marco a 3 km che si avvicina, Anna a casa (casa: 41.89, 12.49) */
const LONTANI = { "person.mario": ["not_home", { friendly_name: "Mario", user_id: "u1", latitude: 42.088, longitude: 12.49, device_trackers: ["device_tracker.apple_watch", "device_tracker.iphone_di_mario"] }],
  "device_tracker.pixel_di_marco": ["not_home", { source_type: "gps", latitude: 41.917, longitude: 12.49, gps_accuracy: 12, friendly_name: "Pixel di Marco" }] };
/* tutti fuori, con luci e finestre aperte (quelle della casa finta) */
const TUTTI_FUORI = { ...LONTANI, "person.anna": ["not_home", { friendly_name: "Anna", user_id: "u2", latitude: 41.95, longitude: 12.55, device_trackers: ["device_tracker.iphone_di_anna"] }] };
const PRIMA = { "person.mario": { d: 25, t: Date.now() - 5 * 60e3, v: 0 }, "person.marco": { d: 3.6, t: Date.now() - 5 * 60e3, v: 0 } };

async function apri({ ls = {}, pagina = "home", w = 1280, h = 1000, light = false, layout = null, prima = null } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light, layout, prima]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    if (layout) localStorage.setItem("mockLayout", JSON.stringify({ configured: true, mode: "auto", ...layout }));
    if (prima) sessionStorage.setItem("nduja_pplDist", JSON.stringify(prima));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light, layout, prima]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const shot = async (p, nome, full = false) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: full }); };
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " "), sel);
const nessunErrore = log => !log.some(l => l.startsWith("PAGEERR"));
const api = (log, id) => log.filter(l => new RegExp(`^API (POST|DELETE) .*${id}`).test(l));
const corpo = l => JSON.parse(l.slice(l.indexOf("{")));
const ultima = (log, id) => { const L = api(log, id).filter(l => l.startsWith("API POST")); return L.length ? corpo(L[L.length - 1]) : null; };
const layout = f => f.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const chiudi = async (f, p) => { await f.evaluate(() => document.querySelector('#sheet [data-act="sheetClose"]')?.click()); await p.waitForTimeout(400); };

/* 1) 👣 «si avvicina» solo sotto la distanza scelta */
{
  const { p, f, log } = await apri({ ls: { mockEnt: JSON.stringify(LONTANI) }, prima: PRIMA });
  const mario = await testo(f, '.ps2[data-id="person.mario"]'), marco = await testo(f, '.ps2[data-id="person.marco"]');
  ok(/22 km da casa/.test(mario) && !/si avvicina/.test(mario), "Mario a 22 km che si avvicina: solo la distanza — " + mario.slice(0, 90));
  ok(/3 km da casa/.test(marco.replace(",", ".")) || /3,0 km|3 km/.test(marco), "Marco a 3 km: " + marco.slice(0, 90));
  ok(/si avvicina/.test(marco), "Marco a 3 km che si avvicina: «↘ si avvicina»");
  await f.evaluate(() => document.querySelector('.ps2[data-id="person.mario"]')?.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, "persone-5km");
  /* ✏️ di Marco: 30 km per tutta la casa, avvisa gli altri */
  await f.click('[data-act="pplApri"][data-id="person.marco"]'); await p.waitForTimeout(700);
  await f.click('#sheet [data-act="pplEdit"]'); await p.waitForTimeout(700);
  const sh = await testo(f, "#sheet");
  ok(/Avvisa gli altri quando sta arrivando/.test(sh) && /si avvicina» sotto i/.test(sh), "✏️ della persona: «Avvisa gli altri» e «si avvicina sotto i … km»");
  ok(/telefono demo|iphone di mario|iphone di anna/i.test(sh), "✏️: a chi arriva la notifica");
  await f.check('[data-chg="pplArrivo"]'); await f.fill("#ppl1km", "30");
  await f.evaluate(() => document.getElementById("ppl1km").scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, "persona-arrivo");
  await f.click('[data-act="pplSave"]'); await p.waitForTimeout(2500);
  const L = await layout(f);
  ok(L.arrivi?.km === 30 && L.people?.["person.marco"]?.avvisaArrivo === true, "salvati: 30 km per la casa, Marco avvisa gli altri");
  const a = ultima(log, "nduja_arrivi");
  ok(!!a && a.triggers.length === 1 && a.triggers[0].entity_id === "device_tracker.pixel_di_marco" || a?.triggers?.[0]?.entity_id === "person.marco", "automazione «arrivi» scritta (" + JSON.stringify(a?.triggers) + ")");
  ok(!!a && /< 30 <= distance\(trigger\.from_state\)/.test(a.conditions[0].value_template), "arrivi: solo quando passa i 30 km venendo da più lontano");
  ok(!!a && /mobile_app_iphone_di_mario|mobile_app_iphone_di_anna/.test(JSON.stringify(a.actions)) && !/pixel_di_marco/.test(JSON.stringify(a.actions[0].variables.dest)), "arrivi: scrive agli altri, non a Marco");
  if (a) writeFileSync("/tmp/nduja-arrivi-aut.json", JSON.stringify(a, null, 1));
  await p.waitForTimeout(500);
  const mario2 = await testo(f, '.ps2[data-id="person.mario"]');
  ok(/si avvicina/.test(mario2), "con 30 km anche Mario (22 km) «si avvicina»");
  /* tolto l'avviso: l'automazione si toglie */
  await f.click('[data-act="pplApri"][data-id="person.marco"]'); await p.waitForTimeout(600); await f.click('#sheet [data-act="pplEdit"]'); await p.waitForTimeout(600);
  await f.uncheck('[data-chg="pplArrivo"]'); await f.click('[data-act="pplSave"]'); await p.waitForTimeout(2500);
  ok(api(log, "nduja_arrivi").some(l => l.startsWith("API DELETE")), "nessuno avvisa: automazione «arrivi» tolta");
  ok(nessunErrore(log), "persone: nessun errore");
  await p.close();
}

/* 2) 🚪 resoconto quando uscite tutti */
for (const [w, h, light, nome] of [[1280, 1000, false, "uscita"], [390, 844, true, "uscita-tel"]]) {
  const { p, f, log } = await apri({ ls: { mockEnt: JSON.stringify(TUTTI_FUORI) }, pagina: "sicurezza", w, h, light });
  await f.evaluate(() => document.querySelector('[data-act="siCfg"]')?.click()); await p.waitForTimeout(700);
  ok(/Quando la casa è vuota/.test(await testo(f, "#sheet")), `${nome}: ⚙️ della Sicurezza con «Quando la casa è vuota»`);
  await f.click('[data-act="fcUscita"]'); await p.waitForTimeout(700);
  let sh = await testo(f, "#sheet");
  ok(/Manda il resoconto/.test(sh) && /1 km · predefinito/.test(sh), `${nome}: interruttore e 1 km di partenza`);
  ok(/Luci accese \(\d+\)/.test(sh) && /Aperte \(\d+\)/.test(sh) && /Allarme NON inserito/.test(sh), `${nome}: anteprima con allarme, luci accese e finestre aperte`);
  if (nome === "uscita") {
    await f.click('[data-act="fcUOn"]'); await p.waitForTimeout(2500);
    const u = ultima(log, "nduja_uscita");
    ok(!!u && u.triggers[0].trigger === "template" && /distance\(s\)/.test(u.triggers[0].value_template) && /< 1\b/.test(u.triggers[0].value_template), "uscita: automazione scritta, tutti oltre 1 km");
    ok(!!u && /Luci accese/.test(JSON.stringify(u)) && /Aperte/.test(JSON.stringify(u)) && /alarm_control_panel.alarmo/.test(JSON.stringify(u)), "uscita: messaggio con luci, aperture e allarme");
    ok(!!u && !/NDUJA_USCITA_ARMA/.test(JSON.stringify(u)), "uscita: Alarmo chiede il codice → niente tasto «Inserisci»");
    /* allarme senza codice: tasto «Inserisci» */
    await f.selectOption('[data-chg="fcUAl"]', "alarm_control_panel.aarlo_base_arlo"); await p.waitForTimeout(2200);
    const u2 = ultima(log, "nduja_uscita");
    ok(!!u2 && /NDUJA_USCITA_ARMA/.test(JSON.stringify(u2)) && /alarm_arm_away/.test(JSON.stringify(u2)), "uscita: allarme senza codice → tasto «Inserisci» e inserimento fuori casa");
    await f.selectOption('[data-chg="fcUKm"]', "0"); await p.waitForTimeout(2200);
    const u3 = ultima(log, "nduja_uscita");
    ok(!!u3 && /select\('is_state', 'home'\)/.test(u3.triggers[0].value_template), "uscita: «basta che siano fuori casa»");
    await f.selectOption('[data-chg="fcUKm"]', "1"); await p.waitForTimeout(2200);
    const u4 = ultima(log, "nduja_uscita"); if (u4) writeFileSync("/tmp/nduja-uscita-aut.json", JSON.stringify(u4, null, 1));
    await f.selectOption('[data-chg="fcUAl"]', "alarm_control_panel.alarmo"); await p.waitForTimeout(1500);
    sh = await testo(f, "#sheet");
    ok(/Acceso: la plancia ha creato/.test(sh), "uscita: acceso");
  }
  await f.evaluate(() => document.querySelector("#sheet .fc1n")?.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, nome);
  if (nome === "uscita") { await f.click('[data-act="fcUOn"]'); await p.waitForTimeout(2200); ok(api(log, "nduja_uscita").some(l => l.startsWith("API DELETE")), "uscita spenta: automazione tolta"); }
  ok(nessunErrore(log), `${nome}: nessun errore`);
  await p.close();
}

/* 3) 🚨 movimento con l'allarme inserito */
{
  const { p, f, log } = await apri({ pagina: "sicurezza" });
  ok(/Foto quando c'è movimento con l'allarme inserito/.test(await testo(f, ".fc1r[data-act=fcMov]")), "Sicurezza: riga «Foto quando c'è movimento» nella scheda Movimento");
  await f.click('.fc1r[data-act="fcMov"]'); await p.waitForTimeout(700);
  let sh = await testo(f, "#sheet");
  ok(/Foto quando c'è movimento/.test(sh) && /Pausa tra due foto/.test(sh) && /Gemini/i.test(sh), "impostazioni: interruttore, pausa, IA usata");
  await f.click('[data-act="fcMOn"]'); await p.waitForTimeout(2600);
  const m = ultima(log, "nduja_movimento");
  ok(!!m && m.triggers[0].entity_id.includes("binary_sensor.movimento_corridoio_occupancy"), "movimento: automazione scritta con i sensori");
  const js = JSON.stringify(m || {});
  ok(/camera\.porta_ingresso/.test(js) && /nduja_dashboard.foto_movimento/.test(js) && /NDUJA_MOV_TIENI_/.test(js) && /scelta_movimento/.test(js), "movimento: telecamera della stessa stanza, foto, tasti «Tieni» / «Butta»");
  ok(/armed_away/.test(js) && /alarm_control_panel.alarmo/.test(js), "movimento: solo con l'allarme inserito fuori casa");
  /* pausa 5 minuti: si riscrive (la pausa la legge movimento.py, ma l'automazione resta valida) */
  await f.fill('[data-chg="fcMPausa"]', "5"); await f.dispatchEvent('[data-chg="fcMPausa"]', "change"); await p.waitForTimeout(1800);
  ok((await layout(f)).movimento?.pausa === 5, "pausa di 5 minuti salvata");
  await f.click('[data-act="fcMS"][data-k="binary_sensor.movimento_ingresso"]').catch(() => {}); await p.waitForTimeout(2000);
  const m2 = ultima(log, "nduja_movimento");
  if (m2) writeFileSync("/tmp/nduja-movimento-aut.json", JSON.stringify(m2, null, 1));
  sh = await testo(f, "#sheet");
  ok(/solo testo|Porta ingresso/.test(sh), "sensori con la telecamera (o «solo testo»)");
  await shot(p, "movimento-cfg");
  await chiudi(f, p);
  /* movimento finto: foto, descrizione, avviso in cima alla Home */
  const r = await p.evaluate(() => window.mockMov("binary_sensor.movimento_corridoio_occupancy", "camera.porta_ingresso"));
  ok(r.foto === true && /gatto/.test(r.descrizione) && r.immagine.startsWith("/media/local/nduja/movimento/"), "foto_movimento: foto, descrizione dell'IA, immagine per la notifica");
  const r2 = await p.evaluate(() => window.mockMov("binary_sensor.movimento_corridoio_occupancy", "camera.porta_ingresso"));
  ok(r2.presto === true, "secondo movimento subito dopo: «presto» (niente seconda foto)");
  await p.evaluate(() => window.mockMov("binary_sensor.movimento_ingresso", ""));
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(2200);
  const home = await testo(f, ".fc1c");
  ok(/Movimento con la casa vuota/.test(home) && /gatto/.test(home) && /solo l'avviso/.test(home), "Home: in cima le foto da guardare, con la descrizione — " + home.slice(0, 80));
  ok(await f.evaluate(() => { const c = document.querySelector(".fc1c"), r = document.querySelector(".rs1, [data-tri=riassunto]"); return !!c; }), "Home: scheda del movimento presente");
  ok(await f.evaluate(() => !!document.querySelector(".fc1c img")), "Home: foto caricata");
  await shot(p, "movimento-home");
  /* Tieni e Butta */
  await f.click('.fc1c [data-act="fcTieni"]'); await p.waitForTimeout(1500);
  const svc = await p.evaluate(() => (window.mockSvc || []).filter(x => /scelta_movimento/.test(x)));
  ok(svc.some(x => /"azione":"tieni"/.test(x)), "«Tieni»: servizio chiamato");
  let h2 = await testo(f, ".fc1c");
  ok(!/gatto/.test(h2), "dopo «Tieni» la foto non è più tra quelle da guardare");
  await f.click('.fc1c [data-act="fcButta"]'); await p.waitForTimeout(1500);
  ok(!(await f.evaluate(() => !!document.querySelector(".fc1c"))), "dopo «Butta» non resta niente da guardare: la scheda sparisce");
  const C = await p.evaluate(() => JSON.parse(localStorage.getItem("mockCasa")).movimento.dati.foto);
  ok(C.length === 1 && C[0].dove === "tenute" && C[0].vista, "resta solo la foto tenuta (in nduja/telecamere)");
  await f.evaluate(() => location.hash = "sicurezza"); await p.waitForTimeout(1500);
  ok(/accese/.test(await testo(f, ".fc1r[data-act=fcTutte]")), "Sicurezza: riga «Foto con l'allarme inserito: accese»");
  await f.click('.fc1r[data-act="fcTutte"]'); await p.waitForTimeout(900);
  ok(/tenuta/.test(await testo(f, "#sheet")), "elenco delle foto: quella tenuta");
  await chiudi(f, p);
  /* spento: automazione tolta */
  await f.click('[data-act="siCfg"]'); await p.waitForTimeout(600); await f.click('[data-act="fcMov"]'); await p.waitForTimeout(600);
  await f.click('[data-act="fcMOn"]'); await p.waitForTimeout(2200);
  ok(api(log, "nduja_movimento").some(l => l.startsWith("API DELETE")), "movimento spento: automazione tolta");
  ok(nessunErrore(log), "movimento: nessun errore");
  await p.close();
}

/* 4) senza servizio (Home Assistant non riavviato) e senza IA */
{
  const { p, f, log } = await apri({ ls: { mockNoServMov: "1" }, pagina: "sicurezza", layout: { movimento: { on: true, sensori: ["binary_sensor.movimento_corridoio_occupancy"] } } });
  await f.click('.fc1r[data-act="fcMov"]').catch(() => {}); await p.waitForTimeout(800);
  ok(/Riavvia Home Assistant/.test(await testo(f, "#sheet")), "senza servizio: «Riavvia Home Assistant»");
  await p.waitForTimeout(1500);
  ok(!api(log, "nduja_movimento").length, "senza servizio: nessuna automazione scritta");
  await p.close();
}
{
  const { p, f, log } = await apri({ ls: { mockNoAI: "1", mockMovimento: "1" }, pagina: "home", w: 390, h: 844, light: true });
  ok(/gatto/.test(await testo(f, ".fc1c")), "telefono chiaro: foto da guardare in cima alla Home");
  await f.evaluate(() => document.querySelector(".fc1c")?.scrollIntoView({ block: "start" })); await p.waitForTimeout(400);
  await shot(p, "movimento-home-tel");
  const r = await p.evaluate(() => window.mockMov("binary_sensor.movimento_corridoio_occupancy", "camera.porta_ingresso"));
  ok(r.foto === true && !r.descrizione, "senza IA: foto senza descrizione");
  ok(nessunErrore(log), "telefono: nessun errore");
  await p.close();
}

/* 5) le altre pagine funzionano ancora */
for (const pg of ["home", "impostazioni", "auto", "sicurezza", "telecamere"]) {
  const { p, log } = await apri({ pagina: pg });
  ok(nessunErrore(log), `pagina ${pg}: nessun errore`);
  await p.close();
}
await b.close();
console.log(fallite ? `\n${fallite} prove fallite` : "\nTutte le prove passate");
process.exit(fallite ? 1 : 0);
