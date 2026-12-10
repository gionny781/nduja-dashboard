/* 🧾 Bolletta vera · 📄 leggi la bolletta con l'IA · 📬 resoconto del mese · 🗂 mesi passati · ⚡ Energy Report (0.8.25), per la pagina Energia.
   L'idea del resoconto viene da Energy Report (github.com/issu-lab/energy-report): qui c'è solo l'idea, il codice è nostro.
   - ⚙️ Contatore e bolletta → «Come è fatta la tua bolletta» (amministratori): rete e oneri, quota potenza, accise con l'esenzione, IVA, altre voci;
     la stima della bolletta le usa tutte («Finora» → lo scontrino voce per voce) e il prezzo medio vero va nei costi dei riquadri.
   - «📄 Leggi la bolletta»: un PDF o una foto alla tua IA (energia.py, bolletta_ia): tornano solo prezzi e quote, si controllano e poi si salvano.
   - «🗂 Mesi passati»: gli ultimi 12 periodi chiusi calcolati da Home Assistant (energia.py, energia_mesi), con la bolletta vera accanto e il CSV.
   - «📬 Resoconto del mese»: lo manda Home Assistant alle 8:00 del giorno della bolletta ai destinatari scelti (energia.py).
   - Energy Report, se c'è: una riga con il suo costo del mese e la previsione.
   La pagina Energia passa le sue funzioni in BOL.x (niente import circolari). Scelte di tutta la casa in LAYOUT.energy (vedi energia.py). */
import { S, REG, ACT, CHG, LAYOUT, UI, VISTE, t, LOC, IT, esc, fnum, nm, ok, val, ws, cached, uncache, card, openSheet, closeSheet, render, isAdmin, toast, manca } from "./core.js";
import { cambia } from "./edit.js";
import { costoBolletta, vociDi, conVoci, prezzoVariabile, impegnataDi } from "./bollettacalc.js";
import { iaConImmagini, nomeIA } from "./camextra.js";
import { funzione, rigaFunzione, pulsante, IA_IMMAGINI } from "./integrazioni.js";

export const BOL = { x: null, D: null };
const X = () => BOL.x;
const EC = () => LAYOUT.energy || {};
const euro = v => X().euro(v), kwhTx = v => X().kwhTx(v);
/** €/kWh: le medie con 3 decimali, i prezzi letti o scelti con 4 */
const eKwh = (v, max = 3) => v == null ? "—" : X().euro3(v, max) + "/kWh";
const nVal = v => { if (v == null || v === "") return null; const x = parseFloat(String(v).replace(",", ".")); return isFinite(x) ? x : null; };

/* ================= 🧾 la stima del periodo di adesso ================= */
/** finora (quote in proporzione ai giorni passati) e a fine periodo, voce per voce */
export function stimaPeriodo(D) {
  if (!D || D.carico) return null;
  const x = X(), cfg = EC(), fasce = x.prezzoModo() === "fasce", P = x.prezzoF(), pu = x.prezzoUnico();
  const tot = (D.pf - D.pb) / 864e5, passati = Math.max(.25, (D.ora - D.pb) / 864e5), k = tot / passati, frac = Math.min(1, passati / tot);
  const Fk = { 1: D.F[1] * k, 2: D.F[2] * k, 3: D.F[3] * k };
  const finora = costoBolletta(cfg, D.pbKwh, fasce ? null : pu, frac, fasce ? D.F : null, fasce ? P : null);
  const prev = costoBolletta(cfg, D.pbKwh * k, fasce ? null : pu, 1, fasce ? Fk : null, fasce ? P : null);
  return { finora, prev, k, kPrev: D.pbKwh * k, frac, fasce };
}
/** €/kWh medio vero (tutte le voci ÷ kWh, dalla previsione a fine periodo); senza voci né quote è il prezzo dell'energia */
export function prezzoMedioVero(D) {
  const s = stimaPeriodo(D);
  if (s?.prev && s.kPrev >= 1) return s.prev.medio;
  return X().prezzoMedio(D);
}
/** €/kWh di un kWh in più (consumo di base, risparmio del sole) */
export const prezzoKwhInPiu = D => prezzoVariabile(EC(), D ? X().prezzoMedio(D) : X().prezzoUnico());

export function cardBolletta(D) {
  if (!D || D.carico) return "";
  BOL.D = D;
  const s = stimaPeriodo(D), c = s.finora, p = s.prev, fine = new Date(D.pf.getTime() - 864e5), modo = X().prezzoModo(), q = vociDi(EC()).quota;
  return card("🧾 " + t("Stima della bolletta", "Bill estimate") + (D.prese ? " · " + t("parziale", "partial") : ""), `<div class="og68">
      ${c ? `<button class="bl1f" data-act="bolScontrino" aria-label="${esc(t("Finora, voce per voce", "So far, item by item"))}"><small>${t("Finora", "So far")} <span class="bl1v">${t("voce per voce", "itemised")} ›</span></small><b>${euro(c.totale)}</b><span class="en9s">${kwhTx(D.pbKwh)}</span></button>`
        : `<div><small>${t("Finora", "So far")}</small><b>${kwhTx(D.pbKwh)}</b></div>`}
      <div><small>${t("A fine periodo", "By period end")}</small><b class="en9p">≈ ${p ? euro(p.totale) : kwhTx(s.kPrev)}</b>${p ? `<span class="en9s">≈ ${kwhTx(s.kPrev)}</span>` : ""}</div></div>
    <div class="small muted" style="margin-top:8px">${t("Periodo dal ", "Period from ")}${D.pb.toLocaleDateString(LOC, { day: "numeric", month: "short" })} ${t("al ", "to ")}${fine.toLocaleDateString(LOC, { day: "numeric", month: "short" })}
      · ${t("previsione dalla media dei giorni passati", "forecast from the average of past days")}${conVoci(EC()) ? ` · ${t("con tutte le voci della bolletta", "with every bill item")}${p?.medio ? ` (${eKwh(p.medio)} ${t("in media", "on average")})` : ""}` : q ? ` · ${t("con ", "with ")}${euro(q)} ${t("di quota fissa", "fixed fee")}` : ""}.
      ${!c ? t(" Per i costi imposta il prezzo in ⚙️.", " For costs set the price in ⚙️.") : modo === "fasce" ? t(" Prezzi per fascia.", " Prices per band.") : modo === "sensore" ? t(" Al prezzo di adesso del sensore.", " At the sensor's current price.") : ""}
      ${c && !conVoci(EC()) && isAdmin() ? `<br>💡 ${t("Rete, oneri, accise e IVA non ci sono ancora: aggiungili in ⚙️ (o fai leggere la bolletta all'IA) per una stima come quella vera.", "Grid, charges, excise and VAT aren't there yet: add them in ⚙️ (or let the AI read your bill) for an estimate like the real one.")}` : ""}
      ${D.prese ? `<br>🧺 <b>${t("Parziale", "Partial")}</b>: ${t("solo gli elettrodomestici misurati, non tutta la casa.", "only the metered appliances, not the whole house.")}` : ""}</div>
    ${cardER()}`, { right: X().cfgBtn() });
}

/* lo «scontrino»: le voci come nella bolletta */
const VOCI = () => [["energia", t("Energia", "Energy")], ["rete", t("Rete e oneri", "Grid and charges")], ["quota", t("Quota fissa", "Fixed fee")], ["quotaPot", t("Quota potenza", "Power fee")],
  ["accise", t("Accise", "Excise")], ["iva", t("IVA", "VAT")], ["altre", t("Altre voci", "Other items")]];
function dettaglioVoce(k, kwh, mesi, x) {
  const V = vociDi(EC()), m = mesi < .999 ? " × " + fnum(mesi, 2) + t(" mesi", " months") : "";
  if (k === "energia") return x.fasce ? t("per fascia", "per band") : x.pu != null ? `${fnum(kwh, 0)} kWh × ${eKwh(x.pu, 4)}` : "";
  if (k === "rete") return `${fnum(kwh, 0)} kWh × ${eKwh(V.rete, 4)}`;
  if (k === "quota") return euro(V.quota) + t(" al mese", " a month") + m;
  if (k === "quotaPot") return `${euro(V.quotaPot)} × ${fnum(impegnataDi(EC()), 1)} kW` + m;
  if (k === "accise") return V.esente ? `(${fnum(kwh, 0)} − ${fnum(V.esente * mesi, 0)} ${t("esenti", "exempt")}) × ${eKwh(V.accise, 4)}` : `${fnum(kwh, 0)} kWh × ${eKwh(V.accise, 4)}`;
  if (k === "iva") return fnum(V.iva, V.iva % 1 ? 1 : 0) + "%";
  if (k === "altre") return t("fuori IVA", "no VAT") + m;
  return "";
}
/** tabella voce per voce: colonne = [{ titolo, c (costoBolletta), kwh, mesi }] */
export function scontrino(col, x = {}) {
  const vis = VOCI().filter(([k]) => k === "energia" || col.some(o => o.c && o.c[k] > .0049));
  return `<table class="bl1t"><thead><tr><th></th>${col.map(o => `<th>${esc(o.titolo)}</th>`).join("")}</tr></thead><tbody>
    ${vis.map(([k, n]) => `<tr><td>${n}${col.length === 1 || col.every(o => dettaglioVoce(k, o.kwh, o.mesi, x) === dettaglioVoce(k, col[0].kwh, col[0].mesi, x)) ? `<small>${esc(dettaglioVoce(k, col[0].kwh, col[0].mesi, x))}</small>` : ""}</td>${col.map(o => `<td>${o.c ? euro(o.c[k]) : "—"}</td>`).join("")}</tr>`).join("")}
    <tr class="tot"><td>${t("Totale", "Total")}</td>${col.map(o => `<td>${o.c ? euro(o.c.totale) : "—"}</td>`).join("")}</tr>
    <tr class="med"><td>${t("Prezzo medio", "Average price")}<small>${t("totale ÷ kWh", "total ÷ kWh")}</small></td>${col.map(o => `<td>${o.c?.medio ? eKwh(o.c.medio) : "—"}</td>`).join("")}</tr></tbody></table>`;
}
function schedaScontrino() {
  const D = BOL.D, s = stimaPeriodo(D);
  const top = `<div class="sh-head"><div><h3>🧾 ${t("La tua bolletta, voce per voce", "Your bill, item by item")}</h3><div class="small muted">${t("Stima del periodo di adesso", "Estimate of the current period")}</div></div><button class="x" data-act="sheetClose">×</button></div>`;
  if (!s?.finora) return top + `<p class="small muted">${t("Imposta il prezzo dell'energia in ⚙️ Contatore e bolletta.", "Set the energy price in ⚙️ Meter and bill.")}</p>`;
  const x = { fasce: s.fasce, pu: X().prezzoUnico() };
  return top + scontrino([{ titolo: t("Finora", "So far"), c: s.finora, kwh: D.pbKwh, mesi: s.frac }, { titolo: t("A fine periodo ≈", "Period end ≈"), c: s.prev, kwh: s.kPrev, mesi: 1 }], x)
    + `<p class="small muted" style="margin-top:10px">${t(`Finora: i kWh dal ${D.pb.toLocaleDateString(LOC, { day: "numeric", month: "long" })} e le quote fisse per i giorni passati (${Math.round(s.frac * 100)}% del periodo). A fine periodo: la media dei giorni passati per tutto il periodo.`, `So far: kWh since ${D.pb.toLocaleDateString(LOC, { day: "numeric", month: "long" })} and the fixed fees for the days gone by (${Math.round(s.frac * 100)}% of the period). Period end: the average of past days over the whole period.`)}
      ${s.fasce ? " " + t("L'energia è per fascia: F1, F2 e F3 ai loro prezzi.", "Energy is per band: F1, F2 and F3 at their prices.") : ""} ${t("È una stima: la bolletta vera può avere conguagli, sconti o bonus.", "It's an estimate: the real bill may have adjustments, discounts or bonuses.")}</p>
    ${isAdmin() ? `<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-act="enCnt">⚙️ ${t("Cambia le voci", "Change the items")}</button></div>` : ""}`;
}

ACT.bolScontrino = () => openSheet(schedaScontrino);

/* ================= ⚙️ «Come è fatta la tua bolletta» (dentro ⚙️ Contatore e bolletta) ================= */
const LIM = { rete: [0, 10], quotaPot: [0, 1000], accise: [0, 10], esenteKwh: [0, 10000], iva: [0, 100], altre: [0, 10000] };
export function sezioneVoci() {
  const E = EC(), sim = X().simbolo(), num = (k, ph, st = "0.0001", extra = "") => `<input type="number" inputmode="decimal" step="${st}" min="0" value="${esc(E[k] ?? "")}" data-chg="bolNum" data-k="${k}" placeholder="${esc(ph)}" ${extra}>`;
  const V = vociDi(E);
  return `<div class="en2 bl1c"><b>🧾 ${t("Come è fatta la tua bolletta", "How your bill is made")}</b><small class="muted"> ${t("Tutto facoltativo: copia le voci dalla tua bolletta (i prezzi sono nella pagina del dettaglio). Vuoto = non c'è.", "All optional: copy the items from your bill (prices are on the detail page). Empty = not there.")}</small>
      ${lettura()}
      <div class="bl1g">
        <label class="fld1"><span>${t("Rete e oneri", "Grid and charges")} (${sim}/kWh)</span>${num("rete", "0.048")}<em>${t("trasporto, contatore, oneri di sistema: si somma all'energia", "transport, meter, system charges: added to the energy")}</em></label>
        <label class="fld1"><span>${t("Quota potenza", "Power fee")} (${sim}/kW ${t("al mese", "a month")})</span>${num("quotaPot", "1.95", "0.01")}<em>× ${fnum(impegnataDi(E), 1)} kW ${t("di potenza impegnata", "contracted power")}${V.quotaPot ? " = " + euro(V.quotaPot * impegnataDi(E)) + t(" al mese", " a month") : ""}</em></label>
        <label class="fld1"><span>${t("Accise", "Excise")} (${sim}/kWh)</span>${num("accise", "0.0227")}<em>${t("l'imposta sull'energia", "the energy tax")}</em></label>
        <label class="fld1"><span>${t("IVA", "VAT")} (%)</span>${num("iva", "10", "1", 'max="100"')}<em>${t("in Italia 10% per la casa, 22% per gli altri usi; vuoto = 0", "in Italy 10% for homes, 22% for other uses; empty = 0")}</em></label>
        <label class="fld1"><span>${t("Altre voci", "Other items")} (${sim} ${t("al mese", "a month")})</span>${num("altre", "0", "0.01")}<em>${t("canone TV, servizi: fuori IVA", "TV licence, services: no VAT")}</em></label>
      </div>
      <label class="row bl1ck"><input type="checkbox" data-chg="bolEsente" ${E.esente ? "checked" : ""}> <span>${t("Casa di residenza: accise esenti sui primi kWh del mese", "Main residence: excise-free on the first kWh of the month")}</span></label>
      ${E.esente ? `<label class="fld1" style="max-width:220px"><span>${t("kWh esenti al mese", "Exempt kWh a month")}</span>${num("esenteKwh", "150", "1")}</label>` : ""}
      <small class="muted">${t("In Italia, per la casa di residenza, di solito le prime 150 kWh al mese sono esenti dalle accise (con potenza fino a 3 kW e consumi non troppo alti): controlla la tua bolletta. La quota fissa e il giorno di inizio stanno nel prezzo qui sopra.", "In Italy, for the main residence, the first 150 kWh a month are usually excise-free (up to 3 kW and not-too-high consumption): check your bill. The fixed fee and the start day are with the price above.")}</small>
      ${(() => { const D = BOL.D, s = D ? stimaPeriodo(D) : null; return s?.prev ? `<div class="bl1r">🧾 ${t("Con queste voci questo periodo fa ≈ ", "With these items this period comes to ≈ ")}<b>${euro(s.prev.totale)}</b> (${eKwh(s.prev.medio)})</div>` : ""; })()}</div>
    ${sezioneResoconto()}`;
}
CHG.bolNum = el => { const k = el.dataset.k, v = nVal(el.value), [lo, hi] = LIM[k] || [0, 1e6];
  if (v != null && (v < lo || v > hi)) { el.value = EC()[k] ?? ""; return toast(t(`Valore tra ${lo} e ${hi}`, `Value between ${lo} and ${hi}`), true); }
  X().salvaC(e => { if (v == null) delete e[k]; else e[k] = v; }, "💾 " + t("Salvato", "Saved")); };
CHG.bolEsente = el => X().salvaC(e => { if (el.checked) e.esente = true; else delete e.esente; });

/* ================= 📄 leggi la bolletta (IA) ================= */
funzione("bollettaIA", { pagina: "energia", paginaNome: () => t("Energia · ⚙️ Contatore e bolletta", "Energy · ⚙️ Meter and bill"), icona: "📄", ord: 15.3, integ: IA_IMMAGINI,
  titolo: () => t("Leggi la bolletta con l'IA", "Read the bill with AI"),
  cosa: () => t("Carichi il PDF o una foto della bolletta e la tua IA ne legge prezzi e quote: li controlli e li salvi, senza copiarli a mano.", "You upload the bill's PDF or a photo and your AI reads its prices and fees: you check them and save, without copying them by hand."),
  testo: () => t("📄 Leggi la bolletta: la tua IA legge prezzi e quote dal PDF o da una foto, tu li controlli e li salvi.", "📄 Read the bill: your AI reads prices and fees from the PDF or a photo, you check and save them."),
  passi: () => [t("Poi in Energia → ⚙️ Contatore e bolletta → «📄 Leggi la bolletta». I PDF li leggono Anthropic, Google Gemini e OpenAI; con Ollama carica una foto della pagina dei prezzi.", "Then in Energy → ⚙️ Meter and bill → «📄 Read the bill». PDFs are read by Anthropic, Google Gemini and OpenAI; with Ollama upload a photo of the prices page.")],
  manca: () => !iaConImmagini().length });
const LB = { fase: "", errore: "", tipo: "", v: null, usa: {}, mod: {}, ia: null, salvaB: true };
function lettura() {
  if (!isAdmin()) return "";
  const L = iaConImmagini();
  if (!L.length) return `<div class="bl1ia">${rigaFunzione("bollettaIA") || `<span class="small muted">📄 ${t("«Leggi la bolletta»: serve un'IA di Home Assistant che accetta allegati, come Google Gemini, OpenAI, Anthropic o Ollama, con il suo «AI Task» (Home Assistant 2025.8 o dopo). Quando c'è, il pulsante compare da solo.", "«Read the bill»: it needs a Home Assistant AI that accepts attachments, such as Google Gemini, OpenAI, Anthropic or Ollama, with its «AI Task» (Home Assistant 2025.8 or later). Once there is one, the button appears by itself.")}</span>`}</div>`;
  return `<div class="bl1ia"><button class="btn pri" data-act="bolLeggi">📄 ${t("Leggi la bolletta", "Read the bill")}</button><span class="small muted">${t("La tua IA legge prezzi e quote da un PDF o da una foto; li controlli tu prima di salvarli.", "Your AI reads prices and fees from a PDF or a photo; you check them before saving.")}</span></div>`;
}
const iaLB = () => { const L = iaConImmagini(), c = LB.ia || EC().ia; return L.includes(c) ? c : L[0] || null; };
/* i campi letti → le scelte della plancia: [chiave in LAYOUT.energy, nome, valore proposto, valore di adesso, unità] */
function proposte() {
  const v = LB.v || {}, E = EC(), F = X().prezzoF(), conPerdite = p => p == null ? null : +(p * (1 + (v.perdite_pct || 0) / 100) + (v.dispacciamento || 0)).toFixed(5);
  const sim = X().simbolo(), fasce = v.prezzo_f1 != null && v.prezzo_f2 != null && v.prezzo_f3 != null;
  const R = [];
  if (fasce) [1, 2, 3].forEach(i => R.push(["f" + i, `${t("Energia", "Energy")} F${i}`, conPerdite(v["prezzo_f" + i]), F[i], sim + "/kWh"]));
  else R.push(["prezzo", t("Energia", "Energy"), conPerdite(v.prezzo_energia), X().prezzoUnico(), sim + "/kWh"]);
  R.push(["rete", t("Rete e oneri", "Grid and charges"), v.rete_oneri ?? null, nVal(E.rete), sim + "/kWh"], ["quota", t("Quota fissa", "Fixed fee"), v.quota_fissa_mese ?? null, nVal(E.quota), sim + t("/mese", "/month")],
    ["quotaPot", t("Quota potenza", "Power fee"), v.quota_potenza_kw_mese ?? null, nVal(E.quotaPot), sim + "/kW"], ["impegnata", t("Potenza impegnata", "Contracted power"), v.potenza_impegnata_kw ?? null, impegnataDi(E), "kW"],
    ["accise", t("Accise", "Excise"), v.accise ?? null, nVal(E.accise), sim + "/kWh"], ["iva", t("IVA", "VAT"), v.iva_pct ?? null, nVal(E.iva), "%"],
    ["altre", t("Altre voci", "Other items"), v.altre_mese ?? null, nVal(E.altre), sim + t("/mese", "/month")],
    ["giornoBolletta", t("Giorno di inizio", "Start day"), v.giorno_inizio != null && v.giorno_inizio <= 28 ? Math.round(v.giorno_inizio) : null, nVal(E.giornoBolletta) ?? 1, ""]);
  return { R, fasce };
}
/** il mese dell'archivio a cui va la bolletta letta: quello che contiene l'inizio del periodo fatturato */
const meseLetto = () => { const d = LB.v?.inizio_periodo; if (!d) return null; const [y, m, g] = d.split("-").map(Number), B = X().giornoBolletta(); const a = new Date(y, m - 1, g); const s = a.getDate() >= B ? a : new Date(y, m - 2, B); return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}`; };
function schedaLeggi() {
  const L = iaConImmagini(), ia = iaLB();
  const top = `<div class="sh-head"><div><h3>📄 ${t("Leggi la bolletta", "Read the bill")}</h3><div class="small muted">${ia ? "✨ " + esc(nomeIA(ia)) : ""}</div></div><button class="x" data-act="sheetClose">×</button></div>`;
  const priv = `<p class="small muted bl1p">🔒 ${t("All'IA chiedo solo prezzi, quote, potenza, periodo, kWh e totale: nome, codice fiscale, indirizzo, POD e codici cliente non li chiedo e non li salvo. Il file passa da Home Assistant e si cancella appena letto. L'IA vede comunque tutto il documento: se non ti fidi, fotografa solo la pagina dei prezzi.", "I ask the AI only for prices, fees, power, period, kWh and total: name, tax code, address, POD and customer codes are neither asked for nor saved. The file goes through Home Assistant and is deleted as soon as it's read. The AI still sees the whole document: if you'd rather not, photograph just the prices page.")}</p>`;
  if (!ia) return top + (rigaFunzione("bollettaIA") || `<p class="small muted">${t("Serve un'IA di Home Assistant che accetta allegati.", "You need a Home Assistant AI that accepts attachments.")}</p>`);
  const scegliIA = L.length > 1 ? `<div class="pkt1" style="margin-bottom:8px">${L.map(x => `<button class="${x === ia ? "act" : ""}" data-act="bolIA" data-v="${esc(x)}">🤖 ${esc(nomeIA(x))}</button>`).join("")}</div>` : "";
  const carica = `<label class="pi1up bl1up ${LB.fase === "lavora" ? "dis" : ""}"><input type="file" accept="application/pdf,image/*" data-chg="bolFile" ${LB.fase === "lavora" ? "disabled" : ""}><span class="ic">📄</span><span class="tx"><b>${LB.fase === "lavora" ? t("L'IA sta leggendo…", "The AI is reading…") : LB.v ? t("Leggi un'altra bolletta", "Read another bill") : t("Carica il PDF o una foto della bolletta", "Upload the bill's PDF or a photo")}</b><span>${LB.fase === "lavora" ? t("Di solito ci vogliono 10–40 secondi.", "It usually takes 10–40 seconds.") : t("PDF, JPG o PNG. Va bene anche uno screenshot della pagina con i prezzi.", "PDF, JPG or PNG. A screenshot of the prices page is fine too.")}</span></span></label>`;
  const err = LB.errore ? `<div class="gr1err">⚠️ ${esc(LB.errore)}</div>` : "";
  if (!LB.v) return top + scegliIA + carica + err + priv;
  const { R, fasce } = proposte(), letti = R.filter(r => r[2] != null);
  const vv = k => LB.mod[k] ?? (R.find(r => r[0] === k)?.[2] ?? "");
  const righe = R.map(([k, n, nuovo, adesso, u]) => `<tr class="${nuovo == null ? "no" : ""}"><td><label class="bl1u"><input type="checkbox" data-chg="bolUsa" data-k="${k}" ${nuovo != null && LB.usa[k] !== false ? "checked" : ""} ${nuovo == null ? "disabled" : ""}> ${esc(n)}</label></td>
      <td class="ad">${adesso != null && adesso !== "" ? fnum(+adesso, +adesso % 1 ? (+adesso < 1 ? 4 : 2) : 0) : "—"}</td>
      <td>${nuovo != null ? `<input type="number" step="any" inputmode="decimal" value="${esc(vv(k))}" data-chg="bolMod" data-k="${k}" aria-label="${esc(n)}">` : `<span class="muted">${t("non letto", "not read")}</span>`}<small>${esc(u)}</small></td></tr>`).join("");
  const v = LB.v, comp = (v.perdite_pct || v.dispacciamento) && (v.prezzo_energia != null || fasce) ? `<p class="small muted">⚙️ ${t("Energia = prezzo letto", "Energy = price read")}${v.perdite_pct ? ` + ${fnum(v.perdite_pct, 1)}% ${t("di perdite", "losses")}` : ""}${v.dispacciamento ? ` + ${eKwh(v.dispacciamento)} ${t("di dispacciamento", "dispatching")}` : ""}.</p>` : "";
  const mk = meseLetto(), arch = v.kwh_fatturati != null && v.totale_euro != null && mk ? `<label class="row bl1ck"><input type="checkbox" data-chg="bolSalvaB" ${LB.salvaB ? "checked" : ""}> <span>🗂 ${t("Metti nei mesi passati", "Add to past months")}: <b>${esc(nomeMese(mk))}</b> · ${kwhTx(v.kwh_fatturati)} · ${euro(v.totale_euro)}${v.mesi_periodo > 1 ? ` · ${fnum(v.mesi_periodo, 0)} ${t("mesi", "months")}` : ""}${v.consumi_stimati ? " · " + t("consumi stimati", "estimated reading") : ""}</span></label>` : "";
  return top + `<p class="small">${letti.length ? t(`Ho letto ${letti.length} voci. Controllale e correggile se serve: si salvano solo quelle con la spunta, quando premi «Salva».`, `I read ${letti.length} items. Check and fix them if needed: only the ticked ones are saved, when you press «Save».`) : t("Non ho trovato prezzi in questo file. Prova con una foto nitida della pagina con il dettaglio dei costi.", "I found no prices in this file. Try a sharp photo of the page with the cost details.")}</p>
    <table class="bl1t bl1e"><thead><tr><th></th><th>${t("Adesso", "Now")}</th><th>${t("Letto", "Read")}</th></tr></thead><tbody>${righe}</tbody></table>
    ${comp}${v.giorno_inizio > 28 ? `<p class="small muted">📅 ${t("Il periodo inizia il ", "The period starts on the ")}${fnum(v.giorno_inizio, 0)}: ${t("la plancia arriva al 28, sceglilo tu in ⚙️.", "the dashboard goes up to the 28th, pick it yourself in ⚙️.")}</p>` : ""}${arch}
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn pri" data-act="bolSalvaLetti" ${letti.length || arch ? "" : "disabled"}>💾 ${t("Salva", "Save")}</button><button class="btn" data-act="bolLettiVia">${t("Lascia stare", "Discard")}</button></div>
    ${err}${carica}${priv}`;
}
ACT.bolLeggi = () => { LB.fase = ""; LB.errore = ""; openSheet(schedaLeggi); };
ACT.bolIA = el => { LB.ia = el.dataset.v; render(); };
ACT.bolLettiVia = () => { Object.assign(LB, { v: null, usa: {}, mod: {}, errore: "" }); closeSheet(); };
CHG.bolUsa = el => { LB.usa[el.dataset.k] = el.checked; };
CHG.bolMod = el => { LB.mod[el.dataset.k] = el.value; };
CHG.bolSalvaB = el => { LB.salvaB = el.checked; };
/** una foto: raddrizzata e senza i dati della foto (EXIF, posizione), al massimo 2400 px; un PDF così com'è */
async function prepara(f) {
  const MB = 1024 * 1024;
  if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) { if (f.size > 10 * MB) throw new Error(t("PDF troppo grande (al massimo 10 MB)", "PDF too big (10 MB at most)")); return { b: f, pdf: true }; }
  const url = URL.createObjectURL(f);
  try {
    const im = new Image(); await new Promise((a, b) => { im.onload = a; im.onerror = b; im.src = url; }).catch(() => { throw new Error(t("non riesco ad aprire questa immagine: prova con un JPG o un PNG", "can't open this image: try a JPG or a PNG")); });
    const k = Math.min(1, 2400 / Math.max(im.naturalWidth || 1, im.naturalHeight || 1)), W = Math.max(1, Math.round((im.naturalWidth || 1600) * k)), H = Math.max(1, Math.round((im.naturalHeight || 1200) * k));
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, W, H); cx.drawImage(im, 0, 0, W, H);
    const b = await new Promise(r => cv.toBlob(r, "image/jpeg", .88)); if (!b) throw new Error(t("immagine non valida", "invalid image"));
    return { b, pdf: false };
  } finally { URL.revokeObjectURL(url); }
}
const b64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ko; r.readAsDataURL(blob); });
CHG.bolFile = async el => {
  const f = el.files?.[0]; el.value = ""; if (!f || LB.fase === "lavora") return;
  const ia = iaLB(); if (!ia) return;
  Object.assign(LB, { fase: "lavora", errore: "", tipo: "" }); render();
  let pdf = false;
  try {
    const P = await prepara(f); pdf = P.pdf;
    const r = await ws({ type: "nduja_dashboard/bolletta_ia", entity_id: ia, file: await b64(P.b) });
    Object.assign(LB, { v: r?.valori || {}, tipo: r?.tipo || "", usa: {}, mod: {}, salvaB: true });
    if (!Object.keys(LB.v).length) LB.errore = t("L'IA non ha trovato niente da leggere.", "The AI found nothing to read.");
  } catch (e) {
    const m = e?.message || e?.code || String(e);
    LB.errore = e?.code === "unknown_command" ? t("Riavvia Home Assistant: l'aggiornamento ha aggiunto la lettura della bolletta.", "Restart Home Assistant: the update added bill reading.")
      : pdf ? t("La tua IA non è riuscita a leggere il PDF: carica una foto o uno screenshot della pagina con i prezzi. ", "Your AI couldn't read the PDF: upload a photo or a screenshot of the prices page. ") + "(" + m + ")"
      : e?.code === "no_media" ? t("Home Assistant non ha una cartella dei media, che serve per passare il file all'IA.", "Home Assistant has no media folder, which is needed to pass the file to the AI.")
      : t("L'IA non ha risposto: ", "The AI didn't answer: ") + m + t(". Puoi sempre scrivere le voci a mano.", ". You can always type the items in by hand.");
  }
  LB.fase = ""; render();
};
ACT.bolSalvaLetti = () => {
  const { R, fasce } = proposte(), mk = meseLetto(), v = LB.v || {};
  const scelte = R.filter(([k, , nuovo]) => nuovo != null && LB.usa[k] !== false).map(([k, , nuovo]) => [k, nVal(LB.mod[k] ?? nuovo)]).filter(([, x]) => x != null && x >= 0);
  const arch = LB.salvaB && v.kwh_fatturati != null && v.totale_euro != null && mk;
  if (!scelte.length && !arch) return;
  X().salvaC(e => {
    for (const [k, x] of scelte) {
      if (/^f[123]$/.test(k)) { e.prezzoF = { ...(e.prezzoF || {}), [k]: x }; e.prezzoModo = "fasce"; if (e.fasce?.on === false) e.fasce = { ...e.fasce, on: true }; }
      else if (k === "prezzo") { e.prezzo = x; if (!fasce) e.prezzoModo = "fisso"; }
      else if (k === "giornoBolletta") e.giornoBolletta = Math.min(28, Math.max(1, Math.round(x)));
      else e[k] = x;
    }
    if (arch) salvaBolletta(e, mk, { kwh: v.kwh_fatturati, euro: v.totale_euro, stimata: !!v.consumi_stimati, mesi: v.mesi_periodo > 1 ? Math.round(v.mesi_periodo) : undefined });
    e.ia = iaLB();
  }, "💾 " + t("Bolletta salvata", "Bill saved"));
  Object.assign(LB, { v: null, usa: {}, mod: {} });
};

/* ================= 🗂 mesi passati e bolletta vera ================= */
const BOLL = () => EC().bollette || {};
/** salva la bolletta vera di un mese (al massimo 36 mesi: si tengono i più recenti) */
function salvaBolletta(e, k, b) {
  const L = { ...(e.bollette || {}) };
  if (b) L[k] = Object.fromEntries(Object.entries(b).filter(([, x]) => x !== undefined && x !== null && x !== "")); else delete L[k];
  const chiavi = Object.keys(L).sort().reverse(); for (const x of chiavi.slice(36)) delete L[x];
  if (Object.keys(L).length) e.bollette = L; else delete e.bollette;
}
const firma = () => { const E = EC(); return JSON.stringify(["prezzo", "prezzoModo", "prezzoSensore", "prezzoF", "rete", "quota", "quotaPot", "impegnata", "accise", "esente", "esenteKwh", "iva", "altre", "giornoBolletta", "fasce", "prezzoVendita"].map(k => E[k] ?? null)); };
/** gli ultimi 12 periodi chiusi da Home Assistant (null = sto caricando; { errore } = non riuscito) */
export function mesi() {
  const f = X().fonti(); if (!f || (!f.cnt.length && !f.rst.length)) return [];
  const k = "enMesi:" + JSON.stringify(f) + firma();
  return cached(k, 30 * 60e3, () => ws({ type: "nduja_dashboard/energia_mesi", fonti: f, n: 12 }).then(r => r?.periodi || []).catch(e => ({ errore: e?.code || e?.message || String(e) })));
}
const dataDi = s => { const [y, m, g] = s.split("-").map(Number); return new Date(y, m - 1, g); };
/** «novembre 2026» o «15 ott – 14 nov» */
export function nomePeriodo(p, corto = false) {
  const a = dataDi(p.inizio), f = new Date(dataDi(p.fine).getTime() - 864e5);
  if (a.getDate() === 1) return a.toLocaleDateString(LOC, corto ? { month: "short", year: "2-digit" } : { month: "long", year: "numeric" });
  return a.toLocaleDateString(LOC, { day: "numeric", month: "short" }) + " – " + f.toLocaleDateString(LOC, { day: "numeric", month: "short", ...(corto ? {} : { year: "numeric" }) });
}
const nomeMese = k => { const L = Array.isArray(mesi()) ? mesi() : [], p = L.find(x => x.chiave === k); if (p) return nomePeriodo(p); const [y, m] = k.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString(LOC, { month: "long", year: "numeric" }); };
/** la bolletta vera di un periodo e lo scarto con la stima (con una bolletta di più mesi: la somma dei periodi che copre) */
function confronto(L, i) {
  const p = L[i], b = BOLL()[p.chiave]; if (!b) return null;
  const m = Math.max(1, Math.round(b.mesi || 1)), P = L.slice(Math.max(0, i - m + 1), i + 1);
  const intera = P.length === m && P.every(x => x.copertura >= .9);
  const kS = P.reduce((a, x) => a + (x.kwh || 0), 0), eS = P.every(x => x.costo) ? P.reduce((a, x) => a + x.costo.totale, 0) : null;
  const dk = b.kwh != null ? b.kwh - kS : null, de = b.euro != null && eS != null ? b.euro - eS : null;
  return { b, m, kS, eS, dk, de, intera, pk: dk != null && kS > 0 ? dk / kS * 100 : null, pe: de != null && eS > 0 ? de / eS * 100 : null };
}
const segno = (v, f) => (v > 0 ? "+" : v < 0 ? "−" : "±") + f(Math.abs(v));
export function cardMesi(D) {
  const f = X().fonti(); if (!f || (!f.cnt.length && !f.rst.length)) return "";
  const L = mesi(), tit = "🗂 " + t("Mesi passati", "Past months");
  const csv = Array.isArray(L) && L.some(p => p.ore) ? `<button class="btn sm" data-act="bolCsv" title="${esc(t("Scarica l'archivio (CSV)", "Download the archive (CSV)"))}">⬇️ CSV</button>` : "";
  if (L == null) return card(tit, `<div class="small muted">${t("Carico i mesi passati da Home Assistant…", "Loading past months from Home Assistant…")}</div>`, { cls: "span3" });
  if (L.errore) return card(tit, `<div class="small muted">${L.errore === "unknown_command" ? t("Riavvia Home Assistant: l'aggiornamento ha aggiunto l'archivio dei mesi.", "Restart Home Assistant: the update added the monthly archive.") : t("Non riesco a leggere le statistiche: ", "Can't read the statistics: ") + esc(L.errore)}</div>`, { cls: "span3" });
  const R = L.map((p, i) => ({ p, i, c: confronto(L, i) })).filter(r => r.p.ore > 0);
  if (!R.length) return card(tit, `<div class="small muted">${t("Nessun periodo chiuso nelle statistiche di Home Assistant: arriveranno alla fine del primo.", "No closed period in Home Assistant's statistics yet: it'll show up when the first one ends.")}</div>`, { cls: "span3" });
  const max = Math.max(...R.map(r => r.p.kwh), 1);
  return card(tit, `<div class="bl1m" role="list">${R.map(({ p, c }) => `<button class="bl1mr" role="listitem" data-act="bolMese" data-k="${esc(p.chiave)}">
      <span class="n">${esc(nomePeriodo(p, true))}${p.copertura < .95 ? ` <i title="${esc(t("Mancano dei dati in questo periodo", "Some data is missing in this period"))}">⚠️</i>` : ""}</span>
      <span class="b"><u style="width:${(p.kwh / max * 100).toFixed(1)}%"></u></span>
      <span class="k">${kwhTx(p.kwh)}</span><span class="e">${p.costo ? euro(p.costo.totale) : "—"}</span>
      <span class="v">${c ? `<em class="bl1sc ${c.pe != null && Math.abs(c.pe) > 10 ? "ko" : "ok"}" title="${esc(t("Bolletta vera", "Real bill"))}">🧾 ${c.b.euro != null ? euro(c.b.euro) : kwhTx(c.b.kwh)}</em>` : p.costo?.medio ? eKwh(p.costo.medio) : ""}</span></button>`).join("")}</div>
    <div class="small muted" style="margin-top:8px">${t("Dalle statistiche di Home Assistant, con le voci della tua bolletta di adesso. Tocca un mese per il dettaglio e la bolletta vera.", "From Home Assistant's statistics, with your current bill items. Tap a month for details and the real bill.")}${D?.prese ? " 🧺 " + t("Solo gli elettrodomestici misurati.", "Only the metered appliances.") : ""}</div>`,
    { cls: "span3", right: csv });
}
ACT.bolMese = el => { BOL.mese = el.dataset.k; BOL.mod = null; openSheet(schedaMese); };
function schedaMese() {
  const L = Array.isArray(mesi()) ? mesi() : [], i = L.findIndex(p => p.chiave === BOL.mese), p = L[i];
  const top = `<div class="sh-head"><div><h3>🗂 ${p ? esc(nomePeriodo(p)) : ""}</h3><div class="small muted">${p ? `${dataDi(p.inizio).toLocaleDateString(LOC, { day: "numeric", month: "short" })} – ${new Date(dataDi(p.fine) - 864e5).toLocaleDateString(LOC, { day: "numeric", month: "short", year: "numeric" })}` : ""}</div></div><button class="x" data-act="sheetClose">×</button></div>`;
  if (!p) return top;
  const c = confronto(L, i), b = BOLL()[p.chiave] || {}, M = BOL.mod || (BOL.mod = { kwh: b.kwh ?? "", euro: b.euro ?? "", stimata: !!b.stimata, mesi: b.mesi || 1 });
  const x = { fasce: p.modo === "fasce", pu: p.prezzo };
  const F = p.F && p.kwh > 0 ? `<div class="bl1fa">${[1, 2, 3].map(f => `<span><b>F${f}</b> ${kwhTx(p.F[f])} · ${Math.round(p.F[f] / p.kwh * 100)}%</span>`).join("")}</div>` : "";
  const S = p.sole ? `<div class="bl1so">☀️ ${t("Prodotta", "Produced")} <b>${kwhTx(p.sole.pv)}</b>${p.sole.auto != null ? ` · ${t("autoconsumata", "self-used")} <b>${kwhTx(p.sole.auto)}</b>` : ""}${p.sole.exp != null ? ` · ${t("immessa", "exported")} <b>${kwhTx(p.sole.exp)}</b>` : ""}${p.sole.risparmio != null ? ` · ${t("risparmio", "saved")} <b>${euro(p.sole.risparmio)}</b>` : ""}${p.sole.ricavo ? ` · ${t("ricavo immissione", "export earnings")} <b>${euro(p.sole.ricavo)}</b>` : ""}</div>` : "";
  const scarto = c && c.b ? `<div class="bl1cf ${c.pe != null && Math.abs(c.pe) > 10 ? "ko" : ""}">
      <div><small>${t("Stima", "Estimate")}${c.m > 1 ? ` (${c.m} ${t("mesi", "months")})` : ""}</small><b>${kwhTx(c.kS)}</b><span>${c.eS != null ? euro(c.eS) : "—"}</span></div>
      <div><small>${t("Bolletta vera", "Real bill")}</small><b>${c.b.kwh != null ? kwhTx(c.b.kwh) : "—"}</b><span>${c.b.euro != null ? euro(c.b.euro) : "—"}</span></div>
      <div><small>${t("Scarto", "Difference")}</small><b>${c.dk != null ? segno(c.dk, v => kwhTx(v)) : "—"}</b><span>${c.de != null ? segno(c.de, v => euro(v)) : "—"}${c.pe != null ? ` (${segno(c.pe, v => fnum(v, 0) + "%")})` : ""}</span></div></div>
    <p class="small muted">${c.pk != null && Math.abs(c.pk) >= 3 ? (c.dk > 0 ? t("La bolletta conta più kWh della stima: ", "The bill counts more kWh than the estimate: ") : t("La bolletta conta meno kWh della stima: ", "The bill counts fewer kWh than the estimate: ")) + t("se succede sempre, il contatore scelto non vede tutta la casa (o vede altro).", "if it always happens, the chosen meter doesn't see the whole house (or sees something else).") : ""}
      ${!c.intera ? " " + t("Per questa bolletta mancano dei giorni nelle statistiche: lo scarto è indicativo.", "Some days of this bill are missing from the statistics: the difference is indicative.") : ""}
      ${c.b.stimata ? `<br>📏 ${t("Bolletta su consumi stimati dal fornitore: alla prossima lettura vera si ricalcola (conguaglio).", "Bill on the supplier's estimated consumption: it's recalculated at the next real reading (adjustment).")}` : ""}</p>` : "";
  const ed = isAdmin() ? `<div class="fl1">🧾 ${t("Bolletta vera", "Real bill")}</div>
      <div class="bl1g">
        <label class="fld1"><span>${t("kWh fatturati", "Billed kWh")}</span><input type="number" min="0" step="any" inputmode="decimal" value="${esc(M.kwh)}" data-chg="bolMeseV" data-k="kwh"></label>
        <label class="fld1"><span>${t("Totale pagato", "Total paid")} (${X().simbolo()})</span><input type="number" min="0" step="0.01" inputmode="decimal" value="${esc(M.euro)}" data-chg="bolMeseV" data-k="euro"></label>
        <label class="fld1"><span>${t("Mesi della bolletta", "Months on the bill")}</span><select data-chg="bolMeseV" data-k="mesi">${[1, 2, 3, 4, 6].map(n => `<option value="${n}" ${+M.mesi === n ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>
      <label class="row bl1ck"><input type="checkbox" data-chg="bolMeseV" data-k="stimata" ${M.stimata ? "checked" : ""}> <span>${t("Consumi stimati dal fornitore (non letti dal contatore)", "Consumption estimated by the supplier (not read from the meter)")}</span></label>
      <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn pri" data-act="bolMeseSalva">💾 ${t("Salva", "Save")}</button>${BOLL()[p.chiave] ? `<button class="btn" data-act="bolMeseVia">🗑 ${t("Togli", "Remove")}</button>` : ""}${iaConImmagini().length ? `<button class="btn" data-act="bolLeggi">📄 ${t("Leggila con l'IA", "Read it with AI")}</button>` : ""}</div>
      <p class="small muted">${t("Con una bolletta di più mesi mettila sul primo: la confronto con la somma dei mesi che copre.", "For a bill covering several months put it on the first one: I compare it with the sum of the months it covers.")}</p>` : "";
  return top + `<div class="og68"><div><small>${t("Consumo", "Used")}</small><b>${kwhTx(p.kwh)}</b></div><div><small>${t("Costo stimato", "Estimated cost")}</small><b>${p.costo ? euro(p.costo.totale) : "—"}</b>${p.costo?.medio ? `<span class="en9s">${eKwh(p.costo.medio)}</span>` : ""}</div></div>
    ${p.copertura < .95 ? `<p class="small muted">⚠️ ${t(`Statistiche per ${Math.round(p.copertura * 100)}% delle ore: i numeri sono più bassi del vero.`, `Statistics for ${Math.round(p.copertura * 100)}% of the hours: the figures are lower than real.`)}</p>` : ""}
    ${F}${S}${p.costo ? scontrino([{ titolo: t("Stima", "Estimate"), c: p.costo, kwh: p.kwh, mesi: 1 }], x) : `<p class="small muted">${t("Per il costo imposta il prezzo dell'energia in ⚙️.", "For the cost set the energy price in ⚙️.")}</p>`}
    ${scarto}${ed}`;
}
CHG.bolMeseV = el => { const M = BOL.mod || (BOL.mod = {}); M[el.dataset.k] = el.type === "checkbox" ? el.checked : el.value; if (el.dataset.k === "mesi") render(); };
ACT.bolMeseSalva = () => { const M = BOL.mod || {}, kwh = nVal(M.kwh), eu = nVal(M.euro);
  if (kwh == null && eu == null) return toast(t("Scrivi almeno i kWh o il totale", "Enter at least the kWh or the total"), true);
  if ((kwh != null && kwh < 0) || (eu != null && eu < 0)) return toast(t("Solo numeri positivi", "Positive numbers only"), true);
  X().salvaC(e => salvaBolletta(e, BOL.mese, { kwh: kwh ?? undefined, euro: eu ?? undefined, stimata: M.stimata ? true : undefined, mesi: +M.mesi > 1 ? +M.mesi : undefined }), "🧾 " + t("Bolletta salvata", "Bill saved"), schedaMese); };
ACT.bolMeseVia = () => { BOL.mod = null; X().salvaC(e => salvaBolletta(e, BOL.mese, null), "🗑 " + t("Tolta", "Removed"), schedaMese); };
/* ⬇️ CSV: mese, inizio, fine, kWh, F1, F2, F3, costo stimato, kWh fatturati, euro pagati (con «;» e la virgola in italiano, per Excel) */
ACT.bolCsv = () => {
  const L = Array.isArray(mesi()) ? mesi().filter(p => p.ore > 0) : []; if (!L.length) return;
  const it = /^it/i.test(LOC), sep = it ? ";" : ",", n = (v, d = 2) => v == null || v === "" ? "" : (+v).toFixed(d).replace(".", it ? "," : ".");
  const q = s => /[";,\n]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : s;
  const righe = [[t("mese", "month"), t("inizio", "start"), t("fine", "end"), "kWh", "F1", "F2", "F3", t("costo stimato", "estimated cost"), t("kWh fatturati", "billed kWh"), t("euro pagati", "paid")].join(sep),
    ...[...L].reverse().map(p => { const b = BOLL()[p.chiave] || {}, fine = new Date(dataDi(p.fine) - 864e5);
      const d = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
      return [q(p.chiave), p.inizio, d(fine), n(p.kwh), n(p.F?.[1]), n(p.F?.[2]), n(p.F?.[3]), n(p.costo?.totale), n(b.kwh), n(b.euro)].join(sep); })];
  const blob = new Blob(["﻿" + righe.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = t("energia-mesi", "energy-months") + ".csv"; a.style.display = "none";
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  toast("⬇️ " + t("Archivio scaricato", "Archive downloaded"));
};

/* ================= 📬 resoconto del mese ================= */
const RC = () => EC().resoconto || {};
const RS = { d: null, carico: false, esito: null, manda: false };
const caricaDest = (forza = false) => { if (RS.carico || (RS.d && !forza)) return; RS.carico = true;
  ws({ type: "nduja_dashboard/resoconto_destinatari" }).then(r => { RS.d = r; }).catch(e => { RS.d = { errore: e?.code || e?.message || String(e) }; }).finally(() => { RS.carico = false; render(); }); };
VISTE.smtpC_e = () => !!RS.d?.smtp;
/** acceso? (spento finché non c'è un destinatario; con Energy Report parte spento) */
export const resocontoOn = () => { const R = RC(); if (!(R.a || []).length) return false; return R.on != null ? !!R.on : !RS.d?.energy_report && !erPresente(); };
function sezioneResoconto() {
  const R = RC(), n = (R.a || []).length;
  return `<div class="en2"><div class="row between" style="gap:8px;flex-wrap:wrap"><span><b>📬 ${t("Resoconto del mese", "Monthly report")}</b><br><small class="muted">${n ? (resocontoOn() ? "✅ " + t(`Acceso: ${n} ${n === 1 ? "destinatario" : "destinatari"}, alle 8:00 del giorno della bolletta`, `On: ${n} ${n === 1 ? "recipient" : "recipients"}, at 8:00 on the bill day`) : "⏸ " + t("Spento", "Off")) : t("Spento: scegli dove mandarlo (telefono, mail…)", "Off: choose where to send it (phone, email…)")}</small></span>
    <button class="btn sm" data-act="bolResoconto">📬 ${t("Imposta", "Set up")}</button></div></div>`;
}
const iconaDest = d => d.smtp ? "✉️" : /^svc:mobile_app_/.test(d.id) ? "📱" : d.tipo === "ha" ? "🔔" : d.tipo === "entita" ? "🔔" : "💬";
const nomeDest = d => d.tipo === "ha" ? t("Notifica in Home Assistant", "Home Assistant notification") : /^svc:mobile_app_/.test(d.id) ? d.nome.replace(/^mobile_app_/, "").replace(/_/g, " ") : d.nome.replace(/_/g, " ");
function schedaResoconto() {
  caricaDest();
  const R = RC(), a = R.a || [], on = resocontoOn(), d = RS.d;
  const top = `<div class="sh-head"><div><h3>📬 ${t("Resoconto del mese", "Monthly report")}</h3><div class="small muted">${t("vale per tutta la casa", "applies to the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <button class="btn sm" data-act="enCnt" style="margin-bottom:10px">‹ ${t("Contatore e bolletta", "Meter and bill")}</button>
    <p class="small muted" style="margin:0 0 10px">${t(`Alla chiusura di ogni periodo (il giorno ${X().giornoBolletta()}, alle 8:00) Home Assistant manda un messaggio con i kWh e il costo del periodo, il prezzo medio, il confronto con il periodo prima e con lo stesso dell'anno scorso, le fasce${X().fonti()?.pv?.length ? " e il fotovoltaico" : ""}. Arriva anche con la plancia chiusa.`, `When each period ends (day ${X().giornoBolletta()}, at 8:00) Home Assistant sends a message with the period's kWh and cost, the average price, the comparison with the previous period and the same one last year, the bands${X().fonti()?.pv?.length ? " and solar" : ""}. It arrives even with the dashboard closed.`)}</p>`;
  if (!d) return top + `<div class="small muted">${t("Carico i destinatari…", "Loading recipients…")}</div>`;
  if (d.errore) return top + `<div class="gr1err">⚠️ ${d.errore === "unknown_command" ? t("Riavvia Home Assistant: l'aggiornamento ha aggiunto il resoconto del mese.", "Restart Home Assistant: the update added the monthly report.") : esc(d.errore)}</div>`;
  const L = d.destinatari || [], er = d.energy_report || erPresente();
  const sw = `<div class="li gr1sw"><div class="tx"><b>${t("Manda il resoconto", "Send the report")}</b><span>${!a.length ? t("Scegli prima almeno un destinatario.", "Pick at least one recipient first.") : on ? t("Acceso", "On") : t("Spento", "Off")}</span></div><button class="sw ${on ? "on" : ""}" data-act="bolRsOn" aria-pressed="${on}" ${a.length ? "" : "disabled"} aria-label="${esc(t("Manda il resoconto", "Send the report"))}"><i></i></button></div>`;
  const elenco = L.map(x => `<button class="ck1 ${a.includes(x.id) ? "on" : ""}" data-act="bolRsDest" data-k="${esc(x.id)}"><span class="bx"></span><span class="tx"><b>${iconaDest(x)} ${esc(nomeDest(x))}</b><small>${x.smtp ? t("mail, con una tabellina", "email, with a small table") : esc(x.id.slice(4))}</small></span></button>`).join("");
  const smtp = !d.smtp ? (rigaFunzione("resocontoMail", { integ: ["smtp"] }) || "") : "";
  const ultimo = (d.inviati || []).length ? `<p class="small muted">✅ ${t("Mandato da solo per i periodi dal ", "Sent automatically for the periods from ")}${d.inviati.map(s => dataDi(s).toLocaleDateString(LOC, { day: "numeric", month: "short", year: "numeric" })).join(", ")}.</p>` : "";
  const es = RS.esito ? (RS.esito.errore ? `<div class="gr1err">⚠️ ${esc(RS.esito.errore)}</div>` : `<div class="bl1rs"><b>${esc(RS.esito.titolo)}</b><pre>${esc(RS.esito.testo)}</pre>
      <small>${RS.esito.inviati.length ? "✅ " + t("Mandato a ", "Sent to ") + RS.esito.inviati.map(x => esc(nomeDest(L.find(y => y.id === x) || { id: x, nome: x.slice(4) }))).join(", ") : ""}${RS.esito.errori.length ? " ⚠️ " + RS.esito.errori.map(x => esc(x.a.slice(4) + ": " + x.errore)).join(" · ") : ""}</small></div>`) : "";
  return top + (er ? `<div class="gr1err bl1er">⚡ ${t("Hai già Energy Report: per non avere due resoconti, tienine acceso uno. Quello di 'Nduja parte spento finché non lo accendi tu.", "You already have Energy Report: to avoid two reports, keep only one on. 'Nduja's starts off until you turn it on.")}</div>` : "")
    + sw + `<div class="fl1">📨 ${t("Dove arriva", "Where it goes")}</div><div class="cks1">${elenco || `<div class="small muted">${t("Nessun servizio di notifica: installa l'app Home Assistant sul telefono.", "No notification service: install the Home Assistant app on your phone.")}</div>`}</div>
    ${smtp}${ultimo}
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn pri" data-act="bolRsManda" ${a.length && !RS.manda ? "" : "disabled"}>${RS.manda ? "⏳ " + t("Preparo…", "Preparing…") : "📤 " + t("Manda adesso l'ultimo", "Send the last one now")}</button></div>
    ${es}<p class="small muted">${t("«Manda adesso» serve per provarlo: manda il resoconto dell'ultimo periodo chiuso ai destinatari scelti, anche se è spento.", "«Send now» is for trying it: it sends the last closed period's report to the chosen recipients, even if it's off.")}</p>`;
}
funzione("resocontoMail", { pagina: "energia", paginaNome: () => t("Energia · 📬 Resoconto del mese", "Energy · 📬 Monthly report"), icona: "✉️", ord: 15.4, integ: ["smtp"],
  titolo: () => t("Resoconto del mese per mail", "Monthly report by email"),
  cosa: () => t("Il resoconto dell'energia del mese arriva anche per mail, con una tabellina.", "The monthly energy report also arrives by email, with a small table."),
  testo: () => t("✉️ Per riceverlo per mail serve l'integrazione SMTP di Home Assistant.", "✉️ To get it by email you need Home Assistant's SMTP integration."),
  manca: () => !!RS.d && !RS.d.errore && !RS.d.smtp && UI.sheet === schedaResoconto });
const salvaR = (fn, msg) => X().salvaC(e => { const R = e.resoconto = { ...(e.resoconto || {}) }; fn(R); if (!(R.a || []).length) delete R.a; if (!Object.keys(R).length) delete e.resoconto; e.fonti = X().fonti(); }, msg, schedaResoconto);
ACT.bolResoconto = () => { RS.esito = null; caricaDest(true); openSheet(schedaResoconto); };
ACT.bolRsDest = el => { const k = el.dataset.k; salvaR(R => { const a = new Set(R.a || []); a.has(k) ? a.delete(k) : a.add(k); R.a = [...a]; }); };
ACT.bolRsOn = () => { const on = resocontoOn(); salvaR(R => { R.on = !on; }, on ? "⏸ " + t("Resoconto spento", "Report off") : "📬 " + t("Resoconto acceso", "Report on")); };
ACT.bolRsManda = async () => {
  const a = RC().a || []; if (!a.length || RS.manda) return;
  RS.manda = true; RS.esito = null; render();
  try { RS.esito = await ws({ type: "nduja_dashboard/resoconto_manda", a, fonti: X().fonti() }); }
  catch (e) { RS.esito = { errore: e?.code === "unknown_command" ? t("Riavvia Home Assistant: l'aggiornamento ha aggiunto il resoconto del mese.", "Restart Home Assistant: the update added the monthly report.") : e?.message || e?.code || String(e) }; }
  RS.manda = false; render();
};
/** le fonti salvate per il resoconto (Home Assistant lo prepara senza la plancia): si aggiornano da sole se cambiano, solo con il resoconto impostato */
let ultimaSinc = 0;
export function sincronizzaFonti() {
  if (!isAdmin() || !(RC().a || []).length || Date.now() - ultimaSinc < 60e3) return;
  const f = X().fonti(); if (!f || (!f.cnt.length && !f.rst.length)) return;
  if (JSON.stringify(f) === JSON.stringify(EC().fonti || null)) return;
  ultimaSinc = Date.now();
  cambia(l => { l.energy = { ...(l.energy || {}), fonti: f }; }).catch(() => {});
}

/* ================= ⚡ Energy Report, se c'è ================= */
const erIds = () => Object.keys(REG).filter(id => REG[id].platform === "energy_report" && S[id]);
const erPresente = () => erIds().length > 0;
function cardER() {
  const L = erIds(), costo = L.find(id => REG[id].tk === "current_month_cost"), prev = L.find(id => REG[id].tk === "forecast_cost");
  if (!costo && !prev) return "";
  const v = id => id && ok(id) ? euro(val(id)) : "—";
  return `<div class="bl1erw"><span>⚡ <b>Energy Report</b></span><button class="lnk" data-act="more" data-id="${esc(costo || prev)}">${t("mese", "month")} ${v(costo)}</button>${prev ? `<button class="lnk" data-act="more" data-id="${esc(prev)}">${t("previsione", "forecast")} ${v(prev)}</button>` : ""}</div>`;
}
