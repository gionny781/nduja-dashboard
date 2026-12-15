/* 'Nduja Dashboard — stampante 3D finta per la casa di esempio e per le prove (0.8.33): una stampante come la dà l'integrazione
   Bambu Lab (HACS greghesp/ha-bambulab, piattaforma bambu_lab): stato, avanzamento, strati, tempo rimanente, temperature, ventole,
   velocità, luce, telecamera, anteprima del pezzo, AMS con 4 bobine e i pulsanti Pausa / Riprendi / Stop.
   Nomi, file e colori inventati; le immagini (telecamera e anteprima) sono disegni nostri in questa cartella.
   Scelte di prova (localStorage): mockNoBambu = niente stampante; mockBambu = "finita" | "errore" | "pausa" | "ferma" | "due"
   (predefinito: in stampa al 45%; "due" aggiunge una seconda stampante ferma, senza AMS né telecamera). */
export function bambuFinto({ ls, IMG, st }) {
  if (ls.getItem("mockNoBambu")) return { ent: {}, reg: {}, devices: [], svc: () => false };
  const modo = ls.getItem("mockBambu") || "", ora = Date.now();
  const ENT = {}, REG = {}, P = "stampante_officina";
  const STATO = { finita: "finish", errore: "failed", pausa: "pause", ferma: "idle" }[modo] || "running";
  const corre = STATO === "running" || STATO === "pause";
  const metti = (id, s, a, tk, di = "dev_bbl") => { ENT[id] = st(s, a, STATO === "finish" ? 2400 : 900); REG[id] = { pl: "bambu_lab", di, tk }; };
  const pct = STATO === "finish" ? 100 : STATO === "idle" ? 0 : STATO === "failed" ? 62 : 45, min = corre ? 83 : 0;
  metti(`sensor.${P}_print_status`, STATO, { friendly_name: "Stampante officina Stato di stampa", device_class: "enum", options: ["failed", "finish", "idle", "init", "offline", "pause", "prepare", "running", "slicing", "unknown"] }, "print_status");
  metti(`sensor.${P}_print_progress`, String(pct), { friendly_name: "Stampante officina Avanzamento", unit_of_measurement: "%" }, "print_progress");
  metti(`sensor.${P}_current_stage`, STATO === "running" ? "printing" : STATO === "pause" ? "paused_user" : "idle", { friendly_name: "Stampante officina Fase attuale" }, "stage");
  metti(`sensor.${P}_current_layer`, String(STATO === "finish" ? 250 : STATO === "idle" ? 0 : STATO === "failed" ? 155 : 112), { friendly_name: "Stampante officina Strato attuale" }, "current_layer");
  metti(`sensor.${P}_total_layer_count`, "250", { friendly_name: "Stampante officina Strati totali" }, "total_layers");
  metti(`sensor.${P}_remaining_time`, String(min), { friendly_name: "Stampante officina Tempo rimanente", device_class: "duration", unit_of_measurement: "min" }, "remaining_time");
  metti(`sensor.${P}_end_time`, corre ? new Date(ora + min * 60e3).toISOString() : STATO === "finish" ? new Date(ora - 40 * 60e3).toISOString() : "unknown", { friendly_name: "Stampante officina Ora di fine", device_class: "timestamp" }, "end_time");
  metti(`sensor.${P}_task_name`, STATO === "idle" ? "unknown" : "Supporto per le cuffie", { friendly_name: "Stampante officina Nome del lavoro" }, "subtask_name");
  metti(`sensor.${P}_gcode_filename`, STATO === "idle" ? "unknown" : "supporto_cuffie_v3.gcode", { friendly_name: "Stampante officina File" }, "gcode_filename");
  const caldo = STATO === "running" || STATO === "pause";
  metti(`sensor.${P}_nozzle_temperature`, caldo ? "219.6" : "34.0", { friendly_name: "Stampante officina Temperatura ugello", device_class: "temperature", unit_of_measurement: "°C" }, "nozzle_temp");
  metti(`sensor.${P}_nozzle_target_temperature`, caldo ? "220" : "0", { friendly_name: "Stampante officina Temperatura obiettivo ugello", device_class: "temperature", unit_of_measurement: "°C" }, "target_nozzle_temp");
  metti(`sensor.${P}_bed_temperature`, caldo ? "54.8" : "31.2", { friendly_name: "Stampante officina Temperatura piatto", device_class: "temperature", unit_of_measurement: "°C" }, "bed_temp");
  metti(`sensor.${P}_target_bed_temperature`, caldo ? "55" : "0", { friendly_name: "Stampante officina Temperatura obiettivo piatto", device_class: "temperature", unit_of_measurement: "°C" }, "target_bed_temp");
  metti(`sensor.${P}_chamber_temperature`, caldo ? "33" : "24", { friendly_name: "Stampante officina Temperatura camera", device_class: "temperature", unit_of_measurement: "°C" }, "chamber_temp");
  metti(`sensor.${P}_cooling_fan`, caldo ? "100" : "0", { friendly_name: "Stampante officina Ventola del pezzo", unit_of_measurement: "%" }, "cooling_fan_speed");
  metti(`sensor.${P}_aux_fan`, caldo ? "30" : "0", { friendly_name: "Stampante officina Ventola ausiliaria", unit_of_measurement: "%" }, "aux_fan_speed");
  metti(`sensor.${P}_chamber_fan`, caldo ? "40" : "0", { friendly_name: "Stampante officina Ventola della camera", unit_of_measurement: "%" }, "chamber_fan_speed");
  metti(`select.${P}_printing_speed`, "standard", { friendly_name: "Stampante officina Velocità di stampa", options: ["silent", "standard", "sport", "ludicrous"] }, "printing_speed");
  metti(`light.${P}_chamber_light`, "on", { friendly_name: "Stampante officina Luce della camera", supported_color_modes: ["onoff"], color_mode: "onoff" }, "chamber_light");
  metti(`button.${P}_pause_printing`, "unknown", { friendly_name: "Stampante officina Pausa" }, "pause");
  metti(`button.${P}_resume_printing`, "unknown", { friendly_name: "Stampante officina Riprendi" }, "resume");
  metti(`button.${P}_stop_printing`, "unknown", { friendly_name: "Stampante officina Stop" }, "stop");
  metti(`camera.${P}_camera`, "idle", { friendly_name: "Stampante officina Telecamera", entity_picture: IMG + "stampa-camera.svg?token=bbl", access_token: "finto" }, "p1p_camera");
  if (STATO !== "idle") metti(`image.${P}_cover_image`, new Date(ora - 3600e3).toISOString(), { friendly_name: "Stampante officina Anteprima", entity_picture: IMG + "stampa-anteprima.svg" }, "cover_image");
  const err = STATO === "failed";
  metti(`binary_sensor.${P}_hms_errors`, err ? "on" : "off", { friendly_name: "Stampante officina Errori HMS", device_class: "problem",
    ...(err ? { Count: 1, "1-Error": "Il filamento si è aggrovigliato nella bobina 2: controlla che si srotoli bene.", "1-Severity": "serious" } : { Count: 0 }) }, "hms");
  metti(`binary_sensor.${P}_print_error`, err ? "on" : "off", { friendly_name: "Stampante officina Errore di stampa", device_class: "problem" }, "print_error");
  /* AMS: dispositivo a parte, collegato alla stampante */
  const BOB = [["#E8452CFF", "PLA", "PLA Basic", 80], ["#1F6FEBFF", "PETG", "PETG HF", 35], ["#F5F5F0FF", "PLA", "PLA Matte", 100], ["#2E2E33FF", "TPU", "TPU 95A", 12]];
  BOB.forEach(([color, type, name, remain], i) => metti(`sensor.${P}_ams_1_tray_${i + 1}`, name, { friendly_name: `Stampante officina AMS 1 Slot ${i + 1}`, color, type, name, remain,
    active: corre && i === 1, empty: false, tray_uuid: "0000000000000000000000000000000" + i }, "tray", "dev_bbl_ams"));
  metti(`sensor.${P}_ams_1_humidity_index`, "2", { friendly_name: "Stampante officina AMS 1 Indice di umidità" }, "humidity_index", "dev_bbl_ams");
  metti(`sensor.${P}_active_tray`, corre ? "PETG HF" : "none", { friendly_name: "Stampante officina Bobina in uso", color: "#1F6FEBFF", type: "PETG" }, "active_tray");
  const devices = [{ id: "dev_bbl", name: "Stampante officina", manufacturer: "Bambu Lab", model: "P1S", area_id: null },
    { id: "dev_bbl_ams", name: "Stampante officina AMS 1", manufacturer: "Bambu Lab", model: "AMS", via_device_id: "dev_bbl" }];
  if (modo === "due") {
    const Q = "stampante_garage", m2 = (id, s, a, tk) => { ENT[id] = st(s, a, 5 * 3600); REG[id] = { pl: "bambu_lab", di: "dev_bbl2", tk }; };
    m2(`sensor.${Q}_print_status`, "idle", { friendly_name: "Stampante garage Stato di stampa", device_class: "enum" }, "print_status");
    m2(`sensor.${Q}_print_progress`, "0", { friendly_name: "Stampante garage Avanzamento", unit_of_measurement: "%" }, "print_progress");
    m2(`sensor.${Q}_nozzle_temperature`, "26", { friendly_name: "Stampante garage Temperatura ugello", device_class: "temperature", unit_of_measurement: "°C" }, "nozzle_temp");
    m2(`sensor.${Q}_bed_temperature`, "25", { friendly_name: "Stampante garage Temperatura piatto", device_class: "temperature", unit_of_measurement: "°C" }, "bed_temp");
    m2(`button.${Q}_stop_printing`, "unknown", { friendly_name: "Stampante garage Stop" }, "stop");
    m2(`sensor.${Q}_externalspool_external_spool`, "PLA Basic", { friendly_name: "Stampante garage Bobina esterna", color: "#FFC83DFF", type: "PLA", name: "PLA Basic", active: false, empty: false, remain: -1 }, "external_spool");
    devices.push({ id: "dev_bbl2", name: "Stampante garage", manufacturer: "Bambu Lab", model: "A1 mini" });
  }
  /* i pulsanti cambiano lo stato finto: Pausa → pause, Riprendi → running, Stop → idle */
  function svc(m, E, manda) {
    if (m.domain !== "button" || m.service !== "press") return false;
    const id = [].concat(m.target?.entity_id || [])[0] || "", k = /^button\.(stampante_\w+?)_(pause|resume|stop)_printing$/.exec(id);
    if (!k || !E[id]) return false;
    const sid = `sensor.${k[1]}_print_status`, s = { pause: "pause", resume: "running", stop: "idle" }[k[2]];
    if (E[sid]) { E[sid].s = s; E[sid].lc = Date.now() / 1000; manda?.({ c: { [sid]: { "+": { s, lc: E[sid].lc } } } }); }
    return true;
  }
  return { ent: ENT, reg: REG, devices, svc };
}
