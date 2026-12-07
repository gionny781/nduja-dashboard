/* Luci: riepilogo (quante accese e dove, «Spegni tutto», scene di luce), poi le stanze per piano con le tessere grandi di luce.js.
   Con ✏️ Modifica: ＋ luci nascoste e interruttori che comandano una luce, ✕ toglie, trascina (o ◀ ▶) per l'ordine, ✏️ nome, stanza e icona. */
import { S, AREAS, FLOORS, ACT, LAYOUT, UI, t, LOC, esc, nm, nmHA, ok, attr, ents, allEnts, areaOf, areasSorted, luci, luciContate, lightsOn, luciComando,
  isLightGroup, isLightSwitch, membriLuce, deviceClass, lightTile, card, empty, page, isAdmin, openSheet, closeSheet, render, myHA, menoMoto } from "../core.js";
import { cambia, mostra, scegli } from "../edit.js";
import { luciPerStanza, iconaPiccola, svgLuce, iconaAuto, coloreDi } from "../luce.js";
import { TRASCINA } from "../trascina.js";
import { rqBtn, rqCls, rqAvvolgi } from "../misure.js";

const nomeStanza = a => a === "_" ? t("Senza stanza", "No room") : AREAS[a]?.name || a;

/* ---------- scene di luce: quelle che comandano luci (o di Hue), o con un nome da luce ---------- */
const LUCE_NOME = /luc[ei]|light|lamp|relax|lettur|reading|notte|night|cena|dinner|film|movie|tv|cinema|romant|soft|soffus|bright|dim|giorno|day|sera|evening|party|festa|concentra|focus|energ|tramonto|sunset|alba/i;
/** scene trovate da sole */
function sceneAuto() {
  const L = new Set(luci());
  return ents("scene", id => { const E = attr(id, "entity_id");
    if (Array.isArray(E)) return E.some(x => x.startsWith("light.") || L.has(x));
    return attr(id, "is_hue_scene") === true || LUCE_NOME.test(nm(id)); });
}
/** scene del riepilogo: quelle trovate da sole, meno quelle tolte, più quelle aggiunte in ✏️ Modifica (LAYOUT.lightScenes = { add, hide }) */
const scConf = () => LAYOUT.lightScenes || {};
function sceneLuce() {
  const c = scConf(), via = new Set(c.hide || []);
  return [...new Set([...sceneAuto().filter(id => !via.has(id)), ...(c.add || []).filter(id => S[id])])].sort((a, b) => nm(a).localeCompare(nm(b), LOC));
}
/** cambia le scene del riepilogo; liste vuote si cancellano */
const scSet = (fn, msg) => cambia(l => { const c = JSON.parse(JSON.stringify(l.lightScenes || {})); fn(c);
  for (const k of ["add", "hide"]) if (!(c[k] || []).length) delete c[k]; if (Object.keys(c).length) l.lightScenes = c; else delete l.lightScenes; }, msg);

/* ---------- riepilogo in alto ---------- */
function riepilogo() {
  const C = luciContate(), on = C.filter(id => S[id].state === "on"), dove = {};
  on.forEach(id => { const a = areaOf(id) && AREAS[areaOf(id)] ? areaOf(id) : "_"; dove[a] = (dove[a] || 0) + 1; });
  const zone = [...areasSorted().filter(a => dove[a]), ...(dove._ ? ["_"] : [])], SC = sceneLuce();
  const frase = on.length ? t(`${on.length === 1 ? "accesa" : "accese"} su ${C.length}`, `on of ${C.length}`) : t(`tutte spente · ${C.length} luc${C.length === 1 ? "e" : "i"}`, `all off · ${C.length} light${C.length === 1 ? "" : "s"}`);
  /* il riepilogo prende il colore medio delle luci accese */
  const C3 = on.map(coloreDi).filter(Boolean), media = C3.length ? [0, 1, 2].map(i => Math.round(C3.reduce((s, c) => s + c[i], 0) / C3.length)).join(",") : "";
  return `<section class="card span3 lu1 ${media ? "acc" : ""}" ${media ? `style="--lr:${media}"` : ""}>
    <div class="lu1a"><div class="lu1n"><b>${on.length}</b><span>${frase}</span></div>
      <div class="lu1d" aria-hidden="true">${on.slice(0, 24).map(id => iconaPiccola(id)).join("")}</div>
      ${on.length ? `<button class="btn warm lu1x" data-act="lightsOff">⏻ ${t("Spegni tutto", "Turn everything off")}</button>` : ""}</div>
    ${zone.length ? `<div class="lu1z">${zone.map(a => `<button data-act="luVai" data-id="${a}"><b>${dove[a]}</b>${esc(nomeStanza(a))}</button>`).join("")}</div>` : ""}
    ${UI.edit ? sceneEd(SC) : SC.length ? `<div class="lu1s"><span class="small muted">🎬 ${t("Scene", "Scenes")}</span>${SC.map(id => `<button class="btn sm" data-act="toggle" data-id="${id}">${esc(nm(id))}</button>`).join("")}</div>` : ""}
  </section>`;
}
/* ✏️ Modifica: ✕ toglie una scena dal riepilogo, ＋ ne aggiunge una qualsiasi, ↩︎ rimette quelle tolte */
function sceneEd(SC) {
  const via = (scConf().hide || []).filter(id => S[id]);
  return `<div class="lu1s"><span class="small muted">🎬 ${t("Scene", "Scenes")}</span>${SC.map(id => `<button class="btn sm" data-act="luScDel" data-id="${id}" title="${t("Togli dal riepilogo", "Remove from the summary")}">${esc(nm(id))} ✕</button>`).join("")}
      <button class="btn sm" data-act="luScAdd">＋ ${t("Scena", "Scene")}</button>${via.map(id => `<button class="btn sm" data-act="luScShow" data-id="${id}">↩︎ ${esc(nm(id))}</button>`).join("")}</div>
    <p class="small muted" style="margin:8px 0 0">${t("Le scene che comandano luci le trovo da sole (anche dal nome: «Relax», «Cena», «Film»…). ✕ toglie quelle che non c'entrano, ＋ aggiunge qualsiasi scena.", "Scenes that control lights are found automatically (also by name: «Relax», «Dinner», «Movie»…). ✕ removes the wrong ones, ＋ adds any scene.")}</p>`;
}

/* ---------- tessere, con i comandi di modifica ---------- */
function tesseraEd(id, L, i) {
  const html = lightTile(id);
  if (!UI.edit) return rqAvvolgi("luci", id, html);   // misura scelta in ✏️ (0.8.12, misure.js): piccola di partenza
  return `<div class="ed1 ${rqCls("luci", id)}" data-tri="${id}">${html}<div class="edb">${rqBtn("luci", id, "s", nm(id))}
    <button data-act="luMove" data-id="${id}" data-v="-1" ${i > 0 ? "" : "disabled"} aria-label="${t("Sposta prima", "Move earlier")}">◀</button><button data-act="luMove" data-id="${id}" data-v="1" ${i < L.length - 1 ? "" : "disabled"} aria-label="${t("Sposta dopo", "Move later")}">▶</button>
    <button data-act="edItem" data-id="${id}" data-page="${isLightSwitch(id) ? "lu:sw" : ""}" aria-label="${t("Modifica", "Edit")}">✏️</button><button data-act="edDel" data-id="${id}" data-page="${isLightSwitch(id) ? "lu:sw" : ""}" aria-label="${t("Togli", "Remove")}">✕</button></div></div>`;
}
const aggiungi = (a = "", big = false) => UI.edit ? `<button class="add1 ${big ? "wide1" : ""}" data-act="luAdd" data-area="${a === "_" ? "" : a}"><span>＋</span>${t("Aggiungi luce", "Add light")}</button>` : "";
function stanza(a, L) {
  const on = a === "#g" ? L.filter(id => S[id].state === "on").length : lightsOn(a === "_" ? null : a).filter(id => a !== "_" || !areaOf(id) || !AREAS[areaOf(id)]).length;
  const destra = (UI.edit && a !== "_" && a !== "#g" ? `<button class="btn sm" data-act="rmEdit" data-id="${a}">✏️ ${t("Stanza", "Room")}</button>` : "")
    + (UI.edit ? "" : on ? `<button class="btn sm" data-act="luStanza" data-id="${a}" data-v="0">${t("Spegni", "Turn off")}</button>`
      : L.some(id => ok(id)) ? `<button class="btn sm" data-act="luStanza" data-id="${a}" data-v="1">${t("Accendi", "Turn on")}</button>` : "");
  return `<section class="card lu2 ${L.length > 4 ? "span2" : ""}" id="lu-${esc(a)}"><div class="ch"><h2>${a === "#g" ? "▦ " + t("Gruppi", "Groups") : esc(nomeStanza(a))} ${on ? `<span class="tag warn">${on}</span>` : ""}</h2>${destra}</div>
    <div class="rqc"><div class="lts2" ${UI.edit ? `data-tr="luci" data-trc="${esc(a)}"` : ""}>${L.map((id, i) => tesseraEd(id, L, i)).join("")}${a !== "#g" ? aggiungi(a) : ""}</div></div></section>`;
}

function pagina() {
  const tutte = luci();
  if (!tutte.length) return `<div class="g">${card("💡 " + t("Luci", "Lights"), (UI.edit ? "" : empty(t("Nessuna luce: premi ✏️ Modifica in alto per aggiungerne.", "No lights: press ✏️ Edit at the top to add some."))) + aggiungi("", true))}</div>`;
  const { stanze, gruppi } = luciPerStanza(), piani = Object.keys(FLOORS).length > 1;
  const zone = [...areasSorted().filter(a => stanze[a]), ...(stanze._ ? ["_"] : [])];
  let piano;
  const blocchi = zone.map(a => {
    const f = a === "_" ? "_" : AREAS[a].floor || "_";
    const intest = piani && f !== piano ? `<div class="fl1 span3 lu2f">${esc(FLOORS[f]?.name || t("Altre", "Other"))}</div>` : ""; piano = f;
    return intest + stanza(a, stanze[a]);
  });
  return `<div class="g g3">${riepilogo()}${gruppi.length ? stanza("#g", gruppi) : ""}${blocchi.join("")}
    ${UI.edit ? `<section class="card span3">${aggiungi("", true)}<p class="small muted" style="margin-top:10px">${t("Trascina una luce per cambiarle posto (o usa ◀ ▶), ✏️ nome, stanza e icona, ✕ toglie la luce dalla plancia. Con ＋ ritrovi le luci tolte e puoi aggiungere gli interruttori che comandano una luce. I gruppi di luci raccolgono da soli le loro luci: le trovi tenendo premuto sul gruppo.", "Drag a light to move it (or use ◀ ▶), ✏️ name, room and icon, ✕ removes the light from the dashboard. With ＋ you get back removed lights and can add switches that control a light. Light groups gather their own lights: press and hold the group to see them.")}</p></section>` : ""}</div>`;
}

/* ---------- ＋ aggiungi: luci tolte e interruttori che comandano una luce ---------- */
const AG = { area: "", q: "" };
const SEMBRA_LUCE = /luc[ei]|light|lamp|lampad|faret|spot|\bled\b|_led|strip|striscia|plafon|abat|piantana|applique|neon|insegna|illumin|chandelier|ceiling/i;
function foglioAggiungi() {
  const q = AG.q.toLowerCase(), cerca = id => !q || (nm(id) + " " + id + " " + (AREAS[areaOf(id)]?.name || "")).toLowerCase().includes(q);
  const vis = new Set(ents("light")), tolte = allEnts("light").filter(id => !vis.has(id) && cerca(id)).sort((a, b) => nm(a).localeCompare(nm(b), LOC));
  const sw = allEnts("switch", id => !isLightSwitch(id)).filter(cerca).map(id => ({ id, p: SEMBRA_LUCE.test(id + " " + nmHA(id)) ? 2 : deviceClass(id) === "switch" ? 1 : 0 }))
    .filter(x => q || x.p > 0).sort((a, b) => b.p - a.p || (areaOf(b.id) === AG.area) - (areaOf(a.id) === AG.area) || nm(a.id).localeCompare(nm(b.id), LOC));
  const altri = q ? 0 : allEnts("switch", id => !isLightSwitch(id)).length - sw.length;
  const riga = (id, extra, tipo) => `<button class="pk1 ${extra ? "sug1" : ""}" data-act="luPick" data-id="${id}" data-v="${tipo}">
    <span class="ic lu6">${svgLuce(iconaAuto(id))}</span><span class="tx"><b>${esc(nm(id))}</b><small>${extra ? `<em>${extra}</em> · ` : ""}${esc(AREAS[areaOf(id)]?.name || t("senza stanza", "no room"))} · ${esc(id)}</small></span>
    <span class="st">${ok(id) ? (S[id].state === "on" ? t("accesa", "on") : t("spenta", "off")) : t("non raggiungibile", "unavailable")}</span><span class="plus">＋</span></button>`;
  return `<div class="sh-head"><div><h3>＋ ${t("Aggiungi luce", "Add light")}</h3><div class="small muted">${t("Tocca per aggiungere. Puoi aggiungerne più di una.", "Tap to add. You can add more than one.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <input id="lu1q" class="pk1q" type="search" placeholder="🔍 ${t("Cerca per nome o stanza…", "Search by name or room…")}" value="${esc(AG.q)}" autocomplete="off">
    ${tolte.length ? `<div class="fl1">💡 ${t("Luci non mostrate", "Lights not shown")}</div><div class="pkl1">${tolte.map(id => riga(id, "", "light")).join("")}</div>` : ""}
    ${sw.length ? `<div class="fl1">🔌 ${t("Interruttori che comandano una luce", "Switches that control a light")}</div><div class="small muted" style="margin:-4px 2px 8px">${t("Diventano luci: escono da Prese e compaiono qui, con l'icona che scegli. Con ✕ tornano tra le prese.", "They become lights: they leave Plugs and show up here, with the icon you choose. ✕ puts them back in Plugs.")}</div>
      <div class="pkl1">${sw.map(x => riga(x.id, x.p === 2 ? "✨ " + t("sembra una luce", "looks like a light") : x.p === 1 ? t("interruttore", "switch") : "", "sw")).join("")}</div>` : ""}
    ${altri > 0 ? `<p class="small muted" style="margin-top:10px">${t(`Altri ${altri} interruttori e prese: cerca per nome per trovarli.`, `${altri} more switches and plugs: search by name to find them.`)}</p>` : ""}
    ${!tolte.length && !sw.length ? `<div class="empty">${q ? t("Nessun risultato.", "No results.") : t("Ci sono già tutte le luci.", "All the lights are already here.")}</div>` : ""}`;
}
document.addEventListener("input", e => { if (e.target.id === "lu1q") { AG.q = e.target.value; render(); } });

Object.assign(ACT, {
  luVai: el => { const s = document.getElementById("lu-" + el.dataset.id); if (s) s.scrollIntoView({ behavior: menoMoto() ? "auto" : "smooth", block: "start" }); },
  luStanza: el => { const a = el.dataset.id, on = el.dataset.v === "1";
    const L = a === "#g" ? luciPerStanza().gruppi : luciContate(a === "_" ? null : a).filter(id => a !== "_" || !areaOf(id) || !AREAS[areaOf(id)]);
    const da = L.filter(id => ok(id) && (S[id].state === "on") !== on); if (da.length) luciComando(da, on); },
  luScDel: el => { const id = el.dataset.id; scSet(c => { if ((c.add || []).includes(id)) c.add = c.add.filter(x => x !== id); if (sceneAuto().includes(id)) c.hide = [...new Set([...(c.hide || []), id])]; }, "✕ " + nm(id)); },
  luScShow: el => { const id = el.dataset.id; scSet(c => { c.hide = (c.hide || []).filter(x => x !== id); }, "↩︎ " + nm(id)); },
  luScAdd: () => scegli({ titolo: "🎬 " + t("Scena nel riepilogo delle luci", "Scene in the lights summary"), sotto: t("Qualsiasi scena di Home Assistant.", "Any Home Assistant scene."), auto: false, attuale: null,
    filtro: id => id.startsWith("scene.") && !sceneLuce().includes(id),
    onPick: id => id && scSet(c => { c.add = [...new Set([...(c.add || []), id])]; c.hide = (c.hide || []).filter(x => x !== id); }, "＋ " + nm(id)) }),
  luAdd: el => { Object.assign(AG, { area: el.dataset.area || "", q: "" }); openSheet(foglioAggiungi); },
  luPick: el => { const id = el.dataset.id, sw = el.dataset.v === "sw";
    cambia(l => { if (sw) l.lightSwitches = [...new Set([...(l.lightSwitches || []), id])]; mostra(l, id, { area: AG.area }); }, "＋ " + nm(id)); },
  luMove: el => { const id = el.dataset.id, d = +el.dataset.v, { stanze, gruppi } = luciPerStanza();
    const R = [...(Object.values(stanze).find(L => L.includes(id)) || (gruppi.includes(id) ? gruppi : []))], i = R.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= R.length) return; [R[i], R[j]] = [R[j], R[i]];
    cambia(l => { l.lightOrder = [...R, ...(l.lightOrder || []).filter(x => !R.includes(x) && S[x])]; }); },
});
/* trascina una luce dentro la sua stanza (✏️ Modifica): stesso ordine di ◀ ▶ (LAYOUT.lightOrder) */
TRASCINA.luci = { nome: nm, salva: ({ ids }) => cambia(l => { l.lightOrder = [...ids, ...(l.lightOrder || []).filter(x => !ids.includes(x) && S[x])]; }) };
/* ✕ o «Togli» su un interruttore usato come luce: torna tra le prese, non sparisce dalla plancia */
const edDel0 = ACT.edDel;
ACT.edDel = el => {
  if (el.dataset.page !== "lu:sw") return edDel0(el);
  const id = el.dataset.id; if (UI.sheet) closeSheet();
  cambia(l => { l.lightSwitches = (l.lightSwitches || []).filter(x => x !== id); }, "🔌 " + nm(id) + t(" torna tra le prese", " is back in Plugs"));
};

/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Accendi, spegni e regola tutte le luci, stanza per stanza, con i colori e le scene.", "Turn on, off and dim every light, room by room, with colours and scenes."),
  serve: t("Una luce in Home Assistant, oppure una presa o un interruttore che comanda una luce.", "A light in Home Assistant, or a plug or switch that drives a light."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps."), t("Una luce attaccata a una presa o a un interruttore smart: apri Luci → ✏️ Modifica → ＋ e sceglila.", "A light on a smart plug or switch: open Lights → ✏️ Edit → ＋ and pick it.")],
  link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]] };
page("luci", { richiede: RICHIEDE, title: t("Luci", "Lights"), short: t("Luci", "Lights"), icon: "💡", order: 10, editable: true, show: () => luci().length > 0 || isAdmin(), badge: () => lightsOn().length > 0, render: pagina });
