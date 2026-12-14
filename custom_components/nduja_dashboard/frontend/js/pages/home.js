/* Home: saluto e riepilogo, meteo, stanze (per piano), persone, scene, cose da sistemare.
   Tutto viene dalle aree e dai dispositivi di Home Assistant: niente da configurare. */
import { climaLavora, idsArea, S, HOME_EXTRA, PAGES, AREAS, FLOORS, UI, ACT, CHG, t, LOC, esc, fnum, attr, ok, val, nm, ents, inArea, areaOf, areasSorted, roomTemp, roomHum, roomPresence, roomTempSrc, roomHumSrc, sensoriPresenza, isPresenza, presente,
  openings, lightsOn, luci, isLightSwitch, isOn, card, empty, lightTile, climateCard, entityRow, openSheet, closeSheet, page, WX, HVAC, forecast, deviceClass, shortName, svc, toast, ago, weatherEnt, LAYOUT, isAdmin, saveLayout, utenteCfg, VISTE, manca, linkBtn, myHA, ordina, ESEMPIO, tempFuori, daStazione, sGet, sSet, sDel, render } from "../core.js";
import { item, addBtn, scegli, isTemp, isHum, cambia } from "../edit.js";
import { personeCard } from "../people.js";
import { avvisiCard } from "../avvisi.js";
import { raccoltaCard } from "../raccolta.js";
import { agendaCard } from "./calendario.js";
import { momentiCard, momentiBottoni } from "../momenti.js";
import { conMisura, larghezzaDi, misuraDi, misuraSet, pulsantiMisura, sceltePagina } from "../misure.js";
import { musicaCard } from "./musica.js";
import { novitaHome } from "../novita.js";
import { rigaNotizie, cfgNotizie, azioniNotizie } from "../notizie.js";
import { aggiungiHome } from "../aggiungi.js";
import { vistaClima, momentoClima } from "../climadisegni.js";
import { luciStanza } from "../luce.js";
import { TRASCINA, riordina, salvaOrdine } from "../trascina.js";
import "../oggetti.js";
import { fotoCfg, fotoNelSaluto, scenaFoto, sceltaFoto } from "../fotometeo.js";
import { unisci, elimina, similiA, avvisoDoppie } from "../stanze.js";   // la scheda «Oggetti in primo piano» (HOME_EXTRA.oggetti) e le schede grandi degli oggetti

const saluto = () => { const h = new Date().getHours(); return h < 6 ? t("Buonanotte", "Good night") : h < 13 ? t("Buongiorno", "Good morning") : h < 18 ? t("Buon pomeriggio", "Good afternoon") : t("Buonasera", "Good evening"); };
const climaAttivi = () => ents("climate", climaLavora);
/* scelte della Home (⚙️ delle schede in ✏️ Modifica, solo amministratori): se non scegli valgono quelle di sempre */
/** quante scene nel saluto: 6, o quelle scelte (0 = nessuna) */
const nScene = () => { const v = LAYOUT.home?.scene; return v != null && +v >= 0 && +v <= 12 ? +v : 6; };
/** giorni di previsione nella scheda Meteo: 5, o quelli scelti */
const giorniMeteo = () => { const v = +LAYOUT.home?.meteoGiorni; return v >= 1 && v <= 7 ? v : 5; };
/** salva una scelta in LAYOUT.home; il valore predefinito toglie la chiave (chi non tocca niente resta com'era) */
/** 🫥 schede vuote nascoste (0.8.32, #24): spento di partenza; le schede dicono da sole se sono vuote (card(…, { vuota }) → data-vuota) */
const nascondiVuote = () => LAYOUT.home?.vuote === true;
const vuota = html => /^\s*<section\b[^>]*\bdata-vuota="1"/.test(html || "");
const homeSet = (k, v, def, msg) => cambia(l => { l.home = { ...(l.home || {}) }; if (v === def) delete l.home[k]; else l.home[k] = v; if (!Object.keys(l.home).length) delete l.home; }, msg);

/* ---------- 👋 saluto su misura (0.8.12) ----------
   LAYOUT.home.saluto = { misura: "p" | "m" | "g", via: [pezzi spenti], momenti: true } (vale per la casa; senza scelte: Medio, tutto acceso, niente Momenti);
   su questo dispositivo sGet("salMis") sceglie una misura diversa («Usa la scelta della casa» la toglie). La larghezza è quella delle schede (misure.js). */
const PEZZI = () => [["orologio", "🕒", t("Orologio", "Clock")], ["data", "📅", t("Data", "Date")], ["saluto", "👋", t("Saluto", "Greeting")], ["nome", "🙂", t("Il tuo nome", "Your name")], ["notizie", "📰", t("Notizie", "News")],
  ["persone", "👥", t("Chi è in casa", "Who's home")], ["luci", "💡", t("Luci accese", "Lights on")], ["aperture", "🪟", t("Porte e finestre aperte", "Open doors and windows")],
  ["clima", "🌡️", t("Clima acceso", "Climate on")], ["spegni", "⏻", t("«Spegni tutte le luci»", "«Turn off all lights»")], ["momenti", "✨", t("Momenti", "Moments")]];
const MIS = () => ({ p: t("Piccolo", "Small"), m: t("Medio", "Medium"), g: t("Grande", "Large") });
const salCfg = () => LAYOUT.home?.saluto || {};
const misuraCasa = () => ["p", "m", "g"].includes(salCfg().misura) ? salCfg().misura : "m";
const misuraQui = () => ["p", "m", "g"].includes(sGet("salMis")) ? sGet("salMis") : "";
const misuraSaluto = () => misuraQui() || misuraCasa();
/** larghezza di partenza del saluto: tutta la riga se è Piccolo, altrimenti 2 colonne */
const larghezzaSaluto = () => misuraSaluto() === "p" ? 3 : 2;
/** un pezzo del saluto si vede? (i Momenti dentro il saluto sono spenti di partenza) */
const vedo = k => k === "momenti" ? salCfg().momenti === true : !(salCfg().via || []).includes(k);
/** cambia le scelte del saluto; senza scelte la chiave sparisce */
const salSet = (fn, msg) => cambia(l => { l.home = { ...(l.home || {}) }; const c = l.home.saluto = JSON.parse(JSON.stringify(l.home.saluto || {})); fn(c);
  if (!(c.via || []).length) delete c.via; if (!Object.keys(c).length) delete l.home.saluto; if (!Object.keys(l.home).length) delete l.home; }, msg);
azioniNotizie(salSet);   // 📰 fonti e velocità delle notizie (notizie.js, 0.8.26)

/** il saluto della Home. prova = anteprima nella finestra ⚙️ (senza ✏️ e senza trascinare) */
function riepilogo(prova = false) {
  const ed = UI.edit && !prova, mis = misuraSaluto(), piccolo = mis === "p";
  const nome = vedo("nome") ? (UI.user?.name || "").split(" ")[0] : "";
  const L = lightsOn().length, O = openings().filter(isOn), C = climaAttivi(), P = ents("person"), home = P.filter(p => S[p].state === "home");
  const ora = new Date().toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
  const data = new Date().toLocaleDateString(LOC, piccolo ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long" });
  const ciao = vedo("saluto") ? saluto() + (nome ? ", " + esc(nome) : "") : nome ? esc(nome) : "";
  const arancio = x => `<span style="color:var(--orange)">${x}</span>`, frasi = [];
  if (piccolo) {
    if (vedo("persone") && P.length) frasi.push(home.length ? t(`${home.length} in casa`, `${home.length} home`) : t("nessuno in casa", "nobody home"));
    if (vedo("luci")) frasi.push(L ? t(`${L} luc${L === 1 ? "e" : "i"}`, `${L} light${L === 1 ? "" : "s"}`) : t("luci spente", "lights off"));
    if (vedo("aperture") && O.length) frasi.push(arancio(t(`${O.length} apert${O.length === 1 ? "a" : "e"}`, `${O.length} open`)));
    if (vedo("clima") && C.length) frasi.push(t(`clima in ${C.length} zon${C.length === 1 ? "a" : "e"}`, `climate in ${C.length} zone${C.length === 1 ? "" : "s"}`));
  } else {
    if (vedo("persone") && P.length) frasi.push(home.length ? t(`In casa: ${home.map(p => esc(nm(p))).join(", ")}.`, `Home: ${home.map(p => esc(nm(p))).join(", ")}.`) : t("Non c'è nessuno in casa.", "Nobody is home."));
    if (vedo("luci")) frasi.push(L ? t(`${L} luc${L === 1 ? "e accesa" : "i accese"}`, `${L} light${L === 1 ? "" : "s"} on`) : t("Luci tutte spente", "All lights off"));
    if (vedo("aperture") && O.length) frasi.push(arancio(`${t(`${O.length} apert${O.length === 1 ? "a" : "e"}: `, `${O.length} open: `)}${O.slice(0, 3).map(o => esc(shortName(o))).join(", ")}`));
    if (vedo("clima") && C.length) frasi.push(t(`clima acceso in ${C.length} zon${C.length === 1 ? "a" : "e"}`, `climate on in ${C.length} zone${C.length === 1 ? "" : "s"}`));
  }
  const scn = scene().slice(0, ed ? 99 : nScene()).map(id => { const b = `<button class="btn sm" data-act="toggle" data-id="${id}">🎬 ${esc(nm(id))}</button>`; return ed ? item(id, b) : b; }).join("");
  const bottoni = (L && vedo("spegni") ? `<button class="btn sm" data-act="lightsOff">💡 ${t("Spegni tutte le luci", "Turn off all lights")}</button>` : "")
    + (vedo("momenti") ? momentiBottoni() : "") + scn + (ed ? addBtn(["scene"]) : "");
  const riga = bottoni ? `<div class="row sl1b" ${ed ? `data-tr="scene"` : ""}>${bottoni}</div>` : "";
  const clk = vedo("orologio") ? `<div class="clk1">${ora}</div>` : "", dt = vedo("data") ? `<div class="small muted dt1">${data}</div>` : "";
  /* 📰 notizie a scorrimento sotto la data (0.8.26): solo se c'è almeno una fonte con titoli recenti */
  const nz = vedo("notizie") ? rigaNotizie(prova) : "";
  const corpo = piccolo
    ? `<div class="sl1p"><span class="sl1l">${[ciao ? `<b>${ciao}</b>` : "", vedo("orologio") ? `<span class="sl1o">${ora}</span>` : "", vedo("data") ? esc(data) : "", ...frasi].filter(Boolean).map(x => `<span class="sl1x">${x}</span>`).join(" · ")}</span>${riga}</div>${nz}`
    : mis === "m"
      ? `<div class="sl1h"><div class="sl1t">${ciao ? `<h2 class="hi1">${ciao}</h2>` : ""}${dt}${nz}</div>${clk}</div>${frasi.length ? `<p class="hs1">${frasi.join(" · ")}</p>` : ""}${riga}`
      : `${clk}${dt}${nz}${ciao ? `<h2 class="hi1">${ciao}</h2>` : ""}${frasi.length ? `<p class="hs1">${frasi.join(" · ")}</p>` : ""}${riga}`;
  /* di partenza il Piccolo prende tutta la riga (una riga sola accanto a un'altra scheda lascerebbe un buco), gli altri due colonne */
  /* 🌦️ la foto della casa col meteo come sfondo del saluto (0.8.32, facoltativa) */
  const foto = fotoNelSaluto() && fotoCfg() ? scenaFoto({ cls: "fm1bg" }) : "";
  return `<section class="card ${piccolo ? "span3" : "span2"} hero1 sl-${mis}${foto ? " hero1f" : ""}">${foto}${corpo}</section>`;
}
/** scene del saluto: nell'ordine scelto trascinandole in ✏️ Modifica (LAYOUT.ordine.scene), le nuove per nome */
const scene = () => ordina(ents("scene").sort((a, b) => nm(a).localeCompare(nm(b), LOC)), "scene");

function meteo() {
  const w = weatherEnt(); if (!w) return UI.edit ? card(`🌤️ ${t("Meteo", "Weather")}`, `<div class="small muted">${t("Nessun meteo in Home Assistant.", "No weather in Home Assistant.")}</div>`) : "";
  const a = S[w].attributes, [ic, txt] = WX()[S[w].state] || ["🌡️", S[w].state];
  const fc = forecast(w).slice(0, giorniMeteo());
  /* accanto alle previsioni la temperatura della stazione di casa (0.8.11: Meteo → ⚙️ → «Tutte e due») */
  let st = null; try { st = VISTE.tempStazioneAccanto?.() ?? null; } catch {}
  const big = `<div class="wxbig1">${fnum(tempFuori(w), 0)}°</div>`;
  /* 🌦️ con la foto della casa (0.8.32, #2): la foto col meteo disegnato sopra, temperatura e cielo in sovrimpressione */
  const conFoto = !!fotoCfg();
  const testa = conFoto ? `<div class="fm1c">${scenaFoto()}<div class="fm1t"><b>${fnum(tempFuori(w), 0)}°</b><span>${esc(txt)}</span>
      <small>${st != null ? `🏡 ${fnum(st, 1)}° · ` : daStazione() ? "🏡 · " : ""}${a.humidity != null ? Math.round(a.humidity) + "%" : ""}${a.wind_speed != null ? ` · ${fnum(a.wind_speed, 0)} ${esc(a.wind_speed_unit || "")}` : ""}</small></div></div>` : "";
  return card(`${ic} ${t("Meteo", "Weather")}`, `${UI.edit ? `<div class="small muted" style="margin:-4px 0 8px">${esc(nm(w))}</div>` : ""}${conFoto ? testa : `<div class="row" style="gap:14px">${st != null ? `<div class="wxst0">${big}<div class="wxst1" title="${t("Misurata dalla tua stazione", "Measured by your station")}">🏡 ${t("Stazione", "Station")} <b>${fnum(st, 1)}°</b></div></div>` : big}
      <div><b>${esc(txt)}</b><div class="small muted">${daStazione() ? "🏡 " + t("dalla tua stazione", "from your station") + " · " : ""}${a.humidity != null ? t("Umidità ", "Humidity ") + Math.round(a.humidity) + "%" : ""}${a.wind_speed != null ? ` · ${t("vento", "wind")} ${fnum(a.wind_speed, 0)} ${esc(a.wind_speed_unit || "")}` : ""}</div></div></div>`}
    ${fc.length ? `<div class="fc1"${giorniMeteo() !== 5 ? ` style="grid-template-columns:repeat(${giorniMeteo()},1fr)"` : ""}>${fc.map(d => `<div><small>${new Date(d.datetime).toLocaleDateString(LOC, { weekday: "short" })}</small><span>${(WX()[d.condition] || ["·"])[0]}</span><b>${fnum(d.temperature, 0)}°</b><i>${d.templow != null ? fnum(d.templow, 0) + "°" : ""}</i></div>`).join("")}</div>` : ""}`, UI.edit ? { right: `<button class="btn sm" data-act="wxEdit">✏️</button>` } : PAGES.meteo?.show() && LAYOUT.pages?.meteo !== false && utenteCfg().pages?.meteo !== false ? { link: [t("Dettagli", "Details"), "meteo"] } : {});
}

function stanza(a) {
  const T = roomTemp(a), H = roomHum(a), L = lightsOn(a).length, O = inArea(a, "binary_sensor", id => ["door", "window", "opening", "garage_door"].includes(deviceClass(id)) && isOn(id)).length;
  const C = inArea(a, "climate").find(climaLavora), mc = C ? momentoClima(C).k : null;
  const nLuci = luci(a).length, P = roomPresence(a);
  return `<button class="rm1 ${L ? "lit" : ""} ${O ? "open" : ""} ${(LAYOUT.hiddenAreas || []).includes(a) ? "off1" : ""}" data-act="room" data-id="${a}">
    <span class="rn">${esc(AREAS[a].name)}</span>
    <span class="rt">${T != null ? fnum(T) + "°" : "—"}${H != null ? `<small>${Math.round(H)}%</small>` : ""}</span>
    <span class="ri">${nLuci ? `<i class="${L ? "on" : ""}">💡${L ? " " + L : ""}</i>` : ""}${O ? `<i class="al">🪟 ${O}</i>` : ""}${C ? `<i class="clr1 ${mc === "heat" ? "heat" : mc === "fan" ? "" : "cool"}">${vistaClima(C, "xs")}</i>` : ""}${P?.on.length ? `<i class="pr1" title="${esc(P.on.map(nm).join(", "))}">${P.ic}</i>` : ""}${VISTE.ariaChip?.(a) || ""}</span>
  </button>`;
}
function stanze() {
  const A = areasSorted(UI.edit).filter(a => idsArea(a).length > 0);
  if (!A.length) return card(t("🏠 Stanze", "🏠 Rooms"), empty(t("Nessuna area configurata in Home Assistant: crea le aree (Impostazioni → Aree) e assegna i dispositivi.", "No areas yet: create areas in Home Assistant (Settings → Areas) and assign your devices.")) + (isAdmin() ? manca(t("Con le aree la Home mostra le stanze e arriva la Mappa.", "With areas, Home shows your rooms and the Map arrives."), linkBtn(t("Aree di Home Assistant", "Home Assistant areas"), myHA("areas"), "pri")) : "")
    + (ESEMPIO ? "" : manca(t("Vuoi vedere com'è la plancia in una casa già pronta? Prova la casa di esempio: niente arriva a Home Assistant.", "Want to see the dashboard in a home that's all set up? Try the sample home: nothing reaches Home Assistant."), `<button class="btn sm" data-act="esEntra">👀 ${t("Casa di esempio", "Sample home")}</button>`)), { cls: "span3" });
  const perPiano = {}; A.forEach(a => (perPiano[AREAS[a].floor || "_"] = perPiano[AREAS[a].floor || "_"] || []).push(a));
  const piani = Object.keys(perPiano).sort((x, y) => (FLOORS[x]?.level ?? 99) - (FLOORS[y]?.level ?? 99));
  return card(t("🏠 Stanze", "🏠 Rooms"), (UI.edit ? avvisoDoppie() : "") + piani.map(f => `${piani.length > 1 ? `<div class="fl1">${esc(FLOORS[f]?.name || t("Altre", "Other"))}</div>` : ""}<div class="rms1" ${UI.edit ? `data-tr="stanze" data-trc="${esc(f)}"` : ""}>${perPiano[f].map(a => UI.edit ? `<div class="ed1" data-tri="${a}">${stanza(a)}<div class="edb"><button data-act="rmEdit" data-id="${a}" aria-label="${t("Modifica", "Edit")}">✏️</button></div></div>` : stanza(a)).join("")}</div>`).join(""), { cls: "span3" });
}

/* ✏️ meteo: quale previsione usare */
function sceltaMeteo() {
  const W = ents("weather").sort((a, b) => nm(a).localeCompare(nm(b), LOC)), cur = LAYOUT.weather || "";
  return `<div class="sh-head"><div><h3>🌤️ ${t("Meteo di casa", "Home weather")}</h3><div class="small muted">${t("Scegli da dove prendo il meteo.", "Choose the weather source.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack"><button class="li ${!cur ? "sel1" : ""}" data-act="wxSet" data-id=""><span class="ic">✨</span><div class="tx"><b>${t("Automatico", "Automatic")}</b><span>${esc(nm(weatherEnt() || ""))}</span></div></button>
    ${W.map(id => { const [ic, tx] = WX()[S[id].state] || ["🌡️", S[id].state]; return `<button class="li ${cur === id ? "sel1" : ""}" data-act="wxSet" data-id="${id}"><span class="ic">${ic}</span><div class="tx"><b>${esc(nm(id))}</b><span>${esc(tx)} · ${fnum(attr(id, "temperature"), 0)}° · ${esc(id)}</span></div></button>`; }).join("")}</div>
    <label class="fld1" style="margin-top:14px"><span>${t("Giorni di previsione nella scheda", "Forecast days on the card")}</span><select data-chg="wxGiorni">${[3, 4, 5, 6, 7].map(n => `<option value="${n}" ${giorniMeteo() === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <p class="small muted" style="margin:6px 0 0">${t("Quanti giorni mostra la scheda Meteo della Home, se il servizio meteo li dà. Tutti i giorni restano nella pagina Meteo.", "How many days the Home weather card shows, if the weather service provides them. Every day stays on the Weather page.")}</p>
    ${sceltaFoto()}`;
}
ACT.wxEdit = () => openSheet(sceltaMeteo);
CHG.wxGiorni = el => homeSet("meteoGiorni", +el.value, 5, "🌤️ " + t("Previsione: ", "Forecast: ") + el.value + t(" giorni", " days"));

/* ⚙️ saluto: misura, larghezza, cosa mostrare, scene; sotto la scelta solo per questo dispositivo. In cima l'anteprima dal vivo */
const seg = (act, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? "act" : ""}" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}">${n}</button>`).join("")}</div>`;
const cfgSaluto = () => {
  const w = misuraDi("home", "riepilogo").w || larghezzaSaluto(), qui = misuraQui();
  return `<div class="sh-head"><div><h3>👋 ${t("Saluto della Home", "Home greeting")}</h3><div class="small muted">${t("Le scelte valgono per tutta la casa; in fondo puoi sceglierne una diversa solo per questo dispositivo.", "These choices apply to the whole home; at the bottom you can pick a different one for this device only.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="sl1pv" aria-label="${t("Anteprima", "Preview")}"><span class="small muted">👀 ${t("Anteprima", "Preview")}${qui ? " · " + t("questo dispositivo", "this device") : ""}</span>${riepilogo(true)}</div>
    <div class="fl1">📏 ${t("Misura", "Size")}</div>${seg("salMis", misuraCasa(), [["p", MIS().p], ["m", MIS().m], ["g", MIS().g]])}
    <p class="small muted sl1n">${t("Piccolo: una riga sola. Medio: saluto e ora affiancati, più basso. Grande: l'orologio in grande, com'era prima della 0.8.12.", "Small: a single line. Medium: greeting and time side by side, shorter. Large: the big clock, as before 0.8.12.")}</p>
    <div class="fl1">↔ ${t("Larghezza", "Width")}</div>${seg("salW", String(w), [["1", t("1 colonna", "1 column")], ["2", t("2 colonne", "2 columns")], ["3", t("Tutta la riga", "Full row")]])}
    <p class="small muted sl1n">${t("Con 1 colonna accanto ci stanno altre schede. Sul telefono il saluto prende sempre tutta la larghezza.", "With 1 column other cards fit beside it. On the phone the greeting always takes the full width.")}</p>
    <div class="fl1">👁 ${t("Cosa mostrare", "What to show")}</div>
    <div class="vr1">${PEZZI().map(([k, ic, n]) => `<button class="${vedo(k) ? "on" : ""}" data-act="salPezzo" data-k="${k}" aria-pressed="${vedo(k)}">${ic} ${n}</button>`).join("")}</div>
    <p class="small muted sl1n">${t("Tocca per accendere o spegnere. «Momenti» mette i pulsanti della scheda Momenti dentro il saluto (la scheda la nascondi con 🙈).", "Tap to turn on or off. «Moments» puts the Moments card buttons inside the greeting (hide the card with 🙈).")}</p>
    <label class="fld1"><span>${t("Scene sotto il saluto", "Scenes under the greeting")}</span><select data-chg="hmScene">${[0, 2, 3, 4, 6, 8, 10, 12].map(n => `<option value="${n}" ${nScene() === n ? "selected" : ""}>${n === 0 ? t("Nessuna", "None") : n}</option>`).join("")}</select></label>
    <p class="small muted sl1n">${t("Le prime nell'ordine che scegli: in ✏️ Modifica trascina i pulsanti delle scene", "The first ones in the order you choose: in ✏️ Edit drag the scene buttons")}${scene().length ? ` (${t("ne hai", "you have")} ${scene().length})` : ""}. ${t("Per togliere una scena usa ✕ sul suo pulsante in ✏️ Modifica, per rimetterla ＋.", "To remove a scene use ✕ on its button in ✏️ Edit, ＋ to bring it back.")}</p>
    ${cfgNotizie()}
    <div class="fl1">📱 ${t("Solo su questo dispositivo", "Only on this device")}</div>${seg("salQui", qui, [["", "🏠 " + t("Usa la scelta della casa", "Use the home's choice")], ["p", MIS().p], ["m", MIS().m], ["g", MIS().g]])}
    <p class="small muted sl1n">${t("Per esempio Grande sul tablet a muro e Piccolo sul telefono. Si cambia anche da ⚙️ Impostazioni → Questo dispositivo, senza essere amministratori.", "For example Large on the wall tablet and Small on the phone. You can also change it in ⚙️ Settings → This device, without being an administrator.")}</p>`;
};
ACT.hmCfg = () => openSheet(cfgSaluto);
ACT.hmVuote = () => homeSet("vuote", !nascondiVuote(), false, nascondiVuote() ? "👁 " + t("Schede vuote visibili", "Empty cards shown") : "🫥 " + t("Schede vuote nascoste", "Empty cards hidden"));
CHG.hmScene = el => homeSet("scene", +el.value, 6, "🎬 " + t("Scene nel saluto: ", "Scenes in the greeting: ") + el.value);
Object.assign(ACT, {
  salMis: el => { const v = el.dataset.v; salSet(c => { if (v === "m") delete c.misura; else c.misura = v; }, "👋 " + t("Saluto: ", "Greeting: ") + MIS()[v].toLowerCase()); },
  salGiro: () => ACT.salMis({ dataset: { v: { p: "m", m: "g", g: "p" }[misuraCasa()] } }),
  salW: el => { const w = +el.dataset.v; misuraSet("home", "riepilogo", c => { if (w === larghezzaSaluto()) delete c.w; else c.w = w; }, "↔ " + t("Saluto: ", "Greeting: ") + el.textContent.trim().toLowerCase()); },
  salPezzo: el => { const k = el.dataset.k, on = !vedo(k);
    salSet(c => { if (k === "momenti") { if (on) c.momenti = true; else delete c.momenti; } else c.via = on ? (c.via || []).filter(x => x !== k) : [...new Set([...(c.via || []), k])]; },
      (on ? "👁 " : "🙈 ") + (PEZZI().find(x => x[0] === k)?.[2] || k)); },
  /* questo dispositivo: non serve essere amministratori (anche da ⚙️ Impostazioni → Questo dispositivo) */
  salQui: el => { const v = el.dataset.v; if (v) sSet("salMis", v); else sDel("salMis"); render(true); toast("📱 " + t("Saluto qui: ", "Greeting here: ") + (v ? MIS()[v].toLowerCase() : t("come la casa", "like the home"))); },
});
ACT.wxSet = async el => {
  const l = JSON.parse(JSON.stringify(LAYOUT)); if (el.dataset.id) l.weather = el.dataset.id; else delete l.weather;
  try { await saveLayout(l); closeSheet(); toast("🌤️ " + nm(weatherEnt())); } catch (e) { toast(t("Non salvato: ", "Not saved: ") + (e.message || e.code), true); }
};

/* primo avvio: invito a scegliere cosa mostrare (solo per gli amministratori) */
function benvenuto() {
  if (LAYOUT.configured || !isAdmin()) return "";
  return `<section class="card span3 wel1"><div class="row" style="gap:16px;flex-wrap:wrap"><span style="font-size:40px">🌶️</span>
    <div style="flex:1;min-width:220px"><b style="font-size:18px">${t("Benvenuto in 'Nduja!", "Welcome to 'Nduja!")}</b>
    <div class="small muted" style="margin-top:4px;line-height:1.5">${t("Ho preparato la plancia con tutto quello che ho trovato in casa. Scegli tu stanze, luci, clima e dispositivi da mostrare: ci vogliono due minuti.", "I built the dashboard from everything I found in your home. Choose the rooms, lights, climate and devices to show: it takes two minutes.")}</div></div>
    <button class="btn pri" data-act="go" data-id="impostazioni">⚙️ ${t("Configura la plancia", "Set up the dashboard")}</button>
    <button class="btn" data-act="wzAuto">${t("Va bene così", "Keep it as is")}</button></div></section>`;
}

/* finestra della stanza */
function schedaStanza(a) {
  const ar = AREAS[a]; if (!ar) return "";
  const T = roomTemp(a), H = roomHum(a);
  const L = luciStanza(a), C = inArea(a, "climate");
  const R = ["cover", "switch", "fan", "lock", "media_player", "humidifier", "vacuum"].flatMap(d => inArea(a, d)).filter(id => !isLightSwitch(id));
  const O = inArea(a, "binary_sensor", id => ["door", "window", "opening", "garage_door"].includes(deviceClass(id)));
  const SN = sensoriStanza(a);
  return `<div class="sh-head"><div><h3>${esc(ar.name)}</h3><div class="small muted">${T != null ? fnum(T) + "°" : ""}${H != null ? " · " + Math.round(H) + "%" : ""}${ar.floor && FLOORS[ar.floor] ? " · " + esc(FLOORS[ar.floor].name) : ""}</div></div>${isAdmin() ? `<button class="btn sm" data-act="rmEdit" data-id="${a}">✏️ ${t("Personalizza", "Customize")}</button>` : ""}<button class="x" data-act="sheetClose">×</button></div>
    ${VISTE.ariaStanza?.(a) ? `<div class="stack" style="margin:4px 0 10px">${VISTE.ariaStanza(a)}</div>` : ""}
    ${L.length ? `<div class="row between" style="margin:6px 0 8px"><b>${t("Luci", "Lights")}</b>${lightsOn(a).length ? `<button class="btn sm" data-act="lightsOff" data-area="${a}">${t("Spegni", "Turn off")}</button>` : ""}</div><div class="tiles">${L.map(id => lightTile(id)).join("")}</div>` : ""}
    ${C.length ? `<div style="margin:14px 0 8px"><b>${t("Clima", "Climate")}</b></div><div class="stack">${C.map(id => climateCard(id)).join("")}</div>` : ""}
    ${R.length ? `<div style="margin:14px 0 8px"><b>${t("Dispositivi", "Devices")}</b></div><div class="stack">${R.map(id => (id.startsWith("lock.") && VISTE.oggRigaLock?.(id)) || (id.startsWith("vacuum.") && VISTE.oggRigaVac?.(id)) || VISTE.tapRiga?.(id) || entityRow(id)).join("")}</div>` : ""}
    ${O.length ? `<div style="margin:14px 0 8px"><b>${t("Porte e finestre", "Doors and windows")}</b></div><div class="stack">${O.map(id => `<div class="li ${isOn(id) ? "alert" : ""}"><span class="ic">${isOn(id) ? "🔓" : "🔒"}</span><div class="tx"><b>${esc(shortName(id))}</b><span>${isOn(id) ? t("aperta", "open") : t("chiusa", "closed")} · ${ago(S[id].last_changed)}</span></div></div>`).join("")}</div>` : ""}
    ${SN.length ? `<div style="margin:14px 0 8px"><b>${t("Sensori", "Sensors")}</b></div><div class="sn1">${SN.map(id => `<button data-act="more" data-id="${id}"><small>${esc(shortName(id))}</small><b>${esc(S[id].state)} ${esc(attr(id, "unit_of_measurement") || "")}</b></button>`).join("")}</div>` : ""}`;
}
ACT.room = el => { const a = el.dataset.id; openSheet(() => schedaStanza(a)); };
/* sensori nella finestra della stanza: trovati da soli per tipo (al massimo 12), meno quelli tolti, più quelli aggiunti in ✏️ (LAYOUT.roomSens[stanza] = { add, hide }) */
const SN_TIPI = ["temperature", "humidity", "illuminance", "carbon_dioxide", "pm25", "power", "energy"];
const snConf = a => LAYOUT.roomSens?.[a] || {};
const sensoriAuto = a => inArea(a, "sensor", id => SN_TIPI.includes(deviceClass(id)) && ok(id));
function sensoriStanza(a) {
  const c = snConf(a), via = new Set(c.hide || []);
  return [...new Set([...sensoriAuto(a).filter(id => !via.has(id)).slice(0, 12), ...(c.add || []).filter(id => S[id])])];
}

/* ---------- ✏️ stanza: nome, sensori, visibile, ordine ---------- */
function editStanza(a) {
  const ar = AREAS[a]; if (!ar) return "";
  const sc = LAYOUT.sensors?.[a] || {};
  /* ogni badge del pulsante della stanza dice da quale sensore viene (0.8.6, #10): ✋ scelto a mano, ✨ trovato da solo */
  const valore = id => !ok(id) ? t("non raggiungibile", "unavailable") : isPresenza(id) ? (presente(id) ? t("qualcuno", "someone") : t("nessuno", "nobody")) : esc(S[id].state) + " " + esc(attr(id, "unit_of_measurement") || "");
  const auto = k => {
    if (k === "pres") { const L = sensoriPresenza(a); return L.length ? esc(nm(L[0])) + (L.length > 1 ? ` ${t("e altri", "and")} ${L.length - 1}${t("", " more")}` : "") + " · " + (L.some(presente) ? t("qualcuno", "someone") : t("nessuno", "nobody")) : t("nessun sensore nella stanza", "no sensor in the room"); }
    const r = k === "temp" ? roomTempSrc(a) : roomHumSrc(a); if (!r) return t("nessun sensore nella stanza", "no sensor in the room");
    const v = r[1] ? attr(r[0], r[1]) : val(r[0]);
    return esc(nm(r[0])) + (r[1] && !/termostat|thermostat/i.test(nm(r[0])) ? " (" + t("dal clima", "climate device") + ")" : "") + (v != null ? " · " + (k === "temp" ? fnum(v) + "°" : Math.round(v) + "%") : "");
  };
  const voce = (k, ic, label) => { const v = sc[k];
    return `<button class="li" data-act="rmSensor" data-id="${a}" data-k="${k}"><span class="ic">${ic}</span><div class="tx"><b>${label}</b><span>${v === "none" ? "🚫 " + t("nessuno: il badge non compare", "none: the badge is hidden") : v && S[v] ? "✋ " + esc(nm(v)) + " · " + valore(v) : "✨ " + t("automatico", "automatic") + " · " + auto(k)}</span></div><span class="st">›</span></button>`; };
  const nascosta = (LAYOUT.hiddenAreas || []).includes(a);
  return `<div class="sh-head"><div><h3>✏️ ${esc(ar.name)}</h3><div class="small muted">${t("Nome, sensori, ordine e «Nascondi» cambiano solo nella plancia.", "Name, sensors, order and «Hide» change only the dashboard.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <label class="fld1"><span>${t("Nome della stanza", "Room name")}</span><input id="rm1n" type="text" data-chg="rmName" data-id="${a}" enterkeyhint="done" value="${esc(LAYOUT.areaNames?.[a] || "")}" placeholder="${esc(ar.nameHA || ar.name)}"></label>
    <div class="fl1">🏷️ ${t("Badge del pulsante della stanza", "Room button badges")}</div>
    <p class="small muted" style="margin:0 0 6px">${t("Temperatura e umidità in grande; sotto 💡 luci accese, 🪟 porte e finestre aperte, il clima acceso, 👤 qualcuno nella stanza (🏃 movimento) e 🍃 aria da cambiare. Tocca una voce per scegliere il sensore a mano.", "Temperature and humidity in large; below 💡 lights on, 🪟 open doors and windows, climate on, 👤 someone in the room (🏃 motion) and 🍃 air to refresh. Tap a row to pick the sensor yourself.")}</p>
    <div class="stack">${voce("temp", "🌡️", t("Temperatura", "Temperature"))}${voce("hum", "💧", t("Umidità", "Humidity"))}${voce("pres", "👤", t("Presenza e movimento", "Presence and motion"))}</div>
    ${(() => { const c = snConf(a), SN = sensoriStanza(a), via = (c.hide || []).filter(id => S[id]);
      return `<div class="fl1">📈 ${t("Sensori nella finestra della stanza", "Sensors in the room window")}</div>
      <p class="small muted" style="margin:0 0 6px">${t("Compaiono toccando la stanza. ✨ li trovo da soli (temperatura, umidità, luce, CO₂, PM2,5, consumi), ✋ li hai aggiunti tu. ✕ toglie, ＋ aggiunge qualsiasi sensore.", "They show when you tap the room. ✨ found automatically (temperature, humidity, light, CO₂, PM2.5, power), ✋ added by you. ✕ removes, ＋ adds any sensor.")}</p>
      <div class="stack">${SN.map(id => `<div class="li"><div class="tx"><b>${(c.add || []).includes(id) ? "✋" : "✨"} ${esc(shortName(id))}</b><span>${ok(id) ? esc(S[id].state) + " " + esc(attr(id, "unit_of_measurement") || "") : t("non raggiungibile", "unavailable")}</span></div>
        <button class="btn sm" data-act="rmSnDel" data-id="${a}" data-e="${id}" aria-label="${t("Togli", "Remove")}">✕</button></div>`).join("")}</div>
      ${via.length ? `<div class="vr1" style="margin-top:8px">${via.map(id => `<button data-act="rmSnShow" data-id="${a}" data-e="${id}">↩︎ ${esc(shortName(id))}</button>`).join("")}</div>` : ""}
      <button class="add1" data-act="rmSnAdd" data-id="${a}" style="margin-top:8px"><span>＋</span>${t("Aggiungi sensore", "Add sensor")}</button>`; })()}
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap">
      <button class="btn pri" data-act="rmSave" data-id="${a}">💾 ${t("Salva nome", "Save name")}</button>
      <button class="btn sm" data-act="rmMove" data-id="${a}" data-v="-1">▲ ${t("Prima", "Earlier")}</button><button class="btn sm" data-act="rmMove" data-id="${a}" data-v="1">▼ ${t("Dopo", "Later")}</button>
      <button class="btn ${nascosta ? "" : "bad"}" data-act="rmHide" data-id="${a}">${nascosta ? "👁 " + t("Mostra la stanza", "Show room") : "🙈 " + t("Nascondi la stanza", "Hide room")}</button></div>
    <p class="small muted" style="margin:8px 0 0">${t("«Nascondi» la toglie solo dalla plancia: in Home Assistant resta.", "«Hide» only removes it from the dashboard: it stays in Home Assistant.")}</p>
    <div class="fl1">🧹 ${t("Stanza doppia o da togliere", "Duplicate room or one to remove")}</div>
    ${similiA(a).length ? `<p class="small" style="margin:0 0 8px">✨ ${t("Ha quasi lo stesso nome di", "It has almost the same name as")} ${similiA(a).map(b => "«" + esc(AREAS[b].name) + "»").join(", ")}.</p>` : ""}
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" data-act="stUnisciDa" data-id="${a}">🔀 ${t("Unisci con…", "Merge with…")}</button><button class="btn bad" data-act="stEliminaDa" data-id="${a}">🗑 ${t("Elimina stanza", "Delete room")}</button></div>
    <p class="small muted" style="margin:8px 0 0">${t("Queste cambiano anche Home Assistant: «Unisci» sposta dispositivi ed entità nell'altra stanza, «Elimina» cancella l'area. Prima chiedo conferma e faccio una copia di sicurezza delle scelte della plancia.", "These also change Home Assistant: «Merge» moves devices and entities to the other room, «Delete» removes the area. I ask first and make a safety copy of the dashboard's choices.")}</p>
    <p class="small muted" style="margin-top:12px">${t("Per aggiungere o togliere luci, clima e dispositivi di questa stanza usa ✏️ Modifica nelle pagine Luci, Clima e Prese.", "To add or remove lights, climate and devices of this room use ✏️ Edit on the Lights, Climate and Plugs pages.")}</p>`;
}
/** cambia i sensori della finestra di una stanza; liste vuote e stanze senza scelte si cancellano */
const snSet = (a, fn, msg) => cambia(l => { l.roomSens = { ...(l.roomSens || {}) }; const c = l.roomSens[a] = JSON.parse(JSON.stringify(l.roomSens[a] || {})); fn(c);
  for (const k of ["add", "hide"]) if (!(c[k] || []).length) delete c[k]; if (!Object.keys(c).length) delete l.roomSens[a]; if (!Object.keys(l.roomSens).length) delete l.roomSens; }, msg);
CHG.rmName = el => ACT.rmSave(el);
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "rm1n") e.target.blur(); });
Object.assign(ACT, {
  rmEdit: el => { const a = el.dataset.id; openSheet(() => editStanza(a)); },
  rmSensor: el => {
    const a = el.dataset.id, k = el.dataset.k, temp = k === "temp", pres = k === "pres";
    scegli({ titolo: (temp ? "🌡️ " : pres ? "👤 " : "💧 ") + esc(AREAS[a].name), sotto: temp ? t("Tutti i sensori di temperatura della casa: scegli quello della stanza.", "Every temperature sensor in the house: pick the room's one.")
        : pres ? t("Sensori di movimento, presenza e occupazione (anche i radar mmWave). In automatico basta uno acceso nella stanza.", "Motion, presence and occupancy sensors (mmWave radars too). In automatic mode one on in the room is enough.")
        : t("Tutti i sensori di umidità della casa.", "Every humidity sensor in the house."),
      filtro: temp ? isTemp : pres ? isPresenza : isHum, area: a, attuale: LAYOUT.sensors?.[a]?.[k] || "", nessuno: true,
      onPick: id => cambia(l => { l.sensors = l.sensors || {}; l.sensors[a] = { ...(l.sensors[a] || {}) }; if (id) l.sensors[a][k] = id; else delete l.sensors[a][k]; }, "💾 " + AREAS[a].name).then(() => openSheet(() => editStanza(a))) });
  },
  rmSave: el => { const a = el.dataset.id, n = (document.getElementById("rm1n")?.value || "").trim(); if ((LAYOUT.areaNames?.[a] || "") === n) return;
    cambia(l => { l.areaNames = { ...(l.areaNames || {}) }; if (n && n !== AREAS[a].nameHA) l.areaNames[a] = n; else delete l.areaNames[a]; }, "💾 " + (n || AREAS[a].nameHA)); },
  rmSnDel: el => { const a = el.dataset.id, id = el.dataset.e;
    snSet(a, c => { if ((c.add || []).includes(id)) c.add = c.add.filter(x => x !== id); if (sensoriAuto(a).includes(id)) c.hide = [...new Set([...(c.hide || []), id])]; }, "✕ " + nm(id)); },
  rmSnShow: el => { const a = el.dataset.id, id = el.dataset.e; snSet(a, c => { c.hide = (c.hide || []).filter(x => x !== id); }, "↩︎ " + nm(id)); },
  rmSnAdd: el => { const a = el.dataset.id;
    scegli({ titolo: "📈 " + esc(AREAS[a]?.name || ""), sotto: t("Qualsiasi sensore della casa: compare nella finestra della stanza.", "Any sensor in the house: it shows in the room window."), area: a, auto: false, attuale: null,
      filtro: id => /^(sensor|binary_sensor|input_number|number)\./.test(id) && !sensoriStanza(a).includes(id),
      onPick: id => id && snSet(a, c => { c.add = [...new Set([...(c.add || []), id])]; c.hide = (c.hide || []).filter(x => x !== id); }, "＋ " + nm(id)).then(() => openSheet(() => editStanza(a))) }); },
  rmHide: el => { const a = el.dataset.id; cambia(l => { const h = new Set(l.hiddenAreas || []); h.has(a) ? h.delete(a) : h.add(a); l.hiddenAreas = [...h]; }); closeSheet(); },
  rmMove: el => { const a = el.dataset.id, d = +el.dataset.v;
    cambia(l => { const ord = areasSorted(true); const i = ord.indexOf(a), j = i + d; if (j < 0 || j >= ord.length) return; [ord[i], ord[j]] = [ord[j], ord[i]]; l.areaOrder = ord; }); },
});

/* ---------- schede della Home: ordine e visibilità (✏️ Modifica) ---------- */
/** schede delle altre pagine (HOME_EXTRA) che si vedono adesso; cima = quelle che vanno subito dopo il saluto (il riassunto, 0.7.67) */
const extra = cima => Object.fromEntries(Object.entries(HOME_EXTRA).sort(([x], [y]) => x.localeCompare(y)).filter(([, x]) => !!x.cima === cima && (() => { try { return x.show(); } catch { return false; } })()).map(([k, x]) => [k, [x.title(), x.render, x.cfg]]));
const SCHEDE = () => ({
  riepilogo: [t("Saluto e orologio", "Greeting and clock"), riepilogo, "hmCfg"],
  ...extra(true),
  momenti: [t("Momenti", "Moments"), momentiCard],
  meteo: [t("Meteo", "Weather"), meteo, "wxEdit"],
  stanze: [t("Stanze", "Rooms"), stanze],
  avvisi: [t("Avvisi", "Alerts"), avvisiCard],
  persone: [t("Persone", "People"), personeCard],
  /* in ordine di nome: le pagine si caricano insieme e l'ordine d'arrivo cambierebbe da un'apertura all'altra */
  ...extra(false),   // cfg: azione del ⚙️ della scheda (facoltativa)
  raccolta: [t("Raccolta differenziata", "Waste collection"), raccoltaCard, "rfEdit"],
  agenda: [t("Agenda", "Agenda"), agendaCard, "calEdit"],
  musica: [t("In riproduzione", "Now playing"), musicaCard],
  ...Object.fromEntries((LAYOUT.homeCards || []).map(c => ["c_" + c.id, [c.titolo || t("Scheda", "Card"), () => schedaLibera(c), "hlEdit\" data-id=\"" + c.id]])),
});

/* ---------- schede libere: qualsiasi dispositivo o sensore, scelto da te ---------- */
function elemento(id) {
  const d = id.split(".")[0];
  if (d === "light" || isLightSwitch(id)) return lightTile(id);   // anche le prese segnate come luci (0.8.1)
  if (/^(sensor|input_number|number)$/.test(d) || (d === "binary_sensor")) {
    const v = S[id]?.state, u = attr(id, "unit_of_measurement") || "";
    return `<button class="hlv1" data-act="more" data-id="${id}"><small>${esc(shortName(id))}</small><b>${ok(id) ? esc(isNaN(parseFloat(v)) ? v : fnum(parseFloat(v), Math.abs(parseFloat(v)) < 10 ? 1 : 0)) + (u ? " " + esc(u) : "") : "—"}</b></button>`;
  }
  if (d === "climate") return climateCard(id);
  return entityRow(id);
}
function schedaLibera(c) {
  const L = (c.items || []).filter(id => S[id]);
  const luci = L.filter(id => id.startsWith("light.") || isLightSwitch(id)), valori = L.filter(id => /^(sensor|binary_sensor|input_number|number)\./.test(id)), altri = L.filter(id => !luci.includes(id) && !valori.includes(id));
  const tr = UI.edit ? ` data-tr="hl" data-trc="${esc(c.id)}"` : "";
  return card(`${esc(c.icona || "⭐")} ${esc(c.titolo || "")}`, `${valori.length ? `<div class="hlg1"${tr}>${valori.map(id => item(id, elemento(id), "hc:" + c.id)).join("")}</div>` : ""}
    ${luci.length ? `<div class="tiles" style="margin-top:8px"${tr}>${luci.map(id => item(id, elemento(id), "hc:" + c.id)).join("")}</div>` : ""}
    ${altri.length ? `<div class="stack" style="margin-top:8px"${tr}>${altri.map(id => item(id, elemento(id), "hc:" + c.id)).join("")}</div>` : ""}
    ${UI.edit ? `<button class="add1" data-act="hlAdd" data-id="${c.id}" style="margin-top:8px"><span>＋</span>${t("Aggiungi dispositivo o sensore", "Add device or sensor")}</button>` : !L.length ? `<div class="small muted">${t("Vuota: premi ✏️ Modifica e ＋.", "Empty: press ✏️ Edit and ＋.")}</div>` : ""}`, { cls: c.larga ? "span2" : "" });
}
function nuovaScheda(id) {
  const c = (LAYOUT.homeCards || []).find(x => x.id === id) || { id: Date.now().toString(36), titolo: "", icona: "⭐", items: [] };
  openSheet(() => `<div class="sh-head"><div><h3>${id ? "✏️" : "＋"} ${t("Scheda della Home", "Home card")}</h3><div class="small muted">${t("Una scheda tua con i dispositivi e i sensori che vuoi.", "Your own card with any devices and sensors.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="row" style="gap:10px"><label class="fld1" style="flex:0 0 90px"><span>${t("Icona", "Icon")}</span><input id="hl1i" type="text" maxlength="4" value="${esc(c.icona || "")}"></label>
      <label class="fld1" style="flex:1"><span>${t("Titolo", "Title")}</span><input id="hl1t" type="text" value="${esc(c.titolo || "")}" placeholder="${t("Giardino, Ufficio, Bambini…", "Garden, Office, Kids…")}"></label></div>
    <label class="row" style="gap:8px;margin-top:10px"><input id="hl1w" type="checkbox" ${c.larga ? "checked" : ""}> ${t("Scheda larga", "Wide card")}</label>
    <div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="hlSave" data-id="${c.id}">💾 ${t("Salva", "Save")}</button>${id ? `<button class="btn bad" data-act="hlDel" data-id="${c.id}">🗑 ${t("Elimina scheda", "Delete card")}</button>` : ""}</div>`);
}
const cardsSet = fn => cambia(l => { l.homeCards = JSON.parse(JSON.stringify(l.homeCards || [])); fn(l.homeCards, l); });
Object.assign(ACT, {
  hlNew: () => nuovaScheda(null),
  hlEdit: el => nuovaScheda(el.dataset.id),
  hlSave: el => { const id = el.dataset.id, ti = document.getElementById("hl1t").value.trim() || t("Scheda", "Card"), ic = document.getElementById("hl1i").value.trim() || "⭐", w = document.getElementById("hl1w").checked;
    closeSheet(); cardsSet((L, l) => { const c = L.find(x => x.id === id); if (c) Object.assign(c, { titolo: ti, icona: ic, larga: w }); else { L.push({ id, titolo: ti, icona: ic, larga: w, items: [] }); l.home = { ...(l.home || {}), order: [...ordine(), "c_" + id] }; } }); },
  hlDel: el => { const id = el.dataset.id; closeSheet(); cardsSet(L => { const i = L.findIndex(x => x.id === id); if (i >= 0) L.splice(i, 1); }); },
  hlAdd: el => { const id = el.dataset.id;
    scegli({ titolo: "＋ " + t("Dispositivo o sensore", "Device or sensor"), auto: false, attuale: null, filtro: x => /^(light|switch|cover|fan|climate|media_player|lock|sensor|binary_sensor|scene|script|input_boolean|input_number|vacuum|humidifier|button)\./.test(x),
      onPick: x => x && cardsSet(L => { const c = L.find(q => q.id === id); if (c) c.items = [...new Set([...(c.items || []), x])]; }) }); },
});
/* ✕ su un elemento di una scheda libera: lo toglie solo da quella scheda */
const edDel0 = ACT.edDel;
ACT.edDel = el => el.dataset.page?.startsWith("hc:") ? cardsSet(L => { const c = L.find(q => q.id === el.dataset.page.slice(3)); if (c) c.items = c.items.filter(x => x !== el.dataset.id); }) : edDel0(el);
const ordine = () => { const K = Object.keys(SCHEDE()), o = (LAYOUT.home?.order || []).filter(k => K.includes(k));
  /* schede nuove (per esempio Auto): le metto al loro posto naturale, dopo la scheda che le precede */
  K.forEach((k, i) => { if (o.includes(k)) return; const prima = K.slice(0, i).reverse().find(x => o.includes(x)); o.splice(prima ? o.indexOf(prima) + 1 : 0, 0, k); });
  return o; };
const nascoste = () => UI.edit ? (LAYOUT.home?.hidden || []) : [...new Set([...(LAYOUT.home?.hidden || []), ...(utenteCfg().homeHidden || [])])];
/** schede della Home (per le scelte per persona in Impostazioni) */
export const schedeHome = () => Object.entries(SCHEDE()).map(([k, v]) => [k, v[0]]);
/** schede della Home come blocchi pronti di 👁️ Colpo d'occhio: [chiave, titolo, disegno] */
export const blocchiHome = () => Object.entries(SCHEDE()).map(([k, v]) => [k, v[0], v[1]]);
function attrezzi(k, html, i, n) {
  const off = nascoste().includes(k), cfg = SCHEDE()[k][2], nome = SCHEDE()[k][0];
  /* ↔ larghezza e ↕ altezza (0.8.12, misure.js); per il saluto ↕ cambia la sua misura (Piccolo, Medio, Grande) */
  const mis = pulsantiMisura("home", k, html ? larghezzaDi(html) : 1, nome, k === "riepilogo" ? { alto: MIS()[misuraCasa()], altoAct: "salGiro" } : {});
  const bar = `<div class="hct1"><b>${esc(nome)}</b>${vuota(html) ? ` <span class="tag hv1" title="${esc(t("Non ha niente da mostrare: con «Nascondi le schede vuote» acceso, fuori da ✏️ Modifica non si vede", "Nothing to show: with «Hide empty cards» on, it's hidden outside ✏️ Edit"))}">${t("vuota", "empty")}</span>` : ""}<span class="grow"></span>${cfg ? `<button data-act="${cfg}" title="${t("Impostazioni", "Settings")}">⚙️</button>` : ""}${mis}
    <button data-act="hcMove" data-id="${k}" data-v="-1" ${i === 0 ? "disabled" : ""}>▲</button><button data-act="hcMove" data-id="${k}" data-v="1" ${i === n - 1 ? "disabled" : ""}>▼</button>
    <button data-act="hcHide" data-id="${k}">${off ? "👁 " + t("Mostra", "Show") : "🙈 " + t("Nascondi", "Hide")}</button></div>`;
  if (!html) html = card("", `<div class="small muted">${t("Niente da mostrare per ora.", "Nothing to show right now.")}</div>`);
  html = conMisura("home", k, html);
  return html.replace(/<section class="card([^"]*)"/, `<section class="card$1 hc1 ${off ? "off" : ""}" data-tri="${k}"`).replace(/(<section[^>]*>)/, `$1${bar}`);
}
Object.assign(ACT, {
  hcMove: el => { const k = el.dataset.id, d = +el.dataset.v; cambia(l => { const o = ordine(), i = o.indexOf(k), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; l.home = { ...(l.home || {}), order: o }; }); },
  hcHide: el => { const k = el.dataset.id; cambia(l => { const h = new Set(l.home?.hidden || []); h.has(k) ? h.delete(k) : h.add(k); l.home = { ...(l.home || {}), hidden: [...h] }; }); },
});
function pagina() {
  const S1 = SCHEDE(), o = ordine();
  const corpo = UI.edit ? o.map((k, i) => attrezzi(k, S1[k][1](), i, o.length)).join("") : o.filter(k => !nascoste().includes(k)).map(k => { const h = S1[k][1](); return nascondiVuote() && vuota(h) ? "" : conMisura("home", k, h); }).join("");
  return `<div class="g g3" ${UI.edit ? `data-tr="home"` : ""}>${benvenuto()}${novitaHome()}${corpo}${UI.edit && isAdmin() ? `<section class="card span3">${`<button class="add1 wide1" data-act="hlNew"><span>＋</span>${t("Nuova scheda con i dispositivi che vuoi", "New card with any devices")}</button>`}
      <p class="small muted" style="margin:10px 0 0;line-height:1.45">✋ ${t("Per cambiare l'ordine trascina: le schede dalla loro barra arancione, le stanze, le scene, le persone e le pagine del menu (anche sul telefono, tra la barra in basso e «Altro»). Col dito tieni premuto un attimo, poi sposta. Dopo ogni spostamento puoi toccare «Annulla».", "To change the order, drag: cards by their orange bar, rooms, scenes, people and the menu pages (on the phone too, between the bottom bar and «More»). With a finger, press and hold for a moment, then move. After each move you can tap «Undo».")}</p>
      <p class="small muted" style="margin:8px 0 0;line-height:1.45">📐 ${t("Sulla barra di ogni scheda ↔ cambia la larghezza (Stretta, Media, Larga: le strette si mettono una accanto all'altra) e ↕ l'altezza (Compatta: più bassa, il resto scorre dentro). Si trascinano anche di lato.", "On each card's bar ↔ changes the width (Narrow, Medium, Wide: narrow cards sit side by side) and ↕ the height (Compact: shorter, the rest scrolls inside). They can be dragged sideways too.")}</p>
      <div class="li hv1r"><span class="ic">🫥</span><div class="tx"><b>${t("Nascondi le schede vuote", "Hide empty cards")}</b><span>${t("Agenda, Faccende, Scadenze, Liste, Avvisi e Raccolta spariscono quando non hanno niente da mostrare e tornano da sole. Qui in ✏️ Modifica si vedono sempre, con «vuota». Vale per tutta la casa.", "Agenda, Chores, Deadlines, Lists, Alerts and Collection disappear when they have nothing to show and come back by themselves. Here in ✏️ Edit they always show, marked «empty». It applies to the whole home.")}</span></div>
        <button class="sw ${nascondiVuote() ? "on" : ""}" data-act="hmVuote" aria-pressed="${nascondiVuote()}" aria-label="${t("Nascondi le schede vuote", "Hide empty cards")}"><i></i></button></div>
      ${sceltePagina("home") ? `<button class="btn sm" data-act="msReset" data-p="home" style="margin-top:10px">↺ ${t("Torna alle misure di partenza", "Back to the default sizes")}</button>` : ""}</section>` : ""}${aggiungiHome()}</div>`;
}

page("home", { title: "Home", short: "Home", icon: "🏠", order: 0, editable: true, render: pagina });

/* ---------- trascina e sposta (✏️ Modifica, trascina.js) ---------- */
/** schede della Home: si prendono dalla loro barra (quella con ▲▼) */
TRASCINA.home = { maniglia: ".hct1", nome: k => SCHEDE()[k]?.[0] || k,
  salva: ({ ids }) => cambia(l => { l.home = { ...(l.home || {}), order: riordina(ordine(), ids) }; }) };
/** stanze: solo dentro lo stesso piano (il piano viene da Home Assistant) */
TRASCINA.stanze = { gruppo: true, nome: a => AREAS[a]?.name || a,
  puo: (da, a) => da === a || t("Le stanze si spostano solo nel loro piano: il piano si cambia in Home Assistant (Impostazioni → Aree).", "Rooms move only within their floor: the floor is set in Home Assistant (Settings → Areas)."),
  salva: ({ ids }) => cambia(l => { l.areaOrder = riordina(areasSorted(true), ids); }) };
/** scene del saluto */
TRASCINA.scene = { nome: nm, salva: ({ ids }) => salvaOrdine("scene", scene(), ids) };
/** dispositivi e sensori di una scheda libera */
TRASCINA.hl = { nome: nm, salva: ({ a, ids }) => cardsSet(L => { const c = L.find(x => x.id === a); if (c) c.items = riordina(c.items || [], ids); }) };
