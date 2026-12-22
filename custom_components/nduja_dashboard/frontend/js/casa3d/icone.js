/* 'Nduja Dashboard — 🧪 Casa 3D: cosa si vede sopra le stanze (parte 2), condiviso tra la casa in 3D (vista3d.js) e ✏️ Modifica (editor.js).
   - Le luci: ogni luce di Home Assistant che sta nell'area collegata a una stanza. Di partenza intorno al nome della stanza;
     in ✏️ (strumento «💡 Icone») si trascinano dove sono davvero e si può nascondere la loro icona. Salvate in piani[f].luci[id] = { p, no }.
   - Le icone della stanza (nome, temperatura, umidità, CO₂, clima acceso, movimento, tapparelle): un gruppo al centro della stanza,
     spostabile, e ogni tipo si può nascondere. Salvate nella stanza: ico = { p, no: ["temp", …] }.
   - Le porte e le finestre con un sensore (in arancione quando sono aperte) e le tapparelle collegate alle finestre. */
import { S, AREAS, VISTE, t, ok, attr, deviceClass, inArea, allEnts, areaOf, luciContate, roomTemp, roomHum, roomPresence, climaLavora, val, fnum, unit, isOn, nm } from "../core.js";
import * as G from "./geometria.js";
import { def, misure, doppiaLuce, luciDi } from "./catalogo.js";
import { mobiliDi } from "./arreda.js";

/** i tipi di icona di una stanza: [chiave, icona, nome] */
export const TIPI = () => [["luci", "💡", t("Luci", "Lights")], ["temp", "🌡️", t("Temperatura", "Temperature")], ["umi", "💧", t("Umidità", "Humidity")], ["co2", "🫧", "CO₂"],
  ["clima", "🔥", t("Clima acceso", "Climate on")], ["pres", "🚶", t("Movimento e presenza", "Motion and presence")], ["tapp", "🪟", t("Tapparelle", "Covers")]];
export const nascosta = (s, k) => Array.isArray(s?.ico?.no) && s.ico.no.includes(k);

const stanzeValide = P => P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3);
const areaDi = s => s.area && AREAS[s.area] ? s.area : null;

/** dove stanno di partenza le icone della stanza: il punto per il nome (il più lontano dai muri) */
export function centroStanza(s) { return G.puntoEtichetta(G.puntiCurvi(s)); }   // 0.8.29.3: col contorno curvo e fuori dalle zone dentro
export function posIcone(s) { const p = s.ico?.p; return Array.isArray(p) && p.every(Number.isFinite) ? p : centroStanza(s); }

/** le luci di partenza: in righe da quattro sopra il nome della stanza (verso il fondo della pianta). Nella 3D le icone delle luci stanno in alto
    e sullo schermo «salgono»: così non finiscono sopra il nome. Sempre dentro la stanza. */
function partenza(s, i, n) {
  const c = centroStanza(s), r = G.spazioIntorno(c, s.pts), B = G.riquadro(s.pts);
  const riga = Math.floor(i / 4), k = Math.min(4, n - riga * 4), j = i % 4;
  const dy = -Math.max(.45, Math.min(1.1, r * .6)) - riga * .75, passo = Math.min(1.3, Math.max(.55, (B.x1 - B.x0) * .75 / k));
  const x = c[0] + (j - (k - 1) / 2) * passo;
  for (const f of [1, .75, .5, .3]) { const p = [c[0] + (x - c[0]) * f, c[1] + dy * f]; if (G.dentro(p, s.pts) && G.spazioIntorno(p, s.pts) > .12) return G.pulito(p); }
  return G.pulito(c);
}
/** le luci del piano: [{ id, st (id stanza), area, p:[x,y], salvata, no, lampada, h }] (una luce compare una volta sola).
    Una luce collegata a una lampada della libreria (parte 3) sta nella lampada: p è la lampada, h l'altezza del paralume, lampada = id del mobile. */
export function luciPiano(P) {
  const out = [], usate = new Set(), lamp = new Map();
  for (const m of mobiliDi(P)) { const Dm = def(m.k);
    /* 📺 0.8.39: i LED dietro la TV (m.ent2) partono dalla TV */
    if (Dm?.ledTv) { const x = misure(m); if (x.led === "si" && m.ent2 && !lamp.has(m.ent2)) lamp.set(m.ent2, { m, h: x.q + x.h * (Dm.sospeso ? .5 : 1.6) }); continue; }
    if (Dm?.lega !== "luce") continue;
    /* 0.8.29.1: anche la seconda luce (m.ent2) parte dalla lampada; 0.8.39: e la terza (m.ent3, la piantana a tre luci), ognuna dal suo paralume */
    const n = luciDi(Dm);
    [m.ent, n > 1 ? m.ent2 : null, n > 2 ? m.ent3 : null].forEach((e, i) => { if (!e || e.startsWith("media_player.") || lamp.has(e)) return;
      const x = misure(m), [lx, ly, lz] = Dm.luce(x.w, x.d, x.h, x, i + 1);
      const a = (+m.a || 0) * Math.PI / 180, u = lx - x.w / 2, v = lz - x.d / 2, p = n > 2 ? [m.x + u * Math.cos(a) - v * Math.sin(a), m.y + u * Math.sin(a) + v * Math.cos(a)] : null;
      lamp.set(e, { m, h: x.q + ly, ...(p ? { p } : {}) }); }); }
  for (const s of stanzeValide(P)) {
    const a = areaDi(s); if (!a) continue;
    const L = luciContate(a).filter(id => S[id] && !usate.has(id));
    L.forEach((id, i) => {
      usate.add(id);
      const sv = P.luci?.[id], p = Array.isArray(sv?.p) && sv.p.every(Number.isFinite) ? sv.p : null, la = lamp.get(id);
      out.push({ id, st: s.id, area: a, p: la ? la.p || [la.m.x, la.m.y] : p || partenza(s, i, L.length), salvata: !!p && !la, no: !!sv?.no, ...(la ? { lampada: la.m.id, h: la.h } : {}) });
    });
  }
  /* la lampada sta in un'altra stanza, o la sua luce non è di nessuna area disegnata: la luce va con la stanza in cui sta la lampada */
  const R = stanzeValide(P);
  for (const [id, la] of lamp) {
    if (!S[id]) continue;
    const s = R.filter(r => G.dentro([la.m.x, la.m.y], r.pts)).sort((a, b) => G.area(a.pts) - G.area(b.pts))[0]; if (!s) continue;
    const i = out.findIndex(l => l.id === id), x = { id, st: s.id, area: areaDi(s), p: la.p || [la.m.x, la.m.y], salvata: false, no: !!P.luci?.[id]?.no, lampada: la.m.id, h: la.h };
    if (i < 0) out.push(x); else if (out[i].st !== s.id) out[i] = x;
  }
  return out;
}

/* ---------- tapparelle ---------- */
const NON_TAPP = ["garage", "gate", "door", "damper"];
/** le tapparelle di un'area: quelle della pagina Tapparelle se c'è (rispetta le scelte dell'utente), altrimenti le cover dell'area */
export function tapparelle(area) {
  let L = null; try { L = VISTE.tapTutte?.(); } catch {}
  return L ? L.filter(id => areaOf(id) === area) : inArea(area, "cover", id => !NON_TAPP.includes(deviceClass(id)));
}
/** posizione 0 (chiusa) … 100 (aperta) */
export function posTapp(id) {
  const p = attr(id, "current_position");
  if (p != null && p !== "" && !isNaN(+p)) return Math.max(0, Math.min(100, Math.round(+p)));
  const s = S[id]?.state; return s === "open" ? 100 : s === "closed" ? 0 : 50;
}

/* ---------- CO₂ ---------- */
export function co2(area) {
  const L = allEnts("sensor", id => areaOf(id) === area && deviceClass(id) === "carbon_dioxide" && ok(id));
  return L.length ? { id: L[0], v: val(L[0]) } : null;
}
export const livelloCo2 = v => v == null ? "" : v >= 1400 ? "alto" : v >= 1000 ? "medio" : "";

/** tutto quello che c'è da dire di una stanza (solo i tipi non nascosti): { a, T, H, C, clima, pres, tapp: { L, media } } */
export function datiStanza(s) {
  const a = areaDi(s); if (!a) return { a: null };
  const vedi = k => !nascosta(s, k);
  const T = vedi("temp") ? roomTemp(a) : null, H = vedi("umi") ? roomHum(a) : null, C = vedi("co2") ? co2(a) : null;
  const clima = vedi("clima") ? inArea(a, "climate").find(climaLavora) || null : null;
  const pr = vedi("pres") ? roomPresence(a) : null;
  const TL = vedi("tapp") ? tapparelle(a).filter(ok) : [];
  return { a, T, H, C, clima, pres: pr?.on?.length ? pr : null, tapp: TL.length ? { L: TL, media: Math.round(TL.reduce((x, id) => x + posTapp(id), 0) / TL.length) } : null };
}

/* ---------- 📍 i dispositivi messi dove stanno davvero (0.8.20.10): piani[f].disp[id] = { p:[x,y], h (metri da terra) } ----------
   Solo quelli che l'utente mette a mano (dallo strumento «📍 Dispositivi»): clima, ventilatori, sensori, telecamere, prese, serrature…
   Le luci hanno già il loro posto (piani[f].luci) e le lampade della libreria. */
const BIN = { motion: "🚶", occupancy: "🚶", presence: "🚶", smoke: "💨", moisture: "💧", gas: "⚠️", carbon_monoxide: "⚠️", vibration: "📳", sound: "🔊", door: "🚪", window: "🪟", garage_door: "🚗" };
/* moisture (0.8.44, #56): umidità del terreno (Ecowitt WH51, Mi Flora…), vicino a terra e col valore in % */
const SEN = { temperature: "🌡️", humidity: "💧", carbon_dioxide: "🫧", pm25: "🌫️", pm10: "🌫️", illuminance: "🔆", power: "⚡", volatile_organic_compounds: "🫧", aqi: "🌫️", moisture: "🌱" };
/** che tipo di dispositivo è: { ic, h (altezza di partenza), val (si mostra il valore) } o null se non si mette */
export function tipoDisp(id) {
  const d = id.split(".")[0], dc = deviceClass(id);
  if (d === "climate") return { ic: "❄️", h: 2.15 };
  if (d === "fan") return { ic: "🌀", h: 2.5 };
  if (d === "humidifier") return { ic: "💦", h: .9 };
  if (d === "media_player") return { ic: dc === "speaker" || /speaker|echo|alexa|sonos|nest|home ?pod/i.test(id + " " + nm(id)) ? "🔊" : "📺", h: 1.1 };
  if (d === "camera") return { ic: "📷", h: 2.4 };
  if (d === "vacuum") return { ic: "🤖", h: .1 };
  if (d === "lock") return { ic: "🔒", h: 1.05 };
  if (d === "valve") return { ic: "🚰", h: .3 };
  if (d === "water_heater") return { ic: "♨️", h: 1.6 };
  if (d === "siren") return { ic: "🔔", h: 2.4 };
  if (d === "alarm_control_panel") return { ic: "🛡️", h: 1.5 };
  if (d === "switch") return { ic: "🔌", h: .3 };
  if (d === "cover") return { ic: dc === "garage" ? "🚗" : dc === "gate" ? "🚧" : "🪟", h: 1.2 };
  if (d === "binary_sensor" && BIN[dc]) return { ic: BIN[dc], h: dc === "smoke" || dc === "motion" || dc === "occupancy" || dc === "presence" ? 2.3 : dc === "moisture" ? .05 : 1.2 };
  if (d === "sensor" && SEN[dc]) return { ic: SEN[dc], h: dc === "moisture" ? .1 : 1.5, val: true };
  return null;
}
/** i dispositivi di un'area che si possono mettere sulla pianta (le luci no: hanno già il loro posto) */
export function candidati(area) {
  if (!area) return [];
  /* in ordine di quanto serve vederli sulla pianta: clima, sensori, sicurezza, poi il resto */
  return ["climate", "fan", "humidifier", "sensor", "binary_sensor", "camera", "lock", "alarm_control_panel", "siren", "water_heater", "media_player", "vacuum", "valve", "cover", "switch"]
    .flatMap(d => inArea(area, d)).filter(id => S[id] && tipoDisp(id) && !(id.startsWith("cover.") && !["garage", "gate", "door"].includes(deviceClass(id))));
}
/** i dispositivi messi sul piano: [{ id, p, h, ic, st (la stanza in cui cadono) }] */
export function dispPiano(P) {
  const D = P.disp && typeof P.disp === "object" ? P.disp : {}, R = stanzeValide(P), out = [];
  for (const [id, o] of Object.entries(D)) {
    if (!S[id] || !Array.isArray(o?.p) || !o.p.every(Number.isFinite)) continue;
    const T = tipoDisp(id) || { ic: "•", h: 1.2 }, s = R.filter(r => G.dentro(o.p, r.pts)).sort((a, b) => G.area(a.pts) - G.area(b.pts))[0];
    out.push({ id, p: o.p, h: Number.isFinite(+o.h) ? +o.h : T.h, ic: iconaDisp(id), st: s?.id || null });
  }
  return out;
}
/** l'icona di adesso (il clima: ❄️ freddo, 🔥 caldo, ⏻ spento) */
export function iconaDisp(id) {
  const T = tipoDisp(id); if (!T) return "•";
  if (id.startsWith("climate.")) { const s = S[id]?.state, a = attr(id, "hvac_action"); if (s === "off" || !ok(id)) return "❄️"; return a === "heating" || s === "heat" ? "🔥" : a === "fan" || s === "fan_only" ? "🌀" : "❄️"; }
  if (id.startsWith("lock.")) return S[id]?.state === "unlocked" ? "🔓" : "🔒";
  return T.ic;
}
/** acceso / attivo (per colorare l'icona) */
export function attivoDisp(id) {
  if (!S[id] || !ok(id)) return false;
  const d = id.split(".")[0], st = S[id].state;
  if (d === "climate") return st !== "off";
  if (d === "media_player") return !["off", "standby", "idle", "unavailable", "unknown"].includes(st);
  if (d === "lock") return st === "unlocked";
  if (d === "cover") return st === "open" || st === "opening";
  if (d === "vacuum") return st === "cleaning";
  if (d === "camera") return st === "recording" || st === "streaming";
  if (d === "sensor") return false;
  return isOn(id);
}
/** il testo corto accanto all'icona: la temperatura del clima, il valore del sensore */
export function testoDisp(id) {
  if (!S[id] || !ok(id)) return "";
  if (id.startsWith("climate.")) { const c = attr(id, "current_temperature"); return c != null && !isNaN(+c) ? fnum(c) + "°" : ""; }
  if (id.startsWith("sensor.")) { const v = val(id), u = unit(id); return v == null ? "" : (u === "°C" || u === "°F" ? fnum(v) + "°" : Math.round(v) + (u === "%" ? "%" : u ? " " + u : "")); }
  return "";
}

