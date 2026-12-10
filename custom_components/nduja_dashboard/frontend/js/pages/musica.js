/* Musica e TV: in cima 📻 Radio (0.8.26, radio.js: preferite, dove suona, radio sveglia); «Dove ascolti» (questo dispositivo, le casse, i gruppi), il lettore della plancia con il mini lettore in basso,
   «Sfoglia» con le copertine e, per Alexa, «Chiedi ad Alexa». Con Music Assistant: ricerca, riproduzione (anche «radio») e coda.
   «Sposta su…» passa la musica da una cassa all'altra; i «Preferiti» (playlist e radio) valgono per tutta la casa.
   Sotto, casse e lettori per stanza (le TV stanno nella pagina Media, se c'è: vedi tvInMedia in core.js).
   In Home la scheda «In riproduzione» mostra solo quello che sta suonando (anche su questo dispositivo). */
import { S, ACT, CHG, UI, REG, DEVICES, LAYOUT, t, esc, nm, ok, attr, ents, areaOf, AREAS, areasSorted, card, empty, page, svc, svcResp, ws, sGet, sSet,
  toast, render, cached, uncache, go, patch, FISSI, isAdmin, openSheet, closeSheet, PAGES, isTV, tvInMedia, myHA, VISTE, allEnts } from "../core.js";
import { item, addBtn, cambia } from "../edit.js";
import { TRASCINA } from "../trascina.js";
import { registra, tocca, quadrante, em, coloreDi, allArticolo, elencoParole } from "../oggetti.js";
import { disegnoCassa } from "../disegni.js";
import { funzione, rigaFunzione } from "../integrazioni.js";
import { cardRadio } from "../radio.js";

const F = { PAUSE: 1, SEEK: 2, VOL: 4, MUTE: 8, PREV: 16, NEXT: 32, ON: 128, OFF: 256, PLAY_MEDIA: 512, SOURCE: 2048, STOP: 4096, PLAY: 16384, SHUFFLE: 32768,
  SOUND: 65536, BROWSE: 131072, REPEAT: 262144, ENQUEUE: 2097152 };
const ha = (id, f) => ((attr(id, "supported_features") || 0) & f) === f;
const acceso = id => ok(id) && !["off", "standby", "unavailable", "unknown"].includes(S[id].state);
const suona = id => S[id]?.state === "playing";
const tipo = id => { const d = String(attr(id, "device_class") || ""); return d === "tv" || /tv|televis|samsung|lg_|bravia|chromecast|fire|apple_tv|shield/i.test(id) ? "📺" : d === "speaker" || /echo|alexa|sonos|nest|home|speaker|cassa|google/i.test(id) ? "🔊" : "🎵"; };
const STATO = () => ({ playing: t("In riproduzione", "Playing"), paused: t("In pausa", "Paused"), idle: t("Acceso", "Idle"), on: t("Acceso", "On"), off: t("Spento", "Off"), standby: "Standby", buffering: t("Carica…", "Buffering…"), unavailable: t("Non raggiungibile", "Unavailable"), unknown: t("Stato sconosciuto", "Unknown state") });

function lettore(id, piccolo = false) {
  const a = S[id].attributes, on = acceso(id), img = a.entity_picture, vol = a.volume_level;
  const titolo = a.media_title || (on ? a.source || a.app_name || "" : ""), art = a.media_artist || a.media_album_name || a.media_series_title || "";
  const b = (act, ic, f, extra = "") => ha(id, f) ? `<button class="mpc1 ${extra}" data-act="${act}" data-id="${id}">${ic}</button>` : "";
  return `<div class="mpl1 ${on ? "on" : ""} ${suona(id) ? "play" : ""} ${piccolo ? "mini" : ""}">
    ${tocca(chiaveOgg(id), `<div class="mpa1" style="${img ? `background-image:url('${esc(img)}')` : ""}">${img ? "" : `<span>${tipo(id)}</span>`}</div>`, nm(id), "mpa1t")}
    <div class="mpt2"><div class="row between" style="gap:8px"><b>${esc(nm(id))}</b>${ha(id, F.ON) || ha(id, F.OFF) ? `<button class="sw ${on ? "on" : ""}" data-act="muPower" data-id="${id}" aria-label="${esc(nm(id))}"><i></i></button>` : ""}</div>
      <small>${esc(STATO()[S[id].state] || S[id].state)}${AREAS[areaOf(id)] && !piccolo ? " · " + esc(AREAS[areaOf(id)].name) : ""}</small>
      ${titolo ? `<div class="mpn1"><b>${esc(titolo)}</b>${art ? `<span>${esc(art)}</span>` : ""}</div>` : ""}
      ${on ? `<div class="mpk1">${b("muPrev", "⏮", F.PREV)}${ha(id, F.PAUSE) || ha(id, F.PLAY) ? `<button class="mpc1 big" data-act="muPlay" data-id="${id}">${suona(id) ? "⏸" : "▶"}</button>` : ""}${b("muNext", "⏭", F.NEXT)}
        ${!piccolo ? b("muShuffle", "🔀", F.SHUFFLE, a.shuffle ? "on" : "") + b("muRepeat", a.repeat === "one" ? "🔂" : "🔁", F.REPEAT, a.repeat && a.repeat !== "off" ? "on" : "") : ""}</div>
      ${ha(id, F.VOL) ? `<div class="mpv1">${ha(id, F.MUTE) ? `<button data-act="muMute" data-id="${id}">${a.is_volume_muted ? "🔇" : vol > .5 ? "🔊" : "🔉"}</button>` : "🔉"}<input type="range" min="0" max="100" value="${Math.round((vol || 0) * 100)}" data-chg="muVol" data-id="${id}"><em>${Math.round((vol || 0) * 100)}</em></div>` : ""}
      ${!piccolo && ha(id, F.SOURCE) && (a.source_list || []).length ? `<label class="fld1"><span>${t("Sorgente", "Source")}</span><select data-chg="muSrc" data-id="${id}">${(a.source_list || []).map(s => `<option ${a.source === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>` : ""}
      ${!piccolo && ha(id, F.SOUND) && (a.sound_mode_list || []).length ? `<label class="fld1"><span>${t("Modalità audio", "Sound mode")}</span><select data-chg="muSound" data-id="${id}">${(a.sound_mode_list || []).map(s => `<option ${a.sound_mode === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>` : ""}
      ${!piccolo && (suona(id) || S[id].state === "paused") && destinazioni(id).length ? bottoneSposta(id) : ""}` : ""}
    </div></div>`;
}

/* le TV stanno nella pagina Media (se c'è): qui restano le casse */
const tutti = () => { const tv = tvInMedia(); return ents("media_player", id => (!attr(id, "group_members") || attr(id, "group_members").length <= 1 || attr(id, "group_members")[0] === id) && !(tv && isTV(id))); };

/* ================= Dove ascolti ================= */
const piattaforma = id => REG[id]?.platform || "";
const isAlexa = id => piattaforma(id) === "alexa_media";
const MARCHE = { alexa_media: "Alexa", cast: "Google Cast", sonos: "Sonos", music_assistant: "Music Assistant", squeezebox: "Squeezebox", heos: "HEOS", bluesound: "Bluesound",
  linkplay: "LinkPlay", dlna_dmr: "DLNA", yamaha_musiccast: "MusicCast", bose: "Bose", soundtouch: "Bose", apple_tv: "Apple TV", kodi: "Kodi", plex: "Plex", jellyfin: "Jellyfin", spotify: "Spotify", forked_daapd: "OwnTone", mpd: "MPD" };
/** gruppi fissi: gruppi di Home Assistant (attributo entity_id), gruppi Google Cast, gruppi di altre integrazioni */
const isGruppo = id => Array.isArray(attr(id, "entity_id")) || piattaforma(id) === "group" || /\bgroup\b|gruppo/i.test(DEVICES[REG[id]?.device]?.model || "");
/** le casse a cui si può mandare musica dalla plancia */
const casse = () => ents("media_player", id => ha(id, F.PLAY_MEDIA)).sort((a, b) => nm(a).localeCompare(nm(b)));
/* scelte della casa (⚙️ di «Dove ascolti», amministratori): LAYOUT.musica = { noDove: [casse tolte], inHome (lettori nella Home), noMA (niente consiglio) } */
const MC = () => LAYOUT.musica || {};
/** casse tolte da «Dove ascolti» e da «Sposta su…» (restano nelle stanze qui sotto) */
const tolta = id => (MC().noDove || []).includes(id);
/** quanti lettori nella scheda «In riproduzione» della Home: 3, o quelli scelti in ⚙️ */
const inHome = () => { const v = +MC().inHome; return v >= 1 && v <= 6 ? v : 3; };
export function dove() { const v = sGet("mu_dove"); return v && v !== "qui" && S[v] && casse().includes(v) ? v : "qui"; }
const questo = () => /iPad|Tablet/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? t("questo tablet", "this tablet")
  : /Mobi|Android|iPhone/i.test(navigator.userAgent) ? t("questo telefono", "this phone") : t("questo computer", "this computer");

function scelta() {
  /* le TV passate in Media non compaiono tra le casse, tranne quella già scelta qui (la scelta resta) */
  const tv = tvInMedia(), chi = dove(), C = casse().filter(id => id === chi || ((!tv || !isTV(id)) && !tolta(id))), G = C.filter(isGruppo), K = C.filter(id => !isGruppo(id)), b = brano();
  const chip = (id, ic, nome, sotto, attivo) => `<button class="mu1c ${chi === id ? "act" : ""} ${attivo ? "play" : ""}" data-act="mu1dove" data-id="${id}" aria-pressed="${chi === id}">
    <span class="ic">${ic}</span><span class="tx"><b>${esc(nome)}</b><small>${esc(sotto)}</small></span>${attivo ? eq() : ""}</button>`;
  const sottoCassa = id => suona(id) && attr(id, "media_title") ? "▶ " + attr(id, "media_title")
    : [isGruppo(id) ? t("Gruppo", "Group") : "", MARCHE[piattaforma(id)], AREAS[areaOf(id)]?.name].filter(Boolean).join(" · ") || STATO()[S[id].state] || S[id].state;
  const qui = chip("qui", "📱", t("Questo dispositivo", "This device"), b ? (QUI.stato === "play" ? "▶ " : "⏸ ") + b.titolo : questo(), QUI.stato === "play");
  /* prima questo dispositivo, poi le casse, poi i gruppi (👥), separati da una lineetta */
  const sep = `<span class="mu1sep" aria-hidden="true"></span>`, ch = L => L.map(id => chip(id, isGruppo(id) ? "👥" : tipo(id), nm(id), sottoCassa(id), suona(id))).join("");
  /* senza Music Assistant: una riga discreta per chi può installarla */
  const consiglio = !haMA() && !MC().noMA ? rigaFunzione("musicaMA") : "";
  const cfg = isAdmin() ? `<button class="btn sm" data-act="mu1cfg" title="${t("Impostazioni", "Settings")}" aria-label="${t("Impostazioni", "Settings")}">⚙️</button>` : "";
  return card("🎧 " + t("Dove ascolti", "Where to listen"), `<div class="mu1cs">${[qui, ch(K), ch(G)].filter(Boolean).join(sep)}</div>${consiglio}`, { cls: "span3 mu1s", right: cfg });
}
/* ⚙️ (amministratori): casse in «Dove ascolti», lettori nella Home, consiglio di Music Assistant */
function cfgMusica() {
  const tv = tvInMedia(), C = casse().filter(id => !tv || !isTV(id)), no = MC().noDove || [];
  const sw = (on, act, tx, sotto, extra = "") => `<div class="li"><div class="tx"><b>${tx}</b>${sotto ? `<span>${sotto}</span>` : ""}</div><button class="sw ${on ? "on" : ""}" data-act="${act}" ${extra} aria-pressed="${on}" aria-label="${esc(String(tx).replace(/<[^>]+>/g, ""))}"><i></i></button></div>`;
  return `<div class="sh-head"><div><h3>⚙️ ${t("Musica", "Music")}</h3><div class="small muted">${t("Vale per tutta la casa. Si salva subito.", "It applies to the whole home. Saved immediately.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">🎧 ${t("Casse in «Dove ascolti»", "Speakers in «Where to listen»")}</div>
    <p class="small muted" style="margin:0 2px 8px;line-height:1.45">${t("Spegni quelle che non usi per la musica (una TV, un gruppo che non ti serve): spariscono da «Dove ascolti» e da «Sposta su…», ma restano nelle stanze qui sotto. Per toglierle da tutta la plancia usa ✕ in ✏️ Modifica.", "Turn off the ones you don't use for music (a TV, a group you don't need): they disappear from «Where to listen» and «Move to…», but stay in the rooms below. To remove them from the whole dashboard use ✕ in ✏️ Edit.")}</p>
    <div class="stack">${C.map(id => sw(!no.includes(id), "mu1cfgC", esc(nm(id)), esc([isGruppo(id) ? t("Gruppo", "Group") : "", MARCHE[piattaforma(id)], AREAS[areaOf(id)]?.name].filter(Boolean).join(" · ") || id), `data-id="${id}"`)).join("") || `<div class="small muted">${t("Nessuna cassa a cui mandare musica.", "No speaker to send music to.")}</div>`}</div>
    <div class="fl1">🏠 ${t("Scheda «In riproduzione» della Home", "«Now playing» Home card")}</div>
    <label class="fld1" style="margin-top:0"><span>${t("Quanti lettori al massimo", "How many players at most")}</span><select data-chg="mu1cfgH">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${inHome() === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <p class="small muted" style="margin:6px 2px 0">${t("Compaiono solo quelli che stanno suonando (anche questo dispositivo); gli altri restano qui nella pagina Musica.", "Only those playing show up (this device too); the others stay here on the Music page.")}</p>
    ${!haMA() ? `<div class="fl1">🎶 Music Assistant</div>${sw(!MC().noMA && !(LAYOUT.aggiungi?.via || []).includes("altro:musicaMA"), "mu1cfgMA", t("Consiglia di installare Music Assistant", "Suggest installing Music Assistant"), t("La riga sotto «Dove ascolti», solo per gli amministratori.", "The line under «Where to listen», only for admins."))}` : ""}`;
}
/** salva LAYOUT.musica: fn(copia); se resta vuota la tolgo (chi non tocca niente non ha la chiave) */
const salvaM = (fn, msg) => cambia(l => { l.musica = { ...(l.musica || {}) }; fn(l.musica); if (!l.musica.noDove?.length) delete l.musica.noDove; if (!Object.keys(l.musica).length) delete l.musica; }, msg);
const eq = () => `<i class="mu1eq" aria-hidden="true"><b></b><b></b><b></b></i>`;

/* ================= lettore della plancia (questo dispositivo) ================= */
/* la coda: [{ id (media-source://…), titolo, sotto, img }] */
const QUI = { coda: [], i: -1, stato: "", err: "", attesa: false };   // stato: carica | play | pausa | fine | errore
const brano = () => QUI.coda[QUI.i] || null;
const AU = new Audio(); AU.preload = "auto";
/* un attimo di silenzio: su iPhone e iPad il suono si sblocca solo dentro il tocco, poi la plancia può cambiare brano da sola */
const SILENZIO = (() => { const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), s = (o, x) => [...x].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  s(0, "RIFF"); v.setUint32(4, 36 + n, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, "data"); v.setUint32(40, n, true); b.fill(128, 44);
  let x = ""; b.forEach(c => x += String.fromCharCode(c)); return "data:audio/wav;base64," + btoa(x); })();
let sbloccato = false;
function sblocca() { if (sbloccato) return; sbloccato = true; try { AU.src = SILENZIO; AU.play().catch(() => {}); } catch {} }
/* su iPhone e iPad il volume del browser non si può cambiare (si usano i tasti del telefono) */
const volOk = (() => { try { const a = new Audio(); a.volume = .5; return a.volume === .5; } catch { return false; } })();
AU.volume = Math.min(1, Math.max(0, +(sGet("mu_vol") ?? 80) / 100));
const pulisci = s => String(s || "").replace(/\.(mp3|m4a|m4b|aac|flac|ogg|oga|opus|wav|wma|webm|aiff?)$/i, "").replace(/_/g, " ").trim();
const mmss = s => !isFinite(s) || s < 0 ? "" : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const inDiretta = () => vero() && AU.duration === Infinity;

/* ---- Jellyfin (0.8.5.3) ----
   Per un brano di Jellyfin Home Assistant dà l'indirizzo «…/Audio/<id>/universal?…&api_key=…» senza dire quali formati vanno bene
   (niente Container) e senza il formato di conversione (niente TranscodingContainer). Così Jellyfin non suona mai il file com'è:
   lo converte sempre, in un formato che non è indicato, e il browser riceve qualcosa che non sa aprire
   («Failed to load because no supported source was found»). Qui aggiungo i formati che il browser (o la cassa) suona davvero:
   il file arriva così com'è; quelli che non vanno (per esempio ALAC su Chrome) Jellyfin li converte in mp3. */
const JF_UNI = /\/Audio\/([0-9a-f-]{8,})\/universal(?:\?|$)/i;
const isJellyfin = url => JF_UNI.test(String(url || ""));
let FQ = null;
/** i formati audio che questo browser suona (nella forma di Jellyfin: «contenitore» o «contenitore|codec») */
function formatiQui() {
  if (FQ) return FQ;
  const a = document.createElement("audio"), p = x => { try { return !!a.canPlayType(x); } catch { return false; } }, L = [];
  if (p("audio/mpeg")) L.push("mp3");
  if (p('audio/mp4; codecs="mp4a.40.2"')) L.push("aac", "m4a|aac", "m4b|aac", "mp4|aac");
  if (p('audio/mp4; codecs="alac"')) L.push("m4a|alac", "m4b|alac");
  if (p("audio/flac")) L.push("flac");
  if (p('audio/ogg; codecs="vorbis"')) L.push("ogg|vorbis", "oga|vorbis");
  if (p('audio/ogg; codecs="opus"')) L.push("ogg|opus", "oga|opus", "opus");
  if (p('audio/webm; codecs="opus"')) L.push("webma|opus", "webm|opus");
  if (p('audio/wav; codecs="1"') || p("audio/wav")) L.push("wav");
  return FQ = (L.length ? L : ["mp3"]).join(",");
}
/* le casse (Music Assistant) leggono quasi tutto: chiedo il file com'è quando possibile, altrimenti mp3 */
const FORMATI_CASSA = "mp3,aac,m4a|aac,m4b|aac,flac,ogg|vorbis,ogg|opus,oga,opus,wav";
/** l'indirizzo di Jellyfin con i formati giusti (gli altri indirizzi restano come sono) */
function jellyfinUrl(url, formati) {
  if (!isJellyfin(url)) return url;
  try {
    const u = new URL(url, location.href), q = u.searchParams;
    q.set("Container", formati);
    /* la conversione per chi non sa suonare il file: mp3 va ovunque (sostituisce anche il codec scelto nelle opzioni di Jellyfin in Home Assistant) */
    q.set("TranscodingContainer", "mp3"); q.set("TranscodingProtocol", "http"); q.set("AudioCodec", "mp3");
    return u.href;
  } catch { return url; }
}
/** ultima prova: Jellyfin converte il brano in mp3 (stesso permesso dell'indirizzo di Home Assistant) */
function jellyfinMp3(url) {
  try {
    const u = new URL(url, location.href), id = JF_UNI.exec(u.pathname)[1], k = u.searchParams.get("api_key") || u.searchParams.get("ApiKey") || "";
    const v = new URL(u.pathname.replace(JF_UNI, `/Audio/${id}/stream.mp3`), u.origin);
    v.search = new URLSearchParams({ static: "false", AudioCodec: "mp3", AudioBitRate: "192000", ...(u.searchParams.get("DeviceId") ? { DeviceId: u.searchParams.get("DeviceId") } : {}), ...(k ? { api_key: k } : {}) }).toString();
    return v.href;
  } catch { return null; }
}
const locale = h => /^(localhost$|127\.|\[?::1\]?$|0\.0\.0\.0$)/i.test(h);
/** un indirizzo che va bene solo dentro il computer di Home Assistant: «localhost» o un nome interno senza punti (docker), se la plancia non è aperta lì */
const nascosto = h => h !== location.hostname && (locale(h) ? !locale(location.hostname) : !/[.:]/.test(h));
/** quando il brano non parte: chiedo a chi lo manda cosa succede e lo dico in chiaro */
async function diagnosi(url, b) {
  let u; try { u = new URL(url, location.href); } catch { return motivo(url, b); }
  const f = fonteDi(b?.id) || u.host, mio = u.origin === location.origin;
  if (!mio && location.protocol === "https:" && u.protocol === "http:") return motivo(url, b);
  if (!mio && nascosto(u.hostname))
    return t(`${f} è collegato a Home Assistant con l'indirizzo ${u.origin}, che questo dispositivo non raggiunge. In Home Assistant: Impostazioni → Dispositivi e servizi → ${f} → ⋮ → Riconfigura, e metti l'indirizzo di rete (per esempio http://192.168.1.10:8096)`,
      `${f} is connected to Home Assistant with the address ${u.origin}, which this device can't reach. In Home Assistant: Settings → Devices & services → ${f} → ⋮ → Reconfigure, and use the network address (for example http://192.168.1.10:8096)`);
  let r;
  try { r = await fetch(u.href, { headers: { Range: "bytes=0-1" }, cache: "no-store", credentials: mio ? "same-origin" : "omit" }); }
  catch { return t(`questo dispositivo non riesce a parlare con ${f} (${u.host}): controlla che sia acceso e raggiungibile da qui`, `this device can't talk to ${f} (${u.host}): check it's on and reachable from here`); }
  try { r.body?.cancel(); } catch {}
  const n = r.status, jf = isJellyfin(url);
  if (n === 401 || n === 403) return t(`${f} rifiuta l'accesso (errore ${n}): ricollega ${f} in Home Assistant (Impostazioni → Dispositivi e servizi → ${f} → ⋮ → Riconfigura)`, `${f} refuses access (error ${n}): reconnect ${f} in Home Assistant (Settings → Devices & services → ${f} → ⋮ → Reconfigure)`);
  if (n === 404) return t(`${f} non trova il brano (errore 404): aggiorna la libreria in ${f} e riprova`, `${f} can't find the track (error 404): refresh the library in ${f} and try again`);
  if (n >= 500) return jf ? t(`Jellyfin non riesce a preparare il brano (errore ${n}). In Jellyfin: Pannello di controllo → Utenti → il tuo utente → attiva «Consenti la riproduzione audio che richiede la transcodifica», e controlla in Pannello di controllo → Riproduzione che la transcodifica funzioni`, `Jellyfin can't prepare the track (error ${n}). In Jellyfin: Dashboard → Users → your user → turn on «Allow audio playback that requires transcoding», and check in Dashboard → Playback that transcoding works`)
    : t(`${f} risponde con un errore (${n})`, `${f} answers with an error (${n})`);
  const ty = (r.headers.get("content-type") || "").split(";")[0];
  return ty ? t(`${f} manda il brano come «${ty}», che questo browser non sa suonare`, `${f} sends the track as «${ty}», which this browser can't play`) : motivo(url, b);
}

let tok = 0;
async function apri() {
  const b = brano(); if (!b) return;
  const mio = ++tok;
  Object.assign(QUI, { stato: "carica", err: "", attesa: false, mp3: false, orig: "" }); render(); sessione();
  try {
    /* indirizzo firmato valido 6 ore: serve anche per saltare avanti dopo un po' */
    const r = await ws({ type: "media_source/resolve_media", media_content_id: b.id, expires: 21600 })
      .catch(e => e?.code === "invalid_format" ? ws({ type: "media_source/resolve_media", media_content_id: b.id }) : Promise.reject(e));
    if (mio !== tok) return;
    QUI.url = QUI.orig = jellyfinUrl(r.url, formatiQui()); AU.src = QUI.url;
    await AU.play();
  } catch (e) {
    if (mio !== tok) return;
    if (e?.name === "NotAllowedError") { QUI.stato = "pausa"; render(); sessione(); return; }   // il browser vuole un tocco: resta pronto su ▶
    if (e?.name === "NotSupportedError" && vero()) return;   // ci pensa l'evento «error» dell'audio (ripiego o spiegazione)
    errore(e?.message || e?.code || "");
  }
}
/** il brano non si apre: con Jellyfin provo una volta la versione in mp3, poi spiego perché */
async function nonSiApre() {
  const b = brano(), url = QUI.orig || QUI.url, mio = tok;
  if (isJellyfin(url) && !QUI.mp3) {
    const m = jellyfinMp3(url);
    if (m) { QUI.mp3 = true; QUI.url = m; AU.src = m; AU.play().catch(() => {}); return; }   // la spiegazione, se serve, resta sull'indirizzo di prima
  }
  QUI.stato = "carica"; render();
  const msg = await diagnosi(url, b).catch(() => motivo(url, b));
  if (mio === tok) errore(msg);
}
/** da dove arriva un brano dei media di Home Assistant: «Jellyfin», «Plex»… (null per i file di casa e Music Assistant) */
const fonteDi = id => { const m = /^media-source:\/\/([a-z0-9_]+)/.exec(id || ""); if (!m || ["media_source", "music_assistant"].includes(m[1])) return null;
  const n = { jellyfin: "Jellyfin", plex: "Plex", dlna_dms: "DLNA", radio_browser: "Radio Browser", synology_dsm: "Synology", reolink: "Reolink" }[m[1]];
  return n || m[1].replace(/_/g, " ").replace(/^./, c => c.toUpperCase()); };
/** il motivo più probabile, quando il browser non suona: pagina https con il brano su http, oppure la fonte che non lo manda */
function motivo(url, b) {
  if (location.protocol === "https:" && /^http:/i.test(url || "")) return t("il brano arriva da un indirizzo http e il browser lo blocca in una pagina https", "the track comes from an http address and the browser blocks it on an https page");
  const f = fonteDi(b?.id);
  return f ? t(`${f} non manda il brano (o il formato non va in questo browser): prova ad ascoltarlo direttamente in ${f}`, `${f} isn't sending the track (or this browser can't play the format): try playing it directly in ${f}`)
    : t("formato non supportato da questo browser", "format not supported by this browser");
}
function errore(msg) {
  QUI.stato = "errore"; QUI.err = msg; render(); sessione();
  toast(t("Non riesco a suonare «", "Can't play «") + (brano()?.titolo || "") + "»" + (msg ? ": " + msg : ""), true);
}
function suonaQui(coda, i) { if (!coda.length) return; QUI.coda = coda; QUI.i = Math.max(0, Math.min(i, coda.length - 1)); apri(); }
function avanti(d) {
  if (d < 0 && AU.currentTime > 3 && !inDiretta()) { AU.currentTime = 0; return; }
  const j = QUI.i + d; if (j < 0 || j >= QUI.coda.length) { if (d > 0) { QUI.stato = "fine"; render(); sessione(); } else { AU.currentTime = 0; } return; }
  QUI.i = j; apri();
}
function playPausa() {
  if (!brano()) return;
  if (QUI.stato === "play") AU.pause();
  else if (QUI.stato === "fine" || QUI.stato === "errore" || !vero()) { if (QUI.stato === "fine") QUI.i = Math.min(QUI.i, QUI.coda.length - 1); apri(); }
  else AU.play().catch(e => errore(e?.message || ""));
}
function ferma() { tok++; AU.pause(); try { AU.removeAttribute("src"); AU.load(); } catch {} Object.assign(QUI, { coda: [], i: -1, stato: "", err: "" }); render(); sessione(); }
/** vero quando l'elemento audio ha un brano vero (non il silenzio usato per sbloccare il suono) */
const vero = () => !!AU.src && AU.src !== SILENZIO;
AU.addEventListener("playing", () => { if (!vero()) return; Object.assign(QUI, { stato: "play", attesa: false }); render(); sessione(); });
AU.addEventListener("pause", () => { if (vero() && QUI.stato === "play" && !AU.ended) { QUI.stato = "pausa"; render(); sessione(); } });
AU.addEventListener("waiting", () => { if (vero() && QUI.stato === "play") { QUI.attesa = true; render(); } });
AU.addEventListener("ended", () => { if (vero()) avanti(1); });
AU.addEventListener("error", () => { if (!vero() || !brano() || QUI.stato === "" || QUI.stato === "errore") return;
  if (AU.error?.code === 4 || AU.error?.code === 2) nonSiApre(); else errore(""); });
AU.addEventListener("loadedmetadata", () => { if (vero()) render(); });
AU.addEventListener("timeupdate", avanzamento);
/** aggiorna solo la barra e i minuti (senza ridisegnare la pagina a ogni secondo) */
function avanzamento() {
  if (!vero()) return;
  const c = AU.currentTime, d = AU.duration, p = isFinite(d) && d > 0 ? Math.min(100, c / d * 100) : 0;
  document.querySelectorAll("[data-mu1t]").forEach(el => { el.textContent = mmss(c); });
  document.querySelectorAll("input[data-mu1pos]").forEach(el => { if (!el.matches(":active")) { el.max = isFinite(d) ? d : 0; el.value = c; el.style.setProperty("--p", p + "%"); } });
  document.querySelectorAll(".mu1bar>i").forEach(el => { el.style.width = p + "%"; });
}
/* comandi sulla schermata di blocco e sulle cuffie */
function sessione() {
  try {
    const ms = navigator.mediaSession; if (!ms) return;
    const b = brano();
    if (!b) { ms.metadata = null; ms.playbackState = "none"; return; }
    const img = b.img ? copertina(b.img) : null;
    ms.metadata = new MediaMetadata({ title: b.titolo, artist: b.sotto || "'Nduja", artwork: img ? [{ src: new URL(img, location.href).href }] : [] });
    ms.playbackState = QUI.stato === "play" ? "playing" : "paused";
  } catch {}
}
try {
  const ms = navigator.mediaSession;
  ms?.setActionHandler("play", () => playPausa()); ms?.setActionHandler("pause", () => AU.pause());
  ms?.setActionHandler("previoustrack", () => avanti(-1)); ms?.setActionHandler("nexttrack", () => avanti(1));
  ms?.setActionHandler("seekto", e => { if (!inDiretta()) AU.currentTime = e.seekTime; });
} catch {}

/* disco disegnato per 'Nduja quando non c'è la copertina (gira mentre suona) */
const disco = gira => `<svg class="mu1d ${gira ? "gira" : ""}" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="mu1dg" cx="50%" cy="50%" r="50%">
  <stop offset="0" stop-color="#2a2d3a"/><stop offset="1" stop-color="#0d0f16"/></radialGradient><linearGradient id="mu1dl" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#ff6a3d"/><stop offset="1" stop-color="#bf5af2"/></linearGradient></defs>
  <circle cx="50" cy="50" r="48" fill="url(#mu1dg)"/>${[40, 34, 28].map(r => `<circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1"/>`).join("")}
  <path d="M50 6a44 44 0 0 1 38 22" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3" stroke-linecap="round"/>
  <circle cx="50" cy="50" r="17" fill="url(#mu1dl)"/><path d="M50 40c3 0 6 4 6 9s-3 10-6 12c-3-2-6-7-6-12s3-9 6-9z" fill="rgba(255,255,255,.85)"/><circle cx="50" cy="50" r="2.2" fill="#0d0f16"/></svg>`;
function cop(img, gira, cls = "") {
  const u = img ? copertina(img) : null;
  return `<div class="mu1a ${cls}">${disco(gira)}${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>`;
}
function lettoreQui() {
  const b = brano();
  if (!b) return `<div class="mu1v">${cop(null, false, "big")}<p>${t("Scegli qualcosa da ascoltare in «Sfoglia»: la musica esce da ", "Pick something in «Browse»: the music plays on ")}${questo()}.</p></div>`;
  const play = QUI.stato === "play", d = vero() && QUI.stato !== "carica" ? AU.duration : NaN, c = isFinite(d) ? AU.currentTime || 0 : 0, live = inDiretta();
  const stato = QUI.stato === "carica" || QUI.attesa ? t("Carico…", "Loading…") : QUI.stato === "errore" ? "⚠️ " + t("Non si apre", "Can't open") : QUI.stato === "fine" ? t("Finito", "Finished") : "";
  const dopo = QUI.coda.slice(QUI.i + 1, QUI.i + 7);
  return `<div class="mu1q ${play ? "play" : ""}">${cop(b.img, play, "big")}
    <div class="mu1n"><b>${esc(b.titolo)}</b><span>${esc(b.sotto || "")}</span>${stato ? `<em>${stato}</em>` : ""}</div>
    ${live ? `<div class="mu1live">● ${t("In diretta", "Live")}</div>` : `<div class="mu1pr"><input type="range" min="0" max="${isFinite(d) ? d : 0}" step="0.1" value="${c}" data-mu1pos data-chg="mu1seek" aria-label="${t("Posizione", "Position")}" style="--p:${isFinite(d) && d > 0 ? c / d * 100 : 0}%">
      <div class="row between small muted"><span data-mu1t>${mmss(c)}</span><span>${mmss(d)}</span></div></div>`}
    <div class="mu1k"><button class="mpc1" data-act="mu1prev" aria-label="${t("Precedente", "Previous")}">⏮</button>
      <button class="mpc1 big" data-act="mu1play" aria-label="${play ? t("Pausa", "Pause") : t("Riproduci", "Play")}">${play ? "⏸" : "▶"}</button>
      <button class="mpc1" data-act="mu1next" aria-label="${t("Successivo", "Next")}" ${QUI.i >= QUI.coda.length - 1 ? "disabled" : ""}>⏭</button>
      <button class="mpc1" data-act="mu1stop" aria-label="${t("Ferma", "Stop")}">⏹</button></div>
    ${volOk ? `<div class="mpv1 mu1vo"><span>${AU.volume > .5 ? "🔊" : AU.volume > 0 ? "🔉" : "🔈"}</span><input type="range" min="0" max="100" value="${Math.round(AU.volume * 100)}" data-chg="mu1vol" data-mu1in aria-label="Volume"><em>${Math.round(AU.volume * 100)}</em></div>` : ""}
    ${destinazioni("qui").length ? bottoneSposta("qui") : ""}
    ${dopo.length ? `<div class="mu1l">${t("Dopo", "Up next")}</div><div class="mu1co">${dopo.map((x, k) => `<button data-act="mu1coda" data-i="${QUI.i + 1 + k}"><span>${QUI.i + 2 + k}</span><b>${esc(x.titolo)}</b></button>`).join("")}${QUI.coda.length > QUI.i + 7 ? `<small>${t("e altri ", "and ")}${QUI.coda.length - QUI.i - 7}${t("", " more")}</small>` : ""}</div>` : ""}
  </div>`;
}
/** riga compatta (Home e mini lettore) */
function rigaQui(mini) {
  const b = brano(), play = QUI.stato === "play", d = vero() && QUI.stato !== "carica" ? AU.duration : NaN, p = isFinite(d) && d > 0 ? AU.currentTime / d * 100 : 0;
  return `<div class="mu1r ${play ? "play" : ""} ${mini ? "mini" : ""}">${mini ? `<div class="mu1bar"><i style="width:${p}%"></i></div>` : ""}
    <button class="mu1rt" data-act="mu1vai">${cop(b.img, play, "sm")}<span class="tx"><b>${esc(b.titolo)}</b><small>${play ? eq() : ""}📱 ${esc(b.sotto || t("Questo dispositivo", "This device"))}</small></span></button>
    <button class="mpc1 mu1hp" data-act="mu1prev" aria-label="${t("Precedente", "Previous")}">⏮</button><button class="mpc1 big" data-act="mu1play" aria-label="${play ? t("Pausa", "Pause") : t("Riproduci", "Play")}">${play ? "⏸" : "▶"}</button>
    <button class="mpc1" data-act="mu1next" aria-label="${t("Successivo", "Next")}">⏭</button>${mini ? `<button class="mpc1 mu1x" data-act="mu1stop" aria-label="${t("Chiudi", "Close")}">✕</button>` : ""}</div>`;
}
/* mini lettore in basso: resta quando si cambia pagina (non serve solo dove il lettore è già grande) */
/* sulla pagina Musica compare solo quando il lettore grande esce dallo schermo (sul telefono, scorrendo verso «Sfoglia») */
const grandeInVista = () => { const g = document.querySelector("#main .mu1q"); if (!g) return false; const r = g.getBoundingClientRect(); return r.bottom > 80 && r.top < innerHeight - 80; };
function mini() {
  let el = document.getElementById("mu1mini");
  const via = !brano() || UI.page === "benvenuto" || (UI.page === "musica" && dove() === "qui" && grandeInVista());
  document.body.classList.toggle("mu1on", !via);
  if (via) { el?.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "mu1mini"; el.className = "mu1m"; el.setAttribute("role", "region"); el.setAttribute("aria-label", t("Lettore", "Player")); document.body.appendChild(el); }
  patch(el, rigaQui(true));
}
FISSI.push(mini);
let scorri = false;
window.addEventListener("scroll", () => { if (scorri || UI.page !== "musica" || !brano()) return; scorri = true; requestAnimationFrame(() => { scorri = false; mini(); }); }, { passive: true });

/* ================= Sfoglia ================= */
const SIG = {};
/** le copertine di Home Assistant (indirizzi che iniziano con «/») vogliono l'accesso: uso un indirizzo firmato */
function copertina(u) {
  if (!u || !u.startsWith("/") || /[?&](token|authSig)=/.test(u)) return u || null;
  return cached("musig:" + u, 20 * 3600e3, () => ws({ type: "auth/sign_path", path: u, expires: 86400 }).then(r => r.path)) || null;
}
const BR = { chi: null, pila: [], quanti: 120 };
let VISTI = [], NODO = null;
const usaCassa = chi => chi !== "qui" && ha(chi, F.BROWSE);
const puoSfogliare = chi => chi === "qui" || ha(chi, F.BROWSE) || (ha(chi, F.PLAY_MEDIA) && !isAlexa(chi));
/* sulla plancia e sulle casse senza un loro elenco uso i media di Home Assistant: solo quello che si ascolta */
const NO_AUDIO = ["image", "video", "movie", "tv_show", "season"];
const ascoltabile = c => !NO_AUDIO.includes(c.media_class) && !/^(image|video)\//.test(c.media_content_type || "")
  && !(c.can_expand && NO_AUDIO.includes(c.children_media_class)) && !/^media-source:\/\/(tts|camera|image_upload)\b/.test(c.media_content_id || "");
function sfoglia(chi, nodo) {
  const k = "mub:" + chi + ":" + (nodo ? nodo.type + "|" + nodo.id : "");
  return cached(k, 5 * 60000, () => (usaCassa(chi)
    ? ws({ type: "media_player/browse_media", entity_id: chi, ...(nodo ? { media_content_id: nodo.id, media_content_type: nodo.type } : {}) })
    : ws({ type: "media_source/browse_media", ...(nodo ? { media_content_id: nodo.id } : {}) })).catch(e => ({ errore: e?.message || e?.code || String(e) })));
}
const ICONE = { directory: "📁", album: "💿", artist: "🎤", contributing_artist: "🎤", playlist: "📃", track: "🎵", music: "🎵", podcast: "🎙️", episode: "🎧", channel: "📻",
  app: "🧩", genre: "🏷️", composer: "🎼", url: "🔗", video: "🎬", movie: "🎬", tv_show: "📺", season: "📺", game: "🎮", image: "🖼️" };
const CLASSI = () => ({ directory: t("Cartella", "Folder"), album: "Album", artist: t("Artista", "Artist"), playlist: "Playlist", track: t("Brano", "Track"), music: t("Brano", "Track"),
  podcast: "Podcast", episode: t("Puntata", "Episode"), channel: "Radio", app: "App", genre: t("Genere", "Genre"), composer: t("Compositore", "Composer") });
/* le fonti di Home Assistant in cima a «Sfoglia» */
const FONTI = () => [[/^media-source:\/\/media_source\b/, "🗂️", t("I tuoi file", "Your files")], [/^media-source:\/\/radio_browser\b/, "📻", "Radio"], [/^media-source:\/\/music_assistant\b/, "🎶", "Music Assistant"],
  [/^media-source:\/\/dlna_dms\b/, "🖧", "DLNA"], [/^media-source:\/\/(jellyfin|plex|emby)\b/, "🎞️", t("Libreria", "Library")], [/^media-source:\/\/xbox\b/, "🎮", "Xbox"]];
const fonte = c => FONTI().find(([r]) => r.test(c.media_content_id || ""));
const radiceNome = chi => chi === "qui" ? t("Tutto", "All") : nm(chi);
function cardSfoglia(chi) {
  if (BR.chi !== chi) Object.assign(BR, { chi, pila: [], quanti: 120 });
  const nodo = BR.pila[BR.pila.length - 1] || null, r = sfoglia(chi, nodo);
  const briciole = `<div class="mu1cr"><button data-act="mu1cr" data-i="0">🏠 ${esc(radiceNome(chi))}</button>${BR.pila.map((n, i) => `<span>›</span><button data-act="mu1cr" data-i="${i + 1}">${esc(n.title)}</button>`).join("")}</div>`;
  let corpo;
  if (!r) corpo = `<div class="mu1w">${t("Carico…", "Loading…")}</div>`;
  else if (r.errore) corpo = `${empty(t("Non riesco ad aprire questa cartella: ", "I can't open this folder: ") + esc(r.errore))}<button class="btn sm" data-act="mu1riprova">↻ ${t("Riprova", "Try again")}</button>`;
  else {
    const filtra = !usaCassa(chi), L = (r.children || []).filter(c => !filtra || ascoltabile(c));
    VISTI = L; NODO = r;
    const suonabili = L.filter(c => c.can_play && !c.can_expand), cassa = chi !== "qui";
    /* su una cassa: «Riproduci «album»» se la cassa sa suonarlo intero, altrimenti «Riproduci tutto» brano per brano (per esempio un album di Jellyfin) */
    const intero = !!nodo && r.can_play && !/^media-source:\/\/jellyfin\//.test(r.media_content_id || "");
    const azioni = [
      (!cassa || !intero) && suonabili.length > 1 && !suonabili.every(c => c.media_class === "channel") ? `<button class="btn sm pri" data-act="mu1tutto">▶ ${t("Riproduci tutto", "Play all")}</button><button class="btn sm" data-act="mu1tutto" data-v="1">🔀 ${t("Casuale", "Shuffle")}</button>` : "",
      intero && (cassa || !suonabili.length) ? `<button class="btn sm pri" data-act="mu1su" data-i="-1">▶ ${t("Riproduci", "Play")} «${esc(r.title)}»</button>` : "",
      nodo && isAdmin() && preferibile(r) ? stella(chi, r, -1, true) : ""].join("");
    const tessera = (c, i) => {
      const fo = !nodo && fonte(c), ic = fo ? fo[1] : ICONE[c.media_class] || (c.can_expand ? "📁" : "🎵"), u = copertina(c.thumbnail), cls = fo ? fo[2] : CLASSI()[c.media_class] || "";
      const ora = chi === "qui" && brano()?.id === c.media_content_id;
      return `<div class="mu1t ${ora ? "ora" : ""}"><button class="mu1tb" data-act="${c.can_expand ? "mu1apri" : "mu1su"}" data-i="${i}" ${!c.can_expand && !c.can_play ? "disabled" : ""}>
        <span class="mu1ti"><span>${ic}</span>${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${!c.can_expand && c.can_play ? `<i class="mu1pl">${ora && QUI.stato === "play" ? eq() : "▶"}</i>` : ""}</span>
        <b>${esc(pulisci(c.title))}</b>${cls ? `<small>${cls}</small>` : ""}</button>
        ${c.can_expand && c.can_play ? `<button class="mu1tp" data-act="mu1su" data-i="${i}" aria-label="${t("Riproduci", "Play")} ${esc(c.title)}">▶</button>` : ""}${isAdmin() && preferibile(c) ? stella(chi, c, i) : ""}</div>`;
    };
    /* dentro un album, una playlist o un elenco di radio: righe come in un lettore, non tessere */
    const riga = (c, i) => {
      const ora = chi === "qui" && brano()?.id === c.media_content_id, u = copertina(c.thumbnail), cls = CLASSI()[c.media_class] || "";
      return `<div class="mu1lw"><button class="mu1lr ${ora ? "ora" : ""}" data-act="mu1su" data-i="${i}" ${c.can_play ? "" : "disabled"}><span class="n">${ora && QUI.stato === "play" ? eq() : i + 1}</span>
        ${u ? `<span class="mu1ti sm"><span>${ICONE[c.media_class] || "🎵"}</span><img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()"></span>` : ""}
        <span class="tx"><b>${esc(pulisci(c.title))}</b>${cls ? `<small>${cls}</small>` : ""}</span><span class="pl" aria-hidden="true">▶</span></button>${isAdmin() && preferibile(c) ? stella(chi, c, i) : ""}</div>`;
    };
    const lista = !!nodo && L.length > 0 && L.every(c => !c.can_expand);
    corpo = `${azioni ? `<div class="row mu1az">${azioni}</div>` : ""}
      ${L.length ? lista ? `<div class="mu1li">${L.slice(0, BR.quanti).map(riga).join("")}</div>` : `<div class="mu1b">${L.slice(0, BR.quanti).map(tessera).join("")}</div>` : empty(nodo ? t("Qui non c'è niente da ascoltare.", "Nothing to listen to here.") : chi === "qui"
        ? t("Non ho trovato musica in Home Assistant. Metti i file nella cartella «media» (Impostazioni → Sistema → Archiviazione) oppure aggiungi l'integrazione Radio Browser.", "No music found in Home Assistant. Put files in the «media» folder (Settings → System → Storage) or add the Radio Browser integration.")
        : t("Questa cassa non ha niente da sfogliare.", "This speaker has nothing to browse."))}
      ${L.length > BR.quanti ? `<button class="btn sm" data-act="mu1altri" style="margin-top:10px">${t("Mostra altri ", "Show ")}${Math.min(120, L.length - BR.quanti)}${t("", " more")}</button>` : ""}
      ${r.not_shown ? `<div class="small muted" style="margin-top:8px">${t("Altri ", "Another ")}${r.not_shown}${t(" elementi non sono mostrati dalla cassa.", " items are not shown by the speaker.")}</div>` : ""}`;
  }
  /* dove suona quello che tocchi: sempre scritto, per non confonderlo con «Suona su» della ricerca */
  return card("📂 " + t("Sfoglia", "Browse"), briciole + corpo, { cls: "mu1sf", right: `<span class="small muted mu1dv">${t("suona su ", "plays on ")}${esc(chi !== "qui" ? nm(chi) : questo())}</span>` });
}
const voce = (c, padre) => ({ id: c.media_content_id, titolo: pulisci(c.title), sotto: padre?.title || "", img: c.thumbnail || padre?.thumbnail || null, tipo: c.media_content_type || "" });
/** ▶ su un album o una cartella: suono i brani che contiene */
async function suonaCartella(c) {
  try {
    const r = await ws({ type: "media_source/browse_media", media_content_id: c.media_content_id });
    const L = (r.children || []).filter(x => ascoltabile(x) && x.can_play && !x.can_expand).map(x => voce(x, r));
    if (L.length) suonaQui(L, 0); else if (c.can_play) suonaQui([voce(c, NODO)], 0); else toast(t("Qui non c'è niente da ascoltare.", "Nothing to listen to here."));
  } catch (e) { toast(t("Non riesco ad aprire «", "I can't open «") + pulisci(c.title) + "»", true); }
}
/** cosa mandare alla cassa: per Music Assistant un brano di Jellyfin diventa l'indirizzo con i formati giusti (vedi jellyfinUrl) */
async function perCassa(chi, id, tipo) {
  if (isMA(chi) && /^media-source:\/\/jellyfin\//.test(id || "")) {
    const r = await ws({ type: "media_source/resolve_media", media_content_id: id }).catch(() => null);
    if (r?.url && isJellyfin(r.url)) return { media_content_id: jellyfinUrl(r.url, FORMATI_CASSA), media_content_type: "music" };
  }
  return { media_content_id: id, media_content_type: tipo || "music" };
}
/** i brani di una cartella dei media di Home Assistant (un album di Jellyfin, una cartella…) */
async function braniDi(c) {
  const r = await ws({ type: "media_source/browse_media", media_content_id: c.media_content_id });
  return (r.children || []).filter(x => ascoltabile(x) && x.can_play && !x.can_expand);
}
/** suona un elenco di brani su una cassa: il primo subito, gli altri in coda (se la cassa ha la coda) */
async function suonaListaSu(chi, L, nome) {
  if (!L.length) { toast(t("Qui non c'è niente da ascoltare.", "Nothing to listen to here.")); return; }
  try { await ws({ type: "call_service", domain: "media_player", service: "play_media", service_data: await perCassa(chi, L[0].media_content_id, L[0].media_content_type), target: { entity_id: chi } }); }
  catch (e) { erroreCassa(chi, L[0], e); return; }
  const resto = ha(chi, F.ENQUEUE) ? L.slice(1, 50) : [];
  toast("▶ " + (nome || pulisci(L[0].title)) + " · " + nm(chi) + (L.length > 1 && !resto.length ? t(" (solo il primo brano: questa cassa non ha la coda)", " (first track only: this speaker has no queue)") : ""));
  /* il resto in coda: se una voce non entra mi fermo lì, la musica è già partita */
  try { for (const x of resto) await ws({ type: "call_service", domain: "media_player", service: "play_media", service_data: { ...await perCassa(chi, x.media_content_id, x.media_content_type), enqueue: "add" }, target: { entity_id: chi } }); } catch {}
  if (isMA(chi)) uncache("maq:" + chi);
}
function erroreCassa(chi, c, e) {
  const f = fonteDi(c.media_content_id);
  toast(f ? t(`${nm(chi)} non riesce a suonare «${pulisci(c.title)}»: ${f} non manda il brano. Prova ad ascoltarlo direttamente in ${f}`, `${nm(chi)} can't play «${pulisci(c.title)}»: ${f} isn't sending the track. Try playing it directly in ${f}`)
    + (isMA(chi) ? t(", oppure aggiungi " + f + " in Music Assistant e cercalo lì.", ", or add " + f + " to Music Assistant and search it there.") : ".")
    : t("Comando non riuscito: ", "Command failed: ") + (e?.message || e?.code || "play_media"), true);
}
async function suonaSu(chi, c) {
  if (chi === "qui") return;
  /* una cartella o un album dei media di Home Assistant che non si suona da solo (per esempio un album di Jellyfin): suono i suoi brani */
  if (c.can_expand && /^media-source:\/\//.test(c.media_content_id || "") && !(c.can_play && !/^media-source:\/\/jellyfin\//.test(c.media_content_id))) {
    try { return suonaListaSu(chi, await braniDi(c), pulisci(c.title)); } catch { toast(t("Non riesco ad aprire «", "I can't open «") + pulisci(c.title) + "»", true); return; }
  }
  ws({ type: "call_service", domain: "media_player", service: "play_media", service_data: await perCassa(chi, c.media_content_id, c.media_content_type), target: { entity_id: chi } })
    .then(() => toast("▶ " + pulisci(c.title) + " · " + nm(chi)))
    .catch(e => { const f = fonteDi(c.media_content_id);
      toast(f ? t(`${nm(chi)} non riesce a suonare «${pulisci(c.title)}»: ${f} non manda il brano. Prova ad ascoltarlo direttamente in ${f}`, `${nm(chi)} can't play «${pulisci(c.title)}»: ${f} isn't sending the track. Try playing it directly in ${f}`)
        + (isMA(chi) ? t(", oppure aggiungi " + f + " in Music Assistant e cercalo lì.", ", or add " + f + " to Music Assistant and search it there.") : ".")
        : t("Comando non riuscito: ", "Command failed: ") + (e?.message || e?.code || "play_media"), true); });
}

/* ================= Alexa: chiedi con i tipi che Alexa capisce ================= */
const SERVIZI = () => [["AMAZON_MUSIC", "Amazon Music"], ["SPOTIFY", "Spotify"], ["APPLE_MUSIC", "Apple Music"], ["DEEZER", "Deezer"], ["TUNEIN", t("Radio (TuneIn)", "Radio (TuneIn)")],
  ["IHEARTRADIO", "iHeartRadio"], ["custom", t("🗣️ A voce", "🗣️ Voice")]];
const servizio = () => { const v = sGet("mu_alexa"); return SERVIZI().some(s => s[0] === v) ? v : "AMAZON_MUSIC"; };
function chiediAlexa(id) {
  const s = servizio();
  return `<div class="mu1ax"><b>🗣️ ${t("Chiedi ad Alexa", "Ask Alexa")}</b>
    <small>${s === "custom" ? t("Scrivi quello che diresti ad Alexa, per esempio «metti musica rilassante».", "Write what you'd say to Alexa, for example «play relaxing music».") : t("Artista, brano, playlist o radio: lo cerca Alexa su ", "Artist, song, playlist or station: Alexa looks for it on ") + esc(SERVIZI().find(x => x[0] === s)[1]) + "."}</small>
    <div class="mu1axs">${SERVIZI().map(([k, n]) => `<button class="${k === s ? "act" : ""}" data-act="mu1axs" data-v="${k}">${esc(n)}</button>`).join("")}</div>
    <div class="row mu1axf"><input id="mu1axq" type="search" enterkeyhint="go" autocomplete="off" placeholder="${s === "custom" ? t("metti musica rilassante", "play relaxing music") : s === "TUNEIN" ? "Radio Deejay, RTL 102.5…" : "Queen, Vasco Rossi, Lo-fi…"}">
      <button class="btn pri" data-act="mu1ax" data-id="${id}">▶ ${t("Suona", "Play")}</button></div></div>`;
}

/* ================= Music Assistant: ricerca, riproduzione e coda ================= */
const isMA = id => piattaforma(id) === "music_assistant";
/** Music Assistant è installata: c'è la sua piattaforma tra le entità */
const haMA = () => Object.values(REG).some(r => r.platform === "music_assistant");
const casseMA = () => casse().filter(isMA);
/** la cassa di Music Assistant che suona: quella di «Dove ascolti» se è di Music Assistant, altrimenti quella scelta qui
    (o la sua gemella in Music Assistant, con lo stesso nome o nella stessa stanza) */
function cassaMA() {
  const C = casseMA(), chi = dove(); if (!C.length) return null;
  if (C.includes(chi)) return chi;
  const s = sGet("mu_ma"); if (C.includes(s)) return s;
  if (chi !== "qui") { const n = nm(chi).toLowerCase(), g = C.find(id => nm(id).toLowerCase() === n) || C.find(id => areaOf(id) && areaOf(id) === areaOf(chi)); if (g) return g; }
  return C.find(suona) || C[0];
}
/* la ricerca vuole l'istanza di Music Assistant (config_entry_id): la prendo dal registro di una sua entità */
const ISTANZA = {};
async function istanzaMA(pid) {
  const id = pid || Object.keys(REG).find(x => REG[x].platform === "music_assistant") || "";
  if (ISTANZA[id]) return ISTANZA[id];
  const e = id ? await ws({ type: "config/entity_registry/get", entity_id: id }).catch(() => null) : null;
  let v = e?.config_entry_id || "";
  if (!v) { const L = await ws({ type: "config_entries/get", domain: "music_assistant" }).catch(() => []) || []; v = ((L.find?.(x => x.state === "loaded")) || L[0])?.entry_id || ""; }
  if (v) ISTANZA[id] = v;
  return v;
}
const TIPI_MA = () => [["", t("Tutto", "All")], ["track", t("Brani", "Tracks")], ["artist", t("Artisti", "Artists")], ["album", "Album"], ["playlist", "Playlist"], ["radio", "Radio"]];
const GRUPPI_MA = [["track", "tracks"], ["artist", "artists"], ["album", "albums"], ["playlist", "playlists"], ["radio", "radio"]];
const ICONE_MA = { track: "🎵", artist: "🎤", album: "💿", playlist: "📃", radio: "📻" };
const MAS = { q: "", tipo: "", res: null, fatta: "", carica: false, err: "", voci: [] };
let cercaTok = 0;
async function cercaMA() {
  const q = MAS.q.trim(); if (!q) { document.getElementById("ma1q")?.focus(); return; }
  const mio = ++cercaTok; Object.assign(MAS, { carica: true, err: "" }); render(true);
  try {
    const ce = await istanzaMA(cassaMA());
    if (!ce) throw new Error(t("non trovo Music Assistant", "Music Assistant not found"));
    const r = await svcResp("music_assistant", "search", { config_entry_id: ce, name: q, media_type: MAS.tipo ? [MAS.tipo] : GRUPPI_MA.map(g => g[0]), limit: MAS.tipo ? 24 : 8 });
    if (mio !== cercaTok) return;
    Object.assign(MAS, { res: r || {}, fatta: q });
  } catch (e) { if (mio !== cercaTok) return; Object.assign(MAS, { res: null, err: e?.message || e?.code || String(e) }); }
  MAS.carica = false; render(true);
}
const artistiMA = x => (x?.artists || []).map(a => a?.name).filter(Boolean).join(", ");
function sottoMA(x) {
  const T = { track: t("Brano", "Track"), artist: t("Artista", "Artist"), album: "Album", playlist: "Playlist", radio: "Radio" };
  return [x.media_type === "artist" || x.media_type === "radio" ? T[x.media_type] : artistiMA(x) || T[x.media_type], x.media_type === "track" ? x.album?.name : ""].filter(Boolean).join(" · ");
}
const immagineMA = (x, ic, cls = "") => { const u = x?.image ? copertina(x.image) : null; return `<span class="mu1ti ${cls}"><span>${ic}</span>${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span>`; };
function risultatiMA() {
  if (MAS.carica) return `<div class="mu1w">${t("Cerco…", "Searching…")}</div>`;
  if (MAS.err) return empty(t("La ricerca non è riuscita: ", "The search failed: ") + esc(MAS.err));
  if (!MAS.res) return "";
  MAS.voci = [];
  const gruppi = GRUPPI_MA.filter(([k]) => !MAS.tipo || MAS.tipo === k).map(([k, g]) => [k, (Array.isArray(MAS.res[g]) ? MAS.res[g] : []).filter(x => x && x.uri)]).filter(([, L]) => L.length);
  if (!gruppi.length) return empty(t("Nessun risultato per «", "No results for «") + esc(MAS.fatta) + "».");
  const nomi = Object.fromEntries(TIPI_MA());
  return gruppi.map(([k, L]) => {
    const pezzi = L.map(x => { const i = MAS.voci.push({ ...x, media_type: x.media_type || k }) - 1, v = MAS.voci[i], ic = ICONE_MA[v.media_type] || "🎵";
      const menu = `<button class="ma1m" data-act="ma1menu" data-i="${i}" aria-label="${t("Altre scelte", "More options")}: ${esc(v.name)}">⋯</button>`;
      return k === "track"
        ? `<div class="mu1lw"><button class="mu1lr" data-act="ma1su" data-i="${i}">${immagineMA(v, ic, "sm")}<span class="tx"><b>${esc(v.name)}${v.version ? ` <em>(${esc(v.version)})</em>` : ""}</b><small>${esc(sottoMA(v))}</small></span><span class="pl" aria-hidden="true">▶</span></button>${menu}</div>`
        : `<div class="mu1t ${k === "artist" ? "ma1ar" : ""}"><button class="mu1tb" data-act="ma1su" data-i="${i}">${immagineMA(v, ic)}<b>${esc(v.name)}</b><small>${esc(sottoMA(v))}</small></button>${menu}</div>`; }).join("");
    return `${MAS.tipo ? "" : `<div class="mu1l">${esc(nomi[k])}</div>`}${k === "track" ? `<div class="mu1li">${pezzi}</div>` : `<div class="mu1b">${pezzi}</div>`}`;
  }).join("");
}
function cardMA() {
  const C = casseMA(), pid = cassaMA(), chi = dove();
  /* 0.8.5.3: con «Questo dispositivo» la scelta qui è la stessa di «Dove ascolti» (prima valeva solo per la ricerca e «Sfoglia» suonava ancora qui).
     Con un'altra cassa che non è di Music Assistant resta la cassa per la sola ricerca, e lo dice. */
  const opz = id => `<option value="${id}" ${id === pid ? "selected" : ""}>${esc(nm(id))}</option>`;
  /* 0.8.9.1: senza casse di Music Assistant nella plancia (modalità manuale) niente scelta: prima nm(null) fermava tutta la pagina */
  const scegli = !C.length ? "" : chi === "qui" ? `<label class="fld1 ma1dv"><span>${t("Suona su", "Plays on")}</span><select data-chg="ma1cassa" data-dove="1"><option value="qui" selected>📱 ${esc(t("Questo dispositivo", "This device"))}</option>${C.map(id => `<option value="${id}">${esc(nm(id))}</option>`).join("")}</select></label>
      <div class="small muted">${t("Scegli una cassa e suonerà lì tutto, anche «Sfoglia». La ricerca suona sempre su una cassa di Music Assistant: se non la scegli, uso ", "Pick a speaker and everything plays there, «Browse» too. Search always plays on a Music Assistant speaker: if you don't pick one, I'll use ")}<b>${esc(nm(pid))}</b>.</div>`
    : C.length > 1 && !C.includes(chi) ? `<label class="fld1 ma1dv"><span>${t("La ricerca suona su", "Search plays on")}</span><select data-chg="ma1cassa">${C.map(opz).join("")}</select></label>` : "";
  const corpo = !C.length ? empty(allEnts("media_player", isMA).length
      ? t("Le casse di Music Assistant non sono nella plancia: aggiungile con ✏️ Modifica → ＋ Aggiungi.", "Music Assistant's speakers aren't on the dashboard: add them with ✏️ Edit → ＋ Add.")
      : t("Music Assistant non ha ancora casse in Home Assistant: aggiungile nella sua app.", "Music Assistant has no speakers in Home Assistant yet: add them in its app."))
    : `<form class="row mu1axf" data-ma1f><input id="ma1q" type="search" enterkeyhint="search" autocomplete="off" value="${esc(MAS.q)}" placeholder="${t("Brani, artisti, album, playlist, radio…", "Songs, artists, albums, playlists, radio…")}" aria-label="${t("Cerca in Music Assistant", "Search Music Assistant")}">
        <button class="btn pri" data-act="ma1cerca">🔎 ${t("Cerca", "Search")}</button></form>
      <div class="mu1axs ma1ts">${TIPI_MA().map(([k, n]) => `<button class="${MAS.tipo === k ? "act" : ""}" data-act="ma1tipo" data-v="${k}" aria-pressed="${MAS.tipo === k}">${esc(n)}</button>`).join("")}</div>
      ${scegli}${chi !== "qui" && !C.includes(chi) && C.length === 1 ? `<div class="small muted">${t("Suona su ", "Plays on ")}<b>${esc(nm(pid))}</b>${t(", la cassa di Music Assistant.", ", the Music Assistant speaker.")}</div>` : ""}
      <div class="ma1r">${risultatiMA()}</div>`;
  return card("🔎 " + t("Cerca in Music Assistant", "Search Music Assistant"), corpo, { cls: "ma1c" });
}
/** riproduce un elemento di Music Assistant: { uri, media_type, name } con enqueue (play, next, add) o radio */
function suonaMA(x, o = {}) {
  const pid = cassaMA(); if (!pid) { toast(t("Serve una cassa di Music Assistant.", "A Music Assistant speaker is needed."), true); return; }
  return svc("music_assistant", "play_media", { media_id: x.uri, media_type: x.media_type, ...(o.enqueue ? { enqueue: o.enqueue } : {}), ...(o.radio ? { radio_mode: true } : {}) }, { entity_id: pid })
    .then(() => {
      toast((o.enqueue === "next" ? "⏭ " : o.enqueue === "add" ? "＋ " : o.radio ? "📻 " : "▶ ") + x.name + (o.enqueue === "next" ? t(": dopo questo", ": up next") : o.enqueue === "add" ? t(": in coda", ": queued") : o.radio ? t(": radio", ": radio") : "") + " · " + nm(pid));
      uncache("maq:" + pid);
      if (!o.enqueue && dove() !== pid) { sSet("mu_dove", pid); render(true); }
    }).catch(() => {});
}
/* il foglio «⋯» di un risultato */
let MENU = -1;
function foglioMA() {
  const x = MAS.voci[MENU]; if (!x) return `<div class="sh-head"><h3>…</h3><button class="x" data-act="sheetClose">×</button></div>`;
  const pid = cassaMA(), r = ["track", "artist", "album", "playlist"].includes(x.media_type), p = prefDaMA(x);
  const riga = (act, ic, b, sotto, extra = "") => `<button class="pk1" data-act="${act}" ${extra}><span class="ic">${ic}</span><span class="tx"><b>${b}</b>${sotto ? `<small class="ma1s">${sotto}</small>` : ""}</span></button>`;
  return `<div class="sh-head"><div class="row" style="gap:12px;min-width:0">${immagineMA(x, ICONE_MA[x.media_type] || "🎵", "ma1sh")}<div style="min-width:0"><h3>${esc(x.name)}</h3><div class="small muted">${esc(sottoMA(x))}${pid ? " · " + t("suona su ", "plays on ") + esc(nm(pid)) : ""}</div></div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="pkl1">
      ${riga("ma1fai", "▶", t("Riproduci adesso", "Play now"), "", `data-v="play"`)}
      ${riga("ma1fai", "⏭", t("Dopo questo", "Play next"), t("subito dopo il brano che sta suonando", "right after the current track"), `data-v="next"`)}
      ${riga("ma1fai", "＋", t("Aggiungi alla coda", "Add to queue"), t("in fondo alla coda", "at the end of the queue"), `data-v="add"`)}
      ${r ? riga("ma1fai", "📻", t("Radio da qui", "Radio from here"), t("musica simile, senza fine (se il servizio lo permette)", "similar music, endless (if the service allows it)"), `data-v="radio"`) : ""}
      ${isAdmin() && p ? riga("ma1pref", isPref(p) ? "★" : "☆", isPref(p) ? t("Togli dai preferiti", "Remove from favourites") : t("Aggiungi ai preferiti", "Add to favourites"), t("per tutta la casa", "for the whole home")) : ""}
    </div>`;
}

/* la coda della cassa di Music Assistant: il brano di adesso, il prossimo e quanti ce ne sono */
const CODA = {};
function codaMA(id) {
  const k = "maq:" + id + ":" + S[id].state + ":" + (attr(id, "media_title") || "") + ":" + (attr(id, "media_content_id") || "");
  /* senza coda attiva (per esempio un Nest Hub che mostra la plancia) non la chiedo: Home Assistant scriverebbe un errore nel registro ogni 30 s */
  const senza = "active_queue" in (S[id].attributes || {}) && !attr(id, "active_queue");
  const r = senza ? { vuota: true } : cached(k, 30000, () => svcResp("music_assistant", "get_queue", {}, id).then(x => x?.[id] || { vuota: true }).catch(() => ({ errore: true })));
  if (r) CODA[id] = r;
  const q = r || CODA[id];
  if (!q) return `<div class="mu1l">${t("Coda", "Queue")}</div><div class="mu1w" style="padding:8px 4px">${t("Carico…", "Loading…")}</div>`;
  if (q.errore) return "";
  const voce = (it, et) => { if (!it) return ""; const m = it.media_item || {}, nome = m.name || it.name || "", sotto = artistiMA(m);
    return `<div class="ma1q"><span class="ma1qe">${et}</span>${immagineMA({ image: m.image || it.image }, ICONE_MA[m.media_type] || "🎵", "sm")}<span class="tx"><b>${esc(nome)}</b>${sotto ? `<small>${esc(sotto)}</small>` : ""}</span>${it.duration ? `<em>${mmss(it.duration)}</em>` : ""}</div>`; };
  const n = +q.items || 0, i = Number.isFinite(+q.current_index) ? +q.current_index : -1;
  const corpo = q.current_item || q.next_item ? voce(q.current_item, t("Adesso", "Now")) + voce(q.next_item, t("Dopo", "Next")) : `<div class="small muted" style="padding:4px 2px">${t("La coda è vuota: cerca qualcosa qui accanto.", "The queue is empty: search for something.")}</div>`;
  return `<div class="mu1l">${t("Coda", "Queue")}${n ? ` · <span class="ma1qn">${i >= 0 ? `${i + 1} ${t("di", "of")} ` : ""}${n} ${n === 1 ? t("brano", "track") : t("brani", "tracks")}</span>` : ""}</div><div class="ma1qs">${corpo}</div>`;
}

/* ================= «Sposta su…»: la musica passa da una cassa all'altra ================= */
const portabile = c => /^(media-source|https?):\/\//.test(c);
/** si può passare la musica da «da» ad «a»? (con Music Assistant passa la coda, altrimenti riparte lo stesso contenuto) */
function puoSpostare(da, a) {
  if (!a || a === da) return false;
  if (da === "qui") return !!brano() && QUI.stato !== "" && a !== "qui" && ha(a, F.PLAY_MEDIA) && !isAlexa(a);
  if (!S[da]) return false;
  if (isMA(da) && isMA(a)) return true;
  const c = String(attr(da, "media_content_id") || ""); if (!c) return false;
  if (a === "qui") return /^media-source:\/\//.test(c);
  return ha(a, F.PLAY_MEDIA) && !isAlexa(a) && (portabile(c) || piattaforma(a) === piattaforma(da));
}
const destinazioni = da => ["qui", ...casse().filter(a => !tolta(a))].filter(a => puoSpostare(da, a));
const comeSposta = (da, a) => isMA(da) && isMA(a) ? t("passa tutta la coda (Music Assistant)", "moves the whole queue (Music Assistant)")
  : da === "qui" && QUI.coda.length > QUI.i + 1 ? ha(a, F.ENQUEUE) ? t("con il resto della coda", "with the rest of the queue") : t("riparte questo brano, senza il resto della coda", "this track starts again, without the rest of the queue")
  : t("riparte da capo il brano o la radio", "the track or station starts again");
const bottoneSposta = id => `<div class="mu1spw"><button class="btn sm mu1spb" data-act="mu1sp" data-id="${id}">⇄ ${t("Sposta su…", "Move to…")}</button></div>`;
let DA = null;
function foglioSposta() {
  const da = DA, D = da ? destinazioni(da) : [];
  const titolo = da === "qui" ? brano()?.titolo || "" : attr(da, "media_title") || "";
  const ic = id => id === "qui" ? "📱" : isGruppo(id) ? "👥" : tipo(id);
  return `<div class="sh-head"><div><h3>⇄ ${t("Sposta su…", "Move to…")}</h3><div class="small muted">${titolo ? "«" + esc(titolo) + "» · " : ""}${t("adesso su ", "now on ")}${esc(da === "qui" ? t("questo dispositivo", "this device") : nm(da))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${D.length ? `<div class="pkl1">${D.map(a => `<button class="pk1" data-act="mu1spv" data-id="${a}"><span class="ic">${ic(a)}</span><span class="tx"><b>${esc(a === "qui" ? t("Questo dispositivo", "This device") : nm(a))}</b><small class="ma1s">${esc(comeSposta(da, a))}${a !== "qui" && AREAS[areaOf(a)] ? " · " + esc(AREAS[areaOf(a)].name) : ""}</small></span>${suona(a) ? eq() : ""}</button>`).join("")}</div>`
      : empty(t("Nessun'altra cassa può suonare questo.", "No other speaker can play this."))}`;
}
async function sposta(da, a) {
  if (!puoSpostare(da, a)) return;
  const nome = a === "qui" ? t("questo dispositivo", "this device") : nm(a);
  try {
    if (da === "qui") {
      const b = brano(), resto = ha(a, F.ENQUEUE) ? QUI.coda.slice(QUI.i + 1, QUI.i + 51) : [];
      await svc("media_player", "play_media", await perCassa(a, b.id, b.tipo), { entity_id: a });
      ferma();
      /* il resto della coda: se una voce non entra, la musica è già passata e mi fermo lì */
      try { for (const x of resto) await svc("media_player", "play_media", { ...await perCassa(a, x.id, x.tipo), enqueue: "add" }, { entity_id: a }); } catch {}
    } else if (isMA(da) && isMA(a)) {
      await svc("music_assistant", "transfer_queue", { source_player: da, auto_play: true }, { entity_id: a });
      uncache("maq:");
    } else {
      const c = attr(da, "media_content_id"), ty = attr(da, "media_content_type");
      if (a === "qui") { sblocca(); suonaQui([{ id: c, titolo: attr(da, "media_title") || nm(da), sotto: attr(da, "media_artist") || attr(da, "media_album_name") || "", img: attr(da, "entity_picture") || null, tipo: ty || "" }], 0); }
      else await svc("media_player", "play_media", { media_content_id: c, media_content_type: ty || "music" }, { entity_id: a });
      if (suona(da) && (ha(da, F.PAUSE) || ha(da, F.STOP))) await svc("media_player", ha(da, F.PAUSE) ? "media_pause" : "media_stop", {}, { entity_id: da }).catch(() => {});
    }
  } catch { return; }   // svc ha già detto cosa non va
  sSet("mu_dove", a); toast("⇄ " + t("Ora su ", "Now on ") + nome); render(true);
}

/* ================= Preferiti: playlist e radio per tutta la casa (salvati nella plancia) ================= */
/* { k: "ma" (Music Assistant) | "ms" (media di Home Assistant) | "cassa" (elenco di una cassa), id, tipo, titolo, sotto, img, classe: "playlist"|"radio", cassa?, espandi? } */
const preferiti = () => (Array.isArray(LAYOUT.muPreferiti) ? LAYOUT.muPreferiti : []).filter(p => p && p.id && p.k);
const chiaveP = p => p.k + "|" + (p.cassa || "") + "|" + p.id;
const isPref = p => !!p && preferiti().some(x => chiaveP(x) === chiaveP(p));
const preferibile = c => !!c && c.can_play && ["playlist", "channel"].includes(c.media_class);
function prefDaSfoglia(chi, c) {
  const base = { id: c.media_content_id, tipo: c.media_content_type || "", titolo: pulisci(c.title), img: c.thumbnail || null, classe: c.media_class === "channel" ? "radio" : "playlist" };
  /* dall'elenco di una cassa di Music Assistant: vale su tutte le sue casse */
  if (usaCassa(chi) && isMA(chi) && /^[a-z0-9_]+:\/\//i.test(base.id) && !/^media-source:/.test(base.id)) return { k: "ma", ...base, tipo: base.classe === "radio" ? "radio" : "playlist" };
  return usaCassa(chi) ? { k: "cassa", cassa: chi, ...base } : { k: "ms", ...base, ...(c.can_expand ? { espandi: true } : {}) };
}
const prefDaMA = x => ["playlist", "radio"].includes(x?.media_type) ? { k: "ma", id: x.uri, tipo: x.media_type, titolo: x.name, sotto: artistiMA(x), img: x.image || null, classe: x.media_type === "radio" ? "radio" : "playlist" } : null;
function cambiaPref(p) {
  if (!p || !isAdmin()) return;
  const k = chiaveP(p), c = isPref(p);
  cambia(l => { l.muPreferiti = (Array.isArray(l.muPreferiti) ? l.muPreferiti : []).filter(x => x && chiaveP(x) !== k).concat(c ? [] : [p]); },
    c ? "☆ " + t("Tolto dai preferiti: ", "Removed from favourites: ") + p.titolo : "⭐ " + t("Nei preferiti: ", "Added to favourites: ") + p.titolo);
}
const stella = (chi, c, i, testo) => { const on = isPref(prefDaSfoglia(chi, c));
  return `<button class="${testo ? "btn sm" : "mu1st"} ${on ? "on" : ""}" data-act="mu1stella" data-i="${i}" aria-pressed="${on}" aria-label="${on ? t("Togli dai preferiti", "Remove from favourites") : t("Aggiungi ai preferiti", "Add to favourites")}: ${esc(pulisci(c.title))}">${on ? "★" : "☆"}${testo ? " " + (on ? t("Nei preferiti", "In favourites") : t("Preferiti", "Favourite")) : ""}</button>`; };
const doveP = p => p.k === "cassa" ? nm(p.cassa) : p.k === "ma" ? "Music Assistant" : "";
function cardPreferiti() {
  const P = preferiti(), mod = UI.edit && isAdmin();
  if (!P.length) return mod ? card("⭐ " + t("Preferiti", "Favourites"), empty(t("Tocca ☆ su una playlist o una radio (in «Sfoglia» o nella ricerca di Music Assistant) per averla qui, per tutta la casa.", "Tap ☆ on a playlist or a station (in «Browse» or in the Music Assistant search) to keep it here, for the whole home.")), { cls: "span3 mu1fv" }) : "";
  return card("⭐ " + t("Preferiti", "Favourites"), `<div class="mu1fs" ${mod ? `data-tr="mupref"` : ""}>${P.map((p, i) => { const u = p.img ? copertina(p.img) : null, ic = p.classe === "radio" ? "📻" : "📃";
    return `<div class="mu1f" data-tri="${esc(chiaveP(p))}"><button class="mu1fb" data-act="mu1pref" data-i="${i}"><span class="mu1ti sm"><span>${ic}</span>${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span>
      <span class="tx"><b>${esc(p.titolo)}</b><small>${[p.classe === "radio" ? "Radio" : "Playlist", doveP(p)].filter(Boolean).map(esc).join(" · ")}</small></span></button>
      ${mod ? `<button class="mu1fx" data-act="mu1prefx" data-i="${i}" aria-label="${t("Togli", "Remove")}: ${esc(p.titolo)}">✕</button>` : ""}</div>`; }).join("")}</div>`, { cls: "span3 mu1fv" });
}
/* preferiti: in ✏️ Modifica si trascinano per cambiarne l'ordine (vale per tutta la casa) */
TRASCINA.mupref = { nome: k => preferiti().find(p => chiaveP(p) === k)?.titolo || "",
  salva: ({ ids }) => cambia(l => { const L = (Array.isArray(l.muPreferiti) ? l.muPreferiti : []).filter(x => x && x.id && x.k), pos = k => { const i = ids.indexOf(chiaveP(k)); return i < 0 ? 1e6 : i; };
    l.muPreferiti = L.map((x, i) => [x, pos(x), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(a => a[0]); }) };
/** suona un preferito dove ascolti; se lì non si può, dove si può (e «Dove ascolti» lo segue) */
function suonaPref(p) {
  const chi = dove();
  if (p.k === "ma") return suonaMA({ uri: p.id, media_type: p.tipo, name: p.titolo });
  if (p.k === "cassa") {
    if (!S[p.cassa]) { toast(t("Non trovo la cassa di questo preferito.", "I can't find this favourite's speaker."), true); return; }
    return svc("media_player", "play_media", { media_content_id: p.id, media_content_type: p.tipo || "music" }, { entity_id: p.cassa })
      .then(() => { toast("▶ " + p.titolo + " · " + nm(p.cassa)); if (chi !== p.cassa) { sSet("mu_dove", p.cassa); render(true); } }).catch(() => {});
  }
  if (chi !== "qui" && ha(chi, F.PLAY_MEDIA) && !isAlexa(chi)) {
    if (p.espandi) return suonaSu(chi, { media_content_id: p.id, media_content_type: p.tipo, title: p.titolo, can_expand: true, can_play: true });
    return perCassa(chi, p.id, p.tipo).then(d => svc("media_player", "play_media", d, { entity_id: chi })).then(() => toast("▶ " + p.titolo + " · " + nm(chi))).catch(() => {});
  }
  sblocca();
  if (chi !== "qui") { sSet("mu_dove", "qui"); toast("📱 " + p.titolo + " · " + t("questo dispositivo", "this device")); }
  if (p.espandi) suonaCartella({ media_content_id: p.id, title: p.titolo, thumbnail: p.img, can_play: true, media_content_type: p.tipo });
  else suonaQui([{ id: p.id, titolo: p.titolo, sotto: p.sotto || "", img: p.img, tipo: p.tipo }], 0);
}

/* ================= scheda oggetto (oggetti.js): la cassa disegnata dentro il volume da trascinare,
   i preferiti come dischi, le casse di casa stanza per stanza (quali suonano insieme: «unisci», «stacca») e «suona qui» ================= */
const GRUPPO = 524288;   // MediaPlayerEntityFeature.GROUPING: media_player.join / unjoin
/** le casse come oggetti: tutti i lettori che non sono TV (le TV sono l'oggetto «tv» di pages/media.js) */
const casseOgg = () => ents("media_player", id => !isTV(id)).sort((a, b) => nm(a).localeCompare(nm(b)));
/** chiave dell'oggetto di un lettore: la cassa o la TV */
const chiaveOgg = id => (isTV(id) ? "tv:" : "cassa:") + id;
/** chi suona insieme a questa cassa (lei compresa, la prima è quella che guida il gruppo) */
const membri = id => { const g = attr(id, "group_members"); return Array.isArray(g) && g.length > 1 && g.includes(id) ? g.filter(x => S[x]) : [id]; };
const conAltri = id => membri(id).filter(x => x !== id);
const unibili = (a, b) => a !== b && ha(a, GRUPPO) && ha(b, GRUPPO) && piattaforma(a) === piattaforma(b) && ok(b);
/** da dove può arrivare la musica per «Suona qui»: questo dispositivo (se suona) o una cassa che suona */
const sorgenteVerso = id => ["qui", ...casse().filter(suona)].find(da => da !== id && (da !== "qui" || QUI.stato === "play") && puoSpostare(da, id)) || null;
const kCassa = id => !ok(id) ? "na" : !acceso(id) ? "off" : suona(id) ? "play" : S[id].state === "paused" ? "pausa" : "on";
const disegnoCassaDi = (id, m) => `<span class="apv1 og1v og2cv ${m}">${disegnoCassa(kCassa(id), { vol: attr(id, "volume_level"), muta: !!attr(id, "is_volume_muted"), piccolo: !["xl", "md2"].includes(m) })}</span>`;
/* il colore della copertina, altrimenti il viola della musica */
const VIOLA = { d: "#c58bff", l: "#8a3fd1" };
const coloreCassa = id => (acceso(id) && coloreDi(copertina(attr(id, "entity_picture")))) || VIOLA;
/** «, insieme alla cucina e allo studio» (stanze diverse dalla mia) oppure «, insieme a Nest Mini» (i nomi) */
function insiemeA(id, L) {
  const A = L.map(areaOf), mia = areaOf(id), perStanza = A.every(a => a && AREAS[a] && a !== mia) && new Set(A).size === A.length;
  return perStanza ? t(", insieme ", ", together with ") + esc(elencoParole(A.map(a => allArticolo(AREAS[a].name))))
    : t(", insieme a ", ", together with ") + esc(elencoParole(L.map(nm)));
}
/* la cassa parla (al femminile) */
function fraseCassa(id) {
  if (!ok(id)) return t(`${em("Non ti sento")}: controlla che sia accesa e collegata.`, `${em("I can't hear you")}: check it's powered and connected.`);
  const a = S[id].attributes, st = S[id].state, tit = a.media_title, art = a.media_artist || a.media_album_name || "", ins = conAltri(id);
  if (!acceso(id)) return t(`Sono ${em("spenta")}.`, `I'm ${em("off")}.`) + (ha(id, F.ON) ? " " + t("Tocca e mi accendo.", "Tap and I'll turn on.") : "");
  if (st === "playing") return (tit ? t(`Suono ${em("«" + tit + "»")}`, `I'm playing ${em("«" + tit + "»")}`) + (art ? t(" di ", " by ") + esc(art) : "") : t(`Sto ${em("suonando")}`, `I'm ${em("playing")}`))
    + (ins.length ? insiemeA(id, ins) : "") + (a.is_volume_muted ? t(`, ma sono ${em("muta")}`, `, but I'm ${em("muted")}`) : "") + ".";
  if (st === "paused") return (tit ? t(`${em("In pausa")} su «${esc(tit)}»`, `${em("Paused")} on «${esc(tit)}»`) : t(`Sono ${em("in pausa")}`, `I'm ${em("paused")}`)) + t(". Riprendo quando vuoi.", ". I'll carry on whenever you like.");
  return t(`Sono ${em("accesa")} e in silenzio`, `I'm ${em("on")} and quiet`) + (ins.length ? insiemeA(id, ins) : "") + t(". Scegli cosa suonare.", ". Pick something to play.");
}
function sempliceCassa(id) {
  if (!ok(id)) return t("Non raggiungibile", "Unavailable");
  const a = S[id].attributes, st = S[id].state;
  return [STATO()[st] || st, ["playing", "paused"].includes(st) ? [a.media_title, a.media_artist].filter(Boolean).join(" – ") : "", conAltri(id).length ? "👥 " + membri(id).length : "", a.is_volume_muted ? t("muta", "muted") : ""].filter(Boolean).join(" · ");
}
/** il disegno al centro della scheda, con i gesti (tocco e tocco lungo) */
function cassaGesto(id) {
  const g = gestiCassa(id), fa = !!(g.tocco || g.lungo);
  return `<div class="og1g ${fa ? "ges" : ""}" ${fa ? `data-og="cassa:${esc(id)}" role="button" tabindex="0" aria-label="${esc(g.aiuto || nm(id))}"` : ""}>${disegnoCassaDi(id, "md2")}${g.lungo ? `<svg class="og1r" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect x="1" y="1" width="98" height="98" rx="7" pathLength="100"/></svg>` : ""}</div>`;
}
function gestiCassa(id) {
  if (!ok(id)) return {};
  const on = acceso(id), st = S[id].state, E = { entity_id: id };
  const tocco = !on ? (ha(id, F.ON) ? () => svc("media_player", "turn_on", {}, E).then(() => toast("⏻ " + nm(id))).catch(() => {}) : null)
    : (ha(id, F.PAUSE) || ha(id, F.PLAY)) && ["playing", "paused"].includes(st) ? () => svc("media_player", "media_play_pause", {}, E).catch(() => {}) : null;
  const lungo = on && ha(id, F.MUTE) ? () => { const m = !attr(id, "is_volume_muted"); svc("media_player", "volume_mute", { is_volume_muted: m }, E).then(() => toast((m ? "🔇 " : "🔊 ") + nm(id))).catch(() => {}); } : null;
  const P = [tocco ? (on ? t("tocca la cassa per fermare o far ripartire la musica", "tap the speaker to pause or resume the music") : t("tocca la cassa per accenderla", "tap the speaker to turn it on")) : "",
    lungo ? t("tienila premuta per il muto", "press and hold to mute") : "", on && ha(id, F.VOL) ? t("trascina il cerchio per il volume", "drag the ring for the volume") : ""].filter(Boolean).join(" · ");
  return { tocco, lungo, aiuto: P ? P[0].toUpperCase() + P.slice(1) : "" };
}
/** i preferiti che questa cassa può suonare, come dischi (la copertina vera, altrimenti il disco disegnato) */
function prefCassa(id) {
  if (!ok(id)) return "";
  const P = preferiti().map((p, i) => ({ p, i })).filter(({ p }) => p.k === "ma" ? isMA(id) : p.k === "cassa" ? p.cassa === id : ha(id, F.PLAY_MEDIA) && !isAlexa(id));
  if (!P.length) return "";
  const ora = suona(id) ? String(attr(id, "media_content_id") || "") : "";
  return `<div class="fl1">⭐ ${t("Preferiti", "Favourites")}</div><div class="og2fv">${P.map(({ p, i }) => { const u = p.img ? copertina(p.img) : null, gira = !!ora && ora === p.id;
    return `<button class="og2ds ${gira ? "on" : ""}" data-act="ogMuPref" data-id="${esc(id)}" data-i="${i}" aria-label="▶ ${esc(p.titolo)}"><span class="og2dv">${disco(gira)}${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<i class="og2dh" aria-hidden="true"></i></span><small>${esc(p.titolo)}</small></button>`; }).join("")}</div>`;
}
function suonaPrefSu(p, id) {
  if (p.k === "ma") return svc("music_assistant", "play_media", { media_id: p.id, media_type: p.tipo }, { entity_id: id }).then(() => { toast("▶ " + p.titolo + " · " + nm(id)); uncache("maq:" + id); }).catch(() => {});
  const a = p.k === "cassa" ? p.cassa : id;
  if (p.espandi && p.k === "ms") return suonaSu(a, { media_content_id: p.id, media_content_type: p.tipo, title: p.titolo, can_expand: true, can_play: true });
  return perCassa(a, p.id, p.tipo).then(d => svc("media_player", "play_media", d, { entity_id: a })).then(() => toast("▶ " + p.titolo + " · " + nm(a))).catch(() => {});
}
/** le casse di casa, stanza per stanza: quelle che suonano con questa sono unite; con un tocco si uniscono o si staccano */
function stanzeCasse(id) {
  const L = casseOgg(); if (L.length < 2) return "";
  const g = {}; L.forEach(x => (g[AREAS[areaOf(x)] ? areaOf(x) : "_"] = g[AREAS[areaOf(x)] ? areaOf(x) : "_"] || []).push(x));
  const ord = [...areasSorted(true).filter(a => g[a]), ...(g._ ? ["_"] : [])], M = membri(id);
  const sotto = x => !ok(x) ? t("non raggiungibile", "unavailable") : suona(x) ? "▶ " + (attr(x, "media_title") || STATO().playing) : STATO()[S[x].state] || S[x].state;
  const tessera = x => { const me = x === id, ins = !me && M.includes(x), un = unibili(id, x) || (ins && ha(x, GRUPPO));
    return `<div class="og2sp ${me ? "me" : ""} ${ins ? "ins" : ""} ${suona(x) ? "play" : ""}">
      <button class="og2sb" ${me ? `aria-current="true"` : `data-act="ogApri" data-k="cassa:${esc(x)}"`}>${disegnoCassaDi(x, "xs3")}<span class="tx"><b>${esc(nm(x))}</b><small>${esc(sotto(x))}</small></span></button>
      ${me ? `<span class="og2lk me">${t("Questa", "This one")}</span>` : un ? `<button class="og2lk ${ins ? "on" : ""}" data-act="${ins ? "ogMuStacca" : "ogMuAggiungi"}" data-id="${esc(ins ? x : id)}" data-v="${esc(x)}" aria-pressed="${ins}">${ins ? "🔗 " + t("Insieme", "Together") : "＋ " + t("Unisci", "Join")}</button>` : ""}</div>`; };
  return `<div class="fl1">🏠 ${t("Le casse di casa", "Speakers at home")}</div><div class="og2st">${ord.map(a => `<div class="og2sr"><small>${esc(a === "_" ? t("Senza stanza", "No room") : AREAS[a].name)}</small><div class="og2sl">${g[a].map(tessera).join("")}</div></div>`).join("")}</div>
    ${L.some(x => x !== id && unibili(id, x)) ? `<p class="small muted og2nt">${t("Si uniscono le casse dello stesso sistema (per esempio Sonos con Sonos): suonano la stessa musica, insieme.", "Speakers of the same system can be joined (for example Sonos with Sonos): they play the same music, together.")}</p>` : ""}`;
}
registra("cassa", {
  nome: () => t("Casse", "Speakers"), icona: "🔊", ordine: 60, pagina: "musica", soloVivo: true,
  elenco: casseOgg, esiste: id => !!S[id] && id.startsWith("media_player.") && !isTV(id),
  titolo: id => nm(id), luogo: id => AREAS[areaOf(id)]?.name || "",
  stato: id => { const k = kCassa(id); return { na: "na", off: "off", play: "run", pausa: "warn" }[k] || "ok"; },
  frase: fraseCassa, semplice: sempliceCassa, colore: coloreCassa,
  disegno: disegnoCassaDi,
  centro: id => {
    if (!ha(id, F.VOL) || !ok(id)) return "";
    const a = S[id].attributes, on = acceso(id);
    return quadrante("cassa:" + id, { min: 0, max: 100, step: 1, tasto: 5, u: "%", v: a.volume_level != null ? Math.round(+a.volume_level * 100) : undefined, colore: "var(--oc)",
      off: !on, spentoTxt: t("Spenta", "Off"), dentro: cassaGesto(id), nomi: { 1: "Volume" }, sotto: !on ? "" : a.is_volume_muted ? "🔇 " + t("muta", "muted") : t("volume", "volume") });
  },
  imposta: (id, v) => svc("media_player", "volume_set", { volume_level: Math.round(v) / 100 }, { entity_id: id }).catch(() => {}),
  comandi: id => {
    const off = !ok(id), on = acceso(id), st = S[id]?.state, B = [], b = (act, ic, txt, pri, x = {}) => ({ act, id, ic, txt, pri, off, ...x });
    if (!on) { if (ha(id, F.ON)) B.push(b("muPower", "⏻", t("Accendi", "Turn on"), true)); }
    else if ((ha(id, F.PAUSE) || ha(id, F.PLAY)) && ["playing", "paused"].includes(st)) B.push(b("muPlay", st === "playing" ? "⏸" : "▶", st === "playing" ? t("Pausa", "Pause") : t("Riprendi", "Resume"), true));
    const da = !suona(id) && !off && sorgenteVerso(id);
    if (da) B.push(b("ogMuQui", "⇢", t("Suona qui", "Play here"), !B.some(x => x.pri), { v: da }));
    if (on && ha(id, F.NEXT) && ["playing", "paused"].includes(st)) B.push(b("muNext", "⏭", t("Avanti", "Next")));
    if (conAltri(id).length && ha(id, GRUPPO)) B.push(b("ogMuStacca", "⛓", t("Stacca", "Unlink"), false, { v: id }));
    else { const g = casseOgg().find(x => suona(x) && unibili(id, x)); if (g && !suona(id)) B.push(b("ogMuUnisci", "🔗", t("Unisciti a ", "Join ") + nm(g), false, { v: g })); }
    return B.slice(0, 4);
  },
  dati: id => { if (!ok(id)) return []; const a = S[id].attributes, on = acceso(id), ins = conAltri(id);
    return [on && ha(id, F.VOL) ? ["🔊", Math.round((+a.volume_level || 0) * 100) + "%" + (a.is_volume_muted ? " · " + t("muta", "muted") : "")] : null,
      on && a.source ? ["🎚️", esc(a.source)] : null, ins.length ? ["👥", esc(t("con ", "with ") + elencoParole(ins.map(nm)))] : null,
      MARCHE[piattaforma(id)] ? ["🏷️", esc(MARCHE[piattaforma(id)])] : null]; },
  extra: id => prefCassa(id) + stanzeCasse(id),
  gesti: gestiCassa,   // con il volume il disegno con i gesti sta dentro il cerchio (cassaGesto)
  altro: id => { if (casse().includes(id) && !tolta(id)) sSet("mu_dove", id); if (UI.page === "musica") render(true); else go("musica"); },
});
Object.assign(ACT, {
  ogMuQui: el => { const da = el.dataset.v, a = el.dataset.id; if (da === "qui") sblocca(); sposta(da, a); },
  ogMuUnisci: el => { const id = el.dataset.id, g = el.dataset.v; svc("media_player", "join", { group_members: [id] }, { entity_id: membri(g)[0] }).then(() => toast("🔗 " + nm(id) + " · " + nm(g))).catch(() => {}); },
  ogMuAggiungi: el => { const id = el.dataset.id, x = el.dataset.v; svc("media_player", "join", { group_members: [x] }, { entity_id: membri(id)[0] }).then(() => toast("🔗 " + nm(x) + " · " + nm(id))).catch(() => {}); },
  ogMuStacca: el => { const x = el.dataset.v; svc("media_player", "unjoin", {}, { entity_id: x }).then(() => toast("⛓ " + nm(x) + t(": da sola", ": on its own"))).catch(() => {}); },
  ogMuPref: el => { const p = preferiti()[+el.dataset.i]; if (p) suonaPrefSu(p, el.dataset.id); },
});

/* ================= pagina ================= */
function cardCassa(id) {
  const nota = !puoSfogliare(id) && !isAlexa(id) ? `<div class="small muted" style="margin-top:10px">${t("Da questa cassa non si può scegliere la musica dalla plancia: usa la sua app, poi la comandi da qui.", "This speaker doesn't let the dashboard choose the music: use its app, then control it from here.")}</div>` : "";
  /* senza «Sfoglia» la scheda è larga: il lettore e «Chiedi ad Alexa» stanno affiancati */
  return card((isGruppo(id) ? "👥 " : tipo(id) + " ") + esc(nm(id)), `<div class="${puoSfogliare(id) ? "" : "mu1two"}">${lettore(id)}${isAlexa(id) ? chiediAlexa(id) : ""}</div>${isMA(id) ? codaMA(id) : ""}${nota}`, { cls: "mu1p", right: isAlexa(id) && VISTE.alexaPagina?.() ? `<a data-act="go" data-id="alexa">🗣️ Alexa ›</a>` : "" });
}
function pagina() {
  const chi = dove(), L = tutti(), g = {};
  L.forEach(id => (g[AREAS[areaOf(id)] ? areaOf(id) : "_"] = g[AREAS[areaOf(id)] ? areaOf(id) : "_"] || []).push(id));
  const ord = [...areasSorted().filter(a => g[a]), ...(g._ ? ["_"] : [])].filter(a => UI.edit || g[a].some(id => !suona(id)));
  const play = L.filter(suona).filter(id => id !== chi);
  const destra = (haMA() ? cardMA() : "") + (puoSfogliare(chi) ? cardSfoglia(chi) : "");
  return `<div class="g g3">
    ${cardRadio()}
    ${scelta()}
    ${cardPreferiti()}
    <div class="span3 mu1g ${destra ? "" : "solo"}">${chi === "qui" ? card("📱 " + t("Questo dispositivo", "This device"), lettoreQui(), { cls: "mu1p" }) : cardCassa(chi)}${destra ? `<div class="mu1dx">${destra}</div>` : ""}</div>
    ${play.length ? card("🎶 " + t("In riproduzione", "Now playing"), `<div class="mpg2">${play.map(id => lettore(id)).join("")}</div>`, { cls: "span3" }) : ""}
    ${ord.map(a => card(esc(a === "_" ? t("Senza stanza", "No room") : AREAS[a].name), `<div class="stack">${g[a].filter(id => !suona(id)).map(id => item(id, lettore(id))).join("") || `<div class="small muted">${t("Sta suonando qui sopra.", "Playing above.")}</div>`}${addBtn(["media_player"], { area: a === "_" ? "" : a })}</div>`)).join("")}
    ${!L.length && UI.edit ? card("🎵 " + titolo(), empty(t("Nessun lettore multimediale.", "No media player.")) + addBtn(["media_player"], { big: true }), { cls: "span3" }) : ""}
  </div>`;
}
/** scheda Home: solo quello che suona adesso (anche su questo dispositivo) */
export function musicaCard() {
  const P = tutti().filter(suona), q = brano() && QUI.stato !== "fine", N = inHome();
  if (!P.length && !q) return "";
  return card("🎶 " + t("In riproduzione", "Now playing"), `<div class="stack">${q ? rigaQui(false) : ""}${P.slice(0, q ? N - 1 : N).map(id => lettore(id, true)).join("")}</div>`, { link: [t("Musica", "Music"), "musica"] });
}
/* la pagina serve se ci sono lettori oppure musica da ascoltare su questo dispositivo (file in «media», radio…) */
const fonti = () => cached("mu:fonti", 30 * 60000, async () => {
  const r = await ws({ type: "media_source/browse_media" });
  const L = (r.children || (r.can_expand ? [] : [r])).filter(ascoltabile);
  for (const c of L) {
    if (!/^media-source:\/\/media_source\b/.test(c.media_content_id || "")) return true;   // radio e altre fonti: c'è sempre qualcosa
    const x = await ws({ type: "media_source/browse_media", media_content_id: c.media_content_id }).catch(() => null);
    if ((x?.children || []).some(ascoltabile)) return true;
  }
  return false;
}) === true;

Object.assign(ACT, {
  muPlay: el => svc("media_player", "media_play_pause", {}, { entity_id: el.dataset.id }),
  muPrev: el => svc("media_player", "media_previous_track", {}, { entity_id: el.dataset.id }),
  muNext: el => svc("media_player", "media_next_track", {}, { entity_id: el.dataset.id }),
  muPower: el => svc("media_player", acceso(el.dataset.id) ? "turn_off" : "turn_on", {}, { entity_id: el.dataset.id }),
  muMute: el => svc("media_player", "volume_mute", { is_volume_muted: !attr(el.dataset.id, "is_volume_muted") }, { entity_id: el.dataset.id }),
  muShuffle: el => svc("media_player", "shuffle_set", { shuffle: !attr(el.dataset.id, "shuffle") }, { entity_id: el.dataset.id }),
  muRepeat: el => { const r = attr(el.dataset.id, "repeat"); svc("media_player", "repeat_set", { repeat: r === "off" ? "all" : r === "all" ? "one" : "off" }, { entity_id: el.dataset.id }); },
  /* dove ascolti */
  mu1dove: el => { sSet("mu_dove", el.dataset.id); render(true); },
  mu1cfg: () => openSheet(cfgMusica),
  mu1cfgC: el => { const id = el.dataset.id, via = !tolta(id); salvaM(m => { const L = new Set(m.noDove || []); if (via) L.add(id); else L.delete(id); m.noDove = [...L]; }, (via ? "🙈 " : "👁 ") + nm(id)); },
  /* il consiglio si spegne anche con «🙈 Non mi interessa» della riga (LAYOUT.aggiungi.via): riaccendendolo qui tolgo tutte e due */
  mu1cfgMA: () => { const via = !MC().noMA && !(LAYOUT.aggiungi?.via || []).includes("altro:musicaMA");
    cambia(l => { l.musica = { ...(l.musica || {}) }; if (via) l.musica.noMA = true; else { delete l.musica.noMA; if (l.aggiungi?.via) { l.aggiungi = { ...l.aggiungi, via: l.aggiungi.via.filter(k => k !== "altro:musicaMA") }; if (!l.aggiungi.via.length) delete l.aggiungi.via; } }
      if (!Object.keys(l.musica).length) delete l.musica; }); },
  /* sfoglia */
  mu1apri: el => { const c = VISTI[+el.dataset.i]; if (!c) return; BR.pila.push({ id: c.media_content_id, type: c.media_content_type, title: pulisci(c.title) }); BR.quanti = 120; render(true); },
  mu1cr: el => { BR.pila.length = +el.dataset.i; BR.quanti = 120; render(true); },
  mu1altri: () => { BR.quanti += 120; render(true); },
  mu1riprova: () => { uncache("mub:"); render(true); },
  mu1su: el => {
    const chi = dove(), i = +el.dataset.i, c = i < 0 ? NODO : VISTI[i]; if (!c) return;
    if (chi !== "qui") return suonaSu(chi, c);
    sblocca();
    if (i < 0) { suonaQui([voce(NODO, null)], 0); return; }
    if (c.can_expand) { suonaCartella(c); return; }
    const L = VISTI.filter(x => x.can_play && !x.can_expand);
    suonaQui(L.map(x => voce(x, NODO)), L.indexOf(c));
  },
  mu1tutto: el => {
    const chi = dove(), L = VISTI.filter(x => x.can_play && !x.can_expand);
    if (el.dataset.v) for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    if (chi !== "qui") return suonaListaSu(chi, L, NODO?.title ? pulisci(NODO.title) : "");
    sblocca();
    suonaQui(L.map(x => voce(x, NODO)), 0);
  },
  /* lettore della plancia */
  mu1play: () => { sblocca(); playPausa(); },
  mu1prev: () => { sblocca(); avanti(-1); },
  mu1next: () => { sblocca(); avanti(1); },
  mu1stop: () => ferma(),
  mu1coda: el => { sblocca(); QUI.i = +el.dataset.i; apri(); },
  mu1vai: () => { sSet("mu_dove", "qui"); go("musica"); },
  /* preferiti */
  mu1stella: el => { const i = +el.dataset.i, c = i < 0 ? NODO : VISTI[i]; if (c) cambiaPref(prefDaSfoglia(dove(), c)); },
  mu1pref: el => { const p = preferiti()[+el.dataset.i]; if (p) suonaPref(p); },
  mu1prefx: el => { const p = preferiti()[+el.dataset.i]; if (p) cambiaPref(p); },
  /* sposta su… */
  mu1sp: el => { DA = el.dataset.id; openSheet(foglioSposta); },
  mu1spv: el => { const da = DA, a = el.dataset.id; closeSheet(); if (da === "qui" || a === "qui") sblocca(); sposta(da, a); },
  /* Music Assistant */
  ma1cerca: () => { MAS.q = document.getElementById("ma1q")?.value || MAS.q; cercaMA(); },
  ma1tipo: el => { MAS.tipo = el.dataset.v; MAS.q = document.getElementById("ma1q")?.value || MAS.q; if (MAS.q.trim()) cercaMA(); else render(true); },
  ma1su: el => { const x = MAS.voci[+el.dataset.i]; if (x) suonaMA(x); },
  ma1menu: el => { MENU = +el.dataset.i; openSheet(foglioMA); },
  ma1fai: el => { const x = MAS.voci[MENU], v = el.dataset.v; closeSheet(); if (x) suonaMA(x, v === "radio" ? { radio: true } : v === "play" ? {} : { enqueue: v }); },
  ma1pref: () => { const p = prefDaMA(MAS.voci[MENU]); closeSheet(); cambiaPref(p); },
  /* Alexa */
  mu1axs: el => { sSet("mu_alexa", el.dataset.v); render(true); setTimeout(() => document.getElementById("mu1axq")?.focus(), 50); },
  mu1ax: el => {
    const id = el.dataset.id, q = (document.getElementById("mu1axq")?.value || "").trim(), s = servizio();
    if (!q) { document.getElementById("mu1axq")?.focus(); return; }
    svc("media_player", "play_media", { media_content_id: q, media_content_type: s }, { entity_id: id })
      .then(() => { toast("🗣️ " + q + " · " + nm(id)); const i = document.getElementById("mu1axq"); if (i) i.value = ""; }).catch(() => {});
  },
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "mu1axq") { e.preventDefault(); document.querySelector('[data-act="mu1ax"]')?.click(); } });
/* volume della plancia: segue il dito mentre si trascina */
document.addEventListener("input", e => { if (e.target.matches?.("[data-mu1in]")) { AU.volume = +e.target.value / 100; const em = e.target.nextElementSibling; if (em) em.textContent = e.target.value; } });
/* ricerca di Music Assistant: il testo resta mentre la pagina si ridisegna; Invio cerca */
document.addEventListener("input", e => { if (e.target.id === "ma1q") MAS.q = e.target.value; });
document.addEventListener("submit", e => { if (e.target.matches?.("[data-ma1f]")) { e.preventDefault(); MAS.q = document.getElementById("ma1q")?.value || ""; cercaMA(); } });
CHG.mu1cfgH = el => { const n = +el.value; salvaM(m => { if (n === 3) delete m.inHome; else m.inHome = n; }, "🏠 " + t("In Home: ", "On Home: ") + n); };
CHG.ma1cassa = el => { const v = el.value; if (v !== "qui") sSet("mu_ma", v); if (el.dataset.dove) sSet("mu_dove", v); render(true); };
CHG.mu1vol = el => { AU.volume = +el.value / 100; sSet("mu_vol", el.value); render(); };
CHG.mu1seek = el => { if (!inDiretta() && isFinite(AU.duration)) AU.currentTime = +el.value; };
CHG.muVol = el => svc("media_player", "volume_set", { volume_level: +el.value / 100 }, { entity_id: el.dataset.id });
CHG.muSrc = el => svc("media_player", "select_source", { source: el.value }, { entity_id: el.dataset.id });
CHG.muSound = el => svc("media_player", "select_sound_mode", { sound_mode: el.value }, { entity_id: el.dataset.id });

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Cosa suona in casa, con copertine, volume e «Sposta su…», e la musica da ascoltare su questo dispositivo.", "What's playing at home, with covers, volume and «Move to…», and music to play on this device."),
  serve: t("Una cassa o un lettore in Home Assistant (Sonos, Google Cast, Music Assistant…), oppure musica e radio nei Media.", "A speaker or player in Home Assistant (Sonos, Google Cast, Music Assistant…), or music and radio in Media."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps.")], link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]] };
page("musica", { richiede: RICHIEDE, title: t("Musica e TV", "Music and TV"), short: t("Musica", "Music"), icon: "🎵", order: 33, editable: true,
  show: () => tutti().length > 0 || !!brano() || fonti(), badge: () => tutti().some(suona) || QUI.stato === "play", render: pagina });
/* ✨ Music Assistant (0.8.14): «Cosa puoi aggiungere» e la riga sotto «Dove ascolti» (spegnibile anche in ⚙️) */
funzione("musicaMA", { pagina: "musica", paginaNome: () => titolo(), icona: "🎶", ord: 33.1, integ: ["music_assistant"],
  titolo: () => t("Cerca e ascolta con Music Assistant", "Search and play with Music Assistant"),
  cosa: () => t("Cerca e ascolta Spotify, Apple Music, radio e la tua musica su tutte le casse, con la coda e «Sposta su…».", "Search and play Spotify, Apple Music, radio and your music on every speaker, with the queue and «Move to…»."),
  testo: () => t("🎶 Per cercare e ascoltare da Spotify, Apple Music, radio… su tutte le casse.", "🎶 To search and listen from Spotify, Apple Music, radio… on every speaker."),
  manca: () => !MC().noMA && (() => { try { return PAGES.musica.show(); } catch { return false; } })() });
/* con la pagina Media le TV sono là: il titolo diventa «Musica» */
const titolo = () => tvInMedia() ? t("Musica", "Music") : t("Musica e TV", "Music and TV");
Object.defineProperty(PAGES.musica, "title", { get: titolo, configurable: true });
