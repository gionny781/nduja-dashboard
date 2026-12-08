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
