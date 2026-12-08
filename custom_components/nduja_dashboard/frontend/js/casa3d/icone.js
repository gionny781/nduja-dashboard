/* 'Nduja Dashboard — 🧪 Casa 3D: cosa si vede sopra le stanze (parte 2), condiviso tra la casa in 3D (vista3d.js) e ✏️ Modifica (editor.js).
   - Le luci: ogni luce di Home Assistant che sta nell'area collegata a una stanza. Di partenza intorno al nome della stanza;
     in ✏️ (strumento «💡 Icone») si trascinano dove sono davvero e si può nascondere la loro icona. Salvate in piani[f].luci[id] = { p, no }.
   - Le icone della stanza (nome, temperatura, umidità, CO₂, clima acceso, movimento, tapparelle): un gruppo al centro della stanza,
     spostabile, e ogni tipo si può nascondere. Salvate nella stanza: ico = { p, no: ["temp", …] }.
   - Le porte e le finestre con un sensore (in arancione quando sono aperte) e le tapparelle collegate alle finestre. */
import { S, AREAS, VISTE, t, ok, attr, deviceClass, inArea, allEnts, areaOf, luciContate, roomTemp, roomHum, roomPresence, climaLavora, val } from "../core.js";
import * as G from "./geometria.js";

/** i tipi di icona di una stanza: [chiave, icona, nome] */
export const TIPI = () => [["luci", "💡", t("Luci", "Lights")], ["temp", "🌡️", t("Temperatura", "Temperature")], ["umi", "💧", t("Umidità", "Humidity")], ["co2", "🫧", "CO₂"],
  ["clima", "🔥", t("Clima acceso", "Climate on")], ["pres", "🚶", t("Movimento e presenza", "Motion and presence")], ["tapp", "🪟", t("Tapparelle", "Covers")]];
export const nascosta = (s, k) => Array.isArray(s?.ico?.no) && s.ico.no.includes(k);

const stanzeValide = P => P.stanze.filter(s => Array.isArray(s.pts) && s.pts.length >= 3);
const areaDi = s => s.area && AREAS[s.area] ? s.area : null;

/** dove stanno di partenza le icone della stanza: il punto per il nome (il più lontano dai muri) */
export function centroStanza(s) { return G.puntoEtichetta(s.pts); }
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
/** le luci del piano: [{ id, st (id stanza), area, p:[x,y], salvata, no }] (una luce compare una volta sola) */
export function luciPiano(P) {
  const out = [], usate = new Set();
  for (const s of stanzeValide(P)) {
    const a = areaDi(s); if (!a) continue;
    const L = luciContate(a).filter(id => S[id] && !usate.has(id));
    L.forEach((id, i) => {
      usate.add(id);
      const sv = P.luci?.[id], p = Array.isArray(sv?.p) && sv.p.every(Number.isFinite) ? sv.p : null;
      out.push({ id, st: s.id, area: a, p: p || partenza(s, i, L.length), salvata: !!p, no: !!sv?.no });
    });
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
