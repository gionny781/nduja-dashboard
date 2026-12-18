// 🧪 Prova della Casa 3D · 0.8.29 sul finto Home Assistant (mockCasa3dDemo): 💡 tutte le luci nuove, 🏮 le luci da fuori, 🧸 la cameretta,
// ☕ la macchinetta del caffè e ▭ il controsoffitto con i neon (a vista, in gola, faretti a incasso).
// Ogni oggetto nuovo viene messo in una stanza della casa di esempio e collegato a una luce finta (light.p_<tipo>), accesa e spenta:
// paralume, neon e alone col colore della luce, luce vera nel 3D, niente errori. Foto in pianta e in 3D, il giardino di sera nella «🏠 Completa».
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/casa3d_luci.mjs [cartella] [passi]     passi: tutti (predefinito) | foto (solo le foto per il messaggio)
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); DPR=2 foto più nitide.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/casa3d-luci", PASSI = "tutti"] = process.argv;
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

/* le luci finte: una per oggetto, ognuna col suo colore (così si vede che il colore arriva giusto) */
const LUCI = ["faretto_incasso", "binario_orientabili", "lampadario_bracci", "lampadario_cristallo", "sospensione_multipla", "plafoniera_quadrata", "plafoniera_anello", "profilo_led",
  "applique_su_giu", "lampada_muro_braccio", "segnapasso_parete", "led_sottopensile", "lampada_scrivania", "abat_jour", "piantana_indiretta", "ventilatore_luce", "lampadina_nuda", "controsoffitto",
  "lampione", "paletto", "segnapasso_terra", "faretto_terra", "applique_esterno", "proiettore_led", "lampada_solare", "catenaria", "lucine_siepe", "lucine_albero", "giostrina", "luce_notturna"];
const COL = [[255, 196, 120], [255, 140, 60], [120, 180, 255], [255, 90, 160], [140, 255, 150], [255, 230, 170]];
const ENT = { "sun.sun": ["above_horizon", { elevation: 30, azimuth: 200 }], "fan.ventilatore_camera": ["off", { friendly_name: "Ventilatore camera", percentage: 0 }],
  "switch.macchina_caffe": ["off", { friendly_name: "Macchina del caffè" }], "sensor.macchina_caffe_potenza": ["0", { friendly_name: "Macchina del caffè potenza", unit_of_measurement: "W", device_class: "power" }] };
LUCI.forEach((k, i) => { ENT["light.p_" + k] = ["off", { friendly_name: "Prova " + k.replace(/_/g, " "), supported_color_modes: ["rgb"], color_mode: "rgb" }]; });

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ent]) => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", "alta"); localStorage.setItem("nduja_c3muri", "intera");
  if (light) localStorage.setItem("nduja_theme", "light"); localStorage.setItem("mockEnt", JSON.stringify(ent)); }, [process.env.L || "", ENT]);
await p.reload(); await pausa(2500);
f = p.frames()[1]; fr = await f.frameElement().then(e => e.boundingBox());
await V(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js");
  await saveLayout({ ...LAYOUT, lab: { casa3d: true }, appliances: [{ id: "caffe", nome: "Macchina del caffè", power: "sensor.macchina_caffe_potenza", switch: "switch.macchina_caffe", threshold: 300 }] }); location.hash = "casa3d"; });
await pausa(4000);
const f0 = await V(async () => Object.keys((await import("./js/casa3d/dati.js")).D.dati.piani)[0]);
const cam = (pos, tg) => V(async ([pos, tg]) => { const v = await import("./js/casa3d/vista3d.js"); v.V.camera.position.set(...pos); v.V.controls.target.set(...tg); v.V.controls.update(); }, [pos, tg]);
const stati = c => V(c => window.parent.mockStati({ c }), c);
const accendi = (on, k) => stati(Object.fromEntries((k ? [k] : LUCI).map(k => { const i = LUCI.indexOf(k); return ["light.p_" + k, { "+": { s: on ? "on" : "off", a: on ? { rgb_color: COL[i % COL.length], brightness: 230 } : { rgb_color: null, brightness: null } } }]; })));
const muri = async m => { await V(async m => { localStorage.setItem("nduja_c3muri", m); (await import("./js/core.js")).render(true); }, m); await pausa(2500); };

/* ---------- la casa: la camera diventa la cameretta, un giardino a est; tolgo i mobili della camera ---------- */
await V(async f0 => { const d = await import("./js/casa3d/dati.js"), R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  d.muta(dd => { const P = dd.piani[f0]; dd.cfg = { ...dd.cfg, terreno: "prato" };
    P.mobili = P.mobili.filter(m => !(m.x < 5.2 && m.y > 5.6) && !(m.x > 8 && m.y > 5.6));
    P.stanze.push({ id: "gia", nome: "Giardino", pav: "prato", fuori: "giardino", pts: R(13.4, 0, 22, 10) }); }); }, f0);
await pausa(1200);

/* ---------- posa tutti gli oggetti nuovi ---------- */
const POSTI = [
  /* soggiorno (0–6 × 0–5.6): divano, tavolino e TV a y 1.3, tavolo a (3, 4.1) */
  ["lampadario_bracci", 2.4, 1.3], ["binario_orientabili", 3, 2.75], ["applique_su_giu", 5.9, 3.2], ["piantana_indiretta", .4, 2.6], ["segnapasso_parete", 4.6, 5.5], ["sospensione_multipla", 3, 4.1],
  /* corridoio e lavanderia */
  ["plafoniera_anello", 7.2, 5], ["faretto_incasso", 9.5, 5], ["faretto_incasso", 10.5, 5], ["faretto_incasso", 11.5, 5], ["lampadina_nuda", 11.6, 2.4],
  /* cucina (6–10.2 × 0–4.4): piano di lavoro a y 0.45, isola a (8.1, 2.45) */
  ["controsoffitto", 8.1, 2.45], ["led_sottopensile", 9.25, .3], ["macchina_caffe", 6.95, .3], ["macinacaffe", 7.28, .26], ["moka", 7.62, .28],
  /* cameretta (0–5.2 × 5.6–10) */
  ["letto_casetta", .6, 7.6], ["culla", 2.1, 9.5], ["giostrina", 2.1, 9.5], ["baldacchino", 2.1, 9.9], ["fasciatoio", 3.3, 9.65], ["cassettiera_bimbi", 4.55, 9.7], ["luce_notturna", 4.55, 9.7],
  ["mensole_nuvola", 3.3, 9.95], ["armadio_bimbi", 4.5, 5.9], ["tappeto_pista", 2.6, 7.6], ["libreria_frontale", 1.6, 5.82], ["lavagna", 2.9, 6.2], ["poltroncina_bimbi", 4.6, 7.4], ["puff_bimbi", 4.0, 8.0],
  ["ventilatore_luce", 2.6, 7.8], ["abat_jour", 1.25, 9.6],
  /* studio (8–13 × 5.6–10): la seconda cameretta e le lampade da studio */
  ["letto_soppalco", 9, 8.9], ["letto_sponde", 12.4, 8.6], ["box_recinto", 11, 6.4], ["scivolo", 10.6, 8.6], ["seggiolone", 9.5, 6.4], ["scrivania", 12.3, 6.0], ["lampada_scrivania", 12.3, 6.0],
  ["lampada_muro_braccio", 8.1, 7.2], ["profilo_led", 10.5, 9.9], ["plafoniera_quadrata", 10.5, 7.8], ["lampadario_cristallo", 10.5, 6.6],
  /* giardino (13.4–22 × 0–10) */
  ["lampione", 14.2, 1], ["lampione", 14.2, 5], ["lampione", 14.2, 9], ["paletto", 16, 3], ["paletto", 16, 7], ["segnapasso_terra", 15, 2], ["segnapasso_terra", 15, 4], ["segnapasso_terra", 15, 6],
  ["faretto_terra", 18.6, 4.4], ["ulivo", 19.6, 5], ["lucine_albero", 19.6, 5], ["siepe", 21.6, 5], ["lucine_siepe", 21.6, 5], ["cespuglio", 17.5, 9], ["lampada_solare", 17.2, 8.3], ["lampada_solare", 17.9, 8.3],
  ["catenaria", 17.8, 1.4], ["applique_esterno", 13.55, 3], ["proiettore_led", 13.55, 7.5]];
const posati = await V(async ([f0, POSTI]) => { const u = await import("./js/casa3d/arredaui.js"), d = await import("./js/casa3d/dati.js"), out = [];
  for (const [k, x, y] of POSTI) { const m = u.posa(k, [x, y], f0); out.push([k, m?.id || null, m?.ent || null]); }
  /* le misure e le scelte per la prova */
  d.muta(dd => { const M = dd.piani[f0].mobili, di = k => M.filter(m => m.k === k);
    const set = (k, o, i = 0) => { const m = di(k)[i]; if (m) Object.assign(m, o); };
    set("ventilatore_luce", { ent2: "fan.ventilatore_camera", x: 2.6, y: 7.8 }); set("catenaria", { w: 7.6, h: .5, x: 17.8, y: 1.4, a: 0, pali: "si" }); set("lucine_albero", { x: 19.6, y: 5 });
    set("siepe", { w: 6, a: 90, x: 21.6, y: 5 }); set("lucine_siepe", { w: 6, a: 90, x: 21.6, y: 5 }); set("ulivo", { x: 19.6, y: 5 });
    set("sospensione_multipla", { n: "3", x: 3, y: 4.1, a: 0 }); set("binario_orientabili", { n: "5", w: 2.4, a: 0, x: 2.4, y: 2.75 }); set("lampadario_bracci", { n: "6", x: 2.2, y: 1.3 }); set("controsoffitto", { x: 8.1, y: 2.45, a: 0 });
    set("macchina_caffe", { x: 6.95, y: .26, a: 0, q: .9 }); set("macinacaffe", { x: 7.28, y: .24, a: 0, q: .9 }); set("moka", { x: 7.62, y: .3, a: 0, q: .9 }); set("led_sottopensile", { x: 9.25, y: .3, a: 0 });
    set("giostrina", { x: 2.25, y: 9.45, q: .5 }); set("luce_notturna", { x: 4.55, y: 9.7, a: 180, q: .8 }); set("abat_jour", { x: 1.25, y: 9.75, q: 0, h: .5 }); set("lampada_scrivania", { q: .75 });
    for (const [k, i] of [["lampione", 1], ["lampione", 2], ["paletto", 1], ["segnapasso_terra", 1], ["segnapasso_terra", 2], ["lampada_solare", 1]]) { const m = di(k)[i]; if (m) m.ent = "light.p_" + k; }
  });
  return out; }, [f0, POSTI]);
ok(posati.every(x => x[1]), `posati ${posati.length} oggetti: ` + posati.filter(x => !x[1]).map(x => x[0]).join(",") );
/* collegamenti alle luci finte (quelli che la proposta non ha già preso) */
await V(async ([f0, LUCI]) => { const d = await import("./js/casa3d/dati.js"), c = await import("./js/casa3d/catalogo.js");
  d.muta(dd => { for (const m of dd.piani[f0].mobili) if (LUCI.includes(m.k) && (!m.ent || !m.ent.startsWith("light.p_"))) m.ent = "light.p_" + m.k; }); }, [f0, LUCI]);
await pausa(1500);
const caffe = await V(async f0 => { const d = await import("./js/casa3d/dati.js"); return d.piano(f0).mobili.find(m => m.k === "macchina_caffe")?.ent; }, f0);
ok(caffe === "caffe", `☕ la macchinetta si collega da sola alla «Macchina del caffè» della pagina Elettrodomestici (${caffe})`);

/* ---------- nel 3D: tutti costruiti, nessuna forma rotta ---------- */
const nuovi = [...new Set([...LUCI, ...POSTI.map(x => x[0])])].filter(k => !["culla", "ulivo", "siepe", "cespuglio", "scrivania"].includes(k));
const costr = await V(async nuovi => { const v = await import("./js/casa3d/vista3d.js"), out = {};
  for (const it of v.V.arr.items.values()) if (nuovi.includes(it.m.k)) { let n = 0; it.g.traverse(o => { if (o.isMesh) n += o.geometry.attributes.position.count; }); out[it.m.k] = Math.max(out[it.m.k] || 0, n); }
  return out; }, nuovi);
const mancano = nuovi.filter(k => !(costr[k] > 0));
ok(!mancano.length, `tutti gli oggetti nuovi nel 3D (${Object.keys(costr).length})` + (mancano.length ? ": mancano " + mancano.join(", ") : ""));
const anteprime = await V(async () => { const a = await import("./js/casa3d/arreda.js"), c = await import("./js/casa3d/catalogo.js");
  return c.tipi().filter(k => ["luci", "fuori", "bimbi", "cucina"].includes(c.def(k).cat)).map(k => [k, (a.anteprima(k).match(/<path|<circle/g) || []).length]); });
ok(anteprime.every(([, n]) => n >= 2), "anteprime del catalogo disegnate (" + anteprime.filter(([, n]) => n < 2).map(x => x[0]).join(",") + ")");
const cats = await V(async () => (await import("./js/casa3d/catalogo.js")).CATEGORIE().map(c => c[0]));
ok(cats.includes("fuori"), "nuova categoria «🏮 Luci da fuori»");

/* ---------- 💡 accese: colore giusto su paralumi, neon e aloni, luce vera ---------- */
await stati({ "sun.sun": { "+": { s: "below_horizon", a: { elevation: -20, azimuth: 300 } } } });
await accendi(true); await pausa(1500);
const luci = () => V(async LUCI => { const v = await import("./js/casa3d/vista3d.js"), out = {};
  for (const it of v.V.arr.items.values()) { if (!LUCI.includes(it.m.k) || out[it.m.k]) continue;
    const em = [...(it.acc.par || []), ...(it.acc.neo || [])], al = it.acc.alo || [];
    const l = v.V.luci.find(x => x.lampada === it.m.id);
    out[it.m.k] = { em: em.length ? Math.max(...em.map(m => m.emissiveIntensity)) : -1, col: em[0] ? [em[0].emissive.r, em[0].emissive.g, em[0].emissive.b].map(x => +x.toFixed(2)) : null,
      alo: al.length ? al.every(m => m.visible) : null, vera: l ? +(l.b || 0).toFixed(2) : null }; }
  return out; }, LUCI);
let L1 = await luci();
const spente = LUCI.filter(k => !(L1[k]?.em > .5));
ok(!spente.length, `tutte le luci nuove accese col paralume, i bulbi o i neon illuminati (${LUCI.length})` + (spente.length ? ": " + spente.join(", ") : ""));
const conAlo = LUCI.filter(k => L1[k]?.alo != null);
ok(conAlo.every(k => L1[k].alo), `alone visibile da accese: ${conAlo.join(", ")}`);
const vere = LUCI.filter(k => L1[k]?.vera > 0);
ok(vere.length >= 25, `luce vera nel 3D da ${vere.length} oggetti (senza: ${LUCI.filter(k => !(L1[k]?.vera > 0)).join(", ")})`);
/* il colore del materiale è lineare: confronto con il colore della luce passato da sRGB a lineare */
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
const colOk = LUCI.filter(k => { const c = L1[k]?.col, i = LUCI.indexOf(k), t = COL[i % COL.length].map(lin), mc = Math.max(...c || [1]), mt = Math.max(...t); return c && c.every((v, j) => Math.abs(v / mc - t[j] / mt) < .06); });
ok(colOk.length === LUCI.length, `il colore della luce arriva al paralume (${colOk.length}/${LUCI.length})` + (colOk.length < LUCI.length ? ": " + LUCI.filter(k => !colOk.includes(k)).map(k => k + JSON.stringify(L1[k]?.col)).join(" ") : ""));
/* 🌀 ventilatore e giostrina */
await stati({ "fan.ventilatore_camera": { "+": { s: "on", a: { percentage: 66 } } } }); await pausa(900);
const giro = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"), r = {}; for (const it of v.V.arr.items.values()) { if (it.giri?.pale) r.pale = it.giri.pale.rotation.y; if (it.giri?.gio) r.gio = it.giri.gio.rotation.y; } return { r, n: v.V.giri.length }; });
const g1 = await giro(); await pausa(700); const g2 = await giro();
ok(g1.r.pale !== g2.r.pale, `ventilatore acceso: le pale girano (${g1.r.pale?.toFixed(2)} → ${g2.r.pale?.toFixed(2)})`);
ok(g1.r.gio !== g2.r.gio, `giostrina con la luce accesa: gira`);
await stati({ "fan.ventilatore_camera": { "+": { s: "off" } } }); await accendi(false, "giostrina"); await pausa(700);
const g3 = await giro(); await pausa(500); const g4 = await giro();
ok(g3.r.pale === g4.r.pale && g3.r.gio === g4.r.gio, "ventilatore spento e luce della giostrina spenta: fermi");
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "giostrina").ent = "media_player.echo_cucina"; }); }, f0);
await stati({ "media_player.echo_cucina": { "+": { s: "playing" } } }); await pausa(1200);
const g5 = await giro(); await pausa(600); const g6 = await giro();
ok(g5.r.gio !== g6.r.gio, "giostrina collegata a un media player che suona: gira");
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "giostrina").ent = "light.p_giostrina"; }); }, f0);
await accendi(true, "giostrina"); await pausa(1000);
await stati({ "fan.ventilatore_camera": { "+": { s: "on", a: { percentage: 66 } } } });

/* ---------- ☕ macchinetta: spenta, accesa (spia e vapore), in erogazione (il caffè scende) ---------- */
const kaf = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); for (const it of v.V.arr.items.values()) if (it.m.k === "macchina_caffe")
  return { led: it.acc.led?.[0]?.emissiveIntensity ?? -1, vap: it.acc.vap?.[0]?.visible, caf: it.acc.caf?.[0]?.visible, giri: v.V.giri.some(g => g.ces === it.giri?.vap) }; });
let k0 = await kaf();
ok(k0 && k0.led === 0 && !k0.vap && !k0.caf, "☕ spenta: spia spenta, niente vapore né caffè");
await stati({ "switch.macchina_caffe": { "+": { s: "on" } }, "sensor.macchina_caffe_potenza": { "+": { s: "3" } } }); await pausa(1000);
k0 = await kaf(); ok(k0.led > 0 && k0.vap && !k0.caf && k0.giri, "☕ accesa: spia accesa e filo di vapore che gira, niente caffè");
await stati({ "sensor.macchina_caffe_potenza": { "+": { s: "1250" } } }); await pausa(1000);
k0 = await kaf(); ok(k0.led > 0 && k0.vap && k0.caf, "☕ in erogazione (1250 W, sopra la soglia di 300): il caffè scende");

/* ---------- ▭ controsoffitto: tre modi, con i muri tagliati resta un'ombra ma i neon si vedono ---------- */
const cs = () => V(async () => { const v = await import("./js/casa3d/vista3d.js"); for (const it of v.V.arr.items.values()) if (it.m.k === "controsoffitto") return { fan: it.fantasma, neo: (it.acc.neo || []).length, par: (it.acc.par || []).length, alo: (it.acc.alo || []).length, em: Math.max(0, ...[...(it.acc.neo || []), ...(it.acc.par || [])].map(m => m.emissiveIntensity)), q: it.m.q }; });
const csC = await cs(); ok(csC.neo > 0 && csC.em > .5 && !csC.fan, `controsoffitto «neon a vista» acceso (q ${csC.q} m)`);
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "controsoffitto").modo = "gola"; }); }, f0); await pausa(1200);
const csG = await cs(); ok(csG.alo === 1 && csG.neo > 0 && csG.em > .5, "controsoffitto «LED in gola»: LED accesi e alone sul soffitto");
await cam([12.8, 5.4, -1.8], [8.6, 2.6, 2.6]); await pausa(800); await foto("40-controsoffitto-gola", f.locator(".c33tela"));
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "controsoffitto").modo = "faretti"; }); }, f0); await pausa(1200);
const csF = await cs(); ok(csF.par === 1 && csF.em > .5, "controsoffitto «faretti a incasso» accesi");
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "controsoffitto").modo = "neon"; }); }, f0); await pausa(1000);
/* cambiare lo spessore tiene la cima al soffitto */
const hq = await V(async f0 => { const d = await import("./js/casa3d/dati.js"), u = await import("./js/casa3d/arredaui.js"), c = await import("./js/casa3d/catalogo.js"), m = d.piano(f0).mobili.find(m => m.k === "controsoffitto");
  const x0 = c.misure(m); u.A.f = f0; u.A.sel = m.id; window.ACT_ = (await import("./js/core.js")).ACT; window.ACT_.c3mobPiu({ dataset: { k: "h", d: "0.05" } });
  const x1 = c.misure(d.piano(f0).mobili.find(q => q.id === m.id)); u.A.sel = null; return [x0.q + x0.h, x1.q + x1.h, x1.h]; }, f0);
ok(Math.abs(hq[0] - hq[1]) < .011 && Math.abs(hq[2] - .25) < .01, `controsoffitto più spesso (25 cm): la cima resta al soffitto (${hq[0].toFixed(2)} → ${hq[1].toFixed(2)} m)`);
await muri("tagliata");
const csT = await cs(); ok(csT.fan && csT.neo > 0 && csT.em > .5, "muri tagliati: il controsoffitto è un'ombra trasparente, i neon accesi si vedono");
await muri("intera");

/* ---------- 📸 le foto: luci calde, come di sera ---------- */
await stati(Object.fromEntries(LUCI.map(k => ["light.p_" + k, { "+": { s: "on", a: { rgb_color: k === "luce_notturna" ? [255, 170, 90] : k === "catenaria" || k === "lucine_siepe" || k === "lucine_albero" ? [255, 205, 130] : [255, 214, 170], brightness: k === "luce_notturna" ? 120 : 220 } } }])));
await stati({ "sun.sun": { "+": { s: "below_horizon", a: { elevation: -12, azimuth: 280 } } } }); await pausa(800);
/* la cameretta di sera: accese solo la luce del ventilatore (bassa), la luce notturna e la giostrina */
await stati(Object.fromEntries(["abat_jour", "lampadario_cristallo", "plafoniera_quadrata", "profilo_led", "lampada_muro_braccio", "lampada_scrivania"].map(k => ["light.p_" + k, { "+": { s: "off" } }])));
await stati({ "light.p_ventilatore_luce": { "+": { s: "on", a: { rgb_color: [255, 206, 150], brightness: 110 } } } });
await cam([5.0, 3.0, 5.9], [2.1, .4, 8.4]); await pausa(1200); await foto("10-cameretta", f.locator(".c33tela"));
await cam([4.6, 2.4, 9.6], [1.6, 1, 6.6]); await pausa(900); await foto("11-cameretta-letto", f.locator(".c33tela"));
await cam([5.75, 1.75, 4.9], [1.6, 1.75, 1.3]); await pausa(900); await foto("20-soggiorno-luci", f.locator(".c33tela"));
await cam([10.1, 1.45, 4.35], [6.4, 1.2, .3]); await pausa(900); await foto("30-cucina-caffe", f.locator(".c33tela"));
/* il controsoffitto si guarda dall'alto con i muri tagliati: lui è un'ombra, i neon accesi sotto si vedono */
await muri("tagliata");
await cam([9.3, 6.4, 5.6], [7.9, .5, 1.6]); await pausa(1200); await foto("32-cucina-controsoffitto-neon", f.locator(".c33tela"));
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "controsoffitto").modo = "faretti"; }); }, f0); await pausa(1300);
await foto("33-cucina-controsoffitto-faretti", f.locator(".c33tela"));
await V(async f0 => { const d = await import("./js/casa3d/dati.js"); d.muta(dd => { dd.piani[f0].mobili.find(m => m.k === "controsoffitto").modo = "neon"; }); }, f0);
await muri("intera");
await cam([7.25, 1.2, .95], [6.95, 1.02, .3]); await pausa(900); await foto("31-caffe-vicino", f.locator(".c33tela"));
await cam([12.8, 2.3, 5.9], [9.6, .8, 8.6]); await pausa(900); await foto("35-studio-luci", f.locator(".c33tela"));
/* 🏠 la casa completa di sera: le luci da fuori accese */
await f.locator('[data-act="c3tutti"][data-v="casa"]').click(); await pausa(3500);
const comp = await V(async () => { const v = await import("./js/casa3d/vista3d.js"), K = []; for (const it of v.V.arr?.items.values() || []) K.push(it.m.k);
  const lamp = [...(v.V.arr?.items.values() || [])].find(it => it.m.k === "lampione"); return { f: v.V.f, k: [...new Set(K)], em: lamp ? Math.max(...(lamp.acc.par || []).map(m => m.emissiveIntensity)) : -1, vere: v.V.luci.filter(l => l.b > 0 && l.lampada).length }; });
ok(comp.f === "#" && comp.k.includes("lampione") && comp.k.includes("catenaria") && !comp.k.includes("letto_casetta") && comp.em > .5, `«🏠 Completa»: dentro solo le cose di fuori, lampioni accesi (${comp.k.length} tipi, ${comp.vere} luci vere)`);
await cam([27, 4.2, 11.5], [16.5, 1.2, 4.6]); await pausa(1200); await foto("50-giardino-sera", f.locator(".c33tela"));
await cam([18.2, 2.0, -3.2], [18, 1.6, 3.5]); await pausa(1000); await foto("51-catenaria-sera", f.locator(".c33tela"));
/* la pianta 2D del piano con le cose nuove */
await V(async () => { const { sSet, render } = await import("./js/core.js"); sSet("c3tutti", "0"); render(true); }); await pausa(2500);
if (PASSI !== "foto") {
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(900);
  await f.locator('[data-act="c3tool"][data-v="mobili"]').click(); await pausa(800);
  const n2 = await f.locator(".c3mob").count(); ok(n2 > 70, `pianta 2D: ${n2} mobili disegnati dall'alto`);
  await foto("60-pianta");
  await f.locator('[data-act="c3mobCat"][data-v="fuori"]').click(); await pausa(400); ok(await f.locator(".c3mobt").count() === 11, "pannello «🏮 Luci da fuori»: 11 oggetti (0.8.39: anche la plafoniera da esterno)"); await foto("61-catalogo-fuori");
  await f.locator('[data-act="c3mobCat"][data-v="bimbi"]').click(); await pausa(400); await foto("62-catalogo-bimbi");
  await f.locator('[data-act="c3mobCat"][data-v="luci"]').click(); await pausa(400); await foto("63-catalogo-luci");
  /* tutte le anteprime nuove in una griglia, per guardarle */
  await V(async nuovi => { const a = await import("./js/casa3d/arreda.js"), c = await import("./js/casa3d/catalogo.js"), g = document.createElement("div"); g.id = "griglia029";
    g.style.cssText = "position:fixed;inset:0;z-index:9999;background:#1d2330;display:grid;grid-template-columns:repeat(9,1fr);gap:4px;padding:6px;overflow:auto";
    g.innerHTML = nuovi.map(k => `<div style="background:#2a3142;border-radius:8px;padding:4px;color:#ddd;font:10px sans-serif;text-align:center"><div style="height:80px">${a.anteprima(k)}</div>${c.def(k).n}</div>`).join("");
    document.body.append(g); g.querySelectorAll("svg").forEach(s => { s.style.width = "100%"; s.style.height = "100%"; }); }, [...nuovi, "moka", "macinacaffe"].filter((k, i, A) => A.indexOf(k) === i));
  await pausa(400); await foto("65-anteprime"); await V(() => document.getElementById("griglia029")?.remove());
  /* scheda del ventilatore: due collegamenti */
  const ven = await V(async f0 => (await import("./js/casa3d/dati.js")).piano(f0).mobili.find(m => m.k === "ventilatore_luce").id, f0);
  await V(async id => { const u = await import("./js/casa3d/arredaui.js"); u.A.sel = id; u.A.ridisegna?.(); (await import("./js/core.js")).render(true); }, ven); await pausa(800);
  ok(await f.locator('[data-act="c3mobLega2"]').count() === 1, "scheda del ventilatore con luce: «🌀 Ventilatore collegato»"); await foto("64-scheda-ventilatore");
  await f.locator('[data-act="edToggle"]').first().click(); await pausa(1200);
  /* spente: niente alone, niente bagliore */
  await accendi(false); await pausa(1200); L1 = await luci();
  ok(LUCI.every(k => !(L1[k]?.em > 0)) && conAlo.every(k => L1[k]?.alo === false), "spente: paralumi, neon e aloni spenti");
  /* «Riduci movimento»: le pale stanno ferme */
  await accendi(true, "ventilatore_luce"); await p.emulateMedia({ reducedMotion: "reduce" }); await V(async () => { const v = await import("./js/casa3d/vista3d.js"); v.V.ver = -1; v.statiCambiati(); }); await pausa(300);
  const r1 = await giro(); await pausa(600); const r2 = await giro();
  ok(r1.r.pale === r2.r.pale, "con «Riduci movimento» le pale non girano");
}
console.log(`\n${falliti ? "✗ " + falliti + " controlli falliti" : "✓ tutto a posto"}${errori ? " · " + errori + " errori" : ""}`);
await b.close();
process.exit(falliti || errori ? 1 : 0);
