/* 🌦️ Foto della casa col meteo dinamico (0.8.32, #2).
   L'amministratore carica una foto della casa o della zona (Home → ✏️ → ⚙️ del Meteo). Prima di mandarla a Home Assistant la ripasso in un
   <canvas>: dritta come la vede il telefono, senza i dati della foto (EXIF, posizione), al massimo 1600 px (fotocasa.py la tiene fuori da /local).
   Sopra la foto il meteo è disegnato dal vivo in un <canvas>, con disegni nostri: pioggia, rovesci, neve, grandine, nuvole che passano, nebbia,
   sole, notte con le stelle, temporale con il lampo. Il cielo viene dal meteo di casa (stazione o previsioni, come la scena del Meteo) e da sun.sun.
   Leggero: un solo giro di animazione per tutte le foto, 25 disegni al secondo, fermo quando la pagina non si vede; con «Riduci il movimento»
   o la grafica leggera la foto resta ferma, con un velo di colore e il meteo disegnato una volta sola.
   LAYOUT.home.foto = { file: nome in fotocasa.py, saluto: true (anche come sfondo del saluto) }. Senza foto la scheda Meteo resta com'era. */
import { ACT, CHG, LAYOUT, UI, t, esc, toast, render, tokenHA, menoMoto, leggera, weatherEnt, isAdmin, sicuro } from "./core.js";
import { cambia } from "./edit.js";
import { sole, meteoCielo } from "./scenaenergia.js";

export const fotoCfg = () => { const f = LAYOUT.home?.foto; return f && typeof f === "object" && f.file ? f : null; };
export const fotoNelSaluto = () => !!fotoCfg()?.saluto;

/* ---------- la foto: arriva con l'accesso di Home Assistant, la tengo come blob: ---------- */
const URLS = new Map();
function urlFoto(nome) {
  if (!nome) return null;
  if (URLS.has(nome)) return URLS.get(nome);
  URLS.set(nome, null);
  (async () => {
    try {
      const r = await fetch("/api/nduja_dashboard/fotocasa/file/" + encodeURIComponent(nome), { headers: { Authorization: "Bearer " + await tokenHA() } });
      if (!r.ok) throw new Error(r.status);
      URLS.set(nome, URL.createObjectURL(await r.blob()));
    } catch { URLS.set(nome, ""); }
    render();
  })();
  return null;
}

/* ---------- com'è il cielo adesso ---------- */
/** forza: anteprima nella finestra ⚙️ ("pioggia", "neve", "notte", "temporale", "nebbia", "sole", "nuvole") */
export function cielo(forza) {
  const sl = sole(), m = meteoCielo(weatherEnt());
  let k = m.lampi ? "temporale" : m.cade === "rovesci" ? "rovesci" : m.cade === "pioggia" ? "pioggia" : /neve|nevischio/.test(m.cade || "") ? "neve"
    : m.cade === "grandine" ? "grandine" : m.nebbia ? "nebbia" : m.nubi >= 4 ? "nuvole" : "sereno";
  let notte = !sl.su, nubi = m.nubi, cupo = m.cupo, cop = m.cop;
  const crep = sl.su ? Math.max(0, 1 - Math.abs(sl.el) / 8) : Math.max(0, 1 - Math.abs(sl.el) / 6) * .6;   // alba e tramonto: un velo arancio
  if (forza) {
    const F = { pioggia: ["pioggia", 0, 5, .6, .9], neve: ["neve", 0, 5, .3, .85], notte: ["sereno", 1, 1, 0, .1], temporale: ["temporale", 0, 6, .9, 1],
      nebbia: ["nebbia", 0, 2, .15, .75], sole: ["sereno", 0, 1, 0, .1], nuvole: ["nuvole", 0, 5, .3, .8] }[forza];
    if (F) [k, notte, nubi, cupo, cop] = [F[0], !!F[1], F[2], F[3], F[4]];
    return { k, notte, nubi, cupo, cop, crep: 0 };
  }
  return { k, notte, nubi, cupo, cop, crep };
}
const NOMI = () => ({ pioggia: t("pioggia", "rain"), rovesci: t("rovesci", "showers"), neve: t("neve", "snow"), grandine: t("grandine", "hail"), nebbia: t("nebbia", "fog"),
  nuvole: t("nuvole", "clouds"), temporale: t("temporale", "thunderstorm"), sereno: t("sereno", "clear") });

/** velo di colore sopra la foto: notte, alba e tramonto, nuvole scure, nebbia */
function velo(c) {
  const L = [];
  if (c.notte) L.push("linear-gradient(180deg,rgba(6,12,38,.62),rgba(10,16,40,.45))");
  if (c.crep > 0) L.push(`linear-gradient(180deg,rgba(255,128,70,${(c.crep * .28).toFixed(2)}),rgba(255,170,90,${(c.crep * .12).toFixed(2)}))`);
  if (c.cupo > 0) L.push(`linear-gradient(180deg,rgba(38,44,56,${(c.cupo * .45).toFixed(2)}),rgba(38,44,56,${(c.cupo * .2).toFixed(2)}))`);
  if (c.k === "nebbia") L.push("linear-gradient(180deg,rgba(214,220,228,.38),rgba(214,220,228,.5))");
  if (c.k === "neve" && !c.notte) L.push("linear-gradient(180deg,rgba(225,234,245,.18),rgba(225,234,245,.08))");
  return L.join(",") || "none";
}

/** la foto con il meteo sopra. o = { cls, forza, file } (file: un'altra foto, per l'anteprima) */
export function scenaFoto(o = {}) {
  const f = o.file || fotoCfg()?.file, c = cielo(o.forza), u = urlFoto(f);
  return `<div class="fm1 ${o.cls || ""}" data-fm="${c.k}" aria-hidden="true">${u ? `<img class="fm1i" src="${esc(u)}" alt="" draggable="false">` : `<i class="fm1i fm1x"></i>`}
    <i class="fm1v" style="background:${velo(c)}"></i><canvas class="fm1cv" data-k="${c.k}" data-n="${c.notte ? 1 : 0}" data-nb="${c.nubi}" data-cu="${c.cupo}" data-cp="${c.cop}"></canvas></div>`;
}
export const nomeCielo = k => NOMI()[k] || k;

/* ================= l'animazione: un solo giro per tutte le foto ================= */
const ST = new WeakMap();
let giro = 0, ultimo = 0;
const caso = seme => { let s = seme; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
function passo(ts) {
  giro = 0;
  const C = [...document.querySelectorAll("canvas.fm1cv")];
  if (!C.length || document.hidden) return;
  const fermo = menoMoto() || leggera();
  if (fermo || ts - ultimo >= 38) { ultimo = ts; for (const cv of C) { try { disegna(cv, ts, fermo); } catch (e) { console.warn("nduja foto meteo", e); } } }
  if (!fermo) giro = requestAnimationFrame(passo);
}
export function avvia() { if (!giro) giro = requestAnimationFrame(passo); }
setInterval(avvia, 1000);
document.addEventListener("visibilitychange", avvia);

function nuovo(cv, w, h) {
  const d = cv.dataset, k = d.k, notte = d.n === "1", nb = +d.nb || 0, A = w * h, r = caso(Math.round(w * 7 + h * 3 + 11));
  const pioggia = k === "pioggia" || k === "rovesci" || k === "temporale";
  const s = { key: "", t: 0, gocce: [], fiocchi: [], stelle: [], nubi: [], banchi: [], lampo: 0, pross: 2500 + r() * 4000, saetta: null, r };
  if (pioggia) s.gocce = Array.from({ length: Math.min(k === "rovesci" || k === "temporale" ? 260 : 150, Math.round(A / (k === "pioggia" ? 1500 : 850))) },
    () => ({ x: r() * w * 1.2, y: r() * h, l: 8 + r() * 12, v: .55 + r() * .4, a: .25 + r() * .35 }));
  if (k === "neve" || k === "grandine") s.fiocchi = Array.from({ length: Math.min(k === "neve" ? 130 : 110, Math.round(A / (k === "neve" ? 2200 : 2600))) },
    () => ({ x: r() * w, y: r() * h, z: .4 + r() * .9, f: r() * 6.28, v: .6 + r() * .6 }));
  if (notte && +d.cp < .7) s.stelle = Array.from({ length: Math.min(90, Math.round(A / 2600)) }, () => ({ x: r() * w, y: r() * h * .55, z: .5 + r() * 1.1, f: r() * 6.28 }));
  const quante = k === "nuvole" || pioggia || k === "neve" ? Math.max(4, nb) : k === "sereno" ? Math.min(nb, 3) : k === "nebbia" ? 2 : nb;
  s.nubi = Array.from({ length: quante }, (_, i) => ({ x: r() * w, y: h * (.04 + r() * .26), s: Math.min(w, h) * (.18 + r() * .16), v: 4 + r() * 8 + i }));
  if (k === "nebbia") s.banchi = Array.from({ length: 5 }, (_, i) => ({ x: r() * w, y: h * (.35 + i * .14), s: w * (.45 + r() * .3), v: 6 + r() * 6 }));
  return s;
}
/** una nuvola morbida: tre sbuffi sfumati */
function nuvola(cx, x, y, s, col, a) {
  for (const [dx, dy, k] of [[-.55, .12, .62], [0, 0, .82], [.55, .1, .66], [.2, .22, .6], [-.2, .24, .58]]) {
    const R = s * k, g = cx.createRadialGradient(x + dx * s, y + dy * s, 0, x + dx * s, y + dy * s, R);
    g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(.6, `rgba(${col},${a * .55})`); g.addColorStop(1, `rgba(${col},0)`);
    cx.fillStyle = g; cx.beginPath(); cx.arc(x + dx * s, y + dy * s, R, 0, 6.2832); cx.fill();
  }
}
function disegna(cv, ts, fermo) {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const dpr = Math.min(1.5, window.devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr), d = cv.dataset;
  const key = [d.k, d.n, d.nb, d.cu, d.cp, W, H].join("|");
  let s = ST.get(cv);
  if (!s || s.key !== key) { cv.width = W; cv.height = H; s = nuovo(cv, w, h); s.key = key; s.t = ts; s.fatto = false; ST.set(cv, s); }
  if (fermo && s.fatto) return;
  const dt = fermo ? 0 : Math.min(.1, (ts - s.t) / 1000); s.t = ts;
  const cx = cv.getContext("2d"); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
  const k = d.k, notte = d.n === "1", cupo = +d.cu || 0, sec = ts / 1000;

  /* sole o luna: un alone che respira e raggi lenti */
  if ((k === "sereno" || (k === "nuvole" && cupo < .3)) && !notte) {
    const x = w * .84, y = h * .14, R = Math.min(w, h) * .55, p = fermo ? 1 : 1 + Math.sin(sec * .8) * .06;
    const g = cx.createRadialGradient(x, y, 0, x, y, R * p); g.addColorStop(0, "rgba(255,240,190,.75)"); g.addColorStop(.18, "rgba(255,214,120,.35)"); g.addColorStop(1, "rgba(255,200,90,0)");
    cx.fillStyle = g; cx.fillRect(0, 0, w, h);
    cx.save(); cx.translate(x, y); cx.rotate(fermo ? .2 : sec * .04); cx.fillStyle = "rgba(255,236,170,.07)";
    for (let i = 0; i < 9; i++) { cx.rotate(6.2832 / 9); cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(R * 1.4, -R * .09); cx.lineTo(R * 1.4, R * .09); cx.closePath(); cx.fill(); }
    cx.restore();
  }
  if (notte && s.stelle.length) {
    const x = w * .82, y = h * .16, R = Math.min(w, h) * .07;
    const g = cx.createRadialGradient(x, y, R * .6, x, y, R * 4); g.addColorStop(0, "rgba(220,230,255,.35)"); g.addColorStop(1, "rgba(220,230,255,0)");
    cx.fillStyle = g; cx.fillRect(0, 0, w, h);
    cx.fillStyle = "rgba(240,244,255,.92)"; cx.beginPath(); cx.arc(x, y, R, 0, 6.2832); cx.fill();
    cx.fillStyle = "rgba(10,16,40,.9)"; cx.beginPath(); cx.arc(x + R * .45, y - R * .2, R * .9, 0, 6.2832); cx.fill();   // falce
    for (const q of s.stelle) { const a = fermo ? .7 : .45 + Math.sin(sec * (1.2 + q.z) + q.f) * .35; cx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`; cx.fillRect(q.x, q.y, q.z, q.z); }
  }
  /* nuvole che passano da sinistra a destra */
  const col = notte ? "70,78,98" : cupo > .5 ? "120,128,140" : "248,250,253", an = notte ? .45 : cupo > .5 ? .55 : .62;
  for (const n of s.nubi) { n.x += n.v * dt; if (n.x - n.s * 1.5 > w) n.x = -n.s * 1.5; nuvola(cx, n.x, n.y, n.s, col, an); }
  /* nebbia: banchi bassi e lenti */
  for (const b of s.banchi) { b.x += b.v * dt; if (b.x - b.s > w) b.x = -b.s;
    const g = cx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.s); g.addColorStop(0, "rgba(232,236,242,.42)"); g.addColorStop(1, "rgba(232,236,242,0)");
    cx.fillStyle = g; cx.save(); cx.translate(b.x, b.y); cx.scale(1, .28); cx.translate(-b.x, -b.y); cx.beginPath(); cx.arc(b.x, b.y, b.s, 0, 6.2832); cx.fill(); cx.restore(); }
  /* pioggia: righe inclinate dal vento */
  if (s.gocce.length) {
    const vel = (k === "pioggia" ? 520 : 760) * Math.max(.6, h / 260), vx = vel * .16;
    cx.lineCap = "round"; cx.lineWidth = k === "pioggia" ? 1 : 1.3;
    for (const g of s.gocce) {
      g.y += vel * g.v * dt; g.x -= vx * g.v * dt;
      if (g.y > h + g.l) { g.y = -g.l - s.r() * 30; g.x = s.r() * w * 1.2; }
      if (g.x < -20) g.x += w * 1.2;
      cx.strokeStyle = notte ? `rgba(190,205,235,${g.a})` : `rgba(225,235,250,${g.a + .1})`;
      cx.beginPath(); cx.moveTo(g.x, g.y); cx.lineTo(g.x + g.l * .16, g.y - g.l); cx.stroke();
    }
  }
  /* neve che ondeggia, grandine che rimbalza giù veloce */
  for (const f of s.fiocchi) {
    if (k === "neve") { f.y += 26 * f.v * f.z * dt * Math.max(.7, h / 260); f.x += Math.sin(sec * .9 + f.f) * 10 * dt; }
    else f.y += 300 * f.v * dt * Math.max(.7, h / 260);
    if (f.y > h + 4) { f.y = -4; f.x = s.r() * w; }
    cx.fillStyle = k === "neve" ? `rgba(255,255,255,${(.55 + f.z * .3).toFixed(2)})` : "rgba(236,244,255,.85)";
    cx.beginPath(); cx.arc(f.x, f.y, k === "neve" ? 1 + f.z * 1.6 : 1.4, 0, 6.2832); cx.fill();
  }
  /* temporale: ogni tanto un lampo (saetta e cielo bianco che si spegne) */
  if (k === "temporale" && !fermo) {
    s.pross -= dt * 1000;
    if (s.pross <= 0) { s.lampo = 1; s.pross = 3500 + s.r() * 6000;
      let x = w * (.2 + s.r() * .6), y = 0; const P = [[x, y]]; while (y < h * .7) { y += h * (.06 + s.r() * .08); x += (s.r() - .5) * w * .08; P.push([x, y]); } s.saetta = P; }
    if (s.lampo > 0) {
      cx.fillStyle = `rgba(235,240,255,${(s.lampo * .5).toFixed(2)})`; cx.fillRect(0, 0, w, h);
      if (s.saetta && s.lampo > .45) { cx.strokeStyle = `rgba(255,255,240,${s.lampo.toFixed(2)})`; cx.lineWidth = 2.2; cx.beginPath(); s.saetta.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); cx.stroke(); }
      s.lampo = Math.max(0, s.lampo - dt * 3.2);
    }
  }
  s.fatto = true;
}

/* ================= ⚙️ la foto: carica, togli, anche nel saluto ================= */
let ANT = "";   // anteprima del meteo nella finestra ⚙️ ("" = quello di adesso)
export function sceltaFoto() {
  if (!isAdmin()) return "";
  const f = fotoCfg(), P = [["", t("Adesso", "Now")], ["sole", "☀️"], ["nuvole", "☁️"], ["pioggia", "🌧️"], ["temporale", "⛈️"], ["neve", "❄️"], ["nebbia", "🌫️"], ["notte", "🌙"]];
  return `<div class="fl1">📷 ${t("Foto della casa", "Photo of your home")}</div>
    <p class="small muted" style="margin:0 0 8px">${t("Una foto della casa o della zona nella scheda Meteo: sopra disegno il meteo di adesso (pioggia, neve, nuvole, nebbia, sole, notte con le stelle, temporale col lampo). Prima di mandarla a Home Assistant la raddrizzo e tolgo i dati della foto (anche la posizione). Vale per tutta la casa.", "A photo of your home or area on the Weather card: on top I draw the weather right now (rain, snow, clouds, fog, sun, starry night, thunderstorm with lightning). Before sending it to Home Assistant I straighten it and strip the photo data (location too). It applies to the whole home.")}</p>
    ${f ? `${scenaFoto({ cls: "fm1pv", forza: ANT })}<div class="seg fm1sg" style="margin-top:8px">${P.map(([k, n]) => `<button class="${ANT === k ? "act" : ""}" data-act="fmAnt" data-v="${k}" aria-pressed="${ANT === k}">${n}</button>`).join("")}</div>
      <p class="small muted" style="margin:4px 0 0">${t("Tocca un tempo per vederlo sulla tua foto: è solo un'anteprima.", "Tap a weather to see it on your photo: it's only a preview.")}</p>
      <label class="row" style="gap:8px;margin-top:10px"><input type="checkbox" data-chg="fmSaluto" ${f.saluto ? "checked" : ""}> ${t("Anche come sfondo del saluto", "Also as the greeting background")}</label>` : ""}
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><label class="btn ${f ? "" : "pri"}">📷 ${f ? t("Cambia foto", "Change photo") : t("Scegli una foto", "Choose a photo")}<input type="file" accept="image/*" data-chg="fmFile" hidden></label>
      ${f ? `<button class="btn bad" data-act="fmVia">🗑 ${t("Togli la foto", "Remove the photo")}</button>` : ""}</div>`;
}
const fotoSet = (fn, msg) => cambia(l => { l.home = { ...(l.home || {}) }; const c = l.home.foto = { ...(l.home.foto || {}) }; fn(c); if (!c.file) delete l.home.foto; if (!Object.keys(l.home).length) delete l.home; }, msg);

/** una foto: raddrizzata, senza EXIF né posizione, al massimo 1600 px, JPEG */
async function prepara(file) {
  if (!/^image\//.test(file.type || "image/")) throw new Error(t("serve un'immagine", "an image is needed"));
  if (file.size > 40 * 1024 * 1024) throw new Error(t("file troppo grande", "file too big"));
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    try { await new Promise((ok, ko) => { im.onload = ok; im.onerror = ko; im.src = url; }); }
    catch { throw new Error(t("non riesco ad aprire questa immagine: prova con un JPG o un PNG", "can't open this image: try a JPG or a PNG")); }
    let lato = 1600;
    for (;;) {
      const w = im.naturalWidth || 1600, h = im.naturalHeight || 1000, k = Math.min(1, lato / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const cx = cv.getContext("2d"); cx.fillStyle = "#000"; cx.fillRect(0, 0, W, H); cx.imageSmoothingQuality = "high"; cx.drawImage(im, 0, 0, W, H);
      const b = await new Promise(r => cv.toBlob(r, "image/jpeg", .85));
      if (b && b.size < 5.5 * 1024 * 1024) return b;
      if (lato < 700) throw new Error(t("immagine troppo grande", "image too big"));
      lato = Math.round(lato * .75);
    }
  } finally { URL.revokeObjectURL(url); }
}
async function carica(file) {
  toast("⏳ " + t("Preparo la foto…", "Preparing the photo…"));
  try {
    const b = await prepara(file);
    const r = await fetch("/api/nduja_dashboard/fotocasa", { method: "POST", headers: { Authorization: "Bearer " + await tokenHA(), "Content-Type": "image/jpeg" }, body: b });
    if (!r.ok) throw new Error(r.status === 413 ? t("foto troppo grande", "photo too big") : r.status === 415 ? t("serve un'immagine JPG, PNG o WebP", "a JPG, PNG or WebP image is needed")
      : r.status === 403 ? t("solo gli amministratori", "admins only") : r.status === 404 ? t("riavvia Home Assistant per finire l'aggiornamento di 'Nduja", "restart Home Assistant to finish updating 'Nduja") : String(r.status));
    const j = await r.json(); URLS.set(j.file, URL.createObjectURL(b));
    await fotoSet(c => { c.file = j.file; }, "📷 " + t("Foto della casa salvata", "Home photo saved"));
  } catch (e) { toast(t("Foto non caricata: ", "Photo not uploaded: ") + (e.message || e), true); }
}
CHG.fmFile = el => { const f = el.files?.[0]; el.value = ""; if (f) carica(f); };
CHG.fmSaluto = el => fotoSet(c => { if (el.checked) c.saluto = true; else delete c.saluto; }, el.checked ? "👋 " + t("Foto anche nel saluto", "Photo in the greeting too") : "👋 " + t("Saluto senza foto", "Greeting without photo"));
ACT.fmAnt = el => { ANT = el.dataset.v || ""; render(); };
ACT.fmVia = el => { if (!sicuro(el, t("Tocca ancora per toglierla", "Tap again to remove it"))) return; ANT = ""; fotoSet(c => { delete c.file; }, "🗑 " + t("Foto tolta: torna la scheda di prima", "Photo removed: the card is back as before")); };
export const usaFoto = () => !!fotoCfg() && !UI.ss;
