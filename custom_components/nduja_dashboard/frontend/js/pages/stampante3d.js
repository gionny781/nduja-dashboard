/* 🖨️ Stampante 3D (0.8.33, #5): la stampa in corso, le temperature, la telecamera, le bobine e i comandi, una scheda per stampante.
   Le stampanti arrivano da «fonti», una per integrazione: ognuna trova le sue stampanti e le traduce nello stesso oggetto
   (vedi STAMPANTE qui sotto), così la pagina, gli avvisi e le notifiche non sanno da dove vengono. Per ora c'è Bambu Lab
   (HACS greghesp/ha-bambulab, piattaforma bambu_lab); Prusa, OctoPrint e Moonraker si aggiungono con un'altra fonte(…).
   Bambu Lab: le entità le riconosco dal dispositivo della stampante e dalla loro chiave (translation_key, o il nome dell'entità
   se manca), mai da nomi fissi; l'AMS è un dispositivo a parte collegato alla stampante (via_device), la bobina esterna sta sulla stampante.
   Fuori dalla pagina: avvisi della Home «Stampa finita» ed errori (VISTE.stampaAvvisi → avvisi.js, si spengono in Avvisi → ⚙️) e,
   facoltativa, la notifica sul telefono a fine stampa nell'automazione «'Nduja · avvisi» (VISTE.statiStampa → avvisi.js, Avvisi → 📱).
   Scelte della casa (✏️, solo amministratori, LAYOUT.stampa): fineOre = per quante ore resta l'avviso «Stampa finita» (6 se non scegli).
   La telecamera si apre con lo stesso lettore delle Telecamere (video.js, data-act="camLive"). */
import { S, REG, DEVICES, ACT, CHG, LAYOUT, VISTE, UI, t, LOC, esc, nm, ok, val, attr, unit, card, page, svc, toast, isAdmin, idsDispositivo,
  idsDi, durata, hhmm, ago, sicuro, deviceClass, fnum, memoGen, memoVer, openSheet } from "../core.js";
import { cambia } from "../edit.js";
import { funzione, rigaFunzione } from "../integrazioni.js";
import { fotoCam } from "../video.js";

/* ================= fonti ================= */
/** STAMPANTE = { id (dispositivo), fonte, nome, modello, stato: "stampa" | "prepara" | "pausa" | "finita" | "errore" | "ferma" | "spenta",
      progresso (0–100 | null), strato, strati, restanti (secondi | null), fine (ms | null), lavoro (nome), file, anteprima (image.*),
      temp: [{ k: "ugello" | "piatto" | "camera", ora, obiettivo }], ventole: [{ id, k, v }], velocita (select.*), luce (light.*),
      camera (camera.* | image.*), ams: [{ nome, umidita, slot: [{ id, n, colore, tipo, nome, attivo, vuoto, resto }] }],
      cmd: { pausa, riprendi, stop } (button.*), errori: [testo], entStato (l'entità dello stato: per gli avvisi e l'automazione), da (ms: ultimo cambio di stato) } */
const FONTI = [];
/** aggiunge una fonte di stampanti: { id, integ (integrazioni.js), stampanti: () => [STAMPANTE] } */
export const fonte = f => FONTI.push(f);
export const stampanti = memoVer(() => FONTI.flatMap(f => { try { return f.stampanti().map(s => ({ ...s, fonte: f.id })); } catch (e) { console.warn("nduja stampa", f.id, e); return []; } }));
/* gli stati cambiano di continuo (temperature, minuti): le stampanti si rileggono a ogni cambio di stato (memoVer); le entità si cercano
   una volta per generazione del registro (memoGen), perché trovarle costa */

/* ---------- Bambu Lab ---------- */
const BL = "bambu_lab";
/** chiave per riconoscere un'entità: translation_key e nome dell'entità (senza dominio) */
const chiave = x => ((REG[x]?.tk || "") + " " + x.split(".")[1]).toLowerCase();
/** dispositivi delle stampanti Bambu: quelli che hanno lo stato di stampa */
const dispBambu = memoGen(() => [...new Set(idsDi("sensor").filter(x => REG[x]?.platform === BL && /print_status/.test(chiave(x)) && REG[x]?.device).map(x => REG[x].device))]);
/** le entità di una stampante: per tipo, trovate una volta per generazione del registro */
const entBambu = memoGen(() => Object.fromEntries(dispBambu().map(d => {
  const L = idsDispositivo(d).filter(x => S[x] && REG[x]?.platform === BL), uno = (dom, re, no) => L.find(x => x.startsWith(dom + ".") && re.test(chiave(x)) && !(no && no.test(chiave(x))));
  /* AMS: dispositivi della stessa integrazione collegati alla stampante; la bobina esterna è sulla stampante */
  const figli = Object.keys(DEVICES).filter(c => DEVICES[c].via === d && !DEVICES[c].disabled && idsDispositivo(c).some(x => REG[x]?.platform === BL));
  const vassoi = dev => idsDispositivo(dev).filter(x => x.startsWith("sensor.") && S[x] && /tray|spool/.test(chiave(x)) && !/active_tray/.test(chiave(x)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const ams = figli.map(c => ({ dev: c, slot: vassoi(c), umidita: idsDispositivo(c).find(x => x.startsWith("sensor.") && /humidity_index|humidity/.test(chiave(x))) })).filter(a => a.slot.length);
  const esterna = L.filter(x => x.startsWith("sensor.") && /external_?spool|externalspool/.test(chiave(x)));
  const temp = L.filter(x => x.startsWith("sensor.") && (deviceClass(x) === "temperature" || /°c|°f/i.test(unit(x)) || /_temp/.test(chiave(x))));
  return [d, {
    stato: uno("sensor", /print_status/), prog: uno("sensor", /print_progress/), fase: uno("sensor", /current_stage|(^| )stage( |$)/),
    strato: uno("sensor", /current_layer/), strati: uno("sensor", /total_layer/), resta: uno("sensor", /remaining_time/), fine: uno("sensor", /end_time/),
    lavoro: uno("sensor", /subtask_name|task_name/), file: uno("sensor", /gcode_file/),
    temp, ventole: L.filter(x => /^(sensor|fan)\./.test(x) && /fan/.test(chiave(x))),
    velocita: uno("select", /printing_speed|speed/), luce: uno("light", /light/),
    pausa: uno("button", /pause/), riprendi: uno("button", /resume/), stop: uno("button", /stop/),
    camera: uno("camera", /./) || uno("image", /camera/), anteprima: uno("image", /cover/),
    hms: uno("binary_sensor", /hms/), errore: uno("binary_sensor", /print_error/), ams, esterna,
  }];
})));
const STATI_BL = { running: "stampa", prepare: "prepara", slicing: "prepara", init: "prepara", pause: "pausa", finish: "finita", failed: "errore", idle: "ferma", offline: "spenta" };
/** secondi da un sensore di durata (minuti di solito; anche ore o secondi) */
const secondi = x => { const v = val(x); if (v == null) return null; const u = unit(x).toLowerCase(); return v * (u === "h" ? 3600 : u === "s" ? 1 : u === "d" ? 86400 : 60); };
/** colore di una bobina: «#RRGGBBAA» → «#RRGGBB» */
const colore = c => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(c || "").trim()); return m ? "#" + m[1] : null; };
const testo = x => x && ok(x) && !/^(none|null|unknown)$/i.test(S[x].state) ? String(S[x].state) : "";
function slotBambu(x, n) {
  const a = S[x].attributes || {}, vuoto = a.empty === true || !colore(a.color) && !a.type;
  return { id: x, n, colore: colore(a.color), tipo: a.type || "", nome: a.name || (ok(x) && !/^(empty|none)$/i.test(S[x].state) ? S[x].state : ""), attivo: a.active === true || a.in_use === true,
    vuoto, resto: typeof a.remain === "number" && a.remain >= 0 && a.remain <= 100 ? a.remain : null };
}
fonte({ id: "bambu", integ: "bambu_lab", stampanti: () => Object.entries(entBambu()).map(([d, E]) => {
  const st = E.stato && S[E.stato] ? (ok(E.stato) ? STATI_BL[S[E.stato].state] || "ferma" : "spenta") : "spenta";
  const temp = [];
  for (const k of ["ugello", "piatto", "camera"]) {
    const re = { ugello: /nozzle|hotend/, piatto: /bed/, camera: /chamber/ }[k], L = E.temp.filter(x => re.test(chiave(x)));
    const ora = L.find(x => !/target/.test(chiave(x))), ob = L.find(x => /target/.test(chiave(x)));
    if (ora && ok(ora)) temp.push({ k, ora: val(ora), obiettivo: ob ? val(ob) : null, u: unit(ora) || "°C" });
  }
  const errori = [];
  if (E.hms && S[E.hms]?.state === "on") for (const [k, v] of Object.entries(S[E.hms].attributes || {})) if (/-error$/i.test(k) && v) errori.push(String(v));
  if (E.errore && S[E.errore]?.state === "on" && !errori.length) errori.push(String(attr(E.errore, "error") || attr(E.errore, "description") || t("Errore di stampa", "Print error")));
  const rest = st === "stampa" || st === "pausa" || st === "prepara" ? secondi(E.resta) : null, fineS = E.fine && ok(E.fine) ? Date.parse(S[E.fine].state) : NaN;
  const prog = val(E.prog);
  return { id: d, nome: DEVICES[d]?.name || t("Stampante 3D", "3D printer"), modello: [DEVICES[d]?.maker, DEVICES[d]?.model].filter(Boolean).join(" "), stato: st,
    progresso: prog != null ? Math.max(0, Math.min(100, prog)) : null, strato: val(E.strato), strati: val(E.strati), restanti: rest,
    fine: !isNaN(fineS) && (st !== "stampa" || fineS > Date.now() - 60e3) ? fineS : rest != null ? Date.now() + rest * 1000 : null,
    lavoro: testo(E.lavoro), file: testo(E.file), anteprima: E.anteprima && ok(E.anteprima) && attr(E.anteprima, "entity_picture") ? E.anteprima : null,
    temp, ventole: E.ventole.filter(ok).map(x => ({ id: x, k: /cooling|part/.test(chiave(x)) ? "pezzo" : /aux/.test(chiave(x)) ? "aux" : /chamber/.test(chiave(x)) ? "camera" : /heatbreak/.test(chiave(x)) ? "hotend" : "altra",
      v: x.startsWith("fan.") ? (S[x].state === "off" ? 0 : attr(x, "percentage") ?? null) : val(x) })),
    velocita: E.velocita && ok(E.velocita) ? E.velocita : null, luce: E.luce && S[E.luce] ? E.luce : null, camera: E.camera && S[E.camera] ? E.camera : null,
    ams: [...E.ams.map(a => ({ nome: DEVICES[a.dev]?.name?.replace(DEVICES[d]?.name || "\u0000", "").trim() || "AMS", umidita: a.umidita && ok(a.umidita) ? S[a.umidita].state : null, slot: a.slot.map((x, i) => slotBambu(x, i + 1)) })),
      ...(E.esterna.length ? [{ nome: t("Bobina esterna", "External spool"), esterna: true, slot: E.esterna.map((x, i) => slotBambu(x, i + 1)) }] : [])],
    cmd: { pausa: E.pausa, riprendi: E.riprendi, stop: E.stop }, errori, entStato: E.stato, da: E.stato && S[E.stato] ? Date.parse(S[E.stato].last_changed) : null };
}) });

/* ================= testi e disegno ================= */
const STATO_TX = () => ({ stampa: t("In stampa", "Printing"), prepara: t("Si prepara", "Preparing"), pausa: t("In pausa", "Paused"), finita: t("Finita", "Finished"),
  errore: t("Errore", "Error"), ferma: t("Pronta", "Idle"), spenta: t("Non raggiungibile", "Unavailable") });
const TAG = { stampa: "info", prepara: "info", pausa: "warn", finita: "ok", errore: "bad", ferma: "", spenta: "" };
const VEL = () => ({ silent: t("Silenziosa", "Silent"), standard: "Standard", sport: "Sport", ludicrous: t("Massima", "Ludicrous") });
const VENT = () => ({ pezzo: t("Pezzo", "Part"), aux: t("Ausiliaria", "Auxiliary"), camera: t("Camera", "Chamber"), hotend: "Hotend", altra: t("Ventola", "Fan") });
const TEMP = () => ({ ugello: ["🔥", t("Ugello", "Nozzle")], piatto: ["♨️", t("Piatto", "Bed")], camera: ["📦", t("Camera", "Chamber")] });
/** il colore della bobina in uso (per il pezzo disegnato), altrimenti arancione */
const coloreInUso = s => s.ams.flatMap(a => a.slot).find(x => x.attivo && x.colore)?.colore || "#ff9f0a";
/** la stampante disegnata (SVG nostro): telaio, carrello con l'ugello, piatto e il pezzo che cresce con l'avanzamento */
function disegno(s, cls = "") {
  const p = s.stato === "finita" ? 100 : s.stato === "ferma" || s.stato === "spenta" ? 0 : s.progresso ?? 0, h = Math.round(62 * p / 100), y = 132 - h;
  const c = coloreInUso(s), righe = Array.from({ length: Math.floor(h / 6) }, (_, i) => `<path d="M70 ${132 - 6 * (i + 1)}h60"/>`).join("");
  const testa = s.stato === "finita" || s.stato === "ferma" || s.stato === "spenta" ? 42 : Math.max(42, y - 26);
  return `<svg class="p3d ${esc(s.stato)} ${cls}" viewBox="0 0 200 170" role="img" aria-label="${esc(STATO_TX()[s.stato])}">
    <rect class="tl" x="20" y="10" width="160" height="150" rx="14"/><rect class="vt" x="30" y="20" width="140" height="122" rx="8"/>
    <path class="gu" d="M30 ${testa + 4}h140"/>
    <g class="ca"><g class="cm"><rect x="84" y="${testa - 8}" width="32" height="20" rx="5"/><path class="ug" d="M96 ${testa + 12}h8l-3 7h-2z"/></g></g>
    <path class="pt" d="M42 140h116l-8 -8H50z"/>
    ${h > 0 ? `<g class="pz"><rect x="70" y="${y}" width="60" height="${h}" rx="3" fill="${esc(c)}"/><g class="ly">${righe}</g>${s.stato === "stampa" ? `<rect class="fl" x="70" y="${y - 2}" width="60" height="3" rx="1.5" fill="${esc(c)}"/>` : ""}</g>` : ""}
    ${s.stato === "finita" ? `<g class="ok"><circle cx="160" cy="34" r="14"/><path d="M153 34l5 5 9-10"/></g>` : s.stato === "errore" ? `<g class="ko"><circle cx="160" cy="34" r="14"/><path d="M160 26v10M160 41v1"/></g>`
      : s.stato === "pausa" ? `<g class="ps"><circle cx="160" cy="34" r="14"/><path d="M156 28v12M164 28v12"/></g>` : ""}
    <rect class="pd" x="40" y="148" width="120" height="6" rx="3"/></svg>`;
}
const pct = v => v == null ? "—" : Math.round(v) + "%";
const fineTx = ms => { const d = new Date(ms), oggi = new Date(); return (d.toDateString() === oggi.toDateString() ? "" : d.toLocaleDateString(LOC, { weekday: "short" }) + " ") + hhmm(ms); };
/** la frase dello stato: «Finisce alle 18:40, tra 1 h 23 min» */
function frase(s) {
  if (s.stato === "stampa" || s.stato === "prepara") return s.restanti != null ? t(`Finisce alle ${fineTx(s.fine)}, tra ${durata(s.restanti)}`, `Done at ${fineTx(s.fine)}, in ${durata(s.restanti)}`) : STATO_TX()[s.stato];
  if (s.stato === "pausa") return t("In pausa: riprendi quando sei pronto.", "Paused: resume when you're ready.");
  if (s.stato === "finita") return t("Finita", "Finished") + (s.fine ? " · " + ago(new Date(s.fine).toISOString()) : s.da ? " · " + ago(new Date(s.da).toISOString()) : "") + ". " + t("Puoi togliere il pezzo dal piatto.", "You can take the part off the bed.");
  if (s.stato === "errore") return t("La stampa si è fermata per un errore.", "The print stopped because of an error.");
  if (s.stato === "spenta") return t("Non ti sento: forse è spenta o senza rete.", "I can't hear it: maybe it's off or offline.");
  return t("Pronta per una nuova stampa.", "Ready for a new print.");
}

/* ================= la scheda di una stampante ================= */
function scheda(s) {
  const corre = s.stato === "stampa" || s.stato === "prepara" || s.stato === "pausa", nomeF = s.lavoro || s.file;
  const btn = (k, ic, n, cls = "") => s.cmd[k] && S[s.cmd[k]]?.state !== "unavailable" ? `<button class="btn ${cls}" data-act="p3Cmd" data-id="${esc(s.cmd[k])}" data-k="${k}">${ic} ${n}</button>` : "";
  const comandi = [s.stato === "stampa" || s.stato === "prepara" ? btn("pausa", "⏸", t("Pausa", "Pause"), "pri") : "", s.stato === "pausa" ? btn("riprendi", "▶", t("Riprendi", "Resume"), "pri") : "",
    corre ? btn("stop", "⏹", t("Stop", "Stop"), "bad") : ""].join("");
  const T = TEMP();
  const temp = s.temp.map(x => `<div class="p3t"><span>${T[x.k][0]}</span><div><small>${T[x.k][1]}</small><b>${fnum(x.ora, 0)}<i>${esc(x.u)}</i></b>${x.obiettivo ? `<em>→ ${fnum(x.obiettivo, 0)}${esc(x.u)}</em>` : ""}</div></div>`).join("");
  const vent = s.ventole.filter(v => v.v != null).map(v => `<span class="p3v ${v.v > 0 ? "on" : ""}" title="${esc(nm(v.id))}"><i class="p3vi" aria-hidden="true"></i>${esc(VENT()[v.k])} <b>${Math.round(v.v)}%</b></span>`).join("");
  const vel = s.velocita ? `<div class="fl1">⚡ ${t("Velocità di stampa", "Print speed")}</div><div class="vr1 p3s">${(attr(s.velocita, "options") || []).map(o => `<button class="${S[s.velocita].state === o ? "on" : ""}" data-act="p3Vel" data-id="${esc(s.velocita)}" data-v="${esc(o)}">${esc(VEL()[o] || String(o).replace(/_/g, " "))}</button>`).join("")}</div>` : "";
  const cam = s.camera ? (() => { const foto = attr(s.camera, "entity_picture"), viva = s.camera.startsWith("camera.");
    return `<button class="p3c" data-act="${viva ? "camLive" : "more"}" data-id="${esc(s.camera)}" aria-label="${esc(t("Telecamera: ", "Camera: ") + s.nome)}">${ok(s.camera) && foto ? `<img src="${esc(viva ? fotoCam(s.camera) : foto)}" alt="" loading="lazy">` : `<span class="p3cx">📷</span>`}
      ${viva ? `<span class="cmp1" aria-hidden="true">▶</span>` : ""}<span class="p3cn">📷 ${t("Telecamera", "Camera")}</span></button>`; })() : "";
  const ams = s.ams.length ? `<div class="fl1">🧵 ${t("Filamenti", "Filaments")}</div>${s.ams.map(a => `<div class="p3a">${s.ams.length > 1 || a.esterna ? `<div class="p3ah">${esc(a.nome)}${a.umidita ? ` <small>💧 ${t("umidità", "humidity")} ${esc(a.umidita)}/5</small>` : ""}</div>` : a.umidita ? `<div class="p3ah"><small>💧 ${t("umidità", "humidity")} ${esc(a.umidita)}/5</small></div>` : ""}
      <div class="p3sl">${a.slot.map(x => `<button class="p3b ${x.attivo ? "on" : ""} ${x.vuoto ? "vuoto" : ""}" data-act="more" data-id="${esc(x.id)}" title="${esc(x.nome)}">
        <span class="p3bo" style="--c:${esc(x.colore || "transparent")}" aria-hidden="true"><i></i></span><b>${x.vuoto ? t("Vuoto", "Empty") : esc(x.tipo || "—")}</b>
        <small>${x.vuoto ? `${a.esterna ? "" : t("slot ", "slot ") + x.n}` : esc(x.nome || "")}</small>${x.resto != null ? `<span class="bar1"><i style="width:${Math.max(3, x.resto)}%;background:${x.resto < 15 ? "var(--red)" : x.resto < 35 ? "var(--orange)" : "var(--green)"}"></i></span>` : ""}
        ${x.attivo ? `<em>${t("in uso", "in use")}</em>` : ""}</button>`).join("")}</div></div>`).join("")}` : "";
  return `<section class="card span3 p3">
    <div class="ch"><h2>🖨️ ${esc(s.nome)} <span class="tag ${TAG[s.stato]}">${esc(STATO_TX()[s.stato])}</span></h2>${s.modello ? `<small class="muted">${esc(s.modello)}</small>` : ""}</div>
    <div class="p3g">
      <div class="p3l">
        <div class="p3h">${disegno(s)}<div class="p3n">
          ${s.progresso != null && (corre || s.stato === "finita" || s.stato === "errore") ? `<div class="p3p"><b>${pct(s.stato === "finita" ? 100 : s.progresso)}</b>${s.strato != null && s.strati ? `<span>${t("strato", "layer")} ${fnum(s.strato, 0)} / ${fnum(s.strati, 0)}</span>` : ""}</div>
            <span class="bar1 p3bar"><i style="width:${Math.max(2, s.stato === "finita" ? 100 : s.progresso)}%"></i></span>` : ""}
          <p class="p3f">${esc(frase(s))}</p>
          ${nomeF && s.stato !== "ferma" ? `<div class="p3j">${s.anteprima ? `<img src="${esc(attr(s.anteprima, "entity_picture"))}" alt="" loading="lazy" data-act="p3Ant" data-id="${esc(s.anteprima)}">` : ""}<span>📄 ${esc(nomeF)}</span></div>` : ""}
        </div></div>
        ${s.errori.length ? `<div class="note1 p3e">⚠️ ${s.errori.map(esc).join("<br>")}</div>` : ""}
        ${comandi ? `<div class="row p3k">${comandi}</div>` : ""}
        ${temp ? `<div class="fl1">🌡️ ${t("Temperature", "Temperatures")}</div><div class="p3tt">${temp}</div>` : ""}
        ${vent ? `<div class="fl1">🌀 ${t("Ventole", "Fans")}</div><div class="p3vv">${vent}</div>` : ""}
      </div>
      <div class="p3r">
        ${cam}
        ${s.luce ? `<div class="li p3lu"><span class="ic">💡</span><div class="tx"><b>${t("Luce della camera", "Chamber light")}</b><span>${S[s.luce].state === "on" ? t("accesa", "on") : t("spenta", "off")}</span></div>${ok(s.luce) ? `<button class="sw ${S[s.luce].state === "on" ? "on" : ""}" data-act="toggle" data-id="${esc(s.luce)}" aria-label="${t("Luce della camera", "Chamber light")}"><i></i></button>` : ""}</div>` : ""}
        ${vel}${ams}
      </div>
    </div></section>`;
}

/* ================= ✏️ scelte della casa ================= */
const C = () => LAYOUT.stampa || {};
const FINE_DEF = 6;
const fineOre = () => { const v = +C().fineOre; return v >= 1 && v <= 72 ? Math.round(v) : FINE_DEF; };
function cardModifica() {
  if (!UI.edit || !isAdmin()) return "";
  const tel = LAYOUT.notifiche?.servizi?.length || LAYOUT.notifiche?.app?.length, tipoOn = LAYOUT.notifiche?.tipi?.stampa !== false;
  return card("✏️ " + t("Stampante 3D", "3D printer"), `<label class="fld1"><span>🔔 ${t("«Stampa finita» resta negli Avvisi per (ore)", "«Print finished» stays in the Alerts for (hours)")}</span>
      <input type="number" min="1" max="72" step="1" inputmode="numeric" value="${fineOre()}" data-chg="p3Fine"></label>
    <p class="small muted" style="margin:6px 2px 0;line-height:1.45">${t(`Nella Home l'avviso «Stampa finita» resta per queste ore (da 1 a 72, di partenza ${FINE_DEF}), o finché lo togli con ✕. Gli errori restano finché la stampante li segnala. Tutti e due si spengono in Home → Avvisi → ⚙️.`, `On Home the «Print finished» alert stays for these hours (1 to 72, default ${FINE_DEF}), or until you remove it with ✕. Errors stay as long as the printer reports them. Both can be turned off in Home → Alerts → ⚙️.`)}</p>
    <div class="li p3nt"><span class="ic">📱</span><div class="tx"><b>${t("Avviso sul telefono a fine stampa", "Phone alert when the print ends")}</b><span>${tel && tipoOn ? t("attivo, nell'automazione «'Nduja · avvisi»: se l'hai salvata prima di questa versione, apri e premi 💾 per aggiungere la stampante", "on, in the «'Nduja · alerts» automation: if you saved it before this version, open it and press 💾 to add the printer")
      : t("facoltativo: scegli i telefoni e «🖨️ Stampa 3D finita»", "optional: pick the phones and «🖨️ 3D print finished»")}</span></div><button class="btn sm" data-act="avNotif">📱 ${t("Imposta", "Set up")}</button></div>`, { cls: "span3 p3ed" });
}
CHG.p3Fine = el => { const v = Math.round(+String(el.value).replace(",", "."));
  if (!(v >= 1 && v <= 72)) { el.value = fineOre(); return toast(t("Scrivi un numero da 1 a 72", "Enter a number from 1 to 72"), true); }
  cambia(l => { const c = l.stampa = { ...(l.stampa || {}) }; if (v === FINE_DEF) delete c.fineOre; else c.fineOre = v; if (!Object.keys(c).length) delete l.stampa; }, "🔔 " + t(`${v} ore`, `${v} hours`)); };

/* ================= comandi ================= */
Object.assign(ACT, {
  p3Cmd: el => { const k = el.dataset.k, id = el.dataset.id;
    if (k === "stop" && !sicuro(el, t("Fermo la stampa?", "Stop the print?"))) return;
    svc("button", "press", {}, { entity_id: id }).then(() => toast({ pausa: "⏸ " + t("In pausa", "Paused"), riprendi: "▶ " + t("Riprende", "Resuming"), stop: "⏹ " + t("Stampa fermata", "Print stopped") }[k])).catch(() => {}); },
  p3Vel: el => { const x = el.dataset.id, v = el.dataset.v; if (S[x]?.state === v) return;
    svc("select", "select_option", { option: v }, { entity_id: x }).then(() => toast("⚡ " + (VEL()[v] || v))).catch(() => {}); },
  p3Ant: el => { const x = el.dataset.id; openSheet(() => `<div class="sh-head"><div><h3>🖼️ ${t("Anteprima del pezzo", "Part preview")}</h3></div><button class="x" data-act="sheetClose">×</button></div>
    <img class="p3ai" src="${esc(attr(x, "entity_picture") || "")}" alt="">`); },
});

/* ================= fuori dalla pagina ================= */
/** avvisi della Home (avvisi.js): stampa finita (per le ore scelte) ed errori */
VISTE.stampaAvvisi = () => {
  const A = [], ore = fineOre();
  for (const s of stampanti()) {
    if (s.stato === "finita" && s.da && Date.now() - s.da < ore * 3600e3)
      A.push({ k: "p3f:" + s.id + ":" + s.da, ic: "🖨️", b: esc(t("Stampa finita", "Print finished") + (s.lavoro || s.file ? ": " + (s.lavoro || s.file) : "")), s: esc(s.nome) + " · " + ago(new Date(s.da).toISOString()), go: "stampante3d" });
    else if (s.stato === "errore" || s.errori.length)
      A.push({ k: "p3e:" + s.id + ":" + (s.da || "") + ":" + s.errori.length, ic: "🖨️", cls: "alert", b: esc(t("Errore della stampante", "Printer error") + " · " + s.nome), s: esc(s.errori[0] || t("La stampa si è fermata", "The print stopped")), go: "stampante3d" });
  }
  return A;
};
VISTE.haStampanti = () => stampanti().length > 0;
/** le entità dello stato delle stampanti Bambu, per l'automazione degli avvisi sul telefono (finish / failed) */
VISTE.statiStampa = () => stampanti().filter(s => s.fonte === "bambu" && s.entStato).map(s => s.entStato);

/* «✨ Cosa puoi aggiungere» (integrazioni.js): la pagina nuova, per chi non ha ancora la stampante in Home Assistant */
funzione("stampante3d", { pagina: "stampante3d", paginaNome: () => t("Stampante 3D", "3D printer"), icona: "🖨️", ord: 35.5, integ: ["bambu_lab"],
  titolo: () => t("Stampante 3D", "3D printer"),
  cosa: () => t("La stampa in corso con l'avanzamento e l'ora di fine, temperature, telecamera, bobine dell'AMS, Pausa e Stop, e l'avviso quando ha finito.", "The current print with progress and end time, temperatures, camera, AMS spools, Pause and Stop, and an alert when it's done."),
  passi: () => [t("Ti chiede come collegarti: con l'account Bambu Lab, o solo in rete di casa (modalità LAN) con il numero di serie e il codice di accesso della stampante, che trovi nel suo menu.", "It asks how to connect: with your Bambu Lab account, or only on the home network (LAN mode) with the printer's serial number and access code, found in its menu."),
    t("Quando la stampante c'è, la pagina «🖨️ Stampante 3D» compare da sola nel menu.", "Once the printer is there, the «🖨️ 3D printer» page shows up in the menu by itself.")],
  manca: () => stampanti().length === 0 });

/* ================= pagina ================= */
function pagina() {
  const L = stampanti();
  if (!L.length) return `<div class="g">${card("🖨️ " + t("Stampante 3D", "3D printer"), `<div class="empty">${t("Nessuna stampante 3D in Home Assistant.", "No 3D printer in Home Assistant.")}</div>${rigaFunzione("stampante3d")}`)}</div>`;
  return `<div class="g g3">${L.map(scheda).join("")}${cardModifica()}</div>`;
}
page("stampante3d", { title: t("Stampante 3D", "3D printer"), short: t("Stampa 3D", "3D print"), icon: "🖨️", order: 35.5, editable: true,
  show: () => stampanti().length > 0, badge: () => stampanti().some(s => ["stampa", "prepara", "errore"].includes(s.stato)), render: pagina });
