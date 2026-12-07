/* Clima animato: condizionatori, termostati e radiatori disegnati per 'Nduja in SVG e animati solo con il CSS
   (nduja.css, «clima animato»). Cinque momenti: spento, raffresca, scalda, deumidifica, ventila (classe m-… sull'SVG).
   La velocità delle animazioni segue la ventola (fan_mode) con la variabile --cv; «rest» quando il clima è acceso
   ma a riposo (temperatura raggiunta): il disegno resta colorato ma fermo.
   Con ✏️ si sceglie l'aspetto: animazioni della plancia (default), immagini o GIF dell'utente (/local/…) per ogni momento,
   oppure le icone di sempre. Le scelte stanno in LAYOUT.climaAspetto[entity_id] e valgono nella pagina Clima, nelle schede
   clima (Home, stanze), nella mappa e nelle stanze della Home. */
import { memoGen, S, REG, ACT, CHG, LAYOUT, VISTE, t, esc, nm, nmHA, ok, attr, fnum, isAdmin, openSheet, closeSheet, render, toast, ws, cached, durata, potenzaClima, idsDispositivo, areaOf, unit } from "./core.js";
import { cambia, fileEsiste, indirizzoLocale } from "./edit.js";
import { tocca } from "./oggetti.js";

/** momenti: [chiave, nome breve] */
export const MOMENTI_CLIMA = () => [["off", t("Spento", "Off")], ["cool", t("Raffresca", "Cooling")], ["heat", t("Scalda", "Heating")], ["dry", t("Deumidifica", "Drying")], ["fan", t("Ventila", "Fan")]];
/** disegni: [chiave, nome] */
export const DISEGNI_CLIMA = () => [["split", t("Condizionatore", "Air conditioner")], ["termostato", t("Termostato", "Thermostat")], ["radiatore", t("Radiatore", "Radiator")]];

/* ---------- stato del clima ---------- */
const AZIONE = { heating: "heat", preheating: "heat", defrosting: "heat", cooling: "cool", drying: "dry", fan: "fan" };
const MODO = { heat: "heat", cool: "cool", dry: "dry", fan_only: "fan" };
/** momento di adesso: { k, rest } — prima quello che sta facendo (hvac_action), poi la modalità;
    in auto senza hvac_action decido dalla temperatura della stanza rispetto a quella voluta */
export function momentoClima(id) {
  const c = S[id]; if (!c || !ok(id)) return { k: "off", rest: false };
  const a = c.attributes || {}, m = c.state, act = a.hvac_action;
  if (m === "off" || act === "off") return { k: "off", rest: false };
  if (AZIONE[act]) return { k: AZIONE[act], rest: false };
  /* senza hvac_action (condizionatori a infrarossi, 0.8.15): a riposo se la stanza è già alla temperatura scelta (stima) */
  if (act == null && MODO[m] && ["heat", "cool"].includes(MODO[m])) return { k: MODO[m], rest: cosaFa(id).k === "pausa" };
  let k = MODO[m];
  if (!k) {
    const cur = +a.current_temperature, lo = a.target_temp_low, hi = a.target_temp_high, tg = a.temperature;
    if (!isNaN(cur) && lo != null && hi != null) k = cur < +lo ? "heat" : cur > +hi ? "cool" : "fan";
    else if (!isNaN(cur) && tg != null) k = cur < +tg ? "heat" : "cool";
    else k = (a.hvac_modes || []).includes("cool") ? "cool" : "heat";
  }
  return { k, rest: act === "idle" || (act == null && cosaFa(id).k === "pausa") };
}

/* ---------- ❄️ condizionatori «vivi» (0.8.15): cosa sta facendo, quanto manca alla temperatura, consumi e costo ---------- */
const grd = v => v == null || isNaN(+v) ? "—" : fnum(+v, Math.abs(+v % 1) > .01 ? 1 : 0) + "°";
/** cosa sta facendo adesso, in chiaro: { k: cool | heat | dry | fan | pausa | off | na, testo, breve, stimato }.
    Prima dalla hvac_action; senza, dalla modalità e dalla temperatura della stanza rispetto a quella scelta («stimato») */
export function cosaFa(id) {
  const c = S[id]; if (!c) return { k: "na", testo: "", breve: "" };
  if (!ok(id)) return { k: "na", testo: t("Non raggiungibile", "Unavailable"), breve: t("Non raggiungibile", "Unavailable") };
  const a = c.attributes || {}, m = c.state, act = a.hvac_action, cur = a.current_temperature != null ? +a.current_temperature : null, tg = a.temperature != null ? +a.temperature : null;
  const lo = a.target_temp_low != null ? +a.target_temp_low : null, hi = a.target_temp_high != null ? +a.target_temp_high : null;
  const F = { cool: t("Raffredda", "Cooling"), heat: t("Riscalda", "Heating"), dry: t("Deumidifica", "Drying"), fan: t("Solo ventola", "Fan only"), off: t("Spento", "Off") };
  const pausa = st => { const v = tg ?? (cur != null && lo != null && hi != null ? cur : null);
    return { k: "pausa", testo: v != null && cur != null ? t(`In pausa: ${grd(tg ?? cur)} raggiunti`, `Paused: ${grd(tg ?? cur)} reached`) : t("In pausa", "Paused"), breve: t("In pausa", "Paused"), stimato: st }; };
  if (m === "off" || act === "off") return { k: "off", testo: F.off, breve: F.off };
  if (act != null) {
    if (act === "idle") return pausa(false);
    if (act === "defrosting") return { k: "heat", testo: t("Sbrina l'unità esterna", "Defrosting"), breve: t("Sbrina", "Defrosting") };
    const k = AZIONE[act]; if (k) return { k, testo: F[k], breve: F[k] };
  }
  if (m === "dry") return { k: "dry", testo: F.dry, breve: F.dry };
  if (m === "fan_only") return { k: "fan", testo: F.fan, breve: F.fan };
  /* stima: la stanza rispetto alla temperatura scelta */
  let k = MODO[m] || null;
  if (cur == null) return k ? { k, testo: F[k], breve: F[k], stimato: true } : { k: "fan", testo: t("Acceso", "On"), breve: t("Acceso", "On"), stimato: true };
  if (k === "cool") return tg != null && cur <= tg ? pausa(true) : { k, testo: F.cool, breve: F.cool, stimato: true };
  if (k === "heat") return tg != null && cur >= tg ? pausa(true) : { k, testo: F.heat, breve: F.heat, stimato: true };
  if (lo != null && hi != null) return cur < lo ? { k: "heat", testo: F.heat, breve: F.heat, stimato: true } : cur > hi ? { k: "cool", testo: F.cool, breve: F.cool, stimato: true } : pausa(true);
  if (tg != null) return Math.abs(cur - tg) < .3 ? pausa(true) : cur < tg ? { k: "heat", testo: F.heat, breve: F.heat, stimato: true } : { k: "cool", testo: F.cool, breve: F.cool, stimato: true };
  return { k: "fan", testo: t("Acceso", "On"), breve: t("Acceso", "On"), stimato: true };
}
const MIN = 60e3;
/** da quando è acceso nella modalità di adesso (ms) o null */
const accesoDa = id => S[id] && S[id].state !== "off" && ok(id) ? Date.parse(S[id].last_changed) || null : null;
/** la temperatura della stanza quando l'hai acceso (dalla cronologia di Home Assistant, al massimo 12 ore fa), o null finché non la so */
function partenza(id) {
  const da = accesoDa(id); if (!da) return null;
  const ini = Math.max(da, Date.now() - 12 * 3600e3);
  const L = cached("clPart:" + id + ":" + da, 30 * MIN, () => ws({ type: "history/history_during_period", start_time: new Date(ini).toISOString(), end_time: new Date(Math.min(Date.now(), ini + 20 * MIN)).toISOString(),
    entity_ids: [id], minimal_response: false, no_attributes: false, significant_changes_only: false })
    .then(r => (r?.[id] || []).map(x => x.a?.current_temperature).filter(v => v != null && !isNaN(+v)).map(Number)).catch(() => []));
  return L?.length ? L[0] : null;
}
/** quanto manca alla temperatura scelta, dall'andamento degli ultimi minuti: minuti o null (niente tempi inventati) */
export function minutiStima(id) {
  const a = S[id].attributes, cur = +a.current_temperature, tg = +a.temperature; if (isNaN(cur) || isNaN(tg)) return null;
  const P0 = cached("clAnd:" + id, 5 * MIN, () => ws({ type: "history/history_during_period", start_time: new Date(Date.now() - 45 * MIN).toISOString(), entity_ids: [id], minimal_response: false, no_attributes: false, significant_changes_only: false })
    .then(r => (r?.[id] || []).map(x => ({ t: (x.lu || x.lc) * 1000, c: +x.a?.current_temperature })).filter(x => !isNaN(x.c))).catch(() => [])) || [];
  const P = [...P0.filter(x => Date.now() - x.t < 45 * MIN), { t: Date.now(), c: cur }];
  if (P.length < 2 || P[P.length - 1].t - P[0].t < 10 * MIN) return null;
  const n = P.length, mx = P.reduce((s, p) => s + p.t, 0) / n, my = P.reduce((s, p) => s + p.c, 0) / n;
  const v = P.reduce((s, p) => s + (p.t - mx) * (p.c - my), 0) / (P.reduce((s, p) => s + (p.t - mx) ** 2, 0) || 1) * MIN;
  const manca = tg - cur; if (!v || Math.sign(v) !== Math.sign(manca) || Math.abs(v) < .004) return null;
  const m = manca / v; return m > 0 && m < 240 ? m : null;
}
/** avvicinamento alla temperatura: { da, a, cur, p (0–1), manca (gradi), min (minuti o null) } o null (spento, in pausa, senza temperature) */
export function avvicinamento(id) {
  const f = cosaFa(id); if (!["cool", "heat"].includes(f.k)) return null;
  const a = S[id].attributes, cur = a.current_temperature != null ? +a.current_temperature : null, tg = a.temperature != null ? +a.temperature : null;
  if (cur == null || tg == null || isNaN(cur) || isNaN(tg)) return null;
  const manca = f.k === "cool" ? cur - tg : tg - cur; if (manca <= 0) return null;
  let da = partenza(id); if (da == null || (f.k === "cool" ? da < cur : da > cur)) da = cur;   // partita dopo, o non la so ancora: parto da adesso
  const tot = Math.abs(da - tg), p = tot > 0 ? Math.min(1, Math.max(0, 1 - manca / tot)) : 0;
  return { da, a: tg, cur, p, manca, min: minutiStima(id), k: f.k };
}
/** contatore di energia (kWh) del clima: scelto in ✏️ (LAYOUT.climaPot[id].e), oppure sullo stesso dispositivo del clima o della presa */
const energieClima = memoGen(() => new Map());
export function energiaClima(id) {
  const P = LAYOUT.climaPot?.[id]; if (P?.e === "none") return null; if (P?.e && S[P.e]) return P.e;
  const pw = potenzaClima(id), ch = id + "|" + pw, M = energieClima(); if (M.has(ch)) return M.get(ch);
  const r = energiaClimaAuto(id, pw); M.set(ch, r); return r;
}
function energiaClimaAuto(id, pw) {
  const D = new Set([id, pw].filter(Boolean).map(x => REG[x]?.device).filter(Boolean));
  const L = [...D].flatMap(d => idsDispositivo(d)).filter(x => x.startsWith("sensor.") && (attr(x, "device_class") === "energy" || /^(k|m)?wh$/i.test(unit(x)))
    && !/yesterday|ieri|returned|export|immess|cost|costo|price|prezzo|daily|today|oggi|month|mese/i.test(x + " " + nm(x)));
  return L.sort((x, y) => (["total", "total_increasing"].includes(attr(y, "state_class")) ? 1 : 0) - (["total", "total_increasing"].includes(attr(x, "state_class")) ? 1 : 0))[0] || null;
}
const kwhK = id => { const u = unit(id).toLowerCase(); return u === "wh" ? .001 : u === "mwh" ? 1000 : 1; };
/** kWh di oggi e del mese: dal contatore (statistiche giornaliere) o, senza, dalla potenza media di ogni ora; { oggi, mese } o null */
export function kwhClima(id) {
  const e = energiaClima(id), pw = potenzaClima(id); if (!e && !pw) return null;
  const s = e || pw, g0 = new Date(); g0.setHours(0, 0, 0, 0); const m0 = new Date(g0); m0.setDate(1);
  return cached("clKwh:" + id + ":" + s + ":" + g0.getTime(), 10 * MIN, async () => {
    const r = await ws({ type: "recorder/statistics_during_period", start_time: m0.toISOString(), end_time: new Date().toISOString(), statistic_ids: [s], period: "hour", types: e ? ["change"] : ["mean"] });
    const k = e ? kwhK(e) : unit(pw).toLowerCase() === "kw" ? 1 : .001, L = (r?.[s] || []).map(x => ({ t: typeof x.start === "number" ? x.start : Date.parse(x.start), v: (e ? x.change : x.mean) })).filter(x => x.v != null && !isNaN(x.v));
    if (!L.length) return null;
    const som = da => L.filter(x => x.t >= da).reduce((a, x) => a + Math.max(0, x.v) * k, 0);
    return { oggi: som(g0.getTime()), mese: som(m0.getTime()) };
  }) || null;
}
const prezzoKwh = () => { try { const p = VISTE.prezzoKwh?.(); return p != null && !isNaN(p) && p > 0 ? +p : null; } catch { return null; } };
const soldi = v => { try { const f = VISTE.euro?.(v); if (f) return f; } catch {} return fnum(v, 2) + " €"; };
/** consumi: { w (adesso), oggi, mese (kWh), cOggi, cMese (testo €), da (acceso da: testo) } */
export function consumiClima(id) {
  const pw = potenzaClima(id), w = pw && ok(pw) && !isNaN(+S[pw].state) ? +S[pw].state * (unit(pw).toLowerCase() === "kw" ? 1000 : 1) : null, k = kwhClima(id), pr = prezzoKwh(), da = accesoDa(id);
  return { w, pw, oggi: k?.oggi ?? null, mese: k?.mese ?? null, cOggi: k && pr ? soldi(k.oggi * pr) : "", cMese: k && pr ? soldi(k.mese * pr) : "", da: da ? durata((Date.now() - da) / 1000) : "" };
}
export const ICO_FA = { cool: "❄️", heat: "🔥", dry: "💧", fan: "🌀", pausa: "⏸", off: "⏻", na: "⚠️" };
/** blocco «vivo» per la scheda del clima (pagina Clima, stanze della Home): cosa fa, quanto manca, consumi */
export function bloccoVivo(id) {
  if (!S[id] || S[id].state === "off" && !potenzaClima(id)) return "";
  const f = cosaFa(id), av = S[id].state !== "off" ? avvicinamento(id) : null, c = consumiClima(id);
  const riga = S[id].state !== "off" ? `<div class="clv1 k-${f.k}"><span class="clv1i" aria-hidden="true">${ICO_FA[f.k] || "•"}</span><b>${esc(f.testo)}</b>${f.stimato ? `<small>${t("stimato", "estimated")}</small>` : ""}${c.da ? `<span class="clv1d">${t("acceso da ", "on for ")}${esc(c.da)}</span>` : ""}</div>` : "";
  const barra = barraVivo(id, av);
  const cons = c.w != null || c.oggi != null ? `<div class="clv1c">${c.w != null ? `<span>⚡ ${fnum(c.w, 0)} W</span>` : ""}${c.oggi != null ? `<span>${t("oggi", "today")} ${fnum(c.oggi, c.oggi < 10 ? 1 : 0)} kWh${c.cOggi ? " · " + esc(c.cOggi) : ""}</span>` : ""}${c.mese != null ? `<span>${t("mese", "month")} ${fnum(c.mese, c.mese < 10 ? 1 : 0)} kWh${c.cMese ? " · " + esc(c.cMese) : ""}</span>` : ""}</div>` : "";
  return riga + barra + cons;
}
/** la barra dell'avvicinamento alla temperatura scelta (anche nella scheda grande) */
export function barraVivo(id, av = avvicinamento(id)) {
  return av ? `<div class="clv1b k-${av.k}"><div class="clv1bt"><span>${grd(av.da)}</span><i><u style="width:${Math.round(av.p * 100)}%"></u><s style="left:${Math.round(av.p * 100)}%"></s></i><span>${grd(av.a)}</span></div>
    <small>${t("in stanza ", "room ")}${grd(av.cur)} · ${t("mancano ", "")}${fnum(av.manca, Math.abs(av.manca % 1) > .01 ? 1 : 0)}°${t("", " to go")}${av.min != null ? " · " + t("circa ", "about ") + durata(av.min * 60) : ""}</small></div>` : "";
}
VISTE.climaVivo = bloccoVivo;
VISTE.climaCosaFa = cosaFa;
/** disegno adatto: radiatori e valvole, termostati, condizionatori (chi sa raffrescare o deumidificare) */
export function tipoClima(id) {
  const s = id + " " + nmHA(id), M = attr(id, "hvac_modes") || [];
  if (/radiat|termosif|valvol|valve|\btrv\b|testina|thermostatic/i.test(s)) return "radiatore";
  if (M.some(m => ["cool", "dry", "fan_only"].includes(m))) return "split";
  return "termostato";
}
/** velocità della ventola → moltiplicatore delle durate (--cv): 1 normale, più piccolo = più veloce */
export function velocita(id) {
  const fm = attr(id, "fan_mode"); if (fm == null || fm === "") return 1;
  const s = String(fm).toLowerCase(), L = (attr(id, "fan_modes") || []).map(x => String(x).toLowerCase());
  let lv = null;
  if (/quiet|silen|sleep|night|notte|mute|eco/.test(s)) lv = .12;
  else if (/turbo|max|boost|power|strong|highest|forte/.test(s)) lv = 1;
  else if (/(medium|mid|middle|medi[ao]).?(high|alt[ao])|high.?mid/.test(s)) lv = .72;
  else if (/(medium|mid|middle|medi[ao]).?(low|bass[ao])|low.?mid/.test(s)) lv = .4;
  else if (/high|alt[ao]/.test(s)) lv = .85;
  else if (/low|bass[ao]|min/.test(s)) lv = .25;
  else if (/medium|mid|middle|medi[ao]|normal/.test(s)) lv = .55;
  else if (/auto/.test(s)) lv = .55;
  else if (!isNaN(parseFloat(s))) {
    const N = L.map(parseFloat).filter(n => !isNaN(n)), v = parseFloat(s), mx = Math.max(v, ...N), mn = Math.min(v, ...N);
    lv = mx > mn ? .15 + .85 * (v - mn) / (mx - mn) : .55;
  } else if (L.length > 1 && L.includes(s)) lv = (L.indexOf(s) + 1) / L.length;
  return lv == null ? 1 : +(1.55 - lv).toFixed(2);   // da 1.43 (silenziosa) a 0.55 (turbo)
}

/* ---------- disegni (viewBox 100×100) ---------- */
const fiocco = (x, y, i) => `<path class="fz f${i}" d="M${x - 3} ${y}h6M${x} ${y - 3}v6M${x - 2.1} ${y - 2.1}l4.2 4.2M${x - 2.1} ${y + 2.1}l4.2-4.2"/>`;
const goccia = (x, y, i, c = "gc") => `<path class="${c} g${i}" d="M${x} ${y - 3.6}c1.7 2.4 2.7 3.7 2.7 5.1a2.7 2.7 0 0 1-5.4 0c0-1.4 1-2.7 2.7-5.1z"/>`;
/** onda verticale (aria calda) da y0 verso l'alto per h, ampiezza w */
const onda = (x, y0, h, w = 2.6, cls = "") => { let d = `M${x} ${y0}`; const n = Math.round(h / 6); for (let i = 0; i < n; i++) d += `q${i % 2 ? -w : w} -3 0 -6`; return `<path class="${cls}" d="${d}"/>`; };
/** ventola a tre pale attorno a (cx, cy) */
const pale = (cx, cy, r) => [0, 120, 240].map(g => `<path transform="rotate(${g} ${cx} ${cy})" d="M${cx} ${cy}c${(-r * .5).toFixed(2)} ${(-r * .35).toFixed(2)} ${(-r * .35).toFixed(2)} ${(-r * .98).toFixed(2)} ${(r * .2).toFixed(2)} ${(-r * .98).toFixed(2)}s${(r * .42).toFixed(2)} ${(r * .62).toFixed(2)} ${(-r * .2).toFixed(2)} ${(r * .98).toFixed(2)}z"/>`).join("");

/* condizionatore a parete: alette che si muovono, aria che scende (fredda, calda, secca o normale) */
function split() {
  return `<g class="alo"><ellipse cx="50" cy="79" rx="40" ry="16"/><ellipse cx="50" cy="79" rx="29" ry="11.5"/><ellipse cx="50" cy="79" rx="18" ry="7"/></g>
  <rect class="b" x="6" y="16" width="88" height="34" rx="11"/><path class="hl" d="M15 20.5h42"/>
  <circle class="gl" cx="23" cy="31" r="7.6"/><g class="rot">${pale(23, 31, 6.2)}<circle class="hub" cx="23" cy="31" r="1.5"/></g>
  <rect class="dsp" x="64" y="26" width="20" height="9" rx="4.5"/><rect class="dsx" x="68" y="29.3" width="12" height="2.4" rx="1.2"/>
  <rect class="out" x="14" y="40.5" width="72" height="6" rx="3"/>
  <g class="van"><path d="M23 42v3M31 42v3M39 42v3M47 42v3M55 42v3M63 42v3M71 42v3M79 42v3"/></g>
  <rect class="flap" x="13" y="47" width="74" height="4.2" rx="2.1"/>
  <g class="aria"><path class="a0" d="M34 56c-3 11-8 21-13 34"/><path class="a1" d="M50 56v36"/><path class="a2" d="M66 56c3 11 8 21 13 34"/></g>
  <g class="ond">${onda(34, 92, 36, 2.4, "o0")}${onda(50, 94, 36, 2.4, "o1")}${onda(66, 92, 36, 2.4, "o2")}</g>
  <g class="fzz">${[[30, 62], [52, 68], [70, 60], [40, 80], [62, 84]].map(([x, y], i) => fiocco(x, y, i)).join("")}</g>
  <g class="gcc">${[[33, 63], [50, 66], [67, 63], [42, 78]].map(([x, y], i) => goccia(x, y, i)).join("")}</g>`;
}
/* termostato rotondo: fiamma che guizza, fiocco, goccia o ventola al centro; anello colorato che respira */
function termostato() {
  return `<g class="alo2"><circle cx="50" cy="52" r="47"/><circle cx="50" cy="52" r="43.5"/><circle cx="50" cy="52" r="40"/></g>
  <circle class="b" cx="50" cy="52" r="38"/><path class="hl" d="M18.7 37.4A34.5 34.5 0 0 1 38.2 19.6"/>
  <circle class="trk" cx="50" cy="52" r="30" pathLength="100"/><circle class="arc" cx="50" cy="52" r="30" pathLength="100"/>
  <circle class="gl" cx="50" cy="52" r="23"/>
  <g class="pw"><path d="M44.2 46.4a9 9 0 1 0 11.6 0"/><path d="M50 42.5v9"/></g>
  <g class="fia"><path class="fl1" d="M50 34c7 7.5 12 13 12 20a12 12 0 0 1-24 0c0-4.5 2.4-8 5-10.5.4 3.2 1.8 5.2 3.6 6.2C46 44 47.6 38.6 50 34z"/>
    <path class="fl2" d="M50.6 49c3.4 3.6 5.6 6.4 5.6 9.4a6.2 6.2 0 0 1-12.4 0c0-2.6 1.6-4.6 3.2-6 .5 1.6 1.4 2.6 2.4 3 .2-2.4.4-4.4 1.2-6.4z"/></g>
  <g class="fzc"><path d="M50 37v30M37 44.5l26 15M37 59.5l26-15M45.4 38.4 50 42l4.6-3.6M45.4 65.6 50 62l4.6 3.6M36.6 50l5.6-.9-1.9-5.3M63.4 54l-5.6.9 1.9 5.3M40.3 59.3l1.9-5.3-5.6-.9M59.7 44.7l-1.9 5.3 5.6.9"/></g>
  <path class="gcc1" d="M50 38c6 8.2 9.2 12.8 9.2 17.4a9.2 9.2 0 0 1-18.4 0c0-4.6 3.2-9.2 9.2-17.4z"/>
  <g class="rot rc">${pale(50, 52, 13)}<circle class="hub" cx="50" cy="52" r="2.6"/></g>
  <circle class="tip" cx="50" cy="22" r="3"/>`;
}
/* radiatore: elementi che si scaldano uno dopo l'altro e onde di calore che salgono */
function radiatore() {
  const col = [0, 1, 2, 3, 4, 5].map(i => 17 + i * 11.2);
  return `<g class="ond">${onda(31, 36, 30, 2.6, "o0")}${onda(50, 34, 30, 2.6, "o1")}${onda(69, 36, 30, 2.6, "o2")}</g>
  <rect class="k2" x="12" y="45" width="76" height="3.6" rx="1.8"/><rect class="k2" x="12" y="80" width="76" height="3.6" rx="1.8"/>
  ${col.map((x, i) => `<rect class="b col" x="${x}" y="40" width="8.6" height="49" rx="4.3"/><rect class="cal c${i}" x="${x}" y="40" width="8.6" height="49" rx="4.3"/><path class="hl" d="M${x + 2.6} 45v12"/>`).join("")}
  <rect class="k2" x="5.5" y="78.2" width="7" height="7.2" rx="2"/><circle class="vlv" cx="9" cy="73.5" r="4.2"/>
  <rect class="k2" x="20" y="89" width="5" height="4" rx="1.4"/><rect class="k2" x="75" y="89" width="5" height="4" rx="1.4"/>`;
}
const FN = { split, termostato, radiatore };
/** svg del clima: kind (split | termostato | radiatore), k (off | cool | heat | dry | fan), rest (acceso ma fermo), cv (velocità),
    swing (0.8.15: le alette oscillano solo con l'oscillazione accesa; nelle anteprime sì) — la forza del getto (--fi) segue la ventola */
export function disegnoClima(kind, k, rest = false, cv = 1, swing = true) {
  const f = FN[kind] || split, fi = Math.min(1, Math.max(.12, 1.55 - cv)).toFixed(2);
  return `<svg class="cld1 c-${FN[kind] ? kind : "split"} m-${k}${rest ? " rest" : ""}${swing ? " swing" : ""}" style="--cv:${cv};--fi:${fi}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${f()}</svg>`;
}
/** oscilla? solo con swing_mode acceso (chi non ha l'oscillazione tiene le alette ferme) */
const oscilla = id => { const sw = attr(id, "swing_mode"); return sw != null && !/^(off|stop|fixed|none|spento|fisso)$/i.test(String(sw)); };

/* ---------- aspetto scelto ---------- */
const cfgDi = id => LAYOUT.climaAspetto?.[id] || {};
export const aspettoClima = c => ["plancia", "immagini", "icona"].includes(c.aspetto) ? c.aspetto : "plancia";
const disegnoDi = (c, id) => FN[c.disegno] ? c.disegno : tipoClima(id);
/** la tua immagine per quel momento; se manca (o il file non c'è) quella di «spento», poi la prima che c'è */
const immagineDi = (c, k) => { const I = c.img || {}; return [I[k], I.off, I.cool, I.heat, I.dry, I.fan].find(u => u && fileEsiste(u) !== "no") || ""; };
const ICO = { cool: "❄️", heat: "🔥", dry: "💧", fan: "🌀" };
/** il clima disegnato: cls (md, sm, xs, cl), opz { cfg (bozza), k (momento forzato) } */
export function vistaClima(id, cls = "", o = {}) {
  const c = o.cfg || cfgDi(id), st = momentoClima(id), k = o.k || st.k, rest = !o.k && st.rest, tipo = disegnoDi(c, id);
  let m = aspettoClima(c);
  if (m === "immagini" && !immagineDi(c, k)) m = "plancia";   // nessuna immagine: non lascio il vuoto
  const tt = esc(MOMENTI_CLIMA().find(x => x[0] === k)?.[1] || "");
  if (m === "immagini") return `<span class="apv1 cl1 ${cls}" title="${tt}"><img src="${esc(immagineDi(c, k))}" alt=""></span>`;
  if (m === "icona") return `<span class="apv1 ico2 cl1 ${cls}" title="${tt}"><span class="cli1 m-${k}">${k === "off" ? (tipo === "split" ? "❄️" : "🔥") : ICO[k]}</span></span>`;
  return `<span class="apv1 cl1 ${cls}" title="${tt}">${disegnoClima(tipo, k, rest, velocita(id), o.k ? true : oscilla(id))}</span>`;
}
/* nelle schede del clima il disegno apre la scheda grande dell'oggetto (oggetti.js), se è accesa su questo dispositivo */
VISTE.clima = id => tocca("clima:" + id, vistaClima(id, "cl"), nm(id), "cl1t");

/* ---------- ✏️ aspetto ---------- */
let bz = null, bid = null;
const nomeFile = k => "/local/" + t("clima", "ac") + "-" + { off: t("spento", "off"), cool: t("freddo", "cool"), heat: t("caldo", "heat"), dry: t("deumidifica", "dry"), fan: t("ventola", "fan") }[k] + ".gif";
function campo(k, n) {
  const v = bz.img?.[k] || "", c = fileEsiste(v);
  const nota = c === "ok" ? `<small class="ok">✓ ${t("trovata", "found")}</small>` : c === "no" ? `<small class="no">⚠️ ${t("Non trovo il file: controlla il nome e che sia in /config/www.", "File not found: check the name and that it's in /config/www.")}</small>`
    : c === "?" ? `<small>${t("controllo…", "checking…")}</small>` : `<small>${k === "off" ? t("Es. ", "E.g. ") + esc(nomeFile(k)) : t("Vuoto: uso quella di «Spento».", "Empty: I use the «Off» one.")}</small>`;
  return `<div class="apf1"><span class="apv1">${v && c !== "no" ? `<img src="${esc(v)}" alt="">` : ""}</span>
    <label class="fld1"><span>${n}</span><input type="text" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(v)}" placeholder="${esc(nomeFile(k))}" data-chg="clImg" data-k="${k}">${nota}</label></div>`;
}
/* anteprima dal vivo dei cinque momenti, con quello di adesso evidenziato */
function anteprima() {
  const st = momentoClima(bid);
  return `<div class="apv2 clv5">${MOMENTI_CLIMA().map(([k, n]) => `<div class="${k === st.k ? "now" : ""}">${vistaClima(bid, "md", { cfg: bz, k })}<span>${n}${k === st.k ? `<em>${st.rest ? t("a riposo", "idle") : t("adesso", "now")}</em>` : ""}</span></div>`).join("")}</div>`;
}
const esempio = kind => kind === "split" ? "cool" : "heat";
function foglio() {
  const id = bid, asp = aspettoClima(bz), auto = tipoClima(id), fm = attr(id, "fan_mode");
  const parti = {
    plancia: `<div class="fl1">${t("Disegno", "Drawing")}</div>
      <div class="apk1"><button class="${!FN[bz.disegno] ? "on" : ""}" data-act="clDis" data-v="auto"><span class="apv1">${disegnoClima(auto, esempio(auto))}</span>✨ ${t("Automatico", "Automatic")}</button>
        ${DISEGNI_CLIMA().map(([k, n]) => `<button class="${bz.disegno === k ? "on" : ""}" data-act="clDis" data-v="${k}"><span class="apv1">${disegnoClima(k, esempio(k))}</span>${esc(n)}</button>`).join("")}</div>
      <p class="small muted" style="line-height:1.45">${fm != null ? t("La velocità dell'animazione segue la ventola: adesso «", "The animation speed follows the fan: now «") + esc(fm) + "»." : t("Se il clima ha la velocità della ventola, l'animazione la segue.", "If the climate device has a fan speed, the animation follows it.")}</p>`,
    immagini: `<p class="small muted" style="margin-top:8px;line-height:1.45">${t("Un'immagine o una GIF per ogni momento. Mettile nella cartella /config/www di Home Assistant e scrivi /local/nome-del-file.", "One image or GIF for each moment. Put them in Home Assistant's /config/www folder and write /local/file-name.")}</p>
      ${MOMENTI_CLIMA().map(([k, n]) => campo(k, n)).join("")}`,
    icona: `<p class="small muted" style="margin-top:8px;line-height:1.45">${t("Le icone di sempre: ❄️ raffresca, 🔥 scalda, 💧 deumidifica, 🌀 ventila.", "The usual icons: ❄️ cooling, 🔥 heating, 💧 drying, 🌀 fan.")}</p>`,
  };
  return `<div class="sh-head"><div><h3>🎞️ ${esc(nm(id))}</h3><div class="small muted">${t("Aspetto nella pagina Clima, nella Home e nella mappa.", "Look on the Climate page, on Home and on the map.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="seg" style="flex-wrap:wrap;margin-top:6px">${[["plancia", "🎞️ " + t("Animazioni della plancia", "Dashboard animations")], ["immagini", "🖼️ " + t("Le mie immagini", "My images")], ["icona", "🙂 " + t("Icona", "Icon")]]
      .map(([k, n]) => `<button class="${asp === k ? "act" : ""}" data-act="clAspV" data-v="${k}">${n}</button>`).join("")}</div>
    ${anteprima()}
    ${parti[asp]}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="clSave">💾 ${t("Salva", "Save")}</button>
      ${LAYOUT.climaAspetto?.[id] ? `<button class="btn" data-act="clReset">↺ ${t("Come all'inizio", "Back to default")}</button>` : ""}</div>`;
}
/* immagini: l'anteprima segue quello che scrivi, il controllo del file parte quando ti fermi */
function immagineScritta(el, fine) {
  if (!bz) return;
  const k = el.dataset.k, v = indirizzoLocale(el.value), I = { ...(bz.img || {}) };
  if (v) I[k] = v; else delete I[k];
  bz.img = I;
  if (fine && el.value !== v) el.value = v;
  if (fine || v) fileEsiste(v);
  render();
}
CHG.clImg = el => immagineScritta(el, true);
let attesa = null;
document.addEventListener("input", e => { if (e.target.dataset?.chg !== "clImg") return; clearTimeout(attesa); const el = e.target; attesa = setTimeout(() => immagineScritta(el, false), 700); });
Object.assign(ACT, {
  clAsp: el => { if (!isAdmin()) return; bid = el.dataset.id; bz = JSON.parse(JSON.stringify(cfgDi(bid))); Object.values(bz.img || {}).forEach(u => fileEsiste(u, true)); openSheet(foglio); },
  clAspV: el => { bz.aspetto = el.dataset.v; render(); },
  clDis: el => { if (el.dataset.v === "auto") delete bz.disegno; else bz.disegno = el.dataset.v; render(); },
  clSave: () => {
    const id = bid, c = { ...bz }, I = Object.values(c.img || {}), manca = I.some(u => fileEsiste(u) === "no");
    if (!c.img || !I.length) delete c.img;
    if (aspettoClima(c) === "plancia") delete c.aspetto;
    closeSheet();
    cambia(l => { const A = { ...(l.climaAspetto || {}) }; if (Object.keys(c).length) A[id] = c; else delete A[id]; l.climaAspetto = A; })
      .then(() => toast(c.aspetto === "immagini" && !I.length ? "💾 " + t("Salvato: senza immagini uso l'animazione della plancia", "Saved: with no images I use the dashboard animation")
        : manca ? "💾 " + t("Salvato, ma un'immagine non si trova", "Saved, but an image can't be found") : "💾 " + nm(id), manca));
  },
  clReset: () => { const id = bid; closeSheet(); cambia(l => { const A = { ...(l.climaAspetto || {}) }; delete A[id]; l.climaAspetto = A; }, "↺ " + nm(id)); },
});
/** riga per il foglio ✏️ di un clima (edit.js): apre la scelta dell'aspetto */
export const rigaAspetto = id => {
  const asp = aspettoClima(cfgDi(id)), n = { plancia: t("Animazioni della plancia", "Dashboard animations"), immagini: t("Le mie immagini", "My images"), icona: t("Icona", "Icon") }[asp];
  return `<button class="li cla1" data-act="clAsp" data-id="${id}">${vistaClima(id, "sm")}<div class="tx"><b>🎞️ ${t("Aspetto", "Look")}</b><span>${n}</span></div><span class="st">›</span></button>`;
};
VISTE.climaRiga = rigaAspetto;
