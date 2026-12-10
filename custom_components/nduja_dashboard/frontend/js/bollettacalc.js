/* 🧾 La bolletta come quella vera (0.8.25): i conti, senza niente della plancia (nessun import).
   Gli stessi conti li fa energia.py per i mesi passati e il resoconto (costo(), festivo(), fascia()): tools/mock/bolletta_calc.mjs
   controlla che le due versioni diano le stesse cifre. Li usa anche la casa di esempio (esempio/casa.js) per i mesi passati finti.
   Voci (LAYOUT.energy): rete €/kWh (rete e oneri), quota €/mese, quotaPot €/kW al mese × impegnata, accise €/kWh con esente (bool)
   ed esenteKwh (150 se non scelto) al mese, iva %, altre €/mese fuori IVA. L'energia (€/kWh, unica o per fascia) la passa chi chiama. */

const n = (v, lo = 0, hi = 1e9) => { if (v == null || v === "" || typeof v === "boolean") return null; const x = parseFloat(String(v).replace(",", ".")); return isFinite(x) && x >= lo && x <= hi ? x : null; };
/** potenza impegnata in kW (3 se non scelta) */
export const impegnataDi = cfg => { const v = n(cfg?.impegnata); return v > 0 && v < 1000 ? v : 3; };
/** le voci della bolletta oltre all'energia (0 se non scelte) */
export function vociDi(cfg = {}) {
  const ek = n(cfg.esenteKwh, 0, 10000);
  return { rete: n(cfg.rete, 0, 10) || 0, quota: n(cfg.quota, 0, 10000) || 0, quotaPot: n(cfg.quotaPot, 0, 1000) || 0, accise: n(cfg.accise, 0, 10) || 0,
    esente: cfg.esente ? (ek ?? 150) : 0, iva: n(cfg.iva, 0, 100) || 0, altre: n(cfg.altre, 0, 10000) || 0 };
}
/** c'è qualcosa oltre al prezzo dell'energia? */
export const conVoci = cfg => { const V = vociDi(cfg); return !!(V.rete || V.quota || V.quotaPot || V.accise || V.iva || V.altre); };
/** la bolletta voce per voce (come costo() di energia.py).
    prezzo = €/kWh unico; con le fasce F = kWh per fascia {1,2,3} e pf = €/kWh per fascia {1,2,3}, riportata ai kWh totali.
    mesi = quanti mesi di quote fisse (1 per un periodo intero, la frazione passata per «Finora»). null se manca il prezzo dell'energia */
export function costoBolletta(cfg, kwh, prezzo, mesi = 1, F = null, pf = null) {
  kwh = Math.max(0, kwh || 0);
  let energia;
  if (F && pf && [1, 2, 3].every(i => pf[i] != null)) {
    const tf = [1, 2, 3].reduce((a, i) => a + Math.max(0, F[i] || 0), 0);
    energia = tf > 0 ? [1, 2, 3].reduce((a, i) => a + Math.max(0, F[i] || 0) * pf[i], 0) * (kwh / tf) : kwh * (pf[1] + pf[2] + pf[3]) / 3;
  } else if (prezzo != null && !isNaN(prezzo)) energia = kwh * prezzo;
  else return null;
  const V = vociDi(cfg), rete = kwh * V.rete, quota = V.quota * mesi, quotaPot = V.quotaPot ? V.quotaPot * impegnataDi(cfg) * mesi : 0;
  const accise = Math.max(0, kwh - V.esente * mesi) * V.accise, imponibile = energia + rete + quota + quotaPot + accise;
  const iva = imponibile * V.iva / 100, altre = V.altre * mesi, totale = imponibile + iva + altre;
  return { energia, rete, quota, quotaPot, accise, iva, altre, totale, kwh, medio: kwh > 0 ? totale / kwh : null };
}
/** €/kWh di un kWh in più o in meno: energia, rete e accise, con l'IVA (consumo di base, risparmio del fotovoltaico) */
export function prezzoVariabile(cfg, prezzo) {
  if (prezzo == null || isNaN(prezzo)) return null;
  const V = vociDi(cfg); return (prezzo + V.rete + V.accise) * (1 + V.iva / 100);
}

/* ---------- fasce orarie (calendario ARERA) ---------- */
/** Pasqua (calendario gregoriano) */
export function pasqua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}
const PASQ = {};
/** festività nazionali italiane (calendario ARERA): Capodanno, Epifania, Pasquetta, 25 aprile, 1° maggio, 2 giugno, Ferragosto, Ognissanti, Immacolata, Natale, Santo Stefano */
export function festivo(d) {
  const k = (d.getMonth() + 1) * 100 + d.getDate();
  if ([101, 106, 425, 501, 602, 815, 1101, 1208, 1225, 1226].includes(k)) return true;
  const y = d.getFullYear(), p = PASQ[y] || (PASQ[y] = pasqua(y)), lun = new Date(p.getFullYear(), p.getMonth(), p.getDate() + 1);
  return d.getMonth() === lun.getMonth() && d.getDate() === lun.getDate();
}
/* le ore di ARERA: F1 lun-ven 8-19; F2 lun-ven 7-8 e 19-23, sabato 7-23; F3 il resto, domenica e festivi tutto il giorno */
export const ORE_IT = { f: "333333321111111111122223", s: "333333322222222222222223", d: "333333333333333333333333" };
/** le ore delle fasce scelte (fasce = LAYOUT.energy.fasce) */
export function oreDi(fasce = {}) {
  const o = fasce.schema === "mio" ? fasce.ore || {} : ORE_IT, ok3 = v => /^[123]{24}$/.test(v || "");
  return { f: ok3(o.f) ? o.f : ORE_IT.f, s: ok3(o.s) ? o.s : ORE_IT.s, d: ok3(o.d) ? o.d : ORE_IT.d };
}
/** fascia (1, 2, 3) dell'ora che comincia in d */
export function fasciaDi(d, fasce = {}) {
  const O = oreDi(fasce), fest = fasce.schema === "mio" ? fasce.festivi !== false : true, g = d.getDay();
  const riga = g === 0 || (fest && festivo(d)) ? O.d : g === 6 ? O.s : O.f;
  return +riga[d.getHours()];
}
/** gli ultimi n periodi di fatturazione chiusi, dal più recente: [[inizio, fine]] (fine esclusa), g = giorno della bolletta (1-28) */
export function periodiChiusi(ora, g, n) {
  let a = new Date(ora.getFullYear(), ora.getMonth(), g); if (a > ora) a = new Date(ora.getFullYear(), ora.getMonth() - 1, g);
  return Array.from({ length: n }, (_, i) => [new Date(a.getFullYear(), a.getMonth() - i - 1, g), new Date(a.getFullYear(), a.getMonth() - i, g)]);
}
