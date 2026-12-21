"""Prova dei 🚨 livelli delle notifiche (0.8.43, app 0.21.0) con il Home Assistant vero (il pacchetto Python), senza plancia e senza invii veri.

Un finto ponte delle notifiche gira qui in locale (al posto di PONTE_NOTIFICHE) e controlla il campo «livello» di quello che riceve.
Due telefoni inventati: uno con l'app 0.21.0 e uno con la 0.20.0. Controlla:
- al telefono con l'app vecchia arriva esattamente il corpo di prima (stessi campi, nessun «livello»), qualunque cosa chieda il servizio;
- servizio notifica_app: «livello» esplicito, «tipo» con il livello di base, «critico» senza tipo, tipo sconosciuto, livello sbagliato rifiutato;
- le scelte di un amministratore (comando app_livelli) valgono subito; si salvano solo quelle diverse dal predefinito;
- ore di silenzio: le normali diventano passive e non suonano, le critiche suonano, le urgenti arrivano senza suono;
- l'automazione «'Nduja · avvisi» con «tipo: {{ trigger.id }}» (come avvisi.js) passa la convalida e manda il livello del tipo;
- la prova di ⚙️ con un livello; citofono, garage e messaggi delle automazioni con il loro tipo.
Serve il pacchetto homeassistant: python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/livelli_ha.py
"""
import asyncio
import logging
import shutil
import sys
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch

import voluptuous as vol
from aiohttp import web
from homeassistant import loader
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

RADICE = Path(__file__).resolve().parents[2]
logging.basicConfig(level=logging.WARNING)
falliti = 0
T_NUOVO = "c" * 64      # token inventati
T_VECCHIO = "d" * 64
CAMPI_DI_PRIMA = {"token", "titolo", "testo", "pagina", "suono", "gruppo", "critico"}
LIVELLI = ("passivo", "normale", "urgente", "critico")


def ok(c, msg):
    global falliti
    if not c:
        falliti += 1
    print(("✓ " if c else "✗ ") + msg)


async def main():
    # --- finto ponte: tiene quello che riceve e controlla il campo livello come farà quello vero ---
    ricevute = []

    async def invia(req):
        b = await req.json()
        ricevute.append(b)
        if "livello" in b and b["livello"] not in LIVELLI:
            return web.json_response({"ok": False, "errore": "livello sconosciuto"}, status=400)
        return web.json_response({"ok": True})

    app = web.Application()
    app.router.add_post("/invia", invia)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 8798).start()

    cfg = tempfile.mkdtemp()
    shutil.copytree(RADICE / "custom_components", Path(cfg) / "custom_components")
    hass = HomeAssistant(cfg)
    hass.config.language = "it"
    await hass.async_start()
    loader.async_setup(hass)
    from homeassistant.helpers import area_registry, category_registry, device_registry, entity_registry, floor_registry, issue_registry, label_registry
    for reg in (label_registry, floor_registry, area_registry, category_registry, device_registry, entity_registry, issue_registry):
        await reg.async_load(hass)
    from homeassistant.config_entries import ConfigEntries
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    from homeassistant import auth
    hass.auth = await auth.auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    sys.path.insert(0, cfg)
    from custom_components.nduja_dashboard import app_notifiche as an
    from custom_components.nduja_dashboard.const import DOMAIN

    an.PONTE_NOTIFICHE = "http://127.0.0.1:8798/invia"
    import aiohttp
    sessione = aiohttp.ClientSession()
    an.async_get_clientsession = lambda _h: sessione
    hass.http = MagicMock()
    hass.data[DOMAIN] = {"layout": {}}
    await an.async_setup_app(hass)

    admin = await hass.auth.async_create_user("Prova admin", group_ids=["system-admin"])
    p_nuovo = an.registra(hass, admin.id, T_NUOVO, {"nome": "iPhone nuovo", "app": "Nduja Casa", "versione": "0.21.0 (1021)"})
    p_vecchio = an.registra(hass, admin.id, T_VECCHIO, {"nome": "iPhone vecchio", "app": "Nduja Casa", "versione": "0.20.0"})
    tel = an.telefoni(hass)
    ok(an.con_livelli(tel[p_nuovo]) and not an.con_livelli(tel[p_vecchio]), "0.21.0 ha i livelli, 0.20.0 no")

    async def manda(dati):
        prima = len(ricevute)
        await hass.services.async_call(DOMAIN, "notifica_app", dati, blocking=True)
        return {x["token"]: x for x in ricevute[prima:]}

    # 1) l'app vecchia riceve il corpo di sempre
    for dati in ({"testo": "a"}, {"testo": "b", "critico": True}, {"testo": "c", "livello": "passivo"}, {"testo": "d", "tipo": "pericolo"}):
        r = await manda(dati)
        v = r.get(T_VECCHIO, {})
        ok(set(v) == CAMPI_DI_PRIMA and v["critico"] == bool(dati.get("critico")) and v["suono"] is True,
           f"app 0.20.0 con {dati}: corpo di prima, critico={v.get('critico')}")

    # 2) livelli per l'app 0.21.0
    casi = [({"testo": "x"}, "normale", True), ({"testo": "x", "critico": True}, "critico", True), ({"testo": "x", "livello": "urgente"}, "urgente", True),
            ({"testo": "x", "livello": "passivo"}, "passivo", False), ({"testo": "x", "tipo": "pericolo"}, "critico", True),
            ({"testo": "x", "tipo": "porta"}, "urgente", True), ({"testo": "x", "tipo": "aggiornamento"}, "passivo", False),
            ({"testo": "x", "tipo": "batteria_attr"}, "normale", True), ({"testo": "x", "tipo": "sconosciuto"}, "normale", True),
            ({"testo": "x", "tipo": "pericolo", "livello": "normale"}, "normale", True)]
    for dati, atteso, suono in casi:
        n = (await manda(dati)).get(T_NUOVO, {})
        ok(n.get("livello") == atteso and n.get("suono") is suono and n.get("critico") == (atteso == "critico"),
           f"app 0.21.0 con {dati}: livello {n.get('livello')}, suono {n.get('suono')}")
    try:
        await hass.services.async_call(DOMAIN, "notifica_app", {"testo": "x", "livello": "altissimo"}, blocking=True)
        ok(False, "livello sbagliato rifiutato")
    except vol.Invalid:
        ok(True, "livello sbagliato rifiutato")

    # 3) scelte dell'amministratore (come il comando app_livelli)
    conn = MagicMock()
    conn.user = admin
    an.ws_app_livelli(hass, conn, {"id": 1, "type": f"{DOMAIN}/app_livelli", "scelte": {"elettro": "passivo", "pericolo": "critico", "citofono": "critico"}})
    ok(an._dati(hass)["livelli"] == {"elettro": "passivo", "citofono": "critico"}, "si salvano solo le scelte diverse dal predefinito")
    ok((await manda({"testo": "x", "tipo": "elettro"})).get(T_NUOVO, {}).get("livello") == "passivo", "lavatrice scelta passiva: arriva passiva")
    ok((await manda({"testo": "x", "tipo": "elettro", "livello": "urgente"})).get(T_NUOVO, {}).get("livello") == "urgente", "il livello esplicito vince sulla scelta")

    # 4) ore di silenzio
    with patch.object(an, "_in_silenzio", lambda _h: True):
        r = await manda({"testo": "x", "tipo": "batteria"})
        ok(r[T_NUOVO]["livello"] == "passivo" and r[T_NUOVO]["suono"] is False, "silenzio: la pila scarica normale arriva passiva, senza suono")
        ok(r[T_VECCHIO]["suono"] is False and "livello" not in r[T_VECCHIO], "silenzio: l'app vecchia come prima (senza suono)")
        r = await manda({"testo": "x", "tipo": "pericolo"})
        ok(r[T_NUOVO]["livello"] == "critico" and r[T_NUOVO]["suono"] is True, "silenzio: il fumo suona")
        r = await manda({"testo": "x", "tipo": "porta"})
        ok(r[T_NUOVO]["livello"] == "urgente" and r[T_NUOVO]["suono"] is False, "silenzio: la porta aperta resta urgente, senza suono")

    # 5) l'automazione della plancia con «tipo» (come avvisi.js)
    hass.states.async_set("binary_sensor.fumo_finto", "off", {"device_class": "smoke", "friendly_name": "Fumo finto"})
    hass.states.async_set("update.finto", "off", {"friendly_name": "Aggiornamento finto"})
    await async_setup_component(hass, "automation", {"automation": [{"id": "nduja_avvisi", "alias": "prova", "triggers": [
        {"trigger": "state", "entity_id": ["binary_sensor.fumo_finto"], "to": "on", "id": "pericolo"},
        {"trigger": "state", "entity_id": ["update.finto"], "from": "off", "to": "on", "id": "aggiornamento"}],
        "actions": [{"action": "nduja_dashboard.notifica_app", "data": {"titolo": "🌶️ 'Nduja", "testo": "{{ trigger.to_state.name }}",
                                                                       "telefoni": [p_nuovo, p_vecchio], "critico": "{{ trigger.id in ['pericolo', 'allarme'] }}",
                                                                       "origine": "", "tipo": "{{ trigger.id }}"}}]}]})
    await hass.async_block_till_done()
    for ent, atteso, crit in (("binary_sensor.fumo_finto", "critico", True), ("update.finto", "passivo", False)):
        prima = len(ricevute)
        hass.states.async_set(ent, "on", hass.states.get(ent).attributes)
        await hass.async_block_till_done()
        await asyncio.sleep(0.5)
        r = {x["token"]: x for x in ricevute[prima:]}
        ok(r.get(T_NUOVO, {}).get("livello") == atteso and set(r.get(T_VECCHIO, {})) == CAMPI_DI_PRIMA and r[T_VECCHIO]["critico"] is crit,
           f"automazione «'Nduja · avvisi», {ent}: {atteso} all'app 0.21.0, corpo di prima all'altra")

    # 6) prova di ⚙️, citofono/garage/messaggi con il loro tipo
    prima = len(ricevute)
    await an.invia(hass, p_nuovo, "Prova", "critica", "impostazioni", livello="critico")
    ok(ricevute[-1].get("livello") == "critico" and len(ricevute) == prima + 1, "prova con il livello critico")
    await an.invia(hass, p_nuovo, "🔔 Citofono", "suonano", "citofono", False, {"categoria": "citofono"}, tipo="citofono")
    ok(ricevute[-1].get("livello") == "critico", "citofono con il livello scelto (critico)")
    await an.invia_a(hass, [p_nuovo], "🚗 Garage", "aperto", "sicurezza", False, {}, tipo="varco")
    ok(ricevute[-1].get("livello") == "urgente", "garage aperto: urgente di base")
    await an.invia_a(hass, [p_nuovo], "Messaggio", "da un'automazione", "home", False, tipo="messaggi")
    ok(ricevute[-1].get("livello") == "normale", "messaggi delle automazioni: normali di base")

    await hass.async_stop()
    await sessione.close()
    await runner.cleanup()
    shutil.rmtree(cfg, ignore_errors=True)
    print("TUTTO OK" if not falliti else f"{falliti} PROVE FALLITE")
    sys.exit(1 if falliti else 0)


asyncio.run(main())
