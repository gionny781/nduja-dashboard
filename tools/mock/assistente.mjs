// Prova dell'assistente 0.8.35 sul finto Home Assistant: 📜 regole e 🧠 memoria (con le istruzioni che arrivano all'IA), 🔒 conferma prima di aprire,
// 🎛️ chip dei dispositivi toccati con ↶ Annulla, ✨ «Com'è la casa?», ⏱️ comandi a tempo (tempo accelerato), riconoscimento del tempo nelle frasi.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/assistente.mjs [cartella-per-le-schermate]
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0, prove = 0;
const ok = (c, n) => { prove++; if (!c) errori++; console.log((c ? "✓ " : "✗ ") + n); };
async function apri(ls = {}, vp = { width: 390, height: 844 }, hash = "") {
  const p = await b.newPage({ viewport: vp, deviceScaleFactor: DIR ? 2 : 1 });
  p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html${hash}`);
  await p.evaluate(ls => { localStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, { nduja_asVoce: "0", ...ls });
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1000);
  return { p, f };
}
const apriChat = async (p, f) => { await f.click('[data-act="vcApri"]'); await p.waitForTimeout(600); };
async function di(p, f, frase, attesa = 1300) { await f.fill("#vc1q", frase); await f.press("#vc1q", "Enter"); await p.waitForTimeout(attesa); }
const testo = f => f.locator("#vc1m").innerText();
const svcs = p => p.evaluate(() => window.mockSvc || []);
const dati = p => p.evaluate(() => JSON.parse(localStorage.getItem("mockAssistente") || "{}"));
const foto = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png` }); };

/* 1. regole e memoria con un agente con IA (Gemini finto) */
{ const { p, f } = await apri({ mockAssistPref: "pl_gemini", mockAssistente: JSON.stringify({ regole: "Di notte non accendere le luci oltre il 30 %\nQuando dico buonanotte spegni tutte le luci" }) });
  await apriChat(p, f);
  await di(p, f, "ricordati che il gatto si chiama Micio");
  ok((await dati(p)).ricordi?.[0]?.testo === "il gatto si chiama Micio", "«ricordati che…» salva il ricordo in Home Assistant");
  ok(/Me lo ricordo/.test(await testo(f)), "…e lo conferma in chat");
  ok(!(await p.evaluate(() => window.mockAssistChiedi)), "…senza mandare la frase all'assistente");
  await di(p, f, "accendi le luci della cucina", 1600);
  const ch = await p.evaluate(() => window.mockAssistChiedi);
  ok(ch?.msg?.type === "nduja_dashboard/assistente_chiedi" && ch.msg.agent_id === "conversation.google_generative_ai", "con un'IA la domanda passa da assistente_chiedi");
  ok(/oltre il 30 %/.test(ch?.extra_system_prompt || "") && /buonanotte/.test(ch.extra_system_prompt), "le regole arrivano all'IA come istruzioni in più");
  ok(/il gatto si chiama Micio/.test(ch?.extra_system_prompt || "") && /\d{4}-\d\d-\d\d: il gatto/.test(ch.extra_system_prompt), "…e anche il ricordo, con la data");
  ok(ch?.msg?.text === "accendi le luci della cucina", "la frase resta pulita (le regole non sono nel testo)");
  await di(p, f, "dimentica il gatto", 900);
  ok(/Tolgo questo ricordo\? «il gatto si chiama Micio»/.test(await testo(f)), "«dimentica il gatto» chiede conferma del ricordo più simile");
  ok((await dati(p)).ricordi.length === 1, "…e finché non confermi resta");
  await f.locator('[data-act="vcSi"]').last().click(); await p.waitForTimeout(700);
  ok((await dati(p)).ricordi.length === 0, "✅ Sì: il ricordo è tolto");
  await p.close(); }

/* 2. con l'agente di Home Assistant (senza IA) niente regole: conversation/process come prima; chip, ↶ Annulla */
{ const { p, f } = await apri({ mockAssistente: JSON.stringify({ regole: "Una regola" }) });
  await apriChat(p, f);
  await di(p, f, "accendi le luci della cucina", 1500);
  ok((await f.evaluate(() => window.ndujaAssistUltimo?.tipo)) === "conversation/process" && !(await p.evaluate(() => window.mockAssistChiedi)), "agente senza IA: regole non mandate, conversation/process");
  ok(await f.locator(".vc1ch").count() === 2, "risposta con due luci → due chip (" + await f.locator(".vc1ch").count() + ")");
  ok(await f.locator(".vc1ch.on").count() === 2, "…accese, con lo stato attuale");
  ok(await f.locator('.vc1ch input[type=range]').count() >= 1, "…e il cursore per la luce dimmerabile");
  await foto(p, "assistente-chip");
  await p.evaluate(() => { window.mockSvc = []; });
  await f.click('[data-act="vcAnnulla"]'); await p.waitForTimeout(700);
  const S = await svcs(p);
  ok(S.some(x => x.startsWith("light.turn_off") && x.includes("light.cucina")) && S.some(x => x.startsWith("light.turn_on") && x.includes("light.faretti_cucina") && x.includes('"brightness":120')), "↶ Annulla rimette lo stato di prima (" + S.join(" | ") + ")");
  ok(await f.locator('[data-act="vcAnnulla"]').count() === 0, "…e il pulsante sparisce");
  await p.evaluate(() => { window.mockSvc = []; });
  await f.locator('[data-act="vcChip"]').first().click(); await p.waitForTimeout(400);
  ok((await svcs(p)).some(x => /^light\.toggle/.test(x)), "tocco sul chip: acceso/spento");
  /* ✨ com'è la casa */
  await f.click('[data-act="vcCasa"]'); await f.locator(".vc1b.rz").waitFor({ timeout: 6000 }).catch(() => {});
  ok(await f.locator(".vc1b.rz").count() === 1, "✨ mostra il riassunto della casa come risposta");
  ok(await f.locator('[data-act="vcCasaNuova"]').count() === 1, "…con «Fallo nuovo»");
  await foto(p, "assistente-riassunto");
  await p.close(); }

/* 3. 🔒 conferma per aprire */
{ const { p, f } = await apri();
  await apriChat(p, f);
  await di(p, f, "apri il cancello", 900);
  ok(/Confermi: apri il cancello\?/.test(await testo(f)), "«apri il cancello» → «Confermi: apri il cancello?»");
  ok(!(await svcs(p)).some(x => x.includes("cover.cancello")), "…e il cancello non si apre ancora");
  await foto(p, "assistente-conferma");
  await f.locator('[data-act="vcSi"]').last().click(); await p.waitForTimeout(1400);
  ok((await svcs(p)).some(x => x.startsWith("cover.open_cover") && x.includes("cover.cancello")), "✅ Sì: la frase parte e il cancello si apre");
  await di(p, f, "sblocca la serratura", 900);
  await f.locator('[data-act="vcNo"]').last().click(); await p.waitForTimeout(400);
  ok(/non faccio niente/.test(await testo(f)), "✖️ No: non parte niente");
  await di(p, f, "apri la tapparella della cucina", 1300);
  ok(!/Confermi: apri la tapparella/.test(await testo(f)), "aprire una tapparella non chiede conferma");
  await p.close(); }
{ const { p, f } = await apri({ nduja_asConf: "0" });
  await apriChat(p, f);
  await di(p, f, "apri il cancello", 1400);
  ok(!/Confermi/.test(await testo(f)) && (await svcs(p)).some(x => x.includes("cover.cancello")), "conferma spenta in ⚙️: si apre subito");
  await p.close(); }
{ const { p, f } = await apri({ mockCodiceDemo: "1234" });
  await apriChat(p, f);
  await di(p, f, "apri il cancello", 1200);
  const storia = await p.evaluate(() => localStorage.getItem("nduja_asStoria") || "");
  ok(!/Confermi/.test(storia) && /Inserisci il codice/.test(await f.locator("body").innerText()), "col codice per aprire: solo il tastierino, niente doppia domanda");
  await p.close(); }

/* 4. ⏱️ comandi a tempo (tempo 100 volte più veloce: 5 minuti = 3 secondi) */
{ const { p, f } = await apri({ mockComandiX: "100" });
  await apriChat(p, f);
  await di(p, f, "tra 5 minuti spegni le luci della cucina", 700);
  const d = await dati(p);
  ok(d.comandi?.length === 1 && d.comandi[0].frase === "Spegni le luci della cucina", "«tra 5 minuti…» → programmato in Home Assistant senza la parte del tempo");
  ok(Math.abs(Date.parse(d.comandi[0].quando) - Date.now() - 5 * 60e3) < 10e3, "…all'ora giusta");
  ok(await f.locator(".vc1pi").count() === 1 && /In programma/.test(await f.locator(".vc1pr").innerText()), "nella chat l'elenco «⏱️ In programma»");
  await foto(p, "assistente-programma");
  await p.waitForTimeout(3500);
  ok((await p.evaluate(() => window.mockComandiFatti || [])).some(x => x.frase === "Spegni le luci della cucina"), "all'ora giusta il comando parte (da Home Assistant)");
  ok((await dati(p)).comandi.length === 0 && await f.locator(".vc1pi").count() === 0, "…e sparisce dall'elenco");
  await di(p, f, "alle 23 chiudi le tapparelle", 700);
  await f.click('[data-act="vcTogliCmd"]'); await p.waitForTimeout(500);
  ok((await dati(p)).comandi.length === 0, "✖️ annulla un comando in programma");
  /* il riconoscimento del tempo */
  const R = await f.evaluate(async () => {
    const { tempoDi } = await import("./js/assistente.js");
    const base = new Date(2026, 11, 17, 15, 0, 0), q = s => { const r = tempoDi(s, base); return r ? [r.quando.getDate(), r.quando.getHours(), r.quando.getMinutes(), r.resto] : null; };
    return { a: q("tra 10 minuti spegni la luce della cucina"), b: q("alle 23 chiudi le tapparelle"), c: q("fra mezz'ora spegni il condizionatore"), d: q("stasera alle 9 accendi la luce del portico"),
      e: q("domani alle 7:30 alza le tapparelle"), f: q("che tempo fa domani alle 9?"), g: q("porta il termostato a 21"), h: q("alle 11 spegni la TV"), i: q("tra un'ora e mezza spegni la lavatrice"),
      j: q("in 20 minutes turn off the lights"), k: q("accendi la luce al 50 %"), l: q("imposta la luce alle 40 %") };
  });
  ok(JSON.stringify(R.a) === JSON.stringify([17, 15, 10, "Spegni la luce della cucina"]), "«tra 10 minuti» " + JSON.stringify(R.a));
  ok(JSON.stringify(R.b) === JSON.stringify([17, 23, 0, "Chiudi le tapparelle"]), "«alle 23» " + JSON.stringify(R.b));
  ok(JSON.stringify(R.c) === JSON.stringify([17, 15, 30, "Spegni il condizionatore"]), "«fra mezz'ora» " + JSON.stringify(R.c));
  ok(JSON.stringify(R.d) === JSON.stringify([17, 21, 0, "Accendi la luce del portico"]), "«stasera alle 9» " + JSON.stringify(R.d));
  ok(JSON.stringify(R.e) === JSON.stringify([18, 7, 30, "Alza le tapparelle"]), "«domani alle 7:30» " + JSON.stringify(R.e));
  ok(R.f === null && R.g === null && R.k === null && R.l === null, "domande, temperature e percentuali non diventano comandi a tempo");
  ok(JSON.stringify(R.h) === JSON.stringify([17, 23, 0, "Spegni la TV"]), "«alle 11» detto alle 15 → le 23 " + JSON.stringify(R.h));
  ok(JSON.stringify(R.i) === JSON.stringify([17, 16, 30, "Spegni la lavatrice"]), "«tra un'ora e mezza» " + JSON.stringify(R.i));
  ok(JSON.stringify(R.j) === JSON.stringify([17, 15, 20, "Turn off the lights"]), "«in 20 minutes» " + JSON.stringify(R.j));
  await p.close(); }

/* 5. Home Assistant non riavviato: memoria e comandi a tempo lo dicono, il resto funziona */
{ const { p, f } = await apri({ mockNoAssistente: "1", mockAssistPref: "pl_gemini" });
  await apriChat(p, f);
  await di(p, f, "ricordati che la chiave è sotto il vaso", 900);
  ok(/riavviare Home Assistant/.test(await testo(f)), "senza riavvio: «ricordati» spiega cosa fare");
  await di(p, f, "accendi le luci della cucina", 1500);
  ok(await f.locator(".vc1ch").count() === 2, "…e i comandi normali vanno lo stesso");
  await p.close(); }

/* 6. ⚙️ → Assistente: regole, ricordi, conferma (amministratore e no), telefono e desktop, scuro e chiaro */
for (const [nome, ls, vp, hash] of [["tel", {}, { width: 390, height: 844 }, ""], ["desk", {}, { width: 1280, height: 900 }, "#light"], ["noadmin", { mockNoAdmin: "1" }, { width: 390, height: 844 }, ""]]) {
  const { p, f } = await apri({ ...ls, mockAssistente: JSON.stringify({ regole: "Di notte non accendere le luci oltre il 30 %", ricordi: [{ id: "abc123", testo: "il gatto si chiama Micio", data: "2026-12-12", chi: "Mario Demo" }] }) }, vp, hash);
  await f.evaluate(() => location.hash = "impostazioni"); await p.waitForTimeout(1500);
  await f.click("#im-voce>.im1t"); await p.waitForTimeout(900);
  await f.locator(".vc1set").scrollIntoViewIfNeeded(); await f.locator(".vc1fl").scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const adm = nome !== "noadmin";
  ok(await f.locator('textarea[data-chg="vcRegole"]').count() === (adm ? 1 : 0) && /oltre il 30 %/.test(await f.locator(".vc1set").innerText() + await f.locator(".vc1set").evaluate(e => e.querySelector("textarea.vc1rg")?.value || "")), `⚙️ ${nome}: regole ${adm ? "modificabili" : "in sola lettura"}`);
  ok(await f.locator('[data-act="vcRicTogli"]').count() === (adm ? 1 : 0), `⚙️ ${nome}: ricordi ${adm ? "con 🗑" : "senza 🗑"}`);
  ok(await f.locator('[data-act="vcConf"]').count() === 2, `⚙️ ${nome}: «Chiedi conferma per aprire e sbloccare»`);
  if (nome === "tel") {
    await f.fill('textarea[data-chg="vcRegole"]', "Regola uno\n\nRegola due"); await f.locator('textarea[data-chg="vcRegole"]').dispatchEvent("change"); await p.waitForTimeout(500);
    ok((await dati(p)).regole === "Regola uno\nRegola due", "le regole si salvano in Home Assistant (righe vuote tolte)");
    await f.fill('input[data-chg="vcRic"]', "il gatto si chiama Fufi"); await f.locator('input[data-chg="vcRic"]').dispatchEvent("change"); await p.waitForTimeout(500);
    ok((await dati(p)).ricordi[0].testo === "il gatto si chiama Fufi", "un ricordo si corregge");
    await f.click('[data-act="vcRicTogli"]'); await f.click('[data-act="vcRicTogli"]'); await p.waitForTimeout(500);
    ok((await dati(p)).ricordi.length === 0, "…e si cancella (con il secondo tocco)");
  }
  await foto(p, "assistente-impostazioni-" + nome);
  await p.close();
}
/* 7. foto della chat su desktop (tema chiaro) */
if (DIR) { const { p, f } = await apri({ mockAssistente: JSON.stringify({ comandi: [{ id: "c1a2b3c4d5", frase: "Chiudi le tapparelle", quando: new Date(Date.now() + 3 * 3600e3).toISOString(), chi: "Mario Demo" }] }) }, { width: 1280, height: 900 }, "#light");
  await apriChat(p, f); await di(p, f, "accendi le luci della cucina", 1500); await di(p, f, "apri il cancello", 900);
  await foto(p, "assistente-desktop-chiaro"); await p.close(); }
await b.close();
console.log(`\n${prove} prove, ${errori} errori`);
process.exit(errori ? 1 : 0);
