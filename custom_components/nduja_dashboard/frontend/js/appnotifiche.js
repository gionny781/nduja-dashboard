/* 'Nduja Dashboard — 🔔 Notifiche sull'iPhone con l'app «Nduja Casa» (0.8.33.1). Dalla 0.8.52 è una pagina sua del menu («notifiche»),
   con le schede 📨 Automazioni · 📱 Telefoni · 🖼️ Foto e pulsanti · 🚨 Livelli · 🌙 Silenzio; in ⚙️ Impostazioni resta un tasto che la apre.
   La parte che lavora sta in Home Assistant (app_notifiche.py): l'app consegna il suo token, Home Assistant manda le notifiche al ponte
   di 'Nduja, che le passa ad Apple. Qui: l'elenco dei telefoni con l'app (ognuno vede i suoi, un amministratore tutti), «Manda una prova»,
   «Togli» e, per gli amministratori, le ore di silenzio (le notifiche arrivano senza suono, tranne allarme, fumo, gas e acqua).
   La scheda compare solo se c'è almeno un telefono o se la plancia è aperta dall'app: senza app non cambia niente.
   Gli avvisi della Home arrivano sull'app scegliendo i telefoni 🌶️ in Home → Avvisi → 📱 (avvisi.js); nelle proprie automazioni
   c'è l'entità notify.nduja_<telefono> o l'azione nduja_dashboard.notifica_app. «Come averla»: «✨ Cosa puoi aggiungere» (funzione qui sotto).
   ⏱️ Attività in corso (0.8.35.1, attivita.py): con l'app 0.13.0 lavatrice, auto in carica, garage aperto e stampa 3D compaiono sulla
   schermata di blocco e nella Dynamic Island. Qui: quali tipi per tutta la casa (amministratori), acceso/spento per ogni telefono
   (il suo utente o un amministratore) e cosa c'è in corso adesso. Senza telefoni con l'app 0.13.0 si vede solo una riga «come averla».
   📨 Messaggi delle automazioni (0.8.40, messaggi.py, solo amministratori): le automazioni e gli script che mandano messaggi
   (Telegram, app di Home Assistant, qualsiasi notify) li mandano anche all'app, scegliendo per automazione e a chi. Di base tutto spento.
   Dalla 0.8.52: 'Nduja trova le automazioni e chiede «le sposto su 'Nduja?»; quelle spostate stanno in un altro gruppo con «le riporto su
   Telegram?». Quelle che spostandosi perderebbero qualcosa (menu del bot, foto, Alexa…) restano dove sono, con il perché (messaggi.py).
   🖼️ Foto e pulsanti (0.8.41, ricche.py, solo amministratori, app 0.15.0): il citofono che suona con la foto e «Apri cancello»,
   il garage rimasto aperto con «Chiudi», la persona davanti a una telecamera (spenta di base). Finché non si salva qui non parte niente;
   senza telefoni con l'app 0.15.0 si vede solo una riga «come averla».
   🚨 Livelli (0.8.43, app_notifiche.py, solo amministratori, app 0.21.0): per ogni tipo di avviso critico, urgente, normale o passivo,
   con una spiegazione semplice e una prova per livello sui propri iPhone. Le scelte valgono per tutta la casa e Home Assistant le usa al
   momento dell'invio (l'automazione «'Nduja · avvisi» passa solo il tipo). Senza telefoni con l'app 0.21.0 si vede solo una riga
   «come averla»; ai telefoni con l'app più vecchia arriva la notifica di sempre. */
import { ACT, CHG, VISTE, S, t, esc, ws, api, page, go, UI, cached, uncache, render, toast, isAdmin, sicuro, ago, ESEMPIO, ents, nm, idsDi, sGet, sSet } from "./core.js";
import { converti, uguali } from "./messaggiapp.js";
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

/* ---------- 🚨 livelli delle notifiche (0.8.43, app 0.21.0) ---------- */
const VERS_LIV = "0.21.0";
/** i livelli: [chiave, pallino, nome, cosa vuol dire] */
const LIV = () => [
  ["critico", "🔴", t("Critico", "Critical"), t("Suona sempre, anche con l'iPhone in silenzioso e con Non disturbare. Solo per i pericoli veri.", "Always sounds, even with the iPhone on silent and Do Not Disturb. Only for real dangers.")],
  ["urgente", "🟠", t("Urgente", "Urgent"), t("Passa le modalità Concentrazione (se lo permetti nell'app) e si nota di più tra le altre.", "Gets through Focus modes (if you allow it in the app) and stands out among the others.")],
  ["normale", "🔵", t("Normale", "Normal"), t("La notifica di sempre: suono e banner, ma rispetta Concentrazione e silenzioso.", "The usual notification: sound and banner, but it respects Focus and silent mode.")],
  ["passivo", "⚪", t("Passivo", "Passive"), t("Arriva senza suono e senza accendere lo schermo: la trovi nel Centro notifiche.", "Arrives without sound and without lighting up the screen: you'll find it in Notification Center.")],
];
/** i tipi di avviso: [chiave, icona, nome] (le chiavi sono quelle di LIVELLI_DEF in app_notifiche.py) */
const TIPI_LIV = () => [
  ["pericolo", "🚨", t("Fumo, gas, acqua, manomissione", "Smoke, gas, water, tamper")],
  ["allarme", "🛡️", t("Allarme che suona", "Alarm going off")],
  ["citofono", "🔔", t("Suonano al citofono", "Someone rings the intercom")],
  ["varco", "🚗", t("Garage o cancello rimasto aperto", "Garage or gate left open")],
  ["porta", "🚪", t("Porta o finestra aperta da troppo", "Door or window open too long")],
  ["pioggia", "🌧️", t("Pioggia con finestre aperte", "Rain with windows open")],
  ["persona", "👤", t("Persona davanti a una telecamera", "Person in front of a camera")],
  ["elettro", "🧺", t("Elettrodomestico finito", "Appliance done")],
  ["stampa", "🖨️", t("Stampa 3D finita o con errore", "3D print finished or failed")],
  ["batteria", "🪫", t("Pile scariche", "Low batteries")],
  ["ricambio", "🪟", t("Ricambio d'aria: apri e chiudi le finestre", "Airing: open and close the windows")],
  ["messaggi", "📨", t("Messaggi delle tue automazioni", "Messages from your automations")],
  ["aggiornamento", "⬆️", t("Aggiornamenti disponibili", "Updates available")],
];
const LL = { lav: "", prova: "" };
function livelli(D) {
  const testa = `<div class="fl1">🚨 ${t("Livelli degli avvisi", "Alert levels")}</div>`;
  const L = D.telefoni || [], conLiv = L.filter(p => p.livelli);
  if (!conLiv.length) return testa + `<p class="small muted" style="margin:0;line-height:1.45">${t(`Con l'app «Nduja Casa» ${VERS_LIV} o successiva ogni avviso ha un livello: fumo, gas e acqua suonano anche con l'iPhone in silenzioso, il citofono passa la Concentrazione, gli aggiornamenti arrivano senza disturbare. Qui sceglierai il livello di ogni tipo. Aggiorna l'app e riaprila.`, `With the «Nduja Casa» app ${VERS_LIV} or later every alert has a level: smoke, gas and water sound even with the iPhone on silent, the intercom gets through Focus, updates arrive without disturbing. Here you'll pick the level of each type. Update the app and reopen it.`)}</p>`;
  if (!D.livelli) return testa + `<p class="small" style="margin:0">⚠️ ${t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia) per finire l'aggiornamento 0.8.43.", "Restart Home Assistant (Settings → System → ⏻ → Restart) to finish the 0.8.43 update.")}</p>`;
  const sc = D.livelli.scelte || {}, def = D.livelli.predefiniti || {}, dis = LL.lav ? "disabled" : "";
  const liv = k => sc[k] || def[k] || "normale", info = k => LIV().find(x => x[0] === k) || LIV()[2];
  const spiega = `<div class="an1lv">${LIV().map(([k, p, n, d]) => `<div><b>${p} ${n}</b><span>${d}</span></div>`).join("")}</div>`;
  const righe = TIPI_LIV().map(([k, ic, n]) => { const v = liv(k), cambiato = sc[k] && sc[k] !== def[k];
    return `<div class="li an1lr"><span class="ic">${ic}</span><div class="tx"><b>${esc(n)}</b><span>${cambiato ? t("scelto da te", "your choice") + " · " + t("di base", "default") + " " + info(def[k])[1] + " " + info(def[k])[2].toLowerCase() : t("di base", "default")}</span></div>
      <label class="fld1"><select data-chg="anLiv" data-k="${k}" aria-label="${esc(n)}" ${dis}>${LIV().map(([l, p, nn]) => `<option value="${l}" ${l === v ? "selected" : ""}>${p} ${nn}</option>`).join("")}</select></label></div>`; }).join("");
  const miei = conLiv.filter(p => p.mio);
  const prova = miei.length ? `<div class="row" style="gap:6px;flex-wrap:wrap;align-items:center;margin-top:10px"><span class="small muted">${t("Prova sul mio iPhone:", "Test on my iPhone:")}</span>${LIV().map(([l, p, n]) => `<button class="btn sm" data-act="anLivProva" data-k="${l}" ${LL.prova ? "disabled" : ""}>${LL.prova === l ? "⏳" : p} ${n}</button>`).join("")}</div>` : "";
  const vecchi = L.length - conLiv.length;
  return testa + `<p class="small muted" style="margin:0 0 8px;line-height:1.45">${t("Quanto deve insistere ogni avviso sull'iPhone. Vale per tutta la casa.", "How hard each alert should push on the iPhone. It applies to the whole home.")}</p>`
    + spiega + `<div class="stack" style="margin-top:10px">${righe}</div>`
    + `<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">${Object.keys(sc).length ? `<button class="btn sm" data-act="anLivBase" ${dis}>↺ ${t("Torna ai livelli di base", "Back to default levels")}</button>` : ""}</div>`
    + prova
    + `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("🔴 Critico ha bisogno di un permesso speciale di Apple per l'app: finché non c'è, arriva come urgente. Nelle ore di silenzio gli avvisi normali arrivano come passivi; i critici suonano sempre.", "🔴 Critical needs a special Apple permission for the app: until it's granted, it arrives as urgent. During quiet hours normal alerts arrive as passive; critical ones always sound.")}${vecchi ? " " + t(`${vecchi === 1 ? "Un telefono ha" : vecchi + " telefoni hanno"} l'app più vecchia della ${VERS_LIV}: riceve${vecchi === 1 ? "" : "no"} le notifiche di sempre.`, `${vecchi === 1 ? "One phone has" : vecchi + " phones have"} an app older than ${VERS_LIV}: ${vecchi === 1 ? "it gets" : "they get"} the usual notifications.`) : ""} ${t("Nelle tue automazioni: «livello» nell'azione «nduja_dashboard.notifica_app».", "In your own automations: «livello» in the «nduja_dashboard.notifica_app» action.")}</p>`;
}
async function salvaLivelli(scelte, msg) {
  if (!isAdmin() || LL.lav) return;
  if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non cambia niente", "Nothing changes in the sample home"));
  LL.lav = "1"; render();
  try {
    await ws({ type: "nduja_dashboard/app_livelli", scelte });
    uncache(K); await VISTE.aggiornaAvvisiTelefono?.();   // l'automazione «'Nduja · avvisi» passa il tipo: da qui in poi vale il livello scelto
    toast("🚨 " + msg);
  } catch (e) { toast(e?.code === "unknown_command" ? t("Riavvia Home Assistant per finire l'aggiornamento 0.8.43", "Restart Home Assistant to finish the 0.8.43 update") : t("Non salvato: ", "Not saved: ") + (e?.message || e?.code || "?"), true); }
  LL.lav = ""; uncache(K); render();
}
Object.assign(CHG, {
  anLiv: el => {
    const D = datiApp(), k = el.dataset.k, v = el.value; if (!D?.livelli || !LIV().some(x => x[0] === v)) return;
    const sc = { ...(D.livelli.scelte || {}), [k]: v }, n = TIPI_LIV().find(x => x[0] === k)?.[2] || k, l = LIV().find(x => x[0] === v);
    salvaLivelli(sc, `${n}: ${l[1]} ${l[2].toLowerCase()}`);
  },
});
Object.assign(ACT, {
  anLivBase: el => { if (!sicuro(el, t("Tocca ancora per tornare ai livelli di base", "Tap again to go back to default levels"))) return; salvaLivelli({}, t("Livelli di base", "Default levels")); },
  anLivProva: async el => {
    if (LL.prova) return;
    if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non parte nessuna notifica", "In the sample home no notification is sent"));
    const l = LIV().find(x => x[0] === el.dataset.k), miei = (datiApp()?.telefoni || []).filter(p => p.mio && p.livelli);
    if (!l || !miei.length) return;
    LL.prova = l[0]; render();
    try {
      const E = await Promise.all(miei.map(p => ws({ type: "nduja_dashboard/app_prova", telefono: p.id, livello: l[0],
        titolo: `${l[1]} ${t("Prova", "Test")}: ${l[2].toLowerCase()}`, testo: l[3] }).then(r => r?.esito)));
      if (E.every(x => x === "ok")) toast(`${l[1]} ` + t("Prova mandata: guarda l'iPhone", "Test sent: look at the iPhone"));
      else { const x = esitoTesto(E.find(x => x !== "ok")); toast("⚠️ " + x.charAt(0).toUpperCase() + x.slice(1), true); }
    } catch (e) { toast(t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"), true); }
    LL.prova = ""; uncache(K); render();
  },
});

/* ---------- 📨 messaggi delle automazioni (0.8.40; pagina sua dalla 0.8.50) ----------
   In ⚙️ solo un tasto con il riassunto; la pagina «messaggi» (fuori dal menu) ha una riga per automazione o script con tre scelte:
   📱 App = l'automazione cambiata (messaggiapp.js, copia salvata prima in messaggi.py), ✈️ Telegram = come prima, niente copia,
   📱+✈️ Tutti e due = la copia sull'app della 0.8.40. «App» solo per le automazioni in automations.yaml con un id (modificabile). */
const KM = "app:msg";
const LM = { lav: "", chi: "", q: "", passo: "", fermi: false, esito: [] };
/** { tutti, voci, altri, solo_app } | { manca: true } (Home Assistant non riavviato) | undefined (sto guardando) */
const datiMsg = () => cached(KM, 60e3, async () => {
  try { return await ws({ type: "nduja_dashboard/app_messaggi" }); }
  catch (e) { return e?.code === "unknown_command" ? { manca: true } : { errore: e?.message || e?.code || "?" }; }
});
const nuoviDati = r => { uncache(KM); cached(KM, 60e3, async () => r); };
/** nome semplice di un'azione: telegram_bot.send_message → Telegram, notify.mobile_app_x → app di Home Assistant */
function nomeAzione(a) {
  const [d, s] = String(a).split(".");
  if (d === "telegram_bot" || /telegram/.test(s || "")) return "✈️ Telegram";
  if (d === "notify" && /^alexa/.test(s || "")) return "🗣️ Alexa";
  if (d === "whatsapp" || /whatsapp/.test(s || "")) return "💬 WhatsApp";
  if (/^mobile_app_/.test(s || "")) return "📱 " + t("app di Home Assistant", "Home Assistant app");
  if (s === "send_message" || s === "notify") return "🔔 notify";
  return "🔔 " + s.replace(/_/g, " ");
}
/** il nome di un telefono; se ce n'è un altro che si chiama uguale («iPhone»), anche di chi è */
const nomeTel = (p, tel) => { const n = p?.nome || "iPhone"; return p?.utente && tel.filter(x => (x.nome || "iPhone") === n).length > 1 ? `${n} ${t("di", "of")} ${p.utente}` : n; };
/** «a chi»: tutti i telefoni o i nomi scelti */
function aChi(r, tel) {
  const n = [...(r.persone || []).map(p => S_nome(p)), ...(r.telefoni || []).map(id => { const p = tel.find(x => x.id === id); return p ? nomeTel(p, tel) : "📱"; })];
  return n.length ? n.map(esc).join(", ") : t("tutti i telefoni", "every phone");
}
const S_nome = id => { try { return nm(id); } catch { return id; } };
function sceltaChi(chiave, r, tel) {
  if (LM.chi !== chiave) return "";
  const pers = ents("person");
  const ck = (on, tipo, v, n) => `<button class="ck1 ${on ? "on" : ""}" data-act="anAmChi" data-k="${esc(chiave)}" data-tipo="${tipo}" data-v="${esc(v)}" aria-pressed="${on}" style="flex:0 1 auto;width:auto;padding:6px 10px" ${LM.lav ? "disabled" : ""}><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
  return `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px;width:100%">${pers.map(p => ck((r.persone || []).includes(p), "persone", p, "👤 " + esc(S_nome(p)))).join("")}${tel.map(p => ck((r.telefoni || []).includes(p.id), "telefoni", p.id, "📱 " + esc(nomeTel(p, tel)))).join("")}</div>
    <small class="muted" style="display:block;margin-top:4px">${chiave === "tutti" ? t("Nessuna scelta = tutti i telefoni con l'app.", "No choice = every phone with the app.") : t("Nessuna scelta = come «A chi, di base».", "No choice = same as «Who gets them, by default».")} ${t("Una persona riceve sui telefoni del suo utente.", "A person gets it on their user's phones.")}</small>`;
}
/** ha scelto lei a chi mandare? Altrimenti valgono i destinatari di base («tutti») */
const sua = v => !!(v?.persone?.length || v?.telefoni?.length);
/** 👥 «A chi, di base» (0.8.55.1): chi riceve tutto quello che non ha una scelta sua */
function rigaBase(M, tel) {
  const T = M.tutti || {}, n = (M.voci || []).filter(v => v.modo !== "telegram" && sua(v)).length + (M.altri?.on && sua(M.altri) ? 1 : 0);
  return `<div class="li an1m" data-base style="margin-bottom:12px"><span class="ic">👥</span><div class="tx"><b>${t("A chi, di base", "Who gets them, by default")}</b><span style="white-space:normal">${t("Vale per tutti i messaggi qui sotto, tranne quelli dove scegli tu qualcun altro.", "Applies to all the messages below, except the ones where you pick someone else.")}${n ? " " + t(n === 1 ? "Adesso 1 ha una scelta sua." : `Adesso ${n} hanno una scelta loro.`, n === 1 ? "Right now 1 has its own choice." : `Right now ${n} have their own choice.`) : ""}</span></div>
    <div class="an1mc"><button class="btn sm" data-act="anAmApri" data-k="tutti" aria-expanded="${LM.chi === "tutti"}" ${LM.lav ? "disabled" : ""}>${aChi(T, tel)}</button></div>${sceltaChi("tutti", T, tel)}</div>`;
}
/** perché un'automazione resta dov'è («fermo» di messaggi.py): [icona, titolo del gruppo, spiegazione] */
const FERMI = () => ({
  bot: ["🤖", t("Menu e comandi del bot Telegram", "Telegram bot menus and commands"), t("Rispondono a quello che scrivi o tocchi in Telegram: spostandole il bot smetterebbe di funzionare.", "They answer what you type or tap in Telegram: moving them would break the bot.")],
  bottoni: ["🔘", t("Messaggi con pulsanti", "Messages with buttons"), t("Spostandoli i pulsanti sparirebbero.", "Moving them would lose the buttons.")],
  foto: ["📷", t("Mandano foto, video o file", "They send photos, videos or files"), t("Sull'app arriva solo il testo.", "Only text reaches the app.")],
  voce: ["🗣️", t("Annunci vocali", "Spoken announcements"), t("Parlano Alexa o gli altoparlanti: non sono messaggi al telefono.", "Alexa or the speakers talk: they aren't phone messages.")],
  link: ["🔗", t("Aprono una pagina o un'app", "They open a page or an app"), t("Spostandoli il collegamento si perderebbe.", "Moving them would lose the link.")],
  comando: ["⚙️", t("Comandi per il telefono", "Phone commands"), t("Non sono messaggi: comandano l'app di Home Assistant.", "They aren't messages: they control the Home Assistant app.")],
  yaml: ["✍️", t("Scritte a mano in YAML", "Hand-written in YAML"), t("Home Assistant non le fa cambiare dall'interfaccia: puoi solo riceverne una copia, oppure sostituire tu l'azione con «nduja_dashboard.notifica_app».", "Home Assistant won't let the interface change them: you can only get a copy, or replace the action yourself with «nduja_dashboard.notifica_app».")],
  script: ["📜", t("Script", "Scripts"), t("Gli script non si cambiano da qui: puoi solo riceverne una copia.", "Scripts aren't changed from here: you can only get a copy.")],
  altro: ["🧩", t("Non si possono spostare con certezza", "Can't be moved with certainty"), t("Il messaggio è costruito in un modo che non so cambiare senza rischi.", "The message is built in a way I can't change safely.")],
});
const gruppoFermo = v => { const f = v.fermo ?? (v.tipo === "script" ? "script" : v.modificabile ? "" : "yaml"); return f && !(f in FERMI()) ? "altro" : f; };
/** perché non si sposta ("" = si può) */
const percheNo = v => { const f = gruppoFermo(v); return f ? FERMI()[f][2] : ""; };
/** riassunto per il tasto in ⚙️: «23 automazioni · 5 solo sull'app» */
function riassuntoMsg(M) {
  if (!M || M.manca || M.errore) return "";
  const V = M.voci || [], app = V.filter(v => v.modo === "app").length, due = V.filter(v => v.modo === "entrambi").length;
  return [V.length === 1 ? t("1 automazione", "1 automation") : t(`${V.length} automazioni`, `${V.length} automations`),
    app ? t(`${app} su 'Nduja`, `${app} on 'Nduja`) : "", due ? "🔁 " + t(`${due} doppie`, `${due} duplicated`) : "",
    V.some(v => v.copia?.cambiata || v.persi) ? "⚠️ " + t("da controllare", "to check") : ""].filter(Boolean).join(" · ");
}
/** da dove manda oggi, senza gli annunci vocali */
const eVoceNome = a => /^notify\.(alexa|tts|google_assistant)|_(announce|speak)$/.test(a);
const dove = v => { const L = (v.azioni || []).filter(a => !eVoceNome(a)); return [...new Set((L.length ? L : v.azioni || []).map(nomeAzione))].join(" · "); };
/** «Telegram» se tutte mandano lì, altrimenti «Telegram o altre app» */
function nomeDove(L) {
  const n = new Set(L.flatMap(v => (v.azioni || []).filter(a => !eVoceNome(a)).map(nomeAzione)));
  if (!n.size) return "Telegram";
  if (n.size === 1) return [...n][0].replace(/^\S+\s/, "");
  return [...n].some(x => /Telegram/.test(x)) ? t("Telegram e altre app", "Telegram and other apps") : t("altre app", "other apps");
}
const PERSI = () => ({ voce: t("l'annuncio di Alexa", "the Alexa announcement"), foto: t("la foto", "the photo"), bottoni: t("i pulsanti", "the buttons"), bot: t("i comandi del bot", "the bot commands"),
  link: t("il collegamento", "the link"), comando: t("il comando al telefono", "the phone command") });
/** una riga: nome, da dove manda, un solo tasto (sposta o riporta); toccando il nome si apre «a chi» */
function rigaMsg(v, T, tel) {
  const altri = v.chiave === "altri", app = v.modo === "app", doppia = altri ? v.on : v.modo === "entrambi", fermo = altri ? "altri" : gruppoFermo(v);
  const visto = v.visto ? t("ultimo ", "last ") + ago(new Date(v.visto * 1000).toISOString()) : "";
  const regola = sua(v) ? v : T, dis = LM.lav ? "disabled" : "";
  const b = (act, k, n, pri = "", extra = "") => `<button class="btn sm ${pri}" data-act="${act}" data-k="${esc(v.chiave)}" ${k ? `data-v="${k}"` : ""} ${extra} ${dis}>${n}</button>`;
  const tasto = app ? b("anAmModo", "telegram", `✈️ ${t("Riporta", "Move back")}`)
    : fermo ? b("anAmModo", doppia ? "telegram" : "entrambi", doppia ? "✕ " + t("Togli la copia", "Stop the copy") : "＋ " + t("Copia su 'Nduja", "Copy to 'Nduja"))
    : b("anAmModo", "app", `📱 ${t("Sposta", "Move")}`, "pri");
  const chi = app || doppia ? b("anAmApri", "", `👥 ${aChi(regola, tel)}`, "", `aria-expanded="${LM.chi === v.chiave}" title="${t("A chi", "To whom")}"`) : "";
  const persi = v.persi && !v.copia?.cambiata ? `<div class="an1mw">⚠️ ${t(`Spostandola si è perso qualcosa: ${PERSI()[v.persi] || "?"}.`, `Moving it lost something: ${PERSI()[v.persi] || "?"}.`)} ${v.persi === "voce" ? t("La sistemo: l'annuncio torna e il messaggio resta su 'Nduja.", "I can fix it: the announcement comes back and the message stays on 'Nduja.") : t("Meglio rimetterla com'era.", "Better put it back as it was.")}
      ${b("anAmSistema", "", "🔧 " + (v.persi === "voce" ? t("Sistema", "Fix it") : t("Rimettila com'era", "Put it back")), "pri")}</div>` : "";
  const avviso = v.copia?.cambiata ? `<div class="an1mw">⚠️ ${t("L'automazione è stata cambiata a mano dopo lo spostamento: non la sovrascrivo. Rimettila tu come vuoi, poi tocca «Lascia com'è».", "The automation was changed by hand after moving it: I won't overwrite it. Set it up as you like, then tap «Leave it».")}
      ${b("anAmLascia", "", t("Lascia com'è", "Leave it"))}</div>` : "";
  const sotto = [altri ? t("Node-RED, AppDaemon, Strumenti per sviluppatori…", "Node-RED, AppDaemon, Developer tools…") : (app ? t("prima: ", "before: ") : "") + dove(v), visto].filter(Boolean).map(esc).join(" · ");
  return `<div class="li an1m" data-msg="${esc(v.chiave)}" data-modo="${altri ? (v.on ? "entrambi" : "telegram") : v.modo}"><div class="tx"><b>${esc(altri ? t("Altri messaggi", "Other messages") : v.nome)}</b><span>${sotto}${doppia ? ` <i class="an1d">🔁 ${t("anche su 'Nduja", "on 'Nduja too")}</i>` : ""}</span>${!app && fermo && !altri ? `<i class="an1x">🛑 ${["yaml", "script"].includes(fermo) ? t("Questo non si può spostare", "This one can't be moved") : t("Questo meglio non toccare", "Better leave this one alone")}</i>` : ""}</div>
    <div class="an1mc">${chi}${tasto}</div>${chi ? sceltaChi(v.chiave, regola, tel) : ""}${persi}${avviso}</div>`;
}
/** 📨 la scheda delle automazioni: tre gruppi, ognuno con la sua domanda */
function vistaMessaggi(D) {
  const M = datiMsg(), p = x => `<p class="small muted" style="margin:0;line-height:1.45">${x}</p>`;
  if (M === undefined) return p("⏳ " + t("Cerco le automazioni che mandano messaggi…", "Looking for automations that send messages…"));
  const tel = D.telefoni || [];
  if (M.manca) return p("⚠️ " + t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia) per finire l'aggiornamento.", "Restart Home Assistant (Settings → System → ⏻ → Restart) to finish the update."));
  if (M.errore) return p("⚠️ " + esc(M.errore));
  if (!tel.length) return p(t("Serve almeno un telefono con l'app «Nduja Casa»: aprila sull'iPhone e si registra da sola.", "You need at least one phone with the «Nduja Casa» app: open it on the iPhone and it registers by itself."));
  const V = M.voci || [], T = M.tutti || {}, q = LM.q.trim().toLowerCase(), dis = LM.lav ? "disabled" : "";
  if (!V.length) return p(t("Non ho trovato automazioni o script che mandano messaggi (Telegram, notify…). Quando una ne manda uno, compare qui.", "I didn't find automations or scripts that send messages (Telegram, notify…). When one sends one, it shows up here."));
  const F = q ? V.filter(v => `${v.nome} ${v.chiave} ${dove(v)}`.toLowerCase().includes(q)) : V, { da, su, fermi } = gruppi(F);
  const righe = L => `<div class="stack">${L.map(v => rigaMsg(v, T, tel)).join("")}</div>`;
  const vecchia = V.some(v => v.fermo === undefined) ? `<div class="an1mw" style="margin-bottom:10px">⚠️ ${t("Riavvia Home Assistant per finire l'aggiornamento 0.8.52: fino ad allora non so ancora dirti quali è meglio non spostare.", "Restart Home Assistant to finish the 0.8.52 update: until then I can't tell you which ones are better left alone.")}</div>` : "";
  const cerca = V.length > 4 ? `<input id="msg1q" class="pk1q" type="search" placeholder="🔍 ${t("Cerca un'automazione…", "Search an automation…")}" value="${esc(LM.q)}" aria-label="${t("Cerca un'automazione", "Search an automation")}" autocomplete="off">` : "";
  const nDoppie = V.filter(v => v.modo === "entrambi").length;
  const doppie = nDoppie && !q ? `<div class="an1mw an1md"><span>🔁 ${t(nDoppie === 1 ? "1 automazione ti arriva doppia, qui e dov'era prima." : `${nDoppie} automazioni ti arrivano doppie, qui e dov'erano prima.`, nDoppie === 1 ? "1 automation reaches you twice, here and where it was." : `${nDoppie} automations reach you twice, here and where they were.`)}</span>
      <button class="btn sm" data-act="anAmDoppie" ${dis}>${t("Lascia solo dov'erano", "Keep only where they were")}</button></div>` : "";
  const nPersi = q ? 0 : V.filter(daSistemare).length;
  const persi = nPersi ? `<div class="an1mw an1md an1mp"><span>🔧 ${t(nPersi === 1 ? "1 automazione ha perso qualcosa quando l'hai spostata (pulsanti, foto, menu del bot o Alexa)." : `${nPersi} automazioni hanno perso qualcosa quando le hai spostate (pulsanti, foto, menu del bot o Alexa).`, nPersi === 1 ? "1 automation lost something when you moved it (buttons, photos, bot menu or Alexa)." : `${nPersi} automations lost something when you moved them (buttons, photos, bot menus or Alexa).`)}</span>
      <button class="btn sm pri" data-act="anAmSistemaTutte" ${dis}>${nPersi === 1 ? t("Sistemala", "Fix it") : t("Sistemale tutte", "Fix them all")}</button></div>` : "";
  const blocco = (k, ic, dom, sotto, act, tasto, L, pri) => !L.length ? "" : `<section class="an1b an1b-${k}"><div class="an1bt"><span class="ic">${ic}</span><div><b>${dom}</b><small>${sotto}</small></div>
      ${tasto ? `<button class="btn ${pri}" data-act="anAmTutte" data-v="${act}" ${dis}>${tasto}</button>` : ""}</div>${righe(L)}</section>`;
  const ndA = nomeDove(da), ndS = nomeDove(su), una = (L, s, pl) => L.length === 1 ? s : pl;
  const b1 = blocco("da", "✈️", una(da, t(`1 automazione arriva su ${ndA}`, `1 automation goes to ${ndA}`), t(`${da.length} automazioni arrivano su ${ndA}`, `${da.length} automations go to ${ndA}`)),
    t("Vuoi spostarle su 'Nduja? Tutte insieme o una alla volta.", "Move them to 'Nduja? All together or one at a time."), "app", "📱 " + (da.length === 1 ? t("Spostala", "Move it") : t(`Spostale tutte (${da.length})`, `Move all (${da.length})`)), da, "pri");
  const b2 = blocco("su", "🌶️", una(su, t("1 automazione arriva su 'Nduja", "1 automation goes to 'Nduja"), t(`${su.length} automazioni arrivano su 'Nduja`, `${su.length} automations go to 'Nduja`)),
    t(`Ci hai ripensato? Puoi riportarle su ${ndS}, identiche a prima.`, `Changed your mind? You can move them back to ${ndS}, exactly as before.`), "telegram", "✈️ " + (su.length === 1 ? t("Riportala", "Move it back") : t(`Riportale tutte (${su.length})`, `Move all back (${su.length})`)), su, "");
  const G = Object.keys(FERMI()).map(k => [k, fermi.filter(v => gruppoFermo(v) === k)]).filter(x => x[1].length), aperto = LM.fermi || !!q;
  const altri = q ? "" : rigaMsg(M.altri || { chiave: "altri" }, T, tel);
  const b3 = !G.length && !altri ? "" : `<section class="an1b an1b-no"><button class="an1bt" data-act="anAmFermi" aria-expanded="${aperto}"><span class="ic">🛑</span><div><b>${t(`${fermi.length} meglio non toccarle`, `${fermi.length} better left alone`)}</b>
      <small>${t("Non devi sceglierle tu: le ho già messe da parte io. Tocca per vedere quali e perché.", "You don't have to pick them: I've already set them aside. Tap to see which and why.")}</small></div><span class="chev">${aperto ? "⌄" : "›"}</span></button>
      ${aperto ? G.map(([k, L]) => `<div class="fl1" style="margin:10px 0 2px">${FERMI()[k][0]} ${FERMI()[k][1]} (${L.length})</div><p class="small muted" style="margin:0 0 6px;line-height:1.45">${FERMI()[k][2]}</p>${righe(L)}`).join("")
        + (altri ? `<div class="fl1" style="margin:10px 0 6px">🧩 ${t("Senza automazione", "Without an automation")}</div><div class="stack">${altri}</div>` : "") : ""}</section>`;
  return vecchia + (LM.passo ? `<p class="small" style="margin:0 0 8px" role="status">⏳ ${esc(LM.passo)}</p>` : "")
    + (LM.esito.length ? `<div class="an1mw" style="margin-bottom:10px"><span>⚠️ ${t("Non spostate:", "Not moved:")} ${LM.esito.map(esc).join(" · ")}</span><button class="btn sm" data-act="anAmEsito">OK</button></div>` : "")
    + persi + doppie + (q ? "" : rigaBase(M, tel)) + cerca + b1 + b2 + b3 + (q && !F.length ? p(t("Nessuna automazione con questo nome.", "No automation with this name.")) : "")
    + `<p class="small muted" style="margin:12px 0 0;line-height:1.45">${t("Spostandola, 'Nduja cambia l'automazione e ne tiene una copia: riportandola torna identica. Sull'app arrivano titolo e testo (al massimo 600 caratteri). Gli avvisi di 'Nduja si scelgono in Home → Avvisi → 📱.", "When moving, 'Nduja changes the automation and keeps a copy: moving it back restores it exactly. Title and text reach the app (600 characters at most). 'Nduja's own alerts are picked in Home → Alerts → 📱.")}</p>`;
}
const daSistemare = v => !!v.persi && !v.copia?.cambiata;
/** da spostare · già su 'Nduja · restano dove sono */
const gruppi = V => ({ su: V.filter(v => v.modo === "app"), da: V.filter(v => v.modo !== "app" && !percheNo(v)), fermi: V.filter(v => v.modo !== "app" && percheNo(v)) });
document.addEventListener("input", e => { if (e.target.id === "msg1q") { LM.q = e.target.value; render(); } });

/* --- scrivere: le scelte e le automazioni --- */
const PERCORSO = id => "/api/config/automation/config/" + encodeURIComponent(id);
const PROBLEMI = () => ({ nome: t("il nome dell'azione è un modello", "the action name is a template"), dati: t("i dati del messaggio sono un modello", "the message data is a template"),
  testo: t("il messaggio non ha un testo semplice", "the message has no plain text"), risposta: t("la risposta del messaggio si usa dopo", "the message's response is used later"), config: t("configurazione non riconosciuta", "configuration not recognised"),
  bot: t("è un comando del bot Telegram", "it's a Telegram bot command"), bottoni: t("il messaggio ha i pulsanti", "the message has buttons"), foto: t("manda foto o file", "it sends photos or files"),
  link: t("il messaggio apre una pagina", "the message opens a page"), comando: t("è un comando per il telefono", "it's a phone command") });
const errore = e => e?.code === "unknown_command" ? t("Riavvia Home Assistant per finire l'aggiornamento", "Restart Home Assistant to finish the update") : String(e?.message || e?.code || e || "?").slice(0, 160);
async function scelte(m) { const r = await ws({ type: "nduja_dashboard/app_messaggi_scelte", ...m }); nuoviDati(r); return r; }
async function copia(m) { const r = await ws({ type: "nduja_dashboard/app_messaggi_copia", ...m }); if (m.azione !== "leggi") nuoviDati(r); return r; }
/** 📱 un'automazione «solo sull'app»: leggo, cambio, salvo la copia, scrivo, rileggo. Torna "" se è andata, altrimenti il perché. */
async function versoApp(v) {
  if (percheNo(v) || !v.id) return percheNo(v) || t("manca l'id", "no id");
  let prima;
  try { prima = await api("GET", PERCORSO(v.id)); } catch { return t("Home Assistant non la fa cambiare dall'interfaccia (non è in automations.yaml)", "Home Assistant won't let the UI change it (it's not in automations.yaml)"); }
  const c = converti(prima, v.nome);
  if (c.problemi) return t("non la cambio: ", "I won't change it: ") + c.problemi.map(p => PROBLEMI()[p] || p).join(", ");
  if (!c.n) return t("non ha più azioni di messaggio da spostare", "it has no message actions left to move");
  await copia({ chiave: v.chiave, azione: "salva", config_id: v.id, prima, dopo: c.cfg, azioni: c.azioni });   // la copia prima di scrivere
  try { await api("POST", PERCORSO(v.id), c.cfg); }
  catch (e) { await copia({ chiave: v.chiave, azione: "togli" }).catch(() => {}); return t("Home Assistant non l'ha accettata: ", "Home Assistant didn't accept it: ") + errore(e); }
  const letta = await api("GET", PERCORSO(v.id)).catch(() => null);
  if (!letta || !uguali(letta, c.cfg)) { await copia({ chiave: v.chiave, azione: "cambiata" }).catch(() => {}); return t("scritta, ma rileggendola non torna uguale: controllala", "written, but reading it back it doesn't match: check it"); }
  return "";
}
/** ✈️ rimetto l'automazione com'era: solo se è ancora esattamente come l'ho scritta. "" = fatto. */
async function versoPrima(v) {
  const C = await copia({ chiave: v.chiave, azione: "leggi" });
  if (!C) return "";
  const ora = await api("GET", PERCORSO(C.id)).catch(() => null);
  if (!ora || !uguali(ora, C.dopo)) {
    await copia({ chiave: v.chiave, azione: "cambiata" }).catch(() => {});
    return ora ? t("è stata cambiata a mano dopo il passaggio all'app: non la sovrascrivo", "it was changed by hand after moving it to the app: I won't overwrite it")
      : t("non la trovo più in Home Assistant: non scrivo niente", "I can't find it in Home Assistant any more: I won't write anything");
  }
  try { await api("POST", PERCORSO(C.id), C.prima); } catch (e) { return t("Home Assistant non l'ha accettata: ", "Home Assistant didn't accept it: ") + errore(e); }
  const letta = await api("GET", PERCORSO(C.id)).catch(() => null);
  if (!letta || !uguali(letta, C.prima)) { await copia({ chiave: v.chiave, azione: "cambiata" }).catch(() => {}); return t("rimessa, ma rileggendola non torna uguale: controllala", "put back, but reading it back it doesn't match: check it"); }
  await copia({ chiave: v.chiave, azione: "togli" });
  return "";
}
/** 🔧 rimette com'era una che ha perso qualcosa e, se adesso si può spostare senza perdite, la sposta di nuovo. "" = fatto */
async function sistema(v) {
  const p = await versoPrima(v);
  if (p) return p;
  if (!v.fermo) return versoApp(v);
  await scelte({ chiave: v.chiave, on: datiMsg()?.tutti?.on ? false : null });
  return "";
}
async function lavora(f) {
  if (LM.lav) return;
  if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non cambia niente", "Nothing changes in the sample home"));
  LM.lav = "1"; render();
  try { await f(); } catch (e) { toast(t("Non riuscito: ", "Didn't work: ") + errore(e), true); uncache(KM); }
  LM.lav = ""; LM.passo = ""; render();
}
Object.assign(ACT, {
  anAmModo: el => {
    if (!isAdmin()) return;
    const k = el.dataset.k, nuovo = el.dataset.v, M = datiMsg() || {}, T = M.tutti || {};
    const v = k === "altri" ? { ...(M.altri || {}), chiave: "altri" } : (M.voci || []).find(x => x.chiave === k);
    if (!v) return;
    const ora = k === "altri" ? (v.on ? "entrambi" : "telegram") : v.modo;
    if (nuovo === ora) return;
    if (nuovo === "app" && percheNo(v)) return toast("🛑 " + percheNo(v), true);
    const nome = k === "altri" ? t("Altri messaggi", "Other messages") : v.nome;
    lavora(async () => {
      if (nuovo === "app") {
        const p = await versoApp(v);
        return p ? toast(`⚠️ ${nome}: ${p}`, true) : toast(`📱 ${nome}: ${t("ora arriva su 'Nduja", "now goes to 'Nduja")}`);
      }
      if (ora === "app") { const p = await versoPrima(v); if (p) return toast(`⚠️ ${nome}: ${p}`, true); }
      const on = nuovo === "entrambi";
      /* una voce che torna uguale a «tutti» smette di avere una scelta sua (così segue «tutti» anche dopo) */
      await scelte({ chiave: k, on: k !== "altri" && on === !!T.on && !v.persone?.length && !v.telefoni?.length ? null : on });
      toast(`${on ? "📱+✈️" : "✈️"} ${nome}: ${on ? t("copia anche su 'Nduja", "copy on 'Nduja too") : ora === "app" ? t("rimessa com'era", "put back as it was") : t("niente copia su 'Nduja", "no copy on 'Nduja")}`);
    });
  },
  /* tutte quelle del gruppo (con la ricerca: solo quelle trovate). Dopo averle spostate tutte, la copia generale della 0.8.40 si spegne:
     quelle che restano dove sono non arrivano più doppie (chi ha scelto la copia per una singola voce la tiene) */
  anAmTutte: el => {
    if (!isAdmin()) return;
    const nuovo = el.dataset.v, app = nuovo === "app", q = LM.q.trim().toLowerCase();
    const V = (datiMsg()?.voci || []).filter(v => !q || `${v.nome} ${v.chiave} ${dove(v)}`.toLowerCase().includes(q)), lista = app ? gruppi(V).da : gruppi(V).su;
    if (!lista.length || !sicuro(el, t(`Tocca ancora: ne ${app ? "sposto" : "riporto"} ${lista.length}`, `Tap again: I'll move ${lista.length}`))) return;
    LM.esito = [];
    lavora(async () => {
      const no = [];
      for (const [i, v] of lista.entries()) {
        LM.passo = `${i + 1}/${lista.length} · ${v.nome}`; render();
        const p = app ? await versoApp(v) : await versoPrima(v);
        if (p) no.push(`${v.nome}: ${p}`);
        else if (!app) await scelte({ chiave: v.chiave, on: datiMsg()?.tutti?.on ? false : null });
      }
      if (app && !q && datiMsg()?.tutti?.on) await scelte({ chiave: "tutti", on: false }); else uncache(KM);
      LM.esito = no;
      const n = lista.length - no.length;
      toast((no.length ? "⚠️ " : app ? "📱 " : "✈️ ") + (app ? t(`${n} spostate su 'Nduja`, `${n} moved to 'Nduja`) : t(`${n} riportate dov'erano`, `${n} moved back`)) + (no.length ? t(` · ${no.length} no`, ` · ${no.length} not`) : ""), !!no.length);
    });
  },
  anAmDoppie: el => {
    if (!isAdmin() || !sicuro(el, t("Tocca ancora: tolgo le copie", "Tap again: I'll stop the copies"))) return;
    lavora(async () => { await scelte({ chiave: "tutti", on: false, tutte: true }); toast("👍 " + t("Niente più doppioni: chi non è spostato arriva solo dov'era", "No more duplicates: what isn't moved only goes where it was")); });
  },
  anAmFermi: () => { LM.fermi = !LM.fermi; render(); },
  anAmEsito: () => { LM.esito = []; render(); },
  /* 🔧 spostata con la 0.8.50 perdendo qualcosa: la rimetto com'era e, se adesso si può spostare senza perdite, la sposto di nuovo */
  anAmSistema: el => {
    if (!isAdmin()) return;
    const v = (datiMsg()?.voci || []).find(x => x.chiave === el.dataset.k); if (!v) return;
    lavora(async () => {
      const p = await sistema(v);
      toast(p ? `⚠️ ${v.nome}: ${p}` : `🔧 ${v.nome}: ${v.fermo ? t("rimessa com'era", "put back as it was") : t("sistemata", "fixed")}`, !!p);
    });
  },
  anAmSistemaTutte: () => {
    if (!isAdmin()) return;
    const lista = (datiMsg()?.voci || []).filter(daSistemare); LM.esito = [];
    lavora(async () => {
      const no = [];
      for (const [i, v] of lista.entries()) { LM.passo = `${i + 1}/${lista.length} · ${v.nome}`; render(); const p = await sistema(v); if (p) no.push(`${v.nome}: ${p}`); }
      uncache(KM); LM.esito = no;
      const n = lista.length - no.length;
      toast((no.length ? "⚠️ " : "🔧 ") + t(n === 1 ? "1 sistemata" : `${n} sistemate`, `${n} fixed`) + (no.length ? t(` · ${no.length} no`, ` · ${no.length} not`) : ""), !!no.length);
    });
  },
  anAmLascia: el => {
    if (!isAdmin() || !sicuro(el, t("Tocca ancora: dimentico la copia", "Tap again: I'll forget the copy"))) return;
    const k = el.dataset.k;
    lavora(async () => { await copia({ chiave: k, azione: "togli" }); await scelte({ chiave: k, on: null }); toast("👍 " + t("Lasciata com'è: la copia non c'è più", "Left as it is: the copy is gone")); });
  },
  anAmApri: el => { LM.chi = LM.chi === el.dataset.k ? "" : el.dataset.k; render(); },
  anAmChi: el => {
    if (!isAdmin()) return;
    const k = el.dataset.k, M = datiMsg() || {}, T = M.tutti || {};
    const v = k === "tutti" ? T : k === "altri" ? M.altri : (M.voci || []).find(x => x.chiave === k);
    if (!v) return;
    const base = k === "tutti" || sua(v) ? v : T;   // chi segue «tutti» parte dalla scelta di «tutti»
    const r = { persone: [...(base.persone || [])], telefoni: [...(base.telefoni || [])] }, L = r[el.dataset.tipo], i = L.indexOf(el.dataset.v);
    i < 0 ? L.push(el.dataset.v) : L.splice(i, 1);
    lavora(() => scelte({ chiave: k, ...r, ...(k !== "tutti" && k !== "altri" && v.modo === "entrambi" ? { on: true } : {}) }));
  },
});

/* ---------- 🖼️ foto e pulsanti (0.8.41, app 0.15.0) ---------- */
const KR = "app:ricche";
const LR = { b: null, lav: "", prova: "" };
/** { scelte, porta_min, telefoni, varchi, persone } | { manca: true } (Home Assistant non riavviato) | undefined (sto guardando) */
const datiRicche = () => cached(KR, 60e3, async () => {
  try { return await ws({ type: "nduja_dashboard/app_ricche" }); }
  catch (e) { return e?.code === "unknown_command" ? { manca: true } : { errore: e?.message || e?.code || "?" }; }
});
const citNotifica = () => { try { return VISTE.citofonoNotifica?.() || []; } catch { return []; } };
/** le scelte da mostrare: la bozza, altrimenti quelle salvate; mai salvate = citofono e garage accesi, persona spenta */
function bozza(R) {
  if (LR.b) return LR.b;
  const s = R.scelte || {}, nuovo = !s.salvato;
  return { telefoni: [...(s.telefoni || [])],
    citofono: { on: nuovo ? true : !!s.citofono?.on, foto: s.citofono?.foto !== false, pulsanti: s.citofono?.pulsanti !== false,
      camere: Object.fromEntries(Object.entries(s.citofono?.voci || {}).map(([d, v]) => [d, v.camera || ""])) },
    varco: { on: nuovo ? true : !!s.varco?.on, foto: s.varco?.foto !== false, pulsanti: s.varco?.pulsanti !== false, camere: { ...(s.varco?.camere || {}) } },
    persona: { on: !nuovo && !!s.persona?.on, foto: s.persona?.foto !== false, pulsanti: s.persona?.pulsanti !== false, pausa_min: s.persona?.pausa_min || 5,
      sensori: nuovo ? null : (s.persona?.voci || []).map(v => v.sensore) } };
}
const modifica = f => { const R = datiRicche(); if (!R || R.manca || R.errore) return; const b = JSON.parse(JSON.stringify(bozza(R))); f(b); LR.b = b; render(); };
/** dalla bozza alle scelte per Home Assistant: i citofoni (squilli e comandi) li riconosce la plancia adesso */
function scelteDa(b, R) {
  const C = citNotifica(), P = R.persone || [];
  const sens = b.persona.sensori ?? P.map(v => v.sensore);
  return { telefoni: b.telefoni,
    citofono: { on: b.citofono.on, foto: b.citofono.foto, pulsanti: b.citofono.pulsanti, voci: Object.fromEntries(C.map(c => [c.id, {
      nome: c.nome, camera: b.citofono.camere[c.id] || c.camera || null, suoni: c.suoni, azioni: c.azioni }])) },
    varco: { on: b.varco.on, foto: b.varco.foto, pulsanti: b.varco.pulsanti, camere: b.varco.camere },
    persona: { on: b.persona.on, foto: b.persona.foto, pulsanti: b.persona.pulsanti, pausa_min: b.persona.pausa_min, voci: P.filter(v => sens.includes(v.sensore)) } };
}
function ricche(D) {
  const testa = `<div class="fl1">🖼️ ${t("Foto e pulsanti", "Photos and buttons")}</div>`;
  if (!(D.telefoni || []).some(p => p.ricco)) return testa + `<p class="small muted" style="margin:0;line-height:1.45">${t("Con l'app «Nduja Casa» 0.15.0 o successiva le notifiche portano la foto della telecamera e i pulsanti: «Apri cancello» quando suonano al citofono, «Chiudi» quando il garage resta aperto. Aggiorna l'app e riaprila.", "With the «Nduja Casa» app 0.15.0 or later notifications carry the camera photo and buttons: «Open gate» when someone rings the intercom, «Close» when the garage is left open. Update the app and reopen it.")}</p>`;
  const R = datiRicche();
  if (R === undefined) return testa + `<p class="small muted" style="margin:0">⏳</p>`;
  if (R.manca) return testa + `<p class="small" style="margin:0">⚠️ ${t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia) per finire l'aggiornamento 0.8.41.", "Restart Home Assistant (Settings → System → ⏻ → Restart) to finish the 0.8.41 update.")}</p>`;
  if (R.errore) return testa + `<p class="small" style="margin:0">⚠️ ${esc(R.errore)}</p>`;
  const b = bozza(R), C = citNotifica(), V = R.varchi || [], P = R.persone || [], salvato = !!R.scelte?.salvato, cambiato = !!LR.b;
  const dis = LR.lav ? "disabled" : "";
  const ck = (on, act, k, n, extra = "") => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}" ${extra} aria-pressed="${!!on}" style="flex:0 1 auto;width:auto;padding:6px 10px" ${dis}><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
  const camere = idsDi("camera").filter(x => S[x]);
  const scegliCam = (act, k, val, nessuna) => `<label class="fld1" style="min-width:180px;flex:1 1 200px"><span>📷 ${t("Telecamera", "Camera")}</span><select data-chg="${act}" data-k="${esc(k)}" ${dis}>
      ${nessuna ? `<option value="" ${val ? "" : "selected"}>${esc(nessuna)}</option>` : ""}${camere.map(c => `<option value="${esc(c)}" ${c === val ? "selected" : ""}>${esc(nm(c))}</option>`).join("")}</select></label>`;
  const opzioni = (tipo, o) => `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${ck(o.foto, "anRiOpz", tipo, "📷 " + t("Foto", "Photo"), 'data-v="foto"')}${ck(o.pulsanti, "anRiOpz", tipo, "👆 " + t("Pulsanti", "Buttons"), 'data-v="pulsanti"')}</div>`;
  const prova = (tipo, k = "") => salvato && !cambiato ? `<button class="btn sm" data-act="anRiProva" data-k="${tipo}" data-id="${esc(k)}" ${LR.prova ? "disabled" : ""}>${LR.prova === tipo + k ? "⏳" : "🔔"} ${t("Prova sul mio iPhone", "Test on my iPhone")}</button>` : "";
  const blocco = (ic, nome, tipo, o, sotto, corpo) => `<div class="li an1r" style="flex-wrap:wrap;align-items:center"><span class="ic">${ic}</span>
      <div class="tx" style="min-width:160px"><b>${nome}</b><span>${sotto}</span></div>
      <div class="row" style="gap:6px;margin-left:auto">${ck(o.on, "anRiOn", tipo, o.on ? t("Acceso", "On") : t("Spento", "Off"))}</div>
      ${o.on ? `<div style="width:100%">${opzioni(tipo, o)}${corpo}</div>` : ""}</div>`;
  /* 🔔 citofono */
  const cit = !C.length ? "" : blocco("🔔", t("Suonano al citofono", "Someone rings the intercom"), "citofono", b.citofono,
    t("Foto, diretta tenendo premuta la notifica e i comandi di apertura della pagina Citofono.", "Photo, live view by long-pressing the notification and the opening controls from the Intercom page."),
    C.map(c => { const cam = b.citofono.camere[c.id] || c.camera || "";
      const pul = b.citofono.pulsanti ? [...c.azioni.map(a => a.titolo), t("Ignora", "Ignore")].join(" · ") : "";
      return `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:8px">${C.length > 1 ? `<b style="width:100%">${esc(c.nome)}</b>` : ""}
        ${b.citofono.foto ? scegliCam("anRiCamCit", c.id, cam, "") : ""}${prova("citofono", c.id)}</div>
        <small class="muted" style="display:block;margin-top:4px">${c.suoni.length ? "🔔 " + t("Squillo", "Ring") + ": " + c.suoni.map(x => esc(nm(x))).join(", ") : "⚠️ " + t("Non trovo il sensore dello squillo di questo citofono: controlla la pagina Citofono → ✏️.", "I can't find this intercom's ring sensor: check the Intercom page → ✏️.")}${pul ? "<br>👆 " + esc(pul) : ""}</small>`; }).join("")
    + `<small class="muted" style="display:block;margin-top:4px">${t("I pulsanti con un comando chiedono Face ID o il codice dell'iPhone. Se nella pagina Citofono aprono solo gli amministratori, i pulsanti di apertura arrivano solo ai loro telefoni.", "Buttons with a command ask for Face ID or the iPhone passcode. If on the Intercom page only administrators can open, the opening buttons reach only their phones.")}</small>`);
  /* 🚗 garage e cancelli */
  const varco = blocco("🚗", t("Garage o cancello rimasto aperto", "Garage or gate left open"), "varco", b.varco,
    t(`Dopo ${R.porta_min || 10} minuti (Home → Avvisi → ⚙️), con «Chiudi». Chi lo riceve così non riceve anche l'avviso semplice.`, `After ${R.porta_min || 10} minutes (Home → Alerts → ⚙️), with «Close». Whoever gets it this way doesn't also get the plain alert.`),
    !V.length ? `<small class="muted" style="display:block;margin-top:6px">${t("Non ho trovato garage o cancelli (porte con tipo garage o cancello, o aggiunti nella pagina Sicurezza).", "I didn't find garages or gates (doors of type garage or gate, or added on the Security page).")}</small>`
      : V.map(a => `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:8px"><b style="flex:1 1 140px">${esc(a.nome)}${a.cover ? "" : ` <small class="muted">(${t("solo sensore: niente «Chiudi»", "sensor only: no «Close»")})</small>`}</b>
        ${b.varco.foto ? scegliCam("anRiCamVar", a.chiave, b.varco.camere[a.chiave] === "none" ? "" : b.varco.camere[a.chiave] || a.camera || "", t("Nessuna", "None")) : ""}${prova("varco", a.chiave)}</div>`).join(""));
  /* 👤 persona */
  const sens = b.persona.sensori ?? P.map(v => v.sensore);
  const persona = blocco("👤", t("Persona davanti a una telecamera", "Person in front of a camera"), "persona", b.persona,
    t("Dai sensori «persona» delle telecamere. Spenta di base: può arrivare spesso.", "From the cameras' «person» sensors. Off by default: it can arrive often."),
    !P.length ? `<small class="muted" style="display:block;margin-top:6px">${t("Nessuna telecamera con un sensore di persona.", "No camera with a person sensor.")}</small>`
      : `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${P.map(v => ck(sens.includes(v.sensore), "anRiPers", v.sensore, "📷 " + esc(v.nome || nm(v.camera)))).join("")}</div>
        <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:8px"><label class="fld1" style="max-width:220px"><span>${t("Al massimo una ogni (minuti)", "At most one every (minutes)")}</span>
        <input type="number" inputmode="numeric" min="1" max="120" value="${b.persona.pausa_min}" data-chg="anRiPausa" ${dis}></label>${prova("persona", sens[0] || "")}</div>`);
  const tel = (R.telefoni || []);
  const chi = `<div class="row" style="gap:6px;flex-wrap:wrap;margin:2px 0 8px">${tel.map(p => ck(b.telefoni.includes(p.id), "anRiTel", p.id, "📱 " + esc(p.nome || "iPhone"))).join("")}</div>
    <small class="muted" style="display:block;margin:-4px 0 8px">${t("Nessuna scelta = tutti i telefoni con l'app 0.15.0 o successiva. Gli altri continuano a ricevere le notifiche di prima.", "No choice = every phone with app 0.15.0 or later. The others keep getting the usual notifications.")}</small>`;
  return testa + `<p class="small muted" style="margin:0 0 8px;line-height:1.45">${t("Con l'app 0.15.0 le notifiche portano la foto della telecamera e i pulsanti per agire subito, anche dalla schermata di blocco.", "With app 0.15.0 notifications carry the camera photo and buttons to act right away, even from the lock screen.")}${salvato ? "" : " " + t("Non parte niente finché non salvi.", "Nothing is sent until you save.")}</p>`
    + chi + `<div class="stack">${cit}${varco}${persona}</div>`
    + (cambiato || !salvato ? `<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn pri" data-act="anRiSalva" ${dis}>${LR.lav ? "⏳" : "💾"} ${t("Salva", "Save")}</button>${cambiato ? `<button class="btn" data-act="anRiAnnulla" ${dis}>${t("Annulla", "Cancel")}</button>` : ""}</div>` : "")
    + (salvato && !cambiato ? `<p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("La prova arriva solo sui tuoi iPhone e i suoi pulsanti aprono l'app, senza mandare comandi.", "The test reaches only your iPhones and its buttons open the app, without sending commands.")}</p>` : "");
}
Object.assign(ACT, {
  anRiOn: el => modifica(b => { const o = b[el.dataset.k]; o.on = !o.on; }),
  anRiOpz: el => modifica(b => { const o = b[el.dataset.k]; o[el.dataset.v] = !o[el.dataset.v]; }),
  anRiTel: el => modifica(b => { const i = b.telefoni.indexOf(el.dataset.k); i < 0 ? b.telefoni.push(el.dataset.k) : b.telefoni.splice(i, 1); }),
  anRiPers: el => modifica(b => { const L = b.persona.sensori ?? (datiRicche()?.persone || []).map(v => v.sensore), i = L.indexOf(el.dataset.k);
    i < 0 ? L.push(el.dataset.k) : L.splice(i, 1); b.persona.sensori = L; }),
  anRiAnnulla: () => { LR.b = null; render(); },
  anRiSalva: async () => {
    const R = datiRicche(); if (!isAdmin() || LR.lav || !R || R.manca || R.errore) return;
    if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non cambia niente", "Nothing changes in the sample home"));
    LR.lav = "1"; render();
    try {
      const r = await ws({ type: "nduja_dashboard/app_ricche_scelte", scelte: scelteDa(bozza(R), R) });
      uncache(KR); cached(KR, 60e3, async () => r); LR.b = null;
      await VISTE.aggiornaAvvisiTelefono?.();   // l'avviso semplice del garage non arriva due volte
      toast("🖼️ " + t("Foto e pulsanti salvati", "Photos and buttons saved"));
    } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e?.message || e?.code || "?"), true); }
    LR.lav = ""; render();
  },
  anRiProva: async el => {
    if (LR.prova) return;
    if (ESEMPIO) return toast("🏡 " + t("Nella casa di esempio non parte nessuna notifica", "In the sample home no notification is sent"));
    LR.prova = el.dataset.k + el.dataset.id; render();
    try {
      const r = await ws({ type: "nduja_dashboard/app_ricche_prova", tipo: el.dataset.k, ...(el.dataset.id ? { chiave: el.dataset.id } : {}) });
      const E = Object.values(r?.esiti || {});
      if (!E.length) toast(t("Nessun tuo iPhone con l'app 0.15.0 o successiva", "None of your iPhones has app 0.15.0 or later"), true);
      else if (E.every(x => x === "ok")) toast("🔔 " + t("Prova mandata: guarda l'iPhone", "Test sent: look at the iPhone"));
      else { const x = esitoTesto(E.find(x => x !== "ok")); toast("⚠️ " + x.charAt(0).toUpperCase() + x.slice(1), true); }
    } catch (e) { toast(t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"), true); }
    LR.prova = ""; uncache(K); render();
  },
});
Object.assign(CHG, {
  anRiCamCit: el => modifica(b => { b.citofono.camere[el.dataset.k] = el.value; }),
  anRiCamVar: el => modifica(b => { b.varco.camere[el.dataset.k] = el.value || "none"; }),
  anRiPausa: el => { const n = Math.round(+el.value); if (!(n >= 1 && n <= 120)) { toast(t("Da 1 a 120 minuti", "1 to 120 minutes"), true); return; } modifica(b => { b.persona.pausa_min = n; }); },
});

function silenzio(s) {
  const S = LAV.sil || { ...SIL_DEF, ...(s || {}) }, cambiato = !!LAV.sil;
  return `<div class="fl1">🌙 ${t("Ore di silenzio", "Quiet hours")}</div>
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
      <button class="ck1 ${S.on ? "on" : ""}" data-act="anSilOn" aria-pressed="${S.on}" style="flex:1 1 220px;width:auto"><span class="bx"></span><span class="tx"><b>${t("Senza suono di notte", "No sound at night")}</b></span></button>
      <label class="fld1" style="min-width:110px"><span>${t("Dalle", "From")}</span><input type="time" value="${esc(S.da)}" data-chg="anSilOra" data-k="da" ${S.on ? "" : "disabled"}></label>
      <label class="fld1" style="min-width:110px"><span>${t("Alle", "To")}</span><input type="time" value="${esc(S.a)}" data-chg="anSilOra" data-k="a" ${S.on ? "" : "disabled"}></label>
      ${cambiato ? `<button class="btn sm pri" data-act="anSilSalva">💾 ${t("Salva", "Save")}</button>` : ""}</div>
    <p class="small muted" style="margin:6px 0 0;line-height:1.45">${t("In queste ore le notifiche arrivano lo stesso, ma senza suono. Allarme, fumo, gas e acqua suonano sempre. Vale per tutti i telefoni con l'app.", "During these hours notifications still arrive, but silently. Alarm, smoke, gas and water always sound. It applies to every phone with the app.")}</p>`;
}

/** le schede della pagina: [chiave, icona, nome, solo amministratori con un telefono] */
const SCHEDE = () => [["messaggi", "📨", t("Automazioni", "Automations"), true], ["telefoni", "📱", t("Telefoni", "Phones"), false], ["foto", "🖼️", t("Foto e pulsanti", "Photos and buttons"), true],
  ["livelli", "🚨", t("Livelli", "Levels"), true], ["silenzio", "🌙", t("Silenzio", "Quiet hours"), true]];
let scheda = "";
/* il menu lo chiede a ogni disegno: guardo i telefoni ogni 10 minuti e ricordo l'ultima risposta su questo dispositivo, così la pagina
   non sparisce mentre si aggiorna e si può aprire direttamente (#notifiche) */
const haNotifiche = () => {
  const D = cached("app:menu", 600e3, async () => { try { return (await ws({ type: "nduja_dashboard/app_telefoni" })).telefoni || []; } catch { return []; } });
  if (D !== undefined && (D.length > 0 ? "1" : "") !== (sGet("notif") || "")) sSet("notif", D.length ? "1" : "");
  return inApp() || sGet("notif") === "1";
};
function telefoniVista(D) {
  const L = D.telefoni || [];
  const vuoto = `<p class="small muted" style="margin:0">${t("Questo telefono non si è ancora registrato: chiudi e riapri l'app e consenti le notifiche quando te lo chiede (Impostazioni dell'iPhone → Nduja Casa → Notifiche).", "This phone hasn't registered yet: close and reopen the app and allow notifications when asked (iPhone Settings → Nduja Casa → Notifications).")}</p>`;
  return `<p class="small muted" style="margin:0 0 10px;line-height:1.45">${t("Con l'app «Nduja Casa» gli avvisi arrivano anche ad app chiusa. Ogni telefono si registra da solo quando apri l'app.", "With the «Nduja Casa» app alerts arrive even with the app closed. Each phone registers by itself when you open the app.")}</p>`
    + (L.length ? `<div class="stack">${L.map(riga).join("")}</div>` + attivita(D) : vuoto)
    + `<p class="small muted" style="margin:10px 0 0;line-height:1.45">${isAdmin() ? t("Gli avvisi della casa (porte aperte, lavatrice finita, pioggia, pile scariche…) arrivano qui scegliendo i telefoni 🌶️ in Home → Avvisi → 📱.", "Home alerts (open doors, washing done, rain, low batteries…) arrive here by picking the 🌶️ phones in Home → Alerts → 📱.")
      : t("Gli avvisi della casa arrivano qui quando un amministratore sceglie il tuo telefono 🌶️ in Home → Avvisi → 📱.", "Home alerts arrive here when an administrator picks your 🌶️ phone in Home → Alerts → 📱.")} ${t("Nelle tue automazioni usa l'entità del telefono con «notify.send_message», oppure l'azione «nduja_dashboard.notifica_app».", "In your own automations use the phone's entity with «notify.send_message», or the «nduja_dashboard.notifica_app» action.")}</p>`;
}
function paginaNotifiche() {
  const D = datiApp(), involucro = c => `<div class="g"><section class="card an1 an1p">${c}</section></div>`;
  if (D === undefined) return involucro(`<p class="small muted" style="margin:0">⏳</p>`);
  if (D.manca) return involucro(`<p class="small" style="margin:0">⚠️ ${t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia): serve all'aggiornamento per le notifiche dell'app. Poi riapri l'app.", "Restart Home Assistant (Settings → System → ⏻ → Restart): the update needs it for the app notifications. Then reopen the app.")}</p>`);
  const tutto = isAdmin() && (D.telefoni || []).length > 0, S_ = SCHEDE().filter(x => !x[3] || tutto), ora = S_.find(x => x[0] === scheda)?.[0] || S_[0][0];
  const barra = S_.length > 1 ? `<div class="an1t" role="tablist">${S_.map(([k, ic, n]) => `<button role="tab" class="${k === ora ? "on" : ""}" data-act="anScheda" data-v="${k}" aria-selected="${k === ora}">${ic} ${n}</button>`).join("")}</div>` : "";
  const corpo = { messaggi: vistaMessaggi, telefoni: telefoniVista, foto: ricche, livelli, silenzio: d => silenzio(d.silenzio) }[ora];
  return involucro(barra + `<div class="an1c1">${corpo(D)}</div>`);
}
page("notifiche", { title: t("Notifiche", "Notifications"), short: t("Notifiche", "Alerts"), icon: "🔔", order: 98, show: haNotifiche, render: paginaNotifiche,
  badge: () => false });
/* l'indirizzo della 0.8.50 (#messaggi) continua a funzionare */
page("messaggi", { title: t("Notifiche", "Notifications"), icon: "🔔", order: 98.1, hiddenNav: true, admin: true, show: isAdmin, render: () => { scheda = "messaggi"; return paginaNotifiche(); } });
ACT.anScheda = el => { scheda = el.dataset.v; if (scheda === "messaggi") LM.esito = []; if (UI.page !== "notifiche") go("notifiche"); else { render(); window.scrollTo(0, 0); } };

/** ⚙️ Impostazioni: solo un tasto che apre la pagina (0.8.52); senza app niente */
export function appNotificheCard() {
  const D = datiApp();
  if (D === undefined || (!(D.telefoni || []).length && !inApp())) return "";
  const n = (D.telefoni || []).length, sotto = [n ? t(n === 1 ? "1 telefono" : `${n} telefoni`, n === 1 ? "1 phone" : `${n} phones`) : "", isAdmin() && n ? riassuntoMsg(datiMsg()) : ""].filter(Boolean).join(" · ");
  return `<section class="card an1"><button class="li an1mt" data-act="go" data-id="notifiche" style="width:100%;text-align:left"><span class="ic">🔔</span><div class="tx"><b>${t("Notifiche", "Notifications")}</b>
    <span>${esc(sotto || t("Telefoni, automazioni, livelli e ore di silenzio", "Phones, automations, levels and quiet hours"))}</span></div><span class="chev" aria-hidden="true">›</span></button></section>`;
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
funzione("appNotifiche", { pagina: "notifiche", paginaNome: () => t("🔔 Notifiche", "🔔 Notifications"), icona: "🌶️", ord: 95.5, integ: ["nduja_casa"],
  titolo: () => t("Notifiche anche ad app chiusa sull'iPhone", "Notifications on iPhone even with the app closed"),
  cosa: () => t("Con l'app «Nduja Casa» per iPhone gli avvisi della casa (porte aperte, lavatrice finita, pioggia con finestre aperte, pile scariche, allarme…) arrivano sul telefono anche quando l'app è chiusa. Con l'app 0.13.0 o successiva, in più, lavatrice, auto in carica, garage aperto e stampa 3D compaiono sulla schermata di blocco e nella Dynamic Island con il conto alla rovescia (⏱️ attività in corso). E i messaggi che mandano le tue automazioni (Telegram, app di Home Assistant, qualsiasi notify) possono arrivare anche lì, scegliendo quali, senza toccarle. Con l'app 0.15.0 o successiva le notifiche portano anche la foto della telecamera e i pulsanti: «Apri cancello» quando suonano al citofono, «Chiudi» quando il garage resta aperto. Con l'app 0.21.0 o successiva ogni avviso ha il suo livello: fumo, gas e acqua suonano anche con l'iPhone in silenzioso, il citofono passa la Concentrazione, gli aggiornamenti arrivano senza disturbare. Senza l'app non cambia niente.", "With the «Nduja Casa» iPhone app, home alerts (open doors, washing done, rain with windows open, low batteries, alarm…) reach the phone even when the app is closed. With app 0.13.0 or later the washer, the car charging, the garage left open and the 3D print also show up on the lock screen and in the Dynamic Island with a countdown (⏱️ live activities). And the messages your automations send (Telegram, Home Assistant app, any notify) can arrive there too, picking which ones, without touching them. With app 0.15.0 or later notifications also carry the camera photo and buttons: «Open gate» when someone rings the intercom, «Close» when the garage is left open. With app 0.21.0 or later every alert has its own level: smoke, gas and water sound even with the iPhone on silent, the intercom gets through Focus, updates arrive without disturbing. Without the app nothing changes."),
  quando: () => t("Appena apri l'app, il telefono si registra da solo: lo trovi nella pagina 🔔 Notifiche, con «Manda una prova», le ⏱️ attività in corso, 🖼️ «Foto e pulsanti» (scegli lì la telecamera del citofono), 🚨 «Livelli degli avvisi» e 📨 «Automazioni» per spostare i messaggi da Telegram a 'Nduja.", "As soon as you open the app the phone registers by itself: you'll find it on the 🔔 Notifications page, with «Send a test», the ⏱️ live activities, 🖼️ «Photos and buttons» (pick the intercom camera there), 🚨 «Alert levels» and 📨 «Messages from your automations»."),
  manca: () => true });
