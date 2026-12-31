/* 'Nduja Dashboard — macchina del caffè finta per le prove (0.8.54): come la dà l'integrazione Philips HomeID a una macchina in rete locale.
   Solo per il Laboratorio: c'è soltanto con mockCaffe = "ready" | "standby" | "brewing" | "processing" | "action_required" | "error" | "unavailable".
   mockCaffeMuta: i comandi non hanno risposta. */
export function caffeFinto({ ls, st }) {
  const stato = ls.getItem("mockCaffe"); if (!stato) return { ent: {}, reg: {}, devices: [], svc: () => false };
  const ENT = {}, REG = {}, giu = stato === "unavailable", P = "macchina_caffe";
  const metti = (d, k, s, n) => { const id = `${d}.${P}_${k}`; ENT[id] = st(giu ? "unavailable" : s, { friendly_name: "Macchina caffè " + n }, 300); REG[id] = { pl: "philips_homeid", di: "dev_caffe", tk: k }; return id; };
  const S = metti("sensor", "espresso_mainstate", stato, "Stato"); const F = metti("sensor", "espresso_waste_bean", ls.getItem("mockCaffeFondi") || "3", "Fondi");
  metti("sensor", "espresso_water_level", ls.getItem("mockCaffeAcqua") || "70", "Acqua"); metti("sensor", "espresso_bean_level", stato === "standby" ? "0" : "100", "Chicchi");
  metti("sensor", "espresso_brewing_progress", stato === "brewing" ? "45" : "100", "Progresso"); metti("sensor", "espresso_descale_status", ls.getItem("mockCaffeCalcare") || "90", "Decalcificazione");
  metti("sensor", "espresso_filter_status", ls.getItem("mockCaffeFiltro") || "60", "Filtro"); metti("sensor", "espresso_filter_number", ls.getItem("mockCaffeNumero") || "1", "Numero filtro");
  metti("sensor", "espresso_water_hardness", "4", "Durezza"); metti("sensor", "espresso_last_error", "1", "Ultimo errore");
  metti("sensor", "espresso_auto_standby_time", "15", "Riposo"); metti("switch", "espresso_power", stato === "standby" ? "off" : "on", "Alimentazione");
  const E = metti("button", "espresso_brew_espresso", "unknown", "Espresso"), L = metti("button", "espresso_brew_coffee", "unknown", "Caffè");
  return { ent: ENT, reg: REG, devices: [{ id: "dev_caffe", name: "Macchina caffè", manufacturer: "Philips", model: "Prova" }],
    svc: (m, X, cambia) => { const id = [].concat(m.target?.entity_id || m.service_data?.entity_id || [])[0]; if (!REG[id]) return false;
      window.mockCaffeLog = [...(window.mockCaffeLog || []), m.service + " " + id];
      if (ls.getItem("mockCaffeMuta")) return true;
      const poi = L => setTimeout(() => cambia({ c: Object.fromEntries(L.map(([x, s]) => { X[x] = { ...X[x], s }; return [x, { "+": { s, lc: Date.now() / 1000 } }]; })) }), 600);
      if (id === E || id === L) poi([[S, "brewing"], [F, String(+X[F].s + 1)]]);
      else poi([[S, m.service === "turn_on" ? "ready" : "standby"], [id, m.service === "turn_on" ? "on" : "off"]]);
      return true; } };
}
