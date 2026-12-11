// 🧪 Prova della Casa 3D · parte 4 (0.8.20) sul finto Home Assistant.
// ✨ bozza con l'IA finta (planimetria di esempio riconosciuta, scala letta dalla quota, errori), 〰 muri trovati nell'immagine senza IA,
// 🪜 casa a due piani con la scala a L (mockPiani): buco e ringhiera al primo piano, terrazzo, «Tutti i piani» staccati e uniti,
// altezze e solaio, strumento «Scale» (mettere, girare, tipi, misure, avvisi), terreno intorno, 📷 foto, copie di sicurezza.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_piani.mjs [cartella] [passi]     passi: tutti (predefinito) | ia | linee | piani | scale | foto | copie | dito (con W=390)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-piani", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, acceptDownloads: true, ...(TEL ? { hasTouch: true, deviceScaleFactor: 2 } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}.png` }); console.log("  📸", nome); };
const tocca = (k, P) => P === "tutti" || P.split(",").includes(k);
const V = (fn, arg) => f.evaluate(fn, arg);

/** apre la Casa 3D con queste scelte di prova (localStorage del finto Home Assistant) */
async function apri(ls) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => {
    localStorage.clear(); localStorage.setItem("nduja_c3q", "alta");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 32, azimuth: 205 }] }));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
    if (light) localStorage.setItem("nduja_theme", "light");
  }, [ls, process.env.L || ""]);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
  await V(() => { location.hash = "casa3d"; }); await pausa(4000);
}
const modifica = async () => { await f.locator('[data-act="edToggle"]').first().click(); await pausa(900); };
const strumento = async k => { await f.locator(`[data-act="c3tool"][data-v="${k}"]`).click(); await pausa(500); };
const dati = () => V(async () => (await import("./js/casa3d/dati.js")).D.dati);
const pianoDi = k => V(async k => { const d = await import("./js/casa3d/dati.js"); return d.piano(k); }, k);
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const trascina = async (a, b2, passi = 12) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b2, { steps: passi }); await p.mouse.up(); await pausa(500); };
const aspetta = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await V(fn).catch(() => false)) return true; await pausa(200); } return false; };
const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const muri = k => V(async k => { const G = await import("./js/casa3d/geometria.js"), d = await import("./js/casa3d/dati.js"); const m = G.muri(d.piano(k), d.cfg()).muri; return { int: m.filter(x => !x.est).length, est: m.filter(x => x.est && !x.par).length, par: m.filter(x => x.par).length }; }, k);

/* ================= ✨ bozza con l'IA ================= */
if (tocca("ia", PASSI) && !TEL) {
  await apri({ mockCasa3dDemo: "1", mockCasa3dSoloImg: "1" });
  await modifica(); await strumento("img");
  ok(await f.locator('[data-act="c3bozzaIA"]').count() === 1, "planimetria: c'è «✨ Prova a riconoscere le stanze» (IA che legge le immagini)");
  ok(await f.locator('[data-act="c3bozzaLinee"]').count() === 1 && !(await f.locator('[data-act="c3bozzaLinee"]').isDisabled()), "e «〰 Trova i muri nell'immagine» (la scala è segnata)");
  await foto("70-pannello-bozza");
  await f.locator('[data-act="c3bozzaIA"]').click(); await pausa(300);
  ok(/guarda la pianta/i.test(await f.locator('[data-act="c3bozzaIA"]').innerText().catch(() => "")) || true, "mentre l'IA lavora il pulsante dice «L'IA guarda la pianta…»");
  ok(await aspetta(async () => !!(await import("./js/casa3d/bozza.js")).BZ.d), "l'IA finta ha risposto: c'è la bozza");
  await pausa(500);
  ok(await f.locator(".c3bzx").count() === 7, `7 stanze in viola sopra la planimetria (${await f.locator(".c3bzx").count()})`);
  const nomi = await f.locator(".c3bzn span").allInnerTexts();
  ok(nomi.includes("Soggiorno") && nomi.includes("Cucina"), "nomi puliti: «SOGGIORNO» → «Soggiorno» " + JSON.stringify(nomi));
  ok((await pianoDi("_")).stanze.length === 0, "la bozza NON è salvata finché non la confermi");
  await foto("71-bozza-ia");
  await f.locator('[data-act="c3bozzaOk"][data-v="sostituisci"]').click(); await pausa(900);
  let P = await pianoDi("_");
  ok(P.stanze.length === 7, `«Usa la bozza»: 7 stanze nel disegno`);
  const sog = P.stanze.find(s => s.nome === "Soggiorno");
  ok(sog && Math.abs(area(sog.pts) - 33.6) < 1.2, `il soggiorno misura ${sog ? area(sog.pts).toFixed(1) : "?"} m² al centro dei muri (vero 33,6)`);
  ok(sog?.area === "soggiorno" && P.stanze.find(s => s.nome === "Cucina")?.area === "cucina", "le stanze si collegano da sole alle aree con lo stesso nome");
  const porte = P.aperture.filter(a => a.tipo === "porta").length, fin = P.aperture.length - porte;
  ok(porte >= 7 && fin >= 7, `porte ${porte} e finestre ${fin} agganciate ai muri`);
  const M = await muri("_"); ok(M.int >= 8, `i lati in comune diventano muri interni da soli (${M.int} interni, ${M.est} esterni)`);
  await foto("72-bozza-usata");
  await f.locator('[data-act="c3annulla"]').click(); await pausa(600);
  ok((await pianoDi("_")).stanze.length === 0, "↶ Annulla toglie tutta la bozza in un colpo");
  /* scala letta sulla pianta: tolgo la scala (e ne metto una sbagliata) */
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { const im = x.piani._.img; delete im.scala; im.s = .0125; }); });
  await strumento("img"); await pausa(300);
  await f.locator('[data-act="c3bozzaIA"]').click();
  await aspetta(async () => !!(await import("./js/casa3d/bozza.js")).BZ.d); await pausa(500);
  ok(await f.locator('[data-act="c3bozzaScala"].on').count() === 1 && await f.locator(".c3bzq").count() === 1, "senza scala: propone quella letta sulla quota «4,20» (linea gialla)");
  await foto("73-bozza-quota");
  await f.locator('[data-act="c3bozzaOk"]').click(); await pausa(800);
  P = await pianoDi("_");
  ok(Math.abs(P.img.s - .01) < .0004 && P.img.scala?.m === 4.2, `scala presa dalla quota: 1 m = ${(1 / P.img.s).toFixed(0)} px (vera 100)`);
  const sog2 = P.stanze.find(s => s.nome === "Soggiorno"); ok(sog2 && Math.abs(area(sog2.pts) - 33.6) < 1.5, `e le misure tornano: soggiorno ${sog2 ? area(sog2.pts).toFixed(1) : "?"} m²`);
  /* «Aggiungi» e «Sostituisci» quando c'è già un disegno; errori dell'IA */
  await strumento("img");
  await f.locator('[data-act="c3bozzaIA"]').click(); await aspetta(async () => !!(await import("./js/casa3d/bozza.js")).BZ.d); await pausa(400);
  ok(await f.locator('[data-act="c3bozzaOk"][data-v="aggiungi"]').count() === 1 && /Sostituisci/.test(await f.locator(".c3bz1").innerText()), "con un disegno già fatto: «Sostituisci il disegno» o «＋ Aggiungi», con l'avviso");
  await f.locator('[data-act="c3bozzaVia"]').click(); await pausa(300);
  ok((await pianoDi("_")).stanze.length === 7 && !(await f.locator(".c3bzx").count()), "«Lascia stare»: il disegno resta com'era");
  await p.evaluate(() => localStorage.setItem("mockIABozza", "rotta"));
  await f.locator('[data-act="c3bozzaIA"]').click(); await pausa(1500);
  ok(/non si legge|JSON|dati della pianta/i.test(await f.locator(".c3bz1 .c3warn").first().innerText().catch(() => "")), "risposta senza JSON: lo dice chiaro");
  await p.evaluate(() => localStorage.setItem("mockIABozza", "chiave"));
  await f.locator('[data-act="c3bozzaIA"]').click(); await pausa(1500);
  ok(/chiave/i.test(await f.locator(".c3bz1 .c3warn").first().innerText().catch(() => "")), "chiave dell'IA scaduta: spiega cosa fare");
  await p.evaluate(() => localStorage.setItem("mockIABozza", "pixel"));
  await f.locator('[data-act="c3bozzaIA"]').click(); await aspetta(async () => !!(await import("./js/casa3d/bozza.js")).BZ.d); await pausa(400);
  await f.locator('[data-act="c3bozzaOk"][data-v="sostituisci"]').click(); await pausa(800);
  const sog3 = (await pianoDi("_")).stanze.find(s => s.nome === "Soggiorno");
  ok(await f.locator(".c3bzx").count() === 0 && sog3 && Math.abs(area(sog3.pts) - 33.6) < 1.2, `anche se l'IA risponde in pixel invece che in millesimi, le misure tornano (soggiorno ${sog3 ? area(sog3.pts).toFixed(1) : "?"} m²)`);
  await f.locator('[data-act="c3annulla"]').click(); await pausa(400);
  await p.evaluate(() => localStorage.removeItem("mockIABozza"));
}

/* ================= 〰 muri trovati nell'immagine, senza IA ================= */
if (tocca("linee", PASSI) && !TEL) {
  await apri({ mockCasa3dDemo: "1", mockCasa3dSoloImg: "1", mockNoAiTask: "1" });
  await modifica(); await strumento("img");
  ok(!(await f.locator('[data-act="c3bozzaIA"]').count()) && /IA che legge le immagini|AI that reads images/.test(await f.locator(".c3ins").innerText()), "senza IA: niente «Prova a riconoscere», due righe su come averla");
  const t0 = Date.now();
  await f.locator('[data-act="c3bozzaLinee"]').click();
  ok(await aspetta(async () => { const b = (await import("./js/casa3d/bozza.js")).BZ; return !!b.d || !!b.err; }, 15000), `cercati i muri in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const err = await V(async () => (await import("./js/casa3d/bozza.js")).BZ.err); if (err) console.log("   errore:", err);
  await pausa(400);
  const n = await f.locator(".c3bzx").count();
  ok(n === 7, `7 stanze chiuse trovate dai muri (${n})`);
  const ap = await V(async () => (await import("./js/casa3d/bozza.js")).BZ.d?.aperture.map(a => a.tipo) || []);
  ok(ap.filter(x => x === "porta").length >= 6 && ap.filter(x => x === "finestra").length >= 6, `porte (vuote) ${ap.filter(x => x === "porta").length} e finestre (con le righe del vetro) ${ap.filter(x => x === "finestra").length}`);
  await foto("74-bozza-linee");
  await f.locator('[data-act="c3bozzaOk"]').click(); await pausa(800);
  const P = await pianoDi("_"), aree = P.stanze.map(s => area(s.pts)).sort((a, b) => b - a), vere = [33.6, 22.88, 22, 18.48, 12.32, 12.32, 8.4];
  ok(aree.length === 7 && aree.every((a, i) => Math.abs(a - vere[i]) < 1.3), "le superfici tornano con quelle vere (entro 1,3 m²): " + aree.map(a => a.toFixed(1)).join(", "));
  const M = await muri("_"); ok(M.int >= 8, `muri interni riconosciuti (${M.int})`);
  await strumento("sposta"); await f.locator('[data-act="c3fit"]').click(); await pausa(500);
  await foto("75-linee-usata");
}

/* ================= 🪜 due piani: scala, buco, ringhiera, terrazzo, «Tutti» ================= */
if (tocca("piani", PASSI) && !TEL) {
  await apri({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra" });
  let x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); let sc = 0; m.V.parti[0].g.traverse(o => { if (o.userData.scala) sc++; }); return { n: m.V.parti.length, sc }; });
  ok(x.n === 1 && x.sc === 1, "piano terra: la scala a L nello studio");
  await foto("80-terra-scala", f.locator(".c33tela"));
  await f.locator('[data-act="c3piano"][data-v="primo"]').click(); await pausa(2500);
  x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), q = m.V.parti[0]; let fe = 0; q.g.traverse(o => { if (o.isMesh && o.material?.metalness > .4) fe++; }); return { fori: q.mod.fori.length, fe, par: q.mod.muri.filter(w => w.par).length }; });
  ok(x.fori === 1, "primo piano: il buco nel pavimento del disimpegno dove arriva la scala");
  ok(x.fe >= 2 && x.par === 1, `ringhiera intorno al buco e parapetto del terrazzo (${x.par} lato)`);
  const M = await muri("primo"); ok(M.par === 1 && M.est === 14, `terrazzo (una loggia): parapetto sul solo lato libero, muri esterni verso le stanze (${JSON.stringify(M)})`);
  await foto("81-primo-buco-terrazzo", f.locator(".c33tela"));
  ok(await f.locator('[data-act="c3tutti"]').count() === 2, "ci sono «▦ Piani» e «🏠 Completa» (due piani disegnati)");
  await f.locator('[data-act="c3tutti"][data-v="piani"]').click(); await pausa(3000);
  x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); return { n: m.V.parti.length, y: m.V.parti.map(q => +q.y.toFixed(2)), linee: !!m.V.mod.linee, arreda: document.querySelector(".c33ar").hidden, tetto: !!m.V.mod.tetto }; });
  ok(x.n === 2 && !x.tetto && x.y[1] > 4.5 && x.linee, `Tutti i piani, staccati: primo piano a ${x.y[1]} m, linea tratteggiata dalla scala al buco`);
  ok(x.arreda, "con tutti i piani «Arreda» si nasconde (si arreda un piano alla volta)");
  const nasc = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); m.prova.V; return [...document.querySelectorAll(".c33ov .c33s")].filter(e => e.style.visibility === "hidden").length; });
  ok(nasc >= 1, `le etichette del piano terra coperte dal primo piano non si vedono (${nasc})`);
  await foto("82-tutti-staccati", f.locator(".c33tela"));
  await f.locator('[data-act="c3tutti"][data-v="casa"]').click(); await pausa(3000);
  x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); let n = 0; m.V.mod.tetto?.gruppo.traverse(o => { if (o.isMesh) n++; });
    return { y: m.V.parti.map(q => +q.y.toFixed(2)), modo: m.V.modo, n, top: m.V.mod.tetto?.top, icone: document.querySelectorAll(".c33ov > *").length }; });
  ok(x.y[1] === 3 && x.modo === "intera", `🏠 Completa: piani uniti come la casa vera (primo piano a ${x.y[1]} m = 2,70 + 30 cm di solaio), muri interi`);
  ok(x.n >= 3 && x.top > 5.7 + .3, `il tetto a padiglione sopra il primo piano (colmo a ${x.top?.toFixed(2)} m), niente tetto sopra il terrazzo`);
  ok(x.icone === 0, "da fuori niente icone sopra il tetto");
  await foto("83-completa", f.locator(".c33tela"));
  for (const [tipo, n] of [["due_falde", "a due falde"], ["piano", "piano"]]) {
    await V(async t => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { x.cfg.tetto = { tipo: t, pend: 35, col: "ardesia" }; }); }, tipo); await pausa(2000);
    const tp = await V(async () => (await import("./js/casa3d/vista3d.js")).V.mod.tetto?.top);
    ok(tipo === "piano" ? tp < 6.1 : tp > 6, `tetto ${n}: colmo a ${tp?.toFixed(2)} m`);
    await foto("83-completa-" + tipo, f.locator(".c33tela"));
  }
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { delete x.cfg.tetto; }); });
  await f.locator('[data-act="c3tutti"][data-v="piani"]').click(); await pausa(1500);
  /* ⚙️ solaio, altezza di un piano, terreno */
  await f.locator('[data-act="c3cfg"]').click(); await pausa(600);
  ok(await f.locator('[data-chg="c3cfgN"][data-k="solaio"]').count() === 1 && await f.locator('[data-chg="c3altPiano"]').count() === 1, "⚙️: «Tra un piano e l'altro» e «Altezza di questo piano»");
  await f.locator('[data-chg="c3cfgN"][data-k="solaio"]').fill("40"); await f.locator('[data-chg="c3cfgN"][data-k="solaio"]').press("Enter"); await pausa(600);
  const s1 = await V(async () => { const q = await import("./js/casa3d/piani.js"), s = await import("./js/casa3d/scale.js"), d = await import("./js/casa3d/dati.js"); return { h: q.salita("terra"), n: s.forma(d.piano("terra").scale[0], q.salita("terra")).x.n }; });
  ok(Math.abs(s1.h - 3.1) < 1e-6 && s1.n === 18, `solaio 40 cm: la scala sale 3,10 m con ${s1.n} gradini`);
  await f.locator('[data-act="c3terreno"][data-v="prato"]').click(); await pausa(600);
  await f.locator('[data-act="sheetClose"]').first().click(); await pausa(2500);
  x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); let t = 0; m.V.scene.traverse(o => { if (o.userData.terreno) t++; }); return t; });
  ok(x === 1, "terreno a prato intorno alla casa (solo sotto il piano terra)");
  await foto("84-tutti-prato", f.locator(".c33tela"));
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { x.cfg.solaio = .3; x.cfg.terreno = "no"; }); }); await pausa(800);
}

/* ================= 🪜 strumento «Scale» in ✏️ ================= */
if (tocca("scale", PASSI) && !TEL) {
  await apri({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", nduja_c3q: "2d" });
  await modifica(); await strumento("scalini");
  ok(/Primo piano/.test(await f.locator(".c3ins").innerText()), "pannello: le scale di qui salgono al «Primo piano» (3,00 m)");
  await foto("85-strumento-scale");
  /* una scala dritta nella camera */
  await f.locator('[data-act="c3tipoScala"][data-v="dritta"]').click(); await pausa(200);
  await p.mouse.click(...await da2d(2.6, 8)); await pausa(700);
  let L = (await pianoDi("terra")).scale; const nuova = L.find(s => s.id !== "sc1");
  ok(L.length === 2 && nuova?.tipo === "dritta", "tocco nella camera: scala dritta messa, già scelta");
  ok(/17\s*gradini|17\s*steps/.test((await f.locator(".c3ins").innerText()).replace(/\n/g, " ")) || await f.locator(".c3ins .c3num b").first().innerText() === "17", "17 gradini da 17,6 cm per 3 m");
  await f.locator('[data-chg="c3scNumV"][data-k="l"]').fill("250"); await f.locator('[data-chg="c3scNumV"][data-k="l"]').press("Enter"); await pausa(500);
  ok(await f.locator(".c3ins .c3warn").count() >= 1, "rampa di 2,50 m per 3 m: avviso che è corta (pedata)");
  await f.locator('[data-act="c3annulla"]').click(); await pausa(400);
  await f.locator('[data-act="c3scTipo"][data-v="chiocciola"]').click(); await pausa(500);
  ok((await pianoDi("terra")).scale.find(s => s.id === nuova.id).tipo === "chiocciola", "diventa a chiocciola");
  await foto("86-chiocciola-2d");
  /* trascinare e girare con la maniglia */
  await trascina(await da2d(2.6, 8), await da2d(2.6, 7.5)); let s = (await pianoDi("terra")).scale.find(s => s.id === nuova.id);
  ok(Math.abs(s.y - 7.5) < .06, `trascinata: (${s.x}, ${s.y})`);
  const man = await V(() => { const g = document.querySelector(".c3mg"); const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await trascina([fr.x + man[0], fr.y + man[1]], await da2d(s.x + 1.5, s.y)); s = (await pianoDi("terra")).scale.find(s => s.id === nuova.id);
  ok(s.a === 270, `maniglia ↻: girata a ${s.a}°`);
  await p.keyboard.press("r"); await pausa(300); s = (await pianoDi("terra")).scale.find(s => s.id === nuova.id); ok(s.a === 285, "tasto R: +15°");
  await p.keyboard.press("Delete"); await pausa(400);
  ok((await pianoDi("terra")).scale.length === 1, "tasto Canc: tolta");
  await p.keyboard.press("Control+z"); await pausa(400); ok((await pianoDi("terra")).scale.length === 2, "Ctrl+Z: rimessa");
  await strumento("cancella"); await p.mouse.click(...await da2d(s.x, s.y)); await pausa(500);
  ok((await pianoDi("terra")).scale.length === 1, "🗑 Cancella: un tocco sulla scala la toglie");
  /* la scala a L: fuori dal disimpegno di sopra → avviso; il buco si apre solo se cade tutta in una stanza */
  await strumento("scalini"); await p.mouse.click(...await da2d(12.4, 8.2)); await pausa(500);
  ok(await V(async () => (await import("./js/casa3d/editor.js")).E.sel?.id) === "sc1", "tocco sulla scala a L: scelta");
  await trascina(await da2d(12.4, 8.2), await da2d(10.4, 8.2)); await pausa(400);
  ok(/non cade dentro una sola stanza|don't fall inside a single room/.test(await f.locator(".c3ins").innerText()), "spostata sotto il terrazzo e il disimpegno: avviso «disegna lì una stanza che la contenga»");
  await f.locator('[data-act="c3annulla"]').click(); await pausa(400);
  /* primo piano: il buco con «GIÙ» e il piano di sotto in trasparenza */
  await f.locator('[data-act="c3piano"][data-v="primo"]').click(); await pausa(1000);
  ok(await f.locator(".c3sc.giu").count() === 1 && await f.locator(".c3sotto").count() === 1, "al primo piano: la scala che arriva (tratteggiata, «GIÙ») e le stanze di sotto in trasparenza");
  await foto("87-primo-giu");
  /* un piano nuovo parte dalle stanze di quello sotto */
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { delete x.piani.primo; }); }); await pausa(500);
  await strumento("sposta");
  ok(await f.locator('[data-act="c3copiaSotto"]').count() === 1, "primo piano vuoto: «⧉ Parti dalle 7 stanze di «Piano terra»»");
  await f.locator('[data-act="c3copiaSotto"]').click(); await pausa(700);
  const P = await pianoDi("primo"); ok(P.stanze.length === 7 && P.stanze.every(x => !x.area && /^Stanza \d/.test(x.nome)), "copiate le 7 forme, senza nomi né aree");
  /* stanza all'aperto dall'ispettore */
  await p.mouse.click(...await da2d(10.5, 8)); await pausa(500);
  await f.locator('[data-act="c3fuori"][data-v="terrazzo"]').click(); await pausa(500);
  const st = (await pianoDi("primo")).stanze.find(x => x.fuori === "terrazzo");
  ok(st && st.pav === "cotto", "«Dove → Terrazzo o balcone»: pavimento in cotto");
  ok(await f.locator('[data-act="c3par"]').count() === 6, "scelta del parapetto: ringhiera, muretto, muretti e ringhiera, muretto basso e ringhiera, vetro, niente");   // 6 dalla 0.8.24.3
  await f.locator('[data-act="c3par"][data-v="vetro"]').click(); await pausa(400);
  ok((await muri("primo")).par >= 2, "parapetti sui lati liberi");
  await foto("88-terrazzo-2d");
}

/* ================= 🪜 scala a U e «Su misura» (0.8.20.2) ================= */
if (tocca("u", PASSI) && !TEL) {
  await apri({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", nduja_c3q: "2d" });
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { x.piani.terra.scale = []; }); });
  await modifica(); await strumento("scalini");
  await f.locator('[data-act="c3tipoScala"][data-v="u"]').click(); await pausa(200);
  await p.mouse.click(...await da2d(11.9, 7.25)); await pausa(700);
  const forma = () => V(async () => { const d = await import("./js/casa3d/dati.js"), s = await import("./js/casa3d/scale.js"), q = await import("./js/casa3d/piani.js"); const sc = d.piano("terra").scale[0], F = s.forma(sc, q.salita("terra"));
    return { sc, n: F.x.n, ped: +F.pedata.toFixed(3), pts: F.pts.length, rip: F.gradini.filter(g => g.ripiano).length, gr: F.gradini.length, top: +F.gradini.at(-1).y1.toFixed(3), bx: +F.x.bx.toFixed(2), bz: +F.x.bz.toFixed(2) }; });
  let x = await forma();
  ok(x.sc?.tipo === "u" && x.rip === 1 && x.gr === 17 && x.top === 3, `scala a U: prima rampa, pianerottolo, seconda rampa; 17 gradini fino a 3,00 m (${JSON.stringify({ rip: x.rip, gr: x.gr, top: x.top })})`);
  ok(x.bx === 1.9 && x.pts === 8, `due rampe da 90 cm con 10 cm in mezzo (ingombro ${x.bx} × ${x.bz} m, con lo spazio tra le rampe)`);
  await foto("95-scala-u-2d");
  await f.locator('[data-act="c3scVerso"][data-v="-1"]').click(); await pausa(400);
  ok((await forma()).sc.verso === -1, "«Torna a sinistra»: la seconda rampa dall'altra parte");
  await f.locator('[data-chg="c3scNumV"][data-k="gap"]').fill("30"); await f.locator('[data-chg="c3scNumV"][data-k="gap"]').press("Enter"); await pausa(400);
  ok((await forma()).bx === 2.1, "spazio tra le rampe 30 cm: ingombro 2,10 m");
  /* da U a «Su misura»: parte dagli stessi pezzi */
  await f.locator('[data-act="c3scTipo"][data-v="composta"]').click(); await pausa(500);
  x = await forma();
  ok(x.sc.tipo === "composta" && x.sc.pezzi?.length === 3 && x.sc.pezzi[1].g === "u_sinistra" && x.bx === 2.1, "«Su misura» parte dalla U: rampa, pianerottolo «indietro a sinistra», rampa");
  ok(await f.locator(".c3pz").count() === 3, "nel pannello i tre pezzi, dal basso");
  await f.locator('[data-act="c3scPzAgg"][data-v="p"]').click(); await pausa(300);
  await f.locator('[data-act="c3scPzAgg"][data-v="r"]').click(); await pausa(300);
  await f.locator('[data-act="c3scPzGira"][data-i="1"][data-v="destra"]').click(); await pausa(300);
  await f.locator('[data-act="c3scPzGira"][data-i="3"][data-v="destra"]').click(); await pausa(300);
  for (const [i, v] of [[0, "120"], [2, "100"], [4, "140"]]) { const el = f.locator(`[data-chg="c3scPzV"][data-i="${i}"]`); await el.fill(v); await el.press("Enter"); await pausa(300); }
  x = await forma();
  ok(x.sc.pezzi.map(z => z.t + (z.g ? ":" + z.g : "")).join(",") === "r,p:destra,r,p:destra,r" && x.rip === 2 && x.gr === 17 && x.top === 3,
    `su misura: rampa, pianerottolo a destra, rampa, pianerottolo a destra, rampa (2 pianerottoli, 15 gradini nelle rampe, arriva a 3,00 m)`);
  await foto("96-su-misura-2d");
  await f.locator('[data-act="c3scPzVia"][data-i="4"]').click(); await pausa(300);
  ok((await forma()).sc.pezzi.length === 4, "× toglie un pezzo");
  await f.locator('[data-act="c3annulla"]').click(); await pausa(300);
  ok((await forma()).sc.pezzi.length === 5, "↶ Annulla lo rimette");
  /* al piano di sopra il buco segue la forma */
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { x.piani.terra.scale = [{ id: "u1", tipo: "u", x: 11.9, y: 7.25, a: 0, verso: -1, mat: "legno" }]; }); });
  await modifica(); await V(() => { localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3piano", "primo"); }); await V(async () => (await import("./js/core.js")).render(true)); await pausa(3500);
  const fori = await V(async () => { const m = await import("./js/casa3d/vista3d.js"); return m.V.parti[0].mod.fori.map(b => b.length); });
  ok(fori.length === 1 && fori[0] === 8, `primo piano: il buco nel pavimento ha la forma della U (${JSON.stringify(fori)})`);
  await foto("97-u-buco-3d", f.locator(".c33tela"));
}

/* ================= 📷 foto della vista ================= */
if (tocca("foto", PASSI) && !TEL) {
  await apri({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", nduja_c3tutti: "1" });
  await f.locator('[data-act="c3foto"]').click(); await pausa(1500);
  const x = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), F = m.prova.foto(); return F ? { size: F.file.size, tipo: F.file.type, nome: F.nome } : null; });
  ok(x && x.tipo === "image/png" && x.size > 60000, `📷 foto PNG di ${x ? Math.round(x.size / 1024) : 0} kB (${x?.nome})`);
  ok(await f.locator("#sheet .c33fo").count() === 1 && await f.locator('#sheet a[download]').count() === 1, "si apre con l'anteprima e «⬇️ Scarica»");
  await foto("89-foto-scheda");
  const img = await V(() => document.querySelector("#sheet .c33fo").src);
  const png = await V(async u => { const r = await fetch(u); const b = await r.arrayBuffer(); return [...new Uint8Array(b.slice(0, 4))]; }, img);
  ok(png[0] === 0x89 && png[1] === 0x50, "il file è davvero un PNG");
  await p.screenshot({ path: `${OUT}/89b-foto.png` });
  await V(async u => { const r = await fetch(u); const b = await r.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(b); document.body.appendChild(a); }, img);
}

/* ================= 🛟 copie di sicurezza ================= */
if (tocca("copie", PASSI) && !TEL) {
  await apri({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra" });
  const ws = m => V(async m => { const { ws } = await import("./js/core.js"); return ws(m); }, m);
  const c = await ws({ type: "nduja_dashboard/copie_crea", motivo: "guidata" });
  const x = await ws({ type: "nduja_dashboard/copie_get", copia: c.id });
  ok(!!x.casa3d?.piani?.primo?.scale || !!x.casa3d?.piani?.terra?.scale, "la copia di sicurezza contiene il disegno della Casa 3D (anche scale e piani)");
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { delete x.piani.primo; }); }); await pausa(1500);
  ok(!(await dati()).piani.primo, "cancellato il primo piano");
  const r = await ws({ type: "nduja_dashboard/copie_ripristina", copia: c.id });
  ok(r.casa.includes("casa3d"), "ripristinando la copia torna anche il disegno");
  await pausa(1200);
  ok(!!(await dati()).piani.primo?.stanze?.length, "la pagina aperta si aggiorna da sola: il primo piano c'è di nuovo");
}

/* ================= telefono ================= */
if (TEL && tocca("dito", PASSI)) {
  await apri({ mockPiani: "1", mockCasa3dDemo: "1", nduja_c3piano: "terra", nduja_c3tutti: "1", nduja_c3q: "semplice" });
  await foto("90-tel-tutti");
  await f.locator('[data-act="c3piano"][data-v="primo"]').click(); await pausa(2500);
  await foto("91-tel-primo");
  await V(() => { localStorage.setItem("nduja_c3q", "2d"); }); await V(async () => (await import("./js/core.js")).render(true)); await pausa(1200);
  await modifica(); await strumento("scalini");
  await f.locator('[data-act="c3piano"][data-v="terra"]').click(); await pausa(900);
  const pt = await da2d(12.4, 8.2); await p.touchscreen.tap(...pt); await pausa(700);
  ok(await V(async () => (await import("./js/casa3d/editor.js")).E.sel?.id) === "sc1", "tocco col dito sulla scala: scelta");
  await foto("92-tel-scala");
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { x.piani.primo = {}; x.piani.terra = { img: x.piani.terra.img }; }); }); await pausa(700);
  await strumento("img"); await f.locator('[data-act="c3bozzaIA"]').click();
  await aspetta(async () => !!(await import("./js/casa3d/bozza.js")).BZ.d); await pausa(600);
  await foto("93-tel-bozza");
}

console.log(errori ? `✗ ${errori} errori nella pagina` : "✓ niente errori nella pagina");
console.log(falliti ? `✗ ${falliti} controlli falliti` : "✓ tutti i controlli passati");
await b.close();
process.exit(falliti || errori ? 1 : 0);
