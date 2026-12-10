/* 'Nduja Dashboard — 🧪 Casa 3D (0.8.21.1): il tetto «su misura» nella ⚙️ della pagina (solo amministratori).
   - I lati del perimetro del piano più alto (falde.js, perimetro()) con il loro nome (Nord, Est… secondo il nord della pianta) in una
     piantina da toccare e in un elenco; per ogni lato la gronda (anche 0), la pendenza in % oppure «alto X m a Y m dal muro» (la pendenza
     la calcola la plancia), o «niente falda» (timpano). «Uguale per tutti» copia le scelte del lato su tutti gli altri.
   - Il colmo: un'altezza massima facoltativa (le falde si fermano lì e in mezzo resta piano).
   - Le falde si salvano tutte insieme in cfg.tetto.falde (con i capi di ogni lato, così restano attaccate anche se il disegno cambia un po').
   Il lato si sceglie anche dalla pianta 2D: in ✏️ tocca un lato esterno di una stanza del piano più alto → «Falda di questo lato». */
import { ACT, CHG, t, esc, fnum, toast, render, isAdmin } from "../core.js";
import * as G from "./geometria.js";
import { muta, cfg, CFG0, tettoDi, piano } from "./dati.js";
import { pianoTetto, regoleDi, nomiLati, gradi, alChiuso } from "./falde.js";
import { nome as nomePiano } from "./piani.js";

/** il lato scelto (questo dispositivo, finché la pagina resta aperta) */
export const SU = { sel: null };
const r2 = v => Math.round(v * 100) / 100, r1 = v => Math.round(v * 10) / 10;
const pc = k => fnum(k * 100, 1) + "%", gr = k => fnum(gradi(k), 1) + "°", cm = v => String(Math.round(v * 100));

/** le falde di adesso, una per lato, nella forma salvata */
const forma = l => ({ lato: l.id, a: l.a, b: l.b, gronda: r2(l.g), ...(l.spMano != null ? { sporto: l.spMano } : {}), ...(l.punto ? { punto: { d: r2(l.punto.d), h: r2(l.punto.h) } } : { pend: r1(l.k * 100) }), ...(l.no ? { no: true } : {}) });
/** cambia le falde: si parte da tutte quelle di adesso (anche quelle di partenza, mai scritte), fn(lista, regole) le modifica */
function salvaFalde(fn) {
  const f = pianoTetto(), RG = f ? regoleDi(f) : null; if (!RG?.lati.length) return false;
  return muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; const T = { ...tettoDi(d.cfg) }, L = RG.lati.map(forma);
    if (fn(L, RG) === false) return false; T.falde = L; d.cfg.tetto = T; });
}
const lato = (L, id) => L.find(x => x.lato === id);

/** riassunto di una falda: «gronda 0,00 m · 84,6% (40,2°)» o «niente falda» */
export function riassunto(l) {
  if (l.no) return t("niente falda (timpano)", "no slope (gable)");
  return `${t("gronda", "eaves")} ${fnum(l.g, 2)} m · ${pc(l.k)} (${gr(l.k)})`;
}

/* ---------- la piantina con i lati ---------- */
function piantina(R, lati, nomi) {
  const B = G.riquadro(R.flatMap(s => s.pts)), m = 1.1, w = Math.max(1, B.x1 - B.x0) + 2 * m, h = Math.max(1, B.y1 - B.y0) + 2 * m, k = 300 / Math.max(w, h);
  const X = p => [((p[0] - B.x0 + m) * k).toFixed(1), ((p[1] - B.y0 + m) * k).toFixed(1)], W = (w * k).toFixed(0), H = (h * k).toFixed(0);
  const stanze = R.map(s => `<path class="st" d="M${s.pts.map(p => X(p).join(" ")).join("L")}Z"/>`).join("");
  const segni = lati.map((l, i) => {
    const a = X(l.a), b = X(l.b), mz = G.lerp(l.a, l.b, .5), q = X(G.add(mz, G.mul(l.n, .62))), fr = X(G.sub(mz, G.mul(l.n, Math.min(1.1, l.L * .3)))), on = SU.sel === l.id;
    return `<g class="lt ${l.no ? "no" : ""} ${on ? "on" : ""}" data-act="c3latoSel" data-id="${esc(l.id)}" role="button" aria-label="${esc(nomi[i])}">
      <path class="ln" d="M${a.join(" ")}L${b.join(" ")}"/>${l.no ? "" : `<path class="fr" d="M${X(mz).join(" ")}L${fr.join(" ")}"/>`}<path class="hit" d="M${a.join(" ")}L${b.join(" ")}"/>
      <text x="${q[0]}" y="${q[1]}" text-anchor="middle" dominant-baseline="middle">${i + 1}</text></g>`;
  }).join("");
  const nord = +cfg().nord || 0;
  return `<svg class="c3sum" viewBox="0 0 ${W} ${H}" role="group" aria-label="${t("I lati del tetto", "The roof sides")}">${stanze}${segni}
    <g class="nd" transform="translate(${(+W - 16).toFixed(0)} 16) rotate(${nord})"><path d="M0 -10L5 5L0 2L-5 5Z"/><text y="-13" text-anchor="middle">N</text></g></svg>`;
}

/** la parte «Tetto» della ⚙️ (solo amministratori): tipo, tegole, pendenza, colmo e le falde una per una */
export function sezioneTetto() {
  const c = cfg(), T = tettoDi(c), su = !!T.falde, f = pianoTetto(), RG = f ? regoleDi(f, T) : null;
  const tipi = [["padiglione", t("A padiglione", "Hip")], ["due_falde", t("A due falde", "Gable")], ["piano", t("Piano", "Flat")]];
  let h = `<div class="c3cf"><span>${t("Tetto", "Roof")}</span><div class="seg c3segT">${tipi.map(([k, n]) => `<button class="${!su && T.tipo === k ? "act" : ""}" data-act="c3tetto" data-k="tipo" data-v="${k}">${n}</button>`).join("")}${T.tipo !== "piano" || su ? `<button class="${su ? "act" : ""}" data-act="c3sumisura">✎ ${t("Su misura", "Custom")}</button>` : ""}</div></div>`;
  if (T.tipo === "piano") return h;
  h += `<div class="c3cf"><span>${t("Tegole", "Tiles")}</span><div class="seg">${[["coppi", t("Coppi", "Terracotta")], ["ardesia", t("Ardesia", "Slate")]].map(([k, n]) => `<button class="${T.col === k ? "act" : ""}" data-act="c3tetto" data-k="col" data-v="${k}">${n}</button>`).join("")}</div></div>
    <label class="fld1"><span>${su ? t("Pendenza di partenza", "Default pitch") : t("Pendenza del tetto", "Roof pitch")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3pend" value="${T.pend}" aria-label="${t("Pendenza", "Pitch")}"><b>%</b></span><small class="muted">${su
      ? t("Vale per i tetti più bassi (sopra i piani che non hanno niente sopra) e per i lati nuovi. Le falde del tetto principale sono qui sotto.", "Used for lower roofs (over floors with nothing above) and for new sides. The main roof's slopes are below.")
      : t(`Quanto sale ogni metro: 30% ≈ ${Math.round(gradi(.3))}°, la pendenza più comune. Per scegliere falda per falda: «✎ Su misura».`, `How much it rises per metre: 30% ≈ ${Math.round(gradi(.3))}°, the most common pitch. To set each slope: «✎ Custom».`)}</small></label>
    <label class="fld1"><span>${t("Colmo", "Ridge")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3colmo" value="${T.colmo != null ? cm(T.colmo) : ""}" placeholder="${t("libero", "free")}" aria-label="${t("Altezza massima del colmo", "Maximum ridge height")}"><b>cm</b></span>
      <small class="muted">${RG?.man ? t("Facoltativo: l'altezza massima sopra il pavimento del sottotetto. Le falde si fermano lì e in mezzo il tetto resta piano. Vuoto = le falde salgono finché si incontrano.", "Optional: the maximum height above the attic floor. The slopes stop there and the middle stays flat. Empty = the slopes rise until they meet.")
        : t("Facoltativo: l'altezza massima sopra la cima dei muri. Le falde si fermano lì e in mezzo il tetto resta piano. Vuoto = le falde salgono finché si incontrano.", "Optional: the maximum height above the top of the walls. The slopes stop there and the middle stays flat. Empty = the slopes rise until they meet.")}</small></label>`;
  if (!su) return h;
  if (!RG?.lati.length) return h + `<p class="small muted">${t("Disegna le stanze del piano più alto: i lati del tetto vengono da lì.", "Draw the top floor's rooms: the roof sides come from there.")}</p>`;
  const nomi = nomiLati(RG.lati), R = alChiuso(piano(f));
  if (SU.sel && !RG.lati.some(l => l.id === SU.sel)) SU.sel = null;
  const rif = RG.man ? t("sopra il pavimento del sottotetto", "above the attic floor") : t("sopra la cima dei muri", "above the top of the walls");
  const righe = RG.lati.map((l, i) => {
    const on = SU.sel === l.id, modo = l.no ? "no" : l.punto ? "punto" : "pend";
    const head = `<button class="c3sur ${on ? "on" : ""} ${l.no ? "no" : ""}" data-act="c3latoSel" data-id="${esc(l.id)}" aria-expanded="${on}"><i>${i + 1}</i><b>${esc(nomi[i])}</b><span>${fnum(l.L, 2)} m</span><em>${riassunto(l)}</em></button>`;
    if (!on) return head;
    const segM = `<div class="seg c3seg2">${[["pend", "% " + t("Pendenza", "Pitch")], ["punto", "📐 " + t("Alto a …", "High at …")], ["no", "▯ " + t("Niente falda", "No slope")]].map(([k, n]) => `<button class="${modo === k ? "act" : ""}" data-act="c3faldaModo" data-v="${k}">${n}</button>`).join("")}</div>`;
    const gronda = l.no ? "" : `<label class="fld1"><span>${t("Gronda", "Eaves")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3faldaG" value="${cm(l.g)}" aria-label="${t("Altezza alla gronda", "Eaves height")}"><b>cm</b></span>
      <small class="muted">${t(`Dove il tetto appoggia sul muro esterno, ${rif}. Anche 0: il tetto parte dal pavimento.`, `Where the roof rests on the outer wall, ${rif}. Even 0: the roof starts at the floor.`)}</small></label>
      <label class="fld1"><span>${t("Sporgenza", "Overhang")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3faldaS" value="${cm(l.sp)}" aria-label="${t("Sporgenza del tetto oltre il muro", "Roof overhang past the wall")}"><b>cm</b></span>
      <small class="muted">${t("Quanto il tetto va oltre il muro esterno (gronda, pensilina). Di solito 40–120 cm.", "How far the roof goes past the outer wall (eaves, canopy). Usually 40–120 cm.")}</small></label>`;
    const val = modo === "pend" ? `<label class="fld1"><span>${t("Pendenza", "Pitch")}</span><span class="c3in2"><input inputmode="decimal" data-chg="c3faldaP" value="${fnum(l.k * 100, 1)}" aria-label="${t("Pendenza", "Pitch")}"><b>%</b></span><small class="muted">= ${gr(l.k)} · ${t("quanto sale ogni metro dal muro", "how much it rises per metre from the wall")}</small></label>`
      : modo === "punto" ? `<div class="c3pt2"><span>${t("Alto", "High")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3faldaH" value="${cm(l.punto.h)}" aria-label="${t("Altezza", "Height")}"><b>cm</b></span><span>${t("a", "at")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3faldaD" value="${cm(l.punto.d)}" aria-label="${t("Distanza dal muro", "Distance from the wall")}"><b>cm</b></span><span>${t("dal muro", "from the wall")}</span></div>
        <div class="c3num"><b>${pc(l.k)}</b><span>${t("pendenza calcolata", "worked-out pitch")} · ${gr(l.k)}</span></div><small class="muted">${t(`Misura sul posto: a che distanza dal muro esterno il soffitto arriva a un'altezza che conosci (per esempio 2,20 m sul muretto). Altezza ${rif}.`, `Measure on site: how far from the outer wall the ceiling reaches a height you know (e.g. 2.20 m on the knee wall). Height ${rif}.`)}</small>`
      : `<p class="small muted">${t("Qui il muro sale dritto fino al tetto (timpano): le falde vicine arrivano fino al bordo. Così si fanno i tetti a due falde, a una falda o a L.", "Here the wall goes straight up to the roof (gable): the nearby slopes reach the edge. That's how gable, single-slope or L roofs are made.")}</p>`;
    return `${head}<div class="c3sue">${segM}${gronda}${val}<button class="btn sm" data-act="c3faldaTutti">⧉ ${t("Uguale per tutti i lati", "Same for all sides")}</button></div>`;
  }).join("");
  return h + `<div class="c3lbl" style="margin-top:12px">✎ ${t("Le falde una per una", "Slope by slope")} · ${esc(nomePiano(f))}</div>
    <div class="c3su">${piantina(R, RG.lati, nomi)}<div class="c3sul">${righe}</div></div>
    <small class="muted">${t("Tocca un lato nella piantina o nell'elenco. Il nome viene dal nord della pianta (più su). L'altezza di ogni punto è la più bassa tra le falde che lo coprono.", "Tap a side on the small plan or in the list. The name comes from the plan's north (above). The height at each point is the lowest of the slopes covering it.")}</small>`;
}

/* ---------- azioni ---------- */
ACT.c3sumisura = () => { if (!isAdmin()) return; if (tettoDi(cfg()).falde) return; if (!pianoTetto()) return toast(t("Disegna prima le stanze: i lati del tetto vengono da lì.", "Draw the rooms first: the roof sides come from there."), true);
  if (salvaFalde(() => {})) toast("✎ " + t("Tetto su misura: tocca un lato per cambiarne la falda", "Custom roof: tap a side to change its slope"), false, [t("Annulla", "Undo"), () => ACT.c3annulla?.()]); render(true); };
ACT.c3latoSel = el => { SU.sel = SU.sel === el.dataset.id ? null : el.dataset.id; render(true); };
const modLato = fn => { const id = SU.sel; if (!id) return; salvaFalde(L => { const x = lato(L, id); if (!x) return false; return fn(x, L); }); render(true); };
const leggi = el => parseFloat(String(el.value).replace(",", "."));
CHG.c3faldaG = el => { const v = leggi(el); if (!Number.isFinite(v) || v < 0 || v > 600) { toast(t("Scrivi un'altezza tra 0 e 600 cm", "Type a height between 0 and 600 cm"), true); return render(true); }
  modLato(x => { x.gronda = Math.round(v) / 100; if (x.punto && x.punto.h <= x.gronda) { toast(t("Il punto alto deve stare più su della gronda: lo alzo io.", "The high point must be above the eaves: I'm raising it."), true); x.punto.h = r2(x.gronda + .5); } }); };
CHG.c3faldaS = el => { const v = leggi(el); if (!Number.isFinite(v) || v < 0 || v > 250) { toast(t("Scrivi una sporgenza tra 0 e 250 cm", "Type an overhang between 0 and 250 cm"), true); return render(true); }
  modLato(x => { x.sporto = Math.round(v) / 100; }); };
CHG.c3faldaP = el => { const v = leggi(el); if (!Number.isFinite(v) || v < 2 || v > 300) { toast(t("Scrivi una pendenza tra 2 e 300%", "Type a pitch between 2 and 300%"), true); return render(true); }
  modLato(x => { delete x.punto; delete x.no; x.pend = r1(v); }); };
CHG.c3faldaH = el => { const v = leggi(el); modLato(x => { const g = x.gronda ?? 0; if (!Number.isFinite(v) || v / 100 <= g + .01 || v > 1200) { toast(t("L'altezza deve essere più alta della gronda (e al massimo 1200 cm)", "The height must be above the eaves (and at most 1200 cm)"), true); return false; }
  x.punto = { d: x.punto?.d ?? 2, h: Math.round(v) / 100 }; delete x.pend; delete x.no; }); };
CHG.c3faldaD = el => { const v = leggi(el); if (!Number.isFinite(v) || v < 5 || v > 3000) { toast(t("Scrivi una distanza tra 5 e 3000 cm", "Type a distance between 5 and 3000 cm"), true); return render(true); }
  modLato(x => { x.punto = { h: x.punto?.h ?? r2((x.gronda ?? 0) + 2 * (x.pend ?? 30) / 100), d: Math.round(v) / 100 }; delete x.pend; delete x.no; }); };
ACT.c3faldaModo = el => { const v = el.dataset.v; modLato((x, L) => {
  const f = pianoTetto(), l = regoleDi(f).lati.find(o => o.id === x.lato), k = l?.k ?? .3;
  if (v === "no") { if (x.no) return false; x.no = true; return; }
  delete x.no;
  if (v === "pend") { if (!x.punto && x.pend != null) return false; delete x.punto; x.pend = r1(k * 100); return; }
  if (x.punto) return false; const d = 2.5; x.punto = { d, h: r2((x.gronda ?? 0) + k * d) }; delete x.pend; void L; }); };
ACT.c3faldaTutti = () => { const id = SU.sel; if (!id) return;
  if (salvaFalde(L => { const x = lato(L, id); if (!x) return false; for (const o of L) if (o !== x) { delete o.pend; delete o.punto; delete o.no; o.gronda = x.gronda; if (x.sporto != null) o.sporto = x.sporto; else delete o.sporto; if (x.no) o.no = true; else if (x.punto) o.punto = { ...x.punto }; else o.pend = x.pend; } }))
    toast("⧉ " + t("Stessa falda su tutti i lati", "Same slope on all sides"), false, [t("Annulla", "Undo"), () => ACT.c3annulla?.()]);
  render(true); };
CHG.c3colmo = el => {
  if (!String(el.value).trim()) { muta(d => { const T = d.cfg?.tetto; if (!T || T.colmo == null) return false; delete T.colmo; }); return render(true); }
  const v = leggi(el); if (!Number.isFinite(v) || v < 30 || v > 1200) { toast(t("Scrivi un'altezza tra 30 e 1200 cm (vuoto = libero)", "Type a height between 30 and 1200 cm (empty = free)"), true); return render(true); }
  muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; const T = { ...tettoDi(d.cfg) }; if (T.colmo === Math.round(v) / 100) return false; T.colmo = Math.round(v) / 100; d.cfg.tetto = T; }); render(true);
};
/** dalla pianta 2D (✏️, un lato esterno toccato): apre ⚙️ su quella falda */
ACT.c3faldaApri = el => { if (!tettoDi(cfg()).falde) salvaFalde(() => {}); SU.sel = el.dataset.id; ACT.c3cfg?.(); setTimeout(() => document.querySelector(".c3sur.on")?.scrollIntoView({ block: "center", behavior: "smooth" }), 120); };
