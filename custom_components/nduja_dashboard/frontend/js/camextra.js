/* Telecamere, in più (0.8.2, issue #1):
   1. i comandi del dispositivo della telecamera (luce notturna, faretto, sirena, privacy, registrazione… di Arlo, Reolink, Eufy, Ring…):
      le entità switch / light / siren / button dello stesso dispositivo, come piccoli pulsanti. Sulla tessera della griglia solo le icone
      (al massimo 4, mai la sirena), nella telecamera aperta tutti, col nome e lo stato. La sirena chiede un secondo tocco.
      Si scelgono con ✏️ sulla telecamera (LAYOUT.telecamere.voci[id].cmd = { entity_id: true | false }, che corregge la scelta automatica).
   2. «✨ Cosa vede?» nella telecamera aperta: ai_task.generate_data con l'immagine della telecamera come allegato
      (media-source://camera/<entity>, Home Assistant 2025.8 e dopo). Compare solo se c'è un'IA ai_task che accetta allegati
      (supported_features con SUPPORT_ATTACHMENTS = 2). IA e «mostra il pulsante» in ✏️ (LAYOUT.telecamere.ia, LAYOUT.telecamere.noIA).
      La risposta resta in memoria in questa scheda del browser; tra una domanda e l'altra sulla stessa telecamera passano almeno 15 s.
      0.8.11 (#17, #1): prima chiede una foto nuova (Arlo, Blink, pulsante «istantanea»), poi la salva nei media con nduja_dashboard/cam_foto
      (telecamere.py) e manda all'IA proprio quel file; sotto la risposta la miniatura con l'ora e «💾 Tieni» / «🗑️ Butta».
      Senza il comando (Home Assistant non riavviato) o senza cartella dei media: come prima, media-source://camera/<flusso>. */
import { S, REG, DEVICES, ACT, LAYOUT, UI, t, IT, LOC, esc, nm, nmHA, ok, attr, domain, idsDi, idsDispositivo, svc, svcResp, sicuro, toast, render, hhmm, AREAS, areaOf, ws, cached } from "./core.js";
import { spiega, pulisci } from "./riassunto.js";
import { flussi } from "./video.js";

const camConf = () => LAYOUT.telecamere || {};
const voce = id => camConf().voci?.[id] || {};

/* ================= 1. comandi del dispositivo ================= */
const DOMINI = ["switch", "light", "siren", "button"];
/* tipo di comando dal nome: [regola, icona, tipo]; il primo che corrisponde vince */
const TIPI = [
  [/night.?light|nightlight|luce.?nottur|ninna.?nanna|lullaby/i, "🌙", "notte"],
  [/siren|sirena|allarme|alarm/i, "🚨", "sirena"],
  [/privacy|riservat/i, "🙈", "privacy"],
  [/spot.?light|flood.?light|faro|farett|riflettor|proiettor|floodlight/i, "🔦", "faro"],
  [/infra.?red|infraross|(^|[\s_])ir([\s_]|$)|night.?vision|visione.?nottur/i, "🌒", "ir"],
  [/record|registra/i, "⏺", "reg"],
  [/motion|movimento|detect|rilevam|person|persona|vehicle|veicol|animal|pet\b/i, "🏃", "mov"],
  [/audio|micro|\bmic\b|speaker|altoparl|volume/i, "🎙️", "audio"],
  [/chime|campanell|suoneria|ding/i, "🔔", "suono"],
  [/snapshot|istantan|photo|foto/i, "📸", "foto"],
  [/led|status.?light|indicator|spia/i, "🔆", "spia"],
];
/* comandi che di solito non servono a chi guarda la telecamera: fuori finché non li scegli in ✏️ */
const TECNICI = /restart|reboot|riavvi|identif|update|aggiorn|firmware|reset|ptz|preset|zoom|focus|guard|calibr|pan_|tilt|move_|sposta|format|ping|sync/i;
/* tra i comandi «di configurazione» di Home Assistant tengo solo quelli che si usano davvero dalla telecamera */
const UTILI = ["notte", "sirena", "privacy", "faro", "ir", "reg"];
const testo = x => x + " " + nmHA(x);
/** tipo, icona e se è un comando «pericoloso» (la sirena) */
export function tipoCmd(x) {
  const r = TIPI.find(([re]) => re.test(testo(x)));
  if (r) return { ic: r[1], tipo: r[2] };
  const d = domain(x);
  return d === "siren" ? { ic: "🚨", tipo: "sirena" } : d === "light" ? { ic: "💡", tipo: "luce" } : d === "button" ? { ic: "▶️", tipo: "pulsante" } : { ic: "🔘", tipo: "interruttore" };
}
/** nome breve: senza il nome del dispositivo o della telecamera davanti (e senza «Arlo»/«Aarlo») */
export function etichettaCmd(x, cam) {
  let n = nm(x).trim();
  const pre = [DEVICES[REG[x]?.device]?.name, nmHA(cam), nm(cam)].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const p of pre) if (n.toLowerCase().startsWith(p.toLowerCase() + " ") && n.length > p.length + 1) { n = n.slice(p.length + 1); break; }
  n = n.replace(/^a?arlo\s+/i, "") || nm(x);
  return n.charAt(0).toUpperCase() + n.slice(1);
}
/** tutti i comandi che si possono mostrare per una telecamera (stesso dispositivo), con la scelta automatica */
export function candidatiCmd(cam) {
  const dev = REG[cam]?.device; if (!dev) return [];
  return idsDispositivo(dev).filter(x => DOMINI.includes(domain(x)) && S[x] && !REG[x]?.hidden && REG[x]?.cat !== 1)   // 1 = diagnostica
    .map(x => { const k = tipoCmd(x), cfg = REG[x]?.cat === 0;
      return { id: x, ...k, auto: !TECNICI.test(testo(x)) && (!cfg || UTILI.includes(k.tipo)) }; })
    .sort((a, b) => (UTILI.indexOf(a.tipo) + 1 || 99) - (UTILI.indexOf(b.tipo) + 1 || 99) || nm(a.id).localeCompare(nm(b.id)));
}
/** comandi da mostrare: la scelta fatta in ✏️, altrimenti quella automatica */
export function comandiCam(cam) {
  const sc = voce(cam).cmd || {};
  return candidatiCmd(cam).filter(c => sc[c.id] != null ? !!sc[c.id] : c.auto);
}
const acceso = x => domain(x) !== "button" && S[x]?.state === "on";
/** si può usare? Un pulsante mai premuto ha lo stato «unknown» (0.8.21: il pulsante «Snapshot» di Eisenberg compariva «non raggiungibile») */
const usabile = x => domain(x) === "button" ? !!S[x] && S[x].state !== "unavailable" : ok(x);
const statoCmd = x => !usabile(x) ? t("non raggiungibile", "unavailable") : domain(x) === "button" ? "" : acceso(x) ? t("acceso", "on") : t("spento", "off");
/** icone sulla tessera della griglia (in alto a destra, sopra l'anteprima): niente sirena, al massimo 4 */
export function comandiTessera(cam) {
  const L = comandiCam(cam).filter(c => c.tipo !== "sirena").slice(0, 4);
  if (!L.length) return "";
  return `<div class="cmk1">${L.map(c => { const n = etichettaCmd(c.id, cam), s = statoCmd(c.id);
    return `<button class="${acceso(c.id) ? "on" : ""}" data-act="camCmd" data-id="${c.id}" data-cam="${cam}" ${usabile(c.id) ? "" : "disabled"} title="${esc(n + (s ? " · " + s : ""))}" aria-label="${esc(n + (s ? ", " + s : ""))}" ${domain(c.id) === "button" ? "" : `aria-pressed="${acceso(c.id)}"`}>${c.ic}</button>`; }).join("")}</div>`;
}
/** riga dei comandi nella telecamera aperta: icona, nome e stato */
export function comandiFoglio(cam) {
  const L = comandiCam(cam);
  if (!L.length) return "";
  return `<div class="cmk2" role="group" aria-label="${t("Comandi della telecamera", "Camera controls")}">${L.map(c => { const n = etichettaCmd(c.id, cam), s = statoCmd(c.id);
    return `<button class="${acceso(c.id) ? "on" : ""} ${c.tipo === "sirena" ? "sir" : ""}" data-act="camCmd" data-id="${c.id}" data-cam="${cam}" ${usabile(c.id) ? "" : "disabled"} ${domain(c.id) === "button" ? "" : `aria-pressed="${acceso(c.id)}"`}><i aria-hidden="true">${c.ic}</i><span><b>${esc(n)}</b>${s ? `<small>${esc(s)}</small>` : ""}</span></button>`; }).join("")}</div>`;
}
ACT.camCmd = el => {
  const x = el.dataset.id, d = domain(x), k = tipoCmd(x), on = acceso(x), n = etichettaCmd(x, el.dataset.cam || x);
  if (!S[x] || !usabile(x)) return;
  /* sirena: secondo tocco per farla suonare (per spegnerla basta uno) */
  if (k.tipo === "sirena" && !on && !sicuro(el, d === "button" ? t("Tocca ancora", "Tap again") : t("Tocca ancora: suona", "Tap again: it sounds"))) return;
  if (d === "button") return svc("button", "press", {}, { entity_id: x }).then(() => toast(k.ic + " " + n));
  svc(d, d === "siren" ? (on ? "turn_off" : "turn_on") : "toggle", {}, { entity_id: x });
};

/* ================= 2. ✨ Cosa vede? ================= */
const ALLEGATI = 2;   // AITaskEntityFeature.SUPPORT_ATTACHMENTS
/** le IA ai_task che accettano un'immagine */
export const iaConImmagini = () => idsDi("ai_task").filter(id => S[id] && !REG[id]?.hidden && (+attr(id, "supported_features") & ALLEGATI));
/** l'IA da usare: quella scelta in ✏️, altrimenti quella del riassunto (se accetta immagini), altrimenti la prima */
export function iaVista() {
  const L = iaConImmagini(), c = camConf().ia, r = LAYOUT.riassunto?.ia;
  return L.includes(c) ? c : L.includes(r) ? r : L[0] || null;
}
/** il pulsante c'è? Serve un'IA che accetta immagini e che l'amministratore non l'abbia spento */
export const vedeAttivo = () => camConf().noIA !== true && !!iaVista();
export const nomeIA = id => id ? nmHA(id).replace(/\s*(ai task|conversation|conversazione)\s*$/i, "").trim() || nmHA(id) : "";
const PAUSA_MS = 15e3, TEMPO_MS = 60e3;
const VEDE = {};   // telecamera -> { lavora, fase, testo, errore, quando, ia, foto }
const istruzioni = cam => {
  const dove = [nm(cam), AREAS[areaOf(cam)]?.name].filter(Boolean).join(", ");
  return IT
    ? `Sei l'occhio di una telecamera di casa («${dove}»). Guarda l'immagine allegata e descrivi in italiano, in 2 o 3 frasi brevi e semplici, cosa si vede adesso: persone, animali, veicoli, pacchi, porte o cancelli aperti, luci accese e qualsiasi cosa insolita. Non inventare: se l'immagine è buia, sfocata o poco chiara, dillo. Non dire chi sono le persone e non descriverne l'aspetto in dettaglio. Niente elenchi, titoli o markdown.`
    : `You are the eye of a home camera ("${dove}"). Look at the attached image and describe in English, in 2 or 3 short, simple sentences, what can be seen right now: people, animals, vehicles, parcels, open doors or gates, lights on and anything unusual. Don't make things up: if the image is dark, blurry or unclear, say so. Don't say who the people are and don't describe their looks in detail. No lists, headings or markdown.`;
};
const conTempo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
const pausa = ms => new Promise(r => setTimeout(r, ms));

/* ---------- foto nuova prima di chiedere (0.8.11, #17) ----------
   Arlo, Blink e simili danno a Home Assistant l'ultima foto salvata, non quella di adesso: prima chiedo una foto nuova
   (servizio dell'integrazione o pulsante «istantanea» dello stesso dispositivo) e aspetto che l'immagine cambi, al massimo ATTESA_FOTO.
   Solo per queste integrazioni (FOTO_SALVATA): le telecamere dal vivo (Reolink, Tapo, ONVIF…) danno già l'immagine di adesso,
   e premere un loro pulsante «snapshot» farebbe solo aspettare (o fare altro). */
export const FOTO_SALVATA = ["aarlo", "arlo", "eisenberg", "blink", "ring", "eufy_security", "eufy"];   // integrazioni che danno l'ultima foto salvata
/* 0.8.21 (#38): non solo dal nome dell'integrazione. Eisenberg (vjt/ha-eisenberg) collega le Arlo e mancava: le sue telecamere erano trattate
   «dal vivo» e all'IA andava la miniatura dell'ultimo movimento. Ora conta anche il produttore del dispositivo (Arlo, Blink, Ring, Eufy),
   così la prossima integrazione per queste telecamere funziona da sola. Le integrazioni dal vivo restano sempre fuori. */
const DAL_VIVO = ["reolink", "tapo", "tapo_control", "onvif", "generic", "unifiprotect", "frigate", "hikvision", "dahua", "amcrest", "foscam", "axis", "synology_dsm", "go2rtc", "webrtc", "mjpeg", "ffmpeg", "nest", "yi", "doorbird", "ezviz", "ezviz_hp7", "xiaomi_home", "tuya"];
const MARCHE = /\b(arlo|netgear arlo|blink|ring|eufy|anker)\b/i;
/** la telecamera dà l'ultima foto salvata (e non quella di adesso)? Dall'integrazione, altrimenti dal produttore del dispositivo */
export function fotoSalvata(x) {
  const pl = REG[x]?.platform;
  if (FOTO_SALVATA.includes(pl)) return true;
  if (DAL_VIVO.includes(pl)) return false;
  return MARCHE.test(String(DEVICES[REG[x]?.device]?.maker || ""));
}
const VECCHIA_MS = 60e3;
/** quanti secondi aspettare la foto nuova (0.8.13, #38): 8, o quelli scelti in ✏️ della telecamera (da 3 a 30) */
export const attesaFoto = cam => { const n = Math.round(+voce(cam).attesa); return n >= 3 && n <= 30 ? n : 8; };
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" }));
const serviziOra = async () => servizi() || await ws({ type: "get_services" }).catch(() => null) || {};
const SCATTA = /snapshot|istantan|scatta|take.?(a.?)?(photo|picture|image)|(refresh|update|aggiorna).?(image|immagine|foto|snapshot)/i;
/** come chiedere una foto nuova alla telecamera x (tile = telecamera della plancia): { dom, srv, target } oppure null */
export async function modoScatto(x, tile = x) {
  const pl = REG[x]?.platform; if (!fotoSalvata(x)) return null;
  const SV = await serviziOra();
  if (pl === "aarlo" || pl === "arlo") { const s = ["camera_request_snapshot", "request_snapshot", "aarlo_request_snapshot"].find(k => SV?.[pl]?.[k]); if (s) return { dom: pl, srv: s, target: x }; }
  /* Eisenberg (0.8.21, #38): servizio eisenberg.snapshot con la telecamera come destinazione; senza, il pulsante «Snapshot» del dispositivo (sotto) */
  if (pl === "eisenberg" && SV?.eisenberg?.snapshot) return { dom: "eisenberg", srv: "snapshot", target: x };
  if (pl === "blink" && SV?.blink?.trigger_camera) return { dom: "blink", srv: "trigger_camera", target: x };
  const devs = [...new Set([REG[x]?.device, REG[tile]?.device].filter(Boolean))];
  /* un pulsante mai premuto ha lo stato «unknown» (lo stato è l'ora dell'ultima pressione): va bene, basta che non sia «unavailable» (0.8.21) */
  const b = devs.flatMap(idsDispositivo).find(y => domain(y) === "button" && S[y] && S[y].state !== "unavailable" && SCATTA.test(testo(y)) && !TECNICI.test(testo(y)));
  return b ? { dom: "button", srv: "press", target: b } : null;
}
/* ---------- quando la foto è davvero nuova (0.8.13, #38) ----------
   Prima bastava che cambiasse lo stato o un attributo qualsiasi, o che finisse «taking snapshot»: con hass-aarlo succede subito
   (attività, segnale, fine dello scatto) mentre l'immagine servita è ancora quella del movimento di prima, che arriva dopo (pyaarlo la scarica
   in un secondo momento e solo allora aggiorna image_source). Adesso vale solo quello che dice la foto stessa:
   - la sua data (oraFotoSalvata: image_source «snapshot/12-07 20:51») non è più vecchia del minuto della richiesta e non è quella di prima;
   - oppure i byte dell'immagine (camera_proxy) sono cambiati.
   L'ora mostrata è quella della foto; se l'integrazione non la dice, «ora non nota». */
/** impronta dei byte dell'immagine che Home Assistant serve adesso (FNV-1a: niente crypto.subtle, che su http non c'è) */
async function improntaFoto(x) {
  const p = attr(x, "entity_picture"); if (!p) return null;
  try {
    const r = await fetch(p + (p.includes("?") ? "&" : "?") + "_nd=" + Date.now(), { cache: "no-store" }); if (!r.ok) return null;
    const b = new Uint8Array(await r.arrayBuffer()); let h = 2166136261;
    for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); }
    return b.length + ":" + (h >>> 0).toString(36);
  } catch { return null; }
}
const SCATTANDO = /snapshot|istantan|scatt/i;
/** prima della richiesta: data e byte della foto di adesso */
const fotoPrima = async x => ({ ora: oraFotoSalvata(x), byte: await improntaFoto(x) });
/** aspetta (ms) che la telecamera dia una foto nuova davvero: { nuova, ora (della foto, o null se non si sa) } */
async function aspettaFoto(x, prima, ms, t0) {
  const fine = Date.now() + ms, soglia = Math.floor(t0 / 6e4) * 6e4;   // le date di hass-aarlo sono al minuto
  const nuovaData = () => { const o = oraFotoSalvata(x); return o != null && o >= soglia && o !== prima.ora ? o : null; };
  let ultimiByte = Date.now();
  while (Date.now() < fine) {
    await pausa(300);
    if (SCATTANDO.test(S[x]?.state || "")) continue;
    const o = nuovaData(); if (o != null) { await pausa(400); return { nuova: true, ora: o }; }
    if (prima.byte && Date.now() - ultimiByte >= 1500) {
      ultimiByte = Date.now();
      const b = await improntaFoto(x);
      /* immagine cambiata: aspetto un attimo che arrivi anche la sua data */
      if (b && b !== prima.byte) { await pausa(600); return { nuova: true, ora: nuovaData() }; }
    }
  }
  return { nuova: false };
}
/** data scritta in un attributo (ISO o secondi), per sapere di quando è la foto salvata.
    0.8.13 (#38): anche come la scrive hass-aarlo di base, «snapshot/12-07 20:51» (mese-giorno, ora di casa, senza anno) */
const dataDa = v => {
  if (typeof v === "number") return v > 1e12 ? v : v > 1e9 ? v * 1000 : null;
  const s = String(v ?? ""), m = s.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/);
  let d = m ? Date.parse(m[0].replace(" ", "T")) : NaN;
  if (!m) { const a = s.match(/(?:^|[/\s])(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d-])/);
    if (a) { const n = new Date(); let x = new Date(n.getFullYear(), +a[1] - 1, +a[2], +a[3], +a[4], +(a[5] || 0));
      if (x.getTime() > Date.now() + 6e4) x = new Date(n.getFullYear() - 1, +a[1] - 1, +a[2], +a[3], +a[4], +(a[5] || 0));   // dicembre visto a gennaio
      d = +a[1] >= 1 && +a[1] <= 12 && +a[2] >= 1 && +a[2] <= 31 ? x.getTime() : NaN; } }
  return isNaN(d) || d > Date.now() + 6e4 ? null : d;
};
/** di quando è la foto salvata: solo da un attributo dell'integrazione con una data (hass-aarlo: image_source…), altrimenti null.
    last_updated no: Home Assistant lo rinnova ogni pochi minuti insieme al token, anche se la foto è di giorni fa. */
export function oraFotoSalvata(x) {
  const a = S[x]?.attributes || {};
  for (const [k, v] of Object.entries(a)) if (/image_source|last.?(capture|thumbnail|snapshot|image)|(snapshot|image|thumbnail).?(time|date|updated)/i.test(k)) { const d = dataDa(v); if (d) return d; }
  return null;
}

/* ---------- la foto guardata: salvata nei media di Home Assistant (telecamere.py), tieni o butta ----------
   LAYOUT.telecamere.dopo = "" (chiedi, predefinito) | "tieni" (tieni sempre) | "mai" (non tenere mai);
   LAYOUT.telecamere.pulisciOre = ore dopo cui le foto su cui non hai scelto si tolgono da sole (predefinito 24, 0 = mai). */
export const dopoVede = () => ["tieni", "mai"].includes(camConf().dopo) ? camConf().dopo : "";
export const pulisciOre = () => { const n = camConf().pulisciOre; return Number.isFinite(+n) && n !== "" && n != null ? Math.max(0, Math.min(8760, Math.round(+n))) : 24; };
/** la miniatura come indirizzo locale (blob), così resta anche se il file viene buttato */
async function blobUrl(u) { try { const r = await fetch(u, { cache: "no-store" }); if (!r.ok) return null; return URL.createObjectURL(await r.blob()); } catch { return null; } }
/** libera la miniatura di prima (blob) quando non serve più */
const libera = u => { if (typeof u === "string" && u.startsWith("blob:")) URL.revokeObjectURL(u); };
async function miniatura(f, flusso) {
  if (f?.anteprima) return f.anteprima;
  if (f?.media_content_id) try { const r = await ws({ type: "media_source/resolve_media", media_content_id: f.media_content_id }); if (r?.url) { const u = await blobUrl(r.url); if (u) return u; } } catch {}
  const p = attr(flusso, "entity_picture");
  return p ? blobUrl(p) : null;
}
const SVC_FOTO = "nduja_dashboard/cam_foto", SVC_SCELTA = "nduja_dashboard/cam_foto_scelta";
async function sceltaFoto(cam, azione, muto) {
  const v = VEDE[cam], f = v?.foto; if (!f?.file || f.lavora) return;
  f.lavora = true; render();
  try { await ws({ type: SVC_SCELTA, file: f.file, azione }); f.stato = azione === "tieni" ? "tenuta" : "buttata"; if (!muto) toast(azione === "tieni" ? "💾 " + t("Foto tenuta in Media › nduja › telecamere", "Photo kept in Media › nduja › telecamere") : "🗑️ " + t("Foto buttata", "Photo deleted")); }
  catch (e) { console.warn("nduja foto", e); if (e?.code === "not_found") f.stato = "persa"; else if (!muto) toast(t("Non riesco: ", "I can't: ") + (e?.message || e?.code || ""), true); }
  f.lavora = false; render();
}

/** perché la telecamera non ha scattato, in parole semplici: in standby (Arlo disattivata) o un altro errore */
function motivoScatto(e, x) {
  const m = String(e?.message || e?.code || e || ""), arloN = /arlo/i.test(String(DEVICES[REG[x]?.device]?.maker || "") + " " + (REG[x]?.platform || "") + " " + nmHA(x));
  if (/disarm|stand.?by|privacy|disattiv|not armed|camera is off|turned off|asleep|sleep/i.test(m))
    return arloN ? t("L'Arlo è disattivata: in standby non scatta foto nuove.", "The Arlo is turned off: in standby it doesn't take new photos.")
      : t("La telecamera è disattivata: in standby non scatta foto nuove.", "The camera is turned off: in standby it doesn't take new photos.");
  return t("La telecamera non ha scattato la foto nuova: ", "The camera didn't take the new photo: ") + m.replace(/\s+/g, " ").slice(0, 140);
}
/** chiede all'IA cosa vede la telecamera (flusso: quello scelto per l'IA in ✏️, di solito quello della diretta).
    ultima = true: senza chiedere una foto nuova, con l'ultima salvata (dopo «La telecamera non ha dato una foto nuova» → «Usa l'ultima») */
export async function chiediVista(cam, flusso = cam, ultima = false) {
  const v = VEDE[cam] = VEDE[cam] || {}, ia = iaVista();
  if (!ia || v.lavora) return;
  if (!ultima && v.quando && Date.now() - v.quando < PAUSA_MS) return toast("⏳ " + t("Un attimo: riprova tra qualche secondo", "Just a moment: try again in a few seconds"));
  /* la foto della volta prima, se non hai scelto, resta com'è (si toglie da sola dopo le ore scelte) */
  libera(v.foto?.src);
  Object.assign(v, { lavora: true, fase: "foto", errore: "", ia, foto: null, ferma: null }); render();
  const t0 = Date.now();
  /* 1. una foto nuova, se la telecamera la sa fare */
  let scatto = { chiesta: ultima, nuova: false }, motivo = "";
  if (!ultima) try {
    const modo = await modoScatto(flusso, cam);
    if (modo) {
      v.fase = "scatto"; render();
      const prima = await fotoPrima(flusso);
      scatto = { chiesta: true, nuova: false };
      /* la telecamera rifiuta lo scatto (0.8.21, #38: un'Arlo disattivata, Eisenberg «Cannot snapshot while disarmed»): niente attesa inutile */
      try { await ws({ type: "call_service", domain: modo.dom, service: modo.srv, service_data: {}, target: { entity_id: modo.target } }); }
      catch (e) { console.warn("nduja scatto rifiutato", e); motivo = motivoScatto(e, flusso); }
      if (!motivo) scatto = { chiesta: true, ...await aspettaFoto(flusso, prima, attesaFoto(cam) * 1000, t0) };
    }
  } catch (e) { console.warn("nduja foto nuova", e); }
  /* 0.8.13 (#38): la foto nuova non è arrivata in tempo (o la telecamera non l'ha scattata). All'IA non mando quella vecchia come se fosse
     di adesso: lo dico e scegli tu */
  if (scatto.chiesta && !scatto.nuova && !ultima) {
    Object.assign(v, { lavora: false, fase: "", testo: "", errore: "", ferma: { flusso, ora: oraFotoSalvata(flusso), attesa: attesaFoto(cam), motivo } }); render();
    return;
  }
  /* 2. la foto salvata nei media: la stessa per l'IA, la miniatura e «Tieni» («tieni sempre» e le ore le legge Home Assistant dal layout) */
  v.fase = "ia"; render();
  const dopo = dopoVede();
  let f = null, nota = "";
  try { f = await conTempo(ws({ type: SVC_FOTO, entity_id: flusso }), 25e3); }
  catch (e) { console.warn("nduja cam_foto", e); f = null;
    nota = e?.code === "unknown_command" ? t("Per tenere o buttare le foto riavvia Home Assistant (l'aggiornamento ha aggiunto il comando che le salva).", "To keep or delete photos restart Home Assistant (the update added the command that saves them).")
      : e?.code === "no_media" ? t("Home Assistant non ha una cartella dei media: la foto non si può tenere.", "Home Assistant has no media folder: the photo can't be kept.") : ""; }
  const att = f?.media_content_id ? { media_content_id: f.media_content_id, media_content_type: f.mime || "image/jpeg" } : { media_content_id: "media-source://camera/" + flusso, media_content_type: "image/jpeg" };
  /* di quando è l'immagine: foto nuova → adesso; telecamera dal vivo → il momento in cui Home Assistant l'ha presa;
     foto salvata (Arlo, Blink…) senza una nuova → la data che dà l'integrazione, se la dà (altrimenti «non so di quando») */
  const salvata = fotoSalvata(flusso);
  let ora, vecchia = false, ignota = false;
  if (scatto.nuova) { ora = scatto.ora; ignota = ora == null; }
  /* «Usa l'ultima» (0.8.13): vale la data della foto; se nel frattempo è arrivata quella nuova, è nuova */
  else if (salvata) { ora = oraFotoSalvata(flusso); ignota = ora == null; vecchia = (scatto.chiesta && !ultima) || ignota || t0 - ora > VECCHIA_MS; }
  else { const d = Date.parse(f?.ora || ""); ora = isNaN(d) ? t0 : d; }
  const foto = v.foto = { file: f?.file || null, stato: f ? (f.cartella === "telecamere" ? "tenuta" : dopo === "mai" ? "mai" : "chiedi") : null, ora, vecchia, ignota, chiesta: scatto.chiesta, nota, src: null };
  miniatura(f, flusso).then(u => { if (v.foto === foto && u) { foto.src = u; render(); } else libera(u); });
  /* 3. l'IA */
  try {
    const r = await conTempo(svcResp("ai_task", "generate_data", { task_name: "'Nduja · " + t("cosa vede", "what it sees") + " · " + nmHA(cam), instructions: istruzioni(cam), entity_id: ia, attachments: [att] }), TEMPO_MS);
    const tx = pulisci(typeof r?.data === "string" ? r.data : r?.data != null ? JSON.stringify(r.data) : "");
    if (!tx) throw new Error("empty");
    Object.assign(v, { testo: tx, errore: "" });
  } catch (e) { console.warn("nduja cosa vede", e); v.errore = spiega(e); }
  v.lavora = false; v.fase = ""; v.quando = Date.now(); render();
  /* «non tenere mai»: la foto si butta appena c'è la risposta */
  if (v.foto?.file && dopo === "mai") sceltaFoto(cam, "butta", true);
}
/** «15:19» se è di oggi, altrimenti «04/12 15:19» */
export const quandoFoto = ms => { const d = new Date(ms), oggi = new Date().toDateString() === d.toDateString();
  return oggi ? hhmm(ms) : d.toLocaleDateString(LOC, { day: "2-digit", month: "2-digit" }) + " " + hhmm(ms); };
/** miniatura dell'immagine guardata, con l'ora e i tasti «Tieni» / «Butta» */
function fotoGuardata(cam, f, lavora) {
  if (!f) return "";
  const q = f.ora != null ? quandoFoto(f.ora) : "";
  const riga = !f.vecchia && f.ignota
    ? `<span class="small muted">📷 ${t("foto nuova, ora non nota", "new photo, time unknown")}</span>`
    : f.vecchia && f.ignota
    ? `<span class="cv1a">⚠️ ${f.chiesta ? t("La telecamera non ha dato una foto nuova: è l'ultima che ha salvato, non so di quando.", "The camera didn't give a new photo: it's the last one it saved, I don't know from when.") : t("Questa telecamera dà l'ultima foto che ha salvato: non so di quando.", "This camera gives the last photo it saved: I don't know from when.")}</span>`
    : f.vecchia
    ? `<span class="cv1a">⚠️ ${q ? t(`foto di ${esc(q)}: `, `photo from ${esc(q)}: `) : ""}${t("la telecamera non ne ha data una nuova", "the camera didn't give a new one")}</span>`
    : `<span class="small muted">📷 ${q ? t("foto delle ", "photo taken at ") + esc(q) : t("foto guardata", "photo looked at")}</span>`;
  const ore = pulisciOre();
  const az = lavora ? "" : f.stato === "chiedi" ? `<div class="cv1k"><button class="btn sm" data-act="camFotoT" data-id="${cam}" ${f.lavora ? "disabled" : ""}>💾 ${t("Tieni", "Keep")}</button><button class="btn sm" data-act="camFotoB" data-id="${cam}" ${f.lavora ? "disabled" : ""}>🗑️ ${t("Butta", "Delete")}</button></div>
      <span class="small muted cv1q">${ore ? t(`Se non scegli, la tolgo da sola tra ${ore === 24 ? "un giorno" : ore + " ore"}.`, `If you don't choose, I'll remove it by itself in ${ore === 24 ? "a day" : ore + " hours"}.`) : t("Se non scegli, resta in Media › nduja › telecamere › da_decidere.", "If you don't choose, it stays in Media › nduja › telecamere › da_decidere.")}</span>`
    : f.stato === "tenuta" ? `<div class="cv1k"><span class="small cv1ok">💾 ${t("Tenuta in Media › nduja › telecamere", "Kept in Media › nduja › telecamere")}</span>${UI.user?.is_admin ? `<button class="btn sm" data-act="camFotoB" data-id="${cam}" ${f.lavora ? "disabled" : ""}>🗑️ ${t("Butta", "Delete")}</button>` : ""}</div>`
    : f.stato === "buttata" ? `<span class="small muted">🗑️ ${t("Foto buttata", "Photo deleted")}</span>`
    : f.stato === "persa" ? `<span class="small muted">${t("La foto non c'è più (già tolta).", "The photo is gone (already removed).")}</span>`
    : f.nota ? `<span class="small muted cv1q">${esc(f.nota)}</span>` : "";
  return `<div class="cv1f ${f.vecchia ? "old" : ""}">${f.src ? `<img src="${esc(f.src)}" alt="${esc(t("Immagine guardata dall'IA", "Image the AI looked at"))}">` : `<span class="cv1fx" aria-hidden="true">📷</span>`}
    <div class="cv1fi">${riga}${az}</div></div>`;
}
/** pulsante e risposta nella telecamera aperta */
export function cosaVede(cam) {
  if (!vedeAttivo()) return "";
  const v = VEDE[cam] || {}, ha = v.testo || v.errore || v.ferma;
  const btn = `<button class="btn sm cv1b" data-act="camVede" data-id="${cam}" ${v.lavora ? "disabled" : ""}>${v.lavora ? "⏳ " + t("Guardo…", "Looking…") : ha ? "↻ " + t("Chiedi di nuovo", "Ask again") : "✨ " + t("Cosa vede?", "What does it see?")}</button>`;
  if (!ha && !v.lavora) return `<div class="cv1 vuoto">${btn}<span class="small muted">${t("L'IA guarda l'immagine di adesso e te la racconta.", "The AI looks at the current image and tells you about it.")}</span></div>`;
  const attesa = v.fase === "scatto" ? t("Chiedo una foto nuova alla telecamera…", "Asking the camera for a new photo…") : v.fase === "foto" ? t("Prendo l'immagine…", "Getting the image…") : t("L'IA sta guardando l'immagine…", "The AI is looking at the image…");
  /* la foto nuova non è arrivata (0.8.13, #38): «↻ Riprova» o «Usa l'ultima», niente IA finché non scegli */
  if (v.ferma && !v.lavora) { const F = v.ferma, q = F.ora != null ? quandoFoto(F.ora) : "";
    return `<div class="cv1"><div class="cv1h"><b>✨ ${t("Cosa vede", "What it sees")}</b><span class="small muted">${esc(nomeIA(v.ia))}</span></div>
      <div class="cv1t err" aria-live="polite">📷 ${F.motivo ? esc(F.motivo) + " " + (F.ora != null ? t("Vuoi usare l'ultima?", "Do you want to use the last one?") : t("Vuoi usare l'ultima (ora non nota)?", "Do you want to use the last one (time unknown)?"))
        : t(`La telecamera non ha dato una foto nuova (ho aspettato ${F.attesa} secondi).`, `The camera didn't give a new photo (I waited ${F.attesa} seconds).`)}</div>
      <div class="cv1k"><button class="btn sm pri" data-act="camVede" data-id="${cam}">↻ ${t("Riprova", "Try again")}</button><button class="btn sm" data-act="camVedeUltima" data-id="${cam}">${q ? t(`Usa l'ultima (delle ${esc(q)})`, `Use the last one (from ${esc(q)})`) : t("Usa l'ultima (ora non nota)", "Use the last one (time unknown)")}</button></div>
      ${F.motivo ? "" : `<p class="small muted cv1n">${t("Le telecamere a batteria possono metterci di più: l'attesa si allunga in ✏️ della telecamera.", "Battery cameras can take longer: make the wait longer in the camera's ✏️.")}</p>`}</div>`; }
  return `<div class="cv1"><div class="cv1h"><b>✨ ${t("Cosa vede", "What it sees")}</b><span class="small muted">${v.quando && !v.lavora ? esc(hhmm(v.quando)) + " · " : ""}${esc(nomeIA(v.ia))}</span>${btn}</div>
    <div class="cv1t ${v.errore && !v.lavora ? "err" : ""}" aria-live="polite">${v.lavora ? `<span class="cv1w" aria-hidden="true"><i></i><i></i><i></i></span><span class="muted">${attesa}</span>`
      : v.errore ? "⚠️ " + esc(v.errore.charAt(0).toUpperCase() + v.errore.slice(1)) : esc(v.testo).replace(/\n+/g, "<br>")}</div>
    ${fotoGuardata(cam, v.foto, v.lavora)}
    <p class="small muted cv1n">${t("Ogni domanda manda l'immagine di adesso alla tua IA (può costare, se è a pagamento), solo al servizio scelto in Home Assistant. Può sbagliare: per le cose importanti guarda tu.", "Each question sends the current image to your AI (it may cost, if it's a paid plan), only to the service you chose in Home Assistant. It can be wrong: for important things, check yourself.")}</p></div>`;
}
/** flusso che guarda l'IA: quello scelto in ✏️ («Per l'IA usa il flusso…»), altrimenti quello della diretta */
export function flussoIA(cam) { const f = flussi(cam); return voce(cam).ia === "anteprima" ? f.anteprima : f.diretta; }
ACT.camVede = el => { const cam = el.dataset.id; chiediVista(cam, flussoIA(cam)); };
ACT.camVedeUltima = el => { const cam = el.dataset.id; chiediVista(cam, VEDE[cam]?.ferma?.flusso || flussoIA(cam), true); };
ACT.camFotoT = el => sceltaFoto(el.dataset.id, "tieni");
ACT.camFotoB = el => sceltaFoto(el.dataset.id, "butta");
