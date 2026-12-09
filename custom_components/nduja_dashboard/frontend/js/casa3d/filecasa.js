/* 'Nduja Dashboard — 🧪 Casa 3D (0.8.21.1): ⬇️ esporta e ⬆️ importa la casa (solo amministratori, in ⚙️).
   - Esporta: un file JSON con tutto il disegno (D.dati: piani, stanze, muri, porte, mobili, scale, tetto…), nome casa-3d-AAAA-MM-GG.json.
     Le immagini delle planimetrie non ci sono (sono file a parte in Home Assistant).
   - Importa: controlla che sia un file della Casa 3D, mostra cosa cambia (piani, stanze, mobili) e chiede conferma; prima di sostituire
     Home Assistant fa una copia di sicurezza (motivo «importa», copie.js) e «↶ Annulla» rimette il disegno di prima.
     Le planimetrie già caricate restano dove il piano ha lo stesso nome (lo stesso piano di Home Assistant). */
import { ACT, CHG, t, esc, toast, openSheet, closeSheet, render, isAdmin } from "../core.js";
import { D, muta } from "./dati.js";
import { nome as nomePiano } from "./piani.js";
import { copiaPrima } from "../copie.js";

const TIPO = "nduja-casa3d";
const MAX = 4 * 1024 * 1024;
const IMP = { dati: null, nome: "", err: null };

/** il disegno senza le immagini delle planimetrie */
function senzaImmagini(d) { const x = JSON.parse(JSON.stringify(d || {})); for (const P of Object.values(x.piani || {})) if (P && typeof P === "object") delete P.img; return x; }
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** la parte della ⚙️ (solo amministratori) */
export function sezioneFile() {
  if (!isAdmin()) return "";
  return `<div class="fl1">${t("La casa in un file · tutta la casa", "The home in a file · whole home")}</div>
    <div class="row c3rw"><button class="btn sm" data-act="c3esporta">⬇️ ${t("Esporta la casa", "Export the home")}</button>
      <label class="btn sm c3file"><input type="file" accept=".json,application/json" data-chg="c3importa">⬆️ ${t("Importa", "Import")}</label></div>
    <small class="muted">${t("Un file con tutto il disegno: piani, stanze, muri, porte e finestre, mobili, scale e tetto. Le immagini delle planimetrie non ci sono: importando restano quelle già caricate sullo stesso piano.", "A file with the whole drawing: floors, rooms, walls, doors and windows, furniture, stairs and roof. Floor plan images aren't included: when importing, those already loaded on the same floor stay.")}</small>`;
}

ACT.c3esporta = () => {
  if (!D.dati) return;
  const corpo = JSON.stringify({ tipo: TIPO, v: 1, salvato: new Date().toISOString(), dati: senzaImmagini(D.dati) }, null, 1);
  const a = document.createElement("a"), u = URL.createObjectURL(new Blob([corpo], { type: "application/json" }));
  a.href = u; a.download = `casa-3d-${oggi()}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  toast("⬇️ " + t("Casa esportata", "Home exported"));
};

/** è un disegno della Casa 3D? (il file esportato, o il disegno da solo) → i dati o null */
export function leggiFile(testo) {
  let j; try { j = JSON.parse(testo); } catch { return { err: t("Non è un file JSON valido.", "It's not a valid JSON file.") }; }
  const d = j && typeof j === "object" && !Array.isArray(j) ? (j.tipo === TIPO ? j.dati : j.piani ? j : null) : null;
  if (!d || typeof d !== "object" || !d.piani || typeof d.piani !== "object" || Array.isArray(d.piani)) return { err: t("Non è un file della Casa 3D di 'Nduja.", "It's not a 'Nduja 3D home file.") };
  for (const [k, P] of Object.entries(d.piani)) if (!P || typeof P !== "object" || Array.isArray(P) || (P.stanze && !Array.isArray(P.stanze)) || (P.mobili && !Array.isArray(P.mobili)) || k.length > 80)
    return { err: t("Il file della Casa 3D è rovinato (piano «", "The 3D home file is damaged (floor «") + esc(k) + "»)." };
  if (d.cfg && (typeof d.cfg !== "object" || Array.isArray(d.cfg))) return { err: t("Il file della Casa 3D è rovinato (impostazioni).", "The 3D home file is damaged (settings).") };
  return { dati: { v: 1, ...d, cfg: d.cfg || {}, piani: d.piani } };
}
/** quanto c'è in un disegno, piano per piano */
function conta(d) { const out = new Map(); for (const [k, P] of Object.entries(d?.piani || {})) { const n = (P?.stanze || []).length, m = (P?.mobili || []).length; if (n || m || (P?.muri || []).length) out.set(k, { n, m }); } return out; }

CHG.c3importa = async el => {
  const file = el.files?.[0]; el.value = ""; if (!file) return;
  if (file.size > MAX) return toast(t("File troppo grande (al massimo 4 MB).", "File too big (4 MB max)."), true);
  const r = leggiFile(await file.text());
  if (r.err) return toast("⚠️ " + r.err, true);
  Object.assign(IMP, { dati: r.dati, nome: file.name, err: null }); openSheet(schedaImporta);
};
function schedaImporta() {
  if (!IMP.dati) return "";
  const A = conta(D.dati), B = conta(IMP.dati), K = [...new Set([...A.keys(), ...B.keys()])];
  const riga = k => { const a = A.get(k), b = B.get(k), cosa = !a ? "nuovo" : !b ? "via" : a.n !== b.n || a.m !== b.m ? "cambia" : "uguale";
    const tag = { nuovo: t("nuovo", "new"), via: t("tolto", "removed"), cambia: t("cambia", "changes"), uguale: t("uguale", "same") }[cosa];
    const n = x => x ? `${x.n} ${t("stanze", "rooms")} · ${x.m} ${t("mobili", "pieces")}` : "—";
    return `<tr class="${cosa}"><td><b>${esc(nomePiano(k))}</b></td><td>${n(a)}</td><td>→</td><td>${n(b)}</td><td><span class="tag">${tag}</span></td></tr>`; };
  const tetto = JSON.stringify(D.dati?.cfg?.tetto || null) !== JSON.stringify(IMP.dati.cfg?.tetto || null);
  return `<div class="sh-head"><div><h3>⬆️ ${t("Importa la casa", "Import the home")}</h3><div class="small muted">${esc(IMP.nome)}</div></div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>
    <p class="small">${t("Il disegno di adesso viene sostituito da quello del file. Ecco cosa cambia:", "The current drawing is replaced by the one in the file. Here's what changes:")}</p>
    <div class="c3imp"><table><thead><tr><th>${t("Piano", "Floor")}</th><th>${t("Adesso", "Now")}</th><th></th><th>${t("Nel file", "In the file")}</th><th></th></tr></thead><tbody>${K.map(riga).join("") || `<tr><td colspan="5">${t("Nessun piano disegnato", "No floor drawn")}</td></tr>`}</tbody></table></div>
    ${tetto ? `<p class="small muted">🏠 ${t("Cambiano anche il tetto e le impostazioni della casa.", "The roof and the home settings change too.")}</p>` : ""}
    <p class="small muted">🖼️ ${t("Le planimetrie non sono nel file: restano quelle già caricate sui piani con lo stesso nome. Prima di sostituire faccio una copia di sicurezza; «↶ Annulla» rimette tutto com'era.", "Floor plans aren't in the file: those already loaded on floors with the same name stay. Before replacing I make a safety copy; «↶ Undo» puts everything back.")}</p>
    <div class="row c3rw"><button class="btn pri" data-act="c3importaOk">⬆️ ${t("Sostituisci il disegno", "Replace the drawing")}</button><button class="btn" data-act="sheetClose">${t("Annulla", "Cancel")}</button></div>`;
}
ACT.c3importaOk = async () => {
  const nuovo = IMP.dati; if (!nuovo || !isAdmin()) return;
  await copiaPrima("importa");
  const ok = muta(d => {
    const img = {}; for (const [k, P] of Object.entries(d.piani || {})) if (P?.img) img[k] = P.img;
    const x = JSON.parse(JSON.stringify(nuovo)); for (const [k, P] of Object.entries(x.piani)) { delete P.img; if (img[k]) P.img = img[k]; }
    for (const k of Object.keys(d)) delete d[k]; Object.assign(d, x);
  });
  IMP.dati = null; closeSheet();
  if (ok) toast("⬆️ " + t("Casa importata", "Home imported"), false, [t("Annulla", "Undo"), () => ACT.c3annulla?.()]);
  else toast(t("Il file è uguale al disegno di adesso: niente da cambiare.", "The file matches the current drawing: nothing to change."));
  render(true);
};
