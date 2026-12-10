"""Prova di ⚡ Energia 0.8.25 (energia.py) con il Home Assistant vero (il pacchetto Python), senza plancia.

  1) la bolletta voce per voce su un esempio fatto a mano (energia, rete e oneri, quota fissa, quota potenza, accise con l'esenzione, IVA, altre voci);
  2) i periodi chiusi dalle statistiche del recorder vero (database in memoria): 14 mesi di un contatore con un AZZERAMENTO a metà
     (lo stato torna a 0, la somma no: come Home Assistant), le fasce F1/F2/F3, un sensore «del mese» che si azzera il 1°, il fotovoltaico,
     il giorno della bolletta il 15, il prezzo da un sensore (media del periodo);
  3) il resoconto: la funzione di chiusura con una data finta e un notify finto che registra cosa riceve (una volta sola, solo dalle 8:00,
     solo con un destinatario, spento se c'è Energy Report finché non lo accendi), la mail SMTP con la tabellina HTML;
  4) «📄 Leggi la bolletta»: la struttura chiesta all'IA passa i controlli di ai_task, il file sta nei media solo durante la domanda,
     dalla risposta escono SOLO i campi previsti (niente codice fiscale, POD, nomi), errori chiari.
Serve il pacchetto homeassistant:  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/energia_ha.py
"""
import asyncio
import base64
import logging
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from homeassistant import loader
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant, SupportsResponse
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import energia as E
from custom_components.nduja_dashboard.const import DOMAIN

logging.basicConfig(level=logging.ERROR)
falliti = 0


def ok(c, m):
    global falliti
    falliti += (not c)
    print(("✓ " if c else "✗ ") + m)


def vicino(a, b, eps=0.01):
    return a is not None and b is not None and abs(a - b) < eps


TZ = ZoneInfo("Europe/Rome")
CFG = {"prezzo": 0.12, "rete": 0.048, "quota": 10.80, "quotaPot": 1.95, "impegnata": 6, "iva": 10}


def kwh_ora(t: datetime) -> float:
    """kWh consumati nell'ora che comincia in t: sempre gli stessi per la stessa ora (per ricontare a mano)."""
    prof = [.2, .18, .17, .17, .17, .19, .28, .55, .62, .42, .38, .4, .62, .58, .4, .36, .38, .48, .72, .95, .88, .7, .5, .32][t.hour]
    return round(prof * (1.25 if t.weekday() >= 5 else 1) * (1 + .3 * (t.month in (12, 1, 2))), 4)


class Conn:
    """Connessione websocket finta: raccoglie risultati ed errori."""
    def __init__(self, admin=True):
        self.user = SimpleNamespace(is_admin=admin, id="u1")
        self.risultati, self.errori = [], []

    def send_result(self, i, r=None):
        self.risultati.append(r)

    def send_error(self, i, code, msg):
        self.errori.append((code, msg))

    def async_handle_exception(self, msg, err):
        self.errori.append(("exc", str(err)))


async def attendi(cn, s=30):
    for _ in range(int(s * 20)):
        if cn.risultati or cn.errori:
            return
        await asyncio.sleep(.05)


async def main():
    # ---------------- 1) la bolletta a mano
    c = E.costo(CFG, 300, 0.12)
    # energia 300 × 0,12 = 36; rete 300 × 0,048 = 14,40; quota 10,80; potenza 1,95 × 6 = 11,70; imponibile 72,90; IVA 10% = 7,29; totale 80,19
    ok(vicino(c["energia"], 36) and vicino(c["rete"], 14.4) and vicino(c["quota"], 10.8) and vicino(c["quotaPot"], 11.7)
       and vicino(c["iva"], 7.29) and vicino(c["totale"], 80.19), f"bolletta di 300 kWh a mano: 80,19 € → {c['totale']:.4f} €")
    ok(vicino(c["medio"], 80.19 / 300, 1e-4), f"prezzo medio vero {c['medio']:.4f} €/kWh (80,19 ÷ 300)")
    c2 = E.costo({**CFG, "accise": 0.0227, "esente": True, "altre": 9}, 300, 0.12)
    # accise (300 − 150) × 0,0227 = 3,405; imponibile 76,305; IVA 7,6305; altre 9 fuori IVA → 92,9355
    ok(vicino(c2["accise"], 3.405) and vicino(c2["totale"], 92.9355, 1e-3), f"con accise, esenzione 150 kWh e 9 € di altre voci: 92,94 € → {c2['totale']:.4f}")
    c3 = E.costo({**CFG, "accise": 0.0227, "esente": True, "esenteKwh": 100}, 80, 0.12)
    ok(vicino(c3["accise"], 0), "sotto l'esenzione le accise sono 0")
    c4 = E.costo({}, 200, None)
    ok(c4 is None, "senza prezzo dell'energia niente costo")
    c5 = E.costo({"prezzo": .2, "quota": 12}, 200, .2)
    ok(vicino(c5["totale"], 52), "chi aveva solo prezzo e quota fissa: stessa cifra di prima (200 × 0,20 + 12 = 52)")
    cf = E.costo(CFG, 300, None, 1, {1: 100, 2: 100, 3: 100}, {1: .15, 2: .12, 3: .09})
    ok(vicino(cf["energia"], 36), "per fasce: 100 kWh per fascia a 0,15/0,12/0,09 = 36 €")
    cf2 = E.costo(CFG, 330, None, 1, {1: 100, 2: 100, 3: 100}, {1: .15, 2: .12, 3: .09})
    ok(vicino(cf2["energia"], 39.6), "per fasce con 30 kWh senza ora: riportata ai kWh totali (39,60 €)")
    ok(vicino(E.prezzo_variabile(CFG, .12), (.12 + .048) * 1.1, 1e-6), "prezzo di un kWh in più: (energia + rete) con l'IVA")
    # periodi e fasce
    P = E.periodi_chiusi(datetime(2026, 12, 10, 11, tzinfo=TZ), 15, 3)
    ok([(a.date().isoformat(), b.date().isoformat()) for a, b in P] == [("2026-10-15", "2026-11-15"), ("2026-09-15", "2026-10-15"), ("2026-08-15", "2026-09-15")], "periodi chiusi dal 15")
    P = E.periodi_chiusi(datetime(2026, 1, 1, 9, tzinfo=TZ), 1, 2)
    ok([a.date().isoformat() for a, _ in P] == ["2025-12-01", "2025-11-01"], "il 1° gennaio: l'ultimo chiuso è dicembre")
    ok(E.fascia(datetime(2026, 12, 8, 12, tzinfo=TZ), {}) == 3 and E.fascia(datetime(2026, 12, 7, 12, tzinfo=TZ), {}) == 1
       and E.fascia(datetime(2027, 3, 29, 10, tzinfo=TZ), {}) == 3 and E.fascia(datetime(2026, 11, 28, 7, tzinfo=TZ), {}) == 2,
       "fasce ARERA come nella pagina (Immacolata, Pasquetta 2027, sabato)")
    ok(E.nome_periodo(datetime(2026, 11, 1, tzinfo=TZ), datetime(2026, 12, 1, tzinfo=TZ), "it") == "novembre 2026"
       and E.nome_periodo(datetime(2026, 10, 15, tzinfo=TZ), datetime(2026, 11, 15, tzinfo=TZ), "it") == "15 ottobre – 14 novembre 2026", "nomi dei periodi")
    ok(E.fmt_euro(1234.5, "it") == "1.234,50 €" and E.fmt_euro(3.2, "en") == "€3.20", "euro in italiano e in inglese")

    # ---------------- 2) statistiche vere
    cfg_dir = tempfile.mkdtemp()
    media = Path(cfg_dir) / "media"
    media.mkdir()
    hass = HomeAssistant(cfg_dir)
    await hass.config.async_set_time_zone("Europe/Rome")
    hass.config.language = "it"
    hass.config.currency = "EUR"
    hass.config.media_dirs = {"local": str(media)}
    await hass.async_start()
    loader.async_setup(hass)
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    from homeassistant.helpers import recorder as recorder_helper
    recorder_helper.async_initialize_recorder(hass)
    assert await async_setup_component(hass, "recorder", {"recorder": {"db_url": f"sqlite:///{cfg_dir}/prova.db", "commit_interval": 0}})
    await hass.async_block_till_done()
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticMeanType, StatisticMetaData
    from homeassistant.components.recorder.statistics import async_import_statistics

    ORA = datetime(2026, 12, 10, 11, 0, tzinfo=TZ)
    DA = datetime(2025, 10, 1, 0, 0, tzinfo=TZ)
    AZZERA = datetime(2026, 5, 17, 3, 0, tzinfo=TZ)   # il contatore cambiato: lo stato riparte da 0
    righe_cnt, righe_mese, righe_pv, righe_exp = [], [], [], []
    stato, somma, sm, spv, sex, mese = 18234.0, 0.0, 0.0, 0.0, 0.0, 0.0
    t = DA
    attese: dict[tuple, float] = {}
    while t < ORA:
        v = kwh_ora(t)
        if t == AZZERA:
            stato = 0.0
        stato += v
        somma += v
        righe_cnt.append({"start": t, "state": stato, "sum": somma})
        if t.day == 1 and t.hour == 0:
            mese = 0.0
        mese += v
        righe_mese.append({"start": t, "state": mese, "max": mese, "mean": mese, "min": mese})
        pv = max(0.0, round(1.8 * (1 - abs(t.hour - 13) / 6), 4)) if 7 <= t.hour <= 19 else 0.0
        ex = round(pv * .4, 4)
        spv += pv
        sex += ex
        righe_pv.append({"start": t, "state": spv, "sum": spv})
        righe_exp.append({"start": t, "state": sex, "sum": sex})
        t = dt_util.as_local(dt_util.as_utc(t) + timedelta(hours=1)).astimezone(TZ)
    meta = lambda sid, nome: StatisticMetaData(has_mean=False, mean_type=StatisticMeanType.NONE, has_sum=True, name=nome, source="recorder",
                                               statistic_id=sid, unit_of_measurement="kWh", unit_class="energy")
    async_import_statistics(hass, meta("sensor.contatore_casa", "Contatore"), righe_cnt)
    async_import_statistics(hass, meta("sensor.fv_prodotta", "Prodotta"), righe_pv)
    async_import_statistics(hass, meta("sensor.rete_immessa", "Immessa"), righe_exp)
    mm = StatisticMetaData(has_mean=True, mean_type=StatisticMeanType.ARITHMETIC, has_sum=False, name="Energia del mese", source="recorder",
                           statistic_id="sensor.energia_mese", unit_of_measurement="kWh", unit_class="energy")
    async_import_statistics(hass, mm, righe_mese)
    # prezzo da un sensore: media 0,25 €/kWh
    pm = StatisticMetaData(has_mean=True, mean_type=StatisticMeanType.ARITHMETIC, has_sum=False, name="Prezzo", source="recorder",
                           statistic_id="sensor.prezzo_luce", unit_of_measurement="EUR/kWh", unit_class=None)
    async_import_statistics(hass, pm, [{"start": r["start"], "mean": .25, "min": .2, "max": .3} for r in righe_cnt[-24 * 70:]])
    await get_instance(hass).async_block_till_done()
    await hass.async_block_till_done()

    def a_mano(a, b):
        tot, F = 0.0, {1: 0.0, 2: 0.0, 3: 0.0}
        x = a
        while x < b:
            v = kwh_ora(x)
            tot += v
            F[E.fascia(x, {})] += v
            x = dt_util.as_local(dt_util.as_utc(x) + timedelta(hours=1)).astimezone(TZ)
        return tot, F

    hass.data[DOMAIN] = {"layout": {"energy": dict(CFG)}}
    fonti = {"cnt": ["sensor.contatore_casa"], "fasce": True}
    L = await E.periodi(hass, fonti, 13, ORA)
    ok(len(L) == 13 and L[0]["inizio"] == "2026-11-01" and L[0]["fine"] == "2026-12-01" and L[12]["inizio"] == "2025-11-01", f"13 periodi chiusi: {L[0]['inizio']} … {L[12]['inizio']}")
    k, F = a_mano(datetime(2026, 11, 1, tzinfo=TZ), datetime(2026, 12, 1, tzinfo=TZ))
    ok(vicino(L[0]["kwh"], k, 0.01), f"novembre 2026: {L[0]['kwh']:.2f} kWh (a mano {k:.2f})")
    ok(all(vicino(L[0]["F"][i], F[i], 0.01) for i in (1, 2, 3)), f"fasce di novembre: {L[0]['F']} (a mano {F})")
    ok(L[0]["copertura"] > 0.99, f"novembre completo ({L[0]['ore']} ore)")
    km, _ = a_mano(datetime(2026, 5, 1, tzinfo=TZ), datetime(2026, 6, 1, tzinfo=TZ))
    mag = next(p for p in L if p["inizio"] == "2026-05-01")
    ok(vicino(mag["kwh"], km, 0.01), f"maggio 2026 con il contatore azzerato il 17: {mag['kwh']:.2f} kWh (a mano {km:.2f})")
    ok(vicino(L[0]["costo"]["totale"], E.costo(CFG, k, .12)["totale"], 0.01), f"costo di novembre con tutte le voci: {L[0]['costo']['totale']:.2f} €")
    ok(L[0]["prezzo"] == .12 and L[0]["modo"] == "fisso", "prezzo fisso")
    # ora legale: marzo 2026 ha 743 ore, ottobre 745
    mar = next(p for p in L if p["inizio"] == "2026-03-01")
    ok(mar["ore"] == 743 and mar["copertura"] == 1, f"marzo con il cambio dell'ora: {mar['ore']} ore")
    # dal 15
    hass.data[DOMAIN]["layout"]["energy"] = {**CFG, "giornoBolletta": 15}
    L15 = await E.periodi(hass, fonti, 2, ORA)
    k15, _ = a_mano(datetime(2026, 10, 15, tzinfo=TZ), datetime(2026, 11, 15, tzinfo=TZ))
    ok(L15[0]["inizio"] == "2026-10-15" and vicino(L15[0]["kwh"], k15), f"periodo dal 15 ottobre al 14 novembre: {L15[0]['kwh']:.2f} kWh (a mano {k15:.2f})")
    ok(L15[0]["nome"] == "15 ottobre – 14 novembre 2026", f"nome «{L15[0]['nome']}»")
    # sensore «del mese» che si azzera il 1° (senza contatore)
    hass.data[DOMAIN]["layout"]["energy"] = dict(CFG)
    Lm = await E.periodi(hass, {"rst": ["sensor.energia_mese"], "per": "mese"}, 3, ORA)
    ok(vicino(Lm[0]["kwh"], k, 0.02), f"dal sensore «del mese»: novembre {Lm[0]['kwh']:.2f} kWh (a mano {k:.2f})")
    # prezzo dal sensore: media del periodo
    hass.states.async_set("sensor.prezzo_luce", "0.31")
    hass.data[DOMAIN]["layout"]["energy"] = {**CFG, "prezzoModo": "sensore", "prezzoSensore": "sensor.prezzo_luce"}
    Ls = await E.periodi(hass, fonti, 1, ORA)
    ok(vicino(Ls[0]["prezzo"], .25, 1e-3) and Ls[0]["modo"] == "sensore", f"prezzo dal sensore: media del periodo {Ls[0]['prezzo']} (non 0,31 di adesso)")
    # per fasce
    hass.data[DOMAIN]["layout"]["energy"] = {**CFG, "prezzoModo": "fasce", "prezzoF": {"f1": .15, "f2": .12, "f3": .09}}
    Lf = await E.periodi(hass, fonti, 1, ORA)
    ef = F[1] * .15 + F[2] * .12 + F[3] * .09
    ok(vicino(Lf[0]["costo"]["energia"], ef, 0.01), f"energia per fascia: {Lf[0]['costo']['energia']:.2f} € (a mano {ef:.2f})")
    # fotovoltaico
    hass.data[DOMAIN]["layout"]["energy"] = dict(CFG)
    Lp = await E.periodi(hass, {**fonti, "pv": ["sensor.fv_prodotta"], "exp": ["sensor.rete_immessa"], "vende": 0.05}, 1, ORA)
    S = Lp[0].get("sole") or {}
    ok(S and vicino(S["auto"], S["pv"] - S["exp"]) and vicino(S["risparmio"], S["auto"] * (.12 + .048) * 1.1, 0.02) and vicino(S["ricavo"], S["exp"] * .05, 0.02),
       f"fotovoltaico: prodotta {S.get('pv')} immessa {S.get('exp')} autoconsumata {S.get('auto')} risparmio {S.get('risparmio')} € ricavo {S.get('ricavo')} €")

    # ---------------- 3) resoconto
    ricevuti = []

    async def notifica(call):
        ricevuti.append((call.service, dict(call.data)))

    for s in ("mobile_app_telefono", "mail_casa"):
        hass.services.async_register("notify", s, notifica)
    from homeassistant.components.notify.legacy import NOTIFY_SERVICES
    hass.data[NOTIFY_SERVICES] = {"smtp": [SimpleNamespace(_service_name="mail_casa", registered_targets={})]}
    await E.async_setup_energia(hass)
    lay = {**CFG, "fonti": {**fonti, "pv": ["sensor.fv_prodotta"], "exp": ["sensor.rete_immessa"]}}
    hass.data[DOMAIN]["layout"]["energy"] = lay
    r = await E.controlla(hass, datetime(2026, 12, 1, 9, tzinfo=TZ))
    ok(r is None and not ricevuti, "senza destinatario il resoconto è spento")
    lay["resoconto"] = {"a": ["svc:mobile_app_telefono", "svc:mail_casa"]}
    r = await E.controlla(hass, datetime(2026, 12, 1, 7, 59, tzinfo=TZ))
    ok(r is None and not ricevuti, "prima delle 8:00 non parte")
    r = await E.controlla(hass, datetime(2026, 12, 1, 8, 0, 5, tzinfo=TZ))
    ok(r and len(ricevuti) == 2, f"alle 8:00 del 1° dicembre parte a tutti e due: {[x[0] for x in ricevuti]}")
    tel = dict(ricevuti)["mobile_app_telefono"]
    print("   titolo:", tel["title"])
    print("   " + tel["message"].replace("\n", "\n   "))
    ok(tel["title"] == "⚡ Energia di novembre 2026" and "Consumo" in tel["message"] and "rispetto a ottobre 2026" in tel["message"]
       and "rispetto a novembre 2025" in tel["message"] and "F1" in tel["message"] and "Prodotta" in tel["message"], "il testo ha consumo, costo, confronti, fasce e fotovoltaico")
    ok("data" not in tel, "al telefono niente HTML")
    ml = dict(ricevuti)["mail_casa"]
    ok("<table" in ml.get("data", {}).get("html", ""), "alla mail SMTP la tabellina HTML")
    r = await E.controlla(hass, datetime(2026, 12, 1, 9, tzinfo=TZ))
    ok(r is None and len(ricevuti) == 2, "una volta sola per periodo")
    ok(hass.data[DOMAIN]["resoconto_store"] and "2026-11-01" in hass.data[DOMAIN]["resoconto"]["inviati"], "l'invio è ricordato")
    r = await E.controlla(hass, datetime(2026, 12, 5, 9, tzinfo=TZ))
    ok(r is None, "oltre 3 giorni dopo la chiusura non recupera")
    # Energy Report: spento finché non lo accendi
    hass.data[DOMAIN]["resoconto"]["inviati"] = []
    vero = E.energy_report
    E.energy_report = lambda h: True
    r = await E.controlla(hass, datetime(2026, 12, 2, 9, tzinfo=TZ))
    ok(r is None and len(ricevuti) == 2, "con Energy Report installato parte spento")
    lay["resoconto"]["on"] = True
    r = await E.controlla(hass, datetime(2026, 12, 2, 9, tzinfo=TZ))
    ok(r and len(ricevuti) == 4, "acceso a mano parte lo stesso (recupero il giorno dopo)")
    E.energy_report = vero
    # destinatario sparito: errore chiaro, gli altri arrivano
    rr = await E.manda(hass, ["svc:non_esiste", "svc:mobile_app_telefono"], datetime(2026, 12, 2, 9, tzinfo=TZ))
    ok(rr["inviati"] == ["svc:mobile_app_telefono"] and rr["errori"] and rr["errori"][0]["a"] == "svc:non_esiste", "un destinatario sparito non ferma gli altri")
    D = E.destinatari(hass)
    ok(any(d["id"] == "svc:mail_casa" and d["smtp"] for d in D) and any(d["id"] == "svc:mobile_app_telefono" and not d["smtp"] for d in D), "elenco dei destinatari con la mail SMTP segnata")
    # comandi: mesi passati
    cn = Conn()
    E.ws_energia_mesi(hass, cn, {"id": 1, "type": "x", "fonti": fonti, "n": 12})
    await attendi(cn)
    ok(cn.risultati and len(cn.risultati[-1]["periodi"]) == 12, "nduja_dashboard/energia_mesi: 12 periodi")

    # ---------------- 4) bolletta letta dall'IA
    # gli stessi controlli di homeassistant/components/ai_task/__init__.py (STRUCTURE_FIELD_SCHEMA e _validate_structure_fields),
    # rifatti qui per non dover installare tutte le dipendenze di ai_task
    import voluptuous as vol
    from homeassistant.helpers import selector
    campo = vol.Schema({vol.Optional("description"): str, vol.Optional("required"): bool, vol.Required("selector"): selector.validate_selector})
    try:
        S = vol.Schema({str: campo})(E.struttura())
        vol.Schema({vol.Optional(k): selector.selector(v["selector"]) for k, v in S.items()}, extra=vol.PREVENT_EXTRA)({"prezzo_energia": 0.12, "inizio_periodo": "2026-10-01", "consumi_stimati": True})
        ok(True, f"la struttura ({len(E.struttura())} campi) passa i controlli di ai_task")
    except vol.Invalid as err:
        ok(False, f"struttura rifiutata: {err}")
    viste = []
    risposta = {"data": {"prezzo_energia": 0.1189, "rete_oneri": 0.0471, "quota_fissa_mese": 10.8, "quota_potenza_kw_mese": 1.95, "potenza_impegnata_kw": 6,
                         "accise": 0.0227, "iva_pct": 10, "giorno_inizio": 1, "kwh_fatturati": 312, "totale_euro": 86.4, "inizio_periodo": "2026-10-01",
                         "consumi_stimati": False, "codice_fiscale": "RSSMRA80A01H501U", "pod": "IT001E12345678", "nome": "Mario Rossi", "iva_pct_x": 3,
                         "accise_bis": "x", "mesi_periodo": 1}}

    async def genera(call):
        att = call.data["attachments"][0]
        rel = att["media_content_id"].split("media-source://media_source/local/", 1)[1]
        p = media / rel
        viste.append({"esiste": p.is_file(), "tipo": att["media_content_type"], "struttura": "structure" in call.data, "p": p})
        if risposta.get("errore"):
            raise HomeAssistantError(risposta["errore"])
        return risposta

    hass.services.async_register("ai_task", "generate_data", genera, supports_response=SupportsResponse.ONLY)
    hass.states.async_set("ai_task.ia_finta", "unknown", {"supported_features": 3})
    PDF = b"%PDF-1.4\n" + b"x" * 2000
    cn = Conn()
    E.ws_bolletta_ia(hass, cn, {"id": 2, "type": "x", "entity_id": "ai_task.ia_finta", "file": base64.b64encode(PDF).decode()})
    await attendi(cn)
    v = (cn.risultati[-1] or {}).get("valori", {}) if cn.risultati else {}
    ok(viste and viste[-1]["esiste"] and viste[-1]["tipo"] == "application/pdf" and viste[-1]["struttura"], "il PDF arriva all'IA come allegato dei media, con la struttura")
    ok(not viste[-1]["p"].exists(), "dopo la risposta il file non c'è più")
    ok(v.get("prezzo_energia") == 0.1189 and v.get("kwh_fatturati") == 312 and v.get("inizio_periodo") == "2026-10-01", f"valori letti: {sorted(v)}")
    ok(not any(k in v for k in ("codice_fiscale", "pod", "nome", "iva_pct_x", "accise_bis")), "codice fiscale, POD, nome e campi inventati non escono")
    risposta["errore"] = "Unsupported file type: application/pdf"
    cn = Conn()
    E.ws_bolletta_ia(hass, cn, {"id": 3, "type": "x", "entity_id": "ai_task.ia_finta", "file": base64.b64encode(PDF).decode()})
    await attendi(cn)
    ok(cn.errori and cn.errori[-1][0] == "ia" and not viste[-1]["p"].exists(), f"IA che non legge i PDF: errore «{cn.errori[-1][1] if cn.errori else ''}» e file cancellato")
    cn = Conn()
    E.ws_bolletta_ia(hass, cn, {"id": 4, "type": "x", "entity_id": "ai_task.ia_finta", "file": base64.b64encode(b"GIF89a....").decode()})
    await attendi(cn)
    ok(cn.errori and cn.errori[-1][0] == "invalid_format", "un GIF o un file qualsiasi è rifiutato")
    cn = Conn(admin=False)
    from homeassistant.exceptions import Unauthorized
    try:
        E.ws_bolletta_ia(hass, cn, {"id": 5, "type": "x", "entity_id": "ai_task.ia_finta", "file": base64.b64encode(PDF).decode()})
        no = False
    except Unauthorized:
        no = True
    ok(no and not cn.risultati, "chi non è amministratore non può (Unauthorized)")
    ok(not any(media.rglob("bolletta-*")), "nei media non resta nessuna bolletta")

    await E.async_remove_energia(hass)
    await hass.async_stop()
    print("\nTUTTO BENE" if not falliti else f"\n{falliti} PROVE FALLITE")
    sys.exit(1 if falliti else 0)


asyncio.run(main())
