"""Prova dei programmi dell'irrigazione (0.8.4, #5) con il Home Assistant vero (il pacchetto Python), senza plancia.

Carica il servizio nduja_dashboard.irrigazione (irrigazione.py) e il sensore sensor.nduja_irrigazione (sensor.py), poi lo script
«'Nduja · irrigazione · programmi» e le automazioni scritte dalla plancia in tools/mock/irrigazione.mjs (/tmp/nduja-irr-cfg.json).
Le zone sono finte (valvole, switch, una zona Rain Bird e una Hydrawise con i loro servizi), come la pioggia, il terreno, il meteo e gli avvisi.
Per non aspettare i minuti veri le durate dello script diventano secondi (un «minuto» = 1 s): il resto è esattamente quello che scrive la plancia.
Prova: un programma su più zone (una alla volta, in ordine, con la pausa), la stagione al 50%, la pioggia di oggi oltre la soglia
(sospensione fino al giorno dopo), la previsione, la sospensione a mano, l'umidità usata e non usata (salta, si ferma prima), la pioggia
a metà irrigazione (chiude e ferma), la coda di due programmi, le condizioni dei giorni («ogni N giorni») e gli avvisi con i testi scelti.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/irrigazione_ha.py [cfg.json]
"""
import asyncio
import copy
import json
import logging
import shutil
import sys
import tempfile
from datetime import timedelta
from pathlib import Path

from homeassistant import loader
from homeassistant.core import HomeAssistant, SupportsResponse
from homeassistant.helpers.entity_platform import EntityPlatform
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
ARG = [a for a in sys.argv[1:] if not a.startswith("-")]
CFG = json.load(open(ARG[0] if ARG else "/tmp/nduja-irr-cfg.json"))
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


def veloce(x):
    """Le durate dello script in secondi invece che in minuti (solo per la prova)."""
    if isinstance(x, dict):
        if set(x) == {"minutes"} and x["minutes"] == "{{ minuti }}":
            return {"seconds": "{{ minuti }}"}
        return {k: veloce(v) for k, v in x.items()}
    if isinstance(x, list):
        return [veloce(v) for v in x]
    return x


ZONE = {"valve.orto_gocciolatore": "valve", "switch.zona_siepe": "switch", "switch.rain_bird_sprinkler_2": "switch", "switch.rain_bird_sprinkler_1": "switch", "valve.prato_dietro": "valve"}
APERTA = ("on", "open", "opening")


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard.const import DOMAIN
    from custom_components.nduja_dashboard.irrigazione import async_setup_irrigazione
    from custom_components.nduja_dashboard.sensor import IrrigazioneSensor

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto()}
    async_setup_irrigazione(hass, _casa_leggi, _casa_scrivi)

    class Voce:
        entry_id = "prova"

    piattaforma = EntityPlatform(hass=hass, logger=logging.getLogger("prova"), domain="sensor", platform_name=DOMAIN, platform=None, scan_interval=timedelta(seconds=30), entity_namespace=None)
    await piattaforma.async_add_entities([IrrigazioneSensor(Voce())])
    await hass.async_block_till_done()
    ok(hass.states.get("sensor.nduja_irrigazione").state == "pronta", "sensor.nduja_irrigazione c'è: «pronta»")
    await async_setup_component(hass, "homeassistant", {})

    # ---------- zone, sensori e servizi finti ----------
    storia = []   # (zona, aperta) in ordine
    avvisi = []
    meteo = {"ore": [], "giorni": []}

    def metti(e, s, a=None):
        hass.states.async_set(e, s, a or {})

    for z, d in ZONE.items():
        metti(z, "closed" if d == "valve" else "off", {"friendly_name": z})
    metti("binary_sensor.prato_dietro_watering", "off")
    metti("sensor.umidita_terreno_orto", "18", {"unit_of_measurement": "%"})
    metti("sensor.umidita_terreno_prato", "34", {"unit_of_measurement": "%"})
    metti("sensor.stazione_meteo_pioggia_giornaliera", "0", {"unit_of_measurement": "mm"})
    metti("binary_sensor.sensore_pioggia", "off")
    metti("weather.forecast_casa", "sunny")

    def apri(z, si):
        d = ZONE[z]
        metti(z, ("open" if si else "closed") if d == "valve" else ("on" if si else "off"))
        if z == "valve.prato_dietro":
            metti("binary_sensor.prato_dietro_watering", "on" if si else "off")
        storia.append((z, si))

    def servizio(dominio, nome, f):
        async def h(call):
            for z in [call.data.get("entity_id")] if isinstance(call.data.get("entity_id"), str) else call.data.get("entity_id") or []:
                f(z, call)
        hass.services.async_register(dominio, nome, h)

    servizio("valve", "open_valve", lambda z, c: apri(z, True))
    servizio("valve", "close_valve", lambda z, c: apri(z, False))
    servizio("switch", "turn_on", lambda z, c: apri(z, True))
    servizio("switch", "turn_off", lambda z, c: apri(z, False))
    servizio("rainbird", "start_irrigation", lambda z, c: apri(z, True))
    servizio("hydrawise", "start_watering", lambda z, c: apri("valve.prato_dietro", True))

    async def notifica(call):
        avvisi.append((call.service, call.data.get("message"), call.data.get("target")))

    hass.services.async_register("notify", "mobile_app_telefono_demo", notifica)
    hass.services.async_register("notify", "alexa_media", notifica)

    async def previsione(call):
        return {e: {"forecast": meteo["ore"] if call.data.get("type") == "hourly" else meteo["giorni"]} for e in call.data["entity_id"]}

    hass.services.async_register("weather", "get_forecasts", previsione, supports_response=SupportsResponse.ONLY)

    # ---------- script e automazioni scritti dalla plancia ----------
    S = veloce(copy.deepcopy(CFG["script"]))
    ok(await async_setup_component(hass, "script", {"script": {"nduja_irrigazione_programmi": S}}), "Home Assistant accetta lo script «%s»" % S["alias"])
    A = CFG["automazioni"]
    aut = [A[k] for k in A if k != "nduja_irrigazione"] + ([A["nduja_irrigazione"]] if "nduja_irrigazione" in A else [])
    ok(await async_setup_component(hass, "automation", {"automation": aut}), "Home Assistant accetta le %d automazioni" % len(aut))
    await hass.async_block_till_done()
    ent = {hass.states.get(e).attributes.get("id"): e for e in hass.states.async_entity_ids("automation")}
    ok(all(k in ent for k in A), "automazioni caricate: " + ", ".join(sorted(ent)))
    ok(hass.states.get("script.nduja_irrigazione_programmi") is not None, "script caricato")

    dati = lambda: hass.data[DOMAIN]["casa"].get("irrigazione", {}).get("dati", {})   # noqa: E731
    reg = lambda: list(reversed(dati().get("registro", [])))   # noqa: E731  (dal più vecchio)

    async def aspetta(cond, s=30):
        """aspetto senza async_block_till_done: aspetterebbe anche la fine degli script in corso"""
        for _ in range(int(s * 20)):
            if cond():
                return True
            await asyncio.sleep(0.05)
        return False

    def pulisci():
        storia.clear()
        avvisi.clear()
        hass.data[DOMAIN]["casa"]["irrigazione"] = {"rev": 0, "dati": {}}

    async def programma(nome, zone, pausa=1, manuale=False, aspetta_fine=True):
        # script.turn_on aspetta il primo cambio di stato dello script: con un programma già in corso (in coda) aspetterebbe la sua fine
        hass.async_create_task(hass.services.async_call("script", "turn_on", {"entity_id": "script.nduja_irrigazione_programmi", "variables": {"programma": nome, "zone": zone, "pausa": pausa, "manuale": manuale}}, blocking=True))
        await asyncio.sleep(.1)
        if aspetta_fine:
            return await aspetta(lambda: hass.states.get("script.nduja_irrigazione_programmi").state == "off" and any(r["a"] in ("fine", "saltato", "fermato") and r.get("p") == nome for r in reg()), 60)

    def una_alla_volta():
        aperte, mx = set(), 0
        for z, si in storia:
            (aperte.add if si else aperte.discard)(z)
            mx = max(mx, len(aperte))
        return mx <= 1

    MATTINA = [{"id": "valve.orto_gocciolatore", "min": 2}, {"id": "switch.zona_siepe", "min": 2}, {"id": "switch.rain_bird_sprinkler_2", "min": 1}, {"id": "valve.prato_dietro", "min": 1}]

    # 1) programma su più zone, tempo asciutto
    pulisci()
    t0 = dt_util.utcnow()
    finito = await programma("Mattina", MATTINA)
    R = reg()
    ok(finito, "Mattina: finita (%.1f s)" % (dt_util.utcnow() - t0).total_seconds())
    ok([z for z, si in storia if si] == [z["id"] for z in MATTINA], "zone aperte in ordine: " + " → ".join(z.split(".")[1] for z, si in storia if si))
    ok(una_alla_volta(), "una zona alla volta")
    ok(all(hass.states.get(z).state not in APERTA for z in ZONE), "alla fine tutte le zone sono chiuse")
    ok([r["a"] for r in R] == ["parte"] + ["zona", "zona_fine"] * 4 + ["fine"], "registro: parte, zona e zona_fine per ogni zona, fine")
    ok([r.get("min") for r in R if r["a"] == "zona"] == [2.0, 2.0, 1.0, 1.0], "minuti di ogni zona (stagione 100%)")
    ok("corso" not in dati() and hass.states.get("sensor.nduja_irrigazione").state == "pronta", "alla fine niente in corso, sensore «pronta»")
    ok(avvisi and avvisi[0][1] == "Parte Mattina!", "avviso con il testo scelto: «%s»" % (avvisi[0][1] if avvisi else ""))
    ok(any(a[0] == "alexa_media" and a[2] == ["media_player.echo_cucina"] for a in avvisi), "annuncio su Alexa all'Echo scelto")
    ok(any(a[1] == "💧 Orto a goccia: 2 minuti" for a in avvisi) and any(a[1] == "■ Orto a goccia chiusa" for a in avvisi), "avvisi delle zone con il nome della zona")
    ok(any(a[1] == "✅ Irrigazione «Mattina» finita" for a in avvisi), "avviso di fine")

    # 2) umidità: la zona dell'orto la usa (soglia 60%), quella della siepe no
    pulisci()
    metti("sensor.umidita_terreno_orto", "72", {"unit_of_measurement": "%"})
    metti("sensor.umidita_terreno_prato", "90", {"unit_of_measurement": "%"})
    await programma("Umido", MATTINA[:2])
    R = reg()
    sal = [r for r in R if r["a"] == "zona_saltata"]
    ok(len(sal) == 1 and sal[0]["z"] == "valve.orto_gocciolatore" and sal[0].get("m") == "Orto a goccia: terreno al 72%", "umidità usata: l'orto (72%% ≥ 60%%) salta, con il motivo «%s»" % (sal[0].get("m") if sal else ""))
    ok([z for z, si in storia if si] == ["switch.zona_siepe"], "umidità non usata: la siepe irriga anche con il terreno al 90%")
    ok(any(a[1] == "⏭️ Irrigazione «Umido» saltata: Orto a goccia: terreno al 72%" for a in avvisi), "avviso della zona saltata")
    # si ferma prima se arriva alla soglia
    pulisci()
    metti("sensor.umidita_terreno_orto", "40", {"unit_of_measurement": "%"})
    await programma("Bagna", [{"id": "valve.orto_gocciolatore", "min": 20}], aspetta_fine=False)
    await aspetta(lambda: hass.states.get("valve.orto_gocciolatore").state == "open", 5)
    await asyncio.sleep(1.5)
    metti("sensor.umidita_terreno_orto", "63", {"unit_of_measurement": "%"})
    fin = await aspetta(lambda: any(r["a"] == "fine" for r in reg()), 10)
    zf = [r for r in reg() if r["a"] == "zona_fine"]
    ok(fin and zf and zf[0].get("m") == "terreno al 63%" and zf[0].get("min") is not None and zf[0]["min"] < 0.2, "durante l'irrigazione il terreno arriva al 63%%: si ferma prima (%s min, «%s»)" % (zf[0].get("min") if zf else "?", zf[0].get("m") if zf else ""))
    ok(hass.states.get("valve.orto_gocciolatore").state == "closed", "…e la valvola si chiude")
    metti("sensor.umidita_terreno_orto", "18", {"unit_of_measurement": "%"})
    metti("sensor.umidita_terreno_prato", "34", {"unit_of_measurement": "%"})

    # 4) pioggia di oggi oltre la soglia: sospende fino a domani sera e salta
    pulisci()
    metti("sensor.stazione_meteo_pioggia_giornaliera", "6.2", {"unit_of_measurement": "mm"})
    await hass.async_block_till_done()
    await aspetta(lambda: "pausa" in dati(), 5)
    p = dati().get("pausa", {})
    domani = (dt_util.now() + timedelta(days=1)).date()
    fino = dt_util.as_local(dt_util.parse_datetime(p["fino"])) if p.get("fino") else None
    ok(fino is not None and fino.date() == domani and fino.hour == 23, "pioggia di oggi 6,2 mm > 5: l'automazione della pioggia sospende fino a domani sera (%s)" % (fino.isoformat() if fino else "—"))
    ok(p.get("motivo") == "6,2 mm di pioggia oggi", "…con il motivo «%s»" % p.get("motivo"))
    ok(hass.states.get("sensor.nduja_irrigazione").state == "sospesa" and hass.states.get("sensor.nduja_irrigazione").attributes.get("sospesa_fino"), "sensore «sospesa», con sospesa_fino")
    ok(any(a[1] == "🌧️ 6,2 mm di pioggia oggi: programmi sospesi anche domani" for a in avvisi), "avviso: «%s»" % next((a[1] for a in avvisi if a[1].startswith("🌧️")), ""))
    storia.clear()
    await programma("Mattina", MATTINA)
    R = reg()
    s = [r for r in R if r["a"] == "saltato"]
    ok(s and s[-1].get("m", "").startswith("sospesa fino a ") and "6,2 mm di pioggia oggi" in s[-1].get("m", ""), "Mattina sospesa: saltata con «%s»" % (s[-1].get("m") if s else ""))
    ok(not storia, "nessuna zona aperta")
    # «Avvia ora» (manuale) parte lo stesso
    storia.clear()
    await programma("A mano", MATTINA[:1], manuale=True)
    ok([z for z, si in storia if si] == ["valve.orto_gocciolatore"], "«Avvia ora» parte anche con i programmi sospesi")
    # riprendi
    await hass.services.async_call(DOMAIN, "irrigazione", {"azione": "riprendi"}, blocking=True)
    await hass.async_block_till_done()
    ok("pausa" not in dati() and hass.states.get("sensor.nduja_irrigazione").state == "pronta", "«riprendi»: niente più sospensione")
    # senza la sospensione ma con la pioggia di oggi ancora sopra la soglia: lo script stesso sospende e salta
    pulisci()
    await programma("Mattina", MATTINA)
    s = [r for r in reg() if r["a"] == "saltato"]
    ok(s and s[-1].get("m") == "6,2 mm di pioggia oggi" and "pausa" in dati() and not storia, "pioggia di oggi letta anche dallo script: «Saltata: %s» e sospende" % (s[-1].get("m") if s else ""))
    await hass.services.async_call(DOMAIN, "irrigazione", {"azione": "riprendi"}, blocking=True)
    metti("sensor.stazione_meteo_pioggia_giornaliera", "0.4", {"unit_of_measurement": "mm"})

    # 5) previsione: più di 5 mm nelle prossime 24 ore → salta
    pulisci()
    ora = dt_util.now().replace(minute=0, second=0, microsecond=0)
    meteo["ore"] = [{"datetime": (ora + timedelta(hours=i)).isoformat(), "condition": "rainy" if 3 < i < 8 else "cloudy", "precipitation": 1.6 if 3 < i < 8 else 0} for i in range(30)]
    await programma("Mattina", MATTINA)
    s = [r for r in reg() if r["a"] == "saltato"]
    ok(s and s[-1].get("m") == "previsti 6,4 mm nelle prossime 24 ore" and not storia, "previsione oraria 6,4 mm: «Saltata: %s»" % (s[-1].get("m") if s else ""))
    pulisci()
    meteo["ore"] = []
    dom = (dt_util.now() + timedelta(hours=12)).date()
    meteo["giorni"] = [{"datetime": dt_util.start_of_local_day(dom).isoformat(), "condition": "rainy", "precipitation": 9.0}]
    await programma("Mattina", MATTINA)
    s = [r for r in reg() if r["a"] == "saltato"]
    ok(s and s[-1].get("m") == "previsti 9,0 mm nelle prossime 24 ore", "senza la previsione oraria usa quella del giorno: «%s»" % (s[-1].get("m") if s else ""))
    meteo["giorni"] = [{"datetime": dt_util.start_of_local_day(dom).isoformat(), "condition": "cloudy", "precipitation": 2.0}]
    pulisci()
    await programma("Mattina", MATTINA[:1])
    ok([r["a"] for r in reg()][:1] == ["parte"], "con 2 mm previsti (sotto i 5) parte")

    # 6) pioggia a metà irrigazione: chiude e ferma tutto (anche il programma in coda)
    pulisci()
    await programma("Lungo", [{"id": "switch.zona_siepe", "min": 30}, {"id": "valve.orto_gocciolatore", "min": 30}], aspetta_fine=False)
    await programma("In coda", [{"id": "valve.orto_gocciolatore", "min": 5}], aspetta_fine=False)
    await aspetta(lambda: hass.states.get("switch.zona_siepe").state == "on", 5)
    await asyncio.sleep(1)
    ok(hass.states.get("sensor.nduja_irrigazione").state == "irriga" and hass.states.get("sensor.nduja_irrigazione").attributes.get("zona") == "switch.zona_siepe", "durante l'irrigazione il sensore dice «irriga» e la zona")
    metti("binary_sensor.sensore_pioggia", "on")
    await aspetta(lambda: hass.states.get("script.nduja_irrigazione_programmi").state == "off", 10)
    await asyncio.sleep(1)
    ok(hass.states.get("switch.zona_siepe").state == "off" and all(hass.states.get(z).state not in APERTA for z in ZONE), "inizia a piovere: la zona aperta si chiude")
    ok(hass.states.get("script.nduja_irrigazione_programmi").state == "off" and "valve.orto_gocciolatore" not in [z for z, si in storia if si], "…e i programmi si fermano, anche quello in coda")
    f = [r for r in reg() if r["a"] == "fermato"]
    ok(f and f[-1].get("m") == "inizia a piovere" and "corso" not in dati(), "registro: fermato perché «inizia a piovere»")
    ok(any(a[1] == "🌧️ Inizia a piovere: ho chiuso l'irrigazione" for a in avvisi), "avviso della pioggia")
    metti("binary_sensor.sensore_pioggia", "off")
    # pioggia senza niente aperto: non fa niente
    pulisci()
    metti("binary_sensor.sensore_pioggia", "on")
    await asyncio.sleep(.5)
    await hass.async_block_till_done()
    ok(not reg() and not avvisi, "pioggia con tutto chiuso: nessun avviso")
    metti("binary_sensor.sensore_pioggia", "off")

    # 7) coda: il secondo programma aspetta che finisca il primo
    pulisci()
    await programma("Primo", [{"id": "switch.zona_siepe", "min": 2}], pausa=0, aspetta_fine=False)
    await programma("Secondo", [{"id": "valve.orto_gocciolatore", "min": 1}], pausa=0, aspetta_fine=False)
    await aspetta(lambda: sum(1 for r in reg() if r["a"] == "fine") == 2, 15)
    ok([(r["a"], r.get("p")) for r in reg() if r["a"] in ("parte", "fine")] == [("parte", "Primo"), ("fine", "Primo"), ("parte", "Secondo"), ("fine", "Secondo")], "due programmi insieme: il secondo parte quando finisce il primo")
    ok(una_alla_volta(), "…sempre una zona alla volta")

    # 8) zona che non si apre
    pulisci()
    hass.services.async_remove("switch", "turn_on")
    hass.services.async_register("switch", "turn_on", lambda call: None)
    if "-lungo" in sys.argv:   # aspetta 45 s, come lo script vero
        await programma("Rotta", [{"id": "switch.zona_siepe", "min": 1}])
        e = [r for r in reg() if r["a"] == "errore"]
        ok(e and e[0].get("m") == "non si è aperta", "zona che non si apre: «non si è aperta» nel registro e si va avanti")
    servizio("switch", "turn_on", lambda z, c: apri(z, True))

    # 9) automazioni dei programmi: orari, giorni, «ogni N giorni»
    async def parte(aid):
        pulisci()
        await hass.services.async_call("automation", "trigger", {"entity_id": ent[aid], "skip_condition": False}, blocking=True)
        await hass.async_block_till_done()
        await asyncio.sleep(.3)
        return any(r["a"] == "parte" for r in reg())

    if "nduja_irr_pa" in ent:
        ok(await parte("nduja_irr_pa"), "automazione «Mattina» (tutti i giorni): fa partire lo script")
        await hass.services.async_call("script", "turn_off", {"entity_id": "script.nduja_irrigazione_programmi"}, blocking=True)
    if "nduja_irr_pb" in ent:
        ok(await parte("nduja_irr_pb"), "«Sera» ogni 2 giorni a partire da oggi: oggi parte")
        await hass.services.async_call("script", "turn_off", {"entity_id": "script.nduja_irrigazione_programmi"}, blocking=True)
    if "nduja_irr_pc" in ent:
        oggi_ok = dt_util.now().isoweekday() in (1, 3, 5)
        ok(await parte("nduja_irr_pc") == oggi_ok, "«Alba» lun mer ven: oggi (%s) %s" % (dt_util.now().strftime("%a"), "parte" if oggi_ok else "non parte"))
        await hass.services.async_call("script", "turn_off", {"entity_id": "script.nduja_irrigazione_programmi"}, blocking=True)
    for z in ZONE:
        apri(z, False)

    # 10) sicurezza: all'avvio di Home Assistant chiude le zone dei programmi
    if "nduja_irrigazione" in ent:
        pulisci()
        apri("switch.zona_siepe", True)
        apri("valve.orto_gocciolatore", True)
        S_sic = A["nduja_irrigazione"]
        ok(any("valve.orto_gocciolatore" in json.dumps(x) for x in S_sic["actions"]), "automazione di sicurezza con le zone dei programmi")

    await hass.async_stop()
    shutil.rmtree(cfg, ignore_errors=True)

    # 3) stagione al 50%: un Home Assistant nuovo con lo script a pct 50
    await stagione()
    print("\nfallite:", falliti)


async def stagione():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard.const import DOMAIN
    from custom_components.nduja_dashboard.irrigazione import async_setup_irrigazione

    class StoreFinto:
        async def async_save(self, dati):
            pass

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto()}
    async_setup_irrigazione(hass, _casa_leggi, _casa_scrivi)
    await async_setup_component(hass, "homeassistant", {})
    for z, d in ZONE.items():
        hass.states.async_set(z, "closed" if d == "valve" else "off")
    hass.states.async_set("sensor.umidita_terreno_orto", "18")

    async def on(call):
        z = call.data.get("entity_id")
        for x in [z] if isinstance(z, str) else z:
            hass.states.async_set(x, "open" if x.startswith("valve.") else "on")

    async def off(call):
        z = call.data.get("entity_id")
        for x in [z] if isinstance(z, str) else z:
            hass.states.async_set(x, "closed" if x.startswith("valve.") else "off")

    for d, a, c in (("valve", "open_valve", "close_valve"), ("switch", "turn_on", "turn_off")):
        hass.services.async_register(d, a, on)
        hass.services.async_register(d, c, off)
    hass.services.async_register("rainbird", "start_irrigation", on)
    hass.services.async_register("notify", "mobile_app_telefono_demo", lambda c: None)
    hass.services.async_register("notify", "alexa_media", lambda c: None)
    hass.services.async_register("weather", "get_forecasts", lambda c: {e: {"forecast": []} for e in c.data["entity_id"]}, supports_response=SupportsResponse.ONLY)
    S = veloce(copy.deepcopy(CFG["script"]))
    S["sequence"][0]["variables"]["pct"] = 50
    await async_setup_component(hass, "script", {"script": {"nduja_irrigazione_programmi": S}})
    hass.async_create_task(hass.services.async_call("script", "turn_on", {"entity_id": "script.nduja_irrigazione_programmi", "variables": {"programma": "Estate?", "zone": [{"id": "valve.orto_gocciolatore", "min": 4}, {"id": "switch.zona_siepe", "min": 1}], "pausa": 0}}, blocking=True))
    for _ in range(200):
        await hass.async_block_till_done()
        R = hass.data[DOMAIN]["casa"].get("irrigazione", {}).get("dati", {}).get("registro", [])
        if any(r["a"] == "fine" for r in R):
            break
        await asyncio.sleep(.05)
    m = [r.get("min") for r in reversed(R) if r["a"] == "zona"]
    ok(m == [2.0, 1.0], "stagione al 50%%: 4 → 2 minuti, 1 resta 1 (mai meno di uno): %s" % m)
    await hass.async_stop()
    shutil.rmtree(cfg, ignore_errors=True)


asyncio.run(main())
sys.exit(1 if falliti else 0)
