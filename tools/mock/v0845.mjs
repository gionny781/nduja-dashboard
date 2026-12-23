// Prova della 0.8.45 sul finto Home Assistant: 🚑 lavoro in giro (#48), 🛡️ foto con più allarmi e modi (Arlo) e tasti «in casa / fuori casa»
// nel resoconto (#48), ⏰ promemoria qualche ora prima per agenda, faccende e scadenze (#47). Senza scelte nuove le automazioni restano identiche.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0845.mjs [cartella-per-le-schermate]
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
async function apri({ ls = {}, pagina = "home", w = 1280, h = 1000, light = false, layout = null } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  await p.route(/wikipedia|wikimedia/, r => r.abort());
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light, layout]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    if (layout) localStorage.setItem("mockLayout", JSON.stringify({ configured: true, mode: "auto", ...layout }));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light, layout]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const shot = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png` }); };
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " "), sel);
const errori = log => log.filter(l => l.startsWith("PAGEERR"));
const corpo = l => JSON.parse(l.slice(l.indexOf("{")));
const ultima = (log, id) => { const L = log.filter(l => new RegExp(`^API POST .*${id}`).test(l)); return L.length ? corpo(L[L.length - 1]) : null; };
const layout = f => f.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const clic = async (f, p, sel, ms = 700) => { await f.click(sel); await p.waitForTimeout(ms); };

/* 1) 🚑 lavoro in giro */
for (const [w, h, light, nome] of [[1280, 1000, false, "lavoro-giro"], [390, 844, true, "lavoro-giro-tel"]]) {
  const { p, f, log } = await apri({ ls: { mockLavoro: "1", mockLavoroGiro: "1", nduja_lite: "0" }, w, h, light });
  await clic(f, p, '.ps2[data-id="person.mario"]');
  const sch = await testo(f, "#sheet");
  ok(/in giro: l'uscita si conta a fine turno, alle 17:00/.test(sch), `${nome}: nella persona «🚑 in giro: l'uscita si conta a fine turno»`);
  await f.evaluate(() => document.querySelector('#sheet [data-act="lvImp"]')?.click()); await p.waitForTimeout(700);
  ok(/Lavora anche in giro/.test(await testo(f, "#sheet")), `${nome}: in ✏️ del lavoro la scelta «Lavora anche in giro»`);
  await f.check('[data-chg="lvImpGiro"]'); await p.waitForTimeout(300);
  await f.evaluate(() => document.querySelector('[data-chg="lvImpGiro"]').scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, nome);
  await clic(f, p, '[data-act="lvImpSalva"]', 1200);
  ok((await layout(f)).lavoro?.["person.mario"]?.giro === true, `${nome}: «giro» salvato nelle scelte di Mario`);
  ok(!errori(log).length, `${nome}: nessun errore`);
  await p.close();
}

/* 2) 🛡️ movimento: senza scelte la condizione è quella di prima; poi Arlo «in casa» + Alarmo «fuori casa», basta uno / tutti insieme */
{
  const { p, f, log } = await apri({ pagina: "sicurezza" });
  await clic(f, p, '.fc1r[data-act="fcMov"]');
  await clic(f, p, '[data-act="fcMOn"]', 2600);
  let m = ultima(log, "nduja_movimento"), c = m?.actions?.[0]?.choose?.[0]?.conditions?.[1];
  ok(!!c && c.condition === "state" && c.entity_id === "alarm_control_panel.alarmo" && JSON.stringify(c.state) === '["armed_away","armed_vacation"]', "movimento: senza scelte nuove la condizione resta quella di prima");
  const sh = await testo(f, "#sheet");
  ok(/Base Arlo/.test(sh) && /Fuori casa/.test(sh) && /In casa/.test(sh), "movimento: gli allarmi con i modi (fuori casa, in casa…)");
  await clic(f, p, '[data-act="fcMAx"][data-k="alarm_control_panel.aarlo_base_arlo"]', 2300);
  await clic(f, p, '[data-act="fcMMo"][data-k="alarm_control_panel.aarlo_base_arlo"][data-v="home"]', 2300);
  m = ultima(log, "nduja_movimento"); c = m?.actions?.[0]?.choose?.[0]?.conditions?.[1];
  const arlo = c?.conditions?.find(x => x.entity_id === "alarm_control_panel.aarlo_base_arlo");
  ok(c?.condition === "or" && c.conditions.length === 2 && arlo && arlo.state.includes("armed_home") && arlo.state.includes("armed_away"), "movimento: Alarmo o Arlo (anche «in casa»): basta uno");
  await clic(f, p, '[data-act="fcMTutti"][data-v="1"]', 2300);
  m = ultima(log, "nduja_movimento"); c = m?.actions?.[0]?.choose?.[0]?.conditions?.[1];
  ok(c?.condition === "and", "movimento: «Tutti insieme» = tutti e due inseriti");
  await f.evaluate(() => document.querySelector('[data-act="fcMTutti"]')?.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, "movimento-allarmi");
  ok(!errori(log).length, "movimento: nessun errore");
  await p.close();
}

/* 3) 🚪 resoconto: tasti «fuori casa» (come prima) e «in casa» */
{
  const { p, f, log } = await apri({ pagina: "sicurezza", layout: { uscita: { on: true, allarme: "alarm_control_panel.aarlo_base_arlo" } } });
  await f.evaluate(() => document.querySelector('[data-act="siCfg"]')?.click()); await p.waitForTimeout(700);
  await clic(f, p, '[data-act="fcUscita"]');
  await f.evaluate(() => import("./js/fuoricasa.js").then(m => m.allinea(true))); await p.waitForTimeout(2500);
  let u = ultima(log, "nduja_uscita"), js = JSON.stringify(u || {});
  ok(/NDUJA_USCITA_ARMA"/.test(js) && !/NDUJA_USCITA_ARMA_CASA/.test(js) && /Inserisci l'allarme/.test(js), "resoconto: senza scelte solo «Inserisci l'allarme» (fuori casa), come prima");
  await clic(f, p, '[data-act="fcUTasto"][data-k="home"]', 2400);
  u = ultima(log, "nduja_uscita"); js = JSON.stringify(u || {});
  ok(/NDUJA_USCITA_ARMA_CASA/.test(js) && /alarm_arm_home/.test(js) && /alarm_arm_away/.test(js) && /In casa/.test(js) && /Fuori casa/.test(js), "resoconto: tasti «Fuori casa» e «In casa», col loro inserimento");
  ok(JSON.stringify((await layout(f)).uscita?.tasti) === '["away","home"]', "resoconto: tasti salvati");
  await f.evaluate(() => document.querySelector('[data-act="fcUTasto"]')?.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, "resoconto-tasti");
  ok(!errori(log).length, "resoconto: nessun errore");
  await p.close();
}

/* 4) ⏰ promemoria: Calendario → riga → scelte; faccenda con la sua scelta */
for (const [w, h, light, nome] of [[1280, 1000, false, "promemoria"], [390, 844, true, "promemoria-tel"]]) {
  const { p, f, log } = await apri({ pagina: "calendario", w, h, light });
  ok(/Promemoria qualche ora prima/.test(await testo(f, "#main")), `${nome}: nel Calendario la riga «Promemoria qualche ora prima»`);
  await clic(f, p, '[data-act="pmApri"]');
  const sh = await testo(f, "#sheet");
  ok(/Agenda/.test(sh) && /Faccende/.test(sh) && /Scadenze con l'ora/.test(sh) && /Valgono alle/.test(sh), `${nome}: scelte di agenda, faccende, scadenze e ora`);
  await f.selectOption('[data-chg="pmV"][data-k="agenda"]', "120"); await p.waitForTimeout(300);
  await f.selectOption('[data-chg="pmV"][data-k="faccende"]', "1440"); await p.waitForTimeout(300);
  const cal = await f.$$('[data-chg="pmCal"]');
  if (cal.length) { await cal[0].selectOption("0"); await p.waitForTimeout(300); }
  await shot(p, nome);
  await clic(f, p, '[data-act="pmSalva"]', 1200);
  const L = (await layout(f)).promemoria || {};
  ok(L.agenda === 120 && L.faccende === 1440 && (!cal.length || Object.values(L.cal || {}).includes(0)), `${nome}: salvati 2 ore prima (agenda), 1 giorno (faccende), un calendario «mai» — ${JSON.stringify(L)}`);
  ok(/2 ore prima/.test(await testo(f, "#main")), `${nome}: la riga dice «2 ore prima»`);
  ok(!errori(log).length, `${nome}: nessun errore`);
  await p.close();
}
{
  const { p, f, log } = await apri({ pagina: "faccende", layout: { promemoria: { faccende: 120 } } });
  const nuova = await f.$('[data-act="faNuovo"]');
  if (nuova) {
    await clic(f, p, '[data-act="faNuovo"]');
    ok(/Promemoria sul telefono/.test(await testo(f, "#sheet")) && /Come le altre · 2 ore prima/.test(await testo(f, "#sheet")), "faccenda: «⏰ Promemoria sul telefono · Come le altre (2 ore prima)»");
    await f.fill("#fa1n", "Prova promemoria"); await f.selectOption('[data-chg="faPrima"]', "0"); await p.waitForTimeout(200);
    await clic(f, p, '[data-act="faSalva"]', 1200);
    const casa = await f.evaluate(() => JSON.parse(localStorage.getItem("mockCasa") || "{}"));
    const l = (casa.faccende?.dati?.lavori || []).find(x => x.nome === "Prova promemoria");
    ok(l && l.prima === 0, "faccenda: «Mai» salvato nella faccenda");
  } else ok(false, "faccende: manca «＋ Nuova faccenda»");
  ok(!errori(log).length, "faccende: nessun errore");
  await p.close();
}
/* 5) le pagine di sempre */
for (const pg of ["home", "impostazioni", "auto", "sicurezza", "scadenze", "faccende", "calendario"]) {
  const { p, log } = await apri({ pagina: pg });
  ok(!errori(log).length, `pagina ${pg}: nessun errore`);
  await p.close();
}
await b.close();
console.log("\nFALLITE:", fallite);
process.exit(fallite ? 1 : 0);
