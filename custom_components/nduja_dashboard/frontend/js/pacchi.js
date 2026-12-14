/* 📦 Pacchi in arrivo (0.8.32, #25), negli Avvisi della Home.
   Non c'è un'integrazione ufficiale di Amazon: i pacchi li legge Mail and Packages (HACS, dominio mail_and_packages), che apre la casella
   di posta (IMAP) e conta le email di Amazon e dei corrieri. I suoi sensori li riconosco dalla piattaforma, non dal nome:
     …amazon_packages = pacchi Amazon in arrivo oggi; …<corriere>_delivering = pacchi in consegna oggi con quel corriere (UPS, DHL, GLS…).
   I corrieri che legge sono soprattutto americani ed europei del nord: BRT, SDA e Poste di solito no, Amazon.it e DHL sì (dipende dalle email).
   Avviso: «📦 2 pacchi in arrivo oggi (Amazon 1, DHL 1)», toccandolo l'elenco con i sensori. Si spegne da Avvisi → ⚙️ («pacchi»).
   Senza l'integrazione: niente, solo la voce in «✨ Cosa puoi aggiungere». */
import { S, REG, ACT, VISTE, t, esc, nm, idsDi, openSheet } from "./core.js";
import { funzione } from "./integrazioni.js";

const PL = "mail_and_packages";
const CORRIERI = { ups: "UPS", fedex: "FedEx", dhl: "DHL", usps: "USPS", gls: "GLS", hermes: "Hermes", evri: "Evri", royal: "Royal Mail", auspost: "Australia Post",
  capost: "Canada Post", poczta_polska: "Poczta Polska", inpost_pl: "InPost", inpost: "InPost", dpd_com_pl: "DPD", dpd: "DPD", walmart: "Walmart", post_nl: "PostNL", post_de: "Deutsche Post", post_at: "Post AT" };
const num = id => { const v = parseInt(S[id]?.state, 10); return isNaN(v) || v < 0 ? 0 : v; };
/** i sensori di Mail and Packages che contano pacchi in arrivo oggi: [{ id, chi, n }] */
export function sensoriPacchi() {
  return idsDi("sensor").filter(id => REG[id]?.platform === PL && S[id]).map(id => {
    const k = id.split(".")[1];
    if (/amazon_packages$/.test(k)) return { id, chi: "Amazon", n: num(id) };
    const m = k.match(/^(?:mail_)?(.+?)_delivering$/);
    return m && !/^(packages|zpackages)$/.test(m[1]) ? { id, chi: CORRIERI[m[1]] || m[1].replace(/_/g, " ").toUpperCase(), n: num(id) } : null;
  }).filter(Boolean);
}
export const haPacchi = () => sensoriPacchi().length > 0;
/** avvisi della Home (avvisi.js) */
VISTE.pacchiAvvisi = () => {
  const L = sensoriPacchi().filter(x => x.n > 0), n = L.reduce((s, x) => s + x.n, 0); if (!n) return [];
  const chi = L.map(x => `${x.chi} ${x.n}`).join(", ");
  return [{ k: "pk:" + new Date().toDateString() + ":" + n, ic: "📦", b: n === 1 ? t("1 pacco in arrivo oggi", "1 parcel arriving today") : t(`${n} pacchi in arrivo oggi`, `${n} parcels arriving today`), s: esc(chi), act: "pkDet" }];
};
VISTE.haPacchi = haPacchi;
ACT.pkDet = () => openSheet(() => {
  const L = sensoriPacchi();
  return `<div class="sh-head"><div><h3>📦 ${t("Pacchi in arrivo", "Parcels arriving")}</h3><div class="small muted">${t("Da Mail and Packages, che legge le email dei corrieri.", "From Mail and Packages, which reads the couriers' emails.")}</div></div><button class="x" data-act="sheetClose">×</button></div>
    <div class="stack">${L.map(x => `<button class="li" data-act="more" data-id="${esc(x.id)}"><span class="ic">${x.chi === "Amazon" ? "🛍️" : "🚚"}</span><div class="tx"><b>${esc(x.chi)}</b><span>${esc(nm(x.id))}</span></div><span class="st">${x.n ? `<b>${x.n}</b>` : "0"}</span></button>`).join("")}</div>
    <p class="small muted" style="margin:10px 0 0">${t("I numeri sono quelli delle email di oggi: se un corriere non manda email (o non è tra quelli che Mail and Packages conosce, come BRT o Poste) qui non compare.", "The numbers come from today's emails: if a courier sends no email (or isn't one Mail and Packages knows) it doesn't show here.")}</p>`;
});

/* ================= come averla («✨ Cosa puoi aggiungere», integrazioni.js) ================= */
funzione("pacchi", { pagina: "home", paginaNome: () => t("Home · 🔔 Avvisi", "Home · 🔔 Alerts"), icona: "📦", ord: 61, integ: ["mail_and_packages"],
  titolo: () => t("Pacchi in arrivo negli Avvisi", "Parcels arriving in the Alerts"),
  cosa: () => t("Negli Avvisi della Home «📦 2 pacchi in arrivo oggi (Amazon 1, DHL 1)», letti dalle email di Amazon e dei corrieri.", "In the Home alerts «📦 2 parcels arriving today (Amazon 1, DHL 1)», read from Amazon's and the couriers' emails."),
  passi: () => [t("Ti chiede la casella di posta dove arrivano le email di Amazon e dei corrieri (IMAP: con Gmail e Outlook serve l'accesso con OAuth, la guida spiega come). Scegli i sensori di Amazon e dei corrieri che usi.", "It asks for the mailbox where Amazon's and the couriers' emails arrive (IMAP: Gmail and Outlook need OAuth sign-in, the guide explains how). Pick the Amazon and courier sensors you use."),
    t("Funziona con le email: BRT, SDA e Poste Italiane di solito non sono tra i corrieri che legge.", "It works from emails: some local couriers aren't among the ones it reads.")],
  manca: () => true });
