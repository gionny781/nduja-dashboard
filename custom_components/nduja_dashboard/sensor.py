"""Sensore «'Nduja · riassunto della casa» (0.7.67): il riassunto della scheda ✨ come entità di Home Assistant.

Il testo sta nei dati della casa (sezione «riassunto», riassunto.py e la plancia); questo sensore lo mostra:
stato = quando è stato scritto (timestamp), attributo «testo» = il riassunto intero (anche oltre i 255 caratteri dello stato).
Così si può usare anche nelle proprie automazioni, per esempio per farlo leggere a una cassa la mattina.
"""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import DOMAIN

SEZ = "riassunto"
EVENT_CASA = f"{DOMAIN}_casa_updated"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    async_add_entities([RiassuntoSensor(entry)])


class RiassuntoSensor(SensorEntity):
    """Il riassunto della casa: stato = ora dell'ultimo testo, attributo testo = il riassunto."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_name = "'Nduja · riassunto della casa"
    _attr_icon = "mdi:creation"
    _attr_device_class = SensorDeviceClass.TIMESTAMP
    _unrecorded_attributes = frozenset({"testo", "errore"})   # testi lunghi: non servono nella cronologia

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_riassunto"
        self.entity_id = "sensor.nduja_riassunto"

    def _dati(self) -> dict[str, Any]:
        s = self.hass.data.get(DOMAIN, {}).get("casa", {}).get(SEZ) or {}
        d = s.get("dati")
        return d if isinstance(d, dict) else {}

    @property
    def native_value(self):
        q = self._dati().get("quando")
        return dt_util.parse_datetime(q) if isinstance(q, str) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        d = self._dati()
        a: dict[str, Any] = {"testo": str(d.get("testo") or "")}
        if isinstance(d.get("errore"), dict):
            a["errore"] = str(d["errore"].get("msg") or "")
        return a

    async def async_added_to_hass(self) -> None:
        @callback
        def cambiato(event: Event) -> None:
            if event.data.get("sezione") == SEZ:
                self.async_write_ha_state()

        self.async_on_remove(self.hass.bus.async_listen(EVENT_CASA, cambiato))
