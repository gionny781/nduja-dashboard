/* 'Nduja Dashboard — 🧪 Casa 3D: la pianta sullo schermo. Due modi:
   - vista (fuori da ✏️ Modifica): la pianta pulita (pavimenti, muri spessi, porte con l'arco, finestre, nomi e m²) con sopra
     le luci, la temperatura, il clima e la presenza delle stanze collegate a un'area; si sposta e si ingrandisce col dito;
   - modifica (✏️): gli strumenti per disegnare sopra la planimetria (planimetria.js per caricarla, raddrizzarla e segnare la scala).
   Tutto è in un <svg> disegnato in pixel dello schermo (così spessori e scritte restano nitidi a ogni ingrandimento); i dati sono in metri.
   Gesti: un dito usa lo strumento, due dita spostano e ingrandiscono; col mouse la rotellina ingrandisce, il tasto destro o centrale sposta.
   Sul telefono, mentre si mette un punto, una lente sopra il dito mostra dove cade.
   Parte 4 (0.8.20): lo strumento «🪜 Scale» (scale.js; nel piano di sopra si vede il buco con «GIÙ»), le stanze all'aperto (terrazzo con
   il parapetto, giardino), il piano di sotto in trasparenza mentre si disegna, la bozza automatica in viola (bozza.js). */
import { S, ACT, CHG, UI, AREAS, FLOORS, VERS, t, esc, fnum, sGet, sSet, toast, patch, isOn, ok, nm, moreInfo, svc, menoMoto,
  roomTemp, roomHum, roomPresence, luciContate, lightsOn, inArea, climaLavora, attr, deviceClass, OPENING, nomeNorm, areasSorted } from "../core.js";
import { scegli } from "../edit.js";
import { iconaPiccola } from "../luce.js";
import * as G from "./geometria.js";
import { D, piano, cfg, muta, provvisorio, istantanea, passo, rimetti, annulla, ripeti, puoAnnullare, puoRipetere, nuovoId, suCambio, VISTA } from "./dati.js";
import { PL, pannelloImg, pannelloScala, bordiImg, gestoImg, disegnoImg, defsImg, scalaAttiva, lega } from "./planimetria.js";
import { luciPiano, posIcone, TIPI, nascosta, candidati, dispPiano, tipoDisp, iconaDisp, attivoDisp, testoDisp } from "./icone.js";
import { def } from "./catalogo.js";
import { mobiliDi, pianta as piantaMobile, mobileSotto, puntoGira, aggancia as appoggia, normAng, stanzaIn, sotto as sottoMobile, cima } from "./arreda.js";
import { A, POSA, pannello, conflitti, acceso, elimina as eliminaMobile, termostatoStanza, scalda } from "./arredaui.js";
import { pianta as piantaScala, forma as formaScala, scaleDi, scalaSotto, puntoGira as giraScala, misure as misureScala, comoda, saleSu, TIPI_SCALA, MAT_SCALA, GIRI, matScala, daTerraScala, ringDi, RG_LATI, RG_TIPI, RG_COL, FORME_GRADINI } from "./scale.js";
import { salita, sotto as pianoSotto, sopra as pianoSopra, nome as nomePiano, elenco as elencoPiani, altezza as altPiano, rialzo, quote } from "./piani.js";
import { pannelloBozza, segniBozza } from "./bozza.js";
import { soffitto, curva, abitabile, mansarda, pianoTetto, regoleDi, nomiLati, latoDi, soffStanza } from "./falde.js";
import { riassunto as riassuntoFalda } from "./sumisura.js";
import { misureAccese, segni2d, riquadroMq, suMisure } from "./misure.js";
import { apriSezione } from "./sezione.js";
import { contenuto as contenutoStanza, trasla } from "./ridimensiona.js";
import { tettoDi } from "./dati.js";
import { lucernariDi, lucernarioSotto, pianta as piantaLuc, W0 as LUC_W, L0 as LUC_L } from "./lucernari.js";

/* ================= stato dell'editor ================= */
export const E = { f: "_", tool: "sposta", sel: null, vert: null, bozza: null, guide: [], lente: null, el: null, svg: null, W: 0, H: 0, v: null, modifica: false, ultimoTipo: "mouse", fantasma: null };
lega(E);
const STRUMENTI = () => [
  ["img", "🖼️", t("Planimetria", "Floor plan")], ["scala", "📏", t("Scala", "Scale")], ["rett", "▭", t("Stanza", "Room")], ["libera", "⬠", t("Forma libera", "Free shape")],
  ["muro", "🧱", t("Muro", "Wall")], ["porta", "🚪", t("Porta", "Door")], ["finestra", "🪟", t("Finestra", "Window")], ["mobili", "🛋️", t("Mobili", "Furniture")], ["scalini", "🪜", t("Scale", "Stairs")], ["icone", "📍", t("Dispositivi", "Devices")], ["sposta", "✋", t("Sposta", "Move")], ["cancella", "🗑", t("Cancella", "Erase")]];
export const PAV = () => [["legno_chiaro", t("Legno chiaro", "Light wood")], ["legno_scuro", t("Legno scuro", "Dark wood")], ["piastrella", t("Piastrella", "Tiles")], ["marmo", t("Marmo", "Marble")], ["moquette", t("Moquette", "Carpet")],
  ["cotto", t("Cotto", "Terracotta")], ["pietra", t("Pietra", "Stone")], ["prato", t("Prato", "Lawn")],
  ["ghiaia", t("Ghiaia", "Gravel")], ["vialetto", t("Vialetto in pietra", "Stone path")], ["autobloccanti", t("Autobloccanti", "Concrete pavers")], ["terra", t("Terra", "Soil")], ["porfido", t("Porfido", "Porphyry setts")], ["cemento", t("Cemento", "Concrete")],
  ["stampato", t("Cemento stampato", "Stamped concrete")], ["spina", t("Legno a spina", "Herringbone wood")], ["gres_legno", t("Gres effetto legno", "Wood-look tiles")], ["lastre_grandi", t("Lastre grandi", "Large slabs")]];
/** 0.8.49 (#54): i pavimenti col verso (assi, piastrelle, lastre…): si girano di 45° in 45° (stanza.pavDir) */
const SENZA_VERSO = ["moquette", "prato", "ghiaia", "terra"];
export const pavVerso = s => SENZA_VERSO.includes(s?.pav) ? 0 : [45, 90, 135].includes(+s?.pavDir) ? +s.pavDir : 0;
const APERTURE = () => ({ porta: [t("Porta", "Door"), .8, 2.1, 0], scorrevole: [t("Scorrevole", "Sliding door"), .9, 2.1, 0], arco: [t("Arco", "Arch"), 1, 2.3, 0],
  finestra: [t("Finestra", "Window"), 1.2, 1.4, .9], portafinestra: [t("Portafinestra", "French window"), 1.2, 2.3, 0],
  garage: [t("Porta del garage", "Garage door"), 2.5, 2.2, 0], cancello: [t("Cancello carraio", "Driveway gate"), 3.5, 1.6, 0], pedonale: [t("Cancelletto", "Wicket gate"), 1, 1.6, 0] });
/* 0.8.28.3: garage e cancelli (VARCHI): stile, colore, comando per aprire, chi può aprire, dopo quanto si richiude senza sensore */
const VARCHI = ["garage", "cancello", "pedonale"];
const STILI = () => ({ garage: [["sezionale", t("Sezionale", "Sectional")], ["serranda", t("Serranda", "Roller door")], ["basculante", t("Basculante", "Up-and-over")]],
  cancello: [["battente", t("A battente", "Swing")], ["scorrevole", t("Scorrevole", "Sliding")]] });
const COLORI_VARCO = () => [["bianco", t("Bianco", "White"), "#eceae4"], ["marrone", t("Marrone", "Brown"), "#5a3a26"], ["verde", t("Verde", "Green"), "#2f5b3c"],
  ["beige", t("Beige", "Beige"), "#d6c6a6"], ["zinco", t("Zinco", "Zinc"), "#9ba1a7"], ["nero", t("Nero", "Black"), "#232529"]];
/** i passaggi «da porta» (si mettono con lo strumento 🚪): porta a battente, scorrevole (legno o vetro), arco in muratura senza porta */
const DA_PORTA = ["porta", "scorrevole", "arco", "garage", "cancello", "pedonale"];
const tipoPorta = () => DA_PORTA.includes(sGet("c3tipoPorta")) ? sGet("c3tipoPorta") : "porta";
ACT.c3tipoPorta = el => { sSet("c3tipoPorta", el.dataset.v); ridisegna(); };
export const angoli = () => ({ "90": 90, "45": 45, "0": 0 }[sGet("c3angoli")] ?? 90);
export const passoGriglia = () => ({ "1": .01, "5": .05, "10": .1 }[sGet("c3passo")] ?? .05);
const toccoR = () => (E.ultimoTipo === "touch" ? 20 : 11) / E.v.k;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const cm = m => fnum(m * 100, 0) + " cm";
const mm = m => fnum(m, 2) + " m";
export const mq = a => fnum(a, 1) + " m²";

/* ---------- cache dei conti sul piano (muri, aperture, superfici): si rifanno solo quando cambiano i dati ---------- */
let CA = { d: null, f: null, c: null };
export function conti() {
  if (CA.d === D.dati && CA.f === E.f && CA.c) return CA.c;
  const P = piano(E.f), { muri, spLato } = G.muri(P, cfg()), pos = G.aperturePosate(P, muri);
  /* pc = il contorno vero (0.8.29.3: con i lati curvi delle zone all'aperto); le zone dentro un'altra non contano nella sua area */
  const ZD = G.zoneDentro(P.stanze);
  const st = new Map(P.stanze.filter(s => s.pts?.length >= 3).map(s => { const pc = G.puntiCurvi(s), cu = pc !== s.pts, n = cu ? null : G.netta(s.pts, spLato.get(s.id)); const et = G.puntoEtichetta(pc);
    const buchi = ZD.get(s.id) || [], meno = buchi.reduce((a, h) => a + G.area(h), 0);
    return [s.id, { s, pc, tot: G.area(pc), lorda: G.area(pc) - meno, netta: (n ? G.area(n) : G.area(pc)) - meno, et, r: Math.min(G.spazioIntorno(et, pc), ...buchi.map(h => G.spazioIntorno(et, h))) }]; }));
  CA = { d: D.dati, f: E.f, c: { P, muri, pos, st } }; return CA.c;
}

/** 0.8.36: quale piano si vede in trasparenza mentre si disegna: { f, sopra } o null (⚙️ «In trasparenza», questo dispositivo) */
export const trasparenza = () => ["sotto", "sopra", "no"].includes(sGet("c3trasp")) ? sGet("c3trasp") : "auto";
function pianoTrasp() {
  const m = trasparenza(); if (m === "no") return null;
  const pieno = f => f && piano(f).stanze.some(x => x.pts?.length >= 3), giu = pianoSotto(E.f), su = pianoSopra(E.f);
  if (m === "sotto") return pieno(giu) ? { f: giu, sopra: false } : null;
  if (m === "sopra") return pieno(su) ? { f: su, sopra: true } : null;
  return pieno(giu) ? { f: giu, sopra: false } : pieno(su) ? { f: su, sopra: true } : null;
}

/* ================= vista: da metri a pixel ================= */
const aSchermo = p => [(p[0] - E.v.cx) * E.v.k + E.W / 2, (p[1] - E.v.cy) * E.v.k + E.H / 2];
export const aMondo = (x, y) => [(x - E.W / 2) / E.v.k + E.v.cx, (y - E.H / 2) / E.v.k + E.v.cy];
const XY = p => { const q = aSchermo(p); return q[0].toFixed(1) + " " + q[1].toFixed(1); };
const chiaveVista = () => "c3vista_" + E.f;
/* 0.8.36: a = la vista è l'inquadratura automatica (nessuno l'ha spostata): se la tela cambia misura o si riapre, si rifà invece di restare tagliata */
function salvaVista(a = false) { E.auto = a; sSet(chiaveVista(), JSON.stringify({ cx: +E.v.cx.toFixed(3), cy: +E.v.cy.toFixed(3), k: +E.v.k.toFixed(2), ...(a ? { a: 1 } : {}) })); }
/** tutto il disegno (e la planimetria) nello schermo */
function contenuto(tuttaImg) {
  const { P } = conti(), L = tuttaImg ? [] : [...P.stanze.flatMap(s => s.pts || []), ...P.muri.flatMap(m => [m.a, m.b])];
  if (P.img && E.modifica && (P.img.vedi !== false || !L.length)) L.push(...(tuttaImg ? bordiImg({ ...P.img, crop: null }) : bordiImg(P.img)));
  return L.length ? G.riquadro(L) : { x0: 0, y0: 0, x1: 10, y1: 8 };
}
/* sul telefono, fuori dalla modifica, la tela è alta quanto serve alla casa (niente spazio vuoto sopra e sotto) */
function altezzaVista() {
  const tl = E.el?.querySelector(".c3tela"); if (!tl) return;
  if (E.modifica || E.W >= 700) { if (tl.style.height) { tl.style.height = ""; misura(); } return; }
  const B = contenuto(), w = Math.max(2, B.x1 - B.x0), h = Math.max(2, B.y1 - B.y0);
  const hh = Math.round(Math.max(300, Math.min(innerHeight * .7, (E.W - 48) * h / w + 48 + 40)));
  if (Math.abs(hh - E.H) > 2) { tl.style.height = hh + "px"; misura(); }
}
/** la tela ha cambiato misura dall'ultima inquadratura automatica (entrando in ✏️ arriva il pannello a destra) */
const daRifare = () => !!(E.auto && E.v && E.fit && (Math.abs(E.W - E.fit[0]) > 2 || Math.abs(E.H - E.fit[1]) > 2));
export function inquadra(anima, tuttaImg) {
  altezzaVista(); E.fit = [E.W, E.H];
  const B = contenuto(tuttaImg);
  const w = Math.max(2, B.x1 - B.x0), h = Math.max(2, B.y1 - B.y0), m = E.W < 600 ? 24 : 48, giu = E.W < 700 ? 40 : 0;   // sotto: i pulsanti dello zoom
  const k = cl(Math.min((E.W - 2 * m) / w, (E.H - 2 * m - giu) / h), 8, 600), dest = { cx: (B.x0 + B.x1) / 2, cy: (B.y0 + B.y1) / 2 + giu / 2 / k, k };
  const id = E.animId = (E.animId || 0) + 1;
  if (!anima || menoMoto() || !E.v) { E.v = dest; salvaVista(true); return ridisegna(); }
  const da = { ...E.v }, t0 = performance.now();
  const giro = now => { if (E.animId !== id) return; const q = Math.min(1, (now - t0) / 260), e = 1 - (1 - q) ** 3;
    E.v = { cx: da.cx + (dest.cx - da.cx) * e, cy: da.cy + (dest.cy - da.cy) * e, k: da.k * Math.pow(dest.k / da.k, e) }; disegna(); if (q < 1) requestAnimationFrame(giro); else salvaVista(true); };
  requestAnimationFrame(giro);
}
/** 0.8.36 (#45): la vista salvata non mostra niente del disegno (spostato o ridimensionato altrove): meglio rifare l'inquadratura */
function fuoriVista() {
  if (!E.v) return true;
  const B = contenuto(), a = aMondo(0, 0), b = aMondo(E.W, E.H);
  return B.x1 < a[0] || B.x0 > b[0] || B.y1 < a[1] || B.y0 > b[1];
}
function zoom(f, x = E.W / 2, y = E.H / 2) {
  const p = aMondo(x, y), k = cl(E.v.k * f, 6, 900);
  E.animId = (E.animId || 0) + 1; E.v = { cx: p[0] - (x - E.W / 2) / k, cy: p[1] - (y - E.H / 2) / k, k }; salvaVista(); ridisegna();
}

/* ================= montaggio nella pagina ================= */
let RO = null, togliCambio = null, togliMis = null, raf = 0;
/** monta l'editor dentro el (il contenitore data-keep della pagina), una volta sola per contenitore */
export function monta(el, f) {
  const nuovo = E.el !== el, cambiato = E.f !== f || E.modifica !== !!UI.edit;
  if (E.f !== f) { E.f = f; E.sel = null; E.bozza = null; CA.c = null; E.v = null; }
  E.modifica = !!UI.edit; A.ridisegna = ridisegna; A.f = E.f;
  if (E.gen !== VISTA.gen) { const prima = E.gen != null; E.gen = VISTA.gen; if (prima && E.v && !nuovo && !cambiato) { misura(); return inquadra(true); } }
  if (!nuovo && !cambiato) return;
  if (nuovo) {
    E.el = el; E.v = null;
    el.innerHTML = `<div class="c3 ${E.modifica ? "c3m" : "c3v"}"><div class="c3bar"></div><div class="c3aiuto" aria-live="polite"></div><div class="c3corpo"><div class="c3tela" tabindex="-1">
      <svg class="c3svg" xmlns="http://www.w3.org/2000/svg"><defs class="c3defs"></defs><g class="c3gimg"></g><g class="c3g"></g></svg>
      <div class="c3ov"></div>
      <div class="c3zoom"><button data-act="c3zoom" data-v="1.4" aria-label="${t("Ingrandisci", "Zoom in")}">＋</button><button data-act="c3zoom" data-v="0.714" aria-label="${t("Rimpicciolisci", "Zoom out")}">−</button><button data-act="c3fit" aria-label="${t("Tutta la casa", "Whole home")}" title="${t("Tutta la casa", "Whole home")}">⤢</button></div>
      <div class="c3att"></div><div class="c3mqw"></div>
      <svg class="c3lente" aria-hidden="true"></svg></div><div class="c3ins"></div></div></div>`;
    E.svg = el.querySelector(".c3svg");
    gesti(el.querySelector(".c3tela"));
    RO?.disconnect(); RO = new ResizeObserver(() => { misura(); if (daRifare()) inquadra(); else ridisegna(); }); RO.observe(el.querySelector(".c3tela"));
    togliCambio?.(); togliCambio = suCambio(() => ridisegna()); togliMis?.(); togliMis = suMisure(() => ridisegna());
  }
  el.firstElementChild.classList.toggle("c3m", E.modifica); el.firstElementChild.classList.toggle("c3v", !E.modifica);
  const allaVista = !nuovo && !E.modifica && cambiato;
  if (!E.modifica) { E.bozza = null; E.sel = null; E.lente = null; }
  misura(); altezzaVista();
  if (!nuovo && daRifare()) inquadra(true);
  if (!E.v) { let a = false; try { const v = JSON.parse(sGet(chiaveVista()) || "null"); if (v && [v.cx, v.cy, v.k].every(Number.isFinite)) { E.v = { cx: v.cx, cy: v.cy, k: v.k }; a = !!v.a; } } catch {} if (!E.v || a || fuoriVista()) inquadra(); else E.auto = false; }
  if (allaVista) inquadra(true);   /* finito di disegnare: la casa intera */
  ridisegna();
}
export function smonta() { RO?.disconnect(); RO = null; togliCambio?.(); togliCambio = null; E.el = null; E.svg = null; }
function misura() { const tl = E.el?.querySelector(".c3tela"); if (!tl) return; E.W = tl.clientWidth || 800; E.H = tl.clientHeight || 500; E.svg?.setAttribute("viewBox", `0 0 ${E.W} ${E.H}`); }
export function ridisegna() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; disegna(); }); }
let verDisegno = -1;
/** chiamata a ogni ridisegno della pagina: aggiorna luci e temperature solo se uno stato è cambiato */
export function statiCambiati() { if (VERS.ver !== verDisegno) ridisegna(); }

/* ================= disegno ================= */
function disegna() {
  if (!E.svg || !E.v || !E.svg.isConnected) return;
  verDisegno = VERS.ver;
  const c = conti(), { P } = c, mod = E.modifica;
  E.svg.querySelector(".c3defs").innerHTML = motivi() + defsImg(P.img);
  disegnoImg(E.svg.querySelector(".c3gimg"), P.img, mod, E, aSchermo);
  const out = [];
  if (mod) out.push(griglia());
  /* il piano di sotto in trasparenza, per ricalcare sopra di lui (0.8.20) */
  /* 0.8.36: se sotto non c'è niente (la taverna), quello di sopra, tratteggiato in un altro modo, con le scale che salgono lì (⚙️ «In trasparenza») */
  const giu = pianoSotto(E.f), tr = mod ? pianoTrasp() : null;
  const trOut = [];
  if (tr) { const Ps = piano(tr.f).stanze.filter(x => x.pts?.length >= 3); if (Ps.length) trOut.push(`<path class="${tr.sopra ? "c3sopra" : "c3sotto"}" d="${Ps.map(x => "M" + x.pts.map(XY).join("L") + "Z").join("")}"/>`);
    if (tr.sopra) { const h = salita(E.f); for (const sc of scaleDi(piano(E.f))) { try { const F = formaScala(sc, h); trOut.push(`<path class="c3sopra buco" d="M${F.pts.map(XY).join("L")}Z"/>`); } catch {} } } }
  if (!tr?.sopra) out.push(...trOut);   // il piano di sotto sotto i pavimenti (come prima); quello di sopra sopra, per allinearsi
  /* pavimenti */
  /* 0.8.29.3: le zone più grandi sotto, così l'aiuola dentro il piazzale si vede sopra */
  for (const [id, x] of [...c.st].sort((a, b) => b[1].tot - a[1].tot)) {
    const pav = PAV().some(p => p[0] === x.s.pav) ? x.s.pav : "legno_chiaro", d = "M" + x.pc.map(XY).join("L") + "Z";
    const dir = pavVerso(x.s); out.push(`<path class="c3pav" d="${d}" fill="url(#c3p-${pav}${dir ? "-r" + dir : ""})"/>`);
    if (x.s.cordolo && G.fuoriDi(x.s)) out.push(`<path class="c3cord" d="${d}" style="stroke-width:${Math.max(1.5, .08 * E.v.k).toFixed(1)}px"/>`);
    if (!mod && x.s.risc && !G.fuoriDi(x.s) && scalda(termostatoStanza(x.s))) out.push(`<path class="c3risc" d="${d}"/>`);   // 🔥 0.8.49: il pavimento che scalda
    if (!mod && x.s.area && AREAS[x.s.area]) { const L = lightsOn(x.s.area); if (L.length) out.push(`<path class="c3luce" d="${d}" style="--lc:${coloreLuci(L)}"/>`); }
    if (mod && E.sel?.tipo === "stanza" && E.sel.id === id) out.push(`<path class="c3selp" d="${d}"/>`);
  }
  if (tr?.sopra) out.push(...trOut);
  /* mobili (parte 3): sopra i pavimenti, sotto i muri; i tappeti per primi, i pensili per ultimi (tratteggiati) */
  const C3 = mod ? conflitti(E.f) : null, selM = mod && E.tool === "mobili" ? A.sel : null;
  const ordine = m => m.id === selM ? 9 : def(m.k).piatto ? -1 : +(m.q ?? (def(m.k).q || 0) / 100);   // il mobile scelto sopra gli altri
  for (const m of mobiliDi(P).sort((a, b) => ordine(a) - ordine(b)))
    out.push(piantaMobile(m, aSchermo, E.v.k, `${m.id === selM ? "sel" : ""} ${C3?.has(m.id) ? "sovr" : ""}`, acceso(m)));
  if (mod && E.fantasma) out.push(piantaMobile(E.fantasma, aSchermo, E.v.k, "fantasma"));
  /* scale (0.8.20): quelle che partono da qui («SU») e il buco di quelle che arrivano dal piano di sotto («GIÙ») */
  const hs = salita(E.f), selS = mod && E.tool === "scalini" && E.sel?.tipo === "scala" ? E.sel.id : null, testo = E.v.k > 22;
  if (giu) { const hg = salita(giu); for (const sc of scaleDi(piano(giu)).filter(saleSu)) out.push(piantaScala(sc, hg, aSchermo, { giu: true, testo })); }
  for (const sc of scaleDi(P)) out.push(piantaScala(sc, hs, aSchermo, { cls: sc.id === selS ? "sel" : "", testo }));
  /* sottotetto (0.8.20.3): la linea tratteggiata dove il soffitto è alto 1,50 m (fuori da lì non è abitabile) */
  const sof = soffitto(E.f), L15 = sof ? curva(sof) : [];
  if (L15.length) out.push(`<path class="c3h150" d="${L15.map(([a, b]) => `M${XY(a)}L${XY(b)}`).join("")}"/>`);
  /* 📏 le misure (0.8.21.1): la linea «in piedi», le altezze agli angoli, i m² */
  const mis = sof && misureAccese();
  if (mis) out.push(...segni2d(E.f, P, sof, aSchermo, E.v.k));
  /* muri (tagliati dove ci sono porte e finestre), parapetti dei terrazzi e aperture */
  out.push(`<path class="c3muro" d="${pezziMuro(c).join("")}"/>`);
  const par = c.muri.filter(m => m.par); if (par.length) out.push(`<path class="c3par" d="${par.map(m => rettMuro(m.a, m.b, m.sp, m.ea, m.eb)).join("")}"/>`);
  const vet = c.muri.filter(m => m.vetrata); if (vet.length) out.push(`<path class="c3vet" d="${vet.map(m => rettMuro(m.a, m.b, m.sp, m.ea, m.eb)).join("")}"/>`);
  for (const x of c.pos) out.push(apertura(x));
  /* lucernari (0.8.20.3): le finestre nel tetto del sottotetto, lungo la falda */
  if (sof) for (const l of lucernariDi(P)) out.push(piantaLuc(l, sof, aSchermo, mod && E.sel?.tipo === "lucernario" && E.sel.id === l.id ? "sel" : ""));
  if (mod) {
    const sm = E.sel?.tipo === "muro" ? c.muri.find(m => m.mid === E.sel.id) : null;
    if (sm) out.push(`<path class="c3selm" d="${rettMuro(sm.a, sm.b, sm.sp, sm.ea, sm.eb)}"/>`);
    if (E.tool !== "icone") for (const [, x] of c.st) out.push(etichetta(x));   // con «Icone 3D» al loro posto ci sono i nomi da trascinare
  }
  if (mod && E.tool === "icone") out.push(...segniIcone(c));
  if (mod && E.tool === "mobili") out.push(...manigliaMobile(P));
  if (mod && E.tool === "scalini") out.push(...manigliaScala(P));
  if (mod) out.push(...segniBozza(E.f, aSchermo));
  if (mod) out.push(...maniglie(c), ...bozza(), ...guide());
  out.push(...gestoImg(E, aSchermo, P.img));
  if (E.bozza?.tipo === "taglio" && E.bozza.b) { const a = aSchermo(E.bozza.a), b = aSchermo(E.bozza.b); out.push(`<path class="c3tg" d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}"/><text class="c3q" x="${b[0].toFixed(1)}" y="${(b[1] - 10).toFixed(1)}" text-anchor="middle">✂️</text>`); }
  E.svg.querySelector(".c3g").innerHTML = out.join("");
  /* i pulsanti 📏 e ✂️ sopra la pianta, e i m² delle misure */
  patch(E.el.querySelector(".c3att"), `${sof ? `<button class="${mis ? "on" : ""}" data-act="c3misSw" aria-pressed="${!!mis}" title="${t("Misure", "Measures")}" aria-label="${t("Misure", "Measures")}">📏</button>` : ""}<button class="${E.taglio ? "on" : ""}" data-act="c3taglio" aria-pressed="${!!E.taglio}" title="${t("Sezione: traccia una linea sulla pianta", "Section: draw a line on the plan")}" aria-label="${t("Sezione", "Section")}">✂️</button>`);
  patch(E.el.querySelector(".c3mqw"), E.taglio ? `<div class="c3mq"><b>✂️ ${t("Sezione", "Section")}</b><span>${t("Trascina una linea sulla pianta (dritta o di traverso): la casa si taglia lì.", "Drag a line on the plan (across or along): the home is cut there.")}</span><button class="btn sm" data-act="c3taglio">${t("Annulla", "Cancel")}</button></div>` : mis ? riquadroMq(E.f) : "");
  sopra(c);
  barra(); ispettore(); aiuto(); lente();
}
/* motivi dei pavimenti, in metri veri: assi del parquet da 20 cm, piastrelle da 60, lastre di marmo da 80 con le venature */
function motivi() {
  const k = E.v.k, o = aSchermo([0, 0]), tr = `patternTransform="translate(${o[0].toFixed(1)} ${o[1].toFixed(1)}) scale(${(k / 100).toFixed(4)})"`;
  /* 0.8.49 (#54): ogni motivo anche girato di 45°, 90° e 135° (stanza.pavDir), con lo stesso disegno */
  const p = (id, w, h, corpo) => `<pattern id="c3p-${id}" patternUnits="userSpaceOnUse" width="${w}" height="${h}" ${tr}>${corpo}</pattern>`
    + (SENZA_VERSO.includes(id) ? "" : [45, 90, 135].map(a => `<pattern id="c3p-${id}-r${a}" patternUnits="userSpaceOnUse" width="${w}" height="${h}" ${tr.replace(/"$/, ` rotate(${-a})"`)}>${corpo}</pattern>`).join(""));
  return p("legno_chiaro", 120, 20, `<rect width="120" height="20" class="pv-lc"/><path d="M0 19.5H120M70 0V20" class="pv-l"/>`)
    + p("legno_scuro", 120, 20, `<rect width="120" height="20" class="pv-ls"/><path d="M0 19.5H120M40 0V20" class="pv-l"/>`)
    + p("piastrella", 60, 60, `<rect width="60" height="60" class="pv-pi"/><path d="M0 59.5H60M59.5 0V60" class="pv-g"/>`)
    + p("marmo", 80, 80, `<rect width="80" height="80" class="pv-ma"/><path d="M0 79.5H80M79.5 0V80" class="pv-g"/><path d="M6 70C24 52 30 60 46 36S70 18 78 6" class="pv-v"/>`)
    + p("moquette", 8, 8, `<rect width="8" height="8" class="pv-mo"/><circle cx="4" cy="4" r="1" class="pv-d"/>`)
    + p("cotto", 30, 30, `<rect width="30" height="30" class="pv-co"/><path d="M0 29.5H30M29.5 0V30" class="pv-cg"/>`)
    + p("pietra", 60, 40, `<rect width="60" height="40" class="pv-pt"/><path d="M0 19.5H60M0 39.5H60M30 0V20M0 20V40M59.5 20V40" class="pv-g"/>`)
    + p("prato", 24, 24, `<rect width="24" height="24" class="pv-pr"/><path d="M4 18l1-5M11 9l1-5M18 20l-1-5M20 8l1-4" class="pv-pe"/>`)
    + p("ghiaia", 12, 12, `<rect width="12" height="12" class="pv-gh"/><circle cx="3" cy="3" r="1.4" class="pv-gs"/><circle cx="9" cy="5" r="1.1" class="pv-gs2"/><circle cx="5" cy="9.5" r="1.2" class="pv-gs2"/><circle cx="10.5" cy="10.5" r=".9" class="pv-gs"/>`)
    + p("vialetto", 80, 80, `<rect width="80" height="80" class="pv-vi"/><path d="M0 22L30 18L44 0M30 18L36 46L0 52M36 46L72 40L80 22M72 40L64 80M36 46L30 80M44 0L58 24L80 22M58 24L72 40M0 52L0 80" class="pv-vg"/>`)
    + p("autobloccanti", 40, 40, `<rect width="40" height="40" class="pv-ab"/><path d="M0 .5H40M0 10.5H20M0 20.5H40M20 30.5H40M.5 0V40M20.5 0V40M30.5 0V20M10.5 20V40" class="pv-g"/>`)
    + p("terra", 30, 30, `<rect width="30" height="30" class="pv-te"/><circle cx="6" cy="8" r="1.3" class="pv-td"/><circle cx="20" cy="4" r="1" class="pv-td"/><circle cx="14" cy="20" r="1.6" class="pv-td"/><circle cx="26" cy="24" r="1" class="pv-td"/>`)
    + p("porfido", 20, 20, `<rect width="20" height="20" class="pv-po"/><path d="M0 .5H20M0 10.5H20M.5 0V10M10.5 10V20" class="pv-g"/>`)
    + p("cemento", 80, 80, `<rect width="80" height="80" class="pv-ce"/><path d="M0 79.5H80M79.5 0V80" class="pv-g"/>`)
    + p("stampato", 90, 90, `<rect width="90" height="90" class="pv-st"/><path d="M0 18L22 12L40 0M22 12L28 38L0 44M28 38L52 30L58 0M52 30L78 24L90 18M78 24L84 52L90 56M84 52L60 62L52 30M60 62L66 90M60 62L30 70L28 38M30 70L0 76M30 70L36 90M40 0L58 0M0 44L0 76" class="pv-sg"/>`)
    /* 0.8.49 (#54): spina ungherese, gres effetto legno, lastre 60 × 120 */
    + p("spina", 60, 10, `<rect width="60" height="10" class="pv-sp"/><path d="M0 0L30 -30M0 10L30 -20M0 20L30 -10M0 30L30 0M0 40L30 10M30 0L60 30M30 10L60 40M30 -10L60 20M30 -20L60 10M30 -30L60 0M30 0V10" class="pv-l"/>`)
    + p("gres_legno", 120, 20, `<rect width="120" height="20" class="pv-gl"/><path d="M0 19.5H120M80 0V20" class="pv-g"/>`)
    + p("lastre_grandi", 60, 120, `<rect width="60" height="120" class="pv-lg"/><path d="M0 119.5H60M59.5 0V120" class="pv-g"/>`);
}
function griglia() {
  const k = E.v.k, A = aMondo(0, 0), B = aMondo(E.W, E.H);
  const step = [.05, .1, .25, .5, 1, 2, 5, 10].find(s => s * k >= 14) || 10, maj = step < 1 ? 1 : step * 5;
  let mi = "", ma = "";
  for (let x = Math.floor(A[0] / step) * step; x <= B[0]; x += step) { const sx = ((x - E.v.cx) * k + E.W / 2).toFixed(1), M = Math.abs(x / maj - Math.round(x / maj)) < 1e-6; (M ? (ma += `M${sx} 0V${E.H}`) : (mi += `M${sx} 0V${E.H}`)); }
  for (let y = Math.floor(A[1] / step) * step; y <= B[1]; y += step) { const sy = ((y - E.v.cy) * k + E.H / 2).toFixed(1), M = Math.abs(y / maj - Math.round(y / maj)) < 1e-6; (M ? (ma += `M0 ${sy}H${E.W}`) : (mi += `M0 ${sy}H${E.W}`)); }
  return `<path class="c3gr" d="${mi}"/><path class="c3gr2" d="${ma}"/>`;
}
/** un rettangolo di muro: da a a b, spesso sp, allungato di ea all'inizio e eb alla fine */
function rettMuro(a, b, sp, ea = 0, eb = 0) {
  const u = G.norm(G.sub(b, a)), n = G.mul(G.perp(u), sp / 2), a2 = G.sub(a, G.mul(u, ea)), b2 = G.add(b, G.mul(u, eb));
  return "M" + [G.add(a2, n), G.add(b2, n), G.sub(b2, n), G.sub(a2, n)].map(XY).join("L") + "Z";
}
function pezziMuro(c) {
  const out = [];
  for (const m of c.muri) {
    if (m.par || m.vetrata) continue;   // i parapetti e le vetrate delle verande a parte, più chiari
    const L = G.dist(m.a, m.b), u = G.mul(G.sub(m.b, m.a), 1 / L);
    const buchi = c.pos.filter(x => x.w?.m === m).map(x => [x.t0, x.t1]).sort((a, b) => a[0] - b[0]);
    let t = 0;
    for (const [t0, t1] of [...buchi, [L, L]]) {
      if (t0 - t > .002) out.push(rettMuro(G.add(m.a, G.mul(u, t)), G.add(m.a, G.mul(u, t0)), m.sp, t === 0 ? m.ea : 0, t0 >= L - 1e-6 ? m.eb : 0));
      t = Math.max(t, t1);
    }
  }
  return out;
}
/* porte con l'anta e l'arco, finestre con il vetro, portefinestre con il vetro e le due ante */
function apertura(x0) {
  /* 0.8.28.3: il garage si disegna come una scorrevole che sale (vano e anta), il cancello a battente come una portafinestra, scorrevole come la scorrevole,
     il cancelletto come una porta */
  const a0 = x0.ap, x = VARCHI.includes(a0.tipo) ? { ...x0, ap: { ...a0, tipo: a0.tipo === "pedonale" ? "porta" : a0.tipo === "cancello" ? (a0.stile === "scorrevole" ? "scorrevole" : "portafinestra") : "garageP" } } : x0;
  const { ap } = x, mod = E.modifica, sel = mod && E.sel?.tipo === "apertura" && E.sel.id === ap.id;
  if (x.orfana) return mod ? `<g class="c3orf"><circle cx="${aSchermo([ap.x, ap.y])[0].toFixed(1)}" cy="${aSchermo([ap.x, ap.y])[1].toFixed(1)}" r="9"/></g>` : "";
  const { u, n, m } = x.w, sp = m.sp, hw = (x.t1 - x.t0) / 2, c = x.c, A = G.sub(c, G.mul(u, hw)), B = G.add(c, G.mul(u, hw));
  const aperta = ap.ent && S[ap.ent] ? isOn(ap.ent) : false, cls = `c3ap ${DA_PORTA.includes(ap.tipo) ? "po" : "fi"} ${aperta ? "aperta" : ""} ${sel ? "sel" : ""}`;
  const nn = G.mul(n, sp / 2), stipiti = `M${XY(G.add(A, nn))}L${XY(G.sub(A, nn))}M${XY(G.add(B, nn))}L${XY(G.sub(B, nn))}`;
  const vers = (ap.verso || 1) >= 0 ? 1 : -1, k = E.v.k;
  if (ap.tipo === "arco") {   /* arco in muratura: il vano libero, tratteggiato sopra (come nei disegni dei progetti) */
    return `<g class="${cls} arc"><path class="vano" d="M${XY(G.add(A, nn))}L${XY(G.add(B, nn))}L${XY(G.sub(B, nn))}L${XY(G.sub(A, nn))}Z"/><path class="st" d="${stipiti}"/>
      <path class="arco" d="M${XY(G.add(A, nn))}L${XY(G.add(B, nn))}M${XY(G.sub(A, nn))}L${XY(G.sub(B, nn))}"/></g>`;
  }
  if (ap.tipo === "garageP") return `<g class="${cls} gar"><path class="vano" d="M${XY(G.add(A, nn))}L${XY(G.add(B, nn))}L${XY(G.sub(B, nn))}L${XY(G.sub(A, nn))}Z"/><path class="st" d="${stipiti}"/><path class="anta" d="M${XY(A)}L${XY(B)}"/></g>`;
  if (ap.tipo === "scorrevole") {   /* scorrevole: l'anta lungo il muro (dalla parte «verso»), la freccia verso dove scorre */
    const s = (ap.cern || 1) >= 0 ? 1 : -1, off = G.mul(n, vers * (sp / 2 + .03)), a0 = G.add(A, off), b0 = G.add(B, off), w = 2 * hw;
    const apert = ap.ent && S[ap.ent] && isOn(ap.ent), sh = G.mul(x.w.u, s * w * (apert ? .9 : 0)), pa = G.add(a0, sh), pb = G.add(b0, sh);
    const dove = G.add(s > 0 ? b0 : a0, G.mul(x.w.u, s * w * .9)), da = s > 0 ? b0 : a0;
    return `<g class="${cls} sc ${ap.mat === "vetro" ? "vt" : ""}"><path class="vano" d="M${XY(G.add(A, nn))}L${XY(G.add(B, nn))}L${XY(G.sub(B, nn))}L${XY(G.sub(A, nn))}Z"/><path class="st" d="${stipiti}"/>
      <path class="arco" d="M${XY(da)}L${XY(dove)}"/><path class="anta" d="M${XY(pa)}L${XY(pb)}"/></g>`;
  }
  if (ap.tipo === "porta") {
    const ce = (ap.cern || 1) >= 0 ? 1 : -1, H = ce > 0 ? B : A, O = ce > 0 ? A : B, w = 2 * hw;
    const anta = G.add(H, G.mul(n, vers * w)), sweep = G.cross(G.sub(O, H), G.sub(anta, H)) > 0 ? 0 : 1;
    return `<g class="${cls}"><path class="vano" d="M${XY(G.add(A, nn))}L${XY(G.add(B, nn))}L${XY(G.sub(B, nn))}L${XY(G.sub(A, nn))}Z"/><path class="st" d="${stipiti}"/>
      <path class="arco" d="M${XY(anta)}A${(w * k).toFixed(1)} ${(w * k).toFixed(1)} 0 0 ${sweep} ${XY(O)}"/><path class="anta" d="M${XY(H)}L${XY(anta)}"/></g>`;
  }
  const v1 = G.mul(n, sp * .12), vetro = `M${XY(G.add(A, v1))}L${XY(G.add(B, v1))}M${XY(G.sub(A, v1))}L${XY(G.sub(B, v1))}`;
  let ante = "";
  /* 🚪 0.8.39 (#45): la portafinestra a un'anta (ap.ante = 1): un arco solo, largo quanto la luce, dalla parte dei cardini (cern) */
  if (ap.tipo === "portafinestra" && ap.ante === 1) { const H = (ap.cern || 1) >= 0 ? A : B, O = H === A ? B : A, w = 2 * hw, tip = G.add(H, G.mul(n, vers * w)), sw = G.cross(G.sub(O, H), G.sub(tip, H)) > 0 ? 0 : 1;
    ante = `<path class="arco" d="M${XY(tip)}A${(w * k).toFixed(1)} ${(w * k).toFixed(1)} 0 0 ${sw} ${XY(O)}"/><path class="anta" d="M${XY(H)}L${XY(tip)}"/>`; }
  else if (ap.tipo === "portafinestra") for (const [H, s] of [[A, 1], [B, -1]]) {
    const tip = G.add(H, G.mul(n, vers * hw)), O = c, sw = G.cross(G.sub(O, H), G.sub(tip, H)) > 0 ? 0 : 1;
    ante += `<path class="arco" d="M${XY(tip)}A${(hw * k).toFixed(1)} ${(hw * k).toFixed(1)} 0 0 ${sw} ${XY(O)}"/><path class="anta" d="M${XY(H)}L${XY(tip)}"/>`;
  }
  return `<g class="${cls}"><path class="vano" d="M${XY(G.add(A, nn))}L${XY(G.add(B, nn))}L${XY(G.sub(B, nn))}L${XY(G.sub(A, nn))}Z"/><path class="st" d="${stipiti}"/><path class="vetro" d="${vetro}"/>${ante}</g>`;
}
function etichetta(x) {
  const B = G.riquadro(x.s.pts), w = (B.x1 - B.x0) * E.v.k, h = (B.y1 - B.y0) * E.v.k; if (w < 46 || h < 28) return "";
  const p = aSchermo(x.et), nome = x.s.nome || t("Stanza", "Room");
  const ar = x.s.area && AREAS[x.s.area] ? "" : `<tspan class="c3noar" dx="4">${t("· senza area", "· no area")}</tspan>`;
  return `<text class="c3et" x="${p[0].toFixed(1)}" y="${(p[1] - 2).toFixed(1)}" text-anchor="middle">${esc(nome)}${w > 120 ? ar : ""}</text><text class="c3et2" x="${p[0].toFixed(1)}" y="${(p[1] + 13).toFixed(1)}" text-anchor="middle">${mq(x.netta)}${abit(x.s.id)}</text>`;
}
/** nel sottotetto: quanti m² della stanza hanno il soffitto alto almeno 1,50 m */
function abit(id) { const a = abitabile(E.f)?.stanze.get(id); return a && a.alta < a.tot - .05 ? ` · ${fnum(a.alta, 1)} ${t("abitabili", "liveable")}` : ""; }
function coloreLuci(L) {
  const C = L.map(id => attr(id, "rgb_color")).filter(Array.isArray);
  if (!C.length) return "rgb(255,196,110)";
  const m = [0, 1, 2].map(i => Math.round(C.reduce((s, c) => s + c[i], 0) / C.length));
  return `rgb(${m.join(",")})`;
}

/* ---------- sopra la pianta (fuori dalla modifica): nomi, superfici, temperature e luci delle stanze, toccabili ---------- */
function sopra(c) {
  const ov = E.el.querySelector(".c3ov");
  if (E.modifica) { if (ov.firstChild) ov.innerHTML = ""; return; }
  const out = [], messi = new Set(Object.keys(c.P.disp || {}));
  for (const [, x] of c.st) {
    /* quanto c'è da dire dipende dallo spazio: tutto, solo nome e temperatura, solo il nome, niente */
    const B = G.riquadro(x.s.pts), w = (B.x1 - B.x0) * E.v.k, r = x.r * E.v.k;
    const liv = r >= 44 && w >= 120 ? 3 : r >= 28 && w >= 92 ? 2 : r >= 12 && w >= 52 ? 1 : 0; if (!liv) continue;
    const p = aSchermo(x.et), a = x.s.area && AREAS[x.s.area] ? x.s.area : null, nome = esc(x.s.nome || (a ? AREAS[a].name : t("Stanza", "Room")));
    const T = a && liv > 1 ? roomTemp(a) : null, Hm = a && liv > 1 ? roomHum(a) : null, pr = a && liv > 1 ? roomPresence(a) : null, C = a && liv > 1 ? inArea(a, "climate").find(id => climaLavora(id) && !messi.has(id)) : null;
    const icone = `${C ? `<i title="${esc(nm(C))}">${["cool", "dry"].includes(S[C].state) ? "❄️" : "🔥"}</i>` : ""}${pr?.on.length ? `<i title="${esc(pr.on.map(nm).join(", "))}">${pr.ic}</i>` : ""}`;
    /* la riga delle misure deve stare nella stanza: prima tutto, poi senza i m², poi solo la temperatura */
    const tt = T != null ? fnum(T) + "°" : "", hh = Hm != null ? Math.round(Hm) + "%" : "", largo = q => q.length * 6.4 + 20 + (C ? 17 : 0) + (pr?.on.length ? 17 : 0) <= w - 6;
    const info = liv === 1 ? "" : [[mq(x.netta), tt, hh], [tt, hh], [tt], [mq(x.netta)]].map(L => L.filter(Boolean).join(" · ")).filter(q => q && (liv === 3 || !q.includes("m²") || !tt)).find(largo) || "";
    const L = a && liv === 3 ? luciContate(a) : [], max = Math.max(1, Math.min(6, Math.floor((Math.min(w, 2 * r) - 8) / 39)));
    const piu = L.length > max ? 1 : 0, vis = L.slice(0, max - piu);
    const luci = vis.map(id => `<button class="c3li ${isOn(id) ? "on" : ""} ${ok(id) ? "" : "dis"}" data-act="c3luce" data-id="${id}" data-c3lp="${id}" title="${esc(nm(id))}" aria-label="${esc(nm(id))}">${iconaPiccola(id)}</button>`).join("")
      + (piu ? `<button class="c3li piu" data-act="room" data-id="${a}" aria-label="${t("Altre luci", "More lights")}">+${L.length - vis.length}</button>` : "");
    out.push(`<div class="c3lb l${liv}" style="left:${p[0].toFixed(0)}px;top:${p[1].toFixed(0)}px;max-width:${Math.max(48, Math.round(w - 6))}px">${a ? `<button class="c3nm" data-act="room" data-id="${a}">${nome}</button>` : `<span class="c3nm">${nome}</span>`}
      ${info || icone ? `<span class="c3in">${info}${icone}</span>` : ""}${luci ? `<span class="c3ch">${luci}</span>` : ""}</div>`);
  }
  /* 📍 i dispositivi messi dove stanno (0.8.20.10): l'icona col suo stato e il valore; toccandola si apre il dispositivo */
  if (E.v.k > 14) for (const x of dispPiano(c.P)) {
    const q = aSchermo(x.p), v = testoDisp(x.id);
    out.push(`<button class="c3dv ${attivoDisp(x.id) ? "on" : ""} ${ok(x.id) ? "" : "dis"} ${x.id.startsWith("climate.") ? "cl-" + (x.ic === "🔥" ? "caldo" : x.ic === "❄️" ? "freddo" : "aria") : ""}" style="left:${q[0].toFixed(0)}px;top:${q[1].toFixed(0)}px" data-act="c3mi" data-id="${esc(x.id)}" data-c3lp="${esc(x.id)}" title="${esc(nm(x.id))}" aria-label="${esc(nm(x.id))}${v ? " " + esc(v) : ""}"><i>${x.ic}</i>${v ? `<b>${esc(v)}</b>` : ""}</button>`);
  }
  patch(ov, out.join(""));
}
ACT.c3mi = el => moreInfo(el.dataset.id);
ACT.c3luce = el => { const id = el.dataset.id; if (!ok(id)) return; svc(id.split(".")[0], "toggle", {}, { entity_id: id }); };
ACT.c3zoom = el => zoom(+el.dataset.v);
ACT.c3ridisegna = () => ridisegna();
ACT.c3tuttaImg = () => inquadra(true, true);
/* dopo aver caricato la planimetria si segna la scala; dopo la scala, se non c'è ancora niente, si disegnano le stanze */
ACT.c3dopoCarica = () => { E.tool = "scala"; sSet("c3tool", "scala"); E.sel = null; inquadra(true); };
ACT.c3dopoScala = vuoto => { if (vuoto) { E.tool = "rett"; sSet("c3tool", "rett"); } ridisegna(); };
ACT.c3fit = () => inquadra(true);
/* ✂️ sezione (0.8.21.1): il prossimo trascinamento sulla pianta traccia la linea del taglio */
ACT.c3taglio = () => { E.taglio = !E.taglio; E.bozza = null; ridisegna(); if (E.taglio) toast("✂️ " + t("Trascina una linea sulla pianta: lì si taglia la casa", "Drag a line on the plan: the home is cut there")); };

/* ================= strumenti: barra, aiuto e ispettore ================= */
const SALVA = () => ({ ok: "✓ " + t("Salvato", "Saved"), salvo: "… " + t("Salvo", "Saving"), errore: "⚠️ " + t("Non salvato", "Not saved") });
function barra() {
  const b = E.el.querySelector(".c3bar");
  if (!E.modifica) { if (b.firstChild) b.innerHTML = ""; return; }
  patch(b, `<div class="c3tools" role="toolbar" aria-label="${t("Strumenti", "Tools")}">${STRUMENTI().map(([k, ic, n]) => `<button class="c3tb ${E.tool === k ? "act" : ""}" data-act="c3tool" data-v="${k}" aria-pressed="${E.tool === k}"><span class="i">${ic}</span><span>${n}</span></button>`).join("")}</div>
    <div class="c3az"><button class="c3tb2" data-act="c3annulla" ${puoAnnullare() ? "" : "disabled"} title="${t("Annulla", "Undo")}" aria-label="${t("Annulla", "Undo")}">↶</button><button class="c3tb2" data-act="c3ripeti" ${puoRipetere() ? "" : "disabled"} title="${t("Ripeti", "Redo")}" aria-label="${t("Ripeti", "Redo")}">↷</button>
</div>`);
}
ACT.c3tool = el => { finisciBozza(false); const prima = E.tool; E.tool = el.dataset.v; sSet("c3tool", E.tool); E.fantasma = null;
  if (!["sposta", "cancella"].includes(E.tool) || prima === "icone" || ["luce", "icone", "scala", "disp"].includes(E.sel?.tipo)) E.sel = null; PL.modo = null; ridisegna(); };
ACT.c3annulla = () => { finisciBozza(false); if (annulla()) { verificaSel(); toast("↶ " + t("Annullato", "Undone")); } };
ACT.c3ripeti = () => { if (ripeti()) { verificaSel(); toast("↷ " + t("Rifatto", "Redone")); } };
ACT.c3riprova = () => { import("./dati.js").then(m => m.salvaOra()); };
function verificaSel() { const P = piano(E.f), s = E.sel; if (!s) return;
  if (s.tipo === "luce") { if (!luciPiano(P).some(l => l.id === s.id)) E.sel = null; return; }
  if (s.tipo === "scala") { if (!P.scale.some(x => x.id === s.id)) E.sel = null; return; }
  if (s.tipo === "lucernario") { if (!P.lucernari.some(x => x.id === s.id)) E.sel = null; return; }
  const c = s.tipo === "stanza" || s.tipo === "icone" ? P.stanze : s.tipo === "muro" ? P.muri : s.tipo === "apertura" ? P.aperture : []; if (!c.some(x => x.id === s.id)) E.sel = null; }

function aiuto() {
  const el = E.el.querySelector(".c3aiuto"); if (!E.modifica) { if (el.firstChild) el.innerHTML = ""; return; }
  const b = E.bozza, A = angoli(), segA = `<span class="seg c3seg">${[["90", "90°"], ["45", "45°"], ["0", t("liberi", "free")]].map(([k, n]) => `<button class="${String(A) === k ? "act" : ""}" data-act="c3angoli" data-v="${k}">${n}</button>`).join("")}</span>`;
  const T = {
    img: PL.modo === "raddrizza" ? t("Tocca i due capi di un muro che deve essere dritto.", "Tap both ends of a wall that should be straight.") : PL.modo === "ritaglia" ? t("Trascina gli angoli per tenere solo la pianta.", "Drag the corners to keep only the plan.") : PL.sposta ? t("Trascina la planimetria per metterla sotto il disegno.", "Drag the floor plan under the drawing.") : "",
    scala: scalaAttiva(E) ? t("Tocca i due capi di un muro di cui sai la lunghezza; poi scrivi quanto è lungo.", "Tap both ends of a wall whose length you know; then type how long it is.") : "",
    rett: t("Trascina da un angolo all'altro della stanza, lungo il centro dei muri.", "Drag from one corner of the room to the other, along the middle of the walls."),
    libera: b?.tipo === "libera" && b.pts.length ? `${t("Tocca il prossimo angolo · tocca il primo per chiudere", "Tap the next corner · tap the first to close")} ${segA}
      <button class="btn sm pri" data-act="c3chiudi" ${b.pts.length >= 3 ? "" : "disabled"}>✓ ${t("Chiudi", "Close")}</button><button class="btn sm" data-act="c3togliPunto">↶ ${t("Punto", "Point")}</button><button class="btn sm" data-act="c3via">✕</button>`
      : `${t("Tocca gli angoli della stanza uno dopo l'altro.", "Tap the room's corners one after another.")} ${segA}`,
    muro: `${t("Trascina da un capo all'altro del muro.", "Drag from one end of the wall to the other.")} ${segA} <span class="seg c3seg">${[["1", t("Esterno", "Outer") + " " + cm(cfg().muroEst)], ["0", t("Interno", "Inner") + " " + cm(cfg().muroInt)]].map(([k, n]) => `<button class="${(sGet("c3muroEst") ?? "0") === k ? "act" : ""}" data-act="c3tipoMuro" data-v="${k}">${n}</button>`).join("")}</span>`,
    porta: `${t("Tocca un muro per metterci una porta.", "Tap a wall to put a door on it.")} <span class="seg c3seg">${DA_PORTA.map(k => `<button class="${tipoPorta() === k ? "act" : ""}" data-act="c3tipoPorta" data-v="${k}">${APERTURE()[k][0]}</button>`).join("")}</span>`,
    finestra: `${tipoFin() === "lucernario" ? t("Tocca dentro una stanza del sottotetto per metterci un lucernario (sta da solo lungo la falda).", "Tap inside an attic room to put a roof window there (it follows the slope by itself).") : t("Tocca un muro per metterci una finestra.", "Tap a wall to put a window on it.")} <span class="seg c3seg">${[["finestra", APERTURE().finestra[0]], ["portafinestra", APERTURE().portafinestra[0]], ["lucernario", t("Lucernario", "Roof window")]].map(([k, n]) => `<button class="${tipoFin() === k ? "act" : ""}" data-act="c3tipoFin" data-v="${k}">${n}</button>`).join("")}</span>`,
    sposta: E.sel ? "" : t("Tocca una stanza, un muro, una porta o una finestra per sceglierla e spostarla. Con due dita sposti la vista.", "Tap a room, wall, door or window to select and move it. Two fingers move the view."),
    cancella: t("Tocca quello che vuoi togliere. ↶ lo rimette.", "Tap what you want to remove. ↶ puts it back."),
    mobili: A.sel ? t("Trascina il mobile per spostarlo, la maniglia ↻ per girarlo. Con due dita sposti la vista.", "Drag the piece to move it, the ↻ handle to turn it. Two fingers move the view.")
      : t("Trascina un mobile dal pannello sulla pianta. Tocca un mobile già messo per spostarlo, girarlo o cambiarlo.", "Drag a piece from the panel onto the plan. Tap a piece already placed to move, turn or change it."),
    scalini: E.sel?.tipo === "scala" ? t("Trascina la scala per spostarla, la maniglia ↻ per girarla. Con due dita sposti la vista.", "Drag the stairs to move them, the ↻ handle to turn them. Two fingers move the view.")
      : `${t("Tocca dove va la scala (sale al piano di sopra).", "Tap where the stairs go (they lead to the floor above).")} <span class="seg c3seg">${TIPI_SCALA().map(([k, , n]) => `<button class="${tipoScala() === k ? "act" : ""}" data-act="c3tipoScala" data-v="${k}">${n}</button>`).join("")}</span>`,
    icone: E.sel ? "" : t("Trascina luci 💡 e dispositivi dove stanno davvero (i dispositivi si aggiungono dal pannello); i nomi delle stanze dove vuoi le loro icone nel 3D.", "Drag lights 💡 and devices to where they really are (add devices from the panel); room names to where you want their icons in 3D."),
  }[E.tool] || "";
  patch(el, `<div class="c3ai">${T}</div><span class="c3sv ${D.stato}" ${D.stato === "errore" ? 'data-act="c3riprova" role="button"' : ""}>${SALVA()[D.stato] || ""}</span>`);
}
const tipoFin = () => ["portafinestra", "lucernario"].includes(sGet("c3tipoFin")) ? sGet("c3tipoFin") : "finestra";
const lucernario = () => E.tool === "finestra" && tipoFin() === "lucernario";
const tipoScala = () => ["elle", "u", "chiocciola", "composta", "gradini", "botola"].includes(sGet("c3tipoScala")) ? sGet("c3tipoScala") : "dritta";
ACT.c3tipoScala = el => { sSet("c3tipoScala", el.dataset.v); ridisegna(); };
ACT.c3angoli = el => { sSet("c3angoli", el.dataset.v); ridisegna(); };
ACT.c3tipoMuro = el => { sSet("c3muroEst", el.dataset.v); ridisegna(); };
ACT.c3tipoFin = el => { sSet("c3tipoFin", el.dataset.v); ridisegna(); };

/* ---------- ispettore: le proprietà di quello che è scelto (o del pannello dello strumento) ---------- */
function ispettore() {
  const el = E.el.querySelector(".c3ins");
  if (!E.modifica) { if (el.firstChild) el.innerHTML = ""; el.hidden = true; return; }
  const c = conti(), s = E.sel;
  let h = "";
  if (E.tool === "icone") h = E.sel?.tipo === "luce" ? insLuce(c, E.sel.id) : E.sel?.tipo === "disp" ? insDisp(c, E.sel.id) : E.sel?.tipo === "icone" && c.st.has(E.sel.id) ? insIcone(c.st.get(E.sel.id).s) : riepilogoIcone(c);
  else if (E.tool === "mobili") h = pannello(E.f);
  else if (E.tool === "scalini") { const sc = E.sel?.tipo === "scala" ? scaleDi(c.P).find(x => x.id === E.sel.id) : null; h = sc ? insScala(sc) : riepilogoScale(c); }
  else if (E.tool === "img") h = pannelloImg(E);
  else if (E.tool === "scala") h = pannelloScala(E);
  else if (s?.tipo === "stanza" && c.st.has(s.id)) h = insStanza(c.st.get(s.id));
  else if (s?.tipo === "muro") { const m = c.P.muri.find(x => x.id === s.id); if (m) h = insMuro(m); }
  else if (s?.tipo === "apertura") { const a = c.P.aperture.find(x => x.id === s.id); if (a) h = insApertura(a, c); }
  else if (s?.tipo === "lucernario") { const l = lucernariDi(c.P).find(x => x.id === s.id); if (l) h = insLucernario(l); }
  else h = riepilogo(c);
  el.hidden = !h; patch(el, h);
}
function riepilogo(c) {
  const dentro = [...c.st.values()].filter(x => !G.fuoriDi(x.s)), fuori = [...c.st.values()].filter(x => G.fuoriDi(x.s));
  const tot = dentro.reduce((s, x) => s + x.netta, 0), n = dentro.length, tf = fuori.reduce((s, x) => s + x.netta, 0);
  const ab = abitabile(E.f), senza = [...c.st.values()].filter(x => !x.s.area || !AREAS[x.s.area]).length, giu = pianoSotto(E.f), daCopiare = giu && !c.P.stanze.length ? piano(giu).stanze.length : 0;
  return `<div class="c3h">🏠 ${elencoPiani().length > 1 ? esc(nomePiano(E.f)) : t("Questo piano", "This floor")}</div>
    <div class="c3num"><b>${n}</b><span>${n === 1 ? t("stanza", "room") : t("stanze", "rooms")}</span><b>${mq(tot)}</b><span>${t("calpestabili", "floor area")}</span>${fuori.length ? `<b>${mq(tf)}</b><span>${t("all'aperto", "outdoors")}</span>` : ""}${ab ? `<b>${mq(ab.alta)}</b><span>${t("abitabili (soffitto ≥ 1,50 m)", "liveable (ceiling ≥ 1.50 m)")}</span>` : ""}</div>
    ${ab ? `<p class="small muted">🏠 ${t("Sottotetto: la linea tratteggiata segna dove il soffitto è alto 1,50 m. Muretti e pendenza in ⚙️.", "Attic: the dashed line marks where the ceiling is 1.50 m high. Knee walls and pitch in ⚙️.")}</p>` : ""}
    ${c.P.img && !c.P.stanze.length ? pannelloBozza(E.f) : ""}
    ${daCopiare ? `<button class="btn sm" data-act="c3copiaSotto">⧉ ${t(`Parti dalle ${daCopiare} stanze di «${nomePiano(giu)}»`, `Start from the ${daCopiare} rooms of «${nomePiano(giu)}»`)}</button>
      <p class="small muted">${t("Copio le forme (senza nomi, porte e mobili): poi unisci, cancella e sposta quello che serve.", "I copy the shapes (without names, doors or furniture): then merge, delete and move what you need.")}</p>` : ""}
    ${senza ? `<p class="small muted">${t(`${senza} senza area di Home Assistant: toccale con ✋ Sposta per collegarle, così mostrano luci e temperature.`, `${senza} without a Home Assistant area: tap them with ✋ Move to link them, so they show lights and temperatures.`)}</p>` : ""}
    ${staccateBox(c)}
    ${c.pos.some(x => x.orfana) ? `<p class="small c3warn">⚠️ ${t("Alcune porte o finestre non stanno più su un muro (pallino rosso): spostale o cancellale.", "Some doors or windows are no longer on a wall (red dot): move or delete them.")}</p>` : ""}
    <p class="small muted">${t("Disegna lungo il centro dei muri: due stanze vicine si toccano sullo stesso lato e il muro tra loro diventa interno da solo.", "Draw along the middle of the walls: two neighbouring rooms touch on the same side and the wall between them becomes an inner wall by itself.")}</p>`;
}
/* stanze staccate (0.8.20.5): tra due stanze vicine con uno spazio in mezzo vengono due muri esterni grossi invece di uno interno */
function staccateBox(c) {
  const L = G.staccate(c.P.stanze); if (!L.length) return "";
  const nomi = [...new Set(L.flatMap(x => [x.i, x.j]))].slice(0, 4).map(i => esc(c.P.stanze[i].nome || t("Stanza", "Room"))).join(", ");
  return `<p class="small c3warn">⚠️ ${t(`${L.length === 1 ? "Due stanze sono staccate" : `${L.length} coppie di stanze sono staccate`} (${nomi}…): tra loro c'è uno spazio, così ognuna fa il suo muro esterno da ${cm(cfg().muroEst)} invece di un muro interno da ${cm(cfg().muroInt)}.`,
    `${L.length === 1 ? "Two rooms are apart" : `${L.length} pairs of rooms are apart`} (${nomi}…): there's a gap between them, so each one makes its own ${cm(cfg().muroEst)} outer wall instead of one ${cm(cfg().muroInt)} inner wall.`)}</p>
    <button class="btn sm c3pro" data-act="c3avvicina">🧲 ${t("Unisci le stanze vicine", "Join neighbouring rooms")}</button>
    <p class="small muted">${t("Porto i lati che si guardano a metà strada: il muro tra loro diventa interno. ↶ Annulla lo rimette com'era.", "I move the facing sides to meet halfway: the wall between them becomes an inner wall. ↶ Undo puts it back.")}</p>`;
}
ACT.c3avvicina = () => {
  const n = G.staccate(piano(E.f).stanze).length;
  if (muta(d => { const P = pianoDi(d), prima = JSON.stringify(P.stanze); P.stanze = G.avvicina(P.stanze); if (JSON.stringify(P.stanze) === prima) return false;
    /* porte e finestre: sul muro nuovo più vicino */
    const { muri } = G.muri(P, { ...cfg(), ...(d.cfg || {}) });
    for (const ap of P.aperture || []) { const w = G.muroDi([ap.x, ap.y], muri, .5); if (w) { ap.x = +w.q[0].toFixed(3); ap.y = +w.q[1].toFixed(3); } } }))
    toast("🧲 " + t(`Unite: ${n === 1 ? "un muro ora è interno" : n + " muri ora sono interni"}`, `Joined: ${n === 1 ? "one wall is now inner" : n + " walls are now inner"}`), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]);
  else toast(t("Non sono riuscito a unirle: spostale a mano con ✋ Sposta.", "I couldn't join them: move them by hand with ✋ Move."), true);
};
/** area proposta dal nome della stanza (le aree già usate in questo piano dopo) */
export function areaDalNome(nome, f, tranne) {
  const n = nomeNorm(nome); if (n.length < 3) return null;
  const usate = new Set(piano(f).stanze.filter(s => s.id !== tranne && s.area).map(s => s.area)), A = areasSorted(true);
  const libere = A.filter(a => !usate.has(a)), stessoPiano = a => (AREAS[a].floor || "_") === f || f === "_";
  for (const L of [libere.filter(stessoPiano), libere]) {
    const ug = L.find(a => nomeNorm(AREAS[a].name) === n); if (ug) return ug;
    const parte = L.filter(a => { const m = nomeNorm(AREAS[a].name); return m.length >= 3 && (n.includes(m) || m.includes(n)); });
    if (parte.length === 1) return parte[0];
  }
  return null;
}
export const pavDalNome = nome => /bagn|bath|wc|doccia|lavanderia|laundry|cucina|kitchen|cottura/i.test(nome) ? "piastrella" : /soggiorno|salotto|living|salone|pranzo|dining/i.test(nome) ? "legno_scuro" : /ingresso|corridoio|hall|disimpegno|entrata|scale/i.test(nome) ? "marmo" : "legno_chiaro";
function insStanza(x) {
  const s = x.s, a = s.area && AREAS[s.area] ? s.area : "", f = E.f, usate = new Set(piano(f).stanze.filter(o => o.id !== s.id && o.area).map(o => o.area));
  const libere = areasSorted(true).filter(k => !usate.has(k) && ((AREAS[k].floor || "_") === f || f === "_" || !Object.keys(FLOORS).length)).slice(0, 12);
  const prop = !a ? areaDalNome(s.nome || "", f, s.id) : null;
  return `<div class="c3h">▭ ${esc(s.nome || t("Stanza", "Room"))}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    ${!a && libere.length ? `<div class="c3lbl">${t("Che stanza è?", "Which room is it?")}</div><div class="c3chips">${libere.map(k => `<button class="${prop === k ? "pro" : ""}" data-act="c3areaChip" data-id="${k}">${esc(AREAS[k].name)}</button>`).join("")}</div>` : ""}
    <label class="fld1"><span>${t("Nome", "Name")}</span><input data-chg="c3nome" data-id="${s.id}" value="${esc(s.nome || "")}" placeholder="${t("Es. Cucina", "E.g. Kitchen")}" maxlength="40" enterkeyhint="done"></label>
    <label class="fld1"><span>${t("Area di Home Assistant", "Home Assistant area")}</span><select data-chg="c3area" data-id="${s.id}"><option value="">${t("Nessuna (solo disegno)", "None (drawing only)")}</option>
      ${areasSorted(true).map(k => `<option value="${k}" ${k === a ? "selected" : ""}>${esc(AREAS[k].name)}${FLOORS[AREAS[k].floor] ? " · " + esc(FLOORS[AREAS[k].floor].name) : ""}${usate.has(k) ? " ✓" : ""}</option>`).join("")}</select></label>
    ${prop ? `<button class="btn sm c3pro" data-act="c3areaChip" data-id="${prop}">✨ ${t("Collega a", "Link to")} «${esc(AREAS[prop].name)}»</button>` : ""}
    <p class="small muted c3sp">${t("Con l'area la pianta mostra le luci, la temperatura e chi c'è.", "With the area the plan shows lights, temperature and presence.")}</p>
    <div class="c3lbl">${t("Dove", "Where")}</div>
    <div class="seg c3seg2">${[["", "🏠 " + t("Dentro", "Indoors")], ["veranda", "🪟 " + t("Veranda", "Conservatory")], ["terrazzo", "🌿 " + t("Terrazzo o balcone", "Terrace or balcony")], ["giardino", "🌳 " + t("Giardino", "Garden")]].map(([k, n]) => `<button class="${(G.verandaDi(s) ? "veranda" : G.fuoriDi(s) || "") === k ? "act" : ""}" data-act="c3fuori" data-v="${k}">${n}</button>`).join("")}</div>
    ${G.verandaDi(s) ? `<p class="small muted">${t("Chiusa e coperta come una stanza (ha il tetto e conta nei m²), ma i lati liberi sono vetrate. Verso la casa resta il muro esterno; porte scorrevoli e finestre si mettono anche sulle vetrate.", "Closed and covered like a room (it has the roof and counts in the m²), but the open sides are glass. Towards the house the outer wall stays; sliding doors and windows can go on the glass too.")}</p>` : ""}
    ${G.fuoriDi(s) === "terrazzo" ? `<div class="c3lbl">${t("Parapetto sui lati liberi", "Railing on the open sides")}</div>
      <div class="seg c3seg2">${PAR_NOMI().map(([k, n]) => `<button class="${(s.par || "ringhiera") === k ? "act" : ""}" data-act="c3par" data-v="${k}">${n}</button>`).join("")}</div>
      <div class="c3nr"><span>${t("Altezza", "Height")}</span><button data-act="c3parHD" data-d="-0.05" aria-label="−">−</button><input inputmode="decimal" data-chg="c3parHV" value="${Math.round(G.parH(s) * 100)}"><small>cm</small><button data-act="c3parHD" data-d="0.05" aria-label="+">＋</button></div>
      <div class="c3lbl">${t("Colore della ringhiera", "Railing colour")}</div>
      <div class="seg c3seg2">${[["nero", t("Nera", "Black")], ["grigio", t("Grigia", "Grey")], ["bianco", t("Bianca", "White")], ["legno", t("Legno", "Wood")], ["verde", t("Verde", "Green")]].map(([k, n]) => `<button class="${(s.parC || "nero") === k ? "act" : ""}" data-act="c3parC" data-v="${k}">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Per un lato diverso dagli altri (per esempio il muretto solo davanti), tocca quel lato.", "For one side different from the others (e.g. the low wall only at the front), tap that side.")}</p>` : ""}
    ${G.fuoriDi(s) ? `<p class="small muted">${t("Il muro verso la casa resta un muro esterno; i lati liberi hanno il parapetto o niente (giardino).", "The wall towards the house stays an outer wall; the open sides get the railing or nothing (garden).")}</p>
      <div class="c3lbl">🧱 ${t("Cordolo", "Kerb")}</div><div class="seg c3seg2">${[["", t("No", "No")], ["si", t("Sì, tutto intorno", "Yes, all around")]].map(([k, n]) => `<button class="${(s.cordolo ? "si" : "") === k ? "act" : ""}" data-act="c3cordolo" data-v="${k}">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Un bordo in cemento alto 8 cm, largo 8, lungo i lati liberi: per aiuole e piazzali. Un'aiuola disegnata dentro un'altra zona sta sopra di lei.", "A concrete edge 8 cm high and 8 wide along the open sides: for flower beds and yards. A bed drawn inside another area sits on top of it.")}</p>` : ""}
    <div class="c3lbl">${t("Pavimento", "Floor")}</div><div class="c3pavs">${PAV().map(([k, n]) => `<button class="${(s.pav || "legno_chiaro") === k ? "act" : ""}" data-act="c3pav" data-v="${k}" data-id="${s.id}"><i class="c3sw p-${k}"></i><span>${n}</span></button>`).join("")}</div>
    ${SENZA_VERSO.includes(s.pav) ? "" : `<div class="c3lbl">${t("Verso del pavimento", "Floor direction")}</div><div class="seg c3seg2">${[[0, "↔ 0°"], [45, "⤢ 45°"], [90, "↕ 90°"], [135, "⤡ 135°"]].map(([v, n]) => `<button class="${pavVerso(s) === v ? "act" : ""}" data-act="c3pavDir" data-v="${v}" aria-label="${t("Gira il motivo di", "Turn the pattern by")} ${v}°">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Come sono posate le assi o le piastrelle: gira il motivo nella pianta e nel 3D.", "How the boards or tiles are laid: turns the pattern on the plan and in 3D.")}</p>`}
    <div class="c3num"><b>${mq(x.netta)}</b><span>${t("calpestabili", "floor area")}</span><b>${mq(x.lorda)}</b><span>${t("al centro dei muri", "to wall centres")}</span><b>${mm(G.perimetro(x.pc))}</b><span>${t("perimetro", "perimeter")}</span></div>
    ${G.fuoriDi(s) ? "" : riscPavimento(s)}
    ${mansarda(E.f) && soffitto(E.f) && !G.fuoriDi(s) ? soffPiano(s) : ""}
    <div class="c3lbl">✋ ${t("Sposta la stanza", "Move the room")}</div>
    <div class="c3frecce sm" role="group" aria-label="${t("Sposta la stanza", "Move the room")}">${[[0, -1, "↑", t("Su", "Up")], [-1, 0, "←", t("Sinistra", "Left")], [1, 0, "→", t("Destra", "Right")], [0, 1, "↓", t("Giù", "Down")]].map(([x, y, ic, n]) => `<button class="btn sm" data-act="c3stFreccia" data-x="${x}" data-y="${y}" aria-label="${n} ${cm(passoGriglia())}">${ic}</button>`).join("")}</div>
    <div class="li c3sw1"><div class="tx"><b>${t("Con quello che c'è dentro", "With what's inside")}</b><span style="white-space:normal">${t(`Mobili, luci, dispositivi, scale, porte e finestre sui suoi lati. Le frecce spostano di ${cm(passoGriglia())} (l'aggancio in ⚙️).`, `Furniture, lights, devices, stairs, doors and windows on its sides. The arrows move by ${cm(passoGriglia())} (the snap in ⚙️).`)}</span></div>
      <button class="sw ${spostaDentro() ? "on" : ""}" data-act="c3spostaDentroSw" role="switch" aria-checked="${spostaDentro()}" aria-label="${t("Sposta la stanza con quello che c'è dentro", "Move the room with what's inside")}"><i></i></button></div>
    <p class="small muted">${t("Trascina la stanza per spostarla, un lato per allargarla, i pallini per gli angoli; quelli piccoli a metà dei lati aggiungono un angolo.", "Drag the room to move it, a side to resize it, the dots for the corners; the small ones in the middle of the sides add a corner.")}</p>
    ${E.vert != null && s.pts.length > 3 ? `<button class="btn sm" data-act="c3togliVert" data-id="${s.id}">✕ ${t("Togli l'angolo scelto", "Remove the selected corner")}</button>` : ""}
    ${spessoreLato(x)}
    <button class="btn sm bad c3del" data-act="c3elimina">🗑 ${t("Elimina la stanza", "Delete the room")}</button>`;
}
/** 🔥 0.8.49 (#54): il riscaldamento a pavimento della stanza, col suo termostato (anche senza caldaia collegata) */
function riscPavimento(s) {
  const on = !!s.risc, e = on ? termostatoStanza(s) : null, n = t("Riscaldamento a pavimento", "Underfloor heating");
  return `<div class="li c3sw1"><div class="tx"><b>🔥 ${n}</b><span style="white-space:normal">${t("Mentre il termostato della stanza scalda, nel 3D il pavimento mostra i tubi caldi che pulsano. Non serve la caldaia collegata.", "While the room's thermostat is heating, the 3D floor shows the warm pipes pulsing. No boiler needs to be linked.")}</span></div>
    <button class="sw ${on ? "on" : ""}" data-act="c3riscSw" role="switch" aria-checked="${on}" aria-label="${esc(n)}"><i></i></button></div>
    ${on ? `<button class="btn sm c3sens" data-act="c3riscTerm">${e ? `${scalda(e) ? "🔥" : "⚪"} ${esc(nm(e))}${s.risc === "auto" ? " · " + t("della stanza", "the room's") : ""}` : "＋ " + t("Scegli il termostato", "Pick the thermostat")}</button>
      ${e ? "" : `<p class="small muted">${t("Non trovo un termostato nell'area di questa stanza: sceglilo tu (un clima, oppure l'interruttore o la valvola del collettore).", "I can't find a thermostat in this room's area: pick it (a climate entity, or the manifold's switch or valve).")}</p>`}` : ""}`;
}
ACT.c3riscSw = () => modSel(o => { if (o.risc) delete o.risc; else o.risc = "auto"; });
ACT.c3riscTerm = () => { const sel = E.sel, st = piano(E.f).stanze.find(x => x.id === sel?.id); if (!st) return;
  scegli({ titolo: "🔥 " + t("Termostato del pavimento", "Floor thermostat"), sotto: t("Quando scalda (riscalda, o acceso), il pavimento della stanza si scalda nel 3D.", "When it's heating (or on), the room's floor warms up in 3D."), auto: false, nessuno: true,
    attuale: typeof st.risc === "string" && st.risc !== "auto" ? st.risc : "", filtro: id => /^(climate|switch|valve|input_boolean)\./.test(id),
    onPick: id => { E.sel = sel; modSel(o => { o.risc = !id || id === "none" ? "auto" : id; }); } }); };
/** 🏠 nel sottotetto: il soffitto piano della stanza (0.8.21.1, stanza.soff), per esempio il controsoffitto dello studio */
function soffPiano(s) {
  const v = soffStanza(s);
  return `<div class="c3lbl">🏠 ${t("Soffitto piano", "Flat ceiling")}</div>
    <div class="c3nr"><span>${t("Altezza", "Height")}</span><button data-act="c3soffD" data-d="-0.05" aria-label="−5 cm">−</button><input inputmode="decimal" data-chg="c3soffV" value="${v != null ? Math.round(v * 100) : ""}" placeholder="${t("tetto", "roof")}" aria-label="${t("Altezza del soffitto piano (cm)", "Flat ceiling height (cm)")}"><small>cm</small><button data-act="c3soffD" data-d="0.05" aria-label="+5 cm">＋</button></div>
    <p class="small muted">${v != null ? t(`Il soffitto di questa stanza è piano a ${fnum(v, 2)} m (dove il tetto è più basso segue il tetto). Vuoto = segue le falde.`, `This room's ceiling is flat at ${fnum(v, 2)} m (where the roof is lower it follows the roof). Empty = it follows the slopes.`)
      : t("Vuoto: il soffitto segue le falde. Scrivi un'altezza se la stanza ha un controsoffitto piano (per esempio 220 cm).", "Empty: the ceiling follows the slopes. Type a height if the room has a flat false ceiling (e.g. 220 cm).")}</p>`;
}
ACT.c3soffD = el => modSel(o => { const sof = soffitto(E.f), ora = soffStanza(o) ?? Math.min(sof?.colmo ?? 2.4, 2.4); o.soff = Math.round(cl(ora + +el.dataset.d, .5, 8) * 100) / 100; });
CHG.c3soffV = el => { const v = parseFloat(String(el.value).replace(",", "."));
  if (!String(el.value).trim()) return modSel(o => { if (o.soff == null) return false; delete o.soff; });
  if (!Number.isFinite(v) || v < 50 || v > 800) { toast(t("Scrivi un'altezza tra 50 e 800 cm (vuoto = segue il tetto)", "Type a height between 50 and 800 cm (empty = follows the roof)"), true); return ridisegna(); }
  modSel(o => { o.soff = Math.round(v) / 100; }); };
/** 🏠 la falda del lato toccato, se è un lato esterno del piano più alto (0.8.21.1): si apre in ⚙️ */
function faldaLato(s, i) {
  const T = tettoDi(cfg()); if (T.tipo === "piano" || pianoTetto() !== E.f) return "";
  const RG = regoleDi(E.f, T), l = RG && latoDi(RG.lati, s.pts[i], s.pts[(i + 1) % s.pts.length]); if (!l) return "";
  const nome = nomiLati(RG.lati)[RG.lati.indexOf(l)];
  return `<div class="c3lbl">🏠 ${t("Falda di questo lato", "This side's roof slope")} · ${esc(nome)}</div>
    <p class="small muted" style="margin:2px 0 6px">${T.falde ? riassuntoFalda(l) : t("Come tutto il tetto", "Like the whole roof") + " · " + riassuntoFalda(l)}</p>
    <button class="btn sm" data-act="c3faldaApri" data-id="${esc(l.id)}">✎ ${T.falde ? t("Cambia la falda", "Change the slope") : t("Falda su misura", "Custom slope")}</button>`;
}
/** 🧱 lo spessore del muro sul lato toccato (0.8.20.11): 10, 30 o quello che scrivi; vale per tutto il muro, anche dalla stanza vicina */
function spessoreLato(x) {
  const s = x.s, i = E.lato?.id === s.id ? E.lato.i : null;
  if (G.fuoriDi(s) && i != null && i < s.pts.length) return curvaLato(s, i) + (G.fuoriDi(s) === "terrazzo" ? spessoreLato0(x, i) : "");
  return spessoreLato0(x, i);
}
/** 〰️ 0.8.29.3: il lato scelto di una zona all'aperto, dritto o curvo, con la freccia in cm */
function curvaLato(s, i) {
  const L = G.dist(s.pts[i], s.pts[(i + 1) % s.pts.length]), f = G.curvaDi(s, i), ok_ = curvabile(s, i);
  return `<div class="c3lbl">〰️ ${t("Lato scelto", "Chosen side")} · ${fnum(L, 2)} m</div>
    ${ok_ ? `<div class="seg c3seg2"><button class="${f ? "" : "act"}" data-act="c3curva" data-v="0">${t("Dritto", "Straight")}</button><button class="${f ? "act" : ""}" data-act="c3curva" data-v="${f ? f : Math.min(1, L / 4).toFixed(2)}">〰️ ${t("Curvo", "Curved")}</button></div>
    ${f ? `<div class="c3nr"><span>${t("Freccia", "Bulge")}</span><button data-act="c3curvaD" data-d="-0.05" aria-label="−5 cm">−</button><input inputmode="decimal" data-chg="c3curvaV" value="${Math.round(f * 100)}" aria-label="${t("Freccia (cm)", "Bulge (cm)")}"><small>cm</small><button data-act="c3curvaD" data-d="0.05" aria-label="+5 cm">＋</button></div>` : ""}
    <p class="small muted">${t("Trascina il pallino 〰️ a metà del lato per piegarlo. Freccia = quanto il centro del lato si stacca dalla linea dritta: positiva verso fuori, negativa verso dentro (al massimo metà del lato).", "Drag the 〰️ dot in the middle of the side to bend it. Bulge = how far the middle of the side moves away from the straight line: positive outwards, negative inwards (at most half the side).")}</p>`
      : `<p class="small muted">${t("Questo lato tocca la casa: resta dritto.", "This side touches the house: it stays straight.")}</p>`}`;
}
const modCurva = fn => { const L = E.lato; if (!L) return; muta(d => { const st = pianoDi(d).stanze.find(o => o.id === L.id); if (!st || L.i >= st.pts.length) return false;
  const a = st.pts[L.i], b = st.pts[(L.i + 1) % st.pts.length], M_ = G.dist(a, b) / 2, cu = { ...(st.curve || {}) }, v = fn(G.curvaDi(st, L.i));
  if (v == null || Math.abs(v) < .005) delete cu[L.i]; else cu[L.i] = Math.round(cl(v, -M_, M_) * 100) / 100;
  if (Object.keys(cu).length) st.curve = cu; else delete st.curve; }); };
ACT.c3curva = el => modCurva(() => +el.dataset.v);
ACT.c3curvaD = el => modCurva(f => (f || 0) + +el.dataset.d);
CHG.c3curvaV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v)) { toast(t("Scrivi la freccia in cm (0 = dritto)", "Type the bulge in cm (0 = straight)"), true); return ridisegna(); } modCurva(() => v / 100); };
ACT.c3cordolo = el => modSel(o => { if (!!o.cordolo === !!el.dataset.v) return false; if (el.dataset.v) o.cordolo = true; else delete o.cordolo; });
function spessoreLato0(x, i) {
  const s = x.s;
  if (i == null || i >= s.pts.length) return `<p class="small muted">🧱 ${t("Tocca un lato della stanza per scegliere lo spessore e l'altezza di quel muro.", "Tap a side of the room to choose that wall's thickness and height.")}</p>`;
  const c = conti(), m = c.muri.find(w => w.st === s.id && w.id.startsWith(`s${s.id}:${i}:`)) || c.muri.find(w => !w.man && G.suSegmento(G.lerp(s.pts[i], s.pts[(i + 1) % s.pts.length], .5), w.a, w.b).d < .02);
  if (G.fuoriDi(s) === "terrazzo") { const sc = s.pl?.[i];
    return `<div class="c3lbl">🧱 ${t("Parapetto di questo lato", "Railing on this side")} · ${fnum(G.dist(s.pts[i], s.pts[(i + 1) % s.pts.length]), 2)} m</div>
      <div class="seg c3seg2"><button class="${sc == null ? "act" : ""}" data-act="c3parLato" data-v="">${t("Come gli altri", "Like the others")}</button>${PAR_NOMI().map(([k, n]) => `<button class="${sc === k ? "act" : ""}" data-act="c3parLato" data-v="${k}">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Il lato verso la casa resta un muro: qui conta solo per i lati liberi.", "The side towards the house stays a wall: this only matters for the open sides.")}</p>`; }
  const ora = m?.sp ?? null, mano = G.spMano(s, i), cm_ = v => Math.round(v * 100);
  const scelte = [[.1, "10 cm"], [.15, "15 cm"], [.2, "20 cm"], [.3, "30 cm"], [.4, "40 cm"]];
  return `<div class="c3lbl">🧱 ${t("Spessore del muro scelto", "Thickness of the chosen wall")} · ${fnum(G.dist(s.pts[i], s.pts[(i + 1) % s.pts.length]), 2)} m</div>
    <div class="seg c3seg2">${scelte.map(([v, n]) => `<button class="${ora != null && Math.abs(ora - v) < .004 ? "act" : ""}" data-act="c3spLato" data-v="${v}">${n}</button>`).join("")}</div>
    <div class="c3nr"><span>${t("Spessore", "Thickness")}</span><button data-act="c3spLatoD" data-d="-0.01" aria-label="−">−</button><input inputmode="decimal" data-chg="c3spLatoV" value="${ora != null ? cm_(ora) : ""}"><small>cm</small><button data-act="c3spLatoD" data-d="0.01" aria-label="+">＋</button></div>
    ${mano != null ? `<button class="btn sm" data-act="c3spLato" data-v="">↺ ${t("Come gli altri muri", "Like the other walls")} (${t("interni", "inner")} ${cm(cfg().muroInt)}, ${t("esterni", "outer")} ${cm(cfg().muroEst)})</button>` : ""}
    <p class="small muted">${t("Vale per tutto il muro di questo lato, anche visto dalla stanza accanto. Gli spessori di partenza di tutti i muri si cambiano in ⚙️.", "It applies to the whole wall on this side, seen from the next room too. The default thickness of all walls is in ⚙️.")}</p>
    ${altezzaLato(s, i, m)}${faldaLato(s, i)}`;
}
/** ↕ l'altezza del muro scelto: di solito fino al soffitto (nel sottotetto segue il tetto); scritta, il muro si ferma lì */
const altezzaPiano = () => { const sof = soffitto(E.f); return sof ? sof.max ?? sof.colmo ?? cfg().alt : altPiano(E.f); };
function altezzaLato(s, i, m) {
  const h = G.altMano(s, i), sof = soffitto(E.f);
  return `<div class="c3lbl">↕ ${t("Altezza del muro", "Wall height")}</div>
    <div class="seg c3seg2"><button class="${h == null && m?.alt == null ? "act" : ""}" data-act="c3hLato" data-v="">${sof ? t("Fino al tetto", "Up to the roof") : t("Fino al soffitto", "Up to the ceiling")}</button>${[[1, "100 cm"], [1.2, "120 cm"], [1.5, "150 cm"], [2.1, "210 cm"]].map(([v, n]) => `<button class="${Math.abs((m?.alt ?? -1) - v) < .004 ? "act" : ""}" data-act="c3hLato" data-v="${v}">${n}</button>`).join("")}</div>
    <div class="c3nr"><span>${t("Altezza", "Height")}</span><button data-act="c3hLatoD" data-d="-0.05" aria-label="−">−</button><input inputmode="decimal" data-chg="c3hLatoV" value="${m?.alt != null ? Math.round(m.alt * 100) : ""}" placeholder="${sof ? t("tetto", "roof") : Math.round(altPiano(E.f) * 100)}"><small>cm</small><button data-act="c3hLatoD" data-d="0.05" aria-label="+">＋</button></div>
    <p class="small muted">${sof ? t("Nel sottotetto il muro segue la falda; con un'altezza scritta si ferma lì (mai più su del tetto). L'altezza dei muretti dove appoggia il tetto, per tutto il piano, è in ⚙️.", "In the attic the wall follows the slope; with a height typed in it stops there (never above the roof). The height of the knee walls the roof rests on, for the whole floor, is in ⚙️.")
      : t("Un muretto o una parete a metà: il muro si ferma all'altezza scritta (mai più su del soffitto).", "A low wall or half-height partition: the wall stops at the height typed in (never above the ceiling).")}</p>`;
}
const modLato = (fn, K = "sp") => { const L = E.lato; if (!L) return; muta(d => { const st = pianoDi(d).stanze.find(o => o.id === L.id); if (!st || L.i >= st.pts.length) return false; const sp = { ...(st[K] || {}) }; if (fn(sp, st) === false) return false;
  /* lo stesso muro visto dalla stanza vicina: si toglie il suo spessore a mano, così vale quello scelto qui */
  const a = st.pts[L.i], b = st.pts[(L.i + 1) % st.pts.length], mm_ = G.lerp(a, b, .5);
  for (const o of pianoDi(d).stanze) if (o.id !== st.id && o[K]) for (const [c2, d2, k] of G.lati(o.pts)) if (o[K][k] != null && G.suSegmento(mm_, c2, d2).d < .02) { const q = { ...o[K] }; delete q[k]; if (Object.keys(q).length) o[K] = q; else delete o[K]; }
  if (Object.keys(sp).length) st[K] = sp; else delete st[K]; }); };
/* ↕ l'altezza del muro del lato scelto (0.8.20.12): fino al soffitto (o al tetto, nel sottotetto) o quella scritta; un muretto, una parete a metà */
ACT.c3hLato = el => modLato(hm => { const v = el.dataset.v; if (v === "") delete hm[E.lato.i]; else hm[E.lato.i] = +v; }, "hm");
ACT.c3hLatoD = el => modLato((hm, st) => { const i = E.lato.i, ora = G.altMano(st, i) ?? altezzaPiano(); hm[i] = Math.round(Math.max(.2, Math.min(8, ora + +el.dataset.d)) * 100) / 100; }, "hm");
CHG.c3hLatoV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!String(el.value).trim()) return modLato(hm => { delete hm[E.lato.i]; }, "hm");
  if (!Number.isFinite(v) || v < 20 || v > 800) { toast(t("Scrivi un'altezza tra 20 e 800 cm", "Type a height between 20 and 800 cm"), true); return ridisegna(); } modLato(hm => { hm[E.lato.i] = Math.round(v) / 100; }, "hm"); };
ACT.c3spLato = el => modLato(sp => { const v = el.dataset.v; if (v === "") delete sp[E.lato.i]; else sp[E.lato.i] = +v; });
ACT.c3spLatoD = el => modLato((sp, st) => { const c = conti(), i = E.lato.i, m = c.muri.find(w => w.st === st.id && w.id.startsWith(`s${st.id}:${i}:`)); const v = (G.spMano(st, i) ?? m?.sp ?? cfg().muroInt) + +el.dataset.d; sp[i] = Math.round(Math.max(.02, Math.min(1.5, v)) * 100) / 100; });
CHG.c3spLatoV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v) || v < 2 || v > 150) { toast(t("Scrivi uno spessore tra 2 e 150 cm", "Type a thickness between 2 and 150 cm"), true); return ridisegna(); } modLato(sp => { sp[E.lato.i] = Math.round(v) / 100; }); };
function insMuro(m) {
  return `<div class="c3h">🧱 ${t("Muro", "Wall")}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="seg c3seg2">${[[true, t("Esterno", "Outer") + " " + cm(cfg().muroEst)], [false, t("Interno", "Inner") + " " + cm(cfg().muroInt)]].map(([k, n]) => `<button class="${!!m.est === k ? "act" : ""}" data-act="c3muroEst" data-v="${k ? 1 : 0}">${n}</button>`).join("")}</div>
    <div class="c3nr"><span>${t("Spessore", "Thickness")}</span><button data-act="c3muroSpD" data-d="-0.01" aria-label="−">−</button><input inputmode="decimal" data-chg="c3muroSpV" value="${Math.round((+m.sp >= .02 ? +m.sp : m.est ? cfg().muroEst : cfg().muroInt) * 100)}"><small>cm</small><button data-act="c3muroSpD" data-d="0.01" aria-label="+">＋</button></div>
    <div class="c3nr"><span>${t("Altezza", "Height")}</span><button data-act="c3muroHD" data-d="-0.05" aria-label="−">−</button><input inputmode="decimal" data-chg="c3muroHV" value="${+m.h >= (m.sopra ? .02 : .2) ? Math.round(+m.h * 100) : ""}" placeholder="${soffitto(E.f) ? t("tetto", "roof") : Math.round(altPiano(E.f) * 100)}"><small>cm</small><button data-act="c3muroHD" data-d="0.05" aria-label="+">＋</button></div>
    <label class="fld1"><span>${t("Lunghezza (m)", "Length (m)")}</span><input inputmode="decimal" data-chg="c3lungMuro" value="${fnum(G.dist(m.a, m.b), 2)}"></label>
    <div class="c3nr"><span>${t("Sposta", "Move")}</span>${[["←", -1, 0], ["→", 1, 0], ["↑", 0, -1], ["↓", 0, 1]].map(([f, x, y]) => `<button data-act="c3muroSposta" data-x="${x}" data-y="${y}" aria-label="${f}">${f}</button>`).join("")}<small>10 cm</small></div>
    <div class="c3lbl">🧱 ${t("Recinzione: sopra il muretto", "Fence: on top of the low wall")}</div>
    <div class="seg c3seg2">${[["", t("Niente", "Nothing")], ["ringhiera", t("Ringhiera", "Railing")], ["archi", t("Ringhiera ad archi", "Arched railing")], ["grata", t("Grata", "Grille")], ["siepe", t("Siepe", "Hedge")]].map(([k, n]) => `<button class="${(m.sopra || "") === k ? "act" : ""}" data-act="c3muroSopra" data-v="${k}">${n}</button>`).join("")}</div>
    ${m.sopra ? `<div class="c3nr"><span>${t("Alta", "Height")}</span><input inputmode="decimal" data-chg="c3muroSh" value="${Math.round((+m.sh || (m.sopra === "siepe" ? .6 : .9)) * 100)}"><small>cm</small></div>
      ${m.sopra !== "siepe" ? `<div class="seg c3seg2">${[["", t("Nera", "Black")], ["grigio", t("Grigia", "Grey")], ["bianco", t("Bianca", "White")], ["legno", t("Legno", "Wood")], ["verde", t("Verde", "Green")]].map(([k, n]) => `<button class="${(m.sc || "") === k ? "act" : ""}" data-act="c3muroSc" data-v="${k}">${n}</button>`).join("")}</div>
        <button class="btn sm ${+m.h < .2 ? "act" : ""}" data-act="c3muroLibera" aria-pressed="${+m.h < .2}">▁ ${t("Senza muretto: solo la ringhiera (su un cordolo di 3 cm)", "No low wall: just the railing (on a 3 cm kerb)")}</button>` : ""}
      ${+m.h >= .02 ? "" : `<p class="small c3warn">${t("Dai al muro un'altezza (per esempio 80 cm): la recinzione sta sopra.", "Give the wall a height (e.g. 80 cm): the fence sits on top.")}</p>`}` : ""}
    <div class="c3lbl">${t("Finitura", "Finish")}</div>
    <div class="seg c3seg2">${[["", t("Intonaco", "Plaster")], ["pietra", t("Pietra", "Stone")], ["mattoni", t("Mattoni", "Brick")]].map(([k, n]) => `<button class="${(m.fin || "") === k ? "act" : ""}" data-act="c3muroFin" data-v="${k}">${n}</button>`).join("")}</div>
    <p class="small muted">${t("Per una recinzione: muro esterno, alto 80–150 cm. Il cancello e il cancelletto si mettono con 🚪.", "For a boundary fence: outer wall, 80–150 cm high. Gates go on it with 🚪.")}</p>
    <p class="small muted">${t("Trascina il muro per spostarlo, i pallini per i capi. I muri delle stanze si fanno da soli: questo serve per muretti e pareti che non chiudono una stanza.", "Drag the wall to move it, the dots for its ends. Room walls are made automatically: this is for low walls and walls that don't close a room.")}</p>
    <button class="btn sm bad c3del" data-act="c3elimina">🗑 ${t("Elimina il muro", "Delete the wall")}</button>`;
}
function insApertura(a, c) {
  const x = c.pos.find(p => p.ap.id === a.id), A = APERTURE();
  const num = (k, v, n, st = .05) => `<div class="c3nr"><span>${n}</span><button data-act="c3num" data-k="${k}" data-d="${-st}" aria-label="−">−</button><input inputmode="decimal" data-chg="c3numV" data-k="${k}" value="${fnum(v * 100, 0)}"><small>cm</small><button data-act="c3num" data-k="${k}" data-d="${st}" aria-label="+">＋</button></div>`;
  const porta = DA_PORTA.includes(a.tipo), arco = a.tipo === "arco", sc = a.tipo === "scorrevole";
  return `<div class="c3h">${arco ? "⌒" : porta ? "🚪" : "🪟"} ${esc(A[a.tipo]?.[0] || "")}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="seg c3seg2">${Object.entries(A).map(([k, [n]]) => `<button class="${a.tipo === k ? "act" : ""}" data-act="c3tipoAp" data-v="${k}">${n}</button>`).join("")}</div>
    ${x?.orfana ? `<p class="small c3warn">⚠️ ${t("Non sta su un muro: trascinala sopra un muro.", "It's not on a wall: drag it onto a wall.")}</p>` : ""}
    ${num("w", a.w || A[a.tipo][1], t("Larghezza", "Width"))}
    ${num("h", a.h || A[a.tipo][2], arco ? t("Altezza in chiave", "Height at the top") : t("Altezza", "Height"))}
    ${porta ? "" : num("dav", a.dav ?? A[a.tipo][3], t("Dal pavimento", "From the floor"))}
    ${VARCHI.includes(a.tipo) ? pannelloVarco(a) : ""}
    ${arco ? `<div class="c3lbl">${t("Forma dell'arco", "Arch shape")}</div><div class="seg c3seg2">${[["tondo", t("A tutto sesto", "Round")], ["ribassato", t("Ribassato", "Segmental")], ["dritto", t("Vano senza arco", "Plain opening")]].map(([k, n]) => `<button class="${(a.arco || "tondo") === k ? "act" : ""}" data-act="c3arco" data-v="${k}">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Un passaggio in muratura senza porta: nel 3D il muro sopra ha la curva dell'arco.", "A masonry opening without a door: in 3D the wall above has the arch's curve.")}</p>` : ""}
    ${sc ? `<div class="c3lbl">${t("Anta", "Panel")}</div><div class="seg c3seg2">${[["legno", t("Legno", "Wood")], ["vetro", t("Vetro", "Glass")]].map(([k, n]) => `<button class="${(a.mat || "legno") === k ? "act" : ""}" data-act="c3scMatAp" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
    ${arco ? "" : `<div class="row c3rw"><button class="btn sm" data-act="c3verso">⇅ ${sc ? t("Scorre dall'altra parte del muro", "Slides on the other side of the wall") : porta || a.tipo === "portafinestra" ? t("Apre dall'altra parte", "Opens the other way") : t("Gira", "Flip")}</button>${porta ? `<button class="btn sm" data-act="c3cern">⇆ ${sc ? t("Scorre verso l'altro lato", "Slides towards the other side") : t("Cardini dall'altro lato", "Hinges on the other side")}</button>` : ""}</div>`}
    ${["finestra", "portafinestra"].includes(a.tipo) ? `<div class="c3lbl">${t("Ante", "Sashes")}</div><div class="seg c3seg2">${[["", t("Automatico", "Automatic")], ["1", t("Una", "One")], ["2", t("Due", "Two")]].map(([k, n]) => `<button class="${String(a.ante || "") === k ? "act" : ""}" data-act="c3ante" data-v="${k}" aria-pressed="${String(a.ante || "") === k}">${n}</button>`).join("")}</div>
      ${a.ante === 1 ? `<div class="row c3rw"><button class="btn sm" data-act="c3cern">⇆ ${t("Cardini dall'altro lato", "Hinges on the other side")}</button></div>` : ""}
      <p class="small muted">${t("Automatico: un'anta fino a 90 cm di larghezza, due sopra.", "Automatic: one sash up to 90 cm wide, two above.")}</p>` : ""}
    ${arco || VARCHI.includes(a.tipo) ? "" : `<div class="c3lbl">${t("Sensore di apertura", "Opening sensor")}</div>
    <button class="btn sm c3sens" data-act="c3sensore">${a.ent && S[a.ent] ? `${isOn(a.ent) ? "🟠" : "⚪"} ${esc(nm(a.ent))}` : "＋ " + t("Collega un sensore (facoltativo)", "Link a sensor (optional)")}</button>
    ${a.ent && S[a.ent] ? `<p class="small muted">${t("Nel 3D si apre e si chiude da sola come quella vera (e nella pianta è arancione quando è aperta).", "In 3D it opens and closes by itself like the real one (and it's orange on the plan when open).")}</p>`
      : `<div class="c3lbl">${t("Senza sensore, nel 3D sta", "Without a sensor, in 3D it's")}</div><div class="seg c3seg2">${[["", t("Come di solito", "As usual")], ["aperta", t("Aperta", "Open")], ["chiusa", t("Chiusa", "Closed")]].map(([k, n]) => `<button class="${(a.fisso || "") === k ? "act" : ""}" data-act="c3fisso" data-v="${k}">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Di solito le porte senza sensore stanno aperte (per guardare da una stanza all'altra) e le finestre chiuse.", "Usually doors without a sensor stay open (to look from room to room) and windows closed.")}</p>`}
    <p class="small muted">${t("Trascinala lungo il muro per spostarla.", "Drag it along the wall to move it.")}</p>`}
    ${porta ? "" : `<div class="c3lbl">${t("Tapparella", "Roller shutter")}</div>
    <button class="btn sm c3sens" data-act="c3tapCol">${a.tap && S[a.tap] ? `🪟 ${esc(nm(a.tap))}` : "＋ " + t("Collega una tapparella (facoltativo)", "Link a roller shutter (optional)")}</button>
    <p class="small muted">${t("Nel 3D la vedi scendere davanti alla finestra.", "In 3D you see it come down in front of the window.")}</p>`}
    <button class="btn sm bad c3del" data-act="c3elimina">🗑 ${t("Elimina", "Delete")}</button>`;
}
/** 🚗🚧 il pannello di garage e cancelli: stile, colore, sensore, comando, chi apre, richiusura */
function pannelloVarco(a) {
  const st = STILI()[a.tipo], cmd = a.cmd && S[a.cmd] ? a.cmd : null, sens = a.ent && S[a.ent] ? a.ent : null;
  const mot = a.tipo === "pedonale" || (a.tipo === "cancello" && (a.stile || "battente") === "battente");
  return `${st ? `<div class="c3lbl">${t("Tipo", "Type")}</div><div class="seg c3seg2">${st.map(([k, n]) => `<button class="${(a.stile || st[0][0]) === k ? "act" : ""}" data-act="c3stileAp" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
    ${mot ? `<div class="c3lbl">${t("Disegno", "Design")}</div><div class="seg c3seg2">${[["", t("A bacchette", "Vertical bars")], ["archi", t("Ad archi", "Arched")], ["pieno", t("Pieno (lamiera)", "Solid (sheet)")]].map(([k, n]) => `<button class="${(a.motivo || "") === k ? "act" : ""}" data-act="c3motivoAp" data-v="${k}" aria-pressed="${(a.motivo || "") === k}">${n}</button>`).join("")}</div>` : ""}
    <div class="c3lbl">${t("Colore", "Colour")}</div><div class="c3chips c3col">${COLORI_VARCO().filter(([k]) => a.tipo !== "garage" || k !== "nero").map(([k, n, c]) => `<button class="${(a.col || "marrone") === k ? "pro" : ""}" data-act="c3colAp" data-v="${k}" aria-pressed="${(a.col || "marrone") === k}"><i style="background:${c}"></i>${n}</button>`).join("")}</div>
    <div class="c3lbl">${a.tipo === "garage" ? t("Porta del garage in Home Assistant", "Garage door in Home Assistant") : t("Sensore di apertura", "Opening sensor")}</div>
    <button class="btn sm c3sens" data-act="c3sensoreVarco">${sens ? `${(S[sens].state === "open" || isOn(sens)) ? "🟢" : "⚪"} ${esc(nm(sens))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>
    <div class="c3lbl">${t("Comando per aprire", "Command to open")}</div>
    <button class="btn sm c3sens" data-act="c3cmdVarco">${cmd ? `⚡ ${esc(nm(cmd))}` : sens?.startsWith("cover.") ? `⚡ ${esc(nm(sens))}` : "＋ " + t("Collega il relè o il pulsante (facoltativo)", "Link the relay or button (optional)")}</button>
    <p class="small muted">${t("Nel 3D sopra c'è un pulsante: un tocco, poi «Apro?» e un secondo tocco per confermare.", "In 3D there's a button above it: one tap, then «Open?» and a second tap to confirm.")}</p>
    ${cmd || sens?.startsWith("cover.") ? `<div class="c3lbl">${t("Chi può aprirlo dalla casa 3D", "Who can open it from the 3D home")}</div><div class="seg c3seg2">${[["", t("Tutti", "Everyone")], ["admin", t("Solo amministratori", "Admins only")]].map(([k, n]) => `<button class="${(a.chi || "") === k ? "act" : ""}" data-act="c3chiVarco" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
    ${!sens ? `<div class="c3nr"><span>${t("Senza sensore si richiude dopo", "Without a sensor it closes after")}</span><input inputmode="numeric" data-chg="c3chiudiVarco" value="${+a.chiudi || (a.tipo === "pedonale" ? 15 : 45)}"><small>s</small></div>` : ""}`;
}
ACT.c3motivoAp = el => modSel(o => { const v = ["archi", "pieno"].includes(el.dataset.v) ? el.dataset.v : null; if ((o.motivo || null) === v) return false; if (v) o.motivo = v; else delete o.motivo; });
ACT.c3stileAp = el => modSel(o => { if ((o.stile || "") === el.dataset.v) return false; o.stile = el.dataset.v; });
ACT.c3colAp = el => modSel(o => { if ((o.col || "marrone") === el.dataset.v) return false; o.col = el.dataset.v; });
ACT.c3chiVarco = el => modSel(o => { const v = el.dataset.v || null; if ((o.chi || null) === v) return false; if (v) o.chi = v; else delete o.chi; });
CHG.c3chiudiVarco = el => { const v = Math.round(parseFloat(String(el.value).replace(",", "."))); if (!(v >= 5 && v <= 600)) { toast(t("Scrivi da 5 a 600 secondi", "Type 5 to 600 seconds"), true); return ridisegna(); } modSel(o => { o.chiudi = v; }); };
ACT.c3sensoreVarco = () => { const s = E.sel, a = piano(E.f).aperture.find(x => x.id === s?.id); if (!a) return;
  scegli({ titolo: (a.tipo === "garage" ? "🚗 " : "🚧 ") + t("Stato aperto o chiuso", "Open or closed state"), sotto: t("Il sensore della porta o del cancello, o la porta del garage di Home Assistant: nel 3D si apre e si chiude come quello vero.", "The door or gate sensor, or Home Assistant's garage door: in 3D it opens and closes like the real one."),
    auto: false, nessuno: true, attuale: a.ent || "",
    filtro: id => (id.startsWith("binary_sensor.") && OPENING.includes(deviceClass(id))) || (id.startsWith("cover.") && (a.tipo === "garage" ? ["garage", "door", ""].includes(deviceClass(id) || "") : ["gate", "door", "garage", ""].includes(deviceClass(id) || ""))),
    onPick: id => { E.sel = s; modSel(o => { if (!id || id === "none") delete o.ent; else o.ent = id; }); } }); };
ACT.c3cmdVarco = () => { const s = E.sel, a = piano(E.f).aperture.find(x => x.id === s?.id); if (!a) return;
  scegli({ titolo: "⚡ " + t("Comando per aprire", "Command to open"), sotto: t("Il relè, il pulsante, lo script o la serratura che apre. Con una porta del garage di Home Assistant non serve: apre e chiude lei.", "The relay, button, script or lock that opens it. With a Home Assistant garage door you don't need it: it opens and closes by itself."),
    auto: false, nessuno: true, attuale: a.cmd || "",
    filtro: id => /^(switch|button|input_button|input_boolean|script|lock|cover)\./.test(id),
    onPick: id => { E.sel = s; modSel(o => { if (!id || id === "none") delete o.cmd; else o.cmd = id; }); } }); };

const modSel = fn => { const s = E.sel; if (!s) return; muta(d => { const P = d.piani[E.f]; const L = s.tipo === "stanza" ? P?.stanze : s.tipo === "muro" ? P?.muri : P?.aperture; const o = L?.find(x => x.id === s.id); if (!o) return false; return fn(o, P); }); };
ACT.c3desel = () => { E.sel = null; E.vert = null; E.lato = null; ridisegna(); };
ACT.c3areaChip = el => modSel(o => { const a = el.dataset.id; o.area = a; if (!o.nome || /^(stanza|room) \d+$/i.test(o.nome)) { o.nome = AREAS[a]?.name || o.nome; o.pav = pavDalNome(o.nome); } });
CHG.c3nome = el => modSel(o => { const v = el.value.trim().slice(0, 40); if (v === (o.nome || "")) return false; o.nome = v; if (!o.area) { const p = areaDalNome(v, E.f, o.id); if (p) o.area = p; } if (!o.pavScelto) o.pav = pavDalNome(v); });
CHG.c3area = el => modSel(o => { o.area = el.value || null; });
ACT.c3pav = el => modSel(o => { o.pav = el.dataset.v; o.pavScelto = true; });
ACT.c3pavDir = el => modSel(o => { const v = +el.dataset.v; if ((+o.pavDir || 0) === v) return false; if (v) o.pavDir = v; else delete o.pavDir; });
ACT.c3fuori = el => modSel(o => { let v = el.dataset.v || null; const ver = v === "veranda"; if (ver) v = null;
  if ((G.fuoriDi(o) || null) === v && G.verandaDi(o) === ver) return false; if (v) o.fuori = v; else delete o.fuori; if (ver) o.vetrata = true; else delete o.vetrata;
  if (!o.pavScelto) o.pav = v === "terrazzo" ? "cotto" : v === "giardino" ? "prato" : pavDalNome(o.nome || ""); });
ACT.c3par = el => modSel(o => { if ((o.par || "ringhiera") === el.dataset.v) return false; o.par = el.dataset.v; });
/* 0.8.24.3: parapetto più alto o più basso, colore della ringhiera, un lato diverso dagli altri */
const PAR_NOMI = () => [["ringhiera", t("Ringhiera", "Railing")], ["archi", t("Ringhiera ad archi", "Arched railing")], ["muretto", t("Muretto", "Low wall")], ["misto", t("Muretti e ringhiera", "Walls and railing")], ["zoccolo", t("Muretto basso e ringhiera", "Base wall and railing")], ["vetro", t("Vetro", "Glass")], ["no", t("Niente", "None")]];
ACT.c3parHD = el => modSel(o => { o.parH = Math.round(Math.max(.3, Math.min(2, G.parH(o) + +el.dataset.d)) * 100) / 100; });
CHG.c3parHV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v) || v < 30 || v > 200) { toast(t("Scrivi un'altezza tra 30 e 200 cm", "Type a height between 30 and 200 cm"), true); return ridisegna(); } modSel(o => { o.parH = Math.round(v) / 100; }); };
ACT.c3parC = el => modSel(o => { if ((o.parC || "nero") === el.dataset.v) return false; o.parC = el.dataset.v; });
ACT.c3parLato = el => { const L = E.lato; if (!L) return; muta(d => { const st = pianoDi(d).stanze.find(o => o.id === L.id); if (!st) return false; const pl = { ...(st.pl || {}) };
  if (el.dataset.v === "") delete pl[L.i]; else pl[L.i] = el.dataset.v; if (Object.keys(pl).length) st.pl = pl; else delete st.pl; }); };
/* ⧉ un piano nuovo parte dalle forme delle stanze del piano di sotto */
ACT.c3copiaSotto = () => {
  const giu = pianoSotto(E.f), L = giu ? piano(giu).stanze.filter(x => x.pts?.length >= 3) : []; if (!L.length || piano(E.f).stanze.length) return;
  muta(d => { const P = pianoDi(d); P.stanze = L.map((x, i) => ({ id: nuovoId(), nome: t("Stanza ", "Room ") + (i + 1), area: null, pav: x.pav || "legno_chiaro", ...(G.fuoriDi(x) ? { fuori: x.fuori } : {}), pts: x.pts.map(q => [...q]) })); });
  E.tool = "sposta"; sSet("c3tool", "sposta"); E.sel = null; inquadra(true);
  toast("⧉ " + t(`${L.length} stanze copiate: dai a ognuna il suo nome con ✋ Sposta.`, `${L.length} rooms copied: give each its name with ✋ Move.`), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]);
};
ACT.c3pianoEd = () => E.f;
ACT.c3bozzaDopo = () => { E.tool = "sposta"; sSet("c3tool", "sposta"); E.sel = null; PL.modo = null; inquadra(true); };
ACT.c3muroHD = el => modSel(o => { const v = (+o.h >= .2 ? +o.h : altezzaPiano()) + +el.dataset.d; o.h = Math.round(Math.max(.2, Math.min(8, v)) * 100) / 100; });
CHG.c3muroHV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!String(el.value).trim()) return modSel(o => { if (!o.h) return false; delete o.h; });
  if (!Number.isFinite(v) || v < 20 || v > 800) { toast(t("Scrivi un'altezza tra 20 e 800 cm", "Type a height between 20 and 800 cm"), true); return ridisegna(); } modSel(o => { o.h = Math.round(v) / 100; }); };
ACT.c3muroSpD = el => modSel(o => { const v = (+o.sp >= .02 ? +o.sp : o.est ? cfg().muroEst : cfg().muroInt) + +el.dataset.d; o.sp = Math.round(Math.max(.02, Math.min(1.5, v)) * 100) / 100; });
CHG.c3muroSpV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v) || v < 2 || v > 150) { toast(t("Scrivi uno spessore tra 2 e 150 cm", "Type a thickness between 2 and 150 cm"), true); return ridisegna(); } modSel(o => { o.sp = Math.round(v) / 100; }); };
ACT.c3muroSopra = el => modSel(o => { const v = el.dataset.v; if ((o.sopra || "") === v) return false; if (v) { o.sopra = v; if (!(+o.h >= .2)) o.h = .8; } else { delete o.sopra; delete o.sh; delete o.sc; } });
/* 🟩 0.8.39 (#45): la ringhiera «libera», senza muretto: il muro diventa un cordolo di 3 cm, sottile, con la ringhiera sopra */
ACT.c3muroLibera = () => modSel(o => { if (+o.h < .2 && o.sopra) { o.h = .8; delete o.sp; return; } if (!o.sopra || o.sopra === "siepe") o.sopra = "ringhiera"; o.h = .03; o.sp = .08; });
ACT.c3muroSc = el => modSel(o => { const v = el.dataset.v; if ((o.sc || "") === v) return false; if (v) o.sc = v; else delete o.sc; });
ACT.c3muroFin = el => modSel(o => { const v = el.dataset.v; if ((o.fin || "") === v) return false; if (v) o.fin = v; else delete o.fin; });
CHG.c3muroSh = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!(v >= 20 && v <= 200)) { toast(t("Scrivi un'altezza tra 20 e 200 cm", "Type a height between 20 and 200 cm"), true); return ridisegna(); } modSel(o => { o.sh = Math.round(v) / 100; }); };
ACT.c3muroEst = el => modSel(o => { o.est = el.dataset.v === "1"; delete o.sp; });
/* ← → ↑ ↓ (0.8.24.1): sposta il muro di 10 cm, con le porte e le finestre che ci stanno sopra */
ACT.c3muroSposta = el => modSel((o, P) => { const dd = [+el.dataset.x * .1, +el.dataset.y * .1];
  for (const ap of P.aperture || []) if (G.suSegmento([ap.x, ap.y], o.a, o.b).d < .05) { ap.x = +(ap.x + dd[0]).toFixed(3); ap.y = +(ap.y + dd[1]).toFixed(3); }
  o.a = G.pulito(G.add(o.a, dd)); o.b = G.pulito(G.add(o.b, dd)); });
CHG.c3lungMuro = el => { const L = parseFloat(String(el.value).replace(",", ".")); if (!(L > .05 && L < 200)) return toast(t("Scrivi la lunghezza in metri, per esempio 3,50", "Type the length in metres, e.g. 3.50"), true);
  modSel(o => { const u = G.norm(G.sub(o.b, o.a)); o.b = G.pulito(G.add(o.a, G.mul(u, L))); }); };
ACT.c3tipoAp = el => modSel(o => { const A = APERTURE()[el.dataset.v]; if (o.tipo === el.dataset.v) return false; o.tipo = el.dataset.v; o.w = A[1]; o.h = A[2]; o.dav = A[3];
  if (VARCHI.includes(o.tipo)) { o.col = o.col || "marrone"; if (STILI()[o.tipo]) o.stile = STILI()[o.tipo].some(x => x[0] === o.stile) ? o.stile : STILI()[o.tipo][0][0]; else delete o.stile; delete o.fisso; }
  else { delete o.col; delete o.stile; delete o.cmd; delete o.chi; delete o.chiudi; }
  if (o.tipo === "scorrevole") o.mat = o.mat || "legno"; else delete o.mat; if (o.tipo === "arco") { o.arco = o.arco || "tondo"; delete o.ent; } else delete o.arco; });
ACT.c3fisso = el => modSel(o => { const v = el.dataset.v || null; if ((o.fisso || null) === v) return false; if (v) o.fisso = v; else delete o.fisso; });
ACT.c3arco = el => modSel(o => { if ((o.arco || "tondo") === el.dataset.v) return false; o.arco = el.dataset.v; });
ACT.c3scMatAp = el => modSel(o => { if ((o.mat || "legno") === el.dataset.v) return false; o.mat = el.dataset.v; });
ACT.c3num = el => modSel(o => { const k = el.dataset.k, A = APERTURE()[o.tipo]; const v = (o[k] ?? A[{ w: 1, h: 2, dav: 3 }[k]]) + +el.dataset.d; o[k] = Math.round(cl(v, k === "dav" ? 0 : .3, k === "w" ? 6 : 3.5) * 100) / 100; });
CHG.c3numV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v)) return ridisegna(); const k = el.dataset.k;
  modSel(o => { o[k] = Math.round(cl(v / 100, k === "dav" ? 0 : .3, k === "w" ? 6 : 3.5) * 100) / 100; }); };
ACT.c3verso = () => modSel(o => { o.verso = (o.verso || 1) >= 0 ? -1 : 1; });
ACT.c3cern = () => modSel(o => { o.cern = (o.cern || 1) >= 0 ? -1 : 1; });
/* 🚪 0.8.39 (#45): le ante di finestre e portefinestre: automatico (assente), una o due */
ACT.c3ante = el => modSel(o => { const v = el.dataset.v ? +el.dataset.v : null; if ((o.ante || null) === v || ![null, 1, 2].includes(v)) return false; if (v) o.ante = v; else delete o.ante; });
ACT.c3sensore = () => { const s = E.sel, a = piano(E.f).aperture.find(x => x.id === s?.id); if (!a) return;
  scegli({ titolo: "🚪 " + t("Sensore di apertura", "Opening sensor"), sotto: t("Quando è aperto, la porta o la finestra si vede arancione.", "When it's open, the door or window shows orange."), auto: false, nessuno: true, attuale: a.ent || "",
    filtro: id => id.startsWith("binary_sensor.") && OPENING.includes(deviceClass(id)),
    onPick: id => { E.sel = s; modSel(o => { if (!id || id === "none") delete o.ent; else o.ent = id; }); } }); };
ACT.c3tapCol = () => { const s = E.sel, a = piano(E.f).aperture.find(x => x.id === s?.id); if (!a) return;
  scegli({ titolo: "🪟 " + t("Tapparella della finestra", "Window's roller shutter"), sotto: t("Nella casa in 3D scende e sale davanti a questa finestra.", "In the 3D home it goes down and up in front of this window."), auto: false, nessuno: true, attuale: a.tap || "",
    filtro: id => id.startsWith("cover.") && !["garage", "gate", "door"].includes(deviceClass(id)),
    onPick: id => { E.sel = s; modSel(o => { if (!id || id === "none") delete o.tap; else o.tap = id; }); } }); };
ACT.c3togliVert = () => { const i = E.vert; modSel(o => { if (o.pts.length <= 3 || i == null) return false; const v = o.pts.map(q => [...q]); o.pts.splice(i, 1); G.spRimappa(o, v); }); E.vert = null; E.lato = null; };
ACT.c3elimina = () => elimina(E.sel);
function elimina(s) {
  if (!s || s.tipo === "luce" || s.tipo === "icone" || s.tipo === "disp") return;
  if (s.tipo === "lucernario") { if (muta(d => { const P = pianoDi(d), i = (P.lucernari || []).findIndex(x => x.id === s.id); if (i < 0) return false; P.lucernari.splice(i, 1); })) { E.sel = null; toast("🗑 " + t("Lucernario eliminato", "Roof window deleted"), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); } return; }
  if (s.tipo === "scala") { if (muta(d => { const P = pianoDi(d), i = (P.scale || []).findIndex(x => x.id === s.id); if (i < 0) return false; P.scale.splice(i, 1); })) { E.sel = null; toast("🗑 " + t("Scala eliminata", "Stairs deleted"), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); } return; }
  const nome = s.tipo === "stanza" ? t("Stanza eliminata", "Room deleted") : s.tipo === "muro" ? t("Muro eliminato", "Wall deleted") : t("Eliminata", "Deleted");
  const ok_ = muta(d => {
    const P = d.piani[E.f]; if (!P) return false;
    const L = s.tipo === "stanza" ? "stanze" : s.tipo === "muro" ? "muri" : "aperture", i = (P[L] || []).findIndex(x => x.id === s.id); if (i < 0) return false;
    P[L].splice(i, 1);
    if (s.tipo !== "apertura") { const { muri } = G.muri(P, d.cfg); P.aperture = (P.aperture || []).filter(ap => G.muroDi([ap.x, ap.y], muri)); }   // le porte rimaste senza muro vanno via con lui
  });
  if (ok_) { E.sel = null; E.vert = null; toast("🗑 " + nome, false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); }
}

/* ================= bozze: quello che si sta disegnando ================= */
function bozza() {
  const b = E.bozza, out = []; if (!b) return out;
  const quota = (p, q, off = 16) => { const L = G.dist(p, q); if (L < .05) return ""; const m = aSchermo(G.lerp(p, q, .5)), u = G.norm(G.sub(aSchermo(q), aSchermo(p))), n = G.perp(u);
    let ang = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (ang > 90 || ang < -90) ang += 180;
    return `<text class="c3q" x="${(m[0] + n[0] * off).toFixed(1)}" y="${(m[1] + n[1] * off + 4).toFixed(1)}" text-anchor="middle" transform="rotate(${ang.toFixed(1)} ${(m[0] + n[0] * off).toFixed(1)} ${(m[1] + n[1] * off).toFixed(1)})">${mm(L)}</text>`; };
  if (b.tipo === "rett" && b.a && b.b) {
    const P = [b.a, [b.b[0], b.a[1]], b.b, [b.a[0], b.b[1]]];
    out.push(`<path class="c3bz" d="M${P.map(XY).join("L")}Z"/>`, quota(P[0], P[1], -16), quota(P[1], P[2], -16));
    const c = aSchermo(G.lerp(b.a, b.b, .5)), A = G.area(P); if (A > .05) out.push(`<text class="c3qa" x="${c[0].toFixed(1)}" y="${(c[1] + 5).toFixed(1)}" text-anchor="middle">${mq(A)}</text>`);
  }
  if (b.tipo === "libera") {
    const L = [...b.pts, ...(b.cur ? [b.cur] : [])];
    if (L.length > 1) out.push(`<path class="c3bz ap" d="M${L.map(XY).join("L")}"/>`);
    for (let i = 0; i + 1 < L.length; i++) out.push(quota(L[i], L[i + 1], -16));
    if (b.pts.length >= 2 && b.cur) { const Q = [...b.pts, b.cur]; if (Q.length >= 3) { const c = aSchermo(G.puntoEtichetta(Q)); out.push(`<path class="c3bzf" d="M${Q.map(XY).join("L")}Z"/><text class="c3qa" x="${c[0].toFixed(1)}" y="${c[1].toFixed(1)}" text-anchor="middle">${mq(G.area(Q))}</text>`); } }
    b.pts.forEach((p, i) => { const q = aSchermo(p); out.push(`<circle class="c3pt ${i === 0 ? "primo" : ""} ${i === 0 && b.chiude ? "on" : ""}" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${i === 0 ? 8 : 5}"/>`); });
  }
  if (b.tipo === "muro" && b.a && b.b) {
    const sp = sGet("c3muroEst") === "1" ? cfg().muroEst : cfg().muroInt;
    out.push(`<path class="c3bzm" d="${rettMuro(b.a, b.b, sp, sp / 2, sp / 2)}"/>`, quota(b.a, b.b, -(sp * E.v.k / 2 + 14)));
  }
  if ((b.tipo === "porta" || b.tipo === "finestra") && b.p) {
    const x = b.posa; if (x) out.push(apertura({ ...x, ap: { ...x.ap } }).replace('class="c3ap', 'class="c3ap bz'));
    else { const q = aSchermo(b.p); out.push(`<circle class="c3no" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="10"/>`); }
  }
  if (b.cur || b.b || b.p) { const q = aSchermo(b.cur || b.b || b.p); out.push(`<path class="c3cur" d="M${q[0] - 9} ${q[1]}H${q[0] + 9}M${q[0]} ${q[1] - 9}V${q[1] + 9}"/>`); }
  return out;
}
function guide() {
  return E.guide.map(g => { const a = aSchermo(g[0]), b = aSchermo(g[1]); return `<path class="c3gd" d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}"/>`; });
}
/* 〰️ 0.8.29.3: nelle zone all'aperto il pallino «＋ angolo» sta a un quarto del lato, a metà c'è quello che piega il lato */
const puntoMezzo = (s, i) => G.lerp(s.pts[i], s.pts[(i + 1) % s.pts.length], G.fuoriDi(s) ? .25 : .5);
/** il lato i della stanza s si può curvare? (zona all'aperto, lato non contro una stanza al chiuso) */
function curvabile(s, i) {
  if (!G.fuoriDi(s)) return false;
  const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length]; if (G.dist(a, b) < .3) return false;
  return !piano(E.f).stanze.some(o => o.id !== s.id && !G.fuoriDi(o) && o.pts?.length >= 3 && inComune(o, a, b));
}
function maniglie(c) {
  const s = E.sel, out = []; if (!s || E.tool !== "sposta") return out;
  if (s.tipo === "stanza") { const x = c.st.get(s.id); if (!x) return out;
    if (E.lato?.id === s.id && E.lato.i < x.s.pts.length) { const a = aSchermo(x.s.pts[E.lato.i]), b = aSchermo(x.s.pts[(E.lato.i + 1) % x.s.pts.length]); out.push(`<path class="c3lato" d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}"/>`); }
    if (E.lato?.id === s.id && G.curvaDi(x.s, E.lato.i)) out.push(`<path class="c3lato" d="M${G.pezziLato(x.s, E.lato.i).map(([a]) => XY(a)).join("L")}L${XY(x.s.pts[(E.lato.i + 1) % x.s.pts.length])}"/>`);
    x.s.pts.forEach((p, i) => { const q = aSchermo(p), r = aSchermo(puntoMezzo(x.s, i));
      out.push(`<circle class="c3mn ${E.vert === i ? "on" : ""}" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="8"/><circle class="c3mn2" cx="${r[0].toFixed(1)}" cy="${r[1].toFixed(1)}" r="5"/>`);
      /* 〰️ 0.8.29.3: il pallino che piega il lato (zone all'aperto, non contro la casa) */
      if (curvabile(x.s, i)) { const c = aSchermo(G.mezzoLato(x.s, i)); out.push(`<g class="c3mcu ${G.curvaDi(x.s, i) ? "on" : ""}"><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="9"/><text x="${c[0].toFixed(1)}" y="${(c[1] + 4).toFixed(1)}" text-anchor="middle">〰</text></g>`); } });
    /* le misure dei lati della stanza scelta */
    x.s.pts.forEach((p, i) => { const q = x.s.pts[(i + 1) % x.s.pts.length], L = G.dist(p, q); if (L * E.v.k < 50) return;
      const m = aSchermo(G.lerp(p, q, .5)), u = G.norm(G.sub(aSchermo(q), aSchermo(p))), sg = G.areaSegno(x.s.pts) > 0 ? 1 : -1, n = G.mul(G.perp(u), -16 * sg);
      let ang = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (ang > 90 || ang < -90) ang += 180;
      const X = m[0] + n[0], Y = m[1] + n[1]; out.push(`<text class="c3q" x="${X.toFixed(1)}" y="${(Y + 4).toFixed(1)}" text-anchor="middle" transform="rotate(${ang.toFixed(1)} ${X.toFixed(1)} ${Y.toFixed(1)})">${mm(L)}</text>`); });
  }
  if (s.tipo === "muro") { const m = c.P.muri.find(x => x.id === s.id); if (m) for (const p of [m.a, m.b]) { const q = aSchermo(p); out.push(`<circle class="c3mn" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="8"/>`); } }
  return out;
}

/* ================= aggancio dei punti: angoli, muri vicini, allineamenti, angoli di 90°, griglia ================= */
function vertici(escludi) {
  const P = piano(E.f), out = [];
  for (const s of P.stanze) s.pts?.forEach((p, i) => { if (!escludi?.("s", s.id, i)) out.push(p); });
  for (const m of P.muri) { if (!escludi?.("m", m.id, "a")) out.push(m.a); if (!escludi?.("m", m.id, "b")) out.push(m.b); }
  return out;
}
function lati_(escludi) {
  const P = piano(E.f), out = [];
  for (const s of P.stanze) for (const [a, b, i] of G.lati(s.pts || [])) if (!escludi?.("s", s.id, i, true)) out.push([a, b]);
  for (const m of P.muri) if (!escludi?.("m", m.id, null, true)) out.push([m.a, m.b]);
  return out;
}
/** il punto p agganciato. da = punto precedente (per gli angoli di 90°); escludi(tipo "s"|"m", id, indice, lato) = angoli e lati da non
    considerare (quelli che si stanno spostando: per un lato, lato = true e indice è il lato che parte da quell'angolo) */
export function aggancia(p, { da = null, escludi = null, primo = null, libero = false } = {}) {
  E.guide = [];
  const R = toccoR(), V = vertici(escludi), pg = passoGriglia(), gr = v => Math.round(v / pg) * pg;
  if (primo && G.dist(p, primo) < R * 1.4) return { p: primo, chiude: true };
  let best = null; for (const v of V) { const d = G.dist(p, v); if (d < R && (!best || d < best.d)) best = { v, d }; }
  if (best) return { p: best.v, vertice: true };
  const A = angoli();
  if (da && A && !libero) {
    const dir = G.sub(p, da), Ld = G.len(dir); if (Ld < 1e-6) return { p: da };
    const passoA = A * Math.PI / 180, ang = Math.round(Math.atan2(dir[1], dir[0]) / passoA) * passoA, u = [Math.cos(ang), Math.sin(ang)];
    let L = Math.max(0, G.dot(dir, u)), q = G.add(da, G.mul(u, L));
    /* fermati all'altezza di un angolo vicino o su un muro che attraversi */
    let fermo = null;
    for (const v of V) { if (G.dist(v, da) < 1e-6) continue; const s = G.dot(G.sub(v, da), u); if (s <= 0) continue; const foot = G.add(da, G.mul(u, s)); const d = Math.abs(s - L);
      if (d < R && G.dist(foot, v) > 1e-6 && (!fermo || d < fermo.d)) fermo = { d, s, v }; }
    for (const [a, b] of lati_(escludi)) { const X = G.incrocio(da, u, a, G.sub(b, a)); if (!X) continue; const s = G.dot(G.sub(X, da), u), r = G.suSegmento(X, a, b); if (s <= 0 || r.d > 1e-6) continue;
      const d = Math.abs(s - L); if (d < R && (!fermo || d < fermo.d)) fermo = { d, s, X }; }
    if (fermo) { L = fermo.s; q = G.add(da, G.mul(u, L)); if (fermo.v) E.guide.push([fermo.v, q]); }
    else { L = Math.round(L / pg) * pg; q = G.add(da, G.mul(u, L)); }
    return { p: G.pulito(q) };
  }
  /* senza vincolo: sopra un muro, poi allineato a un angolo (in orizzontale o in verticale), poi griglia */
  let lato = null; for (const [a, b] of lati_(escludi)) { const r = G.suSegmento(p, a, b); if (r.d < R * .7 && (!lato || r.d < lato.d)) lato = r; }
  let x = gr(p[0]), y = gr(p[1]), gx = null, gy = null;
  for (const v of V) { if (Math.abs(v[0] - p[0]) < R && (!gx || Math.abs(v[0] - p[0]) < Math.abs(gx[0] - p[0]))) gx = v; if (Math.abs(v[1] - p[1]) < R && (!gy || Math.abs(v[1] - p[1]) < Math.abs(gy[1] - p[1]))) gy = v; }
  if (lato) {
    const q = lato.q; if (gx && Math.abs(gx[0] - q[0]) < R) E.guide.push([gx, [gx[0], q[1]]]);
    return { p: G.pulito(q), lato: true };
  }
  if (gx) { x = gx[0]; E.guide.push([gx, [x, y]]); } if (gy) { y = gy[1]; E.guide.push([gy, [x, y]]); }
  if (gx) E.guide[E.guide.length - (gy ? 2 : 1)][1] = [x, y];
  return { p: G.pulito([x, y]) };
}

/* ================= gesti ================= */
const PT = new Map();
let G1 = null;          // gesto con un dito: { modo, x0, y0, mosso, ... }
let G2 = null;          // due dita: { d0, c0, v0 }
function gesti(tela) {
  tela.addEventListener("pointerdown", e => {
    if (e.target.closest("button,input,select,label,a,.c3ins,.c3zoom,.c3lb")) return;
    E.ultimoTipo = e.pointerType;
    try { tela.setPointerCapture(e.pointerId); } catch {}
    PT.set(e.pointerId, { x: e.offsetX, y: e.offsetY, ...xy(e) });
    if (PT.size === 2) { annullaGesto(); const [a, b] = [...PT.values()]; G2 = { d0: Math.hypot(a.x - b.x, a.y - b.y), c0: [(a.x + b.x) / 2, (a.y + b.y) / 2], v0: { ...E.v } }; return; }
    if (PT.size > 2) return;
    const p = xy(e), mondo = aMondo(p.x, p.y);
    if (e.pointerType === "mouse" && (e.button === 1 || e.button === 2)) { G1 = { modo: "pan", x0: p.x, y0: p.y, v0: { ...E.v }, mosso: false }; return; }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    G1 = { modo: null, x0: p.x, y0: p.y, v0: { ...E.v }, mosso: false, tipo: e.pointerType, p0: mondo };
    inizio(G1, mondo, p);
    ridisegna();
  });
  tela.addEventListener("pointermove", e => {
    if (!PT.has(e.pointerId)) { if (e.pointerType === "mouse" && E.modifica) hover(e); return; }
    const p = xy(e); PT.set(e.pointerId, { ...p });
    if (G2 && PT.size >= 2) {
      const [a, b] = [...PT.values()], d = Math.hypot(a.x - b.x, a.y - b.y), c = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      const k = cl(G2.v0.k * d / Math.max(10, G2.d0), 6, 900), w0 = [(G2.c0[0] - E.W / 2) / G2.v0.k + G2.v0.cx, (G2.c0[1] - E.H / 2) / G2.v0.k + G2.v0.cy];
      E.v = { k, cx: w0[0] - (c[0] - E.W / 2) / k, cy: w0[1] - (c[1] - E.H / 2) / k }; ridisegna(); return;
    }
    if (!G1) return;
    const soglia = G1.tipo === "touch" ? 9 : 4;
    if (!G1.mosso && Math.hypot(p.x - G1.x0, p.y - G1.y0) > soglia) G1.mosso = true;
    if (G1.modo === "pan") { if (G1.mosso) { E.v = { ...G1.v0, cx: G1.v0.cx - (p.x - G1.x0) / G1.v0.k, cy: G1.v0.cy - (p.y - G1.y0) / G1.v0.k }; ridisegna(); } return; }
    muovi(G1, aMondo(p.x, p.y), p); ridisegna();
  });
  const su = e => {
    if (!PT.has(e.pointerId)) return;
    PT.delete(e.pointerId);
    if (G2) { if (PT.size < 2) { G2 = null; salvaVista(); } return; }
    if (!G1) return;
    const g = G1; G1 = null; E.lente = null;
    if (e.type === "pointercancel") { annullaGesto(g); ridisegna(); return; }
    const p = xy(e);
    if (g.modo === "pan") { salvaVista(!!E.auto && !g.mosso); if (!g.mosso && !E.modifica) toccoVista(aMondo(p.x, p.y)); else if (!g.mosso && ["sposta", "icone", "scalini"].includes(E.tool)) { E.sel = null; E.vert = null; } else if (!g.mosso && E.tool === "mobili") A.sel = null; ridisegna(); return; }
    fine(g, aMondo(p.x, p.y), p); ridisegna();
  };
  tela.addEventListener("pointerup", su); tela.addEventListener("pointercancel", su);
  tela.addEventListener("wheel", e => { e.preventDefault(); const p = xy(e); zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? .05 : .0018)), p.x, p.y); }, { passive: false });
  tela.addEventListener("contextmenu", e => e.preventDefault());
  tela.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") fuori(); });
  tela.addEventListener("dblclick", e => { if (E.bozza?.tipo === "libera") { e.preventDefault(); chiudiLibera(); } });
}
const xy = e => { const r = E.el.querySelector(".c3tela").getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function hover(e) { const p = xy(e), w = aMondo(p.x, p.y);
  if (E.bozza?.tipo === "libera") { const b = E.bozza, r = aggancia(w, { da: b.pts.at(-1), primo: b.pts.length >= 3 ? b.pts[0] : null }); b.cur = r.p; b.chiude = !!r.chiude; ridisegna(); }
  else if (["rett", "muro"].includes(E.tool) && !E.bozza) { E.bozza = { tipo: "punta", cur: aggancia(w).p }; ridisegna(); }
  else if (E.bozza?.tipo === "punta") { E.bozza.cur = aggancia(w).p; ridisegna(); }
  else if (["porta", "finestra"].includes(E.tool) && !lucernario() && (!E.bozza || E.bozza.tipo === E.tool)) { E.bozza = { tipo: E.tool, p: w }; posaApertura(w); ridisegna(); }
}
/* il mouse esce dalla tela: via il mirino e l'anteprima della porta */
function fuori() { if (!G1 && (E.bozza?.tipo === "punta" || ["porta", "finestra"].includes(E.bozza?.tipo))) { E.bozza = null; E.guide = []; ridisegna(); } }
function annullaGesto(g = G1) { if (g?.snap) rimetti(g.snap); if (g?.modo === "libera" && E.bozza) E.bozza.cur = null; if (g && ["rett", "muro", "porta", "finestra", "taglio"].includes(g.modo)) E.bozza = null; G1 = null; E.lente = null; E.guide = []; }
function finisciBozza(salva) { if (salva && E.bozza?.tipo === "libera") return chiudiLibera(); E.bozza = null; E.guide = []; }

/** il dito si appoggia: decide cosa farà il gesto secondo lo strumento */
function inizio(g, p, s) {
  if (E.taglio) { g.modo = "taglio"; E.bozza = { tipo: "taglio", a: aggancia(p).p, b: null }; E.lente = g.tipo === "touch" && E.modifica ? s : null; return; }
  if (!E.modifica) { g.modo = "pan"; return; }
  if (E.tool === "img" || E.tool === "scala") { const m = PL.inizio?.(E, g, p, aSchermo); if (m) { g.modo = m; g.snap = istantanea(); E.lente = g.tipo === "touch" && m !== "imgSposta" ? s : null; return; } g.modo = "pan"; return; }
  if (E.tool === "rett") { g.modo = "rett"; E.bozza = { tipo: "rett", a: aggancia(p).p, b: null }; E.lente = g.tipo === "touch" ? s : null; return; }
  if (E.tool === "muro") { g.modo = "muro"; E.bozza = { tipo: "muro", a: aggancia(p).p, b: null }; E.lente = g.tipo === "touch" ? s : null; return; }
  if (E.tool === "libera") {
    g.modo = "libera"; if (E.bozza?.tipo !== "libera") E.bozza = { tipo: "libera", pts: [], cur: null };
    const b = E.bozza, r = aggancia(p, { da: b.pts.at(-1), primo: b.pts.length >= 3 ? b.pts[0] : null }); b.cur = r.p; b.chiude = !!r.chiude; E.lente = g.tipo === "touch" ? s : null; return;
  }
  if (lucernario()) { const sof = soffitto(E.f), h = sof && lucernarioSotto(piano(E.f), sof, p, toccoR() * .5);
    if (h) { E.sel = { tipo: "lucernario", id: h.id }; g.modo = "luc"; g.snap = g.base = istantanea(); g.p0 = p; g.att = []; g.legati = []; return; }
    g.modo = "nuovoLuc"; return; }
  if (E.tool === "porta" || E.tool === "finestra") { g.modo = E.tool; E.bozza = { tipo: E.tool, p }; posaApertura(p); E.lente = g.tipo === "touch" ? s : null; return; }
  if (E.tool === "cancella") { g.modo = "cancella"; return; }
  if (E.tool === "mobili") { const h = colpitoMobile(p, s); if (!h) { g.modo = "pan"; return; }
    A.sel = h.m.id; A.f = E.f; g.modo = h.gira ? "mgira" : "mobile"; g.snap = istantanea(); g.m0 = { ...h.m }; g.p0 = p; g.muri = conti().muri; return; }
  if (E.tool === "scalini") { const h = colpitoScala(p, s);
    if (!h) { g.modo = E.sel?.tipo === "scala" ? "pan" : "nuovaScala"; return; }
    E.sel = { tipo: "scala", id: h.sc.id }; g.modo = h.gira ? "sgira" : "scala"; g.snap = istantanea(); g.s0 = { ...h.sc }; g.p0 = p; return; }
  if (E.tool === "icone") { const h = colpitoIcona(p, s); if (!h) { g.modo = "pan"; return; } E.sel = h; if (h.lampada) { g.modo = "pan"; return; } g.modo = "icona"; g.snap = istantanea(); g.p0 = p; g.da = h.p; return; }
  if (E.tool === "sposta") return inizioSposta(g, p, s);
  g.modo = "pan";
}
function muovi(g, p, s) {
  if (g.modo === "taglio") { const a = E.bozza.a; E.bozza.b = Math.abs(p[0] - a[0]) >= Math.abs(p[1] - a[1]) ? [p[0], a[1]] : [a[0], p[1]]; return; }
  if (g.modo === "rett" || g.modo === "muro") { const b = E.bozza; b.b = g.modo === "muro" ? aggancia(p, { da: b.a }).p : aggancia(p).p; E.lente = g.tipo === "touch" ? s : null; return; }
  if (g.modo === "libera") { const b = E.bozza, r = aggancia(p, { da: b.pts.at(-1), primo: b.pts.length >= 3 ? b.pts[0] : null }); b.cur = r.p; b.chiude = !!r.chiude; E.lente = g.tipo === "touch" ? s : null; return; }
  if (g.modo === "porta" || g.modo === "finestra") { E.bozza.p = p; posaApertura(p); E.lente = g.tipo === "touch" ? s : null; return; }
  if (g.modo === "cancella") return;
  if (g.modo === "icona") { if (g.mosso) muoviIcona(g, p); return; }
  if (g.modo === "mobile" || g.modo === "mgira") { if (g.mosso) muoviMobile(g, p); return; }
  if (g.modo === "nuovaScala" || g.modo === "nuovoLuc") { if (g.mosso) g.modo = "pan"; return; }
  if (g.modo === "luc") { if (g.mosso) muoviSposta(g, p, s); return; }
  if (g.modo === "scala" || g.modo === "sgira") { if (g.mosso) muoviScala(g, p); return; }
  if (g.modo?.startsWith("img") || g.modo?.startsWith("scala") || g.modo?.startsWith("crop") || g.modo?.startsWith("dritto")) { if (g.mosso || g.modo !== "imgSposta") PL.muovi(E, g, p); E.lente = g.tipo === "touch" && g.modo !== "imgSposta" ? s : null; return; }
  if (g.modo && g.mosso) muoviSposta(g, p, s);
}
function fine(g, p, s) {
  E.guide = [];
  if (g.modo === "taglio") { const b = E.bozza; E.bozza = null; E.taglio = false;
    if (!b?.b || G.dist(b.a, b.b) < .3) return toast(t("Trascina una linea un po' più lunga: lì si taglia la casa.", "Drag a slightly longer line: that's where the home is cut."));
    const oriz = Math.abs(b.b[0] - b.a[0]) >= Math.abs(b.b[1] - b.a[1]);
    /* si guarda la casa dal lato da cui si è partiti a tracciare (a sinistra della linea) */
    return apriSezione({ asse: oriz ? "x" : "y", v: oriz ? b.a[1] : b.a[0], verso: oriz ? (b.b[0] > b.a[0] ? 1 : -1) : (b.b[1] > b.a[1] ? 1 : -1), f: E.f }); }
  if (g.modo === "rett") {
    const b = E.bozza; E.bozza = null; if (!b?.a || !b.b) return;
    const w = Math.abs(b.b[0] - b.a[0]), h = Math.abs(b.b[1] - b.a[1]);
    if (w < .3 || h < .3) return toast(t("Trascina da un angolo all'altro: la stanza deve essere almeno 30 × 30 cm.", "Drag from corner to corner: the room must be at least 30 × 30 cm."));
    return nuovaStanza([b.a, [b.b[0], b.a[1]], b.b, [b.a[0], b.b[1]]]);
  }
  if (g.modo === "muro") {
    const b = E.bozza; E.bozza = null; if (!b?.a || !b.b || G.dist(b.a, b.b) < .1) return toast(t("Trascina da un capo all'altro del muro.", "Drag from one end of the wall to the other."));
    const id = nuovoId(); muta(d => { pianoDi(d).muri.push({ id, a: G.pulito(b.a), b: G.pulito(b.b), est: sGet("c3muroEst") === "1" }); }); return;
  }
  if (g.modo === "libera") {
    const b = E.bozza; if (!b) return; const r = aggancia(p, { da: b.pts.at(-1), primo: b.pts.length >= 3 ? b.pts[0] : null }); b.cur = null;
    if (r.chiude) return chiudiLibera();
    if (b.pts.length && G.dist(b.pts.at(-1), r.p) < .02) return;
    b.pts.push(r.p); return;
  }
  if (g.modo === "porta" || g.modo === "finestra") {
    const b = E.bozza; E.bozza = null; const x = b?.posa;
    if (!x) return toast(t("Tocca un muro: le porte e le finestre stanno sui muri.", "Tap a wall: doors and windows go on walls."));
    const id = nuovoId(); muta(d => { pianoDi(d).aperture.push({ ...x.ap, id, x: +x.c[0].toFixed(3), y: +x.c[1].toFixed(3) }); });
    E.sel = { tipo: "apertura", id }; return;
  }
  if (g.modo === "nuovaScala") { if (!g.mosso) nuovaScala(p); return; }
  if (g.modo === "nuovoLuc") { if (!g.mosso) nuovoLucernario(p); return; }
  if (g.modo === "luc") return fineSposta(g, p);
  if (g.modo === "scala" || g.modo === "sgira") { if (g.mosso) { D.dati = JSON.parse(JSON.stringify(D.dati)); passo(g.snap); } return; }
  if (g.modo === "cancella") { if (!g.mosso) { const hsc = scalaSotto(scaleDi(piano(E.f)), p, salita(E.f)); if (hsc) return elimina({ tipo: "scala", id: hsc.id }); const hm = mobileSotto(piano(E.f), p, 2 / E.v.k); if (hm) { A.f = E.f; return eliminaMobile(hm.id); } const h = colpito(p); if (h) elimina(h.sel); } return; }
  if (g.modo === "mobile" || g.modo === "mgira") { if (g.mosso) { D.dati = JSON.parse(JSON.stringify(D.dati)); passo(g.snap); } return; }
  if (g.modo === "icona") { if (g.mosso) { D.dati = JSON.parse(JSON.stringify(D.dati)); passo(g.snap); } return; }
  if (g.modo?.startsWith("img") || g.modo?.startsWith("scala") || g.modo?.startsWith("crop") || g.modo?.startsWith("dritto")) { PL.fine(E, g, p); return; }
  if (E.tool === "sposta") fineSposta(g, p);
}
const pianoDi = d => { d.piani = d.piani || {}; const P = d.piani[E.f] = d.piani[E.f] || {}; P.stanze = P.stanze || []; P.muri = P.muri || []; P.aperture = P.aperture || []; return P; };
function nuovaStanza(pts) {
  pts = G.semplifica(pts.map(G.pulito));
  if (pts.length < 3 || G.area(pts) < .09) { toast(t("Stanza troppo piccola.", "Room too small."), true); return; }
  if (G.siIncrocia(pts)) { toast(t("I lati si incrociano: ridisegnala girando sempre nello stesso verso.", "The sides cross: redraw it going round in one direction."), true); return; }
  const id = nuovoId(), n = piano(E.f).stanze.length + 1, nome = t("Stanza ", "Room ") + n;
  muta(d => { pianoDi(d).stanze.push({ id, nome, area: null, pav: "legno_chiaro", pts }); });
  E.sel = { tipo: "stanza", id }; E.vert = null;
}
function chiudiLibera() {
  const b = E.bozza; if (b?.tipo !== "libera") return;
  if (b.pts.length < 3) return toast(t("Servono almeno tre angoli.", "At least three corners are needed."));
  E.bozza = null; nuovaStanza(b.pts);
}
ACT.c3chiudi = () => chiudiLibera();
ACT.c3togliPunto = () => { if (E.bozza?.tipo === "libera") { E.bozza.pts.pop(); if (!E.bozza.pts.length) E.bozza = null; ridisegna(); } };
ACT.c3via = () => { E.bozza = null; ridisegna(); };

/** porta o finestra sul muro più vicino a p (anteprima) */
function posaApertura(p) {
  const c = conti(), w = G.muroDi(p, c.muri, toccoR()), b = E.bozza; if (!b) return;
  if (!w) { b.posa = null; return; }
  const tipo = b.tipo === "porta" ? tipoPorta() : tipoFin(), A = APERTURE()[tipo], larg = Math.min(A[1], Math.max(.3, w.L - .1));
  const mezza = larg / 2; let tt = cl(w.t, mezza, w.L - mezza);
  tt = Math.round(tt / passoGriglia()) * passoGriglia(); tt = cl(tt, mezza, w.L - mezza);
  /* da che parte si apre: verso la stanza se il muro è esterno (una sola stanza accanto), altrimenti dalla parte toccata */
  const stanza = s => [...c.st.values()].some(x => G.dentro(G.add(w.q, G.mul(w.n, s * (w.m.sp / 2 + .25))), x.s.pts));
  const s1 = stanza(1), s2 = stanza(-1), lato = s1 !== s2 ? (s1 ? 1 : -1) : G.dot(G.sub(p, w.q), w.n) >= 0 ? 1 : -1;
  b.posa = { ap: { tipo, w: larg, h: A[2], dav: A[3], verso: lato, cern: 1, ...(tipo === "scorrevole" ? { mat: "legno" } : tipo === "arco" ? { arco: "tondo" } : VARCHI.includes(tipo) ? { col: "marrone", ...(STILI()[tipo] ? { stile: STILI()[tipo][0][0] } : {}) } : {}) }, w, c: G.add(w.m.a, G.mul(w.u, tt)), t0: tt - mezza, t1: tt + mezza };
}

/* ---------- lucernari (0.8.20.3) ---------- */
function nuovoLucernario(p) {
  const sof = soffitto(E.f);
  if (!sof) return toast(mansarda(E.f) ? t("Con il tetto piano non ci sono falde: scegli un tetto a falde in ⚙️.", "A flat roof has no slopes: choose a pitched roof in ⚙️.")
    : t("I lucernari vanno nel tetto del sottotetto: in ⚙️ accendi «Sottotetto» per questo piano.", "Roof windows go in the attic roof: in ⚙️ turn on «Attic» for this floor."), true);
  if (!piano(E.f).stanze.some(s => !G.fuoriDi(s) && s.pts?.length >= 3 && G.dentro(p, s.pts))) return toast(t("Tocca dentro una stanza del sottotetto.", "Tap inside an attic room."), true);
  if (!sof.falda(p)) return toast(t("Lì sopra c'è un altro piano, non il tetto: metti il lucernario dove sopra c'è il tetto.", "There's another floor above there, not the roof: put the roof window where the roof is above."), true);
  const pg = passoGriglia(), id = nuovoId();
  if (muta(d => { const P = pianoDi(d); P.lucernari = [...(P.lucernari || []), { id, x: +(Math.round(p[0] / pg) * pg).toFixed(3), y: +(Math.round(p[1] / pg) * pg).toFixed(3), w: LUC_W, l: LUC_L }]; })) {
    E.sel = { tipo: "lucernario", id }; toast("🪟 " + t("Lucernario messo: lo giro io lungo la falda", "Roof window placed: I line it up with the slope"));
  }
}
function insLucernario(l) {
  const sof = soffitto(E.f), e = l.ent && S[l.ent] ? l.ent : null, riga = (k, v, n) => `<div class="c3nr"><span>${n}</span><button data-act="c3lucPiu" data-k="${k}" data-d="-0.05" aria-label="${esc(n)} −5 cm">−</button><input inputmode="decimal" data-chg="c3lucNum" data-k="${k}" value="${fnum(v * 100, 0)}" aria-label="${esc(n)} (cm)"><small>cm</small><button data-act="c3lucPiu" data-k="${k}" data-d="0.05" aria-label="${esc(n)} +5 cm">＋</button></div>`;
  return `<div class="c3h">🪟 ${t("Lucernario", "Roof window")}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="c3lbl">${t("Misure", "Size")}</div>${riga("w", l.w, t("Larghezza", "Width"))}${riga("l", l.l, t("Lunghezza sulla falda", "Length along the slope"))}
    ${sof ? `<p class="small muted">${t(`Lì il soffitto è alto ${fnum(sof.h([l.x, l.y]), 2)} m. Si gira da solo lungo la falda: la freccia punta verso il colmo.`, `The ceiling there is ${fnum(sof.h([l.x, l.y]), 2)} m high. It lines up with the slope by itself: the arrow points to the ridge.`)}</p>` : ""}
    <div class="c3lbl">${t("Sensore o motore", "Sensor or motor")}</div>
    <button class="btn sm c3sens" data-act="c3lucSens">${e ? `${isOn(e) ? "🟠" : "⚪"} ${esc(nm(e))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>
    <p class="small muted">${t("Quando è aperto si vede arancione e nella casa in 3D il vetro si alza. Va bene anche un lucernario motorizzato (cover).", "When it's open it shows orange and the glass lifts in the 3D home. A motorised roof window (cover) works too.")}</p>
    <div class="row c3rw"><button class="btn sm bad" data-act="c3elimina">🗑 ${t("Elimina", "Delete")}</button></div>`;
}
const modLuc = fn => { const id = E.sel?.id; return muta(d => { const L = pianoDi(d).lucernari?.find(x => x.id === id); if (!L) return false; return fn(L); }); };
ACT.c3lucPiu = el => modLuc(L => { const k = el.dataset.k, v = (+L[k] || (k === "w" ? LUC_W : LUC_L)) + +el.dataset.d; L[k] = Math.round(cl(v, .3, k === "w" ? 3 : 4) * 100) / 100; });
CHG.c3lucNum = el => { const v = parseFloat(String(el.value).replace(",", ".")), k = el.dataset.k; if (!Number.isFinite(v) || v < 30 || v > (k === "w" ? 300 : 400)) { toast(t("Scrivi un numero tra 30 e " + (k === "w" ? 300 : 400) + " cm", "Type a number between 30 and " + (k === "w" ? 300 : 400) + " cm"), true); return ridisegna(); }
  modLuc(L => { L[k] = Math.round(v) / 100; }); };
ACT.c3lucSens = () => { const s = E.sel, l = piano(E.f).lucernari.find(x => x.id === s?.id); if (!l) return;
  scegli({ titolo: "🪟 " + t("Sensore del lucernario", "Roof window sensor"), sotto: t("Un sensore di apertura o il motore del lucernario.", "An opening sensor or the roof window's motor."), auto: false, nessuno: true, attuale: l.ent || "",
    filtro: id => (id.startsWith("binary_sensor.") && OPENING.includes(deviceClass(id))) || (id.startsWith("cover.") && !["garage", "gate", "door", "shutter", "blind", "curtain"].includes(deviceClass(id))),
    onPick: id => { E.sel = s; modLuc(o => { if (!id || id === "none") delete o.ent; else o.ent = id; }); } }); };

/* ---------- ✋ Sposta: scegliere e trascinare ---------- */
/** cosa c'è sotto il punto p: { sel, modo, ... } */
function colpito(p) {
  const c = conti(), R = toccoR(), s = E.sel;
  if (s?.tipo === "stanza" && E.tool === "sposta") { const x = c.st.get(s.id);
    if (x) { for (let i = 0; i < x.s.pts.length; i++) if (G.dist(p, x.s.pts[i]) < R) return { sel: s, modo: "vertice", i };
      for (let i = 0; i < x.s.pts.length; i++) if (curvabile(x.s, i) && G.dist(p, G.mezzoLato(x.s, i)) < R) return { sel: s, modo: "curva", i };
      for (let i = 0; i < x.s.pts.length; i++) if (G.dist(p, puntoMezzo(x.s, i)) < R * .8) return { sel: s, modo: "mezzo", i }; } }
  if (s?.tipo === "muro" && E.tool === "sposta") { const m = c.P.muri.find(x => x.id === s.id); if (m) { const rc = Math.min(R, G.dist(m.a, m.b) * .25);   // muro corto: i capi non coprono tutto il muro, così il centro si trascina
      if (G.dist(p, m.a) < rc) return { sel: s, modo: "muroA" }; if (G.dist(p, m.b) < rc) return { sel: s, modo: "muroB" }; } }
  const sof = soffitto(E.f), lu = sof && lucernarioSotto(c.P, sof, p, R * .4); if (lu) return { sel: { tipo: "lucernario", id: lu.id }, modo: "luc" };
  for (const x of c.pos) { if (x.orfana) { if (G.dist(p, [x.ap.x, x.ap.y]) < R) return { sel: { tipo: "apertura", id: x.ap.id }, modo: "apertura" }; continue; }
    const r = G.suSegmento(p, G.sub(x.c, G.mul(x.w.u, (x.t1 - x.t0) / 2)), G.add(x.c, G.mul(x.w.u, (x.t1 - x.t0) / 2))); if (r.d < Math.max(R * .8, x.w.m.sp / 2 + .05)) return { sel: { tipo: "apertura", id: x.ap.id }, modo: "apertura" }; }
  for (const m of c.P.muri) { const r = G.suSegmento(p, m.a, m.b); if (r.d < Math.max(R * .7, (m.est ? cfg().muroEst : cfg().muroInt) / 2)) return { sel: { tipo: "muro", id: m.id }, modo: "muro" }; }
  /* lati delle stanze: prima la stanza in cui cade il dito */
  let lato = null;
  for (const [id, x] of c.st) for (let i = 0; i < x.s.pts.length; i++) { const r = { d: Math.min(...G.pezziLato(x.s, i).map(([a, b]) => G.suSegmento(p, a, b).d)) }, lim = Math.max(R * .7, cfg().muroInt / 2 + .02);
    if (r.d < lim && (!lato || r.d < lato.d - 1e-6 || (Math.abs(r.d - lato.d) < 1e-6 && G.dentro(p, x.pc)))) lato = { d: r.d, id, i }; }
  if (lato) return { sel: { tipo: "stanza", id: lato.id }, modo: "lato", i: lato.i };
  const dentro = [...c.st.values()].filter(x => G.dentro(p, x.pc)).sort((a, b) => a.tot - b.tot)[0];
  if (dentro) return { sel: { tipo: "stanza", id: dentro.s.id }, modo: "stanza" };
  return null;
}
function inizioSposta(g, p, s) {
  const h = colpito(p);
  if (!h) { g.modo = "pan"; return; }
  E.sel = h.sel; E.vert = h.modo === "vertice" ? h.i : h.modo === "mezzo" ? E.vert : null;
  if (h.modo === "curva") E.lato = { id: h.sel.id, i: h.i };
  g.modo = h.modo; g.i = h.i; g.snap = g.base = istantanea(); g.p0 = p; g.att = attacchi(); g.legati = [];
  /* 0.8.36 (#45): la stanza intera si porta dietro mobili, luci, dispositivi, scale, muri a mano, porte e finestre e le zone dentro */
  g.dentro = h.modo === "stanza" && spostaDentro() ? contenutoStanza(piano(E.f), h.sel.id) : null;
  if (["vertice", "muroA", "muroB"].includes(h.modo)) E.lente = g.tipo === "touch" ? s : null;
  if (h.modo === "vertice") g.legati = legati(h.sel.id, [h.i], false);
  if (h.modo === "lato") {
    /* il muro in comune finisce a metà del lato di un'altra stanza (un incrocio a T): lì le metto un angolo doppio, così si sposta solo il pezzo in comune */
    const d = JSON.parse(g.snap), P = pianoDi(d), st = P.stanze.find(x => x.id === h.sel.id), n = st.pts.length;
    const fermi = dividi(P, st.id, st.pts[h.i], st.pts[(h.i + 1) % n]);
    g.base = JSON.stringify(d); D.dati = d; g.legati = legati(h.sel.id, [h.i, (h.i + 1) % n], true, fermi); g.att = attacchi(); D.dati = JSON.parse(g.snap);
  }
}
/** le stanze con un lato in comune con A-B (stessa retta, sovrapposti per più di 1 cm) */
function inComune(o, A, B) {
  const u = G.norm(G.sub(B, A)), L = G.dist(A, B);
  return G.lati(o.pts).some(([a, b]) => {
    if (Math.abs(G.cross(u, G.norm(G.sub(b, a)))) > .02 || Math.abs(G.cross(u, G.sub(a, A))) > .015) return false;
    const s1 = G.dot(G.sub(a, A), u), s2 = G.dot(G.sub(b, A), u);
    return Math.min(L, Math.max(s1, s2)) - Math.max(0, Math.min(s1, s2)) > .01; });
}
/** dove un capo di A-B cade a metà di un lato di una stanza vicina, quel lato prende un angolo doppio; restituisce gli angoli che restano fermi */
function dividi(P, id, A, B) {
  const fermi = [];
  for (const o of P.stanze) {
    if (o.id === id || !inComune(o, A, B)) continue;
    for (const X of [A, B]) for (let i = 0; i < o.pts.length; i++) {
      const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length];
      if (G.suSegmento(X, a, b).d > .015 || G.dist(X, a) < .015 || G.dist(X, b) < .015) continue;
      const v0 = o.pts.map(q => [...q]); o.pts.splice(i + 1, 0, [...X], [...X]); G.spRimappa(o, v0);
      /* si muove la copia dalla parte del pezzo in comune */
      const comuneA = G.suSegmento(G.lerp(a, X, .5), A, B).d < .015;
      fermi.push([o.id, comuneA ? i + 2 : i + 1]);
      break;
    }
  }
  return fermi;
}
/** quello che si sposta insieme: per un angolo, gli angoli delle altre stanze nello stesso punto (e i capi dei muri disegnati);
    per un lato, le stanze che hanno un lato in comune con lui (lo stesso muro) portano i loro angoli che ci stanno sopra.
    Una stanza che tocca il lato solo in un punto (un angolo allineato) resta dov'è. fermi = angoli doppi che non si muovono (dividi) */
function legati(id, idx, sulLato, fermi = []) {
  const P = piano(E.f), st = P.stanze.find(x => x.id === id), out = [], pts = idx.map(i => st.pts[i]);
  const sopra = q => G.suSegmento(q, pts[0], pts[1]).d < .015, fermo = (o, j) => fermi.some(([x, y]) => x === o && y === j);
  for (const o of P.stanze) { if (o.id === id) continue;
    if (sulLato) { if (inComune(o, pts[0], pts[1])) o.pts.forEach((q, j) => { if (sopra(q) && !fermo(o.id, j)) out.push(["s", o.id, j]); }); }
    else o.pts.forEach((q, j) => { if (G.dist(pts[0], q) < .015) out.push(["s", o.id, j]); }); }
  const u = sulLato ? G.norm(G.sub(pts[1], pts[0])) : null;
  for (const m of P.muri) for (const k of ["a", "b"]) if (sulLato ? sopra(m[k]) && Math.abs(G.cross(u, G.norm(G.sub(m.b, m.a)))) < .02 : G.dist(pts[0], m[k]) < .015) out.push(["m", m.id, k]);
  return out;
}
/** su quale lato (o muro disegnato) sta ogni porta e finestra, e a che distanza dagli estremi: per farla seguire il muro mentre sposto */
function attacchi() {
  const P = piano(E.f), c = conti(), out = [];
  for (const ap of P.aperture) {
    const p = [ap.x, ap.y]; let best = null;
    for (const s of P.stanze) for (const [a, b, i] of G.lati(s.pts)) { const r = G.suSegmento(p, a, b); if (r.d < .2 && (!best || r.d < best.d)) best = { d: r.d, st: s.id, i, da: G.dist(a, r.q), db: G.dist(b, r.q), a, b }; }
    for (const m of P.muri) { const r = G.suSegmento(p, m.a, m.b); if (r.d < .2 && (!best || r.d < best.d)) best = { d: r.d, mu: m.id, da: G.dist(m.a, r.q), db: G.dist(m.b, r.q), a: m.a, b: m.b }; }
    if (best) out.push({ id: ap.id, ...best });
  }
  void c; return out;
}
function seguiAttacchi(P, att) {
  for (const x of att) {
    const ap = P.aperture.find(a => a.id === x.id); if (!ap) continue;
    let a, b; if (x.st) { const s = P.stanze.find(o => o.id === x.st); if (!s || !s.pts[x.i]) continue; a = s.pts[x.i]; b = s.pts[(x.i + 1) % s.pts.length]; }
    else { const m = P.muri.find(o => o.id === x.mu); if (!m) continue; a = m.a; b = m.b; }
    const L = G.dist(a, b); if (L < .01) continue; const u = G.mul(G.sub(b, a), 1 / L);
    const fermoA = G.dist(a, x.a) < 1e-6, fermoB = G.dist(b, x.b) < 1e-6;
    const q = !fermoA && fermoB ? G.sub(b, G.mul(u, Math.min(L, x.db))) : G.add(a, G.mul(u, Math.min(L, x.da)));
    ap.x = +q[0].toFixed(3); ap.y = +q[1].toFixed(3);
  }
}
function muoviSposta(g, p, s) {
  const pg = passoGriglia();
  if (g.modo === "pan") return;
  /* «＋» a metà di un lato: al primo movimento diventa un angolo nuovo, poi si sposta come gli altri */
  if (g.modo === "mezzo") {
    const d = JSON.parse(g.snap), st = pianoDi(d).stanze.find(x => x.id === E.sel.id), i = g.i;
    const v0 = st.pts.map(q => [...q]); st.pts.splice(i + 1, 0, G.pulito(G.lerp(st.pts[i], st.pts[(i + 1) % st.pts.length], .5))); G.spRimappa(st, v0); E.lato = null;
    g.base = JSON.stringify(d); g.modo = "vertice"; g.i = i + 1; E.vert = g.i; g.legati = [];
    D.dati = d; g.att = attacchi();
  }
  D.dati = JSON.parse(g.base);
  const P0 = piano(E.f), giu = (L, id, j) => L.some(([k, x, y]) => k === "s" && x === id && y === j);
  provvisorio(d => {
    const P = pianoDi(d), st = E.sel?.tipo === "stanza" ? P.stanze.find(x => x.id === E.sel.id) : null;
    const sposta = (L, f) => { for (const [k, id, j] of L) { if (k === "m") { const m = P.muri.find(x => x.id === id); if (m) m[j] = G.pulito(f(m[j])); } else { const o = P.stanze.find(x => x.id === id); if (o?.pts[j]) o.pts[j] = G.pulito(f(o.pts[j])); } } };
    if (g.modo === "stanza" && st) {
      const dd = [Math.round((p[0] - g.p0[0]) / pg) * pg, Math.round((p[1] - g.p0[1]) / pg) * pg];
      /* se un angolo della stanza arriva vicino a un angolo di un'altra, ci si attacca */
      const R = toccoR(), via = new Set([st.id, ...(g.dentro?.stanze || [])]), viaM = new Set(g.dentro?.muri || []);
      const V = [...vertici((k, id) => (k === "s" && via.has(id)) || (k === "m" && viaM.has(id))), ...verticiTrasp()]; let adj = null;
      for (const q of st.pts) { const q2 = G.add(q, dd); for (const v of V) { const dv = G.dist(q2, v); if (dv < R && (!adj || dv < adj.d)) adj = { d: dv, off: G.sub(v, q2) }; } }
      const tot = adj ? G.add(dd, adj.off) : dd;
      st.pts = st.pts.map(q => G.pulito(G.add(q, tot)));
      if (g.dentro) { trasla(P, g.dentro, tot, st.id); return; }
      for (const x of g.att) if (x.st === st.id) { const ap = P.aperture.find(a => a.id === x.id), o = P0.aperture.find(a => a.id === x.id); if (ap && o) { ap.x = +(o.x + tot[0]).toFixed(3); ap.y = +(o.y + tot[1]).toFixed(3); } }
      return;
    }
    if (g.modo === "vertice" && st) {
      const i = g.i, n = st.pts.length;
      const r = aggancia(p, { escludi: (k, id, j, lato) => k === "s" && id === st.id ? (lato ? j === i || j === (i + n - 1) % n : j === i) : !lato && (k === "s" ? giu(g.legati, id, j) : g.legati.some(([kk, x, y]) => kk === "m" && x === id && y === j)) });
      const vecchio = st.pts[i]; st.pts[i] = r.p;
      /* con gli angoli a 90°: il punto resta allineato agli angoli accanto, se ci passa vicino */
      if (angoli() === 90 && !r.vertice) { const pr = st.pts[(i + n - 1) % n], nx = st.pts[(i + 1) % n], R = toccoR() * 1.2, q = [...st.pts[i]];
        if (Math.abs(q[0] - pr[0]) < R) q[0] = pr[0]; else if (Math.abs(q[1] - pr[1]) < R) q[1] = pr[1];
        if (Math.abs(q[0] - nx[0]) < R) q[0] = nx[0]; else if (Math.abs(q[1] - nx[1]) < R) q[1] = nx[1];
        st.pts[i] = G.pulito(q); }
      const dd = G.sub(st.pts[i], vecchio); sposta(g.legati, q => G.add(q, dd));
      seguiAttacchi(P, g.att); return;
    }
    if (g.modo === "curva" && st) {   /* 〰️ 0.8.29.3: piega il lato: passi di 5 cm, vicino a 0 torna dritto */
      let f = Math.round(G.frecciaPer(st, g.i, p) / .05) * .05; if (Math.abs(f) < .049) f = 0;
      const cu = { ...(st.curve || {}) }; if (f) cu[g.i] = +f.toFixed(2); else delete cu[g.i];
      if (Object.keys(cu).length) st.curve = cu; else delete st.curve; return;
    }
    if (g.modo === "lato" && st) {
      const i = g.i, j = (i + 1) % st.pts.length, a = st.pts[i], b = st.pts[j], n = G.perp(G.norm(G.sub(b, a)));
      let dn = G.dot(G.sub(p, g.p0), n);
      /* si ferma allineato a un angolo vicino, altrimenti a passi di griglia */
      const R = toccoR(); let fermo = null;
      for (const v of vertici((k, id, jj) => (k === "s" && id === st.id) || g.legati.some(([kk, x, y]) => kk === k && x === id && y === jj))) {
        const dv = G.dot(G.sub(v, a), n); if (Math.abs(dv - dn) < R && Math.abs(dv) > 1e-6 && (fermo == null || Math.abs(dv - dn) < Math.abs(fermo - dn))) fermo = dv; }
      dn = fermo ?? Math.round(dn / pg) * pg;
      const dd = G.mul(n, dn);
      st.pts[i] = G.pulito(G.add(a, dd)); st.pts[j] = G.pulito(G.add(b, dd)); sposta(g.legati, q => G.add(q, dd));
      seguiAttacchi(P, g.att); return;
    }
    if (g.modo === "muro" || g.modo === "muroA" || g.modo === "muroB") {
      const m = P.muri.find(x => x.id === E.sel.id); if (!m) return;
      if (g.modo === "muro") { const dd = [Math.round((p[0] - g.p0[0]) / pg) * pg, Math.round((p[1] - g.p0[1]) / pg) * pg]; m.a = G.pulito(G.add(m.a, dd)); m.b = G.pulito(G.add(m.b, dd)); }
      else { const k = g.modo === "muroA" ? "a" : "b", o = k === "a" ? "b" : "a"; m[k] = aggancia(p, { da: m[o], escludi: (kk, id) => kk === "m" && id === m.id }).p; }
      seguiAttacchi(P, g.att); return;
    }
    if (g.modo === "luc") {
      const L = (P.lucernari || []).find(x => x.id === E.sel.id), o = P0.lucernari.find(x => x.id === E.sel.id); if (!L || !o) return;
      L.x = +(Math.round((+o.x + p[0] - g.p0[0]) / pg) * pg).toFixed(3); L.y = +(Math.round((+o.y + p[1] - g.p0[1]) / pg) * pg).toFixed(3); return;
    }
    if (g.modo === "apertura") {
      const ap = P.aperture.find(x => x.id === E.sel.id); if (!ap) return;
      const { muri } = G.muri(P, d.cfg), w = G.muroDi(p, muri, toccoR() * 1.5);
      if (w) { const mezza = Math.min(ap.w || .8, w.L) / 2; let tt = cl(w.t, mezza, w.L - mezza); tt = cl(Math.round(tt / pg) * pg, mezza, w.L - mezza); const q = G.add(w.m.a, G.mul(w.u, tt)); ap.x = +q[0].toFixed(3); ap.y = +q[1].toFixed(3); }
      else { ap.x = +p[0].toFixed(3); ap.y = +p[1].toFixed(3); }
    }
  });
  E.lente = g.tipo === "touch" && ["vertice", "muroA", "muroB"].includes(g.modo) ? s : null;
}
function fineSposta(g, p) {
  if (!g.mosso) {
    if (g.modo === "pan" || !g.modo) { E.sel = null; E.vert = null; }
    E.lato = (g.modo === "lato" || g.modo === "curva") && E.sel?.tipo === "stanza" ? { id: E.sel.id, i: g.i } : null;   // toccato un lato: si sceglie lo spessore di quel muro
    return;
  }
  if (g.snap) {
    D.dati = JSON.parse(JSON.stringify(D.dati));   // un oggetto nuovo: i conti in cache si rifanno
    /* una stanza spostata non deve avere i lati incrociati */
    const st = E.sel?.tipo === "stanza" ? piano(E.f).stanze.find(x => x.id === E.sel.id) : null;
    if (st && G.siIncrocia(st.pts)) { rimetti(g.snap); return toast(t("Così i lati si incrociano: rimessa com'era.", "That way the sides cross: put back as it was."), true); }
    /* via gli angoli doppi o inutili rimasti nelle stanze toccate */
    const toccate = new Set([st?.id, ...(g.legati || []).filter(x => x[0] === "s").map(x => x[1])]);
    for (const o of piano(E.f).stanze) if (toccate.has(o.id)) { const v0 = o.pts.map(q => [...q]); o.pts = G.semplifica(o.pts, .004); if (o.pts.length !== v0.length) G.spRimappa(o, v0); }
    if (passo(g.snap)) avvisoScala(g.dentro);
  }
}
/** la prima volta che una stanza si porta dietro una scala: il buco nel piano di sopra la segue da solo */
function avvisoScala(sel) {
  if (!sel?.scale?.length || !pianoSopra(E.f) || sGet("c3spostaScala")) return;
  sSet("c3spostaScala", "1");
  toast("🪜 " + t(`La scala è venuta con la stanza: il buco in «${nomePiano(pianoSopra(E.f))}» la segue da solo.`, `The stairs came with the room: the opening on «${nomePiano(pianoSopra(E.f))}» follows them by itself.`));
}
/** 0.8.36: «Sposta anche quello che c'è dentro» (questo dispositivo, acceso di partenza) */
export const spostaDentro = () => sGet("c3spostaDentro") !== "0";
/** gli angoli del piano in trasparenza: ci si aggancia anche lì spostando una stanza intera */
function verticiTrasp() { const tr = pianoTrasp(); return tr ? piano(tr.f).stanze.flatMap(s => s.pts?.length >= 3 ? s.pts : []) : []; }
ACT.c3spostaDentroSw = () => { sSet("c3spostaDentro", spostaDentro() ? "0" : "1"); ridisegna(); };
/* ← ↑ → ↓ della stanza: un passo di griglia (e un passo di ↶) alla volta, con quello che c'è dentro */
ACT.c3stFreccia = el => {
  const id = E.sel?.tipo === "stanza" ? E.sel.id : null; if (!id) return;
  const pg = passoGriglia(), v = [+el.dataset.x * pg, +el.dataset.y * pg], att = attacchi(), sel = spostaDentro() ? contenutoStanza(piano(E.f), id) : null;
  if (muta(d => { const P = pianoDi(d), st = P.stanze.find(x => x.id === id); if (!st) return false;
    st.pts = st.pts.map(q => G.pulito(G.add(q, v)));
    if (sel) trasla(P, sel, v, id);
    else for (const x of att) if (x.st === id) { const ap = P.aperture.find(a => a.id === x.id); if (ap) { ap.x = +(+ap.x + v[0]).toFixed(3); ap.y = +(+ap.y + v[1]).toFixed(3); } } })) avvisoScala(sel);
};
function toccoVista(p) {
  /* 0.8.36: come nel 3D, un tocco su un oggetto collegato lo comanda (la lampada si accende, il resto apre la sua scheda) */
  const c = conti(), vivo = m => typeof m.ent === "string" && m.ent.includes(".") && !!S[m.ent] && !["fv", "batteria", "wallbox"].includes(def(m.k)?.lega);
  const m = mobiliDi(c.P).filter(m => vivo(m) && sottoMobile(m, p, .06)).sort((a, b) => cima(b) - cima(a))[0];
  if (m) { const e = m.ent; if (def(m.k).lega === "luce" && /^(light|switch)\./.test(e)) { if (ok(e)) svc(e.split(".")[0], "toggle", {}, { entity_id: e }); } else moreInfo(e); return; }
  const x = [...c.st.values()].filter(x => G.dentro(p, x.pc)).sort((a, b) => a.tot - b.tot)[0];
  if (x?.s.area && AREAS[x.s.area]) ACT.room({ dataset: { id: x.s.area } });
}

/* ================= 💡 Icone 3D: dove stanno le luci e le icone delle stanze nella casa in 3D ================= */
function segniIcone(c) {
  const out = [], sel = E.sel;
  for (const [, x] of c.st) {
    const s = x.s, q = aSchermo(posIcone(s)), nome = s.nome || t("Stanza", "Room"), w = Math.min(170, nome.length * 7.2 + 34), on = sel?.tipo === "icone" && sel.id === s.id;
    const tutte = TIPI().every(([k]) => nascosta(s, k));
    out.push(`<g class="c3icS ${on ? "sel" : ""} ${tutte ? "via" : ""}" transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})"><rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="14"/><text y="5" text-anchor="middle">▣ ${esc(nome)}</text></g>`);
  }
  for (const x of dispPiano(c.P)) {
    const q = aSchermo(x.p), on = sel?.tipo === "disp" && sel.id === x.id;
    out.push(`<g class="c3icD ${on ? "sel" : ""} ${attivoDisp(x.id) ? "acc" : ""}" transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})"><circle r="15"/><text y="5" text-anchor="middle">${x.ic}</text></g>`);
  }
  for (const l of luciPiano(c.P)) {
    const q = aSchermo(l.p), on = sel?.tipo === "luce" && sel.id === l.id, col = isOn(l.id) ? `rgb(${(attr(l.id, "rgb_color") || [255, 196, 110]).join(",")})` : "#8e8e93";
    out.push(`<g class="c3icL ${on ? "sel" : ""} ${l.no ? "via" : ""} ${isOn(l.id) ? "acc" : ""} ${l.lampada ? "lamp" : ""}" transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})" style="--lc:${col}"><circle r="15"/><text y="5" text-anchor="middle">💡</text></g>`);
  }
  return out;
}
/** cosa c'è sotto il dito: prima le luci (più piccole), poi i nomi delle stanze */
function colpitoIcona(p, s) {
  const c = conti(), R = Math.max(toccoR(), 18 / E.v.k);
  /* 0.8.36: anche le luci delle lampade, ma solo per aprire la scheda (stanno nella lampada: non si trascinano) */
  const L = luciPiano(c.P).map(l => [l, G.dist(p, l.p) + (l.lampada ? R * .5 : 0)]).filter(x => x[1] < R).sort((a, b) => a[1] - b[1])[0];
  if (L) return { tipo: "luce", id: L[0].id, p: L[0].p, ...(L[0].lampada ? { lampada: L[0].lampada } : {}) };
  const Dv = dispPiano(c.P).map(x => [x, G.dist(p, x.p)]).filter(x => x[1] < R).sort((a, b) => a[1] - b[1])[0];
  if (Dv) return { tipo: "disp", id: Dv[0].id, p: Dv[0].p };
  for (const [, x] of c.st) { const q = aSchermo(posIcone(x.s)), nome = x.s.nome || "", w = Math.min(170, nome.length * 7.2 + 34) / 2 + 6;
    if (Math.abs(s.x - q[0]) < w && Math.abs(s.y - q[1]) < 20) return { tipo: "icone", id: x.s.id, p: posIcone(x.s) }; }
  return null;
}
function muoviIcona(g, p) {
  const pg = passoGriglia(), q = G.pulito([Math.round((g.da[0] + p[0] - g.p0[0]) / pg) * pg, Math.round((g.da[1] + p[1] - g.p0[1]) / pg) * pg]);
  D.dati = JSON.parse(g.snap);
  provvisorio(d => { const P = pianoDi(d);
    if (E.sel.tipo === "luce") { P.luci = P.luci || {}; P.luci[E.sel.id] = { ...(P.luci[E.sel.id] || {}), p: q }; }
    else if (E.sel.tipo === "disp") { P.disp = P.disp || {}; P.disp[E.sel.id] = { ...(P.disp[E.sel.id] || {}), p: q }; }
    else { const st = P.stanze.find(x => x.id === E.sel.id); if (st) st.ico = { ...(st.ico || {}), p: q }; } });
}
function riepilogoIcone(c) {
  const L = luciPiano(c.P), senza = [...c.st.values()].filter(x => !x.s.area || !AREAS[x.s.area]).length;
  return `<div class="c3h">📍 ${t("Dispositivi e icone", "Devices and icons")}</div>
    <div class="c3num"><b>${L.length}</b><span>${L.length === 1 ? t("luce", "light") : t("luci", "lights")}</span><b>${c.st.size}</b><span>${t("stanze", "rooms")}</span></div>
    ${L.some(l => l.lampada) ? `<p class="small muted">${t("Le luci collegate a un oggetto si accendono nell'oggetto: niente icona sopra (si può rimettere nel pannello del mobile). Si spostano con lui.", "Lights linked to an object light up in the object: no icon on top (you can bring it back in the furniture panel). They move with it.")}</p>` : ""}
    <p class="small muted">${t("Ogni luce parte vicino al nome della sua stanza: trascinala dove sta la lampada vera, così nel 3D illumina dal punto giusto. Le icone della stanza (temperatura, tapparelle, movimento…) stanno sul suo nome: spostalo dove dà meno fastidio.", "Each light starts near its room's name: drag it to where the real lamp is, so in 3D it lights from the right spot. The room's icons (temperature, covers, motion…) sit on its name: move it where it's least in the way.")}</p>
    ${senza ? `<p class="small muted">${t(`${senza} stanze senza area di Home Assistant: non hanno luci né icone. Collegale con ✋ Sposta.`, `${senza} rooms without a Home Assistant area: they have no lights or icons. Link them with ✋ Move.`)}</p>` : ""}
    ${aggiungiDisp(c)}`;
}
/** 📍 i dispositivi delle stanze ancora da mettere: un tocco e vanno nella stanza, poi si trascinano dove stanno */
function aggiungiDisp(c) {
  const messi = new Set(Object.keys(c.P.disp || {})), gruppi = [];
  for (const [, x] of c.st) {
    const a = x.s.area && AREAS[x.s.area] ? x.s.area : null; if (!a) continue;
    const L = candidati(a).filter(id => !messi.has(id)); if (!L.length) continue;
    const vedi = E.dispTutti === x.s.id ? L : L.slice(0, 8);
    gruppi.push(`<div class="c3lbl">${esc(x.s.nome || AREAS[a].name)}</div><div class="c3chips">${vedi.map(id => `<button data-act="c3dispMetti" data-id="${esc(id)}" data-st="${esc(x.s.id)}" title="${esc(id)}">${iconaDisp(id)} ${esc(nm(id))}</button>`).join("")}${L.length > vedi.length ? `<button data-act="c3dispTutti" data-st="${esc(x.s.id)}">+${L.length - vedi.length}</button>` : ""}</div>`);
  }
  const n = dispPiano(c.P).length;
  return `<div class="c3lbl" style="margin-top:14px">📍 ${t("Metti i dispositivi dove sono", "Put devices where they are")}${n ? ` · ${n} ${t("messi", "placed")}` : ""}</div>
    <p class="small muted">${t("Condizionatori, sensori, telecamere, prese, serrature… della stanza: toccane uno, va nella stanza; poi trascinalo dove sta. Nella pianta e nel 3D lo vedi lì, col suo stato, e toccandolo lo comandi.", "Air conditioners, sensors, cameras, plugs, locks… of the room: tap one, it goes in the room; then drag it to where it is. On the plan and in 3D you see it there with its state, and tapping it controls it.")}</p>
    ${gruppi.join("") || `<p class="small muted">${t("Nessun dispositivo da mettere (servono stanze collegate a un'area).", "No devices to place (rooms need a linked area).")}</p>`}`;
}
function insDisp(c, id) {
  const x = dispPiano(c.P).find(o => o.id === id); if (!x) return riepilogoIcone(c);
  const st = x.st ? c.st.get(x.st)?.s : null, H = [[.1, t("A terra", "Floor")], [1.1, t("A metà", "Middle")], [2.15, t("In alto", "High")], [2.6, t("Soffitto", "Ceiling")]];
  return `<div class="c3h">${x.ic} ${esc(nm(id))}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <p class="small muted" style="margin-top:0">${esc(st?.nome || t("Fuori dalle stanze", "Outside the rooms"))}${testoDisp(id) ? " · " + esc(testoDisp(id)) : ""}</p>
    <div class="c3lbl">${t("Altezza nel 3D", "Height in 3D")}</div>
    <div class="seg c3seg2">${H.map(([h, n]) => `<button class="${Math.abs(x.h - h) < .06 ? "act" : ""}" data-act="c3dispH" data-v="${h}">${n}</button>`).join("")}</div>
    <div class="c3nr"><span>${t("Da terra", "From the floor")}</span><button data-act="c3dispHd" data-d="-0.05" aria-label="−">−</button><input inputmode="decimal" data-chg="c3dispHV" value="${fnum(x.h * 100, 0)}"><small>cm</small><button data-act="c3dispHd" data-d="0.05" aria-label="+">＋</button></div>
    ${mobiliDi(c.P).some(m => !m.icona && (m.ent === id || m.ent2 === id)) ? `<p class="small muted">🛋️ ${t("È collegato anche a un oggetto: nel 3D si comanda toccando l'oggetto, senza l'icona sopra.", "It's also linked to an object: in 3D you control it by tapping the object, without the icon on top.")}</p>` : ""}
    <button class="btn sm" data-act="c3mi" data-id="${esc(id)}">⚙️ ${t("Apri il dispositivo", "Open the device")}</button>
    <button class="btn sm bad c3del" data-act="c3dispVia">🗑 ${t("Togli dalla pianta", "Remove from the plan")}</button>
    <p class="small muted">${t("Trascina il pallino dove sta davvero. Toglierlo dalla pianta non tocca Home Assistant.", "Drag the dot to where it really is. Removing it from the plan doesn't touch Home Assistant.")}</p>`;
}
const modDisp = fn => { const id = E.sel?.id; if (E.sel?.tipo !== "disp") return; muta(d => { const P = pianoDi(d); P.disp = P.disp || {}; const o = { ...(P.disp[id] || {}) }; if (fn(o) === false) return false; P.disp[id] = o; }); };
ACT.c3dispMetti = el => {
  const id = el.dataset.id, c = conti(), x = c.st.get(el.dataset.st); if (!x || !S[id]) return;
  /* nella stanza, un po' sotto il nome; se ce ne sono già altri, accanto */
  const qui = dispPiano(c.P).filter(o => o.st === x.s.id).length, et = posIcone(x.s), B = G.riquadro(x.s.pts);
  let p = G.pulito([et[0] + ((qui % 4) - 1.5) * .45, et[1] + .55 + Math.floor(qui / 4) * .45]); if (!G.dentro(p, x.s.pts)) p = G.pulito([(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2]);
  muta(d => { const P = pianoDi(d); P.disp = { ...(P.disp || {}), [id]: { p, h: tipoDisp(id)?.h ?? 1.2 } }; });
  E.sel = { tipo: "disp", id }; ridisegna(); toast(`📍 ${nm(id)}: ${t("trascinalo dove sta", "drag it to where it is")}`);
};
ACT.c3dispTutti = el => { E.dispTutti = el.dataset.st; ridisegna(); };
ACT.c3dispH = el => modDisp(o => { o.h = +el.dataset.v; });
ACT.c3dispHd = el => modDisp(o => { const x = dispPiano(piano(E.f)).find(q => q.id === E.sel.id); o.h = Math.round(Math.max(0, Math.min(4, (x?.h ?? 1.2) + +el.dataset.d)) * 100) / 100; });
CHG.c3dispHV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v)) return ridisegna(); modDisp(o => { o.h = Math.round(Math.max(0, Math.min(400, v))) / 100; }); };
ACT.c3dispVia = () => { const id = E.sel?.id; if (E.sel?.tipo !== "disp") return; muta(d => { const P = pianoDi(d); if (!P.disp?.[id]) return false; const o = { ...P.disp }; delete o[id]; P.disp = o; }); E.sel = null; ridisegna(); };
function insLuce(c, id) {
  const l = luciPiano(c.P).find(x => x.id === id); if (!l) return riepilogoIcone(c);
  const st = c.st.get(l.st)?.s;
  const testa = `<div class="c3h">💡 ${esc(nm(id))}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <p class="small muted" style="margin-top:0">${esc(st?.nome || "")} · ${isOn(id) ? t("accesa", "on") : t("spenta", "off")}</p>`;
  /* 0.8.36 (#45): la luce di una lampada si accende nella lampada: di solito niente pulsante sopra (la scelta sta sul mobile, m.icona) */
  if (l.lampada) { const m = mobiliDi(c.P).find(x => x.id === l.lampada), on = !!m?.icona, n = t("Mostra anche l'icona sopra", "Also show the icon on top");
    return testa + `<p class="small muted">${t(`Collegata a «${esc(def(m?.k)?.n || t("lampada", "lamp"))}»: nel 3D si accende la lampada e la luce parte da lì. Si sposta con la lampada (🛋️ Mobili).`, `Linked to «${esc(def(m?.k)?.n || t("lampada", "lamp"))}»: in 3D the lamp lights up and the light comes from there. It moves with the lamp (🛋️ Furniture).`)}</p>
      <div class="li c3sw1"><div class="tx"><b>${n}</b><span style="white-space:normal">${t("Di solito non serve: nel 3D tocchi la lampada e si accende.", "Usually not needed: in 3D tap the lamp and it turns on.")}</span></div>
      <button class="sw ${on ? "on" : ""}" data-act="c3luceLampIco" data-id="${esc(l.lampada)}" role="switch" aria-checked="${on}" aria-label="${esc(n)}"><i></i></button></div>`; }
  return testa + `
    <div class="li c3sw1"><div class="tx"><b>${t("Icona nel 3D", "Icon in 3D")}</b><span style="white-space:normal">${t("Spenta: la luce illumina lo stesso, ma senza il pulsante sopra.", "Off: the light still shines, but without the button on top.")}</span></div>
      <button class="sw ${l.no ? "" : "on"}" data-act="c3luceVedi" role="switch" aria-checked="${!l.no}" aria-label="${t("Icona nel 3D", "Icon in 3D")}"><i></i></button></div>
    ${l.salvata ? `<button class="btn sm" data-act="c3luceRimetti">↺ ${t("Rimetti al posto di partenza", "Back to the starting spot")}</button>` : ""}
    <p class="small muted">${t("Trascina il pallino dove sta la lampada.", "Drag the dot to where the lamp is.")}</p>`;
}
function insIcone(s) {
  return `<div class="c3h">▣ ${esc(s.nome || t("Stanza", "Room"))}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="c3lbl">${t("Cosa mostrare nel 3D", "What to show in 3D")}</div>
    <div class="c3chips">${TIPI().map(([k, ic, n]) => `<button class="${nascosta(s, k) ? "" : "pro"}" data-act="c3icoTipo" data-k="${k}" aria-pressed="${!nascosta(s, k)}">${ic} ${esc(n)}</button>`).join("")}</div>
    <p class="small muted">${t("Compare solo quello che la stanza ha davvero (un sensore, una tapparella…).", "Only what the room really has shows up (a sensor, a cover…).")}</p>
    ${Array.isArray(s.ico?.p) ? `<button class="btn sm" data-act="c3icoRimetti">↺ ${t("Rimetti al centro della stanza", "Back to the room's centre")}</button>` : ""}`;
}
const modLuce = fn => { const id = E.sel?.id; if (E.sel?.tipo !== "luce") return; muta(d => { const P = pianoDi(d); P.luci = P.luci || {}; const o = { ...(P.luci[id] || {}) }; if (fn(o) === false) return false; if (Object.keys(o).length) P.luci[id] = o; else delete P.luci[id]; }); };
ACT.c3luceLampIco = el => { const id = el.dataset.id; muta(d => { const m = pianoDi(d).mobili?.find(x => x.id === id); if (!m) return false; if (m.icona) delete m.icona; else m.icona = 1; }); };
ACT.c3luceVedi = () => modLuce(o => { if (o.no) delete o.no; else o.no = true; });
ACT.c3luceRimetti = () => modLuce(o => { if (!o.p) return false; delete o.p; });
const modIco = fn => { const id = E.sel?.id; if (E.sel?.tipo !== "icone") return; muta(d => { const st = pianoDi(d).stanze.find(x => x.id === id); if (!st) return false; const o = { ...(st.ico || {}) }; if (fn(o) === false) return false; if (Object.keys(o).length) st.ico = o; else delete st.ico; }); };
ACT.c3icoTipo = el => modIco(o => { const k = el.dataset.k, L = new Set(o.no || []); if (L.has(k)) L.delete(k); else L.add(k); if (L.size) o.no = [...L]; else delete o.no; });
ACT.c3icoRimetti = () => modIco(o => { if (!o.p) return false; delete o.p; });

/* ================= 🛋️ Mobili (parte 3): trascinare, girare con la maniglia, posare dal pannello ================= */
const R_GIRA = 17;   // raggio della maniglia per girare (px)
/** il mobile sotto il dito: prima la maniglia di quello scelto, poi il mobile più in alto */
function colpitoMobile(p, s) {
  const P = piano(E.f), sel = A.sel ? mobiliDi(P).find(m => m.id === A.sel) : null;
  if (sel) { const q = aSchermo(puntoGira(sel)); if (Math.hypot(s.x - q[0], s.y - q[1]) < R_GIRA + (E.ultimoTipo === "touch" ? 8 : 2)) return { m: sel, gira: true }; }
  const m = mobileSotto(P, p, 3 / E.v.k); return m ? { m } : null;
}
function muoviMobile(g, p) {
  const P0 = JSON.parse(g.snap).piani?.[E.f] || {};
  let x = g.m0.x, y = g.m0.y, a = +g.m0.a || 0;
  if (g.modo === "mobile") {
    const pg = passoGriglia(); x = g.m0.x + Math.round((p[0] - g.p0[0]) / pg) * pg; y = g.m0.y + Math.round((p[1] - g.p0[1]) / pg) * pg;
    const r = appoggia({ ...g.m0, x, y }, P0, cfg(), { muri: g.muri }); x = r.x; y = r.y; a = r.a;
  } else {
    const v = [p[0] - g.m0.x, p[1] - g.m0.y]; if (Math.hypot(v[0], v[1]) < .05) return;
    a = normAng(Math.round(Math.atan2(-v[0], v[1]) * 180 / Math.PI / 15) * 15);
  }
  D.dati = JSON.parse(g.snap);
  provvisorio(d => { const m = pianoDi(d).mobili?.find(o => o.id === g.m0.id); if (m) { m.x = +(+x).toFixed(3); m.y = +(+y).toFixed(3); m.a = a; } });
}
/** la maniglia ↻ davanti al mobile scelto, con l'angolo mentre gira */
function manigliaMobile(P) {
  const m = A.sel ? mobiliDi(P).find(o => o.id === A.sel) : null; if (!m) return [];
  const c = aSchermo([m.x, m.y]), q = aSchermo(puntoGira(m));
  return [`<path class="c3mgl" d="M${c[0].toFixed(1)} ${c[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}"/>`,
    `<g class="c3mg" transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})"><circle r="${R_GIRA - 3}"/><text y="5" text-anchor="middle">↻</text></g>`,
    `<text class="c3q" x="${(q[0] + (q[0] >= c[0] ? 1 : -1) * (R_GIRA + 6)).toFixed(1)}" y="${(q[1] + 4).toFixed(1)}" text-anchor="${q[0] >= c[0] ? "start" : "end"}">${Math.round(normAng(+m.a || 0))}°</text>`];
}
/** tastiera col mobile scelto: Canc elimina, R gira (Maiusc al contrario), Ctrl+D duplica, frecce spostano, Esc lo lascia */
function tastoMobile(e, k, mod) {
  const go = f => { e.preventDefault(); f(); return true; };
  if (k === "delete" || k === "backspace") return go(() => eliminaMobile(A.sel));
  if (k === "r" && !mod) return go(() => ACT.c3mobGira({ dataset: { v: e.shiftKey ? -15 : 15 } }));
  if (mod && k === "d") return go(() => ACT.c3mobDup());
  if (k === "escape") return go(() => { A.sel = null; ridisegna(); });
  const fr = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (fr) return go(() => { const st = passoGriglia() * (e.shiftKey ? 10 : 1); muta(d => { const m = pianoDi(d).mobili?.find(o => o.id === A.sel); if (!m) return false; m.x = +(+m.x + fr[0] * st).toFixed(3); m.y = +(+m.y + fr[1] * st).toFixed(3); }); });
  return false;
}
/* ================= 🪜 Scale (parte 4): mettere, spostare, girare; il pannello con le misure ================= */
function colpitoScala(p, s) {
  const P = piano(E.f), h = salita(E.f), L = scaleDi(P), sel = E.sel?.tipo === "scala" ? L.find(x => x.id === E.sel.id) : null;
  if (sel) { const q = aSchermo(giraScala(sel, h)); if (Math.hypot(s.x - q[0], s.y - q[1]) < R_GIRA + (E.ultimoTipo === "touch" ? 8 : 2)) return { sc: sel, gira: true }; }
  const sc = scalaSotto(L, p, h); return sc ? { sc } : null;
}
function nuovaScala(p) {
  const id = nuovoId(), pg = passoGriglia(), tipo = tipoScala();
  muta(d => { const P = pianoDi(d); P.scale = [...(P.scale || []), { id, tipo, x: +(Math.round(p[0] / pg) * pg).toFixed(3), y: +(Math.round(p[1] / pg) * pg).toFixed(3), a: 0 }]; });
  E.sel = { tipo: "scala", id };
  toast("🪜 " + (tipo === "gradini" ? t("Gradini messi: scegli quanti sono e se in cima c'è il pianerottolo.", "Steps placed: choose how many and whether there's a landing on top.") : pianoSopra(E.f) ? t(`Scala messa: sale a «${nomePiano(pianoSopra(E.f))}».`, `Stairs placed: they go up to «${nomePiano(pianoSopra(E.f))}».`) : t("Scala messa. Non c'è un piano sopra in Home Assistant: sale fino al soffitto.", "Stairs placed. There's no floor above in Home Assistant: they go up to the ceiling.")),
    false, [t("Annulla", "Undo"), () => ACT.c3annulla()]);
}
function muoviScala(g, p) {
  let x = g.s0.x, y = g.s0.y, a = +g.s0.a || 0;
  if (g.modo === "scala") { const pg = passoGriglia(); x = +(g.s0.x + Math.round((p[0] - g.p0[0]) / pg) * pg).toFixed(3); y = +(g.s0.y + Math.round((p[1] - g.p0[1]) / pg) * pg).toFixed(3); }
  else { const v = [p[0] - g.s0.x, p[1] - g.s0.y]; if (Math.hypot(v[0], v[1]) < .05) return; a = normAng(Math.round(Math.atan2(-v[0], v[1]) * 180 / Math.PI / 15) * 15); }
  D.dati = JSON.parse(g.snap);
  provvisorio(d => { const sc = pianoDi(d).scale?.find(o => o.id === g.s0.id); if (sc) { sc.x = x; sc.y = y; sc.a = a; } });
}
function manigliaScala(P) {
  const sc = E.sel?.tipo === "scala" ? scaleDi(P).find(o => o.id === E.sel.id) : null; if (!sc) return [];
  const c = aSchermo([sc.x, sc.y]), q = aSchermo(giraScala(sc, salita(E.f)));
  return [`<path class="c3mgl" d="M${c[0].toFixed(1)} ${c[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}"/>`,
    `<g class="c3mg" transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})"><circle r="${R_GIRA - 3}"/><text y="5" text-anchor="middle">↻</text></g>`,
    `<text class="c3q" x="${(q[0] + (q[0] >= c[0] ? 1 : -1) * (R_GIRA + 6)).toFixed(1)}" y="${(q[1] + 4).toFixed(1)}" text-anchor="${q[0] >= c[0] ? "start" : "end"}">${Math.round(normAng(+sc.a || 0))}°</text>`];
}
const modScala = fn => { const id = E.sel?.tipo === "scala" ? E.sel.id : null; if (!id) return; muta(d => { const sc = pianoDi(d).scale?.find(o => o.id === id); if (!sc) return false; return fn(sc); }); };
function tastoScala(e, k, mod) {
  const go = f => { e.preventDefault(); f(); return true; };
  if (k === "delete" || k === "backspace") return go(() => elimina(E.sel));
  if (k === "r" && !mod) return go(() => modScala(sc => { sc.a = normAng((+sc.a || 0) + (e.shiftKey ? -15 : 15)); }));
  if (k === "escape") return go(() => { E.sel = null; ridisegna(); });
  const fr = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (fr) return go(() => { const st = passoGriglia() * (e.shiftKey ? 10 : 1); modScala(sc => { sc.x = +(+sc.x + fr[0] * st).toFixed(3); sc.y = +(+sc.y + fr[1] * st).toFixed(3); }); });
  return false;
}
function riepilogoScale(c) {
  const su = pianoSopra(E.f), giu = pianoSotto(E.f), L = scaleDi(c.P), arrivano = giu ? scaleDi(piano(giu)).filter(saleSu).length : 0;
  return `<div class="c3h">🪜 ${t("Scale", "Stairs")}</div>
    <p class="small">${su ? t(`Le scale di questo piano salgono a «${esc(nomePiano(su))}» (${fnum(salita(E.f), 2)} m): lì, nello stesso punto, si apre il buco nel pavimento con la ringhiera.`, `This floor's stairs go up to «${esc(nomePiano(su))}» (${fnum(salita(E.f), 2)} m): there, in the same spot, the floor opens with a railing.`)
      : t("Sopra questo piano Home Assistant non ha altri piani: una scala qui sale fino al soffitto (per esempio al sottotetto). I piani si aggiungono in Home Assistant (Impostazioni → Aree e zone → Piani).", "Home Assistant has no floor above this one: stairs here go up to the ceiling (to an attic, say). Floors are added in Home Assistant (Settings → Areas & zones → Floors).")}</p>
    ${arrivano ? `<p class="small muted">${t(`${arrivano === 1 ? "Una scala arriva" : arrivano + " scale arrivano"} da «${esc(nomePiano(giu))}»: la vedi tratteggiata con «GIÙ». Si sposta da quel piano.`, `${arrivano === 1 ? "One staircase comes" : arrivano + " staircases come"} up from «${esc(nomePiano(giu))}»: you see it dashed with «DOWN». Move it from that floor.`)}</p>` : ""}
    <div class="c3num"><b>${L.length}</b><span>${L.length === 1 ? t("scala da qui", "staircase from here") : t("scale da qui", "staircases from here")}</span></div>
    <p class="small muted">${t("Scegli il tipo qui sopra e tocca dove va. Le misure partono comode (gradini di circa 17,5 cm, pedata 27 cm) e si cambiano toccando la scala.", "Pick the type above and tap where it goes. Sizes start comfortable (steps of about 17.5 cm, 27 cm tread) and change by tapping the stairs.")}</p>`;
}
function insScala(sc) {
  const h = salita(E.f), F = formaScala(sc, h), x = F.x, cm_ = v => fnum(v * 100, 0), su = pianoSopra(E.f), co = comoda(F);
  const num = (k, v, n, min, max, st = .05) => `<div class="c3nr"><span>${n}</span><button data-act="c3scNum" data-k="${k}" data-d="${-st}" aria-label="−">−</button><input inputmode="decimal" data-chg="c3scNumV" data-k="${k}" data-min="${min}" data-max="${max}" value="${cm_(v)}"><small>cm</small><button data-act="c3scNum" data-k="${k}" data-d="${st}" aria-label="+">＋</button></div>`;
  const grd = x.tipo === "gradini", curvo = grd && x.forma !== "dritti", nGr = `<div class="c3nr"><span>${t("Gradini", "Steps")}</span><button data-act="c3scN" data-d="-1" aria-label="−">−</button><input inputmode="numeric" data-chg="c3scNV" value="${x.n}"><small>${grd || Number.isFinite(+sc.n) ? "" : t("auto", "auto")}</small><button data-act="c3scN" data-d="1" aria-label="+">＋</button></div>`;
  /* il buco al piano di sopra si apre solo se la scala cade tutta dentro una stanza di quel piano */
  const sopra = su && !grd ? piano(su).stanze.filter(o => o.pts?.length >= 3) : [], buco = grd || !su || !sopra.length || sopra.some(o => F.pts.every(q => G.dentro(q, o.pts)) && !o.pts.some(q => G.dentro(q, F.pts)));
  return `<div class="c3h">🪜 ${t("Scala", "Stairs")}<button class="x" data-act="c3desel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="seg c3seg2">${TIPI_SCALA().map(([k, , n]) => `<button class="${x.tipo === k ? "act" : ""}" data-act="c3scTipo" data-v="${k}">${n}</button>`).join("")}</div>
    ${grd ? `<div class="c3lbl">${t("Forma", "Shape")}</div><div class="seg c3seg2">${FORME_GRADINI().map(([k, ic, n]) => `<button class="${x.forma === k ? "act" : ""}" data-act="c3scForma" data-v="${k}">${ic} ${n}</button>`).join("")}</div>` : ""}
    ${curvo ? (x.pl > 0 ? `<p class="small muted">${x.forma === "quarto" ? t(`Raggio del gradino più basso: ${cm_(x.R)} cm (il pianerottolo più i gradini).`, `Radius of the lowest step: ${cm_(x.R)} cm (the landing plus the steps).`) : t(`Diametro del gradino più basso: ${cm_(x.bw)} cm (il pianerottolo più i gradini).`, `Diameter of the lowest step: ${cm_(x.bw)} cm (the landing plus the steps).`)}</p>`
      : num("w", x.w, x.forma === "quarto" ? t("Raggio del gradino più basso", "Radius of the lowest step") : t("Diametro del gradino più basso", "Diameter of the lowest step"), .4, 8))
    : x.tipo === "chiocciola" ? num("r", x.r, t("Raggio", "Radius"), .5, 2) : num("w", x.w, x.pezzi ? t("Larghezza delle rampe", "Flight width") : x.tipo === "botola" ? t("Larghezza della botola", "Hatch width") : t("Larghezza", "Width"), .5, x.tipo === "botola" ? 1.5 : 3)}
    ${x.tipo === "botola" ? num("l", x.l, t("Lunghezza della botola", "Hatch length"), .6, 2.5) : ""}
    ${x.tipo !== "botola" ? nGr : ""}${!grd && Number.isFinite(+sc.n) ? `<button class="btn sm" data-act="c3scNauto">↺ ${t("Gradini calcolati dall'altezza", "Steps worked out from the height")}</button>` : ""}
    ${grd ? `${num("alz", x.alz, t("Alzata (altezza di un gradino)", "Rise (height of one step)"), 5, 30, .01)}${num("ped", x.ped, t("Pedata (profondità)", "Tread (depth)"), 15, 100, .01)}
      ${terraScala(sc)}
      <div class="c3lbl">${t("In cima", "At the top")}</div><div class="seg c3seg2"><button class="${x.pl > 0 ? "" : "act"}" data-act="c3scPl" data-v="0">${t("Solo gradini", "Steps only")}</button><button class="${x.pl > 0 ? "act" : ""}" data-act="c3scPl" data-v="1">▭ ${t("Pianerottolo", "Landing")}</button></div>
      ${x.pl > 0 ? num("pl", x.pl, curvo ? t("Raggio del pianerottolo", "Landing radius") : t("Profondità del pianerottolo", "Landing depth"), 30, 800) : ""}` : ""}
    ${["dritta", "elle", "u"].includes(x.tipo) ? num("l", x.l, x.tipo === "dritta" ? t("Lunghezza", "Length") : t("Prima rampa", "First flight"), .5, 12) : ""}
    ${["elle", "u"].includes(x.tipo) ? num("l2", x.l2, t("Seconda rampa", "Second flight"), .3, 10) : ""}
    ${x.pezzi && x.pezzi.some(z => z.g?.startsWith("u_")) ? num("gap", x.gap, t("Spazio tra le rampe", "Gap between flights"), 0, 1.5) : ""}
    ${["elle", "u", "chiocciola"].includes(x.tipo) ? `<div class="seg c3seg2">${[[1, x.tipo === "elle" ? t("Gira a destra", "Turns right") : x.tipo === "u" ? t("Torna a destra", "Comes back on the right") : t("Sale in senso orario", "Goes up clockwise")], [-1, x.tipo === "elle" ? t("Gira a sinistra", "Turns left") : x.tipo === "u" ? t("Torna a sinistra", "Comes back on the left") : t("Antiorario", "Anticlockwise")]].map(([k, n]) => `<button class="${x.verso === k ? "act" : ""}" data-act="c3scVerso" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
    ${x.tipo === "composta" ? pezziScala(x) : ""}
    <div class="c3lbl">${x.tipo === "botola" ? t("Scaletta", "Ladder") : t("Gradini", "Treads")}</div>
    <div class="seg c3seg2">${(x.tipo === "botola" ? MAT_SCALA().filter(([k]) => ["legno", "metallo"].includes(k)) : MAT_SCALA()).map(([k, n]) => `<button class="${matScala(sc, x.tipo) === k ? "act" : ""}" data-act="c3scMat" data-v="${k}">${n}</button>`).join("")}</div>
    ${x.tipo === "botola" ? "" : pannelloRg(sc, x, su)}
    ${x.tipo === "botola" ? `<div class="c3num"><b>${x.n - 1}</b><span>${t("pioli", "rungs")}</span><b>${fnum(x.run, 2)} m</b><span>${t("di spazio davanti", "of room in front")}</span></div>
      <p class="small muted">${t("La scaletta retrattile scende dal lato dietro della botola: davanti serve spazio libero per aprirla e salire.", "The folding ladder comes down from the back edge of the hatch: you need free room in front to open it and climb.")}</p>`
    : `<div class="c3num"><b>${x.n}</b><span>${t("gradini", "steps")}</span><b>${fnum(F.alzata * 100, 1)} cm</b><span>${t("alzata", "rise")}</span><b>${fnum(F.pedata * 100, 0)} cm</b><span>${t("pedata", "tread")}</span></div>`}
    <p class="small muted">${grd ? t(`Salgono di ${fnum(x.h * 100, 0)} cm in tutto${x.pl > 0 ? ", poi il pianerottolo" : ""}. Non arrivano al piano di sopra: un dislivello in casa, l'ingresso, una pedana.`, `They rise ${fnum(x.h * 100, 0)} cm in all${x.pl > 0 ? ", then the landing" : ""}. They don't reach the floor above: a step inside the home, the entrance, a platform.`) : su ? t(`Sale a «${esc(nomePiano(su))}»: ${fnum(h, 2)} m.`, `Goes up to «${esc(nomePiano(su))}»: ${fnum(h, 2)} m.`) : t(`Sale fino al soffitto: ${fnum(h, 2)} m.`, `Goes up to the ceiling: ${fnum(h, 2)} m.`)} ${t("L'altezza da salire viene dai piani (⚙️).", "The height to climb comes from the floors (⚙️).")}</p>
    ${co.ok ? "" : `<p class="small c3warn">⚠️ ${esc(co.msg)}</p>`}
    ${buco ? "" : `<p class="small c3warn">⚠️ ${t(`Al piano «${esc(nomePiano(su))}» la scala non cade dentro una sola stanza: disegna lì una stanza che la contenga tutta (il corridoio, il disimpegno…), così si apre il buco nel pavimento.`, `On «${esc(nomePiano(su))}» the stairs don't fall inside a single room: draw a room there that contains them completely (the corridor, the landing…), so the floor opens.`)}</p>`}
    <div class="row c3rw"><button class="btn sm" data-act="c3scGira">↻ 90°</button><button class="btn sm bad c3del" data-act="c3elimina">🗑 ${t("Elimina", "Delete")}</button></div>`;
}
/* 0.8.28.2: casa rialzata: i gradini partono da terra (l'alzata la dà il rialzo) o dal pavimento */
function terraScala(sc) {
  const r = rialzo(); if (!r || (quote().get(E.f) ?? 0) !== 0) return "";
  const on = daTerraScala(sc, piano(E.f));
  return `<div class="c3lbl">${t(`Partono (la casa è rialzata di ${fnum(r * 100, 0)} cm)`, `They start (the house is raised by ${fnum(r * 100, 0)} cm)`)}</div>
    <div class="seg c3seg2"><button class="${on ? "act" : ""}" data-act="c3scTerra" data-v="1">${t("Da terra", "From the ground")}</button><button class="${on ? "" : "act"}" data-act="c3scTerra" data-v="0">${t("Dal pavimento", "From the floor")}</button></div>
    ${on ? `<p class="small muted">${t("Arrivano al pavimento della casa: l'alzata viene dal rialzo diviso i gradini.", "They reach the home's floor: the rise is the raise divided by the steps.")}</p>` : ""}`;
}
ACT.c3scTerra = el => modScala(sc => { const v = el.dataset.v === "1"; if (daTerraScala(sc, piano(E.f)) === v && sc.terra === v) return false; sc.terra = v; });
/* 0.8.28.2: la ringhiera della scala (lato, tipo, colore) e quella intorno al buco al piano di sopra */
function pannelloRg(sc, x, su) {
  const R = ringDi(sc), seg = (k, L, cur) => `<div class="seg c3seg2">${L.map(([v, n]) => `<button class="${String(cur) === String(v) ? "act" : ""}" data-act="c3scRg" data-k="${k}" data-v="${v}">${n}</button>`).join("")}</div>`;
  const spira = x.tipo === "chiocciola", sopra = saleSu(sc) && !!su, on = R.l !== "no";
  return `<div class="c3lbl">${spira ? t("Corrimano a elica", "Spiral handrail") : t("Ringhiera della scala", "Stair railing")}</div>
    ${spira ? seg("l", [["due", t("Sì", "Yes")], ["no", t("No", "No")]], on ? "due" : "no") : `${seg("l", RG_LATI(), R.l)}${on ? seg("t", RG_TIPI(), R.t) : ""}`}
    ${on || (sopra && R.buco) ? seg("c", RG_COL(), R.c) : ""}
    ${sopra ? `<div class="c3lbl">${t("Ringhiera intorno al buco, al piano di sopra", "Railing around the opening, upstairs")}</div>${seg("buco", [["1", t("Sì", "Yes")], ["0", t("No", "No")]], R.buco ? "1" : "0")}` : ""}
    <p class="small muted">${spira ? t("Il corrimano segue la chiocciola.", "The handrail follows the spiral.") : t("Sinistra e destra guardando chi sale. Lungo un muro la ringhiera non si mette.", "Left and right as seen by someone going up. No railing along a wall.")}${sopra ? " " + t("Il buco ha lo stesso tipo e colore (con «solo corrimano», le bacchette).", "The opening gets the same type and colour (balusters with «handrail only»).") : ""}</p>`;
}
ACT.c3scRg = el => modScala(sc => {
  const k = el.dataset.k, v = k === "buco" ? el.dataset.v === "1" : el.dataset.v; if (ringDi(sc)[k] === v) return false;
  sc.rg = { ...(sc.rg && typeof sc.rg === "object" ? sc.rg : {}), [k]: v };
});
/* 0.8.28.2: la forma dei gradini; passando a una forma curva la misura parte da una grandezza che ci sta */
ACT.c3scForma = el => modScala(sc => {
  const v = el.dataset.v, x = misureScala(sc, salita(E.f)); if (x.forma === v) return false;
  const giro = Math.round(((x.n - 1) * x.ped + .45) * 20) / 20;
  if (v === "mezzaluna") sc.w = Math.min(8, Math.max(x.forma === "quarto" ? x.w * 2 : x.w, 2 * giro)); else if (v === "quarto") sc.w = Math.min(8, Math.max(x.forma === "mezzaluna" ? x.w / 2 : .6, giro));
  if (v === "dritti") delete sc.forma; else sc.forma = v;
});
ACT.c3scTipo = el => modScala(sc => {
  const v = el.dataset.v; if (sc.tipo === v) return false;
  /* «Su misura» parte dalla forma che c'era (una U diventa rampa, pianerottolo, rampa), così si ritocca invece di ricominciare */
  if (v === "composta") { const x = misureScala(sc, salita(E.f));
    sc.pezzi = x.pezzi ? x.pezzi.map(z => ({ ...z })) : x.tipo === "elle" ? [{ t: "r", l: x.l }, { t: "p", l: x.w, g: x.verso > 0 ? "destra" : "sinistra" }, { t: "r", l: x.l2 }] : x.tipo === "dritta" ? [{ t: "r", l: x.l }] : undefined;
    if (!sc.pezzi) delete sc.pezzi; sc.tipo = v; delete sc.l; delete sc.l2; delete sc.r; return; }
  if (sc.tipo === "gradini" || v === "gradini") for (const k of ["n", "alz", "ped", "pl", "forma"]) delete sc[k];
  sc.tipo = v; delete sc.l; delete sc.l2; delete sc.w; delete sc.r; delete sc.pezzi; });
/* il numero di gradini scelto a mano (per i «gradini» da 1 a 20, per le scale da 2 a 40; «auto» = dall'altezza) */
const modN = v => modScala(sc => { const x = misureScala(sc, salita(E.f)), g = x.tipo === "gradini", n = Math.round(cl(v, g ? 1 : 2, g ? 20 : 40)); if (n === x.n && Number.isFinite(+sc.n)) return false; sc.n = n; });
ACT.c3scN = el => { const sc = E.sel?.tipo === "scala" ? scaleDi(piano(E.f)).find(o => o.id === E.sel.id) : null; if (sc) modN(misureScala(sc, salita(E.f)).n + +el.dataset.d); };
CHG.c3scNV = el => { const v = parseInt(el.value, 10); if (!Number.isFinite(v)) return ridisegna(); modN(v); };
ACT.c3scNauto = () => modScala(sc => { if (!Number.isFinite(+sc.n)) return false; delete sc.n; });
ACT.c3scPl = el => modScala(sc => { const on = el.dataset.v === "1", x = misureScala(sc, salita(E.f)); if (on === x.pl > 0) return false; sc.pl = on ? Math.max(.8, x.w) : 0; });
/* ✎ scala su misura: i pezzi dal basso, uno dopo l'altro */
function pezziScala(x) {
  const P = x.pezzi, nR = P.filter(z => z.t === "r").length;
  const riga = (z, i) => {
    const via = P.length > 1 && !(z.t === "r" && nR === 1) ? `<button class="x c3pzx" data-act="c3scPzVia" data-i="${i}" aria-label="${t("Togli", "Remove")}">×</button>` : "";
    const misura = `<div class="c3nr"><span>${t("Lungo", "Long")}</span><button data-act="c3scPzNum" data-i="${i}" data-d="-0.05" aria-label="−">−</button><input inputmode="decimal" data-chg="c3scPzV" data-i="${i}" value="${fnum(z.l * 100, 0)}"><small>cm</small><button data-act="c3scPzNum" data-i="${i}" data-d="0.05" aria-label="+">＋</button></div>`;
    return `<div class="c3pz"><div class="c3pzh"><b>${i + 1}. ${z.t === "r" ? "🪜 " + t("Rampa", "Flight") : "▭ " + t("Pianerottolo", "Landing")}</b>${via}</div>${misura}
      ${z.t === "p" ? `<div class="c3lbl">${t("Poi si va", "Then go")}</div><div class="c3chips">${GIRI().map(([k, ic, n]) => `<button class="${z.g === k ? "pro" : ""}" data-act="c3scPzGira" data-i="${i}" data-v="${k}" aria-pressed="${z.g === k}">${ic} ${n}</button>`).join("")}</div>` : ""}</div>`;
  };
  return `<div class="c3lbl">${t("I pezzi, dal basso", "The pieces, from the bottom")}</div>${P.map(riga).join("")}
    ${P.length < 8 ? `<div class="row c3rw"><button class="btn sm" data-act="c3scPzAgg" data-v="r">＋ 🪜 ${t("Rampa", "Flight")}</button><button class="btn sm" data-act="c3scPzAgg" data-v="p">＋ ▭ ${t("Pianerottolo", "Landing")}</button></div>` : ""}
    <p class="small muted">${t("I gradini si dividono da soli tra le rampe secondo la loro lunghezza; ogni pianerottolo è un gradino.", "Steps are shared out among the flights by their length; each landing counts as one step.")}</p>`;
}
const modPezzi = fn => modScala(sc => { const x = misureScala(sc, salita(E.f)); if (!x.pezzi) return false; const P = x.pezzi.map(z => ({ ...z })); if (fn(P, x) === false) return false; sc.pezzi = P; });
ACT.c3scPzAgg = el => modPezzi((P, x) => { if (P.length >= 8) return false; P.push(el.dataset.v === "r" ? { t: "r", l: 1.5 } : { t: "p", l: x.w, g: "dritto" }); });
ACT.c3scPzVia = el => modPezzi(P => { const i = +el.dataset.i; if (P.length <= 1 || (P[i]?.t === "r" && P.filter(z => z.t === "r").length <= 1)) return false; P.splice(i, 1); });
ACT.c3scPzNum = el => modPezzi(P => { const z = P[+el.dataset.i]; if (!z) return false; z.l = Math.round(cl(z.l + +el.dataset.d, .3, z.t === "r" ? 12 : 6) * 100) / 100; });
CHG.c3scPzV = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v)) return ridisegna();
  modPezzi(P => { const z = P[+el.dataset.i]; if (!z) return false; z.l = Math.round(cl(v / 100, .3, z.t === "r" ? 12 : 6) * 100) / 100; }); };
ACT.c3scPzGira = el => modPezzi(P => { const z = P[+el.dataset.i]; if (!z || z.t !== "p" || z.g === el.dataset.v) return false; z.g = el.dataset.v; });
ACT.c3scVerso = el => modScala(sc => { const v = +el.dataset.v; if ((sc.verso ?? 1) === v) return false; sc.verso = v; });
ACT.c3scMat = el => modScala(sc => { sc.mat = el.dataset.v; });
ACT.c3scGira = () => modScala(sc => { sc.a = normAng((+sc.a || 0) + 90); });
const LIM_SC = { w: [.4, 8], l: [.5, 12], l2: [.3, 10], r: [.5, 2], gap: [0, 1.5], alz: [.05, .3], ped: [.15, 1], pl: [.3, 8] };
ACT.c3scNum = el => modScala(sc => { const k = el.dataset.k, x = misureScala(sc, salita(E.f)); sc[k] = Math.round(cl((x[k] ?? 0) + +el.dataset.d, ...LIM_SC[k]) * 100) / 100; });
CHG.c3scNumV = el => { const v = parseFloat(String(el.value).replace(",", ".")), k = el.dataset.k; if (!Number.isFinite(v) || !LIM_SC[k]) return ridisegna();
  modScala(sc => { sc[k] = Math.round(cl(v / 100, ...LIM_SC[k]) * 100) / 100; }); };

/* qui si possono posare i mobili trascinati dal pannello (in ✏️ Modifica) */
const punto2d = (x, y) => { const r = E.el.querySelector(".c3tela").getBoundingClientRect(); return aMondo(x - r.left, y - r.top); };
POSA.add({
  attivo: () => !!E.el?.isConnected && E.modifica && UI.page === "casa3d",
  tela: () => E.el?.querySelector(".c3tela"),
  punto: punto2d,
  f: () => E.f,
  /* il centro della vista; se lì non c'è una stanza, la stanza più vicina */
  centro: () => {
    const p = aMondo(E.W / 2, E.H / 2), P = piano(E.f); if (stanzaIn(P, p) || !P.stanze.length) return p;
    return P.stanze.filter(s => s.pts?.length >= 3).map(s => G.puntoEtichetta(s.pts)).sort((a, b) => G.dist(a, p) - G.dist(b, p))[0] || p;
  },
  sopra: (k, x, y) => {
    if (!k) { if (E.fantasma) { E.fantasma = null; ridisegna(); } return; }
    const p = punto2d(x, y), r = appoggia({ id: "_f", k, x: p[0], y: p[1], a: 0 }, piano(E.f), cfg(), { libero: true, muri: conti().muri });
    E.fantasma = { id: "_f", k, x: r.x, y: r.y, a: r.a }; ridisegna();
  },
});

/* ---------- la lente sopra il dito (telefono e tablet) ---------- */
function lente() {
  const el = E.el.querySelector(".c3lente"); const s = E.lente;
  if (!s || !E.modifica) { if (el.classList.contains("on")) { el.classList.remove("on"); el.innerHTML = ""; } return; }
  const D_ = 116, z = 2.4, sopra = s.y > D_ + 40;
  el.classList.add("on"); el.style.left = cl(s.x - D_ / 2, 4, E.W - D_ - 4) + "px"; el.style.top = (sopra ? s.y - D_ - 34 : s.y + 34) + "px";
  el.setAttribute("viewBox", `0 0 ${D_} ${D_}`); el.setAttribute("width", D_); el.setAttribute("height", D_);
  const tx = D_ / 2 - s.x * z, ty = D_ / 2 - s.y * z;
  el.innerHTML = `<defs><clipPath id="c3lc"><circle cx="${D_ / 2}" cy="${D_ / 2}" r="${D_ / 2 - 2}"/></clipPath></defs><g clip-path="url(#c3lc)"><rect width="${D_}" height="${D_}" class="c3lf"/>
    <g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${z})">${E.svg.querySelector(".c3gimg").outerHTML}${E.svg.querySelector(".c3g").outerHTML}</g></g>
    <circle cx="${D_ / 2}" cy="${D_ / 2}" r="${D_ / 2 - 2}" class="c3lb2"/><path d="M${D_ / 2 - 10} ${D_ / 2}H${D_ / 2 + 10}M${D_ / 2} ${D_ / 2 - 10}V${D_ / 2 + 10}" class="c3lx"/>`;
}

/* ---------- tastiera (PC) ---------- */
document.addEventListener("keydown", e => {
  if (UI.page !== "casa3d" || !E.modifica || !E.el?.isConnected || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.getElementById("sheet")?.classList.contains("open")) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (E.tool === "mobili" && A.sel && tastoMobile(e, k, mod)) return;
  if (E.tool === "scalini" && E.sel?.tipo === "scala" && tastoScala(e, k, mod)) return;
  if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); ACT.c3annulla(); }
  else if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); ACT.c3ripeti(); }
  else if ((k === "delete" || k === "backspace") && E.sel) { e.preventDefault(); elimina(E.sel); }
  else if (k === "escape") { if (E.bozza) { E.bozza = null; } else { E.sel = null; PL.modo = null; } ridisegna(); }
  else if (k === "enter" && E.bozza?.tipo === "libera") { e.preventDefault(); chiudiLibera(); }
});
/* pressione lunga su una luce della pianta: i dettagli di Home Assistant */
let lp = null, mangia = 0;
document.addEventListener("pointerdown", e => { const el = e.target.closest?.("[data-c3lp]"); if (!el) return; clearTimeout(lp?.t);
  lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { lp = null; mangia = Date.now(); try { navigator.vibrate?.(12); } catch {} moreInfo(el.dataset.c3lp); }, 520) }; }, true);
document.addEventListener("pointermove", e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 9) { clearTimeout(lp.t); lp = null; } }, true);
for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { if (lp) { clearTimeout(lp.t); lp = null; } }, true);
window.addEventListener("click", e => { if (Date.now() - mangia < 600 && e.target.closest?.("[data-c3lp]")) { mangia = 0; e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener("contextmenu", e => { const el = e.target.closest?.("[data-c3lp]"); if (el) { e.preventDefault(); mangia = Date.now(); moreInfo(el.dataset.c3lp); } }, true);

/** da metri a pixel della tela (lo usano anche le prove in tools/mock/casa3d.mjs) */
export { aSchermo };
