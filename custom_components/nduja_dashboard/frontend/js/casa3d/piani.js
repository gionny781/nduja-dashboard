/* 'Nduja Dashboard — 🧪 Casa 3D (parte 4): i piani della casa, uno sopra l'altro (solo conti, niente three.js).
   - L'ordine è quello dei piani di Home Assistant (FLOORS, dal livello più basso); «_» se Home Assistant non ha piani.
     Un piano tolto da Home Assistant ma con un disegno resta in fondo all'elenco (il disegno non si perde).
   - Ogni piano ha la sua altezza (dal pavimento al soffitto): piani[f].alt, altrimenti quella di tutta la casa (cfg.alt).
     Tra un piano e quello sopra c'è il solaio (cfg.solaio, 30 cm di partenza): pavimento + soletta.
   - La quota del pavimento di ogni piano: il primo piano a livello 0 (o il più basso, se sono tutti sotto terra) sta a 0 m,
     quelli sopra salgono di altezza + solaio, quelli sotto (cantina, taverna) scendono. */
import { FLOORS, t } from "../core.js";
import { D, piano, pianoVuoto, cfg } from "./dati.js";

export const SOLAIO0 = .3;
/** i piani in ordine, dal basso */
export function elenco() {
  const F = Object.keys(FLOORS).sort((a, b) => (FLOORS[a].level ?? 0) - (FLOORS[b].level ?? 0));
  const L = F.length ? F : ["_"];
  for (const k of Object.keys(D.dati?.piani || {})) if (!L.includes(k) && !pianoVuoto(k)) L.push(k);   // un piano tolto da Home Assistant: il disegno resta
  return L;
}
export const nome = f => FLOORS[f]?.name || (f === "_" ? t("Casa", "Home") : t("Piano tolto", "Removed floor"));
/** l'altezza del piano (pavimento → soffitto) */
export function altezza(f) { const a = +D.dati?.piani?.[f]?.alt; return a >= 1.8 && a <= 8 ? a : +cfg().alt || 2.7; }
export const solaio = () => { const s = +cfg().solaio; return s >= 0 && s <= 1.5 ? s : SOLAIO0; };
/** i piani veri (quelli di Home Assistant), senza quelli tolti: le scale salgono solo tra questi */
const veri = () => elenco().filter(f => f === "_" || FLOORS[f]);
/** la quota del pavimento di ogni piano: Map(f → metri) */
export function quote() {
  const L = veri(), q = new Map(); if (!L.length) return q;
  let b = L.findIndex(f => (FLOORS[f]?.level ?? 0) >= 0); if (b < 0) b = L.length - 1;
  q.set(L[b], 0);
  /* un piano di Home Assistant ancora da disegnare non occupa posto: niente buco tra i piani disegnati (0.8.20.10) */
  const alto = f => pianoVuoto(f) ? 0 : altezza(f) + solaio();
  for (let i = b + 1; i < L.length; i++) q.set(L[i], q.get(L[i - 1]) + alto(L[i - 1]));
  for (let i = b - 1; i >= 0; i--) q.set(L[i], q.get(L[i + 1]) - alto(L[i]));
  for (const f of elenco()) if (!q.has(f)) q.set(f, 0);
  return q;
}
export const quota = f => quote().get(f) ?? 0;
/** il piano subito sopra / sotto (tra quelli di Home Assistant), o null */
const pieni = f => veri().filter(x => x === f || !pianoVuoto(x));   // i piani ancora da disegnare si saltano (tranne f stesso)
export function sopra(f) { const L = pieni(f), i = L.indexOf(f); return i >= 0 && i + 1 < L.length ? L[i + 1] : null; }
export function sotto(f) { const L = pieni(f), i = L.indexOf(f); return i > 0 ? L[i - 1] : null; }
/** quanto sale una scala che parte dal piano f: fino al pavimento del piano sopra, altrimenti fino al soffitto (sottotetto) */
export function salita(f) { const s = sopra(f); return s ? quota(s) - quota(f) : altezza(f) + solaio(); }
/** i piani con qualcosa disegnato (per la vista «Tutti i piani») */
export const disegnati = () => elenco().filter(f => !pianoVuoto(f));
