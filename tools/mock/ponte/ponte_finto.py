"""Ponte delle notifiche finto (0.8.33.1): risponde come il ponte vero, senza Apple.

    python3 tools/mock/ponte/ponte_finto.py 8799

POST /invia con lo stesso corpo del ponte vero ({token, titolo, testo, pagina, suono, gruppo, critico}):
- token che inizia con «dead» → 410 (app tolta dal telefono);
- token che inizia con «bad»  → 502 {"errore": "BadDeviceToken"};
- token che inizia con «ba5e» → 502 in testo (come Netlify quando la funzione si blocca);
- token che inizia con «fa11» → 500 {"errore": "chiave Apple non valida: …"} (variabili del ponte sbagliate);
- altrimenti 200 {"ok": true}.
Ogni richiesta arrivata resta in RICEVUTE (e si stampa), così le prove controllano cosa ha mandato Home Assistant.
"""
from __future__ import annotations

import re
import sys

from aiohttp import web

RICEVUTE: list[dict] = []


async def invia(req: web.Request) -> web.Response:
    if req.method != "POST":
        return web.Response(text="'Nduja · ponte delle notifiche (finto)")
    try:
        b = await req.json()
    except ValueError:
        return web.json_response({"errore": "JSON non valido"}, status=400)
    RICEVUTE.append(b)
    print("ponte finto:", b, flush=True)
    token = str(b.get("token") or "")
    if not re.fullmatch(r"[0-9a-f]{64,200}", token, re.I):
        return web.json_response({"errore": "token non valido"}, status=400)
    if token.startswith("dead"):
        return web.json_response({"ok": False, "stato": 410, "errore": "Unregistered"}, status=410)
    if token.startswith("ba5e"):
        return web.Response(text="error decoding lambda response: Function invocation failed", status=502)
    if token.startswith("fa11"):
        return web.json_response({"ok": False, "stato": 0, "errore": "chiave Apple non valida: APNS_KEY_P8 non è il contenuto del file .p8 (ricopialo tutto)"}, status=500)
    if token.startswith("bad"):
        return web.json_response({"ok": False, "stato": 400, "errore": "BadDeviceToken"}, status=502)
    return web.json_response({"ok": True, "stato": 200})


def app() -> web.Application:
    a = web.Application()
    a.router.add_route("*", "/invia", invia)
    return a


if __name__ == "__main__":
    web.run_app(app(), host="127.0.0.1", port=int(sys.argv[1]) if len(sys.argv) > 1 else 8799)
