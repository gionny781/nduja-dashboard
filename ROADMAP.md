# 🌶️ 'Nduja Dashboard — roadmap

## 0.5.0-beta ✅ pubblicata
- [x] Barra di navigazione: **sempre visibile** o **a scomparsa** (scelta per dispositivo, in ⚙️ Impostazioni)
- [x] Meteo: scelta automatica del meteo di casa (scartare meteo di altri posti, es. F1) + ✏️ sulla scheda Meteo
- [x] Temperatura stanze: scartare caldaie (mandata/ritorno/setpoint), temperature interne dei dispositivi, CPU, batterie
- [x] **Persone**: sezione per inserire e configurare le persone di casa (es. Giovanni, Caterina…): scegliere la persona, foto, telefono collegato (batteria, in carica), distanza e tempo di rientro, da quanto è fuori — in ⚙️ Impostazioni e con ✏️ Modifica
- [x] **Calendario**: prossimi impegni dai calendari di Home Assistant (scegli quali), vista oggi / settimana, aggiunta di un evento
- [x] **Raccolta differenziata**: cosa si espone stasera e domani (da calendario o sensori), con promemoria nella Home
- [x] **♻️ Imposta la raccolta dalla plancia** (0.8.7): giorni della settimana, ogni 2 settimane, solo in alcuni mesi, calendario creato da sola, eccezioni di un giorno, pacchetto con un testo per giorno
- [x] Avvisi intelligenti nella Home (lavatrice finita, finestra aperta col clima acceso, batteria scarica…)
- [x] File ricaricati quando cambiano davvero (per provare «main» senza problemi di cache)

## 0.6.0-beta ✅ pubblicata
- [x] Robot aspirapolvere
- [x] Telecamere
- [x] Sicurezza (allarme, serrature, porte, fumo/gas/acqua, movimento)

## 0.7.0-beta ✅ pubblicata
- [x] Mappa della casa dalle aree, modificabile, con piantina sotto

## 0.7.10-beta ✅ pubblicata
- [x] Procedura guidata che riprende da dove eri, «Salta per ora» e «Annulla», riepilogo della modalità automatica

## 0.7.10.4 ✅ pubblicata
- Nell'app la plancia riprova a collegarsi dopo un cambio di rete.

## 0.7.10.3 ✅ pubblicata
- Plancia più fluida sui telefoni (meno ridisegni quando i sensori cambiano spesso).

## 0.7.10.2 ✅ pubblicata
- Collegamento diretto della plancia per l'app 'Nduja (iPhone/iPad).

## 0.7.10.1 ✅ pubblicata
- [x] Pagina Auto (solo per chi ha un'auto in Home Assistant), foto automatica, scheda nella Home
- [x] hls.js incluso con le sue licenze

## Anteprime verso la 0.8.0
Fino al 27 novembre le novità sono uscite una alla volta come **anteprime** (`0.7.x-dev`, pre-release); dalla 0.7.65.2 (28 novembre) ogni versione è un **aggiornamento normale** per tutti.
La **0.8.0** ufficiale è uscita il 30 novembre 2026. Le schede di lavoro sono in `docs/sviluppo/`.

| Anteprima | Quando | Contenuto |
|---|---|---|
| 0.7.11-dev ✅ | gio 22 ott | Novità in casa: avviso dei dispositivi nuovi, suggeriti in ＋ Aggiungi |
| 0.7.18-dev ✅ | ven 23 ott | Elettrodomestici animati o con le tue immagini |
| 0.7.19-dev ✅ | ven 23 ott | Controlla Home Assistant, schermata d'errore chiara, etichetta «'Nduja» |
| 0.7.20-dev ✅ | sab 24 ott | Sicurezza: scheda Accessi (cancello, cancelletto, garage, portone) |
| 0.7.21-dev ✅ | lun 26 ott | Faccende (e dati condivisi tra tutti gli utenti) |
| 0.7.22-dev ✅ | lun 26 ott | Bacheca |
| 0.7.22-dev1 ✅ | lun 26 ott | Automazioni come tasti, con pausa (chiesta da Giovanni) |
| 0.7.23-dev ✅ | lun 26 ott | Telecamere in diretta (WebRTC → HLS → MJPEG → foto) |
| 0.7.24-dev ✅ | lun 26 ott | Telecamere: scelta dei flussi, aggiungi/togli, gruppi |
| 0.7.25-dev ✅ | lun 26 ott | Clima animato o con le tue immagini |
| 0.7.26-dev ✅ | lun 26 ott | Energia: scena animata con sole, meteo, casa ed elettrodomestici |
| 0.7.27-dev ✅ | lun 26 ott | Luci rifatte |
| 0.7.28-dev ✅ | lun 26 ott | Musica: ascolta su questo dispositivo, Alexa, Google, Sonos |
| 0.7.29-dev ✅ | lun 26 ott | Musica: Music Assistant e «Sposta su…» |
| 0.7.29-dev1 ✅ | lun 26 ott | Correttiva: avvisi sul telefono per la pioggia con le finestre aperte e per gli aggiornamenti |
| 0.7.29-dev2 ✅ | mar 27 ott | Correttiva: l'avviso «aggiornamento disponibile» entra davvero nell'automazione |
| 0.7.30-dev ✅ | gio 29 ott | Media: TV, telecomando virtuale, app di streaming |
| 0.7.31-dev ✅ | gio 29 ott | Irrigazione animata |
| 0.7.32-dev ✅ | gio 29 ott | La mia squadra (calcio) |
| 0.7.33-dev ✅ | ven 30 ott | Formula 1 |
| 0.7.34-dev ✅ | ven 30 ott | Salvaschermo nuovo (della plancia, tuo o automatico) |
| 0.7.34-dev1 ✅ | gio 29 ott | Correttiva: grafica leggera per tablet Android e Fully Kiosk |
| 0.7.35-dev ✅ | ven 30 ott | Batterie |
| 0.7.36-dev ✅ | ven 30 ott | Rete e server (modem, mini PC, NAS, UPS) |
| 0.7.37-dev ✅ | ven 30 ott | Caldaia |
| 0.7.37-dev1 ✅ | ven 30 ott | Correttiva: niente più avvisi «elettrodomestico finito» falsi |
| 0.7.37-dev2 ✅ | ven 30 ott | Correttiva: soglie degli elettrodomestici scelte da te |
| 0.7.38-dev ✅ | ven 30 ott | Chat di famiglia |
| 0.7.39-dev ✅ | ven 30 ott | Liste: spesa e cose da fare |
| 0.7.40-dev ✅ | ven 30 ott | Scadenze e promemoria |
| 0.7.41-dev ✅ | ven 30 ott | Meteo completo |
| 0.7.42-dev ✅ | mar 3 nov | Tapparelle e tende |
| 0.7.43-dev ✅ | gio 5 nov | Qualità dell'aria |
| 0.7.44-dev ✅ | gio 5 nov | Acqua e gas |
| 0.7.45-dev ✅ | gio 5 nov | Assistente vocale (Assist) |
| 0.7.46-dev ✅ | gio 5 nov | Piante e giardino |
| 0.7.47-dev ✅ | gio 5 nov | Autonomia (1): tutto regolabile dalla plancia — da Aggiornamenti a Energia |
| 0.7.47-dev1 ✅ | ven 6 nov | Correttiva: pronta per il Marketplace di Home Assistant 2026.11 (al posto di HACS) |
| 0.7.48-dev ✅ | ven 6 nov | Autonomia (2): tutto regolabile dalla plancia — da Faccende in poi |
| 0.7.49-dev ✅ | gio 19 nov | «Cosa puoi aggiungere»: la plancia dice cosa manca e come attivarlo |
| 0.7.50-dev ✅ | sab 21 nov | Trascina e sposta (drag & drop): menu, Home, stanze, elementi |
| 0.7.51-dev ✅ | sab 21 nov | Colpo d'occhio: la tua vista con le cose più importanti |
| 0.7.52-dev ✅ | dom 22 nov | Sfondi e salvaschermi da scegliere (anche fotovoltaico in tempo reale) |
| 0.7.53-dev ✅ | lun 23 nov | La tua casa in 3D: piani, tetto, porte, finestre, luci e arredo |
| 0.7.54-dev ✅ | lun 23 nov | Natale: pagina delle luci di festa (Twinkly), sfondo e salvaschermo |
| 0.7.55-dev ✅ | mar 24 nov | Schede oggetto (1): cancello, porta, robot, clima, lavatrice, asciugatrice e lavastoviglie |
| 0.7.56-dev ✅ | mar 24 nov | Schede oggetto (2): musica, TV e frasi ovunque |
| 0.7.57-dev ✅ | mer 25 nov | Guida all'installazione illustrata e controllo finale |
| 0.7.58-dev ✅ | mer 25 nov | Fluidità: animazioni ferme quando non si vedono, grafica automatica che si misura |
| 0.7.59-dev ✅ | mer 25 nov | Veloce anche con migliaia di entità (tablet Android) |
| 0.7.60-dev ✅ | mer 25 nov | Alexa: i tuoi Echo, volumi e messaggi |
| 0.7.61-dev ✅ | mer 25 nov | Manuale di istruzioni in PDF dalle Impostazioni |
| 0.7.62-dev ✅ | gio 26 nov | Casa di esempio, testo grande e contrasto alto |
| 0.7.63-dev ✅ | ven 27 nov | Copie di sicurezza automatiche e «Segnala un problema» |
| 0.7.64-dev ✅ | ven 27 nov | Automazioni complete: crea, modifica, accendi e spegni |
| 0.7.65-dev ✅ | ven 27 nov | Controllo finale prima della 0.8.0 |
| 0.7.65-dev1 ✅ | ven 27 nov | Correttiva: Musica, messaggi chiari quando un brano non parte; niente più richieste della coda a vuoto |
| 0.7.65-dev2 ✅ | sab 28 nov | Correttiva (da Facebook): luci con tanti effetti in un elenco a tendina; posizione e distanza da casa di tutte le persone, si avvicina o si allontana, indirizzo |
| 0.7.65.2 ✅ | sab 28 nov | **Aggiornamento normale per tutti** (stesso contenuto della dev2): da ora niente più `-dev` |
| 0.7.66 ✅ | sab 28 nov | Energia senza fotovoltaico (solo contatore, fasce, bolletta) e stazione meteo |
| 0.7.67 ✅ | dom 29 nov | Riassunto della casa con l'intelligenza artificiale (Gemini, OpenAI… o il tuo testo) |
| **0.8.0** ✅ | lun 30 nov | **Versione definitiva, pubblicata il 30 novembre 2026**: via «BETA», nel menu la versione installata |
| 0.8.1 ✅ | lun 30 nov | Telefono più comodo: scorri col dito tra le pagine, barra in basso regolabile, prese come luci |
| 0.8.2 ✅ | lun 30 nov | Le prime segnalazioni da GitHub (#1–#6): persone, batteria, energia «oggi/mese», promemoria, Arlo, IA sulle telecamere, fulmini, stufa a pellet, sanificazione |
| 0.8.3 ✅ | mar 1 dic | Distacco automatico dei carichi, ✏️ Modifica al sicuro, AstroWeather, contatore dei download (#5) |
| 0.8.4 ✅ | mar 1 dic | Irrigazione completa: programmi, pioggia, umidità, avvisi, litri senza contatore (#5); costo energia senza contatore della casa (#16) |
| 0.8.5 ✅ | mer 2 dic | Rischio muffa, stanze doppie da unire o eliminare, mappa del robot, 'Nduja all'apertura, robot con la base, aria nella Home (#7, #8, #9, #11, #12) |
| 0.8.5.1 ✅ | mer 2 dic | ♻️ Pompa di calore collegata alla caldaia (impianti ibridi) |
| 0.8.5.3 ✅ | mer 2 dic | Correttiva: Musica, i brani di Jellyfin partono su questo dispositivo; «Suona su» vale anche per «Sfoglia» |
| 0.8.6 ✅ | mer 2 dic | Meteo senza doppioni, badge delle stanze, pagine da togliere dal menu, codice per aprire gli accessi, niente entità di browser_mod (#10, #13, #14) |
| 0.8.7 ✅ | mer 2 dic | ♻️ Imposta la raccolta differenziata dalla plancia: giorni della settimana, ogni 2 settimane, calendario creato da sola |
| 0.8.8 ✅ | gio 3 dic | Badge in alto: allarme, telecamere e potenza con le soglie; meteo di domani e pioggia in arrivo nel riassunto (#1, #9) |
| 0.8.8.2 ✅ | gio 3 dic | Correttiva: le segnalazioni di Fabrizio (#24, #21): AstroWeather, batteria del telefono, Agenda senza i ritiri della raccolta, data della sospensione dell'irrigazione |
| 0.8.9 ✅ | ven 4 dic | 🛟 Backup di Home Assistant dalla plancia: cosa, quando, dove (anche Google Drive), quante copie, «Fai un backup adesso», avviso nella Home (#15) |
| 0.8.9.1 ✅ | ven 4 dic | Correttiva: il gruppo luci del Colpo d'occhio non accende più tutto con un tocco; messaggi di Alexa da cancellare (#26) |
| 0.8.10 ✅ | sab 5 dic | Cronotermostato: programmi per giorni e ore, anche Netatmo/BTicino Smarther (#1) |
| 0.8.11 ✅ | dom 6 dic | 🔌 Wallbox, foto nuova per «Cosa vede?» (da tenere o buttare), diretta Arlo che non si blocca, ultimo ciclo degli elettrodomestici, temperatura della stazione nella Home, base delle nubi, salvaschermo che si chiude col movimento (#1, #17, #18, #19, #20, #23) |
| 0.8.12 ✅ | lun 7 dic | 🧩 Personalizza tutto: saluto su misura (piccolo/medio/grande, cosa mostrare), misura di ogni scheda e riquadro, spostamento anche in orizzontale |
| 0.8.13 ✅ | mar 8 dic | ⛽ Carburante: prezzi dei distributori vicino a casa (Fuel Prices Italy), i 5 più economici, tendenza, costo del pieno, avviso sotto soglia · 💧 gruppo «Allagamento» nel Colpo d'occhio (#39) · 📷 «Cosa vede?» con la foto vera delle Arlo e attesa regolabile (#38) |
| 0.8.14 ✅ | mer 9 dic | ✨ «Ti manca questo»: per ogni funzione 'Nduja dice quale integrazione installare (squadra, F1, Alexa, AstroWeather, carburante…), dentro le pagine e nella Home · 📅 «Nuovo evento» che non finisce nel calendario della raccolta (#24) |
| 0.8.15 ✅ | mar 8 dic | 🧺❄️ Elettrodomestici e condizionatori «vivi»: cosa sta facendo il clima, avvicinamento alla temperatura, consumi e costo; fase del lavaggio (anche Samsung SmartThings), anello di avanzamento, ora di fine, kWh e costo del ciclo, contatore dei cicli, animazioni per fase |
| 0.8.15.1 ➡️ 0.8.21 ✅ | lun 7 dic (sera) | Spostata nella 0.8.21. Correttiva: 📷 «Cosa vede?» con le Arlo collegate da Eisenberg: scatto vero, «ora non nota», telecamera disattivata (#38) |
| 0.8.16 ✅ | lun 7 dic (sera) | 🎬 Film e TV da Jellyfin: catalogo con locandine, serie ed episodi, TV in diretta, «Guarda su» la TV o un'app Jellyfin, in riproduzione, download (qBittorrent, facoltativo) |
| 0.8.16.1 ✅ | lun 7 dic (sera) | Correttiva: Film e TV compare anche con i Jellyfin più nuovi (indirizzi nuovi, campi validi); TV con l'app Jellyfin reinstallata; la musica resta in Musica |
| 0.8.16.2 ✅ | lun 7 dic (notte) | Correttiva: Film e TV con Jellyfin 12 (utente giusto, confermato con /Users/Me); la pagina dice cosa non va invece di sparire |
| 0.8.16.3 ✅ | lun 7 dic (notte) | Correttiva: Film e TV, locandine intere (prima arrivavano a metà) |
| 0.8.17 ✅ | mar 8 dic | 🧪 Lavori su una novità in arrivo (parte 1 di 4, nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.18 ✅ | mar 8 dic | 🧪 Novità in arrivo (parte 2 di 4, nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.18.1 ✅ | mar 8 dic | Correttiva: 🧪 nella novità in arrivo, l'immagine scelta dal telefono non arrivava |
| 0.8.19 ✅ | mar 8 dic | 🧪 Novità in arrivo (parte 3 di 4, nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20 ✅ | mar 8 dic | 🧪 Novità in arrivo (parte 4 di 4, nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20.1 ✅ | mar 8 dic | 🧪 Novità in arrivo: rifinitura (nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20.2 ✅ | mar 8 dic | 🧪 Novità in arrivo: rifinitura (nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20.3 ✅ | mar 8 dic | 🧪 Novità in arrivo: rifinitura (nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20.4 ✅ | mar 8 dic | 🧪 Novità in arrivo: correzione (nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20.5 ✅ | mar 8 dic | 🧪 Novità in arrivo: rifinitura (nascosta) — vedi docs/sviluppo/LAB-casa3d.md |
| 0.8.20.6 ✅ | mar 8 dic | 🏠 **Casa 3D per tutti** (fuori dal Laboratorio): sostituisce la 3D della Mappa, manuale PDF a parte, Novità nella Home |
| 0.8.20.7 ✅ | mar 8 dic | 🗺️ Mappa tolta (resta la Casa 3D), «Esporta» con il disegno della Casa 3D |
| 0.8.20.8 ✅ | mar 8 dic | 🏠 Casa 3D: «Completa» senza tetti dentro la casa né strisce tra i piani (dalla casa di Giovanni) |
| 0.8.20.9 ✅ | mar 8 dic | 🏠 Casa 3D: porte scorrevoli (legno e vetro), archi in muratura, 💡 luci e 🔥 termosifoni/termoarredo, consolle trucco, armadio a muro, 🏛️ pilastri e travi |
| 0.8.20.10 ✅ | mar 8 dic | 🏠 Casa 3D: «Completa» senza vuoti per i piani non disegnati, ▤ gradini e pianerottolo, 📍 dispositivi dove stanno, condizionatore, verande, porte aperte/chiuse senza sensore |
| 0.8.20.11 ✅ | mar 8 dic | 🏠 Casa 3D: spessore di ogni muro, più di 50 mobili nuovi (bagno, specchi, cameretta, lampade, studio e gaming, librerie, casa) |
| 0.8.20.12 ✅ | mar 8 dic | 🏠 Casa 3D: altezza di ogni muro (anche nel sottotetto) |
| 0.8.21 ✅ | mer 9 dic | 🍳 Cucina con Mealie: menu di oggi e della settimana, ricettario, ricetta a caso, ingredienti nella spesa · 📷 Arlo con Eisenberg (#38) · ✨ riassunto ogni ora e richieste in più per l'IA (#24, #38) |
| 0.8.21.1 ✅ | mer 9 dic | 🏠 Casa 3D: sottotetto su misura (falde una per una, gronda e «alto X a Y m»), misure scritte nel 3D, vista in sezione, esporta e importa la casa |
| 0.8.22 ✅ | mer 9 dic | 🔔 Citofono completo: diretta e ultima istantanea, apri cancello e cancelletto, stato, cosa è successo oggi (squilli, movimenti, aperture e con cosa), impostazioni, video che si apre quando suonano — per tutti i citofoni |
| 0.8.23 ✅ | ven 11 dic | 🅿 Garage controllato con la telecamera · 📢 annunci completi (anche Google, volume giorno/notte, messaggi a orario) |
| 0.8.24 ✅ | gio 10 dic | 🐝 Rete Zigbee · 👣 la giornata delle persone · 🤖 robot: ultime pulizie e mocio · 🧭 cambia plancia |
| 0.8.25 ✅ | gio 10 dic | 🏠 Casa 3D rialzata da terra · 🧾 bolletta vera (rete, quota potenza, accise, IVA) · 📄 leggi la bolletta con l'IA · 📬 resoconto del mese · 🗂 archivio dei mesi e confronto con la bolletta vera |
| 0.8.26 ✅ | gio 10 dic | 📻 le tue radio (preferite, multiroom, radio sveglia, package per le web radio) · 📰 notizie a scorrimento nel saluto |
| 0.8.26.1 ✅ | gio 10 dic | 🔧 riassunto automatico con le previsioni orarie senza probabilità di pioggia |
| 0.8.26.2 ✅ | gio 10 dic | 🖼 loghi di tutte le stazioni dei package per le web radio (non solo di quella che suona) |
| 0.8.28.2 ✅ | ven 11 dic | 🪜 ringhiere di scale e gradini a scelta · 🌙 gradini a mezzaluna e a quarto di cerchio (dalla scheda della 0.8.26) |
| 0.8.28.3 ✅ | ven 11 dic | 🚗 porta del garage (sezionale, serranda, basculante) · 🚧 cancello carraio e cancelletto che si aprono al tocco · 🧱 muretti di recinzione · 🛤️ vialetto d'ingresso |
| 0.8.27 ✅ | gio 10 dic | 👔 Ore di lavoro e presenze (#41) · 🐞 titolo in «Segnala un problema» (#40) |
| 0.8.28 ✅ | ven 11 dic | 🏠 Casa 3D: 🌳 giardino più vero, 🌬️ flusso d'aria del condizionatore (#43), ☀️ sole e luna nel cielo (#44) |
| 0.8.29 ✅ | ven 11 dic | 🕸️ Mappa della rete Zigbee e Wi-Fi, come la «Rete locale» del FRITZ!Box (#44) · 💡 Casa 3D: faretti, applique, lampadari e tutte le luci, luci da giardino, camerette dei bambini · ☕ macchinetta del caffè · ▭ controsoffitto in cartongesso con i neon |
| 0.8.29.3 ✅ | ven 11 dic (sera) | 🌳 giardino com'è davvero: bordi curvi, aiuole dentro, cemento stampato e rosone, vialetto curvo · ☀️ pannelli, inverter, batterie e wallbox nella Casa 3D |
| 0.8.30 ✅ | sab 12 dic | 🔥 Caldaia animata dal termostato e cronotermostato nella Caldaia (#25, #24) · 🌅 alba e tramonto nella stessa automazione (#25) |
| 0.8.30.3 ✅ | sab 12 dic (sera) | ⛽ Carburante: niente più «prezzi vecchi» a torto (#46) |
| 0.8.31 ✅ | dom 13 dic | 👣 «Si avvicina» con la distanza scelta · 🚪 resoconto quando uscite tutti · 🚨 movimento con l'allarme inserito, foto e IA (#1, #25) |
| 0.8.31.3 ✅ | dom 13 dic (pomeriggio) | 🐞 sistemazioni promesse: lavatrice al riavvio (#42), Colpo d'occhio che scorre (#31), irrigazione sospesa (#30), «media» nel salvaschermo (#29), foto delle telecamere pulite e «vicino alla parete» (#27, #35), ⛽ data in fondo (#46). Il link della mappa (#46) è nella 0.8.31.5 |
| 0.8.32 ✅ | lun 14 dic | 🏡 schede vuote che spariscono, cancella la chat (#24) · 🌦️ foto della casa col meteo (#2) · 🔊 sanificazione su Alexa (#40) · 📦 pacchi in arrivo (#25) |
| 0.8.33 ✅ | mar 15 dic | 🖨️ Stampante 3D Bambu Lab (#5) · 🤖 mappa del robot a tutto schermo (#25) |
| 0.8.33.1 ✅ | mar 15 dic | 🔔 Notifiche dell'app «Nduja Casa» ad app chiusa ([scheda](docs/sviluppo/0.8.33.1.md)): telefoni, notify.nduja_…, «Manda una prova», ore di silenzio, avvisi della Home sull'app. Citofono e pacchi ad app chiusa restano da fare |
| 0.8.33.2 ✅ | mar 15 dic (sera) | 🔔 notifiche dell'app: errori in parole chiare; il ponte legge la chiave Apple anche con gli a capo persi |
| 0.8.34 ✅ | mer 16 dic | ✨ Riassunto più vivo: niente ripetizioni, momento del giorno, avvisi col tempo (garage aperto da…, luci, elettrodomestici, consumo strano), ⚽ squadra del cuore e 🏎️ F1, fotovoltaico, differenziata, compleanni, meteo di oggi dalla stazione (#34). Restano fuori: «non ancora aperto» per gli elettrodomestici, chi ha segnato, umidità alta «da un'ora» (c'è quella fuori soglia dell'argomento 🏠) |
| 0.8.34.1 ✅ | mer 16 dic | 🎙️ assistente a voce anche nell'app «Nduja Casa» (microfono dell'app, va anche su http:// in casa) |
| 0.8.35 ✅ | gio 17 dic | 🗣️ Assistente: regole della casa e memoria, conferma per aprire, risposte con i comandi, «com'è la casa» in un tocco, comandi a tempo |
| 0.8.35.1 ✅ | gio 17 dic | ⏱️ Live Activity sulla Dynamic Island: lavatrice, auto in carica, garage aperto, stampa 3D (con l'app 0.13.0) ([scheda](docs/sviluppo/0.8.35.1.md)) |
| 0.8.36 ✅ | gio 17 dic | 🏠 Casa 3D per tutti: niente icona doppia sugli oggetti collegati, 📐 ridimensiona la casa, ✋ sposta la stanza con quello che c'è dentro (#45) |
| 0.8.37 ✅ | gio 17 dic | ♻️ Caldaia anche con la sola pompa di calore (#37) · 📊 accensioni del termostato nel Clima (#33) |
| 0.8.38 ✅ | gio 17 dic | 📬 Badge della posta in cima alla Home (#36) |
| 0.8.39 ✅ | ven 18 dic | 🏠 Casa 3D, gli oggetti chiesti da Fabrizio: unità esterna del condizionatore, irrigazione animata, piantana a tre luci, porta finestra a un'anta, colore a scelta… (#45) |
| 0.8.40 ✅ | sab 19 dic | 📨 Notifiche delle tue automazioni (Telegram e altre) anche sull'app · 🔔 avvisi: cancella tutti o uno alla volta ([scheda](docs/sviluppo/0.8.40.md)) |
| 0.8.41 ✅ | sab 19 dic | 🔔 notifiche ricche sull'app: foto del citofono e pulsanti «Apri cancello», «Chiudi garage» (con l'app 0.15.0) ([scheda](docs/sviluppo/0.8.41.md)) |
| 0.8.42 ✅ | dom 20 dic | 🎬 Film e TV anche con Emby (richiesta da Facebook) ([scheda](docs/sviluppo/0.8.42.md)) |
| 0.8.43 ✅ | lun 21 dic | 🚨 livelli delle notifiche sull'app: critiche (fumo, gas, acqua), urgenti (citofono), normali ([scheda](docs/sviluppo/0.8.43.md)) |
| 0.8.44 ✅ | mar 22 dic | 🐞 correzioni promesse: allagamento a raffica (#51), meteo che si contraddice (#49), tasto Programma (#1), pavimenti esterni (#44), tab (#48), TV e pozzetto in 3D (#55), Smarther preso per caldaia e umidità del terreno in 3D (#56) ([scheda](docs/sviluppo/0.8.44.md)); rimasti fuori pavimenti esterni (#44) e tab (#48) |
| 0.8.45 ✅ | mer 23 dic | 👷 ore di lavoro per chi lavora in giro, foto Arlo e resoconto (#48) · ⏰ promemoria qualche ora prima (#47) · 📨 pagina «Messaggi delle automazioni» con App / Telegram / tutti e due ([scheda](docs/sviluppo/0.8.45.md)); rimasta fuori la pagina «Messaggi delle automazioni» |
| 0.8.46 ✅ | gio 24 dic | 🔊 «finito» su Alexa e 📷 telecamere on/off (#45) · ❄️ consumo del condizionatore (#31) · 🐞 copertine di Emby (da Facebook) ([scheda](docs/sviluppo/0.8.46.md)) |
| 0.8.47 ✅ | ven 25 dic | 📺 canali preferiti della TV (#52) ([scheda](docs/sviluppo/0.8.47.md)) |
| 0.8.48 ✅ | sab 26 dic | 🗺️ mappa con più tracker (#53) · 🐞 copertine di Emby ancora vuote dopo la 0.8.46 (#64) ([scheda](docs/sviluppo/0.8.48.md)) |
| 0.8.49 ✅ | dom 27 dic | 🏠 Casa 3D: le idee di erikamrc84 (#54) ([scheda](docs/sviluppo/0.8.49.md)) |
| 0.8.50 ✅ | lun 28 dic | 📨 pagina «Messaggi delle automazioni» con App / Telegram / tutti e due (rimasta fuori dalla 0.8.45) · 🏠 pavimenti esterni che sfarfallano nella Casa 3D (#44, rimasti fuori dalla 0.8.44) ([scheda](docs/sviluppo/0.8.50.md)); rimasti fuori di nuovo i pavimenti esterni (#44: senza il video non si riproducono nel mock) |
| 0.8.51 ✅ | lun 28 dic | 📺 Media: ➕ aggiungi le tue app (NOW, DAZN…) e aprirle davvero, nomi leggibili, una TV sola invece dei doppioni, «Acceso» solo quando è vero · 🏠 pavimenti esterni che sfarfallano nella Casa 3D (#44, riprodotti col video di laurafabry) ([scheda](docs/sviluppo/0.8.51.md)); da valutare: le strisce restano se la zona «giardino» è disegnata anche **sotto le stanze interne** (stessa altezza dei pavimenti di casa) |
| 0.8.52 ✅ | mer 30 dic | 🔔 pagina «Notifiche» nel menu (via da ⚙️) · 📨 «vuoi spostarle su 'Nduja?» e ritorno, senza toccare menu del bot, foto e Alexa ([scheda](docs/sviluppo/0.8.52.md)) |
| 0.8.53 ✅ | mer 30 dic | ⚙️ Impostazioni: elenco corto con ricerca, una sezione alla volta ([scheda](docs/sviluppo/0.8.53.md)) |
| 0.8.54 ✅ | mer 30 dic | 🧪 Laboratorio: una funzione in prova, non ancora visibile ([scheda](docs/sviluppo/0.8.54.md)) · 0.8.54.1 ritocchi alla funzione in prova · 0.8.54.2 la funzione in prova ora compare nel menu · 0.8.54.3 pulsanti bloccati per errore · 0.8.54.4 le sezioni aperte non si richiudono più da sole |
| 0.8.55 ✅ | sab 2 gen 2027 | 🪟 Ricambio d'aria guidato: quale finestra aprire e per quanto, notifica per chiudere, corridoi senza finestra ([scheda](docs/sviluppo/0.8.55.md)) · 0.8.55.1 👥 «A chi, di base» per i messaggi delle automazioni |
| 0.8.56 | lun 4 gen 2027 | 🪟 Ricambio d'aria: storico stanza per stanza ([scheda](docs/sviluppo/0.8.56.md)) |
| 🏡🏖️ | lun 11 gen 2027 | Seconda plancia per un altro immobile (#32): **solo progettazione**, lo sviluppo si pianifica dopo l'ok di Giovanni ([scheda](docs/sviluppo/seconda-plancia.md)) |
| 0.8.57 | sab 23 gen 2027 | 🪟 Ricambio d'aria: minuti imparati stanza per stanza e coppia di finestre migliore, dai dati veri ([scheda](docs/sviluppo/0.8.57.md)) |

⏸️ **In standby:** «In auto: comandi per CarPlay e Android Auto» — si farà ufficialmente con l'app 'Nduja; la scheda è in `docs/sviluppo/standby/in-auto-carplay.md`.

## Idee dagli utenti
- ✅ **#24, #38 · Riassunto della casa anche ogni ora** (facoltativo, con le ore in cui farlo) e, se l'IA non risponde, il testo di prima con «non aggiornato alle…»: fatto nella 0.8.21, con «✍️ Aggiungi qualcosa per l'IA».
- ✅ **#2 · Planimetria da una foto o da un'immagine** della pianta, giardino compreso. Prima, più semplice: caricare l'immagine della pianta come **sfondo** della mappa 2D, con i riquadri delle stanze disegnati sopra. Poi, più avanti, il riconoscimento automatico con l'IA. Fatto nella Casa 3D (0.8.20.6): planimetria sotto il disegno, scala, bozza automatica con l'IA o dai muri dell'immagine.
- ✅ **#2 · Foto della casa o della zona con il meteo dinamico** nella Home: fatto nella 0.8.32 (Home → ✏️ → ⚙️ del Meteo), anche come sfondo del saluto.
- ✅ **#1, #25 · Movimento con l'allarme «fuori casa»** (facoltativo): notifica sul telefono e avviso in cima alla Home, con la foto e la descrizione dell'IA, e i tasti «Tieni» / «Butta»: fatto nella 0.8.31 (Sicurezza → ⚙️), con la pausa tra due foto e la telecamera della stessa stanza.
- ✅ **#25 · «Si avvicina» con la distanza scelta** nella scheda persona: fatto nella 0.8.31 (5 km di partenza, in ✏️ di una persona), con «sta arrivando» sul telefono degli altri, facoltativo per persona.
- ✅ **#25 · Caldaia animata dal termostato** quando scalda, anche per chi non ha la caldaia collegata; disegno a scelta (radiatori o riscaldamento a pavimento): fatto nella 0.8.30.
- ✅ **#25 · Automazioni: alba e tramonto nella stessa automazione**: fatto nella 0.8.30, ognuno col suo anticipo e la sua azione.
- ✅ **#25 · Mappa del robot più grande** (o a tutto schermo): fatto nella 0.8.33, tocco sulla mappa → tutto schermo con pizzica e trascina, e in ✏️ del robot «Normale / Grande».
- ✅ **#25 · Pacchi Amazon** negli Avvisi: fatto nella 0.8.32 con Mail and Packages (HACS, legge le email: Amazon e i corrieri che conosce; BRT, SDA e Poste di solito no).
- ✅ **#25 · Resoconto quando uscite tutti** (facoltativo): fatto nella 0.8.31 (Sicurezza → ⚙️): allarme col tasto «Inserisci», luci accese, porte e finestre aperte, elettrodomestici in funzione e termostati, quando tutti sono oltre la distanza scelta (1 km di partenza).
- ✅ **#46 · Carburante: «prezzi vecchi» a torto** (bug, squalo80 12 dic): l'etichetta guardava l'ultima comunicazione di un solo distributore invece dell'aggiornamento dei dati: fatto nella 0.8.30.3.
- ✅ **#46 · Carburante: data in fondo alla pagina** (squalo80 13 dic): in fondo restava la data vecchia di un distributore: fatto nella 0.8.31.3 («Dati aggiornati: …», la stessa data che decide «prezzi vecchi»).
- ✅ **#46 · Carburante: link della mappa bloccato** (squalo80 13 dic; Giovanni: anche Chrome): fatto nella 0.8.31.5. Causa: il `sandbox` dell'iframe del pannello di Home Assistant passava alla scheda nuova e le pagine con la COOP (Google Maps) venivano rifiutate. Ora i link esterni si aprono dalla pagina di Home Assistant (tutti, non solo il carburante).
- ✅ **#24 · Cancellare la chat dalla Home**: fatto nella 0.8.32 (🧹 Pulisci: togli dalla scheda, cancella i tuoi messaggi, svuota per gli amministratori, cancellazione automatica dopo N giorni).
- ✅ **#24 · Schede vuote che spariscono dalla Home** (facoltativo): fatto nella 0.8.32 (✏️ Modifica → «Nascondi le schede vuote»).
- ✅ **#5 · Stampante 3D Bambu Lab** (integrazione `bambu_lab`): fatto nella 0.8.33, pagina «🖨️ Stampante 3D» con stato, avanzamento, tempo rimanente, temperature, telecamera, AMS e pausa/stop; avvisi «Stampa finita» ed errori, anche sul telefono.
- ✅ **#24 · Cronotermostato dentro la scheda Caldaia**: per chi non ha la caldaia collegata, il cronotermostato nella scheda Caldaia invece che nel Clima (insieme alla «Caldaia animata dal termostato» di #25): fatto nella 0.8.30, con la scelta Caldaia / Clima / tutti e due.
- ✅ **#40 · Sanificazione annunciata da Alexa**: fatto nella 0.8.32 (Elettrodomestici → ✏️ → 🔊 Sanificazione annunciata), su Alexa, Google e gli altri altoparlanti, solo di giorno.
- ✅ **#40 · Titolo in «Segnala un problema»**: un campo breve per il titolo, invece dei primi 70 caratteri del messaggio: fatto nella 0.8.27.
- ✅ **#41 · Ore di lavoro e presenze** (idea, da fare presto: Giovanni 8 dic, «sembra un’ottima idea»): entrata e uscita dalla zona «Lavoro» col tracker (dopo X minuti dentro o fuori), turno per ogni persona (orario fisso o a turni), giorni lavorativi abituali, straordinari, giorni di assenza segnati da soli con la scelta ferie/malattia/altro, e il resoconto delle ore. fatto nella 0.8.27 (le notifiche di fine turno e il riepilogo del venerdì restano da fare).
- ✅ **#43 · Casa 3D: giardino più vero** (fatto nella 0.8.28, Giovanni 9 dic): siepi (lunghezza e altezza a scelta, lungo il bordo o dove si vuole), cespugli e piante da esterno, e i pavimenti all'aperto che mancano (ghiaia/sassi, vialetto in pietra o autobloccanti), per le zone di giardino e terrazzo. → **0.8.28** ([scheda](docs/sviluppo/0.8.28.md))
- ✅ **#43 · Casa 3D: flusso d'aria del condizionatore** (fatto nella 0.8.28, Giovanni 9 dic): dallo split collegato al clima esce un getto d'aria animato, azzurro quando raffresca, arancione quando scalda, bianco con la sola ventola; più veloce con la ventola più alta, che oscilla con lo swing, spento quando il clima è spento (si parte da `vista3d.js`, dove lo split già si colora con il modo). → **0.8.28** ([scheda](docs/sviluppo/0.8.28.md))
- ✅ **#44 · Mappa dei collegamenti di rete, Zigbee e Wi-Fi** (fatto nella 0.8.29, Giovanni 10 dic): una vista ad albero come la «Rete locale» del FRITZ!Box. A sinistra il router (o il coordinatore Zigbee), da lì le linee verso i ripetitori (access point, mesh, router Zigbee) e da ognuno i dispositivi collegati a lui. Su ogni linea: tipo di collegamento (LAN, 2,4 GHz, 5 GHz, Zigbee), velocità o segnale (Mbit/s per il Wi-Fi, LQI/RSSI per lo Zigbee), colore per la qualità, tratteggiata se senza fili; nome del dispositivo con tocco → scheda oggetto; filtro «solo problemi». Zigbee: da ZHA (`zha/topology/update`, vicini e LQI) e da Zigbee2MQTT (mappa della rete del bridge), riusando la scheda 🐝 Rete Zigbee della 0.8.24. Wi-Fi: dalle integrazioni dei router che dicono a quale apparato è collegato ogni dispositivo (FRITZ!Box, UniFi, TP-Link Omada, OpenWrt… da verificare quali attributi danno davvero); dove il router non lo dice, un solo livello router → dispositivi. → **0.8.29** ([scheda](docs/sviluppo/0.8.29.md))
- ✅ **#44 · Casa 3D: sole e luna nel cielo** (fatto nella 0.8.28): il disco del sole nella sua posizione vera e la luna di notte (con la fase), disegnati nel cielo dietro la casa. La luce del sole che segue `sun.sun`, le ombre in qualità «alta» e la luce della luna di notte ci sono già (`giornoNotte()` in `vista3d.js`). → **0.8.28** ([scheda](docs/sviluppo/0.8.28.md))
- ✅ **#42 · Lavatrice: niente notifica di fine ciclo al riavvio** (bug, laurafabry 9 dic): fatto nella 0.8.31.3; le automazioni già create si riscrivono da sole.
- ✅ **#31 · Colpo d'occhio: la pagina non scorre sul telefono** se si trascina sopra le sezioni (bug, grimix98 5 dic): fatto nella 0.8.31.3 (sul telefono i blocchi prendono tutta la loro altezza invece di scorrere dentro).
- ✅ **#31 · Consumo del condizionatore** (grimix98 5 dic): con i «condizionatori vivi», scegliere la presa in ✏️ e vedere i watt di adesso e il costo. C'era già dalla 0.8.15; nella 0.8.46 il riquadro in ✏️ si chiama «⚡ Consumo, dalla presa che lo misura».
- ✅ **#29 · Screensaver di Natale: scritta «media»** accanto alla temperatura interna (laurafabry 5 dic): fatto nella 0.8.31.3, in tutti i salvaschermi.
- ✅ **#27, #35 · Telecamere: foto pulita** (laurafabry 4–6 dic): fatto nella 0.8.31.3 (istantanea, tutto schermo e audio sotto l'immagine, niente icone sull'anteprima).
- ✅ **#27 · Rischio muffa: «vicino alla parete»** accanto alla percentuale (laurafabry 5 dic): fatto nella 0.8.31.3.
- ✅ **#30 · Irrigazione sospesa: niente «domani irriga»** (bug, laurafabry 5 dic): fatto nella 0.8.31.3 («⏸ Sospesa fino a…», la partenza solo come informazione).
- ✅ **#37 · Caldaia: anche chi ha solo la pompa di calore** (peppe1982eb 6 dic): fatto nella 0.8.37 (la pagina diventa «♻️ Pompa di calore» da sola o con ✏️ → «Cosa scalda la casa»: unità esterna, sbrinamento, raffrescamento, elettricità e COP). Da verificare con una pompa di calore vera: marca e integrazione di peppe ([scheda](docs/sviluppo/0.8.37.md))
- **#32 · Plancia separata per una seconda casa** (luigino74 6 dic): una plancia 'Nduja a parte per un altro immobile, invece delle aree. Giovanni ha promesso di scrivergli nella issue quando c'è. Da non confondere con «più case» del piano dell'app (`docs/app/PIANO.md`, idee per 'Nduja Plus, in sospeso), che vuol dire più Home Assistant: qui è un Home Assistant con più immobili. → **progettazione lun 11 gen 2027** ([scheda](docs/sviluppo/seconda-plancia.md)), sviluppo dopo l'ok di Giovanni
- ✅ **#33 · Clima: grafico delle accensioni del termostato** sotto il termostato, come quello della copertura nuvolosa, con le volte che il riscaldamento si accende (laurafabry 6 dic): fatto nella 0.8.37 (24 pastiglie, una per ora, e sotto oggi, ieri e 7 giorni; scheda «🔥 Accensioni del riscaldamento») ([scheda](docs/sviluppo/0.8.37.md))
- ✅ **#34 · Riassunto della casa: meteo di oggi** (facoltativo): condizioni e minima/massima della propria stazione meteo, non solo di domani (laurafabry 6 dic): fatto nella 0.8.34 (🌡️ in ⚙️ del riassunto).
- ✅ **#36 · Badge della posta in cima alla Home** (laurafabry 6 dic): fatto nella 0.8.38 (📬 giallo con l'ora quando il sensore della cassetta scatta, 📭 verde o nascosto senza posta; tocco → «L'hai ritirata?» per tutti; facoltativi ritiro da solo con un secondo sensore, azzeramento, notifica col tasto «Ritirata», annuncio, interruttore che hai già; sensor.nduja_posta). Da verificare col sensore vero di Fabrizio ([scheda](docs/sviluppo/0.8.38.md))
- ✅ **#45 · Casa 3D: per tutti** (laurafabry 11 dic): togliere l'icona del dispositivo quando una luce è collegata a un oggetto, ingrandire tutta la casa senza ridisegnarla, spostare una stanza insieme a quello che c'è dentro: fatto nella 0.8.36 ([scheda](docs/sviluppo/0.8.36.md)), con «✋ Sposta tutto il piano» e il piano di sopra in trasparenza per la taverna.
- ✅ **#45 · Casa 3D: oggetti in più** (laurafabry 11–12 dic): casetta da giardino (tetto a una o due falde), porta finestra a un'anta, piantana a tre luci col colore di ognuna, mobili e cucina verde chiaro, cancellino pedonale, ringhiera verde ad archi, TV con led dietro sul mobile, plafoniera rettangolare da esterno, irrigazione animata (irrigatori e tubo gocciolante dove sono davvero), pozzetto delle elettrovalvole, unità esterna del condizionatore, pianta di limoni, doccia da esterno, griglie di scolo: fatto nella 0.8.39 ([scheda](docs/sviluppo/0.8.39.md)) (fuori per ora: le spie delle valvole del pozzetto per zona e il tubo gocciolante in curva).
- ✅ **#45 · Elettrodomestici: «finito» annunciato su Alexa** (fatto nella 0.8.46: ✏️ → 🔊 Annuncia «ha finito» anche sulle casse) (laurafabry 14 dic): una spunta in ✏️ dell'elettrodomestico per annunciare la fine del ciclo sulle casse scelte, come la sanificazione della 0.8.32, senza fare un'automazione a parte (oggi c'è la ricetta pronta «lavatrice finita su Alexa e sul telefono»).
- ✅ **#45 · Sicurezza: accendere e spegnere le telecamere** (fatto nella 0.8.46: scheda «📹 Telecamere accese e spente», anche per gruppo) (laurafabry 13 dic): come per Verisure (in casa, fuori, disarmato), poter abilitare e disabilitare le telecamere dalla pagina Sicurezza.
- ✅ **#47 · Agenda, faccende e scadenze: promemoria qualche ora prima** (fatto nella 0.8.45) (laurafabry 14 dic): un messaggio di ricordo X ore prima della scadenza o dell'evento.
- ✅ **#48 · Ore di lavoro: chi lavora in giro** (fatto nella 0.8.45, con le foto con le Arlo attive e «in casa / fuori casa» nel resoconto) (laurafabry 15 dic, per la moglie in ambulanza): oggi l'uscita si conta quando si lascia la zona «Lavoro», quindi chi esce col mezzo durante il turno (ambulanza, autisti, tecnici esterni) risulta uscito. Idea: un'opzione per persona «durante il turno non contare le uscite» (l'uscita vale solo dopo la fine del turno, o all'ultima uscita della giornata).
- ✅ **#51 · Sicurezza: avviso di allagamento ripetuto** (fatto nella 0.8.44: un avviso per evento, «Di nuovo solo dopo N minuti tranquillo» in Avvisi → ⚙️, niente avvisi da «non disponibile», il sensore di pioggia non è più un allagamento; anche #58: «ha finito» solo per un ciclo vero e attività dell'app che si chiudono; resta da fare la fascia di silenzio per Alexa) (bug, laurafabry 17 dic; Giovanni: «lo sistemo»): quando un sensore d'acqua umido continua ad accendersi e spegnersi, l'avviso riparte ogni volta. Da fare: un solo avviso per sensore finché non torna asciutto. Vale per tutti, non solo per lui. Stesso problema in #33 (laurafabry 17 dic): il sensore di pioggia piezo della stazione Ecowitt fa ripartire Alexa a ogni rilevazione con gli avvisi di tutti i sensori di pericolo (allagamento, pioggia, allerta Protezione Civile). Da verificare se il sensore di pioggia viene preso per un allagamento (classe `moisture`). Sua idea in più: quanto spesso ripetere l'avviso (sempre, ogni ora, una volta al giorno, spento) e fascia di silenzio; il silenzio notturno serve a tutti, il resto soprattutto a lui.
- ✅ **#49 · Meteo: allerta e riga delle previsioni che si contraddicono** (fatto nella 0.8.44) (bug, laurafabry 16 dic; Giovanni 17 dic: «lo sistemo»): l'allerta ufficiale della zona dice una cosa e la riga sotto, che guarda le previsioni ora per ora sopra la soglia di probabilità (Meteo → ⚙️), ne dice un'altra. Da fare: che le due righe non si smentiscano.
- ✅ **#56 · Caldaia e Casa 3D: due bug** (fatti nella 0.8.44) (laurafabry 20 dic; Giovanni 20 dic: «sistemo tutti e due con le correzioni della 0.8.44»): 1) il cronotermostato Smarther (integrazione Netatmo) viene preso per una caldaia collegata, quindi la pagina non va «dal termostato» e dice «non so se la fiamma è accesa»; intanto «Togli» in ✏️. 2) nella Casa 3D i sensori `sensor` con device_class `moisture` (umidità del terreno, es. Ecowitt) non si possono mettere sulla pianta. → **0.8.44** ([scheda](docs/sviluppo/0.8.44.md))
- ✅ **#52 · Media: pulsanti per i canali preferiti** (fatto nella 0.8.47) (squalo80 17 dic, TV LG webOS; Giovanni: «me la segno tra le idee»): una sezione come le App ma con i canali, tocchi e la TV va su quel numero, distinguendo satellite e digitale terrestre. squalo80 è disponibile per le prove e si è fatto due pulsanti con button-card.
- ✅ **#53 · Pagine personalizzate: mappa con più tracker** (fatto nella 0.8.48: «🗺️ Tracker e posizioni» in ＋ Aggiungi, mappa interattiva con batteria, ultimo aggiornamento e distanza da casa) (peppe1982eb 18 dic, SmartTag Samsung con SmartThings Find NextGen; Giovanni: «me la segno tra le idee»): una scheda con la mappa interattiva che mostra più `device_tracker` insieme (auto, chiavi, oggetti). Intanto la posizione di un solo tracker funziona già nella pagina Auto (✏️ → «Posizione»): confermato da lui il 18 dic.
- ✅ **#54 · Casa 3D: otto idee** (fatte tutte nella 0.8.49: «Da terra» per quasi tutti i mobili, categoria 🔊 Audio e hi-fi collegabile, 〰 arco del sole e della luna, striscia LED verticale, pavimenti a spina / gres / lastre col verso, lamelle della pergola da una cover, 🌬️ VMC, 🔥 riscaldamento a pavimento per stanza) (erikamrc84 18 dic; Giovanni: «me le segno tutte»): 1) alzare e abbassare i mobili a piacere (es. un pensile o il mobile TV attaccato al muro); 2) impianto audio: casse da terra, sintoamplificatore, subwoofer, cassa centrale, giradischi/lettore CD, collegabili (il suo è uno Yamaha RX-A4A con l'integrazione ufficiale MusicCast: `media_player` principale + zona 2 col giradischi, più bassi/alti, volume del sub, pure direct, enhancer, sleep timer); 3) sole e luna con l'arco del loro giro; 4) strisce LED anche a parete e in verticale, non solo a soffitto; 5) motivo e direzione del pavimento (piastrelle, legno); 6) lamelle della pergola collegate a una tapparella: la sua è `cover.pergola` (Vimar By-me Plus, `shutter`) con solo la posizione 0–100% che fa da inclinazione, niente tilt; da supportare sia `current_position` sia `current_tilt_position`; 7) VMC collegabile; 8) riscaldamento a pavimento con l'animazione anche senza caldaia, con un termostato per stanza.
- **#61 · Elettrodomestici: sotto il nome il totale invece del consumo di oggi** (bug, laurafabry 21–25 dic; Giovanni 23 dic: «ora è chiaro», non ancora in una versione): sotto il nome di alcuni elettrodomestici compare il totale del contatore kWh «di sempre» (es. `sensor.lavatrice_energy`) invece del consumo di oggi; altri mostrano giusto il ciclo di ieri coi kWh. Da fare: per tutti il consumo di oggi, calcolato come variazione dalla mezzanotte anche se il sensore non si azzera. Ancora da chiarire nello stesso thread: kWh di oggi che tornano a 0 a fine ciclo e `sensor.lavastoviglie_energy` fermo a 0 da una settimana (secondo lui la ciabatta misura i kWh presa per presa: sta rifacendo la prova).
- **#69 · Casa 3D: la piantana a tre luci comanda solo la prima** (bug, laurafabry 29 dic; Giovanni 31 dic: «hai ragione, è un errore mio», non ancora in una versione): toccando la piantana si accende e si spegne sempre `m.ent`; `comandaOggetto()` in `casa3d/vista3d.js` ignora `m.ent2` e `m.ent3`. Nella stessa issue, non promessi: collegare una presa (`switch.`) come luce o all'acquario (oggi il filtro accetta solo `light.`), la luce della striscia LED «concentrata in un punto» (screenshot chiesto) e la striscia della cucina che «va nella TV» (chiesto cosa si apre).
- **#66 · Casa 3D: mobile TV con solo i LED collegati, il tocco apre la stanza** (bug, laurafabry 27–28 dic; Giovanni 31 dic: consigliata la «Striscia LED» a parte, non ancora in una versione): il tocco sul mobile TV comanda `m.ent` (la TV); con collegata solo la luce dei LED (`m.ent2`) `collegatoSotto()` non lo prende e si apre la scheda della stanza. Da decidere: col tocco accendere i LED quando la TV non c'è.
- **#66 · Media: TV HiSense (VIDAA)** (laurafabry 28 dic: «eravamo rimasti che l'avevi messa in programma»; Giovanni 31 dic: «ti faccio sapere più avanti»): la sua LG va, la HiSense con VIDAA no. Da valutare.
- **#70 · Ore di lavoro: in giro, l'entrata breve non si conta** (laurafabry 30 dic, moglie in ambulanza; Giovanni 31 dic: consigliato di aggiungerla a mano e abbassare i minuti per l'entrata, non ancora in una versione): «Lavora anche in giro» (#48) protegge solo le uscite. Chi entra in sede e riparte prima di «minIn» (5 minuti di partenza) non ha l'entrata: il 30 dic, turno «Lunga» 7–19, registrate solo 18:30–19:11. Idea: in giro, durante il turno (da un'ora prima dell'inizio), contare anche un'entrata breve.
- **#68 · Turni da volontario (calendario come le Ore di lavoro)** (idea, laurafabry 28 dic, turni nell'Associazione Nazionale Carabinieri; Giovanni 31 dic: «la segno tra le idee», non promessa): un calendario per segnare i turni come quello delle Ore di lavoro, con il conteggio dei turni e delle ore e, per ogni servizio, il tipo (pattuglia, gara, manifestazione…). Così com'è serve soprattutto a lui: da valutare come secondo calendario di turni utile a tutti (volontariato, protezione civile…). Da valutare più avanti.
- **📨 «Solo sull'app»** (idea dalla 0.8.40): per un'automazione che manda messaggi con Telegram o notify, mandarli **solo** sull'app «Nduja Casa» e non più a Telegram, sempre senza toccare l'automazione. Nella 0.8.40 arrivano «anche» sull'app; in più, in futuro, foto e allegati.

## Dopo
- 0.8.0 ✅ pubblicata (30 novembre 2026) — versione ufficiale con tutte le anteprime e ritocchi (la guida [COME_INSTALLARE](COME_INSTALLARE.md) con le immagini è pronta; cosa resta: [VERSO-0.8.0](docs/sviluppo/VERSO-0.8.0.md))
- 1.0 — via «beta», segnalazione all'elenco ufficiale HACS

## Dopo la 0.8.0
- 📱 **App 'Nduja per iPhone, iPad e CarPlay**: piano in [docs/app/PIANO.md](docs/app/PIANO.md).
