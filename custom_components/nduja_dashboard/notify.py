"""Un'entità notify per ogni telefono con l'app «Nduja Casa» (0.8.33.1, app_notifiche.py).

notify.nduja_<nome del telefono>: si usa in qualsiasi automazione con l'azione notify.send_message (messaggio e titolo).
Le entità compaiono quando un telefono si registra e spariscono (anche dal registro) quando il telefono si toglie o l'app
viene cancellata dal telefono. Senza app installata non c'è nessuna entità.
"""
from __future__ import annotations

from typing import Any

from homeassistant.components.notify import NotifyEntity, NotifyEntityFeature
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .app_notifiche import SEGNALE, invia, telefoni


def _uid(entry: ConfigEntry, pid: str) -> str:
    return f"{entry.entry_id}_app_{pid}"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    # entità rimaste nel registro di telefoni che non ci sono più (tolti mentre l'integrazione era spenta)
    reg = er.async_get(hass)
    for e in er.async_entries_for_config_entry(reg, entry.entry_id):
        if e.domain == "notify" and "_app_" in e.unique_id and e.unique_id.rsplit("_app_", 1)[1] not in telefoni(hass):
            reg.async_remove(e.entity_id)

    entita: dict[str, TelefonoNduja] = {}

    @callback
    def aggiungi(pid: str) -> None:
        if pid in entita or pid not in telefoni(hass):
            return
        entita[pid] = TelefonoNduja(entry, pid, telefoni(hass)[pid].get("nome") or "iPhone")
        async_add_entities([entita[pid]])

    @callback
    def cambiato(cosa: str, pid: str) -> None:
        if cosa == "nuovo":
            aggiungi(pid)
        elif cosa == "tolto" and (ent := entita.pop(pid, None)) is not None:
            if ent.entity_id and reg.async_get(ent.entity_id):
                reg.async_remove(ent.entity_id)   # toglie anche l'entità in funzione
            else:
                hass.async_create_task(ent.async_remove(force_remove=True))
        elif cosa == "cambiato" and (ent := entita.get(pid)) is not None and ent.hass is not None:
            ent.async_write_ha_state()

    for pid in list(telefoni(hass)):
        aggiungi(pid)
    entry.async_on_unload(async_dispatcher_connect(hass, SEGNALE, cambiato))


class TelefonoNduja(NotifyEntity):
    """Un iPhone con l'app «Nduja Casa»."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_icon = "mdi:cellphone-message"
    _attr_supported_features = NotifyEntityFeature.TITLE

    def __init__(self, entry: ConfigEntry, pid: str, nome: str) -> None:
        self._pid = pid
        self._attr_unique_id = _uid(entry, pid)
        self._attr_name = f"'Nduja · {nome}"   # dà il nome all'entità: notify.nduja_<nome del telefono>

    @property
    def _tel(self) -> dict[str, Any]:
        return (telefoni(self.hass).get(self._pid) or {}) if self.hass else {}

    @property
    def available(self) -> bool:
        return bool(self._tel)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        t = self._tel
        a = {"telefono": t.get("nome"), "modello": t.get("modello"), "versione_app": t.get("versione"), "id_telefono": self._pid}
        if isinstance(t.get("ultimo"), dict):
            a["ultimo_invio"] = t["ultimo"].get("quando")
            a["ultimo_esito"] = t["ultimo"].get("esito")
        return a

    async def async_send_message(self, message: str, title: str | None = None) -> None:
        await invia(self.hass, self._pid, title or "'Nduja", message, tipo="messaggi")

