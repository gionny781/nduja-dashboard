/* 'Nduja Dashboard — 🧪 Casa 3D (0.8.21.1): 📏 le misure scritte nella pianta e nel 3D (solo conti e testi, niente three.js).
   - «📏 Misure» si accende per questo dispositivo (c3mis) dalla pianta 2D, dalla 3D del sottotetto, da «▦ Piani» o da ⚙️.
   - Nel sottotetto: l'altezza di ogni muro (in alto al centro; «da 0,00 a 2,20 m» per i muri che seguono la falda), la linea del colmo
     con la sua altezza, sul pavimento le linee a 1,50 m (abitabile) e all'altezza «dove si sta in piedi» (c3hPiedi, 2,20 m di partenza),
     nella pianta anche le altezze agli angoli delle stanze e i m² sopra le due altezze.
   - Testi piccoli che non coprono le icone; nel 3D si spengono quando il muro sullo schermo è troppo piccolo (da lontano). */
import { ACT, CHG, sGet, sSet, t, fnum, toast, render } from "../core.js";
import * as G from "./geometria.js";
import { cfg } from "./dati.js";
import { curva, abitabile, alChiuso, ABITABILE } from "./falde.js";

export const misureAccese = () => sGet("c3mis") === "1";
/** l'altezza «dove si sta in piedi» (questo dispositivo), in metri */
export const altezzaPiedi = () => { const v = +sGet("c3hPiedi"); return v >= 100 && v <= 400 ? v / 100 : 2.2; };
const avvisa = new Set();
/** chi deve ridisegnare quando le misure si accendono (la pianta e il 3D) */
export const suMisure = f => { avvisa.add(f); return () => avvisa.delete(f); };
ACT.c3misSw = () => { sSet("c3mis", misureAccese() ? "0" : "1"); avvisa.forEach(f => { try { f(); } catch (e) { console.error(e); } }); render(true); };
CHG.c3hPiedi = el => { const v = parseFloat(String(el.value).replace(",", "."));
  if (!Number.isFinite(v) || v < 100 || v > 400) { toast(t("Scrivi un'altezza tra 100 e 400 cm", "Type a height between 100 and 400 cm"), true); return render(true); }
  sSet("c3hPiedi", String(Math.round(v))); avvisa.forEach(f => { try { f(); } catch (e) { console.error(e); } }); render(true); };

export const m2 = v => fnum(v, 2) + " m";
/** «2,20 m» o, per un muro che segue la falda, «da 0,00 a 2,20 m» */
export const testoAltezza = (ha, hb) => Math.abs(ha - hb) < .02 ? m2((ha + hb) / 2) : `${t("da", "from")} ${fnum(Math.min(ha, hb), 2)} ${t("a", "to")} ${m2(Math.max(ha, hb))}`;

/**
 * I muri del piano con la loro altezza ai due capi: [{ a, b, ha, hb, hm (al centro), L, est }].
 * Nel sottotetto il muro sale fino al soffitto (sof.h), mai più del piano; un muro con l'altezza scelta si ferma lì (come modello.js).
 */
export function altezzeMuri(P, sof, H) {
  const { muri } = G.muri(P, cfg()), out = [];
  for (const m of muri) {
    if (m.par || m.vetrata) continue;
    const L = G.dist(m.a, m.b); if (L < .3) continue;
    const top = p => { const v = sof ? Math.min(H, sof.h(p)) : H; return m.alt ? Math.min(v, m.alt) : v; };
    out.push({ a: m.a, b: m.b, ha: top(m.a), hb: top(m.b), hm: top(G.lerp(m.a, m.b, .5)), L, est: m.est, sp: m.sp });
  }
  return out;
}

/** le linee a 1,50 m e all'altezza «in piedi» (pezzi [[a, b]…] in metri) */
export function lineeSoffitto(sof) { const hP = altezzaPiedi(); return [{ h: ABITABILE, L: curva(sof, ABITABILE), c: "h150" }, ...(Math.abs(hP - ABITABILE) > .01 ? [{ h: hP, L: curva(sof, hP), c: "hpi" }] : [])]; }

/** dove mettere la scritta di una linea: a metà del pezzo più lungo */
export function puntoScritta(L) { let best = null; for (const [a, b] of L) { const l = G.dist(a, b); if (!best || l > best.l) best = { l, p: G.lerp(a, b, .5), u: G.norm(G.sub(b, a)) }; } return best; }

/**
 * I segni delle misure nella pianta 2D (SVG in pixel): la linea all'altezza «in piedi», le altezze agli angoli delle stanze e il riquadro
 * con i m². X = da metri a schermo, k = pixel per metro, W = larghezza della tela.
 */
export function segni2d(f, P, sof, X, k) {
  const out = [], hP = altezzaPiedi(), XY = p => { const q = X(p); return q[0].toFixed(1) + " " + q[1].toFixed(1); };
  const Lp = Math.abs(hP - ABITABILE) > .01 ? curva(sof, hP) : [];
  if (Lp.length) out.push(`<path class="c3hpi" d="${Lp.map(([a, b]) => `M${XY(a)}L${XY(b)}`).join("")}"/>`);
  /* le scritte delle due linee */
  for (const [L, h, c] of [[curva(sof, ABITABILE), ABITABILE, "c3qh150"], [Lp, hP, "c3qhpi"]]) { const s = puntoScritta(L); if (!s || s.l * k < 40) continue; const q = X(s.p);
    out.push(`<text class="c3qs ${c}" x="${q[0].toFixed(1)}" y="${(q[1] - 5).toFixed(1)}" text-anchor="middle">${fnum(h, 2)} m</text>`); }
  /* le altezze agli angoli delle stanze, un po' dentro la stanza */
  if (k > 26) for (const s of alChiuso(P)) {
    const n = s.pts.length, sg = G.areaSegno(s.pts) > 0 ? 1 : -1;
    s.pts.forEach((p, i) => {
      /* dentro la stanza lungo la bisettrice dell'angolo (così la scritta non sta sul muro); l'altezza è proprio nell'angolo */
      const u1 = G.norm(G.sub(s.pts[(i + n - 1) % n], p)), u2 = G.norm(G.sub(s.pts[(i + 1) % n], p)); let dir = G.norm(G.add(u1, u2));
      if (G.len(dir) < .1) dir = G.mul(G.perp(u2), sg); if (!G.dentro(G.add(p, G.mul(dir, .05)), s.pts)) dir = G.mul(dir, -1);
      const q = G.add(p, G.mul(dir, Math.min(.6, 26 / k))), sq = X(q);
      out.push(`<text class="c3qs c3qang" x="${sq[0].toFixed(1)}" y="${(sq[1] + 3.5).toFixed(1)}" text-anchor="middle">${fnum(sof.h(p), 2)}</text>`); });
  }
  return out;
}
/** il riquadro dei m² sopra le due altezze (HTML, sopra la pianta) */
export function riquadroMq(f) {
  const hP = altezzaPiedi(), a = abitabile(f), b = Math.abs(hP - ABITABILE) > .01 ? abitabile(f, hP) : null; if (!a) return "";
  const mq = v => fnum(v, 1) + " m²";
  return `<div class="c3mq"><b>📏 ${t("Misure", "Measures")}</b><span><i class="l150"></i>${t("soffitto ≥", "ceiling ≥")} ${fnum(ABITABILE, 2)} m: <b>${mq(a.alta)}</b></span>${b ? `<span><i class="lpi"></i>${t("soffitto ≥", "ceiling ≥")} ${fnum(hP, 2)} m: <b>${mq(b.alta)}</b></span>` : ""}<span class="muted">${t("su", "of")} ${mq(a.tot)} ${t("calpestabili", "floor area")}</span></div>`;
}
/** le scelte delle misure in ⚙️ (questo dispositivo) */
export function sceltaMisure() {
  return `<div class="li"><div class="tx"><b>📏 ${t("Misure", "Measures")}</b><span style="white-space:normal">${t("Nel sottotetto e in «Piani»: altezza dei muri, colmo, linee a 1,50 m e «in piedi», altezze agli angoli e m².", "In the attic and «Floors»: wall heights, ridge, lines at 1.50 m and «standing», corner heights and m².")}</span></div>
    <button class="sw ${misureAccese() ? "on" : ""}" data-act="c3misSw" role="switch" aria-checked="${misureAccese()}" aria-label="${t("Misure", "Measures")}"><i></i></button></div>
    <label class="fld1"><span>${t("Dove si sta in piedi", "Standing height")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3hPiedi" value="${Math.round(altezzaPiedi() * 100)}" aria-label="${t("Altezza in piedi", "Standing height")}"><b>cm</b></span>
      <small class="muted">${t("La seconda linea sul pavimento del sottotetto: dove il soffitto è almeno così alto (la prima è 1,50 m, l'abitabile). Vale anche per la sezione.", "The second line on the attic floor: where the ceiling is at least this high (the first is 1.50 m, the liveable limit). Also used by the section.")}</small></label>`;
}
