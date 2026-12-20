# 🎙️ 'Nduja a voce — idee (NON programmato)
Scritto il 20 dicembre 2026 su richiesta di Giovanni dopo aver visto la beta di un assistente vocale per Home Assistant. Da discutere insieme **dopo il 27 dicembre**, quando finiscono le versioni già programmate. Prendiamo solo idee, niente codice o grafica di altri.

## L'obiettivo
Parlare alla casa in ogni stanza come a una persona: la casa capisce **chi** parla e **dove**, risponde con la voce, e usa il cervello che 'Nduja ha già (assistente con regole, memoria, comandi delicati con conferma).

## I pezzi
1. **Orecchie nelle stanze (satelliti).** Si usa quello che Home Assistant sa già fare (Assist + Wyoming/ESPHome): Home Assistant Voice PE, ESP32-S3 con microfono, ReSpeaker, o un vecchio tablet/telefono. Ogni satellite ha la sua **area** in HA, così «accendi la luce» accende quella della stanza. 'Nduja aggiunge una pagina «🎙️ Voce» che li elenca, dice in che stanza sono, se sono online, e guida a collegarne uno nuovo.
2. **Cervello.** L'agente di conversazione è quello dell'assistente di 'Nduja (già esiste): stessa memoria, stesse regole, stessa conferma per serrature/cancelli/allarme. Comandi semplici («accendi», «spegni», «che temperatura c'è») risolti in locale senza IA esterna; il resto all'IA scelta dall'utente.
3. **Voce in locale.** Riconoscimento (Whisper / faster-whisper, meglio con accelerazione Intel OpenVINO) e sintesi (Piper, voci italiane) su un PC di casa abbastanza potente. Per Giovanni: il GMKtec K17 (Core Ultra 5 226V), insieme a Frigate. Il Celeron N4000 è troppo lento per il riconoscimento. Chi non ha un PC potente usa il cloud (Nabu Casa o altro): 'Nduja deve funzionare in entrambi i casi.
4. **Chi parla.** La parte nuova davvero: riconoscere la voce di ogni persona della famiglia (impronta vocale registrata dalla pagina Voce, salvata in casa). Serve per: permessi (i bambini non aprono il cancello), preferenze («la mia musica», «la mia sveglia»), promemoria per persona. Da verificare: quanto è affidabile e quanto pesa su CPU; serve un fallback («Chi sei?») quando non è sicuro.
5. **Parola di attivazione personale.** openWakeWord sul satellite o sul PC; eventualmente una parola per casa («Ehi 'Nduja»).
6. **Risposte proattive.** La casa parla quando serve: citofono, pioggia con finestre aperte, lavatrice finita, allarme. Sullo speaker della stanza dove c'è qualcuno (presenza), non in tutta la casa; silenzio di notte.
7. **Dappertutto uguale.** Stessa conversazione a voce, dall'app Nduja Casa (iPhone, Watch, CarPlay), da Telegram e dalla plancia.

## Domande aperte per Giovanni
- Quali satelliti comprare per primi (quante stanze)?
- Voce solo locale o anche cloud come riserva?
- Riconoscere chi parla è indispensabile da subito o si può fare in un secondo tempo?
- Nome e parola di attivazione.

## Come lo divideremmo (ipotesi)
1. Pagina «🎙️ Voce» + satelliti per stanza collegati all'assistente di 'Nduja (usa quello che c'è in HA).
2. Voce locale sul K17 (Whisper + Piper) e guida per chi vuole farlo a casa sua.
3. Risposte proattive nella stanza giusta.
4. Riconoscimento di chi parla e permessi per persona.

Nessuna attività programmata: si decide insieme.

## Idee in più dal manuale di un prodotto simile (20 dicembre, solo idee, niente codice)
1. **Ruoli e permessi, anche a tempo**: amministratore, familiare, ospite, bambino; «dai a Luca il cancello fino a domenica», bambini che non comandano serrature e allarme. Serve anche all'app con più persone (0.25.0).
2. **Sottovoce → risposta a volume basso** per un paio di minuti.
3. **Messaggi in un'altra stanza**: «di' in cameretta che è pronto», «di' a tutti che usciamo» (anche con gli Echo/Alexa che ci sono già).
4. **Rispondere all'avviso della telecamera** con «falso allarme» o «sono io»: la casa impara da lì.
5. **Emergenza silenziosa**: parola o PIN d'emergenza che disattiva davvero l'allarme ma avvisa di nascosto gli altri.
6. **Quando capisce a metà chiede** («Vuoi che accenda la stufetta?») invece di indovinare — anche per l'assistente scritto di 'Nduja.
7. **IA economica**: mandare all'IA solo i dispositivi utili alla richiesta, non l'elenco intero (verificare cosa fa oggi l'assistente di 'Nduja).
