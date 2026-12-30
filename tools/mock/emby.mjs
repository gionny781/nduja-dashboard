// Prova di «🎬 Film e TV» con Emby (0.8.42) sul finto Home Assistant: solo Emby (catalogo, serie, «Sulla TV» che apre Emby e aspetta la sessione,
// in riproduzione con pausa, Home, TV in diretta sul telefono, ✏️ abbinamento TV ↔ dispositivo Emby), Emby da collegare («✨ Cosa puoi aggiungere» →
// «Collega Emby», chiave sbagliata, poi giusta), proposta dalla configurazione di Home Assistant, Jellyfin ed Emby insieme.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/emby.mjs [cartella] [larghezza]  (L=1 tema chiaro)
import { chromium } from "playwright-core";
const [,, dir = "/tmp", w = "1280"] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0;
const ok = (c, m) => { if (!c) errori++; console.log((c ? "✓ " : "✗ ") + m); };
async function apri(ls = {}, h = 1000) {
  const p = await b.newPage({ viewport: { width: +w, height: h }, deviceScaleFactor: +(process.env.DPR || 1) });
  p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, L]) => { localStorage.clear(); if (L) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  return { p, f, vai: async id => { await f.evaluate(id => location.hash = id, id); await p.waitForTimeout(1200); } };
}
const log = f => f.evaluate(() => parent.mockEmbyLog || window.mockEmbyLog || []);
const svc = f => f.evaluate(() => parent.mockSvc || []);
const testo = f => f.locator("#main").innerText();
const shot = (p, n) => p.screenshot({ path: `${dir}/${n}.png`, fullPage: true });

/* 1. solo Emby: catalogo, serie → «TV soggiorno» (Emby chiuso sulla TV: la plancia lo apre e aspetta la sessione) */
{
  const { p, f, vai } = await apri({ mockEmby: "1", mockEmbyApre: "2500" });
  await vai("film"); await p.waitForTimeout(800);
  ok(await f.locator(".nav[data-id=film]").count() > 0, "solo Emby: Film e TV nel menu");
  ok(await f.locator(".jf1grid .jf1po").count() === 19, "19 locandine da Emby");
  await shot(p, "emby-catalogo");
  await f.click('[data-act="jfApri"][data-id="00000000000000000000000000002000"]'); await p.waitForTimeout(1200);
  const sh = await f.locator("#sheet").innerText();
  ok(sh.includes("TV soggiorno") && /apro Emby da solo|si accende da sola/.test(sh), "«Dove vuoi guardarlo?»: la TV soggiorno abbinata da sola al dispositivo Emby «Samsung TV soggiorno»");
  ok(sh.includes("Telefono di Marco") && sh.includes("apre Emby nel browser") && !sh.includes("Jellyfin"), "…il telefono con Emby aperto e questo dispositivo, nessun «Jellyfin»");
  await f.locator("#sheet").screenshot({ path: `${dir}/emby-dove.png` });
  await f.click('[data-act="jfGuarda"][data-d="tv:media_player.tv_soggiorno"]'); await p.waitForTimeout(900);
  ok(await f.locator(".jf1av").count() === 1 && /Emby/.test(await f.locator(".jf1av").innerText()), "«Sulla TV»: striscia «apro Emby…»");
  await p.waitForTimeout(9000);
  ok((await svc(f)).some(x => x.startsWith('media_player.select_source {"source":"Emby"}')), "apre l'app Emby sulla TV");
  ok((await log(f)).some(([c, s, i]) => c === "play" && s === "tv1" && i === "0000000000000000000000000000300c"), "manda l'episodio giusto alla sessione Emby della TV (PlayNow)");
  await p.waitForTimeout(4000);
  ok(await f.locator(".jf1av").count() === 0 && await f.locator(".jf1np").count() === 1, "in riproduzione in cima alla pagina (dalla sessione di Emby)");
  await f.click('.jf1np [data-act="jfPP"]'); await p.waitForTimeout(1500);
  ok((await log(f)).some(([c, s]) => c === "PlayPause" && s === "tv1") && /in pausa/.test(await f.locator(".jf1np").innerText()), "⏸ pausa alla sessione di Emby, e la riga lo mostra");
  await shot(p, "emby-play");
  await vai("home"); await p.waitForTimeout(800);
  ok(/Fuori orario|Commissario Brigante/.test(await f.evaluate(() => document.body.innerText)), "Home: scheda «In riproduzione» anche con Emby");
  await vai("film");
  await f.click('[data-act="jfTab"][data-v="tv"]'); await p.waitForTimeout(800);
  ok(await f.locator(".jf1ch").count() === 6, "TV in diretta da Emby: 6 canali");
  await f.click('[data-act="jfCanale"]'); await p.waitForTimeout(600);
  await f.click('[data-act="jfGuarda"][data-d="ses:tel1"]'); await p.waitForTimeout(600);
  ok((await log(f)).some(([c, s, i]) => c === "play" && s === "tel1" && i.endsWith("4000")), "canale mandato al telefono (sessione Emby)");
  await f.click('[data-act="jfTab"][data-v="film"]'); await p.waitForTimeout(400);
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(900);
  ok(await f.locator("select[data-chg=jfTvEmby]").count() >= 1 && /Samsung TV soggiorno/.test(await f.locator(".jf1ed").innerText()), "✏️: abbinamento TV ↔ dispositivo Emby");
  await f.locator(".jf1ed").screenshot({ path: `${dir}/emby-modifica.png` });
  await f.click('.jf1ed [data-act="jfEmbyApri"]'); await p.waitForTimeout(800);
  ok(/Emby collegato/.test(await f.locator("#sheet").innerText()) && await f.locator("#jf1eu").count() === 1, "✏️ → Emby: collegato, con la scelta dell'utente");
  await p.close();
}
/* 2. Emby da collegare: ✨ Cosa puoi aggiungere → «Collega Emby», chiave sbagliata, poi giusta → la pagina compare */
{
  const { p, f, vai } = await apri({ mockEmby: "vuoto" });
  await vai("film");
  ok(!(await f.locator(".nav[data-id=film]").count()), "Emby non collegato e niente Jellyfin: nessuna pagina");
  await vai("impostazioni"); await p.waitForTimeout(900); await f.click("#im-aggiungi>.im1t"); await p.waitForTimeout(700);
  const voce = f.locator(".ag1v", { hasText: "Film e TV" });
  ok(await voce.count() === 1 && /Jellyfin o Emby/.test(await voce.innerText()), "✨ Cosa puoi aggiungere: «Jellyfin o Emby»");
  await voce.locator('[data-act="agPassi"]').click(); await p.waitForTimeout(700);
  const ps = await f.locator("#sheet").innerText();
  ok(/Chiavi API/.test(ps) && /Collega Emby/.test(ps), "«Come fare»: i passi per la chiave API di Emby e il pulsante «Collega Emby»");
  await f.locator("#sheet").screenshot({ path: `${dir}/emby-comefare.png` });
  await f.click('#sheet [data-act="jfEmbyApri"]'); await p.waitForTimeout(900);
  await f.fill("#jf1ei", "192.168.1.60:8096"); await f.fill("#jf1ek", "chiave-sbagliata-123");
  await f.click('[data-act="jfEmbySalva"]'); await p.waitForTimeout(1200);
  ok(/non accetta questa chiave/.test(await f.locator("#sheet").innerText()), "chiave sbagliata: messaggio chiaro");
  await f.locator("#sheet").screenshot({ path: `${dir}/emby-collega-errore.png` });
  await f.fill("#jf1ek", "0123456789abcdef0123456789abcdef");
  await f.click('[data-act="jfEmbySalva"]'); await p.waitForTimeout(1500);
  ok(/Collegato a Emby di casa/.test(await f.locator("#sheet").innerText()), "chiave giusta: collegato");
  await f.locator("#sheet").screenshot({ path: `${dir}/emby-collegato.png` });
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(1500);
  ok(await f.locator(".nav[data-id=film]").count() > 0, "…e la pagina Film e TV compare subito");
  await p.close();
}
/* 3. proposta dalla configurazione YAML di Home Assistant */
{
  const { p, f, vai } = await apri({ mockEmby: "proposta" });
  await vai("impostazioni"); await p.waitForTimeout(900); await f.click("#im-aggiungi>.im1t"); await p.waitForTimeout(700);
  await f.locator(".ag1v", { hasText: "Film e TV" }).locator('[data-act="jfEmbyApri"]').click(); await p.waitForTimeout(900);
  ok(/già nella configurazione di Home Assistant/.test(await f.locator("#sheet").innerText()), "Emby già in Home Assistant: «Usa questo»");
  await f.locator("#sheet").screenshot({ path: `${dir}/emby-proposta.png` });
  await f.click('[data-act="jfEmbyHa"]'); await p.waitForTimeout(1500);
  ok(/Collegato/.test(await f.locator("#sheet").innerText()), "collegato con un tocco");
  await p.close();
}
/* 4. Jellyfin ed Emby insieme: resta Jellyfin come prima; in ✏️ si sceglie Emby */
{
  const { p, f, vai } = await apri({ mockEmby: "2" });
  await vai("film"); await p.waitForTimeout(600);
  await f.click('[data-act="jfApri"][data-id="00000000000000000000000000002000"]'); await p.waitForTimeout(900);
  ok(/Jellyfin/.test(await f.locator("#sheet").innerText()) && !/Emby/.test(await f.locator("#sheet").innerText()), "con tutti e due: si usa Jellyfin come prima");
  await f.click('[data-act="sheetClose"]'); await p.waitForTimeout(300);
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(800);
  ok(await f.locator("select[data-chg=jfServer] option").count() === 2, "✏️: scelta del server (Jellyfin o Emby)");
  await f.selectOption("select[data-chg=jfServer]", "emby"); await p.waitForTimeout(1800);
  ok(await f.locator("select[data-chg=jfTvEmby]").count() >= 1, "scelto Emby: la pagina passa a Emby");
  await p.close();
}
await b.close();
console.log(errori ? `✗ ${errori} problemi` : "✓ tutto bene");
process.exit(errori ? 1 : 0);
