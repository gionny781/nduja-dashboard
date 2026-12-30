// Manuale di istruzioni in PDF (italiano e inglese), fatto sul finto Home Assistant di tools/mock.
// Uso, dalla radice del repo (una volta: npm i --no-save playwright-core):
//   node tools/manuale/genera.mjs            i due manuali
//   node tools/manuale/genera.mjs it         solo l'italiano
// Variabili: CHROME = percorso di Chromium (predefinito /opt/pw-browsers/chromium); Q = qualità JPEG delle schermate (predefinita 35 dalla 0.8.24: con 36 e la rete Zigbee nella pagina Rete l'italiano arriva a 6,02 MB; 36 dalla 0.8.22: con 38 e la pagina Citofono l'italiano arriva a 6,06 MB; 38 dalla 0.8.21: con 40 e la pagina Cucina l'italiano arriva a 6,03 MB; 40 dalla 0.8.16: con 42 e la pagina Film e TV l'italiano arriva a 6,05 MB; 42 dalla 0.8.13: con 45 e la pagina Carburante l'italiano arriva a 6,05 MB; 45 dalla 0.8.12, prima 48: con 48 voci a 62 si superano i 6 MB, 0.8.5; con 49 a 56 l'italiano arriva a 6,04 MB, 0.8.7; con 51 a 53 l'italiano arriva a 6,06 MB, 0.8.10; con 52 a 50 l'italiano arriva a 6,04 MB, 0.8.11: 48);
//   HTML=1 lascia in tools/manuale/out/ anche l'HTML di stampa e le pagine del PDF in PNG (per controllarle).
//   SCHERMATE: dalla 0.8.12.2 le schermate stanno in tools/manuale/cache/ (nel repo) e si rifanno solo quando serve:
//     - quelle che mancano o la cui ricetta (pagina, clic, layout, qualità…) è cambiata;
//     - quelle delle pagine il cui file js/pages/<id>.js è cambiato dall'ultima volta (git diff);
//     - quelle scritte in RIFAI=clima,home,misure (nomi delle pagine o delle immagini: anatomia, telefono, modifica…);
//     - tutte con RIFAI=tutto (consigliato a ogni versione «grande» o se cambia l'aspetto generale: css, core.js, sfondi).
//     Il PDF si rimonta sempre tutto (indice e numeri di pagina restano giusti).
// Cosa fa: avvia da solo un piccolo server per il finto Home Assistant, legge l'ordine del menu, fa le schermate (tablet in tema scuro,
// qualcuna chiara), riempie il modello di stampa (modello.css), stampa il PDF due volte (la prima per sapere su che pagina cade ogni
// capitolo, la seconda con i numeri giusti nell'indice) e scrive custom_components/nduja_dashboard/frontend/manuale/:
//   Nduja-manuale-it.pdf, Nduja-manuale-en.pdf e manuale.json (versione, data, dimensione, pagine e capitoli: li legge la plancia).
// Servono pdftotext e pdfinfo (poppler-utils). Ogni PDF deve restare sotto i 6 MB: se no lo script si ferma.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, rmSync } from "node:fs";
import { join, extname, resolve, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PAGINE } from "./pagine.mjs";
import { TESTI } from "./testi.mjs";

const QUI = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(QUI, "../..");
const DEST = join(ROOT, "custom_components/nduja_dashboard/frontend/manuale");
const OUT = join(QUI, "out");
const MAX = 6e6, Q = +(process.env.Q || 26);   // 0.8.47: 26, con i canali preferiti della pagina Media a 27 l'italiano arriva a 6,016 MB; 0.8.38: 27, col badge della posta nella Home a 28 l'italiano arriva a 6,002 MB; 0.8.33.1: 28, con il capitolo delle notifiche sull'iPhone a 29 l'italiano arriva a 6,01 MB; 0.8.33: 29, con la pagina Stampante 3D a 31 l'italiano arriva a 6,05 MB; 0.8.27: 31, con il capitolo delle ore di lavoro a 33 l'italiano arriva a 6,03 MB; 0.8.25: 33, con il capitolo della bolletta a 35 l'italiano arriva a 6,06 MB   // 6 MB = 6 milioni di byte (0.8.12: 45, con la schermata delle misure a 48 si superano)
const ORA = "2026-11-25T11:00";            // stessa ora della galleria: un mercoledì mattina col sole
const LINGUE = process.argv.slice(2).filter(l => ["it", "en"].includes(l));
const versione = JSON.parse(readFileSync(join(ROOT, "custom_components/nduja_dashboard/manifest.json"), "utf8")).version;
const oggi = new Date();
const dataISO = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, "0")}-${String(oggi.getDate()).padStart(2, "0")}`;

/* ---------- piccolo server per il finto Home Assistant (come python3 -m http.server) ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf", ".wav": "audio/wav" };
const server = createServer((req, res) => {
  const p = resolve(ROOT, "." + decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[extname(p)] || "application/octet-stream" }); res.end(readFileSync(p));
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });

const casa3d = readFileSync(join(ROOT, "custom_components/nduja_dashboard/frontend/esempio/casa3d.json"), "utf8").replace(/\n/g, "");

/** apre il finto Home Assistant nella lingua giusta; restituisce { p, f } (pagina e frame della plancia) */
async function apri(lang, s, w, h) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, locale: lang === "en" ? "en-GB" : "it-IT" });
  p.on("pageerror", e => console.log("  PAGEERR", lang, s.p, e.message));
  await p.route("**/tools/mock/host.html", async r => {
    const res = await r.fetch(); let t = await res.text();
    if (lang === "en") t = t.replace('<html lang="it">', '<html lang="en">');
    r.fulfill({ response: res, body: t });
  });
  await p.clock.setFixedTime(new Date(s.ora || ORA));
  await p.goto(BASE + "/tools/mock/host.html");
  const ls = { nduja_manuale: "1", nduja_c3nuova: "1", ...(s.ls || {}) };   // le righe «C'è il manuale» e «Novità: la Casa 3D» della Home non servono nelle schermate
  const lay = s.lay === "3d" ? casa3d : s.lay || "";
  await p.evaluate(([lay, chiaro, ls, sess]) => { localStorage.clear(); sessionStorage.clear(); if (lay) localStorage.setItem("mockLayout", lay); if (chiaro) localStorage.setItem("nduja_theme", "light");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); for (const [k, v] of Object.entries(sess)) sessionStorage.setItem(k, v); }, [lay, !!s.chiaro, ls, s.sess || {}]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, s.p); await p.waitForTimeout(1900);
  for (const sel of (s.clic || "").split("|").filter(Boolean)) { await f.click(sel).catch(() => console.log("  CLICK FAIL", s.p, sel)); await p.waitForTimeout(900); }
  if (s.scorri) await f.evaluate(sel => document.querySelector(sel)?.scrollIntoView({ block: "start" }), s.scorri);
  await p.waitForTimeout(s.attesa || 700);
  return { p, f };
}
const jpg = async (p, clip) => "data:image/jpeg;base64," + (await p.screenshot({ type: "jpeg", quality: Q, clip })).toString("base64");

/* ---------- schermate tenute da parte (0.8.12.2): si rifanno solo quelle che servono ---------- */
const CACHE = join(QUI, "cache"), IDX = join(CACHE, "indice.json");
const CI = existsSync(IDX) ? JSON.parse(readFileSync(IDX, "utf8")) : { commit: null, voci: {} };
const RIFAI = new Set(String(process.env.RIFAI || "").split(",").map(x => x.trim()).filter(Boolean));
const TUTTO = RIFAI.has("tutto");
const git = (...a) => { try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return ""; } };
/* pagine cambiate dall'ultima volta che si sono fatte le schermate */
if (CI.commit && !TUTTO) for (const f of git("diff", "--name-only", CI.commit, "HEAD", "--", "custom_components/nduja_dashboard/frontend/js/pages").split("\n").filter(Boolean))
  RIFAI.add(f.split("/").pop().replace(/\.js$/, ""));
let rifatte = 0, tenute = 0;
/** nome: «p:clima» o «misure»…; ricetta: tutto quello che decide com'è la schermata; fare(): la fa davvero (dataURL o { img, … }) */
async function schermata(lang, nome, ricetta, fare) {
  const k = lang + ":" + nome, firma = createHash("sha1").update(JSON.stringify([ricetta, Q])).digest("hex").slice(0, 12), v = CI.voci[k];
  const corto = nome.replace(/^p:/, "");
  if (!TUTTO && v && v.firma === firma && !RIFAI.has(corto) && existsSync(join(CACHE, v.file))) {
    tenute++; const img = "data:image/jpeg;base64," + readFileSync(join(CACHE, v.file)).toString("base64");
    return v.extra ? { ...v.extra, img } : img;
  }
  const r = await fare(), dataUrl = typeof r === "string" ? r : r.img, file = `${lang}/${nome.replace(/[^a-z0-9-]/gi, "_")}.jpg`;
  mkdirSync(join(CACHE, lang), { recursive: true });
  writeFileSync(join(CACHE, file), Buffer.from(dataUrl.split(",")[1], "base64"));
  const extra = typeof r === "string" ? null : Object.fromEntries(Object.entries(r).filter(([x]) => x !== "img"));
  CI.voci[k] = { firma, file, ...(extra ? { extra } : {}) }; rifatte++;
  return r;
}
async function scatto(lang, s, w = 1180, h = 820) { const { p } = await apri(lang, s, w, s.alto || h); const d = await jpg(p); await p.close(); return d; }

/** la Home con i riquadri numerati di «Com'è fatta» (le posizioni vengono dagli elementi veri) */
async function anatomia(lang) {
  const W = 1340, H = 820, { p, f } = await apri(lang, { p: "home" }, W, H);   // più largo: tutte le pillole in alto si vedono
  const box = await f.evaluate(() => {
    const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
    const pill = [...document.querySelectorAll("#strip .pillv")].filter(e => !e.matches(".edt1,.vc1p,.th1")).map(e => e.getBoundingClientRect());
    const th = [...document.querySelectorAll("#strip .th1")].map(e => e.getBoundingClientRect());
    const uni = L => L.length ? [Math.min(...L.map(b => b.left)), Math.min(...L.map(b => b.top)), Math.max(...L.map(b => b.right)) - Math.min(...L.map(b => b.left)), Math.max(...L.map(b => b.bottom)) - Math.min(...L.map(b => b.top))] : null;
    const t = document.getElementById("pageTitle").getBoundingClientRect();
    return [r("#rail"), [t.left, t.top, Math.min(t.width, 180), t.height], r("#strip .edt1"), uni(pill), r("#strip .vc1p"), uni(th)];
  });
  const img = await jpg(p); await p.close();
  return { img, box, W, H };
}

/** immagine della guida (WebP) ripassata in JPEG, così il PDF resta leggero */
async function guida(nome) {
  const p = await browser.newPage({ viewport: { width: 1180, height: 740 } });
  await p.setContent(`<body style="margin:0"><img src="data:image/webp;base64,${readFileSync(join(ROOT, "docs/guida", nome + ".webp")).toString("base64")}" style="display:block"></body>`);
  const d = await jpg(p); await p.close(); return d;
}

/** ordine delle pagine nel menu della plancia (con Natale, che compare solo nel periodo di festa) */
async function menu(lang) {
  /* mockPacchi (0.8.32) e mockApp (0.8.33.1, telefoni con l'app «Nduja Casa»): con tutte le integrazioni «nuove» presenti il menu non mostra la voce «✨ Aggiungi» */
  const { p, f } = await apri(lang, { p: "home", ora: "2026-12-12T11:00", ls: { mockPacchi: "1", mockApp: "1" } }, 1180, 820);
  const L = await f.evaluate(() => [...document.querySelectorAll("#rail .nav[data-id]")].map(b => [b.dataset.id, b.querySelector(".i")?.textContent || "", b.textContent.replace(b.querySelector(".i")?.textContent || "", "").trim()]));
  const titoli = await f.evaluate(async () => { const { PAGES } = await import("./js/core.js"); return Object.fromEntries(Object.entries(PAGES).map(([k, v]) => [k, [v.icon, v.title]])); });
  await p.close();
  return { ordine: L.map(x => x[0]), titoli };
}

/* ---------- testo: **grassetto**, il resto senza HTML ---------- */
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const ul = (L, tag = "ul") => `<${tag}>${L.map(x => `<li>${md(x)}</li>`).join("")}</${tag}>`;

function blocchi(B, img) {
  return B.map(b => {
    if (b.h) return `<h3>${md(b.h)}</h3>`;
    if (b.p) return `<p>${md(b.p)}</p>`;
    if (b.ul) return ul(b.ul);
    if (b.ol) return ul(b.ol, "ol");
    if (b.nota) return `<div class="nota">${md(b.nota)}</div>`;
    if (b.img) return figura(img[b.img], b.cap, b.larga ? "larga" : b.img === "telefono" ? "tel" : "stretta");
    if (b.tab) return `<table><thead><tr>${b.tab.testa.map(x => `<th>${md(x)}</th>`).join("")}</tr></thead><tbody>${b.tab.righe.map(r => `<tr>${r.map(x => `<td>${md(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    if (b.gloss) return `<dl class="gloss">${b.gloss.map(([k, v]) => `<div><dt>${md(k)}</dt><dd>${md(v)}</dd></div>`).join("")}</dl>`;
    if (b.passi) return b.passi.map(x => `<div class="passo"><img src="${img[x.img]}" alt=""><div><h4>${md(x.t)}</h4>${ul(x.ol, "ol")}${x.nota ? `<p class="piccolo">${md(x.nota)}</p>` : ""}</div></div>`).join("");
    return "";
  }).join("");
}
function figura(x, cap, cls) {
  if (!x) return "";
  if (typeof x === "object") {   // con i riquadri numerati
    const { W, H } = x;
    const seg = x.box.map((b, i) => b ? `<span class="seg ${i < 2 ? "dx" : "giu"}" style="left:${b[0] / W * 100}%;top:${b[1] / H * 100}%;width:${b[2] / W * 100}%;height:${b[3] / H * 100}%"><i>${i + 1}</i></span>` : "").join("");
    return `<figure class="larga"><div class="schermo anat"><img src="${x.img}" alt="">${seg}</div>${cap ? `<figcaption>${md(cap)}</figcaption>` : ""}</figure>`;
  }
  return `<figure class="${cls}"><div class="schermo"><img src="${x}" alt=""></div>${cap ? `<figcaption>${md(cap)}</figcaption>` : ""}</figure>`;
}

/* ---------- HTML di stampa ---------- */
function html(lang, T, voci, img, numeri, marcatori) {
  const css = readFileSync(join(QUI, "modello.css"), "utf8");
  const chili = readFileSync(join(ROOT, "custom_components/nduja_dashboard/frontend/img/chili.svg"), "utf8");
  const mk = id => marcatori ? `<span class="mk">@@${id}@@</span>` : "";
  const n = id => numeri?.[id] ?? "";
  const cap = T.capitoli;
  const dataLunga = oggi.toLocaleDateString(lang === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
  const indice = `<section class="indice"><h1>${esc(T.indice)}</h1><ol class="toc">${cap.map((c, i) => `<li><a href="#c-${c.id}"><span class="ti">${c.icona}</span><span class="tt">${i + 1}. ${esc(c.titolo)}</span><span class="pt"></span><span class="pn">${n("c-" + c.id)}</span></a>
      ${c.id === "pagine" ? `<ol class="toc2">${voci.map(v => `<li><a href="#p-${v.id}"><span>${v.icona} ${esc(v.titolo)}</span><span class="pt"></span><span class="pn">${n("p-" + v.id)}</span></a></li>`).join("")}</ol>` : ""}</li>`).join("")}</ol></section>`;
  const pagina = v => `<section class="pg" id="p-${v.id}">${mk("p-" + v.id)}
      <header><span class="ic">${v.icona}</span><div><h2>${esc(v.titolo)}</h2><p>${md(v.t.sotto)}</p></div></header>
      <div class="schermo"><img src="${img["p:" + v.id]}" alt=""></div>
      <div class="col2"><div><h4>${esc(T.serve)}</h4><p>${md(v.t.serve)}</p><h4>${esc(T.sola)}</h4><p>${md(v.t.sola)}</p></div>
        <div><h4>${esc(T.tocchi)}</h4>${ul(v.t.tocchi)}${v.t.consigli?.length ? `<div class="consiglio"><h4>💡 ${esc(T.consigli)}</h4>${ul(v.t.consigli)}</div>` : ""}</div></div></section>`;
  const capitolo = (c, i) => `<section class="cap" id="c-${c.id}">${mk("c-" + c.id)}<div class="capt"><span class="cn">${i + 1}</span><span class="ci">${c.icona}</span><h1>${esc(c.titolo)}</h1></div>
      ${blocchi(c.blocchi, img)}${c.id === "glossario" ? `<div class="colofone"><b>'Nduja Dashboard</b> · ${esc(T.titolo)} · ${esc(T.versione)} ${esc(versione)} · ${esc(dataLunga)}<br>${esc(T.casaFinta)}<br>github.com/gionny781/nduja-dashboard · MIT</div>` : ""}</section>
      ${c.id === "pagine" ? voci.map(pagina).join("") : ""}`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>'Nduja Dashboard · ${esc(T.titolo)}</title>
<style>${css}
@page{@bottom-left{content:"${T.piede.replace(/"/g, '\\"')} · ${versione}"}}</style></head><body>
<section class="copertina"><div class="cop-logo">${chili}</div><div class="cop-t"><small>'Nduja Dashboard</small><h1>${esc(T.titolo)}</h1><p>${esc(T.sottotitolo)}</p></div>
  <div class="cop-img"><div class="cornice"><img src="${img["p:home"]}" alt=""></div></div>
  <div class="cop-v">${esc(T.versione)} ${esc(versione)} · ${esc(dataLunga)}<br><span>${esc(T.casaFinta)}</span></div></section>
${indice}
${cap.map(capitolo).join("")}
</body></html>`;
}

/** su che pagina del PDF cade ogni marcatore (pdftotext, pagina per pagina) */
function pagineDi(pdf, n) {
  const out = {};
  for (let i = 1; i <= n; i++) {
    const tx = execFileSync("pdftotext", ["-f", String(i), "-l", String(i), "-layout", pdf, "-"], { encoding: "utf8" });
    for (const m of tx.matchAll(/@@([a-z0-9-]+)@@/g)) out[m[1]] ??= i;
  }
  return out;
}
const numPagine = pdf => +execFileSync("pdfinfo", [pdf], { encoding: "utf8" }).match(/Pages:\s+(\d+)/)[1];

async function stampa(htmlTxt, file) {
  const p = await browser.newPage();
  await p.setContent(htmlTxt, { waitUntil: "load" });
  await p.pdf({ path: file, format: "A4", printBackground: true, preferCSSPageSize: true, outline: true, tagged: true });
  await p.close();
}

mkdirSync(DEST, { recursive: true }); mkdirSync(OUT, { recursive: true });
const META = existsSync(join(DEST, "manuale.json")) ? JSON.parse(readFileSync(join(DEST, "manuale.json"), "utf8")) : {};
let errori = 0;
for (const lang of LINGUE.length ? LINGUE : ["it", "en"]) {
  const T = TESTI[lang];
  console.log(`== ${lang}: menu`);
  const { ordine, titoli } = await menu(lang);
  /* voci del capitolo 3 nell'ordine del menu; quelle con «dopo» subito dopo la loro pagina, quelle con «fine» in fondo */
  const perId = Object.fromEntries(PAGINE.map(x => [x.id, x]));
  const mancano = ordine.filter(id => !perId[id]);
  if (mancano.length) { console.log("  ⚠️ pagine del menu senza testo nel manuale:", mancano.join(", ")); errori++; }
  const voci = [];
  for (const id of ordine) {
    if (!perId[id]) continue;
    voci.push(perId[id]);
    voci.push(...PAGINE.filter(x => x.dopo === id));
  }
  voci.push(...PAGINE.filter(x => x.fine));
  const fuori = PAGINE.filter(x => !x.dopo && !x.fine && !ordine.includes(x.id));
  if (fuori.length) console.log("  ⚠️ testi di pagine che non sono nel menu (saltati):", fuori.map(x => x.id).join(", "));
  const V = voci.map(x => ({ id: x.id, t: x[lang], titolo: x[lang].titolo || titoli[x.id]?.[1] || x.id, icona: x.icona || titoli[x.id]?.[0] || "•", scatto: x.scatto }));

  console.log(`== ${lang}: schermate (${V.length} pagine)`);
  const img = {};
  const sc = (nome, s, w, h) => schermata(lang, nome, [s, w, h], () => scatto(lang, s, w, h));
  for (const v of V) { img["p:" + v.id] = await sc("p:" + v.id, v.scatto); process.stdout.write("."); }
  img.anatomia = await schermata(lang, "anatomia", ["anatomia"], () => anatomia(lang));
  img.telefono = await sc("telefono", { p: "home", chiaro: true, clic: '#tabbar [data-act="more"]' }, 390, 844);
  img.benvenuto = await sc("benvenuto", { p: "benvenuto", lay: '{"configured":false}' });
  img.modifica = await sc("modifica", { p: "home", clic: '[data-act="edToggle"]' });
  /* 0.8.12: Clima con quattro termostati piccoli in griglia 2×2, in ✏️ Modifica (P/M/G sui riquadri, ↔ ↕ sulle schede) */
  img.misure = await sc("misure", { p: "clima", clic: '[data-act="edToggle"]', scorri: '[data-tri="z:soggiorno"]', lay: JSON.stringify({ configured: true, mode: "auto",
    rooms: { "climate.cucina": "soggiorno", "climate.termostato_corridoio": "soggiorno", "climate.radiatore_lavanderia": "soggiorno" },
    riquadri: { clima: { "climate.soggiorno": "s", "climate.cucina": "s", "climate.termostato_corridoio": "s", "climate.radiatore_lavanderia": "s" } } }) });
  img.aggiungi = await sc("aggiungi", { p: "impostazioni", ls: { mockNoCar: "1", mockVia: "^(sensor|binary_sensor|calendar)\\.f1_|rain_bird|prato_dietro|orto_gocciolatore|zona_siepe" }, clic: "#im-aggiungi>.im1t" });
  img.salvaschermo = await sc("salvaschermo", { p: "impostazioni", ls: { nduja_ssMin: "5", nduja_ssStile: "solare" }, clic: '[data-act="ssProva"] >> nth=0' });
  img.errore = await sc("errore", { p: "home", ls: { mockNoData: "1" }, attesa: 16000 });
  img.esempio = await sc("esempio", { p: "home", sess: { nduja_esempio: "1" }, attesa: 1500 });   // 🏡 casa di esempio, con la fascia in alto
  img.leggibilita = await sc("leggibilita", { p: "impostazioni", ls: { nduja_testo: "1", nduja_contrasto: "1" }, scorri: ".dev1l" });
  for (const g of ["marketplace", "scarica", "riavvia", "integrazione", "apri"]) img["g-" + g] = await guida(`${g}-${lang}`);
  console.log(` fatto (${rifatte} rifatte, ${tenute} tenute da prima)`); rifatte = tenute = 0;

  const prova = join(OUT, `prova-${lang}.pdf`), fine = join(DEST, `Nduja-manuale-${lang}.pdf`);
  await stampa(html(lang, T, V, img, null, true), prova);
  const N = numPagine(prova), numeri = pagineDi(prova, N);
  /* ogni pagina della plancia deve stare in una pagina A4 sola */
  V.forEach((v, i) => { const a = numeri["p-" + v.id], b = i + 1 < V.length ? numeri["p-" + V[i + 1].id] : numeri["c-sumisura"]; if (a && b && b - a > 1) { console.log(`  ⚠️ «${v.titolo}» occupa ${b - a} pagine`); errori++; } });
  const finale = html(lang, T, V, img, numeri, false);
  if (process.env.HTML) writeFileSync(join(OUT, `manuale-${lang}.html`), finale);
  await stampa(finale, fine);
  rmSync(prova, { force: true });
  const byte = statSync(fine).size, pagine = numPagine(fine);
  console.log(`== ${lang}: ${pagine} pagine, ${(byte / 1048576).toFixed(2)} MB → ${fine}`);
  if (byte > MAX) { console.log("  ❌ più di 6 MB: abbassa Q o usa meno schermate"); errori++; }
  if (pagine !== N) { console.log("  ⚠️ la seconda stampa ha un numero di pagine diverso dalla prima"); errori++; }
  if (process.env.HTML) execFileSync("pdftoppm", ["-r", "45", "-png", fine, join(OUT, `pag-${lang}`)]);
  META[lang] = { byte, pagine, indice: T.capitoli.map(c => c.titolo) };
}
writeFileSync(join(DEST, "manuale.json"), JSON.stringify({ versione, data: dataISO, it: META.it, en: META.en, ...(META.casa3d ? { casa3d: META.casa3d } : {}) }, null, 1) + "\n");   // casa3d: il manuale a parte (casa3d.mjs)
/* tieni le schermate di questo giro (solo se il manuale è venuto bene) */
if (!errori) { CI.commit = git("rev-parse", "HEAD") || CI.commit; mkdirSync(CACHE, { recursive: true }); writeFileSync(IDX, JSON.stringify(CI, null, 1) + "\n"); }
await browser.close(); server.close();
if (errori) { console.log(`❌ ${errori} problemi: controlla sopra`); process.exit(1); }
console.log("✅ manuale pronto");
