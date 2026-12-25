/* 'Nduja Dashboard — la casa di esempio: un finto Home Assistant completo (stati, aree, piani, dispositivi, servizi, liste,
   chat, piante, telecamere disegnate, musica, assistente vocale…), tutto in memoria.
   Un'unica fonte per due usi:
   - la plancia vera, «🏡 Casa di esempio» (js/esempio.js): niente arriva a Home Assistant e niente resta quando si esce;
   - la prova degli sviluppatori, tools/mock/host.html (con le scelte di prova «mock…» in localStorage, vedi tools/mock/README.md).
   Si carica solo quando serve (import dinamico): chi non apre la casa di esempio non la scarica.
   casaFinta({ ls, w, log, versione }):
     ls = dove leggere le scelte di prova e salvare i dati (un oggetto con getItem/setItem/removeItem; predefinito localStorage);
     w = dove mettere le funzioni di prova (mockStati, mockSvc, mockAlexa…; predefinito window);
     log = funzione per i messaggi di prova (predefinita: niente); versione = la versione che il finto Home Assistant dichiara;
     camAudio = false: la diretta finta delle telecamere senza il tono di prova.
   Restituisce { conn, auth, fetch }: la connessione, l'autenticazione finta e fetch(url, opzioni), che risponde alle chiamate REST
   di Home Assistant che conosce (null per le altre). Le immagini sono disegni nostri in questa cartella. */
import { jellyfinFinto } from "./jellyfin.js";
import { mealieFinto } from "./mealie.js";
import { bambuFinto } from "./bambu.js";
import { costoBolletta, periodiChiusi, fasciaDi } from "../js/bollettacalc.js";
const IMG = new URL("./", import.meta.url).href;

export function casaFinta(O = {}) {
  /* stessi nomi del codice di prova: qui dentro localStorage, window e console sono quelli scelti da chi chiama */
  const localStorage = O.ls || globalThis.localStorage, window = O.w || globalThis;
  const console = { log: O.log || (() => {}), warn: (...a) => globalThis.console.warn(...a), error: (...a) => globalThis.console.error(...a) };
  /* tipo di casa di prova (0.7.66): mockCasa = "contatore" | "contatore-w" | "stazione" al posto dei dati delle sezioni; lo sposto in mockTipoCasa */
  { const v = localStorage.getItem("mockCasa"); if (v && !/^\s*\{/.test(v)) { localStorage.setItem("mockTipoCasa", v.trim()); localStorage.setItem("mockCasa", "{}"); } }
  const TIPO_CASA = localStorage.getItem("mockTipoCasa") || "";
  const now = Date.now()/1000, H = 3600;
  const st = (s, a = {}, ago = 600) => ({ s, a, lc: now - ago });
  /* liste (0.7.39), dati inventati: tre liste todo.* con voci, scadenze e funzioni diverse (supported_features come in Home Assistant).
     Le voci cambiano con i servizi todo.* e todo/item/move; todo/item/subscribe le manda in tempo reale. mockNoTodoSub: niente abbonamento (si usa todo/item/list). */
  const gg = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const ggh = (n, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.toISOString(); };
  let TODO_N = 100;
  const vt = (summary, x = {}) => ({ uid: String(++TODO_N), summary, status: "needs_action", ...x });
  const TODO = {
    "todo.shopping_list": [vt("Latte"), vt("Pane", { description: "integrale" }), vt("Uova"), vt("Pomodorini"), vt("Banane"), vt("Mozzarella", { description: "2 da 125 g" }), vt("Petto di pollo"),
      vt("Spaghetti"), vt("Acqua frizzante"), vt("Detersivo piatti"), vt("Carta igienica"), vt("Lettiera gatto"), vt("Caffè", { status: "completed" }), vt("Shampoo", { status: "completed" })],
    "todo.cose_da_fare": [vt("Pagare la bolletta della luce", { due: gg(-1) }), vt("Prenotare il tagliando dell'auto", { due: ggh(0, 18) }), vt("Chiamare l'idraulico", { due: gg(1), description: "perdita sotto il lavello" }),
      vt("Rinnovare l'assicurazione di casa", { due: gg(12) }), vt("Regalo per la nonna", { description: "domenica a pranzo" }), vt("Sistemare la cantina"), vt("Ritirare la raccomandata", { status: "completed", due: gg(-2) })],
    "todo.commissioni": [vt("Restituire il libro in biblioteca", { due: gg(3) }), vt("Portare le scarpe dal calzolaio")],
    /* scadenze (0.7.40): categoria, ripetizione e importo nella descrizione, come le scrive la plancia */
    "todo.scadenze": [vt("Bolletta della luce", { due: gg(-2), description: "🏷️ Bollette · 🔁 Ogni 2 mesi · 💰 82,40 €" }), vt("Revisione auto", { due: gg(0), description: "🏷️ Auto · 🔁 Ogni 2 anni\nofficina Rossi, via Roma 12" }),
      vt("Dentista, controllo", { due: ggh(1, 16, 30), description: "🏷️ Salute\nportare la tessera sanitaria" }), vt("Rata del condominio", { due: gg(3), description: "🏷️ Casa · 🔁 Ogni 3 mesi · 💰 210,00 €" }),
      vt("Netflix", { due: gg(5), description: "🏷️ Abbonamenti · 🔁 Ogni mese · 💰 13,99 €" }), vt("Compleanno di Anna", { due: gg(12), description: "🏷️ Altro · 🔁 Ogni anno" }),
      vt("Bollo auto", { due: gg(20), description: "🏷️ Auto · 🔁 Ogni anno · 💰 247,00 €" }), vt("Rinnovo carta d'identità", { due: gg(150), description: "🏷️ Documenti" }),
      vt("Garanzia della lavatrice", { description: "🏷️ Documenti\nscontrino nel cassetto dello studio" }), vt("Assicurazione casa", { status: "completed", due: gg(-6), description: "🏷️ Casa · 💰 186,00 €" })],
  };
  if (localStorage.getItem("mockVuote")) for (const k of ["todo.shopping_list", "todo.scadenze"]) TODO[k] = TODO[k].filter(x => x.status === "completed");
  const TODO_F = { "todo.shopping_list": 79, "todo.cose_da_fare": 127, "todo.commissioni": 95, "todo.scadenze": 127 };
  /* 🍳 Mealie (0.8.21): ricette, piano pasti e foto inventate (mealie.js; mockNoMealie lo toglie, mockMealieLista aggiunge la sua lista della spesa) */
  const MLF = mealieFinto({ ls: localStorage });
  Object.assign(TODO, MLF.todo); for (const k in MLF.todo) TODO_F[k] = 15;
  /* mockNoScadenze: niente lista delle scadenze (prova di «Crea la lista Scadenze»; mockNoFlow = Local To-do non si può creare da qui) */
  if (localStorage.getItem("mockNoScadenze")) delete TODO["todo.scadenze"];
  const TODO_SUB = {};
  const nTodo = id => String(TODO[id].filter(x => x.status !== "completed").length);
  /* acqua (0.7.44): [portata adesso in L/min, da quanti minuti] */
  const ACQUA_M = { perdita: [0.6, 135], doccia: [8.4, 6], ferma: [0, 50] }[localStorage.getItem("mockAcqua") || "perdita"] || [0.6, 135];
  const ENT = {
    "zone.home": st("2", { friendly_name: "Casa", latitude: 41.89, longitude: 12.49 }),
    "person.mario": st("Lavoro", { friendly_name: "Mario", user_id: "u1", latitude: 41.95, longitude: 12.52, device_trackers: ["device_tracker.apple_watch", "device_tracker.iphone_di_mario"] }, 3.2*H),
    "person.anna": st("home", { friendly_name: "Anna", user_id: "u2", latitude: 41.89, longitude: 12.49, device_trackers: ["device_tracker.iphone_di_anna"] }, 5*H),
    "person.marco": st("not_home", { friendly_name: "Marco", user_id: "u3", device_trackers: ["device_tracker.pixel_demo", "device_tracker.pixel_di_marco"] }, 26*H),
    "device_tracker.pixel_di_marco": st("not_home", { source_type: "gps", latitude: 41.97, longitude: 12.61, gps_accuracy: 12, friendly_name: "Pixel di Marco" }),
    /* lista della spesa (chat 0.7.38: «condividi un elemento della lista») */
    "todo.shopping_list": st(nTodo("todo.shopping_list"), { friendly_name: "Lista della spesa", supported_features: TODO_F["todo.shopping_list"] }),
    "todo.cose_da_fare": st(nTodo("todo.cose_da_fare"), { friendly_name: "Cose da fare", supported_features: TODO_F["todo.cose_da_fare"] }),
    "todo.commissioni": st(nTodo("todo.commissioni"), { friendly_name: "Commissioni", supported_features: TODO_F["todo.commissioni"] }),
    ...(TODO["todo.scadenze"] ? { "todo.scadenze": st(nTodo("todo.scadenze"), { friendly_name: "Scadenze", supported_features: 127 }) } : {}),
    "zone.lavoro": st("1", { friendly_name: "Lavoro" }),
    "device_tracker.iphone_di_mario": st("Lavoro", { source_type: "gps", friendly_name: "iPhone di Mario" }),
    "device_tracker.apple_watch": st("Lavoro", { source_type: "gps", friendly_name: "Apple Watch" }),
    "sensor.iphone_di_mario_battery_level": st("64", { device_class: "battery", unit_of_measurement: "%", friendly_name: "iPhone di Mario Battery Level" }),
    "sensor.iphone_di_mario_battery_state": st("Charging", { friendly_name: "iPhone di Mario Battery State" }),
    "device_tracker.iphone_di_anna": st("home", { source_type: "gps", friendly_name: "iPhone di Anna" }),
    "sensor.iphone_di_anna_battery_level": st("14", { device_class: "battery", unit_of_measurement: "%", friendly_name: "iPhone di Anna Battery Level" }),
    "sensor.iphone_di_anna_battery_state": st("Not Charging", { friendly_name: "iPhone di Anna Battery State" }),
    "weather.f1_weather": st("sunny", { friendly_name: "F1 Weather", temperature: 34, humidity: 30 }),
    "weather.forecast_casa": st("rainy", { friendly_name: "Forecast Casa", temperature: 19, humidity: 80, wind_speed: 12, wind_speed_unit: "km/h", wind_bearing: 315, wind_gust_speed: 27.4,
      pressure: 1008.4, pressure_unit: "hPa", dew_point: 15.4, cloud_coverage: 92, uv_index: 1, visibility: 9.5, visibility_unit: "km", temperature_unit: "°C", precipitation_unit: "mm",
      supported_features: 3, attribution: "Dati meteo inventati per le prove di 'Nduja" }),
    "light.soggiorno": st("on", { friendly_name: "Lampadario soggiorno", brightness: 200, color_mode: "color_temp", supported_color_modes: ["color_temp"], color_temp_kelvin: 2900, min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, rgb_color: [255, 176, 102] }),
    "light.cucina": st("off", { friendly_name: "Luce cucina", supported_color_modes: ["onoff"] }),
    /* luci 0.7.27: colori, effetti, gruppo (giardino), interruttore che comanda una luce (cantina) */
    "light.led_tv_soggiorno": st("on", { friendly_name: "LED TV soggiorno", brightness: 150, color_mode: "hs", supported_color_modes: ["color_temp", "hs"], hs_color: [262, 69], rgb_color: [132, 80, 255], min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500, effect_list: ["Solid", "Blink", "Breathe", "Wipe", "Wipe Random", "Random Colors", "Sweep", "Dynamic", "Colorloop", "Rainbow", "Scan", "Scan Dual", "Fade", "Theater", "Theater Rainbow", "Running", "Saw", "Twinkle", "Dissolve", "Dissolve Rnd", "Sparkle", "Sparkle Dark", "Sparkle+", "Strobe", "Strobe Rainbow", "Strobe Mega", "Blink Rainbow", "Android", "Chase", "Chase Random", "Chase Rainbow", "Chase Flash", "Chase Flash Rnd", "Rainbow Runner", "Colorful", "Traffic Light", "Sweep Random", "Chase 2", "Aurora", "Stream", "Scanner", "Lighthouse", "Fireworks", "Rain", "Tetrix", "Fire Flicker", "Gradient", "Loading", "Rolling Balls", "Fairy", "Two Dots", "Fairytwinkle", "Running Dual", "Halloween", "Chase 3", "Tri Wipe", "Tri Fade", "Lightning", "ICU", "Multi Comet"], effect: "Aurora" }),
    /* Natale (0.7.54): albero Twinkly (luce con gli effetti e la sua modalità), presepe, stella e una presa con l'etichetta «Natale» */
    "light.albero_di_natale_2": st("on", { friendly_name: "Albero di Natale", supported_color_modes: ["rgb"], color_mode: "rgb", rgb_color: [255, 190, 110], brightness: 204, supported_features: 4,
      effect_list: ["0 Snake", "1 Vertical Flag", "2 Candy Cane", "3 Diagonal", "4 UpDown", "5 Color Explosion", "6 Horizontal Flag", "7 Glow", "8 Neve lenta"], effect: "2 Candy Cane" }),
    "select.albero_di_natale_modalita": st("movie", { friendly_name: "Albero di Natale Modalità", options: ["color", "demo", "effect", "movie", "off", "playlist", "rt"] }),
    "switch.presepe": st("off", { friendly_name: "Presepe" }),
    "light.stella_balcone": st("on", { friendly_name: "Stella cometa balcone", supported_color_modes: ["onoff"], color_mode: "onoff" }),
    "switch.presa_giardino": st("off", { friendly_name: "Presa giardino" }),
    "light.giardino_vialetto": st("off", { friendly_name: "Vialetto giardino", supported_color_modes: ["brightness"] }),
    "light.giardino_portico": st("on", { friendly_name: "Portico", brightness: 255, color_mode: "brightness", supported_color_modes: ["brightness"] }),
    "light.giardino": st("on", { friendly_name: "Luci giardino", brightness: 255, color_mode: "brightness", supported_color_modes: ["brightness"], entity_id: ["light.giardino_vialetto", "light.giardino_portico"] }),
    "switch.luce_cantina": st("off", { friendly_name: "Luce cantina" }),
    "switch.relay_1": st("off", { friendly_name: "Relè 1", device_class: "switch" }),
    "climate.soggiorno": st("cool", { friendly_name: "Clima soggiorno", current_temperature: 25, temperature: 23, hvac_modes: ["off","cool","heat","dry","fan_only","auto"], hvac_action: "cooling", fan_mode: "high", fan_modes: ["auto","low","medium","high"], swing_mode: "vertical", swing_modes: ["off","vertical","horizontal","both"] }, 40 * 60),
    /* clima animato (0.7.25): split che scalda piano, termostato, radiatore a riposo, deumidificatore, split spento */
    "climate.cucina": st("heat", { friendly_name: "Split cucina", current_temperature: 19.5, temperature: 21, hvac_modes: ["off","cool","heat","dry","fan_only"], fan_mode: "low", fan_modes: ["low","medium","high"], swing_mode: "off", swing_modes: ["off","vertical"] }, 2 * H + 600),
    /* 0.8.15: lo split della cucina (senza hvac_action, come quelli a infrarossi) ha una presa che misura potenza ed energia sullo stesso dispositivo */
    "sensor.split_cucina_potenza": st("780", { device_class: "power", state_class: "measurement", unit_of_measurement: "W", friendly_name: "Split cucina potenza" }, 60),
    "sensor.split_cucina_energia": st("412.8", { device_class: "energy", state_class: "total_increasing", unit_of_measurement: "kWh", friendly_name: "Split cucina energia" }, 60),
    "climate.termostato_corridoio": st("heat", { friendly_name: "Termostato corridoio", current_temperature: 19.8, temperature: 20.5, hvac_modes: ["off","heat"], hvac_action: "heating" }),
    "climate.radiatore_lavanderia": st("heat", { friendly_name: "Radiatore lavanderia", current_temperature: 21.2, temperature: 21, hvac_modes: ["off","heat"], hvac_action: "idle" }),
    "climate.deumidificatore_lavanderia": st("dry", { friendly_name: "Deumidificatore lavanderia", current_temperature: 21, hvac_modes: ["off","dry","fan_only"], fan_mode: "2", fan_modes: ["1","2","3"] }),
    /* cronotermostato (0.8.10, #1): un BTicino Smarther con l'integrazione Netatmo, in modalità «programma», con due programmi creati nell'app
       (elenco nel select della casa Netatmo, come select.myhome di Home Assistant) */
    "climate.smarther_cucina": st("auto", { friendly_name: "Smarther cucina", current_temperature: 19.6, temperature: 20, min_temp: 7, max_temp: 30, target_temp_step: 0.5, hvac_modes: ["auto", "heat", "off"], hvac_action: "heating",
      preset_mode: "schedule", preset_modes: ["away", "boost", "frost_guard", "schedule"], selected_schedule: "Inverno", selected_schedule_id: "5f3a1b2c", supported_features: 401 }),
    "select.casa": st("Inverno", { friendly_name: "Casa", options: ["Inverno", "Settimana corta"] }),
    "climate.camera_ospiti": st("off", { friendly_name: "Clima esterno veranda", current_temperature: 17, temperature: 22, hvac_modes: ["off","cool","heat","fan_only"] }),
    "binary_sensor.finestra_soggiorno": st("on", { device_class: "window", friendly_name: "Finestra soggiorno" }, 1500),
    "binary_sensor.lucernario_studio": st("on", { device_class: "window", friendly_name: "Lucernario studio" }, 900),
    "binary_sensor.porta_ingresso": st("on", { device_class: "door", friendly_name: "Porta ingresso" }, 1500),
    "sensor.temp_soggiorno": st("22.4", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Temperatura soggiorno", state_class: "measurement" }),
    /* caldaia (0.7.37), dati inventati: caldaia «Ariston» finta (integrazione ariston, dispositivo dev_a) con fiamma, modulazione, mandata e ritorno, pressione, esterna,
       modalità estate/inverno, mandata impostata, un circuito (climate: esce dal Clima), una zona che è un termostato vero (resta nel Clima), acqua calda (water_heater) e pompa.
       mockCaldaia: "off" (ferma), "acs" (acqua calda in uso), "otgw" (al posto della Ariston un OpenTherm Gateway, con i sensori «diagnostici»);
       mockCaldaiaErr: errore e pressione bassa; mockNoCaldaia: nessuna caldaia; mockNoGas: niente contatore del gas */
    ...(() => { if (localStorage.getItem("mockNoCaldaia")) return {};
      const M = localStorage.getItem("mockCaldaia") || "", err = localStorage.getItem("mockCaldaiaErr"), ferma = M === "off" || localStorage.getItem("mockIbrida") === "hp", acs = M === "acs", on = !ferma;
      const T = (v, n, x = {}) => st(String(v), { device_class: "temperature", unit_of_measurement: "°C", state_class: "measurement", friendly_name: n, ...x }, 300);
      if (M === "otgw") return {
        "climate.otgw_thermostat": st("heat", { friendly_name: "OpenTherm Gateway Thermostat", current_temperature: 20.1, temperature: 20.5, hvac_modes: ["heat"], hvac_action: on ? "heating" : "idle", min_temp: 1, max_temp: 30, target_temp_step: 0.5 }),
        "binary_sensor.otgw_flame": st(on ? "on" : "off", { friendly_name: "OpenTherm Gateway Flame" }, 240),
        "binary_sensor.otgw_central_heating_1": st(on && !acs ? "on" : "off", { friendly_name: "OpenTherm Gateway Central heating 1" }),
        "binary_sensor.otgw_central_heating_2": st("off", { friendly_name: "OpenTherm Gateway Central heating 2" }),
        "binary_sensor.otgw_hot_water": st(acs ? "on" : "off", { friendly_name: "OpenTherm Gateway Hot water" }),
        "binary_sensor.otgw_dhw_present": st("on", { friendly_name: "OpenTherm Gateway DHW present" }),
        "binary_sensor.otgw_fault_indication": st(err ? "on" : "off", { device_class: "problem", friendly_name: "OpenTherm Gateway Fault indication" }, 900),
        "binary_sensor.otgw_low_water_pressure": st(err ? "on" : "off", { device_class: "problem", friendly_name: "OpenTherm Gateway Low water pressure" }, 900),
        "binary_sensor.otgw_service_required": st("off", { device_class: "problem", friendly_name: "OpenTherm Gateway Service required" }),
        "sensor.otgw_boiler_water_temperature": T(on ? 48 : 31, "OpenTherm Gateway Boiler water temperature"),
        "sensor.otgw_return_water_temperature": T(on ? 39 : 29, "OpenTherm Gateway Return water temperature"),
        "sensor.otgw_relative_modulation_level": st(on ? "35" : "0", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "OpenTherm Gateway Relative modulation level" }),
        "sensor.otgw_ch_water_pressure": st(err ? "0.6" : "1.2", { device_class: "pressure", unit_of_measurement: "bar", state_class: "measurement", friendly_name: "OpenTherm Gateway Central heating water pressure" }),
        "sensor.otgw_control_setpoint": T(on ? 52 : 10, "OpenTherm Gateway Control setpoint"),
        "sensor.otgw_max_ch_water_setpoint": T(70, "OpenTherm Gateway Max CH water setpoint"),
        "sensor.otgw_dhw_temperature": T(acs ? 43 : 47, "OpenTherm Gateway DHW temperature"),
        "sensor.otgw_dhw_setpoint": T(50, "OpenTherm Gateway DHW setpoint"),
        "sensor.otgw_outside_temperature": T(8, "OpenTherm Gateway Outside temperature"),
        "sensor.otgw_oem_fault_code": st(err ? "37" : "0", { friendly_name: "OpenTherm Gateway OEM fault code" }, 900),
      };
      return {
        "sensor.ariston_ch_flow_temp": T(on ? 52 : 34, "Ariston CH flow"),
        "sensor.ariston_ch_return_temp": T(on ? 41 : 32, "Ariston CH return"),
        "binary_sensor.ariston_flame": st(on ? "on" : "off", { friendly_name: "Ariston Flame" }, 420),
        "sensor.ariston_burner_modulation": st(on ? (acs ? "88" : "64") : "0", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "Ariston Burner modulation" }),
        "sensor.ariston_ch_pressure": st(err ? "0.7" : "1.4", { device_class: "pressure", unit_of_measurement: "bar", state_class: "measurement", friendly_name: "Ariston CH pressure" }),
        "sensor.ariston_outside_temperature": T(9.5, "Ariston Outside temperature"),
        "binary_sensor.ariston_pump": st(on ? "on" : "off", { friendly_name: "Ariston Pump" }),
        "binary_sensor.ariston_dhw_active": st(acs ? "on" : "off", { friendly_name: "Ariston DHW active" }),
        "select.ariston_plant_mode": st("winter", { friendly_name: "Ariston Plant mode", options: ["summer", "winter", "heating_only", "off"] }),
        "number.ariston_ch_flow_setpoint": st("55", { friendly_name: "Ariston CH flow setpoint", min: 20, max: 80, step: 1, unit_of_measurement: "°C" }),
        "climate.caldaia_circuito": st("heat", { friendly_name: "Caldaia circuito riscaldamento", current_temperature: on ? 52 : 34, temperature: 55, min_temp: 20, max_temp: 80, target_temp_step: 1, hvac_modes: ["off", "heat"], hvac_action: on && !acs ? "heating" : "idle" }),
        "climate.ariston_zona_1": st("heat", { friendly_name: "Ariston Zona giorno", current_temperature: 20.4, temperature: 21, min_temp: 5, max_temp: 30, target_temp_step: 0.5, hvac_modes: ["off", "heat", "auto"], hvac_action: on && !acs ? "heating" : "idle" }),
        "water_heater.ariston": st("comfort", { friendly_name: "Ariston Acqua calda", current_temperature: acs ? 44 : 48, temperature: 50, min_temp: 40, max_temp: 65, target_temp_step: 1, operation_list: ["off", "comfort", "eco", "boost"], operation_mode: "comfort", supported_features: 3 }),
        "sensor.ariston_errore": st(err ? "E99" : "0", { friendly_name: "Ariston Errore", ...(err ? { description: "Errore inventato di prova: bruciatore in blocco" } : {}) }, 900),
        /* pompa di calore collegata (0.8.5.1), dati inventati. mockIbrida: "hp" (scalda la pompa), "gas" (scalda la caldaia), "insieme" */
        ...(() => { const I = localStorage.getItem("mockIbrida"); if (!I) return {};
          const hp = I !== "gas", E = (v, n, x = {}) => st(String(v), { device_class: "energy", unit_of_measurement: "kWh", state_class: "total", last_reset: "@-6h", friendly_name: n, ...x }, 600);
          return {
            "binary_sensor.ariston_heat_pump": st(hp ? "on" : "off", { friendly_name: "Ariston Heat pump on" }, 1800),
            "sensor.ariston_heat_pump_power": st(hp ? "1240" : "0", { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: "Ariston Heat pump power" }),
            "sensor.ariston_heat_pump_cop": st(hp ? "3.4" : "0", { state_class: "measurement", friendly_name: "Ariston Heat pump COP" }),
            "select.ariston_hybrid_mode": st(I === "gas" ? "Only boiler" : I === "insieme" ? "Auto" : "Only HP", { friendly_name: "Ariston Hybrid mode", options: ["Auto", "Only boiler", "Only HP", "Emergency only boiler"] }),
            "sensor.ariston_ch_electricity_consumption": E(hp ? 6.2 : 0, "Ariston central heating electricity consumption"),
            "sensor.ariston_dhw_electricity_consumption": E(1.1, "Ariston domestic hot water electricity consumption"),
            "sensor.ariston_ch_gas_consumption": E(I === "hp" ? 0 : 9.4, "Ariston central heating gas consumption"),
            "sensor.ariston_dhw_gas_consumption": E(0.8, "Ariston domestic hot water gas consumption"),
            "sensor.ariston_electricity_consumption_for_heating_last_month": st("142", { device_class: "energy", unit_of_measurement: "kWh", friendly_name: "Ariston electricity consumption for heating last month" }),
            "sensor.ariston_gas_consumption_for_heating_last_month": st("38", { device_class: "energy", unit_of_measurement: "kWh", friendly_name: "Ariston gas consumption for heating last month" }),
          }; })(),
      };
    })(),
    /* pompa di calore da sola (0.8.37, #37), dati inventati. mockPdc: "daikin" (idronica con mandata, acqua calda, potenza, COP, elettricità, calore prodotto,
       sbrinamento), "ariston" (una pompa di calore pura di una marca «da caldaia», senza fiamma né gas), "split" (solo uno split aria-aria di una marca di pompe di calore).
       mockPdcStato: "off" (ferma), "cool" (raffresca), "sbrina", "acs" (acqua calda). Di solito insieme a mockNoCaldaia. */
    ...(() => { const P = localStorage.getItem("mockPdc"), Z = localStorage.getItem("mockPdcStato") || "";
      if (!P) return {};
      const on = Z !== "off", cool = Z === "cool", sb = Z === "sbrina", acs = Z === "acs";
      const T = (v, n) => st(String(v), { device_class: "temperature", unit_of_measurement: "°C", state_class: "measurement", friendly_name: n }, 300);
      const E = (v, n) => st(String(v), { device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing", friendly_name: n }, 600);
      if (P === "split") return { "climate.split_studio": st("heat", { friendly_name: "Split studio", current_temperature: 19.4, temperature: 21, min_temp: 16, max_temp: 31, target_temp_step: 0.5, hvac_modes: ["off", "heat", "cool", "dry", "fan_only", "heat_cool"], hvac_action: "heating", fan_mode: "auto", fan_modes: ["auto", "1", "2", "3"] }),
        "sensor.split_studio_temperatura_esterna": T(9, "Split studio temperatura esterna") };
      if (P === "ariston") return {
        "water_heater.nimbus_acqua_calda": st("eco", { friendly_name: "Nimbus Acqua calda", current_temperature: 46, temperature: 48, min_temp: 35, max_temp: 55, target_temp_step: 1, operation_list: ["off", "eco", "heat_pump", "boost"], operation_mode: "eco", supported_features: 3 }),
        "climate.nimbus_zona_giorno": st("heat", { friendly_name: "Nimbus Zona giorno", current_temperature: 20.2, temperature: 20.5, min_temp: 5, max_temp: 30, target_temp_step: 0.5, hvac_modes: ["off", "heat", "cool"], hvac_action: on ? "heating" : "idle" }),
        "binary_sensor.nimbus_heat_pump": st(on ? "on" : "off", { friendly_name: "Nimbus Heat pump on" }, 1200),
        "sensor.nimbus_heat_pump_power": st(on ? "980" : "0", { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: "Nimbus Heat pump power" }),
        "sensor.nimbus_ch_flow_temp": T(on ? 36 : 27, "Nimbus CH flow"),
        "sensor.nimbus_outside_temperature": T(8.5, "Nimbus Outside temperature"),
        "sensor.nimbus_ch_pressure": st("1.5", { device_class: "pressure", unit_of_measurement: "bar", state_class: "measurement", friendly_name: "Nimbus CH pressure" }),
      };
      return {
        "climate.altherma_mandata": st(cool ? "cool" : on ? "heat" : "off", { friendly_name: "Altherma mandata", current_temperature: cool ? 18 : on ? 38 : 27, temperature: cool ? 18 : 40, min_temp: 7, max_temp: 55, target_temp_step: 1, hvac_modes: ["off", "heat", "cool"],
          hvac_action: sb ? "defrosting" : cool ? "cooling" : on && !acs ? "heating" : "idle" }),
        "water_heater.altherma_acqua_calda": st("heat_pump", { friendly_name: "Altherma acqua calda", current_temperature: acs ? 44 : 47, temperature: 48, min_temp: 30, max_temp: 60, target_temp_step: 1, operation_list: ["off", "heat_pump", "performance"], operation_mode: "heat_pump", supported_features: 3 }),
        "binary_sensor.altherma_dhw_attiva": st(acs ? "on" : "off", { friendly_name: "Altherma DHW attiva" }),
        "binary_sensor.altherma_sbrinamento": st(sb ? "on" : "off", { friendly_name: "Altherma sbrinamento" }, 120),
        "sensor.altherma_potenza": st(on ? (cool ? "850" : sb ? "300" : "1180") : "0", { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: "Altherma potenza" }),
        "sensor.altherma_cop": st(on && !sb ? (cool ? "4.1" : "3.4") : "0", { state_class: "measurement", friendly_name: "Altherma COP" }),
        "sensor.altherma_temperatura_mandata": T(cool ? 18 : on ? 38 : 27, "Altherma temperatura mandata"),
        "sensor.altherma_temperatura_ritorno": T(cool ? 22 : on ? 33 : 26, "Altherma temperatura ritorno"),
        "sensor.altherma_temperatura_esterna": T(sb ? 1.5 : 7, "Altherma temperatura esterna"),
        "sensor.altherma_pressione": st("1.6", { device_class: "pressure", unit_of_measurement: "bar", state_class: "measurement", friendly_name: "Altherma pressione" }),
        "sensor.altherma_consumo_elettrico": E(2841.6, "Altherma consumo elettrico"),
        "sensor.altherma_calore_prodotto": E(9395.2, "Altherma calore prodotto"),
        "climate.split_studio": st("off", { friendly_name: "Split studio", current_temperature: 19.4, temperature: 21, min_temp: 16, max_temp: 31, target_temp_step: 0.5, hvac_modes: ["off", "heat", "cool", "dry", "fan_only"] }),
      };
    })(),
    ...(localStorage.getItem("mockNoGas") ? {} : { "sensor.contatore_gas": st("1834.512", { device_class: "gas", unit_of_measurement: "m³", state_class: "total_increasing", friendly_name: "Contatore gas" }, 180) }),
    /* acqua e gas (0.7.44), dati inventati: contatore dell'acqua in m³ e portata in L/min (mockAcqua = perdita | doccia | ferma) */
    ...(localStorage.getItem("mockNoAcqua") ? {} : { "sensor.contatore_acqua": st("1284.637", { device_class: "water", unit_of_measurement: "m³", state_class: "total_increasing", friendly_name: "Contatore acqua" }, 40),
      "sensor.portata_acqua": st(String(ACQUA_M[0]), { device_class: "volume_flow_rate", unit_of_measurement: "L/min", state_class: "measurement", friendly_name: "Portata acqua" }, ACQUA_M[1] * 60),
      "sensor.acqua_oggi": st("214", { device_class: "water", unit_of_measurement: "L", state_class: "total_increasing", friendly_name: "Acqua oggi" }) }),
    "sensor.temp_corridoio": st("20.1", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Temperatura corridoio" }),
    "sensor.sensore_porta_battery": st("9", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Sensore porta batteria" }),
    /* batterie (0.7.35): una per dispositivo; i telefoni, l'auto e la batteria di casa non devono comparire */
    "sensor.trv_soggiorno_battery": st("82", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Termostatica soggiorno Batteria" }, 2*H),
    "sensor.movimento_corridoio_battery": st("17", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Sensore movimento corridoio Battery" }, 5*H),
    "binary_sensor.movimento_corridoio_occupancy": st("off", { device_class: "occupancy", friendly_name: "Sensore movimento corridoio Occupancy" }, 1800),
    "binary_sensor.fumo_cucina_battery_low": st("on", { device_class: "battery", friendly_name: "Rilevatore fumo cucina Battery low" }, 26*H),
    "sensor.telecomando_ikea_battery": st("45", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Telecomando IKEA Battery" }, 3*24*H),
    "binary_sensor.telecomando_ikea_battery_low": st("off", { device_class: "battery", friendly_name: "Telecomando IKEA Battery low" }, 3*24*H),
    "lock.serratura_ingresso": st("locked", { friendly_name: "Serratura ingresso", battery_level: 34 }, 4*H),
    "sensor.allagamento_lavanderia_battery": st("100", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Sensore allagamento lavanderia Battery" }, 12*24*H),
    "binary_sensor.allagamento_lavanderia_moisture": st("off", { device_class: "moisture", friendly_name: "Sensore allagamento lavanderia" }, 12*24*H),
    /* 💧 (0.8.13, #39): un terzo sensore d'acqua, in cucina, che non risponde (pila finita) */
    "binary_sensor.allagamento_cucina": st("unavailable", { device_class: "moisture", friendly_name: "Allagamento sotto il lavello" }, 5*H),
    "sensor.finestra_soggiorno_battery": st("63", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Finestra soggiorno Batteria" }, 6*H),
    "sensor.valvola_bagno_battery": st("unavailable", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Valvola termostatica bagno Battery" }, 2*24*H),
    /* rete e server (0.7.36): modem FRITZ!Box finto, speedtest, NAS, Proxmox con una VM spenta, PC con Wake on LAN, System Monitor, stampante, UPS (NUT).
       Indirizzi e nomi inventati (IP pubblico dell'intervallo di documentazione 203.0.113.x). mockNoInternet: connessione giù */
    ...(() => { const giu = localStorage.getItem("mockNoInternet"), iso = s => new Date(Date.now() - s * 1000).toISOString(); return {
    "binary_sensor.fritz_box_7590_connection": st(giu ? "off" : "on", { device_class: "connectivity", friendly_name: "FRITZ!Box 7590 Connection" }, giu ? 420 : 3*24*H),
    "sensor.fritz_box_7590_external_ip": st(giu ? "unavailable" : "203.0.113.42", { friendly_name: "FRITZ!Box 7590 External IP" }),
    "sensor.fritz_box_7590_download_throughput": st(giu ? "0" : "5320.4", { device_class: "data_rate", unit_of_measurement: "kB/s", state_class: "measurement", friendly_name: "FRITZ!Box 7590 Download throughput" }, 20),
    "sensor.fritz_box_7590_upload_throughput": st(giu ? "0" : "641.8", { device_class: "data_rate", unit_of_measurement: "kB/s", state_class: "measurement", friendly_name: "FRITZ!Box 7590 Upload throughput" }, 20),
    "sensor.fritz_box_7590_link_download_throughput": st("100000", { device_class: "data_rate", unit_of_measurement: "kbit/s", friendly_name: "FRITZ!Box 7590 Link download throughput" }, 3*24*H),
    "sensor.fritz_box_7590_link_upload_throughput": st("20000", { device_class: "data_rate", unit_of_measurement: "kbit/s", friendly_name: "FRITZ!Box 7590 Link upload throughput" }, 3*24*H),
    "sensor.fritz_box_7590_gb_received": st("812.4", { device_class: "data_size", unit_of_measurement: "GB", friendly_name: "FRITZ!Box 7590 GB received" }),
    "sensor.fritz_box_7590_connection_uptime": st(iso(3*24*H + 5*H), { device_class: "timestamp", friendly_name: "FRITZ!Box 7590 Connection uptime" }, 3*24*H),
    "sensor.fritz_box_7590_device_uptime": st(iso(12*24*H), { device_class: "timestamp", friendly_name: "FRITZ!Box 7590 Last restart" }, 12*24*H),
    "button.fritz_box_7590_reboot": st("unknown", { device_class: "restart", friendly_name: "FRITZ!Box 7590 Reboot" }),
    "button.fritz_box_7590_reconnect": st("unknown", { device_class: "restart", friendly_name: "FRITZ!Box 7590 Reconnect" }),
    "switch.fritz_box_7590_wi_fi_ospiti_casa": st("on", { friendly_name: "FRITZ!Box 7590 Wi-Fi Ospiti Casa" }, 5*H),
    "update.fritz_box_7590_firmware": st("on", { friendly_name: "FRITZ!Box 7590 Firmware", title: "FRITZ!OS", installed_version: "8.00", latest_version: "8.02", supported_features: 1 }),
    "device_tracker.pixel_demo": st("home", { source_type: "router", ip: "192.168.178.23", mac: "02:00:00:00:00:23", host_name: "pixel-demo", friendly_name: "Pixel demo" }, 2*H),
    "device_tracker.portatile_lavoro": st("home", { source_type: "router", ip: "192.168.178.31", mac: "02:00:00:00:00:31", friendly_name: "Portatile lavoro" }, 6*H),
    "device_tracker.tv_cameretta": st("not_home", { source_type: "router", ip: "192.168.178.40", mac: "02:00:00:00:00:40", friendly_name: "TV cameretta" }, 20*H),
    "device_tracker.tablet_ospite": st("home", { source_type: "router", ip: "192.168.178.57", mac: "02:00:00:00:00:57", friendly_name: "Tablet ospite" }, 40*60),
    "device_tracker.presa_smart_salotto": st("home", { source_type: "router", ip: "192.168.178.61", mac: "02:00:00:00:00:61", friendly_name: "Presa smart salotto" }, 3*24*H),
    "switch.pixel_demo_internet_access": st("on", { friendly_name: "Pixel demo Internet Access" }),
    "sensor.speedtest_download": st("87.42", { unit_of_measurement: "Mbit/s", device_class: "data_rate", state_class: "measurement", friendly_name: "SpeedTest Download" }, 47*60),
    "sensor.speedtest_upload": st("18.91", { unit_of_measurement: "Mbit/s", device_class: "data_rate", state_class: "measurement", friendly_name: "SpeedTest Upload" }, 47*60),
    "sensor.speedtest_ping": st("14", { unit_of_measurement: "ms", device_class: "duration", state_class: "measurement", friendly_name: "SpeedTest Ping" }, 47*60),
    "sensor.nas_di_casa_cpu_utilization_total": st("12", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "NAS di casa CPU utilization (total)" }, 60),
    "sensor.nas_di_casa_memory_usage_real": st("38", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "NAS di casa Memory usage (real)" }, 60),
    "sensor.nas_di_casa_volume_1_volume_used": st("81.3", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "NAS di casa (Volume 1) Volume used" }, 60),
    "sensor.nas_di_casa_volume_2_volume_used": st("22.0", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "NAS di casa (Volume 2) Volume used" }, 60),
    "sensor.nas_di_casa_temperature": st("41", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "NAS di casa Temperature" }, 60),
    "button.nas_di_casa_reboot": st("unknown", { friendly_name: "NAS di casa Reboot" }),
    "button.nas_di_casa_shutdown": st("unknown", { friendly_name: "NAS di casa Shutdown" }),
    "binary_sensor.pve_status": st("on", { device_class: "running", friendly_name: "pve Status" }, 9*24*H),
    "sensor.pve_cpu_used": st("23.4", { unit_of_measurement: "%", friendly_name: "pve CPU used" }, 60),
    "sensor.pve_memory_used_percentage": st("64.1", { unit_of_measurement: "%", friendly_name: "pve Memory used percentage" }, 60),
    "sensor.pve_disk_used_percentage": st("47.0", { unit_of_measurement: "%", friendly_name: "pve Disk used percentage" }, 60),
    "sensor.pve_uptime": st(iso(9*24*H + 3*H), { device_class: "timestamp", friendly_name: "pve Uptime" }, 9*24*H),
    "button.pve_reboot": st("unknown", { friendly_name: "pve Reboot" }), "button.pve_shutdown": st("unknown", { friendly_name: "pve Shutdown" }),
    "binary_sensor.vm_media_status": st("off", { device_class: "running", friendly_name: "VM media Status" }, 2*H),
    "sensor.vm_media_cpu_used": st("0", { unit_of_measurement: "%", friendly_name: "VM media CPU used" }, 2*H),
    "button.vm_media_start": st("unknown", { friendly_name: "VM media Start" }), "button.vm_media_shutdown": st("unknown", { friendly_name: "VM media Shutdown" }),
    "switch.pc_studio": st("off", { friendly_name: "PC studio" }, 5*H),
    "sensor.system_monitor_processor_use": st("8", { unit_of_measurement: "%", friendly_name: "System Monitor Processor use" }, 60),
    "sensor.system_monitor_memory_usage": st("41.2", { unit_of_measurement: "%", friendly_name: "System Monitor Memory usage" }, 60),
    "sensor.system_monitor_disk_usage": st("33.5", { unit_of_measurement: "%", friendly_name: "System Monitor Disk usage /" }, 60),
    "sensor.system_monitor_processor_temperature": st("52.3", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "System Monitor Processor temperature" }, 60),
    "sensor.system_monitor_last_boot": st(iso(26*24*H), { device_class: "timestamp", friendly_name: "System Monitor Last boot" }, 26*24*H),
    "sensor.stampante_ufficio": st("idle", { friendly_name: "Stampante ufficio" }, 3*H),
    "sensor.stampante_ufficio_black_ink": st("64", { unit_of_measurement: "%", friendly_name: "Stampante ufficio Black ink" }),
    "sensor.stampante_ufficio_cyan_ink": st("22", { unit_of_measurement: "%", friendly_name: "Stampante ufficio Cyan ink" }),
    "sensor.stampante_ufficio_magenta_ink": st("48", { unit_of_measurement: "%", friendly_name: "Stampante ufficio Magenta ink" }),
    "sensor.stampante_ufficio_yellow_ink": st("9", { unit_of_measurement: "%", friendly_name: "Stampante ufficio Yellow ink" }),
    "sensor.ups_studio_battery_charge": st(localStorage.getItem("mockUpsBatt") ? "63" : "100", { device_class: "battery", unit_of_measurement: "%", friendly_name: "UPS studio Battery charge" }),
    "sensor.ups_studio_battery_runtime": st(localStorage.getItem("mockUpsBatt") ? "780" : "2460", { device_class: "duration", unit_of_measurement: "s", friendly_name: "UPS studio Battery runtime" }),
    "sensor.ups_studio_load": st("18", { unit_of_measurement: "%", friendly_name: "UPS studio Load" }),
    "sensor.ups_studio_status": st(localStorage.getItem("mockUpsBatt") ? "On Battery" : "Online", { friendly_name: "UPS studio Status" }),
    "sensor.ups_studio_status_data": st(localStorage.getItem("mockUpsBatt") ? "OB DISCHRG" : "OL", { friendly_name: "UPS studio Status data" }),
    "sensor.ups_studio_input_voltage": st(localStorage.getItem("mockUpsBatt") ? "0" : "231", { device_class: "voltage", unit_of_measurement: "V", friendly_name: "UPS studio Input voltage" }),
    }; })(),
    "sensor.raccolta_differenziata": st("Sacco Umido & Verde", { friendly_name: "Raccolta Differenziata" }),
    "sensor.raccolta_differenziata_2": st("Sacco Carta e Vetro", { friendly_name: "Raccolta Differenziata Domani" }),
    "sensor.versione_centro_controllo_raccolta_differenziata": st("1.0", { friendly_name: "Versione raccolta" }),
    "calendar.famiglia": st("off", { friendly_name: "Famiglia", supported_features: 7 }),
    "calendar.raccolta_differenziata": st("off", { friendly_name: "Raccolta Differenziata", supported_features: 7 }),
    "calendar.f1_season_calendar": st("off", { friendly_name: "F1 - Race Calendario" }),
    "scene.cena": st("2026-10-10", { friendly_name: "Cena", entity_id: ["light.soggiorno", "light.faretti_cucina"] }),
    "scene.film": st("2026-10-10", { friendly_name: "Film", entity_id: ["light.led_tv_soggiorno", "light.soggiorno"] }),
    "vacuum.ambrogio": st("docked", { friendly_name: "Ambrogio", battery: 100, status: "sleeping", fan_speed: "turbo", cleaned_area: 62, cleaning_time: 67, error: "No error", charging: false, selected_map: "Zona", rooms: { "Zona": [{id:1,name:"Bagno"},{id:2,name:"Lavanderia"},{id:3,name:"Ingresso"},{id:4,name:"Corridoio"},{id:5,name:"Soggiorno"},{id:6,name:"Cucina"}] }, supported_features: 31676 }),
    "camera.ambrogio_map": st("idle", { friendly_name: "Ambrogio Map", entity_picture: IMG + "mappa-robot.svg" }),
    "camera.ambrogio_map_data": st("idle", { friendly_name: "Ambrogio Map data", entity_picture: IMG + "mappa-robot.svg" }),
    "select.ambrogio_suction_level": st("turbo", { friendly_name: "Ambrogio Suction level", options: ["quiet","standard","strong","turbo"] }),
    "select.ambrogio_cleaning_mode": st("mopping_after_sweeping", { friendly_name: "Ambrogio Cleaning mode", options: ["sweeping","mopping","sweeping_and_mopping","mopping_after_sweeping"] }),
    "select.ambrogio_room_1_name": st("Soggiorno", { friendly_name: "Ambrogio Room 1 name", options: ["Soggiorno"] }),
    "sensor.ambrogio_main_brush_left": st("74", { friendly_name: "Ambrogio Main brush left", unit_of_measurement: "%" }),
    "sensor.ambrogio_filter_left": st("12", { friendly_name: "Ambrogio Filter left", unit_of_measurement: "%" }),
    "button.ambrogio_reset_main_brush": st("unknown", { friendly_name: "Reset main brush" }),
    "button.ambrogio_reset_filter": st("unknown", { friendly_name: "Reset filter" }),
    "camera.porta_ingresso": st("recording", { friendly_name: "Porta ingresso", entity_picture: IMG + "cam-ingresso.svg", access_token: "x" }),
    "camera.garage": st("idle", { friendly_name: "Garage", entity_picture: IMG + "cam-garage.svg", access_token: "x" }),
    "camera.garage_sub_stream": st("idle", { friendly_name: "Garage sub", entity_picture: IMG + "cam-garage.svg" }),
    "camera.porta_ptz": st("unavailable", { friendly_name: "PTZ" }),
    /* coppie di flussi: HD/SD con lo stesso nome, Clear/Fluent (Reolink), sub di un campanello sullo stesso dispositivo, sub nascosta in HA */
    "camera.cortile_hd": st("streaming", { friendly_name: "Cortile HD", entity_picture: IMG + "cam-hd.svg", access_token: "x" }),
    "camera.cortile_sd": st("streaming", { friendly_name: "Cortile SD", entity_picture: IMG + "cam-sd.svg", access_token: "x" }),
    "camera.giardino_clear": st("idle", { friendly_name: "Giardino Clear", entity_picture: IMG + "cam-hd.svg", access_token: "x" }),
    "camera.giardino_fluent": st("idle", { friendly_name: "Giardino Fluent", entity_picture: IMG + "cam-sd.svg", access_token: "x" }),
    "camera.campanello": st("idle", { friendly_name: "Campanello", entity_picture: IMG + "cam-hd.svg", access_token: "x" }),
    "camera.campanello_video_sub": st("idle", { friendly_name: "Campanello video sub", entity_picture: IMG + "cam-sd.svg", access_token: "x" }),
    "camera.soggiorno_cam": st("idle", { friendly_name: "Soggiorno", entity_picture: IMG + "cam-hd.svg", access_token: "x" }),
    "camera.cantina": st("idle", { friendly_name: "Cantina", entity_picture: IMG + "cam-sd.svg", access_token: "x" }),
    /* telecamera Arlo (0.8.2, #1): comandi sullo stesso dispositivo; la luce notturna è accesa, il rilevamento e il riavvio sono «di configurazione» */
    /* 0.8.11 (#17): come hass-aarlo dà l'ultima foto salvata (quella del movimento di due giorni fa); aarlo.camera_request_snapshot la rinnova */
    "camera.arlo_cancello": st("idle", { friendly_name: "Arlo Cancello", entity_picture: IMG + "cam-arlo-vecchia.svg", access_token: "x", image_source: "capture/" + new Date(now * 1000 - 40 * 3600e3).toISOString(), supported_features: 3 }, 40 * 3600),
    "light.arlo_cancello_luce_notturna": st("on", { friendly_name: "Arlo Cancello Luce notturna", brightness: 120, supported_color_modes: ["brightness"], color_mode: "brightness" }),
    "light.arlo_cancello_faretto": st("off", { friendly_name: "Arlo Cancello Faretto", supported_color_modes: ["onoff"], color_mode: null }),
    "siren.arlo_cancello_sirena": st("off", { friendly_name: "Arlo Cancello Sirena", supported_features: 3 }),
    "switch.arlo_cancello_privacy": st("off", { friendly_name: "Arlo Cancello Privacy" }),
    "switch.arlo_cancello_rilevamento_movimento": st("on", { friendly_name: "Arlo Cancello Rilevamento movimento" }),
    "button.arlo_cancello_riavvia": st("unknown", { friendly_name: "Arlo Cancello Riavvia" }),
    "sensor.arlo_cancello_battery": st("78", { friendly_name: "Arlo Cancello Batteria", device_class: "battery", unit_of_measurement: "%" }),
    "alarm_control_panel.alarmo": st("disarmed", { friendly_name: "Alarmo", supported_features: 11, code_format: "number", code_arm_required: true }),
    /* modalità delle telecamere Arlo (0.8.8, #1): come la dà twrecked/hass-aarlo, un alarm_control_panel della base (armed_home = in casa,
       armed_away = fuori casa, disarmed = disattivate; una modalità personalizzata resta col suo nome) */
    "alarm_control_panel.aarlo_base_arlo": st("armed_away", { friendly_name: "Base Arlo", supported_features: 3, code_arm_required: false, attribution: "Dati inventati", device_brand: "Arlo", on_schedule: false, siren: true }),
    /* LS mockAllarme2: una seconda centrale (garage) per la pillola con più centrali */
    ...(localStorage.getItem("mockAllarme2") ? { "alarm_control_panel.allarme_garage": st(localStorage.getItem("mockAllarme2") === "1" ? "armed_away" : localStorage.getItem("mockAllarme2"), { friendly_name: "Allarme garage", supported_features: 3, code_arm_required: false }) } : {}),
    "lock.porta_ingresso": st("locked", { friendly_name: "Serratura ingresso", supported_features: 1 }),
    "cover.cancello": st("closed", { friendly_name: "Cancello", device_class: "gate", supported_features: 11 }, 2*H),
    "cover.garage": st("open", { friendly_name: "Porta garage", device_class: "garage", supported_features: 11 }, (+localStorage.getItem("mockGarageMin") || 7) * 60),   // LS mockGarageMin: aperta da quanti minuti (riassunto 0.8.34)
    "cover.basculante_cantina": st("opening", { friendly_name: "Basculante cantina", device_class: "garage", supported_features: 3 }, 5),
    /* schede oggetto (0.7.55): «tieni aperto» della centralina del cancello; pausa, riprendi e sale della lavastoviglie (come Home Connect) */
    "switch.cancello_tieni_aperto": st("off", { friendly_name: "Cancello Tieni aperto" }),
    "button.lavastoviglie_pause_program": st("unknown", { friendly_name: "Lavastoviglie Pause program" }),
    "button.lavastoviglie_resume_program": st("unknown", { friendly_name: "Lavastoviglie Resume program" }),
    "binary_sensor.lavastoviglie_salt_nearly_empty": st("on", { friendly_name: "Lavastoviglie Sale quasi finito" }),
    "binary_sensor.lavastoviglie_rinse_aid_nearly_empty": st("off", { friendly_name: "Lavastoviglie Brillantante quasi finito" }),
    "switch.cancelletto": st("off", { friendly_name: "Relè cancelletto" }),
    "binary_sensor.cancelletto_contatto": st("off", { friendly_name: "Contatto cancelletto" }, 3*H),
    "button.portone_condominio": st("unknown", { friendly_name: "Apriportone condominio" }),
    "binary_sensor.fumo_cucina": st("off", { device_class: "smoke", friendly_name: "Fumo cucina" }),
    "binary_sensor.perdita_lavatrice": st("on", { device_class: "moisture", friendly_name: "Perdita lavatrice" }, 120),
    "binary_sensor.movimento_ingresso": st("on", { device_class: "motion", friendly_name: "Movimento ingresso" }, 60),
    "sensor.inverter_pv1_power": st("1820", { device_class: "power", unit_of_measurement: "W", friendly_name: "Inverter PV1 power" }),
    "sensor.inverter_pv2_power": st("1.43", { device_class: "power", unit_of_measurement: "kW", friendly_name: "Inverter PV2 power" }),
    "sensor.inverter_pv3_power": st("960", { device_class: "power", unit_of_measurement: "W", friendly_name: "Inverter PV3 power" }),
    "sensor.grid_power": st("-850", { device_class: "power", unit_of_measurement: "W", friendly_name: "Grid power" }),
    "sensor.battery_power": st("-600", { device_class: "power", unit_of_measurement: "W", friendly_name: "Battery power" }),
    "sensor.battery_soc": st("78", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Inverter battery soc" }),
    "sensor.lavatrice_power": st("612", { device_class: "power", unit_of_measurement: "W", friendly_name: "Lavatrice power" }),
    "sensor.friggitrice_power": st("1480", { device_class: "power", unit_of_measurement: "W", friendly_name: "Friggitrice power" }),
    "sensor.lavatrice_energy": st("267.6", { device_class: "energy", unit_of_measurement: "kWh", friendly_name: "Lavatrice energy" }),
    "switch.lavatrice": st("on", { friendly_name: "Lavatrice" }),
    "switch.lavatrice_internet_access": st("on", { friendly_name: "Lavatrice internet" }),
    "sensor.lavatrices_washer_machine_state": st("run", { device_class: "enum", friendly_name: "Lavatrice machine state" }),
    "sensor.lavatrices_washer_completion_time": st(new Date(Date.now()+47*60000).toISOString(), { device_class: "timestamp", friendly_name: "Lavatrice completion time" }),
    /* lavatrice Samsung (0.8.15, come l'integrazione SmartThings in italiano): fase («Avanzamento», con le opzioni vere), avanzamento in %,
       temperatura, centrifuga e risciacqui del programma. LS mockLavFase = valore della fase (predefinito «wash»), mockLavPct = %, mockLavGiro = le fasi cambiano da sole ogni 4 s */
    "sensor.lavatrice_samsung_avanzamento": st(localStorage.getItem("mockLavFase") || "wash", { device_class: "enum", friendly_name: "Lavatrice Samsung Avanzamento",
      options: ["aidrying", "airwashing", "cooling", "delaywash", "drying", "dryingwithdooropen", "finish", "idle", "laundrysensing", "predrain", "prewash", "rinse", "sanitizing", "spin", "steaming", "wash", "weightsensing"] }, 900),
    "sensor.lavatrice_samsung_avanzamento_percentuale": st(localStorage.getItem("mockLavPct") || "42", { state_class: "measurement", unit_of_measurement: "%", friendly_name: "Lavatrice Samsung Avanzamento percentuale" }, 60),
    "select.lavatrice_samsung_temperatura_di_lavaggio": st("40", { options: ["cold", "20", "30", "40", "60", "90"], friendly_name: "Lavatrice Samsung Temperatura di lavaggio" }, 3 * H),
    "select.lavatrice_samsung_centrifuga": st("1200", { options: ["rinse_hold", "no_spin", "400", "800", "1000", "1200", "1400"], friendly_name: "Lavatrice Samsung Centrifuga" }, 3 * H),
    "select.lavatrice_samsung_risciacquo": st("2", { options: ["0", "1", "2", "3", "4", "5"], friendly_name: "Lavatrice Samsung Risciacquo" }, 3 * H),
    "select.lavatrice_samsung_ciclo": st("1c", { options: ["1c", "1e", "20", "24"], friendly_name: "Lavatrice Samsung Ciclo" }, 3 * H),
    "switch.lavatrice_samsung_prelavaggio": st("off", { friendly_name: "Lavatrice Samsung Prelavaggio" }, 3 * H),
    "sensor.asciugatrice_power": st("2.6", { device_class: "power", unit_of_measurement: "W", friendly_name: "Asciugatrice power" }),
    "switch.asciugatrice": st("on", { friendly_name: "Asciugatrice" }),
    "sensor.forno_power": st("0", { device_class: "power", unit_of_measurement: "W", friendly_name: "Forno power" }),
    "switch.forno": st("off", { friendly_name: "Forno" }),
    "sensor.lavastoviglie_power": st("1450", { device_class: "power", unit_of_measurement: "W", friendly_name: "Lavastoviglie power" }),
    "switch.lavastoviglie": st("on", { friendly_name: "Lavastoviglie" }),
    "sensor.frigo_power": st("85", { device_class: "power", unit_of_measurement: "W", friendly_name: "Frigo power" }),
    "switch.frigo": st("on", { friendly_name: "Frigo" }),
    /* AstroWeather (0.8.3): condizioni per osservare il cielo (piattaforma astroweather nel registro) */
    ...(localStorage.getItem("mockNoAstro") ? {} : ASTRO()),
    /* distacco dei carichi (0.8.3): stufetta e scaldabagno su prese con misuratore */
    "switch.stufetta_bagno": st("on", { friendly_name: "Stufetta bagno" }),
    "sensor.stufetta_bagno_potenza": st("1180", { device_class: "power", unit_of_measurement: "W", friendly_name: "Stufetta bagno potenza" }),
    "switch.scaldabagno": st("on", { friendly_name: "Scaldabagno" }),
    "sensor.scaldabagno_potenza": st("1.2", { device_class: "power", unit_of_measurement: "kW", friendly_name: "Scaldabagno potenza" }),
    "automation.luci_giardino": st("on", { friendly_name: "Luci giardino al tramonto", id: "123", last_triggered: new Date(Date.now()-3600e3*20).toISOString() }),
    "automation.raccolta": st("on", { friendly_name: "Raccolta differenziata", id: "456", last_triggered: new Date(Date.now()-3600e3*3).toISOString() }),
    "automation.vecchia": st("off", { friendly_name: "Vecchia automazione", id: "789" }),
    "media_player.echo_cucina": st("playing", { friendly_name: "Echo cucina", supported_features: 318399, is_volume_muted: false, last_called: false, last_called_timestamp: Date.now() - 5 * 3600e3, last_called_summary: "metti i Queen", media_title: "Bohemian Rhapsody", media_artist: "Queen", volume_level: .35, entity_picture: IMG + "../img/chili.svg", source_list: ["Spotify","Radio"], source: "Spotify", shuffle: false, repeat: "off" }),
    /* Alexa (0.7.60): Echo di Alexa Media Player con i modelli veri nel registro dei dispositivi (ALEXA qui sotto); last_called come in Alexa Media Player.
       mockNoAlexaNotify: niente notify.alexa_media (solo quelli dei singoli Echo); mockProvaAlexa: pulsante «simula "Alexa"» sopra la plancia (anche window.mockAlexa(id, frase)) */
    "media_player.echo_show_soggiorno": st("idle", { friendly_name: "Echo Show  di Mario Echo Show di Mario", supported_features: 318399, volume_level: .5, is_volume_muted: false, media_content_type: "idle", last_called: false, last_called_timestamp: Date.now() - 3 * 3600e3, last_called_summary: "che ore sono" }),
    "media_player.echo_show_8_cucina": st("idle", { friendly_name: "Echo Show 8 di Mario", supported_features: 318399, volume_level: .4, is_volume_muted: false, media_content_type: "idle", last_called: true, last_called_timestamp: Date.now() - 40 * 60e3, last_called_summary: "accendi la luce della cucina" }),
    "media_player.echo_pop_corridoio": st("idle", { friendly_name: "Echo Pop di Mario", supported_features: 318399, volume_level: .25, is_volume_muted: true, last_called: false, last_called_timestamp: null }),
    "media_player.echo_studio_soggiorno": st("idle", { friendly_name: "Echo Studio di Mario", supported_features: 318399, volume_level: .3, is_volume_muted: false, last_called: false, last_called_timestamp: null }),
    "media_player.ovunque": st("idle", { friendly_name: "Ovunque", supported_features: 318399, volume_level: .45, is_volume_muted: false, last_called: false, last_called_timestamp: null }),
    "media_player.fire_tv_stick_di_mario": st("idle", { friendly_name: "Mario's Fire TV stick", supported_features: 318399, volume_level: .3, last_called: false, last_called_timestamp: null }),
    "media_player.echo_auto_di_mario": st("idle", { friendly_name: "Echo Auto di Mario", supported_features: 318399, volume_level: .6, last_called: false, last_called_timestamp: null }),
    "media_player.this_device": st("idle", { friendly_name: "This Device", supported_features: 318399, volume_level: .5, last_called: false, last_called_timestamp: null }),
    "media_player.mario_s_ultimate_alexa": st("unavailable", { friendly_name: "Mario's Ultimate Alexa", supported_features: 318399 }),
    /* musica 0.7.28: Sonos (sfoglia della cassa), Google Nest (cast), gruppo Google; Echo è di alexa_media (vedi REG) */
    "media_player.sonos_soggiorno": st("paused", { friendly_name: "Sonos soggiorno", supported_features: 973375, media_title: "Notturno", media_artist: "Demo Trio", volume_level: .3, shuffle: false, repeat: "off", source_list: ["TV", "Linea"],
      entity_picture: IMG + "cover-b.svg", media_content_id: "x-sonos:notturno", group_members: ["media_player.sonos_soggiorno", "media_player.sonos_corridoio"] }),
    /* schede oggetto 0.7.56: un secondo Sonos, unito a quello del soggiorno (group_members; media_player.join e unjoin cambiano i gruppi) */
    "media_player.sonos_corridoio": st("paused", { friendly_name: "Sonos corridoio", supported_features: 973375, media_title: "Notturno", media_artist: "Demo Trio", volume_level: .22, shuffle: false, repeat: "off",
      entity_picture: IMG + "cover-b.svg", media_content_id: "x-sonos:notturno", group_members: ["media_player.sonos_soggiorno", "media_player.sonos_corridoio"] }),
    "media_player.nest_studio": st("idle", { friendly_name: "Nest Mini studio", supported_features: 152511, volume_level: .5 }),
    "media_player.casa_tutta": st("off", { friendly_name: "Tutta la casa", supported_features: 152511, volume_level: .4 }),
    /* Music Assistant 0.7.29: due casse di MA (mockNoMA le toglie: Music Assistant non installata) */
    "media_player.ma_soggiorno": st("playing", { friendly_name: "Soggiorno MA", supported_features: 2544575 | 524288, media_title: "Mattino lento", media_artist: "Demo Trio", media_album_name: "Album demo",
      media_content_id: "library://track/12", media_content_type: "music", entity_picture: IMG + "cover-a.svg", volume_level: .4, shuffle: false, repeat: "off", media_duration: 214, media_position: 63 }),
    "media_player.ma_cucina": st("idle", { friendly_name: "Cucina MA", supported_features: 2544575 | 524288, volume_level: .3, shuffle: false, repeat: "off" }),
    /* Media (0.7.30): TV Samsung con il suo telecomando, Apple TV, Google TV (Android TV Remote), LG webOS spenta, Harmony senza lettore */
    "media_player.tv_soggiorno": st("on", { friendly_name: "TV soggiorno", device_class: "tv", supported_features: 128|256|1024|4|8|2048|512|1|16384|16|32, volume_level: .18, is_volume_muted: false,
      source: "Netflix", app_name: "Netflix", source_list: ["TV", "HDMI 1", "HDMI 2", "Netflix", "YouTube", "Prime Video", "Disney+", "RaiPlay", "Mediaset Infinity", "DAZN", "Spotify", "Arte TV"] }),
    "remote.tv_soggiorno": st("on", { friendly_name: "TV soggiorno" }),
    "media_player.apple_tv_soggiorno": st("playing", { friendly_name: "Apple TV soggiorno", supported_features: 128|256|1|16384|16|32|512|2048|1024, media_title: "Il faro", media_series_title: "Serie demo",
      media_content_type: "tvshow", entity_picture: IMG + "cover-b.svg", media_duration: 2580, media_position: 1210, media_position_updated_at: new Date(Date.now() - 60e3).toISOString(), app_name: "Apple TV", app_id: "com.apple.TVWatchList", source: "Apple TV", source_list: ["Apple TV", "Netflix", "YouTube", "RaiPlay", "Disney+", "Musica", "Foto"] }),
    "remote.apple_tv_soggiorno": st("on", { friendly_name: "Apple TV soggiorno" }),
    "media_player.google_tv_cucina": st("on", { friendly_name: "Google TV cucina", supported_features: 128|256|1024|8|512, app_id: "com.google.android.youtube.tv", app_name: "YouTube", volume_level: .3 }),
    "remote.google_tv_cucina": st("on", { friendly_name: "Google TV cucina", current_activity: "com.google.android.youtube.tv" }),
    "media_player.lg_camera": st("off", { friendly_name: "TV camera", device_class: "tv", supported_features: 128|256|1024|4|8|2048|512, source_list: ["HDMI 1", "Live TV", "Netflix", "YouTube", "Prime Video", "DAZN", "Mediaset Infinity", "Spotify"] }),
    "remote.harmony_studio": st("off", { friendly_name: "Harmony studio", activity_list: ["Guarda la TV", "Film", "PlayStation", "PowerOff"], current_activity: "PowerOff" }),
    "sensor.model_3_battery_level": st("64", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Model 3 Battery level" }),
    "sensor.model_3_battery_range": st("312", { device_class: "distance", unit_of_measurement: "km", friendly_name: "Model 3 Battery range" }),
    "sensor.model_3_odometer": st("48211", { device_class: "distance", unit_of_measurement: "km", friendly_name: "Model 3 Odometer" }),
    "sensor.model_3_charging": st("charging", { device_class: "enum", friendly_name: "Model 3 Charging" }),
    "sensor.model_3_charger_power": st("7.2", { device_class: "power", unit_of_measurement: "kW", friendly_name: "Model 3 Charger power" }),
    "sensor.model_3_time_to_full_charge": st(new Date(Date.now()+95*60000).toISOString(), { device_class: "timestamp", friendly_name: "Model 3 Time to full charge" }),
    "sensor.model_3_inside_temperature": st("21.5", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Model 3 Inside temperature" }),
    "sensor.model_3_outside_temperature": st("17", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Model 3 Outside temperature" }),
    "sensor.model_3_tire_pressure_front_left": st("2.9", { device_class: "pressure", unit_of_measurement: "bar", friendly_name: "Model 3 Tire pressure front left" }),
    "sensor.model_3_tire_pressure_front_right": st("2.9", { device_class: "pressure", unit_of_measurement: "bar", friendly_name: "Model 3 Tire pressure front right" }),
    "sensor.model_3_tire_pressure_rear_left": st("2.8", { device_class: "pressure", unit_of_measurement: "bar", friendly_name: "Model 3 Tire pressure rear left" }),
    "sensor.model_3_tire_pressure_rear_right": st("2.8", { device_class: "pressure", unit_of_measurement: "bar", friendly_name: "Model 3 Tire pressure rear right" }),
    "binary_sensor.model_3_charge_cable": st("on", { device_class: "plug", friendly_name: "Model 3 Charge cable" }),
    "device_tracker.model_3_location": st("home", { source_type: "gps", latitude: 41.89, longitude: 12.49, friendly_name: "Model 3 Location" }),
    "lock.model_3_lock": st("locked", { friendly_name: "Model 3 Lock" }),
    "climate.model_3_climate": st("off", { friendly_name: "Model 3 Climate", temperature: 21, current_temperature: 21.5, hvac_modes: ["off", "heat_cool"] }),
    "switch.model_3_charge": st("on", { friendly_name: "Model 3 Charge" }),
    "switch.model_3_sentry_mode": st("off", { friendly_name: "Model 3 Sentry mode" }),
    "number.model_3_charge_limit": st("80", { unit_of_measurement: "%", min: 50, max: 100, step: 1, friendly_name: "Model 3 Charge limit" }),
    "number.model_3_charge_current": st("16", { unit_of_measurement: "A", min: 5, max: 32, step: 1, friendly_name: "Model 3 Charge current" }),
    "cover.model_3_trunk": st("closed", { friendly_name: "Model 3 Trunk" }),
    "cover.model_3_frunk": st("closed", { friendly_name: "Model 3 Frunk" }),
    "cover.model_3_charge_port_door": st("open", { friendly_name: "Model 3 Charge port door" }),
    "button.model_3_honk_horn": st("unknown", { friendly_name: "Model 3 Honk horn" }),
    "button.model_3_flash_lights": st("unknown", { friendly_name: "Model 3 Flash lights" }),
    "button.model_3_wake": st("unknown", { friendly_name: "Model 3 Wake" }),
    "select.model_3_seat_heater_front_left": st("off", { options: ["off", "low", "medium", "high"], friendly_name: "Model 3 Seat heater front left" }),
    "light.lampada_soggiorno": st("off", { friendly_name: "Lampada soggiorno", supported_color_modes: ["color_temp", "hs"], min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 }),
    "light.faretti_cucina": st("on", { friendly_name: "Faretti cucina", brightness: 120, color_mode: "brightness", supported_color_modes: ["brightness"] }),
    "switch.presa_cucina": st("off", { friendly_name: "Presa cucina" }),
    /* Tapparelle e tende (0.7.42): una senza tipo, tapparelle, veneziana con le lamelle, tenda, tenda a rullo, tenda da sole, lucernario,
       una senza posizione (solo su/giù/stop) e una non raggiungibile; il cancello e i garage restano negli Accessi */
    "cover.tapparella_soggiorno": st("open", { friendly_name: "Tapparella soggiorno", current_position: 100, supported_features: 15 }),
    "cover.tenda_soggiorno": st("closed", { friendly_name: "Tenda soggiorno", device_class: "curtain", current_position: 0, supported_features: 15 }),
    "cover.tapparella_cucina": st("open", { friendly_name: "Tapparella cucina", device_class: "shutter", current_position: 40, supported_features: 15 }),
    "cover.veneziana_cucina": st("open", { friendly_name: "Veneziana cucina", device_class: "blind", current_position: 100, current_tilt_position: 45, supported_features: 255 }),
    "cover.tapparella_lavanderia": st("closed", { friendly_name: "Tapparella lavanderia", device_class: "shutter", supported_features: 11 }),
    "cover.lucernario_corridoio": st("closed", { friendly_name: "Lucernario corridoio", device_class: "window", current_position: 0, supported_features: 15 }),
    "cover.tenda_rullo_corridoio": st("open", { friendly_name: "Tenda a rullo corridoio", device_class: "shade", current_position: 70, supported_features: 15 }),
    "cover.tenda_sole_esterno": st("open", { friendly_name: "Tenda da sole", device_class: "awning", current_position: 60, supported_features: 15 }),
    "cover.tapparella_bagno": st("unavailable", { friendly_name: "Tapparella bagno", device_class: "shutter", supported_features: 15 }),
    /* qualità dell'aria (0.7.43), dati inventati (vedi ARIA_STORIA più sotto per da quanto valgono così): soggiorno con CO₂ discreta, PM2.5, formaldeide in mg/m³
       e il purificatore acceso (filtro quasi finito, modalità, velocità, livello preferito); cucina con PM2.5 alte da 20 minuti, NO₂ e VOC in ppb; corridoio con la CO₂
       scarsa da 45 minuti (avviso in Home) e un umidificatore spento; lavanderia umida da ore con il deumidificatore spento, e il radon; PM2.5 di fuori (WAQI). mockNoAria = niente */
    ...(localStorage.getItem("mockNoAria") ? {} : (() => { const Q = (v, dc, u, n, x = {}) => st(String(v), { ...(dc ? { device_class: dc } : {}), unit_of_measurement: u, state_class: "measurement", friendly_name: n, ...x }, 300);
      return {
        "sensor.aria_soggiorno_co2": Q(1150, "carbon_dioxide", "ppm", "Sensore aria soggiorno CO2"),
        "sensor.aria_soggiorno_pm25": Q(8, "pm25", "µg/m³", "Sensore aria soggiorno PM2.5"),
        "sensor.aria_soggiorno_umidita": Q(48, "humidity", "%", "Sensore aria soggiorno Umidità"),
        "sensor.aria_soggiorno_formaldeide": Q(0.04, null, "mg/m³", "Sensore aria soggiorno Formaldeide"),
        "fan.purificatore_soggiorno": st("on", { friendly_name: "Purificatore soggiorno", percentage: 40, percentage_step: 10, preset_mode: "auto", preset_modes: ["auto", "sleep", "favorite"], supported_features: 57 }),
        "sensor.purificatore_soggiorno_pm25": Q(6, "pm25", "µg/m³", "Purificatore soggiorno PM2.5"),
        "sensor.purificatore_soggiorno_filter_life": st("8", { unit_of_measurement: "%", friendly_name: "Purificatore soggiorno Filter life remaining" }),
        "sensor.purificatore_soggiorno_filter_time_left": st("14", { unit_of_measurement: "d", friendly_name: "Purificatore soggiorno Filter time left" }),
        "number.purificatore_soggiorno_favorite_level": st("6", { min: 0, max: 14, step: 1, friendly_name: "Purificatore soggiorno Favorite level" }),
        "sensor.aria_cucina_co2": Q(720, "carbon_dioxide", "ppm", "Sensore aria cucina CO2"),
        "sensor.aria_cucina_pm25": Q(41, "pm25", "µg/m³", "Sensore aria cucina PM2.5"),
        "sensor.aria_cucina_pm10": Q(52, "pm10", "µg/m³", "Sensore aria cucina PM10"),
        "sensor.aria_cucina_no2": Q(38, "nitrogen_dioxide", "µg/m³", "Sensore aria cucina NO2"),
        "sensor.aria_cucina_voc": Q(140, "volatile_organic_compounds_parts", "ppb", "Sensore aria cucina VOC"),
        "sensor.aria_cucina_umidita": Q(55, "humidity", "%", "Sensore aria cucina Umidità"),
        "sensor.aria_corridoio_co2": Q(1650, "carbon_dioxide", "ppm", "Sensore aria corridoio CO2"),
        "sensor.aria_corridoio_umidita": Q(44, "humidity", "%", "Sensore aria corridoio Umidità"),
        "humidifier.umidificatore_corridoio": st("off", { friendly_name: "Umidificatore corridoio", device_class: "humidifier", humidity: 45, min_humidity: 30, max_humidity: 80, current_humidity: 44, available_modes: ["normal", "eco", "sleep"], mode: "normal", supported_features: 1 }),
        "sensor.aria_lavanderia_umidita": Q(74, "humidity", "%", "Sensore aria lavanderia Umidità"),
        "sensor.radon_lavanderia": Q(180, null, "Bq/m³", "Radon lavanderia"),
        "humidifier.deumidificatore_mobile_lavanderia": st("off", { friendly_name: "Deumidificatore portatile", device_class: "dehumidifier", humidity: 50, min_humidity: 35, max_humidity: 80, current_humidity: 74, available_modes: ["normal", "laundry", "auto"], mode: "laundry", supported_features: 1 }),
        "sensor.waqi_pm25": Q(22, "pm25", "µg/m³", "Qualità dell'aria fuori PM2.5"),
        /* rischio muffa (0.8.5): un «Mold Indicator» senza stanza, con la stanza nel nome; le altre stanze la plancia lo calcola */
        "sensor.indicatore_muffa_lavanderia": Q(78, null, "%", "Indicatore muffa lavanderia"),
        /* mockTaverna (0.8.5, #12): la Taverna con sensori senza stanza e un nome diverso («T&H Taverna»), una stazione meteo senza stanza
           (PM2.5 e vento sullo stesso dispositivo: va «Fuori») e un sensore della muffa della stazione con la stanza nel nome */
        ...(localStorage.getItem("mockTaverna") ? {
          "sensor.t_h_taverna_pm25": Q(9, "pm25", "µg/m³", "T&H Taverna PM2.5"),
          "sensor.t_h_taverna_umidita": Q(67, "humidity", "%", "T&H Taverna Umidità"),
          "sensor.t_h_taverna_temperatura": Q(15.5, "temperature", "°C", "T&H Taverna Temperatura"),
          "sensor.t_h_taverna_voc_index": Q(132, null, "", "T&H Taverna VOC index"),
          "sensor.gw2000a_pm2_5": Q(18, "pm25", "µg/m³", "GW2000A PM2.5"),
          "sensor.gw2000a_velocita_vento": Q(9, "wind_speed", "km/h", "GW2000A Velocità vento"),
          "sensor.gw2000a_muffa_soggiorno": Q(64, null, "%", "GW2000A Muffa soggiorno"),
        } : {}),
      }; })()),
    /* mockDoppie (0.8.5, #7): una seconda area «soggiorno 2» con una lampada e un sensore (stanza doppia da unire) */
    ...(localStorage.getItem("mockDoppie") ? { "light.lampada_lettura": st("on", { friendly_name: "Lampada lettura", brightness: 150, supported_color_modes: ["brightness"], color_mode: "brightness" }),
      "sensor.termometro_divano_temperatura": st("21.4", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Termometro divano Temperatura" }) } : {}),
    /* mockRoborock (0.8.5, #8 e #11): Roborock con le mappe come immagini (una per piano, con la mappa in uso) e la base come dispositivo a sé */
    ...(localStorage.getItem("mockRoborock") ? {
      "vacuum.roborock_s8": st("docked", { friendly_name: "Roborock S8", battery_level: 100, fan_speed: "balanced", fan_speed_list: ["quiet", "balanced", "turbo", "max"], supported_features: 14204 }),
      "image.roborock_s8_piano_terra": st(new Date(now * 1000 - 120e3).toISOString(), { friendly_name: "Roborock S8 Piano terra", entity_picture: IMG + "mappa-robot.svg?token=finto" }),
      "image.roborock_s8_primo_piano": st(new Date(now * 1000 - 86400e3).toISOString(), { friendly_name: "Roborock S8 Primo piano", entity_picture: IMG + "cam-sd.svg?token=finto" }),
      "select.roborock_s8_mappa_selezionata": st("Piano terra", { friendly_name: "Roborock S8 Mappa selezionata", options: ["Piano terra", "Primo piano"] }),
      "sensor.roborock_s8_main_brush_left": st("74", { unit_of_measurement: "%", friendly_name: "Roborock S8 Main brush left" }),
      "button.roborock_s8_dock_svuota_contenitore": st("unknown", { friendly_name: "Roborock S8 Dock Svuota il contenitore" }),
      "button.roborock_s8_dock_lava_il_panno": st("unknown", { friendly_name: "Roborock S8 Dock Lava il panno" }),
      "switch.roborock_s8_dock_asciugatura_automatica": st("on", { friendly_name: "Roborock S8 Dock Asciugatura automatica" }),
      "select.roborock_s8_dock_svuotamento": st("balanced", { friendly_name: "Roborock S8 Dock Svuotamento", options: ["light", "balanced", "max", "smart"] }),
      "binary_sensor.roborock_s8_dock_serbatoio_acqua_pulita": st("off", { friendly_name: "Roborock S8 Dock Acqua pulita finita", device_class: "problem" }),
      "binary_sensor.roborock_s8_dock_serbatoio_acqua_sporca": st("on", { friendly_name: "Roborock S8 Dock Acqua sporca piena", device_class: "problem" }),
      "sensor.roborock_s8_dock_errore": st("ok", { friendly_name: "Roborock S8 Dock Errore", device_class: "enum" }),
      "sensor.roborock_s8_dock_tempo_asciugatura": st("95", { friendly_name: "Roborock S8 Dock Tempo di asciugatura", unit_of_measurement: "min", device_class: "duration" }),
    } : {}),
    "update.home_assistant_core_update": st("on", { title: "Home Assistant Core", friendly_name: "Core update" }),
    "switch.presa_studio": st("unavailable", { friendly_name: "Presa studio" }),
    "light.striscia_corridoio": st("unavailable", { friendly_name: "Striscia LED corridoio" }),
    /* Irrigazione (0.7.31): Rain Bird (due zone, ritardo pioggia, calendario), Hydrawise (valvola, in funzione, prossimo ciclo, tempo che manca),
       valvola Zigbee a goccia, switch Zigbee2MQTT «zona», sensori del terreno, un'automazione d'irrigazione; e due da NON prendere (valvola principale, luce «zona giorno») */
    "switch.rain_bird_sprinkler_1": st("on", { friendly_name: "Prato davanti" }, 240),
    "switch.rain_bird_sprinkler_2": st("off", { friendly_name: "Aiuole ingresso" }, 5*H),
    "number.rain_bird_controller_rain_delay": st("0", { friendly_name: "Rain Bird Rain delay", min: 0, max: 14, step: 1, unit_of_measurement: "d" }),
    "calendar.rain_bird_controller_irrigation_schedule": st("off", { friendly_name: "Rain Bird Irrigation schedule" }),
    "valve.prato_dietro": st("closed", { friendly_name: "Prato dietro", device_class: "water", supported_features: 3 }, 20*H),
    "binary_sensor.prato_dietro_watering": st("off", { friendly_name: "Prato dietro Watering", device_class: "running" }, 20*H),
    "sensor.prato_dietro_next_cycle": st(new Date(Date.now() + 9.5*H*1e3).toISOString(), { friendly_name: "Prato dietro Next cycle", device_class: "timestamp" }),
    "sensor.prato_dietro_watering_time": st("0", { friendly_name: "Prato dietro Watering time", unit_of_measurement: "min" }),
    "switch.prato_dietro_automatic_watering": st("on", { friendly_name: "Prato dietro Automatic watering" }),
    "switch.prato_dietro_manual_watering": st("off", { friendly_name: "Prato dietro Manual watering" }),
    "valve.orto_gocciolatore": st("closed", { friendly_name: "Orto a goccia", device_class: "water", supported_features: 3 }, 26*H),
    "switch.zona_siepe": st("off", { friendly_name: "Zona siepe" }, 30*H),
    "sensor.umidita_terreno_prato": st("34", { device_class: "moisture", unit_of_measurement: "%", friendly_name: "Umidità terreno prato" }),
    "sensor.umidita_terreno_orto": st("18", { device_class: "moisture", unit_of_measurement: "%", friendly_name: "Umidità terreno orto" }),
    /* Piante (0.7.46), dati inventati: «plant» di Home Assistant (Basilico, con l'attributo sensors e problem), Plant Monitor da HACS (Monstera: sensori e soglie
       number sullo stesso dispositivo, *_status; l'immagine punta a internet e NON va usata), un Mi Flora senza plant (Limone, fuori, pila al 9% «diagnostica»). */
    "plant.basilico": st("problem", { friendly_name: "Basilico", problem: "moisture low", moisture: 12, battery: 78, temperature: 22.4, conductivity: 420, brightness: 1800,
      sensors: { moisture: "sensor.basilico_umidita", battery: "sensor.basilico_batteria", temperature: "sensor.basilico_temperatura", conductivity: "sensor.basilico_fertilita", brightness: "sensor.basilico_luce" } }),
    "sensor.basilico_umidita": st("12", { device_class: "moisture", unit_of_measurement: "%", friendly_name: "Basilico umidità" }),
    "sensor.basilico_luce": st("1800", { device_class: "illuminance", unit_of_measurement: "lx", friendly_name: "Basilico luce" }),
    "sensor.basilico_temperatura": st("22.4", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Basilico temperatura" }),
    "sensor.basilico_fertilita": st("420", { device_class: "conductivity", unit_of_measurement: "µS/cm", friendly_name: "Basilico fertilità" }),
    "sensor.basilico_batteria": st("78", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Basilico batteria" }),
    "plant.monstera": st("ok", { friendly_name: "Monstera", species: "Monstera deliciosa", moisture_status: "ok", temperature_status: "ok", illuminance_status: "ok", conductivity_status: "ok", image: "https://example.invalid/monstera.jpg" }),
    "sensor.monstera_soil_moisture": st("46", { device_class: "moisture", unit_of_measurement: "%", friendly_name: "Monstera Soil moisture" }),
    "sensor.monstera_illuminance": st("2100", { device_class: "illuminance", unit_of_measurement: "lx", friendly_name: "Monstera Illuminance" }),
    "sensor.monstera_temperature": st("21.3", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Monstera Temperature" }),
    "sensor.monstera_conductivity": st("930", { device_class: "conductivity", unit_of_measurement: "µS/cm", friendly_name: "Monstera Conductivity" }),
    "number.monstera_min_soil_moisture": st("25", { friendly_name: "Monstera Min soil moisture", unit_of_measurement: "%" }),
    "number.monstera_max_soil_moisture": st("65", { friendly_name: "Monstera Max soil moisture", unit_of_measurement: "%" }),
    "number.monstera_min_illuminance": st("800", { friendly_name: "Monstera Min illuminance", unit_of_measurement: "lx" }),
    "number.monstera_max_illuminance": st("25000", { friendly_name: "Monstera Max illuminance", unit_of_measurement: "lx" }),
    "sensor.flower_care_moisture": st("31", { device_class: "moisture", unit_of_measurement: "%", friendly_name: "Flower Care Moisture" }),
    "sensor.flower_care_conductivity": st("210", { device_class: "conductivity", unit_of_measurement: "µS/cm", friendly_name: "Flower Care Conductivity" }),
    "sensor.flower_care_illuminance": st("52000", { device_class: "illuminance", unit_of_measurement: "lx", friendly_name: "Flower Care Illuminance" }),
    "sensor.flower_care_temperature": st("14.5", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Flower Care Temperature" }),
    "sensor.flower_care_battery": st("9", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Flower Care Battery" }),
    "automation.irrigazione_serale": st("on", { friendly_name: "Irrigazione serale", id: "irr1", last_triggered: new Date(Date.now()-3600e3*15).toISOString() }),
    "valve.acqua_principale": st("open", { friendly_name: "Valvola acqua principale", device_class: "water", supported_features: 3 }),
    "switch.luce_zona_giorno": st("off", { friendly_name: "Luce zona giorno" }),
    /* La mia squadra (0.7.32), squadre inventate: Team Tracker in diretta (Real Borgo), Calcio Live con partite e classifica (Sporting Lago),
       un calendario di partite (usato da solo solo se non c'è altro: provalo togliendo gli altri con mockEnt) */
    "sensor.real_borgo": st("IN", { friendly_name: "Real Borgo", sport: "soccer", league: "DEMO", league_name: "Lega Demo", season: "2026-27", event_id: "9001", event_name: "ACO @ RBO",
      date: new Date(Date.now() - 67 * 6e4).toISOString(), kickoff_in: "1 ora fa", venue: "Stadio del Borgo", location: "Borgo Alto, Italia", tv_network: "DAZN",
      team_name: "Real Borgo", team_long_name: "Real Borgo", team_abbr: "RBO", team_id: "1", team_homeaway: "home", team_logo: IMG + "nessun-logo.png", team_colors: ["#0b3d91", "#ffd200"], team_score: "2",
      opponent_name: "Atletico Collina", opponent_long_name: "Atletico Collina", opponent_abbr: "ACO", opponent_id: "2", opponent_homeaway: "away", opponent_logo: null, opponent_colors: ["#c8102e", "#ffffff"], opponent_score: "1",
      clock: "67'", quarter: 2, team_shots_on_target: "5", opponent_shots_on_target: "2",
      last_play: "RBO 58%, ACO 42%;      12'  Goal: Marco Ventura (RBO)     31'  Yellow Card: Luca Sarti (ACO)          38'  Goal: Diego Ferri (ACO)          55'  Goal - Header: Paolo Neri (RBO)     61'  Substitution: Elia Conti (ACO)          " }, 60),
    "sensor.calciolive_all_mixed_sporting_lago": st("✅ Sporting Lago 3 - 1 Union Mare", { friendly_name: "calciolive_all_mixed_sporting_lago", team_name: "Sporting Lago", team_logo: "N/A", matches: [] }),
    "sensor.calciolive_classifica_lega_demo": st("Classifica", { friendly_name: "calciolive_classifica_lega_demo", season: "2026-27 Lega Demo", standings_groups: [{ name: "2026-2027 Lega Demo", full_table_link: "N/A",
      standings: [["Real Borgo", 25, 8, 1, 0, 24, 8], ["Sporting Lago", 22, 7, 1, 1, 19, 9], ["Atletico Collina", 19, 6, 1, 2, 17, 10], ["Union Mare", 16, 5, 1, 3, 15, 12], ["Pro Valle", 14, 4, 2, 3, 12, 11],
        ["Virtus Colle", 13, 4, 1, 4, 13, 14], ["Dinamo Fiume", 12, 3, 3, 3, 11, 11], ["Olimpia Piana", 11, 3, 2, 4, 10, 13], ["Audace Pineta", 9, 2, 3, 4, 9, 13], ["Libertas Monte", 8, 2, 2, 5, 8, 15],
        ["Juvenilia Porto", 6, 1, 3, 5, 7, 16], ["Aurora Campi", 4, 1, 1, 7, 6, 19]].map(([n, pt, w, d, l, gf, ga], i) => ({ rank: i + 1, team_id: String(100 + i), team_name: n, team_logo: null,
          points: String(pt), games_played: String(w + d + l), wins: String(w), draws: String(d), losses: String(l), goals_for: String(gf), goals_against: String(ga), goal_difference: (gf - ga > 0 ? "+" : "") + (gf - ga) })) }] }),
    "calendar.partite_calcio_demo": st("off", { friendly_name: "Partite Pro Valle" }),
  };
  /* partite di Calcio Live (date come le scrive l'integrazione: «gg/mm/aaaa hh:mm») */
  { const f = (o, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + o); d.setHours(h, m, 0, 0); const z = n => String(n).padStart(2, "0"); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(h)}:${z(m)}`; };
    const P = (id, o, h, c, hs, as, ospite, st, x = {}) => ({ event_id: id, date: f(o, h, x.min || 0), season_info: "2026-27 Lega Demo", league_name: "Lega Demo", home_team: c, home_abbrev: c.slice(0, 3).toUpperCase(), home_color: "N/A", home_logo: "N/A", home_form: "N/A", home_score: hs,
      home_statistics: {}, home_record: "", away_team: ospite, away_abbrev: ospite.slice(0, 3).toUpperCase(), away_color: "N/A", away_logo: "N/A", away_form: "N/A", away_score: as, away_statistics: {}, away_record: "",
      state: st, status: st === "pre" ? "Scheduled" : "Full Time", status_detail: st === "pre" ? (x.tbd ? "1/17 - TBD" : "Sun") : "FT", clock: st === "pre" ? "0'" : "90'+3'", period: st === "pre" ? 0 : 2,
      venue: x.v || "N/A", venue_city: x.c || "N/A", venue_country: "Italy", broadcast: x.tv || "", attendance: 0, match_details: x.det || [] });
    ENT["sensor.calciolive_all_mixed_sporting_lago"].a.matches = [
      P("7001", -24, 15, "Sporting Lago", "2", "0", "Libertas Monte", "post", { v: "Stadio del Lago", c: "Lago" }),
      P("7002", -17, 20, "Dinamo Fiume", "1", "1", "Sporting Lago", "post", { min: 45 }),
      P("7003", -10, 18, "Sporting Lago", "0", "1", "Atletico Collina", "post", { v: "Stadio del Lago", c: "Lago" }),
      P("7004", -6, 20, "Olimpia Piana", "0", "2", "Sporting Lago", "post", { min: 45 }),
      P("7005", -3, 15, "Sporting Lago", "3", "1", "Union Mare", "post", { v: "Stadio del Lago", c: "Lago", det: ["Goal - 9': Tommaso Riva", "Yellow Card - 27'': Andrea Bassi", "Goal - 51': Tommaso Riva", "Goal - 63': Nicola Greco", "Goal - 88': Pietro Lodi"] }),
      P("7006", 2, 20, "Sporting Lago", "0", "0", "Virtus Colle", "pre", { min: 45, v: "Stadio del Lago", c: "Lago", tv: "Sky Sport Calcio" }),
      P("7007", 9, 15, "Pro Valle", "0", "0", "Sporting Lago", "pre", { tbd: true }),
    ]; }
  /* sole finto: alba alle 7, tramonto alle 18 di oggi */
  { const d0 = new Date(); d0.setHours(0, 0, 0, 0); const al = d0.getTime() + 7*H*1e3, tr = d0.getTime() + 18*H*1e3, n = Date.now(), su = n >= al && n < tr, G = 864e5;
    const f = su ? (n - al) / (tr - al) : 0, el = su ? Math.round(Math.sin(Math.PI * f) * 38 * 10) / 10 : -Math.min(40, Math.round(Math.min(Math.abs(n - tr), Math.abs(n - al - G), Math.abs(n - al)) / 6e4 / 4));
    ENT["sun.sun"] = st(su ? "above_horizon" : "below_horizon", { friendly_name: "Sun", elevation: el, rising: n < (al + tr) / 2, azimuth: Math.round((su ? 90 + 180 * f : f) * 10) / 10,
      next_rising: new Date(n < al ? al : al + G).toISOString(), next_setting: new Date(n < tr ? tr : tr + G).toISOString() }); }
  /* Formula 1 (0.7.33), campionato inventato con F1 Sensor: weekend del «Gran Premio di Valle Demo» in corso (libere finite, qualifiche tra ~2 ore,
     gara domani), classifiche, ultima gara. mockF1Live = "gara" (gara in corso con la safety car) | "quali" (Q2 in corso); mockF1Solo = "cal" (solo il calendario). */
  const F1T = (() => { const q = Math.round((Date.now() + 2.25 * 3600e3) / 3e5) * 3e5, L = localStorage.getItem("mockF1Live"), h = 3600e3;
    if (L === "gara") return { fp1: q - 50 * h, fp2: q - 46 * h, fp3: q - 26 * h, q: q - 22 * h, r: Date.now() - 52 * 6e4 };
    if (L === "quali") return { fp1: q - 28 * h, fp2: q - 24 * h, fp3: q - 4.25 * h, q: Date.now() - 31 * 6e4, r: q + 22 * h };
    return { fp1: q - 28 * h, fp2: q - 24 * h, fp3: q - 4.25 * h, q, r: q + 22 * h }; })();
  { const iso = ms => new Date(ms).toISOString(), L = localStorage.getItem("mockF1Live");
    const TEAM = [["Aurora Racing", "#E8002D", "aurora"], ["Vortice GP", "#FF8000", "vortice"], ["Stella Polare", "#27F4D2", "stella"], ["Fulmine Blu", "#3671C6", "fulmine"], ["Selva Motorsport", "#229971", "selva"],
      ["Cometa F1 Team", "#0093CC", "cometa"], ["Orsa Corse", "#B6BABD", "orsa"], ["Brezza Racing", "#6692FF", "brezza"], ["Lince GP", "#52E252", "lince"], ["Nebbia Team", "#64C4FF", "nebbia"]];
    const PIL = [["7", "VEN", "Marco", "Ventresca", 0], ["21", "BRA", "Lukas", "Brandt", 0], ["4", "SAN", "Elio", "Santini", 1], ["33", "HOL", "James", "Holloway", 1], ["12", "RIV", "Tomas", "Rivera", 2], ["8", "MOR", "Aiko", "Mori", 2],
      ["19", "LAC", "Pierre", "Lacombe", 3], ["26", "BER", "Nils", "Berg", 3], ["15", "FON", "Dario", "Fontana", 4], ["41", "LQV", "Oskar", "Lindqvist", 4], ["9", "DUA", "Rafael", "Duarte", 5], ["24", "ARA", "Kenji", "Arai", 5],
      ["30", "KES", "Victor", "Kessler", 6], ["2", "BEL", "Luca", "Bellini", 6], ["17", "WHI", "Sam", "Whitaker", 7], ["55", "MRL", "Hugo", "Morel", 7], ["11", "VAR", "Mateo", "Varga", 8], ["38", "AUE", "Felix", "Auer", 8],
      ["66", "PET", "Ivan", "Petrov", 9], ["77", "CLA", "Noah", "Clarke", 9]];
    const punti = [331, 298, 287, 254, 230, 199, 171, 140, 118, 97, 76, 58, 41, 33, 22, 15, 9, 6, 2, 0], ord = [2, 0, 4, 3, 1, 6, 5, 7, 8, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 19];
    const Drv = p => ({ driverId: p[3].toLowerCase(), permanentNumber: p[0], code: p[1], givenName: p[2], familyName: p[3], nationality: "Demo" });
    const Con = i => ({ constructorId: TEAM[i][2], name: TEAM[i][0], nationality: "Demo" });
    const sess = { first_practice: F1T.fp1, second_practice: F1T.fp2, third_practice: F1T.fp3, qualifying: F1T.q, race: F1T.r };
    const ses = Object.fromEntries(Object.entries(sess).flatMap(([k, v]) => [[k + "_start_utc", iso(v)], [k + "_start", iso(v)], [k + "_start_local", iso(v)]]));
    Object.assign(ENT, {
      "sensor.f1_next_race": st(iso(F1T.r), { friendly_name: "F1 - Race Prossima gara", device_class: "timestamp", season: "2026", round: "19", race_name: "Gran Premio di Valle Demo", scheduled_laps: 57,
        circuit_id: "valle", circuit_name: "Circuito della Valle", circuit_locality: "Valle Alta", circuit_country: "Italia", country_code: "it", country_flag_url: null,
        circuit_outline_url: IMG + "pista-demo.svg", circuit_timezone: "America/Mexico_City", ...ses, sprint_qualifying_start: null, sprint_start: null }),
      "sensor.f1_driver_standings": st("20", { friendly_name: "F1 - Championship Campionato piloti", season: "2026", round: "18",
        driver_standings: ord.map((pi, i) => ({ position: String(i + 1), positionText: String(i + 1), points: String(punti[i]), wins: String(i < 3 ? 6 - i * 2 : i === 4 ? 1 : 0), Driver: Drv(PIL[pi]), Constructors: [Con(PIL[pi][4])] })) }),
      "sensor.f1_constructor_standings": st("10", { friendly_name: "F1 - Championship Campionato costruttori", season: "2026", round: "18",
        constructor_standings: [1, 0, 2, 3, 4, 5, 6, 7, 8, 9].map((ti, i) => ({ position: String(i + 1), positionText: String(i + 1), points: String([585, 553, 425, 311, 216, 132, 74, 37, 16, 2][i]), wins: String([5, 7, 3, 1, 1, 0, 0, 0, 0, 0][i]), Constructor: Con(ti) })) }),
      "sensor.f1_last_race_results": st("Santini", { friendly_name: "F1 - Race Risultati dell'ultima gara", round: "18", race_name: "Gran Premio del Lago Demo", circuit_name: "Autodromo del Lago", circuit_locality: "Lago", circuit_country: "Italia",
        race_start: iso(Date.now() - 4 * 864e5),
        results: [2, 0, 4, 1, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 17, 18, 19].map((pi, i) => ({ number: PIL[pi][0], position: String(i + 1), grid: String(((i * 7) % 20) + 1), laps: i < 17 ? "56" : String(30 + i),
          time: i === 0 ? "1:33:12.408" : i < 17 ? "+" + (i * 4.217).toFixed(3) : null, points: String([25, 18, 15, 12, 10, 8, 6, 4, 2, 1][i] || 0), status: i < 15 ? "Finished" : i < 17 ? "Lapped" : "Retired",
          driver: { permanentNumber: PIL[pi][0], code: PIL[pi][1], givenName: PIL[pi][2], familyName: PIL[pi][3] }, constructor: Con(PIL[pi][4]) })) }),
      "sensor.f1_driver_list": st("20", { friendly_name: "F1 - Drivers Lista piloti", drivers: PIL.map(p => ({ racing_number: p[0], tla: p[1], name: p[2] + " " + p[3].toUpperCase(), first_name: p[2], last_name: p[3], team: TEAM[p[4]][0], team_color: TEAM[p[4]][1] })) }),
      "binary_sensor.f1_race_week": st("on", { friendly_name: "F1 - Race Weekend di gara", days_until_next_race: 1 }),
      "sensor.f1_track_status": st("unavailable", { friendly_name: "F1 - Session Stato pista" }),
      "sensor.f1_session_status": st("unavailable", { friendly_name: "F1 - Session Stato sessione" }),
      "sensor.f1_current_session": st("unavailable", { friendly_name: "F1 - Session Sessione attuale" }),
      "sensor.f1_race_lap_count": st("unavailable", { friendly_name: "F1 - Session Numero giri" }),
      "binary_sensor.f1_safety_car": st("unavailable", { friendly_name: "F1 - Session Safety car" }),
      "sensor.f1_driver_positions": st("unavailable", { friendly_name: "F1 - Drivers Posizione piloti" }),
      "sensor.f1_race_control": st("unavailable", { friendly_name: "F1 - Officials Direzione gara" }),
      "sensor.f1_session_time_remaining": st("unavailable", { friendly_name: "F1 - Session Tempo rimanente" }),
      "sensor.f1_top_three_p1": st("unavailable", { friendly_name: "F1 - Drivers Podio (P1)" }),
    });
    if (L) {
      const gara = L === "gara", ordine = gara ? [2, 0, 4, 3, 1, 6, 8, 5, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 19] : [0, 2, 4, 1, 3, 6, 5, 8, 7, 9, 10, 12, 11, 14, 13, 16, 15, 18, 17, 19];
      const drivers = ordine.map((pi, i) => { const p = PIL[pi], bt = 78.412 + i * 0.137 + (i > 9 ? 0.2 : 0);
        return { racing_number: p[0], tla: p[1], name: p[2] + " " + p[3], last_name: p[3], team: TEAM[p[4]][0], team_color: TEAM[p[4]][1], current_position: String(i + 1), grid_position: String(((i * 7) % 20) + 1),
          completed_laps: gara ? (i === 19 ? 14 : 22) : 6, status: gara && i === 6 ? "pit_in" : "on_track", in_pit: gara && i === 6, retired: gara && i === 19, stopped: false,
          gap_to_leader: gara ? (i === 0 ? "" : i === 19 ? "" : "+" + (i * 1.38).toFixed(3)) : "", interval_to_position_ahead: gara ? (i === 0 ? "" : "+" + (0.9 + (i % 4) * 0.31).toFixed(3)) : "",
          best_lap_time: `1:${(bt - 60).toFixed(3).padStart(6, "0")}`, best_lap_time_secs: bt, fastest_lap: gara && i === 2,
          q1_knocked_out: !gara && i >= 15, q2_knocked_out: false };
      });
      Object.assign(ENT, {
        "sensor.f1_session_status": st("live", { friendly_name: "F1 - Session Stato sessione", meeting_name: "Gran Premio di Valle Demo" }),
        "sensor.f1_current_session": st(gara ? "Race" : "Qualifying", { friendly_name: "F1 - Session Sessione attuale" }),
        "sensor.f1_track_status": st(gara ? "SC" : "YELLOW", { friendly_name: "F1 - Session Stato pista" }),
        "binary_sensor.f1_safety_car": st(gara ? "on" : "off", { friendly_name: "F1 - Session Safety car", track_status: gara ? "SC" : "YELLOW" }),
        "sensor.f1_race_lap_count": st(gara ? "23" : "unknown", { friendly_name: "F1 - Session Numero giri", total_laps: 57 }),
        "sensor.f1_session_time_remaining": st(gara ? "1:08:12" : "0:07:41", { friendly_name: "F1 - Session Tempo rimanente" }),
        "sensor.f1_driver_positions": st(gara ? "23" : "unknown", { friendly_name: "F1 - Drivers Posizione piloti", drivers, total_laps: gara ? 57 : null,
          fastest_lap: gara ? { racing_number: "12", tla: "RIV", lap: 19, time: "1:18.689", time_secs: 78.689 } : null, current_qualifying_part: gara ? null : 2 }),
        "sensor.f1_race_control": st(gara ? "SAFETY CAR DEPLOYED" : "YELLOW IN TRACK SECTOR 7", { friendly_name: "F1 - Officials Direzione gara", utc: iso(Date.now() - 3 * 6e4), category: gara ? "SafetyCar" : "Flag", flag: gara ? "" : "YELLOW",
          history: gara ? [{ utc: iso(Date.now() - 3 * 6e4), message: "SAFETY CAR DEPLOYED" }, { utc: iso(Date.now() - 4 * 6e4), flag: "YELLOW", message: "DOUBLE YELLOW IN TRACK SECTOR 11" }, { utc: iso(Date.now() - 18 * 6e4), message: "CAR 77 (CLA) TIME 1:21.402 DELETED - TRACK LIMITS AT TURN 4" }] : [] }),
      });
    }
    if (localStorage.getItem("mockF1Solo") === "cal") for (const id of Object.keys(ENT)) if (/^(sensor|binary_sensor)\.f1_/.test(id)) delete ENT[id];
  }
  if (localStorage.getItem("mockNoMA")) for (const id of Object.keys(ENT)) if (id.startsWith("media_player.ma_")) delete ENT[id];
  /* 📰 notizie (0.8.26), titoli inventati: un sensore come quelli di Feedparser (attributo «entries»); mockNoNotizie = nessuna fonte */
  if (!localStorage.getItem("mockNoNotizie")) {
    const TIT = ["Al Borgo Demo apre la nuova biblioteca dei ragazzi", "Sagra della castagna: sabato navette gratis dalla piazza", "Il fiume Placido torna balneabile dopo dieci anni",
      "Ciclabile del lungolago, finiti i lavori del secondo tratto", "La squadra del Borgo vince in trasferta e sale al terzo posto", "Mercato contadino anche la domenica fino a Natale",
      "Allerta gialla per vento sulle colline nel pomeriggio", "Nuovo orario dei treni regionali dal 14 dicembre", "Concerto di Natale in cattedrale, ingresso libero",
      "Scuole: iscrizioni online aperte fino a fine gennaio", "Il forno di via Roma festeggia cent'anni con il pane di una volta", "Stelle cadenti: stanotte il picco delle Geminidi"];
    ENT["sensor.notizie_del_borgo"] = st(String(TIT.length), { friendly_name: "Notizie del Borgo", icon: "mdi:rss", attribution: "Data retrieved using RSS feedparser",
      entries: TIT.map((title, i) => ({ title, summary: i % 3 === 0 ? "<p>Una notizia <b>inventata</b> per provare la plancia: " + title.toLowerCase() + ".</p><img src=x>" : i % 3 === 1 ? "Riassunto di prova, senza HTML. " + title + "." : "",
        link: "https://esempio.invalid/notizie/" + (i + 1), published: new Date(Date.now() - (i * 47 + 9) * 60e3).toUTCString() })).concat([{ title: "Notizia vecchia di due giorni (non deve comparire)", link: "https://esempio.invalid/vecchia", published: new Date(Date.now() - 50 * 3600e3).toUTCString() }]) });
  }
  /* 📻 package delle web radio finto (0.8.26, mockRadioPkg): stazioni, casse e sveglia come nei package che alcuni hanno già; dati inventati */
  if (localStorage.getItem("mockRadioPkg")) {
    const OPZ = ["-- RADIO --", "ONDA UNO", "RADIO COLLINA", "FARO FM", "-- PLAYLIST --", "MIX DEMO"];
    Object.assign(ENT, {
      "input_select.stazioni_radio_alexa": st("RADIO COLLINA", { friendly_name: "Seleziona Stazione Radio", options: OPZ }),
      "input_boolean.web_radio_alexa": st("on", { friendly_name: "Web Radio Alexa" }),
      "input_number.volume_radio_alexa": st("0.35", { friendly_name: "Volume", min: 0, max: 1, step: .05 }),
      "input_boolean.sveglia_alexa": st("on", { friendly_name: "Sveglia Alexa" }),
      "input_datetime.ora_sveglia_alexa_on": st("06:45:00", { friendly_name: "Sveglia Alexa ON", has_date: false, has_time: true }),
      "input_datetime.ora_sveglia_alexa_off": st("07:30:00", { friendly_name: "Sveglia Alexa OFF", has_date: false, has_time: true }),
      "input_select.list_alexa_speaker_multiroom": st("Echo cucina", { friendly_name: "Alexa Speaker Multiroom", options: ["Echo cucina", "Echo Show 8 di Mario", "Echo Pop di Mario"] }),
      "group.multiroom_alexa": st("on", { friendly_name: "Multiroom Alexa", entity_id: ["media_player.echo_cucina", "media_player.echo_show_8_cucina"] }),
      "script.add_alexa": st("off", { friendly_name: "Aggiungi Alexa" }), "script.remove_alexa": st("off", { friendly_name: "Rimuovi Alexa" }),
      "sensor.radio_alexa": st("RADIO COLLINA", { friendly_name: "Radio Alexa", entity_picture: " " + IMG + "cover-b.svg" }),
    });
    ["lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica"].forEach((g, i) => { ENT["input_boolean.alexa_sveglia_" + g] = st(i < 5 ? "on" : "off", { friendly_name: "Alexa Sveglia " + g }); });
  }
  /* meteo (0.7.41), dati inventati: stazione meteo di casa (Ecowitt finta, in Esterno), allerta Meteoalarm arancione per vento e radar RainViewer (radar-demo.svg).
     mockNoStazione = niente stazione; mockAllerta = "gialla" | "rossa" | "no"; mockNoRadar = niente telecamera radar */
  if (!localStorage.getItem("mockNoStazione")) Object.assign(ENT, {
    "sensor.stazione_meteo_temperatura_esterna": st("17.6", { friendly_name: "Stazione meteo Temperatura esterna", device_class: "temperature", unit_of_measurement: "°C", state_class: "measurement" }),
    "sensor.stazione_meteo_umidita_esterna": st("84", { friendly_name: "Stazione meteo Umidità esterna", device_class: "humidity", unit_of_measurement: "%" }),
    "sensor.stazione_meteo_pioggia_giornaliera": st("3.2", { friendly_name: "Stazione meteo Pioggia giornaliera", device_class: "precipitation", unit_of_measurement: "mm" }),
    "sensor.stazione_meteo_pioggia_settimanale": st("11.8", { friendly_name: "Stazione meteo Pioggia settimanale", device_class: "precipitation", unit_of_measurement: "mm" }),
    "sensor.stazione_meteo_intensita_pioggia": st("1.4", { friendly_name: "Stazione meteo Intensità pioggia", device_class: "precipitation_intensity", unit_of_measurement: "mm/h" }),
    "sensor.stazione_meteo_vento": st("9.4", { friendly_name: "Stazione meteo Vento", device_class: "wind_speed", unit_of_measurement: "km/h" }),
    "sensor.stazione_meteo_raffica": st("22.3", { friendly_name: "Stazione meteo Raffica", device_class: "wind_speed", unit_of_measurement: "km/h" }),
    "sensor.stazione_meteo_direzione_vento": st("302", { friendly_name: "Stazione meteo Direzione vento", device_class: "wind_direction", unit_of_measurement: "°" }),
    "sensor.stazione_meteo_pressione_relativa": st("1009.2", { friendly_name: "Stazione meteo Pressione relativa", device_class: "atmospheric_pressure", unit_of_measurement: "hPa" }),
  });
  { const al = localStorage.getItem("mockAllerta"), h = 3600e3, iso = ms => new Date(ms).toISOString();
    const L = { gialla: ["2; yellow; Moderate", "10; Rain", "Allerta gialla per piogge", "Piogge sparse anche a carattere di rovescio."], rossa: ["4; red; Extreme", "3; Thunderstorm", "Allerta rossa per temporali", "Temporali forti con grandine e raffiche di vento. Evitare gli spostamenti non necessari."] }[al]
      || ["3; orange; Severe", "1; Wind", "Allerta arancione per vento forte", "Venti forti da nord-ovest con raffiche fino a 80 km/h, mareggiate lungo le coste esposte. Fissare gli oggetti all'aperto, fare attenzione agli alberi e alle impalcature. Evitare di sostare sotto alberi e cartelloni e limitare gli spostamenti in auto."];
    ENT["binary_sensor.meteoalarm"] = st(al === "no" ? "off" : "on", { friendly_name: "Meteoalarm", attribution: "Information provided by MeteoAlarm", ...(al === "no" ? {} : { awareness_level: L[0], awareness_type: L[1], headline: L[2], description: L[3],
      event: L[2], severity: L[0].split("; ")[2], certainty: "Likely", onset: iso(Date.now() - 2 * h), effective: iso(Date.now() - 3 * h), expires: iso(Date.now() + 20 * h), sender_name: "Servizio meteo di prova" }) }); }
  /* riassunto della casa (0.7.67): un'IA finta (compito ai_task e agente di conversazione) e un input_text già pieno (il «testo che hai già»).
     mockNoAI = nessuna IA in Home Assistant; mockNoAiTask = solo l'agente (la plancia ripiega su conversation.process) */
  if (!localStorage.getItem("mockNoAI")) {
    if (!localStorage.getItem("mockNoAiTask")) ENT["ai_task.gemini_finto"] = st("unknown", { friendly_name: "Gemini finto AI Task", supported_features: localStorage.getItem("mockIANoAllegati") ? 1 : 3 });   // 3 = dati + allegati (0.8.2: «Cosa vede?»)
    ENT["conversation.gemini_finto"] = st("unknown", { friendly_name: "Gemini finto", supported_features: 1 });
  }
  ENT["conversation.home_assistant"] = st("unknown", { friendly_name: "Home Assistant", supported_features: 1 });
  /* 📢 annunci (0.8.23): due motori di sintesi vocale (mockNoTTS: nessuno) per gli altoparlanti non Alexa (Sonos, Google Nest) */
  if (!localStorage.getItem("mockNoTTS")) { ENT["tts.google_translate_it_it"] = st("unknown", { friendly_name: "Google Translate it it" }); ENT["tts.piper"] = st("unknown", { friendly_name: "Piper" }); }
  { const d = new Date(Date.now() - 5400e3), dd = n => String(n).padStart(2, "0");
    ENT["input_text.riassunto_casa"] = st(`☀️ Oggi nuvoloso, domani pioviggine (minima 3 °C, massima 8 °C). Nessuna allerta. 💧 Terreno umido al punto giusto: niente irrigazione. 🏠 CO2 alta in soggiorno: apri 10 minuti. ${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()} ${dd(d.getHours())}:${dd(d.getMinutes())}`,
      { friendly_name: "Riassunto casa", max: 255, min: 0, mode: "text" }, 5400); }
  ENT["automation.riassunto_con_gemini"] = st("on", { friendly_name: "Riassunto con Gemini", id: "riassunto_gemini", last_triggered: new Date(Date.now() - 5400e3).toISOString() });
  if (!localStorage.getItem("mockNoRadar")) ENT["camera.radar_pioggia"] = st("idle", { friendly_name: "Radar pioggia", entity_picture: IMG + "radar-demo.svg?token=finto", supported_features: 0 });
  /* automazioni (0.7.64): altre automazioni «fatte in Home Assistant» con la loro configurazione (AUTO_CFG: alcune si modificano nel costruttore,
     altre si leggono soltanto), la cronologia finta (trace/list, trace/get), un telecomando IKEA con un'entità event.* e i suoi device trigger.
     LS mockTante = N: N sensori e N/30 automazioni in più, per provare la velocità con migliaia di entità */
  const faOre = h => new Date(Date.now() - h * 3600e3).toISOString();
  Object.assign(ENT, {
    "automation.notte_tapparelle": st("on", { friendly_name: "Notte: tapparelle giù", id: "ha_notte", last_triggered: faOre(9) }),
    "automation.porta_ingresso_aperta": st("on", { friendly_name: "Porta ingresso aperta", id: "ha_porta", last_triggered: faOre(30) }),
    "automation.corridoio_notte": st("on", { friendly_name: "Luce del portico col movimento", id: "ha_movimento", last_triggered: faOre(0.4) }),
    "automation.telecomando_soggiorno": st("on", { friendly_name: "Telecomando: lampadario", id: "ha_pulsante", last_triggered: faOre(2) }),
    "automation.aggiorna_meteo": st("on", { friendly_name: "Aggiorna il meteo", id: "ha_tempo", last_triggered: faOre(0.1) }),
    "automation.allarme_scattato": st("on", { friendly_name: "Allarme scattato: luci e avviso", id: "ha_allarme", last_triggered: faOre(200) }),
    "automation.consumo_alto": st("off", { friendly_name: "Consumo alto", id: "ha_consumo", last_triggered: faOre(50) }),
    "automation.tv_scenario": st("on", { friendly_name: "Sera: scenario TV", id: "ha_scelta", last_triggered: faOre(20) }),
    "event.telecomando_ikea_azione": st(faOre(2), { friendly_name: "Telecomando IKEA azione", device_class: "button", event_types: ["on", "off", "brightness_move_up", "brightness_move_down"], event_type: "on" }),
  });
  const MIX_CAT = {};   // categoria delle entità di mockTanteMix (1 diagnostica, 2 configurazione), letta dal registro qui sotto
  { const n = +localStorage.getItem("mockTante") || 0;
    /* mockTanteMix (0.7.65): al posto dei soli sensori di luce, una casa grande più vera, divisa nelle stanze (dal nome):
       sensori di ogni tipo, porte, finestre e movimento, prese, luci, tapparelle, aggiornamenti e tracker */
    const MIX = localStorage.getItem("mockTanteMix"), STZ = ["soggiorno", "cucina", "corridoio", "lavanderia", "esterno", ""];
    /* una casa vera ha soprattutto sensori, molti «diagnostici» (d: 1): su 30 entità 23 sensori, una presa, una luce, un aggiornamento,
       un tracker, un numero e, una volta su tre, una tapparella */
    const T = (d, dc, u, v, diag) => [d, dc, u, v, diag], R = n => () => String(Math.random() * n | 0);
    const TIPI = [T("sensor", "temperature", "°C", () => (18 + Math.random() * 6).toFixed(1)), T("sensor", "humidity", "%", R(70)), T("sensor", "power", "W", R(300)), T("sensor", "power", "W", R(30)),
      T("sensor", "energy", "kWh", () => (Math.random() * 900).toFixed(2)), T("sensor", "energy", "kWh", () => (Math.random() * 90).toFixed(2)), T("sensor", "battery", "%", R(100), 1), T("sensor", "battery", "%", R(100), 1),
      T("sensor", "illuminance", "lx", R(500)), T("sensor", "voltage", "V", () => "230", 1), T("sensor", "voltage", "V", () => "229", 1), T("sensor", "signal_strength", "dBm", () => "-60", 1),
      T("sensor", "signal_strength", "dBm", () => "-71", 1), T("sensor", "signal_strength", "dBm", () => "-55", 1), T("sensor", "", "", R(99), 1), T("sensor", "", "", () => "ok", 1), T("sensor", "", "", () => "idle"),
      T("binary_sensor", "motion", "", () => Math.random() < .1 ? "on" : "off"), T("binary_sensor", "door", "", () => "off"), T("binary_sensor", "window", "", () => "off"), T("binary_sensor", "connectivity", "", () => "on", 1),
      T("switch", "", "", () => Math.random() < .3 ? "on" : "off"), T("light", "", "", () => Math.random() < .2 ? "on" : "off"), T("update", "", "", () => "off", 2), T("device_tracker", "", "", () => "home"),
      T("number", "", "", () => "5", 2), T("sensor", "temperature", "°C", () => (17 + Math.random() * 7).toFixed(1)), T("sensor", "power", "W", R(80)), T("sensor", "energy", "kWh", () => (Math.random() * 50).toFixed(2)),
      T("cover", "", "", () => "closed")];
    let i0 = 0;
    for (let i = 0; i < n; i++) {
      if (!MIX) { ENT["sensor.finto_" + i] = st(String(i % 50), { friendly_name: "Sensore finto " + i, unit_of_measurement: "lx", device_class: "illuminance" }); continue; }
      let [d, dc, u, v, diag] = TIPI[i % TIPI.length]; const giro = i / TIPI.length | 0;
      if (d === "cover" && giro % 3) [d, dc, u, v, diag] = TIPI[0];
      const a = STZ[giro % STZ.length], id = `${d}.finto_${a ? a + "_" : ""}${i}`, A = { friendly_name: `Finto ${a} ${dc || d} ${i}` };
      if (diag) MIX_CAT[id] = diag;
      if (dc) A.device_class = dc; if (u) A.unit_of_measurement = u; if (d === "light") { A.supported_color_modes = ["brightness"]; A.brightness = 128; } if (d === "cover") A.current_position = 0;
      ENT[id] = st(v(), A, 600 + i);
    }
    for (let i = 0; i < Math.round(n / 30); i++) ENT["automation.finta_" + i] = st(i % 3 ? "on" : "off", { friendly_name: "Automazione finta " + i, id: "finta_" + i, last_triggered: faOre(i + 1) }); }
  const AUTO_CFG = {
    "123": { id: "123", alias: "Luci giardino al tramonto", description: "", trigger: [{ platform: "sun", event: "sunset", offset: "-00:15:00" }], condition: [{ condition: "state", entity_id: "person.anna", state: "home" }],
      action: [{ service: "light.turn_on", target: { entity_id: "light.giardino" }, data: { brightness_pct: 80 } }], mode: "single" },
    "456": { id: "456", alias: "Raccolta differenziata", description: "", triggers: [{ trigger: "time", at: "20:00:00" }], conditions: [{ condition: "time", weekday: ["sun", "tue", "thu"] }],
      actions: [{ action: "notify.mobile_app_telefono_demo", data: { message: "Stasera esponi la raccolta", title: "♻️ Raccolta" } }], mode: "single" },
    "789": { id: "789", alias: "Vecchia automazione", description: "", triggers: [{ trigger: "template", value_template: "{{ states('sensor.temp_soggiorno') | float(0) > 28 }}" }], conditions: [],
      actions: [{ action: "switch.turn_on", target: { entity_id: "switch.relay_1" } }], mode: "single" },
    "irr1": { id: "irr1", alias: "Irrigazione serale", description: "", triggers: [{ trigger: "time", at: "21:00:00" }], conditions: [{ condition: "state", entity_id: "weather.forecast_casa", state: "sunny" }],
      actions: [{ action: "script.turn_on", target: { entity_id: "script.nduja_irrigazione" }, data: { variables: { zona: "switch.rain_bird_sprinkler_1", minuti: 15 } } }], mode: "single" },
    "ha_notte": { id: "ha_notte", alias: "Notte: tapparelle giù", description: "Ogni sera feriale", triggers: [{ trigger: "time", at: "23:00:00" }], conditions: [{ condition: "time", weekday: ["mon", "tue", "wed", "thu", "fri"] }],
      actions: [{ action: "cover.set_cover_position", target: { entity_id: ["cover.tapparella_soggiorno", "cover.tapparella_cucina"] }, data: { position: 0 } }, { action: "light.turn_off", target: { entity_id: ["light.soggiorno", "light.led_tv_soggiorno"] } }], mode: "restart" },
    "ha_porta": { id: "ha_porta", alias: "Porta ingresso aperta", triggers: [{ trigger: "state", entity_id: "binary_sensor.porta_ingresso", to: "on", for: "00:05:00" }],
      actions: [{ action: "notify.notify", data: { message: "La porta d'ingresso è aperta da 5 minuti" } }] },
    "ha_movimento": { id: "ha_movimento", alias: "Luce del portico col movimento", triggers: [{ trigger: "state", entity_id: ["binary_sensor.movimento_ingresso"], to: "on" }],
      conditions: [{ condition: "state", entity_id: "sun.sun", state: "below_horizon" }],
      actions: [{ action: "light.turn_on", target: { entity_id: "light.giardino_portico" }, data: { brightness_pct: 40 } }, { delay: { minutes: 2 } }, { action: "light.turn_off", target: { entity_id: "light.giardino_portico" } }], mode: "restart" },
    "ha_pulsante": { id: "ha_pulsante", alias: "Telecomando: lampadario", triggers: [{ trigger: "device", domain: "zha", device_id: "dev_b_telecomando_ikea", type: "remote_button_short_press", subtype: "turn_on" }],
      actions: [{ action: "light.toggle", target: { entity_id: "light.soggiorno" } }] },
    "ha_tempo": { id: "ha_tempo", alias: "Aggiorna il meteo", triggers: [{ trigger: "time_pattern", minutes: "/15" }], actions: [{ action: "homeassistant.update_entity", target: { entity_id: "weather.forecast_casa" } }] },
    "ha_allarme": { id: "ha_allarme", alias: "Allarme scattato: luci e avviso", triggers: [{ trigger: "state", entity_id: "alarm_control_panel.alarmo", to: "triggered" }],
      actions: [{ action: "light.turn_on", target: { entity_id: ["light.giardino", "light.soggiorno"] } }, { action: "notify.alexa_media", data: { message: "Attenzione, è scattato l'allarme", target: ["media_player.echo_cucina"], data: { type: "announce" } } },
        { action: "notify.notify", data: { message: "🚨 Allarme scattato", title: "Allarme" } }] },
    "ha_consumo": { id: "ha_consumo", alias: "Consumo alto", triggers: [{ trigger: "numeric_state", entity_id: "sensor.grid_power", above: 3000, for: { minutes: 2 } }],
      actions: [{ action: "notify.mobile_app_iphone_di_mario", data: { message: "Consumo alto: spegni qualcosa" } }] },
    "ha_scelta": { id: "ha_scelta", alias: "Sera: scenario TV", triggers: [{ trigger: "state", entity_id: "media_player.tv_soggiorno", to: "on" }],
      actions: [{ choose: [{ conditions: [{ condition: "sun", after: "sunset" }], sequence: [{ action: "scene.turn_on", target: { entity_id: "scene.film" } }] }] }, { action: "light.turn_on", target: { area_id: "soggiorno" } }] },
  };
  /* la cronologia finta: le ultime esecuzioni di ogni automazione con l'id */
  const descr = c => { const x = (c.triggers || c.trigger || [])[0] || {}, p = x.trigger || x.platform, e = [].concat(x.entity_id || [])[0];
    return p === "state" ? "state of " + e : p === "numeric_state" ? "numeric state of " + e : p === "time_pattern" ? "time pattern" : p || "time"; };
  const TRACCE = {};
  const tracce = id => {
    if (TRACCE[id]) return TRACCE[id];
    const e = Object.values(ENT).find(x => x.a?.id === id && x.a.last_triggered), c = AUTO_CFG[id] || {}; if (!e) return (TRACCE[id] = []);
    const t0 = new Date(e.a.last_triggered).getTime(), N = id.startsWith("finta_") ? 2 : 5;
    return (TRACCE[id] = Array.from({ length: N }, (_, i) => { const s = t0 - i * (id === "ha_tempo" ? 9e5 : 864e5 * (1 + (i % 2))), ex = id === "ha_movimento" && i === 1 ? "failed_conditions" : id === "ha_allarme" && i === 2 ? "error" : "finished";
      return { domain: "automation", item_id: id, run_id: id + "_r" + i, state: "stopped", script_execution: ex, timestamp: { start: new Date(s).toISOString(), finish: new Date(s + 1200).toISOString() },
        trigger: i === 3 ? "triggered by action automation.trigger" : descr(c), last_step: ex === "failed_conditions" ? "condition/0" : "action/0", ...(ex === "error" ? { error: "Entity media_player.echo_cucina is unavailable" } : {}) }; }));
  };
  /* ---------- case di prova della 0.7.66 (mockCasa = "contatore" | "contatore-w" | "stazione", spostato in mockTipoCasa all'avvio) ----------
     contatore: niente fotovoltaico né batteria, solo il contatore kWh di uno Shelly EM (sensor.shelly_em_energia), statistiche finte da 14 mesi;
       senza configurazione Energia (lo trovo da solo) e senza sensore di potenza (la potenza si stima). contatore-w: in più la potenza
       (sensor.shelly_em_potenza) e la configurazione Energia nel formato nuovo (flow_from, 0,28 €/kWh).
     stazione: una Ecowitt GW2000 vera (nomi dell'integrazione ecowitt) con pluviometro e 7 giorni di storico.
       mockStazione = "netatmo" | "davis" | "tempest" | "ambient" | "fineoffset" | "sparsi" mette al suo posto quella stazione (nomi tipici di ogni integrazione). */
  const CASA_CNT = /^contatore/.test(TIPO_CASA), CASA_STAZ = TIPO_CASA === "stazione" || !!localStorage.getItem("mockStazione");
  const frz = x => x - Math.floor(x), rumore = n => frz(Math.sin(n * 12.9898) * 43758.5453);
  const CNT_ID = "sensor.shelly_em_energia", CNT_DA = (() => { const d = new Date(); d.setMonth(d.getMonth() - 14, 1); d.setHours(0, 0, 0, 0); return d.getTime(); })();
  /** kWh consumati in un'ora (sempre gli stessi per la stessa ora): profilo del giorno, fine settimana, inverno più alto */
  const kwhOra = ms => { if (ms < CNT_DA) return null; const d = new Date(ms), h = d.getHours(), g = d.getDay(), m = d.getMonth();
    const prof = [.2, .18, .17, .17, .17, .19, .28, .55, .62, .42, .38, .4, .62, .58, .4, .36, .38, .48, .72, .95, .88, .7, .5, .32][h];
    return +(prof * (1 + .35 * Math.cos((m + .5) / 12 * 2 * Math.PI)) * (g === 0 || g === 6 ? 1.18 : 1) * (.85 + .3 * rumore(Math.floor(ms / 3600e3)))).toFixed(4); };
  const ora0 = ms => { const d = new Date(ms); d.setMinutes(0, 0, 0); return d.getTime(); };
  /* ⚡ energia.py finto (0.8.25) */
  const dIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const MESI_IT = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  function periodiFinti(f, n) {
    const E = LAYOUT.energy || {}, B = Math.min(28, Math.max(1, Math.round(+E.giornoBolletta) || 1)), fa = E.fasce || {}, fon = fa.on != null ? !!fa.on : !!f.fasce;
    const pf = { 1: E.prezzoF?.f1 ?? null, 2: E.prezzoF?.f2 ?? null, 3: E.prezzoF?.f3 ?? null }, conF = fon && [1, 2, 3].every(i => pf[i] != null && pf[i] !== "");
    const sens = E.prezzoSensore && ENT[E.prezzoSensore] ? +ENT[E.prezzoSensore].s : null;
    const modo = E.prezzoModo === "fasce" && conF ? "fasce" : E.prezzoModo === "sensore" && sens != null ? "sensore" : E.prezzoModo === "fisso" ? "fisso" : conF ? "fasce" : "fisso";
    const quota = id => id === CNT_ID || /shelly_pro_3em|^sensor\.imp$/.test(id) ? 1 : .35;
    const k = [...(f.cnt || []), ...(f.rst || [])].reduce((a, id) => Math.max(a, quota(id)), 0);
    return periodiChiusi(new Date(), B, n).map(([a, b]) => {
      let kwh = 0, ore = 0, pv = 0; const F = { 1: 0, 2: 0, 3: 0 };
      for (let x = a.getTime(); x < b.getTime(); x += 3600e3) { const v = kwhOra(x); if (v == null) continue; ore++; kwh += v * k; F[fasciaDi(new Date(x), fa)] += v * k; const h = new Date(x).getHours(); pv += h >= 7 && h <= 19 ? 1.8 * (1 - Math.abs(h - 13) / 6) : 0; }
      const prezzo = modo === "sensore" ? sens : modo === "fisso" ? (E.prezzo != null && E.prezzo !== "" ? +E.prezzo : f.prezzoHA ?? null) : null;
      const c = costoBolletta(E, kwh, prezzo, 1, modo === "fasce" ? F : null, modo === "fasce" ? { 1: +pf[1], 2: +pf[2], 3: +pf[3] } : null);
      const tf = F[1] + F[2] + F[3], pm = modo === "fasce" ? (tf ? [1, 2, 3].reduce((s, i) => s + F[i] * pf[i], 0) / tf : null) : prezzo;
      const fine = new Date(b - 864e5), oreTot = Math.round((b - a) / 3600e3);
      const sole = (f.pv || []).length && ore ? (() => { const ex = pv * .4, au = pv - ex, V = { rete: +E.rete || 0, acc: +E.accise || 0, iva: +E.iva || 0 };
        return { pv: +pv.toFixed(3), exp: +ex.toFixed(3), auto: +au.toFixed(3), risparmio: pm != null ? +(au * (pm + V.rete + V.acc) * (1 + V.iva / 100)).toFixed(2) : null, ricavo: f.vende != null ? +(ex * f.vende).toFixed(2) : null }; })() : null;
      return { inizio: dIso(a), fine: dIso(b), chiave: dIso(a).slice(0, 7), nome: a.getDate() === 1 ? `${MESI_IT[a.getMonth()]} ${a.getFullYear()}` : `${a.getDate()} ${MESI_IT[a.getMonth()]} – ${fine.getDate()} ${MESI_IT[fine.getMonth()]} ${fine.getFullYear()}`,
        mese_intero: a.getDate() === 1, kwh: +kwh.toFixed(3), ore, copertura: oreTot ? +(ore / oreTot).toFixed(3) : 0, F: fon ? { 1: +F[1].toFixed(3), 2: +F[2].toFixed(3), 3: +F[3].toFixed(3) } : null,
        prezzo: pm, modo, costo: c, parziale: !!f.parziale, ...(sole ? { sole } : {}) };
    });
  }
  async function energiaPy(m) {
    const NOTI = ["mobile_app_telefono_demo", "mobile_app_iphone_di_mario", "mobile_app_iphone_di_anna", ...(localStorage.getItem("mockSmtp") ? ["mail_casa"] : [])];
    if (m.type === "nduja_dashboard/energia_mesi") { await new Promise(r => setTimeout(r, 250)); return { periodi: periodiFinti(m.fonti || {}, Math.min(13, m.n || 12)) }; }
    if (m.type === "nduja_dashboard/resoconto_destinatari")
      return { destinatari: [...NOTI.map(n => ({ id: "svc:" + n, nome: n, smtp: n === "mail_casa", tipo: "servizio" })), { id: "svc:persistent_notification", nome: "persistent_notification", smtp: false, tipo: "ha" }],
        energy_report: !!localStorage.getItem("mockER"), smtp: !!localStorage.getItem("mockSmtp"), inviati: localStorage.getItem("mockRsInviati") ? JSON.parse(localStorage.getItem("mockRsInviati")) : [] };
    if (m.type === "nduja_dashboard/resoconto_manda") {
      const f = m.fonti || (LAYOUT.energy || {}).fonti || {}; if (!(f.cnt || []).length && !(f.rst || []).length) throw { code: "failed", message: "nessun contatore: apri la pagina Energia della plancia" };
      const L = periodiFinti(f, 13), p = L[0], q = L[1], y = L[12], e = v => v == null ? "—" : v.toFixed(2).replace(".", ",") + " €", k = v => Math.round(v) + " kWh", pc = (a, b) => { const r = Math.round((a - b) / b * 100); return (r > 0 ? "+" : r < 0 ? "−" : "±") + Math.abs(r) + "%"; };
      const testo = [`Consumo ${k(p.kwh)} · ${e(p.costo?.totale)}${p.costo?.medio ? ` (${p.costo.medio.toFixed(3).replace(".", ",")} €/kWh)` : ""}`, q?.copertura >= .9 ? `${pc(p.kwh, q.kwh)} rispetto a ${q.nome} (${k(q.kwh)})` : "",
        y?.copertura >= .9 ? `${pc(p.kwh, y.kwh)} rispetto a ${y.nome} (${k(y.kwh)})` : "", p.F ? "Fasce: " + [1, 2, 3].map(i => `F${i} ${Math.round(p.F[i])} kWh (${Math.round(p.F[i] / p.kwh * 100)}%)`).join(" · ") : ""].filter(Boolean).join("\n");
      const titolo = (p.mese_intero ? "⚡ Energia di " : "⚡ Energia: ") + p.nome, inviati = (m.a || []).filter(x => x === "svc:persistent_notification" || NOTI.includes(x.slice(4)));
      console.log("RESOCONTO", JSON.stringify({ a: m.a, titolo, testo }));
      window.mockResoconto = (window.mockResoconto || []).concat([{ a: m.a, titolo, testo }]);
      return { titolo, testo, periodo: p.inizio, inviati, errori: (m.a || []).filter(x => !inviati.includes(x)).map(a => ({ a, errore: "non c'è più" })) };
    }
    /* 📄 bolletta: un'IA finta che «legge» una bolletta inventata */
    if (!/^ai_task\./.test(m.entity_id || "") || !ENT[m.entity_id]) throw { code: "not_found", message: m.entity_id };
    const pdf = /^JVBER/.test(m.file || ""), img = /^\/9j\//.test(m.file || "");
    if (!pdf && !img) throw { code: "invalid_format", message: "serve un PDF o una foto JPG, PNG o WebP (al massimo 10 MB)" };
    console.log("BOLLETTA IA", m.entity_id, pdf ? "pdf" : "jpg", Math.round((m.file || "").length * .75 / 1024) + " kB");
    window.mockBolletta = (window.mockBolletta || []).concat([{ ia: m.entity_id, tipo: pdf ? "pdf" : "jpg", kb: Math.round((m.file || "").length * .75 / 1024) }]);
    await new Promise(r => setTimeout(r, 700));
    if (pdf && localStorage.getItem("mockBolPdf") === "no") throw { code: "ia", message: "Error generating content: unsupported file type application/pdf" };
    const v = localStorage.getItem("mockBolLetta") || "";
    if (v === "rotta") throw { code: "ia", message: "Error generating content: 429 RESOURCE_EXHAUSTED" };
    if (v === "vuota") return { valori: {}, tipo: pdf ? "pdf" : "immagine" };
    const base = { rete_oneri: 0.0471, quota_fissa_mese: 10.8, quota_potenza_kw_mese: 1.95, potenza_impegnata_kw: 4.5, accise: 0.0227, iva_pct: 10, giorno_inizio: 1, mesi_periodo: 1,
      kwh_fatturati: 318, totale_euro: 92.37, inizio_periodo: (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return dIso(d); })(), consumi_stimati: false };
    return { valori: v === "fasce" ? { ...base, prezzo_f1: 0.1342, prezzo_f2: 0.1278, prezzo_f3: 0.1105, perdite_pct: 10.2, dispacciamento: 0.0098 } : { ...base, prezzo_energia: 0.1189, perdite_pct: 10.2, dispacciamento: 0.0098 }, tipo: pdf ? "pdf" : "immagine" };
  }
  if (localStorage.getItem("mockER")) {
    ENT["sensor.energy_report_costo_del_mese"] = st("31.42", { device_class: "monetary", unit_of_measurement: "EUR", state_class: "total", friendly_name: "Energy Report Costo del mese" });
    ENT["sensor.energy_report_previsione_costo"] = st("97.10", { device_class: "monetary", unit_of_measurement: "EUR", state_class: "measurement", friendly_name: "Energy Report Previsione costo" });
  }
  if (CASA_CNT) {
    for (const id of ["sensor.inverter_pv1_power", "sensor.inverter_pv2_power", "sensor.inverter_pv3_power", "sensor.grid_power", "sensor.battery_power", "sensor.battery_soc"]) delete ENT[id];
    ENT[CNT_ID] = st("18234.56", { device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing", friendly_name: "Shelly EM Energia" }, 40);
    if (TIPO_CASA === "contatore-w") ENT["sensor.shelly_em_potenza"] = st(localStorage.getItem("mockCntW") || "2650", { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: "Shelly EM Potenza" }, 20);
  }
  /* ---------- casa di prova della 0.8.2 (#3): mockCasa = "shelly-pro" ----------
     Niente fotovoltaico e niente contatore che cresce sempre: uno Shelly Pro 3EM generale con i kWh «di oggi» (si azzera a mezzanotte,
     state_class total SENZA last_reset, come i sensori fatti con Tasmota o con un modello) e «del mese» (si azzera il 1°, total_increasing),
     più la potenza; quattro prese con misuratore (lavatrice, lavastoviglie, frigorifero, forno) con i loro kWh di oggi e del mese e la potenza.
     Statistiche e valori coerenti con kwhOra (14 mesi). La configurazione Energia ha i due sensori della casa in «consumo dalla rete», come capita
     a chi li aggiunge entrambi (prima della 0.8.2 Oggi e Mese venivano sbagliati); mockShellyPrefs = "no" la toglie (riconoscimento da solo),
     "oggi" lascia solo il sensore di oggi. mockShellyAnno = "1" aggiunge anche i kWh dell'anno (total, con last_reset al 1° gennaio). */
  const CASA_SHP = TIPO_CASA === "shelly-pro";
  /* casa di prova della 0.8.4 (#16): mockCasa = "prese". Niente contatore della casa né fotovoltaico: solo prese con misuratore.
     Alcune danno i kWh «di sempre» (total_increasing, valori alti come 1834 kWh: soggiorno, cantina con uno Shelly Plus 1PM, frigorifero, studio),
     altre anche o solo quelli «di oggi» e «del mese» (lavatrice, frigorifero, studio). Ogni presa ha il suo switch sullo stesso dispositivo.
     Prima della 0.8.4 la plancia prendeva lo Shelly 1PM della cantina per il contatore della casa e leggeva il «di sempre» del soggiorno come
     consumo di oggi («soggiorno» contiene «oggi»): stima del costo altissima. */
  const CASA_PRS = TIPO_CASA === "prese";
  const PRS_OFF = { soggiorno: 1834.2, cantina: 2410.7, frigorifero: 512.4, studio: 96.3 };
  const SHP = { casa: 1, lavatrice: 0, lavastoviglie: 0, frigorifero: 0, forno: 0, soggiorno: 0, cantina: 0, studio: 0 };
  /* quota dell'ora della casa per ogni presa: frigorifero sempre, lavatrice la sera a giorni alterni, lavastoviglie dopo cena, forno a pranzo nel fine settimana */
  const shpQuota = (k, ms) => { const d = new Date(ms), h = d.getHours(), g = Math.floor(ms / 864e5), fs = d.getDay() === 0 || d.getDay() === 6;
    return k === "casa" ? 1 : k === "frigorifero" ? .14 : k === "lavatrice" ? (g % 2 === 0 && (h === 18 || h === 19) ? .55 : 0) : k === "lavastoviglie" ? (g % 3 !== 1 && h === 21 ? .6 : 0) : k === "forno" ? (fs && (h === 12 || h === 13) ? .5 : h === 20 && g % 4 === 0 ? .35 : 0)
      : k === "soggiorno" ? (h >= 19 && h <= 23 ? .22 : .03) : k === "cantina" ? .09 : k === "studio" ? (!fs && h >= 9 && h <= 17 ? .2 : .01) : 0; };
  let SHP_CUM = null;
  /** kWh dall'inizio dei dati a ms, per ogni presa (cumulato ora per ora, con l'ora in corso in proporzione) */
  const shpCum = (k, ms) => { if (!SHP_CUM) { SHP_CUM = {}; for (const q in SHP) { const L = [0]; for (let x = CNT_DA; x < Date.now() + 3600e3; x += 3600e3) L.push(L[L.length - 1] + (kwhOra(x) || 0) * shpQuota(q, x)); SHP_CUM[q] = L; } }
    if (ms <= CNT_DA) return 0; const i = Math.floor((ms - CNT_DA) / 3600e3), L = SHP_CUM[k], a = L[Math.min(i, L.length - 1)], b = L[Math.min(i + 1, L.length - 1)];
    return a + (b - a) * ((ms - CNT_DA) % 3600e3) / 3600e3; };
  const shpInizio = (per, ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); if (per !== "oggi") d.setDate(1); if (per === "anno") d.setMonth(0); return d.getTime(); };
  /** valore del sensore «che si azzera» a ms: kWh dall'inizio del suo periodo */
  const shpVal = (k, per, ms) => per === "tot" ? (PRS_OFF[k] || 0) + shpCum(k, ms) : shpCum(k, ms) - shpCum(k, shpInizio(per, ms));
  /** sensori: entity_id → [presa, periodo, state_class] */
  const SHP_IDS = {};
  if (CASA_SHP) {
    for (const id of ["sensor.inverter_pv1_power", "sensor.inverter_pv2_power", "sensor.inverter_pv3_power", "sensor.grid_power", "sensor.battery_power", "sensor.battery_soc"]) delete ENT[id];
    SHP_IDS["sensor.shelly_pro_3em_energia_oggi"] = ["casa", "oggi", "total"]; SHP_IDS["sensor.shelly_pro_3em_energia_mese"] = ["casa", "mese", "total_increasing"];
    if (localStorage.getItem("mockShellyAnno")) SHP_IDS["sensor.shelly_pro_3em_energia_anno"] = ["casa", "anno", "total"];
    ENT["sensor.shelly_pro_3em_potenza"] = st("1840", { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: "Shelly Pro 3EM Potenza" }, 15);
    for (const k of ["lavatrice", "lavastoviglie", "frigorifero", "forno"]) {
      SHP_IDS[`sensor.presa_${k}_energia_oggi`] = [k, "oggi", "total_increasing"]; SHP_IDS[`sensor.presa_${k}_energia_mese`] = [k, "mese", "total_increasing"];
      ENT[`sensor.presa_${k}_potenza`] = st({ lavatrice: "0", lavastoviglie: "0", frigorifero: "92", forno: "0" }[k], { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: `Presa ${k} Potenza` }, 60);
    }
  }
  if (CASA_PRS) {
    for (const id of ["sensor.inverter_pv1_power", "sensor.inverter_pv2_power", "sensor.inverter_pv3_power", "sensor.grid_power", "sensor.battery_power", "sensor.battery_soc"]) delete ENT[id];
    const n = Date.now(), r3 = x => String(+x.toFixed(3));
    const P = [["sensor.presa_soggiorno_energia", "soggiorno", "tot", "Presa soggiorno Energia"], ["sensor.shellyplus1pm_cantina_energy", "cantina", "tot", "shellyplus1pm-cantina Energy"],
      ["sensor.presa_frigorifero_energia_totale", "frigorifero", "tot", "Presa frigorifero Energia totale"], ["sensor.presa_frigorifero_energia_oggi", "frigorifero", "oggi", "Presa frigorifero Energia oggi"],
      ["sensor.presa_studio_consumo_totale", "studio", "tot", "Presa studio Consumo totale"], ["sensor.presa_studio_energia_mese", "studio", "mese", "Presa studio Energia mese"],
      ["sensor.presa_lavatrice_energia_oggi", "lavatrice", "oggi", "Presa lavatrice Energia oggi"], ["sensor.presa_lavatrice_energia_mese", "lavatrice", "mese", "Presa lavatrice Energia mese"]];
    for (const [id, k, per, fn] of P) { SHP_IDS[id] = [k, per, "total_increasing"];
      ENT[id] = st(r3(shpVal(k, per, n)), { device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing", friendly_name: fn }, 30); }
    const W = { soggiorno: "145", cantina: "88", frigorifero: "92", studio: "61", lavatrice: "0" };
    for (const k of Object.keys(W)) {
      const sw = k === "cantina" ? "switch.shellyplus1pm_cantina" : "switch.presa_" + k, pw = k === "cantina" ? "sensor.shellyplus1pm_cantina_power" : `sensor.presa_${k}_potenza`;
      ENT[sw] = st("on", { friendly_name: k === "cantina" ? "Congelatore cantina" : "Presa " + k }, 3600);
      ENT[pw] = st(W[k], { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: (k === "cantina" ? "shellyplus1pm-cantina" : "Presa " + k) + " Potenza" }, 60); }
  }
  if (CASA_SHP) {
    const n = Date.now(), r3 = x => String(+x.toFixed(3));
    const NOME = { oggi: "kWh oggi", mese: "kWh mese", anno: "kWh anno" };
    for (const [id, [k, per, sc]] of Object.entries(SHP_IDS))
      ENT[id] = st(r3(shpVal(k, per, n)), { device_class: "energy", unit_of_measurement: "kWh", state_class: sc, friendly_name: (k === "casa" ? "Shelly Pro 3EM " : `Presa ${k} `) + NOME[per],
        ...(sc === "total" && per === "anno" ? { last_reset: new Date(shpInizio("anno", n)).toISOString() } : {}) }, 30);
  }
  /** statistiche finte di un sensore «che si azzera», come le fa Home Assistant: state = ultimo valore del periodo; change e sum: con total_increasing
      un calo è un nuovo giro (consumo vero), con total senza last_reset il calo conta come consumo negativo (è il caso che sbagliava) */
  const shpStat = (id, a, b) => { const [k, per, sc] = SHP_IDS[id], fine = Math.min(b, Date.now()), s1 = shpVal(k, per, fine - 1000), s0 = shpVal(k, per, a - 1000);
    const vero = shpCum(k, fine) - shpCum(k, a);
    return { start: a, state: +s1.toFixed(3), change: +(sc === "total_increasing" || (sc === "total" && per === "anno") ? vero : s1 - s0).toFixed(3) }; };
  /* stazioni meteo: [entity_id, nome, device_class, unità, stato, state_class] per ogni integrazione */
  const STAZ_TIPO = localStorage.getItem("mockStazione") || "ecowitt";
  const STAZIONI = {
    ecowitt: ["ecowitt", "GW2000A", [["gw2000a_outdoor_temperature", "Outdoor Temperature", "temperature", "°C"], ["gw2000a_outdoor_humidity", "Outdoor Humidity", "humidity", "%"],
      ["gw2000a_feels_like_temperature", "Feels Like Temperature", "temperature", "°C"], ["gw2000a_dewpoint", "Dewpoint", "temperature", "°C"], ["gw2000a_indoor_temperature", "Indoor Temperature", "temperature", "°C"],
      ["gw2000a_daily_rain", "Daily Rain", "precipitation", "mm", "total_increasing"], ["gw2000a_weekly_rain", "Weekly Rain", "precipitation", "mm", "total_increasing"], ["gw2000a_monthly_rain", "Monthly Rain", "precipitation", "mm", "total_increasing"],
      ["gw2000a_yearly_rain", "Yearly Rain", "precipitation", "mm", "total_increasing"], ["gw2000a_rain_rate", "Rain Rate", "precipitation_intensity", "mm/h"],
      ["gw2000a_wind_speed", "Wind Speed", "wind_speed", "km/h"], ["gw2000a_wind_gust", "Wind Gust", "wind_speed", "km/h"], ["gw2000a_max_daily_gust", "Max Daily Gust", "wind_speed", "km/h"], ["gw2000a_wind_direction", "Wind Direction", "wind_direction", "°"],
      ["gw2000a_relative_pressure", "Relative Pressure", "atmospheric_pressure", "hPa"], ["gw2000a_absolute_pressure", "Absolute Pressure", "atmospheric_pressure", "hPa"],
      ["gw2000a_uv_index", "UV Index", null, "UV index"], ["gw2000a_solar_radiation", "Solar Radiation", "irradiance", "W/m²"]]],
    netatmo: ["netatmo", "Netatmo", [["netatmo_casa_esterno_temperature", "Esterno Temperatura", "temperature", "°C"], ["netatmo_casa_esterno_humidity", "Esterno Umidità", "humidity", "%"],
      ["netatmo_casa_temperature", "Casa Temperatura", "temperature", "°C", null, "base"], ["netatmo_casa_co2", "Casa CO2", "carbon_dioxide", "ppm", null, "base"], ["netatmo_casa_pressure", "Casa Pressione", "atmospheric_pressure", "mbar", null, "base"],
      ["netatmo_casa_pluviometro_precipitation", "Pluviometro Precipitazione", "precipitation_intensity", "mm/h", null, "rain"], ["netatmo_casa_pluviometro_precipitation_today", "Pluviometro Precipitazione oggi", "precipitation", "mm", "total_increasing", "rain"],
      ["netatmo_casa_anemometro_wind_strength", "Anemometro Forza del vento", "wind_speed", "km/h", null, "wind"], ["netatmo_casa_anemometro_gust_strength", "Anemometro Forza della raffica", "wind_speed", "km/h", null, "wind"],
      ["netatmo_casa_anemometro_wind_angle", "Anemometro Direzione del vento", "wind_direction", "°", null, "wind"]]],
    davis: ["weatherlink", "WeatherLink", [["weatherlink_outside_temperature", "Outside Temperature", "temperature", "°C"], ["weatherlink_outside_humidity", "Outside Humidity", "humidity", "%"],
      ["weatherlink_inside_temperature", "Inside Temperature", "temperature", "°C"], ["weatherlink_rain_today", "Rain today", "precipitation", "mm", "total_increasing"], ["weatherlink_rain_rate", "Rain rate", "precipitation_intensity", "mm/h"],
      ["weatherlink_wind_speed", "Wind speed", "wind_speed", "km/h"], ["weatherlink_wind_gust", "Wind gust", "wind_speed", "km/h"], ["weatherlink_wind_direction", "Wind direction", "wind_direction", "°"],
      ["weatherlink_barometer", "Barometer", "atmospheric_pressure", "hPa"], ["weatherlink_dewpoint", "Dewpoint", "temperature", "°C"], ["weatherlink_uv_index", "UV index", null, "UV index"]]],
    tempest: ["weatherflow", "Tempest", [["st_00123456_air_temperature", "ST-00123456 Air temperature", "temperature", "°C"], ["st_00123456_relative_humidity", "ST-00123456 Relative humidity", "humidity", "%"],
      ["st_00123456_feels_like", "ST-00123456 Feels like", "temperature", "°C"], ["st_00123456_dew_point", "ST-00123456 Dew point", "temperature", "°C"],
      ["st_00123456_rain_amount", "ST-00123456 Rain amount", "precipitation", "mm", "total_increasing"], ["st_00123456_rain_rate", "ST-00123456 Rain rate", "precipitation_intensity", "mm/h"],
      ["st_00123456_wind_speed_average", "ST-00123456 Wind speed average", "wind_speed", "km/h"], ["st_00123456_wind_gust", "ST-00123456 Wind gust", "wind_speed", "km/h"], ["st_00123456_wind_direction_average", "ST-00123456 Wind direction average", "wind_direction", "°"],
      ["st_00123456_sea_level_pressure", "ST-00123456 Sea level pressure", "atmospheric_pressure", "hPa"], ["st_00123456_uv_index", "ST-00123456 UV index", null, "UV index"],
      ["st_00123456_illuminance", "ST-00123456 Illuminance", "illuminance", "lx"], ["st_00123456_irradiance", "ST-00123456 Irradiance", "irradiance", "W/m²"]]],
    ambient: ["ambient_station", "WS-2902", [["ws_2902_temp", "WS-2902 Temp", "temperature", "°C"], ["ws_2902_humidity", "WS-2902 Humidity", "humidity", "%"], ["ws_2902_inside_temp", "WS-2902 Inside Temp", "temperature", "°C"],
      ["ws_2902_feels_like", "WS-2902 Feels Like", "temperature", "°C"], ["ws_2902_dew_point", "WS-2902 Dew Point", "temperature", "°C"],
      ["ws_2902_daily_rain", "WS-2902 Daily Rain", "precipitation", "mm", "total_increasing"], ["ws_2902_monthly_rain", "WS-2902 Monthly Rain", "precipitation", "mm", "total_increasing"], ["ws_2902_hourly_rain_rate", "WS-2902 Hourly Rain Rate", "precipitation_intensity", "mm/h"],
      ["ws_2902_wind_speed", "WS-2902 Wind Speed", "wind_speed", "km/h"], ["ws_2902_wind_gust", "WS-2902 Wind Gust", "wind_speed", "km/h"], ["ws_2902_max_daily_gust", "WS-2902 Max Daily Gust", "wind_speed", "km/h"],
      ["ws_2902_wind_dir", "WS-2902 Wind Dir", "wind_direction", "°"], ["ws_2902_rel_pressure", "WS-2902 Rel Pressure", "atmospheric_pressure", "hPa"], ["ws_2902_uv_index", "WS-2902 UV Index", null, "UV index"], ["ws_2902_solar_rad", "WS-2902 Solar Rad", "irradiance", "W/m²"]]],
    fineoffset: ["fineoffset", "WH65", [["wh65_temperature", "WH65 Temperature", "temperature", "°C"], ["wh65_humidity", "WH65 Humidity", "humidity", "%"], ["wh65_rain_total", "WH65 Rain total", "precipitation", "mm", "total_increasing"],
      ["wh65_wind_average", "WH65 Wind average", "wind_speed", "km/h"], ["wh65_wind_gust", "WH65 Wind gust", "wind_speed", "km/h"], ["wh65_wind_direction", "WH65 Wind direction", "wind_direction", "°"], ["wh65_uv", "WH65 UV", null, "UV index"], ["wh65_light", "WH65 Light", "illuminance", "lx"]]],
    sparsi: ["zha", "", [["termometro_giardino_temperature", "Termometro giardino Temperatura", "temperature", "°C", null, "t", "esterno"], ["termometro_giardino_humidity", "Termometro giardino Umidità", "humidity", "%", null, "t", "esterno"],
      ["pluviometro_zigbee_precipitation", "Pluviometro Precipitazione", "precipitation", "mm", "total_increasing", "p", "esterno"]]],
  };
  const SZ = STAZIONI[STAZ_TIPO] || STAZIONI.ecowitt, STAZ_IDS = {};
  /* il tempo finto della stazione: temperatura con il giorno e la notte, vento, pressione in calo nelle ultime ore, piogge (ieri pomeriggio, 4 giorni fa e da stamattina) */
  const SM = { now: Date.now() };
  const tFuori = ms => { const d = new Date(ms), h = d.getHours() + d.getMinutes() / 60, k = Math.floor(ms / 864e5); return 11.2 + 5.2 * Math.sin((h - 9.5) / 24 * 2 * Math.PI) + 1.6 * Math.sin(k * 1.3) + .4 * Math.sin(ms / 2.1e6); };
  const ggFa = ms => Math.floor((new Date(SM.now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5 + .5);
  const piogInt = ms => { const g = ggFa(ms), h = new Date(ms).getHours() + new Date(ms).getMinutes() / 60; return g === 0 && h >= 6 ? 1.4 + .6 * Math.sin(h) : g === 1 && h >= 15 && h < 19 ? 2.2 : g === 4 && h >= 2 && h < 6 ? 3.1 : 0; };
  const pioggiaOggi = ms => { const d0 = new Date(ms).setHours(0, 0, 0, 0); let s = 0; for (let x = d0; x < ms; x += 6e5) s += piogInt(x) / 6; return +s.toFixed(1); };
  const ventoF = ms => 8 + 7 * Math.abs(Math.sin(ms / 5.4e6)) + 2 * rumore(Math.floor(ms / 6e5));
  const pressF = ms => 1009.2 + Math.min(14, Math.max(0, (SM.now - ms) / 3600e3)) * .85 + .6 * Math.sin(ms / 4e7);
  const umidF = ms => Math.max(35, Math.min(99, 96 - (tFuori(ms) - 6) * 3.2 + (piogInt(ms) ? 8 : 0)));
  const rugiada = (T, U) => { const a = 17.62, b = 243.12, g = Math.log(U / 100) + a * T / (b + T); return b * g / (a - g); };
  /** valore di un sensore della stazione in un momento: per device_class e nome */
  const valStaz = (dc, n, ms) => { const T = tFuori(ms);
    if (dc === "temperature") return /indoor|inside|^casa|base/i.test(n) ? 21.4 : /feels|percep/i.test(n) ? T - ventoF(ms) * .08 : /dew|rugiada/i.test(n) ? rugiada(T, umidF(ms)) : T;
    if (dc === "humidity") return umidF(ms);
    if (dc === "precipitation") return /week|settim/i.test(n) ? 11.8 + pioggiaOggi(ms) : /month|mens/i.test(n) ? 46.2 + pioggiaOggi(ms) : /year|annual/i.test(n) ? 612.4 + pioggiaOggi(ms) : /total/i.test(n) ? 1534.8 + pioggiaOggi(ms) : pioggiaOggi(ms);
    if (dc === "precipitation_intensity") return piogInt(ms);
    if (dc === "wind_speed") return /max/i.test(n) ? 41.8 : /gust|raffic/i.test(n) ? ventoF(ms) * 1.9 : ventoF(ms);
    if (dc === "wind_direction") return 300 + 25 * Math.sin(ms / 7e6);
    if (dc === "atmospheric_pressure") return /absol/i.test(n) ? pressF(ms) - 12 : pressF(ms);
    if (dc === "irradiance") return Math.max(0, Math.sin((new Date(ms).getHours() - 7) / 10 * Math.PI)) * 180;
    if (dc === "illuminance") return Math.max(0, Math.sin((new Date(ms).getHours() - 7) / 10 * Math.PI)) * 21000;
    if (dc === "carbon_dioxide") return 640;
    return Math.max(0, Math.sin((new Date(ms).getHours() - 7) / 10 * Math.PI)) * 2.2; };
  /* la stazione di sempre della casa di esempio (sensor.stazione_meteo_*): stessi valori e lo stesso storico finto */
  if (!CASA_STAZ) for (const id of Object.keys(ENT)) if (id.startsWith("sensor.stazione_meteo_")) { const a = ENT[id].a, v = valStaz(a.device_class, a.friendly_name, SM.now);
    ENT[id].s = String(+v.toFixed(a.device_class === "wind_direction" ? 0 : 1)); if (a.device_class === "precipitation") a.state_class = "total_increasing"; else if (!a.state_class) a.state_class = "measurement";
    STAZ_IDS[id] = { dc: a.device_class, n: a.friendly_name, mod: "", area: "esterno" }; }
  if (CASA_STAZ) {
    for (const id of Object.keys(ENT)) if (id.startsWith("sensor.stazione_meteo_")) delete ENT[id];
    for (const [k, n, dc, u, sc, mod, area] of SZ[2]) {
      const id = "sensor." + k, v = valStaz(dc, n, SM.now);
      ENT[id] = st(String(+v.toFixed(dc === "wind_direction" || dc === "illuminance" || dc === "irradiance" || dc === "carbon_dioxide" ? 0 : 1)), { friendly_name: n, ...(dc ? { device_class: dc } : {}), unit_of_measurement: u, state_class: sc || "measurement" }, 120);
      STAZ_IDS[id] = { dc, n, mod: mod || "", area: area || null };
    }
  }
  /* persone (0.8.2, issue #4): con LS mockPersone tre persone in più, senza utente (user_id), con i casi difficili per posizione e batteria:
     Giulia fuori, il telefono ha il GPS solo nell'attributo «gps» e due sensori «battery» (la salute al 96% viene PRIMA del livello vero, 41%);
     Luca fuori con un solo tracker del router (niente GPS); Sara a casa per il Wi-Fi mentre il GPS, più recente, la dà a circa 12 km */
  if (localStorage.getItem("mockPersone")) Object.assign(ENT, {
    "person.giulia": st("not_home", { friendly_name: "Giulia", device_trackers: ["device_tracker.wifi_giulia", "device_tracker.galaxy_di_giulia"] }, 2*H),
    "device_tracker.wifi_giulia": st("not_home", { source_type: "router", friendly_name: "Wi-Fi Giulia" }, 2*H),
    "device_tracker.galaxy_di_giulia": st("not_home", { source_type: "gps", gps: [41.93, 12.41], gps_accuracy: 20, friendly_name: "Galaxy di Giulia" }, 300),
    "sensor.galaxy_di_giulia_batteria_salute": st("96", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Galaxy di Giulia Salute batteria" }),
    "sensor.galaxy_di_giulia_battery_health": st("Good", { friendly_name: "Galaxy di Giulia Battery Health" }),
    "sensor.galaxy_di_giulia_battery_temperature": st("31", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Galaxy di Giulia Battery Temperature" }),
    "sensor.galaxy_di_giulia_livello_batteria": st("41", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Galaxy di Giulia Livello batteria" }, 3*H),
    "sensor.galaxy_di_giulia_battery_state": st("discharging", { friendly_name: "Galaxy di Giulia Battery State" }),
    "person.luca": st("not_home", { friendly_name: "Luca", device_trackers: ["device_tracker.telefono_luca_wifi"] }, 4*H),
    "device_tracker.telefono_luca_wifi": st("not_home", { source_type: "router", ip: "192.168.178.66", friendly_name: "Telefono di Luca (Wi-Fi)" }, 4*H),
    "person.sara": st("home", { friendly_name: "Sara", device_trackers: ["device_tracker.router_sara", "device_tracker.pixel_di_sara"] }, 3*H),
    "device_tracker.router_sara": st("home", { source_type: "router", friendly_name: "Router Sara" }, 3*H),
    "device_tracker.pixel_di_sara": st("not_home", { source_type: "gps", latitude: 41.99, longitude: 12.43, gps_accuracy: 15, friendly_name: "Pixel di Sara" }, 240),
    "sensor.pixel_di_sara_battery_level": st("77", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Pixel di Sara Battery Level" }),
    /* 0.8.8.2 (#24): Paolo ha reinstallato l'app sull'iPhone. Il vecchio telefono dell'app è ancora collegato a lui, viene PRIMA nell'elenco
       e la sua batteria è ferma all'80% da 4 giorni; quello vero (iphone_di_paolo_2) è al 57% di un quarto d'ora fa */
    "person.paolo": st("home", { friendly_name: "Paolo", device_trackers: ["device_tracker.iphone_di_paolo", "device_tracker.iphone_di_paolo_2"] }, 5*H),
    "device_tracker.iphone_di_paolo": st("home", { source_type: "gps", latitude: 41.89, longitude: 12.49, gps_accuracy: 30, friendly_name: "iPhone di Paolo" }, 4*24*H),
    "sensor.iphone_di_paolo_battery_level": st("80", { device_class: "battery", unit_of_measurement: "%", friendly_name: "iPhone di Paolo Battery Level" }, 4*24*H),
    "sensor.iphone_di_paolo_battery_state": st("Full", { friendly_name: "iPhone di Paolo Battery State" }, 4*24*H),
    "device_tracker.iphone_di_paolo_2": st("home", { source_type: "gps", latitude: 41.89, longitude: 12.49, gps_accuracy: 12, friendly_name: "iPhone di Paolo" }, 900),
    "sensor.iphone_di_paolo_2_battery_level": st("57", { device_class: "battery", unit_of_measurement: "%", friendly_name: "iPhone di Paolo Battery Level" }, 900),
    "sensor.iphone_di_paolo_2_battery_state": st("Not Charging", { friendly_name: "iPhone di Paolo Battery State" }, 900),
  });
  /* promemoria scambiati per la raccolta (0.8.2, #5): mockPromemoria = nome del calendario locale dei promemoria (es. "Raccolta promemoria"; "1" = «Promemoria»);
     mockRaccoltaMista: nel calendario della raccolta c'è anche un evento qualunque */
  { const v = localStorage.getItem("mockPromemoria"); if (v) ENT["calendar.promemoria"] = st("off", { friendly_name: v === "1" ? "Promemoria" : v, supported_features: 7 }); }
  /* ⚡ fulmini (0.8.2, #2): con la Ecowitt della casa «stazione» un WH57 (nomi dell'integrazione ecowitt) e un totale fatto a mano (sensor.fulmini_totali, come un utility meter).
     mockFulmini = "lontano" (predefinito: ultimo 12 minuti fa a 32 km, niente avviso) | "vicino" (6 minuti fa a 8 km: avviso) | "no" (niente sensore dei fulmini). */
  const FU_MODO = localStorage.getItem("mockFulmini") || "lontano", FU_IDS = {};
  if (CASA_STAZ && STAZ_TIPO === "ecowitt" && FU_MODO !== "no") {
    const [oggi, dist, minFa] = FU_MODO === "vicino" ? [14, 8, 6] : [3, 32, 12], ult = now - minFa * 60;
    ENT["sensor.gw2000a_lightning_strikes"] = st(String(oggi), { friendly_name: "Lightning strikes", unit_of_measurement: "strikes", state_class: "total_increasing" }, minFa * 60);
    ENT["sensor.gw2000a_lightning_strike_distance"] = st(String(dist), { friendly_name: "Lightning strike distance", device_class: "distance", unit_of_measurement: "km", state_class: "measurement" }, minFa * 60);
    ENT["sensor.gw2000a_last_lightning_strike"] = st(new Date(ult * 1000).toISOString(), { friendly_name: "Last lightning strike", device_class: "timestamp" }, minFa * 60);
    ENT["sensor.fulmini_totali"] = st(String(1273 + oggi), { friendly_name: "Fulmini totali", unit_of_measurement: "fulmini", state_class: "total_increasing" }, minFa * 60);
    for (const id of ["sensor.gw2000a_lightning_strikes", "sensor.gw2000a_lightning_strike_distance", "sensor.gw2000a_last_lightning_strike"]) FU_IDS[id] = "ecowitt";
    FU_IDS["sensor.fulmini_totali"] = "template";
    FU_IDS._oggi = oggi;
  }
  /* stufa a pellet e sanificazione (0.8.2, #6): una stufa non WiFi su una presa con misuratore (switch.stufa_pellet + sensor.stufa_pellet_potenza),
     il livello del pellet da un sensore Tasmota (sensor.livello_pellet, %) e una stufa WiFi già integrata (climate.stufa_taverna, «Agua IOT», con stato e pellet
     sullo stesso dispositivo). LS mockStufa = spenta | accensione | funzione (predefinito) | spegnimento: la potenza di adesso e le ultime 3 ore della cronologia
     (STUFA_W). La lavatrice e la lavastoviglie hanno cicli nella cronologia della potenza (uno ogni 31 ore e uno ogni 24 ore, più quello in corso) per contare i lavaggi della sanificazione. */
  const STUFA = ["spenta", "accensione", "funzione", "spegnimento"].includes(localStorage.getItem("mockStufa")) ? localStorage.getItem("mockStufa") : "funzione";
  const STUFA_W = { spenta: [[180, 2]], accensione: [[180, 2], [12, 58], [10, 330]], funzione: [[180, 2], [128, 60], [126, 335], [112, 104], [80, 92], [55, 118], [30, 97], [12, 101]],
    spegnimento: [[180, 2], [150, 62], [148, 330], [135, 105], [95, 98], [40, 110], [7, 44]] }[STUFA];
  /* cicli di lavatrice e lavastoviglie: un ciclo ogni 31 ore (95 min a 520 W) e uno ogni 24 ore (120 min a 1400 W), il primo è quello in corso (partito 40 minuti fa);
     punti [{ t, w }] negli ultimi 11 giorni, per la cronologia e per le statistiche ogni 5 minuti */
  const EP_MEMO = {};
  const ELETTRO_P = id => EP_MEMO[id] !== undefined && Date.now() - EP_MEMO[id].t < 60e3 ? EP_MEMO[id].v : (EP_MEMO[id] = { t: Date.now(), v: ELETTRO_P0(id) }).v;
  const ELETTRO_P0 = id => { const c = { "sensor.lavatrice_power": [31 * 3600e3, 95, 520], "sensor.lavastoviglie_power": [24 * 3600e3, 120, 1400] }[id]; if (!c) return null;
    const [ogni, durMin, w] = c, ora = Date.now(), P = [{ t: ora - 400 * 864e5, w: 2 }];
    for (let s0 = ora - 40 * 60e3; s0 > ora - 400 * 864e5; s0 -= ogni) { P.push({ t: s0, w }, { t: s0 + 20 * 60e3, w: Math.round(w * .3) }, { t: s0 + 30 * 60e3, w }); if (s0 + durMin * 60e3 < ora) P.push({ t: s0 + durMin * 60e3, w: 2 }); }
    return P.sort((x, y) => x.t - y.t); };
  /* elettrodomestici (0.8.11, #19), con l'ora di partenza fissata all'apertura (così con l'orologio che avanza nelle prove la storia non si sposta):
     - asciugatrice su una presa Shelly (dispositivo dev_presa_asciug) con il contatore in Wh, state_class «total» e last_reset, che non nomina l'asciugatrice,
       più il contatore «di ieri» (da scartare): un ciclo di 1 h 52 min ogni giorno, l'ultimo partito 24 ore fa;
     - LS mockAntipiega = minuti dalla fine dell'ultimo lavaggio (negativo: finisce tra quei minuti): la lavatrice è solo su presa (niente stato del produttore),
       a riposo segna 0,3 W e dopo ogni lavaggio fa i giri antipiega (40 secondi a 30–80 W ogni 2–5 minuti, per un'ora); un lavaggio al giorno negli ultimi 10. */
  const T_AP = Date.now(), MIN_AP = 60e3, ANTIPIEGA = localStorage.getItem("mockAntipiega") != null && !isNaN(+localStorage.getItem("mockAntipiega")) ? +localStorage.getItem("mockAntipiega") : null;
  const casuale = k => { const x = Math.sin(k * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
  const PUNTI_AP = {};
  if (ANTIPIEGA != null) { const P = [{ t: T_AP - 11 * 864e5, w: 0.3 }];
    for (let g = 0; g < 10; g++) { const fine = T_AP - ANTIPIEGA * MIN_AP - g * 26 * 3600e3, ini = fine - 112 * MIN_AP;
      P.push({ t: ini, w: 2050 });   // scalda l'acqua
      for (let x = ini + 20 * MIN_AP; x < fine - 8 * MIN_AP; x += MIN_AP) P.push({ t: x, w: 230 }, { t: x + 40e3, w: 4 });   // giri con le pause
      P.push({ t: fine - 8 * MIN_AP, w: 450 }, { t: fine, w: 0.3 });   // centrifuga, poi riposo
      for (let x = fine + 150e3, k = 0; x < fine + 60 * MIN_AP; x += (2 + 3 * casuale(k + g * 31)) * MIN_AP, k++) P.push({ t: x, w: 30 + Math.round(50 * casuale(k * 7 + g)) }, { t: x + 40e3, w: 0.3 }); }
    PUNTI_AP["sensor.lavatrice_power"] = P.sort((x, y) => x.t - y.t); }
  { const P = [{ t: T_AP - 400 * 864e5, w: 2.6 }];
    for (let g = 1; g <= 390; g += g < 10 ? 1 : 3) { const ini = T_AP - g * 864e5; P.push({ t: ini, w: 1900 }, { t: ini + 35 * MIN_AP, w: 650 }, { t: ini + 95 * MIN_AP, w: 180 }, { t: ini + 112 * MIN_AP, w: 2.6 }); }
    PUNTI_AP["sensor.asciugatrice_power"] = P.sort((x, y) => x.t - y.t); }
  /** i punti [{ t, w }] della potenza di un elettrodomestico (cronologia e statistiche) */
  const PUNTI = id => PUNTI_AP[id] || ELETTRO_P(id);
  const valoreAp = (P, x) => { let w = P[0].w; for (const p of P) { if (p.t > x) break; w = p.w; } return w; };
  /** max, min e media pesata sul tempo della potenza tra x0 e x1, e i Wh */
  const tratto = (P, x0, x1) => { let w = valoreAp(P, x0), t0 = x0, wh = 0, hi = w, lo = w;
    for (const p of P) { if (p.t <= x0) continue; if (p.t >= x1) break; wh += w * (p.t - t0) / 3600e3; w = p.w; t0 = p.t; hi = Math.max(hi, w); lo = Math.min(lo, w); }
    wh += w * (x1 - t0) / 3600e3; return { max: hi, min: lo, mean: wh / ((x1 - x0) / 3600e3), wh }; };
  /* contatori di energia legati a una potenza finta: [sensore di potenza, Wh per unità] */
  const EN_AP = { "sensor.lavatrice_energy": ["sensor.lavatrice_power", 1000], "sensor.shelly_plug_s_lavanderia_energia": ["sensor.asciugatrice_power", 1] };
  Object.assign(ENT, {
    "sensor.shelly_plug_s_lavanderia_energia": st("48211", { device_class: "energy", state_class: "total", unit_of_measurement: "Wh", last_reset: new Date(T_AP - 300 * 864e5).toISOString(), friendly_name: "Shelly Plug S lavanderia Energia" }, 300),
    "sensor.shelly_plug_s_lavanderia_energia_ieri": st("3412", { device_class: "energy", unit_of_measurement: "Wh", friendly_name: "Shelly Plug S lavanderia Energia ieri" }, 3600),
  });
  if (ANTIPIEGA != null) {
    delete ENT["sensor.lavatrices_washer_machine_state"]; delete ENT["sensor.lavatrices_washer_completion_time"];
    const P = PUNTI_AP["sensor.lavatrice_power"], ora = () => String(valoreAp(P, Date.now()));
    ENT["sensor.lavatrice_power"] = { s: ora(), a: ENT["sensor.lavatrice_power"].a, lc: Date.now() / 1000 };
    setInterval(() => { const v = ora(), e = ENT["sensor.lavatrice_power"]; if (!e || e.s === v) return; e.s = v; e.lc = Date.now() / 1000; window.mockStati?.({ c: { "sensor.lavatrice_power": { "+": { s: v, lc: e.lc } } } }); }, 5000);
  }
  /* 0.8.15, LS mockLavGiro: la lavatrice Samsung passa da una fase all'altra ogni 4 secondi (pesatura → lavaggio → risciacquo → centrifuga → … → finito) */
  if (localStorage.getItem("mockLavGiro")) { const F = ["weightsensing", "wash", "wash", "rinse", "spin", "rinse", "spin", "finish"]; let i = 0;
    setInterval(() => { i = (i + 1) % F.length; const c = {};
      for (const [id, v] of [["sensor.lavatrice_samsung_avanzamento", F[i]], ["sensor.lavatrice_samsung_avanzamento_percentuale", String(Math.round(i / (F.length - 1) * 100))]]) {
        const e = ENT[id]; if (!e) continue; e.s = v; e.lc = Date.now() / 1000; c[id] = { "+": { s: v, lc: e.lc } }; }
      window.mockStati?.({ c }); }, 4000); }
  Object.assign(ENT, {
    "switch.stufa_pellet": st("on", { friendly_name: "Stufa pellet" }, 3 * H),
    "sensor.stufa_pellet_potenza": st(String(STUFA_W[STUFA_W.length - 1][1]), { device_class: "power", state_class: "measurement", unit_of_measurement: "W", friendly_name: "Stufa pellet potenza" }, STUFA_W[STUFA_W.length - 1][0] * 60),
    "sensor.livello_pellet": st("62", { unit_of_measurement: "%", state_class: "measurement", friendly_name: "Livello pellet", icon: "mdi:storage-tank" }, 900),
    "climate.stufa_taverna": st("heat", { friendly_name: "Stufa taverna", hvac_modes: ["off", "heat"], hvac_action: "heating", current_temperature: 19.5, temperature: 21, min_temp: 7, max_temp: 30, target_temp_step: 0.5, supported_features: 385 }, 2 * H),
    "sensor.stufa_taverna_stato": st("Work", { friendly_name: "Stufa taverna stato" }, 2 * H),
    "sensor.stufa_taverna_pellet": st("4.2", { unit_of_measurement: "kg", friendly_name: "Stufa taverna pellet" }, 1200),
  });
  /* LS mockVia = espressione regolare: toglie tutte le entità finte il cui id le somiglia (es. "^sensor\\.f1_|rain_bird"), per provare «Cosa puoi aggiungere» (0.7.49) */
  { const v = localStorage.getItem("mockVia"); if (v) { const re = new RegExp(v); for (const id of Object.keys(ENT)) if (re.test(id)) delete ENT[id]; } }
  if (localStorage.getItem("mockPioggiaOre") != null && ENT["weather.forecast_casa"]) ENT["weather.forecast_casa"].s = "partlycloudy";   // sereno adesso: la pioggia arriva (0.8.8)
  /* LS mockDPC (0.8.8, #9): allerte della Protezione Civile come le dà l'integrazione DPC (sì/no senza attributi, livelli come colore) */
  if (localStorage.getItem("mockDPC")) Object.assign(ENT, {
    "binary_sensor.dpc_savigno_today_thunderstorm_risk": st("off", { friendly_name: "Savigno · Oggi Rischio temporali" }),
    "binary_sensor.dpc_savigno_tomorrow_thunderstorm_risk": st("on", { friendly_name: "Savigno · Domani Rischio temporali" }),
    "binary_sensor.dpc_savigno_tomorrow_hydraulic_risk": st("off", { friendly_name: "Savigno · Domani Rischio idraulico" }),
    "sensor.dpc_savigno_tomorrow_hydraulic_risk_level": st("orange", { friendly_name: "Savigno · Domani Livello rischio idraulico", device_class: "enum", options: ["green", "yellow", "orange", "red"] }) });
  /* LS mockEnt = { entity_id: [stato, {attributi}, secondi fa (facoltativo)] | null (la toglie) } cambia gli stati finti; "@+5h" / "@-30m" negli attributi = adesso + 5 ore / − 30 minuti */
  for (const [id, v] of Object.entries(JSON.parse(localStorage.getItem("mockEnt") || "{}"))) {
    if (!v) { delete ENT[id]; continue; }
    const at = Object.fromEntries(Object.entries(v[1] || {}).map(([k, x]) => { const m = typeof x === "string" && x.match(/^@([+-][\d.]+)([hm])$/); return [k, m ? new Date(Date.now() + +m[1] * (m[2] === "h" ? 3600e3 : 6e4)).toISOString() : x]; }));
    ENT[id] = st(v[0], { ...(ENT[id]?.a || {}), ...at }, v[2] ?? 600);   // terzo elemento facoltativo: da quanti secondi è cambiato
  }
  const day = (o, h, m=0) => { const d = new Date(); d.setDate(d.getDate()+o); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const dstr = o => { const d = new Date(); d.setDate(d.getDate()+o); return d.toISOString().slice(0,10); };
  const EV = {
    "calendar.famiglia": [{ start: day(0, 18, 30), end: day(0, 19, 30), summary: "Calcetto Mario", location: "Campo comunale" }, { start: day(1, 10), end: day(1, 11), summary: "Dentista Anna" }, { start: dstr(3), end: dstr(4), summary: "Compleanno nonna" }],
    "calendar.f1_season_calendar": [["fp1", "Practice 1", 60], ["fp2", "Practice 2", 60], ["fp3", "Practice 3", 60], ["q", "Qualifying", 60], ["r", "Race", 120]].map(([k, n, m]) =>
      ({ start: new Date(F1T[k]).toISOString(), end: new Date(F1T[k] + m * 6e4).toISOString(), summary: "Gran Premio di Valle Demo - " + n, location: "Circuito della Valle, Valle Alta, Italia", description: "Round 19 of the 2026 Formula 1 Season" })),
    "calendar.rain_bird_controller_irrigation_schedule": [{ start: day(1, 6), end: day(1, 6, 40), summary: "Programma A" }, { start: day(3, 6), end: day(3, 6, 40), summary: "Programma A" }],
    "calendar.raccolta_differenziata": [{ start: dstr(2), end: dstr(3), summary: "Plastica e Metalli" }, { start: dstr(3), end: dstr(4), summary: "Indifferenziato" },
      ...(localStorage.getItem("mockRaccoltaMista") ? [{ start: dstr(1), end: dstr(2), summary: "Carta" }, { start: day(1, 17), end: day(1, 18), summary: "Riunione di condominio" }] : [])],
    "calendar.promemoria": [{ start: day(0, 18), end: day(0, 18, 30), summary: "Ritirare il pacco in posta" }, { start: dstr(1), end: dstr(2), summary: "Restituire il trapano a Paolo" },
      { start: day(2, 9), end: day(2, 9, 30), summary: "Chiamare il dentista" }, { start: dstr(4), end: dstr(5), summary: "Compleanno di Fabio" }],
    "calendar.partite_calcio_demo": [{ start: day(-6, 15), end: day(-6, 17), summary: "Virtus Colle 1-2 Pro Valle" }, { start: day(-13, 15), end: day(-13, 17), summary: "Pro Valle 0-0 Aurora Campi" },
      { start: day(4, 18, 30), end: day(4, 20, 30), summary: "Lega Demo: Pro Valle - Union Mare", location: "Campo di Valle", description: "Diretta su DAZN" }],
  };
  /* 0.8.8.2 (#24) LS mockImmondizia: un Calendario locale «immondizia» con un ritiro quasi ogni giorno e un evento che non è un tipo conosciuto
     («Olio esausto»: così il calendario è «misto» e resta nell'Agenda), più «Compleanni» */
  if (localStorage.getItem("mockImmondizia")) {
    ENT["calendar.immondizia"] = st("off", { friendly_name: "immondizia", supported_features: 7 });
    ENT["calendar.compleanni"] = st("off", { friendly_name: "Compleanni" });
    EV["calendar.immondizia"] = [0, 1, 2, 3, 4, 5, 6].map(o => ({ start: dstr(o), end: dstr(o + 1), summary: ["Umido", "Immondizia", "Plastica", "Umido", "Carta", "Immondizia", "Vetro"][o] })).concat([{ start: dstr(1), end: dstr(2), summary: "Olio esausto" }]);
    EV["calendar.compleanni"] = [{ start: dstr(1), end: dstr(2), summary: "Compleanno di Lucia" }];
  }
  /* 0.8.14 (#24) LS mockSoloImmondizia (con mockImmondizia): l'unico calendario dove si può scrivere è «immondizia» (come Fabrizio) */
  if (localStorage.getItem("mockSoloImmondizia")) for (const id of Object.keys(ENT)) if (id.startsWith("calendar.") && id !== "calendar.immondizia" && ENT[id].a?.supported_features) delete ENT[id];
  /* ♻️ raccolta creata dalla plancia (0.8.7). mockRaccolta = "nessuna" (niente calendario della raccolta: la procedura parte da zero),
     "vuoto" (il calendario «Raccolta Differenziata» c'è ma è vuoto; niente sensori), "pacchetto" (niente calendario, ma un pacchetto con un testo per giorno,
     input_text.rifiuto_lunedi … _domenica, come quello di Giovanni). Con mockNoFlow anche il Calendario locale non si crea da qui (passi a mano). */
  const RACC = localStorage.getItem("mockRaccolta") || "";
  if (RACC === "nessuna" || RACC === "pacchetto") for (const id of ["calendar.raccolta_differenziata", "sensor.raccolta_differenziata", "sensor.raccolta_differenziata_2"]) { delete ENT[id]; delete EV[id]; }
  if (RACC === "vuoto") { EV["calendar.raccolta_differenziata"] = []; delete ENT["sensor.raccolta_differenziata"]; delete ENT["sensor.raccolta_differenziata_2"]; }
  if (RACC === "pacchetto") [["lunedi", "Umido"], ["martedi", "Plastica e Metalli"], ["mercoledi", "Nessun ritiro"], ["giovedi", "Carta"], ["venerdi", "Umido"], ["sabato", "Indifferenziato"], ["domenica", "Nessun ritiro"]]
    .forEach(([g, v]) => { ENT["input_text.rifiuto_" + g] = st(v, { friendly_name: "Rifiuto " + g, max: 100, min: 0, mode: "text" }, 40 * 86400); });
  /* motore dei calendari finto: eventi semplici ed eventi che si ripetono (RRULE settimanale con INTERVAL, BYDAY, BYMONTH, UNTIL),
     eccezioni con recurrence_id (AAAAMMGG), «da qui in poi» (THISANDFUTURE) come il Calendario locale di Home Assistant (libreria ical) */
  let CAL_N = 0;
  const giornoISO = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const dGiorno = x => { const v = String(x); return v.length <= 10 ? new Date(v + "T00:00:00") : new Date(v); };
  for (const L of Object.values(EV)) for (const e of L) e.uid = e.uid || "ev" + (++CAL_N);
  const regolaDi = r => Object.fromEntries(String(r).split(";").map(x => x.split("=")));
  const BYD = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
  /** le occorrenze di un calendario tra da e a: [{ start, end, summary, description, location, uid, recurrence_id, rrule }] */
  function occorrenze(id, da, a) {
    const out = [];
    for (const e of EV[id] || []) {
      if (!e.rrule) { if (dGiorno(e.start) < a && dGiorno(e.end) > da) out.push({ ...e, recurrence_id: null }); continue; }
      const R = regolaDi(e.rrule), s0 = dGiorno(e.start), giornata = String(e.start).length <= 10, dur = dGiorno(e.end) - s0;
      const lun0 = new Date(s0); lun0.setDate(lun0.getDate() - (lun0.getDay() + 6) % 7);
      const by = (R.BYDAY || BYD[(s0.getDay() + 6) % 7]).split(","), mesi = R.BYMONTH ? R.BYMONTH.split(",").map(Number) : null, iv = +(R.INTERVAL || 1);
      const fino = R.UNTIL ? new Date(R.UNTIL.slice(0, 4) + "-" + R.UNTIL.slice(4, 6) + "-" + R.UNTIL.slice(6, 8) + "T23:59:59") : null;
      for (let d = new Date(Math.max(s0, da - 864e5)); d < a; d.setDate(d.getDate() + 1)) {
        const g = new Date(d); g.setHours(s0.getHours(), s0.getMinutes(), 0, 0);
        if (g < s0 || (fino && g > fino)) continue;
        const sett = Math.round((g - lun0) / (7 * 864e5) - ((g.getDay() + 6) % 7) / 7);
        if (!by.includes(BYD[(g.getDay() + 6) % 7]) || sett % iv || (mesi && !mesi.includes(g.getMonth() + 1))) continue;
        const rid = giornoISO(g).replace(/-/g, "");
        if ((e.ex || []).includes(rid) || e.mod?.[rid]) continue;
        if (g < a && new Date(+g + dur) > da) out.push({ ...e, ex: undefined, mod: undefined, start: giornata ? giornoISO(g) : g.toISOString(), end: giornata ? giornoISO(new Date(+g + dur)) : new Date(+g + dur).toISOString(), recurrence_id: rid });
      }
      for (const [rid, m] of Object.entries(e.mod || {})) if (dGiorno(m.start) < a && dGiorno(m.end) > da) out.push({ ...e, ex: undefined, mod: undefined, ...m, recurrence_id: rid });
    }
    return out.sort((x, y) => dGiorno(x.start) - dGiorno(y.start));
  }
  /** comandi WebSocket calendar/event/* (forma verificata su Home Assistant 2026.11: event = { dtstart, dtend, summary, description?, location?, rrule? }) */
  function calendarioWS(m) {
    console.log("CAL", JSON.stringify(m));
    if (!ENT[m.entity_id]) throw { code: "not_found", message: "Entity not found" };
    if (!((ENT[m.entity_id].a.supported_features || 0) & 1)) throw { code: "not_supported", message: "Calendar does not support event creation" };
    const L = EV[m.entity_id] = EV[m.entity_id] || [], ev = m.event || {};
    const conv = x => ({ start: x.dtstart, end: x.dtend, summary: x.summary, ...(x.description ? { description: x.description } : {}), ...(x.location ? { location: x.location } : {}) });
    if (ev.rrule && !/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)\b/.test(ev.rrule) && !/;FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)\b/.test(ev.rrule)) throw { code: "invalid_format", message: "Invalid rrule" };
    if (m.type === "calendar/event/create") { L.push({ ...conv(ev), uid: "nd" + (++CAL_N) + "-" + Date.now().toString(36), ...(ev.rrule ? { rrule: ev.rrule } : {}) }); return null; }
    const i = L.findIndex(x => x.uid === m.uid); if (i < 0) throw { code: "failed", message: "Unable to find event" };
    const e = L[i];
    if (m.type === "calendar/event/delete") {
      if (!m.recurrence_id || !e.rrule) { L.splice(i, 1); return null; }
      if (m.recurrence_range === "THISANDFUTURE") {
        const g = new Date(m.recurrence_id.slice(0, 4) + "-" + m.recurrence_id.slice(4, 6) + "-" + m.recurrence_id.slice(6, 8) + "T00:00:00");
        if (g <= dGiorno(e.start)) L.splice(i, 1);   // dalla prima volta: sparisce tutto (come ical)
        else { const p = new Date(g); p.setDate(p.getDate() - 1); e.rrule = e.rrule.replace(/;UNTIL=\d+/, "").replace(/^FREQ=(\w+)/, `FREQ=$1;UNTIL=${giornoISO(p).replace(/-/g, "")}`); }
        return null;
      }
      e.ex = [...(e.ex || []), m.recurrence_id]; if (e.mod) delete e.mod[m.recurrence_id]; return null;
    }
    if (m.type === "calendar/event/update") {
      if (m.recurrence_id && e.rrule) e.mod = { ...(e.mod || {}), [m.recurrence_id]: conv(ev) };
      else L[i] = { ...e, ...conv(ev), ...(ev.rrule ? { rrule: ev.rrule } : {}) };
      return null;
    }
  }
  /** REST /api/calendars/<id>?start=…&end=… (con uid, recurrence_id e rrule, come Home Assistant) */
  function calendarioREST(url) {
    const u = new URL(url, "http://x"), id = decodeURIComponent(u.pathname.split("/").pop());
    if (!ENT[id]) return new Response(JSON.stringify({ message: "Entity not found" }), { status: 400 });
    /* mockVuote (0.8.32): calendari e lista della spesa senza niente, per provare «Nascondi le schede vuote» */
    const L = localStorage.getItem("mockVuote") ? [] : occorrenze(id, new Date(u.searchParams.get("start")), new Date(u.searchParams.get("end")));
    const dt = x => String(x).length <= 10 ? { date: x } : { dateTime: x };
    return new Response(JSON.stringify(L.map(e => ({ start: dt(e.start), end: dt(e.end), summary: e.summary, description: e.description || null, location: e.location || null, uid: e.uid, recurrence_id: e.recurrence_id, rrule: e.rrule || null }))), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  let LAYOUT = JSON.parse(localStorage.getItem("mockLayout") || (CASA_CNT ? '{"configured":true,"mode":"auto"}' : '{"configured":true,"mode":"auto","energy":{"pv":["sensor.inverter_pv1_power","sensor.inverter_pv2_power","sensor.inverter_pv3_power"]}}'));
  /* 👔 lavoro (0.8.27, #41): con mockLavoro in LS Mario (orario fisso, l'utente di prova) e Anna (a turni) hanno il lavoro acceso e due settimane
     di entrate e uscite finte: un giorno senza presenza (da segnare), uno con lo straordinario, una correzione a mano e le ferie più avanti.
     mockLavoro = "spento": persone senza scelte (si vede «Attiva»). Comandi: lavoro_get (solo le persone che l'utente può vedere), lavoro_cambia, lavoro_imposta. */
  const lavK = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const lavG = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
  if (localStorage.getItem("mockLavoro") && localStorage.getItem("mockLavoro") !== "spento" && !LAYOUT.lavoro) {
    const cal = {}; for (let i = -16; i <= 20; i++) { const d = lavG(i), wd = (d.getDay() + 6) % 7; cal[lavK(d)] = wd >= 5 ? "r" : ["m", "p", "n"][Math.floor((i + 16) / 7) % 2]; }
    LAYOUT.lavoro = { "person.mario": { on: true, zone: ["zone.lavoro"], minIn: 5, minOut: 5, turno: "fisso", fisso: { da: "08:30", a: "17:30", pausa: 60 }, giorni: [0, 1, 2, 3, 4], ore: null, stMin: 15, dal: lavK(lavG(-15)) },
      "person.anna": { on: true, zone: ["zone.lavoro"], minIn: 5, minOut: 10, turno: "turni", turni: [{ id: "m", nome: "Mattina", da: "06:00", a: "14:00", pausa: 30 }, { id: "p", nome: "Pomeriggio", da: "14:00", a: "22:00", pausa: 30 }, { id: "n", nome: "Notte", da: "22:00", a: "06:00", pausa: 30 }],
        cal, giorni: [0, 1, 2, 3, 4], ore: null, stMin: 15, dal: lavK(lavG(-15)) } };
  }
  function lavoroDemo() {
    const P = { "person.mario": { ev: [], ass: {} }, "person.anna": { ev: [], ass: {} } }, q = (d, h, m) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime() / 1000);
    let n = 0; const ev = (pid, e, x, extra) => P[pid].ev.push({ id: "f" + (n++), q: x, e, ...(extra || {}) });
    for (let i = -14; i <= -1; i++) {
      const d = lavG(i), wd = (d.getDay() + 6) % 7; if (wd >= 5) continue;
      if (i === -3 || (i === -2 && wd === 0)) continue;   // giorno senza presenza: da segnare
      const lungo = i === -1 || (i === -2 && wd !== 0);   // ieri (o l'altroieri): straordinario
      ev("person.mario", "in", q(d, 8, 20 + (i * 7 % 9 + 9) % 9));
      if (i === -6) { ev("person.mario", "out", q(d, 12, 31)); ev("person.mario", "in", q(d, 14, 2), { m: 1, n: "GPS spento in mensa" }); }
      ev("person.mario", "out", lungo ? q(d, 19, 10) : q(d, 17, 33 + (i * 5 % 7 + 7) % 7));
      const tu = LAYOUT.lavoro?.["person.anna"]?.cal?.[lavK(d)] || "m";
      if (tu === "m") { ev("person.anna", "in", q(d, 5, 52)); ev("person.anna", "out", q(d, 14, 8)); }
      else if (tu === "p") { ev("person.anna", "in", q(d, 13, 55)); ev("person.anna", "out", q(d, 22, 4)); }
    }
    ev("person.mario", "in", Math.round((Date.now() - 3.2 * 3600e3) / 1000));
    P["person.anna"].ass[lavK(lavG(-3))] = { k: "malattia" };
    for (const i of [12, 13, 14]) P["person.mario"].ass[lavK(lavG(i))] = { k: "ferie", n: "Montagna" };
    return { p: P };
  }
  function mockLavoro(m) {
    const io = localStorage.getItem("mockNoAdmin") ? { id: "u2", admin: false } : { id: localStorage.getItem("mockNoPerson") ? "u9" : "u1", admin: true };
    const puo = pid => io.admin || ENT[pid]?.a?.user_id === io.id;
    const C = JSON.parse(localStorage.getItem("mockCasa") || "{}");
    if (!C.lavoro) C.lavoro = { rev: 1, dati: localStorage.getItem("mockLavoro") && localStorage.getItem("mockLavoro") !== "spento" ? lavoroDemo() : { p: {} } };
    const salva = () => { C.lavoro.rev++; localStorage.setItem("mockCasa", JSON.stringify(C)); setTimeout(() => window.mockCasaEv?.({ sezione: "lavoro", rev: C.lavoro.rev }), 30); };
    if (m.type.endsWith("lavoro_get")) { localStorage.setItem("mockCasa", JSON.stringify(C)); /* mockLavoroGiro: Mario è uscito col mezzo durante il turno (🚑 in giro, l'uscita si conta alle 17:00) */
      const giro = localStorage.getItem("mockLavoroGiro") && puo("person.mario") ? { "person.mario": Math.round(new Date().setHours(17, 0, 0, 0) / 1000) } : {};
      return { rev: C.lavoro.rev, persone: Object.fromEntries(Object.entries(C.lavoro.dati.p || {}).filter(([pid]) => puo(pid))), attese: Object.fromEntries(Object.keys(giro).map(k => [k, "out"])), giro }; }
    if (!puo(m.persona)) throw { code: "unauthorized", message: "solo la persona o un amministratore" };
    if (m.type.endsWith("lavoro_imposta")) { LAYOUT.lavoro = { ...(LAYOUT.lavoro || {}) }; if (m.scelte) LAYOUT.lavoro[m.persona] = m.scelte; else delete LAYOUT.lavoro[m.persona];
      localStorage.setItem("mockLayout", JSON.stringify(LAYOUT)); console.log("LAVORO imposta", JSON.stringify(m)); return { lavoro: LAYOUT.lavoro }; }
    const p = C.lavoro.dati.p[m.persona] = C.lavoro.dati.p[m.persona] || { ev: [], ass: {} }; p.ass = p.ass || {};
    if (m.op === "aggiungi") p.ev.push({ id: "m" + Date.now().toString(36), q: m.q, e: m.e, m: 1, ...(m.n ? { n: m.n } : {}) });
    else if (m.op === "sposta") p.ev = p.ev.map(x => x.id === m.ev ? { ...x, m: 1, ...(m.q != null ? { q: m.q } : {}) } : x);
    else if (m.op === "togli") p.ev = p.ev.filter(x => x.id !== m.ev);
    else if (m.op === "assenza") { const a = new Date(m.dal + "T12:00"), b = new Date((m.al || m.dal) + "T12:00");
      for (let d = a; d <= b; d.setDate(d.getDate() + 1)) { const k = lavK(d); if (m.k) p.ass[k] = { k: m.k, ...(m.n ? { n: m.n } : {}) }; else delete p.ass[k]; } }
    p.ev.sort((x, y) => x.q - y.q); console.log("LAVORO", JSON.stringify(m)); salva();
    return { rev: C.lavoro.rev, persona: p };
  }
  /* aria (0.7.43): [valore di prima, da quanti minuti c'è quello di adesso] */
  const ARIA_STORIA = { "sensor.aria_corridoio_co2": [880, 45], "sensor.aria_cucina_pm25": [7, 20], "sensor.aria_cucina_pm10": [14, 20], "sensor.aria_cucina_no2": [12, 25],
    "sensor.aria_lavanderia_umidita": [58, 190], "sensor.aria_soggiorno_co2": [700, 35], "sensor.radon_lavanderia": [170, 600] };
  /* acqua (0.7.44): prima della portata di adesso l'acqua era ferma */
  if (ENT["sensor.portata_acqua"] && ACQUA_M[0] > 0) ARIA_STORIA["sensor.portata_acqua"] = [0, ACQUA_M[1]];
  /* Alexa (0.7.60): modello di ogni Echo nel registro dei dispositivi, come lo scrive Alexa Media Player */
  const ALEXA = { "media_player.echo_cucina": "Echo Dot", "media_player.echo_show_soggiorno": "Echo Show 5", "media_player.echo_show_8_cucina": "Echo Show 8", "media_player.echo_pop_corridoio": "Echo Pop",
    "media_player.echo_studio_soggiorno": "Echo Studio", "media_player.ovunque": "Speaker Group", "media_player.fire_tv_stick_di_mario": "Fire TV Stick", "media_player.echo_auto_di_mario": "Echo Auto",
    "media_player.this_device": "Alexa Mobile Voice iOS", "media_player.mario_s_ultimate_alexa": "Ultimate Alexa" };
  function sanSensore(d) { return { friendly_name: "'Nduja · sanificazione", icon: "mdi:washing-machine-alert", nomi: (d?.dovute || []).slice(0, 10) }; }
  { let dd = {}; try { dd = JSON.parse(localStorage.getItem("mockCasa") || "{}").distacco?.dati || {}; } catch {} ENT["sensor.nduja_distacco_carichi"] = st(String((dd.staccati || []).length), distaccoSensore(dd), 3600); }
  /* programmi dell'irrigazione (0.8.4): sensor.nduja_irrigazione come lo fa irrigazione.py (mockNoServIrr: Home Assistant non ancora riavviato),
     un sensore di pioggia sì/no (mockPiove = "1": piove) e il pluviometro della stazione (sensor.stazione_meteo_pioggia_giornaliera, cambialo con mockEnt) */
  /* 📦 pacchi (0.8.32): mockPacchi = sensori finti di Mail and Packages (Amazon 1, DHL 1, UPS 0) */
  if (localStorage.getItem("mockPacchi")) { ENT["sensor.mail_amazon_packages"] = st("1", { friendly_name: "Mail Amazon Packages", unit_of_measurement: "package(s)" }, 3600);
    ENT["sensor.mail_dhl_delivering"] = st("1", { friendly_name: "Mail DHL Delivering", unit_of_measurement: "package(s)" }, 3600);
    ENT["sensor.mail_ups_delivering"] = st("0", { friendly_name: "Mail UPS Delivering", unit_of_measurement: "package(s)" }, 3600);
    ENT["sensor.mail_packages_in_transit"] = st("2", { friendly_name: "Mail Packages In Transit", unit_of_measurement: "package(s)" }, 3600); }
  /* 🔊 sanificazione (0.8.32): il sensore che legge elettro.dovute (come sensor.py) */
  { let de = {}; try { de = JSON.parse(localStorage.getItem("mockCasa") || "{}").elettro?.dati || {}; } catch {} ENT["sensor.nduja_sanificazione"] = st(String((de.dovute || []).length), sanSensore(de), 600); }
  if (!localStorage.getItem("mockNoServIrr")) { let di = {}; try { di = JSON.parse(localStorage.getItem("mockCasa") || "{}").irrigazione?.dati || {}; } catch {} ENT["sensor.nduja_irrigazione"] = st(...irrSensore(di), 600); }
  ENT["binary_sensor.sensore_pioggia"] = st(localStorage.getItem("mockPiove") ? "on" : "off", { device_class: "moisture", friendly_name: "Sensore pioggia" }, 3 * H);
  /* entità «tecniche» (0.8.6, #14): mockBrowserMod = 6 browser registrati in browser_mod (sensori, lettore, schermo come luce, pila del tablet),
     un tablet a muro con Fully Kiosk (lettore, telecamera, schermo, salvaschermo, pulsanti) e il telefono di Mario con tanti sensori dell'app */
  const BMOD = {}, FKIO = {};
  if (localStorage.getItem("mockBrowserMod")) {
    ["3f9a1c2e_7b4d10aa", "browser_mod_8c21e5f0", "tablet_cucina", "c0ffee12_aa55bb66", "d41d8cd9_8f00b204", "ipad_di_anna"].forEach((b, i) => {
      const N = "Browser " + b.replace(/_/g, "-"), add = (id, s, n, x = {}) => { ENT[id] = st(s, { friendly_name: (N + " " + n).trim(), ...x }, 300 + i * 60); BMOD[id] = "dev_bm_" + i; };
      add("sensor." + b + "_browser_path", "/nduja-dashboard", "Browser path"); add("sensor." + b + "_browser_visibility", i % 2 ? "hidden" : "visible", "Browser visibility");
      add("sensor." + b + "_browser_user", "Mario", "Browser user"); add("sensor." + b + "_browser_width", String(390 + i * 200), "Browser width", { unit_of_measurement: "px" });
      add("sensor." + b + "_browser_height", "844", "Browser height", { unit_of_measurement: "px" }); add("binary_sensor." + b + "_browser_dark_mode", "on", "Browser dark mode");
      add("binary_sensor." + b + "_browser_fully_kiosk", "off", "Browser FullyKiosk"); add("sensor." + b + "_browser_battery", String(30 + i * 12), "Browser battery", { device_class: "battery", unit_of_measurement: "%" });
      add("binary_sensor." + b + "_browser_charging", i % 3 ? "off" : "on", "Browser charging", { device_class: "battery_charging" });
      add("light." + b + "_screen", "on", "Screen", { brightness: 255, supported_color_modes: ["brightness"], color_mode: "brightness" });
      add("media_player." + b, i === 2 ? "playing" : "idle", "", { supported_features: 152463, ...(i === 2 ? { media_title: "Suono di prova" } : {}) });
      add("binary_sensor." + b + "_browser_motion", "off", "Browser motion", { device_class: "motion" });
    });
    const F = (id, s, a, ec) => { ENT[id] = st(s, a, 900); FKIO[id] = ec ?? null; };
    F("media_player.tablet_ingresso", "idle", { friendly_name: "Tablet ingresso", supported_features: 152461 }); F("camera.tablet_ingresso", "idle", { friendly_name: "Tablet ingresso" });
    F("switch.tablet_ingresso_screen", "on", { friendly_name: "Tablet ingresso Screen" }); F("switch.tablet_ingresso_screensaver", "off", { friendly_name: "Tablet ingresso Screensaver" });
    F("switch.tablet_ingresso_kiosk_lock", "off", { friendly_name: "Tablet ingresso Kiosk lock" }, 2); F("switch.tablet_ingresso_maintenance_mode", "off", { friendly_name: "Tablet ingresso Maintenance mode" }, 2);
    F("switch.tablet_ingresso_motion_detection", "off", { friendly_name: "Tablet ingresso Motion detection" }, 2);
    F("number.tablet_ingresso_screen_brightness", "200", { friendly_name: "Tablet ingresso Screen brightness" }, 2); F("button.tablet_ingresso_restart_browser", "unknown", { friendly_name: "Tablet ingresso Restart browser" }, 2);
    F("sensor.tablet_ingresso_battery", "88", { friendly_name: "Tablet ingresso Battery", device_class: "battery", unit_of_measurement: "%" }); F("binary_sensor.tablet_ingresso_plugged_in", "on", { friendly_name: "Tablet ingresso Plugged in", device_class: "plug" }, 1);
    F("sensor.tablet_ingresso_current_page", "http://ha.local:8123/nduja-dashboard", { friendly_name: "Tablet ingresso Current page" }, 1); F("sensor.tablet_ingresso_free_memory", "1.2", { friendly_name: "Tablet ingresso Free memory", unit_of_measurement: "GB" }, 1);
    F("sensor.tablet_ingresso_foreground_app", "de.ozerov.fully", { friendly_name: "Tablet ingresso Foreground app" }, 1);
    F("notify.tablet_ingresso_overlay_message", "unknown", { friendly_name: "Tablet ingresso Overlay message" });
    /* il telefono di Mario con i sensori dell'app (mobile_app): passi, Wi-Fi, stato della pila, prossima sveglia… */
    [["steps", "4210", { unit_of_measurement: "steps" }], ["wifi_connection", "Casa", {}], ["battery_state", "Not Charging", {}], ["storage", "61", { unit_of_measurement: "%" }],
     ["activity", "Stationary", {}], ["next_alarm", "unknown", { device_class: "timestamp" }], ["ssid", "Casa", {}], ["connection_type", "Wi-Fi", {}], ["audio_output", "Built-in Speaker", {}],
     ["last_update_trigger", "Background Fetch", {}], ["sim_1", "Operatore", {}], ["geocoded_location", "Via di prova 1", {}], ["distance", "12", { unit_of_measurement: "m", device_class: "distance" }],
     ["pressure", "1012", { unit_of_measurement: "hPa", device_class: "atmospheric_pressure" }]]
      .forEach(([k, s, a]) => F("sensor.iphone_di_mario_" + k, s, { friendly_name: "iPhone di Mario " + k.replace(/_/g, " "), ...a }, "tel"));
    F("binary_sensor.iphone_di_mario_focus", "off", { friendly_name: "iPhone di Mario Focus" }, "tel");
  }
  /* gruppo luci del Colpo d'occhio (0.8.9.1, #26): mockGiardino8 = "spente" | "una" | "tutte": Esterno con 8 luci (quelle di sempre più dei faretti) */
  if (localStorage.getItem("mockGiardino8")) for (let i = 1; i <= 6; i++) ENT["light.giardino_faretto_" + i] = st("off", { friendly_name: "Faretto giardino " + i, supported_color_modes: ["brightness"] });
  /* badge delle stanze (0.8.6, #10): mockBadge = presenza da sensori diversi (mmWave «occupancy» in cucina, FP2 senza tipo in soggiorno, stato «presence» di un radar
     Zigbee2MQTT in lavanderia), umidità senza device_class in cucina (solo «%») e umidità dal termostato nel corridoio (current_humidity, senza sensore) */
  if (localStorage.getItem("mockBadge")) {
    delete ENT["sensor.aria_cucina_umidita"]; delete ENT["sensor.aria_corridoio_umidita"];
    ENT["sensor.igrometro_cucina"] = st("58", { friendly_name: "Igrometro cucina", unit_of_measurement: "%", state_class: "measurement" });
    if (ENT["climate.termostato_corridoio"]) ENT["climate.termostato_corridoio"].a = { ...ENT["climate.termostato_corridoio"].a, current_humidity: 47 };
    ENT["binary_sensor.radar_cucina_occupancy"] = st("on", { friendly_name: "Radar cucina Occupancy", device_class: "occupancy" }, 240);
    ENT["binary_sensor.fp2_soggiorno_presenza"] = st("on", { friendly_name: "FP2 soggiorno Presenza" }, 500);
    ENT["sensor.radar_lavanderia_presence_state"] = st("presence", { friendly_name: "Radar lavanderia Presence state", options: ["none", "presence", "move"], device_class: "enum" }, 120);
    ENT["binary_sensor.movimento_lavanderia"] = st("off", { friendly_name: "Movimento lavanderia", device_class: "motion" }, 3600);
  }
  /* 📬 posta (0.8.38, #36): mockPosta = un sensore di presenza inventato nella cassetta; "arrivata" = la posta c'è già (da 25 minuti, il sensore è scattato 2 volte) */
  if (localStorage.getItem("mockPosta")) ENT["binary_sensor.cassetta_posta_occupancy"] = st("off", { friendly_name: "Cassetta della posta", device_class: "occupancy" }, 1500);
  /* 🔌 wallbox (0.8.11, #20), dati inventati: una Easee in garage che carica la Model 3 e una go-e al posto auto con un'auto collegata in pausa
     (ricarica forzata «non caricare»). I comandi (abilita, pausa e riprendi, corrente, modalità, forza) cambiano davvero lo stato finto (mockWallbox).
     mockNoWallbox: niente wallbox; mockWbGoe = "libera" | "carica": la go-e senza auto o in carica */
  if (!localStorage.getItem("mockNoWallbox")) {
    const goe = localStorage.getItem("mockWbGoe") || "pausa", goeA = goe !== "libera", goeC = goe === "carica";
    Object.assign(ENT, {
      "sensor.easee_garage_status": st("charging", { device_class: "enum", options: ["disconnected", "awaiting_start", "charging", "completed", "error", "ready_to_charge"], friendly_name: "Easee Garage Status" }, 72 * 60),
      "sensor.easee_garage_power": st("6.9", { device_class: "power", unit_of_measurement: "kW", state_class: "measurement", friendly_name: "Easee Garage Power" }, 30),
      "sensor.easee_garage_current": st("10.0", { device_class: "current", unit_of_measurement: "A", state_class: "measurement", friendly_name: "Easee Garage Current" }, 30),
      "sensor.easee_garage_session_energy": st("8.31", { device_class: "energy", unit_of_measurement: "kWh", state_class: "total", friendly_name: "Easee Garage Session energy" }, 30),
      "sensor.easee_garage_lifetime_energy": st("2431.7", { device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing", friendly_name: "Easee Garage Lifetime energy" }, 30),
      "binary_sensor.easee_garage_online": st("on", { device_class: "connectivity", friendly_name: "Easee Garage Online" }, 9 * H),
      "switch.easee_garage_is_enabled": st("on", { friendly_name: "Easee Garage Charger enabled" }, 20 * H),
      "switch.easee_garage_smart_charging": st("off", { friendly_name: "Easee Garage Smart charging" }, 20 * H),
      "button.easee_garage_pause_charging": st("unknown", { friendly_name: "Easee Garage Pause charging" }),
      "button.easee_garage_resume_charging": st("unknown", { friendly_name: "Easee Garage Resume charging" }),
      "number.easee_garage_dynamic_charger_limit": st("10", { unit_of_measurement: "A", device_class: "current", min: 6, max: 16, step: 1, mode: "slider", friendly_name: "Easee Garage Dynamic charger limit" }, 20 * H),
      "sensor.goe_posto_auto_car_value": st(goeC ? "charging" : goeA ? "wait_car" : "idle", { device_class: "enum", options: ["idle", "charging", "wait_car", "complete", "error"], friendly_name: "go-e Posto auto Car state" }, 25 * 60),
      "sensor.goe_posto_auto_nrg_11": st(goeC ? "3680" : "0", { device_class: "power", unit_of_measurement: "W", state_class: "measurement", friendly_name: "go-e Posto auto Charging power" }, 25 * 60),
      "sensor.goe_posto_auto_nrg_4": st(goeC ? "16" : "0", { device_class: "current", unit_of_measurement: "A", state_class: "measurement", friendly_name: "go-e Posto auto Current L1" }, 25 * 60),
      "sensor.goe_posto_auto_wh": st(goeA ? "3140" : "0", { device_class: "energy", unit_of_measurement: "Wh", state_class: "total", friendly_name: "go-e Posto auto Energy since car connected" }, 25 * 60),
      "sensor.goe_posto_auto_eto": st("1873420", { device_class: "energy", unit_of_measurement: "Wh", state_class: "total_increasing", friendly_name: "go-e Posto auto Total energy" }, 25 * 60),
      "select.goe_posto_auto_lmo": st(goeC ? "default" : "eco", { options: ["default", "eco", "daylight_trip"], friendly_name: "go-e Posto auto Logic mode" }, 3 * H),
      "select.goe_posto_auto_frc": st(goeA && !goeC ? "dont_charge" : "neutral", { options: ["neutral", "dont_charge", "charge"], friendly_name: "go-e Posto auto Force state" }, 25 * 60),
      "number.goe_posto_auto_amp": st("16", { unit_of_measurement: "A", device_class: "current", min: 6, max: 16, step: 1, friendly_name: "go-e Posto auto Requested current" }, 3 * H),
      "switch.goe_posto_auto_cable_lock": st("on", { friendly_name: "go-e Posto auto Cable lock" }, 3 * H),
    });
  }
  /* ⛽ Fuel Prices Italy (0.8.13): due voci dell'integrazione, «Prezzi carburante (5 km)» (posizione di casa) e «Lavoro» (rinominata dall'utente,
     centro della ricerca altrove). Distributori inventati come i dati del MIMIT: gestore e indirizzo in maiuscolo, «gestore (marchio)», distanze vere
     dal centro. Casa: benzina self (anche massimo) e servito, gasolio self; Lavoro: gasolio self, col minimo rinominato a mano. mockNoCarburante: niente. */
  const CB = (() => {
    if (localStorage.getItem("mockNoCarburante")) return null;
    const z = n => String(n).padStart(2, "0"), d0 = new Date(); d0.setHours(7, 58, 0, 0); if (d0 > new Date()) d0.setDate(d0.getDate() - 1);
    const mimit = d => `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}:00`;
    const hav = (a1, o1, a2, o2) => { const r = x => x * Math.PI / 180, q = Math.sin(r(a2 - a1) / 2) ** 2 + Math.cos(r(a1)) * Math.cos(r(a2)) * Math.sin(r(o2 - o1) / 2) ** 2; return Math.round(2 * 6371 * Math.asin(Math.sqrt(q)) * 100) / 100; };
    const staz = (c, L) => L.map(([gest, marchio, ind, p, dla, dlo]) => { const la = +(c[0] + dla).toFixed(6), lo = +(c[1] + dlo).toFixed(6);
      return { name: marchio && marchio !== gest ? `${gest} (${marchio})` : gest, brand: marchio, address: ind, price: p, distance_km: hav(c[0], c[1], la, lo), latitude: la, longitude: lo }; });
    const casa = [41.89, 12.49], lavoro = [41.9335, 12.5372];
    const giorni = (n, base, d) => Array.from({ length: n }, (_, i) => { const g = new Date(d0); g.setDate(g.getDate() - (n - 1 - i)); const f = 1 + d * (n - 1 - i) / n;
      return { date: `${g.getFullYear()}-${z(g.getMonth() + 1)}-${z(g.getDate())}`, min: +(base[0] * f).toFixed(3), avg: +(base[1] * f).toFixed(4), max: +(base[2] * f).toFixed(3) }; });
    const V = [
      /* [voce, carburante, modo, min, media, massimo|null, tendenza, media 7 giorni, giorni raccolti, stazioni, stazioni in zona] */
      ["casa", "gasoline", "self", 1.689, 1.7421, 1.859, -2.41, 1.7851, 7, staz(casa, [["DISTRIBUTORE ROSSI SRL", "Fiamma", "VIA DELLE ROSE 12, ROMA (RM)", 1.689, .006, .009],
        ["PETROLSUD SNC DI BIANCHI E C.", "Petrolsud", "VIALE DEI PLATANI 88, ROMA (RM)", 1.699, -.011, .004], ["AREA DI SERVIZIO LA QUERCIA", "Pompe Bianche", "VIA CASILINA VECCHIA 140, ROMA (RM)", 1.704, .014, -.012],
        ["RAPIDO CARBURANTI S.R.L.", "Rapido", "PIAZZA DEL MERCATO 3, ROMA (RM)", 1.709, -.004, -.019], ["STAZIONE VERDI GIANNI", "Autostello", "VIA DEI GERANI 41, ROMA (RM)", 1.714, .021, .026]]), 23],
      ["casa", "gasoline", "servito", 1.859, 1.9342, null, -1.1, 1.9552, 7, staz(casa, [["DISTRIBUTORE ROSSI SRL", "Fiamma", "VIA DELLE ROSE 12, ROMA (RM)", 1.859, .006, .009],
        ["STAZIONE VERDI GIANNI", "Autostello", "VIA DEI GERANI 41, ROMA (RM)", 1.879, .021, .026], ["PETROLSUD SNC DI BIANCHI E C.", "Petrolsud", "VIALE DEI PLATANI 88, ROMA (RM)", 1.889, -.011, .004]]), 17],
      ["casa", "diesel", "self", 1.612, 1.6553, null, -.6, 1.6652, 7, staz(casa, [["PETROLSUD SNC DI BIANCHI E C.", "Petrolsud", "VIALE DEI PLATANI 88, ROMA (RM)", 1.612, -.011, .004],
        ["DISTRIBUTORE ROSSI SRL", "Fiamma", "VIA DELLE ROSE 12, ROMA (RM)", 1.619, .006, .009], ["AREA DI SERVIZIO LA QUERCIA", "Pompe Bianche", "VIA CASILINA VECCHIA 140, ROMA (RM)", 1.624, .014, -.012],
        ["CARBURANTI DEL PONTE", "Fiamma", "VIA DEL PONTE NUOVO 7, ROMA (RM)", 1.631, -.026, .021], ["RAPIDO CARBURANTI S.R.L.", "Rapido", "PIAZZA DEL MERCATO 3, ROMA (RM)", 1.634, -.004, -.019]]), 22],
      ["lavoro", "diesel", "self", 1.598, 1.6402, null, 2.31, 1.6032, 4, staz(lavoro, [["SERVIZI AUTO NORD", "Rapido", "VIA DEI CANTIERI 9, ROMA (RM)", 1.598, .005, -.007],
        ["DISTRIBUTORE DEL VIALE", "Petrolsud", "VIALE ADRIATICO 210, ROMA (RM)", 1.606, -.009, .006], ["PUNTO CARBURANTI MARTINI", "Pompe Bianche", "VIA SALARIA VECCHIA 55, ROMA (RM)", 1.611, .012, .011],
        ["FIAMMA EST", "Fiamma", "VIA DEI GELSI 2, ROMA (RM)", 1.617, -.015, -.013], ["AUTOSTELLO NOMENTANO", "Autostello", "VIA NOMENTANA 600, ROMA (RM)", 1.622, .019, -.02]]), 14],
    ];
    const out = { ent: {}, reg: {}, stat: {} }, NOMEM = { self: "self_service", servito: "full_service" }, NOMI = { gasoline: "Benzina", diesel: "Gasolio" };
    for (const [vk, carb, modo, mn, av, mx, tr, a7, gg, L, n] of V) {
      const suf = vk === "lavoro" ? "_2" : "", base = `sensor.fuel_prices_italy_${carb}_${NOMEM[modo]}_`, nome = `Fuel Prices Italy ${NOMI[carb]} ${modo}`, u = "EUR/L", lu = mimit(d0);
      const comune = { stations_count: n, cheapest_station: L[0].name, cheapest_station_address: L[0].address, cheapest_station_distance_km: L[0].distance_km, last_updated: lu, radius_km: 5 };
      const E = { min: [mn, { ...comune, unit_of_measurement: u, state_class: "measurement", icon: "mdi:gas-station", friendly_name: nome + " min" }],
        avg: [av, { ...comune, unit_of_measurement: u, state_class: "measurement", icon: "mdi:gas-station", friendly_name: nome + " media" }],
        top: [mn, { stations: L, last_updated: lu, radius_km: 5, unit_of_measurement: u, icon: "mdi:format-list-numbered", friendly_name: nome + " top 5 più economiche" }],
        avg_7d: [a7, { min_7d: +(mn * .985).toFixed(3), max_7d: +(av * 1.03).toFixed(3), days_collected: gg, history: giorni(gg, [mn, av, mx || av * 1.06], -tr / 100), unit_of_measurement: u, state_class: "measurement", icon: "mdi:chart-line", friendly_name: nome + " media 7 giorni" }],
        trend_7d: [tr, { today_avg: av, avg_7d: a7, days_collected: gg, unit_of_measurement: "%", state_class: "measurement", icon: "mdi:trending-down", friendly_name: nome + " trend 7 giorni" }] };
      if (mx) E.max = [mx, { ...comune, unit_of_measurement: u, state_class: "measurement", icon: "mdi:gas-station", friendly_name: nome + " max" }];
      const EIDS = { min: "min", avg: "avg", max: "max", top: "cheapest_5", avg_7d: "7_day_average", trend_7d: "7_day_trend" };
      for (const [k, [st_, a]] of Object.entries(E)) {
        /* la voce «Lavoro»: il minimo del gasolio rinominato dall'utente (si riconosce dalla chiave di traduzione, non dal nome) */
        const id = vk === "lavoro" && k === "min" ? "sensor.gasolio_vicino_ufficio" : base + EIDS[k] + suf;
        out.ent[id] = st(String(st_), vk === "lavoro" && k === "min" ? { ...a, friendly_name: "Gasolio vicino all'ufficio" } : a, 5 * H);
        out.reg[id] = { pl: "fuel_prices_italy", di: "dev_fuel_" + vk, tk: `${carb}_${modo}_${k}` };
        if (a.state_class === "measurement" && k !== "trend_7d") out.stat[id] = { v: +st_, tr: tr / 100, min: k === "min" };
      }
    }
    return out;
  })();
  /* le correzioni di mockEnt valgono anche qui (queste entità nascono dopo): null la toglie, altrimenti stato e attributi sopra quelli finti */
  if (CB) { const ME = JSON.parse(localStorage.getItem("mockEnt") || "{}");
    for (const [id, e] of Object.entries(CB.ent)) { if (!(id in ME)) { ENT[id] = e; continue; } delete ENT[id]; if (ME[id]) ENT[id] = st(ME[id][0], { ...e.a, ...(ME[id][1] || {}) }, ME[id][2] ?? 5 * H); } }
  /* ✨ 0.8.14: LS mockSenzaFacoltative = una casa senza le integrazioni facoltative (Team Tracker e Calcio Live, F1 Sensor, Alexa Media Player,
     AstroWeather, Music Assistant, IA, allerte meteo): per provare «Cosa puoi aggiungere», le righe nelle pagine e l'avviso nella Home.
     Il carburante si toglie con mockNoCarburante, il backup fuori casa con mockBackup = "core". */
  /* LS mockRobotXiaomi = modello (es. "dreame.vacuum.p2009", "roborock.vacuum.a15", "viomi.vacuum.v8"): Ambrogio collegato con l'integrazione Xiaomi, senza mappa */
  const ROBOT_MI = localStorage.getItem("mockRobotXiaomi");
  if (ROBOT_MI) { delete ENT["camera.ambrogio_map"]; delete ENT["camera.ambrogio_map_data"]; }
  if (localStorage.getItem("mockNoEcho")) for (const id of Object.keys(ALEXA)) delete ENT[id];   // 📢 annunci (0.8.23): casa senza Echo, solo Google e Sonos
  /* LS mockAggNduja: c'è l'aggiornamento di 'Nduja dalla 0.8.12 alla 0.8.14 (Novità con le integrazioni delle funzioni nuove) */
  if (localStorage.getItem("mockAggNduja")) ENT["update.nduja_dashboard_update"] = st("on", { friendly_name: "'Nduja Dashboard update", title: "'Nduja Dashboard", installed_version: "0.8.12", latest_version: "0.8.14",
    release_url: "https://github.com/gionny781/nduja-dashboard/releases/v0.8.14", supported_features: 23 });
  if (localStorage.getItem("mockSenzaFacoltative")) for (const id of Object.keys(ENT)) {
    const a = ENT[id].a || {};
    if (("team_name" in a && id.startsWith("sensor.")) || /^calendar\.partite/.test(id) || /^(sensor|binary_sensor|calendar)\.f1_/.test(id) || ALEXA[id] || /^notify\.alexa/.test(id)
      || /^(weather|sensor|binary_sensor)\.(astroweather_|osservatorio_)/.test(id) || id.startsWith("media_player.ma_") || id.startsWith("ai_task.") || /^conversation\.(?!home_assistant$)/.test(id)
      || /meteoalarm|^binary_sensor\.dpc_|^sensor\.dpc_/.test(id) || /^sensor\.calciolive/.test(id)) delete ENT[id];
  }
  /* Film e TV (0.8.16): Jellyfin finto con la sua libreria, i lettori e qBittorrent (jellyfin.js; mockNoJF lo toglie) */
  const JFF = jellyfinFinto({ ls: localStorage, IMG });
  Object.assign(ENT, JFF.ent);
  Object.assign(ENT, MLF.ent);
  /* 🖨️ stampante 3D Bambu Lab finta (0.8.33, bambu.js; mockNoBambu la toglie, mockBambu = finita | errore | pausa | ferma | due) */
  const BBF = localStorage.getItem("mockSenzaFacoltative") ? { ent: {}, reg: {}, devices: [], svc: () => false } : bambuFinto({ ls: localStorage, IMG, st });
  Object.assign(ENT, BBF.ent);
  /* Arlo con Eisenberg (0.8.21, #38; mockEisenberg = "1"): come vjt/ha-eisenberg la camera non dice di quando è la foto (solo access_token,
     motion_detection, entity_picture), lo scatto è eisenberg.snapshot o il pulsante «Snapshot»; la foto nuova arriva 3 s dopo.
     arlo_retro è disattivata (standby: lo scatto fallisce come in Eisenberg); arlo_portico ha un'integrazione sconosciuta ma il produttore è Arlo,
     solo col pulsante. mockEisNoSvc = Home Assistant senza il servizio eisenberg.snapshot (si usa il pulsante); mockEisRitardo = secondi prima della foto nuova (3) */
  /* 🔔 citofoni (0.8.22): «Citofono cancello» come l'EZVIZ HP7 (integrazione ezviz_hp7, con le sue chiavi di traduzione; nomi, rete e versioni inventati)
     e il campanello «Ring» (event ding e movimento, pila) sullo stesso dispositivo di camera.campanello. mockSuona("ezviz" | "ring") fa suonare;
     i pulsanti di apertura aprono il cancello finto per 8 s (o la serratura per 3 s). Cronologia finta di oggi e di ieri in citStoria(). mockNoCitofono = senza citofoni */
  const CIT = localStorage.getItem("mockNoCitofono") ? [] : [
    ["camera.citofono_cancello_live", "idle", { friendly_name: "Citofono cancello Live", entity_picture: IMG + "cam-ingresso.svg", access_token: "x", supported_features: 2 }, "live"],
    ["camera.citofono_cancello_istantanea", "idle", { friendly_name: "Citofono cancello Ultima istantanea", entity_picture: IMG + "cam-hd.svg", access_token: "x" }, "last_snapshot"],
    ["button.citofono_cancello_sblocca_cancello", "unknown", { friendly_name: "Citofono cancello Sblocca cancello" }, "unlock_gate"],
    ["button.citofono_cancello_sblocca_porta", "unknown", { friendly_name: "Citofono cancello Sblocca porta" }, "unlock_door"],
    ["binary_sensor.citofono_cancello_campanello_suonato", "off", { friendly_name: "Citofono cancello Campanello suonato", icon: "mdi:doorbell" }, "doorbell_ringing"],
    ["binary_sensor.citofono_cancello_rilevamento_movimento", "off", { friendly_name: "Citofono cancello Rilevamento movimento", device_class: "motion" }, "motion_trigger"],
    ["binary_sensor.citofono_cancello_allarme_rilevamento_intelligente", "off", { friendly_name: "Citofono cancello Allarme rilevamento intelligente" }, "smart_detection_alarm"],
    ["binary_sensor.citofono_cancello_cancello_aperto", "off", { friendly_name: "Citofono cancello Cancello aperto" }, "gate_open"],
    ["binary_sensor.citofono_cancello_serratura_aperta", "off", { friendly_name: "Citofono cancello Serratura aperta" }, "unlock_lock"],
    ["binary_sensor.citofono_cancello_sblocco_rfid", "off", { friendly_name: "Citofono cancello Sblocco RFID" }, "unlock_rfid"],
    ["binary_sensor.citofono_cancello_sblocco_volto", "off", { friendly_name: "Citofono cancello Sblocco volto" }, "unlock_face"],
    ["binary_sensor.citofono_cancello_sblocco_palmo", "off", { friendly_name: "Citofono cancello Sblocco palmo" }, "unlock_palm"],
    ["binary_sensor.citofono_cancello_sblocco_codice", "off", { friendly_name: "Citofono cancello Sblocco codice" }, "unlock_code"],
    ["binary_sensor.citofono_cancello_sblocco_app", "off", { friendly_name: "Citofono cancello Sblocco app" }, "unlock_app"],
    ["binary_sensor.citofono_cancello_muto", "off", { friendly_name: "Citofono cancello Muto" }, "feature_mute", "diagnostic"],
    ["binary_sensor.citofono_cancello_rilevamento_persone", "on", { friendly_name: "Citofono cancello Rilevamento persone" }, "feature_human_detection", "diagnostic"],
    ["sensor.citofono_cancello_stato", "online", { friendly_name: "Citofono cancello Stato" }, "status"],
    ["sensor.citofono_cancello_movimento", "none", { friendly_name: "Citofono cancello Movimento" }, "motion"],
    ["sensor.citofono_cancello_ultimo_allarme", "@-95m", { friendly_name: "Citofono cancello Ultimo allarme", device_class: "timestamp" }, "last_alarm_time"],
    ["sensor.citofono_cancello_tipo_allarme", "Smart Detection Alarm", { friendly_name: "Citofono cancello Tipo allarme" }, "alarm_name"],
    ["sensor.citofono_cancello_secondi_ultimo_movimento", "5640", { friendly_name: "Citofono cancello Secondi ultimo movimento", unit_of_measurement: "s", device_class: "duration" }, "seconds_last_trigger", "diagnostic"],
    ["sensor.citofono_cancello_wifi_segnale", "82", { friendly_name: "Citofono cancello WiFi segnale", unit_of_measurement: "%" }, "signal", "diagnostic"],
    ["sensor.citofono_cancello_ssid_wifi", "CasaDemo", { friendly_name: "Citofono cancello SSID WiFi" }, "ssid", "diagnostic"],
    ["sensor.citofono_cancello_ip_locale", "192.0.2.10", { friendly_name: "Citofono cancello IP locale" }, "local_ip", "diagnostic"],
    ["sensor.citofono_cancello_firmware", "V1.0.0 build 260101", { friendly_name: "Citofono cancello Firmware" }, "version"],
    ["sensor.citofono_cancello_aggiornamento_disponibile", "no", { friendly_name: "Citofono cancello Aggiornamento disponibile" }, "upgrade_available", "diagnostic"],
    ["sensor.citofono_cancello_volume_microfono", "70", { friendly_name: "Citofono cancello Volume microfono", unit_of_measurement: "%" }, "mic_volume", "diagnostic"],
    ["sensor.citofono_cancello_nome_dispositivo", "Citofono", { friendly_name: "Citofono cancello Nome dispositivo" }, "name"],
    ["switch.citofono_cancello_suono_campanello", "on", { friendly_name: "Citofono cancello Suono campanello" }, "chime_sound"],
    ["switch.citofono_cancello_non_disturbare", "off", { friendly_name: "Citofono cancello Non disturbare" }, "dnd"],
    ["switch.citofono_cancello_privacy", "off", { friendly_name: "Citofono cancello Privacy" }, "privacy"],
    ["switch.citofono_cancello_allarme_armato", "on", { friendly_name: "Citofono cancello Allarme armato" }, "defence"],
    ["switch.citofono_cancello_luce_targhetta", "on", { friendly_name: "Citofono cancello Luce targhetta" }, "label_light"],
    ["switch.citofono_cancello_allerta_movimento", "off", { friendly_name: "Citofono cancello Allerta movimento" }, "chime_pir"],
    ["number.citofono_cancello_volume_campanello", "5", { friendly_name: "Citofono cancello Volume campanello", min: 0, max: 7, step: 1, mode: "slider" }, "chime_volume"],
    ["number.citofono_cancello_suoneria_campanello", "2", { friendly_name: "Citofono cancello Suoneria campanello", min: 0, max: 15, step: 1, mode: "slider" }, "chime_ringtone"],
    ["number.citofono_cancello_suoneria_movimento", "1", { friendly_name: "Citofono cancello Suoneria movimento", min: 0, max: 15, step: 1, mode: "slider" }, "chime_pir_ringtone"],
    ["event.campanello_ding", "@-260m", { friendly_name: "Campanello Ding", device_class: "doorbell", event_types: ["ding"], event_type: "ding" }, "ding", null, "ring"],
    ["event.campanello_movimento", "@-265m", { friendly_name: "Campanello Movimento", device_class: "motion", event_types: ["motion"], event_type: "motion" }, "motion", null, "ring"],
    ["sensor.campanello_batteria", "76", { friendly_name: "Campanello Batteria", device_class: "battery", unit_of_measurement: "%" }, "battery", "diagnostic", "ring"],
    /* lo stesso «Citofono cancello» anche con l'integrazione ufficiale EZVIZ (come capita davvero): trovato solo dal modello, non deve fare doppione */
    ["camera.postazione_prova", "idle", { friendly_name: "Postazione prova", entity_picture: IMG + "cam-ingresso.svg", access_token: "x" }, null, null, "ezviz", "dev_cit_ezviz"],
    ["binary_sensor.postazione_prova_movimento", "off", { friendly_name: "Postazione prova Movimento", device_class: "motion" }, null, null, "ezviz", "dev_cit_ezviz"],
    ["image.postazione_prova_ultima_immagine", "@-30m", { friendly_name: "Postazione prova Ultima immagine motion", entity_picture: IMG + "cam-hd.svg?img=1" }, "last_motion_image", null, "ezviz", "dev_cit_ezviz"],
  ];
  const quando = v => typeof v === "string" && /^@-\d+m$/.test(v) ? new Date(Date.now() - +v.slice(2, -1) * 6e4).toISOString() : v;
  for (const [id, s, a] of CIT) ENT[id] = st(quando(s), a, 3600);
  /* cronologia finta: [inizio, fine] per i binary_sensor, ore degli eventi per event e button; solo quello che è già passato */
  const citStoria = () => {
    const m0 = new Date().setHours(0, 0, 0, 0), ora = Date.now(), at = (g, h, mi, sec = 0) => m0 - g * 864e5 + ((h * 60 + mi) * 60 + sec) * 1000;
    const sp = (x, sec) => [x, x + sec * 1000], P = "binary_sensor.citofono_cancello_";
    const M = {
      [P + "campanello_suonato"]: [sp(at(1, 17, 5), 5), sp(at(0, 8, 12), 5), sp(at(0, 13, 40), 5)],
      [P + "rilevamento_movimento"]: [[1, 16, 58], [1, 17, 4], [1, 21, 12], [0, 6, 25], [0, 7, 6], [0, 7, 54], [0, 8, 11], [0, 11, 13], [0, 11, 34], [0, 12, 2], [0, 12, 29], [0, 13, 39]].map(([g, h, mi]) => sp(at(g, h, mi), 60)),
      [P + "allarme_rilevamento_intelligente"]: [sp(at(1, 17, 4), 30), sp(at(0, 8, 11), 30), sp(at(0, 13, 39), 30)],
      [P + "cancello_aperto"]: [sp(at(0, 13, 41, 5), 190), sp(at(1, 17, 6, 10), 70)],
      [P + "serratura_aperta"]: [sp(at(0, 7, 55), 3), sp(at(0, 12, 30), 3), sp(at(1, 17, 6), 3)],
      [P + "sblocco_rfid"]: [sp(at(0, 7, 55, 1), 2)], [P + "sblocco_volto"]: [sp(at(0, 12, 30, 1), 2)], [P + "sblocco_codice"]: [sp(at(1, 17, 6, 1), 2)],
      "button.citofono_cancello_sblocca_cancello": [at(0, 13, 41)], "button.citofono_cancello_sblocca_porta": [],
      "event.campanello_ding": [at(1, 19, 20), at(0, 10, 5)], "event.campanello_movimento": [at(1, 19, 18), at(0, 9, 58), at(0, 10, 4)],
    };
    for (const k in M) M[k] = M[k].filter(x => (Array.isArray(x) ? x[0] : x) < ora);
    return M;
  };
  window.mockSuona = (quale = "ezviz") => {
    if (quale === "ring") { const id = "event.campanello_ding", e = ENT[id]; e.s = new Date().toISOString(); e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s: e.s, lc: e.lc } } } }); return; }
    const id = "binary_sensor.citofono_cancello_campanello_suonato", e = ENT[id], manda = s => { e.s = s; e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s, lc: e.lc } } } }); };
    manda("on"); setTimeout(() => manda("off"), 5000);
  };
  /* gli event.* dicono l'ora dell'ultimo evento: la stessa della cronologia finta */
  for (const id of ["event.campanello_ding", "event.campanello_movimento"]) if (ENT[id]) { const L = citStoria()[id] || []; if (L.length) ENT[id].s = new Date(L[L.length - 1]).toISOString(); }
  const EIS = localStorage.getItem("mockEisenberg") ? ["vialetto", "retro", "portico"] : [];
  for (const k of EIS) {
    ENT["camera.arlo_" + k] = st("idle", { friendly_name: "Arlo " + k[0].toUpperCase() + k.slice(1), entity_picture: IMG + "cam-arlo-vecchia.svg?token=" + k, access_token: "x" + k, motion_detection: true, supported_features: 2 }, 5 * 3600);
    ENT["button.arlo_" + k + "_snapshot"] = st("unknown", { friendly_name: "Arlo " + k[0].toUpperCase() + k.slice(1) + " Snapshot" });
  }
  if (JFF.ws && ENT["media_player.tv_soggiorno"]) ENT["media_player.tv_soggiorno"].a.source_list.push("Jellyfin");
  if (JFF.emby && ENT["media_player.tv_soggiorno"]) ENT["media_player.tv_soggiorno"].a.source_list.push("Emby");
  /* 0.8.24: 🐝 reti Zigbee finte (ZHA con 12 dispositivi, 2 che non rispondono; Zigbee2MQTT con 5, uno non disponibile),
     👣 il telefono di Anna con passi, attività, rete e indirizzo, 🤖 mocio e ultime pulizie di Ambrogio. mockNoZigbee toglie lo Zigbee. */
  const ZB = { reg: {}, devices: [], zha: [], z2m: [] };
  if (!localStorage.getItem("mockNoZigbee")) {
    const ora = Date.now(), loc = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
    const Z = (k, nome, maker, model, tipo, lqi, rssi, minFa, batt, disp = true) => {
      const di = "dev_zha_" + k; ZB.devices.push({ id: di, name: nome, manufacturer: maker, model, area_id: null, config_entries: ["zha_demo"] });
      const ents = [];
      if (batt != null) { const id = "sensor.zha_" + k + "_battery"; ENT[id] = st(disp ? String(batt) : "unavailable", { friendly_name: nome + " Batteria", device_class: "battery", unit_of_measurement: "%" }, disp ? 1800 : minFa * 60); ZB.reg[id] = { pl: "zha", di, ec: 1 }; ents.push(id); }
      if (tipo !== "Coordinator") { const id = "sensor.zha_" + k + "_lqi"; ENT[id] = st(disp ? String(lqi) : "unavailable", { friendly_name: nome + " LQI" }, disp ? 600 : minFa * 60); ZB.reg[id] = { pl: "zha", di, ec: 1, tk: "lqi" }; ents.push(id); }
      ZB.zha.push({ ieee: "00:12:4b:00:" + String(10 + ZB.zha.length).padStart(2, "0") + ":a1:b2:c3", nwk: 1000 + ZB.zha.length, manufacturer: maker, model, name: maker + " " + model, user_given_name: nome,
        device_type: tipo, lqi, rssi, last_seen: loc(ora - minFa * 60000), available: disp, power_source: batt != null ? "Battery or Unknown" : "Mains", device_reg_id: di, area_id: null,
        entities: ents.map(entity_id => ({ entity_id, name: ENT[entity_id].a.friendly_name })) });
    };
    Z("coord", "Chiavetta Zigbee", "Nabu Casa", "ZBT-1", "Coordinator", 255, 0, 0, null);
    Z("presa_tv", "Presa TV", "IKEA of Sweden", "TRETAKT", "Router", 214, -52, 1, null);
    Z("presa_lavatrice", "Presa lavatrice", "IKEA of Sweden", "TRETAKT", "Router", 168, -61, 2, null);
    Z("ripetitore_garage", "Ripetitore garage", "SONOFF", "ZBDongle-R", "Router", 96, -74, 4, null);
    Z("porta_ingresso", "Sensore porta ingresso", "Aqara", "MCCGQ11LM", "EndDevice", 152, -64, 12, 87);
    Z("finestra_bagno", "Sensore finestra bagno", "Aqara", "MCCGQ11LM", "EndDevice", 44, -86, 38, 62);
    Z("termometro_camera", "Termometro camera", "SONOFF", "SNZB-02D", "EndDevice", 132, -66, 7, 74);
    Z("movimento_corridoio", "Movimento corridoio", "Philips", "SML001", "EndDevice", 120, -68, 5, 91);
    Z("pulsante_letto", "Pulsante letto", "IKEA of Sweden", "TRADFRI shortcut button", "EndDevice", 88, -75, 54, 45);
    Z("allagamento_cantina", "Sensore allagamento cantina", "Aqara", "SJCGQ11LM", "EndDevice", 60, -80, 31 * 60, 12, false);
    Z("termometro_esterno", "Termometro esterno", "Tuya", "TS0201", "EndDevice", 30, -89, 52 * 60, 8, false);
    Z("valvola_termosifone", "Valvola termosifone studio", "Danfoss", "eTRV0100", "EndDevice", 140, -65, 18, 68);
    Z("fumo_cucina", "Sensore fumo cucina", "Heiman", "HS1SA", "EndDevice", 126, -67, 20, 79);
    Z("termometro_bagno", "Termometro bagno", "SONOFF", "SNZB-02D", "EndDevice", 162, -62, 9, 83);
    Z("movimento_giardino", "Movimento giardino", "Philips", "SML002", "EndDevice", 78, -77, 15, 58);
    Z("contatto_cassetta", "Cassetta della posta", "Aqara", "MCCGQ11LM", "EndDevice", 70, -78, 44, 66);
    /* 0.8.29: 🕸️ vicini come li dà ZHA (relazione del vicino rispetto al dispositivo che lo vede), per la mappa */
    { const ie = k => ZB.zha.find(z => z.device_reg_id === "dev_zha_" + k), V = (k, L) => { ie(k).neighbors = L.map(([n, rel, lqi]) => ({ ieee: ie(n).ieee, nwk: ie(n).nwk, relationship: rel, lqi: String(lqi), depth: 1, device_type: ie(n).device_type })); };
      V("coord", [["presa_tv", "Child", 214], ["presa_lavatrice", "Child", 168], ["porta_ingresso", "Child", 152], ["movimento_corridoio", "Child", 120], ["ripetitore_garage", "Sibling", 40]]);
      V("presa_tv", [["coord", "Parent", 220], ["presa_lavatrice", "Sibling", 150], ["ripetitore_garage", "Sibling", 70], ["termometro_camera", "Child", 132], ["pulsante_letto", "Child", 88], ["valvola_termosifone", "Child", 140], ["termometro_bagno", "Child", 162]]);
      V("presa_lavatrice", [["coord", "Parent", 170], ["presa_tv", "Sibling", 148], ["ripetitore_garage", "Sibling", 96], ["finestra_bagno", "Child", 44], ["fumo_cucina", "Child", 126]]);
      V("ripetitore_garage", [["presa_lavatrice", "Sibling", 98], ["presa_tv", "Sibling", 66], ["allagamento_cantina", "Child", 60], ["termometro_esterno", "Child", 30], ["movimento_giardino", "Child", 78], ["contatto_cassetta", "Child", 70]]);
      for (const z of ZB.zha) z.neighbors = z.neighbors || []; }
    /* Zigbee2MQTT */
    const br = "dev_z2m_bridge"; ZB.devices.push({ id: br, name: "Zigbee2MQTT Bridge", manufacturer: "Zigbee2MQTT", model: "Bridge", config_entries: ["mqtt_demo"] });
    const B = (id, s, a, ec, tk) => { ENT[id] = st(s, a, 7 * H); ZB.reg[id] = { pl: "mqtt", di: br, ec, tk }; };
    B("binary_sensor.zigbee2mqtt_bridge_connection_state", "on", { friendly_name: "Zigbee2MQTT Bridge Connection state", device_class: "connectivity" }, 1, "connection_state");
    B("sensor.zigbee2mqtt_bridge_version", "2.1.3", { friendly_name: "Zigbee2MQTT Bridge Version" }, 1, "version");
    B("switch.zigbee2mqtt_bridge_permit_join", "off", { friendly_name: "Zigbee2MQTT Bridge Permit join" }, 0, "permit_join");
    const M = (k, nome, maker, model, lqi, minFa, batt, disp = true) => {
      const di = "dev_z2m_" + k, ieee = "0x00158d00" + String(ZB.devices.length).padStart(8, "0"); ZB.devices.push({ id: di, name: nome, manufacturer: maker, model, via_device_id: br, config_entries: ["mqtt_demo"], identifiers: [["mqtt", "zigbee2mqtt_" + ieee]] });
      ZB.z2m.push({ ieee, nome, tipo: batt != null ? "EndDevice" : "Router", lqi, ko: !disp });
      const E = (id, s, a, ec, tk) => { ENT[id] = st(disp ? s : "unavailable", a, disp ? 300 : minFa * 60); ZB.reg[id] = { pl: "mqtt", di, ec, tk }; };
      E("sensor." + k + "_linkquality", String(lqi), { friendly_name: nome + " Linkquality", unit_of_measurement: "lqi" }, 1, "linkquality");
      if (minFa != null) E("sensor." + k + "_last_seen", new Date(ora - minFa * 60000).toISOString(), { friendly_name: nome + " Last seen", device_class: "timestamp" }, 1, "last_seen");
      if (batt != null) E("sensor." + k + "_battery", String(batt), { friendly_name: nome + " Battery", device_class: "battery", unit_of_measurement: "%" }, 1, "battery");
    };
    M("presa_studio", "Presa studio", "Nous", "A1Z", 176, 1, null);
    M("luce_scale", "Luce scale", "IKEA of Sweden", "LED2101G4", 204, 2, null);
    M("sensore_garage", "Sensore porta garage", "Aqara", "MCCGQ12LM", 72, 9, 64);
    M("vibrazione_lavatrice", "Vibrazione lavatrice", "Aqara", "DJT11LM", 112, 26, 81);
    M("pulsante_cucina", "Pulsante cucina", "SONOFF", "SNZB-01P", 58, 29 * 60, 22, false);
    for (const id in ZB.reg) if (!ZB.reg[id].tk) delete ZB.reg[id].tk;
  }
  /* il telefono di Anna (app di Home Assistant per iPhone): passi, attività, rete, indirizzo */
  [["steps", "6847", { unit_of_measurement: "steps" }], ["activity", "Walking", {}], ["connection_type", "Wi-Fi", {}], ["ssid", "Casa Demo", {}],
   ["geocoded_location", "Via dei Tigli 12\n00100 Roma\nItalia", {}]].forEach(([k, s, a]) => { ENT["sensor.iphone_di_anna_" + k] = st(s, { friendly_name: "iPhone di Anna " + k.replace(/_/g, " "), ...a }, 1200); });
  /* la giornata di oggi: Anna casa → fuori → Lavoro → fuori → casa; Mario casa → fuori → Lavoro (adesso). [minuti fa, stato, indirizzo] */
  const GIORNATE = {
    "person.anna": [[9 * 60 + 40, "not_home", "Viale Europa 40\n00144 Roma"], [9 * 60 + 5, "Lavoro"], [5 * 60 + 35, "not_home", "Piazza del Mercato 3\n00153 Roma"], [5 * 60, "home"]],
    "person.mario": [[3.2 * 60 + 32, "not_home", "Via Nomentana 200\n00162 Roma"], [3.2 * 60, "Lavoro"]] };
  /* 🤖 Ambrogio: mocio (umidità 1–32, lavaggio dei moci per area) e ultime pulizie con il percorso */
  ENT["number.ambrogio_wetness_level"] = st("18", { friendly_name: "Ambrogio Wetness level", min: 1, max: 32, step: 1, mode: "slider" });
  ENT["select.ambrogio_mop_pad_humidity"] = st("moist", { friendly_name: "Ambrogio Mop pad humidity", options: ["slightly_dry", "moist", "wet"] });
  ENT["select.ambrogio_self_clean_frequency"] = st("by_area", { friendly_name: "Ambrogio Self clean frequency", options: ["by_area", "by_time", "by_room"] });
  ENT["number.ambrogio_self_clean_area"] = st("15", { friendly_name: "Ambrogio Self clean area", min: 10, max: 20, step: 1, unit_of_measurement: "m²" });
  ENT["number.ambrogio_self_clean_time"] = st("unavailable", { friendly_name: "Ambrogio Self clean time", min: 10, max: 20, step: 5, unit_of_measurement: "min" });
  if (ENT["camera.ambrogio_map"]) { const md = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
    const h = {}; [[0.6, "Room Cleaning", "Completed"], [1.4, "Cleaning", "Completed"], [2.5, "Room Cleaning", "Interrupted"], [3.3, "Room Cleaning", "Completed"], [5.6, "Cleaning", "Completed"], [7.2, "Room Cleaning", "Completed"], [9.1, "Cleaning", "Completed"]]
      .forEach(([g, tipo, fine], i) => { h[`${i + 1}: ${md(Date.now() - g * 864e5)} - ${tipo} (${fine})`] = IMG + "percorso-robot.svg?i=" + (i + 1); });
    ENT["camera.ambrogio_map"].a.cleaning_history_picture = h; }
  /* 0.8.29: 🕸️ mappa del Wi-Fi. FRITZ!Box finto (come FRITZ!Box Tools: connected_to, connection_type, ssid; niente velocità) con un ripetitore
     e 15 dispositivi senza fili; UniFi finto (ap_mac, essid, radio, is_wired) con 2 access point e qualche sensore di segnale e velocità. mockNoWifiMappa li toglie. */
  const WF = { devices: [], unifi: {} };
  if (!localStorage.getItem("mockNoWifiMappa")) {
    const F = (id, nodo, tipo, ssid, extra = {}) => { if (!ENT[id]) return; Object.assign(ENT[id].a, { connected_to: nodo, connection_type: tipo, ...(ssid ? { ssid } : {}), host_name: ENT[id].a.host_name || id.split(".")[1].replace(/_/g, "-"), last_time_reachable: new Date(Date.now() - 60000).toISOString(), ...extra }); };
    let n = 70; const nuovo = (k, nome, s = "home") => { ENT["device_tracker." + k] = st(s, { source_type: "router", ip: "192.168.178." + (n++), mac: "02:00:00:00:01:" + String(n).padStart(2, "0"), friendly_name: nome }, 3 * H); return "device_tracker." + k; };
    F("device_tracker.pixel_demo", "fritz.box", "WLAN", "CasaDemo-5G"); F("device_tracker.portatile_lavoro", "fritz-repeater", "WLAN", "CasaDemo-5G");
    F("device_tracker.tablet_ospite", "fritz.box", "WLAN", "Ospiti Casa"); F("device_tracker.presa_smart_salotto", "fritz-repeater", "WLAN", "CasaDemo"); F("device_tracker.router_sara", "fritz.box", "WLAN", "CasaDemo");
    F(nuovo("fritz_repeater", "FRITZ!Repeater"), "fritz.box", "LAN", null, { host_name: "fritz-repeater" });
    for (const [k, nome, nodo, tipo, ssid] of [["stampante_wifi", "Stampante studio", "fritz.box", "WLAN", "CasaDemo"], ["nas_cavo", "NAS di casa", "fritz.box", "LAN"], ["tv_soggiorno_lan", "TV soggiorno", "fritz-repeater", "LAN"],
      ["termostato_wifi", "Termostato", "fritz-repeater", "WLAN", "CasaDemo"], ["robot_wifi", "Robot aspirapolvere", "fritz-repeater", "WLAN", "CasaDemo"], ["pc_studio_lan", "PC studio", "fritz.box", "LAN"],
      ["cassa_wifi", "Cassa cucina", "fritz.box", "WLAN", "CasaDemo-5G"], ["lavatrice_wifi", "Lavatrice", "fritz-repeater", "WLAN", "CasaDemo"], ["telecamera_cortile_wifi", "Telecamera cortile", "fritz-repeater", "WLAN", "CasaDemo"],
      ["ebook_wifi", "Lettore ebook", "fritz.box", "WLAN", "CasaDemo-5G"], ["ipad_wifi", "iPad cucina", "fritz.box", "WLAN", "CasaDemo-5G"], ["frigo_wifi", "Frigorifero", "fritz-repeater", "WLAN", "CasaDemo"],
      ["orologio_wifi", "Orologio da polso", "fritz-repeater", "WLAN", "CasaDemo"], ["chromecast_camera", "Chromecast camera", "fritz.box", "WLAN", "CasaDemo-5G"]]) F(nuovo(k, nome), nodo, tipo, ssid);
    /* UniFi: il gateway e due access point (dispositivi con il MAC), sei client */
    WF.devices.push({ id: "dev_unifi_gw", name: "Gateway UniFi", manufacturer: "Ubiquiti", model: "UCG-Demo", connections: [["mac", "02:00:00:00:aa:00"]], config_entries: ["unifi_demo"] },
      { id: "dev_unifi_ap1", name: "AP piano terra", manufacturer: "Ubiquiti", model: "U6-Demo", connections: [["mac", "02:00:00:00:aa:01"]], config_entries: ["unifi_demo"] },
      { id: "dev_unifi_ap2", name: "AP mansarda", manufacturer: "Ubiquiti", model: "U6-Demo", connections: [["mac", "02:00:00:00:aa:02"]], config_entries: ["unifi_demo"] });
    const U = (k, nome, ap, radio, extra = {}) => { const id = "device_tracker." + k; ENT[id] = st("home", { source_type: "router", ip: "10.0.20." + (n++), mac: "02:00:00:00:02:" + String(n).padStart(2, "0"), friendly_name: nome, host_name: k.replace(/_/g, "-"),
      ...(ap ? { ap_mac: ap, essid: "CasaDemo-U", radio, radio_proto: radio === "ng" ? "n" : "ax", is_wired: false } : { is_wired: true }), ...extra }, 2 * H); WF.unifi[id] = "dev_cl_" + k; WF.devices.push({ id: "dev_cl_" + k, name: nome }); };
    U("ap_piano_terra", "AP piano terra", null, null); U("ap_mansarda", "AP mansarda", null, null);
    U("telefono_unifi", "Telefono di Pino", "02:00:00:00:aa:01", "na"); U("portatile_unifi", "Portatile mansarda", "02:00:00:00:aa:02", "6e");
    U("sensore_aria_unifi", "Sensore aria", "02:00:00:00:aa:02", "ng"); U("tv_mansarda_unifi", "TV mansarda", "02:00:00:00:aa:02", "na"); U("desktop_unifi", "Desktop ufficio", null, null);
    U("campanello_unifi", "Campanello", "02:00:00:00:aa:01", "ng");
    /* segnale e velocità come sensori del dispositivo (per provare il caso generico) */
    const SN = (k, dbm, mb) => { ENT["sensor." + k + "_signal"] = st(String(dbm), { friendly_name: "Signal", device_class: "signal_strength", unit_of_measurement: "dBm" }, 600); ENT["sensor." + k + "_tx_rate"] = st(String(mb), { friendly_name: "TX rate", device_class: "data_rate", unit_of_measurement: "Mbit/s" }, 600);
      WF.unifi["sensor." + k + "_signal"] = WF.unifi["sensor." + k + "_tx_rate"] = "dev_cl_" + k; };
    SN("telefono_unifi", -58, 866); SN("portatile_unifi", -61, 1201); SN("sensore_aria_unifi", -79, 24); SN("campanello_unifi", -71, 72);
  }
  const REG = { entities: Object.keys(ENT).map(id => ({ ei: id, ai: /soggiorno|tv_sogg/.test(id) ? "soggiorno" : /echo_cucina/.test(id) ? "cucina" : /soggiorno/.test(id) ? "soggiorno" : /^(cover\.(cancello|garage|basculante|tenda_sole)|switch\.cancellett|binary_sensor\.cancellett|button\.portone|camera\.(cortile|giardino|campanello)|light\.giardino)/.test(id) ? "esterno" : /corridoio|porta|ariston/.test(id) ? "corridoio" : /cucina/.test(id) ? "cucina" : /lavatric|asciugatric|lavanderia/.test(id) ? "lavanderia" : /forno|frigo|lavastov/.test(id) ? "cucina" : null,
    hb: id === "camera.cantina" || undefined,
    pl: /^(media_player|remote)\.tv_soggiorno$/.test(id) ? "samsungtv" : /apple_tv_/.test(id) ? "apple_tv" : /google_tv_/.test(id) ? "androidtv_remote" : id === "media_player.lg_camera" ? "webostv" : id === "remote.harmony_studio" ? "harmony" :
      id.startsWith("media_player.ma_") ? "music_assistant" : id.includes("model_3") ? "tesla_fleet" : ALEXA[id] ? "alexa_media" : id.startsWith("media_player.sonos") ? "sonos" : /^media_player\.(nest|casa_tutta)/.test(id) ? "cast" : undefined,
    di: ALEXA[id] ? "dev_ax_" + id.split(".")[1] : /tv_soggiorno$/.test(id) && !/apple/.test(id) ? "dev_tv" : /apple_tv_/.test(id) ? "dev_atv" : /google_tv_/.test(id) ? "dev_gtv" : id === "media_player.lg_camera" ? "dev_lg" : id === "media_player.casa_tutta" ? "dev_cgrp" : id.includes("model_3") ? "dev_car" : id.startsWith("camera.campanello") ? "dev_bell" : id.startsWith("camera.giardino") ? "dev_reo" : id.startsWith("camera.cortile") ? "dev_cort" : id.includes("ambrogio") ? "dev_v" : id.includes("mario") ? "dev_g" : id.includes("anna") ? "dev_c" : id.includes("ariston") ? "dev_a" : null })) };
  if (CB) for (const e of REG.entities) { const r = CB.reg[e.ei]; if (r) { e.pl = r.pl; e.di = r.di; e.tk = r.tk; e.ai = null; } }
  for (const e of REG.entities) { const m = /^(camera|button)\.arlo_(vialetto|retro|portico)(_snapshot)?$/.exec(e.ei); if (m && EIS.length) { e.di = "dev_eis_" + m[2]; e.pl = m[2] === "portico" ? "arlo_nuova" : "eisenberg"; e.ai = "esterno"; } }
  for (const e of REG.entities) { const c = CIT.find(x => x[0] === e.ei); if (c) { if (c[3]) e.tk = c[3]; e.pl = c[5] || "ezviz_hp7"; e.di = c[6] || (c[5] ? "dev_bell" : "dev_citofono"); e.ai = "esterno"; if (c[4]) e.ec = c[4]; }
    if (CIT.length && /^camera\.campanello/.test(e.ei)) e.pl = "ring"; }
  for (const e of REG.entities) { const r = MLF.reg[e.ei]; if (r) { e.pl = r.pl; e.di = r.di; e.ai = null; if (r.ec != null) e.ec = r.ec; } }
  for (const e of REG.entities) { const r = BBF.reg[e.ei]; if (r) { e.pl = r.pl; e.di = r.di; e.tk = r.tk; e.ai = null; } }
  for (const e of REG.entities) { const r = ZB.reg[e.ei]; if (r) { e.pl = r.pl; e.di = r.di; e.ai = null; if (r.ec != null) e.ec = r.ec; if (r.tk) e.tk = r.tk; } }
  for (const e of REG.entities) { const r = JFF.reg[e.ei]; if (r) { e.pl = r.pl; e.di = r.di; if ("ai" in r) e.ai = r.ai; if (r.tk) e.tk = r.tk; if (r.ec != null) e.ec = r.ec; } }
  /* wallbox (0.8.11): Easee (HACS «easee») in garage, go-e (HACS «goecharger_api2») senza stanza; online e blocco del cavo sono «diagnostica» / «configurazione» */
  for (const e of REG.entities) {
    if (/^[a-z_]+\.easee_garage_/.test(e.ei)) { e.pl = "easee"; e.di = "dev_easee"; e.ai = "esterno"; if (e.ei.endsWith("_online")) e.ec = 1; }
    if (/^[a-z_]+\.goe_posto_auto_/.test(e.ei)) { e.pl = "goecharger_api2"; e.di = "dev_goe"; e.ai = null; if (e.ei.endsWith("_cable_lock")) e.ec = 0; }
  }
  /* batterie (0.7.35): dispositivi e categoria «diagnostica» (ec: 1) come in Home Assistant */
  for (const e of REG.entities) {
    if (/^(switch|sensor)\.stufetta_bagno/.test(e.ei)) e.di = "dev_stufetta"; if (/^(switch|sensor)\.scaldabagno/.test(e.ei)) e.di = "dev_scaldab"; if (/^(switch|sensor)\.forno(_power)?$/.test(e.ei)) e.di = "dev_forno";
    if (e.ei === "sensor.nduja_distacco_carichi" || e.ei === "sensor.nduja_sanificazione") e.pl = "nduja_dashboard";
    if (/^sensor\.mail_/.test(e.ei)) e.pl = "mail_and_packages";
    if (ROBOT_MI && e.ei === "vacuum.ambrogio") e.pl = "xiaomi_miio";
    if (/^(weather|sensor|binary_sensor)\.(astroweather_|osservatorio_)/.test(e.ei)) { e.pl = "astroweather"; e.di = "dev_astro"; }
    if (e.ei === "conversation.home_assistant") e.pl = "conversation"; else if (/^(ai_task|conversation)\.gemini_finto$/.test(e.ei)) e.pl = "google_generative_ai_conversation";   // riassunto (0.7.67)
    if (MIX_CAT[e.ei]) e.ec = MIX_CAT[e.ei]; if (e.ei.includes(".finto_") && localStorage.getItem("mockTanteMix")) { const m = e.ei.match(/_(\d+)$/); if (m) e.di = "dev_finto_" + (+m[1] / 6 | 0); }
    const m = e.ei.match(/^(?:sensor|binary_sensor|lock)\.(trv_soggiorno|movimento_corridoio|fumo_cucina|telecomando_ikea|serratura_ingresso|allagamento_lavanderia|valvola_bagno)/);
    if (m) e.di = "dev_b_" + m[1]; if (e.ei === "binary_sensor.finestra_soggiorno" || e.ei === "sensor.finestra_soggiorno_battery") e.di = "dev_b_finestra";
    if (/_battery(_low)?$/.test(e.ei) && !/iphone|model_3/.test(e.ei)) e.ec = 1;
  }
  /* ⚡ Energy Report finto (0.8.25, mockER): due sensori del suo dispositivo, con le translation_key vere */
  for (const e of REG.entities) { if (e.ei === "sensor.energy_report_costo_del_mese") { e.pl = "energy_report"; e.tk = "current_month_cost"; e.di = "dev_er"; } if (e.ei === "sensor.energy_report_previsione_costo") { e.pl = "energy_report"; e.tk = "forecast_cost"; e.di = "dev_er"; } }
  /* automazioni (0.7.64): stanze ed etichette, come in Home Assistant */
  for (const e of REG.entities) {
    const L = { "automation.notte_tapparelle": ["sera"], "automation.raccolta": ["promemoria"], "automation.porta_ingresso_aperta": ["sicurezza", "promemoria"], "automation.allarme_scattato": ["sicurezza"], "automation.tv_scenario": ["sera"] }[e.ei]; if (L) e.lb = L;
    const A = { "automation.luci_giardino": "esterno", "automation.corridoio_notte": "esterno", "automation.porta_ingresso_aperta": "corridoio", "automation.notte_tapparelle": "soggiorno", "automation.telecomando_soggiorno": "soggiorno", "automation.tv_scenario": "soggiorno", "automation.irrigazione_serale": "esterno" }[e.ei];
    if (A) e.ai = A; else if (e.ei.startsWith("automation.") && e.ai) e.ai = null;
    if (e.ei === "event.telecomando_ikea_azione") { e.di = "dev_b_telecomando_ikea"; e.ai = "soggiorno"; }
  }
  /* qualità dell'aria (0.7.43): dispositivi (il purificatore ha i suoi sensori) e il servizio di fuori */
  for (const e of REG.entities) {
    if (e.ei.includes("purificatore_soggiorno")) e.di = "dev_purif"; else { const m = e.ei.match(/^sensor\.aria_(soggiorno|cucina|corridoio|lavanderia)_/); if (m) e.di = "dev_aria_" + m[1]; }
    if (e.ei === "sensor.waqi_pm25") { e.pl = "waqi"; e.ai = null; }
    if (e.ei === "humidifier.deumidificatore_mobile_lavanderia") e.di = "dev_deum";
    /* 0.8.5: muffa, Taverna, stazione senza stanza, stanza doppia, Roborock con la base */
    if (e.ei === "sensor.indicatore_muffa_lavanderia") { e.pl = "mold_indicator"; e.ai = null; }
    if (e.ei.startsWith("sensor.t_h_taverna_")) { e.di = "dev_th_taverna"; e.ai = null; }
    if (e.ei.startsWith("sensor.gw2000a_")) { e.di = "dev_gw2000a"; e.ai = null; e.pl = "ecowitt"; }
    if (e.ei === "light.lampada_lettura") { e.ai = null; e.di = "dev_lampada_lettura"; }
    if (e.ei === "sensor.termometro_divano_temperatura") { e.ai = "soggiorno_2"; e.di = null; }
    if (/^[a-z_]+\.roborock_s8_dock_/.test(e.ei)) { e.di = "dev_rr_dock"; e.pl = "roborock"; e.ai = null; }
    else if (/^[a-z_]+\.roborock_s8/.test(e.ei)) { e.di = "dev_rr"; e.pl = "roborock"; e.ai = "corridoio"; }
  }
  /* rete e server (0.7.36): integrazione e dispositivo */
  const RETE = [[/^(binary_sensor|sensor|button|switch|update)\.fritz_box_7590_/, "fritz", "dev_fritz"], [/^(device_tracker|switch)\.(pixel_demo)/, "fritz", "dev_cl_pixel"], [/^device_tracker\.(portatile_lavoro|tv_cameretta|tablet_ospite|presa_smart_salotto)$/, "fritz", null],
    [/^sensor\.speedtest_/, "speedtestdotnet", "dev_speed"], [/^(sensor|button)\.nas_di_casa_/, "synology_dsm", "dev_nas"], [/^(binary_sensor|sensor|button)\.pve_/, "proxmoxve", "dev_pve"],
    [/^(binary_sensor|sensor|button)\.vm_media_/, "proxmoxve", "dev_vm"], [/^switch\.pc_studio$/, "wake_on_lan", null], [/^sensor\.system_monitor_/, "systemmonitor", "dev_sysmon"],
    [/^sensor\.stampante_ufficio/, "ipp", "dev_prn"], [/^sensor\.ups_studio_/, "nut", "dev_ups"]];
  /* meteo (0.7.41): stazione in Esterno, Meteoalarm, radar RainViewer */
  for (const e of REG.entities) { if (e.ei.includes("stazione_meteo_")) { e.ai = "esterno"; e.pl = "ecowitt"; e.di = "dev_ecowitt"; } if (e.ei === "binary_sensor.meteoalarm") e.pl = "meteoalarm"; if (/^(binary_)?sensor\.dpc_/.test(e.ei)) e.pl = "dpc"; if (e.ei === "camera.radar_pioggia") e.pl = "rainviewer"; }
  /* stazioni meteo e contatore (0.7.66): integrazione, dispositivo (Netatmo: un dispositivo per modulo) e stanza solo per i sensori sparsi */
  for (const e of REG.entities) { const z = STAZ_IDS[e.ei]; if (z) { e.pl = SZ[0]; e.di = "dev_staz_" + (z.mod || "1"); e.ai = z.area; } if (e.ei.startsWith("sensor.shelly_em_")) { e.pl = "shelly"; e.di = "dev_shelly_em"; e.ai = null; }
    /* Shelly Pro 3EM e prese con misuratore (0.8.2) */
    if (e.ei.startsWith("sensor.shelly_pro_3em_")) { e.pl = "shelly"; e.di = "dev_shp_3em"; e.ai = null; }
    { const q = /^sensor\.presa_(lavatrice|lavastoviglie|frigorifero|forno)_/.exec(e.ei); if (q && CASA_SHP) { e.pl = "shelly"; e.di = "dev_shp_" + q[1]; e.ai = q[1] === "lavatrice" ? "lavanderia" : "cucina"; } }
    { const q = /^(?:sensor|switch)\.(?:presa_(soggiorno|frigorifero|studio|lavatrice)|shellyplus1pm_(cantina))(_|$)/.exec(e.ei); if (q && CASA_PRS) { const k = q[1] || q[2]; e.pl = "shelly"; e.di = "dev_prs_" + k; e.ai = { soggiorno: "soggiorno", lavatrice: "lavanderia", frigorifero: "cucina" }[k] || null; } }
    if (FU_IDS[e.ei]) { e.pl = FU_IDS[e.ei]; e.di = FU_IDS[e.ei] === "ecowitt" ? "dev_staz_wh57" : null; e.ai = null; } }
  /* telecamera Arlo (0.8.2, #1): dispositivo, integrazione aarlo, in Esterno; rilevamento e riavvio «configurazione» (ec 0), pila «diagnostica» (ec 1) */
  for (const e of REG.entities) if (/^[a-z_]+\.arlo_cancello/.test(e.ei)) { e.di = "dev_arlo"; e.pl = "aarlo"; e.ai = "esterno"; if (/rilevamento|riavvia/.test(e.ei)) e.ec = 0; if (/battery/.test(e.ei)) e.ec = 1; }
  for (const e of REG.entities) if (e.ei === "alarm_control_panel.aarlo_base_arlo") { e.di = "dev_arlo_base"; e.pl = "aarlo"; }   // base Arlo (0.8.8)
  /* caldaia (0.7.37): integrazione, dispositivo e categoria «diagnostica» (OpenTherm Gateway) come in Home Assistant */
  for (const e of REG.entities) {
    if (/ariston|^climate\.caldaia_/.test(e.ei)) { e.di = "dev_a"; e.pl = "ariston"; if (e.ei === "climate.ariston_zona_1") e.ai = "soggiorno"; }
    if (/^[a-z_]+\.altherma_/.test(e.ei)) { e.di = "dev_pdc"; e.pl = "daikin_onecta"; e.ai = null; }
    if (/^[a-z_]+\.nimbus_/.test(e.ei)) { e.di = "dev_nimbus"; e.pl = "ariston"; e.ai = e.ei.startsWith("climate.") ? "soggiorno" : null; }
    if (/^[a-z_]+\.split_studio/.test(e.ei)) { e.di = "dev_split_studio"; e.pl = "melcloud"; e.ai = "studio"; }
    if (/^[a-z_]+\.otgw_/.test(e.ei)) { e.di = "dev_otgw"; e.pl = "opentherm_gw"; e.ai = e.ei.startsWith("climate.") ? "soggiorno" : "corridoio"; if (!/^climate\.|flame|boiler_water|return_water|ch_water_pressure|hot_water$/.test(e.ei)) e.ec = 1; }
  }
  for (const e of REG.entities) if (WF.unifi[e.ei]) { e.pl = "unifi"; e.di = WF.unifi[e.ei]; e.ai = null; if (e.ei.startsWith("sensor.")) e.ec = 1; }
  for (const e of REG.entities) if (/^device_tracker\.(fritz_repeater|stampante_wifi|nas_cavo|tv_soggiorno_lan|termostato_wifi|robot_wifi|pc_studio_lan|cassa_wifi|lavatrice_wifi|telecamera_cortile_wifi|ebook_wifi|ipad_wifi|frigo_wifi|orologio_wifi|chromecast_camera)$/.test(e.ei)) { e.pl = "fritz"; e.di = null; e.ai = null; }
  for (const e of REG.entities) { const r = RETE.find(([re]) => re.test(e.ei)); if (!r) continue; e.pl = r[1]; e.di = r[2] || (e.ei.startsWith("device_tracker.") ? "dev_cl_" + e.ei.split(".")[1] : null); e.ai = null;
    if (/^(sensor|binary_sensor|button)\./.test(e.ei) && /fritz|nas_di_casa|system_monitor|pve_|ups_studio_(status_data|input)/.test(e.ei) && !/connection$|download|upload|external_ip/.test(e.ei)) e.ec = 1; if (e.ei.startsWith("switch.pixel")) e.ec = 2; }
  /* piante (0.7.46): stanza, dispositivo e integrazione; la pila del Mi Flora è «diagnostica» */
  for (const e of REG.entities) {
    if (/^(plant|sensor)\.basilico/.test(e.ei)) { e.ai = "cucina"; if (e.ei.startsWith("plant.")) e.pl = "plant"; }
    if (/^(plant|sensor|number)\.monstera/.test(e.ei)) { e.ai = "soggiorno"; e.di = "dev_pl_monstera"; e.pl = "plant"; }
    if (e.ei.startsWith("sensor.flower_care_")) { e.ai = "esterno"; e.di = "dev_flora"; e.pl = "xiaomi_ble"; if (e.ei.endsWith("_battery")) e.ec = 1; }
  }
  /* schede oggetto (0.7.55): il cancello e il suo «tieni aperto» sono lo stesso dispositivo; la lavastoviglie (presa, potenza, pulsanti, sale) anche */
  for (const e of REG.entities) {
    if (/^(cover\.cancello|switch\.cancello_tieni_aperto)$/.test(e.ei)) { e.di = "dev_cancello"; e.ai = "esterno"; }
    if (/^(sensor|switch|button|binary_sensor)\.lavastoviglie/.test(e.ei)) { e.di = "dev_lavast"; e.ai = "cucina"; }
  }
  /* Natale (0.7.54): il Twinkly è un dispositivo in soggiorno; la presa del giardino ha l'etichetta «Natale» */
  for (const e of REG.entities) {
    if (/albero_di_natale/.test(e.ei)) { e.pl = "twinkly"; e.di = "dev_twinkly"; e.ai = "soggiorno"; }
    if (e.ei === "switch.presa_giardino") { e.ai = "esterno"; e.lb = ["festa"]; }
    if (e.ei === "light.stella_balcone") e.ai = "esterno";
  }
  /* persone (0.8.2): i telefoni di Giulia e Sara sono dispositivi dell'app (i sensori stanno sul loro dispositivo); il Wi-Fi è del router */
  for (const e of REG.entities) {
    if (/^(device_tracker|sensor)\.galaxy_di_giulia/.test(e.ei)) { e.di = "dev_tel_giulia"; e.ai = null; if (e.ei.startsWith("device_tracker.")) e.pl = "mobile_app"; }
    if (/^(device_tracker|sensor)\.pixel_di_sara/.test(e.ei)) { e.di = "dev_tel_sara"; e.ai = null; if (e.ei.startsWith("device_tracker.")) e.pl = "mobile_app"; }
    if (/^(device_tracker|sensor)\.iphone_di_paolo/.test(e.ei)) { e.di = /_2(_|$)/.test(e.ei) ? "dev_tel_paolo" : "dev_tel_paolo_vecchio"; e.ai = null; e.pl = "mobile_app"; }
    if (/^device_tracker\.(wifi_giulia|telefono_luca_wifi|router_sara)$/.test(e.ei)) { e.pl = "fritz"; e.di = null; e.ai = null; }
  }
  /* stufa a pellet (0.8.2): la presa e la sua potenza sono un dispositivo in soggiorno, il sensore del pellet è un Tasmota a parte; la stufa WiFi ha il suo dispositivo */
  for (const e of REG.entities) {
    if (/^(switch|sensor)\.stufa_pellet/.test(e.ei)) { e.di = "dev_stufa_presa"; e.ai = "soggiorno"; e.pl = "shelly"; }
    if (e.ei === "sensor.livello_pellet") { e.di = "dev_tasmota_pellet"; e.ai = "soggiorno"; e.pl = "tasmota"; }
    if (/^(climate|sensor)\.stufa_taverna/.test(e.ei)) { e.di = "dev_stufa_wifi"; e.pl = "aguaiot"; }
  }
  /* elettrodomestici (0.8.11): la presa dell'asciugatrice, con i suoi contatori di energia che non nominano l'asciugatrice */
  for (const e of REG.entities) if (/^(sensor|switch)\.(asciugatrice(_power)?|shelly_plug_s_lavanderia_.*)$/.test(e.ei)) { e.di = "dev_presa_asciug"; e.pl = "shelly"; e.ai = "lavanderia"; }
  /* 0.8.15: l'app Samsung della lavatrice (stato, fine, fase, avanzamento, programma) e la presa dello split della cucina */
  for (const e of REG.entities) { if (/^(sensor|select|switch)\.lavatrice(s_washer|_samsung)_/.test(e.ei)) { e.di = "dev_samsung_lav"; e.pl = "smartthings"; e.ai = "lavanderia"; }
    if (/^(climate\.cucina|sensor\.split_cucina_)/.test(e.ei)) { e.di = "dev_split_cucina"; e.ai = "cucina"; } }
  /* cronotermostato (0.8.10): lo Smarther e la casa Netatmo (il select dei programmi sta sul dispositivo della casa) */
  for (const e of REG.entities) { if (e.ei === "climate.smarther_cucina") { e.di = "dev_smarther"; e.pl = "netatmo"; } if (e.ei === "select.casa") { e.di = "dev_netatmo_casa"; e.pl = "netatmo"; e.ai = null; } }
  /* registro completo (data di creazione delle entità): il tablet ospite e un dispositivo disattivato sono nuovi di oggi */
  /* registro che cambia (0.8.5): aree eliminate e stanze dei dispositivi spostati; dispositivi delle prove nuove */
  const AREE_TOLTE = new Set(), DEV_AREA = {};
  const DEV_EXTRA = () => [...(CIT.length ? [{ id: "dev_citofono", name: "Citofono cancello", manufacturer: "EZVIZ", model: "HPD7", area_id: "esterno", config_entries: ["ezviz_demo"] },
    { id: "dev_bell", name: "Campanello", manufacturer: "Ring", model: "Video Doorbell Pro 2", area_id: "esterno", config_entries: ["ring_demo"] },
    { id: "dev_cit_ezviz", name: "Postazione prova", manufacturer: "EZVIZ", model: "HPD7", area_id: "esterno", config_entries: ["ezviz_demo2"] }] : []), ...(CB ? [{ id: "dev_fuel_casa", name: "Fuel Prices Italy", manufacturer: "MIMIT Open Data", entry_type: "service", config_entries: ["fpi_casa"] },
    { id: "dev_fuel_lavoro", name: "Fuel Prices Italy", manufacturer: "MIMIT Open Data", entry_type: "service", config_entries: ["fpi_lavoro"] }] : []), { id: "dev_presa_asciug", name: "Shelly Plug S lavanderia", manufacturer: "Shelly", model: "Shelly Plug S", area_id: "lavanderia" },
    { id: "dev_samsung_lav", name: "Lavatrice Samsung", manufacturer: "Samsung Electronics", model: "WW90T", area_id: "lavanderia" }, { id: "dev_split_cucina", name: "Split cucina", manufacturer: "Candy", model: "CY-12", area_id: "cucina" }, ...(localStorage.getItem("mockNoWallbox") ? [] : [{ id: "dev_easee", name: "Easee Garage", manufacturer: "Easee", model: "Easee Home", area_id: "esterno" }, { id: "dev_goe", name: "go-e Posto auto", manufacturer: "go-e", model: "go-eCharger Gemini 11 kW" }]),
    ...(localStorage.getItem("mockTaverna") ? [{ id: "dev_th_taverna", name: "T&H Taverna", manufacturer: "Demo", model: "Air monitor demo" }, { id: "dev_gw2000a", name: "GW2000A", manufacturer: "Ecowitt", model: "GW2000A" }] : []),
    ...(localStorage.getItem("mockDoppie") ? [{ id: "dev_lampada_lettura", name: "Lampada lettura", manufacturer: "Demo", model: "Bulb demo", area_id: "soggiorno_2" }] : []),
    ...(localStorage.getItem("mockRoborock") ? [{ id: "dev_rr", name: "Roborock S8", manufacturer: "Roborock", model: "S8 Pro Ultra" }, { id: "dev_rr_dock", name: "Roborock S8 Dock", manufacturer: "Roborock", model: "Empty Wash Fill Dock", via_device_id: "dev_rr" }] : [])];
  const REG_FULL = () => { const oggi = new Date(); oggi.setHours(0, 0, 0, 0); const prima = oggi.getTime() / 1000 - 40 * 86400;
    return [...REG.entities.map(e => ({ entity_id: e.ei, platform: e.pl || "demo", device_id: e.di, area_id: e.ai || null, disabled_by: null, created_at: e.ei === "device_tracker.tablet_ospite" ? Date.now() / 1000 - 40 * 60 : prima })),
      { entity_id: "device_tracker.dispositivo_02_00_00_00_00_77", platform: "fritz", disabled_by: "integration", original_name: "ESP-7A11C3", created_at: Date.now() / 1000 - 3 * 3600 }]; };
  /* liste: integrazioni */
  for (const e of REG.entities) e.pl = { "calendar.promemoria": "local_calendar", "todo.shopping_list": "shopping_list","todo.cose_da_fare": "local_todo", "todo.commissioni": "google_tasks", "todo.scadenze": "local_todo",
    "device_tracker.iphone_di_mario": "mobile_app", "device_tracker.iphone_di_anna": "mobile_app" }[e.ei] || e.pl;
  /* entità «tecniche» (0.8.6, #14): browser_mod senza stanza, un dispositivo per browser; Fully Kiosk nel corridoio; i sensori dell'app sul telefono di Mario */
  { const g = localStorage.getItem("mockGiardino8");
    if (g) { const est = REG.entities.filter(e => e.ai === "esterno" && e.ei.startsWith("light.") && !Array.isArray(ENT[e.ei].a.entity_id)).map(e => e.ei);
      est.slice(8).forEach(id => { delete ENT[id]; REG.entities = REG.entities.filter(e => e.ei !== id); });
      est.slice(0, 8).forEach((id, i) => { const on = g === "tutte" || (g === "una" && i === 0); ENT[id].s = on ? "on" : "off";
        const { brightness, color_mode, ...a } = ENT[id].a; ENT[id].a = on ? { ...a, brightness: 255, color_mode: a.supported_color_modes?.[0] || "brightness" } : a; });
      ENT["light.giardino"].s = g === "spente" ? "off" : "on"; } }
  /* mockBrowserModNoReg (0.8.9.1, #26): i lettori di browser_mod senza unique_id, quindi fuori dal registro, con l'attributo type: "browser_mod" */
  if (localStorage.getItem("mockBrowserModNoReg")) { REG.entities = REG.entities.filter(e => !(BMOD[e.ei] && e.ei.startsWith("media_player.")));
    for (const id in BMOD) if (id.startsWith("media_player.")) ENT[id].a = { ...ENT[id].a, type: "browser_mod" }; }
  for (const e of REG.entities) {
    if (BMOD[e.ei]) { e.pl = "browser_mod"; e.di = BMOD[e.ei]; e.ai = null; }
    if (e.ei in FKIO) { if (FKIO[e.ei] === "tel") { e.pl = "mobile_app"; e.di = "dev_g"; e.ai = null; } else { e.pl = "fully_kiosk"; e.di = "dev_fully"; e.ai = "corridoio"; if (FKIO[e.ei] != null) e.ec = FKIO[e.ei]; } }
  }
  /* irrigazione: stanza, integrazione e dispositivo */
  for (const e of REG.entities) {
    if (/rain_bird|prato_|orto_|siepe|terreno/.test(e.ei)) e.ai = "esterno";
    if (e.ei.includes("rain_bird")) { e.pl = "rainbird"; e.di = "dev_rb"; } else if (e.ei.includes("prato_dietro")) { e.pl = "hydrawise"; e.di = "dev_hw"; }
    else if (e.ei === "valve.orto_gocciolatore") e.pl = localStorage.getItem("mockNoZigbee") ? "tuya" : "zha";   // mockNoZigbee: niente di Zigbee in casa (0.8.25) else if (e.ei === "switch.zona_siepe") e.pl = "mqtt";
    if (/^(sensor|binary_sensor|calendar)\.f1_/.test(e.ei)) e.pl = "f1_sensor";
    if (e.ei === "sensor.real_borgo") e.pl = "teamtracker"; else if (e.ei.startsWith("sensor.calciolive_")) e.pl = "calcio_live";
  }
  /* telecamere: mockCam = "webrtc" (predefinito: diretta vera via WebRTC dentro il browser) | "webrtc_ko" (WebRTC fallisce, poi HLS)
     | "hls" (serve /mockhls/, vedi README) | "mjpeg" | "foto". mockCamLog conta gli stream aperti e chiusi. */
  const CAMM = () => localStorage.getItem("mockCam") || "webrtc";
  window.mockCamLog = { aperti: 0, chiusi: 0 };
  /* Arlo che registra (0.8.11, #1): LS mockArloMov = "5" → 5 s dopo l'apertura della diretta la telecamera passa da streaming a recording
     (un movimento) per mockArloRec secondi (predefinito 14), poi torna idle. Mentre registra la sua diretta si ferma sull'ultimo fotogramma
     e le dirette nuove non mandano immagini, come racconta laurafabry. mockArloLog conserva i passaggi. */
  const ARLO_CAM = "camera.arlo_cancello";
  window.mockArloLog = [];
  const arloStato = s => { const e = ENT[ARLO_CAM]; if (!e) return; e.s = s; e.lc = Date.now() / 1000; window.mockArloLog.push([Math.round(performance.now()), s]); console.log("ARLO", s); window.mockStati?.({ c: { [ARLO_CAM]: { "+": { s, lc: e.lc } } } }); };
  let arloMov = false;
  function arloDiretta() {
    const mov = +(localStorage.getItem("mockArloMov") || 0);
    if (ENT[ARLO_CAM]?.s === "idle") setTimeout(() => ENT[ARLO_CAM]?.s === "idle" && arloStato("streaming"), 400);
    if (!mov || arloMov) return; arloMov = true;
    setTimeout(() => arloStato("recording"), mov * 1000);
    setTimeout(() => arloStato("idle"), (mov + +(localStorage.getItem("mockArloRec") || 14)) * 1000);
  }
  function fintaCam(arlo) {
    const c = document.createElement("canvas"); c.width = 960; c.height = 540; const g = c.getContext("2d");
    const disegna = () => { const t = Date.now() / 1000;
      if (arlo && ENT[ARLO_CAM]?.s === "recording") return;   // Arlo registra: niente fotogrammi nuovi
      if (!arlo && window.mockCamFerma) return;   // window.mockCamFerma = true: le altre dirette si fermano sull'ultimo fotogramma
      const gr = g.createLinearGradient(0, 0, 960, 540); gr.addColorStop(0, "#1b2a3a"); gr.addColorStop(1, "#3a2416"); g.fillStyle = gr; g.fillRect(0, 0, 960, 540);
      g.fillStyle = "#e8eef7"; g.globalAlpha = .12; for (let i = 0; i < 6; i++) g.fillRect(((t * 60 + i * 180) % 1140) - 180, 300 + i * 30, 120, 10); g.globalAlpha = 1;
      g.beginPath(); g.arc(480 + Math.cos(t) * 260, 270 + Math.sin(t * 1.3) * 120, 34, 0, 7); g.fillStyle = "#ff6a3d"; g.fill();
      g.font = "bold 30px sans-serif"; g.fillStyle = "#fff"; g.fillText((arlo ? "ARLO  " : "CAM DEMO  ") + new Date().toLocaleTimeString("it-IT"), 30, 52); };
    disegna(); setInterval(disegna, 66);
    const st = c.captureStream(15);
    if (O.camAudio !== false) try { const ac = new AudioContext(), o = ac.createOscillator(), d = ac.createMediaStreamDestination(); o.connect(d); o.start(); d.stream.getAudioTracks().forEach(tr => st.addTrack(tr)); } catch {}
    return st;
  }
  let CAMST = null, CAMST_ARLO = null; const PCS = {};
  function offerta(cb, m) {
    if (CAMM() === "webrtc_ko") { setTimeout(() => cb({ type: "error", code: "webrtc_offer_failed", message: "go2rtc non raggiungibile (finto)" }), 300); return Promise.resolve(() => Promise.resolve()); }
    const sid = "s" + Math.random().toString(36).slice(2, 8), pc = new RTCPeerConnection(); PCS[sid] = pc; window.mockCamLog.aperti++; console.log("CAM aperto", m.entity_id);
    if (m.entity_id === ARLO_CAM) { arloDiretta(); CAMST_ARLO ||= fintaCam(true); CAMST_ARLO.getTracks().forEach(tr => pc.addTrack(tr, CAMST_ARLO)); }
    else { CAMST ||= fintaCam(); CAMST.getTracks().forEach(tr => pc.addTrack(tr, CAMST)); }
    pc.onicecandidate = e => { if (e.candidate) cb({ type: "candidate", candidate: e.candidate.toJSON() }); };
    (async () => { cb({ type: "session", session_id: sid }); await pc.setRemoteDescription({ type: "offer", sdp: m.offer }); const a = await pc.createAnswer(); await pc.setLocalDescription(a); cb({ type: "answer", answer: a.sdp }); })();
    return Promise.resolve(() => { if (PCS[sid]) { PCS[sid].close(); delete PCS[sid]; window.mockCamLog.chiusi++; console.log("CAM chiuso", m.entity_id); } return Promise.resolve(); });
  }
  function mockLuci(m) {
    const d = m.service_data || {}, ids = [].concat(m.target?.entity_id || []), ch = {};
    const hsRgb = (h, s) => { const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - s / 100 * Math.max(0, Math.min(k, 4 - k, 1)))); }; return [f(5), f(3), f(1)]; };
    const fai = (id, on) => {
      const e = ENT[id]; if (!e) return; const a = { ...e.a };
      if (on) {
        if (d.brightness_pct != null) a.brightness = Math.round(d.brightness_pct * 2.55); else if (id.startsWith("light.") && a.brightness == null && (a.supported_color_modes || ["brightness"]).some(x => x !== "onoff")) a.brightness = 255;
        if (d.color_temp_kelvin) Object.assign(a, { color_mode: "color_temp", color_temp_kelvin: d.color_temp_kelvin, hs_color: [30, 60], rgb_color: d.color_temp_kelvin < 3500 ? [255, 180, 107] : d.color_temp_kelvin < 5000 ? [255, 228, 206] : [235, 238, 255] });
        if (d.hs_color) Object.assign(a, { color_mode: "hs", hs_color: d.hs_color, rgb_color: hsRgb(d.hs_color[0], d.hs_color[1]), color_temp_kelvin: null });
        if (d.rgb_color) Object.assign(a, { color_mode: "rgb", rgb_color: d.rgb_color, hs_color: null });
        if (d.effect) a.effect = d.effect;
        if (!a.color_mode && a.supported_color_modes) a.color_mode = a.supported_color_modes[0];
      } else { a.brightness = null; a.color_mode = null; }
      e.s = on ? "on" : "off"; e.a = a; e.lc = Date.now() / 1000; ch[id] = { "+": { s: e.s, a, lc: e.lc } };
      (a.entity_id || []).forEach(x => fai(x, on));
    };
    ids.forEach(id => fai(id, m.service === "toggle" ? ENT[id]?.s !== "on" : m.service === "turn_on"));
    /* Twinkly finto: un effetto passa in «movie», un colore in «color», spento in «off» */
    const tw = ENT["select.albero_di_natale_modalita"];
    if (tw && ids.includes("light.albero_di_natale_2") && ENT["light.albero_di_natale_2"].s !== "unavailable") {
      tw.s = ENT["light.albero_di_natale_2"].s !== "on" ? "off" : d.effect ? "movie" : d.rgb_color ? "color" : tw.s === "off" ? "movie" : tw.s; ch["select.albero_di_natale_modalita"] = { "+": { s: tw.s } }; }
    setTimeout(() => window.mockStati?.({ c: ch }), 120);
  }
  /* musica (0.7.28): media di Home Assistant finti, brani generati qui (note semplici, in WAV) e copertine in tools/mock */
  function wav(note, sec) {
    const sr = 8000, n = sr * sec, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, x) => [...x].forEach((c, i) => b[o + i] = c.charCodeAt(0));
    w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true);
    for (let i = 0; i < n; i++) { const k = Math.floor(i / (sr / 2)) % note.length, f = 220 * Math.pow(2, note[k] / 12), e = 1 - (i % (sr / 2)) / (sr / 2); b[44 + i] = 128 + Math.round(40 * e * Math.sin(2 * Math.PI * f * i / sr)); }
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
  }
  const BRANI = {}; const brano = id => BRANI[id] ||= wav(id.includes("radio") ? [0, 4, 7, 12, 7, 4] : id.includes("02") ? [5, 9, 12, 9] : [0, 3, 7, 10, 7, 3], id.includes("radio") ? 600 : 24);
  const dir = (id, title, ch, x = {}) => ({ title, media_class: "directory", media_content_type: "", media_content_id: id, can_play: false, can_expand: true, thumbnail: null, children_media_class: "directory", ...x, children: ch });
  const logoFinto = (c1, c2, tx) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${c1}"/><circle cx="46" cy="18" r="12" fill="${c2}" opacity=".7"/><text x="32" y="44" font-family="sans-serif" font-size="20" font-weight="700" text-anchor="middle" fill="#fff">${tx}</text></svg>`);
  const RADIO_FINTE = () => [["9f1c0a2e-0001-4d5e-9a00-00000000a001", "Onda Uno", logoFinto("#d9480f", "#ffd43b", "O1")], ["9f1c0a2e-0002-4d5e-9a00-00000000a002", "Radio Collina", logoFinto("#2b8a3e", "#c0eb75", "RC")],
    ["9f1c0a2e-0003-4d5e-9a00-00000000a003", "Faro FM", null], ["9f1c0a2e-0004-4d5e-9a00-00000000a004", "Jazz del Porto", logoFinto("#1864ab", "#74c0fc", "JP")], ["9f1c0a2e-0005-4d5e-9a00-00000000a005", "Notturno Classica", null]]
    .map(([u, n, img]) => brn("media-source://radio_browser/" + u, n, { media_class: "music", media_content_type: "audio/mpeg", thumbnail: img }));
  const brn = (id, title, x = {}) => ({ title, media_class: "music", media_content_type: "audio/wav", media_content_id: id, can_play: true, can_expand: false, thumbnail: null, ...x });
  const MS = {
    "": dir("media-source://", "Media Sources", [
      dir("media-source://media_source/local/.", "My media", [], { media_class: "app" }), dir("media-source://radio_browser", "Radio Browser", [], { media_class: "app", children_media_class: "directory" }),
      dir("media-source://camera", "Telecamere", [], { media_class: "app", children_media_class: "video" }), dir("media-source://tts", "Text-to-speech", [], { media_class: "app", children_media_class: "app" }) ]),
    "media-source://media_source/local/.": dir("media-source://media_source/local/.", "My media", [
      dir("media-source://media_source/local/Demo A", "Demo A", [], { media_class: "album", thumbnail: IMG + "cover-a.svg" }),
      dir("media-source://media_source/local/Demo B", "Demo B - Onde", [], { media_class: "album", thumbnail: IMG + "cover-b.svg" }),
      dir("media-source://media_source/local/Foto", "Foto", [], { children_media_class: "image" }),
      dir("media-source://media_source/local/Salvaschermo", "Salvaschermo", [], { children_media_class: "image" }),
      brn("media-source://media_source/local/sigla_01.wav", "sigla_01.wav") ]),
    "media-source://media_source/local/Demo A": dir("media-source://media_source/local/Demo A", "Demo A", ["01 - Alba.wav", "02 - Mezzogiorno.wav", "03 - Sera.wav", "04 - Notte.wav"].map((n, i) => brn("media-source://media_source/local/Demo A/0" + (i + 1), n)), { media_class: "album", thumbnail: IMG + "cover-a.svg" }),
    "media-source://media_source/local/Demo B": dir("media-source://media_source/local/Demo B", "Demo B - Onde", ["Onda lunga.wav", "Onda corta.wav", "Risacca.wav"].map((n, i) => brn("media-source://media_source/local/Demo B/0" + (i + 1), n)), { media_class: "album", thumbnail: IMG + "cover-b.svg" }),
    /* salvaschermo (0.7.34): foto inventate, disegnate in SVG (una verticale, per provare la foto intera con lo sfondo sfocato) */
    "media-source://media_source/local/Salvaschermo": dir("media-source://media_source/local/Salvaschermo", "Salvaschermo", ["mare", "monti", "campi", "faro"].map(n => ({ title: n + ".svg", media_class: "image", media_content_type: "image/svg+xml",
      media_content_id: "media-source://media_source/local/Salvaschermo/foto-" + n + ".svg", can_play: true, can_expand: false, thumbnail: null })), { children_media_class: "image" }),
    "media-source://radio_browser": dir("media-source://radio_browser", "Radio Browser", [
      dir("media-source://radio_browser/popular", "Popolari", [], { media_class: "directory" }), dir("media-source://radio_browser/country/IT", "Italia", [], { media_class: "directory" }),
      brn("media-source://radio_browser/radio1", "Radio Demo Uno", { media_class: "channel", media_content_type: "audio/mpeg", thumbnail: IMG + "cover-b.svg" }),
      brn("media-source://radio_browser/radio2", "Radio Demo Due", { media_class: "channel", media_content_type: "audio/mpeg" }) ], { media_class: "app" }),
    /* 📻 radio (0.8.26): cinque stazioni inventate, con loghi disegnati qui (due senza logo, per le iniziali) */
    "media-source://radio_browser/popular": dir("media-source://radio_browser/popular", "Popolari", RADIO_FINTE(), { media_class: "directory" }),
    "media-source://radio_browser/country/IT": dir("media-source://radio_browser/country/IT", "Italia", RADIO_FINTE().slice(1, 4), { media_class: "directory" }),
  };
  /* mockNoRadioBrowser: Radio Browser non c'è (0.8.26) */
  if (localStorage.getItem("mockNoRadioBrowser")) MS[""].children = MS[""].children.filter(c => !c.media_content_id.startsWith("media-source://radio_browser"));
  /* Jellyfin finto (0.8.5.3, solo nelle prove con mockJF = indirizzo di tools/mock/jellyfin_finto.py): i brani arrivano da «…/Audio/<id>/universal», come in Home Assistant */
  const JF = (() => { try { return localStorage.getItem("mockJF") || ""; } catch { return ""; } })();
  if (JF) {
    const J = "media-source://jellyfin/", jb = (id, n, ext) => brn(J + id, n, { media_content_type: { mp3: "audio/mpeg", flac: "audio/flac", m4a: "audio/mp4" }[ext], thumbnail: IMG + "cover-a.svg" });
    MS[""].children.push(dir(J.slice(0, -1), "Jellyfin", [], { media_class: "app" }));
    MS[J.slice(0, -1)] = dir(J.slice(0, -1), "Jellyfin", [dir(J + "musica", "Musica", [], { media_class: "directory" })], { media_class: "app" });
    MS[J + "musica"] = dir(J + "musica", "Musica", [dir(J + "artista", "Trio Prova", [], { media_class: "artist", thumbnail: IMG + "cover-a.svg" })]);
    MS[J + "artista"] = dir(J + "artista", "Trio Prova", [dir(J + "album", "Strade di prova", [], { media_class: "album", thumbnail: IMG + "cover-a.svg" })], { media_class: "artist" });
    MS[J + "album"] = dir(J + "album", "Strade di prova", [jb("0a0a0a0a000000000000000000000001", "Primo passo", "mp3"), jb("0a0a0a0a000000000000000000000002", "Secondo passo", "flac"),
      jb("0a0a0a0a000000000000000000000003", "Terzo passo", "m4a")], { media_class: "album", thumbnail: IMG + "cover-a.svg" });
  }
  const jfUrl = id => `${JF}/Audio/${id}/universal?UserId=u1&DeviceId=d1&MaxStreamingBitrate=140000000&api_key=finto`;
  const SONOS = { "": dir("", "Sonos", [dir("favorites", "Preferiti", [], { media_content_type: "favorites" }), dir("library", "Libreria musicale", [], { media_content_type: "library" })]),
    "favorites": dir("favorites", "Preferiti", [brn("FV:2/1", "Radio del mattino", { media_class: "channel", media_content_type: "favorite_item_id", thumbnail: IMG + "cover-b.svg" }), brn("FV:2/2", "Playlist cena", { media_class: "playlist", media_content_type: "favorite_item_id", thumbnail: IMG + "cover-a.svg" })], { media_content_type: "favorites" }),
    "library": dir("library", "Libreria musicale", [dir("A:ALBUM/Demo", "Album demo", [], { media_class: "album", media_content_type: "album", can_play: true, thumbnail: IMG + "cover-a.svg" })], { media_content_type: "library" }),
    "A:ALBUM/Demo": dir("A:ALBUM/Demo", "Album demo", [brn("T:1", "Primo brano", { media_content_type: "track" }), brn("T:2", "Secondo brano", { media_content_type: "track" })], { media_class: "album", media_content_type: "album", can_play: true, thumbnail: IMG + "cover-a.svg" }) };
  /* Music Assistant finta (0.7.29): catalogo inventato, nessun dato vero */
  const MAC = { A: IMG + "cover-a.svg", B: IMG + "cover-b.svg" };
  const MACAT = [
    { media_type: "artist", uri: "library://artist/1", name: "Demo Trio", image: MAC.A },
    { media_type: "artist", uri: "library://artist/2", name: "Onde Corte", image: null },
    { media_type: "album", uri: "library://album/3", name: "Album demo", image: MAC.A, artists: [{ name: "Demo Trio" }] },
    { media_type: "album", uri: "library://album/4", name: "Mare d'inverno", image: MAC.B, artists: [{ name: "Onde Corte" }] },
    ...["Mattino lento", "Caffè in terrazza", "Strada di casa", "Notte di vento", "Mare piatto"].map((n, i) => ({ media_type: "track", uri: "library://track/" + (12 + i), name: n, version: i === 3 ? "dal vivo" : "", image: i % 2 ? MAC.B : MAC.A, artists: [{ name: i % 2 ? "Onde Corte" : "Demo Trio" }], album: { name: i % 2 ? "Mare d'inverno" : "Album demo" } })),
    { media_type: "playlist", uri: "library://playlist/5", name: "Domenica mattina", image: MAC.B },
    { media_type: "playlist", uri: "library://playlist/6", name: "Cena con amici", image: null },
    { media_type: "radio", uri: "library://radio/7", name: "Radio Demo FM", image: MAC.B },
    { media_type: "radio", uri: "library://radio/8", name: "Radio Notturna", image: null } ];
  const MAQ = { "media_player.ma_soggiorno": { i: 0, L: ["library://track/12", "library://track/13", "library://track/14", "library://track/15"] }, "media_player.ma_cucina": { i: -1, L: [] } };
  const maIt = uri => MACAT.find(x => x.uri === uri) || { media_type: "track", uri, name: String(uri).split("/").pop(), image: null };
  function mockMA(m) {
    const d = m.service_data || {}, ids = [].concat(m.target?.entity_id || []);
    if (m.service === "search") { const q = String(d.name || "").toLowerCase().split(/\s+/).filter(Boolean), T = [].concat(d.media_type || ["artist", "album", "track", "playlist", "radio"]), out = { artists: [], albums: [], tracks: [], playlists: [], radio: [], audiobooks: [], podcasts: [] };
      const G = { artist: "artists", album: "albums", track: "tracks", playlist: "playlists", radio: "radio" };
      for (const x of MACAT) if (T.includes(x.media_type) && q.every(w => (x.name + " " + (x.artists || []).map(a => a.name).join(" ") + " " + (x.album?.name || "")).toLowerCase().includes(w)) && out[G[x.media_type]].length < (d.limit || 5)) out[G[x.media_type]].push(x);
      return out; }
    if (m.service === "get_queue") return Object.fromEntries(ids.map(id => { const q = MAQ[id] || { i: -1, L: [] }, it = k => q.L[k] ? { queue_item_id: "q" + k, name: maIt(q.L[k]).name, duration: 180 + k * 17, media_item: maIt(q.L[k]) } : null;
      return [id, { queue_id: id, active: q.i >= 0, name: ENT[id]?.a.friendly_name, items: q.L.length, shuffle_enabled: false, repeat_mode: "off", current_index: q.i, elapsed_time: 63, current_item: it(q.i), next_item: it(q.i + 1) }]; }));
    if (m.service === "play_media") for (const id of ids) { const q = MAQ[id] = MAQ[id] || { i: -1, L: [] }, x = maIt([].concat(d.media_id)[0]), e = ENT[id]; if (!e) continue;
      if (d.enqueue === "add") q.L.push(x.uri); else if (d.enqueue === "next") q.L.splice(q.i + 1, 0, x.uri); else { q.L.splice(q.i + 1, 0, x.uri); q.i++; if (q.i < 0) q.i = 0;
        e.s = "playing"; e.a = { ...e.a, media_title: x.name, media_artist: (x.artists || []).map(a => a.name).join(", ") || (d.radio_mode ? "Radio" : ""), media_content_id: x.uri, entity_picture: x.image || undefined };
        setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a } } } }), 120); } }
    if (m.service === "transfer_queue") for (const id of ids) { const da = d.source_player, e = ENT[id], s = ENT[da]; if (!e || !s) continue;
      MAQ[id] = MAQ[da]; MAQ[da] = { i: -1, L: [] }; e.s = "playing"; e.a = { ...e.a, media_title: s.a.media_title, media_artist: s.a.media_artist, media_content_id: s.a.media_content_id, entity_picture: s.a.entity_picture };
      s.s = "idle"; s.a = { ...s.a, media_title: undefined, media_artist: undefined, media_content_id: undefined, entity_picture: undefined };
      setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a } }, [da]: { "+": { s: s.s, a: s.a } } } }), 120); }
    return {};
  }
  function mockAria(m) {
    const d = m.service_data || {}, ids = [].concat(m.target?.entity_id || d.entity_id || []);
    for (const id of ids) { const e = ENT[id]; if (!e || !/^(fan|humidifier|number)\./.test(id) || e.s === "unavailable") continue;
      if (m.service === "turn_on") e.s = "on"; else if (m.service === "turn_off") e.s = "off"; else if (m.service === "toggle") e.s = e.s === "on" ? "off" : "on";
      else if (m.service === "set_percentage") e.a = { ...e.a, percentage: d.percentage }; else if (m.service === "set_preset_mode") e.a = { ...e.a, preset_mode: d.preset_mode };
      else if (m.service === "set_mode") e.a = { ...e.a, mode: d.mode }; else if (m.service === "set_humidity") e.a = { ...e.a, humidity: d.humidity };
      else if (m.service === "set_value") e.s = String(d.value); else continue;
      if (id.startsWith("humidifier.")) e.a = { ...e.a, action: e.s === "on" ? (e.a.device_class === "dehumidifier" ? "drying" : "humidifying") : "off" };
      e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a, lc: e.lc } } } }); }
  }
  const MOV = {};
  function mockCover(m) {
    const d = m.service_data || {}, ids = [].concat(m.target?.entity_id || []);
    for (const id of ids) { const e = ENT[id]; if (!e || !id.startsWith("cover.") || e.s === "unavailable") continue;
      const manda = () => { e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a, lc: e.lc } } } }); }, conP = e.a.current_position != null;
      if (m.service === "set_cover_tilt_position") { e.a = { ...e.a, current_tilt_position: d.tilt_position }; manda(); continue; }
      if (m.service === "stop_cover") { clearInterval(MOV[id]); clearTimeout(MOV[id]); e.s = conP ? (e.a.current_position > 0 ? "open" : "closed") : "open"; manda(); continue; }
      const fine = m.service === "open_cover" ? 100 : m.service === "close_cover" ? 0 : m.service === "set_cover_position" ? d.position : m.service === "toggle" ? (e.s === "closed" ? 100 : 0) : null;
      if (fine == null) continue; clearInterval(MOV[id]); clearTimeout(MOV[id]);
      if (!conP) { e.s = fine > 0 ? "opening" : "closing"; manda(); MOV[id] = setTimeout(() => { e.s = fine > 0 ? "open" : "closed"; manda(); }, 3000); continue; }
      const passo = () => { const p = e.a.current_position;
        if (p === fine) { clearInterval(MOV[id]); e.s = p > 0 ? "open" : "closed"; manda(); return; }
        const np = p < fine ? Math.min(fine, p + 5) : Math.max(fine, p - 5); e.a = { ...e.a, current_position: np }; e.s = p < fine ? "opening" : "closing"; manda(); };
      MOV[id] = setInterval(passo, 350); passo(); }
  }
  /* ---- wallbox finte (0.8.11): i comandi cambiano lo stato come farebbero Easee e go-e; la Model 3 segue la Easee che la carica ---- */
  const WB = { pausa: false };
  function mockWallbox(m) {
    const d = m.service_data || {}, ids = [].concat(m.target?.entity_id || d.entity_id || []);
    if (!ids.some(id => /\.(easee_garage|goe_posto_auto)_/.test(id) && ENT[id])) return false;
    const ch = {}, E = "easee_garage_", G = "goe_posto_auto_";
    const metti = (id, s, a) => { const e = ENT[id]; if (!e) return; e.s = String(s); if (a) e.a = { ...e.a, ...a }; e.lc = Date.now() / 1000; ch[id] = { "+": { s: e.s, a: e.a, lc: e.lc } }; };
    const easee = carica => { const lim = +ENT["number." + E + "dynamic_charger_limit"].s, kw = (lim * 0.69).toFixed(1);
      metti("sensor." + E + "status", carica ? "charging" : "awaiting_start"); metti("sensor." + E + "power", carica ? kw : "0"); metti("sensor." + E + "current", carica ? lim.toFixed(1) : "0");
      if (ENT["sensor.model_3_charging"]) { metti("sensor.model_3_charging", carica ? "charging" : "stopped"); metti("sensor.model_3_charger_power", carica ? kw : "0"); } };
    const goe = () => { const auto = ENT["sensor." + G + "car_value"].s !== "idle", amp = +ENT["number." + G + "amp"].s, c = auto && ENT["select." + G + "frc"].s !== "dont_charge";
      if (auto) metti("sensor." + G + "car_value", c ? "charging" : "wait_car"); metti("sensor." + G + "nrg_11", c ? String(Math.round(amp * 230)) : "0"); metti("sensor." + G + "nrg_4", c ? String(amp) : "0"); };
    for (const id of ids) {
      if (!ENT[id]) continue;
      if (id.startsWith("switch.")) { const on = m.service === "toggle" ? ENT[id].s !== "on" : m.service === "turn_on"; metti(id, on ? "on" : "off");
        if (id === "switch." + E + "is_enabled") easee(on && !WB.pausa); }
      else if (id === "button." + E + "pause_charging") { WB.pausa = true; easee(false); }
      else if (id === "button." + E + "resume_charging") { WB.pausa = false; easee(ENT["switch." + E + "is_enabled"].s === "on"); }
      else if (id === "number." + E + "dynamic_charger_limit") { metti(id, d.value); if (ENT["sensor." + E + "status"].s === "charging") easee(true); }
      else if (id.startsWith("number.")) { metti(id, d.value); goe(); }
      else if (id.startsWith("select.")) { metti(id, d.option); goe(); }
    }
    setTimeout(() => window.mockStati?.({ c: ch }), 120); return true;
  }
  /* l'energia della ricarica cresce davvero mentre carica (ogni 30 s) */
  if (ENT["sensor.easee_garage_session_energy"]) setInterval(() => { const ch = {};
    for (const [p, s, f] of [["sensor.easee_garage_power", "sensor.easee_garage_session_energy", 1], ["sensor.goe_posto_auto_nrg_11", "sensor.goe_posto_auto_wh", 1000]]) {
      const w = +ENT[p]?.s || 0, e = ENT[s]; if (!e || w <= 0) continue;
      e.s = (f === 1 ? (+e.s + w * 30 / 3600).toFixed(2) : String(Math.round(+e.s + w * 30 / 3600))); ch[s] = { "+": { s: e.s } }; }
    if (Object.keys(ch).length) window.mockStati?.({ c: ch }); }, 30000);
  function mockIrr(m) {
    const d = m.service_data || {}, ids = [].concat(m.target?.entity_id || d.entity_id || []), ch = {};
    const metti = (id, stato, a) => { const e = ENT[id]; if (!e) return; e.s = stato; if (a) e.a = { ...e.a, ...a }; e.lc = Date.now() / 1000; ch[id] = { "+": { s: e.s, a: e.a, lc: e.lc } }; };
    if (m.domain === "rainbird" && m.service === "start_irrigation") ids.forEach(id => metti(id, "on"));
    else if (m.domain === "hydrawise" && m.service === "start_watering") ids.forEach(id => { metti(id, "on"); metti(id.replace("binary_sensor.", "valve.").replace(/_watering$/, ""), "open"); metti("sensor.prato_dietro_watering_time", String(d.duration || 15)); });
    else if (m.domain === "valve") ids.forEach(id => { if (m.service === "open_valve" && ENT[id]?.s !== "open") mockPianteZona(id); metti(id, m.service === "open_valve" ? "open" : "closed"); if (id === "valve.prato_dietro") { metti("binary_sensor.prato_dietro_watering", m.service === "open_valve" ? "on" : "off"); if (m.service !== "open_valve") metti("sensor.prato_dietro_watering_time", "0"); } });
    else if (m.domain === "script" && m.service === "turn_on" && ids.includes("script.nduja_irrigazione")) { const z = d.variables?.zona; if (z && !["on", "open"].includes(ENT[z]?.s)) mockPianteZona(z); if (z?.startsWith("valve.")) metti(z, "open"); else if (z) mockLuci({ service: "turn_on", target: { entity_id: z } }); metti("script.nduja_irrigazione", "on"); }
    else if (m.domain === "number" && m.service === "set_value") ids.forEach(id => metti(id, String(d.value)));
    else if (m.domain === "hydrawise") {}
    else return false;
    setTimeout(() => window.mockStati?.({ c: ch }), 120); return true;
  }
  /* ---- liste finte (0.7.39): servizi todo.*, spostamento e abbonamento ---- */
  function todoInvia(id) {
    const items = TODO[id].map(x => ({ due: null, description: null, ...x }));
    (TODO_SUB[id] || new Set()).forEach(cb => cb({ items: JSON.parse(JSON.stringify(items)) }));
    const e = ENT[id]; if (e && e.s !== nTodo(id)) { e.s = nTodo(id); window.mockStati?.({ c: { [id]: { "+": { s: e.s, lu: Date.now() / 1000 } } } }); }
  }
  function mockTodo(m) {
    if (m.domain !== "todo") return false;
    const d = m.service_data || {}, f = n => (TODO_F[id] & n) === n;
    const id = [].concat(m.target?.entity_id || d.entity_id || [])[0], L = TODO[id]; if (!L) throw { code: "not_found", message: id };
    for (const [k, n] of [["due_date", 16], ["due_datetime", 32], ["description", 64]]) if (k in d && !f(n)) throw { code: "service_validation_error", message: "La lista non supporta " + k };
    const trova = v => L.find(x => x.uid === v || x.summary === v);
    const scad = x => { if ("due_date" in d) { if (d.due_date) x.due = d.due_date; else delete x.due; } if ("due_datetime" in d) { if (d.due_datetime) x.due = new Date(d.due_datetime.replace(" ", "T")).toISOString(); else delete x.due; }
      if ("description" in d) { if (d.description) x.description = d.description; else delete x.description; } };
    if (m.service === "add_item") { const x = vt(String(d.item).trim()); scad(x); L.push(x); }
    else if (m.service === "update_item") { const x = trova(d.item); if (!x) throw { code: "service_validation_error", message: "Voce non trovata: " + d.item }; if (d.rename) x.summary = d.rename; if (d.status) x.status = d.status; scad(x); }
    else if (m.service === "remove_item") { const U = [].concat(d.item).map(v => trova(v)?.uid); TODO[id] = L.filter(x => !U.includes(x.uid)); }
    else if (m.service === "remove_completed_items") TODO[id] = L.filter(x => x.status !== "completed");
    else return false;
    setTimeout(() => todoInvia(id), 80); return true;
  }
  /* ---- chat di famiglia finta (0.7.38): come chat.py, ma in localStorage ---- */
  const CHAT_IO = () => localStorage.getItem("mockNoAdmin") ? "u2" : localStorage.getItem("mockNoPerson") ? "u9" : "u1";
  const CHAT_MEMBRI = () => Object.entries(ENT).filter(([id, e]) => id.startsWith("person.") && e.a.user_id).map(([id, e]) => ({ uid: e.a.user_id, nome: e.a.friendly_name, persona: id }));
  function chatDemo() {
    const q = min => new Date(Date.now() - min * 6e4).toISOString().slice(0, 19) + "+00:00", ieri = new Date(); ieri.setDate(ieri.getDate() - 1); ieri.setHours(19, 42, 0, 0);
    const qi = plus => new Date(ieri.getTime() + plus * 6e4).toISOString().slice(0, 19) + "+00:00";
    const F = [["u2", qi(0), { testo: "Chi passa dal panificio domani mattina?" }], ["u3", qi(3), { testo: "Io! Esco alle 8" }], ["u2", qi(4), { testo: "👍" }],
      ["u1", q(185), { testo: "Ho lasciato la lavatrice accesa, qualcuno la stende quando finisce?" }], ["u2", q(170), { testo: "Ci penso io" }], ["u2", q(169), { tipo: "spesa", dati: { voce: "Latte", lista: "Lista della spesa" } }],
      ["u3", q(64), { tipo: "foto", dati: { f: "demo1", cam: "Cortile HD" } }], ["u3", q(63), { testo: "Il corriere ha lasciato il pacco qui 📦" }],
      ["u1", q(41), { tipo: "pos", dati: { lat: 41.95, lon: 12.52, zona: "Lavoro", acc: 18 } }], ["u1", q(40), { testo: "Esco adesso, arrivo verso le 19" }], ["u2", q(6), { testo: "Stasera pizza? 🍕" }]];
    const D = [["u2", q(242), { testo: "Ricordati il regalo per la nonna 🎁" }], ["u1", q(238), { testo: "Già preso! È nel cassetto dello studio" }], ["u2", q(9), { testo: "Perfetto ❤️ allora domenica lo portiamo insieme" }]];
    const fa = L => L.map(([da, quando, x], i) => ({ n: i + 1, da, quando, tipo: "testo", ...x }));
    return { conv: { famiglia: { n: F.length, msg: fa(F), letti: { u1: 10, u2: 11, u3: 9 } }, "d:u1+u2": { n: D.length, msg: fa(D), letti: { u1: 2, u2: 3 } } }, muti: [] };
  }
  function chatDati() { const s = localStorage.getItem("mockChat"); return s ? JSON.parse(s) : localStorage.getItem("mockChatDemo") ? chatDemo() : { conv: {}, muti: [] }; }
  function mockChat(m) {
    if (localStorage.getItem("mockNoCasa")) throw { code: "unknown_command", message: "Unknown command." };
    const D = chatDati(), io = CHAT_IO(), M = CHAT_MEMBRI(), membro = M.some(x => x.uid === io), salva = () => localStorage.setItem("mockChat", JSON.stringify(D));
    const vede = id => id === "famiglia" ? membro : id.slice(2).split("+").includes(io);
    const ev = e => setTimeout(() => window.mockChatEv?.(e), 20);
    const nonLetti = (c) => c.msg.filter(x => x.n > (c.letti[io] || 0) && x.da !== io && x.tipo !== "cancellato").length;
    if (m.type.endsWith("chat_presenza")) { console.log("CHAT presenza", m.visibile); return null; }
    if (m.type.endsWith("chat_regole")) { if (io !== "u1") throw { code: "unauthorized", message: "solo amministratori" }; D.giorni = m.giorni; salva(); return { giorni: D.giorni }; }
    if (m.type.endsWith("chat_get")) return { io, membro, membri: M, notifiche: !D.muti.includes(io), telefoni: io === "u1" ? ["iPhone di Mario"] : [], limiti: { testo: 1000, msg: 500 },
      scheda: D.scheda?.[io] || {}, giorni: D.giorni || 0, admin: io === "u1",
      conv: Object.entries(D.conv).filter(([id]) => vede(id)).map(([id, c]) => ({ id, n: c.n, ultimo: c.msg[c.msg.length - 1] || null, non_letti: nonLetti(c), letti: c.letti })) };
    if (m.type.endsWith("chat_notifiche")) { D.muti = D.muti.filter(u => u !== io).concat(m.attive ? [] : [io]); salva(); return { notifiche: m.attive }; }
    if (!vede(m.conv)) throw { code: "unauthorized", message: "non fai parte di questa conversazione" };
    const c = D.conv[m.conv] || (D.conv[m.conv] = { n: 0, msg: [], letti: {} });
    if (m.type.endsWith("chat_msg")) { const L = c.msg.filter(x => !m.prima || x.n < m.prima), P = L.slice(-(m.limite || 60)); return { conv: m.conv, n: c.n, msg: P, altri: L.length > P.length, letti: c.letti }; }
    if (m.type.endsWith("chat_read")) { const n = Math.min(m.n, c.n); if (n > (c.letti[io] || 0)) { c.letti[io] = n; salva(); ev({ conv: m.conv, tipo: "letto", uid: io, n }); } return { n: c.letti[io] || 0 }; }
    if (m.type.endsWith("chat_delete")) { const x = c.msg.find(y => y.n === m.n); if (!x) throw { code: "not_found", message: "?" }; if (x.da !== io) throw { code: "unauthorized", message: "solo i tuoi" };
      delete x.testo; delete x.dati; x.tipo = "cancellato"; salva(); ev({ conv: m.conv, tipo: "cancellato", n: m.n }); return { n: m.n }; }
    if (m.type.endsWith("chat_scheda")) { D.scheda = D.scheda || {}; const s = D.scheda[io] = { ...(D.scheda[io] || {}) }; if (m.n) s[m.conv] = m.n; else delete s[m.conv]; salva(); console.log("CHAT scheda", m.conv, m.n); return { scheda: s }; }
    if (m.type.endsWith("chat_pulisci")) { if (m.modo === "tutti" && io !== "u1") throw { code: "unauthorized", message: "solo amministratori" };
      const prima = c.msg.length; c.msg = c.msg.filter(x => m.modo === "tutti" ? false : x.da !== io); const tolti = prima - c.msg.length; salva(); console.log("CHAT pulisci", m.conv, m.modo, tolti);
      if (tolti) ev({ conv: m.conv, tipo: "pulita", ultimo: c.msg[c.msg.length - 1] || null }); return { tolti }; }
    /* chat_send */
    console.log("CHAT", JSON.stringify(m));
    const x = { n: ++c.n, da: io, quando: new Date().toISOString().slice(0, 19) + "+00:00", tipo: m.tipo };
    if (m.tipo === "testo") x.testo = String(m.testo).trim(); else if (m.tipo === "foto") x.dati = { f: Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32), cam: ENT[m.camera]?.a.friendly_name || m.camera }; else x.dati = m.dati;
    c.msg.push(x); c.letti[io] = x.n; salva(); ev({ conv: m.conv, tipo: "nuovo", msg: x });
    return new Promise(r => setTimeout(() => r({ conv: m.conv, msg: x }), m.tipo === "foto" ? 600 : 60));
  }
  /** fa arrivare un messaggio da un'altra persona: mockChatArriva("famiglia", "u2", "Ciao!") */
  window.mockChatArriva = (conv, da, testo) => { const D = chatDati(), c = D.conv[conv] || (D.conv[conv] = { n: 0, msg: [], letti: {} });
    const x = { n: ++c.n, da, quando: new Date().toISOString().slice(0, 19) + "+00:00", tipo: "testo", testo }; c.msg.push(x); c.letti[da] = x.n; localStorage.setItem("mockChat", JSON.stringify(D)); window.mockChatEv?.({ conv, tipo: "nuovo", msg: x }); };
  /** un'altra persona legge: mockChatLegge("famiglia", "u3") */
  window.mockChatLegge = (conv, uid) => { const D = chatDati(), c = D.conv[conv]; c.letti[uid] = c.n; localStorage.setItem("mockChat", JSON.stringify(D)); window.mockChatEv?.({ conv, tipo: "letto", uid, n: c.n }); };
  /* api REST di Home Assistant (script e automazioni creati dalla plancia): li aggiungo agli stati finti */
  /* piante (0.7.46): mockPianteDemo = piante aggiunte a mano d'esempio (felce in ritardo, rosmarino fuori da annaffiare domani, orchidea da concimare,
     pomodori collegati all'orto a goccia, aloe); la foto della felce è foto-felce.svg (come un'immagine in /local/) */
  const PIANTE_DEMO = () => { const fa = g => new Date(Date.now() - g * 864e5).toISOString();
    return { piante: {
      m_felce: { man: true, nome: "Felce", area: "soggiorno", tipo: "verde", foto: IMG + "foto-felce.svg", acqua: { ogni: 4, ultima: fa(5), chi: "person.anna" }, concime: { ogni: 4, ultima: fa(9) }, nt: "Felce", fz: false },
      m_rosmarino: { man: true, nome: "Rosmarino", area: "esterno", tipo: "aromatica", acqua: { ogni: 3, ultima: fa(2), chi: "person.mario" }, concime: { ogni: 0 }, nt: "Rosmarino", fz: true },
      m_orchidea: { man: true, nome: "Orchidea", area: "soggiorno", tipo: "fiorita", acqua: { ogni: 7, ultima: fa(0.05), chi: "person.anna" }, concime: { ogni: 2, ultima: fa(15) }, nt: "Orchidea", fz: false,
        storia: [{ c: "acqua", q: fa(0.05), chi: "person.anna", prima: fa(7) }] },
      m_pomodori: { man: true, nome: "Pomodori", area: "esterno", tipo: "orto", zona: "valve.orto_gocciolatore", acqua: { ogni: 2, ultima: fa(26 / 24), via: "irr" }, concime: { ogni: 2, ultima: fa(6) }, nt: "Pomodori", fz: true },
      m_aloe: { man: true, nome: "Aloe", area: "cucina", tipo: "grassa", acqua: { ogni: 14, ultima: fa(3) }, concime: { ogni: 0 }, nt: "Aloe", fz: false },
      "plant.basilico": { concime: { ogni: 4, ultima: fa(10) }, acqua: { ogni: 0 }, nt: "Basilico", fz: false } } }; };
  /* come piante.py in Home Assistant: quando parte una zona collegata a una pianta, la pianta è annaffiata */
  function mockPianteZona(id) { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.piante; if (!x) return; let n = 0; const q = new Date().toISOString().replace(/\.\d+Z$/, "+00:00");
    for (const p of Object.values(x.dati.piante || {})) if (p.zona === id && !p.tolta) { p.storia = [{ c: "acqua", q, via: "irr", z: id, prima: p.acqua?.ultima || null }, ...(p.storia || [])].slice(0, 12); p.acqua = { ...(p.acqua || {}), ultima: q, via: "irr", chi: null }; n++; }
    if (!n) return; x.rev++; localStorage.setItem("mockCasa", JSON.stringify(C)); console.log("PIANTE irrigate", id); setTimeout(() => window.mockCasaEv?.({ sezione: "piante", rev: x.rev }), 30); }
  /* ---------- AstroWeather (0.8.3): il meteo «astronomico» con le sue previsioni orarie (condition = numero 0-100) ---------- */
  function astroOre() { const d = new Date(); d.setHours(18, 35, 0, 0); if (d < Date.now() - 10 * 3600e3) d.setDate(d.getDate() + 1);
    const tr = new Date(d), al = new Date(d); al.setDate(al.getDate() + 1); al.setHours(5, 52, 0, 0); return { tr, al }; }
  const ASTRO_C = { 17: 20, 18: 28, 19: 35, 20: 48, 21: 62, 22: 78, 23: 84, 0: 86, 1: 82, 2: 74, 3: 66, 4: 55, 5: 40, 6: 30 };
  function astroPrev() { const h0 = new Date(); h0.setMinutes(0, 0, 0);
    return Array.from({ length: 48 }, (_, i) => { const d = new Date(h0.getTime() + i * 3600e3), h = d.getHours(), c = ASTRO_C[h] ?? 25;
      const hi = [17, 18, 19, 20].includes(h) ? 70 - (h - 17) * 12 : h >= 4 && h <= 6 ? 35 + (h - 4) * 15 : 12, me = h >= 17 && h <= 20 ? 55 - (h - 17) * 15 : h >= 3 && h <= 6 ? 15 + (h - 3) * 10 : 4, lo = h >= 17 && h <= 19 ? 40 - (h - 17) * 15 : 0;
      const f = { datetime: d.toISOString(), condition: c, cloudcover_percentage: Math.max(0, 100 - c - 6), cloud_area_fraction_high: hi, cloud_area_fraction_medium: me, cloud_area_fraction_low: lo, cloud_area_fraction: Math.max(hi, me, lo), seeing_percentage: Math.min(100, c + 5), transparency_percentage: Math.min(100, c + 10), humidity: 70, temperature: 9, wind_speed: 2.1, wind_bearing: "NW" };
      /* LS mockAstro (0.8.8.2, #24): «frazione» nuvole per quota 0–1, «senzaquote» niente nuvole per quota, «sereno» tutte a 0, «openmeteo» coi nomi di Open-Meteo, «nonprev» niente previsioni */
      const M = localStorage.getItem("mockAstro") || "";
      if (M === "frazione") for (const k of ["cloud_area_fraction_high", "cloud_area_fraction_medium", "cloud_area_fraction_low"]) f[k] = f[k] / 100;
      if (M === "senzaquote" || M === "openmeteo") { const q = [f.cloud_area_fraction_high, f.cloud_area_fraction_medium, f.cloud_area_fraction_low]; delete f.cloud_area_fraction_high; delete f.cloud_area_fraction_medium; delete f.cloud_area_fraction_low;
        if (M === "openmeteo") { f.cloud_cover_high = q[0]; f.cloud_cover_mid = q[1]; f.cloud_cover_low = q[2]; } }
      if (M === "sereno") { f.cloud_area_fraction_high = f.cloud_area_fraction_medium = f.cloud_area_fraction_low = 0; }
      return f; }).filter(() => localStorage.getItem("mockAstro") !== "nonprev"); }
  function ASTRO() { const { tr, al } = astroOre(), iso = d => d.toISOString(), ora = new Date(), dom = h => { const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= h ? 1 : 0)); d.setHours(h, 12, 0, 0); return d; };
    const A = { condition_percentage: 71, condition_plain: "Good", cloudcover_percentage: 18, cloud_area_fraction: 18, cloud_area_fraction_high: 15, cloud_area_fraction_medium: 4, cloud_area_fraction_low: 0, cloudless_percentage: 82, seeing: 1.3, seeing_percentage: 68, transparency_percentage: 74, transparency: 0.26,
      humidity: 64, dewpoint: 3.1, temperature: 9.4, wind_speed: 2.4, wind_speed_unit: "m/s", wind_bearing: "NW", calm_percentage: 85, lifted_index: 2, moon_phase: 31.4, moon_icon: "moon-waxing-crescent",
      moon_next_rising: iso(dom(11)), moon_next_setting: iso(dom(21)), sun_next_rising: iso(dom(7)), sun_next_setting: iso(dom(17)), sun_next_setting_astro: iso(tr), sun_next_rising_astro: iso(al),
      deep_sky_darkness: 25200, location_name: "Backyard", attribution: "Powered by 7Timer and Met.no", friendly_name: "Astroweather Backyard", supported_features: 2 };
    const sn = (k, v, a = {}) => [k, st(String(v), { friendly_name: "Astroweather Backyard " + a.n, ...a.x })];
    /* LS mockAstro: «nondisp» il meteo è non disponibile (solo nome e funzioni negli attributi), «soloSensori» il meteo non ha gli attributi astronomici
       e i valori arrivano dai sensori (entity_id cambiati a mano: vale il nome originale), «vuoto» nessun valore da nessuna parte */
    const M = localStorage.getItem("mockAstro") || "";
    const W = M === "nondisp" ? st("unavailable", { friendly_name: A.friendly_name, supported_features: 2 })
      : M === "soloSensori" || M === "vuoto" ? st("Good", { friendly_name: A.friendly_name, supported_features: 2, attribution: A.attribution, location_name: A.location_name, sun_next_setting_astro: A.sun_next_setting_astro, sun_next_rising_astro: A.sun_next_rising_astro }) : st("Good", A);
    const extra = M === "soloSensori" ? [sn("sensor.osservatorio_nuvole", 18, { n: "Cloud Cover", x: { unit_of_measurement: "%" } }), sn("sensor.osservatorio_nuvole_alte", 15, { n: "Clouds Area High", x: { unit_of_measurement: "%" } }),
      sn("sensor.osservatorio_nuvole_medie", 4, { n: "Clouds Area Medium", x: { unit_of_measurement: "%" } }), sn("sensor.osservatorio_nuvole_basse", 0, { n: "Clouds Area Low", x: { unit_of_measurement: "%" } }),
      sn("sensor.astroweather_backyard_transparency", 74, { n: "Transparency", x: { unit_of_measurement: "%" } }), sn("sensor.astroweather_backyard_2m_relative_humidity", 64, { n: "2m Relative Humidity", x: { unit_of_measurement: "%" } }),
      sn("sensor.astroweather_backyard_moon_phase", 31.4, { n: "Moon Phase", x: { unit_of_measurement: "%" } })] : [];
    const base = M === "vuoto" ? [] : [sn("sensor.astroweather_backyard_condition", 71, { n: "Condition", x: { unit_of_measurement: "%" } }), ...(M === "soloSensori" ? [] : [sn("sensor.astroweather_backyard_cloud_cover", 18, { n: "Cloud Cover", x: { unit_of_measurement: "%" } })]),
      sn("sensor.astroweather_backyard_seeing", 1.3, { n: "Seeing" })];
    return Object.fromEntries([["weather.astroweather_backyard", W], ...base, ...extra, sn("binary_sensor.astroweather_backyard_deep_sky_view", "off", { n: "Deep Sky View" })]); }
  /* ---------- distacco dei carichi (0.8.3): come distacco.py e il sensore sensor.nduja_distacco_carichi ---------- */
  function irrSensore(d) { const p = d?.pausa && new Date(d.pausa.fino) > Date.now() ? d.pausa : null, c = d?.corso || null;
    return [c ? "irriga" : p ? "sospesa" : "pronta", { friendly_name: "'Nduja · irrigazione", device_class: "enum", options: ["irriga", "sospesa", "pronta"], sospesa_fino: p?.fino || null, motivo: p?.motivo || null, programma: c?.p || null, zona: c?.z || null, zona_da: c?.zda || null, minuti: c?.min ?? null }]; }
  /* come il servizio nduja_dashboard.irrigazione di irrigazione.py: registro, programma in corso, sospensione */
  function mockIrrigazione(dt) { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.irrigazione || { rev: 0, dati: {} }, d = { ...x.dati }, q = new Date().toISOString().replace(/\.\d+Z$/, "+00:00");
    const annota = v => { d.registro = [{ q, ...Object.fromEntries(Object.entries(v).filter(([, y]) => y != null && y !== "")) }, ...(d.registro || [])].slice(0, 60); };
    if (dt.azione === "evento") { const tp = dt.tipo || "errore";
      if (tp === "parte") d.corso = { p: dt.programma, da: q }; else if (tp === "zona") d.corso = { ...(d.corso || { p: dt.programma, da: q }), z: dt.zona, zda: q, min: +dt.minuti || null };
      else if ((tp === "zona_fine" || tp === "zona_saltata") && d.corso) { delete d.corso.z; delete d.corso.zda; delete d.corso.min; } else if (["fine", "saltato", "fermato"].includes(tp)) delete d.corso;
      annota({ a: tp, p: dt.programma, z: dt.zona, m: dt.motivo, min: dt.minuti != null && dt.minuti !== "" ? +dt.minuti : null }); }
    else if (dt.azione === "sospendi") { const f = new Date(dt.fino); if (!(f > Date.now())) return; const pr = d.pausa && new Date(d.pausa.fino) > Date.now() ? d.pausa : {};
      d.pausa = { ...pr, fino: new Date(Math.max(f, pr.fino ? new Date(pr.fino) : 0)).toISOString(), da: pr.da || q, fatti: pr.fatti || [], motivo: dt.motivo || pr.motivo }; annota({ a: "sospeso", m: dt.motivo, f: d.pausa.fino }); }
    else if (dt.azione === "riprendi") { if (!d.pausa) return; delete d.pausa; annota({ a: "ripreso", m: dt.motivo }); }
    C.irrigazione = { rev: x.rev + 1, dati: d }; localStorage.setItem("mockCasa", JSON.stringify(C)); console.log("IRR", JSON.stringify(dt));
    ENT["sensor.nduja_irrigazione"] = st(...irrSensore(d), 0);
    setTimeout(() => { window.mockCasaEv?.({ sezione: "irrigazione", rev: x.rev + 1 }); window.mockStati?.({ a: { "sensor.nduja_irrigazione": ENT["sensor.nduja_irrigazione"] } }); }, 30); }
  /* lo script dei programmi in prova: segna la partenza e apre la prima zona (il vero lo prova tools/mock/irrigazione_ha.py con Home Assistant) */
  function mockProgramma(v) { const z = (v?.zone || [])[0]; mockIrrigazione({ azione: "evento", tipo: "parte", programma: v?.programma });
    if (!z || !ENT[z.id]) return; ENT[z.id] = st(z.id.startsWith("valve.") ? "open" : "on", ENT[z.id].a, 0); setTimeout(() => window.mockStati?.({ a: { [z.id]: ENT[z.id] } }), 40);
    setTimeout(() => mockIrrigazione({ azione: "evento", tipo: "zona", programma: v?.programma, zona: z.id, minuti: z.min }), 80); }
  function distaccoSensore(d) { const L = (d?.staccati || []), u = L[L.length - 1] || {};
    return { staccati: L.map(x => x.id), carichi: Object.fromEntries(L.map(x => [x.id, Math.round(x.w || 0)])), ultimo: u.id || null, ultimo_w: Math.round(u.w || 0), ultimo_avvisato: !!u.avvisato, friendly_name: "'Nduja · distacco carichi", icon: "mdi:transmission-tower-off" }; }
  function mockDistacco(dt) { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.distacco || { rev: 0, dati: {} }, d = { staccati: [], registro: [], ...x.dati }, q = new Date().toISOString().replace(/\.\d+Z$/, "+00:00");
    const i = d.staccati.findIndex(y => y.id === dt.entity_id), p = dt.potenza == null ? null : +dt.potenza, w = dt.carico == null ? null : +dt.carico, nota = v => { d.registro = [{ q, ...v }, ...d.registro].slice(0, 20); };
    if (dt.azione === "stacca") { if (i >= 0) d.staccati.splice(i, 1); d.staccati.push({ id: dt.entity_id, p, ...(w > 0 ? { w } : {}), quando: q, ...(dt.ciclo ? { ciclo: true } : {}) }); nota({ a: "stacca", id: dt.entity_id, p, ...(w > 0 ? { w } : {}), ...(dt.ciclo ? { ciclo: true } : {}) }); }
    else if (dt.azione === "riattacca" && i >= 0) { const y = d.staccati.splice(i, 1)[0]; nota({ a: "riattacca", id: dt.entity_id, p, w: y.w }); }
    else if (dt.azione === "dimentica") d.staccati = [];
    else return;
    C.distacco = { rev: x.rev + 1, dati: d }; localStorage.setItem("mockCasa", JSON.stringify(C)); console.log("DISTACCO", JSON.stringify(dt));
    ENT["sensor.nduja_distacco_carichi"] = st(String(d.staccati.length), distaccoSensore(d), 0);
    setTimeout(() => { window.mockCasaEv?.({ sezione: "distacco", rev: x.rev + 1 }); window.mockStati?.({ a: { "sensor.nduja_distacco_carichi": ENT["sensor.nduja_distacco_carichi"] } }); }, 30); }
  const MOCK_CFG = {};
  /* 🧪 Casa 3D: la casa di esempio disegnata (in metri) sopra esempio/planimetria.svg (1 px = 1 cm, la casa parte da 100, 100 px) */
  const C3FILE = new Map();
  const CASA3D_DEMO = () => {
    const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const st = (id, nome, area, pav, pts) => ({ id, nome, area, pav, pts });
    const mb = (id, k, x, y, a, x2 = {}) => ({ id, k, x, y, a, ...x2 });
    const ap = (id, tipo, x, y, w, verso = 1, cern = 1, x2 = {}) => ({ id, tipo, x, y, w, h: tipo === "porta" ? 2.1 : tipo === "portafinestra" ? 2.3 : 1.4, dav: tipo === "finestra" ? .9 : 0, verso, cern, ...x2 });
    const due = !!localStorage.getItem("mockPiani"), img = { file: "demo.svg", w: 1500, h: 1200, x: 6.5, y: 5, s: .01, rot: 0, crop: [40, 20, 1460, 1130], con: 1, lum: 1, op: .9, vedi: true, scala: { a: [700, 40], b: [1120, 40], m: 4.2 } };
    /* mockCasa3dSoloImg (0.8.20): solo la planimetria con la scala, per provare la bozza automatica */
    if (localStorage.getItem("mockCasa3dSoloImg")) return { v: 1, cfg: { muroEst: .3, muroInt: .1, alt: 2.7 }, piani: { [due ? "terra" : "_"]: { img } } };
    const D0 = { v: 1, cfg: { muroEst: .3, muroInt: .1, alt: 2.7 }, piani: { [due ? "terra" : "_"]: {
      img,
      stanze: [st("sog", "Soggiorno", "soggiorno", "legno_scuro", R(0, 0, 6, 5.6)), st("cuc", "Cucina", "cucina", "piastrella", R(6, 0, 10.2, 4.4)), st("lav", "Lavanderia", "lavanderia", "piastrella", R(10.2, 0, 13, 4.4)),
        st("cor", "Corridoio", "corridoio", "marmo", R(6, 4.4, 13, 5.6)), st("cam", "Camera", null, "legno_chiaro", R(0, 5.6, 5.2, 10)), st("bag", "Bagno", null, "piastrella", R(5.2, 5.6, 8, 10)), st("stu", "Studio", null, "legno_chiaro", R(8, 5.6, 13, 10))],
      muri: [],
      aperture: [ap("p1", "porta", 0, 2.8, 1, 1, 1, { ent: "binary_sensor.porta_ingresso" }), ap("p2", "porta", 6, 3.2, .8, 1, -1), ap("p3", "porta", 6, 5, .8, -1, 1), ap("p4", "porta", 9, 4.4, .8, 1, 1), ap("p5", "porta", 11, 4.4, .8, 1, -1),
        ap("p6", "porta", 4.2, 5.6, .8, -1, 1), ap("p7", "porta", 7, 5.6, .7, -1, -1), ap("p8", "porta", 9, 5.6, .8, -1, 1),
        ap("f1", "portafinestra", 3, 0, 1.6, 1, 1, { ent: "binary_sensor.finestra_soggiorno" }), ap("f2", "finestra", 8.1, 0, 1.2), ap("f3", "finestra", 13, 2.2, .8), ap("f4", "finestra", 2.6, 10, 1.4), ap("f5", "finestra", 0, 7.8, 1),
        ap("f6", "finestra", 6.6, 10, .6), ap("f7", "finestra", 10.5, 10, 1.4), ap("f8", "finestra", 13, 7.8, 1)],
      /* 🛋️ arredata stanza per stanza (0.8.19): a = gradi, 0 = il retro verso l'alto della pianta */
      mobili: [mb("m1", "mobile_tv", .375, 1.3, 270, { ent: "media_player.tv_soggiorno" }), mb("m2", "tappeto", 2.2, 1.3, 90), mb("m3", "divano3", 3.6, 1.3, 90), mb("m4", "tavolino", 2.2, 1.3, 90),
        mb("m5", "lampada_terra", 4.45, .55, 0, { ent: "light.lampada_soggiorno" }), mb("m6", "poltrona", 5.35, 1.3, 90), mb("m7", "pianta", 5.5, .55, 0), mb("m8", "tavolo_rett", 3, 4.1, 0),
        mb("m9", "sedia", 2.6, 3.5, 0), mb("m10", "sedia", 3.4, 3.5, 0), mb("m11", "sedia", 2.6, 4.7, 180), mb("m12", "sedia", 3.4, 4.7, 180), mb("m13", "libreria", 1, 5.375, 180),
        mb("c1", "frigo", 6.35, .475, 0, { mat: "metallo" }), mb("c2", "cucina_base", 6.95, .45, 0), mb("c3", "forno", 7.55, .45, 0), mb("c4", "lavello", 8.25, .45, 0), mb("c5", "lavastoviglie", 8.95, .45, 0),
        mb("c6", "piano_cottura", 9.55, .45, 0), mb("c7", "pensile", 6.95, .325, 0), mb("c8", "pensile", 9.25, .325, 0), mb("c9", "pensile", 9.85, .325, 0), mb("c10", "isola", 8.1, 2.45, 0, { mat: "legno" }),
        mb("l1", "lavatrice", 10.55, .45, 0, { ent: "lavatrice" }), mb("l2", "asciugatrice", 11.15, .46, 0, { ent: "asciugatrice" }), mb("l3", "cucina_base", 11.75, .45, 0), mb("r1", "pianta", 12.55, 5, 0),
        mb("k1", "letto_matrimoniale", 4.1, 7.8, 90, { mat: "tessuto_chiaro" }), mb("k2", "comodino", 4.95, 6.705, 90), mb("k3", "comodino", 4.95, 8.895, 90), mb("k4", "lampada_tavolo", 4.95, 6.705, 90),
        mb("k5", "armadio", .45, 6.45, 270, { mat: "bianco" }), mb("k6", "cassettiera", 4.3, 9.6, 180, { mat: "bianco" }), mb("k7", "tappeto", 3, 7.8, 90, { mat: "tessuto_scuro" }), mb("k8", "tv", 2, 5.68, 0, { ent: "media_player.lg_camera" }),
        mb("b1", "vasca", 5.625, 8.95, 270), mb("b2", "doccia", 7.5, 9.4, 180), mb("b3", "wc", 7.64, 8.35, 90), mb("b4", "bidet", 7.675, 7.8, 90), mb("b5", "lavandino", 5.85, 5.88, 0, { mat: "legno" }),
        mb("s1", "scrivania", 10.5, 9.5, 180), mb("s2", "sedia", 10.5, 8.95, 0, { mat: "nero" }), mb("s3", "libreria", 8.225, 7.4, 270, { mat: "bianco" }), mb("s4", "poltrona", 11.9, 6.55, 45, { mat: "tessuto_scuro" }),
        mb("s5", "lampada_terra", 12.55, 5.95, 0, { mat: "nero" }), mb("s6", "pianta", 12.5, 9.5, 0)] } } };
    if (!due) return D0;
    /* 🪜 due piani (0.8.20, con mockPiani): nello studio una scala a L sale al primo piano (la poltrona e la lampada si spostano);
       il primo piano ha le camere, un bagno, il disimpegno con il buco della scala e un terrazzo con la ringhiera */
    const T = D0.piani.terra;
    T.mobili = T.mobili.map(m => m.id === "s4" ? { ...m, x: 10.9, y: 7.7 } : m.id === "s5" ? { ...m, x: 10.5, y: 6.95 } : m);
    T.scale = [{ id: "sc1", tipo: "elle", x: 11.525, y: 7.325, a: 0, w: .9, l: 2.25, l2: 1.75, verso: -1, mat: "legno" }];
    D0.piani.primo = {
      stanze: [st("pcm", "Camera padronale", null, "legno_chiaro", R(0, 0, 6, 5.6)), st("pct", "Cameretta", null, "legno_chiaro", R(6, 0, 10.2, 4.4)), st("pbg", "Bagno", null, "piastrella", R(10.2, 0, 13, 4.4)),
        st("pco", "Corridoio", "corridoio", "marmo", R(6, 4.4, 13, 5.6)), st("pds", "Disimpegno", null, "marmo", R(10, 5.6, 13, 10)), st("pgu", "Guardaroba", null, "legno_chiaro", R(0, 5.6, 3.2, 10)),
        { ...st("pte", "Terrazzo", null, "cotto", R(3.2, 5.6, 10, 10)), fuori: "terrazzo", par: "ringhiera" }],
      muri: [],
      aperture: [ap("q1", "porta", 6, 5, .8, -1, 1), ap("q2", "porta", 8, 4.4, .8, -1, 1), ap("q3", "porta", 11.6, 4.4, .7, -1, -1), ap("q4", "porta", 11.5, 5.6, .9, 1, 1),
        ap("q5", "porta", 1.6, 5.6, .8, 1, 1), ap("q6", "portafinestra", 4.6, 5.6, 1.2, 1, 1), ap("q7", "portafinestra", 8, 5.6, 1.4, 1, 1),
        ap("g1", "finestra", 3, 0, 1.4), ap("g2", "finestra", 8.1, 0, 1.2), ap("g3", "finestra", 13, 2.2, .8), ap("g4", "finestra", 13, 7.8, 1), ap("g5", "finestra", 0, 7.8, .8)],
      mobili: [mb("n1", "letto_matrimoniale", 3, 1.2, 0, { mat: "tessuto_chiaro" }), mb("n2", "comodino", 1.7, .4, 0), mb("n3", "comodino", 4.3, .4, 0), mb("n4", "cassettiera", 5.4, 3.2, 90, { mat: "bianco" }),
        mb("n5", "letto_singolo", 6.65, 1.3, 0, { mat: "tessuto_scuro" }), mb("n6", "scrivania", 9.4, .5, 0, { mat: "bianco" }), mb("n7", "sedia", 9.4, 1.05, 180, { mat: "bianco" }),
        mb("n8", "wc", 12.5, .5, 0), mb("n9", "lavandino", 11.2, .38, 0), mb("n10", "doccia", 12.375, 3.875, 90), mb("n11", "armadio", .45, 7.6, 270, { mat: "bianco" }),
        mb("n12", "tavolo_tondo", 6.6, 8.2, 0, { mat: "bianco" }), mb("n13", "sedia", 6.6, 7.45, 0, { mat: "nero" }), mb("n14", "sedia", 6.6, 8.95, 180, { mat: "nero" }), mb("n15", "pianta", 9.55, 9.55, 0), mb("n16", "pianta", 3.65, 9.55, 0)] };
    if (!localStorage.getItem("mockSottotetto")) return D0;
    /* 🏠 sottotetto (0.8.20.3, con mockSottotetto): tetto a padiglione a più falde (la casa a U sopra il primo piano), muretti da 1 m,
       lo studio con i lucernari (uno aperto), la soffitta e il ripostiglio; dal corridoio del primo piano ci si sale con la botola.
       Nel guardaroba del primo piano il mobile con lavatrice e asciugatrice affiancate. */
    D0.cfg.tetto = { tipo: "padiglione", pend: 40, col: "coppi" };
    const Pr = D0.piani.primo;
    Pr.scale = [{ id: "bt1", tipo: "botola", x: 8, y: 5, a: 90, mat: "legno" }];
    Pr.mobili.push(mb("n17", "lav_affiancate", 1.6, 9.525, 180, { ent: "lavatrice", ent2: "asciugatrice" }));
    D0.piani.sotto = { mansarda: { min: 1 },
      stanze: [st("tst", "Studio", null, "legno_chiaro", R(0, 0, 10, 5.6)), st("tso", "Soffitta", null, "legno_scuro", R(10, 0, 13, 10)), st("tri", "Ripostiglio", null, "legno_chiaro", R(0, 5.6, 3.2, 10))],
      muri: [], aperture: [ap("r1", "porta", 10, 2.8, .8, 1, 1), ap("r2", "porta", 1.6, 5.6, .8, -1, 1)],
      lucernari: [{ id: "lu1", x: 3, y: 1.6, w: .78, l: 1.18 }, { id: "lu2", x: 6.5, y: 1.6, w: .78, l: 1.18, ent: "binary_sensor.lucernario_studio" }, { id: "lu3", x: 11, y: 5, w: .78, l: 1.18 }],
      mobili: [mb("u1", "mobile_sottotetto", 4.6, .5, 0, { h: 1.6 }), mb("u2", "libreria_sottotetto", 4, 5.25, 180, { h: 1.2, h2: 1.04, w: 1.6 }), mb("u3", "scrivania", 6.5, 2.6, 0, { mat: "bianco" }),
        mb("u4", "sedia", 6.5, 3.2, 180, { mat: "nero" }), mb("u5", "tappeto", 6.5, 2.9, 0), mb("u6", "poltrona", 2, 2.8, 90, { mat: "tessuto_scuro" }), mb("u7", "lampada_terra", 2, 3.6, 0)] };
    return D0;
  };
  function mockApi(url, o) {
    if (/\/api\/calendars\/calendar\.[\w]+\?/.test(String(url))) return Promise.resolve(calendarioREST(String(url)));
    /* scadenze (0.7.40): flusso di configurazione di Local To-do («Crea la lista Scadenze») */
    const fl = String(url).match(/\/api\/config\/config_entries\/flow(?:\/([\w-]+))?$/);
    if (fl) { console.log("API", o?.method || "GET", url, o?.body || ""); const ris = x => Promise.resolve(new Response(JSON.stringify(x), { status: 200, headers: { "Content-Type": "application/json" } }));
      if (localStorage.getItem("mockNoFlow")) return Promise.resolve(new Response(JSON.stringify({ message: "Invalid handler specified" }), { status: 400 }));
      /* ♻️ Calendario locale (0.8.7): handler local_calendar, campo calendar_name, come Home Assistant 2026.11 */
      if (!fl[1] && JSON.parse(o.body).handler === "local_calendar") return ris({ type: "form", flow_id: "flussoCal", handler: "local_calendar", step_id: "user", data_schema: [{ name: "calendar_name", required: true, type: "string" }, { name: "import", type: "select" }] });
      if (fl[1] === "flussoCal") { const nome = JSON.parse(o.body).calendar_name, id = "calendar." + nome.toLowerCase().replace(/[^a-z0-9]+/g, "_");
        if (ENT[id]) return ris({ type: "abort", reason: "already_configured" });
        EV[id] = []; ENT[id] = st("off", { friendly_name: nome, supported_features: 7 }); setTimeout(() => window.mockStati?.({ a: { [id]: ENT[id] } }), 700);
        return ris({ type: "create_entry", title: nome, result: { entry_id: "finto_cal" } }); }
      if (!fl[1]) return ris({ type: "form", flow_id: "flusso1", handler: "local_todo", step_id: "user", data_schema: [{ name: "todo_list_name", required: true, type: "string" }] });
      const nome = JSON.parse(o.body).todo_list_name, id = "todo." + nome.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      TODO[id] = []; TODO_F[id] = 127; ENT[id] = st("0", { friendly_name: nome, supported_features: 127 }); setTimeout(() => window.mockStati?.({ a: { [id]: ENT[id] } }), 700);
      return ris({ type: "create_entry", title: nome, result: { entry_id: "finto" } }); }
    /* 🧪 Casa 3D (0.8.17): planimetrie caricate (tenute in memoria) e lette con l'accesso; «demo.svg» è esempio/planimetria.svg */
    const c3 = String(url).match(/\/api\/nduja_dashboard\/casa3d\/(planimetria|file\/([\w.-]+))/);
    if (c3) return (async () => {
      const ris = (x, st = 200) => new Response(JSON.stringify(x), { status: st, headers: { "Content-Type": "application/json" } });
      if (!o?.headers?.Authorization) return ris({ message: "401" }, 401);
      if (c3[1] === "planimetria") {
        if (localStorage.getItem("mockNoAdmin")) return ris({ message: "solo gli amministratori" }, 403);
        const b = o.body; if (!b || typeof b.slice !== "function" || typeof b.size !== "number") return ris({ message: "?" }, 400);   // un Blob (anche dell'iframe)
        if (b.size > 10 * 1024 * 1024) return ris({ message: "troppo grande" }, 413);
        const h = new Uint8Array(await b.slice(0, 12).arrayBuffer()), ext = h[0] === 0xff && h[1] === 0xd8 ? "jpg" : h[0] === 0x89 && h[1] === 0x50 ? "png" : h[8] === 0x57 && h[9] === 0x45 ? "webp" : null;
        if (!ext) return ris({ message: "solo immagini JPG, PNG o WebP" }, 415);
        const nome = "casa-" + [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join("") + "." + ext;
        C3FILE.set(nome, b); console.log("CASA3D caricata", nome, b.size + " byte", b.type); return ris({ file: nome, byte: b.size });
      }
      const nome = c3[2];
      if (nome === "demo.svg") { const r = await fetch(IMG + "planimetria.svg"); return new Response(await r.blob(), { status: 200, headers: { "Content-Type": "image/svg+xml" } }); }
      return C3FILE.has(nome) ? new Response(C3FILE.get(nome), { status: 200, headers: { "Content-Type": C3FILE.get(nome).type || "image/png" } }) : new Response("", { status: 404 });
    })();
    /* 🌦️ foto della casa col meteo (0.8.32): caricate tenute in memoria; «demo.svg» è esempio/foto-casa.svg (un disegno: è una casa inventata) */
    const fc = String(url).match(/\/api\/nduja_dashboard\/fotocasa(?:\/file\/([\w.-]+))?$/);
    if (fc) return (async () => {
      const ris = (x, st = 200) => new Response(JSON.stringify(x), { status: st, headers: { "Content-Type": "application/json" } });
      if (!o?.headers?.Authorization) return ris({ message: "401" }, 401);
      if (!fc[1]) {
        if (localStorage.getItem("mockNoAdmin")) return ris({ message: "solo gli amministratori" }, 403);
        const b = o.body; if (!b || typeof b.slice !== "function") return ris({ message: "?" }, 400);
        const h = new Uint8Array(await b.slice(0, 4).arrayBuffer()); if (!(h[0] === 0xff && h[1] === 0xd8)) return ris({ message: "solo immagini JPG, PNG o WebP" }, 415);
        const nome = "foto-" + [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join("") + ".jpg";
        C3FILE.set(nome, b); console.log("FOTOCASA caricata", nome, b.size + " byte"); return ris({ file: nome, byte: b.size });
      }
      if (fc[1] === "demo.svg") { const r = await fetch(IMG + "foto-casa.svg"); return new Response(await r.blob(), { status: 200, headers: { "Content-Type": "image/svg+xml" } }); }
      return C3FILE.has(fc[1]) ? new Response(C3FILE.get(fc[1]), { status: 200, headers: { "Content-Type": "image/jpeg" } }) : new Response("", { status: 404 });
    })();
    /* piante (0.7.46): foto caricata con Image Upload (in prova l'indirizzo che torna non esiste: compare il disegno) */
    if (/\/api\/image\/upload$/.test(String(url))) { const f = o?.body?.get?.("file"); console.log("API UPLOAD", f?.type, f?.size, o?.headers?.Authorization ? "con token" : "SENZA TOKEN");
      if (localStorage.getItem("mockNoUpload")) return Promise.resolve(new Response("Only jpeg, png, and gif images are allowed", { status: 400 }));
      return Promise.resolve(new Response(JSON.stringify({ id: "f1nt0a5b6c7d8e9f", filesize: f?.size || 0, name: f?.name, content_type: f?.type, uploaded_at: new Date().toISOString() }), { status: 200, headers: { "Content-Type": "application/json" } })); }
    const mm = String(url).match(/\/api\/config\/(script|automation)\/config\/([\w-]+)/); if (!mm) return null;
    const [, tipo, id] = mm, eid = Object.keys(ENT).find(e => e.startsWith(tipo + ".") && ENT[e].a?.id === id) || tipo + "." + id, corpo = o?.body ? JSON.parse(o.body) : {};
    console.log("API", o?.method || "GET", url, o?.body || "");
    if (o?.method === "DELETE") { delete ENT[eid]; delete MOCK_CFG[eid]; setTimeout(() => window.mockStati?.({ r: [eid] }), 100); }
    else if (o?.method === "POST") { MOCK_CFG[eid] = corpo; ENT[eid] = st(ENT[eid] && tipo === "automation" ? ENT[eid].s : tipo === "script" ? "off" : "on", { ...(ENT[eid]?.a || {}), friendly_name: corpo.alias, id }); setTimeout(() => window.mockStati?.({ a: { [eid]: ENT[eid] } }), 300); }
    /* GET (0.7.48): la configurazione salvata in questa sessione, se c'è (scadenze controlla a quali telefoni scrive l'automazione) */
    else if (MOCK_CFG[eid] || (tipo === "automation" && AUTO_CFG[id])) return Promise.resolve(new Response(JSON.stringify(MOCK_CFG[eid] || AUTO_CFG[id]), { status: 200, headers: { "Content-Type": "application/json" } }));
    return Promise.resolve(new Response(JSON.stringify({ result: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } }));
  }
  /* assistente vocale (0.7.45): pipeline finte, conversation/process con un «cervello» di prova e assist_pipeline/run con l'audio
     che arriva come messaggi binari su conn.socket. mockNoAssist: Assist non c'è; mockAssistPref: id della pipeline predefinita;
     mockAssist = "muto" (non sente niente), "domanda" (risponde con una domanda: il microfono si riapre); mockAssistFrase: cosa «sente». */
  const PIPE = () => ({ preferred_pipeline: localStorage.getItem("mockAssistPref") || "pl_ha", pipelines: [
    { id: "pl_ha", name: "Home Assistant", language: "it", conversation_engine: "conversation.home_assistant", conversation_language: "it", stt_engine: "stt.faster_whisper", stt_language: "it", tts_engine: "tts.piper", tts_language: "it_IT", tts_voice: "it_IT-paola-medium", wake_word_entity: null },
    { id: "pl_gemini", name: "Gemini", language: "it", conversation_engine: "conversation.google_generative_ai", conversation_language: "*", stt_engine: "stt.home_assistant_cloud", stt_language: "it-IT", tts_engine: "tts.home_assistant_cloud", tts_language: "it-IT", tts_voice: "ElsaNeural" },
    { id: "pl_en", name: "English (text)", language: "en", conversation_engine: "conversation.home_assistant", conversation_language: "en", stt_engine: null, stt_language: null, tts_engine: null, tts_language: null, tts_voice: null }] });
  let CONV_N = 0;
  async function mockCervello(testo, lingua) {
    const x = String(testo).toLowerCase(), it = !/^en/.test(lingua || "it"), r = (speech, tipo = "action_done") => ({ response_type: tipo, language: lingua, data: { targets: [], success: [], failed: [] }, speech: { plain: { speech, extra_data: null } } });
    const ok = (L, speech) => ({ ...r(speech), data: { targets: [], success: L.map(id => ({ name: ENT[id].a.friendly_name, type: "entity", id })), failed: [] } });
    /* 0.8.35: le luci di una stanza («accendi le luci della cucina»), con l'elenco «success» come Home Assistant */
    const st = x.match(/(accend|spegn|turn on|turn off)\w*\s+(?:le |la |the )?(?:luc[ei]|lights?)\s+(?:del|della|dello|in|nel|nella|in the|of the)\s+([a-z]+)/);
    if (st) { const on = /accend|turn on/.test(st[1]), L = Object.keys(ENT).filter(id => id.startsWith("light.") && id.includes(st[2]) && ENT[id].s !== "unavailable");
      if (!L.length) return { ...r(it ? "Non trovo luci lì." : "No lights there.", "error"), data: { code: "no_valid_targets" } };
      await conn.sendMessagePromise({ type: "call_service", domain: "light", service: on ? "turn_on" : "turn_off", service_data: {}, target: { entity_id: L } });
      return ok(L, it ? `Ho ${on ? "acceso" : "spento"} ${L.length} luci.` : `Turned ${on ? "on" : "off"} ${L.length} lights.`); }
    if (/(spegn|turn off).*(luc|light)/.test(x)) { const L = Object.keys(ENT).filter(id => id.startsWith("light.") && ENT[id].s === "on");
      if (L.length) await conn.sendMessagePromise({ type: "call_service", domain: "light", service: "turn_off", service_data: {}, target: { entity_id: L } });
      return ok(L, it ? `Ho spento ${L.length} luci.` : `Turned off ${L.length} lights.`); }
    const tm = x.match(/temperatur\w*.*?(?:in|nel|nella|the)\s+([a-zà-ù ]+?)\??$/);
    if (tm) { const nome = tm[1].trim(), id = Object.keys(ENT).find(e => e.startsWith("sensor.temp_") && e.includes(nome.split(" ").pop()));
      return id ? r((it ? `In ${nome} ci sono ${String(ENT[id].s).replace(".", ",")} °C.` : `It's ${ENT[id].s} °C in the ${nome}.`), "query_answer") : r(it ? `Non trovo la temperatura di ${nome}.` : `No temperature for ${nome}.`, "error"); }
    const sp = x.match(/(?:aggiungi|add)\s+(.+?)\s+(?:alla|to)\s+(?:lista della |my )?(?:spesa|shopping list)/);
    if (sp) { await conn.sendMessagePromise({ type: "call_service", domain: "todo", service: "add_item", service_data: { item: sp[1][0].toUpperCase() + sp[1].slice(1) }, target: { entity_id: "todo.shopping_list" } }).catch(() => {});
      return r(it ? `Ho aggiunto ${sp[1]} alla lista della spesa.` : `Added ${sp[1]} to the shopping list.`); }
    if (/(apri|open)\b.*\b(cancello|gate)/.test(x)) { await conn.sendMessagePromise({ type: "call_service", domain: "cover", service: "open_cover", service_data: {}, target: { entity_id: "cover.cancello" } }).catch(() => {});
      return r(it ? "Apro il cancello." : "Opening the gate."); }
    if (/ore sono|what time/.test(x)) return r(new Date().toLocaleTimeString(it ? "it-IT" : "en-US", { hour: "2-digit", minute: "2-digit" }), "query_answer");
    return { ...r(it ? "Scusa, non ho capito." : "Sorry, I couldn't understand that.", "error"), data: { code: "no_intent_match" } };
  }
  /* ---- 🗣️ assistente (0.8.35, come assistente.py): regole, ricordi e comandi a tempo in mockAssistente; mockNoAssistente = Home Assistant non riavviato.
     assistente_chiedi mette in window.mockAssistChiedi l'ultima domanda con le istruzioni in più (extra_system_prompt) che il vero manderebbe all'IA.
     mockComandiX = quante volte più veloce passa il tempo dei comandi a tempo (60: un minuto in un secondo) ---- */
  const AS_EV = new Set(), AS_T = {};
  const asDati = () => { const d = JSON.parse(localStorage.getItem("mockAssistente") || "null") || {}; return { regole: d.regole || "", ricordi: d.ricordi || [], comandi: d.comandi || [] }; };
  const asSalva = d => { localStorage.setItem("mockAssistente", JSON.stringify(d)); setTimeout(() => AS_EV.forEach(cb => { try { cb({}); } catch (e) { console.error(e); } }), 20); };
  const asVista = d => ({ regole: d.regole, ricordi: d.ricordi, comandi: d.comandi.map(({ id, frase, quando, pipeline, chi }) => ({ id, frase, quando, pipeline, chi })) });
  const asIstr = d => { const R = d.regole.split("\n").map(x => x.trim()).filter(Boolean), M = d.ricordi;
    return [R.length ? "Regole della casa, da rispettare sempre quando comandi i dispositivi o rispondi:" + R.map(x => "\n- " + x).join("") : "",
      M.length ? "Cose da ricordare, dette da chi vive in casa (con la data):" + M.map(x => `\n- ${x.data}: ${x.testo}`).join("") : ""].filter(Boolean).join("\n\n"); };
  const asChi = () => localStorage.getItem("mockNoAdmin") ? "Anna Demo" : "Mario Demo";
  function asProgramma(c) {
    clearTimeout(AS_T[c.id]); const x = +(localStorage.getItem("mockComandiX") || 1);
    AS_T[c.id] = setTimeout(async () => { const d = asDati(); if (!d.comandi.some(y => y.id === c.id)) return;
      d.comandi = d.comandi.filter(y => y.id !== c.id); asSalva(d);
      const res = await mockCervello(c.frase, c.language || "it"); (window.mockComandiFatti = window.mockComandiFatti || []).push({ frase: c.frase, risposta: res.speech.plain.speech });
      console.log("COMANDO a tempo eseguito", c.frase, "→", res.speech.plain.speech); }, Math.max(50, (Date.parse(c.quando) - Date.now()) / x));
  }
  setTimeout(() => asDati().comandi.forEach(asProgramma), 500);
  async function mockAssistente(m) {
    if (localStorage.getItem("mockNoAssistente")) throw { code: "unknown_command", message: "Unknown command." };
    const d = asDati(), admin = !localStorage.getItem("mockNoAdmin"), cmd = m.type.split("/")[1].replace("assistente_", "");
    switch (cmd) {
      case "get": return asVista(d);
      case "regole": if (!admin) throw { code: "unauthorized", message: "Unauthorized" }; d.regole = String(m.regole || "").slice(0, 2000); asSalva(d); console.log("ASSISTENTE regole", JSON.stringify(d.regole)); return asVista(d);
      case "ricordo": {
        if (m.azione === "aggiungi") { if (d.ricordi.length >= 50) throw { code: "too_many", message: "max 50" };
          d.ricordi.push({ id: Math.random().toString(16).slice(2, 12), testo: m.testo, data: new Date().toISOString().slice(0, 10), chi: asChi() }); }
        else { const r = d.ricordi.find(x => x.id === m.ricordo); if (!r) throw { code: "not_found", message: m.ricordo };
          if (m.azione === "cambia") { if (!admin) throw { code: "unauthorized", message: "solo amministratori" }; r.testo = m.testo; } else d.ricordi = d.ricordi.filter(x => x !== r); }
        asSalva(d); console.log("ASSISTENTE ricordo", m.azione, JSON.stringify(d.ricordi)); return asVista(d); }
      case "chiedi": { const ia = m.agent_id && m.agent_id !== "conversation.home_assistant", extra = ia ? asIstr(d) : "";
        window.mockAssistChiedi = { msg: m, extra_system_prompt: extra }; console.log("ASSIST chiedi", JSON.stringify(m), "istruzioni:", JSON.stringify(extra));
        await new Promise(r => setTimeout(r, 400));
        return { response: await mockCervello(m.text, m.language), conversation_id: m.conversation_id || "conv" + (++CONV_N), continue_conversation: false, nduja_regole: extra ? "istruzioni" : "" }; }
      case "comando": {
        if (m.azione === "togli") { if (!d.comandi.some(c => c.id === m.comando)) throw { code: "not_found", message: m.comando }; clearTimeout(AS_T[m.comando]); d.comandi = d.comandi.filter(c => c.id !== m.comando); asSalva(d); return asVista(d); }
        const q = Date.parse(m.quando); if (!(q > Date.now()) || q - Date.now() > 7 * 864e5) throw { code: "invalid_time", message: "tra adesso e 7 giorni" };
        if (d.comandi.length >= 20) throw { code: "too_many", message: "max 20" };
        const c = { id: Math.random().toString(16).slice(2, 12), frase: m.frase, quando: new Date(q).toISOString(), agent_id: m.agent_id || null, language: m.language || null, pipeline: m.pipeline || "", chi: asChi() };
        d.comandi = [...d.comandi, c].sort((a, b) => a.quando < b.quando ? -1 : 1); asSalva(d); asProgramma(c); console.log("ASSISTENTE comando", JSON.stringify(c)); return { ...asVista(d), nuovo: c.id }; }
    }
    throw { code: "unknown_command", message: "Unknown command." };
  }
  /* ---- codice per aprire gli accessi (0.8.6): stessa logica di codice.py (hash con sale, attese crescenti per utente, avviso dal terzo errore) ---- */
  const CD_DEF = { on: false, solo: null, chiudi: false, sec: 30 };
  async function cdHash(codice, sale) {
    const sub = globalThis.crypto?.subtle;
    if (sub) { const k = await sub.importKey("raw", new TextEncoder().encode(codice), "PBKDF2", false, ["deriveBits"]);
      return [...new Uint8Array(await sub.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(sale), iterations: 20000 }, k, 256))].map(b => b.toString(16).padStart(2, "0")).join(""); }
    let h = 2166136261; for (let i = 0; i < 20000; i++) for (const c of sale + codice + i) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;   // pagina non sicura (casa di esempio su http): un hash semplice
    return h.toString(16);
  }
  async function mockCodice(m) {
    if (localStorage.getItem("mockNoCodice")) throw { code: "unknown_command", message: "Unknown command." };
    let C = JSON.parse(localStorage.getItem("mockCodiceDati") || "null");
    const demo = localStorage.getItem("mockCodiceDemo");
    if (!C) { C = { segreto: null, cfg: { ...CD_DEF }, tentativi: {}, avviso: null };
      if (demo) { const sale = Math.random().toString(36).slice(2); C.segreto = { sale, hash: await cdHash(demo, sale) }; C.cfg = { ...CD_DEF, on: true, ...JSON.parse(localStorage.getItem("mockCodiceCfg") || "{}") }; } }
    const uid = localStorage.getItem("mockNoAdmin") ? "u2" : "u1", chi = uid === "u2" ? "Anna Demo" : "Mario Demo", adesso = Date.now() / 1000;
    const salva = () => localStorage.setItem("mockCodiceDati", JSON.stringify(C));
    const attesa = () => Math.max(0, Math.round((C.tentativi[uid]?.fino || 0) - adesso));
    const stato = () => ({ impostato: !!C.segreto, cfg: C.segreto ? { ...CD_DEF, ...C.cfg } : { ...CD_DEF }, attesa: attesa(), ...(C.segreto && C.avviso ? { avviso: C.avviso } : {}) });
    const admin = () => { if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" }; };
    const verifica = async codice => {
      if (!C.segreto) return { ok: true };
      if (attesa() > 0) return { ok: false, attesa: attesa() };
      if (/^\d{4,8}$/.test(codice || "") && await cdHash(codice, C.segreto.sale) === C.segreto.hash) { delete C.tentativi[uid]; salva(); return { ok: true }; }
      const t = C.tentativi[uid] = { n: (C.tentativi[uid]?.n || 0) + 1 }; t.fino = adesso + (t.n < 3 ? 0 : Math.min(900, 30 * 2 ** (t.n - 3)));
      if (t.n >= 3) C.avviso = { n: t.n, quando: new Date().toISOString(), chi };
      salva(); console.log("CODICE sbagliato", t.n); return { ok: false, attesa: attesa(), errori: t.n };
    };
    const no = r => { throw { code: "codice_sbagliato", message: "attesa=" + (r.attesa || 0) }; };
    salva();
    switch (m.type.split("/")[1]) {
      case "codice_stato": return stato();
      case "codice_verifica": await new Promise(r => setTimeout(r, 250)); return verifica(m.codice);
      case "codice_imposta": { admin(); const cera = !!C.segreto; if (cera) { const r = await verifica(m.vecchio); if (!r.ok) no(r); }
        if (m.codice) { const sale = Math.random().toString(36).slice(2); C.segreto = { sale, hash: await cdHash(m.codice, sale) }; C.cfg = { ...CD_DEF, ...C.cfg, ...(cera ? {} : { on: true }), ...(m.cfg || {}) }; }
        else { C.segreto = null; C.cfg = { ...CD_DEF }; C.avviso = null; }
        C.tentativi = {}; salva(); console.log("CODICE imposta", JSON.stringify(stato())); return stato(); }
      case "codice_config": { admin(); if (!C.segreto) throw { code: "nessun_codice", message: "no code" }; const r = await verifica(m.codice); if (!r.ok) no(r);
        C.cfg = { ...CD_DEF, ...C.cfg, ...m.cfg }; salva(); console.log("CODICE config", JSON.stringify(C.cfg)); return stato(); }
      case "codice_avviso_letto": admin(); C.avviso = null; salva(); return { ok: true };
    }
  }
  /* voce finta della risposta: un breve suono generato qui (WAV) */
  const VOCE_FINTA = (() => { const sr = 16000, n = sr * 0.9, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / sr * 2 * Math.PI * (330 + 60 * Math.sin(i / sr * 9))) * 5000 * Math.min(1, i / 800, (n - i) / 800), true);
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" })); })();
  let RUN = null;
  window.mockAssistLog = [];
  function assistRun(cb, m) {
    if (localStorage.getItem("mockNoAssist")) return Promise.reject({ code: "unknown_command", message: "Unknown command." });
    const P = PIPE().pipelines.find(p => p.id === m.pipeline);
    if (!P) return Promise.reject({ code: "pipeline-not-found", message: "Pipeline not found" });
    const ev = (type, data = {}) => { if (RUN === run) cb({ type, data, timestamp: new Date().toISOString() }); };
    const conv = m.conversation_id || "conv" + (++CONV_N), modo = localStorage.getItem("mockAssist") || "";
    const run = RUN = { byte: 0, pezzi: 0, fine: false, vad: false, ev };
    window.mockAssistLog.push({ msg: m, run });
    console.log("ASSIST run", JSON.stringify(m));
    run.dopoFine = async () => {
      if (modo === "muto" && m.start_stage !== "intent") return ev("error", { code: "stt-no-text-recognized", message: "No text recognized" });
      const frase = m.start_stage === "intent" ? m.input?.text || "" : localStorage.getItem("mockAssistFrase") || "spegni tutte le luci";
      if (m.start_stage !== "intent") ev("stt-end", { stt_output: { text: frase } });
      if (m.end_stage === "stt") return ev("run-end");   // codice per aprire (0.8.6): la plancia manda la frase dopo
      ev("intent-start", { engine: P.conversation_engine, language: P.language, intent_input: frase, conversation_id: conv });
      let res = await mockCervello(frase, P.language), domanda = modo === "domanda";
      if (domanda) res = { ...res, speech: { plain: { speech: "Fatto. Vuoi che spenga anche la TV?" } } };
      if (P.id === "pl_gemini") for (const pz of res.speech.plain.speech.match(/.{1,6}/g)) { ev("intent-progress", { chat_log_delta: { content: pz } }); await new Promise(r => setTimeout(r, 120)); }
      ev("intent-end", { intent_output: { response: res, conversation_id: conv, continue_conversation: domanda } });
      if (m.end_stage === "tts") { ev("tts-start", { engine: P.tts_engine, language: P.tts_language, voice: P.tts_voice, tts_input: res.speech.plain.speech });
        await new Promise(r => setTimeout(r, 300)); ev("tts-end", { tts_output: { media_id: "media-source://tts/finto", url: VOCE_FINTA, mime_type: "audio/wav" } }); }
      ev("run-end");
    };
    if (m.start_stage === "tts") { setTimeout(async () => { ev("run-start", { pipeline: P.id, language: P.language, runner_data: { timeout: 300 } });   // 0.8.35: solo la voce di una risposta già scritta
        ev("tts-start", { engine: P.tts_engine, tts_input: m.input?.text || "" }); await new Promise(r => setTimeout(r, 200));
        ev("tts-end", { tts_output: { media_id: "media-source://tts/finto", url: VOCE_FINTA, mime_type: "audio/wav" } }); ev("run-end"); }, 60);
      return Promise.resolve(() => { if (RUN === run) RUN = null; }); }
    if (m.start_stage === "intent") { setTimeout(() => { ev("run-start", { pipeline: P.id, language: P.language, conversation_id: conv, runner_data: { timeout: 300 } }); run.dopoFine(); }, 80);
      return Promise.resolve(() => { console.log("ASSIST unsub"); if (RUN === run) RUN = null; }); }
    setTimeout(() => { ev("run-start", { pipeline: P.id, language: P.language, conversation_id: conv, runner_data: { stt_binary_handler_id: 7, timeout: 300 } }); ev("stt-start", { engine: P.stt_engine, metadata: { language: P.stt_language, sample_rate: 16000, channel: 1, bit_rate: 16, codec: "pcm", format: "wav" } }); }, 80);
    return Promise.resolve(() => { console.log("ASSIST unsub"); if (RUN === run) RUN = null; });
  }
  /* audio binario: [7, ...PCM 16 bit]; dopo circa 2,5 s di «voce» Home Assistant capirebbe che hai finito (stt-vad-end) */
  const SOCKET = { readyState: 1, send(b) {
    const run = RUN; if (!run) return console.log("ASSIST audio senza corsa");
    if (!ArrayBuffer.isView(b) || b.BYTES_PER_ELEMENT !== 1 || b[0] !== 7) return console.log("ASSIST audio sbagliato", b?.[0]);   // (Uint8Array di un altro frame: niente instanceof)
    if (b.length === 1) { if (!run.fine) { run.fine = true; console.log("ASSIST fine audio", run.byte, "byte in", run.pezzi, "pezzi"); setTimeout(run.dopoFine, 250); } return; }
    run.byte += b.length - 1; run.pezzi++;
    if (!run.vad && run.byte > 16000 * 2 * 0.3) { run.vad = true; run.ev("stt-vad-start", { timestamp: 300 }); }
    if (run.byte > 16000 * 2 * 2.5 && !run.vadFine && !localStorage.getItem("mockAssistLungo")) { run.vadFine = true; run.ev("stt-vad-end", { timestamp: 2500 }); }
  } };
  /* energia che cambia (0.7.52): con mockEnVivo ogni 3 secondi produzione, consumo, batteria (anche la %) e rete si muovono come dal vero
     (casa = sole + rete + batteria; il sole va su e giù, la casa ha i suoi picchi, la batteria carica quando avanza e scarica quando manca) */
  if (localStorage.getItem("mockEnVivo")) { let k = 0; setInterval(() => { k++;
    const sol = Math.max(0, 4200 + 1400 * Math.sin(k / 6) + 300 * Math.sin(k * 1.7)), casa = 900 + 700 * Math.abs(Math.sin(k / 4)) + (k % 9 < 3 ? 1800 : 0);
    const soc = Math.max(5, Math.min(100, +ENT["sensor.battery_soc"].s + (sol > casa ? .4 : -.4))), bat = soc >= 100 ? 0 : sol > casa ? -Math.min(1500, sol - casa) : Math.min(1200, casa - sol), rete = Math.round(casa - sol - bat);
    const v = { "sensor.inverter_pv1_power": String(Math.round(sol * .43)), "sensor.inverter_pv2_power": (sol * .34 / 1000).toFixed(2), "sensor.inverter_pv3_power": String(Math.round(sol * .23)),
      "sensor.battery_power": String(Math.round(bat)), "sensor.grid_power": String(rete), "sensor.battery_soc": soc.toFixed(1), "sensor.lavatrice_power": String(Math.round(300 + 500 * Math.abs(Math.sin(k / 3)))) };
    const c = {}; for (const [id, x] of Object.entries(v)) if (ENT[id]) { ENT[id].s = x; c[id] = { "+": { s: x, lc: Date.now() / 1000 } }; } window.mockStati?.({ c }); }, 3000); }
  /* copie di sicurezza (0.7.63): come copie.py, in mockCopie. All'avvio di una versione nuova (mockVersione) la copia «prima dell'aggiornamento»;
     mockCopiaGiorno() fa la copia di ogni giorno; mockCopieOre(n) sposta indietro di n ore le date delle copie (per provare l'elenco) */
  /* versione: quella vera della plancia (O.versione, da esempio.js o da host.html che la legge dal manifest); mockVersione per provare un aggiornamento */
  const VER = localStorage.getItem("mockVersione") || O.versione || "";
  /* l'IA finta del riassunto (0.7.67): un testo di prova nella lingua delle istruzioni, con quello che trova nei dati */
  /* 🚨 foto di movimento con la casa vuota (0.8.31): come movimento.py (pausa per sensore, foto nei media, descrizione dell'IA finta, tieni / butta / vista).
     Con mockMovimento in LS ci sono già due foto da guardare; window.mockMov(sensore, camera) le fa scattare come l'automazione. */
  const MOV_ULT = {};
  const movCasa = () => { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"); return [C, C.movimento || { rev: 0, dati: { foto: [] } }]; };
  function movSalva(C, x, foto) { C.movimento = { rev: x.rev + 1, dati: { ...x.dati, foto: foto.slice(0, 30) } }; localStorage.setItem("mockCasa", JSON.stringify(C)); setTimeout(() => window.mockCasaEv?.({ sezione: "movimento", rev: x.rev + 1 }), 30); }
  const movTs = q => { const p2 = n => String(n).padStart(2, "0"); return `${q.getFullYear()}${p2(q.getMonth() + 1)}${p2(q.getDate())}-${p2(q.getHours())}${p2(q.getMinutes())}${p2(q.getSeconds())}`; };
  const MOV_IA = { gatto: ["Un gatto nero attraversa il corridoio vicino alla porta d'ingresso. Non si vedono persone e la porta è chiusa.", "A black cat walks across the hallway near the front door. No people are visible and the door is closed."],
    persona: ["Una persona con una giacca scura è in piedi vicino alla porta d'ingresso e guarda verso la finestra. La luce del corridoio è spenta.", "A person in a dark jacket is standing near the front door, looking towards the window. The hallway light is off."] };
  async function mockFotoMov(d) {
    const c = LAYOUT.movimento || {}, pausa = (c.pausa === 0 ? 0 : +c.pausa >= 1 ? +c.pausa : 2) * 60e3;
    if (Date.now() - (MOV_ULT[d.sensore] ?? -1e13) < pausa) return { presto: true, id: "", immagine: "", descrizione: "", errore: "" };
    MOV_ULT[d.sensore] = Date.now();
    const cam = d.camera && ENT[d.camera] ? d.camera : "", q = new Date(), file = cam ? cam.split(".")[1] + "_" + movTs(q) + ".jpg" : "";
    const v = { id: file || "t" + Date.now(), file, dove: cam ? "nuove" : "", media: cam ? "media-source://media_source/local/nduja/movimento/" + file : "", mime: cam ? "image/jpeg" : "",
      sensore: d.sensore, camera: cam, quando: q.toISOString().replace(/\.\d+Z$/, "+00:00"), descrizione: "", errore: "", vista: false };
    const ia = ENT["ai_task.gemini_finto"] && (+ENT["ai_task.gemini_finto"].a.supported_features & 2) && !localStorage.getItem("mockNoAI") && c.noIA !== true;
    if (cam && ia) { await new Promise(r => setTimeout(r, +(localStorage.getItem("mockIARitardo") || 900))); const k = localStorage.getItem("mockMovIA") || "gatto";
      if (k === "errore") v.errore = "Error generating content: 429 RESOURCE_EXHAUSTED"; else v.descrizione = (MOV_IA[k] || MOV_IA.gatto)[localStorage.getItem("mockLang") === "en" ? 1 : 0]; }
    const [C, x] = movCasa(); movSalva(C, x, [v, ...(x.dati.foto || [])]);
    console.log("MOV foto", JSON.stringify(v));
    return { presto: false, id: v.id, foto: !!file, immagine: cam ? "/media/local/nduja/movimento/" + file : "", descrizione: v.descrizione, errore: v.errore, camera: cam, sensore: d.sensore, quando: v.quando };
  }
  function mockSceltaMov(d) {
    const [C, x] = movCasa(); let L = x.dati.foto || [];
    if (d.azione === "vista" && !d.id) L = L.map(v => ({ ...v, vista: true }));
    else { if (!L.some(y => y.id === d.id)) throw { code: "service_validation_error", message: "foto " + d.id + " non trovata (forse già buttata)" };
      if (d.azione === "tieni") L = L.map(y => y.id === d.id ? { ...y, dove: "tenute", media: "media-source://media_source/local/nduja/telecamere/" + y.file, vista: true } : y);
      else if (d.azione === "butta") L = L.filter(y => y.id !== d.id); else L = L.map(y => y.id === d.id ? { ...y, vista: true } : y); }
    movSalva(C, x, L); console.log("MOV scelta", d.azione, d.id || "tutte"); return { ok: true };
  }
  window.mockMov = (sensore, camera = "") => mockFotoMov({ sensore, camera });
  /* 📬 posta (0.8.38): come posta.py (servizio nduja_dashboard.posta, sezione «posta», sensor.nduja_posta). window.mockPosta("arrivata" | "ritirata") */
  function postaSensore(d) { return st(d?.stato === "arrivata" ? "arrivata" : "vuota", { friendly_name: "'Nduja · posta", icon: "mdi:mailbox", device_class: "enum", options: ["arrivata", "vuota"],
    arrivata_alle: d?.arrivata || null, ritirata_alle: d?.ritirata || null, da: d?.da || "", volte: d?.volte || 0 }, 0); }
  function mockPosta(azione, da = "") {
    const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.posta || { rev: 0, dati: {} }, d = { ...x.dati }, ora = new Date().toISOString(), L = (d.storia || []).slice();
    if (azione === "arrivata") { if (d.stato === "arrivata") { d.volte = (d.volte || 1) + 1; if (L[0]) L[0] = { ...L[0], v: d.volte }; } else { Object.assign(d, { stato: "arrivata", arrivata: ora, volte: 1, ritirata: null, da }); L.unshift({ a: ora, v: 1 }); } }
    else if (d.stato === "arrivata") { if (L[0] && !L[0].r) L[0] = { ...L[0], r: ora, d: da }; Object.assign(d, { stato: "vuota", ritirata: ora, da }); }
    d.storia = L.slice(0, 20); C.posta = { rev: x.rev + 1, dati: d }; localStorage.setItem("mockCasa", JSON.stringify(C)); console.log("POSTA", azione, da);
    ENT["sensor.nduja_posta"] = postaSensore(d);
    setTimeout(() => { window.mockStati?.({ a: { "sensor.nduja_posta": ENT["sensor.nduja_posta"] } }); window.mockCasaEv?.({ sezione: "posta", rev: x.rev + 1 }); }, 30);
    return { stato: d.stato || "vuota", arrivata: d.arrivata || null, ritirata: d.ritirata || null, volte: d.volte || 0 };
  }
  window.mockPosta = mockPosta;
  if (localStorage.getItem("mockPosta")) { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}");
    if (!C.posta) { const q = k => new Date(Date.now() - k * 60e3).toISOString(), arr = localStorage.getItem("mockPosta") === "arrivata";
      const storia = [{ a: q(26 * 60 + 18), r: q(24 * 60 + 5), d: "Anna Demo", v: 1 }, { a: q(3 * 1440 + 200), r: q(3 * 1440 + 90), d: "sensore", v: 1 }];
      C.posta = { rev: 1, dati: arr ? { stato: "arrivata", arrivata: q(25), volte: 2, ritirata: null, da: "sensore", storia: [{ a: q(25), v: 2 }, ...storia] } : { stato: "vuota", arrivata: storia[0].a, volte: 1, ritirata: storia[0].r, da: "Anna Demo", storia } };
      localStorage.setItem("mockCasa", JSON.stringify(C)); }
    ENT["sensor.nduja_posta"] = postaSensore(C.posta.dati); }
  if (localStorage.getItem("mockMovimento")) { const [C, x] = movCasa(); if (!(x.dati.foto || []).length) { const q1 = new Date(Date.now() - 47 * 60e3), q2 = new Date(Date.now() - 12 * 60e3);
    C.movimento = { rev: 1, dati: { foto: [
      { id: "porta_ingresso_" + movTs(q2) + ".jpg", file: "porta_ingresso_" + movTs(q2) + ".jpg", dove: "nuove", media: "media-source://media_source/local/nduja/movimento/porta_ingresso_" + movTs(q2) + ".jpg", mime: "image/jpeg",
        sensore: "binary_sensor.movimento_corridoio_occupancy", camera: "camera.porta_ingresso", quando: q2.toISOString(), descrizione: MOV_IA.gatto[localStorage.getItem("mockLang") === "en" ? 1 : 0], errore: "", vista: false },
      { id: "t" + q1.getTime(), file: "", dove: "", media: "", mime: "", sensore: "binary_sensor.movimento_ingresso", camera: "", quando: q1.toISOString(), descrizione: "", errore: "", vista: false }] } };
    localStorage.setItem("mockCasa", JSON.stringify(C)); } }
  async function iaFinta(m) {
    const D = m.service_data || {}, msg = String(D.instructions || D.text || ""), it = /Scrivi in italiano/.test(msg) || !/Write in English/.test(msg);
    (window.mockIA = window.mockIA || []).push({ servizio: m.domain + "." + m.service, dati: JSON.parse(JSON.stringify(D)) }); console.log("IA", m.domain + "." + m.service, msg.length + " caratteri", D.attachments ? "allegati: " + D.attachments.map(a => a.media_content_id).join(", ") : "");
    await new Promise(r => setTimeout(r, +(localStorage.getItem("mockIARitardo") || 900)));
    const err = localStorage.getItem("mockIAErr");
    /* «✨ Cosa vede?» (0.8.2): con l'immagine di una telecamera allegata risponde con una descrizione inventata (con **grassetto**, che la plancia toglie) */
    const cam = (D.attachments || []).map(a => String(a.media_content_id || "")).find(x => x.startsWith("media-source://camera/") || x.startsWith("media-source://media_source/local/nduja/telecamere/"));
    if (cam && m.domain === "ai_task" && !err) {
      if (!(+ENT[D.entity_id]?.a.supported_features & 2)) throw { code: "home_assistant_error", message: "AI Task entity does not support attachments" };
      const c = cam.split("/").pop(), cancello = /cancello|garage/.test(c);
      /* foto salvata da cam_foto (0.8.11): l'Arlo con la foto vecchia del movimento descrive la persona, con quella nuova il cancello vuoto */
      const ff = window.mockCamFoto?.[c];
      if (ff && !ff.nuova) return { response: { conversation_id: "ia" + Date.now(), data: !/in English/.test(msg)
        ? "C'è **una persona** in piedi davanti al cancello chiuso, di giorno; vicino al pilastro di destra c'è un pacco." : "There's **a person** standing in front of the closed gate, in daylight; there's a parcel next to the right pillar." } };
      if (ff && /arlo/.test(c)) return { response: { conversation_id: "ia" + Date.now(), data: !/in English/.test(msg)
        ? "È sera: il cancello è chiuso e davanti **non c'è nessuno**. La luce del pilastro di sinistra è accesa e non noto niente di insolito." : "It's evening: the gate is closed and **nobody** is in front of it. The light on the left pillar is on and nothing looks unusual." } };
      return { response: { conversation_id: "ia" + Date.now(), data: !/in English/.test(msg)
        ? (cancello ? "Si vede il vialetto davanti al cancello, chiuso, con la luce notturna accesa. **Nessuna persona** né veicolo in movimento; c'è un pacco appoggiato vicino al pilastro di sinistra." : "Si vede la zona davanti alla porta, ben illuminata. Non ci sono persone né animali; la porta sembra chiusa e non noto niente di insolito.")
        : (cancello ? "The driveway in front of the gate is visible, the gate is closed and the night light is on. **No people** or moving vehicles; there's a parcel left next to the left pillar." : "The area in front of the door is visible and well lit. No people or animals; the door looks closed and nothing unusual.") } };
    }
    if (err === "chiave") throw { code: "home_assistant_error", message: "Error generating content: 400 API key expired. Please renew the API key." };
    if (err === "limite") throw { code: "home_assistant_error", message: "Error generating content: 429 RESOURCE_EXHAUSTED. You exceeded your current quota." };
    const r = (re, a, b) => re.test(msg) ? a : b;
    const tx = err === "vuoto" ? "" : it
      ? "☀️ **Oggi** pioggia al mattino e schiarite nel pomeriggio, domani sole: prendi l'ombrello se esci presto. " + r(/CO2 alta/, "🏠 In corridoio la CO2 è alta: apri la finestra per dieci minuti. ", "🏠 L'aria in casa è buona. ") + r(/ha finito/, "🔔 La lavatrice ha finito: ricordati di stendere.", "🔔 Nessun avviso importante.")
      : "☀️ **Today** rain in the morning, clearing up in the afternoon, sunny tomorrow: take an umbrella if you leave early. " + r(/high CO2/, "🏠 CO2 is high in the hallway: open the window for ten minutes. ", "🏠 The air at home is good. ") + r(/is done/, "🔔 The washing machine is done: remember to hang it out.", "🔔 No important alerts.");
    if (m.domain === "ai_task") return { response: { conversation_id: "ia" + Date.now(), data: tx } };
    return { response: { response: { response_type: "action_done", speech: { plain: { speech: tx, extra_data: null } }, language: it ? "it" : "en", data: { targets: [], success: [], failed: [] } }, conversation_id: "ia" + Date.now(), continue_conversation: false } };
  }
  /* 🧪 Casa 3D: il disegno del finto Home Assistant (mockCasa3d, o la casa di esempio con mockCasa3dDemo) */
  const c3leggi = () => JSON.parse(localStorage.getItem("mockCasa3d") || "null") || (localStorage.getItem("mockCasa3dDemo") ? { rev: 1, dati: CASA3D_DEMO() } : { rev: 0, dati: {} });
  /* la risposta finta dell'IA per esempio/planimetria.svg ritagliata come nella casa di esempio (40,20 → 1460,1130): millesimi, con qualche
     centimetro di errore (come un'IA vera) e i nomi in maiuscolo come sulla pianta */
  function iaBozza(v, it) {
    if (v === "rotta") return "Ecco le stanze: soggiorno, cucina… (non riesco a dare le coordinate)";
    if (v === "vuota") return JSON.stringify({ stanze: [], porte: [], finestre: [], quota: null });
    const px = v === "pixel", W = 1420, H = 1110, rumore = (i => () => ((i = (i * 9301 + 49297) % 233280) / 233280 - .5) * 7)(7);
    /* «pixel»: un'IA che risponde in pixel dell'immagine mandata (qui 1420 × 1110, la planimetria ritagliata) invece che in millesimi */
    const N = (x, y) => px ? [Math.round(x * 100 + 100 - 40 + rumore()), Math.round(y * 100 + 100 - 20 + rumore())] : [Math.round((x * 100 + 100 - 40) / W * 1000 + rumore()), Math.round((y * 100 + 100 - 20) / H * 1000 + rumore())];
    const R = (n, x0, y0, x1, y1) => ({ nome: n, punti: [N(x0, y0), N(x1, y0), N(x1, y1), N(x0, y1)] });
    const A = (x, y, w) => { const p = N(x, y); return { x: p[0], y: p[1], larghezza: Math.round(px ? w * 100 : w * 100 / W * 1000) }; };
    return "```json\n" + JSON.stringify({
      stanze: [R(it ? "SOGGIORNO" : "LIVING ROOM", 0, 0, 6, 5.6), R(it ? "Cucina" : "Kitchen", 6, 0, 10.2, 4.4), R(it ? "Lavanderia" : "Laundry", 10.2, 0, 13, 4.4), R(it ? "Disimpegno" : "Hallway", 6, 4.4, 13, 5.6),
        R(it ? "Camera" : "Bedroom", 0, 5.6, 5.2, 10), R(it ? "Bagno" : "Bathroom", 5.2, 5.6, 8, 10), R(it ? "Studio" : "Study", 8, 5.6, 13, 10)],
      porte: [A(0, 2.8, 1), A(6, 3.2, .8), A(6, 5, .8), A(9, 4.4, .8), A(11, 4.4, .8), A(4.2, 5.6, .8), A(7, 5.6, .7), A(9, 5.6, .8)],
      finestre: [A(3, 0, 1.6), A(8.1, 0, 1.2), A(13, 2.2, .8), A(2.6, 10, 1.4), A(0, 7.8, 1), A(6.6, 10, .6), A(10.5, 10, 1.4), A(13, 7.8, 1)],
      quota: { da: N(6, -.4), a: N(10.2, -.4), metri: 4.2 } }) + "\n```";
  }
  const COPIE_ESCLUSE = ["pause", "irrigazione", "riassunto", "garage", "posta"], COPIE_ULTIME = 10, COPIE_VERSIONI = 3;
  const copieLeggi = () => { const d = JSON.parse(localStorage.getItem("mockCopie") || "{}"); return { versione: d.versione ?? null, copie: d.copie || [], dati: d.dati || {}, chi: d.chi || [] }; };
  const copieScrivi = d => localStorage.setItem("mockCopie", JSON.stringify(d));
  const ordJ = x => Array.isArray(x) ? x.map(ordJ) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordJ(x[k])])) : x;
  const istantanea = () => { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), c3 = c3leggi().dati;
    return { layout: JSON.parse(JSON.stringify(LAYOUT || {})), casa: Object.fromEntries(Object.entries(C).filter(([k]) => !COPIE_ESCLUSE.includes(k)).map(([k, v]) => [k, v.dati || {}])),
      ...(c3?.piani && Object.keys(c3.piani).length ? { casa3d: JSON.parse(JSON.stringify(c3)) } : {}) }; };
  const impronta = j => { let a = 5381, b = 52711; for (let i = 0; i < j.length; i++) { const c = j.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(16) + (b >>> 0).toString(16); };
  async function compresso(j) { try { const r = new Blob([j]).stream().pipeThrough(new CompressionStream("deflate")); return (await new Response(r).arrayBuffer()).byteLength; } catch { return j.length; } }
  function copiePota(d) {
    const tieni = new Set(d.copie.slice(0, COPIE_ULTIME).map(c => c.id)), viste = [];
    for (const c of d.copie) { const v = c.versione || ""; if (viste.includes(v)) continue; viste.push(v); if (viste.length > COPIE_VERSIONI) break; tieni.add(c.id); }
    d.copie = d.copie.filter(c => tieni.has(c.id));
    const usati = new Set(d.copie.map(c => c.h)); for (const h of Object.keys(d.dati)) if (!usati.has(h)) delete d.dati[h];
  }
  async function copiaCrea(motivo, param = {}, chi = null, versione = VER, sempre = false) {
    const d = copieLeggi(), snap = istantanea(), j = JSON.stringify(ordJ(snap)), h = impronta(j);
    if (d.copie[0]?.h === h && !sempre) return d.copie[0];
    if (!d.copie.length && !Object.keys(snap.layout).length && !Object.values(snap.casa).some(v => Object.keys(v).length)) return null;
    if (!d.dati[h]) d.dati[h] = { j, byte: await compresso(j), grezzi: new Blob([j]).size };
    const c = { id: Math.random().toString(16).slice(2, 14), ts: new Date().toISOString().slice(0, 19) + "+00:00", motivo, param: param || {}, chi, versione, h };
    d.copie.unshift(c); d.chi = []; copiePota(d); copieScrivi(d); console.log("COPIA", motivo, JSON.stringify(param || {}), chi || ""); return c;
  }
  const copieChi = () => { const d = copieLeggi(), n = localStorage.getItem("mockNoAdmin") ? "Anna Demo" : "Mario Demo"; if (!d.chi.includes(n)) { d.chi.push(n); copieScrivi(d); } };
  let copieAvviate = null;
  const copieAvvio = () => copieAvviate || (copieAvviate = (async () => { const d = copieLeggi(); if (d.versione !== VER) { await copiaCrea("aggiornamento", { da: d.versione, a: VER }, null, d.versione || "", true); const e = copieLeggi(); e.versione = VER; copieScrivi(e); } })());
  window.mockCopiaGiorno = () => copiaCrea("giorno", null, copieLeggi().chi.join(", ") || null);
  window.mockCopieOre = n => { const d = copieLeggi(); d.copie.forEach((c, i) => { c.ts = new Date(new Date(c.ts).getTime() - (n + i * 7) * 36e5).toISOString().slice(0, 19) + "+00:00"; }); copieScrivi(d); };
  async function mockCopie(m) {
    const io = localStorage.getItem("mockNoAdmin") ? null : "Mario Demo";
    if (!io) throw { code: "unauthorized", message: "Unauthorized" };
    await copieAvvio();
    const d = copieLeggi(), trova = id => d.copie.find(c => c.id === id);
    switch (m.type.split("/")[1]) {
      case "copie_lista": { const recenti = new Set(d.copie.slice(0, COPIE_ULTIME).map(c => c.id));
        return { copie: d.copie.map(({ h, ...c }) => ({ ...c, byte: d.dati[h]?.byte || 0, grezzi: d.dati[h]?.grezzi || 0, tenuta: !recenti.has(c.id) })),
          byte: Object.values(d.dati).reduce((a, x) => a + x.byte, 0), ultime: COPIE_ULTIME, versioni: COPIE_VERSIONI, versione: VER }; }
      case "copie_crea": { console.log("COPIA chiesta", m.motivo); const c = await copiaCrea(m.motivo, null, io); return { id: c?.id || null }; }
      case "copie_get": { const c = trova(m.copia); if (!c) throw { code: "not_found", message: m.copia }; const { h, ...x } = c; return { ...x, ...JSON.parse(d.dati[h].j) }; }
      case "copie_elimina": { if (!trova(m.copia)) throw { code: "not_found", message: m.copia }; d.copie = d.copie.filter(c => c.id !== m.copia); copiePota(d); copieScrivi(d); console.log("COPIA elimina", m.copia); return { ok: true }; }
      case "copie_ripristina": {
        let snap, motivo, param;
        if (m.copia) { const c = trova(m.copia); if (!c) throw { code: "not_found", message: m.copia }; snap = JSON.parse(d.dati[c.h].j); motivo = "ripristino"; param = { ts: c.ts }; }
        else { snap = m.dati; motivo = "importa"; param = {}; }
        if (!snap || typeof snap.layout !== "object" || Array.isArray(snap.layout)) throw { code: "invalid_format", message: "dati non validi: layout" };
        const prima = await copiaCrea(motivo, param, io, VER, true);
        LAYOUT = JSON.parse(JSON.stringify(snap.layout)); localStorage.setItem("mockLayout", JSON.stringify(LAYOUT));
        const cambiate = [];
        if (snap.casa) { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}");
          for (const k of [...new Set([...Object.keys(snap.casa), ...Object.keys(C)])].sort()) { if (COPIE_ESCLUSE.includes(k)) continue;
            const nuovi = snap.casa[k] || {}, x = C[k] || { rev: 0, dati: {} };
            if (JSON.stringify(ordJ(x.dati || {})) === JSON.stringify(ordJ(nuovi))) continue;
            C[k] = { rev: x.rev + 1, dati: JSON.parse(JSON.stringify(nuovi)) }; cambiate.push(k); }
          localStorage.setItem("mockCasa", JSON.stringify(C));
          cambiate.forEach(k => setTimeout(() => window.mockCasaEv?.({ sezione: k, rev: C[k].rev }), 30)); }
        if (snap.casa3d && JSON.stringify(ordJ(snap.casa3d)) !== JSON.stringify(ordJ(c3leggi().dati))) { const x = c3leggi(), C3 = { rev: x.rev + 1, dati: JSON.parse(JSON.stringify(snap.casa3d)) };
          localStorage.setItem("mockCasa3d", JSON.stringify(C3)); cambiate.push("casa3d"); setTimeout(() => window.mockCasa3dEv?.({ rev: C3.rev }), 30); }
        console.log("COPIA ripristina", m.copia || "file", JSON.stringify(cambiate)); return { ok: true, prima: prima?.id || null, casa: cambiate };
      }
    }
    throw { code: "unknown_command", message: "Unknown command." };
  }
  /* 🛟 backup di Home Assistant (0.8.9, #15): i comandi di homeassistant/components/backup/websocket.py, con risposte inventate.
     LS mockBackup = "" (Supervisor, questo Home Assistant + Google Drive + una cartella di rete, ultimo backup stanotte) | "nogdrive" (senza Google Drive)
       | "core" (Home Assistant senza Supervisor: niente app né cartelle) | "fallito" (l'ultimo automatico non è riuscito) | "vecchio" (ultimo 11 giorni fa)
       | "incorso" (un backup sta caricando su Google Drive) | "nuovo" (backup automatici mai attivati) | "manca" (integrazione Backup assente).
     mockBackupKo = "1": «Fai un backup adesso» non riesce (caricamento su Google Drive). Ogni backup/config/update finisce in window.mockBackupLog. */
  const BKM = (() => {
    const modo = localStorage.getItem("mockBackup") || "", core = modo === "core", gd = !["nogdrive", "core"].includes(modo), H = 3600e3;
    const loc = core ? "backup.local" : "hassio.local", GD = "google_drive.01JDEMO0GDRIVE", NAS = "hassio.NAS_backup";
    const notte = (g, h = 3, m = 2) => { const d = new Date(); d.setDate(d.getDate() - g); d.setHours(h, m, 0, 0); return d; };
    const agenti = [{ agent_id: loc, name: "local" }, ...(core ? [] : [{ agent_id: NAS, name: "NAS_backup" }]), ...(gd ? [{ agent_id: GD, name: "casa.demo@example.com" }] : [])];
    const nuovo = modo === "nuovo", vecchio = modo === "vecchio" ? 11 : 0;
    const ultimo = nuovo ? null : notte(vecchio || (new Date().getHours() >= 4 ? 0 : 1)), tentato = modo === "fallito" ? new Date(ultimo.getTime() + 864e5) : ultimo;
    if (modo === "fallito" && tentato > Date.now()) { ultimo.setDate(ultimo.getDate() - 1); tentato.setDate(tentato.getDate() - 1); }
    const prossimo = (() => { const d = new Date(); d.setHours(3, 0, 0, 0); if (d < Date.now()) d.setDate(d.getDate() + 1); return d; })();
    const cfg = nuovo ? { agents: {}, automatic_backups_configured: false, create_backup: { agent_ids: [], include_addons: null, include_all_addons: false, include_database: true, include_folders: null, name: null, password: null },
        last_attempted_automatic_backup: null, last_completed_automatic_backup: null, last_completed_automatic_backup_size: null, retention: { copies: null, days: null }, schedule: { days: [], recurrence: "never", time: null } }
      : { agents: { [loc]: { protected: false, retention: null }, ...(gd ? { [GD]: { protected: true, retention: null } } : {}) }, automatic_backups_configured: true,
        create_backup: { agent_ids: gd ? [loc, GD] : [loc], include_addons: [], include_all_addons: !core, include_database: true, include_folders: [], name: null, password: "FINTA-FINTA-FINTA-FINTA-FINTA-FINTA-FINT" },
        last_attempted_automatic_backup: tentato.toISOString(), last_completed_automatic_backup: ultimo.toISOString(), last_completed_automatic_backup_size: 482e6,
        retention: { copies: 3, days: null }, schedule: { days: [], recurrence: "daily", time: "03:00:00" } };
    const app = core ? [] : [{ name: "Mosquitto broker", slug: "core_mosquitto" }, { name: "File editor", slug: "core_configurator" }, { name: "Zigbee2MQTT", slug: "45df7312_zigbee2mqtt" }, { name: "ESPHome Device Builder", slug: "5c53de3b_esphome" }];
    const backup = (d, auto, size, x = {}) => ({ backup_id: Math.abs(d.getTime() / 6e4 | 0).toString(16), name: auto ? "Automatic backup 2026.11.2" : x.name || "Custom backup 2026.11.2", date: d.toISOString(),
      addons: core ? [] : app.map(a => ({ ...a, version: "1.0" })), database_included: true, extra_metadata: { "supervisor.backup_request_date": d.toISOString(), with_automatic_settings: auto }, folders: [],
      homeassistant_included: true, homeassistant_version: x.v || "2026.11.2", agents: Object.fromEntries((x.ag || (gd ? [loc, GD] : [loc])).map(a => [a, { protected: a !== loc, size }])),
      failed_addons: [], failed_agent_ids: x.ko || [], failed_folders: [], with_automatic_settings: auto });
    const elenco = nuovo ? [backup(notte(6, 21, 14), false, 468e6, { name: "Home Assistant Core 2026.11.1", v: "2026.11.0", ag: [loc] })]
      : [0, 1, 2].map(g => backup(notte(g + (vecchio || (new Date().getHours() >= 4 ? 0 : 1))), true, 482e6 - g * 3e6))
        .concat([backup(notte(4 + vecchio, 18, 40), false, 471e6, { name: "Home Assistant Core 2026.11.2", v: "2026.11.1", ag: [loc] })]);
    if (modo === "fallito" && gd) { const { [GD]: _, ...resto } = elenco[1].agents; elenco[1] = { ...elenco[1], agents: resto, failed_agent_ids: [GD] }; }   // caricamento su Google Drive non riuscito
    let ev = { manager_state: "idle" }; const SUB = new Set(), invia = e => { ev = "uploaded_bytes" in e ? ev : e; SUB.forEach(cb => { try { cb(e); } catch {} }); };
    const ids = () => cfg.create_backup.agent_ids.filter(a => agenti.some(x => x.agent_id === a));
    /* un backup finto: fasi, caricamento su ogni posizione (Google Drive più lento), poi riuscito o no */
    function fai() {
      const ko = localStorage.getItem("mockBackupKo"), size = 476e6, A = ids(), passi = [["home_assistant", 900], ...(core ? [] : [["addons", 1300], ["folders", 500]]), ["finishing_file", 500], ["upload_to_agents", 0]];
      cfg.last_attempted_automatic_backup = new Date().toISOString();
      let t0 = 200; for (const [stage, d] of passi) { setTimeout(() => invia({ manager_state: "create_backup", reason: null, stage, state: "in_progress" }), t0); t0 += d; }
      for (let i = 1; i <= 5; i++) setTimeout(() => A.forEach(a => invia({ manager_state: "create_backup", agent_id: a, uploaded_bytes: Math.round(size * Math.min(1, i / (a === GD ? 5 : 2))), total_bytes: size })), t0 + i * 700);
      setTimeout(() => {
        if (ko) { invia({ manager_state: "create_backup", reason: "upload_failed", stage: null, state: "failed" }); }
        else { const d = new Date(); elenco.unshift(backup(d, true, size, { ag: A })); cfg.last_completed_automatic_backup = d.toISOString(); cfg.last_completed_automatic_backup_size = size;
          invia({ manager_state: "create_backup", reason: null, stage: null, state: "completed" }); }
        setTimeout(() => invia({ manager_state: "idle" }), 60);
      }, t0 + 5 * 700 + 400);
    }
    if (modo === "incorso") { ev = { manager_state: "create_backup", reason: null, stage: "upload_to_agents", state: "in_progress" }; cfg.last_attempted_automatic_backup = new Date(Date.now() - 6 * 6e4).toISOString();
      let i = 2; const tic = () => { if (i > 9) return; ids().forEach(a => invia({ manager_state: "create_backup", agent_id: a, uploaded_bytes: Math.round(476e6 * Math.min(1, (a === GD ? i / 12 : 1))), total_bytes: 476e6 })); i++; setTimeout(tic, 1500); }; setTimeout(tic, 600); }
    window.mockBackupLog = [];
    return {
      core, manca: modo === "manca",
      ws(m) {
        if (modo === "manca") throw { code: "unknown_command", message: "Unknown command." };
        switch (m.type) {
          case "backup/config/info": return { config: { ...JSON.parse(JSON.stringify(cfg)), next_automatic_backup: cfg.schedule.recurrence === "never" ? null : prossimo.toISOString(), next_automatic_backup_additional: false } };
          case "backup/agents/info": return { agents: JSON.parse(JSON.stringify(agenti)) };
          case "backup/info": return new Promise(r => setTimeout(() => r({ agent_errors: {}, agent_error_translations: {}, backups: JSON.parse(JSON.stringify(elenco)), last_attempted_automatic_backup: cfg.last_attempted_automatic_backup,
            last_completed_automatic_backup: cfg.last_completed_automatic_backup, last_action_event: null, next_automatic_backup: prossimo.toISOString(), next_automatic_backup_additional: false, state: ev.manager_state }), gd ? 700 : 150));
          case "backup/config/update": { const x = { ...m }; delete x.type; delete x.id; window.mockBackupLog.push(JSON.parse(JSON.stringify(x))); console.log("BACKUP update", JSON.stringify(x));
            if (x.create_backup) Object.assign(cfg.create_backup, x.create_backup);
            if (x.schedule) cfg.schedule = { days: x.schedule.days || [], recurrence: x.schedule.recurrence || "never", time: x.schedule.time ? (x.schedule.time.length === 5 ? x.schedule.time + ":00" : x.schedule.time) : null };
            if (x.retention) cfg.retention = { copies: x.retention.copies ?? null, days: x.retention.days ?? null };
            if ("automatic_backups_configured" in x) cfg.automatic_backups_configured = x.automatic_backups_configured; return null; }
          case "backup/generate_with_automatic_settings": if (ev.manager_state !== "idle") throw { code: "home_assistant_error", message: "Backup manager busy: create_backup" };
            if (!ids().length) throw { code: "home_assistant_error", message: "At least one available backup agent must be selected, got []" };
            console.log("BACKUP adesso"); fai(); return { backup_job_id: "finto" };
        }
        throw { code: "unknown_command", message: "Unknown command." };
      },
      sub(cb) { if (modo === "manca") return Promise.reject({ code: "unknown_command", message: "Unknown command." }); SUB.add(cb); setTimeout(() => cb(ev), 20); return Promise.resolve(() => SUB.delete(cb)); },
      app: () => ({ addons: app.map(a => ({ ...a, version: "1.0", state: "started" })) }),
    };
  })();
  const conn = {
    socket: SOCKET, connected: true, haVersion: "2026.11.2",
    addEventListener() {}, subscribeEvents() { return Promise.resolve(() => {}); },
    subscribeMessage(cb, m) {
      if (m?.type === "camera/webrtc/offer") return offerta(cb, m);
      if (m?.type === "todo/item/subscribe") { if (localStorage.getItem("mockNoTodoSub")) return Promise.reject({ code: "unknown_command", message: "Unknown command." });
        if (!TODO[m.entity_id]) return Promise.reject({ code: "invalid_entity_id", message: m.entity_id });
        (TODO_SUB[m.entity_id] = TODO_SUB[m.entity_id] || new Set()).add(cb); setTimeout(() => todoInvia(m.entity_id), 40); console.log("TODO sub", m.entity_id);
        return Promise.resolve(() => { TODO_SUB[m.entity_id].delete(cb); console.log("TODO unsub", m.entity_id); }); }
      if (m?.type === "assist_pipeline/run") return assistRun(cb, m);
      if (m?.type === "nduja_dashboard/assistente_subscribe") { if (localStorage.getItem("mockNoAssistente")) return Promise.reject({ code: "unknown_command" }); AS_EV.add(cb); return Promise.resolve(() => AS_EV.delete(cb)); }
      if (m?.type === "backup/subscribe_events") return BKM.sub(cb);
      if (m?.type === "nduja_dashboard/chat_subscribe") { if (localStorage.getItem("mockNoCasa")) return Promise.reject({ code: "unknown_command" }); window.mockChatEv = cb; return Promise.resolve(() => {}); }
      if (m?.type === "nduja_dashboard/casa3d_subscribe") { if (localStorage.getItem("mockNoCasa3d")) return Promise.reject({ code: "unknown_command" }); window.mockCasa3dEv = cb; return Promise.resolve(() => {}); }
      if (m?.type === "nduja_dashboard/casa_subscribe") { if (localStorage.getItem("mockNoCasa")) return Promise.reject({ code: "unknown_command" }); /* più abbonati (casa.js e lavoro.js): li avviso tutti (fino alla 0.8.30 l'ultimo prendeva il posto del primo) */
        const L = window.mockCasaEvL = window.mockCasaEvL || []; L.push(cb); window.mockCasaEv = ev => L.forEach(f => { try { f(ev); } catch (e) { console.error(e); } }); return Promise.resolve(() => {}); }
      window.mockStati = cb; window.mockDati = () => cb({ a: ENT });
      window.mockStato = (id, s) => cb({ c: { [id]: { "+": { s } } } });   // mockStati({ a: { id: { s, a } } }) fa comparire entità nuove
      if (!localStorage.getItem("mockNoData")) setTimeout(window.mockDati, 50); return Promise.resolve(() => {}); },   // mockNoData: niente dati (prova della schermata d'errore)
    async sendMessagePromise(m) {
      switch (m.type) {
        case "auth/current_user": return localStorage.getItem("mockNoAdmin") ? { id: "u2", name: "Anna Demo", is_admin: false } : { id: localStorage.getItem("mockNoPerson") ? "u9" : "u1", name: "Mario Demo", is_admin: true };
        /* dati della casa (Faccende…): mockCasa = { sezione: { rev, dati } }; mockNoCasa = Home Assistant non ancora riavviato */
        /* 📰 notizie di Feedreader tenute dall'integrazione (0.8.26, come notizie.py): una fonte inventata; mockNoNotizie = nessuna */
        case "nduja_dashboard/notizie": {
          if (localStorage.getItem("mockNoNotizieCmd")) throw { code: "unknown_command", message: "Unknown command." };
          if (localStorage.getItem("mockNoNotizie")) return { fonti: [] };
          const V = ["Il consiglio comunale approva il bilancio del Borgo", "Mostra di presepi artigianali nel chiostro", "Lavori sulla provinciale: senso unico alternato fino a venerdì"];
          return { fonti: [{ id: "https://esempio.invalid/gazzetta.xml", nome: "Gazzetta della Valle", voci: V.map((titolo, i) => ({ titolo, link: "https://esempio.invalid/gazzetta/" + (i + 1),
            quando: new Date(Date.now() - (i * 70 + 25) * 60e3).toISOString(), riassunto: i === 1 ? "Oltre cento presepi fatti a mano, aperti tutti i giorni fino all'Epifania." : "" })) }] }; }
        /* 📻 loghi letti dal file del package finto (0.8.26.2, come radio.py → radio_loghi) */
        case "nduja_dashboard/radio_loghi": return { loghi: localStorage.getItem("mockRadioPkg") ? { alexa: { "ONDA UNO": IMG + "cover-a.svg", "RADIO COLLINA": IMG + "cover-b.svg", "MIX DEMO": IMG + "cover-a.svg" } } : {} };
        case "nduja_dashboard/casa_get": case "nduja_dashboard/casa_save": {
          if (localStorage.getItem("mockNoCasa")) throw { code: "unknown_command", message: "Unknown command." };
          const C = JSON.parse(localStorage.getItem("mockCasa") || "{}");
          if (m.sezione === "piante" && !C.piante && localStorage.getItem("mockPianteDemo")) { C.piante = { rev: 1, dati: PIANTE_DEMO() }; localStorage.setItem("mockCasa", JSON.stringify(C)); }
          if (m.type.endsWith("get") && !m.sezione) return { sezioni: C };   // tutte le sezioni (copie di sicurezza: cosa cambierà)
          const x = C[m.sezione] || { rev: 0, dati: {} };
          if (m.type.endsWith("get")) return { sezione: m.sezione, rev: x.rev, dati: x.dati };
          if (m.rev != null && m.rev !== x.rev) throw { code: "conflict", message: "rev " + x.rev };
          C[m.sezione] = { rev: x.rev + 1, dati: m.dati }; localStorage.setItem("mockCasa", JSON.stringify(C)); console.log("CASA", JSON.stringify(m));
          if (!COPIE_ESCLUSE.includes(m.sezione)) copieChi();
          if (m.sezione === "elettro") { ENT["sensor.nduja_sanificazione"] = st(String((m.dati?.dovute || []).length), sanSensore(m.dati), 0); setTimeout(() => window.mockStati?.({ a: { "sensor.nduja_sanificazione": ENT["sensor.nduja_sanificazione"] } }), 40); }
          setTimeout(() => window.mockCasaEv?.({ sezione: m.sezione, rev: x.rev + 1 }), 30);
          return { sezione: m.sezione, rev: x.rev + 1 }; }
        /* chat di famiglia (0.7.38): mockChat = { conv: { id: { n, msg, letti } }, muti: [] }; mockChatDemo = conversazioni d'esempio */
        case "nduja_dashboard/chat_get": case "nduja_dashboard/chat_msg": case "nduja_dashboard/chat_send": case "nduja_dashboard/chat_read":
        case "nduja_dashboard/chat_delete": case "nduja_dashboard/chat_notifiche": case "nduja_dashboard/chat_presenza":
        case "nduja_dashboard/chat_pulisci": case "nduja_dashboard/chat_scheda": case "nduja_dashboard/chat_regole": return mockChat(m);
        case "calendar/event/create": case "calendar/event/delete": case "calendar/event/update": return calendarioWS(m);
        case "assist_pipeline/pipeline/list": if (localStorage.getItem("mockNoAssist")) throw { code: "unknown_command", message: "Unknown command." }; return PIPE();
        case "conversation/process": { console.log("ASSIST testo", JSON.stringify(m)); await new Promise(r => setTimeout(r, 450));
          return { response: await mockCervello(m.text, m.language), conversation_id: m.conversation_id || "conv" + (++CONV_N), continue_conversation: false }; }
        case "todo/item/list": return { items: JSON.parse(JSON.stringify(TODO[m.entity_id] || [])) };
        case "todo/item/move": { const L = TODO[m.entity_id]; if (!(TODO_F[m.entity_id] & 8)) throw { code: "not_supported", message: "To-do list does not support To-do item reordering" };
          const i = L.findIndex(x => x.uid === m.uid); if (i < 0) throw { code: "failed", message: "uid" }; const [x] = L.splice(i, 1);
          L.splice(m.previous_uid ? L.findIndex(y => y.uid === m.previous_uid) + 1 : 0, 0, x); console.log("WS", JSON.stringify(m)); setTimeout(() => todoInvia(m.entity_id), 60); return null; }
        /* automazioni (0.7.64): configurazione, cronologia, prova delle azioni, pulsanti dei dispositivi */
        case "automation/config": { const e = ENT[m.entity_id]; if (!e) throw { code: "not_found", message: "Entity not found" };
          const c = MOCK_CFG[m.entity_id] || AUTO_CFG[e.a.id]; if (!c) throw { code: "not_found", message: "Entity not found" }; return { config: JSON.parse(JSON.stringify(c)) }; }
        case "trace/list": if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" }; return JSON.parse(JSON.stringify(tracce(m.item_id)));
        case "trace/get": { const r = tracce(m.item_id).find(x => x.run_id === m.run_id); if (!r) throw { code: "not_found", message: "not found" };
          const c = Object.entries(ENT).find(([, x]) => x.a?.id === m.item_id), cfg = (c && MOCK_CFG[c[0]]) || AUTO_CFG[m.item_id] || { actions: [] }, A = cfg.actions || cfg.action || [], C = cfg.conditions || cfg.condition || [], tr = { "trigger/0": [{ path: "trigger/0", timestamp: r.timestamp.start }] };
          C.forEach((_, i) => { tr["condition/" + i] = [{ path: "condition/" + i, timestamp: r.timestamp.start, result: { result: !(r.script_execution === "failed_conditions" && i === 0) } }]; });
          if (r.script_execution !== "failed_conditions") A.forEach((_, i) => { tr["action/" + i] = [{ path: "action/" + i, timestamp: r.timestamp.start, ...(r.script_execution === "error" && i === 1 ? { error: r.error } : {}) }]; });
          return { ...r, config: cfg, trace: tr, context: { id: "ctx" } }; }
        case "execute_script": { console.log("EXECUTE", JSON.stringify(m.sequence));
          for (const a of m.sequence || []) if (a.action) { const [domain, service] = a.action.split("."); await conn.sendMessagePromise({ type: "call_service", domain, service, service_data: a.data || {}, target: a.target }).catch(() => {}); }
          return { context: { id: "ctx" }, response: null }; }
        case "device_automation/trigger/list": return m.device_id === "dev_b_telecomando_ikea" ? [["remote_button_short_press", "turn_on"], ["remote_button_short_press", "turn_off"], ["remote_button_long_press", "dim_up"], ["remote_button_long_press", "dim_down"]]
          .map(([type, subtype]) => ({ platform: "device", domain: "zha", device_id: m.device_id, type, subtype, metadata: {} })) : [];
        /* pausa di un'automazione: spengo e salvo la scadenza nella sezione «pause» (il vero lo fa Home Assistant) */
        /* codice per aprire gli accessi (0.8.6, come codice.py): mockCodice = { segreto: {sale, hash}, cfg, tentativi, avviso } (hash, mai il codice);
           mockCodiceDemo = un codice di prova messo all'avvio (es. "1234"); mockNoCodice = Home Assistant non riavviato */
        case "nduja_dashboard/assistente_get": case "nduja_dashboard/assistente_regole": case "nduja_dashboard/assistente_ricordo":
        case "nduja_dashboard/assistente_chiedi": case "nduja_dashboard/assistente_comando": return mockAssistente(m);
        case "nduja_dashboard/codice_stato": case "nduja_dashboard/codice_verifica": case "nduja_dashboard/codice_imposta":
        case "nduja_dashboard/codice_config": case "nduja_dashboard/codice_avviso_letto": return mockCodice(m);
        /* foto di «Cosa vede?» (0.8.11, come telecamere.py): l'immagine di adesso della telecamera «salvata» in Media › nduja › telecamere
           (window.mockCamFoto: nome → { cartella, cam, nuova }). mockNoCamFoto = Home Assistant non riavviato, mockNoMedia = niente cartella dei media */
        case "nduja_dashboard/cam_foto": {
          if (localStorage.getItem("mockNoCamFoto")) throw { code: "unknown_command", message: "Unknown command." };
          if (localStorage.getItem("mockNoMedia")) throw { code: "no_media", message: "Home Assistant non ha una cartella dei media" };
          const e = ENT[m.entity_id]; if (!e || !/^camera\.[a-z0-9_]+$/.test(m.entity_id)) throw { code: "not_found", message: m.entity_id };
          /* come telecamere.py: una foto ogni 5 s per telecamera; «tieni sempre» e le ore li legge dal layout, non dalla richiesta */
          const U = (window.mockCamFotoUltima = window.mockCamFotoUltima || {}); if (Date.now() - (U[m.entity_id] || 0) < 5000) throw { code: "too_soon", message: "una foto ogni 5 s" }; U[m.entity_id] = Date.now();
          const TC = LAYOUT.telecamere || {}, tieni = TC.dopo === "tieni", ore = TC.pulisciOre ?? 24;
          const pic = e.a.entity_picture || "", d = new Date(), z = n => String(n).padStart(2, "0");
          const anteprima = await new Promise(ok => { const im = new Image(); im.onload = () => { const c = document.createElement("canvas"); c.width = 480; c.height = 270; c.getContext("2d").drawImage(im, 0, 0, 480, 270); ok(c.toDataURL("image/jpeg", .8)); }; im.onerror = () => ok(null); im.src = pic; });
          const cartella = tieni ? "telecamere" : "da_decidere", base = m.entity_id.split(".")[1] + "_" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
          const F = window.mockCamFoto = window.mockCamFoto || {}; let file = base + ".jpg", n = 1; while (F[file]) file = base + "_" + ++n + ".jpg";
          F[file] = { cartella, cam: m.entity_id, nuova: !/vecchia/.test(pic), pulisci_ore: ore };
          console.log("CAMFOTO", JSON.stringify(m), "→", file);
          return { file, cartella, media_content_id: "media-source://media_source/local/nduja/telecamere/" + (cartella === "da_decidere" ? "da_decidere/" : "") + file, mime: "image/jpeg", ora: d.toISOString(), anteprima, percorso: "nduja/telecamere" + (cartella === "da_decidere" ? "/da_decidere" : "") }; }
        case "nduja_dashboard/cam_foto_scelta": {
          if (!/^[a-z0-9_]{1,120}_\d{8}-\d{6}(_\d{1,3})?\.(jpg|png|webp)$/.test(m.file || "") || !["tieni", "butta"].includes(m.azione)) throw { code: "invalid_format", message: "file" };
          const f = (window.mockCamFoto || {})[m.file]; if (!f || f.cartella === "buttata") throw { code: "not_found", message: m.file };
          if (m.azione === "butta" && f.cartella === "telecamere" && localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "solo un amministratore butta le foto tenute" };
          f.cartella = m.azione === "tieni" ? "telecamere" : "buttata"; console.log("CAMFOTO", m.azione, m.file);
          return { file: m.file, azione: m.azione, media_content_id: m.azione === "tieni" ? "media-source://media_source/local/nduja/telecamere/" + m.file : null }; }
        /* 🧪 Casa 3D (0.8.17): il disegno in mockCasa3d = { rev, dati }; mockCasa3dDemo = la casa di esempio già disegnata sopra esempio/planimetria.svg;
           mockNoCasa3d = Home Assistant non ancora riavviato dopo l'aggiornamento */
        case "nduja_dashboard/casa3d_get": case "nduja_dashboard/casa3d_set": {
          if (localStorage.getItem("mockNoCasa3d")) throw { code: "unknown_command", message: "Unknown command." };
          let C = c3leggi();
          if (m.type.endsWith("get")) return C;
          if (m.rev != null && m.rev !== C.rev) throw { code: "conflict", message: "rev " + C.rev };
          C = { rev: C.rev + 1, dati: m.dati }; localStorage.setItem("mockCasa3d", JSON.stringify(C)); console.log("CASA3D salvato", C.rev, JSON.stringify(m.dati).length + " byte");
          setTimeout(() => window.mockCasa3dEv?.({ rev: C.rev }), 30); return { rev: C.rev }; }
        /* ✨ bozza della Casa 3D con l'IA (0.8.20): un'IA finta che «legge» esempio/planimetria.svg; mockIABozza = "vuota" | "rotta" | "pixel" | "lenta" */
        case "nduja_dashboard/casa3d_ia": {
          if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" };
          if (!/^ai_task\./.test(m.entity_id || "") || !ENT[m.entity_id]) throw { code: "not_found", message: m.entity_id };
          if (typeof m.immagine !== "string" || m.immagine.length < 100 || !/^\/9j\//.test(m.immagine)) throw { code: "invalid_format", message: "serve un'immagine JPG o PNG" };
          const v = localStorage.getItem("mockIABozza") || "";
          console.log("CASA3D IA", m.entity_id, Math.round(m.immagine.length * .75 / 1024) + " kB", (m.istruzioni || "").slice(0, 60).replace(/\n/g, " "));
          await new Promise(r => setTimeout(r, v === "lenta" ? 2500 : 600));
          if (v === "chiave") throw { code: "home_assistant_error", message: "Error generating content: 400 API key expired. Please renew the API key." };
          return { data: iaBozza(v, /Leggi la planimetria/.test(m.istruzioni || "")) }; }
        /* ⚡ Energia (0.8.25): mesi passati, resoconto, bolletta letta dall'IA. Finti come energia.py: i kWh dalle ore finte di kwhOra
           (il contatore e i sensori della casa; gli altri contatori ne prendono una parte), i conti con bollettacalc.js (gli stessi di energia.py).
           mockNoEnergiaPy = Home Assistant non riavviato dopo l'aggiornamento; mockSmtp = c'è una mail SMTP; mockBolPdf = "no": l'IA non legge i PDF;
           mockBolLetta = "fasce" | "vuota" | "rotta" cambia la risposta dell'IA */
        case "nduja_dashboard/energia_mesi": case "nduja_dashboard/resoconto_destinatari": case "nduja_dashboard/resoconto_manda": case "nduja_dashboard/bolletta_ia": {
          if (localStorage.getItem("mockNoEnergiaPy")) throw { code: "unknown_command", message: "Unknown command." };
          if (m.type !== "nduja_dashboard/energia_mesi" && localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" };
          return energiaPy(m); }
        /* 🔔 telefoni con l'app «Nduja Casa» (0.8.33.1, come app_notifiche.py): mockApp = "1" due telefoni inventati, "vuoto" nessuno,
           "riavvia" = Home Assistant non riavviato; mockAppKo = "1" la prova non arriva (Apple non riconosce il telefono), "chiave" il ponte ha la chiave sbagliata. Mai il token.
           ⏱️ attività in corso (0.8.35.1, attivita.py): l'iPhone di Mario ha l'app 0.13.0, l'iPad di Anna una più vecchia (attivita: null);
           mockAttivita = "vuoto" nessuna attività in corso adesso.
           🚨 livelli (0.8.43, come app_notifiche.py): con mockAppVer "0.21.0" l'iPhone di Mario li riceve; mockLivelli = "riavvia" Home Assistant
           non riavviato dopo la 0.8.43 (niente «livelli» nella risposta). La prova scrive il livello in console («PROVA APP … livello»). */
        case "nduja_dashboard/app_telefoni": case "nduja_dashboard/app_prova": case "nduja_dashboard/app_togli": case "nduja_dashboard/app_silenzio": case "nduja_dashboard/app_attivita_scelte": case "nduja_dashboard/app_livelli": {
          const modo = localStorage.getItem("mockApp") || "";
          if (modo === "riavvia") throw { code: "unknown_command", message: "Unknown command." };
          const io = localStorage.getItem("mockNoAdmin") ? "u2" : "u1", ora = Date.now();
          const D = JSON.parse(localStorage.getItem("mockAppDati") || "null") || { silenzio: { on: true, da: "23:00", a: "07:00" }, telefoni: modo === "1" ? [
            { id: "a1b2c3d4e5f6", nome: "iPhone di Mario", modello: "iPhone", versione: localStorage.getItem("mockAppVer") || "0.15.0", ricco: +(localStorage.getItem("mockAppVer") || "0.15.0").split(".")[1] >= 15,
              livelli: +(localStorage.getItem("mockAppVer") || "0.15.0").split(".")[1] >= 21, ambiente: "production", u: "u1", utente: "Mario Demo",
              attivita: { on: true, remoto: true, tipi: ["lavatrice", "auto", "garage", "stampa", "generico"], in_corso: 1 },
              creato: new Date(ora - 9 * 864e5).toISOString(), visto: new Date(ora - 40 * 6e4).toISOString(), ultimo: { quando: new Date(ora - 3 * 36e5).toISOString(), esito: "ok" }, entita: "notify.nduja_iphone_di_mario" },
            { id: "0f9e8d7c6b5a", nome: "iPad di Anna", modello: "iPad", versione: "0.11.0", ambiente: "production", u: "u2", utente: "Anna Demo",
              creato: new Date(ora - 2 * 864e5).toISOString(), visto: new Date(ora - 26 * 36e5).toISOString(), entita: "notify.nduja_ipad_di_anna", attivita: null }] : [],
            attivita: { tipi_off: [], porta_min: 10 } };
          D.attivita = D.attivita || { tipi_off: [], porta_min: 10 };
          D.livelli = D.livelli || {};
          const LIV_DEF = { pericolo: "critico", allarme: "critico", citofono: "urgente", varco: "urgente", porta: "urgente", pioggia: "urgente", persona: "normale",
            elettro: "normale", stampa: "normale", batteria: "normale", messaggi: "normale", aggiornamento: "passivo" };
          const livelli = () => localStorage.getItem("mockLivelli") === "riavvia" ? undefined : { scelte: D.livelli, predefiniti: LIV_DEF };
          const riass = () => ({ ...D.attivita, in_corso: localStorage.getItem("mockAttivita") === "vuoto" ? [] : [{ tipo: "lavatrice", titolo: "Lavatrice", testo: "Cotone 40°" }, { tipo: "auto", titolo: "In carica · Auto Demo", testo: "7,4 kW" }]
            .filter(x => !D.attivita.tipi_off.includes(x.tipo)) });
          const salva = () => localStorage.setItem("mockAppDati", JSON.stringify(D));
          const mio = p => io === "u1" || p.u === io, tel = D.telefoni.find(p => p.id === m.telefono);
          if (m.type === "nduja_dashboard/app_telefoni") return { telefoni: D.telefoni.filter(mio).map(p => ({ ...p, mio: p.u === io })), silenzio: D.silenzio, attivita: riass(), ricche: true, livelli: livelli() };
          if (m.type === "nduja_dashboard/app_livelli") {
            if (io !== "u1") throw { code: "unauthorized", message: "Unauthorized" };
            if (localStorage.getItem("mockLivelli") === "riavvia") throw { code: "unknown_command", message: "Unknown command." };
            const ok = ["passivo", "normale", "urgente", "critico"];
            for (const [k, v] of Object.entries(m.scelte || {})) if (!(k in LIV_DEF) || !ok.includes(v)) throw { code: "invalid_format", message: "livello non valido: " + k };
            D.livelli = Object.fromEntries(Object.entries(m.scelte).filter(([k, v]) => LIV_DEF[k] !== v)); salva(); console.log("LIVELLI", JSON.stringify(D.livelli)); return livelli(); }
          if (m.type === "nduja_dashboard/app_attivita_scelte") {
            if (m.tipi_off) { if (io !== "u1") throw { code: "unauthorized", message: "solo gli amministratori" }; D.attivita.tipi_off = m.tipi_off; }
            if (m.telefono) { if (!tel || !mio(tel) || !tel.attivita) throw { code: "not_found", message: "telefono non trovato" }; tel.attivita.on = m.on !== false; }
            salva(); console.log("ATTIVITA SCELTE", JSON.stringify(m)); return riass(); }
          if (m.type === "nduja_dashboard/app_silenzio") { if (io !== "u1") throw { code: "unauthorized", message: "Unauthorized" }; D.silenzio = { on: m.on, da: m.da, a: m.a }; salva(); return { silenzio: D.silenzio }; }
          if (!tel || !mio(tel)) throw { code: "not_found", message: "telefono non trovato" };
          if (m.type === "nduja_dashboard/app_togli") { D.telefoni = D.telefoni.filter(p => p !== tel); salva(); return { ok: true }; }
          await new Promise(r => setTimeout(r, 400));
          const ko = localStorage.getItem("mockAppKo"), esito = ko === "chiave" ? "errore: chiave Apple non valida: APNS_KEY_P8 non è il contenuto del file .p8 (ricopialo tutto)" : ko ? "errore: BadDeviceToken" : "ok";
          tel.ultimo = { quando: new Date().toISOString(), esito }; salva(); console.log("PROVA APP", tel.nome, esito, m.livello ? "livello " + m.livello : ""); return { esito }; }
        /* 🖼️ foto e pulsanti (0.8.41, come ricche.py): garage e persona inventati; mockRicche = "riavvia" Home Assistant non riavviato. Solo amministratori. */
        case "nduja_dashboard/app_ricche": case "nduja_dashboard/app_ricche_scelte": case "nduja_dashboard/app_ricche_prova": {
          if (localStorage.getItem("mockRicche") === "riavvia") throw { code: "unknown_command", message: "Unknown command." };
          if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" };
          const SC = JSON.parse(localStorage.getItem("mockRiccheDati") || "null") || { salvato: false };
          if (m.type === "nduja_dashboard/app_ricche_scelte") { Object.assign(SC, m.scelte, { salvato: true }); localStorage.setItem("mockRiccheDati", JSON.stringify(SC)); console.log("RICCHE SCELTE", JSON.stringify(m.scelte)); }
          if (m.type === "nduja_dashboard/app_ricche_prova") { await new Promise(r => setTimeout(r, 300)); console.log("RICCHE PROVA", m.tipo, m.chiave || ""); return { esiti: { a1b2c3d4e5f6: "ok" } }; }
          return { scelte: SC, porta_min: 10, telefoni: [{ id: "a1b2c3d4e5f6", nome: "iPhone di Mario", versione: localStorage.getItem("mockAppVer") || "0.15.0" }],
            varchi: [{ chiave: "cover.garage", nome: "Porta garage", cover: "cover.garage", sensore: null, forma: "garage", camera: null }],
            persone: [{ sensore: "binary_sensor.citofono_cancello_allarme_rilevamento_intelligente", camera: "camera.citofono_cancello_live", nome: "Citofono cancello" }] }; }
        /* 📨 messaggi delle automazioni anche sull'app (0.8.40, come messaggi.py): automazioni e uno script inventati che mandano messaggi.
           mockMsg = "riavvia" Home Assistant non riavviato, "vuoto" nessuna automazione con messaggi. Solo amministratori. */
        case "nduja_dashboard/app_messaggi": case "nduja_dashboard/app_messaggi_scelte": {
          const modo = localStorage.getItem("mockMsg") || "";
          if (modo === "riavvia") throw { code: "unknown_command", message: "Unknown command." };
          if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" };
          const ora = Date.now() / 1000;
          const VOCI = modo === "vuoto" ? [] : [
            { chiave: "automation.cancello_aperto_telegram", nome: "Cancello aperto (Telegram)", tipo: "automation", azioni: ["telegram_bot.send_message"], visto: ora - 2 * 3600 },
            { chiave: "automation.lavatrice_finita_demo", nome: "Lavatrice finita", tipo: "automation", azioni: ["notify.mobile_app_telefono_demo"], visto: ora - 26 * 3600 },
            { chiave: "automation.buongiorno_meteo", nome: "Buongiorno con il meteo", tipo: "automation", azioni: ["notify.famiglia_demo", "telegram_bot.send_message"] },
            { chiave: "script.avviso_a_tutti", nome: "Avviso a tutti", tipo: "script", azioni: ["notify.send_message"] }];
          const M = JSON.parse(localStorage.getItem("mockMsgDati") || "null") || { tutti: { on: false, persone: [], telefoni: [] }, voci: {} };
          if (m.type === "nduja_dashboard/app_messaggi_scelte") {
            const r = m.chiave === "tutti" ? M.tutti : { ...(M.voci[m.chiave] || {}) };
            if ("on" in m) { if (m.on === null) delete r.on; else r.on = m.on; }
            for (const c of ["persone", "telefoni"]) if (m[c]) r[c] = [...new Set(m[c])];
            if (m.chiave !== "tutti") { if ("on" in r || r.persone?.length || r.telefoni?.length) M.voci[m.chiave] = r; else delete M.voci[m.chiave]; }
            localStorage.setItem("mockMsgDati", JSON.stringify(M)); console.log("MESSAGGI SCELTE", JSON.stringify(m));
          }
          const regola = k => { const v = M.voci[k] || {}; return "on" in v ? v : k === "altri" ? { on: false } : M.tutti; };
          const A = M.voci.altri || {};
          return { tutti: M.tutti, domini: ["notify", "telegram_bot", "whatsapp"],
            voci: VOCI.map(v => ({ ...v, on: !!regola(v.chiave).on, scelta: M.voci[v.chiave]?.on ?? null, persone: M.voci[v.chiave]?.persone || [], telefoni: M.voci[v.chiave]?.telefoni || [] })),
            altri: { chiave: "altri", on: !!A.on, persone: A.persone || [], telefoni: A.telefoni || [], azioni: modo === "vuoto" ? [] : ["notify.mobile_app_telefono_demo"], visto: modo === "vuoto" ? null : ora - 5 * 86400 } }; }
        case "nduja_dashboard/lavoro_get": case "nduja_dashboard/lavoro_cambia": case "nduja_dashboard/lavoro_imposta":
          if (localStorage.getItem("mockNoCasa")) throw { code: "unknown_command", message: "Unknown command." };
          return mockLavoro(m);
        case "nduja_dashboard/pausa": {
          if (localStorage.getItem("mockNoCasa")) throw { code: "unknown_command", message: "Unknown command." };   // Python della 0.7.10.x (non riavviato)
          const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.pause || { rev: 0, dati: {} }, d = { ...x.dati };
          if (m.minuti) { d[m.entity_id] = new Date(Date.now() + m.minuti * 6e4).toISOString(); window.mockStato?.(m.entity_id, "off"); }
          else { delete d[m.entity_id]; window.mockStato?.(m.entity_id, "on"); }
          C.pause = { rev: x.rev + 1, dati: d }; localStorage.setItem("mockCasa", JSON.stringify(C)); console.log("PAUSA", JSON.stringify(m));
          setTimeout(() => window.mockCasaEv?.({ sezione: "pause", rev: x.rev + 1 }), 30);
          return { fino: d[m.entity_id] || null }; }
        case "nduja_dashboard/jf_info": case "nduja_dashboard/jf_items": case "nduja_dashboard/jf_item": case "nduja_dashboard/jf_episodi": case "nduja_dashboard/jf_tv":
        case "nduja_dashboard/jf_sessioni": case "nduja_dashboard/jf_play": case "nduja_dashboard/jf_comando": case "nduja_dashboard/jf_emby": case "nduja_dashboard/jf_emby_salva": case "nduja_dashboard/jf_emby_togli":
          if (!JFF.ws) { if (m.type === "nduja_dashboard/jf_info") return { server: null, servers: [] }; throw { code: "jf_manca", message: "no Jellyfin" }; }
          return JFF.ws(m);
        case "nduja_dashboard/mealie_info": case "nduja_dashboard/mealie_foto":
          if (!MLF.ws) { if (m.type === "nduja_dashboard/mealie_info") return { voci: [] }; throw { code: "not_found", message: "Mealie non c'è" }; }
          return MLF.ws(m);
        case "nduja_dashboard/config": await copieAvvio(); return { version: VER, options: {}, layout: LAYOUT };
        case "nduja_dashboard/save_layout": LAYOUT = m.layout; localStorage.setItem("mockLayout", JSON.stringify(LAYOUT)); copieChi(); return { ok: true };
        case "nduja_dashboard/copie_lista": case "nduja_dashboard/copie_crea": case "nduja_dashboard/copie_get": case "nduja_dashboard/copie_elimina": case "nduja_dashboard/copie_ripristina":
          if (localStorage.getItem("mockNoCasa")) throw { code: "unknown_command", message: "Unknown command." };
          return mockCopie(m);
        case "config/entity_registry/list_for_display": return REG;
        /* voci delle integrazioni (0.8.13: Fuel Prices Italy, la seconda rinominata «Lavoro» dall'utente) */
        /* senza dominio (0.8.14, integrazioni.js): una voce per ogni integrazione delle entità finte, più Google Drive se il backup lo usa */
        case "config_entries/get": if (m.domain === "mealie") { if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" }; return MLF.entries ? MLF.entries() : []; }
          if (!m.domain) return [...new Set([...REG.entities.map(e => e.pl).filter(Boolean), ...(localStorage.getItem("mockNoRadioBrowser") ? [] : ["radio_browser"]), ...(localStorage.getItem("mockNoNotizie") ? [] : ["feedreader"]), ...(() => { try { return BKM.ws({ type: "backup/agents/info" }).agents || []; } catch { return []; } })().filter(a => a.agent_id.startsWith("google_drive.")).map(() => "google_drive")])].map((d, i) => ({ entry_id: "finta_" + i, domain: d, title: d, state: "loaded", source: "user" }));
          return m.domain === "fuel_prices_italy" && CB ? [{ entry_id: "fpi_casa", domain: "fuel_prices_italy", title: "Prezzi carburante (5 km)", state: "loaded" },
          { entry_id: "fpi_lavoro", domain: "fuel_prices_italy", title: "Lavoro", state: "loaded" }] : [];
        case "config/entity_registry/list": return REG_FULL();
        case "config/device_registry/list": return DEV_EXTRA().concat(WF.devices, JFF.devices || [], MLF.devices || [], BBF.devices, ZB.devices, EIS.map(k => ({ id: "dev_eis_" + k, name: "Arlo " + k, manufacturer: "Arlo", model: "VMC4060P", area_id: "esterno" })), [...(localStorage.getItem("mockBrowserMod") ? [0, 1, 2, 3, 4, 5].map(i => ({ id: "dev_bm_" + i, name: "Browser " + i, manufacturer: "Browser Mod", model: "Chrome" })).concat([{ id: "dev_fully", name: "Tablet ingresso", manufacturer: "Fully Kiosk Browser", model: "SM-T290", area_id: "corridoio" }]) : []), { id: "dev_arlo", name: "Arlo Cancello", manufacturer: "Arlo", model: "Pro 5S" }, { id: "dev_arlo_base", name: "Base Arlo", manufacturer: "Arlo", model: "VMB5000" }, ...Object.entries(ALEXA).map(([id, model]) => ({ id: "dev_ax_" + id.split(".")[1], name: ENT[id]?.a.friendly_name || id, manufacturer: "Amazon", model })), { id: "dev_twinkly", name: "Albero di Natale", manufacturer: "LEDWORKS", model: "Twinkly Strings" }, { id: "dev_cgrp", name: "Tutta la casa", manufacturer: "Google Inc.", model: "Google Cast Group" }, { id: "dev_g", name: "iPhone di Mario" }, { id: "dev_c", name: "iPhone di Anna" }, ...(localStorage.getItem("mockPersone") ? [{ id: "dev_tel_giulia", name: "Galaxy di Giulia", manufacturer: "samsung", model: "SM-S911B" }, { id: "dev_tel_sara", name: "Pixel di Sara", manufacturer: "Google", model: "Pixel 8" }] : []), { id: "dev_a", name: "Ariston", manufacturer: "Ariston", model: "Caldaia demo" }, { id: "dev_otgw", name: "OpenTherm Gateway", manufacturer: "Demo", model: "OpenTherm Gateway" }, { id: "dev_pdc", name: "Altherma", manufacturer: "Demo", model: "Altherma demo" }, { id: "dev_nimbus", name: "Nimbus", manufacturer: "Demo", model: "Nimbus demo" }, { id: "dev_split_studio", name: "Split studio", manufacturer: "Demo", model: "Split demo" }, { id: "dev_tv", name: "TV soggiorno", manufacturer: "Samsung", model: "QE55 demo" }, { id: "dev_atv", name: "Apple TV soggiorno", manufacturer: "Apple", model: "Apple TV 4K" },
          { id: "dev_gtv", name: "Google TV cucina", manufacturer: "Google", model: "Chromecast with Google TV" }, { id: "dev_lg", name: "TV camera", manufacturer: "LG", model: "OLED demo" }, { id: "dev_rb", name: "Rain Bird", manufacturer: "Rain Bird", model: "ESP-ME demo" }, { id: "dev_hw", name: "Prato dietro", manufacturer: "Hunter", model: "Hydrawise zona" }, ...(localStorage.getItem("mockNoCar") ? [] : [{ id: "dev_car", name: "Model 3", manufacturer: "Tesla", model: "Model 3" }]),
          ...[["trv_soggiorno", "Termostatica soggiorno"], ["movimento_corridoio", "Sensore movimento corridoio"], ["fumo_cucina", "Rilevatore fumo cucina"], ["telecomando_ikea", "Telecomando IKEA"],
            ["serratura_ingresso", "Serratura ingresso"], ["allagamento_lavanderia", "Sensore allagamento lavanderia"], ["valvola_bagno", "Valvola termostatica bagno"], ["finestra", "Sensore finestra soggiorno"]].map(([k, name]) => ({ id: "dev_b_" + k, name })),
          { id: "dev_fritz", name: "FRITZ!Box 7590", manufacturer: "AVM", model: "FRITZ!Box 7590" }, { id: "dev_cl_pixel", name: "Pixel demo" }, ...["portatile_lavoro", "tv_cameretta", "tablet_ospite", "presa_smart_salotto"].map(k => ({ id: "dev_cl_" + k, name: k.replace(/_/g, " ") })),
          { id: "dev_speed", name: "SpeedTest", manufacturer: "Ookla" }, { id: "dev_nas", name: "NAS di casa", manufacturer: "Synology", model: "DS220+" }, { id: "dev_pve", name: "Node pve", manufacturer: "Proxmox VE", model: "Node" },
          { id: "dev_vm", name: "VM media", manufacturer: "Proxmox VE", model: "QEMU" }, { id: "dev_sysmon", name: "System Monitor" }, { id: "dev_prn", name: "Stampante ufficio", manufacturer: "Demo", model: "InkJet demo" }, { id: "dev_ups", name: "UPS studio", manufacturer: "Demo", model: "UPS 1000" },
          { id: "dev_purif", name: "Purificatore soggiorno", manufacturer: "Demo", model: "Air purifier demo" }, { id: "dev_deum", name: "Deumidificatore portatile", manufacturer: "Demo", model: "Dehumidifier demo" },
          ...["soggiorno", "cucina", "corridoio", "lavanderia"].map(k => ({ id: "dev_aria_" + k, name: "Sensore aria " + k, manufacturer: "Demo", model: "Air monitor demo" })),
          ...[...new Set(Object.values(STAZ_IDS).map(z => z.mod || "1"))].map(m => ({ id: "dev_staz_" + m, name: SZ[1] + (m === "1" ? "" : " " + m), manufacturer: SZ[0], model: SZ[1] })), ...(FU_IDS._oggi != null ? [{ id: "dev_staz_wh57", name: "WH57", manufacturer: "ecowitt", model: "WH57" }] : []), ...(CASA_CNT ? [{ id: "dev_shelly_em", name: "Shelly EM", manufacturer: "Shelly", model: "Shelly EM" }] : []), ...(CASA_SHP ? [{ id: "dev_shp_3em", name: "Shelly Pro 3EM", manufacturer: "Shelly", model: "Shelly Pro 3EM" },
            ...["lavatrice", "lavastoviglie", "frigorifero", "forno"].map(k => ({ id: "dev_shp_" + k, name: "Presa " + k, manufacturer: "Shelly", model: "Shelly Plus Plug S" }))] : []),
          ...(CASA_PRS ? ["soggiorno", "cantina", "frigorifero", "studio", "lavatrice"].map(k => ({ id: "dev_prs_" + k, name: k === "cantina" ? "shellyplus1pm-cantina" : "Presa " + k, manufacturer: "Shelly", model: k === "cantina" ? "Shelly Plus 1PM" : "Shelly Plus Plug S" })) : []),
          ...(ROBOT_MI ? [{ id: "dev_v", name: "Ambrogio", manufacturer: "Xiaomi", model: ROBOT_MI }] : []), { id: "dev_pl_monstera", name: "Monstera", manufacturer: "Plant Monitor", model: "Monstera deliciosa" }, { id: "dev_flora", name: "Flower Care", name_by_user: "Limone", manufacturer: "Xiaomi", model: "HHCCJCY01" }]).map(d => ({ ...d, area_id: DEV_AREA[d.id] !== undefined ? DEV_AREA[d.id] : d.area_id ?? null }));
        /* mockNoAree: Home Assistant appena installato, senza aree (la Home propone la casa di esempio) */
        case "config/area_registry/list": if (localStorage.getItem("mockNoAree")) return []; { const P = localStorage.getItem("mockPiani"), F = { soggiorno: "terra", cucina: "terra", esterno: "terra", corridoio: "primo", lavanderia: "primo" };
          return [{ area_id: "soggiorno", name: "Soggiorno" }, { area_id: "corridoio", name: "Corridoio" }, { area_id: "cucina", name: "Cucina" }, { area_id: "lavanderia", name: "Lavanderia" }, { area_id: "esterno", name: "Esterno" },
            ...(localStorage.getItem("mockTaverna") ? [{ area_id: "taverna", name: "Taverna" }] : []), ...(localStorage.getItem("mockDoppie") ? [{ area_id: "soggiorno_2", name: "soggiorno 2" }] : [])]
            .filter(a => !AREE_TOLTE.has(a.area_id)).map(a => P ? { ...a, floor_id: F[a.area_id] } : a); }
        /* stanze doppie (0.8.5, #7): eliminare un'area, spostare dispositivi ed entità (come Home Assistant: l'area eliminata sparisce da tutti) */
        case "config/area_registry/delete": { if (localStorage.getItem("mockNoAreaDelete")) throw { code: "unauthorized", message: "Unauthorized" }; AREE_TOLTE.add(m.area_id); for (const e of REG.entities) if (e.ai === m.area_id) e.ai = null;
          for (const d in DEV_AREA) if (DEV_AREA[d] === m.area_id) DEV_AREA[d] = null; console.log("WS", JSON.stringify(m)); return null; }
        case "config/device_registry/update": { if ("area_id" in m) DEV_AREA[m.device_id] = m.area_id; console.log("WS", JSON.stringify(m)); return { id: m.device_id, area_id: m.area_id }; }
        /* «Apri 'Nduja all'avvio» (0.8.5, #8): dashboard di Lovelace (mockDash in localStorage) */
        case "lovelace/dashboards/list": return JSON.parse(localStorage.getItem("mockDash") || "[]");
        case "lovelace/dashboards/create": { const L = JSON.parse(localStorage.getItem("mockDash") || "[]"), d = { id: "dash_" + L.length, ...m }; delete d.type; delete d.id_; L.push(d); localStorage.setItem("mockDash", JSON.stringify(L)); console.log("WS", JSON.stringify(m)); return d; }
        case "lovelace/dashboards/delete": { localStorage.setItem("mockDash", JSON.stringify(JSON.parse(localStorage.getItem("mockDash") || "[]").filter(d => d.id !== m.dashboard_id))); console.log("WS", JSON.stringify(m)); return null; }
        case "lovelace/config/save": console.log("WS", JSON.stringify(m)); return null;
        /* mockPiani: due piani (prova delle stanze divise per piano) */
        case "config/floor_registry/list": if (localStorage.getItem("mockFloors")) return JSON.parse(localStorage.getItem("mockFloors"));   // piani su misura (per rifare una casa vera nelle prove)
          return localStorage.getItem("mockPiani") ? [{ floor_id: "terra", name: "Piano terra", level: 0 }, { floor_id: "primo", name: "Primo piano", level: 1 }, ...(localStorage.getItem("mockSottotetto") ? [{ floor_id: "sotto", name: "Sottotetto", level: 2 }] : [])] : [];
        case "recorder/statistic_during_period": if (EN_AP[m.statistic_id] && PUNTI(EN_AP[m.statistic_id][0])) { const [pw, k] = EN_AP[m.statistic_id], d0 = new Date(); d0.setHours(0, 0, 0, 0); if (m.calendar?.period === "month") d0.setDate(1);
            return { change: +(tratto(PUNTI(pw), d0.getTime(), Date.now()).wh / k).toFixed(4) }; }   // elettrodomestici (0.8.11): kWh di oggi dalla potenza finta
          if (SHP_IDS[m.statistic_id]) { const d0 = new Date(); d0.setHours(0, 0, 0, 0); if (m.calendar?.period === "month") d0.setDate(1); return { change: shpStat(m.statistic_id, d0.getTime(), Date.now()).change }; } if (FU_IDS[m.statistic_id]) return { change: FU_IDS._oggi };   // fulmini di oggi (0.8.2)
          if (m.statistic_id === CNT_ID) { const n = Date.now(), d0 = new Date(n).setHours(0, 0, 0, 0); let c = 0; for (let x = d0; x < n; x += 3600e3) c += (kwhOra(x) || 0) * Math.min(1, (n - x) / 3600e3); return { change: +c.toFixed(3) }; }
          if (/^sensor\.altherma_(consumo_elettrico|calore_prodotto)$/.test(m.statistic_id)) { const mese = m.calendar?.period === "month", el = /elettric/.test(m.statistic_id);
            return { change: mese ? (el ? 318.4 : 1021.7) : (el ? 11.6 : 36.9) }; }   // pompa di calore (0.8.37): COP 3,2 oggi e del mese
          if (/^sensor\.ariston_(ch|dhw)_(electricity|gas)_consumption$/.test(m.statistic_id)) { const mese = m.calendar?.period === "month", hp = localStorage.getItem("mockIbrida") !== "gas", g = /gas/.test(m.statistic_id), acs = /dhw/.test(m.statistic_id);
            return { change: acs ? (mese ? (g ? 4.1 : 9.8) : (g ? 0.8 : 1.1)) : g ? (mese ? 21.5 : (localStorage.getItem("mockIbrida") === "hp" ? 0 : 9.4)) : (mese ? 96.4 : hp ? 6.2 : 0) }; }
          return { change: /gas/.test(m.statistic_id) ? (m.calendar?.period === "month" ? 61.3 : 2.84) : /acqua/.test(m.statistic_id) ? (m.calendar?.period === "month" ? 1.482 : 0.214) : 1.23 };
        case "config/auth/list": return [{ id: "u1", name: "Mario", is_owner: true, is_active: true, group_ids: ["system-admin"] }, { id: "u2", name: "Anna", is_active: true, group_ids: ["system-users"] }];
        case "get_services": return { ...(localStorage.getItem("mockNoServPiante") ? {} : { nduja_dashboard: { leggi_casa: {}, ...(localStorage.getItem("mockNoServRiassunto") ? {} : { salva_riassunto: {} }), ...(localStorage.getItem("mockNoServDistacco") ? {} : { distacco: {} }), ...(localStorage.getItem("mockNoServIrr") ? {} : { irrigazione: {} }), ...(localStorage.getItem("mockNoServGarage") ? {} : { controlla_garage: {} }), ...(localStorage.getItem("mockNoServMov") ? {} : { foto_movimento: {}, scelta_movimento: {} }), ...(localStorage.getItem("mockNoServPosta") ? {} : { posta: {} }), ...(localStorage.getItem("mockNoServAvvisi") ? {} : { avviso_nuovo: {} }) } }),
          ...(Object.keys(ENT).some(id => id.startsWith("tts.")) ? { tts: { speak: {}, clear_cache: {} } } : {}),
          ...(localStorage.getItem("mockArloNoSvc") ? {} : { aarlo: { camera_request_snapshot: {}, camera_request_snapshot_to_file: {}, camera_start_stream: {}, camera_stop_activity: {} } }),   // hass-aarlo (0.8.11)
          ...(EIS.length && !localStorage.getItem("mockEisNoSvc") ? { eisenberg: { snapshot: {}, arm: {}, disarm: {} } } : {}),
          ...(MLF.ws ? { mealie: { get_recipes: {}, get_recipe: {}, get_mealplan: {}, set_mealplan: {}, delete_mealplan: {}, import_recipe: {}, ...(localStorage.getItem("mockMealieNoRandom") ? {} : { set_random_mealplan: {} }) } } : {}),
          ...(ENT["ai_task.gemini_finto"] ? { ai_task: { generate_data: {} } } : {}), conversation: { process: {} }, ...(localStorage.getItem("mockNoStatistiche") ? {} : { recorder: { get_statistics: {} } }), notify: { mobile_app_telefono_demo: {}, mobile_app_iphone_di_mario: {}, mobile_app_iphone_di_anna: {}, persistent_notification: {},
          ...(localStorage.getItem("mockNoAlexaNotify") ? {} : { alexa_media: {} }), ...Object.fromEntries(Object.keys(ALEXA).filter(id => !/ultimate/.test(id)).map(id => ["alexa_media_" + id.split(".")[1], {}])), alexa_media_last_called: {} }, todo: { get_items: {}, add_item: {}, update_item: {} }, dreame_vacuum: { vacuum_clean_segment: {} }, rainbird: { start_irrigation: {} }, hydrawise: { start_watering: {}, suspend: {}, resume: {} } };
        case "energy/get_prefs": return { energy_sources: [...(TIPO_CASA === "contatore" || CASA_PRS || (CASA_SHP && localStorage.getItem("mockShellyPrefs") === "no") ? [] : CASA_SHP
            ? [{ type: "grid", flow_from: ["sensor.shelly_pro_3em_energia_oggi", ...(localStorage.getItem("mockShellyPrefs") === "oggi" ? [] : ["sensor.shelly_pro_3em_energia_mese"])].map(x => ({ stat_energy_from: x, number_energy_price: 0.28 })), flow_to: [] }] : TIPO_CASA === "contatore-w" ? [{ type: "grid", flow_from: [{ stat_energy_from: CNT_ID, number_energy_price: 0.28 }], flow_to: [] }]
            : [{ type: "grid", stat_energy_from: "sensor.imp", stat_energy_to: "sensor.exp", number_energy_price: 0.35, number_energy_price_export: 0.044 }, { type: "solar", stat_energy_from: "sensor.prod" }]),
          ...(localStorage.getItem("mockNoGas") ? [] : [{ type: "gas", stat_energy_from: "sensor.contatore_gas", ...(localStorage.getItem("mockGasNoPrezzo") ? {} : { number_energy_price: 1.05 }) }]),
          ...(localStorage.getItem("mockNoAcqua") || localStorage.getItem("mockAcquaNoPrefs") ? [] : [{ type: "water", stat_energy_from: "sensor.contatore_acqua", number_energy_price: 2.1 }])], device_consumption: [] };
        case "recorder/statistics_during_period": { const out = {}; const st = new Date(m.start_time).getTime(), step = m.period === "hour" ? 3600e3 : m.period === "month" ? 30*864e5 : 864e5;
          for (const id of m.statistic_ids) { out[id] = [];
            /* ⛽ prezzi del carburante (0.8.13): un valore al giorno, che scende o sale piano verso quello di oggi */
            if (CB?.stat[id]) { const c = CB.stat[id], d = new Date(st); d.setHours(0, 0, 0, 0); const n = Math.round((Date.now() - d.getTime()) / 864e5);
              for (let i = 0; i < n; i++) { const x = d.getTime() + i * 864e5, k = n - 1 - i, v = c.v * (1 - c.tr * k / 7 * .9 + .012 * Math.sin(k / 3.1) * (k > 3)) + .004 * Math.sin(k * 1.7);
                out[id].push({ start: x, mean: +v.toFixed(4), min: +(c.min ? v : v * .99).toFixed(3), max: +(v * 1.01).toFixed(3) }); }
              continue; }
            /* contatore (0.7.66): kWh per ora, giorno e mese (solo le ore già finite, come Home Assistant); ogni 5 minuti un dodicesimo dell'ora */
            /* Shelly Pro 3EM e prese (0.8.2, #3): sensori «che si azzerano» */
            if (SHP_IDS[id]) { const n = Date.now(), fine = m.period === "5minute" ? Math.floor(n / 3e5) * 3e5 : ora0(n);
              if (m.period === "5minute" || m.period === "hour") { const p = m.period === "hour" ? 3600e3 : 3e5; for (let x = Math.max(Math.floor(st / p) * p, CNT_DA); x + p <= fine; x += p) out[id].push(shpStat(id, x, x + p)); continue; }
              const d = new Date(st); d.setHours(0, 0, 0, 0); if (m.period === "month") d.setDate(1);
              while (d.getTime() < n) { const a = d.getTime(), b = new Date(d); if (m.period === "month") b.setMonth(b.getMonth() + 1); else if (m.period === "week") b.setDate(b.getDate() + 7); else b.setDate(b.getDate() + 1);
                const e = Math.min(b.getTime(), fine); if (a >= CNT_DA && e > a) out[id].push(shpStat(id, a, e)); d.setTime(b.getTime()); }
              continue; }
            if (id === CNT_ID) { const n = Date.now(), fine = m.period === "5minute" ? Math.floor(n / 3e5) * 3e5 : ora0(n);
              if (m.period === "5minute") { for (let x = Math.floor(st / 3e5) * 3e5; x + 3e5 <= fine; x += 3e5) { const v = kwhOra(ora0(x)); if (v != null) out[id].push({ start: x, change: +(v / 12).toFixed(4) }); } continue; }
              if (m.period === "hour") { for (let x = ora0(st); x < fine; x += 3600e3) { const v = kwhOra(x); if (v != null) out[id].push({ start: x, change: v }); } continue; }
              const d = new Date(st); d.setHours(0, 0, 0, 0); if (m.period === "month") d.setDate(1);
              while (d.getTime() < n) { const a = d.getTime(), b = new Date(d); if (m.period === "month") b.setMonth(b.getMonth() + 1); else if (m.period === "week") b.setDate(b.getDate() + 7); else b.setDate(b.getDate() + 1);
                let c = 0, ce = false; for (let x = a; x < Math.min(b.getTime(), fine); x += 3600e3) { const v = kwhOra(x); if (v != null) { c += v; ce = true; } }
                if (ce) out[id].push({ start: a, change: +c.toFixed(3) }); d.setTime(b.getTime()); }
              continue; }
            /* stazione meteo (0.7.66): 7 giorni di statistiche orarie (media, minima, massima; pioggia: quanto è cresciuta) */
            if (STAZ_IDS[id]) { const z = STAZ_IDS[id], n = Date.now(), da = Math.max(st, n - 7 * 864e5), passo = m.period === "5minute" ? 3e5 : m.period === "hour" ? 3600e3 : 864e5;
              const x0 = m.period === "day" ? new Date(da).setHours(0, 0, 0, 0) : Math.floor(da / passo) * passo;
              for (let x = x0; x + (m.period === "day" ? 0 : passo) <= n; x += passo) { const L = []; for (let y = x; y < Math.min(x + passo, n); y += 6e5) L.push(valStaz(z.dc, z.n, y)); if (!L.length) continue;
                const cr = z.dc === "precipitation" ? (() => { let s = 0; for (let y = x; y < Math.min(x + passo, n); y += 6e5) s += piogInt(y) / 6; return +s.toFixed(2); })() : null;
                out[id].push({ start: x, mean: +(L.reduce((a, v) => a + v, 0) / L.length).toFixed(2), min: +Math.min(...L).toFixed(2), max: +Math.max(...L).toFixed(2), ...(cr != null ? { change: cr, state: L[L.length - 1] } : {}) }); }
              continue; }
            /* potenze ogni 5 minuti (0.7.52, salvaschermo «Consumi della casa»): sole a campana, casa con i picchi, batteria e rete di conseguenza */
            /* sanificazione (0.8.2): max, media e minimo ogni 5 minuti dai cicli di ELETTRO_P */
            /* 0.8.11: media pesata sul tempo, come Home Assistant (un picco di 40 secondi pesa poco nella media dei 5 minuti), fino a end_time */
            if (m.period === "5minute" && PUNTI(id) && ENT[id]) { const P = PUNTI(id), fine = Math.min(Date.now(), m.end_time ? new Date(m.end_time).getTime() : Infinity);
              for (let x = Math.floor(st / 3e5) * 3e5; x + 3e5 <= fine; x += 3e5) { const q = tratto(P, x, x + 3e5); out[id].push({ start: x, max: q.max, min: q.min, mean: +q.mean.toFixed(3) }); } continue; }
            /* 0.8.15: le ore (massimo e media), per contare i cicli del mese e dell'anno */
            if (m.period === "hour" && PUNTI(id) && ENT[id]) { const P = PUNTI(id), fine = Math.min(Date.now(), m.end_time ? new Date(m.end_time).getTime() : Infinity);
              for (let x = Math.floor(st / 3600e3) * 3600e3; x + 3600e3 <= fine; x += 3600e3) { const q = tratto(P, x, x + 3600e3); out[id].push({ start: x, max: q.max, min: q.min, mean: +q.mean.toFixed(3) }); } continue; }
            /* 0.8.15: lo split della cucina, acceso di giorno: potenza media e kWh per ora, giorno e mese */
            if (/^sensor\.split_cucina_(potenza|energia)$/.test(id)) { const n = Date.now(), kwh = h => h >= 7 && h < 23 ? .34 : .04, en = id.endsWith("energia");
              const passo = m.period === "5minute" ? 3e5 : m.period === "hour" ? 3600e3 : null;
              if (passo) { for (let x = Math.floor(st / passo) * passo; x + passo <= n; x += passo) { const k = kwh(new Date(x).getHours()) * passo / 3600e3; out[id].push(en ? { start: x, change: +k.toFixed(4) } : { start: x, mean: k * 1000 * 3600e3 / passo, max: k * 1100 * 3600e3 / passo }); } continue; }
              const d = new Date(st); d.setHours(0, 0, 0, 0); if (m.period === "month") d.setDate(1);
              while (d.getTime() < n) { const a = d.getTime(), b = new Date(d); if (m.period === "month") b.setMonth(b.getMonth() + 1); else b.setDate(b.getDate() + 1);
                let c = 0; for (let x = a; x < Math.min(b.getTime(), n); x += 3600e3) c += kwh(new Date(x).getHours()) * Math.min(1, (n - x) / 3600e3);
                out[id].push(en ? { start: a, change: +c.toFixed(3) } : { start: a, mean: c * 1000 / 24 }); d.setTime(b.getTime()); }
              continue; }
            /* contatori di energia degli elettrodomestici (0.8.11): quanto è cresciuto ogni 5 minuti, dalla potenza finta */
            if (m.period === "5minute" && EN_AP[id] && PUNTI(EN_AP[id][0]) && ENT[id]) { const [pw, k] = EN_AP[id], P = PUNTI(pw), fine = Math.min(Date.now(), m.end_time ? new Date(m.end_time).getTime() : Infinity);
              for (let x = Math.floor(st / 3e5) * 3e5; x + 3e5 <= fine; x += 3e5) out[id].push({ start: x, change: +(tratto(P, x, x + 3e5).wh / k).toFixed(5) }); continue; }
            if (m.period === "5minute") { const kw = ENT[id]?.a?.unit_of_measurement === "kW" ? 1000 : 1, q = { inverter_pv1_power: .43, inverter_pv2_power: .34, inverter_pv3_power: .23 }[id.split(".")[1]];
              for (let x = Math.floor(st / 3e5) * 3e5, i = 0; x < Date.now(); x += 3e5, i++) { const h = new Date(x).getHours() + new Date(x).getMinutes() / 60;
                const sol = Math.max(0, Math.sin((h - 7) / 11 * Math.PI)) * 5200, casa = 380 + 260 * Math.sin(i / 5) ** 2 + (h > 12 && h < 13.5 ? 1900 : 0) + (h > 19 && h < 21 ? 1400 : 0) + (i % 17 === 3 ? 1200 : 0);
                const bat = sol > casa ? -Math.min(1500, sol - casa) : Math.min(900, casa - sol) * (h > 18 || h < 2 ? 1 : 0), rete = casa - sol - bat;
                const v = q ? sol * q : id === "sensor.grid_power" ? rete : id === "sensor.battery_power" ? bat : null;
                if (v != null) out[id].push({ start: x, mean: +(v / kw).toFixed(3) }); } continue; }
            /* aria (0.7.43): andamento intorno al valore di adesso, con il giorno e la notte */
            if (ARIA_STORIA[id] || /^sensor\.(aria_|purificatore_|radon_|waqi_)/.test(id)) { const b = parseFloat(ENT[id]?.s) || 1; for (let x = st, i = 0; x < Date.now(); x += step, i++) { const h = new Date(x).getHours(), f = .72 + .22 * Math.sin((h - 14) / 24 * 2 * Math.PI) + .08 * Math.sin(i * 1.7);
              out[id].push({ start: x, mean: +(b * f).toFixed(3), min: +(b * f * .86).toFixed(3), max: +(b * f * 1.14).toFixed(3) }); } continue; } if (id.includes("acqua")) { for (let x = st, i = 0; x < Date.now(); x += step, i++) { const g = new Date(x).getDay(); out[id].push({ start: x, change: m.period === "month" ? 8.6 + 1.6 * Math.sin(i / 2) + (new Date(x).getMonth() > 4 && new Date(x).getMonth() < 9 ? 2.4 : 0) : +(.24 + .07 * Math.sin(i * 1.3) + (g === 0 || g === 6 ? .09 : 0)).toFixed(3) }); } continue; }
            for (let x = st, i = 0; x < Date.now(); x += step, i++) out[id].push({ start: x, change: id.includes("gas") ? (m.period === "month" ? 18 + 140 * Math.max(0, Math.cos((new Date(x).getMonth() + .5) / 12 * 2 * Math.PI)) : 1.4 + 1.6 * Math.abs(Math.sin(i / 3)) + .4 * (i % 2)) : id.includes("prod") ? 8 + 6*Math.sin(i) : id.includes("imp") ? 2 + Math.random()*3 : 3 + Math.random()*4, mean: 21 + 2*Math.sin(i/4), min: 19 + Math.sin(i/4), max: /pv\d?_power/.test(id) ? (ENT[id]?.a?.unit_of_measurement === "kW" ? 2.2 : 2200) : 23 + 2*Math.sin(i/4) }); }
          return out; }
        /* aria (0.7.43): da quanto i sensori dell'aria hanno il valore di adesso (prima un valore normale) */
        case "history/history_during_period": { const out = {}, t0 = new Date(m.start_time).getTime() / 1000;
          /* 👣 la giornata delle persone (0.8.24): stati di oggi e indirizzo del telefono di Anna */
          for (const [pid, L] of Object.entries(GIORNATE)) { const want = (m.entity_ids || []).includes(pid), geo = pid === "person.anna" && (m.entity_ids || []).includes("sensor.iphone_di_anna_geocoded_location");
            if (!want && !geo) continue; const n = Date.now() / 1000, P = [{ s: "home", lu: t0 }], G = [];
            for (const [mi, s1, ind] of L) { const q = n - mi * 60; if (q <= t0) { P[0].s = s1; continue; } P.push({ s: s1, lu: q }); if (ind) G.push({ s: ind, lu: q + 120 }); }
            if (want) out[pid] = P; if (geo) out["sensor.iphone_di_anna_geocoded_location"] = [{ s: "Via dei Tigli 12\n00100 Roma\nItalia", lu: t0 }, ...G]; }
          /* citofoni (0.8.22): squilli, movimenti, aperture e cancello di oggi e di ieri */
          if (CIT.length) { const H = citStoria(), da = t0 * 1000, fine = m.end_time ? Date.parse(m.end_time) : Date.now();
            for (const id of m.entity_ids || []) { const L = H[id]; if (!L) continue;
              if (/^(event|button)\./.test(id)) { const v = L.filter(x => x < da).pop(); out[id] = [{ s: v ? new Date(v).toISOString() : "unknown", lu: t0 }, ...L.filter(x => x >= da && x <= fine).map(x => ({ s: new Date(x).toISOString(), lu: x / 1000 }))]; continue; }
              const R = [{ s: "off", lu: t0 }]; for (const [x, y] of L) { if (x >= da && x <= fine) R.push({ s: "on", lu: x / 1000 }); if (y >= da && y <= fine && y <= Date.now()) R.push({ s: "off", lu: y / 1000 }); } out[id] = R; } }
          /* clima (0.7.55): gli ultimi 30 minuti con la temperatura della stanza che scende (soggiorno) o sale (cucina) */
          if (m.no_attributes === false) { const ora = Date.now() / 1000, C = { "climate.soggiorno": [27, 25], "climate.cucina": [18.3, 19.5] };
            /* caldaia dal termostato (0.8.30): una settimana di hvac_action dei termostati che scaldano (mattina e sera a cicli, la notte a riposo) */
            const TERMO = { "climate.termostato_corridoio": 0, "climate.radiatore_lavanderia": 7, "climate.smarther_cucina": 13 };
            if (t0 * 1000 < Date.now() - 20 * 3600e3) for (const id of m.entity_ids || []) { const e = ENT[id], k = TERMO[id]; if (!e || k == null) continue;
              const R = [], fine = Date.now(); let on = false;
              for (let x = Math.ceil(t0 / 300) * 300 * 1000; x <= fine; x += 300e3) { const d = new Date(x), h = d.getHours() + d.getMinutes() / 60, g = Math.floor(x / 864e5);
                const fascia = (h >= 6 && h < 8.5) || (h >= 17 + (g + k) % 3 * .5 && h < 22.5), ciclo = Math.floor((x / 6e4 + k * 3) / 25) % 2 === 0, v = fascia && ciclo && (g + k) % 7 !== 3;
                if (v !== on || !R.length) { R.push({ s: e.s, a: { ...e.a, hvac_action: v ? "heating" : "idle" }, lu: x / 1000 }); on = v; }
                /* 0.8.37: il radiatore della lavanderia stacca per un minuto e mezzo a metà ciclo (si unisce sotto i 3 minuti nelle accensioni del Clima) */
                else if (v && k === 7 && Math.floor(x / 300e3) % 5 === 2 && x + 90e3 < fine) R.push({ s: e.s, a: { ...e.a, hvac_action: "idle" }, lu: x / 1000 }, { s: e.s, a: { ...e.a, hvac_action: "heating" }, lu: (x + 90e3) / 1000 }); }
              out[id] = R; }
            for (const id of m.entity_ids || []) { const e = ENT[id], c = C[id]; if (!e || !c) continue;
              out[id] = Array.from({ length: 7 }, (_, i) => ({ s: e.s, a: { ...e.a, current_temperature: Math.round((c[0] + (c[1] - c[0]) * i / 6) * 10) / 10 }, lu: ora - (6 - i) * 300 })); }
            return out; }
          /* stazione meteo (0.7.66): un valore ogni 10 minuti negli ultimi 7 giorni */
          for (const id of m.entity_ids || []) { const z = STAZ_IDS[id]; if (!z) continue; const n = Date.now(), da = Math.max(t0 * 1000, n - 7 * 864e5);
            out[id] = []; for (let x = Math.ceil(da / 6e5) * 6e5; x <= n; x += 6e5) out[id].push({ s: String(+valStaz(z.dc, z.n, x).toFixed(1)), lu: x / 1000 }); }
          /* irrigazione (0.8.4): le zone hanno irrigato ogni mattina alle 6 (meno i giorni di pioggia), per i litri della stagione */
          { const IRRS = { "switch.rain_bird_sprinkler_2": [0, 12], "binary_sensor.prato_dietro_watering": [12, 15], "valve.orto_gocciolatore": [27, 8], "switch.zona_siepe": [35, 10] };
            for (const id of m.entity_ids || []) { const z = IRRS[id]; if (!z) continue; const n = Date.now(), L = [];
              for (let d = new Date(t0 * 1000); d.getTime() < n; d.setDate(d.getDate() + 1)) { const g = Math.floor(d.getTime() / 864e5); if (g % 5 === 2) continue;
                const a = new Date(d); a.setHours(6, z[0], 0, 0); const b = a.getTime() + z[1] * 6e4; if (a.getTime() < t0 * 1000 || b > n) continue;
                L.push({ s: id.startsWith("valve.") ? "open" : "on", lu: a.getTime() / 1000 }, { s: id.startsWith("valve.") ? "closed" : "off", lu: b / 1000 }); }
              out[id] = [{ s: id.startsWith("valve.") ? "closed" : "off", lu: t0 }, ...L]; } }
          /* stufa a pellet e sanificazione (0.8.2): la potenza della stufa nelle ultime 3 ore (STUFA_W: [minuti fa, W]) e i cicli di lavatrice e lavastoviglie (ELETTRO_P) */
          for (const id of m.entity_ids || []) {
            const fine = m.end_time ? new Date(m.end_time).getTime() : Date.now(), da = t0 * 1000;
            if (id === "sensor.stufa_pellet_potenza" && ENT[id]) { const P = STUFA_W.map(([mi, w]) => ({ t: Date.now() - mi * 60e3, w })), prima = P.filter(x => x.t <= da).pop();
              out[id] = [...(prima ? [{ s: String(prima.w), lu: da / 1000 }] : []), ...P.filter(x => x.t > da && x.t <= fine).map(x => ({ s: String(x.w), lu: x.t / 1000 }))]; continue; }
            const Q = PUNTI(id); if (!Q || !ENT[id]) continue;
            const prima = Q.filter(x => x.t <= da).pop();
            out[id] = [...(prima ? [{ s: String(prima.w), lu: da / 1000 }] : []), ...Q.filter(x => x.t > da && x.t <= fine).map(x => ({ s: String(x.w), lu: x.t / 1000 }))];
          }
          for (const id of m.entity_ids || []) { const q = ARIA_STORIA[id], e = ENT[id]; if (!q || !e) continue; const da = Date.now() / 1000 - q[1] * 60;
            out[id] = da > t0 ? [{ s: String(q[0]), lu: t0 }, { s: e.s, lu: da }] : [{ s: e.s, lu: t0 }]; }
          return out; }
        case "camera/capabilities": return { frontend_stream_types: { webrtc: ["hls", "web_rtc"], webrtc_ko: ["hls", "web_rtc"], hls: ["hls"] }[CAMM()] || [] };
        case "camera/webrtc/get_client_config": return { configuration: { iceServers: [] }, getCandidatesUpfront: false };
        case "camera/webrtc/candidate": { const pc = PCS[m.session_id]; if (!pc) throw { code: "not_found", message: "session" }; if (typeof m.candidate !== "object") throw { code: "invalid_format" }; await pc.addIceCandidate(m.candidate); return null; }
        case "camera/stream": return { url: "/mockhls/index.m3u8" };
        case "media_source/browse_media": { const r = MS[m.media_content_id || ""]; if (!r) throw { code: "browse_media_failed", message: "Unknown source" }; return r; }
        case "media_player/browse_media": { if (!m.entity_id.includes("sonos")) return MS[m.media_content_id || ""] || MS[""]; const r = SONOS[m.media_content_id || ""]; if (!r) throw { code: "browse_media_failed", message: "?" }; return r; }
        case "media_source/resolve_media": console.log("RESOLVE", JSON.stringify(m));
          if (JF && m.media_content_id.startsWith("media-source://jellyfin/")) { const id = m.media_content_id.split("/").pop();
            return { url: jfUrl(id), mime_type: { "1": "audio/mpeg", "2": "audio/flac", "3": "audio/mp4" }[id.slice(-1)] || "audio/mpeg" }; }
          if (/\/nduja\/(movimento|telecamere)\//.test(m.media_content_id)) { const nome = m.media_content_id.split("/").pop(), F = JSON.parse(localStorage.getItem("mockCasa") || "{}").movimento?.dati?.foto || [];   // foto di movimento (0.8.31)
            if (F.some(v => v.file === nome && v.media === m.media_content_id)) return { url: IMG + "cam-movimento.svg", mime_type: "image/jpeg" }; }
          if (/\/nduja\/telecamere\//.test(m.media_content_id)) { const f = window.mockCamFoto?.[m.media_content_id.split("/").pop()]; if (!f || f.cartella === "buttata") throw { code: "resolve_media_failed", message: "Unknown" }; return { url: IMG + (f.nuova ? "cam-arlo-nuova.svg" : "cam-arlo-vecchia.svg"), mime_type: "image/jpeg" }; }   // foto di «Cosa vede?» (0.8.11)
          if (/\/nduja\/garage\//.test(m.media_content_id)) return { url: IMG + "cam-garage.svg", mime_type: "image/jpeg" };   // immagine guardata dal controllo del garage (0.8.23)
          if (/\/Salvaschermo\//.test(m.media_content_id)) return { url: IMG + m.media_content_id.split("/").pop(), mime_type: "image/svg+xml" };
          return { url: brano(m.media_content_id), mime_type: "audio/wav" };
        case "auth/sign_path": return { path: /\/chat_foto\//.test(m.path) ? IMG + "cam-hd.svg?authSig=finto" : m.path + "?authSig=finto" };
        /* 🕸️ mappa (0.8.29): zha/topology/update ci mette un attimo; la mappa di Zigbee2MQTT arriva da nduja_dashboard/zigbee_mappa (zigbeemappa.py).
           mockZ2mMappa = "no" (MQTT senza risposta: un solo livello) o "vuota" (nessuna mappa finché non si aggiorna) */
        case "zha/topology/update": if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" }; await new Promise(r => setTimeout(r, 1500)); return null;
        case "nduja_dashboard/zigbee_mappa": { const modo = localStorage.getItem("mockZ2mMappa") || "";
          if (modo === "no") return { mqtt: false, mappa: null };
          if (modo === "vuota" && !m.aggiorna && !window.mockZ2mFatta) return { mqtt: true, mappa: null };
          if (m.aggiorna) { await new Promise(r => setTimeout(r, 900)); window.mockZ2mFatta = true; }
          const C = { ieee: "0x00124b0000c0ffee", nome: "Coordinator", tipo: "Coordinator" }, N = [C, ...ZB.z2m.map(z => ({ ieee: z.ieee, nome: z.nome, tipo: z.tipo, ko: z.ko }))];
          const id = n => ZB.z2m.find(z => z.nome === n), L = [];
          const lk = (s, t, lqi, rel) => L.push({ s, t, lqi, rel, depth: 1 });
          lk(id("Presa studio").ieee, C.ieee, 176, 1); lk(id("Luce scale").ieee, C.ieee, 204, 1); lk(id("Luce scale").ieee, id("Presa studio").ieee, 120, 2);
          lk(id("Sensore porta garage").ieee, id("Presa studio").ieee, 72, 1); lk(id("Vibrazione lavatrice").ieee, id("Luce scale").ieee, 112, 1); lk(id("Pulsante cucina").ieee, C.ieee, 58, 1);
          return { mqtt: true, mappa: { nodi: N, link: L, quando: Date.now() / 1000 - 600 } }; }
        case "zha/devices": if (localStorage.getItem("mockNoAdmin")) throw { code: "unauthorized", message: "Unauthorized" }; await new Promise(r => setTimeout(r, 150)); return JSON.parse(JSON.stringify(ZB.zha));
        case "get_panels": return { lovelace: { component_name: "lovelace", icon: null, title: null, url_path: "lovelace", require_admin: false },
          "dashboard-tablet": { component_name: "lovelace", icon: "mdi:tablet", title: "Tablet cucina", url_path: "dashboard-tablet", require_admin: false },
          "casa-giardino": { component_name: "lovelace", icon: "mdi:flower", title: "Giardino", url_path: "casa-giardino", require_admin: false },
          map: { component_name: "map", icon: "mdi:tooltip-account", title: "map", url_path: "map", require_admin: false }, energy: { component_name: "energy", icon: "mdi:lightning-bolt", title: "energy", url_path: "energy", require_admin: false },
          history: { component_name: "history", icon: "mdi:chart-box", title: "history", url_path: "history", require_admin: false }, logbook: { component_name: "logbook", icon: "mdi:format-list-bulleted-type", title: "logbook", url_path: "logbook", require_admin: false },
          config: { component_name: "config", icon: "mdi:cog", title: "config", url_path: "config", require_admin: true }, profile: { component_name: "profile", icon: null, title: null, url_path: "profile", require_admin: false },
          "developer-tools": { component_name: "developer-tools", icon: "mdi:hammer", title: "developer_tools", url_path: "developer-tools", require_admin: true },
          nduja: { component_name: "custom", icon: "mdi:chili-hot", title: "'Nduja", url_path: "nduja", require_admin: false, config: { _panel_custom: { name: "nduja-dashboard" } } } };
        case "get_config": return { version: "2026.10.1", location_name: "Casa", currency: localStorage.getItem("mockValuta") || "EUR", components: ["frontend", "backup", ...(BKM.core ? [] : ["hassio"])] };
        case "backup/config/info": case "backup/agents/info": case "backup/info": case "backup/config/update": case "backup/generate_with_automatic_settings": return BKM.ws(m);
        case "supervisor/api": if (BKM.core) throw { code: "unknown_command", message: "Unknown command." }; if (m.endpoint === "/addons" && m.method === "get") return BKM.app(); throw { code: "unknown_error", message: m.endpoint };
        case "config/label_registry/list": return JSON.parse(localStorage.getItem("mockLabels") || '[{"label_id":"festa","name":"Natale"},{"label_id":"sera","name":"Sera"},{"label_id":"promemoria","name":"Promemoria"},{"label_id":"sicurezza","name":"Sicurezza"}]');
        case "config/label_registry/create": { const L = JSON.parse(localStorage.getItem("mockLabels") || '[{"label_id":"festa","name":"Natale"},{"label_id":"sera","name":"Sera"},{"label_id":"promemoria","name":"Promemoria"},{"label_id":"sicurezza","name":"Sicurezza"}]'), l = { label_id: "nduja", name: m.name, icon: m.icon }; L.push(l); localStorage.setItem("mockLabels", JSON.stringify(L)); console.log("WS", JSON.stringify(m)); return l; }
        case "config/entity_registry/get": return { entity_id: m.entity_id, labels: ["casa"], ...(m.entity_id.startsWith("media_player.ma_") ? { config_entry_id: "ma_finta", platform: "music_assistant" } : {}) };
        case "config/entity_registry/update": { console.log("WS", JSON.stringify(m)); if ("area_id" in m) { const e = REG.entities.find(x => x.ei === m.entity_id); if (e) e.ai = m.area_id; }
          return { entity_entry: { entity_id: m.entity_id, labels: m.labels, area_id: m.area_id } }; }
        case "call_service":
          /* ogni comando finisce in window.mockSvc («dominio.servizio {dati} → {destinazione}»): per controllare che i pulsanti chiamino i servizi giusti */
          (window.mockSvc = window.mockSvc || []).push(m.domain + "." + m.service + " " + JSON.stringify(m.service_data || {}) + " → " + JSON.stringify(m.target || {}));
          /* Eisenberg finto (0.8.21): scatto → la foto nuova dopo 3 s (byte diversi, nessuna data); arlo_retro in standby rifiuta */
          { const bt = m.domain === "button" && m.service === "press" ? /^button\.arlo_(vialetto|retro|portico)_snapshot$/.exec([].concat(m.target?.entity_id || [])[0] || "") : null;
            const cam = m.domain === "eisenberg" && m.service === "snapshot" ? [].concat(m.target?.entity_id || m.service_data?.entity_id || [])[0] : bt ? "camera.arlo_" + bt[1] : null;
            if (cam && EIS.length) { console.log("EISENBERG scatto", cam, m.domain);
              if (cam === "camera.arlo_retro") throw { code: "home_assistant_error", message: "Cannot snapshot while disarmed. Arm the camera first." };
              const e = ENT[cam]; if (e) setTimeout(() => { e.a = { ...e.a, entity_picture: IMG + "cam-arlo-nuova.svg?token=" + cam }; window.mockStati?.({ c: { [cam]: { "+": { a: e.a } } } }); }, +(localStorage.getItem("mockEisRitardo") || 3) * 1000);
              return { response: null }; } }
          /* citofono finto (0.8.22): «Sblocca cancello» apre il cancello per 8 s, «Sblocca porta» la serratura per 3 s */
          { const tid = [].concat(m.target?.entity_id || [])[0] || "";
            if (m.domain === "button" && m.service === "press" && /^button\.citofono_cancello_sblocca_/.test(tid) && ENT[tid]) {
              const manda = (id, s) => { const e = ENT[id]; e.s = s; e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s, lc: e.lc } } } }); };
              manda(tid, new Date().toISOString());
              const q = tid.endsWith("cancello") ? ["binary_sensor.citofono_cancello_cancello_aperto", 8000] : ["binary_sensor.citofono_cancello_serratura_aperta", 3000];
              setTimeout(() => manda(q[0], "on"), 600); setTimeout(() => manda(q[0], "off"), 600 + q[1]);
              return { response: null }; } }
          /* LG webOS finto (0.8.47, #52): tv/getChannelList dà canali inventati (satellite, terrestre, cavo, una radio, uno nascosto), tv/openChannel
             mette il nome in media_title; con la TV spenta i comandi falliscono come quella vera. mockLgCanali = "no": la risposta non ha la lista */
          { const tid = [].concat(m.target?.entity_id || [])[0] || "", e = ENT[tid];
            if (tid === "media_player.lg_camera" && e && m.domain === "media_player" && ["turn_on", "turn_off"].includes(m.service)) {
              e.s = m.service === "turn_on" ? "on" : "off"; e.lc = Date.now() / 1000; window.mockStati?.({ c: { [tid]: { "+": { s: e.s, lc: e.lc } } } }); return { response: null }; }
            if (tid === "media_player.lg_camera" && e && m.domain === "webostv" && m.service === "command") {
              if (e.s === "off") throw { code: "home_assistant_error", message: "Error calling async_command on entity media_player.lg_camera, state:off" };
              const C = [["1", "Canale Uno", "Terrestrial", "Terrestrial Digital TV"], ["2", "Canale Due", "Terrestrial", "Terrestrial Digital TV"], ["5", "Cinque Notizie", "Terrestrial", "Terrestrial Digital TV"],
                ["20", "Venti Film", "Terrestrial", "Terrestrial Digital TV"], ["27", "Cartoni Ventisette", "Terrestrial", "Terrestrial Digital TV"], ["1", "Prima Sat HD", "Satellite", "Satellite Digital TV"],
                ["101", "Sport Orbita", "Satellite", "Satellite Digital TV"], ["108", "Viaggi nel Mondo", "Satellite", "Satellite Digital TV"], ["301", "Cinema Stellare", "Satellite", "Satellite Digital TV"],
                ["501", "Notizie dal Cielo", "Satellite", "Satellite Digital TV"], ["720", "Radio Lassù", "Satellite", "Satellite Digital Radio", 1], ["41", "Città Cavo", "Cable", "Cable Digital TV"],
                ["999", "Prova nascosta", "Terrestrial", "Terrestrial Digital TV", 0, 1]]
                .map(([n, nome, mode, type, r, inv], i) => ({ channelId: `${mode[0]}_${i}_${n}_0_0_${1000 + i}_0`, channelNumber: n, channelName: nome, channelMode: mode, channelType: type, Radio: !!r, Invisible: !!inv }));
              const cmd = m.service_data?.command;
              if (cmd === "tv/getChannelList") return { response: m.return_response ? { [tid]: localStorage.getItem("mockLgCanali") === "no" ? { returnValue: true } : { returnValue: true, channelList: C } } : null };
              if (cmd === "tv/openChannel") { const x = C.find(y => y.channelId === m.service_data?.payload?.channelId);
                if (!x) throw { code: "home_assistant_error", message: "Error calling tv/openChannel: channel not found" };
                e.a = { ...e.a, source: "Live TV", media_title: x.channelName }; window.mockStati?.({ c: { [tid]: { "+": { a: e.a } } } }); return { response: null }; }
              return { response: null }; } }
          if (BBF.svc(m, ENT, window.mockStati)) return { response: null };
          if (m.domain === "mealie") { const r = await MLF.svc(m); if (r) return { response: m.return_response ? r : null }; }
          if (JFF.svc(m, ENT, window.mockStati)) { console.log("SVC", JSON.stringify(m)); return { response: null }; }
          if (m.domain === "calendar" && m.service === "get_events") { const ids = [].concat(m.target.entity_id), da = new Date(m.service_data?.start_date_time || Date.now()), a = new Date(m.service_data?.end_date_time || Date.now() + 7 * 864e5);
            return { response: Object.fromEntries(ids.map(id => [id, { events: (localStorage.getItem("mockVuote") ? [] : occorrenze(id, da, a)).map(e => ({ start: e.start, end: e.end, summary: e.summary, ...(e.description ? { description: e.description } : {}), ...(e.location ? { location: e.location } : {}) })) }])) }; }
          if (m.type === "recorder/statistic_during_period") return { change: 1.23 };
          /* mockPioggiaDomani: domani piove (prova dell'avviso dell'irrigazione) */
          if (m.domain === "weather") { const pd = localStorage.getItem("mockPioggiaDomani");
            /* meteo (0.7.41): 48 ore inventate (pioggia adesso, poi schiarite, rovesci domani pomeriggio) */
            if (m.service_data?.type === "hourly" && /astroweather/.test(m.target.entity_id)) return { response: { [m.target.entity_id]: { forecast: astroPrev() } } };
            /* LS mockPioggiaOre = N (0.8.8): sereno adesso, pioggia probabile tra N ore (70%) per tre ore */
            const pOre = localStorage.getItem("mockPioggiaOre");
            if (m.service_data?.type === "hourly" && pOre != null) { const h0 = new Date(), N = +pOre; h0.setMinutes(0, 0, 0);
              return { response: { [m.target.entity_id]: { forecast: Array.from({ length: 48 }, (_, i) => { const d = new Date(h0.getTime() + i * 3600e3), h = d.getHours(), piove = i >= N && i < N + 3;
                return { datetime: d.toISOString(), condition: piove ? "rainy" : h < 7 || h >= 18 ? "clear-night" : "partlycloudy", temperature: 12 + (i % 6), precipitation_probability: piove ? 70 : 10, precipitation: piove ? 1.5 : 0, wind_speed: 8, humidity: 70 }; }) } } }; }
            if (m.service_data?.type === "hourly") { const h0 = new Date(); h0.setMinutes(0, 0, 0);
              return { response: { [m.target.entity_id]: { forecast: Array.from({ length: 48 }, (_, i) => { const d = new Date(h0.getTime() + i * 3600e3), h = d.getHours(), notte = h < 7 || h >= 18;
                const pr = i < 3 ? 75 - i * 15 : i >= 26 && i <= 30 ? 55 + (i - 26) * 8 : i > 30 && i < 34 ? 30 : i < 6 ? 25 : 5;
                const cond = i < 3 ? "rainy" : i >= 27 && i <= 30 ? (i === 29 ? "lightning-rainy" : "pouring") : i < 8 ? "cloudy" : pr > 20 ? "cloudy" : notte ? (i % 5 ? "clear-night" : "partlycloudy") : i % 4 ? "sunny" : "partlycloudy";
                return { datetime: d.toISOString(), condition: cond, temperature: Math.round((15.5 + 5 * Math.sin((h - 9) / 24 * 2 * Math.PI) - (i > 24 ? 1.5 : 0)) * 10) / 10, precipitation_probability: pr,
                  precipitation: pr >= 50 ? Math.round(pr / 25) / 2 : 0, wind_speed: 8 + (i % 7) * 2, wind_bearing: 290 + (i % 5) * 8, humidity: 70 + (pr > 40 ? 15 : 0), uv_index: notte ? 0 : 2 }; }) } } }; }
            return { response: { [m.target.entity_id]: { forecast: [0,1,2,3,4,5,6,7,8,9].map(i => ({ datetime: day(i, 12), condition: i === 0 || (pd && i === 1) ? "rainy" : i === 3 && pd ? "partlycloudy" : i === 5 ? "cloudy" : i === 6 ? "lightning-rainy" : i === 8 ? "partlycloudy" : "sunny",
              temperature: i < 5 ? 20 + i : [19, 15, 17, 18, 21][i - 5], templow: i < 5 ? 12 : [11, 9, 8, 10, 12][i - 5],
              precipitation_probability: i === 0 ? 80 : pd && i === 1 ? 85 : pd && i === 3 ? 20 : i === 6 ? 70 : i === 5 ? 30 : 0, precipitation: pd && i === 1 ? 6.5 : i === 6 ? 9.2 : 0,
              wind_speed: 10 + i * 2, wind_bearing: [315, 300, 270, 200, 180, 160, 225, 340, 0, 45][i], uv_index: [1, 5, 6, 6, 5, 3, 2, 4, 5, 6][i] })) } } }; }
          /* riassunto della casa (0.7.67): l'IA finta risponde dopo un attimo; ogni richiesta resta in window.mockIA (per controllare i dati mandati).
             mockIAErr = "chiave" | "limite" | "vuoto": l'IA sbaglia come farebbe quella vera */
          /* hass-aarlo finto (0.8.11, #17): camera_request_snapshot → «taking snapshot» e dopo 1,8 s la foto nuova (mockArloScatto = "no": la telecamera non risponde) */
          if (m.domain === "aarlo") { const id = [].concat(m.target?.entity_id || m.service_data?.entity_id || [])[0], e = ENT[id];
            /* 0.8.13 (#38): image_source come lo scrive hass-aarlo di base («snapshot/12-07 20:51», mese-giorno e ora di casa). mockArloRitardo = secondi:
               come con laurafabry, lo scatto finisce e gli attributi cambiano subito (attività recente), ma la foto nuova arriva solo dopo questi secondi */
            if (m.service === "camera_request_snapshot" && e && localStorage.getItem("mockArloScatto") !== "no") {
              const z = n => String(n).padStart(2, "0"), src = () => { const d = new Date(); return `snapshot/${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
              const rit = +(localStorage.getItem("mockArloRitardo") || 0) * 1000, foto = () => { e.a = { ...e.a, entity_picture: IMG + "cam-arlo-nuova.svg", image_source: src() }; window.mockStati?.({ c: { [id]: { "+": { a: e.a } } } }); };
              setTimeout(() => arloStato("taking snapshot"), 200);
              setTimeout(() => { e.s = "idle"; e.lc = Date.now() / 1000; e.a = { ...e.a, recent_activity: true, signal_strength: 3 }; if (!rit) e.a = { ...e.a, entity_picture: IMG + "cam-arlo-nuova.svg", image_source: src() };
                window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a, lc: e.lc } } } }); }, 1800);
              if (rit) setTimeout(foto, rit); }
            return { response: null }; }
          if ((m.domain === "ai_task" && m.service === "generate_data") || (m.domain === "conversation" && m.service === "process")) return iaFinta(m);
          if (m.domain === "nduja_dashboard" && m.service === "salva_riassunto") { const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.riassunto || { rev: 0, dati: {} }, d = { ...x.dati }, ora = new Date().toISOString();
            if ((m.service_data?.testo || "").trim()) { Object.assign(d, { testo: m.service_data.testo.trim(), quando: ora, fonte: "auto" }); delete d.errore; } else d.errore = { msg: m.service_data?.errore || "vuoto", quando: ora };
            C.riassunto = { rev: x.rev + 1, dati: d }; localStorage.setItem("mockCasa", JSON.stringify(C)); setTimeout(() => window.mockCasaEv?.({ sezione: "riassunto", rev: x.rev + 1 }), 30); return { response: null }; }
          /* distacco dei carichi (0.8.3): come distacco.py in Home Assistant (prese staccate, registro, sensore) */
          /* 🅿 garage (0.8.23): come garage.py. mockGarageIA = "aperta" | "chiusa" (predefinita) | "boh" | "errore": cosa «vede» l'IA finta */
          if (m.domain === "nduja_dashboard" && m.service === "controlla_garage") { const porta = m.service_data?.porta, g = LAYOUT.garage?.[porta] || {}, sens = LAYOUT.accessi?.voci?.[porta]?.sensore;
            if (!g.cam || !ENT[g.cam]) throw { code: "service_validation_error", message: "scegli la telecamera del garage nella plancia" };
            await new Promise(r => setTimeout(r, +(localStorage.getItem("mockIARitardo") || 900)));
            const C = JSON.parse(localStorage.getItem("mockCasa") || "{}"), x = C.garage || { rev: 0, dati: {} }, prima = x.dati[porta] || {}, ora = new Date().toISOString(), v = localStorage.getItem("mockGarageIA") || "chiusa";
            const ps = ENT[porta]?.s, ss = sens && ENT[sens]?.s, so = ps === "opening" || ps === "closing" ? "muove" : ss === "on" ? "aperta" : ss === "off" ? "chiusa" : { open: "aperta", closed: "chiusa" }[ps] || "non_so";
            let voce, avvisa = false;
            if (v === "errore") voce = { ...prima, errore: "Error generating content: 429 RESOURCE_EXHAUSTED", errore_quando: ora, camera: g.cam, ia: "ai_task.gemini_finto" };
            else { const esito = v === "boh" ? "incerta" : v, accordo = esito === "incerta" || !["aperta", "chiusa"].includes(so) ? null : esito === so; avvisa = accordo === false && !prima.avvisato;
              voce = { quando: ora, camera: g.cam, ia: "ai_task.gemini_finto", esito, sensore: so, accordo, risposta: v === "boh" ? "Non riesco a vedere bene la porta: l'immagine è buia." : v === "aperta" ? "Aperta" : "Chiusa",
                foto: "media-source://media_source/local/nduja/garage/" + porta.split(".")[1] + ".jpg", mime: "image/jpeg", avvisato: accordo === false }; }
            C.garage = { rev: x.rev + 1, dati: { ...x.dati, [porta]: voce } }; localStorage.setItem("mockCasa", JSON.stringify(C)); setTimeout(() => window.mockCasaEv?.({ sezione: "garage", rev: x.rev + 1 }), 30);
            return { response: { esito: voce.esito || "incerta", sensore: so, accordo: v === "errore" ? null : voce.accordo, risposta: voce.risposta || "", quando: ora, errore: voce.errore && v === "errore" ? voce.errore : "", avvisa, camera: g.cam } }; }
          /* 🚨 movimento con la casa vuota (0.8.31): come movimento.py. mockMovIA = "gatto" (predefinita) | "persona" | "errore" */
          if (m.domain === "nduja_dashboard" && m.service === "foto_movimento") return { response: await mockFotoMov(m.service_data || {}) };
          if (m.domain === "nduja_dashboard" && m.service === "scelta_movimento") return { response: mockSceltaMov(m.service_data || {}) };
          if (m.domain === "nduja_dashboard" && m.service === "posta") { if (localStorage.getItem("mockNoServPosta")) throw { code: "not_found", message: "Service nduja_dashboard.posta not found." };
            return { response: mockPosta(m.service_data?.azione, m.service_data?.da || (localStorage.getItem("mockNoAdmin") ? "Anna Demo" : "Mario Demo")) }; }
          if (m.domain === "nduja_dashboard" && m.service === "distacco") { mockDistacco(m.service_data || {}); return { response: null }; }
          if (m.domain === "nduja_dashboard" && m.service === "irrigazione") { mockIrrigazione(m.service_data || {}); return { response: null }; }
          if (m.domain === "script" && m.service === "turn_on" && [].concat(m.target?.entity_id).includes("script.nduja_irrigazione_programmi")) { mockProgramma(m.service_data?.variables); return { response: null }; }
          /* liste (0.7.39): le voci cambiano davvero e arrivano agli abbonati */
          if (mockTodo(m)) { console.log("SVC", JSON.stringify(m)); return { response: {} }; }
          /* irrigazione (0.7.31): Rain Bird, Hydrawise, valvole, script del timer e ritardo pioggia cambiano lo stato finto */
          /* acqua (0.7.44): con la valvola chiusa l'acqua si ferma */
          if (m.domain === "valve" && [].concat(m.target?.entity_id || []).includes("valve.acqua_principale") && ENT["sensor.portata_acqua"]) { const q = m.service === "close_valve" ? "0" : String(ACQUA_M[0]); ENT["sensor.portata_acqua"].s = q; ENT["sensor.portata_acqua"].lc = Date.now() / 1000; setTimeout(() => window.mockStati?.({ c: { "sensor.portata_acqua": { "+": { s: q, lc: Date.now() / 1000 } } } }), 300); }
          /* wallbox (0.8.11): Easee e go-e finte */
          if (mockWallbox(m)) { console.log("SVC", JSON.stringify(m)); return { response: {} }; }
          if (mockIrr(m)) { console.log("SVC", JSON.stringify(m)); return { response: {} }; }
          /* caldaia (0.7.37): acqua calda, modalità e circuito cambiano lo stato finto */
          /* Netatmo (0.8.10): programmi, preimpostazioni e «fino a» cambiano lo Smarther finto come farebbe l'integrazione */
          if (m.domain === "netatmo" || (m.domain === "climate" && m.service === "set_preset_mode")) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue; const d = m.service_data || {}, a = { ...e.a };
            if (m.service === "set_schedule") { if (!(ENT["select.casa"]?.a.options || []).includes(d.schedule_name)) throw { code: "home_assistant_error", message: d.schedule_name + " is not a valid schedule" };
              a.selected_schedule = d.schedule_name; a.preset_mode = "schedule"; ENT["select.casa"].s = d.schedule_name; setTimeout(() => window.mockStati?.({ c: { "select.casa": { "+": { s: d.schedule_name } } } }), 120); }
            else if (m.service === "set_preset_mode" || m.service === "set_preset_mode_with_end_datetime") a.preset_mode = d.preset_mode;
            else if (m.service === "set_temperature_with_end_datetime") { a.temperature = d.target_temperature; a.preset_mode = "manual"; }
            else if (m.service === "clear_temperature_setting") a.preset_mode = "schedule";
            e.a = a; setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a } } } }), 120); }
          if (m.domain === "climate" && m.service === "set_temperature" && ENT[[].concat(m.target?.entity_id || [])[0]]?.a.selected_schedule != null) { const e = ENT[[].concat(m.target.entity_id)[0]]; e.a = { ...e.a, preset_mode: "manual" }; }
          if (["water_heater", "select", "climate"].includes(m.domain) && /^(set_temperature|set_operation_mode|select_option|set_hvac_mode|turn_on|turn_off)$/.test(m.service)) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue; const d = m.service_data || {}, a = { ...e.a };
            if (m.service === "set_temperature") a.temperature = d.temperature; else if (m.service === "set_operation_mode") { a.operation_mode = d.operation_mode; e.s = d.operation_mode; }
            else if (m.service === "select_option") { e.s = d.option;
              if (id === "select.albero_di_natale_modalita") { const L = ENT["light.albero_di_natale_2"]; L.s = d.option === "off" ? "off" : "on"; L.a = { ...L.a, brightness: d.option === "off" ? null : L.a.brightness || 204 }; setTimeout(() => window.mockStati?.({ c: { "light.albero_di_natale_2": { "+": { s: L.s, a: L.a } } } }), 120); } } else if (m.service === "set_hvac_mode") e.s = d.hvac_mode; else if (m.service === "turn_off") e.s = "off"; else if (m.service === "turn_on") e.s = m.domain === "climate" ? (a.hvac_modes || []).find(x => x !== "off") || "heat" : "on";
            e.a = a; setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a } } } }), 120); }
          /* 📻 package delle web radio finto (0.8.26): select, interruttori, volume, orari e gli script che aggiungono e tolgono casse dal gruppo */
          if (["input_select", "input_boolean", "input_number", "input_datetime", "script"].includes(m.domain)) {
            const C = {}, d = m.service_data || {}, metti = id => { const e = ENT[id]; if (e) { e.lc = Date.now() / 1000; C[id] = { "+": { s: e.s, a: e.a, lc: e.lc } }; } };
            for (const id of [].concat(m.target?.entity_id || d.entity_id || [])) { const e = ENT[id]; if (!e) continue;
              if (m.service === "select_option") e.s = d.option; else if (m.service === "set_value") e.s = String(d.value); else if (m.service === "set_datetime") e.s = d.time;
              else if (["turn_on", "turn_off", "toggle"].includes(m.service) && m.domain === "input_boolean") e.s = m.service === "toggle" ? (e.s === "on" ? "off" : "on") : m.service === "turn_on" ? "on" : "off";
              else if (m.domain === "script" && /^script\.(add|remove)_alexa$/.test(id) && ENT["group.multiroom_alexa"]) {
                const nome = ENT["input_select.list_alexa_speaker_multiroom"].s, cassa = Object.keys(ENT).find(x => x.startsWith("media_player.") && String(ENT[x].a.friendly_name || "").toLowerCase() === nome.toLowerCase());
                const g = ENT["group.multiroom_alexa"]; let L = (g.a.entity_id || []).filter(x => x !== cassa); if (id.endsWith("add_alexa") && cassa) L = [...L, cassa]; g.a = { ...g.a, entity_id: L }; metti("group.multiroom_alexa"); }
              metti(id);
              if (id === "input_select.stazioni_radio_alexa" && ENT["sensor.radio_alexa"]) { const r = ENT["sensor.radio_alexa"]; r.s = e.s;
                r.a = { ...r.a, entity_picture: { "RADIO COLLINA": " " + IMG + "cover-b.svg", "ONDA UNO": " " + IMG + "cover-a.svg" }[e.s] || "" }; metti("sensor.radio_alexa"); } }
            /* l'automazione del package: con la radio accesa le casse del gruppo suonano la stazione */
            if (ENT["input_boolean.web_radio_alexa"]) for (const x of ENT["group.multiroom_alexa"]?.a.entity_id || []) { const e = ENT[x]; if (!e) continue;
              const on = ENT["input_boolean.web_radio_alexa"].s === "on"; e.s = on ? "playing" : "idle"; e.a = { ...e.a, media_title: on ? ENT["input_select.stazioni_radio_alexa"].s : null, media_artist: on ? "TuneIn" : null }; metti(x); }
            console.log("SVC", JSON.stringify(m)); setTimeout(() => window.mockStati?.({ c: C }), 100); return { response: null }; }
          /* Music Assistant finta: ricerca in un piccolo catalogo inventato, coda, riproduzione e passaggio della coda */
          if (m.domain === "music_assistant") { const r = mockMA(m); console.log("SVC", JSON.stringify(m)); return { response: r }; }
          if (m.domain === "media_player" && ["media_pause", "media_stop"].includes(m.service)) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue;
            e.s = m.service === "media_pause" ? "paused" : "idle"; setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s } } } }), 120); }
          /* schede oggetto (0.7.55): serrature (con la chiave che gira) e robot cambiano davvero */
          if (m.domain === "lock" && ["lock", "unlock", "open"].includes(m.service)) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e || e.s === "unavailable") continue;
            const manda = () => { e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s: e.s, lc: e.lc } } } }); };
            e.s = { lock: "locking", unlock: "unlocking", open: "opening" }[m.service]; manda();
            setTimeout(() => { e.s = { lock: "locked", unlock: "unlocked", open: "open" }[m.service]; manda(); if (m.service === "open") setTimeout(() => { e.s = "unlocked"; manda(); }, 5000); }, 1800); }
          if (m.domain === "vacuum" || m.domain === "dreame_vacuum") for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue;
            const manda = () => { e.lc = Date.now() / 1000; window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a, lc: e.lc } } } }); };
            const nuovo = { start: "cleaning", pause: "paused", stop: "idle", return_to_base: "returning", vacuum_clean_segment: "cleaning", send_command: "cleaning" }[m.service]; if (!nuovo) continue;
            clearTimeout(MOV[id]); e.s = nuovo; e.a = { ...e.a, status: nuovo }; manda();
            if (nuovo === "returning") MOV[id] = setTimeout(() => { e.s = "docked"; e.a = { ...e.a, status: "charging", charging: true }; manda(); }, 9000); }
          /* tapparelle (0.7.42): si muovono davvero, un 5% ogni 350 ms (quelle senza posizione in 3 secondi) */
          if (m.domain === "cover") mockCover(m);
          /* sirene (0.8.2): accese e spente davvero */
          if (m.domain === "siren" && ["turn_on", "turn_off", "toggle"].includes(m.service)) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue;
            e.s = m.service === "toggle" ? (e.s === "on" ? "off" : "on") : m.service === "turn_on" ? "on" : "off"; setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s } } } }), 80); }
          /* automazioni (0.7.64): accese, spente, eseguite */
          if (m.domain === "automation") for (const id of [].concat(m.target?.entity_id || m.service_data?.entity_id || [])) { const e = ENT[id]; if (!e) continue;
            if (m.service === "trigger") e.a = { ...e.a, last_triggered: new Date().toISOString() }; else e.s = m.service === "toggle" ? (e.s === "on" ? "off" : "on") : m.service === "turn_on" ? "on" : "off";
            setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a } } } }), 80); }
          /* aria (0.7.43): purificatori, umidificatori e deumidificatori cambiano davvero */
          if (["fan", "humidifier", "homeassistant", "number"].includes(m.domain)) mockAria(m);
          /* luci e interruttori: lo stato cambia davvero, come in Home Assistant (anche i membri dei gruppi) */
          if (["light", "switch"].includes(m.domain) && ["turn_on", "turn_off", "toggle"].includes(m.service)) mockLuci(m);
          /* casse unite (0.7.56): join e unjoin cambiano group_members di tutte le casse coinvolte; chi si unisce suona quello che suona il gruppo */
          if (m.domain === "media_player" && ["join", "unjoin"].includes(m.service)) {
            const C = {}, gruppo = id => { const g = ENT[id]?.a.group_members; return Array.isArray(g) && g.length > 1 ? g : [id]; };
            const metti = (g) => g.forEach(x => { const e = ENT[x]; if (!e) return; e.a = { ...e.a, group_members: g.length > 1 ? [...g] : [] }; C[x] = { "+": { s: e.s, a: e.a } }; });
            const togli = x => { const g = gruppo(x).filter(y => y !== x); metti(g); metti([x]); };
            if (m.service === "unjoin") [].concat(m.target?.entity_id || []).forEach(togli);
            else for (const capo of [].concat(m.target?.entity_id || [])) { const nuovi = [].concat(m.service_data?.group_members || []).filter(x => x !== capo && ENT[x]);
              nuovi.forEach(x => { if (gruppo(x).length > 1) togli(x); });
              const g = [...new Set([...gruppo(capo), ...nuovi])], L = ENT[capo];
              nuovi.forEach(x => { const e = ENT[x]; e.s = L.s; e.a = { ...e.a, media_title: L.a.media_title, media_artist: L.a.media_artist, entity_picture: L.a.entity_picture, media_content_id: L.a.media_content_id }; });
              metti(g); }
            console.log("SVC", JSON.stringify(m)); setTimeout(() => window.mockStati?.({ c: C }), 120);
          }
          /* casse: play_media e play/pausa cambiano lo stato finto */
          if (m.domain === "media_player" && ["play_media", "media_play_pause"].includes(m.service) && !m.service_data?.enqueue) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue;
            e.s = m.service === "play_media" ? "playing" : e.s === "playing" ? "paused" : "playing";
            if (m.service === "play_media") { const cid = String(m.service_data.media_content_id), rb = Object.values(MS).flatMap(d => d.children || []).find(c => c.media_content_id === cid);
              e.a = { ...e.a, media_title: rb ? rb.title : cid.split("/").pop(), media_artist: rb ? "Radio Browser" : m.service_data.media_content_type, media_content_id: cid }; }
            setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a } } } }), 120); }
          /* TV e telecomandi (0.7.30): accensione, sorgente, volume e attività cambiano lo stato finto */
          if (["media_player", "remote"].includes(m.domain)) for (const id of [].concat(m.target?.entity_id || [])) { const e = ENT[id]; if (!e) continue; const d = m.service_data || {}, a = { ...e.a };
            if (m.service === "turn_on") { e.s = "on"; if (d.activity) a.current_activity = d.activity; } else if (m.service === "turn_off") { e.s = "off"; if (id.startsWith("remote.")) a.current_activity = "PowerOff"; }
            else if (m.service === "select_source") { a.source = d.source; a.app_name = d.source; e.s = e.s === "off" ? "on" : e.s; }
            else if (m.service === "volume_set") a.volume_level = d.volume_level; else if (m.service === "volume_mute") a.is_volume_muted = d.is_volume_muted;
            else if (["volume_up", "volume_down"].includes(m.service)) a.volume_level = Math.round(Math.min(1, Math.max(0, (a.volume_level || 0) + (m.service === "volume_up" ? .02 : -.02))) * 100) / 100;
            else continue;
            e.a = a; setTimeout(() => window.mockStati?.({ c: { [id]: { "+": { s: e.s, a } } } }), 120); }
          /* speedtest (0.7.36): update_entity porta valori nuovi dopo qualche secondo */
          if (m.domain === "homeassistant" && m.service === "update_entity" && [].concat(m.target?.entity_id || []).some(id => id.startsWith("sensor.speedtest_"))) setTimeout(() => {
            const v = { "sensor.speedtest_download": (80 + Math.random() * 15).toFixed(2), "sensor.speedtest_upload": (17 + Math.random() * 3).toFixed(2), "sensor.speedtest_ping": String(12 + Math.round(Math.random() * 5)) }, c = {};
            for (const [id, s] of Object.entries(v)) { ENT[id].s = s; c[id] = { "+": { s, lc: Date.now() / 1000 } }; } window.mockStati?.({ c }); }, 3000);
          console.log("SVC", JSON.stringify(m)); return { response: {} };
      }
      throw { code: "unknown", message: m.type };
    }
  };
  /* Alexa (0.7.60): qualcuno dice «Alexa…» a un Echo. Come Alexa Media Player: last_called vero solo su quello, timestamp in ms e la frase detta */
  const FRASI_ALEXA = ["che tempo fa domani", "accendi la luce del soggiorno", "metti un timer di dieci minuti", "che ore sono", "aggiungi il latte alla lista della spesa"];
  let giroAlexa = 0;
  window.mockAlexa = (id, frase) => {
    const casse = ["media_player.echo_show_8_cucina", "media_player.echo_show_soggiorno", "media_player.echo_cucina", "media_player.echo_pop_corridoio", "media_player.echo_studio_soggiorno"];
    id = id || casse[giroAlexa++ % casse.length]; frase = frase || FRASI_ALEXA[giroAlexa % FRASI_ALEXA.length];
    const c = {};
    for (const x of Object.keys(ALEXA)) { const e = ENT[x]; if (!e || e.s === "unavailable") continue;
      e.a = { ...e.a, last_called: x === id, ...(x === id ? { last_called_timestamp: Date.now(), last_called_summary: frase } : {}) }; c[x] = { "+": { a: e.a } }; }
    window.mockStati?.({ c }); return id;
  };
  return { conn, auth: { accessToken: "finto", expired: false, refreshAccessToken: async () => {} }, fetch: mockApi };
}
