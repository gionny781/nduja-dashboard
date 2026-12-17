/* 'Nduja Dashboard — 🧪 Casa 3D: la planimetria sotto il disegno.
   Si carica una foto, uno screenshot o l'immagine del progetto (JPG, PNG, WebP; il PDF no: si fa uno screenshot della pagina).
   Prima di mandarla a Home Assistant la ripasso in un <canvas>: così è dritta come la vede il telefono (EXIF), non porta con sé i dati
   della foto (posizione GPS, modello del telefono) e resta sotto i 10 MB. Poi si può ruotare, raddrizzare (anche toccando i due capi
   di un muro dritto), ritagliare, schiarire o scurire, spostare sotto il disegno. Niente di tutto questo cambia il file: sono scelte
   salvate col disegno, quindi si annullano e si rifanno.
   📏 Scala: si toccano i due capi di un muro di cui si sa la lunghezza e la si scrive («4,20»): da lì l'immagine è in metri veri.
   Il disegno già fatto sopra la planimetria la segue (si può scegliere di no). */
import { ACT, CHG, t, esc, fnum, toast, render } from "../core.js";
import * as G from "./geometria.js";
import { D, piano, cfg, muta, provvisorio, istantanea, passo, rimetti, caricaFile, urlFile, fileMancante } from "./dati.js";
import { trasformaPiano, trasformaTetto, pianoTettoDi } from "./ridimensiona.js";
import { pannelloBozza } from "./bozza.js";

/** stato del pannello: modo = null | "raddrizza" | "ritaglia"; sposta = trascinare la planimetria; sc = la scala che si sta segnando (pixel dell'immagine) */
export const PL = { modo: null, sposta: false, sc: { a: null, b: null }, dr: { a: null, b: null }, m: "", adatta: true, carico: false, snap: null };
const R2D = 180 / Math.PI;
let EE = null;   // l'editor (per ridisegnare e cambiare strumento senza import circolari)
const ed = () => EE;
/** l'editor si presenta (editor.js) */
export const lega = e => { EE = e; };

/* ---------- dall'immagine (pixel) al disegno (metri) e ritorno ---------- */
export function daImg(img, p) {
  const r = (img.rot || 0) / R2D, c = Math.cos(r), s = Math.sin(r), dx = (p[0] - img.w / 2) * img.s, dy = (p[1] - img.h / 2) * img.s;
  return [img.x + c * dx - s * dy, img.y + s * dx + c * dy];
}
export function aImg(img, q) {
  const r = (img.rot || 0) / R2D, c = Math.cos(r), s = Math.sin(r), dx = q[0] - img.x, dy = q[1] - img.y;
  return [(c * dx + s * dy) / img.s + img.w / 2, (-s * dx + c * dy) / img.s + img.h / 2];
}
const ritaglio = img => Array.isArray(img.crop) && img.crop.length === 4 ? img.crop : [0, 0, img.w, img.h];
/** i quattro angoli della parte visibile dell'immagine, in metri */
export function bordiImg(img) { const [x0, y0, x1, y1] = ritaglio(img); return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => daImg(img, p)); }
export const scalaAttiva = E => !!piano(E.f).img;

/* ---------- disegno dell'immagine nel <svg> ---------- */
/** filtro (contrasto, luminosità, bianco e nero) e ritaglio: vanno nei <defs> della pianta */
export function defsImg(img) {
  if (!img) return "";
  const c = +img.con || 1, l = +img.lum || 1, sl = c * l, ic = (.5 - .5 * c) * l, [x0, y0, x1, y1] = ritaglio(img);
  return `<filter id="c3flt" color-interpolation-filters="sRGB">${img.gr ? `<feColorMatrix type="saturate" values="0"/>` : ""}<feComponentTransfer><feFuncR type="linear" slope="${sl}" intercept="${ic}"/><feFuncG type="linear" slope="${sl}" intercept="${ic}"/><feFuncB type="linear" slope="${sl}" intercept="${ic}"/></feComponentTransfer></filter>
    <clipPath id="c3clip" clipPathUnits="userSpaceOnUse"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/></clipPath>`;
}
export function disegnoImg(g, img, mod, E, aSchermo) {
  EE = E;
  const url = img && mod && img.vedi !== false ? urlFile(img.file) : null;
  E.svg.classList.toggle("c3conimg", !!(img && mod && img.vedi !== false));
  if (!url || url === "x") { if (g.firstChild) g.innerHTML = ""; delete g.dataset.k; return; }   // 0.8.36: senza la chiave, tornando al piano l'immagine si rifà
  const T = aSchermo([img.x, img.y]), k = E.v.k * img.s;
  const tr = `translate(${T[0].toFixed(2)} ${T[1].toFixed(2)}) rotate(${(+img.rot || 0).toFixed(3)}) scale(${k.toFixed(5)}) translate(${-img.w / 2} ${-img.h / 2})`;
  const op = Math.max(.15, Math.min(1, img.op ?? .9)), taglio = PL.modo === "ritaglia" && E.tool === "img";
  const chiave = url + "|" + taglio;
  if (g.dataset.k !== chiave) {
    g.dataset.k = chiave;
    g.innerHTML = (taglio ? `<image class="c3im0" href="${url}" width="${img.w}" height="${img.h}" filter="url(#c3flt)" preserveAspectRatio="none"/>` : "")
      + `<image class="c3im" href="${url}" width="${img.w}" height="${img.h}" filter="url(#c3flt)" clip-path="url(#c3clip)" preserveAspectRatio="none"/>`;
  }
  g.setAttribute("transform", tr);
  g.querySelector(".c3im").setAttribute("opacity", op);
}

/* ---------- segni sopra: la linea della scala, i due punti per raddrizzare, il riquadro del ritaglio ---------- */
export function gestoImg(E, aSchermo, img) {
  EE = E; const out = []; if (!img || !E.modifica) return out;
  const XY = p => aSchermo(daImg(img, p)).map(v => v.toFixed(1)).join(" ");
  const pallino = (p, cls = "") => { const q = aSchermo(daImg(img, p)); return `<circle class="c3mn ${cls}" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="9"/>`; };
  const linea = (a, b, cls, testo) => {
    let s = `<path class="${cls}" d="M${XY(a)}L${XY(b)}"/>`;
    if (testo) { const m = aSchermo(daImg(img, G.lerp(a, b, .5))), u = G.norm(G.sub(aSchermo(daImg(img, b)), aSchermo(daImg(img, a)))), n = G.perp(u);
      let ang = Math.atan2(u[1], u[0]) * R2D; if (ang > 90 || ang < -90) ang += 180; const X = m[0] - n[0] * 18, Y = m[1] - n[1] * 18;
      s += `<text class="c3qs" x="${X.toFixed(1)}" y="${(Y + 5).toFixed(1)}" text-anchor="middle" transform="rotate(${ang.toFixed(1)} ${X.toFixed(1)} ${Y.toFixed(1)})">${esc(testo)}</text>`; }
    return s;
  };
  if (E.tool === "scala") {
    const { a, b } = PL.sc;
    if (a && b) out.push(linea(a, b, "c3sc", fnum(G.dist(a, b), 0) + " px" + (img.scala && !PL.m ? "" : PL.m ? " = " + PL.m + " m" : "")));
    else if (!a && img.scala?.a) out.push(linea(img.scala.a, img.scala.b, "c3sc vecchia", fnum(img.scala.m, 2) + " m"));
    if (a) out.push(pallino(a)); if (b) out.push(pallino(b));
  }
  if (E.tool === "img" && PL.modo === "raddrizza") {
    const { a, b } = PL.dr; if (a && b) out.push(linea(a, b, "c3sc")); if (a) out.push(pallino(a)); if (b) out.push(pallino(b));
  }
  if (E.tool === "img" && PL.modo === "ritaglia") {
    const [x0, y0, x1, y1] = ritaglio(img), P = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    out.push(`<path class="c3crop" d="M${P.map(XY).join("L")}Z"/>`, ...P.map(p => pallino(p, "cr")),
      ...[[(x0 + x1) / 2, y0], [x1, (y0 + y1) / 2], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2]].map(p => { const q = aSchermo(daImg(img, p)); return `<circle class="c3mn2" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="6"/>`; }));
  }
  return out;
}

/* ---------- gesti con la planimetria (chiamati dall'editor) ---------- */
const R = E => (E.ultimoTipo === "touch" ? 22 : 12) / E.v.k;
PL.inizio = (E, g, p) => {
  const img = piano(E.f).img; if (!img) return null;
  const q = aImg(img, p), vicino = (x, rr = R(E)) => x && G.dist(daImg(img, x), p) < rr;
  if (E.tool === "scala") {
    const { a, b } = PL.sc;
    if (vicino(a)) return "scalaA"; if (vicino(b)) return "scalaB";
    if (!a) { PL.sc.a = q; return "scalaA"; } if (!b) { PL.sc.b = q; return "scalaB"; }
    return null;
  }
  if (PL.modo === "raddrizza") {
    const { a, b } = PL.dr;
    if (vicino(a)) return "drittoA"; if (vicino(b)) return "drittoB";
    if (!a) { PL.dr.a = q; return "drittoA"; } if (!b) { PL.dr.b = q; return "drittoB"; }
    return null;
  }
  if (PL.modo === "ritaglia") {
    const [x0, y0, x1, y1] = ritaglio(img), M = { tl: [x0, y0], tr: [x1, y0], br: [x1, y1], bl: [x0, y1], t: [(x0 + x1) / 2, y0], r: [x1, (y0 + y1) / 2], b: [(x0 + x1) / 2, y1], l: [x0, (y0 + y1) / 2] };
    for (const [k, v] of Object.entries(M)) if (vicino(v)) { g.crop = k; g.crop0 = [x0, y0, x1, y1]; return "crop"; }
    return null;
  }
  if (PL.sposta && G.dentro(p, bordiImg(img))) { g.p0 = p; g.base = istantanea(); return "imgSposta"; }
  return null;
};
PL.muovi = (E, g, p) => {
  const img = piano(E.f).img; if (!img) return;
  const q = aImg(img, p);
  if (g.modo === "scalaA") PL.sc.a = q; else if (g.modo === "scalaB") PL.sc.b = q;
  else if (g.modo === "drittoA") PL.dr.a = q; else if (g.modo === "drittoB") PL.dr.b = q;
  else if (g.modo === "crop") {
    let [x0, y0, x1, y1] = g.crop0; const c = g.crop, min = Math.max(40, Math.min(img.w, img.h) * .05);
    const X = Math.max(0, Math.min(img.w, q[0])), Y = Math.max(0, Math.min(img.h, q[1]));
    if (c.includes("l")) x0 = Math.min(X, x1 - min);
    if (c.includes("r")) x1 = Math.max(X, x0 + min);
    if (c.includes("t")) y0 = Math.min(Y, y1 - min);
    if (c.includes("b")) y1 = Math.max(Y, y0 + min);
    const cr = [x0, y0, x1, y1].map(Math.round);
    D.dati = JSON.parse(g.snap); provvisorio(d => { d.piani[E.f].img.crop = cr; });
  } else if (g.modo === "imgSposta") {
    const dd = G.sub(p, g.p0); D.dati = JSON.parse(g.base);
    provvisorio(d => { const im = d.piani[E.f].img; im.x = +(im.x + dd[0]).toFixed(3); im.y = +(im.y + dd[1]).toFixed(3); });
  }
};
PL.fine = (E, g) => {
  if (g.modo === "crop" || g.modo === "imgSposta") { if (g.mosso) passo(g.snap); else rimetti(g.snap); return; }
  if ((g.modo === "drittoA" || g.modo === "drittoB") && PL.dr.a && PL.dr.b) raddrizza(E);
  render();
};
/** ruota la planimetria perché la linea segnata diventi orizzontale o verticale (la più vicina) */
function raddrizza(E) {
  const img = piano(E.f).img, a = daImg(img, PL.dr.a), b = daImg(img, PL.dr.b);
  if (G.dist(a, b) * E.v.k < 30) { PL.dr = { a: null, b: null }; return toast(t("Tocca due punti più lontani, sullo stesso muro.", "Tap two points further apart, on the same wall."), true); }
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * R2D, dest = Math.round(ang / 90) * 90, delta = dest - ang;
  PL.dr = { a: null, b: null }; PL.modo = null;
  if (Math.abs(delta) < .05) return toast("📐 " + t("Era già dritta.", "It was already straight."));
  muta(d => { const im = d.piani[E.f].img; im.rot = +(((im.rot || 0) + delta + 540) % 360 - 180).toFixed(2); });
  toast("📐 " + t(`Raddrizzata di ${fnum(delta, 1)}°`, `Straightened by ${fnum(delta, 1)}°`), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]);
}

/* ---------- pannelli ---------- */
const rng = (k, v, min, max, st, n, val) => `<label class="c3rg"><span>${n}<b>${val}</b></span><input type="range" min="${min}" max="${max}" step="${st}" value="${v}" data-c3img="${k}"></label>`;
export function pannelloImg(E) {
  EE = E; const img = piano(E.f).img;
  if (!img) return `<div class="c3h">🖼️ ${t("Planimetria", "Floor plan")}</div>
    <p class="small muted">${t("Una foto della pianta, uno screenshot o l'immagine del progetto. Dopo segni la scala e ci disegni sopra le stanze.", "A photo of the plan, a screenshot or the project image. Then you set the scale and draw the rooms on top.")}</p>
    ${bottoneFile("btn pri c3big", PL.carico ? "⏳ " + t("Carico…", "Uploading…") : "🖼️ " + t("Carica la planimetria", "Load the floor plan"))}
    <p class="small muted">${t("JPG, PNG o WebP. Il PDF no: aprilo e fai uno screenshot della pagina con la pianta.", "JPG, PNG or WebP. Not PDF: open it and take a screenshot of the page with the plan.")}</p>
    <p class="small muted">${t("Senza planimetria puoi disegnare lo stesso: la griglia è in metri.", "Without a floor plan you can draw anyway: the grid is in metres.")}</p>`;
  const rot = +img.rot || 0, q = Math.round(rot / 90) * 90, fine = +(rot - q).toFixed(1), manca = fileMancante(img.file);
  if (PL.modo === "raddrizza") return `<div class="c3h">📐 ${t("Raddrizza con un muro", "Straighten with a wall")}</div>
    <p class="small">${t("Tocca i due capi di un muro lungo che nella realtà è dritto (orizzontale o verticale). La planimetria gira quel tanto che serve.", "Tap both ends of a long wall that is really straight (horizontal or vertical). The plan rotates as much as needed.")}</p>
    <ol class="c3passi"><li class="${PL.dr.a ? "ok" : ""}">${t("Primo capo", "First end")}</li><li class="${PL.dr.b ? "ok" : ""}">${t("Secondo capo", "Second end")}</li></ol>
    <button class="btn sm" data-act="c3modoImg" data-v="">✕ ${t("Lascia stare", "Never mind")}</button>`;
  if (PL.modo === "ritaglia") return `<div class="c3h">✂️ ${t("Ritaglia", "Crop")}</div>
    <p class="small">${t("Trascina gli angoli e i lati del riquadro per tenere solo la pianta (via margini, scritte e cartiglio).", "Drag the corners and sides of the box to keep just the plan (no margins, text or title block).")}</p>
    <div class="row c3rw"><button class="btn sm pri" data-act="c3modoImg" data-v="">✓ ${t("Fatto", "Done")}</button>${img.crop ? `<button class="btn sm" data-act="c3senzaTaglio">↺ ${t("Tutta l'immagine", "Whole image")}</button>` : ""}</div>`;
  return `<div class="c3h">🖼️ ${t("Planimetria", "Floor plan")}</div>
    ${manca ? `<p class="small c3warn">⚠️ ${t("Il file della planimetria non si trova più in Home Assistant: caricala di nuovo.", "The floor plan file is no longer in Home Assistant: load it again.")}</p>` : ""}
    ${img.scala ? `<p class="small muted">📏 ${t("Scala", "Scale")}: 1 m = ${fnum(1 / img.s, 0)} px · <a class="lnk" data-act="c3tool" data-v="scala">${t("rifalla", "redo it")}</a></p>`
      : `<p class="small c3warn">📏 ${t("Scala non ancora segnata: le misure non sono quelle vere.", "Scale not set yet: measurements aren't the real ones.")} <button class="btn sm pri" data-act="c3tool" data-v="scala">${t("Segna la scala", "Set the scale")}</button></p>`}
    ${pannelloBozza(E.f)}
    <div class="c3lbl">${t("Ruota e raddrizza", "Rotate and straighten")}</div>
    <div class="row c3rw"><button class="btn sm" data-act="c3ruota" data-v="-90">↺ 90°</button><button class="btn sm" data-act="c3ruota" data-v="90">↻ 90°</button><button class="btn sm" data-act="c3modoImg" data-v="raddrizza">📐 ${t("Con un muro", "With a wall")}</button></div>
    ${rng("fine", fine, -20, 20, .1, t("Di poco", "Fine"), (fine > 0 ? "+" : "") + fnum(fine, 1) + "°")}
    <div class="row c3rw"><button class="btn sm" data-act="c3modoImg" data-v="ritaglia">✂️ ${t("Ritaglia", "Crop")}</button><button class="btn sm ${PL.sposta ? "pri" : ""}" data-act="c3spostaImg" aria-pressed="${PL.sposta}">✋ ${t("Sposta la planimetria", "Move the floor plan")}</button></div>
    <div class="c3lbl">${t("Per vederla meglio", "To see it better")}</div>
    ${rng("con", +img.con || 1, .5, 3, .05, t("Contrasto", "Contrast"), fnum((+img.con || 1) * 100, 0) + "%")}
    ${rng("lum", +img.lum || 1, .5, 1.5, .05, t("Luminosità", "Brightness"), fnum((+img.lum || 1) * 100, 0) + "%")}
    ${rng("op", img.op ?? .9, .15, 1, .05, t("Quanto si vede", "Visibility"), fnum((img.op ?? .9) * 100, 0) + "%")}
    <button class="ck1 ${img.gr ? "on" : ""} c3ck" data-act="c3grigio"><span class="bx"></span><span class="tx"><b>${t("Bianco e nero", "Black and white")}</b></span></button>
    <div class="row c3rw c3sp"><button class="btn sm" data-act="c3vediImg">${img.vedi === false ? "👁 " + t("Mostra", "Show") : "🙈 " + t("Nascondi", "Hide")}</button>${bottoneFile("btn sm", "🔄 " + (PL.carico ? t("Carico…", "Uploading…") : t("Sostituisci", "Replace")))}<button class="btn sm bad" data-act="c3togliImg">🗑 ${t("Togli", "Remove")}</button></div>
    <p class="small muted">${t("Sono solo scelte di come vederla: il file resta com'è e ↶ le annulla.", "These only change how it looks: the file stays as it is and ↶ undoes them.")}</p>`;
}
export function pannelloScala(E) {
  EE = E; const P = piano(E.f), img = P.img;
  if (!img) return `<div class="c3h">📏 ${t("Scala", "Scale")}</div>
    <p class="small muted">${t("Senza planimetria disegni già in metri: la scala serve per far combaciare la planimetria con le misure vere.", "Without a floor plan you already draw in metres: the scale makes the floor plan match the real measurements.")}</p>
    <button class="btn sm pri" data-act="c3tool" data-v="img">🖼️ ${t("Carica la planimetria", "Load the floor plan")}</button>`;
  const { a, b } = PL.sc, haDisegno = P.stanze.length || P.muri.length || P.aperture.length;
  return `<div class="c3h">📏 ${t("Scala", "Scale")}</div>
    <ol class="c3passi"><li class="${a ? "ok" : ""}">${t("Tocca un capo di un muro di cui sai la lunghezza (meglio uno lungo)", "Tap one end of a wall whose length you know (a long one is best)")}</li>
      <li class="${b ? "ok" : ""}">${t("Tocca l'altro capo", "Tap the other end")}${a && b ? ` · ${fnum(G.dist(a, b), 0)} px` : ""}</li>
      <li class="${a && b && PL.m ? "ok" : ""}">${t("Scrivi quanto è lungo davvero", "Type how long it really is")}</li></ol>
    <label class="fld1 c3sm"><span>${t("Lunghezza vera", "Real length")}</span><span class="c3in2"><input id="c3scm" inputmode="decimal" placeholder="4,20" value="${esc(PL.m)}" ${a && b ? "" : "disabled"} enterkeyhint="done"><b>m</b></span></label>
    ${haDisegno ? `<button class="ck1 ${PL.adatta ? "on" : ""} c3ck" data-act="c3adatta"><span class="bx"></span><span class="tx"><b>${t("Il disegno segue la planimetria", "The drawing follows the floor plan")}</b><small>${t("Le stanze già disegnate si ingrandiscono o rimpiccioliscono con lei.", "Rooms already drawn grow or shrink with it.")}</small></span></button>` : ""}
    <div class="row c3rw"><button class="btn sm pri" data-act="c3scalaOk" ${a && b ? "" : "disabled"}>✓ ${t("Usa questa misura", "Use this length")}</button>${a || b ? `<button class="btn sm" data-act="c3scalaVia">↺ ${t("Ricomincia", "Start again")}</button>` : ""}</div>
    <p class="small muted">${img.scala ? t(`Adesso: ${fnum(img.scala.m, 2)} m segnati, 1 m = ${fnum(1 / img.s, 0)} px.`, `Now: ${fnum(img.scala.m, 2)} m set, 1 m = ${fnum(1 / img.s, 0)} px.`) : t("Non ancora segnata.", "Not set yet.")} ${t("Puoi trascinare i due pallini; con due dita ingrandisci per essere preciso.", "You can drag the two dots; zoom in with two fingers to be precise.")}</p>`;
}
document.addEventListener("input", e => {
  if (e.target.id === "c3scm") { PL.m = e.target.value; ed() && ACT.c3ridisegna?.(); return; }
  const k = e.target.dataset?.c3img; if (!k || !EE) return;
  const E = EE, v = +e.target.value;
  if (!PL.snap) PL.snap = istantanea();
  D.dati = JSON.parse(PL.snap);
  provvisorio(d => { const im = d.piani[E.f].img; if (!im) return;
    if (k === "fine") { const q = Math.round((+im.rot || 0) / 90) * 90; im.rot = +(q + v).toFixed(2); } else im[k] = v; });
});
document.addEventListener("change", e => { if (e.target.dataset?.c3img && PL.snap) { const s = PL.snap; PL.snap = null; passo(s); } });
document.addEventListener("keydown", e => { if (e.target.id === "c3scm" && e.key === "Enter") { e.preventDefault(); ACT.c3scalaOk(); } });

const conImg = fn => muta(d => { const im = d.piani?.[EE.f]?.img; if (!im) return false; return fn(im, d.piani[EE.f]); });
Object.assign(ACT, {
  c3ruota: el => conImg(im => { im.rot = +((((+im.rot || 0) + +el.dataset.v) % 360 + 540) % 360 - 180).toFixed(2); }),
  c3modoImg: el => { PL.modo = el.dataset.v || null; PL.dr = { a: null, b: null }; PL.sposta = false; ACT.c3ridisegna?.(); if (PL.modo === "ritaglia") ACT.c3tuttaImg?.(); },
  c3senzaTaglio: () => conImg(im => { if (!im.crop) return false; im.crop = null; }),
  c3spostaImg: () => { PL.sposta = !PL.sposta; ACT.c3ridisegna?.(); },
  c3grigio: () => conImg(im => { im.gr = !im.gr; }),
  c3vediImg: () => conImg(im => { im.vedi = im.vedi === false; }),
  c3togliImg: () => { if (conImg((im, P) => { delete P.img; })) toast("🗑 " + t("Planimetria tolta", "Floor plan removed"), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); },
  c3adatta: () => { PL.adatta = !PL.adatta; ACT.c3ridisegna?.(); },
  c3scalaVia: () => { PL.sc = { a: null, b: null }; PL.m = ""; ACT.c3ridisegna?.(); },
  c3scalaOk: () => {
    const E = EE, P = piano(E.f), img = P.img, { a, b } = PL.sc; if (!img || !a || !b) return;
    const tx = String(PL.m || "").trim().toLowerCase(), cmS = /cm/.test(tx);
    let m = parseFloat(tx.replace(/[^\d.,-]/g, "").replace(",", ".")); if (cmS) m /= 100;
    if (!(m >= .1 && m <= 300)) return toast(t("Scrivi la lunghezza in metri, per esempio 4,20", "Type the length in metres, e.g. 4.20"), true);
    const px = G.dist(a, b); if (px < 10) return toast(t("I due punti sono troppo vicini.", "The two points are too close."), true);
    const s1 = m / px, r = s1 / img.s, adatta = PL.adatta && (P.stanze.length || P.muri.length || P.aperture.length), C = [img.x, img.y];
    const sc = q => G.pulito(G.add(C, G.mul(G.sub(q, C), r)));
    muta(d => { const Q = d.piani[E.f], im = Q.img; im.s = s1; im.scala = { a: a.map(v => Math.round(v * 10) / 10), b: b.map(v => Math.round(v * 10) / 10), m: Math.round(m * 1000) / 1000 };
      /* 0.8.36: col disegno si spostano anche mobili, luci, dispositivi, scale, lucernari, lati curvi e icone (ridimensiona.js); la planimetria no: ha già la scala nuova */
      if (adatta) { const { img: _, ...resto } = Q; trasformaPiano(resto, sc, r, { c: d.cfg || cfg() }); if (pianoTettoDi(d) === E.f) trasformaTetto(d.cfg, sc, r); } });
    PL.sc = { a: null, b: null }; PL.m = "";
    toast("📏 " + t("Scala segnata: adesso le misure sono quelle vere.", "Scale set: measurements are now the real ones."), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]);
    ACT.c3dopoScala?.(!P.stanze.length);
  },
});
/* ---------- scelta del file ----------
   Fino alla 0.8.18 il pulsante creava un <input type="file"> fuori dalla pagina e lo «cliccava» da programma: sul telefono e nell'app
   di Home Assistant la scelta del file si apriva ma la foto scelta non arrivava mai (l'evento «change» di un input staccato dalla pagina
   non parte, e l'input può sparire prima). Ora è un <label> con dentro un <input type="file"> vero, come la foto delle Piante:
   lo tocca il dito, il browser apre la sua scelta e l'evento arriva sempre. */
export const bottoneFile = (cls, testo, extra = "") => `<label class="${cls} c3file ${PL.carico ? "dis" : ""}"><input type="file" accept="image/*" data-chg="c3file" ${extra} ${PL.carico ? "disabled" : ""}>${testo}</label>`;
CHG.c3file = el => {
  const f = el.files?.[0]; el.value = "";
  if (!f || PL.carico) return;
  if (el.dataset.inizia) ACT.c3iniziaImg?.();   // dal benvenuto: si entra in ✏️ Modifica sulla planimetria
  caricaPlanimetria(f);
};

/* ---------- caricamento ---------- */
const MB = 1024 * 1024;
async function preparaImmagine(file) {
  if (/pdf/i.test(file.type) || /\.pdf$/i.test(file.name)) throw new Error(t("il PDF non si può caricare: aprilo, fai uno screenshot della pagina con la pianta e carica quello", "PDFs can't be loaded: open it, take a screenshot of the page with the plan and load that"));
  if (file.size > 40 * MB) throw new Error(t("file troppo grande", "file too big"));
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    try { await new Promise((ok, ko) => { im.onload = ok; im.onerror = ko; im.src = url; }); }
    catch { throw new Error(t("non riesco ad aprire questa immagine: prova con un JPG o un PNG (uno screenshot va benissimo)", "can't open this image: try a JPG or a PNG (a screenshot is fine)")); }
    let w = im.naturalWidth || 2000, h = im.naturalHeight || 1500;
    const grafica = /png|gif|svg|bmp/i.test(file.type);
    for (let lato = 3200; ; lato = Math.round(lato * .8)) {
      const k = Math.min(1, lato / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const cx = cv.getContext("2d"); if (!cx) continue;
      cx.fillStyle = "#fff"; cx.fillRect(0, 0, W, H); cx.imageSmoothingQuality = "high"; cx.drawImage(im, 0, 0, W, H);
      const blob = (grafica && await new Promise(r => cv.toBlob(r, "image/png"))) || null;
      const fin = blob && blob.size < 9.5 * MB ? blob : await new Promise(r => cv.toBlob(r, "image/jpeg", .9));
      if (fin && fin.size < 9.5 * MB) return { blob: fin, w: W, h: H };
      if (lato < 800) throw new Error(t("immagine troppo grande", "image too big"));
    }
  } finally { URL.revokeObjectURL(url); }
}
async function caricaPlanimetria(file) {
  const E = EE; if (!E) return;
  PL.carico = true; ACT.c3ridisegna?.(); toast("⏳ " + t("Carico la planimetria…", "Uploading the floor plan…"));
  try {
    const { blob, w, h } = await preparaImmagine(file);
    const nome = await caricaFile(blob, E.f);
    const P = piano(E.f), vecchia = P.img, L = [...P.stanze.flatMap(s => s.pts || []), ...P.muri.flatMap(m => [m.a, m.b])];
    let img;
    if (vecchia) { const larg = vecchia.w * vecchia.s; img = { file: nome, w, h, x: vecchia.x, y: vecchia.y, s: larg / w, rot: 0, crop: null, con: vecchia.con, lum: vecchia.lum, gr: vecchia.gr, op: vecchia.op ?? .9, vedi: true }; }
    else if (L.length) { const B = G.riquadro(L), s = Math.max(B.x1 - B.x0, 2) * 1.1 / w; img = { file: nome, w, h, x: (B.x0 + B.x1) / 2, y: (B.y0 + B.y1) / 2, s, rot: 0, crop: null, op: .9, vedi: true }; }
    else { const s = 12 / w; img = { file: nome, w, h, x: w * s / 2, y: h * s / 2, s, rot: 0, crop: null, op: .9, vedi: true }; }
    muta(d => { d.piani = d.piani || {}; const Q = d.piani[E.f] = d.piani[E.f] || {}; Q.img = img; });
    PL.sc = { a: null, b: null }; PL.m = ""; PL.modo = null; PL.sposta = false;
    ACT.c3dopoCarica?.();
    toast("🖼️ " + t("Planimetria caricata. Ora segna la scala: tocca i due capi di un muro di cui sai la lunghezza.", "Floor plan loaded. Now set the scale: tap both ends of a wall whose length you know."));
  } catch (e) { toast(t("Planimetria non caricata: ", "Floor plan not loaded: ") + (e.message || e), true); }
  PL.carico = false; ACT.c3ridisegna?.();
}
