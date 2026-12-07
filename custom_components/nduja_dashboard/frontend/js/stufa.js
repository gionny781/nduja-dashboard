/* Stufa a pellet (0.8.2, #6), nella pagina Clima (scalda la casa come termostati e condizionatori) e, quando è accesa o il pellet sta finendo, nella Home.
   - Stufa NON WiFi su una presa con misuratore: la fase (spenta, accensione, in funzione, spegnimento) si ricava dalla potenza della presa e dalle ultime
     3 ore della sua cronologia, con soglie regolabili in ✏️:
       sotto «Spenta sotto» W                         → spenta (standby della scheda elettronica)
       sopra «Accensione sopra» W                     → accensione (la resistenza che accende il pellet consuma tanto)
       in mezzo, subito dopo spenta o accensione       → accensione (pulizia e carico prima della resistenza) poi in funzione
       in mezzo, dopo «in funzione», se per qualche minuto scende sotto una parte della potenza media in funzione → spegnimento
         (la coclea si ferma e restano solo le ventole che raffreddano), finché non torna a spenta.
     La presa si accende con due tocchi; NON si spegne mentre la stufa brucia (togliere corrente ferma le ventole di raffreddamento: si spegne dal suo pannello).
   - Stufa WiFi già integrata (climate.* con nome stufa/pellet/stove o di un'integrazione per stufe): fase dal suo sensore di stato, altrimenti da hvac_action;
     accendi/spegni e temperatura dalla stufa stessa.
   - Livello del pellet da un sensore scelto: in % così com'è; in cm, mm o kg con i valori di «pieno» e «vuoto» (per un sensore di distanza dall'alto
     «pieno» è il numero più piccolo: va bene lo stesso). Serbatoio disegnato e avviso «pellet quasi finito» sotto la soglia scelta (negli Avvisi della Home).
   Si trovano da sole (presa o stufa WiFi col nome giusto, sensore col nome «pellet»); con ✏️ si sceglie tutto a mano (LAYOUT.stufe, solo amministratori). */
import { memoGen, memoVer, tutteLeEntita, idsDispositivo, S, REG, ACT, CHG, LAYOUT, UI, HOME_EXTRA, VISTE, t, esc, nm, ok, val, attr, allEnts, deviceClass, W, watts,
  fnum, durata, card, ws, cached, svc, toast, openSheet, closeSheet, render, isAdmin, sicuro, go, HVAC } from "./core.js";
import { scegli, cambia } from "./edit.js";

const NOME = /stufa|pellet|stove|termocamin|kaminofen|po[eê]le/i;
/* integrazioni di stufe a pellet (ufficiali e di HACS) */
const PIATT = ["palazzetti", "edilkamin", "aguaiot", "agua_iot", "micronova_agua_iot", "rika_firenet", "mcz", "maestro_mcz", "duepi_evo", "fumis", "eva_calor", "extraflame", "hargassner", "piazzetta"];
const NO_PRESA = /child|lock|led\b|light|luce|update|firmware|internet|eco|crono|chrono|timer|program|ventil|fan|sleep|auto/i;
/* «stufa» in italiano è anche la stufetta elettrica: su una presa la prendo per una stufa a pellet solo se non sembra elettrica, a gas o un termoventilatore */
const ELETTRICA = /elettric|electric|alogen|halogen|infrar|ceramic|termoventil|stufett|heater|radiator|calorifer|\bgas\b|kerosen|petrol|cooktop|cooker|range\b|oven|induct/i;
const MIN = 60e3;
const DEF = { off: 15, acc: 250, spePct: 60, speMin: 3, avviso: 20 };
const LIM = { off: [1, 200], acc: [20, 2000], spePct: [10, 95], speMin: [1, 30], avviso: [1, 90] };

/* ---------- riconoscimento ---------- */
const nomeDi = id => id + " " + nm(id);
const suDisp = (id, pred) => { const d = REG[id]?.device; return d ? idsDispositivo(d).filter(x => x !== id && pred(x)) : []; };
const ePotenza = id => id.startsWith("sensor.") && (deviceClass(id) === "power" || /^(k)?w$/i.test(attr(id, "unit_of_measurement") || ""));
const ePellet = id => id.startsWith("sensor.") && /pellet|serbatoi|hopper|\btank\b|tramoggia/i.test(nomeDi(id)) && !["power", "energy", "temperature", "battery", "voltage", "current", "timestamp"].includes(deviceClass(id));
/** il primo sensore del pellet: sullo stesso dispositivo, altrimenti uno qualsiasi col nome «pellet» */
function pelletAuto(id, tutti) {
  const qui = suDisp(id, ePellet); if (qui.length) return qui.find(ok) || qui[0];
  return tutti.find(ok) || tutti[0] || null;
}
const trovate = memoGen(() => {
  const out = [], tutte = tutteLeEntita();
  /* una volta sola: i sensori col nome «pellet» (solo gli id, poi il nome) e i sensori di potenza */
  let PEL = null, POT = null;
  const pel = () => PEL || (PEL = tutte.filter(x => x.startsWith("sensor.") && !REG[x]?.hidden && REG[x]?.cat == null && /pellet/i.test(nomeDi(x)) && ePellet(x)));
  const pot = () => POT || (POT = tutte.filter(x => x.startsWith("sensor.") && ePotenza(x)));
  const cl = tutte.filter(id => id.startsWith("climate.") && !REG[id]?.hidden && (NOME.test(nomeDi(id)) || PIATT.includes(REG[id]?.platform)));
  const devCl = new Set(cl.map(id => REG[id]?.device).filter(Boolean));
  for (const id of cl) {
    const stato = suDisp(id, x => x.startsWith("sensor.") && /status|stato|phase|fase|state/i.test(x) && !/wifi|signal|rssi|alarm|allarm|error/i.test(x))[0] || null;
    out.push({ id: "s:" + id, nome: nm(id), climate: id, power: suDisp(id, ePotenza)[0] || null, status: stato, pellet: pelletAuto(id, pel()) });
  }
  for (const id of tutte) {
    if (!id.startsWith("switch.") || REG[id]?.hidden || REG[id]?.cat != null || !NOME.test(nomeDi(id)) || NO_PRESA.test(id) || (ELETTRICA.test(nomeDi(id)) && !/pellet/i.test(nomeDi(id)))) continue;
    if (devCl.has(REG[id]?.device)) continue;   // interruttore di una stufa WiFi: c'è già
    const base = id.split(".")[1];
    const pw = suDisp(id, ePotenza)[0] || pot().find(x => x.split(".")[1].startsWith(base)) || null;
    out.push({ id: "s:" + id, nome: nm(id), switch: id, power: pw, pellet: pelletAuto(id, pel()) });
  }
  return out;
});
/** le stufe: quelle scelte in ✏️ (LAYOUT.stufe), altrimenti quelle trovate da sole */
export const stufe = memoVer(() => Array.isArray(LAYOUT.stufe) ? LAYOUT.stufe : trovate());
/** le stufe WiFi stanno nella scheda «Stufa»: la pagina Clima non le ripete tra i climatizzatori */
VISTE.stufeClima = () => new Set(stufe().map(s => s.climate).filter(Boolean));
const soglie = s => { const r = {}; for (const k in DEF) { const v = +(s.soglie || {})[k]; r[k] = s.soglie?.[k] != null && !isNaN(v) ? Math.min(LIM[k][1], Math.max(LIM[k][0], v)) : DEF[k]; } return r; };

/* ---------- la fase ---------- */
const FASI = () => ({ spenta: ["⚫", t("Spenta", "Off")], accensione: ["🔥", t("Accensione", "Lighting up")], funzione: ["🔥", t("In funzione", "Running")],
  riposo: ["🟠", t("Accesa, a riposo", "On, idling")], spegnimento: ["💨", t("Spegnimento", "Shutting down")], errore: ["⚠️", t("Allarme", "Alarm")], na: ["❔", t("Non raggiungibile", "Unavailable")] });
/** cronologia della potenza delle ultime 3 ore: [{ t, w }] (si ricarica ogni 2 minuti) */
const storia = id => cached("stuH:" + id, 2 * MIN, () => ws({ type: "history/history_during_period", start_time: new Date(Date.now() - 3 * 3600e3).toISOString(), entity_ids: [id],
  minimal_response: true, no_attributes: true, significant_changes_only: false })
  .then(r => (r?.[id] || []).map(x => ({ t: (x.lu ?? x.lc) * 1000, w: parseFloat(x.s) })).filter(x => !isNaN(x.w) && !isNaN(x.t)).sort((a, b) => a.t - b.t)).catch(() => []));
const potenzaW = id => { const u = String(attr(id, "unit_of_measurement") || "").toLowerCase(); return w => u === "kw" ? w * 1000 : w; };
/** fase di una stufa su presa, rileggendo la cronologia come una macchina a stati: { k, da (ms) } */
export function fasePresa(campioni, g, ora = Date.now()) {
  let k = null, da = 0, cand = 0, F = [];   // F: tratti «in funzione» [inizio, fine, W] per la potenza media
  const media = t0 => { let s = 0, n = 0; for (const [a, b, w] of F) { const x = Math.max(a, t0 - 30 * MIN), y = Math.min(b, t0); if (y > x) { s += w * (y - x); n += y - x; } } return n > 2 * MIN ? s / n : null; };
  const vai = (nk, tt) => { if (nk !== k) { k = nk; da = tt; } cand = 0; };
  for (let i = 0; i < campioni.length; i++) {
    const { t: ti, w } = campioni[i], fine = i + 1 < campioni.length ? campioni[i + 1].t : ora;
    if (w < g.off) vai("spenta", ti);
    else if (w >= g.acc) vai("accensione", ti);
    else if (k === null || k === "spenta" || k === "accensione") vai(k === "accensione" ? "funzione" : "accensione", ti);
    else {
      const m = media(ti), basso = m != null && w < m * g.spePct / 100;
      if (k === "funzione") { if (basso) { cand = cand || ti; if (fine - cand >= g.speMin * MIN) { k = "spegnimento"; da = cand; cand = 0; } } else cand = 0; }
      else if (k === "spegnimento") { if (m != null && w >= m * Math.min(1, g.spePct / 100 * 1.15)) { cand = cand || ti; if (fine - cand >= g.speMin * MIN) { k = "funzione"; da = cand; cand = 0; } } else cand = 0; }
    }
    if (k === "funzione" && !cand) F.push([ti, fine, w]);
  }
  return { k: k || "spenta", da };
}
const STATO_RE = [[/alarm|allarm|error|errore|block|blocco|fault|guasto/i, "errore"], [/shut|spegn|cool|raffredd|extinct|final|estingu/i, "spegnimento"],
  [/ignit|accens|start|avvio|preheat|preriscal|load|carica|check|controll|clean.?start/i, "accensione"], [/modul|standby.?temp|eco|attesa.?temp|riposo|idle/i, "riposo"],
  [/work|run|funzion|lavoro|heating|burn|power|potenza|fiamma|flame|on\b/i, "funzione"], [/off|spent|stand.?by|ferm|wait|attesa/i, "spenta"]];
/** fase di una stufa: { k, da, w } */
export function fase(s) {
  const w = s.power && ok(s.power) ? W(s.power) : null;
  if (s.climate) {
    const c = s.climate; if (!ok(c)) return { k: "na", w };
    if (s.status && ok(s.status)) { const x = String(S[s.status].state), m = STATO_RE.find(([re]) => re.test(x)); if (m) return { k: m[1], da: Date.parse(S[s.status].last_changed), w, testo: x }; }
    if (S[c].state === "off") return { k: "spenta", da: Date.parse(S[c].last_changed), w };
    const a = attr(c, "hvac_action");
    return { k: a === "preheating" ? "accensione" : a === "idle" ? "riposo" : a === "off" ? "spenta" : "funzione", da: Date.parse(S[c].last_changed), w };
  }
  if (s.switch && S[s.switch]?.state === "off") return { k: "spenta", da: Date.parse(S[s.switch].last_changed), w, presaOff: true };
  if (!s.power) return { k: s.switch && ok(s.switch) ? "spenta" : "na", w };
  if (w == null) return { k: "na", w };
  const g = soglie(s), conv = potenzaW(s.power);
  const H = (storia(s.power) || []).map(x => ({ t: x.t, w: conv(x.w) })).filter(x => x.t < Date.now());
  if (!H.length || H[H.length - 1].w !== w) H.push({ t: Date.parse(S[s.power].last_changed) || Date.now(), w });
  return { ...fasePresa(H, g), w };
}
const accesa = f => ["accensione", "funzione", "riposo", "spegnimento"].includes(f.k);

/* ---------- pellet ---------- */
/** livello del pellet: { id, v, u, pct } (pct null se non so convertirlo) oppure null */
export function pellet(s) {
  const id = s.pellet && s.pellet !== "none" && S[s.pellet] ? s.pellet : null;
  if (!id || !ok(id)) return id ? { id, v: null, u: "", pct: null } : null;
  const v = val(id), u = String(attr(id, "unit_of_measurement") || "").trim();
  if (v == null) return { id, v: S[id].state, u, pct: null };
  let pct = null;
  if (u === "%") pct = v;
  else if (s.pieno != null && s.vuoto != null && +s.pieno !== +s.vuoto) pct = (v - s.vuoto) / (s.pieno - s.vuoto) * 100;
  else if (/^kg$/i.test(u)) pct = v / (+s.pieno || 15) * 100;
  return { id, v, u, pct: pct == null ? null : Math.max(0, Math.min(100, pct)) };
}
const pelletAvviso = s => s.avvisoOff !== true;
const basso = (s, p = pellet(s)) => p?.pct != null && pelletAvviso(s) && p.pct < soglie(s).avviso;

/* ---------- disegni (SVG della plancia) ---------- */
/** la stufa: corpo, vetro con la fiamma (accensione: scintilla e fiammella; in funzione: fiamma piena e calore; spegnimento: braci e fumo) */
export function disegnoStufa(k, key, cls = "") {
  const g = "stg" + key;
  return `<svg class="st1d k-${k} ${cls}" viewBox="0 0 120 150" aria-hidden="true">
    <defs><linearGradient id="${g}b" x1="0" x2="1"><stop offset="0" stop-color="#3a3f4a"/><stop offset=".55" stop-color="#5b6270"/><stop offset="1" stop-color="#343842"/></linearGradient>
      <radialGradient id="${g}v" cx=".5" cy=".85" r=".8"><stop offset="0" stop-color="#ff9a3c" class="st1gl"/><stop offset=".6" stop-color="#3a1608" class="st1gm"/><stop offset="1" stop-color="#120a07"/></radialGradient></defs>
    <g class="st1cal"><path d="M44 18c-4-5 4-8 0-13M60 16c-4-5 4-8 0-13M76 18c-4-5 4-8 0-13"/></g>
    <rect x="22" y="22" width="76" height="12" rx="4" fill="#4a505c"/><rect x="28" y="25" width="64" height="3" rx="1.5" fill="#2a2e36"/>
    <rect x="18" y="32" width="84" height="104" rx="10" fill="url(#${g}b)"/>
    <rect x="30" y="46" width="60" height="58" rx="7" fill="#1a1d23"/>
    <rect x="34" y="50" width="52" height="50" rx="5" fill="url(#${g}v)"/>
    <g class="st1fi"><path class="f1" d="M60 97c-13 0-17-10-12-20 3-6 6-8 6-15 7 5 6 11 5 15 3-3 5-7 4-12 9 7 12 17 8 24-2 5-6 8-11 8z"/>
      <path class="f2" d="M60 97c-7 0-9-6-6-11 2-3 4-5 4-9 4 3 4 7 3 9 2-2 3-4 3-7 5 5 6 10 3 14-1 3-4 4-7 4z"/></g>
    <g class="st1br"><ellipse cx="50" cy="96" rx="6" ry="2.4"/><ellipse cx="62" cy="97" rx="7" ry="2.6"/><ellipse cx="72" cy="96" rx="5" ry="2.2"/></g>
    <circle class="st1rs" cx="60" cy="94" r="3"/>
    <g class="st1fu"><circle cx="54" cy="70" r="5"/><circle cx="64" cy="62" r="6"/><circle cx="58" cy="54" r="4"/></g>
    <rect x="34" y="50" width="52" height="50" rx="5" fill="none" stroke="rgba(255,255,255,.18)"/><path d="M38 54l10 0-14 14z" fill="rgba(255,255,255,.08)"/>
    <rect x="30" y="112" width="60" height="5" rx="2.5" fill="#2a2e36"/><rect x="30" y="121" width="60" height="5" rx="2.5" fill="#2a2e36"/>
    <rect x="26" y="136" width="10" height="8" rx="2" fill="#2a2e36"/><rect x="84" y="136" width="10" height="8" rx="2" fill="#2a2e36"/>
    <circle cx="92" cy="40" r="2.6" class="st1led"/></svg>`;
}
/** il serbatoio del pellet, pieno al pct% (granelli disegnati), rosso sotto la soglia */
export function disegnoSerbatoio(pct, sog, key, cls = "") {
  const p = pct == null ? 0 : Math.max(0, Math.min(100, pct)), h = 88 * p / 100, y = 104 - h, c = pct == null ? "#7c8594" : p < sog ? "#ff453a" : p < sog * 2 ? "#ff9f0a" : "#c9a06a";
  const g = "stp" + key;
  return `<svg class="st1t ${cls}" viewBox="0 0 64 112" aria-hidden="true">
    <defs><pattern id="${g}" width="9" height="7" patternUnits="userSpaceOnUse"><rect x="1" y="1" width="6" height="3" rx="1.5" fill="rgba(60,35,10,.38)"/><rect x="5" y="4.4" width="5" height="2.4" rx="1.2" fill="rgba(255,240,210,.22)"/></pattern>
      <clipPath id="${g}c"><path d="M10 14h44v80q0 10-10 10H20q-10 0-10-10z"/></clipPath></defs>
    <path class="st1tk" d="M10 14h44v80q0 10-10 10H20q-10 0-10-10z" stroke-width="2"/>
    <g clip-path="url(#${g}c)"><rect class="st1lv" x="8" y="${y.toFixed(1)}" width="48" height="${(h + 2).toFixed(1)}" fill="${c}"/><rect x="8" y="${y.toFixed(1)}" width="48" height="${(h + 2).toFixed(1)}" fill="url(#${g})"/>
      ${p > 2 ? `<path d="M8 ${y.toFixed(1)}q12 -3 24 0t24 0" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>` : ""}</g>
    <rect class="st1tc" x="6" y="6" width="52" height="9" rx="3"/>
    <path d="M12 ${(104 - 88 * sog / 100).toFixed(1)}h6" stroke="#ff453a" stroke-width="2"/></svg>`;
}

/* ---------- schede ---------- */
const testoPellet = (s, p) => !p ? "" : p.pct != null ? Math.round(p.pct) + "%" : p.v != null && p.v !== "" ? fnum(p.v, 1) + " " + esc(p.u) : "—";
const daQuanto = f => f.da && Date.now() - f.da > 50e3 && Date.now() - f.da < 7 * 864e5 ? " · " + t("da ", "for ") + durata((Date.now() - f.da) / 1000) : "";
function schedaStufa(s, i) {
  const f = fase(s), [ic, n] = FASI()[f.k] || FASI().na, p = pellet(s), g = soglie(s), lo = basso(s, p);
  const c = s.climate, temp = c && ok(c) ? attr(c, "temperature") : null, cur = c ? attr(c, "current_temperature") : null;
  const presa = s.switch && S[s.switch];
  return `<section class="card st1 k-${f.k}" data-k="stufa:${esc(s.id)}">
    <div class="ch"><h2>🔥 ${esc(s.nome || t("Stufa", "Stove"))}</h2>${isAdmin() ? `<button class="btn sm" data-act="stEdit" data-i="${i}" aria-label="${t("Modifica", "Edit")}">✏️</button>` : ""}</div>
    <div class="st1r">
      <div class="st1v">${disegnoStufa(f.k, "pg" + i)}</div>
      <div class="grow st1i">
        <b class="st1f">${ic} ${esc(n)}</b><span class="small muted">${f.testo ? esc(f.testo) : ""}${daQuanto(f).replace(/^ · /, f.testo ? " · " : "")}</span>
        <div class="st1g">
          ${s.power ? `<button data-act="more" data-id="${esc(s.power)}"><small>${t("Potenza", "Power")}</small><b>${f.w != null ? watts(f.w) : "—"}</b></button>` : ""}
          ${cur != null ? `<div><small>${t("In stanza", "Room")}</small><b>${fnum(cur)}°</b></div>` : ""}
        </div>
      </div>
      ${p ? `<button class="st1p ${lo ? "lo" : ""}" data-act="more" data-id="${esc(p.id)}" aria-label="Pellet ${testoPellet(s, p)}">${disegnoSerbatoio(p.pct, g.avviso, "pg" + i)}<em>${testoPellet(s, p)}</em></button>` : ""}
    </div>
    ${lo ? `<div class="st1w">🪵 ${t("Pellet quasi finito: ricarica il serbatoio", "Pellet almost empty: refill the hopper")}</div>` : ""}
    ${p && p.pct == null && p.v != null ? `<div class="small muted" style="margin-top:8px">${t("Per la percentuale scrivi in ✏️ quanto segna il sensore col serbatoio pieno e vuoto.", "For the percentage, enter in ✏️ what the sensor reads with the hopper full and empty.")}</div>` : ""}
    ${c && ok(c) ? `<div class="row st1c">
        ${temp != null && S[c].state !== "off" ? `<button class="step" data-act="cstep" data-id="${esc(c)}" data-d="-1" aria-label="−">−</button><span class="tgt">${fnum(temp, 1)}°</span><button class="step" data-act="cstep" data-id="${esc(c)}" data-d="1" aria-label="+">+</button>` : ""}
        <span class="grow"></span><button class="btn sm ${S[c].state === "off" ? "warm" : "bad"}" data-act="stCl" data-i="${i}">${S[c].state === "off" ? "⏻ " + t("Accendi", "Turn on") : "⏻ " + t("Spegni", "Turn off")}</button></div>` : ""}
    ${presa ? `<div class="row between st1c"><span class="small muted">🔌 ${t("Presa", "Plug")} · ${esc(nm(s.switch))} · ${presa.state === "on" ? t("con corrente", "powered") : t("senza corrente", "unpowered")}</span>
        <button class="btn sm ${presa.state === "on" ? "" : "warm"}" data-act="stPresa" data-i="${i}">${presa.state === "on" ? "🔌 " + t("Togli corrente", "Cut power") : "🔌 " + t("Dai corrente", "Power on")}</button></div>` : ""}
  </section>`;
}
/** schede della pagina Clima: le stufe, e per l'amministratore in ✏️ «＋ Aggiungi una stufa».
    0.8.12: una scheda per stufa, [chiave, titolo, html], così ognuna si sposta, si allarga e si nasconde (misure.js) */
VISTE.stufeSchede = () => stufe().map((s, i) => ["st:" + (s.id || i), "🔥 " + s.nome, schedaStufa(s, i)]);
VISTE.stufeCards = () => {
  const L = stufe();
  return L.map(schedaStufa).join("") + VISTE.stufeAggiungi();
};
VISTE.stufeAggiungi = () => (UI.edit && isAdmin() ? `<section class="card st1e"><button class="add1" data-act="stNew"><span>＋</span>${t("Aggiungi una stufa a pellet", "Add a pellet stove")}</button>
    <p class="small muted" style="margin:8px 0 0;line-height:1.45">${t("Su una presa con misuratore di consumi o già integrata in Home Assistant (WiFi). Le trovo da sole se si chiamano «stufa» o «pellet».", "On a plug with power metering, or already integrated in Home Assistant (WiFi). I find them by myself if they're named «stove» or «pellet».")}
    ${Array.isArray(LAYOUT.stufe) ? `<br><button class="btn sm" data-act="stAuto" style="margin-top:8px">✨ ${t("Torna a quelle trovate da sole", "Back to auto-detected")}</button>` : ""}</p></section>` : "");
/* Home: solo quando una stufa è accesa o il pellet sta finendo */
function homeCard() {
  const L = stufe().map((s, i) => ({ s, i, f: fase(s), p: pellet(s) })).filter(x => accesa(x.f) || basso(x.s, x.p) || x.f.k === "errore");
  if (!L.length) return "";
  return card("🔥 " + t("Stufa", "Stove"), `<div class="aph1 st1h">${L.map(({ s, i, f, p }) => `<button class="${accesa(f) ? "on" : ""}" data-act="go" data-id="clima">${disegnoStufa(f.k, "hm" + i, "sm")}<span class="tx"><b>${esc(s.nome)}</b><span>${esc((FASI()[f.k] || FASI().na)[1])}${p ? " · 🪵 " + testoPellet(s, p) : ""}</span></span></button>`).join("")}</div>`,
    { link: [t("Clima", "Climate"), "clima"] });
}
HOME_EXTRA.stufa = { title: () => t("Stufa", "Stove"), render: homeCard, show: () => stufe().some(s => { const f = fase(s); return accesa(f) || f.k === "errore" || basso(s); }) };
/** avvisi della Home (avvisi.js): pellet quasi finito, allarme della stufa WiFi */
VISTE.stufaAvvisi = () => {
  const A = [];
  for (const s of stufe()) {
    const p = pellet(s), f = fase(s);
    if (basso(s, p)) A.push({ k: "pel:" + s.id + ":" + Math.ceil(p.pct / 5), ic: "🪵", b: esc(s.nome) + ": " + t("pellet quasi finito", "pellet almost empty"), s: t("nel serbatoio il ", "hopper at ") + Math.round(p.pct) + "%", go: "clima", cls: "alert" });
    if (f.k === "errore") A.push({ k: "stal:" + s.id + ":" + f.da, ic: "⚠️", b: esc(s.nome) + ": " + t("allarme", "alarm"), s: esc(f.testo || ""), go: "clima", cls: "alert" });
  }
  return A;
};

/* ---------- comandi ---------- */
Object.assign(ACT, {
  stPresa: el => {
    const s = stufe()[+el.dataset.i]; if (!s?.switch) return;
    const on = S[s.switch].state === "on", f = fase(s);
    if (on && accesa(f)) return toast(t("La stufa sta bruciando: spegnila dal suo pannello. Togliere corrente adesso ferma le ventole che la raffreddano.", "The stove is burning: turn it off from its own panel. Cutting power now stops the fans that cool it down."), true);
    if (!sicuro(el, on ? t("Tocca ancora per togliere corrente", "Tap again to cut power") : t("Tocca ancora per dare corrente", "Tap again to power on"))) return;
    svc("switch", on ? "turn_off" : "turn_on", {}, { entity_id: s.switch }).then(() => toast("🔌 " + (on ? t("Presa spenta", "Plug off") : t("Presa accesa", "Plug on")))).catch(() => {});
  },
  stCl: el => {
    const s = stufe()[+el.dataset.i]; if (!s?.climate) return;
    const off = S[s.climate].state === "off";
    if (!sicuro(el, off ? t("Tocca ancora per accendere", "Tap again to turn on") : t("Tocca ancora per spegnere", "Tap again to turn off"))) return;
    svc("climate", off ? "turn_on" : "turn_off", {}, { entity_id: s.climate }).then(() => toast("🔥 " + nm(s.climate) + " · " + (off ? t("accensione", "lighting up") : t("spegnimento", "shutting down")))).catch(() => {});
  },
});

/* ---------- ✏️ (solo amministratori) ---------- */
let bz = null, idx = -1;
const VOCI = () => [
  ["switch", "🔌 " + t("Presa della stufa", "Stove plug"), id => /^(switch|input_boolean)\./.test(id)],
  ["power", "⚡ " + t("Potenza (W) della presa", "Plug power (W)"), ePotenza],
  ["climate", "🌡️ " + t("Stufa WiFi (termostato)", "WiFi stove (thermostat)"), id => id.startsWith("climate.")],
  ["status", "📋 " + t("Stato della stufa WiFi", "WiFi stove status"), id => id.startsWith("sensor.")],
  ["pellet", "🪵 " + t("Livello del pellet", "Pellet level"), id => id.startsWith("sensor.")]];
const num = v => { const x = parseFloat(String(v).replace(",", ".")); return isNaN(x) ? null : x; };
function config() {
  const s = bz, g = soglie(s), p = pellet(s), f = fase(s), u = p?.u || "";
  const riga = ([k, label]) => `<button class="li" data-act="stPick" data-k="${k}"><div class="tx"><b>${label}</b><span>${s[k] && S[s[k]] ? esc(nm(s[k])) + " · " + esc(S[s[k]].state) + " " + esc(attr(s[k], "unit_of_measurement") || "") : t("nessuno", "none")}</span></div><span class="st">›</span></button>`;
  const n = (k, lab) => `<label class="fld1"><span>${lab}</span><input type="text" inputmode="decimal" value="${String(g[k]).replace(".", ",")}" data-chg="stN" data-k="${k}"></label>`;
  return `<div class="sh-head"><div><h3>${idx < 0 ? "🔥 " + t("Nuova stufa", "New stove") : "✏️ " + esc(s.nome || "")}</h3><div class="small muted">${t("Puoi scegliere qualsiasi entità della casa.", "You can choose any entity in the house.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="st1cfg">${disegnoStufa(f.k, "cfg")}<div><b>${esc((FASI()[f.k] || FASI().na)[1])}</b>${f.w != null ? `<div class="small muted">${t("Adesso", "Now")}: ${watts(f.w)}</div>` : ""}</div></div>
    <label class="fld1"><span>${t("Nome", "Name")}</span><input type="text" value="${esc(s.nome || "")}" data-chg="stF" data-k="nome" placeholder="${t("Stufa", "Stove")}"></label>
    <div class="fl1">${t("Entità", "Entities")}</div>
    <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Stufa su presa: scegli la presa e la sua potenza. Stufa WiFi: scegli il suo termostato (e, se c'è, il sensore di stato).", "Stove on a plug: choose the plug and its power. WiFi stove: choose its thermostat (and its status sensor, if any).")}</p>
    <div class="stack">${VOCI().map(riga).join("")}</div>
    ${s.power && !s.climate ? `<div class="fl1">${t("Come capisco la fase dalla potenza", "How I read the phase from power")}</div>
      <p class="small muted" style="margin:0 0 6px;line-height:1.45">${t("Guarda quanto segna la presa nei vari momenti e regola i numeri. Sotto «Spenta» è in attesa; sopra «Accensione» la resistenza sta accendendo il pellet; in mezzo è in funzione. Quando per qualche minuto scende sotto quella parte della potenza media in funzione è in spegnimento (restano solo le ventole).", "Watch what the plug reads at each moment and adjust the numbers. Below «Off» it's on standby; above «Lighting up» the igniter is lighting the pellet; in between it's running. When for a few minutes it drops below that share of the average running power it's shutting down (only the fans are left).")}${f.w != null ? ` <b>${t("Adesso", "Now")}: ${watts(f.w)}</b>` : ""}</p>
      <div class="apn1">${n("off", t("Spenta sotto (W)", "Off below (W)"))}${n("acc", t("Accensione sopra (W)", "Lighting up above (W)"))}${n("spePct", t("Spegnimento sotto il (% della potenza in funzione)", "Shutting down below (% of running power)"))}${n("speMin", t("…per almeno (minuti)", "…for at least (minutes)"))}</div>
      ${g.off >= g.acc ? `<div class="small" style="color:var(--orange);margin-top:6px">⚠️ ${t("«Spenta sotto» deve essere più basso di «Accensione sopra».", "«Off below» must be lower than «Lighting up above».")}</div>` : ""}` : ""}
    ${s.pellet && s.pellet !== "none" ? `<div class="fl1">🪵 ${t("Pellet", "Pellet")}</div>
      ${u !== "%" ? `<p class="small muted" style="margin:0 0 6px;line-height:1.45">${t(`Il sensore segna in ${esc(u || "—")}: scrivi quanto segna col serbatoio pieno e vuoto. Se misura la distanza dall'alto, «pieno» è il numero più piccolo.`, `The sensor reads in ${esc(u || "—")}: enter what it reads with the hopper full and empty. If it measures the distance from the top, «full» is the smaller number.`)}${p?.v != null ? ` <b>${t("Adesso", "Now")}: ${esc(String(p.v))} ${esc(u)}</b>` : ""}</p>
        <div class="apn1"><label class="fld1"><span>${t("Pieno", "Full")} (${esc(u)})</span><input type="text" inputmode="decimal" value="${s.pieno ?? (/^kg$/i.test(u) ? 15 : "")}" data-chg="stP" data-k="pieno"></label>
        <label class="fld1"><span>${t("Vuoto", "Empty")} (${esc(u)})</span><input type="text" inputmode="decimal" value="${s.vuoto ?? (/^kg$/i.test(u) ? 0 : "")}" data-chg="stP" data-k="vuoto"></label></div>` : ""}
      <div class="apn1">${n("avviso", t("«Pellet quasi finito» sotto il (%)", "«Pellet almost empty» below (%)"))}</div>
      <label class="row" style="gap:8px;margin-top:8px"><input type="checkbox" data-chg="stAv" ${s.avvisoOff ? "" : "checked"}> 🔔 ${t("Avvisami negli Avvisi della Home", "Tell me in the Home alerts")}</label>` : ""}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="stSave">💾 ${t("Salva", "Save")}</button>${idx >= 0 ? `<button class="btn bad" data-act="stDel">🗑 ${t("Togli", "Remove")}</button>` : ""}</div>`;
}
CHG.stF = el => { bz[el.dataset.k] = el.value; };
CHG.stN = el => { const k = el.dataset.k, v = num(el.value); bz.soglie = { ...(bz.soglie || {}) }; if (v == null) delete bz.soglie[k]; else bz.soglie[k] = Math.min(LIM[k][1], Math.max(LIM[k][0], v)); render(); };
CHG.stP = el => { const v = num(el.value); if (v == null) delete bz[el.dataset.k]; else bz[el.dataset.k] = v; render(); };
CHG.stAv = el => { if (el.checked) delete bz.avvisoOff; else bz.avvisoOff = true; };
const salva = L => cambia(l => { l.stufe = L; });
Object.assign(ACT, {
  stEdit: el => { idx = +el.dataset.i; bz = JSON.parse(JSON.stringify(stufe()[idx])); openSheet(config); },
  stNew: () => { idx = -1; bz = { id: "s" + Date.now().toString(36), nome: t("Stufa", "Stove") }; openSheet(config); },
  stPick: el => { const k = el.dataset.k, v = VOCI().find(x => x[0] === k), keep = { ...bz }, i = idx;
    scegli({ titolo: v[1], filtro: v[2], attuale: bz[k] || "none", auto: false, nessuno: true,
      onPick: id => { idx = i; bz = { ...keep, [k]: id && id !== "none" ? id : undefined }; if (!bz[k]) delete bz[k]; if (k === "pellet") { delete bz.pieno; delete bz.vuoto; } openSheet(config); } }); },
  stSave: () => {
    if (!bz.switch && !bz.climate && !bz.power) return toast(t("Scegli la presa, la sua potenza o la stufa WiFi", "Choose the plug, its power or the WiFi stove"), true);
    if (!bz.pellet) bz.pellet = "none";   // scelto «nessuno»: non lo cerco più da solo
    const L = [...stufe()]; if (idx < 0) L.push(bz); else L[idx] = bz; const n = bz.nome; closeSheet(); salva(L).then(() => toast("💾 " + (n || t("Stufa", "Stove"))));
  },
  stDel: () => { const L = stufe().filter((_, j) => j !== idx); closeSheet(); salva(L); },
  stAuto: () => cambia(l => { delete l.stufe; }, "✨ " + t("Stufe trovate da sole", "Auto-detected stoves")),
});
