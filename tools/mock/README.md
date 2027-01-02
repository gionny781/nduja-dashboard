# Finto Home Assistant per provare la plancia

`host.html` simula Home Assistant (stati, aree, piani, servizi, salvataggio delle scelte in `localStorage`)
e carica la plancia vera in un iframe. Serve per provare le modifiche senza un Home Assistant.

**Dove vive il finto Home Assistant** (0.7.62): in `custom_components/nduja_dashboard/frontend/esempio/casa.js`, insieme ai suoi disegni
(telecamere, copertine, foto, mappa del robot, pista, radar) e a `casa3d.json`. È lo stesso codice della **🏡 casa di esempio** della plancia:
un'unica fonte. `host.html` lo apre con le scelte di prova `mock…` di `localStorage` e i messaggi in console; la casa di esempio lo apre
in memoria (niente `localStorage`, niente messaggi). Le funzioni di prova (`mockStati`, `mockSvc`, `mockAlexa`…) restano su `window` di `host.html`.
Per aggiungere entità o risposte finte si cambia `casa.js`: valgono per le prove e per la casa di esempio.
Con `mockNoAree` Home Assistant non ha aree (la Home propone la casa di esempio).

```bash
python3 -m http.server 8765 &          # dalla radice del repo
npm i --no-save playwright-core        # una volta
node tools/mock/shot.mjs home 1280 1100 home.png
LAYOUT='{"configured":false}' node tools/mock/shot.mjs benvenuto 390 844 tel.png
```
Gli errori JavaScript della pagina compaiono come `PAGEERR`.

**Telecamere** (`mockCam` in `LS`): `webrtc` (predefinito: diretta vera via WebRTC dentro il browser, con una scena disegnata),
`webrtc_ko` (WebRTC rifiutato, poi HLS), `hls`, `mjpeg`, `foto`. `window.mockCamLog` conta le dirette WebRTC aperte e chiuse.
Con il semplice `http.server` gli indirizzi `/mockhls/…` e `/api/camera_proxy_stream/…` rispondono 404: va bene per provare
il passaggio al metodo successivo; per vedere HLS e MJPEG veri serve un server di prova che li fornisca.
```bash
LS='{"mockCam":"webrtc_ko"}' node tools/mock/shot.mjs telecamere 1280 900 cam.png '[data-act="camLive"]'
```

**Flussi delle telecamere** (0.7.24): nel finto Home Assistant ci sono coppie da unire da sole — `cortile_hd`/`cortile_sd` (stesso nome),
`giardino_clear`/`giardino_fluent` (Reolink), `campanello` + `campanello_video_sub` (stesso dispositivo) — e `camera.cantina`, nascosta in
Home Assistant (compare solo in ＋ Aggiungi). Le immagini `cam-hd.svg` e `cam-sd.svg` servono a vedere quale flusso usa l'anteprima.

**Clima animato** (0.7.25): `climate.soggiorno` raffresca con la ventola alta, `climate.cucina` scalda con la ventola bassa, `climate.termostato_corridoio`
scalda, `climate.radiatore_lavanderia` è a riposo (`hvac_action: idle`), `climate.deumidificatore_lavanderia` deumidifica (ventola «2» di 3) e
`climate.camera_ospiti` è spento e senza stanza. Per provare «Le mie immagini» vanno bene `/custom_components/nduja_dashboard/frontend/esempio/cam-hd.svg` e `…/esempio/cam-sd.svg`.

**Energia** (0.7.26): `sun.sun` segue l'ora vera (alba alle 7, tramonto alle 18). Con `mockEnt` in `LS` cambi o togli qualsiasi entità finta:
`{ "entity_id": ["stato", { attributi }] }` la cambia, `null` la toglie; negli attributi `"@+5h"` o `"@-30m"` diventano «adesso + 5 ore / − 30 minuti».
```bash
# notte serena, batteria che scarica
LS='{"mockEnt":"{\"sun.sun\":[\"below_horizon\",{\"elevation\":-30,\"rising\":false,\"next_rising\":\"@+8h\",\"next_setting\":\"@+19h\"}],\"weather.forecast_casa\":[\"clear-night\",{}],\"sensor.battery_power\":[\"380\"]}"}' node tools/mock/shot.mjs energia 1280 900 notte.png
```

**Musica** (0.7.28): `media_source/browse_media` ha «My media» (album Demo A e Demo B con le copertine `cover-a.svg` e `cover-b.svg`, una cartella di foto
da nascondere, un brano sciolto) e Radio Browser; i brani sono note semplici generate nel browser (WAV). `media_player.sonos_soggiorno` ha il suo elenco (Preferiti,
Libreria), `media_player.echo_cucina` è di `alexa_media` («Chiedi ad Alexa»), `media_player.casa_tutta` è un gruppo Google Cast. `play_media` e play/pausa cambiano lo stato finto.
```bash
node tools/mock/shot.mjs musica 1280 900 musica.png '.mu1tb >> nth=0|.mu1tb >> nth=0|.mu1lr >> nth=1'
```

**Jellyfin** (0.8.5.3): con `mockJF` in `LS` (l'indirizzo di `tools/mock/jellyfin_finto.py`) in «Sfoglia» compare Jellyfin → Musica → Trio Prova → «Strade di prova»,
con un brano mp3, uno FLAC e uno ALAC. `resolve_media` dà l'indirizzo `…/Audio/<id>/universal?…&api_key=finto` come Home Assistant; il finto Jellyfin risponde
come quello vero (senza `Container` non manda niente di suonabile). `JF_MODO=rotto` (500) e `JF_MODO=chiave` (401) provano i messaggi.
```bash
python3 tools/mock/jellyfin_finto.py 8766 &
node tools/mock/prova_jellyfin.mjs chromium "Secondo passo" qui jf.png
node tools/mock/prova_jellyfin.mjs chromium tutto sel:media_player.ma_cucina jf-cassa.png
```

**Luci** (0.7.27): i comandi `light.*` e `switch.*` (accendi, spegni, luminosità, bianco, colore, effetto) cambiano davvero lo stato finto, anche dei membri dei gruppi.
`light.soggiorno` è bianca regolabile, `light.led_tv_soggiorno` è a colori con gli effetti, `light.giardino` è un gruppo (vialetto e portico, in Esterno),
`switch.luce_cantina` e `switch.relay_1` si possono aggiungere come luci. Con `mockPiani` in `LS` le stanze sono divise in due piani.
```bash
LS='{"mockPiani":"1"}' node tools/mock/shot.mjs luci 1280 900 luci.png '[data-act="luDet"][data-id="light.led_tv_soggiorno"]'
```

**Music Assistant** (0.7.29): `media_player.ma_soggiorno` (suona, con la coda) e `media_player.ma_cucina` sono di `music_assistant`; `music_assistant.search` cerca in un piccolo
catalogo inventato (prova «demo» o «onde»), `get_queue`, `play_media` (anche `enqueue` e `radio_mode`) e `transfer_queue` cambiano lo stato finto. Con `mockNoMA` in `LS`
Music Assistant non c'è (compare la riga «installa Music Assistant»). I preferiti si provano mettendo `muPreferiti` in `mockLayout`.
```bash
LS='{"nduja_mu_dove":"media_player.ma_soggiorno"}' node tools/mock/shot.mjs musica 1280 900 ma.png '[data-act="mu1sp"]'
```

**Media** (0.7.30): `media_player.tv_soggiorno` è una Samsung accesa su Netflix con `remote.tv_soggiorno` (comandi `KEY_*`), `media_player.apple_tv_soggiorno` riproduce
con la copertina (`remote.apple_tv_soggiorno`), `media_player.google_tv_cucina` è di `androidtv_remote` (app con i link, `current_activity`), `media_player.lg_camera` è una LG webOS
spenta (`webostv.button`) e `remote.harmony_studio` è un Harmony senza lettore, con le attività. Accensione, sorgente, volume e attività cambiano lo stato finto; i comandi compaiono come `SVC`.
```bash
LS='{"nduja_md_tv":"media_player.tv_soggiorno"}' node tools/mock/shot.mjs media 1280 1000 media.png '[data-act="mdNum"]'
```

**Irrigazione** (0.7.31): `switch.rain_bird_sprinkler_1` (Prato davanti, irriga) e `_2` sono di `rainbird` (con `rainbird.start_irrigation`, il ritardo pioggia `number.rain_bird_controller_rain_delay` e il calendario
dei programmi), `valve.prato_dietro` è di `hydrawise` (sensore «in funzione», prossimo ciclo, tempo che manca; `hydrawise.start_watering`, `suspend`, `resume`), `valve.orto_gocciolatore` (Zigbee) e
`switch.zona_siepe` (Zigbee2MQTT) usano il timer della plancia; `valve.acqua_principale` e `switch.luce_zona_giorno` NON devono comparire. Con `mockPioggiaDomani` in `LS` domani piove (avviso «vuoi saltare l'irrigazione?»).
Le chiamate REST `/api/config/script|automation/config/…` vengono intercettate: lo script e l'automazione creati compaiono negli stati finti (`API` nella console).
```bash
LS='{"mockPioggiaDomani":"1"}' node tools/mock/shot.mjs irrigazione 1280 1100 irr.png
```

**La mia squadra** (0.7.32), squadre inventate: `sensor.real_borgo` è di Team Tracker (`teamtracker`) e gioca **in diretta** (2-1 al 67', `last_play` con gol e cartellini,
possesso e tiri; il logo punta a un file che non c'è, per provare lo stemma di riserva), `sensor.calciolive_all_mixed_sporting_lago` è di Calcio Live (5 risultati, la prossima tra due giorni,
una «TBD»), `sensor.calciolive_classifica_lega_demo` è la classifica. `calendar.partite_calcio_demo` («Partite Pro Valle») si usa da solo solo se non c'è altro: provalo togliendo gli altri con `mockEnt`.
`get_services` ha `notify.mobile_app_telefono_demo` per provare l'automazione «'Nduja · squadra». Per vedere l'animazione del gol cambia `team_score` con `mockStati` mentre la pagina è aperta.
```bash
LS='{"nduja_sq_sel":"sq:sporting lago"}' node tools/mock/shot.mjs squadra 1280 1100 squadra.png
```

**Formula 1** (0.7.33), campionato inventato con F1 Sensor (`sensor.f1_next_race`, classifiche, ultima gara, lista piloti; `platform: f1_sensor`): weekend del «Gran Premio di Valle Demo»
con le libere finite, le qualifiche tra circa due ore e la gara domani; il tracciato è `pista-demo.svg` (togli `circuit_outline_url` con `mockEnt` per vedere il circuito disegnato).
Con `mockF1Live` = `gara` (gara in corso con la Safety Car, ordine in pista, direzione gara) o `quali` (Q2 con bandiera gialla); con `mockF1Solo` = `cal` restano solo gli eventi di
`calendar.f1_season_calendar`. Pilota e team preferiti: `{"f1":{"pilota":{"code":"RIV","nome":"Rivera"},"team":{"id":"aurora","nome":"Aurora Racing"}}}` in `mockLayout`.
```bash
LS='{"mockF1Live":"gara"}' node tools/mock/shot.mjs formula1 1280 1500 f1.png
```

**Salvaschermo** (0.7.34): nei Media c'è la cartella «Salvaschermo» con quattro foto inventate (`foto-*.svg`, una verticale). Le scelte sono in `localStorage`
(`nduja_ssMin`, `nduja_ssStile` = `auto|orologio|cielo|casa|notte|foto`, `nduja_ssDir`, `nduja_ssFonte`, `nduja_ssCfg`…); «▶ Prova» lo apre subito. Con `ORA` l'ora resta ferma
(il sole finto la segue): utile per il cielo all'alba, al tramonto e di notte. Il meteo si cambia con `mockEnt`.
```bash
ORA="2026-10-30T17:45" LS='{"nduja_ssMin":"5","nduja_ssStile":"cielo"}' node tools/mock/shot.mjs impostazioni 1280 800 cielo.png '[data-act="ssProva"]'
LS='{"nduja_ssMin":"5","nduja_ssStile":"foto","nduja_ssDir":"media-source://media_source/local/Salvaschermo"}' node tools/mock/shot.mjs impostazioni 1280 800 foto.png '[data-act="ssProva"]'
```

**Batterie** (0.7.35): nove dispositivi con la pila (categoria «diagnostica» come in Home Assistant): `sensor.movimento_corridoio_battery` al 17%, `binary_sensor.fumo_cucina_battery_low` acceso (solo sì/no),
`sensor.telecomando_ikea_battery` con anche il sì/no dello stesso dispositivo (deve comparire una volta sola), `lock.serratura_ingresso` con `battery_level`, `sensor.allagamento_lavanderia_battery` muto da 12 giorni
e `sensor.valvola_bagno_battery` non raggiungibile. I telefoni, la Model 3 e `sensor.battery_soc` (batteria di casa) NON devono comparire. Le scelte stanno in `batterie` dentro `mockLayout`.
```bash
LS='{"mockLayout":"{\"configured\":true,\"batterie\":{\"d\":{\"dev_b_fumo_cucina\":{\"tipo\":\"CR2032\",\"qta\":2}}}}"}' node tools/mock/shot.mjs batterie 1280 1000 batterie.png
```

**Rete e server** (0.7.36): FRITZ!Box finto (`platform: fritz`) con connessione, IP pubblico `203.0.113.42` (intervallo di documentazione), velocità in kB/s e massimo della linea in kbit/s, riavvio, Wi-Fi ospiti «Ospiti Casa» e un aggiornamento; Speedtest.net, NAS Synology (due volumi), nodo Proxmox `pve` e una VM spenta, `switch.pc_studio` (Wake on LAN), System Monitor, stampante IPP con gli inchiostri e UPS NUT.
Cinque `device_tracker` del router; `config/entity_registry/list` dice che il «Tablet ospite» e un dispositivo disattivato sono nuovi di oggi. Con `mockNoInternet` la connessione è giù, con `mockUpsBatt` l'UPS va a batteria. «Prova adesso» porta valori nuovi dopo 3 secondi.
La password della rete ospiti (per il QR) si mette in `rete.ospiti.pwd` dentro `mockLayout`.
```bash
LS='{"mockLayout":"{\"configured\":true,\"rete\":{\"ospiti\":{\"pwd\":\"pane-vino-2026\"}}}"}' node tools/mock/shot.mjs rete 1280 1500 rete.png
LS='{"mockNoInternet":"1","mockUpsBatt":"1"}' node tools/mock/shot.mjs rete 1280 900 giu.png
```

**Caldaia** (0.7.37), dati inventati: una caldaia «Ariston» finta (`platform: ariston`) con fiamma, modulazione al 64%, mandata e ritorno, pressione 1,4 bar, esterna, modalità estate/inverno (`select`),
mandata impostata (`number`), un circuito `climate.caldaia_circuito` (deve uscire dalla pagina Clima), `climate.ariston_zona_1` che è un termostato vero (resta nel Clima, in Soggiorno), acqua calda `water_heater.ariston`
(comfort/eco/boost) e la pompa; il contatore del gas `sensor.contatore_gas` è nella configurazione Energia con 1,05 €/m³. Con `mockCaldaia` = `off` (ferma), `acs` (acqua calda in uso) o `otgw` (al posto della Ariston
un OpenTherm Gateway con i sensori «diagnostici»); `mockCaldaiaErr` porta un errore e la pressione bassa, `mockNoCaldaia` toglie la caldaia (in ✏️ del Clima compare «aggiungila a mano»), `mockNoGas` toglie il gas, `mockGasNoPrezzo` lascia il gas nella configurazione Energia ma senza prezzo (si prova «Prezzo del gas» in ✏️).
La manutenzione annotata sta in `caldaia.manut` dentro `mockLayout`.
```bash
LS='{"mockCaldaia":"acs"}' node tools/mock/shot.mjs caldaia 1280 1300 caldaia.png
LS='{"mockCaldaia":"otgw","mockCaldaiaErr":"1"}' node tools/mock/shot.mjs caldaia 1280 1300 errore.png
```

**Chat** (0.7.38): i membri sono le persone con `user_id` (Mario `u1`, Anna `u2`, Marco `u3`); i messaggi stanno in `mockChat` (stessa forma dello Store di `chat.py`), con `mockChatDemo` partono due conversazioni d'esempio (foto, posizione, spesa, non letti).
`mockChatArriva("famiglia", "u2", "Ciao!")` fa arrivare un messaggio, `mockChatLegge("famiglia", "u3")` lo fa leggere; `auth/sign_path` delle foto della chat risponde con `cam-hd.svg`; `todo.shopping_list` ha quattro voci. `mockNoCasa` = Home Assistant non riavviato, `mockNoPerson` = utente senza persona.
```bash
LS='{"mockChatDemo":"1"}' node tools/mock/shot.mjs chat 1280 900 chat.png
LS='{"mockChatDemo":"1"}' node tools/mock/shot.mjs chat 390 844 tel.png '[data-act="ktApri"][data-id="famiglia"]'
```

**Liste** (0.7.39), dati inventati: `todo.shopping_list` (Lista della spesa, `shopping_list`: aggiungi, togli, cambia, riordina, note), `todo.cose_da_fare` (Local To-do, tutte le funzioni, scadenze ieri, oggi alle 18, domani e tra 12 giorni)
e `todo.commissioni` (Google Tasks, solo il giorno della scadenza). I servizi `todo.*` e `todo/item/move` cambiano davvero le voci e `todo/item/subscribe` le manda in tempo reale; con `mockNoTodoSub` l'abbonamento non c'è e la pagina usa `todo/item/list`.
Reparti ricordati e suggerimenti stanno nella sezione `liste` di `mockCasa`; la lista aperta in `nduja_listaSel`, quella della Home in `nduja_listaHome`.
```bash
LS='{"nduja_listaSel":"todo.cose_da_fare"}' node tools/mock/shot.mjs liste 1280 1000 liste.png
LS='{"mockNoTodoSub":"1"}' node tools/mock/shot.mjs liste 390 844 tel.png '[data-act="lsRep"] >> nth=0'
```

**Scadenze** (0.7.40), dati inventati: `todo.scadenze` (Local To-do «Scadenze», tutte le funzioni) con bollette, revisione, dentista (con l'ora), condominio, Netflix, compleanno, bollo, carta d'identità, una garanzia senza data e una fatta;
categoria, ripetizione e importo sono nella descrizione come li scrive la plancia. `get_services` ha `notify.mobile_app_iphone_di_mario` e `_anna` (i telefoni di Mario e Anna) per provare 🔔: l'automazione creata compare come `API POST …/nduja_scadenze`.
Con `mockNoScadenze` la lista non c'è (prova di «Crea la lista Scadenze»: il flusso di Local To-do `/api/config/config_entries/flow` è finto e crea la lista); con anche `mockNoFlow` Home Assistant rifiuta e compaiono le istruzioni.
```bash
node tools/mock/shot.mjs scadenze 1280 1000 scadenze.png
LS='{"mockNoScadenze":"1"}' node tools/mock/shot.mjs scadenze 390 844 crea.png '[data-act="scCrea"]'
```

**Meteo** (0.7.41), dati inventati: `weather.forecast_casa` ha tutti gli attributi (vento con direzione e raffiche, pressione, punto di rugiada, UV, visibilità; la percepita manca, così si vede quella calcolata)
e risponde a `get_forecasts` con 48 ore (`hourly`) e 10 giorni (`daily`); `weather.f1_weather` non ha previsioni. Stazione Ecowitt finta in Esterno (`sensor.stazione_meteo_*`: temperatura, umidità, pioggia di oggi e della settimana,
intensità, vento, raffica, direzione, pressione), `binary_sensor.meteoalarm` con un'allerta arancione per vento e `camera.radar_pioggia` (RainViewer) con `radar-demo.svg`.
Con `mockAllerta` = `gialla`, `rossa` o `no`; `mockNoStazione` toglie la stazione (resta la sonda esterna della caldaia), `mockNoRadar` il radar. Il meteo guardato è in `nduja_meteoEnt`, 24/48 ore in `nduja_meteoOre`.
```bash
ORA="2026-10-30T15:20" node tools/mock/shot.mjs meteo 1280 2600 meteo.png
LS='{"mockAllerta":"rossa","mockNoRadar":"1"}' node tools/mock/shot.mjs meteo 390 844 tel.png '[data-act="mtCfg"]'
```

**Tapparelle** (0.7.42), dati inventati: `cover.tapparella_soggiorno` (senza tipo, con il sensore `binary_sensor.finestra_soggiorno` trovato da solo), `cover.tenda_soggiorno` (curtain), `cover.tapparella_cucina` (shutter al 40%),
`cover.veneziana_cucina` (blind con le lamelle), `cover.tapparella_lavanderia` (senza posizione: solo su, giù, stop), `cover.lucernario_corridoio` (window), `cover.tenda_rullo_corridoio` (shade), `cover.tenda_sole_esterno` (awning) e
`cover.tapparella_bagno` (non raggiungibile, senza stanza). Il cancello, i garage e le cover della Model 3 NON devono comparire. I comandi `cover.*` le muovono davvero (5% ogni 350 ms) e `sun.sun` ha l'azimut.
Lati, aspetto, scenari e automatismi stanno in `tapparelle` dentro `mockLayout`; gli script e le automazioni creati compaiono come `API POST …/nduja_tapp_*`. Con `mockPiani` le stanze sono su due piani.
```bash
LS='{"mockLayout":"{\"configured\":true,\"tapparelle\":{\"lati\":{\"cover.tapparella_soggiorno\":\"s\",\"cover.tapparella_cucina\":\"o\"}}}"}' node tools/mock/shot.mjs tapparelle 1280 1700 tapparelle.png
LS='{"mockPiani":"1"}' node tools/mock/shot.mjs tapparelle 390 844 tel.png '[data-act="tpScNew"] >> nth=0'
```

**Qualità dell'aria** (0.7.43), dati inventati: sensori `sensor.aria_<stanza>_*` (CO₂, PM2.5, PM10, NO₂, VOC in ppb, formaldeide in mg/m³, umidità) e `sensor.radon_lavanderia`;
`fan.purificatore_soggiorno` con i suoi sensori (PM2.5, filtro all'8%, livello preferito), `humidifier.umidificatore_corridoio` e `humidifier.deumidificatore_mobile_lavanderia` spenti
(i comandi li cambiano davvero), `sensor.waqi_pm25` di fuori. `ARIA_STORIA` dice da quanti minuti c'è il valore di adesso: la CO₂ del corridoio (45 min) e l'umidità della lavanderia
(3 ore) fanno l'avviso in Home, le PM2.5 della cucina (20 min) non ancora. Le scelte stanno in `aria` dentro `mockLayout`; `mockNoAria` toglie tutto.
```bash
node tools/mock/shot.mjs aria 1280 1800 aria.png
node tools/mock/shot.mjs aria 390 844 tel.png '[data-act="arSt"][data-id="corridoio"] >> nth=0'
```

**Acqua e gas** (0.7.44), dati inventati: `sensor.contatore_acqua` (m³, nella configurazione Energia con 2,10 €/m³), `sensor.portata_acqua` (L/min), `sensor.contatore_gas` (cambiato da 3 minuti: la fiamma è accesa),
`valve.acqua_principale` (chiuderla ferma la portata), i sensori di perdita `binary_sensor.allagamento_lavanderia_moisture` (asciutto) e `binary_sensor.perdita_lavatrice` (bagnato). `sensor.acqua_oggi` (contatore di oggi) NON deve essere scelto da solo.
Con `mockAcqua` = `perdita` (predefinito: 0,6 L/min da 135 minuti, avviso «Possibile perdita»), `doccia` (8,4 L/min da 6 minuti) o `ferma`; `mockAcquaNoPrefs` toglie l'acqua dalla configurazione Energia (si prova la scelta automatica), `mockNoAcqua` toglie contatore e portata. Le scelte stanno in `acqua` dentro `mockLayout`.
```bash
node tools/mock/shot.mjs acqua 1280 1500 acqua.png
LS='{"mockAcqua":"doccia"}' node tools/mock/shot.mjs acqua 390 844 tel.png '[data-act="aqCfg"]'
```

**Assistente vocale** (0.7.45): `assist_pipeline/pipeline/list` ha tre pipeline inventate — «Home Assistant» (predefinita, con voce e risposta parlata), «Gemini» (la risposta arriva a pezzi con `intent-progress`) e «English (text)» (senza riconoscimento vocale).
`conversation/process` e `assist_pipeline/run` usano un piccolo «cervello» di prova: «spegni tutte le luci» (le spegne davvero), «che temperatura c'è in soggiorno?», «aggiungi latte alla spesa» (finisce in `todo.shopping_list`), «che ore sono?».
Il microfono è finto (Chromium suona un tono): l'audio arriva come messaggi binari su `conn.socket` (primo byte 7) e dopo 2,5 s di audio parte `stt-vad-end`; la frase «sentita» è `mockAssistFrase` (predefinita «spegni tutte le luci»).
Con `mockAssist` = `muto` (non sente niente) o `domanda` (risponde con una domanda e riapre il microfono), `mockAssistLungo` (niente `stt-vad-end`: si chiude con ■), `mockAssistPref` (id della pipeline predefinita), `mockNoAssist` (Assist non c'è).
`NOMIC=1` toglie il microfono come su una pagina http://. Le scelte sono in `localStorage`: `nduja_asPipe`, `nduja_asLang`, `nduja_asBtn` (`tutti|alto|no`), `nduja_asVoce`, `nduja_asFrasi`; la cronologia in `nduja_asStoria`. `window.mockAssistLog` conserva le corse con i byte ricevuti.
```bash
node tools/mock/shot.mjs home 390 844 tel.png '#vc1fab|[data-act="vcFrase"] >> nth=0'
node tools/mock/shot.mjs home 1280 900 parla.png '[data-act="vcApri"]|[data-act="vcMic"]'
NOMIC=1 node tools/mock/shot.mjs impostazioni 1280 1400 imp.png
```

**Piante** (0.7.46), dati inventati: `plant.basilico` (integrazione «plant» con `sensors` e `problem`: ha sete), `plant.monstera` (Plant Monitor: sensori e soglie `number.monstera_min_*`/`max_*` sullo stesso dispositivo, `*_status`;
la sua `image` punta a internet e NON deve comparire), un Mi Flora senza plant (`dev_flora`, «Limone» in Esterno: fertilità bassa e pila al 9%) e i due sensori del terreno dell'irrigazione (Prato, Orto). Con `mockPianteDemo`
la sezione `piante` di `mockCasa` parte con cinque piante aggiunte a mano (Felce con la foto `foto-felce.svg`, in ritardo; Rosmarino fuori, da annaffiare domani: con `mockPioggiaDomani` slitta; Orchidea da concimare;
Pomodori collegati a `valve.orto_gocciolatore`: avviando la zona dall'Irrigazione si segnano annaffiati, come fa `piante.py`; Aloe). `/api/image/upload` risponde con un id finto (l'indirizzo che torna non esiste:
compare il disegno), con `mockNoUpload` rifiuta. `get_services` ha `nduja_dashboard.leggi_casa`; con `mockNoServPiante` no (Home Assistant non riavviato: il 🔔 chiede di riavviare).
```bash
LS='{"mockPianteDemo":"1"}' node tools/mock/shot.mjs piante 1280 3000 piante.png
LS='{"mockPianteDemo":"1","mockPioggiaDomani":"1"}' node tools/mock/shot.mjs piante 390 1400 tel.png '[data-act="piEd"][data-id="m_orchidea"]'
```

**Autonomia** (0.7.47): `get_config` dice anche la valuta (`currency`, EUR; un'altra con `mockValuta`, es. `USD`). Le scelte nuove stanno in `mockLayout`: `avvisi` (`portaMin`, `pioggiaOre`, `pioggiaPr`, `finitoOre`, `telBatt`, `raccoltaOra`, `off`), `cars.<dispositivo>` (`sensori`, `basso`, `pillola`, `nascondi`; `cars._add`), `aggiornamenti.backup`, `bacheca.inHome`, `aria` (`consigliDa`, `fuori`, `dispTipi`), `batterie` (`muto`, `telefoni`), `caldaia` (`noAllarmi`, `allarmi`, `preavviso`, `prezzoGas`), `agenda` (`giorni`, `max`), `calColors`, `energy` (`devW`, `devKwh`, `righe`, `minW`, `nascosti`, `noAuto`).
```bash
LS='{"mockLayout":"{\"configured\":true,\"avvisi\":{\"portaMin\":60,\"off\":[\"aggiornamenti\"]}}"}' node tools/mock/shot.mjs home 1280 1100 avvisi.png '[data-act="avRegole"]'
LS='{"mockValuta":"USD"}' node tools/mock/shot.mjs energia 1280 1100 usd.png
```

**Autonomia, parte 2** (0.7.48): le scelte nuove stanno in `mockLayout`: `irrig` (`pioggiaPr`, `pioggiaMm`, `pioggiaOre`, `icona`, `pausaGiorni`, `pausaOra`, `durata`, `durate`, `rapidi`, `secco`, `zuppo`, `terreno`, `noTerreno`, `calendari`, `noCal`), `acqua.mediaGiorni`, `f1` (`sensori`, `off`, `righe`, `rc`, `notif.min`), `squadra` (`off`, `ultimi`, `finitaOre`, `righeCl`, `cfg.<squadra>.con|via|classifica|home`), `sicurezza` (`noPericoli`, `pericoli`, `movimenti`, `camere`), `accessi.voci.<id>` (`impulso`, `home`), `tapparelle.auto.caldo.rot`, `home` (`scene`, `meteoGiorni`), `roomSens`, `lightScenes`, `mapShow`, `faccende` (`inHome`, `anticipo`), `cars.<dispositivo>` (`noGomme`, `noHome`, `sensori.ricCmd`), `liste` (`inHome`, `base`), `mdTv`, `mdApp`, `meteo.pioggiaPr`, `musica` (`noDove`, `inHome`, `noMA`), `piante.pioggia.slitta`, `rete` (`soglie`, `avvisa`, `sens.<d>.accendi|riavvia|spegni|tensione`, `inet.maxDown|maxUp|daQuando`), `vacuums.<id>` (`passate`, `ricambi`, `noManut`), `scadenze` (`inHome`, `avvisi`). Per dispositivo: `nduja_aqStor`, `nduja_rtSpGiorni`.
Le configurazioni mandate con POST a `/api/config/(script|automation)/config/…` ora si rileggono con GET (e DELETE le toglie): serve a provare le automazioni che si riscrivono da sole. Un sensore di manomissione che sbaglia si prova con `mockEnt`, es. `{"binary_sensor.fumo_cucina_tamper":["on",{"device_class":"tamper"}]}`.
```bash
LS='{"mockLayout":"{\"configured\":true,\"irrig\":{\"pioggiaOre\":12,\"rapidi\":[5,20,45]}}"}' node tools/mock/shot.mjs irrigazione 1280 1100 irr.png
LS='{"mockF1Live":"gara","mockLayout":"{\"configured\":true,\"f1\":{\"righe\":5,\"off\":[\"programma\"]}}"}' node tools/mock/shot.mjs formula1 1280 1500 f1.png
```

**Cosa puoi aggiungere** (0.7.49): con `mockVia` (espressione regolare sugli entity_id) togli in un colpo le entità finte che le somigliano; con `mockNoCar` l'auto. Le voci nascoste con «Non mi interessa» stanno in `aggiungi.via` dentro `mockLayout`.
```bash
LS='{"mockNoCar":"1","mockVia":"^(sensor|binary_sensor|calendar)\\.f1_|rain_bird|prato_dietro|orto_gocciolatore|zona_siepe"}' node tools/mock/shot.mjs impostazioni 1280 2600 aggiungi.png
LS='{"mockEnt":"{\"sensor.model_3_charging\":null,\"binary_sensor.model_3_charge_cable\":null}"}' node tools/mock/shot.mjs auto 1280 1100 manca.png
```

**Trascina e sposta** (0.7.50): `trascina.mjs` apre una pagina (di solito in ✏️ Modifica), prende un elemento e lo porta su un altro col mouse o col dito (eventi touch veri via CDP, con la pressione lunga),
fa lo screenshot **durante** (`<prefisso>-durante.png`, con il segnaposto) e **dopo**, e stampa se l'ordine è stato salvato in `mockLayout`. `<a>@prima` / `<a>@dopo` lascia sul bordo dell'elemento invece che al centro;
i clic prima del trascinamento si separano con `|` («R:selettore» = clic destro, per esempio per aprire i dettagli di una luce). Variabili: `ANNULLA=1` tocca «Annulla» e controlla che `mockLayout` torni com'era,
`ESC=1` preme Esc a metà, `SCORRI=1` (col dito) controlla che uno scorrimento normale NON prenda niente, `MODIFICA=0` non apre ✏️ Modifica. Con `mockPiani` le stanze sono su due piani (prova «solo nel suo piano»).
```bash
ANNULLA=1 node tools/mock/trascina.mjs home '.hc1[data-tri="meteo"] .hct1 b' '.hc1[data-tri="riepilogo"] .hct1 b' mouse 1280 1000 schede
LS='{"mockPiani":"1"}' node tools/mock/trascina.mjs home '.rms1 [data-tri="cucina"]' '.rms1 [data-tri="lavanderia"]' mouse 1280 1000 piano
node tools/mock/trascina.mjs home '#more [data-tri="clima"]' '#tabbar [data-tri="mappa"]@prima' dito 390 844 menu '#tabbar [data-act="more"]'
SCORRI=1 node tools/mock/trascina.mjs home '.rms1 [data-tri="cucina"]' x dito 390 844 scorri
```

**Colpo d'occhio** (0.7.51): la vista di ognuno sta in `mockCasa` (sezione `colpo`, chiave = id utente: `u1` Mario amministratore, `u2` Anna con `mockNoAdmin`). Senza la sezione si vede la proposta automatica; con `mockNoCasa` la proposta e l'avviso «riavvia».
```bash
node tools/mock/shot.mjs colpo 1280 1000 proposta.png '[data-act="cdOk"]|[data-act="edToggle"]|[data-act="cdAdd"] >> nth=0'
LS='{"mockNoAdmin":"1"}' node tools/mock/shot.mjs colpo 390 844 tel.png '[data-act="cdIo"]'
LS='{"mockCasa":"{\"colpo\":{\"rev\":1,\"dati\":{\"u1\":{\"t\":[{\"id\":\"a\",\"k\":\"e\",\"x\":\"cover.cancello\",\"d\":\"s\"},{\"id\":\"b\",\"k\":\"g\",\"x\":\"luci|casa\",\"d\":\"m\"}]}}}}"}' node tools/mock/trascina.mjs colpo '.vq1g [data-tri="b"]' '.vq1g [data-tri="a"]' mouse 1280 1000 colpo
```


**Sfondi e salvaschermi** (0.7.52): lo sfondo del dispositivo è in `nduja_sfondo` (`{"id":"aurora","o":{"aurora":{"vel":3}}}`; id: `classico`, `tinta`, `sfumatura`, `grana`, `notte`, `immagine`, `vivo`, `aurora`, `onde`, `stelle`, `bokeh`, `cielo`), quello della casa in `aspetto.sfondo` dentro `mockLayout`, «animato anche in leggera» in `nduja_sfLite`.
Per l'immagine va bene `/custom_components/nduja_dashboard/frontend/esempio/foto-mare.svg`. Con `mockEnVivo` produzione, consumo, batteria e rete cambiano ogni 3 secondi; le statistiche ogni 5 minuti (`period: "5minute"`) delle potenze disegnano il grafico dei consumi.
Stili nuovi del salvaschermo (`nduja_ssStile`): `solare`, `consumi`, `analogico`, `meteo`, `giornata`, `sfondo`, `alterna`; in Automatico `nduja_ssGiorno`, `nduja_ssNotteStile`, `nduja_ssSolAuto`, `nduja_ssSolW`. Togliendo i pannelli (`mockVia` = `inverter_pv` e `mockLayout` senza `energy`) il fotovoltaico sparisce dalla scelta e compare in «Cosa puoi aggiungere».
```bash
LS='{"nduja_sfondo":"{\"id\":\"aurora\"}"}' node tools/mock/shot.mjs impostazioni 1280 1000 sfondo.png '[data-act="sfApri"] >> nth=0'
LS='{"nduja_ssMin":"5","nduja_ssStile":"solare","mockEnVivo":"1"}' node tools/mock/shot.mjs impostazioni 1280 800 solare.png '[data-act="ssProva"] >> nth=0'
```
**Mappa con la casa di prova** (0.7.53): `casa3d.json` è una casa di prova su due piani (va con `mockPiani`) con porte, finestre (sensori e tapparelle) e arredo. Dalla 0.8.20.6 la vecchia 3D della Mappa non c'è più: la casa in 3D è la pagina `casa3d` (prove `casa3d*.mjs` qui sotto).
`nduja_mapTool` = strumento di ✏️ (`stanze`, `aperture`, `disp`, `arredo`), `nduja_lite` = grafica leggera.
```bash
LAYOUT="$(tr -d '\n' < custom_components/nduja_dashboard/frontend/esempio/casa3d.json)" LS='{"mockPiani":"1","nduja_mapTool":"aperture"}' node tools/mock/shot.mjs mappa 1280 900 muri.png '[data-act="edToggle"]'
```

**Natale** (0.7.54): `light.albero_di_natale_2` è un Twinkly (`twinkly`, in Soggiorno) acceso in «movie» con gli effetti, `select.albero_di_natale_modalita` la sua modalità
(color, demo, effect, movie, off, playlist, rt): un effetto la porta in «movie», un colore in «color», spento in «off». `switch.presepe` e `light.stella_balcone` si trovano dal nome,
`switch.presa_giardino` dall'etichetta «Natale». Il periodo si prova con `ORA`; l'albero staccato con `mockEnt` (stato `unavailable`). Le automazioni si vedono come `API` nella console.
```bash
ORA="2026-12-24T20:15" node tools/mock/shot.mjs natale 1280 1000 natale.png
ORA="2026-11-30T12:00" node tools/mock/shot.mjs natale 390 844 fuori.png      # fuori periodo: non è nel menu, l'amministratore la apre da ⚙️
LS='{"mockEnt":"{\"light.albero_di_natale_2\":[\"unavailable\",{\"friendly_name\":\"Albero di Natale\"}]}"}' ORA="2026-12-13T18:00" node tools/mock/shot.mjs natale 1280 1000 staccato.png
```

**Schede oggetto** (0.7.55): serrature e robot cambiano davvero coi comandi (la chiave gira per un attimo: `locking`, `unlocking`, `opening`; il robot pulisce, va in pausa, torna alla base e dopo 9 s è in carica);
`switch.cancello_tieni_aperto` è il «tieni aperto» del cancello (stesso dispositivo); la lavastoviglie ha pausa, riprendi, sale e brillantante (come Home Connect);
lo storico di `climate.soggiorno` e `climate.cucina` ha la temperatura della stanza che scende o sale (per «ti porto a 23° in una mezz'ora»).
```bash
node tools/mock/shot.mjs sicurezza 390 844 cancello.png '[data-k="cancello:cover.cancello"]'
L=1 node tools/mock/shot.mjs clima 820 1180 clima.png '[data-k="clima:climate.cucina"]'
LS='{"mockEnt":"{\"lock.porta_ingresso\":[\"jammed\",{\"friendly_name\":\"Serratura ingresso\",\"supported_features\":1}]}"}' node tools/mock/shot.mjs sicurezza 390 844 bloccata.png '[data-k="porta:lock.porta_ingresso"]'
LS='{"nduja_oggetti":"0"}' node tools/mock/shot.mjs home 1280 900 pannelli.png      # «Pannelli di prima»
```

**Schede oggetto, parte 2** (0.7.56): `media_player.sonos_soggiorno` e `media_player.sonos_corridoio` sono uniti (`group_members`); `media_player.join` e `unjoin` cambiano davvero i gruppi
(chi si unisce suona quello che suona il gruppo). L'Apple TV ha `media_duration` e `media_position` (l'avanzamento sullo schermo). Ogni comando finisce in `window.mockSvc` del finto Home Assistant
(«dominio.servizio {dati} → {destinazione}»): dal frame della plancia si legge con `parent.mockSvc`. Le frasi si provano con `nduja_frasi` in `LS` (`{"off":["clima"],"avvisi":true}`);
per «38 minuti in anticipo» servono `nduja_appl` (il ciclo finito) e `nduja_apPrev` (la prima previsione).
```bash
node tools/mock/shot.mjs musica 1280 900 cassa.png '.mpa1t >> nth=0'
node tools/mock/shot.mjs media 390 844 tv.png '.md1tt'
LS='{"nduja_frasi":"{\"off\":[\"cancello\",\"clima\"]}"}' node tools/mock/shot.mjs home 1280 900 semplici.png
```


**Galleria e guida** (0.7.57): `galleria.mjs` rifà le immagini del README e della guida in `docs/galleria/` (tablet 1180×820 in tema scuro accanto al telefono 390×844 in tema chiaro, con le cornici disegnate, WebP); l'ora è ferma a mercoledì 25 novembre alle 11 (Natale il 12 dicembre sera).
Al posto del peperoncino di prova usa `cam-ingresso.svg`, `cam-garage.svg` e `mappa-robot.svg`. `guida.mjs` fa i disegni semplificati delle schermate di Home Assistant da `guida.html` (`#<scena>-it|en`: `marketplace`, `hacs`, `scarica`, `prerelease`, `riavvia`, `integrazione`, `apri`) in `docs/guida/`.
```bash
node tools/mock/galleria.mjs                 # tutte (circa 20 minuti)
node tools/mock/galleria.mjs home meteo      # solo alcune; RAW=1 salva anche i PNG dei due schermi
node tools/mock/guida.mjs riavvia
```

**Alexa** (0.7.60): Echo di `alexa_media` con il modello nel registro dei dispositivi — `echo_cucina` (Echo Dot, suona), `echo_show_soggiorno` (Echo Show 5, col nome
doppio «Echo Show  di Mario Echo Show di Mario»), `echo_show_8_cucina`, `echo_pop_corridoio` (muto), `echo_studio_soggiorno`, il gruppo `ovunque`, una Fire TV, Echo Auto,
`this_device` e `mario_s_ultimate_alexa` (non disponibile). Ci sono `notify.alexa_media` e i `notify.alexa_media_<nome>`; le chiamate finiscono in `window.mockSvc`.
`window.mockAlexa(id, frase)` fa «parlare ad Alexa» un Echo (last_called, last_called_timestamp, last_called_summary come Alexa Media Player); con `mockProvaAlexa` in `LS`
compare sopra la plancia il pulsante «🗣️ simula "Alexa"». `mockNoAlexaNotify`: niente `notify.alexa_media` (si usano quelli dei singoli Echo).
```bash
LS='{"mockProvaAlexa":"1"}' node tools/mock/shot.mjs alexa 1280 1100 alexa.png
```

**Copie di sicurezza** (0.7.63): `copie_*` come `copie.py`, salvate in `mockCopie`. Con `mockVersione` il finto Home Assistant dichiara quella versione:
cambiandola tra un caricamento e l'altro compare la copia «prima dell'aggiornamento». `mockCopiaGiorno()` fa la copia di ogni giorno,
`mockCopieOre(n)` sposta indietro le date delle copie. `casa_get` senza sezione restituisce tutte le sezioni. La connessione finta dichiara `haVersion`.
```bash
LS='{"mockVersione":"0.7.63-dev"}' node tools/mock/shot.mjs impostazioni 1280 900 copie.png '[data-act="cpApri"]'
```

**🛟 Backup di Home Assistant** (0.8.9, #15): `backup/config/info`, `backup/config/update`, `backup/agents/info`, `backup/info`, `backup/generate_with_automatic_settings`,
`backup/subscribe_events` (fasi e caricamento su ogni posizione) e `supervisor/api` GET `/addons`, come in Home Assistant 2026.11. `get_config` dichiara `components` (con `hassio`, salvo `core`).
`mockBackup` = `""` (Supervisor, questo Home Assistant + Google Drive + cartella di rete) | `nogdrive` | `core` (senza Supervisor) | `fallito` | `vecchio` (11 giorni) | `incorso`
| `nuovo` (backup automatici mai attivati) | `manca` (integrazione assente). `mockBackupKo`: «Fai un backup adesso» non riesce. Ogni `backup/config/update` finisce in `window.mockBackupLog`.
```bash
LS='{"mockBackup":"fallito"}' node tools/mock/shot.mjs impostazioni 1280 900 backup.png '[data-act="bkApri"]'
```

**Automazioni** (0.7.64): oltre a `automation.luci_giardino`, `raccolta`, `vecchia` e `irrigazione_serale` ci sono altre automazioni «fatte in Home Assistant» con la loro
configurazione (`AUTO_CFG` in `casa.js`: alcune si modificano nel costruttore, altre — modello, `time_pattern`, `choose`, script con variabili — si leggono soltanto),
stanze ed etichette («Sera», «Promemoria», «Sicurezza»), la cronologia finta (`trace/list`, `trace/get`, con una esecuzione fermata dalle condizioni e una con errore),
`execute_script` («Prova ora»), il telecomando IKEA con `event.telecomando_ikea_azione` e i suoi `device_automation/trigger/list`. Con `mockNoAdmin` la cronologia risponde
`unauthorized`; con `mockTante` = N ci sono N sensori e N/30 automazioni in più (velocità). La prova completa del costruttore e delle ricette:
```bash
node tools/mock/automazioni.mjs              # configurazioni attese, giro salva → riapri → salva, frasi, velocità
TANTE=3000 node tools/mock/automazioni.mjs   # con 3000 entità in più
```

**Velocità con tante entità** (0.7.65): con `mockTanteMix` le `mockTante` entità in più sono una casa grande più vera (sensori di ogni tipo, molti «diagnostici», porte, finestre,
movimento, prese, luci, una tapparella ogni 90, aggiornamenti, tracker e numeri), divise nelle stanze dal nome e su un dispositivo ogni 6 entità; senza, restano N sensori di luce come prima.
`velocita.mjs` misura il ridisegno di ogni pagina con la CPU rallentata (i risultati della 0.7.65 sono in `docs/sviluppo/VERSO-0.8.0.md`).
```bash
node tools/mock/velocita.mjs                          # tutte le pagine, 3000 entità in più, CPU 6×
PAGES=home,mappa RATE=4 node tools/mock/velocita.mjs
```

**Solo contatore e stazione meteo** (0.7.66): `mockCasa` può essere anche il **tipo di casa** invece dei dati delle sezioni (all'avvio va in `mockTipoCasa` e `mockCasa` torna `{}`; per avere anche le sezioni metti `mockTipoCasa` e `mockCasa` insieme):
- `contatore`: niente fotovoltaico né batteria, solo il contatore kWh di uno Shelly EM (`sensor.shelly_em_energia`) con 14 mesi di statistiche finte (ora, giorno, mese, 5 minuti), senza configurazione Energia e senza sensore di potenza (la potenza si stima);
- `contatore-w`: in più `sensor.shelly_em_potenza` (valore in `mockCntW`, predefinito 2650 W) e la configurazione Energia nel formato `flow_from` a 0,28 €/kWh;
- `stazione`: una Ecowitt GW2000 con i nomi veri dell'integrazione (pioggia del giorno, settimana, mese e anno, raffica massima, pressione relativa e assoluta, radiazione) e 7 giorni di storico e statistiche (piove da stamattina, ieri pomeriggio e 4 giorni fa; pressione in calo). `mockStazione` = `netatmo`, `davis`, `tempest`, `ambient`, `fineoffset` o `sparsi` mette al suo posto quella stazione. Anche la stazione di sempre della casa di prova (`sensor.stazione_meteo_*`) ha ora lo stesso storico finto.
```bash
ORA="2026-11-28T19:40" LS='{"mockCasa":"contatore"}' node tools/mock/shot.mjs energia 1280 3000 contatore.png
LS='{"mockCasa":"contatore-w","mockCntW":"3400"}' node tools/mock/shot.mjs energia 390 1100 rosso.png
LS='{"mockCasa":"stazione"}' node tools/mock/shot.mjs meteo 1280 2400 stazione.png
node tools/mock/contatore.mjs      # fasce F1/F2/F3 (feriali, sabato, domenica, festivi), fasce scelte a mano, lancetta, previsione della bolletta
node tools/mock/stazioni.mjs       # quali sensori trova la pagina Meteo per ogni stazione
ORA="2026-11-28T11:00" LS='{"mockCasa":"stazione"}' node tools/mock/html.mjs energia 1280 > energia.html   # HTML della pagina, per confrontare due versioni
ATTESA=6000 LS='{"mockCasa":"contatore","nduja_ssMin":"5","nduja_ssStile":"consumi"}' node tools/mock/attesa.mjs impostazioni 1280 800 ss.png '[data-act="ssProva"] >> nth=0'
LS='{"mockCasa":"contatore"}' PAGES=energia,meteo node tools/mock/velocita.mjs
LS='{"mockCasa":"stazione"}' node tools/mock/giro.mjs   # tutte le pagine del menu, 1280 e 390, scuro e chiaro: errori e pagine vuote
```

**Riassunto della casa** (0.7.67): `ai_task.gemini_finto` e `conversation.gemini_finto` sono un'IA finta (piattaforma `google_generative_ai_conversation`), `conversation.home_assistant`
è l'agente di Home Assistant (la plancia non lo usa mai), `input_text.riassunto_casa` ha già un testo con la data in fondo e `automation.riassunto_con_gemini` è «la tua automazione» per il modo
«Testo che hai già». `ai_task.generate_data` e `conversation.process` rispondono dopo 0,9 s (`mockIARitardo` in ms) con un testo di prova nella lingua delle istruzioni; ogni richiesta resta in
`window.mockIA` (console: `IA`). `mockIAErr` = `chiave` | `limite` | `vuoto` fa sbagliare l'IA; `mockNoAI` = nessuna IA; `mockNoAiTask` = solo l'agente (ripiego su `conversation.process`);
`mockNoServRiassunto` = Home Assistant non riavviato (manca `nduja_dashboard.salva_riassunto`, che negli altri casi scrive davvero la sezione `riassunto` dei dati della casa).
```bash
node tools/mock/riassunto.mjs /tmp/schermate     # 44 prove: richiesta, dati, blocco di 60 s, errori, senza IA, testo che hai già, automazione, voce
python3 tools/mock/riassunto_jinja.py            # disegna i modelli dell'automazione appena scritta (jinja2, come Home Assistant)
/tmp/hav/bin/python tools/mock/riassunto_ha.py -v   # con il Home Assistant vero (python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant): servizio, sensore, automazione
LS='{"mockIAErr":"chiave"}' node tools/mock/shot.mjs home 1280 900 errore.png '[data-act="rsAgg"]'
```

**Persone (0.8.2, #4)**: con `mockPersone` in `LS` ci sono tre persone in più, senza utente (`user_id`): **Giulia** fuori, col telefono che ha il GPS solo nell'attributo `gps` e due sensori «battery» sullo stesso dispositivo (la salute al 96% prima del livello vero, 41%; lo stato è «discharging»: niente ⚡); **Luca** fuori con un solo tracker del router (la scheda dice «distanza non disponibile»); **Sara** a casa per il router mentre il GPS, aggiornato dopo, la dà a circa 12 km (sotto «A casa» compare «📡 il GPS dice 12 km da casa»).

**Batteria ferma (0.8.8.2, #24)**: con `mockPersone` c'è anche **Paolo**, con due telefoni dell'app collegati: il vecchio (`iphone_di_paolo`, primo nell'elenco, batteria all'80% ferma da 4 giorni) e quello vero (`iphone_di_paolo_2`, 57% di un quarto d'ora fa). La scheda deve dire 57%. La batteria di Giulia è ferma da 3 ore: «41% · 3 h fa».
In modalità manuale le persone compaiono sempre, salvo quelle in `exclude`: in ✏️ Modifica la scheda Persone ha «Persone nascoste · Mostra».
```bash
LS='{"mockPersone":"1"}' node tools/mock/shot.mjs home 1280 1500 persone.png
LAYOUT='{"configured":true,"mode":"manual","include":[],"exclude":["person.marco"]}' LS='{"mockPersone":"1"}' node tools/mock/shot.mjs home 1280 1700 nascoste.png '[data-act="edToggle"]'
**Energia con i kWh «di oggi» e «del mese» (0.8.2, #3)**: `mockCasa` = `shelly-pro` è una casa senza fotovoltaico e senza contatore che cresce sempre: uno Shelly Pro 3EM generale (`sensor.shelly_pro_3em_energia_oggi`, si azzera a mezzanotte, `state_class: total` senza `last_reset`; `sensor.shelly_pro_3em_energia_mese`, si azzera il 1°, `total_increasing`; `sensor.shelly_pro_3em_potenza`)
e quattro prese con misuratore (`sensor.presa_<lavatrice|lavastoviglie|frigorifero|forno>_energia_oggi|_energia_mese|_potenza`, un dispositivo ciascuna), con 14 mesi di statistiche coerenti (come le fa Home Assistant: `state` = ultimo valore del periodo; con `total` senza `last_reset` l'azzeramento conta come consumo negativo).
La configurazione Energia ha i due sensori della casa in «consumo dalla rete» (prima della 0.8.2 Oggi e Mese venivano quasi doppi); `mockShellyPrefs` = `no` la toglie (si prova il riconoscimento da solo), `oggi` lascia solo quello di oggi; `mockShellyAnno` aggiunge `sensor.shelly_pro_3em_energia_anno` (`total` con `last_reset` al 1° gennaio).
Le scelte nuove stanno in `energy` dentro `mockLayout`: `kwhOggi`, `kwhMese`, `kwhAnno` (elenco di entità oppure `"none"`) ed `elettro` (sensori degli elettrodomestici).
```bash
ORA="2026-11-28T19:40" LS='{"mockCasa":"shelly-pro"}' node tools/mock/shot.mjs energia 1280 2600 shelly.png
LS='{"mockCasa":"shelly-pro","mockShellyPrefs":"no","mockLayout":"{\"configured\":true,\"mode\":\"auto\",\"energy\":{\"kwhOggi\":\"none\"}}"}' node tools/mock/shot.mjs energia 390 1400 tel.png '[data-act="enSensors"] >> nth=0'
**Raccolta e promemoria** (0.8.2, #5): `mockPromemoria` = nome di un Calendario locale di promemoria (`calendar.promemoria`, `local_calendar`; `"1"` = «Promemoria») con «Ritirare il pacco in posta», «Restituire il trapano a Paolo», «Chiamare il dentista» e «Compleanno di Fabio»: anche con un nome come «Raccolta» NON deve diventare la raccolta (niente «♻️ Stasera esponi 🗑️ Indifferenziato»), i suoi eventi restano nell'Agenda.
`mockRaccoltaMista` aggiunge al calendario della raccolta «Carta» domani e «Riunione di condominio»: la riunione resta nell'Agenda, la Carta va nella raccolta. La fonte della raccolta sta in `waste` dentro `mockLayout`: senza = ✨ automatico, `{"off":true}` = nessuna raccolta, `{"sensors":[…],"calendars":[…],"when":{…}}` = scelta a mano.

`mockImmondizia` (0.8.8.2, #24): un Calendario locale «immondizia» con un ritiro ogni giorno e «Olio esausto» (tipo sconosciuto: il calendario è misto e resta nell'Agenda), più «Compleanni». Nell'Agenda della Home non devono comparire i ritiri, ma «Olio esausto» e «Compleanno di Lucia» sì; nella pagina Calendario si vede tutto.
```bash
LS='{"mockPromemoria":"Raccolta","mockVia":"raccolta_differenziata"}' node tools/mock/shot.mjs impostazioni 390 844 tel.png '[data-act="rfEdit"]|[data-act="rfModo"][data-v="mano"]'
LS='{"mockRaccoltaMista":"1","mockVia":"^sensor\\.raccolta"}' node tools/mock/shot.mjs calendario 1280 1000 agenda.png '[data-act="calEdit"]'
**Telecamere: comandi e «✨ Cosa vede?»** (0.8.2, #1): `camera.arlo_cancello` è una Arlo finta (`platform: aarlo`, dispositivo `dev_arlo`, in Esterno) con sullo stesso dispositivo la luce notturna accesa (`light.arlo_cancello_luce_notturna`), il faretto, la sirena (`siren.arlo_cancello_sirena`, i comandi `siren.*` la accendono e spengono davvero), la privacy, il rilevamento del movimento e il riavvio (questi due «di configurazione»: spenti di partenza) e la pila («diagnostica»: mai tra i comandi).
`ai_task.gemini_finto` ora accetta gli allegati (`supported_features: 3`); con un'immagine `media-source://camera/…` allegata risponde con una descrizione inventata. `mockIANoAllegati` = l'IA non accetta immagini (il pulsante non c'è); valgono anche `mockNoAI`, `mockNoAiTask`, `mockIAErr`, `mockIARitardo`. Le scelte stanno in `telecamere` dentro `mockLayout`: `voci.<telecamera>.cmd` (`{ entity_id: true|false }`, solo le differenze dall'automatico), `ia`, `noIA`.
```bash
node tools/mock/telecamere.mjs /tmp/schermate     # icone, sirena col secondo tocco, Cosa vede?, errori, senza IA, ✏️, telefono
LS='{"mockIARitardo":"4000"}' node tools/mock/shot.mjs telecamere 1280 1100 vede.png '[data-act="camLive"][data-id="camera.arlo_cancello"]|[data-act="camVede"]'
**Fulmini** (0.8.2, #2): con `mockCasa` = `stazione` (Ecowitt) c'è anche un WH57 con i nomi dell'integrazione ecowitt — `sensor.gw2000a_lightning_strikes` (fulmini di oggi, `total_increasing`),
`sensor.gw2000a_lightning_strike_distance` (km) e `sensor.gw2000a_last_lightning_strike` (timestamp) — più `sensor.fulmini_totali`, un totale fatto a mano. `recorder/statistic_during_period` di questi
sensori dà i fulmini di oggi. `mockFulmini` = `lontano` (predefinito: 3 oggi, ultimo 12 minuti fa a 32 km, niente avviso), `vicino` (14 oggi, 6 minuti fa a 8 km: avviso «⚡ Fulmini a 8 km» in Home)
o `no` (niente sensore dei fulmini). Soglia, minuti e avviso spento stanno in `meteo.fulmini` (`km`, `min`, `avviso: false`) dentro `mockLayout`; i sensori scelti a mano in `meteo.sensori` (`fOggi`, `fTot`, `fDist`, `fUlt`).
Blitzortung si prova con `mockEnt` (`sensor.blitzortung_lightning_distance`, `_counter`, `_azimuth`: la direzione compare nella tessera).
```bash
LS='{"mockCasa":"stazione","mockFulmini":"vicino"}' node tools/mock/shot.mjs meteo 1280 1500 fulmini.png
LS='{"mockCasa":"stazione","mockFulmini":"vicino"}' node tools/mock/shot.mjs meteo 390 844 cfg.png '[data-act="mtCfg"]'
**Stufa a pellet e sanificazione** (0.8.2, #6), dati inventati: `switch.stufa_pellet` con `sensor.stufa_pellet_potenza` (presa Shelly in Soggiorno) e `sensor.livello_pellet` (Tasmota, 62%);
`mockStufa` = `spenta` | `accensione` | `funzione` (predefinito) | `spegnimento` sceglie la potenza di adesso e le ultime 3 ore della cronologia (`STUFA_W`), da cui la plancia ricava la fase.
`climate.stufa_taverna` è una stufa WiFi («Agua IOT», `aguaiot`) con `sensor.stufa_taverna_stato` («Work») e il pellet in kg sullo stesso dispositivo. Le stufe scelte a mano stanno in `stufe` dentro `mockLayout`.
La lavatrice e la lavastoviglie hanno cicli nella cronologia e nelle statistiche ogni 5 minuti della potenza (`ELETTRO_P`: uno ogni 31 ore e uno ogni 24 ore, più quello in corso);
il conteggio della sanificazione sta nella sezione `elettro` di `mockCasa` (`sanif.<id>` = `{ da, cicli, fino }`, date in ms). Le prove: `prova_stufa.mjs` (fasi, macchina a stati, presa, pellet in % e cm, cicli contati, Fatto e Annulla).
```bash
LS='{"mockStufa":"accensione"}' node tools/mock/shot.mjs clima 1280 1100 stufa.png
LS='{"mockEnt":"{\"sensor.livello_pellet\":[\"12\",{\"unit_of_measurement\":\"%\"}]}"}' node tools/mock/shot.mjs home 1280 1500 pellet.png
node tools/mock/prova_stufa.mjs
```

**Distacco dei carichi (0.8.3, #5)**: nella casa di prova ci sono `switch.stufetta_bagno` (con `sensor.stufetta_bagno_potenza`, 1180 W) e `switch.scaldabagno` (con `sensor.scaldabagno_potenza`, 1,2 kW) sullo stesso dispositivo, oltre a forno, lavatrice (a metà ciclo) e frigo.
`sensor.nduja_distacco_carichi` (piattaforma `nduja_dashboard`) e il servizio `nduja_dashboard.distacco` fanno come `distacco.py`: le prese staccate e il registro stanno nella sezione `distacco` di `mockCasa`.
`mockNoServDistacco` = Home Assistant non riavviato (la sezione dice «Riavvia Home Assistant»). L'automazione generata compare in console come `API POST /api/config/automation/config/nduja_distacco …`.
Con `mockTipoCasa` = `contatore-w` e `mockCntW` scegli la potenza della casa; per cambiarla al volo: `mockStato("sensor.shelly_em_potenza", "3600")`.
L'automazione vera si prova in un Home Assistant vero (va bene uno installato con pip in una cartella a parte): con prese finte (input_boolean + switch template) e la potenza
scritta a mano, controlla il ritardo, l'ordine di stacco, la lavatrice saltata a metà ciclo, il riattacco in ordine inverso dopo i minuti di margine e «riaccesa a mano».
```bash
LS='{"mockTipoCasa":"contatore-w","mockLayout":"{\"configured\":true,\"distacco\":{\"on\":true,\"carichi\":[{\"id\":\"switch.stufetta_bagno\"},{\"id\":\"switch.scaldabagno\"}]}}"}' node tools/mock/shot.mjs energia 1280 2200 distacco.png
```

**AstroWeather (0.8.3, #5)**: `weather.astroweather_backyard` e tre sensori (piattaforma `astroweather`, un solo dispositivo) con gli attributi veri dell'integrazione; le previsioni orarie hanno `condition` 0-100 (notte con le ore migliori tra le 21 e le 4).

`mockAstro` (0.8.8.2, #24) prova i casi difficili: `frazione` (nuvole per quota 0–1), `senzaquote`, `openmeteo` (nomi `cloud_cover_high`…), `sereno` (tutte a 0), `nonprev` (niente previsioni orarie), `nondisp` (meteo non disponibile), `soloSensori` (il meteo senza attributi: i valori arrivano dai sensori, alcuni con l'entity_id cambiato), `vuoto` (nessun valore).
```bash
LS='{"mockAstro":"soloSensori"}' ORA="2026-12-03T21:15" node tools/mock/shot.mjs meteo 1280 3000 astro.png
```
`mockNoAstro` li toglie. In Colpo d'occhio compare 🔭 in alto quando stanotte ci sono ore buone.

**Energia senza contatore della casa (0.8.4, #16)**: `mockCasa` = `prese` è una casa senza fotovoltaico e senza contatore della casa, con solo prese con misuratore: alcune danno i kWh «di sempre» (total_increasing, valori alti come 1834 kWh: `sensor.presa_soggiorno_energia`, lo Shelly Plus 1PM `sensor.shellyplus1pm_cantina_energy`, `sensor.presa_frigorifero_energia_totale`, `sensor.presa_studio_consumo_totale`), altre quelli «di oggi» e «del mese»; ogni presa ha il suo switch sullo stesso dispositivo. Prima della 0.8.4 lo Shelly 1PM diventava il contatore della casa e «soggiorno» (che contiene «oggi») faceva leggere 1834 kWh come consumo di oggi. Per provare un «di sempre» messo a mano in «kWh del mese»: `energy.kwhMese` dentro `mockLayout`.
```bash
ORA="2026-12-01T19:40" LS='{"mockCasa":"prese"}' node tools/mock/shot.mjs energia 1280 2400 prese.png
```

**Programmi dell'irrigazione (0.8.4, #5)**: le scelte stanno in `irrig` dentro `mockLayout` (`programmi`, `stagione`, `zcfg`, `piog`, `avvisi`, `acqua`, `esterna`). Il finto Home Assistant ha `sensor.nduja_irrigazione` e il servizio `nduja_dashboard.irrigazione` (registro, sospensione: come irrigazione.py; `mockNoServIrr` = Home Assistant non ancora riavviato), un sensore di pioggia `binary_sensor.sensore_pioggia` (`mockPiove` = piove), il pluviometro della stazione e la cronologia delle zone (ogni mattina alle 6, per i litri). `script.turn_on` sullo script dei programmi segna la partenza e apre la prima zona.
```bash
node tools/mock/irrigazione.mjs /tmp/irr          # scrive /tmp/nduja-irr-cfg.json (script e automazioni) e controlla la pagina
/tmp/hav/bin/python tools/mock/irrigazione_ha.py   # le fa girare nel Home Assistant vero: zone, pioggia, umidità, stagione, coda, avvisi (-lungo: anche la zona che non si apre, 45 s)
```

**0.8.5** (#7, #8, #9, #11, #12): `sensor.indicatore_muffa_lavanderia` è un «Mold Indicator» senza stanza (va in Lavanderia dal nome); nelle altre stanze il rischio muffa lo calcola la plancia.
Con `mockTaverna` c'è l'area Taverna con i sensori «T&H Taverna» senza stanza (vanno in Taverna dal nome, termometro compreso), una stazione Ecowitt senza stanza (`sensor.gw2000a_pm2_5` con il vento sullo stesso
dispositivo: va «Fuori») e `sensor.gw2000a_muffa_soggiorno` (muffa del Soggiorno dal nome). Con `mockDoppie` c'è l'area «soggiorno 2» (una lampada col suo dispositivo e un termometro con la stanza scelta a mano):
`config/device_registry/update`, `config/entity_registry/update` e `config/area_registry/delete` cambiano davvero il registro finto (`mockNoAreaDelete` = eliminazione rifiutata). Con `mockRoborock` c'è un Roborock S8
con le mappe come immagini (`image.*`, una per piano, e `select.roborock_s8_mappa_selezionata`) e la base «Roborock S8 Dock» come dispositivo a sé (`via_device_id`). Le dashboard di Lovelace di «Apri 'Nduja all'avvio»
stanno in `mockDash`; con il semplice `http.server` l'indirizzo `/api/nduja_dashboard/apri` risponde 404 e la scheda chiede di riavviare Home Assistant.
```bash
LS='{"mockTaverna":"1"}' node tools/mock/shot.mjs aria 1280 2300 aria.png
LS='{"mockDoppie":"1"}' node tools/mock/shot.mjs home 390 844 doppie.png '[data-act="edToggle"]|[data-act="stCoppia"]'
LS='{"mockRoborock":"1","nduja_oggetti":"0"}' node tools/mock/shot.mjs robot 1280 1600 robot.png
```
I comandi websocket di «Unisci», «Annulla», «Elimina stanza» e della dashboard «'Nduja» (crea, salva, togli), e l'indirizzo `/api/nduja_dashboard/apri`, si provano con il Home Assistant vero:
```bash
python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant   # una volta
/tmp/hav/bin/python tools/mock/stanze_ha.py
```

**0.8.6 · Meteo (#10)**: con una stazione (`mockCasa` = `stazione`, o la stazione di sempre) «Adesso» e «La mia stazione» sono una scheda sola (la casetta con la temperatura della stazione, il riepilogo sotto o sopra, le tessere della stazione al posto di quelle uguali del meteo, i grafici). Ordine e sezioni nascoste stanno in `meteo.ordine` e `meteo.nascoste` dentro `mockLayout` (chiavi `allerte`, `adesso`, `ore`, `giorni`, `sensori`, `radar`, `astro`), il riepilogo sopra la casetta in `meteo.riepilogo` = `"sopra"`.
```bash
LS='{"mockCasa":"stazione"}' node tools/mock/shot.mjs meteo 390 2600 tel.png '[data-act="edToggle"]|[data-act="mtRiep"]'
ANNULLA=1 node tools/mock/trascina.mjs meteo '.hc1[data-tri="ore"] .hct1 b' '.hc1[data-tri="adesso"] .hct1 b' mouse 1280 1000 meteo
```

**0.8.6 · codice per aprire gli accessi (#13)**: i comandi `nduja_dashboard/codice_*` fanno come `codice.py` (hash con sale, attese crescenti per utente dal terzo errore, avviso).
Lo stato sta in `mockCodiceDati` (`{ segreto: {sale, hash}, cfg: {on, solo, chiudi, sec}, tentativi, avviso }`: mai il codice in chiaro); `mockCodiceDemo` = un codice di prova messo all'avvio
(es. `"1234"`, acceso per tutti gli accessi), con `mockCodiceCfg` le scelte iniziali (es. `{"chiudi":true,"sec":0}`); `mockNoCodice` = Home Assistant non riavviato. Mario (`u1`) è amministratore, Anna (`mockNoAdmin`) no.
L'assistente finto capisce «apri il cancello» (lo apre Home Assistant, senza passare dalla plancia) e `assist_pipeline/run` accetta `end_stage: "stt"` e `start_stage: "intent"` con `input.text`.
```bash
LS='{"mockCodiceDemo":"1234"}' node tools/mock/shot.mjs sicurezza 390 844 tastierino.png '[data-act="acCmd"][data-id="cover.cancello"] >> nth=0'
node tools/mock/codice.mjs /tmp/codice          # 39 prove: Sicurezza, Home, scheda oggetto, Colpo d'occhio, finestre delle stanze, assistente scritto e a voce, attese, ⚙️ (nuovo, scelte, cambia, togli)
/tmp/hav/bin/python tools/mock/codice_ha.py     # con il Home Assistant vero: hash, attese per utente, «riavvio», chi può cambiare, azzera_codice
```

**0.8.6 · entità «tecniche» (#14)**: con `mockBrowserMod` ci sono sei browser registrati in browser_mod (`platform: browser_mod`, un dispositivo ciascuno, senza stanza: percorso, visibilità, utente, misure, tema scuro,
pila e ricarica, movimento, `light.<browser>_screen` e il lettore `media_player.<browser>`), un tablet a muro con Fully Kiosk nel corridoio (`fully_kiosk`: lettore, telecamera, schermo, salvaschermo, pulsanti e sensori
«diagnostici») e il telefono di Mario con tanti sensori dell'app (`mobile_app`). Nessuna di queste entità deve comparire nelle pagine, in modalità automatica e manuale, finché non la aggiungi con ＋.
```bash
LS='{"mockBrowserMod":"1"}' node tools/mock/shot.mjs musica 1280 900 musica.png
LAYOUT='{"configured":true,"mode":"manual","include":[]}' LS='{"mockBrowserMod":"1"}' node tools/mock/shot.mjs sicurezza 1280 900 manuale.png
```

**0.8.6 · badge delle stanze (#10)**: con `mockBadge` la cucina ha l'umidità di un igrometro senza `device_class` (solo «%») e un radar mmWave `occupancy` acceso, il corridoio l'umidità solo dal termostato
(`current_humidity`), il soggiorno un FP2 senza tipo («Presenza») e la lavanderia lo stato di un radar Zigbee2MQTT (`sensor.radar_lavanderia_presence_state` = `presence`). La presenza scelta a mano sta in
`sensors.<stanza>.pres` dentro `mockLayout` (entity_id o `"none"`), come `temp` e `hum`.
```bash
LS='{"mockBadge":"1"}' node tools/mock/shot.mjs home 1280 1300 stanze.png '[data-act="edToggle"]|[data-act="rmEdit"][data-id="cucina"]'
```

**0.8.6 · pagine nel menu (#13)**: in ✏️ Modifica ogni pagina del menu (barra laterale, barra in basso, «Altro») ha 🙈; quelle tolte stanno in `pages` dentro `mockLayout` (`{"caldaia": false}`) e compaiono in fondo al menu, con «👁 Mostra».
Le pagine vuote non sono nel menu nemmeno per l'amministratore (si aprono da ✨ Cosa puoi aggiungere): provalo con una casa quasi vuota, per esempio
`LS='{"mockVia":"^(?!zone\\.|sun\\.|person\\.mario$|light\\.soggiorno$)","mockNoCar":"1","mockNoCaldaia":"1","mockNoAria":"1"}'`.

**Raccolta creata dalla plancia** (0.8.7): il finto Home Assistant ha un motore dei calendari con le ripetizioni (RRULE settimanale con `INTERVAL`, `BYDAY`, `BYMONTH`, `UNTIL`),
i comandi `calendar/event/create|update|delete` (eccezioni con `recurrence_id`, «da qui in poi» con `THISANDFUTURE`), l'API REST `/api/calendars/<id>` (con `uid` e `recurrence_id`)
e il flusso del Calendario locale (`local_calendar`, campo `calendar_name`). `mockRaccolta` = `nessuna` (niente calendario né sensori della raccolta), `vuoto` (il calendario
«Raccolta Differenziata» c'è ma è vuoto), `pacchetto` (un testo per giorno, `input_text.rifiuto_lunedi` … `_domenica`); con `mockNoFlow` Home Assistant rifiuta il calendario (passi a mano).
I comandi del calendario compaiono in console come `CAL {…}`. `prova_raccolta.mjs` prova tutto da solo (procedura, modifica con «Annulla», eccezioni, pacchetto, calendario vuoto, rifiuto):
```bash
node tools/mock/prova_raccolta.mjs tutti /tmp/raccolta            # desktop, tema scuro
L=1 node tools/mock/prova_raccolta.mjs nuova /tmp/raccolta 390 844  # telefono, tema chiaro
```

**Badge in alto e riassunto** (0.8.8, #1 e #9): `alarm_control_panel.alarmo` (Alarmo, disinserito) e `alarm_control_panel.aarlo_base_arlo` (base Arlo, integrazione `aarlo`, «fuori casa»: è la modalità delle telecamere, come la dà hass-aarlo).
Con `mockAllarme2` (`1` = inserito fuori casa, oppure uno stato, es. `triggered`) c'è una seconda centrale, «Allarme garage». Con `mockPioggiaOre` = N il meteo è sereno e le previsioni ora per ora danno pioggia al 70% tra N ore;
con `mockDPC` arrivano le allerte della Protezione Civile come le dà l'integrazione DPC (sì/no senza attributi e livelli come colore). `tools/mock/prova_badge.mjs` prova tutto (badge, potenza con le soglie, prese staccate,
riassunto con domani e pioggia in arrivo, automazione degli orari con `riassunto_jinja.py`, tempi con 3000 entità).
```bash
node tools/mock/prova_badge.mjs /tmp/schermate
LS='{"mockAllarme2":"triggered","mockTipoCasa":"contatore-w","mockCntW":"3200"}' node tools/mock/shot.mjs home 390 844 tel.png
```

**0.8.9.1 · gruppo luci e browser_mod (#26)**: con `mockGiardino8` = `spente` | `una` | `tutte` l'Esterno ha 8 luci (quelle di sempre più dei faretti), tutte spente, una accesa
o tutte accese: per provare la tessera «gruppo luci» del Colpo d'occhio (`luci|a:esterno`), il tocco e la pressione lunga. Con `mockBrowserModNoReg` (insieme a `mockBrowserMod`)
i lettori di browser_mod non sono nel registro (come un'entità senza `unique_id`) e hanno solo l'attributo `type: "browser_mod"`. Il caso della modalità manuale con i lettori
di browser_mod in `include` (entrati con «Tutti» della configurazione guidata) si prova con `mockLayout`.
```bash
LS='{"mockGiardino8":"spente","mockCasa":"{\"colpo\":{\"rev\":1,\"dati\":{\"u1\":{\"t\":[{\"id\":\"g1\",\"k\":\"g\",\"x\":\"luci|a:esterno\",\"d\":\"m\",\"n\":\"Giardino\"}]}}}}"}' node tools/mock/shot.mjs colpo 390 844 colpo.png '[data-act="cdTap"][data-k="g1"]'
LAYOUT='{"configured":true,"mode":"manual","include":["media_player.echo_cucina","media_player.tablet_cucina"]}' LS='{"mockBrowserMod":"1"}' node tools/mock/shot.mjs musica 1280 900 musica.png
```

**Cronotermostato (0.8.10, #1)**: `climate.smarther_cucina` è un BTicino Smarther con l'integrazione Netatmo (`netatmo`, in modalità `auto`, preimpostazione `schedule`, `selected_schedule` «Inverno») e `select.casa` è la casa Netatmo con i programmi «Inverno» e «Settimana corta». `netatmo.set_schedule`, `climate.set_preset_mode`, `netatmo.set_preset_mode_with_end_datetime`, `netatmo.set_temperature_with_end_datetime` e `netatmo.clear_temperature_setting` cambiano lo Smarther finto; `climate.set_temperature` lo mette in `manual`, come l'integrazione vera. Il programma settimanale di 'Nduja sta in `crono` dentro `mockLayout` (`{ "climate.x": { on, liv: {c,e,n}, g: [7 × 48 lettere c|e|n], pres, vac, fino } }`).
```bash
node tools/mock/crono.mjs /tmp/crono               # 58 prove: griglia, fasce, copia, modelli, salvataggio, automazione, vacanza, «fino alle», Netatmo, sola lettura; scrive /tmp/nduja-crono-cfg.json
/tmp/hav/bin/python tools/mock/crono_ha.py         # l'automazione nel Home Assistant vero (Europe/Rome): fasce, presenza, termostato spento, eccezioni, trigger (serve anche freezegun)
```

**«✨ Cosa vede?» con una foto nuova e diretta Arlo ferma (0.8.11, #17 e #1)**: `camera.arlo_cancello` (hass-aarlo finto) parte con l'ultima foto salvata al movimento di due giorni fa (`cam-arlo-vecchia.svg`, attributo `image_source`);
`get_services` ha `aarlo.camera_request_snapshot`/`camera_start_stream` (`mockArloNoSvc` li toglie). L'istantanea passa per «taking snapshot» e dopo 1,8 s dà `cam-arlo-nuova.svg`; con `mockArloScatto` = `no` la telecamera non risponde (avviso «foto di …»).
`nduja_dashboard/cam_foto` e `cam_foto_scelta` fanno come `telecamere.py` (le foto stanno in `window.mockCamFoto`); `mockNoCamFoto` = Home Assistant non riavviato (si torna a `media-source://camera/…`), `mockNoMedia` = niente cartella dei media.
Le scelte stanno in `telecamere` dentro `mockLayout`: `dopo` (`""` chiedi, `tieni`, `mai`), `pulisciOre`, `voci.<telecamera>.ia` (`anteprima`). Diretta: `mockArloMov` = N → N secondi dopo l'apertura l'Arlo passa a `recording` per `mockArloRec` secondi (14)
e la sua diretta si ferma sull'ultimo fotogramma; `window.mockCamFerma = true` ferma le altre dirette; `window.mockArloLog` conserva gli stati.
```bash
node tools/mock/telecamere.mjs /tmp/schermate        # comandi, «Cosa vede?» con istantanea, foto nei media, Tieni
LS='{"mockArloScatto":"no"}' node tools/mock/shot.mjs telecamere 1280 1100 vecchia.png '[data-act="camLive"][data-id="camera.arlo_cancello"]|[data-act="camVede"]'
/tmp/hav/bin/python tools/mock/telecamere_ha.py     # telecamere.py nel Home Assistant vero: nomi, path traversal, tieni/butta, pulizia, media_source
```

**Misure di schede e riquadri** (0.8.12): `tools/mock/misure.mjs` apre una pagina, entra in ✏️ Modifica, tocca, trascina (mouse o dito, anche di lato) e stampa le scelte salvate.
```bash
node tools/mock/misure.mjs clima 1280 1000 'edit|click:.rqb1|layout|shot:clima.png'
node tools/mock/misure.mjs home 1280 900 'edit|dito:[data-tri="persone"]>.hct1~>[data-tri="avvisi"]>.hct1@prima|layout'
```

**Carburante** (0.8.13): Fuel Prices Italy con due voci, «Prezzi carburante (5 km)» (posizione di casa: benzina self col massimo e il servito, gasolio self) e «Lavoro»
(rinominata dall'utente, centro della ricerca altrove, gasolio self col minimo rinominato `sensor.gasolio_vicino_ufficio`: si riconosce dalla chiave di traduzione `tk`).
Distributori inventati come i dati del MIMIT (maiuscolo, «gestore (marchio)», distanze vere dal centro), storico di 7 giorni negli attributi e statistiche di 30 giorni.
`config_entries/get` dà i titoli delle voci. Con `mockNoCarburante` in `LS` l'integrazione non c'è; `mockEnt` cambia o toglie anche queste entità.
```bash
LS='{"nduja_cbZona":"dev_fuel_lavoro"}' node tools/mock/shot.mjs carburante 1280 1300 carburante.png
```

**Integrazioni consigliate** (0.8.14, `integrazioni.js`): `mockSenzaFacoltative` toglie le entità delle integrazioni facoltative (Team Tracker e Calcio Live,
F1 Sensor, Alexa, AstroWeather, Music Assistant, IA, allerte meteo); con `mockNoCarburante` e `mockBackup = "core"` mancano anche carburante e backup fuori casa.
`config_entries/get` senza dominio risponde con una voce per ogni integrazione delle entità finte. `mockRobotXiaomi` = modello (`dreame.vacuum.p2009`,
`roborock.vacuum.a15`, `viomi.vacuum.v8`): Ambrogio collegato con l'integrazione Xiaomi e senza mappa. `mockAggNduja`: aggiornamento di 'Nduja 0.8.12 → 0.8.14
(Novità con le integrazioni che mancano). `mockSoloImmondizia` (con `mockImmondizia`): l'unico calendario scrivibile è «immondizia» (#24).
```bash
node tools/mock/integrazioni.mjs /tmp      # avviso nella Home e «Ho visto», robot, backup, Novità, «Nuovo evento»
LS='{"mockSenzaFacoltative":"1","mockNoCarburante":"1","mockBackup":"core"}' node tools/mock/shot.mjs aggiungi 1280 2600 aggiungi.png
```

**Elettrodomestici e condizionatori «vivi»** (0.8.15): la lavatrice ha anche l'app Samsung finta (dispositivo `dev_samsung_lav`, nomi come SmartThings in italiano): `sensor.lavatrice_samsung_avanzamento` (la fase, con le opzioni vere), `…_avanzamento_percentuale`, temperatura, centrifuga, risciacqui e programma («1c», da non mostrare). `mockLavFase` = valore della fase (`weightsensing`, `wash`, `rinse`, `spin`, `finish`, `delaywash`…), `mockLavPct` = %, `mockLavGiro` = le fasi cambiano da sole ogni 4 s. Asciugatrice e lavastoviglie sono solo su presa (fase stimata): cambia la potenza con `mockEnt` (asciugatrice 1900 W = asciugatura, 180 W dopo = raffreddamento; lavastoviglie 1450 W = scalda, 150 W dopo due riscaldamenti = asciugatura). Le statistiche orarie della potenza coprono 400 giorni (cicli del mese e dell'anno).
`climate.cucina` (senza `hvac_action`) è su un dispositivo con `sensor.split_cucina_potenza` (780 W) e `sensor.split_cucina_energia` (statistiche ora, giorno, mese); `climate.soggiorno` ha l'oscillazione accesa. In pausa stimata: `mockEnt` con `climate.cucina` a 21,5° e 21° scelti.
```bash
LS='{"mockLavFase":"spin","mockLavPct":"81"}' node tools/mock/shot.mjs elettrodomestici 1280 1500 fase.png
node tools/mock/shot.mjs clima 820 1180 split.png '[data-k="clima:climate.cucina"]'
```

**🎬 Film e TV** (0.8.16): Jellyfin finto in `custom_components/nduja_dashboard/frontend/esempio/jellyfin.js` (16 film, 3 serie con episodi, 6 canali, locandine SVG disegnate al volo,
i lettori Jellyfin «Samsung Smart TV» (chiuso, si apre quando la TV soggiorno passa alla sorgente «Jellyfin»), «Telefono di Anna» e «Chrome» (sessione fantasma), qBittorrent).
Scelte: `mockNoJF`, `mockNoJfTv`, `mockNoQb`, `mockJfGioca` (episodio già in riproduzione), `mockJfErr` = `spento` | `token`, `mockJfLento` = ms, `mockJfApre` = ms prima che Jellyfin si apra sulla TV.
```bash
node tools/mock/film.mjs /tmp 1280          # serie → «Sulla TV», in riproduzione, Home, TV in diretta, Download, ✏️, errori, senza Jellyfin
/tmp/hav/bin/python tools/mock/jellyfin_ha.py   # il backend (jellyfin.py) con il Home Assistant vero e un finto server Jellyfin
```

**🟢 Emby** (0.8.42): `mockEmby` = `1` (solo Emby, collegato) | `2` (Jellyfin ed Emby insieme) | `proposta` (non collegato, ma nella configurazione YAML di Home Assistant) | `vuoto` (non collegato).
Sessioni finte: «Telefono di Marco» sempre, «Samsung TV soggiorno» quando la TV soggiorno passa alla sorgente «Emby» (`mockEmbyApre` = ms, `mockEmbyAperta` = già aperta),
`mockEmbyGioca` = la TV sta già guardando un episodio. Nel collegamento finto una chiave con «sbagliata» dà `jf_token`, un indirizzo con `:8097` dà `jf_spento`. `window.mockEmbyLog` = play e comandi mandati.
```bash
node tools/mock/emby.mjs /tmp 1280            # solo Emby, Emby da collegare, proposta da Home Assistant, Jellyfin ed Emby insieme
/tmp/hav/bin/python tools/mock/emby_ha.py     # il backend con il Home Assistant vero e un finto server Emby
```

**🧪 Casa 3D** (Laboratorio, 0.8.17): il disegno sta in `mockCasa3d` (`{ rev, dati }`), le planimetrie caricate restano in memoria.
`mockCasa3dDemo` = la casa di esempio già disegnata sopra `esempio/planimetria.svg` (7 stanze, porte e finestre, due sensori aperti);
`mockNoCasa3d` = Home Assistant non ancora riavviato dopo l'aggiornamento. La prova completa (Laboratorio spento senza file scaricati,
7 tocchi, planimetria, scala, stanze, muri, porte, sposta, cancella, annulla, vista, Mappa 2D, dito e lente):
```bash
node tools/mock/casa3d.mjs /tmp/casa3d tutti        # anche: spento | demo | mappa | tocco (con W=390); L=1 tema chiaro
/tmp/hav/bin/python tools/mock/casa3d_ha.py         # backend con il Home Assistant vero (permessi, file, pulizia)
```
**🧪 Casa 3D · parte 2** (0.8.18): la casa in 3D sulla casa di esempio (`mockCasa3dDemo`): modello, luci vere, icone, porte che si aprono col sensore
(`mockStati` su `binary_sensor.porta_ingresso`), gesti, viste, riquadri, livelli (anche la discesa automatica sotto i 30 fps, con `simulaFps`),
✏️ «💡 Icone 3D», tapparella collegata, uscita dalla pagina. `SOLE="35,210"` = altezza e direzione del sole (altrimenti l'ora vera).
```bash
SOLE=30,200 node tools/mock/casa3d_3d.mjs /tmp/c3 tutti   # anche: foto | gif (GIF della rotazione) | dito (con W=390: un dito, due dita, tocco lungo)
```
**🧪 Casa 3D · parte 3** (0.8.19): i mobili. La casa di esempio (`mockCasa3dDemo`) è arredata stanza per stanza (46 mobili, `mobili` in `CASA3D_DEMO`
di `esempio/casa.js`: TV del soggiorno collegata a `media_player.tv_soggiorno`, lampada a `light.lampada_soggiorno`, lavatrice e asciugatrice agli
elettrodomestici `lavatrice` e `asciugatrice`). La prova trascina dal pannello sulla pianta e sul 3D, controlla l'appoggio ai muri, la maniglia,
misure, materiale, duplica, elimina, ↶, sovrapposizioni, collegamenti proposti, schermo, paralume e cestello (`mockStati`).
```bash
node tools/mock/casa3d_mobili.mjs /tmp/cm tutti            # anche: foto | dito (con W=390 H=844: tocco per posare, tocco lungo per trascinare); L=1 tema chiaro
```
**🧪 Casa 3D · parte 4** (0.8.20): bozza automatica, più piani, scale, rifiniture. Con `mockPiani` la casa di esempio ha due piani: al piano terra
una scala a L nello studio, al primo piano camere, bagno, disimpegno con il buco della scala e un terrazzo con la ringhiera. `mockCasa3dSoloImg`
(con `mockCasa3dDemo`) = solo la planimetria con la scala, per la bozza. L'IA finta (`ai_task.gemini_finto`, comando `nduja_dashboard/casa3d_ia`)
«legge» `esempio/planimetria.svg` e risponde un JSON con qualche centimetro di errore e i nomi in maiuscolo; `mockIABozza` = `rotta` (niente JSON),
`vuota`, `pixel` (coordinate in pixel invece che in millesimi), `lenta`, `chiave` (chiave scaduta). Le copie finte contengono anche il disegno.
```bash
node tools/mock/casa3d_piani.mjs /tmp/c3p tutti          # anche: ia | linee | piani | scale | foto | copie (separati da virgole); L=1 tema chiaro
W=390 H=844 node tools/mock/casa3d_piani.mjs /tmp/c3p dito
/tmp/hav/bin/python tools/mock/casa3d_ia_ha.py          # backend con Home Assistant vero: casa3d_ia (media, errori) e copie con il disegno
```
**🧪 Casa 3D · sottotetto** (0.8.20.3): con `mockPiani` e `mockSottotetto` c'è un terzo piano «Sottotetto» (tetto a padiglione al 40%, muretti da 1 m):
studio, soffitta e ripostiglio sopra le stanze chiuse del primo piano, tre lucernari (`binary_sensor.lucernario_studio` aperto), un mobile sotto il tetto
troppo alto (bordo rosso) e una libreria sotto il tetto; nel corridoio del primo piano la botola con la scala retrattile e nel guardaroba il mobile
con lavatrice e asciugatrice affiancate (`lav_affiancate`, collegato a «lavatrice» in funzione e «asciugatrice» ferma).
```bash
node tools/mock/casa3d_sottotetto.mjs /tmp/c3s tutti      # anche: pianta | lucernari | mobili | botola | tre | completa (separati da virgole); L=1 tema chiaro; W=390 H=844
```
**🧪 Casa 3D · scorrevoli, archi, luci e termosifoni** (0.8.20.9): sulla casa di esempio una porta scorrevole (legno → vetro, col sensore finto
`binary_sensor.porta_cucina` che la apre) tra cucina e lavanderia, un arco tra cucina e corridoio, il catalogo con 💡 Luci e 🔥 Riscaldamento, il termoarredo
collegato a `climate.termostato_corridoio` (scalda) e il termosifone a `climate.radiatore_lavanderia` (fermo, poi parte), consolle trucco e armadio a muro.
```bash
node tools/mock/casa3d_porte.mjs /tmp/cp                  # L=1 tema chiaro
```

**🍳 Cucina con Mealie** (0.8.21): il Mealie finto sta in `frontend/esempio/mealie.js` (15 ricette inventate, piano pasti di 7 giorni con qualche buco,
foto disegnate al volo; la «Torta di mele» ha una foto che non si apre, la «Frittata» nessuna foto). Scelte in `LS`: `mockNoMealie` (niente Mealie),
`mockMealieCmd` = `no` (Home Assistant non riavviato: niente `mealie_info` né foto), `mockMealieErr` = `spento`, `mockMealieNoRandom`, `mockMealieDue`
(due voci di Mealie), `mockMealieLista` (anche `todo.mealie_spesa`), `mockMealieVuoto` (menu vuoto), `mockMealieLento` (ms di attesa). Le chiamate compaiono come `MEALIE`.
```bash
node tools/mock/cucina.mjs /tmp/cucina          # prova completa con le schermate (telefono, tablet, desktop, chiaro e scuro)
/tmp/hav/bin/python tools/mock/mealie_ha.py     # mealie.py con il Home Assistant vero: voci, foto firmate, token che non esce
```

**Arlo con Eisenberg** (0.8.21, #38): con `mockEisenberg` in `LS` ci sono `camera.arlo_vialetto` (Eisenberg, foto nuova 3 s dopo lo scatto),
`camera.arlo_retro` (in standby: lo scatto fallisce come in Eisenberg) e `camera.arlo_portico` (integrazione sconosciuta, produttore Arlo, solo pulsante «Snapshot»).
`mockEisNoSvc` toglie il servizio `eisenberg.snapshot`, `mockEisRitardo` = secondi prima della foto nuova. Prova: `node tools/mock/eisenberg.mjs /tmp/eis`.

**Riassunto ogni ora** (0.8.21): `tools/mock/riassunto.mjs` (parte 13) scrive l'automazione con «ogni ora» in `/tmp/nduja-riassunto-aut-ora.json`;
`/tmp/hav/bin/python tools/mock/riassunto_ora_ha.py` la fa controllare a Home Assistant e ne valuta le condizioni ora per ora.

**🅿 Garage con la telecamera e 📢 Annunci** (0.8.23): `cover.garage` (aperta) con `camera.garage` e l'IA finta; il servizio finto `nduja_dashboard.controlla_garage`
risponde come garage.py (`mockGarageIA` = `chiusa` predefinita, `aperta`, `boh`, `errore`; `mockNoServGarage`: Home Assistant non ancora riavviato).
Per gli annunci due motori `tts.*` (`mockNoTTS` li toglie) e `mockNoEcho` toglie gli Echo (resta la pagina «Annunci» con Google e Sonos).
```bash
node tools/mock/garage.mjs /tmp/schermate        # plancia: impostazioni, automazione, esiti, avvisi
node tools/mock/annunci.mjs /tmp/schermate       # plancia: invio misto, volume giorno/notte, messaggi a orario
/tmp/hav/bin/python tools/mock/garage_ha.py      # Home Assistant vero: servizio e automazione del garage
/tmp/hav/bin/python tools/mock/annunci_ha.py     # Home Assistant vero: automazioni del volume e dei messaggi
```

**Energia 0.8.25: bolletta vera, mesi passati, resoconto, bolletta letta dall'IA** — il finto Home Assistant risponde anche a `nduja_dashboard/energia_mesi`,
`resoconto_destinatari`, `resoconto_manda` e `bolletta_ia` come `energia.py`: i kWh dei mesi passati vengono dalle ore finte di `kwhOra` (14 mesi, i più vecchi
a metà), i conti da `js/bollettacalc.js` (gli stessi di `energia.py`, controllati da `bolletta_calc.mjs`). Scelte di prova in `LS`: `mockSmtp` (c'è una mail SMTP
`notify.mail_casa`), `mockER` (Energy Report installato, con il costo del mese e la previsione), `mockBolPdf` = `no` (l'IA non legge i PDF), `mockBolLetta` =
`fasce` | `vuota` | `rotta` (risposta dell'IA per fascia, vuota o con errore), `mockNoEnergiaPy` (Home Assistant non riavviato). `window.mockResoconto` e
`window.mockBolletta` registrano cosa è stato mandato. `mockNoZigbee` toglie anche la valvola ZHA dell'irrigazione (niente Zigbee in casa).
```bash
node tools/mock/bolletta.mjs                       # scontrino, voci, leggi la bolletta, mesi passati e CSV, resoconto, Energy Report, come averla (screenshot in /tmp/sh)
TZ=Europe/Rome node tools/mock/bolletta_calc.mjs   # i conti della plancia e di energia.py danno le stesse cifre (300 casi a caso) e le stesse fasce per un anno
/tmp/hav/bin/python tools/mock/energia_ha.py       # energia.py con il Home Assistant vero: recorder, contatore azzerato, fasce, resoconto con notify finto, IA finta
node tools/mock/casa3d_rialzo.mjs /tmp/c3r          # 🏠 Casa 3D rialzata da terra: rialzo 0 come prima, 50 cm con zoccolo, giardino giù, gradini da terra
node tools/mock/casa3d_0849.mjs /tmp/c49      # 🏠 0.8.49 (#54): «Da terra» per tutti, 🔊 audio collegato, 🌬️ VMC, LED verticale, pavimenti col verso, lamelle della pergola, 🔥 pavimento che scalda, 〰 arco del sole; L=1, W=390 H=844
```

**👔 Ore di lavoro** (0.8.27): con `mockLavoro` in `LS` Mario (orario fisso, l'utente di prova) e Anna (a turni) hanno il lavoro acceso e due settimane di entrate e uscite
finte (un giorno senza presenza, due con lo straordinario, una correzione a mano, ferie più avanti); `mockLavoro: "spento"` mostra «Attiva». Con `mockNoAdmin` l'utente è Anna:
vede solo le sue ore. `lavoro_get`, `lavoro_cambia` e `lavoro_imposta` cambiano davvero il registro finto (in `mockCasa.lavoro`). La parte di Home Assistant si prova con `lavoro_ha.py`.
```bash
LS='{"mockLavoro":"1"}' node tools/mock/shot.mjs home 390 844 lavoro.png '.ps2[data-id="person.mario"]|.lv1k [data-act=lvReg]'
node tools/mock/lavoro.mjs /tmp        # aggiunge voci a mano, CSV, assenze
/tmp/hav/bin/python tools/mock/lavoro_ha.py
```

**0.8.30 · caldaia dal termostato (#25, #24) e alba + tramonto (#25)**: con `mockNoCaldaia` la pagina Caldaia è «dal termostato» con `climate.termostato_corridoio` (scalda),
`climate.radiatore_lavanderia` (a riposo) e `climate.smarther_cucina` (scalda, Netatmo); la cronologia di `hvac_action` degli ultimi 7 giorni è inventata (mattina e sera a cicli).
A riposo: `mockEnt` con `"hvac_action":"idle"`; senza hvac_action: `"hvac_action":null`. Le scelte stanno in `caldaia` dentro `mockLayout`: `impianto` (`"pav"`), `cronoDove`
(`caldaia|clima|tutti`), `termo` (elenco), `daTermo` (`false` = pagina spenta). Alba e tramonto insieme: `node tools/mock/automazioni.mjs` (configurazioni con `id` e `choose`, rilettura).
```bash
node tools/mock/caldaia_termo.mjs /tmp/caldaia     # 21 prove: dal termostato, a riposo, senza hvac_action, pavimento, cronotermostato Caldaia/Clima, termostati scelti, pagina spenta e rimessa, caldaia collegata come prima
LS='{"mockNoCaldaia":"1"}' LAYOUT='{"configured":true,"caldaia":{"impianto":"pav"}}' node tools/mock/shot.mjs caldaia 1280 1100 pav.png
```

**0.8.31 · 🏠 Casa vuota: 👣 «si avvicina» e «sta arrivando», 🚪 resoconto quando uscite tutti, 🚨 movimento con l'allarme inserito (#1, #25)**: i servizi finti
`nduja_dashboard.foto_movimento` e `scelta_movimento` rispondono come `movimento.py` (pausa per sensore, foto nei media, descrizione dell'IA finta: `mockMovIA` =
`gatto` predefinita, `persona`, `errore`; `mockNoServMov`: Home Assistant non ancora riavviato). Con `mockMovimento` in `LS` ci sono già due foto da guardare
(una con la telecamera, una solo testo); `window.mockMov(sensore, telecamera)` fa scattare un movimento come l'automazione. La foto finta è `cam-movimento.svg`.
```bash
node tools/mock/casavuota.mjs /tmp/cv            # plancia: distanze, ✏️ della persona, resoconto, movimento, Tieni/Butta, Home (scrive le automazioni in /tmp/nduja-*-aut.json)
/tmp/hav/bin/python tools/mock/casavuota_ha.py   # Home Assistant vero: movimento.py e le tre automazioni che partono davvero
LS='{"mockMovimento":"1"}' node tools/mock/shot.mjs home 1280 1000 movimento.png
```

**0.8.32** (`tools/mock/v0832.mjs`): `mockVuote` svuota calendari, lista della spesa e scadenze (per «Nascondi le schede vuote»); `mockPacchi` aggiunge i sensori finti
di Mail and Packages (Amazon 1, DHL 1, UPS 0); `sensor.nduja_sanificazione` segue `elettro.dovute` dei dati della casa come sensor.py. La foto della casa col meteo:
`{"home":{"foto":{"file":"demo.svg","saluto":true}}}` in `mockLayout` usa `esempio/foto-casa.svg` (una casa disegnata, inventata); le foto caricate restano in memoria.
La chat finta conosce anche `chat_pulisci`, `chat_scheda` e `chat_regole`.
```bash
node tools/mock/v0832.mjs /tmp/v0832        # L=1 per il tema chiaro
```

**0.8.36 · 🏠 Casa 3D per tutti (#45)**: sulla casa di esempio (`mockCasa3dDemo`, con `mockPiani` per i due piani) la lampada da terra è collegata a
`light.lampada_soggiorno` e il mobile TV a `media_player.tv_soggiorno`: nel 3D niente pulsante sopra, il tocco li comanda (`SVC` di `light.toggle`, l'evento
`hass-more-info` col tocco lungo). `copie_crea` scrive in console `COPIA chiesta <motivo>` (anche quando la copia è uguale all'ultima).
```bash
node tools/mock/casa3d_sposta.mjs /tmp/c3sp tutti   # anche: icone | scala | sposta | foto (separati da virgole); L=1 tema chiaro; W=390 H=844
```

**Un avviso una volta sola** (0.8.44, #51 #58): `node tools/mock/avvisi_una_volta.mjs` scrive l'automazione «'Nduja · avvisi sul telefono» con funzioni
accese e spente e controlla trigger id, entità, «non disponibile» e il servizio `nduja_dashboard.avviso_nuovo` (con `mockNoServAvvisi` in `LS` il servizio
non c'è, come prima del riavvio di Home Assistant). `node tools/mock/squadra_avvisi.mjs` fa lo stesso per «'Nduja · squadra».

**La stessa TV da più integrazioni** (0.8.51, `esempio/tvdoppie.js`): con `mockTv` = `1` in `LS` c'è «TV sala prove» vista da Android TV Remote, ADB (nascosto), Cast, Jellyfin e
Music Assistant, più due TV gemelle in stanze diverse, una solo Cast e una dubbia; il telecomando non riesce ad aprire le app, ADB sì (`mockTv` = `apre`: ci riesce anche il telecomando).
`mockTvNoAdb` toglie ADB, `mockTvSola` lascia una TV senza doppioni. `node tools/mock/v0851.mjs [cartella]` (L=1 tema chiaro) prova tutto.

**Ricambio d'aria guidato** (0.8.55): `mockRicambio` in `LS` = `1`, `proposta`, `aperta`, `chiudi`, `passante`, `meta`, `esiti`, `umido`, `piove`, `fermo`, `riavvia` (`frontend/esempio/ricambio.js`);
`mockNoTelegram` toglie le chat. Prova della plancia: `node tools/mock/ricambio.mjs`; del motore, con il Home Assistant vero: `tools/mock/ricambio_ha.py`.
