/* 'Nduja Dashboard — finto Home Assistant: la stessa TV vista da più integrazioni (0.8.51), dati tutti inventati. Solo con le scelte di prova:
   mockTv = "1"    il telecomando di Android TV Remote accetta il comando ma l'app non si apre (come su molti decoder); con ADB si apre;
            "apre" il telecomando apre l'app;
   mockTvNoAdb     senza lettore ADB;  mockTvSola = una sola TV Android, senza doppioni.
   TV sala prove (corridoio): Android TV Remote + ADB nascosto in Home Assistant + Cast + Jellyfin + Music Assistant.
   TV gemella: due apparecchi con lo stesso nome in cucina e in lavanderia. TV cantina: solo Cast, in «idle». TV portico: due voci dubbie. */
const HOME = "com.google.android.apps.tv.launcherx";
export function tvFinte({ ls, IMG, st }) {
  const M = ls.getItem("mockTv"), ent = {}, reg = {}, devices = [];
  if (!M) return { ent, reg, devices, svc: () => undefined };
  const sola = !!ls.getItem("mockTvSola"), adb = !ls.getItem("mockTvNoAdb") && !sola;
  const dev = (id, name, manufacturer, model, area_id = null, extra = {}) => devices.push({ id, name, manufacturer, model, area_id, ...extra });
  const E = (id, s, a, pl, di, ai = null, x = {}) => { ent[id] = st(s, a); reg[id] = { pl, di, ai, ...x }; };
  const AT = 128 | 256 | 1024 | 8 | 512 | 1 | 16384, CA = 128 | 256 | 4 | 8 | 1 | 16384 | 512;
  dev("dev_sp", "TV sala prove", "Demo", "Box 4K", "corridoio");
  E("media_player.sala_prove", "on", { friendly_name: "TV sala prove", device_class: "tv", supported_features: AT, app_id: HOME, app_name: HOME, volume_level: .3 }, "androidtv_remote", "dev_sp", "corridoio");
  E("remote.sala_prove", "on", { friendly_name: "TV sala prove", current_activity: HOME }, "androidtv_remote", "dev_sp", "corridoio");
  if (!sola) {
    dev("dev_sp_c", "TV sala prove", "Demo", "Chromecast built-in", "corridoio");
    E("media_player.sala_prove_cast", "playing", { friendly_name: "TV sala prove", supported_features: CA, volume_level: .3, media_title: "Il giro del lago", media_series_title: "Serie demo", entity_picture: IMG + "cover-a.svg" }, "cast", "dev_sp_c", "corridoio");
    dev("dev_sp_m", "TV sala prove", "Music Assistant", "Box 4K", "corridoio");
    E("media_player.sala_prove_ma", "idle", { friendly_name: "TV sala prove", supported_features: 152461 }, "music_assistant", "dev_sp_m", "corridoio");
    dev("dev_sp_j", "TV sala prove", "Jellyfin", "Jellyfin Android TV", "corridoio");
    E("media_player.sala_prove_jf", "idle", { friendly_name: "TV sala prove", supported_features: 0 }, "jellyfin", "dev_sp_j", "corridoio");
    E("remote.sala_prove_jf", "on", { friendly_name: "TV sala prove" }, "jellyfin", "dev_sp_j", "corridoio");
    dev("dev_chr", "Chrome", "Jellyfin", "Jellyfin Web"); dev("dev_iph", "iPhone demo", "Jellyfin", "Jellyfin Mobile (iOS)"); dev("dev_dd", "Dashboard display TV", "Music Assistant", "Dashboard display");
    E("media_player.jf_chrome", "idle", { friendly_name: "Chrome", supported_features: 0 }, "jellyfin", "dev_chr"); E("remote.jf_chrome", "on", { friendly_name: "Chrome" }, "jellyfin", "dev_chr");
    E("media_player.jf_iphone", "idle", { friendly_name: "iPhone demo", supported_features: 0 }, "jellyfin", "dev_iph"); E("remote.jf_iphone", "on", { friendly_name: "iPhone demo" }, "jellyfin", "dev_iph");
    E("media_player.dashboard_display", "idle", { friendly_name: "Dashboard display TV", supported_features: 152461 }, "music_assistant", "dev_dd");
    dev("dev_g1", "TV gemella", "Demo", "Chromecast", "cucina"); dev("dev_g2", "TV gemella", "Demo", "Chromecast", "lavanderia");
    E("media_player.gemella_a", "off", { friendly_name: "TV gemella", supported_features: CA }, "cast", "dev_g1", "cucina");
    E("media_player.gemella_b", "on", { friendly_name: "TV gemella", supported_features: AT, app_id: "com.dazn", app_name: "com.dazn" }, "androidtv_remote", "dev_g2", "lavanderia");
    E("remote.gemella_b", "on", { friendly_name: "TV gemella", current_activity: "com.dazn" }, "androidtv_remote", "dev_g2", "lavanderia");
    dev("dev_ct", "TV cantina", "Demo", "Chromecast");
    E("media_player.tv_cantina_cast", "idle", { friendly_name: "TV cantina", supported_features: CA, volume_level: .4 }, "cast", "dev_ct");
    dev("dev_p1", "TV portico", "Demo", "Box HD"); dev("dev_p2", "TV portico", "Demo", "Cast demo", "esterno");
    E("media_player.portico_atv", "off", { friendly_name: "TV portico", supported_features: AT }, "androidtv_remote", "dev_p1");
    E("remote.portico_atv", "off", { friendly_name: "TV portico" }, "androidtv_remote", "dev_p1");
    E("media_player.portico_cast", "off", { friendly_name: "TV portico", supported_features: CA }, "cast", "dev_p2", "esterno");
  }
  if (adb) { dev("dev_sp_a", "Box demo", "Demo", "Box 4K", null);
    E("media_player.box_demo", "idle", { friendly_name: "TV sala prove", supported_features: AT | 2048, app_id: HOME, source_list: [] }, "androidtv", "dev_sp_a", null, { hb: true }); }
  const INST = ["com.nowtv.it", "it.rainet.androidtv", "com.dazn", "com.netflix.ninja", "com.google.android.youtube.tv", "org.jellyfin.androidtv", "com.esempiotv.app", "it.pallademo.tv", "com.android.tv.settings", "com.android.vending"];
  const cambia = (w, id, s, a) => { const e = ent[id]; if (!e) return; if (s) e.s = s; e.a = { ...e.a, ...a }; w.mockStati?.({ c: { [id]: { "+": { s: e.s, a: e.a } } } }); };
  const aperta = (w, p) => { cambia(w, "remote.sala_prove", null, { current_activity: p }); cambia(w, "media_player.sala_prove", null, { app_id: p, app_name: p }); cambia(w, "media_player.box_demo", null, { app_id: p }); };
  /** risponde ai comandi di queste TV; undefined = non è roba mia */
  const svc = (m, w) => {
    const id = [].concat(m.target?.entity_id || [])[0], d = m.service_data || {}; if (!ent[id]) return undefined;
    if (m.domain === "remote" && m.service === "turn_on" && d.activity) { if (M === "apre") setTimeout(() => aperta(w, String(d.activity).replace(/^market:\/\/launch\?id=/, "")), 700); return {}; }
    if (id === "media_player.box_demo") {
      if (m.service === "select_source") { if (INST.includes(d.source)) setTimeout(() => aperta(w, d.source), 700); return {}; }
      if (m.service === "adb_command") { setTimeout(() => cambia(w, id, null, { adb_response: INST.map(p => p + "/.MainActivity").join("\n") }), 400); return {}; }
    }
    return undefined;
  };
  return { ent, reg, devices, svc };
}
