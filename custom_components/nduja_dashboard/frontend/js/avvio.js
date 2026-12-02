/* 'Nduja Dashboard — 🚀 Apri 'Nduja all'avvio (0.8.5, #8), in ⚙️ Impostazioni.
   'Nduja è un pannello della barra laterale; Home Assistant all'apertura mostra invece la dashboard predefinita, che si sceglie
   (strade documentate di Home Assistant):
   - per tutti: Impostazioni → Dashboard → menu ⋮ della dashboard → «Imposta come predefinita» (amministratori);
   - per sé: Profilo → Aspetto → Dashboard (anche chi non è amministratore).
   In quegli elenchi Home Assistant mette le sue dashboard e quelle di Lovelace (anche nascoste dalla barra), non i pannelli come 'Nduja
   (verificato nel frontend 2026.2). Perché 'Nduja ci sia la plancia crea, con un tocco, una dashboard «pagina web» (come Impostazioni → Dashboard →
   ＋ Aggiungi dashboard → Pagina web) di nome «'Nduja», a tutto schermo, che apre /api/nduja_dashboard/apri: un indirizzo che non cambia
   con gli aggiornamenti e porta alla plancia installata (__init__.py, NdujaApriView). Si toglie con un tocco.
   Echo Show: Amazon non permette di fissare una pagina web nella home di Alexa; i passi per Silk sono nel manuale. */
import { ACT, UI, t, esc, ws, toast, render, isAdmin, cached, uncache, myHA, linkBtn, sicuro, ESEMPIO } from "./core.js";

export const URL_APRI = "/api/nduja_dashboard/apri";
const PATH = "nduja-avvio";
const LAVORO = { on: false, err: "" };

/** la dashboard «'Nduja» creata dalla plancia, se c'è: { id, url_path, … } | null | undefined (sto guardando) */
const dashboard = () => ESEMPIO ? null : cached("avvio:dash", 60e3, async () => { try { return ((await ws({ type: "lovelace/dashboards/list" })) || []).find(d => d.url_path === PATH) || null; } catch { return null; } });
/** il nuovo indirizzo c'è? (serve aver riavviato Home Assistant dopo l'aggiornamento alla 0.8.5) */
const indirizzoOk = () => ESEMPIO ? true : cached("avvio:url", 300e3, async () => { const r = await fetch(URL_APRI, { redirect: "manual", cache: "no-store" }); return r.type === "opaqueredirect" || r.ok || (r.status >= 300 && r.status < 400); });

const CONFIG = () => ({ title: "'Nduja", views: [{ title: "'Nduja", path: "nduja", icon: "mdi:chili-hot", type: "panel", cards: [{ type: "iframe", url: URL_APRI, aspect_ratio: "100%" }] }] });

export function avvioCard() {
  const D = dashboard(), adm = isAdmin(), url = indirizzoOk();
  const passi = [
    [t("Solo per te", "Just for you"), t("Profilo (in basso nella barra laterale) → Aspetto → Dashboard → scegli «'Nduja».", "Profile (bottom of the sidebar) → Appearance → Dashboard → choose «'Nduja»."), myHA("profile")],
    ...(adm ? [[t("Per tutti", "For everyone"), t("Impostazioni → Dashboard → menu ⋮ accanto a «'Nduja» → Imposta come predefinita. Ognuno può poi cambiarla per sé dal profilo.", "Settings → Dashboards → ⋮ menu next to «'Nduja» → Set as default. Everyone can still change it for themselves in their profile."), myHA("lovelace_dashboards")]] : []),
  ];
  const stato = ESEMPIO ? `<p class="small muted">${t("Nella casa di esempio non si crea niente in Home Assistant.", "In the sample home nothing is created in Home Assistant.")}</p>`
    : D === undefined ? `<p class="small muted">${t("Controllo…", "Checking…")}</p>`
    : D ? `<div class="li av5ok"><span class="ic">✓</span><div class="tx"><b>${t("Dashboard pronta", "Dashboard ready")}</b><span>${t("Ora sceglila come pagina iniziale:", "Now choose it as the start page:")}</span></div>${adm ? `<button class="btn sm" data-act="avTogli">🗑 ${t("Togli", "Remove")}</button>` : ""}</div>`
    : adm ? (url === false ? `<p class="small av5w">⚠️ ${t("Prima riavvia Home Assistant (Impostazioni → Sistema → ⏻ → Riavvia): serve all'aggiornamento 0.8.5 per questa funzione.", "First restart Home Assistant (Settings → System → ⏻ → Restart): the 0.8.5 update needs it for this feature.")}</p>` : "")
      + `<button class="btn pri" data-act="avCrea" ${LAVORO.on || url === false ? "disabled" : ""}>${LAVORO.on ? "⏳ " + t("Creo…", "Creating…") : "🌶️ " + t("Crea la dashboard «'Nduja»", "Create the «'Nduja» dashboard")}</button>
        <p class="small muted" style="margin:6px 0 0">${t("È una dashboard «pagina web» di Home Assistant che mostra 'Nduja a tutto schermo. Non tocca le altre dashboard e si toglie con un tocco.", "It's a Home Assistant «webpage» dashboard that shows 'Nduja full screen. It doesn't touch your other dashboards and is removed with one tap.")}</p>`
    : `<p class="small muted">${t("Serve un amministratore: in ⚙️ Impostazioni tocca «Crea la dashboard «'Nduja»». Poi puoi sceglierla dal tuo profilo.", "An administrator is needed: in ⚙️ Settings tap «Create the «'Nduja» dashboard». Then you can choose it in your profile.")}</p>`;
  return `<section class="card av5"><div class="ch"><h2>🚀 ${t("Apri 'Nduja all'avvio", "Open 'Nduja at start-up")}</h2></div>
    <p class="small muted" style="margin:0 0 10px;line-height:1.45">${t("Così aprendo Home Assistant vedi subito la plancia, senza passare dalla barra laterale. In Home Assistant la pagina iniziale è una dashboard: 'Nduja ne crea una tutta sua.", "This way, when you open Home Assistant you see the dashboard straight away, without going through the sidebar. In Home Assistant the start page is a dashboard: 'Nduja creates one of its own.")}</p>
    ${stato}${LAVORO.err ? `<p class="small av5w">⚠️ ${esc(LAVORO.err)}</p>` : ""}
    ${D || !adm ? `<div class="stack" style="margin-top:8px">${passi.map(([titolo, tx, l]) => `<div class="li av5p"><div class="tx"><b>${titolo}</b><span>${tx}</span></div>${linkBtn(t("Apri", "Open"), l)}</div>`).join("")}</div>` : ""}
    <p class="small muted" style="margin:10px 0 0;line-height:1.45">${t("La scelta vale per l'utente, non per il dispositivo: per un tablet a muro diverso dagli altri usa un utente apposta. Sull'Echo Show la plancia si apre da Silk: i passi sono nel manuale.", "The choice is per user, not per device: for a wall tablet that differs from the others, use a dedicated user. On Echo Show the dashboard opens in Silk: the steps are in the manual.")}</p></section>`;
}

Object.assign(ACT, {
  avCrea: async () => {
    if (!isAdmin() || LAVORO.on || ESEMPIO) return;
    LAVORO.on = true; LAVORO.err = ""; render();
    try {
      let d = ((await ws({ type: "lovelace/dashboards/list" })) || []).find(x => x.url_path === PATH);
      if (!d) d = await ws({ type: "lovelace/dashboards/create", url_path: PATH, title: "'Nduja", icon: "mdi:chili-hot", show_in_sidebar: false, require_admin: false, mode: "storage" });
      await ws({ type: "lovelace/config/save", url_path: PATH, config: CONFIG() });
      toast("🌶️ " + t("Dashboard «'Nduja» creata: ora sceglila come pagina iniziale", "«'Nduja» dashboard created: now choose it as the start page"));
    } catch (e) { LAVORO.err = t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"); }
    LAVORO.on = false; uncache("avvio:"); render();
  },
  avTogli: async el => {
    if (!isAdmin() || ESEMPIO || !sicuro(el, t("Tocca ancora per toglierla", "Tap again to remove it"))) return;
    try { const d = ((await ws({ type: "lovelace/dashboards/list" })) || []).find(x => x.url_path === PATH); if (d) await ws({ type: "lovelace/dashboards/delete", dashboard_id: d.id });
      toast("🗑 " + t("Dashboard «'Nduja» tolta", "«'Nduja» dashboard removed")); }
    catch (e) { LAVORO.err = t("Non riuscito: ", "Didn't work: ") + (e?.message || e?.code || "?"); }
    uncache("avvio:"); render();
  },
});
