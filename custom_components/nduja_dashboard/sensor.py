"""Sensori di 'Nduja Dashboard.

Sensore «'Nduja · riassunto della casa» (0.7.67): il riassunto della scheda ✨ come entità di Home Assistant.

Il testo sta nei dati della casa (sezione «riassunto», riassunto.py e la plancia); questo sensore lo mostra:
stato = quando è stato scritto (timestamp), attributo «testo» = il riassunto intero (anche oltre i 255 caratteri dello stato).
Così si può usare anche nelle proprie automazioni, per esempio per farlo leggere a una cassa la mattina.

Sensore «'Nduja · distacco carichi» (0.8.3): quante prese ha staccato il distacco automatico (distacco.py) e quali, in ordine,
con il loro consumo. Lo leggono l'automazione «'Nduja · distacco carichi» (per riattaccarle in ordine inverso) e la plancia.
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
SEZ_DISTACCO = "distacco"
EVENT_CASA = f"{DOMAIN}_casa_updated"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    async_add_entities([RiassuntoSensor(entry), DistaccoSensor(entry)])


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


class DistaccoSensor(SensorEntity):
    """Prese staccate dal distacco automatico: stato = quante, attributi = quali (in ordine di stacco) e quanto consumavano."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_name = "'Nduja · distacco carichi"
    _attr_icon = "mdi:transmission-tower-off"
    _attr_native_unit_of_measurement = None
    _unrecorded_attributes = frozenset({"staccati", "carichi", "ultimo", "ultimo_w", "ultimo_avvisato"})

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_distacco"
        self.entity_id = "sensor.nduja_distacco_carichi"

    def _staccati(self) -> list[dict[str, Any]]:
        s = self.hass.data.get(DOMAIN, {}).get("casa", {}).get(SEZ_DISTACCO) or {}
        d = s.get("dati") if isinstance(s.get("dati"), dict) else {}
        return [x for x in d.get("staccati", []) if isinstance(x, dict) and isinstance(x.get("id"), str)]

    @property
    def native_value(self) -> int:
        return len(self._staccati())

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        st = self._staccati()
        w = lambda x: round(float(x["w"])) if isinstance(x.get("w"), (int, float)) else 0   # noqa: E731
        ultimo = st[-1] if st else {}
        return {
            "staccati": [x["id"] for x in st],
            "carichi": {x["id"]: w(x) for x in st},
            "ultimo": ultimo.get("id"),
            "ultimo_w": w(ultimo) if ultimo else 0,
            "ultimo_avvisato": bool(ultimo.get("avvisato")),
        }

    async def async_added_to_hass(self) -> None:
        @callback
        def cambiato(event: Event) -> None:
            if event.data.get("sezione") == SEZ_DISTACCO:
                self.async_write_ha_state()

        self.async_on_remove(self.hass.bus.async_listen(EVENT_CASA, cambiato))
