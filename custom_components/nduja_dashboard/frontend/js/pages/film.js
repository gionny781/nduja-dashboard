/* 🎬 Film e TV (0.8.16): la libreria di Jellyfin attraverso l'integrazione ufficiale di Home Assistant (backend: jellyfin.py).
   Linguette (ricordate su questo dispositivo, sGet "jf_tab"): Film e serie · TV in diretta (se Jellyfin ha la Live TV) · Download (se c'è qBittorrent).
   - Film e serie: «Continua a guardare», «Aggiunti di recente», poi la griglia delle locandine a pagine (Tutti / Film / Serie TV, generi, ricerca, ordine).
   - Scheda del titolo (foglio dal basso): sfondo, locandina, dati, trama, % vista; per le serie gli episodi per stagione col prossimo da vedere.
     In fondo «Dove vuoi guardarlo?»: le TV abbinate al loro lettore Jellyfin, gli altri lettori Jellyfin aperti, questo dispositivo.
   - «Sulla TV» senza script: l'amministratore abbina in ✏️ una TV della pagina Media al suo lettore Jellyfin (LAYOUT.jfTv = { tv: lettore | "none" };
     senza scelta propongo io quello della stessa stanza o col nome simile). Toccando: accendo la TV, apro Jellyfin se l'integrazione della TV lo sa fare,
     aspetto (fino a JF_ATTESA s) che il lettore Jellyfin compaia e mando il titolo. Gli altoparlanti non si propongono: il video lì non va.
   - In riproduzione: in cima alla pagina e come scheda della Home (HOME_EXTRA.film) quando un lettore Jellyfin suona; la scheda «Media» della TV
     non ripete la TV abbinata che sta mostrando Jellyfin (VISTE.jfSuTv).
   - Download (facoltativo): qBittorrent ufficiale, entità trovate dal registro (piattaforma e chiave di traduzione), mai per nome;
     disco dei media dal sensore dello spazio libero scelto in ✏️ (LAYOUT.jfDisco).
   Più installazioni di Jellyfin: in ✏️ si sceglie quale usare (LAYOUT.jfVoce). Le immagini arrivano da Home Assistant con indirizzi firmati. */
import { S, REG, ACT, CHG, UI, LAYOUT, HOME_EXTRA, VISTE, AREAS, DEVICES, t, esc, nm, nmHA, ok, attr, ents, idsDi, areaOf, card, empty, page, svc, ws, sGet, sSet,
  toast, render, go, isAdmin, openSheet, closeSheet, cached, uncache, isTV, memoGen, fnum, apriHA, LOC } from "../core.js";
import { cambia, scegli } from "../edit.js";

const JF_ATTESA = 40;          // secondi di attesa del lettore Jellyfin dopo aver acceso la TV
const PAGINA = 60;             // titoli per pagina della griglia
const vibra = () => { try { navigator.vibrate?.(8); } catch {} };
const F_ON = 128;
const ha = (id, f) => !!id && ((attr(id, "supported_features") || 0) & f) === f;
const accesa = id => !!id && ok(id) && !["off", "standby"].includes(S[id].state);

/* ================= Jellyfin c'è? ================= */
/** lettori Jellyfin di Home Assistant (le app Jellyfin aperte): tutti quelli del registro, anche spenti */
const jfTutti = memoGen(() => idsDi("media_player").filter(id => REG[id]?.platform === "jellyfin"));
const jfPresente = memoGen(() => Object.values(REG).some(r => r.platform === "jellyfin"));
/** solo quelli che accettano comandi adesso: l'integrazione lascia anche sessioni fantasma (supported_features 0) */
const jfPronto = id => !!S[id] && ok(id) && (+attr(id, "supported_features") || 0) > 0;
const jfLettori = () => jfTutti().filter(jfPronto);
const voce = () => LAYOUT.jfVoce ? { voce: LAYOUT.jfVoce } : {};
const chiaveV = () => LAYOUT.jfVoce || "-";
const chiedi = (type, x = {}) => ws({ type: "nduja_dashboard/" + type, ...voce(), ...x });
/** errore leggibile dai comandi (il backend manda «italiano · english») */
const msgErr = e => { const m = String(e?.message || e?.code || e || ""); const [it, en] = m.split(" · "); return t(it, en || it); };
const sicuro = p => p.catch(e => ({ errore: e?.code || "errore", msg: msgErr(e) }));
const info = () => jfPresente() ? cached("jf:info:" + chiaveV(), 10 * 60e3, () => sicuro(chiedi("jf_info"))) : null;

/* ================= qBittorrent (facoltativo) ================= */
const QB_TK = ["download_speed", "upload_speed", "active_torrents", "inactive_torrents", "paused_torrents", "errored_torrents", "all_torrents", "connection_status", "current_status", "alternative_speed"];
const qb = memoGen(() => {
  const L = Object.keys(REG).filter(id => REG[id].platform === "qbittorrent" && S[id]);
  if (!L.length) return null;
  /* più qBittorrent: il primo dispositivo che ha la velocità di download */
  const dev = REG[L.find(id => REG[id].tk === "download_speed")]?.device ?? REG[L[0]].device;
  const M = {}; for (const id of L) if (REG[id].device === dev && QB_TK.includes(REG[id].tk) && !M[REG[id].tk]) M[REG[id].tk] = id;
  return M.download_speed || M.active_torrents ? M : null;
});

/* ================= TV abbinate ================= */
const PAROLE_VUOTE = new Set(["tv", "the", "di", "del", "della", "media", "player", "jellyfin", "android", "app", "web", "smart", "4k", "uhd", "hd"]);
const parole = s => String(s || "").toLowerCase().split(/[^a-zà-ù0-9]+/).filter(w => w.length > 2 && !PAROLE_VUOTE.has(w));
/** le TV della pagina Media (non i lettori Jellyfin stessi) */
const tvCasa = () => ents("media_player", id => isTV(id) && REG[id]?.platform !== "jellyfin").sort((a, b) => nm(a).localeCompare(nm(b), LOC));
/** proposta automatica: stessa stanza e nomi simili (anche marca e modello della TV: «Samsung», «BRAVIA», «SHIELD»…); ogni lettore va a una TV sola,
    quella che gli somiglia di più (a pari merito nessuna: meglio sceglierla in ✏️). Ultima possibilità: l'unica TV con l'unico lettore che ha l'aria di una TV. */
const proposte = memoGen(() => {
  const J = jfTutti(), TV = tvCasa(), M = new Map(); if (!J.length || !TV.length) return M;
  const punti = (tv, j) => {
    const dev = DEVICES[REG[tv]?.device] || {};
    const mie = new Set([...parole(nm(tv)), ...parole(tv.split(".")[1]), ...parole(AREAS[areaOf(tv)]?.name), ...parole(dev.maker), ...parole(dev.model), ...parole(dev.name)]);
    const comuni = new Set([...parole(nmHA(j)), ...parole(j.split(".")[1])].filter(w => mie.has(w)));
    return (areaOf(tv) && areaOf(j) === areaOf(tv) ? 4 : 0) + 3 * Math.min(2, comuni.size) + (jfPronto(j) ? .5 : 0);   // a pari nome vince quello attivo
  };
  const P = TV.flatMap(tv => J.map(j => ({ tv, j, p: punti(tv, j) }))).filter(x => x.p >= 3).sort((a, b) => b.p - a.p);
  const tvFatte = new Set(), jFatti = new Set();
  for (const x of P) {
    if (tvFatte.has(x.tv) || jFatti.has(x.j)) continue;
    if (P.some(y => y !== x && y.p === x.p && !tvFatte.has(y.tv) && !jFatti.has(y.j) && (y.j === x.j || y.tv === x.tv))) { tvFatte.add(x.tv); jFatti.add(x.j); continue; }   // pari merito: nessuna
    M.set(x.tv, x.j); tvFatte.add(x.tv); jFatti.add(x.j);
  }
  if (!M.size && TV.length === 1) {
    const tvJ = J.filter(j => /\btv\b|_tv|bravia|shield|fire|chromecast|google|android|tizen|webos|roku/i.test(j + " " + nmHA(j)));
    if (tvJ.length === 1) M.set(TV[0], tvJ[0]);
  }
  return M;
});
const proposta = tv => proposte().get(tv) || null;
/** il lettore Jellyfin di una TV: quello scelto in ✏️, altrimenti la proposta */
const abbinato = tv => { const v = LAYOUT.jfTv?.[tv]; return v === "none" ? null : v && S[v] ? v : v ? null : proposta(tv); };
const tvAbbinate = () => tvCasa().map(tv => [tv, abbinato(tv)]).filter(([, j]) => j);
/** il lettore che risponde davvero: quello abbinato oppure, se è sparito (l'app reinstallata ne crea uno nuovo), un gemello con lo stesso nome che risponde */
const vivo = j => !j || jfPronto(j) ? j : jfLettori().find(x => nmHA(x).toLowerCase() === nmHA(j).toLowerCase()) || j;
/** la TV di un lettore Jellyfin (se è abbinato) */
const tvDi = j => tvAbbinate().find(([, x]) => x === j || vivo(x) === j)?.[0] || null;

/* ================= in riproduzione ================= */
/** film, episodi e canali che stanno andando su un lettore Jellyfin (la musica di Jellyfin sta nella pagina Musica) */
const inRipr = () => jfLettori().filter(id => ["playing", "paused"].includes(S[id].state) && attr(id, "media_title") && attr(id, "media_content_type") !== "music");
const hms = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" : "") + String(m).padStart(h ? 2 : 1, "0") + ":" + String(x).padStart(2, "0"); };
function posizione(id) {
  const a = S[id].attributes, d = +a.media_duration, p = +a.media_position || 0;
  const da = S[id].state === "playing" && a.media_position_updated_at ? Math.max(0, (Date.now() - Date.parse(a.media_position_updated_at)) / 1000) : 0;
  return d > 0 ? { p: Math.min(d, p + da), d } : null;
}
/* la TV abbinata che sta mostrando Jellyfin: la scheda «Media» della Home non la ripete (media.js) */
VISTE.jfSuTv = tv => { const j = vivo(abbinato(tv)); return !!j && inRipr().includes(j); };
function rigaRipr(id) {
  const a = S[id].attributes, pz = posizione(id), tv = tvDi(id), play = S[id].state === "playing";
  const titolo = a.media_series_title ? `${a.media_series_title} · ${a.media_season != null && a.media_episode != null ? `S${a.media_season}·E${a.media_episode} ` : ""}${a.media_title}` : a.media_title;
  return `<div class="jf1np"><span class="jf1npi">${a.entity_picture ? `<img src="${esc(a.entity_picture)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<i>🎬</i></span>
    <div class="tx"><small>${play ? "▶︎ " + t("in riproduzione", "playing") : "⏸ " + t("in pausa", "paused")} · ${esc(tv ? nm(tv) : nmHA(id))}</small>
      <b>${esc(titolo)}</b>
      ${pz ? `<div class="bar jf1nb"><i style="width:${(pz.p / pz.d * 100).toFixed(1)}%"></i></div><span>${hms(pz.p)} / ${hms(pz.d)} · ${t("mancano", "left")} ${Math.max(1, Math.round((pz.d - pz.p) / 60))} min</span>` : ""}</div>
    <button class="jf1nbt pri" data-act="jfPP" data-id="${id}" aria-label="${play ? t("Pausa", "Pause") : t("Riprendi", "Resume")}">${play ? "⏸" : "▶︎"}</button>
    <button class="jf1nbt" data-act="jfStop" data-id="${id}" aria-label="${t("Ferma", "Stop")}">⏹</button></div>`;
}
const cardRipr = () => { const L = inRipr(); return L.length ? `<section class="card jf1npc">${L.map(rigaRipr).join("")}</section>` : ""; };
HOME_EXTRA.film = { title: () => t("In riproduzione", "Now playing"), show: () => jfPresente() && inRipr().length > 0,
  render: () => card("🎬 " + t("In riproduzione", "Now playing"), `<div class="stack">${inRipr().slice(0, 3).map(rigaRipr).join("")}</div>`, { link: [t("Film e TV", "Films & TV"), "film"] }) };
/* finito un film, «Continua a guardare» cambia: lo rileggo quando cambia chi sta suonando */
let ultimiRipr = "";
function guardaCambi() { const k = inRipr().join(","); if (k !== ultimiRipr) { if (ultimiRipr) uncache("jf:rip:"); ultimiRipr = k; } }
/* la barra che scorre: ogni 2 s nella pagina, ogni 6 s nella Home (che costa di più ridisegnare) */
let giri = 0;
setInterval(() => { giri++; if (document.hidden || UI.ss || !jfPresente() || !inRipr().length) return; if (UI.page === "film" || (UI.page === "home" && giri % 3 === 0)) render(); }, 2000);

/* ================= stato della pagina ================= */
const JF = { tab: sGet("jf_tab") || "film", tipo: sGet("jf_tipo") || "tutti", genere: "", cerca: "", q: "", ordine: sGet("jf_ord") || "nome", pagine: 1, qtv: "",
  sel: null, base: {}, ep: null, stag: null, att: null };
const titoliBase = L => { for (const x of L || []) JF.base[x.id] = { ...(JF.base[x.id] || {}), ...x }; return L || []; };
const chiaveCat = () => ["jf:cat", chiaveV(), JF.tipo, JF.genere, JF.cerca, JF.ordine].join(":");
function catalogo() {
  const P = [];
  for (let i = 0; i < JF.pagine; i++) {
    const r = cached(chiaveCat() + ":" + i, 10 * 60e3, () => sicuro(chiedi("jf_items", { tipo: JF.tipo, ordine: JF.ordine, inizio: i * PAGINA, limite: PAGINA,
      ...(JF.genere ? { genere: JF.genere } : {}), ...(JF.cerca ? { cerca: JF.cerca } : {}) })));
    if (!r) return { items: titoliBase(P.flatMap(x => x.items)), totale: P[0]?.totale ?? null, carica: true };
    if (r.errore) return { errore: r };
    P.push(r);
  }
  return { items: titoliBase(P.flatMap(x => x.items)), totale: P[0]?.totale ?? 0, carica: false };
}
const riprendi = () => cached("jf:rip:" + chiaveV(), 3 * 60e3, () => sicuro(chiedi("jf_items", { sezione: "riprendi", limite: 12 })));
const recenti = () => cached("jf:rec:" + chiaveV(), 15 * 60e3, () => sicuro(chiedi("jf_items", { sezione: "recenti", limite: 16 })));

/* ================= disegni ================= */
const colore = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `--h:${h}`; };
const iniziali = s => esc(String(s || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase());
const tipoT = x => x.tipo === "serie" ? t("Serie TV", "TV series") : x.tipo === "episodio" ? t("Episodio", "Episode") : t("Film", "Film");
const durataT = m => !m ? "" : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`;
const voto = v => v ? `★ ${fnum(v, 1)}` : "";
function locandina(x) {
  return `<button class="jf1po" data-act="jfApri" data-id="${esc(x.id)}" aria-label="${esc(x.nome)}">
    <span class="jf1pi" style="${colore(x.nome)}">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}<em>${iniziali(x.nome)}</em>
      ${x.voto ? `<i class="jf1rt">${voto(x.voto)}</i>` : ""}${x.tipo === "serie" ? `<i class="jf1tp">${t("SERIE", "SERIES")}</i>` : ""}
      ${x.visto && x.tipo !== "serie" ? `<i class="jf1ok" aria-label="${t("visto", "watched")}">✓</i>` : ""}
      ${x.tipo === "serie" && x.nonvisti ? `<i class="jf1nv">${x.nonvisti}</i>` : ""}
      ${x.vista && !x.visto ? `<i class="jf1pg" style="width:${x.vista}%"></i>` : ""}</span>
    <b>${esc(x.nome)}</b><span>${[x.anno, x.generi?.[0]].filter(Boolean).map(esc).join(" · ")}</span></button>`;
}
function largo(x) {
  const sotto = x.tipo === "episodio" ? `${x.stagione != null && x.n != null ? `S${x.stagione}·E${x.n} · ` : ""}${esc(x.nome)}` : [x.anno, durataT(x.min)].filter(Boolean).join(" · ");
  const resta = x.min && x.vista ? Math.max(1, Math.round(x.min * (1 - x.vista / 100))) : null;
  return `<button class="jf1la" data-act="jfApri" data-id="${esc(x.tipo === "episodio" ? x.serie_id || x.id : x.id)}" data-ep="${x.tipo === "episodio" ? esc(x.id) : ""}" aria-label="${esc(x.serie || x.nome)}">
    <span class="jf1lp" style="${colore(x.serie || x.nome)}">${x.largo || x.img ? `<img src="${esc(x.largo || x.img)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}<em>${iniziali(x.serie || x.nome)}</em>
      <i class="jf1pl" aria-hidden="true">▶︎</i>${x.vista ? `<i class="jf1pg" style="width:${x.vista}%"></i>` : ""}</span>
    <b>${esc(x.serie || x.nome)}</b><span>${sotto}${resta ? ` · ${t("mancano", "left")} ${resta} min` : ""}</span></button>`;
}
const fila = (titolo, L, f) => L?.length ? `<div class="jf1fl"><div class="jf1fh">${titolo}</div><div class="jf1sc">${L.map(f).join("")}</div></div>` : "";
const attesa = () => `<div class="jf1wait"><span class="jf1spin" aria-hidden="true"></span>${t("Chiedo a Jellyfin…", "Asking Jellyfin…")}</div>`;
function erroreCard(e) {
  const acc = e.errore === "jf_accesso";
  return card("🎬 Jellyfin", `<div class="jf1err"><b>${acc ? "🔑 " : "⚠️ "}${esc(e.msg || t("Jellyfin non risponde", "Jellyfin doesn't answer"))}</b>
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn sm" data-act="jfRiprova">↻ ${t("Riprova", "Retry")}</button>
    ${acc && isAdmin() ? `<button class="btn sm" data-act="jfIntegr">⚙️ ${t("Apri l'integrazione Jellyfin", "Open the Jellyfin integration")}</button>` : ""}</div></div>`, { cls: "span3" });
}

/* ---------- Film e serie ---------- */
function sezioneFilm(I) {
  const filtri = JF.tipo !== "tutti" || JF.genere || JF.cerca;
  const C = catalogo();
  if (C.errore) return erroreCard(C.errore);
  const rp = !filtri ? riprendi() : null, rc = !filtri && JF.ordine === "nome" ? recenti() : null;
  const q = JF.q.trim().toLowerCase(), gen = q.length >= 3 ? (I.generi || []).filter(g => g.toLowerCase().includes(q) && g !== JF.genere).slice(0, 4) : [];
  const n = { tutti: I.film + I.serie, film: I.film, serie: I.serie };
  const chips = [["tutti", t("Tutti", "All")], ["film", t("Film", "Films")], ["serie", t("Serie TV", "TV series")]].filter(([k]) => k === "tutti" || n[k] > 0)
    .map(([k, l]) => `<button class="${JF.tipo === k ? "on" : ""}" data-act="jfTipo" data-v="${k}" aria-pressed="${JF.tipo === k}">${l} <i>${n[k]}</i></button>`).join("");
  const ordini = [["nome", t("Titolo A–Z", "Title A–Z")], ["recenti", t("Aggiunti di recente", "Recently added")], ["voto", t("Voto più alto", "Top rated")], ["anno", t("Più nuovi", "Newest")]];
  return `${fila("▶︎ " + t("Continua a guardare", "Continue watching"), rp?.items ? titoliBase(rp.items) : null, largo)}
    ${fila("✨ " + t("Aggiunti di recente", "Recently added"), rc?.items ? titoliBase(rc.items) : null, locandina)}
    <section class="card jf1cat"><div class="ch"><h2>🎞️ ${t("Catalogo", "Library")}</h2><span class="small muted">${C.totale != null ? `${C.totale} ${C.totale === 1 ? t("titolo", "title") : t("titoli", "titles")}` : ""}</span></div>
      <div class="jf1bar"><div class="jf1ch" role="group">${chips}</div>
        <input class="inp jf1q" type="search" placeholder="🔍 ${t("Cerca un titolo o un genere…", "Search a title or genre…")}" data-jfq="1" value="${esc(JF.q)}" autocomplete="off">
        <select class="inp jf1o" data-chg="jfOrd" aria-label="${t("Ordine", "Order")}">${ordini.map(([k, l]) => `<option value="${k}" ${JF.ordine === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${(I.generi || []).length ? `<div class="jf1gn">${JF.genere ? `<button class="on" data-act="jfGen" data-v="">🎭 ${esc(JF.genere)} ✕</button>` : ""}${gen.map(g => `<button class="sug" data-act="jfGen" data-v="${esc(g)}">🎭 ${t("Genere", "Genre")}: ${esc(g)}</button>`).join("")}
        ${!JF.genere && !gen.length ? (I.generi || []).slice(0, 14).map(g => `<button data-act="jfGen" data-v="${esc(g)}">${esc(g)}</button>`).join("") : ""}</div>` : ""}
      ${C.items.length ? `<div class="jf1gr">${C.items.map(locandina).join("")}</div>` : C.carica ? attesa()
        : empty(filtri ? t("Nessun titolo trovato.", "No titles found.") : t("La libreria è vuota: aggiungi film e serie in Jellyfin.", "The library is empty: add films and series in Jellyfin."))}
      ${!C.carica && C.items.length < C.totale ? `<button class="btn jf1mo" id="jf1more" data-act="jfAltri">${t("Mostra altri", "Show more")} · ${C.totale - C.items.length}</button>` : C.carica && C.items.length ? attesa() : ""}
    </section>`;
}

/* ---------- TV in diretta ---------- */
const ora = iso => iso ? new Date(iso).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }) : "";
function canali() {
  const r = cached("jf:tv:" + chiaveV(), 30 * 60e3, () => sicuro(chiedi("jf_tv", { limite: 500 })));
  /* un programma è finito: rileggo la guida (al massimo una volta al minuto) */
  if (r?.canali) {
    const fine = Math.min(...r.canali.map(c => Date.parse(c.prog?.fine || "") || Infinity));
    if (fine < Date.now() && Date.now() - (canali.ult || 0) > 60e3) { canali.ult = Date.now(); uncache("jf:tv:"); }
  }
  return r;
}
function sezioneTv() {
  const r = canali();
  if (!r) return card("📺 " + t("TV in diretta", "Live TV"), attesa(), { cls: "span3" });
  if (r.errore) return erroreCard(r);
  const q = JF.qtv.trim().toLowerCase(), now = Date.now();
  const L = r.canali.filter(c => !q || c.nome.toLowerCase().includes(q) || (c.prog?.nome || "").toLowerCase().includes(q) || String(c.numero || "") === q)
    .sort((a, b) => (parseFloat(a.numero) || 1e9) - (parseFloat(b.numero) || 1e9) || a.nome.localeCompare(b.nome, LOC));
  const riga = c => {
    const s = Date.parse(c.prog?.inizio || ""), e = Date.parse(c.prog?.fine || ""), pc = e > s ? Math.max(0, Math.min(100, (now - s) / (e - s) * 100)) : 0;
    return `<button class="jf1tv" data-act="jfCh" data-id="${esc(c.id)}"><span class="jf1lg">${c.logo ? `<img src="${esc(c.logo)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<em>${iniziali(c.nome)}</em></span>
      <span class="tx"><small>${c.numero ? esc(c.numero) + " · " : ""}${esc(c.nome)}</small><b>${esc(c.prog?.nome || t("Nessuna guida", "No guide"))}</b>
        ${c.prog?.inizio ? `<span>${ora(c.prog.inizio)}–${ora(c.prog.fine)}${c.prog.ep ? " · " + esc(c.prog.ep) : ""}</span><span class="bar jf1tb"><i style="width:${pc.toFixed(1)}%"></i></span>` : ""}</span></button>`;
  };
  return card("📺 " + t("TV in diretta", "Live TV"), `<input class="inp jf1q" type="search" style="margin-bottom:12px" placeholder="🔍 ${t("Cerca un canale o un programma…", "Search a channel or programme…")}" data-jfqtv="1" value="${esc(JF.qtv)}" autocomplete="off">
    ${L.length ? `<div class="jf1tvs">${L.map(riga).join("")}</div>` : empty(t("Nessun canale trovato.", "No channels found."))}
    <p class="small muted" style="margin-top:10px">${t("Tocca un canale e scegli dove guardarlo.", "Tap a channel and choose where to watch it.")}</p>`, { cls: "span3", right: `<span class="small muted">${r.totale} ${t("canali", "channels")}</span>` });
}

/* ---------- Download (qBittorrent) ---------- */
const BYTE = { "b/s": 1, "kb/s": 1e3, "kib/s": 1024, "mb/s": 1e6, "mib/s": 1048576, "gb/s": 1e9, "gib/s": 1073741824, "bit/s": .125, "kbit/s": 125, "mbit/s": 125e3, "gbit/s": 125e6 };
function velocita(id) {
  if (!ok(id) || isNaN(+S[id].state)) return "—";
  const b = +S[id].state * (BYTE[String(attr(id, "unit_of_measurement") || "kb/s").toLowerCase()] ?? 1e3);
  return b >= 1e6 ? fnum(b / 1e6, 1) + " MB/s" : b >= 1e3 ? Math.round(b / 1e3) + " KB/s" : Math.round(b) + " B/s";
}
const num = id => ok(id) && !isNaN(+S[id].state) ? Math.round(+S[id].state) : "—";
function sezioneDownload() {
  const M = qb(); if (!M) return "";
  const cs = S[M.connection_status]?.state, stTag = cs === "connected" ? ["ok", t("collegato", "connected")] : cs === "firewalled" ? ["warn", t("dietro firewall", "firewalled")] : [cs ? "bad" : "info", cs ? t("non collegato", "not connected") : "—"];
  const alt = M.alternative_speed && S[M.alternative_speed]?.state === "on", err = +S[M.errored_torrents]?.state || 0;
  const st = (k, v, cls = "") => `<div class="stat ${cls}"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const D = LAYOUT.jfDisco && S[LAYOUT.jfDisco] ? LAYOUT.jfDisco : null, du = D ? attr(D, "unit_of_measurement") || "" : "", dv = D && ok(D) ? +S[D].state : null;
  return card("⬇️ " + t("Download", "Downloads"), `<div class="jf1st">${st("↓ " + t("Scarica", "Down"), velocita(M.download_speed))}${st("↑ " + t("Carica", "Up"), velocita(M.upload_speed))}
      ${st("⚡ " + t("Attivi", "Active"), num(M.active_torrents))}${st("📦 " + t("Tutti", "All"), num(M.all_torrents))}</div>
    <div class="jf1st sm">${st(t("Fermi", "Idle"), num(M.inactive_torrents))}${st(t("In pausa", "Paused"), num(M.paused_torrents))}${st(t("Con errori", "Errored"), num(M.errored_torrents), err ? "jf1bad" : "")}</div>
    ${D ? `<div class="jf1dk"><div class="row between"><b>💽 ${t("Disco dei media", "Media disk")}</b><span>${dv != null && !isNaN(dv) ? `<b>${fnum(dv, du === "%" ? 0 : 1)} ${esc(du)}</b> ${t("liberi", "free")}` : "—"}</span></div>
      ${du === "%" && dv != null ? `<div class="bar ${dv < 10 ? "jf1lw" : ""}"><i style="width:${Math.max(1, 100 - dv)}%"></i></div><div class="small muted">${fnum(100 - dv, 0)}% ${t("usato", "used")}</div>` : ""}</div>` : ""}
    ${M.alternative_speed ? `<div class="li" style="margin-top:12px"><span class="ic">🐢</span><div class="tx"><b>${t("Velocità ridotta", "Reduced speed")}</b><span>${alt ? t("Accesa: limita la banda per non rallentare la rete di casa", "On: limits bandwidth so the home network stays fast") : t("Spenta", "Off")}</span></div>
      <button class="sw ${alt ? "on" : ""}" data-act="toggle" data-id="${M.alternative_speed}" aria-label="${t("Velocità ridotta", "Reduced speed")}" aria-pressed="${alt}"><i></i></button></div>` : ""}
    ${UI.edit && isAdmin() ? `<button class="btn sm" style="margin-top:12px" data-act="jfDisco">💽 ${D ? t("Cambia il sensore del disco", "Change the disk sensor") : t("Scegli il sensore dello spazio libero", "Pick the free-space sensor")}</button>
      <p class="small muted" style="margin-top:6px">${t("Facoltativo: un sensore con lo spazio libero del disco dove finiscono film e serie (GB, TB o %).", "Optional: a sensor with the free space of the disk where films and series end up (GB, TB or %).")}</p>` : ""}`,
    { cls: "span3", right: `<span class="tag ${stTag[0]}">${stTag[1]}</span>` });
}

/* ---------- ✏️ Modifica: TV abbinate, installazione, disco ---------- */
function cardModifica(I) {
  if (!UI.edit || !isAdmin()) return "";
  const J = [...jfTutti()].sort((a, b) => jfPronto(b) - jfPronto(a) || nmHA(a).localeCompare(nmHA(b), LOC)), TV = tvCasa();
  const opz = (tv) => { const v = LAYOUT.jfTv?.[tv], p = proposta(tv);
    return `<option value="" ${!v ? "selected" : ""}>✨ ${t("Automatico", "Automatic")}${p ? ": " + esc(nmHA(p)) : " · " + t("nessuno", "none")}</option>
      ${J.map(j => `<option value="${esc(j)}" ${v === j ? "selected" : ""}>${esc(nmHA(j))}${jfPronto(j) ? "" : " · " + t("Jellyfin chiuso", "Jellyfin closed")}</option>`).join("")}
      <option value="none" ${v === "none" ? "selected" : ""}>🚫 ${t("Nessuno", "None")}</option>`; };
  return card("✏️ " + t("TV e Jellyfin", "TVs and Jellyfin"), `<p class="small muted" style="margin:0 2px 12px;line-height:1.45">${t("Abbina ogni TV al suo lettore Jellyfin (l'app Jellyfin installata sulla TV): così «Sulla TV» accende la TV, apre Jellyfin e manda il titolo. Il lettore compare in Home Assistant la prima volta che apri l'app Jellyfin sulla TV.", "Pair each TV with its Jellyfin player (the Jellyfin app on the TV): «On the TV» then turns the TV on, opens Jellyfin and sends the title. The player shows up in Home Assistant the first time you open the Jellyfin app on the TV.")}</p>
    ${TV.length ? `<div class="stack">${TV.map(tv => `<label class="fld1 jf1ab"><span>📺 ${esc(nm(tv))}</span><select data-chg="jfAbb" data-id="${esc(tv)}">${opz(tv)}</select></label>`).join("")}</div>`
      : empty(t("Nessuna TV nella pagina Media.", "No TV on the Media page."))}
    ${!J.length ? `<p class="small muted" style="margin-top:8px">${t("Nessun lettore Jellyfin ancora: apri l'app Jellyfin sulla TV, poi torna qui.", "No Jellyfin player yet: open the Jellyfin app on the TV, then come back here.")}</p>` : ""}
    ${(I?.voci || []).length > 1 ? `<label class="fld1" style="margin-top:14px"><span>🎞️ ${t("Quale Jellyfin usare", "Which Jellyfin to use")}</span><select data-chg="jfVoce">${I.voci.map(v => `<option value="${esc(v.id)}" ${I.voce === v.id ? "selected" : ""}>${esc(v.nome)}</option>`).join("")}</select></label>` : ""}`, { cls: "span3" });
}

/* ================= pagina ================= */
function schede(I) {
  const L = [];
  if (I && !I.errore && I.film + I.serie > 0) L.push(["film", "🎞️", t("Film e serie", "Films & series")]);
  if (I && !I.errore && I.tv) L.push(["tv", "📺", t("TV in diretta", "Live TV")]);
  if (qb()) L.push(["download", "⬇️", t("Download", "Downloads")]);
  return L;
}
function bannerAttesa() {
  const a = JF.att; if (!a) return "";
  const sec = Math.max(0, JF_ATTESA - Math.round((Date.now() - a.t0) / 1000));
  const fase = { accendo: t("Accendo la TV…", "Turning the TV on…"), apro: t("Apro Jellyfin sulla TV…", "Opening Jellyfin on the TV…"), aspetto: t("Aspetto Jellyfin sulla TV…", "Waiting for Jellyfin on the TV…"),
    manuale: t("Questa TV non apre Jellyfin da sola: aprilo con il telecomando, poi parte…", "This TV can't open Jellyfin by itself: open it with the remote, then it starts…") }[a.fase];
  return `<section class="card jf1at" role="status"><span class="jf1spin" aria-hidden="true"></span><div class="tx"><b>📺 ${esc(nm(a.tv))} · ${esc(a.nome)}</b><span>${fase} ${sec ? `(${sec} s)` : ""}</span></div>
    <button class="btn sm" data-act="jfAnnulla">${t("Annulla", "Cancel")}</button></section>`;
}
function pagina() {
  guardaCambi();
  const I = info();
  if (!I) return `<div class="g g3">${card("🎬 " + t("Film e TV", "Films & TV"), attesa(), { cls: "span3" })}</div>`;
  if (I.errore) return `<div class="g g3">${cardRipr() ? `<div class="span3">${cardRipr()}</div>` : ""}${erroreCard(I)}${cardModifica(null)}${qb() ? sezioneDownload() : ""}</div>`;
  const T = schede(I); if (!T.some(x => x[0] === JF.tab)) JF.tab = T[0]?.[0] || "film";
  const corpo = JF.tab === "tv" ? sezioneTv() : JF.tab === "download" ? sezioneDownload() : `<div class="span3 jf1fs">${sezioneFilm(I)}</div>`;
  return `<div class="g g3 jf1p">
    ${T.length > 1 ? `<nav class="span3 jf1tabs" role="tablist">${T.map(([k, ic, l]) => `<button role="tab" class="${k === JF.tab ? "on" : ""}" aria-selected="${k === JF.tab}" data-act="jfTab" data-v="${k}"><span>${ic}</span>${l}</button>`).join("")}</nav>` : ""}
    ${cardRipr() ? `<div class="span3">${cardRipr()}</div>` : ""}
    ${cardModifica(I)}
    ${corpo}
    ${bannerAttesa()}
  </div>`;
}
/* la griglia si allunga da sola arrivando in fondo (il pulsante resta, per chi non scorre) */
let oss = null, ossEl = null;
function dopo() {
  const el = document.getElementById("jf1more");
  if (el === ossEl) return;
  oss?.disconnect(); ossEl = el; if (!el || !window.IntersectionObserver) return;
  oss = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting) && UI.page === "film") { oss.disconnect(); ossEl = null; ACT.jfAltri(); } }, { rootMargin: "600px" });
  oss.observe(el);
}

/* ================= scheda del titolo e del canale ================= */
function dettaglio(id) { return cached("jf:it:" + chiaveV() + ":" + id, 10 * 60e3, () => sicuro(chiedi("jf_item", { item: id }))); }
function episodi(id) { return cached("jf:ep:" + chiaveV() + ":" + id, 5 * 60e3, () => sicuro(chiedi("jf_episodi", { item: id }))); }
function schedaTitolo() {
  const id = JF.sel?.id; if (!id) return "";
  const d = dettaglio(id), x = { ...(JF.base[id] || {}), ...(d && !d.errore ? d : {}) };
  const meta = [x.anno, x.tipo === "serie" ? t("Serie TV", "TV series") + (x.stagioni ? ` · ${x.stagioni} ${x.stagioni === 1 ? t("stagione", "season") : t("stagioni", "seasons")}` : "") : durataT(x.min), x.eta, voto(x.voto)].filter(Boolean);
  const sf = x.sfondo || x.largo;
  return `<div class="jf1sh">
    <div class="jf1hero" style="${colore(x.nome)}">${sf ? `<img src="${esc(sf)}" alt="" onerror="this.remove()">` : ""}<button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <div class="jf1inf"><span class="jf1pi big" style="${colore(x.nome)}">${x.img ? `<img src="${esc(x.img)}" alt="" onerror="this.remove()">` : ""}<em>${iniziali(x.nome)}</em></span>
      <div class="tx"><h3>${esc(x.nome || "…")}</h3><div class="jf1mt">${meta.map((m, i) => `<span class="${String(m).startsWith("★") ? "st" : ""}">${esc(m)}</span>`).join("")}</div>
        ${(x.generi || []).length ? `<div class="small muted">${esc(x.generi.slice(0, 4).join(" · "))}</div>` : ""}
        ${x.vista && !x.visto ? `<div class="bar jf1vb"><i style="width:${x.vista}%"></i></div><div class="small muted">${t("visto al", "watched")} ${Math.round(x.vista)}%</div>` : x.visto ? `<div class="small jf1vs">✓ ${t("Già visto", "Watched")}</div>` : ""}</div></div>
    ${d?.errore ? `<p class="jf1tr">⚠️ ${esc(d.msg)}</p>` : x.trama ? `<p class="jf1tr">${esc(x.trama)}</p>` : !d ? `<div class="jf1tr">${attesa()}</div>` : ""}
    ${x.tipo === "serie" ? elencoEpisodi(id) : ""}
    <div class="fl1 jf1dh">${t("Dove vuoi guardarlo?", "Where do you want to watch it?")}</div>${destinazioni()}</div>`;
}
function elencoEpisodi(id) {
  const r = episodi(id);
  if (!r) return `<div class="fl1 jf1dh">${t("Episodi", "Episodes")}</div><div class="jf1pad">${attesa()}</div>`;
  if (r.errore) return `<p class="jf1tr">⚠️ ${esc(r.msg)}</p>`;
  if (!r.stagioni.length) return "";
  const tutti = r.stagioni.flatMap(s => s.episodi.map(e => ({ ...e, s: s.n })));
  if (!tutti.some(e => e.id === JF.ep)) JF.ep = r.prossimo || tutti[0].id;
  const cur = tutti.find(e => e.id === JF.ep);
  if (JF.stag == null || !r.stagioni.some(s => s.n === JF.stag)) JF.stag = cur?.s ?? r.stagioni[0].n;
  const S_ = r.stagioni.find(s => s.n === JF.stag) || r.stagioni[0];
  const nomeS = s => s.n == null ? t("Speciali", "Specials") : s.n === 0 ? t("Speciali", "Specials") : t("Stagione ", "Season ") + s.n;
  return `<div class="fl1 jf1dh">${t("Episodio da guardare", "Episode to watch")}</div>
    ${r.stagioni.length > 1 ? `<div class="jf1ch jf1ss">${r.stagioni.map(s => `<button class="${s.n === JF.stag ? "on" : ""}" data-act="jfStag" data-v="${s.n ?? ""}">${esc(nomeS(s))}</button>`).join("")}</div>` : ""}
    <div class="jf1eps">${S_.episodi.map(e => `<button class="jf1ep ${e.id === JF.ep ? "on" : ""}" data-act="jfEp" data-id="${esc(e.id)}" aria-pressed="${e.id === JF.ep}">
      <span class="jf1et" style="${colore(e.nome)}">${e.img ? `<img src="${esc(e.img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<em>${e.n ?? ""}</em>${e.vista && !e.visto ? `<i class="jf1pg" style="width:${e.vista}%"></i>` : ""}</span>
      <span class="tx"><b>${e.n != null ? e.n + ". " : ""}${esc(e.nome)}</b><span>${[durataT(e.min), e.visto ? "✓ " + t("visto", "watched") : e.id === r.prossimo ? "● " + t("il prossimo", "up next") : ""].filter(Boolean).join(" · ")}</span></span>
      ${e.id === JF.ep ? `<i class="jf1ec" aria-hidden="true">▶︎</i>` : ""}</button>`).join("")}</div>`;
}
function schedaCanale() {
  const c = JF.sel?.canale; if (!c) return "";
  return `<div class="sh-head"><div class="row" style="gap:12px"><span class="jf1lg big">${c.logo ? `<img src="${esc(c.logo)}" alt="" onerror="this.remove()">` : ""}<em>${iniziali(c.nome)}</em></span>
      <div><h3>${esc(c.nome)}</h3><div class="small muted">${c.prog?.inizio ? `${ora(c.prog.inizio)}–${ora(c.prog.fine)} · ` : ""}${esc(c.prog?.nome || "")}</div></div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">${t("Dove vuoi guardarlo?", "Where do you want to watch it?")}</div>${destinazioni()}`;
}
/* ---------- «Dove vuoi guardarlo?» ---------- */
const localeHost = h => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?fe80|\[?fd|[^.]+$|.+\.local$|.+\.lan$|.+\.home$)/i.test(h || "");
function destinazioni() {
  const TV = tvAbbinate().map(([tv, j]) => [tv, vivo(j)]), legati = new Set(TV.map(([, j]) => j));
  const altri = jfLettori().filter(j => !legati.has(j));
  const sotto = (tv, j) => jfPronto(j) ? t("Jellyfin aperto", "Jellyfin open") : accesa(tv) ? t("apro Jellyfin", "I'll open Jellyfin") : ha(tv, F_ON) ? t("si accende da sola", "turns on by itself") : t("accendila e apri Jellyfin", "turn it on and open Jellyfin");
  const I = info(), web = I && !I.errore ? I.web : "";
  return `<div class="jf1wh">
    ${TV.map(([tv, j]) => `<button class="jf1go pri" data-act="jfGo" data-d="tv" data-id="${esc(tv)}"><span>📺</span><b>${esc(nm(tv))}</b><em>${sotto(tv, j)}</em></button>`).join("")}
    ${altri.map(j => `<button class="jf1go" data-act="jfGo" data-d="jf" data-id="${esc(j)}"><span>▶︎</span><b>${esc(nmHA(j))}</b><em>${t("Jellyfin aperto", "Jellyfin open")}</em></button>`).join("")}
    ${web ? `<button class="jf1go" data-act="jfGo" data-d="qui"><span>📱</span><b>${t("Questo dispositivo", "This device")}</b><em>${t("apre Jellyfin nel browser", "opens Jellyfin in the browser")}</em></button>` : ""}</div>
    ${!TV.length && !altri.length ? `<p class="small muted jf1nt">${t("Per guardarlo sulla TV apri l'app Jellyfin sulla TV: compare qui.", "To watch it on the TV open the Jellyfin app on the TV: it shows up here.")}${isAdmin() && tvCasa().length && jfTutti().length ? " " + t("Oppure abbina la TV al suo lettore Jellyfin in ✏️ Modifica.", "Or pair the TV with its Jellyfin player in ✏️ Edit.") : ""}</p>` : ""}`;
}
/** cosa mandare: il film, l'episodio scelto o il canale */
function daGuardare() {
  const s = JF.sel; if (!s) return null;
  if (s.canale) return { id: s.canale.id, nome: s.canale.nome, tipo: "channel" };
  const d = dettaglio(s.id), x = { ...(JF.base[s.id] || {}), ...(d && !d.errore ? d : {}) };
  if (!x.tipo) return null;   // la scheda non è ancora arrivata (titolo aperto da «Continua a guardare»)
  if (x.tipo === "serie") {
    const r = episodi(s.id); const e = r?.stagioni?.flatMap(z => z.episodi).find(z => z.id === JF.ep);
    if (!e) return null;
    return { id: e.id, nome: `${x.nome} · ${e.nome}`, tipo: "episode" };
  }
  return { id: s.id, nome: x.nome || "", tipo: x.tipo === "episodio" ? "episode" : "movie" };
}
const manda = (j, g) => svc("media_player", "play_media", { media_content_id: g.id, media_content_type: g.tipo }, { entity_id: j });
/** apre l'app Jellyfin sulla TV, se l'integrazione della TV lo sa fare (come i pulsanti delle app della pagina Media) */
async function apriApp(tv) {
  const sl = attr(tv, "source_list") || [], src = sl.find(s => typeof s === "string" && /jellyfin/i.test(s));
  if (src && ha(tv, 2048)) { await svc("media_player", "select_source", { source: src }, { entity_id: tv }); return true; }
  const al = attr(tv, "app_list"), app = Array.isArray(al) ? al.map(x => typeof x === "string" ? [x, x] : [x?.name || x?.title, x?.id || x?.app_id]).find(([n]) => /jellyfin/i.test(n || ""))
    : al && typeof al === "object" ? Object.entries(al).find(([n]) => /jellyfin/i.test(n)) : null;
  if (app) { await svc("media_player", "play_media", { media_content_type: "app", media_content_id: app[1] || app[0] }, { entity_id: tv }); return true; }
  const pl = REG[tv]?.platform, rm = idsDi("remote").find(r => REG[r]?.device && REG[r].device === REG[tv]?.device);
  if (pl === "androidtv_remote" && rm) { await svc("remote", "turn_on", { activity: "market://launch?id=org.jellyfin.androidtv" }, { entity_id: rm }); return true; }
  if (pl === "androidtv" || pl === "firetv") { await svc("media_player", "select_source", { source: "org.jellyfin.androidtv" }, { entity_id: tv }); return true; }
  return false;
}
const pausa = ms => new Promise(r => setTimeout(r, ms));
async function sullaTv(tv, g) {
  if (!abbinato(tv) || !g) return;
  const j = () => vivo(abbinato(tv));
  if (jfPronto(j())) { await manda(j(), g); return toast(`📺 ${g.nome} · ${nm(tv)}`); }
  const a = JF.att = { tv, nome: g.nome, fase: "accendo", t0: Date.now() }; render();
  const via = () => JF.att !== a;   // annullato o sostituito
  try {
    if (!accesa(tv) && ha(tv, F_ON)) { await svc("media_player", "turn_on", {}, { entity_id: tv }); await pausa(4000); }
    if (via()) return;
    a.fase = "apro"; render();
    const aperta = await apriApp(tv).catch(() => false);
    a.fase = aperta ? "aspetto" : "manuale"; render();
    while (!via() && Date.now() - a.t0 < JF_ATTESA * 1000) {
      if (jfPronto(j())) { await pausa(1500); if (via()) return; await manda(j(), g); JF.att = null; render(); return toast(`📺 ${g.nome} · ${nm(tv)}`); }
      await pausa(1000); render();
    }
    if (via()) return;
    JF.att = null; render();
    toast(aperta ? t(`Jellyfin non ha risposto sulla ${nm(tv)}: aprilo sulla TV e riprova.`, `Jellyfin didn't answer on ${nm(tv)}: open it on the TV and try again.`)
      : t(`Apri Jellyfin sulla ${nm(tv)} e riprova: questa TV non lo apre da sola.`, `Open Jellyfin on ${nm(tv)} and try again: this TV can't open it by itself.`), true);
  } catch { if (JF.att === a) { JF.att = null; render(); } }
}
function suQuesto(g) {
  const I = info(); if (!I?.web) return;
  const u = `${I.web}/web/#/details?id=${encodeURIComponent(g.id)}${I.server ? "&serverId=" + encodeURIComponent(I.server) : ""}`;
  let h = ""; try { h = new URL(I.web).hostname; } catch {}
  if (localeHost(h) && !localeHost(location.hostname)) toast(t("Jellyfin ha un indirizzo di casa: da fuori casa probabilmente non si apre.", "Jellyfin has a home address: away from home it probably won't open."), true);
  window.open(u, "_blank", "noopener");
}

/* ================= azioni ================= */
let qT = null;
document.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset?.jfq) { JF.q = el.value; clearTimeout(qT); qT = setTimeout(() => { JF.cerca = JF.q.trim(); JF.pagine = 1; render(); }, 380); render(); }
  if (el.dataset?.jfqtv) { JF.qtv = el.value; render(); }
});
Object.assign(ACT, {
  jfTab: el => { JF.tab = el.dataset.v; sSet("jf_tab", JF.tab); window.scrollTo(0, 0); render(); },
  jfTipo: el => { JF.tipo = el.dataset.v; JF.pagine = 1; sSet("jf_tipo", JF.tipo); render(); },
  jfGen: el => { JF.genere = el.dataset.v; JF.pagine = 1; if (el.dataset.v && JF.q.trim().length >= 3 && el.dataset.v.toLowerCase().includes(JF.q.trim().toLowerCase())) { JF.q = ""; JF.cerca = ""; } render(); },
  jfAltri: () => { JF.pagine++; render(); },
  jfRiprova: () => { uncache("jf:"); render(); },
  jfIntegr: () => apriHA("/config/integrations/integration/jellyfin"),
  jfApri: el => { const id = el.dataset.id; JF.sel = { id }; JF.ep = el.dataset.ep || null; JF.stag = null; openSheet(schedaTitolo); },
  jfCh: el => { const c = canali()?.canali?.find(x => x.id === el.dataset.id); if (c) { JF.sel = { canale: c }; openSheet(schedaCanale); } },
  jfEp: el => { JF.ep = el.dataset.id; render(); },
  jfStag: el => { JF.stag = el.dataset.v === "" ? null : +el.dataset.v; render(); },
  jfGo: el => {
    vibra();
    const g = daGuardare(); if (!g) return toast(t("Sto ancora chiedendo a Jellyfin, riprova tra un attimo", "Still asking Jellyfin, try again in a moment"), true);
    const d = el.dataset.d;
    closeSheet();
    if (d === "qui") return suQuesto(g);
    if (d === "tv") return sullaTv(el.dataset.id, g);
    manda(el.dataset.id, g).then(() => toast(`▶︎ ${g.nome} · ${nmHA(el.dataset.id)}`)).catch(() => {});
  },
  jfAnnulla: () => { JF.att = null; render(); },
  jfPP: el => svc("media_player", "media_play_pause", {}, { entity_id: el.dataset.id }),
  jfStop: el => svc("media_player", "media_stop", {}, { entity_id: el.dataset.id }),
  jfDisco: () => scegli({ titolo: "💽 " + t("Disco dei media", "Media disk"), sotto: t("Il sensore con lo spazio libero (GB, TB o %)", "The free-space sensor (GB, TB or %)"), auto: false, nessuno: true,
    attuale: LAYOUT.jfDisco || "", filtro: id => id.startsWith("sensor.") && /^(%|[kmgtp]i?b)$/i.test(String(attr(id, "unit_of_measurement") || "")),
    onPick: v => cambia(l => { if (v && v !== "none") l.jfDisco = v; else delete l.jfDisco; }, "💽 " + t("Disco dei media", "Media disk")) }),
});
CHG.jfOrd = el => { JF.ordine = el.value; JF.pagine = 1; sSet("jf_ord", JF.ordine); render(); };
CHG.jfAbb = el => { const tv = el.dataset.id, v = el.value;
  cambia(l => { const M = { ...(l.jfTv || {}) }; if (v) M[tv] = v; else delete M[tv]; if (Object.keys(M).length) l.jfTv = M; else delete l.jfTv; },
    "📺 " + nm(tv) + " · " + (v === "none" ? t("nessun lettore", "no player") : v ? nmHA(v) : t("automatico", "automatic"))); };
CHG.jfVoce = el => cambia(l => { l.jfVoce = el.value; }, "🎞️ Jellyfin").then(() => { uncache("jf:"); render(); });

const RICHIEDE = {
  cosa: t("I tuoi film e le serie di Jellyfin con le locandine, «Continua a guardare», gli episodi e la TV in diretta, da guardare sulla TV con un tocco.",
    "Your Jellyfin films and series with posters, «Continue watching», episodes and live TV, to watch on the TV with one tap."),
  serve: t("L'integrazione ufficiale Jellyfin di Home Assistant.", "Home Assistant's official Jellyfin integration."),
  integ: ["jellyfin"],
  passi: [t("Aggiungi l'integrazione Jellyfin con l'indirizzo del tuo server, utente e password.", "Add the Jellyfin integration with your server address, user and password."),
    t("Apri l'app Jellyfin sulla TV una volta: compare il suo lettore, da abbinare alla TV in ✏️ Modifica.", "Open the Jellyfin app on the TV once: its player shows up, to pair with the TV in ✏️ Edit."),
    t("Facoltativo: qBittorrent per vedere i download.", "Optional: qBittorrent to see the downloads.")],
  anteprima: [["🎞️", t("Catalogo", "Library"), t("126 film · 14 serie", "126 films · 14 series")], ["▶︎", t("Continua a guardare", "Continue watching"), t("mancano 23 min", "23 min left")]] };
page("film", { richiede: RICHIEDE, title: t("Film e TV", "Films & TV"), short: t("Film", "Films"), icon: "🎬", order: 34.5, editable: true,
  show: () => { const I = jfPresente() ? info() : null; return !!I && (!!I.errore || I.film + I.serie > 0 || !!I.tv); },
  badge: () => jfPresente() && inRipr().length > 0, render: pagina, after: dopo });
