# 🏡🏖️ Seconda plancia: una 'Nduja separata per un altro immobile (#32) — da progettare a gennaio
Stato: **da progettare, non da sviluppare**. Idea di luigino74 (6 dic, #32), decisa da Giovanni il 13 dicembre: «programmala più avanti, tipo a gennaio, e programmala bene bene prima di farla uscire».
Questa scheda non è ancora una scheda di versione: serve alla sessione di progettazione (lun 11 gennaio 2027) per scrivere la scheda vera. Lo sviluppo si pianifica **solo dopo** che Giovanni ha letto e approvato il progetto.

## La richiesta
- luigino74 ha **un solo Home Assistant** con dentro anche un altro immobile (un'area tipo «seconda casa» o «casa al mare»). Oggi 'Nduja è una plancia sola per tutto: le aree sono l'unico modo per separare.
- Vuole **una plancia nuova e separata** per l'altro immobile, con tutto a colpo d'occhio, senza mischiare le cose. Giovanni il 6 dic: «ha senso: la metto tra le idee e ti scrivo qui quando c'è».
- Non è la stessa cosa di «più case» nel piano dell'app (`docs/app/PIANO.md`, idee per 'Nduja Plus, in sospeso): lì si intende passare da un Home Assistant all'altro. Qui è **un Home Assistant, più immobili**. Le due cose non devono intralciarsi: il progetto deve dire come convivranno.

## Cosa deve decidere il progetto (con prove nel codice, non a sensazione)
1. **Come nasce la seconda plancia.** Ipotesi da confrontare:
   - un secondo pannello di Home Assistant registrato dall'integrazione (es. `/nduja-mare`), creato da ⚙️ o dalla configurazione dell'integrazione (seconda voce dell'integrazione = seconda casa?);
   - lo stesso pannello con un selettore di «casa» in alto (come 🧭 Cambia plancia, `js/plance.js`);
   - per ogni ipotesi: cosa vede l'utente, cosa succede nell'app per iPhone e nelle app di Home Assistant, link diretti, schermi a muro fissi su una casa.
2. **Cosa appartiene a ciascuna casa.** Aree e piani (i piani di Home Assistant sono un buon confine?), persone (chi è «a casa» in quale casa: zone), meteo e posizione (coordinate della seconda casa), energia e bollette (contatore separato), allarme, telecamere, Casa 3D (un disegno per casa), riassunto della casa e assistente, avvisi, automazioni generate da 'Nduja (lavatrice, posta, resoconto quando uscite tutti…), notifiche («la lavatrice al mare ha finito»).
3. **Dove si salvano impostazioni e dati di ogni casa.** Oggi LAYOUT, dati della casa, copie di sicurezza e Casa 3D sono uno per installazione: serve una «casa» come chiave, con migrazione **senza perdere niente** per chi ha una casa sola (che non deve accorgersi di nulla).
4. **Cosa resta in comune** (utenti, tema, lingua, aggiornamenti, Segnala un problema) e cosa si può copiare da una casa all'altra.
5. **Lavoro a pezzi.** Dividere in versioni piccole, ognuna utile da sola e senza rompere chi ha una casa sola (per esempio: prima la chiave «casa» nei dati con una casa sola, poi la seconda plancia con le pagine base, poi energia/meteo/persone, poi Casa 3D e automazioni).

## Cosa deve consegnare la sessione di progettazione
- `docs/sviluppo/seconda-plancia.md` riscritto come progetto completo: decisioni con i motivi, alternative scartate, file e funzioni da toccare (verificati nel codice di quel giorno), migrazione, rischi, prove, e l'elenco delle versioni con il contenuto di ognuna.
- Le schede delle versioni (numerate dopo l'ultima uscita o pianificata quel giorno), **senza pianificarle**.
- Due o tre bozze di schermate (dal mock, anche finte) per far capire a Giovanni come apparirà.
- Domande aperte per Giovanni, poche e chiare.
- Nessun codice pubblicato, nessuna attività pianificata creata, niente scritto nella issue #32.

## Dopo
Quando Giovanni approva: si pianificano le versioni come le altre, e a luigino74 si scrive nella #32 solo quando la prima versione utile esce (bozza da far approvare a Giovanni).
