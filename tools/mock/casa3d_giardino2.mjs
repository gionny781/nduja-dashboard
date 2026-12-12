// 🧪 Prova della Casa 3D · 0.8.29.3 sul finto Home Assistant (mockCasa3dDemo): 〰️ lati curvi delle zone all'aperto, 🌴 zone dentro zone
// con il cordolo, 🧱 cemento stampato e rosone, 〰️ vialetto curvo agganciato a uno dritto. Dati tutti inventati.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_giardino2.mjs [cartella]
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); PORT (8765).
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-giardino2"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 700;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { errori++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : "");
let f = null, fr = null;
const foto = async (nome, el) => { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(light => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  if (light) localStorage.setItem("nduja_theme", "light");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 40, azimuth: 160 }] })); }, process.env.L || "");
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);

/* ---------- 〰️ il piazzale con due lati curvi, l'aiuola ovale dentro con il cordolo, il prato sotto ---------- */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  d.muta(dd => { dd.cfg = { ...dd.cfg, terreno: "prato" }; dd.piani[f0].stanze.push(
    { id: "piz", nome: "Piazzale", pav: "stampato", fuori: "giardino", pts: R(13, 0, 24, 10), curve: { 1: 1.6, 0: -.5 } },
    { id: "aiu", nome: "Aiuola", pav: "terra", fuori: "giardino", cordolo: true, pts: R(17.2, 3, 20.6, 7), curve: { 0: -.6, 1: .9, 2: -.6, 3: .9 } },
    { id: "pra", nome: "Prato", pav: "prato", fuori: "giardino", pts: R(13, 10, 24, 15) }); }); }, f0);
await pausa(1500);
const g1 = await V(async f0 => { const G = await import("./js/casa3d/geometria.js"), d = await import("./js/casa3d/dati.js"), P = d.piano(f0), s = P.stanze.find(x => x.id === "piz"), a = P.stanze.find(x => x.id === "aiu");
  const pc = G.puntiCurvi(s), pa = G.puntiCurvi(a), mx = Math.max(...pc.map(q => q[0])), my = Math.min(...pc.filter(q => Math.abs(q[0] - 18.5) < .3).map(q => q[1]));
  const casa = P.stanze.find(x => !x.fuori); const s2 = { ...s, curve: { 3: 1 } };
  return { n: pc.length, mx, my, area: G.area(pc), area0: G.area(s.pts), na: pa.length, dentro: pa.every(q => G.dentro(q, pc)), dritto: G.puntiCurvi({ ...s, fuori: null }).length, max: G.curvaDi({ ...s, curve: { 1: 99 } }, 1), casa: !!casa }; }, f0);
ok(g1.n > 30 && Math.abs(g1.mx - 25.6) < .02 && Math.abs(g1.my - .5) < .02, `piazzale: lato destro curvo verso fuori (x max ${g1.mx.toFixed(2)}), lato sopra verso dentro (a metà y ${g1.my.toFixed(2)}), ${g1.n} punti`);
ok(g1.area > g1.area0, `l'area tiene conto delle curve (${g1.area.toFixed(1)} m² contro ${g1.area0} della corda)`);
ok(g1.dritto === 4, "una stanza al chiuso resta a lati dritti anche con «curve» nei dati");
ok(g1.max === 5, `la freccia si ferma a metà del lato (${g1.max} m)`);
ok(g1.dentro && g1.na > 16, "l'aiuola ovale sta dentro il piazzale");

/* il 3D: il pavimento del piazzale ha il buco dell'aiuola, il cordolo c'è */
const g3 = await V(async () => { const v = await import("./js/casa3d/vista3d.js"), st = v.V.mod.stanze, a = st.get("piz"), b = st.get("aiu");
  let cord = 0; v.V.mod.gruppo.traverse(o => { if (o.isMesh && o.material?.[0]?.color?.getHex?.() === 0xbcb8b0) cord += o.geometry.attributes.position.count; });
  const yA = new (a.mesh.geometry.boundingBox?.constructor || Object)(); a.mesh.geometry.computeBoundingBox(); b.mesh.geometry.computeBoundingBox();
  return { hA: a.mesh.geometry.attributes.position.count, top: [a.mesh.geometry.boundingBox.max.y, b.mesh.geometry.boundingBox.max.y], cord, mx: a.mesh.geometry.boundingBox.max.x }; });
ok(g3.cord > 100, `cordolo intorno all'aiuola nel 3D (${g3.cord} vertici)`);
ok(Math.abs(g3.mx - 25.6) < .02, `il pavimento 3D del piazzale segue l'arco (x max ${g3.mx.toFixed(2)})`);
const buco = await V(async () => { const THREE = await import("./js/vendor/three/three.module.min.js"), v = await import("./js/casa3d/vista3d.js"), st = v.V.mod.stanze;
  const rc = new THREE.Raycaster(new THREE.Vector3(18.9, 5, 5), new THREE.Vector3(0, -1, 0)); const h = rc.intersectObjects([st.get("piz").mesh, st.get("aiu").mesh], false);
  return h.map(x => x.object.userData.stanza); });
ok(buco[0] === "aiu" && !buco.includes("piz"), `nel 3D sotto l'aiuola il piazzale ha il buco (niente sfarfallio): ${buco.join(",")}`);

/* la pianta: un tocco nell'aiuola sceglie l'aiuola; il pavimento dell'aiuola sopra quello del piazzale */
await V(async () => { const c = await import("./js/core.js"); c.UI.edit = true; c.render(true); }); await pausa(1500);
const sel = await V(async () => { const e = await import("./js/casa3d/editor.js"); e.E.tool = "sposta"; e.inquadra(); return null; });
await pausa(800);
const tocco = await V(async () => { const e = await import("./js/casa3d/editor.js"), E = e.E, svg = E.svg.getBoundingClientRect();
  const X = p => [(p[0] - E.v.cx) * E.v.k + E.W / 2 + svg.left, (p[1] - E.v.cy) * E.v.k + E.H / 2 + svg.top];
  return { aiu: X([18.9, 5]), piz: X([15, 8]), mezzo: X([25.6, 5]), k: E.v.k }; });
const clic = async q => { await p.mouse.click(fr.x + q[0], fr.y + q[1]); await pausa(500); };
await clic(tocco.aiu);
let scelta = await V(async () => (await import("./js/casa3d/editor.js")).E.sel);
ok(scelta?.id === "aiu", `tocco nell'aiuola: scelta l'aiuola (${scelta?.id})`);
const ordine = await V(() => [...document.querySelectorAll(".c3pav")].map(x => x.getAttribute("fill")));
ok(ordine.indexOf("url(#c3p-terra)") > ordine.indexOf("url(#c3p-stampato)"), "in pianta l'aiuola è disegnata sopra il piazzale");
ok(await V(() => document.querySelectorAll(".c3cord").length === 1), "in pianta il cordolo dell'aiuola");
ok(await V(() => !!document.querySelector("#c3p-stampato")), "motivo 2D del cemento stampato");
await clic(tocco.piz);
scelta = await V(async () => (await import("./js/casa3d/editor.js")).E.sel);
ok(scelta?.id === "piz", "tocco nel piazzale: scelto il piazzale");
const pall = await V(() => document.querySelectorAll(".c3mcu").length);
ok(pall === 3, `pallini 〰️ sui tre lati liberi del piazzale, niente su quello contro la casa (${pall})`);
await foto("01-pianta-piazzale", f.locator(".c3tela"));
/* trascino il pallino del lato sotto: il lato si piega verso fuori, a passi di 5 cm */
const lato2 = await V(async () => { const e = await import("./js/casa3d/editor.js"), G = await import("./js/casa3d/geometria.js"), d = await import("./js/casa3d/dati.js"), E = e.E, svg = E.svg.getBoundingClientRect();
  const s = d.piano(E.f).stanze.find(x => x.id === "piz"), X = p => [(p[0] - E.v.cx) * E.v.k + E.W / 2 + svg.left, (p[1] - E.v.cy) * E.v.k + E.H / 2 + svg.top];
  return { da: X(G.mezzoLato(s, 2)), a: X([18.5, 10.83]) }; });
await p.mouse.move(fr.x + lato2.da[0], fr.y + lato2.da[1]); await p.mouse.down(); await p.mouse.move(fr.x + lato2.a[0], fr.y + lato2.a[1], { steps: 6 }); await p.mouse.up(); await pausa(700);
const cu = await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).stanze.find(x => x.id === "piz").curve, f0);
ok(cu?.[2] > .7 && cu[2] < .95 && Math.abs(cu[2] * 20 - Math.round(cu[2] * 20)) < 1e-6, `trascinando 〰️ il lato si piega a passi di 5 cm (${JSON.stringify(cu)})`);
const pan = await V(() => document.querySelector(".c3ins")?.textContent || "");
ok(/Freccia|Bulge/.test(pan) && /Curvo|Curved/.test(pan), "nel pannello: Dritto / Curvo e la freccia in cm");
await foto("02-pannello-lato", f.locator(".c3corpo"));
/* «Dritto» lo rimette dritto; spostare un angolo tiene le curve */
await V(async () => { const c = await import("./js/core.js"); c.ACT.c3curva({ dataset: { v: "0" } }); }); await pausa(300);
const cu2 = await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).stanze.find(x => x.id === "piz").curve, f0);
ok(cu2 && cu2[2] == null && cu2[1] === 1.6, "«Dritto» toglie solo la curva di quel lato");
const vert = await V(async () => { const e = await import("./js/casa3d/editor.js"), d = await import("./js/casa3d/dati.js"), E = e.E, svg = E.svg.getBoundingClientRect();
  const s = d.piano(E.f).stanze.find(x => x.id === "piz"), X = p => [(p[0] - E.v.cx) * E.v.k + E.W / 2 + svg.left, (p[1] - E.v.cy) * E.v.k + E.H / 2 + svg.top];
  return { da: X(s.pts[2]), a: X([24.5, 10]) }; });
await p.mouse.move(fr.x + vert.da[0], fr.y + vert.da[1]); await p.mouse.down(); await p.mouse.move(fr.x + vert.a[0], fr.y + vert.a[1], { steps: 5 }); await p.mouse.up(); await pausa(700);
const dopo = await V(async f0 => { const s = (await import("./js/casa3d/dati.js")).piano(f0).stanze.find(x => x.id === "piz"); return { c: s.curve, p: s.pts[2] }; }, f0);
/* sul telefono la pianta è piccola: l'angolo si aggancia all'allineamento col prato (giusto così), si guarda solo che le curve restino */
ok(dopo.c?.[1] === 1.6 && (TEL || Math.abs(dopo.p[0] - 24) > .2), `spostato un angolo, le curve restano (${JSON.stringify(dopo)})`);
await V(async () => { (await import("./js/casa3d/dati.js")).annulla(); }); await pausa(300);
/* il cordolo si toglie e si rimette dal pannello */
await V(async () => { const e = await import("./js/casa3d/editor.js"), c = await import("./js/core.js"); e.E.sel = { tipo: "stanza", id: "aiu" }; c.ACT.c3cordolo({ dataset: { v: "" } }); }); await pausa(200);
const sc = await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).stanze.find(x => x.id === "aiu").cordolo, f0);
await V(async () => { (await import("./js/core.js")).ACT.c3cordolo({ dataset: { v: "si" } }); }); await pausa(200);
const sc2 = await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).stanze.find(x => x.id === "aiu").cordolo, f0);
ok(sc == null && sc2 === true, "«Cordolo» sì/no dal pannello");

/* ---------- 〰️ terrazzo con un lato curvo: il parapetto segue l'arco ---------- */
const par = await V(async () => { const G = await import("./js/casa3d/geometria.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const P = { stanze: [{ id: "c", nome: "Casa", pts: R(0, 0, 6, 4) }, { id: "t", nome: "Terrazzo", fuori: "terrazzo", pts: R(0, 4, 6, 7), curve: { 1: 1, 2: .8 } }], muri: [] };
  const M = G.muri(P, { muroEst: .3, muroInt: .1 }).muri, pa = M.filter(m => m.par), mx = Math.max(...pa.flatMap(m => [m.a[0], m.b[0]])), my = Math.max(...pa.flatMap(m => [m.a[1], m.b[1]]));
  const P2 = { ...P, stanze: [P.stanze[0], { ...P.stanze[1], curve: { 0: 1 } }] };   /* il lato contro la casa resta dritto, col muro */
  const M2 = G.muri(P2, { muroEst: .3, muroInt: .1 }).muri;
  return { n: pa.length, mx, my, muro: M2.filter(m => !m.par && Math.abs(m.a[1] - 4) < .01 && Math.abs(m.b[1] - 4) < .01).length }; });
ok(par.n > 20 && Math.abs(par.mx - 7) < .02 && Math.abs(par.my - 7.8) < .02, `terrazzo: il parapetto segue i lati curvi (${par.n} pezzi, fino a x ${par.mx.toFixed(2)}, y ${par.my.toFixed(2)})`);
ok(par.muro >= 1, "il lato del terrazzo contro la casa resta il muro dritto");

/* ---------- 🧱 cemento stampato e rosone ---------- */
const tex = await V(async () => { const m = await import("./js/casa3d/modello.js"), e = await import("./js/casa3d/editor.js"); const tx = m.texPavimento("stampato");
  const c = tx.image, g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height).data; let scuri = 0, caldi = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 7) { n++; if (d[i] < 130) scuri++; if (d[i] - d[i + 2] > 55) caldi++; }
  return { w: c.width, scuri: scuri / n, caldi: caldi / n, inPav: e.PAV().some(x => x[0] === "stampato"), fuori: m.PAV_FUORI.includes("stampato") }; });
ok(tex.w === 512 && tex.scuri > .02 && tex.scuri < .25 && tex.caldi > .02, `cemento stampato: fughe scure ${(tex.scuri * 100).toFixed(0)}%, pietre calde ${(tex.caldi * 100).toFixed(0)}%`);
ok(tex.inPav && tex.fuori, "cemento stampato fra i pavimenti della stanza e di fuori");
const vs = await V(async () => { const C = await import("./js/casa3d/catalogo.js"); return C.def("vialetto_ingresso").opz().find(o => o[0] === "pav")[2].some(v => v[0] === "stampato"); });
ok(vs, "cemento stampato anche fra i pavimenti del vialetto");
const ros = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), C = await import("./js/casa3d/catalogo.js");
  const m = u.posa("rosone", [15.6, 7.6], f0); d.muta(dd => { const x = dd.piani[f0].mobili.find(q => q.id === m.id); x.w = 1.8; });
  const m2 = u.posa("rosone", [22.2, 12.5], f0); d.muta(dd => { const x = dd.piani[f0].mobili.find(q => q.id === m2.id); Object.assign(x, { forma: "tondo", disegno: "venti", colore: "terracotta", w: 1.4 }); });
  return { id: m.id, id2: m2.id, cat: C.def("rosone").cat, piatto: !!C.def("rosone").piatto, lim: C.misure({ k: "rosone", w: 9 }).w }; }, f0);
ok(ros.cat === "esterno" && ros.piatto && ros.lim === 3, `rosone in Mobili → Esterno, piatto, fino a 300 cm (${ros.lim} m)`);
/* ---------- 〰️ vialetto curvo agganciato a uno dritto ---------- */
const vi = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), a = await import("./js/casa3d/arreda.js"), C = await import("./js/casa3d/catalogo.js"), G = await import("./js/casa3d/geometria.js");
  const m1 = u.posa("vialetto_ingresso", [15.5, 12.5], f0); d.muta(dd => { const x = dd.piani[f0].mobili.find(q => q.id === m1.id); Object.assign(x, { x: 15.5, y: 12.5, a: 0, w: 4, d: 1.2, pav: "stampato" }); });
  /* il pezzo in curva lasciato vicino (20 cm) alla fine del primo, girato male: si attacca e prende la direzione giusta */
  const id2 = d.nuovoId(); d.muta(dd => { dd.piani[f0].mobili.push({ id: id2, k: "vialetto_ingresso", x: 0, y: 0, a: 30, d: 1.2, forma: "curva", angolo: "90", verso: "sinistra", raggio: "2", pav: "stampato" }); });
  const P = d.piano(f0), m2 = P.mobili.find(q => q.id === id2), x2 = C.misure(m2), capi = C.capiVialetto(x2);
  /* lo metto con l'inizio a 20 cm dalla fine del primo */
  const fine1 = [17.5, 12.5], c = Math.cos(30 * Math.PI / 180), s_ = Math.sin(30 * Math.PI / 180), L = capi.inizio.p, off = [L[0] * c - L[1] * s_, L[0] * s_ + L[1] * c];
  const vicino = { ...m2, x: fine1[0] + .2 - off[0], y: fine1[1] - off[1] };
  const r = a.aggancia(vicino, P, { muroEst: .3, muroInt: .1 });
  d.muta(dd => { const x = dd.piani[f0].mobili.find(q => q.id === id2); Object.assign(x, { x: r.x, y: r.y, a: r.a }); });
  const m2b = d.piano(f0).mobili.find(q => q.id === id2), ca = C.capiVialetto(C.misure(m2b)), ini = a.inPianta(m2b, ...ca.inizio.p), fin = a.inPianta(m2b, ...ca.fine.p);
  /* lontano (1 m) non si attacca */
  const lontano = a.aggancia({ ...m2, x: fine1[0] + 1 - off[0], y: fine1[1] - off[1] }, P, { muroEst: .3, muroInt: .1 });
  const imp = (a.pianta(m2b, q => [q[0] * 50, q[1] * 50], 50).match(/<path/g) || []).length;
  return { id1: m1.id, id2, r, ini, fin, x2: [x2.w, x2.d, x2.lar], lontano: !!lontano.attacco, imp }; }, f0);
ok(vi.r.attacco && Math.abs(vi.ini[0] - 17.5) < .01 && Math.abs(vi.ini[1] - 12.5) < .01 && Math.abs(vi.r.a) < .2, `il vialetto in curva si attacca alla fine di quello dritto (inizio ${vi.ini.map(v => v.toFixed(2))}, ${vi.r.a}°)`);
ok(Math.abs(vi.fin[0] - 20.1) < .02 && Math.abs(vi.fin[1] - 9.9) < .02, `gira a sinistra di 90° (fine ${vi.fin.map(v => v.toFixed(2))})`);
ok(!vi.lontano, "a 1 m non si attacca");
ok(Math.abs(vi.x2[0] - 3.2) < .01 && Math.abs(vi.x2[1] - 3.2) < .01 && vi.x2[2] === 1.2, `in curva il riquadro è quello dell'arco (${vi.x2.map(v => v.toFixed(2)).join(" × ")})`);
ok(vi.imp > 20, `in pianta il vialetto in curva è un arco (${vi.imp} pezzi)`);

await V(async () => { const c = await import("./js/core.js"); c.UI.edit = false; c.render(true); }); await pausa(2500);
const r3 = await V(async ids => { const v = await import("./js/casa3d/vista3d.js"); return ids.map(id => { const it = v.V.arr?.items.get(id); let tx = null; it?.g.traverse(o => { if (o.isMesh && o.material?.map?.image?.width === 512) tx = o.material.transparent; }); return tx; }); }, [ros.id, ros.id2]);
const v3 = await V(async ids => { const v = await import("./js/casa3d/vista3d.js"); return ids.map(id => { const it = v.V.arr?.items.get(id); let ex = 0; it?.g.traverse(o => { if (o.isMesh && o.geometry.type === "ExtrudeGeometry" && Array.isArray(o.material) && o.material[0].map?.image?.width === 512) ex++; }); return ex; }); }, [vi.id1, vi.id2]);
ok(v3[0] === 0 && v3[1] === 1, `vialetto in curva nel 3D: lastra a corona col motivo (${v3})`);
ok(r3[0] === false && r3[1] === true, `rosone nel 3D col disegno: quadrato pieno, tondo col fuori trasparente (${r3})`);
const r2 = await V(async () => { const a = await import("./js/casa3d/arreda.js"); return ["stella", "venti", "cerchi"].map(k => (a.pianta({ k: "rosone", x: 0, y: 0, a: 0, disegno: k }, q => [q[0] * 50, q[1] * 50], 50).match(/<path|<circle/g) || []).length); });
ok(r2.every(n => n >= 4), `rosone in pianta con le linee del disegno (${r2.join(", ")} forme)`);

/* ---------- foto (la palma nell'aiuola, come nella foto dal drone) ---------- */
await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"); u.posa("palma", [18.9, 5], f0); u.posa("cespuglio", [17.9, 6.2], f0); u.posa("cespuglio", [20, 3.9], f0); }, f0); await pausa(1500);
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(19, 13, 19); v.V.controls.target.set(18.5, 0, 5.5); v.V.controls.update(); }); await pausa(1500);
await foto("10-piazzale-aiuola-rosone", f.locator(".c33tela"));
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(17.5, 2.2, 10.5); v.V.controls.target.set(16, 0, 7.4); v.V.controls.update(); }); await pausa(1200);
await foto("11-rosone-vicino", f.locator(".c33tela"));
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(21.5, 1.6, 9.4); v.V.controls.target.set(19, 0, 6); v.V.controls.update(); }); await pausa(1200);
await foto("12-cordolo-aiuola", f.locator(".c33tela"));
await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(14.5, 6.5, 17.5); v.V.controls.target.set(18, 0, 11.6); v.V.controls.update(); }); await pausa(1200);
await foto("13-vialetto-curvo", f.locator(".c33tela"));

if (process.env.CONTINUA !== "no") globalThis.CTX = { p, f, fr, V, ok, foto, pausa, f0 };
ok(!errori, "nessun PAGEERR");
console.log(falliti ? `✗ ${falliti} controlli falliti` : "✓ tutto bene");
await b.close();
process.exit(falliti ? 1 : 0);
