/* 'Nduja Dashboard — misure di schede e riquadri (0.8.12): ogni cosa che si vede si allarga, si stringe e si sposta da ✏️ Modifica.
   Schede delle pagine a schede (Home, Clima): LAYOUT.misure[pagina][scheda] = { w: 1|2|3 colonne, h: "c" compatta }.
   Riquadri dentro le pagine (termostati, prese, luci, tapparelle…): LAYOUT.riquadri[tipo][id] = "s" piccolo | "m" medio | "l" grande.
   Senza scelta vale la misura di partenza della scheda o del riquadro: chi non tocca niente trova la pagina com'era.
   Sul telefono le schede vanno su una colonna da sole; i riquadri medi diventano larghi quando non c'è posto per due. */
import { LAYOUT, UI, ACT, t, esc, toast, ordina } from "./core.js";
import { cambia } from "./edit.js";
import { TRASCINA, salvaOrdine } from "./trascina.js";

/* ---------- schede ---------- */
const W = () => ({ 1: t("Stretta", "Narrow"), 2: t("Media", "Medium"), 3: t("Larga", "Wide") });
/** la scelta salvata per una scheda ({} se non c'è) */
export const misuraDi = (p, k) => LAYOUT.misure?.[p]?.[k] || {};
/** larghezza di partenza, letta dalle classi della scheda (span2 = 2 colonne, span3 / spanall = tutta la riga) */
export function larghezzaDi(html) {
  const c = (String(html).match(/<section class="card([^"]*)"/) || [])[1] || "";
  return /\b(span3|spanall)\b/.test(c) ? 3 : /\bspan2\b/.test(c) ? 2 : 1;
}
/** applica la misura scelta alla prima scheda dell'html: mw1/mw2/mw3 al posto di span2/span3, mhc se compatta */
export function conMisura(p, k, html) {
  const m = misuraDi(p, k); if (!html || (!m.w && m.h !== "c")) return html;
  return html.replace(/<section class="card([^"]*)"/, (x, c) => `<section class="card${m.w ? c.replace(/\b(span2|span3|spanall)\b/g, "") + " mw" + m.w : c}${m.h === "c" ? " mhc" : ""}"`);
}
/** salva una scelta di una scheda; il valore di partenza toglie la chiave */
export const misuraSet = (p, k, fn, msg) => cambia(l => {
  const M = l.misure = JSON.parse(JSON.stringify(l.misure || {})), P = M[p] = M[p] || {}, c = P[k] = P[k] || {};
  fn(c);
  if (!Object.keys(c).length) delete P[k]; if (!Object.keys(P).length) delete M[p]; if (!Object.keys(M).length) delete l.misure;
}, msg);
/** pulsanti ↔ larghezza e ↕ altezza per la barra di una scheda in ✏️ Modifica.
    def = larghezza di partenza; o.alto = testo del pulsante ↕ al posto di compatta/normale (o.altoAct: la sua azione) */
export function pulsantiMisura(p, k, def, nome, o = {}) {
  const m = misuraDi(p, k), w = m.w || def;
  const tw = t("Larghezza: ", "Width: ") + W()[w] + " (" + w + "/3) · " + t("tocca per cambiarla", "tap to change it");
  const alto = o.alto ? `<button data-act="${o.altoAct}" title="${t("Altezza", "Height")}">↕ ${o.alto}</button>`
    : `<button data-act="msH" data-p="${p}" data-k="${k}" data-n="${esc(nome)}" aria-pressed="${m.h === "c"}" title="${m.h === "c" ? t("Compatta: più bassa, il resto scorre dentro la scheda. Tocca per tornare normale", "Compact: shorter, the rest scrolls inside the card. Tap to go back to normal") : t("Normale: alta quanto serve. Tocca per renderla compatta", "Normal: as tall as needed. Tap to make it compact")}">↕ ${m.h === "c" ? t("Compatta", "Compact") : t("Normale", "Normal")}</button>`;
  return `<button class="ms1w" data-act="msW" data-p="${p}" data-k="${k}" data-d="${def}" data-n="${esc(nome)}" title="${tw}" aria-label="${tw}"><i class="ms1i w${w}" aria-hidden="true"><b></b><b></b><b></b></i>${W()[w]}</button>${alto}`;
}
Object.assign(ACT, {
  msW: el => { const { p, k, n } = el.dataset, def = +el.dataset.d, w = ((misuraDi(p, k).w || def) % 3) + 1;
    misuraSet(p, k, c => { if (w === def) delete c.w; else c.w = w; }, "↔ " + n + ": " + W()[w].toLowerCase()); },
  msH: el => { const { p, k, n } = el.dataset, c0 = misuraDi(p, k).h === "c";
    misuraSet(p, k, c => { if (c0) delete c.h; else c.h = "c"; }, "↕ " + n + ": " + (c0 ? t("normale", "normal") : t("compatta", "compact"))); },
});

/* ---------- riquadri ---------- */
const R = () => ({ s: t("Piccolo", "Small"), m: t("Medio", "Medium"), l: t("Grande", "Large") });
const SIGLA = () => ({ s: t("P", "S"), m: "M", l: t("G", "L") });
const GIRO = { s: "m", m: "l", l: "s" };
/** misura di un riquadro: quella scelta o quella di partenza (def) */
export const rqDi = (tipo, id, def = "s") => { const v = LAYOUT.riquadri?.[tipo]?.[id]; return v === "s" || v === "m" || v === "l" ? v : def; };
/** classe del riquadro (rq-s, rq-m, rq-l) */
export const rqCls = (tipo, id, def = "s") => "rq-" + rqDi(tipo, id, def);
/** il riquadro fuori da ✏️ Modifica: se la misura non è quella di partenza lo avvolgo, così prende le colonne scelte */
export const rqAvvolgi = (tipo, id, html, def = "s") => rqDi(tipo, id, def) === def ? html : `<div class="rqw ${rqCls(tipo, id, def)}">${html}</div>`;
/** pulsante della misura per i pulsanti di un riquadro in ✏️ Modifica (accanto a ✏️ e ✕) */
export function rqBtn(tipo, id, def = "s", nome = "") {
  const v = rqDi(tipo, id, def), tx = t("Misura: ", "Size: ") + R()[v] + " · " + t("tocca per cambiarla", "tap to change it");
  return `<button class="rqb1" data-act="rqMis" data-t="${tipo}" data-id="${id}" data-d="${def}" data-n="${esc(nome)}" title="${tx}" aria-label="${tx}">${SIGLA()[v]}</button>`;
}
ACT.rqMis = el => {
  const { t: tipo, id, d, n } = el.dataset, v = GIRO[rqDi(tipo, id, d)];
  cambia(l => {
    const Q = l.riquadri = JSON.parse(JSON.stringify(l.riquadri || {})), T = Q[tipo] = Q[tipo] || {};
    if (v === d) delete T[id]; else T[id] = v;
    if (!Object.keys(T).length) delete Q[tipo]; if (!Object.keys(Q).length) delete l.riquadri;
  }, "📐 " + (n ? n + ": " : "") + R()[v].toLowerCase());
};
/** quante misure diverse ha scelto l'utente (per «Torna alle misure di partenza») */
export const sceltePagina = p => Object.keys(LAYOUT.misure?.[p] || {}).length;
export function misurePartenza(p, tipi = []) {
  return cambia(l => {
    if (l.misure?.[p]) { l.misure = { ...l.misure }; delete l.misure[p]; if (!Object.keys(l.misure).length) delete l.misure; }
    if (l.riquadri && tipi.some(x => l.riquadri[x])) { l.riquadri = { ...l.riquadri }; tipi.forEach(x => delete l.riquadri[x]); if (!Object.keys(l.riquadri).length) delete l.riquadri; }
  }, "↺ " + t("Misure di partenza", "Default sizes"));
}
ACT.msReset = el => { const p = el.dataset.p, tipi = (el.dataset.t || "").split(",").filter(Boolean);
  const prima = JSON.parse(JSON.stringify({ m: LAYOUT.misure?.[p], r: Object.fromEntries(tipi.map(x => [x, LAYOUT.riquadri?.[x]])) }));
  misurePartenza(p, tipi).then(() => toast("↺ " + t("Misure di partenza", "Default sizes"), false, [t("Annulla", "Undo"), () => cambia(l => {
    if (prima.m) l.misure = { ...(l.misure || {}), [p]: prima.m };
    for (const x of tipi) if (prima.r[x]) l.riquadri = { ...(l.riquadri || {}), [x]: prima.r[x] };
  }, "↶ " + t("Come prima", "Back as it was"))]));
};

/* ---------- pagine a schede (Clima…): ordine, misura e 🙈 di ogni scheda, come nella Home ----------
   schede(p, [[chiave, titolo, html], …]) disegna le schede nell'ordine scelto (LAYOUT.ordine["sk:" + p]), senza quelle nascoste
   (LAYOUT.schede[p].via) e con la misura scelta; in ✏️ Modifica ognuna ha la barra arancione (si prende da lì per trascinarla),
   anche quelle nascoste, sbiadite. Il contenitore delle schede va segnato con attrSchede(p). */
const ULTIME = {};
const nascosteSk = p => new Set(LAYOUT.schede?.[p]?.via || []);
export const attrSchede = p => UI.edit ? ` data-tr="sk" data-trc="${esc(p)}"` : "";
export function schede(p, S) {
  const L = ordina(S.filter(x => x && x[2]), "sk:" + p, x => x[0]), via = nascosteSk(p);
  ULTIME[p] = L.map(x => x[0]);
  if (!UI.edit) return L.filter(x => !via.has(x[0])).map(([k, , h]) => conMisura(p, k, h)).join("");
  return L.map(([k, nome, h], i) => {
    const off = via.has(k);
    const bar = `<div class="hct1"><b>${esc(nome)}</b><span class="grow"></span>${pulsantiMisura(p, k, larghezzaDi(h), nome)}
      <button data-act="skMove" data-p="${esc(p)}" data-k="${esc(k)}" data-v="-1" ${i === 0 ? "disabled" : ""} aria-label="${t("Sposta prima", "Move earlier")}">▲</button><button data-act="skMove" data-p="${esc(p)}" data-k="${esc(k)}" data-v="1" ${i === L.length - 1 ? "disabled" : ""} aria-label="${t("Sposta dopo", "Move later")}">▼</button>
      <button data-act="skHide" data-p="${esc(p)}" data-k="${esc(k)}">${off ? "👁 " + t("Mostra", "Show") : "🙈 " + t("Nascondi", "Hide")}</button></div>`;
    return conMisura(p, k, h).replace(/<section class="card([^"]*)"/, `<section class="card$1 hc1 ${off ? "off" : ""}" data-tri="${esc(k)}"`).replace(/(<section[^>]*>)/, `$1${bar}`);
  }).join("");
}
/** si può tornare alle scelte di partenza (ordine, schede nascoste, misure)? */
export const scelteSchede = p => !!(LAYOUT.ordine?.["sk:" + p]?.length || LAYOUT.schede?.[p]?.via?.length || sceltePagina(p));
TRASCINA.sk = { maniglia: ".hct1", salva: ({ a, ids }) => salvaOrdine("sk:" + a, ULTIME[a] || ids, ids) };
Object.assign(ACT, {
  skMove: el => { const { p, k } = el.dataset, d = +el.dataset.v, o = [...(ULTIME[p] || [])], i = o.indexOf(k), j = i + d;
    if (i < 0 || j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]];
    cambia(l => { l.ordine = { ...(l.ordine || {}), ["sk:" + p]: o }; }); },
  skHide: el => { const { p, k } = el.dataset;
    cambia(l => { const S = l.schede = JSON.parse(JSON.stringify(l.schede || {})), c = S[p] = S[p] || {}, h = new Set(c.via || []);
      h.has(k) ? h.delete(k) : h.add(k); c.via = [...h]; if (!c.via.length) delete c.via; if (!Object.keys(c).length) delete S[p]; if (!Object.keys(S).length) delete l.schede; }); },
  skReset: el => { const p = el.dataset.p, tipi = (el.dataset.t || "").split(",").filter(Boolean);
    const prima = JSON.parse(JSON.stringify({ o: LAYOUT.ordine?.["sk:" + p], s: LAYOUT.schede?.[p], m: LAYOUT.misure?.[p], r: Object.fromEntries(tipi.map(x => [x, LAYOUT.riquadri?.[x]])) }));
    const metti = (l, v) => {
      const imp = (obj, k, x) => { l[obj] = { ...(l[obj] || {}) }; if (x == null) delete l[obj][k]; else l[obj][k] = x; if (!Object.keys(l[obj]).length) delete l[obj]; };
      imp("ordine", "sk:" + p, v.o); imp("schede", p, v.s); imp("misure", p, v.m); for (const x of tipi) imp("riquadri", x, v.r[x]);
    };
    cambia(l => metti(l, { r: {} }), "↺ " + t("Pagina come all'inizio", "Page back to default"))
      .then(() => toast("↺ " + t("Ordine, schede e misure di partenza", "Default order, cards and sizes"), false, [t("Annulla", "Undo"), () => cambia(l => metti(l, prima), "↶ " + t("Come prima", "Back as it was"))])); },
});

/** un riquadro di un elenco a griglia (.rq1) con la sua misura: fuori da ✏️ avvolto solo se non è quella di partenza,
    in ✏️ con P/M/G accanto a ✏️ e ✕ (come item() di edit.js). pid: la pagina personalizzata, se c'è */
export function rqVoce(tipo, id, html, def = "l", nome = "", pid = "") {
  if (!UI.edit) return rqAvvolgi(tipo, id, html, def);
  return `<div class="ed1 ${rqCls(tipo, id, def)}" data-tri="${esc(id)}">${html}<div class="edb">${rqBtn(tipo, id, def, nome)}<button data-act="edItem" data-id="${esc(id)}" data-page="${esc(pid)}" aria-label="${t("Modifica", "Edit")}">✏️</button><button data-act="edDel" data-id="${esc(id)}" data-page="${esc(pid)}" aria-label="${t("Togli", "Remove")}">✕</button></div></div>`;
}
/** griglia di riquadri: il contenitore (.rqc) dice ai riquadri medi quanto posto c'è */
export const rqGriglia = (tipo, corpo) => `<div class="rqc"><div class="rq1"${UI.edit ? ` data-tr="${esc(tipo)}"` : ""}>${corpo}</div></div>`;
