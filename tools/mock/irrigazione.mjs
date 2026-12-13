// Prova dei programmi dell'irrigazione (0.8.4, #5) sul finto Home Assistant.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/irrigazione.mjs [cartella-per-le-schermate]
// 1) La plancia scrive script e automazioni per i programmi di prova: finiscono in /tmp/nduja-irr-cfg.json, che
//    tools/mock/irrigazione_ha.py fa girare con il Home Assistant vero (pioggia, umidità, stagione, coda, avvisi).
// 2) Controlla che le automazioni si riscrivano quando cambiano le scelte, che si tolgano quando un programma si spegne
//    o si cancella, e la pagina (programmi, prossima partenza, previsione, sospensione, litri, registro, avvisi della Home).
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const DIR = process.argv[2] || "", PORT = process.env.PORT || 8765;
let fallite = 0;
const ok = (c, msg) => { if (!c) fallite++; console.log((c ? "✓ " : "✗ ") + msg); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const oggi = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();

/* i programmi di prova: quattro zone (due valvole, uno switch, una zona Rain Bird), i sensori del terreno, pioggia, avvisi */
export const IRRIG = {
  programmi: [
    { id: "pa", nome: "Mattina", on: true, giorni: [], orari: ["06:00"], pausa: 1,
      zone: [{ id: "valve.orto_gocciolatore", min: 4 }, { id: "switch.zona_siepe", min: 3 }, { id: "switch.rain_bird_sprinkler_2", min: 2 }, { id: "valve.prato_dietro", min: 2 }] },
    { id: "pb", nome: "Sera", on: true, ogni: 2, da: oggi, orari: ["20:00", "21:30"], pausa: 0, zone: [{ id: "switch.zona_siepe", min: 3 }] },
    { id: "pc", nome: "Alba", on: true, giorni: [1, 3, 5], alba: 30, pausa: 30, zone: [{ id: "valve.orto_gocciolatore", min: 10 }] },
    { id: "pd", nome: "Spento", on: false, giorni: [6], orari: ["07:00"], zone: [{ id: "switch.zona_siepe", min: 5 }] },
  ],
  zcfg: { "valve.orto_gocciolatore": { umid: "sensor.umidita_terreno_orto", usa: true, soglia: 60, portata: 4.5 }, "switch.zona_siepe": { umid: "sensor.umidita_terreno_prato", portata: 12 },
    "switch.rain_bird_sprinkler_2": { portata: 6 }, "valve.prato_dietro": { portata: 18 } },
  piog: { sensori: ["binary_sensor.sensore_pioggia"], pluvio: "sensor.stazione_meteo_pioggia_giornaliera", mm: 5, giorni: 1, prevMm: 5 },
  avvisi: { servizi: ["mobile_app_telefono_demo"], alexa: ["media_player.echo_cucina"], eventi: ["parte", "fine", "zona", "zonaFine", "salta", "pioggia"], testi: { parte: "Parte {programma}!" } },
  acqua: { prezzo: 2.1 },
};

async function apri(ls = {}, irrig = IRRIG, w = 1280, h = 1000, pagina = "irrigazione") {
  const p = await b.newPage({ viewport: { width: w, height: h } }), log = [];
  p.on("pageerror", e => { log.push("PAGEERR " + e.message); console.log("PAGEERR", e.message); });
  p.on("console", m => log.push(m.text()));
  await p.goto(`http://localhost:${PORT}/tools/mock/host.html`);
  await p.evaluate(([ls, lay]) => { localStorage.clear(); localStorage.setItem("mockLayout", lay); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); },
    [ls, JSON.stringify({ configured: true, mode: "auto", irrig })]);
  await p.reload(); await p.waitForTimeout(2600);
  const f = p.frames()[1];
  await f.evaluate(id => location.hash = id, pagina); await p.waitForTimeout(2500);
  return { p, f, log };
}
const posts = log => log.filter(l => /^API (POST|DELETE) \/api\/config\/(script|automation)\/config\//.test(l)).map(l => { const m = /^API (POST|DELETE) \/api\/config\/(\w+)\/config\/([\w-]+) ?(.*)$/.exec(l); return { metodo: m[1], tipo: m[2], id: m[3], cfg: m[4] ? JSON.parse(m[4]) : null }; });
const testo = f => f.evaluate(() => document.querySelector("#main")?.innerText || document.body.innerText);
const shot = async (p, nome) => { if (DIR) await p.screenshot({ path: `${DIR}/${nome}.png`, fullPage: true }); };

/* 1) la plancia scrive script e automazioni */
{
  const { p, f, log } = await apri();
  const P = posts(log), S = P.find(x => x.tipo === "script" && x.id === "nduja_irrigazione_programmi"), A = P.filter(x => x.tipo === "automation" && x.metodo === "POST");
  ok(!!S, "script «'Nduja · irrigazione · programmi» scritto");
  ok(S?.cfg.mode === "queued", "lo script è in coda (mode queued): un programma alla volta");
  ok(A.some(x => x.id === "nduja_irr_pa") && A.some(x => x.id === "nduja_irr_pb") && A.some(x => x.id === "nduja_irr_pc"), "un'automazione per ogni programma acceso");
  ok(!A.some(x => x.id === "nduja_irr_pd"), "nessuna automazione per il programma spento");
  ok(A.some(x => x.id === "nduja_irr_pioggia"), "automazione della pioggia scritta");
  ok(A.some(x => x.id === "nduja_irrigazione"), "automazione di sicurezza (chiude le zone dei programmi se Home Assistant si riavvia) scritta da sola");
  const sic = A.find(x => x.id === "nduja_irrigazione")?.cfg, chiuse = JSON.stringify(sic?.actions || []);
  ok(["valve.orto_gocciolatore", "switch.zona_siepe", "switch.rain_bird_sprinkler_2", "valve.prato_dietro"].every(z => chiuse.includes(z)), "…con tutte le zone dei programmi");
  const pa = A.find(x => x.id === "nduja_irr_pa")?.cfg, pb = A.find(x => x.id === "nduja_irr_pb")?.cfg, pc = A.find(x => x.id === "nduja_irr_pc")?.cfg;
  ok(pa?.triggers?.[0]?.at === "06:00:00" && !pa.conditions.length, "Mattina: alle 06:00, tutti i giorni (nessuna condizione)");
  ok(pb?.triggers?.length === 2 && /% 2 == 0/.test(pb.conditions?.[0]?.value_template || "") && pb.conditions[0].value_template.includes(oggi), "Sera: due orari, ogni 2 giorni a partire da oggi");
  ok(pc?.triggers?.[0]?.trigger === "sun" && pc.triggers[0].offset === "-00:30:00" && JSON.stringify(pc.conditions?.[0]?.weekday) === '["mon","wed","fri"]', "Alba: 30 minuti prima dell'alba, lun mer ven");
  ok(JSON.stringify(pa?.actions?.[0]?.data?.variables?.zone) === JSON.stringify(IRRIG.programmi[0].zone), "Mattina passa allo script le zone in ordine con i minuti");
  writeFileSync("/tmp/nduja-irr-cfg.json", JSON.stringify({ script: S?.cfg, automazioni: Object.fromEntries(A.map(x => [x.id, x.cfg])) }, null, 1));
  console.log("  → /tmp/nduja-irr-cfg.json");
  const T = await testo(f);
  ok(/Programmi/.test(T) && /Mattina/.test(T) && /Sera/.test(T) && /Ogni 2 giorni/.test(T) && /30 min prima dell'alba/.test(T), "la scheda Programmi elenca i programmi con giorni e orari");
  ok(/Prossima: /.test(T), "…con la prossima partenza");
  ok(/OGGI|Oggi/.test(T) && /DOMANI|Domani/.test(T), "previsione di oggi e domani nella scheda");
  ok(/18\s*%/.test(T) && /SECCO|secco/i.test(T), "umidità dell'orto sul disegno (18%, secco)");
  ok(/Litri d'acqua/.test(T) && /stimati/.test(T), "litri stimati (portata × minuti dalla cronologia)");
  await shot(p, "programmi");
  ok(!log.some(l => l.startsWith("PAGEERR")), "nessun errore nella pagina");
  /* 2) cambia la stagione: lo script si riscrive (i minuti × stagione li fa lui) */
  const n0 = posts(log).length;
  await f.click('[data-act="ipStag"]'); await p.waitForTimeout(500);
  await f.click('[data-act="ipStagP"][data-v="50"]'); await p.waitForTimeout(1500);
  const P2 = posts(log).slice(n0), S2 = P2.find(x => x.tipo === "script");
  ok(S2 && JSON.stringify(S2.cfg).includes('"pct":50'), "stagione al 50%: lo script si riscrive da solo con pct 50");
  await shot(p, "stagione");
  await f.click('[data-act="sheetClose"]').catch(() => {}); await p.waitForTimeout(300);
  /* 3) spengo «Sera»: la sua automazione si toglie */
  const n1 = posts(log).length;
  await f.click('[data-act="ipOn"][data-id="pb"]'); await p.waitForTimeout(1500);
  const P3 = posts(log).slice(n1);
  ok(P3.some(x => x.metodo === "DELETE" && x.id === "nduja_irr_pb"), "programma spento: la sua automazione si toglie da Home Assistant");
  /* 4) «Avvia ora» chiama lo script con manuale = true */
  await f.click('[data-act="ipVia"][data-id="pa"]'); await p.waitForTimeout(800);
  const sv = await f.evaluate(() => window.parent.mockSvc || []);
  ok(sv.some(s => /^script\.turn_on .*"manuale":true.*nduja_irrigazione_programmi/.test(s)), "«Avvia ora»: script dei programmi con manuale = true (senza i controlli della pioggia)");
  await p.waitForTimeout(800);
  const T4 = await testo(f);
  ok(/In corso|Orto a goccia/.test(T4) && /Ferma tutto/.test(T4), "programma in corso nella scheda, con «Ferma tutto»");
  await shot(p, "in-corso");
  await f.click('[data-act="ipFerma"]'); await p.waitForTimeout(900);
  const sv2 = await f.evaluate(() => window.parent.mockSvc || []);
  ok(sv2.some(s => /^script\.turn_off .*nduja_irrigazione_programmi/.test(s)) && sv2.some(s => /^valve\.close_valve .*orto_gocciolatore/.test(s)), "«Ferma tutto»: ferma lo script e chiude la zona aperta");
  await p.close();
}
/* 5) sospensione: la scheda lo dice, la prossima partenza è «sospesa» */
{
  const fino = new Date(Date.now() + 2 * 864e5).toISOString();
  const { p, f, log } = await apri({ mockCasa: JSON.stringify({ irrigazione: { rev: 1, dati: { pausa: { fino, da: new Date().toISOString(), fatti: [], motivo: "6,2 mm di pioggia oggi" },
    registro: [{ q: new Date().toISOString(), a: "saltato", p: "Mattina", m: "6,2 mm di pioggia oggi" }, { q: new Date(Date.now() - 864e5).toISOString(), a: "fine", p: "Mattina" }] } } }) });
  const T = await testo(f);
  ok(/Sospesi fino a/.test(T) && /6,2 mm di pioggia oggi/.test(T), "sospesi: la scheda dice fino a quando e perché");
  ok(/Sospesa fino a/.test(T) && /in programma /.test(T), "il programma dice «Sospesa fino a…», la partenza solo come informazione (0.8.31.3, #30)");
  ok(!/Prossima: [^\n]*⏸/.test(T), "niente «Prossima: …» per una partenza che non parte");
  ok(/Registro dell'irrigazione/.test(T) && /irrigazione saltata/.test(T), "registro con il salto e il motivo");
  await shot(p, "sospesa");
  await f.evaluate(() => location.hash = "home"); await p.waitForTimeout(1500);
  const H = await testo(f);
  ok(/Irrigazione «Mattina» saltata/.test(H) && /Programmi sospesi fino a/.test(H), "avvisi nella Home: programma saltato e programmi sospesi");
  const HC = await f.$$eval(".ir1hs", L => L.map(x => x.innerText).join("\n"));
  ok(/Sospesa fino a/.test(HC) && /, sospesa/.test(HC) && !/Prossima:/.test(HC), "scheda della Home: «Sospesa fino a…» e la partenza «sospesa», niente «Prossima» (0.8.31.3, #30) · " + HC.replace(/\n/g, " | "));
  await shot(p, "sospesa-home");
  await p.close();
}
/* 6) senza il servizio (Home Assistant da riavviare): avviso, niente script */
{
  const { p, f, log } = await apri({ mockNoServIrr: "1" });
  const T = await testo(f);
  ok(/Riavvia Home Assistant/.test(T), "senza il servizio nuovo: «Riavvia Home Assistant»");
  ok(!posts(log).some(x => x.id === "nduja_irrigazione_programmi"), "…e non scrive lo script");
  await p.close();
}
/* 7) telefono 390 e tema chiaro */
for (const [nome, w, h, L] of [["tel", 390, 844, ""], ["tel-chiaro", 390, 844, "1"], ["tablet", 820, 1180, ""]]) {
  const { p, f, log } = await apri(L ? { nduja_theme: "light" } : {}, IRRIG, w, h);
  await shot(p, nome);
  const largo = await f.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!largo, `${nome}: niente scorrimento di lato`);
  ok(!log.some(l => l.startsWith("PAGEERR")), `${nome}: nessun errore`);
  await p.close();
}
await b.close();
console.log("\nfallite:", fallite);
process.exit(fallite ? 1 : 0);
