// Prova di 📢 Annunci completi (0.8.23) sul finto Home Assistant: Echo di alexa_media, Sonos, Google Nest e gruppo Cast, tts.google_translate_it_it e tts.piper.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/annunci.mjs [cartella-per-le-schermate]
// Controlla: altoparlanti non Alexa nelle pillole (le TV no), invio misto (notify.alexa_media + tts.speak), volume giorno/notte (automazione,
// per altoparlante, «Applica adesso»), messaggi a orario (automazione con giorni, «solo se c'è qualcuno», testi a caso; interruttore, ✏️, 🗑 al secondo
// tocco), motore TTS scelto, casa senza Echo (pagina «Annunci»), senza motore TTS (solo Echo), chi non è amministratore.
// Le automazioni scritte restano in /tmp/nduja-annunci-volume.json e /tmp/nduja-annunci-msg.json per tools/mock/annunci_ha.py.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
async function apri(ls = {}, pagina = "alexa", w = 1280, h = 1100, light = false, layout = null) {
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
const svcs = f => f.evaluate(() => window.parent.mockSvc || []);
const nessunErrore = log => !log.some(l => l.startsWith("PAGEERR"));
const api = (log, re) => log.filter(l => /^API (POST|DELETE) /.test(l) && re.test(l));
const corpo = l => JSON.parse(l.slice(l.indexOf("{")));
const ultimo = (log, re) => { const L = api(log, re).filter(l => l.startsWith("API POST")); return L.length ? corpo(L[L.length - 1]) : null; };
const apriSez = (f, k) => f.evaluate(k => { const d = document.querySelector(`details[data-an="${k}"]`); if (d && !d.open) d.querySelector("summary").click(); }, k);

/* 1) pillole e invio misto */
{
  const { p, f, log } = await apri();
  const chips = await f.evaluate(() => [...document.querySelectorAll(".ax1msg .ax1c")].map(x => x.dataset.id || "tutti"));
  ok(chips.includes("media_player.sonos_soggiorno") && chips.includes("media_player.nest_studio") && chips.includes("media_player.casa_tutta"), "pillole: Sonos, Google Nest e gruppo Cast oltre agli Echo");
  ok(!chips.some(x => /tv_soggiorno|google_tv|apple_tv|lg_camera|ma_/.test(x)), "pillole: niente TV né lettori di Music Assistant");
  await f.fill(".ax1msg .ax1q", "A tavola tutti!"); await f.click('.ax1msg [data-act="axInvia"]'); await p.waitForTimeout(900);
  const S1 = await svcs(f);
  ok(S1.some(x => /^notify\.alexa_media .*"A tavola tutti!".*echo_/.test(x)), "«Tutti»: gli Echo con notify.alexa_media");
  const tts = S1.find(x => x.startsWith("tts.speak"));
  ok(!!tts && /sonos_soggiorno/.test(tts) && /nest_studio/.test(tts) && /"tts.google_translate_it_it"/.test(tts) && !/echo_/.test(tts.split("→")[0]), "«Tutti»: gli altri con tts.speak e il primo motore: " + (tts || "").slice(0, 160));
  /* solo il Nest */
  await f.click('.ax1msg [data-act="axChi"][data-id="media_player.nest_studio"]'); await p.waitForTimeout(400);
  await f.fill(".ax1msg .ax1q", "Ciao studio"); await f.click('.ax1msg [data-act="axInvia"]'); await p.waitForTimeout(900);
  const S2 = (await svcs(f)).slice(S1.length);
  ok(S2.length === 1 && /^tts\.speak .*"media_player_entity_id":\["media_player.nest_studio"\].*"Ciao studio"/.test(S2[0]), "solo il Nest: un tts.speak e niente Alexa");
  ok(/Ciao studio/.test(await testo(f, ".ax1rc")), "il messaggio finisce negli ultimi mandati");
  ok(nessunErrore(log), "invio: nessun errore");
  await p.close();
}

/* 2) volume di giorno e di notte */
{
  const { p, f, log } = await apri();
  ok(/Annunci/.test(await testo(f, ".an1c0")), "scheda «📢 Annunci» nella pagina Alexa");
  await apriSez(f, "vol"); await p.waitForTimeout(300);
  await f.click('[data-act="anVolOn"]'); await p.waitForTimeout(2400);
  const c = ultimo(log, /nduja_annunci_volume/);
  ok(!!c && c.triggers.map(x => x.at).join() === "07:00:00,22:00:00", "acceso: automazione con gli orari 07:00 e 22:00");
  const seqG = c?.actions[0].choose[0].sequence || [], seqN = c?.actions[0].choose[1].sequence || [];
  ok(seqG.length === 1 && seqG[0].data.volume_level === 0.4 && seqN[0].data.volume_level === 0.15 && seqG[0].target.entity_id.includes("media_player.sonos_soggiorno") && seqG[0].target.entity_id.includes("media_player.echo_cucina"),
    "giorno 40% e notte 15% su Echo e Sonos insieme");
  /* notte alle 23 e al 10% */
  await f.fill('[data-chg="anOra"][data-k="daN"]', "23:00"); await f.dispatchEvent('[data-chg="anOra"][data-k="daN"]', "change"); await p.waitForTimeout(2200);
  await f.evaluate(() => { const r = document.querySelector('[data-chg="anVol"][data-k="n"]'); r.value = 10; r.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(2200);
  const c2 = ultimo(log, /nduja_annunci_volume/);
  writeFileSync("/tmp/nduja-annunci-volume.json", JSON.stringify(c2, null, 1));   // per tools/mock/annunci_ha.py
  ok(c2.triggers[1].at === "23:00:00" && c2.actions[0].choose[1].sequence[0].data.volume_level === 0.1, "cambiando ora e volume l'automazione si riscrive (23:00, 10%)");
  /* il Sonos del corridoio con il suo volume, l'Echo Pop fuori */
  await f.click('[data-act="anVolSuo"][data-id="media_player.sonos_corridoio"]'); await p.waitForTimeout(500);
  await f.evaluate(() => { const r = document.querySelector('#sheet [data-chg="anVol"][data-k="sg"]'); r.value = 70; r.dispatchEvent(new Event("change", { bubbles: true })); }); await p.waitForTimeout(2200);
  await f.evaluate(() => document.querySelector('[data-act="sheetClose"]')?.click()); await p.waitForTimeout(400);
  await apriSez(f, "vol");
  await f.click('[data-act="anVolCassa"][data-k="media_player.echo_pop_corridoio"]'); await p.waitForTimeout(2200);
  const c3 = ultimo(log, /nduja_annunci_volume/), g3 = c3.actions[0].choose[0].sequence;
  ok(g3.some(x => x.data.volume_level === 0.7 && x.target.entity_id.join() === "media_player.sonos_corridoio") && !g3.some(x => x.target.entity_id.includes("media_player.echo_pop_corridoio")), "volume solo per un altoparlante (70%) e uno tolto");
  await shot(p, "annunci-volume");
  const prima = (await svcs(f)).length;
  await f.click('[data-act="anApplica"]'); await p.waitForTimeout(900);
  const S = (await svcs(f)).slice(prima).filter(x => x.startsWith("media_player.volume_set"));
  ok(S.length >= 2 && S.some(x => /sonos_corridoio/.test(x)) && !S.some(x => /echo_pop_corridoio/.test(x)), "«Applica adesso»: volume_set per gruppi (" + S.length + ")");
  await apriSez(f, "vol");
  await f.click('[data-act="anVolOn"]'); await p.waitForTimeout(2200);
  ok(api(log, /nduja_annunci_volume/).some(l => l.startsWith("API DELETE")), "spento: automazione del volume tolta");
  ok(nessunErrore(log), "volume: nessun errore");
  await p.close();
}

/* 3) messaggi a orario */
{
  const { p, f, log } = await apri({}, "alexa", 390, 844);
  await apriSez(f, "msg");
  await f.click('[data-act="anMsgNuovo"]'); await p.waitForTimeout(500);
  await f.fill("#an1ora", "07:30");
  for (const g of ["sat", "sun"]) { await f.click(`[data-act="anGiorno"][data-k="${g}"]`); await p.waitForTimeout(200); }
  await f.fill("#an1tx", "Buongiorno! Si va a scuola\nSveglia, è ora di colazione");
  await f.click('[data-act="anMsgCassa"][data-k="media_player.nest_studio"]'); await p.waitForTimeout(200);
  await shot(p, "annunci-msg-foglio", false);
  ok(/Lun/.test(await testo(f, ".an1g")) && await f.evaluate(() => !document.querySelector('[data-act="anGiorno"][data-k="sat"]').classList.contains("on")), "foglio: sabato e domenica tolti");
  ok(await f.evaluate(() => document.getElementById("an1tx").value.includes("colazione")), "i testi scritti restano dopo aver toccato i giorni");
  await f.click('[data-act="anMsgSalva"]'); await p.waitForTimeout(2600);
  const L = api(log, /nduja_annuncio_/).filter(l => l.startsWith("API POST")), c = L.length ? corpo(L[0]) : null;
  ok(!!c && c.triggers[0].at === "07:30:00", "automazione del messaggio alle 07:30");
  if (c) writeFileSync("/tmp/nduja-annunci-msg.json", JSON.stringify(c, null, 1));
  ok(c?.conditions.some(x => x.condition === "time" && x.weekday.join() === "mon,tue,wed,thu,fri") && c.conditions.some(x => x.entity_id === "zone.home" && x.above === 0), "dal lunedì al venerdì e solo se c'è qualcuno in casa");
  ok(c?.actions[0].variables.testi.length === 2 && /random/.test(c.actions[1].variables.testo), "due testi, uno a caso");
  ok(c?.actions.some(x => x.action === "notify.alexa_media" && x.data.target.includes("media_player.echo_cucina")) && c.actions.some(x => x.action === "tts.speak" && x.data.media_player_entity_id.join() === "media_player.nest_studio"), "Echo con notify.alexa_media e Nest con tts.speak");
  await p.waitForTimeout(500);
  const riga = await testo(f, ".an1m");
  ok(/07:30/.test(riga) && /Buongiorno/.test(riga) && /\+1/.test(riga) && /dal lunedì al venerdì/.test(riga) && /2 altoparlanti/.test(riga), "riga nell'elenco: " + riga.trim());
  await shot(p, "annunci-msg");
  /* interruttore */
  const n0 = (await svcs(f)).length;
  await f.click('.an1m [data-act="anMsgOn"]'); await p.waitForTimeout(700);
  ok((await svcs(f)).slice(n0).some(x => /^automation\.turn_off .*nduja/.test(x) || /^automation\.turn_off/.test(x)), "interruttore: spegne l'automazione");
  /* ✏️ cambia l'ora */
  await f.click('.an1m [data-act="anMsgEd"]'); await p.waitForTimeout(400);
  await f.fill("#an1ora", "07:45"); await f.click('[data-act="anMsgSalva"]'); await p.waitForTimeout(2400);
  const L2 = api(log, /nduja_annuncio_/).filter(l => l.startsWith("API POST"));
  ok(L2.length >= 2 && corpo(L2[L2.length - 1]).triggers[0].at === "07:45:00" && corpo(L2[L2.length - 1]).id === c.id, "✏️: stessa automazione, ora 07:45");
  /* prova */
  const n1 = (await svcs(f)).length;
  await f.click('.an1m [data-act="anMsgEd"]'); await p.waitForTimeout(400); await f.click('[data-act="anMsgProva"]'); await p.waitForTimeout(900);
  ok((await svcs(f)).slice(n1).some(x => /^tts\.speak/.test(x)), "«Provalo adesso» lo fa dire subito");
  await f.evaluate(() => document.querySelector('[data-act="sheetClose"]')?.click()); await p.waitForTimeout(300);
  /* 🗑 al secondo tocco */
  await f.click('.an1m [data-act="anMsgDel"]'); await p.waitForTimeout(500);
  ok(!api(log, /nduja_annuncio_/).some(l => l.startsWith("API DELETE")), "🗑: il primo tocco non cancella");
  await f.click('.an1m [data-act="anMsgDel"]'); await p.waitForTimeout(2400);
  ok(api(log, /nduja_annuncio_/).some(l => l.startsWith("API DELETE")) && !(await f.evaluate(() => !!document.querySelector(".an1m"))), "🗑 al secondo tocco: automazione tolta");
  ok(nessunErrore(log), "messaggi: nessun errore");
  await p.close();
}

/* 4) motore e altoparlanti */
{
  const { p, f, log } = await apri();
  await apriSez(f, "voce");
  await f.selectOption('[data-chg="anMotore"]', "tts.piper"); await p.waitForTimeout(1500);
  await f.click('[data-act="anCassa"][data-k="media_player.casa_tutta"]'); await p.waitForTimeout(1500);
  ok(!(await f.evaluate(() => [...document.querySelectorAll(".ax1msg .ax1c")].some(x => x.dataset.id === "media_player.casa_tutta"))), "altoparlante tolto: sparisce dalle pillole");
  await f.fill(".ax1msg .ax1q", "Prova Piper"); await f.click('.ax1msg [data-act="axInvia"]'); await p.waitForTimeout(900);
  ok((await svcs(f)).some(x => /^tts\.speak .*"Prova Piper".*"tts\.piper"/.test(x)), "motore scelto: tts.piper");
  await shot(p, "annunci-voce");
  ok(nessunErrore(log), "motore: nessun errore");
  await p.close();
}
/* 5) casa senza Echo: la pagina si chiama «Annunci»; senza motore: solo Echo; non amministratore: niente scheda Annunci */
{
  const { p, f, log } = await apri({ mockNoEcho: "1" }, "alexa", 390, 844);
  ok(/Annunci/.test(await f.evaluate(() => document.getElementById("pageTitle")?.textContent || "")), "senza Echo: la pagina si chiama «Annunci»");
  ok(!(await f.evaluate(() => !!document.querySelector(".ax1ts"))), "senza Echo: niente «Annuncio / Parla»");
  await f.fill(".ax1msg .ax1q", "Solo Google"); await f.click('.ax1msg [data-act="axInvia"]'); await p.waitForTimeout(900);
  const S = await svcs(f);
  ok(S.some(x => x.startsWith("tts.speak")) && !S.some(x => x.startsWith("notify.alexa")), "senza Echo: solo tts.speak");
  await shot(p, "annunci-senza-echo");
  ok(nessunErrore(log), "senza Echo: nessun errore");
  await p.close();
}
{
  const { p, f, log } = await apri({ mockNoTTS: "1" });
  ok(!(await f.evaluate(() => [...document.querySelectorAll(".ax1msg .ax1c")].some(x => /sonos|nest/.test(x.dataset.id || "")))), "senza motore TTS: niente pillole non Alexa");
  await apriSez(f, "voce");
  ok(/serve un motore di sintesi vocale/i.test(await testo(f, ".an1c0")), "senza motore TTS: spiega cosa serve");
  ok(nessunErrore(log), "senza motore: nessun errore");
  await p.close();
}
{
  const { p, f, log } = await apri({ mockNoAdmin: "1" });
  ok(!(await f.evaluate(() => !!document.querySelector(".an1c0"))) && await f.evaluate(() => !!document.querySelector(".ax1msg")), "non amministratore: il messaggio sì, la scheda Annunci no");
  ok(nessunErrore(log), "non amministratore: nessun errore");
  await p.close();
}
/* 6) schermate */
if (DIR) for (const [w, h, light, n] of [[390, 844, false, "tel"], [390, 844, true, "tel-chiaro"], [820, 1180, false, "tablet"], [1280, 1100, true, "desk-chiaro"]]) {
  const { p, f, log } = await apri({}, "alexa", w, h, light, { annunci: { vol: { on: true }, msg: [{ id: "abc123", ora: "07:30", giorni: ["mon", "tue", "wed", "thu", "fri"], testi: ["Buongiorno! Si va a scuola"], a: ["media_player.echo_cucina", "media_player.nest_studio"], casa: true }] } });
  await apriSez(f, "vol"); await p.waitForTimeout(500);
  await f.evaluate(() => document.querySelector(".an1c0")?.scrollIntoView()); await p.waitForTimeout(300);
  await shot(p, "annunci-" + n, false);
  ok(nessunErrore(log), "schermate " + n + ": nessun errore");
  await p.close();
}
await b.close();
console.log(fallite ? `\n${fallite} prove fallite` : "\nTutte le prove passate");
process.exit(fallite ? 1 : 0);
