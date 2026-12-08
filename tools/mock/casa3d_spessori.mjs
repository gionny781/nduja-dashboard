// 🧪 Prova della Casa 3D · 0.8.20.11 sul finto Home Assistant (mockCasa3dDemo): 🧱 lo spessore di ogni muro (tocco un lato della stanza
// in ✋ Sposta → 10, 15, 20, 30, 40 cm o scritto a mano; vale anche dalla stanza vicina; ↺ torna come gli altri; i muri a mano) e i mobili nuovi
// (bagno, specchi, 🧸 cameretta, accessori, studio e gaming, librerie): tutti nel catalogo, nella pianta e nel 3D senza errori.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_spessori.mjs [cartella]
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-spessori"] = process.argv;
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
let errori = 0, falliti = 0, avvisi = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { avvisi++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "2d");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 30, azimuth: 215 }] })); });
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4000);
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
/** lo spessore del muro che passa per il punto (x, y) */
const sp = (x, y) => V(async ([x, y]) => { const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js"), f0 = Object.keys(d.D.dati.piani)[0];
  return G.muri(d.piano(f0), d.cfg()).muri.find(m => G.suSegmento([x, y], m.a, m.b).d < .01)?.sp ?? null; }, [x, y]);

/* ---------- 🧱 il muro tra soggiorno e cucina (interno, 10 cm) ---------- */
await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
await f.locator('[data-act="c3tool"][data-v="sposta"]').click(); await pausa(400);
ok(await sp(6, 1.5) === .1, "di partenza il muro tra soggiorno e cucina è interno: 10 cm");
await p.mouse.click(...await da2d(6.03, 1.5)); await pausa(600);
ok(await f.locator(".c3lato").count() === 1 && await f.locator('[data-act="c3spLato"]').count() >= 5, "tocco il lato: si colora e nel pannello gli spessori 10 · 15 · 20 · 30 · 40");
await f.locator('[data-act="c3spLato"][data-v="0.3"]').click(); await pausa(500);
ok(await sp(6, 1.5) === .3, "scelto 30 cm: il muro tra soggiorno e cucina è spesso 30 cm");
ok(await sp(6, 4) === .3, "…per tutto il lato (anche dove c'è la porta)");
await foto("01-muro-30", f.locator(".c3tela"));
await f.locator('[data-chg="c3spLatoV"]').fill("12"); await f.locator('[data-chg="c3spLatoV"]').press("Enter"); await pausa(500);
ok(await sp(6, 1.5) === .12, "scritto a mano 12 cm");
await f.locator('[data-act="c3spLatoD"][data-d="0.01"]').click(); await pausa(400);
ok(await sp(6, 1.5) === .13, "＋ 1 cm: 13 cm");
/* lo stesso muro toccato dalla cucina: vale quello scelto qui, non due spessori diversi */
await p.mouse.click(...await da2d(6.06, 1.0)); await pausa(500);
ok(await V(async () => (await import("./js/casa3d/editor.js")).E.lato?.id) === "cuc", "toccato lo stesso muro dalla parte della cucina");
await f.locator('[data-act="c3spLato"][data-v="0.2"]').click(); await pausa(500);
const n = await V(async () => { const d = await import("./js/casa3d/dati.js"); return d.piano(Object.keys(d.D.dati.piani)[0]).stanze.filter(s => s.sp).length; });
ok(await sp(6, 1.5) === .2 && n === 1, `dall'altra stanza: 20 cm, uno spessore solo salvato (${n} stanza)`);
await f.locator('[data-act="c3spLato"][data-v=""]').click(); await pausa(500);
ok(await sp(6, 1.5) === .1, "↺ Come gli altri muri: di nuovo 10 cm");
/* un muro esterno più sottile */
await p.mouse.click(...await da2d(.03, 4.6)); await pausa(500);
await f.locator('[data-act="c3spLato"][data-v="0.4"]').click(); await pausa(500);
ok(await sp(0, 4.6) === .4, "muro esterno del soggiorno: 40 cm");
/* un angolo aggiunto a metà del lato non perde lo spessore scelto */
const prima = await V(async () => { const d = await import("./js/casa3d/dati.js"); const s = d.piano(Object.keys(d.D.dati.piani)[0]).stanze.find(o => o.id === "sog"); return s.pts.length; });
await V(async () => { const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js"); d.muta(dd => { const s = Object.values(dd.piani)[0].stanze.find(o => o.id === "sog"), v = s.pts.map(q => [...q]); s.pts.splice(4, 0, [0, 1.5]); G.spRimappa(s, v); }); }); await pausa(400);
ok(await sp(0, 4.6) === .4 && await sp(0, .8) === .4, `angolo in più sul lato (${prima} → ${prima + 1} angoli): tutti e due i pezzi restano da 40 cm`);

/* ---------- i mobili nuovi ---------- */
const NUOVI = ["vasca_angolare", "mobile_bagno", "specchio_bagno", "portasciugamani", "cesto_biancheria", "mobile_colonna_bagno", "specchio_tondo", "specchio_ovale", "specchio_arco", "specchio_semicerchio", "specchio_terra",
  "culla", "lettino", "letto_castello", "peluche", "macchinine", "cesta_giochi", "cavallo_dondolo", "tenda_gioco", "tavolino_bimbi", "tappeto_gioco", "contenitori_giochi", "costruzioni",
  "lampada_arco", "lampada_fungo", "lampada_sfera", "lampada_treppiede", "lampada_lettura", "sgabellino", "tavolino_lato", "tavolini_coppia", "tavolino_basso", "portapiante", "pianta_alta",
  "quadro", "orologio", "tende", "vaso_decorativo", "acquario", "cuccia", "tiragraffi", "albero_natale", "stendino", "asse_stiro", "sedia_ufficio", "sedia_gaming", "computer", "computer_doppio",
  "portatile", "pc_fisso", "libreria_cubi", "libreria_scala", "libreria_alta", "cassettiera_stretta", "carrello", "poltrona_dondolo", "cyclette", "tapis_roulant", "pianoforte"];
const cat = await V(async N => { const C = await import("./js/casa3d/catalogo.js"); return { manca: N.filter(k => !C.def(k)), tot: C.tipi().length, bimbi: C.tipi().filter(k => C.def(k).cat === "bimbi").length, cats: C.CATEGORIE().length }; }, NUOVI);
ok(!cat.manca.length, `${NUOVI.length} mobili nuovi nel catalogo (in tutto ${cat.tot}) ${cat.manca.join(",")}`);
ok(cat.bimbi >= 12 && cat.cats === 13, `🧸 Cameretta: ${cat.bimbi} mobili, ${cat.cats} categorie`);
await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(500);
await f.locator('.c3cats button[data-v="bimbi"]').click(); await pausa(400);
ok(await f.locator(".c3mobt").count() === cat.bimbi, "il pannello mostra la cameretta");
await foto("02-catalogo-cameretta", f.locator(".c3ins"));
/* tutti in una stanza grande accanto alla casa: pianta e 3D */
await V(async N => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const P = Object.values(dd.piani)[0]; P.stanze.push({ id: "prova", nome: "Prova", pav: "legno_chiaro", pts: [[14, 0], [32, 0], [32, 12], [14, 12]] });
  N.forEach((k, i) => P.mobili.push({ id: "n" + i, k, x: 15.2 + (i % 8) * 2.2, y: 1.2 + Math.floor(i / 8) * 1.5, a: 0 })); }); }, NUOVI); await pausa(800);
ok(await f.locator(".c3mob").count() >= 46 + NUOVI.length, "nella pianta tutti i mobili nuovi visti dall'alto");
await foto("03-pianta-mobili-nuovi", f.locator(".c3tela"));
await f.locator('[data-act="edToggle"]').first().click(); await pausa(500);
await V(() => { localStorage.setItem("nduja_c3q", "alta"); location.hash = "home"; }); await pausa(1000); await V(() => { location.hash = "casa3d"; }); await pausa(4500);
const n3 = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.size);
ok(n3 >= 46 + NUOVI.length, `nel 3D ${n3} mobili`);
ok(avvisi === 0, "nessun mobile con errori di forma");

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
