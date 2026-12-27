/* 'Nduja Dashboard — 🧪 Casa 3D (parte 2): la casa in 3D dal vivo (fuori da ✏️ Modifica).
   - Il modello viene da modello.js; qui ci sono la telecamera, i gesti, le luci vere, il giorno e la notte, le icone e i riquadri.
   - Gesti (OrbitControls di three.js): un dito o il tasto sinistro girano e inclinano, due dita o la rotellina ingrandiscono,
     due dita o il tasto destro spostano. Tocco su una stanza = la sua scheda; tocco lungo = la inquadra.
   - Luci: ogni luce di Home Assistant collegata a una stanza (icone.js) ha una lampadina nel 3D con il colore e la luminosità veri,
     un bagliore sul pavimento che resta dentro la stanza e, se il dispositivo regge, una luce vera che illumina muri e pavimenti.
     Il giorno e la notte vengono da sun.sun (altezza e direzione del sole, girata secondo il nord della pianta), altrimenti dall'ora.
   - Icone sopra le stanze in HTML (sempre dritte verso chi guarda, toccabili come nella plancia; tocco lungo = scheda di Home Assistant).
   - Tre livelli (questo dispositivo, ⚙️ della pagina): «alta» (ombre del sole, una luce vera per lampadina, aloni), «semplice»
     (niente ombre, una luce per stanza, meno pixel) e la pianta 2D della parte 1 come riserva. In automatico si parte dal dispositivo
     e, se i fotogrammi al secondo scendono sotto 30 mentre la casa si muove, si scende da soli di un livello.
   - Si disegna solo quando serve (gesti, animazioni, stati che cambiano) e mai con la pagina nascosta; uscendo si libera la scheda video.
   - Parte 4 (0.8.20): le scale (scale3d.js) e il buco con la ringhiera al piano di sopra; «Tutti i piani» (f = "*"): ogni piano alla sua quota
     (piani.js), staccati un po' l'uno dall'altro per guardarci dentro; 📷 la foto della vista.
   - 0.8.20.1: «🏠 Completa» (f = "#"): tutti i piani uniti alla loro quota, muri interi e il tetto sopra (tetto.js), la casa vista da fuori. */
import * as THREE from "../vendor/three/three.module.min.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import { S, ACT, UI, AREAS, VERS, isAdmin, t, esc, fnum, sGet, sSet, toast, patch, isOn, ok, nm, attr, moreInfo, svc, menoMoto, leggera, render, go, visible, lightsOn, luciContate, roomTempSrc, openSheet, LOC } from "../core.js";
import { coloreDi, iconaPiccola } from "../luce.js";
import { momentiBottoni } from "../momenti.js";
import * as G from "./geometria.js";
import { D, piano, cfg, muta, VISTA } from "./dati.js";
import { costruisci, materiali, liberaMateriali, apriAnte, bagliore, VARCHI } from "./modello.js";
import { luciPiano, datiStanza, posIcone, posTapp, livelloCo2, tapparelle, nascosta, dispPiano, attivoDisp, testoDisp } from "./icone.js";
import { qualita, qualitaScelta, modoMuri, riquadroAcceso, senzaWebgl, cieloAcceso, arcoAcceso } from "./livello.js";
import { costruisciArredo, materialiMobili } from "./mobili3d.js";
import { mobiliDi, aggancia as appoggia, puntoGira, normAng, rad, cima, stanzaIn } from "./arreda.js";
import { A, POSA, pannello, conflitti, elettroAcceso, elettroStato, scalda, climaModo, robotPulisce, flussoClima, fvW, batW, batSoc, wbStato, invStato, irrAttiva, bagnato, vmcAccesa, lamelleAperte, termostatoStanza } from "./arredaui.js";
import { misure, def, doppiaLuce, luciDi, opzioni, campoFv, settore, PASSO_GOCCE } from "./catalogo.js";
import { disegnati, quote, altezza, salita, sotto, solaio, sopra as sopraDi, rialzo } from "./piani.js";
import { scaleDi, forma, saleSu } from "./scale.js";
import { costruisciScale, ringhiere, materialiScale } from "./scale3d.js";
import { daTerraScala, nManoGradini } from "./scale.js";
import { costruisciTetto } from "./tetto.js";
import { soffitto, pianoTetto } from "./falde.js";
import { apertura as aperturaLuc } from "./lucernari.js";
import { costruisciLucernari, costruisciSoffitto } from "./sottotetto3d.js";
import { misureAccese, altezzeMuri, testoAltezza, lineeSoffitto, puntoScritta, suMisure, m2 } from "./misure.js";
import { curva, regole, spessoreTetto } from "./falde.js";
import "./sezione.js";
import { luna as posLuna, fase as faseLuna, dove, disegna as disegnaCielo, sole as posSole, giro as giroAstro } from "./cielo.js";

const cl = (v, a, b) => Math.max(a, Math.min(b, v));

/* ================= stato della vista ================= */
export const V = { el: null, f: null, q: null, modo: null, dati: null, renderer: null, scene: null, camera: null, controls: null, M: null, mod: null,
  luci: [], pool: [], ancore: [], anim: [], fps: null, ver: -1, tema: null, cielo: null, intro: null };
let raf = 0, catena = false, RO = null, togliMis = null;

/** monta la vista dentro el (contenitore data-keep della pagina) */
export function monta(el, f) {
  const q = qualita();
  if (V.arreda) A.ridisegna = ridisegnaArreda;
  if (V.el !== el || V.q !== q || !V.renderer) { smonta(); if (!avvia(el, q)) return false; }
  if (V.gen !== VISTA.gen) { if (V.gen != null) V.camPronta = false; V.gen = VISTA.gen; }   // 0.8.36: casa ridimensionata o spostata: si riparte dalla casa intera
  if (V.f !== f || V.dati !== D.dati || V.modo !== modoMuri()) { if (V.f !== f) V.camPronta = false; V.f = f; if ((f === "*" || f === "#") && V.arreda) { V.arreda = false; A.sel = null; } ricostruisci(); }
  statiCambiati();
  return true;
}
/** toglie tutto e libera la scheda video (uscendo dalla pagina) */
export function smonta() {
  cancelAnimationFrame(raf); raf = 0; RO?.disconnect(); RO = null; UI.fluiditaPropria = false; clearTimeout(giroT); giroT = 0; clearTimeout(ariaT); ariaT = 0;
  if (V.mod) { V.scene?.remove(V.mod.gruppo); V.mod.libera(); V.mod = null; }
  togliSelezione(); togliArredo(); V.MM?.libera(); V.MM = null; V.MS?.libera(); V.MS = null;
  togliLuci();
  if (V.M) { liberaMateriali(V.M); V.M = null; }
  TENUI.forEach(m => m.dispose()); TENUI.clear();
  V.controls?.dispose();
  if (V.renderer) { V.renderer.dispose(); try { V.renderer.forceContextLoss(); } catch {} V.renderer.domElement.remove(); }
  Object.assign(V, { el: null, renderer: null, scene: null, camera: null, controls: null, q: null, modo: null, dati: null, f: null, ancore: [], anim: [], ver: -1, intro: null, camPronta: false, dx: 0, dimensioni: null, arreda: false, giri: [], arie: [], completa: false, sky: null, skyK: "" });
}

/* ---------- avvio: renderer, telecamera, gesti ---------- */
function avvia(el, q) {
  el.innerHTML = `<div class="c33"><div class="c33tela"><div class="c33ov" aria-live="off"></div>
    <div class="c33bar"><button class="c33b" data-act="c3vista" data-v="rimetti" title="${t("Rimetti la vista", "Reset the view")}" aria-label="${t("Rimetti la vista", "Reset the view")}">⤢</button>
      <button class="c33b c33ar" data-act="c3arreda" aria-pressed="false" title="${t("Arreda: metti, sposta e gira i mobili", "Furnish: place, move and turn furniture")}" aria-label="${t("Arreda", "Furnish")}">🛋️</button>
      <button class="c33b" data-act="c3foto" title="${t("Fotografa la vista (PNG)", "Take a picture of the view (PNG)")}" aria-label="${t("Fotografa la vista", "Take a picture of the view")}">📷</button>
      <button class="c33b c33mis" data-act="c3misSw" aria-pressed="false" title="${t("Misure: altezze dei muri, colmo, linee a 1,50 m", "Measures: wall heights, ridge, lines at 1.50 m")}" aria-label="${t("Misure", "Measures")}" hidden>📏</button>
      <button class="c33b" data-act="c3sezione" title="${t("Sezione: la casa tagliata e vista di lato", "Section: the home cut and seen from the side")}" aria-label="${t("Sezione", "Section")}">✂️</button>
      <button class="c33b c33nomi" data-act="c3nomiSw" aria-pressed="true" title="${t("Nomi delle stanze", "Room names")}" aria-label="${t("Nomi delle stanze", "Room names")}">🏷️</button>
      <button class="c33b c33chip" data-act="c3chipSw" aria-pressed="true" title="${t("Temperatura, clima, presenza e tapparelle nelle stanze", "Temperature, climate, presence and covers in the rooms")}" aria-label="${t("Dati delle stanze", "Room data")}">🌡️</button>
      <div class="seg c33seg">${[["alto", "⬇", t("Dall'alto", "From above")], ["iso", "◇", t("Isometrica", "Isometric")], ["stanza", "▭", t("Per stanza", "By room")]].map(([k, i, n]) => `<button data-act="c3vista" data-v="${k}"><span aria-hidden="true">${i}</span> ${n}</button>`).join("")}</div>
      <span class="c33hint">${t("Tocco lungo su una stanza per inquadrarla", "Long-press a room to frame it")}</span></div>
    <div class="c33st" hidden></div>
    <div class="c3zoom c33z"><button data-act="c3zoom3" data-v="0.75" aria-label="${t("Ingrandisci", "Zoom in")}">＋</button><button data-act="c3zoom3" data-v="1.33" aria-label="${t("Rimpicciolisci", "Zoom out")}">−</button></div>
    <div class="c33rq"></div><div class="c33man"></div><aside class="c33pan" hidden></aside></div><div class="c33sotto"></div></div>`;
  const tela = el.querySelector(".c33tela");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: q === "alta", alpha: true, powerPreference: q === "alta" ? "high-performance" : "low-power" });
  } catch (e) {
    console.warn("casa3d webgl", e); senzaWebgl();
    toast(t("Questo dispositivo non riesce a disegnare in 3D: ti mostro la pianta 2D.", "This device can't draw in 3D: showing the 2D plan."), true);
    setTimeout(() => render(true), 0); return false;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === "alta" ? 2 : 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = q === "alta"; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  const cv = renderer.domElement; cv.className = "c33cv"; tela.prepend(cv);
  const sky = document.createElement("canvas"); sky.className = "c33sky"; sky.setAttribute("aria-hidden", "true"); tela.prepend(sky);   /* ☀️ sole, luna e stelle dietro la casa (0.8.28) */
  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  cv.addEventListener("webglcontextrestored", () => { V.dati = null; ricostruisci(); });

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .1, 400);
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8a7d6b, 1), sole = new THREE.DirectionalLight(0xfff4e5, 2), luna = new THREE.DirectionalLight(0x8fa8ff, 0);
  sole.castShadow = q === "alta"; sole.shadow.mapSize.set(2048, 2048); sole.shadow.bias = -.0004; sole.shadow.normalBias = .02;
  scene.add(hemi, sole, sole.target, luna, luna.target);

  const controls = new OrbitControls(camera, cv);
  Object.assign(controls, { enableDamping: !menoMoto(), dampingFactor: .12, screenSpacePanning: false, maxPolarAngle: 1.38, minPolarAngle: 0, minDistance: 1.5, zoomToCursor: true, rotateSpeed: .8 });
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.addEventListener("change", chiedi);
  controls.addEventListener("start", () => { V.anim = V.anim.filter(a => a.tipo !== "cam"); V.intro = null; el.querySelector(".c33hint")?.classList.add("via"); });
  controls.addEventListener("end", salvaCamera);

  Object.assign(V, { el, q, renderer, scene, camera, controls, hemi, sole, luna, sky, M: materiali(), MM: materialiMobili(), MS: materialiScale(), fps: null, skyK: "" });
  UI.fluiditaPropria = true;   // la misura della plancia (fluido.js) aspetta: qui gli fps li conto e li regolo io
  toccoStanze(cv); trascinaRiquadri(tela); inoltraGesti(el.querySelector(".c33ov"), cv); gestiMobili(tela, cv);
  RO = new ResizeObserver(() => { misura(); V.dimensioni = null; if (V.mod) icone(); chiedi(); posizionaRiquadri(); }); RO.observe(tela);   // con un'altra larghezza cambiano anche le scritte
  togliMis?.(); togliMis = suMisure(() => { if (!V.mod) return; lineeMisure(); icone(); chiedi(); });
  misura();
  return true;
}
function misura() {
  const tela = V.el?.querySelector(".c33tela"); if (!tela || !V.renderer) return;
  const w = tela.clientWidth || 800, h = tela.clientHeight || 500;
  V.renderer.setSize(w, h, false); V.camera.aspect = w / h; V.W = w; V.H = h;
  if (V.dx) V.camera.setViewOffset(w, h, V.dx, 0, w, h);
  V.camera.updateProjectionMatrix();
}

/* ---------- il modello: si rifà quando cambia il disegno, il piano, il modo dei muri o il livello ---------- */
/**
 * Un piano: il modello (muri, pavimenti con il buco delle scale che arrivano da sotto), le scale che partono da qui,
 * la ringhiera intorno al buco e i mobili, in un gruppo alla quota y.
 */
function parte(f, y, modo, alta, c, base, spesso = false) {
  /* sottotetto (0.8.20.3): i muri salgono fino al soffitto inclinato (nella «Completa» poco sotto le tegole, che stanno sulla stessa superficie) */
  const sof = soffitto(f), P = piano(f), alt = sof ? sof.max : altezza(f), giu = sotto(f), Ls = giu ? scaleDi(piano(giu)).filter(saleSu) : [], hs = giu ? salita(giu) : 0;
  const ter = base && ["prato", "cortile"].includes(c.terreno) ? c.terreno : null;
  /* casa rialzata (0.8.25): solo il piano a quota 0 */
  const r = base && (quote().get(f) ?? 0) === 0 ? rialzo() : 0;
  const mod = costruisci(P, c, modo, V.M, { ombre: alta, aniso: Math.min(8, V.renderer.capabilities.getMaxAnisotropy()), alt, buchi: Ls.map(sc => forma(sc, hs).pts), terreno: ter, ...(spesso ? { solaio: Math.max(.12, solaio()) } : {}),
    ...(r ? { rialzo: r, zoccolo: c.zoccolo } : {}),
    ...(sof ? { soffitto: V.completa ? sof.hc : sof.h } : {}) });
  const taglio = modo === "tagliata" ? mod.H : null;
  /* nella «Completa» una scala dell'ultimo piano (che sale verso il tetto) si ferma al soffitto: niente pezzi che bucano il tetto */
  /* casa rialzata (0.8.25): i «gradini» fuori dalle stanze al chiuso partono da terra e arrivano al pavimento; senza un numero scelto a mano,
     quanti gradini lo dice il rialzo (alzata di circa 17 cm). Quelli con il numero scelto restano come sono */
  /* 0.8.28.2: sc.terra = true li fa partire da terra anche col numero scelto (l'alzata la dà il rialzo), false mai */
  const SC = scaleDi(P), muriP = G.muri(P, c).muri, daTerra = r ? SC.filter(sc => daTerraScala(sc, P)) : [];
  const sca = costruisciScale(daTerra.length ? SC.filter(sc => !daTerra.includes(sc)) : SC, salita(f), V.MS, V.completa && !sopraDi(f) ? { taglio: alt - .05, ombre: alta, fantasmi: false, muri: muriP } : { taglio, ombre: alta, muri: muriP });
  const scaT = daTerra.length ? costruisciScale(daTerra.map(sc => { const k = Math.max(1, Math.round(r / .17)); return { ...sc, n: sc.terra === true && nManoGradini(sc) ? nManoGradini(sc) : k, alz: r / (sc.terra === true && nManoGradini(sc) ? nManoGradini(sc) : k) }; }), r, V.MS, { ombre: alta, muri: muriP }) : null;
  if (scaT) scaT.gruppo.position.y = -r;
  const rin = ringhiere(Ls, hs, mod.fori, muriP, V.MS, { alt, modo });
  /* un piano da solo: nel buco si vedono gli ultimi gradini della scala che sale da sotto (solo quelli che cadono in un buco aperto) */
  let vano = null;
  if (!V.tutti && Ls.length) {
    const L2 = Ls.filter(sc => { const p0 = forma(sc, hs).pts; return mod.fori.some(b => b.length === p0.length && b.every((q, i) => G.dist(q, p0[i]) < 1e-6)); });
    if (L2.length) { vano = costruisciScale(L2, hs, V.MS, { ombre: alta, da: hs - .75 }); vano.gruppo.position.y = -hs; }
  }
  /* nella «Completa» la casa si guarda da fuori: i mobili non si vedono (e non bucano il tetto se sono più alti del soffitto inclinato) */
  /* nella casa vista da fuori: solo quello che sta fuori (0.8.24.3: pergole, tende da sole, gazebo, ombrelloni…) */
  /* 0.8.29.3: nella «Completa» anche l'energia (pannelli, wallbox…); i pannelli sul tetto dell'ultimo piano si vedono solo lì, sopra le tegole */
  const sulTetto = m => def(m.k)?.fv && opzioni(def(m.k), m).mont === "tetto" && f === pianoTetto();
  const arr = costruisciArredo(V.completa ? { ...P, mobili: (P.mobili || []).filter(m => ["esterno", "fuori", "energia"].includes(def(m.k)?.cat)) } : { ...P, mobili: (P.mobili || []).filter(m => !sulTetto(m)) }, V.MM, { taglio, ombre: alta, semplice: !alta });
  const g = new THREE.Group(); g.position.y = y; g.add(mod.gruppo, sca.gruppo, rin.gruppo, arr.gruppo); if (vano) g.add(vano.gruppo); if (scaT) g.add(scaT.gruppo);
  /* sottotetto: i lucernari sulla falda e, guardandolo da solo con i muri interi, il soffitto inclinato appena accennato */
  const luc = sof && modo !== "pavimenti" ? costruisciLucernari(P, sof, V.M, { ombre: alta }) : null; if (luc) g.add(luc.gruppo);
  /* con le falde su misura le tegole stanno sopra il soffitto dello spessore del tetto: nella «Completa» i lucernari salgono con loro */
  if (luc && V.completa && sof.nuovo) { const RG = regole(); if (RG) luc.gruppo.position.y += spessoreTetto(RG, c); }
  const cielo = sof && modo === "intera" && !V.completa ? costruisciSoffitto(P, sof) : null; if (cielo) g.add(cielo.mesh);
  for (const it of luc?.items || []) if (it.l.ent) mod.sensori.push({ ap: { ent: it.l.ent }, c: it.c, porta: false });
  for (const x of mod.stanze.values()) { x.y = y; x.f = f; x.H = mod.H; }
  for (const x of mod.sensori) { x.y = y; x.H = mod.H; }
  for (const x of mod.mobili) x.yb = y;   // 0.8.28.3: il piano del cancello o del garage (per il pulsante sopra)
  return { f, P, y, mod, arr, g, alt, sof, luc, libera: () => { mod.libera(); sca.libera(); scaT?.libera(); rin.libera(); vano?.libera(); luc?.libera(); cielo?.libera(); } };
}
function ricostruisci() {
  if (!V.renderer) return;
  const c = cfg(), completa = V.f === "#", modo = completa ? "intera" : modoMuri(), alta = V.q === "alta", tutti = V.f === "*" || completa;
  togliModello(); togliLuci(); TENUI.forEach(m => m.dispose()); TENUI.clear();
  /* i piani da mostrare e a che altezza: uno solo a terra, oppure tutti alla loro quota (più un distacco se «esplosa») */
  const F = tutti ? disegnati() : [V.f], Q = quote(), esp = V.f === "*", gap = esp ? Math.max(2.2, (+c.alt || 2.7) * .9) : 0; V.tutti = tutti; V.completa = completa;
  const base = F.find(f => (Q.get(f) ?? 0) === 0) ?? F[0];
  /* con tutti i piani, sotto ogni piano (tranne il più basso) il solaio intero: tra un piano e l'altro non resta il vuoto */
  /* i piani allo stesso livello di Home Assistant (la casa e il giardino) stanno alla stessa quota: stesso posto anche nell'esplosa, niente solaio sotto */
  const QQ = [...new Set(F.map(f => Q.get(f) ?? 0))].sort((a, b) => a - b), rango = f => QQ.indexOf(Q.get(f) ?? 0);
  const parti = F.map(f => parte(f, tutti ? (Q.get(f) ?? 0) + rango(f) * gap : 0, modo, alta, c, f === base, tutti && rango(f) > 0));
  const gruppo = new THREE.Group(); parti.forEach(x => gruppo.add(x.g));
  /* in «esplosa» una linea tratteggiata unisce la cima di ogni scala al buco del piano di sopra */
  const linee = esp ? collegamenti(parti) : null; if (linee) gruppo.add(linee);
  /* 🏠 la casa completa: il tetto sopra (tetto.js) */
  const tetto = completa ? costruisciTetto(parti.map(x => ({ P: x.P, y: x.y, alt: x.sof ? x.sof.min : x.alt, f: x.f })), c, { ombre: alta }) : null; if (tetto) gruppo.add(tetto.gruppo);
  if (tetto) pannelliSulTetto(parti, tetto);
  const stanze = new Map(); parti.forEach(x => x.mod.stanze.forEach((v, k) => stanze.set(k, v)));
  const Bs = parti.map(x => x.mod.B), B = { x0: Math.min(...Bs.map(b => b.x0)), y0: Math.min(...Bs.map(b => b.y0)), x1: Math.max(...Bs.map(b => b.x1)), y1: Math.max(...Bs.map(b => b.y1)) };
  V.mod = { gruppo, stanze, B, muri: parti.flatMap(x => x.mod.muri), mobili: parti.flatMap(x => x.mod.mobili), tapp: parti.flatMap(x => x.mod.tapp), luc: parti.flatMap(x => x.luc?.items || []), sensori: parti.flatMap(x => x.mod.sensori),
    H: Math.max(...parti.map(x => x.y + x.mod.H), tetto?.top ?? -Infinity), y0: Math.min(...parti.map(x => x.y)), alt: parti[0].mod.alt, linee, tetto,
    libera: () => { parti.forEach(x => x.libera()); tetto?.libera(); if (linee) { linee.geometry.dispose(); linee.material.dispose(); } } };
  V.parti = parti;
  /* 🔥 0.8.49 (#54): il riscaldamento a pavimento: sopra il pavimento delle stanze che lo hanno, i tubi a serpentina (accesi solo mentre il termostato scalda) */
  V.risc = [];
  if (!completa) for (const x of stanze.values()) {
    if (!x.s.risc || G.fuoriDi(x.s)) continue;
    const geo = x.geo.clone(), mat = new THREE.MeshStandardMaterial({ color: 0x000000, map: texTubi(), emissive: 0xff5a1e, emissiveMap: texTubi(), emissiveIntensity: 1.2, transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(geo, mat); mesh.position.y = (x.y || 0) + .004; mesh.raycast = () => {}; mesh.visible = false; mesh.renderOrder = 2; gruppo.add(mesh);
    V.risc.push({ s: x.s, mesh, geo, mat });
  }
  { const lib = V.mod.libera; V.mod.libera = () => { lib(); for (const r of V.risc || []) { r.geo.dispose(); r.mat.dispose(); } V.risc = []; }; }
  V.scene.add(gruppo);
  /* i mobili (parte 3): tagliati come i muri nella vista «Tagliata»; un solo elenco per gli stati e per «Arreda» */
  const items = new Map(); parti.forEach(x => x.arr.items.forEach((v, k) => items.set(k, v)));
  V.arr = { gruppo: parti[0].arr.gruppo, items, libera: () => parti.forEach(x => x.arr.libera()) };
  V.dati = D.dati; V.modo = modo; V.P = parti[0].P;
  /* le luci: lampadina, bagliore sul pavimento e (secondo il livello) una luce vera per lampadina o per stanza */
  const hLdi = x => modo === "intera" ? x.mod.alt - .3 : modo === "pavimenti" ? 1.1 : x.mod.H + .32;
  V.hL = hLdi(parti[0]); V.luci = [];
  const sfera = new THREE.SphereGeometry(.075, 16, 12);
  V.gLuci = new THREE.Group(); V.geoLuci = [sfera];
  for (const pz of parti) for (const l of luciPiano(pz.P).filter(l => pz.mod.stanze.has(l.st))) {
    const x = pz.mod.stanze.get(l.st), mat = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: .35, emissive: 0x000000 });
    /* una luce collegata a una lampada (parte 3) sta nel paralume: niente lampadina sferica, si accende il paralume */
    l.hh = l.h ?? (pz.sof && modo === "intera" ? Math.max(.9, Math.min(hLdi(pz), pz.sof.h(l.p) - .3)) : hLdi(pz)); l.y = pz.y;
    const sf = new THREE.Mesh(sfera, mat); sf.position.set(l.p[0], l.hh + l.y, l.p[1]); sf.visible = !l.lampada; V.gLuci.add(sf);
    const gl = bagliore(x.geo); gl.position.y += l.y; V.gLuci.add(gl);
    let al = null; if (alta && !l.lampada) { al = new THREE.Sprite(new THREE.SpriteMaterial({ map: texAlone(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); al.position.copy(sf.position); al.scale.setScalar(.9); al.visible = false; V.gLuci.add(al); }
    Object.assign(l, { sf, gl, al, raggio: Math.max(1.4, Math.min(4.5, Math.hypot(x.B.x1 - x.B.x0, x.B.y1 - x.B.y0) * .55)) });
    V.luci.push(l);
  }
  V.perLuce = alta && V.luci.length <= 16;
  const nStanze = new Set(V.luci.map(l => l.st)).size, nPool = V.perLuce ? V.luci.length : Math.min(nStanze, alta ? 12 : 6);
  V.pool = Array.from({ length: nPool }, () => { const p = new THREE.PointLight(0xffc070, 0, 6, 2); V.gLuci.add(p); return p; });
  V.scene.add(V.gLuci);
  /* il sole e le sue ombre coprono tutta la casa (anche in altezza, con tutti i piani) */
  const R = Math.max(Math.hypot(B.x1 - B.x0, B.y1 - B.y0) / 2, (V.mod.H - V.mod.y0) / 2) + 1.5 + (["prato", "cortile"].includes(c.terreno) ? 3.5 : 0);
  V.centro = new THREE.Vector3((B.x0 + B.x1) / 2, tutti ? (V.mod.y0 + V.mod.H) / 2 - 1 : 0, (B.y0 + B.y1) / 2); V.R = R;
  const sc = V.sole.shadow.camera; Object.assign(sc, { left: -R, right: R, top: R, bottom: -R, near: .5, far: R * 4 }); sc.updateProjectionMatrix();
  V.controls.maxDistance = R * 7;
  /* telecamera: quella lasciata l'ultima volta su questo piano, altrimenti un'entrata dolce verso l'isometrica */
  if (!V.camPronta) { riquadri(); if (!rimettiCamera()) intro(); V.camPronta = true; }   // prima i riquadri: la casa si inquadra nel posto libero
  V.anim = V.anim.filter(a => a.tipo === "cam"); for (const mo of V.mod.mobili) mo.f = -1;
  V.ver = -1; statiCambiati();
  V.el.querySelector(".c33hint").textContent = completa ? t("La casa vista da fuori: scegli un piano o «Piani» per guardarci dentro", "The home seen from outside: pick a floor or «Floors» to look inside") : t("Tocco lungo su una stanza per inquadrarla", "Long-press a room to frame it");
  V.el.querySelector(".c33ar").hidden = tutti || !isAdmin();   // arredare cambia il disegno: solo gli amministratori
  lineeMisure();
  if (V.arreda) { pannello3d(); selezione3d(); }
}
/** le linee tratteggiate tra la cima delle scale e il piano di sopra (solo con i piani staccati) */
function collegamenti(parti) {
  const pos = [];
  for (let i = 1; i < parti.length; i++) {
    const su = parti[i], giu = parti.find(x => x.f === sotto(su.f)); if (!giu) continue;
    const h = salita(giu.f);
    for (const sc of scaleDi(giu.P).filter(saleSu)) { const F = forma(sc, h); for (const p of F.arrivo) pos.push(p[0], giu.y + h, p[1], p[0], su.y, p[1]); }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const L = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: 0x8fb3e0, dashSize: .12, gapSize: .09, transparent: true, opacity: .8 })); L.computeLineDistances(); return L;
}
/* ☀️ 0.8.29.3: i pannelli «sul tetto» si appoggiano sulla falda: l'altezza del tetto sotto il centro e sotto i bordi dà la quota e le due pendenze */
function pannelliSulTetto(parti, tetto) {
  if (!tetto.quota) return;
  for (const pz of parti) for (const it of pz.arr.items.values()) {
    if (!it.D?.fv || opzioni(it.D, it.m).mont !== "tetto") continue;
    const x = misure(it.m), a = rad(+it.m.a || 0), u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)], c = [it.m.x, it.m.y];
    const q = (du, dv) => tetto.quota([c[0] + u[0] * du + v[0] * dv, c[1] + u[1] * du + v[1] * dv]);
    const h0 = q(0, 0); if (h0 == null) continue;
    const hb = q(0, -x.d / 2 + .05) ?? h0, hf = q(0, x.d / 2 - .05) ?? h0, hl = q(-x.w / 2 + .05, 0) ?? h0, hr = q(x.w / 2 - .05, 0) ?? h0;
    const tx = Math.atan2(hb - hf, x.d - .1), tz = Math.atan2(hr - hl, x.w - .1);
    it.g.rotation.order = "YXZ"; it.g.rotation.x = tx; it.g.rotation.z = tz; it.g.position.y = h0 - pz.y + .03 - .01;
    it.tetto = true;
  }
}
function togliModello() { togliMisure(); V.arr?.libera(); if (V.mod) { V.scene?.remove(V.mod.gruppo); V.mod.libera(); V.mod = null; } V.arr = null; V.giri = []; V.parti = []; }

/* ================= 📏 misure (0.8.21.1): sul pavimento le linee a 1,50 m e «in piedi», il colmo; le scritte stanno in icone() ================= */
/** si vedono nel sottotetto da solo e in «▦ Piani» */
const misureQui = () => !!V.parti?.length && V.f !== "#" && (V.f === "*" || V.parti.some(x => x.sof));
function togliMisure() { if (V.gMis) { V.scene?.remove(V.gMis); V.gMis.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); V.gMis = null; } }
function lineeMisure() {
  togliMisure();
  const b = V.el?.querySelector(".c33mis"); if (b) { b.hidden = !misureQui(); b.setAttribute("aria-pressed", String(misureAccese())); b.classList.toggle("on", misureAccese()); }
  if (!misureAccese() || !misureQui()) return;
  const g = new THREE.Group(), linea = (pezzi, y, col, tratteggio) => { if (!pezzi.length) return; const pos = []; for (const [a, b2] of pezzi) pos.push(a[0], y, a[1], b2[0], y, b2[1]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const L = new THREE.LineSegments(geo, tratteggio ? new THREE.LineDashedMaterial({ color: col, dashSize: .14, gapSize: .09, depthTest: false, transparent: true }) : new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true }));
    if (tratteggio) L.computeLineDistances(); L.renderOrder = 8; g.add(L); };
  for (const pz of V.parti) {
    if (!pz.sof) continue;
    for (const x of lineeSoffitto(pz.sof)) linea(x.L, pz.y + .02, x.c === "h150" ? 0xff9f0a : 0x40c8e0, true);
    const cm = curva({ g: pz.sof.g, cap: Infinity }, pz.sof.g.top - .03); linea(cm, pz.y + pz.sof.g.top, 0xc0623f, false);
  }
  V.gMis = g; V.scene.add(g);
}
/** le scritte delle misure: { ANC, out } da aggiungere alle icone */
function scritteMisure(ANC, out) {
  if (!misureAccese() || !misureQui()) return;
  const v3_ = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const pz of V.parti) {
    if (pz.sof) {
      for (const w of altezzeMuri(pz.P, pz.sof, pz.sof.max)) { if (Math.max(w.ha, w.hb) < .05) continue; const c = G.lerp(w.a, w.b, .5);
        ANC.push({ v: v3_(c[0], pz.y + w.hm + .16, c[1]), y: pz.y, mis: [v3_(w.a[0], pz.y + w.ha, w.a[1]), v3_(w.b[0], pz.y + w.hb, w.b[1])], lim: 64 });
        out.push(`<span class="c33m" data-k="${ANC.length - 1}">${testoAltezza(w.ha, w.hb)}</span>`); }
      for (const x of lineeSoffitto(pz.sof)) { const p = puntoScritta(x.L); if (!p) continue;
        ANC.push({ v: v3_(p.p[0], pz.y + .05, p.p[1]), y: pz.y, mis: [v3_(p.p[0] - p.u[0] * p.l / 2, pz.y, p.p[1] - p.u[1] * p.l / 2), v3_(p.p[0] + p.u[0] * p.l / 2, pz.y, p.p[1] + p.u[1] * p.l / 2)], lim: 50 });
        out.push(`<span class="c33m ${x.c}" data-k="${ANC.length - 1}">${m2(x.h)}</span>`); }
      const cm = curva({ g: pz.sof.g, cap: Infinity }, pz.sof.g.top - .03).flat(); if (cm.length) { const c = [cm.reduce((s, q) => s + q[0], 0) / cm.length, cm.reduce((s, q) => s + q[1], 0) / cm.length];
        ANC.push({ v: v3_(c[0], pz.y + pz.sof.g.top + .2, c[1]), y: pz.y }); out.push(`<span class="c33m co" data-k="${ANC.length - 1}">${t("colmo", "ridge")} ${m2(pz.sof.g.top)}</span>`); }
    } else {
      /* un piano normale in «Piani»: la sua altezza sul muro esterno più lungo */
      const L = altezzeMuri(pz.P, null, pz.alt).filter(w => w.est).sort((a, b) => b.L - a.L)[0]; if (!L) continue; const c = G.lerp(L.a, L.b, .5);
      ANC.push({ v: v3_(c[0], pz.y + L.hm + .16, c[1]), y: pz.y, mis: [v3_(L.a[0], pz.y + L.ha, L.a[1]), v3_(L.b[0], pz.y + L.hb, L.b[1])], lim: 64 });
      out.push(`<span class="c33m" data-k="${ANC.length - 1}">${testoAltezza(L.ha, L.hb)}</span>`);
    }
  }
}
function togliArredo() { if (!V.arr) return; V.arr.libera(); V.arr = null; V.giri = []; V.arie = []; }
function togliLuci() {
  if (!V.gLuci) return;
  V.scene?.remove(V.gLuci);
  /* materiali delle lampadine, dei bagliori e degli aloni (uno per luce); le forme dei bagliori sono del modello e le libera lui */
  V.gLuci.traverse(o => { o.material?.dispose?.(); if (o.isLight) o.dispose?.(); });
  V.geoLuci?.forEach(g => g.dispose()); V.gLuci = null; V.pool = []; V.luci = [];
}
let ALONE = null;
function texAlone() {
  if (ALONE) return ALONE;
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.25, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  ALONE = new THREE.CanvasTexture(c); ALONE.colorSpace = THREE.SRGBColorSpace; return ALONE;
}

/* ================= stati veri: luci, sole, porte, tapparelle, icone ================= */
/** chiamata a ogni disegno della pagina: aggiorna solo se uno stato (o il tema) è cambiato */
export function statiCambiati() {
  if (!V.renderer || !V.mod) return;
  const tema = document.body.classList.contains("light");
  if (V.ver === VERS.ver && V.tema === tema) return;
  if (V.tema !== tema) V.dimensioni = null;
  V.ver = VERS.ver; V.tema = tema;
  giornoNotte(); luciVere(); porte(); statiMobili(); riscalda(); icone(); riquadri(); chiedi();
}
/* 🔥 0.8.49 (#54): i tubi del pavimento: visibili e pulsanti mentre il termostato della stanza scalda */
function riscalda() {
  let pulsano = false;
  for (const r of V.risc || []) { const on = scalda(termostatoStanza(r.s)); r.mesh.visible = on; if (on) { V.pulsa = [...(V.pulsa || []), r.mat]; pulsano = true; } }
  if (pulsano && !menoMoto()) pulsa();
}
let TUBI = null;
/** la serpentina dei tubi: righe calde ogni 15 cm con le curve, su fondo trasparente (si ripete ogni 0,9 m) */
function texTubi() {
  if (TUBI) return TUBI;
  const n = 256, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d"), p = n / 6;
  g.strokeStyle = "rgba(255,190,140,1)"; g.lineWidth = n / 40; g.lineCap = "round"; g.globalAlpha = .9;
  g.beginPath(); for (let i = 0; i < 6; i++) { const y = p * (i + .5); g.moveTo(p * .5, y); g.lineTo(n - p * .5, y); } g.stroke();
  g.beginPath(); for (let i = 0; i < 6; i += 2) { g.moveTo(n - p * .5, p * (i + .5)); g.arc(n - p * .5, p * (i + 1), p / 2, -Math.PI / 2, Math.PI / 2); }
  for (let i = 1; i < 6; i += 2) { const y0 = p * (i + .5), y1 = p * ((i + 1) % 6 + .5); if (i === 5) { g.moveTo(p * .5, y0); g.lineTo(0, y0); g.moveTo(p * .5, p * .5); g.lineTo(0, p * .5); } else { g.moveTo(p * .5, y0); g.arc(p * .5, y0 + p / 2, p / 2, -Math.PI / 2, Math.PI / 2, true); } } g.stroke();
  TUBI = new THREE.CanvasTexture(c); TUBI.wrapS = TUBI.wrapT = THREE.RepeatWrapping; TUBI.repeat.set(1 / .9, 1 / .9); TUBI.colorSpace = THREE.SRGBColorSpace; return TUBI;
}
/* il sole: altezza e direzione da sun.sun; il nord della pianta da ⚙️ (cfg.nord, 0 = in alto) */
function giornoNotte() {
  let el = +attr("sun.sun", "elevation"), az = +attr("sun.sun", "azimuth");
  if (!Number.isFinite(el) || !Number.isFinite(az)) { const d = new Date(), h = d.getHours() + d.getMinutes() / 60; el = 55 * Math.sin((h - 6.5) / 13 * Math.PI); az = 90 + (h - 6.5) * 14; }
  const f = cl((el + 4) / 22, 0, 1), nord = (+cfg().nord || 0) * Math.PI / 180, a = az * Math.PI / 180;
  const N = [Math.sin(nord), -Math.cos(nord)], E = [Math.cos(nord), Math.sin(nord)], dir = [N[0] * Math.cos(a) + E[0] * Math.sin(a), N[1] * Math.cos(a) + E[1] * Math.sin(a)];
  const e = Math.max(.12, el * Math.PI / 180), D_ = V.R * 2, C = V.centro;
  V.sole.position.set(C.x + dir[0] * Math.cos(e) * D_, Math.sin(e) * D_, C.z + dir[1] * Math.cos(e) * D_); V.sole.target.position.copy(C);
  V.sole.intensity = 2.8 * f; V.sole.color.setHSL(.09, .9 - .55 * cl(el / 30, 0, 1), .5 + .42 * cl(el / 30, 0, 1));
  V.sole.castShadow = V.q === "alta" && f > .05;
  /* la luna (0.8.28): dalla sua direzione vera quando è sopra l'orizzonte, altrimenti dall'alto come prima */
  const lu = posLuna(DATA_PROVA || new Date()); lu.eta = faseLuna(lu.eta);
  if (lu.el > 5) { const dl = dirCielo(lu.az), el2 = lu.el * Math.PI / 180; V.luna.position.set(C.x + dl[0] * Math.cos(el2) * D_, Math.sin(el2) * D_, C.z + dl[1] * Math.cos(el2) * D_); }
  else V.luna.position.set(C.x - V.R, V.R * 1.6, C.z - V.R * .6);
  V.luna.target.position.copy(C); V.luna.intensity = .55 * (1 - f);
  V.astro = { sole: { el, az }, luna: lu, notte: cl(1 - f / .35, 0, 1), sud: dove()[0] < 0 }; V.skyK = "";
  V.hemi.intensity = .42 + 1.15 * f; V.hemi.color.setRGB(.35 + .52 * f, .42 + .5 * f, .65 + .35 * f); V.hemi.groundColor.setRGB(.1 + .44 * f, .1 + .39 * f, .13 + .3 * f);
  V.giorno = f;
  /* il cielo dietro la casa (segue anche il tema) */
  const chiaro = V.tema, mix = (a, b) => a.map((x, i) => Math.round(x + (b[i] - x) * f)), verso = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
  const n1 = chiaro ? [62, 74, 104] : [16, 22, 40], n2 = chiaro ? [30, 36, 56] : [7, 10, 20], g1 = chiaro ? [226, 236, 248] : [38, 56, 84], g2 = chiaro ? [196, 210, 228] : [16, 24, 38];
  /* 0.8.28: all'alba e al tramonto il cielo si scalda (più forte col sole a un paio di gradi dall'orizzonte), in alto un po' di viola */
  const tw = cl(1 - Math.abs(el - 1.5) / 10, 0, 1);
  const s1 = verso(mix(n1, g1), chiaro ? [196, 184, 214] : [70, 58, 96], tw * .38), s2 = verso(mix(n2, g2), chiaro ? [240, 172, 130] : [122, 66, 58], tw * .55);
  const tela = V.el.querySelector(".c33tela"); tela.style.setProperty("--c3s1", `rgb(${s1})`); tela.style.setProperty("--c3s2", `rgb(${s2})`);
  tela.classList.toggle("notte", f < .35);
}
/* la direzione nella pianta (x, z del 3D) di un azimut (gradi da nord), con il nord della pianta da ⚙️ */
function dirCielo(az) {
  const nord = (+cfg().nord || 0) * Math.PI / 180, a = az * Math.PI / 180, N = [Math.sin(nord), -Math.cos(nord)], E = [Math.cos(nord), Math.sin(nord)];
  return [N[0] * Math.cos(a) + E[0] * Math.sin(a), N[1] * Math.cos(a) + E[1] * Math.sin(a)];
}
let DATA_PROVA = null;   // per le prove: una data fissa per la luna
/* 〰 0.8.49 (#54): i giri di oggi del sole e della luna (si rifanno ogni 10 minuti o cambiando la posizione della casa) */
let ARCHI = { k: "", v: null };
function archi() {
  const d = DATA_PROVA || new Date(), pos = dove(), k = d.toDateString() + Math.floor(d.getTime() / 6e5) + pos.join();
  if (ARCHI.k !== k) ARCHI = { k, v: { sole: giroAstro(posSole, d, pos), luna: giroAstro(posLuna, d, pos) } };
  return ARCHI.v;
}
/* ☀️ il cielo dietro la casa (0.8.28, #44): si ridisegna solo quando cambiano la vista, la misura, il sole o la luna */
const UP = new THREE.Vector3(), OR = new THREE.Vector3();
function cielo(forza = false) {
  const c = V.sky; if (!c || !V.astro) return;
  const on = cieloAcceso(); c.hidden = !on; if (!on) return;
  const cam = V.camera.position, tg = V.controls.target, kk = [cam.x, cam.y, cam.z, tg.x, tg.z].map(v => v.toFixed(2)).join() + V.W + "x" + V.H + V.tema;
  if (!forza && kk === V.skyK) return; V.skyK = kk;
  let fx = tg.x - cam.x, fz = tg.z - cam.z;
  if (Math.hypot(fx, fz) < .05 * Math.max(.1, cam.y - tg.y)) { UP.set(0, 1, 0).applyQuaternion(V.camera.quaternion); fx = UP.x; fz = UP.z; }   // dall'alto: verso la cima dello schermo
  const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
  /* la linea dell'orizzonte vera (all'altezza degli occhi, lontanissima), tenuta tra il 30 e il 90% dell'altezza: guardando dall'alto il cielo resta sopra la casa */
  OR.set(cam.x + fx * 5000, cam.y, cam.z + fz * 5000).project(V.camera);
  const hy = cl((1 - OR.y) / 2 * V.H, V.H * .3, V.H * .9), top = V.H * .07;
  const punto = (az, el) => {
    const d = dirCielo(az), rel = Math.atan2(d[0] * -fz + d[1] * fx, d[0] * fx + d[1] * fz) * 180 / Math.PI;
    if (Math.abs(rel) > 82) return null;
    return [V.W / 2 + rel / 75 * V.W / 2, hy - (hy - top) * cl(el / 72, 0, 1)];
  };
  disegnaCielo(c, V.W, V.H, Math.min(2, devicePixelRatio || 1), { punto, orizzonte: hy, chiaro: V.tema, ...V.astro, archi: arcoAcceso() ? archi() : null });
  const A_ = V.astro; V.cieloP = { hy, sole: A_.sole.el > -1.5 ? punto(A_.sole.az, A_.sole.el) : null, luna: A_.luna.el > -1 ? punto(A_.luna.az, Math.max(0, A_.luna.el)) : null };
}
const coloreLuce = id => { const c = coloreDi(id) || [255, 194, 112]; return new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); };
const lum = id => { if (!isOn(id)) return 0; const b = attr(id, "brightness"); return b == null ? 1 : cl(+b / 255, .04, 1); };
function luciVere() {
  const notte = 1 - V.giorno * .65, perStanza = new Map();
  for (const l of V.luci) {
    const b = ok(l.id) ? lum(l.id) : 0, col = coloreLuce(l.id);
    l.b = b; l.col = col;
    l.sf.material.emissive.copy(b ? col : new THREE.Color(0)); l.sf.material.emissiveIntensity = b ? 1.4 + 1.6 * b : 0; l.sf.material.color.set(b ? 0xffffff : 0x9aa0aa);
    const u = l.gl.material.uniforms; u.c.value.set(l.p[0], l.p[1]); u.r.value = l.raggio * (.65 + .35 * b); u.col.value.copy(col); u.k.value = .62 * b * notte; l.gl.visible = b > 0;
    if (l.al) { l.al.visible = b > 0; l.al.material.color.copy(col); l.al.material.opacity = .35 + .55 * b; }
    if (b) { const s = perStanza.get(l.st) || { b: 0, x: 0, y: 0, z: 0, c: new THREE.Color(0), n: 0, r: 0 }; s.b += b; s.x += l.p[0] * b; s.y += (l.hh + l.y) * b; s.z += l.p[1] * b; s.c.add(col.clone().multiplyScalar(b)); s.n++; s.r = Math.max(s.r, l.raggio); perStanza.set(l.st, s); }
  }
  const K = 7 * notte + 1.5;
  if (V.perLuce) V.pool.forEach((p, i) => { const l = V.luci[i]; p.position.set(l.p[0], l.hh + l.y, l.p[1]); p.color.copy(l.col); p.intensity = K * l.b; p.distance = l.raggio * 2; });
  else {
    const S_ = [...perStanza.values()].sort((a, b) => b.b - a.b);
    V.pool.forEach((p, i) => { const s = S_[i]; if (!s) { p.intensity = 0; return; } p.position.set(s.x / s.b, s.y / s.b, s.z / s.b); p.color.copy(s.c.multiplyScalar(1 / s.b)); p.intensity = K * Math.min(2, s.b); p.distance = s.r * 2.2; });
  }
}
/* porte e finestre: col sensore si aprono e si chiudono davvero; le porte senza sensore stanno aperte come nella pianta */
/* ================= 🚗🚧 garage e cancelli (0.8.28.3): aperti come quelli veri; un tocco (e la conferma) li apre ================= */
const APERTI = new Map();   // senza sensore: fino a quando il varco resta aperto dopo il comando
export function statoVarco(ap) {
  const e = ap.ent, x = e && ok(e) ? S[e] : null;
  if (x) { if (e.startsWith("cover.")) { const p = +x.attributes?.current_position; if (Number.isFinite(p)) return Math.max(0, Math.min(1, p / 100)); return ["open", "opening"].includes(x.state) ? 1 : 0; }
    return isOn(e) ? 1 : 0; }
  if ((APERTI.get(ap.id) || 0) > Date.now()) return 1;
  return ap.fisso === "aperta" ? 1 : 0;
}
const comandoVarco = ap => ap.cmd && S[ap.cmd] ? ap.cmd : ap.ent?.startsWith("cover.") && S[ap.ent] ? ap.ent : null;
const puoAprire = ap => ap.chi === "admin" ? isAdmin() : true;
let confVarco = null, confT = 0;
ACT.c3varco = async el => {
  const id = el.dataset.id, mo = V.mod?.mobili.find(x => x.ap.id === id); if (!mo) return;
  const ap = mo.ap, c = comandoVarco(ap); if (!c || !puoAprire(ap)) return;
  if (confVarco !== id) { confVarco = id; clearTimeout(confT); confT = setTimeout(() => { confVarco = null; if (V.mod) { icone(); chiedi(); } }, 4000); icone(); chiedi(); return; }
  confVarco = null; clearTimeout(confT);
  const d = c.split(".")[0], aperto = statoVarco(ap) > .5, dati = { entity_id: c };
  try {
    if (d === "cover") await svc("cover", aperto ? "close_cover" : "open_cover", dati);
    else if (d === "button" || d === "input_button") await svc(d, "press", dati);
    else if (d === "lock") await svc("lock", "open", dati);
    else if (d === "script" || d === "scene") await svc(d, "turn_on", dati);
    else await svc(d === "input_boolean" ? d : d === "switch" ? "switch" : "homeassistant", "turn_on", dati);
  } catch { icone(); chiedi(); return; }
  toast((ap.tipo === "garage" ? "🚗 " : ap.tipo === "cancello" ? "🚧 " : "🚪 ") + (d === "cover" && aperto ? t("Chiudo", "Closing") : t("Apro", "Opening")));
  if (!(ap.ent && S[ap.ent])) { const ms = Math.max(5, Math.min(600, +ap.chiudi || (ap.tipo === "pedonale" ? 15 : 45))) * 1000; APERTI.set(ap.id, Date.now() + ms);
    setTimeout(() => { if (V.mod) { porte(); icone(); chiedi(); } }, ms + 60); }
  if (V.mod) { porte(); icone(); chiedi(); }
};
function pulsantiVarchi(ANC, out) {
  if (!V.mod || V.arreda) return;
  for (const mo of V.mod.mobili) {
    const ap = mo.ap; if (!VARCHI.includes(ap.tipo) || !mo.c || !comandoVarco(ap) || !puoAprire(ap)) continue;
    const aperto = statoVarco(ap) > .5, conf = confVarco === ap.id, ic = ap.tipo === "garage" ? "🚗" : ap.tipo === "cancello" ? "🚧" : "🚪";
    const tit = ap.tipo === "garage" ? t("Garage", "Garage") : ap.tipo === "cancello" ? t("Cancello", "Gate") : t("Cancelletto", "Wicket gate");
    const dom = comandoVarco(ap).split(".")[0], chiude = dom === "cover" && aperto;
    ANC.push({ v: v3(mo.c[0], (mo.yb || 0) + (mo.yt || 2) + .3, mo.c[1]), y: mo.yb || 0 });
    out.push(`<button class="c33a c33v ${aperto ? "on" : ""} ${conf ? "conf" : ""}" data-k="${ANC.length - 1}" data-act="c3varco" data-id="${esc(ap.id)}" title="${esc(tit)}" aria-label="${esc(tit)}: ${conf ? (chiude ? t("tocca ancora per chiudere", "tap again to close") : t("tocca ancora per aprire", "tap again to open")) : chiude ? t("chiudi", "close") : t("apri", "open")}">${ic}${conf ? ` ${chiude ? t("Chiudo?", "Close?") : t("Apro?", "Open?")}` : ""}</button>`);
  }
}

/* ⚡ 0.8.29.3: i chip sopra pannelli, inverter, batterie e wallbox collegati: i W prodotti, la carica e i W, i kW della ricarica */
const kW = w => Math.abs(w) >= 1000 ? fnum(w / 1000, 1) + " kW" : Math.round(w) + " W";
function chipEnergia(ANC, out) {
  if (!V.arr || V.arreda || !chipAccesi()) return;
  for (const pz of V.parti || []) for (const it of pz.arr.items.values()) {
    const Dm = it.D, e = it.m.ent; if (!["fv", "batteria", "wallbox"].includes(Dm?.lega)) continue;
    let txt = null, cls = "";
    if (Dm.lega === "fv") { const w = fvW(e); if (w == null) continue; txt = "☀️ " + kW(w); cls = w > 20 ? "on" : ""; }
    else if (Dm.lega === "batteria") { const w = batW(e), soc = batSoc(it.m.ent2); if (w == null && soc == null) continue;
      txt = "🔋 " + (soc != null ? Math.round(soc) + "%" : "") + (w != null && Math.abs(w) > 20 ? (soc != null ? " · " : "") + (w < 0 ? "↑ " : "↓ ") + kW(Math.abs(w)) : ""); cls = w != null && w < -20 ? "on" : ""; }
    else { const st = wbStato(e); if (!e || !S[e]) continue; txt = "🔌 " + (st.k === "carica" ? (st.w != null ? kW(st.w) : t("In carica", "Charging")) : st.k === "attesa" ? t("Auto collegata", "Car plugged in") : st.k === "errore" ? t("Errore", "Error") : st.k === "pronta" ? t("Pronta", "Ready") : t("Spenta", "Off")); cls = st.k === "carica" ? "on" : st.k === "errore" ? "ko" : ""; }
    const x = misure(it.m), y = it.tetto ? it.g.position.y + x.h + .5 : x.q + x.h + .3;
    ANC.push({ v: v3(it.m.x, (pz.y || 0) + y, it.m.y), y: pz.y || 0 });
    out.push(`<button class="c33a c33v c33e ${cls}" data-k="${ANC.length - 1}" data-act="c3mi" data-id="${esc(e)}" data-c3lp="${esc(e)}" title="${esc(nm(e))}" aria-label="${esc(nm(e))}: ${esc(txt)}">${esc(txt)}</button>`);
  }
}
function porte() {
  const muovi = !menoMoto();
  for (const mo of V.mod.mobili) {
    /* col sensore: aperta o chiusa come quella vera; senza: come scelto nella scheda (ap.fisso), altrimenti le porte aperte e le finestre chiuse */
    const e = mo.ap.ent, fx = mo.ap.fisso, dest = VARCHI.includes(mo.ap.tipo) ? statoVarco(mo.ap) : e && S[e] ? (isOn(e) ? 1 : 0) : fx === "chiusa" ? 0 : fx === "aperta" ? (mo.porta ? .92 : 1) : mo.porta ? .92 : 0;
    if (mo.f < 0 || !muovi) { apriAnte(mo, dest); continue; }
    if (Math.abs(mo.f - dest) > .001 && !V.anim.some(a => a.mo === mo && a.dest === dest)) { V.anim = V.anim.filter(a => a.mo !== mo); V.anim.push({ tipo: "anta", mo, da: mo.f, dest, t0: performance.now(), ms: 700 }); }
  }
  for (const x of V.mod.luc || []) x.pivot.rotation.x = -.5 * aperturaLuc(x.l);   // lucernari: il vetro si alza
  for (const x of V.mod.tapp) {
    const id = x.ap.tap, p = S[id] ? posTapp(id) : 100, h = x.h * (1 - p / 100);
    x.mesh.visible = h > .02; x.mesh.scale.y = Math.max(.001, h); x.mesh.material.map.repeat.set(1, Math.max(.1, h * 12.5));
  }
}

/* ================= icone sopra le stanze (HTML) ================= */
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
/* 🏷️ nomi e 🌡️ dati delle stanze (0.8.28.1): si tolgono dalla vista, la scelta resta su questo dispositivo */
const nomiAccesi = () => sGet("c3nomi") !== "0", chipAccesi = () => sGet("c3chip") !== "0";
function tastiEtichette() {
  for (const [c, on] of [[".c33nomi", nomiAccesi()], [".c33chip", chipAccesi()]]) {
    const b = V.el?.querySelector(c); if (b) { b.setAttribute("aria-pressed", String(on)); b.classList.toggle("on", on); }
  }
}
ACT.c3nomiSw = () => { sSet("c3nomi", nomiAccesi() ? "0" : "1"); tastiEtichette(); if (V.mod) { icone(); chiedi(); } };
ACT.c3chipSw = () => { sSet("c3chip", chipAccesi() ? "0" : "1"); tastiEtichette(); if (V.mod) { icone(); chiedi(); } };

/** gli entity_id collegati a un oggetto dei piani mostrati (m.ent, m.ent2), tranne quelli col pulsante voluto (m.icona) */
function collegati() {
  const L = new Set();
  for (const pz of V.parti || []) for (const it of pz.arr.items.values()) if (!it.m.icona) for (const e of [it.m.ent, it.m.ent2, it.m.ent3, it.m.lamelle]) if (e && e.includes(".")) L.add(e);
  return L;
}
function icone() {
  const ov = V.el.querySelector(".c33ov"), ANC = [], out = [];
  tastiEtichette();
  /* la casa completa si guarda da fuori: niente icone sopra il tetto */
  if (V.completa) { pulsantiVarchi(ANC, out); chipEnergia(ANC, out); V.ancore = ANC; OCC.key = ""; patch(ov, out.join("")); return; }   // da fuori solo garage e cancelli (0.8.28.3)
  scritteMisure(ANC, out);   // per prime: le icone stanno sopra
  /* 0.8.36 (#45): una luce o un dispositivo collegato a un oggetto si comanda toccando l'oggetto: niente icona in più sopra.
     Si rimette dal pannello del mobile («Mostra anche l'icona sopra», m.icona). */
  const nasc = collegati();
  for (const l of V.luci) {
    if (l.no || nascosta(V.mod.stanze.get(l.st)?.s, "luci")) continue;
    if (l.lampada ? !V.arr?.items.get(l.lampada)?.m.icona : nasc.has(l.id)) continue;
    ANC.push({ v: v3(l.p[0], l.hh + l.y + .24, l.p[1]), st: l.st, y: l.y });
    out.push(`<button class="c3li c33l ${isOn(l.id) ? "on" : ""} ${ok(l.id) ? "" : "dis"}" data-k="${ANC.length - 1}" data-act="c3luce" data-id="${l.id}" data-c3lp="${l.id}" title="${esc(nm(l.id))}" aria-label="${esc(nm(l.id))}: ${isOn(l.id) ? t("accesa", "on") : t("spenta", "off")}">${iconaPiccola(l.id)}</button>`);
  }
  /* 📍 i dispositivi messi dove stanno (0.8.20.10), all'altezza scelta, su ogni piano mostrato */
  const messi = new Set();
  for (const pz of V.parti || []) for (const x of dispPiano(piano(pz.f))) {
    messi.add(x.id); if (nasc.has(x.id)) continue; const v = testoDisp(x.id), hh = Math.min(x.h, (pz.mod?.H ?? 2.7) + .15);
    ANC.push({ v: v3(x.p[0], hh + (pz.y || 0), x.p[1]), st: x.st, y: pz.y || 0 });
    out.push(`<button class="c33d ${attivoDisp(x.id) ? "on" : ""} ${ok(x.id) ? "" : "dis"} ${x.id.startsWith("climate.") ? "cl-" + (x.ic === "🔥" ? "caldo" : x.ic === "❄️" ? "freddo" : "aria") : ""}" data-k="${ANC.length - 1}" data-act="c3mi" data-id="${esc(x.id)}" data-c3lp="${esc(x.id)}" title="${esc(nm(x.id))}" aria-label="${esc(nm(x.id))}${v ? " " + esc(v) : ""}"><i>${x.ic}</i>${v ? `<b>${esc(v)}</b>` : ""}</button>`);
  }
  const vediNomi = nomiAccesi(), vediChip = chipAccesi();
  for (const [id, x] of V.mod.stanze) {
    if (!vediNomi && !vediChip) break;
    const s = x.s, d = datiStanza(s), p = posIcone(s), nome = esc(s.nome || (d.a ? AREAS[d.a].name : t("Stanza", "Room")));
    const B = x.B, y = x.y || 0; ANC.push({ v: v3(p[0], .06 + y, p[1]), st: id, y, box: [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(q => v3(q[0], y, q[1])) });
    const ch = [];
    if (d.T != null || d.H != null) { const src = roomTempSrc(d.a)?.[0]; ch.push(`<button class="c33c" data-act="room" data-id="${d.a}" ${src ? `data-c3lp="${src}"` : ""}>${d.T != null ? `🌡️ ${fnum(d.T)}°` : ""}${d.T != null && d.H != null ? " · " : ""}${d.H != null ? `💧 ${Math.round(d.H)}%` : ""}</button>`); }
    if (d.C?.v != null) ch.push(`<button class="c33c co2 ${livelloCo2(d.C.v)}" data-act="c3mi" data-id="${d.C.id}" data-c3lp="${d.C.id}">CO₂ ${Math.round(d.C.v)}</button>`);
    if (d.clima && !messi.has(d.clima) && !nasc.has(d.clima)) ch.push(`<button class="c33c cl" data-act="c3mi" data-id="${d.clima}" data-c3lp="${d.clima}" title="${esc(nm(d.clima))}">${["cool", "dry"].includes(S[d.clima]?.state) ? "❄️" : "🔥"}</button>`);
    if (d.pres) ch.push(`<button class="c33c pr" data-act="c3mi" data-id="${d.pres.on[0]}" data-c3lp="${d.pres.on[0]}" title="${esc(d.pres.on.map(nm).join(", "))}">${d.pres.ic || "🚶"}</button>`);
    if (d.tapp) ch.push(`<button class="c33c tp" data-act="c3tapp" data-ids="${d.tapp.L.join(",")}" data-c3lp="${d.tapp.L[0]}" title="${t("Tapparelle", "Covers")}: ${d.tapp.media}%" aria-label="${t("Tapparelle", "Covers")} ${d.tapp.media}%">🪟 ${d.tapp.media}%</button>`);
    if (!vediChip) ch.length = 0;
    if (!vediNomi && !ch.length) continue;
    const pres = d.pres && vediChip;
    out.push(`<div class="c33s ${pres ? "pres" : ""}" data-k="${ANC.length - 1}" data-st="${esc(id)}">${pres ? `<i class="c33al" aria-hidden="true"></i>` : ""}
      ${!vediNomi ? "" : d.a ? `<button class="c3nm" data-act="room" data-id="${d.a}">${nome}</button>` : `<span class="c3nm">${nome}</span>`}${ch.length ? `<span class="c33i">${ch.join("")}</span>` : ""}</div>`);
  }
  for (const x of V.mod.sensori) {
    const e = x.ap.ent; if (!S[e] || !isOn(e)) continue;
    ANC.push({ v: v3(x.c[0], (x.y || 0) + Math.min(x.H ?? V.mod.H, 1.2) + .4, x.c[1]), y: x.y || 0 });
    out.push(`<button class="c33a" data-k="${ANC.length - 1}" data-act="c3mi" data-id="${e}" data-c3lp="${e}" title="${esc(nm(e))}" aria-label="${esc(nm(e))}: ${t("aperta", "open")}">${x.porta ? "🚪" : "🪟"}</button>`);
  }
  pulsantiVarchi(ANC, out); chipEnergia(ANC, out);
  V.ancore = ANC; OCC.key = ""; patch(ov, out.join(""));
  /* quanto è grande ogni gruppo di icone a ogni livello di dettaglio (posiziona() poi fa solo conti); si rimisura solo se il testo è cambiato */
  const prima = V.dimensioni || new Map(); V.dimensioni = new Map();
  for (const el of ov.children) {
    const a = ANC[+el.dataset.k]; if (!a?.box) continue;
    const chiave = el.textContent + "|" + el.querySelectorAll(".c33c").length, c = prima.get(a.st);
    if (c?.chiave === chiave) a.dim = c.dim;
    else { const l0 = el.dataset.l; a.dim = {}; for (const l of [3, 2, 1]) { el.dataset.l = l; a.dim[l] = [el.offsetWidth, el.offsetHeight]; } el.dataset.l = l0 || ""; }
    V.dimensioni.set(a.st, { chiave, dim: a.dim });
  }
  posiziona();
}
const PV = new THREE.Vector3();
/* con più piani: le icone di un piano coperte dai pavimenti dei piani di sopra non si vedono (si ricontrolla solo quando la telecamera si muove) */
const OCC = { key: "", hid: new Set() }, OD = new THREE.Vector3();
function coperte() {
  if (!V.parti || V.parti.length < 2) return null;
  const c = V.camera.position, key = c.x.toFixed(3) + "," + c.y.toFixed(3) + "," + c.z.toFixed(3) + "|" + V.W + "x" + V.H;
  if (key === OCC.key) return OCC.hid;
  OCC.key = key; OCC.hid = new Set(); V.scene.updateMatrixWorld();   // il modello appena rifatto: le posizioni dei piani prima del primo disegno
  const sopra = new Map();
  V.ancore.forEach((a, k) => {
    const y = a.y ?? 0; if (!sopra.has(y)) sopra.set(y, V.parti.filter(x => x.y > y + .3).flatMap(x => [...x.mod.stanze.values()].map(s => s.mesh)));
    const M = sopra.get(y); if (!M.length) return;
    OD.copy(a.v).sub(c); const d = OD.length(); RC.set(c, OD.normalize()); RC.near = 0; RC.far = d - .05;
    if (RC.intersectObjects(M, false).length) OCC.hid.add(k);
  });
  RC.far = Infinity; return OCC.hid;
}
function aSchermo(v) { PV.copy(v).project(V.camera); return [(PV.x + 1) / 2 * V.W, (1 - PV.y) / 2 * V.H, PV.z]; }
/** mette le icone al loro posto (a ogni fotogramma in cui la telecamera si è mossa) */
function posiziona() {
  const ov = V.el?.querySelector(".c33ov"); if (!ov || !V.ancore.length) return posizionaManiglia();
  /* per ogni stanza: quanto è grande sullo schermo → quanto dire (tutto, nome e misure, solo il nome, niente);
     poi, dalla più grande, se il suo gruppo copre quello di una stanza già messa scende di un livello (il nome resta sempre) */
  const H0 = coperte(), liv = new Map(), dim = new Map(), presi = [], R = V.ancore.filter((a, k) => a.box && !H0?.has(k)).map(a => {
    const q = a.box.map(aSchermo), xs = q.map(x => x[0]), ys = q.map(x => x[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const m = Math.min(w, h * 1.6), c = aSchermo(a.v); return { a, c, area: w * h, l: m >= 150 ? 3 : m >= 90 ? 2 : m >= 42 ? 1 : 0 }; }).sort((x, y) => y.area - x.area);
  const copre = (r, o) => r.x0 < o.x1 - 2 && r.x1 > o.x0 + 2 && r.y0 < o.y1 - 2 && r.y1 > o.y0 + 2;
  for (const r of R) {
    let l = r.l;
    if (l && r.a.dim) for (; l >= 1; l--) { const [w, h] = r.a.dim[l], q = { x0: r.c[0] - w / 2, x1: r.c[0] + w / 2, y0: r.c[1] - h / 2, y1: r.c[1] + h / 2 };
      if (l === 1 || !presi.some(o => copre(q, o))) { presi.push(q); break; } }
    liv.set(r.a.st, l); dim.set(r.a.st, r.l);
  }
  const minLuci = stretto() ? 3 : 2, H_ = H0, presiM = [];
  for (const el of ov.children) {
    const a = V.ancore[+el.dataset.k]; if (!a) continue;
    if (H_?.has(+el.dataset.k)) { el.style.visibility = "hidden"; continue; }
    if (a.box) { const l = String(liv.get(a.st)); if (el.dataset.l !== l) el.dataset.l = l; }
    /* le luci di una stanza piccola sullo schermo (la casa intera sul telefono) si vedono avvicinandosi: niente mucchi di icone */
    /* una misura si spegne quando il suo muro (o la sua linea) sullo schermo è troppo corto: da lontano */
    const lungo = a.mis ? (() => { const p = aSchermo(a.mis[0]), q = aSchermo(a.mis[1]); return Math.hypot(p[0] - q[0], p[1] - q[1]); })() : Infinity;
    const [x, y, z] = aSchermo(a.v), fuori = z > 1 || x < -40 || y < -40 || x > V.W + 40 || y > V.H + 40 || lungo < (a.lim || 0) || (a.st != null && (a.box ? liv.get(a.st) === 0 : (dim.get(a.st) ?? 0) < minLuci));
    /* le misure non si coprono tra loro: quella che toccherebbe una già messa resta spenta */
    let coperta = false;
    if (!fuori && el.classList.contains("c33m")) { const w = (a.dw ??= el.offsetWidth || 60) / 2 + 2, h = (a.dh ??= el.offsetHeight || 18) / 2 + 1, q = { x0: x - w, x1: x + w, y0: y - h, y1: y + h };
      if (presiM.some(o => q.x0 < o.x1 && q.x1 > o.x0 && q.y0 < o.y1 && q.y1 > o.y0)) coperta = true; else presiM.push(q); }
    el.style.visibility = fuori || coperta ? "hidden" : ""; if (!fuori && !coperta) el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
  }
  posizionaManiglia();
}

ACT.c3mi = el => moreInfo(el.dataset.id);
ACT.c3tapp = el => {
  const L = String(el.dataset.ids || "").split(",").filter(id => S[id]); if (!L.length) return;
  const aperte = L.some(id => posTapp(id) > 0);
  svc("cover", aperte ? "close_cover" : "open_cover", {}, { entity_id: L }).then(() => toast(`🪟 ${aperte ? t("Abbasso", "Closing") : t("Alzo", "Opening")}`));
};

/* ================= riquadri: «Casa» e «Momenti» ================= */
const nomeRq = () => ({ casa: "🏠 " + t("Casa", "Home"), scene: "✨ " + t("Momenti", "Moments") });
function contenutoRq(k) {
  if (k === "casa") {
    const L = luciContate().filter(ok), on = lightsOn(), T = [...V.mod.stanze.values()].map(x => datiStanza(x.s)).filter(d => d.a);
    const temp = T.map(d => d.T).filter(v => v != null), media = temp.length ? temp.reduce((a, b) => a + b, 0) / temp.length : null;
    const tp = [...new Set(T.flatMap(d => tapparelle(d.a)))].filter(ok);
    const ap = tp.filter(id => posTapp(id) > 0).length, cli = T.filter(d => d.clima).length;
    const aperti = V.mod.sensori.filter(x => S[x.ap.ent] && isOn(x.ap.ent)).length;
    const vai = (p, h) => visible().includes(p) ? `<button class="c33r" data-act="go" data-id="${p}">${h}</button>` : `<div class="c33r">${h}</div>`;
    return [vai("luci", `<i>💡</i><b>${on.length}</b><span>${on.length === 1 ? t("luce accesa", "light on") : t("luci accese", "lights on")} ${t("su", "of")} ${L.length}</span>`),
      tp.length ? vai("tapparelle", `<i>🪟</i><b>${ap}</b><span>${t("aperte", "open")} · ${tp.length - ap} ${t("chiuse", "closed")}</span>`) : "",
      media != null ? vai("clima", `<i>🌡️</i><b>${fnum(media)}°</b><span>${t("media", "average")}${cli ? ` · ${cli === 1 ? t("1 clima acceso", "1 climate on") : t(`${cli} climi accesi`, `${cli} climates on`)}` : ""}</span>`) : "",
      aperti ? `<div class="c33r ar"><i>🚪</i><b>${aperti}</b><span>${aperti === 1 ? t("porta o finestra aperta", "door or window open") : t("porte o finestre aperte", "doors or windows open")}</span></div>` : ""].join("");
  }
  const mo = momentiBottoni();
  if (mo) return `<div class="c33mo">${mo}</div>`;
  const sc = Object.keys(S).filter(id => id.startsWith("scene.") && ok(id)).slice(0, 8);
  return sc.length ? `<div class="c33mo">${sc.map(id => `<button class="btn sm" data-act="c3scena" data-id="${id}">✨ ${esc(nm(id))}</button>`).join("")}</div>`
    : `<p class="small muted" style="margin:0">${t("Nessun momento ancora: si creano nella Home, nella scheda «Momenti».", "No moments yet: create them on the Home, in the «Moments» card.")}</p>`;
}
ACT.c3scena = el => svc("scene", "turn_on", {}, { entity_id: el.dataset.id }).then(() => toast("✨ " + nm(el.dataset.id)));
const stretto = () => (V.W || 800) < 620;
function riquadri() {
  /* mentre si arreda i riquadri lasciano il posto al pannello dei mobili */
  if (V.arreda) { patch(V.el.querySelector(".c33rq"), ""); pannello3d(); centra(); return; }
  const K = ["casa", "scene"].filter(riquadroAcceso), N = nomeRq();
  const h = K.map(k => { const chiuso = sGet("c3rqc_" + k) === "1";
    return `<section class="c33p ${chiuso ? "chiuso" : ""}" data-rq="${k}"><div class="c33ph" data-rqdrag="${k}"><b>${N[k]}</b><button class="c33pc" data-act="c3rqApri" data-k="${k}" aria-expanded="${!chiuso}" aria-label="${chiuso ? t("Apri", "Open") : t("Richiudi", "Collapse")}">${chiuso ? "▸" : "▾"}</button></div>${chiuso ? "" : `<div class="c33pb">${contenutoRq(k)}</div>`}</section>`; }).join("");
  const sopra = V.el.querySelector(".c33rq"), sotto = V.el.querySelector(".c33sotto");
  patch(stretto() ? sotto : sopra, h); patch(stretto() ? sopra : sotto, "");
  posizionaRiquadri(); centra();
}
export const aggiornaRiquadri = () => { if (V.mod) riquadri(); };
ACT.c3rqApri = el => { const k = el.dataset.k; sSet("c3rqc_" + k, sGet("c3rqc_" + k) === "1" ? "0" : "1"); riquadri(); };
function posizionaRiquadri() {
  const box = V.el?.querySelector(".c33rq"); if (!box) return;
  if (V.arreda) { pannello3d(); centra(); return; }
  if (stretto() && box.firstChild) { riquadri(); return; }
  if (!stretto() && V.el.querySelector(".c33sotto").firstChild) { riquadri(); return; }
  let y = 58;
  for (const p of box.children) {
    const k = p.dataset.rq; let pos = null; try { pos = JSON.parse(sGet("c3rqp_" + k) || "null"); } catch {}
    const w = p.offsetWidth || 220, hh = p.offsetHeight || 80;
    const x = pos ? cl(pos.x * V.W, 6, V.W - w - 6) : V.W - w - 12, yy = pos ? cl(pos.y * V.H, 6, V.H - hh - 6) : y;
    p.style.left = x + "px"; p.style.top = yy + "px"; if (!pos) y += hh + 10;
  }
  centra();
}
/* sul PC la casa sta nel posto lasciato libero dai riquadri: sposto il centro della vista (la telecamera non cambia) */
function centra() {
  if (!V.camera) return;
  const box = V.el?.querySelector(".c33rq"), pan = V.el?.querySelector(".c33pan"), P = [...(box ? box.children : []), ...(pan && !pan.hidden ? [pan] : [])];
  let dx = 0;
  if (P.length && !stretto() && V.W >= 820) {
    const L = Math.min(...P.map(p => p.offsetLeft)), R = Math.max(...P.map(p => p.offsetLeft + p.offsetWidth));
    if (L > V.W * .55) dx = (V.W - L) / 2; else if (R < V.W * .45) dx = -R / 2;
  }
  dx = Math.round(dx);
  if (dx === (V.dx || 0)) return;
  V.dx = dx;
  if (dx) V.camera.setViewOffset(V.W, V.H, dx, 0, V.W, V.H); else V.camera.clearViewOffset();
  V.camera.updateProjectionMatrix(); chiedi();
}
/* i riquadri si spostano trascinandoli dalla testa (la posizione resta su questo dispositivo) */
function trascinaRiquadri(tela) {
  let d = null;
  tela.addEventListener("pointerdown", e => {
    const h = e.target.closest("[data-rqdrag]"); if (!h || e.target.closest("button") || stretto()) return;
    const p = h.closest(".c33p"); d = { p, k: h.dataset.rqdrag, x0: e.clientX, y0: e.clientY, l: p.offsetLeft, t: p.offsetTop }; p.classList.add("trascino");
    try { h.setPointerCapture(e.pointerId); } catch {} e.preventDefault();
  });
  tela.addEventListener("pointermove", e => { if (!d) return; const w = d.p.offsetWidth, h = d.p.offsetHeight;
    d.p.style.left = cl(d.l + e.clientX - d.x0, 6, V.W - w - 6) + "px"; d.p.style.top = cl(d.t + e.clientY - d.y0, 6, V.H - h - 6) + "px"; });
  const su = () => { if (!d) return; d.p.classList.remove("trascino"); sSet("c3rqp_" + d.k, JSON.stringify({ x: +(d.p.offsetLeft / V.W).toFixed(3), y: +(d.p.offsetTop / V.H).toFixed(3) })); d = null; };
  tela.addEventListener("pointerup", su); tela.addEventListener("pointercancel", su);
}

/* ================= telecamera: viste rapide, inquadrare una stanza ================= */
const SPH = new THREE.Spherical(), CAM = new THREE.PerspectiveCamera();
/** dove mettere la telecamera che guarda target da (polare, azimut) perché tutti i punti stiano nello schermo (margini per la barra e i riquadri) */
function puntoVista(target, punti, pol, az) {
  const dir = new THREE.Vector3().setFromSpherical(SPH.set(1, pol, az)), mx = .84, my = .78;
  CAM.copy(V.camera); let lo = .3, hi = 600;
  for (let i = 0; i < 24; i++) {
    const d = (lo + hi) / 2; CAM.position.copy(dir).multiplyScalar(d).add(target); CAM.lookAt(target); CAM.updateMatrixWorld();
    const dentro = punti.every(p => { PV.copy(p).project(CAM); return PV.z < 1 && Math.abs(PV.x) < mx && Math.abs(PV.y - .04) < my; });
    if (dentro) hi = d; else lo = d;
  }
  return dir.multiplyScalar(hi).add(target);
}
const spigoli = (B, H, y0 = 0) => [y0, H].flatMap(y => [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(q => new THREE.Vector3(q[0], y, q[1])));
const ISO = { pol: .86, az: .52 };
function vistaCasa(tipo) {
  const B = V.mod.B, tg = V.centro.clone();
  return tipo === "alto" ? { p: puntoVista(tg, spigoli(B, V.mod.H, V.mod.H), .0005, 0), t: tg } : { p: puntoVista(tg, spigoli(B, V.mod.H, V.mod.y0), ISO.pol, ISO.az), t: tg };
}
export function vai(dest, ms = 650) {
  V.intro = null; V.anim = V.anim.filter(a => a.tipo !== "cam");
  if (menoMoto() || !ms) { V.camera.position.copy(dest.p); V.controls.target.copy(dest.t); V.controls.update(); salvaCamera(); chiedi(); return; }
  V.anim.push({ tipo: "cam", p0: V.camera.position.clone(), t0p: V.controls.target.clone(), p1: dest.p, t1: dest.t, t0: performance.now(), ms }); chiedi();
}
function intro() {
  const d = vistaCasa("iso");
  if (menoMoto()) { vai(d, 0); return; }
  const tg = d.t.clone(), off = d.p.clone().sub(tg); SPH.setFromVector3(off); SPH.radius *= 1.7; SPH.phi = .35; SPH.theta -= .7;
  V.camera.position.copy(new THREE.Vector3().setFromSpherical(SPH).add(tg)); V.controls.target.copy(tg); V.controls.update();
  V.anim.push({ tipo: "cam", p0: V.camera.position.clone(), t0p: tg.clone(), p1: d.p, t1: tg, t0: performance.now() + 120, ms: 1300, intro: true });
}
export function inquadraStanza(id) {
  const x = V.mod?.stanze.get(id); if (!x) return;
  const y = x.y || 0, B = { x0: x.B.x0 - .3, y0: x.B.y0 - .3, x1: x.B.x1 + .3, y1: x.B.y1 + .3 }, tg = new THREE.Vector3((B.x0 + B.x1) / 2, y, (B.y0 + B.y1) / 2);
  SPH.setFromVector3(V.camera.position.clone().sub(V.controls.target));
  vai({ p: puntoVista(tg, spigoli(B, y + (x.H ?? V.mod.H), y), Math.min(.95, Math.max(.55, SPH.phi)), SPH.theta), t: tg });
  toast("▭ " + (x.s.nome || t("Stanza", "Room")));
}
const chiaveCam = () => "c3cam_" + V.f + "_" + (V.f === "#" ? "casa" : modoMuri());
function salvaCamera() { if (!V.camera || V.intro) return; const p = V.camera.position, q = V.controls.target; sSet(chiaveCam(), JSON.stringify([p.x, p.y, p.z, q.x, q.y, q.z].map(v => +v.toFixed(3)))); }
function rimettiCamera() {
  try { const a = JSON.parse(sGet(chiaveCam()) || "null"); if (Array.isArray(a) && a.length === 6 && a.every(Number.isFinite)) { V.camera.position.set(a[0], a[1], a[2]); V.controls.target.set(a[3], a[4], a[5]); V.controls.update(); return true; } } catch {}
  return false;
}
ACT.c3vista = el => {
  if (!V.mod) return;
  const v = el.dataset.v;
  if (v === "stanza") return sceltaStanza();
  vai(vistaCasa(v === "alto" ? "alto" : "iso"));
};
ACT.c3zoom3 = el => { const f = +el.dataset.v, c = V.camera, tg = V.controls.target, off = c.position.clone().sub(tg).multiplyScalar(f);
  if (off.length() < V.controls.minDistance || off.length() > V.controls.maxDistance) return; vai({ p: tg.clone().add(off), t: tg.clone() }, 260); };

/* ---------- 📷 la foto della vista: la casa com'è sullo schermo (più nitida), col cielo e i nomi delle stanze; si salva o si condivide ---------- */
let FOTO = null;
ACT.c3foto = async () => {
  if (!V.renderer || !V.mod) return;
  const r = V.renderer, pr0 = r.getPixelRatio(), pr = Math.min(3, Math.max(2, pr0));
  /* nella foto la casa sta al centro: senza lo spostamento per i riquadri (che nella foto non ci sono) */
  if (V.dx) { V.camera.clearViewOffset(); V.camera.updateProjectionMatrix(); }
  r.setPixelRatio(pr); r.setSize(V.W, V.H, false); trasparenze(); r.render(V.scene, V.camera);
  const cv = r.domElement, out = document.createElement("canvas"); out.width = cv.width; out.height = cv.height;
  const g = out.getContext("2d"), st = getComputedStyle(V.el.querySelector(".c33tela")), sky = g.createLinearGradient(0, 0, 0, out.height);
  sky.addColorStop(0, st.getPropertyValue("--c3s1").trim() || "#26384f"); sky.addColorStop(1, st.getPropertyValue("--c3s2").trim() || "#101826");
  g.fillStyle = sky; g.fillRect(0, 0, out.width, out.height); if (V.sky && !V.sky.hidden && V.sky.width) g.drawImage(V.sky, 0, 0, out.width, out.height); g.drawImage(cv, 0, 0);
  r.setPixelRatio(pr0); r.setSize(V.W, V.H, false);
  /* i nomi delle stanze nella foto: dove stanno senza lo spostamento */
  const nomi = [...V.el.querySelectorAll(".c33ov .c33s")].filter(el => el.style.visibility !== "hidden" && el.dataset.l !== "0").map(el => [V.ancore[+el.dataset.k], el.querySelector(".c3nm")?.textContent?.trim()]).filter(([a, n]) => a && n).map(([a, n]) => [aSchermo(a.v), n]);
  if (V.dx) { V.camera.setViewOffset(V.W, V.H, V.dx, 0, V.W, V.H); V.camera.updateProjectionMatrix(); }
  chiedi();
  /* i nomi delle stanze che si vedono, come sullo schermo */
  const k = out.width / V.W; g.font = `600 ${Math.round(12.5 * k)}px system-ui,-apple-system,Segoe UI,Roboto,sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for (const [[x, y, z], nome] of nomi) {
    if (z > 1) continue;
    const w = g.measureText(nome).width + 16 * k, h = 22 * k, X = x * k, Y = y * k;
    g.fillStyle = "rgba(14,18,28,.72)"; g.beginPath(); if (g.roundRect) g.roundRect(X - w / 2, Y - h / 2, w, h, h / 2); else g.rect(X - w / 2, Y - h / 2, w, h); g.fill(); g.fillStyle = "#fff"; g.fillText(nome, X, Y + .5 * k);
  }
  const d = new Date(), quando = d.toLocaleDateString(LOC, { day: "numeric", month: "long", year: "numeric" }) + " " + d.toTimeString().slice(0, 5);
  g.font = `500 ${Math.round(11 * k)}px system-ui,-apple-system,Segoe UI,Roboto,sans-serif`; g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.75)"; g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 4 * k;
  g.fillText("🏠 'Nduja · " + quando, 12 * k, out.height - 14 * k);
  const blob = await new Promise(ok => out.toBlob(ok, "image/png")); if (!blob) return toast(t("Foto non riuscita.", "Picture failed."), true);
  if (FOTO?.url) URL.revokeObjectURL(FOTO.url);
  const nome = `casa-3d-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${d.toTimeString().slice(0, 5).replace(":", "")}.png`;
  FOTO = { url: URL.createObjectURL(blob), file: new File([blob], nome, { type: "image/png" }), nome };
  openSheet(schedaFoto);
};
function schedaFoto() {
  if (!FOTO) return "";
  const share = !!navigator.canShare?.({ files: [FOTO.file] });
  return `<div class="sh-head"><div><h3>📷 ${t("Foto della casa", "Picture of the home")}</h3><div class="small muted">${esc(FOTO.nome)} · ${fnum(FOTO.file.size / 1024 / 1024, 1)} MB</div></div><button class="x" data-act="sheetClose">×</button></div>
    <img class="c33fo" src="${FOTO.url}" alt="${t("La casa in 3D", "The 3D home")}">
    <div class="row c3rw"><a class="btn pri" href="${FOTO.url}" download="${esc(FOTO.nome)}">⬇️ ${t("Scarica", "Download")}</a>${share ? `<button class="btn" data-act="c3fotoCondividi">↗ ${t("Condividi", "Share")}</button>` : ""}</div>
    <p class="small muted">${t("Nell'app di Home Assistant, se «Scarica» non va: tieni premuto sulla foto per salvarla.", "In the Home Assistant app, if «Download» doesn't work: press and hold the picture to save it.")}</p>`;
}
ACT.c3fotoCondividi = () => { if (FOTO) navigator.share({ files: [FOTO.file], title: t("La mia casa in 3D", "My 3D home") }).catch(() => {}); };

/* «Per stanza»: un elenco delle stanze sopra la vista */
function sceltaStanza() {
  const st = V.el.querySelector(".c33st");
  if (!st.hidden) { st.hidden = true; return; }
  st.innerHTML = [...V.mod.stanze.values()].map(x => `<button data-act="c3inq" data-id="${esc(x.s.id)}">${esc(x.s.nome || t("Stanza", "Room"))}</button>`).join("") || `<span class="small muted">${t("Nessuna stanza", "No rooms")}</span>`;
  st.hidden = false;
}
ACT.c3inq = el => { V.el.querySelector(".c33st").hidden = true; inquadraStanza(el.dataset.id); };

/* ---------- tocco e tocco lungo sulle stanze ---------- */
const RC = new THREE.Raycaster(), NDC = new THREE.Vector2();
function stanzaSotto(e) {
  const r = V.renderer.domElement.getBoundingClientRect(); NDC.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  RC.setFromCamera(NDC, V.camera);
  const hit = RC.intersectObjects([...V.mod.stanze.values()].map(x => x.mesh), false)[0];
  return hit?.object.userData.stanza || null;
}
function toccoStanze(cv) {
  let g = null;
  const via = () => { if (g) { clearTimeout(g.lungo); g = null; } };
  cv.addEventListener("pointerdown", e => {
    if (g) { via(); return; }   // due dita: niente tocchi
    if (e.pointerType === "mouse" && e.button !== 0) return;
    g = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId };
    g.lungo = setTimeout(() => { if (!g || V.completa) return; g.fatto = true;
      /* 0.8.36: tocco lungo su un oggetto collegato = la sua scheda; altrove inquadra la stanza */
      const it = V.arreda ? null : collegatoSotto(g.x, g.y); if (it) { try { navigator.vibrate?.(14); } catch {} moreInfo(it.m.ent); return; }
      const s = stanzaSotto({ clientX: g.x, clientY: g.y }); if (s) { try { navigator.vibrate?.(14); } catch {} inquadraStanza(s); } }, 560);
  });
  cv.addEventListener("pointermove", e => { if (g && e.pointerId === g.id && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) via(); });
  cv.addEventListener("pointerup", e => {
    if (!g || e.pointerId !== g.id) return; const x = g; via();
    if (x.fatto || Date.now() - x.t > 500) return;
    if (V.arreda) { if (A.sel) { A.sel = null; ridisegnaArreda(); } return; }   // arredando, un tocco sul pavimento lascia il mobile scelto
    if (V.completa) return;
    /* 0.8.36 (#45): un tocco sull'oggetto collegato lo comanda (la luce si accende o si spegne, il resto apre la sua scheda) */
    const it = collegatoSotto(e.clientX, e.clientY); if (it) { V.el.querySelector(".c33st").hidden = true; return comandaOggetto(it.m.ent, it.D?.lega === "luce"); }
    const s = stanzaSotto(e), a = V.mod?.stanze.get(s)?.s.area;
    V.el.querySelector(".c33st").hidden = true;
    if (a && AREAS[a]) ACT.room?.({ dataset: { id: a } });
  });
  cv.addEventListener("pointercancel", via);
  cv.addEventListener("contextmenu", e => e.preventDefault());
}

/** 0.8.36: l'oggetto con un dispositivo collegato sotto il dito: quello colpito dal raggio o, se il raggio non ne prende uno,
    il più vicino entro 22 px (abat-jour e faretti sul telefono si prendono male) */
const PW = new THREE.Vector3();
function collegatoSotto(cx, cy) {
  if (!V.arr || !V.renderer) return null;
  const vivo = it => it && it.m.ent && S[it.m.ent] ? it : null;
  const id = mobileSotto3d(cx, cy), su = vivo(id && V.arr.items.get(id)); if (su) return su;
  const r = V.renderer.domElement.getBoundingClientRect(); let best = null;
  for (const it of V.arr.items.values()) {
    if (!vivo(it) || !it.g?.visible) continue;
    it.g.getWorldPosition(PW); PW.y += Math.min(misure(it.m).h, 2.4) / 2;
    const [sx, sy, z] = aSchermo(PW); if (z > 1) continue;
    const d = Math.hypot(r.left + sx - cx, r.top + sy - cy); if (d < 22 && (!best || d < best.d)) best = { it, d };
  }
  return best?.it || null;
}
/** le lampade si accendono e si spengono, la TV spenta si accende; gli altri oggetti (TV accesa, clima, termosifoni, tende, robot…) aprono la scheda del dispositivo */
export function comandaOggetto(id, luce) {
  if (!id || !S[id]) return;
  const dom = id.split(".")[0];
  if (luce && ["light", "switch"].includes(dom)) { if (ok(id)) svc(dom, "toggle", {}, { entity_id: id }); return; }
  /* 📺 0.8.44 (#55): la TV spenta si accende col tocco, anche senza l'icona sopra; accesa apre la sua scheda (niente spegnimenti per sbaglio) */
  if (dom === "media_player" && ok(id) && ["off", "standby"].includes(S[id].state) && ((+attr(id, "supported_features") || 0) & 128)) {
    svc("media_player", "turn_on", {}, { entity_id: id }).then(() => toast("📺 " + nm(id) + " · " + t("accendo", "turning on"))).catch(() => {}); return; }
  moreInfo(id);
}
/* un gesto che parte da un'icona: un tocco resta all'icona; se il dito si muove (o è la rotellina) passa alla casa, che gira o ingrandisce.
   Tocco lungo sul nome di una stanza = la inquadra (come sulla stanza: con la casa intera sul telefono il nome la copre quasi tutta) */
function inoltraGesti(ov, cv) {
  let g = null, mangia = 0;
  const pe = (tipo, e, x = e) => new PointerEvent(tipo, { bubbles: true, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary,
    clientX: x.clientX, clientY: x.clientY, screenX: x.screenX, screenY: x.screenY, button: e.button, buttons: e.buttons || 1, pressure: .5 });
  ov.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    clearTimeout(g?.lungo); g = { e, passato: false };
    const st = e.target.closest(".c3nm") && e.target.closest(".c33s")?.dataset.st;
    if (st) g.lungo = setTimeout(() => { if (!g || g.passato) return; mangia = Date.now(); try { navigator.vibrate?.(14); } catch {} inquadraStanza(st); }, 560);
  });
  ov.addEventListener("pointermove", e => {
    if (!g || g.passato || e.pointerId !== g.e.pointerId || Math.hypot(e.clientX - g.e.clientX, e.clientY - g.e.clientY) < 9) return;
    clearTimeout(g.lungo); g.passato = true; cv.dispatchEvent(pe("pointerdown", g.e)); cv.dispatchEvent(pe("pointermove", e));
  });
  const fine = () => { clearTimeout(g?.lungo); g = null; }; ov.addEventListener("pointerup", fine); ov.addEventListener("pointercancel", fine);
  /* dopo il tocco lungo il nome non apre anche la scheda della stanza */
  ov.addEventListener("click", e => { if (Date.now() - mangia < 700) { mangia = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  ov.addEventListener("contextmenu", e => { if (e.target.closest(".c3nm")) e.preventDefault(); });
  ov.addEventListener("wheel", e => { e.preventDefault(); cv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey })); }, { passive: false });
}

/* ================= 🛋️ mobili (parte 3): stati dei dispositivi collegati, «Arreda», trascinare e girare nel 3D ================= */
const SPENTI = ["off", "standby", "unavailable", "unknown"];
/** quanto è aperta una tenda: 0 chiusa … 1 tutta fuori */
function tendaAperta(e, m) {
  const x = e && ok(e) ? S[e] : null;
  if (x) { const p = +x.attributes?.current_position; if (Number.isFinite(p)) return Math.max(0, Math.min(1, p / 100)); return ["open", "opening"].includes(x.state) ? 1 : 0; }
  return m.ap === "chiusa" ? 0 : 1;
}
function statiMobili() {
  if (!V.arr) return;
  const giri = [], robot = [], arie = [], pulsanti = []; let nIrr = 0;
  for (const it of V.arr.items.values()) {
    const e = it.m.ent, Dm = it.D;
    if (Dm.lega === "media") {
      const st = e && ok(e) ? S[e].state : null, on = !!st && !SPENTI.includes(st), play = st === "playing";
      for (const m of it.acc.sch || []) { m.color.set(on ? 0x0c1220 : 0x16181d); m.emissive.setRGB(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0); m.emissiveIntensity = on ? (play ? .95 : .62) : 0; }
      /* 📺 0.8.39 (#45): i LED dietro la TV, col colore e la luminosità della loro luce (m.ent2), anche a TV spenta */
      if (Dm.ledTv) { const e2 = it.m.ent2, b2 = e2 && S[e2] && ok(e2) ? lum(e2) : 0, c2 = b2 ? coloreLuce(e2) : new THREE.Color(0);
        for (const m of it.acc.neo || []) { m.emissive.copy(c2); m.emissiveIntensity = b2 ? .9 + 1.6 * b2 : 0; }
        for (const m of it.acc.alo || []) { m.visible = b2 > 0; if (b2) { m.color.copy(c2); m.opacity = .06 + .16 * b2; } } }
      /* 🔊 0.8.49 (#54): l'impianto audio: spia blu da acceso; mentre suona le membrane battono e il piatto del giradischi gira */
      if (Dm.audio) {
        for (const m of it.acc.led || []) { m.emissive.setRGB(on ? .25 : 0, on ? .55 : 0, on ? 1 : 0); m.emissiveIntensity = on ? 1.5 : 0; }
        if (it.giri?.mem) { if (play) giri.push({ ces: it.giri.mem, batte: .005, v: 11 }); else if (it.giri.mem.userData.z0 != null && it.giri.mem.position.z !== it.giri.mem.userData.z0) { it.giri.mem.position.z = it.giri.mem.userData.z0; chiedi(); } }
        if (it.giri?.pia && play) giri.push({ ces: it.giri.pia, ax: "y", v: 3.5 });
      }
    } else if (Dm.lega === "vmc") {   /* 🌬️ 0.8.49 (#54): la VMC: spia verde e rotore che gira, più veloce con la velocità alta */
      const v = vmcAccesa(e);
      for (const m of it.acc.led || []) { m.emissive.setRGB(v != null ? .2 : 0, v != null ? 1 : 0, v != null ? .45 : 0); m.emissiveIntensity = v != null ? 1.6 : 0; }
      if (v != null && it.giri?.rot) giri.push({ ces: it.giri.rot, ax: "z", v: 2 + 9 * v });
    } else if (Dm.lega === "luce") {
      /* 0.8.29: anche i neon e i LED («neo») e l'alone trasparente (solo da accesa); la giostrina può avere un media player al posto della luce */
      const mp = !!e?.startsWith("media_player."); let b = e && ok(e) && !mp ? lum(e) : 0, col = b ? coloreLuce(e) : new THREE.Color(0);
      /* 0.8.29.1: la seconda luce (m.ent2) accende le parti «…2»; se il mobile ha una parte luminosa sola, la accende la più forte delle due */
      /* 0.8.39: la piantana a tre luci: ogni paralume la sua (m.ent, m.ent2, m.ent3); con una luce sola si accendono tutti e tre */
      const n3 = luciDi(Dm) > 2, e2 = doppiaLuce(Dm) ? it.m.ent2 || (n3 ? e : null) : null, b2 = e2 && ok(e2) ? lum(e2) : 0, col2 = b2 ? coloreLuce(e2) : new THREE.Color(0);
      const e3 = n3 ? it.m.ent3 || e : null, b3 = e3 && ok(e3) && !mp ? lum(e3) : 0, col3 = b3 ? coloreLuce(e3) : new THREE.Color(0);
      if (e2 && !it.acc.par2 && !it.acc.neo2 && !it.acc.alo2 && b2 > b) { b = b2; col = col2; }
      const accendi = (R, bb, cc) => {
        for (const m of it.acc[R[0]] || []) { m.emissive.copy(cc); m.emissiveIntensity = bb ? .55 + 1.2 * bb : 0; }
        for (const m of it.acc[R[1]] || []) { m.emissive.copy(cc); m.emissiveIntensity = bb ? .9 + 1.6 * bb : 0; }
        for (const m of it.acc[R[2]] || []) { m.visible = bb > 0; if (bb) { m.color.copy(cc); m.opacity = .04 + .12 * bb; } } };
      accendi(["par", "neo", "alo"], b, col); accendi(["par2", "neo2", "alo2"], b2, col2); if (n3) accendi(["par3", "neo3", "alo3"], b3, col3);
      /* ventilatore: le pale girano col ventilatore collegato (m.ent2), più veloci con la percentuale alta */
      if (Dm.ventola && it.giri?.pale) { const fe = it.m.ent2; if (fe && ok(fe) && isOn(fe)) { const pc = +attr(fe, "percentage"); giri.push({ ces: it.giri.pale, ax: "y", v: 2.5 + 7 * (Number.isFinite(pc) ? cl(pc / 100, 0, 1) : .5) }); } }
      /* 🏡 0.8.49 (#54): le lamelle della pergola, aperte quanto la cover collegata (o come scelto) */
      if (it.m.k === "pergola") { const a = -lamelleAperte(it.m) * 1.35; for (const [k, gr] of Object.entries(it.giri || {})) if (/^l\d+$/.test(k) && Math.abs(gr.rotation.x - a) > 1e-3) { gr.rotation.x = a; chiedi(); } }
      if (Dm.giostra && it.giri?.gio && (mp ? S[e]?.state === "playing" : b > 0)) giri.push({ ces: it.giri.gio, ax: "y", v: .8 });
    } else if (Dm.lega === "elettro" && Dm.caffe) {   /* ☕ 0.8.29: accesa = spia e filo di vapore; mentre fa il caffè (in funzione) il caffè scende nella tazzina */
      const st = elettroStato(e);
      for (const m of it.acc.led || []) { m.emissive.setRGB(st.acceso ? .35 : 0, st.acceso ? 1 : 0, st.acceso ? .5 : 0); m.emissiveIntensity = st.acceso ? 1.5 : 0; }
      for (const m of it.acc.vap || []) { m.visible = st.acceso; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = .45; }
      for (const m of it.acc.caf || []) m.visible = st.eroga;
      if (st.acceso && it.giri?.vap) giri.push({ ces: it.giri.vap, ax: "y", v: 1.3 });
    } else if (Dm.lega === "elettro") {
      const on = elettroAcceso(e);
      for (const m of it.acc.forno || []) { m.emissive.setRGB(on ? 1 : 0, on ? .42 : 0, on ? .1 : 0); m.emissiveIntensity = on ? 1.4 : 0; }
      for (const m of it.acc.led || []) { m.emissive.setRGB(on ? .2 : 0, on ? .62 : 0, on ? 1 : 0); m.emissiveIntensity = on ? 1.5 : 0; }
      if (it.ces && on) giri.push({ ces: it.ces });
    } else if (Dm.lega === "caldo") {   /* termosifoni: rosso caldo mentre il termostato o la valvola scaldano */
      const on = scalda(e);
      for (const m of it.acc.rad || []) { m.emissive.setRGB(on ? 1 : 0, on ? .28 : 0, on ? .08 : 0); m.emissiveIntensity = on ? .55 : 0; }
    } else if (Dm.lega === "clima" && Dm.esterna) {   /* ❄️ 0.8.39 (#45): l'unità esterna: le pale girano mentre il clima (o il secondo, m.ent2) lavora, più veloci con la ventola alta */
      const f1 = flussoClima(e), f2 = flussoClima(it.m.ent2), vel = Math.max(f1 ? f1.vel : -1, f2 ? f2.vel : -1);
      if (vel >= 0) for (const k of ["ven", "ven2"]) if (it.giri?.[k]) giri.push({ ces: it.giri[k], ax: "z", v: 3 + 9 * vel });
    } else if (Dm.lega === "irrig") {   /* 💧 0.8.39 (#45): irrigatori, tubo gocciolante e doccia: l'acqua si vede solo mentre la zona bagna */
      const on = irrAttiva(e);
      for (const m of [...(it.acc.get || []), ...(it.acc.bag || [])]) m.visible = on;
      if (it.giri?.test && Math.abs(it.giri.test.position.y - (on ? .06 : 0)) > 1e-4) it.giri.test.position.y = on ? .06 : 0;   // la testina sale
      if (it.giri?.goc && !on) { it.giri.goc.position.y = 0; for (const m of it.acc.get || []) m.opacity = .5; }
      if (on && !leggera() && nIrr < 30) { nIrr++;   /* con la grafica leggera, o oltre 30 insieme: l'acqua c'è ma ferma */
        if (it.giri?.get) { const x = misure(it.m), Sa = settore(x) * Math.PI / 180, imp = x.tipo === "impatto";
          giri.push(Sa >= 2 * Math.PI - .01 ? { ces: it.giri.get, ax: "y", v: imp ? 1.6 : .7 } : { ces: it.giri.get, ax: "y", v: imp ? 1.8 : .55, osc: [0, Sa / 2] }); }
        if (it.giri?.goc) giri.push(Dm.irr === "doccia" ? { ces: it.giri.goc, cade: PASSO_GOCCE, v: 4 } : { ces: it.giri.goc, cade: .012, v: .9, mats: it.acc.get }); }
    } else if (Dm.lega === "allaga") {   /* 🟩 0.8.39: il pozzetto bagnato: l'acqua dentro (col coperchio aperto) e il bordo che pulsa d'azzurro */
      const on = bagnato(e);
      for (const m of it.acc.get || []) m.visible = on;
      for (const m of it.acc.neo || []) { m.emissive.setRGB(on ? .25 : 0, on ? .65 : 0, on ? 1 : 0); m.emissiveIntensity = on ? 1.5 : 0; if (on) pulsanti.push(m); }
    } else if (Dm.lega === "clima") {   /* condizionatore: azzurro quando raffresca, arancione quando scalda, bianco con la sola ventola */
      const k = climaModo(e), c = k === "freddo" ? [.25, .7, 1] : k === "caldo" ? [1, .45, .12] : k === "aria" ? [.85, .9, 1] : [0, 0, 0];
      for (const m of it.acc.led || []) { m.emissive.setRGB(...c); m.emissiveIntensity = k ? 1.6 : 0; }
      const fl = flussoClima(e); aria(it, fl); if (fl) arie.push(it);
    } else if (Dm.lega === "robot") {   /* robot aspirapolvere: la spia verde e, mentre pulisce, gira per la sua stanza (muoviRobot) */
      const on = robotPulisce(e);
      for (const m of it.acc.led || []) { m.emissive.setRGB(on ? .2 : 0, on ? 1 : 0, on ? .4 : 0); m.emissiveIntensity = on ? 1.6 : 0; }
      if (on) robot.push(it); else if (it.rob) { it.g.position.x = it.m.x; it.g.position.z = it.m.y; it.g.rotation.y = -rad(+it.m.a || 0); it.rob = null; chiedi(); }
    } else if (Dm.lega === "tenda") {   /* 🏖 tende da sole (0.8.24.3): aperte quanto quella vera (cover: posizione o aperta/chiusa); senza, come scelto nella scheda */
      const f = tendaAperta(e, it.m), gr = it.giri?.tel, ax = Dm.anima?.tel || "z";
      if (gr) { const v = Math.max(.04, f); if (Math.abs(gr.scale[ax] - v) > .001) { gr.scale[ax] = v; chiedi(); } }
    } else if (Dm.lega === "fv") {   /* ☀️ 0.8.29.3: più producono più le celle brillano (dal blu scuro all'azzurro chiaro); l'inverter accende il display e la spia */
      const w = fvW(e) || 0, x = misure(it.m), picco = Dm.inv ? 6000 : Math.max(300, campoFv(x).nf * campoFv(x).nc * 420), p = cl(w / picco, 0, 1);
      if (Dm.inv) {
        const st = invStato(it.m.ent2) ?? (w > 20 ? "ok" : e && S[e] ? "attesa" : null), c = st === "ok" ? [.2, 1, .4] : st === "attesa" ? [1, .78, .1] : st === "errore" ? [1, .2, .15] : [0, 0, 0];
        for (const m of it.acc.led || []) { m.emissive.setRGB(...c); m.emissiveIntensity = st ? 1.6 : 0; }
        for (const m of it.acc.sch || []) { const on = w > 0 || st === "ok"; m.color.set(on ? 0x0c1220 : 0x16181d); m.emissive.setRGB(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0); m.emissiveIntensity = on ? .7 : 0; }
      } else for (const m of it.acc.led || []) { m.emissive.setRGB(.05 + .25 * p, .15 + .35 * p, .4 + .45 * p); m.emissiveIntensity = w > 5 ? .05 + .3 * p : 0; m.roughness = .38; m.metalness = 0; }
    } else if (Dm.lega === "batteria") {   /* 🔋 la barra sale con la carica (verde, gialla sotto il 40 %, rossa sotto il 15 %); ↑ in carica, ↓ in scarica */
      const w = batW(e), soc = batSoc(it.m.ent2), c = soc == null ? [.4, .7, 1] : soc < 15 ? [1, .25, .15] : soc < 40 ? [1, .78, .15] : [.25, 1, .45];
      if (it.giri?.liv) { it.giri.liv.scale.y = soc == null ? 1 : Math.max(.03, soc / 100); }
      for (const m of it.acc.neo || []) { m.emissive.setRGB(...c); m.emissiveIntensity = soc != null || w != null ? 1.4 : 0; }
      const carica = w != null && w < -20, scarica = w != null && w > 20;
      for (const m of it.acc.par || []) { m.visible = carica; m.emissive.setRGB(.25, 1, .45); m.emissiveIntensity = 1.6; }
      for (const m of it.acc.par2 || []) { m.visible = scarica; m.emissive.setRGB(1, .6, .15); m.emissiveIntensity = 1.6; }
    } else if (Dm.lega === "wallbox") {   /* 🔌 spia blu pronta, verde che pulsa in carica, gialla in attesa, rossa con errore; spenta senza collegamento */
      const st = wbStato(e).k, c = { pronta: [.15, .45, 1], carica: [.2, 1, .4], attesa: [1, .8, .1], errore: [1, .2, .15] }[st] || [0, 0, 0];
      for (const m of it.acc.led || []) { m.emissive.setRGB(...c); m.emissiveIntensity = st === "spenta" ? 0 : 1.7; if (st === "carica") pulsanti.push(m); }
    } else if (Dm.lega === "elettro2") {   /* lavatrice e asciugatrice nello stesso mobile: ognuna il suo cestello */
      if (it.ces && elettroAcceso(e)) giri.push({ ces: it.ces });
      if (it.ces2 && elettroAcceso(it.m.ent2)) giri.push({ ces: it.ces2 });
    }
  }
  V.giri = giri; V.robot = robot; V.arie = arie; V.pulsa = pulsanti;
  if (pulsanti.length && !menoMoto()) pulsa();
  for (const it of arie) passoAria(it.aria, fermo() ? 1.35 : performance.now() / 1000);
  if (arie.length && !fermo()) soffia();
  if (giri.length && !menoMoto()) giraCestelli();
  if (robot.length && !menoMoto()) muoviRobot();
}
/* 🌬️ il getto d'aria dello split (0.8.28, #43): particelle trasparenti che escono dall'aletta, azzurre quando raffresca, arancioni quando scalda,
   bianche con la sola ventola o deumidifica; più veloci e lunghe con la ventola alta, il getto oscilla col «swing» (su e giù e/o di lato).
   Ogni particella tiene la direzione che aveva quando è uscita, così l'oscillazione si vede come un'onda. 25 passi al secondo, solo se si vede;
   con «Riduci movimento» o la grafica leggera il getto resta fermo. */
const SOFFIO = { freddo: [.16, .55, 1], caldo: [1, .42, .08], aria: [.97, .98, 1] };
let SOFFI = null, ariaT = 0;
const fermo = () => menoMoto() || leggera();
function texSoffio() {
  if (SOFFI) return SOFFI;
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), R = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  R.addColorStop(0, "rgba(255,255,255,1)"); R.addColorStop(.35, "rgba(255,255,255,.8)"); R.addColorStop(.7, "rgba(255,255,255,.25)"); R.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = R; g.fillRect(0, 0, 64, 64);
  SOFFI = new THREE.CanvasTexture(c); SOFFI.colorSpace = THREE.SRGBColorSpace; return SOFFI;
}
function aria(it, fl) {
  if (!fl) { if (it.aria) it.aria.pts.visible = false; return; }
  if (!it.aria) {
    const N = V.q === "alta" ? 150 : 70, geo = new THREE.BufferGeometry(), x = misure(it.m);
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N * 4), 4));
    const mat = new THREE.PointsMaterial({ size: .26, map: texSoffio(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 4; pts.raycast = () => {}; pts.position.set(0, .03, x.d / 2);
    it.g.add(pts);
    const r = (i, k) => { const v = Math.sin(i * 91.7 + k * 37.3) * 43758.5; return v - Math.floor(v); };
    it.aria = { pts, geo, mat, N, w: x.w, seme: Array.from({ length: N }, (_, i) => [r(i, 1), r(i, 2) * 2 - 1, r(i, 3) * 2 - 1]) };
    const lib = it.libera; it.libera = () => { lib(); geo.dispose(); mat.dispose(); };
  }
  it.aria.fl = fl; it.aria.pts.visible = true;
}
function passoAria(A_, ts) {
  const { N, seme, fl, w } = A_, vel = .7 + 1.5 * fl.vel, L = 1.1 + 1.9 * fl.vel, c = SOFFIO[fl.k], P = A_.geo.attributes.position.array, Co = A_.geo.attributes.color.array;
  const giu = fl.k === "caldo" ? -.95 : fl.k === "freddo" ? -.3 : -.5;   /* l'aria calda va verso il pavimento, quella fredda più dritta */
  for (let i = 0; i < N; i++) {
    const s = seme[i], vita = (ts * vel / L + s[0]) % 1, te = ts - vita * L / vel;
    const p = giu + (fl.swing.v ? Math.sin(te * 1.1) * .38 : 0), yw = (fl.swing.o ? Math.sin(te * .8) * .6 : 0) + s[1] * .1;
    const d = vita * L, ap = .03 + vita * (.22 + .2 * fl.vel);
    P[i * 3] = s[1] * w * .4 + Math.sin(yw) * d * Math.cos(p);
    P[i * 3 + 1] = Math.sin(p) * d + s[2] * ap * .6;
    P[i * 3 + 2] = Math.cos(yw) * Math.cos(p) * d + Math.abs(s[2]) * ap * .3;
    Co[i * 4] = c[0]; Co[i * 4 + 1] = c[1]; Co[i * 4 + 2] = c[2]; Co[i * 4 + 3] = Math.min(1, Math.sin(Math.PI * vita) * 1.3) * (.42 + .3 * fl.vel);
  }
  A_.geo.attributes.position.needsUpdate = true; A_.geo.attributes.color.needsUpdate = true;
}
function soffia() {
  if (ariaT) return;
  const passo = () => {
    ariaT = 0;
    if (!V.renderer || !V.arie?.length || document.hidden || !V.el?.isConnected || fermo()) return;
    const ts = performance.now() / 1000; for (const it of V.arie) passoAria(it.aria, ts);
    const vede = V.arie.some(it => { it.g.getWorldPosition(PG); const [x, y, z] = aSchermo(PG); return z < 1 && x > -80 && y > -80 && x < V.W + 80 && y < V.H + 80; });
    if (vede) chiedi();
    ariaT = setTimeout(passo, vede ? 40 : 400);
  };
  ariaT = setTimeout(passo, 40);
}
/* 🤖 il robot aspirapolvere (0.8.21, idea di Fabrizio): mentre pulisce va dritto per la sua stanza e quando trova un muro gira a caso;
   mentre torna alla base va verso il punto dove l'hai messo. 20 passi al secondo, solo se la pagina si vede. */
let robT = 0, robPrima = 0;
function muoviRobot() {
  if (robT) return;
  robPrima = performance.now();
  const passo = () => {
    robT = 0;
    if (!V.renderer || !V.robot?.length || document.hidden || !V.el?.isConnected || menoMoto()) return;
    const ora = performance.now(), dt = Math.min(.2, (ora - robPrima) / 1000); robPrima = ora;
    for (const it of V.robot) {
      if (V.arreda) continue;
      if (!it.rob) { const pz = (V.parti || []).find(x => x.arr?.items?.has(it.m.id)), st = pz ? stanzaIn(pz.P, [it.m.x, it.m.y]) : null;
        it.rob = { p: [it.g.position.x, it.g.position.z], a: Math.random() * Math.PI * 2, pts: st?.pts || null }; }
      const R = it.rob, torna = S[it.m.ent]?.state === "returning", libero = q => R.pts ? G.dentro(q, R.pts) && G.spazioIntorno(q, R.pts) > .22 : G.dist(q, [it.m.x, it.m.y]) < 2;
      if (torna) { const v = [it.m.x - R.p[0], it.m.y - R.p[1]], l = Math.hypot(...v); if (l > .02) R.a = Math.atan2(v[0], v[1]); else continue; }
      const k = .22 * dt, q = [R.p[0] + Math.sin(R.a) * k, R.p[1] + Math.cos(R.a) * k];
      if (torna || libero(q)) R.p = q;
      else for (let i = 0; i < 16; i++) { const a = R.a + Math.PI * (.5 + Math.random()), t2 = [R.p[0] + Math.sin(a) * .3, R.p[1] + Math.cos(a) * .3]; if (libero(t2) || i === 15) { R.a = a; break; } }
      it.g.position.x = R.p[0]; it.g.position.z = R.p[1]; it.g.rotation.y = R.a;
    }
    chiedi();
    robT = setTimeout(passo, 50);
  };
  robT = setTimeout(passo, 50);
}
/* il cestello gira piano mentre lavora: 12 disegni al secondo bastano, solo se la lavatrice si vede sullo schermo
   (altrimenti ricontrolla ogni tanto), e non contano per la misura degli fps */
let giroT = 0, giroPrima = 0;
const PG = new THREE.Vector3();
const siVede = g => { g.ces.getWorldPosition(PG); const [x, y, z] = aSchermo(PG); return z < 1 && x > -30 && y > -30 && x < V.W + 30 && y < V.H + 30; };
/* 🔌 0.8.29.3: la spia della wallbox in carica pulsa piano (10 passi al secondo, solo se si vede; con «Riduci movimento» resta accesa fissa) */
let pulsaT = 0;
function pulsa() {
  if (pulsaT) return;
  const passo = () => {
    pulsaT = 0;
    if (!V.renderer || !V.pulsa?.length || document.hidden || !V.el?.isConnected || menoMoto()) return;
    const k = .9 + .9 * (.5 + .5 * Math.sin(performance.now() / 1000 * 3.2)); for (const m of V.pulsa) m.emissiveIntensity = k;
    chiedi(); pulsaT = setTimeout(passo, 100);
  };
  pulsaT = setTimeout(passo, 100);
}
function giraCestelli() {
  if (giroT) return;
  giroPrima = performance.now();
  const passo = () => {
    giroT = 0;
    if (!V.renderer || !V.giri?.length || document.hidden || !V.el?.isConnected || menoMoto()) return;
    const ora = performance.now(), dt = Math.min(.25, (ora - giroPrima) / 1000); giroPrima = ora;
    const ts = ora / 1000;
    for (const x of V.giri) {
      if (x.osc) x.ces.rotation[x.ax || "y"] = x.osc[0] + x.osc[1] * Math.sin(ts * x.v);   // 0.8.39: avanti e indietro (irrigatori a settore)
      else if (x.batte) { const u = x.ces.userData; if (u.z0 == null) u.z0 = x.ces.position.z; x.ces.position.z = u.z0 + x.batte * Math.max(0, Math.sin(ts * x.v)) * (.6 + .4 * Math.sin(ts * 1.7)); }   // 0.8.49: le membrane delle casse
      else if (x.cade != null) { const f = (ts * x.v) % 1; x.ces.position.y = -f * x.cade; if (x.mats) for (const m of x.mats) m.opacity = .05 + .55 * (1 - f); }   // le gocce che scendono
      else x.ces.rotation[x.ax || "z"] -= dt * (x.v || 2.4);
    }
    const vede = V.giri.some(siVede); if (vede) chiedi();
    giroT = setTimeout(passo, vede ? 83 : 400);
  };
  giroT = setTimeout(passo, 83);
}

/* ---------- «🛋️ Arreda»: il pannello dei mobili sopra la casa (a sinistra sul PC, sotto sul telefono) ---------- */
ACT.c3arreda = () => {
  if (!isAdmin()) return;
  if (V.f === "*") return toast(t("Per arredare scegli un piano.", "To furnish, pick a floor."));
  V.arreda = !V.arreda;
  if (V.arreda) { A.ridisegna = ridisegnaArreda; A.f = V.f; V.el.querySelector(".c33st").hidden = true; }
  else A.sel = null;
  V.dimensioni = null; riquadri(); pannello3d(); selezione3d(); icone(); chiedi();
};
function ridisegnaArreda() { if (!V.renderer) return; pannello3d(); selezione3d(); chiedi(); }
function pannello3d() {
  const tela = V.el?.querySelector(".c33tela"), pan = V.el?.querySelector(".c33pan"), sotto = V.el?.querySelector(".c33sotto"); if (!pan) return;
  tela.classList.toggle("arreda", !!V.arreda);
  V.el.querySelector(".c33ar")?.setAttribute("aria-pressed", String(!!V.arreda));
  if (!V.arreda) { if (!pan.hidden) { pan.hidden = true; pan.innerHTML = ""; } if (sotto.querySelector(".c33ins")) patch(sotto, ""); return; }
  A.f = V.f;
  const h = `<div class="c3ins c33ins">${pannello(V.f)}</div>`;
  if (stretto()) { if (!pan.hidden) { pan.hidden = true; pan.innerHTML = ""; } patch(sotto, h); }
  else { if (sotto.firstChild) patch(sotto, ""); pan.hidden = false; patch(pan, h); }
}
/* il mobile scelto: un contorno (blu, rosso se si sovrappone) e la maniglia ↻ per girarlo */
function togliSelezione() { if (V.selG) { V.scene?.remove(V.selG); V.selG.geometry.dispose(); V.selG.material.dispose(); V.selG = null; } }
function selezione3d() {
  togliSelezione();
  const man = V.el?.querySelector(".c33man"), it = V.arreda && A.sel ? V.arr?.items.get(A.sel) : null;
  if (!it) { if (man?.firstChild) man.innerHTML = ""; return; }
  const x = misure(it.m), alto = Math.max(.04, Math.min(cima(it.m), V.modo === "tagliata" && !it.fantasma ? Math.max(V.mod.H, x.q + .04) : 9) - x.q);
  const box = new THREE.BoxGeometry(x.w + .04, alto + .02, x.d + .04), geo = new THREE.EdgesGeometry(box); box.dispose();
  const L = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: conflitti(V.f).has(it.m.id) ? 0xff453a : 0x0a84ff, depthTest: false, transparent: true, opacity: .95 }));
  L.position.set(it.m.x, x.q + alto / 2, it.m.y); L.rotation.y = -rad(+it.m.a || 0); L.renderOrder = 10; V.scene.add(L); V.selG = L;
  if (!man.firstChild) man.innerHTML = `<button class="c33gira" data-c3gira title="${t("Trascina per girare (a scatti di 15°)", "Drag to turn (in 15° steps)")}" aria-label="${t("Gira il mobile", "Turn the piece")}">↻</button>`;
  posizionaManiglia(); chiedi();
}
function posizionaManiglia() {
  const b = V.el?.querySelector(".c33gira"); if (!b) return;
  const it = A.sel ? V.arr?.items.get(A.sel) : null; if (!it) return;
  const g = it.g.position, m = { ...it.m, x: g.x, y: g.z, a: -it.g.rotation.y * 180 / Math.PI };
  const p = puntoGira(m, misure(m), .42), [sx, sy, z] = aSchermo(new THREE.Vector3(p[0], .02, p[1]));
  b.style.visibility = z > 1 ? "hidden" : ""; b.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-50%)`;
}
const PIANO0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), HIT = new THREE.Vector3();
/** il punto del pavimento sotto il dito (in metri della pianta), o null se si guarda il cielo */
function suPavimento(cx, cy) {
  if (!V.renderer) return null;
  const r = V.renderer.domElement.getBoundingClientRect(); NDC.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
  RC.setFromCamera(NDC, V.camera); return RC.ray.intersectPlane(PIANO0, HIT) ? [HIT.x, HIT.z] : null;
}
function mobileSotto3d(cx, cy) {
  if (!V.arr) return null;
  const r = V.renderer.domElement.getBoundingClientRect(); NDC.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
  RC.setFromCamera(NDC, V.camera);
  /* il primo oggetto colpito: se davanti c'è un muro, il dito gira la casa (non prende il mobile dietro) */
  const h = RC.intersectObjects([V.arr.gruppo, ...(V.mod ? [V.mod.gruppo] : [])], true).find(x => x.object.visible && !(x.object.material?.transparent && !x.object.userData.mobile));
  let o = h?.object; while (o && !o.userData.mobile) o = o.parent;
  return o ? o.userData.mobile : null;
}
/* arredando: un dito (o il mouse) su un mobile lo sposta, sulla maniglia lo gira; altrove la casa gira come sempre */
function gestiMobili(tela, cv) {
  let d = null;
  tela.addEventListener("pointerdown", e => {
    if (!V.arreda || !V.arr || d) return;
    const gira = !!e.target.closest?.("[data-c3gira]");
    if (e.target !== cv && !gira) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const id = gira ? A.sel : mobileSotto3d(e.clientX, e.clientY), it = id ? V.arr.items.get(id) : null, h = it && suPavimento(e.clientX, e.clientY);
    if (!it || !h) return;
    e.stopPropagation(); e.preventDefault();
    d = { id: e.pointerId, it, gira, m0: { ...it.m }, off: [h[0] - it.m.x, h[1] - it.m.y], x: e.clientX, y: e.clientY, mosso: false, muri: G.muri(V.P, cfg()).muri, ora: null };
    if (A.sel !== it.m.id) { A.sel = it.m.id; A.f = V.f; ridisegnaArreda(); }
    V.controls.enabled = false; V.el.querySelector(".c33hint")?.classList.add("via");
    try { tela.setPointerCapture(e.pointerId); } catch {}
  }, true);
  tela.addEventListener("pointermove", e => {
    if (!d || e.pointerId !== d.id) return;
    e.stopPropagation();
    if (!d.mosso && Math.hypot(e.clientX - d.x, e.clientY - d.y) < (e.pointerType === "mouse" ? 4 : 9)) return;
    d.mosso = true;
    /* il modello rifatto nel frattempo (salvato da un altro dispositivo): continuo col mobile nuovo */
    const it = V.arr?.items.get(d.m0.id); if (!it) { V.controls.enabled = true; d = null; return; } d.it = it;
    const h = suPavimento(e.clientX, e.clientY); if (!h) return;
    let { x, y, a } = d.m0;
    if (d.gira) { const v = [h[0] - d.m0.x, h[1] - d.m0.y]; if (Math.hypot(v[0], v[1]) < .06) return; a = normAng(Math.round(Math.atan2(-v[0], v[1]) * 180 / Math.PI / 15) * 15); }
    else { const r = appoggia({ ...d.m0, x: Math.round((h[0] - d.off[0]) * 100) / 100, y: Math.round((h[1] - d.off[1]) * 100) / 100 }, V.P, cfg(), { muri: d.muri }); x = r.x; y = r.y; a = r.a; }
    d.ora = { x, y, a };
    d.it.g.position.x = x; d.it.g.position.z = y; d.it.g.rotation.y = -rad(a);
    if (V.selG) { V.selG.position.x = x; V.selG.position.z = y; V.selG.rotation.y = -rad(a); }
    chiedi();
  }, true);
  const su = e => {
    if (!d || e.pointerId !== d.id) return;
    const x = d; d = null; V.controls.enabled = true; e.stopPropagation();
    if (e.type === "pointercancel") {   /* gesto interrotto dal sistema: il mobile torna dov'era, niente salvato */
      const a = -rad(+x.m0.a || 0); x.it.g.position.x = x.m0.x; x.it.g.position.z = x.m0.y; x.it.g.rotation.y = a;
      if (V.selG) { V.selG.position.x = x.m0.x; V.selG.position.z = x.m0.y; V.selG.rotation.y = a; } chiedi(); return;
    }
    if (!x.mosso || !x.ora) return;
    /* salvo: il modello si rifà con la posizione nuova (e ricontrolla le sovrapposizioni) */
    muta(dd => { const m = dd.piani?.[V.f]?.mobili?.find(o => o.id === x.m0.id); if (!m) return false; m.x = +x.ora.x.toFixed(3); m.y = +x.ora.y.toFixed(3); m.a = x.ora.a; });
  };
  tela.addEventListener("pointerup", su, true); tela.addEventListener("pointercancel", su, true);
}
/* qui si posano i mobili trascinati dal pannello (con «Arreda» acceso) */
POSA.add({
  attivo: () => !!V.arreda && !!V.renderer && !!V.el?.isConnected && UI.page === "casa3d" && !UI.edit,
  tela: () => V.el?.querySelector(".c33tela"),
  punto: (x, y) => suPavimento(x, y),
  f: () => V.f,
  centro: () => {
    const p = [V.controls.target.x, V.controls.target.z]; if (stanzaIn(V.P, p) || !V.mod?.stanze.size) return p;
    return [...V.mod.stanze.values()].map(s => s.centro).sort((a, b) => G.dist(a, p) - G.dist(b, p))[0] || p;
  },
});

/* ================= disegno su richiesta, animazioni, misura degli fps ================= */
function chiedi() { if (!raf && V.renderer && !document.hidden) raf = requestAnimationFrame(fotogramma); }
const FPS = { prima: 0, campioni: [], salta: 10 };
function fotogramma(now) {
  raf = 0; if (!V.renderer || !V.el?.isConnected) return;
  const daCatena = catena; catena = false;
  let ancora = passoAnimazioni(now);
  if (V.controls.update()) ancora = true;
  trasparenze();
  V.renderer.render(V.scene, V.camera);
  cielo();
  posiziona();
  misuraFps(now, daCatena);
  if (ancora) { catena = true; chiedi(); } else FPS.prima = 0;
}
/* «Intera»: i muri esterni con il lato di fuori verso chi guarda diventano trasparenti (con le loro finestre e porte) */
const TENUI = new Map();
function tenue(m) {
  if (TENUI.has(m)) return TENUI.get(m);
  const x = m.clone(); x.transparent = true; x.opacity = Math.min(m.opacity ?? 1, .14); x.depthWrite = false; TENUI.set(m, x); return x;
}
function trasparenze() {
  if (!V.mod || V.completa) return;
  const vivo = V.modo === "intera", c = V.camera.position, tg = V.controls.target, dx = c.x - tg.x, dz = c.z - tg.z, l = Math.hypot(dx, dz) || 1;
  const alto = Math.hypot(dx, dz) < (c.y - tg.y) * .25;   // dall'alto i muri non coprono niente
  for (const w of V.mod.muri) {
    const via = vivo && !alto && !!w.fuori && (w.fuori[0] * dx + w.fuori[1] * dz) / l > .18;
    if (w.via === via) continue; w.via = via;
    for (const ms of w.pezzi) {
      if (!ms.userData.mat) ms.userData.mat = ms.material;
      const o = ms.userData.mat; ms.material = via ? (Array.isArray(o) ? o.map(tenue) : tenue(o)) : o;
    }
  }
}
function passoAnimazioni(now) {
  if (!V.anim.length) return false;
  const resto = [];
  for (const a of V.anim) {
    const q = cl((now - a.t0) / a.ms, 0, 1), e = q < .5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2;
    if (a.tipo === "cam") { V.camera.position.lerpVectors(a.p0, a.p1, e); V.controls.target.lerpVectors(a.t0p, a.t1, e); if (q >= 1) salvaCamera(); }
    else apriAnte(a.mo, a.da + (a.dest - a.da) * e);
    if (q < 1) resto.push(a);
  }
  V.anim = resto; return true;
}
/* gli fps si contano solo sui fotogrammi di fila (animazioni, gesti che rallentano): se scendono sotto 30 abbasso il livello */
function misuraFps(now, daCatena) {
  if (!daCatena) { FPS.prima = now; return; }
  if (FPS.prima && now - FPS.prima < 600) { if (FPS.salta > 0) FPS.salta--; else FPS.campioni.push(now - FPS.prima); }
  FPS.prima = now;
  if (FPS.campioni.length < 40) return;
  const s = FPS.campioni.sort((a, b) => a - b), fps = 1000 / s[Math.floor(s.length / 2)]; FPS.campioni = [];
  V.fps = Math.round(fps);
  if (fps < 30) abbassa(V.fps);
}
function abbassa(fps) {
  if (qualitaScelta() !== "auto" || !V.q) return;
  const prima = V.q, dopo = prima === "alta" ? "semplice" : "2d";
  sSet("c3qAuto", dopo); FPS.salta = 10;
  toast(dopo === "2d" ? t(`La casa in 3D va a scatti qui (${fps} fps): ti mostro la pianta 2D. In ⚙️ puoi rimettere la 3D.`, `The 3D home stutters here (${fps} fps): showing the 2D plan. You can switch back in ⚙️.`)
    : t(`La casa in 3D andava a scatti (${fps} fps): passo alla grafica semplice. In ⚙️ puoi cambiarla.`, `The 3D home was stuttering (${fps} fps): switching to simple graphics. You can change it in ⚙️.`), false,
    [t("Tieni com'era", "Keep it as it was"), () => { sSet("c3q", prima); render(true); }]);
  render(true);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { chiedi(); if (V.giri?.length) giraCestelli(); if (V.robot?.length) muoviRobot(); if (V.arie?.length && !fermo()) soffia(); } });

/** ⚙️ «Sole e luna nel cielo» cambiato: ridisegna */
export function ridisegnaCielo() { if (!V.renderer) return; cielo(true); chiedi(); }
/** per le prove (tools/mock/casa3d_3d.mjs) */
export const prova = {
  V, vistaCasa, aSchermo: (x, y, z) => aSchermo(new THREE.Vector3(x, y, z)), foto: () => FOTO,
  sfera: () => { SPH.setFromVector3(V.camera.position.clone().sub(V.controls.target)); return { r: SPH.radius, pol: SPH.phi, az: SPH.theta, t: V.controls.target.toArray() }; },
  gira: (dAz, dPol = 0) => { SPH.setFromVector3(V.camera.position.clone().sub(V.controls.target)); SPH.theta += dAz; SPH.phi = cl(SPH.phi + dPol, .05, 1.3); V.camera.position.setFromSpherical(SPH).add(V.controls.target); V.controls.update(); chiedi(); },
  /** finge 40 fotogrammi di fila a questi fps (per provare la discesa di livello senza dipendere dalla macchina) */
  suPavimento: (x, y) => suPavimento(x, y),
  /* ☀️ il cielo (0.8.28): una data fissa per la luna, dove stanno sole e luna sullo schermo, la direzione di un azimut nella pianta */
  data: d => { DATA_PROVA = d ? new Date(d) : null; V.ver = -1; statiCambiati(); cielo(true); chiedi(); return V.astro; },
  cieloP: () => V.cieloP, dirCielo: az => dirCielo(az),
  simulaFps: fps => { FPS.salta = 0; FPS.campioni = Array(39).fill(1000 / fps); let t = 1000; FPS.prima = t; misuraFps(t + 1000 / fps, true); },
};
