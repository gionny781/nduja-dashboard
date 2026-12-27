/* 'Nduja Dashboard — pagina «🏠 Casa 3D» (fatta in 4 parti nel Laboratorio, per tutti dalla 0.8.20.6: planimetria, scala, stanze,
   porte e finestre; la casa in 3D dal vivo; mobili; bozza con l'IA, più piani, scale, tetto, sottotetto). La registra laboratorio.js e
   si scarica solo quando la si apre. La vedono tutti; disegnarla e cambiarla («tutta la casa» in ⚙️, Arreda) solo gli amministratori.
   Fuori da ✏️ Modifica: la casa in 3D con luci, icone e riquadri (casa3d/vista3d.js, con three.js scaricato solo qui); se il dispositivo
   non regge o lo si sceglie, la pianta pulita in 2D della parte 1 (editor.js, modo «vista»).
   In ✏️ Modifica: gli strumenti per disegnarla (editor.js) e la planimetria con la scala (planimetria.js).
   Il disegno sta in Home Assistant (casa3d.py, dati.js); in ⚙️ spessori dei muri e altezza del piano (tutta la casa),
   angoli e aggancio mentre disegni (questo dispositivo), e «Parti dalla vecchia Mappa» per usare le stanze sistemate nella Mappa (pagina tolta nella 0.8.20.7).
   Parte 4 (0.8.20): più piani (piani.js: quota e altezza di ognuno, solaio), «▦ Tutti» i piani nella 3D, il terreno intorno alla casa. */
import { ACT, CHG, UI, AREAS, FLOORS, LAYOUT, HOOKS, isAdmin, t, esc, fnum, sGet, sSet, toast, render, openSheet, closeSheet } from "../core.js";
import { D, carica, piano, pianoVuoto, cfg, muta, nuovoId, CFG0, tettoDi } from "../casa3d/dati.js";
import { E, monta, smonta, statiCambiati, inquadra, angoli, passoGriglia, pavDalNome, trasparenza } from "../casa3d/editor.js";
import { apriRidimensiona, apriSposta } from "../casa3d/ridimensiona.js";
import { webgl, qualita, qualitaScelta, autoIniziale, modoMuri, riquadroAcceso, cieloAcceso, arcoAcceso } from "../casa3d/livello.js";
import { PL, bottoneFile } from "../casa3d/planimetria.js";
import * as G from "../casa3d/geometria.js";
import { piani as pianiMappa, posizioni, pezzi, aperture as apertureMappa, nomeStanza, casaCfg } from "../pianta.js";
import { elenco as piani, nome as nomePiano, disegnati, altezza, quota, solaio, SOLAIO0, rialzo } from "../casa3d/piani.js";
import { mansarda, altMin, soffitto, abitabile, MIN0 } from "../casa3d/falde.js";
import { sopra as sopraDi } from "../casa3d/piani.js";
import { sezioneTetto } from "../casa3d/sumisura.js";
import { sceltaMisure } from "../casa3d/misure.js";
import { sezioneFile } from "../casa3d/filecasa.js";
import "../casa3d/sezione.js";

/* lo stile si carica con la pagina: chi non accende il Laboratorio non lo scarica */
function stile() {
  if (document.getElementById("c3css")) return;
  const l = document.createElement("link"); l.id = "c3css"; l.rel = "stylesheet"; l.href = new URL("../../css/casa3d.css", import.meta.url).href;
  document.head.appendChild(l);
}
stile();

/* ---------- piani: quelli di Home Assistant (un disegno per piano), «_» se non ce ne sono (piani.js) ---------- */
function pianoScelto() {
  const L = piani(), s = sGet("c3piano");
  if (L.includes(s)) return s;
  return L.find(f => !pianoVuoto(f)) || L.find(f => (FLOORS[f]?.level ?? 0) === 0) || L[0];
}
ACT.c3piano = el => { sSet("c3piano", el.dataset.v); sSet("c3tutti", "0"); E.sel = null; E.bozza = null; render(true); };
/* nella casa in 3D (questo dispositivo): un piano; «▦ Piani» = tutti i piani staccati per guardarci dentro; «🏠 Completa» = la casa da fuori
   con tutti i piani uniti e il tetto. c3tutti = "0" | "1" | "casa" */
const tuttiPossibile = () => disegnati().length > 1;
const vista = () => sGet("c3tutti") === "casa" ? "casa" : sGet("c3tutti") === "1" && tuttiPossibile() ? "piani" : "uno";
ACT.c3tutti = el => { sSet("c3tutti", el.dataset.v === "casa" ? "casa" : "1"); render(true); };

/* ---------- la pagina ---------- */
export function pagina() {
  stile();
  if (!D.caricato) { carica(); return `<div class="g"><section class="card"><div class="empty">🏠 ${t("Carico il disegno…", "Loading the drawing…")}</div></section></div>`; }
  if (D.errore) return `<div class="g"><section class="card"><div class="ch"><h2>🏠 ${t("Casa 3D", "3D home")}</h2></div>
    <p class="note1">⚠️ ${D.errore?.code === "unknown_command" ? t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja: serve per salvare il disegno.", "Restart Home Assistant to finish updating 'Nduja: it's needed to save the drawing.") : t("Non riesco a leggere il disegno: ", "Can't read the drawing: ") + esc(D.errore?.message || D.errore?.code || "")}</p>
    <button class="btn sm" data-act="c3ricarica">↻ ${t("Riprova", "Retry")}</button></section></div>`;
  const L = piani(), f = pianoScelto(), vuoto = pianoVuoto(f), tre = !UI.edit && !vuoto && qualita() !== "2d" && webgl();
  const vv = tre ? vista() : "uno", uno = vv === "uno";
  const bP = (L.length > 1 ? L : [f]).map(k => `<button class="${k === f && uno ? "act" : ""}" data-act="c3piano" data-v="${esc(k)}">${esc(L.length > 1 ? nomePiano(k) : t("Dentro", "Inside"))}</button>`).join("");
  const bT = tre ? (tuttiPossibile() ? `<button class="${vv === "piani" ? "act" : ""}" data-act="c3tutti" data-v="piani" title="${t("Tutti i piani, staccati per guardarci dentro", "All floors, pulled apart to look inside")}">▦ ${t("Piani", "Floors")}</button>` : "")
    + `<button class="${vv === "casa" ? "act" : ""}" data-act="c3tutti" data-v="casa" title="${t("La casa completa, con il tetto", "The whole home, with the roof")}">🏠 ${t("Completa", "Whole")}</button>` : "";
  const seg = L.length > 1 || bT ? `<div class="seg c3pseg">${bP}${bT}</div>` : "";
  const s3 = !UI.edit && !vuoto && webgl() ? `<div class="seg c3s3" role="group" aria-label="${t("Vista", "View")}">${[["3d", "3D"], ["2d", "2D"]].map(([k, n]) => `<button class="${(k === "3d") === tre ? "act" : ""}" data-act="c3tre" data-v="${k}" aria-pressed="${(k === "3d") === tre}">${n}</button>`).join("")}</div>` : "";
  const testa = `<div class="ch c3testa"><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">${seg}</div>
    <span class="row" style="gap:6px">${s3}${UI.edit || !vuoto ? `<button class="btn sm" data-act="c3cfg" aria-label="${t("Impostazioni della Casa 3D", "3D home settings")}">⚙️</button>` : ""}</span></div>`;
  if (vuoto && !UI.edit) return `<div class="g"><section class="card c3card">${testa}${isAdmin() ? benvenuto(f) : `<div class="empty">🏠 ${t("La casa non è ancora disegnata: un amministratore di Home Assistant può disegnarla da qui con ✏️ Modifica.", "The home isn't drawn yet: a Home Assistant admin can draw it from here with ✏️ Edit.")}</div>`}</section></div>`;
  if (tre) return `<div class="g"><section class="card c3card">${testa}<figure class="c33w" id="c33w" data-keep></figure></section></div>`;
  return `<div class="g"><section class="card c3card">${testa}<div class="c3w" id="c3w" data-keep></div></section></div>`;
}
function benvenuto(f) {
  const mappa = haMappa(f);
  return `<div class="c3ben"><div class="c3ben1" aria-hidden="true">${disegnino()}</div><div class="c3ben2">
    <h3>${t("Disegna la tua casa", "Draw your home")}</h3>
    <p class="small muted">${t("Carica la planimetria, segna la scala e ricalca stanze, muri, porte e finestre: tutto in metri veri. Poi qui vedi la pianta con le luci e le temperature delle stanze.", "Load the floor plan, set the scale and trace rooms, walls, doors and windows: all in real metres. Then here you see the plan with the rooms' lights and temperatures.")}</p>
    <ol class="c3passi c3pas2"><li>🖼️ ${t("Planimetria", "Floor plan")}</li><li>📏 ${t("Scala", "Scale")}</li><li>▭ ${t("Stanze", "Rooms")}</li><li>🚪 ${t("Porte e finestre", "Doors and windows")}</li></ol>
    <div class="row c3rw">${bottoneFile("btn pri", "🖼️ " + t("Carica la planimetria", "Load the floor plan"), 'data-inizia="1"')}<button class="btn" data-act="c3inizia" data-v="rett">📐 ${t("Parti da una griglia vuota", "Start from an empty grid")}</button>
      ${mappa ? `<button class="btn" data-act="c3mappa">🗺️ ${t("Parti dalla vecchia Mappa", "Start from the old Map")}</button>` : ""}</div>
    ${mappa ? `<p class="small muted">${t(`Nella vecchia Mappa avevi sistemato ${mappa} stanze: posso usarle come punto di partenza.`, `You had arranged ${mappa} rooms in the old Map: I can use them as a starting point.`)}</p>` : ""}</div></div>`;
}
/* un disegnino nostro: una pianta con due stanze e una porta */
const disegnino = () => `<svg viewBox="0 0 120 90"><rect x="8" y="8" width="104" height="74" rx="2" class="d1"/><path d="M60 8V50M60 66V82M8 46H60" class="d2"/><path d="M60 50A16 16 0 0 1 76 66" class="d3"/><path d="M60 50L60 66" class="d4"/><rect x="26" y="6" width="18" height="4" class="d5"/><rect x="82" y="80" width="18" height="4" class="d5"/><text x="34" y="32" class="d6">${esc(t("Cucina", "Kitchen"))}</text><text x="86" y="44" class="d6">${esc(t("Soggiorno", "Living"))}</text></svg>`;
ACT.c3inizia = el => {
  const v = el.dataset.v; UI.edit = true; E.f = pianoScelto(); E.tool = v; sSet("c3tool", v); E.sel = null; PL.modo = null; render(true);
};
/* «Carica la planimetria» del benvenuto: il file è già scelto (planimetria.js, CHG.c3file); si entra in modifica sul piano giusto */
ACT.c3iniziaImg = () => ACT.c3inizia({ dataset: { v: "img" } });
ACT.c3ricarica = () => { D.caricato = false; D.errore = null; render(true); };
/* la vista 3D (vista3d.js e three.js) si scarica solo la prima volta che serve */
let V3 = null, V3carico = null;
function vista3d() {
  if (V3) return Promise.resolve(V3);
  return V3carico || (V3carico = import("../casa3d/vista3d.js").then(m => (V3 = m))
    .catch(e => { console.error("nduja casa3d 3D", e); V3carico = null; sSet("c3qAuto", "2d"); toast(t("Non riesco a caricare la casa in 3D: ti mostro la pianta 2D.", "Can't load the 3D home: showing the 2D plan."), true); render(true); }));
}
export function dopo() {
  const el3 = document.getElementById("c33w");
  if (el3) {
    if (E.el) smonta();
    const vv = vista();
    vista3d().then(m => { if (m && el3.isConnected && UI.page === "casa3d") { if (!m.monta(el3, vv === "casa" ? "#" : vv === "piani" ? "*" : pianoScelto())) render(true); } });
    return;
  }
  if (V3?.V.el) V3.smonta();
  const el = document.getElementById("c3w");
  if (!el) { if (E.el) smonta(); return; }
  monta(el, pianoScelto());   /* il piano non sta in un attributo: il contenitore data-keep non si aggiorna */
  statiCambiati();
}
/* uscendo dalla pagina: smonto l'editor (e la 3D, che libera la scheda video) e salvo subito quello che resta */
HOOKS.push(() => { if (UI.page !== "casa3d") { if (E.el) { smonta(); import("../casa3d/dati.js").then(m => m.salvaOra()); } if (V3?.V.el) V3.smonta(); } });
export function chiudi() { if (E.el) smonta(); if (V3?.V.el) V3.smonta(); }
ACT.c3tre = el => { if (el.dataset.v === "2d") sSet("c3q", "2d"); else { sSet("c3q", "auto"); if (sGet("c3qAuto") === "2d") sSet("c3qAuto", autoIniziale()); } render(true); };

/* ---------- ⚙️ impostazioni della pagina ---------- */
const cmIn = (k, v, n, d, min, max) => `<label class="fld1"><span>${n}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3cfgN" data-k="${k}" data-min="${min}" data-max="${max}" value="${Math.round(v * 100)}"><b>cm</b></span><small class="muted">${d}</small></label>`;
function schedaCfg() {
  const c = cfg(), f = pianoScelto(), mappa = haMappa(f), A = String(angoli()), Pg = String(Math.round(passoGriglia() * 100));
  const Q = qualitaScelta(), auto = Q === "auto" ? qualita() : null, M = modoMuri(), nord = Math.round(+c.nord || 0), T = tettoDi(c);
  const NQ = { alta: t("Alta", "High"), semplice: t("Semplice", "Simple"), "2d": "2D" };
  const sw = (k, n, d) => `<div class="li"><div class="tx"><b>${n}</b><span style="white-space:normal">${d}</span></div><button class="sw ${riquadroAcceso(k) ? "on" : ""}" data-act="c3rqSw" data-k="${k}" role="switch" aria-checked="${riquadroAcceso(k)}" aria-label="${esc(n)}"><i></i></button></div>`;
  const vista = webgl() ? `<div class="fl1">${t("Vista 3D · questo dispositivo", "3D view · this device")}</div>
    <div class="c3cf"><span>${t("Grafica", "Graphics")}</span><div class="seg">${[["auto", t("Automatica", "Automatic")], ["alta", NQ.alta], ["semplice", NQ.semplice], ["2d", "2D"]].map(([k, n]) => `<button class="${Q === k ? "act" : ""}" data-act="c3qSet" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("Alta: ombre del sole, una luce vera per ogni lampadina e gli aloni (PC). Semplice: senza ombre e con una luce per stanza (tablet e telefoni). 2D: la pianta vista dall'alto.", "High: sun shadows, a real light for each bulb and glows (PC). Simple: no shadows and one light per room (tablets and phones). 2D: the plan seen from above.")}
      ${auto ? " " + t(`In automatico qui uso «${NQ[auto]}»: se la casa va a scatti scendo da solo.`, `Automatic here uses «${NQ[auto]}»: if the home stutters I step down by myself.`) : ""}</small>
    <div class="c3cf"><span>${t("Muri", "Walls")}</span><div class="seg">${[["tagliata", t("Tagliata", "Cut away")], ["intera", t("Intera", "Full")], ["pavimenti", t("Solo pavimenti", "Floors only")]].map(([k, n]) => `<button class="${M === k ? "act" : ""}" data-act="c3muriSet" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("Tagliata: i muri a mezza altezza, come un plastico. Intera: muri fino al soffitto, quelli davanti a te diventano trasparenti. Solo pavimenti: le stanze senza muri.", "Cut away: half-height walls, like a model. Full: walls up to the ceiling, the ones in front of you become see-through. Floors only: rooms without walls.")}</small>
    <div class="stack"><div class="li"><div class="tx"><b>☀️ ${t("Sole e luna nel cielo", "Sun and moon in the sky")}</b><span style="white-space:normal">${t("Il sole dove si trova davvero (da sun.sun e dal nord della pianta), di notte la luna con la sua fase e le stelle, dietro la casa. Si vedono guardando dalla loro parte.", "The sun where it really is (from sun.sun and the plan's north), at night the moon with its phase and the stars, behind the home. You see them looking their way.")}</span></div><button class="sw ${cieloAcceso() ? "on" : ""}" data-act="c3cieloSw" role="switch" aria-checked="${cieloAcceso()}" aria-label="${t("Sole e luna nel cielo", "Sun and moon in the sky")}"><i></i></button></div>
      ${cieloAcceso() ? `<div class="li"><div class="tx"><b>〰 ${t("Arco del sole e della luna", "Sun and moon arc")}</b><span style="white-space:normal">${t("Il giro di oggi tratteggiato nel cielo, dall'alba al tramonto, con un puntino a ogni ora.", "Today's path dotted across the sky, from rise to set, with a dot at every hour.")}</span></div><button class="sw ${arcoAcceso() ? "on" : ""}" data-act="c3arcoSw" role="switch" aria-checked="${arcoAcceso()}" aria-label="${t("Arco del sole e della luna", "Sun and moon arc")}"><i></i></button></div>` : ""}</div>
    <div class="fl1">${t("Riquadri sopra la casa · questo dispositivo", "Panels over the home · this device")}</div>
    <div class="stack">${sw("casa", "🏠 " + t("Casa", "Home"), t("Luci accese, tapparelle, temperatura media e clima.", "Lights on, covers, average temperature and climate."))}${sw("scene", "✨ " + t("Momenti", "Moments"), t("I pulsanti dei momenti (o le scene di Home Assistant).", "The moments' buttons (or Home Assistant scenes)."))}</div>
    <small class="muted">${t("Si spostano trascinandoli dal titolo e si richiudono con ▾.", "Move them by dragging the title; collapse them with ▾.")}</small>` : "";
  return `<div class="sh-head"><div><h3>⚙️ ${t("Casa 3D", "3D home")}</h3><div class="small muted"><a class="lnk" data-act="mnApri" data-k="casa3d">📖 ${t("Manuale della Casa 3D", "3D home manual")}</a></div></div><button class="x" data-act="sheetClose">×</button></div>
    ${vista}
    <div class="fl1">${t("Misure e sezione · questo dispositivo", "Measures and section · this device")}</div>
    ${sceltaMisure()}
    <button class="btn sm" data-act="c3sezione">✂️ ${t("Apri la sezione", "Open the section")}</button>
    ${isAdmin() ? `    <div class="fl1">${t("Muri, altezza e sole · tutta la casa", "Walls, height and sun · whole home")}</div>
    ${cmIn("muroEst", c.muroEst, t("Muri esterni", "Outer walls"), t("Lo spessore dei muri verso fuori.", "The thickness of the walls facing outside."), 5, 80)}
    ${cmIn("muroInt", c.muroInt, t("Muri interni", "Inner walls"), t("Tra una stanza e l'altra: le superfici calpestabili tengono conto di tutti e due.", "Between rooms: floor areas take both into account."), 3, 50)}
    ${cmIn("alt", c.alt, piani().length > 1 ? t("Altezza dei piani", "Floor height") : t("Altezza del piano", "Floor height"), t("Dal pavimento al soffitto: l'altezza dei muri nella casa in 3D.", "From floor to ceiling: the height of the walls in the 3D home."), 180, 600)}
    ${piani().length > 1 ? `${cmIn("solaio", c.solaio ?? SOLAIO0, t("Tra un piano e l'altro", "Between floors"), t("Lo spessore del solaio (pavimento e soletta): con le altezze dà quanto salgono le scale.", "The thickness of the floor slab: with the heights it gives how high the stairs climb."), 0, 150)}
    ${mansarda(f) ? `<label class="fld1"><span>${t("Soffitto massimo", "Maximum ceiling")} · ${esc(nomePiano(f))}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3altPiano" value="${+D.dati?.piani?.[f]?.alt ? Math.round(altezza(f) * 100) : ""}" placeholder="—" aria-label="${t("Soffitto massimo", "Maximum ceiling")}"><b>cm</b></span>
      <small class="muted">${t(`Lascialo vuoto: nel sottotetto il soffitto sale fino al colmo. Scrivilo solo se c'è un controsoffitto. Il pavimento sta a ${fnum(quota(f), 2)} m.`, `Leave it empty: in the attic the ceiling rises up to the ridge. Only fill it in if there's a false ceiling. Its floor is at ${fnum(quota(f), 2)} m.`)}</small></label>`
    : `<label class="fld1"><span>${t("Altezza di questo piano", "This floor's height")} · ${esc(nomePiano(f))}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3altPiano" value="${Math.round(altezza(f) * 100)}" aria-label="${t("Altezza di questo piano", "This floor's height")}"><b>cm</b></span>
      <small class="muted">${t(`Se è diverso dagli altri (una mansarda, una taverna). Il pavimento sta a ${fnum(quota(f), 2)} m.`, `If it differs from the others (an attic, a basement). Its floor is at ${fnum(quota(f), 2)} m.`)}${+D.dati?.piani?.[f]?.alt ? ` <a class="lnk" data-act="c3altPianoVia">${t("come gli altri", "same as the others")}</a>` : ""}</small></label>`}` : ""}
    <label class="fld1"><span>${t("Dov'è il nord nella pianta", "Where north is on the plan")}</span><span class="c3nord"><span class="seg">${[[0, "↑"], [90, "→"], [180, "↓"], [270, "←"]].map(([k, n]) => `<button class="${nord === k ? "act" : ""}" data-act="c3nordV" data-v="${k}" aria-label="${k}°">${n}</button>`).join("")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3nord" value="${nord}" aria-label="${t("Gradi", "Degrees")}"><b>°</b></span><i class="c3bus" style="--r:${nord}deg" aria-hidden="true">N</i></span>
      <small class="muted">${t("Serve per il sole della casa in 3D: entra dalle finestre giuste e fa le ombre giuste. 0° = il nord è in alto nella pianta.", "Used for the 3D home's sun: it comes in through the right windows and casts the right shadows. 0° = north is at the top of the plan.")}</small></label>
    <div class="fl1">${t("Questo piano", "This floor")} · ${esc(nomePiano(f))}</div>
    ${sottotetto(f, T)}
    <div class="fl1">${t("Tetto e intorno · tutta la casa", "Roof and surroundings · whole home")}</div>
    ${sezioneTetto()}
    <small class="muted">${t("Si vede con «🏠 Completa»: tutti i piani uniti e il tetto sopra. Sopra i terrazzi niente tetto.", "Shown with «🏠 Whole»: all floors together with the roof on top. No roof over terraces.")}</small>
    <div class="c3cf"><span>${t("Intorno", "Around")}</span><div class="seg">${[["no", t("Niente", "Nothing")], ["prato", "🌳 " + t("Prato", "Lawn")], ["cortile", "▦ " + t("Cortile", "Courtyard")]].map(([k, n]) => `<button class="${(c.terreno || "no") === k ? "act" : ""}" data-act="c3terreno" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("Il terreno intorno alla casa nella 3D (tutta la casa). Terrazzi e giardini si disegnano come stanze: in ✏️ tocca una stanza e scegli «Dove».", "The ground around the home in 3D (whole home). Terraces and gardens are drawn as rooms: in ✏️ tap a room and choose «Where».")}</small>
    <label class="fld1"><span>${t("Rialzo da terra", "Raised above the ground")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3rialzo" value="${Math.round(rialzo() * 100)}" aria-label="${t("Rialzo da terra in cm", "Height above the ground in cm")}"><b>cm</b></span>
      <small class="muted">${t("Se il piano terra sta più in alto del giardino (0–200 cm): il terreno e i piani di solo giardino scendono, sotto la casa e i terrazzi c'è lo zoccolo e i gradini fuori dalle stanze partono da terra.", "If the ground floor sits higher than the garden (0–200 cm): the ground and garden-only floors go down, there's a plinth under the house and terraces, and steps outside the rooms start from the ground.")}</small></label>
    ${rialzo() ? `<div class="c3cf"><span>${t("Zoccolo", "Plinth")}</span><div class="seg">${[["intonaco", t("Intonaco", "Plaster")], ["pietra", t("Pietra", "Stone")], ["mattoni", t("Mattoni", "Brick")]].map(([k, n]) => `<button class="${(["pietra", "mattoni"].includes(c.zoccolo) ? c.zoccolo : "intonaco") === k ? "act" : ""}" data-act="c3zoccolo" data-v="${k}">${n}</button>`).join("")}</div></div>` : ""}` : `<p class="small muted">${t("Muri, tetto e piani li cambia un amministratore di Home Assistant.", "Walls, roof and floors are changed by a Home Assistant admin.")}</p>`}
    ${sezioneFile()}
    ${UI.edit ? `<div class="fl1">${t("Mentre disegni · questo dispositivo", "While drawing · this device")}</div>
    <div class="c3cf"><span>${t("Angoli", "Angles")}</span><div class="seg">${[["90", "90°"], ["45", "45°"], ["0", t("Liberi", "Free")]].map(([k, n]) => `<button class="${A === k ? "act" : ""}" data-act="c3angoli" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("I muri e le forme libere vanno dritti a questi angoli; «Liberi» per le pareti storte.", "Walls and free shapes snap to these angles; «Free» for slanted walls.")}</small>
    <div class="c3cf"><span>${t("Aggancio", "Snap")}</span><div class="seg">${[["1", "1 cm"], ["5", "5 cm"], ["10", "10 cm"]].map(([k, n]) => `<button class="${Pg === k ? "act" : ""}" data-act="c3passo" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("I punti si fermano a questi passi (e sugli angoli e i muri vicini).", "Points stop at these steps (and on nearby corners and walls).")}</small>
    <div class="c3cf"><span>${t("In trasparenza", "See-through")}</span><div class="seg">${[["auto", t("Automatico", "Automatic")], ["sotto", t("Piano sotto", "Floor below")], ["sopra", t("Piano sopra", "Floor above")], ["no", t("Niente", "None")]].map(([k, n]) => `<button class="${trasparenza() === k ? "act" : ""}" data-act="c3trasp" data-v="${k}">${n}</button>`).join("")}</div></div>
    <small class="muted">${t("L'altro piano disegnato sotto il tuo, per ricalcarlo o allinearti. Automatico: quello di sotto; se non c'è (la taverna), quello di sopra.", "The other floor drawn under yours, to trace or line up with it. Automatic: the one below; if there isn't one (a basement), the one above.")}</small>
    ${isAdmin() ? `<div class="fl1">${t("Tutta la casa insieme", "The whole home at once")}</div>
    <button class="btn sm" data-act="c3ridim">📐 ${t("Ridimensiona la casa…", "Resize the home…")}</button>
    <small class="muted" style="display:block;margin-top:6px">${t("Più grande o più piccola senza ridisegnarla, con l'anteprima: anche da una misura vera, se la scala era sbagliata.", "Bigger or smaller without redrawing it, with a preview: also from a real measure, if the scale was wrong.")}</small>` : ""}
    ${mappa ? `<div class="fl1">${t("Vecchia Mappa", "Old Map")}</div><button class="btn sm" data-act="c3mappa">🗺️ ${t("Parti dalla vecchia Mappa", "Start from the old Map")}</button>` : ""}
    ${pianoVuoto(f) ? "" : `<div class="fl1">${esc(nomePiano(f))}</div>${isAdmin() ? `<button class="btn sm" data-act="c3spostaPiano">✋ ${t("Sposta tutto il piano…", "Move the whole floor…")}</button><small class="muted" style="display:block;margin:6px 0 10px">${t("Con la planimetria e tutto quello che c'è: per allinearlo al piano di sopra o di sotto.", "With the floor plan and everything on it: to line it up with the floor above or below.")}</small>` : ""}<button class="btn sm bad" data-act="c3svuota">🗑 ${t("Cancella il disegno di questo piano", "Delete this floor's drawing")}</button><small class="muted" style="display:block;margin-top:6px">${t("Stanze, muri, porte, finestre, mobili, scale e planimetria. ↶ Annulla lo rimette.", "Rooms, walls, doors, windows, furniture, stairs and floor plan. ↶ Undo puts it back.")}</small>`}` : ""}`;
}
/* il sottotetto (0.8.20.3): il soffitto segue le falde del tetto */
function sottotetto(f, T) {
  const man = mansarda(f), sof = man ? soffitto(f) : null, ab = sof ? abitabile(f) : null, nm = "", su = sopraDi(f), suStanze = su && piano(su).stanze.length;
  const mq = v => fnum(v, 1) + " m²";
  return `<div class="li c3mans"><div class="tx"><b>🏠 ${t("Sottotetto", "Attic")}${nm}</b><span style="white-space:normal">${t("Il soffitto segue le falde del tetto: basso vicino ai muri esterni, più alto verso il colmo.", "The ceiling follows the roof slopes: low near the outer walls, higher towards the ridge.")}</span></div>
    <button class="sw ${man ? "on" : ""}" data-act="c3mans" role="switch" aria-checked="${man}" aria-label="${t("Sottotetto", "Attic")}"><i></i></button></div>
    ${suStanze ? `<p class="small ${man ? "muted" : ""}">${man ? "ℹ️ " + t(`Sopra c'è «${esc(nomePiano(su))}»: il soffitto è inclinato solo dove sopra non ci sono stanze.`, `«${esc(nomePiano(su))}» is above: the ceiling slopes only where there are no rooms above.`)
      : t(`Di solito è l'ultimo piano, quello sotto il tetto: sopra questo c'è ancora «${esc(nomePiano(su))}».`, `It's usually the top floor, the one under the roof: «${esc(nomePiano(su))}» is still above this one.`)}</p>` : ""}
    ${man ? `${T.falde && sof?.nuovo ? `<p class="small muted">✎ ${t("Tetto su misura: l'altezza dove il tetto appoggia (la gronda) si sceglie lato per lato in «Tetto e intorno».", "Custom roof: the height where the roof rests (the eaves) is set side by side in «Roof and surroundings».")}</p>`
      : `<label class="fld1"><span>${t("Altezza dei muretti", "Knee wall height")}</span><span class="c3in2"><input inputmode="numeric" data-chg="c3mansMin" value="${Math.round(altMin(f) * 100)}" aria-label="${t("Altezza dei muretti", "Knee wall height")}"><b>cm</b></span>
      <small class="muted">${t("Dove il tetto appoggia sui muri esterni: lì il soffitto è più basso.", "Where the roof rests on the outer walls: the ceiling is lowest there.")}</small></label>`}
      ${T.tipo === "piano" ? `<p class="small c3warn">⚠️ ${t("Con il tetto piano il soffitto resta dritto: scegli «A padiglione» o «A due falde» in «Tetto e intorno».", "With a flat roof the ceiling stays level: choose «Hip» or «Gable» in «Roof and surroundings».")}</p>`
      : sof ? `<div class="c3num"><b>${fnum(sof.colmo, 2)} m</b><span>${t("al colmo", "at the ridge")}</span>${ab ? `<b>${mq(ab.alta)}</b><span>${t(`abitabili su ${mq(ab.tot)}`, `liveable of ${mq(ab.tot)}`)}</span>` : ""}</div>
        <small class="muted">${sof.nuovo ? t("Con le falde su misura. Abitabili", "With the custom slopes. Liveable") + t(" = dove il soffitto è alto almeno 1,50 m (nella pianta la linea tratteggiata).", " = where the ceiling is at least 1.50 m high (the dashed line on the plan).") : ""}${sof.nuovo ? "" : t(`Con la pendenza del tetto (${T.pend}%). Abitabili = dove il soffitto è alto almeno 1,50 m (nella pianta la linea tratteggiata).`, `With the roof pitch (${T.pend}%). Liveable = where the ceiling is at least 1.50 m high (the dashed line on the plan).`)}${sof.cap < sof.colmo ? " " + t(`Il soffitto si ferma a ${fnum(sof.cap, 2)} m: è l'altezza scritta per questo piano.`, `The ceiling stops at ${fnum(sof.cap, 2)} m: the height set for this floor.`) : ""}</small>`
      : suStanze && piano(f).stanze.length ? `<small class="muted">${t("Sopra queste stanze c'è già l'altro piano: il soffitto resta dritto. Il sottotetto va acceso sul piano sotto il tetto.", "The other floor is already above these rooms: the ceiling stays level. Turn the attic on for the floor under the roof.")}</small>`
      : `<small class="muted">${t("Disegna le stanze di questo piano: il soffitto si calcola da lì.", "Draw this floor's rooms: the ceiling is worked out from them.")}</small>`}` : ""}`;
}
ACT.c3mans = () => { const f = pianoScelto(); muta(d => { d.piani = d.piani || {}; const P = d.piani[f] = d.piani[f] || {}; if (P.mansarda) delete P.mansarda; else P.mansarda = { min: MIN0 }; }); render(true); };
CHG.c3mansMin = el => {
  const v = parseFloat(String(el.value).replace(",", ".")), f = pianoScelto();
  if (!Number.isFinite(v) || v < 30 || v > 400) { toast(t("Scrivi un numero tra 30 e 400 cm", "Type a number between 30 and 400 cm"), true); return render(true); }
  muta(d => { const P = d.piani?.[f]; if (!P?.mansarda) return false; const a = Math.round(v) / 100; if (P.mansarda.min === a) return false; P.mansarda = { ...P.mansarda, min: a }; });
  render(true);
};
ACT.c3qSet = el => { const v = el.dataset.v; sSet("c3q", v); if (v === "auto") sSet("c3qAuto", autoIniziale()); render(true); };
ACT.c3muriSet = el => { sSet("c3muri", el.dataset.v); render(true); };
ACT.c3arcoSw = () => { sSet("c3arco", arcoAcceso() ? "0" : "1"); V3?.ridisegnaCielo?.(); render(true); };
ACT.c3cieloSw = () => { sSet("c3cielo", cieloAcceso() ? "0" : "1"); V3?.ridisegnaCielo?.(); render(true); };
ACT.c3rqSw = el => { const k = el.dataset.k; sSet("c3rq_" + k, riquadroAcceso(k) ? "0" : "1"); V3?.aggiornaRiquadri?.(); render(true); };
const nordOk = v => muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; const n = ((Math.round(v) % 360) + 360) % 360; if (d.cfg.nord === n) return false; d.cfg.nord = n; });
ACT.c3nordV = el => nordOk(+el.dataset.v);
CHG.c3nord = el => { const v = parseFloat(String(el.value).replace(",", ".")); if (!Number.isFinite(v)) return render(true); nordOk(v); };
ACT.c3cfg = () => openSheet(schedaCfg);
/* 0.8.36 (#45): 📐 ridimensiona la casa e ✋ sposta tutto il piano (ridimensiona.js) */
ACT.c3ridim = () => apriRidimensiona(pianoScelto());
ACT.c3spostaPiano = () => apriSposta(pianoScelto());
ACT.c3trasp = el => { sSet("c3trasp", el.dataset.v); render(true); };
/* scegliere un tetto «di sempre» toglie le falde su misura (0.8.21.1; ↶ Annulla le rimette) */
ACT.c3tetto = el => { const via = el.dataset.k === "tipo" && !!tettoDi(cfg()).falde;
  if (muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; const x = { ...tettoDi(d.cfg) }; if (x[el.dataset.k] === el.dataset.v && !(via && el.dataset.k === "tipo")) return false; x[el.dataset.k] = el.dataset.v; if (el.dataset.k === "tipo") delete x.falde; d.cfg.tetto = x; }) && via)
    toast(t("Falde su misura tolte", "Custom slopes removed"), false, [t("Annulla", "Undo"), () => ACT.c3annulla()]); };
CHG.c3pend = el => { const v = parseFloat(String(el.value).replace(",", "."));
  if (!Number.isFinite(v) || v < 5 || v > 100) { toast(t("Scrivi una pendenza tra 5 e 100%", "Type a pitch between 5 and 100%"), true); return render(true); }
  muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; const x = { ...tettoDi(d.cfg) }; if (x.pend === Math.round(v)) return false; x.pend = Math.round(v); d.cfg.tetto = x; }); };
/* casa rialzata da terra (0.8.25): cfg.rialzo in metri, cfg.zoccolo */
CHG.c3rialzo = el => { const v = parseFloat(String(el.value).replace(",", ".") || "0");
  if (!Number.isFinite(v) || v < 0 || v > 200) { toast(t("Scrivi un numero tra 0 e 200 cm", "Type a number between 0 and 200 cm"), true); return render(true); }
  const m = Math.round(v) / 100; muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; if ((+d.cfg.rialzo || 0) === m) return false; if (m) d.cfg.rialzo = m; else delete d.cfg.rialzo; }); };
ACT.c3zoccolo = el => muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; if ((d.cfg.zoccolo || "intonaco") === el.dataset.v) return false; d.cfg.zoccolo = el.dataset.v; });
ACT.c3terreno = el => muta(d => { d.cfg = { ...CFG0, ...(d.cfg || {}) }; if (d.cfg.terreno === el.dataset.v) return false; d.cfg.terreno = el.dataset.v; });
CHG.c3altPiano = el => {
  const v = parseFloat(String(el.value).replace(",", ".")), f = pianoScelto();
  if (!String(el.value).trim() && mansarda(f)) { muta(d => { const P = d.piani?.[f]; if (!P?.alt) return false; delete P.alt; }); return; }   // sottotetto: vuoto = fino al colmo
  if (!Number.isFinite(v) || v < 180 || v > 800) { toast(t("Scrivi un numero tra 180 e 800 cm", "Type a number between 180 and 800 cm"), true); return render(true); }
  muta(d => { d.piani = d.piani || {}; const P = d.piani[f] = d.piani[f] || {}; const a = Math.round(v) / 100; if (a === +(d.cfg?.alt || CFG0.alt) && !P.mansarda) { if (!P.alt) return false; delete P.alt; } else P.alt = a; });
};
ACT.c3altPianoVia = () => { const f = pianoScelto(); muta(d => { const P = d.piani?.[f]; if (!P?.alt) return false; delete P.alt; }); };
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
  return `<div class="sh-head"><div><h3>🗺️ ${t("Parti dalla vecchia Mappa", "Start from the old Map")}</h3><div class="small muted">${esc(nomePiano(f))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <p class="small">${t("Prendo le stanze, le porte e le finestre che avevi sistemato nella vecchia pagina Mappa e le trasformo in un disegno in metri, con le aree già collegate. Dopo le aggiusti sopra la planimetria.", "I take the rooms, doors and windows you had arranged in the old Map page and turn them into a drawing in metres, with areas already linked. Then you adjust them over the floor plan.")}</p>
    <label class="fld1"><span>${t("Quanto misura una casella della Mappa", "How big one Map square is")}</span><span class="c3in2"><input inputmode="decimal" data-chg="c3casella" value="${fnum(MP.c, 2)}"><b>m</b></span><small class="muted">${t("Più o meno: guarda una stanza che conosci e quante caselle è larga.", "Roughly: look at a room you know and how many squares wide it is.")}</small></label>
    <div class="c3num"><b>${x.stanze.length}</b><span>${t("stanze", "rooms")}</span><b>${porte}</b><span>${t("porte", "doors")}</span><b>${fin}</b><span>${t("finestre", "windows")}</span>${B ? `<b>${fnum(B.x1 - B.x0, 1)} × ${fnum(B.y1 - B.y0, 1)} m</b><span>${t("la casa", "the house")}</span>` : ""}</div>
    ${pianoVuoto(f) ? "" : `<p class="note1">⚠️ ${t("Prende il posto del disegno di questo piano (la planimetria resta). ↶ Annulla lo rimette.", "It replaces this floor's drawing (the floor plan stays). ↶ Undo puts it back.")}</p>`}
    <div class="row c3rw"><button class="btn pri" data-act="c3mappaOk">✓ ${t("Usa la vecchia Mappa", "Use the old Map")}</button><button class="btn" data-act="sheetClose">${t("Annulla", "Cancel")}</button></div>`;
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
{ const v = sGet("c3tool"); if (["img", "scala", "rett", "libera", "muro", "porta", "finestra", "mobili", "scalini", "icone", "sposta", "cancella"].includes(v)) E.tool = v; }
