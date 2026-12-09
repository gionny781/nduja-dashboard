// Manuale a parte della 🏠 Casa 3D in PDF (italiano e inglese), fatto sul finto Home Assistant di tools/mock (dalla 0.8.20.6).
// Uso, dalla radice del repo (una volta: npm i --no-save playwright-core):
//   node tools/manuale/casa3d.mjs            i due manuali
//   node tools/manuale/casa3d.mjs it         solo l'italiano
// Variabili: CHROME (predefinito /opt/pw-browsers/chromium); Q = qualità JPEG (predefinita 55); HTML=1 lascia l'HTML e le pagine in PNG in tools/manuale/out/.
// Usa lo stesso modello di stampa del manuale principale (modello.css) e scrive in custom_components/nduja_dashboard/frontend/manuale/
// Nduja-casa3d-it.pdf, Nduja-casa3d-en.pdf e la voce «casa3d» di manuale.json (la legge la plancia: ⚙️ Impostazioni e ⚙️ della Casa 3D).
// Le schermate si fanno ogni volta (sono poche): la casa di esempio su tre piani (mockPiani, mockSottotetto, mockCasa3dDemo).
// Servono pdftotext e pdfinfo (poppler-utils). Ogni PDF deve restare sotto i 6 MB.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, rmSync } from "node:fs";
import { join, extname, resolve, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { TESTI_C3 } from "./testi_casa3d.mjs";

const QUI = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(QUI, "../..");
const DEST = join(ROOT, "custom_components/nduja_dashboard/frontend/manuale"), OUT = join(QUI, "out");
const MAX = 6e6, Q = +(process.env.Q || 55), ORA = "2026-11-25T11:00";
const LINGUE = process.argv.slice(2).filter(l => ["it", "en"].includes(l));
const versione = JSON.parse(readFileSync(join(ROOT, "custom_components/nduja_dashboard/manifest.json"), "utf8")).version;
const oggi = new Date();
const dataISO = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, "0")}-${String(oggi.getDate()).padStart(2, "0")}`;

/* ---------- piccolo server per il finto Home Assistant ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf", ".wav": "audio/wav" };
const server = createServer((req, res) => {
  const p = resolve(ROOT, "." + decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[extname(p)] || "application/octet-stream" }); res.end(readFileSync(p));
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });

/* ---------- le schermate: la casa di esempio su tre piani ---------- */
const CASA = { mockPiani: "1", mockSottotetto: "1", mockCasa3dDemo: "1", nduja_c3q: "alta" };
const ED = '[data-act="edToggle"]';
/* 0.8.21.1: un sottotetto «su misura» (rettangolo 8,9 × 10,7 m, falde da 0 a 2,20 m a 2,60 m dal muro, studio con il soffitto piano) */
const R4 = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ST = (id, nome, pts, x = {}) => ({ id, nome, area: null, pav: "legno_chiaro", pts, ...x });
const CASA_SU = JSON.stringify({ rev: 1, dati: { v: 1, cfg: { muroEst: .3, muroInt: .1, alt: 2.7, nord: 0, solaio: .3, terreno: "prato",
  tetto: { tipo: "padiglione", pend: 30, col: "coppi", falde: [["n", [0, 0], [8.9, 0]], ["e", [8.9, 0], [8.9, 10.7]], ["s", [8.9, 10.7], [0, 10.7]], ["o", [0, 10.7], [0, 0]]].map(([lato, a, b]) => ({ lato, a, b, gronda: 0, punto: { d: 2.6, h: 2.2 } })) } },
  piani: { terra: { stanze: [ST("t1", "Soggiorno", R4(0, 0, 8.9, 5.3), { pav: "legno_scuro" }), ST("t2", "Camera", R4(0, 5.3, 8.9, 10.7))], muri: [], aperture: [] },
    sotto: { mansarda: { min: .3 }, muri: [], aperture: [{ id: "a1", tipo: "porta", x: 4.45, y: 2.6, w: .8, h: 2.1, dav: 0, verso: 1, cern: 1 }],
      stanze: [ST("sn", "Falda nord", R4(0, 0, 8.9, 2.6)), ST("ss", "Falda sud", R4(0, 8.1, 8.9, 10.7)), ST("so", "Falda ovest", R4(0, 2.6, 2.6, 8.1)), ST("se", "Falda est", R4(6.3, 2.6, 8.9, 8.1)), ST("stu", "Studio", R4(2.6, 2.6, 6.3, 8.1), { soff: 2.2 })] } } } });
const SU = { mockPiani: "1", mockSottotetto: "1", mockCasa3d: CASA_SU, nduja_c3q: "alta" };
const SCATTI = {
  completa: { ls: { ...CASA, nduja_c3piano: "terra", nduja_c3tutti: "casa" }, attesa: 5500 },
  planimetria: { ls: { mockCasa3dDemo: "1", mockCasa3dSoloImg: "1", nduja_c3q: "2d", nduja_c3tool: "img" }, clic: ED },
  disegno: { ls: { mockCasa3dDemo: "1", nduja_c3q: "2d", nduja_c3tool: "sposta" }, clic: ED },
  scale: { ls: { ...CASA, nduja_c3piano: "terra", nduja_c3q: "2d", nduja_c3tool: "scalini" }, clic: ED },
  sottotetto: { ls: { ...CASA, nduja_c3piano: "sotto", nduja_c3q: "2d", nduja_c3tool: "sposta" }, clic: ED },
  sottotetto3d: { ls: { ...CASA, nduja_c3piano: "sotto", nduja_c3muri: "intera" }, attesa: 5500 },
  mobili: { ls: { ...CASA, nduja_c3piano: "terra", nduja_c3q: "2d", nduja_c3tool: "mobili", nduja_c3cat: "lavanderia" }, clic: ED },
  vivo: { ls: { ...CASA, nduja_c3piano: "terra" }, attesa: 5500 },
  piani: { ls: { ...CASA, nduja_c3piano: "terra", nduja_c3tutti: "1" }, attesa: 5500 },
  cfg: { ls: { ...CASA, nduja_c3piano: "sotto", nduja_c3q: "2d" }, clic: '[data-act="c3cfg"]', scorri: ".c3mans", alto: 900 },
  sumisura: { ls: { ...SU, nduja_c3piano: "sotto", nduja_c3q: "2d" }, clic: '[data-act="c3cfg"]|.c3sum .lt', scorri: ".c3sur.on", alto: 900 },
  misure: { ls: { ...SU, nduja_c3piano: "sotto", nduja_c3muri: "intera", nduja_c3mis: "1" }, attesa: 5500 },
  misure2d: { ls: { ...SU, nduja_c3piano: "sotto", nduja_c3q: "2d", nduja_c3mis: "1" } },
  sezione: { ls: { ...SU, nduja_c3piano: "sotto" }, clic: '.c33bar [data-act="c3sezione"]', alto: 900, attesa: 2500 },
};
async function scatto(lang, s) {
  const p = await browser.newPage({ viewport: { width: 1180, height: s.alto || 820 }, locale: lang === "en" ? "en-GB" : "it-IT" });
  p.on("pageerror", e => console.log("  PAGEERR", lang, e.message));
  await p.route("**/tools/mock/host.html", async r => { const res = await r.fetch(); let t = await res.text(); if (lang === "en") t = t.replace('<html lang="it">', '<html lang="en">'); r.fulfill({ response: res, body: t }); });
  await p.clock.setFixedTime(new Date(ORA));
  await p.goto(BASE + "/tools/mock/host.html");
  await p.evaluate(ls => { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries({ nduja_manuale: "1", nduja_c3nuova: "1", ...ls })) localStorage.setItem(k, v);
    localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 32, azimuth: 205 }] })); }, s.ls);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(() => { location.hash = "casa3d"; }); await p.waitForTimeout(2500);
  for (const sel of (s.clic || "").split("|").filter(Boolean)) { await f.click(sel).catch(() => console.log("  CLICK FAIL", sel)); await p.waitForTimeout(1000); }
  if (s.scorri) await f.evaluate(sel => document.querySelector(sel)?.scrollIntoView({ block: "center" }), s.scorri);
  await p.waitForTimeout(s.attesa || 900);
  const d = "data:image/jpeg;base64," + (await p.screenshot({ type: "jpeg", quality: Q })).toString("base64");
  await p.close(); return d;
}

/* ---------- testo e HTML (come genera.mjs) ---------- */
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const ul = (L, tag = "ul") => `<${tag}>${L.map(x => `<li>${md(x)}</li>`).join("")}</${tag}>`;
const blocchi = (B, img) => B.map(b => b.h ? `<h3>${md(b.h)}</h3>` : b.p ? `<p>${md(b.p)}</p>` : b.ul ? ul(b.ul) : b.ol ? ul(b.ol, "ol") : b.nota ? `<div class="nota">${md(b.nota)}</div>`
  : b.img ? `<figure style="width:150mm;margin-left:auto;margin-right:auto"><div class="schermo"><img src="${img[b.img]}" alt=""></div>${b.cap ? `<figcaption>${md(b.cap)}</figcaption>` : ""}</figure>` : "").join("");
function html(lang, T, img, numeri, marcatori) {
  const css = readFileSync(join(QUI, "modello.css"), "utf8"), chili = readFileSync(join(ROOT, "custom_components/nduja_dashboard/frontend/img/chili.svg"), "utf8");
  const mk = id => marcatori ? `<span class="mk">@@${id}@@</span>` : "", n = id => numeri?.[id] ?? "";
  const dataLunga = oggi.toLocaleDateString(lang === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
  const C = T.capitoli;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>'Nduja Dashboard · ${esc(T.titolo)}</title>
<style>${css}
@page{@bottom-left{content:"${T.piede.replace(/"/g, '\\"')} · ${versione}"}}</style></head><body>
<section class="copertina"><div class="cop-logo">${chili}</div><div class="cop-t"><small>'Nduja Dashboard</small><h1>${esc(T.titolo)}</h1><p>${esc(T.sottotitolo)}</p></div>
  <div class="cop-img"><div class="cornice"><img src="${img.completa}" alt=""></div></div>
  <div class="cop-v">${esc(T.versione)} ${esc(versione)} · ${esc(dataLunga)}<br><span>${esc(T.casaFinta)}</span></div></section>
<section class="indice"><h1>${esc(T.indice)}</h1><ol class="toc">${C.map((c, i) => `<li><a href="#c-${c.id}"><span class="ti">${c.icona}</span><span class="tt">${i + 1}. ${esc(c.titolo)}</span><span class="pt"></span><span class="pn">${n("c-" + c.id)}</span></a></li>`).join("")}</ol></section>
${C.map((c, i) => `<section class="cap" id="c-${c.id}">${mk("c-" + c.id)}<div class="capt"><span class="cn">${i + 1}</span><span class="ci">${c.icona}</span><h1>${esc(c.titolo)}</h1></div>${blocchi(c.blocchi, img)}</section>`).join("")}
</body></html>`;
}
function pagineDi(pdf, n) {
  const out = {};
  for (let i = 1; i <= n; i++) { const tx = execFileSync("pdftotext", ["-f", String(i), "-l", String(i), "-layout", pdf, "-"], { encoding: "utf8" }); for (const m of tx.matchAll(/@@([a-z0-9-]+)@@/g)) out[m[1]] ??= i; }
  return out;
}
const numPagine = pdf => +execFileSync("pdfinfo", [pdf], { encoding: "utf8" }).match(/Pages:\s+(\d+)/)[1];
async function stampa(htmlTxt, file) { const p = await browser.newPage(); await p.setContent(htmlTxt, { waitUntil: "load" }); await p.pdf({ path: file, format: "A4", printBackground: true, preferCSSPageSize: true, outline: true, tagged: true }); await p.close(); }

mkdirSync(DEST, { recursive: true }); mkdirSync(OUT, { recursive: true });
const J = existsSync(join(DEST, "manuale.json")) ? JSON.parse(readFileSync(join(DEST, "manuale.json"), "utf8")) : {};
const META = { ...(J.casa3d || {}) };
let errori = 0;
for (const lang of LINGUE.length ? LINGUE : ["it", "en"]) {
  const T = TESTI_C3[lang], img = {};
  process.stdout.write(`== ${lang}: schermate `);
  for (const [k, s] of Object.entries(SCATTI)) { img[k] = await scatto(lang, s); process.stdout.write("."); }
  console.log(" fatto");
  const prova = join(OUT, `c3-prova-${lang}.pdf`), fine = join(DEST, `Nduja-casa3d-${lang}.pdf`);
  await stampa(html(lang, T, img, null, true), prova);
  const N = numPagine(prova), numeri = pagineDi(prova, N), finale = html(lang, T, img, numeri, false);
  if (process.env.HTML) writeFileSync(join(OUT, `casa3d-${lang}.html`), finale);
  await stampa(finale, fine); rmSync(prova, { force: true });
  const byte = statSync(fine).size, pagine = numPagine(fine);
  console.log(`== ${lang}: ${pagine} pagine, ${(byte / 1048576).toFixed(2)} MB → ${fine}`);
  if (byte > MAX) { console.log("  ❌ più di 6 MB: abbassa Q"); errori++; }
  if (pagine !== N) { console.log("  ⚠️ la seconda stampa ha un numero di pagine diverso dalla prima"); errori++; }
  if (process.env.HTML) execFileSync("pdftoppm", ["-r", "45", "-png", fine, join(OUT, `c3-pag-${lang}`)]);
  META[lang] = { byte, pagine, indice: T.capitoli.map(c => c.titolo) };
}
const J2 = existsSync(join(DEST, "manuale.json")) ? JSON.parse(readFileSync(join(DEST, "manuale.json"), "utf8")) : {};
writeFileSync(join(DEST, "manuale.json"), JSON.stringify({ ...J2, casa3d: { versione, data: dataISO, it: META.it, en: META.en } }, null, 1) + "\n");
await browser.close(); server.close();
if (errori) { console.log(`❌ ${errori} problemi: controlla sopra`); process.exit(1); }
console.log("✅ manuale della Casa 3D pronto");
