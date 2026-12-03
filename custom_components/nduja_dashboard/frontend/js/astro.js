/* 🔭 Cielo stellato (pagina Meteo, 0.8.3, #5): l'integrazione AstroWeather (custom, «astroweather», mawinkler/astroweather).
   Le entità si riconoscono dalla piattaforma «astroweather» nel registro, non dal nome. Quasi tutto sta negli attributi del suo meteo
   (weather.astroweather_…): condition_percentage (0-100, più alto è meglio: niente pioggia, poche nuvole, buon seeing, poca Luna),
   cloudcover_percentage, seeing (arcsec) e seeing_percentage, transparency_percentage, humidity (2 m), wind_speed e wind_bearing (10 m),
   lifted_index, moon_phase (% illuminata), moon_icon (la fase), moon_next_rising/setting, sun_next_rising/setting e
   sun_next_setting_astro / sun_next_rising_astro (inizio e fine della notte astronomica). Le previsioni sono solo «hourly» e lì
   «condition» è un numero 0-100. Se il meteo è spento o nascosto, provo con i sensori della stessa integrazione.
   Giudizio come AstroWeather: > 80 eccellente, > 60 buono, > 40 discreto, > 20 scarso, altrimenti pessimo.
   Le ore migliori: quelle della prossima notte astronomica con la condizione da «buono» in su (60, regolabile in ⚙️ della pagina Meteo). */
import { S, REG, STRIP, UI, LAYOUT, t, IT, LOC, esc, fnum, nm, ok, attr, hhmm, idsDi, forecast, memoGen, card, durata, isAdmin } from "./core.js";

const PIATT = "astroweather";
/** tutte le entità di AstroWeather, per posizione (un dispositivo per ogni luogo configurato): [{ dev, meteo, sensori: { chiave: id } }] */
const luoghi = memoGen(() => {
  const per = new Map();
  for (const dom of ["weather", "sensor", "binary_sensor"]) for (const id of idsDi(dom)) {
    if (REG[id]?.platform !== PIATT || REG[id]?.hidden) continue;
    const k = REG[id]?.device || "_";
    if (!per.has(k)) per.set(k, { dev: k, meteo: null, sensori: {} });
    const L = per.get(k);
    if (dom === "weather") { if (!L.meteo) L.meteo = id; continue; }
    const c = chiave(id); if (c && !L.sensori[c]) L.sensori[c] = id;
  }
  return [...per.values()].filter(L => L.meteo || Object.keys(L.sensori).length);
});
/** dai nomi dei sensori (inglesi, li dà l'integrazione: «Astroweather Casa Clouds Area High») alla chiave dell'attributo del meteo.
    0.8.8.2 (#24): anche i nomi delle versioni vecchie di AstroWeather («Clouds», «Cloudcover»…) e altre varianti («low clouds», «cloud cover low»…);
    se l'entity_id è stato cambiato a mano vale il nome originale (friendly_name). */
const SUFFISSI = [["condition_percentage", /_condition(_percentage)?$/], ["cloudcover_percentage", /_(cloud_?cover(_percentage)?|clouds)$/], ["seeing", /_seeing$/], ["seeing_percentage", /_seeing_percentage$/],
  ["transparency_percentage", /_transparency(_percentage)?$/], ["humidity", /_(2m_)?relative_humidity(_2m)?$|_rh2m$/], ["wind_speed", /_10m_wind_speed$|_wind_speed_10m$/], ["wind_bearing", /_10m_wind_direction$|_wind_direction_10m$/],
  ["temperature", /_2m_temperature$/], ["dewpoint", /_2m_dewpoint$|_dew_?point(_2m)?$/], ["lifted_index", /_lifted_index$/], ["moon_phase", /_moon_phase$/], ["moon_icon", /_moon_icon$/],
  ["moon_next_rising", /_moon_next_rising$/], ["moon_next_setting", /_moon_next_setting$/], ["sun_next_rising", /_sun_next_rising$/], ["sun_next_setting", /_sun_next_setting$/],
  ["sun_next_rising_astro", /_sun_next_rising_astro(nomical)?$/], ["sun_next_setting_astro", /_sun_next_setting_astro(nomical)?$/], ["deep_sky_darkness", /_deep_sky_darkness$/],
  ["cloud_area_fraction_high", /_(clouds?_area(_fraction)?_high|high_clouds|clouds?_high|cloud_?cover_high)(_percentage)?$/],
  ["cloud_area_fraction_medium", /_(clouds?_area(_fraction)?_(medium|mid)|(medium|mid)_clouds|clouds?_(medium|mid)|cloud_?cover_(medium|mid))(_percentage)?$/],
  ["cloud_area_fraction_low", /_(clouds?_area(_fraction)?_low|low_clouds|clouds?_low|cloud_?cover_low)(_percentage)?$/],
  ["moon_next_new_moon", /_moon_next_new_moon$/], ["moon_next_full_moon", /_moon_next_full_moon$/], ["deepsky_forecast_today", /_deepsky_forecast_today$/]];
const slug = x => "_" + String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const chiave = id => { for (const x of [id, slug(S[id]?.attributes?.friendly_name)]) { const k = (SUFFISSI.find(([, re]) => re.test(x)) || [])[0]; if (k) return k; } return null; };
/** c'è AstroWeather? */
export const haAstro = () => luoghi().length > 0;
/** è un'entità di AstroWeather? (il suo meteo non è un meteo «normale»: lo stato è Excellent/Good…, non sunny/cloudy) */
export const diAstro = id => REG[id]?.platform === PIATT;

/** altri nomi degli stessi dati negli attributi del meteo e nelle previsioni (versioni diverse di AstroWeather) */
const ALIAS = { cloudcover_percentage: ["cloudcover", "cloud_cover", "cloud_coverage", "cloud_area_fraction"],
  cloud_area_fraction_high: ["cloud_area_fraction_high_percentage", "cloud_cover_high", "cloudcover_high", "high_clouds", "clouds_high"],
  cloud_area_fraction_medium: ["cloud_area_fraction_medium_percentage", "cloud_cover_mid", "cloud_cover_medium", "cloudcover_medium", "medium_clouds", "clouds_medium", "clouds_mid"],
  cloud_area_fraction_low: ["cloud_area_fraction_low_percentage", "cloud_cover_low", "cloudcover_low", "low_clouds", "clouds_low"],
  condition_percentage: ["condition"], humidity: ["rh2m", "relative_humidity"], dewpoint: ["dew_point", "dewpoint2m"], wind_speed: ["wind10m_speed"], wind_bearing: ["wind10m_direction"] };
/** chiavi che sono percentuali: se arrivano come frazione (0–1) le porto a 0–100 */
const PCT = new Set(["cloudcover_percentage", "cloud_area_fraction_high", "cloud_area_fraction_medium", "cloud_area_fraction_low", "condition_percentage", "seeing_percentage", "transparency_percentage", "humidity", "moon_phase"]);
const vuoto = a => a == null || a === "" || (typeof a === "number" && isNaN(a));
/** un valore da un oggetto (attributi del meteo o un'ora delle previsioni), col suo nome o con uno degli altri nomi */
const daOggetto = (o, k) => { if (!o) return null; for (const n of [k, ...(ALIAS[k] || [])]) if (!vuoto(o[n])) return o[n]; return null; };
/** un valore: dagli attributi del meteo, altrimenti dal sensore */
function v(L, k) {
  if (L.meteo && ok(L.meteo)) { const a = daOggetto(S[L.meteo].attributes, k); if (a != null && !(k === "condition_percentage" && isNaN(parseFloat(a)))) return a; }
  const s = L.sensori[k]; if (!s || !ok(s)) return null;
  const x = S[s].state;
  /* un sensore in % senza unità «%» che vale meno di 1: è una frazione */
  return PCT.has(k) && attr(s, "unit_of_measurement") !== "%" && +x > 0 && +x <= 1 ? +x * 100 : x;
}
const n = x => { const y = parseFloat(x); return isNaN(y) ? null : y; };
const data = x => { if (!x) return null; const d = new Date(x); return isNaN(d) ? null : d; };

/* ---------- giudizio ---------- */
const GIUDIZI = () => [[80, t("Eccellente", "Excellent"), "#30d158"], [60, t("Buono", "Good"), "#7fdb6a"], [40, t("Discreto", "Fair"), "#ffd60a"], [20, t("Scarso", "Poor"), "#ff9f0a"], [-1, t("Pessimo", "Bad"), "#ff453a"]];
export const giudizio = p => GIUDIZI().find(([m]) => p > m) || GIUDIZI()[4];
/** da quale condizione un'ora è «buona» per osservare: 60 o quella scelta in ⚙️ della pagina Meteo */
const SOGLIE = [40, 50, 60, 70, 80];
export const sogliaAstro = () => SOGLIE.includes(+LAYOUT.meteo?.astroSoglia) ? +LAYOUT.meteo.astroSoglia : 60;
export const SOGLIE_ASTRO = SOGLIE;

/* ---------- la Luna ---------- */
const FASI = () => ({ "moon-new": t("Luna nuova", "New moon"), "moon-waxing-crescent": t("Luna crescente", "Waxing crescent"), "first-quarter-moon": t("Primo quarto", "First quarter"),
  "moon-first-quarter": t("Primo quarto", "First quarter"), "moon-waxing-gibbous": t("Gibbosa crescente", "Waxing gibbous"), "moon-full": t("Luna piena", "Full moon"),
  "moon-waning-gibbous": t("Gibbosa calante", "Waning gibbous"), "moon-last-quarter": t("Ultimo quarto", "Last quarter"), "moon-waning-crescent": t("Luna calante", "Waning crescent") });
const crescente = icona => /waxing|first/.test(String(icona || ""));
/** la Luna disegnata: k = parte illuminata (0-1), cresce = illuminata a destra (come la vediamo dall'emisfero nord) */
function luna(k, cresce) {
  k = Math.max(0, Math.min(1, k ?? 0)); const r = 20, rx = Math.abs(1 - 2 * k) * r;
  /* metà illuminata + ellisse del terminatore: verso il lato buio se k < ½, verso quello illuminato se k > ½ */
  const lato = cresce ? 1 : 0, gonfia = k > .5 ? lato : 1 - lato;
  const d = k <= .005 ? "" : k >= .995 ? `<circle r="${r}" class="lu"/>` : `<path class="lu" d="M0 ${-r}A${r} ${r} 0 0 ${lato} 0 ${r}A${rx.toFixed(2)} ${r} 0 0 ${gonfia} 0 ${-r}Z"/>`;
  return `<svg class="as1m" viewBox="-24 -24 48 48" aria-hidden="true"><circle r="${r}" class="sc"/>${d}<circle r="${r}" class="bo"/></svg>`;
}

/* ---------- la notte e le ore migliori ---------- */
/** la prossima notte astronomica: { da, a } (se è già notte, da = adesso) */
function notte(L) {
  const tr = data(v(L, "sun_next_setting_astro")), al = data(v(L, "sun_next_rising_astro")); if (!al) return null;
  if (tr && tr < al) return { da: tr, a: al, ora: false };
  return { da: new Date(), a: al, ora: true };   // il tramonto astronomico è già passato: siamo dentro la notte
}
/** previsioni orarie del meteo di AstroWeather ([] se non ci sono o non sono ancora arrivate) */
const previsioni = L => L.meteo ? forecast(L.meteo, "hourly") || [] : [];
/** ore della notte con la loro condizione (dalle previsioni orarie): [{ d, c, nuv, q: [alte, medie, basse] }].
    0.8.8.2 (#24): le nuvole per quota anche con gli altri nomi; se in tutta la notte una serie non supera 1, è una frazione (0–1) e la porto in %. */
function oreNotte(L, N) {
  if (!L.meteo || !N) return [];
  const F = previsioni(L), da = N.da.getTime() - 3599e3, a = N.a.getTime();
  const H = F.map(f => ({ d: data(f.datetime || f.forecast_time), c: n(daOggetto(f, "condition_percentage")), nuv: n(daOggetto(f, "cloudcover_percentage")),
    q: ["cloud_area_fraction_high", "cloud_area_fraction_medium", "cloud_area_fraction_low"].map(k => n(daOggetto(f, k))) }))
    .filter(x => x.d && x.c != null && x.d.getTime() >= da && x.d.getTime() < a);
  for (let i = 0; i < 3; i++) { const V = H.map(h => h.q[i]).filter(x => x != null); if (V.length && V.some(x => x > 0) && V.every(x => x <= 1)) H.forEach(h => { if (h.q[i] != null) h.q[i] *= 100; }); }
  if (H.length && H.every(h => h.c <= 1) && H.some(h => h.c > 0)) H.forEach(h => { h.c *= 100; });
  return H;
}
/** intervalli di ore consecutive da «buono» in su, i migliori per primi: [{ da, a, media }] */
function migliori(H) {
  const S0 = sogliaAstro(), out = []; let cur = null;
  for (const h of H) {
    if (h.c >= S0) { if (!cur) cur = { da: h.d, a: new Date(h.d.getTime() + 3600e3), tot: 0, n: 0 }; cur.a = new Date(h.d.getTime() + 3600e3); cur.tot += h.c; cur.n++; }
    else if (cur) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.map(x => ({ da: x.da, a: x.a, media: Math.round(x.tot / x.n) })).sort((x, y) => y.media - x.media || x.da - y.da);
}
/** stanotte il cielo è buono? (per Colpo d'occhio) → la condizione migliore delle ore buone, o null */
export function stanotteBuona() {
  const L = luoghi()[0]; if (!L) return null;
  const B = migliori(oreNotte(L, notte(L)));
  return B.length ? B[0].media : null;
}

/* ---------- la sezione ---------- */
const pct = x => x == null ? "—" : Math.round(x) + "%";
const tessera = (ic, k, val, sotto = "", cls = "") => `<div class="as1k ${cls}"><div class="kh"><span>${ic}</span>${k}</div><div class="kv">${val}</div>${sotto ? `<div class="ks">${sotto}</div>` : ""}</div>`;
const quando = d => { if (!d) return "—"; const oggi = new Date(), dom = new Date(oggi.getTime() + 864e5);
  const g = d.toDateString() === oggi.toDateString() ? "" : d.toDateString() === dom.toDateString() ? t("domani ", "tomorrow ") : d.toLocaleDateString(LOC, { weekday: "short" }) + " ";
  return g + hhmm(d); };
const SEEING = s => s == null ? "" : s < 1 ? t("ottimo", "excellent") : s < 1.5 ? t("buono", "good") : s < 2.5 ? t("medio", "average") : t("turbolento", "turbulent");
function bussola(b) {
  if (b == null || b === "") return "";
  if (typeof b === "string" && isNaN(+b)) return IT ? b.replace(/W/g, "O") : b;   // AstroWeather dà «NW», «SE»…
  const P = IT ? ["N", "NE", "E", "SE", "S", "SO", "O", "NO"] : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]; return P[Math.round(+b / 45) % 8];
}
function grafico(H, N) {
  if (!H.length) return "";
  const S0 = sogliaAstro();
  return `<div class="as1g" role="img" aria-label="${t("Condizione ora per ora nella notte", "Hour by hour conditions through the night")}">${H.map(h => { const [, , col] = giudizio(h.c);
    return `<div class="as1h ${h.c >= S0 ? "buona" : ""}" title="${hhmm(h.d)} · ${h.c}%"><i><u style="height:${Math.max(4, h.c)}%;background:${col}"></u></i><small>${h.d.getHours()}</small></div>`; }).join("")}</div>
    <div class="small muted as1gl">${N.ora ? t("Da adesso", "From now") : t("Dal tramonto astronomico", "From astronomical dusk")} ${t("all'alba astronomica", "to astronomical dawn")}: ${t("le colonne alte e verdi sono le ore migliori", "tall green bars are the best hours")}.</div>`;
}
/* ---------- nuvole per quota (#1): alte, medie e basse ora per ora nella notte, tre strati disegnati ----------
   0.8.8.2 (#24): ogni pastiglia ha il bordo, così «vuota» si legge «sereno» e non «manca il dato»; sotto, in parole, quanto arrivano a coprire stanotte.
   Se AstroWeather non le manda lo dico invece di non mostrare niente. */
const STRATI = () => [t("alte", "high"), t("medie", "mid"), t("basse", "low")];
function quote(H) {
  if (!H.length) return "";
  if (!H.some(h => h.q.some(x => x != null))) return `<div class="small muted as1gl as1no">☁️ ${t("Nuvole per quota: AstroWeather non le manda nelle previsioni ora per ora.", "Clouds by height: AstroWeather doesn't send them in the hourly forecast.")}</div>`;
  const col = h => `<div class="as1qh" title="${hhmm(h.d)} · ${STRATI().map((n, i) => n + " " + (h.q[i] == null ? "—" : Math.round(h.q[i]) + "%")).join(" · ")}">${h.q.map(x =>
    `<i class="${x == null ? "nd" : ""}" style="--o:${x == null ? 0 : (Math.min(100, Math.max(0, x)) / 100).toFixed(2)}"></i>`).join("")}<small>${h.d.getHours()}</small></div>`;
  /* il massimo di ogni strato nella notte, in parole */
  const max = [0, 1, 2].map(i => { const V = H.map(h => h.q[i]).filter(x => x != null); return V.length ? Math.round(Math.max(...V)) : null; });
  const riass = max.every(x => x == null || x < 5) ? t("stanotte niente nuvole previste", "no clouds forecast tonight")
    : t("stanotte al massimo: ", "tonight at most: ") + STRATI().map((s0, i) => s0 + " " + (max[i] == null ? "—" : max[i] + "%")).join(" · ");
  return `<div class="as1q"><div class="as1ql">${STRATI().map(n => `<span>${n}</span>`).join("")}<small></small></div><div class="as1qg" role="img" aria-label="${t("Nuvole alte, medie e basse ora per ora nella notte", "High, mid and low clouds hour by hour through the night")}: ${esc(riass)}">${H.map(col).join("")}</div></div>
    <div class="small muted as1gl">☁️ ${t("Nuvole per quota: più è bianco, più è coperto; vuoto = sereno. Le nuvole alte e sottili disturbano meno di quelle basse.", "Clouds by height: the whiter, the more covered; empty = clear. Thin high clouds disturb less than low ones.")} <b class="as1qs">${esc(riass[0].toUpperCase() + riass.slice(1))}.</b></div>`;
}
/** perché mancano i dati (0.8.8.2, #24): il meteo non disponibile, niente valori di adesso, niente previsioni della notte. Con l'entità da controllare. */
function mancano(L, N, H) {
  const ent = L.meteo || Object.values(L.sensori)[0], dove = `<code>${esc(ent)}</code>`;
  const st = { unavailable: t("non disponibile", "unavailable"), unknown: t("sconosciuto", "unknown") }[S[L.meteo]?.state] || S[L.meteo]?.state || "—";
  if (L.meteo && !ok(L.meteo)) return t(`Il meteo di AstroWeather ${dove} adesso è «${esc(st)}»: i valori tornano quando l'integrazione riprende a scaricare i dati.`, `AstroWeather's weather ${dove} is «${esc(st)}» right now: values come back when the integration downloads data again.`);
  const base = ["cloudcover_percentage", "seeing", "seeing_percentage", "transparency_percentage", "humidity"].filter(k => n(v(L, k)) != null).length;
  if (!base) return t(`Non trovo i valori di adesso (nuvole, seeing, trasparenza, umidità) né negli attributi di ${dove} né nei sensori di AstroWeather. Guardali in Home Assistant → Strumenti per sviluppatori → Stati.`, `I can't find the current values (clouds, seeing, transparency, humidity) in the attributes of ${dove} or in AstroWeather's sensors. Check them in Home Assistant → Developer tools → States.`);
  if (L.meteo && N && !H.length) return previsioni(L).length ? t("Le previsioni ora per ora di AstroWeather non coprono la prossima notte.", "AstroWeather's hourly forecast doesn't cover the next night.")
    : t(`Le previsioni ora per ora di ${dove} non sono (ancora) arrivate.`, `The hourly forecast of ${dove} hasn't arrived (yet).`);
  return "";
}
function luogo(L, tanti) {
  const c = n(v(L, "condition_percentage")), [, gt, col] = c == null ? [0, "—", "var(--tx3)"] : giudizio(c);
  const N = notte(L), H = oreNotte(L, N), B = migliori(H);
  const ill = n(v(L, "moon_phase")), ico = v(L, "moon_icon"), fase = FASI()[ico] || "";
  const ws = n(v(L, "wind_speed")), wu = L.meteo ? attr(L.meteo, "wind_speed_unit") || "m/s" : "m/s", see = n(v(L, "seeing")), seeP = n(v(L, "seeing_percentage"));
  const buio = n(v(L, "deep_sky_darkness"));
  const nomeL = tanti ? `<span class="small muted">· ${esc(String(attr(L.meteo, "location_name") || nm(L.meteo || Object.values(L.sensori)[0]))).replace(/^astroweather\s*/i, "")}</span>` : "";
  const migl = B.length ? B.slice(0, 2).map((x, i) => `<b>${hhmm(x.da)}–${hhmm(x.a)}</b> <span style="color:${giudizio(x.media)[2]}">${x.media}%</span>${i === 0 && B.length > 1 ? " · " : ""}`).join("")
    : H.length ? t("stanotte nessuna ora da «buono» in su", "no hour rated «good» or better tonight") : "";
  return `<div class="as1l">
    <div class="as1t"><div class="as1c" style="--c:${col};--p:${c == null ? 0 : Math.round(c)}"><b>${c == null ? "—" : Math.round(c)}<small>%</small></b><span>${esc(gt)}</span></div>
      <div class="as1tx"><b>${t("Condizioni per osservare", "Observing conditions")} ${nomeL}</b>
        <span>${N ? (N.ora ? t("È notte astronomica fino alle ", "Astronomical night until ") + hhmm(N.a) : t("Notte astronomica ", "Astronomical night ") + quando(N.da) + " → " + quando(N.a)) : ""}${buio ? " · " + t("buio vero ", "true darkness ") + durata(buio) : ""}</span>
        ${migl ? `<span class="as1b">✨ ${t("Ore migliori", "Best hours")}: ${migl}</span>` : ""}</div></div>
    ${grafico(H, N)}${quote(H)}
    ${(() => { const m = mancano(L, N, H); return m ? `<div class="note1 as1m0">ℹ️ ${m}</div>` : ""; })()}
    <div class="as1kg">
      ${tessera("☁️", t("Nuvole", "Clouds"), pct(n(v(L, "cloudcover_percentage"))), (() => { const Q = ["cloud_area_fraction_high", "cloud_area_fraction_medium", "cloud_area_fraction_low"].map(k => n(v(L, k)));
        return Q.some(x => x != null) ? STRATI().map((s0, i) => s0 + " " + pct(Q[i])).join(" · ") : ""; })())}
      ${tessera("🌀", "Seeing", see != null ? fnum(see, 1) + "″" : pct(seeP), see != null ? SEEING(see) + (seeP != null ? " · " + pct(seeP) : "") : "")}
      ${tessera("🔍", t("Trasparenza", "Transparency"), pct(n(v(L, "transparency_percentage"))))}
      ${tessera("💧", t("Umidità (2 m)", "Humidity (2 m)"), pct(n(v(L, "humidity"))), n(v(L, "dewpoint")) != null ? t("rugiada ", "dew point ") + fnum(n(v(L, "dewpoint")), 0) + "°" : "")}
      ${tessera("💨", t("Vento (10 m)", "Wind (10 m)"), ws == null ? "—" : fnum(ws, ws < 10 ? 1 : 0) + " " + esc(wu), esc(bussola(v(L, "wind_bearing"))))}
      ${tessera(luna(ill == null ? 0 : ill / 100, crescente(ico)), t("Luna", "Moon"), pct(ill), esc(fase), "lu")}
      ${tessera("🌅", t("Tramonta il Sole", "Sunset"), "↓ " + quando(data(v(L, "sun_next_setting"))), "↑ " + t("sorge ", "rises ") + quando(data(v(L, "sun_next_rising"))))}
      ${tessera("🌙", t("Sorge la Luna", "Moonrise"), "↑ " + quando(data(v(L, "moon_next_rising"))), "↓ " + t("tramonta ", "sets ") + quando(data(v(L, "moon_next_setting"))))}
    </div></div>`;
}
/** la sezione «🔭 Cielo stellato» della pagina Meteo (vuota senza AstroWeather) */
export function astroCard() {
  const LL = luoghi(); if (!LL.length) return "";
  return card("🔭 " + t("Cielo stellato", "Starry sky"), LL.map(L => luogo(L, LL.length > 1)).join(`<hr class="as1hr">`)
    + `<div class="small muted as1f">${t("Dati di AstroWeather (7Timer!, Met.no). La condizione unisce nuvole, seeing, trasparenza, vento, rugiada e Luna: più è alta, meglio si vede.", "Data from AstroWeather (7Timer!, Met.no). The condition combines clouds, seeing, transparency, wind, dew and the Moon: the higher, the better.")}</div>`,
    { cls: "span3 as1" });
}
/* 👁️ Colpo d'occhio: 🔭 in alto quando stanotte il cielo è buono (tocca: pagina Meteo) */
STRIP.push(() => {
  if (UI.page !== "colpo" || LAYOUT.meteo?.astroColpo === false || !haAstro()) return "";
  const b = stanotteBuona(); if (b == null) return "";
  return `<button class="pillv as1p" data-act="go" data-id="meteo" title="${t("Stanotte il cielo è buono per osservare", "Tonight the sky is good for observing")}">🔭 ${b}%</button>`;
});
