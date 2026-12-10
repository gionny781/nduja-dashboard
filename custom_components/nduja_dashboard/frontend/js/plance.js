/* 🧭 Cambia plancia (0.8.24): in alto, accanto al tema, l'elenco delle plance di Home Assistant (get_panels, che funziona anche per chi
   non è amministratore): le plance Lovelace, la Mappa, l'Energia, la Cronologia… tranne 'Nduja. Toccandone una ci si va con la navigazione
   interna di Home Assistant (niente ricarica, anche nell'app per iPhone e Android). Si nasconde per dispositivo in ⚙️ (sGet "plance" = "0"). */
import { ACT, VISTE, UI, t, LOC, esc, ws, cached, openSheet, closeSheet, render, sGet, sSet, apriHA, isAdmin, ESEMPIO } from "./core.js";

/** il pulsante si vede su questo dispositivo? (di partenza sì, non nell'app 'Nduja per iPhone, che non ha le plance di Home Assistant) */
export const planceAcceso = () => sGet("plance") !== "0" && !window.NDUJA_APP;
const NOSTRO = "nduja";
/* pannelli che sono plance da guardare; quelli di configurazione restano fuori */
const TIPI = ["lovelace", "map", "energy", "history", "logbook", "calendar", "todo", "media-browser", "iframe", "custom"];
const NOMI = () => ({ lovelace: t("Panoramica", "Overview"), map: t("Mappa", "Map"), energy: t("Energia", "Energy"), history: t("Cronologia", "History"),
  logbook: t("Registro", "Logbook"), calendar: t("Calendario", "Calendar"), todo: t("Liste", "To-do lists"), "media-browser": "Media" });
const ICONE = { map: "🗺️", energy: "⚡", history: "📈", logbook: "📜", calendar: "📅", todo: "✅", "media-browser": "🎵", iframe: "🌐", custom: "🧩" };
/* qualche icona mdi delle plance, per non vederle tutte uguali */
const MDI = [[/home|house/, "🏠"], [/tablet|cellphone|phone/, "📱"], [/view-dashboard|monitor-dashboard|dashboard/, "🧭"], [/lightbulb|lamp/, "💡"], [/thermometer|thermostat|fire|radiator/, "🌡️"],
  [/flash|lightning|solar|battery/, "⚡"], [/cctv|camera|cctv/, "📷"], [/shield|security|lock/, "🛡️"], [/car|garage/, "🚗"], [/chef|food|kitchen|silverware/, "🍳"], [/music|speaker|television|tv/, "📺"],
  [/robot/, "🤖"], [/flower|leaf|sprout|tree/, "🌿"], [/weather|cloud|sun/, "⛅"], [/heart/, "❤️"], [/chart|graph/, "📊"], [/tools|wrench|cog/, "🛠️"]];
const icona = p => { const i = String(p.icon || ""); const m = MDI.find(([re]) => re.test(i)); return m ? m[1] : ICONE[p.component_name] || (p.url_path === "lovelace" ? "🏠" : "🧭"); };
/** titolo leggibile: le plance di sistema hanno come titolo una chiave di traduzione («map», «energy»…) */
const titolo = p => NOMI()[p.component_name] && (!p.title || p.title === p.component_name || /^(state_badge|panel\.)/.test(p.title) || p.title === p.url_path) ? NOMI()[p.component_name] : p.title || NOMI()[p.component_name] || p.url_path;

const elenco = () => cached("plance", 10 * 60000, () => ws({ type: "get_panels" }).then(P => {
  const L = Object.values(P || {}), noi = L.find(p => p.url_path === NOSTRO);
  const voci = L.filter(p => p.url_path !== NOSTRO && TIPI.includes(p.component_name) && (!p.require_admin || isAdmin()) && (p.component_name !== "lovelace" || p.title || p.url_path === "lovelace"))
    .map(p => ({ url: p.url_path, nome: titolo(p), ic: icona(p), tipo: p.component_name }));
  voci.sort((a, b) => (b.url === "lovelace") - (a.url === "lovelace") || (b.tipo === "lovelace") - (a.tipo === "lovelace") || a.nome.localeCompare(b.nome, LOC));
  return { voci, noi: noi?.title || "'Nduja" };
}).catch(e => ({ errore: e?.message || e?.code || "?", voci: [] })));

function scheda() {
  const L = elenco();
  return `<div class="sh-head"><div><h3>🧭 ${t("Cambia plancia", "Switch dashboard")}</h3><div class="small muted">${t("Le plance di Home Assistant", "Home Assistant's dashboards")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    ${!L ? `<div class="small muted">${t("Carico l'elenco…", "Loading the list…")}</div>` : L.errore ? `<div class="empty">${t("Home Assistant non ha dato l'elenco delle plance.", "Home Assistant didn't give the list of dashboards.")}</div>`
      : L.voci.length ? `<div class="pl2l">${L.voci.map(p => `<button class="pk1" data-act="plVai" data-id="${esc(p.url)}"><span class="ic">${p.ic}</span><span class="tx"><b>${esc(p.nome)}</b><small>/${esc(p.url)}</small></span><span class="st">›</span></button>`).join("")}</div>`
      : `<div class="empty">${t("Oltre a 'Nduja non ci sono altre plance.", "There are no dashboards besides 'Nduja.")}</div>`}
    ${L && !L.errore ? `<p class="small muted pl2t">↩️ ${t(`Per tornare: menu di Home Assistant (☰ in alto a sinistra, o la barra laterale) → «${esc(L.noi)}».`, `To come back: Home Assistant's menu (☰ top left, or the sidebar) → «${esc(L.noi)}».`)}</p>` : ""}
    <p class="small muted">${t("Il pulsante 🧭 si nasconde su questo dispositivo in ⚙️ Impostazioni → Questo dispositivo.", "Hide the 🧭 button on this device in ⚙️ Settings → This device.")}</p>`;
}
ACT.plance = () => { openSheet(scheda); };
ACT.plVai = el => { const u = el.dataset.id; closeSheet(); if (ESEMPIO) return apriHA("/" + u); setTimeout(() => apriHA("/" + u), 60); };
ACT.planceSet = el => { sSet("plance", el.dataset.v); render(true); };
/** il pulsante nella striscia in alto (core.js, accanto al tema) */
VISTE.plancePill = () => planceAcceso() && UI.page ? `<button class="pillv th1" data-act="plance" title="${esc(t("Cambia plancia", "Switch dashboard"))}" aria-label="${esc(t("Cambia plancia", "Switch dashboard"))}">🧭</button>` : "";
