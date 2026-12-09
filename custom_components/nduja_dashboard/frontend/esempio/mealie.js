/* 'Nduja Dashboard — Mealie finto per la casa di esempio e per le prove (0.8.21): 15 ricette inventate (nomi, ingredienti, passaggi,
   valori nutrizionali), un piano pasti di 7 giorni con qualche buco e le risposte ai servizi mealie.* e ai comandi nduja_dashboard/mealie_*.
   Le foto sono disegni SVG fatti qui al volo (un piatto visto dall'alto, colori diversi per ogni ricetta): niente immagini vere.
   Scelte di prova (localStorage): mockNoMealie = niente Mealie; mockMealieCmd = "no" (Home Assistant non riavviato: niente mealie_info né foto);
   mockMealieErr = "spento" (i servizi rispondono con un errore, come con Mealie spento); mockMealieNoRandom = Home Assistant senza set_random_mealplan;
   mockMealieDue = due voci di Mealie (Casa e Mare); mockMealieLista = c'è anche la lista della spesa di Mealie (todo.mealie_spesa). */
export function mealieFinto({ ls }) {
  const no = k => !!ls.getItem(k);
  if (no("mockNoMealie")) return { ent: {}, reg: {}, devices: [], ws: null, svc: () => null, todo: {} };
  const ENTRY = "mealie_finta", ENTRY2 = "mealie_mare";
  /* ---------- foto: un piatto visto dall'alto ---------- */
  const h = s => { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const enc = svg => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  function foto(nome, tipo) {
    const k = h(nome), T = { pasta: [38, 30], pizza: [24, 12], zuppa: [28, 70], dolce: [330, 18], insalata: [100, 40], carne: [18, 140], pesce: [200, 28], colazione: [40, 300] }[tipo] || [30, 120];
    const c1 = `hsl(${T[0]} 80% 55%)`, c2 = `hsl(${(T[0] + T[1]) % 360} 70% 45%)`, c3 = `hsl(${(T[0] + 90) % 360} 60% 40%)`, tov = `hsl(${(k % 5) * 60 + 10} 45% 30%)`;
    const pezzi = Array.from({ length: 9 }, (_, i) => { const a = (k % 360 + i * 40) * Math.PI / 180, r = 26 + (i * 13 + k) % 46;
      return `<ellipse cx="${(200 + Math.cos(a) * r).toFixed(1)}" cy="${(150 + Math.sin(a) * r * .8).toFixed(1)}" rx="${10 + (i * 7 + k) % 12}" ry="${7 + (i * 5 + k) % 9}" fill="${[c1, c2, c3][i % 3]}" transform="rotate(${(i * 37 + k) % 180} ${(200 + Math.cos(a) * r).toFixed(1)} ${(150 + Math.sin(a) * r * .8).toFixed(1)})"/>`; }).join("");
    return enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><pattern id="q" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="${tov}"/><rect width="20" height="20" fill="rgba(255,255,255,.08)"/><rect x="20" y="20" width="20" height="20" fill="rgba(255,255,255,.08)"/></pattern>
      <radialGradient id="p" cx=".45" cy=".4"><stop offset="0" stop-color="#fffdf8"/><stop offset="1" stop-color="#e4ddd2"/></radialGradient></defs>
      <rect width="400" height="300" fill="url(#q)"/><ellipse cx="206" cy="162" rx="128" ry="104" fill="rgba(0,0,0,.28)"/><ellipse cx="200" cy="150" rx="128" ry="104" fill="url(#p)"/>
      <ellipse cx="200" cy="150" rx="96" ry="78" fill="${tipo === "zuppa" ? c1 : "#f3eee6"}" stroke="rgba(0,0,0,.06)" stroke-width="3"/>${tipo === "zuppa" ? `<circle cx="180" cy="140" r="10" fill="${c3}"/><circle cx="218" cy="160" r="7" fill="${c2}"/>` : pezzi}
      <path d="M338 40 v120 M330 40 v40 M346 40 v40 M330 80 q8 10 16 0" stroke="#d9d4cc" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`);
  }
  /* ---------- le ricette (inventate) ---------- */
  const oggi0 = new Date(); oggi0.setHours(12, 0, 0, 0);
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const giorno = n => { const d = new Date(oggi0); d.setDate(d.getDate() + n); return ymd(d); };
  const uid = n => `7e1c0a${String(n).padStart(2, "0")}-4b2d-4c1e-9a3f-${String(n * 7919).padStart(12, "0")}`;
  const TAG = n => ({ tag_id: "t" + h(n), name: n, slug: n.toLowerCase().replace(/[^a-z]+/g, "-") });
  /* [nome, tipo del disegno, etichette, prep, cottura (minuti), porzioni, aggiunta (giorni fa), descrizione, ingredienti, passaggi, nutrizione, foto] */
  const R = [
    ["Pasta con la 'nduja e pomodorini", "pasta", ["Primi", "Piccante", "Veloce"], 10, 15, 4, 2, "Il primo che si fa in un quarto d'ora quando torni tardi: piccante il giusto, con i pomodorini che si sciolgono.",
      ["360 g di pasta corta", "80 g di 'nduja", "300 g di pomodorini", "1 spicchio d'aglio", "olio extravergine q.b.", "sale q.b.", "basilico fresco"],
      ["Metti a bollire l'acqua per la pasta e salala.", "In padella scalda un filo d'olio con l'aglio, poi aggiungi i pomodorini tagliati a metà.", "Dopo 5 minuti sciogli la 'nduja nel sugo con un mestolo d'acqua di cottura.", "Scola la pasta al dente, saltala nel sugo e finisci con il basilico."],
      { calories: "520", protein_content: "17", carbohydrate_content: "72", fat_content: "18", fiber_content: "5" }, true],
    ["Minestra di fagioli e cicoria", "zuppa", ["Zuppe", "Inverno", "Vegetariana"], 15, 50, 4, 9, "Una minestra di casa, densa e calda, con la cicoria ripassata.",
      ["400 g di fagioli cannellini cotti", "1 cespo di cicoria", "1 carota", "1 costa di sedano", "1 cipolla", "1 litro di brodo vegetale", "olio extravergine q.b.", "sale e pepe"],
      ["Lessa la cicoria in acqua salata per 10 minuti e scolala.", "Fai appassire cipolla, carota e sedano tritati con l'olio.", "Aggiungi i fagioli e il brodo e cuoci 30 minuti.", "Unisci la cicoria e cuoci altri 10 minuti. Servi con un filo d'olio a crudo."],
      { calories: "310", protein_content: "15", carbohydrate_content: "40", fat_content: "9", fiber_content: "13" }, true],
    ["Pizza in teglia di casa", "pizza", ["Pizza", "Sabato", "Lievitati"], 30, 25, 6, 20, "Impasto semplice con lunga lievitazione, alta e soffice, da tagliare a quadrotti.",
      ["500 g di farina 0", "350 ml di acqua", "4 g di lievito di birra secco", "10 g di sale", "20 ml di olio", "400 g di passata di pomodoro", "250 g di mozzarella", "origano"],
      ["Sciogli il lievito nell'acqua e impasta con la farina, poi aggiungi sale e olio.", "Lascia lievitare 6 ore a temperatura ambiente, coperto.", "Stendi in teglia unta, condisci con passata, sale e olio.", "Cuoci a 250 °C per 15 minuti, aggiungi la mozzarella e altri 8 minuti."],
      null, true],
    ["Pancake allo yogurt", "colazione", ["Colazione", "Dolce", "Veloce"], 10, 10, 2, 3, "Soffici, con lo yogurt nell'impasto: pronti prima che finisca il caffè.",
      ["150 g di farina", "125 g di yogurt bianco", "1 uovo", "100 ml di latte", "1 cucchiaino di lievito per dolci", "1 cucchiaio di zucchero", "un pizzico di sale", "miele o frutta per servire"],
      ["Sbatti uovo, yogurt, latte e zucchero.", "Aggiungi farina, lievito e sale e mescola appena.", "Cuoci un mestolino alla volta in padella calda, 2 minuti per lato.", "Servi con miele o frutta fresca."],
      { calories: "380", protein_content: "14", carbohydrate_content: "58", fat_content: "9" }, true],
    ["Insalata di arance, finocchi e olive", "insalata", ["Contorni", "Inverno", "Vegana"], 15, 0, 4, 12, "Fresca e colorata, il contorno d'inverno che sta bene con tutto.",
      ["3 arance", "2 finocchi", "80 g di olive nere", "1 cipollotto", "olio extravergine q.b.", "sale e pepe q.b."],
      ["Pela le arance a vivo e tagliale a fette.", "Affetta sottili i finocchi e il cipollotto.", "Unisci tutto con le olive e condisci con olio, sale e pepe."],
      { calories: "160", protein_content: "3", carbohydrate_content: "20", fat_content: "8", fiber_content: "7" }, true],
    ["Polpette al sugo della nonna", "carne", ["Secondi", "Domenica"], 25, 60, 4, 40, "Polpette morbide che cuociono piano nel sugo: il sugo poi condisce la pasta.",
      ["400 g di carne macinata mista", "2 uova", "80 g di pane raffermo", "60 g di formaggio grattugiato", "prezzemolo", "700 ml di passata di pomodoro", "1 cipolla", "olio extravergine q.b.", "sale q.b."],
      ["Ammolla il pane nell'acqua e strizzalo.", "Impasta carne, uova, pane, formaggio, prezzemolo e sale e forma le polpette.", "Fai il sugo con cipolla, olio e passata.", "Cuoci le polpette nel sugo a fuoco basso per un'ora."],
      { calories: "450", protein_content: "32", carbohydrate_content: "18", fat_content: "27" }, true],
    ["Orata al forno con patate", "pesce", ["Secondi", "Pesce", "Forno"], 15, 40, 2, 6, "Il pesce al forno più semplice, con le patate che si insaporiscono sotto.",
      ["1 orata da 600 g", "4 patate", "1 limone", "2 rametti di rosmarino", "1 spicchio d'aglio", "olio extravergine q.b.", "sale e pepe"],
      ["Taglia le patate a spicchi e condiscile con olio, sale e rosmarino.", "Inforna le patate a 200 °C per 15 minuti.", "Aggiungi l'orata farcita con limone, aglio e rosmarino.", "Cuoci altri 25 minuti."],
      { calories: "420", protein_content: "35", carbohydrate_content: "30", fat_content: "17" }, false],
    ["Torta di mele soffice", "dolce", ["Dolci", "Merenda"], 20, 45, 8, 60, "La torta di mele della merenda, con tanta frutta e poco burro.",
      ["3 mele", "200 g di farina", "150 g di zucchero", "3 uova", "80 g di burro", "100 ml di latte", "1 bustina di lievito per dolci", "1 limone (scorza)"],
      ["Monta uova e zucchero, aggiungi burro fuso, latte e scorza di limone.", "Incorpora farina e lievito.", "Unisci due mele a pezzetti e versa nella tortiera.", "Decora con la terza mela a fettine e cuoci a 180 °C per 45 minuti."],
      { calories: "290", protein_content: "5", carbohydrate_content: "45", fat_content: "10" }, true],
    ["Risotto alla zucca", "pasta", ["Primi", "Autunno", "Vegetariana"], 15, 25, 4, 25, "Cremoso e dolce, con la zucca che si scioglie nel riso.",
      ["320 g di riso Carnaroli", "500 g di zucca", "1 scalogno", "1 litro di brodo vegetale", "40 g di burro", "50 g di formaggio grattugiato", "sale q.b."],
      ["Rosola lo scalogno con metà burro, poi la zucca a dadini.", "Tosta il riso e bagna con il brodo un mestolo alla volta.", "A cottura manteca con il resto del burro e il formaggio."],
      { calories: "470", protein_content: "11", carbohydrate_content: "75", fat_content: "13" }, true],
    ["Frittata di patate e cipolle", "colazione", ["Secondi", "Uova", "Veloce"], 10, 20, 3, 14, "Alta e dorata, buona anche fredda il giorno dopo.",
      ["6 uova", "2 patate", "1 cipolla", "40 g di formaggio grattugiato", "olio extravergine q.b.", "sale e pepe"],
      ["Affetta sottili patate e cipolla e cuocile in padella con l'olio.", "Sbatti le uova con formaggio, sale e pepe e versale sulle patate.", "Cuoci a fuoco basso coperto, poi gira la frittata con un piatto."],
      null, false],
    ["Pasta e ceci", "zuppa", ["Primi", "Zuppe", "Inverno"], 10, 35, 4, 33, "Mezza minestra e mezza pasta, con il rosmarino.",
      ["250 g di ditalini", "400 g di ceci cotti", "1 spicchio d'aglio", "1 rametto di rosmarino", "2 cucchiai di passata", "acqua q.b.", "olio extravergine q.b.", "sale q.b."],
      ["Insaporisci aglio e rosmarino nell'olio, aggiungi ceci e passata.", "Copri d'acqua e cuoci 15 minuti, poi frulla metà dei ceci.", "Cuoci la pasta direttamente nella crema, aggiungendo acqua se serve."],
      { calories: "430", protein_content: "18", carbohydrate_content: "70", fat_content: "9", fiber_content: "11" }, true],
    ["Pollo al limone", "carne", ["Secondi", "Veloce"], 10, 20, 4, 5, "Bocconcini di pollo morbidi con una salsina al limone.",
      ["600 g di petto di pollo", "2 limoni", "2 cucchiai di farina", "30 g di burro", "prezzemolo", "sale e pepe"],
      ["Taglia il pollo a bocconcini e infarinalo.", "Rosolalo nel burro, poi sfuma con il succo di limone.", "Cuoci 10 minuti finché la salsa si addensa e finisci con il prezzemolo."],
      { calories: "330", protein_content: "40", carbohydrate_content: "9", fat_content: "14" }, true],
    ["Melanzane alla parmigiana", "pizza", ["Secondi", "Forno", "Vegetariana"], 40, 45, 6, 50, "A strati, con le melanzane grigliate per farla più leggera.",
      ["3 melanzane", "700 ml di passata di pomodoro", "250 g di mozzarella", "80 g di formaggio grattugiato", "basilico", "olio extravergine q.b.", "sale q.b."],
      ["Affetta e griglia le melanzane.", "Prepara un sugo semplice con passata, olio, sale e basilico.", "Fai gli strati: sugo, melanzane, mozzarella, formaggio.", "Cuoci a 190 °C per 40 minuti e lascia riposare prima di tagliare."],
      { calories: "360", protein_content: "17", carbohydrate_content: "18", fat_content: "24" }, true],
    ["Biscotti all'olio", "dolce", ["Dolci", "Colazione", "Senza burro"], 15, 15, 30, 80, "Friabili, senza burro, da inzuppare nel latte.",
      ["300 g di farina", "100 g di zucchero", "80 ml di olio di semi", "1 uovo", "50 ml di latte", "1 cucchiaino di lievito per dolci"],
      ["Mescola uovo, zucchero, olio e latte.", "Aggiungi farina e lievito e forma un panetto.", "Stendi, taglia i biscotti e cuoci a 180 °C per 15 minuti."],
      null, true],
    ["Vellutata di carote e zenzero", "zuppa", ["Zuppe", "Leggera", "Vegana"], 10, 25, 4, 1, "Liscia e profumata, con lo zenzero che scalda.",
      ["600 g di carote", "1 patata", "1 cipolla", "1 pezzetto di zenzero fresco", "800 ml di brodo vegetale", "olio extravergine q.b.", "sale q.b."],
      ["Fai appassire la cipolla nell'olio.", "Aggiungi carote, patata e zenzero a pezzi e il brodo.", "Cuoci 25 minuti e frulla tutto."],
      { calories: "150", protein_content: "3", carbohydrate_content: "24", fat_content: "5", fiber_content: "6" }, true],
  ];
  const ric = R.map(([name, tipo, tags, prep, cott, porz, gg, description, ing, passi, nu, conFoto], i) => {
    const n = i + 1, slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const add = new Date(oggi0); add.setDate(add.getDate() - gg);
    return { recipe_id: uid(n), user_id: "u1", group_id: "g1", household_id: "h1", name, slug, description, categories: [], tags: tags.map(TAG), tools: [],
      date_added: ymd(add), last_made: null, total_time: null, prep_time: null, perform_time: null,
      total_time_seconds: (prep + cott) * 60, prep_time_seconds: prep * 60, perform_time_seconds: cott ? cott * 60 : null,
      image: conFoto ? "f" + (h(name) % 9999).toString(36) : null, rating: null, recipe_servings: porz, recipe_yield_quantity: 0, recipe_yield: "",
      original_url: i % 3 === 0 ? `https://ricette.example/${slug}` : null, _tipo: tipo,
      ingredients: ing.map((x, j) => ({ quantity: 0, unit: null, food: null, note: x, display: x, title: j === 0 && ing.length > 6 && i === 2 ? "Impasto" : j === 5 && i === 2 ? "Condimento" : null, reference_id: "r" + n + "-" + j, original_text: null })),
      instructions: passi.map((x, j) => ({ instruction_id: "p" + n + "-" + j, title: null, text: x, ingredient_references: [] })),
      nutrition: nu ? { cholesterol_content: null, saturated_fat_content: null, sodium_content: null, sugar_content: null, ...nu } : { calories: null }, notes: [], extras: {} };
  });
  const sommario = r => { const x = { ...r }; delete x.ingredients; delete x.instructions; delete x.nutrition; delete x.notes; delete x.extras; delete x._tipo; return x; };
  const completa = r => { const x = { ...r }; delete x._tipo; return x; };
  /* ---------- il piano pasti: 7 giorni con qualche buco ---------- */
  let NEXT = 100;
  const voce = (g, tipo, i, nota) => ({ mealplan_id: ++NEXT, user_id: "u1", group_id: "g1", household_id: "h1", entry_type: tipo, mealplan_date: giorno(g),
    title: nota || "", description: nota ? "" : null, recipe: i != null ? sommario(ric[i]) : null });
  const PIANO = [voce(0, "breakfast", 3), voce(0, "lunch", 0), voce(0, "dinner", 1), voce(0, "side", 4),
    voce(1, "lunch", 10), voce(1, "dinner", null, "Pizza da asporto"),
    voce(2, "breakfast", 13), voce(2, "lunch", 8), voce(2, "dinner", 11),
    voce(3, "dinner", 6), voce(4, "lunch", 5), voce(4, "dinner", 14), voce(4, "dessert", 7),
    voce(5, "lunch", 2), voce(6, "breakfast", 3), voce(6, "lunch", 12)];
  if (ls.getItem("mockMealieVuoto")) PIANO.length = 0;
  /* ---------- entità: i sensori di Mealie (e, a richiesta, la sua lista della spesa) ---------- */
  const st = (s, a) => ({ s, a, lc: Date.now() / 1000 - 600 });
  const ent = { "sensor.mealie_ricette": st(String(ric.length), { friendly_name: "Mealie Ricette", state_class: "total" }), "sensor.mealie_utenti": st("2", { friendly_name: "Mealie Utenti" }) };
  const reg = { "sensor.mealie_ricette": { pl: "mealie", di: "dev_mealie", ec: null }, "sensor.mealie_utenti": { pl: "mealie", di: "dev_mealie", ec: 1 } };
  const todo = {};
  if (no("mockMealieLista")) { ent["todo.mealie_spesa"] = st("2", { friendly_name: "Mealie Spesa", supported_features: 15 }); reg["todo.mealie_spesa"] = { pl: "mealie", di: "dev_mealie" };
    todo["todo.mealie_spesa"] = [{ uid: "ms1", summary: "Farina 0", status: "needs_action" }, { uid: "ms2", summary: "Mozzarella", status: "needs_action" }]; }
  const devices = [{ id: "dev_mealie", name: "Mealie", manufacturer: "Mealie", model: "Mealie", config_entries: [ENTRY], entry_type: "service" }];
  const voci = () => [{ entry_id: ENTRY, titolo: "Mealie", caricata: true }, ...(no("mockMealieDue") ? [{ entry_id: ENTRY2, titolo: "Mealie Mare", caricata: true }] : [])];
  const ritardo = () => new Promise(r => setTimeout(r, +(ls.getItem("mockMealieLento") || 120)));
  /* ---------- comandi della plancia ---------- */
  async function ws(m) {
    if (ls.getItem("mockMealieCmd") === "no") throw { code: "unknown_command", message: "Unknown command." };
    if (m.type === "nduja_dashboard/mealie_info") return { voci: voci() };
    if (m.type === "nduja_dashboard/mealie_foto") {
      await ritardo(); const out = {};
      for (const [id, k] of m.ricette || []) { const r = ric.find(x => x.recipe_id === id); if (r && k && r.image === k) out[id] = r.name.startsWith("Torta") ? "/nduja_dashboard_static/finta/rotta.webp" : foto(r.name, r._tipo); }   // una foto che non si apre: si vede l'icona
      return { foto: out };
    }
    return null;
  }
  const errore = () => { if (ls.getItem("mockMealieErr") === "spento") throw { code: "home_assistant_error", message: "Error connecting to Mealie: Cannot connect to host mealie.local:9000" }; };
  /** risposta ai servizi mealie.* (null = non è un servizio di Mealie) */
  async function svc(m) {
    if (m.domain !== "mealie") return null;
    const d = m.service_data || {};
    if (![ENTRY, ENTRY2].includes(d.config_entry_id)) throw { code: "service_validation_error", message: "Mealie config entry not found" };
    if (ls.getItem("mockMealieNoRandom") && m.service === "set_random_mealplan") throw { code: "not_found", message: "Service mealie.set_random_mealplan not found." };
    await ritardo(); errore();
    console.log("MEALIE", m.service, JSON.stringify(d));
    if (m.service === "get_recipes") { const q = String(d.search_terms || "").toLowerCase();
      const L = ric.filter(r => !q || (r.name + " " + r.description + " " + r.tags.map(x => x.name).join(" ")).toLowerCase().includes(q));
      return { recipes: { items: L.slice(0, Math.min(100, +d.result_limit || 10)).map(sommario) } }; }
    if (m.service === "get_recipe") { const r = ric.find(x => x.slug === d.recipe_id || x.recipe_id === d.recipe_id); if (!r) throw { code: "service_validation_error", message: "Recipe not found" }; return { recipe: completa(r) }; }
    if (m.service === "get_mealplan") { const a = d.start_date || giorno(0), b = d.end_date || giorno(0); return { mealplan: PIANO.filter(p => p.mealplan_date >= a && p.mealplan_date <= b) }; }
    if (m.service === "set_mealplan") { const r = d.recipe_id ? ric.find(x => x.recipe_id === d.recipe_id || x.slug === d.recipe_id) : null;
      if (d.recipe_id && !r) throw { code: "service_validation_error", message: "Recipe not found" };
      const v = { ...voce(0, d.entry_type, null, d.note_title), mealplan_date: d.date, recipe: r ? sommario(r) : null, description: d.note_text || null }; PIANO.push(v); return { mealplan: v }; }
    if (m.service === "set_random_mealplan") { const r = ric[(h(d.date + d.entry_type) + PIANO.length) % ric.length], v = { ...voce(0, d.entry_type, null), mealplan_date: d.date, recipe: sommario(r) }; PIANO.push(v); return { mealplan: v }; }
    if (m.service === "delete_mealplan") { const i = PIANO.findIndex(p => p.mealplan_id === +d.mealplan_id); if (i < 0) throw { code: "service_validation_error", message: "Mealplan not found" }; PIANO.splice(i, 1); return {}; }
    throw { code: "not_found", message: "Service mealie." + m.service + " not found." };
  }
  const entries = () => voci().map(v => ({ entry_id: v.entry_id, domain: "mealie", title: v.titolo, state: "loaded", source: "user" }));
  return { ent, reg, devices, ws, svc, todo, entries };
}
