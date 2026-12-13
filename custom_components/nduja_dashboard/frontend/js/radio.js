/* 📻 Radio (0.8.26): in cima alla pagina Musica le tue radio preferite, dove suonano (anche su più casse insieme) e la radio sveglia.
   Due modi:
   - le preferite di 'Nduja: LAYOUT.radio = { preferite: [{ nome, uuid?, url?, logo?, tunein? }], casse: [di partenza per la casa], noPacchetto };
     si scelgono in ✏️ (amministratori) cercando su Radio Browser o con l'indirizzo del flusso. Sugli Echo (Alexa Media Player) partono
     con TuneIn e il nome della stazione, sulle altre casse con il flusso di Radio Browser (media-source://radio_browser/<uuid>) o l'indirizzo.
     Le casse scelte si ricordano su questo dispositivo (sGet("rdCasse")); di partenza valgono quelle della casa.
     Le sveglie sono nei dati della casa (sezione «radio»): le fa suonare l'integrazione (radio.py), anche a plancia chiusa.
   - un package per le web radio già installato (input_select.stazioni_radio_alexa / _gh con i loro input_boolean.web_radio_*,
     input_number.volume_radio_*, la sveglia input_boolean.sveglia_* e input_datetime.ora_sveglia_*): 'Nduja mostra le SUE stazioni e le
     comanda attraverso il package, sveglia compresa (senza crearne una seconda). In ✏️ un interruttore passa alle preferite di 'Nduja. */
import { S, REG, DEVICES, nomeNorm, ACT, CHG, LAYOUT, t, LOC, esc, nm, nmHA, ok, attr, ents, allEnts, card, empty, svc, ws, sGet, sSet, sDel, toast, render, cached, VISTE,
  isAdmin, openSheet, closeSheet, isTV, AREAS, areaOf, hhmm } from "./core.js";
import { cambia } from "./edit.js";
import { casa, casaCambia, casaErrore } from "./casa.js";
import { funzione, rigaFunzione, pulsante } from "./integrazioni.js";

const PLAY_MEDIA = 512, VOLUME = 4;
const piatt = id => REG[id]?.platform || "";
const isAlexa = id => piatt(id) === "alexa_media";
const suona = id => S[id]?.state === "playing";
const RB = "media-source://radio_browser";

/* ================= le casse ================= */
/** le casse a cui mandare la radio: tutti i lettori che ricevono contenuti, tranne le TV */
export const casseRadio = () => ents("media_player", id => ((attr(id, "supported_features") || 0) & PLAY_MEDIA) === PLAY_MEDIA && !isTV(id) && ok(id) && !(LAYOUT.musica?.noDove || []).includes(id))
  .sort((a, b) => nm(a).localeCompare(nm(b), LOC));
const TIPI = () => [["alexa", "🗣️", "Alexa", isAlexa], ["cast", "🔊", "Google Cast", id => piatt(id) === "cast"], ["sonos", "🔊", "Sonos", id => piatt(id) === "sonos"],
  ["ma", "🎶", "Music Assistant", id => piatt(id) === "music_assistant"], ["altre", "🎵", t("Altre casse", "Other speakers"), () => true]];
const tipoDi = id => TIPI().find(x => x[3](id));
/** le casse divise per tipo: [[chiave, icona, nome, [casse]]] */
const perTipo = L => TIPI().map(([k, ic, n]) => [k, ic, n, L.filter(id => tipoDi(id)[0] === k)]).filter(x => x[3].length);

/* ================= Radio Browser c'è? (lo vedo dai media di Home Assistant: vale anche per chi non è amministratore) ================= */
const rbOk = () => cached("rd:rb", 30 * 60000, async () => {
  const r = await ws({ type: "media_source/browse_media" });
  return (r?.children || []).some(c => (c.media_content_id || "").startsWith(RB));
}) === true;

/* ================= scelte ================= */
const RC = () => LAYOUT.radio || {};
const preferite = () => (Array.isArray(RC().preferite) ? RC().preferite : []).filter(p => p && p.nome && (p.uuid || p.url || p.tunein || p.nome));
const chiave = p => p.uuid ? "u:" + p.uuid : p.url ? "l:" + p.url : "n:" + p.nome;
/** salva LAYOUT.radio (solo amministratori); se resta vuota sparisce */
const salvaR = (fn, msg) => cambia(l => { l.radio = JSON.parse(JSON.stringify(l.radio || {})); fn(l.radio);
  if (!l.radio.preferite?.length) delete l.radio.preferite; if (l.radio.loghiPkg && !Object.keys(l.radio.loghiPkg).length) delete l.radio.loghiPkg; if (!l.radio.casse?.length) delete l.radio.casse; if (!l.radio.noPacchetto) delete l.radio.noPacchetto;
  if (!Object.keys(l.radio).length) delete l.radio; }, msg);
const leggiJ = k => { try { const v = JSON.parse(sGet(k) || "null"); return v; } catch { return null; } };
/** le casse di partenza della casa (quelle che esistono ancora) */
const casseCasa = () => (RC().casse || []).filter(id => casseRadio().includes(id));
/** dove suona su questo dispositivo: la scelta di qui, altrimenti quella della casa */
const casseQui = () => { const v = leggiJ("rdCasse"); return Array.isArray(v) ? v.filter(id => casseRadio().includes(id)) : casseCasa(); };
const sceltaQui = () => Array.isArray(leggiJ("rdCasse"));

/* ================= package delle web radio già installati ================= */
const GIORNI_PKG = ["lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica"];
const PKG = () => [
  { k: "alexa", pre: "alexa", nome: "Alexa", ic: "🗣️", add: "script.add_alexa", rem: "script.remove_alexa", lista: "input_select.list_alexa_speaker_multiroom" },
  { k: "gh", pre: "gh", nome: "Google", ic: "🔊", add: "script.add_google", rem: "script.remove_google", lista: "input_select.list_google_speaker_multiroom" },
].map(p => ({ ...p, sel: `input_select.stazioni_radio_${p.k}`, on: `input_boolean.web_radio_${p.k}`, vol: `input_number.volume_radio_${p.k}`, gruppo: `group.multiroom_${p.k}`,
  sv: `input_boolean.sveglia_${p.k}`, oraOn: `input_datetime.ora_sveglia_${p.k}_on`, oraOff: `input_datetime.ora_sveglia_${p.k}_off`,
  giorni: GIORNI_PKG.map(g => `input_boolean.${p.pre}_sveglia_${g}`) }));
const pacchettiTrovati = () => PKG().filter(p => S[p.sel] && S[p.on]);
/** uso il package? c'è e in ✏️ non si è scelto di passare alle preferite di 'Nduja */
const pacchetti = () => RC().noPacchetto ? [] : pacchettiTrovati();
/** le stazioni del package: le opzioni della select, senza le righe «-- … --» */
const stazioniPkg = p => (attr(p.sel, "options") || []).filter(o => o && !/^\s*--.*--\s*$/.test(o));
/* i loghi del package: il sensore della stazione scelta li dà uno alla volta (entity_picture); li ricordo su questo dispositivo */
let LOGHI = null;
const loghi = () => LOGHI ||= (leggiJ("rdLoghi") || {});
function ricordaLogo(p) {
  const cur = S[p.sel]?.state; if (!cur) return;
  const s = allEnts("sensor", id => /^sensor\.(template_)?radio_/.test(id) && S[id].state === cur && /\S/.test(String(attr(id, "entity_picture") || "")));
  const u = s.length ? String(attr(s[0], "entity_picture")).trim() : "";
  if (u && /^(\/|https?:)/.test(u) && loghi()[p.k + "|" + cur] !== u) { loghi()[p.k + "|" + cur] = u; sSet("rdLoghi", JSON.stringify(loghi())); }
}
/* tutti i loghi scritti nel file del package, letti da Home Assistant (radio.py → radio_loghi, 0.8.26.2) */
const loghiFile = () => cached("rd:loghi", 10 * 60000, () => ws({ type: "nduja_dashboard/radio_loghi" }).then(r => r?.loghi || {}).catch(() => ({}))) || {};
/** il logo di una stazione del package: quello scelto in ✏️, quello del file del package, quello visto suonare su questo dispositivo */
/* 0.8.31.2: solo immagini. Un flusso audio messo come logo (<img src="…mp3">) l'iPhone lo scarica senza fine: la pagina si piantava */
const immagine = u => /^(\/|https?:)/.test(u || "") && /\.(jpe?g|png|gif|webp|svg|avif)(\?.*)?$/i.test(u) ? u : "";
const nonAudio = u => /^(\/|https?:)/.test(u || "") && !/\.(mp3|aac|m3u8?|pls|ogg|opus|flac)(\?.*)?$/i.test(u) ? u : "";
const logoPkg = (p, nome) => nonAudio(RC().loghiPkg?.[p.k + "|" + nome]) || [loghiFile()[p.k]?.[nome], loghi()[p.k + "|" + nome]].map(immagine).find(Boolean) || "";
/** la cassa di un nome del package (le opzioni della lista sono i nomi delle casse) */
/* 0.8.30.1: il nome si confronta anche con quello del dispositivo e senza spazi doppi, maiuscole o accenti: con Alexa Media
   il nome visibile può essere «dispositivo + entità» («Echo Show  di Giovanni Echo Show di Giovanni») o avere davanti la stanza (si guarda anche l'entity_id: «Echo Show 8 di Giovanni» → media_player.echo_show_8_di_giovanni),
   e prima la cassa non veniva trovata, così il tasto la aggiungeva sempre e non la toglieva mai */
/* 0.8.31.4: con più casse dello stesso nome («Cameretta Vince» come Chromecast e come Google Home) vince quella già nel gruppo,
   poi quella accesa: prima prendeva la prima della lista, che non era mai nel gruppo, e il tasto la aggiungeva sempre */
const cassaDalNome = (n, membri = []) => { const w = nomeNorm(n); if (!w) return null;
  const nomi = id => [nmHA(id), DEVICES[REG[id]?.device]?.name, id.split(".")[1].replace(/_/g, " ")].filter(Boolean).map(nomeNorm);
  let L = allEnts("media_player", id => nomi(id).includes(w));
  if (!L.length) L = allEnts("media_player", id => nomi(id).some(x => x.endsWith(" " + w) || x.startsWith(w + " ")));
  return L.find(id => membri.includes(id)) || L.find(id => !["off", "unavailable", "unknown"].includes(S[id]?.state)) || L[0] || null; };

/* ================= disegni ================= */
/* il riquadro senza logo: le iniziali su un colore che dipende dal nome (sempre lo stesso per la stessa stazione) */
const tinta = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const iniziali = s => String(s).replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "📻";
const logo = (nome, img) => `<span class="rd1l" style="--h:${tinta(nome)}"><span>${esc(iniziali(nome))}</span>${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span>`;
const eq = () => `<i class="mu1eq" aria-hidden="true"><b></b><b></b><b></b></i>`;
const riquadro = (nome, img, on, act, extra) => `<button class="rd1t ${on ? "on" : ""}" data-act="${act}" ${extra} aria-pressed="${on}">${logo(nome, img)}<b>${esc(nome)}</b>${on ? eq() : ""}</button>`;
const volume = (v, chg, extra = "") => `<div class="mpv1 rd1v">${v > .5 ? "🔊" : "🔉"}<input type="range" min="0" max="100" value="${Math.round((v || 0) * 100)}" data-chg="${chg}" ${extra} aria-label="${t("Volume", "Volume")}"><em>${Math.round((v || 0) * 100)}</em></div>`;

/* ================= le preferite di 'Nduja ================= */
/** cosa mandare a una cassa per far partire la stazione (come radio.py) */
function comando(id, p) {
  if (isAlexa(id)) { const n = String(p.tunein || p.nome || "").trim(); return n ? { media_content_id: n, media_content_type: "TUNEIN" } : null; }
  if (p.uuid) return { media_content_id: `${RB}/${p.uuid}`, media_content_type: "music" };
  if (p.url) return { media_content_id: p.url, media_content_type: "music" };
  return null;
}
/** cosa suona adesso (partito da qui): { k, casse } */
const ora = () => { const o = leggiJ("rdOra"); return o && Array.isArray(o.casse) ? o : null; };
/** la stazione suona? (partita dalla plancia, oppure una cassa ha il suo flusso) */
function suonaP(p) {
  const o = ora();
  if (o && o.k === chiave(p) && o.casse.some(suona)) return true;
  return !!p.uuid && casseRadio().some(id => suona(id) && String(attr(id, "media_content_id") || "").includes(p.uuid));
}
const casseOra = () => { const o = ora(); return o ? o.casse.filter(id => S[id]) : []; };
async function suonaPref(p) {
  const C = casseQui();
  if (!C.length) { toast("🔈 " + t("Scegli prima dove suonare, qui sotto.", "First choose where to play, below."), true); return; }
  const fatte = [], no = [];
  for (const id of C) { const d = comando(id, p); if (!d) { no.push(id); continue; } try { await svc("media_player", "play_media", d, { entity_id: id }); fatte.push(id); } catch { no.push(id); } }
  if (fatte.length) { sSet("rdOra", JSON.stringify({ k: chiave(p), casse: fatte })); toast("📻 " + p.nome + " · " + fatte.map(nm).join(", ")); }
  if (no.length && !fatte.length) toast(t("Questa stazione non parte su ", "This station can't play on ") + no.map(nm).join(", "), true);
  render();
}
function fermaTutto(L) {
  for (const id of L) svc("media_player", "media_stop", {}, { entity_id: id }).catch(() => {});
  sDel("rdOra"); toast("⏹ " + t("Radio spenta", "Radio off")); render();
}
/** «Dove suona»: una riga con le casse scelte; «Cambia» apre il foglio con tutte le casse divise per tipo (multiroom) */
function doveSuona() {
  const scelte = casseQui(); if (!casseRadio().length) return "";
  return `<div class="rd1ds"><span class="rd1dt">🔈 <b>${t("Suona su", "Plays on")}</b> ${scelte.length ? esc(scelte.map(nm).join(", ")) : `<span class="muted">${t("nessuna cassa scelta", "no speaker chosen")}</span>`}</span>
    <button class="btn sm ${scelte.length ? "" : "pri"}" data-act="rdDove">${scelte.length ? "✏️ " + t("Cambia", "Change") : "🔈 " + t("Scegli le casse", "Choose speakers")}</button></div>`;
}
function foglioCasse() {
  const C = casseRadio(), scelte = casseQui();
  const chip = id => `<button class="mu1c rd1c ${scelte.includes(id) ? "act" : ""} ${suona(id) ? "play" : ""}" data-act="rdCassa" data-id="${id}" aria-pressed="${scelte.includes(id)}">
    <span class="ic">${scelte.includes(id) ? "✓" : tipoDi(id)[1]}</span><span class="tx"><b>${esc(nm(id))}</b><small>${esc([AREAS[areaOf(id)]?.name, suona(id) && attr(id, "media_title") ? "▶ " + attr(id, "media_title") : ""].filter(Boolean).join(" · ") || tipoDi(id)[2])}</small></span>${suona(id) ? eq() : ""}</button>`;
  const casaDiversa = JSON.stringify([...scelte].sort()) !== JSON.stringify([...casseCasa()].sort());
  return `<div class="sh-head"><div><h3>🔈 ${t("Dove suona la radio", "Where the radio plays")}</h3><div class="small muted">${t("Tocca una o più casse: la radio parte su tutte insieme. La scelta vale per questo dispositivo.", "Tap one or more speakers: the radio starts on all of them together. The choice applies to this device.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${perTipo(C).map(([, ic, n, L]) => `<div class="rd1g"><span class="rd1gn">${ic} ${esc(n)}</span><div class="mu1cs rd1cs">${L.map(chip).join("")}</div></div>`).join("")}
    <p class="small muted rd1n">${t("Gli Echo suonano la radio con TuneIn, le altre casse con il flusso della stazione. Le casse tolte in ⚙️ di «Dove ascolti» qui non compaiono.", "Echo devices play the station via TuneIn, the other speakers with the station's stream. Speakers removed in «Where to listen» ⚙️ don't show here.")}</p>
    ${sceltaQui() && casaDiversa ? `<div class="row rd1b"><button class="btn sm ghost" data-act="rdCasseCasa">🏠 ${t("Come la casa", "Like the home")}${casseCasa().length ? " (" + esc(casseCasa().map(nm).join(", ")) + ")" : ""}</button>
      ${isAdmin() ? `<button class="btn sm" data-act="rdCasseSalva">💾 ${t("Usa questa scelta per tutta la casa", "Use this choice for the whole home")}</button>` : ""}</div>` : ""}`;
}
function controlliNduja() {
  const L = casseOra().filter(suona); if (!L.length) return "";
  const p = preferite().find(x => chiave(x) === ora()?.k), V = L.filter(id => ((attr(id, "supported_features") || 0) & VOLUME) === VOLUME);
  const v = V.length ? V.reduce((s, id) => s + (+attr(id, "volume_level") || 0), 0) / V.length : null;
  return `<div class="rd1on"><span class="rd1ont">${eq()} <b>${esc(p?.nome || attr(L[0], "media_title") || "Radio")}</b><small>${esc(L.map(nm).join(", "))}</small></span>
    ${v != null ? volume(v, "rdVol") : ""}<button class="btn sm" data-act="rdStop">⏹ ${t("Spegni", "Stop")}</button></div>`;
}
function corpoNduja() {
  const P = preferite();
  const griglia = P.length ? `<div class="rd1s">${P.map((p, i) => riquadro(p.nome, p.logo, suonaP(p), "rdSuona", `data-i="${i}"`)).join("")}</div>`
    : empty(isAdmin() ? t("Nessuna radio preferita: tocca ✏️ e cercale su Radio Browser, oppure aggiungile con l'indirizzo.", "No favourite stations: tap ✏️ and search for them on Radio Browser, or add them by address.")
      : t("Nessuna radio preferita: le sceglie chi gestisce la casa.", "No favourite stations: whoever manages the home chooses them."));
  return griglia + controlliNduja() + doveSuona();
}

/* ================= il package ================= */
function corpoPkg() {
  const L = pacchetti();
  return L.map(p => {
    ricordaLogo(p);
    const on = S[p.on].state === "on", cur = S[p.sel].state, st = stazioniPkg(p), v = +S[p.vol]?.state;
    const titolo = L.length > 1 ? `<div class="fl1 rd1h">${p.ic} ${esc(p.nome)}</div>` : "";
    const griglia = `<div class="rd1s">${st.map((n, i) => riquadro(n, logoPkg(p, n), on && n === cur, "rdPkg", `data-k="${p.k}" data-i="${i}"`)).join("")}</div>`;
    const ctr = on ? `<div class="rd1on"><span class="rd1ont">${eq()} <b>${esc(cur)}</b><small>${esc(membriPkg(p).map(nm).join(", ") || p.nome)}</small></span>
      ${S[p.vol] ? volume(isFinite(v) ? v : 0, "rdPkgVol", `data-k="${p.k}"`) : ""}<button class="btn sm" data-act="rdPkgStop" data-k="${p.k}">⏹ ${t("Spegni", "Stop")}</button></div>` : "";
    return titolo + griglia + ctr + multiroomPkg(p);
  }).join("") + `<p class="small muted rd1n">📦 ${t("Stazioni, casse e sveglia del package che hai già: 'Nduja lo comanda, non lo cambia.", "Stations, speakers and alarm from the package you already have: 'Nduja controls it, it doesn't change it.")}</p>`;
}
const membriPkg = p => (attr(p.gruppo, "entity_id") || []).filter(id => S[id]);
function multiroomPkg(p) {
  const O = attr(p.lista, "options") || []; if (!O.length) return "";
  const M = membriPkg(p), si = !!S[p.add] && !!S[p.rem];
  const chip = n => { const id = cassaDalNome(n, M), dentro = !!id && M.includes(id);
    return `<button class="mu1c rd1c ${dentro ? "act" : ""} ${id && suona(id) ? "play" : ""}" ${si ? `data-act="rdPkgCassa" data-k="${p.k}" data-v="${esc(n)}"` : "disabled"} aria-pressed="${dentro}">
      <span class="ic">${dentro ? "✓" : p.ic}</span><span class="tx"><b>${esc(id ? nm(id) : n)}</b><small>${dentro ? t("Nel gruppo", "In the group") : t("Fuori", "Out")}</small></span></button>`; };
  return `<div class="fl1 rd1h">🔈 ${t("Dove suona", "Where it plays")} <small class="muted">${M.length ? M.length + (M.length === 1 ? t(" cassa", " speaker") : t(" casse", " speakers")) : t("nessuna cassa nel gruppo", "no speaker in the group")}</small></div>
    <div class="mu1cs">${O.map(chip).join("")}</div>`;
}

/* ================= la scheda ================= */
/** c'è un modo per suonare la radio? (un package, Radio Browser o un Echo con Alexa Media Player) */
const disponibile = () => pacchetti().length > 0 || rbOk() || casseRadio().some(isAlexa) || preferite().some(p => p.url);
export function cardRadio() {
  if (!casseRadio().length && !pacchettiTrovati().length) return "";
  const ed = isAdmin() ? `<button class="btn sm" data-act="rdEd" title="${t("Le tue radio", "Your stations")}" aria-label="${t("Modifica le radio", "Edit stations")}">✏️</button>` : "";
  if (!disponibile()) { const r = rigaFunzione("radio"); return r ? card("📻 Radio", r, { cls: "span3 rd1" }) : ""; }
  return card("📻 Radio", pacchetti().length ? corpoPkg() : corpoNduja(), { cls: "span3 rd1", right: ed }) + cardSveglia();
}

/* ================= ⏰ radio sveglia ================= */
const GG = () => [t("Lun", "Mon"), t("Mar", "Tue"), t("Mer", "Wed"), t("Gio", "Thu"), t("Ven", "Fri"), t("Sab", "Sat"), t("Dom", "Sun")];
const giorniTesto = G => { const s = [...G].sort().join(""); return s === "0123456" ? t("Tutti i giorni", "Every day") : s === "01234" ? t("Lun–Ven", "Mon–Fri") : s === "56" ? t("Sab e Dom", "Sat & Sun") : [...G].sort().map(g => GG()[g]).join(" "); };
const sveglie = () => { const d = casa("radio"); return d?.stato === "ok" && Array.isArray(d.dati.sveglie) ? d.dati.sveglie : []; };
/** la prossima volta che suona (come radio.py, nell'ora di questo dispositivo) */
function prossima(sv) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(sv.ora || ""); if (!sv.on || !m || !(sv.giorni || []).length) return null;
  const n = new Date();
  const G = sv.giorni.map(Number);
  for (let d = 0; d < 8; d++) { const x = new Date(n.getFullYear(), n.getMonth(), n.getDate() + d, +m[1], +m[2]); if (G.includes((x.getDay() + 6) % 7) && x > n) return x; }
  return null;
}
const quandoTesto = d => { const oggi = new Date(), dom = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + 1);
  const g = d.toDateString() === oggi.toDateString() ? t("oggi", "today") : d.toDateString() === dom.toDateString() ? t("domani", "tomorrow") : d.toLocaleDateString(LOC, { weekday: "long" });
  return g + t(" alle ", " at ") + hhmm(d); };
function cardSveglia() {
  if (!casseRadio().length && !pacchetti().length) return "";
  if (pacchetti().length) { const L = pacchetti().filter(p => S[p.sv] && S[p.oraOn]); return L.length ? card("⏰ " + t("Radio sveglia", "Radio alarm"), L.map(svegliaPkg).join(""), { cls: "span3 rd1" }) : ""; }
  const d = casa("radio");
  if (casaErrore("radio") === "riavvia") return card("⏰ " + t("Radio sveglia", "Radio alarm"), empty(t("Riavvia Home Assistant per usare la radio sveglia (l'aggiornamento di 'Nduja non è ancora attivo).", "Restart Home Assistant to use the radio alarm (the 'Nduja update isn't active yet).")), { cls: "span3 rd1" });
  if (d?.stato !== "ok") return "";
  const L = sveglie(), P = preferite();
  const riga = sv => { const p = prossima(sv), st = sv.stazione || {};
    return `<div class="li rd1sv"><button class="tx" data-act="rdSvEd" data-id="${esc(sv.id)}"><b>⏰ ${esc(sv.ora || "—")}${sv.fine ? " → " + esc(sv.fine) : ""} · ${esc(giorniTesto(sv.giorni || []))}</b>
      <span>📻 ${esc(st.nome || "—")} · ${(sv.casse || []).filter(id => S[id]).map(id => esc(nm(id))).join(", ") || t("nessuna cassa", "no speaker")}${sv.volume != null ? " · 🔉 " + Math.round(sv.volume * 100) + "%" : ""}</span>
      ${p ? `<span class="rd1px">${t("Prossima: ", "Next: ")}${esc(quandoTesto(p))}</span>` : ""}</button>
      <button class="sw ${sv.on ? "on" : ""}" data-act="rdSvOn" data-id="${esc(sv.id)}" aria-pressed="${!!sv.on}" aria-label="${t("Sveglia delle ", "Alarm at ")}${esc(sv.ora)}"><i></i></button></div>`; };
  const corpo = (L.length ? `<div class="stack">${L.map(riga).join("")}</div>` : empty(P.length ? t("Nessuna sveglia: la radio ti sveglia all'ora che vuoi, anche con la plancia chiusa.", "No alarm: the radio wakes you up when you want, even with the dashboard closed.")
    : t("Prima scegli almeno una radio preferita (✏️ qui sopra), poi la puoi usare come sveglia.", "First choose at least one favourite station (✏️ above), then you can use it as an alarm.")))
    + (P.length ? `<div class="row rd1b"><button class="btn sm" data-act="rdSvNuova">＋ ${t("Nuova sveglia", "New alarm")}</button></div>` : "");
  return card("⏰ " + t("Radio sveglia", "Radio alarm"), corpo, { cls: "span3 rd1" });
}
function svegliaPkg(p) {
  const on = S[p.sv].state === "on", hm = id => String(S[id]?.state || "").slice(0, 5);
  const G = p.giorni.map((id, i) => [id, i]).filter(([id]) => S[id]);
  return `<div class="li rd1sv"><div class="tx"><b>${pacchetti().length > 1 ? p.ic + " " + esc(p.nome) + " · " : ""}⏰ ${esc(hm(p.oraOn))}${S[p.oraOff] ? " → " + esc(hm(p.oraOff)) : ""}</b>
      <span>${t("Suona la stazione scelta qui sopra (", "Plays the station chosen above (")}${esc(S[p.sel].state)}${t(") sulle casse del gruppo.", ") on the group's speakers.")}</span></div>
      <button class="sw ${on ? "on" : ""}" data-act="rdPkgSv" data-k="${p.k}" aria-pressed="${on}" aria-label="${t("Sveglia", "Alarm")}"><i></i></button></div>
    <div class="rd1ore"><label class="fld1"><span>${t("Accende alle", "Turns on at")}</span><input type="time" value="${esc(hm(p.oraOn))}" data-chg="rdPkgOra" data-id="${p.oraOn}"></label>
      ${S[p.oraOff] ? `<label class="fld1"><span>${t("Spegne alle", "Turns off at")}</span><input type="time" value="${esc(hm(p.oraOff))}" data-chg="rdPkgOra" data-id="${p.oraOff}"></label>` : ""}</div>
    ${G.length ? `<div class="vr1 rd1gg">${G.map(([id, i]) => `<button class="${S[id].state === "on" ? "on" : ""}" data-act="rdPkgG" data-id="${id}" aria-pressed="${S[id].state === "on"}">${GG()[i]}</button>`).join("")}</div>` : ""}`;
}

/* ---------- editor di una sveglia (foglio) ---------- */
let SV = null;   // la sveglia che si sta cambiando (copia)
const nuovoId = () => "sv" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function foglioSveglia() {
  if (!SV) return "";
  const P = preferite(), C = casseRadio(), k = SV.stazione ? chiave(SV.stazione) : "";
  const esiste = sveglie().some(x => x.id === SV.id);
  return `<div class="sh-head"><div><h3>⏰ ${t("Radio sveglia", "Radio alarm")}</h3><div class="small muted">${t("Suona anche con la plancia chiusa: ci pensa Home Assistant.", "It plays even with the dashboard closed: Home Assistant takes care of it.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="fl1">📅 ${t("Giorni", "Days")}</div>
    <div class="vr1 rd1gg">${GG().map((g, i) => `<button class="${SV.giorni.includes(i) ? "on" : ""}" data-act="rdEdG" data-g="${i}" aria-pressed="${SV.giorni.includes(i)}">${g}</button>`).join("")}</div>
    <div class="rd1ore"><label class="fld1"><span>${t("Accende alle", "Turns on at")}</span><input type="time" value="${esc(SV.ora)}" data-chg="rdEdOra"></label>
      <label class="fld1"><span>${t("Spegne alle (facoltativo)", "Turns off at (optional)")}</span><input type="time" value="${esc(SV.fine || "")}" data-chg="rdEdFine"></label></div>
    <p class="small muted rd1n">${t("Senza ora di spegnimento la radio resta accesa finché non la spegni tu.", "Without a stop time the radio stays on until you turn it off.")}</p>
    <label class="fld1"><span>📻 ${t("Stazione", "Station")}</span><select data-chg="rdEdSt">${P.map((p, i) => `<option value="${i}" ${chiave(p) === k ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></label>
    <div class="fl1">🔈 ${t("Casse", "Speakers")}</div>
    ${perTipo(C).map(([, ic, n, L]) => `<div class="rd1g"><span class="rd1gn">${ic} ${esc(n)}</span><div class="vr1">${L.map(id => `<button class="${SV.casse.includes(id) ? "on" : ""}" data-act="rdEdC" data-id="${id}" aria-pressed="${SV.casse.includes(id)}">${esc(nm(id))}</button>`).join("")}</div></div>`).join("")}
    <div class="fl1">🔉 ${t("Volume", "Volume")}</div>${volume(SV.volume ?? .3, "rdEdVol")}
    <div class="row rd1b"><button class="btn pri" data-act="rdEdSalva">💾 ${t("Salva", "Save")}</button>
      <button class="btn sm" data-act="rdEdProva" title="${t("La fa partire adesso sulle casse scelte", "Starts it now on the chosen speakers")}">▶ ${t("Prova adesso", "Try now")}</button>
      ${esiste ? `<button class="btn sm ghost" data-act="rdEdVia">🗑 ${t("Elimina", "Delete")}</button>` : ""}</div>`;
}

/* ================= ✏️ le tue radio (amministratori) ================= */
const RBS = { pila: [], filtro: "", vista: 120 };
const sfogliaRB = id => cached("rd:br:" + id, 10 * 60000, () => ws({ type: "media_source/browse_media", media_content_id: id }).catch(e => ({ errore: e?.message || e?.code || String(e) })));
const uuidDi = c => { const m = /^media-source:\/\/radio_browser\/([^/?#]+)$/.exec(c.media_content_id || ""); return m && c.can_play && !c.can_expand ? m[1] : null; };
let VISTI = [];
function cercaRB() {
  if (!rbOk()) return `<div class="small muted rd1n">${t("Per cercare tra migliaia di radio serve l'integrazione ufficiale Radio Browser (si aggiunge in un attimo, senza account).", "To search thousands of stations you need the official Radio Browser integration (quick to add, no account).")}</div><div class="row rd1b">${pulsante("radio_browser", "pri")}</div>`;
  const id = RBS.pila.at(-1)?.id || RB, r = sfogliaRB(id);
  const cr = `<div class="mu1cr rd1cr"><button data-act="rdBr" data-i="0">📻 Radio Browser</button>${RBS.pila.map((x, i) => `<span>›</span><button data-act="rdBr" data-i="${i + 1}">${esc(x.title)}</button>`).join("")}</div>`;
  if (!r) return cr + `<div class="small muted">${t("Carico…", "Loading…")}</div>`;
  if (r.errore) return cr + `<div class="small muted">⚠️ ${esc(r.errore)}</div>`;
  const f = RBS.filtro.trim().toLowerCase(), F = (r.children || []).filter(c => !f || String(c.title || "").toLowerCase().includes(f));
  VISTI = F.slice(0, RBS.vista);
  const fatti = new Set(preferite().map(chiave));
  const riga = (c, i) => { const u = uuidDi(c);
    if (!u) return c.can_expand ? `<button class="li" data-act="rdBrApri" data-i="${i}"><span class="ic">📁</span><div class="tx"><b>${esc(c.title)}</b></div><span class="muted">›</span></button>` : "";
    const gia = fatti.has("u:" + u);
    return `<div class="li">${logo(c.title, c.thumbnail)}<div class="tx"><b>${esc(c.title)}</b></div><button class="btn sm ${gia ? "" : "pri"}" data-act="rdAgg" data-i="${i}" ${gia ? "disabled" : ""}>${gia ? "✓ " + t("C'è", "Added") : "＋ " + t("Aggiungi", "Add")}</button></div>`; };
  return cr + `<label class="fld1"><span>🔎 ${t("Cerca in questo elenco", "Search this list")}</span><input id="rd1q" type="search" value="${esc(RBS.filtro)}" placeholder="${t("Nome della radio…", "Station name…")}" autocomplete="off"></label>
    <div class="stack rd1el">${VISTI.map(riga).join("") || `<div class="small muted">${t("Niente qui: prova un'altra cartella (per paese o per lingua).", "Nothing here: try another folder (by country or language).")}</div>`}</div>
    ${F.length > RBS.vista ? `<button class="btn sm" data-act="rdBrAltri">${t("Altre ", "More ")}(${F.length - RBS.vista})</button>` : ""}`;
}
function foglioRadio() {
  const P = preferite(), T = pacchettiTrovati(), alexa = casseRadio().some(isAlexa);
  const pkg = T.length ? `<div class="li"><div class="tx"><b>📦 ${t("Uso il package che hai già", "I use the package you already have")}</b><span>${esc(T.map(p => p.nome).join(" + "))} · ${t("spento: le preferite di 'Nduja e la sua radio sveglia", "off: 'Nduja's favourites and its radio alarm")}</span></div>
    <button class="sw ${RC().noPacchetto ? "" : "on"}" data-act="rdPkgUsa" aria-pressed="${!RC().noPacchetto}" aria-label="${t("Usa il package", "Use the package")}"><i></i></button></div>` : "";
  const pref = (p, i) => `<div class="rd1pe">${logo(p.nome, p.logo)}<div class="tx"><b>${esc(p.nome)}</b><small>${esc(p.uuid ? "Radio Browser" : p.url ? p.url : "TuneIn")}</small></div>
      <span class="rd1pb"><button class="btn sm" data-act="rdSu" data-i="${i}" ${i ? "" : "disabled"} aria-label="${t("Su", "Up")}">↑</button><button class="btn sm" data-act="rdGiu" data-i="${i}" ${i < P.length - 1 ? "" : "disabled"} aria-label="${t("Giù", "Down")}">↓</button><button class="btn sm ghost" data-act="rdVia" data-i="${i}" aria-label="${t("Togli", "Remove")}: ${esc(p.nome)}">✕</button></span>
      <details class="rd1pd"><summary>${t("Logo e nome per Alexa", "Logo and name for Alexa")}</summary>
        <label class="fld1"><span>${t("Immagine (indirizzo, anche /local/…)", "Image (address, /local/… too)")}</span><input type="text" value="${esc(p.logo || "")}" data-chg="rdLogo" data-i="${i}" placeholder="/local/loghi/radio.png"></label>
        ${alexa ? `<label class="fld1"><span>${t("Nome TuneIn (quello che si dice ad Alexa)", "TuneIn name (what you'd say to Alexa)")}</span><input type="text" value="${esc(p.tunein || p.nome)}" data-chg="rdTunein" data-i="${i}"></label>` : ""}
      </details></div>`;
  return `<div class="sh-head"><div><h3>📻 ${t("Le tue radio", "Your stations")}</h3><div class="small muted">${t("Valgono per tutta la casa. Si salva subito.", "They apply to the whole home. Saved immediately.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${pkg}
    ${T.length && !RC().noPacchetto ? `<p class="small muted rd1n">${t("Con il package acceso stazioni, casse e sveglia sono le sue: le cambi da lì. Spegnilo per scegliere qui le tue preferite.", "With the package on, stations, speakers and alarm are its own: change them there. Turn it off to choose your favourites here.")}</p>
    <div class="fl1">🖼 ${t("Loghi delle stazioni", "Station logos")}</div>
    <p class="small muted rd1n">${t("Li prendo da soli dal file del package. Se uno manca o non ti piace, scrivi l'indirizzo dell'immagine (anche /local/…); vuoto = quello del package.", "I take them from the package file by myself. If one is missing or you don't like it, write the image address (/local/… too); empty = the package's one.")}</p>
    <div class="stack">${T.map(p => stazioniPkg(p).map(n => `<div class="rd1pe">${logo(n, logoPkg(p, n))}<div class="tx"><b>${esc(n)}</b><small>${T.length > 1 ? esc(p.nome) : ""}</small></div><span></span>
      <label class="fld1 rd1pd"><input type="text" value="${esc(RC().loghiPkg?.[p.k + "|" + n] || "")}" data-chg="rdLogoPkg" data-k="${p.k}" data-v="${esc(n)}" placeholder="${esc(loghiFile()[p.k]?.[n] || "/local/loghi/radio.png")}" aria-label="${t("Logo di ", "Logo of ")}${esc(n)}"></label></div>`).join("")).join("")}</div>` : `
    <div class="fl1">⭐ ${t("Preferite", "Favourites")} <small class="muted">${P.length}</small></div>
    <div class="stack">${P.map(pref).join("") || `<div class="small muted">${t("Ancora nessuna: cercale qui sotto.", "None yet: search for them below.")}</div>`}</div>
    <div class="fl1">🔎 ${t("Cerca su Radio Browser", "Search Radio Browser")}</div>${cercaRB()}
    <div class="fl1">🔗 ${t("Aggiungi con l'indirizzo del flusso", "Add with the stream address")}</div>
    <div class="rd1ore"><label class="fld1"><span>${t("Nome", "Name")}</span><input id="rd1n" type="text" placeholder="${t("La mia radio", "My station")}"></label>
      <label class="fld1"><span>${t("Indirizzo (http… .mp3, .aac, .m3u8)", "Address (http… .mp3, .aac, .m3u8)")}</span><input id="rd1u" type="url" placeholder="https://…"></label></div>
    <div class="row rd1b"><button class="btn sm" data-act="rdAggUrl">＋ ${t("Aggiungi", "Add")}</button></div>
    ${alexa ? `<p class="small muted rd1n">🗣️ ${t("Sugli Echo la radio parte con TuneIn: conta il «Nome TuneIn» (di solito basta il nome della stazione).", "On Echo devices the station starts with TuneIn: the «TuneIn name» is what counts (usually the station name is enough).")}</p>` : ""}
    <div class="fl1">🏠 ${t("Dove suona di partenza", "Default speakers")}</div>
    <p class="small muted rd1n">${t("Le casse già scelte su ogni dispositivo che non ha fatto una sua scelta.", "The speakers chosen on every device that hasn't made its own choice.")}</p>
    <div class="vr1">${casseRadio().map(id => `<button class="${casseCasa().includes(id) ? "on" : ""}" data-act="rdCasaC" data-id="${id}" aria-pressed="${casseCasa().includes(id)}">${tipoDi(id)[1]} ${esc(nm(id))}</button>`).join("")}</div>`}`;
}

/* ================= azioni ================= */
const sposta = (i, d) => salvaR(r => { const L = r.preferite || []; const j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; });
const svSalva = (fn, msg) => casaCambia("radio", d => { d.sveglie = Array.isArray(d.sveglie) ? d.sveglie : []; return fn(d.sveglie); }, msg);
const pkgDi = el => PKG().find(p => p.k === el.dataset.k);
Object.assign(ACT, {
  rdSuona: el => { const p = preferite()[+el.dataset.i]; if (!p) return; if (suonaP(p)) fermaTutto(casseOra()); else suonaPref(p); },
  rdStop: () => fermaTutto(casseOra()),
  rdDove: () => openSheet(foglioCasse),
  rdCassa: el => { const id = el.dataset.id, L = new Set(casseQui()); if (L.has(id)) L.delete(id); else L.add(id); sSet("rdCasse", JSON.stringify([...L])); render(); },
  rdCasseCasa: () => { sDel("rdCasse"); render(); toast("🏠 " + t("Casse come la casa", "Speakers like the home")); },
  rdCasseSalva: () => { const L = casseQui(); salvaR(r => { r.casse = L; }, "🏠 " + t("Casse di partenza: ", "Default speakers: ") + (L.map(nm).join(", ") || "—")).then(() => sDel("rdCasse")); },
  rdCasaC: el => { const id = el.dataset.id; salvaR(r => { const L = new Set((r.casse || []).filter(x => S[x])); if (L.has(id)) L.delete(id); else L.add(id); r.casse = [...L]; }); },
  /* package */
  rdPkg: async el => { const p = pkgDi(el), n = stazioniPkg(p || {})[+el.dataset.i]; if (!p || !n) return;
    if (S[p.on].state === "on" && S[p.sel].state === n) { svc("input_boolean", "turn_off", {}, { entity_id: p.on }).catch(() => {}); return; }
    try { if (S[p.sel].state !== n) await svc("input_select", "select_option", { option: n }, { entity_id: p.sel });
      if (S[p.on].state !== "on") await svc("input_boolean", "turn_on", {}, { entity_id: p.on }); toast("📻 " + n); } catch {} },
  rdPkgStop: el => { const p = pkgDi(el); if (p) svc("input_boolean", "turn_off", {}, { entity_id: p.on }).then(() => toast("⏹ " + t("Radio spenta", "Radio off"))).catch(() => {}); },
  rdPkgCassa: async el => { const p = pkgDi(el), n = el.dataset.v; if (!p) return; const M = membriPkg(p), id = cassaDalNome(n, M), dentro = !!id && M.includes(id);
    try { await svc("input_select", "select_option", { option: n }, { entity_id: p.lista }); await new Promise(r => setTimeout(r, 600));
      await svc("script", "turn_on", {}, { entity_id: dentro ? p.rem : p.add }); toast((dentro ? "➖ " : "➕ ") + (id ? nm(id) : n)); } catch {} },
  rdPkgSv: el => { const p = pkgDi(el); if (p) svc("input_boolean", "toggle", {}, { entity_id: p.sv }).catch(() => {}); },
  rdPkgG: el => svc("input_boolean", "toggle", {}, { entity_id: el.dataset.id }).catch(() => {}),
  rdPkgUsa: () => { const no = !RC().noPacchetto; salvaR(r => { if (no) r.noPacchetto = true; else delete r.noPacchetto; }, no ? "⭐ " + t("Uso le preferite di 'Nduja", "Using 'Nduja's favourites") : "📦 " + t("Uso il package", "Using the package")); },
  /* ✏️ */
  rdEd: () => { RBS.pila = []; RBS.filtro = ""; RBS.vista = 120; openSheet(foglioRadio); },
  rdBr: el => { RBS.pila.length = +el.dataset.i; RBS.filtro = ""; RBS.vista = 120; render(true); },
  rdBrApri: el => { const c = VISTI[+el.dataset.i]; if (!c) return; RBS.pila.push({ id: c.media_content_id, title: c.title }); RBS.filtro = ""; RBS.vista = 120; render(true); },
  rdBrAltri: () => { RBS.vista += 120; render(true); },
  rdAgg: el => { const c = VISTI[+el.dataset.i], u = c && uuidDi(c); if (!u) return;
    const p = { nome: String(c.title).trim(), uuid: u, ...(c.thumbnail ? { logo: c.thumbnail } : {}) };
    salvaR(r => { r.preferite = (r.preferite || []).filter(x => chiave(x) !== chiave(p)).concat([p]); }, "⭐ " + p.nome); },
  rdAggUrl: () => { const n = (document.getElementById("rd1n")?.value || "").trim(), u = (document.getElementById("rd1u")?.value || "").trim();
    if (!n || !/^https?:\/\/\S+$/i.test(u)) { toast(t("Scrivi il nome e un indirizzo che inizia con http:// o https://", "Write the name and an address starting with http:// or https://"), true); return; }
    salvaR(r => { r.preferite = (r.preferite || []).filter(x => chiave(x) !== "l:" + u).concat([{ nome: n, url: u }]); }, "⭐ " + n); },
  rdSu: el => sposta(+el.dataset.i, -1),
  rdGiu: el => sposta(+el.dataset.i, 1),
  rdVia: el => { const i = +el.dataset.i, p = preferite()[i]; if (p) salvaR(r => { r.preferite = (r.preferite || []).filter(x => chiave(x) !== chiave(p)); }, "✕ " + p.nome); },
  /* sveglie */
  rdSvOn: el => { const id = el.dataset.id; svSalva(L => { const s = L.find(x => x.id === id); if (!s) return false; s.on = !s.on; }, s => "⏰ " + (s.sveglie.find(x => x.id === id)?.on ? t("Sveglia accesa", "Alarm on") : t("Sveglia spenta", "Alarm off"))); },
  rdSvNuova: () => { const P = preferite(); if (!P.length) return;
    SV = { id: nuovoId(), on: true, giorni: [0, 1, 2, 3, 4], ora: "07:00", fine: "", stazione: { ...P[0] }, casse: casseQui().length ? casseQui() : casseRadio().slice(0, 1), volume: .3 }; openSheet(foglioSveglia); },
  rdSvEd: el => { const s = sveglie().find(x => x.id === el.dataset.id); if (!s) return; SV = JSON.parse(JSON.stringify({ giorni: [], casse: [], fine: "", ...s })); openSheet(foglioSveglia); },
  rdEdG: el => { const g = +el.dataset.g; SV.giorni = SV.giorni.includes(g) ? SV.giorni.filter(x => x !== g) : [...SV.giorni, g].sort(); render(); },
  rdEdC: el => { const id = el.dataset.id; SV.casse = SV.casse.includes(id) ? SV.casse.filter(x => x !== id) : [...SV.casse, id]; render(); },
  rdEdSalva: async () => {
    if (!/^\d{1,2}:\d{2}$/.test(SV.ora || "")) { toast(t("Scegli l'ora", "Choose the time"), true); return; }
    if (!SV.giorni.length) { toast(t("Scegli almeno un giorno", "Choose at least one day"), true); return; }
    if (!SV.casse.length) { toast(t("Scegli almeno una cassa", "Choose at least one speaker"), true); return; }
    const s = JSON.parse(JSON.stringify(SV));
    if (await svSalva(L => { const i = L.findIndex(x => x.id === s.id); if (i < 0) L.push(s); else L[i] = s; }, "⏰ " + t("Sveglia salvata: ", "Alarm saved: ") + s.ora)) { SV = null; closeSheet(); } },
  rdEdVia: async () => { const id = SV?.id; if (await svSalva(L => { const i = L.findIndex(x => x.id === id); if (i < 0) return false; L.splice(i, 1); }, "🗑 " + t("Sveglia eliminata", "Alarm deleted"))) { SV = null; closeSheet(); } },
  rdEdProva: () => { if (!SV?.casse.length) { toast(t("Scegli almeno una cassa", "Choose at least one speaker"), true); return; }
    const p = SV.stazione; SV.casse.forEach(async id => { const d = comando(id, p); if (!d) return;
      try { if (SV.volume != null) await svc("media_player", "volume_set", { volume_level: SV.volume }, { entity_id: id }); await svc("media_player", "play_media", d, { entity_id: id }); } catch {} });
    sSet("rdOra", JSON.stringify({ k: chiave(p), casse: SV.casse })); toast("▶ " + p.nome); },
});
CHG.rdVol = el => { const v = +el.value / 100; casseOra().filter(suona).forEach(id => svc("media_player", "volume_set", { volume_level: v }, { entity_id: id }).catch(() => {})); };
CHG.rdPkgVol = el => { const p = pkgDi(el); if (p) svc("input_number", "set_value", { value: Math.round(+el.value) / 100 }, { entity_id: p.vol }).catch(() => {}); };
CHG.rdPkgOra = el => { if (/^\d{2}:\d{2}$/.test(el.value)) svc("input_datetime", "set_datetime", { time: el.value + ":00" }, { entity_id: el.dataset.id }).then(() => toast("⏰ " + el.value)).catch(() => {}); };
CHG.rdLogoPkg = el => { const k = el.dataset.k + "|" + el.dataset.v, v = el.value.trim();
  salvaR(r => { r.loghiPkg = { ...(r.loghiPkg || {}) }; if (v) r.loghiPkg[k] = v; else delete r.loghiPkg[k]; }, "🖼 " + t("Logo salvato", "Logo saved")); };
CHG.rdLogo = el => { const i = +el.dataset.i, v = el.value.trim(); salvaR(r => { const p = (r.preferite || [])[i]; if (!p) return; if (v) p.logo = v; else delete p.logo; }, "🖼 " + t("Logo salvato", "Logo saved")); };
CHG.rdTunein = el => { const i = +el.dataset.i, v = el.value.trim(); salvaR(r => { const p = (r.preferite || [])[i]; if (!p) return; if (v && v !== p.nome) p.tunein = v; else delete p.tunein; }, "🗣️ " + t("Nome TuneIn salvato", "TuneIn name saved")); };
CHG.rdEdOra = el => { SV.ora = el.value; };
CHG.rdEdFine = el => { SV.fine = el.value || ""; };
CHG.rdEdSt = el => { const p = preferite()[+el.value]; if (p) SV.stazione = { ...p }; };
CHG.rdEdVol = el => { SV.volume = +el.value / 100; const em = el.nextElementSibling; if (em) em.textContent = el.value; };
/* il filtro della ricerca resta mentre il foglio si ridisegna */
document.addEventListener("input", e => { if (e.target.id === "rd1q") { RBS.filtro = e.target.value; RBS.vista = 120; clearTimeout(RBS.tm); RBS.tm = setTimeout(() => render(), 200); } });

/* ✨ «Cosa puoi aggiungere» e la riga «come averla» al posto della sezione */
funzione("radio", { pagina: "musica", paginaNome: () => t("Musica", "Music"), icona: "📻", ord: 33.2, integ: ["radio_browser", "alexa_media"],
  titolo: () => t("Le tue radio sulle casse", "Your stations on the speakers"),
  cosa: () => t("Le radio preferite con il logo, su una o più casse insieme, e la radio sveglia che suona anche a plancia chiusa.", "Favourite stations with their logos, on one or more speakers together, and a radio alarm that plays even with the dashboard closed."),
  testo: () => t("📻 Per ascoltare le tue radio sulle casse e svegliarti con la radio.", "📻 To listen to your stations on the speakers and wake up with the radio."),
  manca: () => casseRadio().length > 0 && !pacchettiTrovati().length });
/* Radio Browser «c'è» anche per chi non è amministratore (integrazioni.js) */
VISTE.radioBrowser = rbOk;
