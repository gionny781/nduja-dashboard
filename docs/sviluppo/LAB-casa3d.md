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
- **Non ancora:** three.js e i tre livelli di qualità (servono dalla parte 2: la parte 1 è tutta in 2D); più piani con scale (parte 4: per ora c'è solo la scelta del piano quando Home Assistant ne ha più d'uno); copie di sicurezza della Casa 3D (parte 4).
- Prove: `node tools/mock/casa3d.mjs <cartella> tutti|spento|demo|mappa|tocco` (finto HA, `mockCasa3dDemo` = casa di esempio disegnata sopra `esempio/planimetria.svg`) e `/tmp/hav/bin/python tools/mock/casa3d_ha.py` (Home Assistant vero).
