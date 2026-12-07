/* Prese e dispositivi: prese e interruttori, tapparelle (se non c'è la pagina Tapparelle), ventilatori, TV, serrature, robot… divisi per stanza. */
import { AREAS, PAGES, LAYOUT, VISTE, ACT, t, esc, ents, isLightSwitch, areaOf, areasSorted, entityRow, card, empty, page, UI, isAdmin, utenteCfg, myHA, ordina, nm, nmHA } from "../core.js";
import { item, addBtn, presaLuce, cambia } from "../edit.js";
import { TRASCINA, salvaOrdine } from "../trascina.js";
import { schede, attrSchede, scelteSchede, rqVoce, rqGriglia } from "../misure.js";

const DOM = ["switch", "cover", "fan", "lock", "humidifier", "valve", "siren", "input_boolean"];
/* le zone dell'irrigazione (e gli switch delle sue integrazioni) stanno nella pagina Irrigazione, se c'è e non è spenta */
function zoneIrrigazione() {
  try { return PAGES.irrigazione?.show() && LAYOUT.pages?.irrigazione !== false && utenteCfg().pages?.irrigazione !== false ? new Set(VISTE.irrTutte()) : new Set(); } catch { return new Set(); }
}
/* la rete ospiti e le accensioni dei server (Wake on LAN) stanno nella pagina Rete, se c'è e non è spenta */
function comandiRete() {
  try { return PAGES.rete?.show() && LAYOUT.pages?.rete !== false && utenteCfg().pages?.rete !== false && VISTE.reteMostrati ? VISTE.reteMostrati() : new Set(); } catch { return new Set(); }
}
/* purificatori e umidificatori stanno nella pagina Aria, se c'è e non è spenta */
function aria() { try { return VISTE.ariaDisp ? VISTE.ariaDisp() : new Set(); } catch { return new Set(); } }
/* la valvola dell'acqua sta nella pagina Acqua e gas, se c'è e non è spenta */
function acqua() { try { return VISTE.acquaDisp ? VISTE.acquaDisp() : new Set(); } catch { return new Set(); } }
/* tapparelle e tende stanno nella pagina Tapparelle, se c'è e non è spenta */
function tapparelle() {
  try { return PAGES.tapparelle?.show() && LAYOUT.pages?.tapparelle !== false && utenteCfg().pages?.tapparelle !== false && VISTE.tapTutte ? new Set(VISTE.tapTutte()) : new Set(); } catch { return new Set(); }
}
const tutti = () => { const Z = zoneIrrigazione(), R = comandiRete(), T = tapparelle(), A = aria(), Q = acqua(); return ordina(DOM.flatMap(d => ents(d)).filter(id => !isLightSwitch(id) && !Z.has(id) && !R.has(id) && !T.has(id) && !A.has(id) && !Q.has(id)), "dispositivi"); };   // gli interruttori scelti come luci stanno nella pagina Luci; l'ordine si sceglie trascinando in ✏️ Modifica
TRASCINA.dispositivi = { nome: nm, salva: ({ ids }) => salvaOrdine("dispositivi", tutti(), ids) };
/* prese con un nome da luce (0.8.1): un suggerimento discreto per spostarle tra le Luci, da chiudere per sempre (LAYOUT.nonLuce) */
const NOME_LUCE = /\bluc[ei]\b|light|lamp|lampad|lampion|\bfar[oi]\b|faret|esterno|esterna|outdoor|giardino|garden|insegna|\bled\b|_led\b|neon|plafon|abat.?jour|piantana|applique|strip|striscia|illumin|portico|porch/i;
const sembraLuce = id => id.startsWith("switch.") && isAdmin() && !(LAYOUT.nonLuce || []).includes(id) && NOME_LUCE.test(id + " " + nmHA(id) + " " + nm(id));
const suggerimento = id => UI.edit || !sembraLuce(id) ? "" : `<div class="pl2"><span>💡 ${t("Sembra una luce: spostala tra le Luci?", "Looks like a light: move it to Lights?")}</span>
  <button class="btn sm" data-act="prLuce" data-id="${id}">${t("Sposta", "Move")}</button><button class="pl2x" data-act="prNoLuce" data-id="${id}" aria-label="${t("Non è una luce: non chiederlo più", "Not a light: don't ask again")}" title="${t("Non è una luce: non chiederlo più", "Not a light: don't ask again")}">✕</button></div>`;
ACT.prLuce = el => presaLuce(el.dataset.id, true);
ACT.prNoLuce = el => { const id = el.dataset.id; cambia(l => { l.nonLuce = [...new Set([...(l.nonLuce || []), id])]; }, t("Ok, non te lo chiedo più. Puoi sempre farlo dalla ✏️ della presa.", "Ok, I won't ask again. You can always do it from the plug's ✏️.")); };
function pagina() {
  const L = tutti(), g = {};
  L.forEach(id => (g[areaOf(id) && AREAS[areaOf(id)] ? areaOf(id) : "_"] = g[areaOf(id) && AREAS[areaOf(id)] ? areaOf(id) : "_"] || []).push(id));
  const zone = [...areasSorted().filter(a => g[a]), ...(g._ ? ["_"] : [])];
  /* 0.8.12: ogni stanza è una scheda (si sposta, si allarga, si nasconde) e ogni presa ha la sua misura: grande di partenza (la riga di sempre),
     media su due colonne, piccola come tessera (comando in alto, nome sotto) */
  const nomeZona = a => a === "_" ? t("Senza stanza", "No room") : AREAS[a].name;
  const S1 = zone.map(a => ["z:" + a, "🔌 " + nomeZona(a), card(esc(nomeZona(a)), rqGriglia("dispositivi", g[a].map(id => rqVoce("dispositivi", id, entityRow(id), "l", nm(id)) + suggerimento(id)).join("") + addBtn(DOM, { area: a === "_" ? "" : a })))]);
  return `<div class="g g3"${attrSchede("dispositivi")}>
    ${!L.length ? card("🔌 " + t("Prese e dispositivi", "Plugs and devices"), empty(UI.edit ? t("Premi ＋ per aggiungere il primo.", "Press ＋ to add the first one.") : t("Nessun dispositivo: premi ✏️ Modifica in alto per aggiungerne.", "No devices: press ✏️ Edit at the top to add some.")), { cls: "span3" }) : ""}
    ${schede("dispositivi", S1)}
    ${UI.edit ? `<section class="card span3">${addBtn(DOM, { big: true, label: t("Aggiungi presa o dispositivo", "Add plug or device") })}
      <p class="small muted" style="margin:10px 0 0;line-height:1.45">📐 ${t("Su ogni dispositivo P, M, G cambia la misura (piccolo: si affiancano). Le stanze si allargano con ↔, si abbassano con ↕ e si trascinano dalla barra arancione.", "On each device S, M, L changes the size (small: they sit side by side). Rooms widen with ↔, shrink with ↕ and are dragged by their orange bar.")}</p>
      ${scelteSchede("dispositivi") || LAYOUT.riquadri?.dispositivi ? `<button class="btn sm" data-act="skReset" data-p="dispositivi" data-t="dispositivi" style="margin-top:10px">↺ ${t("Ordine, schede e misure di partenza", "Default order, cards and sizes")}</button>` : ""}</section>` : ""}
  </div>`;
}
/* cosa serve per avere questa pagina («✨ Cosa puoi aggiungere», aggiungi.js) */
const RICHIEDE = {
  cosa: t("Prese, interruttori, ventilatori, serrature e gli altri dispositivi di casa, divisi per stanza.", "Plugs, switches, fans, locks and your other devices, by room."),
  serve: t("Una presa o un interruttore smart, un ventilatore, una serratura o un altro dispositivo da accendere e spegnere.", "A smart plug or switch, a fan, a lock or another device to turn on and off."),
  passi: [t("Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione: cerca la marca o il sistema del dispositivo e segui i passi.", "Settings → Devices & services → ＋ Add integration: search for the device's brand or system and follow the steps.")], link: [[t("Aggiungi un'integrazione", "Add an integration"), myHA("integrations")]] };
page("dispositivi", { richiede: RICHIEDE, title: t("Prese e dispositivi", "Plugs and devices"), short: t("Prese", "Plugs"), icon: "🔌", order: 30, editable: true,
  show: () => tutti().length > 0 || isAdmin(), badge: () => false, render: pagina });
