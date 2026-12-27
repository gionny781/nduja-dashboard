/* 'Nduja Dashboard — 🧪 Casa 3D (parte 3): il pannello «🛋️ Mobili», uguale nella pianta 2D (✏️ Modifica → strumento Mobili) e nella casa in 3D (🛋️ Arreda).
   - Catalogo per categorie con le anteprime disegnate da noi (arreda.js → anteprima).
   - Un mobile si mette trascinandolo dal pannello sulla pianta o sul 3D (col mouse subito; col dito tenendolo premuto un attimo, così la pagina
     scorre ancora normalmente), oppure toccandolo: va al centro della vista e poi lo si sposta. Si appoggia da solo al muro vicino.
   - Scheda del mobile scelto: misure in cm, materiale, rotazione a scatti di 15°, collegamento a un dispositivo (TV ↔ media_player,
     lampada ↔ luce, lavatrice e simili ↔ elettrodomestico di 'Nduja), duplica, elimina. Ogni modifica è un passo di ↶ Annulla.
   Chi mostra il pannello (editor.js o vista3d.js) si registra in POSA (dove si può posare un mobile) e mette in A.ridisegna come ridisegnarlo. */
import { ACT, CHG, S, VISTE, LAYOUT, attr, t, esc, fnum, sGet, sSet, toast, isOn, ok, nm, deviceClass, inArea, areaOf, luciContate, menoMoto, W, val, unit } from "../core.js";
import { scegli } from "../edit.js";
import { D, piano, cfg, muta, nuovoId, annulla, CFG0 } from "./dati.js";
import { CATEGORIE, MAT, def, tipi, misure, doppiaLuce, luciDi, opzioni, COLORI_LIBERI, coloreLibero, alzabile } from "./catalogo.js";
import { mobiliDi, aggancia, controlla, anteprima, normAng, inPianta, stanzaIn, ingombro, cima } from "./arreda.js";
import { soffitto } from "./falde.js";
import * as G from "./geometria.js";

/** sel = id del mobile scelto; f = il piano del pannello; ridisegna = come ridisegnare chi mostra il pannello */
export const A = { sel: null, f: "_", cat: sGet("c3cat") || "soggiorno", ridisegna: null, mangia: 0 };
/** dove si può posare un mobile: { attivo(), tela(), punto(clientX, clientY) → [x, y] | null, centro() → [x, y], f(), sopra?(k | null, x, y) } */
export const POSA = new Set();
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const tocco = () => { try { return matchMedia("(pointer: coarse)").matches; } catch { return false; } };

/* ---------- sovrapposizioni (si rifanno solo quando cambia il disegno) ---------- */
let CC = { d: null, f: null, m: null };
export function conflitti(f) { if (CC.d !== D.dati || CC.f !== f || !CC.m) CC = { d: D.dati, f, m: tetto(f, controlla(piano(f), cfg())) }; return CC.m; }
/* nel sottotetto: i mobili che passano il soffitto inclinato (→ "tetto"); i mobili «sotto il tetto» hanno il retro più basso (h2) */
function tetto(f, M) {
  const sof = soffitto(f); if (!sof) return M;
  for (const m of mobiliDi(piano(f))) {
    const Dm = def(m.k); if (M.has(m.id) || Dm.piatto) continue;
    const x = misure(m), top = cima(m), K = ingombro(m, x, -.03);
    if (K.some((p, i) => (Dm.h2 ? x.q + (i < 2 ? x.h2 : x.h) : top) > sof.h(p) + .03)) M.set(m.id, "tetto");
  }
  return M;
}
/** le misure per far stare un mobile «sotto il tetto» sotto la falda: { h (davanti), h2 (dietro) } in metri, o null */
export function adattaTetto(m, f) {
  const Dm = def(m.k), sof = soffitto(f); if (!Dm?.h2 || !sof) return null;
  const x = misure(m), K = ingombro(m, x, -.02), hb = Math.min(sof.h(K[0]), sof.h(K[1])) - x.q - .02, hf = Math.min(sof.h(K[2]), sof.h(K[3])) - x.q - .02;
  const r = v => Math.round(Math.max(.2, Math.min(3, v)) * 100) / 100;
  return { h: r(Math.max(hb, hf)), h2: r(Math.min(hb, hf)) };
}

/* ---------- dispositivi collegati ---------- */
/** gli elettrodomestici di 'Nduja (pagina Elettrodomestici): [{ id, nome, on }] */
export const elettro = () => { try { return VISTE.elettroCasa3d?.() || []; } catch { return []; } };
export const elettroAcceso = id => !!id && !!elettro().find(x => x.id === id)?.on;
/** ☕ 0.8.29: acceso (spia, presa accesa o consumo) e in funzione (sopra la soglia della pagina Elettrodomestici: per la macchinetta, il caffè che scende) */
export const elettroStato = id => { const a = id ? elettro().find(x => x.id === id) : null; return { acceso: !!(a && (a.acceso ?? a.on)), eroga: !!a?.on }; };
/** il dispositivo collegato è acceso? (per la pianta 2D) */
export function acceso(m) {
  const Dm = def(m.k), e = m.ent; if (!Dm?.lega || (!e && !m.ent2 && !m.ent3)) return false;
  if (Dm.lega === "elettro2") return elettroAcceso(e) || elettroAcceso(m.ent2);
  if (Dm.lega === "irrig") return irrAttiva(e);
  if (Dm.lega === "allaga") return bagnato(e);
  /* 📺 0.8.39: la TV coi LED dietro: basta la TV o i LED */
  if (Dm.ledTv && m.ent2 && misure(m).led === "si" && S[m.ent2] && ok(m.ent2) && isOn(m.ent2)) return true;
  if (Dm.lega === "elettro") return Dm.caffe ? elettroStato(e).acceso : elettroAcceso(e);
  if (Dm.lega === "caldo") return scalda(e);
  if (Dm.lega === "clima") return !!climaModo(e) || (!!Dm.esterna && !!climaModo(m.ent2));   // 0.8.39: l'unità esterna di un multi-split, con uno dei due
  if (Dm.lega === "robot") return robotPulisce(e);
  if (Dm.lega === "vmc") return vmcAccesa(e) != null;
  if (Dm.lega === "tenda") return !!S[e] && ["open", "opening"].includes(S[e].state);
  if (Dm.lega === "fv") return (fvW(e) || 0) > 20;
  if (Dm.lega === "batteria") return Math.abs(batW(e) || 0) > 20;
  if (Dm.lega === "wallbox") return wbStato(e).k === "carica";
  if (doppiaLuce(Dm) && m.ent2 && S[m.ent2] && ok(m.ent2) && isOn(m.ent2)) return true;   // 0.8.29.1: basta la seconda luce
  if (luciDi(Dm) > 2 && m.ent3 && S[m.ent3] && ok(m.ent3) && isOn(m.ent3)) return true;   // 0.8.39: o la terza
  return !!S[e] && ok(e) && (Dm.lega === "media" ? !["off", "standby", "unavailable", "unknown"].includes(S[e].state) : isOn(e));
}
/** 🌬️ 0.8.49: la VMC accesa? null = spenta, altrimenti la velocità 0…1 (la percentuale del ventilatore, o 0,5) */
export function vmcAccesa(e) {
  if (!e || !S[e] || !ok(e)) return null;
  if (e.startsWith("climate.")) { if (S[e].state === "off") return null; } else if (!isOn(e)) return null;
  const pc = +attr(e, "percentage"); return Number.isFinite(pc) && pc > 0 ? cl(pc / 100, .15, 1) : .5;
}
/** 🏡 0.8.49 (#54): quanto sono aperte le lamelle della pergola (0 chiuse … 1 aperte): dall'inclinazione vera se c'è, altrimenti dalla posizione; senza cover come scelto */
export function lamelleAperte(m) {
  const e = m.lamelle, x = e && S[e] && ok(e) ? S[e] : null;
  if (x) { for (const k of ["current_tilt_position", "current_position"]) { const p = +x.attributes?.[k]; if (x.attributes?.[k] != null && Number.isFinite(p)) return cl(p / 100, 0, 1); }
    return ["open", "opening"].includes(x.state) ? 1 : 0; }
  return m.lam === "aperte" ? 1 : m.lam === "meta" ? .5 : 0;
}
/** 🔥 0.8.49 (#54): il termostato del riscaldamento a pavimento di una stanza (stanza.risc = "auto" o l'entità scelta): quello scelto, altrimenti il clima della sua area */
export function termostatoStanza(st) {
  if (!st?.risc) return null;
  if (typeof st.risc === "string" && st.risc.includes(".") && S[st.risc]) return st.risc;
  const L = st.area ? inArea(st.area, "climate") : []; return L.find(id => !/split|condiz|\bac\b|deumid|dehumid/i.test(id + " " + nm(id))) || L[0] || null;
}
/** un termostato, una valvola o una presa sta scaldando? (per i termosifoni: climate con hvac_action «heating», o acceso) */
export function scalda(e) {
  if (!e || !S[e] || !ok(e)) return false;
  if (e.startsWith("climate.")) { const a = attr(e, "hvac_action"); return a ? a === "heating" || a === "preheating" : S[e].state === "heat"; }
  return isOn(e);
}
/** il robot aspirapolvere sta pulendo (o tornando alla base)? */
/* ⚡ 0.8.29.3: energia. Le potenze come la pagina Energia (VISTE.energiaCasa3d = letture(): batteria + = scarica, già col segno scelto in ⚙️) */
const energia = () => { try { return VISTE.energiaCasa3d?.() || null; } catch { return null; } };
/** i W prodotti dal fotovoltaico collegato (se è il sensore della pagina Energia, con le altre stringhe dello stesso inverter) */
export function fvW(e) { if (!e || !S[e] || !ok(e)) return null; const L = energia(); if (L?.s?.pv === e && L.pv != null) return L.pv; const w = W(e); return w == null ? null : Math.max(0, w); }
/** i W della batteria collegata: + scarica, − carica (col «segno invertito» della pagina Energia se è il suo sensore) */
export function batW(e) { if (!e || !S[e] || !ok(e)) return null; const w = W(e); if (w == null) return null; return LAYOUT.energy?.batInv && energia()?.s?.battery === e ? -w : w; }
/** la carica in % della batteria (m.ent2) */
export const batSoc = e => { if (!e || !S[e] || !ok(e)) return null; const v = val(e); return v == null ? null : cl(v, 0, 100); };
/** lo stato della wallbox collegata: { k: pronta | carica | attesa | errore | spenta, w } (wallbox.js sa leggere le colonnine di tante integrazioni) */
export function wbStato(e) {
  if (!e || !S[e]) return { k: "spenta", w: null };
  if (!ok(e)) return { k: "spenta", w: null };
  const s = VISTE.wallboxStato3d?.(e), k0 = s ? s.k : e.startsWith("switch.") || e.startsWith("input_boolean.") ? (isOn(e) ? "libera" : "spenta")
    : e.startsWith("binary_sensor.") ? (isOn(e) ? "carica" : "libera") : VISTE.wallboxClassifica ? VISTE.wallboxClassifica(S[e].state) : "?";
  const w = s?.w ?? (/^(m|k)?w$/i.test(unit(e)) ? W(e) : null);
  const k = k0 === "carica" ? "carica" : k0 === "collegata" || k0 === "pausa" ? "attesa" : k0 === "errore" ? "errore" : k0 === "libera" || k0 === "finita" ? "pronta" : "spenta";
  return { k, w };
}
/** lo stato dell'inverter dal sensore di stato (m.ent2): ok | attesa | errore | null (non so) */
export function invStato(e) {
  if (!e || !S[e]) return null; if (!ok(e)) return "errore";
  const s = String(S[e].state).toLowerCase();
  if (e.startsWith("binary_sensor.")) return deviceClass(e) === "problem" ? (isOn(e) ? "errore" : "ok") : isOn(e) ? "ok" : "attesa";
  if (/fault|error|errore|guast|alarm|allarm|fail|off.?grid/.test(s)) return "errore";
  if (/wait|attesa|standby|idle|sleep|check|init|start|night|notte|off|stop/.test(s)) return "attesa";
  if (/normal|run|on.?grid|ok|produc|generat|mppt|working|grid|on$/.test(s)) return "ok";
  return null;
}
export const robotPulisce = e => !!e && !!S[e] && ok(e) && ["cleaning", "returning"].includes(S[e].state);
/* 💧 0.8.39 (#45): l'irrigazione. Le zone sono quelle della pagina Irrigazione (VISTE.irrZone); «in funzione» lo dice lei (VISTE.irrAttiva: capisce anche
   OpenSprinkler e Hydrawise). Senza la pagina, un interruttore o una valvola accesi o aperti. */
export const irrZone = () => { try { return VISTE.irrZone?.() || []; } catch { return []; } };
export function irrAttiva(e) {
  if (!e || !S[e] || !ok(e)) return false;
  try { if (VISTE.irrAttiva && irrZone().includes(e)) return !!VISTE.irrAttiva(e); } catch {}
  return ["on", "open", "opening"].includes(S[e].state);
}
const irrGoccia = id => { try { return !!VISTE.irrGoccia?.(id); } catch { return false; } };
/** il sensore di allagamento del pozzetto è bagnato? */
export const bagnato = e => !!e && !!S[e] && ok(e) && isOn(e);
/** cosa sta facendo un clima: "freddo" | "caldo" | "aria" | null (spento o fermo) — per il condizionatore */
export function climaModo(e) {
  if (!e || !S[e] || !ok(e) || S[e].state === "off") return null;
  const a = attr(e, "hvac_action"), st = S[e].state;
  if (a) return a === "cooling" || a === "drying" ? "freddo" : a === "heating" || a === "preheating" ? "caldo" : a === "fan" ? "aria" : null;
  return st === "cool" || st === "dry" ? "freddo" : st === "heat" ? "caldo" : st === "fan_only" ? "aria" : st === "heat_cool" || st === "auto" ? "aria" : null;
}
/* 🌬️ il getto d'aria dello split (0.8.28, #43): { k: freddo | caldo | aria, vel: 0…1 dalla ventola, swing: { v, o } } o null se non soffia.
   Deumidifica e sola ventola = aria (bianco); «idle» (temperatura raggiunta) = niente getto. */
const VENTOLA = [[/turbo|max|power|boost|super|^5$/i, 1], [/high|alta|strong|forte|^4$/i, .8], [/med|mid|^2$|^3$/i, .55], [/low|bass|quiet|silen|night|sleep|min|^1$/i, .25]];
export function flussoClima(e) {
  if (!e || !S[e] || !ok(e) || S[e].state === "off") return null;
  const a = attr(e, "hvac_action"), st = S[e].state;
  const k = a ? (a === "cooling" ? "freddo" : a === "heating" || a === "preheating" ? "caldo" : a === "drying" || a === "fan" ? "aria" : null)
    : st === "cool" ? "freddo" : st === "heat" ? "caldo" : ["dry", "fan_only", "heat_cool", "auto"].includes(st) ? "aria" : null;
  if (!k) return null;
  const fm = String(attr(e, "fan_mode") ?? "").trim(), pc = parseFloat(fm);
  let vel = .55;
  if (/%$/.test(fm) && Number.isFinite(pc)) vel = cl(pc / 100, .15, 1);
  else if (fm && !/auto/i.test(fm)) for (const [re, v] of VENTOLA) if (re.test(fm)) { vel = v; break; }
  const no = v => !v || /^(off|stop|fixed|none|spento|0|false)$/i.test(v), sv = String(attr(e, "swing_mode") ?? "").toLowerCase(), sh = String(attr(e, "swing_horizontal_mode") ?? "").toLowerCase();
  return { k, vel, swing: { v: !no(sv) && !/horizontal|orizz/.test(sv), o: /horizontal|orizz|both|3d|all|entramb/.test(sv) || !no(sh) } };
}
const usati = (P, tranne) => new Set(mobiliDi(P).filter(m => m.id !== tranne).flatMap(m => [m.ent, m.ent2, m.ent3]).filter(Boolean));
/** il dispositivo da proporre per un mobile appena messo (nella sua stanza), o null; due = per la seconda macchina (elettro2: l'asciugatrice) */
export function proposta(m, P, due = false) {
  const Dm = def(m.k); if (!Dm?.lega) return null;
  const U = usati(P, m.id), re = due ? Dm.tipo2 : Dm.tipo;
  /* 0.8.29: il ventilatore del ventilatore con luce (m.ent2): quello della stanza non ancora collegato */
  if (due && Dm.ventola) { const ar = stanzaIn(P, [m.x, m.y])?.area, L = (ar ? inArea(ar, "fan") : []).filter(id => !U.has(id)); return L[0] || null; }
  if (Dm.lega === "elettro2" && !due && m.ent2) U.add(m.ent2);
  if (Dm.lega === "elettro2" && due && m.ent) U.add(m.ent);
  /* ⚡ 0.8.29.3: i sensori della pagina Energia (produzione; potenza e carica della batteria); per la wallbox quella libera, se ce n'è una sola */
  if (Dm.lega === "fv") { const L = energia()?.s; return due ? (Dm.inv ? statoInverter(U) : null) : L?.pv && S[L.pv] ? L.pv : null; }
  if (Dm.lega === "batteria") { const L = energia()?.s; const id = due ? L?.soc : L?.battery; return id && S[id] ? id : null; }
  if (Dm.lega === "wallbox") { if (due) return null; const L = (VISTE.wallboxCasa3d?.() || []).filter(x => !U.has(x.id)); return L.length === 1 ? L[0].id : null; }
  if (Dm.lega === "elettro" || Dm.lega === "elettro2") return re ? elettro().find(x => !U.has(x.id) && re.test(x.id + " " + x.nome))?.id || null : null;
  if (due) return null;
  /* ❄️ 0.8.39: l'unità esterna: il clima già collegato a uno split della casa (anche se è già usato: è lo stesso impianto) */
  if (Dm.lega === "clima" && Dm.esterna) { const fuori = new Set(mobiliDi(P).filter(o => o.id !== m.id && def(o.k)?.esterna).map(o => o.ent)), sp = mobiliDi(P).filter(o => o.k === "condizionatore" && o.ent && S[o.ent]).map(o => o.ent);
    return sp.find(id => !fuori.has(id)) || sp[0] || null; }
  /* 💧 0.8.39: la zona dell'irrigazione nell'area dove sta l'oggetto, con l'aspetto giusto (irrigatore o goccia); più irrigatori possono avere la stessa zona */
  if (Dm.lega === "irrig") {
    if (Dm.irr === "doccia") return Object.keys(S).find(id => /^(switch|valve)\./.test(id) && !U.has(id) && /docc|shower/i.test(id + " " + nm(id))) || null;
    const Z = irrZone(); if (!Z.length) return null;
    const ar = stanzaIn(P, [m.x, m.y])?.area, qui = ar ? Z.filter(id => areaOf(id) === ar) : [], vuole = Dm.irr === "goccia", L = [...qui, ...Z.filter(id => !qui.includes(id))];
    return L.find(id => irrGoccia(id) === vuole && (qui.includes(id) || Z.length === 1)) || qui[0] || (Z.length === 1 ? Z[0] : null);
  }
  /* 🟩 0.8.39: il pozzetto: un sensore di allagamento col nome giusto (pozzetto, valvole…), mai quello della cucina */
  if (Dm.lega === "allaga") return Object.keys(S).find(id => id.startsWith("binary_sensor.") && deviceClass(id) === "moisture" && !U.has(id) && /pozzett|valv|elettrov|irrig|sprink/i.test(id + " " + nm(id))) || null;
  /* il robot: quello della stanza, altrimenti il primo robot della casa (di solito non hanno un'area) */
  if (Dm.lega === "robot") { const ar = stanzaIn(P, [m.x, m.y])?.area, L = ar ? inArea(ar, "vacuum").filter(id => !U.has(id)) : []; return L[0] || Object.keys(S).find(id => id.startsWith("vacuum.") && !U.has(id)) || null; }
  /* le tende: una tenda motorizzata (cover «awning», «shade» o col nome) non ancora collegata */
  if (Dm.lega === "tenda") return Object.keys(S).find(id => id.startsWith("cover.") && !U.has(id) && (["awning", "shade"].includes(S[id].attributes?.device_class) || /tend|awning|parasol/i.test(id + " " + nm(id)))) || null;
  /* 🔊 0.8.49 (#54): l'impianto audio: l'amplificatore (Yamaha MusicCast, Denon…), il giradischi anche alla zona 2; le casse quello dell'amplificatore già messo */
  if (Dm.audio) return propostaAudio(m, P, Dm);
  if (Dm.lega === "vmc" && !stanzaIn(P, [m.x, m.y])?.area) return Object.keys(S).find(id => /^(fan|switch|climate|input_boolean)\./.test(id) && !U.has(id) && VMC.test(id + " " + nm(id))) || null;
  const area = stanzaIn(P, [m.x, m.y])?.area; if (!area) return null;
  /* termosifoni: il termostato (o la valvola) della stanza, anche se è già collegato a un altro termosifone */
  if (Dm.lega === "caldo") return inArea(area, "climate").find(id => /valv|trv|termosif|radiat|testina/i.test(id + " " + nm(id))) || inArea(area, "climate")[0] || null;
  if (Dm.lega === "clima") { const L = inArea(area, "climate").filter(id => !U.has(id) && !/valv|trv|termosif|radiat|testina|termostat/i.test(id + " " + nm(id))); return L.find(id => /split|clima|condiz|\bac\b|aria|daikin|mitsub|lg|samsung|haier|hisense|midea|gree|fujitsu|panasonic|toshiba/i.test(id + " " + nm(id))) || L[0] || null; }
  if (Dm.lega === "vmc") { const L = [...inArea(area, "fan"), ...Object.keys(S).filter(id => /^(fan|switch|climate|input_boolean)\./.test(id))]; return L.find(id => !U.has(id) && VMC.test(id + " " + nm(id))) || null; }
  if (Dm.lega === "media") { const L = inArea(area, "media_player").filter(id => !U.has(id)); return L.find(id => deviceClass(id) === "tv") || L.find(id => /\btv\b|televis/i.test(id + " " + nm(id))) || null; }
  const L = luciContate(area).filter(id => id.startsWith("light.") && !U.has(id)), ha = re => L.find(id => re.test(id + " " + nm(id)));
  /* 0.8.20.9: ogni tipo di luce cerca la sua (il lampadario anche la prima luce della stanza: di solito è quella del soffitto) */
  /* 0.8.29: le luci nuove */
  if (["lampadario_bracci", "lampadario_cristallo", "plafoniera_quadrata", "plafoniera_anello", "ventilatore_luce", "sospensione_multipla"].includes(m.k)) return ha(/lampadar|soffitt|ceiling|plafon|sospens|pendant|centrale|main|ventil|fan/i) || (m.k.startsWith("lampadario") || m.k.startsWith("plafoniera") ? L[0] || null : null);
  if (["faretto_incasso", "binario_orientabili", "controsoffitto"].includes(m.k)) return ha(/faret|spot|incass|neon|controsoff|veletta|binari|track/i) || null;
  if (["profilo_led", "led_sottopensile"].includes(m.k)) return ha(/\bled\b|strip|striscia|profil|sottopensil|pensil|gola/i) || null;
  if (["applique_su_giu", "lampada_muro_braccio", "applique_esterno", "proiettore_led"].includes(m.k)) return ha(/applique|parete|wall|esterno|outdoor|proiett|flood/i) || null;
  if (["segnapasso_parete", "segnapasso_terra"].includes(m.k)) return ha(/segnapass|step|scal|gradin|marcapass/i) || null;
  if (["lampione", "paletto", "faretto_terra", "lampada_solare"].includes(m.k)) return ha(/lampion|vialett|giardin|garden|palo|paletto|post|bollard|faret|spot|solar/i) || null;
  if (["catenaria", "lucine_siepe", "lucine_albero"].includes(m.k)) return ha(/lucin|string|fairy|catenar|festone|natal|xmas|siepe|albero/i) || null;
  if (["luce_notturna", "giostrina"].includes(m.k)) return ha(/nott|night|bimb|camerett|kids|baby/i) || null;
  if (m.k === "lampadina_nuda") return ha(/lampadin|bulb|cantin|garage|soffitta|sottotett/i) || L[0] || null;
  if (["lampadario", "plafoniera", "sospensione", "faretti"].includes(m.k)) return ha(/lampadar|soffitt|ceiling|plafon|sospens|pendant|faret|spot|centrale|main/i) || (m.k === "lampadario" || m.k === "plafoniera" ? L[0] || null : null);
  if (m.k === "striscia_led") return ha(/\bled\b|strip|striscia/i) || null;
  if (m.k === "applique") return ha(/applique|parete|wall/i) || null;
  if (m.k === "consolle_trucco") return ha(/trucco|specchi|vanity|mirror/i) || null;
  return ha(/lampad|lamp\b|piantan|abat|floor|lettura|reading/i) || null;
}

const VMC = /\bvmc\b|ventilaz|recuperat|ricambio.?aria|mvhr|\berv\b|\bhrv\b|aspiraz|zehnder|vortice|aldes|helty|aerauliqa/i;
const AMP = /ampli|receiver|\bavr\b|musiccast|yamaha|denon|marantz|onkyo|pioneer|\bnad\b|hi.?fi|stereo/i;
function propostaAudio(m, P, Dm) {
  const ar = stanzaIn(P, [m.x, m.y])?.area, noTv = L => L.filter(id => deviceClass(id) !== "tv" && !/\btv\b|televis/i.test(id + " " + nm(id)));
  const qui = noTv(ar ? inArea(ar, "media_player") : []), tutti = noTv(Object.keys(S).filter(id => id.startsWith("media_player."))), cerca = re => [...qui, ...tutti].find(id => re.test(id + " " + nm(id)));
  const amp = mobiliDi(P).find(o => o.id !== m.id && def(o.k)?.audio === "ampli" && o.ent && S[o.ent])?.ent;
  if (Dm.audio === "giradischi") return cerca(/zone.?2|zona.?2|giradisch|phono|turntable|vinil/i) || amp || cerca(AMP) || null;
  return amp || cerca(AMP) || (Dm.audio === "cassa" ? null : qui[0]) || null;
}
/** il sensore di stato dell'inverter: uno solo, senza unità, col nome da inverter e da stato */
function statoInverter(U) {
  const L = Object.keys(S).filter(id => /^(sensor|binary_sensor)\./.test(id) && !U.has(id) && !unit(id) && /inverter/i.test(id + " " + nm(id)) && /stat|state|mode|modalit|run|work|fault|guast|error/i.test(id + " " + nm(id)));
  return L.length === 1 ? L[0] : null;
}

/* ================= il pannello ================= */
export function pannello(f) {
  A.f = f;
  const P = piano(f), L = mobiliDi(P), m = A.sel ? L.find(x => x.id === A.sel) : null;
  if (A.sel && !m) A.sel = null;
  return m ? ispettore(m, P) : catalogo(L);
}
function catalogo(L) {
  const cat = CATEGORIE().some(c => c[0] === A.cat) ? A.cat : "soggiorno", C = conflitti(A.f);
  return `<div class="c3h">🛋️ ${t("Mobili", "Furniture")}</div>
    <div class="c3cats" role="group" aria-label="${t("Categorie", "Categories")}">${CATEGORIE().map(([k, i, n]) => `<button class="${k === cat ? "act" : ""}" data-act="c3mobCat" data-v="${k}" aria-pressed="${k === cat}"><span aria-hidden="true">${i}</span> ${esc(n)}</button>`).join("")}</div>
    <div class="c3mobs">${tipi().filter(k => def(k).cat === cat).map(k => { const Dm = def(k);
      return `<button class="c3mobt" data-act="c3mobTocca" data-c3mob="${k}" title="${esc(Dm.n)}"><span class="pv">${anteprima(k)}</span><b>${esc(Dm.n)}</b><small>${Dm.w} × ${Dm.d} cm</small></button>`; }).join("")}</div>
    <p class="small muted">${tocco() ? t("Tocca un mobile per metterlo al centro della vista, oppure tienilo premuto e trascinalo dove vuoi.", "Tap a piece to put it in the middle of the view, or press and hold it and drag it where you want.")
      : t("Trascina un mobile sulla casa, oppure cliccalo: lo metto al centro della vista.", "Drag a piece onto the home, or click it: I'll put it in the middle of the view.")} ${t("Vicino a un muro si appoggia da solo.", "Near a wall it leans against it by itself.")}</p>
    ${L.length ? `<div class="c3num"><b>${L.length}</b><span>${L.length === 1 ? t("mobile in questo piano", "piece on this floor") : t("mobili in questo piano", "pieces on this floor")}</span></div>` : ""}
    ${C.size ? `<p class="small c3warn">⚠️ ${C.size === 1 ? t("Un mobile si sovrappone a un altro o entra in un muro (bordo rosso): toccalo per sistemarlo.", "One piece overlaps another or goes into a wall (red outline): tap it to fix it.")
      : t(`${C.size} mobili si sovrappongono o entrano in un muro (bordo rosso): toccali per sistemarli.`, `${C.size} pieces overlap or go into a wall (red outline): tap them to fix them.`)}</p>` : ""}`;
}
function ispettore(m, P) {
  const Dm = def(m.k), x = misure(m), C = conflitti(A.f), cz = C.get(m.id), altro = cz && cz !== "muro" ? mobiliDi(P).find(o => o.id === cz) : null;
  const riga = (k, v, n) => `<div class="c3nr"><span>${n}</span><button data-act="c3mobPiu" data-k="${k}" data-d="-0.05" aria-label="${esc(n)} −5 cm">−</button><input inputmode="decimal" data-chg="c3mobNum" data-k="${k}" value="${fnum(v * 100, 0)}" aria-label="${esc(n)} (cm)"><small>cm</small><button data-act="c3mobPiu" data-k="${k}" data-d="0.05" aria-label="${esc(n)} +5 cm">＋</button></div>`;
  const cambiate = ["w", "d", "h", "q", "h2"].some(k => m[k] != null);
  return `<div class="c3h"><span class="c3mobi" aria-hidden="true">${anteprima(m.k, x.mat)}</span>${esc(Dm.n)}<button class="x" data-act="c3mobDesel" aria-label="${t("Chiudi", "Close")}">×</button></div>
    ${cz ? `<p class="small c3warn">⚠️ ${cz === "tetto" ? t("Passa il soffitto inclinato: abbassalo o spostalo verso il centro.", "It goes through the sloping ceiling: lower it or move it towards the middle.") : cz === "muro" ? t("Entra in un muro: spostalo o rimpiccioliscilo.", "It goes into a wall: move it or make it smaller.") : t(`Si sovrappone a «${esc(def(altro?.k)?.n || "")}».`, `It overlaps «${esc(def(altro?.k)?.n || "")}».`)}</p>` : ""}
    <div class="c3lbl">${t("Misure", "Size")}</div>
    ${x.vc ? `${riga("d", x.lar, t("Larghezza del vialetto", "Path width"))}${riga("h", x.h, t("Altezza", "Height"))}<p class="small muted">${t("Riquadro", "Footprint")} ${fnum(x.w * 100, 0)} × ${fnum(x.d * 100, 0)} cm · ${t("la curva si sceglie qui sotto", "the curve is chosen below")}</p>` : Dm.dimOpz && !Dm.vialetto ? `<p class="small muted">${fnum(x.w * 100, 0)} × ${fnum(x.d * 100, 0)} × ${fnum(x.h * 100, 0)} cm · ${t("le misure vengono dalle scelte qui sotto", "the size comes from the choices below")}</p>` : `${riga("w", x.w, Dm.tondo ? t("Diametro", "Diameter") : Dm.siepe ? t("Lunghezza", "Length") : t("Larghezza", "Width"))}${Dm.tondo ? "" : riga("d", x.d, Dm.siepe ? t("Spessore", "Thickness") : t("Profondità", "Depth"))}${riga("h", x.h, t("Altezza", "Height"))}${Dm.sospeso || x.sosp || alzabile(Dm) ? riga("q", x.q, t("Da terra", "From the floor")) : ""}${Dm.h2 ? riga("h2", x.h2, t("Altezza dietro", "Height at the back")) : ""}`}
    ${alzabile(Dm) && x.q > 0 ? `<p class="small muted">⬆️ ${t(`Alzato di ${fnum(x.q * 100, 0)} cm: per esempio un mobile appeso al muro. 0 = appoggiato a terra.`, `Raised by ${fnum(x.q * 100, 0)} cm: for example a unit hung on the wall. 0 = standing on the floor.`)}</p>` : ""}
    ${Dm.h2 && soffitto(A.f) ? `<button class="btn sm c3mobr" data-act="c3mobAdatta">📐 ${t("Adatta al tetto", "Fit under the roof")}</button>` : ""}
    ${cambiate ? `<button class="btn sm c3mobr" data-act="c3mobRimetti">↺ ${t("Misure di partenza", "Default size")} (${Dm.w} × ${Dm.d} × ${Dm.h} cm)</button>` : ""}
    ${Dm.mats ? `<div class="c3lbl">${t("Materiale", "Material")}</div><div class="c3mats">${Dm.mats.map(k => `<button class="${x.mat === k ? "act" : ""}" data-act="c3mobMat" data-v="${k}" aria-pressed="${x.mat === k}"><i class="c3sw m-${k}"></i><span>${esc(MAT()[k][0])}</span></button>`).join("")}${coloreLibero(x.mat) ? `<button class="act" data-act="c3mobMat" data-v="${esc(x.mat)}" aria-pressed="true"><i class="c3sw" style="background:${esc(x.mat)}"></i><span>${t("Il tuo colore", "Your colour")}</span></button>` : ""}</div>
    ${altroColore(x.mat)}` : ""}
    ${(Dm.opz?.() || []).filter(o => !o[4]?.se || o[4].se(m)).map(([k, n, V]) => `<div class="c3lbl">${esc(n)}</div><div class="seg c3seg2">${V.map(([v, nv]) => `<button class="${x[k] === v ? "act" : ""}" data-act="c3mobOpz" data-k="${k}" data-v="${esc(v)}" aria-pressed="${x[k] === v}">${esc(nv)}</button>`).join("")}</div>`).join("")}
    ${Dm.bordo ? `<button class="btn sm c3mobr" data-act="c3mobSiepeBordo">💧 ${t("Lungo tutto il bordo della zona", "Along the whole edge of the area")}</button>
      <p class="small muted">${t("Il tubo segue i lati della zona in cui sta (giardino, aiuola…), tranne quelli contro la casa, e tiene la zona collegata; ogni lato è un pezzo che puoi spostare, accorciare o togliere. Per una linea spezzata: ⧉ Duplica e gira i pezzi.", "The line follows the sides of the area it's in (garden, bed…), except those against the house, and keeps its linked zone; each side is a piece you can move, shorten or remove. For a broken line: ⧉ Duplicate and turn the pieces.")}</p>` : ""}
    ${Dm.siepe ? `<button class="btn sm c3mobr" data-act="c3mobSiepeBordo">🌳 ${t("Lungo tutto il bordo della zona", "Along the whole edge of the area")}</button>
      <p class="small muted">${t("La siepe segue i lati della zona in cui sta (giardino, terrazzo…), tranne quelli contro la casa; ogni lato è un pezzo che puoi spostare, accorciare o togliere (per il cancello). Per una linea spezzata: ⧉ Duplica e gira i pezzi.", "The hedge follows the sides of the area it's in (garden, terrace…), except those against the house; each side is a piece you can move, shorten or remove (for the gate). For a broken line: ⧉ Duplicate and turn the pieces.")}</p>` : ""}
    ${Dm.lega === "tenda" && !(m.ent && S[m.ent]) ? `<div class="c3lbl">${t("Tenda", "Awning")}</div><div class="seg c3seg2">${[["aperta", t("Aperta", "Open")], ["chiusa", t("Chiusa", "Closed")]].map(([v, nv]) => `<button class="${(m.ap || "aperta") === v ? "act" : ""}" data-act="c3mobAp" data-v="${v}">${nv}</button>`).join("")}</div>` : ""}
    <div class="c3lbl">${t("Rotazione", "Rotation")}</div>
    <div class="c3rot"><button class="btn sm" data-act="c3mobGira" data-v="-15" aria-label="${t("Gira a sinistra di 15°", "Turn left 15°")}">⟲ 15°</button><b>${Math.round(normAng(+m.a || 0))}°</b><button class="btn sm" data-act="c3mobGira" data-v="15" aria-label="${t("Gira a destra di 15°", "Turn right 15°")}">⟳ 15°</button><button class="btn sm" data-act="c3mobGira" data-v="90" aria-label="${t("Gira di 90°", "Turn 90°")}">↻ 90°</button></div>
    ${Dm.asimm ? `<button class="btn sm c3mobsx ${m.sx ? "act" : ""}" data-act="c3mobSpecchia" aria-pressed="${!!m.sx}">⇆ ${m.sx ? t("Specchiato (penisola, lato aperto… dall'altra parte)", "Mirrored (chaise, open side… on the other side)") : t("Specchia: dall'altra parte", "Mirror: the other way round")}</button>` : ""}
    ${legame(m, Dm, P)}
    <div class="row c3rw"><button class="btn sm" data-act="c3mobDup">⧉ ${t("Duplica", "Duplicate")}</button><button class="btn sm bad" data-act="c3mobDel">🗑 ${t("Elimina", "Delete")}</button></div>
    <p class="small muted">${t("Trascinalo per spostarlo; la maniglia ↻ davanti lo gira a scatti di 15°. Vicino a un muro ci si appoggia da solo.", "Drag it to move it; the ↻ handle in front turns it in 15° steps. Near a wall it leans against it by itself.")}</p>
    <button class="btn sm" data-act="c3mobDesel">＋ ${t("Altri mobili", "More furniture")}</button>`;
}
/** 🎨 0.8.39 (#45): un colore qualsiasi per i mobili con la scelta del materiale: otto proposti e il selettore del sistema */
function altroColore(mat) {
  const lib = coloreLibero(mat);
  return `<details class="c3altro"${lib ? " open" : ""}><summary>🎨 ${t("Altro colore…", "Other colour…")}</summary>
    <div class="c3mats">${COLORI_LIBERI().map(([v, n]) => `<button class="${mat === v ? "act" : ""}" data-act="c3mobMat" data-v="${v}" aria-pressed="${mat === v}"><i class="c3sw" style="background:${v}"></i><span>${esc(n)}</span></button>`).join("")}</div>
    <label class="c3col"><input type="color" data-chg="c3mobCol" value="${lib ? esc(mat) : "#a9c98f"}" aria-label="${t("Scegli qualsiasi colore", "Pick any colour")}"><span>${t("Scegli qualsiasi colore", "Pick any colour")}</span></label></details>`;
}
CHG.c3mobCol = el => { const v = String(el.value || "").toLowerCase(); if (!coloreLibero(v)) return; mod(m => { if (m.mat === v) return false; m.mat = v; }); };
/** 💧 0.8.39: la zona dell'irrigazione da collegare (le zone della pagina Irrigazione, o un interruttore o una valvola qualsiasi) */
function legameIrr(m, Dm, P) {
  const Z = irrZone(), cur = m.ent && S[m.ent] ? m.ent : null, pr = !cur ? proposta(m, P) : null, doccia = Dm.irr === "doccia";
  const tit = doccia ? "🚿 " + t("Acqua della doccia (facoltativo)", "Shower water (optional)") : "💧 " + t("Zona dell'irrigazione", "Irrigation zone");
  const chip = Z.length && !doccia ? `<div class="c3chips">${Z.map(id => `<button class="${id === cur ? "pro" : ""}" data-act="c3mobProp" data-id="${esc(id)}" aria-pressed="${id === cur}">${id === pr ? "✨ " : ""}${esc(nm(id))}${irrAttiva(id) ? " · " + t("bagna", "watering") : ""}</button>`).join("")}${cur ? `<button data-act="c3mobElettro" data-id="">✕ ${t("Nessuna", "None")}</button>` : ""}</div>` : "";
  const altro = `<button class="btn sm c3sens" data-act="c3mobLega">${cur && (doccia || !Z.includes(cur)) ? `${irrAttiva(cur) ? "🟢" : "⚪"} ${esc(nm(cur))}` : "＋ " + (Z.length && !doccia ? t("Altro interruttore o valvola…", "Another switch or valve…") : t("Collega (facoltativo)", "Link (optional)"))}</button>${pr && (doccia || !Z.length) ? `<button class="btn sm c3pro" data-act="c3mobProp" data-id="${esc(pr)}">✨ ${t("Collega a", "Link to")} «${esc(nm(pr))}»</button>` : ""}`;
  const cosa = doccia ? t("Collegata a un interruttore o a una valvola, mentre è aperta dal soffione scende l'acqua.", "Linked to a switch or valve, water falls from the shower head while it's open.")
    : Dm.irr === "goccia" ? t("Mentre la zona bagna, dai gocciolatori (uno ogni 30 cm) scendono le gocce e la terra sotto si scurisce. Più tubi possono avere la stessa zona.", "While the zone is watering, drops come out of the drippers (one every 30 cm) and the soil underneath darkens. Several lines can share one zone.")
    : t("Mentre la zona bagna, nel 3D la testina sale e spruzza (a turbina e a impatto il getto gira). In pianta, quando lo scegli, il cerchio chiaro mostra fin dove arriva: mettilo dove sta davvero. Più irrigatori possono avere la stessa zona.", "While the zone is watering, the head pops up and sprays in 3D (rotor and impact heads turn). On the plan, when selected, the light circle shows how far it reaches: put it where it really is. Several sprinklers can share one zone.");
  const vuoto = !Z.length && !doccia ? `<p class="small muted">💡 ${t("La pagina Irrigazione non ha ancora zone: quando le trova (o le aggiungi con ✏️), qui le scegli con un tocco. Intanto puoi collegare un interruttore o una valvola.", "The Irrigation page has no zones yet: once it finds them (or you add them with ✏️), you pick them here with a tap. Meanwhile you can link a switch or a valve.")}</p>` : "";
  return `<div class="c3lbl">${tit}</div>${chip}${altro}${vuoto}<p class="small muted">${cosa}</p>${swIcona(m, Dm)}`;
}
function legame(m, Dm, P) {
  if (!Dm.lega) return "";
  if (Dm.lega === "irrig") return legameIrr(m, Dm, P);
  if (["fv", "batteria", "wallbox"].includes(Dm.lega)) return legameEnergia(m, Dm, P);
  if (Dm.lega === "elettro2") return `<div class="c3lbl">🫧 ${t("Lavatrice collegata", "Linked washer")}</div>${chipElettro(m, Dm, P, false)}
    <div class="c3lbl">🌀 ${t("Asciugatrice collegata", "Linked dryer")}</div>${chipElettro(m, Dm, P, true)}
    <p class="small muted">${t("Mentre lavorano, nel 3D i cestelli girano piano (ognuno il suo).", "While they run, the drums turn slowly in 3D (each its own).")}</p>`;
  const tit = { allaga: "💧 " + t("Sensore di allagamento (facoltativo)", "Water leak sensor (optional)"), media: Dm.audio ? "🔊 " + t("Lettore collegato", "Linked player") : "📺 " + t("TV collegata", "Linked TV"), vmc: "🌬️ " + t("VMC collegata", "Linked ventilation"), luce: "💡 " + t("Luce collegata", "Linked light"), elettro: "🫧 " + t("Elettrodomestico collegato", "Linked appliance"), caldo: "🔥 " + t("Termostato o valvola collegati", "Linked thermostat or valve"), clima: "❄️ " + t("Clima collegato", "Linked climate"), robot: "🤖 " + t("Robot collegato", "Linked robot"), tenda: "🏖 " + t("Tenda motorizzata collegata", "Linked motorised awning") }[Dm.lega];
  const cosa = { allaga: t("Quando il sensore è bagnato, il bordo del pozzetto pulsa d'azzurro e (col coperchio aperto) dentro si vede l'acqua.", "When the sensor is wet, the box's rim pulses blue and (with the lid open) you can see the water inside."),
    media: Dm.audio ? (Dm.audio === "cassa" ? t("Collega lo stesso lettore dell'amplificatore (per esempio il media_player del tuo Yamaha MusicCast): mentre suona, nel 3D le membrane battono. Tocca la cassa per la scheda col volume.", "Link the same player as the amplifier (e.g. your Yamaha MusicCast media_player): while it plays, the cones pulse in 3D. Tap the speaker for the card with the volume.")
        : Dm.audio === "giradischi" ? t("Collega l'amplificatore o la sua zona (per esempio la zona 2 dove è attaccato): mentre suona, il piatto gira.", "Link the amplifier or its zone (e.g. zone 2 where it's plugged in): while it plays, the platter turns.")
        : t("Acceso: nel 3D si illuminano il display e la spia. Tocca l'oggetto per la scheda di Home Assistant (volume, sorgente e, con MusicCast, bassi, alti, subwoofer, pure direct…).", "On: the display and the light come on in 3D. Tap it for the Home Assistant card (volume, source and, with MusicCast, bass, treble, subwoofer, pure direct…)."))
      : t("Quando è accesa, nel 3D lo schermo si illumina.", "When it's on, the screen lights up in 3D."),
    vmc: t("Un ventilatore, un interruttore o un clima di Home Assistant: accesa, nel 3D la spia è verde e il rotore gira (più veloce con la velocità alta). Tocca la VMC per la sua scheda con tutti i comandi.", "A Home Assistant fan, switch or climate entity: when on, in 3D the light is green and the rotor turns (faster at high speed). Tap the unit for its card with all the controls."),
    luce: t("Quando è accesa, la lampada si illumina e nel 3D la luce parte da qui.", "When it's on, the lamp lights up and in 3D the light comes from here."),
    caldo: t("Quando scalda (il termostato o la valvola dicono «riscalda»), nel 3D e nella pianta diventa rosso caldo. Più termosifoni possono avere lo stesso termostato.", "When it's heating (the thermostat or valve says «heating»), it glows warm red in 3D and on the plan. Several radiators can share one thermostat."),
    robot: t("Mentre pulisce, nel 3D gira da solo per la stanza in cui l'hai messo; quando finisce torna qui, alla sua base.", "While cleaning it roams the room you put it in, in 3D; when it's done it comes back here, to its dock."),
    clima: Dm.esterna ? t("Mentre il clima lavora (raffresca, scalda o deumidifica) le pale della ventola girano, più veloci con la ventola alta; spento o a temperatura raggiunta stanno ferme. Con un multi-split collega anche il secondo condizionatore: gira se ne lavora almeno uno.", "While the climate unit runs (cooling, heating or drying) the fan blades turn, faster at high fan speed; off or at temperature they stand still. With a multi-split link the second unit too: it turns if at least one runs.")
      : t("Quando raffresca la spia e l'aria sono azzurre, quando scalda arancioni; spento resta bianco.", "When cooling the light and the air are blue, when heating orange; off it stays white."),
    tenda: t("Collegata a una tenda di Home Assistant, nel 3D si apre e si chiude come quella vera. Senza, resta come scegli qui sopra.", "Linked to a Home Assistant awning, in 3D it opens and closes like the real one. Without, it stays as you choose above."),
    elettro: Dm.caffe ? t("Accesa: nel 3D si accende la spia e dalla tazzina sale un filo di vapore; mentre fa il caffè (consumo sopra la soglia della pagina Elettrodomestici) il caffè scende nella tazzina.", "On: in 3D the light comes on and a wisp of steam rises from the cup; while brewing (power above the Appliances page threshold) the coffee pours into the cup.")
      : Dm.anim === "giro" ? t("Mentre lavora, nel 3D il cestello gira piano.", "While it runs, the drum turns slowly in 3D.") : t("Mentre lavora, nel 3D si illumina.", "While it runs, it lights up in 3D.") }[Dm.lega]
    + (Dm.giostra ? " " + t("Gira quando la luce è accesa; se colleghi un media player (la ninna nanna), gira mentre suona.", "It turns when the light is on; if you link a media player (the lullaby), it turns while it plays.") : "")
    + (Dm.lega === "luce" && Dm.cat === "fuori" ? " " + t("Si vede accesa anche nella «🏠 Completa», di sera dal giardino. Per la luce vera nel 3D mettila dentro una zona all'aperto disegnata (giardino, terrazzo…).", "It also shows lit in «🏠 Whole home», seen from the garden at night. For real light in 3D put it inside a drawn outdoor area (garden, terrace…).") : "");
  let corpo;
  if (Dm.lega === "elettro") corpo = chipElettro(m, Dm, P, false);
  else {
    const e = m.ent && S[m.ent] ? m.ent : null, pr = !e ? proposta(m, P) : null;
    corpo = `<button class="btn sm c3sens" data-act="c3mobLega">${e ? `${acceso(m) ? "🟢" : "⚪"} ${esc(nm(e))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>${pr ? `<button class="btn sm c3pro" data-act="c3mobProp" data-id="${esc(pr)}">✨ ${t("Collega a", "Link to")} «${esc(nm(pr))}»</button>` : ""}`;
    /* 0.8.29: il ventilatore con luce ha anche il suo ventilatore (facoltativo: senza, è solo luce) */
    if (Dm.ventola) { const f2 = m.ent2 && S[m.ent2] ? m.ent2 : null, p2 = !f2 ? proposta(m, P, true) : null;
      corpo += `<div class="c3lbl">🌀 ${t("Ventilatore collegato", "Linked fan")}</div><button class="btn sm c3sens" data-act="c3mobLega2">${f2 ? `${isOn(f2) ? "🟢" : "⚪"} ${esc(nm(f2))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>${p2 ? `<button class="btn sm c3pro" data-act="c3mobProp" data-slot="2" data-id="${esc(p2)}">✨ ${t("Collega a", "Link to")} «${esc(nm(p2))}»</button>` : ""}
        <p class="small muted">${t("Con un ventilatore di Home Assistant le pale girano quando è acceso (più veloci con la velocità alta); senza, è solo una luce.", "With a Home Assistant fan the blades turn when it's on (faster at high speed); without, it's just a light.")}</p>`; }
    /* 0.8.29.1: la seconda luce (lampadario a due accensioni, controsoffitto con faretti e LED in gola…) */
    if (doppiaLuce(Dm) && (e || m.ent2)) { const l2 = m.ent2 && S[m.ent2] ? m.ent2 : null, l3 = m.ent3 && S[m.ent3] ? m.ent3 : null, tre = luciDi(Dm) > 2;
      corpo += `<div class="c3lbl">💡 ${t("Seconda luce", "Second light")}</div><button class="btn sm c3sens" data-act="c3mobLega2">${l2 ? `${isOn(l2) ? "🟢" : "⚪"} ${esc(nm(l2))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>
        ${tre ? `<div class="c3lbl">💡 ${t("Terza luce", "Third light")}</div><button class="btn sm c3sens" data-act="c3mobLegaS" data-slot="3">${l3 ? `${isOn(l3) ? "🟢" : "⚪"} ${esc(nm(l3))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>` : ""}
        <p class="small muted">${tre ? t("Ogni paralume si accende col colore e la luminosità della sua luce, e ognuno fa la sua luce nel 3D. Con una luce sola si accendono tutti e tre.", "Each shade lights up with its own light's colour and brightness, and each casts its own light in 3D. With just one light all three light up.")
          : Dm.opz?.().some(o => o[0] === "modo2") ? t("Per i punti luce con due accensioni: scegli sopra «Luci della seconda luce» (per esempio faretti + LED in gola), oppure «Metà e metà».", "For fittings with two switches: choose «Second light's lights» above (e.g. spots + cove LED), or «Half and half».")
          : t("Per i lampadari e i punti luce con due accensioni: le lampadine si dividono a metà, una sì e una no, e ognuna si accende col colore della sua luce.", "For chandeliers and fittings with two switches: the bulbs are split in half, every other one, and each lights up with its own light's colour.")}</p>`; }
  }
  /* ❄️ 0.8.39: l'unità esterna di un multi-split; 📺 la luce dei LED dietro la TV */
  if (Dm.esterna && (m.ent || m.ent2)) { const c2 = m.ent2 && S[m.ent2] ? m.ent2 : null;
    corpo += `<div class="c3lbl">❄️ ${t("Secondo condizionatore (facoltativo)", "Second air conditioner (optional)")}</div><button class="btn sm c3sens" data-act="c3mobLegaS" data-slot="2">${c2 ? `${climaModo(c2) ? "🟢" : "⚪"} ${esc(nm(c2))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>`; }
  if (Dm.ledTv && misure(m).led === "si") { const l2 = m.ent2 && S[m.ent2] ? m.ent2 : null;
    corpo += `<div class="c3lbl">💡 ${t("Luce dei LED", "LED light")}</div><button class="btn sm c3sens" data-act="c3mobLegaS" data-slot="2">${l2 ? `${isOn(l2) ? "🟢" : "⚪"} ${esc(nm(l2))}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>
      <p class="small muted">${t("I LED si accendono col colore e la luminosità di quella luce, anche con la TV spenta.", "The LEDs light up with that light's colour and brightness, even with the TV off.")}</p>`; }
  return `<div class="c3lbl">${tit}</div>${corpo}<p class="small muted">${cosa}</p>${swIcona(m, Dm)}${m.k === "pergola" ? legameLamelle(m) : ""}`;
}
/** 🏡 0.8.49 (#54): le lamelle della pergola collegate a una cover (inclinazione vera o posizione 0–100 %), oppure aperte o chiuse a mano */
function legameLamelle(m) {
  const e = m.lamelle && S[m.lamelle] ? m.lamelle : null, tilt = e && attr(e, "current_tilt_position") != null, p = Math.round(lamelleAperte(m) * 100);
  return `<div class="c3lbl">🏡 ${t("Lamelle", "Louvres")}</div><button class="btn sm c3sens" data-act="c3mobLamelle">${e ? `${p}% · ${esc(nm(e))}` : "＋ " + t("Collega una tapparella o una cover (facoltativo)", "Link a shutter or cover (optional)")}</button>
    ${e ? `<p class="small muted">${tilt ? t("Le lamelle seguono l'inclinazione della cover (0 % chiuse, 100 % aperte).", "The louvres follow the cover's tilt (0 % closed, 100 % open).") : t("La cover non ha l'inclinazione: le lamelle seguono la sua posizione (0 % chiuse, 100 % aperte).", "The cover has no tilt: the louvres follow its position (0 % closed, 100 % open).")}</p>`
      : `<div class="seg c3seg2">${[["chiuse", t("Chiuse", "Closed")], ["meta", t("A metà", "Half")], ["aperte", t("Aperte", "Open")]].map(([v, n]) => `<button class="${(m.lam || "chiuse") === v ? "act" : ""}" data-act="c3mobLam" data-v="${v}">${n}</button>`).join("")}</div>
      <p class="small muted">${t("Con una cover di Home Assistant (anche una tapparella con la sola posizione) le lamelle si muovono come quelle vere.", "With a Home Assistant cover (even a shutter with just the position) the louvres move like the real ones.")}</p>`}`;
}
ACT.c3mobLam = el => mod(m => { if ((m.lam || "chiuse") === el.dataset.v) return false; if (el.dataset.v === "chiuse") delete m.lam; else m.lam = el.dataset.v; });
ACT.c3mobLamelle = () => {
  const m = mobiliDi(piano(A.f)).find(x => x.id === A.sel); if (m?.k !== "pergola") return; const sel = A.sel;
  scegli({ titolo: "🏡 " + t("Lamelle della pergola", "Pergola louvres"), sotto: t("Una cover: se ha l'inclinazione si usa quella, altrimenti la posizione.", "A cover: if it has tilt that's used, otherwise the position."), auto: false, nessuno: true,
    attuale: m.lamelle || "", filtro: id => id.startsWith("cover."), onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o.lamelle; else o.lamelle = id; }); } });
};
/** 0.8.36 (#45): l'oggetto collegato non ha il pulsante sopra nella casa in 3D (si tocca l'oggetto); chi lo vuole lo rimette qui */
function swIcona(m, Dm) {
  if (![m.ent, m.ent2, m.ent3].some(x => typeof x === "string" && x.includes(".") && S[x])) return "";
  const n = t("Mostra anche l'icona sopra", "Also show the icon on top"), on = !!m.icona;
  return `<div class="li c3sw1"><div class="tx"><b>${n}</b><span style="white-space:normal">${Dm.lega === "luce" ? t("Di solito non serve: nel 3D tocchi l'oggetto e si accende (tocco lungo: la scheda della luce).", "Usually not needed: in 3D tap the object and it turns on (long press: the light's card).")
    : t("Di solito non serve: nel 3D tocchi l'oggetto e si apre la sua scheda.", "Usually not needed: in 3D tap the object and its card opens.")}</span></div>
    <button class="sw ${on ? "on" : ""}" data-act="c3mobIcona" role="switch" aria-checked="${on}" aria-label="${esc(n)}"><i></i></button></div>`;
}
ACT.c3mobIcona = () => mod(m => { if (m.icona) delete m.icona; else m.icona = 1; });

/* ⚡ 0.8.29.3: pannelli, inverter, batteria e wallbox: due sensori al massimo (m.ent, m.ent2), con la proposta ✨ */
function legameEnergia(m, Dm, P) {
  const bt = (slot, tit, cosa) => { const k = slot === "2" ? "ent2" : "ent", e = m[k] && S[m[k]] ? m[k] : null, pr = !e ? proposta(m, P, slot === "2") : null, ds = slot === "2" ? ` data-slot="2"` : "";
    return `<div class="c3lbl">${tit}</div><button class="btn sm c3sens" data-act="c3mobLegaE"${ds}>${e ? `${esc(nm(e))} · ${esc(S[e].state)}${unit(e) ? " " + esc(unit(e)) : ""}` : "＋ " + t("Collega (facoltativo)", "Link (optional)")}</button>${pr ? `<button class="btn sm c3pro" data-act="c3mobProp"${ds} data-id="${esc(pr)}">✨ ${t("Collega a", "Link to")} «${esc(nm(pr))}»</button>` : ""}${cosa ? `<p class="small muted">${cosa}</p>` : ""}`; };
  const L = energia()?.s, manca = (Dm.lega === "fv" && !L?.pv) || (Dm.lega === "batteria" && !L?.battery && !L?.soc);
  const come = manca ? `<p class="small muted">💡 ${t("Non ho trovato i sensori nella pagina Energia: sceglili lì (Energia → ✏️ → ⚙️ Sensori) o nella configurazione Energia di Home Assistant, poi qui si collegano da soli.", "I couldn't find the sensors in the Energy page: pick them there (Energy → ✏️ → ⚙️ Sensors) or in Home Assistant's Energy configuration, then they link here by themselves.")}</p><a class="btn sm" href="#energia">⚡ ${t("Pagina Energia", "Energy page")}</a>` : "";
  if (Dm.lega === "fv") return bt("1", "☀️ " + t("Produzione del fotovoltaico", "Solar production"), Dm.inv ? t("Il display mostra i W prodotti.", "The display shows the watts produced.") : t("Più producono, più le celle brillano; di notte restano scure. Il chip sopra dice i W.", "The more they produce, the more the cells shine; at night they stay dark. The chip above shows the watts."))
    + (Dm.inv ? bt("2", "🚦 " + t("Stato dell'inverter (facoltativo)", "Inverter status (optional)"), t("Spia verde in funzione, gialla in attesa, rossa con un errore.", "Green light running, yellow waiting, red on error.")) : "")
    + (Dm.fv && opzioni(Dm, m).mont === "tetto" ? `<p class="small muted">🏠 ${t("Sul tetto: si appoggiano sulla falda nella vista «🏠 Completa» (mettili sull'ultimo piano, sopra le stanze).", "On the roof: they rest on the slope in the «🏠 Whole home» view (put them on the top floor, over the rooms).")}</p>` : "") + come;
  if (Dm.lega === "batteria") return bt("1", "🔋 " + t("Potenza della batteria", "Battery power"), t("Freccia ↑ in carica, ↓ in scarica (segno come nella pagina Energia).", "Arrow ↑ charging, ↓ discharging (sign as in the Energy page)."))
    + bt("2", "🔋 " + t("Carica in %", "Charge in %"), t("La barra sul fronte sale e scende con la carica.", "The bar on the front goes up and down with the charge.")) + come;
  const wb = VISTE.wallboxCasa3d?.() || [];
  return bt("1", "🔌 " + t("Wallbox collegata", "Linked wallbox"), t("Spia blu pronta, verde che pulsa in carica (con i kW), gialla con l'auto collegata in attesa, rossa con un errore; senza collegamento resta spenta.", "Blue light ready, pulsing green while charging (with the kW), yellow with the car plugged in and waiting, red on error; unlinked it stays off."))
    + (wb.length ? `<div class="c3chips">${wb.map(x => `<button class="${x.id === m.ent ? "pro" : ""}" data-act="c3mobProp" data-id="${esc(x.id)}" aria-pressed="${x.id === m.ent}">${esc(x.nome)}</button>`).join("")}</div>` : `<p class="small muted">${t("Le wallbox si trovano da sole nella pagina Auto (o ＋ Aggiungi una wallbox). Puoi anche collegare a mano un sensore di stato o l'interruttore della colonnina.", "Wallboxes are found automatically in the Cars page (or ＋ Add a wallbox). You can also link a status sensor or the charger's switch by hand.")}</p>`);
}
ACT.c3mobLegaE = el => {
  const m = mobiliDi(piano(A.f)).find(x => x.id === A.sel), Dm = m && def(m.k); if (!Dm?.lega) return;
  const due = el.dataset.slot === "2", k = due ? "ent2" : "ent", sel = A.sel, num = id => id.startsWith("sensor.") && !isNaN(+S[id]?.state);
  const pot = id => num(id) && (deviceClass(id) === "power" || /^(m|k)?w$/i.test(unit(id)));
  const filtro = Dm.lega === "fv" ? (due ? id => /^(sensor|binary_sensor)\./.test(id) && !pot(id) : pot) : Dm.lega === "batteria" ? (due ? id => num(id) && (deviceClass(id) === "battery" || unit(id) === "%") : pot)
    : id => /^(sensor|binary_sensor|switch|input_boolean|select)\./.test(id);
  scegli({ titolo: Dm.lega === "wallbox" ? "🔌 " + t("Wallbox", "Wallbox") : Dm.lega === "batteria" ? "🔋 " + (due ? t("Carica della batteria", "Battery charge") : t("Potenza della batteria", "Battery power")) : due ? "🚦 " + t("Stato dell'inverter", "Inverter status") : "☀️ " + t("Produzione", "Production"),
    sotto: "", auto: false, nessuno: true, attuale: m[k] || "", filtro, onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o[k]; else o[k] = id; }); } });
};

/** i chip degli elettrodomestici di 'Nduja da collegare (due = la seconda macchina del mobile, in m.ent2) */
function chipElettro(m, Dm, P, due) {
  /* prima quelli del tipo giusto (forno per il forno…); quelli già su un altro mobile (o sull'altra macchina) più tenui */
  const k = due ? "ent2" : "ent", cur = m[k], U = usati(P, m.id), re = due ? Dm.tipo2 : Dm.tipo;
  if (Dm.lega === "elettro2") { const altro = m[due ? "ent" : "ent2"]; if (altro) U.add(altro); }
  const pr = !cur ? proposta(m, P, due) : null, tipo = a => re?.test(a.id + " " + a.nome) ? 0 : 1, L = [...elettro()].sort((a, b) => tipo(a) - tipo(b)), sl = due ? ` data-slot="2"` : "";
  return L.length ? `<div class="c3chips">${L.map(a => `<button class="${a.id === cur ? "pro" : U.has(a.id) ? "usato" : ""}" data-act="c3mobElettro"${sl} data-id="${esc(a.id)}" aria-pressed="${a.id === cur}" ${U.has(a.id) && a.id !== cur ? `title="${t("Già collegato a un altro mobile", "Already linked to another piece")}"` : ""}>${a.id === pr ? "✨ " : ""}${esc(a.nome)}${a.on ? " · " + t("in funzione", "running") : ""}</button>`).join("")}${cur ? `<button data-act="c3mobElettro"${sl} data-id="">✕ ${t("Nessuno", "None")}</button>` : ""}</div>`
    : `<p class="small muted">${t("Nella pagina Elettrodomestici non c'è ancora niente da collegare.", "There's nothing to link in the Appliances page yet.")}</p>`;
}

/* ================= azioni ================= */
const ridisegna = () => A.ridisegna?.();
/** cambia il mobile scelto: fn(mobile, piano) */
function mod(fn) {
  const id = A.sel, f = A.f; if (!id) return false;
  return muta(d => { const m = d.piani?.[f]?.mobili?.find(x => x.id === id); if (!m) return false; return fn(m, d.piani[f], d); });
}
const LIM = { w: [10, 600], d: [10, 600], h: [1, 300], q: [0, 300], h2: [5, 300] };
ACT.c3mobCat = el => { A.cat = el.dataset.v; sSet("c3cat", A.cat); ridisegna(); };
ACT.c3mobDesel = () => { A.sel = null; ridisegna(); };
ACT.c3mobSpecchia = () => mod(m => { if (m.sx) delete m.sx; else m.sx = 1; });
ACT.c3mobGira = el => mod(m => { m.a = normAng((+m.a || 0) + +el.dataset.v); });
/* cambiando le misure, un mobile appoggiato al muro (o in un angolo) ci resta appoggiato */
function misura(m, P, d, fn) {
  const c = { ...CFG0, ...(d.cfg || {}) }, r0 = aggancia(m, P, c), prima = r0.muro && Math.abs(r0.x - m.x) + Math.abs(r0.y - m.y) < .02 && Math.abs(r0.a - normAng(+m.a || 0)) < .5;
  const Dm = def(m.k), x0 = Dm.alSoffitto && Dm.sospeso ? misure(m) : null;
  fn(); if (Dm.tondo) delete m.d;
  /* 0.8.29: travi e controsoffitti restano attaccati al soffitto: cambiando l'altezza si abbassa il fondo, non la cima */
  if (x0) { const x1 = misure(m); if (Math.abs(x1.h - x0.h) > 1e-4) m.q = Math.round(Math.max(0, x0.q + x0.h - x1.h) * 100) / 100; }
  if (prima) { const r = aggancia(m, P, c); if (r.muro) { m.x = r.x; m.y = r.y; m.a = r.a; } }
}
/* 0.8.28: alcuni mobili hanno limiti propri (siepi fino a 20 m, alberi fino a 15 m…) */
const limite = (m, k) => def(m?.k)?.lim?.[k] || LIM[k];
ACT.c3mobPiu = el => mod((m, P, d) => misura(m, P, d, () => { const k = el.dataset.k, x = misure(m), [a, b] = limite(m, k), v = k === "d" && x.lar != null ? x.lar : x[k]; m[k] = Math.round(cl(v + +el.dataset.d, a / 100, b / 100) * 100) / 100; }));   // 0.8.29.3: il vialetto in curva: «d» è la larghezza
CHG.c3mobNum = el => {
  const k = el.dataset.k, v = parseFloat(String(el.value).replace(",", ".")), [a, b] = limite(mobiliDi(piano(A.f)).find(x => x.id === A.sel), k);
  if (!Number.isFinite(v) || v < a || v > b) { toast(t(`Scrivi un numero tra ${a} e ${b} cm`, `Type a number between ${a} and ${b} cm`), true); return ridisegna(); }
  mod((m, P, d) => misura(m, P, d, () => { m[k] = Math.round(v) / 100; }));
};
ACT.c3mobRimetti = () => mod((m, P, d) => misura(m, P, d, () => { for (const k of ["w", "d", "h", "q", "h2"]) delete m[k]; }));
ACT.c3mobMat = el => mod(m => { m.mat = el.dataset.v; });
ACT.c3mobOpz = el => mod(m => { const k = el.dataset.k; if (!/^[a-z]{1,8}$/.test(k) || ["x", "y", "w", "d", "h", "q", "a", "k", "id", "mat", "ent"].includes(k) || m[k] === el.dataset.v) return false; m[k] = el.dataset.v;
  if (def(m.k)?.rimetti?.includes(k)) for (const z of ["w", "d", "h", "q"]) delete m[z]; });   // 0.8.49: la striscia LED che diventa verticale riparte dalle sue misure
ACT.c3mobAp = el => mod(m => { if ((m.ap || "aperta") === el.dataset.v) return false; m.ap = el.dataset.v; });
ACT.c3mobAdatta = () => { const f = A.f; if (mod(m => { const r = adattaTetto(m, f); if (!r) return false; m.h = r.h; m.h2 = r.h2; })) toast("📐 " + t("Adattato alla falda", "Fitted to the slope")); };
ACT.c3mobProp = el => mod(m => { m[el.dataset.slot === "2" ? "ent2" : "ent"] = el.dataset.id; });
/* 0.8.29: il ventilatore del ventilatore con luce */
ACT.c3mobLega2 = () => {
  const m = mobiliDi(piano(A.f)).find(x => x.id === A.sel), Dm = m && def(m.k); if (!Dm?.ventola && !doppiaLuce(Dm)) return;
  const sel = A.sel;
  if (!Dm.ventola) return scegli({ titolo: "💡 " + t("Seconda luce", "Second light"), sotto: t("Accende l'altra metà del punto luce, col suo colore.", "It lights the other half of the fitting, in its own colour."), auto: false, nessuno: true,
    attuale: m.ent2 || "", filtro: id => id.startsWith("light.") && id !== m.ent, onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o.ent2; else o.ent2 = id; }); } });
  scegli({ titolo: "🌀 " + t("Ventilatore collegato", "Linked fan"), sotto: t("Quando è acceso, nel 3D le pale girano.", "When it's on, the blades turn in 3D."), auto: false, nessuno: true, attuale: m.ent2 || "",
    filtro: id => id.startsWith("fan.") || id.startsWith("switch.") || id.startsWith("input_boolean."), onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o.ent2; else o.ent2 = id; }); } });
};
/* 0.8.39: il secondo o terzo collegamento (data-slot): terza luce della piantana, luce dei LED della TV, secondo condizionatore dell'unità esterna */
ACT.c3mobLegaS = el => {
  const m = mobiliDi(piano(A.f)).find(x => x.id === A.sel), Dm = m && def(m.k); if (!Dm) return;
  const k = el.dataset.slot === "3" ? "ent3" : "ent2", sel = A.sel, clima = Dm.lega === "clima";
  if (k === "ent3" ? luciDi(Dm) < 3 : !(clima && Dm.esterna) && !Dm.ledTv) return;
  scegli({ titolo: clima ? "❄️ " + t("Secondo condizionatore", "Second air conditioner") : Dm.ledTv ? "💡 " + t("Luce dei LED", "LED light") : "💡 " + t("Terza luce", "Third light"),
    sotto: clima ? t("Le pale girano se lavora almeno uno dei due.", "The blades turn if at least one of the two runs.") : t("Si accende col colore della sua luce.", "It lights up in its own light's colour."),
    auto: false, nessuno: true, attuale: m[k] || "", filtro: id => id === m[k] || (clima ? id.startsWith("climate.") && id !== m.ent : id.startsWith("light.") && ![m.ent, m.ent2, m.ent3].includes(id)),
    onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o[k]; else o[k] = id; }); } });
};
ACT.c3mobElettro = el => mod(m => { const k = el.dataset.slot === "2" ? "ent2" : "ent"; if (el.dataset.id) m[k] = el.dataset.id; else delete m[k]; });
ACT.c3mobLega = () => {
  const m = mobiliDi(piano(A.f)).find(x => x.id === A.sel), Dm = m && def(m.k); if (!Dm?.lega) return;
  const media = Dm.lega === "media", caldo = Dm.lega === "caldo", clima = Dm.lega === "clima", robot = Dm.lega === "robot", tenda = Dm.lega === "tenda", sel = A.sel;
  /* 💧 0.8.39: irrigazione (interruttori e valvole) e pozzetto (sensori di allagamento) */
  if (Dm.lega === "irrig" || Dm.lega === "allaga") { const irr = Dm.lega === "irrig";
    return scegli({ titolo: irr ? (Dm.irr === "doccia" ? "🚿 " + t("Acqua della doccia", "Shower water") : "💧 " + t("Zona dell'irrigazione", "Irrigation zone")) : "💧 " + t("Sensore di allagamento", "Water leak sensor"),
      sotto: irr ? t("Un interruttore o una valvola: acceso o aperto = l'acqua scorre.", "A switch or a valve: on or open = water flowing.") : t("Bagnato = il bordo del pozzetto pulsa d'azzurro. Va bene qualsiasi sensore sì/no (acceso = bagnato): se non lo trovi, cercalo per nome.", "Wet = the box's rim pulses blue. Any yes/no sensor works (on = wet): if you can't see it, search it by name."),
      /* 0.8.44 (#55): qualsiasi binary_sensor scelto a mano, anche senza device_class moisture */
      auto: false, nessuno: true, attuale: m.ent || "", filtro: id => irr ? /^(switch|valve|input_boolean)\./.test(id) : id.startsWith("binary_sensor.") && deviceClass(id) !== "battery",
      onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o.ent; else o.ent = id; }); } }); }
  const vmc = Dm.lega === "vmc";
  scegli({ titolo: vmc ? "🌬️ " + t("VMC", "Ventilation unit") : tenda ? "🏖 " + t("Tenda motorizzata", "Motorised awning") : media && Dm.audio ? "🔊 " + t("Lettore collegato", "Linked player") : media ? "📺 " + t("TV collegata", "Linked TV") : robot ? "🤖 " + t("Robot collegato", "Linked robot") : clima ? "❄️ " + t("Clima collegato", "Linked climate") : caldo ? "🔥 " + t("Termostato o valvola", "Thermostat or valve") : "💡 " + t("Luce collegata", "Linked light"),
    sotto: vmc ? t("Un ventilatore, un interruttore o un clima: accesa, il rotore gira.", "A fan, switch or climate entity: when on, the rotor turns.") : media && Dm.audio ? t("Di solito il media_player dell'amplificatore (o la sua zona).", "Usually the amplifier's media_player (or its zone).") : tenda ? t("Nel 3D si apre e si chiude come quella vera.", "In 3D it opens and closes like the real one.") : media ? t("Quando è accesa, nella casa in 3D lo schermo si illumina.", "When it's on, the screen lights up in the 3D home.") : robot ? t("Mentre pulisce si muove per la stanza.", "While cleaning it moves around the room.") : clima ? t("Azzurro quando raffresca, arancione quando scalda.", "Blue when cooling, orange when heating.") : caldo ? t("Quando scalda, il termosifone diventa rosso caldo.", "When it's heating, the radiator glows warm red.") : t("Quando è accesa, la lampada si illumina e illumina la stanza.", "When it's on, the lamp lights up and lights the room."),
    auto: false, nessuno: true, attuale: m.ent || "", filtro: id => vmc ? /^(fan|switch|climate|input_boolean)\./.test(id) : tenda ? id.startsWith("cover.") : media ? id.startsWith("media_player.") : robot ? id.startsWith("vacuum.") : clima ? id.startsWith("climate.") : caldo ? /^(climate|switch|input_boolean)\./.test(id) : Dm.giostra ? /^(light|media_player)\./.test(id) : id.startsWith("light."),
    onPick: id => { A.sel = sel; mod(o => { if (!id || id === "none") delete o.ent; else o.ent = id; }); } });
};
ACT.c3mobDup = () => {
  const m = mobiliDi(piano(A.f)).find(x => x.id === A.sel); if (!m) return;
  const x = misure(m), id = nuovoId(), p = inPianta(m, x.w + .05, 0);
  if (muta(d => { const c = JSON.parse(JSON.stringify(m)); delete c.icona; if (def(m.k)?.lega !== "irrig") { delete c.ent; delete c.ent2; delete c.ent3; delete c.lamelle; }   // 0.8.39: un irrigatore duplicato tiene la sua zona (più irrigatori, stessa zona)   // la copia non prende il dispositivo (una TV accesa non diventa due)
    d.piani[A.f].mobili.push({ ...c, id, x: +p[0].toFixed(3), y: +p[1].toFixed(3) }); })) { A.sel = id; toast("⧉ " + t("Duplicato", "Duplicated")); }
};
ACT.c3mobDel = () => elimina(A.sel);
/* 🌳 la siepe lungo tutto il bordo della zona in cui sta (0.8.28, #43): un pezzo per lato (al massimo 20 m), dentro la zona, che parte dall'angolo
   e si ferma uno spessore prima del successivo (così negli angoli non si sovrappongono); niente siepe sui lati contro una stanza al chiuso */
export function siepeBordo(f, id) {
  const P = piano(f), m = mobiliDi(P).find(x => x.id === id), Dm = m && def(m.k); if (!Dm?.siepe && !Dm?.bordo) return null;   // 0.8.39: anche il tubo gocciolante
  const S_ = (P.stanze || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 3), c = s => s.pts.reduce((a, p) => G.add(a, G.mul(p, 1 / s.pts.length)), [0, 0]);
  const st = stanzaIn(P, [m.x, m.y]) || S_.filter(s => s.fuori).sort((a, b) => G.dist(c(a), [m.x, m.y]) - G.dist(c(b), [m.x, m.y]))[0];
  if (!st) { toast(Dm.siepe ? t("Metti prima la siepe dentro una zona (un giardino o un terrazzo disegnato come stanza).", "First put the hedge inside an area (a garden or terrace drawn as a room).") : t("Metti prima il tubo dentro una zona (un giardino o un'aiuola disegnata come stanza).", "First put the line inside an area (a garden or bed drawn as a room)."), true); return null; }
  const x = misure(m), sp = x.d, pts = st.pts, chiuse = S_.filter(s => s !== st && !s.fuori), nuovi = [];
  const tieni = {}; for (const k of ["d", "h", "mat", "ent", ...(Dm.opz?.() || []).map(o => o[0])]) if (m[k] != null) tieni[k] = m[k];
  const n = pts.length, lato = i => { const a = pts[(i + n) % n], b = pts[(i + 1) % n], u = G.norm(G.sub(b, a)), mid = G.mul(G.add(a, b), .5), n0 = G.perp(u);
    const dn = G.dentro(G.add(mid, G.mul(n0, .05)), pts) ? n0 : G.mul(n0, -1); return { a, b, u, dn, L: G.dist(a, b), casa: chiuse.some(s => G.dentro(G.add(mid, G.mul(dn, -.3)), s.pts)) }; };
  const muro = (+cfg().muroEst || .3) / 2 + .02;   /* vicino alla casa la siepe parte fuori dal muro */
  for (let i = 0; i < n; i++) {
    const { a, u, dn, L, casa } = lato(i); if (casa) continue;   // contro la casa
    const da = lato(i - 1).casa ? muro : 0, fino = lato(i + 1).casa ? L - muro : L - sp;
    const lungo = fino - da; if (lungo < .2) continue;
    const k = Math.ceil(lungo / 20 - 1e-9), pz = lungo / k, ang = normAng(Math.atan2(u[1], u[0]) * 180 / Math.PI);
    for (let j = 0; j < k; j++) { const p = G.add(G.add(a, G.mul(u, da + pz * (j + .5))), G.mul(dn, sp / 2));
      nuovi.push({ ...tieni, id: nuovoId(), k: m.k, x: +p[0].toFixed(3), y: +p[1].toFixed(3), a: ang, w: Math.round(pz * 100) / 100 }); }
  }
  if (!nuovi.length) { toast(t("Questa zona non ha lati liberi per la siepe.", "This area has no free sides for a hedge."), true); return null; }
  if (!muta(d => { const Q = d.piani[f]; Q.mobili = [...Q.mobili.filter(o => o.id !== id), ...nuovi]; })) return null;
  A.sel = nuovi[0].id;
  toast(Dm.siepe ? `🌳 ${t(`Siepe lungo «${st.nome || t("la zona", "the area")}»: ${nuovi.length} pezzi`, `Hedge along «${st.nome || "the area"}»: ${nuovi.length} pieces`)}` : `💧 ${t(`Tubo lungo «${st.nome || t("la zona", "the area")}»: ${nuovi.length} pezzi`, `Line along «${st.nome || "the area"}»: ${nuovi.length} pieces`)}`, false, [t("Annulla", "Undo"), annullaSe(D.dati)]);
  return nuovi;
}
ACT.c3mobSiepeBordo = () => siepeBordo(A.f, A.sel);
export function elimina(id) {
  const f = A.f, m = mobiliDi(piano(f)).find(x => x.id === id); if (!m) return;
  if (muta(d => { const P = d.piani[f]; P.mobili = P.mobili.filter(x => x.id !== id); })) {
    if (A.sel === id) A.sel = null;
    toast("🗑 " + def(m.k).n, false, [t("Annulla", "Undo"), annullaSe(D.dati)]);
  }
}
ACT.c3mobTocca = el => {
  if (Date.now() - A.mangia < 600) return;
  const T = [...POSA].find(x => x.attivo()); if (!T) return;
  const p = T.centro(); if (p) posa(el.dataset.c3mob, p, T.f());
};

/** mette un mobile nuovo di tipo k nel punto p del piano f (appoggiato al muro vicino e collegato al dispositivo della stanza, se è chiaro quale) */
export function posa(k, p, f) {
  const Dm = def(k); if (!Dm || !p) return null;
  const P = piano(f);
  let m = { id: nuovoId(), k, x: +p[0].toFixed(3), y: +p[1].toFixed(3), a: 0 };
  const s = aggancia(m, P, cfg(), { libero: true }); m = { ...m, x: s.x, y: s.y, a: s.a };
  const ad = adattaTetto(m, f); if (ad) m = { ...m, ...ad };   // sotto la falda: alto quanto ci sta, davanti e dietro
  if (Dm.alSoffitto) {   /* pilastri e travi: fino al soffitto del piano (sotto la falda, alto quanto è lì il tetto) */
    const sof = soffitto(f), H = Math.max(.5, Math.min(3, sof ? sof.h([m.x, m.y]) : +P.alt || +cfg().alt || 2.7)), r = v => Math.round(v * 100) / 100;
    if (Dm.sospeso) m.q = r(Math.max(0, H - Dm.h / 100)); else m.h = r(H);
  }
  const pr = proposta(m, P); if (pr) m.ent = pr;
  const pr2 = Dm.lega === "elettro2" || Dm.lega === "batteria" || Dm.inv ? proposta(m, P, true) : null; if (pr2) m.ent2 = pr2;
  const fatto = muta(d => { d.piani = d.piani || {}; const Q = d.piani[f] = d.piani[f] || {}; for (const L of ["stanze", "muri", "aperture"]) Q[L] = Q[L] || []; Q.mobili = [...(Array.isArray(Q.mobili) ? Q.mobili : []), m]; });
  if (!fatto) return null;
  A.sel = m.id; A.f = f;
  const nomeE = pr || pr2 ? (Dm.lega === "elettro2" ? [pr, pr2].filter(Boolean).map(id => elettro().find(a => a.id === id)?.nome || "").join(" + ") : Dm.lega === "elettro" ? elettro().find(a => a.id === pr)?.nome : nm(pr || pr2)) || "" : null, uguale = nomeE != null && nomeE.trim().toLowerCase() === Dm.n.toLowerCase();
  toast(`🛋️ ${Dm.n}${nomeE != null ? " · " + (uguale ? t("collegato", "linked") : t("collegato a ", "linked to ") + nomeE) : ""}`, false, [t("Annulla", "Undo"), annullaSe(D.dati)]);
  return m;
}

/* ================= trascinare un mobile dal pannello ================= */
let TR = null;
/* dove si lascia il mobile: sulla pianta o sul 3D veri, non sopra il pannello, la barra o i pulsanti che ci stanno sopra */
const bersaglio = (x, y) => { const sotto = document.elementFromPoint(x, y); if (!sotto || sotto.closest(".c33pan,.c33bar,.c3zoom,.c33st,.c33man button,.c3ins,.c33p")) return null;
  return [...POSA].find(T => T.attivo() && T.tela()?.contains(sotto)) || null; };
/** «Annulla» nell'avviso: solo se nel frattempo non è cambiato altro (altrimenti annullerebbe la modifica dopo) */
const annullaSe = dopo => () => { if (D.dati === dopo) annulla(); else toast(t("Nel frattempo hai cambiato altro: usa ↶ in alto.", "You changed something else meanwhile: use ↶ at the top."), true); };
function prendi() {
  if (!TR || TR.gh) return;
  const g = document.createElement("div"); g.className = "c3ghost" + (TR.tipo === "mouse" ? "" : " dito"); g.innerHTML = anteprima(TR.k); g.setAttribute("aria-hidden", "true");
  document.body.appendChild(g); TR.gh = g; document.documentElement.classList.add("c3trasc");
  try { navigator.vibrate?.(12); } catch {}
}
function muovi(x, y) {
  /* col dito il disegnino sta sopra il dito (sotto, se il dito è vicino al bordo in alto), così non lo copre; vicino ai bordi la pagina scorre piano */
  const g = TR.gh, dito = TR.tipo !== "mouse", gx = x - 44, gy = dito ? (y - 104 < 4 ? y + 34 : y - 104) : y - 33;
  g.style.transform = `translate(${gx.toFixed(0)}px,${gy.toFixed(0)}px)`;
  if (dito && Math.hypot(x - TR.x, y - TR.y) > 30) { const v = y < 56 ? -14 : y > innerHeight - 56 ? 14 : 0; if (v) scrollBy(0, v); }
  /* il mobile si posa dove si vede il disegnino */
  const px = x, py = gy + 33; TR.ux = px; TR.uy = py;
  const T = bersaglio(px, py); g.classList.toggle("su", !!T);
  if (TR.T && TR.T !== T) TR.T.sopra?.(null);
  TR.T = T; T?.sopra?.(TR.k, px, py);
}
function lascia(e, annullato) {
  if (!TR) return;
  const x = TR; TR = null; clearTimeout(x.lungo);
  if (!x.gh) return;
  x.gh.remove(); document.documentElement.classList.remove("c3trasc"); x.T?.sopra?.(null); A.mangia = Date.now();
  if (annullato) return;
  const ux = x.ux ?? e.clientX, uy = x.uy ?? e.clientY, T = bersaglio(ux, uy);
  if (!T) return;
  const p = T.punto(ux, uy), P = piano(T.f());
  /* solo sul pavimento di una stanza (se ce ne sono) */
  if (p && (stanzaIn(P, p) || !P.stanze.length)) posa(x.k, p, T.f());
  else toast(t("Lì non c'è il pavimento: posalo dentro una stanza.", "There's no floor there: drop it inside a room."), true);
}
document.addEventListener("pointerdown", e => {
  const el = e.target.closest?.("[data-c3mob]"); if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;
  if (TR) lascia(e, true);
  TR = { k: el.dataset.c3mob, x: e.clientX, y: e.clientY, id: e.pointerId, tipo: e.pointerType, gh: null, T: null };
  /* col dito si prende tenendolo premuto (così uno scorrimento veloce fa scorrere la pagina come sempre) */
  if (e.pointerType !== "mouse") TR.lungo = setTimeout(() => { if (TR && !TR.gh) { prendi(); muovi(TR.x, TR.y); } }, menoMoto() ? 380 : 300);
}, true);
document.addEventListener("pointermove", e => {
  if (!TR || e.pointerId !== TR.id) return;
  const d = Math.hypot(e.clientX - TR.x, e.clientY - TR.y);
  if (!TR.gh) { if (TR.tipo === "mouse") { if (d > 6) prendi(); else return; } else { if (d > 10) { clearTimeout(TR.lungo); TR = null; } return; } }
  e.preventDefault(); muovi(e.clientX, e.clientY);
}, true);
document.addEventListener("pointerup", e => { if (TR && e.pointerId === TR.id) lascia(e, false); }, true);
document.addEventListener("pointercancel", e => { if (TR && e.pointerId === TR.id) lascia(e, true); }, true);
/* mentre si trascina col dito la pagina non scorre e non compare il menu del tocco lungo */
document.addEventListener("touchmove", e => { if (TR?.gh) e.preventDefault(); }, { passive: false, capture: true });
document.addEventListener("contextmenu", e => { if (TR || e.target.closest?.("[data-c3mob]")) e.preventDefault(); }, true);
document.addEventListener("keydown", e => { if (TR?.gh && e.key === "Escape") lascia(e, true); });
