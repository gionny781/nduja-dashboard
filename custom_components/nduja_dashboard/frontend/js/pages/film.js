/* 🎬 Film e TV (0.8.16): la libreria video di Jellyfin attraverso Home Assistant.
   Tutto passa dall'integrazione ufficiale Jellyfin già collegata in Home Assistant (jellyfin.py): niente indirizzi, chiavi, sensori o script.
   - Linguette (ricordate per dispositivo, sGet «jfTab»): Film e serie, TV in diretta (se Jellyfin ce l'ha), Download (se c'è qBittorrent).
   - Film e serie: «Continua a guardare», «Aggiunti di recente», poi tutte le locandine a pagine (filtri, generi, ordine, ricerca).
   - Scheda del titolo (foglio dal basso): sfondo, locandina, dati, trama, episodi per stagione col prossimo già scelto, «Dove vuoi guardarlo?».
   - «Guarda su»: le TV abbinate al loro lettore Jellyfin (LAYOUT.jfTv = { tv: lettore | "none" }, proposta automatica per stanza, nome o marca:
     se la TV è spenta la accende, apre l'app Jellyfin e aspetta che compaia), i lettori Jellyfin aperti, questo dispositivo (Jellyfin nel browser).
   - In riproduzione: in cima alla pagina e nella Home (HOME_EXTRA.film); la scheda «Media» della Home non ripete la stessa TV.
   - Download (facoltativo): qBittorrent ufficiale, entità trovate dal registro (piattaforma e chiave di traduzione), mai per nome.
   Scelte della casa (✏️, solo amministratori): jfTv, jfServer (con più server Jellyfin), jfDisco (sensore dello spazio dei media).
   🟢 Emby (0.8.42): la stessa pagina con un server Emby (INFO().server.tipo === "emby"). Indirizzo e chiave API li scrive l'amministratore
   (foglio «Collega Emby», la chiave resta in Home Assistant: jellyfin.py); se Emby è già nella configurazione YAML di Home Assistant si collega con un tocco.
   L'integrazione Emby di Home Assistant non sa far partire un titolo, quindi «Guarda su» e «In riproduzione» usano le sessioni di Emby
   (jf_sessioni, jf_play, jf_comando) invece dei lettori di Home Assistant; le TV si abbinano al nome del dispositivo in Emby (LAYOUT.embyTv = { tv: nome | "none" }).
   Con Jellyfin e Emby insieme vale jfServer ("emby" per Emby); chi ha solo Jellyfin non vede differenze. */
import { S, REG, DEVICES, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, AREAS, t, esc, nm, ok, attr, areaOf, card, empty, page, svc, ws, sGet, sSet,
  toast, render, isAdmin, openSheet, closeSheet, sicuro, idsDi, tutteLeEntita, memoGen, fnum, LOC, hhmm, ready, conn as connessione, apriFuori } from "../core.js";
import { cambia, scegli } from "../edit.js";
import { tvUniche, gruppoTv } from "../schermi.js";
import { apriApp, accendi, schermoAcceso } from "./media.js";
import { funzione } from "../integrazioni.js";

const PLAY_MEDIA = 512;
const JF_ANDROID = "org.jellyfin.androidtv";
const EMBY_ANDROID = "tv.emby.embyatv";

/* ================= dati da Home Assistant (con cache e errori) ================= */
const MEM = new Map();
/** valore caricato da fn(), tenuto per ttl ms; dopo un errore riprova tra 30 s. { v, err, loading } */
function dato(k, ttl, fn) {
  let x = MEM.get(k); const ora = Date.now();
  if (!x || (!x.loading && ora - x.t > (x.err ? 30000 : ttl))) {
    /* dati vecchi di ore: non li mostro mentre arrivano i nuovi (gli indirizzi firmati delle immagini durano 24 ore) */
    const prima = x && ora - x.t < 12 * 3600e3 ? x.v : undefined; x = { v: prima, err: null, t: ora, loading: true }; MEM.set(k, x);
    fn().then(v => MEM.set(k, { v, err: null, t: Date.now(), loading: false }), e => { console.warn("nduja jf", k, e); MEM.set(k, { v: prima, err: e, t: Date.now(), loading: false }); }).finally(() => render());
  }
  return x;
}
const dimentica = pre => { for (const k of [...MEM.keys()]) if (k.startsWith(pre)) MEM.delete(k); };
/* Home Assistant riavviato (connessione ripresa): le firme delle immagini non valgono più, ricarico tutto.
   Così il browser non chiede immagini con firme scadute (Home Assistant le conterebbe come accessi sbagliati) */
ready.then(() => connessione?.addEventListener?.("ready", () => { MEM.clear(); Object.assign(CAT, { k: "", items: [], totale: null, err: null, t: 0, seq: (CAT.seq || 0) + 1, loading: false }); render(); })).catch(() => {});
/** c'è l'integrazione Jellyfin? (una sua entità nel registro: crea sempre almeno il sensore dei client attivi) */
const haJellyfin = memoGen(() => tutteLeEntita().some(id => REG[id]?.platform === "jellyfin"));
/** messaggio chiaro per un errore dei comandi jf_* */
function erroreTesto(e) {
  const c = e?.code || "", w = INFO()?.server?.web || "", N = NOME();
  if (c === "jf_spento") return t(`${N} non risponde${w ? " (" + w + ")" : ""}. È acceso e raggiungibile da Home Assistant?`, `${N} isn't answering${w ? " (" + w + ")" : ""}. Is it on and reachable from Home Assistant?`);
  if (c === "jf_token" && EMBY()) return t("Emby non accetta più la chiave API. Creane una nuova in Emby (Impostazioni → Avanzate → Chiavi API) e scrivila in ✏️ Modifica → Emby.", "Emby no longer accepts the API key. Create a new one in Emby (Settings → Advanced → API Keys) and enter it in ✏️ Edit → Emby.");
  if (c === "jf_token") return t("Jellyfin non accetta più l'accesso di Home Assistant. In Home Assistant: Impostazioni → Dispositivi e servizi → Jellyfin → ⋮ → Riconfigura, e rimetti la password.", "Jellyfin no longer accepts Home Assistant's login. In Home Assistant: Settings → Devices & services → Jellyfin → ⋮ → Reconfigure, and enter the password again.");
  if (c === "jf_permesso") return t(`L'utente di ${N} collegato a Home Assistant non può vedere questa parte della libreria.`, `The ${N} user linked to Home Assistant can't see this part of the library.`);
  if (c === "jf_cambiato") return t("L'integrazione Jellyfin di Home Assistant è cambiata e questa versione di 'Nduja non riesce più a leggerla: aggiorna 'Nduja.", "Home Assistant's Jellyfin integration has changed and this version of 'Nduja can't read it any more: update 'Nduja.");
  if (c === "unknown_command") return t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja.", "Restart Home Assistant to finish updating 'Nduja.");
  if (c === "jf_non_trovato") return t(`Questo titolo non c'è più in ${N}.`, `This title is no longer in ${N}.`);
  return t(`${N} non ha risposto bene: `, `${N} didn't answer properly: `) + (e?.message || c || "?");
}
/* 0.8.42: lo chiedo sempre (senza server risponde subito { server: null }): Emby non lascia entità in Home Assistant da cui capire che c'è */
const INFO = () => dato("info", 5 * 60000, () => ws({ type: "nduja_dashboard/jf_info" })).v;
/** il server in uso è Emby? */
const EMBY = () => INFO()?.server?.tipo === "emby";
const NOME = () => EMBY() ? "Emby" : "Jellyfin";
/** c'è un server: Jellyfin (dalle entità) o Emby (da jf_info; ricordato per dispositivo se Emby è spento un momento) */
const haServer = () => haJellyfin() || (INFO()?.servers || []).some(x => x.tipo === "emby") || sGet("jfE") === "1";
const infoStato = () => MEM.get("info") || {};
/* la pagina resta nel menu anche quando Jellyfin è spento un momento: ricordo che c'era (per questo dispositivo) */
function libreriaVideo() {
  const i = INFO();
  if (i?.server) { const si = !!(i.film || i.serie || i.tv > 0); if (sGet("jfC") !== (si ? "1" : "0")) sSet("jfC", si ? "1" : "0");
    const e = i.server.tipo === "emby" ? "1" : "0"; if ((sGet("jfE") || "0") !== e) sSet("jfE", e); return si; }
  if (i && !i.server && sGet("jfE") === "1") sSet("jfE", "0");
  /* Jellyfin c'è ma risponde con un errore: la pagina resta nel menu col messaggio (prima spariva senza dire niente, 0.8.16.2).
     Jellyfin spento: solo se su questo dispositivo la pagina c'era già (un momento di pausa del server non la fa comparire a chi non ha film) */
  const e = infoStato().err;
  return haServer() && i === undefined && !!e && (sGet("jfC") === "1" || e.code !== "jf_spento");
}

/* ================= lettori, TV e abbinamenti ================= */
const ha = (id, f) => ((+attr(id, "supported_features") || 0) & f) === f;
/** tutti i lettori dell'integrazione Jellyfin (anche quelli chiusi adesso) */
const lettoriJf = () => idsDi("media_player").filter(id => REG[id]?.platform === "jellyfin");
/** pronto a ricevere un titolo: c'è (l'app è aperta) e accetta comandi; le sessioni fantasma hanno supported_features 0 */
const pronto = id => !!id && ok(id) && ha(id, PLAY_MEDIA);
/** le TV della plancia (pagina Media) che possono avere l'app Jellyfin */
/* una voce per TV (0.8.51, schermi.js); se avevi abbinato tu un altro lettore della stessa TV, resta quello */
const tvs = () => tvUniche().flatMap(k => { const L = gruppoTv(k).filter(id => LAYOUT.jfTv?.[id] || LAYOUT.embyTv?.[id]); return L.length ? L : [k]; }).sort((a, b) => nm(a).localeCompare(nm(b), LOC));
const parole = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(w => w.length > 2 && !["jellyfin", "media", "player", "the", "app", "tizen"].includes(w));
/** quanto un lettore Jellyfin sembra quella TV: stessa stanza, stesso dispositivo, parole del nome, marca e modello in comune */
function somiglia(tv, jp) {
  const dT = DEVICES[REG[tv]?.device] || {}, dJ = DEVICES[REG[jp]?.device] || {};
  let p = 0;
  if (areaOf(tv) && areaOf(tv) === areaOf(jp)) p += 5;
  const A = new Set([...parole(nm(tv)), ...parole(tv.split(".")[1]), ...parole(dT.name)]), M = new Set([...parole(dT.maker), ...parole(dT.model)]);
  const B = [...new Set([...parole(nm(jp)), ...parole(jp.split(".")[1]), ...parole(dJ.name), ...parole(dJ.model)])];
  for (const w of B) { if (A.has(w) && w !== "tv") p += 3; else if (M.has(w)) p += 3; }
  if (/\btv\b|android|google|fire|shield|webos|tizen|roku|bravia|chromecast/i.test(nm(jp) + " " + (dJ.model || ""))) p += 1;
  if (pronto(jp)) p += .5;   // due lettori con lo stesso nome (l'app reinstallata ne crea uno nuovo): vince quello che risponde (0.8.16.1)
  return p;
}
/** proposte automatiche: a ogni TV il lettore che le somiglia di più (almeno 3 punti), senza dare lo stesso lettore a due TV */
const proposte = memoGen(() => {
  const T = tvs(), J = lettoriJf(), out = {}, scelti = new Set(Object.values(LAYOUT.jfTv || {}));
  const coppie = [];
  for (const tv of T) { if (LAYOUT.jfTv?.[tv]) continue; for (const jp of J) if (!scelti.has(jp)) { const p = Math.max(...gruppoTv(tv).map(x => somiglia(x, jp))); if (p >= 3) coppie.push([p, tv, jp]); } }
  /* con una sola TV e un solo lettore «da TV» basta anche meno */
  if (!coppie.length && T.length === 1 && !LAYOUT.jfTv?.[T[0]]) { const J2 = J.filter(jp => !scelti.has(jp) && somiglia(T[0], jp) >= 1); if (J2.length === 1) coppie.push([1, T[0], J2[0]]); }
  const usati = new Set();
  for (const [, tv, jp] of coppie.sort((a, b) => b[0] - a[0])) if (!out[tv] && !usati.has(jp)) { out[tv] = jp; usati.add(jp); }
  return out;
});
/** il lettore Jellyfin di una TV: quello scelto in ✏️, altrimenti la proposta automatica; null con «nessuno» */
function lettoreTv(tv) {
  const v = LAYOUT.jfTv?.[tv];
  if (v === "none") return null;
  if (v) return S[v] ? gemello(v) : null;
  return gemello(proposte()[tv] || null);
}
/** il lettore che risponde davvero (0.8.16.1): quello scelto, oppure, se non risponde, un altro lettore Jellyfin con lo stesso nome che risponde.
    Reinstallando l'app Jellyfin sulla TV, Home Assistant crea un lettore nuovo con lo stesso nome (tv_cucina_5 → tv_cucina_6) e quello abbinato resta spento. */
function gemello(jp) {
  if (!jp || pronto(jp)) return jp;
  const n = String(nm(jp)).trim().toLowerCase();
  return lettoriJf().find(x => x !== jp && pronto(x) && String(nm(x)).trim().toLowerCase() === n) || jp;
}
/** le TV abbinate a un lettore Jellyfin */
const tvAbbinate = () => tvs().filter(lettoreTv);
/** la TV di un lettore Jellyfin (se è abbinato) */
const tvDi = jp => tvs().find(tv => lettoreTv(tv) === jp) || null;
/* per la pagina Media: un lettore Jellyfin abbinato non è uno schermo in più; la TV che mostra un titolo di Jellyfin la mostra «In riproduzione» */
VISTE.jfAbbinato = id => REG[id]?.platform === "jellyfin" && !!tvDi(id);
/** il lettore Jellyfin della TV k, se è abbinata (per la pagina Media: titolo e copertina) */
VISTE.jfDi = k => { const tv = tvs().find(x => gruppoTv(x).includes(k)); return tv ? lettoreTv(tv) : null; };
VISTE.jfCopre = id => {
  if (EMBY()) { const n = lettoreTvEmby(id), x = n && sessioneDi(n); return !!x?.gioca && !x.gioca.musica; }
  if (REG[id]?.platform === "jellyfin") return gioca(id); const jp = lettoreTv(id); return !!jp && gioca(jp); };

/* ================= Emby: sessioni e TV (0.8.42) ================= */
const SES = { v: null, noti: [], t: 0, at: 0, k: "", loading: false };
/** le sessioni di Emby che ricevono video; le chiede al massimo ogni 10 s (2 s con «presto», mentre aspetto che l'app si apra sulla TV) */
function sessioni(presto = false) {
  if (!EMBY()) return [];
  const ora = Date.now();
  if (!SES.loading && ora - SES.t > (presto ? 2000 : document.hidden ? 60000 : 10000)) {
    SES.loading = true; SES.t = ora;
    ws({ type: "nduja_dashboard/jf_sessioni" }).then(r => {
      const L = r?.sessioni || [], k = JSON.stringify(L.map(x => [x.id, x.nome, x.gioca && [x.gioca.id, x.gioca.pausa, x.gioca.musica]]));
      const prima = SES.k; Object.assign(SES, { v: L, noti: r?.noti || [], k, at: Date.now() }); if (k !== prima) render();
    }, e => console.warn("nduja emby sessioni", e)).finally(() => { SES.loading = false; });
  }
  return SES.v || [];
}
/* con Emby, «In riproduzione» si aggiorna da solo anche se in casa non cambia niente (le sessioni non sono entità) */
setInterval(() => { if (!document.hidden && (UI.page === "film" || UI.page === "home") && EMBY()) sessioni(); }, 10000);
/** la sessione di un dispositivo di Emby (per nome); con più sessioni dello stesso nome, la più recente */
const sessioneDi = nome => sessioni().filter(x => x.nome === nome).sort((a, b) => String(b.ultimo || "").localeCompare(String(a.ultimo || "")))[0] || null;
/** quanto un dispositivo di Emby sembra quella TV: parole del nome, marca e modello in comune, nome «da TV» */
function somigliaEmby(tv, x) {
  const dT = DEVICES[REG[tv]?.device] || {}, A = new Set([...parole(nm(tv)), ...parole(tv.split(".")[1]), ...parole(dT.name)]), M = new Set([...parole(dT.maker), ...parole(dT.model)]);
  let p = 0;
  for (const w of new Set(parole(x.nome + " " + x.client).filter(w => w !== "emby"))) { if (A.has(w) && w !== "tv") p += 3; else if (M.has(w)) p += 3; }
  if (/\btv\b|android ?tv|fire|shield|webos|tizen|roku|bravia|chromecast|apple ?tv/i.test(x.nome + " " + x.client)) p += 1;
  /* marche diverse (un'app Emby «Samsung» non sta sulla Apple TV): meno 2 */
  const marche = str => new Set((String(str).toLowerCase().match(/apple|samsung|\blg\b|sony|android|fire|roku|philips|hisense|xiaomi|tcl/g) || []).map(m => m === "lg" ? "lg" : m));
  const mT = marche([nm(tv), tv, dT.name, dT.maker, dT.model].join(" ")), mE = marche(x.nome + " " + x.client);
  if (mT.size && mE.size && ![...mE].some(m => mT.has(m))) p -= 2;
  return p;
}
/** i dispositivi di Emby conosciuti: aperti adesso e visti in passato (li ricorda Home Assistant), uno per nome */
const dispositiviEmby = () => [...new Map([...SES.noti, ...sessioni()].map(x => [x.nome, { nome: x.nome, client: x.client || "" }])).values()];
/** a ogni TV il dispositivo di Emby che le somiglia di più (almeno 3 punti; con una sola TV e un solo dispositivo «da TV» basta 1) */
function proposteEmby() {
  const T = tvs().filter(tv => !LAYOUT.embyTv?.[tv]), scelti = new Set(Object.values(LAYOUT.embyTv || {})), N = dispositiviEmby().filter(x => !scelti.has(x.nome));
  const coppie = [], out = {}, usati = new Set();
  for (const tv of T) for (const x of N) { const p = Math.max(...gruppoTv(tv).map(y => somigliaEmby(y, x))); if (p >= 3) coppie.push([p, tv, x.nome]); }
  if (!coppie.length && tvs().length === 1 && T.length === 1) { const N2 = N.filter(x => somigliaEmby(T[0], x) >= 1); if (N2.length === 1) coppie.push([1, T[0], N2[0].nome]); }
  for (const [, tv, n] of coppie.sort((a, b) => b[0] - a[0])) if (!out[tv] && !usati.has(n)) { out[tv] = n; usati.add(n); }
  return out;
}
/** il dispositivo di Emby di una TV (nome): scelto in ✏️, altrimenti la proposta; null con «nessuno» */
function lettoreTvEmby(tv) {
  const v = LAYOUT.embyTv?.[tv];
  if (v === "none") return null;
  return v || proposteEmby()[tv] || null;
}

/* ================= barre che scorrono ================= */
/** barra di avanzamento: la larghezza la ricalcola ogni secondo il timer qui sotto, solo sulle barre (niente ridisegni della pagina).
    d: { pos, at (ms), dur, play } per un lettore, oppure { s, e } (ms) per un programma TV */
function barraTempo(d) {
  const a = d.dur != null ? `data-p="${d.pos}" data-u="${d.at}" data-d="${d.dur}" data-g="${d.play ? 1 : 0}"` : `data-s="${d.s}" data-e="${d.e}"`;
  return `<span class="jf1pb"><i ${a} style="width:${larghezza(d).toFixed(2)}%"></i></span>`;
}
function larghezza(d) {
  const ora = Date.now();
  if (d.dur != null) { const p = +d.pos + (d.play ? Math.max(0, (ora - +d.at) / 1000) : 0); return d.dur > 0 ? Math.max(0, Math.min(100, p / d.dur * 100)) : 0; }
  return d.e > d.s ? Math.max(0, Math.min(100, (ora - d.s) / (d.e - d.s) * 100)) : 0;
}
setInterval(() => {
  if (document.hidden) return;
  for (const i of document.querySelectorAll(".jf1pb i[data-d],.jf1pb i[data-s]")) {
    const D = i.dataset, w = D.d != null ? larghezza({ pos: D.p, at: D.u, dur: +D.d, play: D.g === "1" }) : larghezza({ s: +D.s, e: +D.e });
    i.style.width = w.toFixed(2) + "%";
  }
}, 1000);

/* ================= in riproduzione ================= */
/* la musica ascoltata con l'app Jellyfin sta nella pagina Musica, non in «In riproduzione» di Film e TV (0.8.16.1) */
const gioca = id => ["playing", "paused"].includes(S[id]?.state) && !!(attr(id, "media_title") || attr(id, "media_series_title")) && attr(id, "media_content_type") !== "music";
const inCorso = () => EMBY() ? sessioni().filter(x => x.gioca && !x.gioca.musica) : lettoriJf().filter(gioca);
/** una sessione di Emby che sta guardando qualcosa (come riga() per i lettori di Jellyfin) */
function rigaEmby(x, home) {
  const g = x.gioca, dur = +g.durata || 0, play = !g.pausa, at = SES.at || Date.now();
  const pos = Math.min(dur, (+g.pos || 0) + (play ? Math.max(0, (Date.now() - at) / 1000) : 0)), manca = Math.max(0, dur - pos);
  const ep = g.serie ? [g.stagione != null && g.episodio != null ? `S${g.stagione}·E${g.episodio}` : "", g.nome].filter(Boolean).join(" ") : "";
  const tv = tvs().find(k => lettoreTvEmby(k) === x.nome);
  const resta = manca >= 3600 ? Math.floor(manca / 3600) + " h " + Math.round(manca % 3600 / 60) + " min" : Math.max(1, Math.round(manca / 60)) + " min";
  return `<div class="jf1np ${home ? "h" : ""}">
    <span class="jf1npc">${g.immagine ? `<img src="${esc(g.immagine)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<em aria-hidden="true">🎬</em></span>
    <div class="tx"><small>${play ? "▶ " + t("in riproduzione", "playing") : "⏸ " + t("in pausa", "paused")} · ${esc(tv ? nm(tv) : x.nome)}</small>
      <b>${esc(g.serie || g.nome)}</b>${ep ? `<span class="ep">${esc(ep)}</span>` : ""}
      ${dur ? barraTempo({ pos: +g.pos || 0, at, dur, play }) : ""}${dur ? `<span class="mn">${t("mancano ", "") + resta + t("", " left")}${play ? ` · ${t("finisce alle", "ends at")} ${hhmm(Date.now() + manca * 1000)}` : ""}</span>` : ""}</div>
    <div class="jf1nk"><button class="mpc1 big" data-act="jfPP" data-ses="${esc(x.id)}" aria-label="${play ? t("Pausa", "Pause") : t("Riprendi", "Resume")}">${play ? "⏸" : "▶"}</button>
      <button class="mpc1" data-act="jfStop" data-ses="${esc(x.id)}" aria-label="${t("Ferma", "Stop")}">⏹</button></div></div>`;
}
function riga(id, home) {
  const a = S[id].attributes, dur = +a.media_duration || 0, play = S[id].state === "playing";
  const tras = play && a.media_position_updated_at ? Math.max(0, (Date.now() - Date.parse(a.media_position_updated_at)) / 1000) : 0;
  const pos = Math.min(dur, (+a.media_position || 0) + tras), manca = Math.max(0, dur - pos);
  const ep = a.media_series_title ? [a.media_season != null && a.media_episode != null ? `S${a.media_season}·E${a.media_episode}` : "", a.media_title].filter(Boolean).join(" ") : "";
  const tit = a.media_series_title || a.media_title || "", tv = tvDi(id);
  const resta = manca >= 3600 ? Math.floor(manca / 3600) + " h " + Math.round(manca % 3600 / 60) + " min" : Math.max(1, Math.round(manca / 60)) + " min";
  const at = a.media_position_updated_at ? Date.parse(a.media_position_updated_at) : Date.now();
  const barra = dur ? barraTempo({ pos: +a.media_position || 0, at, dur, play }) : "";
  return `<div class="jf1np ${home ? "h" : ""}">
    <span class="jf1npc">${a.entity_picture ? `<img src="${esc(a.entity_picture)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<em aria-hidden="true">🎬</em></span>
    <div class="tx"><small>${play ? "▶ " + t("in riproduzione", "playing") : "⏸ " + t("in pausa", "paused")} · ${esc(tv ? nm(tv) : nm(id))}</small>
      <b>${esc(tit)}</b>${ep ? `<span class="ep">${esc(ep)}</span>` : ""}
      ${barra}${dur ? `<span class="mn">${t("mancano ", "") + resta + t("", " left")}${play ? ` · ${t("finisce alle", "ends at")} ${hhmm(Date.now() + manca * 1000)}` : ""}</span>` : ""}</div>
    <div class="jf1nk"><button class="mpc1 big" data-act="jfPP" data-id="${id}" aria-label="${play ? t("Pausa", "Pause") : t("Riprendi", "Resume")}">${play ? "⏸" : "▶"}</button>
      <button class="mpc1" data-act="jfStop" data-id="${id}" aria-label="${t("Ferma", "Stop")}">⏹</button></div></div>`;
}
const inRiproduzione = (home = false) => { const L = inCorso(), E = EMBY(); return L.length ? `<div class="jf1nps">${L.map(x => E ? rigaEmby(x, home) : riga(x, home)).join("")}</div>` : ""; };
HOME_EXTRA.film = { title: () => t("In riproduzione", "Now playing"), render: () => inCorso().length ? card("🎬 " + t("In riproduzione", "Now playing"), inRiproduzione(true), { link: [t("Film e TV", "Movies & TV"), "film"] }) : "",
  show: () => haServer() && inCorso().length > 0 };

/* ================= catalogo ================= */
/* q: il testo che si sta scrivendo; cerca: quello mandato a Jellyfin, dopo una piccola pausa nella scrittura */
const F = { tipo: sGet("jfTipo") || "tutti", genere: "", q: "", cerca: "", ordine: sGet("jfOrd") || "nome" };
const CAT = { k: "", items: [], totale: null, loading: false, err: null, t: 0, cont: null, generi: [] };
const PAG = 60;
const chiave = () => JSON.stringify([F.tipo, F.genere, F.cerca.trim().toLowerCase(), F.ordine, INFO()?.server?.entry_id]);
function catalogo() {
  const k = chiave();
  if (CAT.k !== k || (Date.now() - CAT.t > 15 * 60000 && !CAT.loading)) Object.assign(CAT, { k, items: [], totale: null, err: null, t: Date.now(), fine: false, seq: (CAT.seq || 0) + 1 });
  if (!CAT.items.length && CAT.totale == null && !CAT.loading && !CAT.err) altri();
  return CAT;
}
function altri() {
  if (CAT.loading || (CAT.totale != null && CAT.items.length >= CAT.totale)) return;
  const seq = CAT.seq, primo = !CAT.items.length;
  CAT.loading = true;
  const m = { type: "nduja_dashboard/jf_items", tipo: F.tipo, ordine: F.ordine, inizio: CAT.items.length, quanti: PAG, conteggi: primo };
  if (F.genere) m.genere = F.genere; if (F.cerca.trim()) m.cerca = F.cerca.trim();
  ws(m).then(r => { if (seq !== CAT.seq) return; CAT.items.push(...(r.items || [])); CAT.totale = r.totale ?? CAT.items.length; CAT.err = null;
      if (r.conteggi) { CAT.cont = r.conteggi; CAT.generi = r.generi || []; } },
    e => { if (seq === CAT.seq) CAT.err = e; })
    .finally(() => { if (seq === CAT.seq) CAT.loading = false; render(); });
}
const ricarica = () => { dimentica("li:"); CAT.t = 0; dimentica("info"); };
const lista = nome => dato("li:" + nome + ":" + (INFO()?.server?.entry_id || ""), 3 * 60000, () => ws({ type: "nduja_dashboard/jf_items", lista: nome }));

/** una locandina; largo: l'immagine orizzontale (riga «Continua a guardare»: l'episodio o lo sfondo del film) */
function locandina(x, largo) {
  const ep = x.tipo === "episodio", pc = x.pct || 0, nome = ep ? x.serie?.nome : x.nome;
  const sotto = ep ? `S${x.stagione ?? "?"}·E${x.episodio ?? "?"} · ${x.nome}` : [x.anno, x.generi?.[0]].filter(Boolean).join(" · ");
  const pic = largo ? (ep ? x.anteprima : x.sfondo) || x.locandina : x.locandina;
  return `<button class="jf1po ${largo ? "lar" : ""}" data-act="jfApri" data-id="${esc(ep ? x.serie?.id : x.id)}" data-ep="${ep ? esc(x.id) : ""}" title="${esc(nome)}">
    <span class="pic">${pic ? `<img src="${esc(pic)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}<em aria-hidden="true">${esc(nome)}</em>
      ${x.voto ? `<i class="rt">★ ${fnum(x.voto, 1)}</i>` : ""}${x.tipo === "serie" ? `<i class="tp">${t("SERIE", "SERIES")}</i>` : ""}
      ${x.visto && !pc ? `<i class="ok" title="${t("visto", "watched")}">✓</i>` : x.tipo === "serie" && x.nonVisti ? `<i class="nv">${x.nonVisti}</i>` : ""}
      ${pc ? `<i class="pg"><b style="width:${Math.min(100, pc).toFixed(1)}%"></b></i>` : ""}</span>
    <b>${esc(nome)}</b><span>${esc(sotto)}</span></button>`;
}
function rigaInCima(nome, titolo, largo) {
  const d = lista(nome), L = d.v?.items || [];
  if (!L.length) return "";
  return `<div class="jf1rh">${titolo}</div><div class="jf1row" role="list">${L.map(x => locandina(x, largo)).join("")}</div>`;
}
function filmSerie() {
  const C = catalogo(), cont = C.cont, i = INFO() || {};
  const chip = (k, l, n) => `<button class="${F.tipo === k ? "on" : ""}" data-act="jfTipo" data-v="${k}" aria-pressed="${F.tipo === k}">${l}${n != null ? ` <i>${n}</i>` : ""}</button>`;
  const chips = [chip("tutti", t("Tutti", "All"), cont ? cont.film + cont.serie : null)];
  if (i.film || cont?.film) chips.push(chip("film", t("Film", "Movies"), cont?.film));
  if (i.serie || cont?.serie) chips.push(chip("serie", t("Serie TV", "TV series"), cont?.serie));
  const ORD = [["nome", t("Titolo", "Title")], ["recenti", t("Aggiunti di recente", "Recently added")], ["voto", t("Voto", "Rating")], ["anno", t("Anno", "Year")]];
  const filtri = `<div class="jf1bar"><div class="jf1chips">${chips.join("")}</div>
    <input class="jf1q" type="search" data-jfq="1" placeholder="🔍 ${t("Cerca un titolo…", "Search a title…")}" value="${esc(F.q)}" autocomplete="off" aria-label="${t("Cerca", "Search")}">
    ${C.generi.length ? `<select class="jf1sel" data-chg="jfGen" aria-label="${t("Genere", "Genre")}"><option value="">${t("Tutti i generi", "All genres")}</option>${C.generi.map(g => `<option ${g === F.genere ? "selected" : ""}>${esc(g)}</option>`).join("")}</select>` : ""}
    <select class="jf1sel" data-chg="jfOrd" aria-label="${t("Ordine", "Order")}">${ORD.map(([k, l]) => `<option value="${k}" ${k === F.ordine ? "selected" : ""}>${l}</option>`).join("")}</select></div>`;
  const filtrato = F.genere || F.cerca.trim();
  const griglia = C.err && !C.items.length ? `<div class="jf1err">⚠️ ${esc(erroreTesto(C.err))} <button class="btn sm" data-act="jfRiprova">↻ ${t("Riprova", "Retry")}</button></div>`
    : !C.items.length ? (C.loading || C.totale == null ? `<div class="jf1grid">${Array.from({ length: 12 }, () => `<span class="jf1po sk"><span class="pic"></span><b></b><span></span></span>`).join("")}</div>`
      : empty(filtrato ? t("Nessun titolo trovato.", "No titles found.") : t(`La libreria è vuota: aggiungi film e serie in ${NOME()} e falli scansionare.`, `The library is empty: add movies and series in ${NOME()} and let it scan them.`)))
    : `<div class="jf1grid">${C.items.map(x => locandina(x)).join("")}</div>
      ${C.items.length < (C.totale || 0) ? `<div id="jf1more" class="jf1more">${C.loading ? `<span class="jf1spin" aria-hidden="true"></span> ${t("Carico…", "Loading…")}` : `<button class="btn" data-act="jfAltri">${t("Mostra altri", "Show more")} (${C.totale - C.items.length})</button>`}</div>` : ""}`;
  const cima = filtrato ? "" : rigaInCima("continua", "⏯ " + t("Continua a guardare", "Continue watching"), true) + rigaInCima("recenti", "🆕 " + t("Aggiunti di recente", "Recently added"));
  return `${cima ? `<section class="card jf1top">${cima}</section>` : ""}
    <section class="card"><div class="ch"><h2>🎞️ ${t("Film e serie", "Movies and series")}</h2><span class="small muted">${C.totale != null ? C.totale + " " + t("titoli", "titles") : ""}</span></div>${filtri}${griglia}</section>`;
}

/* ================= TV in diretta ================= */
const TVQ = { q: "" };
const canali = () => dato("tv:" + (INFO()?.server?.entry_id || ""), 5 * 60000, () => ws({ type: "nduja_dashboard/jf_tv" }));
/** un programma finito: ricarico la guida (al massimo una volta al minuto) */
function guidaScaduta(L) {
  const ora = Date.now(), d = MEM.get("tv:" + (INFO()?.server?.entry_id || ""));
  if (d && !d.loading && ora - d.t > 60000 && L.some(c => c.programma?.fine && Date.parse(c.programma.fine) < ora)) d.t = 0;
}
function tvDiretta() {
  const d = canali(), L = d.v?.canali || [];
  if (d.err && !L.length) return card("📺 " + t("TV in diretta", "Live TV"), `<div class="jf1err">⚠️ ${esc(erroreTesto(d.err))} <button class="btn sm" data-act="jfRiprova">↻ ${t("Riprova", "Retry")}</button></div>`);
  if (!d.v) return card("📺 " + t("TV in diretta", "Live TV"), `<div class="jf1tv">${Array.from({ length: 6 }, () => `<span class="jf1ch sk"><span class="jf1lg"></span><span class="tx"><b></b><span></span></span></span>`).join("")}</div>`);
  guidaScaduta(L);
  const q = TVQ.q.trim().toLowerCase();
  const num = c => { const n = parseFloat(String(c.numero).replace(",", ".")); return isNaN(n) ? 1e9 : n; };
  const V = L.filter(c => !q || c.nome.toLowerCase().includes(q) || (c.programma?.nome || "").toLowerCase().includes(q)).sort((a, b) => num(a) - num(b) || a.nome.localeCompare(b.nome, LOC));
  return `<section class="card"><div class="ch"><h2>📺 ${t("TV in diretta", "Live TV")}</h2><span class="small muted">${L.length} ${t("canali", "channels")}</span></div>
    <div class="jf1bar"><input class="jf1q" type="search" data-jfq="tv" placeholder="🔍 ${t("Cerca canale o programma…", "Search channel or show…")}" value="${esc(TVQ.q)}" autocomplete="off" aria-label="${t("Cerca", "Search")}"></div>
    ${V.length ? `<div class="jf1tv">${V.map(c => {
      const p = c.programma, s = p?.inizio ? Date.parse(p.inizio) : 0, e = p?.fine ? Date.parse(p.fine) : 0;
      return `<button class="jf1ch" data-act="jfCanale" data-id="${esc(c.id)}"><span class="jf1lg">${c.logo ? `<img src="${esc(c.logo)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<em aria-hidden="true">${esc(c.nome.slice(0, 3))}</em></span>
        <span class="tx"><small>${c.numero ? esc(c.numero) + " · " : ""}${esc(c.nome)}</small><b>${esc(p?.nome || t("Nessuna guida", "No guide"))}</b>
          ${p && s ? `<span>${hhmm(s)}–${hhmm(e)}</span>${barraTempo({ s, e })}` : ""}</span></button>`; }).join("")}</div>`
      : empty(t("Nessun canale trovato.", "No channels found."))}
    <p class="small muted" style="margin-top:10px">${t("Tocca un canale e scegli dove guardarlo.", "Tap a channel and choose where to watch it.")}</p></section>`;
}

/* ================= Download (qBittorrent, facoltativo) ================= */
const QB_K = ["current_status", "connection_status", "download_speed", "upload_speed", "all_torrents", "active_torrents", "inactive_torrents", "paused_torrents", "errored_torrents", "alternative_speed"];
/** le entità di qBittorrent dal registro: per chiave di traduzione, altrimenti dalla fine dell'entity_id (nomi in inglese) */
const qb = memoGen(() => {
  const o = {};
  for (const id of tutteLeEntita()) {
    if (REG[id]?.platform !== "qbittorrent" || REG[id]?.hidden) continue;
    const k = REG[id].tk && QB_K.includes(REG[id].tk) ? REG[id].tk : QB_K.find(x => id.endsWith("_" + x) || (x === "alternative_speed" && id.startsWith("switch.")));
    if (k && !o[k]) o[k] = id;
  }
  return o;
});
const haQb = () => Object.keys(qb()).length > 0;
function velocita(id) {
  if (!ok(id)) return "—";
  const v = +S[id].state, u = attr(id, "unit_of_measurement") || "";
  return isNaN(v) ? esc(S[id].state) : fnum(v, v >= 100 ? 0 : 1) + " " + esc(u);
}
function download() {
  const Q = qb(), n = k => Q[k] && ok(Q[k]) ? S[Q[k]].state : "—", alt = Q.alternative_speed, altOn = S[alt]?.state === "on";
  const conn = Q.connection_status ? S[Q.connection_status]?.state : null, err = +n("errored_torrents") || 0;
  const STATO = { downloading: t("sta scaricando", "downloading"), seeding: t("sta condividendo", "seeding"), idle: t("fermo", "idle"), up_down: t("scarica e condivide", "up and down") };
  const disco = LAYOUT.jfDisco && S[LAYOUT.jfDisco] ? (() => {
    const id = LAYOUT.jfDisco, v = +S[id].state, u = attr(id, "unit_of_measurement") || "", pc = u === "%" && !isNaN(v), usato = /use|uso|used|usat/i.test(id + " " + nm(id));
    return `<div class="jf1dk"><div class="row between"><b>💽 ${t("Disco dei media", "Media disk")}</b><span>${pc ? fnum(v, 0) + "% " + (usato ? t("usato", "used") : t("libero", "free")) : `<b>${ok(id) ? fnum(v, v >= 100 ? 0 : 1) + " " + esc(u) : "—"}</b> ${t("liberi", "free")}`}</span></div>
      ${pc ? `<div class="jf1db ${(usato ? v : 100 - v) > 90 ? "warn" : ""}"><i style="width:${Math.max(1, Math.min(100, usato ? v : 100 - v))}%"></i></div>` : ""}</div>`; })() : "";
  return `<section class="card"><div class="ch"><h2>⬇️ ${t("Download", "Downloads")}</h2>${conn ? `<span class="tag ${conn === "connected" ? "ok" : "bad"}">${conn === "connected" ? t("collegato", "connected") : conn === "firewalled" ? t("dietro firewall", "firewalled") : t("non raggiungibile", "unreachable")}</span>` : ""}</div>
    <div class="jf1qs">
      <div class="stat"><div class="k">↓ ${t("Scarica", "Down")}</div><div class="v">${Q.download_speed ? velocita(Q.download_speed) : "—"}</div></div>
      <div class="stat"><div class="k">↑ ${t("Invia", "Up")}</div><div class="v">${Q.upload_speed ? velocita(Q.upload_speed) : "—"}</div></div>
      <div class="stat"><div class="k">⚡ ${t("Attivi", "Active")}</div><div class="v">${n("active_torrents")}</div></div>
      <div class="stat"><div class="k">⏸ ${t("In pausa", "Paused")}</div><div class="v">${n("paused_torrents")}</div></div>
      <div class="stat ${err ? "jf1bad" : ""}"><div class="k">⚠️ ${t("Con errori", "Errored")}</div><div class="v">${n("errored_torrents")}</div></div>
      <div class="stat"><div class="k">📦 ${t("Totale", "Total")}</div><div class="v">${n("all_torrents")}</div></div></div>
    ${Q.current_status && ok(Q.current_status) ? `<p class="small muted" style="margin:10px 2px 0">qBittorrent ${esc(STATO[S[Q.current_status].state] || S[Q.current_status].state)}.</p>` : ""}
    ${disco}
    ${alt ? `<div class="li" style="margin-top:12px"><span class="ic">🐢</span><div class="tx"><b>${t("Velocità ridotta", "Reduced speed")}</b><span>${altOn ? t("Accesa: limita la banda per non rallentare la rete di casa", "On: limits bandwidth so the home network stays fast") : t("Spenta", "Off")}</span></div>
      <button class="sw ${altOn ? "on" : ""}" data-act="jfAlt" aria-label="${t("Velocità ridotta", "Reduced speed")}" aria-pressed="${altOn}"><i></i></button></div>` : ""}
    ${isAdmin() && !LAYOUT.jfDisco ? `<p class="small muted" style="margin-top:10px">💽 ${t("Con ✏️ Modifica puoi scegliere il sensore dello spazio libero del disco dei media.", "With ✏️ Edit you can pick the free-space sensor of the media disk.")}</p>` : ""}</section>`;
}

/* ================= scheda del titolo e del canale ================= */
const SEL = { tipo: "", id: "", ep: "", stag: null, canale: null };
const titolo = id => dato("it:" + id, 10 * 60000, () => ws({ type: "nduja_dashboard/jf_item", item: id }));
const episodi = id => dato("ep:" + id, 3 * 60000, () => ws({ type: "nduja_dashboard/jf_episodi", serie: id }));
/** il titolo già noto da una lista (per disegnare subito la scheda mentre arriva il resto) */
function daLista(id) {
  for (const x of CAT.items) if (x.id === id) return x;
  for (const k of MEM.keys()) if (k.startsWith("li:")) { const y = (MEM.get(k).v?.items || []).find(x => x.id === id); if (y) return y; }
  return null;
}
const durataTesto = m => m >= 60 ? Math.floor(m / 60) + " h " + (m % 60 ? (m % 60) + " min" : "") : m + " min";
function schedaTitolo() {
  const d = titolo(SEL.id), x = d.v || daLista(SEL.id);
  if (!x) return `<div class="sh-head"><div><h3>…</h3></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    ${d.err ? `<div class="jf1err">⚠️ ${esc(erroreTesto(d.err))}</div>` : `<div class="empty"><span class="jf1spin"></span> ${t("Carico…", "Loading…")}</div>`}`;
  const serie = x.tipo === "serie", sf = x.sfondoGrande || x.sfondo || x.locandina;
  const meta = [x.anno, serie ? t("Serie TV", "TV series") : x.min ? durataTesto(x.min) : "", x.eta, x.voto ? "★ " + fnum(x.voto, 1) : ""].filter(Boolean);
  return `<div class="jf1sh">
    <div class="jf1hero">${sf ? `<img src="${esc(sf)}" alt="" onerror="this.remove()">` : ""}<button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="jf1inf">${x.locandina ? `<img class="jf1pl" src="${esc(x.locandina)}" alt="" onerror="this.remove()">` : ""}
      <div class="tx"><h3>${esc(x.nome)}</h3>
        <div class="jf1meta">${meta.map(m => `<span>${esc(m)}</span>`).join("")}</div>
        ${x.generi?.length ? `<div class="small muted">${esc(x.generi.slice(0, 4).join(" · "))}</div>` : ""}
        ${x.pct ? `<span class="jf1pb"><i style="width:${Math.min(100, x.pct)}%"></i></span><div class="small muted">${t("visto al", "watched")} ${Math.round(x.pct)}%</div>` : x.visto ? `<div class="small muted">✓ ${t("già visto", "already watched")}</div>` : ""}</div></div>
    ${x.frase ? `<p class="jf1tag">«${esc(x.frase)}»</p>` : ""}
    ${x.trama ? `<p class="jf1plot">${esc(x.trama)}</p>` : d.loading ? `<p class="jf1plot muted"><span class="jf1spin"></span></p>` : ""}
    ${x.regia?.length || x.attori?.length ? `<p class="small muted jf1cast">${x.regia?.length ? `🎬 ${esc(x.regia.join(", "))}` : ""}${x.regia?.length && x.attori?.length ? " · " : ""}${x.attori?.length ? `🎭 ${esc(x.attori.join(", "))}` : ""}</p>` : ""}
    ${serie ? listaEpisodi(x) : ""}
    <div class="fl1">${t("Dove vuoi guardarlo?", "Where do you want to watch it?")}</div>${destinazioni()}</div>`;
}
function listaEpisodi() {
  const d = episodi(SEL.id), E = d.v;
  if (!E) return `<div class="fl1">${t("Episodi", "Episodes")}</div>${d.err ? `<div class="jf1err">⚠️ ${esc(erroreTesto(d.err))}</div>` : `<div class="empty"><span class="jf1spin"></span> ${t("Carico gli episodi…", "Loading episodes…")}</div>`}`;
  const tutti = E.stagioni.flatMap(s => s.episodi);
  if (!tutti.length) return `<div class="empty">${t(`Nessun episodio in ${NOME()}.`, `No episodes in ${NOME()}.`)}</div>`;
  if (!tutti.some(e => e.id === SEL.ep)) SEL.ep = E.prossimo || tutti[0].id;
  const scelto = tutti.find(e => e.id === SEL.ep);
  if (SEL.stag == null || !E.stagioni.some(s => s.num === SEL.stag)) SEL.stag = scelto?.stagione ?? E.stagioni[0].num;
  const st = E.stagioni.find(s => s.num === SEL.stag) || E.stagioni[0];
  return `<div class="fl1">${t("Episodio da guardare", "Episode to watch")}</div>
    ${E.stagioni.length > 1 ? `<div class="jf1chips jf1st">${E.stagioni.map(s => `<button class="${s.num === st.num ? "on" : ""}" data-act="jfStag" data-v="${s.num ?? ""}">${esc(s.nome || t("Stagione ", "Season ") + s.num)}${s.episodi.every(e => e.visto) ? " ✓" : ""}</button>`).join("")}</div>` : ""}
    <div class="jf1eps">${st.episodi.map(e => `<button class="jf1ep ${e.id === SEL.ep ? "on" : ""} ${e.visto ? "vs" : ""}" data-act="jfEp" data-id="${esc(e.id)}" aria-pressed="${e.id === SEL.ep}">
      <span class="n">${e.id === SEL.ep ? "▶" : e.episodio ?? "·"}</span><span class="tx"><b>${e.episodio != null ? e.episodio + ". " : ""}${esc(e.nome)}</b>
      <small>${[e.min ? e.min + " min" : "", e.visto ? "✓ " + t("visto", "watched") : e.pct ? t("visto al ", "watched ") + Math.round(e.pct) + "%" : "", e.id === E.prossimo ? "⭐ " + t("il prossimo", "up next") : ""].filter(Boolean).join(" · ")}</small>
      ${e.id === SEL.ep && e.trama ? `<small class="tr">${esc(e.trama)}</small>` : ""}</span></button>`).join("")}</div>`;
}
function schedaCanale() {
  const c = SEL.canale; if (!c) return "";
  const p = c.programma;
  return `<div class="sh-head"><div class="row" style="gap:12px"><span class="jf1lg big">${c.logo ? `<img src="${esc(c.logo)}" alt="" onerror="this.remove()">` : ""}<em aria-hidden="true">${esc(c.nome.slice(0, 3))}</em></span>
      <div><h3>${esc(c.nome)}</h3><div class="small muted">${p?.inizio ? hhmm(p.inizio) + "–" + hhmm(p.fine) + " · " : ""}${esc(p?.nome || "")}</div></div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="fl1">${t("Dove vuoi guardarlo?", "Where do you want to watch it?")}</div>${destinazioni()}
    <p class="small muted" style="margin-top:10px">${t("Le casse e gli Echo non mostrano il video: per la TV in diretta usa una TV, un telefono o questo dispositivo.", "Speakers and Echo devices can't show video: for live TV use a TV, a phone or this device.")}</p>`;
}
const iconaLettore = id => { const s = nm(id) + " " + (DEVICES[REG[id]?.device]?.model || ""); return /phone|iphone|android(?!\s*tv)|pixel|galaxy|telefon|mobile/i.test(s) ? "📱" : /ipad|tablet|tab\b/i.test(s) ? "📱" : /chrome|firefox|edge|safari|web|pc|mac|windows|linux|desktop/i.test(s) ? "💻" : /tv|android|fire|shield|roku|webos|tizen/i.test(s) ? "📺" : "▶"; };
/** Emby: TV abbinate a un dispositivo di Emby, le altre sessioni aperte, questo dispositivo */
function destinazioniEmby() {
  const T = tvs().filter(lettoreTvEmby), nomi = new Set(T.map(lettoreTvEmby));
  const altri = [...new Map(sessioni().filter(x => !nomi.has(x.nome)).map(x => [x.nome, x])).values()].sort((a, b) => a.nome.localeCompare(b.nome, LOC));
  const btn = (k, ic, n, s, pri) => `<button class="jf1go ${pri ? "pri" : ""}" data-act="jfGuarda" data-d="${esc(k)}"><span class="ic" aria-hidden="true">${ic}</span><span class="tx"><b>${esc(n)}</b><small>${esc(s)}</small></span></button>`;
  const ico = x => { const s = x.nome + " " + x.client; return /android tv|fire ?tv|shield|roku|webos|tizen|\btv\b|apple ?tv|xbox|playstation/i.test(s) ? "📺" : /phone|iphone|android|pixel|galaxy|telefon|mobile/i.test(s) ? "📱" : /ipad|tablet/i.test(s) ? "📱" : /chrome|firefox|edge|safari|web|pc|mac|windows|linux|desktop|theater/i.test(s) ? "💻" : "▶"; };
  const L = [
    ...T.map((tv, i) => btn("tv:" + tv, "📺", nm(tv), sessioneDi(lettoreTvEmby(tv)) ? t("Emby è aperto", "Emby is open") : schermoAcceso(tv) ? t("apro Emby da solo", "I'll open Emby") : t("si accende da sola", "turns on by itself"), i === 0)),
    ...altri.map((x, i) => btn("ses:" + x.id, ico(x), x.nome, t("Emby aperto", "Emby open"), !T.length && i === 0)),
    btn("qui", "🌐", t("Questo dispositivo", "This device"), t("apre Emby nel browser", "opens Emby in the browser"), !T.length && !altri.length)];
  const aiuto = !T.length ? `<p class="small muted" style="margin-top:8px">${isAdmin() && tvs().length ? t("Per guardarlo sulla TV con un tocco: ✏️ Modifica in questa pagina → «Guarda sulla TV» e abbina la TV al suo dispositivo in Emby.", "To watch on the TV with one tap: ✏️ Edit on this page → «Watch on the TV» and pair the TV with its Emby device.")
    : t("Non vedi la tua TV? Apri l'app Emby sulla TV e tocca di nuovo: compare qui.", "Don't see your TV? Open the Emby app on the TV and tap again: it shows up here.")}</p>` : "";
  return `<div class="jf1dove">${L.join("")}</div>${aiuto}`;
}
/** dove si può guardare: TV abbinate, lettori Jellyfin aperti che non sono di una TV, questo dispositivo */
function destinazioni() {
  if (EMBY()) return destinazioniEmby();
  const T = tvAbbinate(), coperti = new Set(T.map(lettoreTv));
  const altri = lettoriJf().filter(id => pronto(id) && !coperti.has(id)).sort((a, b) => nm(a).localeCompare(nm(b), LOC));
  const btn = (k, ic, n, s, pri) => `<button class="jf1go ${pri ? "pri" : ""}" data-act="jfGuarda" data-d="${esc(k)}"><span class="ic" aria-hidden="true">${ic}</span><span class="tx"><b>${esc(n)}</b><small>${esc(s)}</small></span></button>`;
  const L = [
    ...T.map((tv, i) => btn("tv:" + tv, "📺", nm(tv), pronto(lettoreTv(tv)) ? t("Jellyfin è aperto", "Jellyfin is open") : schermoAcceso(tv) ? t("apro Jellyfin da solo", "I'll open Jellyfin") : t("si accende da sola", "turns on by itself"), i === 0)),
    ...altri.map(id => btn(id, iconaLettore(id), nm(id), t("Jellyfin aperto", "Jellyfin open"), !T.length && id === altri[0])),
    btn("qui", "🌐", t("Questo dispositivo", "This device"), t("apre Jellyfin nel browser", "opens Jellyfin in the browser"), !T.length && !altri.length)];
  const aiuto = !T.length ? `<p class="small muted" style="margin-top:8px">${isAdmin() && tvs().length ? t("Per guardarlo sulla TV con un tocco: ✏️ Modifica in questa pagina → «Guarda sulla TV» e abbina la TV al suo lettore Jellyfin.", "To watch on the TV with one tap: ✏️ Edit on this page → «Watch on the TV» and pair the TV with its Jellyfin player.")
    : t("Non vedi la tua TV? Apri l'app Jellyfin sulla TV e tocca di nuovo: compare qui.", "Don't see your TV? Open the Jellyfin app on the TV and tap again: it shows up here.")}</p>` : "";
  return `<div class="jf1dove">${L.join("")}</div>${aiuto}`;
}

/* ================= «Guarda su» ================= */
const AVVIO = { tv: null, testo: "", t0: 0, timer: null };
const fermaAvvio = () => { clearInterval(AVVIO.timer); AVVIO.tv = null; AVVIO.testo = ""; render(); };
const aspetta = ms => new Promise(r => setTimeout(r, ms));
async function finché(f, sec) { for (let i = 0; i < sec * 2; i++) { if (f()) return true; if (!AVVIO.tv) return false; await aspetta(500); } return f(); }
const tipoMedia = x => x.tipo === "episodio" ? "episode" : x.tipo === "canale" ? "channel" : "movie";
async function manda(jp, x, dove) {
  await svc("media_player", "play_media", { media_content_id: x.id, media_content_type: tipoMedia(x) }, { entity_id: jp });
  toast("▶ " + x.nome + " · " + dove);
  setTimeout(() => dimentica("li:continua"), 20000);
}
/** Emby: il titolo alla sessione (jf_play) */
async function mandaEmby(sid, x, dove) {
  await ws({ type: "nduja_dashboard/jf_play", sessione: sid, item: x.id });
  toast("▶ " + x.nome + " · " + dove);
  setTimeout(() => { SES.t = 0; sessioni(); }, 3000);
  setTimeout(() => dimentica("li:continua"), 20000);
}
/** Emby sulla TV: come per Jellyfin, ma aspetto che compaia la sessione di Emby col nome abbinato */
async function sullaTvEmby(tv, x) {
  const nome = lettoreTvEmby(tv), pronta = () => sessioneDi(nome);
  if (!nome) return;
  if (pronta()) return mandaEmby(pronta().id, x, nm(tv)).catch(e => toast(erroreTesto(e), true));
  if (AVVIO.tv) return toast(t("Sto già accendendo ", "Already turning on ") + nm(AVVIO.tv) + "…");
  Object.assign(AVVIO, { tv, titolo: x.nome, t0: Date.now(), testo: "" }); AVVIO.timer = setInterval(() => render(), 1000);
  try {
    if (!schermoAcceso(tv)) {
      AVVIO.testo = t("Accendo la TV…", "Turning the TV on…"); render();
      if (!(await accendi(tv))) throw new Error(t("Non so accendere questa TV da qui: accendila tu, apri Emby e riprova.", "I can't turn this TV on from here: turn it on, open Emby and try again."));
      await finché(() => schermoAcceso(tv), 15);
    }
    AVVIO.testo = t("Apro Emby…", "Opening Emby…"); render();
    await aspetta(1200);
    const aperta = await apriApp(tv, /emby/i, EMBY_ANDROID).catch(() => false);
    AVVIO.testo = aperta ? t("Aspetto che Emby sia pronto…", "Waiting for Emby to be ready…") : t("Apri Emby sulla TV: aspetto…", "Open Emby on the TV: waiting…"); render();
    if (!(await finché(() => { sessioni(true); return !!pronta(); }, 40))) {
      if (!AVVIO.tv) return;
      throw new Error(t("Emby non si è fatto vivo sulla TV. Apri l'app Emby sulla TV e riprova.", "Emby didn't show up on the TV. Open the Emby app on the TV and try again."));
    }
    await aspetta(1500);
    AVVIO.testo = t("Mando il titolo…", "Sending the title…"); render();
    await mandaEmby(pronta().id, x, nm(tv));
  } catch (e) { toast(e?.message && !e.code ? e.message : erroreTesto(e), true); }
  finally { fermaAvvio(); }
}
/** sulla TV: la accende, apre Jellyfin, aspetta che il lettore Jellyfin compaia (fino a ~40 s) e manda il titolo */
async function sullaTv(tv, x) {
  if (EMBY()) return sullaTvEmby(tv, x);
  const jp = lettoreTv(tv);
  if (!jp) return;
  if (pronto(jp)) return manda(jp, x, nm(tv)).catch(() => {});
  if (AVVIO.tv) return toast(t("Sto già accendendo ", "Already turning on ") + nm(AVVIO.tv) + "…");
  Object.assign(AVVIO, { tv, titolo: x.nome, t0: Date.now(), testo: "" }); AVVIO.timer = setInterval(() => render(), 1000);
  try {
    if (!schermoAcceso(tv)) {
      AVVIO.testo = t("Accendo la TV…", "Turning the TV on…"); render();
      if (!(await accendi(tv))) throw new Error(t("Non so accendere questa TV da qui: accendila tu, apri Jellyfin e riprova.", "I can't turn this TV on from here: turn it on, open Jellyfin and try again."));
      await finché(() => schermoAcceso(tv), 15);
    }
    if (!pronto(jp)) {
      AVVIO.testo = t("Apro Jellyfin…", "Opening Jellyfin…"); render();
      await aspetta(1200);
      const aperta = await apriApp(tv, /jellyfin/i, JF_ANDROID).catch(() => false);
      AVVIO.testo = aperta ? t("Aspetto che Jellyfin sia pronto…", "Waiting for Jellyfin to be ready…") : t("Apri Jellyfin sulla TV: aspetto…", "Open Jellyfin on the TV: waiting…"); render();
      if (!(await finché(() => pronto(lettoreTv(tv)), 40))) {
        if (!AVVIO.tv) return;
        throw new Error(t("Jellyfin non si è fatto vivo sulla TV. Apri l'app Jellyfin sulla TV e riprova.", "Jellyfin didn't show up on the TV. Open the Jellyfin app on the TV and try again."));
      }
      await aspetta(1500);   // l'app appena aperta ha bisogno di un attimo prima di accettare comandi
    }
    AVVIO.testo = t("Mando il titolo…", "Sending the title…"); render();
    await manda(lettoreTv(tv) || jp, x, nm(tv));   // il gemello che ha risposto, se è lui
  } catch (e) { if (e?.message) toast(e.message, true); }
  finally { fermaAvvio(); }
}
const locale = h => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?f[cd]|\[?fe80|.*\.(local|lan|home|internal|home\.arpa)$)/i.test(h || "");
function quiNelBrowser(x) {
  const i = INFO(), w = i?.server?.web, N = NOME(); if (!w) return toast(t(`Indirizzo di ${N} non disponibile`, `${N} address not available`), true);
  const sid = i.server.id ? "&serverId=" + encodeURIComponent(i.server.id) : "";
  /* Emby: pagina del titolo nell'app web di Emby (#!/item); Jellyfin: #/details */
  const u = EMBY() ? `${w}/web/index.html#!/item?id=${encodeURIComponent(x.id)}${sid}` : `${w}/web/#/details?id=${encodeURIComponent(x.id)}${sid}`;
  let jh = "", qui = location.hostname; try { jh = new URL(w).hostname; } catch {} try { qui = parent.location.hostname; } catch {}
  if (locale(jh) && !locale(qui)) toast(t(`${N} ha un indirizzo di casa (${jh}): fuori casa non si apre, a meno di una VPN.`, `${N} has a home address (${jh}): away from home it won't open unless you use a VPN.`), true);
  else if (location.protocol === "https:" && w.startsWith("http:")) toast(t(`${N} si apre in una scheda a parte (non ha https).`, `${N} opens in a separate tab (it has no https).`));
  apriFuori(u);
}
function guarda(dove) {
  let x;
  if (SEL.tipo === "canale") x = { id: SEL.canale.id, nome: SEL.canale.nome, tipo: "canale" };
  else {
    const it = titolo(SEL.id).v || daLista(SEL.id); if (!it) return;
    if (it.tipo === "serie") {
      const E = episodi(SEL.id).v, ep = E?.stagioni.flatMap(s => s.episodi).find(e => e.id === SEL.ep);
      if (!ep) return toast(t("Carico ancora gli episodi, riprova tra un attimo", "Still loading the episodes, try again in a moment"), true);
      x = dove === "qui" ? { id: ep.id, nome: it.nome, tipo: "episodio" } : { id: ep.id, nome: `${it.nome} · ${ep.episodio != null ? ep.episodio + ". " : ""}${ep.nome}`, tipo: "episodio" };
    } else x = { id: it.id, nome: it.nome, tipo: it.tipo };
  }
  closeSheet();
  if (dove === "qui") return quiNelBrowser(x);
  if (dove.startsWith("tv:")) return sullaTv(dove.slice(3), x);
  if (dove.startsWith("ses:")) { const s = sessioni().find(k => k.id === dove.slice(4)); return mandaEmby(dove.slice(4), x, s?.nome || "Emby").catch(e => toast(erroreTesto(e), true)); }
  manda(dove, x, nm(dove)).catch(() => {});
}

/* ================= 🟢 collegare Emby (solo amministratori, 0.8.42) ================= */
const EF = { v: null, err: null, prova: false, ok: "", carico: false };
function caricaEmby() {
  if (EF.carico) return; EF.carico = true;
  ws({ type: "nduja_dashboard/jf_emby" }).then(v => { EF.v = v; }, e => { EF.err = e; }).finally(() => { EF.carico = false; render(); });
}
const testoEmby = e => {
  const c = e?.code || "";
  if (c === "jf_spento") return t("A quell'indirizzo Emby non risponde. Controlla l'indirizzo (lo stesso che usi per aprire Emby nel browser, con la porta, es. :8096) e che Home Assistant lo raggiunga.", "Emby doesn't answer at that address. Check the address (the one you use to open Emby in the browser, with the port, e.g. :8096) and that Home Assistant can reach it.");
  if (c === "jf_token") return t("Emby non accetta questa chiave API: ricopiala da Emby (Impostazioni → Avanzate → Chiavi API).", "Emby doesn't accept this API key: copy it again from Emby (Settings → Advanced → API Keys).");
  if (c === "jf_jellyfin") return t("A quell'indirizzo c'è un server Jellyfin: collegalo con l'integrazione Jellyfin di Home Assistant (Impostazioni → Dispositivi e servizi → Aggiungi integrazione → Jellyfin).", "That address is a Jellyfin server: connect it with Home Assistant's Jellyfin integration (Settings → Devices & services → Add integration → Jellyfin).");
  if (c === "jf_indirizzo") return t("Scrivi l'indirizzo completo, per esempio http://192.168.1.20:8096", "Enter the full address, for example http://192.168.1.20:8096");
  if (c === "jf_chiave") return t("Incolla la chiave API di Emby.", "Paste the Emby API key.");
  if (c === "jf_permesso") return t("Con questa chiave Emby non mostra nessun utente.", "With this key Emby shows no users.");
  if (c === "unknown_command") return t("Riavvia Home Assistant per finire l'aggiornamento di 'Nduja.", "Restart Home Assistant to finish updating 'Nduja.");
  return (e?.message || c || "?");
};
function schedaEmby() {
  const v = EF.v;
  if (!v && !EF.err) caricaEmby();
  const testa = `<div class="sh-head"><div><h3>🟢 ${v?.chiave ? t("Emby collegato", "Emby connected") : t("Collega Emby", "Connect Emby")}</h3><div class="small muted">${t("Film e TV con il tuo server Emby", "Movies & TV with your Emby server")}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>`;
  if (!v) return testa + (EF.err ? `<div class="jf1err">⚠️ ${esc(testoEmby(EF.err))}</div>` : `<div class="empty"><span class="jf1spin"></span> ${t("Carico…", "Loading…")}</div>`);
  const prop = v.proposta && !v.chiave ? `<div class="jf1ha"><span aria-hidden="true">✨</span><div class="tx"><b>${t("Emby è già nella configurazione di Home Assistant", "Emby is already in Home Assistant's configuration")}</b><small>${esc(v.proposta.indirizzo)}</small></div>
    <button class="btn sm pri" data-act="jfEmbyHa" ${EF.prova ? "disabled" : ""}>${t("Usa questo", "Use this")}</button></div>` : "";
  const utenti = (v.utenti || []).length > 1 ? `<label class="jf1fl">${t("Utente di Emby", "Emby user")}<select class="jf1sel" id="jf1eu">${v.utenti.map(u => `<option value="${esc(u.id)}" ${u.id === v.utente ? "selected" : ""}>${esc(u.nome)}${u.admin ? " · " + t("amministratore", "administrator") : ""}</option>`).join("")}</select>
    <small>${t("Di chi sono «visto» e «continua a guardare».", "Whose «watched» and «continue watching» these are.")}</small></label>` : "";
  return `${testa}${prop}
    ${v.chiave ? `<div class="jf1ok">✅ ${esc(v.nome || "Emby")}${v.versione ? " " + esc(v.versione) : ""} · ${esc(v.indirizzo)}</div>` : ""}
    <div class="jf1fm">
      <label class="jf1fl">${t("Indirizzo di Emby", "Emby address")}<input class="jf1q" id="jf1ei" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="http://192.168.1.20:8096" value="${esc(v.indirizzo || "")}"></label>
      <label class="jf1fl">${t("Chiave API", "API key")}<input class="jf1q" id="jf1ek" type="password" autocomplete="off" spellcheck="false" placeholder="${v.chiave ? t("salvata: lascia vuoto per tenerla", "saved: leave empty to keep it") : t("incolla qui la chiave", "paste the key here")}"></label>
      ${utenti}</div>
    ${v.chiave ? "" : `<ol class="jf1pa">
      <li>${t("Apri Emby nel browser ed entra come amministratore.", "Open Emby in the browser and sign in as an administrator.")}</li>
      <li>${t("⚙️ Impostazioni → Avanzate → Chiavi API (nelle versioni vecchie: Avanzate → Sicurezza) → ＋ Nuova chiave, nome «Nduja».", "⚙️ Settings → Advanced → API Keys (older versions: Advanced → Security) → ＋ New key, name «Nduja».")}</li>
      <li>${t("Copia la chiave e incollala qui, con l'indirizzo che usi per aprire Emby (con la porta, di solito :8096).", "Copy the key and paste it here, with the address you use to open Emby (with the port, usually :8096).")}</li></ol>`}
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn pri" data-act="jfEmbySalva" ${EF.prova ? "disabled" : ""}>${EF.prova ? `<span class="jf1spin" aria-hidden="true"></span> ${t("Provo…", "Testing…")}` : v.chiave ? "💾 " + t("Salva", "Save") : "🔌 " + t("Prova e collega", "Test and connect")}</button>
      ${v.chiave ? `<button class="btn" data-act="jfEmbyTogli">${t("Scollega", "Disconnect")}</button>` : ""}</div>
    ${EF.err ? `<div class="jf1err" style="margin-top:10px">⚠️ ${esc(testoEmby(EF.err))}</div>` : EF.ok ? `<div class="jf1ok" style="margin-top:10px">${esc(EF.ok)}</div>` : ""}
    <p class="small muted" style="margin-top:10px">🔒 ${t("La chiave resta in Home Assistant: non arriva mai a questo browser né agli altri dispositivi.", "The key stays in Home Assistant: it never reaches this browser or other devices.")}</p>`;
}
function apriEmby() { Object.assign(EF, { v: null, err: null, ok: "", prova: false }); openSheet(schedaEmby); }
async function salvaEmby(daHa) {
  const q = id => document.getElementById(id), m = { type: "nduja_dashboard/jf_emby_salva" };
  if (daHa) m.daHa = true;
  else { const ind = q("jf1ei")?.value.trim(), k = q("jf1ek")?.value.trim(), u = q("jf1eu")?.value; if (ind) m.indirizzo = ind; if (k) m.chiave = k; if (u) m.utente = u; }
  Object.assign(EF, { prova: true, err: null, ok: "" }); render();
  try {
    const prima = EF.v?.chiave;
    EF.v = await ws(m); const k = q("jf1ek"); if (k) k.value = "";
    EF.ok = "✅ " + (prima ? t("Salvato.", "Saved.") : t(`Collegato a ${EF.v.nome || "Emby"}: la pagina Film e TV usa Emby.`, `Connected to ${EF.v.nome || "Emby"}: the Movies & TV page uses Emby.`));
    /* chi collega Emby lo vuole usare: con anche Jellyfin, Emby diventa il server della pagina (si cambia in ✏️) */
    if (LAYOUT.jfServer !== "emby") await cambia(l => { l.jfServer = "emby"; }, "🟢 Emby");
    MEM.clear(); Object.assign(CAT, { k: "", t: 0 }); SES.t = 0;
  } catch (e) { EF.err = e; }
  finally { EF.prova = false; render(); }
}

/* ================= ✏️ scelte della casa ================= */
function cardModificaEmby() {
  const T = tvs(), P = proposteEmby(), N = [...new Set([...dispositiviEmby().map(x => x.nome), ...Object.values(LAYOUT.embyTv || {}).filter(v => v !== "none")])].sort((a, b) => a.localeCompare(b, LOC));
  const righe = T.map(tv => {
    const v = LAYOUT.embyTv?.[tv] || "", auto = P[tv];
    return `<div class="jf1ab"><div class="tx"><b>📺 ${esc(nm(tv))}</b><small>${esc(AREAS[areaOf(tv)]?.name || "")}</small></div>
      <select class="jf1sel" data-chg="jfTvEmby" data-id="${esc(tv)}" aria-label="${t("Dispositivo Emby di ", "Emby device of ")}${esc(nm(tv))}">
        <option value="" ${!v ? "selected" : ""}>✨ ${t("Automatico", "Automatic")}: ${auto ? esc(auto) : t("nessuno", "none")}</option>
        ${N.map(n => `<option value="${esc(n)}" ${v === n ? "selected" : ""}>${esc(n)}${sessioneDi(n) ? "" : t(" · chiuso adesso", " · closed now")}</option>`).join("")}
        <option value="none" ${v === "none" ? "selected" : ""}>🚫 ${t("Nessuno", "None")}</option></select></div>`;
  }).join("");
  return `${T.length ? `<p class="small muted" style="margin:0 2px 10px;line-height:1.45">${t("Abbina ogni TV al suo dispositivo in Emby (compare qui quando l'app Emby è aperta sulla TV). Con «Sulla TV» la plancia accende la TV, apre Emby e manda il titolo. «Automatico» li abbina per nome o marca.", "Pair each TV with its Emby device (it shows up here while the Emby app is open on the TV). With «On the TV» the dashboard turns the TV on, opens Emby and sends the title. «Automatic» pairs them by name or brand.")}</p>
      <div class="stack">${righe}</div>` : empty(t("Nessuna TV nella pagina Media.", "No TV on the Media page."))}
    ${!N.length ? `<p class="small muted" style="margin-top:8px">${t("Nessun dispositivo Emby aperto adesso: apri l'app Emby sulla TV (o sul telefono) e torna qui.", "No Emby device open right now: open the Emby app on the TV (or phone) and come back here.")}</p>` : ""}`;
}
function cardModifica() {
  if (!UI.edit || !isAdmin()) return "";
  const i = INFO() || {}, T = tvs(), J = lettoriJf(), P = proposte(), E = EMBY();
  const righe = T.map(tv => {
    const v = LAYOUT.jfTv?.[tv] || "", auto = P[tv];
    return `<div class="jf1ab"><div class="tx"><b>📺 ${esc(nm(tv))}</b><small>${esc(AREAS[areaOf(tv)]?.name || "")}</small></div>
      <select class="jf1sel" data-chg="jfTvSel" data-id="${esc(tv)}" aria-label="${t("Lettore Jellyfin di ", "Jellyfin player of ")}${esc(nm(tv))}">
        <option value="" ${!v ? "selected" : ""}>✨ ${t("Automatico", "Automatic")}: ${auto ? esc(nm(auto)) : t("nessuno", "none")}</option>
        ${J.map(jp => `<option value="${esc(jp)}" ${v === jp ? "selected" : ""}>${esc(nm(jp))}${pronto(jp) ? "" : t(" · chiuso adesso", " · closed now")}</option>`).join("")}
        <option value="none" ${v === "none" ? "selected" : ""}>🚫 ${t("Nessuno", "None")}</option></select></div>`;
  }).join("");
  const conEmby = (i.servers || []).some(s => s.tipo === "emby"), soloJf = !(i.servers || []).some(s => s.tipo === "emby");
  const servers = (i.servers || []).length > 1 ? `<div class="fl1">🗄️ ${soloJf ? t("Server Jellyfin", "Jellyfin server") : t("Server", "Server")}</div>
    <select class="jf1sel" data-chg="jfServer" style="width:100%">${i.servers.map(s => `<option value="${esc(s.entry_id)}" ${s.entry_id === i.server?.entry_id ? "selected" : ""}>${s.tipo === "emby" ? "🟢 " : soloJf ? "" : "🟣 "}${esc(s.nome)}${soloJf ? "" : s.tipo === "emby" ? " · Emby" : " · Jellyfin"}</option>`).join("")}</select>` : "";
  /* Emby: collegarlo o cambiarlo (con solo Jellyfin è una riga piccola in fondo: tutto il resto resta com'era) */
  const emby = conEmby ? `<div class="fl1">🟢 Emby</div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="jfEmbyApri">⚙️ ${t("Indirizzo, chiave e utente di Emby", "Emby address, key and user")}</button></div>`
    : `<p class="small muted" style="margin-top:12px">🟢 ${t("Hai un server Emby?", "Do you have an Emby server?")} <a data-act="jfEmbyApri">${t("Collegalo", "Connect it")} ›</a></p>`;
  const disco = haQb() ? `<div class="fl1">💽 ${t("Disco dei media", "Media disk")}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="jfDisco">${LAYOUT.jfDisco && S[LAYOUT.jfDisco] ? "💽 " + esc(nm(LAYOUT.jfDisco)) : "＋ " + t("Scegli il sensore dello spazio libero", "Pick the free-space sensor")}</button></div>
    <p class="small muted" style="margin:6px 2px 0">${t("Un sensore dello spazio libero (o della percentuale usata) del disco dove stanno film e serie, per esempio di System Monitor o del NAS.", "A free-space (or used-percentage) sensor of the disk holding movies and series, for example from System Monitor or your NAS.")}</p>` : "";
  if (E) return card("✏️ " + t("Guarda sulla TV", "Watch on the TV"), `${cardModificaEmby()}${servers}${emby}${disco}`, { cls: "jf1ed" });
  return card("✏️ " + t("Guarda sulla TV", "Watch on the TV"), `${T.length ? `<p class="small muted" style="margin:0 2px 10px;line-height:1.45">${t("Abbina ogni TV al lettore Jellyfin della sua app (compare in Home Assistant la prima volta che apri Jellyfin sulla TV). Con «Sulla TV» la plancia accende la TV, apre Jellyfin e manda il titolo. «Automatico» li abbina per stanza, nome o marca.", "Pair each TV with the Jellyfin player of its app (it shows up in Home Assistant the first time you open Jellyfin on the TV). With «On the TV» the dashboard turns the TV on, opens Jellyfin and sends the title. «Automatic» pairs them by room, name or brand.")}</p>
      <div class="stack">${righe}</div>` : empty(t("Nessuna TV nella pagina Media.", "No TV on the Media page."))}
    ${!J.length ? `<p class="small muted" style="margin-top:8px">${t("Nessun lettore Jellyfin ancora: apri l'app Jellyfin sulla TV (o sul telefono) e torna qui.", "No Jellyfin player yet: open the Jellyfin app on the TV (or phone) and come back here.")}</p>` : ""}
    ${servers}${disco}${emby}`, { cls: "jf1ed" });
}

/* ================= pagina ================= */
function linguette() {
  const i = INFO() || {}, L = [];
  if (i.film || i.serie || !i.server) L.push(["film", "🎞️", t("Film e serie", "Movies & series")]);
  if (i.tv > 0) L.push(["tv", "📺", t("TV in diretta", "Live TV")]);
  if (haQb()) L.push(["download", "⬇️", t("Download", "Downloads")]);
  return L;
}
function pagina() {
  const st = infoStato(), i = INFO();
  if (!i?.server) {
    if (st.err) return `<div class="jf1">${card("🎬 " + t("Film e TV", "Movies & TV"), `<div class="jf1err">⚠️ ${esc(erroreTesto(st.err))} <button class="btn sm" data-act="jfRiprova">↻ ${t("Riprova", "Retry")}</button></div>`)}${cardModifica()}</div>`;
    return `<div class="jf1">${card("🎬 " + t("Film e TV", "Movies & TV"), `<div class="empty"><span class="jf1spin"></span> ${haJellyfin() ? t("Mi collego a Jellyfin…", "Connecting to Jellyfin…") : t("Mi collego al server…", "Connecting to the server…")}</div>`)}</div>`;
  }
  const L = linguette(); let tab = sGet("jfTab") || "film"; if (!L.some(x => x[0] === tab)) tab = L[0]?.[0] || "film";
  const avvio = AVVIO.tv ? `<div class="jf1av" role="status"><span class="jf1spin" aria-hidden="true"></span><div class="tx"><b>📺 ${esc(nm(AVVIO.tv))} · ${esc(AVVIO.titolo || "")}</b><small>${esc(AVVIO.testo)} ${Math.round((Date.now() - AVVIO.t0) / 1000)} s</small></div><button class="btn sm" data-act="jfAnnulla">${t("Annulla", "Cancel")}</button></div>` : "";
  const corpo = tab === "tv" ? tvDiretta() : tab === "download" ? download() : filmSerie();
  return `<div class="jf1">${avvio}${inCorso().length ? card("", inRiproduzione(), { cls: "jf1npcard" }) : ""}
    ${L.length > 1 ? `<nav class="jf1tabs" role="tablist">${L.map(([k, ic, n]) => `<button role="tab" class="${k === tab ? "on" : ""}" aria-selected="${k === tab}" data-act="jfTab" data-v="${k}"><span aria-hidden="true">${ic}</span>${n}</button>`).join("")}</nav>` : ""}
    ${corpo}${cardModifica()}</div>`;
}
/* più locandine quando la fine della griglia entra nello schermo */
let oss = null;
function dopo() {
  const el = document.getElementById("jf1more");
  if (!el || !window.IntersectionObserver) return;
  if (!oss) oss = new IntersectionObserver(E => { if (E.some(e => e.isIntersecting) && UI.page === "film") altri(); }, { rootMargin: "600px 0px" });
  if (el._jfOss) return; el._jfOss = true; oss.disconnect(); oss.observe(el);
}

/* ================= azioni ================= */
let qT = null;
document.addEventListener("input", e => {
  const k = e.target.dataset?.jfq; if (!k) return;
  if (k === "tv") { TVQ.q = e.target.value; render(); return; }
  F.q = e.target.value; clearTimeout(qT); qT = setTimeout(() => { F.cerca = F.q; render(); }, 380);
});
Object.assign(ACT, {
  jfTab: el => { sSet("jfTab", el.dataset.v); render(true); },
  jfTipo: el => { F.tipo = el.dataset.v; sSet("jfTipo", F.tipo); render(); },
  jfAltri: () => altri(),
  jfRiprova: () => { ricarica(); dimentica("tv:"); dimentica("it:"); dimentica("ep:"); render(); },
  jfApri: el => { Object.assign(SEL, { tipo: "titolo", id: el.dataset.id, ep: el.dataset.ep || "", stag: null }); if (SEL.id) openSheet(schedaTitolo); },
  jfCanale: el => { const c = (canali().v?.canali || []).find(x => x.id === el.dataset.id); if (c) { Object.assign(SEL, { tipo: "canale", canale: c }); openSheet(schedaCanale); } },
  jfEp: el => { SEL.ep = el.dataset.id; render(); },
  jfStag: el => { SEL.stag = el.dataset.v === "" ? null : +el.dataset.v; render(); },
  jfGuarda: el => guarda(el.dataset.d),
  jfAnnulla: () => fermaAvvio(),
  jfPP: el => el.dataset.ses ? comandoEmby(el.dataset.ses, "PlayPause") : svc("media_player", "media_play_pause", {}, { entity_id: el.dataset.id }),
  jfStop: el => el.dataset.ses ? comandoEmby(el.dataset.ses, "Stop") : svc("media_player", "media_stop", {}, { entity_id: el.dataset.id }),
  jfEmbyApri: () => apriEmby(),
  jfEmbySalva: () => salvaEmby(false),
  jfEmbyHa: () => salvaEmby(true),
  jfEmbyTogli: el => sicuro(el, t("Tocca ancora: scollego Emby", "Tap again: disconnect Emby")) && ws({ type: "nduja_dashboard/jf_emby_togli" }).then(async () => {
    if (LAYOUT.jfServer === "emby") await cambia(l => { delete l.jfServer; }, "🟢 Emby");
    sSet("jfE", "0"); MEM.clear(); Object.assign(CAT, { k: "", t: 0 }); SES.v = null; closeSheet(); toast(t("Emby scollegato", "Emby disconnected")); }, e => toast(testoEmby(e), true)),
  jfAlt: () => { const id = qb().alternative_speed; if (id) svc("switch", "toggle", {}, { entity_id: id }); },
  jfDisco: () => scegli({ titolo: "💽 " + t("Disco dei media", "Media disk"), sotto: t("Lo spazio libero (o la percentuale) del disco di film e serie", "Free space (or percentage) of the movies and series disk"),
    filtro: id => id.startsWith("sensor.") && (attr(id, "device_class") === "data_size" || /^(%|[KMGTP]i?B)$/.test(attr(id, "unit_of_measurement") || "") && /disk|disco|spazio|space|free|liber|volume|storage|nas|media/i.test(id + " " + nm(id))),
    attuale: LAYOUT.jfDisco || "", auto: false, nessuno: true,
    onPick: id => cambia(l => { if (!id || id === "none") delete l.jfDisco; else l.jfDisco = id; }, "💽 " + (id && id !== "none" ? nm(id) : t("Nessuno", "None"))) }),
});
CHG.jfGen = el => { F.genere = el.value; render(); };
CHG.jfOrd = el => { F.ordine = el.value; sSet("jfOrd", F.ordine); render(); };
/** pausa/riprendi o ferma una sessione di Emby, poi rileggo subito le sessioni */
function comandoEmby(sid, comando) {
  ws({ type: "nduja_dashboard/jf_comando", sessione: sid, comando }).then(() => setTimeout(() => { SES.t = 0; sessioni(); }, 800), e => toast(erroreTesto(e), true));
}
CHG.jfTvEmby = el => { const tv = el.dataset.id, v = el.value; cambia(l => { const T = { ...(l.embyTv || {}) }; if (v) T[tv] = v; else delete T[tv]; if (Object.keys(T).length) l.embyTv = T; else delete l.embyTv; }, "📺 " + nm(tv)); };
CHG.jfTvSel = el => { const tv = el.dataset.id, v = el.value; cambia(l => { const T = { ...(l.jfTv || {}) }; if (v) T[tv] = v; else delete T[tv]; if (Object.keys(T).length) l.jfTv = T; else delete l.jfTv; }, "📺 " + nm(tv)); };
CHG.jfServer = el => cambia(l => { l.jfServer = el.value; }, "🗄️ " + (el.value === "emby" ? "Emby" : "Jellyfin")).then(() => { setTimeout(() => { MEM.clear(); CAT.t = 0; CAT.k = ""; render(); }, 400); });

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("I tuoi film e le tue serie di Jellyfin o Emby con le locandine, la TV in diretta e «Guarda su» per farli partire sulla TV con un tocco.", "Your Jellyfin or Emby movies and series with posters, live TV and «Watch on» to start them on the TV with one tap."),
  serve: t("Jellyfin o Emby: un server Jellyfin con l'integrazione ufficiale Jellyfin di Home Assistant, oppure un server Emby (indirizzo e chiave API, da scrivere qui).", "Jellyfin or Emby: a Jellyfin server with Home Assistant's official Jellyfin integration, or an Emby server (address and API key, entered here)."),
  integ: ["jellyfin"],
  scegli: ["jfEmbyApri", t("Collega Emby", "Connect Emby"), "🟢"],
  scegliNota: t("Emby non ha un'integrazione da aggiungere in Home Assistant: indirizzo e chiave API si scrivono qui, e la pagina compare subito.", "Emby has no integration to add in Home Assistant: the address and API key are entered here, and the page shows up right away."),
  passi: [t("Jellyfin: nell'integrazione scrivi l'indirizzo del server Jellyfin, l'utente e la password.", "Jellyfin: in the integration enter the Jellyfin server address, user and password."),
    t("Emby: in Emby apri ⚙️ Impostazioni → Avanzate → Chiavi API (nelle versioni vecchie: Avanzate → Sicurezza) → ＋ Nuova chiave, nome «Nduja», e copiala.", "Emby: in Emby open ⚙️ Settings → Advanced → API Keys (older versions: Advanced → Security) → ＋ New key, name «Nduja», and copy it."),
    t("Emby: tocca «Collega Emby» qui sotto e incolla l'indirizzo di Emby (es. http://192.168.1.20:8096) e la chiave. Se Emby è già nella configurazione di Home Assistant basta «Usa questo».", "Emby: tap «Connect Emby» below and paste the Emby address (e.g. http://192.168.1.20:8096) and the key. If Emby is already in Home Assistant's configuration, «Use this» is enough."),
    t("Apri l'app Jellyfin o Emby sulla TV una volta: qui compare il pulsante per guardare sulla TV.", "Open the Jellyfin or Emby app on the TV once: the button to watch on the TV shows up here.")],
  anteprima: [["🎬", t("Il film di stasera", "Tonight's movie"), t("2 h · ★ 7,8", "2 h · ★ 7.8"), "", null], ["📺", t("TV soggiorno", "Living room TV"), t("In riproduzione · mancano 23 min", "Playing · 23 min left"), "", 70]],
  manca: () => !haServer() };
page("film", { richiede: RICHIEDE, title: t("Film e TV", "Movies & TV"), short: t("Film", "Movies"), icon: "🎬", order: 34.7, editable: true,
  show: () => libreriaVideo(), badge: () => inCorso().some(x => EMBY() ? !x.gioca.pausa : S[x].state === "playing"), render: pagina, after: dopo });
/* ✨ qBittorrent (facoltativo): «Cosa puoi aggiungere», solo quando c'è già la pagina */
funzione("filmDownload", { pagina: "film", paginaNome: () => t("Film e TV", "Movies & TV"), icona: "⬇️", ord: 34.71, integ: ["qbittorrent"],
  titolo: () => t("Download dei film", "Movie downloads"),
  cosa: () => t("Velocità, torrent attivi, in pausa e con errori e la «velocità ridotta» di qBittorrent, in una linguetta di Film e TV.", "qBittorrent's speed, active, paused and errored torrents and «reduced speed», in a tab of Movies & TV."),
  manca: () => !haQb() && libreriaVideo() });
