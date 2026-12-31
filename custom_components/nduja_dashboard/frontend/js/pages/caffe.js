/* ☕ Macchina del caffè (0.8.54, 🧪 Laboratorio): disegno dal vivo, acqua, chicchi, fondi, accensione e i caffè dal telefono.
   La registra laboratorio.js e si scarica solo quando è accesa. Per ora: macchine Philips EP/SM in rete locale con l'integrazione
   Philips HomeID (Marketplace, piattaforma philips_homeid). Le entità si riconoscono dalla chiave (translation_key), mai dal nome.
   Prudenza con i comandi: la macchina può smettere di rispondere se la si interroga troppo, e un comando senza risposta può essere arrivato
   lo stesso. Quindi: un comando alla volta, niente ripetizioni automatiche, e senza conferma lo dico invece di far riprovare.
   Scelte della casa (✏️, amministratori): LAYOUT.caffe = { fondi: dopo quanti fondi avvisare }. */
import { S, REG, DEVICES, ACT, CHG, LAYOUT, UI, t, esc, ok, val, attr, card, svc, toast, isAdmin, idsDi, idsDispositivo, memoGen, sicuro, render, ago } from "../core.js";
import { cambia } from "../edit.js";

if (!document.getElementById("kfcss")) {
  const l = document.createElement("link"); l.id = "kfcss"; l.rel = "stylesheet"; l.href = new URL("../../css/caffe.css", import.meta.url).href; document.head.appendChild(l);
}

/* ---------- le macchine ---------- */
const tk = x => REG[x]?.tk || "";
const macchine = memoGen(() => idsDi("sensor").filter(x => REG[x]?.platform === "philips_homeid" && tk(x) === "espresso_mainstate" && REG[x].device).map(x => {
  const L = idsDispositivo(REG[x].device).filter(y => REG[y]?.platform === "philips_homeid");
  const uno = (dom, k) => L.find(y => y.startsWith(dom + ".") && tk(y) === k) || null;
  return { id: REG[x].device, stato: x, acqua: uno("sensor", "espresso_water_level"), chicchi: uno("sensor", "espresso_bean_level"), fondi: uno("sensor", "espresso_waste_bean"),
    prog: uno("sensor", "espresso_brewing_progress"), calcare: uno("sensor", "espresso_descale_status"), filtro: uno("sensor", "espresso_filter_status"), nFiltro: uno("sensor", "espresso_filter_number"),
    durezza: uno("sensor", "espresso_water_hardness"), riposo: uno("sensor", "espresso_auto_standby_time"), errore: uno("sensor", "espresso_last_error"),
    acc: L.find(y => y.startsWith("switch.")) || null, espresso: uno("button", "espresso_brew_espresso"), lungo: uno("button", "espresso_brew_coffee") };
}));

/* ---------- comando in corso (solo in memoria: vale finché la plancia è aperta) ---------- */
const ATTESA = 150e3, CMD = {};   // device → { k, da, fondi }
const FONDI_DEF = 12;
/* decalcificazione e filtro: percentuale che RESTA, come nell'app Philips (95% = non serve decalcificare). Sotto CURA avviso */
const CURA = 10, FILTRI = 8;   // FILTRI: quanti AquaClean conta la macchina («1/8»)
const maxFondi = () => { const v = +LAYOUT.caffe?.fondi; return v >= 1 && v <= 50 ? Math.round(v) : FONDI_DEF; };
/** toglie il comando quando la macchina ha risposto; dopo ATTESA lo segna «senza conferma» */
function comando(m) {
  const c = CMD[m.id]; if (!c) return null;
  const s = S[m.stato], st = s?.state, dopo = Date.parse(s?.last_changed) > c.da;
  const f = val(m.fondi);
  const fatto = c.k === "on" ? ok(m.stato) && st !== "standby" : c.k === "off" ? st === "standby"
    : (dopo && ["brewing", "action_required", "error"].includes(st)) || (f != null && c.fondi != null && f > c.fondi);
  if (fatto) { delete CMD[m.id]; return null; }
  if (Date.now() - c.da > ATTESA || (dopo && st === "unavailable")) c.muta = true;
  return c;
}
/** quello che si vede: muta (non risponde) | attesa | spenta | pronta | prepara | eroga | aiuto | errore */
function leggi(m) {
  const c = comando(m), st = S[m.stato]?.state;
  let k = !ok(m.stato) ? "muta" : { standby: "spenta", ready: "pronta", brewing: "eroga", processing: "prepara", action_required: "aiuto", suspended: "aiuto", error: "errore", out_of_order: "errore" }[st] || "muta";
  if (c && !c.muta && ["pronta", "spenta"].includes(k)) k = "attesa";
  const viva = k !== "muta", sveglia = viva && st !== "standby";
  const f = viva ? val(m.fondi) : null, p = val(m.prog);
  /* chicchi: a riposo la macchina manda 0 anche col contenitore pieno, e quello 0 resta dopo l'accensione fino al primo caffè.
     Quindi credo a uno 0 solo se è arrivato da accesa, e comunque non blocca i pulsanti: se mancano davvero lo dice lei (0.8.54.3) */
  const nC = sveglia ? val(m.chicchi) : null, daAccesa = Date.parse(S[m.chicchi]?.last_changed) > Date.parse(S[m.acc]?.last_changed) + 60e3;
  /* filtro numero 0 = non montato: niente percentuale e niente avviso */
  const nF = viva ? val(m.nFiltro) : null, pCalc = viva ? val(m.calcare) : null, pFil = viva && nF !== 0 ? val(m.filtro) : null;
  return { ...m, pCalc, pFil, nF, calcKo: pCalc != null && pCalc <= CURA, filKo: pFil != null && pFil <= CURA, k, c, viva, nome: DEVICES[m.id]?.name || t("Macchina del caffè", "Coffee machine"), pAcqua: viva ? val(m.acqua) : null, pChicchi: nC === 0 && !daAccesa ? null : nC,
    nFondi: f, pieni: f != null && f >= maxFondi(), prog1: ["eroga", "prepara"].includes(k) && p != null && p < 100 ? p : null };
}

/* ---------- testi ---------- */
const STATO = () => ({ muta: [t("Non risponde", "Not responding"), "bad"], attesa: [t("Comando inviato", "Command sent"), "info"], spenta: [t("Spenta", "Off"), ""], pronta: [t("Pronta", "Ready"), "ok"],
  prepara: [t("Si prepara", "Getting ready"), "info"], eroga: [t("Sta facendo il caffè", "Brewing"), "warn"], aiuto: [t("Ha bisogno di te", "Needs you"), "warn"], errore: [t("Errore", "Error"), "bad"] });
function frase(v) {
  if (v.k === "muta") return t("È collegata al Wi-Fi ma non risponde? Stacca la spina, aspetta una decina di secondi e riattaccala.", "On Wi-Fi but not responding? Unplug it, wait about ten seconds and plug it back in.");
  if (v.k === "attesa") return { on: t("Si sta accendendo…", "Turning on…"), off: t("Si sta spegnendo…", "Turning off…") }[v.c.k] || t("Aspetto che la macchina parta. Può volerci un minuto o due.", "Waiting for the machine to start. It can take a minute or two.");
  if (v.k === "prepara") return t("Scalda o risciacqua: tra poco è pronta.", "Heating or rinsing: ready shortly.");
  if (v.k === "eroga") return t("Il caffè sta scendendo.", "Your coffee is pouring.");
  if (v.k === "aiuto") return t("Guarda il pannello: di solito manca l'acqua, mancano i chicchi o c'è da svuotare un cassetto.", "Check its panel: usually water or beans are missing, or a tray needs emptying.");
  if (v.k === "errore") return t("La macchina segnala un errore: guarda il suo pannello.", "The machine reports an error: check its panel.");
  if (v.pAcqua === 0) return t("Manca l'acqua.", "Out of water.");
  if (v.pChicchi === 0) return t("Sembra che manchino i chicchi. Se ci sono, vai pure.", "It looks like the beans are out. If there are some, go ahead.");
  return v.k === "pronta" ? t("Metti la tazza e scegli.", "Place your cup and choose.") : t("Se chiedi un caffè si accende da sola.", "Ask for a coffee and it turns on by itself.");
}
const avviso = v => v.c?.muta ? `<div class="note1 kfav">⚠️ ${t("La macchina non ha confermato il comando. Prima di riprovare guarda se è partita lo stesso.", "The machine didn't confirm the command. Before trying again, check whether it started anyway.")}
  <button class="btn sm" data-act="kfOk" data-id="${esc(v.id)}">${t("Ho guardato", "I checked")}</button></div>` : "";

/* ---------- il disegno (nostro): chicchi in alto, serbatoio a destra, tazza che si riempie ---------- */
function disegno(v, cls = "") {
  const a = v.pAcqua == null ? 0 : Math.max(0, Math.min(100, v.pAcqua)), hA = Math.round(92 * a / 100), chicchi = v.pChicchi == null || v.pChicchi > 0;
  const semi = [[88, 31], [101, 27], [114, 32], [127, 28], [140, 32], [95, 38], [108, 39], [121, 38], [134, 39]].map(([x, y], i) => `<g transform="translate(${x} ${y}) rotate(${i * 47 % 180})"><ellipse rx="6" ry="4"/><path d="M-5 0q5 -2.6 10 0"/></g>`).join("");
  return `<svg class="kfd ${v.k} ${cls}" viewBox="0 0 250 236" role="img" aria-label="${esc(v.nome + ": " + STATO()[v.k][0])}">
    <ellipse class="om" cx="124" cy="226" rx="92" ry="7"/>
    <path class="tr" d="M74 20h80l-6 27H80z"/>${chicchi ? `<g class="se">${semi}</g>` : ""}<rect class="tp" x="70" y="13" width="88" height="8" rx="4"/>
    <rect class="sb" x="184" y="66" width="34" height="118" rx="9"/>${v.viva ? `<g class="ac"><rect x="189" y="${178 - hA}" width="24" height="${hA}" rx="4"/>${hA > 8 ? `<path d="M189 ${178 - hA}q6 -4 12 0t12 0v5h-24z"/>` : ""}</g>` : ""}
    <path class="co" d="M46 60a14 14 0 0 1 14-14h108a14 14 0 0 1 14 14v140H46z"/>
    <rect class="pn" x="58" y="58" width="112" height="34" rx="9"/><circle class="sp" cx="73" cy="75" r="5"/>
    <g class="ic"><path d="M92 70h10v5a5 5 0 0 1-10 0zM102 71h2a2 2 0 0 1 0 4h-2"/><path d="M116 67h12v8a6 6 0 0 1-12 0zM128 69h3a2.500 2.500 0 0 1 0 5h-3"/><path d="M149 66q-6 8 0 12q6 -4 0 -12z"/></g>
    ${v.k === "muta" ? `<path class="xx" d="M146 101l12 12M158 101l-12 12"/>` : ""}
    <rect class="va" x="66" y="98" width="96" height="92" rx="8"/><path class="be" d="M97 98h34v13a5 5 0 0 1-5 5h-24a5 5 0 0 1-5-5z"/><path class="bc" d="M106 116h5v6h-5zM117 116h5v6h-5z"/>
    ${v.k === "eroga" ? `<g class="gi"><path d="M108.500 122v52"/><path d="M119.500 122v52"/></g>` : ""}
    <g class="tz"><path class="mn" d="M133 157h6a7 7 0 0 1 0 14h-8"/><path class="tc" d="M94 150h40l-3 27a7 7 0 0 1-7 6h-20a7 7 0 0 1-7-6z"/>${v.k === "eroga" ? `<g clip-path="url(#kfc${cls})"><rect class="li1" x="92" y="154" width="44" height="30"/></g><clipPath id="kfc${cls}"><path d="M97 153h34l-3 23a5 5 0 0 1-5 5h-18a5 5 0 0 1-5-5z"/></clipPath>` : ""}</g>
    ${["eroga", "prepara"].includes(v.k) ? `<g class="va1"><path d="M104 144q-5 -6 0 -12t0 -12"/><path d="M114 144q-5 -6 0 -12t0 -12"/><path d="M124 144q-5 -6 0 -12t0 -12"/></g>` : ""}
    <path class="co" d="M40 194h148v14a12 12 0 0 1-12 12H52a12 12 0 0 1-12-12z"/><path class="gr" d="M70 194h88M82 200h6M98 200h6M114 200h6M130 200h6M146 200h6"/></svg>`;
}

/* ---------- comandi ---------- */
function bottoni(v) {
  const fermo = !["pronta", "spenta"].includes(v.k) || v.c, senza = v.pAcqua === 0;
  const b = (k, x, ic, n) => x && S[x] ? `<button class="btn kfb ${k === "espresso" ? "pri" : ""}" data-act="kfFai" data-id="${esc(v.id)}" data-k="${k}" ${fermo || senza ? "disabled" : ""}>${ic} ${n}</button>` : "";
  return `<div class="kfbb">${b("espresso", v.espresso, "☕", "Espresso")}${b("lungo", v.lungo, "🫖", t("Caffè lungo", "Long coffee"))}</div>`;
}
const accendi = v => { if (!v.acc || !S[v.acc] || !v.viva || ["eroga", "prepara"].includes(v.k)) return ""; const on = S[v.acc].state === "on", no = !!v.c;
  return `<button class="btn sm ${on ? "" : "warm"}" data-act="kfAcc" data-id="${esc(v.id)}" data-k="${on ? "off" : "on"}" ${no ? "disabled" : ""}>⏻ ${on ? t("Spegni", "Turn off") : t("Accendi", "Turn on")}</button>`; };
const manda = (m, k, fn) => {
  if (CMD[m.id]) return;   // un comando alla volta
  const c = CMD[m.id] = { k, da: Date.now(), fondi: val(m.fondi) };
  setTimeout(() => { if (CMD[m.id] === c) render(true); }, ATTESA + 500);
  render(true);
  /* se la chiamata fallisce il comando può essere arrivato lo stesso: resta «senza conferma» */
  fn().catch(() => { if (CMD[m.id] === c) { c.muta = true; render(true); } });
};
const trova = id => macchine().find(m => m.id === id);
Object.assign(ACT, {
  kfFai: el => { const m = trova(el.dataset.id), k = el.dataset.k; if (!m || CMD[m.id] || !m[k]) return;
    if (!sicuro(el, t("La tazza c'è?", "Is the cup there?"))) return;
    manda(m, k, () => svc("button", "press", {}, { entity_id: m[k] })); },
  kfAcc: el => { const m = trova(el.dataset.id), k = el.dataset.k; if (!m || CMD[m.id] || !m.acc) return;
    if (k === "on" && !sicuro(el, t("Può risciacquare: accendo?", "It may rinse: turn on?"))) return;
    manda(m, k, () => svc("switch", k === "on" ? "turn_on" : "turn_off", {}, { entity_id: m.acc })); },
  kfOk: el => { delete CMD[el.dataset.id]; render(true); },
});

/* ---------- la scheda grande ---------- */
const livello = (ic, n, p, txt, cls) => `<div class="kfl ${cls}"><span aria-hidden="true">${ic}</span><div><small>${n}</small><b>${txt}</b>${p != null ? `<span class="bar1"><i style="width:${Math.max(3, Math.min(100, p))}%"></i></span>` : ""}</div></div>`;
function scheda(m) {
  const v = leggi(m), [n, tag] = STATO()[v.k], pc = x => x == null ? "—" : Math.round(x) + "%";
  const min = val(m.riposo), altri = [[t("Durezza dell'acqua", "Water hardness"), m.durezza], [t("Ultimo errore", "Last error"), m.errore]].filter(([, x]) => x && ok(x));
  return `<section class="card span3 kf"><div class="ch"><h2>☕ ${esc(v.nome)} <span class="tag ${tag}">${esc(n)}</span></h2>${accendi(v)}</div>
    <div class="kfg"><div class="kfs">${disegno(v, "g")}</div><div class="kfr">
      <p class="kff">${esc(frase(v))}</p>${v.prog1 != null ? `<span class="bar1 kfp"><i style="width:${Math.max(3, v.prog1)}%"></i></span>` : ""}
      ${avviso(v)}${bottoni(v)}
      <div class="kfll">${livello("💧", t("Acqua", "Water"), v.pAcqua, pc(v.pAcqua), "a " + (v.pAcqua === 0 ? "ko" : ""))}
        ${livello("🫘", t("Chicchi", "Beans"), v.pChicchi, v.viva && v.pChicchi == null ? (v.k === "spenta" ? t("si legge da accesa", "read when on") : t("dopo il primo caffè", "after the first coffee")) : pc(v.pChicchi), "c " + (v.pChicchi === 0 ? "ko" : "") + (v.viva && v.pChicchi == null ? " tx" : ""))}
        ${livello("🗑️", t("Fondi", "Grounds"), v.nFondi == null ? null : v.nFondi / maxFondi() * 100, v.nFondi == null ? "—" : v.pieni ? t(`${v.nFondi} · svuota`, `${v.nFondi} · empty it`) : String(v.nFondi), "f " + (v.pieni ? "ko" : ""))}</div>
      ${v.pCalc != null || v.pFil != null ? `<div class="kfll due">${v.pCalc != null ? livello("🧼", t("Decalcificazione", "Descaling"), v.pCalc, v.calcKo ? t(`${pc(v.pCalc)} · da fare`, `${pc(v.pCalc)} · do it now`) : pc(v.pCalc), "d " + (v.calcKo ? "ko" : "")) : ""}
        ${v.pFil != null ? livello("🌀", t("Filtro", "Filter") + (v.nF >= 1 && v.nF <= FILTRI ? ` ${Math.round(v.nF)}/${FILTRI}` : ""), v.pFil, v.filKo ? t(`${pc(v.pFil)} · cambialo`, `${pc(v.pFil)} · replace it`) : pc(v.pFil), "i " + (v.filKo ? "ko" : "")) : ""}</div>` : ""}
      ${v.viva && min ? `<p class="small muted">⏲️ ${t(`Si spegne da sola dopo ${Math.round(min)} minuti`, `Turns itself off after ${Math.round(min)} minutes`)}</p>` : ""}
      ${v.viva && altri.length ? `<details class="kfx"><summary>${t("Altri valori della macchina", "Other machine values")}</summary><p class="small muted">${t("Così come li manda la macchina: il loro significato non è ancora verificato.", "As sent by the machine: their meaning isn't verified yet.")}</p>${altri.map(([a, x]) => `<div class="row"><span>${esc(a)}</span><b>${esc(S[x].state)}</b></div>`).join("")}</details>` : ""}
      ${!v.viva && S[m.stato]?.last_changed ? `<p class="small muted">${t("Senza risposta: ", "No response: ")}${esc(ago(S[m.stato].last_changed))}</p>` : ""}
    </div></div></section>`;
}
const modifica = () => !UI.edit || !isAdmin() ? "" : card("✏️ " + t("Macchina del caffè", "Coffee machine"), `<label class="fld1"><span>🗑️ ${t("Avvisa di svuotare i fondi quando il numero arriva a", "Tell me to empty the grounds when the number reaches")}</span>
    <input type="number" min="1" max="50" step="1" inputmode="numeric" value="${maxFondi()}" data-chg="kfFondi"></label>
  <p class="small muted" style="margin:6px 2px 0;line-height:1.45">${t(`Da 1 a 50, di partenza ${FONDI_DEF}. È il numero che manda la macchina: sembra salire di uno a ogni caffè.`, `1 to 50, default ${FONDI_DEF}. It's the number sent by the machine: it seems to go up by one with each coffee.`)}</p>`, { cls: "span3" });
CHG.kfFondi = el => { const v = Math.round(+el.value);
  if (!(v >= 1 && v <= 50)) { el.value = maxFondi(); return toast(t("Scrivi un numero da 1 a 50", "Enter a number from 1 to 50"), true); }
  cambia(l => { if (v === FONDI_DEF) delete l.caffe; else l.caffe = { fondi: v }; }, "🗑️ " + v); };

export const pagina = () => `<div class="g g3">${macchine().map(scheda).join("") || card("☕", `<div class="empty">${t("Nessuna macchina del caffè in Home Assistant.", "No coffee machine in Home Assistant.")}</div>`)}${modifica()}</div>`;
/** la scheda piccola della Home */
export const homeCard = () => card("☕ " + t("Caffè", "Coffee"), macchine().map(m => { const v = leggi(m), [n, tag] = STATO()[v.k];
  return `<div class="kfh">${disegno(v, "h")}<div class="kfr"><div class="row"><span class="tag ${tag}">${esc(n)}</span>${v.pieni ? `<span class="tag warn">🗑️ ${t("svuota i fondi", "empty the grounds")}</span>` : ""}${v.calcKo ? `<span class="tag warn">🧼 ${t("decalcifica", "descale")}</span>` : ""}${v.filKo ? `<span class="tag warn">🌀 ${t("cambia il filtro", "replace the filter")}</span>` : ""}</div><p class="kff">${esc(frase(v))}</p>${avviso(v)}${bottoni(v)}</div></div>`; }).join(""), { cls: "kf", link: [t("Apri", "Open"), "caffe"] });
export const attiva = () => macchine().some(m => ["eroga", "aiuto", "errore"].includes(leggi(m).k));
