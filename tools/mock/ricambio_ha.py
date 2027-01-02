"""Prova del 🪟 ricambio d'aria guidato (ricambio.py, 0.8.55) con il Home Assistant vero (il pacchetto Python), senza plancia.
Dati tutti inventati: camera e bagno con finestra, corridoio senza finestra, ripostiglio senza sensori; il tempo lo muove la prova.

Casi: spento · fuori più umido · pioggia · nessuno in casa · fuori orario · sensore fermo · massimo al giorno · proposta, apertura, chiusura e
ricontrolli · raffreddamento · tempo stimato senza valori nuovi · tempo massimo · corridoio (coppia da sola e scelta, un avviso solo, porte
interne) · clima acceso · riavvio a metà · aperta senza proposta · persone e canali (app, app di Home Assistant, Telegram).
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/ricambio_ha.py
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
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    await hass.config.async_set_time_zone("Europe/Rome")
    hass.config.language = "it"
    await hass.async_start()
    loader.async_setup(hass)
    await er.async_load(hass)
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import EVENT_LAYOUT, _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard import ricambio as RA
    from custom_components.nduja_dashboard.const import DOMAIN

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto(), "store": StoreFinto(), "layout": {}}
    L = hass.data[DOMAIN]["layout"]

    # ---------- conti ----------
    ok(abs(RA.assoluta(20, 50) - 8.6) < 0.1 and abs(RA.assoluta(0, 100) - 4.8) < 0.1, "umidità assoluta: 20 °C 50% = 8,6 g/m³; 0 °C 100% = 4,8")
    ok(RA.assoluta(5, 95) < RA.assoluta(20, 60), "fuori 5 °C al 95% è più asciutto di dentro 20 °C al 60%")
    ok(RA.stima(.6, 20, 0, False, 30) < RA.stima(.6, 20, 15, False, 30), "con più freddo fuori bastano meno minuti")
    ok(RA.stima(.6, 20, 15, True, 30) < RA.stima(.6, 20, 15, False, 30), "con la corrente (passante) bastano meno minuti")
    ok(RA.stima(.99, 20, 20, False, 20) == 20 and RA.stima(0, 20, -20, True, 20) == 5, "minuti sempre tra 5 e il massimo scelto")

    # ---------- servizi finti ----------
    app, notif, tele = [], [], []

    async def notifica_app(call):
        app.append(dict(call.data))
        return {"inviate": len(call.data["telefoni"]), "esiti": {t: "ok" for t in call.data["telefoni"]}}

    async def notifica(call):
        (tele if call.service in ("telegram_famiglia", "send_message") else notif).append((call.service, dict(call.data)))
    hass.services.async_register(DOMAIN, "notifica_app", notifica_app, supports_response=SupportsResponse.OPTIONAL)
    for s in ("mobile_app_pixel_demo", "telegram_famiglia", "send_message", "alexa_media_cucina"):
        hass.services.async_register("notify", s, notifica)

    # ---------- casa e tempo finti ----------
    base = dt_util.start_of_local_day(dt_util.now() - timedelta(days=3)) + timedelta(hours=10)
    T = {"ora": base.timestamp()}
    PC, UM = {"unit_of_measurement": "°C", "device_class": "temperature"}, {"unit_of_measurement": "%", "device_class": "humidity"}

    def metti(e, s, a=None):
        st = hass.states.get(e)
        hass.states.async_set(e, str(s), a if a is not None else dict(st.attributes) if st else {}, timestamp=T["ora"])

    def stanza(n, t, h, co2=None):
        metti(f"sensor.{n}_t", t, PC)
        metti(f"sensor.{n}_h", h, UM)
        if co2 is not None:
            metti(f"sensor.{n}_co2", co2, {"unit_of_measurement": "ppm"})

    def casa(camera=(20, 50), bagno=(21, 48), corridoio=(20, 48), fuori=(8, 75), meteo="sunny"):
        stanza("camera", *camera)
        stanza("bagno", *bagno)
        stanza("corridoio", *corridoio)
        metti("sensor.fuori_t", fuori[0], PC)
        metti("sensor.fuori_h", fuori[1], UM)
        metti("weather.casa", meteo, {"temperature": fuori[0], "humidity": fuori[1], "temperature_unit": "°C"})
        for w in ("camera", "bagno"):
            metti(f"binary_sensor.finestra_{w}", "off", {"friendly_name": f"Finestra {w}", "device_class": "window"})
        metti("climate.camera", "off", {"friendly_name": "Clima camera"})
        metti("person.anna", "home", {"friendly_name": "Anna", "user_id": "u2"})
        metti("person.marco", "not_home", {"friendly_name": "Marco", "user_id": "u3", "device_trackers": ["device_tracker.pixel_demo"]})

    def st(n, p="terra", fin=True, **x):
        return {"n": n.capitalize(), "p": p, "fin": [f"binary_sensor.finestra_{n}"] if fin else [], "t": [f"sensor.{n}_t", None], "h": [f"sensor.{n}_h", None], **x}
    SCELTE = {"on": True, "persone": ["person.anna"], "canale": "app", "pausa": 1, "mappa": {
        "stanze": {"camera": st("camera", co2="sensor.camera_co2", cl=["climate.camera"]), "bagno": st("bagno"), "corridoio": st("corridoio", fin=False),
                   "ripostiglio": {"n": "Ripostiglio", "p": "primo", "fin": []}},
        "fuori": {"t": ["sensor.fuori_t", None], "h": ["sensor.fuori_h", None], "meteo": "weather.casa", "pioggia": []}}}
    hass.data[DOMAIN]["app"] = {"telefoni": {"aaaaaaaaaaaa": {"token": "0" * 64, "nome": "iPhone di Anna", "utente": "u2"},
                                            "bbbbbbbbbbbb": {"token": "1" * 64, "nome": "iPad di Anna", "utente": "u2"}}}

    async def nuovo(scelte=None, dati=None, **k):
        """riparte da zero (o dai dati salvati, come dopo un riavvio)"""
        v = hass.data[DOMAIN].pop("ricambio", None)
        if v:
            v.ferma()
        app.clear(), notif.clear(), tele.clear()
        hass.data[DOMAIN]["casa"].pop("ricambio", None)
        if dati is not None:
            hass.data[DOMAIN]["casa"]["ricambio"] = {"rev": 1, "dati": json.loads(json.dumps(dati))}
        L["ricambio"] = copy.deepcopy(SCELTE) | (scelte or {})
        if dati is None:
            T["ora"] = base.timestamp()
            casa(**k)
        r = RA.Ricambio(hass, _casa_leggi, _casa_scrivi)
        hass.data[DOMAIN]["ricambio"] = r
        r.ora = lambda: T["ora"]
        r.avvia()
        r.tic()          # il giro di ogni minuto lo fa la prova
        r.tic = None
        await hass.async_block_till_done()
        return r

    async def passa(r, minuti, valori=None):
        """passano i minuti uno a uno; valori(i) cambia i sensori"""
        for i in range(1, minuti + 1):
            T["ora"] += 60
            if valori:
                valori(i)
            await hass.async_block_till_done()
            await r.giro()
            await hass.async_block_till_done()

    def titoli():
        return [x["titolo"] for x in app]

    async def finestra(w, s):
        metti(f"binary_sensor.finestra_{w}", s)
        await hass.async_block_till_done()

    # ---------- spento ----------
    r = await nuovo({"on": False}, camera=(20, 75))
    await passa(r, 10, lambda i: stanza("camera", 20, 75))
    ok(not app and "ricambio" not in hass.data[DOMAIN]["casa"] and r.stato(False)["on"] is False, "spento: nessuna proposta, nessun dato scritto")

    # ---------- niente proposte ----------
    async def perche(msg, atteso, scelte=None, stanza_="camera", prima=None, **k):
        r = await nuovo(scelte, **k)
        if prima:
            prima()
        await passa(r, 8, None if k.get("fermo") else lambda i: stanza("camera", *k.get("camera", (20, 75))))
        S = r.stato(False)
        x = next(y for y in S["stanze"] if y["a"] == stanza_)
        ok(not app and not r.d.get("proposta") and atteso in (S["perche"], x["perche"]), f"{msg}: niente proposta ({S['perche']!r}/{x['perche']!r})")
    await perche("aria buona", "bene", camera=(20, 48))
    await perche("fuori più umido (18 °C 95%, in percentuale e in grammi)", "fuori", camera=(20, 70), fuori=(19, 95))
    await perche("piove", "piove", camera=(20, 75), meteo="rainy")
    await perche("nessuno in casa", "casa", camera=(20, 75), prima=lambda: metti("person.anna", "not_home"))
    await perche("fuori orario", "orario", {"da": "15:00", "a": "20:00"}, camera=(20, 75))
    r = await nuovo({"no": ["camera"]}, camera=(20, 80))
    await passa(r, 8, lambda i: stanza("camera", 20, 80))
    ok(not app and all(x["a"] != "camera" for x in r.stato(False)["stanze"]), "stanza esclusa in ⚙️: non si guarda")
    await perche("finestra non raggiungibile", "finestra", camera=(20, 75), prima=lambda: metti("binary_sensor.finestra_camera", "unavailable"))
    await perche("il clima sta già raffrescando", "clima", camera=(20, 75), prima=lambda: metti("climate.camera", "cool"))
    r = await nuovo(camera=(20, 75))
    T["ora"] += 3 * 3600
    await passa(r, 8)
    x = next(y for y in r.stato(False)["stanze"] if y["a"] == "camera")
    ok(not app and x["perche"] == "fermo", "sensore fermo da 3 ore: niente proposta")
    await passa(r, 8, lambda i: stanza("camera", 20, 75))
    ok(len(app) == 1, "il sensore torna a parlare: la proposta arriva")

    # fuori 5 °C al 95%: in percentuale è più umido di dentro, in grammi è molto più asciutto
    r = await nuovo(camera=(20, 70), fuori=(5, 95))
    await passa(r, 8, lambda i: stanza("camera", 20, 70))
    ok(len(app) == 1 and "fuori l'aria è più asciutta" in app[0]["testo"], "fuori 5 °C al 95%: conta l'umidità assoluta, la proposta c'è")
    # solo il meteo, senza sensori di fuori
    m = copy.deepcopy(SCELTE["mappa"])
    m["fuori"] = {"meteo": "weather.casa"}
    r = await nuovo({"mappa": m}, camera=(20, 72))
    await passa(r, 8, lambda i: stanza("camera", 20, 72))
    ok(len(app) == 1 and r.fuori(RA.scelte(hass))["fonte"] == "meteo", "senza sensori di fuori vale il meteo")

    # ---------- proposta, apertura, chiusura, ricontrolli ----------
    r = await nuovo(camera=(20, 72), bagno=(21, 68))
    await passa(r, 3, lambda i: (stanza("camera", 20, 72), stanza("bagno", 21, 68)))
    ok(not app, "nei primi minuti aspetta (un picco non è una proposta)")
    await passa(r, 5, lambda i: (stanza("camera", 20, 72), stanza("bagno", 21, 68)))
    ok(titoli() == ["🪟 Cambia l'aria: Camera"] and "«Finestra camera»" in app[0]["testo"] and "72%" in app[0]["testo"], "propone la stanza messa peggio: " + (app[0]["testo"] if app else "-"))
    ok(app[0]["telefoni"] == ["aaaaaaaaaaaa", "bbbbbbbbbbbb"] and app[0]["pagina"] == "aria" and app[0]["tipo"] == "ricambio", "sull'app, ai telefoni di Anna, apre la pagina Aria")
    stimati = r.d["proposta"]["min"]
    await passa(r, 5)
    ok(len(app) == 1 and r.d["n"] == 1, "una proposta alla volta, contata una volta")
    await finestra("camera", "on")
    s = r.d["corso"][0]
    ok(s["prop"] and s["min"] == stimati and s["prima"]["camera"]["h"] == 72 and not r.d["proposta"], f"aprendo parte il conto: {stimati} minuti, valori di partenza salvati")
    await passa(r, 4, lambda i: stanza("camera", 19.5, 72 - i * 6))
    ok(len(app) == 1, "prima di 5 minuti non decide, anche se l'umidità è già scesa")
    await passa(r, 2, lambda i: stanza("camera", 19.5, 47))
    ok(len(app) == 2 and titoli()[1] == "🪟 Chiudi la finestra: Camera" and "Umidità da 72 a 47%" in app[1]["testo"], "aria cambiata → chiudi: " + app[-1]["testo"])
    await passa(r, 8)
    ok(len(app) == 2, "il promemoria non arriva prima dei 10 minuti")
    await passa(r, 20)
    ok(len(app) == 3 and "ancora aperta" in titoli()[2], "resta aperta: un promemoria solo — " + app[-1]["testo"])
    await finestra("camera", "off")
    ok(not r.d["corso"] and r.d["esiti"]["camera"]["fine"], "chiusa: il ricambio è finito")
    await passa(r, 16, lambda i: stanza("camera", 19.8, 53))
    e = r.d["esiti"]["camera"]
    ok(e["c15"] and e["c15"]["nuovo"] and not e["c30"], "ricontrollo a 15 minuti")
    await passa(r, 15, lambda i: stanza("camera", 20, 55))
    ok(e is not r.d["esiti"]["camera"] or e["c30"], "ricontrollo a 30 minuti")
    ok(r.d["esiti"]["camera"]["giudizio"] == "meglio" and len([t for t in titoli() if "Camera" in t]) == 3, "risultato «meglio»: si vede nella pagina, niente altri avvisi")

    # ---------- massimo al giorno e pausa ----------
    r = await nuovo({"giorno": 1}, camera=(20, 75), bagno=(21, 72))
    await passa(r, 8, lambda i: (stanza("camera", 20, 75), stanza("bagno", 21, 72)))
    await passa(r, 70, lambda i: (stanza("camera", 20, 75), stanza("bagno", 21, 72)))
    ok(len(app) == 1 and r.stato(False)["perche"] == "massimo" and not r.d["proposta"], "massimo al giorno raggiunto; la proposta non seguita scade dopo un'ora")
    T["ora"] += 24 * 3600
    await passa(r, 8, lambda i: (stanza("camera", 20, 75), stanza("bagno", 21, 72)))
    ok(len(app) == 2, "il giorno dopo si riparte da zero")

    # ---------- raffreddamento, stima, massimo, pioggia ----------
    r = await nuovo({"calo": 2}, camera=(20, 75), fuori=(0, 70))
    await finestra("camera", "on")
    await passa(r, 5, lambda i: stanza("camera", 20 - i * .5, 74))
    ok(len(app) == 1 and "raffreddando" in app[0]["testo"], "la stanza perde 2 °C → chiudi: " + (app[0]["testo"] if app else "-"))
    r = await nuovo(camera=(20, 75))
    await finestra("camera", "on")
    n = r.d["corso"][0]["min"]
    await passa(r, n - 1)
    a = len(app)
    await passa(r, 1)
    ok(a == 0 and len(app) == 1 and "tempo stimato" in app[0]["testo"], f"sensore a batteria muto: avvisa al tempo stimato ({n} minuti)")
    r = await nuovo({"max": 12}, camera=(20, 75))
    await finestra("camera", "on")
    await passa(r, 11, lambda i: stanza("camera", 19.5, 74))
    a = len(app)
    await passa(r, 1, lambda i: stanza("camera", 19.5, 74))
    ok(a == 0 and len(app) == 1 and "tempo massimo" in app[0]["testo"], "l'aria non cambia: avvisa al tempo massimo")
    r = await nuovo(camera=(20, 75))
    await finestra("camera", "on")
    await passa(r, 2)
    metti("weather.casa", "rainy")
    await passa(r, 1)
    ok(len(app) == 1 and "piovere" in app[0]["testo"], "comincia a piovere → chiudi")
    r = await nuovo(camera=(20, 50), meteo="rainy")
    await finestra("camera", "on")
    await passa(r, 3)
    ok(not app, "aperta quando pioveva già: nessun avviso per la pioggia")

    # ---------- solo CO₂, e CO₂ facoltativa ----------
    r = await nuovo(camera=(20, 50, 1700), fuori=(19, 90))
    await passa(r, 8, lambda i: stanza("camera", 20, 50, 1700))
    ok(len(app) == 1 and "CO₂ 1700 ppm" in app[0]["testo"] and "asciutta" not in app[0]["testo"], "CO₂ alta: propone anche se fuori è umido — " + (app[0]["testo"] if app else "-"))
    await finestra("camera", "on")
    await passa(r, 6, lambda i: stanza("camera", 20, 48, 1700 - 170 * i))
    ok(len(app) == 2 and "CO₂ da 1700 a 850 ppm" in app[1]["testo"], "CO₂ scesa → chiudi: " + app[-1]["testo"])

    # ---------- corridoio senza finestra ----------
    r = await nuovo(camera=(20, 60), bagno=(21, 62), corridoio=(19, 78))
    V = {x["a"]: x for x in r.stato(False)["stanze"]}
    ok(V["corridoio"]["tipo"] == "passante" and set(V["corridoio"]["fin"]) == {"binary_sensor.finestra_camera", "binary_sensor.finestra_bagno"}, "corridoio: la coppia è quella delle due stanze più umide del piano")
    ok(V["ripostiglio"]["perche"] == "coppia", "altro piano senza finestre: nessuna coppia, lo dice")
    await passa(r, 8, lambda i: stanza("corridoio", 19, 78))
    ok(len(app) == 1 and "non ha finestre" in app[0]["testo"] and "porte interne aperte" in app[0]["testo"], "proposta passante: " + (app[0]["testo"] if app else "-"))
    await finestra("bagno", "on")
    await passa(r, 2)
    ok(len(r.d["corso"]) == 1 and not r.d["corso"][0]["doppia"], "una finestra sola: aspetta la seconda")
    await finestra("camera", "on")
    s = r.d["corso"][0]
    ok(len(r.d["corso"]) == 1 and s["doppia"] and abs(s["inizio"] - T["ora"]) < 2 and s["min"] <= 10, f"aperta anche la seconda: il conto riparte da qui ({s['min']} minuti)")
    await passa(r, 6, lambda i: stanza("corridoio", 18.5, 78 - 5 * i))
    ok(len(app) == 2 and titoli()[1] == "🪟 Chiudi le finestre: Corridoio" and "«Finestra bagno» e «Finestra camera»" in app[1]["testo"], "un avviso solo per tutte e due: " + app[-1]["testo"])
    await finestra("bagno", "off")
    ok(len(r.d["corso"]) == 1, "chiusa solo una: il ricambio è ancora in corso")
    await finestra("camera", "off")
    await passa(r, 31, lambda i: stanza("corridoio", 19, 77))
    ok(r.d["esiti"]["corridoio"]["giudizio"] == "poco" and len(app) == 3 and "porte interne" in app[2]["testo"], "è cambiato poco: " + app[-1]["testo"])
    m = copy.deepcopy(SCELTE["mappa"])
    m["stanze"]["studio"] = st("studio")
    r = await nuovo({"mappa": m, "coppie": {"corridoio": ["binary_sensor.finestra_studio", "binary_sensor.finestra_camera"]}}, corridoio=(19, 78))
    stanza("studio", 20, 50)
    metti("binary_sensor.finestra_studio", "off", {"friendly_name": "Finestra studio"})
    ok(r.coppia(RA.scelte(hass), "corridoio") == ["binary_sensor.finestra_studio", "binary_sensor.finestra_camera"], "la coppia scelta in ⚙️ vince")
    L["ricambio"]["coppie"] = {"corridoio": ["binary_sensor.finestra_studio", "binary_sensor.sparita"]}
    ok("binary_sensor.sparita" not in r.coppia(RA.scelte(hass), "corridoio"), "una finestra della coppia che non c'è più: torna a scegliere da solo")
    # coppia aperta a mano, senza proposta
    r = await nuovo(corridoio=(19, 60))
    await finestra("camera", "on")
    await passa(r, 1)
    await finestra("bagno", "on")
    ok(len(r.d["corso"]) == 1 and r.d["corso"][0]["tipo"] == "passante" and r.d["corso"][0]["stanza"] == "corridoio", "aperte a mano le due finestre della coppia: un ricambio solo, passante")
    # corridoio senza sensori: guarda le stanze delle finestre
    m = copy.deepcopy(SCELTE["mappa"])
    m["stanze"]["corridoio"].update({"t": None, "h": None})
    r = await nuovo({"mappa": m}, camera=(20, 74), bagno=(21, 70))
    await passa(r, 8, lambda i: (stanza("camera", 20, 74), stanza("bagno", 21, 70)))
    ok(r.d["proposta"] and r.d["proposta"]["tipo"] == "passante", "corridoio senza sensori: conta le stanze delle due finestre")

    # ---------- clima acceso ----------
    r = await nuovo(camera=(20, 60))
    metti("climate.camera", "heat", {"friendly_name": "Clima camera", "hvac_action": "heating"})
    await finestra("camera", "on")
    await passa(r, 3)
    ok(len([t for t in titoli() if "Clima acceso" in t]) == 1, "clima acceso con la finestra aperta: un avviso solo")
    r = await nuovo({"clima": False}, camera=(20, 60))
    metti("climate.camera", "heat", {"friendly_name": "Clima camera", "hvac_action": "heating"})
    await finestra("camera", "on")
    await passa(r, 3)
    ok(not app, "avviso del clima spento in ⚙️: niente")

    # ---------- riavvio a metà ----------
    r = await nuovo(camera=(20, 75))
    await finestra("camera", "on")
    await passa(r, 3)
    salvati = hass.data[DOMAIN]["casa"]["ricambio"]["dati"]
    T["ora"] += 120
    metti("binary_sensor.finestra_camera", "unavailable")
    r = await nuovo(dati=salvati)
    ok(len(r.d["corso"]) == 1, "riavvio a metà: il ricambio riprende")
    await passa(r, 1)
    ok(len(r.d["corso"]) == 1, "finestra «non disponibile» dopo il riavvio: non conta come chiusa")
    metti("binary_sensor.finestra_camera", "on")
    await passa(r, 8)
    ok(len(app) == 1 and "aperta da" in app[0]["testo"], "e avvisa contando da quando l'avevi aperta: " + (app[0]["testo"] if app else "-"))
    salvati = hass.data[DOMAIN]["casa"]["ricambio"]["dati"]
    metti("binary_sensor.finestra_camera", "off")
    r = await nuovo(dati=salvati)
    await passa(r, 1)
    ok(not r.d["corso"] and "camera" in r.d["esiti"] and not app, "chiusa mentre Home Assistant era spento: finita, senza avvisi")
    r = await nuovo(dati={"corso": [{"tipo": "x"}, 5], "proposta": "no", "esiti": {"camera": 1}, "ultimi": {"camera": "ieri"}, "n": "molti"})
    await passa(r, 2)
    ok(r.d["corso"] == [] and r.d["esiti"] == {} and r.d["n"] == 0, "dati rovinati: si riparte puliti, senza errori")
    metti("binary_sensor.finestra_camera", "on")
    r = await nuovo(dati={})
    await passa(r, 30)
    ok(not app and not r.d["corso"], "finestra già aperta all'avvio: non so da quando, non la seguo")

    # ---------- senza proposta ----------
    r = await nuovo({"sempre": False}, camera=(20, 60))
    await finestra("camera", "on")
    ok(not r.d["corso"], "«segui anche quelle aperte da me» spento: niente conto")
    r = await nuovo(camera=(26, 60), fuori=(25, 50))
    await finestra("camera", "on")
    await passa(r, 40)
    ok(not r.d["corso"] and not app, "fuori 25 °C (oltre «mite»): finestre aperte in estate senza avvisi")
    r = await nuovo(camera=(20, 60))
    await finestra("camera", "on")
    await passa(r, 1)
    await finestra("camera", "off")
    ok(not r.d["corso"] and not r.d["esiti"], "aperta un minuto: non è un ricambio")
    r = await nuovo(camera=(20, 60), bagno=(21, 60))
    L["ricambio"]["no"] = ["corridoio"]
    await finestra("camera", "on")
    await finestra("bagno", "on")
    await passa(r, 12)
    ok(len([t for t in titoli() if "Chiudi" in t]) <= 2 and not r.d["proposta"], f"due finestre aperte a mano: {titoli()}")

    # ---------- a chi e dove ----------
    r = await nuovo({"persone": ["person.anna", "person.marco"], "canale": "entrambi", "tg": {"person.marco": "svc:telegram_famiglia", "person.anna": "svc:telegram_famiglia"}}, camera=(20, 75))
    await passa(r, 8, lambda i: stanza("camera", 20, 75))
    ok(len(app) == 1 and [s for s, _ in notif] == ["mobile_app_pixel_demo"] and len(tele) == 1, "app e Telegram: Anna su «Nduja Casa», Marco sull'app di Home Assistant, la chat in comune una volta sola")
    r = await nuovo({"canale": "telegram", "tg": {"person.anna": "ent:notify.bot_anna"}}, camera=(20, 75))
    metti("notify.bot_anna", "unknown", {"friendly_name": "Anna"})
    await passa(r, 8, lambda i: stanza("camera", 20, 75))
    ok(not app and not notif and tele and tele[0][0] == "send_message" and tele[0][1]["entity_id"] == "notify.bot_anna", "solo Telegram: l'entità del bot, niente app")
    L["notifiche"] = {"app": ["bbbbbbbbbbbb"], "servizi": []}
    r = await nuovo(camera=(20, 75))
    await passa(r, 8, lambda i: stanza("camera", 20, 75))
    ok(app and app[0]["telefoni"] == ["bbbbbbbbbbbb"], "i telefoni già scelti in Home → Avvisi → 📱 valgono anche qui")
    L.pop("notifiche")
    S = r.stato(True)
    ok([x["id"] for x in S["telegram"]][0] == "svc:telegram_famiglia" and not any("alexa" in x["id"] or "mobile_app" in x["id"] for x in S["telegram"]), "elenco Telegram: prima quelli sicuri, niente Alexa né telefoni")
    ok(S["persone"]["person.anna"]["app"] == ["iPhone di Anna", "iPad di Anna"] and S["persone"]["person.marco"]["ha"] == ["mobile_app_pixel_demo"] and "persone" not in r.stato(False), "persone e telefoni solo agli amministratori")
    r = await nuovo({"persone": []}, camera=(20, 75))
    await passa(r, 8, lambda i: stanza("camera", 20, 75))
    ok(not app and not notif and r.d["proposta"], "nessuna persona scelta: la proposta si vede solo nella pagina")

    # ---------- inglese e °F ----------
    hass.config.language = "en"
    r = await nuovo(camera=(20, 75))
    metti("sensor.fuori_t", 46.4, {"unit_of_measurement": "°F"})
    F = r.fuori(RA.scelte(hass))
    await passa(r, 8, lambda i: stanza("camera", 20, 75))
    ok(abs(F["t"] - 8) < .1 and app and app[0]["titolo"].startswith("🪟 Air the room") and "the air outside is drier" in app[0]["testo"], "inglese e gradi Fahrenheit: " + (app[0]["testo"] if app else "-"))
    hass.config.language = "it"

    # ---------- avvio vero (setup) e spegnimento a metà ----------
    hass.data[DOMAIN].pop("ricambio").ferma()
    hass.data[DOMAIN]["casa"].pop("ricambio", None)
    L["ricambio"] = copy.deepcopy(SCELTE)
    RA.async_setup_ricambio(hass, _casa_leggi, _casa_scrivi, EVENT_LAYOUT)
    r = hass.data[DOMAIN]["ricambio"]
    ok(r.tic is not None and len(r.seguiti) == 2, "setup: ascolta le due finestre e gira ogni minuto")
    hass.states.async_set("binary_sensor.finestra_camera", "on" if hass.states.get("binary_sensor.finestra_camera").state == "off" else "off")
    hass.states.async_set("binary_sensor.finestra_camera", "off")
    await hass.async_block_till_done()
    hass.states.async_set("binary_sensor.finestra_camera", "on")
    await hass.async_block_till_done()
    ok(len(r.d["corso"]) == 1, "aprendo una finestra il conto parte subito, senza aspettare il minuto")
    L["ricambio"]["on"] = False
    hass.bus.async_fire(EVENT_LAYOUT, {})
    await hass.async_block_till_done()
    ok(r.d["corso"] == [] and not r.seguiti, "spento a metà: niente resta in corso")
    RA.async_remove_ricambio(hass)
    await hass.async_stop()
    print("\nFALLITI:", falliti)
    sys.exit(1 if falliti else 0)


asyncio.run(main())
