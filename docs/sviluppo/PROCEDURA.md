# Procedura per le nuove versioni (0.7.x)

> **Dal 28 novembre 2026 niente più `-dev`** (decisione di Giovanni): ogni versione esce come **aggiornamento normale**, che arriva a tutti da solo.
> Numeri: la scheda `docs/sviluppo/0.7.N-dev.md` si pubblica come **`0.7.N`**; una correttiva della stessa versione come **`0.7.N.1`**, `0.7.N.2`…
> ⚠️ **Le correttive si fermano a `.9`** (9 dicembre 2026): GitHub mette le release in ordine di nome, quindi `v0.8.20.10` finisce *sotto* `v0.8.20.9`
> e HACS, che prende la prima della lista, non offre l'aggiornamento (successo con la 0.8.20.10–0.8.20.12). Dopo la `.9` si passa al numero
> successivo (`0.8.21`), spostando di uno le schede in programma, oppure si mette il lavoro nella prossima versione già prevista. Prima di pubblicare
> controlla che la nuova release sia la prima di `gh api "repos/gionny781/nduja-dashboard/releases?per_page=3" --jq '.[].tag_name'`.
> Per contare a che punto siamo, `0.7.N`, `0.7.N.M` e le vecchie `0.7.N-devM` valgono tutte **0.7.N**. I nomi dei file delle schede restano `0.7.N-dev.md`.

Fino alla versione ufficiale **0.8.0** le novità escono come **anteprime**: release GitHub segnate come
*pre-release*. HACS le mostra solo a chi attiva «Mostra versioni beta» per 'Nduja. Chi usa la versione ufficiale
(0.7.10.1) non le riceve. Quando Giovanni dirà che è tutto perfetto, si pubblicherà la 0.8.0 ufficiale con tutto dentro.

Ogni sessione programmata realizza **una sola scheda** (`docs/sviluppo/<versione>.md`), con calma e bene.

## 1. Preparazione
1. Clona o aggiorna il repo: `git clone https://github.com/gionny781/nduja-dashboard`.
   Se non hai accesso in scrittura, aggiungi il repo alla sessione con lo strumento add_repo, access "push".
   Lavora sul ramo `main`.
2. Leggi `README.md`, `CHANGELOG.md`, `ROADMAP.md`, `THIRD_PARTY_LICENSES.md`, questa procedura e la scheda di oggi.
   Leggi sempre `frontend/js/core.js`, `edit.js`, `app.js` e i file indicati nella scheda.
3. **Versione nel manifest**:
   - se è quella «prima» indicata nella scheda (contano solo i numeri `0.7.N`: `0.7.65.2` e `0.7.65-dev1` sono tutte 0.7.65), procedi;
   - se è più indietro, perché un'anteprima precedente non è uscita, controlla i rami `wip-*`. Fai comunque la versione di oggi partendo da `main`, senza mescolare lavori non finiti, e avvisa Giovanni nel messaggio finale;
   - se è già la versione di oggi o una successiva, fermati e scrivi a Giovanni.

## 2. Regole
- **Autonomia (regola di Giovanni, la più importante):** ogni utente deve poter regolare tutto da solo dalla plancia, senza YAML e senza chiedere a nessuno. Niente soglie, tempi o scelte fissi nel codice quando dipendono dalla casa o dai dispositivi (consumi, minuti, temperature, orari…): metti un valore predefinito sensato e un campo per cambiarlo, e spiega in una riga a cosa serve. Se un avviso o un'automazione creata dalla plancia usa quei valori, deve aggiornarsi da sola quando l'utente li cambia.
- **Stile del codice esistente:**
  - moduli ES;
  - testi sempre bilingue con `t("italiano", "english")`;
  - azioni con `ACT`/`CHG` e `data-act`;
  - scelte valide per tutta la casa con `saveLayout`/`cambia` (solo admin), scelte del singolo dispositivo con `sGet`/`sSet`;
  - pagine registrate con `page()` e mostrate solo se servono (`show`);
  - schede della Home aggiunte da altre pagine tramite `HOME_EXTRA` di core.js.
- **Grafica:** in vetro, coerente con il resto, tema scuro e chiaro, ottima su telefono, tablet e PC.
- **Dipendenze:** nessuna libreria caricata da internet; `frontend/lib/hls.min.js` è già incluso. Niente YAML per l'utente.
- **Originalità:** codice, immagini e animazioni devono essere **tuoi**. Niente copiato da altri progetti o prodotti, niente loghi ufficiali, GIF o immagini scaricate da internet. Le animazioni «della plancia» vanno disegnate in SVG/CSS dentro il pacchetto.
- **Accessibilità e leggerezza:** rispetta `prefers-reduced-motion`; niente animazioni pesanti.
- **Compatibilità:** non rompere le funzioni esistenti e le scelte già salvate dagli utenti.

## 3. Prova (obbligatoria)
1. Dalla radice del repo: `python3 -m http.server 8765 &` e `npm i --no-save playwright-core`.
2. Usa `tools/mock/shot.mjs` (istruzioni in `tools/mock/README.md`; Chromium in `/opt/pw-browsers/chromium`).
3. Aggiungi in `tools/mock/host.html` le entità e le risposte finte che servono, senza dati personali veri.
4. Verifica con screenshot, e **guardali**:
   - tema scuro e chiaro (`L=1`);
   - desktop 1280 e telefono 390;
   - nessun `PAGEERR`;
   - le pagine esistenti (Home, Impostazioni, Auto e quelle toccate) funzionano ancora.
5. Se hai toccato `base.css` o `nduja.css`: `python3 tools/make_light_css.py`.
6. Se qualcosa non è all'altezza, **non pubblicare**: fai push sul ramo `wip-<versione>` e scrivi a Giovanni cosa manca.

## 4. Pubblicazione
1. Versione `<versione>` (es. `0.7.66`, correttiva `0.7.66.1`; **mai** `-dev`) in `const.py` e `manifest.json`.
2. In `CHANGELOG.md` aggiungi in cima la sezione `## <versione>` con punti 🇮🇹 e 🇬🇧 nello stile delle precedenti.
3. Aggiorna il README (italiano e inglese) se cambia qualcosa di visibile.
   Se l'anteprima cambia pagine o comandi (pagine nuove, pulsanti, gesti, testi visibili), **rigenera il manuale PDF**: aggiorna
   i testi in `tools/manuale/pagine.mjs` e `testi.mjs` (italiano e inglese), poi `node tools/manuale/genera.mjs` (istruzioni in testa allo script).
   Lo script si ferma se una pagina del menu non ha testo, se una pagina del manuale non sta in un foglio A4 o se un PDF supera i 6 MB.
   **Solo le schermate che cambiano (dalla 0.8.12.2):** le schermate stanno in `tools/manuale/cache/` e lo script rifà da solo quelle
   nuove, quelle con la ricetta cambiata e quelle delle pagine il cui `js/pages/<id>.js` è cambiato. Se la tua versione cambia anche
   altre pagine (per esempio Home, Impostazioni o un modulo condiviso), indicale: `RIFAI=home,impostazioni,modifica node tools/manuale/genera.mjs`.
   `RIFAI=tutto` solo se cambia l'aspetto generale (css, core.js, sfondi) o a ogni versione «grande» (0.9.0…). Committa anche `tools/manuale/cache/`.
   Se la versione non cambia pagine né comandi, il manuale **non** si rigenera.
4. In `ROADMAP.md` spunta le voci fatte.
5. Fai il commit su `main` con messaggio `<versione>: <titolo>`, che termina con queste due righe:
   ```
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   Claude-Session: <link di questa sessione, se disponibile>
   ```
6. `git push origin main`. Il workflow Release crea da solo una **release normale** («latest»), che Home Assistant propone come aggiornamento a tutti. Per questo il controllo del punto 3 deve essere rigoroso: se non è all'altezza, ramo `wip-*`.
7. Verifica:
   - la release con `gh api repos/gionny781/nduja-dashboard/releases/tags/v<versione>`: deve avere `prerelease: false`;
   - la release ha l'allegato `nduja_dashboard.zip` (dalla 0.8.3 HACS scarica solo quello): `gh api repos/gionny781/nduja-dashboard/releases/tags/v<versione> --jq '.assets[].name'`.
     Scaricalo e controlla che si apra e che `manifest.json` sia in cima (non dentro una cartella);
   - il workflow Validate con `gh run list -R gionny781/nduja-dashboard -L 3`.
   Se fallisce, correggi e ripubblica.

## 5. Messaggio finale a Giovanni
Mandalo con SendUserMessage se disponibile: breve, in italiano, con
- cosa c'è di nuovo;
- se l'anteprima è uscita;
- come provarla: HACS → 'Nduja → ⋮ → Riscarica → attiva «Mostra versioni beta» → scegli `v<versione>` → riavvia Home Assistant;
- 1-2 screenshot delle novità.

## Tono delle risposte agli utenti (Giovanni, 1° dic)
Le risposte alle issue di GitHub e ai commenti su Facebook escono a nome di Giovanni: scrivile come una persona vera, alla mano e naturale, **non troppo formali**. Frasi brevi, si dà del tu, va bene un'emoji ogni tanto. Niente elenchi lunghi quando bastano due righe, niente frasi da comunicato («Con l'aggiornamento X arriva…» ripetuto ovunque).

## Per chi non ce l'ha: dire come averla (regola fissa)
Ogni funzione che dipende da un'integrazione o da un pezzo che non tutti hanno deve dire **come ottenerla**, con il sistema che c'è già
(`js/integrazioni.js`: voce in `INTEG` con dove si prende, tipo «ufficiale» o «hacs», `dalla`, a cosa serve; `funzione(k, {…})` per
«✨ Cosa puoi aggiungere» e `rigaFunzione(k)` nel punto giusto della pagina; `manca(…)` nelle pagine). Passi chiari e link «my» di Home
Assistant; 'Nduja non installa mai niente da sola. Senza l'integrazione la pagina o la sezione resta nascosta o mostra solo la riga «come averla».
