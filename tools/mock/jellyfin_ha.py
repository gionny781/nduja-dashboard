"""Prova del backend di «🎬 Film e TV» (0.8.16, jellyfin.py) con il pacchetto Home Assistant vero e il finto Jellyfin.

Prova: info (conteggi, generi, TV), catalogo a pagine con filtri e ordine, «Continua a guardare», «Aggiunti di recente», scheda,
episodi con il prossimo da vedere, canali TV, immagini con indirizzi firmati (uguali alla seconda richiesta, mai la chiave nel testo),
la vista delle immagini (PNG sì, id strani no), e gli errori: Jellyfin spento, chiave scaduta (401), integrazione mancante,
integrazione fatta in modo diverso (niente runtime_data) → messaggio chiaro, niente eccezioni.
Serve il pacchetto homeassistant:  python3 -m venv /tmp/hav && /tmp/hav/bin/pip install homeassistant
Uso (dalla radice del repo): /tmp/hav/bin/python tools/mock/jellyfin_ha.py
"""
import asyncio, os, socket, subprocess, sys, tempfile, time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant

RADICE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RADICE))
from custom_components.nduja_dashboard import jellyfin as J

UTENTE = "u" * 32
falliti = 0
def ok(c, m):
    global falliti
    falliti += (not c); print(("✓ " if c else "✗ ") + m)

def porta():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

def voce(url, token="finto", rotta=False, eid="voce1"):
    rd = None if rotta else SimpleNamespace(api_client=SimpleNamespace(config=SimpleNamespace(data={"auth.server": url, "auth.token": token, "auth.user_id": UTENTE})),
                                             user_id=UTENTE, server_id="srv1", server_name="Jellyfin di prova")
    return SimpleNamespace(entry_id=eid, title="Jellyfin di casa", data={"url": url}, state=ConfigEntryState.LOADED, runtime_data=rd)

class Conn:
    refresh_token_id = "tok-prova"
    def __init__(self): self.out = []
    def send_result(self, i, r=None): self.out.append(("ok", r))
    def send_error(self, i, code, msg): self.out.append(("err", code, msg))

async def ws(hass, cmd, msg):
    c = Conn()
    await cmd.__wrapped__(hass, c, {"id": 1, **msg}) if hasattr(cmd, "__wrapped__") else await cmd(hass, c, {"id": 1, **msg})
    return c.out[-1]

async def main():
    p = porta(); url = f"http://127.0.0.1:{p}"
    srv = subprocess.Popen([sys.executable, str(RADICE / "tools/mock/jellyfin_finto.py"), str(p)], env={**os.environ, "JF_SOLO_VIDEO": "1"}, stdout=subprocess.DEVNULL)
    time.sleep(1.2)
    hass = HomeAssistant(tempfile.mkdtemp())
    L = [voce(url)]
    import aiohttp
    sess = aiohttp.ClientSession()   # in questa prova Home Assistant non ha la rete configurata: la sessione condivisa la sostituisco
    J.async_get_clientsession = lambda h: sess
    hass.config_entries = SimpleNamespace(async_entries=lambda d=None, **k: L if d == "jellyfin" else [])
    try:
        if True:
            # comandi registrati come Home Assistant vuole (schema compreso)
            for c in (J.ws_jf_info, J.ws_jf_items, J.ws_jf_item, J.ws_jf_episodi, J.ws_jf_tv):
                ok(hasattr(c, "_ws_command") and hasattr(c, "_ws_schema"), f"comando {c._ws_command} con schema")
            r = await ws(hass, J.ws_jf_info, {})
            ok(r[0] == "ok", "jf_info risponde " + str(r[1:])[:300]); I = r[1]
            ok(I["film"] == 16 and I["serie"] == 3, f"conta film e serie ({I['film']}, {I['serie']})")
            ok(I["tv"] is True and I["canali"] == 6, "TV in diretta con 6 canali")
            ok("Commedia" in I["generi"] and I["web"] == url and I["voce"] == "voce1", "generi, indirizzo per il browser, voce")
            ok("finto" not in str(I), "nessuna chiave nella risposta di jf_info")
            sch = J.ws_jf_items._ws_schema
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "limite": 5}))
            ok(r[0] == "ok" and r[1]["totale"] == 19 and len(r[1]["items"]) == 5, "catalogo a pagine: 19 titoli, pagina da 5")
            it0 = r[1]["items"][0]
            ok(it0["nome"] == "Film di prova 01" and it0["tipo"] == "film" and it0["img"].startswith("/api/nduja_dashboard/jf_img/voce1/"), "primo titolo con locandina firmata")
            ok("authSig=" in it0["img"] and "finto" not in it0["img"], "indirizzo firmato, senza chiave di Jellyfin")
            r2 = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "limite": 5}))
            ok(r2[1]["items"][0]["img"] == it0["img"], "lo stesso indirizzo firmato alla seconda richiesta (cache del browser)")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "tipo": "serie"}))
            ok(r[1]["totale"] == 3 and all(x["tipo"] == "serie" for x in r[1]["items"]), "filtro Serie TV")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "genere": "Commedia", "tipo": "film"}))
            ok(r[1]["totale"] > 0 and all("Commedia" in x["generi"] for x in r[1]["items"]), f"filtro per genere ({r[1]['totale']})")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "cerca": "prova 1"}))
            ok(r[1]["totale"] == 8, f"ricerca per titolo ({r[1]['totale']})")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "inizio": 15, "limite": 10}))
            ok(len(r[1]["items"]) == 4 and r[1]["inizio"] == 15, "seconda pagina")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "sezione": "riprendi"}))
            R = r[1]["items"]; ok(len(R) == 3 and R[0]["vista"] == 37.5 and R[0]["posizione"] == 40, "continua a guardare: film al 37,5% (40 min)")
            ok(any(x["tipo"] == "episodio" and x.get("serie") and x.get("largo") for x in R), "continua a guardare: episodi con serie e immagine larga")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "sezione": "recenti", "limite": 16}))
            ok(len(r[1]["items"]) == 16, "aggiunti di recente")
            try:
                sch({"id": 1, "type": "nduja_dashboard/jf_items", "ordine": "rm -rf"}); ok(False, "ordine strano rifiutato")
            except Exception: ok(True, "ordine strano rifiutato dallo schema")
            r = await ws(hass, J.ws_jf_item, {"item": "0" * 29 + "101"})
            ok(r[0] == "ok" and r[1]["trama"] == "Trama inventata numero 2." and r[1]["sfondo"] and r[1]["eta"] == "VM14", "scheda del film: trama, sfondo, età")
            r = await ws(hass, J.ws_jf_item, {"item": "f" * 32})
            ok(r[0] == "err" and r[1] == "jf_nontrovato", "titolo che non c'è: jf_nontrovato")
            try:
                J.ws_jf_item._ws_schema({"id": 1, "type": "nduja_dashboard/jf_item", "item": "../etc"}); ok(False, "id strano rifiutato")
            except Exception: ok(True, "id strano rifiutato dallo schema")
            r = await ws(hass, J.ws_jf_episodi, {"item": "0" * 29 + "201"})
            E = r[1]; ok(r[0] == "ok" and len(E["stagioni"]) == 2 and E["totale"] == 6, "episodi: 2 stagioni, 6 episodi")
            ok(E["prossimo"] == "0" * 28 + "3071", f"prossimo da vedere ({E['prossimo']})")
            r = await ws(hass, J.ws_jf_tv, {})
            C = r[1]["canali"]; ok(len(C) == 6 and C[0]["prog"]["nome"] == "Programma 1" and C[0]["logo"], "canali con programma in onda e logo")
            # immagini: la vista
            view = J.JfImgView(hass)
            class Req:
                def __init__(s, q): s.query = q
            ri = await view.get(Req({"tag": "t" + "0" * 3 + "101", "w": "300"}), "voce1", "0" * 29 + "101", "Primary")
            ok(ri.status == 200 and ri.content_type == "image/png" and ri.body[:4] == b"\x89PNG", "la vista dà la locandina PNG")
            ok("immutable" in ri.headers.get("Cache-Control", ""), "cache lunga con il tag")
            ri = await view.get(Req({}), "voce1", "../../x", "Primary"); ok(ri.status == 404, "id strano: 404")
            ri = await view.get(Req({}), "voce1", "0" * 29 + "101", "Banner"); ok(ri.status == 404, "tipo d'immagine strano: 404")
            ri = await view.get(Req({}), "altra", "0" * 29 + "101", "Primary"); ok(ri.status == 404, "voce che non c'è: 404")
            ri = await view.get(Req({}), "voce1", "0" * 29 + "201", "Thumb"); ok(ri.status == 404, "immagine che Jellyfin non ha: 404")
            # errori
            L[:] = [voce(url, token="scaduto")]
            r = await ws(hass, J.ws_jf_info, {}); ok(r[0] == "err" and r[1] == "jf_accesso" and "riconfigura" in r[2], "chiave scaduta: jf_accesso con messaggio chiaro")
            L[:] = [voce(url, rotta=True)]
            r = await ws(hass, J.ws_jf_info, {}); ok(r[0] == "err" and r[1] == "jf_struttura", "integrazione fatta in modo diverso: jf_struttura")
            L[:] = []
            r = await ws(hass, J.ws_jf_info, {}); ok(r[0] == "err" and r[1] == "jf_manca", "senza Jellyfin: jf_manca")
            L[:] = [voce(url), voce(url, eid="voce2")]
            hass.data.setdefault(J.DOMAIN, {})["layout"] = {"jfVoce": "voce2"}
            r = await ws(hass, J.ws_jf_info, {}); ok(r[1]["voce"] == "voce2" and len(r[1]["voci"]) == 2, "due installazioni: quella scelta in ✏️")
            hass.data[J.DOMAIN]["layout"] = {}
            # un Jellyfin futuro senza le vie /Users/<utente>/…: ripiego sulle vie nuove
            p2 = porta(); url2 = f"http://127.0.0.1:{p2}"
            srv2 = subprocess.Popen([sys.executable, str(RADICE / "tools/mock/jellyfin_finto.py"), str(p2)], env={**os.environ, "JF_SOLO_VIDEO": "1", "JF_NUOVO": "1"}, stdout=subprocess.DEVNULL)
            time.sleep(1.2); L[:] = [voce(url2)]
            r = await ws(hass, J.ws_jf_info, {}); ok(r[0] == "ok" and r[1]["film"] == 16, "Jellyfin senza le vie vecchie: info con le vie nuove")
            r = await ws(hass, J.ws_jf_items, sch({"id": 1, "type": "nduja_dashboard/jf_items", "sezione": "riprendi"})); ok(r[0] == "ok" and len(r[1]["items"]) == 3, "…e continua a guardare")
            r = await ws(hass, J.ws_jf_item, {"item": "0" * 29 + "101"}); ok(r[0] == "ok" and r[1]["nome"] == "Film di prova 02", "…e la scheda")
            srv2.terminate(); srv2.wait(); L[:] = [voce(url)]
            srv.terminate(); srv.wait()
            L[:] = [voce(url)]
            r = await ws(hass, J.ws_jf_info, {}); ok(r[0] == "err" and r[1] == "jf_spento", "Jellyfin spento: jf_spento")
            ri = await view.get(Req({}), "voce1", "0" * 29 + "101", "Primary"); ok(ri.status == 502, "immagine con Jellyfin spento: 502")
    finally:
        if srv.poll() is None: srv.terminate()
        await sess.close()
        await hass.async_stop(force=True)
    print("\nFALLITI:", falliti); sys.exit(1 if falliti else 0)

asyncio.run(main())
