/* 'Nduja Dashboard — 🧪 Casa 3D: i dati del disegno, salvati in Home Assistant (casa3d.py) e uguali su tutti i dispositivi.
   Forma dei dati (misure in metri):
     { v: 1,
       cfg: { muroEst: .30, muroInt: .10, alt: 2.70 },                    ← spessori dei muri e altezza del piano (⚙️ della pagina)
       piani: { <piano>: {                                                 ← <piano> = il piano di Home Assistant, «_» se non ci sono piani
         img: { file, w, h, x, y, s, rot, crop: [x0,y0,x1,y1] | null,      ← planimetria: centro (x, y) in metri, s = metri per pixel,
                con, lum, gr, op, vedi, scala: { a:[px,py], b:[px,py], m } }  rotazione in gradi, ritaglio in pixel, contrasto, luminosità,
                                                                             bianco e nero, trasparenza; la scala segnata sull'immagine
         stanze: [{ id, nome, area, pav, pts: [[x,y]…] }],                 ← lungo la mezzeria dei muri
         muri: [{ id, a:[x,y], b:[x,y], est }],                            ← muri disegnati a mano (gli altri vengono dalle stanze)
         aperture: [{ id, tipo:"porta"|"finestra"|"portafinestra", x, y, w, verso, cern, h, dav, ent, tap }],   ← tap = tapparella collegata (3D)
         luci: { <entity_id>: { p:[x,y], no } },                            ← 3D (0.8.18): dove sta ogni luce, no = icona nascosta
         disp: { <entity_id>: { p:[x,y], h } },                             ← 0.8.20.10: clima, sensori, prese… messi dove stanno (icone.js)
         mobili: [{ id, k, x, y, a, w, d, h, q, mat, ent }],                ← 3D (0.8.19): i mobili (vedi arreda.js e catalogo.js)
         scale: [{ id, tipo, x, y, a, w, l, l2, r, verso, mat }],           ← 0.8.20: le scale che partono da qui e salgono al piano sopra (scale.js)
         alt,                                                               ← 0.8.20: altezza di questo piano, se diversa da cfg.alt (piani.js)
         mansarda: { min },                                                 ← 0.8.20.3: sottotetto, soffitto inclinato come il tetto (falde.js)
                                                                             (0.8.21.1: ogni stanza può avere soff = soffitto piano a quell'altezza)
         lucernari: [{ id, x, y, w, l, a, ent }] } } }                     ← 0.8.20.3: finestre nel tetto (lucernari.js)
   Ogni stanza può avere ico: { p:[x,y], no:["temp",…] } = dove stanno le sue icone nel 3D e quali sono nascoste (icone.js).
   0.8.20: una stanza può essere all'aperto: fuori = "terrazzo" (balcone, terrazzo, loggia: parapetto sui lati liberi, par = "ringhiera" |
   "muretto" | "vetro" | "no") o "giardino" (niente muri). I muri verso una stanza all'aperto sono muri esterni (geometria.js).
   0.8.28.3: aperture anche tipo "garage" (stile sezionale | serranda | basculante) e "cancello" (stile battente | scorrevole) o "pedonale", con col (bianco |
   marrone | verde | beige | zinco | nero), ent (sensore o cover), cmd (relè, pulsante, script, serratura o cover che apre), chi ("admin" = solo amministratori),
   chiudi (secondi: senza sensore si richiude); i muri a mano possono avere sopra = "ringhiera" | "grata" | "siepe" (sh altezza, sc colore) e fin = "pietra" | "mattoni".
   cfg.tetto = { tipo, pend, col, falde: [{ lato, a, b, gronda, pend, punto: { d, h }, no }], colmo } (0.8.21.1: le falde una per una, falde.js).
   cfg.nord = dove punta il nord nella pianta, in gradi (0 = in alto): serve per il sole del 3D.
   cfg.solaio = spessore tra un piano e l'altro (0.8.20, piani.js); cfg.terreno = "no" | "prato" | "cortile": il terreno intorno alla casa nel 3D.
   cfg.rialzo = di quanto la casa sta sopra il terreno, in metri (0.8.25, 0–2; piani.js), cfg.zoccolo = "intonaco" | "pietra" | "mattoni": lo zoccolo sotto la casa.
   Ogni cambiamento è un passo: «Annulla» e «Ripeti» tornano indietro e avanti, e il disegno si salva da solo poco dopo.
   Se un altro dispositivo salva nel frattempo, Home Assistant rifiuta («conflict»): rileggo e avviso. */
import { ws, conn, t, toast, render, tokenHA } from "../core.js";

export const CFG0 = { muroEst: .3, muroInt: .1, alt: 2.7, nord: 0, solaio: .3, terreno: "no" };
/** 0.8.36: cambia quando la casa è stata ridimensionata o spostata tutta insieme: le viste salvate (2D e 3D) ripartono dalla casa intera */
export const VISTA = { gen: 0 };
export const D = { dati: null, rev: 0, caricato: false, errore: null, stato: "ok", modificato: 0 };   // stato: ok | salvo | errore
const PRIMA = [], DOPO = [], MAX = 80;
let attesa = null, inVolo = false, ancora = false, sub = null;
const ascolta = new Set();
/** chi vuole sapere quando i dati cambiano (l'editor ridisegna) */
export const suCambio = f => { ascolta.add(f); return () => ascolta.delete(f); };
/* tutto = false mentre si trascina: ridisegna solo la pianta, non la pagina intera */
const avvisa = (tutto = true) => { ascolta.forEach(f => { try { f(); } catch (e) { console.error(e); } }); if (tutto) render(); };

export const vuoti = () => ({ v: 1, cfg: { ...CFG0 }, piani: {} });
const sistema = d => { const x = d && typeof d === "object" && !Array.isArray(d) ? d : {}; return { v: 1, ...x, cfg: { ...CFG0, ...(x.cfg || {}) }, piani: x.piani && typeof x.piani === "object" ? x.piani : {} }; };
export const cfg = () => D.dati?.cfg || CFG0;
/** il tetto della vista «🏠 Completa» (0.8.20.1): cfg.tetto = { tipo: padiglione | due_falde | piano, pend (%), col: coppi | ardesia } */
export const TETTO0 = { tipo: "padiglione", pend: 30, col: "coppi" };
/* 0.8.21.1: falde una per una (cfg.tetto.falde, falde.js) e colmo tagliato (cfg.tetto.colmo, metri): passano così come sono */
export const tettoDi = c => { const x = { ...TETTO0, ...(c?.tetto || {}) };
  return { tipo: ["padiglione", "due_falde", "piano"].includes(x.tipo) ? x.tipo : TETTO0.tipo, pend: Math.max(5, Math.min(100, Math.round(+x.pend) || TETTO0.pend)), col: x.col === "ardesia" ? "ardesia" : "coppi",
    ...(Array.isArray(x.falde) ? { falde: x.falde.filter(f => f && typeof f === "object") } : {}), ...(+x.colmo >= .3 && +x.colmo <= 12 ? { colmo: +x.colmo } : {}), ...(x.sporto !== "" && x.sporto != null && +x.sporto >= 0 && +x.sporto <= 2.5 ? { sporto: +x.sporto } : {}) }; };
/** il disegno di un piano (sempre con le tre liste) */
export function piano(f) {
  const P = D.dati?.piani?.[f] || {};
  return { img: P.img || null, stanze: Array.isArray(P.stanze) ? P.stanze : [], muri: Array.isArray(P.muri) ? P.muri : [], aperture: Array.isArray(P.aperture) ? P.aperture : [],
    luci: P.luci && typeof P.luci === "object" && !Array.isArray(P.luci) ? P.luci : {}, mobili: Array.isArray(P.mobili) ? P.mobili : [], scale: Array.isArray(P.scale) ? P.scale : [], alt: P.alt,
    disp: P.disp && typeof P.disp === "object" && !Array.isArray(P.disp) ? P.disp : {},
    mansarda: P.mansarda && typeof P.mansarda === "object" ? P.mansarda : null, lucernari: Array.isArray(P.lucernari) ? P.lucernari.filter(l => l && Number.isFinite(+l.x) && Number.isFinite(+l.y)) : [] };
}
export const pianoVuoto = f => { const P = piano(f); return !P.img && !P.stanze.length && !P.muri.length && !P.aperture.length && !P.mobili.length && !P.scale.length && !P.lucernari.length; };
export const nuovoId = () => Math.random().toString(36).slice(2, 9);

/** legge il disegno da Home Assistant (una volta; poi lo tengono aggiornato gli avvisi) */
export async function carica(forza) {
  if (D.caricato && !forza) return;
  try {
    const r = await ws({ type: "nduja_dashboard/casa3d_get" });
    D.dati = sistema(r?.dati); D.rev = r?.rev || 0; D.caricato = true; D.errore = null;
  } catch (e) { D.errore = e; D.caricato = true; D.dati = D.dati || vuoti(); }
  if (!sub && conn?.subscribeMessage) {
    sub = conn.subscribeMessage(ev => { if (ev?.rev > D.rev && !attesa && !inVolo) carica(true); }, { type: "nduja_dashboard/casa3d_subscribe" }).catch(() => null);
  }
  avvisa();
}

/** un cambiamento: fn(copia dei dati) la modifica; diventa un passo di «Annulla» e si salva poco dopo */
export function muta(fn) {
  const prima = JSON.stringify(D.dati), d = JSON.parse(prima);
  if (fn(d) === false) return false;
  const dopo = JSON.stringify(d); if (dopo === prima) return false;
  PRIMA.push(prima); if (PRIMA.length > MAX) PRIMA.shift(); DOPO.length = 0;
  D.dati = d; salvaPresto(); avvisa(); return true;
}
/** per i trascinamenti: cambio i dati senza fare un passo (lo fa passo() alla fine, con la copia presa all'inizio) */
export function provvisorio(fn) { const d = JSON.parse(JSON.stringify(D.dati)); fn(d); D.dati = d; avvisa(false); }
export const istantanea = () => JSON.stringify(D.dati);
export function passo(primaJSON) {
  if (primaJSON === JSON.stringify(D.dati)) return false;
  PRIMA.push(primaJSON); if (PRIMA.length > MAX) PRIMA.shift(); DOPO.length = 0; salvaPresto(); avvisa(); return true;
}
/** rimette i dati presi con istantanea() senza fare un passo (trascinamento annullato) */
export function rimetti(primaJSON) { D.dati = JSON.parse(primaJSON); avvisa(); }
export const puoAnnullare = () => PRIMA.length > 0;
export const puoRipetere = () => DOPO.length > 0;
export function annulla() { if (!PRIMA.length) return false; DOPO.push(JSON.stringify(D.dati)); D.dati = JSON.parse(PRIMA.pop()); salvaPresto(); avvisa(); return true; }
export function ripeti() { if (!DOPO.length) return false; PRIMA.push(JSON.stringify(D.dati)); D.dati = JSON.parse(DOPO.pop()); salvaPresto(); avvisa(); return true; }

function salvaPresto() { D.modificato = Date.now(); D.stato = "salvo"; clearTimeout(attesa); attesa = setTimeout(salva, 700); }
/** salva subito (uscendo dalla pagina o chiudendo la finestra) */
export function salvaOra() { if (attesa) { clearTimeout(attesa); salva(); } }
async function salva() {
  attesa = null;
  if (inVolo) { ancora = true; return; }
  inVolo = true; const dati = D.dati;
  try {
    const r = await ws({ type: "nduja_dashboard/casa3d_set", dati, rev: D.rev });
    D.rev = r?.rev ?? D.rev + 1; D.stato = "ok";
  } catch (e) {
    if (e?.code === "conflict") {
      D.stato = "ok"; PRIMA.length = 0; DOPO.length = 0;
      toast("🔄 " + t("Il disegno è stato cambiato da un altro dispositivo: ti mostro quello. L'ultima modifica fatta qui non è salvata.", "The drawing was changed on another device: showing that one. The last change made here isn't saved."), true);
      inVolo = false; ancora = false; return carica(true);
    }
    D.stato = "errore";
    toast(t("Disegno non salvato: ", "Drawing not saved: ") + (e?.message || e?.code || "?"), true, [t("Riprova", "Retry"), () => salvaPresto()]);
  }
  inVolo = false;
  if (ancora) { ancora = false; salva(); } else avvisa();
}
addEventListener("pagehide", () => salvaOra());
document.addEventListener("visibilitychange", () => { if (document.hidden) salvaOra(); });

/* ---------- planimetrie: si caricano e si leggono con l'accesso di Home Assistant (mai da /local) ---------- */
const URL_IMG = new Map();
export async function caricaFile(blob, f) {
  const r = await fetch("/api/nduja_dashboard/casa3d/planimetria?piano=" + encodeURIComponent(f.replace(/[^a-z0-9_]/gi, "_").toLowerCase().slice(0, 40) || "casa"),
    { method: "POST", headers: { Authorization: "Bearer " + await tokenHA(), "Content-Type": blob.type || "application/octet-stream" }, body: blob });
  if (!r.ok) {
    let m = ""; try { m = (await r.json()).message || ""; } catch {}
    throw new Error(r.status === 413 ? t("immagine troppo grande (al massimo 10 MB)", "image too big (10 MB max)") : r.status === 415 ? t("serve un'immagine JPG, PNG o WebP", "a JPG, PNG or WebP image is needed")
      : r.status === 404 ? t("riavvia Home Assistant per finire l'aggiornamento di 'Nduja", "restart Home Assistant to finish updating 'Nduja") : r.status + " " + m);
  }
  const j = await r.json(); URL_IMG.set(j.file, URL.createObjectURL(blob)); return j.file;
}
/** l'indirizzo (blob:) di una planimetria già caricata; null finché arriva, poi ridisegna */
export function urlFile(nome) {
  if (!nome) return null;
  if (URL_IMG.has(nome)) return URL_IMG.get(nome);
  URL_IMG.set(nome, null);
  (async () => {
    try {
      const r = await fetch("/api/nduja_dashboard/casa3d/file/" + encodeURIComponent(nome), { headers: { Authorization: "Bearer " + await tokenHA() } });
      if (!r.ok) throw new Error(r.status);
      URL_IMG.set(nome, URL.createObjectURL(await r.blob()));
    } catch (e) { console.warn("casa3d img", e); URL_IMG.set(nome, "x"); }
    avvisa();
  })();
  return null;
}
export const fileMancante = nome => URL_IMG.get(nome) === "x";
