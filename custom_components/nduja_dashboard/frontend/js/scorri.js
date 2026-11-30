/* 'Nduja Dashboard — scorri col dito tra le pagine (0.8.1).
   Verso sinistra la pagina successiva del menu, verso destra la precedente: stesso ordine e stesse voci del menu
   (pagine nascoste, ordine scelto, viste per persona, pagine di stagione). Sui bordi niente giro.
   La pagina segue il dito e dal lato arriva il bordo della prossima, con icona e nome; si cambia oltre metà strada
   o con un colpo veloce, altrimenti torna al suo posto. Con grafica leggera o movimento ridotto: solo una dissolvenza breve.
   Anche col trackpad (due dita in orizzontale) e con le frecce ← → della tastiera.
   Non parte su cursori, manopole, elenchi che scorrono di lato, casa 2D/3D, grafici e luci che si trascinano,
   schede aperte, ✏️ Modifica, trascinamenti, né dal bordo sinistro (l'«indietro» di iOS). Scelta per dispositivo: sGet("scorri"). */
import { UI, PAGES, ACT, FISSI, t, esc, go, visible, sGet, sSet, leggera, menoMoto, render, toast } from "./core.js";

/** acceso su questo dispositivo? Se non si è scelto: sì su telefono e tablet (dito), no sul PC con il mouse */
export const scorriAcceso = () => { const v = sGet("scorri"); if (v === "1" || v === "0") return v === "1"; try { return matchMedia("(pointer: coarse)").matches; } catch { return false; } };
ACT.scorriSet = el => {
  sSet("scorri", el.dataset.v); render(true);
  toast(el.dataset.v === "1" ? "👆 " + t("Scorri col dito tra le pagine", "Swipe between pages") : t("Scorrimento tra le pagine spento", "Page swiping off"));
};

const BORDO = 20;        // px dal bordo sinistro: lì ce l'«indietro» di iOS e dell'app
const AVVIO = 14;        // px in orizzontale prima di decidere che è uno scorrimento
const MINIMO = 60;       // px: sotto, nemmeno un colpo veloce cambia pagina
const ANGOLO = 1.7;      // |dx| deve superare |dy| di tanto (circa 30° dall'orizzontale)
const VELOCE = .35;      // px/ms: colpo veloce
const fermo = () => leggera() || menoMoto();
const $ = s => document.querySelector(s);

/* ---------- dove siamo nel menu ---------- */
function vicini() {
  const v = visible(), i = v.indexOf(UI.page);
  return i < 0 ? null : { v, i, prima: v[i - 1] || null, dopo: v[i + 1] || null };
}
/** si può scorrere adesso? (non in Modifica, con una scheda aperta, sul salvaschermo, mentre si trascina qualcosa…) */
function bloccato() {
  if (!scorriAcceso() || !UI.page || UI.edit || UI.sheet || UI.ss || PAGES[UI.page]?.noNav) return true;
  const b = document.body.classList;
  if (b.contains("tr1on") || b.contains("vfull") || b.contains("ss-on")) return true;
  return !!document.querySelector("#more.open,[data-drag='1'],#mn1v,.sheet.open");
}
/* cose che si toccano col dito in orizzontale: lì lo scorrimento non parte */
const NO = "input,select,textarea,[contenteditable],[role=slider],[data-lug]:not([data-lug='t']),[data-lug][data-dim='1'],[data-tpg],.og1q,#m3c,.mpov,[data-mv],.ls1hd,video,.vp1,.tabbar,.more,.rail,.sheet,[data-noscorri]";
function escluso(el) {
  if (!el?.closest || el.closest(NO)) return true;
  for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const s = getComputedStyle(n), ta = s.touchAction;
    if (ta && ta !== "auto" && ta !== "manipulation" && !ta.includes("pan-x")) return true;   // superfici che usano il gesto (touch-action: none / pan-y)
    if (/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 2) return true;   // elenco che scorre di lato
  }
  return false;
}

/* ---------- disegno: la pagina che si sposta, il bordo della prossima, l'indicatore ---------- */
const col = () => $(".shell .col");
function bordo(dir, V = vicini()) {
  let p = $("#sc1p");
  if (!p) { document.body.insertAdjacentHTML("beforeend", `<div id="sc1p" class="sc1p" aria-hidden="true"></div>`); p = $("#sc1p"); }
  const id = V && (dir > 0 ? V.dopo : V.prima);
  if (!id) { p.className = "sc1p"; return null; }
  const html = `<div class="sc1pc"><span class="sc1pi">${PAGES[id].icon}</span><b>${esc(PAGES[id].title)}</b><small>${V.v.indexOf(id) + 1} / ${V.v.length}</small></div>`;
  if (p.dataset.id !== id) { p.innerHTML = html; p.dataset.id = id; }
  p.className = "sc1p " + (dir > 0 ? "dx" : "sx");
  return p;
}
function sposta(d, p, anim) {
  const c = col(); if (!c) return;
  const w = innerWidth, tr = anim ? "transform .26s cubic-bezier(.2,.8,.2,1),opacity .26s" : "none";
  c.style.transition = tr; c.style.transform = d ? `translate3d(${d}px,0,0)` : ""; c.style.opacity = d ? String(Math.max(.35, 1 - Math.abs(d) / w * .6)) : "";
  if (p) { p.style.transition = anim ? "transform .26s cubic-bezier(.2,.8,.2,1)" : "none"; p.style.transform = `translate3d(${d}px,0,0)`; }
}
function pulisci() {
  const c = col(); if (c) { c.style.transition = c.style.transform = c.style.opacity = c.style.willChange = ""; }
  const p = $("#sc1p"); if (p) { p.className = "sc1p"; p.style.transition = p.style.transform = p.style.opacity = ""; delete p.dataset.id; }
}
let indT = null;
/** pallini (o «3 / 12») e nome della pagina, per un secondo dopo ogni cambio */
function indicatore() {
  const V = vicini(); if (!V) return;
  let d = $("#sc1d");
  if (!d) { document.body.insertAdjacentHTML("beforeend", `<div id="sc1d" class="sc1d" role="status" aria-live="polite"></div>`); d = $("#sc1d"); }
  const pallini = V.v.length <= 12 ? `<span class="sc1dd">${V.v.map((k, i) => `<i class="${i === V.i ? "on" : ""}"></i>`).join("")}</span>` : `<span class="sc1dn">${V.i + 1} / ${V.v.length}</span>`;
  d.innerHTML = `${pallini}<b>${PAGES[UI.page].icon} ${esc(PAGES[UI.page].title)}</b>`;
  d.classList.add("on"); clearTimeout(indT); indT = setTimeout(() => d.classList.remove("on"), 1100);
}
let occupato = false;
/** cambia pagina nella direzione dir (+1 successiva, −1 precedente), partendo dallo spostamento d già fatto dal dito */
function cambia(dir, d = 0) {
  const V = vicini(), id = V && (dir > 0 ? V.dopo : V.prima); if (!id || occupato) return false;
  occupato = true;
  const fine = () => { go(id); requestAnimationFrame(() => { indicatore(); }); };
  if (fermo()) {   // solo una dissolvenza breve
    const c = col(); pulisci();
    if (c) { c.style.transition = "opacity .12s"; c.style.opacity = "0"; }
    setTimeout(() => { fine(); if (c) { c.style.opacity = "1"; setTimeout(() => { pulisci(); occupato = false; }, 140); } else occupato = false; }, 120);
    return true;
  }
  const p = bordo(dir, V), w = innerWidth;
  if (!d) sposta(0, p, false);
  requestAnimationFrame(() => {
    sposta(-dir * w, p, true);
    setTimeout(() => {
      fine();
      const c = col(); if (c) { c.style.transition = "none"; c.style.transform = ""; c.style.opacity = ""; }
      requestAnimationFrame(() => requestAnimationFrame(() => {   // la pagina nuova è già disegnata sotto: il bordo si dissolve
        if (p) { p.style.transition = "opacity .2s"; p.style.opacity = "0"; }
        setTimeout(() => { pulisci(); occupato = false; }, 220);
      }));
    }, 270);
  });
  return true;
}
function torna(d) {
  if (fermo() || !d) { pulisci(); return; }
  const p = $("#sc1p.dx,#sc1p.sx");
  sposta(0, p, true);
  setTimeout(pulisci, 280);
}

/* ---------- il dito ---------- */
let G = null;
document.addEventListener("touchstart", e => {
  if (G || occupato) { if (e.touches.length > 1 && G) annulla(); return; }
  if (e.touches.length !== 1 || bloccato()) return;
  const p = e.touches[0];
  if (p.clientX < BORDO) return;
  if (escluso(e.target)) return;
  const V = vicini(); if (!V || V.v.length < 2) return;
  G = { x0: p.clientX, y0: p.clientY, x: p.clientX, st: "?", dir: 0, punti: [[performance.now(), p.clientX]], p: null, V };   // il menu si legge una volta sola per gesto
}, { passive: true, capture: true });
document.addEventListener("touchmove", e => {
  if (!G) return;
  if (e.touches.length > 1) return annulla();
  const p = e.touches[0], dx = p.clientX - G.x0, dy = p.clientY - G.y0;
  if (G.st === "?") {
    if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { G = null; return; }   // scorre la pagina in su o in giù
    if (Math.abs(dx) < AVVIO) {
      /* sembra orizzontale: tengo ferma la pagina mentre decido (su iOS, una volta partito lo scorrimento, non si ferma più) */
      if (Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy) * ANGOLO && e.cancelable) e.preventDefault();
      return;
    }
    if (Math.abs(dx) < Math.abs(dy) * ANGOLO || bloccato()) { G = null; return; }   // troppo storto, o un altro gesto è partito
    G.st = "via";
    if (!fermo()) { const c = col(); if (c) c.style.willChange = "transform"; }
  }
  if (e.cancelable) e.preventDefault();   // niente scorrimento della pagina, né «indietro» del browser
  G.x = p.clientX; const t0 = performance.now(); G.punti.push([t0, p.clientX]); while (G.punti.length > 2 && t0 - G.punti[0][0] > 100) G.punti.shift();
  if (fermo()) return;
  const dir = dx < 0 ? 1 : -1, V = G.V, ce = dir > 0 ? V.dopo : V.prima;
  if (dir !== G.dir) { G.dir = dir; G.p = ce ? bordo(dir, V) : (bordo(0, V), null); }
  sposta(ce ? dx : Math.sign(dx) * Math.min(70, Math.abs(dx) * .25), G.p, false);   // sul bordo del menu: resistenza, niente giro
}, { passive: false, capture: true });
function rilascia() {
  const g = G; G = null; if (!g || g.st !== "via") return;
  const dx = g.x - g.x0, [a, b] = [g.punti[0], g.punti[g.punti.length - 1]], v = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
  const dir = dx < 0 ? 1 : -1, veloce = Math.abs(v) > VELOCE && Math.sign(v) === Math.sign(dx);
  if (Math.abs(dx) >= MINIMO && (Math.abs(dx) > innerWidth / 2 || veloce) && cambia(dir, dx)) return;
  torna(dx);
}
function annulla() { const g = G; G = null; if (g?.st === "via") torna(g.x - g.x0); }
document.addEventListener("touchend", e => { if (G && !e.touches.length) rilascia(); }, { passive: true, capture: true });
document.addEventListener("touchcancel", () => annulla(), { passive: true, capture: true });

/* ---------- trackpad: due dita in orizzontale ---------- */
let W = { acc: 0, t: 0, fermo: 0 };
window.addEventListener("wheel", e => {
  if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2) return;
  const ora = performance.now(), q = ora - W.t; W.t = ora;
  if (ora < W.fermo) { W.fermo = ora + 300; e.preventDefault(); return; }   // la coda dello slancio dopo un cambio
  if (bloccato() || escluso(e.target)) { W.acc = 0; return; }
  if (q > 220) W.acc = 0;
  W.acc += e.deltaX * (e.deltaMode === 1 ? 16 : 1);
  e.preventDefault();   // niente «indietro» del browser
  if (Math.abs(W.acc) > 110) { const dir = W.acc > 0 ? 1 : -1; W.acc = 0; W.fermo = ora + 300; if (!cambia(dir)) toastBordo(dir); }
}, { passive: false });
/* ---------- tastiera: ← → (non dove le frecce servono già: campi, cursori, luci, manopole, casa 3D, telecomando della TV) ---------- */
const NO_TASTI = "input,select,textarea,[contenteditable],[role=slider],[data-lug],[data-tpg],.og1q,.og1m,#m3c,video";
window.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
  if (bloccato() || e.target?.closest?.(NO_TASTI)) return;
  e.preventDefault(); const dir = e.key === "ArrowRight" ? 1 : -1;
  if (!cambia(dir)) toastBordo(dir);
});
let bordoT = 0;
function toastBordo(dir) { if (Date.now() - bordoT < 1500) return; bordoT = Date.now(); indicatore(); }
/* se la pagina cambia in un altro modo mentre il dito è giù (un avviso, un tocco sul menu), lascio perdere */
window.addEventListener("hashchange", () => { if (G) { G = null; pulisci(); } });
/* acceso: il browser non deve usare lo scorrimento orizzontale per tornare indietro */
FISSI.push(() => document.documentElement.classList.toggle("sc1on", scorriAcceso()));
