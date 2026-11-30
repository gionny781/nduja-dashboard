/* Telecamere, in più (0.8.2, issue #1):
   1. i comandi del dispositivo della telecamera (luce notturna, faretto, sirena, privacy, registrazione… di Arlo, Reolink, Eufy, Ring…):
      le entità switch / light / siren / button dello stesso dispositivo, come piccoli pulsanti. Sulla tessera della griglia solo le icone
      (al massimo 4, mai la sirena), nella telecamera aperta tutti, col nome e lo stato. La sirena chiede un secondo tocco.
      Si scelgono con ✏️ sulla telecamera (LAYOUT.telecamere.voci[id].cmd = { entity_id: true | false }, che corregge la scelta automatica).
   2. «✨ Cosa vede?» nella telecamera aperta: ai_task.generate_data con l'immagine della telecamera come allegato
      (media-source://camera/<entity>, Home Assistant 2025.8 e dopo). Compare solo se c'è un'IA ai_task che accetta allegati
      (supported_features con SUPPORT_ATTACHMENTS = 2). IA e «mostra il pulsante» in ✏️ (LAYOUT.telecamere.ia, LAYOUT.telecamere.noIA).
      La risposta resta in memoria in questa scheda del browser; tra una domanda e l'altra sulla stessa telecamera passano almeno 15 s. */
import { S, REG, DEVICES, ACT, LAYOUT, t, IT, esc, nm, nmHA, ok, attr, domain, idsDi, idsDispositivo, svc, svcResp, sicuro, toast, render, hhmm, AREAS, areaOf } from "./core.js";
import { spiega, pulisci } from "./riassunto.js";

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
const statoCmd = x => !ok(x) ? t("non raggiungibile", "unavailable") : domain(x) === "button" ? "" : acceso(x) ? t("acceso", "on") : t("spento", "off");
/** icone sulla tessera della griglia (in alto a destra, sopra l'anteprima): niente sirena, al massimo 4 */
export function comandiTessera(cam) {
  const L = comandiCam(cam).filter(c => c.tipo !== "sirena").slice(0, 4);
  if (!L.length) return "";
  return `<div class="cmk1">${L.map(c => { const n = etichettaCmd(c.id, cam), s = statoCmd(c.id);
    return `<button class="${acceso(c.id) ? "on" : ""}" data-act="camCmd" data-id="${c.id}" data-cam="${cam}" ${ok(c.id) ? "" : "disabled"} title="${esc(n + (s ? " · " + s : ""))}" aria-label="${esc(n + (s ? ", " + s : ""))}" ${domain(c.id) === "button" ? "" : `aria-pressed="${acceso(c.id)}"`}>${c.ic}</button>`; }).join("")}</div>`;
}
/** riga dei comandi nella telecamera aperta: icona, nome e stato */
export function comandiFoglio(cam) {
  const L = comandiCam(cam);
  if (!L.length) return "";
  return `<div class="cmk2" role="group" aria-label="${t("Comandi della telecamera", "Camera controls")}">${L.map(c => { const n = etichettaCmd(c.id, cam), s = statoCmd(c.id);
    return `<button class="${acceso(c.id) ? "on" : ""} ${c.tipo === "sirena" ? "sir" : ""}" data-act="camCmd" data-id="${c.id}" data-cam="${cam}" ${ok(c.id) ? "" : "disabled"} ${domain(c.id) === "button" ? "" : `aria-pressed="${acceso(c.id)}"`}><i aria-hidden="true">${c.ic}</i><span><b>${esc(n)}</b>${s ? `<small>${esc(s)}</small>` : ""}</span></button>`; }).join("")}</div>`;
}
ACT.camCmd = el => {
  const x = el.dataset.id, d = domain(x), k = tipoCmd(x), on = acceso(x), n = etichettaCmd(x, el.dataset.cam || x);
  if (!S[x] || !ok(x)) return;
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
const VEDE = {};   // telecamera -> { lavora, testo, errore, quando, ia }
const istruzioni = cam => {
  const dove = [nm(cam), AREAS[areaOf(cam)]?.name].filter(Boolean).join(", ");
  return IT
    ? `Sei l'occhio di una telecamera di casa («${dove}»). Guarda l'immagine allegata e descrivi in italiano, in 2 o 3 frasi brevi e semplici, cosa si vede adesso: persone, animali, veicoli, pacchi, porte o cancelli aperti, luci accese e qualsiasi cosa insolita. Non inventare: se l'immagine è buia, sfocata o poco chiara, dillo. Non dire chi sono le persone e non descriverne l'aspetto in dettaglio. Niente elenchi, titoli o markdown.`
    : `You are the eye of a home camera ("${dove}"). Look at the attached image and describe in English, in 2 or 3 short, simple sentences, what can be seen right now: people, animals, vehicles, parcels, open doors or gates, lights on and anything unusual. Don't make things up: if the image is dark, blurry or unclear, say so. Don't say who the people are and don't describe their looks in detail. No lists, headings or markdown.`;
};
const conTempo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
/** chiede all'IA cosa vede la telecamera (flusso: quello della diretta) */
export async function chiediVista(cam, flusso = cam) {
  const v = VEDE[cam] = VEDE[cam] || {}, ia = iaVista();
  if (!ia || v.lavora) return;
  if (v.quando && Date.now() - v.quando < PAUSA_MS) return toast("⏳ " + t("Un attimo: riprova tra qualche secondo", "Just a moment: try again in a few seconds"));
  Object.assign(v, { lavora: true, errore: "", ia }); render();
  try {
    const r = await conTempo(svcResp("ai_task", "generate_data", { task_name: "'Nduja · " + t("cosa vede", "what it sees") + " · " + nmHA(cam), instructions: istruzioni(cam), entity_id: ia,
      attachments: [{ media_content_id: "media-source://camera/" + flusso, media_content_type: "image/jpeg" }] }), TEMPO_MS);
    const tx = pulisci(typeof r?.data === "string" ? r.data : r?.data != null ? JSON.stringify(r.data) : "");
    if (!tx) throw new Error("empty");
    Object.assign(v, { testo: tx, errore: "" });
  } catch (e) { console.warn("nduja cosa vede", e); v.errore = spiega(e); }
  v.lavora = false; v.quando = Date.now(); render();
}
/** pulsante e risposta nella telecamera aperta */
export function cosaVede(cam) {
  if (!vedeAttivo()) return "";
  const v = VEDE[cam] || {}, ha = v.testo || v.errore;
  const btn = `<button class="btn sm cv1b" data-act="camVede" data-id="${cam}" ${v.lavora ? "disabled" : ""}>${v.lavora ? "⏳ " + t("Guardo…", "Looking…") : ha ? "↻ " + t("Chiedi di nuovo", "Ask again") : "✨ " + t("Cosa vede?", "What does it see?")}</button>`;
  if (!ha && !v.lavora) return `<div class="cv1 vuoto">${btn}<span class="small muted">${t("L'IA guarda l'immagine di adesso e te la racconta.", "The AI looks at the current image and tells you about it.")}</span></div>`;
  return `<div class="cv1"><div class="cv1h"><b>✨ ${t("Cosa vede", "What it sees")}</b><span class="small muted">${v.quando && !v.lavora ? esc(hhmm(v.quando)) + " · " : ""}${esc(nomeIA(v.ia))}</span>${btn}</div>
    <div class="cv1t ${v.errore && !v.lavora ? "err" : ""}" aria-live="polite">${v.lavora && !ha ? `<span class="cv1w" aria-hidden="true"><i></i><i></i><i></i></span><span class="muted">${t("L'IA sta guardando l'immagine…", "The AI is looking at the image…")}</span>`
      : v.errore ? "⚠️ " + esc(v.errore.charAt(0).toUpperCase() + v.errore.slice(1)) : esc(v.testo).replace(/\n+/g, "<br>")}</div>
    <p class="small muted cv1n">${t("Ogni domanda manda l'immagine di adesso alla tua IA (può costare, se è a pagamento), solo al servizio scelto in Home Assistant. Può sbagliare: per le cose importanti guarda tu.", "Each question sends the current image to your AI (it may cost, if it's a paid plan), only to the service you chose in Home Assistant. It can be wrong: for important things, check yourself.")}</p></div>`;
}
ACT.camVede = el => { const cam = el.dataset.id, f = voce(cam).diretta && S[voce(cam).diretta] ? voce(cam).diretta : cam; chiediVista(cam, f); };
