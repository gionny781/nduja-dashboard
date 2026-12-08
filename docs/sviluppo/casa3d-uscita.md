# 🏠 Casa 3D — cosa manca per l'uscita pubblica (la decide Giovanni)

> ✅ **Uscita il 8 dicembre 2026 con la 0.8.20.6** (Giovanni: «pubblicalo per tutti, poi le modifiche le rivediamo strada facendo»).
> Fatto: pagina per tutti (la vedono tutti, la cambiano gli amministratori), Laboratorio vuoto, 3D della Mappa tolta (pulsante «🏠 Casa 3D»),
> manuale PDF a parte (`tools/manuale/casa3d.mjs` + `testi_casa3d.mjs` → `Nduja-casa3d-<lingua>.pdf`, voce «casa3d» di manuale.json, link in
> ⚙️ Impostazioni e nel ⚙️ della pagina), pagina «Casa 3D» nel manuale principale che rimanda lì, README, CHANGELOG, riga «Novità: la Casa 3D»
> nella Home (finché non si tocca «Ho visto»), galleria (`docs/galleria/casa3d.webp`). Il resto di questo file è la storia.

Stato al 8 dicembre 2026 (0.8.20): le 4 parti sono fatte e pubblicate **nascoste** (solo con il 🧪 Laboratorio).
Questo file è un promemoria: **niente di quello che c'è qui è pubblicato** (README, manuale, Novità e CHANGELOG non citano la funzione).
Quando Giovanni dice «è pronta», l'uscita è una versione a parte che segue questa lista.

## 0. Decisioni di Giovanni (8 dicembre)
1. **La Casa 3D sostituisce la vecchia 3D della Mappa**, se dopo le prove sulla casa vera funziona bene. La Mappa resta 2D (con un pulsante
   per aprire la Casa 3D); l'id `casa3d` del manuale passa alla pagina nuova.
2. **Manuale PDF a parte** per la Casa 3D: nel manuale principale una pagina breve che la cita e rimanda al manuale apposito.
3. **Tetto**: nella vista 3D due modi, «piani» (la casa divisa in piani, come adesso) e «completa» (tutti i piani uniti con il tetto sopra).
   Fatto nella 0.8.20.1 («▦ Piani» / «🏠 Completa», tetto a padiglione, a due falde o piano in ⚙️).

## 1. Decisioni da prendere prima (proposte di partenza)
1. **Chi la vede.** Proposta: tutti la vedono (la casa disegnata è di tutta la famiglia: `casa3d_get` è già aperto a tutti gli utenti),
   solo gli amministratori la modificano (`casa3d_set`, `casa3d_ia` e il caricamento della planimetria sono già solo per loro).
2. **Rapporto con la Mappa.** La pagina 🗺️ Mappa ha già una sua «Casa in 3D» (0.7.53, con il tetto, costruita dalle stanze a caselle).
   Le strade possibili:
   - (a) la Casa 3D nuova **sostituisce** la 3D della Mappa (la Mappa resta 2D, con il pulsante «Apri la Casa 3D»);
   - (b) restano **tutte e due** con nomi diversi (es. «Mappa» e «Casa»);
   - (c) la Casa 3D nuova **diventa** la Mappa (con «Parti dalla Mappa 2D» chi l'ha già sistemata non perde niente).
   Attenzione: il manuale ha già una pagina con id `casa3d` (la 3D della Mappa, `tools/manuale/pagine.mjs`): con (b) o (c) va rinominata.
3. **Posto nel menu e icona** (proposta: subito dopo Mappa, 🏠).

## 2. Lavoro nel codice per l'uscita
- `js/laboratorio.js`: la pagina si registra sempre (non più solo con `LAYOUT.lab.casa3d`); `show` = tutti se c'è un disegno, gli amministratori
  sempre (per cominciare). Il codice resta caricato solo aprendo la pagina (`import()`), three.js solo per la vista 3D.
- `pages/casa3d.js`: via l'etichetta «🧪 in prova»; per chi non è amministratore niente ✏️ né le voci «tutta la casa» in ⚙️ (da provare con `mockNoAdmin`).
- `copie.js`: la riga «🏠 Casa 3D (il disegno)» nella conferma del ripristino sempre (ora solo con il Laboratorio acceso).
- Manuale: testi qui sotto in `tools/manuale/pagine.mjs` + ricetta della schermata (`mockCasa3dDemo` + `mockPiani`, vista «Tutti»), poi
  `RIFAI=casa3d,mappa,impostazioni node tools/manuale/genera.mjs`.
- README (italiano e inglese), CHANGELOG e Novità della plancia: testi qui sotto.
- Laboratorio: tolta la Casa 3D, la sezione resta per le prove future (o si nasconde se non c'è più niente).
- **Manuale apposito** (decisione 2): un secondo PDF generato da `tools/manuale/` con le sue pagine (disegnare, bozza, piani e scale, arredo,
  vista 3D, foto, copie), scaricabile da ⚙️ Impostazioni accanto al manuale principale; nel principale la pagina «Casa 3D» rimanda lì.
- Mappa (decisione 1): togliere la 3D vecchia (`js/casa3d.js` della Mappa, regole `nduja.css` «mappa: casa intera in 3D»), con «Parti dalla
  Mappa 2D» già pronto per chi aveva sistemato la Mappa.

## 3. Da provare sulla casa vera prima di uscire
- Planimetria vera (foto e progetto), scala, bozza con l'IA vera (Gemini / OpenAI / Anthropic con allegati) e senza IA (〰 muri).
  Serve la cartella dei media di Home Assistant (c'è sempre su Home Assistant OS: `/media`).
- Due piani veri con la scala, altezze e solaio giusti; terrazzi; «Tutti i piani» su tablet e telefono (fluidità).
- App di Home Assistant (Android e iPhone): caricamento della planimetria, 📷 foto («Scarica» o tieni premuto), gesti.
- Utente non amministratore: vede la casa, non può cambiarla.

## 4. Limiti noti (da dire nel README, onestamente)
- PDF no: si carica uno screenshot della pagina con la pianta.
- La bozza è una bozza: l'IA può sbagliare stanze e misure; senza IA i muri si trovano bene nei disegni puliti del progetto, meno nelle foto
  (meglio raddrizzare e ritagliare prima) e le stanze escono senza nome.
- Il buco nel pavimento si apre se la scala cade tutta dentro una stanza del piano di sopra (c'è l'avviso).
- Niente mobili da giardino dedicati (ci sono piante, tavoli e sedie).
- «Arreda» funziona un piano alla volta; nella foto ci sono i nomi delle stanze, non le icone.

## 5. Testi pronti (NON pubblicati)

### README — italiano
```markdown
### 🏠 Casa 3D
La tua casa in 3D, disegnata da te sulla planimetria vera e viva come quella vera.
- **Disegno in metri veri**: carichi la planimetria (foto o progetto), segni la scala toccando i capi di un muro che conosci e ricalchi stanze,
  muri, porte e finestre. Con un'**IA che legge le immagini** (Gemini, OpenAI…) «✨ Prova a riconoscere le stanze» fa una **bozza da confermare**;
  senza IA «〰 Trova i muri nell'immagine» cerca muri e stanze nel disegno. Niente si salva finché non lo confermi, e ↶ Annulla torna indietro.
- **Più piani**: un disegno per ogni piano di Home Assistant, con le sue altezze; **scale** dritte, a L o a chiocciola che salgono al piano di sopra,
  con il buco nel pavimento e la ringhiera. **Terrazzi** con ringhiera, muretto o vetro, **giardini** e prato intorno alla casa.
- **Dal vivo**: luci accese col loro colore, porte e finestre che si aprono col sensore, tapparelle, temperatura, CO₂, presenza; tocco su una stanza
  per i suoi comandi. Vista di un piano o di **tutti i piani** uno sopra l'altro, staccati per guardarci dentro.
- **Arredo**: una libreria di mobili disegnati da 'Nduja da trascinare; TV, lampade ed elettrodomestici si accendono con i dispositivi veri.
- **📷 Foto** della vista da salvare; il disegno è nelle **copie di sicurezza**.
- Funziona su PC, tablet e telefono (grafica alta, semplice o pianta 2D, anche da sola se il dispositivo fa fatica).
```

### README — English
```markdown
### 🏠 3D home
Your home in 3D, drawn by you over the real floor plan and alive like the real thing.
- **Drawn in real metres**: load the floor plan (photo or project), set the scale by tapping both ends of a wall you know, and trace rooms,
  walls, doors and windows. With an **AI that reads images** (Gemini, OpenAI…) «✨ Try to recognise the rooms» makes a **draft to confirm**;
  without AI «〰 Find the walls in the image» looks for walls and rooms in the drawing. Nothing is saved until you confirm it, and ↶ Undo goes back.
- **Several floors**: one drawing for each Home Assistant floor, with its own heights; straight, L-shaped or spiral **stairs** going up to the floor
  above, with the opening in the floor and a railing. **Terraces** with railing, low wall or glass, **gardens** and lawn around the home.
- **Live**: lights on in their colour, doors and windows opening with their sensor, covers, temperature, CO₂, presence; tap a room for its controls.
  One floor at a time or **all floors** stacked, pulled apart to look inside.
- **Furniture**: a library of pieces drawn by 'Nduja to drag in; TVs, lamps and appliances light up with the real devices.
- **📷 Picture** of the view to save; the drawing is in the **safety copies**.
- Works on PC, tablet and phone (high, simple graphics or 2D plan, stepping down by itself if the device struggles).
```

### Manuale — voce per `tools/manuale/pagine.mjs` (id da decidere, vedi 1.2)
```js
{
  id: "casa", icona: "🏠", scatto: { p: "casa3d", ls: { mockPiani: "1", mockCasa3dDemo: "1", nduja_c3tutti: "1" } },
  it: {
    titolo: "Casa 3D",
    sotto: "La tua casa disegnata sulla planimetria vera, in 3D e dal vivo.",
    serve: "La casa in **metri veri**, piano per piano: luci accese col loro colore, porte e finestre che si aprono col sensore, tapparelle, temperatura e chi c'è. Sopra la casa i riquadri **Casa** (luci, tapparelle, temperatura media) e **Momenti**.",
    tocchi: [
      "**Un dito** gira, **due dita** (o la rotella) avvicinano e spostano; ⬇ dall'alto, ◇ isometrica, ▭ per stanza.",
      "**Tocco su una stanza**: i suoi comandi; **tocco lungo**: la inquadra. In alto un piano o **▦ Tutti** (⇕ staccati o uniti).",
      "🛋️ **Arreda** trascina i mobili; 📷 fotografa la vista.",
    ],
    sola: "Con un'IA che legge le immagini propone una bozza delle stanze dalla planimetria; senza IA cerca i muri nel disegno. Tutto da confermare.",
    consigli: [
      "In **✏️ Modifica**: planimetria, 📏 scala, stanze, muri, porte e finestre, 🪜 scale tra i piani, 🛋️ mobili, 💡 dove stanno le luci. ↶ Annulla sempre.",
      "In ⚙️ grafica (alta, semplice, 2D), muri tagliati o interi, altezze dei piani, nord per il sole e prato intorno alla casa.",
    ],
  },
  en: {
    titolo: "3D home",
    sotto: "Your home drawn over the real floor plan, in 3D and live.",
    serve: "The home in **real metres**, floor by floor: lights on in their colour, doors and windows opening with their sensor, covers, temperature and who's there. Over the home the **Home** (lights, covers, average temperature) and **Moments** panels.",
    tocchi: [
      "**One finger** turns, **two fingers** (or the wheel) zoom and move; ⬇ from above, ◇ isometric, ▭ by room.",
      "**Tap a room**: its controls; **long press**: frames it. At the top one floor or **▦ All** (⇕ apart or together).",
      "🛋️ **Furnish** drags furniture in; 📷 takes a picture of the view.",
    ],
    sola: "With an AI that reads images it proposes a draft of the rooms from the floor plan; without AI it looks for the walls in the drawing. All to confirm.",
    consigli: [
      "In **✏️ Edit**: floor plan, 📏 scale, rooms, walls, doors and windows, 🪜 stairs between floors, 🛋️ furniture, 💡 where the lights are. ↶ Undo always.",
      "In ⚙️ graphics (high, simple, 2D), cut-away or full walls, floor heights, north for the sun and lawn around the home.",
    ],
  },
},
```

### Novità della plancia (all'uscita)
- 🇮🇹 **🏠 Casa 3D**: disegna la tua casa sulla planimetria vera (anche con una bozza fatta dall'IA), con più piani, scale, terrazzi e mobili, e guardala in 3D dal vivo. Si apre dal menu.
- 🇬🇧 **🏠 3D home**: draw your home over the real floor plan (even with a draft made by the AI), with several floors, stairs, terraces and furniture, and watch it live in 3D. Open it from the menu.

### CHANGELOG (all'uscita)
- 🇮🇹 **🏠 Casa 3D**, nuova pagina: la casa disegnata in metri veri sopra la planimetria (scala, stanze, muri, porte e finestre; bozza automatica con l'IA o dai muri dell'immagine, sempre da confermare), più piani con scale dritte, a L e a chiocciola, terrazzi e giardini, libreria di mobili, casa in 3D dal vivo (luci, porte, tapparelle, temperature), vista di tutti i piani, foto della vista. Il disegno è nelle copie di sicurezza.
- 🇬🇧 **🏠 3D home**, new page: the home drawn in real metres over the floor plan (scale, rooms, walls, doors and windows; automatic draft with the AI or from the image's walls, always to confirm), several floors with straight, L-shaped and spiral stairs, terraces and gardens, a furniture library, the live 3D home (lights, doors, covers, temperatures), all floors at once, a picture of the view. The drawing is in the safety copies.
