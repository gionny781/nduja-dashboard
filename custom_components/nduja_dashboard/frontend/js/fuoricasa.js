/* 🏠 Casa vuota (0.8.31, #1 e #25): tre automazioni che la plancia scrive in Home Assistant e tiene allineate da sola.
   - 👣 «Sta arrivando» (LAYOUT.arrivi = { km: 5, firma, lingua }, per persona LAYOUT.people[pid].avvisaArrivo): quando una persona entra sotto i km
     scelti venendo da più lontano, una notifica ai telefoni delle ALTRE persone («Marco sta arrivando, a 3 km»). Una volta per rientro: scatta solo
     quando passa la soglia verso casa (dalla posizione di prima a quella di adesso), non quando esce di casa né mentre resta lì vicino.
     Gli stessi km decidono quando la scheda Persone scrive «↘ si avvicina» (people.js). Automazione «'Nduja · arrivi» (id nduja_arrivi).
   - 🚪 Resoconto quando uscite tutti (LAYOUT.uscita = { on, km: 1 (0 = basta «fuori casa»), tel: [notify], allarme, firma, lingua }): quando tutte le
     persone sono fuori (e oltre i km scelti) una notifica con allarme, luci accese, porte e finestre aperte, elettrodomestici in funzione e termostati;
     col tasto «🛡️ Inserisci» se l'allarme si inserisce senza codice. Automazione «'Nduja · uscita» (id nduja_uscita).
   - 🚨 Movimento con l'allarme «fuori casa» (LAYOUT.movimento = { on, sensori: [], cam: { sensore: camera | "no" }, allarme, pausa: 2, tel, firma, lingua }):
     un sensore scelto scatta con l'allarme inserito fuori casa (o, senza allarme, con tutti fuori): nduja_dashboard.foto_movimento (movimento.py) fa
     la foto con la telecamera della stessa stanza, la fa descrivere all'IA e la segna nei dati della casa (sezione «movimento»); arriva la notifica con
     foto, descrizione e i tasti «💾 Tieni» / «🗑️ Butta» (nduja_dashboard.scelta_movimento). In cima alla Home le foto non ancora guardate.
     Automazione «'Nduja · movimento» (id nduja_movimento).
   Le impostazioni: Sicurezza → ⚙️ (uscita e movimento), ✏️ di una persona (arrivi). Le automazioni si riscrivono quando cambiano le scelte o le
   entità che usano (luci, finestre…), si tolgono quando si spengono. Solo gli amministratori le scrivono. */
import { S, ACT, CHG, LAYOUT, HOME_EXTRA, VISTE, IT, t, esc, nm, attr, ents, idsDi, areaOf, AREAS, svc, svcResp, ws, api, cached, uncache, toast,
  openSheet, closeSheet, render, isAdmin, etichettaNduja, ESEMPIO, ago, card, openings, luciContate, ordina, fnum } from "./core.js";
import { cambia, scegli } from "./edit.js";
import { casa } from "./casa.js";
import { iaVista, nomeIA, quandoFoto } from "./camextra.js";
import { elettrodomestici, soglie } from "./avvisi.js";
import { funzione, rigaFunzione, IA_IMMAGINI } from "./integrazioni.js";
import { vicinoKm } from "./people.js";

const SEZ = "movimento", MOVIMENTO = ["motion", "occupancy", "presence"];
const conf = k => LAYOUT[k] || {};
const persone = () => ordina(ents("person"), "persone");

/* ================= telefoni ================= */
const slug = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const servizi = () => cached("services", 3600e3, () => ws({ type: "get_services" })) || null;
/** i telefoni con l'app di Home Assistant (notify.mobile_app_*) */
const telefoni = () => Object.keys(servizi()?.notify || {}).filter(k => k.startsWith("mobile_app_")).sort();
const nomeTel = k => "📱 " + k.replace(/^mobile_app_/, "").replace(/_/g, " ");
/** i telefoni di una persona: dai suoi device_tracker (nome dell'entità o del dispositivo, come li chiama l'app) */
function telefoniDi(pid) {
  const sv = new Set(telefoni()), out = [];
  for (const tr of attr(pid, "device_trackers") || []) {
    const n = tr.split(".")[1], s = [n, slug(attr(tr, "friendly_name"))].map(x => "mobile_app_" + x).find(x => sv.has(x));
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}
/** destinatari scelti, altrimenti i telefoni delle persone (altrimenti tutti i telefoni) */
function destinatari(c) {
  const T = telefoni();
  if (Array.isArray(c.tel)) return c.tel.filter(k => !servizi() || T.includes(k));
  const P = [...new Set(persone().flatMap(telefoniDi))];
  return P.length ? P : T;
}
const ck = (on, act, k, n) => `<button class="ck1 ${on ? "on" : ""}" data-act="${act}" data-k="${esc(k)}"><span class="bx"></span><span class="tx"><b>${n}</b></span></button>`;
const sw = (acceso, act, testo, sotto) => `<div class="li gr1sw"><div class="tx"><b>${testo}</b>${sotto ? `<span>${sotto}</span>` : ""}</div><button class="sw ${acceso ? "on" : ""}" data-act="${act}" aria-pressed="${acceso}" aria-label="${esc(testo)}"><i></i></button></div>`;
const aiuto = s => `<p class="small muted gr1n">${s}</p>`;
function sceltaTelefoni(c, act) {
  const T = telefoni(), D = destinatari(c);
  return `<div class="cks1">${T.map(k => ck(D.includes(k), act, k, esc(nomeTel(k)))).join("") || `<div class="small muted">${t("Nessun telefono: installa l'app Home Assistant sul telefono.", "No phone: install the Home Assistant app on the phone.")}</div>`}</div>
    ${Array.isArray(c.tel) ? "" : aiuto(t("Di partenza: i telefoni delle persone di casa.", "By default: the phones of the people at home."))}`;
}
const cambiaTel = (c, k) => { const L = new Set(destinatari(c)); L.has(k) ? L.delete(k) : L.add(k); return [...L].sort(); };

/* ================= allarme ================= */
const allarmi = () => ordina(ents("alarm_control_panel"), "allarmi");
const allarmeDi = c => c.allarme && S[c.allarme] ? c.allarme : allarmi()[0] || null;
/** l'allarme si inserisce «fuori casa» senza codice? (il tasto «Inserisci» della notifica non può chiederlo) */
const senzaCodice = a => !attr(a, "code_format") || attr(a, "code_arm_required") === false;
const armabile = a => !!a && (+attr(a, "supported_features") & 2) > 0 && senzaCodice(a);
/** …e «in casa» (0.8.45, #48: chi ha un cane in casa lo inserisce parziale) */
const armabileCasa = a => !!a && (+attr(a, "supported_features") & 1) > 0 && senzaCodice(a);
/** i tasti della notifica del resoconto (LAYOUT.uscita.tasti: "away" | "home"; senza scelta solo «fuori casa», come prima),
    solo quelli che l'allarme sa fare senza codice */
const tastiUscita = (c, a) => (Array.isArray(c.tasti) ? c.tasti : ["away"]).filter(k => k === "away" ? armabile(a) : k === "home" ? armabileCasa(a) : false);
function sceltaAllarme(c, act) {
  const A = allarmi(); if (A.length < 2) return "";
  const a = allarmeDi(c);
  return `<label class="fld1"><span>🛡️ ${t("Allarme", "Alarm")}</span><select data-chg="${act}">${A.map(id => `<option value="${id}" ${id === a ? "selected" : ""}>${esc(nm(id))}</option>`).join("")}</select></label>`;
}

/* ================= 👣 arrivi ================= */
const conGps = id => S[id] && attr(id, "latitude") != null && attr(id, "longitude") != null;
/** l'entità da cui si legge la posizione: il tracker scelto in ✏️ (se ha il GPS), altrimenti la persona */
const sorgente = pid => { const x = LAYOUT.people?.[pid]?.tracker; return x && conGps(x) ? x : pid; };
const avvisaArrivo = pid => LAYOUT.people?.[pid]?.avvisaArrivo === true;
/** a chi scrive quando pid sta arrivando: i telefoni delle altre persone */
const destArrivo = pid => [...new Set(persone().filter(p => p !== pid).flatMap(telefoniDi))].filter(k => !telefoniDi(pid).includes(k));
VISTE.arriviDest = pid => destArrivo(pid).map(nomeTel);   // per ✏️ della persona (people.js)
function autArrivi() {
  const P = persone().filter(avvisaArrivo).filter(p => destArrivo(p).length), km = vicinoKm();
  if (!P.length) return null;
  const MAP = Object.fromEntries(P.map(p => [p, destArrivo(p)])), NOMI = Object.fromEntries(P.map(p => [p, nm(p)]));
  return { id: "nduja_arrivi", alias: "'Nduja · " + t("arrivi", "arrivals"),
    description: t(`Creata da 'Nduja Dashboard (✏️ di una persona → 📱 Avvisa gli altri quando sta arrivando): quando una persona arriva sotto i ${fnum(km, km % 1 ? 1 : 0)} km da casa, venendo da più lontano, scrive ai telefoni degli altri. Si cambia dalla plancia.`,
      `Created by 'Nduja Dashboard (a person's ✏️ → 📱 Tell the others when they're coming): when a person gets within ${fnum(km, km % 1 ? 1 : 0)} km of home, coming from farther away, it messages the others' phones. Change it from the dashboard.`),
    triggers: P.map(p => ({ trigger: "state", entity_id: sorgente(p), id: p })),
    conditions: [{ condition: "template", value_template: `{{ trigger.from_state is not none and trigger.to_state is not none and trigger.to_state.state != 'home' and distance(trigger.to_state) is not none and distance(trigger.from_state) is not none and distance(trigger.to_state) < ${km} <= distance(trigger.from_state) }}` }],
    actions: [{ variables: { dest: `{{ ${JSON.stringify(MAP)}.get(trigger.id, []) }}`, nome: `{{ ${JSON.stringify(NOMI)}.get(trigger.id, '') }}`, km: "{{ distance(trigger.to_state) | round(1) }}" } },
      { repeat: { for_each: "{{ dest }}", sequence: [{ action: "notify.{{ repeat.item }}", data: { title: "🏠 " + t("Sta arrivando", "Coming home"),
        message: t("{{ nome }} sta arrivando, a {{ km }} km", "{{ nome }} is coming home, {{ km }} km away"), data: { tag: "nduja_arrivi_{{ trigger.id }}", group: "nduja_arrivi" } }, continue_on_error: true }] } }],
    mode: "queued", max: 10 };
}

/* ================= 🚪 uscita: resoconto quando uscite tutti ================= */
const kmUscita = c => { const v = +c.km; return c.km === 0 ? 0 : v > 0 && v <= 100 ? Math.round(v * 10) / 10 : 1; };
const termostati = () => ents("climate").slice(0, 4);
const elettroAcceso = () => elettrodomestici().filter(id => S[id]);
const nomeEl = id => nm(id).replace(/\s*(potenza|power|consumo)\s*/ig, " ").trim() || nm(id);
/** l'elenco dei pezzi del resoconto: [icona, testo] adesso (per l'anteprima nella plancia) */
function resocontoOra(c) {
  const a = allarmeDi(c), R = [], nomi = L => L.slice(0, 6).map(nm).join(", ") + (L.length > 6 ? "…" : "");
  if (a) R.push(["🛡️", S[a].state === "disarmed" ? t("Allarme NON inserito", "Alarm NOT armed") : String(S[a].state).startsWith("armed") ? t("Allarme inserito", "Alarm armed") : t("Allarme: ", "Alarm: ") + S[a].state]);
  const L = luciContate().filter(id => S[id].state === "on");
  R.push(["💡", L.length ? t(`Luci accese (${L.length}): `, `Lights on (${L.length}): `) + nomi(L) : t("Luci tutte spente", "All lights off")]);
  const O = openings().filter(id => S[id].state === "on");
  R.push(["🪟", O.length ? t(`Aperte (${O.length}): `, `Open (${O.length}): `) + nomi(O) : t("Porte e finestre chiuse", "Doors and windows closed")]);
  const E = elettroAcceso(), EO = E.filter(id => (+S[id].state || 0) > soglie(id).on);
  if (E.length) R.push(["🧺", EO.length ? t("In funzione: ", "Running: ") + EO.map(nomeEl).join(", ") : t("Elettrodomestici fermi", "Appliances idle")]);
  for (const id of termostati()) { const s = S[id].state, tt = attr(id, "temperature");
    R.push(["🌡️", nm(id) + ": " + (MODI()[s] || s) + (s !== "off" && tt != null ? " " + t("a", "at") + " " + fnum(tt, tt % 1 ? 1 : 0) + "°" : "")]); }
  return R;
}
const MODI = () => ({ off: t("spento", "off"), heat: t("riscalda", "heating"), cool: t("raffresca", "cooling"), auto: "auto", heat_cool: "auto", dry: t("deumidifica", "drying"), fan_only: t("ventila", "fan") });
/** «tutti fuori» come template di Home Assistant (km = 0: basta che nessuno sia a casa) */
function tuttiFuori(km) {
  const P = persone();
  if (!km) return `{{ ${JSON.stringify(P)} | select('is_state', 'home') | list | count == 0 }}`;
  const X = P.map(p => [p, sorgente(p)]);
  return `{% set ns = namespace(n=0) %}{% for p, s in ${JSON.stringify(X)} %}{% set d = distance(s) if state_attr(s, 'latitude') is not none else none %}{% if is_state(p, 'home') or (d is not none and d < ${km}) %}{% set ns.n = ns.n + 1 %}{% endif %}{% endfor %}{{ ns.n == 0 }}`;
}
function messaggioUscita(c) {
  const a = allarmeDi(c), L = luciContate(), O = openings(), E = elettroAcceso(), C = termostati();
  const N = Object.fromEntries([...L, ...O, ...C].map(id => [id, nm(id)]).concat(E.map(id => [id, nomeEl(id)])));
  const lista = (v, ids, cond) => `{% set ${v} = namespace(l=[]) %}{% for id in ${JSON.stringify(ids)} %}{% if ${cond} %}{% set ${v}.l = ${v}.l + [N[id]] %}{% endif %}{% endfor %}`;
  const righe = [];
  if (a) righe.push(`{% if is_state('${a}', 'disarmed') %}🛡️ ${t("Allarme NON inserito", "Alarm NOT armed")}{% elif states('${a}').startswith('armed') %}🛡️ ${t("Allarme inserito", "Alarm armed")}{% else %}🛡️ ${t("Allarme", "Alarm")}: {{ states('${a}') }}{% endif %}`);
  const elenco = (v, pieno, vuoto) => `{% if ${v}.l %}${pieno} ({{ ${v}.l | count }}): {{ ${v}.l[:6] | join(', ') }}{% if ${v}.l | count > 6 %}…{% endif %}{% else %}${vuoto}{% endif %}`;
  righe.push(lista("lu", L, "is_state(id, 'on')") + elenco("lu", "💡 " + t("Luci accese", "Lights on"), "💡 " + t("Luci tutte spente", "All lights off")));
  righe.push(lista("ap", O, "is_state(id, 'on')") + elenco("ap", "🪟 " + t("Aperte", "Open"), "🪟 " + t("Porte e finestre chiuse", "Doors and windows closed")));
  if (E.length) { const SO = Object.fromEntries(E.map(id => [id, soglie(id).on]));
    righe.push(lista("el", E, `states(id) | float(0) > ${JSON.stringify(SO)}[id]`) + `{% if el.l %}🧺 ${t("In funzione", "Running")}: {{ el.l | join(', ') }}{% else %}🧺 ${t("Elettrodomestici fermi", "Appliances idle")}{% endif %}`); }
  /* termostati: una riga ciascuno, solo quelli raggiungibili */
  const termo = C.length ? `{% for c in ${JSON.stringify(C)} if states(c) not in ['unknown', 'unavailable'] %}\n🌡️ {{ N[c] }}: {{ ${JSON.stringify(MODI())}.get(states(c), states(c)) }}{% if not is_state(c, 'off') and state_attr(c, 'temperature') is not none %} ${t("a", "at")} {{ state_attr(c, 'temperature') }}°{% endif %}{% endfor %}` : "";
  return `{% set N = ${JSON.stringify(N)} %}` + righe.join("\n") + termo;
}
function autUscita() {
  const c = conf("uscita"); if (c.on !== true || !persone().length) return null;
  const km = kmUscita(c), a = allarmeDi(c), K = tastiUscita(c, a), arma = K.length > 0, T = destinatari(c);
  if (!T.length) return null;
  const TASTO = { away: ["NDUJA_USCITA_ARMA", "arma", "alarm_arm_away", K.length > 1 ? "🛡️ " + t("Fuori casa", "Away") : "🛡️ " + t("Inserisci l'allarme", "Arm the alarm")],
    home: ["NDUJA_USCITA_ARMA_CASA", "arma_casa", "alarm_arm_home", "🏠 " + t("In casa", "Home")] };
  const notifica = conTasto => ({ repeat: { for_each: T, sequence: [{ action: "notify.{{ repeat.item }}", data: { title: "🚪 " + t("Siete usciti tutti", "Everyone has left"), message: "{{ testo }}",
    data: { tag: "nduja_uscita", group: "nduja_uscita", ...(conTasto ? { actions: K.map(k => ({ action: TASTO[k][0], title: TASTO[k][3] })) } : {}) } }, continue_on_error: true }] } });
  return { id: "nduja_uscita", alias: "'Nduja · " + t("uscita", "leaving"),
    description: t(`Creata da 'Nduja Dashboard (Sicurezza → ⚙️ → 🚪 Resoconto quando uscite tutti): quando tutti sono fuori${km ? ` e a più di ${fnum(km, km % 1 ? 1 : 0)} km` : ""} manda il resoconto della casa. Si cambia dalla plancia.`,
      `Created by 'Nduja Dashboard (Security → ⚙️ → 🚪 Report when everyone leaves): when everyone is out${km ? ` and more than ${fnum(km, km % 1 ? 1 : 0)} km away` : ""} it sends the home report. Change it from the dashboard.`),
    triggers: [{ trigger: "template", value_template: tuttiFuori(km), for: { minutes: 1 }, id: "fuori" },
      ...K.map(k => ({ trigger: "event", event_type: "mobile_app_notification_action", event_data: { action: TASTO[k][0] }, id: TASTO[k][1] }))],
    conditions: [],
    actions: [{ choose: [
      { conditions: [{ condition: "trigger", id: "fuori" }], sequence: [{ variables: { testo: messaggioUscita(c) } },
        arma ? { if: [{ condition: "state", entity_id: a, state: "disarmed" }], then: [notifica(true)], else: [notifica(false)] } : notifica(false)] },
      ...K.map(k => ({ conditions: [{ condition: "trigger", id: TASTO[k][1] }, { condition: "state", entity_id: a, state: "disarmed" }],
        sequence: [{ action: "alarm_control_panel." + TASTO[k][2], target: { entity_id: a } }] }))] }],
    mode: "queued", max: 5 };
}

/* ================= 🚨 movimento con l'allarme fuori casa ================= */
const sensoriMov = () => ents("binary_sensor", id => MOVIMENTO.includes(attr(id, "device_class"))).sort((x, y) => nm(x).localeCompare(nm(y)));
const sceltiMov = c => (c.sensori || []).filter(id => S[id]);
const NO_CAM = /map|mappa|radar|_sub\b|sub_?stream|_sd\b|snapshot|istantan/i;
/** la telecamera proposta per un sensore: quella della stessa stanza (il flusso principale) */
export function camAuto(s) { const a = areaOf(s); if (!a) return null; return idsDi("camera").filter(id => S[id] && S[id].state !== "unavailable" && !NO_CAM.test(id) && areaOf(id) === a)[0] || null; }
const camDi = (c, s) => { const x = c.cam?.[s]; return x === "no" ? null : x && S[x] ? x : camAuto(s); };
const pausaMin = c => { const v = Math.round(+c.pausa); return c.pausa === 0 ? 0 : v >= 1 && v <= 60 ? v : 2; };
/* 🛡️ quali allarmi e in che modo (0.8.45, #48: le Arlo attive, da sole o insieme all'allarme di casa).
   LAYOUT.movimento.allarmi = [id…] (senza scelta: l'allarme di prima), .modi = { id: [stati] } (senza scelta: fuori casa o vacanza),
   .tutti = true se devono essere inseriti tutti insieme (senza: basta uno). Senza scelte la condizione è identica a prima. */
const MODI_ALL = () => [["away", ["armed_away", "armed_vacation"], 2 | 32, "🚶 " + t("Fuori casa", "Away")], ["home", ["armed_home"], 1, "🏠 " + t("In casa", "Home")],
  ["night", ["armed_night"], 4, "🌙 " + t("Notte", "Night")], ["custom", ["armed_custom_bypass"], 16, "⚙️ " + t("Personalizzato", "Custom")]];
const ORDINE = ["armed_away", "armed_vacation", "armed_home", "armed_night", "armed_custom_bypass"];
const MODI_DEF = ["armed_away", "armed_vacation"];
const allarmiMov = c => Array.isArray(c.allarmi) ? c.allarmi.filter(id => S[id]) : [allarmeDi(c)].filter(Boolean);
const modiDi = (c, a) => { const L = c.modi?.[a]; return Array.isArray(L) && L.length ? ORDINE.filter(x => L.includes(x)) : MODI_DEF; };
/** i modi che quel pannello sa fare (senza supported_features: fuori casa e in casa) */
const modiPossibili = a => { const f = attr(a, "supported_features"); return MODI_ALL().filter(([, , b]) => f == null ? b & 3 : (+f & b) > 0); };
const nomeModi = (c, a) => MODI_ALL().filter(([, L]) => L.some(x => modiDi(c, a).includes(x))).map(m => m[3].replace(/^\S+ /, "").toLowerCase()).join(" " + t("o", "or") + " ");
/** la condizione «casa vuota»: gli allarmi scelti nei modi scelti, oppure tutti fuori se non c'è allarme */
function vuota(c) {
  const A = allarmiMov(c);
  if (!A.length) return { condition: "template", value_template: tuttiFuori(0) };
  const C = A.map(a => ({ condition: "state", entity_id: a, state: modiDi(c, a) }));
  return C.length === 1 ? C[0] : { condition: c.tutti ? "and" : "or", conditions: C };
}
function sceltaAllarmiMov(c) {
  const A = allarmi(), sc = allarmiMov(c);
  if (!A.length) return "";
  const riga = a => { const on = sc.includes(a), M = modiDi(c, a);
    return `<div class="fc1s ${on ? "on" : ""}" style="flex-wrap:wrap">${ck(on, "fcMAx", a, esc(nm(a)))}
      ${on ? `<div class="row" style="gap:6px;flex-wrap:wrap;flex-basis:100%;margin:2px 0 4px">${modiPossibili(a).map(([k, L, , n]) => `<button class="chip1 ${L.some(x => M.includes(x)) ? "on" : ""}" data-act="fcMMo" data-k="${esc(a)}" data-v="${k}">${n}</button>`).join("")}</div>` : ""}</div>`; };
  return `<div class="fc1sl">${A.map(riga).join("")}</div>
    ${sc.length > 1 ? `<div class="seg" role="group" style="margin-top:8px"><button class="${c.tutti ? "" : "act"}" data-act="fcMTutti" data-v="">${t("Basta uno", "Any one")}</button><button class="${c.tutti ? "act" : ""}" data-act="fcMTutti" data-v="1">${t("Tutti insieme", "All together")}</button></div>` : ""}
    ${aiuto(sc.length ? sc.length === 1 ? t(`Solo con «${esc(nm(sc[0]))}» inserito ${nomeModi(c, sc[0])}.`, `Only with «${esc(nm(sc[0]))}» armed ${nomeModi(c, sc[0])}.`)
      : (c.tutti ? t("Solo quando sono inseriti tutti, ognuno nei modi scelti.", "Only when all are armed, each in the chosen modes.") : t("Quando almeno uno è inserito nei modi scelti.", "When at least one is armed in the chosen modes.")) + " " + t("Anche le telecamere con la loro base (per esempio le Arlo: «fuori casa», «in casa», standby = disinserito).", "Cameras with their own base count too (for example Arlo: «away», «home», standby = disarmed).")
      : t("Nessun allarme scelto: vale quando siete tutti fuori casa.", "No alarm chosen: it works when everyone is away."))}`;
}
const haServizio = sv => !!sv?.nduja_dashboard?.foto_movimento;
function autMovimento(sv) {
  const c = conf("movimento"), L = sceltiMov(c); if (c.on !== true || !L.length || !haServizio(sv)) return null;
  const T = destinatari(c), CAMS = Object.fromEntries(L.map(s => [s, camDi(c, s) || ""])), NOMI = Object.fromEntries(L.map(s => [s, nm(s)]));
  const DOVE = Object.fromEntries(L.map(s => [s, AREAS[areaOf(s)]?.name || nm(s)]));
  const titolo = `🚨 {{ ${JSON.stringify(NOMI)}.get(trigger.entity_id, trigger.entity_id) }}`;
  const testo = `{{ r.descrizione if r.descrizione else '${t("Movimento con la casa vuota", "Motion in the empty home")}: ' ~ ${JSON.stringify(DOVE)}.get(trigger.entity_id, '') }}`;
  const manda = extra => ({ repeat: { for_each: T, sequence: [{ action: "notify.{{ repeat.item }}", data: { title: titolo, message: testo,
    data: { group: "nduja_movimento", tag: "nduja_mov_{{ r.id }}", ttl: 0, priority: "high", ...extra } }, continue_on_error: true }] } });
  return { id: "nduja_movimento", alias: "'Nduja · " + t("movimento", "motion"),
    description: t("Creata da 'Nduja Dashboard (Sicurezza → ⚙️ → 🚨 Movimento con l'allarme inserito): con la casa vuota, quando scatta un sensore scelto fa la foto, la fa descrivere alla tua IA e la manda ai telefoni, con «Tieni» e «Butta». Si cambia dalla plancia.",
      "Created by 'Nduja Dashboard (Security → ⚙️ → 🚨 Motion while armed): with the home empty, when a chosen sensor triggers it takes a photo, has your AI describe it and sends it to the phones, with «Keep» and «Discard». Change it from the dashboard."),
    triggers: [{ trigger: "state", entity_id: L, from: "off", to: "on", id: "movimento" },
      { trigger: "event", event_type: "mobile_app_notification_action", id: "scelta" }],
    conditions: [],
    actions: [{ choose: [
      { conditions: [{ condition: "trigger", id: "movimento" }, vuota(c)], sequence: [
        { action: "nduja_dashboard.foto_movimento", data: { sensore: "{{ trigger.entity_id }}", camera: `{{ ${JSON.stringify(CAMS)}.get(trigger.entity_id, '') }}` }, response_variable: "r", continue_on_error: true },
        { condition: "template", value_template: "{{ r is defined and r is mapping and not r.presto | default(false) }}" },
        ...(T.length ? [{ choose: [
          { conditions: [{ condition: "template", value_template: "{{ r.foto | default(false) }}" }], sequence: [manda({ image: "{{ r.immagine }}",
            actions: [{ action: "NDUJA_MOV_TIENI_{{ r.id }}", title: "💾 " + t("Tieni", "Keep") }, { action: "NDUJA_MOV_BUTTA_{{ r.id }}", title: "🗑️ " + t("Butta", "Discard"), destructive: true }] })] },
          { conditions: [{ condition: "template", value_template: "{{ r.immagine | default('') != '' }}" }], sequence: [manda({ image: "{{ r.immagine }}" })] }],
          default: [manda({})] }] : [])] },
      { conditions: [{ condition: "trigger", id: "scelta" }, { condition: "template", value_template: "{{ (trigger.event.data.action | default('')) is string and (trigger.event.data.action | default('')).startswith(('NDUJA_MOV_TIENI_', 'NDUJA_MOV_BUTTA_')) }}" }],
        sequence: [{ action: "nduja_dashboard.scelta_movimento", data: { id: "{{ trigger.event.data.action[16:] }}", azione: "{{ 'tieni' if trigger.event.data.action.startswith('NDUJA_MOV_TIENI_') else 'butta' }}" }, continue_on_error: true }] }] }],
    mode: "queued", max: 10 };
}

/* ================= scrivere le automazioni ================= */
const AUT = [
  { k: "arrivi", id: "nduja_arrivi", fa: autArrivi },
  { k: "uscita", id: "nduja_uscita", fa: autUscita },
  { k: "movimento", id: "nduja_movimento", fa: autMovimento },
];
const autId = id => idsDi("automation").find(e => attr(e, "id") === id) || null;
const firma = cfg => { let h = 7; for (const ch of JSON.stringify([cfg.alias, cfg.description, cfg.triggers, cfg.conditions, cfg.actions])) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
let scrivendo = false, provato = 0, ancora = false;
/** scrive, aggiorna o toglie le tre automazioni (solo amministratori; al massimo una volta al minuto se non forza) */
export async function allinea(forza = false) {
  if (scrivendo && forza) ancora = true;
  if (!isAdmin() || scrivendo || ESEMPIO && !forza) return;
  if (!forza && Date.now() - provato < 60e3) return;
  provato = Date.now(); scrivendo = true;
  try { await allinea0(forza); } catch (e) { console.warn("nduja casa vuota", e); } finally { scrivendo = false; if (ancora) { ancora = false; allinea(true); } }
}
async function allinea0(forza) {
  const sv = (forza ? null : servizi()) || await ws({ type: "get_services" }).catch(() => null);
  if (!sv) return;
  const cambi = {};
  for (const A of AUT) {
    const c = conf(A.k), cfg = A.fa(sv), esiste = !!autId(A.id) || !!c.firma;
    if (!cfg) {
      /* movimento acceso ma Home Assistant non ancora riavviato (manca il servizio): resta com'era */
      if (!esiste || (A.k === "movimento" && c.on === true && !haServizio(sv))) continue;
      await api("DELETE", "/api/config/automation/config/" + A.id).catch(() => {});
      cambi[A.k] = { firma: null };
      continue;
    }
    if (!forza && c.lingua && c.lingua !== (IT ? "it" : "en")) continue;   // l'ha scritta un amministratore in un'altra lingua
    const f = firma(cfg);
    if (f === c.firma && autId(A.id)) continue;
    try {
      await api("POST", "/api/config/automation/config/" + A.id, cfg);
      if (!autId(A.id)) etichettaNduja(() => autId(A.id));
      cambi[A.k] = { firma: f, lingua: IT ? "it" : "en" };
    } catch (e) { console.warn("nduja automazione", A.id, e); if (forza) toast(t("Automazione non salvata: ", "Automation not saved: ") + (e.message || e), true); }
  }
  if (Object.keys(cambi).length) await cambia(l => { for (const [k, x] of Object.entries(cambi)) {
    const c = l[k] = JSON.parse(JSON.stringify(l[k] || {}));
    if (x.firma) { c.firma = x.firma; c.lingua = x.lingua; } else { delete c.firma; delete c.lingua; }
    if (!Object.keys(c).length) delete l[k]; } });
}
/** cambia una scelta (LAYOUT[k]) e riscrive le automazioni */
const scelta = (k, fn, msg) => cambia(l => { const c = l[k] = JSON.parse(JSON.stringify(l[k] || {})); fn(c); for (const x of Object.keys(c)) if (c[x] === undefined) delete c[x]; if (!Object.keys(c).length) delete l[k]; }, msg).then(() => allinea(true));
export const sceltaArrivi = (fn, msg) => scelta("arrivi", fn, msg);

/* ================= come averla («✨ Cosa puoi aggiungere», integrazioni.js) ================= */
funzione("movimentoIA", { pagina: "sicurezza", paginaNome: () => t("Sicurezza · 🚨 movimento", "Security · 🚨 motion"), icona: "🚨", ord: 50.3, integ: IA_IMMAGINI,
  titolo: () => t("Foto descritte quando c'è movimento in casa vuota", "Described photos when there's motion in the empty home"),
  cosa: () => t("Con l'allarme inserito fuori casa, quando un sensore di movimento scatta la telecamera fa una foto, la tua IA la descrive e ti arriva sul telefono.", "With the alarm armed away, when a motion sensor triggers the camera takes a photo, your AI describes it and it reaches your phone."),
  testo: () => t("🚨 Per la descrizione delle foto di movimento serve un'IA che accetta immagini: senza, la foto arriva lo stesso, senza descrizione.", "🚨 To describe the motion photos you need an AI that accepts images: without it the photo still arrives, without a description."),
  passi: () => [t("Poi in Sicurezza → ⚙️ → «🚨 Movimento con l'allarme inserito». Per le notifiche con i tasti serve l'app Home Assistant sul telefono; per l'allarme un pannello d'allarme (per esempio «Allarme manuale», ufficiale, o Alarmo da HACS). Senza allarme vale «tutti fuori casa».", "Then in Security → ⚙️ → «🚨 Motion while armed». Notifications with buttons need the Home Assistant app on the phone; the alarm needs an alarm panel (for example «Manual alarm», official, or Alarmo from HACS). Without an alarm, «everyone away» counts.")],
  manca: () => sensoriMov().length > 0 && !iaVista() });
funzione("casaVuotaAllarme", { pagina: "sicurezza", paginaNome: () => t("Sicurezza · 🚨 movimento", "Security · 🚨 motion"), icona: "🛡️", ord: 50.5, integ: ["manual", "alarmo"],
  titolo: () => t("Un allarme per le foto di movimento", "An alarm for the motion photos"),
  cosa: () => t("Con un allarme le foto del movimento arrivano solo quando lo inserisci «fuori casa»; senza, quando siete tutti fuori.", "With an alarm the motion photos arrive only when you arm it «away»; without one, when everyone is out."),
  testo: () => t("🛡️ Nessun allarme in Home Assistant: le foto di movimento valgono quando siete tutti fuori casa. Con un allarme valgono quando lo inserisci «fuori casa».", "🛡️ No alarm in Home Assistant: motion photos apply when everyone is away. With an alarm they apply when you arm it «away»."),
  manca: () => sensoriMov().length > 0 && !idsDi("alarm_control_panel").length });
funzione("casaVuotaApp", { pagina: "sicurezza", paginaNome: () => t("Sicurezza · 🏠 casa vuota", "Security · 🏠 empty home"), icona: "📱", ord: 50.4, integ: ["mobile_app"],
  titolo: () => t("Notifiche quando uscite e quando arrivate", "Notifications when you leave and come home"),
  cosa: () => t("Il resoconto della casa quando uscite tutti, «sta arrivando» per gli altri e le foto di movimento: arrivano sul telefono con l'app di Home Assistant.", "The home report when everyone leaves, «coming home» for the others and motion photos: they reach the phone with the Home Assistant app."),
  testo: () => t("📱 Per le notifiche sul telefono serve l'app Home Assistant (Companion).", "📱 Phone notifications need the Home Assistant app (Companion)."),
  manca: () => persone().length > 0 && servizi() != null && !telefoni().length });

/* ================= foto di movimento: dati della casa (sezione «movimento») ================= */
const voci = () => { const c = casa(SEZ); return c?.stato === "ok" && Array.isArray(c.dati?.foto) ? c.dati.foto.filter(v => v && v.id) : []; };
const nonViste = () => voci().filter(v => !v.vista);
const FOTO = {};   // id -> { chiave, src }
async function blob(u) { try { const r = await fetch(u, { cache: "no-store" }); return r.ok ? URL.createObjectURL(await r.blob()) : null; } catch { return null; } }
function immagine(v) {
  if (!v.media) return null;
  const chiave = v.media, f = FOTO[v.id];
  if (f?.chiave === chiave) return f.src;
  if (f?.src?.startsWith?.("blob:")) URL.revokeObjectURL(f.src);
  FOTO[v.id] = { chiave, src: null };
  ws({ type: "media_source/resolve_media", media_content_id: v.media }).then(r => r?.url ? blob(r.url) : null)
    .then(u => { if (FOTO[v.id]?.chiave === chiave) { FOTO[v.id].src = u || "x"; render(); } else if (u) URL.revokeObjectURL(u); })
    .catch(() => { if (FOTO[v.id]?.chiave === chiave) { FOTO[v.id].src = "x"; render(); } });
  return null;
}
const LAVORA = {};
async function azione(id, cosa) {
  if (LAVORA[id]) return;
  LAVORA[id] = cosa; render();
  try {
    await svcResp("nduja_dashboard", "scelta_movimento", id ? { id, azione: cosa } : { azione: cosa });
    toast(cosa === "tieni" ? "💾 " + t("Tenuta: Media › nduja › telecamere", "Kept: Media › nduja › telecamere") : cosa === "butta" ? "🗑️ " + t("Buttata", "Discarded") : "👁 " + t("Segnate come viste", "Marked as seen"));
  } catch (e) { toast(t("Non riuscito: ", "Failed: ") + (/unknown|not found|non trovat/i.test(e?.message || e?.code || "") && !id ? t("riavvia Home Assistant", "restart Home Assistant") : e?.message || e?.code || ""), true); }
  delete LAVORA[id]; render();
}
function foto(v, grande = false) {
  const src = immagine(v), s = S[v.sensore] ? nm(v.sensore) : v.sensore, dove = AREAS[areaOf(v.sensore)]?.name, q = v.quando ? quandoFoto(new Date(v.quando).getTime()) : "";
  const img = src && src !== "x" ? `<img src="${esc(src)}" alt="${esc(t("Foto del movimento", "Motion photo"))}" loading="lazy">` : v.media && !src ? `<span class="fc1fx" aria-hidden="true">⏳</span>`
    : v.media ? `<span class="fc1fx" aria-hidden="true">🖼️</span>` : `<span class="fc1fx txt" aria-hidden="true">🏃</span>`;
  const l = LAVORA[v.id];
  return `<figure class="fc1f ${v.vista ? "vista" : ""} ${grande ? "gr" : ""}">${img}
    <figcaption><b>🚨 ${esc(s)}</b><span>${esc([dove && dove !== s ? dove : "", q, v.quando ? ago(v.quando) : ""].filter(Boolean).join(" · "))}${v.dove === "tenute" ? " · 💾 " + t("tenuta", "kept") : ""}</span>
      ${v.descrizione ? `<p>✨ ${esc(v.descrizione)}</p>` : v.errore ? `<p class="ko">⚠️ ${esc(v.errore)}</p>` : !v.media ? `<p>${t("Senza telecamera in questa stanza: solo l'avviso.", "No camera in this room: only the alert.")}</p>` : ""}</figcaption>
    <div class="fc1k">${v.media && v.dove !== "tenute" ? `<button class="btn sm" data-act="fcTieni" data-id="${esc(v.id)}" ${l ? "disabled" : ""}>💾 ${t("Tieni", "Keep")}</button>` : ""}
      ${v.dove !== "tenute" || isAdmin() ? `<button class="btn sm bad" data-act="fcButta" data-id="${esc(v.id)}" ${l ? "disabled" : ""}>🗑️ ${t("Butta", "Discard")}</button>` : ""}
      ${!v.vista ? `<button class="btn sm" data-act="fcVista" data-id="${esc(v.id)}" ${l ? "disabled" : ""}>👁 ${t("Vista", "Seen")}</button>` : ""}</div></figure>`;
}
/** in cima alla Home: le foto non ancora guardate */
function homeCard() {
  const N = nonViste(); if (!N.length) return "";
  return card(`🚨 ${t("Movimento con la casa vuota", "Motion in the empty home")} <span class="tag bad">${N.length}</span>`,
    `<div class="fc1g">${N.slice(0, 4).map(v => foto(v)).join("")}</div>
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">${N.length > 4 ? `<button class="btn sm" data-act="fcTutte">${t(`Tutte (${N.length})`, `All (${N.length})`)}</button>` : `<button class="btn sm" data-act="fcTutte">🗂 ${t("Elenco", "List")}</button>`}
      <button class="btn sm" data-act="fcViste">👁 ${t("Segna tutte come viste", "Mark all as seen")}</button></div>`, { cls: "span3 fc1c" });
}
HOME_EXTRA.movimento = { title: () => t("Movimento con la casa vuota", "Motion in the empty home"), cima: true, render: homeCard,
  show: () => { allinea(); return nonViste().length > 0; } };
function foglioFoto() {
  const V = voci();
  return `<div class="sh-head"><div><h3>🚨 ${t("Foto di movimento", "Motion photos")}</h3><div class="small muted">${t("Le ultime 30: quelle non scelte si cancellano da sole quando ne arrivano di nuove.", "The latest 30: the ones not chosen are deleted by themselves as new ones arrive.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${V.length ? `<div class="fc1g fc1gs">${V.map(v => foto(v, true)).join("")}</div>` : `<div class="small muted">${t("Nessuna foto per ora.", "No photos yet.")}</div>`}
    ${isAdmin() ? `<div class="row" style="gap:8px;margin-top:12px"><button class="btn sm" data-act="fcMov">⚙️ ${t("Impostazioni", "Settings")}</button></div>` : ""}`;
}

/* ================= impostazioni ================= */
/** le due voci nel ⚙️ della Sicurezza (pages/sicurezza.js) */
export function vociSicurezza() {
  if (!isAdmin()) return "";
  const u = conf("uscita"), m = conf("movimento");
  return `<div class="fl1">🏠 ${t("Quando la casa è vuota", "When the home is empty")}</div>
    <button class="li" data-act="fcUscita" style="width:100%;text-align:left"><span class="ic">${u.on ? "✅" : "🚪"}</span><div class="tx"><b>${t("Resoconto quando uscite tutti", "Report when everyone leaves")}</b><span>${u.on ? t("Acceso", "On") + " · " + (kmUscita(u) ? t(`oltre ${fnum(kmUscita(u), kmUscita(u) % 1 ? 1 : 0)} km`, `beyond ${fnum(kmUscita(u), kmUscita(u) % 1 ? 1 : 0)} km`) : t("tutti fuori casa", "everyone away")) : t("Allarme, luci, finestre ed elettrodomestici sul telefono quando l'ultimo esce.", "Alarm, lights, windows and appliances on the phone when the last one leaves.")}</span></div><span class="st">›</span></button>
    <button class="li" data-act="fcMov" style="width:100%;text-align:left;margin-top:8px"><span class="ic">${m.on ? "✅" : "🚨"}</span><div class="tx"><b>${t("Movimento con l'allarme inserito", "Motion while armed away")}</b><span>${m.on ? t("Acceso", "On") + " · " + t(`${sceltiMov(m).length} sensori`, `${sceltiMov(m).length} sensors`) : t("Foto della telecamera, descritta dall'IA, con «Tieni» e «Butta».", "Camera photo, described by the AI, with «Keep» and «Discard».")}</span></div><span class="st">›</span></button>`;
}
/** la riga in cima alla scheda Movimento della Sicurezza */
export function rigaMovimento() {
  const m = conf("movimento"), N = nonViste(), V = voci();
  if (!m.on && !V.length) return isAdmin() ? `<button class="fc1r" data-act="fcMov"><span class="tx">🚨 ${t("Foto quando c'è movimento con l'allarme inserito", "Photos on motion while armed away")}</span><span class="st">›</span></button>` : "";
  return `<button class="fc1r ${N.length ? "k-bad" : m.on ? "k-ok" : ""}" data-act="${V.length ? "fcTutte" : "fcMov"}"><span class="tx">🚨 ${m.on ? t("Foto con l'allarme inserito: accese", "Photos while armed: on") : t("Foto con l'allarme inserito: spente", "Photos while armed: off")}${N.length ? " · " + t(`${N.length} da guardare`, `${N.length} to look at`) : V.length ? " · " + t(`${V.length} foto`, `${V.length} photos`) : ""}</span><span class="st">›</span></button>`;
}
const torna = () => `<button class="btn sm" data-act="siCfg" style="margin-bottom:10px">‹ ${t("Sicurezza", "Security")}</button>`;
function avvisoServizio(sv) {
  return sv && !haServizio(sv) ? `<div class="gr1err">⚠️ ${t("Riavvia Home Assistant: l'aggiornamento ha aggiunto il servizio delle foto di movimento. Dopo il riavvio la plancia crea l'automazione da sola.", "Restart Home Assistant: the update added the motion photo service. After the restart the dashboard creates the automation by itself.")}</div>` : "";
}
function foglioUscita() {
  const c = conf("uscita"), km = kmUscita(c), a = allarmeDi(c), P = persone(), R = resocontoOra(c);
  const opz = [[0, t("Basta che siano fuori casa", "Just away from home")], [0.5, "500 m"], [1, "1 km · " + t("predefinito", "default")], [2, "2 km"], [5, "5 km"], [10, "10 km"], [20, "20 km"]];
  if (!opz.some(([v]) => v === km)) opz.push([km, fnum(km, km % 1 ? 1 : 0) + " km"]);
  return `<div class="sh-head"><div><h3>🚪 ${t("Resoconto quando uscite tutti", "Report when everyone leaves")}</h3><div class="small muted">${t("Vale per tutta la casa", "Applies to the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${torna()}
    <p class="small muted" style="margin:0 0 10px">${t("Quando l'ultimo esce arriva sul telefono com'è rimasta la casa: così ti accorgi subito della luce accesa o della finestra aperta.", "When the last one leaves, the phone tells you how the home was left: so you notice the light on or the open window right away.")}</p>
    ${!P.length ? `<div class="gr1err">👥 ${t("Servono le persone di Home Assistant (Impostazioni → Persone) con il telefono collegato.", "You need Home Assistant people (Settings → People) with their phone linked.")}</div>` : ""}
    ${rigaFunzione("casaVuotaApp")}
    ${sw(c.on === true, "fcUOn", t("Manda il resoconto", "Send the report"), c.on ? t("Acceso: la plancia ha creato l'automazione «'Nduja · uscita» in Home Assistant.", "On: the dashboard created the «'Nduja · leaving» automation in Home Assistant.") : t("Spento: nessuna notifica e nessuna automazione.", "Off: no notification and no automation."))}
    <div class="fl1">📏 ${t("Quando siete usciti", "When you've left")}</div>
    <label class="fld1"><span>${t("Tutti più lontani di", "Everyone farther than")}</span><select data-chg="fcUKm">${opz.map(([v, n]) => `<option value="${v}" ${v === km ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
    ${aiuto(t(`Conta ${P.length} ${P.length === 1 ? "persona" : "persone"} (${esc(P.map(nm).join(", "))}). Con una distanza serve il GPS del telefono; chi ha solo il Wi-Fi vale «fuori» appena esce. Arriva una volta, 1 minuto dopo che l'ultimo è uscito.`, `It counts ${P.length} ${P.length === 1 ? "person" : "people"} (${esc(P.map(nm).join(", "))}). A distance needs the phone's GPS; who only has Wi-Fi counts as «away» as soon as they leave. It arrives once, 1 minute after the last one left.`))}
    ${sceltaAllarme(c, "fcUAl")}
    <div class="fl1">📱 ${t("A chi", "To")}</div>${sceltaTelefoni(c, "fcUTel")}
    <div class="fl1">👁 ${t("Anteprima, con la casa com'è adesso", "Preview, with the home as it is now")}</div>
    <div class="fc1n"><b>🚪 ${t("Siete usciti tutti", "Everyone has left")}</b>${R.map(([i, x]) => `<span>${i} ${esc(x)}</span>`).join("")}
      ${a ? tastiUscita(c, a).map(k => `<em>${k === "away" ? tastiUscita(c, a).length > 1 ? "🛡️ " + t("Fuori casa", "Away") : "🛡️ " + t("Inserisci l'allarme", "Arm the alarm") : "🏠 " + t("In casa", "Home")}</em>`).join(" ") : ""}</div>
    ${a && (armabile(a) || armabileCasa(a)) ? `<div class="fl1">🛡️ ${t("Tasti nella notifica", "Buttons in the notification")}</div><div class="cks1">${[["away", "🚶 " + t("Inserisci fuori casa", "Arm away"), armabile(a)], ["home", "🏠 " + t("Inserisci in casa", "Arm home"), armabileCasa(a)]]
      .map(([k, n, si]) => `<button class="chip1 ${tastiUscita(c, a).includes(k) ? "on" : ""}" data-act="fcUTasto" data-k="${k}" ${si ? "" : "disabled"}>${n}</button>`).join("")}</div>` : ""}
    ${aiuto(a ? tastiUscita(c, a).length ? t("I tasti ci sono solo se l'allarme è disinserito. «In casa» serve per esempio se resta il cane in casa: inserisce solo una parte.", "The buttons are there only when the alarm is disarmed. «Home» is handy for example if the dog stays in: it arms only part of it.")
      : armabile(a) || armabileCasa(a) ? t("Nessun tasto scelto: la notifica dice solo com'è l'allarme.", "No button chosen: the notification only says how the alarm is.") : t("Il tuo allarme chiede il codice: dalla notifica non si può inserire, fallo dalla plancia.", "Your alarm asks for the code: it can't be armed from the notification, do it from the dashboard.") : t("Senza allarme in Home Assistant il resoconto non ne parla.", "Without an alarm in Home Assistant the report doesn't mention it."))}
    ${aiuto(t("L'automazione la scrive la plancia e si aggiorna da sola quando aggiungi luci, finestre o termostati: le modifiche fatte a mano in Home Assistant si perdono.", "The dashboard writes the automation and updates it by itself when you add lights, windows or thermostats: changes made by hand in Home Assistant are lost."))}`;
}
function foglioMov() {
  const c = conf("movimento"), L = sensoriMov(), sc = new Set(sceltiMov(c)), a = allarmeDi(c), ia = iaVista(), sv = servizi(), p = pausaMin(c);
  const riga = s => { const cam = camDi(c, s), scelta = c.cam?.[s];
    return `<div class="fc1s ${sc.has(s) ? "on" : ""}">${ck(sc.has(s), "fcMS", s, esc(nm(s)) + (AREAS[areaOf(s)] ? ` <span class="fc1ar">· ${esc(AREAS[areaOf(s)].name)}</span>` : ""))}
      ${sc.has(s) ? `<button class="btn sm" data-act="fcMCam" data-k="${esc(s)}" title="${t("Telecamera", "Camera")}">📷 ${cam ? esc(nm(cam)) + (scelta ? "" : " ✨") : t("solo testo", "text only")}</button>` : ""}</div>`; };
  return `<div class="sh-head"><div><h3>🚨 ${t("Movimento con l'allarme inserito", "Motion while armed away")}</h3><div class="small muted">${t("Vale per tutta la casa", "Applies to the whole home")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${torna()}
    <p class="small muted" style="margin:0 0 10px">${t("Con la casa vuota, quando scatta un sensore scelto la telecamera della stessa stanza fa una foto, la tua IA la descrive e ti arriva sul telefono con «💾 Tieni» e «🗑️ Butta». Finché non le guardate, le foto restano in cima alla Home.", "With the home empty, when a chosen sensor triggers the camera in the same room takes a photo, your AI describes it and it reaches your phone with «💾 Keep» and «🗑️ Discard». Until you look at them, the photos stay at the top of Home.")}</p>
    ${avvisoServizio(sv)}${rigaFunzione("casaVuotaApp")}
    ${sw(c.on === true, "fcMOn", t("Foto quando c'è movimento", "Photos on motion"), c.on ? t("Acceso: la plancia ha creato l'automazione «'Nduja · movimento» in Home Assistant.", "On: the dashboard created the «'Nduja · motion» automation in Home Assistant.") : t("Spento: nessuna foto e nessuna automazione.", "Off: no photos and no automation."))}
    <div class="fl1">🛡️ ${t("Quando", "When")}</div>
    ${a ? sceltaAllarmiMov(c) : rigaFunzione("casaVuotaAllarme") || `<div class="gr1err">🛡️ ${t("Nessun allarme in Home Assistant: vale quando siete tutti fuori casa. Per usare l'allarme aggiungi un pannello d'allarme (per esempio «Allarme manuale», ufficiale, o Alarmo da HACS).", "No alarm in Home Assistant: it works when everyone is away. To use the alarm add an alarm panel (for example «Manual alarm», official, or Alarmo from HACS).")}</div>`}
    <div class="fl1">🏃 ${t("Sensori", "Sensors")}</div>
    <div class="fc1sl">${L.map(riga).join("") || `<div class="small muted">${t("Nessun sensore di movimento o di presenza in casa.", "No motion or presence sensor at home.")}</div>`}</div>
    ${aiuto(t("📷 ✨ = la telecamera della stessa stanza, trovata da sola; toccala per sceglierne un'altra o «solo testo».", "📷 ✨ = the camera in the same room, found by itself; tap it to pick another one or «text only»."))}
    <label class="fld1"><span>⏱ ${t("Pausa tra due foto dello stesso sensore (minuti)", "Pause between two photos of the same sensor (minutes)")}</span><input type="number" inputmode="numeric" min="0" max="60" value="${p}" data-chg="fcMPausa"></label>
    ${aiuto(t("Per non riempire il telefono: mentre il sensore continua a vedere movimento, una foto ogni tanti minuti (2 di partenza, 0 = ogni volta).", "Not to flood the phone: while the sensor keeps seeing motion, one photo every so many minutes (2 by default, 0 = every time)."))}
    <div class="fl1">✨ ${t("Descrizione", "Description")}</div>
    ${ia ? aiuto(t("IA usata: ", "AI used: ") + "<b>" + esc(nomeIA(ia)) + "</b> " + t("(la stessa di «✨ Cosa vede?» delle telecamere). Ogni foto è una richiesta alla tua IA: può costare, se è a pagamento.", "(the same as the cameras' «✨ What does it see?»). Each photo is a request to your AI: it may cost, if it's a paid plan.")) : rigaFunzione("movimentoIA") || aiuto(t("Senza un'IA che accetta immagini la foto arriva senza descrizione.", "Without an AI that accepts images the photo arrives without a description."))}
    <div class="fl1">📱 ${t("A chi", "To")}</div>${sceltaTelefoni(c, "fcMTel")}
    ${voci().length ? `<div class="row" style="gap:8px;margin-top:12px"><button class="btn sm" data-act="fcTutte">🗂 ${t(`Ultime foto (${voci().length})`, `Latest photos (${voci().length})`)}</button></div>` : ""}
    ${aiuto(t("Le foto stanno nei media di Home Assistant: le nuove in «nduja › movimento», quelle tenute in «nduja › telecamere». «Butta» le cancella del tutto. L'automazione la scrive la plancia: le modifiche fatte a mano si perdono.", "Photos live in Home Assistant's media: new ones in «nduja › movimento», kept ones in «nduja › telecamere». «Discard» deletes them for good. The dashboard writes the automation: changes made by hand are lost."))}`;
}

/* ================= azioni ================= */
const apri = f => { uncache("services"); openSheet(f); };
Object.assign(ACT, {
  fcUscita: () => apri(foglioUscita),
  fcMov: () => apri(foglioMov),
  fcTutte: () => openSheet(foglioFoto),
  fcViste: () => azione("", "vista"),
  fcVista: el => azione(el.dataset.id, "vista"),
  fcTieni: el => azione(el.dataset.id, "tieni"),
  fcButta: el => azione(el.dataset.id, "butta"),
  fcUOn: () => { const on = conf("uscita").on !== true;
    if (on && !persone().length) return toast(t("Servono le persone di Home Assistant", "You need Home Assistant people"), true);
    scelta("uscita", c => { c.on = on || undefined; }, on ? "🚪 " + t("Resoconto acceso", "Report on") : "🚪 " + t("Resoconto spento", "Report off")); },
  fcUTel: el => scelta("uscita", c => { c.tel = cambiaTel(c, el.dataset.k); }),
  fcMOn: () => { const on = conf("movimento").on !== true;
    if (on && !sensoriMov().length) return toast(t("Nessun sensore di movimento in casa", "No motion sensor at home"), true);
    scelta("movimento", c => { c.on = on || undefined; if (on && !sceltiMov(c).length) c.sensori = sensoriMov(); }, on ? "🚨 " + t("Foto di movimento accese", "Motion photos on") : "🚨 " + t("Foto di movimento spente", "Motion photos off")); },
  fcMS: el => { const s = el.dataset.k; scelta("movimento", c => { const L = new Set(sceltiMov(c)); L.has(s) ? L.delete(s) : L.add(s); c.sensori = [...L].sort(); if (!c.sensori.length) delete c.sensori; }); },
  fcMTel: el => scelta("movimento", c => { c.tel = cambiaTel(c, el.dataset.k); }),
  fcMCam: el => { const s = el.dataset.k, x = conf("movimento").cam?.[s];
    scegli({ titolo: "📷 " + t("Telecamera per ", "Camera for ") + nm(s), sotto: t("Quella che fa la foto quando scatta questo sensore. «Automatico» = quella della stessa stanza; «Nessuno» = solo l'avviso di testo.", "The one that takes the photo when this sensor triggers. «Automatic» = the one in the same room; «None» = text alert only."),
      filtro: id => id.startsWith("camera."), area: areaOf(s), attuale: x === "no" ? "none" : x && S[x] ? x : null, auto: camAuto(s) || false, nessuno: true,
      onPick: id => scelta("movimento", c => { const m = { ...(c.cam || {}) }; if (id === "none") m[s] = "no"; else if (id && id.startsWith("camera.")) m[s] = id; else delete m[s]; c.cam = Object.keys(m).length ? m : undefined; })
        .then(() => apri(foglioMov)) }); },
});
CHG.fcUKm = el => { const v = +el.value; scelta("uscita", c => { c.km = v === 1 ? undefined : v; }, "📏 " + (v ? fnum(v, v % 1 ? 1 : 0) + " km" : t("tutti fuori casa", "everyone away"))); };
CHG.fcUAl = el => scelta("uscita", c => { c.allarme = el.value || undefined; });
CHG.fcMAl = el => scelta("movimento", c => { c.allarme = el.value || undefined; });
Object.assign(ACT, {
  fcMAx: el => scelta("movimento", c => { const a = el.dataset.k, L = new Set(allarmiMov(c)); L.has(a) ? L.delete(a) : L.add(a); c.allarmi = allarmi().filter(x => L.has(x));
    if (c.allarmi.length === 1 && c.allarmi[0] === allarmeDi(c)) delete c.allarmi; if (!c.allarmi || c.allarmi.length < 2) delete c.tutti; }),
  fcMMo: el => { const a = el.dataset.k, m = MODI_ALL().find(x => x[0] === el.dataset.v); if (!m) return;
    const M = new Set(modiDi(conf("movimento"), a)), on = m[1].some(x => M.has(x));
    m[1].forEach(x => on ? M.delete(x) : M.add(x));
    if (!M.size) return toast(t("Scegli almeno un modo", "Pick at least one mode"), true);
    scelta("movimento", c => { const L = ORDINE.filter(x => M.has(x)), mm = { ...(c.modi || {}) };
      if (L.join() === MODI_DEF.join()) delete mm[a]; else mm[a] = L; c.modi = Object.keys(mm).length ? mm : undefined; }); },
  fcMTutti: el => scelta("movimento", c => { c.tutti = el.dataset.v ? true : undefined; }),
  fcUTasto: el => scelta("uscita", c => { const a = allarmeDi(c), L = new Set(tastiUscita(c, a)); L.has(el.dataset.k) ? L.delete(el.dataset.k) : L.add(el.dataset.k);
    const v = ["away", "home"].filter(k => L.has(k)); c.tasti = v.join() === "away" ? undefined : v; }),
});
CHG.fcMPausa = el => { const v = Math.min(60, Math.max(0, Math.round(+el.value) || 0)); el.value = v; scelta("movimento", c => { c.pausa = v === 2 ? undefined : v; }, "⏱ " + v + " min"); };
