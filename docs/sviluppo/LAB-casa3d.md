# 🧪 Laboratorio · Casa 3D — regole comuni alle 4 parti (0.8.16 → 0.8.19)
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
- **0.8.16 · Parte 1 — Planimetria e stanze** (`0.8.16.md`)
- **0.8.17 · Parte 2 — Casa in 3D dal vivo** (`0.8.17.md`)
- **0.8.18 · Parte 3 — Mobili** (`0.8.18.md`)
- **0.8.19 · Parte 4 — Bozza con l'IA, più piani, scale** (`0.8.19.md`)
