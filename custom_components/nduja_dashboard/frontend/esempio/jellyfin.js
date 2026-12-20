/* 'Nduja Dashboard — Jellyfin finto per la casa di esempio e per le prove (0.8.16): una piccola libreria inventata
   (16 film, 3 serie con episodi, 6 canali con la guida), i lettori Jellyfin, qBittorrent e le risposte ai comandi nduja_dashboard/jf_*.
   Titoli, trame e canali sono inventati; le locandine sono disegni SVG fatti qui al volo (niente immagini vere).
   Scelte di prova (localStorage): mockNoJF = niente Jellyfin; mockNoJfTv = Jellyfin senza TV in diretta; mockNoQb = niente qBittorrent;
   mockJfGioca = un episodio già in riproduzione sulla TV; mockJfErr = "spento" | "token" (jf_* rispondono con quell'errore);
   mockJfLento = ms di attesa per ogni risposta (per vedere i caricamenti).
   0.8.16.1: mockJfGemello = c'è un secondo lettore «Samsung Smart TV» acceso (l'app reinstallata ne ha creato uno nuovo) e quello vecchio è spento;
   mockJfMusica = il telefono di Anna sta ascoltando musica con l'app Jellyfin (non va in «In riproduzione»).
   0.8.42 🟢 Emby finto: mockEmby = "1" (solo Emby, collegato) | "2" (Jellyfin ed Emby insieme) | "proposta" (Emby non collegato, ma nella
   configurazione YAML di Home Assistant) | "vuoto" (Emby non collegato). Le sessioni di Emby: «Telefono di Marco» sempre, «Samsung TV soggiorno»
   quando la TV soggiorno passa alla sorgente «Emby» (dopo mockEmbyApre ms; mockEmbyAperta = già aperta), una cassa DLNA che non riceve video (scartata
   dal finto backend come da quello vero). mockEmbyGioca = la TV soggiorno sta già guardando un episodio. Il collegamento salvato sta in mockEmbyConf. */
export function jellyfinFinto({ ls, IMG }) {
  const no = k => !!ls.getItem(k), now = Date.now() / 1000;
  const EMB = ls.getItem("mockEmby") || "", conJf = !EMB || EMB === "2";
  if (no("mockNoJF") && !EMB) return { ent: {}, reg: {}, ws: null, svc: () => false };
  /* ---------- disegni ---------- */
  const h = s => { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const enc = svg => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  const escX = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const righe = (s, n = 14) => { const W = String(s).split(" "), R = []; let r = ""; for (const w of W) { if ((r + " " + w).trim().length > n && r) { R.push(r); r = w; } else r = (r + " " + w).trim(); } if (r) R.push(r); return R.slice(0, 3); };
  /** locandina 2:3: cielo sfumato, un astro, colline o onde, il titolo in basso */
  function poster(titolo, sotto = "", largo = false) {
    const k = h(titolo), a = k % 360, b = (a + 40 + k % 80) % 360, W = largo ? 640 : 400, H = largo ? 360 : 600, sc = k % 3;
    const astro = `<circle cx="${W * (.25 + (k % 50) / 100)}" cy="${H * .3}" r="${W * .12}" fill="hsl(${(a + 180) % 360} 90% 75%)" opacity=".9"/>`;
    const terra = sc === 0 ? `<path d="M0 ${H * .72} Q ${W * .3} ${H * .55} ${W * .55} ${H * .68} T ${W} ${H * .62} V ${H} H 0Z" fill="hsl(${b} 45% 18%)"/><path d="M0 ${H * .8} Q ${W * .4} ${H * .7} ${W} ${H * .78} V ${H} H 0Z" fill="hsl(${b} 50% 11%)"/>`
      : sc === 1 ? Array.from({ length: 4 }, (_, i) => `<path d="M0 ${H * (.62 + i * .08)} q ${W / 8} -${H * .03} ${W / 4} 0 t ${W / 4} 0 t ${W / 4} 0 t ${W / 4} 0 V ${H} H 0Z" fill="hsl(${b} 60% ${30 - i * 6}%)" opacity=".9"/>`).join("")
      : `<path d="M0 ${H * .75} L ${W * .2} ${H * .55} L ${W * .35} ${H * .66} L ${W * .58} ${H * .42} L ${W * .8} ${H * .64} L ${W} ${H * .5} V ${H} H 0Z" fill="hsl(${b} 35% 14%)"/>`;
    const T = largo ? "" : righe(titolo).map((r, i, A) => `<text x="${W / 2}" y="${H * .86 - (A.length - 1 - i) * 40}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="34" fill="#fff">${escX(r)}</text>`).join("")
      + (sotto ? `<text x="${W / 2}" y="${H * .94}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" letter-spacing="4" fill="rgba(255,255,255,.75)">${escX(sotto.toUpperCase())}</text>` : "");
    return enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${a} 70% 35%)"/><stop offset="1" stop-color="hsl(${b} 60% 12%)"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>${astro}${terra}${T}</svg>`);
  }
  const logo = (nome, col) => enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect x="6" y="22" width="108" height="76" rx="18" fill="${col}"/><text x="60" y="71" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="30" fill="#fff">${escX(nome)}</text></svg>`);

  /* ---------- la libreria ---------- */
  const id = n => n.toString(16).padStart(32, "0");
  const G = ["Avventura", "Commedia", "Dramma", "Fantascienza", "Giallo", "Animazione", "Documentario", "Thriller"];
  const FILM = [["Il faro di Capo Vaticano", 2023, [2, 7], 8.1, 118, "Una guardiana del faro trova un messaggio in bottiglia che riapre un mistero di trent'anni prima."],
    ["Peperoncino rosso", 2021, [1], 6.9, 96, "Una cuoca di paese sfida un famoso chef in una gara che nessuno dei due può permettersi di perdere."],
    ["L'ultima corriera", 2019, [2], 7.4, 104, "L'autista dell'ultima corriera di montagna fa il suo ultimo viaggio, con passeggeri molto speciali."],
    ["Orbita bassa", 2024, [3, 7], 7.8, 131, "Tre tecnici restano bloccati su una stazione orbitale mentre a terra nessuno risponde."],
    ["Le api di nonna Rosa", 2020, [5, 1], 7.2, 82, "Un'ape curiosa parte alla ricerca del fiore più dolce della valle."],
    ["Mare d'inverno", 2018, [2], 6.6, 101, "Due fratelli si ritrovano nella casa al mare chiusa per l'inverno per decidere se venderla."],
    ["Il codice dello scirocco", 2022, [4, 7], 7.0, 112, "Un ispettore stanco e una giovane informatica inseguono un ricattatore che firma i messaggi col vento."],
    ["Bassa marea", 2017, [7], 6.4, 99, "Un sub trova sotto il molo qualcosa che non doveva essere lì."],
    ["La sagra", 2023, [1], 6.8, 92, "Il paese si prepara alla sagra più importante dell'anno, ma il palco è sparito."],
    ["Pianeta Ottavio", 2025, [3, 0], 7.6, 124, "Un robot giardiniere scopre di essere l'ultimo custode di un pianeta da far rifiorire."],
    ["Uliveti", 2016, [6], 8.3, 74, "Un anno nella vita di un uliveto secolare, dalla potatura alla molitura."],
    ["Treno di notte", 2021, [4], 7.1, 108, "Su un treno notturno un passeggero scompare tra due stazioni."],
    ["Lampare", 2020, [2], 7.5, 115, "Una famiglia di pescatori e l'ultima stagione delle lampare."],
    ["Fuga dal castello", 2022, [0, 1], 6.5, 94, "Quattro ragazzi in gita scolastica restano chiusi in un castello per una notte."],
    ["Il segreto del vulcano", 2024, [0, 5], 7.3, 88, "Una ragazzina e il suo drago di pietra devono fermare il risveglio del vulcano."],
    ["Radio Sud", 2019, [1, 2], 7.0, 103, "Una piccola radio locale rischia di chiudere: gli ascoltatori decidono di salvarla."]]
    .map(([n, anno, g, voto, min, trama], i) => ({ id: id(0x1000 + i), tipo: "film", nome: n, anno, generi: g.map(x => G[x]), voto, eta: i % 3 ? "T" : "VM14", min, trama,
      visto: i === 2 || i === 10, pct: i === 0 ? 46 : i === 6 ? 12 : null, aggiunto: new Date(Date.now() - (i * 5 + 1) * 864e5).toISOString() }));
  const SERIE = [["Commissario Brigante", 2022, [4, 2], 7.9, [6, 6], "Un commissario di provincia risolve casi che sembrano piccoli e non lo sono mai."],
    ["La pizzeria sul porto", 2023, [1], 7.2, [8], "Le giornate di una pizzeria sul porto e dei suoi clienti, tra un'ordinazione e l'altra."],
    ["Stazione Aurora", 2025, [3, 7], 8.4, [5, 5], "Sulla prima base lunare abitata qualcuno non è chi dice di essere."]]
    .map(([n, anno, g, voto, st, trama], i) => ({ id: id(0x2000 + i), tipo: "serie", nome: n, anno, generi: g.map(x => G[x]), voto, eta: "T", trama, stagioni: st,
      aggiunto: new Date(Date.now() - (i * 3 + 2) * 864e5).toISOString() }));
  const TITOLI_EP = ["Il primo giorno", "Vento di levante", "La chiave", "Notte al porto", "Il testimone", "Fuori orario", "Il conto", "Doppio turno"];
  const EP = {};
  SERIE.forEach((s, si) => { EP[s.id] = s.stagioni.map((n, k) => ({ num: k + 1, nome: "Stagione " + (k + 1), episodi: Array.from({ length: n }, (_, e) => {
    const vist = si === 0 ? k === 0 || e < 2 : si === 2 && k === 0 && e < 3;
    return { id: id(0x3000 + si * 100 + k * 10 + e), tipo: "episodio", nome: TITOLI_EP[(e + k * 3 + si) % TITOLI_EP.length], serie: { id: s.id, nome: s.nome }, stagione: k + 1, episodio: e + 1,
      min: 44 + (e * 3) % 12, visto: vist, pct: si === 0 && k === 1 && e === 2 ? 35 : null, trama: "Un episodio inventato per la casa di esempio: " + s.trama.toLowerCase() };
  }) })); s.nonVisti = EP[s.id].flatMap(x => x.episodi).filter(e => !e.visto).length; });
  const img = x => ({ locandina: poster(x.tipo === "episodio" ? x.serie.nome : x.nome, x.tipo === "serie" ? "serie" : x.tipo === "episodio" ? "" : String(x.anno || "")),
    sfondo: poster((x.tipo === "episodio" ? x.serie.nome : x.nome) + " sfondo", "", true), ...(x.tipo === "episodio" ? { anteprima: poster(x.serie.nome + " " + x.stagione + x.episodio, "", true) } : {}) });
  const vista = (x, scheda) => { const { trama, stagioni, ...r } = x; return { ...r, ...img(x), ...(scheda ? { trama, sfondoGrande: img(x).sfondo, attori: ["Attrice Inventata", "Attore di Prova"], regia: ["Regista Finto"] } : {}) }; };
  const TUTTI = [...FILM, ...SERIE], TROVA = i => TUTTI.find(x => x.id === i) || Object.values(EP).flatMap(s => s.flatMap(x => x.episodi)).find(e => e.id === i);
  const CAN = [["Rete Uno", "1", "#c0392b", "Telegiornale della sera", 20, 0, 30], ["Due Mari", "2", "#2471a3", "Il grande quiz", 19, 50, 70], ["Canale Sud", "3", "#7d3c98", "Documentario: i borghi", 20, 10, 50],
    ["Sport 24", "24", "#1e8449", "Calcio: il posticipo", 20, 45, 110], ["Cinema+", "31", "#b9770e", "Il faro di Capo Vaticano", 19, 30, 118], ["Bimbi TV", "42", "#d35400", "Cartoni della sera", 19, 0, 120]]
    .map(([n, num, col, prog, oh, om, dur], i) => { const s = new Date(); s.setHours(oh, om, 0, 0); let ini = s.getTime();
      /* un programma che è in onda adesso, qualunque ora sia: lo sposto di una sua durata alla volta */
      while (ini > Date.now()) ini -= dur * 60e3; while (ini + dur * 60e3 < Date.now()) ini += dur * 60e3;
      return { id: id(0x4000 + i), nome: n, numero: num, logo: logo(n.split(" ").map(w => w[0]).join("").slice(0, 3), col), programma: { nome: prog, titolo: "", inizio: new Date(ini).toISOString(), fine: new Date(ini + dur * 60e3).toISOString() } }; });

  /* ---------- entità ---------- */
  const F_JF = 512 | 1 | 16384 | 4096 | 4 | 8 | 2;
  const st = (s, a = {}, ago = 600) => ({ s, a, lc: now - ago });
  const gioca = no("mockJfGioca");
  const epGioca = EP[SERIE[0].id][1].episodi[2];
  const ent = {
    "sensor.jellyfin_di_casa": st("1", { friendly_name: "Jellyfin di casa Active clients", unit_of_measurement: "clients" }),
    "media_player.samsung_smart_tv": gioca ? st("playing", { friendly_name: "Samsung Smart TV", supported_features: F_JF, media_content_type: "episode", media_title: epGioca.nome, media_series_title: SERIE[0].nome,
      media_season: 2, media_episode: 3, media_duration: epGioca.min * 60, media_position: 1130, media_position_updated_at: new Date(Date.now() - 40e3).toISOString(), entity_picture: poster(SERIE[0].nome + " 23", "", true), volume_level: .3 }, 1200)
      : st("unavailable", { friendly_name: "Samsung Smart TV", supported_features: F_JF, restored: true }),
    "media_player.telefono_di_anna": st("idle", { friendly_name: "Telefono di Anna", supported_features: F_JF }),
    "media_player.chrome": st("idle", { friendly_name: "Chrome", supported_features: 0 }),
  };
  if (no("mockJfGemello") && conJf) ent["media_player.samsung_smart_tv_2"] = st("idle", { friendly_name: "Samsung Smart TV", supported_features: F_JF });
  if (no("mockJfMusica") && conJf) ent["media_player.telefono_di_anna"] = st("playing", { friendly_name: "Telefono di Anna", supported_features: F_JF, media_content_type: "music", media_title: "Canzone inventata",
    media_artist: "Trio Prova", media_album_name: "Strade di prova", media_duration: 200, media_position: 30, media_position_updated_at: new Date().toISOString() });
  if (!conJf) for (const k of Object.keys(ent)) delete ent[k];   // solo Emby: nessuna entità di Jellyfin
  const reg = !conJf ? {} : {
    "sensor.jellyfin_di_casa": { pl: "jellyfin", di: "dev_jf_srv", ec: 1 },
    "media_player.samsung_smart_tv": { pl: "jellyfin", di: "dev_jf_tv", ai: null },
    "media_player.telefono_di_anna": { pl: "jellyfin", di: "dev_jf_anna", ai: null },
    "media_player.chrome": { pl: "jellyfin", di: "dev_jf_chrome", ai: null },
    ...(no("mockJfGemello") ? { "media_player.samsung_smart_tv_2": { pl: "jellyfin", di: "dev_jf_tv2", ai: null } } : {}),
  };
  const devices = !conJf ? [] : [{ id: "dev_jf_srv", name: "Jellyfin di casa", manufacturer: "Jellyfin", model: "Server" }, { id: "dev_jf_tv", name: "Samsung Smart TV", manufacturer: "Jellyfin", model: "Jellyfin for Samsung" },
    { id: "dev_jf_anna", name: "Telefono di Anna", manufacturer: "Jellyfin", model: "Jellyfin Android" }, { id: "dev_jf_chrome", name: "Chrome", manufacturer: "Jellyfin", model: "Jellyfin Web" }];
  if (!no("mockNoQb")) {
    const q = (k, s, a = {}) => { const e = (k === "alternative_speed" ? "switch." : "sensor.") + "qbittorrent_" + k; ent[e] = st(s, { friendly_name: "qBittorrent " + k.replace(/_/g, " "), ...a }); reg[e] = { pl: "qbittorrent", di: "dev_qb", tk: k, ai: null }; };
    q("download_speed", "5.42", { unit_of_measurement: "MiB/s", device_class: "data_rate", state_class: "measurement" }); q("upload_speed", "0.31", { unit_of_measurement: "MiB/s", device_class: "data_rate" });
    q("active_torrents", "2", { unit_of_measurement: "torrents" }); q("inactive_torrents", "5", { unit_of_measurement: "torrents" }); q("paused_torrents", "1", { unit_of_measurement: "torrents" });
    q("errored_torrents", "0", { unit_of_measurement: "torrents" }); q("all_torrents", "8", { unit_of_measurement: "torrents" });
    q("current_status", "downloading", { device_class: "enum" }); q("connection_status", "connected", { device_class: "enum" }); q("alternative_speed", "off");
    ent["sensor.disco_media_spazio_libero"] = st("1384.6", { friendly_name: "Disco media spazio libero", unit_of_measurement: "GiB", device_class: "data_size" });
    devices.push({ id: "dev_qb", name: "qBittorrent", manufacturer: "QBittorrent", model: "qBittorrent" });
  }

  /* ---------- risposte ai comandi ---------- */
  const errore = () => { const e = ls.getItem("mockJfErr"); if (e) throw { code: "jf_" + e, message: e }; };
  const lento = () => new Promise(r => setTimeout(r, +(ls.getItem("mockJfLento") || 0) || 120));
  /* ---------- 🟢 Emby finto (0.8.42) ---------- */
  const EK = "mockEmbyConf", UTENTI = [{ id: "u1", nome: "Marco", admin: true }, { id: "u2", nome: "Bambini", admin: false }];
  if (EMB === "1" || EMB === "2") { if (!ls.getItem(EK)) ls.setItem(EK, JSON.stringify({ indirizzo: "http://192.168.1.60:8096", utente: "u1" })); }
  const conf = () => { try { return JSON.parse(ls.getItem(EK) || "null"); } catch { return null; } };
  const vistaE = () => { const c = conf(); return { indirizzo: c?.indirizzo || "", chiave: !!c, utente: c?.utente || "", nome: c ? "Emby di casa" : "", versione: c ? "4.9.1" : "", utenti: c ? UTENTI : [],
    proposta: EMB === "proposta" && !c ? { indirizzo: "http://192.168.1.60:8096" } : null }; };
  const usaEmby = () => !!EMB && !!conf() && (!conJf || JSON.parse(ls.getItem("mockLayout") || "{}").jfServer === "emby");
  const SESS = { tv: no("mockEmbyAperta") || no("mockEmbyGioca"), gioca: {} };
  if (no("mockEmbyGioca")) { const e = EP[SERIE[0].id][1].episodi[2]; SESS.gioca.tv1 = { id: e.id, nome: e.nome, serie: SERIE[0].nome, tipo: "Episode", stagione: 2, episodio: 3, musica: false, durata: e.min * 60, pos: 1130, pausa: false, immagine: poster(SERIE[0].nome + " 23", "", true) }; }
  const sessioniE = () => [...(SESS.tv ? [{ id: "tv1", nome: "Samsung TV soggiorno", client: "Emby for Samsung", ultimo: new Date().toISOString(), gioca: SESS.gioca.tv1 || null }] : []),
    { id: "tel1", nome: "Telefono di Marco", client: "Emby for Android", ultimo: new Date(Date.now() - 60e3).toISOString(), gioca: SESS.gioca.tel1 || null }];
  async function wsEmby(m) {
    if (m.type === "nduja_dashboard/jf_emby") return vistaE();
    if (m.type === "nduja_dashboard/jf_emby_salva") {
      await new Promise(r => setTimeout(r, 500));
      if (m.daHa) { ls.setItem(EK, JSON.stringify({ indirizzo: "http://192.168.1.60:8096", utente: "u1" })); return vistaE(); }
      const c = conf(), ind = m.indirizzo || c?.indirizzo, k = m.chiave || (c ? "salvata" : "");
      if (!ind || !/^(https?:\/\/)?[^/\s]+/.test(ind)) throw { code: "jf_indirizzo", message: "indirizzo" };
      if (!k) throw { code: "jf_chiave", message: "chiave" };
      if (/sbagliata/.test(k)) throw { code: "jf_token", message: "Emby non accetta più l'accesso" };
      if (/:8097/.test(ind)) throw { code: "jf_spento", message: "non risponde" };
      ls.setItem(EK, JSON.stringify({ indirizzo: /^https?:/.test(ind) ? ind.replace(/\/web\/?$/, "").replace(/\/$/, "") : "http://" + ind, utente: m.utente || c?.utente || "u1" }));
      return vistaE();
    }
    if (m.type === "nduja_dashboard/jf_emby_togli") { ls.removeItem(EK); return { ok: true }; }
    return undefined;
  }

  async function ws(m) {
    await lento();
    if (EMB) { const r = await wsEmby(m); if (r !== undefined) return r; }
    if (m.type === "nduja_dashboard/jf_info" && EMB && !conJf && !conf()) return { server: null, servers: [] };
    if (m.type === "nduja_dashboard/jf_info" && usaEmby()) { errore();
      return { server: { entry_id: "emby", nome: "Emby di casa", id: "e3b0c442", web: conf().indirizzo, tipo: "emby" },
        servers: [...(conJf ? [{ entry_id: "jf_finto", nome: "Jellyfin di casa", tipo: "jellyfin" }] : []), { entry_id: "emby", nome: "Emby di casa", tipo: "emby" }],
        librerie: [{ id: "1", nome: "Film", tipo: "movies" }, { id: "2", nome: "Serie TV", tipo: "tvshows" }, { id: "3", nome: "TV", tipo: "livetv" }], film: true, serie: true, musica: false, tv: no("mockNoJfTv") ? 0 : CAN.length }; }
    if (m.type === "nduja_dashboard/jf_sessioni") { errore(); return { sessioni: sessioniE(), noti: [{ nome: "Samsung TV soggiorno", client: "Emby for Samsung" }, { nome: "Telefono di Marco", client: "Emby for Android" }], t: Date.now() / 1000 }; }
    if (m.type === "nduja_dashboard/jf_play") { errore();
      const x = TROVA(m.item), c = CAN.find(k => k.id === m.item), sid = m.sessione;
      if (!sessioniE().some(k => k.id === sid)) throw { code: "jf_non_trovato", message: "sessione" };
      SESS.gioca[sid] = c ? { id: c.id, nome: c.programma.nome, serie: "", tipo: "TvChannel", musica: false, durata: 0, pos: 0, pausa: false, immagine: c.logo }
        : { id: x.id, nome: x.nome, serie: x.tipo === "episodio" ? x.serie.nome : "", tipo: x.tipo === "episodio" ? "Episode" : "Movie", stagione: x.stagione ?? null, episodio: x.episodio ?? null,
          musica: false, durata: (x.min || 90) * 60, pos: 0, pausa: false, immagine: x.tipo === "episodio" ? img(x).anteprima : img(x).sfondo };
      console.log("EMBY play", sid, m.item); (window.mockEmbyLog ||= []).push(["play", sid, m.item]); return { ok: true }; }
    if (m.type === "nduja_dashboard/jf_comando") { const g = SESS.gioca[m.sessione];
      (window.mockEmbyLog ||= []).push([m.comando, m.sessione]);
      if (g && m.comando === "PlayPause") g.pausa = !g.pausa; if (m.comando === "Stop") delete SESS.gioca[m.sessione]; return { ok: true }; }
    if (m.type === "nduja_dashboard/jf_info") { errore();
      return { server: { entry_id: "jf_finto", nome: "Jellyfin di casa", id: "srv-finto", web: "http://192.168.1.50:8096", tipo: "jellyfin" },
        servers: [{ entry_id: "jf_finto", nome: "Jellyfin di casa", tipo: "jellyfin" }, ...(EMB === "2" && conf() ? [{ entry_id: "emby", nome: "Emby di casa", tipo: "emby" }] : [])],
        librerie: [{ id: id(1), nome: "Film", tipo: "movies" }, { id: id(2), nome: "Serie TV", tipo: "tvshows" }], film: true, serie: true, musica: false, tv: no("mockNoJfTv") ? 0 : CAN.length }; }
    errore();
    if (m.type === "nduja_dashboard/jf_items") {
      if (m.lista === "continua") return { items: [vista(FILM[0]), { ...vista(EP[SERIE[0].id][1].episodi[2]) }, vista(FILM[6])] };
      if (m.lista === "recenti") return { items: [...TUTTI].sort((a, b) => b.aggiunto.localeCompare(a.aggiunto)).slice(0, 10).map(x => vista(x)) };
      let L = TUTTI.filter(x => m.tipo === "film" ? x.tipo === "film" : m.tipo === "serie" ? x.tipo === "serie" : true);
      if (m.cerca) L = L.filter(x => x.nome.toLowerCase().includes(m.cerca.toLowerCase()));
      if (m.genere) L = L.filter(x => x.generi.includes(m.genere));
      const o = m.ordine || "nome";
      L = [...L].sort(o === "recenti" ? (a, b) => b.aggiunto.localeCompare(a.aggiunto) : o === "voto" ? (a, b) => b.voto - a.voto : o === "anno" ? (a, b) => b.anno - a.anno : (a, b) => a.nome.localeCompare(b.nome, "it"));
      const i0 = m.inizio || 0, n = m.quanti || 60;
      return { items: L.slice(i0, i0 + n).map(x => vista(x)), totale: L.length, inizio: i0,
        ...(m.conteggi ? { conteggi: { film: FILM.length, serie: SERIE.length }, generi: [...new Set(TUTTI.flatMap(x => x.generi))].sort() } : {}) };
    }
    if (m.type === "nduja_dashboard/jf_item") { const x = TROVA(m.item); if (!x) throw { code: "jf_non_trovato", message: "non trovato" }; return vista(x, true); }
    if (m.type === "nduja_dashboard/jf_episodi") { const S = EP[m.serie] || []; const tutti = S.flatMap(s => s.episodi);
      return { stagioni: S.map(s => ({ ...s, episodi: s.episodi.map(e => ({ ...e, ...img(e) })) })), prossimo: (tutti.find(e => e.pct) || tutti.find(e => !e.visto) || tutti[0])?.id || null }; }
    if (m.type === "nduja_dashboard/jf_tv") return { canali: CAN };
    return undefined;
  }

  /* ---------- servizi: la TV apre Jellyfin, i lettori Jellyfin suonano ---------- */
  function svc(m, ENT, mockStati) {
    const ids = [].concat(m.target?.entity_id || []), d = m.service_data || {}, metti = (eid, s, a) => { const e = ENT[eid]; if (!e) return; e.s = s; e.a = a; e.lc = Date.now() / 1000; setTimeout(() => mockStati?.({ c: { [eid]: { "+": { s, a, lc: e.lc } } } }), 60); };
    if (m.domain === "media_player" && m.service === "select_source" && ids.includes("media_player.tv_soggiorno") && /jellyfin/i.test(d.source || "")) {
      const tv = ENT["media_player.tv_soggiorno"]; metti("media_player.tv_soggiorno", "on", { ...tv.a, source: "Jellyfin", app_name: "Jellyfin" });
      setTimeout(() => { const j = ENT["media_player.samsung_smart_tv"]; const { restored, ...a } = j.a; metti("media_player.samsung_smart_tv", "idle", a); }, +(ls.getItem("mockJfApre") || 2600));
      return false;   // lascia anche il comportamento normale della TV
    }
    if (EMB && m.domain === "media_player" && m.service === "select_source" && ids.includes("media_player.tv_soggiorno") && /emby/i.test(d.source || "")) {
      const tv = ENT["media_player.tv_soggiorno"]; metti("media_player.tv_soggiorno", "on", { ...tv.a, source: "Emby", app_name: "Emby" });
      setTimeout(() => { SESS.tv = true; }, +(ls.getItem("mockEmbyApre") || 2600));
      return false;
    }
    const jf = ids.filter(x => reg[x]?.pl === "jellyfin");
    if (m.domain !== "media_player" || !jf.length) return false;
    for (const eid of jf) {
      const e = ENT[eid]; if (!e || e.s === "unavailable") continue;
      if (m.service === "play_media") {
        const x = TROVA(d.media_content_id), c = CAN.find(k => k.id === d.media_content_id);
        const a = { ...e.a, media_content_id: d.media_content_id, media_content_type: d.media_content_type, media_position: 0, media_position_updated_at: new Date().toISOString() };
        if (c) Object.assign(a, { media_title: c.programma.nome, media_series_title: null, media_channel: c.nome, media_duration: null, entity_picture: c.logo });
        else if (x?.tipo === "episodio") Object.assign(a, { media_title: x.nome, media_series_title: x.serie.nome, media_season: x.stagione, media_episode: x.episodio, media_duration: x.min * 60, entity_picture: img(x).anteprima });
        else if (x) Object.assign(a, { media_title: x.nome, media_series_title: null, media_season: null, media_episode: null, media_duration: x.min * 60, entity_picture: img(x).sfondo });
        metti(eid, "playing", a);
      } else if (m.service === "media_play_pause") {
        const a = { ...e.a }, play = e.s === "playing";
        if (play && a.media_position_updated_at) a.media_position = Math.round((a.media_position || 0) + (Date.now() - Date.parse(a.media_position_updated_at)) / 1000);
        a.media_position_updated_at = new Date().toISOString(); metti(eid, play ? "paused" : "playing", a);
      } else if (m.service === "media_stop") {
        const a = { ...e.a }; for (const k of ["media_title", "media_series_title", "media_season", "media_episode", "media_duration", "media_position", "media_position_updated_at", "entity_picture", "media_content_id", "media_channel"]) delete a[k];
        metti(eid, "idle", a);
      }
    }
    return true;
  }
  return { ent, reg, devices, ws, svc, emby: !!EMB };
}
