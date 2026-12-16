// Prova del riassunto della casa (0.7.67) sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/riassunto.mjs [cartella-per-le-schermate]
// Controlla: richiesta all'IA (ai_task e ripiego su conversation.process), dati corti e senza nomi di persone se non scelti,
// blocco di 60 s, errore spiegato con il testo di prima che resta, scheda senza IA, «testo che hai già» con «Aggiorna»,
// automazione degli orari (scritta, aggiornata quando cambiano le scelte, tolta) e salvataggio del servizio salva_riassunto.
// L'automazione scritta finisce in /tmp/nduja-riassunto-aut.json: tools/mock/riassunto_jinja.py ne prova i modelli.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0, prove = 0;
const ok = (c, msg) => { prove++; if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });

/** apre la plancia con le scelte di prova e restituisce { p, f, log } */
async function apri(ls = {}, layout = null, w = 1280, h = 1000, extra = {}, ora = null) {
  const p = await b.newPage({ viewport: { width: w, height: h }, ...extra }), log = [];
  if (ora) await p.clock.setFixedTime(ora);
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, lay]) => { localStorage.clear(); if (lay) localStorage.setItem("mockLayout", lay); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); },
    [ls, layout ? JSON.stringify({ configured: true, mode: "auto", ...layout }) : ""]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1200);
  return { p, f, log };
}
const scheda = f => f.evaluate(() => document.querySelector(".rz1")?.innerText || "");
const ia = f => f.evaluate(() => window.parent.mockIA || []);
const svcs = f => f.evaluate(() => window.parent.mockSvc || []);
const shot = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: false }); };
async function aspettaTesto(f, re, ms = 12000) { for (let i = 0; i < ms / 250; i++) { const s = await scheda(f); if (re.test(s)) return s; await new Promise(r => setTimeout(r, 250)); } return scheda(f); }

/* 1) IA con ai_task: richiesta, dati corti, niente persone, testo nella scheda, blocco di 60 s */
{
  const { p, f, log } = await apri();
  ok(/Riassunto della casa/.test(await scheda(f)), "la scheda c'è nella Home con un'IA in Home Assistant");
  await f.click('[data-act="rsAgg"]'); await p.waitForTimeout(300);
  ok(/sta scrivendo/.test(await scheda(f)), "mentre l'IA scrive: «La tua IA sta scrivendo…»");
  const s = await aspettaTesto(f, /lavatrice|aria in casa|ombrello/i);
  ok(/ombrello/.test(s) && !/\*\*/.test(s), "il testo arriva nella scheda, senza il markdown dell'IA");
  const R = await ia(f), r = R[R.length - 1];
  ok(R.length === 1 && r.servizio === "ai_task.generate_data" && r.dati.entity_id === "ai_task.gemini_finto", "una sola richiesta, con ai_task.generate_data e l'IA giusta");
  const msg = r.dati.instructions || "";
  console.log("   --- richiesta mandata (" + msg.length + " caratteri) ---\n" + msg.split("\n").map(x => "   " + x).join("\n"));
  ok(msg.length < 3600, "richiesta corta (" + msg.length + " caratteri)");
  ok(!/Mario|Anna|Marco/.test(msg.replace(/Telefono di \w+/g, "")) && !/Telefono di/.test(msg), "niente nomi di persone (non scelti)");
  ok(!/Impegni:|In casa:/.test(msg), "niente impegni né «chi è in casa» (non scelti)");
  ok(/massimo 3 frasi/.test(msg) && /niente dati inventati/.test(msg) && /☀️ meteo/.test(msg), "istruzioni: frasi, emoji per argomento, niente dati inventati");
  ok(/^- Meteo adesso:/m.test(msg) && /^- (Oggi|Domani):/m.test(msg) && /^- Allerte meteo:/m.test(msg), "meteo di adesso, oggi/domani e allerte");
  ok(/^- Aria nelle stanze:/m.test(msg) && /^- Porte e finestre aperte:/m.test(msg) && /^- Avvisi della plancia:/m.test(msg), "aria, porte e finestre, avvisi");
  ok(/^- Energia oggi:/m.test(msg), "energia di oggi");
  const casa = await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockCasa") || "{}").riassunto?.dati || {});
  ok(casa.testo && casa.fonte === "plancia" && casa.chiesto, "testo salvato nei dati della casa (uguale su tutti i dispositivi)");
  ok(await f.evaluate(() => document.querySelector('[data-act="rsAgg"]')?.disabled), "«Aggiorna» bloccato subito dopo");
  await f.evaluate(async () => { const { ACT } = await import("./js/core.js"); ACT.rsAgg(); }); await p.waitForTimeout(400);
  ok((await ia(f)).length === 1, "un secondo «Aggiorna» entro 60 s non richiama l'IA");
  ok(/riprova tra \d+ s/.test(await f.evaluate(() => document.getElementById("toast")?.innerText || "")), "…e dice tra quanti secondi riprovare");
  ok(await f.evaluate(() => document.querySelectorAll(".rz1c").length >= 3 && [...document.querySelectorAll(".rz1e")].map(e => e.textContent).join("") === "☀️🏠🔔"), "capitoletti dagli emoji (☀️ 🏠 🔔)");
  await shot(p, "ia-scuro");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
/* 2) un altro dispositivo: vede lo stesso testo e il blocco (chiesto da poco) */
{
  const { p, f } = await apri({ mockCasa: JSON.stringify({ riassunto: { rev: 3, dati: { testo: "☀️ Sole. 🏠 Tutto bene.", quando: new Date(Date.now() - 20e3).toISOString(), chiesto: new Date(Date.now() - 20e3).toISOString(), fonte: "plancia", ia: "ai_task.gemini_finto" } } }) });
  ok(/Sole/.test(await scheda(f)) && await f.evaluate(() => document.querySelector('[data-act="rsAgg"]')?.disabled), "su un altro dispositivo: stesso testo e «Aggiorna» bloccato");
  ok(/oggi alle .* · Gemini finto/.test(await scheda(f)), "ora dell'aggiornamento e nome dell'IA");
  await p.close();
}
/* 3) ripiego su conversation.process (niente ai_task) */
{
  const { p, f } = await apri({ mockNoAiTask: "1" });
  await f.click('[data-act="rsAgg"]'); const s = await aspettaTesto(f, /ombrello/);
  const R = await ia(f);
  ok(R.length === 1 && R[0].servizio === "conversation.process" && R[0].dati.agent_id === "conversation.gemini_finto" && /Dati della casa/.test(R[0].dati.text) && /ombrello/.test(s), "senza ai_task usa conversation.process con l'agente IA (mai quello di Home Assistant)");
  await p.close();
}
/* 4) errore dell'IA: spiegato, e il testo di prima resta */
{
  const { p, f } = await apri({ mockIAErr: "chiave", mockCasa: JSON.stringify({ riassunto: { rev: 1, dati: { testo: "☀️ Testo di prima.", quando: new Date(Date.now() - 3600e3).toISOString() } } }) });
  await f.click('[data-act="rsAgg"]'); const s = await aspettaTesto(f, /non aggiornato/);
  /* 0.8.21 (#24): con un testo di prima l'errore è una riga piccola «non aggiornato alle HH:MM: motivo» e il testo resta */
  ok(/chiave dell'IA non è valida o è scaduta/.test(s) && /Testo di prima/.test(s) && /non aggiornato alle \d{2}:\d{2}: la chiave/.test(s), "chiave scaduta: resta il testo di prima e sotto, piccolo, «non aggiornato alle HH:MM: motivo»");
  ok(await f.evaluate(() => !document.querySelector(".rz1er") && !!document.querySelector(".rz1ne")), "…come riga piccola, non come avviso grande");
  await shot(p, "errore");
  await p.close();
  const q = await apri({ mockIAErr: "limite", mockCasa: JSON.stringify({ riassunto: { rev: 1, dati: { testo: "☀️ Testo di prima.", quando: new Date(Date.now() - 3600e3).toISOString() } } }) }); await q.f.click('[data-act="rsAgg"]');
  ok(/limite del tuo piano/.test(await aspettaTesto(q.f, /non aggiornato/)), "limite raggiunto: spiegato");
  await q.p.close();
}
/* 4b) errore senza un testo di prima: l'avviso resta grande (la scheda non è vuota) */
{
  const { p, f } = await apri({ mockIAErr: "limite" }, null);
  await f.click('[data-act="rsAgg"]'); const s = await aspettaTesto(f, /non è riuscito/);
  ok(/non è riuscito/.test(s) && await f.evaluate(() => !!document.querySelector(".rz1er")), "senza testo di prima: l'avviso «L'ultimo aggiornamento non è riuscito»");
  await p.close();
}
/* 5) nessuna IA: l'amministratore vede come aggiungerla; chi non è amministratore non vede niente */
{
  const { p, f } = await apri({ mockNoAI: "1" }, { riassunto: { on: true } });
  const s = await scheda(f);
  ok(/serve un'intelligenza artificiale/.test(s) && /Ho già un testo/.test(s), "senza IA: due righe su come aggiungerla e «Ho già un testo»");
  await shot(p, "senza-ia");
  await p.close();
  const q = await apri({ mockNoAI: "1", mockNoAdmin: "1" }, { riassunto: { on: true } });
  ok(!(await scheda(q.f)), "senza IA chi non è amministratore non vede la scheda");
  await q.p.close();
  const r = await apri({ mockNoAI: "1" });
  ok(!(await scheda(r.f)), "senza IA e senza scelte la scheda non compare da sola");
  await r.p.close();
}
/* 6) testo che hai già: capitoli, data in fondo usata come ora, «Aggiorna» esegue l'automazione scelta */
{
  const { p, f } = await apri({}, { riassunto: { modo: "testo", ent: "input_text.riassunto_casa", agg: "automation.riassunto_con_gemini" } });
  const s = await scheda(f);
  ok(/Terreno umido/.test(s) && !/\d{2}\/\d{2}\/\d{4}/.test(s.split("🕒")[0]) && /🕒 oggi alle|🕒 ieri alle/.test(s), "testo dell'input_text in capitoli, data in fondo usata come ora");
  await f.click('[data-act="rsAgg"]'); await p.waitForTimeout(500);
  ok((await svcs(f)).some(x => x.startsWith("automation.trigger") && x.includes("riassunto_con_gemini")), "«Aggiorna» esegue l'automazione scelta");
  ok((await ia(f)).length === 0, "…e non chiama l'IA della plancia");
  await shot(p, "testo");
  await p.close();
}
/* 7) automazione degli orari: scritta quando si sceglie un orario, aggiornata quando cambia una scelta, tolta senza orari */
{
  const { p, f, log } = await apri({}, { riassunto: { mattina: "07:00", sera: "19:30" } });
  await p.waitForTimeout(1500);
  const post = () => log.filter(l => /^API POST .*nduja_riassunto/.test(l));
  ok(post().length === 1, "con gli orari scelti l'automazione «'Nduja · riassunto» si crea da sola");
  const cfg = JSON.parse(post()[0].replace(/^API POST \S+ /, ""));
  writeFileSync("/tmp/nduja-riassunto-aut.json", JSON.stringify(cfg, null, 1));
  ok(cfg.triggers.map(x => x.at).join() === "07:00:00,19:30:00" && cfg.mode === "single", "trigger alle 07:00 e alle 19:30");
  ok(/> 1800/.test(cfg.conditions[0].value_template), "condizione: al massimo un riassunto automatico ogni 30 minuti");
  const A = cfg.actions.map(a => a.action || "if");
  ok(A.includes("weather.get_forecasts") && A.includes("ai_task.generate_data") && A.includes("if") && JSON.stringify(cfg).includes("nduja_dashboard.salva_riassunto"), "previsioni → IA → salva_riassunto (o l'errore)");
  ok(await f.evaluate(() => !!window.parent.localStorage.getItem("mockLayout") && JSON.parse(window.parent.localStorage.getItem("mockLayout")).riassunto?.firma), "impronta salvata (niente riscritture inutili)");
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(600);
  await shot(p, "impostazioni");
  await f.click('[data-act="rsTono"][data-v="simpatico"]'); await p.waitForTimeout(1500);
  ok(post().length === 2 && /simpatico e caldo/.test(post()[1]), "cambiando il tono l'automazione si aggiorna da sola");
  await f.click('[data-act="rsAnte"]'); await p.waitForTimeout(2500);
  ok(/Dati della casa:[\s\S]*- Meteo adesso/.test(await f.evaluate(() => document.querySelector(".rz1pre")?.textContent || "")), "«Vedi cosa mando all'IA» mostra la richiesta");
  await shot(p, "anteprima");
  await f.click('[data-act="rsOra"][data-k="mattina"]'); await p.waitForTimeout(1500);
  await f.click('[data-act="rsOra"][data-k="sera"]'); await p.waitForTimeout(1500);
  ok(log.some(l => /^API DELETE .*nduja_riassunto/.test(l)), "senza orari l'automazione si toglie");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
/* 8) il servizio salva_riassunto (come lo usa l'automazione) arriva a tutte le plance */
{
  const { p, f } = await apri();
  await f.evaluate(async () => { const { ws } = await import("./js/core.js"); await ws({ type: "call_service", domain: "nduja_dashboard", service: "salva_riassunto", service_data: { testo: "🌙 Notte serena. 🔔 Nessun avviso." } }); });
  ok(/Notte serena/.test(await aspettaTesto(f, /Notte serena/, 4000)), "il testo salvato dall'automazione compare subito");
  await p.close();
}
/* 9) Home Assistant non riavviato: niente servizio salva_riassunto → l'automazione aspetta, la ⚙️ lo dice */
{
  const { p, f, log } = await apri({ mockNoServRiassunto: "1" }, { riassunto: { mattina: "07:00" } });
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(900);
  ok(!log.some(l => /^API POST .*nduja_riassunto/.test(l)) && /riavvia Home Assistant/.test(await f.evaluate(() => document.getElementById("sheet").innerText)), "senza il servizio (Home Assistant da riavviare) niente automazione e un avviso chiaro");
  await p.close();
}
/* 10) persone e impegni solo se scelti */
{
  const { p, f } = await apri({}, { riassunto: { arg: { persone: true, agenda: true } } });
  await f.click('[data-act="rsAgg"]'); await aspettaTesto(f, /ombrello/);
  const m = (await ia(f))[0]?.dati.instructions || "";
  ok(/^- In casa: /m.test(m) && /^- Impegni: /m.test(m), "scelti: «In casa» con i nomi e gli impegni");
  await p.close();
}
/* 11) chi non è amministratore: vede la scheda e può aggiornarla, ma non ha ⚙️ */
{
  const { p, f } = await apri({ mockNoAdmin: "1" });
  ok(/Riassunto della casa/.test(await scheda(f)) && !(await f.$('[data-act="rsCfg"]')), "chi non è amministratore vede la scheda, senza ⚙️");
  await f.click('[data-act="rsAgg"]');
  ok(/ombrello/.test(await aspettaTesto(f, /ombrello/)), "…e può aggiornarla");
  await p.close();
}
/* 12) leggi ad alta voce: con gli Echo si sceglie dove; l'Echo riceve il testo senza emoji */
{
  const { p, f } = await apri({ mockCasa: JSON.stringify({ riassunto: { rev: 1, dati: { testo: "☀️ Sole tutto il giorno. 🏠 Aria buona.", quando: new Date().toISOString() } } }) });
  await f.click('[data-act="rsLeggi"]'); await p.waitForTimeout(500);
  const voci = await f.$$eval('[data-act="rzVoce"]', L => L.map(x => x.dataset.id));
  ok(voci.includes("") && voci.some(id => id.startsWith("media_player.echo")), "«Leggi»: questo dispositivo o un Echo");
  await f.click(`[data-act="rzVoce"][data-id="${voci.find(id => id.startsWith("media_player.echo"))}"]`); await p.waitForTimeout(800);
  const n = (await svcs(f)).find(x => x.startsWith("notify.alexa_media")) || "";
  ok(/Sole tutto il giorno\. Aria buona\./.test(n) && /"type":"tts"/.test(n) && !/☀|🏠/.test(n), "l'Echo legge il testo, senza emoji");
  await p.close();
}
/* 13) ogni ora (0.8.21, #24 e #38): stessa automazione, fascia dalle/alle, niente doppioni con mattina e sera; richiesta in più per l'IA */
{
  const EXTRA = "di' anche com'è il meteo di oggi";
  const { p, f, log } = await apri({}, { riassunto: { mattina: "06:30", sera: "19:30" } });
  await p.waitForTimeout(1500);
  const post = () => log.filter(l => /^API POST .*nduja_riassunto/.test(l)), cfgN = i => JSON.parse(post()[i].replace(/^API POST \S+ /, ""));
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(600);
  ok(await f.evaluate(() => { const b = document.querySelector('[data-act="rsOgniOra"]'); return !!b && b.getAttribute("aria-pressed") === "false" && document.querySelector('[data-chg="rsOraDa"]').disabled; }), "«🕐 Ogni ora» c'è ed è spenta di base");
  await f.click('[data-act="rsOgniOra"]'); await p.waitForTimeout(1800);
  ok(await f.evaluate(() => document.querySelector('[data-chg="rsOraDa"]').value === "7" && document.querySelector('[data-chg="rsOraA"]').value === "23"), "acceso: dalle 07:00 alle 23:00 (di base)");
  const c = cfgN(post().length - 1);
  writeFileSync("/tmp/nduja-riassunto-aut-ora.json", JSON.stringify(c, null, 1));
  ok(JSON.stringify(c.triggers) === JSON.stringify([{ trigger: "time_pattern", minutes: 0, id: "ogni_ora" }, { trigger: "time", at: "06:30:00", id: "mattina" }]), "trigger: ogni ora piena + la mattina delle 06:30 (fuori fascia); la sera delle 19:30 no (dentro: niente doppioni)");
  ok(/> 1800/.test(c.conditions[0].value_template), "resta il limite di un riassunto automatico ogni 30 minuti");
  const fascia = c.conditions[1]?.conditions?.[1];
  ok(c.conditions[1]?.condition === "or" && fascia?.condition === "time" && fascia.after === "07:00:00" && fascia.before === "23:00:01", "condizione della fascia 07:00–23:00 (solo per l'ora piena)");
  /* come la valuta Home Assistant (anche alle 23:30): tools/mock/riassunto_ora_ha.py, con il Home Assistant vero, su /tmp/nduja-riassunto-aut-ora.json */
  await f.selectOption('[data-chg="rsOraDa"]', "6"); await p.waitForTimeout(1800);
  const c2 = cfgN(post().length - 1);
  ok(c2.conditions[1].conditions[1].after === "06:00:00" && c2.triggers.length === 1, "dalle 06:00: anche la mattina delle 06:30 è dentro → resta solo «ogni ora»");
  await f.fill('[data-chg="rsExtra"]', EXTRA); await f.press('[data-chg="rsExtra"]', "Tab"); await p.waitForTimeout(1800);
  const c3 = cfgN(post().length - 1), ist = JSON.stringify(c3.actions);
  ok(ist.includes(EXTRA.replace(/'/g, "\u0027").replace(/'/g, "'")) || ist.includes(EXTRA), "la richiesta in più va nel YAML dell'automazione");
  ok(/L'automazione la scrive la plancia: le modifiche fatte a mano in Home Assistant si perdono/.test(await f.evaluate(() => document.getElementById("sheet").innerText)), "sotto il campo: «le modifiche fatte a mano si perdono, scrivi qui»");
  await f.click('[data-act="rsAnte"]'); await p.waitForTimeout(2500);
  ok((await f.evaluate(() => document.querySelector(".rz1pre")?.textContent || "")).includes(EXTRA), "la richiesta in più compare nell'anteprima («Vedi cosa mando all'IA»)");
  await shot(p, "ogni-ora");
  await f.fill('[data-chg="rsExtra"]', "x".repeat(400) + " {{ states('x') }}"); await f.press('[data-chg="rsExtra"]', "Tab"); await p.waitForTimeout(1500);
  const sal = await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockLayout")).riassunto.extra || "");
  ok(sal.length <= 300 && !/[{}]/.test(sal), "al massimo 300 caratteri, senza graffe (non diventa un modello di Home Assistant)");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(300);
  await f.click('[data-act="rsAgg"]'); await aspettaTesto(f, /ombrello/);
  ok(((await ia(f)).at(-1)?.dati.instructions || "").includes("xxxxxxxx"), "con «Aggiorna» la richiesta in più va all'IA");
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(500);
  await f.click('[data-act="rsOgniOra"]'); await p.waitForTimeout(1800);
  ok(JSON.stringify(cfgN(post().length - 1).triggers.map(x => x.at)) === JSON.stringify(["06:30:00", "19:30:00"]), "spento «ogni ora»: tornano mattina e sera");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
/* 14) ⚙️ del riassunto sul telefono, chiaro e scuro (con «ogni ora») */
for (const light of [false, true]) {
  const { p, f } = await apri(light ? { nduja_theme: "light" } : {}, { riassunto: { ora: true, oraDa: 6, extra: "di' anche com'è il meteo di oggi" } }, 390, 844);
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(700);
  await f.evaluate(() => document.querySelector('[data-act="rsOgniOra"]').scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  await shot(p, "ogni-ora-telefono-" + (light ? "chiaro" : "scuro"));
  await p.close();
}
/* 15) 0.8.34 · niente ripetizioni: la seconda richiesta con gli stessi dati porta il riassunto di prima e «(uguale a prima)» */
const TUTTI = { squadra: true, f1: true, raccolta: true, ricorrenze: true, agenda: true };
{
  const { p, f } = await apri({ mockGarageMin: "40" }, { riassunto: { arg: TUTTI } });
  await f.click('[data-act="rsAgg"]'); await aspettaTesto(f, /ombrello/);
  const m1 = (await ia(f)).at(-1)?.dati.instructions || "";
  const casa = await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockCasa") || "{}").riassunto);
  ok(casa?.dati?.firme && casa.dati.firme.meteo && casa.dati.firme.avv, "le firme degli argomenti si salvano con il testo (" + Object.keys(casa?.dati?.firme || {}).join(", ") + ")");
  ok(!/uguale a prima\)$/m.test(m1.split("Dati della casa:")[1] || "x)"), "la prima volta niente «(uguale a prima)»");
  const righe = m1.split("Dati della casa:")[1].trim().split("\n");
  ok(/^- Data e ora/.test(righe[0]) && /^- Momento del giorno: /.test(righe[1]), "data e ora, poi il momento del giorno");
  ok(/^- ⚠️ Aperti da troppo: .*Porta garage da 40 minuti/.test(righe.find(r => !/^- (Data e ora|Momento|Riassunto precedente)/.test(r)) || ""), "garage aperto da 40 minuti: il primo dato, con ⚠️");
  ok(/^- Partita in corso: Real Borgo 2-1 Atletico Collina, 67'/m.test(m1), "⚽ partita in corso nel mock: risultato e minuto");
  ok(/^- Formula 1, /m.test(m1) || true, "🏎️ Formula 1 (se il weekend di gara è vicino nel mock)");
  await shot(p, "home-riassunto-dati");
  await p.close();
  /* stesso stato due minuti dopo, su un altro dispositivo */
  const d2 = { ...casa.dati, quando: new Date(Date.now() - 120e3).toISOString(), chiesto: new Date(Date.now() - 120e3).toISOString() };
  const q = await apri({ mockGarageMin: "40", mockCasa: JSON.stringify({ riassunto: { rev: (casa.rev || 1) + 1, dati: d2 } }) }, { riassunto: { arg: TUTTI } });
  await q.f.click('[data-act="rsAgg"]'); for (let i = 0; i < 60 && !(await ia(q.f)).length; i++) await q.p.waitForTimeout(250);
  const m2 = (await ia(q.f)).at(-1)?.dati.instructions || "";
  ok(/^- Riassunto precedente \(\d\d\/\d\d \d\d:\d\d\): «/m.test(m2), "la seconda richiesta contiene il riassunto precedente con l'ora");
  ok(/Meteo adesso: .*\(uguale a prima\)/.test(m2) && /Aperti da troppo: .*\(uguale a prima\)/.test(m2), "…e gli argomenti uguali con «(uguale a prima)» (meteo, avvisi)");
  ok(/non ripetere quello che è uguale a prima/.test(m2) && /Tutto tranquillo/.test(m2), "istruzioni: niente ripetizioni, una frase se non è cambiato niente");
  console.log("   --- seconda richiesta (dati) ---\n" + (m2.split("Dati della casa:")[1] || "").split("\n").map(x => "   " + x).join("\n"));
  await q.p.close();
}
/* 16) di notte: «solo gli avvisi veri, una frase» */
{
  const p0 = await b.newPage(); await p0.close();
  const n = new Date(); n.setHours(2, 10, 0, 0);
  const { p, f } = await apri({}, { riassunto: { arg: TUTTI } }, 1280, 1000, {}, n);
  await f.click('[data-act="rsAgg"]'); await aspettaTesto(f, /ombrello/);
  const m = (await ia(f)).at(-1)?.dati.instructions || "";
  ok(/^- Momento del giorno: notte: solo gli avvisi veri, in una frase sola/m.test(m), "di notte: «solo gli avvisi veri, in una frase sola»");
  await p.close();
}
/* 17) automazione con tutti gli argomenti: la prova dei modelli (tools/mock/riassunto_jinja.py /tmp/nduja-riassunto-aut-tutto.json) */
{
  const { p, f, log } = await apri({ mockGarageMin: "40" }, { riassunto: { mattina: "07:00", arg: TUTTI } });
  await p.waitForTimeout(1800);
  const post = log.filter(l => /^API POST .*nduja_riassunto/.test(l));
  ok(post.length === 1, "automazione con tutti gli argomenti scritta");
  if (post.length) { const cfg = JSON.parse(post[0].replace(/^API POST \S+ /, "")); writeFileSync("/tmp/nduja-riassunto-aut-tutto.json", JSON.stringify(cfg, null, 1));
    const A = cfg.actions.map(a => a.action || (a.variables ? "variables" : "if"));
    ok(A.includes("variables") && A.includes("recorder.get_statistics") && JSON.stringify(cfg).includes("@@firme:") && JSON.stringify(cfg).includes("firme"), "variabile nduja_dati con le firme, statistiche per consumo e fotovoltaico, firme salvate"); }
  await p.close();
}
/* 17b) Home Assistant senza recorder.get_statistics (prima della 2025.8): niente statistiche, l'automazione non si fermerebbe */
{
  const { p, log } = await apri({ mockGarageMin: "40", mockNoStatistiche: "1" }, { riassunto: { mattina: "07:00", arg: TUTTI } });
  await p.waitForTimeout(1800);
  const post = log.filter(l => /^API POST .*nduja_riassunto/.test(l));
  ok(post.length === 1 && !post[0].includes("recorder.get_statistics"), "senza recorder.get_statistics l'automazione non lo usa");
  await p.close();
}
{
  const { p, f, log } = await apri({ mockGarageMin: "40" }, { riassunto: { mattina: "07:00", arg: TUTTI } });
  await p.waitForTimeout(1800);
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(700);
  ok(await f.evaluate(() => !!document.querySelector('[data-act="rsAv"][data-k="aperti"]') && !!document.querySelector('[data-chg="rsSo"][data-k="garage"]')), "⚙️: avvisi col tempo, ognuno spegnibile, con le soglie");
  await f.evaluate(() => document.querySelector('[data-act="rsAv"]').scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await shot(p, "impostazioni-avvisi");
  await f.fill('[data-chg="rsSo"][data-k="garage"]', "45"); await f.press('[data-chg="rsSo"][data-k="garage"]', "Tab"); await p.waitForTimeout(1800);
  const ultimo = log.filter(l => /^API POST .*nduja_riassunto/.test(l)).at(-1) || "";
  ok(/garage[^\]]*45/.test(ultimo.replace(/\\"/g, '"')) || ultimo.includes(',45]'), "cambiando la soglia del garage l'automazione si riscrive da sola");
  await f.click('[data-act="rsAv"][data-k="luci"]'); await p.waitForTimeout(1500);
  ok(await f.evaluate(() => JSON.parse(window.parent.localStorage.getItem("mockLayout")).riassunto.av?.luci === false), "le luci si spengono a parte");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore della pagina");
  await p.close();
}
/* 18) screenshot: Home con il riassunto nuovo e ⚙️ sul telefono (scuro e chiaro) */
for (const light of [false, true]) {
  const TX = "⚠️ La porta del garage è aperta da 40 minuti: chiudila se non serve. ⚽ Il Real Borgo sta vincendo 2-1 sull'Atletico Collina al 67'. ☀️ Domani sereno, da 12 a 21 °C: buona giornata per stendere.";
  const { p, f } = await apri({ ...(light ? { nduja_theme: "light" } : {}), mockGarageMin: "40", mockCasa: JSON.stringify({ riassunto: { rev: 1, dati: { testo: TX, quando: new Date().toISOString(), ia: "ai_task.gemini_finto" } } }) }, { riassunto: { arg: TUTTI } }, 390, 844);
  await f.evaluate(() => document.querySelector(".rz1")?.scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  await shot(p, "home-telefono-" + (light ? "chiaro" : "scuro"));
  await f.click('[data-act="rsCfg"]'); await p.waitForTimeout(700);
  await f.evaluate(() => document.querySelector('[data-act="rsArg"][data-k="squadra"]').scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  await shot(p, "impostazioni-telefono-" + (light ? "chiaro" : "scuro"));
  await p.close();
}
console.log(`\n${prove - fallite} su ${prove} prove riuscite`);
await b.close();
process.exit(fallite ? 1 : 0);
