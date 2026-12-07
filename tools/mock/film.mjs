// Prova di «🎬 Film e TV» (0.8.16) sul finto Home Assistant: scheda della serie, «Sulla TV» (la TV apre Jellyfin, aspetta, manda l'episodio),
// in riproduzione in cima alla pagina e nella Home, TV in diretta, Download, ✏️ abbinamenti, errori di Jellyfin, senza Jellyfin.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/film.mjs [cartella] [larghezza]  (L=1 tema chiaro)
import { chromium } from "playwright-core";
const [,, dir = "/tmp", w = "1280"] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let errori = 0;
const ok = (c, m) => { if (!c) errori++; console.log((c ? "✓ " : "✗ ") + m); };
async function apri(ls = {}, h = 1000) {
  const p = await b.newPage({ viewport: { width: +w, height: h } });
  p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, L]) => { localStorage.clear(); if (L) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, process.env.L || ""]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  return { p, f, vai: async id => { await f.evaluate(id => location.hash = id, id); await p.waitForTimeout(1200); } };
}
const svc = f => f.evaluate(() => parent.mockSvc || []);
const shot = (p, n) => p.screenshot({ path: `${dir}/${n}.png`, fullPage: true });

/* 1. serie → «TV soggiorno»: la TV è accesa ma Jellyfin è chiuso */
{
  const { p, f, vai } = await apri({ mockJfApre: "2500" });
  await vai("film");
  ok(await f.locator(".nav[data-id=film]").count() > 0, "Film e TV nel menu");
  ok(await f.locator(".jf1grid .jf1po").count() === 19, "19 locandine nella griglia");
  ok(await f.locator('.nav[data-id="media"]').count() > 0 && !(await f.evaluate(() => document.body.innerText)).includes("Samsung Smart TV"), "il lettore Jellyfin della TV non compare come altro schermo");
  await f.click('[data-act="jfApri"][data-id="00000000000000000000000000002000"]'); await p.waitForTimeout(900);
  ok(await f.locator(".jf1ep.on").innerText().then(x => x.includes("Fuori orario")), "serie: già scelto il prossimo episodio da vedere");
  await f.click('[data-act="jfGuarda"][data-d="tv:media_player.tv_soggiorno"]'); await p.waitForTimeout(900);
  ok(await f.locator(".jf1av").count() === 1, "«Sulla TV»: striscia «apro Jellyfin…»");
  await shot(p, "film-avvio");
  await p.waitForTimeout(5500);
  const S = await svc(f);
  ok(S.some(x => x.startsWith('media_player.select_source {"source":"Jellyfin"}')), "apre l'app Jellyfin sulla TV");
  ok(S.some(x => x.startsWith("media_player.play_media") && x.includes("0000000000000000000000000000300c") && x.includes('"episode"') && x.includes("samsung_smart_tv")), "manda l'episodio al lettore Jellyfin della TV");
  ok(await f.locator(".jf1av").count() === 0 && await f.locator(".jf1np").count() === 1, "in riproduzione in cima alla pagina");
  await shot(p, "film-play");
  await vai("home"); await p.waitForTimeout(800);
  const home = await f.evaluate(() => document.body.innerText);
  ok(home.includes("Fuori orario") || home.includes("Commissario Brigante"), "Home: scheda «In riproduzione»");
  await shot(p, "film-home");
  await vai("media");
  ok(!(await f.evaluate(() => document.body.innerText)).includes("Samsung Smart TV"), "Media: niente schermo doppio per il lettore Jellyfin");
  await p.close();
}
/* 2. TV in diretta, Download, ✏️ */
{
  const { p, f, vai } = await apri({}, 900);
  await vai("film");
  await f.click('[data-act="jfTab"][data-v="tv"]'); await p.waitForTimeout(700);
  ok(await f.locator(".jf1ch").count() === 6, "TV in diretta: 6 canali");
  await shot(p, "film-tv");
  await f.click('[data-act="jfCanale"]'); await p.waitForTimeout(600); await shot(p, "film-canale");
  await f.click('[data-act="jfGuarda"][data-d="media_player.telefono_di_anna"]'); await p.waitForTimeout(500);
  ok((await svc(f)).some(x => x.includes("play_media") && x.includes('"channel"') && x.includes("telefono_di_anna")), "canale mandato al telefono");
  await f.click('[data-act="jfTab"][data-v="download"]'); await p.waitForTimeout(600);
  ok((await f.evaluate(() => document.body.innerText)).match(/5[.,]4 MiB\/s/) != null, "Download: velocità di qBittorrent");
  await shot(p, "film-download");
  await f.click('[data-act="jfTab"][data-v="film"]'); await p.waitForTimeout(400);
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(700);
  ok(await f.locator("select[data-chg=jfTvSel]").count() >= 1, "✏️: abbinamento TV ↔ lettore Jellyfin");
  await f.locator(".jf1ed").screenshot({ path: `${dir}/film-modifica.png` });
  await f.click('[data-act="edToggle"]'); await p.waitForTimeout(300);
  await f.fill(".jf1q", "faro"); await p.waitForTimeout(1200);
  ok(await f.locator(".jf1grid .jf1po").count() === 1, "ricerca «faro»: un titolo");
  await p.close();
}
/* 4. (0.8.16.1) l'app Jellyfin reinstallata sulla TV ha creato un lettore nuovo con lo stesso nome: «Sulla TV» usa quello che risponde, subito.
      E la musica ascoltata con l'app Jellyfin non va in «In riproduzione» (né nella Home). */
{
  const lay = JSON.stringify({ configured: true, jfTv: { "media_player.tv_soggiorno": "media_player.samsung_smart_tv" } });
  const { p, f, vai } = await apri({ mockJfGemello: "1", mockJfMusica: "1", mockLayout: lay });
  await vai("film");
  ok(await f.locator(".jf1np").count() === 0, "la musica dell'app Jellyfin non è in «In riproduzione»");
  await f.click('[data-act="jfApri"][data-id="00000000000000000000000000002000"]'); await p.waitForTimeout(900);
  await f.click('[data-act="jfGuarda"][data-d="tv:media_player.tv_soggiorno"]'); await p.waitForTimeout(1500);
  const S = await svc(f);
  ok(S.some(x => x.startsWith("media_player.play_media") && x.includes("samsung_smart_tv_2")), "lettore abbinato spento, gemello acceso: il titolo va al gemello, subito");
  ok(!S.some(x => x.startsWith("media_player.select_source")), "…senza riaprire Jellyfin sulla TV");
  ok(await f.locator(".jf1np").count() === 1, "in riproduzione: solo l'episodio, non la musica");
  await p.close();
}
/* 3. errori e senza Jellyfin */
{
  const { p, f, vai } = await apri({ mockJfErr: "token" });
  await vai("film");
  /* 0.8.16.2: Jellyfin c'è ma risponde con un errore → la pagina c'è, col messaggio e «Riprova» (prima spariva senza dire niente) */
  ok(await f.locator(".nav[data-id=film]").count() > 0 && /Riconfigura|Reconfigure/.test(await f.locator("#main").innerText()), "Jellyfin con l'accesso scaduto: la pagina c'è e dice cosa fare");
  await shot(p, "film-errore");
  await p.close();
  const x = await apri({ mockNoJF: "1" });
  await x.vai("film");
  ok(!(await x.f.locator(".nav[data-id=film]").count()), "senza Jellyfin: nessuna pagina");
  await x.vai("musica"); ok((await x.f.locator("#main").innerText()).length > 50, "Musica funziona");
  await x.p.close();
}
await b.close();
console.log(errori ? `✗ ${errori} problemi` : "✓ tutto bene");
process.exit(errori ? 1 : 0);
