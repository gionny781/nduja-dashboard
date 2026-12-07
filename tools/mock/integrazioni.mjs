// Prova della 0.8.14 (integrazioni consigliate): node tools/mock/integrazioni.mjs <cartella> (con python3 -m http.server 8765 acceso)
// Casa senza le integrazioni facoltative: avviso nella Home, «Ho visto», voce «✨ Aggiungi», robot Xiaomi senza mappa, backup senza posto fuori casa,
// Novità dell'aggiornamento di 'Nduja, «Nuovo evento» con il solo calendario della raccolta.
import { chromium } from "playwright-core";
const out = process.argv[2] || ".";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
async function apri(ls, w = 1280, h = 1000, light = false) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", e => console.log("PAGEERR", e.message));
  await p.goto("http://localhost:8765/tools/mock/host.html");
  await p.evaluate(([ls, light]) => { localStorage.clear(); if (light) localStorage.setItem("nduja_theme", "light"); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [ls, light]);
  await p.reload(); await p.waitForTimeout(3500);
  return [p, p.frames()[1]];
}
const vai = async (f, id) => { await f.evaluate(id => location.hash = id, id); await f.page().waitForTimeout(1500); };
const SENZA = { mockSenzaFacoltative: "1", mockNoCarburante: "1", mockBackup: "core" };
/* 1. avviso nella Home → «Ho visto» → sparisce, la voce del menu resta */
{ const [p, f] = await apri(SENZA);
  const prima = await f.evaluate(() => document.querySelector(".ag1nv b")?.textContent || "");
  await f.click('[data-act="agVisto"]'); await p.waitForTimeout(1500);
  const dopo = await f.evaluate(() => !!document.querySelector(".ag1nv"));
  const menu = await f.evaluate(() => document.querySelector(".rail .agm1")?.textContent || "");
  console.log("AVVISO", JSON.stringify(prima), "dopo Ho visto:", dopo ? "C'È ANCORA" : "sparito", "· menu:", JSON.stringify(menu));
  await p.close(); }
/* 2. robot Xiaomi senza mappa: Dreame, Roborock, altro Xiaomi */
for (const mod of ["dreame.vacuum.p2009", "roborock.vacuum.a15", "viomi.vacuum.v8"]) {
  const [p, f] = await apri({ mockRobotXiaomi: mod }, 1280, 1000);
  await vai(f, "robot");
  const r = await f.evaluate(() => [...document.querySelectorAll(".ag1mc")].map(x => x.textContent.replace(/\s+/g, " ").trim()).join(" | "));
  console.log("ROBOT", mod, "→", r);
  if (mod.startsWith("dreame")) await p.screenshot({ path: out + "/robot-dreame.png", fullPage: true });
  await p.close(); }
/* 3. backup senza posto fuori casa (⚙️ del backup) */
{ const [p, f] = await apri({ mockBackup: "core" }, 1280, 1100);
  await vai(f, "aggiornamenti");
  await f.click('[data-act="bkApri"]').catch(() => console.log("CLICK FAIL bkApri")); await p.waitForTimeout(1500);
  console.log("BACKUP", await f.evaluate(() => [...document.querySelectorAll("#sheet .ag1mc")].map(x => x.textContent.replace(/\s+/g, " ").trim()).join(" | ") || "nessuna riga"));
  await p.screenshot({ path: out + "/backup.png" });
  await p.close(); }
/* 4. Novità dell'aggiornamento di 'Nduja (0.8.12 → 0.8.14, senza Fuel Prices Italy) */
{ const [p, f] = await apri({ mockAggNduja: "1", mockNoCarburante: "1" }, 1280, 1100);
  await vai(f, "aggiornamenti");
  await f.click('[data-act="upNote"][data-id="update.nduja_dashboard_update"]').catch(() => console.log("CLICK FAIL upNote")); await p.waitForTimeout(1500);
  console.log("NOVITA", await f.evaluate(() => document.querySelector("#sheet .in1nv")?.textContent.replace(/\s+/g, " ").trim() || "niente"));
  await p.screenshot({ path: out + "/novita.png" });
  await p.close(); }
/* 5. «Nuovo evento» con il solo calendario locale «Immondizia» */
{ const [p, f] = await apri({ mockImmondizia: "1", mockSoloImmondizia: "1" }, 390, 844);
  await vai(f, "calendario");
  await f.click('[data-act="evNew"]').catch(() => console.log("CLICK FAIL evNew")); await p.waitForTimeout(1200);
  console.log("EVENTO", await f.evaluate(() => { const s = document.querySelector('#sheet select[data-k="cal"]'); return { scelto: s?.value, voci: [...(s?.options || [])].map(o => o.textContent), riga: document.querySelector("#sheet .ag1mc")?.textContent.replace(/\s+/g, " ").trim() }; }));
  await p.screenshot({ path: out + "/evento.png" });
  await p.close(); }
await b.close();
