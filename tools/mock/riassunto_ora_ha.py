"""Prova di «🕐 Ogni ora» del riassunto (0.8.21, #24 e #38) con il Home Assistant vero (il pacchetto Python).

Legge l'automazione «'Nduja · riassunto» scritta da tools/mock/riassunto.mjs con «ogni ora» acceso e la mattina alle 06:30
(/tmp/nduja-riassunto-aut-ora.json), la fa controllare a Home Assistant (schema delle automazioni) e valuta le sue condizioni
con le regole vere di Home Assistant a varie ore, con l'ultimo riassunto di più di 30 minuti fa:
  ogni ora piena dalle 7 alle 23 sì; alle 6:00 e a mezzanotte no; la mattina delle 06:30 (fuori fascia) sì; alle 23:30 nessun trigger.
Uso (dalla radice del repo, dopo riassunto.mjs): /tmp/hav/bin/python tools/mock/riassunto_ora_ha.py [file.json]
"""
import asyncio, json, sys, tempfile
from datetime import datetime, timedelta
from unittest.mock import patch

from homeassistant import loader
from homeassistant.components.automation.config import async_validate_config_item
from homeassistant.core import HomeAssistant
from homeassistant.helpers import condition as cond
from homeassistant.util import dt as dt_util

falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)


async def main():
    cfg = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/nduja-riassunto-aut-ora.json"))
    hass = HomeAssistant(tempfile.mkdtemp())
    await hass.async_start(); loader.async_setup(hass)
    await hass.config.async_set_time_zone("Europe/Rome")
    v = await async_validate_config_item(hass, "prova", cfg)
    ok(v is not None and getattr(v, "validation_error", None) is None, f"Home Assistant accetta l'automazione ({getattr(v, 'validation_error', None)})")
    ok([t["trigger"] for t in cfg["triggers"]] == ["time_pattern", "time"] and cfg["triggers"][0]["minutes"] == 0, "trigger: ogni ora piena (minuto 0) e la mattina")
    # la condizione della fascia (la seconda); quella dei 30 minuti (la prima) la provo a parte, sotto
    test = await cond.async_from_config(hass, v["conditions"][1])   # quella controllata da Home Assistant (orari già convertiti)
    tz = dt_util.get_time_zone("Europe/Rome")
    giorno = datetime(2026, 12, 9, tzinfo=tz)

    def passa(h, m, trig):
        ora = giorno + timedelta(hours=h, minutes=m)
        with patch("homeassistant.util.dt.now", return_value=ora):
            return bool(test(hass, {"trigger": {"id": trig}}))
    ore = [h for h in range(24) if passa(h, 0, "ogni_ora")]
    ok(ore == list(range(7, 24)), f"ogni ora piena: dalle 7 alle 23 comprese ({ore})")
    ok(not passa(6, 0, "ogni_ora") and not passa(0, 0, "ogni_ora"), "alle 6:00 e a mezzanotte non aggiorna (di notte non consuma)")
    ok(passa(6, 30, "mattina"), "la mattina delle 06:30, fuori fascia, aggiorna lo stesso")
    trig_2330 = any(t["trigger"] == "time_pattern" and t["minutes"] == 30 for t in cfg["triggers"]) or any(t.get("at") == "23:30:00" for t in cfg["triggers"])
    ok(not trig_2330, "alle 23:30 nessun trigger: non aggiorna")
    # la condizione dei 30 minuti (modello) con l'ultima volta 20 minuti fa: no; 2 ore fa: sì
    t30 = await cond.async_from_config(hass, v["conditions"][0])
    class Q:
        def __init__(self, fa): self.attributes = {"last_triggered": dt_util.utcnow() - timedelta(minutes=fa)}
    ok(not t30(hass, {"this": Q(20)}) and t30(hass, {"this": Q(120)}), "al massimo un riassunto automatico ogni 30 minuti")
    await hass.async_stop(force=True)
    print(f"\n{'tutte le prove riuscite' if not falliti else str(falliti) + ' prove fallite'}")
    sys.exit(1 if falliti else 0)

asyncio.run(main())
