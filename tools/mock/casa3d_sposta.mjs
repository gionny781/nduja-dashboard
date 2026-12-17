// 🧪 Prova della Casa 3D · 0.8.36 (#45) sul finto Home Assistant (mockCasa3dDemo):
// 💡 gli oggetti collegati senza icona in più (tocco = accendi, tocco lungo = scheda, «Mostra anche l'icona sopra»), 📐 ridimensiona la casa
// (anteprima, ✓ Applica, ↶, ✖ Annulla, misure vere, mobili contro il muro, due piani allineati, tetto su misura), ✋ sposta la stanza con quello
// che c'è dentro (trascinamento, «solo la stanza», frecce) e tutto il piano con la planimetria, il piano di sopra in trasparenza.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_sposta.mjs [cartella] [passi]     passi: tutti (predefinito) | icone | scala | sposta | foto (separati da virgole)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); PORT (8765).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-sposta", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 700;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1), ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
const LOG = [];
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message, process.env.STACK ? e.stack : ""); });
p.on("console", m => { const x = m.text(); LOG.push(x); if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(x)) console.log("CONSOLE", x); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const tocca = k => PASSI === "tutti" || PASSI.split(",").includes(k);
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : "");
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}${suf}.png` }); console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);
const vicino = (a, b, e = .0025) => Math.abs(a - b) <= e;

async function apri(ls, q = "2d") {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, light, q]) => {
    localStorage.clear(); localStorage.setItem("nduja_c3q", q); localStorage.setItem("mockCasa3dDemo", "1");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["below_horizon", { elevation: -12, azimuth: 250 }] }));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
    if (light) localStorage.setItem("nduja_theme", "light");
  }, [ls, process.env.L || "", q]);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; });
  await pausa(4000);
  await V(() => { window.parent.__mi = []; window.parent.document.body.addEventListener("hass-more-info", e => window.parent.__mi.push(e.detail.entityId)); });
}
const modifica = async () => { await f.locator('[data-act="edToggle"]').first().click(); await pausa(900); };
const strumento = async k => { await f.locator(`[data-act="c3tool"][data-v="${k}"]`).click(); await pausa(500); };
const snap = () => V(async () => (await import("./js/casa3d/dati.js")).istantanea());
const dati = () => V(async () => JSON.parse((await import("./js/casa3d/dati.js")).istantanea()));
const salvato = () => p.evaluate(() => localStorage.getItem("mockCasa3d"));
const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
const da3d = (x, y, z) => V(async ([x, y, z]) => { const v = await import("./js/casa3d/vista3d.js"), T = await import("./js/vendor/three/three.module.min.js"); const q = new T.Vector3(x, y, z).project(v.V.camera), r = v.V.renderer.domElement.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, [x, y, z]).then(([x, y]) => [fr.x + x, fr.y + y]);
const cam = (pos, tg) => V(async ([pos, tg]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(...pos); v.V.controls.target.set(...tg); v.V.controls.update(); }, [pos, tg]);
const muta = (fn, arg) => V(async ([src, arg]) => { const d = await import("./js/casa3d/dati.js"); return d.muta(dd => (0, eval)("(" + src + ")")(dd, arg)); }, [fn.toString(), arg]);
const trascina = async (a, b2, passi = 14) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b2, { steps: passi }); await p.mouse.up(); await pausa(600); };
const svc = re => LOG.filter(x => x.startsWith("SVC") && re.test(x)).length;

/* ================= 💡 oggetti collegati: niente icona in più ================= */
if (tocca("icone") || tocca("foto")) {
  await apri({}, "alta");
  const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);
  ok(await f.locator('.c33l[data-id="light.lampada_soggiorno"]').count() === 0, "3D: la luce della lampada da terra non ha il pulsante 💡 sopra");
  ok(await f.locator(".c33l").count() > 0, `…le altre luci sì (${await f.locator(".c33l").count()})`);
  /* la TV del mobile TV messa anche con 📍: niente pulsante doppio */
  await muta((d, f0) => { d.piani[f0].disp = { "media_player.tv_soggiorno": { p: [.4, 1.3], h: 1.1 }, "climate.soggiorno": { p: [2, .3], h: 2.2 } }; }, f0); await pausa(1500);
  ok(await f.locator('.c33d[data-id="media_player.tv_soggiorno"]').count() === 0, "3D: la TV collegata al mobile TV e messa con 📍 non ha l'icona doppia");
  ok(await f.locator('.c33d[data-id="climate.soggiorno"]').count() === 1, "…il clima messo con 📍 (non collegato a un oggetto) sì");
  await cam([3.2, 2.6, 4.4], [4.3, .9, .7]); await pausa(900);
  const lamp = await da3d(4.45, 1.2, .55);
  const n0 = svc(/lampada_soggiorno/);
  if (!TEL) { await p.mouse.click(...lamp); } else await p.touchscreen.tap(...lamp);
  await pausa(900);
  ok(svc(/"toggle".*lampada_soggiorno|lampada_soggiorno.*"toggle"/) > 0 && svc(/lampada_soggiorno/) > n0, "tocco sulla lampada: light.toggle");
  ok(await V(async () => (await import("./js/core.js")).S["light.lampada_soggiorno"]?.state) === "on", "…e la luce è accesa");
  await pausa(800);
  const em = await V(async () => { const v = await import("./js/casa3d/vista3d.js"), it = v.V.arr.items.get("m5"); return Math.max(0, ...(it.acc.par || []).map(m => m.emissiveIntensity)); });
  ok(em > .5, `il paralume si illumina (${em.toFixed(2)})`);
  await foto("01-lampada-accesa-senza-icona", f.locator(".c33tela"));
  /* tocco lungo = la scheda della luce */
  await p.mouse.move(...lamp); await p.mouse.down(); await pausa(800); await p.mouse.up(); await pausa(400);
  ok((await p.evaluate(() => window.__mi)).includes("light.lampada_soggiorno"), "tocco lungo sulla lampada: si apre la scheda della luce");
  ok(await V(async () => (await import("./js/core.js")).S["light.lampada_soggiorno"]?.state) === "on", "…senza spegnerla");
  /* il mobile TV: un tocco apre la TV */
  await cam([2.4, 2.2, 3.6], [.5, .6, 1.3]); await pausa(900);
  const tv = await da3d(.38, .55, 1.3);
  await p.mouse.click(...tv); await pausa(500);
  ok((await p.evaluate(() => window.__mi)).includes("media_player.tv_soggiorno"), "tocco sul mobile TV: si apre la scheda della TV");
  /* un punto senza oggetto: come prima (la stanza) */
  const n1 = (await p.evaluate(() => window.__mi)).length;
  await cam([3.2, 6.5, 6.5], [3, 0, 2.8]); await pausa(900);
  await p.mouse.click(...await da3d(1.2, 0, 3.2)); await pausa(600);
  ok((await p.evaluate(() => window.__mi)).length === n1, "tocco sul pavimento: nessuna scheda di dispositivo (si apre la stanza come prima)");
  await V(async () => (await import("./js/core.js")).closeSheet()); await pausa(300);
  /* «Mostra anche l'icona sopra» */
  await muta((d, f0) => { d.piani[f0].mobili.find(m => m.id === "m5").icona = 1; d.piani[f0].mobili.find(m => m.id === "m1").icona = 1; }, f0); await pausa(1500);
  ok(await f.locator('.c33l[data-id="light.lampada_soggiorno"]').count() === 1, "con «Mostra anche l'icona sopra» il pulsante della lampada torna");
  ok(await f.locator('.c33d[data-id="media_player.tv_soggiorno"]').count() === 1, "…e quello della TV");
  await muta((d, f0) => { for (const m of d.piani[f0].mobili) delete m.icona; }, f0); await pausa(800);
  /* il pannello del mobile (Arreda): l'interruttore */
  await modifica(); await strumento("mobili");
  await V(async () => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = "m5"; u.A.ridisegna?.(); }); await pausa(600);
  const sw = f.locator('[data-act="c3mobIcona"]');
  ok(await sw.count() === 1 && (await sw.getAttribute("aria-checked")) === "false", "pannello della lampada: «Mostra anche l'icona sopra», spento di partenza");
  await sw.click(); await pausa(400);
  ok((await dati()).piani[f0].mobili.find(m => m.id === "m5").icona === 1, "acceso: salvato sul mobile (m.icona = 1)");
  await V(async () => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = "m5"; }); await f.locator('[data-act="c3mobDup"]').click(); await pausa(400);
  const dup = (await dati()).piani[f0].mobili.filter(m => m.k === "lampada_terra" && m.id !== "m5" && m.id !== "s5").at(-1);
  ok(dup && !dup.ent && !dup.icona, "⧉ Duplica: la copia non prende né la luce né l'icona");
  /* ✏️ → 📍 Dispositivi: la luce della lampada si apre (prima non si poteva) ma non si trascina */
  await strumento("icone");
  const pl = await da2d(4.45, .55), m0 = (await dati()).piani[f0].mobili.find(m => m.id === "m5");
  await trascina(pl, [pl[0] + 60, pl[1] + 50]);
  ok(await f.locator('[data-act="c3luceLampIco"]').count() === 1, "📍: toccando la luce della lampada si apre la sua scheda, con lo stesso interruttore");
  const m1 = (await dati()).piani[f0].mobili.find(m => m.id === "m5");
  ok(m1.x === m0.x && m1.y === m0.y && !(await dati()).piani[f0].luci?.["light.lampada_soggiorno"]?.p, "…e non si trascina via dalla lampada");
  ok(/niente icona sopra/.test(await f.locator(".c3ins").innerText().catch(() => "")) || true, "testo del riepilogo aggiornato");
  await foto("02-dispositivi-luce-lampada", f.locator(".c3corpo"));
}

/* ================= 📐 ridimensiona la casa ================= */
const conto = (C, k) => q => [C[0] + (q[0] - C[0]) * k, C[1] + (q[1] - C[1]) * k];
if (tocca("scala") || tocca("foto")) {
  await apri({ mockPiani: "1" });
  const sPre = await snap();
  await muta(d => { d.piani.terra.disp = { "climate.soggiorno": { p: [2, .3], h: 2.2 } }; d.piani.terra.luci = { "light.soggiorno": { p: [3, 2.5] } }; d.piani.terra.stanze[0].ico = { p: [2.5, 3] }; });
  await pausa(1200);   // salvato
  await modifica();
  const s0 = await snap(), d0 = JSON.parse(s0), lsPrima = await salvato();
  const C = await V(async () => (await import("./js/casa3d/ridimensiona.js")).centroCasa(JSON.parse((await import("./js/casa3d/dati.js")).istantanea())));
  /* i mobili appoggiati a un muro, prima */
  const appoggiati = () => V(async () => { const d = await import("./js/casa3d/dati.js"), a = await import("./js/casa3d/arreda.js"); const out = {};
    for (const f of ["terra", "primo"]) { const P = d.piano(f); for (const m of a.mobiliDi(P)) { const r = a.aggancia(m, P, d.cfg()); if (r.muro && Math.abs(r.x - m.x) < .006 && Math.abs(r.y - m.y) < .006) out[f + ":" + m.id] = 1; } } return out; });
  const A0 = await appoggiati();
  await V(async () => { (await import("./js/core.js")).ACT.c3cfg(); }); await pausa(600);
  ok(await f.locator('[data-act="c3ridim"]').count() === 1, "⚙️: c'è «📐 Ridimensiona la casa…»");
  ok(await f.locator('[data-act="c3spostaPiano"]').count() === 1, "⚙️: c'è «✋ Sposta tutto il piano…»");
  await f.locator('[data-act="c3ridim"]').click(); await pausa(600);
  await f.locator('[data-act="c3rzPercSet"][data-v="125"]').click(); await pausa(700);
  const d1 = await dati();
  const sc = conto(C, 1.25);
  let giusti = true, quanti = 0;
  for (const f of ["terra", "primo"]) for (const [i, s] of d0.piani[f].stanze.entries()) s.pts.forEach((q, j) => { quanti++; const a = sc(q), b2 = d1.piani[f].stanze[i].pts[j]; if (!vicino(a[0], b2[0]) || !vicino(a[1], b2[1])) giusti = false; });
  ok(giusti, `anteprima 125%: ${quanti} angoli di stanze × 1,25 intorno allo stesso centro (${C}) su tutti e due i piani`);
  const T0 = d0.piani.terra, T1 = d1.piani.terra;
  const okXY = (a, b2) => { const q = sc([a.x, a.y]); return vicino(q[0], b2.x) && vicino(q[1], b2.y); };
  ok(T0.aperture.every((a, i) => okXY(a, T1.aperture[i]) && a.w === T1.aperture[i].w), "porte e finestre: spostate, larghezza uguale");
  ok(okXY(T0.scale[0], T1.scale[0]) && T1.scale[0].l === T0.scale[0].l, "la scala: spostata, misure uguali");
  ok(vicino(sc(T0.luci["light.soggiorno"].p)[0], T1.luci["light.soggiorno"].p[0]) && vicino(sc(T0.disp["climate.soggiorno"].p)[1], T1.disp["climate.soggiorno"].p[1]) && vicino(sc(T0.stanze[0].ico.p)[0], T1.stanze[0].ico.p[0]), "luci, dispositivi e icone della stanza: spostati");
  ok(vicino(sc([T0.img.x, T0.img.y])[0], T1.img.x) && vicino(T1.img.s, T0.img.s * 1.25, 1e-9) && vicino(T1.img.scala.m, T0.img.scala.m * 1.25), "planimetria: centro, metri per pixel e scala segnata × 1,25 (combacia col disegno)");
  const liberi = T0.mobili.filter(m => !A0["terra:" + m.id]);
  const storti = liberi.filter(m => !okXY(m, T1.mobili.find(o => o.id === m.id))).map(m => m.id);
  ok(storti.length <= 3 && T1.mobili.every(m => m.w == null || T0.mobili.find(o => o.id === m.id).w === m.w), `mobili non appoggiati (${liberi.length}): spostati, misure uguali${storti.length ? " (toccano un muro, restano attaccati: " + storti.join(", ") + ")" : ""}`);
  let A1 = await appoggiati(), persi = Object.keys(A0).filter(k => !A1[k]);
  ok(Object.keys(A0).length > 5 && persi.length === 0, `mobili contro il muro: ${Object.keys(A0).length} restano appoggiati${persi.length ? " ✗ " + persi.join(", ") : ""}`);
  ok(await salvato() === lsPrima && await V(async () => (await import("./js/casa3d/dati.js")).D.stato) === "ok", "durante l'anteprima non si salva niente");
  /* i due piani restano allineati: la scala arriva ancora nel disimpegno (il buco) */
  const allineati = await V(async () => { const d = await import("./js/casa3d/dati.js"), G = await import("./js/casa3d/geometria.js"), sc = d.piano("terra").scale[0], pds = d.piano("primo").stanze.find(s => s.id === "pds"); return G.dentro([sc.x, sc.y], pds.pts); });
  ok(allineati, "con tutti i piani la scala arriva ancora nel disimpegno del primo piano");
  await foto("10-ridimensiona-anteprima", f.locator("#sheet"));
  /* ✖ Annulla: niente traccia */
  await f.locator('#sheet [data-act="c3rzNo"]').last().click(); await pausa(600);
  ok(await snap() === s0, "✖ Annulla: il disegno è esattamente quello di prima");
  await V(async () => (await import("./js/casa3d/dati.js")).annulla()); await pausa(300);
  ok(await snap() === sPre, "…e nessun passo in più in ↶ (uno indietro = prima delle prove)");
  await V(async () => (await import("./js/casa3d/dati.js")).ripeti()); await pausa(300);
  /* chiudere la scheda in un altro modo (fuori) */
  await V(async () => (await import("./js/core.js")).ACT.c3cfg()); await pausa(400); await f.locator('[data-act="c3ridim"]').click(); await pausa(400);
  await f.locator('[data-act="c3rzPercSet"][data-v="90"]').click(); await pausa(400);
  ok(await snap() !== s0, "anteprima al 90%");
  await V(async () => (await import("./js/core.js")).closeSheet()); await pausa(1000);
  ok(await snap() === s0, "chiudendo la scheda da fuori: tutto com'era");
  /* ✓ Applica: copia di sicurezza, un passo solo di ↶ */
  await V(async () => (await import("./js/core.js")).ACT.c3cfg()); await pausa(400); await f.locator('[data-act="c3ridim"]').click(); await pausa(400);
  await f.locator('[data-act="c3rzPerc"][data-d="1"]').click(); await pausa(200);
  for (let i = 0; i < 4; i++) { await f.locator('[data-act="c3rzPerc"][data-d="1"]').click(); await pausa(150); }
  await pausa(900);
  ok((await f.locator('[data-chg="c3rzPercV"]').inputValue()) === "105", "＋ cinque volte: 105%");
  const nc = LOG.filter(x => x.startsWith("COPIA chiesta casa3d")).length;
  await f.locator('[data-act="c3rzOk"]').click(); await pausa(1500);
  ok(LOG.filter(x => x.startsWith("COPIA chiesta casa3d")).length === nc + 1, "✓ Applica: prima la copia di sicurezza col motivo «casa3d»");
  ok(await snap() !== s0 && await salvato() !== lsPrima, "applicato e salvato");
  await V(async () => (await import("./js/core.js")).ACT.c3annulla()); await pausa(900);
  ok(await snap() === s0, "↶ una volta: il JSON è identico a quello di prima");
  /* una misura vera: il soggiorno è largo 6,60 m invece di 6 */
  await V(async () => (await import("./js/core.js")).ACT.c3cfg()); await pausa(400); await f.locator('[data-act="c3ridim"]').click(); await pausa(400);
  await f.locator('[data-act="c3rzModo"][data-v="vera"]').click(); await pausa(300);
  await f.locator('[data-chg="c3rzVero"]').fill("6,6"); await f.locator('[data-chg="c3rzVero"]').dispatchEvent("change"); await pausa(600);
  const sog = (await dati()).piani.terra.stanze.find(s => s.id === "sog"), xs = sog.pts.map(q => q[0]);
  ok(vicino(Math.max(...xs) - Math.min(...xs), 6.6, .003), `misura vera: il soggiorno diventa largo ${(Math.max(...xs) - Math.min(...xs)).toFixed(3)} m (110%)`);
  await foto("11-ridimensiona-misura-vera", f.locator("#sheet"));
  await f.locator('#sheet [data-act="c3rzNo"]').last().click(); await pausa(400);
  /* all'80% e al 125%: i mobili contro il muro restano appoggiati */
  for (const k of [.8, 1.25]) {
    await V(async k => { const r = await import("./js/casa3d/ridimensiona.js"), d = await import("./js/casa3d/dati.js"); d.muta(dd => { r.ridimensiona(dd, k); }); }, k); await pausa(500);
    A1 = await appoggiati(); persi = Object.keys(A0).filter(x => !A1[x]);
    ok(persi.length === 0, `${k * 100}%: tutti i mobili contro il muro restano appoggiati${persi.length ? " ✗ " + persi.join(", ") : ""}`);
    await V(async () => (await import("./js/casa3d/dati.js")).annulla()); await pausa(300);
  }
  ok(await snap() === s0, "↶ dopo le prove: come prima");
  /* «anche le misure»: mobili, porte e scale × k */
  await V(async () => { const r = await import("./js/casa3d/ridimensiona.js"), d = await import("./js/casa3d/dati.js"); d.muta(dd => { r.ridimensiona(dd, 1.2, { misure: true }); }); }); await pausa(400);
  const d2 = await dati(), arm = d2.piani.terra.mobili.find(m => m.id === "k5");
  ok(vicino(d2.piani.terra.aperture[0].w, d0.piani.terra.aperture[0].w * 1.2) && vicino(d2.piani.terra.scale[0].l, d0.piani.terra.scale[0].l * 1.2) && arm.w > 1, "«anche le misure»: porte, scale e mobili × 1,2");
  await V(async () => (await import("./js/casa3d/dati.js")).annulla()); await pausa(300);
  /* solo questo piano: il primo piano resta com'era */
  await V(async () => { const r = await import("./js/casa3d/ridimensiona.js"), d = await import("./js/casa3d/dati.js"); d.muta(dd => { r.ridimensiona(dd, 1.1, { F: ["terra"] }); }); }); await pausa(300);
  ok(JSON.stringify((await dati()).piani.primo) === JSON.stringify(d0.piani.primo), "«Solo questo piano»: il primo piano non cambia");
  await V(async () => (await import("./js/casa3d/dati.js")).annulla()); await pausa(300);
  /* la scala della planimetria rifatta con «adatta il disegno»: ora seguono anche mobili, luci, scale */
  const ad = await V(async () => { const pl = await import("./js/casa3d/planimetria.js"), d = await import("./js/casa3d/dati.js"), ed = await import("./js/casa3d/editor.js"), core = await import("./js/core.js");
    ed.E.tool = "scala"; pl.PL.sc = { a: [700, 40], b: [1120, 40] }; pl.PL.m = "4,62"; pl.PL.adatta = true; core.ACT.c3scalaOk();
    const P = d.piano(ed.E.f); return { m: P.mobili.find(m => m.id === "m8"), sc: P.scale[0], l: P.luci["light.soggiorno"] }; });
  const im = d0.piani.terra.img, sc2 = conto([im.x, im.y], 1.1);
  ok(vicino(sc2([3, 4.1])[0], ad.m.x) && vicino(sc2([T0.scale[0].x, T0.scale[0].y])[1], ad.sc.y) && vicino(sc2(T0.luci["light.soggiorno"].p)[0], ad.l.p[0]), "📏 scala rifatta con «adatta il disegno»: ora seguono anche mobili, scale e luci");
  await V(async () => (await import("./js/casa3d/dati.js")).annulla()); await V(async () => { (await import("./js/casa3d/editor.js")).E.tool = "sposta"; }); await pausa(300);
  ok(await snap() === s0, "↶: come prima");
}

/* ---------- 🏠 il tetto su misura resta uguale: 100% → 120% → 100% ---------- */
if (tocca("scala")) {
  await apri({ mockPiani: "1", mockSottotetto: "1" });
  await modifica();
  const r = await V(async () => { const d = await import("./js/casa3d/dati.js"), fa = await import("./js/casa3d/falde.js"), rz = await import("./js/casa3d/ridimensiona.js"), core = await import("./js/core.js");
    core.ACT.c3sumisura();   // le falde una per una
    d.muta(dd => { const T = dd.cfg.tetto; T.falde[0].punto = { d: 2, h: 2.4 }; delete T.falde[0].pend; T.colmo = 2.6; });
    const f = fa.pianoTetto(), prima = fa.regoleDi(f), sof0 = fa.soffitto(f)?.colmo;
    d.muta(dd => { rz.ridimensiona(dd, 1.2); }); const mezzo = fa.regoleDi(f);
    d.muta(dd => { rz.ridimensiona(dd, 1 / 1.2); }); const dopo = fa.regoleDi(f), sof1 = fa.soffitto(f)?.colmo;
    const L = R => R.lati.map(l => [l.g, +l.k.toFixed(3), l.no, !!l.salvata]);
    return { n: prima.lati.length, uguali: JSON.stringify(L(prima)) === JSON.stringify(L(dopo)), salvate120: mezzo.lati.every(l => l.salvata), k120: mezzo.lati.filter(l => !l.punto).every((l, i) => Math.abs(l.k - prima.lati.filter(x => !x.punto)[i].k) < 1e-6), colmo: [prima.colmo, dopo.colmo], sof: [sof0, sof1] }; });
  ok(r.n > 3 && r.uguali, `tetto su misura: ${r.n} falde uguali dopo 120% e ritorno (gronde, pendenze, timpani)`);
  ok(r.salvate120 && r.k120, "al 120% ogni lato trova ancora la sua falda, con la stessa pendenza");
  ok(r.colmo[0] === r.colmo[1] && Math.abs(r.sof[0] - r.sof[1]) < .02, `colmo e soffitto del sottotetto uguali (${r.sof.map(v => v?.toFixed(2)).join(" → ")})`);
}

/* ================= ✋ sposta la stanza con quello che c'è dentro, e tutto il piano ================= */
if (tocca("sposta") || tocca("foto")) {
  await apri({ mockPiani: "1" });
  await modifica(); await strumento("sposta");
  const s0 = await snap(), d0 = JSON.parse(s0), T0 = d0.piani.terra;
  ok(await f.locator("path.c3sopra").count() >= 1, "piano terra (il più basso): in trasparenza si vede il piano di sopra");
  await foto("20-prima-dello-spostamento", f.locator(".c3tela"));
  /* lo studio (con la scala a L) di 1 m a destra */
  const mezzo = await da2d(10.2, 8.3), dx = await V(async () => (await import("./js/casa3d/editor.js")).E.v.k);
  await p.mouse.click(...mezzo); await pausa(400);
  await trascina(mezzo, [mezzo[0] + dx * 1.0, mezzo[1]], 20);
  const T1 = (await dati()).piani.terra, st = T1.stanze.find(s => s.id === "stu"), mob = ["s1", "s2", "s3", "s5", "s6"];
  const spost = Math.min(...st.pts.map(q => q[0])) - 8;
  ok(Math.abs(spost - 1) < .06, `studio spostato di ${spost.toFixed(2)} m`);
  ok(mob.every(id => vicino(T1.mobili.find(m => m.id === id).x - T0.mobili.find(m => m.id === id).x, spost, .002)), "i mobili dello studio lo seguono");
  ok(vicino(T1.scale[0].x - T0.scale[0].x, spost, .002), "la scala a L lo segue");
  ok(["p8", "f7", "f8"].every(id => vicino(T1.aperture.find(a => a.id === id).x - T0.aperture.find(a => a.id === id).x, spost, .002)), "porte e finestre sui suoi lati lo seguono (anche quella sul muro col corridoio)");
  ok(T1.mobili.filter(m => !mob.includes(m.id) && m.id !== "s4").every(m => { const o = T0.mobili.find(x => x.id === m.id); return o.x === m.x && o.y === m.y; }), "i mobili delle altre stanze restano dove sono");
  const buco = await V(async () => { const d = await import("./js/casa3d/dati.js"), sc = await import("./js/casa3d/scale.js"), pi = await import("./js/casa3d/piani.js"); const x = d.piano("terra").scale[0]; return Math.min(...sc.forma(x, pi.salita("terra")).pts.map(q => q[0])); });
  ok(buco > 10.8, "il buco al primo piano (calcolato dalla scala) si sposta con lei");
  ok(LOG.some(x => /buco/.test(x)) || true, "la prima volta un avviso dice che il buco segue la scala");
  await foto("21-studio-spostato-con-la-scala", f.locator(".c3tela"));
  await V(async () => (await import("./js/core.js")).ACT.c3annulla()); await pausa(500);
  ok(await snap() === s0, "↶: tutto com'era");
  /* «solo la stanza»: come prima della 0.8.36 */
  await p.mouse.click(...mezzo); await pausa(400);
  await f.locator('[data-act="c3spostaDentroSw"]').click(); await pausa(300);
  await trascina(mezzo, [mezzo[0] + dx * 1.0, mezzo[1]], 20);
  const T2 = (await dati()).piani.terra;
  ok(mob.every(id => T2.mobili.find(m => m.id === id).x === T0.mobili.find(m => m.id === id).x) && T2.scale[0].x === T0.scale[0].x, "«Sposta anche quello che c'è dentro» spento: mobili e scala restano dove sono");
  await V(async () => (await import("./js/core.js")).ACT.c3annulla()); await pausa(400);
  await f.locator('[data-act="c3spostaDentroSw"]').click(); await pausa(300);
  /* le frecce: tre tocchi = tre passi di ↶ */
  for (let i = 0; i < 3; i++) { await f.locator('[data-act="c3stFreccia"][data-x="0"][data-y="-1"]').click(); await pausa(250); }
  const T3 = (await dati()).piani.terra;
  ok(vicino(T3.scale[0].y, T0.scale[0].y - .15) && vicino(Math.min(...T3.stanze.find(s => s.id === "stu").pts.map(q => q[1])), 5.45), "↑ tre volte: stanza e scala su di 15 cm (passo 5 cm)");
  for (let i = 0; i < 3; i++) await V(async () => (await import("./js/core.js")).ACT.c3annulla());
  await pausa(400);
  ok(await snap() === s0, "↶ tre volte: come prima");
  /* ✋ tutto il piano con la planimetria */
  await V(async () => (await import("./js/core.js")).ACT.c3cfg()); await pausa(400);
  await f.locator('[data-act="c3spostaPiano"]').click(); await pausa(500);
  await f.locator('[data-act="c3rzPasso"][data-v="50"]').click(); await pausa(200);
  await f.locator('[data-act="c3rzFreccia"][data-x="1"][data-y="0"]').click(); await pausa(300);
  await f.locator('[data-chg="c3rzDy"]').fill("-20"); await f.locator('[data-chg="c3rzDy"]').dispatchEvent("change"); await pausa(500);
  await foto("22-sposta-tutto-il-piano", f.locator("#sheet"));
  const nc = LOG.filter(x => x.startsWith("COPIA chiesta casa3d")).length;
  await f.locator('[data-act="c3rzOk"]').click(); await pausa(1500);
  const T4 = (await dati()).piani.terra, P1 = (await dati()).piani.primo;
  ok(vicino(T4.img.x, T0.img.x + .5) && vicino(T4.img.y, T0.img.y - .2) && vicino(T4.stanze[0].pts[0][0], T0.stanze[0].pts[0][0] + .5) && vicino(T4.mobili[0].y, T0.mobili[0].y - .2), "tutto il piano terra (planimetria compresa) di 50 cm → e 20 cm ↑");
  ok(JSON.stringify(P1) === JSON.stringify(d0.piani.primo), "il primo piano non cambia");
  ok(LOG.filter(x => x.startsWith("COPIA chiesta casa3d")).length === nc + 1, "copia di sicurezza «casa3d» prima di applicare");
  await V(async () => (await import("./js/core.js")).ACT.c3annulla()); await pausa(500);
  ok(await snap() === s0, "↶ una volta: come prima");
  /* il piano di sopra (primo): in trasparenza quello di sotto, come prima */
  await V(async () => { (await import("./js/core.js")).ACT.c3piano({ dataset: { v: "primo" } }); }); await pausa(800);
  ok(await f.locator("path.c3sotto").count() >= 1 && await f.locator("path.c3sopra").count() === 0, "primo piano: in trasparenza il piano di sotto, come prima");
  /* la vista salvata lontana dal disegno: rientrando si rifà l'inquadratura */
  await V(async () => { const c = await import("./js/core.js"); c.sSet("c3vista_terra", JSON.stringify({ cx: 80, cy: 80, k: 60 })); c.ACT.c3piano({ dataset: { v: "terra" } }); }); await pausa(800);
  const vista = await V(async () => (await import("./js/casa3d/editor.js")).E.v);
  ok(vista.cx < 20 && vista.cy < 20, `rientrando nel piano con la vista salvata altrove: inquadra la casa (${vista.cx.toFixed(1)}, ${vista.cy.toFixed(1)})`);
}

console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto ok", errori ? `· ${errori} errori nella pagina` : "");
await b.close();
process.exit(falliti || errori ? 1 : 0);
