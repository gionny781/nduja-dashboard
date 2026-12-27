/* 'Nduja Dashboard — 🏠 Casa 3D (0.8.28, #44): il sole, la luna con la sua fase e le stelle disegnati nel cielo dietro la casa.
   - Il sole è quello di sun.sun (altezza e direzione, le stesse della luce); la luna e la fase si calcolano dalla data e dalla posizione della casa
     (zone.home), con le formule astronomiche semplificate (errore di circa un grado: basta per un disegno). Se c'è l'integrazione Luna
     (sensor.moon_phase) la fase viene da lì.
   - Il cielo è una tela 2D dietro la tela 3D (che è trasparente dove non c'è la casa): quello che la casa copre non si vede, da solo.
   - Come una foto panoramica: in orizzontale conta dove guardi (a destra della vista = a destra sullo schermo, fino a ±75°), in verticale l'altezza
     sopra l'orizzonte. Sotto l'orizzonte non si vede niente; all'alba e al tramonto un bagliore caldo dalla parte del sole.
   Niente three.js qui: vista3d.js passa la direzione della vista e la funzione che porta un punto lontano sullo schermo. */
import { S, attr } from "../core.js";

const R = Math.PI / 180, cl = (v, a, b) => Math.max(a, Math.min(b, v));
const giorni = d => d.getTime() / 864e5 + 2440587.5 - 2451545;   // giorni dal 1° gennaio 2000, 12:00 UT

/** la posizione della casa (zone.home), altrimenti il centro dell'Italia */
export function dove() {
  const la = +attr("zone.home", "latitude"), lo = +attr("zone.home", "longitude");
  return Number.isFinite(la) && Number.isFinite(lo) && (la || lo) ? [la, lo] : [42, 12.5];
}
/** longitudine del sole e della luna (gradi), latitudine della luna */
function eclittica(d) {
  const M = (357.5291 + .98560028 * d) * R, C = (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M) + .0003 * Math.sin(3 * M)) * R;
  const ls = M + C + (180 + 102.9372) * R;
  const L = (218.316 + 13.176396 * d) * R, Mm = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.22935 * d) * R;
  return { ls, lm: L + 6.289 * R * Math.sin(Mm), bm: 5.128 * R * Math.sin(F) };
}
/** altezza e azimut (gradi, az da nord in senso orario) di un astro con ascensione retta ra e declinazione dec (radianti) */
function altaz(ra, dec, d, la, lo) {
  const H = (280.16 + 360.9856235 * d + lo) * R - ra, f = la * R;
  const el = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(f) - Math.tan(dec) * Math.cos(f)) + Math.PI;
  return { el: el / R, az: ((az / R) % 360 + 360) % 360 };
}
/** ☀️ 0.8.49 (#54): il sole calcolato (per l'arco del suo giro): { el, az } */
export function sole(data = new Date(), [la, lo] = dove()) {
  const d = giorni(data), { ls } = eclittica(d), e = 23.4397 * R;
  return altaz(Math.atan2(Math.sin(ls) * Math.cos(e), Math.cos(ls)), Math.asin(Math.sin(e) * Math.sin(ls)), d, la, lo);
}
/** 0.8.49 (#54): il giro di oggi di un astro (fn = sole | luna), un punto ogni 10 minuti da mezzanotte a mezzanotte: [{ el, az, h (ora) }] */
export function giro(fn, data = new Date(), pos = dove()) {
  const d0 = new Date(data); d0.setHours(0, 0, 0, 0); const L = [];
  for (let i = 0; i <= 144; i++) { const p = fn(new Date(d0.getTime() + i * 6e5), pos); L.push({ el: p.el, az: p.az, h: i / 6 }); }
  return L;
}
/** la luna: { el, az (gradi, az da nord in senso orario), eta (0 = nuova, 0,5 = piena), luce (frazione illuminata) } */
export function luna(data = new Date(), [la, lo] = dove()) {
  const d = giorni(data), { ls, lm, bm } = eclittica(d), e = 23.4397 * R;
  const ra = Math.atan2(Math.sin(lm) * Math.cos(e) - Math.tan(bm) * Math.sin(e), Math.cos(lm)), dec = Math.asin(Math.sin(bm) * Math.cos(e) + Math.cos(bm) * Math.sin(e) * Math.sin(lm));
  const eta = (((lm - ls) / (2 * Math.PI)) % 1 + 1) % 1;
  return { ...altaz(ra, dec, d, la, lo), eta, luce: (1 - Math.cos(eta * 2 * Math.PI)) / 2 };
}
/* sensor.moon_phase dell'integrazione Luna: lo stato è una delle otto fasi */
const FASI = { new_moon: 0, waxing_crescent: .125, first_quarter: .25, waxing_gibbous: .375, full_moon: .5, waning_gibbous: .625, last_quarter: .75, waning_crescent: .875 };
/** la fase (0…1): quella calcolata, ma se l'integrazione Luna dice un'altra delle otto fasi vale la sua */
export function fase(eta) {
  const id = Object.keys(S).find(k => k.startsWith("sensor.") && /moon_phase|fase_lunare|luna$/.test(k) && FASI[S[k]?.state] != null);
  if (!id) return eta;
  const v = FASI[S[id].state], diff = Math.abs(((eta - v + 1.5) % 1) - .5);
  return diff <= .0625 ? eta : v;
}

/* le stelle: sempre le stesse (direzione e altezza fisse nel cielo della casa), più fitte in alto */
const STELLE = Array.from({ length: 70 }, (_, i) => { const r = k => { const v = Math.sin(i * 78.233 + k * 12.9898) * 43758.5453; return v - Math.floor(v); };
  return { az: r(1) * 360, el: 6 + Math.pow(r(2), .7) * 72, m: .5 + r(3) * 1.1, a: .45 + r(4) * .55 }; });

/**
 * Disegna il cielo sulla tela c (pixel CSS W × H, k = devicePixelRatio). V = {
 *   punto(az, el) → [x, y] | null   (dove sta sullo schermo una cosa a quell'azimut/altezza, già con il nord della pianta; null = fuori vista),
 *   orizzonte (y della linea dell'orizzonte), sole: { el, az }, luna: { el, az, eta }, notte: 0…1, chiaro, sud (emisfero sud: la luna è girata) }
 */
export function disegna(c, W, H, k, V) {
  const g = c.getContext("2d"); if (!g) return;
  if (c.width !== Math.round(W * k) || c.height !== Math.round(H * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
  const hy = V.orizzonte, m = Math.min(W, H);
  /* alba e tramonto: un bagliore caldo sull'orizzonte, più forte dalla parte del sole (anche quando è appena sotto) */
  const tw = cl(1 - Math.abs(V.sole.el - 1.5) / 10, 0, 1);
  if (tw > 0) {
    const ps = V.punto(V.sole.az, 0), x = ps ? ps[0] : W / 2, a = tw * (V.chiaro ? .34 : .42) * (ps ? 1 : .45);
    const Rg = g.createRadialGradient(x, hy, 0, x, hy, W * .75); Rg.addColorStop(0, `rgba(255,${V.chiaro ? 150 : 128},${V.chiaro ? 90 : 72},${a})`); Rg.addColorStop(.45, `rgba(255,120,110,${a * .35})`); Rg.addColorStop(1, "rgba(255,120,110,0)");
    g.fillStyle = Rg; g.fillRect(0, 0, W, Math.min(H, hy + H * .2));
  }
  g.save(); g.beginPath(); g.rect(0, 0, W, hy); g.clip();   /* sotto l'orizzonte niente */
  /* le stelle (solo di notte, e meno con la luna piena vicina) */
  if (V.notte > .05) for (const s of STELLE) {
    const p = V.punto(s.az, s.el); if (!p) continue;
    g.globalAlpha = s.a * V.notte * (V.chiaro ? .85 : 1); g.fillStyle = "#fff"; g.beginPath(); g.arc(p[0], p[1], s.m * (m > 700 ? 1.15 : .9), 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  /* 〰 0.8.49 (#54): l'arco del giro di oggi del sole e della luna (tratteggiati), con un puntino a ogni ora piena del sole */
  if (V.archi) for (const [k, P] of [["luna", V.archi.luna], ["sole", V.archi.sole]]) {
    if (!P) continue;
    const sol = k === "sole", col = sol ? (V.chiaro ? "rgba(214,138,30,.75)" : "rgba(255,206,120,.62)") : (V.chiaro ? "rgba(80,96,140,.6)" : "rgba(210,222,255,.48)");
    g.save(); g.strokeStyle = col; g.lineWidth = sol ? 2 : 1.6; g.setLineDash(sol ? [7, 6] : [4, 6]); g.lineCap = "round"; g.beginPath();
    let su = false;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[i - 1]; if (a.el < -1) { su = false; continue; }
      if (b && b.el < -1) { const q = V.punto(b.az + (a.az - b.az) * ((-1 - b.el) / (a.el - b.el || 1)), 0); if (q) { g.moveTo(q[0], q[1]); su = true; } }
      const p = V.punto(a.az, Math.max(0, a.el)); if (!p) { su = false; continue; }
      if (su && b && Math.abs(a.az - b.az) < 60) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); su = true;
    }
    g.stroke(); g.setLineDash([]);
    if (sol) { g.fillStyle = col; for (const a of P) if (Number.isInteger(a.h) && a.el > 0) { const p = V.punto(a.az, a.el); if (p) { g.beginPath(); g.arc(p[0], p[1], 2.4, 0, 7); g.fill(); } } }
    g.restore();
  }
  /* la luna con la sua fase: la parte in ombra appena accennata, la parte illuminata chiara; di giorno più tenue */
  if (V.luna && V.luna.el > -1) {
    const p = V.punto(V.luna.az, Math.max(0, V.luna.el)); if (p) luna2d(g, p[0], p[1], Math.max(10, m * .028), V.luna.eta, V.sud, .35 + .65 * V.notte);
  }
  /* il sole: disco con l'alone, più arancione basso sull'orizzonte */
  if (V.sole.el > -1.5) {
    const p = V.punto(V.sole.az, V.sole.el);
    if (p) {
      const r = Math.max(13, m * .036), b = cl(V.sole.el / 35, 0, 1), col = [255, Math.round(168 + 80 * b), Math.round(84 + 140 * b)];
      const A_ = g.createRadialGradient(p[0], p[1], r * .6, p[0], p[1], r * 5); A_.addColorStop(0, `rgba(${col},.5)`); A_.addColorStop(.3, `rgba(${col},.16)`); A_.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = A_; g.beginPath(); g.arc(p[0], p[1], r * 5, 0, 7); g.fill();
      const D = g.createRadialGradient(p[0] - r * .25, p[1] - r * .25, 0, p[0], p[1], r); D.addColorStop(0, "#fffdf4"); D.addColorStop(.7, `rgb(${col.map(v => Math.min(255, v + 18))})`); D.addColorStop(1, `rgb(${col})`);
      g.fillStyle = D; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill();
    }
  }
  g.restore();
}
/** la luna di raggio r: eta 0 = nuova, 0,25 = primo quarto (illuminata a destra nel nostro emisfero), 0,5 = piena */
function luna2d(g, x, y, r, eta, sud, forza) {
  g.save(); g.translate(x, y); if ((eta > .5) !== !!sud) g.scale(-1, 1);
  const Al = g.createRadialGradient(0, 0, r * .8, 0, 0, r * 3.2), luce = (1 - Math.cos(eta * 2 * Math.PI)) / 2;
  Al.addColorStop(0, `rgba(225,232,255,${.22 * forza * (.3 + .7 * luce)})`); Al.addColorStop(1, "rgba(225,232,255,0)");
  g.fillStyle = Al; g.beginPath(); g.arc(0, 0, r * 3.2, 0, 7); g.fill();
  g.fillStyle = `rgba(120,132,160,${.28 * forza})`; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();   // la parte in ombra
  const kx = Math.cos(eta * 2 * Math.PI);   // > 0: falce, < 0: gibbosa
  g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false); g.ellipse(0, 0, r * Math.abs(kx), r, 0, Math.PI / 2, Math.PI * 1.5, kx > 0); g.closePath();
  g.fillStyle = `rgba(246,243,230,${forza})`; g.fill();
  g.save(); g.clip();   /* qualche «mare», solo sulla parte illuminata */
  g.fillStyle = `rgba(170,170,160,${.35 * forza})`;
  for (const [u, v, q] of [[-.3, -.25, .22], [.2, -.35, .16], [.05, .2, .26], [-.35, .35, .12], [.4, .15, .1]]) { g.beginPath(); g.arc(u * r, v * r, q * r, 0, 7); g.fill(); }
  g.restore(); g.restore();
}
