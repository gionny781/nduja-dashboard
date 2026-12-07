/* Momenti: pulsanti che fanno più cose insieme («Esco», «Notte», «Buongiorno»…).
   Si costruiscono come le azioni delle automazioni e si salvano in Home Assistant come script
   (così funzionano anche da Alexa, Google, automazioni). In Home c'è la scheda «Momenti». */
import { S, ACT, CHG, LAYOUT, UI, VISTE, t, esc, nm, card, svc, toast, openSheet, closeSheet, render, isAdmin, api, etichettaNduja } from "./core.js";
import { cambia } from "./edit.js";
import { TRASCINA } from "./trascina.js";
import { editorAzioni, azioniHA, usaModello } from "./pages/automazioni.js";

const elenco = () => (LAYOUT.momenti || []).filter(m => m && m.id);
const PRONTI = () => [
  { nome: t("Esco", "Leaving"), icona: "🚪", azioni: [{ tipo: "off", entita: [] }] },
  { nome: t("Notte", "Night"), icona: "🌙", azioni: [{ tipo: "off", entita: [] }] },
  { nome: t("Buongiorno", "Good morning"), icona: "☀️", azioni: [{ tipo: "on", entita: [] }] },
  { nome: t("Film", "Movie"), icona: "🎬", azioni: [{ tipo: "off", entita: [] }] },
];
const ICONE = ["🚪", "🌙", "☀️", "🎬", "🍽️", "🛋️", "🏃", "🛏️", "🏖️", "🎉", "📚", "🧘", "🔒", "💡", "🔥", "❄️", "🎵", "👶", "🐶", "🚗"];

let M = null, nuovo = false;
const scriptId = m => "script." + m.id;
function scheda() {
  return `<div class="sh-head"><div><h3>${esc(M.icona || "✨")} ${nuovo ? t("Nuovo momento", "New moment") : esc(M.nome)}</h3><div class="small muted">${t("Un pulsante che fa tutte queste cose insieme. Si salva in Home Assistant come script.", "One button doing all of these at once. Saved in Home Assistant as a script.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${nuovo ? `<div class="vr1" style="margin-bottom:8px">${PRONTI().map((p, i) => `<button data-act="moPronto" data-i="${i}">${p.icona} ${esc(p.nome)}</button>`).join("")}</div>` : ""}
    <label class="fld1"><span>${t("Nome", "Name")}</span><input type="text" value="${esc(M.nome || "")}" data-chg="moF" data-k="nome" placeholder="${t("Esco di casa", "Leaving home")}"></label>
    <div class="ico1" style="margin-top:8px">${ICONE.map(ic => `<button class="${M.icona === ic ? "on" : ""}" data-act="moIco" data-v="${ic}">${ic}</button>`).join("")}</div>
    <div class="fl1">${t("Cosa fa", "What it does")}</div>${editorAzioni(M)}${scenariTapparelle()}
    <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap"><button class="btn pri" data-act="moSave">💾 ${t("Salva", "Save")}</button>${!nuovo ? `<button class="btn bad" data-act="moDel">🗑 ${t("Elimina", "Delete")}</button>` : ""}</div>`;
}
/* gli scenari della pagina Tapparelle (script «'Nduja»): un tocco e diventano un'azione del momento */
function scenariTapparelle() {
  const L = VISTE.tapScenari?.() || []; if (!L.length) return "";
  const usati = new Set(M.azioni.filter(a => a.tipo === "scena").flatMap(a => a.entita || []));
  return `<div class="fl1">🪟 ${t("Scenari delle tapparelle", "Covers scenes")}</div><div class="vr1">${L.map(x => `<button class="${usati.has(x.id) ? "on" : ""}" data-act="moTapp" data-id="${x.id}" aria-pressed="${usati.has(x.id)}">${esc(x.icona || "🪟")} ${esc(x.nome)}</button>`).join("")}</div>
    <div class="small muted" style="margin-top:6px">${t("Tocca per aggiungerlo (o toglierlo) dal momento.", "Tap to add it to (or remove it from) the moment.")}</div>`;
}
const apri = () => { usaModello(M, () => openSheet(scheda)); openSheet(scheda); };
CHG.moF = el => { M[el.dataset.k] = el.value; };

/* in ✏️ Modifica i momenti si trascinano per cambiarne l'ordine (vale per tutta la casa) */
TRASCINA.momenti = { nome: id => elenco().find(m => m.id === id)?.nome || "",
  salva: ({ ids }) => cambia(l => { l.momenti = (l.momenti || []).map((m, i) => [m, ids.indexOf(m?.id), i]).sort((a, b) => (a[1] < 0 ? 1e6 : a[1]) - (b[1] < 0 ? 1e6 : b[1]) || a[2] - b[2]).map(x => x[0]); }) };
/** i momenti come pulsanti piccoli, dentro il saluto della Home (0.8.12: ⚙️ del saluto → «Momenti») */
export const momentiBottoni = () => elenco().map((m, i) => `<button class="btn sm ${S[scriptId(m)]?.state === "on" ? "on" : ""}" data-act="moRun" data-i="${i}">${esc(m.icona || "✨")} ${esc(m.nome)}</button>`).join("");
export function momentiCard() {
  const L = elenco();
  if (!L.length && !isAdmin()) return "";
  return card("✨ " + t("Momenti", "Moments"), `<div class="mo1" ${UI.edit && isAdmin() ? `data-tr="momenti"` : ""}>${L.map((m, i) => `<button class="mob1 ${S[scriptId(m)]?.state === "on" ? "on" : ""}" data-act="moRun" data-i="${i}" data-tri="${esc(m.id)}"><span>${esc(m.icona || "✨")}</span><b>${esc(m.nome)}</b>${UI.edit && isAdmin() ? `<i data-act="moEdit" data-i="${i}">✏️</i>` : ""}</button>`).join("")}
    ${isAdmin() && (UI.edit || !L.length) ? `<button class="mob1 add" data-act="moNew" data-trfine><span>＋</span><b>${t("Nuovo momento", "New moment")}</b></button>` : ""}</div>
    ${!L.length ? `<div class="small muted" style="margin-top:8px">${t("Esempi: «Esco» spegne tutte le luci e inserisce l'allarme; «Notte» abbassa le tapparelle e spegne la TV.", "E.g. «Leaving» turns off every light and arms the alarm; «Night» closes the covers and turns off the TV.")}</div>` : ""}`, { right: isAdmin() && L.length && !UI.edit ? `<button class="btn sm" data-act="moGestisci">✏️</button>` : "" });
}

Object.assign(ACT, {
  moRun: (el, e) => { if (e?.target?.dataset?.act === "moEdit") return; const m = elenco()[+el.dataset.i];
    svc("script", "turn_on", {}, { entity_id: scriptId(m) }).then(() => toast(`${m.icona || "✨"} ${m.nome}`)); },
  moEdit: (el, e) => { e?.stopPropagation?.(); M = JSON.parse(JSON.stringify(elenco()[+el.dataset.i])); nuovo = false; apri(); },
  moGestisci: () => { UI.edit = true; render(true); },
  moNew: () => { M = { id: "nduja_" + Date.now().toString(36), nome: "", icona: "✨", azioni: [{ tipo: "off", entita: [] }] }; nuovo = true; apri(); },
  moPronto: el => { const p = PRONTI()[+el.dataset.i]; Object.assign(M, JSON.parse(JSON.stringify(p))); render(); },
  moIco: el => { M.icona = el.dataset.v; render(); },
  moTapp: el => { const id = el.dataset.id, A = M.azioni, c = A.find(a => a.tipo === "scena" && (a.entita || []).includes(id));
    if (c) { c.entita = c.entita.filter(x => x !== id); if (!c.entita.length) A.splice(A.indexOf(c), 1); if (!A.length) A.push({ tipo: "off", entita: [] }); }
    else { const vuota = A.length === 1 && !(A[0].entita || []).length ? 0 : -1; const az = { tipo: "scena", entita: [id] }; if (vuota === 0) A[0] = az; else A.push(az); }
    render(); },
  moSave: async () => {
    if (!M.nome?.trim()) return toast(t("Scrivi un nome", "Write a name"), true);
    const seq = azioniHA(M); if (!seq.length) return toast(t("Scegli almeno un'azione con i dispositivi", "Choose at least one action with devices"), true);
    try {
      await api("POST", "/api/config/script/config/" + encodeURIComponent(M.id), { alias: (M.icona ? M.icona + " " : "") + M.nome, description: t("Momento creato con 'Nduja Dashboard", "Moment created with 'Nduja Dashboard"), sequence: seq, mode: "restart" });
      if (nuovo) { const sid = scriptId(M); etichettaNduja(() => S[sid] ? sid : null); }   // nuovo: etichetta «'Nduja»
      const m = M; await cambia(l => { const L = (l.momenti || []).filter(x => x.id !== m.id); const i = (l.momenti || []).findIndex(x => x.id === m.id); if (i < 0) L.push(m); else L.splice(i, 0, m); l.momenti = L; });
      closeSheet(); toast("💾 " + M.nome);
    } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e), true); }
  },
  moDel: async () => {
    if (!confirm(t("Eliminare questo momento?", "Delete this moment?"))) return;
    const id = M.id;
    try { await api("DELETE", "/api/config/script/config/" + encodeURIComponent(id)); } catch {}
    await cambia(l => { l.momenti = (l.momenti || []).filter(x => x.id !== id); }); closeSheet();
  },
});
