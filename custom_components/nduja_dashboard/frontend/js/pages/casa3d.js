/* 'Nduja Dashboard — 🧪 pagina «🏠 Casa 3D» (Laboratorio, parte 1 di 4: planimetria, scala, stanze, porte e finestre).
   Esiste solo con il Laboratorio acceso (laboratorio.js), solo per gli amministratori, e si scarica solo quando la si apre.
   Fuori da ✏️ Modifica: la pianta pulita della casa con luci, temperature, clima e presenza delle stanze (editor.js, modo «vista»).
   In ✏️ Modifica: gli strumenti per disegnarla (editor.js) e la planimetria con la scala (planimetria.js).
   Il disegno sta in Home Assistant (casa3d.py, dati.js); in ⚙️ spessori dei muri e altezza del piano (tutta la casa),
   angoli e aggancio mentre disegni (questo dispositivo), e «Parti dalla Mappa 2D» per usare le stanze già messe nella Mappa. */
import { ACT, CHG, UI, AREAS, FLOORS, LAYOUT, HOOKS, t, esc, fnum, sGet, sSet, toast, render, openSheet, closeSheet } from "../core.js";
import { D, carica, piano, pianoVuoto, cfg, muta, nuovoId, CFG0 } from "../casa3d/dati.js";
import { E, monta, smonta, statiCambiati, inquadra, angoli, passoGriglia, pavDalNome } from "../casa3d/editor.js";
import { PL } from "../casa3d/planimetria.js";
import * as G from "../casa3d/geometria.js";
import { piani as pianiMappa, posizioni, pezzi, aperture as apertureMappa, nomeStanza, casaCfg } from "../pianta.js";

/* lo stile si carica con la pagina: chi non accende il Laboratorio non lo scarica */
function stile() {
  if (document.getElementById("c3css")) return;
  const l = document.createElement("link"); l.id = "c3css"; l.rel = "stylesheet"; l.href = new URL("../../css/casa3d.css", import.meta.url).href;
  document.head.appendChild(l);
}
stile();

/* ---------- piani: quelli di Home Assistant (un disegno per piano), «_» se non ce ne sono ---------- */
function piani() {
  const F = Object.keys(FLOORS).sort((a, b) => (FLOORS[a].level ?? 0) - (FLOORS[b].level ?? 0));
  const L = F.length ? F : ["_"];
  for (const k of Object.keys(D.dati?.piani || {})) if (!L.includes(k) && !pianoVuoto(k)) L.push(k);   // un piano tolto da Home Assistant: il disegno resta
  return L;
}
const nomePiano = f => FLOORS[f]?.name || (f === "_" ? t("Casa", "Home") : t("Piano tolto", "Removed floor"));
function pianoScelto() {
  const L = piani(), s = sGet("c3piano");
  if (L.includes(s)) return s;
  return L.find(f => !pianoVuoto(f)) || L.find(f => (FLOORS[f]?.level ?? 0) === 0) || L[0];
}
ACT.c3piano = el => { sSet("c3piano", el.dataset.v); E.sel = null; E.bozza = null; render(true); };

/* ---------- la pagina ---------- */
export function pagina() {
  stile();
  if (!D.caricato) { carica(); return `<div class="g"><section class="card"><div class="empty">🏠 ${t("Carico il disegno…", "Loading the drawing…")}</div></section></div>`; }
  if (D.errore) return `<div class="g"><section class="card"><div class="ch"><h2>🏠 ${t("Casa 3D", "3D home")}</h2></div>
    <p class="note1">⚠️ ${D.errore?.code === "unknown_command" ? t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja: serve per salvare il disegno.", "Restart Home Assistant to finish updating 'Nduja: it's needed to save the drawing.") : t("Non riesco a leggere il disegno: ", "Can't read the drawing: ") + esc(D.errore?.message || D.errore?.code || "")}</p>
    <button class="btn sm" data-act="c3ricarica">↻ ${t("Riprova", "Retry")}</button></section></div>`;
  const L = piani(), f = pianoScelto(), vuoto = pianoVuoto(f);
  const seg = L.length > 1 ? `<div class="seg">${L.map(k => `<button class="${k === f ? "act" : ""}" data-act="c3piano" data-v="${esc(k)}">${esc(nomePiano(k))}</button>`).join("")}</div>` : "";
  const testa = `<div class="ch c3testa"><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><span class="c3lab" title="${t("Funzione in prova, visibile solo a te", "Feature being tested, visible only to you")}">🧪 ${t("in prova", "preview")}</span>${seg}</div>
    <span class="row" style="gap:6px">${UI.edit ? `<button class="btn sm" data-act="c3cfg" aria-label="${t("Impostazioni della Casa 3D", "3D home settings")}">⚙️</button>` : ""}</span></div>`;
  if (vuoto && !UI.edit) return `<div class="g"><section class="card c3card">${testa}${benvenuto(f)}</section></div>`;
  return `<div class="g"><section class="card c3card">${testa}<div class="c3w" id="c3w" data-f="${esc(f)}" data-keep></div></section></div>`;
}
function benvenuto(f) {
  const mappa = haMappa(f);
  return `<div class="c3ben"><div class="c3ben1" aria-hidden="true">${disegnino()}</div><div class="c3ben2">
    <h3>${t("Disegna la tua casa", "Draw your home")}</h3>
    <p class="small muted">${t("Carica la planimetria, segna la scala e ricalca stanze, muri, porte e finestre: tutto in metri veri. Poi qui vedi la pianta con le luci e le temperature delle stanze.", "Load the floor plan, set the scale and trace rooms, walls, doors and windows: all in real metres. Then here you see the plan with the rooms' lights and temperatures.")}</p>
    <ol class="c3passi c3pas2"><li>🖼️ ${t("Planimetria", "Floor plan")}</li><li>📏 ${t("Scala", "Scale")}</li><li>▭ ${t("Stanze", "Rooms")}</li><li>🚪 ${t("Porte e finestre", "Doors and windows")}</li></ol>
    <div class="row c3rw"><button class="btn pri" data-act="c3inizia" data-v="img">🖼️ ${t("Carica la planimetria", "Load the floor plan")}</button><button class="btn" data-act="c3inizia" data-v="rett">📐 ${t("Parti da una griglia vuota", "Start from an empty grid")}</button>
      ${mappa ? `<button class="btn" data-act="c3mappa">🗺️ ${t("Parti dalla Mappa 2D", "Start from the 2D map")}</button>` : ""}</div>
    ${mappa ? `<p class="small muted">${t(`Nella Mappa hai già sistemato ${mappa} stanze: posso usarle come punto di partenza.`, `You've already arranged ${mappa} rooms in the Map: I can use them as a starting point.`)}</p>` : ""}</div></div>`;
}
/* un disegnino nostro: una pianta con due stanze e una porta */
const disegnino = () => `<svg viewBox="0 0 120 90"><rect x="8" y="8" width="104" height="74" rx="2" class="d1"/><path d="M60 8V50M60 66V82M8 46H60" class="d2"/><path d="M60 50A16 16 0 0 1 76 66" class="d3"/><path d="M60 50L60 66" class="d4"/><rect x="26" y="6" width="18" height="4" class="d5"/><rect x="82" y="80" width="18" height="4" class="d5"/><text x="34" y="32" class="d6">${esc(t("Cucina", "Kitchen"))}</text><text x="86" y="44" class="d6">${esc(t("Soggiorno", "Living"))}</text></svg>`;
ACT.c3inizia = el => {
  const v = el.dataset.v; UI.edit = true; E.tool = v; sSet("c3tool", v); E.sel = null; PL.modo = null; render(true);
  if (v === "img") ACT.c3carica();   // nello stesso tocco: i browser aprono la scelta del file solo così
};
ACT.c3ricarica = () => { D.caricato = false; D.errore = null; render(true); };
export function dopo() {
  const el = document.getElementById("c3w");
  if (!el) { if (E.el) smonta(); return; }
  monta(el, el.dataset.f);
  statiCambiati();
}
/* uscendo dalla pagina: smonto l'editor e salvo subito quello che resta */
HOOKS.push(() => { if (UI.page !== "casa3d" && E.el) { smonta(); import("../casa3d/dati.js").then(m => m.salvaOra()); } });
export function chiudi() { if (E.el) smonta(); }

/* ---------- ⚙️ impostazioni della pagina ---------- */
const cmIn = (k, v, n, d, min, max) => `<label class="fld1"><span>${n}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3cfgN" data-k="${k}" data-min="${min}" data-max="${max}" value="${Math.round(v * 100)}"><b>cm</b></span><small class="muted">${d}</small></label>`;
function schedaCfg() {
  const c = cfg(), f = pianoScelto(), mappa = haMappa(f), A = String(angoli()), Pg = String(Math.round(passoGriglia() * 100));
  return `<div class="sh-head"><div><h3>⚙️ ${t("Casa 3D", "3D home")}</h3><div class="small muted">🧪 ${t("Funzione in prova", "Feature being tested")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("Muri e altezza · tutta la casa", "Walls and height · whole home")}</div>
    ${cmIn("muroEst", c.muroEst, t("Muri esterni", "Outer walls"), t("Lo spessore dei muri verso fuori.", "The thickness of the walls facing outside."), 5, 80)}
    ${cmIn("muroInt", c.muroInt, t("Muri interni", "Inner walls"), t("Tra una stanza e l'altra: le superfici calpestabili tengono conto di tutti e due.", "Between rooms: floor areas take both into account."), 3, 50)}
    ${cmIn("alt", c.alt, t("Altezza del piano", "Floor height"), t("Dal pavimento al soffitto: servirà per la casa in 3D.", "From floor to ceiling: it will be used for the 3D house."), 180, 600)}
    <div class="fl1">${t("Mentre disegni · questo dispositivo", "While drawing · this device")}</div>
    <div class="c3cf"><span>${t("Angoli", "Angles")}</span><div class="seg">${[["90", "90°"], ["45", "45°"], ["0", t("Liberi", "Free")]].map(([k, n]) => `<button class="${A === k ? "act" : ""}" data-act="c3angoli" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("I muri e le forme libere vanno dritti a questi angoli; «Liberi» per le pareti storte.", "Walls and free shapes snap to these angles; «Free» for slanted walls.")}</small>
    <div class="c3cf"><span>${t("Aggancio", "Snap")}</span><div class="seg">${[["1", "1 cm"], ["5", "5 cm"], ["10", "10 cm"]].map(([k, n]) => `<button class="${Pg === k ? "act" : ""}" data-act="c3passo" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("I punti si fermano a questi passi (e sugli angoli e i muri vicini).", "Points stop at these steps (and on nearby corners and walls).")}</small>
    ${mappa ? `<div class="fl1">${t("Mappa 2D", "2D map")}</div><button class="btn sm" data-act="c3mappa">🗺️ ${t("Parti dalla Mappa 2D", "Start from the 2D map")}</button>` : ""}
    ${pianoVuoto(f) ? "" : `<div class="fl1">${esc(nomePiano(f))}</div><button class="btn sm bad" data-act="c3svuota">🗑 ${t("Cancella il disegno di questo piano", "Delete this floor's drawing")}</button><small class="muted" style="display:block;margin-top:6px">${t("Stanze, muri, porte, finestre e planimetria. ↶ Annulla lo rimette.", "Rooms, walls, doors, windows and floor plan. ↶ Undo puts it back.")}</small>`}`;
}
ACT.c3cfg = () => openSheet(schedaCfg);
CHG.c3cfgN = el => {
  const v = parseFloat(String(el.value).replace(",", ".")), min = +el.dataset.min, max = +el.dataset.max, k = el.dataset.k;
  if (!Number.isFinite(v) || v < min || v > max) { toast(t(`Scrivi un numero tra ${min} e ${max} cm`, `Type a number between ${min} and ${max} cm`), true); return render(true); }
  muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; d.cfg[k] = Math.round(v) / 100; });
};
ACT.c3passo = el => { sSet("c3passo", el.dataset.v); render(true); };
ACT.c3svuota = () => {
  const f = pianoScelto();
  if (muta(d => { if (!d.piani?.[f]) return false; delete d.piani[f]; })) { E.sel = null; closeSheet(); toast("🗑 " + t("Disegno cancellato", "Drawing deleted"), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); }
};

/* ---------- 🗺️ dalla Mappa 2D: le stanze a caselle diventano poligoni in metri ---------- */
function stanzeMappa(f) { const p = pianiMappa().find(x => x.f === f); const R = LAYOUT.map?.[f]?.rooms || {}; return p ? p.stanze.filter(a => R[a]) : []; }
function haMappa(f) { return stanzeMappa(f).length; }
const PAV_MAPPA = { legno: "legno_chiaro", noce: "legno_scuro", cotto: "piastrella", ceramica: "piastrella", marmo: "marmo", cemento: "piastrella", moquette: "moquette", prato: "legno_chiaro", terrazza: "piastrella" };
function daMappa(f, c) {
  const S = stanzeMappa(f), p = pianiMappa().find(x => x.f === f), pos = posizioni(f, p.stanze), stanze = [], aperture = [];
  for (const a of S) {
    const celle = []; for (const r of pezzi(pos[a])) for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) celle.push([x, y]);
    const pts = G.contornoCelle(celle); if (!pts) continue;
    const nome = nomeStanza(a, f), scelto = casaCfg().pav?.[a];
    stanze.push({ id: nuovoId(), nome, area: AREAS[a] ? a : null, pav: scelto ? PAV_MAPPA[scelto] || "legno_chiaro" : pavDalNome(nome), ...(scelto ? { pavScelto: true } : {}), pts: pts.map(q => [+(q[0] * c).toFixed(3), +(q[1] * c).toFixed(3)]) });
  }
  for (const ap of apertureMappa(f)) {
    const n = Math.max(1, Math.min(8, ap.w | 0 || 1)), cx = ap.o === "h" ? ap.x + n / 2 : ap.x, cy = ap.o === "h" ? ap.y : ap.y + n / 2;
    const porta = ap.tipo === "porta", w = Math.max(.5, Math.min(n * c - .3, porta ? (n === 1 ? .9 : 1.6) : 1.2 * n));
    aperture.push({ id: nuovoId(), tipo: porta ? "porta" : "finestra", x: +(cx * c).toFixed(3), y: +(cy * c).toFixed(3), w: Math.round(w * 100) / 100, h: porta ? 2.1 : 1.4, dav: porta ? 0 : .9, verso: 1, cern: 1, ...(ap.ent && /^binary_sensor\./.test(ap.ent) ? { ent: ap.ent } : {}) });
  }
  return { stanze, aperture };
}
const MP = { c: 1.5 };
function schedaMappa() {
  const f = pianoScelto(), x = daMappa(f, MP.c), B = x.stanze.length ? G.riquadro(x.stanze.flatMap(s => s.pts)) : null;
  const porte = x.aperture.filter(a => a.tipo === "porta").length, fin = x.aperture.length - porte;
  return `<div class="sh-head"><div><h3>🗺️ ${t("Parti dalla Mappa 2D", "Start from the 2D map")}</h3><div class="small muted">${esc(nomePiano(f))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <p class="small">${t("Prendo le stanze, le porte e le finestre che hai sistemato nella pagina Mappa e le trasformo in un disegno in metri, con le aree già collegate. Dopo le aggiusti sopra la planimetria.", "I take the rooms, doors and windows you arranged in the Map page and turn them into a drawing in metres, with areas already linked. Then you adjust them over the floor plan.")}</p>
    <label class="fld1"><span>${t("Quanto misura una casella della Mappa", "How big one Map square is")}</span><span class="c3in2"><input inputmode="decimal" data-chg="c3casella" value="${fnum(MP.c, 2)}"><b>m</b></span><small class="muted">${t("Più o meno: guarda una stanza che conosci e quante caselle è larga.", "Roughly: look at a room you know and how many squares wide it is.")}</small></label>
    <div class="c3num"><b>${x.stanze.length}</b><span>${t("stanze", "rooms")}</span><b>${porte}</b><span>${t("porte", "doors")}</span><b>${fin}</b><span>${t("finestre", "windows")}</span>${B ? `<b>${fnum(B.x1 - B.x0, 1)} × ${fnum(B.y1 - B.y0, 1)} m</b><span>${t("la casa", "the house")}</span>` : ""}</div>
    ${pianoVuoto(f) ? "" : `<p class="note1">⚠️ ${t("Prende il posto del disegno di questo piano (la planimetria resta). ↶ Annulla lo rimette.", "It replaces this floor's drawing (the floor plan stays). ↶ Undo puts it back.")}</p>`}
    <div class="row c3rw"><button class="btn pri" data-act="c3mappaOk">✓ ${t("Usa la Mappa 2D", "Use the 2D map")}</button><button class="btn" data-act="sheetClose">${t("Annulla", "Cancel")}</button></div>`;
}
ACT.c3mappa = () => openSheet(schedaMappa);
CHG.c3casella = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (v >= .3 && v <= 6) MP.c = v; else toast(t("Scrivi una misura tra 0,30 e 6 m", "Type a size between 0.30 and 6 m"), true); render(true); };
ACT.c3mappaOk = () => {
  const f = pianoScelto(), x = daMappa(f, MP.c);
  if (!x.stanze.length) return toast(t("Nella Mappa non ci sono stanze sistemate a mano per questo piano.", "There are no hand-arranged rooms in the Map for this floor."), true);
  muta(d => { d.piani = d.piani || {}; const P = d.piani[f] = d.piani[f] || {}; P.stanze = x.stanze; P.muri = []; P.aperture = x.aperture; });
  closeSheet(); UI.edit = true; E.tool = "sposta"; sSet("c3tool", "sposta"); E.sel = null; render(true); setTimeout(() => inquadra(true), 60);
  toast("🗺️ " + t(`${x.stanze.length} stanze prese dalla Mappa`, `${x.stanze.length} rooms taken from the Map`), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]);
};

/* lo strumento scelto l'ultima volta su questo dispositivo */
{ const v = sGet("c3tool"); if (["img", "scala", "rett", "libera", "muro", "porta", "finestra", "sposta", "cancella"].includes(v)) E.tool = v; }
