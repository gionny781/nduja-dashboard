// 🔔 Prova 0.8.44 (#51 #58, Spook): l'automazione «'Nduja · avvisi sul telefono» generata con funzioni accese e spente.
// Controlla che ogni trigger id usato nel testo, nelle condizioni e nelle azioni esista tra i trigger, che ogni entità citata ci sia,
// che pericoli, porte e pile non partano da «non disponibile», che pericoli/pioggia/elettrodomestici passino da avviso_nuovo
// (e che senza quel servizio l'automazione resti come prima, senza), e che si riscriva da sola quando l'impronta cambia.
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso):  node tools/mock/avvisi_una_volta.mjs
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
let errori = 0, falliti = 0;
p.on("pageerror", e => { errori++; console.log("PAGEERR", e.message); });
const ok = (c, msg) => { if (!c) falliti++; console.log((c ? "✓ " : "✗ ") + msg); };

async function prova(nome, tipi, ls = {}) {
  await p.goto(`http://localhost:${process.env.PORT || 8765}/tools/mock/host.html`);
  await p.evaluate(([tipi, ls]) => { localStorage.clear();
    localStorage.setItem("mockLayout", JSON.stringify({ configured: true, notifiche: { servizi: ["mobile_app_telefono_demo"], tipi } }));
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, [tipi, ls]);
  await p.reload(); await p.waitForTimeout(3500);
  const f = p.frames()[1];
  /* la riscrive da sola (amministratore, pagine caricate): aspetto la POST */
  let cfg = null;
  for (let i = 0; i < 20 && !cfg; i++) {
    cfg = await f.evaluate(async () => { const { api, LAYOUT } = await import("./js/core.js"); if (!LAYOUT.notifiche?.firma) return null;
      try { return await api("GET", "/api/config/automation/config/nduja_avvisi"); } catch { return null; } });
    if (!cfg) await p.waitForTimeout(500);
  }
  console.log(`\n— ${nome}`);
  ok(!!cfg, "l'automazione si è scritta da sola (impronta nuova)");
  if (!cfg) return null;
  const ids = new Set(cfg.triggers.map(x => x.id)), testo = JSON.stringify([cfg.conditions, cfg.actions]);
  const usati = new Set([...testo.matchAll(/trigger\.id == '([a-z_]+)'/g)].map(m => m[1]));
  for (const m of testo.matchAll(/trigger\.id (?:not )?in (\[[^\]]*\])/g)) JSON.parse(m[1].replace(/\\"/g, '"')).forEach(x => usati.add(x));
  const mancano = [...usati].filter(x => !ids.has(x));
  ok(!mancano.length, `trigger id usati (${[...usati].join(", ")}) tutti tra i trigger (${[...ids].join(", ")})` + (mancano.length ? " · mancano: " + mancano : ""));
  const ent = cfg.triggers.flatMap(x => [].concat(x.entity_id || []));
  const assenti = await f.evaluate(L => { const S = window.parent.mockEnt ? null : null; return L; }, []);
  const non = await f.evaluate(async L => { const { S } = await import("./js/core.js"); return L.filter(id => !S[id]); }, ent);
  ok(!non.length && !assenti.length, `entità dei trigger tutte presenti (${ent.length})` + (non.length ? " · assenti: " + non : ""));
  const per = id => cfg.triggers.find(x => x.id === id);
  if (per("pericolo")) ok(per("pericolo").from === "off", "pericoli: solo da «off» a «on» (non da «non disponibile»)");
  if (per("porta")) ok(per("porta").from === "off", "porte: solo da «off»");
  if (per("pioggia")) ok(per("pioggia").not_from.includes("unavailable"), "pioggia: non da «non disponibile»");
  if (per("batteria") || per("batteria_attr")) ok(/not in \[\\"unavailable\\",\\"unknown\\"\]/.test(JSON.stringify(cfg.conditions)) || /unavailable/.test(JSON.stringify(cfg.conditions)), "pile: la condizione scarta chi torna da «non disponibile»");
  const decide = cfg.actions.find(a => a.action === "nduja_dashboard.avviso_nuovo");
  return { cfg, ids, decide, f };
}

let r = await prova("tutto acceso", {});
if (r) {
  ok(r.decide?.action === "nduja_dashboard.avviso_nuovo", "pericoli, pioggia ed elettrodomestici passano da nduja_dashboard.avviso_nuovo");
  ok(r.decide?.data?.ripeti === 30, "«ripeti» di base: 30 minuti");
  const msg = r.cfg.actions.find(a => a.action?.startsWith("notify."))?.data?.message || "";
  ok(/\{% if trigger\.id == /.test(msg) && /\{% endif %\}$/.test(msg), "il testo è un if/elif/else chiuso");
  if (r.ids.has("elettro")) ok(Object.keys(r.decide.data.soglie || {}).length > 0, "le soglie degli elettrodomestici vanno al servizio");
}
r = await prova("pile, stampa e aggiornamenti spenti", { batteria: false, stampa: false, aggiornamento: false });
if (r) {
  ok(![...r.ids].some(x => /^batteria/.test(x)), "niente trigger delle pile");
  const msg = JSON.stringify(r.cfg.actions);
  ok(!/batteria/.test(msg) && !/'stampa'/.test(msg) && !/'aggiornamento'/.test(msg), "niente rami di pile, stampa e aggiornamenti nel testo");
}
r = await prova("solo pericoli", { allarme: false, porta: false, elettro: false, batteria: false, pioggia: false, aggiornamento: false, stampa: false });
if (r) {
  const msg = r.cfg.actions.find(a => a.action?.startsWith("notify."))?.data?.message || "";
  ok(r.ids.size === 1 && !/elif|else/.test(msg), "un solo trigger: il testo è senza if");
  ok(JSON.stringify(r.decide?.data).includes("pericolo") , "il pericolo passa ancora da avviso_nuovo");
}
r = await prova("Home Assistant non ancora riavviato (senza avviso_nuovo)", {}, { mockNoServAvvisi: "1" });
if (r) ok(!r.cfg.actions.some(a => a.action === "nduja_dashboard.avviso_nuovo" || a.condition), "senza il servizio nessuna azione in più: gli avvisi partono come prima");

console.log(errori || falliti ? `\n✗ ${falliti} controlli falliti, ${errori} errori` : "\n✓ tutto bene");
await b.close();
process.exit(errori || falliti ? 1 : 0);
