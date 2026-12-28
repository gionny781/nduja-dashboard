// Testi del manuale, capitolo «Le pagine, una per una» (italiano e inglese, stesso contenuto).
// Una voce per pagina della plancia (id = quello di PAGES) più le parti che non sono pagine del menu (casa3d, oggetti, assistente).
// L'ordine del capitolo è quello del menu della plancia, letto dal finto Home Assistant (genera.mjs); «dopo» mette una voce subito dopo un'altra.
// scatto: come fare lo screenshot sul finto Home Assistant — p = pagina, ls = scelte (localStorage), lay = mockLayout ("3d" = casa di prova in 3D),
//   clic = selettori da toccare separati da |, ora = ora ferma, chiaro = tema chiaro, scorri = selettore da portare in cima, alto = altezza dello schermo.
// Testi: **grassetto**; «tocchi» e «consigli» sono elenchi. Niente termini tecnici se non servono.

/* copie di sicurezza per la schermata (0.7.63): quattro copie inventate; all'apertura il finto Home Assistant aggiunge «prima dell'aggiornamento a 0.7.63» */
const COPIE_PROVA = (() => {
  const dati = {}, copie = [
    ["giorno", "2026-11-25T02:12:00+00:00", "Mario", "0.7.62-dev", {}],
    ["guidata", "2026-11-23T17:40:00+00:00", "Mario", "0.7.62-dev", {}],
    ["giorno", "2026-11-22T02:12:00+00:00", "Anna, Mario", "0.7.62-dev", {}],
    ["aggiornamento", "2026-11-20T08:05:00+00:00", null, "0.7.61-dev", { da: "0.7.61-dev", a: "0.7.62-dev" }],
  ].map(([motivo, ts, chi, versione, param], i) => {
    const j = JSON.stringify({ casa: { faccende: { lavori: Array.from({ length: 30 + i * 9 }, (_, k) => ({ id: "f" + k, nome: "Faccenda " + k })) } }, layout: { configured: true, prova: i } });
    dati["h" + i] = { j, byte: 2600 + i * 700, grezzi: j.length };
    return { id: "c" + i, ts, motivo, param, chi, versione, h: "h" + i };
  });
  return JSON.stringify({ versione: "0.7.62-dev", copie, dati, chi: [] });
})();

export const PAGINE = [
  {
    id: "home", scatto: { p: "home" },
    it: {
      sotto: "La casa in una pagina: chi c'è, cosa è acceso, cosa c'è da sapere.",
      serve: "È la pagina di partenza. In alto il **saluto** con il riepilogo della casa in una riga (chi è in casa, luci accese, finestre aperte, clima acceso), le scene e i **📰 titoli delle notizie** che scorrono (un tocco li apre). Accanto, se in Home Assistant c'è un'IA, il **✨ riassunto della casa** (vedi la pagina dopo). Sotto le **schede**: meteo, **stanze divise per piano**, persone, Momenti, agenda, raccolta differenziata e gli **Avvisi** (finestra aperta col clima acceso, pioggia in arrivo, lavatrice finita, pile scariche…). Le altre pagine aggiungono qui le loro schede compatte.",
      tocchi: [
        "**Tocco su una stanza**: si apre la sua finestra con luci, clima, tapparelle, prese, porte e sensori, tutto comandabile.",
        "**Tocco su un Momento** («Esco», «Notte», «Film»…): fa più cose insieme.",
        "**«Dettagli ›»** e i titoli delle schede portano alla pagina completa.",
        "**Avvisi**: ✕ o trascina di lato, **🧹 Cancella tutti**; ⚙️ regole e ripetizioni, 📱 sul telefono. **📬 Posta** in alto (sensore nella cassetta, ✏️ → 🏷️ Badge): toccala e rispondi «Sì, ritirata».",
      ],
      sola: "Stanze e piani arrivano dalle aree di Home Assistant; temperatura e umidità di ogni stanza dal sensore più adatto. Quando compaiono dispositivi nuovi, un amministratore vede «N dispositivi nuovi trovati».",
      consigli: [
        "Con **✏️ Modifica** scegli quali schede vedere, la misura (↔ ↕) e l'ordine, trascinandole anche di lato. In fondo **«Nascondi le schede vuote»**.",
        "Badge di una stanza sbagliato (temperatura, umidità, 👤)? ✏️ Modifica → ✏️ sulla stanza e scegli il sensore giusto.",
      ],
    },
    en: {
      sotto: "Your home on one page: who's in, what's on, what you should know.",
      serve: "This is the start page. At the top, the **greeting** sums up the home in one line (who's in, lights on, windows open, climate running), scenes and the scrolling **📰 news headlines** (tap to open). Next to it, if there's an AI in Home Assistant, the **✨ home summary** (see the next page). Below are the **cards**: weather, **rooms grouped by floor**, people, Moments, agenda, waste collection and **Alerts** (window open with the heating on, rain coming, washing machine done, flat batteries…). Other pages add their compact cards here.",
      tocchi: [
        "**Tap a room**: its window opens with lights, climate, covers, plugs, doors and sensors, all controllable.",
        "**Tap a Moment** («Leaving», «Night», «Movie»…): it does several things at once.",
        "**«Details ›»** and card titles take you to the full page.",
        "**Alerts**: ✕ or swipe sideways, **🧹 Clear all**; ⚙️ rules and repeats, 📱 to the phone. **📬 Mail** at the top (mailbox sensor, ✏️ → 🏷️ Badges): tap it and answer «Yes, collected».",
      ],
      sola: "Rooms and floors come from your Home Assistant areas; each room's temperature and humidity from the most suitable sensor. When new devices show up, an admin sees «N new devices found».",
      consigli: [
        "With **✏️ Edit** you choose which cards to see, their size (↔ ↕) and order, dragging them sideways too; the greeting's ⚙️ makes it Small, Medium or Large. At the bottom **«Hide empty cards»**.",
        "Wrong room badge (temperature, humidity, 👤)? ✏️ Edit → ✏️ on the room and pick the right sensor.",
      ],
    },
  },
  {
    id: "riassunto", dopo: "home", icona: "✨", scatto: { p: "home", clic: '[data-act="rsAgg"]', attesa: 4500 },
    it: {
      titolo: "Riassunto della casa",
      sotto: "Poche righe su com'è la casa adesso, scritte dalla tua IA.",
      serve: "In cima alla **Home** (e, se vuoi, nel **Colpo d'occhio** e nel salvaschermo **«La giornata»**) poche frasi su **meteo** di oggi e di domani (minima e massima), **pioggia in arrivo** e allerte, **terreno** e irrigazione, **aria** delle stanze fuori posto, **energia** di oggi, **porte e finestre** aperte e **avvisi**: ogni argomento con il suo emoji e un consiglio pratico. A scelta ⚽ squadra, 🏎️ F1, 🗑️ raccolta, 🎂 compleanni. **Non si ripete** e mette in cima ⚠️ quello che è aperto da troppo. Lo scrive l'IA che hai in Home Assistant (Google Gemini, OpenAI, Anthropic, Ollama…), oppure mostra un **testo che hai già**, scritto da una tua automazione.",
      tocchi: [
        "**↻ Aggiorna**: un riassunto nuovo (poi si aspetta un minuto). **🔊 Leggi**: ad alta voce qui o su un Echo.",
        "**⚙️** (amministratori): da dove arriva il testo, quale IA, tono, lunghezza, argomenti e orari (**ogni mattina**, **ogni sera** e/o **🕐 ogni ora** dalle… alle…); **🔔 avvisi col tempo** con i loro minuti; **✍️ Aggiungi qualcosa per l'IA**; **👁️ Vedi cosa mando all'IA** mostra la richiesta esatta.",
      ],
      sola: "Compare da sola se in Home Assistant c'è un'IA. Manda solo i dati che hai scelto: nomi delle persone, impegni e prezzi del ⛽ carburante solo se li accendi. Gli orari usano l'automazione «'Nduja · riassunto», anche a plancia chiusa: la scrive la plancia, quindi quello che vuoi in più lo scrivi in ⚙️, non nell'automazione. Se l'IA non risponde resta il testo di prima.",
      consigli: [
        "Se la tua IA è a pagamento, un riassunto al mattino basta e avanza; con «ogni ora» scegli una fascia, così di notte non consuma.",
      ],
    },
    en: {
      titolo: "Home summary",
      sotto: "A few lines on how your home is doing, written by your AI.",
      serve: "At the top of **Home** (and, if you like, in **Glance** and in the **«Your day»** screensaver) a few sentences on today's and tomorrow's **weather** (low and high), **incoming rain** and alerts, **soil** and irrigation, room **air** that's off, today's **energy**, open **doors and windows** and **alerts**: each topic with its emoji and practical advice. Optionally ⚽ team, 🏎️ F1, 🗑️ collection, 🎂 birthdays. **It doesn't repeat itself** and puts ⚠️ what's open too long first. It's written by the AI you have in Home Assistant (Google Gemini, OpenAI, Anthropic, Ollama…), or it shows **a text you already have**, written by one of your automations.",
      tocchi: [
        "**↻ Update**: a new summary (then a one-minute wait). **🔊 Read**: aloud here or on an Echo.",
        "**⚙️** (admins): where the text comes from, which AI, tone, length, topics and times (**every morning**, **every evening** and/or **🕐 every hour** from… to…); **🔔 alerts over time** with their minutes; **✍️ Add something for the AI**; **👁️ See what I send to the AI** shows the exact request.",
      ],
      sola: "It shows up by itself if there's an AI in Home Assistant. It only sends the data you chose: people's names, events and ⛽ fuel prices only if you turn them on. Times use the «'Nduja · summary» automation, even with the dashboard closed: the dashboard writes it, so what else you want goes in ⚙️, not in the automation. If the AI doesn't answer the previous text stays.",
      consigli: [
        "If your AI is a paid plan, one summary in the morning is plenty; with «every hour» pick a window, so it uses nothing at night.",
      ],
    },
  },
  {
    id: "raccolta", dopo: "calendario", icona: "♻️", scatto: { p: "home", ls: { mockRaccolta: "nessuna" }, clic: "[data-act=\"rfImposta\"]|[data-act=\"rcPasso\"][data-v=\"1\"]|[data-act=\"rcTipo\"][data-k=\"umido\"][data-g=\"0\"]|[data-act=\"rcTipo\"][data-k=\"umido\"][data-g=\"3\"]|[data-act=\"rcTipo\"][data-k=\"plastica\"][data-g=\"1\"]|[data-act=\"rcTipo\"][data-k=\"carta\"][data-g=\"2\"]|[data-act=\"rcTipo\"][data-k=\"vetro\"][data-g=\"4\"]|[data-act=\"rcTipo\"][data-k=\"secco\"][data-g=\"5\"]" },
    it: {
      titolo: "Imposta la raccolta",
      sotto: "La raccolta differenziata creata dalla plancia: cosa passa ogni giorno, in pochi tocchi.",
      serve: "Tocchi cosa passa **ogni giorno della settimana** (Umido, Plastica, Carta, Vetro, Indifferenziato, Verde, anche più cose insieme), **ogni quanto** (ogni settimana o **ogni 2 settimane**, scegliendo da quale settimana si parte) e se passa **solo in alcuni mesi** (il verde da aprile a ottobre). Vedi le **prossime 2 settimane** e salvi: la plancia crea in Home Assistant un **Calendario locale «Raccolta differenziata»** con un evento che si ripete per ogni rifiuto. Da lì arrivano la scheda in Home, «Stasera esponi» negli Avvisi (l'ora si sceglie in Avvisi → ⚙️) e il salvaschermo.",
      tocchi: [
        "**♻️ Imposta la raccolta**: nella scheda Raccolta della Home (vuota, per gli amministratori), in ✏️ della Raccolta e in «✨ Cosa puoi aggiungere».",
        "**✏️ Nomi, icone e colori**: chiama i rifiuti come il tuo comune («Multimateriale», «Sacco giallo»), ＋ per un tipo in più. Il nome è il titolo dell'evento.",
        "**Tocco su un giorno** nella scheda della Home: **sposti** o **togli** solo quella data (feste, ritiro spostato). Le altre settimane restano.",
        "Per cambiare la settimana: ✏️ Modifica → ✏️ sulla Raccolta → **♻️ Settimana della raccolta**. Cambia solo i rifiuti toccati, da domani, con «Annulla».",
      ],
      sola: "Se hai già un calendario dei rifiuti (anche vuoto) lo riempie invece di crearne un altro; gli eventi che hai aggiunto a mano non li tocca. Se hai un pacchetto con un testo per giorno (input_text.rifiuto_lunedi … _domenica) lo usa già da solo: puoi tenerlo o **passare al calendario** (copia i giorni, non cancella niente). Se Home Assistant non lascia creare il calendario, compaiono i passi a mano.",
      consigli: [
        "Il tuo comune potrebbe avere il calendario automatico: Waste Collection Schedule (Marketplace o HACS) scarica le date per alcuni comuni e gestori italiani. Il link è nel primo passo.",
      ],
    },
    en: {
      titolo: "Set up collection",
      sotto: "Waste collection created by the dashboard: what's collected each day, in a few taps.",
      serve: "Tap what's collected **each day of the week** (Organic, Plastic, Paper, Glass, General waste, Garden, several together too), **how often** (every week or **every 2 weeks**, choosing the starting week) and whether it's **only in some months** (garden waste April to October). Check the **next 2 weeks** and save: the dashboard creates a **«Waste collection» Local Calendar** in Home Assistant with one repeating event per type. That feeds the Home card, «Put out tonight» in Alerts (time set in Alerts → ⚙️) and the screensaver.",
      tocchi: [
        "**♻️ Set up collection**: on the Home collection card (empty, for admins), in the collection's ✏️ and in «✨ What you can add».",
        "**✏️ Names, icons and colours**: name types like your town does («Mixed recycling», «Yellow bag»), ＋ for another type. The name is the event title.",
        "**Tap a day** on the Home card: **move** or **remove** just that date (holidays, moved pickup). The other weeks stay.",
        "To change the week: ✏️ Edit → ✏️ on Collection → **♻️ Collection week**. Only the types you touched change, from tomorrow, with «Undo».",
      ],
      sola: "If you already have a waste calendar (even empty) it fills that instead of creating another; events you added yourself aren't touched. If you have a package with one text per day (input_text.rifiuto_monday … _sunday) it already uses it: keep it or **switch to a calendar** (copies the days, deletes nothing). If Home Assistant won't let it create the calendar, the manual steps show up.",
      consigli: [
        "Your town might have an automatic calendar: Waste Collection Schedule (Marketplace or HACS) fetches the dates for some towns and operators. The link is in the first step.",
      ],
    },
  },
  {
    id: "colpo", scatto: { p: "colpo" },
    it: {
      sotto: "La tua vista con le cose più importanti, grandi e leggibili da lontano.",
      serve: "Una pagina tutta tua, ideale per il **tablet a muro**: tessere grandi con i dispositivi, i sensori, le stanze e i blocchi pronti delle altre pagine (meteo, energia adesso, agenda, avvisi, lista della spesa, allarme…). Ognuno ha la sua, anche chi non è amministratore, e la ritrova su tutti i suoi dispositivi.",
      tocchi: [
        "**Tocco**: l'azione naturale (accendi o spegni, apri o chiudi, avvia la scena). Serrature, cancelli e sirene chiedono un secondo tocco. Un **gruppo** di luci o tapparelle spegne (o chiude) quelle accese; se sono tutte spente apre la finestra e scegli tu. Il gruppo **💧 Allagamento** diventa rosso se un sensore è bagnato e al tocco elenca i sensori.",
        "**Pressione lunga** (o clic destro): i dettagli, per esempio le luci di un gruppo o la pagina di un blocco.",
        "In **✏️ Modifica**: ＋ aggiunge, ✕ toglie, ogni tessera può essere piccola, media o grande, con nome e icona tuoi; si sposta trascinandola.",
      ],
      sola: "La prima volta propone una vista automatica (meteo, prossimo impegno, luci, stanze principali, persone, allarme): «Va bene così» o «Scelgo io».",
      consigli: [
        "In ⚙️ Impostazioni → Questo dispositivo → **Pagina iniziale** scegli «Colpo d'occhio»: il tablet si apre sempre qui.",
        "Un amministratore può copiare la sua vista a un'altra persona (📋 Copia a…), comodo per nonni e bambini.",
      ],
    },
    en: {
      sotto: "Your own view with what matters most, big and readable from afar.",
      serve: "A page that is all yours, ideal for a **wall tablet**: big tiles with devices, sensors, rooms and ready-made blocks from the other pages (weather, energy now, agenda, alerts, shopping list, alarm…). Everyone has their own, non-admins too, and finds it on all their devices.",
      tocchi: [
        "**Tap**: the natural action (on or off, open or close, run the scene). Locks, gates and sirens ask for a second tap. A **group** of lights or covers turns off (or closes) the ones that are on; if they're all off it opens the window and you choose. The **💧 Flooding** group turns red if a sensor is wet and lists the sensors on tap.",
        "**Long press** (or right-click): the details, for example the lights in a group or the page of a block.",
        "In **✏️ Edit**: ＋ adds, ✕ removes, each tile can be small, medium or large, with your own name and icon; drag it to move it.",
      ],
      sola: "The first time it suggests an automatic view (weather, next event, lights, main rooms, people, alarm): «Keep it» or «I'll choose».",
      consigli: [
        "In ⚙️ Settings → This device → **Start page** pick «At a glance»: the tablet always opens here.",
        "An admin can copy their view to another person (📋 Copy to…), handy for grandparents and kids.",
      ],
    },
  },
  {
    id: "casa3d", icona: "🏠", scatto: { p: "casa3d", ls: { mockPiani: "1", mockSottotetto: "1", mockCasa3dDemo: "1", nduja_c3q: "alta", nduja_c3tutti: "casa" }, attesa: 5500 },
    it: {
      titolo: "Casa 3D",
      sotto: "La tua casa disegnata sulla planimetria vera, in 3D e dal vivo. Ha un manuale tutto suo.",
      serve: "La casa in **metri veri**, piano per piano, ricalcata sulla planimetria (anche partendo da una **bozza fatta dall'IA**): più piani con le **scale**, terrazzi, **sottotetto** con il soffitto inclinato e i lucernari, **mobili**. In 3D è viva: luci accese col loro colore, porte e finestre che si aprono col sensore, tapparelle, temperatura, CO₂ e chi c'è.",
      tocchi: [
        "**Un dito** gira, **due dita** avvicinano; **tocco su una stanza**: i suoi comandi; **tocco lungo**: la inquadra. **Tocco su un oggetto collegato** (la lampada, la TV): lo comanda.",
        "In alto un piano, **▦ Piani** (staccati) o **🏠 Completa** (con il tetto); **3D / 2D** a destra.",
        "📷 fotografa la vista; 🛋️ **Arreda** (amministratori) mette i mobili.",
      ],
      sola: "Con un'IA che legge le immagini propone le stanze dalla planimetria; si alleggerisce da sola se il dispositivo fa fatica.",
      consigli: [
        "Tutto è spiegato nel **📖 Manuale della Casa 3D**, in ⚙️ Impostazioni accanto a questo e nel ⚙️ della pagina.",
        "La vedono tutti; disegnarla e cambiarla è per gli amministratori (✏️ Modifica).",
      ],
    },
    en: {
      titolo: "3D home",
      sotto: "Your home drawn over the real floor plan, in 3D and live. It has a manual of its own.",
      serve: "The home in **real metres**, floor by floor, traced over the floor plan (even starting from a **draft made by the AI**): several floors with **stairs**, terraces, an **attic** with sloping ceiling and roof windows, **furniture**. In 3D it's alive: lights on in their colour, doors and windows opening with their sensor, covers, temperature, CO₂ and who's there.",
      tocchi: [
        "**One finger** turns, **two fingers** zoom; **tap a room**: its controls; **long press**: frames it. **Tap a linked object** (the lamp, the TV): it controls it.",
        "At the top one floor, **▦ Floors** (pulled apart) or **🏠 Whole** (with the roof); **3D / 2D** on the right.",
        "📷 takes a picture of the view; 🛋️ **Furnish** (admins) places furniture.",
      ],
      sola: "With an AI that reads images it proposes the rooms from the floor plan; it gets lighter by itself if the device struggles.",
      consigli: [
        "Everything is explained in the **📖 3D home manual**, in ⚙️ Settings next to this one and in the page's ⚙️.",
        "Everyone sees it; drawing and changing it is for admins (✏️ Edit).",
      ],
    },
  },
  {
    id: "luci", scatto: { p: "luci" },
    it: {
      sotto: "Tutte le luci di casa, del loro colore vero.",
      serve: "In alto quante luci sono accese e **dove**, **⏻ Spegni tutto** e le scene di luce. Sotto le stanze divise per piano: ogni luce è una **tessera grande** che si illumina del colore vero della lampada, con la luminosità come riempimento.",
      tocchi: [
        "**Tocco**: accende o spegne.",
        "**Trascina in orizzontale** sulla tessera: luminosità.",
        "**Pressione lunga** (o ⋯): la **scheda grande** con la lampada disegnata del colore vero, il **cerchio della luminosità** da trascinare, bianco caldo/freddo, ruota dei colori, ☆ colori preferiti ed effetti.",
      ],
      sola: "Riconosce i **gruppi di luci** senza contarle due volte e mostra «▦ 2» con le luci del gruppo.",
      consigli: [
        "Una presa o un interruttore che comanda una lampada? Nella sua ✏️ accendi **💡 È una luce** (o ✏️ Modifica → ＋ Aggiungi luce): diventa una luce, anche nelle stanze. **🔌 Torna tra le prese** la riporta indietro.",
        "Con ✏️ cambi nome, stanza, ordine e **icona** di ogni luce (lampadario, piantana, faretti, striscia LED…).",
      ],
    },
    en: {
      sotto: "All your lights, in their real colour.",
      serve: "At the top, how many lights are on and **where**, **⏻ All off** and the light scenes. Below, the rooms by floor: each light is a **big tile** that glows in the lamp's real colour, with the brightness as a fill.",
      tocchi: [
        "**Tap**: on or off.",
        "**Drag sideways** on the tile: brightness.",
        "**Long press** (or ⋯): the **big card** with the lamp drawn in its real colour, the **brightness dial** to drag, warm/cool white, colour wheel, ☆ favourite colours and effects.",
      ],
      sola: "It recognises **light groups** without counting lights twice and shows «▦ 2» with the group's lights.",
      consigli: [
        "A plug or switch that drives a lamp? In its ✏️ turn on **💡 It's a light** (or ✏️ Edit → ＋ Add light): it becomes a light, in the rooms too. **🔌 Back to Plugs** undoes it.",
        "With ✏️ you change each light's name, room, order and **icon** (chandelier, floor lamp, spotlights, LED strip…).",
      ],
    },
  },
  {
    id: "energia", scatto: { p: "energia" },
    it: {
      sotto: "La casa in questo momento: sole, batteria, rete, consumi.",
      serve: "Una **scena animata** della casa: il sole segue l'ora vera, il meteo aggiunge nuvole o pioggia, i pannelli si illuminano con la produzione e i pallini sulle linee mostrano dove va l'energia (sole, batteria, rete, casa, auto). Sotto un riepilogo in parole semplici, i totali di oggi, chi consuma adesso, lo storico e i costi.",
      tocchi: [
        "**Tocco su un valore** della scena: apre il sensore.",
        "**Storico**: scegli giorno, settimana, mese o anno.",
        "⚙️ **Sensori** (amministratori): quali usare per «Chi consuma adesso» e «Consumi di oggi».",
      ],
      sola: "Legge la **configurazione Energia** di Home Assistant; senza, cerca da sola i sensori di potenza. Quello che non hai (pannelli, batteria, auto) non compare. Senza fotovoltaico passa da sola a **Solo contatore** (sotto).",
      consigli: [
        "Configura l'Energia in Home Assistant (Impostazioni → Plance → Energia) con i prezzi: avrai anche i costi.",
        "Ti piace la scena? C'è anche come salvaschermo «Fotovoltaico in tempo reale».",
      ],
    },
    en: {
      sotto: "Your home right now: sun, battery, grid, usage.",
      serve: "An **animated scene** of your home: the sun follows the real time, the weather adds clouds or rain, the panels light up with production and dots along the lines show where the energy goes (sun, battery, grid, home, car). Below, a plain-words summary, today's totals, what is using power now, history and costs.",
      tocchi: [
        "**Tap a value** in the scene: opens the sensor.",
        "**History**: pick day, week, month or year.",
        "⚙️ **Sensors** (admins): which to use for «Using power now» and «Today's usage».",
      ],
      sola: "It reads Home Assistant's **Energy configuration**; without it, it looks for power sensors by itself. What you don't have (panels, battery, car) doesn't show. Without solar it switches to **Meter only** by itself (below).",
      consigli: [
        "Set up Energy in Home Assistant (Settings → Dashboards → Energy) with prices: you'll get costs too.",
        "Like the scene? It's also a screensaver, «Live solar».",
      ],
    },
  },
  {
    id: "meteo", scatto: { p: "meteo", scorri: ".mt1c" },
    it: {
      sotto: "Il meteo completo, con la tua stazione e le allerte.",
      serve: "Il cielo di adesso con temperatura (della tua stazione, se c'è), massima e minima e quando arriva o smette la pioggia; poi percepita, umidità, vento con la bussola, pressione, UV, visibilità, alba e tramonto. Le previsioni **ora per ora** (24 o 48 ore) e dei **prossimi giorni**, le allerte meteo col colore del livello e, se c'è, il radar della pioggia.",
      tocchi: [
        "**⚡ Fulmini** nella tua stazione: quanti oggi, distanza e ora dell'ultimo, totale; se cadono vicino, avviso «⚡ Fulmini a X km» (distanza e minuti in ⚙️ → Fulmini).",
        "**📍**: guarda un altro meteo su questo dispositivo.",
        "**Tocco su un sensore** della tua stazione: il suo grafico.",
        "Sul PC passa sopra un'ora del grafico per i dettagli.",
      ],
      sola: "Sceglie il meteo di casa scartando quelli di altri posti; trova la tua stazione meteo o i sensori esterni. Compare solo quello che il tuo meteo fornisce.",
      consigli: [
        "Le allerte arancioni e rosse arrivano anche negli Avvisi della Home; il livello lo scegli in ⚙️.",
        "Nella scheda Meteo della Home puoi mettere una **foto della tua casa** col meteo disegnato sopra: Home → ✏️ Modifica → ⚙️ del Meteo.",
        "In **✏️ Modifica** sposti e nascondi le sezioni (dalla barra arancione) e scegli se il riepilogo della stazione va sopra o sotto la casetta.",
      ],
    },
    en: {
      sotto: "The full weather, with your station and the warnings.",
      serve: "The sky right now with temperature (from your station, if you have one), high and low and when rain starts or stops; then feels-like, humidity, wind with a compass, pressure, UV, visibility, sunrise and sunset. **Hour by hour** forecasts (24 or 48 hours) and the **next days**, weather warnings coloured by level and, if you have one, the rain radar.",
      tocchi: [
        "**⚡ Lightning** in your station: strikes today, distance and time of the last one, total; if they're close, a «⚡ Lightning X km away» alert (distance and minutes in ⚙️ → Lightning).",
        "**📍**: look at another weather on this device.",
        "**Tap a sensor** of your station: its chart.",
        "On a PC hover an hour of the chart for details.",
      ],
      sola: "It picks your home weather and ignores those of other places; it finds your weather station or outdoor sensors. Only what your weather provides shows up.",
      consigli: [
        "Orange and red warnings also go to the Home Alerts; you pick the level in ⚙️.",
        "On the Home weather card you can put a **photo of your home** with the weather drawn on top: Home → ✏️ Edit → Weather ⚙️.",
        "In **✏️ Edit** move and hide the sections (by the orange bar) and choose whether the station summary goes above or below the little house.",
      ],
    },
  },
  {
    id: "contatore", dopo: "energia", icona: "🔌", scatto: { p: "energia", ls: { mockCasa: "contatore-w", mockCntW: "2500" } },
    it: {
      titolo: "Energia: solo contatore",
      sotto: "Per chi non ha il fotovoltaico: consumi, fasce e bolletta.",
      serve: "Basta il **contatore di energia** della casa (Shelly EM, lettore ottico, misuratore in quadro), anche senza sensore di potenza: la potenza di adesso si **stima** da quanto cresce. La scena mostra casa, contatore e rete, con una **lancetta** verso la potenza impegnata: arancione dall'80%, rossa oltre il 100% («rischio che salti il contatore»), percentuali che puoi cambiare. Sotto: **oggi, ieri, settimana, mese, mese scorso, anno** in kWh ed euro con il confronto con prima, i grafici ora per ora, giorno per giorno e mese per mese, le **fasce F1, F2, F3**, la **stima della bolletta** a fine periodo e il **consumo di base** della notte.",
      tocchi: [
        "**Misuratori «di oggi» e «del mese»** (Shelly Pro…): usati così come sono; la scheda **🧺 Elettrodomestici** mostra kWh e quota di ogni presa. Scelta a mano in **🔌 Sensori**.",
        "**Tocco su una barra** dei grafici: il suo valore.",
        "**⚙️ Contatore e bolletta** (amministratori): contatore, potenza impegnata, fasce (Italia o le tue), prezzo fisso, da un sensore o per fascia, quota fissa, giorno di inizio della bolletta e le altre voci della bolletta (vedi il capitolo dopo).",
      ],
      sola: "Si accende da sola quando non trova i pannelli; trova il contatore nella configurazione Energia o da solo (mai quello di una presa). **Senza contatore della casa** usa la somma degli elettrodomestici misurati, segnata come parziale. Le fasce italiane seguono il calendario ARERA, con domeniche e festività.",
      consigli: [
        "Imposta la potenza impegnata della tua bolletta (3 kW, 4,5 kW, 6 kW…): la lancetta ti avvisa prima che salti il contatore.",
        "Hai la monoraria? Spegni le fasce in ⚙️.",
        "Anche il Colpo d'occhio e il salvaschermo «Consumi» mostrano lancetta e kWh di oggi.",
      ],
    },
    en: {
      titolo: "Energy: meter only",
      sotto: "For homes without solar: usage, time bands and the bill.",
      serve: "All it needs is the home's **energy meter** (Shelly EM, optical reader, panel meter), even without a power sensor: the current power is **estimated** from how fast it grows. The scene shows the house, meter and grid, with a **needle** towards your contracted power: orange from 80%, red above 100% («the meter may trip»), percentages you can change. Below: **today, yesterday, week, month, last month, year** in kWh and money compared with before, hour-by-hour, day-by-day and month-by-month charts, the **F1, F2, F3 bands**, the **bill estimate** for the period and the night **base load**.",
      tocchi: [
        "**«Today» and «this month» meters** (Shelly Pro…): used as they are; the **🧺 Appliances** card shows each plug's kWh and share. Manual pick in **🔌 Sensors**.",
        "**Tap a bar** in the charts: its value.",
        "**⚙️ Meter and bill** (admins): meter, contracted power, bands (Italy or your own), fixed price, from a sensor or per band, fixed fee, billing start day and the other bill items (see the next chapter).",
      ],
      sola: "It turns on by itself when no panels are found; it finds the meter in the Energy configuration or by itself (never a plug's). **Without a house meter** it uses the sum of the metered appliances, marked as partial. Italian bands follow the ARERA calendar, with Sundays and holidays.",
      consigli: [
        "Set the contracted power from your bill (3 kW, 4.5 kW, 6 kW…): the needle warns you before the meter trips.",
        "Flat-rate tariff? Turn the bands off in ⚙️.",
        "Glance and the «Energy use» screensaver also show the needle and today's kWh.",
      ],
    },
  },
  {
    id: "bolletta", dopo: "energia", icona: "🧾", scatto: { p: "energia", ls: { mockCasa: "contatore" }, ora: "2026-12-10T11:00", clic: ".bl1mr", attesa: 1200,
      lay: JSON.stringify({ configured: true, mode: "auto", energy: { prezzo: 0.12, rete: 0.048, quota: 10.8, quotaPot: 1.95, impegnata: 4.5, accise: 0.0227, esente: true, iva: 10, bollette: { "2026-11": { kwh: 430, euro: 112.4 } } } }) },
    it: {
      titolo: "Bolletta, mesi passati e resoconto",
      sotto: "La stima come la bolletta vera, l'archivio dei mesi e il messaggio a fine mese.",
      serve: "In **⚙️ Contatore e bolletta → 🧾 Come è fatta la tua bolletta** metti le voci della tua bolletta: **rete e oneri** (€/kWh), **quota potenza** (€/kW al mese), **accise** con l'esenzione della casa di residenza, **IVA** e **altre voci** (canone TV). La **stima della bolletta** le usa tutte: toccando **«Finora»** si apre lo **scontrino voce per voce**, finora e a fine periodo, e i riquadri usano il **prezzo medio vero** (totale ÷ kWh). **🗂 Mesi passati** mostra gli ultimi 12 periodi chiusi, calcolati da Home Assistant, con kWh, costo e prezzo medio.",
      tocchi: [
        "**📄 Leggi la bolletta** (amministratori, con un'IA che accetta allegati): carichi il PDF o una foto, l'IA ne estrae **solo prezzi e quote**, li vedi accanto a quelli di adesso, li correggi e premi **Salva**. Nome, codice fiscale, indirizzo e POD non si chiedono e non si salvano.",
        "**Tocco su un mese**: fasce, scontrino e **🧾 Bolletta vera** (kWh e totale pagato): la plancia mostra lo **scarto** con la stima. **⬇️ CSV** scarica l'archivio.",
        "**📬 Resoconto del mese**: scegli dove mandarlo (telefoni, mail con SMTP, notifica in Home Assistant); arriva alle 8:00 del giorno della bolletta con kWh, costo, confronti, fasce e fotovoltaico. **📤 Manda adesso l'ultimo** per provarlo.",
      ],
      sola: "I mesi passati e il resoconto li calcola Home Assistant dalle sue statistiche, con lo stesso contatore della pagina: il resoconto arriva anche a plancia chiusa. Se hai **Energy Report**, la plancia mostra il suo costo del mese e la sua previsione, e il resoconto di 'Nduja parte spento per non averne due.",
      consigli: [
        "Se la bolletta conta sempre più kWh della stima, il contatore scelto non vede tutta la casa.",
      ],
    },
    en: {
      titolo: "Bill, past months and report",
      sotto: "An estimate like the real bill, the monthly archive and the end-of-month message.",
      serve: "In **⚙️ Meter and bill → 🧾 How your bill is made** enter your bill's items: **grid and charges** (per kWh), **power fee** (per kW a month), **excise** with the main-residence exemption, **VAT** and **other items** (TV licence). The **bill estimate** uses them all: tapping **«So far»** opens the **itemised receipt**, so far and at period end, and the tiles use the **real average price** (total ÷ kWh). **🗂 Past months** shows the last 12 closed periods, calculated by Home Assistant, with kWh, cost and average price.",
      tocchi: [
        "**📄 Read the bill** (admins, with an AI that accepts attachments): upload the PDF or a photo, the AI extracts **only prices and fees**, you see them next to the current ones, fix them and press **Save**. Name, tax code, address and POD are neither asked for nor saved.",
        "**Tap a month**: bands, receipt and **🧾 Real bill** (kWh and total paid): the dashboard shows the **difference** from the estimate. **⬇️ CSV** downloads the archive.",
        "**📬 Monthly report**: choose where to send it (phones, email with SMTP, Home Assistant notification); it arrives at 8:00 on the bill day with kWh, cost, comparisons, bands and solar. **📤 Send the last one now** to try it.",
      ],
      sola: "Past months and the report are calculated by Home Assistant from its statistics, with the page's own meter: the report arrives even with the dashboard closed. If you have **Energy Report**, the dashboard shows its monthly cost and forecast, and 'Nduja's report starts off so you don't get two.",
      consigli: [
        "If the bill always counts more kWh than the estimate, the chosen meter doesn't see the whole house.",
      ],
    },
  },
  {
    id: "distacco", dopo: "energia", icona: "⚡", scatto: { p: "energia", scorri: ".ds1", attesa: 1200,
      lay: JSON.stringify({ configured: true, mode: "auto", energy: { impegnata: 3 }, distacco: { on: true, carichi: [{ id: "switch.stufetta_bagno" }, { id: "switch.lavatrice", ciclo: "salta" }, { id: "switch.scaldabagno" }, { id: "switch.forno" }], mai: ["switch.frigo"] } }),
      ls: { mockTipoCasa: "contatore-w", mockCntW: "2900", mockCasa: JSON.stringify({ distacco: { rev: 2, dati: { staccati: [], registro: [
        { q: "2026-11-25T08:12:00+00:00", a: "riattacca", id: "switch.scaldabagno", p: 1700, w: 1200 }, { q: "2026-11-25T07:40:00+00:00", a: "stacca", id: "switch.scaldabagno", p: 3420, w: 1200 },
        { q: "2026-11-24T19:05:00+00:00", a: "stacca", id: "switch.stufetta_bagno", p: 3650, w: 1180 }] } } }) } },
    it: {
      titolo: "Distacco dei carichi",
      sotto: "Stacca da sola le prese prima che salti il contatore.",
      serve: "Nella pagina Energia, **«⚡ Distacco carichi»** fa quello che fanno integrazioni come Power Control. Scegli le prese **in ordine di priorità**, la **soglia** e il **ritardo**: se la casa resta sopra la soglia, la plancia stacca **una presa alla volta** finché si torna sotto; quando c'è di nuovo margine le **riattacca in ordine inverso**, solo quelle staccate da lei. Funziona **anche a plancia chiusa**: crea da sola l'automazione «'Nduja · distacco carichi».",
      tocchi: [
        "**⋮⋮ trascina** (o ▲▼) per l'ordine: in alto le prime da staccare. **🔌 Riaccendi** e **📜 Registro** (ultime 20 volte).",
        "Lavatrice e lavastoviglie: **a metà ciclo la stacco e ti avviso** oppure **la salto**.",
        "**⚙️ Regole**: soglia, ritardo, minuti di margine, «Non riattaccare, avvisami», prese **mai da staccare**, telefoni da avvisare.",
      ],
      sola: "Senza una soglia usa il 110% della potenza impegnata (3 kW → 3,3 kW). Il consumo di una presa senza misuratore lo misura da quanto scende la casa.",
      consigli: [
        "Frigo, congelatore e caldaia vanno tra i «mai da staccare». Dopo l'aggiornamento riavvia Home Assistant.",
        "La pillola ⚡ in alto diventa arancione, poi rossa con ⚠️ prima che stacchi; «⚡ 2 staccate» porta qui.",
      ],
    },
    en: {
      titolo: "Load shedding",
      sotto: "Switches plugs off by itself before the meter trips.",
      serve: "On the Energy page, **«⚡ Load shedding»** does what integrations like Power Control do. Choose the plugs **in priority order**, the **threshold** and the **delay**: if the house stays above the threshold, the dashboard switches off **one plug at a time** until it's back below; when there's headroom again it **switches them back on in reverse order**, only those it switched off. It works **with the dashboard closed too**: it creates the «'Nduja · load shedding» automation by itself.",
      tocchi: [
        "**⋮⋮ drag** (or ▲▼) for the order: the top ones go first. **🔌 Switch on** and **📜 Log** (last 20 times).",
        "Washer and dishwasher: **mid-cycle, switch off and tell you** or **skip it**.",
        "**⚙️ Rules**: threshold, delay, headroom minutes, «Don't, just tell me», **never switch off** plugs, phones to alert.",
      ],
      sola: "Without a threshold it uses 110% of your contracted power (3 kW → 3.3 kW). A plug without a meter is measured by how much the house drops.",
      consigli: [
        "Fridge, freezer and boiler go in «never switch off». After the update, restart Home Assistant.",
        "The ⚡ pill at the top turns orange, then red with ⚠️ before it switches anything off; «⚡ 2 off» brings you here.",
      ],
    },
  },
  {
    id: "stazione", dopo: "meteo", icona: "🏡", scatto: { p: "meteo", ls: { mockCasa: "stazione" }, scorri: ".mt2" },
    it: {
      titolo: "La mia stazione",
      sotto: "I dati veri di casa, prima delle previsioni.",
      serve: "Se hai una **stazione meteo** (Ecowitt, Netatmo, Davis, Tempest, Ambient Weather, Fine Offset) o anche solo un termometro esterno e un pluviometro, in cima alla pagina Meteo c'è **«La mia stazione»**: la temperatura con la **minima e la massima di oggi** e a che ora, percepita, umidità e rugiada, la **pioggia** di oggi, della settimana, del mese e dell'anno, il **vento** con la raffica massima di oggi, la **pressione** con la tendenza delle ultime 3 ore («in calo: possibile peggioramento»), UV e luce. Sotto i grafici delle ultime 24 ore e 7 giorni e il confronto con le previsioni.",
      tocchi: [
        "**Temperatura, Pioggia, Vento, Pressione** e **24 ore / 7 giorni**: scegli il grafico.",
        "**⚙️** (amministratori): correggi i sensori; nella Home mostri la temperatura delle previsioni, della stazione o tutte e due. C'è anche la **☁️ base delle nubi**, stimata da temperatura e rugiada.",
      ],
      sola: "Trova da sola i sensori della stazione (anche con i nomi in inglese delle integrazioni) e scarta quelli dentro casa, delle caldaie e delle piante.",
      consigli: [
        "Il salvaschermo «Meteo» usa i dati veri della stazione.",
      ],
    },
    en: {
      titolo: "My station",
      sotto: "Your home's real readings, before the forecast.",
      serve: "If you have a **weather station** (Ecowitt, Netatmo, Davis, Tempest, Ambient Weather, Fine Offset) or just an outdoor thermometer and a rain gauge, the Weather page starts with **«My station»**: the temperature with **today's low and high** and when, feels-like, humidity and dew point, **rain** today, this week, month and year, **wind** with today's highest gust, **pressure** with the 3-hour trend («falling: weather may get worse»), UV and light. Below, charts of the last 24 hours and 7 days and the comparison with the forecast.",
      tocchi: [
        "**Temperature, Rain, Wind, Pressure** and **24 h / 7 days**: pick the chart.",
        "**⚙️** (admins): fix the sensors; on Home show the forecast temperature, the station's or both. There's also the **☁️ cloud base**, estimated from temperature and dew point.",
      ],
      sola: "It finds the station's sensors by itself (also with the integrations' English names) and skips indoor, boiler and plant sensors.",
      consigli: [
        "The «Weather» screensaver uses the station's real readings.",
      ],
    },
  },
  {
    id: "cielo", dopo: "meteo", icona: "🔭", scatto: { p: "meteo", scorri: ".as1", attesa: 1200 },
    it: {
      titolo: "Cielo stellato",
      sotto: "Con AstroWeather: quando il cielo è buono per osservare.",
      serve: "Se hai l'integrazione **AstroWeather**, nella pagina Meteo compare **«🔭 Cielo stellato»**: la **condizione per osservare** (0-100%, con il giudizio da «pessimo» a «eccellente») che unisce nuvole, seeing, trasparenza, vento, rugiada e Luna; la **notte astronomica** (quando inizia e quando finisce) e le **ore migliori**, con il grafico della notte ora per ora; le **nuvole per quota** (alte, medie, basse) ora per ora; **seeing**, trasparenza, umidità e vento; la **Luna** disegnata con la sua fase e quanta è illuminata; quando sorgono e tramontano Sole e Luna.",
      tocchi: [
        "Le **colonne verdi** del grafico sono le ore da «buono» in su.",
        "**⚙️** della pagina Meteo (amministratori): da che condizione un'ora è «buona» (60%) e se mostrare 🔭 nel Colpo d'occhio.",
      ],
      sola: "Riconosce le entità di AstroWeather dall'integrazione, non dal nome, e non scambia più il suo meteo per quello di casa. Se un dato manca lo scrive e dice perché. Nel **Colpo d'occhio** compare 🔭 in alto quando stanotte il cielo è buono.",
      consigli: [
        "Per le foto del cielo profondo alza la soglia delle ore buone a 75% o più.",
      ],
    },
    en: {
      titolo: "Starry sky",
      sotto: "With AstroWeather: when the sky is good for observing.",
      serve: "If you have the **AstroWeather** integration, the Weather page shows **«🔭 Starry sky»**: the **observing condition** (0-100%, rated from «bad» to «excellent») combining clouds, seeing, transparency, wind, dew and the Moon; the **astronomical night** (when it starts and ends) and the **best hours**, with an hour-by-hour chart of the night; **clouds by height** (high, mid, low) hour by hour; **seeing**, transparency, humidity and wind; the **Moon** drawn in its phase and how much is lit; when the sun and moon rise and set.",
      tocchi: [
        "The **green bars** in the chart are the hours rated «good» or better.",
        "The Weather page's **⚙️** (admins): from which condition an hour is «good» (60%) and whether to show 🔭 in At a glance.",
      ],
      sola: "It recognises AstroWeather's entities by the integration, not by name, and no longer mistakes its weather for the home weather. If a value is missing it says so and why. **At a glance** shows 🔭 at the top when tonight's sky is good.",
      consigli: [
        "For deep-sky photography raise the good-hours threshold to 75% or more.",
      ],
    },
  },
  {
    id: "acqua", scatto: { p: "acqua" },
    it: {
      sotto: "I consumi di acqua e gas, e le perdite.",
      serve: "La gemella dell'Energia: consumo di **oggi** confrontato con un giorno medio, **portata in tempo reale** se hai il sensore, il contatore dell'acqua con le cifre che scorrono e quello del gas con la fiamma. Settimana, mese e anno con i costi; i sensori di perdita.",
      tocchi: [
        "**«Chiudi l'acqua»** (con una valvola dell'acqua): doppio tocco di conferma; poi «Riapri l'acqua».",
        "**Storico**: settimana, mese, anno.",
        "**✏️ / ⚙️** (amministratori): contatori, portata, valvola, sensori di perdita, prezzi.",
      ],
      sola: "Prende i contatori dalla configurazione Energia di Home Assistant, altrimenti cerca i sensori adatti.",
      consigli: [
        "Con un sensore di portata ricevi **«Possibile perdita: l'acqua scorre da 2 ore»** negli Avvisi; minuti e portata minima si scelgono in ⚙️.",
      ],
    },
    en: {
      sotto: "Water and gas usage, and leaks.",
      serve: "Energy's twin: **today's** usage compared with an average day, **live flow** if you have the sensor, the water meter with rolling digits and the gas meter with its flame. Week, month and year with costs; the leak sensors.",
      tocchi: [
        "**«Shut off water»** (with a water valve): double tap to confirm; then «Turn water back on».",
        "**History**: week, month, year.",
        "**✏️ / ⚙️** (admins): meters, flow, valve, leak sensors, prices.",
      ],
      sola: "It takes the meters from Home Assistant's Energy configuration, otherwise it looks for suitable sensors.",
      consigli: [
        "With a flow sensor you get **«Possible leak: water has been flowing for 2 hours»** in Alerts; minutes and minimum flow are set in ⚙️.",
      ],
    },
  },
  {
    id: "clima", scatto: { p: "clima" },
    it: {
      sotto: "Condizionatori, termostati e radiatori, stanza per stanza.",
      serve: "Ogni climatizzatore è **disegnato e animato**: aria fredda o calda più forte con la ventola alta, alette che oscillano solo con l'oscillazione accesa, gocce. Sotto, **cosa sta facendo** in chiaro («Raffredda», «In pausa: 22° raggiunti»), la **barra verso la temperatura** con «mancano 1,5°» e, con un sensore di potenza, **W, kWh e costo** di oggi e del mese.",
      tocchi: [
        "**🔥 Stufa a pellet**: fase (spenta, accensione, in funzione, spegnimento) dalla potenza della presa o dalla stufa WiFi, serbatoio del pellet e avviso «pellet quasi finito»; soglie in ✏️.",
        "**− e +**: temperatura voluta; i pulsanti sotto cambiano modalità; **⏻** accende o spegne. ✏️ → **⚡**: sensore di potenza, soglia e contatore di energia.",
        "**Tocco sul disegno**: la scheda grande con il **cerchio da trascinare** per la temperatura.",
        "✏️ → **🎞️ Aspetto**: animazioni della plancia, le tue immagini o GIF, oppure l'icona.",
        "**📅 e 📊 sotto il termostato**: il programma attivo (pagina dopo) e le **accensioni**, una pastiglia per ora: più è piena, più ha scaldato.",
      ],
      sola: "Separa i circuiti della caldaia dai termostati delle stanze. Se il condizionatore non dice cosa fa, lo stima dalla temperatura e scrive «stimato».",
      consigli: [
        "Nella scheda grande la frase dice anche quanto manca: «Fa 19°, ti porto a 23° in una mezz'ora».",
      ],
    },
    en: {
      sotto: "Air conditioners, thermostats and radiators, room by room.",
      serve: "Each climate device is **drawn and animated**: cold or warm air, stronger with a high fan, louvres that swing only with swing on, droplets. Below, **what it's doing** in plain words («Cooling», «Paused: 22° reached»), a **bar towards the temperature** with «1.5° to go» and, with a power sensor, **W, kWh and cost** for today and the month.",
      tocchi: [
        "**🔥 Pellet stove**: phase (off, lighting, running, shutting down) from the plug's power or the WiFi stove, pellet hopper and «pellet almost empty» alert; thresholds in ✏️.",
        "**− and +**: target temperature; the buttons below change mode; **⏻** turns it on or off. ✏️ → **⚡**: power sensor, threshold and energy meter.",
        "**Tap the drawing**: the big card with the **dial to drag** for the temperature.",
        "✏️ → **🎞️ Look**: the dashboard's animations, your own images or GIFs, or the icon.",
        "**📅 and 📊 under the thermostat**: the active schedule (next page) and the **heating cycles**, one pill per hour: the fuller, the longer it heated.",
      ],
      sola: "It separates boiler circuits from room thermostats. If the air conditioner doesn't say what it's doing, it estimates it from the temperature and writes «estimated».",
      consigli: [
        "In the big card the sentence also says how long it takes: «It's 19°, I'll get you to 23° in about half an hour».",
      ],
    },
  },
  {
    id: "cronotermostato", dopo: "clima", icona: "📅", scatto: { p: "clima", lay: "{\"configured\": true, \"mode\": \"auto\", \"energy\": {\"pv\": [\"sensor.inverter_pv1_power\", \"sensor.inverter_pv2_power\", \"sensor.inverter_pv3_power\"]}, \"crono\": {\"climate.termostato_corridoio\": {\"on\": true, \"pres\": true, \"liv\": {\"c\": 21, \"e\": 18, \"n\": 17}, \"g\": [\"nnnnnnnnnnnnnccceeeeeeeeeeeeeeeeeeeccccccccccnnn\", \"nnnnnnnnnnnnnccceeeeeeeeeeeeeeeeeeeccccccccccnnn\", \"nnnnnnnnnnnnnccceeeeeeeeeeeeeeeeeeeccccccccccnnn\", \"nnnnnnnnnnnnnccceeeeeeeeeeeeeeeeeeeccccccccccnnn\", \"nnnnnnnnnnnnnccceeeeeeeeeeeeeeeeeeeccccccccccnnn\", \"nnnnnnnnnnnnnnnnccccccccccccccccccccccccccccccnn\", \"nnnnnnnnnnnnnnnnccccccccccccccccccccccccccccccnn\"]}}}", clic: '[data-act="crApri"][data-id="climate.termostato_corridoio"]' },
    it: {
      titolo: "Programma del termostato",
      sotto: "Le temperature per giorni e ore, anche a plancia chiusa.",
      serve: "Tocca **📅** sotto un termostato. Con **Netatmo** (anche BTicino Smarther) vedi i **programmi** creati nell'app, con quello attivo in evidenza, e li cambi con un tocco; sotto le **preimpostazioni** (programma, fuori casa, antigelo, massimo) e «fuori casa», «antigelo» o una temperatura **fino a** un'ora scelta. Per tutti c'è il **programma settimanale di 'Nduja**: una griglia giorni × ore con tre temperature, **Comfort**, **Eco** e **Notte**.",
      tocchi: [
        "**Scegli un livello** (☀️ Comfort, 🍃 Eco, 🌙 Notte) e **tocca o trascina** sulle ore per colorarle; − e + cambiano le temperature.",
        "**Tocca un giorno** per vederne gli orari e scriverne uno preciso («Dalle… Alle…»); **📋 Copia** lo mette su lun–ven, sul weekend o su tutta la settimana.",
        "**Modelli pronti**: Casa tutto il giorno, Lavoro 8–18, Weekend. **💾 Salva** accende il programma.",
        "Con il programma acceso: **🏖️ Vacanza dal… al…** e **⏱️ Fino alle…**, poi torna da solo al programma; **«Se non c'è nessuno, Eco»** usa le persone di Home Assistant.",
      ],
      sola: "Crea in Home Assistant l'automazione «'Nduja · programma · <termostato>»: cambia la temperatura a ogni fascia anche a plancia chiusa, e non accende un termostato spento. Spento di partenza; lo cambia solo un amministratore.",
      consigli: [
        "Le fasce dei programmi Netatmo si cambiano nell'app Netatmo o BTicino: Home Assistant non può scriverle.",
        "Se il termostato ha già un programma suo (Netatmo, tado°…), non usarli tutti e due insieme: la plancia lo ricorda.",
      ],
    },
    en: {
      titolo: "Thermostat schedule",
      sotto: "Temperatures by days and hours, even with the dashboard closed.",
      serve: "Tap **📅** under a thermostat. With **Netatmo** (BTicino Smarther too) you see the **schedules** made in its app, with the active one highlighted, and switch them with a tap; below are the **presets** (schedule, away, frost guard, boost) and «away», «frost guard» or a temperature **until** a chosen time. For everyone there's the **'Nduja weekly schedule**: a days × hours grid with three temperatures, **Comfort**, **Eco** and **Night**.",
      tocchi: [
        "**Pick a level** (☀️ Comfort, 🍃 Eco, 🌙 Night) and **tap or drag** over the hours to colour them; − and + change the temperatures.",
        "**Tap a day** to see its times and write an exact one («From… To…»); **📋 Copy** puts it on Mon–Fri, the weekend or the whole week.",
        "**Ready-made**: Home all day, Work 8–18, Weekend. **💾 Save** turns the schedule on.",
        "With the schedule on: **🏖️ Holiday from… to…** and **⏱️ Until…**, then back to the schedule by itself; **«If nobody's home, Eco»** uses Home Assistant's people.",
      ],
      sola: "It creates the «'Nduja · schedule · <thermostat>» automation in Home Assistant: it changes the temperature at each slot even with the dashboard closed, and never turns on a thermostat that's off. Off to start with; only an administrator changes it.",
      consigli: [
        "The slots of Netatmo schedules are changed in the Netatmo or BTicino app: Home Assistant can't write them.",
        "If the thermostat already has its own schedule (Netatmo, tado°…), don't use both at once: the dashboard reminds you.",
      ],
    },
  },
  {
    id: "caldaia", scatto: { p: "caldaia" },
    it: {
      sotto: "La caldaia o la pompa di calore disegnata, con pressione e acqua calda.",
      serve: "La fiamma cresce con la modulazione, l'acqua scorre verso il termosifone e il rubinetto. **Riscaldamento** acceso o spento, estate/inverno, mandata; **acqua calda** con comfort/eco e boost; **pressione** con avviso se è fuori range, codici d'errore in chiaro, manutenzione e consumi del gas con il costo.",
      tocchi: [
        "**− e +**: temperatura di mandata o dell'acqua calda.",
        "**🔧 Manutenzione**: «✅ Fatta oggi» e ogni quanti mesi ricordarla.",
        "**✏️** (amministratori): sensori, comandi, soglie della pressione, prezzo del gas.",
      ],
      sola: "Compare se trova la caldaia: Ariston, myVAILLANT, ViCare, Bosch/Buderus, Remeha/Baxi/De Dietrich, Immergas, ebusd, OpenTherm Gateway, Plugwise, Netatmo e altre, o dai suoi sensori. Senza caldaia collegata ma con un termostato che scalda, compare **dal termostato**. Con **solo la pompa di calore** (Daikin, Panasonic, NIBE…) diventa «♻️ Pompa di calore»: unità esterna, sbrinamento, elettricità e COP; si cambia in ✏️ → «Cosa scalda la casa».",
      consigli: [
        "Non la trova? Pagina Clima → ✏️ → «aggiungila a mano».",
        "**🌡️ Dal termostato**: la fiamma si accende quando il termostato chiede calore; termostati, ore di accensione di oggi e della settimana e il **📅 cronotermostato**. In ✏️: quali termostati, impianto a radiatori o **a pavimento**, dove mostrare il cronotermostato (Caldaia, Clima o tutti e due).",
        "**⚖️ Impianti ibridi**: chi scalda adesso, «Chi scalda», elettricità e gas usati e quale conviene.",
      ],
    },
    en: {
      sotto: "The boiler or heat pump drawn, with pressure and hot water.",
      serve: "The flame grows with modulation, water flows to the radiator and the tap. **Heating** on or off, summer/winter, flow temperature; **hot water** with comfort/eco and boost; **pressure** with a warning when out of range, error codes in plain words, maintenance and gas usage with its cost.",
      tocchi: [
        "**− and +**: flow or hot water temperature.",
        "**🔧 Maintenance**: «✅ Done today» and how many months between services.",
        "**✏️** (admins): sensors, controls, pressure limits, gas price.",
      ],
      sola: "It appears if it finds the boiler: Ariston, myVAILLANT, ViCare, Bosch/Buderus, Remeha/Baxi/De Dietrich, Immergas, ebusd, OpenTherm Gateway, Plugwise, Netatmo and more, or from its sensors. With no connected boiler but a thermostat that heats, it appears **from the thermostat**. With **only a heat pump** (Daikin, Panasonic, NIBE…) it becomes «♻️ Heat pump»: outdoor unit, defrosting, electricity and COP; change it in ✏️ → «What heats the home».",
      consigli: [
        "Not found? Climate page → ✏️ → «add it by hand».",
        "**🌡️ From the thermostat**: the flame lights up when the thermostat calls for heat; thermostats, hours on today and this week and the **📅 programmable thermostat**. In ✏️: which thermostats, radiators or **underfloor** heating, where to show the programmable thermostat (Boiler, Climate or both).",
        "**⚖️ Hybrid systems**: who is heating now, «Who heats», electricity and gas used and which is cheaper.",
      ],
    },
  },
  {
    id: "aria", scatto: { p: "aria" },
    it: {
      sotto: "Com'è l'aria in ogni stanza, e cosa fare.",
      serve: "Per ogni stanza un giudizio semplice: **Ottima, Buona, Discreta, Scarsa**, con particelle che si muovono più fitte quando l'aria è peggiore. CO₂, polveri sottili (PM2.5, PM10), VOC, NO₂, formaldeide, radon, umidità e temperatura; **consigli** in parole semplici con il pulsante per agire («In camera la CO₂ è alta: apri la finestra 10 minuti»); purificatori, deumidificatori e umidificatori con il filtro. In cima il **🍄 rischio muffa**: «Nessun rischio in casa», «Rischio moderato: Camera (64% vicino alla parete)» o «⚠️ Rischio elevato: Bagno (73% vicino alla parete)»: la percentuale è l'umidità vicino alla parete più fredda, non quella della stanza.",
      tocchi: [
        "**Tocco su una stanza**: ogni valore sulla sua scala colorata.",
        "**Tocco su un valore**: grafico di 24 ore, 7 o 30 giorni.",
        "**🍄 Muffa**: il valore da 0 a 100 e da dove viene: il tuo sensore della muffa (per esempio «Mold Indicator») o il calcolo della plancia da temperatura, umidità e temperatura di fuori.",
        "**ℹ️** spiega soglie e rischio muffa; **⚙️** (amministratori) cambia soglie (muffa: 60 e 70), isolamento delle pareti e quando mostrare la scheda nella Home.",
      ],
      sola: "Compare solo se hai sensori dell'aria o della muffa, purificatori o deumidificatori. I sensori senza stanza vanno nella stanza che hanno nel nome; quelli di fuori (stazione meteo, servizi online) servono ai consigli, non sono stanze.",
      consigli: [
        "Se una stanza resta «Scarsa» per più di 30 minuti, o il rischio muffa è elevato, arriva un avviso nella Home.",
        "Una stanza che non vedi: ✏️ Modifica → «＋ Aggiungi una stanza che non vedo».",
      ],
    },
    en: {
      sotto: "How the air is in each room, and what to do.",
      serve: "Each room gets a simple rating: **Excellent, Good, Fair, Poor**, with particles moving more densely when the air is worse. CO₂, fine dust (PM2.5, PM10), VOC, NO₂, formaldehyde, radon, humidity and temperature; plain-words **tips** with a button to act («CO₂ is high in the bedroom: open the window for 10 minutes»); purifiers, dehumidifiers and humidifiers with their filter. At the top the **🍄 mould risk**: «No risk at home», «Moderate risk: Bedroom (64% near the wall)» or «⚠️ High risk: Bathroom (73% near the wall)»: the percentage is the humidity near the coldest wall, not the room's.",
      tocchi: [
        "**Tap a room**: each value on its coloured scale.",
        "**Tap a value**: 24-hour, 7- or 30-day chart.",
        "**🍄 Mould**: the 0–100 value and where it comes from: your mould sensor (for example «Mold Indicator») or the dashboard's calculation from temperature, humidity and outdoor temperature.",
        "**ℹ️** explains thresholds and mould risk; **⚙️** (admins) changes thresholds (mould: 60 and 70), wall insulation and when to show the card on Home.",
      ],
      sola: "It appears only if you have air or mould sensors, purifiers or dehumidifiers. Sensors without a room go to the room in their name; outdoor ones (weather station, online services) feed the tips, they're not rooms.",
      consigli: [
        "If a room stays «Poor» for more than 30 minutes, or the mould risk is high, you get an alert on Home.",
        "A room you don't see: ✏️ Edit → «＋ Add a room I don't see».",
      ],
    },
  },
  {
    id: "tapparelle", scatto: { p: "tapparelle" },
    it: {
      sotto: "Tapparelle, veneziane e tende, ognuna disegnata.",
      serve: "Ogni tapparella **sale e scende con la posizione vera** (le veneziane girano le lamelle, le tende si aprono dal centro). **Gruppi rapidi** per tutta la casa, un piano, una stanza o un lato; **scenari** come «Notte» o «Sole forte»; **automatismi** facoltativi (chiudi al tramonto, mezze chiuse col caldo, non chiudere con la finestra aperta).",
      tocchi: [
        "**Trascina sulla finestra disegnata**: la porti dove vuoi; oppure ▲ ■ ▼.",
        "**Tutte su · Metà · Tutte giù**: per casa, piano, stanza o lato.",
        "**✏️**: nome, stanza, lato della casa, aspetto e sensore della finestra.",
      ],
      sola: "Cancelli e garage non finiscono qui: stanno negli Accessi della Sicurezza. Trova da sola il sensore della finestra di ogni tapparella, quando c'è.",
      consigli: [
        "Gli scenari si salvano come script di Home Assistant (etichetta «'Nduja») e si aggiungono ai Momenti con un tocco.",
      ],
    },
    en: {
      sotto: "Roller shutters, blinds and curtains, each one drawn.",
      serve: "Each cover **goes up and down with its real position** (blinds tilt their slats, curtains open from the middle). **Quick groups** for the whole house, a floor, a room or a side; **scenes** like «Night» or «Strong sun»; optional **automations** (close at sunset, half closed when it's hot, don't close with the window open).",
      tocchi: [
        "**Drag on the drawn window**: move it where you want; or ▲ ■ ▼.",
        "**All up · Half · All down**: for house, floor, room or side.",
        "**✏️**: name, room, side of the house, look and window sensor.",
      ],
      sola: "Gates and garages don't end up here: they're in Security's Access. It finds each cover's window sensor by itself, when there is one.",
      consigli: [
        "Scenes are saved as Home Assistant scripts (label «'Nduja») and added to Moments in one tap.",
      ],
    },
  },
  {
    id: "dispositivi", scatto: { p: "dispositivi" },
    it: {
      sotto: "Prese, interruttori, ventilatori e serrature, stanza per stanza.",
      serve: "Tutto quello che si accende e si spegne e non ha una pagina sua, diviso per stanza, con lo stato e il consumo quando c'è.",
      tocchi: [
        "**Tocco sull'interruttore**: acceso o spento.",
        "**✏️ Modifica**: ＋ aggiungi, ✏️ nome e stanza, ✕ togli, trascina per l'ordine.",
        "**💡 Sembra una luce: spostala tra le Luci?** Sotto le prese con un nome da luce (lampada, faro, giardino, insegna…): **Sposta** la mette tra le Luci, ✕ non lo chiede più.",
      ],
      sola: "Luci, tapparelle, irrigazione, purificatori e accessi hanno le loro pagine e qui non si ripetono.",
      consigli: [
        "Una presa che accende una lampada? ✏️ sulla presa → **💡 È una luce**: da lì in poi è una luce, conta nelle stanze e in «Spegni tutte le luci».",
      ],
    },
    en: {
      sotto: "Plugs, switches, fans and locks, room by room.",
      serve: "Everything that turns on and off and doesn't have its own page, by room, with its state and power use when available.",
      tocchi: [
        "**Tap the switch**: on or off.",
        "**✏️ Edit**: ＋ add, ✏️ name and room, ✕ remove, drag to reorder.",
        "**💡 Looks like a light: move it to Lights?** Under plugs with a light-like name (lamp, spotlight, garden, sign…): **Move** puts it in Lights, ✕ stops asking.",
      ],
      sola: "Lights, covers, irrigation, purifiers and access points have their own pages and don't repeat here.",
      consigli: [
        "A plug that powers a lamp? ✏️ on the plug → **💡 It's a light**: from then on it's a light, it counts in rooms and in «Turn off all the lights».",
      ],
    },
  },
  {
    id: "batterie", scatto: { p: "batterie" },
    it: {
      sotto: "Tutte le pile di casa, dalla più scarica.",
      serve: "Sensori, telecomandi, serrature: **una riga per dispositivo** con la pila colorata, la stanza, il tipo di pila e da quanto non si fa sentire. «🛒 Ti servono: 2 × CR2032, 1 × AA» per la spesa.",
      tocchi: [
        "**Filtri**: tutte, da cambiare, per stanza.",
        "**🔄 Ho cambiato la pila**: registra la data del cambio.",
        "**✏️** (amministratori): soglia per tutta la casa o per dispositivo, tipo e numero di pile, nascondi.",
      ],
      sola: "Trova da sola tutte le pile, senza doppioni; restano fuori i telefoni, l'auto e la batteria di casa. Se un dispositivo tace da giorni lo dice: «forse è scarica o scollegata».",
      consigli: [
        "Gli avvisi «pila scarica» della Home e del telefono seguono le soglie scelte qui.",
      ],
    },
    en: {
      sotto: "All the batteries in your home, lowest first.",
      serve: "Sensors, remotes, locks: **one row per device** with a coloured battery, the room, the battery type and how long since it was last heard. «🛒 You need: 2 × CR2032, 1 × AA» for shopping.",
      tocchi: [
        "**Filters**: all, to replace, by room.",
        "**🔄 I changed the battery**: records the date.",
        "**✏️** (admins): threshold for the whole house or per device, type and number of batteries, hide.",
      ],
      sola: "It finds every battery by itself, without duplicates; phones, the car and the home battery stay out. If a device has been silent for days it says so: «maybe flat or disconnected».",
      consigli: [
        "The «low battery» alerts on Home and on the phone follow the thresholds set here.",
      ],
    },
  },
  {
    id: "elettrodomestici", scatto: { p: "elettrodomestici" },
    it: {
      sotto: "Lavatrice, asciugatrice, lavastoviglie, forno: cosa fanno e quando finiscono.",
      serve: "Ogni elettrodomestico è **animato secondo la fase**: sotto il disegno la fase in grande (pesatura, lavaggio, risciacquo, centrifuga, asciugatura, antipiega, finito), dall'elettrodomestico o **stimata dai consumi**, con l'**anello di avanzamento**, «fine alle 11:40», i passi del programma e i dettagli (temperatura, giri, risciacqui). Potenza, **kWh e costo del ciclo**, l'**ultimo ciclo** e i **cicli del mese e dell'anno**.",
      tocchi: [
        "**🧼 Sanificazione** di lavatrice e lavastoviglie: lavaggi e giorni al prossimo lavaggio di sanificazione, «✓ Fatto» per azzerare; ogni quanti in ✏️. In ✏️ anche **🔊 Sanificazione annunciata** e **🔊 Annuncia «ha finito»**: lo dicono le casse (Alexa, Google…), solo di giorno.",
        "**Tocco**: la scheda grande con l'anello di quanto manca, «finisco alle…», pausa e riprendi quando si può.",
        "**✏️ → «Quando è in funzione e quando ha finito»**: watt e minuti, ciclo più breve, quiete dopo la fine e avviso; **«Fase stimata dai consumi»**: i watt di riscaldamento, centrifuga e asciugatura.",
        "✏️ → aspetto: animazioni della plancia, le tue immagini o GIF, oppure l'icona.",
      ],
      sola: "Li riconosce da prese con il consumo e dalle integrazioni (SmartThings, Home Connect, LG ThinQ, Miele): fase e avanzamento li trova da sola. Il costo usa il prezzo della pagina Energia.",
      consigli: [
        "Con «Frasi degli oggetti» negli Avvisi leggi «La lavatrice ha finito, 38 minuti in anticipo».",
      ],
    },
    en: {
      sotto: "Washing machine, dryer, dishwasher, oven: what they're doing and when they'll finish.",
      serve: "Each appliance is **animated by phase**: under the drawing the phase in large type (weighing, washing, rinsing, spinning, drying, anti-crease, done), from the appliance or **estimated from power**, with a **progress ring**, «ends at 11:40», the programme steps and details (temperature, spin, rinses). Power, the **cycle's kWh and cost**, the **last cycle** and **cycles this month and year**.",
      tocchi: [
        "**🧼 Sanitising wash** for washer and dishwasher: washes and days to the next one, «✓ Done» to reset; how often in ✏️. Also in ✏️, **🔊 Announced sanitising wash** and **🔊 Announce «is done»**: the speakers (Alexa, Google…) say it, daytime only.",
        "**Tap**: the big card with a ring showing what's left, «I'll finish at…», pause and resume when possible.",
        "**✏️ → «When it's running and when it's done»**: watts and minutes, shortest cycle, quiet time after the end and alert; **«Phase estimated from power»**: the heating, spin and drying watts.",
        "✏️ → look: the dashboard's animations, your own images or GIFs, or the icon.",
      ],
      sola: "It recognises them from plugs with power metering and from integrations (SmartThings, Home Connect, LG ThinQ, Miele): it finds phase and progress by itself. The cost uses the Energy page price.",
      consigli: [
        "With «Object sentences» in Alerts you read «The washing machine is done, 38 minutes early».",
      ],
    },
  },
  {
    id: "musica", scatto: { p: "musica" },
    it: {
      sotto: "La musica di casa: dove ascoltare, cosa ascoltare.",
      serve: "In cima le tue **📻 Radio**: tocchi il logo e la stazione parte sulle casse scelte (anche più insieme), con il volume e ⏹; la **⏰ radio sveglia** suona anche a plancia chiusa. Poi scegli **dove ascolti**: questo dispositivo (telefono, tablet o PC), una cassa di Home Assistant (Alexa, Google/Nest, Sonos…) o un gruppo. Sfoglia musica e radio con le copertine; il **mini lettore** resta in basso mentre cambi pagina. Con **Music Assistant** cerchi brani, artisti, playlist e radio.",
      tocchi: [
        "**Tocco sulla copertina** di una cassa: la scheda grande con il cerchio del volume da trascinare; **tocco lungo** = muto.",
        "**⇄ Sposta su…**: passa la musica da una cassa all'altra.",
        "**☆**: playlist e radio tra i **Preferiti** di tutta la casa.",
        "**📻 ✏️** (amministratori): cerca le radio su Radio Browser o aggiungile con l'indirizzo; **✏️ Cambia** sceglie su quali casse suonano.",
      ],
      sola: "Sugli Echo la radio parte con TuneIn, sulle altre casse con il flusso della stazione. Se hai già un package per le web radio, 'Nduja usa le sue stazioni e la sua sveglia. Ogni cassa mostra solo i comandi che supporta. Le TV vanno nella pagina Media.",
      consigli: [
        "Nella scheda grande «＋ Unisci» e «Stacca» fanno suonare più casse insieme.",
      ],
    },
    en: {
      sotto: "Music at home: where to listen, what to listen to.",
      serve: "At the top your **📻 Radio** stations: tap a logo and the station plays on the chosen speakers (several together too), with volume and ⏹; the **⏰ radio alarm** plays even with the dashboard closed. Then pick **where you listen**: this device (phone, tablet or PC), a Home Assistant speaker (Alexa, Google/Nest, Sonos…) or a group. Browse music and radio with covers; the **mini player** stays at the bottom while you change page. With **Music Assistant** you search tracks, artists, playlists and radio.",
      tocchi: [
        "**Tap a speaker's cover**: the big card with the volume dial to drag; **long press** = mute.",
        "**⇄ Move to…**: moves the music from one speaker to another.",
        "**☆**: playlists and radio in the house's **Favourites**.",
        "**📻 ✏️** (admins): search stations on Radio Browser or add them by address; **✏️ Change** picks which speakers they play on.",
      ],
      sola: "On Echo devices the station starts via TuneIn, on the other speakers with the station's stream. If you already have a web radio package, 'Nduja uses its stations and its alarm. Each speaker only shows the controls it supports. TVs go to the Media page.",
      consigli: [
        "In the big card «＋ Join» and «Unjoin» make several speakers play together.",
      ],
    },
  },
  {
    id: "auto", scatto: { p: "auto" },
    it: {
      sotto: "La tua auto: batteria, ricarica, posizione e comandi.",
      serve: "Foto dell'auto, batteria e autonomia, **ricarica** (velocità, tempo che manca, limite), posizione e comandi: apri e chiudi, clima, baule, ricarica.",
      tocchi: [
        "**Comandi**: per aprire serve il **doppio tocco** di conferma.",
        "**✏️**: correggi i sensori, sotto quale % la batteria è bassa, quali comandi tenere.",
      ],
      sola: "Compare solo se in Home Assistant c'è un'auto (Tesla, BMW, VW, Kia/Hyundai, Renault, Polestar, Mercedes…) e trova da sola la sua foto.",
      consigli: [
        "Un'auto non riconosciuta si aggiunge in fondo alla pagina; «🚫 Nessuno» per i sensori che la tua auto non ha.",
      ],
    },
    en: {
      sotto: "Your car: battery, charging, location and controls.",
      serve: "A photo of the car, battery and range, **charging** (speed, time left, limit), location and controls: lock and unlock, climate, boot, charging.",
      tocchi: [
        "**Controls**: unlocking needs a **double tap** to confirm.",
        "**✏️**: fix sensors, below which % the battery is low, which controls to keep.",
      ],
      sola: "It appears only if Home Assistant has a car (Tesla, BMW, VW, Kia/Hyundai, Renault, Polestar, Mercedes…) and finds its photo by itself.",
      consigli: [
        "Add an unrecognised car at the bottom of the page; «🚫 None» for sensors your car doesn't have.",
      ],
    },
  },
  {
    id: "wallbox", dopo: "auto", icona: "🔌", scatto: { p: "auto", scorri: ".wb1" },
    it: {
      titolo: "Wallbox",
      sotto: "La colonnina di ricarica: stato, potenza, costo e comandi.",
      serve: "La colonnina è **disegnata** con il cavo, e quando carica l'energia scorre verso l'auto. Accanto lo **stato** (libera, auto collegata, in pausa, in carica, finita, errore), la potenza di adesso, la corrente, l'energia della ricarica e quella totale e il **costo della ricarica** col prezzo della pagina Energia. Se l'auto collegata è in Home Assistant vedi anche batteria e autonomia.",
      tocchi: [
        "**Avvia / Ferma**, **Pausa / Riprendi**, la **corrente di ricarica** e la modalità **solare/eco**, se la wallbox li ha.",
        "**✏️**: nome, auto abbinata, ogni sensore e comando (✨ automatico, a mano o 🚫 nessuno), prezzo della ricarica, scheda nella Home.",
      ],
      sola: "Riconosce Wallbox, Easee, Zaptec, go-e, OCPP, openWB, evcc, zappi, Ohme, Pod Point, Tesla Wall Connector e altre, anche dal produttore o dal nome. Sta nella pagina Auto, o in una pagina sua se non hai auto.",
      consigli: [
        "Colonnina collegata con Modbus o MQTT? «＋ Aggiungi una wallbox» e scegli i sensori in ✏️. Nella Home la scheda «Wallbox» compare quando c'è un'auto collegata.",
      ],
    },
    en: {
      titolo: "EV charger",
      sotto: "The charging station: status, power, cost and controls.",
      serve: "The charger is **drawn** with its cable, and while charging the energy flows to the car. Next to it the **status** (free, car plugged in, paused, charging, done, error), power now, current, session and total energy and the **charging cost** at the Energy page price. If the plugged-in car is in Home Assistant you also see battery and range.",
      tocchi: [
        "**Start / Stop**, **Pause / Resume**, the **charging current** and **solar/eco** mode, if the charger has them.",
        "**✏️**: name, paired car, every sensor and control (✨ automatic, by hand or 🚫 none), charging price, Home card.",
      ],
      sola: "It recognises Wallbox, Easee, Zaptec, go-e, OCPP, openWB, evcc, zappi, Ohme, Pod Point, Tesla Wall Connector and more, also by maker or name. It sits in the Car page, or a page of its own if you have no car.",
      consigli: [
        "Charger connected via Modbus or MQTT? «＋ Add a charger» and pick the sensors in ✏️. On Home the «Charger» card appears while a car is plugged in.",
      ],
    },
  },
  {
    id: "carburante", scatto: { p: "carburante" },
    it: {
      sotto: "I prezzi dei distributori vicino a casa, ogni mattina.",
      serve: "Per ogni carburante acceso il **prezzo più basso in zona** in grande, la media e il massimo (self e servito) e la **tendenza**: ↓ verde quando costa meno del solito, ↑ arancione quando costa di più. Sotto i **5 distributori più economici** con marchio, indirizzo, prezzo e distanza, una **mappa** disegnata con la casa e i distributori, l'andamento degli ultimi 30 giorni e **il pieno**: quanto costa al più economico e quanto risparmi sulla media.",
      tocchi: [
        "**Un carburante** in alto: classifica, mappa, grafico e pieno passano a quello; **self / servito** nella classifica.",
        "**Un distributore** (o il suo numero sulla mappa): si apre la strada in Google Maps, o in Mappe su iPhone.",
        "**⚙️ Avvisi e scelte** (amministratori): da quanto si segnala la tendenza, «avvisami quando scende sotto … €», il telefono, le zone e i blueprint dell'integrazione.",
      ],
      sola: "Compare con Fuel Prices Italy (Marketplace, dati aperti del MIMIT). Ogni voce dell'integrazione (casa, lavoro…) è una zona.",
      consigli: [
        "I litri del serbatoio li scrivi nel riquadro del pieno: restano su quel dispositivo. Nella Home la scheda «Carburante»: con ⚙️ (in Modifica) scegli quale prezzo mostrare in grande.",
      ],
    },
    en: {
      titolo: "Fuel",
      sotto: "Prices at the stations near home, every morning.",
      serve: "For every fuel turned on the **lowest price in the area** in large type, the average and the highest (self and full service) and the **trend**: green ↓ when it costs less than usual, orange ↑ when it costs more. Below, the **5 cheapest stations** with brand, address, price and distance, a **map** drawn with home and stations, the last 30 days and **a full tank**: what it costs at the cheapest and how much you save on the average.",
      tocchi: [
        "**A fuel** at the top: ranking, map, chart and full tank switch to it; **self / full service** in the ranking.",
        "**A station** (or its number on the map): directions open in Google Maps, or Apple Maps on iPhone.",
        "**⚙️ Alerts and options** (administrators): how big a trend to point out, «alert me when it drops below … €», the phone, the areas and the integration's blueprints.",
      ],
      sola: "It appears with Fuel Prices Italy (Marketplace, Italian MIMIT open data). Each integration entry (home, work…) is an area.",
      consigli: [
        "Write your tank size in the full-tank box: it stays on that device. On Home the «Fuel» card: with ⚙️ (in Edit) choose which price to show big.",
      ],
    },
  },
  {
    id: "alexa", scatto: { p: "alexa" },
    it: {
      sotto: "I tuoi Echo, i loro volumi e i messaggi.",
      serve: "Ogni Echo è **disegnato** come il suo modello (Show con l'ora e il meteo, Dot, Pop, Studio…) con una barra del volume grande nel suo colore. Quando qualcuno dice «Alexa…» il suo Echo **si accende** sullo schermo e compare la frase detta. Sotto i **messaggi**: annuncio o voce a uno, a più Echo o a tutti.",
      tocchi: [
        "**Barra del volume**: trascinala; 🔈 accanto = muto.",
        "**Messaggi**: scegli a chi, scrivi, **📢 Annuncio** o **🗣️ Parla**; frasi pronte e ultimi messaggi a un tocco (✕ ne toglie uno, «Cancella tutti» li toglie tutti).",
        "**✨ Chiedi ad Alexa**: scrivi un comando come se lo dicessi.",
        "**📢 Annunci** (amministratori): **volume di giorno e di notte** da solo agli orari (con «Applica adesso»), **messaggi a orario** (giorni, più testi a caso, «solo se c'è qualcuno in casa») con interruttore, ✏️ e 🗑.",
      ],
      sola: "Compare con **Alexa Media Player** (dal Marketplace). Fire TV, Echo Auto e quelli non disponibili vanno in «Altri». I messaggi arrivano anche a **Google, Nest e Sonos** con la sintesi vocale di Home Assistant: senza Echo la pagina si chiama «Annunci».",
      consigli: [
        "Con ✏️ scegli colore, nome, ordine e le frasi pronte. In Home c'è la scheda «Manda un messaggio».",
      ],
    },
    en: {
      sotto: "Your Echos, their volumes and messages.",
      serve: "Each Echo is **drawn** like its model (Show with time and weather, Dot, Pop, Studio…) with a big volume bar in its colour. When someone says «Alexa…» their Echo **lights up** on screen with the words spoken. Below are the **messages**: announcement or voice to one, several or all Echos.",
      tocchi: [
        "**Volume bar**: drag it; 🔈 next to it = mute.",
        "**Messages**: choose who, type, **📢 Announce** or **🗣️ Speak**; ready phrases and recent messages in one tap (✕ removes one, «Delete all» clears them).",
        "**✨ Ask Alexa**: type a command as if you were saying it.",
        "**📢 Announcements** (admins): **day and night volume** set by itself at the chosen times (with «Apply now»), **timed messages** (days, several texts at random, «only if someone is home») with a switch, ✏️ and 🗑.",
      ],
      sola: "It appears with **Alexa Media Player** (from the Marketplace). Fire TV, Echo Auto and unavailable ones go to «Others». Messages also reach **Google, Nest and Sonos** with Home Assistant's text-to-speech: without an Echo the page is called «Announcements».",
      consigli: [
        "With ✏️ choose colour, name, order and ready phrases. Home has a «Send a message» card.",
      ],
    },
  },
  {
    id: "media", scatto: { p: "media" },
    it: {
      sotto: "TV, decoder e box, con il telecomando.",
      serve: "Ogni schermo con quello che è in onda, accensione, sorgente e volume; un **telecomando virtuale** (frecce e OK, indietro, home, menu, volume, canali, numeri) e le **app di streaming** come pulsanti grandi.",
      tocchi: [
        "**Tocco sullo schermo**: la scheda grande con la TV disegnata e il telecomando; **tocco lungo** = spegni.",
        "**Telecomando**: mostra solo i tasti che funzionano; in ✏️ dai a un tasto un comando tuo.",
        "**App**: un tocco la apre. In ✏️ **➕ Aggiungi app** metti le tue (NOW, DAZN…); su Android TV con l'integrazione Android Debug Bridge leggo quelle installate e le apro davvero.",
        "**📡 Canali**: i canali preferiti come pulsanti, un tocco e la TV va su quel numero. In ✏️ «Scegli i canali»: con LG webOS li leggi dalla TV (🛰️ satellite e 📡 terrestre separati), con le altre li scrivi a mano.",
      ],
      sola: "Compare se hai TV, decoder, Apple TV, Chromecast, Fire TV, console o telecomandi; manda i comandi giusti per Android/Google TV, Apple TV, Samsung, LG, Sony, Philips e Fire TV.",
      consigli: [
        "Una cassa scambiata per TV? «🔊 È una cassa» la sposta in Musica.",
        "La stessa TV da più integrazioni è una voce sola; in ✏️ «✂️ Separa» la divide, «🔗 Unisci» la mette insieme.",
      ],
    },
    en: {
      sotto: "TVs, set-top boxes and streamers, with the remote.",
      serve: "Each screen with what's on, power, source and volume; a **virtual remote** (arrows and OK, back, home, menu, volume, channels, numbers) and **streaming apps** as big buttons.",
      tocchi: [
        "**Tap the screen**: the big card with the TV drawn and the remote; **long press** = off.",
        "**Remote**: only the keys that work; in ✏️ give a key your own command.",
        "**Apps**: one tap opens it. In ✏️ **➕ Add app** puts in your own (NOW, DAZN…); on Android TV, with the Android Debug Bridge integration, I read the installed ones and really open them.",
        "**📡 Channels**: your favourite channels as buttons, one tap and the TV goes to that number. In ✏️ «Choose the channels»: with LG webOS you read them from the TV (🛰️ satellite and 📡 terrestrial kept apart), with the others you type them in.",
      ],
      sola: "It appears if you have TVs, set-top boxes, Apple TV, Chromecast, Fire TV, consoles or remotes; it sends the right commands for Android/Google TV, Apple TV, Samsung, LG, Sony, Philips and Fire TV.",
      consigli: [
        "A speaker mistaken for a TV? «🔊 It's a speaker» moves it to Music.",
        "The same TV from several integrations is one entry; in ✏️ «✂️ Separate» splits it, «🔗 Join» puts it together.",
      ],
    },
  },
  {
    id: "film", scatto: { p: "film" },
    it: {
      sotto: "Film, serie e TV in diretta da Jellyfin o Emby, da far partire sulla TV.",
      serve: "La tua libreria **Jellyfin** con le locandine: **Continua a guardare**, **Aggiunti di recente** e tutti i titoli, con filtri Film / Serie TV, generi, ordine e ricerca. Se Jellyfin ha la **TV in diretta**, i canali con il programma in onda. Con **qBittorrent** anche i **⬇️ Download**.",
      tocchi: [
        "**Tocco su una locandina**: la scheda con trama, durata, voto e, per le serie, gli episodi con **il prossimo da vedere già scelto**.",
        "**Dove vuoi guardarlo?** La **TV** (si accende da sola, apre Jellyfin e parte), un altro lettore Jellyfin aperto o **questo dispositivo** (Jellyfin nel browser).",
        "**In riproduzione**: in cima alla pagina e nella Home, con la barra, «mancano…» e ⏯ ⏹.",
      ],
      sola: "Compare con l'integrazione ufficiale **Jellyfin** di Home Assistant (niente indirizzi, chiavi o script da scrivere) oppure con un server **Emby**: in **✨ Cosa puoi aggiungere** → **🟢 Collega Emby** scrivi l'indirizzo e una chiave API di Emby (Impostazioni di Emby → Avanzate → Chiavi API). Le immagini passano da Home Assistant, anche fuori casa.",
      consigli: [
        "In **✏️ Modifica** abbini ogni TV al suo lettore Jellyfin (lo propone da solo per stanza, nome o marca) e scegli il sensore dello spazio libero del disco.",
        "Il lettore Jellyfin della TV compare in Home Assistant la prima volta che apri l'app Jellyfin sulla TV. Con Emby la TV si abbina al suo dispositivo in Emby, che compare quando l'app Emby è aperta.",
      ],
    },
    en: {
      sotto: "Movies, series and live TV from Jellyfin or Emby, to start on the TV.",
      serve: "Your **Jellyfin** library with posters: **Continue watching**, **Recently added** and every title, with Movies / TV series filters, genres, order and search. If Jellyfin has **live TV**, the channels with what's on now. With **qBittorrent** also **⬇️ Downloads**.",
      tocchi: [
        "**Tap a poster**: the card with plot, length, rating and, for series, the episodes with **the next one to watch already picked**.",
        "**Where do you want to watch it?** The **TV** (turns on by itself, opens Jellyfin and starts), another open Jellyfin player or **this device** (Jellyfin in the browser).",
        "**Now playing**: at the top of the page and on Home, with the bar, «… left» and ⏯ ⏹.",
      ],
      sola: "It appears with Home Assistant's official **Jellyfin** integration (no addresses, keys or scripts to write) or with an **Emby** server: in **✨ What you can add** → **🟢 Connect Emby** enter the address and an Emby API key (Emby settings → Advanced → API Keys). Images go through Home Assistant, also away from home.",
      consigli: [
        "In **✏️ Edit** pair each TV with its Jellyfin player (it suggests one by room, name or brand) and pick the free-space sensor of the disk.",
        "The TV's Jellyfin player shows up in Home Assistant the first time you open the Jellyfin app on the TV. With Emby the TV pairs with its Emby device, which shows up while the Emby app is open.",
      ],
    },
  },
  {
    id: "robot", scatto: { p: "robot" },
    it: {
      sotto: "Il robot aspirapolvere: stato, mappa, stanze, mocio, ultime pulizie, ricambi.",
      serve: "Il robot visto dall'alto mentre pulisce, torna alla base o si ricarica; batteria, mappa (quella del piano in uso), pulizia per stanza, impostazioni rapide, il **💧 mocio** (umidità e lavaggio dei moci, quando il robot lava), le **🕘 ultime pulizie**, lo stato di spazzole e filtri e la **🏠 Base**: svuotamento, lavaggio dei panni, acqua pulita e sporca, asciugatura.",
      tocchi: [
        "**Pulisci tutto · Pausa · Alla base**: pulsanti grandi; «Trova» lo fa suonare.",
        "**Pulisci solo alcune stanze**: toccale nell'ordine in cui vuoi pulirle.",
        "**💧 Mocio**: il cursore dell'umidità invia quando lo lasci; con «solo aspira» compare solo la riga che lo ricorda.",
        "**🕘 Ultime pulizie**: tocca una pulizia per vedere il percorso a tutta scheda (Dreame); con gli altri robot l'ultima pulizia dai sensori.",
        "**Tocco sulla mappa**: a tutto schermo, dal vivo; pizzica per ingrandire, trascina, **🔄** la gira.",
        "**✏️**: mappa (anche di un altro dispositivo, **Normale** o **Grande**), base e suoi comandi, soglia dei ricambi, passate.",
      ],
      sola: "Compare se c'è un robot in Home Assistant. Mappa e base le trova da solo; se la mappa manca, la scheda dice cosa installare per la tua marca.",
      consigli: [
        "Nella scheda grande la frase racconta cosa fa: «Sto pulendo la cucina, poi il corridoio».",
      ],
    },
    en: {
      sotto: "The robot vacuum: state, map, rooms, mop, recent cleanings, parts.",
      serve: "The robot seen from above while it cleans, goes home or charges; battery, map (the floor in use), room cleaning, quick settings, the **💧 mop** (wetness and mop washing, when the robot mops), **🕘 recent cleanings**, the state of brushes and filters and the **🏠 Dock**: emptying, mop washing, clean and dirty water, drying.",
      tocchi: [
        "**Clean all · Pause · Dock**: big buttons; «Locate» makes it beep.",
        "**Clean some rooms only**: tap them in the order you want them cleaned.",
        "**💧 Mop**: the wetness slider sends when you let go; with «vacuum only» there's just the line that says so.",
        "**🕘 Recent cleanings**: tap one to see its path full card (Dreame); with other robots, the last cleaning from the sensors.",
        "**Tap the map**: full screen, live; pinch to zoom, drag, **🔄** rotates it.",
        "**✏️**: map (from another device too, **Normal** or **Large**), dock and its controls, parts threshold, passes.",
      ],
      sola: "It appears if Home Assistant has a robot vacuum. It finds map and dock by itself; if the map is missing, the card says what to install for your brand.",
      consigli: [
        "In the big card the sentence tells what it's doing: «I'm cleaning the kitchen, then the hallway».",
      ],
    },
  },
  {
    id: "stampante3d", scatto: { p: "stampante3d" },
    it: {
      sotto: "La stampante 3D: la stampa in corso, le temperature, la telecamera e le bobine.",
      serve: "Una scheda per ogni stampante: il **disegno** con il pezzo che cresce mentre stampa, l'**avanzamento** con lo strato, l'**ora di fine** e il tempo che manca, il nome del file con l'anteprima del pezzo. Sotto le **temperature** di ugello, piatto e camera (adesso e obiettivo) e le **ventole**; a destra la **telecamera**, la luce, la **velocità di stampa** e i **filamenti** dell'AMS con il colore, il tipo e quello in uso.",
      tocchi: [
        "**Pausa · Riprendi · Stop**: Stop chiede un secondo tocco, per non fermare una stampa per sbaglio.",
        "**Telecamera**: si apre in diretta con lo stesso lettore delle Telecamere.",
        "**Velocità**: Silenziosa, Standard, Sport o Massima, cambia subito.",
        "**✏️**: per quante ore resta l'avviso «Stampa finita» nella Home; **📱** l'avviso sul telefono a fine stampa.",
      ],
      sola: "Compare con l'integrazione **Bambu Lab** (da HACS): stampante, AMS e telecamera le trova da sola, anche se ne hai più di una. Nella Home gli Avvisi dicono «Stampa finita» e gli errori della stampante.",
      consigli: [
        "L'avviso sul telefono a fine stampa sta in Home → Avvisi → 📱, insieme agli altri: si salva in Home Assistant e arriva anche a plancia chiusa.",
      ],
    },
    en: {
      sotto: "The 3D printer: the current print, temperatures, camera and spools.",
      serve: "One card per printer: the **drawing** with the part growing as it prints, the **progress** with the layer, the **end time** and the time left, the file name with the part preview. Below, the **temperatures** of nozzle, bed and chamber (now and target) and the **fans**; on the right the **camera**, the light, the **print speed** and the AMS **filaments** with colour, type and the one in use.",
      tocchi: [
        "**Pause · Resume · Stop**: Stop asks for a second tap, so you don't stop a print by mistake.",
        "**Camera**: opens live with the same player as the Cameras page.",
        "**Speed**: Silent, Standard, Sport or Ludicrous, changes right away.",
        "**✏️**: how many hours the «Print finished» alert stays on Home; **📱** the phone alert when the print ends.",
      ],
      sola: "It appears with the **Bambu Lab** integration (from HACS): it finds printer, AMS and camera by itself, even if you have more than one. On Home the Alerts say «Print finished» and show the printer's errors.",
      consigli: [
        "The phone alert when a print ends is in Home → Alerts → 📱, with the others: it's saved in Home Assistant and arrives even with the dashboard closed.",
      ],
    },
  },
  {
    id: "irrigazione", scatto: { p: "irrigazione", ls: { mockLayout: "{\"configured\": true, \"mode\": \"auto\", \"irrig\": {\"programmi\": [{\"id\": \"pa\", \"nome\": \"Mattina\", \"on\": true, \"giorni\": [], \"orari\": [\"06:00\"], \"pausa\": 30, \"zone\": [{\"id\": \"valve.orto_gocciolatore\", \"min\": 8}, {\"id\": \"switch.zona_siepe\", \"min\": 10}]}, {\"id\": \"pb\", \"nome\": \"Sera\", \"on\": true, \"giorni\": [2, 4, 6], \"orari\": [\"20:30\"], \"pausa\": 30, \"zone\": [{\"id\": \"switch.zona_siepe\", \"min\": 15}]}], \"zcfg\": {\"valve.orto_gocciolatore\": {\"umid\": \"sensor.umidita_terreno_orto\", \"usa\": true, \"portata\": 4.5}, \"switch.zona_siepe\": {\"portata\": 12}}, \"esterna\": \"tengo\"}}" } },
    it: {
      sotto: "Le zone del giardino, con i programmi e il meteo.",
      serve: "I **programmi** («Mattina», «Sera»…): giorni o «ogni N giorni», orari o minuti prima dell'alba, zone in fila con la loro durata. Partono da soli anche a plancia chiusa, una zona alla volta, e **saltano** con la pioggia di oggi o prevista, con il terreno bagnato (se lo scegli) o se li sospendi. Sotto, una tessera per zona con il prato o l'aiuola disegnati e l'**umidità del terreno** in grande, i **litri** d'acqua e il registro.",
      tocchi: [
        "**▶ Avvia ora** su un programma, **5 · 10 · 15 · 30 minuti** su una zona, **■ Ferma tutto**.",
        "**🌤 Stagione** allunga o accorcia tutte le durate; **⏸ Sospendi** fino al giorno che scegli.",
        "**✏️ su una zona**: sensore del terreno, «Usa l'umidità per decidere», portata in litri al minuto (con il calcolo).",
        "**⚙️**: pioggia (chiudi se inizia, sospendi oltre i mm), previsione, avvisi su telefono e Alexa, acqua.",
      ],
      sola: "Crea in Home Assistant lo script e le automazioni dei programmi e li tiene aggiornati. Trova valvole e switch da irrigazione, Rain Bird, Hydrawise, Rachio, b-hyve, OpenSprinkler, Gardena; se c'è un'altra centralina o Irrigea, spiega cosa spegnere dall'altra parte.",
      consigli: [
        "Senza contatore dell'acqua i litri sono stimati: portata × minuti di apertura reali.",
        "Le piante collegate a una zona si segnano annaffiate quando la zona parte.",
      ],
    },
    en: {
      sotto: "Your garden zones, with schedules and weather.",
      serve: "**Schedules** («Morning», «Evening»…): days or «every N days», times or minutes before sunrise, zones in a row with their duration. They start by themselves even with the dashboard closed, one zone at a time, and **skip** with today's or forecast rain, wet soil (if you choose) or when you suspend them. Below, one tile per zone with the lawn or flowerbed drawn and the **soil moisture** shown large, the **litres** of water and the log.",
      tocchi: [
        "**▶ Start now** on a schedule, **5 · 10 · 15 · 30 minutes** on a zone, **■ Stop all**.",
        "**🌤 Season** lengthens or shortens every duration; **⏸ Suspend** until the day you pick.",
        "**✏️ on a zone**: soil sensor, «Use moisture to decide», flow in litres per minute (with the calculator).",
        "**⚙️**: rain (close when it starts, suspend above the mm), forecast, phone and Alexa alerts, water.",
      ],
      sola: "It creates the schedules' script and automations in Home Assistant and keeps them up to date. It finds irrigation valves and switches, Rain Bird, Hydrawise, Rachio, b-hyve, OpenSprinkler, Gardena; with another controller or Irrigea, it explains what to switch off on the other side.",
      consigli: [
        "Without a water meter litres are estimated: flow × minutes really open.",
        "Plants linked to a zone are marked as watered when the zone starts.",
      ],
    },
  },
  {
    id: "piante", scatto: { p: "piante", ls: { mockPianteDemo: "1" } },
    it: {
      sotto: "Le tue piante: come stanno e quando annaffiarle.",
      serve: "Una scheda per pianta con la tua foto o un disegno per tipo (verde, grassa, fiorita, aromatica, orto, albero). Umidità del terreno, luce, temperatura e fertilità con le barre, e lo stato in parole semplici: «Ha sete», «Troppa luce», «Tutto ok». **Promemoria** per annaffiare e concimare.",
      tocchi: [
        "**«Fatto oggi»**: annaffiata o concimata (con ↶ per annullare).",
        "**＋**: aggiungi una pianta, scatta o carica la foto. Tutti in casa possono farlo.",
        "**🔔** (amministratori): una notifica al giorno sul telefono.",
      ],
      sola: "Compare con l'integrazione «plant», Plant Monitor, Mi Flora o sensori del terreno, oppure appena aggiungi una pianta a mano.",
      consigli: [
        "Se domani piove, il promemoria per le piante di fuori aspetta un giorno.",
      ],
    },
    en: {
      sotto: "Your plants: how they're doing and when to water them.",
      serve: "One card per plant with your photo or a drawing by type (green, succulent, flowering, herb, vegetable, tree). Soil moisture, light, temperature and fertility with bars, and the state in plain words: «Thirsty», «Too much light», «All good». **Reminders** to water and feed.",
      tocchi: [
        "**«Done today»**: watered or fed (with ↶ to undo).",
        "**＋**: add a plant, take or upload its photo. Everyone at home can.",
        "**🔔** (admins): one notification a day on the phone.",
      ],
      sola: "It appears with the «plant» integration, Plant Monitor, Mi Flora or soil sensors, or as soon as you add a plant by hand.",
      consigli: [
        "If it rains tomorrow, the reminder for outdoor plants waits a day.",
      ],
    },
  },
  {
    id: "calendario", scatto: { p: "calendario" },
    it: {
      sotto: "Gli impegni di casa, oggi, questa settimana, questo mese.",
      serve: "Gli eventi dei calendari di Home Assistant con il colore di ogni calendario; in Home l'**Agenda** di oggi e domani.",
      tocchi: [
        "**✏️ Raccolta differenziata**: «✨ Automatico», «✋ Scelgo io» o «🚫 Nessuna»; valgono solo i ritiri veri, gli altri eventi restano nell'Agenda col loro titolo. Per crearla da zero: **♻️ Imposta la raccolta** (capitolo dopo).",
        "**Oggi · Settimana · Mese**: ogni dispositivo ricorda la vista.",
        "**＋ Evento**: aggiungi un impegno (mai da solo nella raccolta). **⏰**: promemoria qualche ora prima.",
        "**✏️ Calendari** (anche dalla ✏️ dell'Agenda in Home): quali mostrare, colori, quanti giorni ed eventi nell'Agenda della Home. I ritiri della raccolta stanno nella loro scheda e non occupano l'Agenda.",
      ],
      sola: "Usa tutti i calendari che hai in Home Assistant (Google, Local Calendar, CalDAV…).",
      consigli: [
        "Per aggiungere eventi serve un calendario in cui si può scrivere, per esempio Local Calendar.",
      ],
    },
    en: {
      sotto: "The household's events: today, this week, this month.",
      serve: "Events from your Home Assistant calendars, each with its colour; on Home, the **Agenda** for today and tomorrow.",
      tocchi: [
        "**✏️ Waste collection**: «✨ Automatic», «✋ I choose» or «🚫 None»; only real pickups count, other events stay in the Agenda with their own title. To create it from scratch: **♻️ Set up collection** (next chapter).",
        "**Today · Week · Month**: each device remembers the view.",
        "**＋ Event**: add an event (never into the collection by itself). **⏰**: reminder a few hours before.",
        "**✏️ Calendars** (also from the Agenda's ✏️ on Home): which to show, colours, how many days and events in the Home Agenda. Waste pickups live in their own card and don't take up the Agenda.",
      ],
      sola: "It uses every calendar you have in Home Assistant (Google, Local Calendar, CalDAV…).",
      consigli: [
        "To add events you need a calendar you can write to, for example Local Calendar.",
      ],
    },
  },
  {
    id: "liste", scatto: { p: "liste" },
    it: {
      sotto: "La spesa e le cose da fare, in tempo reale.",
      serve: "Le liste di Home Assistant (Lista della spesa, Local To-do, Google Tasks, Todoist, Bring!…): una voce aggiunta da Alexa o da un altro telefono compare subito. La spesa si divide **per reparto**; le scadenze si colorano (scaduto, oggi, domani).",
      tocchi: [
        "**Aggiungi…** in alto, con Invio; i **suggerimenti** dalle voci usate più spesso.",
        "**Spunta grande**: fatto; le fatte vanno in fondo e si svuotano con un tocco.",
        "**Trascina ⠿**: riordina; **tocco su una voce**: nome, note, scadenza.",
      ],
      sola: "Indovina il reparto di ogni voce; se sbaglia, tocca l'icona accanto: se lo ricorda per tutta la casa.",
      consigli: [
        "⭐ su una lista la mette nella Home, con un campo per aggiungere al volo.",
      ],
    },
    en: {
      sotto: "Shopping and to-dos, in real time.",
      serve: "Home Assistant's lists (Shopping list, Local To-do, Google Tasks, Todoist, Bring!…): an item added by Alexa or another phone shows up at once. Shopping is grouped **by aisle**; due dates are coloured (overdue, today, tomorrow).",
      tocchi: [
        "**Add…** at the top, with Enter; **suggestions** from your most used items.",
        "**Big tick**: done; done items go to the bottom and clear in one tap.",
        "**Drag ⠿**: reorder; **tap an item**: name, notes, due date.",
      ],
      sola: "It guesses the aisle of each item; if it's wrong, tap the icon next to it: it remembers for the whole house.",
      consigli: [
        "⭐ on a list puts it on Home, with a field to add things on the fly.",
      ],
    },
  },
  {
    id: "cucina", scatto: { p: "cucina" },
    it: {
      sotto: "Il menu di oggi e della settimana, le ricette e la spesa, da Mealie.",
      serve: "In alto **Oggi a tavola** e **Domani**: i piatti del menu di Mealie (colazione, pranzo, cena, e contorno o dolce se ci sono). Sotto **la settimana**, sette giorni per tre pasti, e il **ricettario** con le foto, la ricerca e le etichette più usate come filtri.",
      tocchi: [
        "**Spazio vuoto** o **＋ Aggiungi**: scegli la ricetta (o scrivi una nota, «pizza da asporto»); **🎲** ne sceglie una a caso.",
        "**✕** su un piatto, due volte: lo toglie dal menu.",
        "**Tocco su una ricetta**: foto, tempi, porzioni, valori per porzione, ingredienti con la spunta, passaggi e **📅 Metti nel menu**.",
        "**🛒 Metti nella spesa**: gli ingredienti spuntati vanno nella lista della spesa, senza ripetere quelli che ci sono già.",
      ],
      sola: "Sale, olio, acqua, pepe e «q.b.» partono senza spunta: li hai in casa (l'elenco si cambia in ✏️). Il menu è lo stesso di Mealie, anche nella sua app. In Home la scheda «🍽 Oggi a tavola», nel salvaschermo la riga con pranzo e cena.",
      consigli: [
        "Serve Mealie con la sua integrazione in Home Assistant: la pagina compare da sola.",
        "Con più liste della spesa, in ✏️ scegli dove vanno gli ingredienti.",
      ],
    },
    en: {
      sotto: "Today's and this week's menu, recipes and shopping, from Mealie.",
      serve: "At the top **On the table today** and **Tomorrow**: the dishes of Mealie's menu (breakfast, lunch, dinner, and side or dessert if any). Below, **the week**, seven days by three meals, and the **recipe book** with photos, search and the most used tags as filters.",
      tocchi: [
        "**Empty slot** or **＋ Add**: pick the recipe (or write a note, «takeaway pizza»); **🎲** picks one at random.",
        "**✕** on a dish, twice: removes it from the menu.",
        "**Tap a recipe**: photo, times, servings, nutrition per serving, ingredients with ticks, steps and **📅 Add to the menu**.",
        "**🛒 Put on the shopping list**: the ticked ingredients go on the shopping list, without repeating those already there.",
      ],
      sola: "Salt, oil, water, pepper and «to taste» start unticked: you have them at home (change the list in ✏️). The menu is Mealie's own, in its app too. On Home the «🍽 On the table today» card, in the screensaver the line with lunch and dinner.",
      consigli: [
        "It needs Mealie with its Home Assistant integration: the page shows up by itself.",
        "With more than one shopping list, in ✏️ choose where the ingredients go.",
      ],
    },
  },
  {
    id: "scadenze", scatto: { p: "scadenze" },
    it: {
      sotto: "Bollette, revisione, bollo, visite: niente più dimenticanze.",
      serve: "Divise in **Scadute, Oggi, Prossimi 7 giorni, Più avanti**, con categoria, importo e totale del mese. Quelle che si ripetono, con «Fatto», passano da sole alla prossima data.",
      tocchi: [
        "**＋**: nuova scadenza; mentre scrivi il titolo la plancia indovina la categoria.",
        "**«Fatto»**: la segna, o passa alla prossima se si ripete.",
        "**🔔** (amministratori): promemoria sul telefono il giorno stesso o qualche giorno prima.",
      ],
      sola: "Le salva in una lista di Home Assistant: non ce l'hai? «Crea la lista Scadenze» la crea con un tocco.",
      consigli: [
        "Nella notifica del telefono ci sono «✓ Fatto» e «⏰ Ricordamelo domani». Per quelle con l'ora anche **⏰ qualche ora prima**.",
      ],
    },
    en: {
      sotto: "Bills, car service, tax, appointments: nothing forgotten.",
      serve: "Grouped into **Overdue, Today, Next 7 days, Later**, with category, amount and monthly total. Recurring ones move to the next date by themselves when you tap «Done».",
      tocchi: [
        "**＋**: new deadline; while you type the title the dashboard guesses the category.",
        "**«Done»**: ticks it, or moves it to the next date if it repeats.",
        "**🔔** (admins): phone reminders on the day or a few days before.",
      ],
      sola: "It saves them in a Home Assistant list: don't have one? «Create the Deadlines list» makes it in one tap.",
      consigli: [
        "The phone notification has «✓ Done» and «⏰ Remind me tomorrow». For those with a time also **⏰ a few hours before**.",
      ],
    },
  },
  {
    id: "faccende", scatto: { p: "faccende" },
    it: {
      sotto: "I lavori di casa, a chi tocca e quando.",
      serve: "Ogni faccenda con ogni quanti giorni va fatta, **a chi tocca** (a turno o sempre la stessa persona) e l'ultima volta. Divise in «In ritardo», «Oggi» e «Prossimi giorni».",
      tocchi: [
        "**«Fatto»**: registra chi e quando e passa il turno.",
        "**«Le mie»**: solo quelle che toccano a te.",
        "**✏️**: «Fatto da…» per un'altra persona e «Annulla l'ultimo Fatto».",
      ],
      sola: "Con l'elenco vuoto propone qualche esempio (bagno, aspirapolvere, spazzatura…). Chiunque in casa può aggiungerle e segnarle.",
      consigli: [
        "Dal tablet di casa la plancia chiede chi l'ha fatta.",
        "**⏰ Promemoria** sul telefono qualche ora o giorno prima: in ⚙️ per tutte, in ✏️ per una sola.",
      ],
    },
    en: {
      sotto: "Housework: whose turn it is and when.",
      serve: "Each chore with how often it's due, **whose turn** (rotating or always the same person) and the last time. Grouped into «Overdue», «Today» and «Coming days».",
      tocchi: [
        "**«Done»**: records who and when and passes the turn.",
        "**«Mine»**: only the ones that are yours.",
        "**✏️**: «Done by…» for someone else and «Undo last Done».",
      ],
      sola: "With an empty list it suggests a few examples (bathroom, vacuuming, bins…). Anyone at home can add and tick them.",
      consigli: [
        "From the household tablet the dashboard asks who did it.",
        "**⏰ Reminders** on the phone a few hours or days before: in ⚙️ for all, in ✏️ for just one.",
      ],
    },
  },
  {
    id: "bacheca", scatto: { p: "bacheca" },
    it: {
      sotto: "I bigliettini di famiglia.",
      serve: "Messaggi brevi con autore, data e colore. Uno si può **appuntare** in alto; con una **scadenza** (stasera, domani, una settimana…) sparisce da solo. Un messaggio nuovo compare subito su tutti i dispositivi.",
      tocchi: [
        "**Scrivi**: testo, colore, scadenza.",
        "**📌**: appunta; **🗑**: cancella con il doppio tocco (chi l'ha scritto o un amministratore).",
      ],
      sola: "Chiunque in casa può scrivere; in Home ci sono gli ultimi messaggi.",
      consigli: [
        "Perfetta per il tablet in cucina: «Stasera cena alle 20».",
      ],
    },
    en: {
      sotto: "The family's sticky notes.",
      serve: "Short messages with author, date and colour. One can be **pinned** at the top; with an **expiry** (tonight, tomorrow, a week…) it disappears by itself. A new message shows up at once on every device.",
      tocchi: [
        "**Write**: text, colour, expiry.",
        "**📌**: pin; **🗑**: delete with a double tap (the author or an admin).",
      ],
      sola: "Anyone at home can write; Home shows the latest messages.",
      consigli: [
        "Perfect for the kitchen tablet: «Dinner at 8 tonight».",
      ],
    },
  },
  {
    id: "chat", scatto: { p: "chat", ls: { mockChatDemo: "1" }, clic: '[data-act="ktApri"][data-id="famiglia"]' },
    it: {
      sotto: "I messaggi tra le persone di casa, senza servizi esterni.",
      serve: "Il gruppo **«Famiglia»** e una chat a due con ogni persona, con foto, ✓✓ letto ed emoji rapide. Tutto resta in Home Assistant e ognuno vede solo le sue conversazioni.",
      tocchi: [
        "**＋**: condividi la tua posizione, una foto da una telecamera di casa o una voce della spesa.",
        "**Tocco su un tuo messaggio**: copialo o cancellalo.",
        "**🔔**: spegni le notifiche solo per te.",
      ],
      sola: "Compare quando almeno due persone di Home Assistant hanno un utente. Se la plancia è chiusa arriva una notifica sul telefono.",
      consigli: [
        "In Home Assistant collega ogni persona al suo utente (Impostazioni → Persone).",
      ],
    },
    en: {
      sotto: "Messages between the people at home, no outside services.",
      serve: "The **«Family»** group and a one-to-one chat with each person, with photos, ✓✓ read and quick emoji. Everything stays in Home Assistant and everyone sees only their own conversations.",
      tocchi: [
        "**＋**: share your location, a photo from a home camera or a shopping item.",
        "**Tap one of your messages**: copy or delete it.",
        "**🔔**: turn notifications off just for you.",
      ],
      sola: "It appears when at least two Home Assistant people have a user. When the dashboard is closed a notification arrives on the phone.",
      consigli: [
        "In Home Assistant link each person to their user (Settings → People).",
      ],
    },
  },
  {
    id: "squadra", scatto: { p: "squadra" },
    it: {
      sotto: "La tua squadra: prossima partita, diretta, classifica.",
      serve: "Prossima partita con il conto alla rovescia, competizione, stadio e TV; la **diretta** con gol e cartellini e una piccola animazione al gol; ultimi risultati e classifica.",
      tocchi: [
        "**In alto**: scegli la squadra, se ne segui più d'una.",
        "**✏️**: unisci o togli le fonti, nome, sigla e colori, la classifica.",
        "**📱**: avviso sul telefono a ogni gol e a fine partita.",
      ],
      sola: "Compare con Team Tracker o Calcio Live (dal Marketplace), oppure con un calendario delle partite. I loghi arrivano solo dall'integrazione, altrimenti uno stemma disegnato.",
      consigli: [
        "In Home la scheda dice «tra quanto» o il risultato in diretta.",
      ],
    },
    en: {
      sotto: "Your team: next match, live, table.",
      serve: "Next match with countdown, competition, stadium and TV; **live** with goals and cards and a small goal animation; recent results and the table.",
      tocchi: [
        "**At the top**: pick the team, if you follow more than one.",
        "**✏️**: merge or remove sources, name, short name and colours, the table.",
        "**📱**: phone alert on every goal and at full time.",
      ],
      sola: "It appears with Team Tracker or Calcio Live (from the Marketplace), or with a calendar of matches. Logos only come from the integration, otherwise a drawn crest.",
      consigli: [
        "The Home card shows «in how long» or the live score.",
      ],
    },
  },
  {
    id: "formula1", scatto: { p: "formula1", ls: { mockF1Live: "gara" } },
    it: {
      sotto: "Il weekend di Formula 1, all'ora di casa.",
      serve: "Il prossimo Gran Premio con il circuito, il conto alla rovescia e gli orari di tutte le sessioni; durante la sessione bandiere, safety car, giro, **ordine in pista** e direzione gara; classifiche piloti e costruttori e l'ultima gara con il podio.",
      tocchi: [
        "**⭐ / ✏️**: pilota e team preferiti, evidenziati ovunque.",
        "**⚙️**: sensori, sezioni da mostrare, quante righe.",
        "**📱**: avviso sul telefono prima di qualifiche, sprint o gara.",
      ],
      sola: "Compare con F1 Sensor (dal Marketplace), con un calendario della Formula 1 o con Team Tracker.",
      consigli: [
        "Il preavviso sul telefono lo scegli tu, in minuti.",
      ],
    },
    en: {
      sotto: "The Formula 1 weekend, in your local time.",
      serve: "The next Grand Prix with the circuit, countdown and the times of all sessions; during a session flags, safety car, lap, **running order** and race control; driver and constructor standings and the last race with the podium.",
      tocchi: [
        "**⭐ / ✏️**: favourite driver and team, highlighted everywhere.",
        "**⚙️**: sensors, sections to show, how many rows.",
        "**📱**: phone alert before qualifying, sprint or race.",
      ],
      sola: "It appears with F1 Sensor (from the Marketplace), a Formula 1 calendar or Team Tracker.",
      consigli: [
        "You choose how many minutes ahead the phone alert arrives.",
      ],
    },
  },
  {
    id: "sicurezza", scatto: { p: "sicurezza" },
    it: {
      sotto: "Allarme, accessi, porte, fumo e acqua, movimento.",
      serve: "L'**allarme** col tastierino; gli **Accessi** (cancello, garage, portone, serrature) con pulsanti grandi e disegni animati; porte e finestre, sensori di fumo, gas e acqua, movimento e le telecamere, che si **accendono e spengono** anche per gruppo (📹).",
      tocchi: [
        "**Accessi**: per aprire serve il **doppio tocco**; il tocco sul disegno apre la scheda grande (tocco lungo = apri e tieni aperto, se la centralina lo permette).",
        "**Allarme**: scegli come inserirlo (in casa, fuori casa, notte…) e scrivi il codice sul tastierino.",
        "**⚙️**: quali sensori danno l'allarme, quanti sensori di movimento e quali telecamere mostrare; **🏠 Casa vuota**: 🚪 resoconto quando uscite tutti, 🚨 foto del movimento con l'allarme inserito (con «Tieni» e «Butta», anche in cima alla Home).",
      ],
      sola: "Mette negli Accessi da sola cancelli, garage, porte e serrature. **🅿 Garage** (✏️ della porta): l'IA guarda la telecamera e ti avvisa se il sensore sbaglia.",
      consigli: [
        "**🔐 Codice per aprire** (⚙️ della scheda Accessi): un codice di 4-8 cifre, per tutti gli accessi o solo alcuni, col tastierino. Vale anche in Home, Colpo d'occhio e assistente vocale. Non sostituisce la sicurezza di Home Assistant.",
        "Con ✏️ → ＋ Aggiungi accesso usi anche un relè o uno script, con il sensore che dice se è aperto.",
      ],
    },
    en: {
      sotto: "Alarm, access, doors, smoke and water, motion.",
      serve: "The **alarm** with its keypad; **Access** (gate, garage, front door, locks) with big buttons and animated drawings; doors and windows, smoke, gas and water sensors, motion and cameras, which you can **turn on and off**, by group too (📹).",
      tocchi: [
        "**Access**: opening needs a **double tap**; tapping the drawing opens the big card (long press = open and keep open, if the controller allows it).",
        "**Alarm**: choose how to arm it (home, away, night…) and type the code on the keypad.",
        "**⚙️**: which sensors trigger the alarm, how many motion sensors and which cameras to show; **🏠 Empty home**: 🚪 report when everyone leaves, 🚨 motion photos while armed (with «Keep» and «Discard», also at the top of Home).",
      ],
      sola: "It puts gates, garages, doors and locks in Access by itself. **🅿 Garage** (the door's ✏️): the AI looks at the camera and warns you if the sensor is wrong.",
      consigli: [
        "**🔐 Code to open** (⚙️ on the Access card): a 4-8 digit code, for all access points or only some, with a keypad. It also applies on Home, At a glance and the voice assistant. It doesn't replace Home Assistant's security.",
        "With ✏️ → ＋ Add access you can also use a relay or a script, with the sensor that says if it's open.",
      ],
    },
  },
  {
    id: "natale", scatto: { p: "natale", ora: "2026-12-12T18:30" },
    it: {
      sotto: "Le luci di festa, solo nel periodo di Natale.",
      serve: "Al centro l'**albero disegnato** che si accende come quello vero (colore, luminosità, effetto del Twinkly), attorno il presepe e le altre luci di festa. Pulsanti grandi, orari automatici e il conto alla rovescia.",
      tocchi: [
        "**Accendi tutto il Natale / Spegni tutto**.",
        "**Albero**: luminosità, colori di festa, modalità ed effetti.",
        "**Orari**: accendi al tramonto (o a un'ora), spegni alle…, solo nel periodo.",
      ],
      sola: "Trova le luci di festa dal nome, dalla stanza o dalle etichette (natale, albero, presepe, luminarie…). Compare dal 1° dicembre al 6 gennaio.",
      consigli: [
        "In ⚙️ Impostazioni → Natale cambi le date o la apri fuori periodo per prepararla. Ci sono anche gli sfondi e il salvaschermo di Natale.",
      ],
    },
    en: {
      sotto: "Festive lights, only during the Christmas season.",
      serve: "In the middle, the **drawn tree** lights up like the real one (Twinkly colour, brightness, effect), with the nativity and other festive lights around it. Big buttons, automatic schedules and the countdown.",
      tocchi: [
        "**Turn on all of Christmas / Turn everything off**.",
        "**Tree**: brightness, festive colours, modes and effects.",
        "**Schedule**: on at sunset (or a time), off at…, only during the season.",
      ],
      sola: "It finds festive lights by name, room or label (christmas, tree, nativity, xmas…). It shows from 1 December to 6 January.",
      consigli: [
        "In ⚙️ Settings → Christmas change the dates or open it out of season to get it ready. There are Christmas backgrounds and a screensaver too.",
      ],
    },
  },
  {
    id: "citofono", scatto: { p: "citofono", ls: { nduja_citTab: "dev_citofono" } },
    it: {
      sotto: "Il citofono o videocampanello: diretta, apertura, cosa è successo oggi.",
      serve: "A sinistra la **diretta** del citofono con l'**ultima istantanea** e l'ora, sotto i pulsanti grandi **🚧 Apri cancello** e **🚪 Apri cancelletto** (o le serrature e i cancelli che hai). A destra lo **stato** (cancello aperto o chiuso, ultimo movimento, ultimo squillo, citofono in linea, Non disturbare in evidenza) e **cosa è successo** oggi: squilli, movimenti, persone e aperture con il modo (tessera, volto, codice, app). Poi le **impostazioni rapide** del citofono e, per gli amministratori, la diagnostica.",
      tocchi: [
        "**Apri**: due tocchi, il primo chiede conferma; poi «🔓 Cancello aperto».",
        "**Oggi / Ieri** e i filtri **Squilli, Aperture, Movimenti** sulla cronologia.",
        "**📱 Su questo dispositivo**: il video che si apre quando suonano e il suono breve, scelti per ogni dispositivo.",
        "**✏️ → ⚙️** (amministratori): telecamere, entità da spostare o nascondere, nomi dei pulsanti, cancelli di altri dispositivi; **🔒** chi può aprire e l'avviso del cancello.",
      ],
      sola: "Quando suonano il video si apre da solo a tutto schermo, anche sopra al salvaschermo, con i pulsanti per aprire; si richiude dopo 60 secondi (o quanti ne scegli) se nessuno lo tocca. Riconosce da solo EZVIZ HP7, Ring, Reolink, UniFi Protect, DoorBird, Nest e altri; con più citofoni ci sono le linguette.",
      consigli: [
        "Sul tablet a muro lascia acceso «Apri il video quando suonano», sul PC spegnilo.",
        "Con «Solo i dispositivi scelti» i pulsanti per aprire si vedono solo dove li hai abilitati.",
      ],
    },
    en: {
      sotto: "Your intercom or video doorbell: live view, opening, what happened today.",
      serve: "On the left the intercom's **live view** with the **last snapshot** and its time, below it the big **🚧 Open gate** and **🚪 Open wicket gate** buttons (or the locks and gates you have). On the right the **status** (gate open or closed, last motion, last ring, intercom online, Do not disturb highlighted) and **what happened** today: rings, motion, people and openings with how (card, face, code, app). Then the intercom's **quick settings** and, for admins, diagnostics.",
      tocchi: [
        "**Open**: two taps, the first asks for confirmation; then «🔓 Gate opened».",
        "**Today / Yesterday** and the **Rings, Openings, Motion** filters on the history.",
        "**📱 On this device**: the video that opens when someone rings and the short sound, chosen per device.",
        "**✏️ → ⚙️** (admins): cameras, entities to move or hide, button names, gates from other devices; **🔒** who can open and the gate alert.",
      ],
      sola: "When someone rings the video opens by itself full screen, even over the screensaver, with the open buttons; it closes after 60 seconds (or as many as you choose) if nobody touches it. It recognises EZVIZ HP7, Ring, Reolink, UniFi Protect, DoorBird, Nest and others by itself; with more than one intercom there are tabs.",
      consigli: [
        "On the wall tablet keep «Open the video when someone rings» on, on the PC turn it off.",
        "With «Chosen devices only» the open buttons show only where you enabled them.",
      ],
    },
  },
  {
    id: "telecamere", scatto: { p: "telecamere" },
    it: {
      sotto: "Le telecamere, dall'anteprima alla diretta.",
      serve: "Anteprime leggere di tutte le telecamere e, al tocco, la **diretta** con audio, tutto schermo e istantanea. Gruppi facoltativi («Esterno», «Interno»).",
      tocchi: [
        "**Telecamera aperta**: i comandi del dispositivo (luce notturna, faretto, sirena al secondo tocco, privacy) e **✨ Cosa vede?**: chiede una foto nuova, l'IA la descrive e sotto vedi la foto con la sua ora, con «💾 Tieni» o «🗑️ Butta». Se la foto nuova non arriva te lo dice: **↻ Riprova** o **Usa l'ultima**.",
        "**Tocco sull'anteprima**: la diretta.",
        "**📸 Istantanea · ⛶ Tutto schermo · 🔊 Audio**: pulsanti sotto l'immagine, che resta pulita (sul telefono l'istantanea apre «Condividi»). Sull'anteprima niente icone.",
        "**✏️**: flusso per la diretta, l'anteprima e l'IA, metodo, nome, ordine, gruppi, cosa fare delle foto di «Cosa vede?» e, per Arlo e simili, quanti secondi aspettare la foto nuova.",
      ],
      sola: "Sceglie da solo il modo migliore (WebRTC, poi HLS, MJPEG o una foto ogni 2 secondi) e lo ricorda; unisce i doppioni della stessa telecamera.",
      consigli: [
        "Mentre guardi una diretta il salvaschermo non parte. Se la diretta si blocca compare «⏸️ Diretta ferma · ↻ Riprova».",
      ],
    },
    en: {
      sotto: "Cameras, from preview to live.",
      serve: "Light previews of all cameras and, on tap, the **live view** with audio, full screen and snapshot. Optional groups («Outdoor», «Indoor»).",
      tocchi: [
        "**Open camera**: the device's controls (night light, spotlight, siren on second tap, privacy) and **✨ What does it see?**: it asks for a new photo, the AI describes it and below you see the photo with its own time, with «💾 Keep» or «🗑️ Delete». If the new photo doesn't arrive it tells you: **↻ Try again** or **Use the last one**.",
        "**Tap a preview**: live view.",
        "**📸 Snapshot · ⛶ Full screen · 🔊 Sound**: buttons under the image, which stays clean (on phones the snapshot opens «Share»). No icons on the preview.",
        "**✏️**: stream for live, preview and the AI, method, name, order, groups, what to do with «What does it see?» photos and, for Arlo and similar, how many seconds to wait for the new photo.",
      ],
      sola: "It picks the best way by itself (WebRTC, then HLS, MJPEG or a photo every 2 seconds) and remembers it; it merges duplicate streams of the same camera.",
      consigli: [
        "While you watch a live view the screensaver doesn't start. If the live view freezes you see «⏸️ Live view stopped · ↻ Try again».",
      ],
    },
  },
  {
    id: "automazioni", scatto: { p: "automazioni" },
    it: {
      sotto: "Accendi, spegni, metti in pausa e crea le automazioni.",
      serve: "Ogni automazione ha un **interruttore** e «ultima volta: 2 h fa», divise per stanza o etichetta. Toccandone una leggi **in italiano cosa fa** e le ultime 5 volte che è partita. Il costruttore **Quando → Solo se → Allora** e le **ricette pronte** ne creano di nuove senza YAML.",
      tocchi: [
        "**Nome**: la frase, la cronologia, la **pausa** (1 ora, 4 ore, fino a domattina, a scelta), Esegui, Modifica, Duplica. **Spegni tutte** di un gruppo chiede un secondo tocco.",
        "**＋ Nuova automazione**: soglie, porte aperte da N minuti, movimento, pulsanti, elettrodomestico finito, allarme, calendario, pioggia; luci col colore, «per N minuti», tapparelle, clima, Alexa. **🌅 Alba o tramonto** anche **tutti e due**, ognuno col suo anticipo e, se vuoi, la sua azione (all'alba apri, al tramonto chiudi). **Prova ora** fa subito le azioni.",
        "**📚 Ricette pronte**: solo per i dispositivi che hai; salva o ritocca.",
      ],
      sola: "Quelle fatte in Home Assistant si modificano qui solo se il costruttore le riscrive identiche; prima di cambiarne una tiene la versione di prima («Rimetti com'era prima»).",
      consigli: [
        "Chi non è amministratore accende, spegne e mette in pausa. I **Momenti** si creano dalla Home.",
      ],
    },
    en: {
      sotto: "Turn on, off, pause and create automations.",
      serve: "Every automation has a **switch** and «last ran: 2 h ago», grouped by room or label. Tap one to read **in plain words what it does** and its latest 5 runs. The **When → Only if → Then** builder and the **ready-made recipes** create new ones without YAML.",
      tocchi: [
        "**Name**: the sentence, the history, the **pause** (1 hour, 4 hours, until morning, your choice), Run, Edit, Duplicate. **Turn all off** for a group needs a second tap.",
        "**＋ New automation**: thresholds, doors open for N minutes, motion, buttons, appliance done, alarm, calendar, rain; lights with colour, «for N minutes», covers, climate, Alexa. **🌅 Sunrise or sunset** also **both**, each with its own offset and, if you like, its own action (open at sunrise, close at sunset). **Try now** runs the actions right away.",
        "**📚 Ready-made recipes**: only for the devices you have; save or fine-tune.",
      ],
      sola: "Automations made in Home Assistant are edited here only if the builder rewrites them identically; before changing one it keeps the previous version («Put back as it was»).",
      consigli: [
        "Non-admins can turn on, off and pause. **Moments** are created on Home.",
      ],
    },
  },
  {
    id: "rete", scatto: { p: "rete" },
    it: {
      sotto: "Internet, modem, server, mappa della rete Zigbee e Wi-Fi.",
      serve: "Internet c'è o no, download e upload in tempo reale, Speedtest con il grafico; la **🐝 rete Zigbee** (ZHA e Zigbee2MQTT: coordinatore, router e terminali, segnale, chi non risponde); schede per modem, mini PC, NAS, Proxmox, Raspberry e stampanti (acceso, CPU, RAM, disco, temperatura); dispositivi online e **nuovi visti oggi**; Wi-Fi ospiti con il QR; gruppo di continuità.",
      tocchi: [
        "**Tocco sull'IP pubblico**: lo mostra (di base è nascosto).",
        "**▶ Prova adesso**: Speedtest.",
        "**Riavvia · Spegni · Accendi**: con doppia conferma.",
        "**🐝 Zigbee**: «Solo problemi» lascia chi non risponde o ha il segnale debole; tocca un dispositivo per segnale, ultima volta visto, batteria ed entità. ⚙️ sceglie dopo quante ore è «non risponde» (24), il segnale debole e l'avviso in Home.",
        "**🕸️ Mappa** (Zigbee e Wi-Fi): l'albero router → ripetitori → dispositivi, con LAN, 2,4 / 5 GHz, velocità o LQI sulle linee; − e + chiudono un ramo.",
      ],
      sola: "Compare solo se trova qualcosa: ZHA, Zigbee2MQTT, FRITZ!Box, UniFi, Omada, Deco, Mikrotik, OpenWrt, Netgear, Asus, Vodafone Station, UPnP…",
      consigli: [
        "Con ✏️ scrivi nome e password della rete ospiti: gli ospiti inquadrano il QR e sono connessi.",
      ],
    },
    en: {
      sotto: "Internet, modem, servers, Zigbee and Wi-Fi network map.",
      serve: "Whether Internet is up, live download and upload, Speedtest with a chart; the **🐝 Zigbee network** (ZHA and Zigbee2MQTT: coordinator, routers and end devices, signal, who isn't responding); cards for modem, mini PC, NAS, Proxmox, Raspberry and printers (on, CPU, RAM, disk, temperature); devices online and **new ones seen today**; guest Wi-Fi with a QR code; UPS.",
      tocchi: [
        "**Tap the public IP**: shows it (hidden by default).",
        "**▶ Test now**: Speedtest.",
        "**Restart · Shut down · Power on**: with double confirmation.",
        "**🐝 Zigbee**: «Problems only» keeps those not responding or with a weak signal; tap a device for signal, last seen, battery and entities. ⚙️ sets after how many hours it's «not responding» (24), the weak signal and the Home alert.",
        "**🕸️ Map** (Zigbee and Wi-Fi): the tree router → repeaters → devices, with LAN, 2.4 / 5 GHz, speed or LQI on the lines; − and + fold a branch.",
      ],
      sola: "It appears only if it finds something: ZHA, Zigbee2MQTT, FRITZ!Box, UniFi, Omada, Deco, Mikrotik, OpenWrt, Netgear, Asus, Vodafone Station, UPnP…",
      consigli: [
        "With ✏️ type the guest network name and password: guests scan the QR and they're on.",
      ],
    },
  },
  {
    id: "aggiornamenti", scatto: { p: "aggiornamenti" },
    it: {
      sotto: "Gli aggiornamenti di Home Assistant, dalla plancia.",
      serve: "Home Assistant, componenti aggiuntivi, Marketplace e firmware: le novità, il backup prima di installare, l'avanzamento.",
      tocchi: [
        "**Installa**: uno alla volta; **Installa tutti**: Home Assistant per ultimo.",
        "**Salta**: non propone più quella versione (si può rimettere).",
      ],
      sola: "Raccoglie da sola tutti gli aggiornamenti che Home Assistant conosce, divisi per tipo. Per gli amministratori il blocco **🛟 Backup**: l'ultimo backup di Home Assistant («oggi alle 3:02 ✅»), il prossimo e «Fai adesso».",
      consigli: [
        "Dopo un aggiornamento di 'Nduja riavvia Home Assistant.",
      ],
    },
    en: {
      sotto: "Home Assistant updates, from the dashboard.",
      serve: "Home Assistant, add-ons, Marketplace and firmware: release notes, a backup before installing, progress.",
      tocchi: [
        "**Install**: one at a time; **Install all**: Home Assistant last.",
        "**Skip**: stops offering that version (you can bring it back).",
      ],
      sola: "It gathers every update Home Assistant knows about, grouped by type. For admins the **🛟 Backups** block: Home Assistant's last backup («today at 3:02 ✅»), the next one and «Back up now».",
      consigli: [
        "After updating 'Nduja, restart Home Assistant.",
      ],
    },
  },
  {
    id: "impostazioni", scatto: { p: "impostazioni" },
    it: {
      sotto: "Il manuale, le scelte di questo dispositivo e quelle della casa.",
      serve: "In alto questo **manuale** e la **🏡 casa di esempio**. Poi **📱 Questo dispositivo** (tema, leggibilità, pagina iniziale, dove sta ✏️ Modifica, 🧭, salvaschermo, grafica, chiosco), **🎨 Aspetto** (sfondi), **🎙️ Assistente vocale** e, per gli amministratori, la procedura guidata, la plancia per persona, ✨ Cosa puoi aggiungere, 🩺 Controlla Home Assistant, 🛟 Copie di sicurezza e 🛟 Backup di Home Assistant. Per tutti c'è 🐞 Segnala un problema.",
      tocchi: [
        "**📖 Apri / ⬇️ Scarica PDF**: questo manuale.",
        "**👀 Prova la casa di esempio**: una casa inventata dentro la plancia; niente arriva a Home Assistant.",
        "**🔠 Leggibilità**: testo più grande, contrasto alto, movimento ridotto (solo su questo dispositivo).",
        "**👆 Scorri tra le pagine col dito** e **Barra in basso** (posizione e dimensione, con l'anteprima): solo su questo dispositivo.",
        "**Riavvia il wizard**: riparte da Automatica o Manuale (le pagine create da te restano).",
        "**⬇️ Esporta / ⬆️ Importa**: un file con tutte le scelte della plancia (prima di importare la plancia fa una copia di sicurezza).",
      ],
      sola: "Chi non è amministratore vede solo le scelte del suo dispositivo, l'aspetto e l'assistente vocale.",
      consigli: [
        "Le **copie di sicurezza** si fanno da sole; «Esporta» serve per avere un file tuo o per portare la plancia su un altro Home Assistant.",
      ],
    },
    en: {
      sotto: "The manual, this device's choices and the home's.",
      serve: "At the top, this **manual** and the **🏡 sample home**. Then **📱 This device** (theme, readability, start page, where ✏️ Edit sits, 🧭, screensaver, graphics, kiosk), **🎨 Appearance** (backgrounds), **🎙️ Voice assistant** and, for admins, the setup wizard, per-person dashboard, ✨ What you can add, 🩺 Check Home Assistant, 🛟 Safety copies and 🛟 Home Assistant backups. Everyone has 🐞 Report a problem.",
      tocchi: [
        "**📖 Open / ⬇️ Download PDF**: this manual.",
        "**👀 Try the sample home**: a made-up home inside the dashboard; nothing reaches Home Assistant.",
        "**🔠 Readability**: larger text, high contrast, reduced motion (this device only).",
        "**👆 Swipe between pages** and **Bottom bar** (position and size, with a preview): this device only.",
        "**Restart the wizard**: starts again from Automatic or Manual (pages you created are kept).",
        "**⬇️ Export / ⬆️ Import**: a file with every dashboard choice (before importing, the dashboard makes a safety copy).",
      ],
      sola: "Non-admins only see their device's choices, appearance and voice assistant.",
      consigli: [
        "**Safety copies** are made by themselves; «Export» is for keeping a file of your own or moving the dashboard to another Home Assistant.",
      ],
    },
  },
  {
    id: "avvio", dopo: "impostazioni", icona: "🚀", scatto: { p: "impostazioni", ls: { mockDash: '[{"id":"dash_0","url_path":"nduja-avvio","title":"\'Nduja"}]' }, scorri: ".av5" },
    it: {
      titolo: "Aprire 'Nduja subito",
      sotto: "Aprendo Home Assistant vedi subito la plancia.",
      serve: "Home Assistant all'apertura mostra la **dashboard predefinita**. In ⚙️ Impostazioni → **🚀 Apri 'Nduja all'avvio** un amministratore crea con un tocco la dashboard **«'Nduja»**: una dashboard «pagina web» di Home Assistant che mostra la plancia a tutto schermo e resta giusta a ogni aggiornamento. Poi la scegli come pagina iniziale.",
      tocchi: [
        "**Solo per te**: Profilo (in basso nella barra laterale) → Aspetto → Dashboard → «'Nduja».",
        "**Per tutti** (amministratori): Impostazioni → Dashboard → ⋮ accanto a «'Nduja» → Imposta come predefinita.",
        "**🗑 Togli**: elimina la dashboard «'Nduja»; le altre non cambiano.",
      ],
      sola: "La scelta vale per l'utente, non per il dispositivo: per un tablet a muro diverso dagli altri usa un utente apposta. Dopo l'aggiornamento alla 0.8.5 serve un riavvio di Home Assistant.",
      consigli: [
        "**Echo Show**: Amazon non permette di fissare una pagina web nella schermata di Alexa. Di' «Alexa, apri Silk», vai all'indirizzo della tua Home Assistant seguito da **/nduja** e salvalo tra i **preferiti** di Silk: la volta dopo si riapre con due tocchi. In ⚙️ Impostazioni attiva la **modalità chiosco** su quell'Echo, così spariscono barra laterale e intestazione. Dopo un po' l'Echo può tornare alla sua schermata: si riapre dai preferiti.",
      ],
    },
    en: {
      titolo: "Opening 'Nduja straight away",
      sotto: "Open Home Assistant and see the dashboard right away.",
      serve: "When it opens, Home Assistant shows the **default dashboard**. In ⚙️ Settings → **🚀 Open 'Nduja at start-up** an admin creates the **«'Nduja»** dashboard with one tap: a Home Assistant «webpage» dashboard that shows the dashboard full screen and stays right after every update. Then you choose it as the start page.",
      tocchi: [
        "**Just for you**: Profile (bottom of the sidebar) → Appearance → Dashboard → «'Nduja».",
        "**For everyone** (admins): Settings → Dashboards → ⋮ next to «'Nduja» → Set as default.",
        "**🗑 Remove**: deletes the «'Nduja» dashboard; the others don't change.",
      ],
      sola: "The choice is per user, not per device: for a wall tablet that differs from the others, use a dedicated user. After updating to 0.8.5 Home Assistant needs a restart.",
      consigli: [
        "**Echo Show**: Amazon doesn't let you pin a web page to the Alexa screen. Say «Alexa, open Silk», go to your Home Assistant address followed by **/nduja** and save it in Silk's **bookmarks**: next time it opens in two taps. In ⚙️ Settings turn on **kiosk mode** on that Echo, so the sidebar and header disappear. After a while the Echo may go back to its own screen: reopen it from the bookmarks.",
      ],
    },
  },
  {
    id: "notifiche_app", dopo: "impostazioni", icona: "🔔", scatto: { p: "impostazioni", ls: { mockApp: "1" }, scorri: ".an1" },
    it: {
      titolo: "Notifiche sull'iPhone",
      sotto: "Con l'app «Nduja Casa» gli avvisi arrivano anche ad app chiusa.",
      serve: "Con l'app **Nduja Casa** per iPhone (per ora su TestFlight, su invito) gli avvisi della casa arrivano sul telefono anche quando l'app è chiusa. Ogni telefono **si registra da solo** quando apri l'app e trovi l'elenco in ⚙️ Impostazioni → **🔔 Notifiche sull'iPhone**: ognuno vede i suoi telefoni, un amministratore tutti.",
      tocchi: [
        "**🔔 Manda una prova**: arriva subito una notifica su quel telefono; sotto il nome resta l'esito dell'ultima.",
        "**🗑 Togli**: dimentica il telefono (tocca due volte). Se riapri l'app si registra di nuovo.",
        "**🌙 Ore di silenzio** (amministratori): in quelle ore le notifiche arrivano senza suono; allarme, fumo, gas e acqua suonano sempre.",
        "Per ricevere gli avvisi della Home: Home → Avvisi → **📱** e scegli i telefoni **🌶️**, poi 💾. Toccando la notifica si apre la pagina giusta.",
        "**⏱️ Attività in corso** (app 0.13.0 o successiva): lavatrice, auto in carica, garage o cancello aperto e stampa 3D compaiono da sole sulla schermata di blocco e nella Dynamic Island, e si chiudono alla fine. Qui vedi cosa c'è in corso, scegli i tipi per tutta la casa (amministratori) e con **Spegni** le togli da un telefono; nell'app, ⚙️ → Attività in corso, ognuno sceglie le sue.",
        "**📨 Messaggi delle automazioni** (amministratori): il tasto apre una pagina con una riga per ogni automazione che manda messaggi (Telegram, notify…). Per ognuna scegli **📱 App** (solo sull'app: 'Nduja cambia l'azione in «nduja_dashboard.notifica_app» e tiene una copia per rimetterla identica), **✈️ Telegram** (come oggi) o **📱+✈️ Tutti e due** (anche sull'app, senza toccarla). In alto la ricerca e i tasti «tutte sull'app / su Telegram / e due»; **👥** per scegliere a chi. «App» è grigio per gli script e le automazioni scritte a mano in YAML; se un'automazione spostata sull'app viene cambiata a mano, 'Nduja non la sovrascrive e lo dice. Di base niente cambia.",
        "**🖼️ Foto e pulsanti** (amministratori, app 0.15.0 o successiva): quando suonano al **citofono** arriva la foto della telecamera (scegli quale) con **Apri cancello**, **Apri cancelletto** e **Ignora**; il **garage o cancello** rimasto aperto arriva con **Chiudi**; la **persona** davanti a una telecamera è spenta di base. Per ognuno **Foto** e **Pulsanti** sì o no, poi **💾 Salva**; **🔔 Prova sul mio iPhone** manda una prova i cui pulsanti aprono solo l'app.",
        "**🚨 Livelli degli avvisi** (amministratori, app 0.21.0 o successiva): per ogni tipo di avviso scegli **🔴 Critico** (suona anche con l'iPhone in silenzioso e con Non disturbare: serve un permesso di Apple, finché manca arriva urgente), **🟠 Urgente** (passa la Concentrazione), **🔵 Normale** o **⚪ Passivo** (senza suono e senza accendere lo schermo). Di base fumo, gas, acqua e allarme sono critici, citofono, garage, porte e pioggia urgenti, gli aggiornamenti passivi. **Prova sul mio iPhone** manda una prova per livello; nelle ore di silenzio le normali arrivano passive.",
      ],
      sola: "Senza l'app non cambia niente. Dopo l'aggiornamento alla 0.8.33.1 serve un riavvio di Home Assistant.",
      consigli: [
        "Ogni telefono ha anche la sua entità **notify.nduja_…**: usala nelle tue automazioni con l'azione «notify.send_message», oppure usa l'azione **nduja_dashboard.notifica_app** (testo, titolo, pagina da aprire, persone o telefoni, e dalla 0.8.43 il **livello**).",
      ],
    },
    en: {
      titolo: "Notifications on iPhone",
      sotto: "With the «Nduja Casa» app alerts arrive even with the app closed.",
      serve: "With the **Nduja Casa** iPhone app (for now on TestFlight, by invitation) home alerts reach the phone even when the app is closed. Each phone **registers by itself** when you open the app and you find the list in ⚙️ Settings → **🔔 Notifications on iPhone**: everyone sees their own phones, an admin sees them all.",
      tocchi: [
        "**🔔 Send a test**: a notification reaches that phone right away; the outcome of the last one stays under the name.",
        "**🗑 Remove**: forgets the phone (tap twice). Reopening the app registers it again.",
        "**🌙 Quiet hours** (admins): during those hours notifications arrive silently; alarm, smoke, gas and water always sound.",
        "To get the Home alerts: Home → Alerts → **📱**, pick the **🌶️** phones, then 💾. Tapping the notification opens the right page.",
        "**⏱️ Live activities** (app 0.13.0 or later): washer, car charging, garage or gate left open and 3D print show up by themselves on the lock screen and in the Dynamic Island, and close at the end. Here you see what's running, pick the types for the whole home (admins) and **Turn off** removes them from one phone; in the app, ⚙️ → Live activities, everyone picks their own.",
        "**📨 Messages from automations** (admins): the button opens a page with a row for every automation that sends messages (Telegram, notify…). For each one pick **📱 App** (only on the app: 'Nduja changes the action to «nduja_dashboard.notifica_app» and keeps a copy to put it back exactly), **✈️ Telegram** (as today) or **📱+✈️ Both** (on the app too, without touching it). At the top, search and the «all on the app / on Telegram / both» buttons; **👥** to pick who gets them. «App» is greyed out for scripts and automations hand-written in YAML; if an automation moved to the app is changed by hand, 'Nduja won't overwrite it and says so. By default nothing changes.",
        "**🖼️ Photos and buttons** (admins, app 0.15.0 or later): when someone rings the **intercom** the camera photo arrives (pick which camera) with **Open gate**, **Open wicket gate** and **Ignore**; a **garage or gate** left open arrives with **Close**; a **person** in front of a camera is off by default. For each one **Photo** and **Buttons** yes or no, then **💾 Save**; **🔔 Test on my iPhone** sends a test whose buttons only open the app.",
        "**🚨 Alert levels** (admins, app 0.21.0 or later): for each alert type pick **🔴 Critical** (sounds even with the iPhone on silent and Do Not Disturb: it needs an Apple permission, until then it arrives as urgent), **🟠 Urgent** (gets through Focus), **🔵 Normal** or **⚪ Passive** (no sound, screen stays off). By default smoke, gas, water and alarm are critical, intercom, garage, doors and rain urgent, updates passive. **Test on my iPhone** sends one test per level; during quiet hours normal alerts arrive passive.",
      ],
      sola: "Without the app nothing changes. After updating to 0.8.33.1 Home Assistant needs a restart.",
      consigli: [
        "Each phone also has its own **notify.nduja_…** entity: use it in your automations with the «notify.send_message» action, or use the **nduja_dashboard.notifica_app** action (text, title, page to open, people or phones, and since 0.8.43 the **livello** level).",
      ],
    },
  },
  {
    id: "stanze", dopo: "home", icona: "🏠", scatto: { p: "home", ls: { mockDoppie: "1" }, clic: '[data-act="edToggle"]|[data-act="stCoppia"]', attesa: 1200 },
    it: {
      titolo: "Stanze doppie",
      sotto: "Due stanze uguali? Uniscile, anche in Home Assistant.",
      serve: "Le stanze della plancia sono le **aree di Home Assistant**. «Nascondi» le toglie solo dalla plancia; se hai due aree per la stessa stanza (per esempio «Soggiorno» e «soggiorno 2») la plancia te lo dice in ✏️ Modifica e nella procedura guidata, e le sistema davvero.",
      tocchi: [
        "**🔀 Unisci in «…»**: sposta dispositivi ed entità nell'altra stanza; subito dopo puoi **↶ Annullare**.",
        "**🗑 Elimina «…»**: poi elimina la stanza rimasta vuota, anche da Home Assistant (tocca due volte).",
        "Da **✏️ sulla stanza** (Home → ✏️ Modifica): «Unisci con…» per scegliere tu l'altra stanza, «Elimina stanza» se è vuota.",
      ],
      sola: "Solo per gli amministratori. Prima di cambiare qualcosa la plancia fa una copia di sicurezza delle sue scelte e porta nome, sensori e ordine della stanza eliminata su quella che resta. L'area di Home Assistant, una volta eliminata, si ricrea a mano.",
    },
    en: {
      titolo: "Duplicate rooms",
      sotto: "Two identical rooms? Merge them, in Home Assistant too.",
      serve: "The dashboard's rooms are **Home Assistant areas**. «Hide» only removes them from the dashboard; if you have two areas for the same room (for example «Living room» and «living room 2») the dashboard tells you in ✏️ Edit and in the setup wizard, and really fixes them.",
      tocchi: [
        "**🔀 Merge into «…»**: moves devices and entities to the other room; right after, you can **↶ Undo**.",
        "**🗑 Delete «…»**: then deletes the room left empty, from Home Assistant too (tap twice).",
        "From **✏️ on the room** (Home → ✏️ Edit): «Merge with…» to pick the other room yourself, «Delete room» if it's empty.",
      ],
      sola: "Admins only. Before changing anything the dashboard makes a safety copy of its choices and carries the deleted room's name, sensors and order over to the one that stays. A deleted Home Assistant area has to be recreated by hand.",
    },
  },
  {
    id: "copie", dopo: "impostazioni", icona: "🛟", scatto: { p: "impostazioni", ls: { mockVersione: "0.7.63-dev", mockCopie: COPIE_PROVA }, clic: '[data-act="cpApri"]', attesa: 1200 },
    it: {
      titolo: "Copie di sicurezza",
      sotto: "Le scelte della casa si salvano da sole: se qualcosa va storto, torni indietro.",
      serve: "Home Assistant salva da solo una **copia delle scelte della casa** (scelte della plancia e dati di Colpo d'occhio, Faccende, Bacheca, Liste, Piante…) **prima di ogni cambiamento grosso** (procedura guidata, importazione, ripristino, «Ricomincia dal benvenuto», aggiornamento di 'Nduja) e **una volta al giorno** se qualcosa è cambiato. Tiene le ultime 10 copie più l'ultima di ognuna delle 3 versioni di 'Nduja più recenti; sono compresse e stanno in Home Assistant, quindi valgono per tutti i dispositivi.",
      tocchi: [
        "**⚙️ Impostazioni → 🛟 Copie di sicurezza → Apri**: l'elenco con data, motivo, chi ha fatto il cambiamento e dimensione.",
        "**↩️ Ripristina**: dice cosa cambierà, poi rimette la copia; prima fa una copia di adesso, così puoi sempre tornare indietro.",
        "**⬇️**: scarica la copia come file (si ricarica con «Importa le impostazioni»). **🗑**: la elimina (tocca due volte).",
      ],
      sola: "Solo per gli amministratori. Ripristinare non tocca dispositivi né automazioni di Home Assistant; restano fuori le cose del momento, come le pause delle automazioni e l'irrigazione in corso.",
      consigli: [
        "Le copie sono anche nei backup di Home Assistant: se rifai Home Assistant da un backup, tornano anche loro.",
      ],
    },
    en: {
      titolo: "Safety copies",
      sotto: "The home's choices save themselves: if something goes wrong, you go back.",
      serve: "Home Assistant saves by itself a **copy of the home's choices** (dashboard choices and the data of At a glance, Chores, Board, Lists, Plants…) **before every big change** (setup wizard, import, restore, «Restart from the welcome screen», 'Nduja update) and **once a day** if something changed. It keeps the latest 10 copies plus the latest of each of the 3 most recent 'Nduja versions; they're compressed and stored in Home Assistant, so they apply to every device.",
      tocchi: [
        "**⚙️ Settings → 🛟 Safety copies → Open**: the list with date, reason, who made the change and size.",
        "**↩️ Restore**: tells you what will change, then puts the copy back; first it makes a copy of now, so you can always go back.",
        "**⬇️**: downloads the copy as a file (load it back with «Import settings»). **🗑**: deletes it (tap twice).",
      ],
      sola: "Admins only. Restoring doesn't touch Home Assistant devices or automations; things of the moment stay out, like automation pauses and watering in progress.",
      consigli: [
        "The copies are also in Home Assistant's backups: if you rebuild Home Assistant from a backup, they come back too.",
      ],
    },
  },
  {
    id: "backup", dopo: "impostazioni", icona: "🛟", scatto: { p: "impostazioni", clic: '[data-act="bkApri"]', attesa: 1600 },
    it: {
      titolo: "Backup di Home Assistant",
      sotto: "Tutto Home Assistant al sicuro, regolato dalla plancia (#15).",
      serve: "Usa i **backup automatici di Home Assistant**: quello che scegli qui lo ritrovi in Impostazioni → Sistema → Backup. Salva **tutto Home Assistant** (impostazioni, cronologia, app), non solo le scelte della plancia come le 🛟 Copie di sicurezza.",
      tocchi: [
        "**⚙️ Impostazioni → 🛟 Backup di Home Assistant → Apri**: com'è andato l'ultimo backup, il prossimo e **🛟 Fai un backup adesso**, con l'avanzamento.",
        "**Cosa salvare** (tutto o solo alcune parti), **quando** (ogni giorno, alcuni giorni o solo a mano, all'ora che vuoi), **dove** (questo Home Assistant, Google Drive, NAS…), **quante copie tenere**. Poi **💾 Salva in Home Assistant**.",
        "In fondo gli **ultimi backup**; per ripristinare o scaricare c'è il collegamento a Home Assistant.",
      ],
      sola: "Solo per gli amministratori. Mostra solo le scelte e le posizioni che il tuo Home Assistant ha; se manca Google Drive c'è il pulsante per aggiungerlo. Negli **Avvisi** della Home avvisa se l'ultimo backup non è riuscito o ha più di 8 giorni; nella pagina **Aggiornamenti** c'è l'ultimo backup.",
      consigli: [
        "La **chiave di cifratura** la crea Home Assistant e la plancia non la mostra mai: conservala fuori da Home Assistant. Senza la chiave i backup non si ripristinano.",
        "Tieni almeno una copia **fuori casa** (Google Drive o un NAS).",
      ],
    },
    en: {
      titolo: "Home Assistant backups",
      sotto: "All of Home Assistant kept safe, set from the dashboard (#15).",
      serve: "It uses **Home Assistant's automatic backups**: what you choose here shows up in Settings → System → Backups. It saves **all of Home Assistant** (settings, history, apps), not just the dashboard's choices like 🛟 Safety copies.",
      tocchi: [
        "**⚙️ Settings → 🛟 Home Assistant backups → Open**: how the last backup went, the next one and **🛟 Back up now**, with progress.",
        "**What to save** (everything or only some parts), **when** (every day, some days or manual only, at the time you want), **where** (this Home Assistant, Google Drive, NAS…), **how many copies to keep**. Then **💾 Save to Home Assistant**.",
        "At the bottom the **latest backups**; to restore or download there's a link to Home Assistant.",
      ],
      sola: "Admins only. It shows only the choices and locations your Home Assistant has; if Google Drive is missing there's a button to add it. The Home **Alerts** warn you if the last backup failed or is older than 8 days; the **Updates** page shows the last backup.",
      consigli: [
        "Home Assistant creates the **encryption key** and the dashboard never shows it: keep it outside Home Assistant. Without the key backups can't be restored.",
        "Keep at least one copy **off-site** (Google Drive or a NAS).",
      ],
    },
  },
  {
    id: "lavoro", dopo: "home", icona: "👔", scatto: { p: "home", ls: { mockLavoro: "1" }, clic: '.ps2[data-id="person.mario"]|.lv1k [data-act="lvReg"]', attesa: 1200 },
    it: {
      titolo: "Ore di lavoro",
      sotto: "Entrate, uscite, ore e straordinari contati da soli con la posizione del telefono.",
      serve: "Tocca una **persona** (scheda Persone della Home): nella sezione **👔 Lavoro** vedi se è **dentro** e da che ora, le ore di **oggi** con la barra delle ore previste, la **settimana** e il **mese** con gli **straordinari**, le ferie e la malattia, e i giorni lavorativi **da segnare** (senza presenze né assenza). Entrate e uscite le registra **Home Assistant**, anche a plancia chiusa: quando arriva nella zona di lavoro e ci resta qualche minuto. In Home la scheda **«Lavoro»** con le ore di oggi e della settimana: la vede solo la persona stessa.",
      tocchi: [
        "**👔 Attiva** (o **✏️**): la zona di lavoro (anche più d'una), i minuti per contare entrata e uscita, l'**orario fisso** (inizio, fine, pausa) o **a turni** con il calendarietto, i giorni lavorativi, le ore previste, da quanti minuti conta lo straordinario, i tipi di assenza e **🚑 in giro** (uscite nel turno non contate).",
        "**📋 Registro**: il mese giorno per giorno. Tocca un giorno per **aggiungere, spostare o togliere** un'entrata o un'uscita (per quando il GPS sbaglia, con una nota) o segnarlo come **ferie, malattia, permesso, altro**.",
        "**🏖 Assenza**: dal… al…, anche in anticipo. **⬇️ CSV**: il mese in un file per Excel o LibreOffice.",
      ],
      sola: "Le ore di una persona le vedono **solo lei e gli amministratori**. Serve l'**app di Home Assistant** sul telefono con la posizione (o un altro tracker) e una **zona «Lavoro»**; senza, la sezione dice come averle.",
      consigli: [
        "Se a pranzo resti al lavoro, la pausa del turno si toglie lo stesso dopo 6 ore (si spegne in ✏️).",
        "Una zona con un raggio di 100–200 m basta: più grande conta anche il bar di fronte.",
      ],
    },
    en: {
      titolo: "Working hours",
      sotto: "Entries, exits, hours and overtime counted automatically from the phone's location.",
      serve: "Tap a **person** (People card on Home): the **👔 Work** section shows whether they're **in** and since when, **today's** hours with a bar of the expected ones, the **week** and the **month** with **overtime**, holidays and sick leave, and the working days **to mark** (no attendance and no absence). Entries and exits are recorded by **Home Assistant**, even with the dashboard closed: when they reach the work zone and stay a few minutes. On Home the **«Work»** card with today's and this week's hours: only the person themselves sees it.",
      tocchi: [
        "**👔 Turn on** (or **✏️**): the work zone (more than one too), the minutes to count entry and exit, **fixed hours** (start, end, break) or **shifts** with the small calendar, working days, expected hours, from how many minutes overtime counts, the absence types and **🚑 out and about** (exits during the shift not counted).",
        "**📋 Log**: the month day by day. Tap a day to **add, move or remove** an entry or exit (for when GPS gets it wrong, with a note) or mark it as **holiday, sick leave, leave, other**.",
        "**🏖 Absence**: from… to…, in advance too. **⬇️ CSV**: the month in a file for Excel or LibreOffice.",
      ],
      sola: "A person's hours are seen **only by them and the administrators**. You need the **Home Assistant app** on the phone with location (or another tracker) and a **«Work» zone**; without them the section says how to get them.",
      consigli: [
        "If you stay at work for lunch, the shift break is deducted anyway after 6 hours (you can turn it off in ✏️).",
        "A zone with a 100–200 m radius is enough: a bigger one also counts the café across the street.",
      ],
    },
  },
  {
    id: "segnala", dopo: "impostazioni", icona: "🐞", scatto: { p: "impostazioni", clic: '[data-act="sgApri"]' },
    it: {
      titolo: "Segnala un problema",
      sotto: "Qualcosa non va o hai un'idea? Un tocco e la segnalazione è pronta.",
      serve: "**⚙️ Impostazioni → 🐞 Segnala un problema** (anche nella schermata «La plancia non riesce a partire») prepara una segnalazione per GitHub: scegli il tipo (non funziona, si vede male, va lento, idea), scrivi un **titolo** breve (facoltativo) e cosa è successo, e la plancia aggiunge da sola **i dettagli che servono**: versioni di 'Nduja e di Home Assistant, browser e dispositivo, lingua, grafica e fluidità, quante entità e pagine, la pagina aperta e gli ultimi errori con file e riga.",
      tocchi: [
        "**Titolo**: diventa il titolo della segnalazione su GitHub, dopo [Problema] o [Idea]; se lo lasci vuoto si usano le prime parole del messaggio.",
        "**Tocco su una riga dei dettagli**: la togli (diventa barrata); il riquadro sotto mostra **esattamente** cosa verrà inviato.",
        "**↗ Apri su GitHub**: apre la segnalazione già compilata; se il testo è troppo lungo lo copia negli appunti e ti dice di incollarlo.",
        "**📋 Copia**: mette tutto negli appunti, per incollarlo dove vuoi.",
      ],
      sola: "**Niente dati personali**: niente nomi di entità, indirizzi IP o web, posizione o persone. Non parte niente da solo: la invii tu, su GitHub (serve un account gratuito).",
      consigli: [
        "Scrivi cosa stavi facendo e cosa ti aspettavi: aiuta più di ogni dettaglio tecnico.",
      ],
    },
    en: {
      titolo: "Report a problem",
      sotto: "Something's wrong or have an idea? One tap and the report is ready.",
      serve: "**⚙️ Settings → 🐞 Report a problem** (also on the «The dashboard can't start» screen) prepares a GitHub report: pick the kind (doesn't work, looks wrong, slow, idea), write a short **title** (optional) and what happened, and the dashboard adds **the details needed** by itself: 'Nduja and Home Assistant versions, browser and device, language, graphics and smoothness, how many entities and pages, the open page and the latest errors with file and line.",
      tocchi: [
        "**Title**: it becomes the title of the GitHub report, after [Problem] or [Idea]; if you leave it empty the first words of the message are used.",
        "**Tap a details line**: it's removed (struck through); the box below shows **exactly** what will be sent.",
        "**↗ Open on GitHub**: opens the report already filled in; if the text is too long it copies it to the clipboard and tells you to paste it.",
        "**📋 Copy**: puts everything on the clipboard, to paste wherever you like.",
      ],
      sola: "**No personal data**: no entity names, IP or web addresses, location or people. Nothing is sent by itself: you send it, on GitHub (a free account is needed).",
      consigli: [
        "Write what you were doing and what you expected: it helps more than any technical detail.",
      ],
    },
  },
  {
    id: "oggetti", fine: true, icona: "🖼️", scatto: { p: "sicurezza", clic: '[data-k="cancello:cover.cancello"]' },
    it: {
      titolo: "Schede oggetto",
      sotto: "Tocchi un oggetto e lui ti risponde.",
      serve: "Cancello, porta con serratura, robot, clima, luci, lavatrice, asciugatrice, lavastoviglie, casse e TV hanno una **scheda grande**: l'oggetto disegnato al centro si muove con lo stato vero (il cancello scorre, la chiave gira, l'oblò gira) e in alto **una frase come se parlasse** («Sono chiuso. Tutto tranquillo.»). Sotto i comandi più usati, grandi.",
      tocchi: [
        "**Tocco**: l'azione principale (apri o chiudi, pausa, accendi).",
        "**Tocco lungo** (un anello si riempie): sblocca la porta, apri e tieni aperto il cancello, muto per le casse.",
        "**Cerchio da trascinare**: temperatura del clima, luminosità delle luci e volume delle casse.",
      ],
      sola: "Si aprono toccando l'oggetto nella sua pagina, nella Home o nella scheda «✨ Oggetti in primo piano».",
      consigli: [
        "Le frasi si spengono una per una in ⚙️ Impostazioni → 🎨 Aspetto → «Frasi degli oggetti».",
        "Preferisci i pannelli di prima? ⚙️ Impostazioni → Questo dispositivo → «Pannelli di prima».",
      ],
    },
    en: {
      titolo: "Object cards",
      sotto: "Tap an object and it answers.",
      serve: "Gate, door lock, robot vacuum, climate, lights, washing machine, dryer, dishwasher, speakers and TVs have a **big card**: the object drawn in the middle moves with its real state (the gate slides, the key turns, the drum spins) and at the top **a sentence as if it were talking** («I'm closed. All quiet.»). Below are the most used controls, big.",
      tocchi: [
        "**Tap**: the main action (open or close, pause, turn on).",
        "**Long press** (a ring fills up): unlock the door, open and keep the gate open, mute a speaker.",
        "**Dial to drag**: climate temperature, light brightness and speaker volume.",
      ],
      sola: "They open when you tap the object on its page, on Home or in the «✨ Featured objects» card.",
      consigli: [
        "Sentences can be turned off one by one in ⚙️ Settings → 🎨 Appearance → «Object sentences».",
        "Prefer the old panels? ⚙️ Settings → This device → «Previous panels».",
      ],
    },
  },
  {
    id: "assistente", fine: true, icona: "🎙️", scatto: { p: "home", clic: '[data-act="vcApri"]' },
    it: {
      titolo: "Assistente vocale",
      sotto: "Parla o scrivi alla casa, da qualsiasi pagina.",
      serve: "Il pulsante **🎙️** in alto (sul telefono anche quello rotondo in basso) apre la conversazione con **Assist** di Home Assistant: scrivi o parla, vedi il testo riconosciuto e la risposta, e la senti se la tua pipeline ha una voce.",
      tocchi: [
        "**🎙️** parla (Home Assistant capisce da solo quando hai finito); **✨ Com'è la casa?** e le frasi da toccare.",
        "Sotto la risposta i **chip** dei dispositivi toccati (tocco = acceso/spento) e **↶ Annulla** per 60 s. **🔒** Prima di aprire o sbloccare chiede «Confermi?».",
        "**⏱️** «tra 10 minuti spegni la luce»: lo fa Home Assistant anche a plancia chiusa. **🧠** «ricordati che…» / «dimentica…».",
        "**⚙️ → Assistente**: pipeline, lingua, voce, frasi (per dispositivo); **📜 regole della casa** e ricordi (per tutti, servono con un'IA).",
      ],
      sola: "Usa l'assistente di Home Assistant, senza servizi esterni aggiunti dalla plancia.",
      consigli: [
        "Il microfono funziona solo se apri Home Assistant con un indirizzo https://; altrimenti resta la tastiera.",
      ],
    },
    en: {
      titolo: "Voice assistant",
      sotto: "Talk or type to your home, from any page.",
      serve: "The **🎙️** button at the top (on phones also the round one at the bottom) opens a conversation with Home Assistant's **Assist**: type or talk, see the recognised text and the answer, and hear it if your pipeline has a voice.",
      tocchi: [
        "**🎙️** talk (Home Assistant knows when you've finished); **✨ How's the home?** and the tap-to-send phrases.",
        "Under the answer, **chips** of the devices it touched (tap = on/off) and **↶ Undo** for 60 s. **🔒** Before opening or unlocking it asks «Confirm?».",
        "**⏱️** «in 10 minutes turn off the light»: Home Assistant does it even with the dashboard closed. **🧠** «remember that…» / «forget…».",
        "**⚙️ → Assistant**: pipeline, language, voice, phrases (per device); **📜 house rules** and memories (for everyone, they need an AI).",
      ],
      sola: "It uses Home Assistant's assistant, with no external services added by the dashboard.",
      consigli: [
        "The microphone only works when you open Home Assistant at an https:// address; otherwise the keyboard stays.",
      ],
    },
  },
];
