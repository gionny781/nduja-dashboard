// ⚽ Prova 0.8.44 (Spook): l'automazione «'Nduja · squadra» usa solo i trigger id che genera (con gol e fine partita accesi o spenti,
// con e senza la squadra di Calcio Live). Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):
//   node tools/mock/squadra_avvisi.mjs
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };

async function prova(nome, notif, togliCL) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  const f = p.frames()[1];
  const cfg = await f.evaluate(async ([notif, togliCL]) => {
    const { LAYOUT, saveLayout, api } = await import("./js/core.js"), sq = await import("./js/pages/squadra.js");
    const no = togliCL ? sq.squadre().filter(q => q.cl.length && !q.tt.length).map(q => q.key) : [];
    await saveLayout({ ...LAYOUT, squadra: { ...(LAYOUT.squadra || {}), notif: { servizi: ["mobile_app_telefono_demo"], ...notif, no } } });
    location.hash = "squadra";
    for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 400)); try { const c = await api("GET", "/api/config/automation/config/nduja_squadra"); if (c) return c; } catch {} }
    return null;
  }, [notif, togliCL]);
  console.log(`\n— ${nome}`);
  ok(!!cfg, "automazione scritta");
  if (!cfg) return;
  const ids = new Set(cfg.triggers.map(x => x.id)), testo = JSON.stringify([cfg.conditions, cfg.actions]);
  const usati = new Set([...testo.matchAll(/trigger\.id == '([a-z_]+)'/g)].map(m => m[1]));
  for (const m of testo.matchAll(/trigger\.id in (\[[^\]]*\])/g)) JSON.parse(m[1].replace(/\\"/g, '"')).forEach(x => usati.add(x));
  const mancano = [...usati].filter(x => !ids.has(x));
  ok(!mancano.length, `trigger id usati (${[...usati].join(", ") || "nessuno"}) tutti tra i trigger (${[...ids].join(", ")})` + (mancano.length ? " · mancano: " + mancano : ""));
  const non = await f.evaluate(async L => { const { S } = await import("./js/core.js"); return L.filter(id => !S[id]); }, cfg.triggers.flatMap(x => [].concat(x.entity_id || [])));
  ok(!non.length, "entità dei trigger tutte presenti" + (non.length ? " · assenti: " + non : ""));
}
await prova("gol e fine partita, Team Tracker e Calcio Live", {}, false);
await prova("solo gol", { fine: false }, false);
await prova("senza la squadra di Calcio Live", {}, true);
await prova("solo fine partita, senza Calcio Live", { gol: false }, true);
console.log(errori || falliti ? `\n✗ ${falliti} controlli falliti, ${errori} errori` : "\n✓ tutto bene");
await b.close();
process.exit(errori || falliti ? 1 : 0);
