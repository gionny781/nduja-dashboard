// Prova della 0.8.48 sul finto Home Assistant: 🗺️ mappa con più tracker nelle pagine personalizzate (#53).
// I tasselli di OpenStreetMap qui non si scaricano: li disegna la prova (griglia finta), così si vede la mappa senza internet.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/v0848.mjs [cartella-per-le-schermate]  (L=1 tema chiaro)
import { chromium } from "playwright-core";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765, L = process.env.L ? "-chiaro" : "";
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });

/* tracker inventati (dati finti) */
const ENT = {
  "device_tracker.tag_chiavi": ["home", { friendly_name: "Chiavi di casa", source_type: "gps", latitude: 41.8906, longitude: 12.4911, gps_accuracy: 25, battery_level: 80, last_seen: "@-20m" }],
  "device_tracker.tag_auto": ["not_home", { friendly_name: "Auto di famiglia", source_type: "gps", latitude: 41.9012, longitude: 12.5021, gps_accuracy: 40 }],
  "sensor.tag_auto_battery": ["12", { friendly_name: "Auto di famiglia batteria", device_class: "battery", unit_of_measurement: "%" }],
  "device_tracker.tag_zaino": ["Lavoro", { friendly_name: "Zaino", source_type: "gps", latitude: 41.9135, longitude: 12.5224, gps_accuracy: 15 }],
  "device_tracker.tag_vecchio": ["unknown", { friendly_name: "Tag in cantina", source_type: "gps" }],
};
const TR = ["device_tracker.tag_chiavi", "device_tracker.tag_auto", "device_tracker.tag_zaino", "device_tracker.tag_vecchio"];
const LAY = { configured: true, mode: "auto", customPages: [
  { id: "pos", title: "Posizioni", icon: "🚗", items: TR },
  { id: "altro", title: "Studio", icon: "💼", items: ["sensor.tag_auto_battery"] },
] };
const finto = (z, x, y) => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#f2efe9"/>
  <path d="M0 ${(x * 37 + y * 11) % 256} L256 ${(x * 13 + y * 41) % 256}" stroke="#fff" stroke-width="9"/><path d="M${(x * 29 + y * 7) % 256} 0 L${(x * 5 + y * 23) % 256} 256" stroke="#fcd88a" stroke-width="7"/>
  <rect x="${(x * 17) % 180}" y="${(y * 19) % 180}" width="60" height="44" fill="#c8e6b0"/><rect x="0" y="0" width="256" height="256" fill="none" stroke="#ddd"/>
  <text x="6" y="16" font-size="10" fill="#aaa">${z}/${x}/${y}</text></svg>`;

async function apri({ ls = {}, pagina = "c_pos", w = 1280, h = 1000, lay = LAY } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  await p.route(/wikipedia|wikimedia/, r => r.abort());
  await p.route(/tile\.openstreetmap\.org/, r => { const m = r.request().url().match(/(\d+)\/(\d+)\/(\d+)\.png/); r.fulfill({ contentType: "image/svg+xml", body: finto(+m[1], +m[2], +m[3]) }); });
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, light, ent, lay]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nduja_sfNatale", "0"); if (light) localStorage.setItem("nduja_theme", "light");
    localStorage.setItem("mockEnt", ent); if (lay) localStorage.setItem("mockLayout", lay);
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, !!process.env.L, JSON.stringify(ENT), lay ? JSON.stringify(lay) : ""]);
  await p.reload(); await p.waitForTimeout(2800);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(1800);
  return { p, f, log };
}
const testo = (f, sel) => f.evaluate(s => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " "), sel);
const errori = log => log.filter(l => l.startsWith("PAGEERR"));
const layout = p => p.evaluate(() => JSON.parse(localStorage.getItem("mockLayout") || "{}"));
const clic = async (f, p, sel, ms = 700) => { await f.click(sel); await p.waitForTimeout(ms); };
const zoomT = f => f.evaluate(() => { const im = document.querySelector(".trk1t img"); return im ? +im.src.match(/org\/(\d+)\//)[1] : null; });
/* schermata: la finestra alta quanto la pagina, poi la foto (fullPage ridimensiona a metà e la mappa si ridisegna) */
async function foto(p, f, file) {
  const vp = p.viewportSize(), alto = await f.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
  if (alto > vp.height) { await p.setViewportSize({ width: vp.width, height: alto }); await p.waitForTimeout(900); }
  await p.screenshot({ path: file }); if (alto > vp.height) { await p.setViewportSize(vp); await p.waitForTimeout(500); }
}
const sposta = f => f.evaluate(() => document.querySelector(".trk1p")?.style.left);

/* 1) la pagina con i tracker: mappa, segnaposti, elenco */
for (const [w, h, nome] of [[1280, 1000, "mappa"], [390, 844, "mappa-tel"]]) {
  const { p, f, log } = await apri({ w, h });
  ok(!!(await f.$(".trk1m")), `${nome}: c'è la mappa`);
  ok((await f.$$(".trk1p")).length === 3, `${nome}: 3 segnaposti (quello senza posizione no)`);
  ok((await f.$$(".trk1r")).length === 4, `${nome}: 4 righe nell'elenco`);
  ok((await f.$$('.trk1t img[src*="tile.openstreetmap.org"]')).length > 0, `${nome}: tasselli della mappa caricati`);
  const tx = await testo(f, ".trk1");
  ok(/🔋 80%/.test(tx), `${nome}: batteria dall'attributo (80%)`);
  ok(/🪫 12%/.test(tx), `${nome}: batteria dal sensore con lo stesso nome, bassa (12%)`);
  ok(/senza posizione/.test(tx) && /A casa/.test(tx) && /Fuori casa/.test(tx) && /Lavoro/.test(tx), `${nome}: dove si trova (casa, fuori, zona) e «senza posizione»`);
  ok(/20 min fa/.test(tx), `${nome}: ultimo aggiornamento da last_seen`);
  ok(/\d km|\d+ m\b/.test(tx), `${nome}: distanza da casa`);
  ok(/🚗/.test(await testo(f, ".trk1o")) && /🔑/.test(await testo(f, ".trk1o")), `${nome}: icone automatiche (auto, chiavi)`);
  ok(/OpenStreetMap/.test(tx), `${nome}: attribuzione di OpenStreetMap`);
  if (DIR) await foto(p, f, `${DIR}/${nome}${L}.png`);
  /* ＋ e trascina */
  const z0 = await zoomT(f); await clic(f, p, '[data-act="mtZoom"][data-v="1"]', 500);
  ok((await zoomT(f)) === z0 + 1, `${nome}: ＋ avvicina (${z0} → ${await zoomT(f)})`);
  const x0 = await sposta(f), bx = await (await f.$(".trk1m")).boundingBox();
  await p.mouse.move(bx.x + 60, bx.y + bx.height - 40); await p.mouse.down(); await p.mouse.move(bx.x + 160, bx.y + bx.height - 20, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
  ok((await sposta(f)) !== x0, `${nome}: trascinando la mappa si sposta`);
  /* tocco su una riga: la sceglie e la centra, compare «apri la mappa» */
  await clic(f, p, '.trk1tx[data-id="device_tracker.tag_zaino"]', 700);
  ok(!!(await f.$(".trk1r.on")) && !!(await f.$(".trk1p.on")) && /Zaino: apri la mappa/.test(await testo(f, ".trk1f")), `${nome}: tocco sulla riga → scelto sulla mappa con «apri la mappa»`);
  const cen = await f.evaluate(() => { const m = document.querySelector(".trk1m").getBoundingClientRect(), q = document.querySelector(".trk1p.on").getBoundingClientRect(); return [Math.abs(q.left + q.width / 2 - m.left - m.width / 2), m.height]; });
  ok(cen[0] < 4, `${nome}: lo zaino è al centro della mappa`);
  await clic(f, p, '[data-act="mtTutti"]', 600);
  ok(!(await f.$(".trk1r.on")), `${nome}: ⌂ torna a vederli tutti`);
  /* rotellina */
  if (w > 600) { const z1 = await zoomT(f); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.wheel(0, -600); await p.waitForTimeout(500);
    ok((await zoomT(f)) > z1, `${nome}: la rotellina avvicina`); }
  ok(!errori(log).length, `${nome}: nessun errore`);
  await p.close();
}

/* 2) ✏️: icona scelta a mano, ＋ Aggiungi offre i tracker con la posizione (non quelli del router) */
{ const { p, f, log } = await apri();
  await clic(f, p, '[data-act="edToggle"]', 900);
  await clic(f, p, '[data-act="mtIco"][data-id="device_tracker.tag_zaino"]', 700);
  ok(/Icona sulla mappa/.test(await testo(f, "#sheet")), "✏️: tocco sull'icona → scelta dell'icona");
  await clic(f, p, '#sheet [data-act="mtIcoSet"][data-v="🎒"]', 900);
  ok((await layout(p)).customPages[0].icone?.["device_tracker.tag_zaino"] === "🎒", "✏️: icona salvata nella pagina");
  ok(/🎒/.test(await testo(f, ".trk1o")), "✏️: la mappa mostra l'icona scelta");
  if (DIR) await foto(p, f, `${DIR}/mappa-modifica${L}.png`);
  await clic(f, p, '[data-act="edAdd"]', 900);
  await clic(f, p, '#sheet [data-act="pkDom"][data-v="device_tracker"]', 700);
  const sh = await testo(f, "#sheet");
  ok(/Tracker e posizioni/.test(sh) && /Pixel di Marco/.test(sh), "＋ Aggiungi: c'è «Tracker e posizioni» con i tracker GPS");
  ok(!/Pixel demo/.test(sh) && !/Tablet ospite/.test(sh), "＋ Aggiungi: niente tracker del router");
  await clic(f, p, '#sheet [data-act="edPick"][data-id="device_tracker.pixel_di_marco"]', 900);
  await clic(f, p, '#sheet [data-act="sheetClose"]', 500);
  ok((await f.$$(".trk1p")).length === 4, "aggiunto un tracker: 4 segnaposti");
  await clic(f, p, '[data-act="mtIco"][data-id="device_tracker.tag_zaino"]', 600);
  await clic(f, p, '#sheet [data-act="mtIcoSet"][data-v=""]', 900);
  ok(!(await layout(p)).customPages[0].icone, "✏️: «Automatica» toglie l'icona scelta");
  ok(!errori(log).length, "✏️: nessun errore");
  await p.close(); }

/* 3) chi non usa i tracker: pagina personalizzata come prima, Home e Impostazioni senza errori */
{ const { p, f, log } = await apri({ pagina: "c_altro" });
  ok(!(await f.$(".trk1")) && /Sensori/.test(await testo(f, "#main")), "pagina senza tracker: nessuna mappa, sensori come prima");
  for (const pg of ["home", "impostazioni", "auto"]) { await f.evaluate(id => location.hash = id, pg); await p.waitForTimeout(1300); }
  ok(!errori(log).length, "Home, Impostazioni, Auto: nessun errore");
  await p.close(); }

await b.close();
console.log(fallite ? `\n${fallite} prove fallite` : "\nTutte le prove passate");
process.exit(fallite ? 1 : 0);
