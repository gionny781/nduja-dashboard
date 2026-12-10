"""Prova della ⏰ radio sveglia (radio.py) e delle 📰 notizie di Feedreader (notizie.py) con il Home Assistant vero (il pacchetto Python), senza plancia.

Sveglia: casse finte (un Echo di Alexa Media Player e una Google Cast nel registro delle entità), media_player.play_media / volume_set /
media_stop finti che registrano cosa ricevono. Si salvano le sveglie nei dati della casa come fa la plancia, poi si controllano
la prossima partenza (anche a cavallo del cambio dell'ora, con un «adesso» finto), che i timer si rifacciano da soli e cosa arriva alle
casse quando la sveglia scatta (chiamando la funzione del timer con un'ora finta) e quando si spegne.
Notizie: eventi «feedreader» finti → il comando nduja_dashboard/notizie, al massimo 30 per fonte, niente doppioni, il nome della fonte.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/radio_ha.py
"""
import asyncio
import json
import logging
import shutil
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from homeassistant import loader
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.ERROR)
falliti = 0
ROMA = ZoneInfo("Europe/Rome")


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
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import EVENT_CASA, _casa_leggi, _casa_scrivi
    from custom_components.nduja_dashboard import radio as R
    from custom_components.nduja_dashboard import notizie as N
    from custom_components.nduja_dashboard.const import DOMAIN

    class StoreFinto:
        async def async_save(self, dati):
            self.dati = json.loads(json.dumps(dati))

    hass.data[DOMAIN] = {"casa": {}, "casa_store": StoreFinto()}

    # casse finte: un Echo (alexa_media) e un Nest (cast)
    er = entity_registry.async_get(hass)
    er.async_get_or_create("media_player", "alexa_media", "echo1", suggested_object_id="echo_cucina")
    er.async_get_or_create("media_player", "cast", "nest1", suggested_object_id="nest_studio")
    for eid in ("media_player.echo_cucina", "media_player.nest_studio"):
        hass.states.async_set(eid, "idle", {"supported_features": 152511})
    chiamate = []

    async def finto(call):
        chiamate.append((call.service, dict(call.data)))
    for s in ("play_media", "volume_set", "media_stop"):
        hass.services.async_register("media_player", s, finto)

    # ---------- prossima partenza ----------
    sv = {"id": "a", "on": True, "giorni": [0, 1, 2, 3, 4], "ora": "07:00", "fine": "07:45",
          "stazione": {"nome": "Onda Uno", "uuid": "9f1c0a2e-0001", "tunein": "Onda Uno FM"}, "casse": ["media_player.echo_cucina", "media_player.nest_studio"], "volume": 0.3}
    gio = datetime(2026, 12, 10, 6, 0, tzinfo=ROMA)   # giovedì
    q = R.prossima(sv, dt_util.as_utc(gio))
    ok(dt_util.as_local(q).strftime("%a %H:%M") == "Thu 07:00", "giovedì alle 6: suona oggi alle 07:00 (%s)" % dt_util.as_local(q).isoformat())
    ven_sera = datetime(2026, 12, 11, 20, 0, tzinfo=ROMA)
    q = R.prossima(sv, dt_util.as_utc(ven_sera))
    ok(dt_util.as_local(q).strftime("%a %d %H:%M") == "Mon 14 07:00", "venerdì sera: la prossima è lunedì 14 alle 07:00 (%s)" % dt_util.as_local(q).isoformat())
    ok(R.prossima({**sv, "on": False}, dt_util.as_utc(gio)) is None, "spenta: nessuna partenza")
    ok(R.prossima({**sv, "casse": []}, dt_util.as_utc(gio)) is None, "senza casse: nessuna partenza")
    # ora legale (29 marzo 2026: alle 2 si va alle 3) e solare (25 ottobre 2026)
    sab = datetime(2026, 3, 28, 12, 0, tzinfo=ROMA)
    q = R.prossima({**sv, "giorni": [6]}, dt_util.as_utc(sab))
    ok(dt_util.as_local(q).strftime("%H:%M") == "07:00" and q.strftime("%H:%M") == "05:00", "dopo il passaggio all'ora legale: 07:00 locali = 05:00 UTC (%s)" % q.isoformat())
    q = R.prossima({**sv, "giorni": [5]}, dt_util.as_utc(datetime(2026, 3, 27, 12, 0, tzinfo=ROMA)))
    ok(q.strftime("%H:%M") == "06:00", "prima del passaggio: 07:00 locali = 06:00 UTC (%s)" % q.isoformat())
    q = R.prossima({**sv, "giorni": [6]}, dt_util.as_utc(datetime(2026, 10, 24, 12, 0, tzinfo=ROMA)))
    ok(dt_util.as_local(q).strftime("%H:%M") == "07:00" and q.strftime("%H:%M") == "06:00", "dopo il ritorno all'ora solare: 07:00 locali = 06:00 UTC (%s)" % q.isoformat())
    f = R.fine_dopo({**sv, "ora": "23:30", "fine": "00:15"}, dt_util.as_utc(datetime(2026, 12, 10, 23, 30, tzinfo=ROMA)))
    ok(dt_util.as_local(f).strftime("%d %H:%M") == "11 00:15", "fine dopo mezzanotte: il giorno dopo (%s)" % dt_util.as_local(f).isoformat())

    # ---------- i timer si fanno e si rifanno dai dati della casa ----------
    R.async_setup_radio(hass, _casa_leggi, EVENT_CASA)
    ok(not hass.data[DOMAIN].get(R.CHIAVE), "senza sveglie nessun timer")
    await _casa_scrivi(hass, "radio", {"sveglie": [sv, {**sv, "id": "b", "on": False}]})
    await hass.async_block_till_done()
    T = hass.data[DOMAIN].get(R.CHIAVE, {})
    ok(set(T) == {"a"}, "salvate le sveglie: un timer per quella accesa (%s)" % sorted(T))
    await _casa_scrivi(hass, "radio", {"sveglie": []})
    await hass.async_block_till_done()
    ok(not hass.data[DOMAIN].get(R.CHIAVE), "tolte le sveglie: niente timer")
    await _casa_scrivi(hass, "radio", {"sveglie": [sv]})
    await hass.async_block_till_done()

    # ---------- scatta (funzione del timer chiamata con un'ora finta) ----------
    quando = dt_util.as_utc(datetime(2027, 1, 11, 7, 0, tzinfo=ROMA))   # nel futuro: il timer di fine non deve scattare subito
    chiamate.clear()
    await R._parti(hass, sv, quando)(quando)
    await hass.async_block_till_done()
    pm = [d for s, d in chiamate if s == "play_media"]
    vs = [d for s, d in chiamate if s == "volume_set"]
    echo = next((d for d in pm if d.get("entity_id") in ("media_player.echo_cucina", ["media_player.echo_cucina"])), {})
    nest = next((d for d in pm if d.get("entity_id") in ("media_player.nest_studio", ["media_player.nest_studio"])), {})
    ok(echo.get("media_content_type") == "TUNEIN" and echo.get("media_content_id") == "Onda Uno FM", "Echo: TuneIn con il nome TuneIn (%s)" % echo)
    ok(nest.get("media_content_type") == "music" and nest.get("media_content_id") == "media-source://radio_browser/9f1c0a2e-0001", "Nest: il flusso di Radio Browser (%s)" % nest)
    ok(len(vs) == 2 and all(abs(d["volume_level"] - 0.3) < 1e-9 for d in vs), "volume 30% su tutte e due prima di partire")
    T, FI = hass.data[DOMAIN][R.CHIAVE], hass.data[DOMAIN][R.CHIAVE_FINE]
    ok("a" in FI and "a" in T, "dopo la partenza: il timer di fine e quello della prossima volta")
    await _casa_scrivi(hass, "radio", {"sveglie": [sv, {**sv, "id": "c", "ora": "09:00"}]})
    await hass.async_block_till_done()
    ok("a" in hass.data[DOMAIN][R.CHIAVE_FINE], "aggiungere un'altra sveglia non cancella lo spegnimento di quella che suona")
    chiamate.clear()
    await R._spegni(hass, sv)(quando + timedelta(minutes=45))
    ok(sorted(d["entity_id"] if isinstance(d["entity_id"], str) else d["entity_id"][0] for s, d in chiamate if s == "media_stop") == ["media_player.echo_cucina", "media_player.nest_studio"], "alle 07:45 si ferma su tutte e due")
    # una stazione con l'indirizzo e una cassa che non c'è più
    chiamate.clear()
    await R.suona(hass, {**sv, "stazione": {"nome": "Radio del Paese", "url": "https://esempio.invalid/x.mp3"}, "casse": ["media_player.nest_studio", "media_player.sparita"], "volume": None})
    pm = [d for s, d in chiamate if s == "play_media"]
    ok(len(pm) == 1 and pm[0]["media_content_id"] == "https://esempio.invalid/x.mp3" and not any(s == "volume_set" for s, _ in chiamate), "indirizzo del flusso; la cassa sparita si salta; senza volume non lo tocca")
    # riavvio a metà sveglia: rimette lo spegnimento
    R._annulla_tutti(hass)
    R.programma(hass, [sv], dt_util.as_utc(datetime(2026, 12, 10, 7, 20, tzinfo=ROMA)))
    ok("a" not in hass.data[DOMAIN][R.CHIAVE_FINE], "sveglia salvata alle 07:20 (non è partita): nessuno spegnimento alle 07:45")
    R.programma(hass, [sv], dt_util.as_utc(datetime(2026, 12, 10, 7, 20, tzinfo=ROMA)), riavvio=True)
    ok("a" in hass.data[DOMAIN][R.CHIAVE_FINE], "riavvio alle 07:20: rimette lo spegnimento delle 07:45")
    R.programma(hass, [{**sv, "on": False}])
    ok("a" not in hass.data[DOMAIN][R.CHIAVE_FINE], "spenta la sveglia: niente spegnimento in sospeso")
    R.async_remove_radio(hass)
    ok(not hass.data[DOMAIN].get(R.CHIAVE) and not hass.data[DOMAIN].get(R.CHIAVE_FINE), "integrazione tolta: niente timer")

    # ---------- loghi dal file del package (0.8.26.1) ----------
    (Path(cfg) / "packages").mkdir(exist_ok=True)
    (Path(cfg) / "packages" / "radio_finta.yaml").write_text("""template:
  - sensor:
      - name: "Radio finta"
        attributes:
          entity_picture: >
            {% if is_state("input_select.stazioni_radio_alexa", "ONDA UNO") %} /local/loghi/onda.jpg
            {% elif is_state('input_select.stazioni_radio_alexa', "FARO FM") %}  /local/loghi/faro.png
            {% elif is_state("input_select.stazioni_radio_alexa", "-- RADIO --") %} /local/loghi/titolo.png
            {% endif %}
  - sensor:
      - name: "Radio finta gh"
        attributes:
          entity_picture: >
            {% if is_state("input_select.stazioni_radio_gh", "JAZZ DEL PORTO") %} https://esempio.invalid/jazz.png
            {% endif %}
""")
    (Path(cfg) / "altro.yaml").write_text("sensor: []\n")
    L = R.loghi_dai_file(cfg)
    ok(L.get("alexa", {}).get("ONDA UNO") == "/local/loghi/onda.jpg" and L["alexa"].get("FARO FM") == "/local/loghi/faro.png", "loghi letti dal file del package (%s)" % L.get("alexa"))
    ok(L.get("gh", {}).get("JAZZ DEL PORTO") == "https://esempio.invalid/jazz.png", "anche quelli del package Google, con l'indirizzo intero")
    risposte_l = []

    class ConnL:
        def send_result(self, mid, r):
            risposte_l.append(r)
    R.ws_radio_loghi(hass, ConnL(), {"id": 2, "type": "nduja_dashboard/radio_loghi"})   # async_response: parte come attività
    for _ in range(40):
        if risposte_l:
            break
        await asyncio.sleep(0.05)
    ok(bool(risposte_l) and risposte_l[0]["loghi"]["alexa"]["FARO FM"] == "/local/loghi/faro.png", "nduja_dashboard/radio_loghi risponde")

    # ---------- notizie di Feedreader ----------
    await N.async_setup_notizie(hass)
    from homeassistant.config_entries import ConfigEntry
    URL = "https://esempio.invalid/rss.xml"
    for i in range(35):
        hass.bus.async_fire("feedreader", {"title": f"Titolo {i}", "link": f"https://esempio.invalid/{i}", "id": f"n{i}", "feed_url": URL,
                                           "summary": "<p>Riassunto <b>prova</b></p>", "published": "Thu, 10 Dec 2026 14:39:53 +0100"})
    hass.bus.async_fire("feedreader", {"title": "Titolo 34", "link": "https://esempio.invalid/34", "id": "n34", "feed_url": URL})   # doppione
    hass.bus.async_fire("feedreader", {"title": "", "feed_url": URL})   # senza titolo: si salta
    await hass.async_block_till_done()
    L = N.elenco(hass)
    ok(len(L) == 1 and len(L[0]["voci"]) == 30, "al massimo 30 titoli per fonte (%d)" % (len(L[0]["voci"]) if L else 0))
    ok(L[0]["voci"][0]["titolo"] == "Titolo 34" and sum(v["titolo"] == "Titolo 34" for v in L[0]["voci"]) == 1, "il più nuovo in cima, senza doppioni")
    ok(L[0]["voci"][1]["quando"] == "2026-12-10T13:39:53+00:00", "la data in UTC (%s)" % L[0]["voci"][1]["quando"])
    ok(L[0]["nome"] == URL, "senza voce di Feedreader il nome è l'indirizzo")
    # il comando websocket
    risposte = []

    class Conn:
        def send_result(self, mid, r):
            risposte.append(r)
    N.ws_notizie(hass, Conn(), {"id": 1, "type": "nduja_dashboard/notizie"})
    ok(risposte and risposte[0]["fonti"][0]["voci"][0]["link"] == "https://esempio.invalid/34", "nduja_dashboard/notizie risponde con le fonti")
    await N.async_remove_notizie(hass)
    await hass.async_stop()


asyncio.run(main())
print("\n" + ("✓ tutte le prove passate" if not falliti else f"✗ {falliti} prove non passate"))
sys.exit(1 if falliti else 0)
