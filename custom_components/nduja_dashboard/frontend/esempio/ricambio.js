/* 🪟 Finto motore del ricambio d'aria guidato (0.8.55, come ricambio.py) per le prove e la casa di esempio. Dati inventati.
   mockRicambio = il caso da vedere: "1" (niente da fare) | "proposta" | "aperta" (da 12 minuti) | "chiudi" | "passante" (corridoio, due finestre) |
   "meta" (corridoio, aperta solo la prima) | "esiti" | "umido" (fuori più umido) | "piove" | "fermo" | "riavvia" (Home Assistant non riavviato).
   Aggiunge Camera e Bagno (primo piano) con la finestra e Telegram; il Corridoio non ha finestre. Senza mockRicambio risponde «spento». */
export function ricambioFinto({ ls, st, log }) {
  const caso = ls.getItem("mockRicambio") || "", ora = () => Date.now() / 1000, F = { camera: "binary_sensor.finestra_camera", bagno: "binary_sensor.finestra_bagno" };
  const aperte = { aperta: ["camera"], chiudi: ["camera"], passante: ["camera", "bagno"], meta: ["bagno"] }[caso] || [];
  const Q = (v, dc, u, n) => st(String(v), { device_class: dc, unit_of_measurement: u, state_class: "measurement", friendly_name: n }, caso === "fermo" ? 4 * 3600 : 60);
  const ent = !caso ? {} : {
    [F.camera]: st(aperte.includes("camera") ? "on" : "off", { device_class: "window", friendly_name: "Finestra camera" }, 720),
    [F.bagno]: st(aperte.includes("bagno") ? "on" : "off", { device_class: "window", friendly_name: "Finestra bagno" }, 700),
    "sensor.camera_temperatura": Q(caso === "aperta" ? 19.1 : 20.2, "temperature", "°C", "Camera Temperatura"), "sensor.camera_umidita": Q({ aperta: 61, chiudi: 54 }[caso] || (caso === "1" ? 52 : 72), "humidity", "%", "Camera Umidità"),
    "sensor.bagno_temperatura": Q(21, "temperature", "°C", "Bagno Temperatura"), "sensor.bagno_umidita": Q(caso === "1" ? 50 : 68, "humidity", "%", "Bagno Umidità"),
    "notify.bot_casa_anna": st("unknown", { friendly_name: "Bot casa Anna (Telegram)" }), "notify.bot_casa_mario": st("unknown", { friendly_name: "Bot casa Mario (Telegram)" }),
  };
  const conf = () => JSON.parse(ls.getItem("mockLayout") || "{}").ricambio || {};
  const fuori = { t: 7.4, h: 82, ah: 6.5, pm: 12 }, prima = { camera: { t: 20.2, h: 72, ah: 12.6, co2: null, pm: null }, bagno: { t: 21, h: 68, ah: 12.5, co2: null, pm: null }, corridoio: { t: 19.8, h: 58, ah: 9.9, co2: 1950, pm: null } };
  const base = (stanza, min, x = {}) => ({ id: "r1", tipo: "stanza", stanza, stanze: [stanza], mis: [stanza], fin: [F[stanza]], aperte: [F[stanza]], apertura: ora() - min * 60, inizio: ora() - min * 60, doppia: null, prop: true,
    motivi: [{ k: "h", v: 72, punti: 1.7, quota: .5 }], quota: .5, min: 15, prima: { [stanza]: prima[stanza] }, fuori, chiudi: null, prom: false, clima: false, piove: false, ...x });
  const doppio = { tipo: "passante", stanza: "corridoio", stanze: ["corridoio", "camera", "bagno"], mis: ["corridoio"], fin: [F.bagno, F.camera], motivi: [{ k: "co2", v: 1950, punti: 1.9, quota: .75 }], prima };
  const finito = (stanza, minFa, giudizio, d15, d30, x = {}) => ({ ...base(stanza, minFa + 9), fine: ora() - minFa * 60, c15: d15 ? { q: ora() - (minFa - 15) * 60, v: { [stanza]: d15 }, nuovo: true } : null,
    c30: d30 ? { q: ora() - (minFa - 30) * 60, v: { [stanza]: d30 }, nuovo: true } : null, giudizio, ...x });
  const D = { giorno: "", n: caso === "1" ? 0 : 1, proposta: null, corso: [], esiti: {}, ultimi: {} };
  if (caso === "proposta") D.proposta = { id: "p1", tipo: "stanza", stanza: "camera", stanze: ["camera"], fin: [F.camera], motivi: [{ k: "h", v: 72 }, { k: "mf", v: 87 }], min: 8, q: ora() - 120, fino: ora() + 3400 };
  if (caso === "aperta") D.corso = [base("camera", 12)];
  if (caso === "chiudi") D.corso = [base("camera", 16, { chiudi: { q: ora() - 60, perche: "cambiata" } })];
  if (caso === "passante") D.corso = [base("camera", 6, { ...doppio, aperte: [F.bagno, F.camera], doppia: ora() - 300, inizio: ora() - 300, min: 8 })];
  if (caso === "meta") D.corso = [base("bagno", 1, { ...doppio, aperte: [F.bagno], min: 8 })];
  if (caso === "esiti") D.esiti = { camera: finito("camera", 22, null, { t: 19.6, h: 58, ah: 9.8 }, null), bagno: finito("bagno", 190, "meglio", { t: 20, h: 55, ah: 9.5 }, { t: 20.6, h: 57, ah: 10.2 }, { motivi: [{ k: "h", v: 68 }] }),
    corridoio: finito("corridoio", 95, "poco", { t: 19, h: 57, ah: 9.3, co2: 1830 }, { t: 19.4, h: 58, ah: 9.7, co2: 1880 }, doppio) };
  const perche = { piove: "piove", proposta: "proposta", aperta: "corso", chiudi: "corso", passante: "corso", meta: "corso" }[caso] || "";
  const stato = () => { const c = conf(), S = c.mappa?.stanze || {}, no = c.no || [];
    const R = Object.keys(S).filter(a => !no.includes(a)).map(a => { const u = { camera: 72, bagno: 68 }[a], fin = S[a].fin || [], male = caso && caso !== "1" && u;
      return { a, n: S[a].n, tipo: fin.length ? "stanza" : "passante", fin: fin.length ? fin : c.coppie?.[a] || (caso ? [F.camera, F.bagno] : []), min: male && !["umido", "fermo"].includes(caso) ? 8 : null,
        motivi: male && !["umido", "fermo"].includes(caso) ? [{ k: "h", v: u }] : [], perche: male ? { umido: "fuori", fermo: "fermo" }[caso] || (aperte.includes(a) ? "aperta" : caso === "proposta" && a === "camera" ? "pausa" : "") : "bene" }; });
    const io = !ls.getItem("mockNoAdmin"), F2 = caso === "umido" ? { t: 19, h: 96, ah: 15.6 } : fuori;
    return { on: c.on === true, perche: c.on ? perche : "", stanze: c.on ? R : [], fuori: { ...F2, fonte: c.mappa?.fuori?.t ? "sensori" : "meteo" }, n: D.n, max: c.giorno || 3,
      ...(io ? { persone: { "person.mario": { app: [], ha: ["mobile_app_iphone_di_mario"] }, "person.anna": { app: ls.getItem("mockApp") === "1" ? ["iPad di Anna"] : [], ha: ls.getItem("mockApp") === "1" ? [] : ["mobile_app_iphone_di_anna"] }, "person.marco": { app: [], ha: [] } },
        telegram: !caso || ls.getItem("mockNoTelegram") ? [] : [{ id: "ent:notify.bot_casa_anna", nome: "Bot casa Anna (Telegram)", sicuro: true }, { id: "ent:notify.bot_casa_mario", nome: "Bot casa Mario (Telegram)", sicuro: true }, { id: "svc:signal_casa", nome: "signal casa", sicuro: false }] } : {}) }; };
  return { caso, ent, aree: caso ? [{ area_id: "camera", name: "Camera" }, { area_id: "bagno", name: "Bagno" }] : [], dati: D,
    area: id => /(^|[._])camera_(temp|umid)|finestra_camera/.test(id) ? "camera" : /(^|[._])bagno_(temp|umid)|finestra_bagno/.test(id) ? "bagno" : null,
    ws: (m, salva) => { if (caso === "riavvia") throw { code: "unknown_command", message: "Unknown command." };
      if (m.type === "nduja_dashboard/ricambio_prova") { const c = conf(); log("RICAMBIO prova", JSON.stringify({ persone: c.persone, canale: c.canale || "app", tg: c.tg })); return { mandati: (c.persone || []).length, errori: [], vuoti: [] }; }
      if (m.type === "nduja_dashboard/ricambio_azione") { log("RICAMBIO", m.azione, m.id || ""); if (m.azione === "ignora") D.proposta = null; if (m.azione === "lascia") D.corso = []; if (m.azione !== "controlla") salva(); }
      return stato(); } };
}
