/* 📰 Notizie nel saluto della Home (0.8.26): i titoli scorrono in una riga sotto la data, accanto all'orologio.
   Fonti, trovate da sole:
   - i sensori di Feedparser (HACS): attributo «entries» con title, summary, link, published;
   - Feedreader (ufficiale): non ha un elenco dei titoli, li tiene l'integrazione di 'Nduja (notizie.py, «nduja_dashboard/notizie»).
   Scelte della casa (✏️ del saluto, amministratori): LAYOUT.home.saluto.notizie = { fonti: [id… nell'ordine; senza = tutte], vel: "l" | "m" | "v" };
   su questo dispositivo sGet("nzVel") sceglie un'altra velocità. Solo notizie delle ultime 24 ore (se hanno la data), al massimo 15.
   Si ferma passandoci sopra o toccandola; con «meno movimento» i titoli non scorrono: uno alla volta ogni 6 secondi. */
import { S, ACT, LAYOUT, t, esc, nm, attr, allEnts, ws, sGet, sSet, sDel, render, cached, ago, openSheet, menoMoto } from "./core.js";
import { funzione, rigaFunzione } from "./integrazioni.js";

const MAX = 15, GIORNO = 864e5, MAX_RIASSUNTO = 600, CAMBIO = 6000;
/** toglie l'HTML (tag ed entità) da un riassunto */
export function senzaHtml(s) {
  const d = new DOMParser().parseFromString("<body>" + String(s || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ") + "</body>", "text/html");
  return (d.body.textContent || "").replace(/\s+/g, " ").trim();
}
const data = v => { const n = Date.parse(v || ""); return isNaN(n) ? null : n; };

/* ================= fonti ================= */
const feedparser = () => allEnts("sensor", id => Array.isArray(attr(id, "entries")) && attr(id, "entries").some(e => e && e.title)).map(id => ({
  id, nome: nm(id), tipo: "feedparser",
  voci: attr(id, "entries").filter(e => e && e.title).map(e => ({ titolo: String(e.title), link: e.link || e.links?.[0]?.href || "", quando: data(e.published || e.updated), riassunto: e.summary || e.description || "" })) }));
/* Feedreader: lo chiedo all'integrazione ogni 5 minuti (le notizie nuove arrivano lì anche a plancia chiusa) */
const feedreader = () => {
  const r = cached("nz:fr", 5 * 60000, () => ws({ type: "nduja_dashboard/notizie" }).catch(e => ({ errore: e?.code || String(e) })));
  return (r?.fonti || []).map(f => ({ id: "fr:" + f.id, nome: f.nome || f.id, tipo: "feedreader",
    voci: (f.voci || []).map(v => ({ titolo: String(v.titolo || ""), link: v.link || "", quando: data(v.quando), riassunto: v.riassunto || "" })).filter(v => v.titolo) }));
};
/** tutte le fonti trovate */
export const fontiTrovate = () => [...feedparser(), ...feedreader()];
const NZ = () => LAYOUT.home?.saluto?.notizie || {};
/** le fonti scelte, nell'ordine scelto (senza scelta: tutte) */
export function fontiScelte() {
  const T = fontiTrovate(), F = NZ().fonti;
  if (!Array.isArray(F)) return T;
  return F.map(id => T.find(x => x.id === id)).filter(Boolean);
}
/** i titoli da mostrare: ultime 24 ore (se c'è la data), i più nuovi prima, al massimo 15 */
export function notizie() {
  const ora = Date.now(), F = fontiScelte(), piu = F.length > 1, viste = new Set(), L = [];
  F.forEach((f, fi) => f.voci.forEach((v, vi) => {
    if (v.quando != null && ora - v.quando > GIORNO) return;
    const k = v.titolo.trim().toLowerCase(); if (viste.has(k)) return; viste.add(k);
    L.push({ ...v, fonte: piu ? f.nome : "", fi, vi });
  }));
  /* le più nuove prima; senza data restano nell'ordine della fonte */
  L.sort((a, b) => (b.quando ?? -1) - (a.quando ?? -1) || a.fi - b.fi || a.vi - b.vi);
  return L.slice(0, MAX);
}

/* ================= velocità ================= */
const VEL = () => ({ l: t("Lenta", "Slow"), m: t("Media", "Medium"), v: t("Veloce", "Fast") });
const PX = { l: 38, m: 62, v: 95 };   // pixel al secondo
export const velCasa = () => ["l", "m", "v"].includes(NZ().vel) ? NZ().vel : "m";
export const velQui = () => ["l", "m", "v"].includes(sGet("nzVel")) ? sGet("nzVel") : "";
const vel = () => velQui() || velCasa();

/* ================= la riga ================= */
let VISTE_NZ = [];
/** la riga che scorre (o, con «meno movimento», un titolo alla volta). vuota se non c'è niente da mostrare */
export function rigaNotizie(prova = false) {
  const L = notizie(); VISTE_NZ = L;
  if (!L.length) return "";
  const voce = (v, i) => `<button class="nz1i" data-act="nzApri" data-i="${i}" ${prova ? "tabindex=\"-1\"" : ""}>${v.fonte ? `<small>${esc(v.fonte)}</small>` : ""}${esc(v.titolo)}</button>`;
  if (menoMoto()) {
    const i = Math.floor(Date.now() / CAMBIO) % L.length;
    return `<div class="nz1 fermo" data-nz="1" aria-label="${t("Ultime notizie", "Latest news")}"><span class="nz1ic" aria-hidden="true">📰</span><div class="nz1w">${voce(L[i], i)}</div></div>`;
  }
  /* la durata dipende da quanto è lunga la fila: stessa velocità con 3 o con 15 titoli */
  const lung = L.reduce((s, v) => s + v.titolo.length + (v.fonte ? v.fonte.length * .7 : 0) + 4, 0) * 7.4;
  const sec = Math.max(12, Math.round(lung / PX[vel()]));
  const fila = L.map(voce).join(`<i aria-hidden="true">•</i>`);
  return `<div class="nz1" data-nz="1" aria-label="${t("Ultime notizie", "Latest news")}"><span class="nz1ic" aria-hidden="true">📰</span><div class="nz1w"><div class="nz1t" style="--nzd:${sec}s">
    <span class="nz1g">${fila}<i aria-hidden="true">•</i></span><span class="nz1g" aria-hidden="true">${fila.replace(/data-act="nzApri"/g, 'data-act="nzApri" tabindex="-1"')}<i>•</i></span></div></div></div>`;
}
/* con «meno movimento» cambio titolo ogni 6 secondi (solo se la riga è sullo schermo) */
/* il timer è allineato ai 6 secondi del titolo: cambia proprio quando cambia l'indice */
const giro = () => { if (document.querySelector(".nz1.fermo")) render(); setTimeout(giro, CAMBIO - Date.now() % CAMBIO + 40); };
setTimeout(giro, CAMBIO - Date.now() % CAMBIO + 40);

/* ================= il foglio ================= */
function foglio() {
  const L = VISTE_NZ.length ? VISTE_NZ : notizie();
  return `<div class="sh-head"><div><h3>📰 ${t("Ultime notizie", "Latest news")}</h3><div class="small muted">${esc(fontiScelte().map(f => f.nome).join(" · "))}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack nz1f">${L.map((v, i) => { const r = senzaHtml(v.riassunto);
      return `<article class="nz1a ${i === APERTA ? "sel" : ""}" ${i === APERTA ? 'id="nz1sel"' : ""}><div class="small muted">${[v.fonte, v.quando != null ? ago(new Date(v.quando).toISOString()) : ""].filter(Boolean).map(esc).join(" · ")}</div>
        <h4>${esc(v.titolo)}</h4>${r ? `<p>${esc(r.length > MAX_RIASSUNTO ? r.slice(0, MAX_RIASSUNTO).replace(/\s\S*$/, "") + "…" : r)}</p>` : ""}
        ${/^https?:\/\//i.test(v.link) ? `<a class="btn sm" href="${esc(v.link)}" target="_blank" rel="noopener noreferrer">↗ ${t("Apri l'articolo", "Open the article")}</a>` : ""}</article>`; }).join("")
      || `<div class="small muted">${t("Nessuna notizia nelle ultime 24 ore.", "No news in the last 24 hours.")}</div>`}</div>`;
}
let APERTA = -1;
ACT.nzApri = el => { APERTA = +el.dataset.i; openSheet(foglio); setTimeout(() => document.getElementById("nz1sel")?.scrollIntoView({ block: "nearest" }), 120); };

/* ================= ✏️ del saluto ================= */
const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}">${n}</button>`).join("")}</div>`;
/** il pezzo «📰 Notizie» nella finestra ⚙️ del saluto. salva(fn, msg) cambia LAYOUT.home.saluto */
export function cfgNotizie() {
  const T = fontiTrovate(), scelte = fontiScelte().map(f => f.id), ordine = [...scelte, ...T.map(f => f.id).filter(id => !scelte.includes(id))];
  if (!T.length) return `<div class="fl1">📰 ${t("Notizie", "News")}</div>
    <p class="small muted sl1n">${t("Nessuna fonte di notizie. Aggiungi l'integrazione Feedreader con l'indirizzo RSS di un giornale (per esempio https://www.ansa.it/sito/ansait_rss.xml), oppure Feedparser da HACS: i titoli compaiono qui da soli.", "No news source. Add the Feedreader integration with a newspaper's RSS address (for example https://www.ansa.it/sito/ansait_rss.xml), or Feedparser from HACS: the headlines show up here by themselves.")}</p>${rigaFunzione("notizie")}`;
  const riga = id => { const f = T.find(x => x.id === id), on = scelte.includes(id), i = scelte.indexOf(id);
    return `<div class="li nz1s"><div class="tx"><b>${esc(f.nome)}</b><span>${f.tipo === "feedreader" ? "Feedreader" : "Feedparser · " + esc(f.id)} · ${f.voci.length} ${t("titoli", "headlines")}</span></div>
      ${on && scelte.length > 1 ? `<span class="rd1pb"><button class="btn sm" data-act="nzSu" data-id="${esc(id)}" ${i ? "" : "disabled"} aria-label="${t("Su", "Up")}">↑</button><button class="btn sm" data-act="nzGiu" data-id="${esc(id)}" ${i < scelte.length - 1 ? "" : "disabled"} aria-label="${t("Giù", "Down")}">↓</button></span>` : ""}
      <button class="sw ${on ? "on" : ""}" data-act="nzFonte" data-id="${esc(id)}" aria-pressed="${on}" aria-label="${esc(f.nome)}"><i></i></button></div>`; };
  return `<div class="fl1">📰 ${t("Notizie", "News")}</div>
    <div class="stack">${ordine.map(riga).join("")}</div>
    <p class="small muted sl1n">${t("Accendi le fonti che vuoi e mettile in ordine. Si vedono solo le notizie delle ultime 24 ore, al massimo 15. Toccando un titolo si apre con il riassunto e il link.", "Turn on the sources you want and put them in order. Only news from the last 24 hours shows, 15 at most. Tapping a headline opens it with the summary and link.")}</p>
    <div class="fl1">🏃 ${t("Velocità", "Speed")}</div>${seg("nzVel", velCasa(), [["l", VEL().l], ["m", VEL().m], ["v", VEL().v]])}
    <div class="fl1" style="margin-top:10px">📱 ${t("Velocità solo su questo dispositivo", "Speed on this device only")}</div>${seg("nzVelQui", velQui(), [["", "🏠 " + t("Come la casa", "Like the home")], ["l", VEL().l], ["m", VEL().m], ["v", VEL().v]])}
    <p class="small muted sl1n">${t("Con «Meno movimento» (⚙️ Impostazioni o il telefono) i titoli non scorrono: ne compare uno alla volta.", "With «Reduce motion» (⚙️ Settings or the phone) headlines don't scroll: one shows at a time.")}</p>`;
}
/** azioni del pezzo Notizie: servono salSet di home.js */
export function azioniNotizie(salSet) {
  const nz = (fn, msg) => salSet(c => { const n = c.notizie = { ...(c.notizie || {}) }; fn(n); if (!n.vel) delete n.vel; if (!Object.keys(n).length) delete c.notizie; }, msg);
  const elenco = n => Array.isArray(n.fonti) ? n.fonti.filter(id => fontiTrovate().some(f => f.id === id)) : fontiTrovate().map(f => f.id);
  Object.assign(ACT, {
    nzFonte: el => { const id = el.dataset.id; nz(n => { const L = elenco(n); n.fonti = L.includes(id) ? L.filter(x => x !== id) : [...L, id];
      if (n.fonti.length === fontiTrovate().length && fontiTrovate().every((f, i) => f.id === n.fonti[i])) delete n.fonti; }, "📰 " + (fontiTrovate().find(f => f.id === id)?.nome || id)); },
    nzSu: el => nz(n => { const L = elenco(n), i = L.indexOf(el.dataset.id); if (i > 0) { [L[i - 1], L[i]] = [L[i], L[i - 1]]; n.fonti = L; } }),
    nzGiu: el => nz(n => { const L = elenco(n), i = L.indexOf(el.dataset.id); if (i >= 0 && i < L.length - 1) { [L[i + 1], L[i]] = [L[i], L[i + 1]]; n.fonti = L; } }),
    nzVel: el => { const v = el.dataset.v; nz(n => { if (v === "m") delete n.vel; else n.vel = v; }, "📰 " + VEL()[v]); },
    nzVelQui: el => { const v = el.dataset.v; if (v) sSet("nzVel", v); else sDel("nzVel"); render(true); },
  });
}

/* ✨ come averla */
funzione("notizie", { pagina: "home", paginaNome: () => "Home", icona: "📰", ord: 2.5, integ: ["feedreader", "feedparser"],
  titolo: () => t("Notizie a scorrimento nel saluto", "Scrolling news in the greeting"),
  cosa: () => t("Le ultime notizie che scorrono sotto la data, accanto all'orologio; toccandone una leggi il riassunto e apri l'articolo.", "The latest news scrolling under the date, next to the clock; tap one to read the summary and open the article."),
  testo: () => t("📰 Per le ultime notizie nel saluto.", "📰 For the latest news in the greeting."),
  manca: () => !fontiTrovate().length });
