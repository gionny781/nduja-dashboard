/* 'Nduja Dashboard — 🏠 stanze doppie (0.8.5, #7), solo amministratori.
   Le stanze della plancia sono le AREE di Home Assistant: «Nascondi» le toglie solo dalla plancia. Qui si sistemano davvero:
   - «🔀 Unisci con…»: sposta dispositivi ed entità di questa area in un'altra (registro di Home Assistant:
     config/device_registry/update e config/entity_registry/update), con «Annulla»; poi propone di eliminare l'area rimasta vuota;
   - «🗑 Elimina stanza»: config/area_registry/delete, solo se l'area è vuota (altrimenti prima si sceglie dove spostare il contenuto).
   Prima di cambiare qualcosa la plancia chiede una copia di sicurezza delle sue scelte (copie.js) e, eliminando un'area, sposta sulla
   stanza che resta le scelte fatte per quella (nome, sensori, stanza nascosta, ordine…).
   Le stanze con il nome quasi uguale («Soggiorno» e «soggiorno 2») si segnalano da sole nella Home (✏️ Modifica) e nella procedura guidata. */
import { AREAS, FLOORS, ACT, t, esc, ws, toast, openSheet, closeSheet, render, isAdmin, sicuro, areasSorted, idsArea, nomeNorm, ricaricaRegistro } from "./core.js";
import { cambia } from "./edit.js";
import { copiaPrima } from "./copie.js";

/* ---------- nomi quasi uguali ---------- */
/** il nome «di base»: minuscole, senza accenti, numeri, punteggiatura e parole come «nuova», «copia», «vecchia» */
const base = n => nomeNorm(n).replace(/\b(\d+|nuov[oa]|vecchi[oa]|copia|copy|new|old|bis|ii|iii)\b/g, " ").replace(/\s+/g, "").trim();
/** distanza di modifica (Levenshtein) per nomi corti: «soggiorno» e «sogiorno» */
function distanza(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const nomeHA = a => AREAS[a]?.nameHA || AREAS[a]?.name || a;
/** due aree con il nome quasi uguale? */
export function simili(a, b) {
  if (a === b || !AREAS[a] || !AREAS[b]) return false;
  const x = base(nomeHA(a)), y = base(nomeHA(b));
  if (!x || !y) return false;
  return x === y || (x.length >= 6 && y.length >= 6 && distanza(x, y) <= 1);
}
/** coppie di stanze quasi uguali: [[a, b], …] (ognuna una volta) */
export function coppieSimili() {
  const A = areasSorted(true), out = [];
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) if (simili(A[i], A[j])) out.push([A[i], A[j]]);
  return out;
}
/** le stanze quasi uguali a una */
export const similiA = a => areasSorted(true).filter(b => simili(a, b));

/* ---------- cosa c'è dentro un'area (letto ogni volta da Home Assistant, anche dispositivi ed entità disattivati) ---------- */
async function contenuto(a) {
  const [dr, er] = await Promise.all([ws({ type: "config/device_registry/list" }), ws({ type: "config/entity_registry/list" })]);
  const disp = (dr || []).filter(d => d.area_id === a).map(d => d.id);
  const ent = (er || []).filter(e => e.area_id === a).map(e => e.entity_id);
  return { disp, ent };
}
const quanti = c => [c.disp.length ? t(`${c.disp.length} dispositiv${c.disp.length === 1 ? "o" : "i"}`, `${c.disp.length} device${c.disp.length === 1 ? "" : "s"}`) : "",
  c.ent.length ? t(`${c.ent.length} entità con la stanza scelta a mano`, `${c.ent.length} entit${c.ent.length === 1 ? "y" : "ies"} with their own room`) : ""].filter(Boolean).join(t(" e ", " and "));

/* ---------- le scelte della plancia: quelle dell'area che sparisce passano a quella che resta ---------- */
function spostaScelte(l, da, a) {
  const tog = L => Array.isArray(L) ? L.filter(x => x !== da) : L;
  l.hiddenAreas = tog(l.hiddenAreas); l.areaOrder = tog(l.areaOrder);
  if (l.areaNames) { delete l.areaNames[da]; if (!Object.keys(l.areaNames).length) delete l.areaNames; }
  if (l.sensors?.[da]) { if (a && !l.sensors[a]) l.sensors[a] = l.sensors[da]; delete l.sensors[da]; }
  if (l.rooms) for (const k in l.rooms) if (l.rooms[k] === da) { if (a) l.rooms[k] = a; else delete l.rooms[k]; }
  if (l.roomSens?.[da]) { if (a) { const x = l.roomSens[a] || {}, y = l.roomSens[da]; l.roomSens[a] = { ...(x.add || y.add ? { add: [...new Set([...(x.add || []), ...(y.add || [])])] } : {}), ...(x.hide || y.hide ? { hide: [...new Set([...(x.hide || []), ...(y.hide || [])])] } : {}) }; } delete l.roomSens[da]; }
  if (l.aria?.fuori) delete l.aria.fuori[da];
  if (l.aria?.muffa?.sens) { if (a && !l.aria.muffa.sens[a]) l.aria.muffa.sens[a] = l.aria.muffa.sens[da]; delete l.aria.muffa.sens[da]; }
}

/* ---------- finestre ---------- */
const ST = { a: null, passo: "", verso: null, c: null, fatto: null, lavoro: false, err: "" };
const testa = (titolo, sotto) => `<div class="sh-head"><div><h3>${titolo}</h3>${sotto ? `<div class="small muted">${sotto}</div>` : ""}</div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>`;
const nomeSt = a => esc(AREAS[a]?.name || a);
const piano = a => AREAS[a]?.floor && FLOORS[AREAS[a].floor] ? " · " + esc(FLOORS[AREAS[a].floor].name) : "";
const nota = () => `<p class="small muted st5n">💾 ${t("Prima faccio una copia di sicurezza delle scelte della plancia (Impostazioni → ↩️ Copie di sicurezza). L'area di Home Assistant invece, una volta eliminata, non torna con il ripristino: andrebbe ricreata a mano.", "First I make a safety copy of the dashboard's choices (Settings → ↩️ Safety copies). The Home Assistant area, once deleted, does not come back with a restore: it would have to be recreated by hand.")}</p>`;
function foglio() {
  const a = ST.a; if (!AREAS[a] && ST.passo !== "fatto") return testa("🏠", t("Questa stanza non c'è più.", "This room no longer exists."));
  if (ST.err) return testa("⚠️ " + t("Non riuscito", "Didn't work"), esc(ST.err)) + `<button class="btn" data-act="stIndietro">‹ ${t("Indietro", "Back")}</button>`;
  if (ST.passo === "scegli") {
    const sim = similiA(a), altre = areasSorted(true).filter(b => b !== a && !sim.includes(b));
    const riga = b => `<button class="pk1" data-act="stVerso" data-id="${esc(b)}"><span class="tx"><b>${nomeSt(b)}${piano(b)}</b><small>${idsArea(b).length} ${t("entità", "entities")}${sim.includes(b) ? " · " + t("nome quasi uguale", "almost the same name") : ""}</small></span><span class="plus">›</span></button>`;
    return testa("🔀 " + t("Unisci", "Merge") + " " + nomeSt(a), t(`Tutto quello che c'è in «${AREAS[a].name}» passa nella stanza che scegli.`, `Everything in «${AREAS[a].name}» moves to the room you choose.`))
      + (sim.length ? `<div class="fl1">✨ ${t("Probabilmente è un doppione di", "Probably a duplicate of")}</div><div class="pkl1">${sim.map(riga).join("")}</div>` : "")
      + `<div class="fl1">${sim.length ? t("Le altre stanze", "Other rooms") : t("Le stanze", "Rooms")}</div><div class="pkl1">${altre.map(riga).join("") || `<div class="empty">—</div>`}</div>`;
  }
  if (ST.passo === "conferma") {
    const b = ST.verso, c = ST.c;
    return testa("🔀 " + nomeSt(a) + " → " + nomeSt(b), "")
      + (!c ? `<div class="empty">${t("Guardo cosa c'è dentro…", "Checking what's inside…")}</div>`
        : `<div class="st5b"><div class="st5r"><span>${nomeSt(a)}</span><i>→</i><span>${nomeSt(b)}</span></div>
          <p>${c.disp.length || c.ent.length ? t(`Sposto in «${esc(AREAS[b].name)}» ${quanti(c)} di «${esc(AREAS[a].name)}». Le entità che seguono il loro dispositivo vengono con lui.`, `I'll move ${quanti(c)} from «${esc(AREAS[a].name)}» to «${esc(AREAS[b].name)}». Entities that follow their device go with it.`)
            : t(`«${esc(AREAS[a].name)}» è già vuota: non c'è niente da spostare.`, `«${esc(AREAS[a].name)}» is already empty: there's nothing to move.`)}</p>
          <p class="small muted">${t("Cambia anche in Home Assistant (Impostazioni → Aree). Dopo ti chiedo se eliminare la stanza rimasta vuota.", "It also changes in Home Assistant (Settings → Areas). Afterwards I'll ask whether to delete the room left empty.")}</p></div>
          <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn pri" data-act="stUnisci" ${ST.lavoro ? "disabled" : ""}>${ST.lavoro ? "⏳ " + t("Sposto…", "Moving…") : "🔀 " + (c.disp.length || c.ent.length ? t("Sposta tutto", "Move everything") : t("Avanti", "Next"))}</button><button class="btn" data-act="stIndietro">‹ ${t("Indietro", "Back")}</button></div>`)
      + nota();
  }
  if (ST.passo === "vuota") {
    const f = ST.fatto, b = ST.verso;
    return testa(f?.n ? "✓ " + t("Spostato", "Moved") : "🗑 " + nomeSt(a), f?.n ? t(`${f.n} spostat${f.n === 1 ? "o" : "i"} in «${AREAS[b]?.name || ""}».`, `${f.n} moved to «${AREAS[b]?.name || ""}».`) : "")
      + `<div class="st5b"><p>${t(`«${esc(AREAS[a].name)}» è vuota. Vuoi eliminarla?`, `«${esc(AREAS[a].name)}» is empty. Do you want to delete it?`)}</p>
        <p class="st5w">⚠️ ${t("L'area verrà eliminata anche da Home Assistant.", "The area will also be deleted from Home Assistant.")}${b ? " " + t(`Le scelte della plancia per questa stanza (nome, sensori, ordine…) passano a «${esc(AREAS[b]?.name || "")}».`, `The dashboard's choices for this room (name, sensors, order…) move to «${esc(AREAS[b]?.name || "")}».`) : ""}</p></div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn bad" data-act="stElimina" ${ST.lavoro ? "disabled" : ""}>${ST.lavoro ? "⏳ " + t("Elimino…", "Deleting…") : "🗑 " + t("Elimina", "Delete") + " «" + nomeSt(a) + "»"}</button>
        <button class="btn" data-act="sheetClose">${t("Lasciala vuota", "Leave it empty")}</button>
        ${f?.n ? `<button class="btn" data-act="stAnnulla">↶ ${t("Annulla lo spostamento", "Undo the move")}</button>` : ""}</div>` + nota();
  }
  if (ST.passo === "piena") {
    const c = ST.c;
    return testa("🗑 " + t("Elimina", "Delete") + " " + nomeSt(a), "")
      + `<div class="st5b"><p>${t(`In «${esc(AREAS[a].name)}» ci sono ancora ${quanti(c)}. Prima scegli dove spostarli: poi la elimino.`, `«${esc(AREAS[a].name)}» still has ${quanti(c)}. First choose where to move them: then I'll delete it.`)}</p></div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn pri" data-act="stScegli">🔀 ${t("Scegli dove spostarli", "Choose where to move them")}</button><button class="btn" data-act="sheetClose">${t("Lascia stare", "Never mind")}</button></div>`;
  }
  if (ST.passo === "controllo") return testa("🗑 " + nomeSt(a), "") + `<div class="empty">${t("Guardo cosa c'è dentro…", "Checking what's inside…")}</div>`;
  if (ST.passo === "fatto") return testa("✓ " + t("Stanza eliminata", "Room deleted"), esc(ST.fatto?.nome || "")) + `<p class="small muted">${t("È sparita anche da Home Assistant. Se ti serve di nuovo la crei in Impostazioni → Aree.", "It's gone from Home Assistant too. If you need it again, create it in Settings → Areas.")}</p><button class="btn" data-act="sheetClose">${t("Chiudi", "Close")}</button>`;
  return testa("🏠", "");
}
const apri = (a, passo) => { Object.assign(ST, { a, passo, verso: null, c: null, fatto: null, lavoro: false, err: "" }); openSheet(foglio); };
/** «🔀 Unisci con…» di una stanza */
export const unisci = a => apri(a, "scegli");
/** «🗑 Elimina stanza»: se è vuota chiede conferma, altrimenti prima fa scegliere dove spostare il contenuto */
export async function elimina(a) {
  apri(a, "controllo");
  try { const c = await contenuto(a); ST.c = c; ST.passo = c.disp.length || c.ent.length ? "piena" : "vuota"; }
  catch (e) { ST.err = e?.message || e?.code || "?"; }
  render();
}
Object.assign(ACT, {
  stUnisci: async () => {
    if (!isAdmin() || ST.lavoro) return;
    const a = ST.a, b = ST.verso, c = ST.c; if (!c || !AREAS[b]) return;
    ST.lavoro = true; render();
    const fatti = [];
    try {
      if (c.disp.length || c.ent.length) await copiaPrima("stanze");
      for (const d of c.disp) { await ws({ type: "config/device_registry/update", device_id: d, area_id: b }); fatti.push(["d", d]); }
      for (const e of c.ent) { await ws({ type: "config/entity_registry/update", entity_id: e, area_id: b }); fatti.push(["e", e]); }
      ST.fatto = { n: fatti.length, L: fatti, da: a }; ST.passo = "vuota";
    } catch (e) { ST.err = (e?.message || e?.code || "?") + (fatti.length ? " · " + t(`${fatti.length} già spostati`, `${fatti.length} already moved`) : ""); ST.fatto = { n: fatti.length, L: fatti, da: a }; }
    ST.lavoro = false; await ricaricaRegistro().catch(() => {}); render();
  },
  stAnnulla: async () => {
    const f = ST.fatto; if (!f?.L?.length || ST.lavoro) return;
    ST.lavoro = true; render();
    try { for (const [k, id] of f.L) await ws(k === "d" ? { type: "config/device_registry/update", device_id: id, area_id: f.da } : { type: "config/entity_registry/update", entity_id: id, area_id: f.da });
      toast("↶ " + t("Tutto com'era", "Back as it was")); closeSheet(); }
    catch (e) { ST.err = e?.message || e?.code || "?"; }
    ST.lavoro = false; await ricaricaRegistro().catch(() => {}); render();
  },
  stElimina: async el => {
    if (!isAdmin() || ST.lavoro) return;
    if (!sicuro(el, t("Tocca ancora per eliminarla", "Tap again to delete it"))) return;
    const a = ST.a, b = ST.verso, nome = AREAS[a]?.name || a;
    ST.lavoro = true; render();
    try {
      const c = await contenuto(a);
      if (c.disp.length || c.ent.length) { ST.lavoro = false; ST.c = c; ST.passo = "piena"; return render(); }   // nel frattempo qualcuno ha messo qualcosa dentro
      await copiaPrima("stanze");
      await ws({ type: "config/area_registry/delete", area_id: a });
      await cambia(l => spostaScelte(l, a, b && AREAS[b] ? b : null));
      ST.fatto = { nome }; ST.passo = "fatto";
    } catch (e) { ST.err = e?.message || e?.code || "?"; }
    ST.lavoro = false; await ricaricaRegistro().catch(() => {}); render();
  },
  stVerso: async el => { ST.verso = el.dataset.id; ST.passo = "conferma"; ST.c = null; render();
    try { ST.c = await contenuto(ST.a); } catch (e) { ST.err = e?.message || e?.code || "?"; } render(); },
  stScegli: () => { ST.passo = "scegli"; ST.err = ""; render(); },
  stIndietro: () => { ST.err = ""; ST.passo = ST.passo === "conferma" || !ST.verso ? "scegli" : ST.passo; ST.lavoro = false; render(); },
  stUnisciDa: el => unisci(el.dataset.id),
  stEliminaDa: el => elimina(el.dataset.id),
  /* dalla segnalazione delle stanze doppie: unisce la seconda nella prima, chiedendo conferma */
  stCoppia: el => { const [x, y] = el.dataset.id.split("|"); apri(y, "conferma"); ST.verso = x; contenuto(y).then(c => { ST.c = c; render(); }).catch(e => { ST.err = e?.message || "?"; render(); }); },
});

/** riquadro «stanze quasi uguali» (Home in ✏️ Modifica, procedura guidata): niente se non ce ne sono o se non sei amministratore */
export function avvisoDoppie() {
  if (!isAdmin()) return "";
  const C = coppieSimili(); if (!C.length) return "";
  /* resta la stanza con più cose dentro; l'altra si unisce a lei */
  const ord = ([x, y]) => idsArea(x).length >= idsArea(y).length ? [x, y] : [y, x];
  return `<div class="st5d"><b>🏠 ${t("Stanze che sembrano doppie", "Rooms that look duplicated")}</b>
    <p class="small muted">${t("Hanno quasi lo stesso nome in Home Assistant. «Nascondi» le toglie solo dalla plancia; unendole sparisce il doppione.", "They have almost the same name in Home Assistant. «Hide» only removes them from the dashboard; merging them removes the duplicate.")}</p>
    <div class="stack">${C.map(ord).map(([x, y]) => `<div class="li"><div class="tx"><b>${nomeSt(x)} · ${nomeSt(y)}</b><span>${idsArea(x).length} ${t("e", "and")} ${idsArea(y).length} ${t("entità", "entities")}</span></div>
      <button class="btn sm" data-act="stCoppia" data-id="${esc(x)}|${esc(y)}">🔀 ${t("Unisci in", "Merge into")} «${nomeSt(x)}»</button></div>`).join("")}</div></div>`;
}
