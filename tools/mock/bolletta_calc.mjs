// Prova (0.8.25): i conti della bolletta della plancia (js/bollettacalc.js) e di Home Assistant (energia.py) danno le stesse cifre,
// sull'esempio fatto a mano e su 300 casi a caso (voci, esenzione, IVA, fasce, frazioni di mese), e le fasce/festività coincidono per un anno intero.
// Serve il pacchetto homeassistant per importare energia.py: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
// Uso (dalla radice del repo): TZ=Europe/Rome node tools/mock/bolletta_calc.mjs        (esce con 1 se qualcosa non torna)
import { execFileSync } from "node:child_process";
process.env.TZ ||= "Europe/Rome";
import { costoBolletta, fasciaDi } from "../../custom_components/nduja_dashboard/frontend/js/bollettacalc.js";
let ko = 0;
const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) ko++; };
const PY = process.env.PY || "/tmp/hav/bin/python";

const CFG = { prezzo: 0.12, rete: 0.048, quota: 10.80, quotaPot: 1.95, impegnata: 6, iva: 10 };
const c = costoBolletta(CFG, 300, 0.12);
ok(Math.abs(c.totale - 80.19) < 1e-6, `esempio a mano: 300 kWh → 80,19 € (${c.totale.toFixed(4)})`);

/* casi a caso, sempre gli stessi */
let seme = 7; const r = () => (seme = (seme * 16807) % 2147483647) / 2147483647;
const casi = Array.from({ length: 300 }, (_, i) => {
  const cfg = {}; if (r() > .3) cfg.rete = +(r() * .08).toFixed(4); if (r() > .3) cfg.quota = +(r() * 20).toFixed(2); if (r() > .4) cfg.quotaPot = +(r() * 3).toFixed(2);
  if (r() > .5) cfg.impegnata = [3, 4.5, 6, 10][Math.floor(r() * 4)]; if (r() > .4) cfg.accise = .0227; if (r() > .5) cfg.esente = true; if (r() > .7) cfg.esenteKwh = Math.round(r() * 200);
  if (r() > .3) cfg.iva = [10, 22, 0][Math.floor(r() * 3)]; if (r() > .7) cfg.altre = 9; if (i % 37 === 0) cfg.iva = "abc";
  const kwh = +(r() * 900).toFixed(3), mesi = r() > .5 ? 1 : +(r()).toFixed(3), fasce = r() > .6;
  return { cfg, kwh, prezzo: fasce ? null : +(r() * .3).toFixed(4), mesi, F: fasce ? { 1: kwh * .3, 2: kwh * .35, 3: kwh * .3 } : null, pf: fasce ? { 1: .15, 2: .13, 3: .1 } : null };
});
const js = casi.map(x => costoBolletta(x.cfg, x.kwh, x.prezzo, x.mesi, x.F, x.pf));
const py = JSON.parse(execFileSync(PY, ["-c", `
import json, sys
sys.path.insert(0, ".")
from custom_components.nduja_dashboard.energia import costo, fascia
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
casi = json.load(sys.stdin)
out = []
for x in casi:
    F = {int(k): v for k, v in x["F"].items()} if x["F"] else None
    pf = {int(k): v for k, v in x["pf"].items()} if x["pf"] else None
    out.append(costo(x["cfg"], x["kwh"], x["prezzo"], x["mesi"], F, pf))
tz = ZoneInfo("Europe/Rome"); u = datetime(2026, 1, 1, tzinfo=tz).astimezone(ZoneInfo("UTC")); f = []
mio = {"fasce": {"schema": "mio", "festivi": False, "ore": {"f": "1"*12 + "2"*12, "s": "2"*24, "d": "3"*24}}}
while u.astimezone(tz).year == 2026:
    t = u.astimezone(tz); f.append([fascia(t, {}), fascia(t, mio)]); u += timedelta(hours=1)
print(json.dumps({"costi": out, "fasce": f}))
`], { input: JSON.stringify(casi), maxBuffer: 64e6 }).toString());
let diff = 0;
js.forEach((a, i) => { const b = py.costi[i];
  if ((a == null) !== (b == null)) { diff++; return; }
  if (a) for (const k of ["energia", "rete", "quota", "quotaPot", "accise", "iva", "altre", "totale"]) if (Math.abs(a[k] - b[k]) > 1e-6) { diff++; if (diff < 4) console.log("   ", i, k, a[k], b[k], JSON.stringify(casi[i])); } });
ok(diff === 0, `300 casi a caso: stesse cifre nella plancia e in Home Assistant (${diff} differenze)`);
const mio = { schema: "mio", festivi: false, ore: { f: "1".repeat(12) + "2".repeat(12), s: "2".repeat(24), d: "3".repeat(24) } };
let df = 0, h = 0;
for (let d = new Date(2026, 0, 1); d.getFullYear() === 2026; d = new Date(d.getTime() + 3600e3), h++) {
  const [a, b] = py.fasce[h] || []; if (fasciaDi(d, {}) !== a || fasciaDi(d, mio) !== b) df++;
}
ok(df === 0 && h === py.fasce.length, `fasce ARERA e fasce scelte a mano per tutte le ${h} ore del 2026: uguali (${df} differenze)`);
process.exit(ko ? 1 : 0);
