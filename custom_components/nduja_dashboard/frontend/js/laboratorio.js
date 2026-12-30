/* 'Nduja Dashboard — 🧪 Laboratorio (0.8.17): funzioni in prova, nascoste a tutti. Dalla 0.8.20.6 la Casa 3D è uscita dal Laboratorio
   (è per tutti, qui in fondo). Dalla 0.8.54 c'è ☕ Macchina del caffè, che compare solo a chi ce l'ha in Home Assistant: per gli altri il
   Laboratorio è vuoto e non si apre nemmeno.
   Non compare in nessun menu. In ⚙️ Impostazioni, in fondo, c'è il numero di versione: un amministratore che lo tocca 7 volte
   di fila fa comparire la sezione «🧪 Laboratorio», con un interruttore per ogni funzione in prova (dopo, altri tocchi non fanno niente).
   Le scelte stanno in LAYOUT.lab = { chiave: [id utente, …] }: ogni amministratore accende le prove solo per sé. La sezione resta visibile finché una funzione
   è accesa, così si può sempre spegnere.
   Con tutto spento il Laboratorio non lascia tracce: niente pagina, menu, scheda della Home o testi, e il codice non si scarica. */
import { ACT, HOME_EXTRA, LAYOUT, REG, UI, t, esc, idsDi, isAdmin, memoGen, page, render, toast, go } from "./core.js";
import { cambia } from "./edit.js";

/** [chiave, icona, nome, cosa fa] delle funzioni in prova */
const haCaffe = memoGen(() => idsDi("sensor").some(x => REG[x]?.platform === "philips_homeid" && REG[x]?.tk === "espresso_mainstate" && REG[x]?.device));
const FUNZIONI = () => haCaffe() ? [["caffe", "☕", t("Macchina del caffè", "Coffee machine"), t("Pagina e scheda della Home con il disegno dal vivo, i livelli e i caffè dal telefono", "Page and Home card with the live drawing, levels and coffee from your phone")]] : [];
export const labAcceso = k => !!UI.user?.id && [].concat(LAYOUT.lab?.[k] || []).includes(UI.user.id);
const qualcosaAcceso = () => FUNZIONI().some(([k]) => labAcceso(k));

/* ---------- i 7 tocchi sul numero di versione ---------- */
let aperto = false, tocchi = 0, ultimo = 0;
ACT.labVer = () => {
  if (!isAdmin() || aperto || qualcosaAcceso() || !FUNZIONI().length) return;
  const ora = Date.now(); tocchi = ora - ultimo < 1500 ? tocchi + 1 : 1; ultimo = ora;
  if (tocchi < 7) return;
  aperto = true; tocchi = 0; try { navigator.vibrate?.(20); } catch {}
  toast("🧪 " + t("Laboratorio aperto", "Lab opened")); render(true);
  setTimeout(() => document.getElementById("lab1")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
};
ACT.labSw = el => {
  const k = el.dataset.k, on = !labAcceso(k);
  cambia(l => { const L = { ...(l.lab || {}) }; const chi = [].concat(L[k] || []).filter(x => typeof x === "string" && x !== UI.user.id); if (on) chi.push(UI.user.id); if (chi.length) L[k] = chi; else delete L[k]; if (Object.keys(L).length) l.lab = L; else delete l.lab; })
    .then(() => { if (on) toast("🧪 " + t("Acceso: la trovi nel menu", "On: you'll find it in the menu"), false, [t("Apri", "Open"), () => go(k)]); else toast(t("Spento: non compare più da nessuna parte.", "Off: it no longer appears anywhere.")); });
};

/** il numero di versione in fondo alle Impostazioni (per tutti; solo per gli amministratori apre il Laboratorio) */
export const labPiede = () => UI.version ? `<p class="small muted" style="text-align:center;margin:2px 0 6px"><button data-act="labVer" style="padding:8px 14px;border-radius:12px;color:inherit;font:inherit">🌶️ 'Nduja Dashboard · v${esc(UI.version)}</button></p>` : "";
/** la sezione «🧪 Laboratorio» delle Impostazioni (solo amministratori, solo dopo i 7 tocchi o con una funzione accesa) */
export function labCard() {
  if (!isAdmin() || !FUNZIONI().length || !(aperto || qualcosaAcceso())) return "";
  return `<section class="card" id="lab1"><div class="ch"><h2>🧪 ${t("Laboratorio", "Lab")}</h2></div>
    <p class="small muted" style="margin:0 0 10px">${t("Funzioni in prova, non ancora finite: possono cambiare o sparire. Quello che accendi qui lo vedi solo tu.", "Features being tested, not finished yet: they may change or disappear. Only you see what you turn on here.")}</p>
    <div class="stack">${FUNZIONI().map(([k, ic, n, d]) => `<div class="li"><span class="ic">${ic}</span><div class="tx"><b>${esc(n)}</b><span style="white-space:normal">${esc(d)}</span></div>
      <button class="sw ${labAcceso(k) ? "on" : ""}" data-act="labSw" data-k="${k}" role="switch" aria-checked="${labAcceso(k)}" aria-label="${esc(n)}"><i></i></button></div>`).join("")}</div></section>`;
}

/* ---------- 🏠 Casa 3D (dalla 0.8.20.6 per tutti): la pagina c'è sempre, il codice si scarica solo quando la si apre ----------
   La vedono tutti (il disegno è di tutta la casa); disegnarla e cambiarla è solo per gli amministratori (✏️ Modifica, «tutta la casa» in ⚙️, Arreda). */
let MOD = null, inCarico = false, errore = null;
function carica() {
  if (!inCarico && !MOD) {
    inCarico = true; errore = null;
    import("./pages/casa3d.js").then(m => { MOD = m; inCarico = false; render(true); })
      .catch(e => { console.error("nduja casa3d", e); errore = e; inCarico = false; render(true); });
  }
  return `<div class="g"><section class="card"><div class="empty">${errore ? "⚠️ " + t("Non riesco a caricare la Casa 3D: ricarica la pagina.", "Can't load the 3D home: reload the page.") : "🏠 " + t("Carico la Casa 3D…", "Loading the 3D home…")}</div></section></div>`;
}
page("casa3d", {
  title: t("Casa 3D", "3D home"), short: t("Casa 3D", "3D home"), icon: "🏠", order: 5.5, editable: true,
  show: () => true,
  render: () => MOD ? MOD.pagina() : carica(),
  after: () => MOD?.dopo?.(),
});

/* ---------- ☕ Macchina del caffè (Laboratorio, 0.8.54): solo per chi l'ha accesa; il codice si scarica alla prima vista ---------- */
let CF = null, cfCarico = false, cfErrore = false;
const cfVede = () => isAdmin() && haCaffe() && labAcceso("caffe");
function cfModulo() {
  if (!CF && !cfCarico && !cfErrore) { cfCarico = true;
    import("./pages/caffe.js").then(m => { CF = m; }).catch(e => { console.error("nduja caffe", e); cfErrore = true; }).finally(() => { cfCarico = false; render(true); }); }
  return `<section class="card"><div class="empty">${cfErrore ? "⚠️ " + t("Non riesco a caricare la pagina: ricarica la plancia.", "Can't load the page: reload the dashboard.") : "☕ " + t("Un attimo…", "One moment…")}</div></section>`;
}
page("caffe", { title: t("Macchina del caffè", "Coffee machine"), short: t("Caffè", "Coffee"), icon: "☕", order: 35.6, editable: true,
  admin: true,   // senza, il menu la guarda «come un altro utente» (piena() in core.js) e non la mostra mai
  show: cfVede, badge: () => !!CF?.attiva(), render: () => CF ? CF.pagina() : `<div class="g">${cfModulo()}</div>` });
HOME_EXTRA.caffe = { title: () => t("Macchina del caffè", "Coffee machine"), show: cfVede, render: () => CF ? CF.homeCard() : cfModulo() };
