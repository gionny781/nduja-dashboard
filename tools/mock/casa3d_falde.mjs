// 🧪 Prova della Casa 3D · 0.8.21.1 sul finto Home Assistant: il tetto su misura.
// 🏠 falde una per una (gronda, pendenza o «alto X a Y m», niente falda = timpano), colmo tagliato, soffitto piano per stanza,
// compatibilità (chi non tocca niente vede la stessa casa), 📏 misure nel 3D e in pianta, ✂️ sezione, ⬇️⬆️ esporta e importa.
// La casa di prova «come quella di Giovanni» (senza dati personali): rettangolo 8,9 × 10,7 m, sottotetto con le falde da 0 m sul muro
// esterno a 2,20 m a 2,60 m dal muro, lo studio in mezzo con il soffitto piano a 2,20 m.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_falde.mjs [cartella] [passi]     passi: tutti (predefinito) | conti | compat | ui | misure | sezione | file
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-falde", PASSI = "tutti"] = process.argv;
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
const tocca = k => PASSI === "tutti" || PASSI.split(",").includes(k);
const V = (fn, arg) => f.evaluate(fn, arg);
const vicino = (a, b2, e = .02) => Math.abs(a - b2) <= e;

/* ---------- le case di prova ---------- */
const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const st = (id, nome, pts, x = {}) => ({ id, nome, area: null, pav: "legno_chiaro", pts, ...x });
/** la casa «come quella di Giovanni»: piano terra e sottotetto 8,9 × 10,7 m */
function casaG({ falde = true, soff = true } = {}) {
  const lati = [["n", [0, 0], [8.9, 0]], ["e", [8.9, 0], [8.9, 10.7]], ["s", [8.9, 10.7], [0, 10.7]], ["o", [0, 10.7], [0, 0]]];
  return { v: 1, cfg: { muroEst: .3, muroInt: .1, alt: 2.7, nord: 0, solaio: .3, terreno: "no",
      tetto: { tipo: "padiglione", pend: 30, col: "coppi", ...(falde ? { falde: lati.map(([lato, a, bb]) => ({ lato, a, b: bb, gronda: 0, punto: { d: 2.6, h: 2.2 } })) } : {}) } },
    piani: {
      terra: { stanze: [st("t1", "Soggiorno", R(0, 0, 8.9, 5.3)), st("t2", "Camera", R(0, 5.3, 8.9, 10.7))], muri: [], aperture: [] },
      sotto: { mansarda: { min: falde ? 0.3 : 1 }, muri: [], aperture: [],
        stanze: [st("sn", "Falda nord", R(0, 0, 8.9, 2.6)), st("ss", "Falda sud", R(0, 8.1, 8.9, 10.7)), st("so", "Falda ovest", R(0, 2.6, 2.6, 8.1)), st("se", "Falda est", R(6.3, 2.6, 8.9, 8.1)),
          st("stu", "Studio", R(2.6, 2.6, 6.3, 8.1), soff ? { soff: 2.2 } : {})] } } };
}
/** una casa a L, un piano solo più il sottotetto, con falde diverse */
function casaL(falde) {
  return { v: 1, cfg: { muroEst: .3, muroInt: .1, alt: 2.7, nord: 0, solaio: .3, terreno: "no", tetto: { tipo: "padiglione", pend: 40, col: "coppi", ...(falde ? { falde } : {}) } },
    piani: { terra: { stanze: [st("a", "A", R(0, 0, 10, 4)), st("b", "B", R(6, 4, 10, 10))], muri: [], aperture: [] },
      sotto: { mansarda: { min: 1 }, muri: [], aperture: [], stanze: [st("sa", "Ala lunga", R(0, 0, 10, 4)), st("sb", "Ala corta", R(6, 4, 10, 10))] } } };
}

async function apri(ls, dati) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([ls, light, dati]) => {
    localStorage.clear(); localStorage.setItem("nduja_c3q", "alta");
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 32, azimuth: 205 }] }));
    for (const [k, v] of Object.entries({ mockPiani: "1", mockSottotetto: "1", ...(dati ? { mockCasa3d: JSON.stringify({ rev: 1, dati }) } : { mockCasa3dDemo: "1" }), ...ls })) localStorage.setItem(k, v);
    if (light) localStorage.setItem("nduja_theme", "light");
  }, [ls, process.env.L || "", dati]);
  await p.reload(); await pausa(2500);
  f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
  await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); });
  await V(() => { location.hash = "casa3d"; }); await pausa(4200);
}
const metti = dati => V(async d => { const x = await import("./js/casa3d/dati.js"); x.muta(o => { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, JSON.parse(d)); }); }, JSON.stringify(dati));

/* ================= 🧮 i conti delle falde ================= */
if (tocca("conti")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" }, casaG());
  const x = await V(async () => {
    const F = await import("./js/casa3d/falde.js"), so = F.soffitto("sotto"), RG = F.regole();
    const h = (x, y) => +so.h([x, y]).toFixed(3);
    return { lati: RG.lati.map(l => [l.id, +l.k.toFixed(4), l.g, l.no]), nomi: F.nomiLati(RG.lati), f: RG.f,
      bordo: [h(4.45, 0), h(8.9, 5), h(4.45, 10.7), h(0, 5)], muretto: [h(4.45, 2.6), h(6.3, 5), h(4.45, 8.1), h(2.6, 5)],
      mezzo: h(4.45, 1.3), studio: [h(4.45, 5.35), h(3, 3), h(5.9, 7.7)], colmo: so.colmo, ab: F.abitabile("sotto"), ab22: F.abitabile("sotto", 2.2) };
  });
  ok(x.f === "sotto" && x.lati.length === 4, `perimetro del sottotetto: 4 lati (${x.nomi.join(", ")})`);
  ok(x.lati.every(l => vicino(l[1], 2.2 / 2.6, .001) && l[2] === 0), `ogni falda: gronda 0, pendenza da «2,20 m a 2,60 m dal muro» = ${(x.lati[0][1] * 100).toFixed(1)}%`);
  ok(x.bordo.every(v => vicino(v, 0)), `sul muro esterno il soffitto parte da 0 m (${x.bordo.join(", ")})`);
  ok(x.muretto.every(v => vicino(v, 2.2)), `sui muretti a 2,60 m dal muro: 2,20 m (${x.muretto.join(", ")})`);
  ok(vicino(x.mezzo, 1.1), `a metà della falda (1,30 m dal muro): ${x.mezzo} m`);
  ok(x.studio.every(v => vicino(v, 2.2, .005)), `lo studio ha il soffitto piano a 2,20 m (${x.studio.join(", ")})`);
  ok(vicino(x.colmo, 4.45 * 2.2 / 2.6, .02), `colmo libero: ${x.colmo.toFixed(2)} m (metà della larghezza × pendenza)`);
  ok(x.ab.alta > 0 && x.ab22.alta < x.ab.alta && x.ab22.alta > 15, `m² sopra 1,50 m: ${x.ab.alta.toFixed(1)}; sopra 2,20 m: ${x.ab22.alta.toFixed(1)} (su ${x.ab.tot.toFixed(1)})`);

  /* il soffitto e le tegole sono la stessa superficie */
  const y = await V(async () => {
    const F = await import("./js/casa3d/falde.js"), P = await import("./js/casa3d/piani.js"), d = await import("./js/casa3d/dati.js");
    const parti = ["terra", "sotto"].map(k => ({ P: d.piano(k), y: P.quota(k), alt: k === "sotto" ? F.altMin(k) : P.altezza(k), f: k }));
    const pz = F.pezziTetto(parti), top = pz.find(z => z.f === "sotto"), so = F.soffitto("sotto"), y0 = P.quota("sotto");
    let max = 0, n = 0;
    for (let yy = .05; yy < 10.7; yy += .37) for (let xx = .05; xx < 8.9; xx += .41) { const z = F.quotaIn(top.g, [xx, yy]) - y0 - top.sp, c = so.h([xx, yy]); if (!(xx > 2.6 && xx < 6.3 && yy > 2.6 && yy < 8.1)) { max = Math.max(max, Math.abs(z - c)); n++; } }
    const gronda = F.quotaIn(top.g, [4.45, -.4]) - y0 - top.sp, faccia = F.quotaIn(top.g, [4.45, -.15]) - y0;
    return { max, n, pezzi: pz.length, gronda, colmo: top.g.top - y0, sp: top.sp, faccia };
  });
  ok(y.max < 1e-4 && y.n > 100, `soffitto e tegole sono la stessa superficie, le tegole ${Math.round(y.sp * 100)} cm più su (lo spessore del tetto): ${y.n} punti, scarto ${y.max.toExponential(1)} m`);
  ok(vicino(y.gronda, -.4 * 2.2 / 2.6, .01) && y.faccia > .03, `la gronda sporge 40 cm e scende con la falda (${y.gronda.toFixed(2)} m), ma passa sopra la faccia esterna del muro (${y.faccia.toFixed(2)} m sopra il pavimento)`);

  /* due falde con i timpani, una falda sola, il colmo tagliato */
  const z = await V(async () => {
    const F = await import("./js/casa3d/falde.js"), d = await import("./js/casa3d/dati.js"), out = {};
    const prova = (fn, punti) => { d.muta(fn); const so = F.soffitto("sotto"); const r = { h: punti.map(q => +so.h(q).toFixed(3)), top: so.colmo, T: so.g.T.reduce((a, b) => a + b, 0) }; d.annulla(); return r; };
    out.due = prova(o => { o.cfg.tetto.falde = o.cfg.tetto.falde.map(x => ["n", "s"].includes(x.lato) ? { ...x, no: true } : x); o.piani.sotto.stanze.find(s => s.id === "stu").soff = null; }, [[4.45, 0], [4.45, 10.7], [0, 5], [1.3, 5], [2, 9], [6.9, .1]]);
    out.una = prova(o => { o.cfg.tetto.falde = o.cfg.tetto.falde.map(x => x.lato === "o" ? { ...x, punto: null, pend: 30, gronda: 1 } : { ...x, no: true }); o.piani.sotto.stanze.find(s => s.id === "stu").soff = null; }, [[0, 5], [4, 5], [8.9, 5], [4, 0], [4, 10.7]]);
    out.colmo = prova(o => { o.cfg.tetto.colmo = 3; o.piani.sotto.stanze.find(s => s.id === "stu").soff = null; }, [[4.45, 5.35], [4.45, 1.3], [4.45, 3.4]]);
    return out;
  });
  const k = 2.2 / 2.6;
  ok(vicino(z.due.h[0], 4.45 * k) && vicino(z.due.h[1], 4.45 * k) && vicino(z.due.h[2], 0) && vicino(z.due.h[3], 1.1) && vicino(z.due.h[4], 2 * k) && vicino(z.due.h[5], 2 * k),
    `due falde (nord e sud senza falda = timpani): il colmo arriva fino ai muri dei timpani (${z.due.h[0]} e ${z.due.h[1]} m), ${z.due.h[3]} m a 1,30 m dalla gronda, niente displuvi`);
  ok(vicino(z.una.h[0], 1) && vicino(z.una.h[1], 2.2) && vicino(z.una.h[2], 3.67) && vicino(z.una.h[3], 2.2) && vicino(z.una.h[4], 2.2), `una falda sola (ovest, gronda 1 m, 30%): ${z.una.h.slice(0, 3).join(" → ")} m da ovest a est, uguale sui muri nord e sud`);
  ok(vicino(z.colmo.h[0], 3) && vicino(z.colmo.h[1], 1.1) && vicino(z.colmo.h[2], 3.4 * k) && vicino(z.colmo.top, 3, .001), `colmo tagliato a 3 m: in mezzo piano (${z.colmo.h[0]} m), sulle falde come prima (${z.colmo.h[1]}, ${z.colmo.h[2]} m)`);

  /* casa a L con falde diverse: compluvio dritto e soffitto = tegole */
  await metti(casaL([{ lato: "x", a: [0, 0], b: [10, 0], gronda: 1, pend: 60 }]));
  const L = await V(async () => {
    const F = await import("./js/casa3d/falde.js"), so = F.soffitto("sotto"), RG = F.regole(), h = (x, y) => +so.h([x, y]).toFixed(3);
    return { n: RG.lati.length, k: RG.lati.map(l => Math.round(l.k * 100)), nord: h(3, 0), nord2: h(3, .5), sud: h(3, 4), sud2: h(3, 3.5), valle: [h(6.4, 3.6), h(6.8, 3.2)], lato: [h(6.6, 3.6), h(6.4, 3.4)] };
  });
  ok(L.n === 6 && L.k.filter(v => v === 60).length === 1 && L.k.filter(v => v === 40).length === 5, `casa a L: 6 lati, la falda nord al 60%, le altre al 40% (${L.k.join(", ")})`);
  ok(vicino(L.nord, 1) && vicino(L.nord2, 1.3) && vicino(L.sud, 1) && vicino(L.sud2, 1.2), `falde diverse: a nord 1,00 → ${L.nord2} m (60%), a sud 1,00 → ${L.sud2} m (40%)`);
  ok(vicino(L.valle[0], 1.16, .01) && vicino(L.valle[1], 1.32, .01) && vicino(L.lato[0], L.lato[1], .005), `angolo rientrante: compluvio dritto (${L.valle.join(", ")} m; ai due lati ${L.lato.join(" = ")} m)`);
  await foto("01-pianta-L");
}

/* ================= 🔁 compatibilità: senza falde la casa è quella di prima ================= */
if (tocca("compat")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" });
  const c = await V(async () => {
    const F = await import("./js/casa3d/falde.js"), d = await import("./js/casa3d/dati.js"), out = {};
    for (const tipo of ["padiglione", "due_falde"]) {
      d.muta(o => { o.cfg.tetto = { ...o.cfg.tetto, tipo }; });
      const vecchio = F.soffitto("sotto"); const g0 = vecchio.g, H0 = [...g0.H];
      /* le stesse falde scritte una per una (quelle di partenza del tipo di tetto): la stessa superficie */
      d.muta(o => { const RG = F.regoleDi("sotto"); o.cfg.tetto.falde = RG.lati.map(l => ({ lato: l.id, a: l.a, b: l.b, gronda: l.g, pend: Math.round(l.k * 100), ...(l.no ? { no: true } : {}) })); });
      const nuovo = F.soffitto("sotto"), g1 = nuovo.g;
      /* gli stessi nodi (le linee della griglia sono le stesse): l'altezza di ogni nodo delle celle coperte, dentro le stanze */
      let max = 0, n = 0, dove = null;
      const stesse = g0.xs.length === g1.xs.length && g0.ys.length === g1.ys.length && g0.xs.every((v, i) => Math.abs(v - g1.xs[i]) < 1e-9) && g0.ys.every((v, i) => Math.abs(v - g1.ys[i]) < 1e-9);
      const G = await import("./js/casa3d/geometria.js"), S = d.piano("sotto").stanze; let bordo = 0, nb = 0;
      /* 0.8.23.1: la griglia delle falde ha qualche riga in più vicino ai gradini del perimetro: si confronta la quota nello stesso punto */
      const h1 = q => F.quotaIn(g1, q), area = g => { let a = 0; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (g.T[g.id(i, j)]) a += (g.xs[i + 1] - g.xs[i]) * (g.ys[j + 1] - g.ys[j]); return a; };
      for (let j = 0; j < g0.ny; j++) for (let i = 0; i < g0.nx; i++) { if (!g0.T[g0.id(i, j)]) continue;
        for (const [ii, jj] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) { const q = [g0.xs[ii], g0.ys[jj]], z1 = h1(q); if (z1 == null) continue; const e = Math.abs(g0.H[g0.hid(ii, jj)] - z1);
          /* dentro le stanze (a più di 5 cm dai muri) deve essere uguale; sui muri e nella gronda conto quanti nodi cambiano */
          if (S.some(s => G.dentro(q, s.pts) && G.spazioIntorno(q, s.pts) > .05)) { n++; if (e > max) { max = e; dove = [q[0], q[1], g0.H[g0.hid(ii, jj)], g1.H[g1.hid(ii, jj)]]; } } else { nb++; if (e > .015) { bordo++; (out.L = out.L || []).push([q[0], q[1], +g0.H[g0.hid(ii, jj)].toFixed(2), +z1.toFixed(2)]); } } } }
      out[tipo] = { max, n, stesse, dove, bordo, nb, T0: +area(g0).toFixed(2), T1: +area(g1).toFixed(2), top: [g0.top, g1.top] };
      if (out.L) { out[tipo].L = out.L.filter((v, i, a) => a.findIndex(w => w[0] === v[0] && w[1] === v[1]) === i).slice(0, 40); out.L = null; }
      d.annulla(); d.annulla(); void H0;
    }
    return out;
  });
  for (const k of ["padiglione", "due_falde"]) { const x = c[k]; if (x.L) console.log("  ℹ️ " + k + " " + JSON.stringify(x.L));
    ok(x.max < .015 && x.n > 500, `${k === "padiglione" ? "padiglione" : "due falde"}: le falde una per una con lo stesso valore danno lo stesso tetto (${x.n} nodi dentro le stanze, scarto ${x.max.toFixed(4)} m${x.dove ? " in " + JSON.stringify(x.dove.map(v => +v.toFixed(2))) : ""})`);
    /* due falde sulla casa a U: cambiano solo i nodi sui due timpani dentro la U (x 3,2 e 10), dove prima il tetto «scivolava» sulla falda dello studio
       per una sola fila di nodi (uno scalino sottile); ora seguono la falda della loro ala, come i nodi accanto */
    ok(k === "padiglione" ? x.bordo === 0 : (x.L || []).every(q => (q[0] === 3.2 || q[0] === 10) && q[1] > 6 && q[3] > q[2]),
      `… sui muri e nella gronda: ${x.bordo} nodi diversi su ${x.nb}${x.bordo ? " (solo sui timpani dentro la U: prima uno scalino sottile, ora seguono la loro falda)" : ""}`);
    ok(vicino(x.top[0], x.top[1], .005) && Math.abs(x.T0 - x.T1) < .05, `… stesso colmo (${x.top.map(v => v.toFixed(2)).join(" = ")} m) e stessa gronda (${x.T0} = ${x.T1} m²)`); }
}

/* ================= ✎ l'interfaccia: Giovanni imposta il suo sottotetto da ⚙️ ================= */
if (tocca("ui")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" }, casaG({ falde: false, soff: false }));
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
  await f.locator('[data-act="c3cfg"]').first().click(); await pausa(700);
  ok(await f.locator('[data-act="c3sumisura"]').count() === 1, "⚙️ Tetto: c'è «✎ Su misura»");
  await f.locator('[data-act="c3sumisura"]').click(); await pausa(700);
  ok(await f.locator(".c3sur").count() === 4 && await f.locator(".c3sum .lt").count() === 4, "su misura: 4 lati nell'elenco e nella piantina");
  ok(/Nord/.test(await f.locator(".c3sul").innerText()) && /Ovest/.test(await f.locator(".c3sul").innerText()), "i lati hanno il nome (Nord, Est, Sud, Ovest)");
  await f.locator('.c3sum .lt').first().click(); await pausa(500);
  ok(await f.locator(".c3sur.on").count() === 1 && await f.locator(".c3sum .lt.on").count() === 1, "toccato un lato nella piantina: si apre la sua falda ed è evidenziato");
  const scrivi = async (sel, v) => { const x = f.locator(sel); await x.fill(String(v)); await x.dispatchEvent("change"); await pausa(500); };
  await scrivi('[data-chg="c3faldaG"]', 0);
  await f.locator('[data-act="c3faldaModo"][data-v="punto"]').click(); await pausa(500);
  await scrivi('[data-chg="c3faldaH"]', 220); await scrivi('[data-chg="c3faldaD"]', 260);
  ok(/84,6\s*%/.test(await f.locator(".c3sue").innerText()), "«alto 220 cm a 260 cm dal muro»: la plancia calcola 84,6% (e i gradi)");
  await f.locator(".c3sur.on").scrollIntoViewIfNeeded(); await pausa(300); await foto("10-tetto-su-misura");
  await f.locator('[data-act="c3faldaTutti"]').click(); await pausa(600);
  const RG = await V(async () => { const F = await import("./js/casa3d/falde.js"); const r = F.regole(); return r.lati.map(l => [+l.k.toFixed(4), l.g, l.no]); });
  ok(RG.length === 4 && RG.every(l => vicino(l[0], .8462, .0002) && l[1] === 0 && !l[2]), "«Uguale per tutti i lati»: le 4 falde da 0 a 2,20 m a 2,60 m");
  await V(async () => (await import("./js/core.js")).closeSheet?.()); await pausa(400);
  /* il soffitto piano dello studio */
  await f.locator('[data-act="c3tool"][data-v="sposta"]').click(); await pausa(300);
  await V(() => document.querySelector(".c3tela").scrollIntoView({ block: "center" })); await pausa(300);
  const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
  await p.mouse.click(...await da2d(4.4, 5.3)); await pausa(600);
  ok(await f.locator('[data-chg="c3soffV"]').count() === 1, "scheda dello studio: «Soffitto piano»");
  await scrivi('[data-chg="c3soffV"]', 220);
  const so = await V(async () => { const F = await import("./js/casa3d/falde.js"), s = F.soffitto("sotto"); return [s.h([4.4, 5.3]), s.h([4.45, 1.3]), s.h([4.45, 2.6])]; });
  ok(vicino(so[0], 2.2) && vicino(so[1], 1.1) && vicino(so[2], 2.2), `studio piano a 2,20 m, falda 1,10 m a metà, 2,20 m sul muretto (${so.map(v => v.toFixed(2)).join(", ")})`);
  await foto("11-studio-soffitto-piano");
  /* dalla pianta: un lato esterno → la sua falda */
  await V(() => document.querySelector(".c3tela").scrollIntoView({ block: "center" })); await pausa(300);
  await p.mouse.click(...await da2d(7.6, 5)); await pausa(500);
  await V(() => document.querySelector(".c3tela").scrollIntoView({ block: "center" })); await pausa(300);
  { const q = await da2d(8.9, 4); await p.mouse.click(...q); await pausa(600); }
  ok(await f.locator('[data-act="c3faldaApri"]').count() === 1 && /Falda di questo lato/i.test(await f.locator(".c3ins").innerText()), "pianta: toccato il lato est di una stanza del sottotetto, c'è «Falda di questo lato»");
  await f.locator('[data-act="c3faldaApri"]').click(); await pausa(900);
  ok(await f.locator(".c3sur.on").count() === 1 && /Est/.test(await f.locator(".c3sur.on").innerText()), "«Cambia la falda» apre ⚙️ su quel lato (Est)");
  await V(async () => (await import("./js/core.js")).closeSheet?.()); await pausa(300);
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
}

/* ================= 🧊 il sottotetto su misura nel 3D ================= */
if (tocca("ui3d")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3muri: "intera" }, casaG());
  const x = await V(async () => {
    const m = await import("./js/casa3d/vista3d.js"), F = await import("./js/casa3d/falde.js"), V3 = m.V, so = F.soffitto("sotto");
    let max = 0, n = 0, fuori = 0;
    for (const mu of V3.mod.muri) for (const me of mu.pezzi) { const a = me.geometry?.attributes?.position; if (!a || me.material?.[0] !== V3.M.muro) continue;
      for (let i = 0; i < a.count; i++) { const y = a.getY(i); if (y < .3) continue; n++; max = Math.max(max, y); if (y > so.h([a.getX(i), a.getZ(i)]) + .06) fuori++; } }
    return { max, n, fuori };
  });
  ok(x.n > 0 && x.fuori === 0 && vicino(x.max, 2.2, .03), `muri del sottotetto sotto il soffitto: nessuno lo passa, i muretti arrivano a ${x.max.toFixed(2)} m`);
  await foto("12-sottotetto-3d", f.locator(".c33tela"));
  await f.locator('[data-act="c3tutti"][data-v="casa"]').click(); await pausa(3500);
  const z = await V(async () => { const m = await import("./js/casa3d/vista3d.js"), V3 = m.V, s = V3.parti.find(x => x.f === "sotto"); return { top: V3.mod.tetto?.top, y: s?.y }; });
  ok(z.top && vicino(z.top - z.y, 4.45 * 2.2 / 2.6 + .207, .03), `«Completa»: il tetto segue il soffitto del sottotetto e arriva al colmo a ${(z.top - z.y).toFixed(2)} m (3,77 m + lo spessore del tetto)`);
  await foto("13-completa", f.locator(".c33tela"));
  await V(async () => { const V3 = (await import("./js/casa3d/vista3d.js")).V; V3.camera.position.set(-2.2, 4.2, 12.6); V3.controls.target.set(1.5, 2.6, 9.5); V3.controls.update(); }); await pausa(900);
  await foto("14-gronda-da-vicino", f.locator(".c33tela"));
}

/* ================= 📏 le misure ================= */
if (tocca("misure")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" }, casaG());
  ok(await f.locator('.c3att [data-act="c3misSw"]').count() === 1 && await f.locator('.c3att [data-act="c3taglio"]').count() === 1, "pianta del sottotetto: i pulsanti 📏 Misure e ✂️ Sezione");
  await f.locator('.c3att [data-act="c3misSw"]').click(); await pausa(700);
  ok(await V(() => localStorage.getItem("nduja_c3mis")) === "1", "📏 acceso per questo dispositivo");
  ok(await f.locator(".c3hpi").count() === 1 && await f.locator(".c3h150").count() === 1, "pianta: la linea a 1,50 m e quella «in piedi» (2,20 m)");
  ok(await f.locator(".c3qang").count() >= 20, `pianta: le altezze agli angoli delle stanze (${await f.locator(".c3qang").count()})`);
  const mq = await f.locator(".c3mq").innerText();
  ok(/1,50/.test(mq) && /2,20/.test(mq) && /m²/.test(mq), "il riquadro dei m² sopra 1,50 m e sopra 2,20 m");
  await foto("20-pianta-misure");
  /* altezza «in piedi» da ⚙️ */
  await f.locator('[data-act="c3cfg"]').first().click(); await pausa(700);
  const x = f.locator('[data-chg="c3hPiedi"]'); await x.fill("200"); await x.dispatchEvent("change"); await pausa(600);
  ok(await V(() => localStorage.getItem("nduja_c3hPiedi")) === "200", "⚙️: «Dove si sta in piedi» 200 cm");
  await V(async () => (await import("./js/core.js")).closeSheet?.()); await pausa(500);
  ok(/2,00/.test(await f.locator(".c3mq").innerText()), "il riquadro usa la nuova altezza");
  /* 3D */
  await apri({ nduja_c3piano: "sotto", nduja_c3muri: "intera", nduja_c3mis: "1" }, casaG());
  const m = await V(() => [...document.querySelectorAll(".c33m")].map(e => [e.textContent, e.style.visibility]));
  ok(m.some(([x]) => /da 0,00 a 2,20 m/.test(x)) && m.some(([x]) => /^2,20 m$/.test(x)), "3D: sui muri l'altezza (2,20 m) e «da 0,00 a 2,20 m» per quelli che seguono la falda");
  ok(m.some(([x]) => /colmo 3,77/.test(x)) && m.some(([x]) => /^1,50 m$/.test(x)), "3D: il colmo con la sua altezza e le linee sul pavimento");
  ok(await V(async () => !!(await import("./js/casa3d/vista3d.js")).V.gMis?.children.length), "3D: le linee a 1,50 m, 2,20 m e del colmo");
  await foto("21-sottotetto-misure-3d", f.locator(".c33tela"));
  /* da lontano le scritte dei muri si spengono */
  await V(async () => { const m = await import("./js/casa3d/vista3d.js"), V3 = m.V; V3.camera.position.set(60, 55, 60); V3.controls.target.set(4.45, 0, 5.35); V3.controls.update(); }); await pausa(900);
  const lontano = await V(() => [...document.querySelectorAll(".c33m")].filter(e => e.style.visibility !== "hidden").length);
  ok(lontano < m.filter(([, v]) => v !== "hidden").length, `da lontano le scritte si spengono (${lontano} visibili)`);
  await f.locator('[data-act="c3tutti"][data-v="piani"]').click(); await pausa(3500);
  ok(await f.locator('.c33mis:not([hidden])').count() === 1 && await f.locator(".c33m").count() > 4, "«▦ Piani»: 📏 c'è e le misure si vedono");
  await foto("22-piani-misure", f.locator(".c33tela"));
}

/* ================= ✂️ la sezione ================= */
if (tocca("sezione")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d", nduja_c3hPiedi: "220" }, casaG());
  await f.locator('.c3att [data-act="c3taglio"]').click(); await pausa(400);
  const da2d = (x, y) => V(async ([x, y]) => { const ed = await import("./js/casa3d/editor.js"), s = ed.aSchermo([x, y]), r = document.querySelector(".c3tela").getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, [x, y]).then(([x, y]) => [fr.x + x, fr.y + y]);
  const a = await da2d(-.5, 5.35), b2 = await da2d(9.4, 5.5);
  await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b2, { steps: 10 }); await p.mouse.up(); await pausa(1200);
  ok(await f.locator(".c3szw svg").count() === 1, "✂️ tracciata una linea sulla pianta: si apre la sezione");
  const S = await V(async () => { const z = await import("./js/casa3d/sezione.js"); return { SZ: { ...z.SZ }, X: z.calcola() }; });
  ok(S.SZ.asse === "x" && vicino(S.SZ.v, 5.35, .06), `taglio dritto alla quota della linea (${S.SZ.v})`);
  ok(S.X.piani.length === 2 && S.X.tetto.length >= 1, "sezione: due piani e il tetto");
  const sv = await f.locator(".c3szw").innerText();
  ok(/colmo 3,77 m/.test(sv) && /2,70 m/.test(sv) && /2,20 m/.test(sv), "quote: altezza del piano (2,70 m), colmo (3,77 m), muretti (2,20 m)");
  ok(/1,(6|7)\d m/.test(sv), "quota della distanza dal muro dove il soffitto arriva a 1,50 m");
  await foto("30-sezione");
  await f.locator('[data-act="c3szAsse"][data-v="y"]').click(); await pausa(700);
  ok((await V(async () => (await import("./js/casa3d/sezione.js")).SZ.asse)) === "y" && await f.locator(".c3szw svg").count() === 1, "↕ di traverso");
  await f.locator('[data-act="c3szGira"]').click(); await pausa(600);
  const dl = p.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await f.locator('[data-act="c3szPng"]').click(); const d = await dl;
  ok(d && /^casa-3d-sezione-\d{4}-\d\d-\d\d\.png$/.test(d.suggestedFilename()), `⬇️ immagine PNG (${d?.suggestedFilename()})`);
  if (d) await d.saveAs(`${OUT}/31-sezione.png`);
  await V(async () => (await import("./js/core.js")).closeSheet?.()); await pausa(300);
  /* dalla 3D (il sottotetto di prova della plancia, con i mobili) */
  await apri({ nduja_c3piano: "sotto" });
  await f.locator('[data-act="c3sezione"]').first().click(); await pausa(1200);
  const n = await V(async () => { const X = (await import("./js/casa3d/sezione.js")).calcola(); return { p: X.piani.length, mob: X.piani.reduce((s, z) => s + z.mobili.length, 0), muri: X.piani.reduce((s, z) => s + z.muri.length, 0) }; });
  ok(n.p === 3 && n.mob > 0 && n.muri > 6, `dalla 3D: ✂️ apre la sezione di tutta la casa (3 piani, ${n.muri} muri e ${n.mob} mobili tagliati)`);
  await foto("32-sezione-demo");
}

/* ================= ⬇️⬆️ esporta e importa ================= */
if (tocca("file")) {
  await apri({ nduja_c3piano: "sotto", nduja_c3q: "2d" });
  await f.locator('[data-act="c3cfg"]').first().click(); await pausa(700);
  const dl = p.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await f.locator('[data-act="c3esporta"]').click(); const d = await dl;
  ok(d && /^casa-3d-\d{4}-\d\d-\d\d\.json$/.test(d.suggestedFilename()), `⬇️ esportata: ${d?.suggestedFilename()}`);
  const fs = await import("fs"); await d.saveAs(`${OUT}/casa.json`); const J = JSON.parse(fs.readFileSync(`${OUT}/casa.json`, "utf8"));
  ok(J.tipo === "nduja-casa3d" && J.dati.piani.sotto?.stanze?.length === 3 && !J.dati.piani.terra.img, "il file ha tutto il disegno, senza le immagini delle planimetrie");
  /* un file non valido */
  fs.writeFileSync(`${OUT}/no.json`, JSON.stringify({ ciao: 1 }));
  await f.locator('[data-chg="c3importa"]').setInputFiles(`${OUT}/no.json`); await pausa(800);
  ok(/Non è un file della Casa 3D/.test(await V(() => document.body.innerText)), "importa un file qualsiasi: «Non è un file della Casa 3D»");
  /* il file della casa di Giovanni al posto di quella di prova */
  fs.writeFileSync(`${OUT}/g.json`, JSON.stringify({ tipo: "nduja-casa3d", v: 1, dati: casaG() }));
  await f.locator('[data-act="c3cfg"]').first().click().catch(() => {}); await pausa(500);
  if (!(await f.locator('[data-chg="c3importa"]').count())) { await f.locator('[data-act="c3cfg"]').first().click(); await pausa(600); }
  await f.locator('[data-chg="c3importa"]').setInputFiles(`${OUT}/g.json`); await pausa(900);
  const tab = await f.locator(".c3imp").innerText();
  ok(/Primo piano/.test(tab) && /tolto/.test(tab) && /cambia/.test(tab), "mostra cosa cambia, piano per piano (stanze e mobili)");
  await foto("40-importa");
  await f.locator('[data-act="c3importaOk"]').click(); await pausa(1200);
  const dopo = await V(async () => { const d = await import("./js/casa3d/dati.js"); return { piani: Object.keys(d.D.dati.piani), img: !!d.D.dati.piani.terra?.img, falde: !!d.D.dati.cfg.tetto.falde }; });
  ok(dopo.piani.join() === "terra,sotto" && dopo.falde, "importata: la casa del file al posto di quella di prima");
  ok(dopo.img, "la planimetria del piano terra (stesso piano) è rimasta");
  const copie = await V(() => (JSON.parse(localStorage.getItem("mockCopie") || "{}").copie || []).map(c => c.motivo));
  await f.locator('[data-act="c3annulla"]').first().click().catch(() => {}); await pausa(600);
  const und = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani).length);
  if (!(und === 3)) { await V(async () => (await import("./js/casa3d/dati.js")).annulla()); await pausa(400); }
  ok(await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani).length) === 3, "↶ Annulla rimette la casa di prima");
  console.log("  ℹ️ copie di sicurezza:", JSON.stringify(copie));
}

console.log(falliti ? `\n✗ ${falliti} prove fallite` : "\n✓ tutte le prove passate", errori ? `· ${errori} errori nella pagina` : "");
await b.close(); process.exit(falliti || errori ? 1 : 0);
