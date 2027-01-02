/* ✨ Integrazioni consigliate (0.8.14): l'elenco unico delle integrazioni che 'Nduja sa leggere, con dove si prendono e a cosa servono.
   Le pagine e le funzioni lo usano invece di ripetere link e testi: «✨ Cosa puoi aggiungere» (aggiungi.js), le righe «manca» dentro
   le pagine (Meteo senza AstroWeather, Robot senza mappa, Backup senza un posto fuori casa…), l'avviso nella Home e le «Novità» di una
   versione (pages/aggiornamenti.js). 'Nduja non installa mai niente da sola: solo link «my» di Home Assistant e passi chiari.
   Voce: { id, nome, icona, tipo: "ufficiale" | "hacs" | "app" (un'app di Home Assistant, cioè un add-on: link = dove si aggiunge, passi = i passi), personalizzato (HACS, ma non nell'elenco principale: si aggiunge come repository
     personalizzato), yaml (si configura scrivendo in configuration.yaml), dominio (e altriDomini), owner/repo (HACS), guida (link),
     aCosaServe: [testo…], c_e: () => presente anche senza la voce dell'integrazione (per esempio dagli attributi), dalla: versione di
     'Nduja che ha portato la funzione (per le Novità) }.
   Presente = una sua entità nel registro (piattaforma) o una sua voce in Impostazioni → Dispositivi e servizi (config_entries/get,
   solo amministratori). Finché le voci non sono arrivate, «non so» vale come presente: niente righe che compaiono e spariscono.
   Funzioni dentro le pagine: la pagina la registra con funzione(k, {…}) (diventa una voce di AGGIUNGI, con «Non mi interessa»
   che vale per tutta la casa, LAYOUT.aggiungi.via) e nel punto giusto disegna rigaFunzione(k). */
import { S, REG, DEVICES, AGGIUNGI, VERS, VISTE, idsDi, t, esc, isAdmin, ws, render, linkIntegrazione, linkHacs, linkBtn, manca, myHA, LAYOUT } from "./core.js";

const GH = (o, r) => `https://github.com/${o}/${r}`;
const DOC = d => `https://www.home-assistant.io/integrations/${d}/`;

/* ================= l'elenco ================= */
export const INTEG = [
  { id: "teamtracker", nome: "Team Tracker", icona: "⚽", tipo: "hacs", dominio: "teamtracker", owner: "vasqued2", repo: "ha-teamtracker", guida: GH("vasqued2", "ha-teamtracker"),
    aCosaServe: () => [t("⚽ La mia squadra: prossima partita, diretta con i gol, risultati e classifica", "⚽ My team: next match, live score with goals, results and table"), t("🏎️ Formula 1, se non hai F1 Sensor (gare dalla categoria «racing»)", "🏎️ Formula 1, if you don't have F1 Sensor (races from the «racing» category)")],
    c_e: () => idsDi("sensor").some(id => !REG[id] && "team_name" in (S[id]?.attributes || {}) && "kickoff_in" in (S[id]?.attributes || {})) },   // sensori senza registro: dagli attributi
  { id: "calcio_live", nome: "Calcio Live", icona: "⚽", tipo: "hacs", personalizzato: true, dominio: "calcio_live", owner: "Bobsilvio", repo: "calcio-live", guida: GH("Bobsilvio", "calcio-live"),
    aCosaServe: () => [t("⚽ La mia squadra con i dati di Calcio Live (alternativa a Team Tracker)", "⚽ My team with Calcio Live data (an alternative to Team Tracker)")] },
  { id: "f1_sensor", nome: "F1 Sensor", icona: "🏎️", tipo: "hacs", dominio: "f1_sensor", owner: "Nicxe", repo: "f1_sensor", guida: "https://nicxe.github.io/f1_sensor/",
    aCosaServe: () => [t("🏎️ Formula 1: orari del Gran Premio, gara in diretta, classifiche e ultima gara", "🏎️ Formula 1: Grand Prix times, live race, standings and last race")] },
  { id: "alexa_media", nome: "Alexa Media Player", icona: "🗣️", tipo: "hacs", dominio: "alexa_media", owner: "alandtse", repo: "alexa_media_player", guida: GH("alandtse", "alexa_media_player") + "/wiki",
    aCosaServe: () => [t("🗣️ Alexa: i tuoi Echo con volume, annunci e messaggi", "🗣️ Alexa: your Echo devices with volume, announcements and messages"), t("🔊 Il riassunto della casa e gli avvisi letti dagli Echo", "🔊 The home summary and alerts read out by the Echo devices")] },
  { id: "music_assistant", nome: "Music Assistant", icona: "🎶", tipo: "ufficiale", dominio: "music_assistant", guida: DOC("music_assistant"),
    aCosaServe: () => [t("🎵 Musica: cerca e ascolta Spotify, Apple Music, radio e la tua musica, con la coda e «Sposta su…»", "🎵 Music: search and play Spotify, Apple Music, radio and your music, with the queue and «Move to…»")],
    passo: () => t("Serve anche il server di Music Assistant (un'app di Home Assistant, o a parte): la guida spiega come.", "You also need the Music Assistant server (a Home Assistant app, or separate): the guide explains how.") },
  { id: "radio_browser", nome: "Radio Browser", icona: "📻", tipo: "ufficiale", dominio: "radio_browser", guida: DOC("radio_browser"), dalla: "0.8.26",
    c_e: () => !!VISTE.radioBrowser?.(),   // non ha entità: lo vedo dai media di Home Assistant (radio.js)
    aCosaServe: () => [t("📻 Musica · Radio: cerca tra migliaia di radio e falle suonare sulle casse Google, Chromecast, Sonos…, anche come sveglia", "📻 Music · Radio: search thousands of stations and play them on Google, Chromecast, Sonos… speakers, also as an alarm")] },
  { id: "feedreader", nome: "Feedreader", icona: "📰", tipo: "ufficiale", dominio: "feedreader", guida: DOC("feedreader"), dalla: "0.8.26",
    aCosaServe: () => [t("📰 Home · le ultime notizie che scorrono nel saluto, accanto all'orologio (dall'indirizzo RSS di un giornale)", "📰 Home · the latest news scrolling in the greeting, next to the clock (from a newspaper's RSS address)")],
    passo: () => t("Ti chiede l'indirizzo RSS: per esempio quello dell'ANSA, https://www.ansa.it/sito/ansait_rss.xml (ne puoi aggiungere più di uno).", "It asks for the RSS address: for example a newspaper's feed such as https://www.ansa.it/sito/ansait_rss.xml (you can add more than one).") },
  { id: "mobile_app", nome: "Home Assistant Companion", icona: "📱", tipo: "ufficiale", dominio: "mobile_app", guida: "https://companion.home-assistant.io/", dalla: "0.8.27",
    link: () => "https://companion.home-assistant.io/",
    passi: () => [t("Installa sul telefono l'app «Home Assistant» (App Store o Google Play) e accedi con il tuo utente: il telefono compare da solo in Home Assistant.", "Install the «Home Assistant» app on the phone (App Store or Google Play) and sign in with your user: the phone shows up in Home Assistant by itself."),
      t("Nell'app consenti la posizione «sempre» (Impostazioni dell'app → Companion app → Posizione).", "In the app allow location «always» (App settings → Companion app → Location)."),
      t("In Home Assistant → Impostazioni → Persone collega il telefono alla persona.", "In Home Assistant → Settings → People link the phone to the person.")],
    aCosaServe: () => [t("👥 Persone: dove sono, distanza da casa, batteria del telefono, la giornata", "👥 People: where they are, distance from home, phone battery, the day"), t("👔 Ore di lavoro: entrate e uscite contate da sole dalla zona di lavoro", "👔 Working hours: entries and exits counted automatically from the work zone")] },
  { id: "telegram_bot", nome: "Telegram bot", icona: "✈️", tipo: "ufficiale", dominio: "telegram_bot", guida: DOC("telegram_bot"),
    passi: () => [t("Su Telegram scrivi a @BotFather, manda /newbot e segui i passi: ti dà il token del bot.", "On Telegram write to @BotFather, send /newbot and follow the steps: it gives you the bot's token."),
      t("In Home Assistant aggiungi l'integrazione «Telegram bot» e incolla il token.", "In Home Assistant add the «Telegram bot» integration and paste the token."),
      t("Ogni persona scrive una volta al bot; poi, dalla scheda dell'integrazione, aggiungi il suo ID della chat («Aggiungi ID chat consentito»). Ogni chat diventa un'entità notify.", "Each person writes to the bot once; then, from the integration's page, add their chat ID («Add allowed chat ID»). Each chat becomes a notify entity.")],
    aCosaServe: () => [t("🪟 Aria: gli avvisi del ricambio d'aria anche su Telegram", "🪟 Air: airing alerts on Telegram too")] },
  { id: "nduja_casa", nome: "Nduja Casa", icona: "🌶️", tipo: "iphone", dominio: "nduja_casa",
    c_e: () => !!window.NDUJA_APP || (VISTE.appTelefoni?.() || []).length > 0,   // un telefono registrato, o la plancia aperta dall'app (appnotifiche.js)
    passi: () => [t("Installa sull'iPhone l'app «Nduja Casa»: per ora è in prova su TestFlight, su invito; poi arriverà sull'App Store.", "Install the «Nduja Casa» app on the iPhone: for now it's in testing on TestFlight, by invitation; it will then come to the App Store."),
      t("Apri l'app, accedi con il tuo utente di Home Assistant e consenti le notifiche quando te lo chiede: il telefono si registra da solo.", "Open the app, sign in with your Home Assistant user and allow notifications when asked: the phone registers by itself."),
      t("Nella pagina 🔔 Notifiche premi «Manda una prova»; poi in Home → Avvisi → 📱 scegli i telefoni 🌶️.", "On the 🔔 Notifications page press «Send a test»; then in Home → Alerts → 📱 pick the 🌶️ phones.")],
    aCosaServe: () => [t("🔔 Gli avvisi della casa sull'iPhone anche ad app chiusa, con il tocco che apre la pagina giusta", "🔔 Home alerts on the iPhone even with the app closed, with a tap opening the right page"),
      t("📱 Un'entità notify per ogni telefono, da usare anche nelle tue automazioni", "📱 A notify entity for each phone, to use in your own automations too"),
      t("🖼️ Con l'app 0.15.0: foto della telecamera e pulsanti nelle notifiche («Apri cancello» dal citofono, «Chiudi» il garage)", "🖼️ With app 0.15.0: camera photo and buttons in notifications («Open gate» from the intercom, «Close» the garage)")] },
  { id: "feedparser", nome: "Feedparser", icona: "📰", tipo: "hacs", yaml: true, dominio: "feedparser", owner: "custom-components", repo: "feedparser", guida: GH("custom-components", "feedparser"), dalla: "0.8.26",
    c_e: () => idsDi("sensor").some(id => Array.isArray(S[id]?.attributes?.entries) && S[id].attributes.entries.some(e => e && e.title)),
    aCosaServe: () => [t("📰 Home · le notizie nel saluto da un sensore con i titoli (alternativa a Feedreader)", "📰 Home · news in the greeting from a sensor with the headlines (an alternative to Feedreader)")] },
  { id: "jellyfin", nome: "Jellyfin", icona: "🎞️", tipo: "ufficiale", dominio: "jellyfin", guida: DOC("jellyfin"),
    aCosaServe: () => [t("🎬 Film e TV: i tuoi film e le tue serie con le locandine, la TV in diretta e «Guarda su» per farli partire sulla TV", "🎬 Movies & TV: your movies and series with posters, live TV and «Watch on» to start them on the TV"),
      t("🎵 Musica: la tua libreria Jellyfin in «Sfoglia», da ascoltare qui o sulle casse", "🎵 Music: your Jellyfin library in «Browse», to play here or on speakers")] },
  { id: "androidtv", nome: "Android Debug Bridge", icona: "🔗", tipo: "ufficiale", dominio: "androidtv", guida: DOC("androidtv"), dalla: "0.8.51",
    aCosaServe: () => [t("📺 Media: legge le app installate su Android TV e Google TV e le apre davvero, anche quelle che il telecomando non apre", "📺 Media: reads the apps installed on Android TV and Google TV and really opens them, even those the remote can't open")],
    passi: () => [t("Sulla TV: Impostazioni → Sistema → Informazioni, premi OK sette volte su «Build» per avere le Opzioni sviluppatore; poi in Opzioni sviluppatore accendi «Debug USB» (o «Debug di rete»).", "On the TV: Settings → System → About, press OK seven times on «Build» to get Developer options; then in Developer options turn on «USB debugging» (or «Network debugging»)."),
      t("In Home Assistant: Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione → «Android Debug Bridge» e scrivi l'indirizzo IP della TV.", "In Home Assistant: Settings → Devices & services → ＋ Add integration → «Android Debug Bridge» and type the TV's IP address."),
      t("Sulla TV compare «Consentire il debug?»: scegli «Consenti sempre da questo computer».", "The TV asks «Allow debugging?»: choose «Always allow from this computer».")] },
  { id: "qbittorrent", nome: "qBittorrent", icona: "⬇️", tipo: "ufficiale", dominio: "qbittorrent", guida: DOC("qbittorrent"), dalla: "0.8.16",
    aCosaServe: () => [t("⬇️ Film e TV · Download: velocità, torrent attivi, in pausa e con errori, «velocità ridotta»", "⬇️ Movies & TV · Downloads: speed, active, paused and errored torrents, «reduced speed»")] },
  { id: "spotify", nome: "Spotify", icona: "🎧", tipo: "ufficiale", dominio: "spotify", guida: DOC("spotify"),
    aCosaServe: () => [t("🎵 Musica: Spotify Connect tra i lettori, con copertina e comandi (serve Spotify Premium)", "🎵 Music: Spotify Connect among the players, with cover and controls (needs Spotify Premium)")] },
  { id: "astroweather", nome: "AstroWeather", icona: "🔭", tipo: "hacs", dominio: "astroweather", owner: "mawinkler", repo: "astroweather", guida: GH("mawinkler", "astroweather"), dalla: "0.8.3",
    aCosaServe: () => [t("🔭 Meteo · Cielo stellato: nuvole, seeing, trasparenza, Luna e le ore migliori per guardare il cielo stanotte", "🔭 Weather · Starry sky: clouds, seeing, transparency, Moon and the best hours to look at the sky tonight")] },
  { id: "meteoalarm", nome: "MeteoAlarm", icona: "⚠️", tipo: "ufficiale", dominio: "meteoalarm", guida: DOC("meteoalarm"),
    aCosaServe: () => [t("⚠️ Meteo · Allerte: gialle, arancioni e rosse della tua zona, anche negli Avvisi e nel riassunto", "⚠️ Weather · Warnings: yellow, orange and red ones for your area, also in Alerts and the summary")] },
  { id: "dpc", nome: t("DPC Allerte", "DPC Alert"), cerca: "Dpc", icona: "🇮🇹", tipo: "hacs", dominio: "dpc", owner: "caiosweet", repo: "Home-Assistant-custom-components-DPC-Alert", guida: GH("caiosweet", "Home-Assistant-custom-components-DPC-Alert"),
    aCosaServe: () => [t("⚠️ Meteo · Allerte della Protezione Civile per il tuo comune (solo in Italia)", "⚠️ Weather · Italian Civil Protection warnings for your town (Italy only)")] },
  { id: "met", nome: "Meteorologisk institutt (Met.no)", icona: "🌦️", tipo: "ufficiale", dominio: "met", guida: DOC("met"),
    aCosaServe: () => [t("🌦️ Meteo: previsioni ora per ora e per i prossimi giorni, gratis", "🌦️ Weather: hourly and daily forecasts, free")] },
  { id: "waste_collection_schedule", nome: "Waste Collection Schedule", icona: "♻️", tipo: "hacs", dominio: "waste_collection_schedule", owner: "mampfes", repo: "hacs_waste_collection_schedule", guida: GH("mampfes", "hacs_waste_collection_schedule"),
    aCosaServe: () => [t("♻️ Raccolta differenziata: le date del tuo comune arrivano da sole (se il comune è nell'elenco)", "♻️ Waste collection: your town's dates arrive by themselves (if your town is supported)")] },
  { id: "fuel_prices_italy", nome: "Fuel Prices Italy", icona: "⛽", tipo: "hacs", dominio: "fuel_prices_italy", owner: "nuggetz", repo: "ha-fuel-prices-ita", guida: GH("nuggetz", "ha-fuel-prices-ita"), dalla: "0.8.13",
    aCosaServe: () => [t("⛽ Carburante: il prezzo più basso vicino a casa, la tendenza, i 5 più economici e l'avviso sotto soglia (solo in Italia)", "⛽ Fuel: the lowest price near home, the trend, the 5 cheapest and the below-threshold alert (Italy only)")] },
  { id: "roborock", nome: "Roborock", icona: "🤖", tipo: "ufficiale", dominio: "roborock", guida: DOC("roborock"),
    aCosaServe: () => [t("🤖 Robot Roborock con la mappa, le stanze e i ricambi", "🤖 Roborock vacuums with the map, rooms and parts")] },
  { id: "dreame_vacuum", nome: "Dreame Vacuum", icona: "🤖", tipo: "hacs", dominio: "dreame_vacuum", owner: "Tasshack", repo: "dreame-vacuum", guida: GH("Tasshack", "dreame-vacuum"),
    aCosaServe: () => [t("🤖 Robot Dreame (anche quelli col marchio Xiaomi) con la mappa e le stanze", "🤖 Dreame vacuums (Xiaomi-branded ones too) with the map and rooms")] },
  { id: "xiaomi_cloud_map_extractor", nome: "Xiaomi Cloud Map Extractor", icona: "🗺️", tipo: "hacs", yaml: true, dominio: "xiaomi_cloud_map_extractor", owner: "PiotrMachowski", repo: "Home-Assistant-custom-components-Xiaomi-Cloud-Map-Extractor", guida: GH("PiotrMachowski", "Home-Assistant-custom-components-Xiaomi-Cloud-Map-Extractor"),
    aCosaServe: () => [t("🗺️ Robot · mappa dei robot Xiaomi, Roidmi e Viomi", "🗺️ Vacuum · map for Xiaomi, Roidmi and Viomi vacuums")] },
  { id: "mold_indicator", nome: "Mold Indicator", icona: "🍄", tipo: "ufficiale", dominio: "mold_indicator", guida: DOC("mold_indicator"),
    aCosaServe: () => [t("🍄 Aria · rischio muffa da un sensore di Home Assistant (facoltativo: senza, la plancia lo stima da sola)", "🍄 Air · mould risk from a Home Assistant sensor (optional: without it the dashboard estimates it by itself)")] },
  { id: "xiaomi_ble", nome: "Xiaomi BLE", icona: "🌱", tipo: "ufficiale", dominio: "xiaomi_ble", guida: DOC("xiaomi_ble"),
    aCosaServe: () => [t("🪴 Piante: umidità del terreno, luce e concime dai sensori Mi Flora / Flower Care (via Bluetooth)", "🪴 Plants: soil moisture, light and fertiliser from Mi Flora / Flower Care sensors (via Bluetooth)")] },
  { id: "plant_monitor", nome: "Plant Monitor", icona: "🪴", tipo: "hacs", personalizzato: true, dominio: "plant", owner: "Olen", repo: "homeassistant-plant", guida: GH("Olen", "homeassistant-plant"),
    aCosaServe: () => [t("🪴 Piante: le soglie giuste per ogni pianta (umidità, luce, temperatura)", "🪴 Plants: the right thresholds for each plant (moisture, light, temperature)")] },
  { id: "speedtestdotnet", nome: "Speedtest.net", icona: "📶", tipo: "ufficiale", dominio: "speedtestdotnet", guida: DOC("speedtestdotnet"),
    aCosaServe: () => [t("🌐 Rete: la velocità della linea in download e upload e il ping", "🌐 Network: line speed in download and upload and ping")] },
  { id: "mealie", nome: "Mealie", icona: "🍳", tipo: "ufficiale", dominio: "mealie", guida: DOC("mealie"), dalla: "0.8.21",
    aCosaServe: () => [t("🍳 Cucina: il menu di oggi e della settimana, il ricettario con le foto, una ricetta a caso e gli ingredienti nella spesa", "🍳 Kitchen: today's and this week's menu, the recipe book with photos, a random recipe and the ingredients to the shopping list"),
      t("🛒 Liste: le liste della spesa di Mealie", "🛒 Lists: Mealie's shopping lists")],
    passo: () => t("Mealie lo installi tu (anche come app di Home Assistant): nell'integrazione servono il suo indirizzo e un token creato in Mealie (profilo → API Tokens).", "You host Mealie yourself (also as a Home Assistant app): the integration needs its address and a token created in Mealie (profile → API Tokens).") },
  { id: "local_todo", nome: "Local To-do", icona: "📋", tipo: "ufficiale", dominio: "local_todo", guida: DOC("local_todo"),
    aCosaServe: () => [t("🛒 Liste: le cose da fare di casa", "🛒 Lists: the home's to-dos"), t("⏰ Scadenze: la lista delle scadenze (la plancia la crea per te)", "⏰ Deadlines: the deadlines list (the dashboard creates it for you)")] },
  { id: "shopping_list", nome: t("Lista della spesa", "Shopping list"), icona: "🛒", tipo: "ufficiale", dominio: "shopping_list", guida: DOC("shopping_list"),
    aCosaServe: () => [t("🛒 Liste: la lista della spesa, anche dall'assistente vocale", "🛒 Lists: the shopping list, from the voice assistant too")] },
  { id: "local_calendar", nome: t("Calendario locale", "Local Calendar"), icona: "📅", tipo: "ufficiale", dominio: "local_calendar", guida: DOC("local_calendar"),
    aCosaServe: () => [t("📅 Calendario: gli impegni di casa e «＋ Evento»", "📅 Calendar: the home's events and «＋ Event»"), t("♻️ Raccolta: il calendario dei ritiri creato dalla plancia", "♻️ Collection: the pickup calendar created by the dashboard")] },
  { id: "google", nome: "Google Calendar", icona: "📆", tipo: "ufficiale", dominio: "google", guida: DOC("google"),
    aCosaServe: () => [t("📅 Calendario: i tuoi calendari Google, anche per scriverci", "📅 Calendar: your Google calendars, also to write to them")] },
  { id: "netatmo", nome: "Netatmo", icona: "🌡️", tipo: "ufficiale", dominio: "netatmo", guida: DOC("netatmo"), dalla: "0.8.10",
    aCosaServe: () => [t("📅 Cronotermostato: i programmi dei termostati Netatmo e BTicino Smarther, da cambiare dalla plancia", "📅 Thermostat schedules: the programmes of Netatmo and BTicino Smarther thermostats, changeable from the dashboard")] },
  { id: "fully_kiosk", nome: "Fully Kiosk Browser", icona: "📱", tipo: "ufficiale", dominio: "fully_kiosk", guida: DOC("fully_kiosk"),
    aCosaServe: () => [t("📱 Tablet a muro: la plancia sa in che stanza è il tablet (sensori del salvaschermo) e puoi accenderne lo schermo da un'automazione", "📱 Wall tablet: the dashboard knows which room the tablet is in (screensaver sensors) and you can turn its screen on from an automation")] },
  { id: "google_generative_ai_conversation", nome: "Google Gemini", icona: "✨", tipo: "ufficiale", dominio: "google_generative_ai_conversation", guida: DOC("google_generative_ai_conversation"),
    aCosaServe: () => [t("✨ Riassunto della casa e «Cosa vede?» delle telecamere (ha un piano gratuito)", "✨ Home summary and the cameras' «What does it see?» (it has a free tier)")] },
  { id: "openai_conversation", nome: "OpenAI", icona: "✨", tipo: "ufficiale", dominio: "openai_conversation", guida: DOC("openai_conversation"),
    aCosaServe: () => [t("✨ Riassunto della casa e «Cosa vede?» delle telecamere (a pagamento)", "✨ Home summary and the cameras' «What does it see?» (paid)")] },
  { id: "anthropic", nome: "Anthropic (Claude)", icona: "✨", tipo: "ufficiale", dominio: "anthropic", guida: DOC("anthropic"),
    aCosaServe: () => [t("✨ Riassunto della casa e «Cosa vede?» delle telecamere (a pagamento)", "✨ Home summary and the cameras' «What does it see?» (paid)")] },
  { id: "ollama", nome: "Ollama", icona: "✨", tipo: "ufficiale", dominio: "ollama", guida: DOC("ollama"),
    aCosaServe: () => [t("✨ Riassunto della casa con un'IA sul tuo computer, senza abbonamenti", "✨ Home summary with an AI on your own computer, no subscription")] },
  { id: "google_drive", nome: "Google Drive", icona: "🛟", tipo: "ufficiale", dominio: "google_drive", guida: DOC("google_drive"), dalla: "0.8.9",
    aCosaServe: () => [t("🛟 Backup: una copia dei backup di Home Assistant fuori casa, che si salva anche se si rompe il disco", "🛟 Backup: a copy of Home Assistant's backups off-site, safe even if the disk breaks")] },
  { id: "ezviz_hp7", nome: "EZVIZ HP7", icona: "🔔", tipo: "hacs", personalizzato: true, dominio: "ezviz_hp7", owner: "Bobsilvio", repo: "ezviz_hp7", guida: GH("Bobsilvio", "ezviz_hp7"), dalla: "0.8.22",
    aCosaServe: () => [t("🔔 Citofono: diretta e ultima istantanea, apri cancello e cancelletto, squilli e aperture di oggi (tessera, volto, codice…), impostazioni del videocitofono EZVIZ HP7 / HPD7", "🔔 Intercom: live view and last snapshot, open gate and wicket, today's rings and openings (card, face, code…), settings of the EZVIZ HP7 / HPD7 video intercom")] },
  { id: "ring", nome: "Ring", icona: "🔔", tipo: "ufficiale", dominio: "ring", guida: DOC("ring"),
    aCosaServe: () => [t("🔔 Citofono: il videocampanello Ring con diretta, squilli e movimenti di oggi, e il video che si apre quando suonano", "🔔 Intercom: the Ring video doorbell with live view, today's rings and motion, and the video that opens when someone rings")] },
  { id: "doorbird", nome: "DoorBird", icona: "🔔", tipo: "ufficiale", dominio: "doorbird", guida: DOC("doorbird"),
    aCosaServe: () => [t("🔔 Citofono: il videocitofono DoorBird con diretta, apertura (relè) e squilli", "🔔 Intercom: the DoorBird video intercom with live view, opening (relay) and rings")] },
  /* 🐝 Rete Zigbee (0.8.24) e 📬 resoconto del mese per mail, ⚡ Energy Report (0.8.25): «come averla» (0.8.25) */
  { id: "fritz", nome: "FRITZ!Box Tools", icona: "📶", tipo: "ufficiale", dominio: "fritz", guida: DOC("fritz"), dalla: "0.8.29",
    aCosaServe: () => [t("🕸️ Rete · mappa del Wi-Fi: chi è collegato al FRITZ!Box e a quale ripetitore, via cavo o senza fili", "🕸️ Network · Wi-Fi map: who's connected to the FRITZ!Box and to which repeater, wired or wireless"), t("🌐 Internet: stato della linea e velocità in tempo reale", "🌐 Internet: line status and live speed")],
    passo: () => t("Nella configurazione dell'integrazione accendi «Tieni traccia dei dispositivi» (di solito è già acceso).", "In the integration options turn on device tracking (it's usually on already).") },
  { id: "unifi", nome: "UniFi Network", icona: "📶", tipo: "ufficiale", dominio: "unifi", guida: DOC("unifi"), dalla: "0.8.29",
    aCosaServe: () => [t("🕸️ Rete · mappa del Wi-Fi: a quale access point è collegato ogni dispositivo e su che banda (2,4 / 5 / 6 GHz)", "🕸️ Network · Wi-Fi map: which access point each device is on and which band (2.4 / 5 / 6 GHz)")] },
  { id: "tplink_omada", nome: "TP-Link Omada", icona: "📶", tipo: "ufficiale", dominio: "tplink_omada", guida: DOC("tplink_omada"), dalla: "0.8.29",
    aCosaServe: () => [t("🕸️ Rete · mappa del Wi-Fi: i dispositivi collegati alla rete Omada", "🕸️ Network · Wi-Fi map: the devices on the Omada network")] },
  { id: "zha", nome: "ZHA (Zigbee Home Automation)", cerca: "Zigbee Home Automation", icona: "🐝", tipo: "ufficiale", dominio: "zha", guida: DOC("zha"),
    aCosaServe: () => [t("🐝 Rete · Zigbee: i dispositivi Zigbee con il segnale, chi non risponde e le batterie", "🐝 Network · Zigbee: your Zigbee devices with their signal, who isn't responding and the batteries")],
    passo: () => t("Serve una chiavetta Zigbee (il coordinatore: Home Assistant Connect ZBT, Sonoff, ConBee…) collegata al computer di Home Assistant: di solito ZHA la trova da solo.", "You need a Zigbee stick (the coordinator: Home Assistant Connect ZBT, Sonoff, ConBee…) plugged into the Home Assistant computer: ZHA usually finds it by itself.") },
  { id: "zigbee2mqtt", nome: "Zigbee2MQTT", icona: "🐝", tipo: "app", dominio: "zigbee2mqtt", guida: "https://www.zigbee2mqtt.io/guide/installation/03_ha_addon.html",
    link: () => myHA("supervisor_add_addon_repository", { repository_url: "https://github.com/zigbee2mqtt/hassio-zigbee2mqtt" }),
    c_e: () => Object.values(DEVICES).some(d => /zigbee2mqtt/i.test(d.maker || "")),
    aCosaServe: () => [t("🐝 Rete · Zigbee: i dispositivi Zigbee con il segnale, chi non risponde e le batterie (in alternativa a ZHA)", "🐝 Network · Zigbee: your Zigbee devices with their signal, who isn't responding and the batteries (an alternative to ZHA)")],
    passi: () => [t("Collega una chiavetta Zigbee (il coordinatore: Sonoff, SLZB, ConBee…) al computer di Home Assistant.", "Plug a Zigbee stick (the coordinator: Sonoff, SLZB, ConBee…) into the Home Assistant computer."),
      t("Tocca il pulsante qui sotto: aggiunge l'archivio delle app di Zigbee2MQTT (Impostazioni → App, prima «Componenti aggiuntivi»).", "Tap the button below: it adds Zigbee2MQTT's app repository (Settings → Apps, formerly «Add-ons»)."),
      t("Installa l'app «Mosquitto broker» e poi l'app «Zigbee2MQTT»; avviale tutte e due.", "Install the «Mosquitto broker» app and then the «Zigbee2MQTT» app; start them both."),
      t("Impostazioni → Dispositivi e servizi: aggiungi l'integrazione MQTT, che Home Assistant di solito propone da solo.", "Settings → Devices & services: add the MQTT integration, which Home Assistant usually suggests by itself."),
      t("Apri Zigbee2MQTT, scegli la chiavetta e accoppia i dispositivi: compaiono da soli nella pagina Rete.", "Open Zigbee2MQTT, pick the stick and pair your devices: they show up by themselves on the Network page.")] },
  { id: "smtp", nome: t("SMTP (mail)", "SMTP (email)"), icona: "✉️", tipo: "ufficiale", yaml: true, dominio: "smtp", guida: DOC("smtp"),
    c_e: () => !!VISTE.smtpC_e?.(),
    aCosaServe: () => [t("📬 Energia · il resoconto del mese per mail, con una tabellina", "📬 Energy · the monthly report by email, with a small table")],
    passi: () => [t("Si configura scrivendo nel file configuration.yaml (con l'app File editor o Studio Code Server): «notify:» con «platform: smtp», il server della posta, la porta, il mittente, la password per le app e il destinatario. La guida ha un esempio da copiare (Gmail compreso).", "It's set up by writing in the configuration.yaml file (with the File editor or Studio Code Server app): «notify:» with «platform: smtp», the mail server, port, sender, app password and recipient. The guide has an example to copy (Gmail included)."),
      t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia).", "Restart Home Assistant (Settings → System → ⏻ Restart)."),
      t("Torna qui: la mail compare tra i destinatari con ✉️.", "Come back here: the email shows up among the recipients with ✉️.")] },
  { id: "energy_report", nome: "Energy Report", icona: "📊", tipo: "hacs", personalizzato: true, dominio: "energy_report", owner: "issu-lab", repo: "energy-report", guida: GH("issu-lab", "energy-report"),
    aCosaServe: () => [t("⚡ Energia: facoltativa. Se ce l'hai, 'Nduja mostra il suo costo del mese e la previsione accanto alla propria stima", "⚡ Energy: optional. If you have it, 'Nduja shows its monthly cost and forecast next to its own estimate")] },
  { id: "manual", nome: t("Allarme manuale", "Manual alarm"), icona: "🛡️", tipo: "ufficiale", yaml: true, dominio: "manual", guida: DOC("manual"), dalla: "0.8.31",
    aCosaServe: () => [t("🛡️ Sicurezza: un allarme da inserire e disinserire, anche senza centralina", "🛡️ Security: an alarm to arm and disarm, even without a control panel"), t("🚨 Foto del movimento solo con l'allarme inserito fuori casa", "🚨 Motion photos only while the alarm is armed away")],
    passi: () => [t("Si configura scrivendo nel file configuration.yaml (con l'app File editor o Studio Code Server): «alarm_control_panel:» con «- platform: manual», un nome e, se vuoi, un codice. La guida ha un esempio da copiare.", "It's set up by writing in configuration.yaml (with the File editor or Studio Code Server app): «alarm_control_panel:» with «- platform: manual», a name and, if you like, a code. The guide has an example to copy."),
      t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia): l'allarme compare nella pagina Sicurezza.", "Restart Home Assistant (Settings → System → ⏻ Restart): the alarm shows up on the Security page.")] },
  { id: "mail_and_packages", nome: "Mail and Packages", icona: "📦", tipo: "hacs", dominio: "mail_and_packages", owner: "moralmunky", repo: "Home-Assistant-Mail-And-Packages",
    guida: GH("moralmunky", "Home-Assistant-Mail-And-Packages") + "/wiki", dalla: "0.8.32",
    aCosaServe: () => [t("📦 Home · Avvisi: i pacchi in arrivo oggi, da Amazon e dai corrieri (legge le loro email)", "📦 Home · Alerts: parcels arriving today, from Amazon and the couriers (it reads their emails)")] },
  { id: "alarmo", nome: "Alarmo", icona: "🛡️", tipo: "hacs", dominio: "alarmo", owner: "nielsfaber", repo: "alarmo", guida: GH("nielsfaber", "alarmo"), dalla: "0.8.31",
    aCosaServe: () => [t("🛡️ Sicurezza: un allarme completo con i tuoi sensori, si configura dalle impostazioni di Home Assistant", "🛡️ Security: a full alarm with your sensors, set up from Home Assistant's settings"), t("🚨 Foto del movimento solo con l'allarme inserito fuori casa", "🚨 Motion photos only while the alarm is armed away")] },
  { id: "bambu_lab", nome: "Bambu Lab", icona: "🖨️", tipo: "hacs", dominio: "bambu_lab", owner: "greghesp", repo: "ha-bambulab", guida: "https://docs.page/greghesp/ha-bambulab", dalla: "0.8.33",
    aCosaServe: () => [t("🖨️ Stampante 3D: avanzamento, ora di fine, temperature, telecamera, bobine dell'AMS, Pausa e Stop", "🖨️ 3D printer: progress, end time, temperatures, camera, AMS spools, Pause and Stop"),
      t("🔔 «Stampa finita» negli Avvisi e, se vuoi, sul telefono", "🔔 «Print finished» in the Alerts and, if you like, on the phone")],
    passo: () => t("Ti chiede come collegarti: con l'account Bambu Lab, o solo in rete di casa (modalità LAN) con il numero di serie e il codice di accesso della stampante.", "It asks how to connect: with your Bambu Lab account, or only on the home network (LAN mode) with the printer's serial number and access code.") },
  { id: "twinkly", nome: "Twinkly", icona: "🎄", tipo: "ufficiale", dominio: "twinkly", guida: DOC("twinkly"),
    aCosaServe: () => [t("🎄 Natale: l'albero disegnato che si accende come quello vero, con colori, effetti e playlist", "🎄 Christmas: the drawn tree that lights up like the real one, with colours, effects and playlists")] },
];
/** IA che 'Nduja sa usare (riassunto, «Cosa vede?», chat) */
export const IA = ["google_generative_ai_conversation", "openai_conversation", "anthropic", "ollama"];
/** IA che guardano le immagini («Cosa vede?» delle telecamere) */
export const IA_IMMAGINI = IA;
export const integ = id => INTEG.find(x => x.id === id);

/* ================= c'è? ================= */
let PI = null, PIg = -1;
/** piattaforme delle entità nel registro */
const piattaforme = () => { if (PIg !== VERS.gen) { PIg = VERS.gen; PI = new Set(Object.values(REG).map(r => r.platform).filter(Boolean)); } return PI; };
/* voci in Impostazioni → Dispositivi e servizi (solo amministratori): rilette quando cambia il registro, al massimo ogni 20 s */
const VC = { v: null, g: -1, t: 0, carica: false };
function vociCfg() {
  if (!isAdmin()) return null;
  if (!VC.carica && (VC.g !== VERS.gen || Date.now() - VC.t > 10 * 60e3) && Date.now() - VC.t > 20e3) {
    VC.carica = true; VC.g = VERS.gen; VC.t = Date.now();
    ws({ type: "config_entries/get" }).then(L => { VC.v = new Set((Array.isArray(L) ? L : []).filter(e => e.source !== "ignore").map(e => e.domain)); })
      .catch(() => { VC.v = VC.v || new Set(); }).finally(() => { VC.carica = false; VERS.gen++; VERS.ver++; VC.g = VERS.gen; render(); });   // cambia quello che manca: ricalcolo anche le voci di aggiungi.js
  }
  return VC.v;
}
/** l'integrazione c'è? true / false; null = non lo so ancora (le voci stanno arrivando) */
export function presente(id) {
  const I = integ(id); if (!I) return false;
  try { if (I.c_e?.()) return true; } catch {}
  const D = [I.dominio, ...(I.altriDomini || [])], P = piattaforme();
  if (D.some(d => P.has(d))) return true;
  const V = vociCfg(); if (!V) return isAdmin() ? null : false;
  return D.some(d => V.has(d));
}
/** almeno una di queste c'è? (null se non lo so ancora) */
export function unaPresente(ids) {
  let dubbio = false;
  for (const id of ids) { const p = presente(id); if (p) return true; if (p == null) dubbio = true; }
  return dubbio ? null : false;
}
/** manca davvero (né presente né «non so») */
export const mancaInteg = ids => unaPresente(Array.isArray(ids) ? ids : [ids]) === false;

/* ================= testi e pulsanti ================= */
/** il tipo scritto chiaro */
export const tipoTesto = I => I.tipo === "iphone" ? t("app per iPhone (TestFlight su invito, poi App Store)", "iPhone app (TestFlight by invitation, then App Store)")
  : I.tipo === "app" ? t("app di Home Assistant (add-on), con la chiavetta", "Home Assistant app (add-on), with the stick")
  : I.tipo === "ufficiale" && I.yaml ? t("ufficiale di Home Assistant, in configuration.yaml", "official Home Assistant integration, in configuration.yaml")
  : I.tipo === "ufficiale" ? t("ufficiale di Home Assistant", "official Home Assistant integration")
  : I.personalizzato ? t("da HACS, come repository personalizzato", "from HACS, as a custom repository") : t("da HACS, il Marketplace", "from HACS, the Marketplace");
/** etichetta piccola: 🏠 Ufficiale / 📦 HACS */
export const tipoChip = I => `<span class="in1t ${I.tipo === "ufficiale" ? "uf" : "hc"}">${I.tipo === "ufficiale" ? "🏠 " + t("Ufficiale", "Official") : I.tipo === "app" ? "🧩 " + t("App", "App") : I.tipo === "iphone" ? "📱 iPhone" : "📦 HACS"}</span>`;
/** il link per averla: la pagina dell'integrazione in HACS / Marketplace, o «Aggiungi integrazione» per le ufficiali */
export const linkDi = I => I.link ? I.link() : I.tipo === "ufficiale" && I.yaml ? I.guida : I.tipo === "ufficiale" ? linkIntegrazione(I.dominio) : linkHacs(I.owner, I.repo);
/** il pulsante per averla. conNome: con il nome (quando ce n'è più d'uno) */
export function pulsante(id, cls = "", conNome = false) {
  const I = integ(id); if (!I || (I.tipo === "iphone" && !I.link)) return "";   // app per iPhone: ancora senza un link pubblico, bastano i passi
  const tx = I.tipo === "app" ? (conNome ? t("Aggiungi l'app ", "Add the app ") + esc(I.nome) : t("Aggiungi l'app", "Add the app"))
    : I.tipo === "ufficiale" && I.yaml ? (conNome ? t("Guida di ", "Guide for ") + esc(I.nome) : t("Apri la guida", "Open the guide"))
    : I.tipo === "ufficiale" ? (conNome ? t("Aggiungi ", "Add ") + esc(I.nome) : t("Aggiungi l'integrazione", "Add the integration"))
    : (conNome ? t("Installa ", "Install ") + esc(I.nome) + t(" da HACS", " from HACS") : t("Installa da HACS", "Install from HACS"));
  return linkBtn(tx, linkDi(I), cls);
}
/** i pulsanti per un elenco di integrazioni (alternative): il primo in evidenza */
export const pulsanti = (ids, pri = true) => ids.map((id, i) => pulsante(id, pri && i === 0 ? "pri" : "", ids.length > 1)).join("");
/** una riga sotto i pulsanti, quando c'è HACS di mezzo: da Home Assistant 2026.11 si chiama Marketplace */
export const notaHacs = () => t("📦 HACS è il negozio delle integrazioni non ufficiali. Dalla Home Assistant 2026.11 è già dentro Home Assistant e si chiama Marketplace (Impostazioni → Marketplace): il pulsante apre quello che hai.",
  "📦 HACS is the store for unofficial integrations. From Home Assistant 2026.11 it's built in and called Marketplace (Settings → Marketplace): the button opens whichever you have.");
/** i passi per averla, in parole semplici */
export function passiDi(I) {
  const N = "«" + I.nome + "»", C = "«" + (I.cerca || I.nome) + "»", aggiungi = t(`Impostazioni → Dispositivi e servizi → ＋ Aggiungi integrazione → ${C}: segui i passi.`, `Settings → Devices & services → ＋ Add integration → ${C}: follow the steps.`);
  if (I.passi) return I.passi();
  const P = I.tipo === "ufficiale"
    ? [t(`Tocca il pulsante qui sotto: si apre il tuo Home Assistant già su ${N}. Segui i passi.`, `Tap the button below: your Home Assistant opens straight on ${N}. Follow the steps.`),
      t(`Oppure a mano: ${aggiungi}`, `Or by hand: ${aggiungi}`)]
    : [I.personalizzato
        ? t(`Tocca il pulsante qui sotto: ${N} non è nell'elenco principale di HACS (il Marketplace dalla 2026.11), che ti chiede di aggiungerlo come repository personalizzato. Conferma e premi «Scarica».`, `Tap the button below: ${N} isn't in HACS's main list (the Marketplace from 2026.11), which asks you to add it as a custom repository. Confirm and press «Download».`)
        : t(`Tocca il pulsante qui sotto: si apre ${N} in HACS (dalla 2026.11 in Impostazioni → Marketplace). Premi «Scarica».`, `Tap the button below: ${N} opens in HACS (from 2026.11 in Settings → Marketplace). Press «Download».`),
      t("Riavvia Home Assistant (Impostazioni → Sistema → ⏻ Riavvia).", "Restart Home Assistant (Settings → System → ⏻ Restart)."),
      I.yaml ? t("Si configura scrivendo poche righe nel file configuration.yaml: la guida le spiega.", "It's set up by writing a few lines in the configuration.yaml file: the guide explains them.") : aggiungi];
  if (I.passo) P.push(I.passo());
  return P;
}
/** blocco completo di un'integrazione per il foglio «Come fare»: nome, tipo, a cosa serve, passi e pulsanti */
export function bloccoInteg(id, pri = true) {
  const I = integ(id); if (!I) return "";
  const c = presente(id);
  return `<div class="in1b"><div class="in1h"><span class="in1i" aria-hidden="true">${I.icona}</span><div class="tx"><b>${esc(I.nome)}</b><small>${tipoTesto(I)}</small></div>${c ? `<span class="in1ok">✅ ${t("c'è già", "already there")}</span>` : tipoChip(I)}</div>
    <ul class="in1u">${I.aCosaServe().map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    ${c ? "" : `<ol class="ag1st">${passiDi(I).map(p => `<li>${esc(p)}</li>`).join("")}</ol>`}
    <div class="ag1vb">${c ? "" : pulsante(id, pri ? "pri" : "")}${I.guida && !(I.tipo === "ufficiale" && I.yaml && !c) ? linkBtn(t("Guida", "Guide"), I.guida) : ""}</div></div>`;
}

/* ================= funzioni dentro le pagine ================= */
/** registra una funzione di una pagina che serve un'integrazione: diventa una voce di «✨ Cosa puoi aggiungere».
    o = { pagina (chiave di PAGES), icona, titolo(), cosa(), integ: [id…] o () => [id…], manca: () => vero se serve davvero (oltre a «l'integrazione non c'è»),
          testo(): la frase della riga nella pagina (se non c'è: cosa()), ord } */
export function funzione(k, o) {
  const ids = () => (typeof o.integ === "function" ? o.integ() : o.integ) || [];
  AGGIUNGI[k] = { title: o.titolo, icon: o.icona, ord: o.ord ?? 50, funzione: o,
    tipo: () => t("Funzione della pagina ", "Feature of the page ") + (o.paginaNome?.() || o.pagina),
    richiede: {
      get cosa() { return o.cosa(); }, get serve() { const L = ids().map(integ).filter(Boolean); return L.map(I => I.nome).join(t(" oppure ", " or ")) + (L.length === 1 ? " (" + tipoTesto(L[0]) + ")" : ""); },
      get integ() { return ids(); }, get passi() { return o.passi?.() || []; }, get link() { return o.link?.() || []; },
      get quando() { return o.quando?.() || t("Appena c'è, la funzione compare da sola nella pagina e la voce sparisce da qui.", "As soon as it's there, the feature shows up by itself on the page and leaves this list."); },
      manca: () => isAdmin() && !!o.manca() && mancaInteg(ids()),
    } };
}
const via = () => LAYOUT.aggiungi?.via || [];
/** la riga «＋ manca» nel punto della pagina dove la funzione comparirebbe (solo amministratori, se non è tolta con «Non mi interessa») */
export function rigaFunzione(k, { testo, integ: solo } = {}) {
  const A = AGGIUNGI[k]; if (!A?.funzione || !isAdmin() || via().includes("altro:" + k)) return "";
  const o = A.funzione, ids = solo || A.richiede.integ, L = ids.map(integ).filter(Boolean);
  if (!L.length || (solo ? !mancaInteg(solo) : !A.richiede.manca())) return "";
  const nomi = L.map(I => `<b>${esc(I.nome)}</b>`).join(t(" oppure ", " or "));
  const tx = `${esc(testo || o.testo?.() || o.cosa())} <span class="in1s">${t("Serve", "Needs")} ${nomi}${L.length === 1 ? ` <small>(${tipoTesto(L[0])})</small>` : ""}.</span>`;
  return manca(tx, `${pulsanti(ids)}<button class="btn sm" data-act="agPassi" data-id="altro:${esc(k)}">📋 ${t("Come fare", "How to")}</button>`
    + `<button class="btn sm ghost" data-act="agVia" data-id="altro:${esc(k)}" title="${esc(t("Non mostrarla più (per tutta la casa)", "Don't show it again (for the whole home)"))}">🙈 ${t("Non mi interessa", "Not interested")}</button>`);
}

/* ================= Novità di una versione ================= */
const num = v => String(v || "").replace(/^v/i, "").split(/[.\-]/).map(x => parseInt(x, 10)).filter(n => !isNaN(n));
/** confronto tra versioni: <0, 0, >0 */
export function confronta(a, b) { const A = num(a), B = num(b); for (let i = 0; i < Math.max(A.length, B.length); i++) { const d = (A[i] || 0) - (B[i] || 0); if (d) return d; } return 0; }
/** integrazioni che servono alle funzioni arrivate dopo la versione installata (fino a quella nuova) e che in casa mancano */
export const nuoveDa = (da, a) => INTEG.filter(I => I.dalla && confronta(I.dalla, da) > 0 && (!a || confronta(I.dalla, a) <= 0) && presente(I.id) === false);
/** blocco per le note di una versione di 'Nduja: «Questa versione porta…: ti manca X» con i pulsanti */
export function novitaVersione(da, a) {
  if (!isAdmin()) return "";
  const L = nuoveDa(da, a); if (!L.length) return "";
  return `<div class="in1nv"><b>✨ ${t("Per le novità di questa versione", "For this version's new features")}</b>
    <p class="small muted">${t("Ti mancano queste integrazioni: 'Nduja non le installa da sola, ecco come averle.", "You're missing these integrations: 'Nduja doesn't install them by itself, here's how to get them.")}</p>
    ${L.map(I => `<div class="in1nr"><span aria-hidden="true">${I.icona}</span><div class="tx"><span><b>${esc(I.nome)}</b> ${tipoChip(I)}</span><small>${esc(I.aCosaServe()[0])}</small></div>${pulsante(I.id, "pri")}</div>`).join("")}
    ${L.some(I => I.tipo === "hacs") ? `<p class="small muted">${notaHacs()}</p>` : ""}</div>`;
}
