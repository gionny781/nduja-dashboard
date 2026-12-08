// 🧪 Prova della Casa 3D · 0.8.20.3 sul finto Home Assistant: il sottotetto (mockSottotetto, con mockPiani).
// 🏠 soffitto inclinato come il tetto a falde (muretti da 1 m, pendenza 40%), m² abitabili (≥ 1,50 m) e linea tratteggiata,
// 🪟 lucernari (mettere col dito, spostare, misure, sensore aperto → vetro alzato), ⊡ botola con la scala retrattile dal primo piano,
// 📐 mobile «sotto il tetto» che passa il soffitto e «Adatta al tetto», lavatrice e asciugatrice affiancate (due cestelli),
// muri del sottotetto che seguono la falda, la casa «🏠 Completa» con il tetto a più falde e i compluvi dritti.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_sottotetto.mjs [cartella] [passi]     passi: tutti (predefinito) | pianta | lucernari | mobili | botola | tre | completa | muri | utente
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-sottotetto", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true, deviceScaleFactor: 2 } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}.png` }); console.log("  📸", nome); };
const tocca = k => PASSI === "tutti" || PASSI.split(",").includes(k);
const V = (fn, arg) => f.evaluate(fn, arg);
const vicino = (a, b2, e = .02) => Math.abs(a - b2) <= e;

async function apri(ls) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, light]) => {
    localStorage.clear(); localStorage.setItem("nduja_c3q", "alta");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 32, azimuth: 205 }] }));
    for (const [k, v] of Object.entries({ mockPiani: "1", mockSottotetto: "1", mockCasa3dDemo: "1", ...ls })) localStorage.setItem(k, v);
    if (light) localStorage.setItem("nduja_theme", "light");
  }, [ls, process.env.L || ""]);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
  await V(() => { location.hash = "casa3d"; }); await pausa(4200);
}
const modifica = async () => { await f.locator('[data-act="edToggle"]').first().click(); await pausa(900); };
const strumento = async k => { await f.locator(`[data-act="c3tool"][data-v="${k}"]`).click(); await pausa(500); };
const pianoDi = k => V(async k => (await import("./js/casa3d/dati.js")).piano(k), k);
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const trascina = async (a, b2, passi = 12) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b2, { steps: passi }); await p.mouse.up(); await pausa(500); };
const clic = async (x, y) => { await p.mouse.click(...await da2d(x, y)); await pausa(450); };
/** la telecamera del 3D: da dove guarda e verso dove */
const camera = (pos, tgt) => V(async ([a, b2]) => { const m = await import("./js/casa3d/vista3d.js"), V3 = m.V; V3.camera.position.set(...a); V3.controls.target.set(...b2); V3.controls.update(); }, [pos, tgt]).then(() => pausa(900));

/* ================= 🏠 il soffitto inclinato e la pianta ================= */
if (tocca("pianta")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" });
  const s = await V(async () => { const F = await import("./js/casa3d/falde.js"); const so = F.soffitto("sotto"), a = F.abitabile("sotto");
    return { min: so.min, colmo: so.colmo, bordo: so.h([5, .02]), mezzo: so.h([5, 2.8]), quarto: so.h([5, 1.4]), valle: so.h([2.8, 5.2]), lato: so.h([2.6, 5.4]), lato2: so.h([3, 5]), tot: a.tot, alta: a.alta, primo: F.soffitto("primo") }; });
  ok(vicino(s.bordo, 1.01, .02) && vicino(s.mezzo, 2.12, .02) && vicino(s.quarto, 1.56, .02), `soffitto: 1,00 m sul muretto, ${s.quarto.toFixed(2)} m a 1,40 m dal muro, ${s.mezzo.toFixed(2)} m al colmo (pendenza 40%)`);
  ok(vicino(s.colmo, 2.12, .01), `altezza al colmo ${s.colmo.toFixed(2)} m`);
  ok(vicino(s.valle, 1.16, .015) && vicino(s.lato, s.lato2, .01), `angolo rientrante: compluvio dritto a 45° (sulla linea ${s.valle.toFixed(2)} m, ai due lati ${s.lato.toFixed(2)} = ${s.lato2.toFixed(2)} m)`);
  ok(s.primo === null, "il primo piano non è un sottotetto: soffitto dritto");
  /* sottotetto acceso per sbaglio su un piano che ha un altro piano sopra: inclinato solo dove sopra non c'è niente, niente buco tra i piani */
  const q = await V(async () => { const d = await import("./js/casa3d/dati.js"), F = await import("./js/casa3d/falde.js");
    d.muta(x => { x.piani.primo.mansarda = { min: 1.2 }; x.piani.sotto.stanze = x.piani.sotto.stanze.filter(r => r.id !== "tri"); }); const so = F.soffitto("primo"), r = { sotto: so.h([5, 2.8]), terrazzo: so.h([1.6, 8]), sopra: so.sopra, max: so.max };
    d.annulla(); return r; });
  ok(vicino(q.sotto, 2.7) && q.sopra === "sotto" && q.max >= 2.7, `sottotetto su un piano con un piano sopra: sotto le stanze di sopra il soffitto resta a ${q.sotto} m (niente buco tra i piani)`);
  ok(q.terrazzo < 2.7, `dove sopra non c'è niente (il guardaroba, senza il ripostiglio sopra) il soffitto è inclinato (${q.terrazzo.toFixed(2)} m)`);
  ok(s.alta > 30 && s.alta < s.tot - 30, `m² abitabili: ${s.alta.toFixed(1)} su ${s.tot.toFixed(1)}`);
  ok(await f.locator(".c3h150").count() === 1, "pianta: c'è la linea tratteggiata dei 1,50 m");
  ok(await f.locator(".c3luc").count() === 3 && await f.locator(".c3luc.aperta").count() === 1, "pianta: tre lucernari, quello col sensore aperto è arancione");
  ok(await f.locator(".c3sc.bot.giu").count() === 1, "pianta: il buco della botola che arriva dal primo piano");
  await foto("80-pianta-sottotetto");
  await modifica();
  const ins = await f.locator(".c3ins").innerText();
  ok(/abitabili/.test(ins) && /1,50/.test(ins), "riepilogo: m² abitabili (soffitto ≥ 1,50 m)");
  ok(/abitabili/.test(await f.locator(".c3et2").first().textContent()), "ogni stanza: m² e m² abitabili");
  /* ⚙️ sottotetto acceso, muretti */
  await f.locator('[data-act="c3cfg"]').first().click(); await pausa(700);
  ok(await f.locator('[data-act="c3mans"][aria-checked="true"]').count() === 1, "⚙️: «Sottotetto» acceso per questo piano");
  ok(/2,12 m\s*al colmo/.test(await V(() => document.body.innerText)), "⚙️: mostra l'altezza al colmo (2,12 m) e i m² abitabili");
  await f.locator('[data-act="c3mans"]').scrollIntoViewIfNeeded(); await pausa(300); await foto("81-impostazioni-sottotetto");
  const inp = f.locator('[data-chg="c3mansMin"]'); await inp.fill("120"); await inp.dispatchEvent("change"); await pausa(700);
  ok(vicino(await V(async () => (await import("./js/casa3d/falde.js")).altMin("sotto")), 1.2), "muretti a 120 cm: il soffitto riparte da 1,20 m");
  ok(vicino(await V(async () => (await import("./js/casa3d/falde.js")).soffitto("sotto").colmo), 2.32, .01), "… e il colmo sale a 2,32 m");
  await f.locator('[data-act="c3mans"]').click(); await pausa(700);
  ok(await V(async () => (await import("./js/casa3d/falde.js")).soffitto("sotto")) === null, "sottotetto spento: soffitto dritto");
  await f.locator('[data-act="c3mans"]').click(); await pausa(500);
  ok(await V(async () => (await import("./js/casa3d/falde.js")).altMin("sotto")) === 1.2, "riacceso: parte dai muretti di 120 cm di partenza");
  await V(async () => (await import("./js/core.js")).closeSheet?.()); await pausa(300);
  await p.keyboard.press("Escape"); await pausa(300);
}

/* ================= 🪟 lucernari ================= */
if (tocca("lucernari")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" });
  await modifica(); await strumento("finestra");
  await f.locator('[data-act="c3tipoFin"][data-v="lucernario"]').click(); await pausa(400);
  ok(/sottotetto/.test(await f.locator(".c3aiuto").innerText()), "Finestra → «Lucernario»: l'aiuto dice di toccare dentro una stanza del sottotetto");
  await clic(8.5, 1.5);
  let P = await pianoDi("sotto");
  ok(P.lucernari.length === 4, "tocco nello studio: lucernario nuovo");
  const nuovo = P.lucernari[3];
  ok(/Lucernario/.test(await f.locator(".c3ins").innerText()) && /soffitto è alto/.test(await f.locator(".c3ins").innerText()), "si apre la sua scheda con l'altezza del soffitto lì");
  await foto("82-lucernario-scheda");
  await clic(6, 8);   // nel cortile (niente stanza)
  ok((await pianoDi("sotto")).lucernari.length === 4, "tocco fuori dalle stanze: niente lucernario");
  await trascina(await da2d(8.5, 1.5), await da2d(8.5, 2.2));
  P = await pianoDi("sotto"); const sp = P.lucernari.find(l => l.id === nuovo.id);
  ok(vicino(sp.y, 2.2, .06) && vicino(sp.x, 8.5, .06), `trascinato: ora sta a ${sp.x}, ${sp.y}`);
  await f.locator('[data-act="c3lucPiu"][data-k="w"][data-d="0.05"]').click(); await pausa(300);
  ok(vicino((await pianoDi("sotto")).lucernari.find(l => l.id === nuovo.id).w, .83), "＋ larghezza: 83 cm");
  await f.locator('.c3ins [data-act="c3elimina"]').click(); await pausa(400);
  ok((await pianoDi("sotto")).lucernari.length === 3, "🗑 eliminato");
  /* su un piano che non è un sottotetto */
  await f.locator('[data-act="c3piano"][data-v="primo"]').click(); await pausa(900);
  await strumento("finestra"); await clic(3, 2);
  ok(!((await pianoDi("primo")).lucernari || []).length, "al primo piano (non sottotetto) niente lucernario: avviso");
}

/* ================= 📐 mobili sotto il tetto ================= */
if (tocca("mobili")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" });
  await modifica(); await strumento("mobili");
  const conf = () => V(async () => { const u = await import("./js/casa3d/arredaui.js"); return Object.fromEntries(u.conflitti("sotto")); });
  let C = await conf();
  ok(C.u1 === "tetto" && !C.u2, "il mobile alto 160 cm sotto la falda passa il soffitto (bordo rosso); la libreria no");
  await clic(4.6, .5); await pausa(300);
  ok(/soffitto inclinato/.test(await f.locator(".c3ins").innerText()), "la sua scheda lo dice");
  ok(await f.locator('[data-act="c3mobAdatta"]').count() === 1 && await f.locator('[data-k="h2"]').count() >= 1, "ci sono «📐 Adatta al tetto» e «Altezza dietro»");
  await f.locator('[data-act="c3mobAdatta"]').click(); await pausa(500);
  const u1 = (await pianoDi("sotto")).mobili.find(m => m.id === "u1");
  ok(vicino(u1.h, 1.32, .03) && vicino(u1.h2, 1.04, .03), `adattato: davanti ${u1.h} m, dietro ${u1.h2} m`);
  C = await conf(); ok(!C.u1, "ora sta sotto la falda (niente bordo rosso)");
  await foto("83-mobile-sottotetto");
  /* posato nuovo contro il muretto: si adatta da solo */
  const nuovo = await V(async () => { const u = await import("./js/casa3d/arredaui.js"); return u.posa("mobile_sottotetto", [8, .45], "sotto"); });
  ok(nuovo && nuovo.h2 && nuovo.h > nuovo.h2 && nuovo.h < 1.5, `mobile sotto il tetto posato contro il muretto: si adatta da solo (${nuovo?.h} / ${nuovo?.h2} m)`);
  ok(!(await conf())[nuovo.id], "… e non passa il soffitto");
}

/* ================= ⊡ botola ================= */
if (tocca("botola")) {
  await apri({ nduja_c3piano: "primo", nduja_c3q: "2d" });
  ok(await f.locator(".c3sc.bot").count() === 1 && /BOTOLA/.test(await f.locator(".c3sc.bot").textContent()), "primo piano: la botola nel corridoio con la scaletta e la scritta «BOTOLA»");
  await foto("84-botola-pianta");
  await modifica(); await strumento("scalini");
  await clic(7.6, 5); await pausa(300);
  const ins = await f.locator(".c3ins").innerText();
  ok(/Larghezza della botola/.test(ins) && /Lunghezza della botola/.test(ins) && /pioli/.test(ins) && !/Pietra/.test(ins), "scheda: misure della botola, pioli, scaletta in legno o metallo (niente pietra)");
  ok(!/⚠️/.test(ins), "nessun avviso: la botola cade dentro lo studio del sottotetto");
  await foto("85-botola-scheda", f.locator(".c3ins"));
  await f.locator('[data-act="c3scNum"][data-k="l"][data-d="0.05"]').click(); await pausa(300);
  ok(vicino((await pianoDi("primo")).scale[0].l, 1.25), "lunghezza della botola: 125 cm");
  /* la scelta del tipo */
  await f.locator('[data-act="c3desel"]').first().click().catch(() => {}); await pausa(200);
  ok(await f.locator('[data-act="c3tipoScala"][data-v="botola"]').count() === 1, "tra i tipi di scala c'è «Botola»");
}

/* ================= 🧊 il sottotetto in 3D ================= */
if (tocca("tre")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3muri: "intera" });
  const x = await V(async () => {
    const m = await import("./js/casa3d/vista3d.js"), F = await import("./js/casa3d/falde.js"), V3 = m.V, so = F.soffitto("sotto");
    let max = 0, n = 0, fuori = 0;
    for (const mu of V3.mod.muri) for (const me of mu.pezzi) { const a = me.geometry?.attributes?.position; if (!a || me.material?.[0] !== V3.M.muro) continue;
      for (let i = 0; i < a.count; i++) { const y = a.getY(i); if (y < .5) continue; n++; max = Math.max(max, y); if (y > so.h([a.getX(i), a.getZ(i)]) + .06) fuori++; } }
    let cielo = false; V3.mod.gruppo.traverse(o => { if (o.userData.soffitto) cielo = true; });
    return { max, n, fuori, luc: V3.mod.luc.length, aperto: V3.mod.luc.find(l => l.l.id === "lu2")?.pivot.rotation.x, chiuso: V3.mod.luc.find(l => l.l.id === "lu1")?.pivot.rotation.x, cielo };
  });
  ok(x.n > 0 && x.fuori === 0 && vicino(x.max, 2.12, .03), `muri sotto la falda: nessun pezzo oltre il soffitto, il più alto ${x.max.toFixed(2)} m al colmo`);
  ok(x.luc === 3 && vicino(x.aperto, -.5) && x.chiuso === 0, "tre lucernari; quello col sensore aperto ha il vetro alzato");
  ok(x.cielo, "il soffitto inclinato appena accennato (muri interi, sottotetto da solo)");
  await foto("86-sottotetto-3d", f.locator(".c33tela"));
  await camera([9.5, 5.2, 9], [5, 1, 2.6]); await foto("87-sottotetto-studio", f.locator(".c33tela"));
  /* il primo piano: la botola con la scala retrattile e il mobile della lavanderia */
  await f.locator('[data-act="c3piano"][data-v="primo"]').click(); await pausa(3000);
  const y = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), V3 = m.V; let bot = false; V3.mod.gruppo.traverse(o => { if (o.userData.scala === "bt1") bot = true; });
    const it = V3.arr.items.get("n17"); return { bot, ces: !!it?.ces, ces2: !!it?.ces2, giri: V3.giri.length }; });
  ok(y.bot, "primo piano: la botola con la scaletta retrattile");
  ok(y.ces && y.ces2 && y.giri === 1, "lavatrice e asciugatrice affiancate: due cestelli, gira solo quello della lavatrice (in funzione)");
  const r1 = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("n17").ces.rotation.z); await pausa(700);
  const r2 = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("n17").ces.rotation.z);
  const r3 = await V(async () => (await import("./js/casa3d/vista3d.js")).V.arr.items.get("n17").ces2.rotation.z);
  ok(Math.abs(r2 - r1) > .5 && r3 === 0, `cestello della lavatrice: gira (${r1.toFixed(2)} → ${r2.toFixed(2)}); asciugatrice ferma`);
  await camera([5.2, 4.6, 7.2], [7.1, 1.5, 5]); await foto("88-botola-3d", f.locator(".c33tela"));
  await camera([2.9, 2.1, 6.4], [1.6, 1.1, 9.3]); await foto("89-lavanderia-3d", f.locator(".c33tela"));
}

/* ================= 🏠 la casa completa ================= */
if (tocca("completa")) {
  await apri({ nduja_c3piano: "terra", nduja_c3tutti: "casa" });
  const z = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), V3 = m.V, sotto = V3.parti.find(x => x.f === "sotto");
    return { top: V3.mod.tetto?.top, y: sotto?.y, alt: sotto?.sof?.min, luc: V3.mod.luc.length }; });
  ok(z.top && vicino(z.top - z.y, 2.12, .03), `il tetto appoggia sui muretti del sottotetto e arriva al colmo a ${(z.top - z.y).toFixed(2)} m sopra il suo pavimento`);
  ok(z.luc === 3, "i lucernari sul tetto");
  await foto("90-completa", f.locator(".c33tela"));
  await camera([20, 14, 20], [6.5, 6, 5]); await foto("91-completa-lucernari", f.locator(".c33tela"));
}

/* ================= 🧲 stanze staccate (0.8.20.5) ================= */
if (tocca("muri")) {
  await apri({ nduja_c3piano: "terra", nduja_c3q: "2d" });
  await V(async () => { const d = await import("./js/casa3d/dati.js"); d.muta(x => { const c = x.piani.terra.stanze.find(s => s.id === "cuc"); c.pts = c.pts.map(p => [p[0] === 6 ? 6.3 : p[0], p[1]]); }); });
  const muro = () => V(async () => { const G = await import("./js/casa3d/geometria.js"), d = await import("./js/casa3d/dati.js"); return G.muri(d.piano("terra"), d.cfg()).muri.filter(m => Math.abs(m.a[0] - m.b[0]) < 1e-6 && m.a[0] > 5.9 && m.a[0] < 6.4 && Math.min(m.a[1], m.b[1]) < 2).map(m => [m.a[0], m.sp, m.est]); });
  ok((await muro()).filter(m => m[2]).length === 2, "cucina staccata di 30 cm dal soggiorno: tra loro due muri esterni da 30 cm");
  await modifica();
  ok(/staccate/.test(await f.locator(".c3ins").innerText()) && await f.locator('[data-act="c3avvicina"]').count() === 1, "il riepilogo lo dice e propone «🧲 Unisci le stanze vicine»");
  await foto("92-stanze-staccate");
  await f.locator('[data-act="c3avvicina"]').click(); await pausa(600);
  const m = await muro(), P = await pianoDi("terra"), cuc = P.stanze.find(s => s.id === "cuc"), sog = P.stanze.find(s => s.id === "sog"), p2 = P.aperture.find(a => a.id === "p2");
  ok(m.length >= 1 && m.every(x => !x[2] && vicino(x[0], 6.15) && vicino(x[1], .1)), `unite: un muro interno da 10 cm a metà strada (${JSON.stringify(m)})`);
  ok(Math.min(...cuc.pts.map(q => q[0])) === 6.15 && Math.max(...sog.pts.map(q => q[0])) === 6.15, "cucina e soggiorno ora si toccano");
  ok(vicino(p2.x, 6.15), `la porta tra le due stanze è sul muro nuovo (x ${p2.x})`);
  ok(!(await f.locator('[data-act="c3avvicina"]').count()), "niente più avviso");
}

/* ================= 👤 chi non è amministratore (0.8.20.6) ================= */
if (tocca("utente")) {
  await apri({ nduja_c3piano: "sotto", mockNoAdmin: "1" });
  ok(await f.locator(".c33tela").count() === 1, "utente: vede la casa in 3D");
  ok(!(await f.locator('[data-act="edToggle"]:visible').count()), "utente: niente ✏️ Modifica");
  ok(await f.locator(".c33ar").evaluate(e => e.hidden), "utente: niente 🛋️ Arreda");
  await f.locator('[data-act="c3cfg"]').first().click(); await pausa(700);
  ok(!(await f.locator('[data-act="c3mans"]').count()) && !(await f.locator('[data-chg="c3cfgN"]').count()) && await f.locator('[data-act="c3qSet"]').count() > 0, "utente: in ⚙️ solo le scelte di questo dispositivo (grafica, muri, riquadri)");
  await foto("93-utente-impostazioni");
  await apri({ mockNoAdmin: "1", mockCasa3dDemo: "", mockPiani: "", mockSottotetto: "" });
  ok(/non è ancora disegnata/.test(await f.locator(".c3card").innerText()), "utente, casa non disegnata: lo dice (disegnarla tocca a un amministratore)");
}

console.log(falliti ? `\n✗ ${falliti} prove fallite` : "\n✓ tutte le prove passate", errori ? `· ${errori} errori nella pagina` : "");
await b.close(); process.exit(falliti || errori ? 1 : 0);
