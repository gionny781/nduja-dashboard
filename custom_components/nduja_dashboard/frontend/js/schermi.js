/* 'Nduja Dashboard — una TV sola invece dei doppioni (0.8.51). Solo riconoscimento, niente disegni: lo usano Media (pages/media.js) e Film e TV (pages/film.js).
   La stessa TV può arrivare in Home Assistant da più integrazioni (Android TV Remote, Cast, ADB, Alexa, Music Assistant…). Qui i lettori della
   stessa TV diventano un gruppo: si vede il «principale» (quello con più comandi), gli altri sono «collegati» e danno il titolo in onda e la copertina.
   Unisco da solo SOLO quando è sicuro: stesso dispositivo, stesso indirizzo di rete (MAC), oppure stesso nome e stessa stanza o stesso modello,
   sempre tra integrazioni diverse e senza dubbi (due candidati = nessuna unione). Il resto lo decide l'amministratore in ✏️.
   Scelte della casa: mdUnite { lettore: lettore } (sono la stessa TV), mdSep ["a|b"] (non lo sono: separate), mdPrinc [lettori principali],
   mdAdb { schermo: lettore ADB | "none" } (il lettore ADB confermato: è sempre collegato), mdTv { lettore: true } rimette quelli lasciati fuori. */
import { S, REG, DEVICES, LAYOUT, attr, ents, areaOf, isTV, memoVer, nm, nmHA, ok, remotoDi } from "./core.js";

const plat = id => REG[id]?.platform || "", dev = id => DEVICES[REG[id]?.device] || null;
const norma = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** la chiave di una coppia, uguale nei due versi */
export const coppia = (a, b) => [a, b].sort().join("|");

/* ---------- «idle» non è una TV accesa ----------
   Con Cast, Jellyfin, Alexa e Music Assistant «idle» vuol dire «non sto facendo niente» (anche a TV spenta). Con Android TV, Apple TV e le altre è accesa davvero. */
const IDLE_FERMO = ["jellyfin", "cast", "alexa_media", "alexa_devices", "music_assistant"];
export const fermo = id => S[id]?.state === "idle" && IDLE_FERMO.includes(plat(id));

/* ---------- lettori che non sono TV ----------
   Le app Jellyfin aperte su browser, telefoni e computer e gli schermi «Dashboard display» di Music Assistant */
const DA_TV = /\btv\b|smart\s*tv|webos|tizen|roku|fire\s*(tv|os)|shield|chromecast|bravia|kodi|xbox|playstation|decoder/i;
const DA_ALTRO = /\b(chrome|chromium|firefox|safari|edge|opera|brave|vivaldi|browser|iphone|ipad|ios|ipados|macos|macbook|windows|linux|pixel|galaxy|telefono|phone|tablet|mobile|desktop|laptop)\b|jellyfin\s*(web|android|media\s*player)\b/i;
/** lasciato fuori dalle TV da solo? Chi lo vuole lo rimette con ＋ (LAYOUT.mdTv[id] = true) */
export function fuoriTv(id) {
  if (LAYOUT.mdTv?.[id] === true) return false;
  const s = nmHA(id) + " " + (dev(id)?.model || "") + " " + (dev(id)?.name || "");
  if (plat(id) === "jellyfin") return DA_ALTRO.test(s) && !DA_TV.test(s);
  return plat(id) === "music_assistant" && /dashboard\s*display/i.test(s);
}
/** quelli lasciati fuori adesso (per dirlo in ✏️) */
export const lasciatiFuori = memoVer(() => ents("media_player", id => isTV(id) && fuoriTv(id)));

/* ---------- i gruppi ---------- */
/* il sistema della TV: due sistemi diversi sono due apparecchi, anche con lo stesso nome (la Samsung e la Apple TV del soggiorno) */
const SISTEMA = { samsungtv: "tizen", webostv: "webos", apple_tv: "apple", roku: "roku", vizio: "vizio", panasonic_viera: "viera", ps4: "ps", xbox: "xbox", androidtv_remote: "android", androidtv: "android", braviatv: "android", philips_js: "android", firetv: "fire" };
const candidati = () => ents("media_player", id => isTV(id) && plat(id) !== "jellyfin" && !fuoriTv(id));
const stessoNome = (a, b) => { const n = norma(nmHA(a)); return !!n && (n === norma(nmHA(b)) || norma(nm(a)) === norma(nm(b))); };
const stesse = (a, b) => { const x = areaOf(a), y = areaOf(b); return !!x && x === y; };
const lontane = (a, b) => { const x = areaOf(a), y = areaOf(b); return !!x && !!y && x !== y; };
const stessoModello = (a, b) => { const x = norma(dev(a)?.model), y = norma(dev(b)?.model); return !!x && x === y; };
const diverse = (a, b) => { const x = SISTEMA[plat(a)], y = SISTEMA[plat(b)]; return (!!x && !!y && x !== y) || (attr(a, "device_class") === "receiver") !== (attr(b, "device_class") === "receiver"); };
/** quanti comandi ha: il più alto è il principale. Se non risponde lascia il posto solo a un altro lettore che comanda davvero la TV (per esempio ADB) */
function comandi(id) {
  const p = plat(id); let n = (LAYOUT.mdPrinc || []).includes(id) ? 1e4 : 0;
  if (SISTEMA[p]) n += 100; if (p === "androidtv") n -= 20;   // il telecomando di Android TV Remote risponde prima di quello di ADB
  if (!ok(id)) n -= 90;
  if (remotoDi(id)) n += 30; if (attr(id, "device_class") === "tv") n += 10;
  return n + (attr(id, "supported_features") || 0).toString(2).replace(/0/g, "").length / 100;
}
const GRUPPI = memoVer(() => {
  const C = candidati(), g = new Map(C.map(id => [id, [id]])), SEP = new Set(LAYOUT.mdSep || []);
  const unisci = (a, b, forza) => {
    const A = g.get(a), B = g.get(b); if (!A || !B || A === B) return;
    if (!forza && A.some(x => B.some(y => SEP.has(coppia(x, y)) || !plat(x) || !plat(y) || plat(x) === plat(y)))) return;
    const M = [...A, ...B]; M.forEach(x => g.set(x, M));
  };
  for (const [a, b] of Object.entries(LAYOUT.mdUnite || {})) unisci(a, b, true);
  for (const [k, a] of Object.entries(LAYOUT.mdAdb || {})) unisci(k, a, true);
  const coppie = f => { for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) if (f(C[i], C[j])) unisci(C[i], C[j]); };
  coppie((a, b) => !!REG[a]?.device && REG[a].device === REG[b]?.device);
  coppie((a, b) => !!dev(a)?.mac && dev(a).mac === dev(b)?.mac);
  /* per nome: solo se da tutte e due le parti c'è un candidato solo per integrazione e nessuno sta in un'altra stanza */
  const vicini = a => C.filter(x => x !== a && stessoNome(a, x) && !lontane(a, x));
  const chiaro = a => { const V = [a, ...vicini(a)]; return new Set(V.map(plat)).size === V.length && !V.some(x => V.some(y => lontane(x, y))); };
  coppie((a, b) => plat(a) !== plat(b) && stessoNome(a, b) && !lontane(a, b) && (stesse(a, b) || stessoModello(a, b)) && !diverse(a, b) && chiaro(a) && chiaro(b)
    && !g.get(a).some(x => g.get(b).some(y => lontane(x, y) || diverse(x, y))));
  const out = new Map();
  for (const M of new Set(g.values())) { const P = [...M].sort((a, b) => comandi(b) - comandi(a) || a.localeCompare(b)); P.forEach(x => out.set(x, P)); }
  return out;
});
/** il gruppo di un lettore, dal principale in poi (da solo se non è unito a niente) */
export const gruppoTv = id => GRUPPI().get(id) || [id];
/** il lettore che rappresenta quella TV */
export const principale = id => gruppoTv(id)[0];
/** gli altri lettori della stessa TV (solo per il principale: gli altri, aperti da un collegamento vecchio, restano com'erano) */
export const collegati = id => principale(id) === id ? gruppoTv(id).slice(1) : [];
/** le TV, una per apparecchio (senza i lettori di Jellyfin) */
export const tvUniche = memoVer(() => [...new Set([...GRUPPI().values()].map(G => G[0]))]);
export const separati = (a, b) => (LAYOUT.mdSep || []).includes(coppia(a, b));
/** una scelta salvata per uno schermo: la sua, altrimenti quella di un lettore collegato (chi l'aveva fatta prima dell'unione la ritrova) */
export function sceltaDi(mappa, k) {
  const M = LAYOUT[mappa]; if (!M) return undefined;
  if (M[k] != null) return M[k];
  const x = collegati(k).find(id => M[id] != null); return x ? M[x] : undefined;
}
/** scrive (o toglie, con null) una scelta per uno schermo dentro la copia l di LAYOUT */
export function scriviScelta(l, mappa, k, v) {
  const M = { ...(l[mappa] || {}) };
  if (v != null) M[k] = v; else [k, ...collegati(k)].forEach(x => delete M[x]);
  if (Object.keys(M).length) l[mappa] = M; else delete l[mappa];
}

/** «Sono la stessa TV?»: coppie che si somigliano ma non abbastanza per unirle da solo, e su cui non hai ancora risposto */
export const proposteUnione = memoVer(() => {
  const T = tvUniche(), out = [];
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const A = gruppoTv(T[i]), B = gruppoTv(T[j]);
    const va = A.some(a => B.some(b => plat(a) && plat(b) && plat(a) !== plat(b) && !diverse(a, b) && !lontane(a, b) && (stessoNome(a, b) || (stesse(a, b) && stessoModello(a, b)))));
    if (va && !A.some(a => B.some(b => separati(a, b) || diverse(a, b) || plat(a) === plat(b)))) out.push([T[i], T[j]]);
  }
  return out;
});

/* ---------- il lettore ADB (integrazione Android Debug Bridge) della stessa TV ----------
   Lo cerco tra tutti, anche se è nascosto in Home Assistant o tolto dalla plancia. Lo propongo, lo conferma l'utente. */
export function somigliaAdb(k, adb, tutti) {
  const perche = []; let p = 0; const d1 = REG[k]?.device, d2 = REG[adb]?.device;
  if (d1 && d1 === d2) { p += 10; perche.push("dispositivo"); }
  else if (dev(k)?.mac && dev(k).mac === dev(adb)?.mac) { p += 10; perche.push("rete"); }
  if (norma(nm(k)) === norma(nm(adb)) || stessoNome(k, adb)) { p += 4; perche.push("nome"); }
  if (stessoModello(k, adb)) { p += 2; perche.push("modello"); }
  if (stesse(k, adb)) { p += 2; perche.push("stanza"); }
  const qui = [attr(k, "app_id"), attr(remotoDi(k), "current_activity")].filter(Boolean).map(String), la = String(attr(adb, "app_id") || "");
  if (ok(adb) && la && qui.includes(la)) { p += 2; perche.push("app"); }
  if (tutti === 1) p += 1;
  if (lontane(k, adb)) p -= 4;
  return { p, perche };
}
