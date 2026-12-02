// Prova di «♻️ Imposta la raccolta» (0.8.7) sul finto Home Assistant: la procedura dall'inizio, i comandi del calendario,
// le eccezioni, il pacchetto con un testo per giorno, il calendario vuoto e il rifiuto di Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/prova_raccolta.mjs <scenario> [cartella] [larghezza] [altezza]
//   scenario = nuova | pacchetto | vuoto | rifiuto | tutti      (L=1 tema chiaro, ORA="2026-12-02T19:00" ora fissa)
// Scrive gli screenshot nella cartella e stampa OK / ERRORE per ogni controllo; esce con 1 se un controllo non va.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, scen = "tutti", dir = "/tmp/raccolta", W = "1280", H = "900"] = process.argv;
mkdirSync(dir, { recursive: true });
let errori = 0;
const ok = (c, msg) => { console.log((c ? "OK     " : "ERRORE ") + msg); if (!c) errori++; };

async function apri(ls) {
  const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
  const p = await b.newPage({ viewport: { width: +W, height: +H } });
  if (process.env.ORA) await p.clock.setFixedTime(new Date(process.env.ORA));
  const log = [];
  p.on("pageerror", e => { console.log("PAGEERR", e.message); errori++; });
  p.on("console", m => { log.push(m.text()); if (m.type() === "error" && !/404/.test(m.text())) console.log("CONSOLE", m.text()); });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([light, ls]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [process.env.L || "", ls]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1200);
  return { b, p, f, log };
}
const clic = async (x, sel, attesa = 500) => { await x.f.click(sel); await x.p.waitForTimeout(attesa); };
const foto = (x, nome) => x.p.screenshot({ path: `${dir}/${nome}.png`, fullPage: true });
const foglio = async (x, nome) => { const el = await x.f.$("#sheet"); await el.evaluate(e => e.scrollTop = 0); await x.p.waitForTimeout(150); await el.screenshot({ path: `${dir}/${nome}.png` }); };
/** eventi del calendario come li dà Home Assistant (REST), dai prossimi 60 giorni */
const eventiREST = (x, cal, giorni = 60) => x.f.evaluate(async ([cal, giorni]) => {
  const d = new Date(); d.setHours(0, 0, 0, 0); const a = new Date(+d + giorni * 864e5);
  const r = await fetch(`/api/calendars/${cal}?start=${d.toISOString()}&end=${a.toISOString()}`); return r.json(); }, [cal, giorni]);
const testoFoglio = x => x.f.$eval("#sheet", e => e.innerText);

/* ---------- casa senza raccolta: la procedura dall'inizio ---------- */
async function nuova() {
  const x = await apri({ mockRaccolta: "nessuna" });
  ok(await x.f.$('[data-act="rfImposta"]') !== null, "nuova: la scheda vuota della Home invita l'amministratore («Imposta la raccolta»)");
  await foto(x, "1-home-vuota");
  await clic(x, '[data-act="rfImposta"]');
  await foglio(x, "2-passo0");
  ok(/Nuovo calendario|New calendar/.test(await testoFoglio(x)), "nuova: senza calendari della raccolta propone un calendario nuovo");
  ok(/Waste Collection Schedule/.test(await testoFoglio(x)), "nuova: c'è la riga del calendario automatico del comune");
  await clic(x, '[data-act="rcPasso"][data-v="1"]');
  /* lunedì e giovedì umido, martedì plastica, mercoledì carta, venerdì vetro (ogni 2 settimane), sabato secco, mercoledì verde (aprile-ottobre) */
  for (const [k, g] of [["umido", 0], ["umido", 3], ["plastica", 1], ["carta", 2], ["vetro", 4], ["secco", 5], ["verde", 2]]) await clic(x, `[data-act="rcTipo"][data-k="${k}"][data-g="${g}"]`, 150);
  await foglio(x, "3-giorni");
  await clic(x, '[data-act="rcNomi"]');
  await x.f.fill('[data-chg="rcN"][data-k="plastica"]', "Multimateriale"); await x.f.press('[data-chg="rcN"][data-k="plastica"]', "Tab"); await x.p.waitForTimeout(300);
  await foglio(x, "3b-nomi");
  await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcOgni"][data-k="vetro"][data-v="2"]');
  await clic(x, '[data-act="rcParte"][data-k="vetro"] >> nth=1');
  await x.f.check('[data-chg="rcMesi"][data-k="verde"]'); await x.p.waitForTimeout(400);
  await foglio(x, "4-ogni-quanto");
  await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await foglio(x, "5-anteprima");
  await clic(x, '[data-act="rcSalva"]', 3500);
  const L = await eventiREST(x, "calendar.raccolta_differenziata", 400);
  const regole = [...new Set(L.map(e => e.summary + " " + e.rrule))].sort();
  console.log("       ripetizioni:", regole.join(" | "));
  ok(regole.length === 6, "nuova: 6 ripetizioni create (una per rifiuto)");
  ok(regole.some(r => /^Multimateriale FREQ=WEEKLY;BYDAY=TU$/.test(r)), "nuova: il nome scelto è il titolo dell'evento");
  ok(regole.some(r => /^Umido FREQ=WEEKLY;BYDAY=MO,TH$/.test(r)), "nuova: più giorni nella stessa regola (BYDAY=MO,TH)");
  ok(regole.some(r => /^Vetro FREQ=WEEKLY;INTERVAL=2;BYDAY=FR$/.test(r)), "nuova: ogni 2 settimane (INTERVAL=2)");
  ok(regole.some(r => /^Verde e sfalci FREQ=WEEKLY;BYDAY=WE;BYMONTH=4,5,6,7,8,9,10$/.test(r)), "nuova: verde solo da aprile a ottobre (BYMONTH)");
  ok(L.every(e => /'Nduja/.test(e.description || "") && e.start?.date), "nuova: eventi di tutto il giorno con «'Nduja» nella descrizione");
  const vetro = L.filter(e => e.summary === "Vetro").map(e => e.start.date);
  ok(vetro.length >= 2 && vetro.every((d, i) => !i || (new Date(d) - new Date(vetro[i - 1])) === 14 * 864e5), "nuova: il vetro passa davvero ogni 14 giorni (" + vetro.slice(0, 3).join(", ") + ")");
  const lun = new Date(); lun.setDate(lun.getDate() - (lun.getDay() + 6) % 7 + 7);
  ok(vetro[0] >= lun.toISOString().slice(0, 10), "nuova: il vetro parte dalla settimana prossima, come scelto");
  ok(x.log.some(l => /CAL \{"type":"calendar\/event\/create","entity_id":"calendar\.raccolta_differenziata","event":\{"summary":"Umido","dtstart":"\d{4}-\d\d-\d\d","dtend":"\d{4}-\d\d-\d\d","description":".*'Nduja.*","rrule":"FREQ=WEEKLY;BYDAY=MO,TH"\}\}/.test(l)), "nuova: forma del comando calendar/event/create come Home Assistant 2026.11");
  ok(x.log.some(l => /"handler":"local_calendar"/.test(l)) && x.log.some(l => /"calendar_name":"Raccolta differenziata"/.test(l)), "nuova: calendario creato con il flusso local_calendar");
  await x.f.evaluate(() => location.hash = "home"); await x.p.waitForTimeout(1500);
  ok(await x.f.$('.rfr1') !== null, "nuova: la scheda della Home mostra i ritiri");
  await foto(x, "6-home-dopo");
  /* riaprire e cambiare solo il secco: le altre ripetizioni restano uguali (stesso uid) */
  const uidPrima = Object.fromEntries(L.map(e => [e.summary, e.uid]));
  await clic(x, '[data-act="edToggle"]'); await clic(x, '[data-act="rfEdit"]');
  await foglio(x, "6b-fonti");
  await clic(x, '#sheet [data-act="rfImposta"]');
  ok(/Settimana della raccolta|Collection week/.test(await testoFoglio(x)), "modifica: riapre la settimana salvata");
  await clic(x, '[data-act="rcTipo"][data-k="secco"][data-g="5"]', 150); await clic(x, '[data-act="rcTipo"][data-k="secco"][data-g="0"]', 150);
  await clic(x, '[data-act="rcPasso"][data-v="1"]'); await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcSalva"]', 1500);
  const L2 = await eventiREST(x, "calendar.raccolta_differenziata", 400);
  ok(L2.filter(e => e.summary === "Umido").every(e => e.uid === uidPrima.Umido), "modifica: l'umido non cambiato resta lo stesso evento");
  const secco = [...new Set(L2.filter(e => e.summary === "Indifferenziato").map(e => e.rrule))];
  ok(secco.some(r => /BYDAY=MO$/.test(r)) && !L2.some(e => e.summary === "Indifferenziato" && new Date(e.start.date) > new Date(Date.now() + 864e5) && /BYDAY=SA/.test(e.rrule)), "modifica: il secco passa al lunedì da domani (" + secco.join(", ") + ")");
  const tst = await x.f.$eval("#toast", e => e.innerText);
  ok(/Annulla|Undo/.test(tst), "modifica: c'è «Annulla»");
  await clic(x, '#toast [data-act="toastAz"]', 3000);
  const L3 = await eventiREST(x, "calendar.raccolta_differenziata", 400);
  if (process.env.DEBUG) console.log("       secco dopo annulla:", JSON.stringify([...new Set(L3.filter(e => e.summary === "Indifferenziato").map(e => e.start.date.slice(5) + " " + e.rrule))].slice(0, 6)), tst);
  ok(L3.some(e => e.summary === "Indifferenziato" && /BYDAY=SA/.test(e.rrule) && new Date(e.start.date) > new Date(Date.now() + 864e5)) && !L3.some(e => e.summary === "Indifferenziato" && /BYDAY=MO$/.test(e.rrule)), "annulla: il secco torna al sabato");
  /* eccezione: tocco un giorno nella scheda della Home e sposto quella data */
  await clic(x, '[data-act="edToggle"]', 1200);
  const g = await x.f.$('.rfx1[data-act="rfGiorno"]');
  ok(!!g, "eccezioni: i giorni della scheda si toccano");
  if (g) {
    const d = await g.getAttribute("data-d"); await g.click(); await x.p.waitForTimeout(900);
    await foglio(x, "7-eccezione");
    const nuovo = new Date(d + "T12:00:00"); nuovo.setDate(nuovo.getDate() + 1); const ns = nuovo.toISOString().slice(0, 10);
    await x.f.fill("#rc1d0", ns); await clic(x, '[data-act="rcSposta"][data-i="0"]', 1200);
    const L4 = await eventiREST(x, "calendar.raccolta_differenziata", 30);
    ok(L4.some(e => e.start.date === ns && e.recurrence_id === d.replace(/-/g, "")), `eccezioni: ritiro del ${d} spostato al ${ns} (solo quella data)`);
    await x.f.$(`.rfx1[data-d="${ns}"]`).then(e => e?.click()); await x.p.waitForTimeout(900);
    const n0 = (await eventiREST(x, "calendar.raccolta_differenziata", 30)).length;
    const b = await x.f.$('[data-act="rcToglie"]'); if (b) { await b.click(); await x.p.waitForTimeout(300); await b.click(); await x.p.waitForTimeout(1200); }
    ok((await eventiREST(x, "calendar.raccolta_differenziata", 30)).length === n0 - 1, "eccezioni: «Niente ritiro quel giorno» toglie una data sola");
  }
  /* tema chiaro e telefono vengono dalle altre corse (L=1, larghezza 390) */
  await x.b.close();
}

/* ---------- casa con il pacchetto dei 7 testi ---------- */
async function pacchetto() {
  const x = await apri({ mockRaccolta: "pacchetto" });
  const t1 = await x.f.$eval("body", e => e.innerText);
  ok(/Stasera esponi|Oggi si ritira|Put out tonight|Collected today/.test(t1) && !(await x.f.$('.rfv1')), "pacchetto: riconosciuto da solo come fonte (oggi e domani)");
  await foto(x, "8-pacchetto-home");
  await x.f.evaluate(() => location.hash = "home"); await clic(x, '[data-act="edToggle"]').catch(() => {});
  await clic(x, '[data-act="rfEdit"]');
  await foglio(x, "9-pacchetto-fonti");
  ok(/testi dei giorni|day texts/i.test(await testoFoglio(x)), "pacchetto: nel ✏️ della raccolta compare tra le fonti trovate");
  await clic(x, '[data-act="rfImposta"]');
  await foglio(x, "10-pacchetto-passo0");
  ok(/Usa quello che hai già|Use what I have/.test(await testoFoglio(x)), "pacchetto: propone «Usa quello che hai già» e «Passa al calendario»");
  await clic(x, '[data-act="rcDaPac"]');
  await foglio(x, "11-pacchetto-copiato");
  const on = await x.f.$$eval(".rc1x.on", L => L.map(e => e.dataset.k + e.dataset.g).sort().join(","));
  ok(on === "carta3,plastica1,secco5,umido0,umido4", "pacchetto: giorni copiati (" + on + ")");
  await clic(x, '[data-act="rcPasso"][data-v="1"]'); await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcSalva"]', 3500);
  const L = await eventiREST(x, "calendar.raccolta_differenziata", 14);
  ok(L.length >= 8, "pacchetto: calendario creato con i ritiri (" + L.length + " in 2 settimane)");
  ok(x.log.every(l => !/input_text\.(set_value|remove)|config_entries\/entry/.test(l)), "pacchetto: niente del pacchetto toccato");
  const lay = await x.p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
  ok(JSON.stringify(lay.waste) === '{"sensors":[],"calendars":["calendar.raccolta_differenziata"],"when":{}}', "pacchetto: la raccolta ora legge solo il calendario (" + JSON.stringify(lay.waste) + ")");
  await x.b.close();
}

/* ---------- casa con un calendario dei rifiuti vuoto ---------- */
async function vuoto() {
  const x = await apri({ mockRaccolta: "vuoto" });
  await clic(x, '[data-act="rfImposta"]');
  await foglio(x, "12-vuoto-passo0");
  ok(await x.f.$('.rc1o.sel1[data-id="calendar.raccolta_differenziata"]') !== null, "vuoto: propone di riempire il calendario che c'è già");
  await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcTipo"][data-k="carta"][data-g="2"]', 150);
  await clic(x, '[data-act="rcPasso"][data-v="1"]'); await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcSalva"]', 3000);
  ok(!x.log.some(l => /"handler":"local_calendar"/.test(l)), "vuoto: nessun calendario nuovo");
  const L = await eventiREST(x, "calendar.raccolta_differenziata", 21);
  ok(L.length === 3 && L.every(e => e.summary === "Carta"), "vuoto: riempito con la carta del mercoledì (" + L.length + ")");
  await x.b.close();
}

/* ---------- Home Assistant rifiuta: i passi a mano ---------- */
async function rifiuto() {
  const x = await apri({ mockRaccolta: "nessuna", mockNoFlow: "1" });
  await clic(x, '[data-act="rfImposta"]'); await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcTipo"][data-k="umido"][data-g="0"]', 150);
  await clic(x, '[data-act="rcPasso"][data-v="1"]'); await clic(x, '[data-act="rcPasso"][data-v="1"]');
  await clic(x, '[data-act="rcSalva"]', 2500);
  await foglio(x, "13-rifiuto");
  ok(/Calendario locale|Local Calendar/.test(await testoFoglio(x)) && await x.f.$('[data-act="rcApriHA"]') !== null, "rifiuto: compaiono i passi a mano con il link");
  await x.b.close();
}

const S = { nuova, pacchetto, vuoto, rifiuto };
for (const k of scen === "tutti" ? Object.keys(S) : [scen]) { console.log("— " + k); await S[k](); }
console.log(errori ? `${errori} ERRORI` : "tutto OK");
process.exit(errori ? 1 : 0);
