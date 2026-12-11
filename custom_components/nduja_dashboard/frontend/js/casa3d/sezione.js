/* 'Nduja Dashboard — 🧪 Casa 3D (0.8.21.1): ✂️ la vista in sezione, la casa tagliata lungo una linea e vista di lato (tutti i piani).
   - La linea: dritta (lungo x) o di traverso (lungo y), alla quota v della pianta; si traccia sulla pianta 2D (✂️ in alto a destra) oppure
     si sceglie qui con la piantina e il cursore. «⇄» guarda dall'altro lato.
   - Si vede: terreno, solai, lo spazio delle stanze, i muri tagliati (con porte e finestre), i soffitti (inclinati nel sottotetto, falde.js),
     il tetto con la gronda e il colmo (gli stessi pezzi della «Completa»), i mobili tagliati in grigio.
   - Le quote: l'altezza di ogni piano, il colmo, l'altezza dei muri tagliati nel sottotetto e la distanza dal muro dove il soffitto arriva
     a 1,50 m e all'altezza «in piedi» (misure.js).
   - In SVG, con i colori del tema; ⬇️ come immagine PNG (sfondo bianco, per stampare) o SVG. */
import { ACT, CHG, t, esc, fnum, openSheet, render, toast, LOC } from "../core.js";
import * as G from "./geometria.js";
import { piano, cfg } from "./dati.js";
import { disegnati, quota, altezza, solaio, nome as nomePiano, rialzo } from "./piani.js";
import { soffitto, pezziTetto, quotaIn, alChiuso, ABITABILE } from "./falde.js";
import { mobiliDi, ingombro, cima } from "./arreda.js";
import { misure as misureMobile } from "./catalogo.js";
import { altezzaPiedi } from "./misure.js";

export const SZ = { asse: "x", v: 0, verso: 1 };
const PASSO = .05;

/** i punti dove la linea taglia il poligono (in s, la coordinata lungo la linea), a coppie: [[s0, s1]…] */
function tratti(pts, asse, v) {
  const S = [];
  for (const [a, b] of G.lati(pts)) {
    const [pa, pb, qa, qb] = asse === "x" ? [a[1], b[1], a[0], b[0]] : [a[0], b[0], a[1], b[1]];
    if ((pa <= v && pb > v) || (pb <= v && pa > v)) S.push(qa + (qb - qa) * (v - pa) / (pb - pa));
  }
  S.sort((x, y) => x - y); const out = []; for (let i = 0; i + 1 < S.length; i += 2) if (S[i + 1] - S[i] > .005) out.push([S[i], S[i + 1]]); return out;
}
const punto = (s, asse, v) => asse === "x" ? [s, v] : [v, s];
/** la linea taglia il segmento a-b (un muro)? → { s, t (distanza da a), cos } */
function taglia(a, b, asse, v) {
  const [pa, pb, qa, qb] = asse === "x" ? [a[1], b[1], a[0], b[0]] : [a[0], b[0], a[1], b[1]];
  if (Math.abs(pb - pa) < 1e-9) return null;
  const k = (v - pa) / (pb - pa); if (k < -1e-6 || k > 1 + 1e-6) return null;
  const L = G.dist(a, b); return { s: qa + (qb - qa) * k, t: k * L, sin: Math.abs(pb - pa) / L };
}

/** tutto quello che serve per disegnare la sezione (in metri) */
export function calcola({ asse, v } = SZ) {
  const c = cfg(), F = disegnati().sort((a, b) => quota(a) - quota(b)), sol = solaio(), out = { piani: [], tetto: [], s0: Infinity, s1: -Infinity, y0: Infinity, y1: -Infinity };
  const allarga = (s, y) => { out.s0 = Math.min(out.s0, s); out.s1 = Math.max(out.s1, s); out.y0 = Math.min(out.y0, y); out.y1 = Math.max(out.y1, y); };
  out.rialzo = rialzo(); if (out.rialzo && F.some(f => quota(f) === 0)) allarga(0, -out.rialzo - .2);   // casa rialzata (0.8.25): il terreno più in basso
  for (const f of F) {
    const P = piano(f), y0 = quota(f), sof = soffitto(f), H = sof ? sof.max : altezza(f), pz = { f, nome: nomePiano(f), y0, H, sof, stanze: [], muri: [], mobili: [], soffitto: [] };
    for (const s of P.stanze.filter(x => Array.isArray(x.pts) && x.pts.length >= 3)) for (const [a, b] of tratti(s.pts, asse, v)) {
      pz.stanze.push({ a, b, fuori: G.fuoriDi(s), nome: s.nome }); allarga(a, y0 - sol); allarga(b, y0 + (G.fuoriDi(s) ? 1 : H));
      /* il soffitto lungo il taglio: dritto, o che segue le falde nel sottotetto */
      if (!G.fuoriDi(s)) { const L = []; for (let x = a; x <= b + 1e-9; x += Math.min(PASSO, (b - a) / 2)) L.push([x, sof ? sof.h(punto(x, asse, v)) : H]); if (L.at(-1)[0] < b - 1e-6) L.push([b, sof ? sof.h(punto(b, asse, v)) : H]); pz.soffitto.push(L); }
    }
    /* i muri tagliati (con l'apertura che c'è in quel punto) e quelli lungo la linea */
    const { muri } = G.muri(P, c), pos = G.aperturePosate(P, muri);
    for (const m of muri) {
      const x = taglia(m.a, m.b, asse, v), top = q => { const h = m.par ? G.PARAPETTO.h : sof ? Math.min(H, sof.h(q)) : H; return m.alt ? Math.min(h, m.alt) : h; };
      if (x) {
        const w = m.sp / Math.max(.2, x.sin), q = punto(x.s, asse, v), ap = pos.find(o => !o.orfana && o.w?.m === m && x.t >= o.t0 - 1e-6 && x.t <= o.t1 + 1e-6)?.ap;
        pz.muri.push({ a: x.s - w / 2, b: x.s + w / 2, h: top(q), par: !!m.par, vet: !!m.vetrata, est: m.est, ap: ap ? { porta: ["porta", "scorrevole", "arco", "garage", "cancello", "pedonale"].includes(ap.tipo), dav: +ap.dav || 0, h: +ap.h || 2.1 } : null });
        allarga(x.s - w / 2, y0); allarga(x.s + w / 2, y0 + top(q));
      } else {
        /* la linea passa dentro un muro parallelo: si vede il muro per il lungo */
        const [pa, qa, qb] = asse === "x" ? [m.a[1], m.a[0], m.b[0]] : [m.a[0], m.a[1], m.b[1]];
        if (Math.abs(pa - v) <= m.sp / 2 && Math.abs((asse === "x" ? m.b[1] : m.b[0]) - pa) < 1e-6) pz.muri.push({ a: Math.min(qa, qb), b: Math.max(qa, qb), h: top(G.lerp(m.a, m.b, .5)), lungo: true, par: !!m.par });
      }
    }
    /* i mobili tagliati */
    for (const m of mobiliDi(P)) { const T = tratti(ingombro(m), asse, v); if (!T.length) continue; const x = misureMobile(m); pz.mobili.push({ a: T[0][0], b: T.at(-1)[1], q: x.q, h: Math.max(.02, cima(m) - x.q) }); }
    out.piani.push(pz);
  }
  /* il tetto: gli stessi pezzi della «Completa» */
  const parti = out.piani.map(z => ({ P: piano(z.f), y: z.y0, alt: z.sof ? z.sof.min : altezza(z.f), f: z.f }));
  if (isFinite(out.s0)) for (const { g, base, sp } of pezziTetto(parti, c)) {
    const L = []; let cur = null;
    for (let s = out.s0 - .6; s <= out.s1 + .6; s += PASSO / 2) { const h = quotaIn(g, punto(s, asse, v)); if (h == null) { if (cur) { L.push(cur); cur = null; } continue; } (cur = cur || []).push([s, h]); allarga(s, h + .2); }
    if (cur) L.push(cur);
    for (const l of L) if (l.length > 1) out.tetto.push({ L: l, piano: g.piano, base, sp: sp || 0 });
  }
  return out;
}

/* ---------- il disegno ---------- */
const COL = {
  scuro: { bg: "#11161f", terra: "#5b4a3c", solaio: "#8f97a6", muro: "#d9dee7", muroB: "#2a2f3a", stanza: "rgba(120,160,220,.13)", fuori: "rgba(110,190,120,.12)", soff: "#9fc0ff", tetto: "#c0623f", tettoB: "#7a3b24", mob: "#6e7480", tx: "#e9edf4", tx2: "#9aa3b2", q: "#4da3ff", h150: "#ff9f0a", hpi: "#40c8e0", vetro: "#7fc4ff" },
  chiaro: { bg: "#ffffff", terra: "#8a6d55", solaio: "#6c7380", muro: "#3b414d", muroB: "#1c1f26", stanza: "rgba(40,100,200,.07)", fuori: "rgba(40,150,60,.08)", soff: "#2b6fd6", tetto: "#b24f2c", tettoB: "#6d2c16", mob: "#a7adb8", tx: "#1c1c1e", tx2: "#5c6370", q: "#0a6fdc", h150: "#c56a00", hpi: "#0a8aa0", vetro: "#5aa7e8" },
};
/**
 * La sezione in SVG. tema = "scuro" | "chiaro"; W = larghezza in pixel. Restituisce { svg, vuoto }.
 */
export function svgSezione(X = calcola(), { tema = "scuro", W = 900, verso = SZ.verso } = {}) {
  if (!X.piani.some(z => z.stanze.length)) return { vuoto: true, svg: "" };
  const C = COL[tema], hP = altezzaPiedi(), m = 1.3, s0 = X.s0 - m, s1 = X.s1 + m, y0 = X.y0 - .5, y1 = X.y1 + 1.1;
  /* a sinistra lo spazio per le quote dei piani (testo), poi il disegno */
  const PAD = 96, k = Math.min(110, (W - PAD - 15) / (s1 - s0)), Hpx = Math.round((y1 - y0) * k + 30), Wpx = Math.round((s1 - s0) * k + PAD + 15);
  const sx = s => (PAD + (verso > 0 ? s - s0 : s1 - s) * k), sy = y => (15 + (y1 - y) * k), f1 = v => v.toFixed(1);
  const rect = (a, b, ya, yb, st) => { const x0 = Math.min(sx(a), sx(b)), x1 = Math.max(sx(a), sx(b)); return `<rect x="${f1(x0)}" y="${f1(sy(yb))}" width="${f1(x1 - x0)}" height="${f1(Math.max(.5, (yb - ya) * k))}" ${st}/>`; };
  const fs = W < 500 ? 10.5 : 12, txt = (x, y, s, st = "") => `<text x="${f1(x)}" y="${f1(y)}" font-size="${fs}" ${st}>${esc(s)}</text>`;
  const o = [`<rect width="${Wpx}" height="${Hpx}" fill="${C.bg}"/>`];
  /* il terreno */
  /* casa rialzata (0.8.25): il terreno sta giù di rialzo, sotto il piano terra e i suoi terrazzi lo zoccolo pieno fino a terra */
  const r = X.rialzo || 0, terra = X.piani.find(z => Math.abs(z.y0) < 1e-6);
  const base = Math.min(...X.piani.map(z => z.y0)), suolo = terra ? -r : base;
  o.push(`<rect x="0" y="${f1(sy(suolo - .02))}" width="${Wpx}" height="${f1(Hpx - sy(suolo - .02))}" fill="${C.terra}" opacity=".35"/><path d="M0 ${f1(sy(suolo))}H${Wpx}" stroke="${C.terra}" stroke-width="2"/>`);
  const quote = [];
  for (const z of X.piani) {
    const sol = solaio();
    if (r && Math.abs(z.y0) < 1e-6) for (const q of z.stanze) if (q.fuori !== "giardino") o.push(rect(q.a, q.b, -r, -sol, `fill="${C.muro}" opacity=".55" stroke="${C.muroB}" stroke-width=".6"`));
    for (const r of z.stanze) {
      /* lo spazio della stanza: fino al soffitto (nel sottotetto sotto le falde) */
      const L = !r.fuori && z.sof ? z.soffitto.find(l => Math.abs(l[0][0] - r.a) < 1e-6) : null;
      o.push(L ? `<path d="M${f1(sx(r.a))} ${f1(sy(z.y0))}L${L.map(([q, h]) => f1(sx(q)) + " " + f1(sy(z.y0 + h))).join("L")}L${f1(sx(r.b))} ${f1(sy(z.y0))}Z" fill="${C.stanza}"/>`
        : rect(r.a, r.b, z.y0 - (X.rialzo && Math.abs(z.y0) < 1e-6 && r.fuori === "giardino" ? X.rialzo : 0), z.y0 + (r.fuori ? 1 : z.H) - (X.rialzo && Math.abs(z.y0) < 1e-6 && r.fuori === "giardino" ? X.rialzo : 0), `fill="${r.fuori ? C.fuori : C.stanza}"`));
      if (!(r.fuori === "giardino")) o.push(rect(r.a, r.b, z.y0 - sol, z.y0, `fill="${C.solaio}"`));
    }
    /* il soffitto (le linee); nel sottotetto il soffitto segue le falde */
    for (const L of z.soffitto) o.push(`<path d="M${L.map(([s, h]) => f1(sx(s)) + " " + f1(sy(z.y0 + h))).join("L")}" fill="none" stroke="${C.soff}" stroke-width="2"/>`);
    for (const mb of z.mobili) o.push(rect(mb.a, mb.b, z.y0 + mb.q, z.y0 + mb.q + mb.h, `fill="${C.mob}" opacity=".75"`));
    for (const w of z.muri) {
      const fill = w.vet ? `fill="${C.vetro}" opacity=".5"` : w.par ? `fill="${C.muro}" opacity=".7"` : `fill="${C.muro}" stroke="${C.muroB}" stroke-width=".8"`;
      if (w.lungo) { o.push(rect(w.a, w.b, z.y0, z.y0 + w.h, `fill="${C.muro}" opacity=".35"`)); continue; }
      if (w.ap) { const lo = w.ap.porta ? 0 : w.ap.dav, hi = Math.min(w.h, lo + w.ap.h);
        if (lo > .01) o.push(rect(w.a, w.b, z.y0, z.y0 + lo, fill)); if (hi < w.h - .01) o.push(rect(w.a, w.b, z.y0 + hi, z.y0 + w.h, fill));
        if (!w.ap.porta) o.push(rect(w.a, w.b, z.y0 + lo, z.y0 + hi, `fill="${C.vetro}" opacity=".35"`));
      } else o.push(rect(w.a, w.b, z.y0, z.y0 + w.h, fill));
    }
    /* le quote del piano: a sinistra l'altezza (dal pavimento al soffitto, o al punto più alto nel sottotetto) */
    const a = Math.min(...z.stanze.map(r => r.a)), b = Math.max(...z.stanze.map(r => r.b));
    if (z.stanze.length) quote.push({ x: Math.min(a, b) , y0: z.y0, y1: z.y0 + (z.sof ? Math.max(...z.soffitto.flat().map(p => p[1]), 0) : z.H), nome: z.nome });
    /* sottotetto: l'altezza dei muri tagliati e la distanza dal muro dove il soffitto arriva a 1,50 m e all'altezza «in piedi» */
    if (z.sof) {
      /* l'altezza dei muri tagliati: a metà muro, accanto */
      for (const w of z.muri) if (!w.lungo && !w.par && w.h > .3) { const xr = Math.max(sx(w.a), sx(w.b)) + 4, ym = sy(z.y0 + w.h * .36);
        o.push(`<path d="M${f1(xr)} ${f1(sy(z.y0))}V${f1(sy(z.y0 + w.h))}" stroke="${C.q}" stroke-width="1" opacity=".7"/>`, txt(xr + 3, ym, fnum(w.h, 2) + " m", `fill="${C.q}" font-weight="700"`)); }
      const dentro = z.stanze.filter(r => !r.fuori); if (!dentro.length) continue;
      const lo = Math.min(...dentro.map(r => r.a)), hi = Math.max(...dentro.map(r => r.b));
      const muroLo = z.muri.filter(w => !w.lungo && Math.abs((w.a + w.b) / 2 - lo) < .3)[0], muroHi = z.muri.filter(w => !w.lungo && Math.abs((w.a + w.b) / 2 - hi) < .3)[0];
      const fLo = muroLo ? muroLo.b : lo, fHi = muroHi ? muroHi.a : hi, prof = z.soffitto.flat().sort((p, q) => p[0] - q[0]);
      for (const [h, col] of [[ABITABILE, C.h150], ...(Math.abs(hP - ABITABILE) > .01 ? [[hP, C.hpi]] : [])]) {
        const su = prof.filter(p => p[1] >= h - 1e-6); if (!su.length) continue;
        const da = su[0][0], fino = su.at(-1)[0], yy = sy(z.y0 + h);
        o.push(`<path d="M${f1(sx(lo))} ${f1(yy)}H${f1(sx(hi))}" stroke="${col}" stroke-width="1.2" stroke-dasharray="6 4"/>`);
        for (const [w0, w1] of [[fLo, da], [fHi, fino]]) { if (Math.abs(w1 - w0) < .05) continue;
          const xa = sx(w0), xb = sx(w1); o.push(`<path d="M${f1(xa)} ${f1(yy)}H${f1(xb)}M${f1(xa)} ${f1(yy - 5)}V${f1(yy + 5)}M${f1(xb)} ${f1(yy - 5)}V${f1(yy + 5)}" stroke="${col}" stroke-width="1.6"/>`,
            txt((xa + xb) / 2, yy - 5, `${fnum(Math.abs(w1 - w0), 2)} m`, `text-anchor="middle" fill="${col}" font-weight="700"`)); }
        o.push(txt(sx(hi) + (verso > 0 ? 6 : -6), yy + 4, `${fnum(h, 2)} m`, `text-anchor="${verso > 0 ? "start" : "end"}" fill="${col}"`));
      }
    }
  }
  /* il tetto: le tegole e la falda (15 cm), il colmo con la sua altezza */
  let colmo = null;
  for (const r of X.tetto) {
    const up = r.L.map(([s, h]) => f1(sx(s)) + " " + f1(sy(h))), dn = r.L.slice().reverse().map(([s, h]) => f1(sx(s)) + " " + f1(sy(h - (r.piano ? .25 : .15))));
    o.push(`<path d="M${up.join("L")}L${dn.join("L")}Z" fill="${C.tetto}" stroke="${C.tettoB}" stroke-width="1"/>`);
    for (const p of r.L) if (!colmo || p[1] > colmo.h + 1e-6) colmo = { s: p[0], h: p[1], base: r.base, sp: r.sp };
  }
  const zc = X.piani.slice().reverse().find(z => z.sof) || X.piani.at(-1);
  if (colmo && zc) { const x = sx(colmo.s), ya = sy(zc.y0), yb = sy(colmo.h);
    o.push(`<path d="M${f1(x)} ${f1(ya)}V${f1(yb)}" stroke="${C.q}" stroke-width="1.2" stroke-dasharray="3 3"/>`, txt(x + 6, yb - 6, `${t("colmo", "ridge")} ${fnum(colmo.h - colmo.sp - zc.y0, 2)} m`, `fill="${C.q}" font-weight="700"`)); }
  /* le quote dei piani, a sinistra (o a destra se si guarda dall'altro lato) */
  const xq = 15 + 8;
  for (const q of quote) { const ya = sy(q.y0), yb = sy(q.y1);
    o.push(`<path d="M${xq} ${f1(ya)}V${f1(yb)}M${xq - 4} ${f1(ya)}H${xq + 4}M${xq - 4} ${f1(yb)}H${xq + 4}" stroke="${C.q}" stroke-width="1.4"/>`,
      txt(xq + 6, (ya + yb) / 2 + 4, `${fnum(q.y1 - q.y0, 2)} m`, `fill="${C.q}" font-weight="700"`), txt(xq + 6, (ya + yb) / 2 + 4 + fs + 2, q.nome, `fill="${C.tx2}"`)); }
  /* la lunghezza del taglio, sotto */
  const L0 = Math.min(...X.piani.flatMap(z => z.muri.filter(w => !w.lungo).map(w => w.a))), L1 = Math.max(...X.piani.flatMap(z => z.muri.filter(w => !w.lungo).map(w => w.b)));
  if (isFinite(L0) && L1 > L0) { const yy = 15 + fs + 8, xa = sx(L0), xb = sx(L1);
    o.push(`<path d="M${f1(xa)} ${f1(yy)}H${f1(xb)}M${f1(xa)} ${f1(yy - 5)}V${f1(yy + 5)}M${f1(xb)} ${f1(yy - 5)}V${f1(yy + 5)}" stroke="${C.tx2}" stroke-width="1.2"/>`, txt((xa + xb) / 2, yy - 5, `${fnum(L1 - L0, 2)} m`, `text-anchor="middle" fill="${C.tx2}"`)); }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wpx} ${Hpx}" width="${Wpx}" height="${Hpx}" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" class="c3szs">${o.join("")}</svg>`, W: Wpx, H: Hpx };
}

/* ---------- la scheda ---------- */
/** i confini della casa (per il cursore) */
function confini() { const P = disegnati().flatMap(f => piano(f).stanze.filter(s => s.pts?.length >= 3).flatMap(s => s.pts)); return P.length ? G.riquadro(P) : null; }
function verso() {
  const nord = +cfg().nord || 0, w = SZ.asse === "x" ? [0, -SZ.verso] : [SZ.verso, 0], ang = (((Math.atan2(w[0], -w[1]) * 180 / Math.PI - nord) % 360) + 360) % 360;
  return [t("nord", "north"), t("nord-est", "north-east"), t("est", "east"), t("sud-est", "south-east"), t("sud", "south"), t("sud-ovest", "south-west"), t("ovest", "west"), t("nord-ovest", "north-west")][Math.round(ang / 45) % 8];
}
/** la piantina con la linea del taglio (il piano più grande), da toccare per spostarla */
function piantina(B) {
  const F = disegnati(), f = F.reduce((a, b) => alChiuso(piano(b)).length > alChiuso(piano(a)).length ? b : a, F[0]), R = piano(f).stanze.filter(s => s.pts?.length >= 3);
  const m = .6, w = B.x1 - B.x0 + 2 * m, h = B.y1 - B.y0 + 2 * m, k = 220 / Math.max(w, h), X = p => [((p[0] - B.x0 + m) * k).toFixed(1), ((p[1] - B.y0 + m) * k).toFixed(1)];
  const lin = SZ.asse === "x" ? [X([B.x0 - m, SZ.v]), X([B.x1 + m, SZ.v])] : [X([SZ.v, B.y0 - m]), X([SZ.v, B.y1 + m])];
  const occhio = SZ.asse === "x" ? X([B.x0 - m * .5, SZ.v + SZ.verso * .5]) : X([SZ.v - SZ.verso * .5, B.y0 - m * .5]);
  return `<svg class="c3szm" viewBox="0 0 ${(w * k).toFixed(0)} ${(h * k).toFixed(0)}" data-c3szm="1" data-b="${[B.x0 - m, B.y0 - m, k].join(",")}">
    ${R.map(s => `<path class="st ${G.fuoriDi(s) ? "fu" : ""}" d="M${s.pts.map(p => X(p).join(" ")).join("L")}Z"/>`).join("")}
    <path class="ln" d="M${lin[0].join(" ")}L${lin[1].join(" ")}"/><circle class="oc" cx="${occhio[0]}" cy="${occhio[1]}" r="5"/></svg>`;
}
function scheda() {
  const B = confini(); if (!B) return `<div class="sh-head"><div><h3>✂️ ${t("Sezione", "Section")}</h3></div><button class="x" data-act="sheetClose">×</button></div><p class="small muted">${t("Disegna prima la casa.", "Draw the home first.")}</p>`;
  const lo = SZ.asse === "x" ? B.y0 : B.x0, hi = SZ.asse === "x" ? B.y1 : B.x1; SZ.v = Math.max(lo, Math.min(hi, SZ.v));
  const sh = document.getElementById("sheet")?.clientWidth, W = Math.round(Math.max(300, Math.min(980, (sh || innerWidth || 900) - 44))), X = calcola(), S = svgSezione(X, { tema: document.body.classList.contains("light") ? "chiaro" : "scuro", W });
  return `<div class="sh-head"><div><h3>✂️ ${t("Sezione", "Section")}</h3><div class="small muted">${SZ.asse === "x" ? t("Taglio dritto", "Cut across") : t("Taglio di traverso", "Cut lengthwise")} · ${fnum(SZ.v - lo, 2)} m · ${t("guardi verso", "looking")} ${verso()}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="c3szt">${piantina(B)}<div class="c3szc">
      <div class="seg c3seg2"><button class="${SZ.asse === "x" ? "act" : ""}" data-act="c3szAsse" data-v="x">↔ ${t("Dritto", "Across")}</button><button class="${SZ.asse === "y" ? "act" : ""}" data-act="c3szAsse" data-v="y">↕ ${t("Di traverso", "Lengthwise")}</button><button data-act="c3szGira">⇄ ${t("Dall'altro lato", "Other side")}</button></div>
      <input type="range" class="c3szr" min="${lo.toFixed(2)}" max="${hi.toFixed(2)}" step="0.05" value="${SZ.v.toFixed(2)}" data-chg="c3szV" aria-label="${t("Dove si taglia", "Where to cut")}">
      <small class="muted">${t("Sposta il cursore o tocca la piantina per spostare il taglio. Il pallino è dove sei tu.", "Move the slider or tap the small plan to move the cut. The dot is where you stand.")}</small></div></div>
    ${S.vuoto ? `<p class="small muted">${t("Qui il taglio non passa da nessuna stanza: spostalo.", "The cut doesn't cross any room here: move it.")}</p>` : `<div class="c3szw">${S.svg}</div>`}
    <div class="row c3rw"><button class="btn sm" data-act="c3szPng">⬇️ ${t("Immagine (PNG)", "Picture (PNG)")}</button><button class="btn sm" data-act="c3szSvg">⬇️ SVG</button></div>
    <p class="small muted">${t("L'immagine è su sfondo bianco, pronta da stampare. Le quote: altezza di ogni piano, colmo, muri del sottotetto e dove il soffitto arriva a 1,50 m e all'altezza «in piedi» (⚙️).", "The picture has a white background, ready to print. Dimensions: each floor's height, ridge, attic walls and where the ceiling reaches 1.50 m and the «standing» height (⚙️).")}</p>`;
}
/** apre la sezione: { asse, v, verso } (dalla pianta 2D), o in mezzo alla casa */
export function apriSezione(o = {}) {
  const B = confini();
  if (o.asse) Object.assign(SZ, { asse: o.asse, v: +o.v, verso: o.verso || 1 });
  else if (B && !SZ.pronta) Object.assign(SZ, { asse: "x", v: (B.y0 + B.y1) / 2, verso: 1 });
  SZ.pronta = true; openSheet(scheda);
}
ACT.c3sezione = () => apriSezione();
ACT.c3szAsse = el => { if (SZ.asse === el.dataset.v) return; const B = confini(); SZ.asse = el.dataset.v; if (B) SZ.v = SZ.asse === "x" ? (B.y0 + B.y1) / 2 : (B.x0 + B.x1) / 2; render(true); };
ACT.c3szGira = () => { SZ.verso = -SZ.verso; render(true); };
CHG.c3szV = el => { const v = parseFloat(el.value); if (Number.isFinite(v)) { SZ.v = v; render(true); } };
/* tocco sulla piantina: il taglio passa da lì */
document.addEventListener("click", e => {
  const sv = e.target.closest?.("[data-c3szm]"); if (!sv) return;
  const [x0, y0, k] = sv.dataset.b.split(",").map(Number), r = sv.getBoundingClientRect(), vb = sv.viewBox.baseVal, sc = vb.width / r.width;
  const p = [x0 + (e.clientX - r.left) * sc / k, y0 + (e.clientY - r.top) * sc / k]; SZ.v = Math.round((SZ.asse === "x" ? p[1] : p[0]) * 20) / 20; render(true);
});
function scarica(blob, nome) { const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
const nomeFile = ext => { const d = new Date(); return `casa-3d-sezione-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.${ext}`; };
ACT.c3szSvg = () => { const S = svgSezione(calcola(), { tema: "chiaro", W: 1400 }); if (S.vuoto) return; scarica(new Blob([S.svg], { type: "image/svg+xml" }), nomeFile("svg")); };
ACT.c3szPng = () => {
  const S = svgSezione(calcola(), { tema: "chiaro", W: 1400 }); if (S.vuoto) return;
  const img = new Image(), u = URL.createObjectURL(new Blob([S.svg], { type: "image/svg+xml" }));
  img.onload = () => { const c = document.createElement("canvas"), k = 2; c.width = S.W * k; c.height = S.H * k; const g = c.getContext("2d"); g.scale(k, k); g.drawImage(img, 0, 0); URL.revokeObjectURL(u);
    /* la data in basso a destra */
    g.font = "11px system-ui,sans-serif"; g.fillStyle = "#5c6370"; g.textAlign = "right"; g.fillText("'Nduja · " + new Date().toLocaleDateString(LOC), S.W - 10, S.H - 8);
    c.toBlob(b => b ? scarica(b, nomeFile("png")) : toast(t("Immagine non riuscita.", "Picture failed."), true), "image/png"); };
  img.onerror = () => { URL.revokeObjectURL(u); toast(t("Immagine non riuscita.", "Picture failed."), true); };
  img.src = u;
};
