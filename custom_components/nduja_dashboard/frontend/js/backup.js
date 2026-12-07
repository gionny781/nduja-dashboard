/* 'Nduja Dashboard — 🛟 backup di Home Assistant (0.8.9, #15, solo amministratori).
   La plancia non ha un sistema suo: usa i backup automatici di Home Assistant (Impostazioni → Sistema → Backup) con i loro
   comandi WebSocket (homeassistant/components/backup/websocket.py, verificati su Home Assistant 2026.11):
     backup/config/info e backup/config/update   cosa salvare, quando, dove, quante copie tenere
     backup/agents/info                           dove si può salvare (questo Home Assistant, cartelle di rete, Google Drive, Cloud…)
     backup/info                                  elenco dei backup (lo chiede solo la scheda aperta: interroga anche Google Drive)
     backup/generate_with_automatic_settings      «Fai un backup adesso», con le stesse scelte dei backup automatici
     backup/subscribe_events                      avanzamento (fasi, caricamento su ogni posizione), riuscito o no
     supervisor/api GET /addons                   le app (add-on), solo con il Supervisor
   Diversi dalle ↩️ Copie di sicurezza (copie.js), che salvano solo le scelte della plancia.
   La chiave di cifratura la crea Home Assistant: qui non si legge e non si manda mai (backup/config/update la tiene com'è).
   Niente ripristino dalla plancia: per quello si apre la pagina di Home Assistant.
   Avvisi della Home (avvisi.js → VISTE.backupAvvisi): ultimo backup automatico non riuscito, o più vecchio dei giorni scelti (8 di partenza). */
import { ACT, CHG, LAYOUT, VISTE, UI, LOC, t, esc, ws, conn, card, render, toast, openSheet, isAdmin, apriHA, linkIntegrazione, linkBtn } from "./core.js";
import { cambia } from "./edit.js";
import { regole, REGOLE_DEF, REGOLE_LIM } from "./avvisi.js";
import { funzione, rigaFunzione } from "./integrazioni.js";

const CFG_TTL = 5 * 60e3, INFO_TTL = 5 * 60e3;   // l'elenco interroga anche Google Drive & co.: non troppo spesso
const BK = {
  cfg: null, cfgT: 0, cfgCarica: false, cfgErr: null,      // backup/config/info
  info: null, infoT: 0, infoCarica: false, infoErr: null,  // backup/info (elenco)
  agenti: null, agentiCarica: false,                       // backup/agents/info
  app: null, appCarica: false,                             // app del Supervisor
  sub: null, ev: null, up: {}, visto: false, esito: null,  // avanzamento: ultimo evento, caricamenti per posizione, esito dell'ultimo
  bozza: null, salva: false, parte: null, appScegli: null,
};
const FOLDERS = ["share", "media", "ssl", "addons/local"];
const GIORNI = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const LOCALI = ["hassio.local", "backup.local"];

/* ✨ «Cosa puoi aggiungere» (0.8.14): una copia dei backup fuori casa, finché non c'è nessun posto fuori da Home Assistant */
const fuoriCasa = () => (BK.agenti || []).some(a => !LOCALI.includes(a.agent_id));
funzione("backupFuori", { pagina: "aggiornamenti", paginaNome: () => t("Aggiornamenti · 🛟 Backup", "Updates · 🛟 Backups"), icona: "🛟", ord: 90.5, integ: ["google_drive"],
  titolo: () => t("Backup fuori casa", "Off-site backups"),
  cosa: () => t("Una copia dei backup di Home Assistant su Google Drive: se si rompe il disco o la scheda, la casa si ripristina da lì.", "A copy of Home Assistant's backups on Google Drive: if the disk or card breaks, the home is restored from there."),
  testo: () => t("Vuoi una copia anche fuori casa? Aggiungi Google Drive: poi torna qui, comparirà in questo elenco.", "Want a copy off-site too? Add Google Drive: then come back here, it will show up in this list."),
  passi: () => [t("Poi in Aggiornamenti → 🛟 Backup → ⚙️ spunta Google Drive tra i posti dove salvare.", "Then in Updates → 🛟 Backups → ⚙️ tick Google Drive among the places to save to.")],
  manca: () => { caricaAgenti(); return !!BK.agenti && !fuoriCasa(); } });

/* ---------- dati da Home Assistant ---------- */
const sconosciuto = e => /unknown_command|unknown command/i.test((e?.code || "") + " " + (e?.message || ""));
async function caricaCfg(forza) {
  if (!isAdmin() || !conn || BK.cfgCarica || (!forza && Date.now() - BK.cfgT < CFG_TTL)) return;
  BK.cfgCarica = true;
  try { BK.cfg = (await ws({ type: "backup/config/info" }))?.config || null; BK.cfgErr = null; }
  catch (e) { BK.cfgErr = sconosciuto(e) ? "manca" : e?.message || e?.code || "?"; }
  BK.cfgT = Date.now(); BK.cfgCarica = false;
  if (BK.bozza && !BK.salva && BK.cfg && !BK.bozza.toccata) BK.bozza = daCfg(BK.cfg);
  render();
}
async function caricaInfo(forza) {
  if (!isAdmin() || !conn || BK.infoCarica || (!forza && Date.now() - BK.infoT < INFO_TTL)) return;
  BK.infoCarica = true;
  try { BK.info = await ws({ type: "backup/info" }); BK.infoErr = null; }
  catch (e) { BK.infoErr = sconosciuto(e) ? "manca" : e?.message || e?.code || "?"; }
  BK.infoT = Date.now(); BK.infoCarica = false;
  /* abbonamento non riuscito: lo stato «in corso» lo prendo dall'elenco */
  if (!BK.sub && BK.info?.state === "create_backup" && !inCorso()) BK.ev = { manager_state: "create_backup", state: "in_progress", stage: null };
  render();
}
async function caricaAgenti() {
  if (!isAdmin() || !conn || BK.agentiCarica || BK.agenti) return;
  BK.agentiCarica = true;
  try { BK.agenti = (await ws({ type: "backup/agents/info" }))?.agents || []; } catch { BK.agenti = []; }
  BK.agentiCarica = false; render();
}
async function caricaApp() {
  if (BK.appCarica || BK.app) return;
  BK.appCarica = true;
  try { const r = await ws({ type: "supervisor/api", endpoint: "/addons", method: "get" });
    BK.app = (r?.addons || []).map(a => ({ slug: a.slug, name: a.name || a.slug })).sort((a, b) => a.name.localeCompare(b.name, LOC)); }
  catch { BK.app = []; }
  BK.appCarica = false; render();
}
/** avanzamento dei backup: un abbonamento solo, per tutta la sessione (la connessione lo rifà da sola dopo un riavvio) */
function abbonati() {
  if (BK.sub !== null || !isAdmin() || !conn?.subscribeMessage) return;
  BK.sub = false;
  conn.subscribeMessage(evento, { type: "backup/subscribe_events" }).then(u => { BK.sub = u; }).catch(() => { BK.sub = false; });
}
function evento(e) {
  if (!e || typeof e !== "object") return;
  /* di nuovo a riposo: se un backup era in corso senza che sia arrivato com'è finito, rileggo lo stato (niente messaggio: non so se è riuscito) */
  if (e.manager_state !== "create_backup") { if (inCorso()) { BK.cfgT = 0; BK.infoT = 0; caricaCfg(true); caricaInfo(true); } BK.ev = null; BK.up = {}; BK.visto = false; return render(); }
  /* il caricamento arriva anche ogni secondo: ridisegno solo dove si vede l'avanzamento (scheda aperta, Impostazioni, Aggiornamenti) */
  if ("uploaded_bytes" in e) { BK.up[e.agent_id] = { u: +e.uploaded_bytes || 0, t: +e.total_bytes || 0 }; if (UI.sheet || ["impostazioni", "aggiornamenti"].includes(UI.page)) render(); return; }
  if (e.state === "in_progress") { BK.ev = e; BK.visto = true; BK.esito = null; return render(); }
  if (e.state === "completed" || e.state === "failed") fine(e);
  render();
}
/** fine di un backup: lo dico solo se l'ho visto partire (al primo abbonamento arriva anche l'ultimo evento vecchio) */
function fine(e) {
  const visto = BK.visto; BK.visto = false; BK.ev = null; BK.up = {};
  if (visto) BK.esito = { ok: e.state !== "failed", reason: e.reason || null, t: Date.now() };
  BK.cfgT = 0; BK.infoT = 0; caricaCfg(true); caricaInfo(true);
  if (visto) toast(e.state === "failed" ? "🛟 " + t("Backup non riuscito", "Backup failed") + (e.reason ? ": " + motivo(e.reason) : "") : "🛟 " + t("Backup fatto ✅", "Backup done ✅"), e.state === "failed");
}
const inCorso = () => BK.ev?.manager_state === "create_backup" && BK.ev.state === "in_progress";

/* ---------- stato in poche parole (Impostazioni, Aggiornamenti, Avvisi) ---------- */
const ms = iso => iso ? new Date(iso).getTime() : 0;
const configurati = c => !!c?.automatic_backups_configured && (c.create_backup?.agent_ids || []).length > 0;
/** stato dei backup automatici, o null (non amministratore, non ancora caricato) */
export function statoBackup() {
  if (!isAdmin()) return null;
  abbonati(); caricaCfg();
  if (BK.cfgErr === "manca") return { manca: true };
  const c = BK.cfg; if (!c) return null;
  const ultimo = c.last_completed_automatic_backup, tentato = c.last_attempted_automatic_backup, run = inCorso();
  const fallito = !run && !!tentato && ms(tentato) > ms(ultimo);
  const giorni = ultimo ? (Date.now() - ms(ultimo)) / 864e5 : null;
  return { conf: configurati(c), run, fallito, ultimo, tentato, prossimo: c.next_automatic_backup, giorni, mai: c.schedule?.recurrence === "never", cifrati: !!c.create_backup?.password };
}
VISTE.backupConf = () => !!statoBackup()?.conf;

/* date «da persone»: oggi alle 3:00, ieri alle 3:00, domani alle 4:45, lun 1 dic alle 3:00 */
const ora = d => d.toLocaleTimeString(LOC, { hour: "numeric", minute: "2-digit" });
function quando(iso) {
  if (!iso) return "—";
  const d = new Date(iso), g = new Date(d).setHours(0, 0, 0, 0), oggi = new Date().setHours(0, 0, 0, 0), diff = Math.round((g - oggi) / 864e5);
  const giorno = diff === 0 ? t("oggi", "today") : diff === -1 ? t("ieri", "yesterday") : diff === 1 ? t("domani", "tomorrow")
    : d.toLocaleDateString(LOC, { weekday: "short", day: "numeric", month: "short" });
  return giorno + t(" alle ", " at ") + ora(d);
}
const dim = b => !b ? "—" : b >= 1e9 ? (b / 1e9).toLocaleString(LOC, { maximumFractionDigits: 1 }) + " GB" : b >= 1e6 ? Math.round(b / 1e6) + " MB" : Math.max(1, Math.round(b / 1e3)) + " kB";
/** riga breve: [icona, testo, classe] */
function riassunto(s) {
  if (s.manca) return ["⚪", t("Backup di Home Assistant non disponibili (servono Home Assistant 2025.1 o più recente e l'integrazione Backup).", "Home Assistant backups not available (needs Home Assistant 2025.1 or newer and the Backup integration)."), ""];
  if (s.run) return ["⏳", t("Backup in corso", "Backup in progress") + (avanz().pct != null ? " · " + avanz().pct + "%" : "…"), "run"];
  if (!s.conf) return ["⚪", t("Backup automatici non ancora attivi", "Automatic backups not set up yet"), "warn"];
  if (s.fallito) return ["❌", t("Backup automatico non riuscito, ", "Automatic backup failed, ") + quando(s.tentato), "bad"];
  if (!s.ultimo) return ["🕓", t("Ancora nessun backup automatico", "No automatic backup yet"), ""];
  const vecchio = s.giorni > regole().backupGiorni;
  return [vecchio ? "⚠️" : "✅", t("Ultimo backup: ", "Last backup: ") + quando(s.ultimo) + (vecchio ? t(` (${Math.floor(s.giorni)} giorni fa)`, ` (${Math.floor(s.giorni)} days ago)`) : ""), vecchio ? "warn" : "ok"];
}
const prossimoTesto = s => !s.conf || s.run ? "" : [s.fallito ? (s.ultimo ? t("Ultimo riuscito: ", "Last successful: ") + quando(s.ultimo) : t("Nessun backup automatico riuscito", "No successful automatic backup")) : "",
  s.mai ? t("Niente backup automatici: solo a mano", "No automatic backups: manual only") : s.prossimo ? t("Prossimo: ", "Next: ") + quando(s.prossimo) : ""].filter(Boolean).join(" · ");

/* ---------- avanzamento ---------- */
const FASI = () => ({ addon_repositories: [t("Preparo le app", "Preparing apps"), 5], docker_config: [t("Preparo le app", "Preparing apps"), 8], home_assistant: [t("Salvo le impostazioni e la cronologia", "Saving settings and history"), 15],
  addons: [t("Salvo le app", "Saving apps"), 35], await_addon_restarts: [t("Riavvio le app", "Restarting apps"), 55], folders: [t("Salvo le cartelle", "Saving folders"), 62],
  finishing_file: [t("Chiudo il file", "Finishing the file"), 72], upload_to_agents: [t("Carico nelle posizioni scelte", "Uploading to the chosen locations"), 78], cleaning_up: [t("Faccio pulizia", "Cleaning up"), 97] });
/** { pct, fase, righe: [[nome, caricato, totale]] } */
function avanz() {
  const f = FASI()[BK.ev?.stage], up = Object.entries(BK.up);
  let pct = f ? f[1] : null;
  if (BK.ev?.stage === "upload_to_agents" && up.length) { const r = up.reduce((s, [, x]) => s + (x.t ? x.u / x.t : 0), 0) / up.length; pct = Math.round(78 + 19 * Math.min(1, r)); }
  return { pct, fase: f ? f[0] : t("Inizio", "Starting"), righe: up.map(([id, x]) => [nomeAgente(id), x.u, x.t]) };
}
const MOTIVI = () => ({ upload_failed: t("caricamento non riuscito", "upload failed"), backup_agent_error: t("errore di una posizione", "location error"), backup_agent_unreachable: t("una posizione non risponde", "a location doesn't respond"),
  backup_manager_error: t("errore di Home Assistant", "Home Assistant error"), backup_reader_writer_error: t("errore nello scrivere il file", "error writing the file"), multiple_errors: t("più errori", "several errors"), unknown_error: t("errore sconosciuto", "unknown error") });
const motivo = r => MOTIVI()[r] || String(r || "").replace(/_/g, " ");

/* ---------- posizioni ---------- */
const DOM_NOMI = { google_drive: "Google Drive", cloud: "Home Assistant Cloud", onedrive: "OneDrive", onedrive_for_business: "OneDrive", dropbox: "Dropbox", synology_dsm: "Synology",
  backblaze_b2: "Backblaze B2", aws_s3: "Amazon S3", s3: "S3", webdav: "WebDAV", idrive_e2: "IDrive e2", azure_storage: "Azure", sftp_storage: "SFTP", nextcloud: "Nextcloud" };
const locale = id => LOCALI.includes(id);
function nomeAgente(id) {
  if (locale(id)) return t("Questo Home Assistant", "This Home Assistant");
  const a = (BK.agenti || []).find(x => x.agent_id === id), [dom, ...r] = id.split("."), resto = r.join(".");
  if (dom === "hassio") return a?.name || resto;   // cartella di rete del Supervisor (NAS)
  const n = DOM_NOMI[dom] || dom.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  return (BK.agenti || []).filter(x => x.agent_id.split(".")[0] === dom).length > 1 ? n + ": " + (a?.name || resto) : n;
}
const iconaAgente = id => locale(id) ? "💾" : id.startsWith("hassio.") ? "🗄️" : "☁️";
const sottoAgente = id => locale(id) ? t("Sul disco di Home Assistant: veloce, ma se si rompe il disco si perde anche il backup.", "On Home Assistant's disk: fast, but if the disk breaks the backup is lost too.")
  : id.startsWith("hassio.") ? t("Cartella di rete (NAS)", "Network folder (NAS)") : t("Fuori casa: al sicuro anche se si rompe Home Assistant.", "Off-site: safe even if Home Assistant breaks.");
const conSupervisor = () => (BK.agenti || []).some(a => a.agent_id.startsWith("hassio.")) || (BK.cfg?.create_backup?.agent_ids || []).some(id => id.startsWith("hassio."));

/* ---------- bozza delle scelte (si salva tutta insieme) ---------- */
function daCfg(c) {
  const cb = c?.create_backup || {}, sc = c?.schedule || {}, r = c?.retention || {};
  return {
    agent_ids: [...(cb.agent_ids || [])], include_database: cb.include_database !== false, include_all_addons: !!cb.include_all_addons,
    include_addons: [...(cb.include_addons || [])], include_folders: [...(cb.include_folders || [])],
    recurrence: sc.recurrence || "never", days: [...(sc.days || [])], time: sc.time ? String(sc.time).slice(0, 5) : null,
    tieni: r.copies != null ? "copies" : r.days != null ? "days" : "sempre", copie: r.copies ?? 3, giorni: r.days ?? 30,
  };
}
const stessi = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());
const tutto = b => b.include_database && (!conSupervisor() || (b.include_all_addons && FOLDERS.every(f => b.include_folders.includes(f))));
/** cosa mandare a backup/config/update: solo le parti cambiate. schedule e retention vanno mandate intere
    (Home Assistant le rifà da capo con i valori mancanti di partenza); create_backup si unisce a quello che c'è (la chiave resta). */
export function modifiche(c = BK.cfg, b = BK.bozza) {
  if (!c || !b) return {};
  const o = daCfg(c), p = {}, cb = {}, sup = conSupervisor();
  if (!stessi(b.agent_ids, o.agent_ids)) cb.agent_ids = [...b.agent_ids].sort((x, y) => locale(y) - locale(x));
  if (b.include_database !== o.include_database) cb.include_database = b.include_database;
  if (sup && (b.include_all_addons !== o.include_all_addons || (!b.include_all_addons && !stessi(b.include_addons, o.include_addons)))) {
    cb.include_all_addons = b.include_all_addons; cb.include_addons = b.include_all_addons ? [] : [...b.include_addons]; }
  if (sup && !stessi(b.include_folders, o.include_folders)) cb.include_folders = FOLDERS.filter(f => b.include_folders.includes(f));
  if (Object.keys(cb).length) p.create_backup = cb;
  const giorniOk = b.recurrence === "custom_days" ? GIORNI.filter(g => b.days.includes(g)) : o.days;
  if (b.recurrence !== o.recurrence || b.time !== o.time || (b.recurrence === "custom_days" && !stessi(b.days, o.days)))
    p.schedule = { recurrence: b.recurrence, days: giorniOk, time: b.time };
  /* retention solo se l'hai toccata (Home Assistant può averne due insieme, copie e giorni: se non la tocchi resta com'è) */
  if (b.tieni !== o.tieni || (b.tieni === "copies" && b.copie !== o.copie) || (b.tieni === "days" && b.giorni !== o.giorni))
    p.retention = { copies: b.tieni === "copies" ? b.copie : null, days: b.tieni === "days" ? b.giorni : null };
  return p;
}
/** cosa non va nella bozza (il pulsante Salva resta spento) */
function problema(b) {
  if (!b.agent_ids.length) return t("Scegli almeno un posto dove salvare.", "Choose at least one place to save to.");
  if (b.recurrence === "custom_days" && !b.days.length) return t("Scegli almeno un giorno.", "Choose at least one day.");
  if (b.tieni === "copies" && !(b.copie >= 1)) return t("Tieni almeno 1 copia.", "Keep at least 1 copy.");
  if (b.tieni === "days" && !(b.giorni >= 1)) return t("Tieni le copie almeno 1 giorno.", "Keep copies at least 1 day.");
  if (b.time != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) return t("Orario non valido.", "Invalid time.");
  return null;
}

/* ---------- scheda ---------- */
const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${esc(k)}">${n}</button>`).join("")}</div>`;
const ck = (on, act, v, testo, sotto = "", extra = "") => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-v="${esc(v)}" role="checkbox" aria-checked="${on}"><span class="bx"></span><span class="tx"><b>${testo}</b>${sotto ? `<small class="bk1sm">${sotto}</small>` : ""}</span>${extra}</button>`;
const aiuto = s => `<p class="small muted bk1p">${s}</p>`;
const testa = sotto => `<div class="sh-head"><div><h3>🛟 ${t("Backup di Home Assistant", "Home Assistant backups")}</h3>${sotto ? `<div class="small muted">${sotto}</div>` : ""}</div><button class="x" data-act="sheetClose" aria-label="${t("Chiudi", "Close")}">×</button></div>`;

function statoBox(s) {
  const [ic, tx, cls] = riassunto(s), A = avanz(), pt = prossimoTesto(s);
  const esito = BK.esito && Date.now() - BK.esito.t < 120e3 ? BK.esito : null;
  return `<div class="bk1s ${cls}"><span class="bk1si" aria-hidden="true">${ic}</span><div class="bk1st"><b>${esc(tx)}</b>${pt ? `<span>${esc(pt)}</span>` : ""}
      ${s.run ? `<div class="pb69" role="progressbar" aria-valuemin="0" aria-valuemax="100" ${A.pct != null ? `aria-valuenow="${A.pct}"` : ""}><i style="width:${A.pct ?? 35}%" class="${A.pct == null ? "ind" : ""}"></i></div>
        <span class="bk1sf">${esc(A.fase)}${A.righe.length ? ` (${dim(Math.max(...A.righe.map(r => r[2])))})` + A.righe.map(([n, u, tt]) => ` · ${esc(n)} ${tt ? Math.round(100 * u / tt) : 0}%`).join("") : ""}</span>` : ""}
      ${esito && !s.run ? `<span class="bk1sf ${esito.ok ? "ok" : "bad"}">${esito.ok ? "✅ " + t("Backup appena fatto", "Backup just done") : "❌ " + t("Non riuscito", "Failed") + (esito.reason ? ": " + esc(motivo(esito.reason)) : "")}</span>` : ""}</div>
    ${s.conf ? `<button class="btn pri bk1go" data-act="bkOra" ${s.run ? "disabled" : ""}>${s.run ? "⏳ " + t("In corso…", "Running…") : "🛟 " + t("Fai un backup adesso", "Back up now")}</button>` : ""}</div>`;
}

/** in «Solo alcune parti»: cosa resta fuori adesso, in una riga */
function fuoriTesto(b, sup, cartelle) {
  const F = [...(b.include_database ? [] : [t("cronologia", "history")]), ...(sup && !b.include_all_addons ? [b.include_addons.length ? t("alcune app", "some apps") : t("le app", "the apps")] : []),
    ...(sup ? FOLDERS.filter(f => !b.include_folders.includes(f)).map(f => t("cartella ", "folder ") + cartelle[f][1]) : [])];
  return (F.length ? t("Adesso restano fuori: ", "Left out now: ") + esc(F.join(", ")) + ". " : "") + t("Togli solo quello che sai di poter perdere.", "Only remove what you know you can lose.");
}
function sezCosa(b) {
  const sup = conSupervisor(), T = tutto(b), parte = BK.parte ?? !T;
  const cartelle = { share: ["📁", "share", t("file condivisi tra le app", "files shared between apps")], media: ["🎞️", "media", t("foto, video e musica: può essere molto grande", "photos, video and music: can be very large")],
    ssl: ["🔐", "ssl", t("certificati", "certificates")], "addons/local": ["🧩", t("app locali", "local apps"), t("app fatte da te", "apps you made")] };
  const appModo = b.include_all_addons ? "tutte" : BK.appScegli || b.include_addons.length ? "scegli" : "nessuna";
  return `<div class="fl1">📦 ${t("Cosa salvare", "What to save")}</div>
    ${seg("bkCosa", parte ? "parte" : "tutto", [["tutto", "✅ " + t("Tutto (consigliato)", "Everything (recommended)")], ["parte", t("Solo alcune parti", "Only some parts")]])}
    ${aiuto(parte ? fuoriTesto(b, sup, cartelle)
      : sup ? t("Impostazioni di Home Assistant, cronologia, tutte le app e le cartelle. Se nella cartella «media» tieni video o foto pesanti, scegli «Solo alcune parti» e togli quella.", "Home Assistant settings, history, all apps and folders. If you keep heavy videos or photos in the «media» folder, choose «Only some parts» and remove it.")
        : t("Impostazioni di Home Assistant e cronologia.", "Home Assistant settings and history."))}
    ${parte ? `<div class="cks1 bk1c">
      ${ck(true, "bkNo", "", "⚙️ " + t("Impostazioni di Home Assistant", "Home Assistant settings"), t("ci sono sempre: integrazioni, automazioni, dispositivi, utenti", "always included: integrations, automations, devices, users"), `<span class="st">🔒</span>`)}
      ${ck(b.include_database, "bkDb", "", "📈 " + t("Cronologia (database)", "History (database)"), t("grafici, consumi, statistiche: spesso è la parte più grande", "charts, energy, statistics: often the largest part"))}
      ${sup ? FOLDERS.map(f => ck(b.include_folders.includes(f), "bkCart", f, cartelle[f][0] + " " + t("Cartella ", "Folder ") + esc(cartelle[f][1]), cartelle[f][2])).join("") : ""}</div>
      ${sup ? `<div class="bk1r"><span class="small">🧩 ${t("App (add-on)", "Apps (add-ons)")}</span>${seg("bkApp", appModo, [["tutte", t("Tutte", "All")], ["scegli", t("Scelgo io", "I choose")], ["nessuna", t("Nessuna", "None")]])}</div>
        ${appModo === "scegli" ? (BK.app ? (BK.app.length ? `<div class="cks1 bk1c">${BK.app.map(a => ck(b.include_addons.includes(a.slug), "bkApp1", a.slug, esc(a.name), esc(a.slug))).join("")}</div>`
          : aiuto(t("Non trovo app installate.", "No installed apps found."))) : aiuto(t("Carico le app…", "Loading apps…"))) : ""}`
        : aiuto("ℹ️ " + t("Home Assistant è installato senza Supervisor: app e cartelle non ci sono, si salvano impostazioni e cronologia.", "Home Assistant is installed without the Supervisor: there are no apps or folders, settings and history are saved."))}` : ""}`;
}
function sezQuando(b) {
  const nomi = { mon: t("Lun", "Mon"), tue: t("Mar", "Tue"), wed: t("Mer", "Wed"), thu: t("Gio", "Thu"), fri: t("Ven", "Fri"), sat: t("Sab", "Sat"), sun: t("Dom", "Sun") };
  return `<div class="fl1">🕓 ${t("Quando", "When")}</div>
    ${seg("bkRic", b.recurrence, [["daily", t("Ogni giorno", "Every day")], ["custom_days", t("Alcuni giorni", "Some days")], ["never", t("Mai, solo a mano", "Never, manual only")]])}
    ${b.recurrence === "custom_days" ? `<div class="bk1g" role="group" aria-label="${t("Giorni", "Days")}">${GIORNI.map(g => `<button class="${b.days.includes(g) ? "act" : ""}" data-act="bkGiorno" data-v="${g}" aria-pressed="${b.days.includes(g)}">${nomi[g]}</button>`).join("")}</div>` : ""}
    ${b.recurrence !== "never" ? `<div class="bk1r"><span class="small">${t("Orario", "Time")}</span>${seg("bkOraModo", b.time == null ? "auto" : "scelta", [["auto", t("Automatico", "Automatic")], ["scelta", t("Scelgo io", "I choose")]])}
      ${b.time != null ? `<input class="bk1t" type="time" value="${esc(b.time)}" data-chg="bkOrario" aria-label="${t("Orario del backup", "Backup time")}">` : ""}</div>
      ${aiuto(b.time == null ? t("Tra le 4:45 e le 5:45, dopo la pulizia notturna del database: è quello che consiglia Home Assistant.", "Between 4:45 and 5:45, after the nightly database cleanup: what Home Assistant recommends.")
        : t("Meglio di notte, quando la casa e la rete sono tranquille.", "Better at night, when the home and the network are quiet."))}`
      : aiuto(t("Niente backup da soli: li fai tu con «Fai un backup adesso». Sconsigliato.", "No automatic backups: you make them with «Back up now». Not recommended."))}`;
}
function sezDove(b) {
  const A = BK.agenti || [], ids = [...new Set([...A.map(a => a.agent_id), ...b.agent_ids])].sort((x, y) => locale(y) - locale(x) || nomeAgente(x).localeCompare(nomeAgente(y), LOC));
  const ag = BK.cfg?.agents || {};
  const riga = id => { const on = b.agent_ids.includes(id), manca = !A.some(a => a.agent_id === id), prot = ag[id]?.protected !== false, ret = ag[id]?.retention;
    const sotto = (manca ? "⚠️ " + t("Non disponibile adesso", "Not available right now") + " · " : "") + sottoAgente(id)
      + (on ? " · " + (prot ? "🔒 " + t("cifrati", "encrypted") : "🔓 " + t("non cifrati", "not encrypted")) : "")
      + (on && ret ? " · " + (ret.copies ? t(`tiene ${ret.copies} copie`, `keeps ${ret.copies} copies`) : ret.days ? t(`tiene ${ret.days} giorni`, `keeps ${ret.days} days`) : t("tiene tutto", "keeps everything")) + " " + t("(regola sua, in Home Assistant)", "(its own rule, in Home Assistant)") : "");
    return ck(on, "bkDove", id, iconaAgente(id) + " " + esc(nomeAgente(id)), esc(sotto)); };
  const gd = A.some(a => a.agent_id.startsWith("google_drive."));
  const fuori = b.agent_ids.some(id => !locale(id));
  return `<div class="fl1">📍 ${t("Dove", "Where")}</div>
    ${BK.agenti ? `<div class="cks1 bk1c bk1d">${ids.map(riga).join("")}</div>` : aiuto(t("Carico le posizioni…", "Loading locations…"))}
    ${BK.agenti && !gd ? rigaFunzione("backupFuori", { integ: ["google_drive"] }) : ""}
    ${BK.agenti && b.agent_ids.length && !fuori ? aiuto("💡 " + t("Consiglio: scegli anche un posto fuori da Home Assistant (Google Drive, un NAS…): se si rompe il disco, il backup si salva.", "Tip: also choose a place outside Home Assistant (Google Drive, a NAS…): if the disk breaks, the backup survives.")) : ""}`;
}
function sezTieni(b) {
  return `<div class="fl1">🗂️ ${t("Quante copie tenere", "How many copies to keep")}</div>
    ${seg("bkTieni", b.tieni, [["copies", t("Le ultime…", "The latest…")], ["days", t("Per… giorni", "For… days")], ["sempre", t("Tutte", "All")]])}
    ${b.tieni !== "sempre" ? `<div class="bk1r"><input class="bk1n" type="number" inputmode="numeric" min="1" max="999" value="${b.tieni === "copies" ? b.copie : b.giorni}" data-chg="bkTieniN" aria-label="${b.tieni === "copies" ? t("Copie da tenere", "Copies to keep") : t("Giorni", "Days")}">
      <span class="small">${b.tieni === "copies" ? t("copie", "copies") : t("giorni", "days")}</span></div>` : ""}
    ${aiuto(b.tieni === "copies" ? t("Quando ne arriva una nuova, la più vecchia si cancella da sola. Vale per i backup automatici, in ogni posizione.", "When a new one arrives, the oldest is deleted by itself. Applies to automatic backups, in every location.")
      : b.tieni === "days" ? t("Quelli più vecchi di così si cancellano da soli.", "Older ones are deleted by themselves.")
        : t("Non si cancella niente: tieni d'occhio lo spazio, soprattutto su Google Drive.", "Nothing is deleted: keep an eye on space, especially on Google Drive."))}`;
}
function sezChiave(s) {
  return `<div class="fl1">🔑 ${t("Chiave di cifratura", "Encryption key")}</div>
    <div class="bk1k"><span>${s.cifrati ? t("I backup sono cifrati con una chiave creata da Home Assistant. <b>Senza la chiave non si possono ripristinare</b>: conservala fuori da Home Assistant (un gestore di password, un foglio stampato).", "Backups are encrypted with a key created by Home Assistant. <b>Without the key they can't be restored</b>: keep it outside Home Assistant (a password manager, a printed sheet).")
      : t("Non c'è una chiave: i backup non sono cifrati. Puoi crearla in Home Assistant.", "There's no key: backups aren't encrypted. You can create one in Home Assistant.")}</span>
      <div class="row bk1kb"><button class="btn sm" data-act="bkHA" data-v="/config/backup/settings">🔑 ${s.cifrati ? t("Vedi o scarica la chiave in Home Assistant", "View or download the key in Home Assistant") : t("Apri in Home Assistant", "Open in Home Assistant")} ›</button></div>
      <small class="muted">${t("La plancia non la legge e non la mostra mai.", "The dashboard never reads or shows it.")}</small></div>`;
}
function sezAvvisi() {
  const r = regole(), on = !(LAYOUT.avvisi?.off || []).includes("backup");
  return `<div class="fl1">🔔 ${t("Avviso nella Home", "Alert on Home")}</div>
    ${seg("bkAvv", on ? "1" : "0", [["1", t("Acceso", "On")], ["0", t("Spento", "Off")]])}
    ${on ? `<div class="bk1r"><span class="small">${t("Se l'ultimo backup non riesce o ha più di", "If the last backup fails or is older than")}</span><input class="bk1n" type="number" inputmode="numeric" min="${REGOLE_LIM.backupGiorni[0]}" max="${REGOLE_LIM.backupGiorni[1]}" value="${r.backupGiorni}" data-chg="bkAvvN" aria-label="${t("Giorni", "Days")}"><span class="small">${t("giorni", "days")}</span></div>` : ""}
    ${aiuto(t("Lo vedono solo gli amministratori, negli Avvisi della Home.", "Only admins see it, in the Home Alerts."))}`;
}
function sezElenco() {
  const I = BK.info;
  if (BK.infoErr && BK.infoErr !== "manca") return `<div class="fl1">🗃️ ${t("Ultimi backup", "Latest backups")}</div><div class="note1">${t("Non riesco a leggere l'elenco: ", "I can't read the list: ")}${esc(BK.infoErr)}</div>`;
  if (!I) return `<div class="fl1">🗃️ ${t("Ultimi backup", "Latest backups")}</div>${aiuto(t("Carico l'elenco… (con Google Drive può volerci qualche secondo)", "Loading the list… (with Google Drive it can take a few seconds)"))}`;
  const L = [...(I.backups || [])].sort((a, b) => ms(b.date) - ms(a.date)), err = Object.keys(I.agent_errors || {});
  const tipo = x => x.with_automatic_settings ? t("Automatico", "Automatic") : /^(home assistant|core|supervisor)\b|\bupdate\b|aggiornament/i.test(x.name || "") ? t("Prima di un aggiornamento", "Before an update") : t("Fatto a mano", "Manual");
  const riga = x => { const ag = Object.keys(x.agents || {}), falliti = x.failed_agent_ids || [], size = Math.max(0, ...ag.map(a => x.agents[a]?.size || 0)), prot = ag.some(a => x.agents[a]?.protected);
    const ok = !falliti.length && !(x.failed_addons || []).length && !(x.failed_folders || []).length;
    const note = [...(falliti.length ? [t("non caricato su ", "not uploaded to ") + falliti.map(nomeAgente).join(", ")] : []), ...((x.failed_addons || []).length ? [t("app non salvate: ", "apps not saved: ") + x.failed_addons.map(a => a.name || a.slug).join(", ")] : []), ...((x.failed_folders || []).length ? [t("cartelle non salvate: ", "folders not saved: ") + x.failed_folders.join(", ")] : [])];
    return `<div class="cp1r bk1l"><span class="cp1i" aria-hidden="true">${ok ? "✅" : "⚠️"}</span><div class="cp1t"><b>${esc(quando(x.date))}</b>
      <span>${esc(tipo(x))}${x.homeassistant_version ? " · Home Assistant " + esc(x.homeassistant_version) : ""}</span>
      <small>${esc(dim(size))} · ${ag.map(a => iconaAgente(a) + " " + esc(nomeAgente(a))).join(", ")}${prot ? " · 🔒" : ""}</small>${note.length ? `<small class="bk1w">⚠️ ${esc(note.join(" · "))}</small>` : ""}</div></div>`; };
  return `<div class="fl1">🗃️ ${t("Ultimi backup", "Latest backups")} <span class="tag">${L.length}</span></div>
    ${err.length ? `<div class="note1">⚠️ ${t("Non risponde: ", "Not responding: ")}${err.map(a => esc(nomeAgente(a))).join(", ")}. ${t("L'elenco potrebbe essere incompleto.", "The list may be incomplete.")}</div>` : ""}
    ${L.length ? `<div class="cp1l">${L.slice(0, 8).map(riga).join("")}</div>` : aiuto(t("Ancora nessun backup.", "No backups yet."))}
    ${L.length > 8 ? aiuto(t(`E altri ${L.length - 8} più vecchi.`, `And ${L.length - 8} older ones.`)) : ""}
    <div class="row bk1kb"><button class="btn sm" data-act="bkHA" data-v="/config/backup/backups">↩️ ${t("Ripristina o scarica in Home Assistant", "Restore or download in Home Assistant")} ›</button></div>`;
}
function scheda() {
  caricaInfo(); caricaAgenti(); caricaCfg();
  const sotto = t("Tutto Home Assistant (impostazioni, cronologia, app), con i backup automatici di Home Assistant. Diversi dalle ↩️ Copie di sicurezza, che salvano solo le scelte della plancia.",
    "All of Home Assistant (settings, history, apps), with Home Assistant's automatic backups. Different from ↩️ Safety copies, which save only the dashboard's choices.");
  const s = statoBackup();
  if (!s) return testa(sotto) + (BK.cfgErr ? `<div class="note1">${t("Non riesco a leggere i backup: ", "I can't read the backups: ")}${esc(BK.cfgErr)}</div>` : `<div class="empty">${t("Carico…", "Loading…")}</div>`);
  if (s.manca) return testa(sotto) + `<div class="note1">${esc(riassunto(s)[1])}</div>`;
  if (!s.conf) return testa(sotto) + statoBox(s) + `<div class="bk1k bk1n0"><b>${t("Prima volta: attivali in Home Assistant", "First time: turn them on in Home Assistant")}</b>
      <span>${t("Home Assistant ti fa creare e salvare la chiave di cifratura, che serve per ripristinare. Due minuti; poi torni qui e regoli tutto dalla plancia.", "Home Assistant has you create and save the encryption key, needed to restore. Two minutes; then come back here and set everything from the dashboard.")}</span>
      <div class="row bk1kb"><button class="btn pri" data-act="bkHA" data-v="/config/backup/overview">🛟 ${t("Attiva i backup automatici", "Set up automatic backups")} ›</button></div></div>` + sezElenco();
  if (!BK.bozza) BK.bozza = daCfg(BK.cfg);
  if (conSupervisor() && (BK.appScegli || BK.bozza.include_addons.length) && !BK.bozza.include_all_addons) caricaApp();
  const b = BK.bozza, P = modifiche(), cambiato = Object.keys(P).length > 0, pr = problema(b);
  return testa(sotto) + statoBox(s) + sezCosa(b) + sezQuando(b) + sezDove(b) + sezTieni(b)
    + `<div class="bk1sv ${cambiato ? "on" : ""}">${pr && cambiato ? `<span class="small bk1w">⚠️ ${esc(pr)}</span>` : cambiato ? `<span class="small">${t("Modifiche da salvare", "Changes to save")}</span>` : `<span class="small muted">✓ ${t("Come in Home Assistant", "Same as in Home Assistant")}</span>`}
      ${cambiato ? `<span class="grow"></span><button class="btn" data-act="bkAnnulla">${t("Annulla", "Undo")}</button><button class="btn pri" data-act="bkSalva" ${pr || BK.salva ? "disabled" : ""}>${BK.salva ? "⏳" : "💾"} ${t("Salva in Home Assistant", "Save to Home Assistant")}</button>` : ""}</div>`
    + sezChiave(s) + sezAvvisi() + sezElenco();
}

/* ---------- azioni ---------- */
const tocca = f => el => { const b = BK.bozza; if (!b) return; f(b, el); b.toccata = true; render(); };
const alterna = (L, v) => { const i = L.indexOf(v); i < 0 ? L.push(v) : L.splice(i, 1); };
Object.assign(ACT, {
  bkApri: () => { BK.bozza = null; BK.parte = null; BK.appScegli = null; BK.agenti = null; caricaCfg(true); caricaInfo(true); openSheet(scheda); },
  bkHA: el => apriHA(el.dataset.v),
  bkOra: async el => {
    if (inCorso() || el.disabled) return;
    BK.ev = { manager_state: "create_backup", state: "in_progress", stage: null }; BK.visto = true; BK.esito = null; render(true);
    try { await ws({ type: "backup/generate_with_automatic_settings" }); toast("🛟 " + t("Backup avviato: continua da solo, puoi chiudere", "Backup started: it carries on by itself, you can close")); }
    catch (e) { BK.ev = null; BK.visto = false; toast(t("Backup non avviato: ", "Backup not started: ") + (e.message || e.code), true); render(true); }
  },
  bkCosa: tocca((b, el) => { if (el.dataset.v === "tutto") { BK.parte = false; b.include_database = true; if (conSupervisor()) { b.include_all_addons = true; b.include_addons = []; b.include_folders = [...FOLDERS]; } BK.appScegli = null; } else BK.parte = true; }),
  bkNo: () => toast("⚙️ " + t("Le impostazioni di Home Assistant ci sono sempre", "Home Assistant settings are always included")),
  bkDb: tocca(b => { b.include_database = !b.include_database; }),
  bkCart: tocca((b, el) => alterna(b.include_folders, el.dataset.v)),
  bkApp: tocca((b, el) => { const v = el.dataset.v; b.include_all_addons = v === "tutte"; BK.appScegli = v === "scegli";
    if (v !== "scegli") b.include_addons = []; }),
  bkApp1: tocca((b, el) => alterna(b.include_addons, el.dataset.v)),
  bkRic: tocca((b, el) => { b.recurrence = el.dataset.v; if (b.recurrence === "custom_days" && !b.days.length) b.days = ["mon", "wed", "fri"]; }),
  bkGiorno: tocca((b, el) => alterna(b.days, el.dataset.v)),
  bkOraModo: tocca((b, el) => { b.time = el.dataset.v === "auto" ? null : b.time || "03:00"; }),
  bkDove: tocca((b, el) => alterna(b.agent_ids, el.dataset.v)),
  bkTieni: tocca((b, el) => { b.tieni = el.dataset.v; }),
  bkAnnulla: () => { BK.bozza = daCfg(BK.cfg); BK.parte = null; BK.appScegli = null; render(true); },
  bkSalva: async () => {
    const P = modifiche(); if (!Object.keys(P).length || problema(BK.bozza) || BK.salva) return;
    BK.salva = true; render(true);
    try {
      await ws({ type: "backup/config/update", ...P });
      BK.bozza.toccata = false; await caricaCfg(true); BK.bozza = daCfg(BK.cfg); BK.parte = null; BK.appScegli = null;
      if (P.retention) setTimeout(() => caricaInfo(true), 1500);   // con meno copie da tenere Home Assistant cancella le più vecchie
      toast("💾 " + t("Backup: scelte salvate in Home Assistant", "Backups: choices saved in Home Assistant"));
    } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
    finally { BK.salva = false; render(true); }
  },
  bkAvv: el => cambia(l => { const a = { ...(l.avvisi || {}) }, off = new Set(a.off || []); el.dataset.v === "1" ? off.delete("backup") : off.add("backup");
    if (off.size) a.off = [...off]; else delete a.off; if (Object.keys(a).length) l.avvisi = a; else delete l.avvisi; },
    el.dataset.v === "1" ? "🔔 " + t("Avviso dei backup acceso", "Backup alert on") : t("Avviso dei backup spento", "Backup alert off")),
});
CHG.bkOrario = el => { const b = BK.bozza; if (!b || !/^\d{2}:\d{2}/.test(el.value)) return; b.time = el.value.slice(0, 5); b.toccata = true; render(); };
CHG.bkTieniN = el => { const b = BK.bozza; if (!b) return; const v = Math.min(999, Math.max(1, parseInt(el.value, 10) || 1)); if (b.tieni === "days") b.giorni = v; else b.copie = v; b.toccata = true; render(); };
CHG.bkAvvN = el => { const [lo, hi] = REGOLE_LIM.backupGiorni, v = Math.min(hi, Math.max(lo, parseInt(el.value, 10) || REGOLE_DEF.backupGiorni));
  cambia(l => { const a = { ...(l.avvisi || {}) }; if (v === REGOLE_DEF.backupGiorni) delete a.backupGiorni; else a.backupGiorni = v; if (Object.keys(a).length) l.avvisi = a; else delete l.avvisi; },
    "🔔 " + t(`Avviso dopo ${v} giorni senza backup`, `Alert after ${v} days without a backup`)); };

/* ---------- avvisi della Home (avvisi.js) ---------- */
VISTE.backupAvvisi = n => {
  const s = statoBackup(); if (!s || s.manca || !s.conf || s.run) return [];
  if (s.fallito) return [{ k: "bkf:" + s.tentato, ic: "🛟", b: t("Backup non riuscito", "Backup failed"), s: t("l'ultimo automatico, ", "the last automatic one, ") + esc(quando(s.tentato)) + " · " + t("tocca per vedere", "tap to see"), act: "bkApri", cls: "alert" }];
  if (s.ultimo && s.giorni > n) return [{ k: "bko:" + s.ultimo, ic: "🛟", b: t(`Nessun backup da ${Math.floor(s.giorni)} giorni`, `No backup for ${Math.floor(s.giorni)} days`), s: t("l'ultimo: ", "the last one: ") + esc(quando(s.ultimo)) + " · " + t("tocca per farne uno", "tap to make one"), act: "bkApri" }];
  return [];
};

/* ---------- ⚙️ Impostazioni (accanto alle Copie di sicurezza) e pagina Aggiornamenti ---------- */
export function backupCard() {
  if (!isAdmin()) return "";
  const s = statoBackup(); if (s?.manca) return "";
  const [ic, tx] = s ? riassunto(s) : BK.cfgErr ? ["⚠️", t("Non riesco a leggere i backup: ", "I can't read the backups: ") + BK.cfgErr] : ["", t("Carico…", "Loading…")], pt = s ? prossimoTesto(s) : "";
  return `<section class="card cp1c bk1cc"><div class="row" style="gap:12px;flex-wrap:wrap"><span class="cp1ci" aria-hidden="true">🛟</span>
    <div style="flex:1;min-width:200px"><b>${t("Backup di Home Assistant", "Home Assistant backups")}</b>
      <div class="small muted">${t("Tutto Home Assistant: impostazioni, cronologia, app. Le Copie di sicurezza salvano solo le scelte della plancia.", "All of Home Assistant: settings, history, apps. Safety copies save only the dashboard's choices.")}</div>
      <div class="small cp1cs">${ic} ${esc(tx)}${pt ? " · " + esc(pt) : ""}</div></div>
    <button class="btn" data-act="bkApri">🛟 ${t("Apri", "Open")}</button></div></section>`;
}
/** blocco della pagina Aggiornamenti: «ultimo backup: ieri alle 3:00 ✅» */
export function backupBlocco() {
  if (!isAdmin()) return "";
  const s = statoBackup(); if (!s || s.manca) return "";
  const [ic, tx, cls] = riassunto(s), pt = prossimoTesto(s), A = avanz();
  return card("🛟 " + t("Backup", "Backups"), `<div class="bk1a ${cls}"><span class="bk1si" aria-hidden="true">${ic}</span><div class="bk1st"><b>${esc(tx)}</b>${pt ? `<span>${esc(pt)}</span>` : ""}
      ${s.run ? `<div class="pb69"><i style="width:${A.pct ?? 35}%" class="${A.pct == null ? "ind" : ""}"></i></div><span class="bk1sf">${esc(A.fase)}</span>` : ""}</div></div>
    <div class="row bk1ab">${s.conf ? `<button class="btn sm pri" data-act="bkOra" ${s.run ? "disabled" : ""}>🛟 ${t("Fai adesso", "Back up now")}</button>` : ""}
      <button class="btn sm" data-act="bkApri">${s.conf ? t("Impostazioni", "Settings") : t("Attiva", "Set up")} ›</button></div>`);
}
