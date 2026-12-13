// Prova dei comandi del dispositivo e di «✨ Cosa vede?» nelle telecamere (0.8.2, issue #1).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/telecamere.mjs [cartella-per-le-schermate]
// Esce con 1 se qualcosa non torna.
// Dalla 0.8.22 senza i citofoni finti (mockNoCitofono): i loro interruttori sono comandi delle loro telecamere e cambierebbero i conti.
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0;
const verifica = (cond, msg) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) errori++; };
async function apri(ls = {}, w = 1280, h = 1000, light = false) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", e => { console.log("PAGEERR", e.message); errori++; });
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); localStorage.setItem("mockNoCitofono", "1"); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(() => location.hash = "telecamere"); await p.waitForTimeout(1200);
  return { p, f };
}
const foto = async (p, nome, intera = true) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: intera }); };
const svcLog = p => p.evaluate(() => (window.mockSvc || []).slice());

/* 1. griglia: anteprima pulita, niente icone dei comandi (0.8.31.3, #27 #35); nella telecamera aperta istantanea e tutto schermo sono pulsanti sotto */
{
  const { p, f } = await apri();
  verifica(!(await f.$('.cm1 [data-act="camCmd"]')), "niente icone dei comandi sull'anteprima");
  await foto(p, "1-griglia");
  await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(1200);
  const sotto = await f.$$eval('.vpk2 [data-act="camVp"]', L => L.map(x => x.dataset.v));
  verifica(sotto.includes("scatta") && sotto.includes("tutto"), "sotto l'immagine: istantanea e tutto schermo (" + sotto.join(", ") + ")");
  verifica(await f.$eval(".vp1.pulita .vpc1", x => getComputedStyle(x).display === "none"), "sopra l'immagine niente pulsanti");
  await f.click('.vpk2 [data-v="tutto"]'); await p.waitForTimeout(600);
  verifica(await f.$eval(".vp1.pulita .vpc1", x => getComputedStyle(x).display !== "none"), "a tutto schermo i pulsanti sopra ci sono (per uscire)");
  await f.evaluate(() => (document.exitFullscreen?.() || Promise.resolve()).catch(() => {})); await f.evaluate(() => document.querySelector(".vp1.full") && document.querySelector('.vp1 [data-v="tutto"]').click()); await p.waitForTimeout(500);
  await foto(p, "1b-aperta", false); await p.close();
}
/* 2. telecamera aperta: tutti i comandi, la sirena col secondo tocco, «Cosa vede?» con l'allegato */
{
  const { p, f } = await apri();
  await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(800);
  const L = await f.$$eval('.cmk2 [data-act="camCmd"]', L => L.map(x => x.dataset.id));
  verifica(L.length === 4 && L[1] === "siren.arlo_cancello_sirena" && !L.some(x => /rilevamento|riavvia|battery/.test(x)), "4 comandi nella telecamera aperta, senza rilevamento, riavvio e pila (" + L.join(", ") + ")");
  await f.click('.cmk2 [data-id="siren.arlo_cancello_sirena"]'); await p.waitForTimeout(300);
  verifica(!(await svcLog(p)).some(x => /^siren\./.test(x)), "primo tocco sulla sirena: niente comando, chiede conferma");
  verifica(/Tocca ancora/.test(await f.$eval('.cmk2 [data-id="siren.arlo_cancello_sirena"]', x => x.textContent)), "il pulsante dice «Tocca ancora»");
  await foto(p, "2-sirena-conferma", false);   // svelta: la conferma dura 3,5 s
  await f.click('.cmk2 [data-id="siren.arlo_cancello_sirena"]'); await p.waitForTimeout(600);
  verifica((await svcLog(p)).some(x => /^siren\.turn_on/.test(x)), "secondo tocco: siren.turn_on");
  verifica(await f.$eval('.cmk2 [data-id="siren.arlo_cancello_sirena"]', x => x.classList.contains("on")), "sirena accesa");
  await f.click('.cmk2 [data-id="siren.arlo_cancello_sirena"]'); await p.waitForTimeout(600);
  verifica((await svcLog(p)).some(x => /^siren\.turn_off/.test(x)), "un tocco la spegne");
  verifica(!!(await f.$('[data-act="camVede"]')), "c'è «✨ Cosa vede?»");
  await f.click('[data-act="camVede"]'); await p.waitForTimeout(500);
  verifica(/Guardo/.test(await f.$eval('[data-act="camVede"]', x => x.textContent)), "mentre aspetta: «Guardo…»");
  verifica(/foto nuova/.test(await f.$eval(".cv1t", x => x.textContent)), "prima chiede una foto nuova alla telecamera (Arlo)");
  await foto(p, "3-attesa");
  verifica((await svcLog(p)).some(x => /^aarlo\.camera_request_snapshot .*camera\.arlo_cancello/.test(x)), "aarlo.camera_request_snapshot sulla telecamera");
  await f.waitForSelector(".cv1f img", { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(1500);
  const req = await p.evaluate(() => (window.mockIA || []).at(-1));
  const att = req?.dati.attachments?.[0]?.media_content_id || "";
  verifica(req?.servizio === "ai_task.generate_data" && /^media-source:\/\/media_source\/local\/nduja\/telecamere\/da_decidere\/arlo_cancello_\d{8}-\d{6}\.jpg$/.test(att) && req.dati.attachments[0].media_content_type === "image/jpeg", "all'IA la foto salvata nei media (" + att + ")");
  const ff = await p.evaluate(a => window.mockCamFoto?.[a.split("/").pop()], att);
  verifica(ff?.nuova === true, "è la foto NUOVA (dopo l'istantanea)");
  verifica(/italiano/.test(req?.dati.instructions || "") && req?.dati.entity_id === "ai_task.gemini_finto", "istruzioni in italiano, IA scelta");
  const tx = await f.$eval(".cv1t", x => x.textContent);
  verifica(/nessuno/.test(tx) && !/\*\*/.test(tx), "risposta sulla foto nuova, senza markdown");
  verifica(!!(await f.$(".cv1f img")) && !(await f.$(".cv1f.old")) && /foto delle \d\d:\d\d/.test(await f.$eval(".cv1fi", x => x.textContent)), "miniatura con l'ora, niente avviso");
  verifica(!!(await f.$('[data-act="camFotoT"]')) && !!(await f.$('[data-act="camFotoB"]')), "«💾 Tieni» e «🗑️ Butta»");
  await foto(p, "4-risposta");
  await f.click('[data-act="camFotoT"]'); await p.waitForTimeout(500);
  verifica((await p.evaluate(a => window.mockCamFoto?.[a.split("/").pop()]?.cartella, att)) === "telecamere" && /Tenuta/.test(await f.$eval(".cv1fi", x => x.textContent)), "Tieni: foto in Media › nduja › telecamere");
  await foto(p, "4b-tenuta");
  await f.click('[data-act="camVede"]'); await p.waitForTimeout(400);
  verifica((await p.evaluate(() => (window.mockIA || []).length)) === 1, "subito dopo: niente seconda richiesta (pausa di 15 s)");
  await foto(p, "4-risposta"); await p.close();
}
/* 3. errori e senza IA */
{
  const { p, f } = await apri({ mockIAErr: "limite" });
  await f.click('[data-act="camLive"][data-id="camera.porta_ingresso"]'); await p.waitForTimeout(600);
  verifica(!(await f.$(".cmk2:not(.vpk2)")), "telecamera senza comandi: niente riga dei comandi");
  await f.click('[data-act="camVede"]'); await p.waitForTimeout(1500);
  verifica(/limite/.test(await f.$eval(".cv1t", x => x.textContent)), "errore spiegato (limite del piano)");
  await foto(p, "5-errore"); await p.close();
}
for (const [k, nome] of [["mockNoAI", "nessuna IA"], ["mockIANoAllegati", "IA che non accetta immagini"], ["mockNoAiTask", "solo l'agente di conversazione"]]) {
  const { p, f } = await apri({ [k]: "1" });
  await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(600);
  verifica(!(await f.$('[data-act="camVede"]')), `${nome}: il pulsante non c'è`);
  await p.close();
}
/* 4. ✏️: comandi accesi e spenti, «Cosa vede?» spento per tutte */
{
  const { p, f } = await apri();
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(500);
  await f.click('[data-act="camEdit"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(600);
  const n = await f.$$eval('[data-act="camCmdT"]', L => L.map(x => x.dataset.id + ":" + x.classList.contains("on")));
  verifica(n.length === 6 && n.includes("switch.arlo_cancello_rilevamento_movimento:false") && n.includes("button.arlo_cancello_riavvia:false"), "in ✏️ tutti i comandi, i tecnici spenti (" + n.join(", ") + ")");
  await foto(p, "6-modifica");
  await f.evaluate(() => document.querySelector('[data-act="camCmdT"]').scrollIntoView({ block: "start" })); await p.waitForTimeout(300);
  await foto(p, "6b-modifica-comandi", false);
  await f.click('[data-act="camCmdT"][data-id="switch.arlo_cancello_privacy"]'); await p.waitForTimeout(200);
  await f.click('[data-act="camCmdT"][data-id="switch.arlo_cancello_rilevamento_movimento"]'); await p.waitForTimeout(200);
  await f.click('[data-act="camSave"]'); await p.waitForTimeout(800);
  const cmd = await p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}").telecamere?.voci?.["camera.arlo_cancello"]?.cmd);
  verifica(JSON.stringify(cmd) === JSON.stringify({ "switch.arlo_cancello_privacy": false, "switch.arlo_cancello_rilevamento_movimento": true }), "salvate solo le differenze dall'automatico " + JSON.stringify(cmd));
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(500);
  await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(600);
  const icone = await f.$$eval('.cmk2 [data-act="camCmd"]', L => L.map(x => x.dataset.id));
  verifica(icone.includes("switch.arlo_cancello_rilevamento_movimento") && !icone.includes("switch.arlo_cancello_privacy"), "la telecamera aperta segue la scelta");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(300);
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(400);
  await f.click('[data-act="camEdit"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(500);
  await f.click('[data-act="camIAOn"]'); await p.waitForTimeout(800);
  verifica(await p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout")).telecamere?.noIA === true), "«Cosa vede?» spento per tutte");
  await f.click('[data-act="sheetClose"]'); await f.click('[data-act="edToggle"]'); await p.waitForTimeout(400);
  await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(600);
  verifica(!(await f.$('[data-act="camVede"]')), "spento: il pulsante non c'è più");
  await p.close();
}
/* 5. telefono in tema chiaro */
{
  const { p, f } = await apri({}, 390, 844, true);
  await foto(p, "7-telefono-griglia");
  await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(600);
  await f.click('[data-act="camVede"]'); await p.waitForTimeout(1500);
  await foto(p, "8-telefono-aperta");
  const largo = await f.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  verifica(!largo, "telefono: niente scorrimento di lato");
  await p.close();
}
/* 9. la foto vecchia delle Arlo (0.8.13, #38): lo scatto finisce e gli attributi cambiano subito, ma la foto nuova arriva dopo 10 s (in 9a dopo 40) */
{
  const LAY = att => JSON.stringify({ configured: true, mode: "auto", ...(att ? { telecamere: { voci: { "camera.arlo_cancello": { attesa: att } } } } : {}) });
  /* 9a. attesa 8 s (predefinita): non arriva in tempo → niente IA, «Riprova» e «Usa l'ultima» */
  { const { p, f } = await apri({ mockArloRitardo: "40", mockLayout: LAY(0) });   // qui la foto nuova arriva tardi, dopo «Usa l'ultima»
    await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(800);
    const nIA = await p.evaluate(() => (window.mockIA || []).length);
    await f.click('[data-act="camVede"]'); await p.waitForTimeout(4000);
    verifica(/foto nuova/.test(await f.$eval(".cv1t", x => x.textContent)), "a 4 s aspetta ancora la foto nuova (gli attributi cambiati non bastano)");
    await f.waitForSelector('[data-act="camVedeUltima"]', { timeout: 8000 }).catch(() => {});
    const tx = await f.$eval(".cv1", x => x.textContent).catch(() => "");
    verifica(/non ha dato una foto nuova/.test(tx) && /8 secondi/.test(tx), "dopo 8 s: «La telecamera non ha dato una foto nuova (ho aspettato 8 secondi)»");
    verifica((await p.evaluate(() => (window.mockIA || []).length)) === nIA, "all'IA non è andato niente");
    verifica(/Usa l'ultima \(delle \d\d\/\d\d \d\d:\d\d\)/.test(tx) && !!(await f.$('[data-act="camVede"]')), "«↻ Riprova» e «Usa l'ultima (delle …)» con la data della foto vecchia");
    await foto(p, "9a-non-nuova", false);
    await f.click('[data-act="camVedeUltima"]'); await f.waitForSelector(".cv1f", { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(1500);
    const req = await p.evaluate(() => (window.mockIA || []).at(-1)), ff = await p.evaluate(a => window.mockCamFoto?.[(a || "").split("/").pop()], req?.dati.attachments?.[0]?.media_content_id);
    verifica(ff && ff.nuova === false && !!(await f.$(".cv1f.old")) && /la telecamera non ne ha data una nuova/.test(await f.$eval(".cv1fi", x => x.textContent)), "«Usa l'ultima»: l'IA guarda quella vecchia, segnata come vecchia con la sua data");
    await foto(p, "9b-usa-ultima", false);
    await p.close(); }
  /* 9c. attesa 15 s scelta in ✏️: arriva la foto nuova, con la sua ora */
  { const { p, f } = await apri({ mockArloRitardo: "10", mockLayout: LAY(15) });
    await f.click('[data-act="camLive"][data-id="camera.arlo_cancello"]'); await p.waitForTimeout(800);
    await f.click('[data-act="camVede"]');
    await f.waitForSelector(".cv1f img", { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500);
    const req = await p.evaluate(() => (window.mockIA || []).at(-1)), ff = await p.evaluate(a => window.mockCamFoto?.[(a || "").split("/").pop()], req?.dati.attachments?.[0]?.media_content_id);
    const ora = new Date(), hm = String(ora.getHours()).padStart(2, "0") + ":";
    verifica(ff?.nuova === true && !(await f.$(".cv1f.old")) && new RegExp("foto delle " + hm + "\\d\\d").test(await f.$eval(".cv1fi", x => x.textContent)), "attesa 15 s: foto nuova, con l'ora della foto");
    await foto(p, "9c-attesa-15", false);
    /* il campo in ✏️ della telecamera */
    await f.click('[data-act="sheetClose"]').catch(() => {}); await p.waitForTimeout(400);
    await f.evaluate(() => { const b = document.querySelector('[data-act="edToggle"]'); if (b) b.click(); }); await p.waitForTimeout(600);
    await f.click('[data-act="camEdit"][data-id="camera.arlo_cancello"]').catch(() => {}); await p.waitForTimeout(800);
    verifica(await f.$eval("#cm1at", x => x.value).catch(() => null) === "15", "✏️ della telecamera: «Attesa della foto nuova» = 15");
    await foto(p, "9d-attesa-campo", false);
    await p.close(); }
}
await b.close();
console.log(errori ? `✗ ${errori} problemi` : "✓ tutto bene");
process.exit(errori ? 1 : 0);
