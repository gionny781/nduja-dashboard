# 🧪 Laboratorio · Casa 3D — regole comuni alle 4 parti (0.8.17 → 0.8.20)
Richiesta di Giovanni del 6 dicembre: una casa 3D fatta **tutta dentro 'Nduja**, senza app di terze parti: l'utente carica la planimetria, 'Nduja la elabora e crea la casa, poi l'utente la arreda scegliendo i mobili da una libreria di 'Nduja, in totale autonomia. Ispirazione visiva: vista isometrica dall'alto con stanze illuminate, icone dei dispositivi sopra (temperatura, tapparelle, porte, movimento), riquadro «Casa» con riepilogo e «Scene» — **solo l'idea**, niente immagini copiate.

## Regole fisse
1. **Nascosta a tutti finché Giovanni non dice «è pronta».** Le 4 parti escono dentro i normali aggiornamenti ma la funzione è **spenta e invisibile**: si accende solo con il **🧪 Laboratorio**.
   - Il Laboratorio non compare in nessun menu. Si apre toccando **7 volte il numero di versione** in ⚙️ Impostazioni (solo amministratori): appare la sezione «🧪 Laboratorio» con l'interruttore «Casa 3D (in prova)». La scelta sta in `LAYOUT.lab = { casa3d: true }` (vale per la casa di Giovanni).
   - Con il Laboratorio spento: nessuna voce di menu, nessuna scheda, nessun avviso, nessun testo nelle Novità, nessun peso in più (il codice 3D e three.js si caricano **solo** quando si apre la pagina, con `import()` dinamico).
   - CHANGELOG e README: **non descrivere la funzione**. Una riga generica basta («🧪 lavori su una novità in arrivo, non ancora visibile» / EN). Il manuale non la cita.
   - Nelle Novità della plancia niente.
2. **Motore 3D: three.js** (MIT) incluso in `js/vendor/three/` con la licenza in `THIRD_PARTY_LICENSES.md`; niente CDN. Solo i moduli che servono (core + OrbitControls + eventuali addon), versione fissata.
3. **Pagina «🏠 Casa 3D»** (`pages/casa3d.js` + `js/casa3d/*.js`), `show: () => !!LAYOUT.lab?.casa3d && isAdmin()` finché è in prova. Dati in un file a parte del backend (`.storage/nduja_dashboard.casa3d`, comandi websocket `nduja_dashboard/casa3d_get|set`), non dentro LAYOUT (può diventare grande); la planimetria caricata va in `/config/www/nduja_dashboard/casa3d/` o simile tramite un endpoint di caricamento dell'integrazione (solo amministratori, limite di dimensione, solo immagini/PDF).
4. **Tutto da ✏️ Modifica e con il dito**: niente YAML. Ogni passo ha «Annulla» e si salva da solo.
5. **Prestazioni**: tre livelli di qualità (automatico dal dispositivo, scelta in ⚙️ della pagina): ombre e luci morbide sul PC, semplificato sul tablet, vista 2D dall'alto come riserva; rispetta «grafica leggera». Si ferma il disegno quando la pagina non è visibile.
6. **Prova sempre** sulla casa di esempio (una planimetria finta inclusa nel mock, con stanze come le aree della casa di esempio) con screenshot di ogni passo, telefono/tablet/PC, chiaro e scuro, e scrivi a Giovanni cosa provare sulla sua casa e come accendere il Laboratorio.
7. Se una parte non è pronta, resta su `wip-0.8.1N` e la parte dopo aspetta (controllo della versione all'inizio di ogni attività).

## Le 4 parti
- **0.8.17 · Parte 1 — Planimetria e stanze** (`0.8.17.md`)
- **0.8.18 · Parte 2 — Casa in 3D dal vivo** (`0.8.18.md`)
- **0.8.19 · Parte 3 — Mobili** (`0.8.19.md`)
- **0.8.20 · Parte 4 — Bozza con l'IA, più piani, scale** (`0.8.20.md`)

## Stato del lavoro (per le parti successive)
**0.8.17 · Parte 1 — fatta.** Dove sta e come è fatta:
- `js/laboratorio.js` (sempre caricato, piccolo): 7 tocchi su «'Nduja Dashboard · vX» in fondo a ⚙️ Impostazioni (solo amministratori) → sezione «🧪 Laboratorio» con l'interruttore. La pagina `casa3d` si registra (HOOKS) **solo** con `LAYOUT.lab.casa3d === true`; spento, `PAGES.casa3d` non esiste e nessun file 3D si scarica (verificato in `tools/mock/casa3d.mjs`, passo «spento»).
- `js/pages/casa3d.js` (pagina, ⚙️, «Parti dalla Mappa 2D»), `js/casa3d/geometria.js` (conti in metri: muri ricavati dalle stanze, superfici calpestabili, porte sui muri), `dati.js` (salvataggio con rev, Annulla/Ripeti, planimetrie), `editor.js` (pianta in SVG in pixel dello schermo, strumenti, gesti, lente), `planimetria.js` (caricamento, ruota/raddrizza/ritaglia/contrasto, scala), `css/casa3d.css` (caricato con la pagina).
- Backend `casa3d.py`: store `.storage/nduja_dashboard.casa3d` = `{rev, dati}`, comandi `casa3d_get` (tutti) / `casa3d_set` (solo admin, rev, max 1 MB) / `casa3d_subscribe`; planimetrie in **`/config/nduja_dashboard/casa3d/`** (non in `www`: la pianta di casa non deve essere pubblica), caricate con `POST /api/nduja_dashboard/casa3d/planimetria` (solo admin, JPG/PNG/WebP veri, max 10 MB) e lette con `GET /api/nduja_dashboard/casa3d/file/<nome>` (con l'accesso). La plancia ricodifica l'immagine prima (EXIF, niente GPS). PDF no (pdf.js non è incluso): il pannello dice di fare uno screenshot.
- Formato dei dati (metri, y verso il basso), descritto in testa a `js/casa3d/dati.js`: `cfg {muroEst, muroInt, alt}`, `piani[<floor_id di HA o "_">] = { img {file,w,h,x,y,s,rot,crop,con,lum,gr,op,vedi,scala}, stanze [{id,nome,area,pav,pts}], muri [{id,a,b,est}], aperture [{id,tipo,x,y,w,verso,cern,h,dav,ent}] }`. Le stanze sono disegnate **lungo la mezzeria dei muri**: i muri interni/esterni si ricavano da soli (`G.muri`), le porte sono punti agganciati al muro più vicino (`G.aperturePosate`). Pavimenti: `legno_chiaro`, `legno_scuro`, `piastrella`, `marmo`, `moquette`.
- **Non ancora (dopo la parte 1):** più piani con scale (parte 4: per ora c'è solo la scelta del piano quando Home Assistant ne ha più d'uno); copie di sicurezza della Casa 3D (parte 4).
- Prove: `node tools/mock/casa3d.mjs <cartella> tutti|spento|demo|mappa|tocco` (finto HA, `mockCasa3dDemo` = casa di esempio disegnata sopra `esempio/planimetria.svg`; la prova usa la pianta 2D con `nduja_c3q=2d`) e `/tmp/hav/bin/python tools/mock/casa3d_ha.py` (Home Assistant vero).

**0.8.18 · Parte 2 — fatta.** Dove sta e come è fatta:
- **three.js 0.170.0** in `js/vendor/three/` (`three.module.min.js` senza modifiche, `OrbitControls.js` con l'import locale, `LICENSE`; riga in `THIRD_PARTY_LICENSES.md` e nel README). Si scarica **solo** aprendo la pagina in 3D: `pages/casa3d.js` decide 3D o 2D con `js/casa3d/livello.js` (senza three.js) e poi fa `import("../casa3d/vista3d.js")`. Con il Laboratorio spento o la 2D scelta niente three.js (verificato in `casa3d.mjs spento`).
- `js/casa3d/modello.js`: dal disegno al modello (X = x, Z = y, Y in alto; metri). Pavimenti estrusi con i motivi disegnati su canvas (`texPavimento`), muri da `G.muri` con i buchi di `G.aperturePosate` (davanzale sotto le finestre, architrave sopra), battiscopa dalla parte delle stanze, cima scura «tagliata», stipiti, ante che girano (`mobili`, `apriAnte(mo, f)`), vetri, tapparelle collegate (`ap.tap`). Ogni muro tiene i suoi pezzi (`muri[].pezzi`, `fuori` = verso l'esterno) per la trasparenza. `altezzaMuri(modo)`: tagliata = min(alt/2, 1,35 m), intera = alt, pavimenti = 4 cm. `bagliore(geo)` = cerchio sfumato (shader) dentro la stanza.
- `js/casa3d/vista3d.js`: renderer, `OrbitControls` (un dito/sinistro gira, due dita/rotellina zoom, due dita/destro sposta), luci (`sun.sun` + `cfg.nord`; lampadina, bagliore, PointLight per lampadina in «alta» fino a 16, per stanza altrimenti; numero fisso per non ricompilare gli shader), porte animate dai sensori, icone HTML proiettate (`posiziona()`: livello di dettaglio per dimensione della stanza + niente sovrapposizioni; le luci compaiono quando la stanza è abbastanza grande sullo schermo), riquadri «Casa»/«Momenti» (spostabili su PC, sotto la casa sul telefono; `centra()` sposta il centro della vista dove i riquadri non coprono), viste rapide, tocco/tocco lungo (anche sul nome della stanza), gesti che partono da un'icona inoltrati alla tela. Disegna solo quando serve; uscendo `smonta()` libera la scheda video.
- Livelli (`livello.js`, questo dispositivo): `c3q` = auto|alta|semplice|2d; in automatico `c3qAuto` (dal dispositivo, poi abbassato da `misuraFps` sotto 30 fps su fotogrammi di fila). `UI.fluiditaPropria = true` mentre la 3D è aperta: la misura generale della plancia (`fluido.js`) aspetta, così la 3D non fa accendere la grafica leggera a tutta la plancia.
- ✏️ strumento **«💡 Icone 3D»** in `editor.js`: luci (`piani[f].luci[id] = { p, no }`) e gruppo di icone della stanza (`stanza.ico = { p, no: [...] }`, tipi in `icone.js → TIPI`) trascinabili, con Annulla. Finestre: «Tapparella» (`ap.tap`). ⚙️ della pagina (anche fuori da ✏️): grafica, muri, riquadri (dispositivo) e nord (`cfg.nord`, tutta la casa).
- `js/casa3d/icone.js`: luci per stanza (posizioni di partenza in righe da 4 a nord del nome), dati della stanza (temperatura, umidità, CO₂, clima, presenza, tapparelle).
- Prove: `node tools/mock/casa3d_3d.mjs <cartella> tutti|foto|gif|dito` (con `W=390` per il dito; `SOLE="35,210"`, `L=1`). `simulaFps()` prova la discesa di livello senza dipendere dalla macchina.
- **Per la parte 3 (mobili):** i mobili vanno nel gruppo del modello (`costruisci`) o in un gruppo a parte aggiunto in `ricostruisci()`; le ombre ci sono solo in «alta» (`castShadow`); nel 2D di ✏️ conviene un nuovo strumento come «Icone 3D». Le posizioni stanno in metri nel piano (`piani[f]`).

**0.8.19 · Parte 3 — fatta.** Dove sta e come è fatta:
- `js/casa3d/catalogo.js` (senza three.js): la libreria, 36 mobili disegnati in codice in 6 categorie (soggiorno, camera, tavoli e studio, cucina,
  bagno e lavanderia, luci e decoro). Ogni mobile è `parti(w, d, h)` → forme semplici in metri (`b` scatola, `c` cilindro, `cz` cilindro verso il davanti,
  `s` sfera, `o` anello), con x lungo la larghezza, y in alto, z nella profondità (0 = il retro, contro il muro). Ruoli dei colori: `c` = materiale scelto
  (legno, tessuto chiaro/scuro, bianco, nero, metallo: `MAT`), `a` = sua tinta di contrasto, gli altri fissi (`RUOLI`). Flag: `muro`, `piatto` (tappeti),
  `passa` (sedie sotto i tavoli), `sospeso` + `q` (pensile, TV a parete, lampada da tavolo), `tondo`, `intero` (lampade e piante non si tagliano),
  `lega` (`media` | `luce` | `elettro`), `luce(w,d,h)` (dove sta la lampadina), `anim: "giro"` (cestello: forme con `g: "ces"`).
- Dati: `piani[f].mobili = [{ id, k, x, y, a, w, d, h, q, mat, ent }]` (metri; `a` in gradi in senso orario, 0 = retro verso l'alto della pianta;
  misure e materiale solo se cambiati). `dati.js → piano()` li restituisce sempre come lista.
- `js/casa3d/arreda.js` (senza three.js): `aggancia()` (retro contro il muro vicino entro 32 cm per i mobili `muro`, 12 cm per gli altri, e in angolo
  se c'è un muro di fianco; `libero` = anche se girato diversamente, quando lo si posa), `controlla()` (sovrapposizioni tra mobili alla stessa altezza
  e con i muri: solo avviso), `pianta()` (vista dall'alto in SVG, i pensili tratteggiati), `anteprima()` (assonometria per il pannello, in cache).
- `js/casa3d/arredaui.js`: pannello (catalogo / scheda del mobile), azioni `c3mob*`, trascinamento dal pannello (mouse subito, dito con tocco lungo di
  300 ms; il mobile si posa dove si vede il disegnino, solo dentro una stanza), `POSA` = dove si può posare (editor 2D e 3D si registrano),
  `A.sel` = mobile scelto (uno per 2D e 3D), `proposta()` = dispositivo da collegare da solo (TV della stanza, lampada con nome da lampada,
  elettrodomestico dello stesso tipo, mai uno già usato). Elettrodomestici da `VISTE.elettroCasa3d` (pages/elettrodomestici.js).
- `js/casa3d/mobili3d.js` (three.js): un mobile = gruppo con una mesh per colore (forme unite); muri «Tagliata» → mobili tagliati alla stessa
  altezza con la sezione scura, quelli tutti sopra il taglio (pensili) trasparenti; materiali propri per `sch` (schermo, con la sfumatura disegnata),
  `par` (paralume), `forno`, `led`; il cestello è un gruppo che gira.
- 2D (`editor.js`): strumento ✏️ «🛋️ Mobili» (trascina = sposta e si appoggia, maniglia ↻ = gira a scatti di 15°, frecce/R/Canc/Ctrl+D/Esc),
  🗑 Cancella toglie anche i mobili, anteprima tratteggiata mentre si trascina dal pannello. I mobili si vedono anche nella pianta fuori da ✏️.
- 3D (`vista3d.js`): pulsante «🛋️ Arreda» nella barra: pannello a sinistra (sotto la casa sul telefono, in una striscia che scorre), mobile
  trascinabile sul pavimento (OrbitControls fermi), maniglia ↻ in HTML, contorno blu (rosso se si sovrappone); `statiMobili()`: schermo acceso
  se il media_player non è off/standby, paralume col colore e la luminosità della luce, forno arancione, spia blu della lavastoviglie, cestello che gira
  (12 disegni al secondo, solo se si vede; niente con «Riduci movimento»). Una luce collegata a una lampada sta nel paralume (`icone.js → luciPiano`:
  `lampada`, `h`) e nello strumento «💡 Icone 3D» non si trascina (si sposta la lampada).
- Prove: `node tools/mock/casa3d_mobili.mjs <cartella> tutti|foto|dito` (dito con `W=390 H=844`).
- **Per la parte 4:** le **scale** non sono nella libreria (le fa la parte 4 con i piani); la bozza con l'IA può riempire `mobili` con i tipi di
  `catalogo.js` (le misure di partenza vanno bene, poi `aggancia(..., { libero: true })` li appoggia ai muri). Le copie di sicurezza devono
  includere anche i mobili (stanno già in `piani[f]`).

**0.8.20 · Parte 4 — fatta.** Dove sta e come è fatta:
- `js/casa3d/piani.js` (senza three.js): ordine dei piani (`elenco`, come i `FLOORS` di Home Assistant; i piani tolti con un disegno restano in fondo),
  altezza di ogni piano (`piani[f].alt`, altrimenti `cfg.alt`), solaio (`cfg.solaio`, 30 cm), quote dei pavimenti (`quote`: il primo piano a livello ≥ 0
  sta a 0 m, gli altri salgono o scendono), `sopra`/`sotto`, `salita(f)` = quanto sale una scala che parte da f (fino al piano sopra, o al soffitto).
- `js/casa3d/scale.js` (senza three.js): `piani[f].scale = [{ id, tipo: dritta|elle|chiocciola, x, y, a, w, l, l2, r, verso, mat }]` nel piano da cui
  parte la scala; misure mancanti calcolate dall'altezza (alzata ≈ 17,5 cm, pedata 27 cm); `forma(sc, h)` = ingombro, gradini (con il bordo per il
  disegno), palo, linea di salita, bordo di arrivo; `comoda()` = Blondel (2a + p 60–66 cm, alzata ≤ 19 cm, 21 per la chiocciola); `pianta()` = disegno
  2D («SU» nel piano di partenza, gradini sopra 1,20 m tratteggiati; «GIÙ» tratteggiato nel piano di sopra).
- `js/casa3d/scale3d.js` (three.js): gradini pieni (dritta, L) o lastre intorno al palo (chiocciola), corrimano (a elica per la chiocciola), tagliati come
  i muri in «Tagliata» con il pezzo sopra il taglio trasparente; `ringhiere()` intorno al buco del piano di sopra (non dal lato dove si arriva né lungo i muri);
  con un piano da solo, nel buco si vedono gli ultimi 75 cm della scala che sale (`da`).
- `modello.js`: il buco nel pavimento (`buchi`, solo se l'ingombro cade tutto dentro una stanza: altrimenti nel pannello della scala c'è l'avviso),
  pavimenti all'aperto `cotto`, `pietra`, `prato`, parapetti dei terrazzi (ringhiera, muretto, vetro; 1 m), terreno intorno (`cfg.terreno` = prato | cortile,
  solo sotto il piano a quota 0), spessore del solaio quando i piani sono uno sopra l'altro.
- `geometria.js → muri()`: stanze all'aperto `fuori: "terrazzo" | "giardino"` (+ `par` = ringhiera | muretto | vetro | no). Tra una stanza e uno spazio
  all'aperto c'è un muro esterno (lo disegna la stanza), sui lati liberi di un terrazzo il parapetto (`par` nel muro, spessore 12 cm), tra due spazi
  all'aperto e intorno a un giardino niente. Niente porte o finestre sui parapetti (`muroDi`).
- `vista3d.js`: «▦ Tutti» (`f = "*"`, scelta del dispositivo `c3tutti`): un gruppo per piano (`parte()`), alla sua quota, staccati di `max(2,2 m, 0,9 × alt)`
  («esplosa», ⇕ `c3unita`) con le linee tratteggiate dalla cima delle scale al buco; luci, icone, sensori e stanze di tutti i piani in un solo `V.mod`
  (ogni voce ha la sua `y`); le icone coperte dai pavimenti dei piani di sopra si nascondono (`coperte()`, raggi solo quando la telecamera si muove);
  «Arreda» solo con un piano. 📷 `ACT.c3foto`: la vista a 2-3× con cielo e nomi delle stanze, PNG, scheda con anteprima, «Scarica» e «Condividi».
- `editor.js`: strumento «🪜 Scale» (tocco = nuova scala del tipo scelto, trascina, maniglia ↻ a 15°, R, frecce, Canc; ispettore con tipo, misure,
  verso, materiale, gradini/alzata/pedata e avvisi), «Dove» nell'ispettore della stanza (dentro, terrazzo, giardino) e parapetto, il piano di sotto in
  trasparenza (`.c3sotto`), «⧉ Parti dalle stanze di …» per un piano vuoto, la bozza in viola sopra la planimetria.
- `bozza.js`: ✨ IA (`casa3d_ia` nel backend: ai_task.generate_data con l'immagine nei media `nduja/casa3d_ia/` solo durante la domanda; la plancia
  manda la parte ritagliata, 1200–1600 px, chiede un JSON in millesimi e capisce anche se l'IA risponde in pixel; nomi in maiuscolo sistemati;
  quota letta → scala proposta) e 〰 linee scure nel browser (griglia in metri da 2,5 cm, apertura morfologica di 6 cm, fasce orizzontali e verticali,
  buchi 0,5–1,3 m = porte, fino a 3 m nei muri spessi = finestre, riconosciute dalle righe del vetro; spazi chiusi = stanze). Pulizia comune `pulisci()`.
  La bozza resta in pixel dell'immagine finché non si conferma: «Usa la bozza» / «Sostituisci il disegno» / «＋ Aggiungi» / «Lascia stare»; un passo solo di ↶.
- Copie di sicurezza (`copie.py`): `casa3d` nella copia solo se c'è un disegno (le copie di chi non usa la Casa 3D restano identiche); ripristino →
  `casa3d.async_rimetti` (rev + avviso alle plance aperte); copia senza `casa3d` = disegno lasciato com'è; le planimetrie usate da una copia non si
  cancellano (`_usati_tutti`). Il file scaricato da una copia ha anche `casa3d` e «Importa le impostazioni» lo rimette. Nella conferma del ripristino
  la riga «🏠 Casa 3D (il disegno)» compare solo con il Laboratorio acceso.
- Prove: `node tools/mock/casa3d_piani.mjs <cartella> tutti|ia|linee|piani|scale|foto|copie|dito` (dito con `W=390 H=844`; `L=1`) e
  `/tmp/hav/bin/python tools/mock/casa3d_ia_ha.py` (backend con Home Assistant vero: IA finta, media, copie). Mock: `mockPiani` + `mockCasa3dDemo` =
  casa a due piani con la scala a L e il terrazzo; `mockCasa3dSoloImg` = solo la planimetria; `mockIABozza` = rotta | vuota | pixel | lenta | chiave.
- **Uscita pubblica**: cosa manca e i testi pronti (README, manuale, Novità) sono in `docs/sviluppo/casa3d-uscita.md`. La decide Giovanni.

**0.8.20.1 · Tetto (richiesta di Giovanni dell'8 dicembre).** Nella 3D, oltre a un piano alla volta: «▦ Piani» (tutti i piani staccati, `c3tutti = "1"`,
`f = "*"`) e «🏠 Completa» (`c3tutti = "casa"`, `f = "#"`, c'è anche con un solo piano): piani uniti alla loro quota, muri interi e opachi, niente icone,
niente tocchi sulle stanze, il tetto sopra. Il vecchio ⇕ «uniti senza tetto» non c'è più.
- `js/casa3d/tetto.js` (three.js): per ogni piano il tetto copre le stanze al chiuso non coperte dal piano di sopra (un terrazzo sopra fa da tetto);
  griglia con le linee sui bordi delle stanze e passi ≤ 25 cm; altezza dei nodi dalla distanza dal bordo (padiglione) o dai bordi davanti/dietro (due falde,
  colmo lungo il lato lungo, timpani a filo); contro un piano più alto la falda sale verso il muro; gronda 40 cm, frontalino, sottotetto, timpani;
  tetto piano con muretto di 32 cm. Tegole disegnate su canvas (coppi o ardesia).
- `dati.js → tettoDi(cfg)`: `cfg.tetto = { tipo: padiglione | due_falde | piano, pend (%, 5–100, 30 di partenza), col: coppi | ardesia }`, in ⚙️
  «Tetto e intorno · tutta la casa» (con «Intorno», spostato lì dalla sezione del dispositivo).
- Prove: `casa3d_piani.mjs piani` controlla Completa, i tre tetti e che sopra il terrazzo non ci sia tetto.

**0.8.20.2 · Scala a U e «Su misura» (richiesta di Giovanni dell'8 dicembre: la sua scala è a U).** In `scale.js` un motore «a pezzi»
(`percorso()`: una tartaruga che parte in basso e sale verso l'alto della pianta, svolte di 90° e 180°, tutto dritto prima della rotazione):
- `tipo: "u"`: prima rampa `l`, pianerottolo largo quanto le due rampe più lo spazio `gap` (10 cm), seconda rampa `l2` che torna indietro a destra
  (`verso` = 1) o a sinistra (−1). Misure di partenza: le due rampe uguali, metà della corsa ciascuna.
- `tipo: "composta"` («✎ Su misura»): `pezzi = [{ t: "r", l } | { t: "p", l, g }]`, al massimo 8, almeno una rampa; dopo un pianerottolo
  `g` = dritto | destra | sinistra | u_destra | u_sinistra. Ogni pianerottolo vale un gradino, gli altri si dividono tra le rampe secondo la lunghezza.
  Scegliendo «Su misura» si parte dalla forma che c'era (una U diventa rampa, pianerottolo «indietro», rampa; una L rampa, pianerottolo, rampa).
- L'ingombro è l'unione dei rettangoli dei pezzi (`contornoCelle` su una griglia non uniforme, esatto): il buco al piano di sopra ha la stessa forma.
  3D, corrimano, ringhiera del buco e disegno 2D usano gli stessi `gradini` (con `ripiano` per i pianerottoli): niente da cambiare lì.
- Editor: «A U» e «Su misura» tra i tipi; per la U prima e seconda rampa, spazio tra le rampe, «Torna a destra/sinistra»; per «Su misura» l'elenco
  dei pezzi dal basso (lunghezza, «Poi si va», ×) con «＋ Rampa» e «＋ Pianerottolo». Prove: `casa3d_piani.mjs u`.

**0.8.20.3 · Sottotetto, lucernari, botola e mobili in più (richieste di Giovanni dell'8 dicembre: lo studio nel sottotetto, tetto a 5 falde,
la lavanderia con lavatrice e asciugatrice affiancate, mobili per ingresso, cucina e soggiorno).**
- `falde.js` (nuovo, senza three.js): la griglia delle falde tolta da `tetto.js` (`griglia()`, `quotaIn()` sugli stessi triangoli del tetto).
  Il padiglione ora usa la distanza «a quadretti» dal bordo: nelle case a L o a U le falde si incontrano lungo un compluvio dritto a 45°
  (prima l'angolo rientrante veniva arrotondato). Vale anche per il tetto della «Completa».
- Sottotetto: `piani[f].mansarda = { min }` (muretti, 1,20 m di partenza; ⚙️ «🏠 Sottotetto» per il piano scelto, anche con un piano solo).
  `soffitto(f)` = `{ h(p), min, colmo, max, cap }`: il soffitto parte da `min` sui muri esterni e sale con la pendenza del tetto; con un'altezza
  del piano scritta (`piani[f].alt`) si ferma lì (controsoffitto). Con il tetto piano niente soffitto inclinato (avviso in ⚙️).
  - 3D (`modello.js → costruisci({ soffitto })`): i muri pieni fino al soffitto vanno a pezzi di 25 cm con la cima inclinata (`Pezzi.scatolaInclinata`);
    porte e finestre troppo alte si fermano 8 cm sotto il soffitto. In «Completa» il tetto di quel piano appoggia sui muretti (y + min) ed è la stessa
    superficie del soffitto (i muri finiscono 7 cm sotto le tegole). Da solo con i muri interi c'è il soffitto appena accennato (`sottotetto3d.js`).
  - 2D: la linea tratteggiata arancione dei 1,50 m (`curva()`, marching triangles sulla griglia), «m² abitabili» nel riepilogo, in ⚙️ e per stanza
    (`abitabile(f)`, a campioni di 10 cm sulle superfici calpestabili).
- Lucernari (`lucernari.js`, 3D in `sottotetto3d.js`): `piani[f].lucernari = [{ id, x, y, w (78), l (118), ent }]`, solo nel sottotetto. Si mettono
  con ✏️ Finestra → «Lucernario» toccando dentro una stanza; si girano da soli lungo la falda (freccia verso il colmo); si spostano trascinandoli
  (Finestra o Sposta), scheda con misure, sensore (binary_sensor porta/finestra o cover, per i Velux motorizzati) ed elimina. Aperto: arancione in
  pianta, vetro alzato nel 3D (girato intorno al lato alto) e l'icona 🪟 come le finestre.
- Botola (`scale.js`, `tipo: "botola"`): buco `w × l` (70 × 120) nel piano di sopra senza ringhiera, scaletta retrattile in legno o metallo che scende
  dal lato dietro con pendenza di circa 67° (`run` = 0,42 × altezza) e il coperchio dietro; in pianta il buco tratteggiato, montanti, pioli e «BOTOLA».
  `scalaSotto` prende anche la scaletta; `comoda` non si applica.
- Mobili (`catalogo.js`): categorie nuove Lavanderia, Ingresso, «Su misura e sottotetto»; 31 mobili nuovi (lavatrice e asciugatrice affiancate o
  in colonna nel mobile con cassetti e ante fino al soffitto, colonna a giorno, mobile scope, lavatoio; scarpiera, mobile ingresso, consolle,
  specchio, appendiabiti, panca; colonna forno, dispensa, frigo da incasso, cappa, penisola, sgabello, mensola, base ad angolo; madia, vetrina,
  mensole, pouf, divano con chaise longue, stufa, camino; mobili, cassettiere e scaffali su misura; mobile e libreria sotto il tetto).
  - Forma nuova `pz` (prisma con la cima inclinata, `yb` dietro e `yf` davanti) in `mobili3d.js` (tagliata come le altre), `arreda.js` (cima, pianta,
    anteprima). Misura `h2` («Altezza dietro») per i mobili sotto il tetto; «📐 Adatta al tetto» e, posandoli nel sottotetto, si adattano da soli
    (`adattaTetto`). Un mobile che passa il soffitto inclinato ha il bordo rosso («tetto» in `conflitti`).
  - `lega: "elettro2"`: due elettrodomestici nello stesso mobile (`ent` lavatrice, `ent2` asciugatrice), due cestelli (`ces`, `ces2`) che girano
    ognuno col suo; duplicando non si copia nessuno dei due.
- Finto HA: `mockSottotetto` (con `mockPiani`): terzo piano «Sottotetto» con studio, soffitta, ripostiglio, tre lucernari, la botola dal corridoio
  del primo piano e il mobile della lavanderia nel guardaroba. Prove: `casa3d_sottotetto.mjs` (pianta, lucernari, mobili, botola, tre, completa).

**0.8.20.4 · Correzione (segnalata da Giovanni: nella «Completa» un piano staccato da quello sotto, con il tetto in mezzo).** Il «Sottotetto» acceso
su un piano che ha un altro piano sopra abbassava i muri sotto quel piano e lasciava un buco. Ora `soffitto(f)` usa anche le stanze del piano di sopra
(come il tetto): sotto di loro il soffitto resta dritto all'altezza del piano, inclinato solo dove sopra c'è il tetto (`falda(p)`; lì niente lucernari).
In ⚙️ l'interruttore sta nella sezione «Questo piano · <nome>» (prima era tra quelle di tutta la casa) e avvisa se sopra c'è ancora un piano.
Prova: `casa3d_sottotetto.mjs pianta`.

**0.8.20.5 · Stanze staccate (Giovanni: «i muri tra le stanze sono troppo grossi, i divisori sono da 10, non da 30»).** Chi ricalca sul filo interno
dei muri lascia uno spazio tra le stanze: ogni lato diventa un muro esterno (30 cm) e tra due stanze ne vengono due. `geometria.js → staccate()`
trova i lati che si guardano a meno di 45 cm (sovrapposti per almeno 30 cm), `avvicina()` li porta a metà strada (gli angoli si spostano
all'incrocio delle rette spostate; una stanza che verrebbe storta resta com'era). Nel riepilogo di ✏️ l'avviso con «🧲 Unisci le stanze vicine»
(un passo di ↶; porte e finestre si rimettono sul muro nuovo più vicino). Prova: `casa3d_sottotetto.mjs muri`.

**0.8.20.6 · Uscita per tutti** (vedi `casa3d-uscita.md`). `laboratorio.js` registra sempre la pagina (`show: () => true`, niente `admin`); il codice
si scarica ancora solo aprendola. Chi non è amministratore: niente ✏️ (`puoModificare`), niente 🛋️ Arreda nel 3D, in ⚙️ solo le scelte del
dispositivo, e se non c'è un disegno un messaggio invece del benvenuto. Il Laboratorio resta (vuoto: i 7 tocchi non aprono niente finché
`FUNZIONI` è vuoto). Mappa: tolti `js/casa3d.js`, le regole `.m3*` di `nduja.css` e `light_extra.css`, il foglio «Tetto e piani»; al posto di
2D/3D il pulsante «🏠 Casa 3D». Prove: `casa3d.mjs spento` (ora «per tutti»), `casa3d_sottotetto.mjs utente`.

**0.8.20.7 · Via la Mappa** (Giovanni: «non ha senso avere 2 mappe della propria casa»). Tolte `pages/mappa.js` e `arredo.js` (e `mappa` da
`app.js`); `pianta.js` resta solo per «🗺️ Parti dalla vecchia Mappa» della Casa 3D (legge `LAYOUT.map`, che non si cancella). Nel Colpo
d'occhio «Stanze» e «Persone» aprono la Casa 3D. «⬇️ Esporta le impostazioni» mette anche `casa3d` (l'importazione lo rimetteva già).
Manuale: tolta la pagina Mappa, rifatte tutte le schermate (il menu è cambiato).

**0.8.20.8 · La «Completa» sulla casa vera di Giovanni** (export dell'8 dicembre: tre piani, al primo piano niente stanza sul vano scala e stanze
staccate di 15 cm, i piani disegnati su planimetrie diverse che non combaciano). Il tetto di un piano ora manca dove c'è una stanza di **qualsiasi**
piano più alto (`stanzeSopra`, non solo quello subito sopra) e a meno di 20 cm (`TOL_SOPRA`) dai loro bordi: niente tetto nel vano scala, niente
grondaie tra due piani quasi uguali. Con il solaio vero i muri scendono fino a sotto il solaio e il fianco del solaio è color muro (prima una fascia
scura che sembrava un buco). Nella «Completa» le scale dell'ultimo piano si fermano al soffitto, senza fantasmi, e i mobili non si costruiscono.
Il finto HA accetta `mockFloors` (i piani su misura) per rifare una casa vera.

**0.8.20.9 · Scorrevoli, archi, luci e termosifoni** (Giovanni: «porte scorrevoli di legno e a vetro, i termosifoni, i termoarredi del bagno, altri
tipi di luci e gli archi… consolle trucco ed armadio a muro»). Aperture nuove `scorrevole` (`mat` legno|vetro) e `arco` (`arco` tondo|ribassato|dritto,
`h` = altezza in chiave): lo strumento 🚪 ha il selettore Porta/Scorrevole/Arco (`c3tipoPorta`). Nella pianta la scorrevole è un'anta lungo la
faccia del muro (spostata quando è aperta), l'arco due tratteggi. Nel 3D l'arco è il muro sopra il vano con le facce piane e l'intradosso curvo
(`Pezzi.arcata`, 32 punti: mezzo cerchio/ellisse o arco di cerchio con freccia w/6), senza telaio né sensore; la scorrevole è un gruppo (anta,
cornice e maniglia, binario fisso) che `apriAnte` sposta di 0,95·w verso `cern`; senza sensore sta aperta come le porte a battente.
Catalogo: categorie `luci` e `caldo` (stufa e camino spostati lì; lampade da terra e da tavolo in `luci`), ruolo `rad` che si accende (`ACCENDE`)
quando il `climate` collegato ha `hvac_action` heating/preheating (o `switch`/`input_boolean` acceso): `scalda()` in arredaui.js. Categoria `struttura`
(«anche i pilastri mancano»): pilastro, colonna tonda, trave; `alSoffitto` = `posa()` li fa alti fino al soffitto del piano (o della falda; la trave
appesa a `q` = soffitto − h), `strutt` = niente bordo rosso dentro i muri né tra loro. Materiali nuovi intonaco, cemento, pietra, mattoni. 81 mobili.
Prova: `tools/mock/casa3d_porte.mjs`.

**0.8.20.10 · Piani non disegnati, gradini, dispositivi, verande** (Giovanni: la «Completa» con i piani alti sospesi; «scale con 2/3 gradini e
pianerottolo», «luci, condizionatori, tutto quello che è nella stanza dove si trova», «balconi terrazzi e verande», «porte e finestre chiuse o aperte
in base al sensore»). piani.js: in `quote()` un piano vuoto (`pianoVuoto`) non aggiunge altezza; `sopra`/`sotto` saltano i piani vuoti tranne
quello chiesto (così le scale salgono al primo disegnato e chi disegna un piano vuoto vede ancora quello di sotto). scale.js: tipo `gradini`
(n 1–20, `alz`, `ped`, `pl` = pianerottolo in cima), alto n·alz, `saleSu()` = false (niente buco, filtrato in editor e vista3d, niente corrimano);
`sc.n` sceglie i gradini anche delle altre scale (`forma` usa `x.h / x.n`). icone.js: `piani[f].disp[id] = { p, h }`, `tipoDisp`/`candidati`/
`dispPiano` (clima, ventilatori, umidificatori, sensori di temperatura/umidità/CO₂/PM, movimento/fumo/allagamento, telecamere, serrature, prese,
media, aspirapolvere, cancelli e garage); strumento «📍 Dispositivi» (era «💡 Icone 3D», chiave `icone`), segnalini `.c3dv` nella pianta dal vivo e
`.c33d` nel 3D (il clima messo non si ripete sul nome della stanza). Catalogo: `condizionatore` (lega `clima`, `climaModo()`, `intero`), categoria
«Clima e riscaldamento». Verande: `stanza.vetrata` (geometria.js `verandaDi`, muri `vetrata` spessi `VETRATA`; verso la casa muro esterno,
modello.js telaio e vetri al posto del muro pieno, pianta `.c3vet`). Aperture: `ap.fisso` aperta|chiusa senza sensore (vista3d `porte()`).
Prove: `casa3d_gradini.mjs`, `casa3d_dispositivi.mjs`.

**0.8.20.11 · Spessore dei muri e mobili nuovi** (Giovanni: «sti muri io devo poterli toccare e decidere lo spessore», vasca angolare, specchi a
semicerchio e ovali, cameretta con peluche e macchinine, lampade strane, sgabellini, portapiante, tavolini, sedie da gaming e da ufficio, computer,
librerie in stile svedese). geometria.js: `stanza.sp = { [lato]: metri }` (`spMano`), usato per int/est/altro; un muro in comune prende lo spessore
dal lato di una delle due stanze (`sopra` porta anche l'indice del lato vicino); `spRimappa(o, vecchi)` sposta gli spessori quando cambiano gli
angoli (angolo aggiunto, tolto, angoli doppi, `semplifica`). I muri a mano hanno `m.sp`. editor.js: in ✋ Sposta il tocco su un lato senza
trascinare imposta `E.lato` (riga arancione `.c3lato`), la scheda della stanza ha «🧱 Muro del lato scelto»; scegliendo uno spessore si toglie
quello della stanza vicina sullo stesso muro. Forme: `C` con `th` (spicchio) e `sc` (ovale), `Cz` con `th`/`sc`, `Sf` con `sc` (impronte in
arreda.js). Ruoli nuovi `pel`, `pel2`, `leg`, `spe` (specchio), `acq`. Categoria `bimbi` (🧸 Cameretta). 141 mobili. Prova: `casa3d_spessori.mjs`.

**0.8.20.12 · Altezza dei muri** (Giovanni: «l'altezza dei muri deve essere anche modificabile per il sottotetto»). `stanza.hm = { [lato]: metri }`
(`altMano`, da 20 cm a 8 m; i muri a mano `m.h`) → `muro.alt`; modello.js `capH` taglia i pezzi pieni (anche quelli inclinati sotto la falda),
l'arco e l'altezza delle aperture; la cima di un muro più basso del soffitto è color muro (`cimaS`). `spRimappa` sposta anche `hm`.
Scheda della stanza: «↕ Altezza del muro» sotto lo spessore. Prova: `casa3d_spessori.mjs` (muretto a 95 cm, muro del sottotetto a 1,10 m).

**9 dicembre (esce con la 0.8.21) · Piani allo stesso livello** (Giovanni: la «Completa» ancora spezzata; in Home Assistant ha «Giardino Fuori» al
livello 0 come il «Piano Terra», disegnato). piani.js: `gruppi()` per livello, `quote()` dà la stessa quota ai piani dello stesso livello (alto
quanto il più alto); `sopra`/`sotto` cercano il livello successivo/precedente e, se lì ci sono più piani, quello con le scale e più stanze al chiuso.
vista3d.js: nell'esplosa lo stesso posto e niente solaio per i piani allo stesso livello. tetto.js: coprono solo i piani più in alto (prima il
giardino, che veniva dopo nell'elenco, schiacciava il tetto del piano terra). Prova: `casa3d_gradini.mjs` (giardino disegnato al livello 0).

**9 dicembre (esce con la 0.8.21) · Richieste di Fabrizio.** `m.sx` = mobile specchiato (catalogo.js `specchia()`: x → w − x, rz e θ col
segno cambiato), solo per i mobili con `asimm`; pulsante «⇆ Specchia» nella scheda. Categoria `esterno` (gazebo e pergola con lega `luce` e
strisce `par`, tavolo, ombrellone, lettino, barbecue, piscina). `robot_aspirapolvere` (lega `robot`, `robotPulisce()`: cleaning|returning) e
`base_robot`; vista3d.js `muoviRobot()`: 20 passi al secondo, va dritto a 22 cm/s dentro la stanza in cui è posato (a 22 cm dai lati) e gira a
caso quando sbatte; «returning» torna al punto posato, finito si rimette lì. Prova: `casa3d_fuori.mjs`.


**0.8.28 · Giardino, getto d'aria, sole e luna (#43, #44).**
- `catalogo.js`: in `esterno` `siepe` (flag `siepe`: tra due siepi niente bordo rosso; opz `tipo` fitta|potata|fiori, `verde`, `fiore`), `cespuglio`,
  `arbusto_fiorito`, `palma`, `ulivo`, `albero_frutto` (opz `frutto`), `cipresso`, `vaso_grande` (opz `pianta`), `aiuola`. Ruoli `v_<verde>`/`v_<verde>2`
  (`VERDI`), `fi_<colore>`, `tro*`, `fr_*`; materiale `terracotta`. `lim: { w|d|h: [min, max] }` in cm = limiti propri del mobile (`misure()` e le
  righe della scheda in arredaui.js); senza, quelli di sempre (6 m e 3 m). Forme nuove: `Sf(…, { lp: 1 })` = sfera con pochi lati (7 × 5), `B(…, { ry, oy })`
  = girata intorno all'asse verticale per (oy[0], oy[1]) dopo `rx` (le foglie della palma; in pianta l'impronta girata, in anteprima no).
  `forme(m, { semplice: true })` (vista3d con la grafica semplice → `costruisciArredo(…, { semplice })`): siepi = scatole, piante = una o due palle.
- `arredaui.js → siepeBordo(f, id)` (pulsante «Lungo tutto il bordo della zona»): un pezzo per lato della stanza in cui sta la siepe (o della zona
  all'aperto più vicina), dentro la zona, dall'angolo fino a uno spessore prima del successivo; niente sui lati contro una stanza al chiuso e, vicino
  alla casa, parte metà muro esterno più in là. Pezzi da 20 m al massimo; un passo di ↶.
- `modello.js`: pavimenti `ghiaia`, `vialetto` (Voronoi ripetibile con le celle vicine), `autobloccanti` (a cestino), `terra`; nella pianta i motivi
  `c3p-*` in editor.js e i campioni `.c3sw.p-*` in casa3d.css.
- 🌬️ `arredaui.js → flussoClima(e)` = `{ k: freddo|caldo|aria, vel (da fan_mode: parole o %), swing: { v, o } }` (dry e fan = aria; idle = niente).
  `vista3d.js`: `aria(it, fl)` = `THREE.Points` dentro il gruppo dello split (150 in alta, 70 in semplice, colori con l'alfa), `passoAria()` = ogni
  particella segue la direzione che aveva quando è uscita (l'onda dello swing); `soffia()` 25 passi al secondo solo se si vede; `fermo()` = menoMoto o
  leggera → un fotogramma fisso.
- ☀️ `cielo.js` (senza three.js): `luna(data, [lat, lon])` (formule semplificate, ~1°; posizione da `zone.home`, altrimenti 42°, 12,5°), `fase(eta)`
  (sensore dell'integrazione Luna se dice un'altra delle otto fasi), `disegna()` su una tela 2D `.c33sky` dietro la tela WebGL (la casa la copre da sola).
  Mappa «panoramica»: in orizzontale l'angolo rispetto a dove guarda la telecamera (±75° = bordi), in verticale l'altezza tra l'orizzonte (quello vero,
  tenuto tra il 30 e il 90% dello schermo) e il 7% dall'alto. `vista3d.js → cielo()` si ridisegna solo se cambiano vista, misura, tema o astri
  (`V.skyK`); la luce della luna viene dalla luna quando è sopra i 5°. Gradiente all'alba e al tramonto in `giornoNotte()` (picco con il sole a 1,5°).
  Interruttore del dispositivo `c3cielo` (`livello.js → cieloAcceso`). Prove: `node tools/mock/casa3d_giardino.mjs <cartella> [foto]` (W, H, L, Q=semplice).
