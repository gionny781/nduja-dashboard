/* Eventi dei calendari di Home Assistant (calendar.get_events), con cache di 5 minuti. */
import { S, REG, LAYOUT, t, LOC, ents, nm, cached, svcResp } from "./core.js";

/* ---------- raccolta differenziata: cosa è davvero un rifiuto (0.8.2, #5) ----------
   Un calendario o un sensore è della raccolta solo se ha un nome da rifiuti (o viene da un'integrazione dei rifiuti)
   E i suoi eventi sono davvero tipi di rifiuto: un «Promemoria» o una «Raccolta promemoria» con «Ritirare il pacco» non lo è. */
export const RIFIUTI = /raccolta|rifiut|differenziat|spazzatur|immondizi|nettezza|ecocalend|junk|waste|garbage|trash|recycl|abfall|m[üu]ll|afval|poubelle|\bbins?\b/i;
/** integrazioni fatte apposta per la raccolta: le loro entità sono della raccolta anche senza un nome da rifiuti */
export const PIATT_RIFIUTI = ["waste_collection_schedule", "garbage_collection", "afvalwijzer", "afvalbeheer", "recycle_app", "rova", "ximmio", "hacs_waste_collection", "aw_bins", "wastecollection"];
/** tipi di rifiuto: parole → [colore, emoji, nome]. Con i confini di parola: «Restituire» non è «rest», «Fabio» non è «bio» */
export const TIPI_RIFIUTO = [
  [/plastic|imballagg|plastik|multimateriale|\bpmd\b|gelbe?r?\s*(sack|tonne)/i, "#f5c518", "🧴", () => t("Plastica", "Plastic")],
  [/\bcarta\b|cartone|cartoni|paper|cardboard|papier|altpapier/i, "#3d8bff", "📦", () => t("Carta", "Paper")],
  [/vetro|\bglass\b|\bglas\b/i, "#2fbf71", "🍾", () => t("Vetro", "Glass")],
  [/metall|lattin|alluminio|\bmetal\b|\bcans\b/i, "#9aa7b8", "🥫", () => t("Metalli", "Metal")],
  [/\bumido\b|organic|organico|forsu|food\s*waste|\bbio\b|biom[üu]ll|bioabfall|compost/i, "#a0682e", "🍂", () => t("Umido", "Organic")],
  [/\bverde\b|sfalci|potatur|garden\s*waste|green\s*waste|\byard\b/i, "#5cb85c", "🌿", () => t("Verde", "Garden")],
  [/indifferenz|\bsecco\b|secco\s*residu|\bresidu[oi]\b|general\s*waste|restm[üu]ll|restabfall|landfill|non\s*riciclabil|immondizi|spazzatur|\bgarbage\b|\btrash\b/i, "#6b6f76", "🗑️", () => t("Indifferenziato", "General waste")],
  [/pannolin|tessil|nappies|diaper|textile/i, "#c792ea", "👕", () => t("Tessili/pannolini", "Textiles")],
  [/ingombrant|\braee\b|bulky|sperrm[üu]ll/i, "#e07a5f", "🛋️", () => t("Ingombranti", "Bulky waste")],
];
/** parole che dicono «rifiuti» anche senza il tipo («Sacco giallo», «Bidone blu», «Esporre i mastelli»): l'evento resta col suo titolo */
const RIF_GENERICO = /\bsacc(o|hi|hetto)\b|bidon|mastell|cassonett|esporre|conferiment|raccolta|rifiut|ecocentro|isola ecologica|\bbins?\b|\btonne\b|collection|abfuhr/i;
/** tipi di rifiuto scelti nella procedura «♻️ Imposta la raccolta» (0.8.7, LAYOUT.raccolta.tipi: { n, e, c }): un evento con quel titolo
    è quel tipo, col suo nome, icona e colore («Sacco giallo», «Multimateriale»…), anche se non somiglia a nessun tipo conosciuto */
const normTipo = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
export const tipoProprio = testo => { const s = normTipo(testo); return s ? (LAYOUT.raccolta?.tipi || []).find(x => normTipo(x.n) === s) || null : null; };
/** è il titolo di un ritiro? (un tipo di rifiuto, uno dei tipi della procedura o una parola da rifiuti) */
export const eRifiuto = testo => { const s = String(testo || ""); return !!tipoProprio(s) || TIPI_RIFIUTO.some(([re]) => re.test(s)) || RIF_GENERICO.test(s); };
/** il calendario ha un nome da rifiuti o viene da un'integrazione dei rifiuti (solo il primo controllo, senza guardare gli eventi) */
export const calNomeRifiuti = id => PIATT_RIFIUTI.includes(REG[id]?.platform) || RIFIUTI.test(id + " " + nm(id)) && !/promemoria|reminder|erinnerung|rappel|to.?do|attivit/i.test(id + " " + nm(id));
/** gli eventi dei prossimi 14 giorni dicono che è la raccolta? true / false, undefined mentre carica.
   Senza eventi decide il nome; con eventi serve almeno un ritiro vero. */
export function calEventiRifiuti(id) {
  const E = eventi([id], 14); if (E === undefined) return undefined;
  if (!E.length) return true;
  return E.some(e => eRifiuto(e.summary));
}
/** calendario della raccolta trovato da solo: nome da rifiuti e (quando sono arrivati) eventi da rifiuti */
export const calRaccoltaAuto = id => calNomeRifiuti(id) && calEventiRifiuti(id) !== false;
/** solo raccolta: tutti i suoi eventi sono ritiri (allora l'agenda automatica lo lascia fuori; un calendario misto resta nell'agenda) */
function soloRaccolta(id) {
  if (!calNomeRifiuti(id)) return false;
  const E = eventi([id], 14); if (E === undefined) return true;
  return E.every(e => eRifiuto(e.summary));
}
/* ---------- i ritiri restano nella scheda Raccolta (0.8.8.2, #24) ----------
   Un calendario della raccolta con anche altri eventi (un tipo che non conosco, «Riunione di condominio»…) resta nell'Agenda, ma i suoi ritiri
   no: li mostra già la scheda ♻️ Raccolta. Prima ci finivano anche loro e, passando quasi ogni giorno, prendevano i posti degli impegni veri
   («l'Agenda mostra sempre immondizia»). Gli stessi calendari della scheda Raccolta (fonti() di raccolta.js): scelti in ✏️ o trovati da soli. */
const calDellaRaccolta = () => { const w = LAYOUT.waste || {}; if (w.off) return []; return Array.isArray(w.calendars) ? w.calendars : ents("calendar").filter(calRaccoltaAuto); };
/** è un ritiro che la scheda Raccolta mostra già? */
export const ritiroInRaccolta = ev => !!ev?.cal && eRifiuto(ev.summary) && calDellaRaccolta().includes(ev.cal);
/** gli eventi per l'Agenda della Home, il salvaschermo e il riassunto: senza i ritiri della raccolta (undefined resta undefined mentre carica) */
export const perAgenda = E => Array.isArray(E) ? E.filter(e => !ritiroInRaccolta(e)) : E;
export const COLORI = ["#ff8a3d", "#4fb3ff", "#7bd88f", "#c792ea", "#ffd166", "#ff6b9a", "#5ee0d0", "#b0b8c8"];

/** calendari da mostrare: quelli scelti, altrimenti tutti tranne quelli che sono solo raccolta differenziata
    (anche quelli scelti a mano come fonte della raccolta in ♻️ ✏️) */
export function calendari() {
  const tutti = ents("calendar");
  if (Array.isArray(LAYOUT.calendars)) return LAYOUT.calendars.filter(id => S[id]);
  const scelti = Array.isArray(LAYOUT.waste?.calendars) && !LAYOUT.waste.off ? LAYOUT.waste.calendars : null;
  return tutti.filter(id => scelti ? !(scelti.includes(id) && soloRaccoltaEventi(id)) : !soloRaccolta(id));
}
/** per un calendario scelto a mano come raccolta: fuori dall'agenda solo se tutti i suoi eventi sono ritiri */
function soloRaccoltaEventi(id) { const E = eventi([id], 14); return E === undefined || E.every(e => eRifiuto(e.summary)); }
export const colore = id => LAYOUT.calColors?.[id] || COLORI[ents("calendar").indexOf(id) % COLORI.length] || COLORI[0];
export const puoScrivere = id => ((S[id]?.attributes.supported_features || 0) & 1) === 1;

const giorno0 = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const allDay = ev => String(ev.start).length <= 10;
export const inizio = ev => allDay(ev) ? new Date(ev.start + "T00:00:00") : new Date(ev.start);
export const fine = ev => allDay(ev) ? new Date(ev.end + "T00:00:00") : new Date(ev.end);

/** eventi dei calendari ids da oggi per `giorni` giorni, ordinati; undefined mentre carica */
export function eventi(ids, giorni = 7) {
  if (!ids.length) return [];
  const da = giorno0(), a = new Date(da.getTime() + giorni * 864e5);
  const key = "ev:" + ids.join(",") + ":" + giorni + ":" + da.toDateString();
  const r = cached(key, 5 * 60000, async () => {
    const res = await svcResp("calendar", "get_events", { start_date_time: da.toISOString(), end_date_time: a.toISOString() }, ids);
    return ids.flatMap(id => (res?.[id]?.events || []).map(ev => ({ ...ev, cal: id }))).sort((x, y) => inizio(x) - inizio(y));
  });
  return r;
}
/** l'evento cade (anche in parte) nel giorno d? */
export const nelGiorno = (ev, d) => { const g = giorno0(d), g2 = new Date(g.getTime() + 864e5); return inizio(ev) < g2 && fine(ev) > g; };
export const ora = ev => allDay(ev) ? t("tutto il giorno", "all day") : inizio(ev).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
export function nomeGiorno(d) {
  const g = giorno0(d), oggi = giorno0(), diff = Math.round((g - oggi) / 864e5);
  if (diff === 0) return t("Oggi", "Today");
  if (diff === 1) return t("Domani", "Tomorrow");
  const s = g.toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" });
  return s[0].toUpperCase() + s.slice(1);
}
