// 🧪 Prova della 🕸️ mappa della rete (0.8.29, #44) sul finto Home Assistant: ZHA (1 coordinatore, 3 router, 12 terminali, 2 che non rispondono),
// Zigbee2MQTT con la networkmap (nduja_dashboard/zigbee_mappa), FRITZ!Box con un ripetitore e 15 dispositivi Wi-Fi, UniFi con 2 access point.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/rete_mappa.mjs [cartella]
// Variabili: L=1 tema chiaro; W/H dimensioni (1280 × 900); LS='{"mockNoAdmin":"1"}' altre chiavi del finto Home Assistant.
import { chromium } from "playwright-core";
import { mkdirSync } from "fs";
const [,, OUT = "/tmp/rete-mappa"] = process.argv;
mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1280), H = +(process.env.H || 900), TEL = W < 700;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1), ...(TEL ? { hasTouch: true } : {}) });
const p = await ctx.newPage();
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
p.on("console", m => { if (m.type() === "error" && !/404|ERR_TUNNEL|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text()); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };
const pausa = ms => p.waitForTimeout(ms);
const suf = (process.env.L ? "-chiaro" : "") + (TEL ? "-tel" : W < 1100 ? "-tab" : "");
let f;
const foto = async (nome, sel) => { const el = sel ? await f.$(sel) : null;
  if (el) await el.screenshot({ path: `${OUT}/${nome}${suf}.png` });
  else await p.screenshot({ path: `${OUT}/${nome}${suf}.png`, fullPage: true });
  console.log("  📸", nome + suf); };
const V = (fn, arg) => f.evaluate(fn, arg);

await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
await p.evaluate(([light, ls]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(JSON.parse(ls || "{}"))) localStorage.setItem(k, v); }, [process.env.L || "", process.env.LS || ""]);
await p.reload(); await pausa(2500);
f = p.frames()[1];
await V(() => location.hash = "rete"); await pausa(1800);

/* --- la vista Elenco della 0.8.24 funziona ancora --- */
const schedeZb = await V(() => [...document.querySelectorAll(".zb1")].length);
ok(schedeZb === 2, `due schede Zigbee (ZHA e Zigbee2MQTT): ${schedeZb}`);
ok(await V(() => document.querySelectorAll(".zb1 .zb1r").length >= 10), "Elenco Zigbee con le righe dei dispositivi");
ok(await V(() => document.querySelectorAll('[data-act="mpVista"][data-k="zb:zha"]').length === 2), "interruttore Elenco / Mappa nella scheda ZHA");
ok(await V(() => document.querySelectorAll('[data-act="mpVista"][data-k="wifi"]').length === 2), "interruttore Elenco / Mappa nella scheda Wi-Fi");

/* --- ZHA in mappa --- */
await f.click('[data-act="mpVista"][data-k="zb:zha"][data-v="mappa"]'); await pausa(700);
const zha = await V(() => { const c = document.querySelector('[data-act="mpVista"][data-k="zb:zha"]').closest(".zb1"), m = c.querySelector(".mp1");
  const nodo = n => [...c.querySelectorAll(".mp1x b")].find(b => b.textContent === n)?.closest(".mp1i");
  const padre = n => nodo(n)?.parentElement.closest(".mp1i")?.querySelector(".mp1x b")?.textContent;
  return { c: !!m, n: c.querySelectorAll(".mp1i").length, rad: m?.querySelector(".mp1x b")?.textContent, pG: padre("Ripetitore garage"), pT: padre("Termometro esterno"), pF: padre("Sensore finestra bagno"),
    pB: padre("Termometro bagno"), ko: c.querySelectorAll(".mp1i.mp1q-ko").length, lab: nodo("Ripetitore garage")?.querySelector(".mp1l em")?.textContent, zb: c.querySelectorAll(".mp1i.mp1t-zb").length }; });
ok(zha.c && zha.n === 16, `ZHA: albero con coordinatore + 15 dispositivi (${zha.n})`);
ok(zha.rad === "Chiavetta Zigbee", "ZHA: radice = coordinatore");
ok(zha.pG === "Presa lavatrice", `ZHA: il ripetitore del garage è attaccato alla presa lavatrice (LQI 96/98, meglio che al coordinatore a 40): ${zha.pG}`);
ok(zha.pT === "Ripetitore garage", `ZHA: il termometro esterno sotto il ripetitore del garage: ${zha.pT}`);
ok(zha.pF === "Presa lavatrice" && zha.pB === "Presa TV", `ZHA: i terminali sotto il loro router (${zha.pF}, ${zha.pB})`);
ok(zha.ko === 2, `ZHA: 2 linee grigie per chi non risponde (${zha.ko})`);
ok(/LQI 9[68]/.test(zha.lab || ""), `ZHA: sulla linea il segnale tra i due (${zha.lab})`);
ok(zha.zb === 15, "ZHA: linee tratteggiate Zigbee");
await foto("10-zha-mappa", ".zb1");

/* chiudi e apri un ramo */
await f.click('.zb1 [data-act="mpApri"][data-k="zb:zha|dev_zha_ripetitore_garage"]'); await pausa(400);
ok(await V(() => ![...document.querySelectorAll(".zb1 .mp1x b")].some(b => b.textContent === "Movimento giardino")), "ramo chiuso: i figli del ripetitore spariscono");
ok(await V(() => document.querySelector('.zb1 [data-act="mpApri"][data-k="zb:zha|dev_zha_ripetitore_garage"]').textContent.trim() === "+4"), "sul ramo chiuso «+4»");
await f.click('.zb1 [data-act="mpApri"][data-k="zb:zha|dev_zha_ripetitore_garage"]'); await pausa(400);
ok(await V(() => [...document.querySelectorAll(".zb1 .mp1x b")].some(b => b.textContent === "Movimento giardino")), "ramo riaperto");

/* solo problemi e cerca */
await f.click('.zb1 [data-act="mpSolo"][data-k="zb:zha"]'); await pausa(400);
const solo = await V(() => [...document.querySelector(".zb1").querySelectorAll(".mp1x b")].map(b => b.textContent));
ok(solo.includes("Sensore allagamento cantina") && solo.includes("Termometro esterno") && !solo.includes("Presa TV") && solo.includes("Ripetitore garage"), `solo problemi: i problemi e la strada fino al coordinatore (${solo.length})`);
await foto("11-zha-problemi", ".zb1");
await f.click('.zb1 [data-act="mpSolo"][data-k="zb:zha"]'); await pausa(300);
await f.fill('.zb1 [data-mpq="zb:zha"]', "termo"); await pausa(500);
const cerca = await V(() => [...document.querySelector(".zb1").querySelectorAll(".mp1x b")].map(b => b.textContent));
ok(cerca.filter(n => /termo/i.test(n)).length === 4 && !cerca.includes("Sensore porta ingresso"), `cerca «termo»: ${cerca.filter(n => /termo/i.test(n)).length} (3 termometri e la valvola del termosifone) e i loro genitori`);
ok(await V(() => document.activeElement?.dataset?.mpq === "zb:zha"), "la casella di ricerca resta attiva mentre scrivo");
await f.fill('.zb1 [data-mpq="zb:zha"]', ""); await pausa(300);

/* tocco sul nome: la scheda del dispositivo */
await f.click('.zb1 .mp1x[data-k="dev_zha_presa_tv"]'); await pausa(600);
ok(await V(() => /Presa TV/.test(document.querySelector("#sheet")?.textContent || "") && document.body.classList.contains("sheet-open") || /Presa TV/.test(document.querySelector("#sheet h3")?.textContent || "")), "tocco sul nome → scheda del dispositivo");
await V(() => document.querySelector('#sheet [data-act="sheetClose"]')?.click()); await pausa(400);

/* aggiorna mappa (ZHA) */
await V(() => document.querySelector('.zb1 [data-act="zbAggMappa"][data-r="zha"]').click());
let inCorso = false; for (let i = 0; i < 20 && !inCorso; i++) { await pausa(50); inCorso = await V(() => !!document.querySelector('[data-act="zbAggMappa"][data-r="zha"]')?.disabled); }
ok(inCorso, "Aggiorna mappa: in corso");
await pausa(2500);
ok(await V(() => !document.querySelector('[data-act="zbAggMappa"][data-r="zha"]')?.disabled), "Aggiorna mappa: finito");

/* la scelta si ricorda */
ok(await V(() => localStorage.getItem("nduja_rtVista:zb:zha") === "mappa"), "la scelta Mappa resta su questo dispositivo");

/* --- Zigbee2MQTT --- */
const kz = await V(() => [...document.querySelectorAll('[data-act="mpVista"]')].map(b => b.dataset.k).find(k => k.startsWith("zb:z2m")));
await f.click(`[data-act="mpVista"][data-k="${kz}"][data-v="mappa"]`); await pausa(900);
const z2m = await V(k => { const c = document.querySelector(`[data-act="mpVista"][data-k="${k}"]`).closest(".zb1");
  const nodo = n => [...c.querySelectorAll(".mp1x b")].find(b => b.textContent === n)?.closest(".mp1i");
  const padre = n => nodo(n)?.parentElement.closest(".mp1i")?.querySelector(".mp1x b")?.textContent;
  return { n: c.querySelectorAll(".mp1i").length, pS: padre("Sensore porta garage"), pV: padre("Vibrazione lavatrice"), pP: padre("Presa studio"), ko: c.querySelectorAll(".mp1i.mp1q-ko").length }; }, kz);
ok(z2m.n === 6, `Z2M: coordinatore + 5 dispositivi (${z2m.n})`);
ok(z2m.pS === "Presa studio" && z2m.pV === "Luce scale", `Z2M: terminali sotto i router della networkmap (${z2m.pS}, ${z2m.pV})`);
ok(z2m.pP === "Zigbee2MQTT Bridge", `Z2M: router sotto il coordinatore (${z2m.pP})`);
ok(z2m.ko === 1, "Z2M: il pulsante della cucina non risponde (linea grigia)");
await foto("12-z2m-mappa", ".zb1 >> nth=1");

/* --- Wi-Fi --- */
await f.click('[data-act="mpVista"][data-k="wifi"][data-v="mappa"]'); await pausa(800);
const wf = await V(() => { const c = document.querySelector(".rt1map"); if (!c) return null;
  const alberi = [...c.querySelectorAll(".mp1")];
  const nodo = (a, n) => [...a.querySelectorAll(".mp1x b")].find(b => b.textContent === n)?.closest(".mp1i");
  const padre = (a, n) => nodo(a, n)?.parentElement.closest(".mp1i")?.querySelector(".mp1x b")?.textContent;
  const F = alberi[0], U = alberi[1];
  return { alberi: alberi.length, fN: F.querySelectorAll(".mp1i").length, rad: F.querySelector(".mp1x b")?.textContent, rip: padre(F, "Lavatrice"), rr: padre(F, "FRITZ!Repeater"),
    lanRip: nodo(F, "FRITZ!Repeater")?.querySelector(".mp1l em")?.textContent, wl: F.querySelectorAll(".mp1i.mp1t-wl").length, wlN: [...F.querySelectorAll(".mp1i.mp1t-wl")].map(x => x.querySelector(".mp1x b").textContent).join(","), lan: F.querySelectorAll(".mp1i.mp1t-lan").length,
    lab5: nodo(F, "Pixel demo")?.querySelector(".mp1l em")?.textContent,
    uRad: U?.querySelector(".mp1x b")?.textContent, uAp: padre(U, "Portatile mansarda"), uLab: nodo(U, "Portatile mansarda")?.querySelector(".mp1l em")?.textContent,
    uRed: nodo(U, "Sensore aria")?.classList.contains("mp1q-r"), uGreen: nodo(U, "Telefono di Pino")?.classList.contains("mp1q-g"), uWired: nodo(U, "Desktop ufficio")?.classList.contains("mp1t-lan"),
    span3: c.classList.contains("span3") }; });
ok(!!wf && wf.alberi === 2, `Wi-Fi: due alberi, FRITZ!Box e UniFi (${wf?.alberi})`);
ok(wf.rad === "FRITZ!Box 7590", `Wi-Fi FRITZ: radice = il modem (${wf.rad})`);
ok(wf.rr === "FRITZ!Box 7590" && wf.rip === "FRITZ!Repeater", `Wi-Fi FRITZ: ripetitore sotto il router, la lavatrice sotto il ripetitore (${wf.rr}, ${wf.rip})`);
ok(/^LAN/.test(wf.lanRip || ""), `Wi-Fi FRITZ: ripetitore via cavo (${wf.lanRip})`);
ok(wf.wl >= 15, `Wi-Fi FRITZ: almeno 15 linee senza fili tratteggiate (${wf.wl}: ${wf.wlN})`);
ok(wf.lab5 === "5 GHz", `Wi-Fi FRITZ: banda dal nome della rete «CasaDemo-5G» (${wf.lab5})`);
ok(wf.uRad === "UniFi" && wf.uAp === "AP mansarda", `Wi-Fi UniFi: access point dal MAC (${wf.uRad} → ${wf.uAp})`);
ok(/^6 GHz → 1,2 Gbit\/s$/.test(wf.uLab || ""), `Wi-Fi UniFi: banda e velocità sulla linea (${wf.uLab})`);
ok(wf.uRed && wf.uGreen, "Wi-Fi UniFi: rosso il lento (24 Mbit/s), verde il veloce");
ok(wf.uWired, "Wi-Fi UniFi: il desktop via cavo");
ok(wf.span3, "Wi-Fi: la mappa prende tutta la larghezza");
await foto("20-wifi-mappa", ".rt1map");

/* ✏️ sposta a mano e nascondi (amministratori) */
await V(async () => { const c = await import("./js/core.js"); c.UI.edit = !c.UI.edit; c.render(true); }); await pausa(600);
const conEd = await V(() => document.querySelectorAll('.rt1map [data-act="mpSposta"]').length);
if (conEd) {
  await f.click('.rt1map [data-act="mpSposta"][data-id="device_tracker.robot_wifi"]'); await pausa(500);
  await f.click('#sheet [data-act="mpSotto"][data-v="fritz.box"]'); await pausa(800);
  const pR = await V(() => { const F = document.querySelector(".rt1map .mp1"); return [...F.querySelectorAll(".mp1x b")].find(b => b.textContent === "Robot aspirapolvere")?.closest(".mp1i").parentElement.closest(".mp1i").querySelector(".mp1x b").textContent; });
  ok(pR === "FRITZ!Box 7590", `✏️ spostato a mano sotto il router (${pR})`);
  await f.click('.rt1map [data-act="mpSposta"][data-id="device_tracker.frigo_wifi"]'); await pausa(500);
  await f.click('#sheet [data-act="mpNascondi"]'); await pausa(800);
  ok(await V(() => ![...document.querySelectorAll(".rt1map .mp1x b")].some(b => b.textContent === "Frigorifero")), "✏️ nascosto dalla mappa");
  await V(async () => { const c = await import("./js/core.js"); c.UI.edit = !c.UI.edit; c.render(true); }); await pausa(500);
} else ok(false, "✏️ non trovo il pulsante di modifica");
/* ⚙️ scelte */
await f.click('.rt1map [data-act="mpCfg"]'); await pausa(500);
ok(await V(() => document.querySelectorAll('#sheet [data-chg="mpNum"]').length === 4), "⚙️ soglie di velocità e segnale");
await foto("21-wifi-scelte", "#sheet");
await V(() => document.querySelector('#sheet [data-act="sheetClose"]')?.click()); await pausa(400);

/* larghezza: niente scorrimento orizzontale sul telefono */
if (TEL) {
  const sc = await V(() => [...document.querySelectorAll(".mp1w")].map(w => w.scrollWidth - w.clientWidth));
  ok(sc.every(x => x <= 2), `telefono: niente scorrimento orizzontale (${sc.join(", ")})`);
  ok(await V(() => document.documentElement.scrollWidth <= innerWidth + 1), "telefono: la pagina non scorre di lato");
}
await foto("30-pagina", null);

/* senza integrazione del router: la riga «come averla» */
await p.evaluate(() => { localStorage.setItem("mockNoWifiMappa", "1"); });
console.log(`\n${errori ? "✗ " + errori + " errori della pagina" : "✓ nessun PAGEERR"}`);
if (errori) falliti++;
console.log(falliti ? `\n✗ ${falliti} controlli falliti` : "\n✓ tutto a posto");
await b.close();
process.exit(falliti ? 1 : 0);
