/* 'Nduja Dashboard — avvio veloce: subito il nucleo, la Home e le Impostazioni;
   le altre pagine si caricano un attimo dopo, mentre la Home è già sullo schermo. */
import { tuttePronte } from "./core.js";
import "./leggibilita.js";
import "./edit.js";
import "./riassunto.js";
import "./trascina.js";
import "./scorri.js";
import "./climadisegni.js";
import "./luce.js";
import "./salvaschermo.js";
import "./sfondi.js";
import "./fluido.js";
import "./assistente.js";
import "./codice.js";
import "./badge.js";
import "./raccoltacrea.js";
import "./grafici.js";
import "./plance.js";
import "./lavoro.js";
import "./pages/benvenuto.js";
import "./pages/home.js";
import "./pages/colpo.js";
import "./pages/custom.js";
import "./pages/impostazioni.js";

const DOPO = ["luci", "clima", "aria", "caldaia", "energia", "acqua", "meteo", "tapparelle", "dispositivi", "batterie", "elettrodomestici", "musica", "alexa", "media", "film", "robot", "irrigazione", "piante", "auto", "carburante", "sicurezza", "citofono", "telecamere", "calendario", "liste", "cucina", "scadenze", "faccende", "bacheca", "chat", "squadra", "formula1", "natale", "automazioni", "rete", "aggiornamenti"];
const carica = () => Promise.all(DOPO.map(p => import(`./pages/${p}.js`).catch(e => console.error("nduja", p, e)))).then(tuttePronte);
(window.requestIdleCallback || (f => setTimeout(f, 200)))(carica, { timeout: 1200 });
