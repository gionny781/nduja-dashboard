/* 'Nduja Dashboard — 🧪 Casa 3D (parte 4): la bozza automatica dalla planimetria, da confermare.
   Due modi, tutti e due danno una BOZZA (stanze, porte, finestre) disegnata in viola sopra la planimetria: niente cambia finché
   l'utente non tocca «Usa la bozza» (e se il piano ha già un disegno sceglie lui se sostituirlo o aggiungere). Poi si corregge con gli
   strumenti di sempre, e ↶ Annulla toglie tutto in un colpo.
   1. ✨ Con l'IA di Home Assistant che accetta immagini (ai_task con allegati, come «Cosa vede?»): la plancia manda la planimetria
      (solo la parte ritagliata, al massimo 1600 px) con istruzioni precise e chiede un JSON: stanze come poligoni lungo il centro dei
      muri, porte, finestre, nomi e, se c'è, una quota scritta sulla pianta (per proporre la scala). Il backend (casa3d.py → casa3d_ia)
      tiene l'immagine nei media solo il tempo della domanda.
   2. 〰 Senza IA, nel browser: le linee scure dell'immagine. La planimetria si ridisegna dritta e in metri (serve la scala) su una griglia
      di 2,5 cm; via le linee sottili (scritte, quote, arredi) con un'«apertura» morfologica; restano i muri, che diventano segmenti
      orizzontali e verticali. I buchi nei muri larghi da 50 cm a 1,30 m sono porte (vuoti) o finestre (con le righe del vetro dentro);
      chiusi i buchi, gli spazi racchiusi dai muri diventano stanze.
   Pulizia comune: lati quasi dritti raddrizzati (con «Angoli 90°»), coordinate vicine (15 cm) unite così due stanze vicine hanno lo
   stesso lato (e il muro tra loro diventa interno da solo), stanze piccole o storte scartate, porte e finestre agganciate ai muri.
   La bozza è tenuta in pixel della planimetria: resta sopra l'immagine anche se nel frattempo si cambia la scala. */
import { S, REG, ACT, CHG, LAYOUT, t, esc, fnum, toast, ws, attr, idsDi, nmHA, sGet, sSet, render } from "../core.js";
import { spiega } from "../riassunto.js";
import * as G from "./geometria.js";
import { piano, cfg, muta, urlFile, nuovoId } from "./dati.js";
import { daImg, aImg, bordiImg } from "./planimetria.js";
import { areaDalNome, pavDalNome, angoli } from "./editor.js";

/** lo stato della bozza: fase = "" | "ia" | "linee"; d = { stanze: [{ nome, px }], aperture: [{ tipo, px, w }], quota, fonte } in pixel dell'immagine */
export const BZ = { f: null, fase: "", d: null, err: "", usaScala: true, file: null };
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const ALLEGATI = 2;   // AITaskEntityFeature.SUPPORT_ATTACHMENTS
/** le IA di Home Assistant che accettano un'immagine */
export const iaImmagini = () => idsDi("ai_task").filter(id => S[id] && !REG[id]?.hidden && (+attr(id, "supported_features") & ALLEGATI));
export function iaScelta() {
  const L = iaImmagini(), s = sGet("c3ia"), c = LAYOUT.telecamere?.ia, r = LAYOUT.riassunto?.ia;
  return L.includes(s) ? s : L.includes(c) ? c : L.includes(r) ? r : L[0] || null;
}
const nomeIA = id => nmHA(id).replace(/\s*(ai task|conversation|conversazione)\s*$/i, "").trim() || nmHA(id);
/** c'è una bozza di questo piano (e della stessa planimetria) da mostrare? */
export const bozzaDi = f => BZ.d && BZ.f === f && BZ.file === piano(f).img?.file ? BZ.d : null;

/* ================= l'immagine ================= */
async function immagine(img) {
  let url = urlFile(img.file);
  for (let i = 0; !url && i < 150; i++) { await new Promise(r => setTimeout(r, 100)); url = urlFile(img.file); }   // la sto ancora scaricando da Home Assistant
  if (!url || url === "x") throw new Error(t("non riesco a leggere il file della planimetria da Home Assistant", "can't read the floor plan file from Home Assistant"));
  const im = new Image(); im.decoding = "async";
  await new Promise((ok, ko) => { im.onload = ok; im.onerror = () => ko(new Error(t("non riesco ad aprire la planimetria", "can't open the floor plan"))); im.src = url; });
  return im;
}
const ritaglio = img => Array.isArray(img.crop) && img.crop.length === 4 ? img.crop : [0, 0, img.w, img.h];

/* ================= ✨ con l'IA ================= */
function istruzioni(W, H) {
  return t(`Leggi la planimetria di una casa nell'immagine (larga ${W} e alta ${H} pixel) e rispondi SOLO con un oggetto JSON, senza testo prima o dopo e senza \`\`\`.
Coordinate: x da 0 (bordo sinistro dell'immagine) a 1000 (bordo destro), y da 0 (bordo in alto) a 1000 (bordo in basso), proporzionali all'immagine (numeri interi).
Formato:
{"stanze":[{"nome":"Cucina","punti":[[x,y],[x,y],[x,y],[x,y]]}],"porte":[{"x":0,"y":0,"larghezza":0}],"finestre":[{"x":0,"y":0,"larghezza":0}],"quota":{"da":[x,y],"a":[x,y],"metri":4.2}}
Regole:
- Ogni stanza è un poligono che segue il CENTRO dei muri (la linea a metà del loro spessore): un punto per ogni angolo, in ordine lungo il contorno.
- Due stanze vicine hanno gli stessi punti sul muro in comune; le stanze non si sovrappongono.
- Metti tutti gli ambienti: corridoi, disimpegni, bagni, ripostigli, balconi e terrazzi (chiamali «Balcone» o «Terrazzo»).
- Il nome è quello scritto nella pianta, in italiano con l'iniziale maiuscola (es. «Camera», non «CAMERA»); se non c'è scritto, un nome adatto.
- Porte e finestre: il punto al centro del vano, sul muro, e la larghezza del vano nella stessa scala della x.
- quota: una misura scritta sulla pianta (es. «4,20») con i due capi della linea di quota; null se non ce ne sono.
- Ignora mobili, scritte che non sono nomi, simboli e tutto quello che sta fuori dalla casa. Non inventare stanze che non ci sono.`,
  `Read the house floor plan in the image (${W} pixels wide and ${H} high) and answer ONLY with a JSON object, no text before or after and no \`\`\`.
Coordinates: x from 0 (left edge of the image) to 1000 (right edge), y from 0 (top edge) to 1000 (bottom edge), proportional to the image (whole numbers).
Format:
{"stanze":[{"nome":"Kitchen","punti":[[x,y],[x,y],[x,y],[x,y]]}],"porte":[{"x":0,"y":0,"larghezza":0}],"finestre":[{"x":0,"y":0,"larghezza":0}],"quota":{"da":[x,y],"a":[x,y],"metri":4.2}}
Rules:
- Each room ("stanze") is a polygon following the CENTRE of the walls (the line halfway through their thickness): one point per corner, in order around the outline.
- Two neighbouring rooms share the same points on their common wall; rooms don't overlap.
- Include every space: corridors, hallways, bathrooms, closets, balconies and terraces (call them «Balcony» or «Terrace»).
- The name ("nome") is the one written on the plan, in English with a capital initial (e.g. «Bedroom», not «BEDROOM»); if nothing is written, a fitting name.
- Doors ("porte") and windows ("finestre"): the point in the middle of the opening, on the wall, and the opening's width ("larghezza") on the same scale as x.
- "quota": one measurement written on the plan (e.g. «4.20») with both ends of its dimension line, in metres ("metri"); null if there are none.
- Ignore furniture, text that isn't a room name, symbols and everything outside the house. Don't invent rooms that aren't there.`);
}
/** la planimetria ritagliata, al massimo 1600 px, in JPEG (base64) */
async function perIA(img) {
  /* tra 1200 e 1600 px sul lato lungo: abbastanza per leggere i nomi, e se l'IA risponde in pixel invece che in millesimi si capisce (> 1000) */
  const im = await immagine(img), [x0, y0, x1, y1] = ritaglio(img), sw = x1 - x0, sh = y1 - y0, k = cl(1600 / Math.max(sw, sh), 0, Math.max(1, 1200 / Math.max(sw, sh)));
  const W = Math.max(1, Math.round(sw * k)), H = Math.max(1, Math.round(sh * k)), cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high";
  /* l'immagine caricata può essere più piccola o più grande dei pixel del disegno (img.w × img.h): la riporto a quelli */
  const fx = im.naturalWidth / img.w || 1, fy = im.naturalHeight / img.h || 1;
  g.drawImage(im, x0 * fx, y0 * fy, sw * fx, sh * fy, 0, 0, W, H);
  const b64 = cv.toDataURL("image/jpeg", .88).split(",")[1];
  return { b64, W, H };
}
/** il primo oggetto JSON nella risposta (anche dentro ``` o con testo intorno) */
export function leggiJSON(r) {
  if (r && typeof r === "object") return r;
  const s = String(r ?? ""), a = s.indexOf("{"); if (a < 0) throw new Error(t("l'IA non ha risposto con i dati della pianta", "the AI didn't answer with the plan's data"));
  for (let b = s.lastIndexOf("}"); b > a; b = s.lastIndexOf("}", b - 1)) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  throw new Error(t("la risposta dell'IA non si legge (JSON non valido)", "the AI's answer can't be read (invalid JSON)"));
}
const pt = q => Array.isArray(q) && q.length >= 2 && q.slice(0, 2).every(v => Number.isFinite(+v)) ? [+q[0], +q[1]] : null;
/** dalla risposta dell'IA a una bozza in pixel dell'immagine; S = dimensioni dell'immagine mandata (per le risposte in pixel invece che in millesimi) */
export function daRisposta(j, img, S) {
  const [x0, y0, x1, y1] = ritaglio(img), cw = x1 - x0, ch = y1 - y0;
  const tutti = [...(j.stanze || []).flatMap(s => (s.punti || s.points || []).map(pt)), ...[...(j.porte || []), ...(j.finestre || [])].map(a => pt([a.x, a.y]))].filter(Boolean);
  /* in millesimi (come chiesto) o, se l'IA ha risposto in pixel dell'immagine mandata, in pixel */
  const px = tutti.some(p => p[0] > 1005 || p[1] > 1005), kx = px ? cw / S.W : cw / 1000, ky = px ? ch / S.H : ch / 1000;
  const aPx = p => [x0 + p[0] * kx, y0 + p[1] * ky];
  /* «CUCINA» → «Cucina» (le planimetrie scrivono spesso in maiuscolo) */
  const nome = n => { const x = String(n || "").replace(/\s+/g, " ").trim().slice(0, 40); return x.length > 2 && x === x.toUpperCase() && x !== x.toLowerCase() ? x.charAt(0) + x.slice(1).toLowerCase() : x; };
  const stanze = (j.stanze || j.rooms || []).map(s => ({ nome: nome(s.nome || s.name), px: (s.punti || s.points || []).map(pt).filter(Boolean).map(aPx) })).filter(s => s.px.length >= 3);
  const ap = (L, tipo) => (L || []).map(a => { const p = pt([a.x, a.y]); return p ? { tipo, px: aPx(p), w: Math.abs(+(a.larghezza ?? a.width ?? 0)) * kx } : null; }).filter(Boolean);
  const aperture = [...ap(j.porte || j.doors, "porta"), ...ap(j.finestre || j.windows, "finestra")];
  let quota = null; const q = j.quota;
  if (q && pt(q.da) && pt(q.a) && +q.metri >= .5 && +q.metri <= 100) { const a = aPx(pt(q.da)), b = aPx(pt(q.a)); if (G.dist(a, b) > 20) quota = { a, b, m: +q.metri }; }
  return { stanze, aperture, quota };
}
ACT.c3bozzaIA = async () => {
  const f = ACT.c3pianoEd?.(), img = piano(f).img, ia = iaScelta(); if (!img || !ia || BZ.fase) return;
  Object.assign(BZ, { f, fase: "ia", err: "", d: null, file: img.file }); ACT.c3ridisegna?.();
  try {
    const S = await perIA(img);
    const r = await ws({ type: "nduja_dashboard/casa3d_ia", entity_id: ia, istruzioni: istruzioni(S.W, S.H), immagine: S.b64 });
    const grezza = daRisposta(leggiJSON(r?.data), img, S);
    if (!grezza.stanze.length) throw new Error(t("l'IA non ha trovato stanze in questa immagine", "the AI found no rooms in this image"));
    const sc = !img.scala && grezza.quota ? grezza.quota.m / G.dist(grezza.quota.a, grezza.quota.b) : img.s;
    BZ.d = { ...pulisci(grezza, img, sc), quota: grezza.quota, fonte: "ia", sc };
    BZ.usaScala = !img.scala && !!grezza.quota;
  } catch (e) {
    console.warn("casa3d bozza IA", e);
    BZ.err = e?.code === "unknown_command" ? t("riavvia Home Assistant per finire l'aggiornamento di 'Nduja.", "restart Home Assistant to finish updating 'Nduja.")
      : e?.code === "no_media" ? t("Home Assistant non ha una cartella dei media: l'IA riceve le immagini solo da lì.", "Home Assistant has no media folder: the AI only receives images from there.")
      : e?.code === "invalid_format" || e instanceof SyntaxError || /JSON|stanze|rooms|dati|data/i.test(e?.message || "") ? (e.message || String(e)) : spiega(e);
  }
  BZ.fase = ""; ACT.c3ridisegna?.(); render();
};

/* ================= 〰 senza IA: le linee scure dell'immagine ================= */
/** soglia di Otsu sull'istogramma della luminosità */
function otsu(H, n) {
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * H[i];
  let sB = 0, wB = 0, best = 0, soglia = 128;
  for (let i = 0; i < 256; i++) { wB += H[i]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += i * H[i];
    const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; soglia = i; } }
  return soglia;
}
/** erosione (min) o dilatazione (max) con un quadrato di lato 2r+1, in due passate */
function morfo(M, W, H, r, dil) {
  const T = new Uint8Array(W * H), O = new Uint8Array(W * H), v = dil ? 1 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let o = !dil; for (let k = -r; k <= r; k++) { const xx = x + k; const c = xx < 0 || xx >= W ? 0 : M[y * W + xx]; if (c === v) { o = dil; break; } } T[y * W + x] = o ? 1 : 0; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let o = !dil; for (let k = -r; k <= r; k++) { const yy = y + k; const c = yy < 0 || yy >= H ? 0 : T[yy * W + x]; if (c === v) { o = dil; break; } } O[y * W + x] = o ? 1 : 0; }
  return O;
}
/** le fasce scure orizzontali (trasposta per le verticali): [{ c (riga centrale), a, b (colonne), sp (righe) }] */
function fasce(M, W, H, Lmin, tr) {
  const at = (x, y) => tr ? M[x * W + y] : M[y * W + x], WW = tr ? H : W, HH = tr ? W : H, out = [];
  let attive = [];
  for (let y = 0; y <= HH; y++) {
    const corse = [];
    if (y < HH) for (let x = 0; x < WW;) { if (!at(x, y)) { x++; continue; } let e = x; while (e < WW && at(e, y)) e++; if (e - x >= Lmin) corse.push([x, e]); x = e; }
    const nuove = [];
    for (const [a, b] of corse) {
      const f = attive.find(q => !q.preso && Math.min(b, q.b) - Math.max(a, q.a) >= .6 * Math.min(b - a, q.b - q.a));
      if (f) { f.preso = true; f.righe.push([a, b]); f.y1 = y; f.a = Math.min(f.a, a); f.b = Math.max(f.b, b); nuove.push(f); }
      else nuove.push({ y0: y, y1: y, a, b, righe: [[a, b]] });
    }
    for (const q of attive) if (!q.preso) out.push(q);
    attive = nuove.map(q => (q.preso = false, q));
  }
  /* il centro della fascia, la sua estensione «tipica» (la mediana delle righe: gli angoli con altri muri non la allungano a caso) */
  return out.map(q => { const A = q.righe.map(r => r[0]).sort((x, y) => x - y), B = q.righe.map(r => r[1]).sort((x, y) => x - y), m = Math.floor(q.righe.length / 2);
    return { c: (q.y0 + q.y1 + 1) / 2, a: Math.min(A[m], q.a + 2), b: Math.max(B[m], q.b - 2), sp: q.y1 - q.y0 + 1, A: q.a, B: q.b }; });
}
/** trova muri, porte e finestre nell'immagine. Restituisce la bozza in metri: { stanze: [{ nome, pts }], aperture: [{ tipo, p, w }], muri } */
export async function lineeImmagine(img) {
  const im = await immagine(img), Bm = G.riquadro(bordiImg(img)), lato = Math.max(Bm.x1 - Bm.x0, Bm.y1 - Bm.y0);
  const res = Math.max(.025, lato / 1400), W = Math.ceil((Bm.x1 - Bm.x0) / res), H = Math.ceil((Bm.y1 - Bm.y0) / res);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  /* da pixel dell'immagine a celle della griglia (in metri, dritta): la stessa trasformazione di daImg, divisa per la risoluzione */
  const r = (+img.rot || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), Sk = img.s, fx = im.naturalWidth / img.w || 1, fy = im.naturalHeight / img.h || 1;
  g.setTransform(c * Sk / res, s * Sk / res, -s * Sk / res, c * Sk / res, (img.x - c * Sk * img.w / 2 + s * Sk * img.h / 2 - Bm.x0) / res, (img.y - s * Sk * img.w / 2 - c * Sk * img.h / 2 - Bm.y0) / res);
  const [x0, y0, x1, y1] = ritaglio(img); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
  g.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight, 0, 0, img.w, img.h);
  const px = g.getImageData(0, 0, W, H).data, L = new Uint8Array(W * H), Hs = new Uint32Array(256);
  for (let i = 0; i < W * H; i++) { const v = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000 | 0; L[i] = v; Hs[v]++; }
  const soglia = Math.min(150, otsu(Hs, W * H)), scuro = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) scuro[i] = L[i] <= soglia ? 1 : 0;
  /* via quello che è più sottile di 6 cm (scritte, quote, arredi, archi delle porte): apertura = erosione + dilatazione */
  const rr = Math.max(1, Math.floor(.06 / 2 / res)), muri = morfo(morfo(scuro, W, H, rr, false), W, H, rr, true);
  const Lmin = Math.round(.35 / res);
  const segH = fasce(muri, W, H, Lmin, false).filter(q => (q.b - q.a) >= 2.2 * q.sp && q.sp * res <= .6).map(q => ({ o: "h", c: q.c, a: q.a, b: q.b, sp: q.sp }));
  const segV = fasce(muri, W, H, Lmin, true).filter(q => (q.b - q.a) >= 2.2 * q.sp && q.sp * res <= .6).map(q => ({ o: "v", c: q.c, a: q.a, b: q.b, sp: q.sp }));
  /* unisco i pezzi dello stesso muro e trovo i buchi: 50 cm – 1,30 m = porta o finestra (si chiude), di più = muro aperto */
  const ap = [];
  const unisci = L0 => {
    const L1 = L0.sort((p, q) => p.c - q.c || p.a - q.a), out = [];
    for (const s of L1) {
      const o = out.find(q => Math.abs(q.c - s.c) <= Math.max(q.sp, s.sp) / 2 + 1 && s.a <= q.b + 2 && s.b >= q.a - 2);
      if (o) { const n = o.sp + s.sp; o.c = (o.c * o.sp + s.c * s.sp) / n; o.a = Math.min(o.a, s.a); o.b = Math.max(o.b, s.b); o.sp = Math.max(o.sp, s.sp); } else out.push({ ...s });
    }
    return out;
  };
  const buchi = L0 => {
    const L1 = [...L0].sort((p, q) => p.c - q.c || p.a - q.a), out = [];
    for (const s of L1) {
      const o = out.filter(q => Math.abs(q.c - s.c) <= Math.max(q.sp, s.sp) / 2 + 2 && s.a > q.b).sort((p, q) => q.b - p.b)[0];
      const gap = o ? (s.a - o.b) * res : Infinity, sp = o ? Math.max(o.sp, s.sp) : 0, spesso = sp * res >= .2;
      /* un buco da 50 cm a 1,30 m è una porta o una finestra; nei muri esterni (spessi) anche fino a 3 m (portefinestre, vetrate) */
      if (o && gap >= .5 && (gap <= 1.3 || (spesso && gap <= 3))) {
        /* porta o finestra? Nel buco di una finestra ci sono le righe del vetro (pixel un po' scuri lungo il muro); in quello di una porta no */
        let n = 0, k = 0; const cc = (o.c + s.c) / 2, grigio = (soglia + 255) / 2;
        for (let u = o.b + 2; u < s.a - 2; u++) for (let v = Math.floor(cc - sp / 2) + 1; v <= Math.ceil(cc + sp / 2) - 1; v++) { const i = s.o === "h" ? v * W + u : u * W + v; if (i >= 0 && i < W * H) { k++; n += L[i] < grigio ? 1 : 0; } }
        const fin = (k && n / k > .04) || gap > 1.3, m = (o.b + s.a) / 2;
        ap.push({ tipo: fin ? "finestra" : "porta", p: s.o === "h" ? [Bm.x0 + m * res, Bm.y0 + cc * res] : [Bm.x0 + cc * res, Bm.y0 + m * res], w: gap });
        o.b = s.b; o.sp = Math.max(o.sp, s.sp);
      } else if (o && s.a - o.b <= 2) { o.b = Math.max(o.b, s.b); }
      else out.push({ ...s });
    }
    return out;
  };
  const H2 = buchi(unisci(segH)), V2 = buchi(unisci(segV));
  if (H2.length + V2.length < 3) throw new Error(t("non trovo muri in questa immagine: prova ad alzare il contrasto o a ritagliare solo la pianta", "I can't find walls in this image: try raising the contrast or cropping just the plan"));
  /* le linee al centro dei muri su una griglia da 5 cm, allungate fino al muro perpendicolare vicino (angoli e attacchi a T); poi gli spazi chiusi */
  const k2 = Math.max(1, Math.round(.05 / res)), W2 = Math.ceil(W / k2) + 2, H3 = Math.ceil(H / k2) + 2, M2 = new Uint8Array(W2 * H3), q2 = v => Math.round(v / k2) + 1;
  const allunga = (s, perp) => {
    const lim = Math.round(1.25 / res), L0 = perp.filter(p => p.a - 2 <= s.c && p.b + 2 >= s.c);   // i muri perpendicolari che la retta attraversa
    /* un capo che tocca già un muro resta lì (un attacco a T); altrimenti va fino al muro perpendicolare vicino, entro 1,25 m
       (il pezzetto di muro tra una porta e l'angolo spesso è troppo corto per vedersi) */
    const capo = (e, dir) => {
      if (L0.some(p => Math.abs(p.c - e) <= p.sp / 2 + 2)) return e;
      let best = null; for (const p of L0) { const d = (p.c - e) * dir; if (d > 0 && d <= lim && (best == null || d < best)) best = d; }
      return best == null ? e : e + dir * best;
    };
    return [capo(s.a, -1), capo(s.b, 1)];
  };
  const segna = (s, perp) => { const [a, b] = allunga(s, perp), c = q2(s.c); for (let u = q2(a); u <= q2(b); u++) { const i = s.o === "h" ? c * W2 + u : u * W2 + c; if (i >= 0 && i < M2.length) M2[i] = 1; } };
  H2.forEach(s => segna(s, V2)); V2.forEach(s => segna(s, H2));
  /* riempio da fuori: quello che resta libero e non è fuori è dentro una stanza */
  const ST = new Int32Array(W2 * H3).fill(0), coda = [];
  const spingi = i => { if (!M2[i] && !ST[i]) { ST[i] = -1; coda.push(i); } };
  for (let x = 0; x < W2; x++) { spingi(x); spingi((H3 - 1) * W2 + x); } for (let y = 0; y < H3; y++) { spingi(y * W2); spingi(y * W2 + W2 - 1); }
  while (coda.length) { const i = coda.pop(), x = i % W2, y = (i / W2) | 0; if (x > 0) spingi(i - 1); if (x < W2 - 1) spingi(i + 1); if (y > 0) spingi(i - W2); if (y < H3 - 1) spingi(i + W2); }
  const stanze = []; let id = 0; const cella = (k2 * res);
  for (let i0 = 0; i0 < M2.length; i0++) {
    if (M2[i0] || ST[i0]) continue;
    id++; const celle = [], q = [i0]; ST[i0] = id;
    while (q.length) { const i = q.pop(), x = i % W2, y = (i / W2) | 0; celle.push([x, y]);
      for (const j of [x > 0 ? i - 1 : -1, x < W2 - 1 ? i + 1 : -1, y > 0 ? i - W2 : -1, y < H3 - 1 ? i + W2 : -1]) if (j >= 0 && !M2[j] && !ST[j]) { ST[j] = id; q.push(j); } }
    if (celle.length * cella * cella < 1.2) continue;
    const C = G.contornoCelle(celle); if (!C) continue;
    /* il contorno delle celle libere sta mezza cella dentro la linea del muro: lo allargo di mezza cella (le stanze vicine poi si uniscono) */
    const pts = C.map(([x, y]) => [Bm.x0 + (x - 1) * cella, Bm.y0 + (y - 1) * cella]);
    stanze.push({ nome: "", pts: allarga(G.semplifica(pts, cella * .6), cella / 2) });
  }
  if (!stanze.length) throw new Error(t("ho trovato dei muri ma nessuna stanza chiusa: ritaglia solo la pianta o disegna a mano", "I found walls but no closed room: crop just the plan or draw by hand"));
  const aM = q => q.o === "h" ? { o: "h", c: +(Bm.y0 + q.c * res).toFixed(3), a: +(Bm.x0 + q.a * res).toFixed(3), b: +(Bm.x0 + q.b * res).toFixed(3), sp: +(q.sp * res).toFixed(3) }
    : { o: "v", c: +(Bm.x0 + q.c * res).toFixed(3), a: +(Bm.y0 + q.a * res).toFixed(3), b: +(Bm.y0 + q.b * res).toFixed(3), sp: +(q.sp * res).toFixed(3) };
  return { stanze, aperture: ap, muri: [...H2, ...V2].map(aM) };
}
/** sposta i lati del poligono verso fuori di d */
function allarga(P, d) {
  const n = P.length, sg = G.areaSegno(P) > 0 ? 1 : -1, L = [];
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], u = G.norm(G.sub(b, a)), fuori = G.mul(G.perp(u), -sg); L.push([G.add(a, G.mul(fuori, d)), u]); }
  return L.map((_, i) => G.incrocio(L[(i + n - 1) % n][0], L[(i + n - 1) % n][1], L[i][0], L[i][1]) || L[i][0]);
}
ACT.c3bozzaLinee = async () => {
  const f = ACT.c3pianoEd?.(), img = piano(f).img; if (!img || BZ.fase) return;
  if (!img.scala) return toast(t("Segna prima la scala: i muri si riconoscono dal loro spessore in centimetri.", "Set the scale first: walls are recognised by their thickness in centimetres."), true);
  Object.assign(BZ, { f, fase: "linee", err: "", d: null, file: img.file }); ACT.c3ridisegna?.();
  await new Promise(r => setTimeout(r, 30));   // lascio disegnare «Cerco…» prima dei conti
  try {
    const x = await lineeImmagine(img), aPx = p => aImg(img, p);
    const grezza = { stanze: x.stanze.map(s => ({ nome: "", px: s.pts.map(aPx) })), aperture: x.aperture.map(a => ({ tipo: a.tipo, px: aPx(a.p), w: a.w / img.s })), quota: null };
    BZ.d = { ...pulisci(grezza, img, img.s), quota: null, fonte: "linee", sc: img.s }; BZ.usaScala = false;
  } catch (e) { console.warn("casa3d bozza linee", e); BZ.err = e.message || String(e); }
  BZ.fase = ""; ACT.c3ridisegna?.(); render();
};

/* ================= pulizia comune ================= */
/** raddrizza i lati quasi orizzontali o verticali (entro 12°): ogni angolo prende la x del lato verticale e la y di quello orizzontale */
function raddrizza(P) {
  const n = P.length, tipo = [];
  for (let i = 0; i < n; i++) { const d = G.sub(P[(i + 1) % n], P[i]), a = Math.abs(Math.atan2(d[1], d[0])) * 180 / Math.PI; tipo.push(a < 12 || a > 168 ? "h" : Math.abs(a - 90) < 12 ? "v" : null); }
  const val = i => tipo[i] === "h" ? (P[i][1] + P[(i + 1) % n][1]) / 2 : tipo[i] === "v" ? (P[i][0] + P[(i + 1) % n][0]) / 2 : null;
  return P.map((p, i) => { const a = (i + n - 1) % n, q = [...p];
    for (const k of [a, i]) { if (tipo[k] === "h") q[1] = val(k); if (tipo[k] === "v") q[0] = val(k); }
    return q; });
}
/** unisce i valori vicini (entro tol) al loro valore medio */
function raggruppa(V, tol) {
  const S2 = [...V].sort((a, b) => a - b), gruppi = [];
  for (const v of S2) { const g = gruppi[gruppi.length - 1]; if (g && v - g.m <= tol) { g.n++; g.s += v; g.m = g.s / g.n; } else gruppi.push({ s: v, n: 1, m: v }); }
  return v => { let best = null; for (const g of gruppi) if (Math.abs(v - g.m) <= tol && (!best || Math.abs(v - g.m) < Math.abs(v - best.m))) best = g; return best ? best.m : v; };
}
const NOMI_FUORI = /balcon|terrazz|loggia|veranda|balcony|terrace|patio|porch/i, NOMI_GIARDINO = /giardin|cortile|prato|garden|yard|lawn/i;
/** dal grezzo (pixel) alla bozza pulita (pixel): il lavoro si fa in metri con la scala sc (quella segnata o quella letta dall'IA) */
export function pulisci(grezza, img, sc) {
  const V = { ...img, s: sc || img.s }, aM = p => daImg(V, p), aP = p => aImg(V, p), tol = .15, novanta = angoli() === 90;
  let R = grezza.stanze.map(s => ({ nome: s.nome, pts: G.semplifica(s.px.map(aM), .02) })).filter(s => s.pts.length >= 3);
  if (novanta) R.forEach(s => { s.pts = raddrizza(s.pts); });
  const fx = raggruppa(R.flatMap(s => s.pts.map(p => p[0])), tol), fy = raggruppa(R.flatMap(s => s.pts.map(p => p[1])), tol);
  R.forEach(s => { s.pts = G.semplifica(s.pts.map(p => G.pulito([fx(p[0]), fy(p[1])])), .01); });
  /* un angolo vicino al lato di un'altra stanza ci va sopra (attacchi a T non allineati) */
  for (const s of R) s.pts = s.pts.map(p => { let best = null; for (const o of R) if (o !== s) for (const [a, b] of G.lati(o.pts)) { const r = G.suSegmento(p, a, b); if (r.d > 1e-6 && r.d < tol && (!best || r.d < best.d)) best = r; } return best ? G.pulito(best.q) : p; });
  R = R.map(s => ({ ...s, pts: G.semplifica(s.pts, .01) })).filter(s => s.pts.length >= 3 && G.area(s.pts) >= .6 && !G.siIncrocia(s.pts));
  /* doppioni (la stessa stanza due volte): tengo la più grande */
  const tenute = [];
  for (const s of [...R].sort((a, b) => G.area(b.pts) - G.area(a.pts))) if (!tenute.some(o => G.dentro(G.puntoEtichetta(s.pts), o.pts) && G.area(s.pts) > .7 * G.area(o.pts))) tenute.push(s);
  R = R.filter(s => tenute.includes(s));
  /* porte e finestre: sul muro più vicino della bozza, entro 40 cm */
  const { muri } = G.muri({ stanze: R.map((s, i) => ({ id: "b" + i, pts: s.pts, fuori: NOMI_FUORI.test(s.nome) ? "terrazzo" : NOMI_GIARDINO.test(s.nome) ? "giardino" : null })), muri: [] }, cfg());
  const ap = [];
  for (const a of grezza.aperture) {
    const p = aM(a.px), w = G.muroDi(p, muri, .4); if (!w) continue;
    const larg = cl(Math.round((a.w * V.s || (a.tipo === "porta" ? .8 : 1.2)) * 20) / 20, a.tipo === "porta" ? .6 : .4, Math.min(3, w.L - .1));
    if (ap.some(o => G.dist(o.p, w.q) < .3)) continue;
    ap.push({ tipo: a.tipo, p: G.pulito(w.q), w: larg, est: w.m.est });
  }
  return { stanze: R.map(s => ({ nome: s.nome, px: s.pts.map(aP) })), aperture: ap.map(a => ({ tipo: a.tipo === "finestra" && !a.est ? "porta" : a.tipo, px: aP(a.p), w: a.w })) };
}

/* ================= conferma ================= */
/** applica la bozza al piano f: modo = "sostituisci" (stanze, muri a mano e aperture del piano vanno via) | "aggiungi" */
function applica(f, modo) {
  const d = bozzaDi(f); if (!d) return false;
  const usate = new Set(modo === "aggiungi" ? piano(f).stanze.map(s => s.area).filter(Boolean) : []);
  let n = 0;
  const ok = muta(dd => {
    dd.piani = dd.piani || {}; const P = dd.piani[f] = dd.piani[f] || {}, im = P.img; if (!im) return false;
    if (BZ.usaScala && d.quota && !im.scala) {
      const s1 = d.quota.m / G.dist(d.quota.a, d.quota.b); im.s = s1; im.scala = { a: d.quota.a.map(v => Math.round(v * 10) / 10), b: d.quota.b.map(v => Math.round(v * 10) / 10), m: d.quota.m };
    }
    const stanze = d.stanze.map((s, i) => {
      const nome = s.nome || t("Stanza ", "Room ") + (i + 1), fuori = NOMI_FUORI.test(nome) ? "terrazzo" : NOMI_GIARDINO.test(nome) ? "giardino" : null;
      let area = areaDalNome(nome, f); if (area && usate.has(area)) area = null; if (area) usate.add(area);
      return { id: nuovoId(), nome, area, pav: fuori === "terrazzo" ? "cotto" : fuori === "giardino" ? "prato" : pavDalNome(nome), ...(fuori ? { fuori } : {}), pts: s.px.map(p => G.pulito(daImg(im, p))) };
    });
    const aperture = d.aperture.map(a => { const c = G.pulito(daImg(im, a.px)), porta = a.tipo === "porta";
      return { id: nuovoId(), tipo: a.tipo, x: c[0], y: c[1], w: Math.round(a.w * (im.s / (d.sc || im.s)) * 100) / 100 || (porta ? .8 : 1.2), h: porta ? 2.1 : 1.4, dav: porta ? 0 : .9, verso: 1, cern: 1 }; });
    if (modo === "sostituisci") { P.stanze = stanze; P.muri = []; P.aperture = aperture; }
    else { P.stanze = [...(P.stanze || []), ...stanze]; P.aperture = [...(P.aperture || []), ...aperture]; }
    /* le aperture che non stanno su un muro (la bozza aggiunta a un disegno diverso) vanno via */
    const { muri } = G.muri(P, dd.cfg || cfg()); P.aperture = P.aperture.filter(ap => G.muroDi([ap.x, ap.y], muri));
    n = stanze.length;
  });
  if (ok) { BZ.d = null; toast("✨ " + t(`Bozza usata: ${n} stanze. Correggi con ✋ Sposta; ↶ Annulla la toglie.`, `Draft used: ${n} rooms. Fix it with ✋ Move; ↶ Undo removes it.`), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); }
  return ok;
}
ACT.c3bozzaOk = el => { if (applica(ACT.c3pianoEd?.(), el.dataset.v || "sostituisci")) ACT.c3bozzaDopo?.(); };
ACT.c3bozzaVia = () => { BZ.d = null; BZ.err = ""; ACT.c3ridisegna?.(); };
ACT.c3bozzaScala = () => { BZ.usaScala = !BZ.usaScala; ACT.c3ridisegna?.(); };
CHG.c3iaBozza = el => { sSet("c3ia", el.value); ACT.c3ridisegna?.(); };

/* ================= pannello e disegno ================= */
/** il riquadro «✨ Bozza automatica» (pannello della planimetria e riepilogo di un piano senza stanze) */
export function pannelloBozza(f, corto = false) {
  const img = piano(f).img; if (!img) return "";
  const d = bozzaDi(f), L = iaImmagini(), ia = iaScelta(), P = piano(f), pieno = P.stanze.length > 0;
  if (d) {
    const porte = d.aperture.filter(a => a.tipo === "porta").length, fin = d.aperture.length - porte;
    const nomi = d.stanze.map(s => s.nome).filter(Boolean);
    return `<div class="c3bz1"><div class="c3h">✨ ${t("Bozza da confermare", "Draft to confirm")}</div>
      <div class="c3num"><b>${d.stanze.length}</b><span>${t("stanze", "rooms")}</span><b>${porte}</b><span>${t("porte", "doors")}</span><b>${fin}</b><span>${t("finestre", "windows")}</span></div>
      ${nomi.length ? `<div class="c3chips c3bzn">${nomi.slice(0, 14).map(n => `<span>${esc(n)}</span>`).join("")}</div>` : ""}
      ${d.quota && !img.scala ? `<button class="ck1 ${BZ.usaScala ? "on" : ""} c3ck" data-act="c3bozzaScala"><span class="bx"></span><span class="tx"><b>${t(`Usa la scala letta sulla pianta (${fnum(d.quota.m, 2)} m)`, `Use the scale read on the plan (${fnum(d.quota.m, 2)} m)`)}</b><small>${t("La linea gialla: controlla che sia la quota giusta.", "The yellow line: check it's the right dimension.")}</small></span></button>` : ""}
      <p class="small muted">${t("In viola sopra la planimetria. Non è ancora salvata: guardala bene, poi correggi con gli strumenti di sempre.", "In purple over the floor plan. It isn't saved yet: look at it carefully, then fix it with the usual tools.")}</p>
      <div class="row c3rw">${pieno ? `<button class="btn sm pri" data-act="c3bozzaOk" data-v="sostituisci">✓ ${t("Sostituisci il disegno", "Replace the drawing")}</button><button class="btn sm" data-act="c3bozzaOk" data-v="aggiungi">＋ ${t("Aggiungi", "Add")}</button>`
        : `<button class="btn sm pri" data-act="c3bozzaOk" data-v="sostituisci">✓ ${t("Usa la bozza", "Use the draft")}</button>`}<button class="btn sm" data-act="c3bozzaVia">✕ ${t("Lascia stare", "Never mind")}</button></div>
      ${pieno ? `<p class="small c3warn">⚠️ ${t("«Sostituisci» toglie stanze, muri, porte e finestre di questo piano (mobili e scale restano). ↶ Annulla li rimette.", "«Replace» removes this floor's rooms, walls, doors and windows (furniture and stairs stay). ↶ Undo puts them back.")}</p>` : ""}</div>`;
  }
  const lav = BZ.fase && BZ.f === f;
  const sel = L.length > 1 ? `<select class="c3sel" data-chg="c3iaBozza" aria-label="${t("Quale IA", "Which AI")}">${L.map(id => `<option value="${esc(id)}" ${id === ia ? "selected" : ""}>${esc(nomeIA(id))}</option>`).join("")}</select>` : "";
  return `<div class="c3bz1">${corto ? "" : `<div class="c3lbl">✨ ${t("Bozza automatica", "Automatic draft")}</div>`}
    ${BZ.err && BZ.f === f ? `<p class="small c3warn">⚠️ ${esc(BZ.err)}</p>` : ""}
    ${L.length ? `<div class="row c3rw"><button class="btn sm ${pieno ? "" : "pri"}" data-act="c3bozzaIA" ${lav ? "disabled" : ""}>${BZ.fase === "ia" && lav ? "⏳ " + t("L'IA guarda la pianta…", "The AI is looking at the plan…") : "✨ " + t("Prova a riconoscere le stanze", "Try to recognise the rooms")}</button>${sel}</div>
      <p class="small muted">${t(`Con ${esc(nomeIA(ia))}: manda la planimetria all'IA e ti mostra una bozza da confermare. Può volerci un minuto.`, `With ${esc(nomeIA(ia))}: sends the floor plan to the AI and shows you a draft to confirm. It can take a minute.`)}</p>`
      : `<p class="small muted">${t("Con un'IA che legge le immagini (Google Gemini, OpenAI, Anthropic… nelle integrazioni di Home Assistant) qui proverebbe a riconoscere le stanze da sola.", "With an AI that reads images (Google Gemini, OpenAI, Anthropic… in Home Assistant's integrations) it would try to recognise the rooms here by itself.")}</p>`}
    <div class="row c3rw"><button class="btn sm" data-act="c3bozzaLinee" ${lav || !img.scala ? "disabled" : ""}>${BZ.fase === "linee" && lav ? "⏳ " + t("Cerco i muri…", "Looking for walls…") : "〰 " + t("Trova i muri nell'immagine", "Find the walls in the image")}</button></div>
    <p class="small muted">${img.scala ? t("Senza IA: cerca le linee scure e spesse (i muri) e gli spazi chiusi. Va bene con i disegni puliti del progetto, meno con le foto.", "Without AI: looks for thick dark lines (the walls) and closed spaces. Works well with clean project drawings, less with photos.")
      : t("Per cercare i muri segna prima la scala.", "To look for walls, set the scale first.")}</p></div>`;
}
/** la bozza disegnata in viola sopra la pianta (SVG in pixel dello schermo) */
export function segniBozza(f, aSchermo) {
  const d = bozzaDi(f), img = piano(f).img; if (!d || !img) return [];
  const S2 = p => aSchermo(daImg(img, p)), XY = p => { const q = S2(p); return q[0].toFixed(1) + " " + q[1].toFixed(1); }, out = [];
  for (const s of d.stanze) {
    out.push(`<path class="c3bzx" d="M${s.px.map(XY).join("L")}Z"/>`);
    const c = S2(aImg(img, G.puntoEtichetta(s.px.map(p => daImg(img, p)))));
    if (s.nome) out.push(`<text class="c3bzt" x="${c[0].toFixed(1)}" y="${c[1].toFixed(1)}" text-anchor="middle">${esc(s.nome)}</text>`);
  }
  for (const a of d.aperture) { const c = S2(a.px); out.push(`<circle class="c3bzo ${a.tipo === "porta" ? "po" : "fi"}" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="6"/>`); }
  if (d.quota && !img.scala && BZ.usaScala) out.push(`<path class="c3bzq" d="M${XY(d.quota.a)}L${XY(d.quota.b)}"/>`);
  return out;
}
