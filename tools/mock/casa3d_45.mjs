// 🧪 Prova della Casa 3D · 0.8.39 sul finto Home Assistant (mockCasa3dDemo): gli oggetti chiesti da Fabrizio nella #45.
// ❄️ unità esterna del condizionatore (pale che girano), 💧 irrigatori e tubo gocciolante collegati alle zone della pagina Irrigazione, 💡 piantana a tre luci
// (m.ent3), 🚪 portafinestra a un'anta, 🎨 colore a scelta, 🏡 casetta, 📺 LED dietro la TV, 🏮 plafoniera da esterno, 🟩 pozzetto, ▦ griglie, 🚿 doccia,
// 🍋 limone in vaso, ringhiera e cancelletto verdi ad archi, ringhiera senza muretto. Entità finte (p_…), nessun dato vero.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_45.mjs [cartella] [passi]     passi: tutti (predefinito) | foto (solo le foto per il messaggio)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); DPR=2 foto più nitide; SOLE="35,160" il sole di giorno.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-45", PASSI = "tutti"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 700;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1), ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); if (m.type() === "warning" && /casa3d mobile/.test(m.text())) { errori++; console.log("WARN", m.text()); } });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : W < 1100 ? "-tab" : "");
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}${suf}.png` }); console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);

const [SE, SA] = (process.env.SOLE || "35,160").split(",").map(Number);
const RGB = { rosso: [255, 40, 30], verde: [40, 255, 70], blu: [40, 90, 255], viola: [170, 60, 255], calda: [255, 196, 120] };
const luceF = (nome) => ["off", { friendly_name: nome, supported_color_modes: ["rgb"], color_mode: "rgb" }];
const ENT = { "sun.sun": [SE > 0 ? "above_horizon" : "below_horizon", { elevation: SE, azimuth: SA }],
  "climate.p_split": ["cool", { friendly_name: "Prova split", hvac_action: "cooling", fan_mode: "high", hvac_modes: ["off", "cool", "heat"], current_temperature: 27, temperature: 24 }],
  "climate.p_split2": ["off", { friendly_name: "Prova split due", hvac_action: "off", hvac_modes: ["off", "cool", "heat"] }],
  "switch.p_zona_prato": ["on", { friendly_name: "Prova zona prato" }], "valve.p_zona_aiuole": ["closed", { friendly_name: "Prova zona aiuole", device_class: "water", supported_features: 3 }],
  "switch.p_doccia": ["on", { friendly_name: "Prova doccia" }],
  "light.p_piantana_1": luceF("Prova piantana uno"), "light.p_piantana_2": luceF("Prova piantana due"), "light.p_piantana_3": luceF("Prova piantana tre"),
  "media_player.p_tv": ["on", { friendly_name: "Prova TV", device_class: "tv" }], "light.p_led_tv": luceF("Prova LED TV"), "light.p_plaf": luceF("Prova plafoniera fuori"),
  "binary_sensor.p_pozzetto": ["off", { friendly_name: "Prova pozzetto elettrovalvole", device_class: "moisture" }] };

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ent]) => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  if (light) localStorage.setItem("nduja_theme", "light"); localStorage.setItem("mockEnt", JSON.stringify(ent)); }, [process.env.L || "", ENT]);
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js");
  await saveLayout({ ...LAYOUT, lab: { casa3d: true }, irrig: { ...(LAYOUT.irrig || {}), zone: ["switch.p_zona_prato", "valve.p_zona_aiuole"], aspetto: { "valve.p_zona_aiuole": "goccia", "switch.p_zona_prato": "irrigatore" } },
    rooms: { ...(LAYOUT.rooms || {}), "switch.p_zona_prato": "esterno", "valve.p_zona_aiuole": "esterno" } }); location.hash = "casa3d"; });
await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);
const cam = (pos, tg) => V(async ([pos, tg]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(...pos); v.V.controls.target.set(...tg); v.V.controls.update(); }, [pos, tg]);
const stati = c => V(c => window.parent.mockStati({ c }), c);
const luce = (id, col, on = true) => stati({ [id]: { "+": { s: on ? "on" : "off", a: on ? { rgb_color: RGB[col], brightness: 230 } : { rgb_color: null, brightness: null } } } });
const it = (id, fn) => V(async ([id, fn]) => { const v = await import("./js/casa3d/vista3d.js"), x = v.V.arr?.items.get(id); return x ? new Function("it", "v", "return (" + fn + ")(it, v)")(x, v) : null; }, [id, fn.toString()]);

/* ---------- la casa: il giardino a est (con l'area «esterno»), le recinzioni, la portafinestra a un'anta ---------- */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  d.muta(dd => { const P = dd.piani[f0]; dd.cfg = { ...dd.cfg, terreno: "prato" };
    P.stanze.push({ id: "gia", nome: "Giardino", area: "esterno", pav: "prato", fuori: "giardino", pts: R(13, 0, 22, 10) });
    /* a est: muretto con la ringhiera verde ad archi e il cancelletto ad archi; a sud: la ringhiera senza muretto (cordolo di 3 cm) */
    P.muri = [...(P.muri || []), { id: "rec1", a: [22, 0], b: [22, 10], est: true, h: .8, sopra: "archi", sc: "verde" }, { id: "rec2", a: [13.2, 10], b: [22, 10], est: true, h: .03, sp: .08, sopra: "archi", sc: "verde" }];
    P.aperture.push({ id: "canc1", tipo: "pedonale", x: 22, y: 5, w: 1, h: 1.6, dav: 0, verso: 1, cern: 1, col: "verde", motivo: "archi" });
    const pf = P.aperture.find(a => a.tipo === "portafinestra"); pf.w = .9; pf.ante = 1; pf.cern = -1;
    /* il soggiorno: niente lampada da terra (al suo posto la piantana) */
    P.mobili = P.mobili.filter(m => !(m.k === "lampada_terra" && m.x < 6)); }); }, f0);
await pausa(1500);

/* ---------- posa gli oggetti nuovi (con le proposte ✨) ---------- */
const POSTI = [["condizionatore", [1.6, .2]], ["clima_esterno", [13.5, 1.0]], ["irrigatore", [16.2, 4.2]], ["irrigatore", [18.6, 7.6]], ["irrigatore", [20.6, 2.2]], ["irrigatore", [15.0, 7.3]],
  ["tubo_goccia", [17.4, 9.75]], ["piantana_tre", [5.45, 2.5]], ["casetta", [20.6, 8.55]], ["casetta", [14.3, 9.2]], ["plafoniera_esterno", [13.2, 4.6]], ["pozzetto", [14.0, 5.6]],
  ["griglia_scolo", [16.4, .45]], ["griglia_scolo", [17.6, 5.6]], ["doccia_esterno", [21.5, .5]], ["vaso_grande", [15.9, 6.6]], ["aiuola", [19.0, 5.2]]];
const pos = await V(async ([f0, POSTI]) => { const u = await import("./js/casa3d/arredaui.js"), out = [];
  for (const [k, xy] of POSTI) { const m = u.posa(k, xy, f0); out.push({ k, id: m?.id || null, ent: m?.ent || null, x: m?.x, y: m?.y, a: m?.a }); }
  return out; }, [f0, POSTI]);
ok(pos.every(x => x.id), `oggetti messi: ${pos.length}` + (pos.some(x => !x.id) ? " (manca " + pos.filter(x => !x.id).map(x => x.k).join(",") + ")" : ""));
const ID = k => pos.filter(x => x.k === k).map(x => x.id);
const est = pos.find(x => x.k === "clima_esterno");
console.log("  proposte:", JSON.stringify(pos.filter(x => x.ent).map(x => [x.k, x.ent])));
const [irrA, irrB, irrC, irrD] = ID("irrigatore");
ok(pos.find(x => x.id === irrA).ent && /prato|sprinkler|p_zona_prato/.test(pos.find(x => x.id === irrA).ent), `irrigatore: proposta la zona del giardino a irrigatore (${pos.find(x => x.id === irrA).ent})`);
const gTubo = await V(async id => { const { VISTE } = await import("./js/core.js"); return !!id && VISTE.irrGoccia(id); }, pos.find(x => x.k === "tubo_goccia").ent);
ok(gTubo, `tubo gocciolante: proposta una zona che la pagina Irrigazione dà «a goccia» (${pos.find(x => x.k === "tubo_goccia").ent})`);

/* le scelte, i collegamenti della prova e le misure */
const [cas1, cas2] = ID("casetta"), [gr1, gr2] = ID("griglia_scolo");
await V(async ([f0, I]) => { const d = await import("./js/casa3d/dati.js");
  d.muta(dd => { const M = dd.piani[f0].mobili, g = id => M.find(m => m.id === id), k = kk => M.find(m => m.k === kk);
    k("condizionatore").ent = "climate.p_split";
    Object.assign(g(I.est), { ent: "climate.p_split", ent2: "climate.p_split2" });
    Object.assign(g(I.irrA), { ent: "switch.p_zona_prato", tipo: "turbina", git: "6", set: "360" });
    Object.assign(g(I.irrB), { ent: "switch.p_zona_prato", tipo: "statico", git: "3", set: "180", a: 180 });
    Object.assign(g(I.irrC), { ent: "switch.p_zona_prato", tipo: "impatto", git: "6", set: "270", a: 315 });
    Object.assign(g(I.irrD), { ent: "switch.p_zona_prato", tipo: "statico", git: "2", set: "360" });
    Object.assign(k("tubo_goccia"), { ent: "valve.p_zona_aiuole", w: 7, a: 0, x: 17.4, y: 9.75 });
    Object.assign(k("piantana_tre"), { ent: "light.p_piantana_1", ent2: "light.p_piantana_2", ent3: "light.p_piantana_3" });
    Object.assign(g(I.cas1), { tetto: "due", cop: "tegole", porta: "doppia", a: 180, w: 2.4, d: 1.8 });
    Object.assign(g(I.cas2), { tetto: "una", cop: "guaina", porta: "singola", mat: "verde_chiaro", w: 1.6, d: 1.2, h: 2.05, a: 180 });
    Object.assign(k("plafoniera_esterno"), { posa: "parete", modello: "griglia", ent: "light.p_plaf" });
    Object.assign(k("pozzetto"), { cop: "aperto", n: "3", ent: "binary_sensor.p_pozzetto" });
    Object.assign(g(I.gr1), { tipo: "canaletta", w: 3, a: 0 }); Object.assign(g(I.gr2), { tipo: "quadrata" });
    Object.assign(k("doccia_esterno"), { ent: "switch.p_doccia", col: "legno", ped: "doghe" });
    Object.assign(k("vaso_grande"), { pianta: "limone", w: .6, h: 1.5 });
    const tv = k("mobile_tv"); Object.assign(tv, { ent: "media_player.p_tv", ent2: "light.p_led_tv", led: "si" });
    /* 🎨 la cucina in verde chiaro, un pensile col colore scelto a mano */
    for (const m of M) if (["cucina_base", "forno", "lavello", "lavastoviglie", "piano_cottura", "isola"].includes(m.k) && m.x > 6 && m.x < 10.2) m.mat = "verde_chiaro";
  }); }, [f0, { est: est.id, irrA, irrB, irrC, irrD, cas1, cas2, gr1, gr2 }]);
await pausa(2500);

/* 🎨 il colore dal selettore del sistema: CHG.c3mobCol sul pensile */
const pens = await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).mobili.find(m => m.k === "pensile" && m.x > 9).id, f0);
await V(async ([f0, id]) => { const u = await import("./js/casa3d/arredaui.js"), { CHG } = await import("./js/core.js"); u.A.f = f0; u.A.sel = id; CHG.c3mobCol({ value: "#3D5F8F" }); u.A.sel = null; }, [f0, pens]);
await pausa(800);
const colP = await V(async ([f0, id]) => { const d = await import("./js/casa3d/dati.js"), c = await import("./js/casa3d/catalogo.js"), m = d.piano(f0).mobili.find(x => x.id === id); return { mat: m.mat, x: c.misure(m).mat, col: c.colore("c", c.misure(m).mat)[0], a: c.colore("a", m.mat)[0] }; }, [f0, pens]);
ok(colP.mat === "#3d5f8f" && colP.x === "#3d5f8f" && colP.col === "#3d5f8f" && colP.a !== colP.col, `colore a scelta salvato e usato (${JSON.stringify(colP)})`);
const vc = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), c = await import("./js/casa3d/catalogo.js"); return d.piano(f0).mobili.filter(m => m.k === "forno").map(m => c.misure(m).mat); }, f0);
ok(vc.includes("verde_chiaro"), "il forno della cucina accetta il verde chiaro");
const vecchio = await V(async () => { const c = await import("./js/casa3d/catalogo.js"); return [c.misure({ k: "forno", mat: "#zz0000" }).mat, c.misure({ k: "wc", mat: "#00ff00" }).mat, c.colore("a", "legno")[0]]; });
ok(vecchio[0] === "bianco" && vecchio[1] === "bianco" && vecchio[2] === "#9f7751", `colori sbagliati o senza scelta: si resta come prima (${vecchio})`);

/* ---------- nel 3D: tutti costruiti, niente forme rotte ---------- */
const NUOVI = ["clima_esterno", "irrigatore", "tubo_goccia", "piantana_tre", "casetta", "plafoniera_esterno", "pozzetto", "griglia_scolo", "doccia_esterno"];
const costr = await V(async N => { const v = await import("./js/casa3d/vista3d.js"), out = {};
  for (const it of v.V.arr.items.values()) if (N.includes(it.m.k)) { let n = 0; it.g.traverse(o => { if (o.isMesh) n += o.geometry.attributes.position.count; }); out[it.m.k] = Math.max(out[it.m.k] || 0, n); }
  return out; }, NUOVI);
ok(NUOVI.every(k => costr[k] > 0), "tutti gli oggetti nuovi nel 3D: " + JSON.stringify(costr));
const anteprime = await V(async N => { const a = await import("./js/casa3d/arreda.js"); return N.map(k => [k, (a.anteprima(k).match(/<path|<circle/g) || []).length]); }, NUOVI);
ok(anteprime.every(([, n]) => n >= 3), "anteprime del catalogo: " + anteprime.map(([k, n]) => k + " " + n).join(", "));

/* ---------- ❄️ unità esterna: pale che girano col clima che lavora (anche col secondo), ferme quando sono spenti ---------- */
const pale = () => it(est.id, (it, v) => ({ r: it.giri?.ven?.rotation.z ?? null, gira: v.V.giri.some(g => g.ces === it.giri?.ven), v: v.V.giri.find(g => g.ces === it.giri?.ven)?.v ?? 0 }));
let P1 = await pale(); await pausa(500); let P2 = await pale();
ok(P1.gira && P1.r !== P2.r && P1.v > 9, `unità esterna: col clima che raffresca (ventola alta) le pale girano (${P1.v.toFixed(1)} rad/s)`);
await stati({ "climate.p_split": { "+": { s: "cool", a: { hvac_action: "idle" } } } }); await pausa(600);
P1 = await pale(); await pausa(400); P2 = await pale();
ok(!P1.gira && P1.r === P2.r, "temperatura raggiunta (idle): pale ferme");
await stati({ "climate.p_split2": { "+": { s: "heat", a: { hvac_action: "heating", fan_mode: "low" } } } }); await pausa(600);
P1 = await pale(); ok(P1.gira && P1.v < 6, `basta il secondo condizionatore (ventola bassa: più piano, ${P1.v.toFixed(1)})`);
const acc2d = await V(async ([f0, id]) => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"); return u.acceso(d.piano(f0).mobili.find(m => m.id === id)); }, [f0, est.id]);
ok(acc2d === true, "pianta 2D: l'unità esterna risulta accesa col secondo clima");
await stati({ "climate.p_split": { "+": { s: "cool", a: { hvac_action: "cooling" } } }, "climate.p_split2": { "+": { s: "off", a: { hvac_action: "off" } } } }); await pausa(500);
const aria = await it(est.id, it => !!it.aria?.pts?.visible); ok(!aria, "unità esterna: niente getto d'aria");
const dueV = await V(async () => { const c = await import("./js/casa3d/catalogo.js"); return [c.misure({ k: "clima_esterno", ven: "2" }), c.misure({ k: "clima_esterno", posa: "muro" })]; });
ok(dueV[0].w === .95 && dueV[0].h === 1.1 && dueV[1].q === 1.5 && dueV[1].sosp, `due ventole 95 × 35 × 110; a muro appesa a 150 cm (${JSON.stringify([dueV[0].w, dueV[0].d, dueV[0].h, dueV[1].q])})`);

/* ---------- 💧 irrigazione: getti, testina su, turbina che gira, gocce; tutto spento = niente acqua ---------- */
const acqua = id => it(id, (it, v) => ({ vis: (it.acc.get || []).length ? it.acc.get.every(m => m.visible) : null, test: it.giri?.test?.position.y ?? null, rot: it.giri?.get?.rotation.y ?? null, goc: it.giri?.goc?.position.y ?? null,
  anim: v.V.giri.filter(g => Object.values(it.giri || {}).includes(g.ces)).length }));
let A1 = await acqua(irrA), A2 = await acqua(irrB), AT = await acqua(ID("tubo_goccia")[0]), AD = await acqua(ID("doccia_esterno")[0]);
ok(A1.vis && A1.test > .05 && A1.anim === 1, `irrigatore a turbina in funzione: getti, testina su, il getto gira (${JSON.stringify(A1)})`);
ok(A2.vis && A2.anim === 0, "irrigatore statico: il ventaglio fermo");
ok(AT.vis === false && AT.anim === 0, "tubo gocciolante con la zona chiusa: niente gocce");
ok(AD.vis && AD.anim === 1, "doccia aperta: l'acqua scende");
await pausa(500); const A1b = await acqua(irrA), ADb = await acqua(ID("doccia_esterno")[0]);
ok(A1b.rot !== A1.rot && ADb.goc !== AD.goc, "il getto della turbina gira e le gocce della doccia scendono");
const C1 = await acqua(irrC); await pausa(700); const C2 = await acqua(irrC);
ok(C1.anim === 1 && Math.abs(C2.rot) <= 135 * Math.PI / 180 + 1e-6 && C1.rot !== C2.rot, `irrigatore a impatto a 270°: va avanti e indietro dentro il settore (${C2.rot.toFixed(2)})`);
await stati({ "valve.p_zona_aiuole": { "+": { s: "open" } } }); await pausa(700);
AT = await acqua(ID("tubo_goccia")[0]); await pausa(300); const ATb = await acqua(ID("tubo_goccia")[0]);
ok(AT.vis && AT.anim === 1 && AT.goc !== ATb.goc, "valvola delle aiuole aperta: dai gocciolatori scendono le gocce");
const pg = await V(async ([f0, id]) => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"); return u.acceso(d.piano(f0).mobili.find(m => m.id === id)); }, [f0, ID("tubo_goccia")[0]]);
ok(pg === true, "pianta 2D: il tubo è acceso mentre la zona bagna");

/* ---------- 💡 piantana a tre luci: ogni paralume del suo colore, tre luci vere; con una sola luce tutti e tre ---------- */
await luce("light.p_piantana_1", "rosso"); await luce("light.p_piantana_2", "verde"); await luce("light.p_piantana_3", "blu", false); await pausa(900);
const pia = () => it(ID("piantana_tre")[0], (it, v) => { const c = L => L?.[0] ? [L[0].emissive.r, L[0].emissive.g, L[0].emissive.b].map(x => +x.toFixed(2)) : null, e = L => L?.length ? +Math.max(...L.map(m => m.emissiveIntensity)).toFixed(2) : null;
  return { c1: c(it.acc.par), c2: c(it.acc.par2), c3: c(it.acc.par3), e1: e(it.acc.par), e2: e(it.acc.par2), e3: e(it.acc.par3), vere: v.V.luci.filter(l => l.lampada === it.m.id).map(l => [l.id, +(l.b || 0).toFixed(2), l.p.map(x => +x.toFixed(2))]) }; });
let PT = await pia();
ok(PT.e1 > .5 && PT.c1[0] > PT.c1[1] * 3 && PT.e2 > .5 && PT.c2[1] > PT.c2[0] * 3 && !PT.e3, `piantana: primo paralume rosso, secondo verde, terzo spento (${JSON.stringify([PT.c1, PT.c2, PT.e3])})`);
const pv = PT.vere.map(x => x[2].join(","));
ok(PT.vere.length === 3 && new Set(pv).size === 3 && PT.vere.filter(x => x[1] > 0).length === 2, `tre luci vere, ognuna dal suo paralume (${JSON.stringify(PT.vere)})`);
await luce("light.p_piantana_3", "blu"); await pausa(700); PT = await pia();
ok(PT.e3 > .5 && PT.c3[2] > PT.c3[0] * 3, "accesa anche la terza: blu");
await V(async ([f0, id]) => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const m = dd.piani[f0].mobili.find(x => x.id === id); delete m.ent2; delete m.ent3; }); }, [f0, ID("piantana_tre")[0]]); await pausa(1200);
PT = await pia(); ok(PT.e1 > .5 && PT.e2 > .5 && PT.e3 > .5 && PT.c3[0] > PT.c3[2] * 3, "con una luce sola si accendono tutti e tre, del suo colore");
await V(async ([f0, id]) => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { Object.assign(dd.piani[f0].mobili.find(x => x.id === id), { ent2: "light.p_piantana_2", ent3: "light.p_piantana_3" }); }); }, [f0, ID("piantana_tre")[0]]); await pausa(1200);
const ico = await V(async f0 => { const i = await import("./js/casa3d/icone.js"), d = await import("./js/casa3d/dati.js"); return i.luciPiano(d.piano(f0)).filter(l => /p_piantana|p_led_tv/.test(l.id)).map(l => [l.id, !!l.lampada]); }, f0);
ok(ico.length === 4 && ico.every(x => x[1]), `le tre luci della piantana e i LED della TV stanno nell'oggetto, niente icona a parte (${JSON.stringify(ico)})`);

/* ---------- 📺 LED dietro la TV ---------- */
await luce("light.p_led_tv", "viola"); await pausa(800);
const tv = await it(pos.length ? (await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).mobili.find(m => m.k === "mobile_tv").id, f0)) : "", it => ({ neo: it.acc.neo?.[0]?.emissiveIntensity, c: it.acc.neo?.[0] ? [it.acc.neo[0].emissive.r, it.acc.neo[0].emissive.g, it.acc.neo[0].emissive.b] : null, alo: it.acc.alo?.every(m => m.visible), sch: it.acc.sch?.[0]?.emissiveIntensity }));
ok(tv.neo > .5 && tv.c[2] > tv.c[1] * 2 && tv.alo && tv.sch > .3, `TV accesa coi LED viola dietro e l'alone sul muro (${JSON.stringify(tv)})`);

/* ---------- 🟩 pozzetto: bagnato = acqua e bordo che pulsa ---------- */
const poz = () => it(ID("pozzetto")[0], (it, v) => ({ acq: it.acc.get?.every(m => m.visible), neo: it.acc.neo?.[0]?.emissiveIntensity, pulsa: v.V.pulsa.includes(it.acc.neo?.[0]) }));
let PZ = await poz(); ok(PZ.acq === false && !PZ.neo, "pozzetto asciutto: niente acqua, bordo spento");
await stati({ "binary_sensor.p_pozzetto": { "+": { s: "on" } } }); await pausa(700); PZ = await poz();
ok(PZ.acq && PZ.neo > 0 && PZ.pulsa, "pozzetto bagnato: l'acqua dentro e il bordo che pulsa d'azzurro");

/* ---------- 🚪 portafinestra a un'anta, cancelletto ad archi, ringhiere ---------- */
const varchi = await V(async () => { const v = await import("./js/casa3d/vista3d.js"); return v.V.mod.mobili.filter(mo => ["portafinestra", "pedonale"].includes(mo.ap.tipo)).map(mo => ({ t: mo.ap.tipo, n: mo.ante.length, ante: mo.ap.ante, mot: mo.ap.motivo })); });
ok(varchi.some(x => x.t === "portafinestra" && x.n === 1 && x.ante === 1), `portafinestra a un'anta nel 3D (${JSON.stringify(varchi)})`);
ok(varchi.some(x => x.t === "pedonale" && x.mot === "archi"), "cancelletto ad archi nel 3D");
const pf2d = await V(async () => { const e = document.querySelectorAll(".c3ap.fi"); return [...e].map(g => g.querySelectorAll(".arco").length); });
const rin = await V(async () => { const v = await import("./js/casa3d/vista3d.js"); let n = 0; v.V.mod.muri.forEach(m => m.pezzi?.forEach(o => { if (o.isMesh && o.material?.[0]?.color?.getHex?.() === 0x2f5b3c) n += o.geometry.attributes.position.count; })); return n; });
ok(rin > 3000, `ringhiere verdi ad archi sui muretti, anche senza muretto (${rin} vertici)`);

/* ---------- ogni oggetto: si mette, si sposta, si gira, si duplica, si elimina; le scelte restano ---------- */
const giro = await V(async ([f0, N]) => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), { ACT } = await import("./js/core.js"), out = [];
  for (const k of N) { const m = u.posa(k, [17.5, 3.2], f0); if (!m) { out.push(k + ": non si mette"); continue; }
    u.A.sel = m.id; u.A.f = f0;
    ACT.c3mobGira({ dataset: { v: "15" } }); d.muta(dd => { const o = dd.piani[f0].mobili.find(x => x.id === m.id); o.x += .3; });
    const D = (await import("./js/casa3d/catalogo.js")).def(k), o1 = D.opz?.()?.[0]; if (o1) ACT.c3mobOpz({ dataset: { k: o1[0], v: o1[2][o1[2].length - 1][0] } });
    const prima = d.piano(f0).mobili.length; ACT.c3mobDup(); const dopo = d.piano(f0).mobili.length, dup = u.A.sel;
    const g = d.piano(f0).mobili.find(x => x.id === m.id); if (g.a !== 15 || Math.abs(g.x - m.x - .3) > 1e-6 || dopo !== prima + 1) out.push(k + ": gira/sposta/duplica");
    if (o1 && g[o1[0]] !== o1[2][o1[2].length - 1][0]) out.push(k + ": scelta non salvata");
    u.elimina(dup); u.A.sel = m.id; u.elimina(m.id); if (d.piano(f0).mobili.some(x => x.id === m.id || x.id === dup)) out.push(k + ": non si elimina");
    u.A.sel = null; }
  return out; }, [f0, NUOVI]);
ok(!giro.length, "ogni oggetto nuovo si mette, si gira, si sposta, si duplica, cambia le scelte e si elimina" + (giro.length ? ": " + giro.join("; ") : ""));

/* ---------- scheda: colore a scelta, terza luce, LED, secondo condizionatore, zone dell'irrigazione ---------- */
const schede = await V(async ([f0, I]) => { const u = await import("./js/casa3d/arredaui.js"), r = {};
  for (const [k, id] of Object.entries(I)) { u.A.f = f0; u.A.sel = id; r[k] = u.pannello(f0); } u.A.sel = null;
  return { col: /data-chg="c3mobCol"/.test(r.pens) && /Il tuo colore|Your colour/.test(r.pens), terza: /data-slot="3"/.test(r.pia), led: /Luce dei LED|LED light/.test(r.tv), clima2: /Secondo condizionatore|Second air/.test(r.est),
    zone: (r.irr.match(/data-act="c3mobProp"/g) || []).length, bordo: /c3mobSiepeBordo/.test(r.tubo), daTerra: /data-k="q"/.test(r.est2) }; },
  [f0, { pens, pia: ID("piantana_tre")[0], tv: await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).mobili.find(m => m.k === "mobile_tv").id, f0), est: est.id, irr: irrA, tubo: ID("tubo_goccia")[0], est2: est.id }]);
ok(schede.col && schede.terza && schede.led && schede.clima2, `schede: «Altro colore…», «Terza luce», «Luce dei LED», «Secondo condizionatore» (${JSON.stringify(schede)})`);
ok(schede.zone >= 2 && schede.bordo, "scheda dell'irrigatore: le zone della pagina Irrigazione; del tubo: «Lungo tutto il bordo»");
const bordo = await V(async ([f0, id]) => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), L = u.siepeBordo(f0, id) || []; const ok = L.length >= 2 && L.every(m => m.ent === "valve.p_zona_aiuole"); d.annulla(); return [L.length, ok]; }, [f0, ID("tubo_goccia")[0]]);
ok(bordo[1], `tubo «lungo tutto il bordo»: ${bordo[0]} pezzi, tutti con la zona`);

/* ---------- prestazioni: 10 irrigatori accesi contro il getto dello split ---------- */
const fps = await V(async ([f0, N]) => { const v = await import("./js/casa3d/vista3d.js"), u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js");
  const tempo = async () => { await new Promise(r => setTimeout(r, 1200)); const t0 = performance.now(); for (let i = 0; i < 40; i++) v.V.renderer.render(v.V.scene, v.V.camera); v.V.renderer.getContext().finish(); return (performance.now() - t0) / 40; };
  const prima = await tempo(); const ids = [];
  for (let i = 0; i < N; i++) { const m = u.posa("irrigatore", [14.5 + (i % 5) * 1.5, 3 + Math.floor(i / 5) * 2], f0); ids.push(m.id); }
  d.muta(dd => { for (const m of dd.piani[f0].mobili) if (ids.includes(m.id)) Object.assign(m, { ent: "switch.p_zona_prato", git: "6" }); for (const [i, id] of ids.entries()) dd.piani[f0].mobili.find(m => m.id === id).tipo = i % 2 ? "turbina" : "statico"; });
  const dopo = await tempo(); d.muta(dd => { dd.piani[f0].mobili = dd.piani[f0].mobili.filter(m => !ids.includes(m.id)); }); return [+prima.toFixed(2), +dopo.toFixed(2)]; }, [f0, 10]);
console.log(`  ⏱ un fotogramma: ${fps[0]} ms senza, ${fps[1]} ms con 10 irrigatori in più`);
ok(fps[1] < fps[0] * 1.6 + 2, "10 irrigatori accesi non pesano (meno del 60 % in più per fotogramma)");

/* ---------- 📸 di giorno: il giardino ---------- */
await stati({ "valve.p_zona_aiuole": { "+": { s: "open" } }, "binary_sensor.p_pozzetto": { "+": { s: "on" } } }); await pausa(800);
await cam([17.5, 7.2, -5.2], [17.6, 0, 5.2]); await pausa(1500); await foto("10-giardino-giorno", f.locator(".c33tela"));
await cam([25.5, 6.8, 15.5], [17.3, .4, 4.6]); await pausa(1200); await foto("14-giardino-dietro", f.locator(".c33tela"));
await cam([16.2, 1.7, 2.9], [13.6, .45, 1.0]); await pausa(1200); await foto("11-unita-esterna", f.locator(".c33tela"));
await cam([15.6, 1.5, 6.9], [14.0, .05, 5.6]); await pausa(1200); await foto("16-pozzetto-limone", f.locator(".c33tela"));
await cam([18.6, 2.4, 4.4], [20.6, .9, 8.2]); await pausa(1200); await foto("15-casetta", f.locator(".c33tela"));
await cam([24.6, 1.9, 6.4], [21.4, .8, 3.8]); await pausa(1200); await foto("12-cancelletto-ringhiera", f.locator(".c33tela"));
await cam([5.6, 3.2, 4.6], [8.2, .6, .4]); await pausa(1200); await foto("13-cucina-verde", f.locator(".c33tela"));

if (PASSI !== "foto") {
  /* la pianta 2D con l'irrigatore scelto e la sua gittata */
  await V(async () => { localStorage.setItem("nduja_c3q", "2d"); (await import("./js/core.js")).render(true); }); await pausa(2500);
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
  await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(600);
  await V(async ([f0, id]) => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = id; u.A.ridisegna?.(); }, [f0, irrC]); await pausa(700);
  ok(await f.locator(".c3gitt").count() === 1, "pianta 2D: l'irrigatore scelto mostra la sua gittata (spicchio di 270°)");
  await foto("30-pianta-gittata");
  await V(async ([f0, id]) => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = id; u.A.ridisegna?.(); }, [f0, pens]); await pausa(700);
  await f.locator(".c3altro summary").click().catch(() => {}); await pausa(300);
  await foto("31-scheda-colore");
  await V(async () => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = null; u.A.ridisegna?.(); }); await pausa(300);
  const arc2d = await V(() => [...document.querySelectorAll(".c3ap.fi")].map(g => g.querySelectorAll(".arco").length));
  ok(arc2d.includes(1), `pianta 2D: la portafinestra a un'anta ha un arco solo (${arc2d})`);
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(800);
  await V(async () => { localStorage.setItem("nduja_c3q", "alta"); (await import("./js/core.js")).render(true); }); await pausa(3000);
}

/* ---------- 📸 di sera: la «🏠 Completa» con la plafoniera e il soggiorno con la piantana e i LED ---------- */
await stati({ "sun.sun": { "+": { s: "below_horizon", a: { elevation: -18, azimuth: 290 } } }, "climate.p_split": { "+": { s: "cool", a: { hvac_action: "idle" } } } });
await luce("light.p_plaf", "calda"); await luce("light.p_piantana_1", "rosso"); await luce("light.p_piantana_2", "verde"); await luce("light.p_piantana_3", "blu"); await pausa(800);
await cam([0.9, 2.6, 5.2], [3.9, .9, 1.5]); await pausa(1500); await foto("20-soggiorno-sera", f.locator(".c33tela"));
await cam([2.4, 2.0, 4.6], [5.3, 1.3, 2.2]); await pausa(1200); await foto("22-piantana-sera", f.locator(".c33tela"));
await cam([4.6, 2.1, 4.9], [1.6, 1.0, 1.6]); await pausa(1200); await foto("23-tv-led-sera", f.locator(".c33tela"));
await f.locator('[data-act="c3tutti"][data-v="casa"]').click(); await pausa(3500);
const plaf = await V(async () => { const v = await import("./js/casa3d/vista3d.js"); const x = [...v.V.arr.items.values()].find(i => i.m.k === "plafoniera_esterno"); return x ? Math.max(...(x.acc.par || []).map(m => m.emissiveIntensity)) : -1; });
ok(plaf > .5, "nella «Completa» di sera la plafoniera da esterno è accesa");
await cam([27, 7.5, 13.5], [16.5, 1.2, 4.6]); await pausa(1500); await foto("21-completa-sera", f.locator(".c33tela"));
await V(async () => { const { sSet, render } = await import("./js/core.js"); sSet("c3tutti", "0"); render(true); }); await pausa(2500);

if (PASSI !== "foto") {
  /* «Riduci movimento» e grafica leggera: tutto fermo, niente errori */
  await p.emulateMedia({ reducedMotion: "reduce" }); await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.ver = -1; v.statiCambiati(); }); await pausa(300);
  const r1 = await acqua(irrA), q1 = await pale(); await pausa(600); const r2 = await acqua(irrA), q2 = await pale();
  ok(r1.vis && r1.rot === r2.rot && q1.r === q2.r, "con «Riduci movimento» l'acqua c'è ma è ferma, le pale ferme");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await V(async () => { const c = await import("./js/core.js"); document.documentElement.classList.add("leggera"); c.UI.leggera = true; const v = await import("./js/casa3d/vista3d.js"); v.V.ver = -1; v.statiCambiati(); }); await pausa(300);
  /* ricarico la pagina: le scelte restano */
  await p.reload(); await pausa(2500); f = p.frames()[1]; await V(() => { location.hash = "casa3d"; }); await pausa(4000);
  const resta = await V(async ([f0, I]) => { const d = await import("./js/casa3d/dati.js"), P = d.piano(f0), g = id => P.mobili.find(m => m.id === id);
    return { ante: P.aperture.find(a => a.tipo === "portafinestra")?.ante, motivo: P.aperture.find(a => a.id === "canc1")?.motivo, col: g(I.pens)?.mat, tipo: g(I.irrA)?.tipo, ent3: g(I.pia)?.ent3, tetto: g(I.cas2)?.tetto, led: P.mobili.find(m => m.k === "mobile_tv")?.led }; },
    [f0, { pens, irrA, pia: ID("piantana_tre")[0], cas2 }]);
  ok(resta.ante === 1 && resta.motivo === "archi" && resta.col === "#3d5f8f" && resta.tipo === "turbina" && resta.ent3 === "light.p_piantana_3" && resta.tetto === "una" && resta.led === "si", `dopo il ricaricamento le scelte restano (${JSON.stringify(resta)})`);
}

console.log(`\n${errori ? "✗ " + errori + " errori della pagina" : "✓ nessun PAGEERR"}`);
if (errori) falliti++;
console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto a posto");
await b.close();
process.exit(falliti ? 1 : 0);
