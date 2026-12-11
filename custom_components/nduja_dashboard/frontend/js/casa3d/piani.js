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
/** casa rialzata da terra (0.8.25): di quanto il piano terra sta sopra il terreno, in metri (0 = a terra) */
export const rialzo = () => { const r = +cfg().rialzo; return r > 0 && r <= 2 ? Math.round(r * 100) / 100 : 0; };
/** un piano fatto solo di stanze «fuori: giardino» (il giardino come piano a sé): sta sul terreno */
/* un piano «di fuori»: almeno una stanza giardino e nessuna scala (0.8.29.2: il giardino col garage o la casetta) */
export const fuoriCasa = f => { const P = piano(f), S = P.stanze || []; return S.some(s => s.fuori === "giardino") && !(P.scale || []).length; };
export const soloGiardino = f => { const S = piano(f).stanze || []; return S.length > 0 && S.every(s => s.fuori === "giardino"); };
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
/** il livello di Home Assistant del piano (0 se non c'è) */
const liv = f => FLOORS[f]?.level ?? 0;
/** i piani di Home Assistant in gruppi per livello: due piani con lo stesso livello (la casa e il «Giardino», un'ala staccata) stanno alla stessa quota */
function gruppi() {
  const G = [];
  for (const f of veri()) { const g = G[G.length - 1]; if (g && f !== "_" && g[0] !== "_" && liv(g[0]) === liv(f)) g.push(f); else G.push([f]); }
  return G;
}
/** la quota del pavimento di ogni piano: Map(f → metri) */
export function quote() {
  const G = gruppi(), q = new Map(); if (!G.length) return q;
  let b = G.findIndex(g => liv(g[0]) >= 0); if (b < 0) b = G.length - 1;
  /* un piano ancora da disegnare non occupa posto (0.8.20.10); un livello è alto quanto il suo piano più alto (0.8.21) */
  const alto = g => Math.max(0, ...g.map(f => pianoVuoto(f) ? 0 : altezza(f) + solaio()));
  const qg = []; qg[b] = 0;
  for (let i = b + 1; i < G.length; i++) qg[i] = qg[i - 1] + alto(G[i - 1]);
  for (let i = b - 1; i >= 0; i--) qg[i] = qg[i + 1] - alto(G[i]);
  /* casa rialzata (0.8.25): allo stesso livello del piano terra, un piano fatto solo di giardino sta giù, sul terreno.
     0.8.29.2: anche un piano di fuori con dentro un garage o una casetta (stanze al chiuso ma niente scale): resta rialzata solo la casa,
     cioè il piano di quel livello con le scale e più stanze (migliore); prima il garage nel giardino faceva perdere il rialzo alla casa */
  const r = rialzo();
  G.forEach((g, i) => { const casa = i === b && r && g.length > 1 ? migliore(g.filter(f => !pianoVuoto(f))) : null;
    g.forEach(f => q.set(f, qg[i] - (casa && f !== casa && !pianoVuoto(f) && (soloGiardino(f) || fuoriCasa(f)) ? r : 0))); });
  for (const f of elenco()) if (!q.has(f)) q.set(f, 0);
  return q;
}
export const quota = f => quote().get(f) ?? 0;
/** il piano subito sopra / sotto (tra quelli di Home Assistant, a un livello diverso), o null.
    I piani ancora da disegnare si saltano (tranne f stesso); quelli allo stesso livello no: non si sale né si scende */
const pieni = f => veri().filter(x => x === f || !pianoVuoto(x));
/* allo stesso livello più piani (la casa e il giardino): vale quello con le scale e più stanze al chiuso */
const peso = x => { const P = piano(x); return P.scale.length * 1000 + P.stanze.filter(o => !o.fuori).length; };
const migliore = L => L.reduce((a, b) => peso(b) > peso(a) ? b : a, L[0]);
export function sopra(f) { const L = pieni(f); if (!L.includes(f)) return null; if (f === "_") return null;
  const su = L.filter(x => x !== "_" && liv(x) > liv(f)); if (!su.length) return null; const l = Math.min(...su.map(liv)); return migliore(su.filter(x => liv(x) === l)); }
export function sotto(f) { const L = pieni(f); if (!L.includes(f) || f === "_") return null;
  const giu = L.filter(x => x !== "_" && liv(x) < liv(f)); if (!giu.length) return null; const l = Math.max(...giu.map(liv)); return migliore(giu.filter(x => liv(x) === l)); }
/** quanto sale una scala che parte dal piano f: fino al pavimento del piano sopra, altrimenti fino al soffitto (sottotetto) */
export function salita(f) { const s = sopra(f); return s ? quota(s) - quota(f) : altezza(f) + solaio(); }
/** i piani con qualcosa disegnato (per la vista «Tutti i piani») */
export const disegnati = () => elenco().filter(f => !pianoVuoto(f));
