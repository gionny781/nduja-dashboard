// 🧪 Prova della Casa 3D · 0.8.29.1 sul finto Home Assistant (mockCasa3dDemo): 💡 la seconda luce (m.ent2) delle luci.
// Lampadari a due accensioni (i bracci si dividono a turno tra le due luci), controsoffitto con faretti + LED in gola (due tipi, due luci) e
// «metà e metà» (neon alterni), plafoniera con una parte sola (la accende la più forte delle due), luce vera nel 3D da tutte e due,
// pianta 2D, scheda del mobile con «Seconda luce», ventilatore e giostrina che restano come prima.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):   node tools/mock/casa3d_doppia.mjs [cartella]
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); DPR=2 foto più nitide.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-doppia"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900);
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { errori++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}.png` }); console.log("  📸", nome); };
const V = (fn, arg) => f.evaluate(fn, arg);

const L = { a: [255, 170, 80], b: [90, 150, 255], c: [255, 230, 190], d: [255, 60, 200], e: [120, 255, 140], f: [255, 120, 60], g: [255, 210, 150], h: [80, 220, 255], i: [255, 200, 120], j: [160, 120, 255] };
const ENT = { "sun.sun": ["below_horizon", { elevation: -20, azimuth: 300 }], "fan.ventilatore_camera": ["off", { friendly_name: "Ventilatore camera", percentage: 0 }] };
for (const k of Object.keys(L)) ENT["light.d_" + k] = ["off", { friendly_name: "Doppia " + k, supported_color_modes: ["rgb"], color_mode: "rgb" }];

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ent]) => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  if (light) localStorage.setItem("nduja_theme", "light"); localStorage.setItem("mockEnt", JSON.stringify(ent)); }, [process.env.L || "", ENT]);
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; });
await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);
const cam = (pos, tg) => V(async ([pos, tg]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(...pos); v.V.controls.target.set(...tg); v.V.controls.update(); }, [pos, tg]);
const stati = c => V(c => window.parent.mockStati({ c }), c);
const luce = (k, on) => stati({ ["light.d_" + k]: { "+": { s: on ? "on" : "off", a: on ? { rgb_color: L[k], brightness: 230 } : { rgb_color: null, brightness: null } } } });

/* ---------- posa: soggiorno (0–6 × 0–5.6) e cucina (6–10.2 × 0–4.4) ---------- */
const MOB = [
  { id: "dpbrac", k: "lampadario_bracci", x: 2.2, y: 1.6, n: "6", ent: "light.d_a", ent2: "light.d_b" },
  { id: "dpcfg", k: "controsoffitto", x: 8.1, y: 2.45, a: 0, w: 2.6, d: 1.4, modo: "faretti", modo2: "gola", ent: "light.d_c", ent2: "light.d_d" },
  { id: "dpneon", k: "controsoffitto", x: 3.6, y: 4.2, a: 0, w: 2.2, d: .9, modo: "neon", ent: "light.d_e", ent2: "light.d_f" },
  { id: "dpplaf", k: "plafoniera", x: 4.8, y: 1.3, ent: "light.d_g", ent2: "light.d_h" },
  { id: "dplamp", k: "lampadario", x: 1, y: 4.4, ent: "light.d_i", ent2: "light.d_j" },
  { id: "dpvent", k: "ventilatore_luce", x: 9.5, y: 1, ent: "light.d_a", ent2: "fan.ventilatore_camera" }];
await V(async ([f0, MOB]) => { const d = await import("./js/casa3d/dati.js");
  d.muta(dd => { const P = dd.piani[f0]; P.mobili = P.mobili.filter(m => !(m.x < 10.2 && m.y < 5.6 && /lampad|plafon|sospens|faretti/.test(m.k))); P.mobili.push(...JSON.parse(JSON.stringify(MOB))); }); }, [f0, MOB]);
await pausa(2500);

const A = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"), out = {};
  const em = L => L?.length ? +Math.max(...L.map(m => m.emissiveIntensity)).toFixed(2) : null, col = L => L?.[0] ? [L[0].emissive.r, L[0].emissive.g, L[0].emissive.b].map(x => +x.toFixed(2)) : null;
  for (const it of v.V.arr.items.values()) if (/^dp/.test(it.m.id)) {
    const a = it.acc, uno = [...(a.par || []), ...(a.neo || [])], due = [...(a.par2 || []), ...(a.neo2 || [])];
    let nPar = 0, nPar2 = 0; it.g.traverse(o => { if (o.isMesh && (a.par || []).includes(o.material)) nPar++; if (o.isMesh && (a.par2 || []).includes(o.material)) nPar2++; });
    out[it.m.id] = { r1: Object.keys(a).sort().join(","), em1: em(uno), em2: em(due), c1: col(uno), c2: col(due), alo2: a.alo2?.length ? a.alo2.every(m => m.visible) : null, alo1: a.alo?.length ? a.alo.every(m => m.visible) : null,
      luci: v.V.luci.filter(l => l.lampada === it.m.id).map(l => [l.id, +(l.b || 0).toFixed(2)]) }; }
  return out; });
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
const stesso = (c, k) => { if (!c) return false; const t = L[k].map(lin), mc = Math.max(...c), mt = Math.max(...t); return c.every((v, j) => Math.abs(v / mc - t[j] / mt) < .06); };

/* tutto spento */
let S0 = await A();
ok(S0.dpbrac?.r1.includes("par2") && S0.dpbrac.r1.includes("par"), `lampadario a bracci: i bracci divisi tra le due luci (${S0.dpbrac?.r1})`);
ok(S0.dpcfg?.r1.includes("neo2") && S0.dpcfg.r1.includes("alo2") && S0.dpcfg.r1.includes("par") && !S0.dpcfg.r1.includes("par2"), `controsoffitto faretti + gola: faretti sulla prima, LED in gola sulla seconda (${S0.dpcfg?.r1})`);
ok(S0.dpneon?.r1.includes("neo2") && S0.dpneon.r1.includes("neo"), `controsoffitto «metà e metà»: neon alterni (${S0.dpneon?.r1})`);
ok(S0.dpplaf && !S0.dpplaf.r1.includes("2"), `plafoniera con una parte sola: non si divide (${S0.dpplaf?.r1})`);
ok(S0.dpvent && !S0.dpvent.r1.includes("par2"), "ventilatore con luce: ent2 resta il ventilatore, la luce non si divide");
ok(Object.values(S0).every(x => !x.em1 && !x.em2), "tutto spento");

/* solo la seconda luce */
await luce("b", true); await luce("d", true); await luce("f", true); await luce("h", true); await luce("j", true); await pausa(1200);
let S1 = await A();
ok(!S1.dpbrac.em1 && S1.dpbrac.em2 > .5 && stesso(S1.dpbrac.c2, "b"), `lampadario: accesa solo la seconda → solo i suoi bracci, col suo colore (${S1.dpbrac.em1} / ${S1.dpbrac.em2})`);
ok(!S1.dpcfg.em1 && S1.dpcfg.em2 > .5 && S1.dpcfg.alo2 === true && stesso(S1.dpcfg.c2, "d"), "controsoffitto: accesa solo la gola, con l'alone, faretti spenti");
ok(!S1.dpneon.em1 && S1.dpneon.em2 > .5, "controsoffitto metà e metà: metà dei neon accesi");
ok(S1.dpplaf.em1 > .5 && stesso(S1.dpplaf.c1, "h"), "plafoniera: la accende la seconda luce, col suo colore");
const vere = S1.dpbrac.luci.map(x => x[0]).sort().join(",");
ok(vere === "light.d_a,light.d_b" && S1.dpbrac.luci.find(x => x[0] === "light.d_b")[1] > 0 && S1.dpbrac.luci.find(x => x[0] === "light.d_a")[1] === 0, `luce vera: tutte e due partono dal lampadario, accesa solo la seconda (${JSON.stringify(S1.dpbrac.luci)})`);

/* tutte e due, colori diversi */
for (const k of "acegi") await luce(k, true); await pausa(1200);
let S2 = await A();
ok(S2.dpbrac.em1 > .5 && S2.dpbrac.em2 > .5 && stesso(S2.dpbrac.c1, "a") && stesso(S2.dpbrac.c2, "b"), "lampadario: accese tutte e due, ognuna col suo colore");
ok(S2.dpcfg.em1 > .5 && stesso(S2.dpcfg.c1, "c") && stesso(S2.dpcfg.c2, "d"), "controsoffitto: faretti col colore della prima, gola col colore della seconda");
ok(S2.dplamp.em1 > .5 && S2.dplamp.em2 > .5, "lampadario a 5 bracci: 3 + 2, tutti accesi");
await cam([5.5, 6.2, 8.5], [5, .8, 2.2]); await pausa(1200);
await foto("10-due-luci", f.locator(".c33tela"));
await V(async () => { localStorage.setItem("nduja_c3muri", "tagliata"); (await import("./js/core.js")).render(true); }); await pausa(2500);
await cam([8.1, 7.5, 6.2], [8.1, 0, 2.3]); await pausa(1200);
await foto("11-controsoffitto-faretti-gola", f.locator(".c33tela"));

/* solo la prima: la seconda metà resta spenta */
for (const k of "bdfhj") await luce(k, false); await pausa(1200);
let S3 = await A();
ok(S3.dpbrac.em1 > .5 && !S3.dpbrac.em2, "lampadario: accesa solo la prima → l'altra metà spenta");
ok(S3.dpcfg.alo2 === false, "controsoffitto: gola spenta, niente alone");

/* togliendo la seconda luce si torna come prima */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { for (const m of dd.piani[f0].mobili) if (m.id === "dpbrac" || m.id === "dpcfg") delete m.ent2; }); }, f0); await pausa(2000);
let S4 = await A();
ok(!S4.dpbrac.r1.includes("2") && S4.dpbrac.em1 > .5, "senza seconda luce: il lampadario torna intero sulla prima");
ok(!S4.dpcfg.r1.includes("2") && !S4.dpcfg.r1.includes("neo"), `senza seconda luce: il controsoffitto torna solo coi faretti (${S4.dpcfg.r1})`);

/* pianta 2D: acceso anche con la sola seconda luce; scheda del mobile con «Seconda luce» */
await luce("g", false); await luce("h", true); await pausa(600);
const pianta = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"); const m = d.piano(f0).mobili.find(x => x.id === "dpplaf"); return u.acceso(m); }, f0);
ok(pianta === true, "pianta 2D: la plafoniera è accesa con la sola seconda luce");
const ui = await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"), r = {};
  for (const id of ["dpbrac", "dpcfg", "dpvent"]) { u.A.sel = id; r[id] = u.pannello(f0); } u.A.sel = null;
  const sf = s => /Seconda luce|Second light/.test(s), m2 = s => /data-k="modo2"/.test(s);
  return { brac: sf(r.dpbrac), cfgSf: sf(r.dpcfg), cfgM2: m2(r.dpcfg), vent: sf(r.dpvent), brM2: m2(r.dpbrac) }; }, f0);
ok(ui.brac && !ui.brM2, "scheda del lampadario: «💡 Seconda luce» (senza la scelta del controsoffitto)");
ok(ui.cfgSf && !ui.cfgM2, "scheda del controsoffitto senza seconda luce: «Seconda luce» da collegare, «Luci della seconda luce» ancora nascosta");
ok(!ui.vent, "scheda del ventilatore: niente «Seconda luce» (ha già il ventilatore)");
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.id === "dpcfg").ent2 = "light.d_d"; }); }, f0); await pausa(800);
ok(await V(async f0 => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = "dpcfg"; const h = u.pannello(f0); u.A.sel = null; return /data-k="modo2"/.test(h); }, f0), "con la seconda luce collegata compare «Luci della seconda luce»");

console.log(`\n${errori ? "✗ " + errori + " errori della pagina" : "✓ nessun PAGEERR"}`);
if (errori) falliti++;
console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto a posto");
await b.close();
process.exit(falliti ? 1 : 0);
