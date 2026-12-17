/* 'Nduja Dashboard — 🔔 Notifiche sull'iPhone con l'app «Nduja Casa» (0.8.33.1), in ⚙️ Impostazioni.
   La parte che lavora sta in Home Assistant (app_notifiche.py): l'app consegna il suo token, Home Assistant manda le notifiche al ponte
   di 'Nduja, che le passa ad Apple. Qui: l'elenco dei telefoni con l'app (ognuno vede i suoi, un amministratore tutti), «Manda una prova»,
   «Togli» e, per gli amministratori, le ore di silenzio (le notifiche arrivano senza suono, tranne allarme, fumo, gas e acqua).
   La scheda compare solo se c'è almeno un telefono o se la plancia è aperta dall'app: senza app non cambia niente.
   Gli avvisi della Home arrivano sull'app scegliendo i telefoni 🌶️ in Home → Avvisi → 📱 (avvisi.js); nelle proprie automazioni
   c'è l'entità notify.nduja_<telefono> o l'azione nduja_dashboard.notifica_app. «Come averla»: «✨ Cosa puoi aggiungere» (funzione qui sotto).
   ⏱️ Attività in corso (0.8.35.1, attivita.py): con l'app 0.13.0 lavatrice, auto in carica, garage aperto e stampa 3D compaiono sulla
   schermata di blocco e nella Dynamic Island. Qui: quali tipi per tutta la casa (amministratori), acceso/spento per ogni telefono
   (il suo utente o un amministratore) e cosa c'è in corso adesso. Senza telefoni con l'app 0.13.0 si vede solo una riga «come averla». */
import { ACT, CHG, VISTE, t, esc, ws, cached, uncache, render, toast, isAdmin, sicuro, ago, ESEMPIO } from "./core.js";
import { funzione } from "./integrazioni.js";

const K = "app:tel";
const LAV = { prova: "", sil: null, att: "" };
/** tipi di attività che 'Nduja avvia: [chiave, icona, nome] */
const TIPI_ATT = () => [["lavatrice", "🧺", t("Lavatrice, asciugatrice, lavastoviglie", "Washer, dryer, dishwasher")], ["auto", "🔌", t("Auto in carica", "Car charging")],
  ["garage", "🚪", t("Garage o cancello aperto", "Garage or gate left open")], ["stampa", "🖨️", t("Stampa 3D", "3D print")]];
/** { telefoni: [...], silenzio } | { manca: true } (Home Assistant non ancora riavviato dopo l'aggiornamento) | undefined (sto guardando) */
export const datiApp = () => cached(K, 30e3, async () => {
  try { return await ws({ type: "nduja_dashboard/app_telefoni" }); }
  catch (e) { return e?.code === "unknown_command" ? { manca: true } : { telefoni: [], errore: e?.message || e?.code || "?" }; }
});
/** i telefoni con l'app che vedo (un amministratore: tutti) */
export const telefoniApp = () => datiApp()?.telefoni || [];
VISTE.appTelefoni = telefoniApp;

const inApp = () => !!window.NDUJA_APP;
const SIL_DEF = { on: false, da: "23:00", a: "07:00" };

function esitoTesto(e) {
  if (!e) return "";
  if (e === "ok") return t("consegnata", "delivered");
  if (e === "tolto") return t("app tolta dal telefono", "app removed from the phone");
  const m = String(e).replace(/^errore:\s*/, "");
  if (/BadDeviceToken|DeviceTokenNotForTopic/i.test(m)) return t("Apple non riconosce questo telefono: riapri l'app (serve quella di TestFlight o dell'App Store)", "Apple doesn't recognise this phone: reopen the app (it must come from TestFlight or the App Store)");
  if (/InvalidProviderToken|ExpiredProviderToken/i.test(m)) return t("Apple non accetta la chiave del ponte delle notifiche (Key ID o Team ID sbagliati)", "Apple doesn't accept the notification relay's key (wrong Key ID or Team ID)");
  if (/TopicDisallowed|BadTopic/i.test(m)) return t("Apple: la chiave del ponte non vale per l'app Nduja Casa (APNS_TOPIC)", "Apple: the relay's key isn't valid for the Nduja Casa app (APNS_TOPIC)");
  if (/chiave Apple|APNS_|ponte non risponde bene/i.test(m)) return t("il ponte delle notifiche ha un problema: ", "the notification relay has a problem: ") + m;
  if (m === "rete" || /timeout|connect/i.test(m)) return t("il ponte delle notifiche non risponde: controlla che Home Assistant vada su internet", "the notification relay doesn't answer: check that Home Assistant can reach the internet");
  return t("non consegnata", "not delivered") + " (" + m + ")";
}

function riga(p) {
  const u = p.ultimo, ok = u?.esito === "ok", sotto = [p.modello, !p.mio && p.utente ? t("di ", "of ") + p.utente : p.mio ? t("il tuo", "yours") : "",
    p.visto ? t("app aperta ", "app opened ") + ago(p.visto) : ""].filter(Boolean).map(esc).join(" · ");
  return `<div class="li an1t" style="flex-wrap:wrap"><span class="ic">📱</span>
    <div class="tx" style="min-width:150px"><b>${esc(p.nome || "iPhone")}</b><span>${sotto}</span>
      ${u ? `<span style="display:block;${ok ? "" : "color:var(--warn,#ff9f0a)"}">${ok ? "✓" : "⚠️"} ${t("Ultima notifica", "Last notification")}: ${esc(esitoTesto(u.esito))} · ${esc(ago(u.quando))}</span>` : ""}
      ${p.entita ? `<span style="display:block;opacity:.8"><code>${esc(p.entita)}</code></span>` : ""}
      ${rigaAtt(p)}</div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-left:auto">
      <button class="btn sm pri" data-act="anProva" data-id="${esc(p.id)}" ${LAV.prova ? "disabled" : ""}>${LAV.prova === p.id ? "⏳ " + t("Mando…", "Sending…") : "🔔 " + t("Manda una prova", "Send a test")}</button>
      <button class="btn sm" data-act="anTogli" data-id="${esc(p.id)}" aria-label="${t("Togli questo telefono", "Remove this phone")}">🗑 ${t("Togli", "Remove")}</button></div></div>`;
}

/** ⏱️ sotto ogni telefono: attività accese o spente (o «serve l'app 0.13.0») */
function rigaAtt(p) {
  const a = p.attivita;
  if (!a) return `<span style="display:block;opacity:.75">⏱️ ${t("Attività in corso: serve l'app 0.13.0 o successiva", "Live activities: needs app 0.13.0 or later")}</span>`;
  const tipi = TIPI_ATT().filter(([k]) => a.tipi?.includes(k));
  return `<span class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px">⏱️ ${a.on
      ? (tipi.length ? t("Attività in corso: ", "Live activities: ") + tipi.map(x => x[1]).join(" ") : t("Attività spente nell'app", "Activities off in the app"))
      : t("Attività in corso spente per questo telefono", "Live activities off for this phone")}
    ${a.on && !a.remoto && tipi.length ? `<small style="opacity:.75">(${t("partono quando apri l'app: iOS 17.2 o successivo per farle partire da sole", "they start when you open the app: iOS 17.2 or later starts them by itself")})</small>` : ""}
    <button class="btn sm" data-act="anAttTel" data-id="${esc(p.id)}" data-on="${a.on ? "0" : "1"}" ${LAV.att ? "disabled" : ""}>${a.on ? t("Spegni", "Turn off") : t("Accendi", "Turn on")}</button></span>`;
}

/** ⏱️ Attività in corso: cosa c'è adesso e quali tipi (amministratori) */
function attivita(D) {
  const A = D.attivita || {}, L = D.telefoni || [], conApp = L.some(p => p.attivita);
  const testa = `<div class="fl1" style="margin-top:14px">⏱️ ${t("Attività in corso", "Live activities")}</div>`;
  if (!conApp) return testa + `<p class="small muted" style="margin:0;line-height:1.45">${t("Con l'app «Nduja Casa» 0.13.0 o successiva la lavatrice che finisce, l'auto in carica, il garage rimasto aperto e la stampa 3D compaiono sulla schermata di blocco e nella Dynamic Island, con il conto alla rovescia. Aggiorna l'app e riaprila.", "With the «Nduja Casa» app 0.13.0 or later the washing machine, the car charging, the garage left open and the 3D print show up on the lock screen and in the Dynamic Island, with a countdown. Update the app and reopen it.")}</p>`;
  const off = A.tipi_off || [], ora = A.in_corso || [];
  const ic = k => TIPI_ATT().find(x => x[0] === k)?.[1] || "⏱️";
  const adesso = ora.length ? `<div class="stack" style="margin-bottom:8px">${ora.map(x => `<div class="li"><span class="ic">${ic(x.tipo)}</span><div class="tx"><b>${esc(x.titolo || "")}</b>${x.testo ? `<span>${esc(x.testo)}</span>` : ""}</div></div>`).join("")}</div>`
    : `<p class="small muted" style="margin:0 0 8px">${t("Adesso non c'è niente in corso.", "Nothing running right now.")}</p>`;
  const ck = ([k, i, n]) => `<button class="ck1 ${off.includes(k) ? "" : "on"}" data-act="anAttTipo" data-k="${k}" aria-pressed="${!off.includes(k)}" style="flex:1 1 220px;width:auto" ${LAV.att ? "disabled" : ""}><span class="bx"></span><span class="tx"><b>${i} ${esc(n)}</b></span></button>`;
  return testa + adesso
    + (isAdmin() ? `<div class="row" style="gap:8px;flex-wrap:wrap">${TIPI_ATT().map(ck).join("")}</div>` : "")
    + `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${t(`Partono da sole: lavatrice, asciugatrice e lavastoviglie quando partono (con il tempo rimanente, se il produttore lo dà), l'auto quando carica, il garage o il cancello quando restano aperti più di ${A.porta_min || 10} minuti (si cambia in Home → Avvisi → ⚙️), la stampa 3D. Si chiudono da sole alla fine. Nell'app (⚙️ → Attività in corso) ognuno sceglie quali vuole sul suo telefono.`, `They start by themselves: washer, dryer and dishwasher when they start (with the time left, if the maker provides it), the car when it charges, the garage or gate when left open more than ${A.porta_min || 10} minutes (change it in Home → Alerts → ⚙️), the 3D print. They close by themselves at the end. In the app (⚙️ → Live activities) everyone picks which ones they want on their phone.`)}${isAdmin() ? " " + t("I tipi spenti qui non partono su nessun telefono.", "Types turned off here don't start on any phone.") : ""}</p>`;
}

function silenzio(s) {
  const S = LAV.sil || { ...SIL_DEF, ...(s || {}) }, cambiato = !!LAV.sil;
  return `<div class="fl1" style="margin-top:14px">🌙 ${t("Ore di silenzio", "Quiet hours")}</div>
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
      <button class="ck1 ${S.on ? "on" : ""}" data-act="anSilOn" aria-pressed="${S.on}" style="flex:1 1 220px;width:auto"><span class="bx"></span><span class="tx"><b>${t("Senza suono di notte", "No sound at night")}</b></span></button>
      <label class="fld1" style="min-width:110px"><span>${t("Dalle", "From")}</span><input type="time" value="${esc(S.da)}" data-chg="anSilOra" data-k="da" ${S.on ? "" : "disabled"}></label>
      <label class="fld1" style="min-width:110px"><span>${t("Alle", "To")}</span><input type="time" value="${esc(S.a)}" data-chg="anSilOra" data-k="a" ${S.on ? "" : "disabled"}></label>
      ${cambiato ? `<button class="btn sm pri" data-act="anSilSalva">💾 ${t("Salva", "Save")}</button>` : ""}</div>
    <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("In queste ore le notifiche arrivano lo stesso, ma senza suono. Allarme, fumo, gas e acqua suonano sempre. Vale per tutti i telefoni con l'app.", "During these hours notifications still arrive, but silently. Alarm, smoke, gas and water always sound. It applies to every phone with the app.")}</p>`;
}

export function appNotificheCard() {
  const D = datiApp();
  if (D === undefined) return "";
  const L = D.telefoni || [];
  if (!L.length && !inApp()) return "";   // senza app: niente scheda
  const testa = `<section class="card an1"><div class="ch"><h2>🔔 ${t("Notifiche sull'iPhone", "Notifications on iPhone")}</h2></div>
    <p class="small muted" style="margin:0 0 10px;line-height:1.45">${t("Con l'app «Nduja Casa» gli avvisi arrivano anche ad app chiusa. Ogni telefono si registra da solo quando apri l'app.", "With the «Nduja Casa» app alerts arrive even with the app closed. Each phone registers by itself when you open the app.")}</p>`;
  if (D.manca) return testa + `<p class="small" style="margin:0">⚠️ ${t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia): serve all'aggiornamento 0.8.33.1 per le notifiche dell'app. Poi riapri l'app.", "Restart Home Assistant (Settings → System → ⏻ → Restart): the 0.8.33.1 update needs it for the app notifications. Then reopen the app.")}</p></section>`;
  const vuoto = `<p class="small muted" style="margin:0">${t("Questo telefono non si è ancora registrato: chiudi e riapri l'app e consenti le notifiche quando te lo chiede (Impostazioni dell'iPhone → Nduja Casa → Notifiche).", "This phone hasn't registered yet: close and reopen the app and allow notifications when asked (iPhone Settings → Nduja Casa → Notifications).")}</p>`;
  return testa + (L.length ? `<div class="stack">${L.map(riga).join("")}</div>` : vuoto) + (L.length ? attivita(D) : "")
    + `<p class="small muted" style="margin:10px 0 0;line-height:1.45">${isAdmin() ? t("Gli avvisi della casa (porte aperte, lavatrice finita, pioggia, pile scariche…) arrivano qui scegliendo i telefoni 🌶️ in Home → Avvisi → 📱.", "Home alerts (open doors, washing done, rain, low batteries…) arrive here by picking the 🌶️ phones in Home → Alerts → 📱.")
      : t("Gli avvisi della casa arrivano qui quando un amministratore sceglie il tuo telefono 🌶️ in Home → Avvisi → 📱.", "Home alerts arrive here when an administrator picks your 🌶️ phone in Home → Alerts → 📱.")} ${t("Nelle tue automazioni usa l'entità del telefono con «notify.send_message», oppure l'azione «nduja_dashboard.notifica_app».", "In your own automations use the phone's entity with «notify.send_message», or the «nduja_dashboard.notifica_app» action.")}</p>`
    + (isAdmin() && L.length ? silenzio(D.silenzio) : "") + `</section>`;
}

Object.assign(ACT, {
  anProva: async el => {
    const id = el.dataset.id; if (LAV.prova) return;
    if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non parte nessuna notifica", "In the sample home no notification is sent"));
    LAV.prova = id; render();
    try {
      const r = await ws({ type: "nduja_dashboard/app_prova", telefono: id });
      if (r?.esito === "ok") toast("🔔 " + t("Prova mandata: guarda il telefono (anche con l'app chiusa)", "Test sent: look at the phone (even with the app closed)"));
      else if (r?.esito === "tolto") toast(t("L'app non c'è più su quel telefono: l'ho tolto dall'elenco", "The app is no longer on that phone: I removed it from the list"), true);
      else { const x = esitoTesto(r?.esito); toast("⚠️ " + x.charAt(0).toUpperCase() + x.slice(1), true); }
    } catch (e) { toast(t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"), true); }
    LAV.prova = ""; uncache(K); render();
  },
  anTogli: async el => {
    if (!sicuro(el, t("Tocca ancora per toglierlo", "Tap again to remove it"))) return;
    try { await ws({ type: "nduja_dashboard/app_togli", telefono: el.dataset.id });
      toast("🗑 " + t("Telefono tolto: se riapri l'app si registra di nuovo", "Phone removed: reopening the app registers it again")); }
    catch (e) { toast(t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"), true); }
    uncache(K); render();
  },
  anSilOn: () => { const s = LAV.sil || { ...SIL_DEF, ...(datiApp()?.silenzio || {}) }; LAV.sil = { ...s, on: !s.on }; render(); },
  anSilSalva: async () => {
    if (!isAdmin() || !LAV.sil) return;
    try { await ws({ type: "nduja_dashboard/app_silenzio", on: !!LAV.sil.on, da: LAV.sil.da, a: LAV.sil.a });
      toast("🌙 " + (LAV.sil.on ? t(`Ore di silenzio: dalle ${LAV.sil.da} alle ${LAV.sil.a}`, `Quiet hours: ${LAV.sil.da} to ${LAV.sil.a}`) : t("Ore di silenzio spente", "Quiet hours off")));
      LAV.sil = null; }
    catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e?.message || e?.code || "?"), true); }
    uncache(K); render();
  },
});
/* ⏱️ attività: tipi della casa (amministratori) e acceso/spento per un telefono */
async function scelteAtt(m, msg) {
  if (LAV.att) return;
  if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non cambia niente", "Nothing changes in the sample home"));
  LAV.att = "1"; render();
  try { await ws({ type: "nduja_dashboard/app_attivita_scelte", ...m }); toast("⏱️ " + msg); }
  catch (e) { toast(e?.code === "unknown_command" ? t("Riavvia Home Assistant per finire l'aggiornamento 0.8.35.1", "Restart Home Assistant to finish the 0.8.35.1 update") : t("Non salvato: ", "Not saved: ") + (e?.message || e?.code || "?"), true); }
  LAV.att = ""; uncache(K); render();
}
Object.assign(ACT, {
  anAttTipo: el => {
    if (!isAdmin()) return;
    const k = el.dataset.k, off = new Set(datiApp()?.attivita?.tipi_off || []), spegni = !off.has(k);
    spegni ? off.add(k) : off.delete(k);
    const n = TIPI_ATT().find(x => x[0] === k)?.[2] || k;
    scelteAtt({ tipi_off: [...off] }, spegni ? t(`${n}: spente per tutti`, `${n}: off for everyone`) : t(`${n}: accese`, `${n}: on`));
  },
  anAttTel: el => scelteAtt({ telefono: el.dataset.id, on: el.dataset.on === "1" }, el.dataset.on === "1" ? t("Attività accese per questo telefono", "Live activities on for this phone") : t("Attività spente per questo telefono", "Live activities off for this phone")),
});
CHG.anSilOra = el => { if (!/^\d\d:\d\d$/.test(el.value)) return; const s = LAV.sil || { ...SIL_DEF, ...(datiApp()?.silenzio || {}) }; LAV.sil = { ...s, [el.dataset.k]: el.value }; render(); };

/* «✨ Cosa puoi aggiungere»: come avere le notifiche ad app chiusa */
funzione("appNotifiche", { pagina: "impostazioni", paginaNome: () => t("Impostazioni · 🔔 Notifiche sull'iPhone", "Settings · 🔔 Notifications on iPhone"), icona: "🌶️", ord: 95.5, integ: ["nduja_casa"],
  titolo: () => t("Notifiche anche ad app chiusa sull'iPhone", "Notifications on iPhone even with the app closed"),
  cosa: () => t("Con l'app «Nduja Casa» per iPhone gli avvisi della casa (porte aperte, lavatrice finita, pioggia con finestre aperte, pile scariche, allarme…) arrivano sul telefono anche quando l'app è chiusa. Con l'app 0.13.0 o successiva, in più, lavatrice, auto in carica, garage aperto e stampa 3D compaiono sulla schermata di blocco e nella Dynamic Island con il conto alla rovescia (⏱️ attività in corso). Senza l'app non cambia niente.", "With the «Nduja Casa» iPhone app, home alerts (open doors, washing done, rain with windows open, low batteries, alarm…) reach the phone even when the app is closed. With app 0.13.0 or later the washer, the car charging, the garage left open and the 3D print also show up on the lock screen and in the Dynamic Island with a countdown (⏱️ live activities). Without the app nothing changes."),
  quando: () => t("Appena apri l'app, il telefono si registra da solo: lo trovi in ⚙️ Impostazioni → 🔔 Notifiche sull'iPhone, con «Manda una prova» e le ⏱️ attività in corso.", "As soon as you open the app the phone registers by itself: you'll find it in ⚙️ Settings → 🔔 Notifications on iPhone, with «Send a test» and the ⏱️ live activities."),
  manca: () => true });
