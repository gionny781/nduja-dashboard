/* 'Nduja Dashboard — casa di esempio: 📨 messaggi delle automazioni (0.8.40, come messaggi.py), quali restano dove sono (0.8.52) e 📱 «solo sull'app» (0.8.50).
   Automazioni e uno script inventati che mandano messaggi, con la loro configurazione (quella di /api/config/automation/config/<id>,
   tenuta in localStorage «mockMsgCfg» così le prove vedono cosa scrive la plancia: console «MSG CFG POST <id> {…}»).
   localStorage: mockMsg = "riavvia" Home Assistant non riavviato, "vuoto" nessuna automazione con messaggi; mockMsgDati = le scelte;
   mockMsgRotto = "1" la scrittura dell'automazione fallisce (400). Solo amministratori. Tutto inventato. */

const AUT = [
  ["automation.cancello_aperto_telegram", "msgdemo_cancello", "Cancello aperto (Telegram)", 2],
  ["automation.lavatrice_finita_demo", "msgdemo_lavatrice", "Lavatrice finita", 26],
  ["automation.buongiorno_meteo", "msgdemo_buongiorno", "Buongiorno con il meteo", null],
  ["automation.pioggia_in_arrivo_demo", "msgdemo_pioggia", "Pioggia in arrivo", 50],
  ["automation.pile_scariche_demo", "msgdemo_pile", "Pile scariche", null],
  ["automation.allarme_inserito_demo", "allarme_yaml", "Allarme inserito", 8],   // scritta a mano in YAML (packages): non modificabile
  /* 0.8.52: restano dove sono (o si spostano lasciando Alexa) */
  ["automation.menu_bot_demo", "msgdemo_menu", "Menu del bot", 30],
  ["automation.foto_ingresso_demo", "msgdemo_foto", "Foto dall'ingresso", 12],
  ["automation.timer_cucina_demo", "msgdemo_timer", "Timer cucina finito", 5],
  ["automation.panni_stesi_demo", "msgdemo_panni", "Panni stesi e pioggia", 70],
];
/** perché resta dov'è (come esamina() di messaggi.py) */
const FERMO = { msgdemo_menu: "bot", msgdemo_foto: "foto", msgdemo_timer: "voce", msgdemo_pile: "dati", allarme_yaml: "yaml" };
const CFG0 = {
  msgdemo_cancello: { id: "msgdemo_cancello", alias: "Cancello aperto (Telegram)", description: "", triggers: [{ trigger: "state", entity_id: "binary_sensor.cancello_demo", to: "on", for: { minutes: 10 } }], conditions: [],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.ingresso_demo" } }, { action: "telegram_bot.send_message", metadata: {}, data: { title: "*Cancello*", message: "Il cancello è aperto da 10 minuti" } }], mode: "single" },
  msgdemo_lavatrice: { id: "msgdemo_lavatrice", alias: "Lavatrice finita", description: "", triggers: [{ trigger: "state", entity_id: "sensor.lavatrice_demo", to: "finito" }], conditions: [],
    actions: [{ action: "notify.mobile_app_telefono_demo", data: { message: "🧺 La lavatrice ha finito", title: "Lavatrice" } }], mode: "single" },
  msgdemo_buongiorno: { id: "msgdemo_buongiorno", alias: "Buongiorno con il meteo", description: "", triggers: [{ trigger: "time", at: "07:30:00" }], conditions: [],
    actions: [{ action: "notify.famiglia_demo", data: { message: "Buongiorno! Oggi {{ states('weather.casa_demo') }}" } },
      { choose: [{ conditions: [{ condition: "state", entity_id: "input_boolean.vacanza_demo", state: "off" }], sequence: [{ action: "telegram_bot.send_message", data: { message: "Ricordati la spazzatura" } }] }] }], mode: "single" },
  msgdemo_pioggia: { id: "msgdemo_pioggia", alias: "Pioggia in arrivo", description: "", triggers: [{ trigger: "state", entity_id: "binary_sensor.pioggia_demo", to: "on" }], conditions: [],
    actions: [{ action: "telegram_bot.send_message", data: { message: "☔ Sta per piovere: {{ states('sensor.finestre_aperte_demo') }} finestre aperte" } }], mode: "single" },
  msgdemo_pile: { id: "msgdemo_pile", alias: "Pile scariche", description: "", triggers: [{ trigger: "time", at: "18:00:00" }], conditions: [],
    actions: [{ action: "notify.mobile_app_telefono_demo", data: "{{ {'message': 'Pile scariche: ' ~ states('sensor.pile_demo')} }}" }], mode: "single" },
  msgdemo_menu: { id: "msgdemo_menu", alias: "Menu del bot", triggers: [{ trigger: "event", event_type: "telegram_command", event_data: { command: "/start" } }], conditions: [],
    actions: [{ action: "telegram_bot.send_message", data: { message: "Cosa vuoi fare?", inline_keyboard: ["Luci:/luci, Cancello:/cancello"] } }], mode: "single" },
  msgdemo_foto: { id: "msgdemo_foto", alias: "Foto dall'ingresso", triggers: [{ trigger: "state", entity_id: "lock.porta_demo", to: "opening" }], conditions: [],
    actions: [{ action: "telegram_bot.send_photo", data: { file: "/media/demo.jpg" } }, { action: "telegram_bot.send_message", data: { message: "Guarda la foto" } }], mode: "single" },
  msgdemo_timer: { id: "msgdemo_timer", alias: "Timer cucina finito", triggers: [{ trigger: "event", event_type: "timer.finished" }], conditions: [],
    actions: [{ action: "notify.alexa_media_ovunque_demo", data: { message: "Il timer è finito", data: { type: "announce" } } }], mode: "single" },
  msgdemo_panni: { id: "msgdemo_panni", alias: "Panni stesi e pioggia", triggers: [{ trigger: "state", entity_id: "weather.casa_demo", to: "rainy" }], conditions: [],
    actions: [{ action: "telegram_bot.send_message", data: { message: "Piove e i panni sono stesi" } }, { action: "notify.alexa_media_ovunque_demo", data: { message: "Piove e i panni sono stesi", data: { type: "announce" } } }], mode: "single" },
};
const legge = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch { return d; } };
const cfgTutte = () => legge("mockMsgCfg", JSON.parse(JSON.stringify(CFG0)));
const ris = (x, st = 200) => Promise.resolve(new Response(JSON.stringify(x), { status: st, headers: { "Content-Type": "application/json" } }));
/* azioni di messaggio che la configurazione chiama ancora (come trova() di messaggi.py) */
function azioni(c, out = new Set()) {
  if (Array.isArray(c)) c.forEach(x => azioni(x, out));
  else if (c && typeof c === "object") { const a = c.action; if (typeof a === "string" && /^(notify\.(?!persistent|nduja)|telegram_bot\.send_message)/.test(a)) out.add(a); Object.values(c).forEach(x => azioni(x, out)); }
  return out;
}

/** /api/config/automation/config/msgdemo_… (null = non è roba mia) */
export function messaggiApi(url, o) {
  const m = String(url).match(/\/api\/config\/automation\/config\/(msgdemo_\w+|allarme_yaml)$/);
  if (!m) return null;
  const id = m[1], C = cfgTutte();
  if (id === "allarme_yaml") return ris({ message: "Resource not found" }, 404);
  if (o?.method === "POST") {
    if (localStorage.getItem("mockMsgRotto")) return ris({ message: "Message malformed: invalid action" }, 400);
    const corpo = JSON.parse(o.body);
    C[id] = { id, ...Object.fromEntries(Object.entries(corpo).filter(([k]) => k !== "id")) };
    localStorage.setItem("mockMsgCfg", JSON.stringify(C)); console.log("MSG CFG POST", id, o.body);
    return ris({ result: "ok" });
  }
  return C[id] ? ris(C[id]) : ris({ message: "Resource not found" }, 404);
}

/** i comandi nduja_dashboard/app_messaggi* */
export async function messaggiFinto(m) {
  const modo = localStorage.getItem("mockMsg") || "";
  if (modo === "riavvia") throw { code: "unknown_command", message: "Unknown command." };
  if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" };
  const ora = Date.now() / 1000, C = cfgTutte();
  const M = legge("mockMsgDati", { tutti: { on: false, persone: [], telefoni: [] }, voci: {}, copie: {} });
  M.copie = M.copie || {};
  const salva = () => localStorage.setItem("mockMsgDati", JSON.stringify(M));
  if (m.type === "nduja_dashboard/app_messaggi_scelte") {
    if (m.chiave === "tutti" && m.tutte) for (const k of Object.keys(M.voci)) if (k !== "altri") { delete M.voci[k].on; if (!M.voci[k].persone?.length && !M.voci[k].telefoni?.length) delete M.voci[k]; }
    const r = m.chiave === "tutti" ? M.tutti : { ...(M.voci[m.chiave] || {}) };
    if ("on" in m) { if (m.on === null) delete r.on; else r.on = m.on; }
    for (const c of ["persone", "telefoni"]) if (m[c]) r[c] = [...new Set(m[c])];
    if (m.chiave !== "tutti") { if ("on" in r || r.persone?.length || r.telefoni?.length) M.voci[m.chiave] = r; else delete M.voci[m.chiave]; }
    salva(); console.log("MESSAGGI SCELTE", JSON.stringify(m));
  }
  if (m.type === "nduja_dashboard/app_messaggi_copia") {
    const k = m.chiave;
    console.log("MESSAGGI COPIA", m.azione, k);
    if (m.azione === "leggi") return M.copie[k] || null;
    if (m.azione === "salva") { if (M.copie[k]) throw { code: "esiste", message: "C'è già una copia di questa automazione" };
      M.copie[k] = { id: m.config_id, prima: m.prima, dopo: m.dopo, azioni: m.azioni || [], quando: ora, cambiata: false }; }
    else if (m.azione === "togli") delete M.copie[k];
    else if (M.copie[k]) M.copie[k].cambiata = true;
    salva();
  }
  const regola = k => { const v = M.voci[k] || {}; return "on" in v ? v : k === "altri" ? { on: false } : M.tutti; };
  const VOCI = modo === "vuoto" ? [] : [
    ...AUT.map(([k, id, nome, ore]) => ({ chiave: k, nome, tipo: "automation", id, visto: ore ? ora - ore * 3600 : null,
      azioni: [...new Set([...(C[id] ? azioni(C[id]) : id === "allarme_yaml" ? ["notify.mobile_app_telefono_demo"] : []), ...(M.copie[k]?.azioni || [])])].sort(),
      modificabile: id !== "allarme_yaml", fermo: FERMO[id] || "",
      persi: M.copie[k] && /alexa_media/.test(JSON.stringify(M.copie[k].prima)) && !/alexa_media/.test(JSON.stringify(M.copie[k].dopo)) ? "voce" : M.copie[k] ? FERMO[id] || "" : "" })),
    { chiave: "script.avviso_a_tutti", nome: "Avviso a tutti", tipo: "script", azioni: ["notify.send_message"], id: "avviso_a_tutti", modificabile: false, fermo: "script", persi: "" }];
  const voci = VOCI.map(v => ({ ...v, on: !!regola(v.chiave).on, scelta: M.voci[v.chiave]?.on ?? null, persone: M.voci[v.chiave]?.persone || [], telefoni: M.voci[v.chiave]?.telefoni || [],
    modo: M.copie[v.chiave] ? "app" : regola(v.chiave).on ? "entrambi" : "telegram",
    copia: M.copie[v.chiave] ? { quando: M.copie[v.chiave].quando, cambiata: !!M.copie[v.chiave].cambiata } : null }));
  const A = M.voci.altri || {};
  return { tutti: M.tutti, domini: ["notify", "telegram_bot", "whatsapp"], voci, solo_app: voci.filter(v => v.modo === "app").length,
    altri: { chiave: "altri", on: !!A.on, persone: A.persone || [], telefoni: A.telefoni || [], azioni: modo === "vuoto" ? [] : ["notify.mobile_app_telefono_demo"], visto: modo === "vuoto" ? null : ora - 5 * 86400 } };
}
