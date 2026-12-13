/* Lettore video unico per le telecamere (pagina Telecamere, Sicurezza, pagine create dall'utente).
   Per ogni telecamera prova, in quest'ordine: WebRTC → HLS → MJPEG → una foto ogni 2 secondi.
   Solo API ufficiali di Home Assistant:
     camera/capabilities              quali flussi offre la telecamera (frontend_stream_types)
     camera/webrtc/get_client_config  server ICE, canale dati, candidati subito o man mano
     camera/webrtc/offer              (sottoscrizione) → session, answer, candidate, error
     camera/webrtc/candidate          i candidati ICE del browser
     camera/stream                    indirizzo .m3u8 per HLS
     /api/camera_proxy_stream/…       MJPEG;  /api/camera_proxy/…  foto singola
   Il dispositivo ricorda il metodo che ha funzionato (sGet/sSet) e la volta dopo parte da quello.
   Gli stream si chiudono davvero quando il foglio si chiude, si cambia pagina o la plancia va in secondo piano.

   Uso: un segnaposto <div class="vp1" data-keep data-cam="camera.x" data-ruolo="diretta|anteprima"></div> nel codice della pagina;
   il lettore si monta da solo quando compare e si smonta quando sparisce. data-cam è la telecamera della plancia: il flusso
   e il metodo li leggo dalle scelte fatte con ✏️ (diretta = flusso principale, anteprima = flusso leggero, in piccolo e senza comandi). */
import { S, REG, ACT, LAYOUT, UI, conn, t, esc, nm, nmHA, ok, attr, ws, sGet, sSet, openSheet, closeSheet, render, areaOf, AREAS, toast, $, LOC, ents, excluded, isManual, HOOKS, idsDi, cached } from "./core.js";
import { comandiFoglio, cosaVede, oraFotoSalvata, quandoFoto, fotoSalvata } from "./camextra.js";

const ORDINE = ["webrtc", "hls", "mjpeg", "foto"];
const NOME = { webrtc: "WebRTC", hls: "HLS", mjpeg: "MJPEG", foto: t("Foto", "Photo") };
/* quanto aspetto il primo fotogramma prima di passare al metodo dopo */
const ATTESA = { webrtc: 8000, hls: 16000, mjpeg: 10000, foto: 10000 };
const memoria = id => sGet("camMetodo_" + id);
/* diretta ferma (0.8.11, #1): Arlo (hass-aarlo) chiude la diretta quando la telecamera inizia a registrare per un movimento
   e la plancia restava sull'ultimo fotogramma, o sulla foto salvata al movimento, come se fosse dal vivo. Ora:
   - per ogni diretta video, se per FERMO_MS non arrivano fotogrammi nuovi compare «⏸ diretta ferma · ↻ riprova» (il flusso resta aperto);
   - per Arlo (aarlo/arlo), quando lo stato della telecamera cambia (idle → recording…) la diretta si riapre da sola,
     e prima di aprirla chiedo alla telecamera di partire (aarlo.camera_start_stream, se il servizio c'è);
   - per Arlo la «foto ogni 2 s» è l'ultima foto salvata, non la diretta: la mostro spenta, con l'ora, e con «↻ riprova». */
const FERMO_MS = 6000;
const ARLO = ["aarlo", "arlo"];
const arlo = id => ARLO.includes(REG[id]?.platform);
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" }));
/* la «foto ogni 2 s» non la ricordo: è il ripiego, la volta dopo riprovo i metodi veri */
const ricorda = (id, m) => { if (m !== "foto") sSet("camMetodo_" + id, m); };

/* ================= telecamere della plancia: flussi, gruppi, ordine =================
   Scelte in LAYOUT.telecamere = { voci: { id: { diretta, anteprima, m, ma, gruppo } }, gruppi: [{ id, nome }] }
     diretta    flusso della diretta (al tocco); se manca, la telecamera stessa
     anteprima  flusso leggero per l'anteprima in griglia; se manca lo propongo io (sub-stream dello stesso apparecchio)
     m, ma      metodo forzato per la diretta e per l'anteprima ("webrtc" | "hls" | "mjpeg" | "foto"); se manca, automatico.
                Per l'anteprima l'automatico è una foto leggera; con un metodo video l'anteprima si muove.
     gruppo     id del gruppo (scheda a parte, facoltativa)
   L'ordine resta in LAYOUT.camOrder (come prima). */
export const METODI = ORDINE;
export const NOME_METODO = NOME;
export const camConf = () => LAYOUT.telecamere || {};
const voce = id => camConf().voci?.[id] || {};
const OBJ = id => id.split(".")[1] || "";
/* i nomi con cui le integrazioni chiamano i due flussi: sub/main, sd/hd, fluent/clear (Reolink) */
const SEGNO_LEGGERO = /(^|_)(sub(_?stream)?|sd|fluent)(_|$)/;
const SEGNI = /_(sub|main)(_?stream)?(?=_|$)|_(hd|sd|fluent|clear)(?=_|$)/g;
/** vero se l'entità sembra il flusso leggero di una telecamera */
export const leggero = id => SEGNO_LEGGERO.test(OBJ(id)) || /\b(sub|sd|fluent)\b/i.test(nmHA(id));
const radice = id => OBJ(id).replace(SEGNI, "");
const tutteCam = () => idsDi("camera").slice();
const dispositivo = id => REG[id]?.device || null;
/* telecamere tecniche dello stesso apparecchio che non contano come «principale» (mappe, istantanee, PTZ…) */
const TECNICA = /map|snapshot|istantane|ptz|transcod/i;
/** flusso leggero proposto per una telecamera: stesso nome con _sub/_sd/_fluent, oppure stesso dispositivo
    (se sul dispositivo c'è una sola telecamera principale). Preferisco quelli raggiungibili. */
export function proposta(id) {
  if (!S[id] || leggero(id)) return null;
  const dev = dispositivo(id), r = radice(id);
  const principaliDev = dev ? tutteCam().filter(x => dispositivo(x) === dev && !leggero(x) && !TECNICA.test(x)) : [];
  const C = tutteCam().filter(x => x !== id && leggero(x) && !TECNICA.test(OBJ(x).replace(SEGNI, ""))
    && (radice(x) === r || (dev && dispositivo(x) === dev && principaliDev.length === 1 && principaliDev[0] === id)));
  C.sort((a, b) => (radice(b) === r) - (radice(a) === r) || ok(b) - ok(a) || a.localeCompare(b));
  return C[0] || null;
}
/** i due flussi di una telecamera della plancia, con i metodi scelti */
export function flussi(id) {
  const v = voce(id), diretta = v.diretta && S[v.diretta] ? v.diretta : id;
  const anteprima = v.anteprima && S[v.anteprima] ? v.anteprima : proposta(id) || diretta;
  return { diretta, anteprima, m: ORDINE.includes(v.m) ? v.m : "", ma: ORDINE.includes(v.ma) && v.ma !== "foto" ? v.ma : "" };
}
/** flusso da mostrare per un riquadro: ruolo "diretta" o "anteprima" → { id, m } */
const flussoDi = (id, ruolo) => { const f = flussi(id); return ruolo === "anteprima" ? { id: f.anteprima, m: f.ma } : { id: f.diretta, m: f.m }; };
/** gruppi validi, nell'ordine scelto */
export const gruppiCam = () => (camConf().gruppi || []).filter(g => g && g.id && g.nome);
export const gruppoDi = id => { const g = voce(id).gruppo; return gruppiCam().some(x => x.id === g) ? g : ""; };
/** aggiunte a mano con ＋ (anche se Home Assistant le nasconde o sono il flusso di un'altra telecamera) */
const aMano = () => new Set((isManual() ? LAYOUT.include : LAYOUT.show) || []);
/** telecamere della plancia, già ordinate: quelle visibili più quelle aggiunte a mano, meno i flussi delle altre
    (un sub-stream usato come anteprima non compare due volte, a meno che non l'abbia aggiunto tu) */
export function telecamere() {
  const M = aMano();
  const base = [...new Set([...ents("camera"), ...[...M].filter(id => id.startsWith("camera.") && S[id] && !excluded(id))])]
    .sort((a, b) => leggero(a) - leggero(b) || a.localeCompare(b));
  const tenute = [], flussiDiAltre = new Set();
  /* i flussi di una telecamera tolta (o nascosta) restano nascosti con lei: niente sub-stream che spunta al suo posto */
  for (const c of tutteCam()) if (!base.includes(c) && !leggero(c)) { const f = flussi(c); for (const x of [f.diretta, f.anteprima]) if (x !== c && !M.has(x)) flussiDiAltre.add(x); }
  for (const id of base) {
    if (flussiDiAltre.has(id)) continue;
    tenute.push(id);
    const f = flussi(id);
    for (const x of [f.diretta, f.anteprima]) if (x !== id && !M.has(x) && !tenute.includes(x)) flussiDiAltre.add(x);
  }
  return ordineCam(tenute);
}
/** a quale telecamera della plancia appartiene un flusso (null se non è il flusso di nessuna) */
export function padreDi(x, L = telecamere()) {
  const usa = id => { const f = flussi(id); return id !== x && (f.diretta === x || f.anteprima === x); };
  return L.find(usa) || tutteCam().find(id => !leggero(id) && usa(id)) || null;
}
/** telecamere nell'ordine scelto: prima per gruppo (nell'ordine dei gruppi, quelle senza gruppo in fondo), poi con ◀ ▶ */
export const ordineCam = L => {
  const o = LAYOUT.camOrder || [], G = gruppiCam().map(g => g.id), gi = id => { const i = G.indexOf(gruppoDi(id)); return i < 0 ? 999 : i; };
  return [...L].sort((a, b) => gi(a) - gi(b) || ((o.indexOf(a) + 1 || 999) - (o.indexOf(b) + 1 || 999)) || nm(a).localeCompare(nm(b), LOC));
};

/* ================= anteprime leggere delle griglie ================= */
/* l'anteprima cambia indirizzo quando Home Assistant rinnova il token: aggiungo un contatore per ricaricarla */
let giro = 0; setInterval(() => { giro++; if (document.querySelector(".cm1 img")) render(); }, 10000);
export const fotoCam = id => { const p = attr(id, "entity_picture"); return p ? p + (p.includes("?") ? "&" : "?") + "t=" + giro : ""; };
const STATO = s => ({ recording: "⏺ " + t("registra", "recording"), streaming: "🔴 live", idle: "" }[s] ?? s);
/** contenuto di una tessera: l'anteprima (foto leggera del flusso leggero, oppure il video se hai scelto un metodo), nome e stanza;
    al tocco parte la diretta col flusso principale */
export function anteprima(id) {
  const f = flussi(id), foto = [f.anteprima, f.diretta, id].find(x => ok(x) && attr(x, "entity_picture"));
  const fondo = ok(id) && f.ma && ok(f.anteprima) ? `<div class="vp1 mini" data-keep data-cam="${id}" data-ruolo="anteprima"></div>`
    : ok(id) && foto ? `<img src="${esc(fotoCam(foto))}" alt="" loading="lazy">` : `<span class="cmx1">📷</span>`;
  return `<button class="cmb1" data-act="camLive" data-id="${id}" aria-label="${esc(t("Diretta: ", "Live: ") + nm(id))}">${fondo}
    <span class="cmp1" aria-hidden="true">▶</span><span class="cmn1"><b>${esc(nm(id))}</b><small>${esc([AREAS[areaOf(id)]?.name, STATO(S[id]?.state)].filter(Boolean).join(" · "))}</small></span></button>`;
}

/* ================= foglio della diretta ================= */
let LIVE = null;
function foglio() {
  const id = LIVE; if (!id || !S[id]) return "";
  return `<div class="sh-head"><div><h3>📷 ${esc(nm(id))}</h3><div class="small muted">${esc(AREAS[areaOf(id)]?.name || t("In diretta", "Live"))}</div></div>
    <button class="btn sm" data-act="more" data-id="${id}">⤢ ${t("Apri in HA", "Open in HA")}</button><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="vp1 pulita" data-keep data-cam="${id}" data-ruolo="diretta"></div>
    ${tastiSotto(id)}${comandiFoglio(id)}${cosaVede(id)}`;   /* comandi del dispositivo e «✨ Cosa vede?» (camextra.js, 0.8.2) */
}
ACT.camLive = el => { LIVE = el.dataset.id; openSheet(foglio); };
/* immagine pulita (0.8.31.3, #27 #35): nella telecamera aperta istantanea, tutto schermo e audio sono pulsanti sotto l'immagine,
   non più sopra; sopra restano solo a tutto schermo, per poterne uscire */
const lettore = cam => document.querySelector(`.vp1.pulita[data-cam="${CSS.escape(cam)}"]`)?._p || null;
function tastiSotto(id) {
  const p = lettore(id), v = p?.scena.querySelector("video"), muto = !v || v.muted;
  const b = (k, ic, n) => `<button data-act="camVp" data-v="${k}" data-cam="${esc(id)}"><i aria-hidden="true">${ic}</i><span><b>${n}</b></span></button>`;
  return `<div class="cmk2 vpk2" role="group" aria-label="${t("Immagine", "Image")}">${b("scatta", "📸", t("Istantanea", "Snapshot"))}${b("tutto", "⛶", t("Tutto schermo", "Full screen"))}${p?.audio && v ? b("audio", muto ? "🔇" : "🔊", muto ? t("Attiva l'audio", "Unmute") : t("Togli l'audio", "Mute")) : ""}</div>`;
}
ACT.camVp = el => { const p = lettore(el.dataset.cam); if (!p) return; const v = el.dataset.v; if (v === "scatta") scatta(p); else if (v === "tutto") tutto(p); else if (v === "audio") audio(p); };

/* ================= lettore ================= */
const ATTIVI = new Set();
/** vero se sullo schermo c'è una diretta (il salvaschermo non la copre) */
export const inDiretta = () => [...ATTIVI].some(p => p.gen && !p.sospeso && !p.mini);

function monta(box) {
  const tile = box.dataset.cam, ruolo = box.dataset.ruolo === "anteprima" ? "anteprima" : "diretta", f = flussoDi(tile, ruolo);
  box.innerHTML = `<div class="vps1"></div>
    <div class="vpb1" role="status"><i></i><span></span></div>
    <div class="vpe1" hidden><b>${t("Non riesco a mostrare questa telecamera", "I can't show this camera")}</b><small></small><button type="button" data-v="riprova">↻ ${t("Riprova", "Try again")}</button><button type="button" data-v="libero" hidden>${t("Prova gli altri metodi", "Try the other methods")}</button></div>
    <div class="vpz1" hidden><b>⏸️ ${t("Diretta ferma", "Live view stopped")}</b><small></small><button type="button" data-v="riprova">↻ ${t("Riprova", "Try again")}</button></div>
    <div class="vpf1"></div>
    <div class="vpc1">
      <button type="button" data-v="audio" hidden></button>
      <button type="button" data-v="scatta">📸 <span>${t("Istantanea", "Snapshot")}</span></button>
      <button type="button" data-v="tutto"></button>
    </div>`;
  /* id: il flusso che guardo; tile: la telecamera della plancia; forzato: il metodo scelto con ✏️; libero: per questa volta li provo tutti */
  const p = { id: f.id, tile, ruolo, mini: ruolo === "anteprima", forzato: f.m, libero: false, box, scena: box.querySelector(".vps1"), metodo: null, gen: 0, pulizie: [], audio: false, cadute: 0, sospeso: false, pagina: UI.page, statoCam: S[f.id]?.state, fermo: false, tFermo: 0, tRiapri: 0, riapertaAt: 0, riaperture: [], vivaAt: 0 };
  box._p = p; ATTIVI.add(p);
  box.addEventListener("click", e => {
    const b = e.target.closest("button[data-v]");
    if (!b) { const v = p.scena.querySelector("video"); if (v?.paused) v.play().catch(() => {}); return; }   // autoplay bloccato (risparmio energetico): parte al tocco
    if (b.dataset.v === "riprova") { p.cadute = 0; p.riaperture = []; avvia(p, true); }
    else if (b.dataset.v === "libero") { p.cadute = 0; p.libero = true; avvia(p, true); }
    else if (b.dataset.v === "audio") audio(p);
    else if (b.dataset.v === "scatta") scatta(p);
    else if (b.dataset.v === "tutto") tutto(p);
  });
  comandi(p);
  avvia(p);
}
function smonta(p) {
  ferma(p); ATTIVI.delete(p); p.box._p = null; clearTimeout(p.tFermo); clearTimeout(p.tRiapri);
  esciTutto(p);
  p.box.innerHTML = "";
}
/** chiude tutto quello che è aperto: connessione WebRTC, sottoscrizione, hls.js, MJPEG, timer */
function pulisci(p) {
  for (const f of p.pulizie.splice(0)) { try { f(); } catch {} }
  p.scena.innerHTML = "";
}
function ferma(p) { p.gen = 0; pulisci(p); }

function stato(p, fase, dettaglio = "") {
  const b = p.box.querySelector(".vpb1"), e = p.box.querySelector(".vpe1");
  if (!b) return;
  const salvata = fase === "live" && p.metodo === "foto" && !p.mini && (arlo(p.id) || fotoSalvata(p.id));   // Arlo, Eisenberg, Blink…: la foto è quella salvata, non la diretta (0.8.21)
  b.className = "vpb1 " + fase + (fase === "live" && p.metodo === "foto" ? " foto" : "");
  b.querySelector("span").textContent = salvata ? "📷 " + t("Ultima foto", "Last photo") : fase === "live" ? (p.metodo === "foto" ? t("Foto ogni 2 s", "Photo every 2 s") : "LIVE · " + NOME[p.metodo])
    : fase === "errore" ? t("Non disponibile", "Not available")
    : (p.metodo ? NOME[p.metodo] + " · " : "") + t("collegamento…", "connecting…");
  e.hidden = fase !== "errore";
  if (fase === "errore") {
    const scelto = p.forzato && !p.libero;
    e.querySelector("small").textContent = [scelto ? t("Metodo scelto con ✏️ Modifica: ", "Method chosen with ✏️ Edit: ") + NOME[p.forzato] + "." : "", dettaglio].filter(Boolean).join(" ");
    e.querySelector('[data-v="libero"]').hidden = !scelto;
  }
  p.box.classList.toggle("errore", fase === "errore");
  if (fase === "errore") fermo(p, false);
  else if (salvata) { const q = oraFotoSalvata(p.id); fermo(p, true, q ? t("Ultima foto: ", "Last photo: ") + quandoFoto(q) : ""); }
  else if (fase === "live") fermo(p, false);
  comandi(p);
}
/** «⏸ diretta ferma · ↻ riprova» sopra l'immagine (che si spegne), invece di un fotogramma vecchio che sembra dal vivo */
function fermo(p, si, nota = "") {
  const z = p.box.querySelector(".vpz1"); if (!z || p.mini) return;
  p.fermo = si; z.hidden = !si; z.querySelector("small").textContent = nota;
  p.box.classList.toggle("fermo", si);
}
/** controlla che i fotogrammi continuino ad arrivare (WebRTC e HLS) */
function guardia(p, g) {
  const v = p.scena.querySelector("video"); if (!v || p.mini) return;
  let ultimo = Date.now(), tempo = v.currentTime;
  if (v.requestVideoFrameCallback) { const cb = () => { if (g !== p.gen) return; ultimo = Date.now(); v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
  const tm = setInterval(() => {
    if (g !== p.gen) return;
    if (document.hidden || v.paused) { ultimo = Date.now(); return; }   // in pausa (serve un tocco) non è «ferma»
    if (v.currentTime !== tempo) { tempo = v.currentTime; if (!v.requestVideoFrameCallback) ultimo = Date.now(); }
    p.vivaAt = ultimo;
    const ferma = Date.now() - ultimo > FERMO_MS;
    if (ferma && !p.fermo) { fermo(p, true, t("Non arrivano immagini nuove da qualche secondo.", "No new images for a few seconds.")); if (arlo(p.id)) riapri(p, 0, false); }
    else if (!ferma && p.fermo) fermo(p, false);
  }, 1000);
  p.pulizie.push(() => clearInterval(tm));
}
/** riapre la diretta (Arlo): subito se lo stato è cambiato, al massimo una volta ogni 15 s se le immagini si sono fermate da sole.
    In tutto al massimo RIAPRI_MAX volte al minuto: poi resta «Diretta ferma · ↻ Riprova» (niente giri infiniti streaming → idle → riapri → streaming). */
const RIAPRI_MAX = 2;
function riapri(p, ritardo = 1500, forza = true) {
  clearTimeout(p.tRiapri);
  p.tRiapri = setTimeout(() => {
    if (!ATTIVI.has(p) || p.sospeso || (!forza && Date.now() - p.riapertaAt < 15000)) return;
    const ora = Date.now(); p.riaperture = p.riaperture.filter(x => ora - x < 60000);
    if (p.riaperture.length >= RIAPRI_MAX) { console.info("nduja video: troppe riaperture", p.id); fermo(p, true, t("Si ferma di continuo: tocca Riprova quando vuoi.", "It keeps stopping: tap Try again when you like.")); return; }
    p.riaperture.push(ora); p.riapertaAt = ora; p.cadute = 0; avvia(p, false, true);
  }, ritardo);
}
/* Arlo: idle → recording (movimento) e ritorno; «taking snapshot» e «streaming» (la diretta stessa) non contano */
const SCATTO = /snapshot|istantan/i;
function statoCambiato(p, da, a) {
  if (p.mini || !arlo(p.id) || da === a || SCATTO.test(String(da) + " " + String(a)) || a === "streaming" || a === "unavailable") return;
  /* la diretta va (fotogrammi negli ultimi 2 s): non la tocco; se poi si ferma ci pensa la guardia (guardia → riapri) */
  if (p.box.querySelector(".vpb1.live") && !p.fermo && p.metodo !== "foto" && Date.now() - p.vivaAt < 2500) return;
  console.info("nduja video: stato", p.id, da, "→", a, "riapro la diretta");
  riapri(p);
}
/** Arlo: chiede alla telecamera di far partire la diretta (solo se l'integrazione ha il servizio), al massimo 4 s */
async function partiArlo(p) {
  const pl = REG[p.id]?.platform, SV = servizi() || await ws({ type: "get_services" }).catch(() => null);
  const srv = ["camera_start_stream", "start_stream"].find(k => SV?.[pl]?.[k]); if (!srv) return;
  await entro(ws({ type: "call_service", domain: pl, service: srv, service_data: {}, target: { entity_id: p.id } }).then(() => true), 4000).catch(e => console.warn("nduja video", pl + "." + srv, e));
}
function comandi(p) {
  if (p.box.classList.contains("pulita") && !p.mini) render();   // i pulsanti sotto l'immagine (audio sì/no, muto)
  const a = p.box.querySelector('[data-v="audio"]'), f = p.box.querySelector('[data-v="tutto"]'), v = p.scena.querySelector("video");
  if (a) {
    a.hidden = !(v && p.audio);
    a.innerHTML = v && !v.muted ? `🔊 <span>${t("Audio", "Sound")}</span>` : `🔇 <span>${t("Muto", "Muted")}</span>`;
    a.setAttribute("aria-label", v && !v.muted ? t("Togli l'audio", "Mute") : t("Attiva l'audio", "Unmute"));
  }
  if (f) { const dentro = schermoIntero() === p.box || p.box.classList.contains("full"); f.innerHTML = dentro ? `🗗 <span>${t("Esci", "Exit")}</span>` : `⛶ <span>${t("Tutto schermo", "Full screen")}</span>`; }
}

/** prova i metodi uno dopo l'altro, partendo da quello che ha funzionato l'ultima volta.
    p.gen è la «generazione»: cambia a ogni tentativo, così quelli vecchi non toccano più niente. */
const nuovaGen = p => (p.gen = Math.random() + 1);
async function avvia(p, daCapo, riapertura) {
  ferma(p);
  const g = nuovaGen(p);
  p.metodo = null; p.audio = false; stato(p, "collega");
  /* diretta che non riparte (Arlo, o riaperta da sola): dopo FERMO_MS lo dico invece di lasciare il nero «collegamento…» */
  clearTimeout(p.tFermo);
  if (!riapertura) fermo(p, false);
  if (!p.mini && (riapertura || arlo(p.id))) p.tFermo = setTimeout(() => { if (ATTIVI.has(p) && !p.box.querySelector(".vpb1.live") && !p.box.classList.contains("errore")) fermo(p, true, t("La telecamera non manda ancora la diretta: riprovo da solo.", "The camera isn't sending the live view yet: I keep trying.")); }, FERMO_MS);
  if (!p.mini && arlo(p.id)) { await partiArlo(p); if (g !== p.gen) return; }
  let tipi = null;
  try { tipi = (await ws({ type: "camera/capabilities", entity_id: p.id }))?.frontend_stream_types || []; } catch { tipi = null; }   // Home Assistant vecchio: provo comunque
  if (g !== p.gen) return;
  const possibili = ORDINE.filter(m => m === "webrtc" ? !!tipi?.includes("web_rtc") && "RTCPeerConnection" in window : m === "hls" ? !tipi || tipi.includes("hls") : true);
  const m0 = daCapo ? null : memoria(p.id);
  /* metodo scelto con ✏️: provo solo quello (l'anteprima, se non va, ripiega sulla foto) */
  const prove = p.forzato && !p.libero ? [...new Set([p.forzato, ...(p.mini ? ["foto"] : [])])]
    : m0 && possibili.includes(m0) ? [m0, ...possibili.filter(x => x !== m0)] : possibili;
  let ultimo = "", gm = g;
  for (const m of prove) {
    if (gm !== p.gen) return;
    gm = nuovaGen(p);
    p.metodo = m; p.audio = false; stato(p, "collega");
    let fatto = false;
    try { fatto = await entro(PROVA[m](p, gm), ATTESA[m]); } catch (e) { ultimo = e?.message || e?.code || String(e); console.warn("nduja video", p.id, m, e); }
    if (gm !== p.gen) return;
    if (fatto) { if (!p.forzato || p.libero) ricorda(p.id, m); clearTimeout(p.tFermo); stato(p, "live"); guardia(p, gm); setTimeout(() => { if (gm === p.gen) p.cadute = 0; }, 30000); return; }
    pulisci(p);
  }
  p.gen = 0; p.metodo = null; clearTimeout(p.tFermo); stato(p, "errore", ultimo);
}
const entro = (pr, ms) => new Promise((ok, ko) => { const tm = setTimeout(() => ok(false), ms); pr.then(v => { clearTimeout(tm); ok(v); }, e => { clearTimeout(tm); ko(e); }); });
/** lo stream si è interrotto dopo essere partito: riprovo (al massimo 3 volte di fila, poi «Riprova») */
function caduto(p, g) {
  if (g !== p.gen) return;
  if (++p.cadute > 3) { ferma(p); stato(p, "errore", t("Il collegamento si interrompe di continuo.", "The connection keeps dropping.")); return; }
  const g2 = nuovaGen(p);   // gli altri avvisi dello stesso stream caduto non contano più
  stato(p, "collega");
  setTimeout(() => { if (g2 === p.gen) avvia(p); }, 1500);
}

/* ---------- pezzi comuni ---------- */
function video(p) {
  const v = document.createElement("video");
  v.muted = true; v.defaultMuted = true; v.autoplay = true; v.playsInline = true;
  v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
  p.scena.appendChild(v);
  p.pulizie.push(() => { try { v.pause(); } catch {} v.srcObject = null; v.removeAttribute("src"); try { v.load(); } catch {} v.remove(); });
  v.addEventListener("volumechange", () => comandi(p));
  return v;
}
/** si risolve al primo fotogramma vero (anche se il browser non lo fa partire da solo) */
function primoFotogramma(v, g, p) {
  return new Promise(ok => {
    const fatto = () => { if (v.videoWidth > 0) { v.removeEventListener("loadeddata", fatto); v.removeEventListener("playing", fatto); v.play().catch(() => {}); ok(g === p.gen); } };
    v.addEventListener("loadeddata", fatto); v.addEventListener("playing", fatto);
    v.play().catch(() => {});
  });
}
const tokenDi = id => attr(id, "access_token") || "";

/* ---------- 1) WebRTC ---------- */
async function webrtc(p, g) {
  const cfg = await ws({ type: "camera/webrtc/get_client_config", entity_id: p.id });
  if (g !== p.gen) return false;
  const pc = new RTCPeerConnection(cfg?.configuration || {});
  let fine = null, chiuso = false;
  p.pulizie.push(() => { chiuso = true; try { pc.close(); } catch {} if (fine) Promise.resolve().then(fine).catch(() => {}); });
  if (cfg?.dataChannel) pc.createDataChannel(cfg.dataChannel);   // alcune telecamere (Nest) lo vogliono
  pc.addTransceiver("audio", { direction: "recvonly" });
  pc.addTransceiver("video", { direction: "recvonly" });
  const v = video(p), flusso = new MediaStream();
  v.srcObject = flusso;
  pc.ontrack = e => { if (!flusso.getTracks().includes(e.track)) flusso.addTrack(e.track); if (e.track.kind === "audio") { p.audio = true; comandi(p); } };
  await pc.setLocalDescription(await pc.createOffer());
  if (cfg?.getCandidatesUpfront) await raccolti(pc, 4000);   // tutti i candidati dentro l'offerta
  if (g !== p.gen || chiuso) return false;

  let sessione = null, remoto = false;
  const miei = [], loro = [];
  const invia = c => ws({ type: "camera/webrtc/candidate", entity_id: p.id, session_id: sessione, candidate: c }).catch(() => {});
  pc.onicecandidate = e => { if (!e.candidate?.candidate || cfg?.getCandidatesUpfront) return; const c = e.candidate.toJSON(); if (sessione) invia(c); else miei.push(c); };

  return new Promise((ok, ko) => {
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") { if (p.metodo === "webrtc" && p.box.querySelector(".vpb1.live")) caduto(p, g); else ko(new Error("WebRTC: " + t("collegamento non riuscito", "connection failed"))); }
    };
    conn.subscribeMessage(async m => {
      if (chiuso || g !== p.gen) return;
      try {
        if (m.type === "session") { sessione = m.session_id; miei.splice(0).forEach(invia); }
        else if (m.type === "answer") { await pc.setRemoteDescription({ type: "answer", sdp: m.answer }); remoto = true; for (const c of loro.splice(0)) await pc.addIceCandidate(c).catch(() => {}); }
        else if (m.type === "candidate" && m.candidate) { if (remoto) await pc.addIceCandidate(m.candidate).catch(() => {}); else loro.push(m.candidate); }
        else if (m.type === "error") ko(new Error(m.message || m.code));
      } catch (e) { ko(e); }
    }, { type: "camera/webrtc/offer", entity_id: p.id, offer: pc.localDescription.sdp }, { resubscribe: false })
      .then(u => { fine = u; if (chiuso) Promise.resolve().then(u).catch(() => {}); }, ko);
    primoFotogramma(v, g, p).then(ok);
  });
}
const raccolti = (pc, ms) => new Promise(ok => {
  if (pc.iceGatheringState === "complete") return ok();
  const tm = setTimeout(ok, ms);
  pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(tm); ok(); } });
});

/* ---------- 2) HLS: video nativo su Safari / iPhone, hls.js (lib/hls.min.js, caricato solo adesso) altrove ---------- */
let hlsJs = null;
function caricaHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  return hlsJs ||= new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = new URL("../lib/hls.min.js", import.meta.url).href;   // percorso relativo, mai da internet
    s.onload = () => ok(window.Hls); s.onerror = () => { hlsJs = null; ko(new Error("hls.js")); };
    document.head.appendChild(s);
  });
}
const safari = () => /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Android|Edg\//.test(navigator.userAgent);
async function hls(p, g) {
  const r = await ws({ type: "camera/stream", entity_id: p.id, format: "hls" });
  if (g !== p.gen || !r?.url) return false;
  const v = video(p), nativo = !!v.canPlayType("application/vnd.apple.mpegurl");
  const fallito = new Promise((_, ko) => {
    if (nativo && (safari() || !("MediaSource" in window))) {
      v.addEventListener("error", () => { if (p.box.querySelector(".vpb1.live")) caduto(p, g); else ko(new Error("HLS")); });
      v.addEventListener("loadedmetadata", () => { p.audio = !!(v.audioTracks?.length); comandi(p); });
      v.src = r.url;
      return;
    }
    caricaHls().then(Hls => {
      if (g !== p.gen) return;
      if (!Hls?.isSupported()) { if (nativo) { v.src = r.url; return; } return ko(new Error(t("HLS non supportato da questo browser", "HLS not supported by this browser"))); }
      const h = new Hls({ lowLatencyMode: true, backBufferLength: 30, maxLiveSyncPlaybackRate: 1.5, manifestLoadingTimeOut: 20000, levelLoadingTimeOut: 20000, fragLoadingTimeOut: 20000 });
      p.pulizie.push(() => { try { h.destroy(); } catch {} });
      h.on(Hls.Events.MANIFEST_PARSED, () => { p.audio = h.levels.some(l => l.audioCodec) || h.audioTracks.length > 0; comandi(p); });
      h.on(Hls.Events.BUFFER_CODECS, (e, d) => { if (d?.audio) { p.audio = true; comandi(p); } });   // playlist senza codec dichiarati
      h.on(Hls.Events.ERROR, (e, d) => {
        if (!d.fatal) return;
        if (p.box.querySelector(".vpb1.live")) caduto(p, g); else ko(new Error("HLS: " + (d.details || d.type)));
      });
      h.loadSource(r.url); h.attachMedia(v);
    }, ko);
  });
  return Promise.race([primoFotogramma(v, g, p), fallito]);
}

/* ---------- 3) MJPEG e 4) foto ogni 2 secondi ---------- */
const VUOTA = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
function immagine(p) {
  const im = document.createElement("img"); im.alt = ""; im.decoding = "async";
  p.scena.appendChild(im);
  p.pulizie.push(() => { im.onload = im.onerror = null; im.src = VUOTA; im.remove(); });   // cambiare src chiude davvero lo stream MJPEG
  return im;
}
function mjpeg(p, g) {
  const tok = tokenDi(p.id); if (!tok) return Promise.resolve(false);
  const im = immagine(p);
  return new Promise((ok, ko) => {
    let partito = false;
    const guarda = setInterval(() => { if (!partito && im.naturalWidth > 0) { partito = true; ok(g === p.gen); } }, 200);
    p.pulizie.push(() => clearInterval(guarda));
    im.onerror = () => { if (partito) caduto(p, g); else ko(new Error("MJPEG")); };
    im.src = `/api/camera_proxy_stream/${encodeURIComponent(p.id)}?token=${encodeURIComponent(tok)}`;
  });
}
function foto(p, g) {
  if (!attr(p.id, "entity_picture")) return Promise.resolve(false);
  const im = immagine(p);
  return new Promise(ok => {
    let n = 0, primo = true;
    const prossima = () => {
      const u = attr(p.id, "entity_picture"); if (!u || g !== p.gen) return;
      const nuova = new Image();
      nuova.onload = () => { if (g !== p.gen) return; im.src = nuova.src; if (primo) { primo = false; ok(true); } };
      nuova.src = u + (u.includes("?") ? "&" : "?") + "v=" + Date.now() + "_" + n++;
    };
    prossima();
    const tm = setInterval(prossima, 2000);
    p.pulizie.push(() => clearInterval(tm));
  });
}
const PROVA = { webrtc, hls, mjpeg, foto };

/* ================= comandi ================= */
function audio(p) {
  const v = p.scena.querySelector("video"); if (!v) return;
  v.muted = !v.muted; if (!v.muted) v.play().catch(() => {});
  comandi(p);
}
/* tutto schermo: quello del browser se c'è; sull'iPhone il video a schermo intero; altrimenti riempio la finestra */
const schermoIntero = () => document.fullscreenElement || document.webkitFullscreenElement || null;
async function tutto(p) {
  if (schermoIntero() === p.box) { const r = (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); r?.catch?.(() => {}); return; }
  if (p.box.classList.contains("full")) { esciTutto(p); return; }
  const b = p.box;
  if (document.fullscreenEnabled || document.webkitFullscreenEnabled) {
    try { if (b.requestFullscreen) { await b.requestFullscreen(); return; } if (b.webkitRequestFullscreen) { b.webkitRequestFullscreen(); return; } } catch {}
  }
  const v = p.scena.querySelector("video");
  if (v?.webkitEnterFullscreen && !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) { try { v.webkitEnterFullscreen(); return; } catch {} }
  b.classList.add("full"); document.body.classList.add("vfull"); comandi(p);
}
function esciTutto(p) { p.box.classList.remove("full"); if (!document.querySelector(".vp1.full")) document.body.classList.remove("vfull"); comandi(p); }
for (const ev of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(ev, () => ATTIVI.forEach(comandi));
/* Esc esce prima dal «tutto schermo» finto, poi chiude il foglio */
window.addEventListener("keydown", e => { if (e.key !== "Escape") return; const p = [...ATTIVI].find(x => x.box.classList.contains("full")); if (p) { e.stopImmediatePropagation(); esciTutto(p); } }, true);

/** 📸 il fotogramma che si vede adesso (se non si può, una foto fresca da Home Assistant), salvato o condiviso */
async function scatta(p) {
  let blob = null;
  const el = p.scena.querySelector("video, img"), w = el?.videoWidth || el?.naturalWidth, h = el?.videoHeight || el?.naturalHeight;
  if (w && h) try {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").drawImage(el, 0, 0, w, h);
    blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.92));
  } catch { blob = null; }
  if (!blob && tokenDi(p.id)) try { const r = await fetch(`/api/camera_proxy/${encodeURIComponent(p.id)}?token=${encodeURIComponent(tokenDi(p.id))}`, { cache: "no-store" }); if (r.ok) blob = await r.blob(); } catch {}
  if (!blob) { toast(t("Istantanea non riuscita", "Snapshot failed"), true); return; }
  const f = p.box.querySelector(".vpf1"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on");   // lampo
  const d = new Date(), z = n => String(n).padStart(2, "0");
  const nome = `${nm(p.tile).replace(/[\\/:*?"<>|]+/g, " ").trim() || "camera"} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.jpg`;
  /* su telefono e tablet il foglio «Condividi» permette di salvarla nelle Foto */
  if (/iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) {
    try { const file = new File([blob], nome, { type: "image/jpeg" }); if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: nm(p.tile) }); return; } }
    catch (e) { if (e?.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; a.style.display = "none";
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  toast("📸 " + t("Istantanea salvata", "Snapshot saved"));
}

/* ================= montaggio e chiusura automatici ================= */
/* le anteprime che si muovono si fermano mentre un foglio è aperto (per esempio la diretta della stessa telecamera) */
const sheetAperto = () => $("#sheet").classList.contains("open");
const visibile = box => box.closest("#sheet") ? sheetAperto() : !(box.dataset.ruolo === "anteprima" && sheetAperto());
/* flusso o metodo cambiati con ✏️ (il segnaposto ha data-keep, quindi lo confronto con le scelte salvate) */
const cambiato = p => { const f = flussoDi(p.box.dataset.cam, p.ruolo); return p.box.dataset.cam !== p.tile || f.id !== p.id || (f.m || "") !== (p.forzato || ""); };
let inCoda = false;
function sync() {
  inCoda = false;
  /* cambio di pagina della plancia con la diretta aperta: chiudo il foglio (e quindi lo stream) */
  if ([...ATTIVI].some(p => p.box.closest("#sheet") && UI.page !== p.pagina) && UI.sheet) closeSheet();
  for (const p of [...ATTIVI]) if (!p.box.isConnected || !visibile(p.box) || cambiato(p)) smonta(p);
  /* Arlo: lo stato della telecamera è cambiato (movimento) → riapro la diretta */
  for (const p of ATTIVI) { const s = S[p.id]?.state; if (s !== p.statoCam) { const da = p.statoCam; p.statoCam = s; statoCambiato(p, da, s); } }
  for (const box of document.querySelectorAll(".vp1[data-cam]")) if (!box._p && visibile(box)) monta(box);
}
const presto = () => { if (!inCoda) { inCoda = true; queueMicrotask(sync); } };
new MutationObserver(presto).observe(document.body, { childList: true, subtree: true });
new MutationObserver(presto).observe($("#sheet"), { attributes: true, attributeFilter: ["class"] });
HOOKS.push(presto);   // a ogni disegno: le scelte possono essere cambiate (anche da un altro dispositivo)
/* plancia in secondo piano (altra app, schermo spento): chiudo gli stream e li riapro al ritorno */
document.addEventListener("visibilitychange", () => {
  for (const p of ATTIVI) {
    if (document.hidden) { if (p.gen) { ferma(p); p.sospeso = true; } }
    else if (p.sospeso) { p.sospeso = false; p.cadute = 0; avvia(p); }
  }
});
