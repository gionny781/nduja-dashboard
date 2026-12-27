// 🧪 Prova della Casa 3D · 0.8.49 (#54, le idee di erikamrc84) sul finto Home Assistant (mockCasa3dDemo):
// ⬆️ mobili da terra alzati a piacere, 🔊 impianto audio collegato (membrane che battono, piatto che gira), 🌬️ VMC, 💡 striscia LED verticale,
// 🪵 motivo e verso del pavimento, 🏡 lamelle della pergola da una cover (posizione o inclinazione), 🔥 riscaldamento a pavimento dal termostato
// della stanza, 〰 arco del sole e della luna. Controlla anche che chi non usa niente di nuovo veda tutto come prima.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_0849.mjs [cartella]
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); DPR=2 foto più nitide.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-0849"] = process.argv;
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
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : "");
let f = null, fr = null;
const foto = async (nome, el) => { if (el) { const r = await el.boundingBox(); await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, clip: { x: fr.x + r.x, y: fr.y + r.y, width: r.width, height: r.height } }); } else await p.screenshot({ path: `${OUT}/${nome}${suf}.png` }); console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);

const ENT = {
  "media_player.yamaha_rx_a4a": ["on", { friendly_name: "Yamaha RX-A4A", supported_features: 152463, source: "TV", volume_level: .4 }],
  "media_player.yamaha_rx_a4a_zone2": ["off", { friendly_name: "Yamaha RX-A4A Zone 2", supported_features: 152463 }],
  "fan.vmc": ["off", { friendly_name: "VMC", percentage: 0, preset_modes: ["auto", "boost"] }],
  "cover.pergola": ["open", { friendly_name: "Pergola", device_class: "shutter", current_position: 0, supported_features: 15 }],
  "climate.termostato_soggiorno": ["heat", { friendly_name: "Termostato soggiorno", hvac_action: "idle", current_temperature: 19.5, temperature: 21, hvac_modes: ["off", "heat"] }],
  "sun.sun": ["above_horizon", { elevation: 30, azimuth: 200 }],
};
await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ent]) => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "tagliata");
  if (light) localStorage.setItem("nduja_theme", "light"); localStorage.setItem("mockEnt", JSON.stringify(ent)); }, [process.env.L || "", ENT]);
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; });
await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);
const cam = (pos, tg) => V(async ([pos, tg]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(...pos); v.V.controls.target.set(...tg); v.V.controls.update(); }, [pos, tg]);
const stati = c => V(c => window.parent.mockStati({ c }), c);
const muri = async m => { await V(async m => { localStorage.setItem("nduja_c3muri", m); (await import("./js/core.js")).render(true); }, m); await pausa(2500); };

/* ---------- prima di tutto: niente cambia per chi non usa le novità ---------- */
const prima = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), c = await import("./js/casa3d/catalogo.js"), v = await import("./js/casa3d/vista3d.js");
  const M = d.piano(f0).mobili, alti = M.filter(m => !c.def(m.k)?.sospeso && c.misure(m).q !== 0 && !c.misure(m).sosp).map(m => m.k);
  const y3 = [...v.V.arr.items.values()].filter(it => !it.D.sospeso && !c.misure(it.m).sosp).filter(it => Math.abs(it.g.position.y) > 1e-6).map(it => it.m.k);
  return { n: M.length, alti, y3, risc: v.V.risc.length, pavDir: d.piano(f0).stanze.filter(s => s.pavDir).length }; }, f0);
ok(prima.n > 20 && !prima.alti.length && !prima.y3.length, `casa di esempio come prima: ${prima.n} mobili, nessun mobile da terra alzato (${prima.alti.join(",")}${prima.y3.join(",")})`);
ok(prima.risc === 0 && prima.pavDir === 0, "niente riscaldamento a pavimento né pavimenti girati finché non li scegli");
const cats = await V(async () => (await import("./js/casa3d/catalogo.js")).CATEGORIE().map(c => c[0]));
ok(cats.includes("audio"), "nuova categoria «🔊 Audio e hi-fi»");

/* ---------- la casa: un giardino a est per la pergola ---------- */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  d.muta(dd => { const P = dd.piani[f0]; dd.cfg = { ...dd.cfg, terreno: "prato" }; P.stanze.push({ id: "gia", nome: "Giardino", pav: "prato", fuori: "giardino", pts: R(13.4, 0, 22, 10) }); }); }, f0);
await pausa(1000);

/* ---------- posa gli oggetti nuovi ---------- */
const POSTI = [["cassa_terra", .35, 2.2], ["cassa_terra", .35, .4], ["subwoofer", 2.0, .3], ["sintoampli", 3.2, .3], ["giradischi", 4.1, .3], ["lettore_cd", 3.2, .3], ["cassa_scaffale", 5.7, 3.4],
  ["cassa_centrale", 2.6, .3], ["soundbar", 2.6, .3], ["vmc", 7.2, .2], ["pergola", 17.5, 4.5], ["striscia_led", 5.9, 2.6]];
const posati = await V(async ([f0, POSTI]) => { const u = await import("./js/casa3d/arredaui.js"), out = [];
  for (const [k, x, y] of POSTI) { const m = u.posa(k, [x, y], f0); out.push([k, m?.id || null, m?.ent || null]); } u.A.sel = null; return out; }, [f0, POSTI]);
ok(posati.every(x => x[1]), "posati: " + posati.map(x => x[0] + (x[2] ? "→" + x[2] : "")).join(", "));
const amp = posati.find(x => x[0] === "sintoampli")[2], gir = posati.find(x => x[0] === "giradischi")[2], cas = posati.filter(x => x[0] === "cassa_terra").map(x => x[2]), vmc = posati.find(x => x[0] === "vmc")[2];
ok(amp === "media_player.yamaha_rx_a4a", `✨ l'amplificatore si collega da solo allo Yamaha (${amp})`);
ok(gir === "media_player.yamaha_rx_a4a_zone2", `✨ il giradischi propone la zona 2 (${gir})`);
ok(cas.every(e => e === amp), `✨ le casse prendono il lettore dell'amplificatore (${cas.join(", ")})`);
ok(vmc === "fan.vmc", `✨ la VMC trova fan.vmc (${vmc})`);
/* misure e posti per la foto */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { const M = dd.piani[f0].mobili, di = k => M.filter(m => m.k === k);
  const set = (k, o, i = 0) => { const m = di(k)[i]; if (m) Object.assign(m, o); };
  set("cassa_terra", { x: .3, y: 2.42, a: 270 }, 0); set("cassa_terra", { x: .3, y: .2, a: 270 }, 1); set("subwoofer", { x: .32, y: 2.85, a: 270 }); set("cassa_centrale", { x: .33, y: 1.3, a: 270, q: .05 });
  set("sintoampli", { x: .3, y: 3.3, a: 270, q: .5 }); set("lettore_cd", { x: .3, y: 3.3, a: 270, q: .67 }); set("giradischi", { x: .3, y: 3.82, a: 270, q: .5 }); set("soundbar", { x: 2, y: 5.72, a: 0, q: .88 });
  set("pergola", { x: 17.5, y: 4.5, a: 0 }); set("cassa_scaffale", { x: 5.8, y: 3.4, a: 90, q: 1.1 });
  /* un mobiletto basso sotto amplificatore e giradischi */
  M.push({ id: "mb1", k: "madia", x: .3, y: 3.55, a: 270, w: 1.0, d: .42, h: .5, mat: "noce" });
  /* il soggiorno: spina a 45° col riscaldamento a pavimento; la cucina: lastre grandi girate di 90° */
  const S = dd.piani[f0].stanze; const sg = S.find(s => /soggiorno/i.test(s.nome)); if (sg) { sg.pav = "spina"; sg.pavDir = 45; sg.risc = "climate.termostato_soggiorno"; sg.pavScelto = true; }
  const cu = S.find(s => /cucina/i.test(s.nome)); if (cu) { cu.pav = "lastre_grandi"; cu.pavDir = 90; cu.pavScelto = true; } }); }, f0);
await pausa(1500);

/* ---------- ⬆️ un mobile da terra alzato (il mobile TV appeso al muro) ---------- */
const alz = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), u = await import("./js/casa3d/arredaui.js"), c = await import("./js/casa3d/catalogo.js"), { ACT } = await import("./js/core.js");
  const m = d.piano(f0).mobili.find(m => m.k === "mobile_tv"); if (!m) return null; u.A.f = f0; u.A.sel = m.id;
  const html = u.pannello(f0), riga = /Da terra/.test(html);
  ACT.c3mobPiu({ dataset: { k: "q", d: "0.05" } }); for (let i = 0; i < 9; i++) ACT.c3mobPiu({ dataset: { k: "q", d: "0.05" } });
  const m2 = d.piano(f0).mobili.find(x => x.id === m.id); await new Promise(r => setTimeout(r, 900)); const v = await import("./js/casa3d/vista3d.js");
  const it = v.V.arr.items.get(m.id), html2 = u.pannello(f0); u.A.sel = null; return { riga, q: c.misure(m2).q, y: it?.g.position.y, nota: /Alzato di 50/.test(html2), id: m.id }; }, f0);
ok(alz?.riga && Math.abs(alz.q - .5) < .001 && Math.abs(alz.y - .5) < .001 && alz.nota, `⬆️ il mobile TV ha «Da terra» e si alza di 50 cm (q ${alz?.q}, 3D y ${alz?.y?.toFixed(2)})`);
const tappeto = await V(async () => { const c = await import("./js/casa3d/catalogo.js"); return ["tappeto", "pilastro", "robot", "irrigatore", "siepe", "divano3", "letto_matrimoniale"].filter(k => c.def(k)).map(k => [k, c.alzabile(c.def(k))]); });
ok(tappeto.every(([k, a]) => ["divano3", "letto_matrimoniale"].includes(k) ? a : !a), "tappeti, pilastri, robot, irrigatori e siepi restano a terra: " + tappeto.map(x => x.join(":")).join(" "));

/* ---------- 💡 striscia LED verticale ---------- */
const sl = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), u = await import("./js/casa3d/arredaui.js"), c = await import("./js/casa3d/catalogo.js"), { ACT } = await import("./js/core.js");
  const m = d.piano(f0).mobili.find(m => m.k === "striscia_led"); u.A.f = f0; u.A.sel = m.id; ACT.c3mobPiu({ dataset: { k: "w", d: "0.5" } });
  ACT.c3mobOpz({ dataset: { k: "dir", v: "v" } }); const x = c.misure(d.piano(f0).mobili.find(q => q.id === m.id)); u.A.sel = null; return x; }, f0);
ok(sl.dir === "v" && Math.abs(sl.h - 2) < .001 && Math.abs(sl.q - .3) < .001 && sl.w <= .11, `💡 striscia LED verticale: lunga ${sl.h} m in altezza da ${sl.q} m (larghezza ripartita: ${sl.w})`);

/* ---------- 🔊 audio: spento, acceso, in riproduzione ---------- */
const au = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"), r = {};
  for (const it of v.V.arr.items.values()) { if (!it.D.audio) continue; const k = it.m.k; if (r[k]) continue;
    r[k] = { led: it.acc.led?.[0]?.emissiveIntensity ?? null, sch: it.acc.sch?.[0]?.emissiveIntensity ?? null, mem: it.giri?.mem ? +it.giri.mem.position.z.toFixed(4) : null, pia: it.giri?.pia ? +it.giri.pia.rotation.y.toFixed(3) : null }; }
  return r; });
let A0 = await au();
ok(A0.sintoampli?.sch > .5 && A0.sintoampli?.led > .5, `🔊 amplificatore acceso (fermo): display e spia accesi`);
await stati({ "media_player.yamaha_rx_a4a": { "+": { s: "playing", a: { media_title: "Prova", source: "Net Radio" } } }, "media_player.yamaha_rx_a4a_zone2": { "+": { s: "playing" } } }); await pausa(700);
const A1 = await au(); const memV = new Set(); let A2 = A1; for (let i = 0; i < 8; i++) { await pausa(110); A2 = await au(); memV.add(A2.cassa_terra.mem); }
ok(memV.size > 2, `🔊 mentre suona le membrane battono (${[...memV].join(" ")})`);
ok(A1.giradischi.pia !== A2.giradischi.pia, `💿 il piatto del giradischi gira (${A1.giradischi.pia} → ${A2.giradischi.pia})`);
await muri("intera"); await cam([3.3, 1.45, 3.4], [.3, .75, 2.4]); await pausa(900); await foto("10-impianto-audio", f.locator(".c33tela"));
await stati({ "media_player.yamaha_rx_a4a": { "+": { s: "off" } }, "media_player.yamaha_rx_a4a_zone2": { "+": { s: "off" } } }); await pausa(800);
const A3 = await au(); await pausa(300); const A4 = await au();
ok(A3.sintoampli.led === 0 && A3.giradischi.pia === A4.giradischi.pia && A3.cassa_terra.mem === A4.cassa_terra.mem, "🔇 spento: spia spenta, membrane e piatto fermi");

/* ---------- 🌬️ VMC ---------- */
const rot = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); for (const it of v.V.arr.items.values()) if (it.m.k === "vmc") return { r: +it.giri.rot.rotation.z.toFixed(3), led: it.acc.led?.[0]?.emissiveIntensity }; });
const r0 = await rot(); await pausa(300); const r1 = await rot();
ok(r0.r === r1.r && r0.led === 0, "🌬️ VMC spenta: ferma, spia spenta");
await stati({ "fan.vmc": { "+": { s: "on", a: { percentage: 70 } } } }); await pausa(700);
const r2 = await rot(); await pausa(400); const r3 = await rot();
ok(r2.r !== r3.r && r2.led > .5, `🌬️ VMC accesa al 70%: il rotore gira (${r2.r} → ${r3.r}) e la spia è verde`);

/* ---------- 🏡 pergola: lamelle da una cover con la sola posizione, poi con l'inclinazione ---------- */
const lam = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); for (const it of v.V.arr.items.values()) if (it.m.k === "pergola") return Object.entries(it.giri).filter(([k]) => /^l\d+$/.test(k)).map(([, g]) => +g.rotation.x.toFixed(3)); });
let L0 = await lam();
ok(L0.length > 5 && L0.every(a => a === 0), `🏡 pergola senza cover: ${L0.length} lamelle chiuse come prima`);
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "pergola").lamelle = "cover.pergola"; }); }, f0);
await stati({ "cover.pergola": { "+": { s: "open", a: { current_position: 60 } } } }); await pausa(1200);
L0 = await lam(); ok(L0.every(a => Math.abs(a + .6 * 1.35) < .01), `🏡 cover con la sola posizione al 60%: lamelle a ${L0[0]} rad`);
await muri("intera");
await V(async () => { const { render } = await import("./js/core.js"); render(true); }); await pausa(1500);
await cam([21.5, 4.6, 10.2], [17.5, 1.6, 4.5]); await pausa(1200); await foto("20-pergola-lamelle-60", f.locator(".c33tela"));
await stati({ "cover.pergola": { "+": { s: "open", a: { current_position: 100, current_tilt_position: 20 } } } }); await pausa(900);
L0 = await lam(); ok(L0.every(a => Math.abs(a + .2 * 1.35) < .01), `🏡 con l'inclinazione vera vale quella (20%): ${L0[0]} rad`);
const pan = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), u = await import("./js/casa3d/arredaui.js"); const m = d.piano(f0).mobili.find(m => m.k === "pergola"); u.A.f = f0; u.A.sel = m.id; const h = u.pannello(f0); u.A.sel = null; return /Lamelle/.test(h) && /inclinazione della cover/.test(h); }, f0);
ok(pan, "🏡 nella scheda della pergola la sezione «Lamelle» con la cover e cosa usa");

/* ---------- 🔥 riscaldamento a pavimento ---------- */
await muri("tagliata");
const rs = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); return v.V.risc.map(r => ({ n: r.s.nome, vis: r.mesh.visible })); });
let R0 = await rs(); ok(R0.length === 1 && !R0[0].vis, `🔥 riscaldamento a pavimento nel soggiorno: tubi spenti col termostato a riposo (${JSON.stringify(R0)})`);
await stati({ "climate.termostato_soggiorno": { "+": { s: "heat", a: { hvac_action: "heating" } } } }); await pausa(900);
R0 = await rs(); ok(R0[0]?.vis, "🔥 il termostato scalda: i tubi caldi si vedono");
await cam([3, 9, 8.5], [3, 0, 2.6]); await pausa(1200); await foto("30-pavimento-spina-riscaldamento", f.locator(".c33tela"));
await stati({ "climate.termostato_soggiorno": { "+": { s: "heat", a: { hvac_action: "idle" } } } }); await pausa(700);
R0 = await rs(); ok(!R0[0]?.vis, "🔥 a temperatura: i tubi tornano spenti");

/* ---------- 〰 arco del sole e della luna ---------- */
const giro = await V(async () => { const c = await import("./js/casa3d/cielo.js"); const d = new Date("2026-06-21T12:00:00"); const s = c.sole(new Date("2026-06-21T11:12:00Z"), [41.89, 12.49]); return s; });
ok(giro.el > 70 && giro.el < 73, `☀️ sole calcolato a Roma il 21 giugno a mezzogiorno vero: ${giro.el.toFixed(1)}° (atteso ~71,6°)`);
/* un pomeriggio d'estate (data di prova): sun.sun come il sole calcolato, la vista verso sud */
const QUANDO = "2026-06-21T15:30:00";
const sp = await V(async q => { const c = await import("./js/casa3d/cielo.js"); return c.sole(new Date(q)); }, QUANDO);
await stati({ "sun.sun": { "+": { s: "above_horizon", a: { elevation: sp.el, azimuth: sp.az } } } });
await V(async () => { localStorage.setItem("nduja_c3arco", "1"); localStorage.setItem("nduja_c3cielo", "1"); (await import("./js/core.js")).render(true); }); await pausa(2500);
await V(async q => { const v = await import("./js/casa3d/vista3d.js"); v.prova.data(q); }, QUANDO);
{ const a = sp.az * Math.PI / 180, dx = Math.sin(a), dz = -Math.cos(a); await cam([6.5 - dx * 17, 6.5, 5 - dz * 17], [6.5, 4.2, 5]); } await pausa(1500);
console.log("  sole", JSON.stringify(sp), JSON.stringify(await V(async () => { const v = await import("./js/casa3d/vista3d.js"); return { astro: v.V.astro.sole, g: v.V.giorno }; })));
const arco = await V(async () => { const v = await import("./js/casa3d/vista3d.js"), c = v.V.sky; return { on: !c.hidden, w: c.width }; });
ok(arco.on, "〰 cielo con l'arco acceso");
await foto("40-arco-sole", f.locator(".c33tela"));
const cfgH = await V(async () => { const { ACT } = await import("./js/core.js"); ACT.c3cfg(); await new Promise(r => setTimeout(r, 600)); return document.body.innerHTML.includes("Arco del sole e della luna"); });
ok(cfgH, "〰 in ⚙️ c'è «Arco del sole e della luna»");
await pausa(400); await foto("41-impostazioni-arco");
await V(async () => { (await import("./js/core.js")).closeSheet(); });

/* ---------- 2D: pianta con i pavimenti girati e il pavimento che scalda ---------- */
await stati({ "climate.termostato_soggiorno": { "+": { s: "heat", a: { hvac_action: "heating" } } } });
await V(async () => { localStorage.setItem("nduja_c3q", "2d"); (await import("./js/core.js")).render(true); }); await pausa(2500);
const d2 = await V(() => ({ pat: document.querySelectorAll('pattern[id^="c3p-spina"]').length, rot: !!document.querySelector('path.c3pav[fill="url(#c3p-spina-r45)"]'), risc: document.querySelectorAll("path.c3risc").length }));
ok(d2.rot && d2.risc === 1, `🪵 pianta 2D: soggiorno a spina girato di 45° e il pavimento che scalda (${JSON.stringify(d2)})`);
await foto("50-pianta-2d");
/* la scheda della stanza in ✏️ */
const insp = await V(async f0 => { const { UI, render } = await import("./js/core.js"), e = await import("./js/casa3d/editor.js"), d = await import("./js/casa3d/dati.js");
  UI.edit = true; e.E.tool = "sposta"; const s = d.piano(f0).stanze.find(s => /soggiorno/i.test(s.nome)); e.E.sel = { tipo: "stanza", id: s.id }; render(true); await new Promise(r => setTimeout(r, 900));
  return { verso: document.body.innerHTML.includes("Verso del pavimento"), risc: document.body.innerHTML.includes("Riscaldamento a pavimento") }; }, f0);
ok(insp.verso && insp.risc, "✏️ scheda della stanza: «Verso del pavimento» e «🔥 Riscaldamento a pavimento»");
await foto("51-scheda-stanza");

ok(errori === 0, `nessun errore nella pagina (${errori})`);
console.log(falliti ? `✗ ${falliti} controlli falliti` : "✓ tutto a posto");
await b.close();
process.exit(falliti ? 1 : 0);
