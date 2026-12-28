// 🐞 #44 · Riproduce lo sfarfallio dei pavimenti esterni: zone «terrazzo» sopra una zona «giardino» (Stanza 9 dentro, Stanza 8 sul bordo,
// Patio che entra solo in parte). Nella parte del Patio sovrapposta escono strisce di prato che cambiano tra due fotogrammi (stessa altezza).
// Uso (dalla radice del repo, con `python3 -m http.server 8765` acceso): node tools/mock/casa3d_esterni_44.mjs <cartella> giardino|terreno   (Q=semplice per la grafica semplice)
import { chromium } from "playwright-core";
const OUT = process.argv[2], CASO = process.argv[3];
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1100, height: 800 } });
p.on("pageerror", e => console.log("PAGEERR", e.message));
await p.goto("http://localhost:8765/tools/mock/host.html");
await p.evaluate(Q => { localStorage.clear(); localStorage.setItem("mockCasa3dDemo", "1"); localStorage.setItem("nduja_c3q", Q); localStorage.setItem("nduja_c3muri", "intera");
  localStorage.setItem("mockEnt", JSON.stringify({ "sun.sun": ["above_horizon", { elevation: 35, azimuth: 110 }] })); }, process.env.Q || "alta");
await p.reload(); await p.waitForTimeout(2500);
const f = p.frames()[1];
await f.evaluate(async () => { const { LAYOUT, saveLayout } = await import("./js/core.js"); await saveLayout({ ...LAYOUT, lab: { casa3d: true } }); location.hash = "casa3d"; }); await p.waitForTimeout(4000);
console.log(await f.evaluate(async caso => { const d = await import("./js/casa3d/dati.js");
  const P0 = Object.values(d.D.dati.piani)[0]; const xs = P0.stanze.flatMap(s => s.pts.map(p => p[0])), ys = P0.stanze.flatMap(s => s.pts.map(p => p[1]));
  const x0 = Math.min(...xs) - 3, x1 = Math.max(...xs) + 3, y0 = Math.min(...ys) - 3, y1 = Math.max(...ys);
  const R = (id, nome, fuori, pav, a, b2, c, e) => ({ id, nome, fuori, pav, pts: [[a, b2], [c, b2], [c, e], [a, e]] });
  d.muta(dd => { dd.cfg = { ...dd.cfg, terreno: caso === "terreno" ? "prato" : "no" }; const P = Object.values(dd.piani)[0];
    if (caso !== "terreno") P.stanze.push(R("gz", "Giardino", "giardino", "prato", x0, y0, x1, y1 + 6));   // il giardino intorno a tutta la casa
    P.stanze.push(R("s9", "Stanza 9", "terrazzo", "pietra", x0 + 3, y1 + 1, x0 + 5.5, y1 + 3.5),
                  R("s8", "Stanza 8", "terrazzo", "pietra", x0 + 6.5, y1 + 1, x0 + 9, y1 + 6),        // tocca il bordo del giardino
                  R("pt", "Patio", "terrazzo", "lastre_grandi", x0 + 10, y1 + 3, x0 + 14, y1 + 12));    // esce dal giardino
  });
  return JSON.stringify([x0, x1, y0, y1]); }, CASO));
await p.waitForTimeout(1500);
const viste = [["radente", [30, 3, 30]], ["isometrica", [28, 14, 26]]];
for (const [n, c] of viste) for (const k of [0, 1]) {
  await f.evaluate(([c, k]) => import("./js/casa3d/vista3d.js").then(v => { v.V.camera.position.set(c[0] + k * .05, c[1] + k * .02, c[2]); v.V.controls.target.set(6, 0, 10); v.V.controls.update(); }), [c, k]);
  await p.waitForTimeout(800); await p.screenshot({ path: `${OUT}/${CASO}-${n}-${k}.png`, clip: { x: 130, y: 280, width: 940, height: 500 } });
}
await b.close();
