// Prova di «✨ Cosa vede?» con le Arlo collegate da Eisenberg (0.8.21, #38) sul finto Home Assistant (mockEisenberg).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/eisenberg.mjs [cartella-per-le-schermate]
// Casi: scatto riuscito con eisenberg.snapshot (foto nuova dai byte cambiati, «ora non nota», mai l'ora del salvataggio), senza il servizio
// col pulsante «Snapshot», nessuna foto entro l'attesa (scelta della 0.8.13), telecamera in standby (messaggio e scelta, niente attesa),
// integrazione sconosciuta ma produttore Arlo (come Eisenberg), telecamera Reolink dal vivo (nessuno scatto chiesto).
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0;
const verifica = (cond, msg) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) errori++; };
async function apri(ls = {}, w = 1280, h = 1000, light = false) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", e => { console.log("PAGEERR", e.message); errori++; });
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); localStorage.setItem("mockEisenberg", "1"); if (light) localStorage.setItem("nduja_theme", "light");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  await f.evaluate(() => location.hash = "telecamere"); await p.waitForTimeout(1200);
  return { p, f };
}
const foto = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: false }); };
const svcLog = p => p.evaluate(() => (window.mockSvc || []).slice());
const vede = f => f.evaluate(() => document.querySelector(".cv1")?.innerText || "");
async function chiedi(p, f, cam, attesa = 6000) {
  await f.click(`[data-act="camLive"][data-id="${cam}"]`); await p.waitForTimeout(800);
  await f.click('[data-act="camVede"]');
  for (let i = 0; i < attesa / 250; i++) { await p.waitForTimeout(250); if (!(await f.evaluate(() => document.querySelector('[data-act="camVede"]')?.disabled))) break; }
  await p.waitForTimeout(400);
}

/* 1. Eisenberg con il servizio: scatto, foto nuova 3 s dopo, «ora non nota» */
{
  const { p, f } = await apri();
  const t0 = Date.now();
  await chiedi(p, f, "camera.arlo_vialetto", 12000);
  const S = await svcLog(p), tx = await vede(f);
  verifica(S.some(s => s.startsWith('eisenberg.snapshot {} → {"entity_id":"camera.arlo_vialetto"}')), "chiede la foto nuova con eisenberg.snapshot");
  verifica(Date.now() - t0 > 3000 && /foto nuova, ora non nota/.test(tx), "aspetta la foto nuova (byte cambiati) e scrive «foto nuova, ora non nota»");
  verifica(!/foto delle \d/.test(tx), "mai l'ora in cui la plancia ha salvato la foto");
  verifica(S.some(s => s.startsWith("ai_task.generate_data")) && !/vecchia/.test(await p.evaluate(() => JSON.stringify((window.mockIA || []).at(-1) || {}))), "all'IA va la foto nuova");
  await foto(p, "eisenberg-nuova");
  await p.close();
}
/* 2. senza il servizio: il pulsante «Snapshot» del dispositivo */
{
  const { p, f } = await apri({ mockEisNoSvc: "1" });
  await chiedi(p, f, "camera.arlo_vialetto", 12000);
  const S = await svcLog(p);
  verifica(S.some(s => s.startsWith('button.press {} → {"entity_id":"button.arlo_vialetto_snapshot"}')) && !S.some(s => s.startsWith("eisenberg.")), "senza eisenberg.snapshot preme il pulsante «Snapshot»");
  verifica(/foto nuova, ora non nota/.test(await vede(f)), "…e la foto nuova arriva");
  await p.close();
}
/* 3. attesa troppo corta: nessuna foto nuova → la scelta della 0.8.13 */
{
  const { p, f } = await apri({ mockEisRitardo: "20", mockLayout: JSON.stringify({ configured: true, mode: "auto", telecamere: { voci: { "camera.arlo_vialetto": { attesa: 3 } } } }) });
  await chiedi(p, f, "camera.arlo_vialetto", 9000);
  const tx = await vede(f);
  verifica(/non ha dato una foto nuova \(ho aspettato 3 secondi\)/.test(tx) && /Usa l'ultima \(ora non nota\)/.test(tx), "nessuna foto entro l'attesa: «Riprova» o «Usa l'ultima (ora non nota)»");
  verifica(!(await svcLog(p)).some(s => s.startsWith("ai_task.generate_data")), "…e niente IA finché non scegli");
  await p.close();
}
/* 4. telecamera in standby: lo scatto fallisce → motivo e scelta subito, senza aspettare */
{
  const { p, f } = await apri();
  const t0 = Date.now();
  await chiedi(p, f, "camera.arlo_retro", 9000);
  const tx = await vede(f);
  verifica(/L'Arlo è disattivata: in standby non scatta foto nuove\. Vuoi usare l'ultima \(ora non nota\)\?/.test(tx), "standby: «L'Arlo è disattivata: in standby non scatta foto nuove. Vuoi usare l'ultima (ora non nota)?»");
  verifica(Date.now() - t0 < 4500, `standby: nessuna attesa inutile (${Date.now() - t0} ms)`);
  verifica(!(await svcLog(p)).some(s => s.startsWith("ai_task.generate_data")), "standby: niente IA finché non scegli");
  await foto(p, "eisenberg-standby");
  await f.click('[data-act="camVedeUltima"]'); await p.waitForTimeout(500);
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(250); if (!(await f.evaluate(() => document.querySelector('.cv1 [data-act="camVede"]')?.disabled))) break; }
  await p.waitForTimeout(400);
  const t2 = await vede(f);
  verifica((await svcLog(p)).some(s => s.startsWith("ai_task.generate_data")) && /non so di quando/.test(t2) && !/foto delle \d/.test(t2), "«Usa l'ultima»: l'IA guarda quella vecchia e lo dice («non so di quando»)");
  await foto(p, "eisenberg-ultima");
  await p.close();
}
/* 5. integrazione sconosciuta, produttore Arlo: come Eisenberg (pulsante), e la Reolink dal vivo resta senza scatto */
{
  const { p, f } = await apri();
  await chiedi(p, f, "camera.arlo_portico", 12000);
  verifica((await svcLog(p)).some(s => s.startsWith('button.press {} → {"entity_id":"button.arlo_portico_snapshot"}')) && /foto nuova, ora non nota/.test(await vede(f)), "produttore Arlo con un'integrazione sconosciuta: scatta col pulsante e aspetta la foto nuova");
  await f.click('[data-act="sheetClose"]').catch(() => {}); await f.evaluate(() => document.querySelector("#backdrop")?.click()); await p.waitForTimeout(500);
  const prima = (await svcLog(p)).length;
  await chiedi(p, f, "camera.giardino_clear", 6000);
  const S = (await svcLog(p)).slice(prima);
  verifica(!S.some(s => /snapshot|button\.press/.test(s)) && S.some(s => s.startsWith("ai_task.generate_data")), "Reolink dal vivo: nessuno scatto chiesto, l'IA guarda subito");
  await p.close();
}
/* 6. telefono, chiaro e scuro: il messaggio dello standby */
for (const light of [false, true]) {
  const { p, f } = await apri({}, 390, 844, light);
  await chiedi(p, f, "camera.arlo_retro", 9000);
  await f.evaluate(() => document.querySelector(".cv1")?.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  await foto(p, "eisenberg-telefono-" + (light ? "chiaro" : "scuro"));
  await p.close();
}
await b.close();
console.log(errori ? `\n${errori} prove fallite` : "\ntutte le prove riuscite");
process.exit(errori ? 1 : 0);
