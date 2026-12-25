/* Media: TV, decoder, Apple TV, Chromecast, Fire TV, console e telecomandi (remote.*).
   Per ogni schermo: la scheda con accensione, sorgente, volume e quello che è in onda; il telecomando virtuale
   (croce, OK, indietro, home, menu, volume, canali, numeri a scomparsa) con i comandi giusti per l'integrazione
   e i soli tasti che funzionano (con ✏️ un tasto si ridefinisce con un comando tuo); le app di streaming
   con un logo di testo e i colori disegnati per 'Nduja. In Home la scheda «Media» per la TV accesa.
   Le TV escono dalla pagina Musica (vedi tvInMedia in core.js).
   Scelte della casa (solo amministratori, con ✏️): mdTasti { schermo: { tasto: comando } }, mdTv { media_player: true|false } (TV o cassa,
   solo quando è diverso dal riconoscimento automatico), mdApp { schermo: [nomi delle app tolte] },
   mdCanali { schermo: [{ n: numero, nome, tu: "sat" | "ter" | "cavo" | "", id: channelId di LG }] } (0.8.47, #52: i canali preferiti). */
import { S, REG, DEVICES, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, t, esc, nm, ok, attr, ents, areaOf, AREAS, card, empty, page, svc, sGet, sSet,
  toast, render, go, isAdmin, openSheet, closeSheet, isTV, tvAuto, excluded, remotoDi, lettoreDi, myHA, ws } from "../core.js";
import { item, addBtn, cambia, scegli, mostra } from "../edit.js";
import { registra, tocca, schedeGrandi, apriOggetto, paginaVisibile, em, coloreDi, tintaDi } from "../oggetti.js";

const F = { PAUSE: 1, VOL: 4, MUTE: 8, PREV: 16, NEXT: 32, ON: 128, OFF: 256, PLAY_MEDIA: 512, VSTEP: 1024, SOURCE: 2048, PLAY: 16384 };
const ha = (id, f) => !!id && ((attr(id, "supported_features") || 0) & f) === f;
const acceso = id => !!id && ok(id) && !["off", "standby", "unavailable", "unknown"].includes(S[id].state);
const vibra = () => { try { navigator.vibrate?.(8); } catch {} };

/* ================= schermi e telecomandi ================= */
/* i lettori di Jellyfin abbinati a una TV (pagina Film e TV, 0.8.16) non sono uno schermo in più: sono l'app Jellyfin di quella TV */
const schermi = () => ents("media_player", id => isTV(id) && !VISTE.jfAbbinato?.(id)).sort((a, b) => nm(a).localeCompare(nm(b)));
/** telecomandi senza un lettore (Harmony, Broadlink…) */
const remotiSoli = () => ents("remote", id => !lettoreDi(id)).sort((a, b) => nm(a).localeCompare(nm(b)));
const chiavi = () => [...schermi(), ...remotiSoli()];
/** lettori che riconoscevo come TV ma l'amministratore ha detto «è una cassa» (LAYOUT.mdTv[id] = false): stanno in Musica */
const casse = () => Object.keys(LAYOUT.mdTv || {}).filter(id => LAYOUT.mdTv[id] === false && S[id]).sort((a, b) => nm(a).localeCompare(nm(b)));
/** TV sì o no: salvo solo quando è diverso dal riconoscimento automatico (chi non tocca niente non ha la chiave) */
function tvSi(id, si) {
  cambia(l => { const T = { ...(l.mdTv || {}) }; if (si === tvAuto(id)) delete T[id]; else T[id] = si; if (Object.keys(T).length) l.mdTv = T; else delete l.mdTv;
    if (si && excluded(id)) mostra(l, id); }, (si ? "📺 " : "🔊 ") + nm(id) + (si ? t(" · in Media", " · in Media") : t(" · in Musica", " · in Music")));
}
function scelto() {
  const K = chiavi(), v = sGet("md_tv");
  return K.includes(v) ? v : K.find(acceso) || K[0] || null;
}
/** contesto di uno schermo: il lettore, il suo telecomando e l'integrazione */
function ctx(k) {
  const mp = k?.startsWith("media_player.") ? k : null, rm = mp ? remotoDi(mp) : k;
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
const proprio = (c, k) => String(LAYOUT.mdTasti?.[c.k]?.[k] || "").trim();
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
/* r: riconosce il nome o l'id dell'app; w: la scritta; a1/a2: sfondo; fg: colore della scritta; st: stile della scritta; link: per Android/Google TV */
const APP = [
  { r: /netflix/i, n: "Netflix", w: "NETFLIX", a1: "#c4161c", a2: "#4a0508", fg: "#fff", st: "caps", link: "netflix://" },
  { r: /prime\s*video|amazon\s*(prime\s*)?video|amazonvideo|primevideo/i, n: "Prime Video", w: "prime video", a1: "#1aa3d6", a2: "#0b2a46", fg: "#fff", st: "low", link: "https://app.primevideo.com" },
  { r: /disney/i, n: "Disney+", w: "Disney+", a1: "#1f4fc4", a2: "#0a1640", fg: "#fff", st: "it", link: "https://www.disneyplus.com" },
  { r: /youtube\s*music/i, n: "YouTube Music", w: "▶ music", a1: "#e8333a", a2: "#2a0607", fg: "#fff", st: "low" },
  { r: /youtube\s*kids/i, n: "YouTube Kids", w: "▶ kids", a1: "#ff5a4f", a2: "#b81d14", fg: "#fff", st: "low" },
  { r: /youtube/i, n: "YouTube", w: "▶ YouTube", a1: "#e8333a", a2: "#5c0b0b", fg: "#fff", st: "", link: "https://www.youtube.com" },
  { r: /rai\s*play/i, n: "RaiPlay", w: "RaiPlay", a1: "#1866c9", a2: "#071f45", fg: "#fff", st: "" },
  { r: /mediaset|infinity/i, n: "Mediaset Infinity", w: "infinity", a1: "#6a2bd8", a2: "#150a3d", fg: "#fff", st: "low" },
  { r: /dazn/i, n: "DAZN", w: "DAZN", a1: "#262626", a2: "#050505", fg: "#f4ff4a", st: "caps" },
  { r: /spotify/i, n: "Spotify", w: "spotify", a1: "#25c460", a2: "#0b3d1d", fg: "#fff", st: "low" },
  { r: /apple\s*tv|com\.apple\.tv/i, n: "Apple TV", w: "tv+", a1: "#3a3a3c", a2: "#0c0c0d", fg: "#fff", st: "low" },
  { r: /apple\s*music/i, n: "Apple Music", w: "♪ music", a1: "#fb4a62", a2: "#7a0f22", fg: "#fff", st: "low" },
  { r: /amazon\s*music/i, n: "Amazon Music", w: "music", a1: "#3fd8de", a2: "#123b52", fg: "#fff", st: "low" },
  { r: /^now(\s*tv)?$|nowtv/i, n: "NOW", w: "NOW", a1: "#14b8a6", a2: "#063b36", fg: "#fff", st: "caps" },
  { r: /sky\s*go|^sky$/i, n: "Sky Go", w: "sky go", a1: "#2c7be5", a2: "#5b21b6", fg: "#fff", st: "low" },
  { r: /paramount/i, n: "Paramount+", w: "Paramount+", a1: "#1764e8", a2: "#08214f", fg: "#fff", st: "" },
  { r: /tim\s*vision/i, n: "TIMVISION", w: "TIMVISION", a1: "#1a4fb5", a2: "#0a1f4d", fg: "#fff", st: "caps" },
  { r: /discovery/i, n: "discovery+", w: "discovery+", a1: "#2f7fe0", a2: "#0d2550", fg: "#fff", st: "low" },
  { r: /pluto/i, n: "Pluto TV", w: "pluto tv", a1: "#262626", a2: "#000", fg: "#fff36b", st: "low" },
  { r: /plex/i, n: "Plex", w: "plex", a1: "#3b3b3b", a2: "#111", fg: "#f1b52c", st: "low", link: "plex://" },
  { r: /kodi/i, n: "Kodi", w: "kodi", a1: "#2aa9d8", a2: "#0b3046", fg: "#fff", st: "low" },
  { r: /twitch/i, n: "Twitch", w: "twitch", a1: "#8b5cf6", a2: "#2e1065", fg: "#fff", st: "low", link: "twitch://home" },
  { r: /crunchyroll/i, n: "Crunchyroll", w: "crunchyroll", a1: "#f58a2a", a2: "#7a3304", fg: "#fff", st: "low" },
  { r: /jellyfin/i, n: "Jellyfin", w: "jellyfin", a1: "#8b5cf6", a2: "#0e7490", fg: "#fff", st: "low" },
];
const appDi = s => APP.find(a => a.r.test(String(s || ""))) || null;
/* gli ingressi (HDMI, TV, AV…) non sono app: stanno nel menu «Sorgente» */
const INGRESSO = /^(tv|live\s*tv|dtv|atv|hdmi.*|av\s*\d*|component.*|composite.*|usb.*|antenna|cable|cavo|sat(ellite)?|digitale terrestre|vga|pc|scart|optical|ottico|bluetooth|line.*|input.*|ingresso.*|game|aux|tuner|radio|home dashboard|apps|app|settings|impostazioni|.*input.*|hdmi\d.*)$/i;
/** app tolte dall'amministratore per questo schermo (LAYOUT.mdApp[schermo] = [nomi]): quelle che non ha o non usa */
const appNascoste = k => LAYOUT.mdApp?.[k] || [];
/** le app di uno schermo: { nome, app (del catalogo o null), via: "source" | "app" | "activity", v (valore da mandare) } */
function apps(c) {
  const mp = c.mp, L = [], visti = new Set();
  const metti = (nome, via, v) => { const a = appDi(nome) || appDi(v), key = (a ? a.n : nome).toLowerCase(); if (visti.has(key)) return; visti.add(key); L.push({ nome: a ? a.n : nome, app: a, via, v }); };
  if (mp && ha(mp, F.SOURCE)) (attr(mp, "source_list") || []).filter(s => typeof s === "string" && !INGRESSO.test(s.trim())).forEach(s => metti(s, "source", s));
  const al = attr(mp, "app_list");
  if (Array.isArray(al)) al.forEach(x => { const n = typeof x === "string" ? x : x?.name || x?.title; if (n) metti(n, "app", typeof x === "string" ? x : x.id || x.app_id || n); });
  else if (al && typeof al === "object") Object.entries(al).forEach(([n, id]) => metti(n, "app", id));
  /* Android/Google TV: non dice quali app ha, ma le apre con un link */
  if (c.plat === "androidtv_remote" && c.rm) APP.filter(a => a.link).forEach(a => metti(a.n, "activity", a.link));
  /* le app del catalogo prima, poi le altre in ordine di nome */
  return L.sort((x, y) => (!!y.app - !!x.app) || (x.app ? APP.indexOf(x.app) - APP.indexOf(y.app) : x.nome.localeCompare(y.nome)));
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
async function apri(c, x) {
  vibra();
  try {
    if (c.mp && !acceso(c.mp) && ha(c.mp, F.ON)) { await svc("media_player", "turn_on", {}, { entity_id: c.mp }); await new Promise(r => setTimeout(r, 1500)); }
    if (x.via === "source") await svc("media_player", "select_source", { source: x.v }, { entity_id: c.mp });
    else if (x.via === "app") await svc("media_player", "play_media", { media_content_type: "app", media_content_id: x.v }, { entity_id: c.mp });
    else await svc("remote", "turn_on", { activity: x.v }, { entity_id: c.rm });
    toast("▶ " + x.nome + " · " + nm(c.k));
  } catch { /* svc ha già detto cosa non va */ }
}

/** apre un'app sullo schermo k (0.8.16, «Guarda su» di Film e TV): la cerca tra le app e le sorgenti dello schermo (re: il nome),
    altrimenti, se c'è, il pacchetto Android (pacchetto) con Android TV Remote o con ADB. Accende lo schermo se è spento.
    Restituisce true se ha mandato il comando, false se non sa come aprirla. */
export async function apriApp(k, re, pacchetto) {
  const c = ctx(k), x = apps(c).find(a => re.test(a.nome) || re.test(String(a.v)));
  if (x) { await apri(c, x); return true; }
  if (!pacchetto) return false;
  if (c.plat === "androidtv_remote" && c.rm) { await svc("remote", "turn_on", { activity: "market://launch?id=" + pacchetto }, { entity_id: c.rm }); return true; }
  if ((c.plat === "androidtv" || c.plat === "firetv") && c.mp) { await svc("androidtv", "adb_command", { command: `monkey -p ${pacchetto} -c android.intent.category.LEANBACK_LAUNCHER 1` }, { entity_id: c.mp }); return true; }
  return false;
}
/** accende lo schermo k (lettore o telecomando): true se ha mandato il comando */
export async function accendi(k) {
  const c = ctx(k);
  if (c.mp && acceso(c.mp)) return true;
  if (c.mp && ha(c.mp, F.ON)) { await svc("media_player", "turn_on", {}, { entity_id: c.mp }); return true; }
  if (c.rm) { await svc("remote", "turn_on", {}, { entity_id: c.rm }); return true; }
  return false;
}
export { acceso as schermoAcceso };

/* ================= disegni ================= */
const ora = c => {
  const mp = c.mp; if (!mp || !acceso(mp)) return null;
  const a = S[mp].attributes, o = appOra(c);
  return { titolo: a.media_title || a.media_series_title || "", sotto: [a.media_series_title && a.media_title ? a.media_series_title : "", a.media_artist || a.media_channel || ""].filter(Boolean).join(" · "),
    app: o?.app || null, sorgente: a.app_name || a.source || "", img: a.entity_picture || null };
};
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
  return `<div class="md1tv ${on ? "on" : ""} md1rmv ${cls}"><div class="md1sc"><span class="md1sn"><b>🎛️</b><small>${esc(on && att && !/^power\s*off$/i.test(att) ? att : on ? t("Acceso", "On") : t("Spento", "Off"))}</small></span><i class="md1gl" aria-hidden="true"></i></div><i class="md1ft" aria-hidden="true"></i></div>`;
}
const STATO = () => ({ on: t("Acceso", "On"), playing: t("In riproduzione", "Playing"), paused: t("In pausa", "Paused"), idle: t("Acceso", "On"), off: t("Spento", "Off"), standby: "Standby",
  buffering: t("Carica…", "Buffering…"), unavailable: t("Non raggiungibile", "Unavailable"), unknown: "—" });
function cardTV(c) {
  const mp = c.mp, a = S[mp].attributes, on = acceso(mp), o = ora(c), vol = a.volume_level;
  /* le app hanno i loro pulsanti: nel menu «Sorgente» restano gli ingressi (HDMI, TV…) */
  const tutte = (a.source_list || []).filter(s => typeof s === "string"), ingressi = tutte.filter(s => INGRESSO.test(s.trim()));
  const pl = (v, ic, f, lab) => ha(mp, f) ? `<button class="mpc1" data-act="mdMp" data-v="${v}" data-id="${mp}" aria-label="${lab}">${ic}</button>` : "";
  const corpo = `${tocca("tv:" + c.k, schermo(c), nm(c.k), "md1tt")}
    <div class="md1in"><div class="row between" style="gap:10px"><div class="md1nm"><b>${esc(nm(mp))}</b><small>${esc([STATO()[S[mp].state] || S[mp].state, AREAS[areaOf(mp)]?.name, MARCHE[c.plat]].filter(Boolean).join(" · "))}</small></div>
      ${ha(mp, F.ON) || ha(mp, F.OFF) || c.rm ? `<button class="md1pw ${on ? "on" : ""}" data-act="mdK" data-k="power" data-id="${c.k}" aria-label="${on ? t("Spegni", "Turn off") : t("Accendi", "Turn on")}" aria-pressed="${on}">⏻</button>` : ""}</div>
      ${o?.titolo ? `<div class="mpn1 md1now"><b>${esc(o.titolo)}</b>${o.sotto || o.sorgente ? `<span>${esc(o.sotto || o.sorgente)}</span>` : ""}</div>` : ""}
      ${on && (ha(mp, F.PAUSE) || ha(mp, F.PLAY)) && ["playing", "paused"].includes(S[mp].state) ? `<div class="mpk1">${pl("media_previous_track", "⏮", F.PREV, t("Precedente", "Previous"))}
        <button class="mpc1 big" data-act="mdMp" data-v="media_play_pause" data-id="${mp}" aria-label="${t("Riproduci o pausa", "Play or pause")}">${S[mp].state === "playing" ? "⏸" : "▶"}</button>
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
  if (!L.length && !attivita.length) return "";
  APPV[c.k] = L;
  const aperta = x => appAperta(o, x);
  const pezzi = L.map((x, i) => ed ? `<button class="md1ap" data-act="mdAppNa" data-id="${c.k}" data-v="${esc(x.nome)}" aria-pressed="${!na.includes(x.nome)}" ${na.includes(x.nome) ? `style="opacity:.38"` : ""}>${logo(x.app, x.nome)}<small>${na.includes(x.nome) ? "🙈 " : "✓ "}${esc(x.nome)}</small></button>`
    : `<button class="md1ap ${aperta(x) ? "ora" : ""}" data-act="mdApp" data-id="${c.k}" data-i="${i}" aria-label="${t("Apri", "Open")} ${esc(x.nome)}">${logo(x.app, x.nome)}<small>${esc(x.nome)}</small></button>`).join("");
  const att = attivita.map(a => `<button class="md1at ${a === cur ? "ora" : ""}" data-act="mdAtt" data-id="${c.rm}" data-v="${esc(a)}"><span>${a === cur ? "●" : "▶"}</span>${esc(a)}</button>`).join("");
  return card("▶ " + (L.length ? t("App", "Apps") : t("Attività", "Activities")), `${ed && L.length ? `<p class="small muted" style="margin:0 2px 12px">✏️ ${t("Tocca un'app per toglierla da questo schermo (per esempio se non è installata); toccala di nuovo per rimetterla.", "Tap an app to remove it from this screen (for example if it isn't installed); tap it again to bring it back.")}</p>` : ""}${L.length ? `<div class="md1aps">${pezzi}</div>` : ""}${attivita.length ? `${L.length ? `<div class="mu1l">${t("Attività", "Activities")}</div>` : ""}<div class="md1ats">${att}</div>` : ""}
    ${c.plat === "androidtv_remote" && L.some(x => x.via === "activity") && !ed ? `<div class="small muted" style="margin-top:10px">${t("Si aprono se l'app è installata sulla TV.", "They open if the app is installed on the TV.")}${isAdmin() ? t(" Quelle che non hai le togli con ✏️ Modifica.", " Remove the ones you don't have with ✏️ Edit.") : ""}</div>` : ""}`, { cls: "md1a3" });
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
const canaliDi = k => Array.isArray(LAYOUT.mdCanali?.[k]) ? LAYOUT.mdCanali[k] : [];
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
    if (c.mp && !acceso(c.mp) && ha(c.mp, F.ON)) { await svc("media_player", "turn_on", {}, { entity_id: c.mp }); await pausa(2500); }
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
const salvaCanali = (k, L, msg) => cambia(l => { const M = { ...(l.mdCanali || {}) }; if (L && L.length) M[k] = L; else delete M[k]; if (Object.keys(M).length) l.mdCanali = M; else delete l.mdCanali; }, msg);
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
  const sotto = o ? (o.titolo || o.sorgente || t("Acceso", "On")) : c.mp ? STATO()[S[k].state] || S[k].state : on ? t("Acceso", "On") : t("Spento", "Off");
  return `<button class="mu1c md1ch ${sel ? "act" : ""} ${on ? "play" : ""}" data-act="mdSel" data-id="${k}" aria-pressed="${sel}"><span class="ic">${icona(k)}</span><span class="tx"><b>${esc(nm(k))}</b><small>${on ? "● " : ""}${esc(sotto)}</small></span></button>`;
}
function pagina() {
  const K = chiavi(), k = scelto();
  const lista = UI.edit ? card("✏️ " + t("Schermi e telecomandi", "Screens and remotes"), `<div class="stack">${K.map(id => { const riga = item(id, `<div class="li"><span class="ic">${icona(id)}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc([AREAS[areaOf(id)]?.name, MARCHE[ctx(id).plat]].filter(Boolean).join(" · ") || id)}</span></div></div>`);
      /* il pulsante sta fuori dalla riga di item(): in modifica la riga non riceve i tocchi */
      return id.startsWith("media_player.") && isAdmin() ? `<div class="row" style="gap:8px;align-items:center"><div style="flex:1;min-width:0">${riga}</div><button class="btn sm" data-act="mdTv" data-id="${id}" data-v="0" title="${t("Va nella pagina Musica", "Goes to the Music page")}">🔊 ${t("È una cassa", "It's a speaker")}</button></div>` : riga; }).join("")}
    ${addBtn(["media_player", "remote"], { label: t("Aggiungi TV o telecomando", "Add TV or remote") })}
    ${isAdmin() ? `<button class="add1" data-act="mdTvAdd"><span>＋</span>${t("Una TV che non ho riconosciuto", "A TV I didn't recognise")}</button>` : ""}</div>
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
const tvHome = () => schermi().filter(id => acceso(id) && !VISTE.jfCopre?.(id));
function homeCard() {
  const L = tvHome(); if (!L.length) return "";
  return card("📺 " + t("Media", "Media"), `<div class="stack">${L.slice(0, 3).map(mp => { const c = ctx(mp), o = ora(c), su = azione(c, "volsu"), giu = azione(c, "volgiu");
    return `<div class="md1h">${`<button class="md1hb" ${schedeGrandi() ? `data-act="ogApri" data-k="tv:${esc(mp)}"` : `data-act="mdVai" data-id="${mp}"`}>${schermo(c, "sm")}<span class="tx"><b>${esc(nm(mp))}</b><small>${esc(o?.titolo || o?.sorgente || STATO()[S[mp].state] || "")}</small></span></button>`}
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
    const att = attr(c.rm, "current_activity");
    return S[c.rm].state === "on" && att && !/^power\s*off$/i.test(att) ? t(`Sono su ${em(att)}.`, `I'm on ${em(att)}.`) : t(`È tutto ${em("spento")}.`, `Everything is ${em("off")}.`);
  }
  if (!ok(c.mp)) return t(`${em("Non ti sento")}: controlla la corrente o la rete.`, `${em("I can't hear you")}: check the power or the network.`);
  if (!acceso(c.mp)) return t(`Sono ${em(spe)}.`, `I'm ${em(spe)}.`) + (azione(c, "power") ? " " + t("Tocca e mi accendo.", "Tap and I'll turn on.") : "");
  const o = ora(c), st = S[c.mp].state, dove = o.app?.n || o.sorgente || "", su = dove ? t(" su ", " on ") + esc(dove) : "";
  const muto = attr(c.mp, "is_volume_muted") ? " " + t("Sono senza audio.", "I'm muted.") : "";
  if (st === "paused") return (o.titolo ? t(`${em("In pausa")} su «${esc(o.titolo)}»`, `${em("Paused")} on «${esc(o.titolo)}»`) : t(`Sono ${em("in pausa")}`, `I'm ${em("paused")}`) + su) + "." + muto;
  if (o.titolo) return t(`Sto mostrando ${em("«" + o.titolo + "»")}`, `I'm showing ${em("«" + o.titolo + "»")}`) + su + "." + muto;
  if (dove) return t(`Sono ${acc} su ${em(dove)}.`, `I'm on ${em(dove)}.`) + muto;
  return t(`Sono ${em(acc)}.`, `I'm ${em("on")}.`) + muto;
}
function sempliceTv(k) {
  const c = ctx(k);
  if (!c.mp) { const att = attr(c.rm, "current_activity"); return !ok(c.rm) ? t("Non raggiungibile", "Unavailable") : S[c.rm].state === "on" && att && !/^power\s*off$/i.test(att) ? att : STATO().off; }
  if (!ok(c.mp)) return STATO().unavailable;
  if (!acceso(c.mp)) return STATO().off;
  const o = ora(c), st = S[c.mp].state;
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
  const na = appNascoste(k), L = apps(ctx(k)).filter(x => !na.includes(x.nome)), P = LAYOUT.mdPref?.[k];
  if (Array.isArray(P)) return P.map(n => L.find(x => x.nome === n)).filter(Boolean);
  const cat = L.filter(x => x.app); return (cat.length ? cat : L).slice(0, 8);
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
  const k = PK, na = appNascoste(k), tutte = apps(ctx(k)).filter(x => !na.includes(x.nome)), scelte = prefTv(k).map(x => x.nome), proprie = Array.isArray(LAYOUT.mdPref?.[k]);
  return `<div class="sh-head"><div><h3>⭐ ${t("App preferite", "Favourite apps")}</h3><div class="small muted">${esc(nm(k))} · ${t("vale per tutta la casa", "for the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <p class="small muted" style="margin:0 2px 12px;line-height:1.45">${t("Tocca le app da avere nella scheda grande della TV: compaiono nell'ordine in cui le scegli.", "Tap the apps to keep on the TV's big card: they show in the order you pick them.")}${proprie ? "" : " " + t("Adesso sono automatiche: quelle che conosco, fino a otto.", "Right now they're automatic: the ones I know, up to eight.")}</p>
    <div class="og2aps og2pk">${tutte.map(x => { const i = scelte.indexOf(x.nome); return `<button class="md1ap ${i >= 0 ? "sel" : ""}" data-act="ogTvPrefT" data-v="${esc(x.nome)}" aria-pressed="${i >= 0}">${logo(x.app, x.nome)}${i >= 0 && proprie ? `<i class="og2n">${i + 1}</i>` : ""}<small>${i >= 0 ? "★ " : "☆ "}${esc(x.nome)}</small></button>`; }).join("")}</div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="ogTvPrefOk">✓ ${t("Fatto", "Done")}</button>${proprie ? `<button class="btn" data-act="ogTvPrefAuto">✨ ${t("Automatiche", "Automatic")}</button>` : ""}</div>`;
}
const salvaPref = (k, L, msg) => cambia(l => { const M = { ...(l.mdPref || {}) }; if (L) M[k] = L; else delete M[k]; if (Object.keys(M).length) l.mdPref = M; else delete l.mdPref; }, msg);
registra("tv", {
  nome: () => t("TV e box", "TVs and boxes"), icona: "📺", ordine: 70, pagina: "media", soloVivo: true,
  elenco: chiavi, esiste: id => chiavi().includes(id),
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
  cambia(l => { const T = JSON.parse(JSON.stringify(l.mdTasti || {})); T[id] = { ...(T[id] || {}) }; if (v) T[id][k] = v; else delete T[id][k]; if (!Object.keys(T[id]).length) delete T[id]; l.mdTasti = T; },
    v ? "💾 " + NOMI()[k] + " → " + v : "↺ " + NOMI()[k]);
}

Object.assign(ACT, {
  mdSel: el => { sSet("md_tv", el.dataset.id); render(true); },
  mdVai: el => { sSet("md_tv", el.dataset.id); go("media"); },
  mdK: el => { const f = azione(ctx(el.dataset.id), el.dataset.k); if (f) f(); },
  mdMp: el => svc("media_player", el.dataset.v, {}, { entity_id: el.dataset.id }),
  mdNum: () => { MD.num = !MD.num; render(true); },
  mdApp: el => { const c = ctx(el.dataset.id), x = (APPV[el.dataset.id] || [])[+el.dataset.i]; if (x) apri(c, x); },
  mdAtt: el => { vibra(); svc("remote", "turn_on", { activity: el.dataset.v }, { entity_id: el.dataset.id }).then(() => toast("▶ " + el.dataset.v)).catch(() => {}); },
  mdTv: el => tvSi(el.dataset.id, el.dataset.v === "1"),
  mdTvAdd: () => scegli({ titolo: "📺 " + t("Una TV che non ho riconosciuto", "A TV I didn't recognise"), sotto: t("Scegli il lettore: lo sposto dalla pagina Musica a questa.", "Pick the player: I move it from the Music page to this one."),
    filtro: id => id.startsWith("media_player.") && !isTV(id), auto: false, attuale: null, onPick: id => { if (id && id !== "none") tvSi(id, true); } }),
  mdAppNa: el => { const k = el.dataset.id, n = el.dataset.v, via = appNascoste(k).includes(n);
    cambia(l => { const M = { ...(l.mdApp || {}) }, s = new Set(M[k] || []); via ? s.delete(n) : s.add(n); if (s.size) M[k] = [...s]; else delete M[k]; if (Object.keys(M).length) l.mdApp = M; else delete l.mdApp; },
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
