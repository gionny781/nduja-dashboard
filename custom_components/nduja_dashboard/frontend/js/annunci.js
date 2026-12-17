/* 📢 Annunci completi (0.8.23), nella pagina Alexa (pages/alexa.js), sezione «Annunci».
   - Altoparlanti anche non Alexa: Google Home e Nest, Sonos e gli altri media_player che sanno parlare, con tts.speak e il motore di sintesi
     vocale scelto (proposta: il primo tts.* che c'è). Riconosciuti da soli dall'integrazione o dalla device_class «speaker»; le TV no.
     Con ✏️ (amministratori) se ne aggiungono o tolgono: LAYOUT.annunci.casse = { media_player: true | false }.
     Senza Echo la pagina c'è lo stesso e si chiama «Annunci».
   - 🔊 Volume di giorno e di notte: da che ora, quanto, per tutti o per ogni altoparlante, con «Applica adesso»; l'automazione
     «'Nduja · volume giorno e notte» (id nduja_annunci_volume) lo cambia agli orari.
     LAYOUT.annunci.vol = { on, g, n (0–100), daG, daN ("HH:MM"), per: { id: { g, n } | { no: true } } }
   - ⏰ Messaggi a orario: «a quest'ora, in questi giorni, di' questo testo» (più testi: uno a caso), su quali altoparlanti, anche «solo se c'è
     qualcuno in casa» (zone.home sopra 0). Ognuno è un'automazione «'Nduja · annuncio · …» (id nduja_annuncio_<id>), con interruttore, ✏️ e 🗑.
     LAYOUT.annunci.msg = [{ id, ora, giorni: ["mon"…], testi: [], a: [media_player], casa, tipo: "announce" | "tts" }]
   Le automazioni le scrive la plancia e le riscrive da sola quando cambiano le scelte (firme in LAYOUT.annunci.firme); le tolte si cancellano.
   Il motore di sintesi vocale: LAYOUT.annunci.tts. */
import { S, REG, ACT, CHG, LAYOUT, UI, IT, t, esc, nmHA, ok, attr, idsDi, deviceClass, isTV, svc, ws, api, cached, toast, openSheet, closeSheet, render,
  isAdmin, sicuro, etichettaNduja, ESEMPIO, memoGen, card } from "./core.js";
import { cambia, scegli } from "./edit.js";

const AN = () => LAYOUT.annunci || {};
const F_PLAY = 512, F_VOL = 4;
/* integrazioni di altoparlanti che sanno dire un testo con tts.speak */
const PIATT = ["cast", "sonos", "linkplay", "bluesound", "heos", "squeezebox", "yamaha_musiccast", "soundtouch", "bose", "snapcast", "wiim", "esphome",
  "dlna_dmr", "openhome", "frontier_silicon", "songpal", "volumio", "forked_daapd", "slimproto", "devialet", "russound_rio"];
export const isAlexa = id => REG[id]?.platform === "alexa_media";
const parla = id => (+attr(id, "supported_features") || 0) & F_PLAY;
/** riconosciuto da solo: altoparlante di un'integrazione nota o con device_class «speaker», che sa riprodurre, non una TV */
const cassaAuto = id => !isTV(id) && !!parla(id) && (deviceClass(id) === "speaker" || PIATT.includes(REG[id]?.platform));
const candidati = () => idsDi("media_player").filter(id => S[id] && !REG[id]?.hidden && !isAlexa(id));
/** gli altoparlanti non Alexa degli annunci: la scelta fatta in ✏️, altrimenti quelli riconosciuti da soli */
export const casseTts = memoGen(() => candidati().filter(id => { const v = AN().casse?.[id]; return v != null ? !!v : cassaAuto(id); })
  .sort((a, b) => nome(a).localeCompare(nome(b))));
/** i motori di sintesi vocale (tts.*) */
export const motori = () => idsDi("tts").filter(id => S[id]);
export const motore = () => { const m = AN().tts; return m && S[m] ? m : motori()[0] || null; };
/** gli altoparlanti non Alexa che possono parlare adesso (serve un motore) */
export const casseAnn = () => motore() ? casseTts() : [];
const nome = id => LAYOUT.names?.[id] || nmHA(id);
const salvaAN = (fn, msg) => cambia(l => { const a = l.annunci = JSON.parse(JSON.stringify(l.annunci || {})); fn(a); for (const k of Object.keys(a)) if (a[k] == null) delete a[k]; if (!Object.keys(a).length) delete l.annunci; }, msg);

/** fa dire un testo agli altoparlanti non Alexa (tts.speak); vero se è partito */
export async function parlaTts(testo, ids) {
  const m = motore(); if (!m || !ids.length) return false;
  await svc("tts", "speak", { media_player_entity_id: ids, message: testo, cache: true }, { entity_id: m });
  return true;
}

/* ================= le parti che servono anche alle automazioni ================= */
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" })) || null;
/** azioni che fanno dire «messaggio» (un modello, es. "{{ testo }}") a una lista di altoparlanti (Alexa e non) */
export function azioniParla(ids, messaggio, tipo) {
  const al = ids.filter(id => isAlexa(id) && S[id]), al0 = ids.filter(id => !isAlexa(id) && S[id]), A = [], sv = servizi()?.notify || {};
  if (al.length) {
    const data = { type: tipo === "tts" ? "tts" : "announce" };
    if (sv.alexa_media || !al.every(x => sv["alexa_media_" + x.split(".")[1]])) A.push({ action: "notify.alexa_media", data: { message: messaggio, target: al, data }, continue_on_error: true });
    else al.forEach(x => A.push({ action: "notify.alexa_media_" + x.split(".")[1], data: { message: messaggio, data }, continue_on_error: true }));
  }
  if (al0.length && motore()) A.push({ action: "tts.speak", target: { entity_id: motore() }, data: { media_player_entity_id: al0, message: messaggio, cache: true }, continue_on_error: true });
  return A;
}

/* ================= 🔊 volume di giorno e di notte ================= */
const VOL0 = { g: 40, n: 15, daG: "07:00", daN: "22:00" };
const V = () => ({ ...VOL0, ...(AN().vol || {}) });
const pct = (x, d) => { const v = Math.round(+x); return v >= 0 && v <= 100 ? v : d; };
const orario = (x, d) => /^\d{2}:\d{2}$/.test(x || "") ? x : d;
/** tutti gli altoparlanti che possono cambiare volume: gli Echo della griglia (non i gruppi di Alexa) e quelli non Alexa */
const casseVolume = () => [...(ECHI.griglia?.() || []), ...casseTts()].filter((id, i, L) => S[id] && L.indexOf(id) === i && (+attr(id, "supported_features") || 0) & F_VOL);
const perDi = id => V().per?.[id] || {};
const nelVolume = id => !perDi(id).no;
const volDi = (id, k) => pct(perDi(id)[k], pct(V()[k], VOL0[k]));
const minuti = hm => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
/** adesso è giorno o notte, secondo gli orari scelti */
const periodo = (d = new Date()) => { const v = V(), m = d.getHours() * 60 + d.getMinutes(), g = minuti(orario(v.daG, VOL0.daG)), n = minuti(orario(v.daN, VOL0.daN));
  return (g < n ? m >= g && m < n : m >= g || m < n) ? "g" : "n"; };
/** raggruppo per volume: { 40: [id…] } */
const gruppiVol = k => { const G = {}; for (const id of casseVolume().filter(nelVolume)) (G[volDi(id, k)] = G[volDi(id, k)] || []).push(id); return G; };
function automazioneVolume() {
  const v = V(), seq = k => Object.entries(gruppiVol(k)).map(([x, ids]) => ({ action: "media_player.volume_set", target: { entity_id: ids }, data: { volume_level: +x / 100 }, continue_on_error: true }));
  return { id: "nduja_annunci_volume", alias: "'Nduja · " + t("volume giorno e notte", "day and night volume"),
    description: t("Creata da 'Nduja Dashboard (Alexa → 📢 Annunci → 🔊 Volume): agli orari scelti mette il volume di giorno o di notte. Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Alexa → 📢 Announcements → 🔊 Volume): at the chosen times it sets the day or night volume. Change it from the dashboard."),
    triggers: [{ trigger: "time", at: orario(v.daG, VOL0.daG) + ":00", id: "giorno" }, { trigger: "time", at: orario(v.daN, VOL0.daN) + ":00", id: "notte" }],
    conditions: [],
    actions: [{ choose: [{ conditions: [{ condition: "trigger", id: "giorno" }], sequence: seq("g") }, { conditions: [{ condition: "trigger", id: "notte" }], sequence: seq("n") }] }],
    mode: "single", max_exceeded: "silent" };
}
async function applicaOra() {
  const k = periodo(), G = gruppiVol(k);
  if (!Object.keys(G).length) return toast(t("Nessun altoparlante scelto", "No speaker chosen"), true);
  try { await Promise.all(Object.entries(G).map(([x, ids]) => svc("media_player", "volume_set", { volume_level: +x / 100 }, { entity_id: ids })));
    toast((k === "g" ? "☀️ " + t("Volume di giorno", "Day volume") : "🌙 " + t("Volume di notte", "Night volume")) + t(" su ", " on ") + Object.values(G).flat().length + t(" altoparlanti", " speakers")); } catch {}
}

/** adesso (o all'ora «HH:MM») è giorno secondo gli orari del volume giorno e notte (anche se il volume automatico è spento: 7–22 di partenza) */
export const diGiorno = hm => periodo(hm ? new Date(2000, 0, 1, +hm.slice(0, 2), +hm.slice(3, 5)) : new Date()) === "g";
export const orariGiorno = () => { const v = V(); return [orario(v.daG, VOL0.daG), orario(v.daN, VOL0.daN)]; };

/* ================= annunci di altre pagine (0.8.32) =================
   Una pagina registra ANN_EXTRA[id automazione] = () => configurazione dell'automazione o null: le scrive e le toglie allinea(), con le firme
   come le altre. Il primo: la sanificazione di lavatrice e lavastoviglie (pages/elettrodomestici.js). */
export const ANN_EXTRA = {};
/** un'automazione «'Nduja · annuncio · …» pronta: a quest'ora dice il messaggio (un modello) sulle casse, con le condizioni date */
export function automazioneAnnuncio({ id, nome, descrizione, ora, messaggio, casse, condizioni = [], tipo }) {
  return { id, alias: "'Nduja · " + t("annuncio", "announcement") + " · " + nome, description: descrizione,
    triggers: [{ trigger: "time", at: orario(ora, "10:00") + ":00" }], conditions: condizioni,
    actions: azioniParla((casse || []).filter(x => S[x]), messaggio, tipo), mode: "single", max_exceeded: "silent" };
}

/* ================= ⏰ messaggi a orario ================= */
const GIORNI = () => [["mon", t("Lun", "Mon")], ["tue", t("Mar", "Tue")], ["wed", t("Mer", "Wed")], ["thu", t("Gio", "Thu")], ["fri", t("Ven", "Fri")], ["sat", t("Sab", "Sat")], ["sun", t("Dom", "Sun")]];
const messaggi = () => (Array.isArray(AN().msg) ? AN().msg : []).filter(m => m && m.id && /^[a-z0-9]{3,12}$/.test(m.id));
const AUT_MSG = id => "nduja_annuncio_" + id;
const autEnt = aid => idsDi("automation").find(e => attr(e, "id") === aid) || null;
const pulito = s => String(s || "").replace(/[{}%#]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
const giorniTesto = G => { const L = GIORNI(); if (!G?.length || G.length === 7) return t("tutti i giorni", "every day");
  if (G.length === 5 && !G.includes("sat") && !G.includes("sun")) return t("dal lunedì al venerdì", "Monday to Friday");
  if (G.length === 2 && G.includes("sat") && G.includes("sun")) return t("sabato e domenica", "Saturday and Sunday");
  return L.filter(([k]) => G.includes(k)).map(([, n]) => n).join(" "); };
function automazioneMsg(m) {
  const ids = (m.a || []).filter(id => S[id]), testi = (m.testi || []).map(pulito).filter(Boolean);
  return { id: AUT_MSG(m.id), alias: "'Nduja · " + t("annuncio", "announcement") + " · " + m.ora + " · " + (testi[0] || "").slice(0, 40),
    description: t("Creata da 'Nduja Dashboard (Alexa → 📢 Annunci → ⏰ Messaggi a orario). Si cambia dalla plancia.", "Created by 'Nduja Dashboard (Alexa → 📢 Announcements → ⏰ Timed messages). Change it from the dashboard."),
    triggers: [{ trigger: "time", at: orario(m.ora, "08:00") + ":00" }],
    conditions: [...(m.giorni?.length && m.giorni.length < 7 ? [{ condition: "time", weekday: GIORNI().map(([k]) => k).filter(k => m.giorni.includes(k)) }] : []),
      ...(m.casa ? [{ condition: "numeric_state", entity_id: "zone.home", above: 0 }] : [])],
    actions: [{ variables: { testi } }, { variables: { testo: "{{ testi | random }}" } }, ...azioniParla(ids, "{{ testo }}", m.tipo)],
    mode: "single", max_exceeded: "silent" };
}

/* ================= allineamento delle automazioni (solo amministratori) ================= */
const firma = c => { let h = 7; for (const ch of JSON.stringify([c.alias, c.triggers, c.conditions, c.actions])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false;
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;
  if (!isAdmin() || scrivendo || ESEMPIO && !forza) return;
  if (!forza && Date.now() - provato < 60e3) return;
  provato = Date.now(); scrivendo = true;
  try { await allinea0(forza); } finally { scrivendo = false; if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  if (!servizi()) await ws({ type: "get_services" }).catch(() => null);
  const vuole = {}, F = { ...(AN().firme || {}) }, prima = JSON.stringify(F);
  if (V().on && casseVolume().some(nelVolume)) vuole.nduja_annunci_volume = automazioneVolume();
  for (const m of messaggi()) if ((m.a || []).some(id => S[id]) && (m.testi || []).some(x => pulito(x))) vuole[AUT_MSG(m.id)] = automazioneMsg(m);
  for (const [aid, f] of Object.entries(ANN_EXTRA)) { try { const c = f(); if (c?.actions?.length) vuole[aid] = c; } catch (e) { console.warn("nduja annuncio", aid, e); } }
  if (!forza && AN().lingua && AN().lingua !== (IT ? "it" : "en")) return;   // le ha scritte un amministratore in un'altra lingua
  for (const aid of Object.keys(F)) if (!vuole[aid]) { await api("DELETE", "/api/config/automation/config/" + aid).catch(() => {}); delete F[aid]; }
  for (const [aid, c] of Object.entries(vuole)) {
    const f = firma(c); if (F[aid] === f && autEnt(aid)) continue;
    try { await api("POST", "/api/config/automation/config/" + aid, c); if (!autEnt(aid)) etichettaNduja(() => autEnt(aid)); F[aid] = f; }
    catch (e) { console.warn("nduja annunci automazione", e); if (forza) toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
  }
  if (JSON.stringify(F) !== prima) await salvaAN(a => { a.firme = Object.keys(F).length ? F : null; a.lingua = Object.keys(F).length ? (IT ? "it" : "en") : null; });
}
const scelta = (fn, msg) => salvaAN(fn, msg).then(() => allinea(true));

/* ================= la sezione «📢 Annunci» ================= */
/* gli Echo li dà la pagina Alexa (ECHI.f = griglia e gruppi, ECHI.nome): così qui non importo la pagina */
export const ECHI = { f: null, griglia: null, nome: null, manda: null };
export const nomeCassa = id => isAlexa(id) && ECHI.nome ? ECHI.nome(id) : nome(id);
const ck = (on, act, k, n, extra = "") => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}" ${extra}><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
const swRiga = (acceso, act, testo, sotto, extra = "") => `<div class="li an1sw"><div class="tx"><b>${testo}</b>${sotto ? `<span>${sotto}</span>` : ""}</div><button class="sw ${acceso ? "on" : ""}" data-act="${act}" ${extra} aria-pressed="${acceso}" aria-label="${esc(testo)}"><i></i></button></div>`;
const cursore = (k, v, lab) => `<label class="an1v"><span>${lab}</span><input type="range" min="0" max="100" step="5" value="${v}" style="--p:${v}%" data-anv data-chg="anVol" data-k="${k}" aria-label="${esc(lab)}"><output>${v}%</output></label>`;
document.addEventListener("input", e => { const el = e.target; if (!el.matches?.("[data-anv]")) return; el.style.setProperty("--p", el.value + "%"); const o = el.nextElementSibling; if (o?.tagName === "OUTPUT") o.textContent = el.value + "%"; });

function volumeHtml() {
  const v = V(), L = casseVolume();
  if (!L.length) return `<p class="small muted">${t("Nessun altoparlante con il volume regolabile.", "No speaker with adjustable volume.")}</p>`;
  return `${swRiga(!!v.on, "anVolOn", t("Cambia il volume da solo", "Change the volume by itself"), v.on ? t("Agli orari qui sotto, con l'automazione «'Nduja · volume giorno e notte».", "At the times below, with the «'Nduja · day and night volume» automation.") : t("Spento: il volume resta come lo lasci.", "Off: the volume stays as you leave it."))}
    <div class="an1gn"><div><b>☀️ ${t("Di giorno", "Day")}</b><label class="fld1"><span>${t("dalle", "from")}</span><input type="time" value="${orario(v.daG, VOL0.daG)}" data-chg="anOra" data-k="daG"></label>${cursore("g", pct(v.g, VOL0.g), t("Volume di giorno", "Day volume"))}</div>
      <div><b>🌙 ${t("Di notte", "Night")}</b><label class="fld1"><span>${t("dalle", "from")}</span><input type="time" value="${orario(v.daN, VOL0.daN)}" data-chg="anOra" data-k="daN"></label>${cursore("n", pct(v.n, VOL0.n), t("Volume di notte", "Night volume"))}</div></div>
    <div class="fl1">${t("Su quali altoparlanti", "On which speakers")}</div>
    <div class="an1cl">${L.map(id => { const p = perDi(id), suo = p.g != null || p.n != null;
      return `<div class="an1c ${nelVolume(id) ? "" : "off"}">${ck(nelVolume(id), "anVolCassa", id, esc(nomeCassa(id)))}<button class="btn sm" data-act="anVolSuo" data-id="${esc(id)}" ${nelVolume(id) ? "" : "disabled"} title="${esc(t("Volume solo per questo", "Volume just for this one"))}">${suo ? `☀️ ${volDi(id, "g")}% · 🌙 ${volDi(id, "n")}%` : t("come tutti", "like all")}</button></div>`; }).join("")}</div>
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn pri" data-act="anApplica">🔊 ${t("Applica adesso", "Apply now")} · ${periodo() === "g" ? "☀️ " + t("giorno", "day") : "🌙 " + t("notte", "night")}</button></div>`;
}
function messaggiHtml() {
  const M = messaggi();
  return `<div class="stack">${M.map(m => { const aid = AUT_MSG(m.id), e = autEnt(aid), acceso = e ? S[e].state === "on" : true, ids = (m.a || []).filter(id => S[id]);
    return `<div class="li an1m ${acceso ? "" : "off"}"><span class="ic">⏰</span><div class="tx"><b>${esc(m.ora)} · «${esc(pulito(m.testi?.[0]))}»${m.testi?.length > 1 ? ` <small>+${m.testi.length - 1}</small>` : ""}</b>
      <span>${esc(giorniTesto(m.giorni))} · ${ids.length === 1 ? esc(nomeCassa(ids[0])) : ids.length + " " + t("altoparlanti", "speakers")}${m.casa ? " · 🏠 " + t("se c'è qualcuno", "if someone's home") : ""}</span></div>
      <button class="sw ${acceso ? "on" : ""}" data-act="anMsgOn" data-id="${esc(m.id)}" ${e ? "" : "disabled"} aria-pressed="${acceso}" aria-label="${esc(t("Acceso", "On"))}"><i></i></button>
      <button class="btn sm" data-act="anMsgEd" data-id="${esc(m.id)}" aria-label="${t("Modifica", "Edit")}">✏️</button><button class="btn sm" data-act="anMsgDel" data-id="${esc(m.id)}" aria-label="${t("Elimina", "Delete")}">🗑</button></div>`; }).join("")
    || `<p class="small muted">${t("Nessuno. Per esempio «alle 7:30, dal lunedì al venerdì: buongiorno, si va a scuola!».", "None. For example «at 7:30, Monday to Friday: good morning, time for school!».")}</p>`}</div>
    <button class="btn" data-act="anMsgNuovo" style="margin-top:10px">＋ ${t("Nuovo messaggio a orario", "New timed message")}</button>`;
}
function voceHtml() {
  const M = motori(), m = motore(), C = casseTts();
  return `${M.length ? `<label class="fld1"><span>${t("Voce (sintesi vocale)", "Voice (text-to-speech)")}</span><select data-chg="anMotore">${M.map(x => `<option value="${esc(x)}" ${x === m ? "selected" : ""}>${esc(nmHA(x))}${x === m && !AN().tts ? " · ✨ " + t("proposta", "suggested") : ""}</option>`).join("")}</select></label>`
      : `<div class="an1err">⚠️ ${t("Per far parlare Google, Sonos e gli altri serve un motore di sintesi vocale in Home Assistant (per esempio Google Translate text-to-speech o Piper).", "To make Google, Sonos and the others talk you need a text-to-speech engine in Home Assistant (for example Google Translate text-to-speech or Piper).")}</div>`}
    <div class="fl1">${t("Altoparlanti non Alexa", "Non-Alexa speakers")}</div>
    <div class="cks1">${C.map(id => ck(true, "anCassa", id, esc(nome(id)) + ` <small class="muted">${esc(REG[id]?.platform || "")}</small>`)).join("") || `<p class="small muted">${t("Nessuno trovato da solo.", "None found by itself.")}</p>`}</div>
    <button class="btn sm" data-act="anCassaAdd" style="margin-top:8px">＋ ${t("Aggiungi altoparlante", "Add speaker")}</button>
    <p class="small muted an1n">${t("Togli la spunta per non usarlo negli annunci. Le TV non ci sono finché non le aggiungi tu.", "Untick to leave it out of announcements. TVs aren't included unless you add them.")}</p>`;
}
/** la scheda «📢 Annunci» della pagina Alexa (amministratori: le automazioni le scrive la plancia) */
export function annunciCard() {
  if (!isAdmin()) return "";
  allinea();
  return card(`📢 ${t("Annunci", "Announcements")}`, `<div class="an1">
    <details class="an1s" ${APERTA.vol ? "open" : ""} data-an="vol"><summary>🔊 ${t("Volume di giorno e di notte", "Day and night volume")}${V().on ? ` <span class="tag ok">${t("acceso", "on")}</span>` : ""}</summary>${volumeHtml()}</details>
    <details class="an1s" ${APERTA.msg ? "open" : ""} data-an="msg"><summary>⏰ ${t("Messaggi a orario", "Timed messages")}${messaggi().length ? ` <span class="tag info">${messaggi().length}</span>` : ""}</summary>${messaggiHtml()}</details>
    <details class="an1s" ${APERTA.voce ? "open" : ""} data-an="voce"><summary>🗣️ ${t("Google, Sonos e gli altri", "Google, Sonos and others")}${casseAnn().length ? ` <span class="tag info">${casseAnn().length}</span>` : ""}</summary>${voceHtml()}</details>
    <p class="small muted an1n">${t("Le automazioni le scrive la plancia: le modifiche fatte a mano in Home Assistant si perdono.", "The dashboard writes the automations: changes made by hand in Home Assistant are lost.")}</p></div>`, { cls: "span2 an1c0" });
}
const APERTA = { vol: false, msg: true, voce: false };
document.addEventListener("toggle", e => { const d = e.target; if (d?.matches?.("details[data-an]")) APERTA[d.dataset.an] = d.open; }, true);

/* ---------- ✏️ messaggio a orario ---------- */
let BZ = null, NUOVO = false;
export const tutteCasse = () => [...(ECHI.f?.() || []), ...casseAnn()].filter((id, i, L) => S[id] && L.indexOf(id) === i);
function foglioMsg() {
  const m = BZ, C = tutteCasse(), conAlexa = (m.a || []).some(isAlexa);
  return `<div class="sh-head"><div><h3>⏰ ${NUOVO ? t("Nuovo messaggio a orario", "New timed message") : t("Messaggio a orario", "Timed message")}</h3><div class="small muted">${t("Vale per tutta la casa.", "It applies to the whole home.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("A che ora", "At what time")}</span><input id="an1ora" type="time" value="${esc(orario(m.ora, "08:00"))}"></label>
    <div class="fl1">${t("In quali giorni", "On which days")}</div>
    <div class="an1g">${GIORNI().map(([k, n]) => `<button class="${(m.giorni || []).includes(k) ? "on" : ""}" data-act="anGiorno" data-k="${k}" aria-pressed="${(m.giorni || []).includes(k)}">${n}</button>`).join("")}</div>
    <div class="fl1">${t("Cosa dire", "What to say")}</div>
    <textarea id="an1tx" class="an1tx" rows="3" maxlength="1000" placeholder="${esc(t("Buongiorno! Si va a scuola tra 10 minuti", "Good morning! School in 10 minutes"))}">${esc((m.testi || []).join("\n"))}</textarea>
    <p class="small muted an1n">${t("Un messaggio per riga, al massimo 5: ogni volta ne dico uno a caso.", "One message per line, up to 5: each time I say one at random.")}</p>
    <div class="fl1">${t("Su quali altoparlanti", "On which speakers")}</div>
    <div class="cks1">${C.map(id => ck((m.a || []).includes(id), "anMsgCassa", id, (isAlexa(id) ? "🔵 " : "🔊 ") + esc(nomeCassa(id)))).join("") || `<p class="small muted">${t("Nessun altoparlante.", "No speaker.")}</p>`}</div>
    ${conAlexa ? `<div class="fl1">${t("Sugli Echo", "On the Echo devices")}</div><div class="seg">${[["announce", "📢 " + t("Annuncio", "Announce")], ["tts", "🗣️ " + t("Parla", "Speak")]].map(([k, n]) => `<button class="${(m.tipo || "announce") === k ? "act" : ""}" data-act="anMsgTipo" data-v="${k}">${n}</button>`).join("")}</div>` : ""}
    ${swRiga(!!m.casa, "anMsgCasa", "🏠 " + t("Solo se c'è qualcuno in casa", "Only if someone is home"), t("Secondo le persone di Home Assistant (zona Casa).", "According to Home Assistant's people (Home zone)."))}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="anMsgSalva">💾 ${t("Salva", "Save")}</button><button class="btn" data-act="anMsgProva">▶ ${t("Provalo adesso", "Try it now")}</button></div>`;
}
/** legge ora e testi dai campi (prima di ridisegnare il foglio) */
const leggi = () => { if (!BZ) return; const o = document.getElementById("an1ora"), x = document.getElementById("an1tx"); if (o) BZ.ora = o.value; if (x) BZ.testi = x.value.split("\n").map(pulito).filter(Boolean).slice(0, 5); };
const nuovoId = () => { let id; do id = Math.random().toString(36).slice(2, 8); while (messaggi().some(m => m.id === id) || !/^[a-z0-9]{6}$/.test(id)); return id; };
let VS = null;
function foglioSuo() {
  const id = VS, p = perDi(id);
  return `<div class="sh-head"><div><h3>🔊 ${esc(nomeCassa(id))}</h3><div class="small muted">${t("Volume solo per questo altoparlante", "Volume just for this speaker")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="an1gn"><div><b>☀️ ${t("Di giorno", "Day")}</b>${cursore("sg", volDi(id, "g"), t("Volume di giorno", "Day volume"))}</div><div><b>🌙 ${t("Di notte", "Night")}</b>${cursore("sn", volDi(id, "n"), t("Volume di notte", "Night volume"))}</div></div>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap">${p.g != null || p.n != null ? `<button class="btn" data-act="anSuoVia" data-id="${esc(id)}">↺ ${t("Come tutti", "Like all")}</button>` : ""}<button class="btn pri" data-act="sheetClose">✓ ${t("Fatto", "Done")}</button></div>`;
}

Object.assign(ACT, {
  anVolOn: () => scelta(a => { a.vol = { ...(a.vol || {}), on: !V().on }; }, V().on ? "🔊 " + t("Volume automatico spento", "Automatic volume off") : "🔊 " + t("Volume automatico acceso", "Automatic volume on")),
  anVolCassa: el => { const id = el.dataset.k; scelta(a => { const v = a.vol = { ...(a.vol || {}) }, P = v.per = { ...(v.per || {}) }; if (P[id]?.no) delete P[id]; else P[id] = { no: true }; if (!Object.keys(P).length) delete v.per; }); },
  anVolSuo: el => { VS = el.dataset.id; openSheet(foglioSuo); },
  anSuoVia: el => { const id = el.dataset.id; scelta(a => { const v = a.vol = { ...(a.vol || {}) }, P = v.per = { ...(v.per || {}) }; delete P[id]; if (!Object.keys(P).length) delete v.per; }); closeSheet(); },
  anApplica: () => applicaOra(),
  anMsgNuovo: () => { NUOVO = true; BZ = { id: nuovoId(), ora: "08:00", giorni: GIORNI().map(([k]) => k), testi: [], a: tutteCasse().slice(0, 1), casa: true, tipo: "announce" }; openSheet(foglioMsg); },
  anMsgEd: el => { const m = messaggi().find(x => x.id === el.dataset.id); if (!m) return; NUOVO = false; BZ = JSON.parse(JSON.stringify(m)); openSheet(foglioMsg); },
  anGiorno: el => { leggi(); const k = el.dataset.k, G = new Set(BZ.giorni || []); G.has(k) ? G.delete(k) : G.add(k); BZ.giorni = GIORNI().map(([x]) => x).filter(x => G.has(x)); render(); },
  anMsgCassa: el => { leggi(); const id = el.dataset.k, A = new Set(BZ.a || []); A.has(id) ? A.delete(id) : A.add(id); BZ.a = [...A]; render(); },
  anMsgTipo: el => { leggi(); BZ.tipo = el.dataset.v; render(); },
  anMsgCasa: () => { leggi(); BZ.casa = !BZ.casa; render(); },
  anMsgProva: async el => { leggi(); const tx = BZ.testi?.[Math.floor(Math.random() * (BZ.testi?.length || 1))], ids = (BZ.a || []).filter(id => S[id]);
    if (!tx) return toast(t("Scrivi cosa dire", "Write what to say"), true); if (!ids.length) return toast(t("Scegli almeno un altoparlante", "Choose at least one speaker"), true);
    el.disabled = true; try { await ECHI.manda?.(tx, ids, BZ.tipo || "announce"); } finally { el.disabled = false; } },
  anMsgSalva: () => { leggi(); const m = BZ;
    if (!/^\d{2}:\d{2}$/.test(m.ora || "")) return toast(t("Scegli l'ora", "Choose the time"), true);
    if (!m.giorni?.length) return toast(t("Scegli almeno un giorno", "Choose at least one day"), true);
    if (!m.testi?.length) return toast(t("Scrivi cosa dire", "Write what to say"), true);
    if (!(m.a || []).some(id => S[id])) return toast(t("Scegli almeno un altoparlante", "Choose at least one speaker"), true);
    const v = { id: m.id, ora: m.ora, giorni: m.giorni, testi: m.testi, a: m.a.filter(id => S[id]), casa: !!m.casa, ...(m.a.some(isAlexa) && m.tipo === "tts" ? { tipo: "tts" } : {}) };
    closeSheet();
    scelta(a => { const L = (Array.isArray(a.msg) ? a.msg : []).filter(x => x.id !== v.id), i = (a.msg || []).findIndex(x => x.id === v.id); i < 0 ? L.push(v) : L.splice(i, 0, v); a.msg = L; }, "⏰ " + v.ora + " · " + t("salvato", "saved")); },
  anMsgOn: el => { const e = autEnt(AUT_MSG(el.dataset.id)); if (!e) return; svc("automation", S[e].state === "on" ? "turn_off" : "turn_on", {}, { entity_id: e }).catch(() => {}); },
  anMsgDel: el => { if (!sicuro(el, t("Tocca ancora per eliminarlo", "Tap again to delete it"))) return; const id = el.dataset.id;
    scelta(a => { a.msg = (a.msg || []).filter(x => x.id !== id); if (!a.msg.length) delete a.msg; }, "🗑 " + t("Messaggio eliminato", "Message deleted")); },
  anCassa: el => { const id = el.dataset.k; scelta(a => { a.casse = { ...(a.casse || {}) }; if (cassaAuto(id)) a.casse[id] = false; else delete a.casse[id]; if (!Object.keys(a.casse).length) delete a.casse; }, "🔇 " + nome(id)); },
  anCassaAdd: () => { const gia = new Set(casseTts());
    scegli({ titolo: "＋ " + t("Altoparlante", "Speaker"), sotto: t("Un lettore che sa riprodurre un audio: con la sintesi vocale dirà gli annunci.", "A player that can play audio: with text-to-speech it will say the announcements."),
      filtro: id => id.startsWith("media_player.") && !isAlexa(id) && !gia.has(id) && !!parla(id), auto: false, attuale: null,
      onPick: id => id && scelta(a => { a.casse = { ...(a.casse || {}) }; if (cassaAuto(id)) delete a.casse[id]; else a.casse[id] = true; if (!Object.keys(a.casse).length) delete a.casse; }, "🔊 " + nome(id)) }); },
});
CHG.anVol = el => { const k = el.dataset.k, v = pct(el.value, 50);
  if (k === "sg" || k === "sn") { const id = VS, kk = k.slice(1); return scelta(a => { const x = a.vol = { ...(a.vol || {}) }, P = x.per = { ...(x.per || {}) }; P[id] = { g: volDi(id, "g"), n: volDi(id, "n"), [kk]: v }; }); }
  scelta(a => { a.vol = { ...(a.vol || {}), [k]: v }; }, (k === "g" ? "☀️ " : "🌙 ") + v + "%"); };
CHG.anOra = el => { const k = el.dataset.k, v = el.value; if (!/^\d{2}:\d{2}$/.test(v)) return;
  const altro = V()[k === "daG" ? "daN" : "daG"]; if (orario(altro, VOL0[k === "daG" ? "daN" : "daG"]) === v) { el.value = orario(V()[k], VOL0[k]); return toast(t("Giorno e notte devono iniziare a orari diversi", "Day and night must start at different times"), true); }
  scelta(a => { a.vol = { ...(a.vol || {}), [k]: v }; }, "🕐 " + v); };
CHG.anMotore = el => scelta(a => { if (el.value === motori()[0]) delete a.tts; else a.tts = el.value; }, "🗣️ " + nmHA(el.value));

/** cambia le scelte degli annunci e riscrive le automazioni (per le altre pagine, 0.8.32) */
export const sceltaAnnunci = (fn, msg) => scelta(fn, msg);
