/* Media: TV, decoder, Apple TV, Chromecast, Fire TV, console e telecomandi (remote.*).
   Per ogni schermo: la scheda con accensione, sorgente, volume e quello che è in onda; il telecomando virtuale
   (croce, OK, indietro, home, menu, volume, canali, numeri a scomparsa) con i comandi giusti per l'integrazione
   e i soli tasti che funzionano (con ✏️ un tasto si ridefinisce con un comando tuo); le app di streaming
   con un logo di testo e i colori disegnati per 'Nduja. In Home la scheda «Media» per la TV accesa.
   Le TV escono dalla pagina Musica (vedi tvInMedia in core.js).
   0.8.51: una TV sola anche se arriva da più integrazioni (schermi.js), ➕ app aggiunte dall'utente e aperte davvero con ADB quando c'è,
   nomi delle app leggibili (mai il pacchetto Android), «Acceso» solo quando è vero.
   Scelte della casa (solo amministratori, con ✏️): mdAgg { schermo: [{ p: pacchetto o id, n: nome tuo }] } (le app aggiunte, in ordine),
   mdAdb, mdUnite, mdSep, mdPrinc (schermi.js), mdTasti { schermo: { tasto: comando } }, mdTv { media_player: true|false } (TV o cassa,
   solo quando è diverso dal riconoscimento automatico), mdApp { schermo: [nomi delle app tolte] },
   mdCanali { schermo: [{ n: numero, nome, tu: "sat" | "ter" | "cavo" | "", id: channelId di LG }] } (0.8.47, #52: i canali preferiti). */
import { S, REG, DEVICES, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, t, esc, nm, ok, attr, ents, areaOf, AREAS, card, empty, page, svc, sGet, sSet,
  toast, render, go, isAdmin, openSheet, closeSheet, idsDi, idsDispositivo, isTV, tvAuto, excluded, remotoDi, lettoreDi, myHA, ws } from "../core.js";
import { item, addBtn, cambia, scegli, mostra } from "../edit.js";
import { fermo, fuoriTv, lasciatiFuori, gruppoTv, principale, collegati, tvUniche, separati, sceltaDi, scriviScelta, proposteUnione, coppia, somigliaAdb } from "../schermi.js";
import { funzione, rigaFunzione, bloccoInteg } from "../integrazioni.js";
import { registra, tocca, schedeGrandi, apriOggetto, paginaVisibile, em, coloreDi, tintaDi } from "../oggetti.js";

const F = { PAUSE: 1, VOL: 4, MUTE: 8, PREV: 16, NEXT: 32, ON: 128, OFF: 256, PLAY_MEDIA: 512, VSTEP: 1024, SOURCE: 2048, PLAY: 16384 };
const ha = (id, f) => !!id && ((attr(id, "supported_features") || 0) & f) === f;
/* in piedi: raggiungibile e non spento; acceso: anche «idle» conta, ma non per Cast, Jellyfin, Alexa e Music Assistant (0.8.51, schermi.js) */
const inPiedi = id => !!id && ok(id) && !["off", "standby", "unavailable", "unknown"].includes(S[id].state);
const acceso = id => inPiedi(id) && !fermo(id);
const vibra = () => { try { navigator.vibrate?.(8); } catch {} };

/* ================= schermi e telecomandi ================= */
/* i lettori di Jellyfin abbinati a una TV (pagina Film e TV, 0.8.16) non sono uno schermo in più: sono l'app Jellyfin di quella TV */
const jfTutti = () => ents("media_player", id => isTV(id) && REG[id]?.platform === "jellyfin");
/** un lettore Jellyfin che è già l'app di una TV (o il suo doppione spento, rimasto da una vecchia installazione), se non l'hai separato */
const jfDentro = id => { if (LAYOUT.mdTv?.[id] === true) return false;   // l'hai rimesso tu con ＋
  const jp = VISTE.jfAbbinato?.(id) ? id : !ok(id) ? jfTutti().find(x => x !== id && VISTE.jfAbbinato?.(x) && nm(x).trim().toLowerCase() === nm(id).trim().toLowerCase()) : null;
  return !!jp && !tvUniche().some(tv => VISTE.jfDi?.(tv) === jp && separati(tv, id)); };
/** gli schermi: una voce per TV (0.8.51), più i lettori di Jellyfin che non sono di nessuna TV */
const schermi = () => [...tvUniche(), ...jfTutti().filter(id => !fuoriTv(id) && !jfDentro(id))].sort((a, b) => nm(a).localeCompare(nm(b)));
/** gli altri lettori della stessa TV: quelli uniti, l'app Jellyfin abbinata e il lettore ADB confermato (anche se nascosto) */
const legati = k => { if (!k?.startsWith("media_player.") || principale(k) !== k) return [];
  const j = VISTE.jfDi?.(k), a = sceltaDi("mdAdb", k); return [...new Set([...collegati(k), ...(j && !separati(k, j) && (!fuoriTv(j) || Object.values(LAYOUT.jfTv || {}).includes(j)) ? [j] : []), ...(a && a !== "none" && S[a] ? [a] : [])])].filter(x => x !== k); };
/** telecomandi senza un lettore (Harmony, Broadlink…) */
const remotiSoli = () => ents("remote", id => !lettoreDi(id)).sort((a, b) => nm(a).localeCompare(nm(b)));
const chiavi = () => [...schermi(), ...remotiSoli()];
/** lettori che riconoscevo come TV ma l'amministratore ha detto «è una cassa» (LAYOUT.mdTv[id] = false): stanno in Musica */
const casse = () => Object.keys(LAYOUT.mdTv || {}).filter(id => LAYOUT.mdTv[id] === false && S[id]).sort((a, b) => nm(a).localeCompare(nm(b)));
/** TV sì o no: salvo solo quando è diverso dal riconoscimento automatico (chi non tocca niente non ha la chiave) */
function tvSi(id, si) {
  const auto = tvAuto(id) && !(si && lasciatiFuori().includes(id));   // un browser lasciato fuori da solo: rimetterlo va scritto
  cambia(l => { const T = { ...(l.mdTv || {}) }; if (si === auto) delete T[id]; else T[id] = si;
    if (!si) legati(id).forEach(x => { T[x] = false; });   // «È una cassa»: vale per tutte le voci di quell'apparecchio
    if (Object.keys(T).length) l.mdTv = T; else delete l.mdTv;
    if (si && excluded(id)) mostra(l, id); }, (si ? "📺 " : "🔊 ") + nm(id) + (si ? t(" · in Media", " · in Media") : t(" · in Musica", " · in Music")));
}
function scelto() {
  const K = chiavi(), m = sGet("md_tv"), v = m ? principale(m) : m;
  return K.includes(v) ? v : K.find(acceso) || K[0] || null;
}
/** contesto di uno schermo: il lettore, il suo telecomando e l'integrazione */
function ctx(k) {
  const mp = k?.startsWith("media_player.") ? k : null, d = REG[mp]?.device;
  /* con più integrazioni sullo stesso dispositivo: il telecomando della stessa integrazione del lettore */
  const rm = mp ? (d && idsDispositivo(d).find(x => x.startsWith("remote.") && REG[x]?.platform === REG[mp].platform)) || remotoDi(mp) : k;
  return { k, mp, rm, plat: REG[mp]?.platform || REG[rm]?.platform || "" };
}
const MARCHE = { samsungtv: "Samsung", webostv: "LG webOS", braviatv: "Sony Bravia", philips_js: "Philips", androidtv_remote: "Android / Google TV", androidtv: "Fire TV · Android (ADB)",
  apple_tv: "Apple TV", cast: "Google Cast", roku: "Roku", vizio: "Vizio", panasonic_viera: "Panasonic", ps4: "PlayStation", xbox: "Xbox", harmony: "Harmony", broadlink: "Broadlink", firetv: "Fire TV" };
function icona(k) {
  if (k.startsWith("remote.")) return "🎛️";
  const s = k + " " + nm(k) + " " + (DEVICES[REG[k]?.device]?.model || "");
  return /xbox|playstation|\bps[45]\b|nintendo|console/i.test(s) || ["ps4", "xbox"].includes(REG[k]?.platform) ? "🎮"
    : attr(k, "device_class") === "receiver" ? "🎚️" : /decoder|sky|tim\s*box|\bbox\b/i.test(s) ? "📡" : "📺";
}

/* ================= tasti: i comandi delle integrazioni principali ================= */
/* via: "remote" (remote.send_command), "webos" (webostv.button), "adb" (remote o androidtv.adb_command) */
const P = {
  samsungtv: { via: "remote", k: { su: "KEY_UP", giu: "KEY_DOWN", sx: "KEY_LEFT", dx: "KEY_RIGHT", ok: "KEY_ENTER", indietro: "KEY_RETURN", home: "KEY_HOME", menu: "KEY_MENU",
    volsu: "KEY_VOLUP", volgiu: "KEY_VOLDOWN", muto: "KEY_MUTE", chsu: "KEY_CHUP", chgiu: "KEY_CHDOWN", power: "KEY_POWER" }, num: n => "KEY_" + n },
  androidtv_remote: { via: "remote", k: { su: "DPAD_UP", giu: "DPAD_DOWN", sx: "DPAD_LEFT", dx: "DPAD_RIGHT", ok: "DPAD_CENTER", indietro: "BACK", home: "HOME", menu: "MENU",
    volsu: "VOLUME_UP", volgiu: "VOLUME_DOWN", muto: "MUTE", chsu: "CHANNEL_UP", chgiu: "CHANNEL_DOWN", power: "POWER" }, num: n => String(n) },
  /* Apple TV: «menu» del telecomando torna indietro, «top_menu» apre il menu principale dell'app */
  apple_tv: { via: "remote", k: { su: "up", giu: "down", sx: "left", dx: "right", ok: "select", indietro: "menu", home: "home", menu: "top_menu", volsu: "volume_up", volgiu: "volume_down" } },
  webostv: { via: "webos", k: { su: "UP", giu: "DOWN", sx: "LEFT", dx: "RIGHT", ok: "ENTER", indietro: "BACK", home: "HOME", menu: "MENU",
    volsu: "VOLUMEUP", volgiu: "VOLUMEDOWN", muto: "MUTE", chsu: "CHANNELUP", chgiu: "CHANNELDOWN" }, num: n => String(n) },
  braviatv: { via: "remote", k: { su: "Up", giu: "Down", sx: "Left", dx: "Right", ok: "Confirm", indietro: "Return", home: "Home", menu: "ActionMenu" }, num: n => "Num" + n },
  philips_js: { via: "remote", k: { su: "CursorUp", giu: "CursorDown", sx: "CursorLeft", dx: "CursorRight", ok: "Confirm", indietro: "Back", home: "Home", menu: "Options",
    volsu: "VolumeUp", volgiu: "VolumeDown", muto: "Mute", chsu: "ChannelStepUp", chgiu: "ChannelStepDown", power: "Standby" }, num: n => "Digit" + n },
  /* Fire TV e Android con ADB (integrazione Android Debug Bridge) */
  androidtv: { via: "adb", k: { su: "UP", giu: "DOWN", sx: "LEFT", dx: "RIGHT", ok: "CENTER", indietro: "BACK", home: "HOME", menu: "MENU",
    volsu: "VOLUME_UP", volgiu: "VOLUME_DOWN", muto: "MUTE", power: "POWER" } },
};
P.firetv = P.androidtv;
const NOMI = () => ({ su: t("Su", "Up"), giu: t("Giù", "Down"), sx: t("Sinistra", "Left"), dx: t("Destra", "Right"), ok: "OK", indietro: t("Indietro", "Back"), home: "Home", menu: "Menu",
  volsu: t("Volume +", "Volume +"), volgiu: t("Volume −", "Volume −"), muto: t("Muto", "Mute"), chsu: t("Canale +", "Channel +"), chgiu: t("Canale −", "Channel −"), power: t("Accensione", "Power"),
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ["n" + n, String(n)])) });
/** il comando di partenza di un tasto per questo schermo (null se l'integrazione non lo ha) */
function base(c, k) {
  const p = P[c.plat]; if (!p) return null;
  if (/^n\d$/.test(k)) return p.num ? p.num(+k.slice(1)) : null;
  return p.k[k] || null;
}
/** come arriva un comando allo schermo: "remote", "webos", "adb" oppure null */
function canale(c, cmd) {
  if (/^script\./.test(cmd || "")) return "script";
  const v = P[c.plat]?.via;
  if (v === "webos" || (!v && c.plat === "webostv")) return c.mp ? "webos" : null;
  if (v === "adb" || c.plat === "androidtv") return c.rm ? "remote" : c.mp ? "adb" : null;
  return c.rm ? "remote" : null;
}
function invia(c, cmd) {
  vibra();
  const via = canale(c, cmd);
  if (via === "script") return svc("script", "turn_on", {}, { entity_id: cmd.trim() });
  if (via === "remote") return svc("remote", "send_command", { command: cmd }, { entity_id: c.rm });
  if (via === "webos") return svc("webostv", "button", { button: cmd }, { entity_id: c.mp });
  if (via === "adb") return svc("androidtv", "adb_command", { command: cmd }, { entity_id: c.mp });
  toast(t("Questo schermo non ha un telecomando in Home Assistant.", "This screen has no remote in Home Assistant."), true);
}
/** il comando scelto in ✏️; da un lettore collegato vale solo se è uno script (gli altri comandi sono di un'altra integrazione) */
const proprio = (c, k) => { const m = String(LAYOUT.mdTasti?.[c.k]?.[k] || "").trim(); if (m || !c.mp) return m;
  return collegati(c.k).map(x => String(LAYOUT.mdTasti?.[x]?.[k] || "").trim()).find(x => /^script\./.test(x)) || ""; };
/** cosa fa un tasto: una funzione, oppure null se su questo schermo non funziona (dove basta, uso media_player) */
function azione(c, k) {
  const mio = proprio(c, k); if (mio && canale(c, mio)) return () => invia(c, mio);
  const mp = c.mp;
  if ((k === "volsu" || k === "volgiu") && mp) {
    if (ha(mp, F.VSTEP)) return () => { vibra(); svc("media_player", k === "volsu" ? "volume_up" : "volume_down", {}, { entity_id: mp }); };
    if (ha(mp, F.VOL)) return () => { vibra(); const v = Math.min(1, Math.max(0, (+attr(mp, "volume_level") || 0) + (k === "volsu" ? .05 : -.05))); svc("media_player", "volume_set", { volume_level: Math.round(v * 100) / 100 }, { entity_id: mp }); };
  }
  if (k === "muto" && ha(mp, F.MUTE)) return () => { vibra(); svc("media_player", "volume_mute", { is_volume_muted: !attr(mp, "is_volume_muted") }, { entity_id: mp }); };
  if (k === "power") {
    if (mp && (ha(mp, F.ON) || ha(mp, F.OFF))) return () => { vibra(); svc("media_player", acceso(mp) ? "turn_off" : "turn_on", {}, { entity_id: mp }); };
    if (!mp && c.rm) return () => { vibra(); svc("remote", S[c.rm]?.state === "on" ? "turn_off" : "turn_on", {}, { entity_id: c.rm }); };
  }
  const b = base(c, k);
  return b && canale(c, b) ? () => invia(c, b) : null;
}

/* ================= app di streaming: logo di testo e colori disegnati per 'Nduja (niente loghi ufficiali) ================= */
/* pkg: il pacchetto dell'app per Android TV (solo quelli verificati: documentazione di Home Assistant, libreria androidtv, Play Store); r: riconosce il nome o l'id dell'app; w: la scritta; a1/a2: sfondo; fg: colore della scritta; st: stile della scritta; link: per Android/Google TV */
const APP = [
  { r: /netflix/i, n: "Netflix", w: "NETFLIX", a1: "#c4161c", a2: "#4a0508", fg: "#fff", st: "caps", link: "netflix://", pkg: "com.netflix.ninja" },
  { r: /prime\s*video|com\.amazon\.firebat|amazon\s*(prime\s*)?video|amazonvideo|primevideo/i, n: "Prime Video", w: "prime video", a1: "#1aa3d6", a2: "#0b2a46", fg: "#fff", st: "low", link: "https://app.primevideo.com", pkg: "com.amazon.amazonvideo.livingroom" },
  { r: /disney/i, n: "Disney+", w: "Disney+", a1: "#1f4fc4", a2: "#0a1640", fg: "#fff", st: "it", link: "https://www.disneyplus.com", pkg: "com.disney.disneyplus" },
  { r: /youtube\s*music|youtube\.tvmusic/i, n: "YouTube Music", w: "▶ music", a1: "#e8333a", a2: "#2a0607", fg: "#fff", st: "low", pkg: "com.google.android.youtube.tvmusic" },
  { r: /youtube\s*kids|youtube\.tvkids/i, n: "YouTube Kids", w: "▶ kids", a1: "#ff5a4f", a2: "#b81d14", fg: "#fff", st: "low", pkg: "com.google.android.youtube.tvkids" },
  { r: /youtube/i, n: "YouTube", w: "▶ YouTube", a1: "#e8333a", a2: "#5c0b0b", fg: "#fff", st: "", link: "https://www.youtube.com", pkg: "com.google.android.youtube.tv" },
  { r: /rai\s*play|^it\.rainet/i, n: "RaiPlay", w: "RaiPlay", a1: "#1866c9", a2: "#071f45", fg: "#fff", st: "", pkg: "it.rainet.androidtv" },
  { r: /mediaset|infinity/i, n: "Mediaset Infinity", w: "infinity", a1: "#6a2bd8", a2: "#150a3d", fg: "#fff", st: "low", pkg: "it.mediaset.infinitytv" },
  { r: /dazn/i, n: "DAZN", w: "DAZN", a1: "#262626", a2: "#050505", fg: "#f4ff4a", st: "caps", pkg: "com.dazn" },
  { r: /spotify/i, n: "Spotify", w: "spotify", a1: "#25c460", a2: "#0b3d1d", fg: "#fff", st: "low", pkg: "com.spotify.tv.android" },
  { r: /apple\s*tv|com\.apple\.tv|com\.apple\.atve/i, n: "Apple TV", w: "tv+", a1: "#3a3a3c", a2: "#0c0c0d", fg: "#fff", st: "low" },
  { r: /apple\s*music/i, n: "Apple Music", w: "♪ music", a1: "#fb4a62", a2: "#7a0f22", fg: "#fff", st: "low" },
  { r: /amazon\s*music/i, n: "Amazon Music", w: "music", a1: "#3fd8de", a2: "#123b52", fg: "#fff", st: "low" },
  { r: /^now(\s*tv)?$|nowtv/i, n: "NOW", w: "NOW", a1: "#14b8a6", a2: "#063b36", fg: "#fff", st: "caps", pkg: "com.nowtv.it" },
  { r: /sky\s*go|^sky$/i, n: "Sky Go", w: "sky go", a1: "#2c7be5", a2: "#5b21b6", fg: "#fff", st: "low" },
  { r: /paramount|^com\.cbs\.ott$/i, n: "Paramount+", w: "Paramount+", a1: "#1764e8", a2: "#08214f", fg: "#fff", st: "" },
  { r: /tim\s*vision/i, n: "TIMVISION", w: "TIMVISION", a1: "#1a4fb5", a2: "#0a1f4d", fg: "#fff", st: "caps" },
  { r: /discovery/i, n: "discovery+", w: "discovery+", a1: "#2f7fe0", a2: "#0d2550", fg: "#fff", st: "low" },
  { r: /pluto/i, n: "Pluto TV", w: "pluto tv", a1: "#262626", a2: "#000", fg: "#fff36b", st: "low" },
  { r: /plex/i, n: "Plex", w: "plex", a1: "#3b3b3b", a2: "#111", fg: "#f1b52c", st: "low", link: "plex://", pkg: "com.plexapp.android" },
  { r: /kodi|org\.xbmc/i, n: "Kodi", w: "kodi", a1: "#2aa9d8", a2: "#0b3046", fg: "#fff", st: "low", pkg: "org.xbmc.kodi" },
  { r: /twitch/i, n: "Twitch", w: "twitch", a1: "#8b5cf6", a2: "#2e1065", fg: "#fff", st: "low", link: "twitch://home", pkg: "tv.twitch.android.app" },
  { r: /crunchyroll/i, n: "Crunchyroll", w: "crunchyroll", a1: "#f58a2a", a2: "#7a3304", fg: "#fff", st: "low" },
  { r: /jellyfin/i, n: "Jellyfin", w: "jellyfin", a1: "#8b5cf6", a2: "#0e7490", fg: "#fff", st: "low", pkg: "org.jellyfin.androidtv" },
];
const appDi = s => APP.find(a => a.r.test(String(s || ""))) || null;
/* gli ingressi (HDMI, TV, AV…) non sono app: stanno nel menu «Sorgente» */
const INGRESSO = /^(tv|live\s*tv|dtv|atv|hdmi.*|av\s*\d*|component.*|composite.*|usb.*|antenna|cable|cavo|sat(ellite)?|digitale terrestre|vga|pc|scart|optical|ottico|bluetooth|line.*|input.*|ingresso.*|game|aux|tuner|radio|home dashboard|apps|app|settings|impostazioni|.*input.*|hdmi\d.*)$/i;
/* ---------- nomi leggibili (0.8.51) ----------
   Android TV dice solo il pacchetto dell'app («com.qualcosa.tv»): non si mostra mai. Vale il nome dato dall'utente, poi quello del catalogo,
   poi uno ricavato dal pacchetto; se non viene bene (la schermata Home, il sistema) niente nome: resta «Acceso». */
const PKG_OK = /^[A-Za-z0-9_.]+$/, LINK_OK = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i;
const pacchetto = s => /^[a-z][\w]*(\.\w+)+$/i.test(s) && (/^(com|org|net|it|tv|de|fr|uk|eu|es|nl|io|co|ca|in|me|app|air|deezer|tunein)\./i.test(s) || s.split(".").length > 2);
const NOMI_PKG = { "com.android.vending": "Play Store", "org.videolan.vlc": "VLC", "tv.emby.embyatv": "Emby", "com.vimeo.android.videoapp": "Vimeo", "tunein.player": "TuneIn", "deezer.android.tv": "Deezer",
  "com.valvesoftware.steamlink": "Steam Link", "com.ted.android.tv": "TED", "com.dailymotion.dailymotion": "Dailymotion", "com.google.android.videos": "Google TV", "com.hbo.hbonow": "HBO Max" };
const DI_SISTEMA = /launcher|mediashell|dreamx|backdrop|screensaver|systemui|inputmethod|setupwraith|packageinstaller|\.settings$|^com\.android\.(?!vending)|^android$/i;
const VUOTE = new Set("com org net it tv de fr uk eu es nl io co ca in me app apps air android androidtv atv google mobile main prod production release client player live box leanback stb ott smarttv firetv www inc ltd spa srl".split(" "));
/** un nome dal pacchetto: la prima parte che dice qualcosa («com.qualcosa.tv» → «Qualcosa»); "" se non c'è */
function daPacchetto(p) {
  if (NOMI_PKG[p]) return NOMI_PKG[p];
  if (DI_SISTEMA.test(p)) return "";
  const x = String(p).split(".").find(w => w.length > 2 && !VUOTE.has(w.toLowerCase()) && /[a-z]{3}/i.test(w));
  return x ? (x[0].toUpperCase() + x.slice(1)).replace(/_/g, " ") : "";
}
const aggiunte = k => { const L = sceltaDi("mdAgg", k); return Array.isArray(L) ? L.filter(x => x?.p) : []; };
/** il testo da mostrare per un'app o una sorgente: mai un pacchetto; "" se non ha un nome */
function leggibile(c, v) {
  const s = String(v || "").trim(); if (!s) return "";
  const mia = aggiunte(c.k).find(x => x.p === s); if (mia?.n) return mia.n;
  return pacchetto(s) ? appDi(s)?.n || daPacchetto(s) : s;
}
/** l'app del catalogo aperta adesso, col nome dato dall'utente se l'ha cambiato */
function appMia(c, o) {
  if (!o?.app) return null;
  const mia = aggiunte(c.k).find(x => x.n && o.tutti.includes(x.p.toLowerCase())); return mia ? { ...o.app, n: mia.n } : o.app;
}

/* ---------- le app di uno schermo ---------- */
/** app tolte dall'amministratore per questo schermo (LAYOUT.mdApp[schermo] = [nomi]): quelle che non ha o non usa */
const appNascoste = k => sceltaDi("mdApp", k) || [];
const android = c => c.plat === "androidtv_remote" || c.plat === "androidtv";
/* le TV che aprono un'app dal suo id con play_media (tipo «app») */
const puoAggiungere = c => (c.plat === "androidtv_remote" && !!c.rm) || (c.plat === "androidtv" && !!c.mp) || (["samsungtv", "apple_tv", "roku"].includes(c.plat) && ha(c.mp, F.PLAY_MEDIA));
/** il lettore ADB di questo schermo: lui stesso, o quello confermato in ✏️ (anche se è nascosto in Home Assistant o tolto dalla plancia) */
const adbDi = c => { if (c.plat === "androidtv") return c.mp; const v = c.mp ? sceltaDi("mdAdb", c.k) : null; return v && v !== "none" && S[v] ? v : null; };
/** le app di uno schermo: { nome, app (del catalogo o null), via: "source" | "app" | "activity" | "pkg", v (valore da mandare), agg (aggiunta dall'utente) } */
function apps(c) {
  const mp = c.mp, L = [], visti = new Set();
  const metti = (nome, via, v) => { const a = appDi(nome) || appDi(v), key = (a ? a.n : nome).toLowerCase(); if (visti.has(key)) return; visti.add(key); L.push({ nome: a ? a.n : nome, app: a, via, v }); };
  /* quelle aggiunte con ➕, nell'ordine scelto: prendono il posto della stessa app del catalogo */
  const A = puoAggiungere(c) ? aggiunte(c.k).map(x => { const a = appDi(x.p) || appDi(x.n), nome = x.n || a?.n || daPacchetto(x.p) || x.p; [a?.n, nome].filter(Boolean).forEach(n => visti.add(n.toLowerCase()));
    return { nome, app: a, via: LINK_OK.test(x.p) ? "activity" : android(c) ? "pkg" : "app", v: x.p, agg: true }; }) : [];
  if (mp && ha(mp, F.SOURCE)) (attr(mp, "source_list") || []).filter(s => typeof s === "string" && !INGRESSO.test(s.trim())).forEach(s => { if (!pacchetto(s) || leggibile(c, s)) metti(leggibile(c, s), "source", s); });
  const al = attr(mp, "app_list");
  if (Array.isArray(al)) al.forEach(x => { const n = typeof x === "string" ? x : x?.name || x?.title; if (n) metti(n, "app", typeof x === "string" ? x : x.id || x.app_id || n); });
  else if (al && typeof al === "object") Object.entries(al).forEach(([n, id]) => metti(n, "app", id));
  /* Android/Google TV: non dice quali app ha, ma le apre con un link */
  if (c.plat === "androidtv_remote" && c.rm) APP.filter(a => a.link).forEach(a => metti(a.n, "activity", a.link));
  /* le app del catalogo prima, poi le altre in ordine di nome */
  return [...A, ...L.sort((x, y) => (!!y.app - !!x.app) || (x.app ? APP.indexOf(x.app) - APP.indexOf(y.app) : x.nome.localeCompare(y.nome)))];
}
/** l'app che è aperta adesso */
function appOra(c) {
  const v = [attr(c.mp, "app_name"), attr(c.mp, "app_id"), attr(c.rm, "current_activity"), acceso(c.mp) ? attr(c.mp, "source") : ""].filter(Boolean).map(String);
  return v.length ? { testo: v[0], app: v.map(appDi).find(Boolean) || null, tutti: v.map(x => x.toLowerCase()) } : null;
}
const coloreLibero = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return [`hsl(${h} 55% 42%)`, `hsl(${(h + 40) % 360} 60% 16%)`]; };
function logo(a, nome, cls = "") {
  const [a1, a2] = a ? [a.a1, a.a2] : coloreLibero(nome);
  return `<span class="md1lg ${cls} ${a ? "st-" + (a.st || "n") : "lib"}" style="--a1:${a1};--a2:${a2};--fg:${a ? a.fg : "#fff"}" aria-hidden="true"><b>${esc(a ? a.w : nome)}</b></span>`;
}

/* ---------- aprire davvero un'app (0.8.51) ----------
   Con Android TV Remote il comando per pacchetto non sempre apre l'app (e un link può finire in un'altra): dopo il comando guardo se si è
   aperta e, se no, lo dico. Con un lettore ADB confermato passo da lui (media_player.select_source col pacchetto). */
const attesa = ms => new Promise(r => setTimeout(r, ms));
/** l'ultima app che non si è aperta, per schermo: { schermo: { nome, adb, t } } */
const ESITO = {};
/** l'app x è aperta? "ok", "no", oppure "boh" se lo schermo non dice quale app ha aperto */
async function siApre(c, x, sec) {
  const letti = () => [attr(c.rm, "current_activity"), attr(c.mp, "app_id"), attr(adbDi(c), "app_id")].filter(Boolean).map(String), prima = letti().join("|");
  const p = x.via === "pkg" ? x.v : null;
  for (let i = 0; i < sec * 2; i++) {
    const L = letti();
    if (L.some(v => v === p || (x.app && x.app.r.test(v)))) return "ok";
    if (!p && !x.app && L.length && L.join("|") !== prima) return "boh";   // un link tuo: qualcosa si è aperto, non so dire cosa
    await attesa(500);
  }
  return letti().length ? "no" : "boh";
}
/** apre l'app x sullo schermo c; restituisce "ok", "no" o "boh" (zitto: niente messaggi, li dà chi chiama) */
async function apri(c, x, zitto = false) {
  vibra(); delete ESITO[c.k];
  const detto = () => zitto || toast("▶ " + x.nome + " · " + nm(c.k));
  try {
    if (c.mp && !inPiedi(c.mp) && ha(c.mp, F.ON)) { await svc("media_player", "turn_on", {}, { entity_id: c.mp }); await attesa(1500); }
    if (x.via === "source") { await svc("media_player", "select_source", { source: x.v }, { entity_id: c.mp }); detto(); return "ok"; }
    if (x.via === "app") { await svc("media_player", "play_media", { media_content_type: "app", media_content_id: x.v }, { entity_id: c.mp }); detto(); return "ok"; }
    const adb = adbDi(c), p = x.via === "pkg" ? x.v : x.app?.pkg, link = x.via === "activity" ? x.v : x.app?.link;
    let r = null; detto();
    if (adb && p && PKG_OK.test(p)) {
      for (let i = 0; i < 16 && !ok(adb); i++) await attesa(500);   // la TV appena accesa: ADB ci mette un po' a tornare
      if (ok(adb)) { await svc("media_player", "select_source", { source: p }, { entity_id: adb }); r = await siApre(c, { ...x, via: "pkg", v: p }, 12); }
    }
    if (r !== "ok" && c.plat === "androidtv_remote" && c.rm) {
      await svc("remote", "turn_on", { activity: link || "market://launch?id=" + p }, { entity_id: c.rm }); r = await siApre(c, x, 8);
    }
    if (r !== "ok" && r !== "boh") {
      ESITO[c.k] = { nome: x.nome, adb: !!adb, t: Date.now() };
      if (!zitto) toast(t(`${x.nome} non si è aperta.`, `${x.nome} didn't open.`), true, adb || !isAdmin() ? undefined : [t("Come fare", "How to"), () => openSheet(foglioAdb)]);
      render(true); return "no";
    }
    return r;
  } catch { return "no"; /* svc ha già detto cosa non va */ }
}
/** la riga sotto le app quando l'ultima non si è aperta */
function rigaEsito(c) {
  const e = ESITO[c.k]; if (!e || Date.now() - e.t > 10 * 60e3) return "";
  return `<div class="md1es" role="status"><span>⚠️ <b>${esc(t(`${e.nome} non si è aperta.`, `${e.nome} didn't open.`))}</b> ${e.adb ? t("Controlla che sia installata sulla TV e che la TV sia sbloccata.", "Check that it's installed on the TV and that the TV is unlocked.")
    : t("Su molti decoder il telecomando di Android TV non può aprire le app: con l'integrazione Android Debug Bridge (ADB) si aprono.", "On many boxes the Android TV remote can't open apps: with the Android Debug Bridge (ADB) integration they open.")}</span>
    <div class="row" style="gap:8px">${!e.adb && isAdmin() ? `<button class="btn sm" data-act="mdEsCome">📋 ${t("Come fare", "How to")}</button>` : ""}<button class="btn sm ghost" data-act="mdEsVia" data-id="${esc(c.k)}">${t("Chiudi", "Dismiss")}</button></div></div>`;
}

/** apre un'app sullo schermo k (0.8.16, «Guarda su» di Film e TV): la cerca tra le app e le sorgenti dello schermo (re: il nome),
    altrimenti, se c'è, il pacchetto Android (pacchetto): stessa strada delle app della pagina Media (ADB, poi Android TV Remote).
    Restituisce true se si è aperta (o lo schermo non dice quale app ha aperto), false se no o se non sa come aprirla. */
export async function apriApp(k, re, pacchetto) {
  const c = ctx(principale(k)), x = apps(c).find(a => re.test(a.nome) || re.test(String(a.v)));
  if (x) return await apri(c, x, true) !== "no";
  if (!pacchetto) return false;
  if (puoAggiungere(c) && android(c)) return await apri(c, { nome: appDi(pacchetto)?.n || daPacchetto(pacchetto), app: appDi(pacchetto), via: "pkg", v: pacchetto }, true) !== "no";
  if (c.plat === "firetv" && c.mp) { await svc("androidtv", "adb_command", { command: `monkey -p ${pacchetto} -c android.intent.category.LEANBACK_LAUNCHER 1` }, { entity_id: c.mp }); return true; }
  return false;
}
/** accende lo schermo k (lettore o telecomando): true se ha mandato il comando */
export async function accendi(k) {
  const c = ctx(principale(k));
  if (c.mp && inPiedi(c.mp)) return true;
  if (c.mp && ha(c.mp, F.ON)) { await svc("media_player", "turn_on", {}, { entity_id: c.mp }); return true; }
  if (c.rm) { await svc("remote", "turn_on", {}, { entity_id: c.rm }); return true; }
  return false;
}
export const schermoAcceso = k => inPiedi(principale(k));

/* ================= disegni ================= */
/** il lettore che sa cosa c'è in onda: lo schermo stesso, altrimenti uno collegato (Cast, Jellyfin…) che sta riproducendo la stessa app */
function inRiproduzione(c) {
  const va = id => ["playing", "paused"].includes(S[id]?.state);
  if (va(c.mp) || attr(c.mp, "media_title")) return c.mp;
  const o = appOra(c);
  return legati(c.k).find(id => { if (!va(id) || !attr(id, "media_title")) return false; const a = appLettore(id); return !(o?.app && a && o.app.r !== a.r); }) || c.mp;
}
const appLettore = id => appDi(attr(id, "app_name")) || appDi(attr(id, "app_id")) || (REG[id]?.platform === "jellyfin" ? appDi("jellyfin") : null);
const ora = c => {
  const mp = c.mp; if (!mp || !acceso(mp)) return null;
  const da = inRiproduzione(c), a = S[da].attributes, p = S[mp].attributes, o = appOra(c);
  return { titolo: a.media_title || a.media_series_title || "", sotto: [a.media_series_title && a.media_title ? a.media_series_title : "", a.media_artist || a.media_channel || ""].filter(Boolean).join(" · "),
    app: appMia(c, o) || (da !== mp ? appLettore(da) : null), sorgente: leggibile(c, p.app_name) || leggibile(c, p.source) || "", img: a.entity_picture || p.entity_picture || null, da };
};
/** lo stato in parole: «idle» di Cast, Jellyfin, Alexa e Music Assistant non è «Acceso» (0.8.51) */
const statoDi = id => fermo(id) ? STATO().fermo : STATO()[S[id].state] || S[id].state;
/** lo schermo disegnato: spento (con la lucina), con l'app aperta (i suoi colori) o con l'immagine di quello che è in onda;
    extra: html in più dentro lo schermo (la pausa e l'avanzamento, nella scheda grande) */
function schermo(c, cls = "", extra = "") {
  const o = ora(c), un = c.mp && !ok(c.mp);
  const dentro = !o ? `<i class="md1sb" aria-hidden="true"></i>`
    : o.img ? `<img src="${esc(o.img)}" alt="" loading="lazy" onerror="this.remove()">${o.app ? logo(o.app, o.app.n, "pic") : ""}`
    : o.app ? logo(o.app, o.app.n, "full")
    : `<span class="md1sn"><b>${esc(o.sorgente || nm(c.k))}</b></span>`;
  return `<div class="md1tv ${o ? "on" : ""} ${un ? "un" : ""} ${cls}"><div class="md1sc">${dentro}${extra}<i class="md1gl" aria-hidden="true"></i></div><i class="md1ft" aria-hidden="true"></i></div>`;
}
/** lo schermo di un telecomando senza lettore (Harmony, Broadlink…): l'attività in corso */
function schermoRemoto(c, cls = "") {
  const on = S[c.rm]?.state === "on", att = attr(c.rm, "current_activity");
  return `<div class="md1tv ${on ? "on" : ""} md1rmv ${cls}"><div class="md1sc"><span class="md1sn"><b>🎛️</b><small>${esc(on && att && !/^power\s*off$/i.test(att) && leggibile(c, att) ? leggibile(c, att) : on ? t("Acceso", "On") : t("Spento", "Off"))}</small></span><i class="md1gl" aria-hidden="true"></i></div><i class="md1ft" aria-hidden="true"></i></div>`;
}
const STATO = () => ({ on: t("Acceso", "On"), playing: t("In riproduzione", "Playing"), paused: t("In pausa", "Paused"), idle: t("Acceso", "On"), off: t("Spento", "Off"), standby: "Standby",
  fermo: t("Inattivo", "Idle"), buffering: t("Carica…", "Buffering…"), unavailable: t("Non raggiungibile", "Unavailable"), unknown: "—" });
function cardTV(c) {
  const mp = c.mp, a = S[mp].attributes, on = acceso(mp), o = ora(c), vol = a.volume_level, da = o?.da || mp;   // da: chi sta riproducendo (anche un lettore collegato)
  /* le app hanno i loro pulsanti: nel menu «Sorgente» restano gli ingressi (HDMI, TV…) */
  const tutte = (a.source_list || []).filter(s => typeof s === "string"), ingressi = tutte.filter(s => INGRESSO.test(s.trim()));
  const pl = (v, ic, f, lab) => ha(da, f) ? `<button class="mpc1" data-act="mdMp" data-v="${v}" data-id="${da}" aria-label="${lab}">${ic}</button>` : "";
  const corpo = `${tocca("tv:" + c.k, schermo(c), nm(c.k), "md1tt")}
    <div class="md1in"><div class="row between" style="gap:10px"><div class="md1nm"><b>${esc(nm(mp))}</b><small>${esc([statoDi(mp), AREAS[areaOf(mp)]?.name, MARCHE[c.plat]].filter(Boolean).join(" · "))}</small></div>
      ${ha(mp, F.ON) || ha(mp, F.OFF) || c.rm ? `<button class="md1pw ${on ? "on" : ""}" data-act="mdK" data-k="power" data-id="${c.k}" aria-label="${on ? t("Spegni", "Turn off") : t("Accendi", "Turn on")}" aria-pressed="${on}">⏻</button>` : ""}</div>
      ${o?.titolo ? `<div class="mpn1 md1now"><b>${esc(o.titolo)}</b>${o.sotto || o.sorgente ? `<span>${esc(o.sotto || o.sorgente)}</span>` : ""}</div>` : ""}
      ${on && (ha(da, F.PAUSE) || ha(da, F.PLAY)) && ["playing", "paused"].includes(S[da].state) ? `<div class="mpk1">${pl("media_previous_track", "⏮", F.PREV, t("Precedente", "Previous"))}
        <button class="mpc1 big" data-act="mdMp" data-v="media_play_pause" data-id="${da}" aria-label="${t("Riproduci o pausa", "Play or pause")}">${S[da].state === "playing" ? "⏸" : "▶"}</button>
        ${pl("media_next_track", "⏭", F.NEXT, t("Successivo", "Next"))}</div>` : ""}
      ${on && ha(mp, F.VOL) ? `<div class="mpv1">${ha(mp, F.MUTE) ? `<button data-act="mdK" data-k="muto" data-id="${c.k}" aria-label="${t("Muto", "Mute")}">${a.is_volume_muted ? "🔇" : vol > .5 ? "🔊" : "🔉"}</button>` : "🔉"}<input type="range" min="0" max="100" value="${Math.round((vol || 0) * 100)}" data-chg="mdVol" data-id="${mp}" aria-label="Volume"><em>${Math.round((vol || 0) * 100)}</em></div>` : ""}
      ${on && ha(mp, F.SOURCE) && ingressi.length ? `<label class="fld1"><span>${t("Sorgente", "Source")}</span><select data-chg="mdSrc" data-id="${mp}">${a.source && !ingressi.includes(a.source) ? `<option selected>${esc(a.source)}</option>` : ""}${ingressi.map(s => `<option ${a.source === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>` : ""}
      ${!on && ok(mp) && !ha(mp, F.ON) && !c.rm ? `<div class="small muted">${t("Si accende dal suo telecomando o dalla sua app.", "Turn it on with its own remote or app.")}</div>` : ""}
    </div>`;
  return card("", `<div class="md1tc">${corpo}</div>`, { cls: "md1a1" });
}
/* telecomando senza lettore (Harmony, Broadlink…): accensione e attività */
function cardRemoto(c) {
  const on = S[c.rm]?.state === "on";
  return card("", `<div class="md1tc">${tocca("tv:" + c.k, schermoRemoto(c), nm(c.k), "md1tt")}
    <div class="md1in"><div class="row between" style="gap:10px"><div class="md1nm"><b>${esc(nm(c.rm))}</b><small>${esc([AREAS[areaOf(c.rm)]?.name, MARCHE[c.plat] || t("Telecomando", "Remote")].filter(Boolean).join(" · "))}</small></div>
      <button class="md1pw ${on ? "on" : ""}" data-act="mdK" data-k="power" data-id="${c.k}" aria-label="${on ? t("Spegni", "Turn off") : t("Accendi", "Turn on")}" aria-pressed="${on}">⏻</button></div>
      ${!(attr(c.rm, "activity_list") || []).length && !Object.keys(LAYOUT.mdTasti?.[c.k] || {}).length ? `<div class="small muted">${isAdmin() ? t("Con ✏️ Modifica scegli il comando di ogni tasto del telecomando.", "With ✏️ Edit choose the command of each remote key.") : t("I tasti di questo telecomando non sono ancora stati scelti.", "This remote's keys haven't been set up yet.")}</div>` : ""}</div></div>`, { cls: "md1a1" });
}

/* ---------- telecomando virtuale ---------- */
const MD = { num: false };
function tasto(c, k, ic, cls = "") {
  const f = azione(c, k), mio = !!proprio(c, k), lab = NOMI()[k];
  if (UI.edit && isAdmin()) return `<button class="md1k ${cls} ${f ? "" : "nd"} ${mio ? "mio" : ""}" data-act="mdEd" data-k="${k}" data-id="${c.k}" aria-label="✏️ ${esc(lab)}">${ic}</button>`;
  if (!f) return `<span class="md1k ${cls} vuoto" aria-hidden="true"></span>`;
  return `<button class="md1k ${cls}" data-act="mdK" data-k="${k}" data-id="${c.k}" aria-label="${esc(lab)}" title="${esc(lab)}">${ic}</button>`;
}
const c1 = (c, L) => UI.edit && isAdmin() || L.some(k => azione(c, k));
function cardTelecomando(c) {
  const croce = c1(c, ["su", "giu", "sx", "dx", "ok"]), nav = c1(c, ["indietro", "home", "menu"]);
  const vol = c1(c, ["volsu", "volgiu"]), ch = c1(c, ["chsu", "chgiu"]), muto = c1(c, ["muto"]), num = c1(c, ["n0", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8", "n9"]);
  if (!croce && !nav && !vol && !ch && !muto && !num) return "";
  const freccia = r => `<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${r}deg)"><path d="M7 14.5l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const rocker = (su, giu, nome, a, b) => `<div class="md1rk"><span class="md1rl">${nome}</span>${tasto(c, su, a, "rk")}${tasto(c, giu, b, "rk")}</div>`;
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, ""].map(n => n === "" ? `<span></span>` : tasto(c, "n" + n, String(n), "nu")).join("");
  const corpo = `<div class="md1rc">
    ${UI.edit && isAdmin() ? `<div class="md1eh">✏️ ${t("Tocca un tasto per dargli un comando tuo. Tratteggiati: non hanno ancora un comando.", "Tap a key to give it your own command. Dashed: no command yet.")}</div>` : ""}
    ${croce ? `<div class="md1pad">${tasto(c, "su", freccia(0), "su")}${tasto(c, "sx", freccia(-90), "sx")}${tasto(c, "ok", "OK", "ok")}${tasto(c, "dx", freccia(90), "dx")}${tasto(c, "giu", freccia(180), "giu")}</div>` : ""}
    ${nav ? `<div class="md1nv">${tasto(c, "indietro", "↩", "tn")}${tasto(c, "home", "⌂", "tn")}${tasto(c, "menu", "☰", "tn")}</div>` : ""}
    ${vol || ch || muto ? `<div class="md1rks">${vol ? rocker("volsu", "volgiu", "VOL", "+", "−") : ""}${muto ? `<div class="md1mm">${tasto(c, "muto", attr(c.mp, "is_volume_muted") ? "🔇" : "🔈", "tn")}<small>${t("muto", "mute")}</small></div>` : ""}${ch ? rocker("chsu", "chgiu", "CH", "⌃", "⌄") : ""}</div>` : ""}
    ${num ? `<button class="md1nt ${MD.num ? "on" : ""}" data-act="mdNum" aria-expanded="${MD.num}">123 <span>${MD.num ? "▴" : "▾"}</span></button>
      <div class="md1np ${MD.num ? "open" : ""}" ${MD.num ? "" : "inert"}><div class="md1ng">${nums}</div></div>` : ""}
  </div>`;
  return card("🎛️ " + t("Telecomando", "Remote"), corpo, { cls: "md1a2" });
}
function cardApp(c) {
  const ed = UI.edit && isAdmin(), na = appNascoste(c.k), L = apps(c).filter(x => ed || !na.includes(x.nome)), o = appOra(c), act = attr(c.rm, "activity_list"), cur = attr(c.rm, "current_activity");
  const attivita = Array.isArray(act) && act.length ? act.filter(x => !/^power\s*off$/i.test(x)) : [];
  const agg = ed && puoAggiungere(c) ? `<div class="row" style="gap:10px;align-items:center;flex-wrap:wrap;margin-top:${L.length ? 14 : 0}px"><button class="btn sm" data-act="mdAgEd" data-id="${esc(c.k)}">➕ ${t("Aggiungi app", "Add app")}</button><span class="small muted" style="flex:1;min-width:200px">${t("NOW, RaiPlay, DAZN… o qualsiasi app di questo schermo: dai un nome, metti in ordine, togli.", "NOW, RaiPlay, DAZN… or any app on this screen: name it, reorder it, remove it.")}</span></div>` : "";
  if (!L.length && !attivita.length && !agg) return "";
  APPV[c.k] = L;
  const aperta = x => appAperta(o, x);
  const pezzi = L.map((x, i) => ed ? `<button class="md1ap" data-act="mdAppNa" data-id="${c.k}" data-v="${esc(x.nome)}" aria-pressed="${!na.includes(x.nome)}" ${na.includes(x.nome) ? `style="opacity:.38"` : ""}>${logo(x.app, x.nome)}<small>${na.includes(x.nome) ? "🙈 " : "✓ "}${esc(x.nome)}</small></button>`
    : `<button class="md1ap ${aperta(x) ? "ora" : ""}" data-act="mdApp" data-id="${c.k}" data-i="${i}" aria-label="${t("Apri", "Open")} ${esc(x.nome)}">${logo(x.app, x.nome)}<small>${esc(x.nome)}</small></button>`).join("");
  const att = attivita.map(a => `<button class="md1at ${a === cur ? "ora" : ""}" data-act="mdAtt" data-id="${c.rm}" data-v="${esc(a)}"><span>${a === cur ? "●" : "▶"}</span>${esc(a)}</button>`).join("");
  return card("▶ " + (L.length || agg ? t("App", "Apps") : t("Attività", "Activities")), `${ed && L.length ? `<p class="small muted" style="margin:0 2px 12px">✏️ ${t("Tocca un'app per toglierla da questo schermo (per esempio se non è installata); toccala di nuovo per rimetterla.", "Tap an app to remove it from this screen (for example if it isn't installed); tap it again to bring it back.")}</p>` : ""}${L.length ? `<div class="md1aps">${pezzi}</div>` : ""}${attivita.length ? `${L.length ? `<div class="mu1l">${t("Attività", "Activities")}</div>` : ""}<div class="md1ats">${att}</div>` : ""}${agg}${rigaEsito(c)}
    ${c.plat === "androidtv_remote" && L.some(x => x.via === "activity") && !ed && !adbDi(c) ? `<div class="small muted" style="margin-top:10px">${t("Si aprono se l'app è installata sulla TV.", "They open if the app is installed on the TV.")}${isAdmin() ? t(" Quelle che non hai le togli con ✏️ Modifica.", " Remove the ones you don't have with ✏️ Edit.") : ""}</div>` : ""}`, { cls: "md1a3" });
}
const APPV = {};
/** quell'app è aperta adesso? (o = appOra) */
const appAperta = (o, x) => !!o && o.tutti.some(v => v === String(x.v).toLowerCase() || v === x.nome.toLowerCase() || (x.app && x.app.r.test(v)));

/* ================= canali preferiti (0.8.47, #52) =================
   Pulsanti come le App, ma per i canali: tocchi e la TV va su quel numero. Con LG webOS la lista la legge dalla TV
   (webostv.command tv/getChannelList, con la risposta) e il canale si apre col suo id (tv/openChannel), distinguendo
   satellite, digitale terrestre e cavo; con le altre TV che hanno i tasti dei numeri manda le cifre una dopo l'altra.
   Senza canali scelti la sezione non c'è (in ✏️ Modifica l'amministratore vede «＋ Scegli i canali»). */
const TUNER = () => ({ sat: ["🛰️", t("Satellite", "Satellite")], ter: ["📡", t("Digitale terrestre", "Terrestrial")], cavo: ["🔌", t("Cavo", "Cable")] });
const COL_TU = { sat: ["#5e5ce6", "#1b1450"], ter: ["#30a46c", "#0d3324"], cavo: ["#e8833a", "#40200a"], "": ["#64748b", "#1e2733"] };
const lg = c => c.plat === "webostv" && !!c.mp;
/** questo schermo sa cambiare canale? LG con la lista, oppure i tasti dei numeri (anche quelli scelti a mano in ✏️) */
const canaliOk = c => lg(c) || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].every(n => azione(c, "n" + n));
const canaliDi = k => { const L = sceltaDi("mdCanali", k); return Array.isArray(L) ? L : []; };
/** il tuner di un canale della lista di LG («Satellite», «Terrestrial», «Cable», oppure il tipo «Satellite Digital TV»…) */
const tunerDi = x => { const s = String(x?.channelMode || "") + " " + String(x?.channelType || ""); return /sat/i.test(s) ? "sat" : /cab|cavo/i.test(s) ? "cavo" : /terr|antenna|\bair\b|dvb-?t/i.test(s) ? "ter" : ""; };
const numDi = v => String(v ?? "").trim().replace(/^0+(?=\d)/, "");
const pausa = ms => new Promise(r => setTimeout(r, ms));
const CN = { k: null, liste: {}, q: "", f: "", err: "", carica: false, n: "", tu: "", nome: "" };
/** la lista dei canali della TV LG: [{ id, n, nome, tu, r (radio) }] */
async function listaLG(c) {
  const r = await ws({ type: "call_service", domain: "webostv", service: "command", service_data: { command: "tv/getChannelList", payload: {} }, target: { entity_id: c.mp }, return_response: true });
  const R = r?.response || {}, d = R[c.mp] || R, L = d?.channelList || d?.payload?.channelList || d?.result?.channelList;
  if (!Array.isArray(L)) throw new Error(t("la TV non ha mandato la lista dei canali", "the TV didn't send the channel list"));
  return L.filter(x => x && x.channelId != null && !x.Invisible).map(x => ({ id: String(x.channelId), n: numDi(x.channelNumber), nome: String(x.channelName || "").trim(), tu: tunerDi(x), r: !!(x.Radio || x.radio) }));
}
const trova = (L, x) => L.find(y => y.n === numDi(x.n) && (!x.tu || y.tu === x.tu)) || null;
const lgCmd = (c, command, payload) => ws({ type: "call_service", domain: "webostv", service: "command", service_data: payload ? { command, payload } : { command }, target: { entity_id: c.mp } });
/** va sul canale x dello schermo c (accende lo schermo se è spento) */
async function vaiCanale(c, x) {
  vibra();
  const dove = numDi(x.n) + (x.nome ? " · " + x.nome : "");
  try {
    if (c.mp && !inPiedi(c.mp) && ha(c.mp, F.ON)) { await svc("media_player", "turn_on", {}, { entity_id: c.mp }); await pausa(2500); }
    else if (!c.mp && c.rm && S[c.rm]?.state !== "on") { await svc("remote", "turn_on", {}, { entity_id: c.rm }); await pausa(2500); }
    if (lg(c)) {
      let fatto = false;
      if (x.id) try { await lgCmd(c, "tv/openChannel", { channelId: x.id }); fatto = true; } catch { /* l'id può essere cambiato dopo una risintonizzazione: lo cerco per numero */ }
      if (!fatto && !x.tu && !x.id) { for (const d of numDi(x.n).replace(/\D/g, "")) { await svc("webostv", "button", { button: d }, { entity_id: c.mp }); await pausa(300); } fatto = true; }
      if (!fatto) {
        let y = null;
        try { const L = await listaLG(c); CN.liste[c.k] = L; y = trova(L, x); } catch (e) { console.warn("canali", e); }
        if (y) { await lgCmd(c, "tv/openChannel", { channelId: y.id }); fatto = true; }
        else if (!x.tu) { for (const d of numDi(x.n).replace(/\D/g, "")) { await svc("webostv", "button", { button: d }, { entity_id: c.mp }); await pausa(300); } fatto = true; }
        else { toast(t("Non trovo il canale ", "Can't find channel ") + dove + " (" + TUNER()[x.tu][1] + t(") nella lista della TV.", ") in the TV's list."), true); return; }
      }
    } else {
      const cifre = numDi(x.n).replace(/\D/g, "");
      if (!cifre) return;
      for (const d of cifre) { const f = azione(c, "n" + d); if (!f) { toast(t("Questo schermo non ha i tasti dei numeri.", "This screen has no number keys."), true); return; } await f(); await pausa(350); }
    }
    toast("📺 " + dove + " · " + nm(c.k));
  } catch (e) { if (lg(c) && !e?.codice) toast(t("Canale non cambiato: ", "Channel not changed: ") + (e?.message || e?.code || "webostv"), true); }
}
const CNV = {};
/** il canale x è quello in onda? (LG mette il nome del canale in media_title) */
const inOnda = (c, x) => !!c.mp && acceso(c.mp) && !!x.nome && String(attr(c.mp, "media_title") || "").trim().toLowerCase() === x.nome.toLowerCase();
function tastoCanale(c, x, i, cls = "") {
  const [a1, a2] = COL_TU[x.tu || ""] || COL_TU[""], tu = TUNER()[x.tu];
  return `<button class="md1ap md1cn ${inOnda(c, x) ? "ora" : ""} ${cls}" data-act="mdCn" data-id="${esc(c.k)}" data-i="${i}" aria-label="${t("Canale", "Channel")} ${esc(numDi(x.n))} ${esc(x.nome || "")}${tu ? " · " + tu[1] : ""}">
    <span class="md1lg md1cnl" style="--a1:${a1};--a2:${a2};--fg:#fff" aria-hidden="true"><b>${esc(numDi(x.n))}</b>${tu ? `<i>${tu[0]}</i>` : ""}${x.r ? `<em>📻</em>` : ""}</span><small>${esc(x.nome || t("Canale ", "Channel ") + numDi(x.n))}</small></button>`;
}
function cardCanali(c) {
  const ed = UI.edit && isAdmin(), L = canaliDi(c.k);
  if (!L.length && !(ed && canaliOk(c))) return "";
  CNV[c.k] = L;
  const btn = ed ? `<button class="btn sm" data-act="mdCnEd" data-id="${esc(c.k)}">${L.length ? "✏️ " + t("Scegli i canali", "Choose the channels") : "＋ " + t("Scegli i canali", "Choose the channels")}</button>` : "";
  return card("📡 " + t("Canali", "Channels"), `${L.length ? `<div class="md1aps md1cns">${L.map((x, i) => tastoCanale(c, x, i)).join("")}</div>` : ""}
    ${ed ? `<div class="row" style="gap:10px;align-items:center;flex-wrap:wrap;margin-top:${L.length ? 12 : 0}px">${btn}<span class="small muted" style="flex:1;min-width:200px">${lg(c) ? t("I canali preferiti di questa TV, per tutta la casa: li leggo dalla TV, satellite e digitale terrestre separati.", "This TV's favourite channels, for the whole home: I read them from the TV, satellite and terrestrial kept apart.") : t("I canali preferiti di questo schermo, per tutta la casa: tocchi e mando il numero con i tasti del telecomando.", "This screen's favourite channels, for the whole home: tap and I send the number with the remote's keys.")}</span></div>` : ""}`, { cls: "md1a5" });
}
/** l'App e i Canali nella stessa colonna; senza canali resta tutto come prima */
const conCanali = (a, b) => b ? `<div class="md1a3 md1st">${a}${b}</div>` : a;
const salvaCanali = (k, L, msg) => cambia(l => scriviScelta(l, "mdCanali", k, L && L.length ? L : null), msg);
const chiaveCn = x => numDi(x.n) + "|" + (x.tu || "");
function foglioCanali() {
  const k = CN.k, c = ctx(k), scelti = canaliDi(k), su = new Set(scelti.map(chiaveCn)), LG = lg(c), lista = CN.liste[k], TU = TUNER();
  const tuners = lista ? Object.keys(TU).filter(x => lista.some(y => y.tu === x)) : [];
  const q = CN.q.trim().toLowerCase(), vis = (lista || []).filter(y => (!CN.f || y.tu === CN.f) && (!q || y.nome.toLowerCase().includes(q) || y.n === numDi(q)));
  const riga = y => { const s = su.has(chiaveCn(y)); return `<button class="li md1cnr ${s ? "sel" : ""}" data-act="mdCnT" data-v="${esc(y.id)}" aria-pressed="${s}"><span class="ic">${s ? "★" : "☆"}</span><div class="tx"><b><span class="mono">${esc(y.n)}</span> · ${esc(y.nome || "—")}${y.r ? " 📻" : ""}</b><span>${TU[y.tu] ? TU[y.tu].join(" ") : t("Tuner sconosciuto", "Unknown tuner")}</span></div></button>`; };
  return `<div class="sh-head"><div><h3>📡 ${t("Canali preferiti", "Favourite channels")}</h3><div class="small muted">${esc(nm(k))} · ${t("vale per tutta la casa", "for the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${scelti.length ? `<div class="fl1">⭐ ${t("Scelti", "Chosen")} (${scelti.length}) · ${t("nell'ordine della pagina", "in the page's order")}</div><div class="stack">${scelti.map((x, i) => `<div class="row md1cnx" style="gap:8px;align-items:center">
      <span class="md1cnb" style="--a1:${(COL_TU[x.tu || ""] || COL_TU[""])[0]}">${esc(numDi(x.n))}</span><div style="flex:1;min-width:0"><b>${esc(x.nome || t("Canale ", "Channel ") + numDi(x.n))}</b><div class="small muted">${TU[x.tu] ? TU[x.tu].join(" ") : LG ? t("Qualsiasi tuner", "Any tuner") : t("Con i tasti dei numeri", "With the number keys")}</div></div>
      <button class="btn sm" data-act="mdCnSp" data-i="${i}" data-v="-1" ${i ? "" : "disabled"} aria-label="${t("Su", "Up")}">↑</button><button class="btn sm" data-act="mdCnSp" data-i="${i}" data-v="1" ${i < scelti.length - 1 ? "" : "disabled"} aria-label="${t("Giù", "Down")}">↓</button><button class="btn sm bad" data-act="mdCnVia" data-i="${i}" aria-label="${t("Togli", "Remove")}">✕</button></div>`).join("")}</div>` : `<p class="small muted" style="margin:0 2px 12px;line-height:1.45">${t("Nessun canale scelto: la sezione «Canali» compare nella pagina Media appena ne scegli uno.", "No channel chosen: the «Channels» section shows on the Media page as soon as you pick one.")}</p>`}
    ${LG ? `<div class="fl1">📋 ${t("Dalla TV", "From the TV")}</div>
      ${lista ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="btn sm ${CN.f ? "" : "pri"}" data-act="mdCnF" data-v="" aria-pressed="${!CN.f}">${t("Tutti", "All")} · ${lista.length}</button>${tuners.map(x => `<button class="btn sm ${CN.f === x ? "pri" : ""}" data-act="mdCnF" data-v="${x}" aria-pressed="${CN.f === x}">${TU[x][0]} ${TU[x][1]} · ${lista.filter(y => y.tu === x).length}</button>`).join("")}</div>
        <input id="cn1q" class="inp" type="search" autocomplete="off" placeholder="${t("Cerca per nome o numero", "Search by name or number")}" value="${esc(CN.q)}" style="width:100%;margin-bottom:8px">
        <div class="stack md1cnl2">${vis.slice(0, 150).map(riga).join("") || `<div class="small muted">${t("Nessun canale.", "No channels.")}</div>`}</div>${vis.length > 150 ? `<div class="small muted" style="margin-top:6px">${t("Ne mostro 150: cerca per trovare gli altri.", "Showing 150: search to find the others.")}</div>` : ""}`
      : `<button class="btn pri" data-act="mdCnLeggi" ${CN.carica ? "disabled" : ""}>${CN.carica ? "⏳ " + t("Leggo…", "Reading…") : "📋 " + t("Leggi i canali dalla TV", "Read the channels from the TV")}</button>
        <p class="small muted" style="margin-top:8px">${t("La TV deve essere accesa. Poi tocchi le stelle dei canali che vuoi.", "The TV must be on. Then tap the stars of the channels you want.")}</p>`}
      ${CN.err ? `<p class="small" style="color:var(--red);margin-top:8px">⚠️ ${esc(CN.err)}</p>` : ""}` : ""}
    <div class="fl1">✍️ ${LG ? t("Oppure a mano", "Or by hand") : t("Aggiungi un canale", "Add a channel")}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end">
      <label class="fld1" style="width:96px"><span>${t("Numero", "Number")}</span><input id="cn1n" type="text" inputmode="numeric" autocomplete="off" value="${esc(CN.n)}" placeholder="501"></label>
      ${LG ? `<label class="fld1" style="min-width:160px"><span>Tuner</span><select id="cn1t">${[["", t("Qualsiasi", "Any")], ...Object.entries(TU).map(([x, v]) => [x, v.join(" ")])].map(([x, v]) => `<option value="${x}" ${CN.tu === x ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>` : ""}
      <label class="fld1" style="flex:1;min-width:140px"><span>${t("Nome (se vuoi)", "Name (optional)")}</span><input id="cn1m" type="text" autocomplete="off" value="${esc(CN.nome)}" placeholder="${t("Telegiornale", "News")}"></label>
      <button class="btn" data-act="mdCnAgg">＋ ${t("Aggiungi", "Add")}</button></div>
    <p class="small muted" style="margin-top:8px">${LG ? t("Con «Qualsiasi» premo i numeri come col telecomando; con un tuner cerco il canale nella lista della TV.", "With «Any» I press the numbers like the remote; with a tuner I look the channel up in the TV's list.") : t("Mando le cifre con i tasti dei numeri del telecomando (quelli della scheda 🎛️, anche se li hai cambiati in ✏️).", "I send the digits with the remote's number keys (the ones on the 🎛️ card, even if you changed them in ✏️).")}</p>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn pri" data-act="sheetClose">✓ ${t("Fatto", "Done")}</button></div>`;
}
document.addEventListener("input", e => { if (e.target.id === "cn1q") { CN.q = e.target.value; render(); }
  else if (e.target.id === "cn1n") CN.n = e.target.value; else if (e.target.id === "cn1m") CN.nome = e.target.value; });
document.addEventListener("change", e => { if (e.target.id === "cn1t") CN.tu = e.target.value; });
Object.assign(ACT, {
  mdCn: el => { const k = el.dataset.id, x = (CNV[k] || [])[+el.dataset.i]; if (x) vaiCanale(ctx(k), x); },
  mdCnEd: el => { if (!isAdmin()) return; Object.assign(CN, { k: el.dataset.id, q: "", f: "", err: "", n: "", tu: "", nome: "" }); openSheet(foglioCanali); },
  mdCnLeggi: async () => { const k = CN.k; CN.carica = true; CN.err = ""; render(true);
    try { CN.liste[k] = await listaLG(ctx(k)); if (!CN.liste[k].length) CN.err = t("La TV dice di non avere canali sintonizzati.", "The TV says it has no tuned channels."); }
    catch (e) { CN.err = t("Non riesco a leggere i canali: ", "Can't read the channels: ") + (e?.message || e?.code || "") + ". " + t("Controlla che la TV sia accesa (e Home Assistant aggiornato); puoi sempre aggiungerli a mano qui sotto.", "Check the TV is on (and Home Assistant up to date); you can always add them by hand below."); }
    CN.carica = false; render(true); },
  mdCnF: el => { CN.f = el.dataset.v; render(true); },
  mdCnT: el => { const k = CN.k, y = (CN.liste[k] || []).find(z => z.id === el.dataset.v); if (!y) return;
    const L = [...canaliDi(k)], i = L.findIndex(x => chiaveCn(x) === chiaveCn(y));
    if (i >= 0) L.splice(i, 1); else L.push({ n: y.n, nome: y.nome, tu: y.tu, id: y.id, ...(y.r ? { r: true } : {}) });
    salvaCanali(k, L, (i >= 0 ? "☆ " : "★ ") + y.n + " · " + y.nome); },
  mdCnAgg: () => { const k = CN.k, n = numDi(CN.n), tu = lg(ctx(k)) ? CN.tu : "", nome = CN.nome.trim();
    if (!/^\d[\d-]*$/.test(n)) { toast(t("Scrivi il numero del canale.", "Type the channel number."), true); return; }
    const L = [...canaliDi(k)]; if (L.some(x => chiaveCn(x) === n + "|" + tu)) { toast(t("C'è già.", "Already there."), true); return; }
    const y = tu && CN.liste[k] ? trova(CN.liste[k], { n, tu }) : null;
    L.push({ n, nome: nome || y?.nome || "", tu, ...(y ? { id: y.id } : {}) }); Object.assign(CN, { n: "", nome: "" }); ["cn1n", "cn1m"].forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; });
    salvaCanali(k, L, "★ " + n + (nome ? " · " + nome : "")); },
  mdCnSp: el => { const k = CN.k, L = [...canaliDi(k)], i = +el.dataset.i, j = i + +el.dataset.v; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; salvaCanali(k, L); },
  mdCnVia: el => { const k = CN.k, L = [...canaliDi(k)], [x] = L.splice(+el.dataset.i, 1); if (x) salvaCanali(k, L, "☆ " + numDi(x.n) + (x.nome ? " · " + x.nome : "")); },
});

/* ================= pagina ================= */
function chip(k, sel) {
  const c = ctx(k), on = c.mp ? acceso(c.mp) : S[k]?.state === "on", o = ora(c);
  const sotto = o ? (o.titolo || o.sorgente || o.app?.n || t("Acceso", "On")) : c.mp ? statoDi(k) : on ? t("Acceso", "On") : t("Spento", "Off");
  return `<button class="mu1c md1ch ${sel ? "act" : ""} ${on ? "play" : ""}" data-act="mdSel" data-id="${k}" aria-pressed="${sel}"><span class="ic">${icona(k)}</span><span class="tx"><b>${esc(nm(k))}</b><small>${on ? "● " : ""}${esc(sotto)}</small></span></button>`;
}
function pagina() {
  const K = chiavi(), k = scelto();
  const lista = UI.edit ? card("✏️ " + t("Schermi e telecomandi", "Screens and remotes"), `<div class="stack">${K.map(id => { const riga = item(id, `<div class="li"><span class="ic">${icona(id)}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc([AREAS[areaOf(id)]?.name, MARCHE[ctx(id).plat]].filter(Boolean).join(" · ") || id)}</span></div></div>`);
      /* il pulsante sta fuori dalla riga di item(): in modifica la riga non riceve i tocchi */
      return id.startsWith("media_player.") && isAdmin() ? `<div class="row" style="gap:8px;align-items:center"><div style="flex:1;min-width:0">${riga}</div><button class="btn sm" data-act="mdTv" data-id="${id}" data-v="0" title="${t("Va nella pagina Musica", "Goes to the Music page")}">🔊 ${t("È una cassa", "It's a speaker")}</button></div>${righeLegati(id)}` : riga; }).join("")}
    ${addBtn(["media_player", "remote"], { label: t("Aggiungi TV o telecomando", "Add TV or remote") })}
    ${isAdmin() ? `<button class="add1" data-act="mdTvAdd"><span>＋</span>${t("Una TV che non ho riconosciuto", "A TV I didn't recognise")}</button>` : ""}</div>
    ${isAdmin() ? bloccoUnione(K) : ""}
    ${casse().length ? `<div class="fl1">🔊 ${t("Spostate in Musica (non sono TV)", "Moved to Music (not TVs)")}</div><div class="row" style="gap:8px;flex-wrap:wrap">${casse().map(id => `<button class="btn sm" data-act="mdTv" data-id="${id}" data-v="1">↩︎ ${esc(nm(id))}</button>`).join("")}</div>` : ""}
    <p class="small muted" style="margin:10px 2px 0">${t("Le TV, i decoder e le console le riconosco da solo; le casse stanno nella pagina Musica. Se sbaglio, correggi qui: «È una cassa» la sposta in Musica, «＋ Una TV che non ho riconosciuto» la porta qui. ✕ la toglie da tutta la plancia.", "I recognise TVs, set-top boxes and consoles myself; speakers live on the Music page. If I get it wrong, fix it here: «It's a speaker» moves it to Music, «＋ A TV I didn't recognise» brings it here. ✕ removes it from the whole dashboard.")}</p>`, { cls: "span3" }) : "";
  if (!k) return `<div class="g g3">${card("📺 Media", empty(UI.edit ? t("Premi ＋ per aggiungere una TV o un telecomando.", "Press ＋ to add a TV or a remote.") : t("Nessuna TV: premi ✏️ Modifica in alto per aggiungerne.", "No TV: press ✏️ Edit at the top to add some.")), { cls: "span3" })}${lista}</div>`;
  const c = ctx(k);
  return `<div class="g g3">
    ${K.length > 1 ? card("", `<div class="mu1cs">${K.map(x => chip(x, x === k)).join("")}</div>`, { cls: "span3 md1cc" }) : ""}
    <div class="span3 md1g">${c.mp ? cardTV(c) : cardRemoto(c)}${cardTelecomando(c)}${conCanali(cardApp(c), cardCanali(c))}</div>
    ${lista}
  </div>`;
}

/* ---------- scheda della Home: la TV accesa ---------- */
/* la TV che sta mostrando un film di Jellyfin la mostra già la scheda «In riproduzione» di Film e TV (0.8.16): qui non la ripeto */
const tvHome = () => schermi().filter(id => acceso(id) && ![id, ...collegati(id)].some(x => VISTE.jfCopre?.(x)));
function homeCard() {
  const L = tvHome(); if (!L.length) return "";
  return card("📺 " + t("Media", "Media"), `<div class="stack">${L.slice(0, 3).map(mp => { const c = ctx(mp), o = ora(c), su = azione(c, "volsu"), giu = azione(c, "volgiu");
    return `<div class="md1h">${`<button class="md1hb" ${schedeGrandi() ? `data-act="ogApri" data-k="tv:${esc(mp)}"` : `data-act="mdVai" data-id="${mp}"`}>${schermo(c, "sm")}<span class="tx"><b>${esc(nm(mp))}</b><small>${esc(o?.titolo || o?.sorgente || o?.app?.n || statoDi(mp) || "")}</small></span></button>`}
      ${giu ? `<button class="mpc1" data-act="mdK" data-k="volgiu" data-id="${mp}" aria-label="${t("Volume −", "Volume −")}">−</button>` : ""}${su ? `<button class="mpc1" data-act="mdK" data-k="volsu" data-id="${mp}" aria-label="${t("Volume +", "Volume +")}">+</button>` : ""}
      ${azione(c, "power") ? `<button class="md1pw on sm" data-act="mdK" data-k="power" data-id="${mp}" aria-label="${t("Spegni", "Turn off")}">⏻</button>` : ""}</div>`; }).join("")}</div>`, { link: ["Media", "media"] });
}
HOME_EXTRA.media = { title: () => t("Media", "Media"), render: homeCard, show: () => tvHome().length > 0 };

/* ================= scheda oggetto (oggetti.js): la TV disegnata con quello che è in onda (il colore della copertina sulla parete),
   il telecomando disegnato che pilota quello vero, le app preferite (scelte in ✏️ per tutta la casa: LAYOUT.mdPref { schermo: [nomi] }) ================= */
/** com'è fatto lo schermo, per parlare: la TV e la console al femminile, il decoder, l'amplificatore e il telecomando al maschile */
const femm = k => !["📡", "🎚️", "🎛️"].includes(icona(k));
const oraDi = k => { const c = ctx(k); return c.mp ? ora(c) : null; };
/** il colore di quello che è in onda: la copertina, altrimenti i colori dell'app */
function coloreTv(k) {
  const o = oraDi(k); if (!o) return null;
  return (o.img && coloreDi(o.img)) || (o.app ? tintaDi(o.app.a1) : null);
}
/** a che punto è (0–100), se il lettore lo dice */
function avanzamento(mp) {
  const a = S[mp]?.attributes || {}, d = +a.media_duration, p = +a.media_position; if (!(d > 0) || isNaN(p)) return null;
  const da = S[mp].state === "playing" && a.media_position_updated_at ? (Date.now() - Date.parse(a.media_position_updated_at)) / 1000 : 0;
  return Math.min(100, Math.max(0, (p + Math.max(0, da)) / d * 100));
}
function disegnoTv(k, m) {
  const c = ctx(k);
  if (m !== "xl") return `<span class="og2ts ${m}">${c.mp ? schermo(c, "sm") : schermoRemoto(c, "sm")}</span>`;
  const on = c.mp ? acceso(c.mp) : S[c.rm]?.state === "on", st = S[c.mp]?.state, pr = c.mp && on ? avanzamento(c.mp) : null, col = coloreTv(k);
  const extra = (st === "paused" ? `<span class="og2ps" aria-hidden="true"><i></i><i></i></span>` : "") + (pr != null ? `<i class="og2pr" aria-hidden="true" style="width:${pr.toFixed(1)}%"></i>` : "");
  return `<div class="og2tv ${on ? "on" : ""} ${st === "playing" ? "play" : ""}"${col ? ` style="--tc:${col.d};--tcl:${col.l}"` : ""}><i class="og2gw" aria-hidden="true"></i>${c.mp ? schermo(c, "xl", extra) : schermoRemoto(c, "xl")}</div>`;
}
/* la TV parla */
function fraseTv(k) {
  const c = ctx(k), f = femm(k), acc = f ? t("accesa", "on") : t("acceso", "on"), spe = f ? t("spenta", "off") : t("spento", "off");
  if (!c.mp) {
    if (!ok(c.rm)) return t(`${em("Non ti sento")}: controlla le pile o la rete del telecomando.`, `${em("I can't hear you")}: check the remote's batteries or network.`);
    const att = leggibile(c, attr(c.rm, "current_activity"));
    return S[c.rm].state !== "on" ? t(`È tutto ${em("spento")}.`, `Everything is ${em("off")}.`) : !att ? t(`Sono ${em(acc)}.`, `I'm ${em("on")}.`) : att && !/^power\s*off$/i.test(att) ? t(`Sono su ${em(att)}.`, `I'm on ${em(att)}.`) : t(`È tutto ${em("spento")}.`, `Everything is ${em("off")}.`);
  }
  if (!ok(c.mp)) return t(`${em("Non ti sento")}: controlla la corrente o la rete.`, `${em("I can't hear you")}: check the power or the network.`);
  if (!acceso(c.mp)) return (fermo(c.mp) ? t(`Non sto ${em("mostrando niente")}.`, `I'm not ${em("showing anything")}.`) : t(`Sono ${em(spe)}.`, `I'm ${em(spe)}.`)) + (azione(c, "power") ? " " + t("Tocca e mi accendo.", "Tap and I'll turn on.") : "");
  const o = ora(c), st = S[o.da].state, dove = o.app?.n || o.sorgente || "", su = dove ? t(" su ", " on ") + esc(dove) : "";
  const muto = attr(c.mp, "is_volume_muted") ? " " + t("Sono senza audio.", "I'm muted.") : "";
  if (st === "paused") return (o.titolo ? t(`${em("In pausa")} su «${esc(o.titolo)}»`, `${em("Paused")} on «${esc(o.titolo)}»`) : t(`Sono ${em("in pausa")}`, `I'm ${em("paused")}`) + su) + "." + muto;
  if (o.titolo) return t(`Sto mostrando ${em("«" + o.titolo + "»")}`, `I'm showing ${em("«" + o.titolo + "»")}`) + su + "." + muto;
  if (dove) return t(`Sono ${acc} su ${em(dove)}.`, `I'm on ${em(dove)}.`) + muto;
  return t(`Sono ${em(acc)}.`, `I'm ${em("on")}.`) + muto;
}
function sempliceTv(k) {
  const c = ctx(k);
  if (!c.mp) { const att = leggibile(c, attr(c.rm, "current_activity")); return !ok(c.rm) ? t("Non raggiungibile", "Unavailable") : S[c.rm].state === "on" && !att ? STATO().on : S[c.rm].state === "on" && att && !/^power\s*off$/i.test(att) ? att : STATO().off; }
  if (!ok(c.mp)) return STATO().unavailable;
  if (!acceso(c.mp)) return fermo(c.mp) ? STATO().fermo : STATO().off;
  const o = ora(c), st = S[o.da].state;
  return [st === "paused" ? STATO().paused : "", o.app?.n || o.sorgente || STATO()[st] || st, o.titolo, attr(c.mp, "is_volume_muted") ? t("senza audio", "muted") : ""].filter(Boolean).join(" · ");
}
/** il telecomando disegnato: solo i tasti che su questo schermo funzionano (gli altri restano incisi, spenti) */
function telecomandoDisegnato(c) {
  const fa = L => L.some(x => azione(c, x));
  if (!fa(["su", "giu", "sx", "dx", "ok", "indietro", "home", "menu", "volsu", "volgiu", "chsu", "chgiu", "muto"])) return "";   // solo l'accensione: basta il pulsante qui sopra
  const k = (key, ic, cls) => azione(c, key) ? `<button class="og2k ${cls}" data-act="mdK" data-k="${key}" data-id="${esc(c.k)}" aria-label="${esc(NOMI()[key])}" title="${esc(NOMI()[key])}">${ic}</button>` : `<span class="og2k ${cls} vu" aria-hidden="true"></span>`;
  const fr = r => `<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${r}deg)"><path d="M7 14.5l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const muto = attr(c.mp, "is_volume_muted");
  return `<div class="og2rc" role="group" aria-label="${t("Telecomando", "Remote")}"><i class="og2ir" aria-hidden="true"></i>
    <div class="og2rt">${k("power", "⏻", "pw")}</div>
    ${fa(["su", "giu", "sx", "dx", "ok"]) ? `<div class="og2pad">${k("su", fr(0), "su")}${k("sx", fr(-90), "sx")}${k("ok", "OK", "ok")}${k("dx", fr(90), "dx")}${k("giu", fr(180), "giu")}</div>` : ""}
    ${fa(["indietro", "home", "menu"]) ? `<div class="og2nv">${k("indietro", "↩", "tn")}${k("home", "⌂", "tn")}${k("menu", "☰", "tn")}</div>` : ""}
    ${fa(["volsu", "volgiu", "chsu", "chgiu", "muto"]) ? `<div class="og2rk">${fa(["volsu", "volgiu"]) ? `<div class="og2rr">${k("volsu", "+", "rr")}<small>VOL</small>${k("volgiu", "−", "rr")}</div>` : ""}
      ${fa(["muto"]) ? k("muto", muto ? "🔇" : "🔈", "mt") : ""}${fa(["chsu", "chgiu"]) ? `<div class="og2rr">${k("chsu", "⌃", "rr")}<small>CH</small>${k("chgiu", "⌄", "rr")}</div>` : ""}</div>` : ""}
    <i class="og2lg" aria-hidden="true">🌶️ 'nduja</i></div>`;
}
/** le app preferite: quelle scelte in ✏️ (nell'ordine scelto), altrimenti quelle del catalogo che lo schermo ha (fino a 8) */
function prefTv(k) {
  const na = appNascoste(k), L = apps(ctx(k)).filter(x => !na.includes(x.nome)), P = sceltaDi("mdPref", k);
  if (Array.isArray(P)) return P.map(n => L.find(x => x.nome === n)).filter(Boolean);
  const cat = L.filter(x => x.app || x.agg); return (cat.length ? cat : L).slice(0, 8);
}
function appTv(k) {
  const c = ctx(k), na = appNascoste(k), tutte = apps(c).filter(x => !na.includes(x.nome)), L = prefTv(k), o = c.mp && acceso(c.mp) ? appOra(c) : null, adm = isAdmin();
  const act = attr(c.rm, "activity_list"), cur = attr(c.rm, "current_activity"), att = !c.mp && Array.isArray(act) ? act.filter(x => !/^power\s*off$/i.test(x)) : [];
  if (!tutte.length && !att.length) return "";
  APPV["og:" + k] = L;
  return `<div class="og2ap">${tutte.length ? `<div class="fl1 og2fh"><span>⭐ ${t("App preferite", "Favourite apps")}</span>${adm ? `<button class="btn sm" data-act="ogTvPref" data-id="${esc(k)}" aria-label="${t("Scegli le app preferite", "Choose the favourite apps")}">✏️<span class="og2et"> ${t("Scegli", "Choose")}</span></button>` : ""}</div>
    ${L.length ? `<div class="og2aps">${L.map((x, i) => `<button class="md1ap ${appAperta(o, x) ? "ora" : ""}" data-act="ogTvApp" data-id="${esc(k)}" data-i="${i}" aria-label="${t("Apri", "Open")} ${esc(x.nome)}">${logo(x.app, x.nome)}<small>${esc(x.nome)}</small></button>`).join("")}</div>`
      : `<div class="small muted">${adm ? t("Nessuna app preferita: sceglile con ✏️ Scegli.", "No favourite apps: pick them with ✏️ Choose.") : t("Nessuna app preferita.", "No favourite apps.")}</div>`}` : ""}
    ${att.length ? `<div class="fl1">${t("Attività", "Activities")}</div><div class="md1ats">${att.map(a => `<button class="md1at ${a === cur ? "ora" : ""}" data-act="mdAtt" data-id="${esc(c.rm)}" data-v="${esc(a)}"><span>${a === cur ? "●" : "▶"}</span>${esc(a)}</button>`).join("")}</div>` : ""}</div>`;
}
/* ✏️ le app preferite di uno schermo (per tutta la casa) */
let PK = null;
function foglioPref() {
  const k = PK, na = appNascoste(k), tutte = apps(ctx(k)).filter(x => !na.includes(x.nome)), scelte = prefTv(k).map(x => x.nome), proprie = Array.isArray(sceltaDi("mdPref", k));
  return `<div class="sh-head"><div><h3>⭐ ${t("App preferite", "Favourite apps")}</h3><div class="small muted">${esc(nm(k))} · ${t("vale per tutta la casa", "for the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <p class="small muted" style="margin:0 2px 12px;line-height:1.45">${t("Tocca le app da avere nella scheda grande della TV: compaiono nell'ordine in cui le scegli.", "Tap the apps to keep on the TV's big card: they show in the order you pick them.")}${proprie ? "" : " " + t("Adesso sono automatiche: quelle che conosco, fino a otto.", "Right now they're automatic: the ones I know, up to eight.")}</p>
    <div class="og2aps og2pk">${tutte.map(x => { const i = scelte.indexOf(x.nome); return `<button class="md1ap ${i >= 0 ? "sel" : ""}" data-act="ogTvPrefT" data-v="${esc(x.nome)}" aria-pressed="${i >= 0}">${logo(x.app, x.nome)}${i >= 0 && proprie ? `<i class="og2n">${i + 1}</i>` : ""}<small>${i >= 0 ? "★ " : "☆ "}${esc(x.nome)}</small></button>`; }).join("")}</div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="ogTvPrefOk">✓ ${t("Fatto", "Done")}</button>${proprie ? `<button class="btn" data-act="ogTvPrefAuto">✨ ${t("Automatiche", "Automatic")}</button>` : ""}</div>`;
}
const salvaPref = (k, L, msg) => cambia(l => scriviScelta(l, "mdPref", k, L), msg);
registra("tv", {
  nome: () => t("TV e box", "TVs and boxes"), icona: "📺", ordine: 70, pagina: "media", soloVivo: true,
  elenco: chiavi, esiste: id => chiavi().includes(id) || (id.startsWith("media_player.") && ents("media_player").includes(id) && isTV(id)),   // un doppione unito aperto da un collegamento vecchio si apre lo stesso
  titolo: id => nm(id), luogo: id => AREAS[areaOf(id)]?.name || "",
  stato: id => { const c = ctx(id); if (!c.mp) return !ok(c.rm) ? "na" : S[c.rm].state === "on" ? "run" : "off";
    return !ok(c.mp) ? "na" : !acceso(c.mp) ? "off" : S[c.mp].state === "paused" ? "warn" : "run"; },
  frase: fraseTv, semplice: sempliceTv, colore: coloreTv,
  disegno: disegnoTv,
  comandi: id => { const c = ctx(id), mp = c.mp, on = mp ? acceso(mp) : S[c.rm]?.state === "on", off = !ok(mp || c.rm), B = [];
    if (azione(c, "power")) B.push({ act: "ogTv", id, v: "power", ic: "⏻", txt: on ? t("Spegni", "Turn off") : t("Accendi", "Turn on"), pri: !on, cls: on ? "bad" : "", off });
    if (mp && on && (ha(mp, F.PAUSE) || ha(mp, F.PLAY)) && ["playing", "paused"].includes(S[mp].state))
      B.push({ act: "mdMp", id: mp, v: "media_play_pause", ic: S[mp].state === "playing" ? "⏸" : "▶", txt: S[mp].state === "playing" ? t("Pausa", "Pause") : t("Riprendi", "Resume"), pri: true, off });
    if (on && azione(c, "muto")) B.push({ act: "ogTv", id, v: "muto", ic: attr(mp, "is_volume_muted") ? "🔈" : "🔇", txt: attr(mp, "is_volume_muted") ? t("Audio", "Sound on") : t("Muto", "Mute"), off });
    return B; },
  dati: id => { const c = ctx(id), mp = c.mp, on = mp ? acceso(mp) : false, o = mp ? ora(c) : null, a = S[mp]?.attributes || {};
    return [o && (o.app?.n || o.sorgente) ? ["▶", esc(o.app?.n || o.sorgente)] : null, on && ha(mp, F.VOL) && a.volume_level != null ? ["🔊", Math.round(+a.volume_level * 100) + "%"] : null,
      MARCHE[c.plat] && MARCHE[c.plat] !== (o?.app?.n || o?.sorgente) ? ["🏷️", esc(MARCHE[c.plat])] : null]; },
  extra: id => { const c = ctx(id), r = telecomandoDisegnato(c), a = appTv(id);
    return r || a ? `<div class="og2tvx ${r ? "" : "solo"}">${r}${a}</div>` : ""; },
  gesti: id => { const c = ctx(id), mp = c.mp; if (!ok(mp || c.rm)) return {};
    const on = mp ? acceso(mp) : S[c.rm].state === "on", pw = azione(c, "power"), pp = mp && on && (ha(mp, F.PAUSE) || ha(mp, F.PLAY)) && ["playing", "paused"].includes(S[mp].state);
    const tocco = !on ? pw : pp ? () => svc("media_player", "media_play_pause", {}, { entity_id: mp }).catch(() => {}) : null, lungo = on ? pw : null;
    const P = [tocco ? (on ? t("tocca lo schermo per mettere in pausa o riprendere", "tap the screen to pause or resume") : t("tocca lo schermo per accendere", "tap the screen to turn on")) : "", lungo ? t("tienilo premuto per spegnere", "press and hold to turn off") : ""].filter(Boolean).join(" · ");
    return { tocco, lungo, aiuto: P ? P[0].toUpperCase() + P.slice(1) : "" }; },
  altro: id => { sSet("md_tv", id); if (paginaVisibile("media")) go("media"); },
});
Object.assign(ACT, {
  ogTv: el => { const f = azione(ctx(el.dataset.id), el.dataset.v); if (f) f(); },
  ogTvApp: el => { const k = el.dataset.id, x = (APPV["og:" + k] || [])[+el.dataset.i]; if (x) apri(ctx(k), x); },
  ogTvPref: el => { if (!isAdmin()) return; PK = el.dataset.id; openSheet(foglioPref); },
  ogTvPrefT: el => { const k = PK, n = el.dataset.v, L = prefTv(k).map(x => x.nome), i = L.indexOf(n); if (i >= 0) L.splice(i, 1); else L.push(n);
    salvaPref(k, L, (i >= 0 ? "☆ " : "★ ") + n); },
  ogTvPrefAuto: () => salvaPref(PK, null, "✨ " + t("App preferite automatiche", "Automatic favourite apps")),
  ogTvPrefOk: () => apriOggetto("tv:" + PK),
});

/* ---------- ✏️ ➕ aggiungi app (0.8.51) ---------- */
const AG = { k: null, n: "", p: "", q: "", carica: false, err: "" };
/** le app installate lette con ADB: { lettore ADB: [pacchetti] }. Si leggono solo quando l'amministratore apre il foglio, mai da sole */
const INST = {};
const CMD_APP = "cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER | grep /";
const leggiPkg = s => [...new Set(String(Array.isArray(s) ? s.join("\n") : s || "").split(/\r?\n/).map(r => (r.trim().match(/^([A-Za-z0-9_.]+)\/[\w.$]+$/) || [])[1]).filter(Boolean))];
async function leggiInstallate(adb) {
  if (AG.carica) return;
  AG.carica = true; AG.err = ""; render(true);
  try {
    if (!ok(adb)) throw new Error(t("il lettore ADB non risponde: accendi la TV e riprova", "the ADB player isn't answering: turn the TV on and try again"));
    const prima = attr(adb, "adb_response");
    await svc("androidtv", "adb_command", { command: CMD_APP }, { entity_id: adb });
    for (let i = 0; i < 12 && (attr(adb, "adb_response") === prima || !leggiPkg(attr(adb, "adb_response")).length); i++) await attesa(250);   // la risposta arriva con lo stato; uguale a prima = nessun aggiornamento
    const L = leggiPkg(attr(adb, "adb_response"));
    if (!L.length) throw new Error(t("la TV non ha mandato l'elenco", "the TV didn't send the list"));
    INST[adb] = L.filter(p => !DI_SISTEMA.test(p));
  } catch (e) { AG.err = t("Non riesco a leggere le app: ", "Can't read the apps: ") + (e?.message || e?.code || "") + "."; }
  AG.carica = false; render(true);
}
const lettoriAdb = () => idsDi("media_player").filter(id => REG[id]?.platform === "androidtv").sort((a, b) => nm(a).localeCompare(nm(b)));
/** il lettore ADB che sembra questa TV, se ce n'è uno che spicca */
function propostaAdb(c) {
  if (c.plat !== "androidtv_remote" || !c.mp || sceltaDi("mdAdb", c.k)) return null;
  const L = lettoriAdb(), V = L.map(id => ({ id, ...somigliaAdb(c.k, id, L.length) })).sort((a, b) => b.p - a.p);
  return V[0]?.p >= 4 && (!V[1] || V[1].p < V[0].p) ? V[0] : null;
}
const PERCHE = () => ({ dispositivo: t("stesso dispositivo", "same device"), rete: t("stesso indirizzo di rete", "same network address"), nome: t("stesso nome", "same name"), modello: t("stesso modello", "same model"), stanza: t("stessa stanza", "same room"), app: t("stessa app aperta adesso", "same app open right now") });
/** la parte ADB del foglio: abbinato, proposto, da scegliere o da installare */
function parteAdb(c) {
  if (c.plat !== "androidtv_remote" || !c.mp) return "";
  const L = lettoriAdb(), v = sceltaDi("mdAdb", c.k), P = propostaAdb(c);
  if (!L.length) return rigaFunzione("tvAdb") || `<p class="small muted">${t("Con l'integrazione Android Debug Bridge (ADB) leggo le app installate e le apro in modo sicuro.", "With the Android Debug Bridge (ADB) integration I read the installed apps and open them reliably.")} <button class="btn sm" data-act="mdEsCome">📋 ${t("Come fare", "How to")}</button></p>`;
  return `<div class="fl1">🔗 ${t("Lettore ADB di questa TV", "This TV's ADB player")}</div>
    ${P ? `<div class="md1es ok"><span>${t("Mi sembra", "It looks like")} <b>${esc(nm(P.id))}</b> <small class="muted">(${P.perche.map(x => PERCHE()[x]).join(" · ")})</small>. ${t("È la stessa TV?", "Is it the same TV?")}</span><div class="row" style="gap:8px"><button class="btn sm pri" data-act="mdAdbSi" data-v="${esc(P.id)}">✓ ${t("Sì, abbina", "Yes, pair")}</button><button class="btn sm" data-act="mdAdbSi" data-v="none">${t("No", "No")}</button></div></div>` : ""}
    <label class="fld1"><span>${t("Serve per leggere le app installate e per aprirle", "Used to read the installed apps and to open them")}</span><select data-chg="mdAdbSel" data-id="${esc(c.k)}"><option value="">${t("Nessuno", "None")}</option>${L.map(id => `<option value="${esc(id)}" ${v === id ? "selected" : ""}>${esc(nm(id))}${AREAS[areaOf(id)] ? " · " + esc(AREAS[areaOf(id)].name) : ""} · ${esc(id.split(".")[1])}</option>`).join("")}</select></label>`;
}
const salvaAgg = (k, L, msg, altro) => cambia(l => { scriviScelta(l, "mdAgg", k, L.length ? L : null); altro?.(l); }, msg);
const giaAgg = (k, p) => aggiunte(k).some(x => x.p === p);
/** aggiunge un'app in fondo a quelle dello schermo */
function aggiungi(k, p, n = "") {
  if (giaAgg(k, p)) { toast(t("C'è già.", "Already there."), true); return; }
  salvaAgg(k, [...aggiunte(k), { p, ...(n ? { n } : {}) }], "➕ " + (n || appDi(p)?.n || daPacchetto(p) || p));
}
/** l'app aperta adesso, se è un'app vera (non la schermata Home né un ingresso) */
function pkgOra(c) {
  const L = [attr(c.mp, "app_id"), attr(c.rm, "current_activity"), attr(adbDi(c), "app_id")].filter(Boolean).map(String);
  return L.find(v => android(c) ? PKG_OK.test(v) && v.includes(".") && !DI_SISTEMA.test(v) : /^[\w.\-]+$/.test(v)) || null;
}
function foglioApp() {
  const k = AG.k, c = ctx(k), M = aggiunte(k), adb = adbDi(c), And = android(c), qui = pkgOra(c), q = AG.q.trim().toLowerCase();
  const nomeDi = p => appDi(p)?.n || daPacchetto(p) || p;
  const tess = (p, n) => `<button class="md1ap" data-act="mdAgPiu" data-v="${esc(p)}" aria-label="${t("Aggiungi", "Add")} ${esc(n)}">${logo(appDi(p), n)}<small>＋ ${esc(n)}</small></button>`;
  const inst = (adb && INST[adb] || []).filter(p => !giaAgg(k, p)).map(p => [p, nomeDi(p)]).filter(([p, n]) => !q || (n + " " + p).toLowerCase().includes(q)).sort((a, b) => (!!appDi(b[0]) - !!appDi(a[0])) || a[1].localeCompare(b[1]));
  const letti = adb && INST[adb], cat = And ? APP.filter(a => a.pkg && !giaAgg(k, a.pkg) && !(letti && INST[adb].some(p => a.r.test(p)))) : [];
  return `<div class="sh-head"><div><h3>➕ ${t("App di questo schermo", "This screen's apps")}</h3><div class="small muted">${esc(nm(k))} · ${t("vale per tutta la casa", "for the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${M.length ? `<div class="fl1">⭐ ${t("Aggiunte", "Added")} (${M.length}) · ${t("nell'ordine della pagina", "in the page's order")}</div><div class="stack">${M.map((x, i) => `<div class="row md1agx">
      ${logo(appDi(x.p) || appDi(x.n), x.n || nomeDi(x.p), "mini")}<label class="fld1"><input type="text" autocomplete="off" data-chg="mdAgNome" data-i="${i}" value="${esc(x.n || "")}" placeholder="${esc(nomeDi(x.p))}" aria-label="${t("Nome", "Name")}"><small class="mono">${esc(x.p)}</small></label>
      <button class="btn sm" data-act="mdAgSp" data-i="${i}" data-v="-1" ${i ? "" : "disabled"} aria-label="${t("Su", "Up")}">↑</button><button class="btn sm" data-act="mdAgSp" data-i="${i}" data-v="1" ${i < M.length - 1 ? "" : "disabled"} aria-label="${t("Giù", "Down")}">↓</button><button class="btn sm bad" data-act="mdAgVia" data-i="${i}" aria-label="${t("Togli", "Remove")}">✕</button></div>`).join("")}</div>
      <p class="small muted" style="margin:6px 2px 0">${t("Per cambiare nome a un'app scrivi nella sua casella.", "To rename an app type in its box.")}</p>` : ""}
    ${qui && !giaAgg(k, qui) ? `<div class="fl1">📺 ${t("Aperta adesso", "Open right now")}</div><button class="btn" data-act="mdAgPiu" data-v="${esc(qui)}">＋ ${t("Aggiungi l'app aperta adesso", "Add the app open right now")}: <b>${esc(nomeDi(qui))}</b></button>` : ""}
    ${parteAdb(c)}
    ${adb ? `<div class="fl1">📋 ${t("Installate sulla TV", "Installed on the TV")}</div>
      ${letti ? `${INST[adb].length > 8 ? `<input id="ag1q" class="inp" type="search" autocomplete="off" placeholder="${t("Cerca un'app", "Search an app")}" value="${esc(AG.q)}" style="width:100%;margin-bottom:10px">` : ""}<div class="md1aps md1agl">${inst.map(([p, n]) => tess(p, n)).join("") || `<div class="small muted">${q ? t("Nessuna app con questo nome.", "No app with this name.") : t("Le hai aggiunte tutte.", "You've added them all.")}</div>`}</div>` : ""}
      ${AG.err ? `<p class="small" style="color:var(--red);margin-top:8px">⚠️ ${esc(AG.err)}</p>` : ""}
      <button class="btn sm" style="margin-top:10px" data-act="mdAgLeggi" ${AG.carica ? "disabled" : ""}>${AG.carica ? "⏳ " + t("Leggo…", "Reading…") : (letti ? "↻ " + t("Rileggi", "Read again") : "📋 " + t("Leggi le app dalla TV", "Read the apps from the TV"))}</button>` : ""}
    ${cat.length ? `<div class="fl1">🎬 ${letti ? t("Altre app che conosco (sulla TV non le ho trovate)", "Other apps I know (not found on the TV)") : t("App che conosco", "Apps I know")}</div><div class="md1aps md1agl">${cat.map(a => tess(a.pkg, a.n)).join("")}</div>` : ""}
    <details class="md1agm"><summary>✍️ ${t("A mano (avanzato)", "By hand (advanced)")}</summary>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="fld1" style="flex:1;min-width:140px"><span>${t("Nome", "Name")}</span><input id="ag1n" type="text" autocomplete="off" value="${esc(AG.n)}"></label>
        <label class="fld1" style="flex:2;min-width:180px"><span>${And ? t("Pacchetto (o link)", "Package (or link)") : t("Id dell'app", "App id")}</span><input id="ag1p" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(AG.p)}" placeholder="${And ? "com.esempio.tv" : ""}"></label>
        <button class="btn" data-act="mdAgMano">＋ ${t("Aggiungi", "Add")}</button></div>
      <p class="small muted" style="margin-top:8px">${And ? t("Il pacchetto è scritto nell'indirizzo dell'app su play.google.com, dopo «id=». Oppure apri l'app sulla TV: qui sopra compare «Aggiungi l'app aperta adesso».", "The package is in the app's address on play.google.com, after «id=». Or open the app on the TV: «Add the app open right now» shows up above.")
        : t("L'id lo trovi con l'app aperta, nell'attributo app_id della TV in Home Assistant (Strumenti per sviluppatori → Stati).", "Find the id with the app open, in the TV's app_id attribute in Home Assistant (Developer tools → States).")}</p></details>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn pri" data-act="sheetClose">✓ ${t("Fatto", "Done")}</button></div>`;
}
/** «Come fare» quando un'app non si apre */
const foglioAdb = () => `<div class="sh-head"><div><h3>🔗 ${t("Aprire le app su Android TV", "Opening apps on Android TV")}</h3></div><button class="x" data-act="sheetClose">×</button></div>
  <p class="small muted" style="line-height:1.45">${t("Il telecomando di Android TV Remote non sempre riesce ad aprire un'app. L'integrazione Android Debug Bridge (ADB) sì, e legge anche quali app sono installate. Il telecomando resta quello di prima.", "The Android TV Remote can't always open an app. The Android Debug Bridge (ADB) integration can, and it also reads which apps are installed. The remote stays as it was.")}</p>
  ${bloccoInteg("androidtv")}
  <p class="small muted" style="line-height:1.45">${t("Poi torna qui: ✏️ Modifica → App → ➕ Aggiungi app → «Lettore ADB di questa TV».", "Then come back here: ✏️ Edit → Apps → ➕ Add app → «This TV's ADB player».")}</p>`;
funzione("tvAdb", { pagina: "media", paginaNome: () => "Media", icona: "🔗", ord: 34.6, integ: ["androidtv"],
  titolo: () => t("Le app di Android TV lette e aperte dalla plancia", "Android TV apps read and opened from the dashboard"),
  cosa: () => t("Leggo le app installate sulla TV e le apro in modo sicuro, anche quelle che il telecomando non riesce ad aprire.", "I read the apps installed on the TV and open them reliably, even those the remote can't open."),
  manca: () => idsDi("media_player").some(id => REG[id]?.platform === "androidtv_remote") });
document.addEventListener("input", e => { if (e.target.id === "ag1q") { AG.q = e.target.value; render(); } else if (e.target.id === "ag1n") AG.n = e.target.value; else if (e.target.id === "ag1p") AG.p = e.target.value; });
const leggiSeServe = () => { const a = adbDi(ctx(AG.k)); if (a && !INST[a]) leggiInstallate(a); };
function abbinaAdb(k, v) {
  return cambia(l => { scriviScelta(l, "mdAdb", k, v || null); if (v && v !== "none") l.mdSep = (l.mdSep || []).filter(x => x !== coppia(k, v)); if (!l.mdSep?.length) delete l.mdSep; },
    v && v !== "none" ? "🔗 " + nm(v) : t("Nessun lettore ADB", "No ADB player")).then(() => { AG.err = ""; leggiSeServe(); });
}
CHG.mdAdbSel = el => abbinaAdb(el.dataset.id, el.value || "none");
CHG.mdAgNome = el => { const k = AG.k, L = aggiunte(k).map(x => ({ ...x })), x = L[+el.dataset.i]; if (!x) return;
  const auto = appDi(x.p)?.n || daPacchetto(x.p) || x.p, prima = x.n || auto, n = el.value.trim(); if (n && n !== auto) x.n = n; else delete x.n;
  const dopo = x.n || auto; if (dopo === prima) return;
  if (L.some(y => y !== x && (y.n || appDi(y.p)?.n || daPacchetto(y.p)) === dopo)) { toast(t("C'è già un'app con questo nome.", "There's already an app with this name."), true); render(true); return; }
  /* le preferite e le nascoste sono per nome: le porto sul nome nuovo */
  salvaAgg(k, L, "✏️ " + dopo, l => ["mdPref", "mdApp"].forEach(m => { const V = l[m]?.[k]; if (Array.isArray(V) && V.includes(prima)) l[m][k] = V.map(z => z === prima ? dopo : z); })); };
Object.assign(ACT, {
  mdAgEd: el => { if (!isAdmin()) return; Object.assign(AG, { k: el.dataset.id, n: "", p: "", q: "", err: "" }); openSheet(foglioApp); leggiSeServe(); },
  mdAgLeggi: () => { const a = adbDi(ctx(AG.k)); if (a && isAdmin()) leggiInstallate(a); },
  mdAgPiu: el => aggiungi(AG.k, el.dataset.v),
  mdAgMano: () => { const c = ctx(AG.k), p = AG.p.trim(), n = AG.n.trim();
    if (!(android(c) ? PKG_OK.test(p) || (c.plat === "androidtv_remote" && LINK_OK.test(p)) : /^[\w.\-]+$/.test(p))) { toast(android(c) ? t("Il pacchetto ha solo lettere, numeri, punti e _ (per esempio com.esempio.tv).", "A package only has letters, numbers, dots and _ (for example com.example.tv).") : t("Scrivi l'id dell'app.", "Type the app's id."), true); return; }
    aggiungi(AG.k, p, n || (LINK_OK.test(p) ? t("Link", "Link") : "")); Object.assign(AG, { n: "", p: "" }); ["ag1n", "ag1p"].forEach(id => { const x = document.getElementById(id); if (x) x.value = ""; }); },
  mdAgSp: el => { const L = [...aggiunte(AG.k)], i = +el.dataset.i, j = i + +el.dataset.v; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; salvaAgg(AG.k, L); },
  mdAgVia: el => { const L = [...aggiunte(AG.k)], [x] = L.splice(+el.dataset.i, 1); if (x) salvaAgg(AG.k, L, "✕ " + (x.n || appDi(x.p)?.n || daPacchetto(x.p) || x.p)); },
  mdAdbSi: el => abbinaAdb(AG.k, el.dataset.v),
});

/* ---------- ✏️ una TV sola: i lettori collegati, separa, unisci (0.8.51) ---------- */
function righeLegati(k) {
  const L = legati(k); if (!L.length) return "";
  return `<div class="md1lgs"><small>🔗 ${t("Stessa TV, uniti qui:", "Same TV, joined here:")}</small>${L.map(id => `<div class="row"><span class="tx"><b>${esc(nm(id))}</b> <small>${esc([PIATT()[REG[id]?.platform] || MARCHE[REG[id]?.platform] || REG[id]?.platform, AREAS[areaOf(id)]?.name].filter(Boolean).join(" · "))}</small></span>
    ${collegati(k).includes(id) ? `<button class="btn sm" data-act="mdPrinc" data-id="${esc(id)}" title="${t("La TV si comanda da questo lettore", "The TV is controlled from this player")}">⭐ ${t("Usa questo", "Use this one")}</button>` : ""}<button class="btn sm" data-act="mdSepara" data-id="${esc(k)}" data-v="${esc(id)}">✂️ ${t("Separa", "Separate")}</button></div>`).join("")}</div>`;
}
const PIATT = () => ({ cast: "Google Cast", jellyfin: "Jellyfin", music_assistant: "Music Assistant", alexa_media: "Alexa", alexa_devices: "Alexa", dlna_dmr: "DLNA", androidtv: "ADB" });
function bloccoUnione(K) {
  const P = proposteUnione().filter(([a, b]) => K.includes(a) && K.includes(b)), F = lasciatiFuori(), tv = K.filter(id => id.startsWith("media_player."));
  return `${P.map(([a, b]) => `<div class="md1es ok" style="margin-top:12px"><span>📺 <b>${esc(nm(a))}</b> <small class="muted">(${esc(MARCHE[REG[a]?.platform] || REG[a]?.platform || "")})</small> ${t("e", "and")} <b>${esc(nm(b))}</b> <small class="muted">(${esc(MARCHE[REG[b]?.platform] || REG[b]?.platform || "")})</small>: ${t("sono la stessa TV?", "are they the same TV?")}</span><div class="row" style="gap:8px"><button class="btn sm pri" data-act="mdUnisci" data-id="${esc(a)}" data-v="${esc(b)}">✓ ${t("Sì, uniscile", "Yes, join them")}</button><button class="btn sm" data-act="mdSepara" data-id="${esc(a)}" data-v="${esc(b)}">${t("No, sono due", "No, they're two")}</button></div></div>`).join("")}
    ${tv.length > 1 ? `<button class="btn sm" style="margin-top:12px" data-act="mdUniMano">🔗 ${t("Unisci due voci della stessa TV", "Join two entries of the same TV")}</button>` : ""}
    ${F.length ? `<div class="fl1">💻 ${t("Lasciati fuori (browser, telefoni, schermi della plancia)", "Left out (browsers, phones, dashboard screens)")}</div><div class="row" style="gap:8px;flex-wrap:wrap">${F.map(id => `<button class="btn sm" data-act="mdTv" data-id="${esc(id)}" data-v="1">＋ ${esc(nm(id))}</button>`).join("")}</div>` : ""}`;
}
const unisciTv = (a, b) => cambia(l => { const A = gruppoTv(a), B = gruppoTv(b), no = new Set(A.flatMap(x => B.map(y => coppia(x, y))));
  l.mdSep = (l.mdSep || []).filter(x => !no.has(x)); if (!l.mdSep.length) delete l.mdSep; l.mdUnite = { ...(l.mdUnite || {}), [b]: a }; }, "🔗 " + nm(a) + " + " + nm(b));
Object.assign(ACT, {
  mdUnisci: el => { if (isAdmin()) unisciTv(el.dataset.id, el.dataset.v); },
  mdUniMano: () => { if (!isAdmin()) return; const T = tvUniche();
    scegli({ titolo: "🔗 " + t("Quale TV tieni?", "Which TV do you keep?"), sotto: t("Scegli la voce che resta: la seconda le darà titolo e copertina.", "Pick the entry that stays: the second one will give it title and cover."), filtro: id => T.includes(id), auto: false, attuale: null,
      onPick: a => setTimeout(() => scegli({ titolo: "🔗 " + nm(a) + " + …", sotto: t("Quale altra voce è la stessa TV?", "Which other entry is the same TV?"), filtro: id => T.includes(id) && id !== a, auto: false, attuale: null, onPick: b => unisciTv(a, b) }), 60) }); },
  /* separa x dalla TV k: niente più unione automatica con nessuno del gruppo; si tolgono anche l'unione a mano e l'abbinamento ADB */
  mdSepara: el => { if (!isAdmin()) return; const k = el.dataset.id, x = el.dataset.v, G = gruppoTv(k), insieme = G.includes(x), X = insieme ? [x] : gruppoTv(x), K = insieme ? G.filter(y => y !== x) : G;
    cambia(l => { l.mdSep = [...new Set([...(l.mdSep || []), ...K.flatMap(a => X.map(b => coppia(a, b)))])];
      for (const m of ["mdUnite", "mdAdb"]) { const M = { ...(l[m] || {}) }; for (const [a, b] of Object.entries(M)) if ((X.includes(a) && K.includes(b)) || (X.includes(b) && K.includes(a))) delete M[a]; if (Object.keys(M).length) l[m] = M; else delete l[m]; } }, "✂️ " + nm(k) + " | " + nm(x)); },
  mdPrinc: el => { if (!isAdmin()) return; const id = el.dataset.id, G = gruppoTv(id);
    cambia(l => { l.mdPrinc = [...(l.mdPrinc || []).filter(x => !G.includes(x)), id]; }, "⭐ " + nm(id)); },
});

/* ---------- ✏️ un tasto con un comando tuo ---------- */
let ED = null;
const VIA = (c, cmd) => ({ script: t("avvia lo script", "runs the script"), remote: "remote.send_command · " + (c.rm || ""), webos: "webostv.button · " + (c.mp || ""), adb: "androidtv.adb_command · " + (c.mp || "") })[canale(c, cmd)] || "";
function foglioTasto() {
  const c = ctx(ED.id), k = ED.k, b = base(c, k), mio = proprio(c, k), via = canale(c, "X");
  return `<div class="sh-head"><div><h3>✏️ ${t("Tasto", "Key")} «${esc(NOMI()[k])}»</h3><div class="small muted">${esc(nm(c.k))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <p class="small muted">${b ? t("Comando di partenza: ", "Default command: ") + `<b class="mono">${esc(b)}</b>` : ["volsu", "volgiu", "muto", "power"].includes(k) && azione({ ...c, k: "" }, k) ? t("Di partenza uso i comandi del lettore (media_player).", "By default I use the player's own commands (media_player).") : t("Di partenza questo tasto non ha un comando.", "By default this key has no command.")}</p>
    <label class="fld1"><span>${t("Comando tuo", "Your command")}</span><input id="md1c" type="text" autocomplete="off" spellcheck="false" value="${esc(mio)}" placeholder="${esc(b || (via === "webos" ? "HOME" : via ? "KEY_…" : "script.…"))}"></label>
    <p class="small muted" style="margin-top:8px">${via ? t("Lo mando con ", "Sent with ") + `<span class="mono">${esc(VIA(c, "X"))}</span>. ` : t("Questo schermo non ha un telecomando in Home Assistant: ", "This screen has no remote in Home Assistant: ")}${t("Puoi anche scrivere uno script (script.nome) da avviare.", "You can also write a script (script.name) to run.")}</p>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="mdEdSalva">💾 ${t("Salva", "Save")}</button><button class="btn" data-act="mdEdProva">▶ ${t("Prova", "Try")}</button>
      ${mio ? `<button class="btn bad" data-act="mdEdVia">↺ ${t("Torna a quello di partenza", "Back to default")}</button>` : ""}</div>`;
}
function salvaTasto(v) {
  const { id, k } = ED;
  cambia(l => { const T = JSON.parse(JSON.stringify(l.mdTasti || {})); T[id] = { ...(T[id] || {}) }; if (v) T[id][k] = v; else { delete T[id][k]; collegati(id).forEach(x => { if (T[x]) delete T[x][k]; }); } if (!Object.keys(T[id]).length) delete T[id]; l.mdTasti = T; },
    v ? "💾 " + NOMI()[k] + " → " + v : "↺ " + NOMI()[k]);
}

Object.assign(ACT, {
  mdSel: el => { sSet("md_tv", el.dataset.id); render(true); },
  mdVai: el => { sSet("md_tv", el.dataset.id); go("media"); },
  mdK: el => { const f = azione(ctx(el.dataset.id), el.dataset.k); if (f) f(); },
  mdMp: el => svc("media_player", el.dataset.v, {}, { entity_id: el.dataset.id }),
  mdNum: () => { MD.num = !MD.num; render(true); },
  mdApp: el => { const c = ctx(el.dataset.id), x = (APPV[el.dataset.id] || [])[+el.dataset.i]; if (x) apri(c, x); },
  mdEsVia: el => { delete ESITO[el.dataset.id]; render(true); },
  mdEsCome: () => openSheet(foglioAdb),
  mdAtt: el => { vibra(); svc("remote", "turn_on", { activity: el.dataset.v }, { entity_id: el.dataset.id }).then(() => toast("▶ " + el.dataset.v)).catch(() => {}); },
  mdTv: el => tvSi(el.dataset.id, el.dataset.v === "1"),
  mdTvAdd: () => scegli({ titolo: "📺 " + t("Una TV che non ho riconosciuto", "A TV I didn't recognise"), sotto: t("Scegli il lettore: lo sposto dalla pagina Musica a questa.", "Pick the player: I move it from the Music page to this one."),
    filtro: id => id.startsWith("media_player.") && (!isTV(id) || fuoriTv(id)), auto: false, attuale: null, onPick: id => { if (id && id !== "none") tvSi(id, true); } }),
  mdAppNa: el => { const k = el.dataset.id, n = el.dataset.v, via = appNascoste(k).includes(n);
    cambia(l => { const s = new Set(appNascoste(k)); via ? s.delete(n) : s.add(n); scriviScelta(l, "mdApp", k, s.size ? [...s] : null); },
      (via ? "↩︎ " : "🙈 ") + n); },
  mdEd: el => { ED = { id: el.dataset.id, k: el.dataset.k }; openSheet(foglioTasto); setTimeout(() => document.getElementById("md1c")?.focus(), 80); },
  mdEdSalva: () => { const v = (document.getElementById("md1c")?.value || "").trim(); closeSheet(); salvaTasto(v); },
  mdEdVia: () => { closeSheet(); salvaTasto(""); },
  mdEdProva: () => { const v = (document.getElementById("md1c")?.value || "").trim() || base(ctx(ED.id), ED.k); const c = ctx(ED.id);
    if (!v) { const f = azione(c, ED.k); if (f) f(); return; }
    if (!canale(c, v)) { toast(t("Questo schermo non ha un telecomando in Home Assistant.", "This screen has no remote in Home Assistant."), true); return; }
    Promise.resolve(invia(c, v)).then(() => toast("▶ " + v)).catch(() => {}); },
});
CHG.mdVol = el => svc("media_player", "volume_set", { volume_level: +el.value / 100 }, { entity_id: el.dataset.id });
CHG.mdSrc = el => svc("media_player", "select_source", { source: el.value }, { entity_id: el.dataset.id });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "md1c") { e.preventDefault(); ACT.mdEdSalva(); } });
/* sul PC: frecce, Invio e ⌫ comandano lo schermo scelto (fuori dai campi di testo e dai fogli) */
document.addEventListener("keydown", e => {
  if (UI.page !== "media" || UI.sheet || UI.edit || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  const k = { ArrowUp: "su", ArrowDown: "giu", ArrowLeft: "sx", ArrowRight: "dx", Enter: "ok", Backspace: "indietro" }[e.key]; if (!k) return;
  if (e.key === "Enter" && e.target.closest?.("button,a")) return;   // Invio su un pulsante: lo preme
  const id = scelto(), f = id && azione(ctx(id), k); if (!f) return;
  e.preventDefault(); f();
});

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Le TV con il telecomando virtuale e le app di streaming.", "Your TVs with a virtual remote and streaming apps."),
  serve: t("Una TV, un decoder o un box in Home Assistant (Samsung, LG webOS, Android TV, Apple TV, Chromecast…).", "A TV, set-top box or streamer in Home Assistant (Samsung, LG webOS, Android TV, Apple TV, Chromecast…)."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps."), t("Una TV presa per una cassa: sceglila qui sotto e passa dalla Musica a questa pagina.", "A TV taken for a speaker: pick it below and it moves from Music to this page.")],
  link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]], scegli: ["mdTvAdd", t("Una TV che non ho riconosciuto", "A TV I didn't recognise")] };
page("media", { richiede: RICHIEDE, title: "Media", short: "Media", icon: "📺", order: 34.5, editable: true,
  show: () => chiavi().length > 0 || (isAdmin() && casse().length > 0), badge: () => schermi().some(id => S[id]?.state === "playing"), render: pagina });
