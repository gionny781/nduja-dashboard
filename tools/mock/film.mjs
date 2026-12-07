// Prova di «🎬 Film e TV» (0.8.16) sul finto Home Assistant: percorsi e schermate.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/film.mjs [cartella]
// Controlla: catalogo e filtri, ricerca col suggerimento del genere, scheda del film e della serie, «Guarda su» un lettore (play_media con l'id giusto,
// per le serie l'episodio), «Sulla TV» con l'app Jellyfin chiusa (accende/apre, aspetta, manda), in riproduzione nella pagina e nella Home
// (e la scheda «Media» non ripete la TV), TV in diretta, download, ✏️ abbinamento, nessun errore; senza Jellyfin niente pagina.
import { chromium } from "playwright-core";
const OUT = process.argv[2] || ".";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
let falliti = 0, errori = [];
const ok = (c, m) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + m); };
async function apri(ls = {}, w = 1280, h = 1000, light = false) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", e => { errori.push(e.message); console.log("PAGEERR", e.message); });
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light]);
  await p.reload(); await p.waitForTimeout(2500);
  const f = p.frames()[1];
  return { p, f };
}
const svc = f => f.evaluate(() => (parent.mockSvc || window.mockSvc || []).slice());
const vai = async (f, id) => { await f.evaluate(id => location.hash = id, id); await f.waitForTimeout(1200); };

{ // catalogo, filtri, scheda, guarda su un lettore
  const { p, f } = await apri();
  await vai(f, "film");
  ok(await f.locator(".jf1tabs [data-act=jfTab]").count() === 3, "tre linguette: Film e serie, TV in diretta, Download");
  ok(await f.locator(".jf1cat .jf1po").count() === 21, "catalogo: 21 titoli");
  ok(await f.locator(".jf1la").count() === 3, "continua a guardare: 3");
  await f.click('[data-act=jfTipo][data-v=serie]'); await f.waitForTimeout(700);
  ok(await f.locator(".jf1cat .jf1po").count() === 3, "filtro Serie TV: 3");
  await f.click('[data-act=jfTipo][data-v=tutti]'); await f.waitForTimeout(500);
  await f.fill("[data-jfq]", "comm"); await f.waitForTimeout(900);
  ok(await f.locator('.jf1gn .sug[data-v="Commedia"]').count() === 1, "cercando «comm» propone il genere Commedia");
  await f.click('.jf1gn .sug[data-v="Commedia"]'); await f.waitForTimeout(800);
  const n = await f.locator(".jf1cat .jf1po").count(); ok(n === 7, `genere Commedia: ${n} titoli`);
  await f.click('.jf1gn .on'); await f.waitForTimeout(700);
  await f.click('.jf1cat [data-act=jfApri] >> nth=0'); await f.waitForTimeout(900);
  ok(await f.locator(".jf1sh h3").innerText() === "Cieli d'Aspromonte", "scheda del film aperta");
  ok(await f.locator(".jf1go").count() === 3 && !(await f.locator(".jf1wh").innerText()).includes("Chrome"), "dove guardarlo: TV, telefono, questo dispositivo (niente sessione fantasma)");
  await f.click('[data-act=jfGo][data-d=jf]'); await f.waitForTimeout(800);
  const s1 = (await svc(f)).filter(x => x.startsWith("media_player.play_media"));
  ok(s1.some(x => x.includes("media_player.jellyfin_pixel_anna") && x.includes('"media_content_type":"movie"')), "play_media sul telefono con il film");
  ok(await f.locator(".jf1npc .jf1np").count() === 1, "in riproduzione in cima alla pagina");
  await p.screenshot({ path: OUT + "/film-ripr.png" });
  // serie: manda l'episodio scelto
  await f.fill("[data-jfq]", "condominio"); await f.waitForTimeout(900);
  await f.click('.jf1cat [data-act=jfApri] >> nth=0'); await f.waitForTimeout(900);
  ok(await f.locator(".jf1ep").count() === 6 && await f.locator(".jf1ep.on").innerText().then(t => t.includes("Il pianerottolo")), "serie: 6 episodi, il prossimo già scelto");
  await f.click('[data-act=jfStag][data-v="2"]'); await f.waitForTimeout(500);
  await f.click('.jf1ep >> nth=1'); await f.waitForTimeout(500);
  await p.screenshot({ path: OUT + "/film-serie.png" });
  await f.click('[data-act=jfGo][data-d=tv]'); await f.waitForTimeout(1200);
  const s2 = (await svc(f)).filter(x => x.startsWith("media_player.play_media") && x.includes("jellyfin_samsung"));
  ok(s2.length === 1 && s2[0].includes('"media_content_type":"episode"'), "sulla TV del soggiorno: l'episodio della stagione 2");
  await vai(f, "home");
  ok(await f.locator(".jf1np").count() === 2, "Home: scheda In riproduzione con due lettori");
  ok(!(await f.locator("main").innerText()).includes("TV soggiorno\nNetflix") , "Home: la scheda Media non ripete la TV che guarda Jellyfin");
  await p.screenshot({ path: OUT + "/film-home.png", fullPage: false });
  // «Continua a guardare» di una serie: si apre la serie con quell'episodio già scelto e parte l'episodio
  await vai(f, "film"); await f.fill("[data-jfq]", ""); await f.waitForTimeout(900);
  await f.click('.jf1la >> nth=2'); await f.waitForTimeout(1000);
  ok((await f.locator(".jf1ep.on").innerText()).includes("Il pianerottolo"), "da «Continua a guardare»: la serie con l'episodio a metà già scelto");
  await f.click('[data-act=jfGo][data-d=jf]'); await f.waitForTimeout(800);
  ok((await svc(f)).filter(x => x.startsWith("media_player.play_media")).pop().includes('"media_content_type":"episode"'), "…e parte l'episodio, non la serie");
  // TV in diretta e download
  await vai(f, "film"); await f.click('[data-act=jfTab][data-v=tv]'); await f.waitForTimeout(800);
  ok(await f.locator(".jf1tv").count() === 6, "TV in diretta: 6 canali");
  await f.fill("[data-jfqtv]", "sport"); await f.waitForTimeout(400);
  ok(await f.locator(".jf1tv").count() === 1, "ricerca del canale");
  await f.fill("[data-jfqtv]", ""); await f.waitForTimeout(300);
  await p.screenshot({ path: OUT + "/film-tv.png" });
  await f.click('.jf1tv >> nth=2'); await f.waitForTimeout(600);
  await f.click('[data-act=jfGo][data-d=jf]'); await f.waitForTimeout(600);
  ok((await svc(f)).some(x => x.includes('"media_content_type":"channel"')), "canale mandato al lettore");
  await f.click('[data-act=jfTab][data-v=download]'); await f.waitForTimeout(600);
  const dl = await f.locator("main").innerText();
  ok(/4,3 MB\/s/.test(dl) && dl.includes("collegato"), "download: velocità e stato");
  await p.screenshot({ path: OUT + "/film-download.png" });
  // ✏️ abbinamento
  await f.click('[data-act=edToggle]'); await f.waitForTimeout(600);
  ok(await f.locator('[data-chg=jfAbb]').count() >= 2, "✏️: una scelta per ogni TV");
  await f.selectOption('[data-chg=jfAbb][data-id="media_player.tv_soggiorno"]', "none"); await f.waitForTimeout(700);
  const lay = await f.evaluate(() => JSON.parse(parent.localStorage.getItem("mockLayout") || "{}"));
  ok(lay.jfTv?.["media_player.tv_soggiorno"] === "none", "abbinamento salvato nelle scelte della casa");
  await p.close();
}
{ // l'app Jellyfin della TV è chiusa: accende, apre, aspetta, manda
  const { p, f } = await apri({ mockJfChiuso: "1" });
  await vai(f, "film");
  await f.click('.jf1cat [data-act=jfApri] >> nth=2'); await f.waitForTimeout(800);
  ok((await f.locator('[data-act=jfGo][data-d=tv]').innerText()).includes("apro Jellyfin"), "TV con Jellyfin chiuso: «apro Jellyfin»");
  await f.click('[data-act=jfGo][data-d=tv]'); await f.waitForTimeout(1000);
  ok(await f.locator(".jf1at").count() === 1, "banner di attesa sulla pagina");
  await p.screenshot({ path: OUT + "/film-attesa.png" });
  await f.waitForTimeout(9000);
  const s = await svc(f);
  ok(s.some(x => x.startsWith("media_player.select_source") && x.includes("Jellyfin") && x.includes("tv_soggiorno")), "la plancia ha chiesto alla TV di aprire Jellyfin");
  ok(s.some(x => x.startsWith("media_player.play_media") && x.includes("jellyfin_samsung")), "appena Jellyfin c'è, il titolo parte sulla TV");
  ok(await f.locator(".jf1at").count() === 0, "banner sparito");
  await p.close();
}
{ // telefono, tema chiaro, tablet
  for (const [w, h, l, nome] of [[390, 844, false, "tel"], [390, 844, true, "tel-chiaro"], [820, 1180, false, "tablet"], [1280, 1000, true, "chiaro"]]) {
    const { p, f } = await apri({ mockJfRipr: "1" }, w, h, l);
    await vai(f, "film");
    await p.screenshot({ path: `${OUT}/film-${nome}.png` });
    if (nome === "tel") { await f.click('.jf1cat [data-act=jfApri] >> nth=1'); await f.waitForTimeout(900); await p.screenshot({ path: `${OUT}/film-tel-scheda.png` }); }
    await p.close();
  }
}
{ // senza Jellyfin e senza qBittorrent: niente pagina, nessun errore
  const { p, f } = await apri({ mockNoJf: "1" });
  await vai(f, "film");
  const menu = await f.locator("#rail").innerText();
  ok(!menu.includes("Film"), "senza Jellyfin la pagina non è nel menu… (qBittorrent c'è ancora: pagina col solo Download?)");
  await vai(f, "musica"); ok(await f.locator("main .card").count() > 0, "Musica funziona");
  await vai(f, "media"); ok(await f.locator("main .card").count() > 0, "Media funziona");
  await p.close();
}
ok(!errori.length, "nessun PAGEERR");
await b.close();
console.log("\nFALLITI:", falliti);
process.exit(falliti ? 1 : 0);
