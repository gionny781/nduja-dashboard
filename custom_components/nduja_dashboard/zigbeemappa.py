"""🕸️ Mappa della rete Zigbee2MQTT per la pagina Rete (0.8.29, #44).

Zigbee2MQTT dà la mappa della rete (chi è collegato a chi, con il segnale) solo via MQTT: si chiede su
«<base>/bridge/request/networkmap» con {"type": "raw", "routes": false} e la risposta arriva su
«<base>/bridge/response/networkmap». Il browser non parla MQTT, quindi lo fa questo file:

  nduja_dashboard/zigbee_mappa {base?: str, aggiorna?: bool}
    - senza «aggiorna»: l'ultima mappa ricevuta (o null), da tutti gli utenti;
    - con «aggiorna» (solo amministratori): chiede la mappa a Zigbee2MQTT e aspetta la risposta (fino a 3 minuti:
      Zigbee2MQTT interroga ogni router, con una rete grande ci mette un po').

La mappa resta in memoria (non si salva): dopo un riavvio di Home Assistant si chiede di nuovo con «Aggiorna mappa».
Si ascolta anche la risposta chiesta da altri (per esempio dal frontend di Zigbee2MQTT): così la mappa si aggiorna da sola.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN

ATTESA = 180
BASE = vol.All(str, vol.Match(r"^[A-Za-z0-9_\-/]{1,64}$"))


def _dati(hass: HomeAssistant) -> dict:
    return hass.data.setdefault(DOMAIN, {}).setdefault("zbmappa", {"mappe": {}, "ascolto": {}, "attese": {}})


def _compatta(payload: Any) -> dict | None:
    """Solo quello che serve alla plancia: nodi (ieee, nome, tipo) e collegamenti (da, a, segnale, parentela)."""
    try:
        d = json.loads(payload) if isinstance(payload, (str, bytes, bytearray)) else payload
    except (ValueError, TypeError):
        return None
    if not isinstance(d, dict) or d.get("status") not in (None, "ok"):
        return {"errore": str((d or {}).get("error") or "errore")[:200]} if isinstance(d, dict) else None
    v = (d.get("data") or {}).get("value") if isinstance(d.get("data"), dict) else None
    if not isinstance(v, dict):
        return None
    nodi = []
    for n in v.get("nodes") or []:
        if not isinstance(n, dict) or not n.get("ieeeAddr"):
            continue
        nodi.append({"ieee": str(n["ieeeAddr"]), "nome": str(n.get("friendlyName") or n["ieeeAddr"])[:80], "tipo": str(n.get("type") or ""),
                     "nwk": n.get("networkAddress"), "visto": n.get("lastSeen"), "ko": bool(n.get("failed"))})
    link = []
    for l in v.get("links") or []:
        if not isinstance(l, dict):
            continue
        s = l.get("sourceIeeeAddr") or (l.get("source") or {}).get("ieeeAddr")
        t = l.get("targetIeeeAddr") or (l.get("target") or {}).get("ieeeAddr")
        if not s or not t:
            continue
        q = l.get("linkquality", l.get("lqi"))
        link.append({"s": str(s), "t": str(t), "lqi": q if isinstance(q, (int, float)) else None, "rel": l.get("relationship"), "depth": l.get("depth")})
    return {"nodi": nodi, "link": link, "quando": time.time()}


async def _ascolta(hass: HomeAssistant, base: str) -> bool:
    """Sottoscrizione alla risposta (una volta per base)."""
    D = _dati(hass)
    if base in D["ascolto"]:
        return True
    if "mqtt" not in hass.config.components:
        return False
    from homeassistant.components import mqtt  # solo se c'è MQTT

    @callback
    def arrivata(msg) -> None:
        m = _compatta(msg.payload)
        if m is None:
            return
        if "errore" not in m:
            D["mappe"][base] = m
        for f in D["attese"].pop(base, []):
            if not f.done():
                f.set_result(m)

    D["ascolto"][base] = await mqtt.async_subscribe(hass, f"{base}/bridge/response/networkmap", arrivata)
    return True


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/zigbee_mappa", vol.Optional("base", default="zigbee2mqtt"): BASE,
                                  vol.Optional("aggiorna", default=False): bool})
@websocket_api.async_response
async def ws_zigbee_mappa(hass: HomeAssistant, connection, msg) -> None:
    base = re.sub(r"/+$", "", msg["base"])
    try:
        attivo = await _ascolta(hass, base)
    except Exception as e:  # noqa: BLE001 — MQTT non pronto o rifiutato: la plancia mostra un solo livello
        connection.send_result(msg["id"], {"mqtt": False, "errore": str(e)[:200], "mappa": None})
        return
    if not attivo:
        connection.send_result(msg["id"], {"mqtt": False, "mappa": None})
        return
    D = _dati(hass)
    if not msg["aggiorna"]:
        connection.send_result(msg["id"], {"mqtt": True, "mappa": D["mappe"].get(base), "inCorso": bool(D["attese"].get(base))})
        return
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Solo gli amministratori")
        return
    from homeassistant.components import mqtt
    fut = hass.loop.create_future()
    gia = bool(D["attese"].get(base))
    D["attese"].setdefault(base, []).append(fut)
    if not gia:   # una sola richiesta alla volta: chi chiede mentre è già in corso aspetta la stessa risposta
        await mqtt.async_publish(hass, f"{base}/bridge/request/networkmap", json.dumps({"type": "raw", "routes": False}))
    try:
        m = await asyncio.wait_for(fut, ATTESA)
    except asyncio.TimeoutError:
        L = D["attese"].get(base) or []
        if fut in L:
            L.remove(fut)
        if not L:
            D["attese"].pop(base, None)
        connection.send_result(msg["id"], {"mqtt": True, "scaduto": True, "mappa": D["mappe"].get(base)})
        return
    connection.send_result(msg["id"], {"mqtt": True, "mappa": D["mappe"].get(base), "errore": m.get("errore") if isinstance(m, dict) else None})


async def async_setup_zigbeemappa(hass: HomeAssistant) -> None:
    D = _dati(hass)
    if not D.get("comandi"):
        D["comandi"] = True
        websocket_api.async_register_command(hass, ws_zigbee_mappa)


def async_unload_zigbeemappa(hass: HomeAssistant) -> None:
    D = _dati(hass)
    for u in D["ascolto"].values():
        try:
            u()
        except Exception:  # noqa: BLE001
            pass
    D["ascolto"].clear()
