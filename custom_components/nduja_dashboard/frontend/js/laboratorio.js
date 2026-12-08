/* 'Nduja Dashboard — 🧪 Laboratorio (0.8.17): funzioni in prova, nascoste a tutti.
   Non compare in nessun menu. In ⚙️ Impostazioni, in fondo, c'è il numero di versione: un amministratore che lo tocca 7 volte
   di fila fa comparire la sezione «🧪 Laboratorio», con un interruttore per ogni funzione in prova (dopo, altri tocchi non fanno niente).
   Le scelte stanno in LAYOUT.lab = { casa3d: true } (tutta la casa, solo amministratori). La sezione resta visibile finché una funzione
   è accesa, così si può sempre spegnere.
   Con tutto spento il Laboratorio non lascia tracce: la pagina «Casa 3D» non esiste nemmeno (niente menu, niente elenchi delle pagine,
   niente «Cosa puoi aggiungere») e il suo codice (pages/casa3d.js, js/casa3d/, css/casa3d.css) non si scarica. */
import { ACT, HOOKS, LAYOUT, PAGES, UI, t, esc, isAdmin, page, render, toast, go } from "./core.js";
import { cambia } from "./edit.js";

/** [chiave, icona, nome, cosa fa] delle funzioni in prova */
const FUNZIONI = () => [["casa3d", "🏠", t("Casa 3D (in prova)", "3D home (preview)"),
  t("Carichi la planimetria, segni la scala e disegni stanze, muri, porte e finestre; poi vedi la casa in 3D con le luci vere, le porte che si aprono e le icone delle stanze da toccare. Compare nel menu come «Casa 3D», solo per gli amministratori.",
    "Load the floor plan, set the scale and draw rooms, walls, doors and windows; then you see the home in 3D with the real lights, doors that open and room icons to tap. It appears in the menu as «3D home», for admins only.")]];
export const labAcceso = k => LAYOUT.lab?.[k] === true;
const qualcosaAcceso = () => FUNZIONI().some(([k]) => labAcceso(k));

/* ---------- i 7 tocchi sul numero di versione ---------- */
let aperto = false, tocchi = 0, ultimo = 0;
ACT.labVer = () => {
  if (!isAdmin() || aperto || qualcosaAcceso()) return;
  const ora = Date.now(); tocchi = ora - ultimo < 1500 ? tocchi + 1 : 1; ultimo = ora;
  if (tocchi < 7) return;
  aperto = true; tocchi = 0; try { navigator.vibrate?.(20); } catch {}
  toast("🧪 " + t("Laboratorio aperto", "Lab opened")); render(true);
  setTimeout(() => document.getElementById("lab1")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
};
ACT.labSw = el => {
  const k = el.dataset.k, on = !labAcceso(k);
  cambia(l => { const L = { ...(l.lab || {}) }; if (on) L[k] = true; else delete L[k]; if (Object.keys(L).length) l.lab = L; else delete l.lab; })
    .then(() => { if (on) toast("🧪 " + t("Acceso: la trovi nel menu", "On: you'll find it in the menu"), false, [t("Apri", "Open"), () => go(k)]); else toast(t("Spento: non compare più da nessuna parte. Il disegno resta salvato.", "Off: it no longer appears anywhere. The drawing stays saved.")); });
};

/** il numero di versione in fondo alle Impostazioni (per tutti; solo per gli amministratori apre il Laboratorio) */
export const labPiede = () => UI.version ? `<p class="small muted" style="text-align:center;margin:2px 0 6px"><button data-act="labVer" style="padding:8px 14px;border-radius:12px;color:inherit;font:inherit">🌶️ 'Nduja Dashboard · v${esc(UI.version)}</button></p>` : "";
/** la sezione «🧪 Laboratorio» delle Impostazioni (solo amministratori, solo dopo i 7 tocchi o con una funzione accesa) */
export function labCard() {
  if (!isAdmin() || !(aperto || qualcosaAcceso())) return "";
  return `<section class="card" id="lab1"><div class="ch"><h2>🧪 ${t("Laboratorio", "Lab")}</h2></div>
    <p class="small muted" style="margin:0 0 10px">${t("Funzioni in prova, non ancora finite: possono cambiare o sparire. Le vedono solo gli amministratori e valgono per tutta la casa.", "Features being tested, not finished yet: they may change or disappear. Only admins see them and they apply to the whole home.")}</p>
    <div class="stack">${FUNZIONI().map(([k, ic, n, d]) => `<div class="li"><span class="ic">${ic}</span><div class="tx"><b>${esc(n)}</b><span style="white-space:normal">${esc(d)}</span></div>
      <button class="sw ${labAcceso(k) ? "on" : ""}" data-act="labSw" data-k="${k}" role="switch" aria-checked="${labAcceso(k)}" aria-label="${esc(n)}"><i></i></button></div>`).join("")}</div></section>`;
}

/* ---------- 🏠 Casa 3D: la pagina esiste solo con il Laboratorio acceso; il codice si scarica quando la si apre ---------- */
let MOD = null, inCarico = false, errore = null;
function carica() {
  if (!inCarico && !MOD) {
    inCarico = true; errore = null;
    import("./pages/casa3d.js").then(m => { MOD = m; inCarico = false; render(true); })
      .catch(e => { console.error("nduja casa3d", e); errore = e; inCarico = false; render(true); });
  }
  return `<div class="g"><section class="card"><div class="empty">${errore ? "⚠️ " + t("Non riesco a caricare la Casa 3D: ricarica la pagina.", "Can't load the 3D home: reload the page.") : "🏠 " + t("Carico la Casa 3D…", "Loading the 3D home…")}</div></section></div>`;
}
const PAGINA = {
  title: t("Casa 3D", "3D home"), short: t("Casa 3D", "3D home"), icon: "🏠", order: 5.5, admin: true, editable: true,
  show: () => labAcceso("casa3d") && isAdmin(),
  render: () => MOD ? MOD.pagina() : carica(),
  after: () => MOD?.dopo?.(),
};
HOOKS.push(() => {
  const on = labAcceso("casa3d");
  if (on && !PAGES.casa3d) page("casa3d", PAGINA);
  else if (!on && PAGES.casa3d) { delete PAGES.casa3d; MOD?.chiudi?.(); if (UI.page === "casa3d") setTimeout(() => go("home"), 0); }
});
